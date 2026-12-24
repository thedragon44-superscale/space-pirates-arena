# WebGL2 Sharpness-First Quality Ladder & Direct-to-Screen Bypass (CLI Handoff)

> **Scope:** Single-file performance optimization in `src/renderer/webgl2/webgl2Renderer.ts` for **Space Pirate's Arena**. Preserves native `DPR 2` visual sharpness on low-bandwidth mobile dGPUs (e.g., NVIDIA GeForce 940MX) by shedding expensive 4K FP16 post-processing, FXAA, distortion, grounding shadows, and dynamic light counts *before* downscaling resolution.

---

## 1. Strict Do-Not-Touch Boundary (Save Tokens)

Do **not** read, inspect, or modify any file other than `src/renderer/webgl2/webgl2Renderer.ts`.
Specifically, leave all of the following untouched:
- `backend/**`
- `src/renderer/webgl2/shipBatcher.ts`
- `src/renderer/webgl2/postProcess.ts`
- `src/renderer/webgl2/shaders.ts`
- `src/renderer/webgl2/vfxBatcher.ts`
- `src/config/settingsStore.ts`
- `src/services/diagnosticsCollector.ts`

---

## 2. Exact Changes in `src/renderer/webgl2/webgl2Renderer.ts`

### A. Add Low-Bandwidth Mobile dGPU Detection (Keep `shipLayerSize = 512`)
1. Leave `detectIntegratedGpu()` unchanged so discrete mobile GPUs like the GeForce 940MX keep `shipLayerSize = 512` in `initGpuResources()` (preserving crisp ship hull detail).
2. Add a separate helper right below `detectIntegratedGpu`:
   ```ts
   function detectLowBandwidthMobileGpu(renderer: string | null): boolean {
     if (!renderer) return false;
     return /\b(9[1234]0m[x]?|8[234]0m|7[1234]0m|mx1[135]0|mx2[35]0|mx3[35]0|gt\s*7[123]0)\b/i.test(
       renderer
     );
   }
   ```
3. Add field `private isLowBandwidthGpu = true;` on `WebGL2Renderer`.
4. In `queryGpuIdentity(gl)`, set:
   ```ts
   this.isLowBandwidthGpu =
     this.isIntegratedGpu || detectLowBandwidthMobileGpu(this.webglRenderer);
   ```

### B. Reorder `resize()` — Protect Native `DPR` Through Tier 2
Currently, Tier 1 immediately clamps `dpr` down to `1.0` (causing blurry upscaling on `DPR 2` displays) while FP16 post-processing is still active.

Update `nextDpr` and `nextOverlayDpr` in `resize()`:
```ts
const nextDpr =
  activeTier >= 3
    ? this.isSoftwareRenderer
      ? 0.75
      : Math.min(uncappedDpr, 1)
    : uncappedDpr;
const nextOverlayDpr = nextDpr < 1 ? 1 : nextDpr;
```
- **Tiers 0, 1, and 2:** Maintain full `uncappedDpr` (native sharpness).
- **Tier 3 (last resort only):** Drops `DPR` to `1.0` (or `0.75` on software renderers) only if frame times still stay above `26ms` after all heavy shaders and FP16 post-processing are bypassed.

### C. Remove Tier-1 Skip in `evaluateAutoQualityHysteresis()`
In `evaluateAutoQualityHysteresis()`, remove the shortcut:
```ts
// REMOVE THESE 3 LINES:
if (nextTier === 1 && this.dpr <= 1) {
  nextTier = 2;
}
```
Because Tier 1 now disables grounding shadows, space distortion, FXAA, and caps dynamic lights independently of DPR, it should always step `0 -> 1 -> 2 -> 3` in order. Keep all existing hysteresis timings (`2200ms` check interval, `30ms`/`26ms` downgrade threshold, `6000ms` of `< 12ms` recovery) intact.

### D. Update `render()` — Sharpness-First Tier Rules & Direct-to-Screen Bypass
Replace the tier/effect derivation block inside `render()` with:

```ts
const activeTier = autoCapEnabled ? this.autoQualityTier : 0;
const dynamicLightingEnabled = settings.dynamicLighting ?? true;
const baseMaxLights = this.isLowBandwidthGpu ? DEFAULT_INTEGRATED_MAX_LIGHTS : MAX_LIGHTS;
const maxDynamicLights =
  activeTier >= 2
    ? 6
    : activeTier >= 1
    ? Math.min(8, baseMaxLights)
    : baseMaxLights;

const postProcessBypassed = activeTier >= 2;
const bloomIntensity = postProcessBypassed
  ? 0
  : Math.max(0, Math.min(1.5, settings.bloomIntensity ?? 0.65));
const spaceDistortionEnabled =
  activeTier === 0 && (settings.spaceDistortion ?? true);
// Skip FXAA automatically at Tier 1+ or on high-DPR low-bandwidth GPUs where physical pixel density already hides aliasing
const fxaaEnabled =
  activeTier === 0 &&
  !(this.isLowBandwidthGpu && this.dpr >= 1.5) &&
  (settings.fxaaEnabled ?? true);
const shadowsEnabled =
  (settings.groundingShadows ?? true) &&
  activeTier === 0 &&
  !this.isSoftwareRenderer;
const allyVfxOpacity = settings.allyVfxOpacity ?? 1.0;
const enemyVfxOpacity = settings.enemyVfxOpacity ?? 1.0;
```

And immediately below `distortCount`, gate `usePostProcess` so disabling Bloom + Distortion + FXAA actually bypasses the 4K FP16 HDR framebuffer and renders straight to the screen (`null` FBO):
```ts
const needsPostProcess =
  bloomIntensity > 0.001 || spaceDistortionEnabled || fxaaEnabled;
const usePostProcess =
  !postProcessBypassed && needsPostProcess && this.postProcess.isReady();
const linearMode = usePostProcess ? 1.0 : 0.0;
```

---

## 3. Verification

Run TypeScript check and production build:
```bash
npx tsc --noEmit && npm run build
```

### Runtime Smoke Test on GeForce 940MX (`DPR 2`)
1. **Manual Direct-to-Screen Test:** Set `resolutionScale: "native"`, `autoResolutionScale: false`, `bloomIntensity: 0`, `spaceDistortion: false`, `fxaaEnabled: false`. Confirm canvas stays at native `DPR 2` and capture telemetry to verify FPS jump without the FP16 FBO.
2. **Auto Sharpness-First Test:** Re-enable `bloomIntensity: 0.65` and `autoResolutionScale: true`. Confirm `autoQualityTier` steps `0 -> 1 -> 2` while `effectiveDpr` remains `2` (sharp), only dropping to `1` if Tier 2 still exceeds `26ms` avg `frameMs`.
