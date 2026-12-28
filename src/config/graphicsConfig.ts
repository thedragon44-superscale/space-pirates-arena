// src/config/graphicsConfig.ts
// Universal per-device client graphics, frame-pacing, and network smoothing configuration.
// Strictly persisted in localStorage ('spa_graphics_config_v1') — NEVER written to PostgreSQL.
// Client renderDelayMs is always clamped against global PostgreSQL Dev Tuning bounds
// (spa_rulesets.tuning.minRenderDelayMs / maxRenderDelayMs).

import { create } from 'zustand';

export type QualityPreset = 'auto' | 'low' | 'medium' | 'high' | 'custom';
export type HardwarePreset = Exclude<QualityPreset, 'auto' | 'custom'>;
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
  showPerfHud: boolean;
}

export interface DevNetBounds {
  minRenderDelayMs: number;
  maxRenderDelayMs: number;
}

export const DEFAULT_DEV_NET_BOUNDS: DevNetBounds = {
  minRenderDelayMs: 65,
  maxRenderDelayMs: 200,
};

export const GRAPHICS_STORAGE_KEY = 'spa_graphics_config_v1';

export const RENDER_SCALE_OPTIONS: readonly RenderScale[] = [0.5, 0.65, 0.75, 0.85, 1.0];
export const PARTICLE_BUDGET_OPTIONS: readonly ParticleBudget[] = [0.25, 0.6, 1.0];
export const FRAME_CAP_OPTIONS: readonly FrameCap[] = ['vsync', 60, 30];

export const NET_SMOOTHING_DELAY_MS: Record<Exclude<NetSmoothingMode, 'adaptive'>, number> = {
  tight: 65,
  balanced: 110,
  high_jitter: 160,
};

export const PBR_QUALITY_UNIFORM: Record<PbrQuality, 0 | 1 | 2> = {
  low: 0,
  medium: 1,
  high: 2,
};

export const PRESET_PROFILES: Record<
  HardwarePreset,
  Omit<GraphicsConfig, 'preset' | 'showPerfHud'>
> = {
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

export function detectHardwarePreset(gl: WebGL2RenderingContext | null): HardwarePreset {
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

function readUnmaskedRenderer(gl: WebGL2RenderingContext | null): string | null {
  if (!gl) return null;
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (!dbg) return null;
    const raw = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
    return typeof raw === 'string' && raw.length > 0 ? raw : null;
  } catch {
    return null;
  }
}

function isRenderScale(v: unknown): v is RenderScale {
  return v === 0.5 || v === 0.65 || v === 0.75 || v === 0.85 || v === 1.0;
}

function isPbrQuality(v: unknown): v is PbrQuality {
  return v === 'low' || v === 'medium' || v === 'high';
}

function isParticleBudget(v: unknown): v is ParticleBudget {
  return v === 0.25 || v === 0.6 || v === 1.0;
}

function isFrameCap(v: unknown): v is FrameCap {
  return v === 'vsync' || v === 60 || v === 30;
}

function isNetSmoothingMode(v: unknown): v is NetSmoothingMode {
  return v === 'tight' || v === 'balanced' || v === 'high_jitter' || v === 'adaptive';
}

function isQualityPreset(v: unknown): v is QualityPreset {
  return v === 'auto' || v === 'low' || v === 'medium' || v === 'high' || v === 'custom';
}

function sanitizeConfig(raw: Partial<GraphicsConfig> | null | undefined): GraphicsConfig {
  const base: GraphicsConfig = {
    preset: 'auto',
    ...PRESET_PROFILES.medium,
    showPerfHud: false,
  };
  if (!raw || typeof raw !== 'object') return base;
  return {
    preset: isQualityPreset(raw.preset) ? raw.preset : base.preset,
    renderScale: isRenderScale(raw.renderScale) ? raw.renderScale : base.renderScale,
    antialias: typeof raw.antialias === 'boolean' ? raw.antialias : base.antialias,
    pbrQuality: isPbrQuality(raw.pbrQuality) ? raw.pbrQuality : base.pbrQuality,
    particleBudget: isParticleBudget(raw.particleBudget)
      ? raw.particleBudget
      : base.particleBudget,
    frameCap: isFrameCap(raw.frameCap) ? raw.frameCap : base.frameCap,
    dynamicResolution:
      typeof raw.dynamicResolution === 'boolean'
        ? raw.dynamicResolution
        : base.dynamicResolution,
    netSmoothing: isNetSmoothingMode(raw.netSmoothing) ? raw.netSmoothing : base.netSmoothing,
    renderDelayMs:
      typeof raw.renderDelayMs === 'number' && Number.isFinite(raw.renderDelayMs)
        ? Math.round(raw.renderDelayMs)
        : base.renderDelayMs,
    showPerfHud: typeof raw.showPerfHud === 'boolean' ? raw.showPerfHud : base.showPerfHud,
  };
}

export function loadGraphicsConfig(): GraphicsConfig {
  try {
    const raw = localStorage.getItem(GRAPHICS_STORAGE_KEY);
    if (raw) {
      return sanitizeConfig(JSON.parse(raw) as Partial<GraphicsConfig>);
    }
  } catch {
    // Ignore storage parse failures
  }
  return sanitizeConfig(null);
}

export function saveGraphicsConfig(cfg: GraphicsConfig): void {
  try {
    localStorage.setItem(GRAPHICS_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore quota errors
  }
}

export function clampClientRenderDelayMs(
  delayMs: number,
  bounds: DevNetBounds = useGraphicsConfigStore.getState().devNetBounds
): number {
  const minMs = Math.max(30, Math.min(250, Math.round(bounds.minRenderDelayMs || 65)));
  const maxMs = Math.max(minMs, Math.min(400, Math.round(bounds.maxRenderDelayMs || 200)));
  return Math.min(maxMs, Math.max(minMs, delayMs));
}

export function resolveNearestRenderScale(scale: number): RenderScale {
  let best: RenderScale = 0.5;
  for (let i = 0; i < RENDER_SCALE_OPTIONS.length; i++) {
    if (RENDER_SCALE_OPTIONS[i] <= scale + 0.001) {
      best = RENDER_SCALE_OPTIONS[i];
    }
  }
  return best;
}

// --- Zero-Allocation Live Runtime Telemetry (Mutated inside rAF / WS hot paths, polled calmly by UI) ---

export interface LiveGraphicsRuntime {
  viewportMounted: boolean;
  fps: number;
  avgFrameMs: number;
  lastFrameMs: number;
  activeRenderScale: number;
  arrivalGapP95Ms: number;
  effectiveRenderDelayMs: number;
  autoTuneRequested: boolean;
  autoTuneActive: boolean;
}

const initialCfg = loadGraphicsConfig();

export const liveGraphicsRuntime: LiveGraphicsRuntime = {
  viewportMounted: false,
  fps: 0,
  avgFrameMs: 0,
  lastFrameMs: 0,
  activeRenderScale: initialCfg.renderScale,
  arrivalGapP95Ms: 0,
  effectiveRenderDelayMs: initialCfg.renderDelayMs,
  autoTuneRequested: false,
  autoTuneActive: false,
};

export type AutoTuneState = 'idle' | 'running' | 'done' | 'unavailable';

export interface AdminGraphicsDefaultHints {
  resolutionScale?: number;
  targetFpsCap?: number;
  autoResolutionScale?: boolean;
  adaptiveRenderDelay?: boolean;
  renderDelayMs?: number;
  particleDensity?: number;
}

function resolveNearestParticleBudget(density: number): ParticleBudget {
  let best: ParticleBudget = 0.6;
  let bestDist = Infinity;
  for (let i = 0; i < PARTICLE_BUDGET_OPTIONS.length; i++) {
    const opt = PARTICLE_BUDGET_OPTIONS[i];
    const d = Math.abs(opt - density);
    if (d < bestDist) {
      bestDist = d;
      best = opt;
    }
  }
  return best;
}

function resolveAdminFrameCap(targetFpsCap: number): FrameCap {
  if (targetFpsCap === 0) return 'vsync';
  if (targetFpsCap <= 30) return 30;
  return 60;
}

interface GraphicsConfigStoreState {
  config: GraphicsConfig;
  detectedPreset: HardwarePreset | null;
  detectedGpuRenderer: string | null;
  initialAntialias: boolean | null;
  devNetBounds: DevNetBounds;
  autoTuneState: AutoTuneState;
  autoTuneMessage: string | null;

  applyPreset: (preset: Exclude<QualityPreset, 'custom'>) => void;
  resetToAdminDefaults: (hints?: AdminGraphicsDefaultHints) => void;
  setKnob: <K extends keyof Omit<GraphicsConfig, 'preset'>>(
    key: K,
    value: GraphicsConfig[K]
  ) => void;
  applyHardwareDetection: (gl: WebGL2RenderingContext | null) => HardwarePreset;
  setDevNetBounds: (minRenderDelayMs: number, maxRenderDelayMs: number) => void;
  startAutoTune: () => boolean;
  finishAutoTune: (recommendedScale: RenderScale | null, message: string) => void;
  clearAutoTuneNotice: () => void;
}

export const useGraphicsConfigStore = create<GraphicsConfigStoreState>((set, get) => ({
  config: initialCfg,
  detectedPreset: null,
  detectedGpuRenderer: null,
  initialAntialias: null,
  devNetBounds: { ...DEFAULT_DEV_NET_BOUNDS },
  autoTuneState: 'idle',
  autoTuneMessage: null,

  applyPreset: (preset) => {
    const prev = get().config;
    const hw = get().detectedPreset ?? 'medium';
    const profile = preset === 'auto' ? PRESET_PROFILES[hw] : PRESET_PROFILES[preset];
    const next: GraphicsConfig = {
      ...profile,
      preset,
      showPerfHud: prev.showPerfHud,
    };
    liveGraphicsRuntime.activeRenderScale = next.renderScale;
    saveGraphicsConfig(next);
    set({ config: next });
  },

  resetToAdminDefaults: (hints) => {
    const prev = get().config;
    const hw = get().detectedPreset ?? 'medium';
    const profile = PRESET_PROFILES[hw];
    const next: GraphicsConfig = {
      ...profile,
      preset: 'auto',
      showPerfHud: prev.showPerfHud,
    };
    if (hints) {
      if (typeof hints.resolutionScale === 'number' && Number.isFinite(hints.resolutionScale)) {
        next.renderScale = resolveNearestRenderScale(hints.resolutionScale);
      }
      if (typeof hints.targetFpsCap === 'number' && Number.isFinite(hints.targetFpsCap)) {
        next.frameCap = resolveAdminFrameCap(hints.targetFpsCap);
      }
      if (typeof hints.autoResolutionScale === 'boolean') {
        next.dynamicResolution = hints.autoResolutionScale;
      }
      if (typeof hints.particleDensity === 'number' && Number.isFinite(hints.particleDensity)) {
        next.particleBudget = resolveNearestParticleBudget(hints.particleDensity);
      }
      if (typeof hints.adaptiveRenderDelay === 'boolean') {
        if (hints.adaptiveRenderDelay) {
          next.netSmoothing = 'adaptive';
        } else {
          const delay = hints.renderDelayMs ?? next.renderDelayMs;
          next.netSmoothing =
            delay <= 85 ? 'tight' : delay >= 145 ? 'high_jitter' : 'balanced';
        }
      }
      if (typeof hints.renderDelayMs === 'number' && Number.isFinite(hints.renderDelayMs)) {
        next.renderDelayMs = Math.round(hints.renderDelayMs);
      }
    }
    liveGraphicsRuntime.activeRenderScale = next.renderScale;
    saveGraphicsConfig(next);
    set({
      config: next,
      autoTuneState: 'idle',
      autoTuneMessage: null,
    });
  },

  setKnob: (key, value) => {
    const prev = get().config;
    const next: GraphicsConfig = {
      ...prev,
      [key]: value,
    };
    if (key === 'netSmoothing') {
      if (value !== 'adaptive') {
        next.renderDelayMs = NET_SMOOTHING_DELAY_MS[value as Exclude<NetSmoothingMode, 'adaptive'>];
      }
    }
    if (key !== 'showPerfHud') {
      next.preset = 'custom';
    }
    if (key === 'renderScale') {
      liveGraphicsRuntime.activeRenderScale = next.renderScale;
    }
    saveGraphicsConfig(next);
    set({ config: next });
  },

  applyHardwareDetection: (gl) => {
    const detected = detectHardwarePreset(gl);
    const gpuName = readUnmaskedRenderer(gl);
    const state = get();
    const prev = state.config;
    const recordedAA = state.initialAntialias === null ? prev.antialias : state.initialAntialias;

    if (prev.preset === 'auto') {
      const profile = PRESET_PROFILES[detected];
      const next: GraphicsConfig = {
        ...profile,
        preset: 'auto',
        showPerfHud: prev.showPerfHud,
      };
      liveGraphicsRuntime.activeRenderScale = next.renderScale;
      saveGraphicsConfig(next);
      set({
        config: next,
        detectedPreset: detected,
        detectedGpuRenderer: gpuName,
        initialAntialias: state.initialAntialias === null ? next.antialias : recordedAA,
      });
    } else {
      set({
        detectedPreset: detected,
        detectedGpuRenderer: gpuName,
        initialAntialias: recordedAA,
      });
    }
    return detected;
  },

  setDevNetBounds: (minRenderDelayMs, maxRenderDelayMs) => {
    const minMs = Math.max(30, Math.min(250, Math.round(minRenderDelayMs || 65)));
    const maxMs = Math.max(minMs, Math.min(400, Math.round(maxRenderDelayMs || 200)));
    const cur = get().devNetBounds;
    if (cur.minRenderDelayMs === minMs && cur.maxRenderDelayMs === maxMs) return;
    set({ devNetBounds: { minRenderDelayMs: minMs, maxRenderDelayMs: maxMs } });
  },

  startAutoTune: () => {
    if (!liveGraphicsRuntime.viewportMounted) {
      set({
        autoTuneState: 'unavailable',
        autoTuneMessage: 'Enter a live Arena match to run the 3s GPU benchmark.',
      });
      return false;
    }
    if (liveGraphicsRuntime.autoTuneActive) return true;
    liveGraphicsRuntime.autoTuneRequested = true;
    set({
      autoTuneState: 'running',
      autoTuneMessage: 'Benchmarking live WebGL2 frame times (3s)...',
    });
    return true;
  },

  finishAutoTune: (recommendedScale, message) => {
    liveGraphicsRuntime.autoTuneRequested = false;
    liveGraphicsRuntime.autoTuneActive = false;
    if (recommendedScale !== null) {
      const prev = get().config;
      const next: GraphicsConfig = {
        ...prev,
        preset: 'custom',
        renderScale: recommendedScale,
      };
      liveGraphicsRuntime.activeRenderScale = recommendedScale;
      saveGraphicsConfig(next);
      set({
        config: next,
        autoTuneState: 'done',
        autoTuneMessage: message,
      });
    } else {
      set({
        autoTuneState: 'done',
        autoTuneMessage: message,
      });
    }
  },

  clearAutoTuneNotice: () => {
    set({ autoTuneState: 'idle', autoTuneMessage: null });
  },
}));
