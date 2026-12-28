// src/config/displayConfigResolver.ts
// Single source of truth for Admin Dev Tuning defaults, Player Display Settings
// (localStorage key: 'spa_client_display_v1'), DRS runtime clamps, and
// resolveEffectiveDisplayConfig() provenance tracking.

import { create } from 'zustand';

export type ConfigSource =
  | 'drs_clamp'
  | 'admin_lock'
  | 'user_override'
  | 'admin_default'
  | 'hardcoded_fallback';

export type PlayerDisplayPreset = 'crisp_low_gpu' | 'balanced' | 'native_showcase' | 'custom';
export type SelectablePlayerDisplayPreset = Exclude<PlayerDisplayPreset, 'custom'>;

export interface AdminDevDisplayDefaults {
  rendererMode: 'webgl2' | 'canvas2d';
  resolutionScale: number;
  dprCap: number;
  maxCanvasPixels: number;
  autoResolutionScale: boolean;
  targetFpsCap: number;
  vsyncHint: boolean;
  backgroundThrottleFps: number;
  upscaleSharpen: number;
  uiScale: number;
}

export interface AdminDevDRSConfig {
  enabled: boolean;
  targetFrameMs: number;
  minScale: number;
  maxScale: number;
  stepDown: number;
  stepUp: number;
  cooldownMs: number;
  sampleWindowFrames: number;
}

export interface AdminDevRenderPassesConfig {
  pbrNormalMaps: boolean;
  pbrOrmMaps: boolean;
  bloomEnabled: boolean;
  starfieldLayer: boolean;
  nebulaLayer: boolean;
  particleDensity: number;
  projectileTrails: boolean;
  screenShake: boolean;
  decalLimit: number;
}

export interface AdminDevTextureBudgetsConfig {
  maxTextureDim: number;
  mipBias: number;
  uploadBudgetPerFrameMs: number;
  asyncDecode: boolean;
  forceWebp: boolean;
}

export interface AdminDevNetcodeConfig {
  renderDelayMs: number;
  adaptiveRenderDelay: boolean;
  minRenderDelayMs: number;
  maxRenderDelayMs: number;
  maxExtrapolationMs: number;
  snapshotCoalesceWindowMs: number;
  simulatedRttMs: number;
  simulatedJitterMs: number;
}

export interface AdminDevServerRoomLimitsConfig {
  maxUnitsPerRoom: number;
  maxProjectilesPerRoom: number;
  broadcastHzOverride: number;
}

export interface AdminDevTelemetryConfig {
  sampleRateMs: number;
  longTaskThresholdMs: number;
  presetLabel: string;
  exportRingBufferSize: number;
}

export interface PublicDevTuningConfig {
  displayDefaults: AdminDevDisplayDefaults;
  drs: AdminDevDRSConfig;
  renderPasses: AdminDevRenderPassesConfig;
  textureBudgets: AdminDevTextureBudgetsConfig;
  netcode: AdminDevNetcodeConfig;
  telemetry: AdminDevTelemetryConfig;
}

export interface AdminDevTuningConfig extends PublicDevTuningConfig {
  serverRoomLimits: AdminDevServerRoomLimitsConfig;
}

export type AdminDevTuningPatch = {
  displayDefaults?: Partial<AdminDevDisplayDefaults>;
  drs?: Partial<AdminDevDRSConfig>;
  renderPasses?: Partial<AdminDevRenderPassesConfig>;
  textureBudgets?: Partial<AdminDevTextureBudgetsConfig>;
  netcode?: Partial<AdminDevNetcodeConfig>;
  serverRoomLimits?: Partial<AdminDevServerRoomLimitsConfig>;
  telemetry?: Partial<AdminDevTelemetryConfig>;
};

export interface PlayerDisplaySettings {
  preset?: PlayerDisplayPreset;
  resolutionScale?: number;
  dprCap?: number;
  autoResolutionScale?: boolean;
  targetFpsCap?: number;
  upscaleSharpen?: number;
  uiScale?: number;
  particleDensity?: number;
  projectileTrails?: boolean;
  screenShake?: boolean;
  renderDelay?: number;
  adaptiveRenderDelay?: boolean;
  backgroundThrottle?: boolean;
}

export interface DrsRuntimeState {
  active: boolean;
  currentScale: number | null;
  forceCap1x: boolean;
  reason?: 'drs' | 'auto_tune';
}

export interface DeviceDisplayInfo {
  devicePixelRatio?: number;
  viewportWidth?: number;
  viewportHeight?: number;
}

export interface ProvenanceValue<T> {
  value: T;
  source: ConfigSource;
}

export interface EffectiveDisplayValues {
  display: {
    rendererMode: 'webgl2' | 'canvas2d';
    resolutionScale: number;
    dprCap: number;
    effectiveDpr: number;
    canvasWidth: number;
    canvasHeight: number;
    canvasPixels: number;
    maxCanvasPixels: number;
    autoResolutionScale: boolean;
    targetFpsCap: number;
    vsyncHint: boolean;
    backgroundThrottle: boolean;
    backgroundThrottleFps: number;
    upscaleSharpen: number;
    uiScale: number;
  };
  drs: AdminDevDRSConfig;
  renderPasses: AdminDevRenderPassesConfig;
  textureBudgets: AdminDevTextureBudgetsConfig;
  netcode: AdminDevNetcodeConfig;
  telemetry: AdminDevTelemetryConfig;
}

export interface EffectiveDisplaySources {
  rendererMode: ConfigSource;
  resolutionScale: ConfigSource;
  dprCap: ConfigSource;
  effectiveDpr: ConfigSource;
  canvasPixels: ConfigSource;
  maxCanvasPixels: ConfigSource;
  autoResolutionScale: ConfigSource;
  targetFpsCap: ConfigSource;
  backgroundThrottle: ConfigSource;
  upscaleSharpen: ConfigSource;
  uiScale: ConfigSource;
  pbrNormalMaps: ConfigSource;
  pbrOrmMaps: ConfigSource;
  bloomEnabled: ConfigSource;
  starfieldLayer: ConfigSource;
  nebulaLayer: ConfigSource;
  particleDensity: ConfigSource;
  projectileTrails: ConfigSource;
  screenShake: ConfigSource;
  decalLimit: ConfigSource;
  maxTextureDim: ConfigSource;
  mipBias: ConfigSource;
  uploadBudgetPerFrameMs: ConfigSource;
  asyncDecode: ConfigSource;
  forceWebp: ConfigSource;
  renderDelayMs: ConfigSource;
  adaptiveRenderDelay: ConfigSource;
  minRenderDelayMs: ConfigSource;
  maxRenderDelayMs: ConfigSource;
  maxExtrapolationMs: ConfigSource;
  snapshotCoalesceWindowMs: ConfigSource;
  simulatedRttMs: ConfigSource;
  simulatedJitterMs: ConfigSource;
}

export interface EffectiveConfigExportSummary {
  resolutionScale: ProvenanceValue<number>;
  dprCap: ProvenanceValue<number>;
  effectiveDpr: ProvenanceValue<number>;
  canvasPixels: ProvenanceValue<number>;
  adaptiveRenderDelay: ProvenanceValue<boolean>;
  renderDelayMs: ProvenanceValue<number>;
  presetLabel: string;
}

export interface ResolvedEffectiveDisplayConfig {
  values: EffectiveDisplayValues;
  sources: EffectiveDisplaySources;
  summary: EffectiveConfigExportSummary;
}

export const CLIENT_DISPLAY_STORAGE_KEY = 'spa_client_display_v1';

export const PLAYER_DISPLAY_PRESETS: Record<
  SelectablePlayerDisplayPreset,
  Required<
    Pick<
      PlayerDisplaySettings,
      'resolutionScale' | 'dprCap' | 'upscaleSharpen' | 'particleDensity' | 'targetFpsCap'
    >
  >
> = {
  crisp_low_gpu: {
    resolutionScale: 1.0,
    dprCap: 1.0,
    upscaleSharpen: 0.4,
    particleDensity: 0.6,
    targetFpsCap: 30,
  },
  balanced: {
    resolutionScale: 1.25,
    dprCap: 1.5,
    upscaleSharpen: 0.25,
    particleDensity: 0.85,
    targetFpsCap: 60,
  },
  native_showcase: {
    resolutionScale: 2.0,
    dprCap: 2.0,
    upscaleSharpen: 0.0,
    particleDensity: 1.0,
    targetFpsCap: 0,
  },
};

export const PLAYER_DISPLAY_PRESET_META: Record<
  SelectablePlayerDisplayPreset,
  { label: string; description: string }
> = {
  crisp_low_gpu: {
    label: 'Crisp Low GPU',
    description: '1.0x scale, 1.0x DPR cap, 0.40 sharpen, 0.60 particles, 30 FPS cap',
  },
  balanced: {
    label: 'Balanced',
    description: '1.25x scale, 1.5x DPR cap, 0.25 sharpen, 0.85 particles, 60 FPS cap',
  },
  native_showcase: {
    label: 'Native Showcase',
    description: '2.0x scale, 2.0x DPR cap, 0.0 sharpen, 1.0 particles, uncapped FPS',
  },
};

export const HARDCODED_DEV_TUNING_FALLBACK: PublicDevTuningConfig = {
  displayDefaults: {
    rendererMode: 'webgl2',
    resolutionScale: 1.0,
    dprCap: 1.0,
    maxCanvasPixels: 3686400,
    autoResolutionScale: false,
    targetFpsCap: 60,
    vsyncHint: true,
    backgroundThrottleFps: 15,
    upscaleSharpen: 0.25,
    uiScale: 1.0,
  },
  drs: {
    enabled: false,
    targetFrameMs: 25.0,
    minScale: 0.75,
    maxScale: 1.6,
    stepDown: 0.1,
    stepUp: 0.05,
    cooldownMs: 1200,
    sampleWindowFrames: 30,
  },
  renderPasses: {
    pbrNormalMaps: true,
    pbrOrmMaps: true,
    bloomEnabled: true,
    starfieldLayer: true,
    nebulaLayer: true,
    particleDensity: 1.0,
    projectileTrails: true,
    screenShake: true,
    decalLimit: 64,
  },
  textureBudgets: {
    maxTextureDim: 2048,
    mipBias: 0.0,
    uploadBudgetPerFrameMs: 2.0,
    asyncDecode: true,
    forceWebp: true,
  },
  netcode: {
    renderDelayMs: 120,
    adaptiveRenderDelay: true,
    minRenderDelayMs: 80,
    maxRenderDelayMs: 220,
    maxExtrapolationMs: 60,
    snapshotCoalesceWindowMs: 16,
    simulatedRttMs: 0,
    simulatedJitterMs: 0,
  },
  telemetry: {
    sampleRateMs: 250,
    longTaskThresholdMs: 50,
    presetLabel: 'hardcoded-fallback',
    exportRingBufferSize: 120,
  },
};

export const DEFAULT_ADMIN_DEV_TUNING: AdminDevTuningConfig = {
  displayDefaults: {
    rendererMode: 'webgl2',
    resolutionScale: 1.25,
    dprCap: 1.5,
    maxCanvasPixels: 3686400,
    autoResolutionScale: false,
    targetFpsCap: 60,
    vsyncHint: true,
    backgroundThrottleFps: 15,
    upscaleSharpen: 0.25,
    uiScale: 1.0,
  },
  drs: { ...HARDCODED_DEV_TUNING_FALLBACK.drs },
  renderPasses: { ...HARDCODED_DEV_TUNING_FALLBACK.renderPasses },
  textureBudgets: { ...HARDCODED_DEV_TUNING_FALLBACK.textureBudgets },
  netcode: { ...HARDCODED_DEV_TUNING_FALLBACK.netcode },
  serverRoomLimits: {
    maxUnitsPerRoom: 40,
    maxProjectilesPerRoom: 64,
    broadcastHzOverride: 20,
  },
  telemetry: {
    ...HARDCODED_DEV_TUNING_FALLBACK.telemetry,
    presetLabel: '940mx-tuned-v1',
  },
};

function clampNumber(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function roundTo2(v: number): number {
  return Math.round(v * 100) / 100;
}

function snapStep(v: number, step: number): number {
  return Math.round(v / step) * step;
}

function isAllowedFpsCap(v: unknown): v is number {
  return v === 0 || v === 30 || v === 45 || v === 60 || v === 120;
}

function sanitizePlayerDisplaySettings(raw: unknown): PlayerDisplaySettings {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  const out: PlayerDisplaySettings = {};

  if (
    obj.preset === 'crisp_low_gpu' ||
    obj.preset === 'balanced' ||
    obj.preset === 'native_showcase' ||
    obj.preset === 'custom'
  ) {
    out.preset = obj.preset;
  }
  if (typeof obj.resolutionScale === 'number' && Number.isFinite(obj.resolutionScale)) {
    out.resolutionScale = roundTo2(snapStep(clampNumber(obj.resolutionScale, 0.5, 2.0), 0.05));
  }
  if (typeof obj.dprCap === 'number' && Number.isFinite(obj.dprCap)) {
    out.dprCap = roundTo2(snapStep(clampNumber(obj.dprCap, 0.75, 2.0), 0.05));
  }
  if (typeof obj.autoResolutionScale === 'boolean') {
    out.autoResolutionScale = obj.autoResolutionScale;
  }
  if (isAllowedFpsCap(obj.targetFpsCap)) {
    out.targetFpsCap = obj.targetFpsCap;
  }
  if (typeof obj.upscaleSharpen === 'number' && Number.isFinite(obj.upscaleSharpen)) {
    out.upscaleSharpen = roundTo2(snapStep(clampNumber(obj.upscaleSharpen, 0.0, 1.0), 0.05));
  }
  if (typeof obj.uiScale === 'number' && Number.isFinite(obj.uiScale)) {
    out.uiScale = roundTo2(snapStep(clampNumber(obj.uiScale, 0.8, 1.4), 0.05));
  }
  if (typeof obj.particleDensity === 'number' && Number.isFinite(obj.particleDensity)) {
    out.particleDensity = roundTo2(snapStep(clampNumber(obj.particleDensity, 0.0, 1.5), 0.05));
  }
  if (typeof obj.projectileTrails === 'boolean') {
    out.projectileTrails = obj.projectileTrails;
  }
  if (typeof obj.screenShake === 'boolean') {
    out.screenShake = obj.screenShake;
  }
  if (typeof obj.renderDelay === 'number' && Number.isFinite(obj.renderDelay)) {
    out.renderDelay = Math.round(snapStep(clampNumber(obj.renderDelay, 40, 300), 5));
  }
  if (typeof obj.adaptiveRenderDelay === 'boolean') {
    out.adaptiveRenderDelay = obj.adaptiveRenderDelay;
  }
  if (typeof obj.backgroundThrottle === 'boolean') {
    out.backgroundThrottle = obj.backgroundThrottle;
  }
  return out;
}

export function loadPlayerDisplaySettings(): PlayerDisplaySettings {
  try {
    const raw = window.localStorage.getItem(CLIENT_DISPLAY_STORAGE_KEY);
    if (!raw) return {};
    return sanitizePlayerDisplaySettings(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function savePlayerDisplaySettings(settings: PlayerDisplaySettings): void {
  try {
    const sanitized = sanitizePlayerDisplaySettings(settings);
    if (Object.keys(sanitized).length === 0) {
      window.localStorage.removeItem(CLIENT_DISPLAY_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(CLIENT_DISPLAY_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function pickUserOrAdmin<T>(
  userVal: T | undefined,
  adminVal: T | undefined,
  fallbackVal: T
): ProvenanceValue<T> {
  if (userVal !== undefined) {
    return { value: userVal, source: 'user_override' };
  }
  if (adminVal !== undefined) {
    return { value: adminVal, source: 'admin_default' };
  }
  return { value: fallbackVal, source: 'hardcoded_fallback' };
}

function pickAdminLock<T>(
  adminVal: T | undefined,
  fallbackVal: T
): ProvenanceValue<T> {
  if (adminVal !== undefined) {
    return { value: adminVal, source: 'admin_lock' };
  }
  return { value: fallbackVal, source: 'hardcoded_fallback' };
}

/**
 * Pure config resolver with strict 5-tier precedence:
 *   1. drs_clamp         (DRS / autoResolutionScale / maxCanvasPixels hard ceiling)
 *   2. admin_lock        (Admin renderPasses.*, textureBudgets.*, netcode bounds/sim)
 *   3. user_override     (spa_client_display_v1 explicit player overrides)
 *   4. admin_default     (adminConfig.displayDefaults & adminConfig.netcode)
 *   5. hardcoded_fallback
 */
export function resolveEffectiveDisplayConfig(
  adminConfig?: PublicDevTuningConfig | AdminDevTuningConfig | null,
  userSettings?: Partial<PlayerDisplaySettings> | null,
  drsState?: Partial<DrsRuntimeState> | null,
  deviceInfo?: DeviceDisplayInfo | null
): ResolvedEffectiveDisplayConfig {
  const fb = HARDCODED_DEV_TUNING_FALLBACK;
  const user = userSettings ?? {};
  const dd = adminConfig?.displayDefaults;
  const drsCfg = adminConfig?.drs;
  const rp = adminConfig?.renderPasses;
  const tb = adminConfig?.textureBudgets;
  const nc = adminConfig?.netcode;
  const tm = adminConfig?.telemetry;

  // Display defaults vs user overrides
  const rendererModeRes: ProvenanceValue<'webgl2' | 'canvas2d'> =
    dd?.rendererMode === 'webgl2' || dd?.rendererMode === 'canvas2d'
      ? { value: dd.rendererMode, source: 'admin_default' }
      : { value: fb.displayDefaults.rendererMode, source: 'hardcoded_fallback' };

  const resolutionScaleRes = pickUserOrAdmin(
    user.resolutionScale,
    dd?.resolutionScale,
    fb.displayDefaults.resolutionScale
  );
  const dprCapRes = pickUserOrAdmin(user.dprCap, dd?.dprCap, fb.displayDefaults.dprCap);
  const maxCanvasPixelsRes = pickAdminLock(
    dd?.maxCanvasPixels,
    fb.displayDefaults.maxCanvasPixels
  );
  const autoResolutionScaleRes = pickUserOrAdmin(
    user.autoResolutionScale,
    dd?.autoResolutionScale,
    fb.displayDefaults.autoResolutionScale
  );
  const targetFpsCapRes = pickUserOrAdmin(
    user.targetFpsCap,
    dd?.targetFpsCap,
    fb.displayDefaults.targetFpsCap
  );
  const upscaleSharpenRes = pickUserOrAdmin(
    user.upscaleSharpen,
    dd?.upscaleSharpen,
    fb.displayDefaults.upscaleSharpen
  );
  const uiScaleRes = pickUserOrAdmin(user.uiScale, dd?.uiScale, fb.displayDefaults.uiScale);
  const backgroundThrottleRes = pickUserOrAdmin(
    user.backgroundThrottle,
    dd ? dd.backgroundThrottleFps > 0 : undefined,
    true
  );

  // DRS config
  const drsEffective: AdminDevDRSConfig = {
    enabled: drsCfg?.enabled ?? fb.drs.enabled,
    targetFrameMs: drsCfg?.targetFrameMs ?? fb.drs.targetFrameMs,
    minScale: drsCfg?.minScale ?? fb.drs.minScale,
    maxScale: drsCfg?.maxScale ?? fb.drs.maxScale,
    stepDown: drsCfg?.stepDown ?? fb.drs.stepDown,
    stepUp: drsCfg?.stepUp ?? fb.drs.stepUp,
    cooldownMs: drsCfg?.cooldownMs ?? fb.drs.cooldownMs,
    sampleWindowFrames: drsCfg?.sampleWindowFrames ?? fb.drs.sampleWindowFrames,
  };

  // Render passes: admin locks for low-level GPU passes; user overrides for comfort/perf knobs
  const pbrNormalMapsRes = pickAdminLock(rp?.pbrNormalMaps, fb.renderPasses.pbrNormalMaps);
  const pbrOrmMapsRes = pickAdminLock(rp?.pbrOrmMaps, fb.renderPasses.pbrOrmMaps);
  const bloomEnabledRes = pickAdminLock(rp?.bloomEnabled, fb.renderPasses.bloomEnabled);
  const starfieldLayerRes = pickAdminLock(rp?.starfieldLayer, fb.renderPasses.starfieldLayer);
  const nebulaLayerRes = pickAdminLock(rp?.nebulaLayer, fb.renderPasses.nebulaLayer);
  const decalLimitRes = pickAdminLock(rp?.decalLimit, fb.renderPasses.decalLimit);

  const particleDensityRes = pickUserOrAdmin(
    user.particleDensity,
    rp?.particleDensity,
    fb.renderPasses.particleDensity
  );
  const projectileTrailsRes = pickUserOrAdmin(
    user.projectileTrails,
    rp?.projectileTrails,
    fb.renderPasses.projectileTrails
  );
  const screenShakeRes = pickUserOrAdmin(
    user.screenShake,
    rp?.screenShake,
    fb.renderPasses.screenShake
  );

  // Texture budgets (admin locks)
  const maxTextureDimRes = pickAdminLock(tb?.maxTextureDim, fb.textureBudgets.maxTextureDim);
  const mipBiasRes = pickAdminLock(tb?.mipBias, fb.textureBudgets.mipBias);
  const uploadBudgetRes = pickAdminLock(
    tb?.uploadBudgetPerFrameMs,
    fb.textureBudgets.uploadBudgetPerFrameMs
  );
  const asyncDecodeRes = pickAdminLock(tb?.asyncDecode, fb.textureBudgets.asyncDecode);
  const forceWebpRes = pickAdminLock(tb?.forceWebp, fb.textureBudgets.forceWebp);

  // Netcode: bounds & sim are admin locks; delay & adaptive toggle follow user -> admin -> fallback
  const minRenderDelayRes = pickAdminLock(nc?.minRenderDelayMs, fb.netcode.minRenderDelayMs);
  const maxRenderDelayRes = pickAdminLock(nc?.maxRenderDelayMs, fb.netcode.maxRenderDelayMs);
  const safeMinDelay = Math.max(40, Math.min(400, Math.round(minRenderDelayRes.value)));
  const safeMaxDelay = Math.max(safeMinDelay, Math.min(400, Math.round(maxRenderDelayRes.value)));

  const rawRenderDelay = pickUserOrAdmin(
    user.renderDelay,
    nc?.renderDelayMs,
    fb.netcode.renderDelayMs
  );
  const clampedRenderDelay = Math.round(clampNumber(rawRenderDelay.value, safeMinDelay, safeMaxDelay));
  const renderDelayRes: ProvenanceValue<number> =
    clampedRenderDelay !== Math.round(rawRenderDelay.value) && nc !== undefined
      ? { value: clampedRenderDelay, source: 'admin_lock' }
      : { value: clampedRenderDelay, source: rawRenderDelay.source };

  const adaptiveRenderDelayRes = pickUserOrAdmin(
    user.adaptiveRenderDelay,
    nc?.adaptiveRenderDelay,
    fb.netcode.adaptiveRenderDelay
  );
  const maxExtrapolationRes = pickAdminLock(
    nc?.maxExtrapolationMs,
    fb.netcode.maxExtrapolationMs
  );
  const coalesceWindowRes = pickAdminLock(
    nc?.snapshotCoalesceWindowMs,
    fb.netcode.snapshotCoalesceWindowMs
  );
  const simRttRes = pickAdminLock(nc?.simulatedRttMs, fb.netcode.simulatedRttMs);
  const simJitterRes = pickAdminLock(nc?.simulatedJitterMs, fb.netcode.simulatedJitterMs);

  // Compute effectiveDpr & canvasPixels exclusively for the arena WebGL2 canvas
  const cssWidth = Math.max(
    320,
    Math.floor(
      deviceInfo?.viewportWidth ??
        (typeof window !== 'undefined' ? window.innerWidth : 1920)
    )
  );
  const cssHeight = Math.max(
    240,
    Math.floor(
      deviceInfo?.viewportHeight ??
        (typeof window !== 'undefined' ? window.innerHeight : 1080)
    )
  );
  const nativeDpr = clampNumber(
    deviceInfo?.devicePixelRatio ??
      (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1),
    0.5,
    4.0
  );

  const drsActive = Boolean(
    drsState?.active || drsEffective.enabled || autoResolutionScaleRes.value
  );

  // Desired canvas backing DPR starts from resolutionScale (capped by dprCap).
  // ResolutionScale allows supersampling or subsampling independently of OS DPR while respecting dprCap.
  let effectiveDpr = clampNumber(resolutionScaleRes.value, 0.5, 2.0);
  let effectiveDprSource: ConfigSource = resolutionScaleRes.source;

  if (effectiveDpr > dprCapRes.value) {
    effectiveDpr = dprCapRes.value;
    effectiveDprSource = dprCapRes.source;
  }

  // DRS / Auto-Tune runtime override (highest precedence when active)
  if (
    drsState?.active &&
    drsState.reason === 'auto_tune' &&
    typeof drsState.currentScale === 'number' &&
    Number.isFinite(drsState.currentScale)
  ) {
    effectiveDpr = clampNumber(drsState.currentScale, 0.5, 2.0);
    effectiveDprSource = 'drs_clamp';
  } else {
    if (drsActive && drsState?.forceCap1x && effectiveDpr > 1.0) {
      effectiveDpr = 1.0;
      effectiveDprSource = 'drs_clamp';
    }
    if (
      drsActive &&
      typeof drsState?.currentScale === 'number' &&
      Number.isFinite(drsState.currentScale)
    ) {
      const drsClamped = clampNumber(
        drsState.currentScale,
        drsEffective.minScale,
        Math.min(drsEffective.maxScale, dprCapRes.value)
      );
      if (Math.abs(drsClamped - effectiveDpr) > 0.005) {
        effectiveDpr = drsClamped;
        effectiveDprSource = 'drs_clamp';
      }
    }
  }

  // Hard maxCanvasPixels ceiling (always protects GPU fill-rate; reports drs_clamp when triggered)
  const maxPixels = maxCanvasPixelsRes.value;
  let canvasWidth = Math.max(1, Math.round(cssWidth * effectiveDpr));
  let canvasHeight = Math.max(1, Math.round(cssHeight * effectiveDpr));
  let canvasPixels = canvasWidth * canvasHeight;
  let canvasPixelsSource: ConfigSource = effectiveDprSource;

  if (canvasPixels > maxPixels && maxPixels > 0) {
    const shrink = Math.sqrt(maxPixels / canvasPixels);
    effectiveDpr = Math.max(0.5, Math.floor(effectiveDpr * shrink * 100) / 100);
    canvasWidth = Math.max(1, Math.round(cssWidth * effectiveDpr));
    canvasHeight = Math.max(1, Math.round(cssHeight * effectiveDpr));
    canvasPixels = canvasWidth * canvasHeight;
    effectiveDprSource = 'drs_clamp';
    canvasPixelsSource = 'drs_clamp';
  }

  effectiveDpr = roundTo2(effectiveDpr);

  const telemetryEffective: AdminDevTelemetryConfig = {
    sampleRateMs: tm?.sampleRateMs ?? fb.telemetry.sampleRateMs,
    longTaskThresholdMs: tm?.longTaskThresholdMs ?? fb.telemetry.longTaskThresholdMs,
    presetLabel: tm?.presetLabel || fb.telemetry.presetLabel,
    exportRingBufferSize: tm?.exportRingBufferSize ?? fb.telemetry.exportRingBufferSize,
  };

  // Avoid unused warning while documenting nativeDpr availability
  void nativeDpr;

  const values: EffectiveDisplayValues = {
    display: {
      rendererMode: rendererModeRes.value,
      resolutionScale: roundTo2(resolutionScaleRes.value),
      dprCap: roundTo2(dprCapRes.value),
      effectiveDpr,
      canvasWidth,
      canvasHeight,
      canvasPixels,
      maxCanvasPixels: maxPixels,
      autoResolutionScale: autoResolutionScaleRes.value,
      targetFpsCap: targetFpsCapRes.value,
      vsyncHint: dd?.vsyncHint ?? fb.displayDefaults.vsyncHint,
      backgroundThrottle: backgroundThrottleRes.value,
      backgroundThrottleFps:
        dd?.backgroundThrottleFps ?? fb.displayDefaults.backgroundThrottleFps,
      upscaleSharpen: roundTo2(upscaleSharpenRes.value),
      uiScale: roundTo2(uiScaleRes.value),
    },
    drs: drsEffective,
    renderPasses: {
      pbrNormalMaps: pbrNormalMapsRes.value,
      pbrOrmMaps: pbrOrmMapsRes.value,
      bloomEnabled: bloomEnabledRes.value,
      starfieldLayer: starfieldLayerRes.value,
      nebulaLayer: nebulaLayerRes.value,
      particleDensity: roundTo2(particleDensityRes.value),
      projectileTrails: projectileTrailsRes.value,
      screenShake: screenShakeRes.value,
      decalLimit: decalLimitRes.value,
    },
    textureBudgets: {
      maxTextureDim: maxTextureDimRes.value,
      mipBias: roundTo2(mipBiasRes.value),
      uploadBudgetPerFrameMs: uploadBudgetRes.value,
      asyncDecode: asyncDecodeRes.value,
      forceWebp: forceWebpRes.value,
    },
    netcode: {
      renderDelayMs: renderDelayRes.value,
      adaptiveRenderDelay: adaptiveRenderDelayRes.value,
      minRenderDelayMs: safeMinDelay,
      maxRenderDelayMs: safeMaxDelay,
      maxExtrapolationMs: maxExtrapolationRes.value,
      snapshotCoalesceWindowMs: coalesceWindowRes.value,
      simulatedRttMs: simRttRes.value,
      simulatedJitterMs: simJitterRes.value,
    },
    telemetry: telemetryEffective,
  };

  const sources: EffectiveDisplaySources = {
    rendererMode: rendererModeRes.source,
    resolutionScale: resolutionScaleRes.source,
    dprCap: dprCapRes.source,
    effectiveDpr: effectiveDprSource,
    canvasPixels: canvasPixelsSource,
    maxCanvasPixels: maxCanvasPixelsRes.source,
    autoResolutionScale: autoResolutionScaleRes.source,
    targetFpsCap: targetFpsCapRes.source,
    backgroundThrottle: backgroundThrottleRes.source,
    upscaleSharpen: upscaleSharpenRes.source,
    uiScale: uiScaleRes.source,
    pbrNormalMaps: pbrNormalMapsRes.source,
    pbrOrmMaps: pbrOrmMapsRes.source,
    bloomEnabled: bloomEnabledRes.source,
    starfieldLayer: starfieldLayerRes.source,
    nebulaLayer: nebulaLayerRes.source,
    particleDensity: particleDensityRes.source,
    projectileTrails: projectileTrailsRes.source,
    screenShake: screenShakeRes.source,
    decalLimit: decalLimitRes.source,
    maxTextureDim: maxTextureDimRes.source,
    mipBias: mipBiasRes.source,
    uploadBudgetPerFrameMs: uploadBudgetRes.source,
    asyncDecode: asyncDecodeRes.source,
    forceWebp: forceWebpRes.source,
    renderDelayMs: renderDelayRes.source,
    adaptiveRenderDelay: adaptiveRenderDelayRes.source,
    minRenderDelayMs: minRenderDelayRes.source,
    maxRenderDelayMs: maxRenderDelayRes.source,
    maxExtrapolationMs: maxExtrapolationRes.source,
    snapshotCoalesceWindowMs: coalesceWindowRes.source,
    simulatedRttMs: simRttRes.source,
    simulatedJitterMs: simJitterRes.source,
  };

  const summary: EffectiveConfigExportSummary = {
    resolutionScale: {
      value: values.display.resolutionScale,
      source: sources.resolutionScale,
    },
    dprCap: {
      value: values.display.dprCap,
      source: sources.dprCap,
    },
    effectiveDpr: {
      value: values.display.effectiveDpr,
      source: sources.effectiveDpr,
    },
    canvasPixels: {
      value: values.display.canvasPixels,
      source: sources.canvasPixels,
    },
    adaptiveRenderDelay: {
      value: values.netcode.adaptiveRenderDelay,
      source: sources.adaptiveRenderDelay,
    },
    renderDelayMs: {
      value: values.netcode.renderDelayMs,
      source: sources.renderDelayMs,
    },
    presetLabel: values.telemetry.presetLabel,
  };

  return { values, sources, summary };
}

interface DisplayConfigStoreState {
  adminConfig: PublicDevTuningConfig | null;
  userSettings: PlayerDisplaySettings;
  drsState: DrsRuntimeState;
  lastDeviceInfo: DeviceDisplayInfo;

  setAdminConfig: (cfg: PublicDevTuningConfig | null) => void;
  setUserSetting: <K extends keyof Omit<PlayerDisplaySettings, 'preset'>>(
    key: K,
    value: PlayerDisplaySettings[K]
  ) => void;
  applyPlayerPreset: (
    preset: SelectablePlayerDisplayPreset,
    extra?: Partial<Omit<PlayerDisplaySettings, 'preset'>>
  ) => void;
  resetToAdminDefault: () => void;
  setDrsState: (patch: Partial<DrsRuntimeState>) => void;
  setDeviceInfo: (info: DeviceDisplayInfo) => void;
  getEffectiveConfig: (overrideDeviceInfo?: DeviceDisplayInfo) => ResolvedEffectiveDisplayConfig;
}

const initialUserSettings =
  typeof window !== 'undefined' ? loadPlayerDisplaySettings() : {};

// Module-level memo cache so 60-144Hz callers (framePacingController, buildArenaFrame, webgl2Renderer)
// incur zero object allocations when display inputs have not changed.
let _cachedAdminCfg: PublicDevTuningConfig | null | undefined = undefined;
let _cachedUserSettings: PlayerDisplaySettings | undefined = undefined;
let _cachedDrsState: DrsRuntimeState | undefined = undefined;
let _cachedDpr = -1;
let _cachedVw = -1;
let _cachedVh = -1;
let _cachedResolved: ResolvedEffectiveDisplayConfig | null = null;

export const useDisplayConfigStore = create<DisplayConfigStoreState>((set, get) => ({
  adminConfig: null,
  userSettings: initialUserSettings,
  drsState: {
    active: false,
    currentScale: null,
    forceCap1x: false,
  },
  lastDeviceInfo: {},

  setAdminConfig: (cfg) => {
    set({ adminConfig: cfg });
  },

  setUserSetting: (key, value) => {
    const prev = get().userSettings;
    const next: PlayerDisplaySettings = sanitizePlayerDisplaySettings({
      ...prev,
      [key]: value,
      preset: 'custom',
    });
    savePlayerDisplaySettings(next);
    set({ userSettings: next });
  },

  applyPlayerPreset: (preset, extra) => {
    const profile = PLAYER_DISPLAY_PRESETS[preset];
    if (!profile) return;
    const prev = get().userSettings;
    const next: PlayerDisplaySettings = sanitizePlayerDisplaySettings({
      ...prev,
      ...profile,
      ...extra,
      preset,
    });
    savePlayerDisplaySettings(next);
    set({ userSettings: next });
  },

  resetToAdminDefault: () => {
    savePlayerDisplaySettings({});
    set({
      userSettings: {},
      drsState: {
        active: false,
        currentScale: null,
        forceCap1x: false,
        reason: undefined,
      },
    });
  },

  setDrsState: (patch) => {
    const cur = get().drsState;
    const next: DrsRuntimeState = {
      active: patch.active ?? cur.active,
      currentScale: patch.currentScale !== undefined ? patch.currentScale : cur.currentScale,
      forceCap1x: patch.forceCap1x ?? cur.forceCap1x,
      reason:
        'reason' in patch
          ? patch.reason
          : patch.currentScale === null
          ? undefined
          : cur.reason,
    };
    if (
      next.active === cur.active &&
      next.currentScale === cur.currentScale &&
      next.forceCap1x === cur.forceCap1x &&
      next.reason === cur.reason
    ) {
      return;
    }
    set({ drsState: next });
  },

  setDeviceInfo: (info) => {
    const cur = get().lastDeviceInfo;
    if (
      cur.devicePixelRatio === info.devicePixelRatio &&
      cur.viewportWidth === info.viewportWidth &&
      cur.viewportHeight === info.viewportHeight
    ) {
      return;
    }
    set({ lastDeviceInfo: info });
  },

  getEffectiveConfig: (overrideDeviceInfo) => {
    const state = get();
    const info = overrideDeviceInfo ?? state.lastDeviceInfo;
    const dpr =
      info?.devicePixelRatio ??
      (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    const vw =
      info?.viewportWidth ??
      (typeof window !== 'undefined' ? window.innerWidth : 1920);
    const vh =
      info?.viewportHeight ??
      (typeof window !== 'undefined' ? window.innerHeight : 1080);

    if (
      _cachedResolved !== null &&
      _cachedAdminCfg === state.adminConfig &&
      _cachedUserSettings === state.userSettings &&
      _cachedDrsState === state.drsState &&
      _cachedDpr === dpr &&
      _cachedVw === vw &&
      _cachedVh === vh
    ) {
      return _cachedResolved;
    }

    const resolved = resolveEffectiveDisplayConfig(
      state.adminConfig,
      state.userSettings,
      state.drsState,
      { devicePixelRatio: dpr, viewportWidth: vw, viewportHeight: vh }
    );
    _cachedAdminCfg = state.adminConfig;
    _cachedUserSettings = state.userSettings;
    _cachedDrsState = state.drsState;
    _cachedDpr = dpr;
    _cachedVw = vw;
    _cachedVh = vh;
    _cachedResolved = resolved;
    return resolved;
  },
}));
