# CLI Handoff: Graphics & Frame-Pacing Settings Pipeline (Space Pirates Arena)

## Objective
Implement a client-side `GraphicsConfig` system persisted in `localStorage` that decouples WebGL2 canvas resolution from the native React DOM HUD, exposes hardware-tuned presets, and adds adaptive network interpolation (`renderDelay`) to eliminate frame drops and entity jitter across constrained GPUs (e.g., NVIDIA GeForce 940MX, Intel integrated) without touching the Go backend.

---

## 1. Settings Schema (`src/config/graphicsConfig.ts`)
Create a new module exporting the config types, defaults, presets, and `localStorage` helpers (`spa_graphics_config_v1`).

```ts
export type QualityPreset = 'auto' | 'low' | 'medium' | 'high' | 'custom';
export type RenderScale = 0.5 | 0.65 | 0.75 | 0.85 | 1.0;
export type PbrQuality = 'low' | 'medium' | 'high';
export type ParticleBudget = 0.25 | 0.6 | 1.0;
export type FrameCap = 'vsync' | 60 | 30;
export type NetSmoothingMode = 'tight' | 'balanced' | 'high_jitter' | 'adaptive';

export interface GraphicsConfig {
  preset: QualityPreset;
  renderScale: RenderScale;
  antialias: boolean;
  pbrQuality: PbrQuality;
  particleBudget: ParticleBudget;
  frameCap: FrameCap;
  dynamicResolution: boolean;
  netSmoothing: NetSmoothingMode;
  renderDelayMs: number;
}

export const GRAPHICS_STORAGE_KEY = 'spa_graphics_config_v1';

export const NET_SMOOTHING_DELAY_MS: Record<Exclude<NetSmoothingMode, 'adaptive'>, number> = {
  tight: 65,
  balanced: 110,
  high_jitter: 160,
};

export const PRESET_PROFILES: Record<Exclude<QualityPreset, 'auto' | 'custom'>, Omit<GraphicsConfig, 'preset'>> = {
  low: {
    renderScale: 0.65,
    antialias: false,
    pbrQuality: 'low',
    particleBudget: 0.25,
    frameCap: 30,
    dynamicResolution: true,
    netSmoothing: 'adaptive',
    renderDelayMs: 120,
  },
  medium: {
    renderScale: 0.75,
    antialias: false,
    pbrQuality: 'medium',
    particleBudget: 0.6,
    frameCap: 60,
    dynamicResolution: true,
    netSmoothing: 'adaptive',
    renderDelayMs: 110,
  },
  high: {
    renderScale: 1.0,
    antialias: true,
    pbrQuality: 'high',
    particleBudget: 1.0,
    frameCap: 'vsync',
    dynamicResolution: false,
    netSmoothing: 'balanced',
    renderDelayMs: 100,
  },
};

export function detectHardwarePreset(gl: WebGL2RenderingContext | null): Exclude<QualityPreset, 'auto' | 'custom'> {
  if (!gl) return 'low';
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  if (!dbg) return 'medium';
  const renderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '').toLowerCase();

  if (/(llvmpipe|swiftshader|software|intel|uhd|iris|hd graphics)/.test(renderer)) {
    return 'low';
  }
  if (/(940mx|mx150|mx250|gtx 1050|gtx 950|gtx 960)/.test(renderer)) {
    return 'medium';
  }
  if (/(rtx|rx \d{4}|apple m\d|gtx 1060|gtx 16)/.test(renderer)) {
    return 'high';
  }
  return 'medium';
}

export function loadGraphicsConfig(): GraphicsConfig {
  try {
    const raw = localStorage.getItem(GRAPHICS_STORAGE_KEY);
    if (raw) {
      return { ...PRESET_PROFILES.medium, preset: 'auto', ...JSON.parse(raw) };
    }
  } catch {
    // Ignore storage parse failures
  }
  return { preset: 'auto', ...PRESET_PROFILES.medium };
}

export function saveGraphicsConfig(cfg: GraphicsConfig): void {
  try {
    localStorage.setItem(GRAPHICS_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore quota errors
  }
}
```

---

## 2. Decoupled WebGL2 Canvas Sizing & Dynamic Resolution
Locate the WebGL2 arena canvas resize handler and render loop. Apply these rules:

1. Leave React/CSS HUD at native `devicePixelRatio`. Do NOT apply CSS `transform: scale(...)` to the viewport wrapper.
2. Scale only the WebGL2 backing buffer:
   ```ts
   const dpr = Math.min(window.devicePixelRatio || 1, 2);
   const effectiveScale = cfg.renderScale * dpr;
   const targetW = Math.max(1, Math.floor(canvas.clientWidth * effectiveScale));
   const targetH = Math.max(1, Math.floor(canvas.clientHeight * effectiveScale));

   if (canvas.width !== targetW || canvas.height !== targetH) {
     canvas.width = targetW;
     canvas.height = targetH;
     gl.viewport(0, 0, targetW, targetH);
   }
   ```
   Keep `canvas.style.width = '100%'` and `canvas.style.height = '100%'`.
3. Antialiasing (`antialias`): Pass `{ antialias: cfg.antialias, powerPreference: 'high-performance' }` during `canvas.getContext('webgl2', ...)`. If the user toggles `antialias`, show a subtle `"Reload to apply"` badge rather than destroying the live context mid-match.
4. Frame Cap (`frameCap`): Inside the `requestAnimationFrame(now)` callback:
   - If `frameCap === 60`, skip rendering when `now - lastRenderMs < 15.8`.
   - If `frameCap === 30`, skip rendering when `now - lastRenderMs < 32.5`.
   - Otherwise (`vsync`), render every `rAF` tick.
5. Dynamic Resolution Stepper (`dynamicResolution`):
   - Maintain a rolling 120-frame average of `frameMs` using a pre-allocated ring buffer (`Float32Array`).
   - If `avgFrameMs > 18.0` for 2 consecutive seconds and `currentScale > 0.5`, step down by `0.05` (clamped to `0.5`).
   - If `avgFrameMs < 13.5` for 4 consecutive seconds and `currentScale < cfg.renderScale`, step back up by `0.05` (clamped to `cfg.renderScale`).
6. Shader & Particle Flags:
   - Pass `uPbrQuality` (`0` = albedo only, `1` = albedo + normal, `2` = full PBR + ORM) to the ship fragment shader.
   - Multiply max spawned particles/trails by `cfg.particleBudget` inside the particle pool emitter (no allocations inside the loop).

---

## 3. Adaptive Network Smoothing (`renderDelay`)
Locate the FlatBuffers snapshot interpolation consumer:
- When `netSmoothing` is `'tight' | 'balanced' | 'high_jitter'`, lock `renderDelayMs` to `NET_SMOOTHING_DELAY_MS[netSmoothing]`.
- When `netSmoothing === 'adaptive'`:
  - Track rolling `p95` WebSocket snapshot arrival gap (`arrivalGapMs`) over the last 60 snapshots.
  - Set `targetDelay = Math.min(200, Math.max(85, Math.round(p95ArrivalGapMs * 1.25)))`.
  - Smoothly slew `currentRenderDelayMs` toward `targetDelay` by at most `+-2ms` per second so entities never snap when Wi-Fi jitter spikes or recovers.

---

## 4. UI Integration (Right-Side Account / Settings Sidebar)
Add a **Graphics & Pacing** section to the existing right-side sidebar settings panel:
- Preset Selector: `Auto`, `Low`, `Medium`, `High`, `Custom` (changing any individual knob switches `preset` to `'custom'`).
- Arena Render Scale: `0.5x`, `0.65x`, `0.75x`, `0.85x`, `1.0x`.
- PBR Detail: `Low`, `Medium`, `High`.
- Particles: `25%`, `60%`, `100%`.
- Frame Cap: `VSync`, `60 FPS`, `30 FPS`.
- Dynamic Resolution: Toggle switch (`Auto-scale to hold 60 FPS`).
- Antialiasing (MSAA): Toggle switch with `"Applies on reload"` hint.
- Network Smoothing: `Tight (65ms)`, `Balanced (110ms)`, `High Jitter (160ms)`, `Adaptive`.
- Auto-Tune (3s Benchmark): Button that temporarily measures rolling `frameMs` during live rendering and applies the highest `renderScale` that holds `< 16.0ms`.

---

## 5. Verification Checklist
1. On initial load with empty `localStorage`, verify `detectHardwarePreset(gl)` picks `'medium'` on GeForce 940MX and `'low'` on Intel iGPU.
2. Confirm React HUD text and Toonami telemetry panels stay razor-sharp while changing `renderScale` from `1.0x` to `0.65x`.
3. Verify zero JS object allocations per frame are introduced in the `rAF` or FlatBuffers decode paths.
4. Confirm changing `netSmoothing` updates interpolation lag without disconnecting the WebSocket.
5. Run `npm run build` (TypeScript check + Vite bundle) and commit changes cleanly.
