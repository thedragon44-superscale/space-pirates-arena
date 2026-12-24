// src/config/settingsStore.ts
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type RendererMode = 'webgl2' | 'canvas2d';
export type ResolutionScale = '1x' | '1.5x' | 'native';
export type MatchHudSide = 'right' | 'left';
export type VideoPreset = 'esports' | 'balanced' | 'ultra' | 'custom';
export type SelectableVideoPreset = Exclude<VideoPreset, 'custom'>;
export type SeatColorPalette =
  | 'default'
  | 'okabe_ito'
  | 'deuteranopia'
  | 'tritanopia'
  | 'high_contrast';

export const SEAT_COLOR_PALETTES: Record<
  SeatColorPalette,
  readonly [string, string, string, string]
> = {
  default: ['#22d3ee', '#34d399', '#fbbf24', '#c084fc'],       // Cyan, Emerald, Amber, Violet
  okabe_ito: ['#56b4e9', '#e69f00', '#cc79a7', '#f0e442'],     // Okabe-Ito universal safe
  deuteranopia: ['#38bdf8', '#f59e0b', '#f472b6', '#e2e8f0'],  // Red-green safe high separation
  tritanopia: ['#fb7185', '#2dd4bf', '#facc15', '#a78bfa'],    // Blue-yellow safe
  high_contrast: ['#00f0ff', '#ff2e93', '#ffe600', '#7cff00'], // Esports high-luminance contrast
} as const;

export const SEAT_PALETTE_LABELS: Record<SeatColorPalette, string> = {
  default: 'Default Tactical',
  okabe_ito: 'Okabe-Ito (Universal)',
  deuteranopia: 'Deuteranopia / Protanopia',
  tritanopia: 'Tritanopia',
  high_contrast: 'Esports High Contrast',
};

export interface VideoPresetPatch {
  resolutionScale: ResolutionScale;
  autoResolutionScale: boolean;
  dynamicLighting: boolean;
  bloomIntensity: number;
  spaceDistortion: boolean;
  fxaaEnabled: boolean;
  cameraShakeEnabled: boolean;
  groundingShadows: boolean;
  particleDensityMultiplier: number;
  allyVfxOpacity: number;
  enemyVfxOpacity: number;
}

export const VIDEO_PRESET_CONFIGS: Record<SelectableVideoPreset, VideoPresetPatch> = {
  esports: {
    resolutionScale: '1x',
    autoResolutionScale: true,
    dynamicLighting: true,
    bloomIntensity: 0.15,
    spaceDistortion: false,
    fxaaEnabled: true,
    cameraShakeEnabled: false,
    groundingShadows: false,
    particleDensityMultiplier: 0.7,
    allyVfxOpacity: 0.75,
    enemyVfxOpacity: 1.0,
  },
  balanced: {
    resolutionScale: '1.5x',
    autoResolutionScale: true,
    dynamicLighting: true,
    bloomIntensity: 0.65,
    spaceDistortion: true,
    fxaaEnabled: true,
    cameraShakeEnabled: true,
    groundingShadows: true,
    particleDensityMultiplier: 1.0,
    allyVfxOpacity: 1.0,
    enemyVfxOpacity: 1.0,
  },
  ultra: {
    resolutionScale: 'native',
    autoResolutionScale: false,
    dynamicLighting: true,
    bloomIntensity: 1.05,
    spaceDistortion: true,
    fxaaEnabled: true,
    cameraShakeEnabled: true,
    groundingShadows: true,
    particleDensityMultiplier: 1.35,
    allyVfxOpacity: 1.0,
    enemyVfxOpacity: 1.0,
  },
};

export const VIDEO_PRESET_META: Record<
  SelectableVideoPreset,
  { label: string; description: string }
> = {
  esports: {
    label: 'Esports Competitive',
    description: 'Max clarity, minimal bloom/distortion, steady 1x DPR & reduced ally VFX clutter',
  },
  balanced: {
    label: 'Balanced',
    description: 'Default Intel iGPU-friendly HDR bloom, grounding shadows & 1.5x DPR cap',
  },
  ultra: {
    label: 'Ultra Cinematic',
    description: 'Full HDR bloom, gravitational distortion, grounding shadows & native DPR ceiling',
  },
};

const PRESET_TRACKED_KEYS = new Set<string>([
  'resolutionScale',
  'autoResolutionScale',
  'dynamicLighting',
  'bloomIntensity',
  'spaceDistortion',
  'fxaaEnabled',
  'cameraShakeEnabled',
  'groundingShadows',
  'particleDensityMultiplier',
  'allyVfxOpacity',
  'enemyVfxOpacity',
]);

export function getSeatPaletteColors(
  palette?: SeatColorPalette
): readonly [string, string, string, string] {
  const active = palette ?? useSettingsStore.getState().seatColorPalette ?? 'default';
  return SEAT_COLOR_PALETTES[active] ?? SEAT_COLOR_PALETTES.default;
}

export function getSeatColor(seatIndex: number, palette?: SeatColorPalette): string {
  const colors = getSeatPaletteColors(palette);
  return colors[seatIndex] ?? colors[0];
}

export function resolveEffectiveDpr(explicitDpr?: number, forceCap1x = false): number {
  if (forceCap1x) return 1;
  const nativeDpr = Math.min(Math.max(1, explicitDpr ?? window.devicePixelRatio ?? 1), 2);
  const scale = useSettingsStore.getState().resolutionScale ?? '1.5x';
  if (scale === '1x') return 1;
  if (scale === '1.5x') return Math.min(nativeDpr, 1.5);
  return nativeDpr;
}

export const MATCH_DIALOGUE_STORAGE_KEY = 'match_dialogue_enabled';

function readInitialMatchDialogueEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(MATCH_DIALOGUE_STORAGE_KEY);
    if (raw === 'false' || raw === '0') return false;
    if (raw === 'true' || raw === '1') return true;
  } catch {
    // ignore storage errors
  }
  return true;
}

function persistMatchDialogueEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(MATCH_DIALOGUE_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

interface DeveloperSettings {
  rendererMode: RendererMode;       // Ultra WebGL2 (normal-mapped shaders) vs Standard Canvas2D
  videoPreset: VideoPreset;         // Esports Competitive / Balanced / Ultra Cinematic / Custom
  seatColorPalette: SeatColorPalette; // Colorblind-safe & high-contrast 4-seat color palette
  resolutionScale: ResolutionScale; // DPR cap: 1x (fastest), 1.5x (crisp balanced), native (up to 2x)
  autoResolutionScale: boolean;     // Auto-cap DPR to 1x on software WebGL or GPU fill-rate stalls
  dynamicLighting: boolean;         // Real-time weapon/explosion point lights in WebGL2
  bloomIntensity: number;           // Dual-Kawase HDR Bloom strength (0.0 Off .. 1.5)
  spaceDistortion: boolean;         // Singularity Rift gravitational lensing & explosion shockwave ripples
  fxaaEnabled: boolean;             // Single-pass FXAA 3.11 anti-aliasing in WebGL2 composite pass
  cameraShakeEnabled: boolean;      // Proximity-weighted camera micro-shake on nearby explosions
  groundingShadows: boolean;        // GPU Pass 4 anti-sun grounding drop-shadows beneath ships & bases
  allyVfxOpacity: number;           // 0.15 .. 1.0 opacity multiplier for allied/friendly VFX
  enemyVfxOpacity: number;          // 0.25 .. 1.0 opacity multiplier for hostile/enemy VFX
  animatedMenuBackdrop: boolean;    // Continuous 2D starfield animation on menus (off = static crisp starfield for 60 FPS UI)
  audioMuted: boolean;              // Master mute for game SFX & music
  sfxVolume: number;                // 0.0 .. 1.0 combat & UI sound effects volume
  musicVolume: number;              // 0.0 .. 1.0 background music volume
  menuBgmTrack: string;             // Local per-client menu BGM ("none", "pit", "boss", or "bundled:<file>.mp3")
  matchDialogueEnabled: boolean;    // Persisted match_dialogue_enabled toggle for live Comms-HUD & voice barks
  matchHudSide: MatchHudSide;       // Persisted broadcast sidebar dock edge ('right' | 'left')
  showMatchControlsRibbon: boolean; // Persisted bottom-center dismissible match controls strip
  renderDelay: number;              // Base/fixed interpolation buffer delay (ms); 75ms gives ~25ms jitter headroom at 20Hz combat broadcasts
  adaptiveRenderDelay: boolean;     // Smoothly expand renderDelay up to 250ms during WAN jitter/stalls (false = fixed renderDelay)
  debugCollisions: boolean;         // Toggle bounding box wireframes
  debugRadarRanges: boolean;        // Toggle sensor and aggro circles
  particleDensityMultiplier: number;// Scale explosion/exhaust particles
  aiUpdateIntervalTicks: number;    // Simulation frequency tuning
  netSimulatedLatency: number;      // Test network lag locally

  setSetting: <K extends keyof DeveloperSettings>(key: K, value: DeveloperSettings[K]) => void;
  applyVideoPreset: (preset: SelectableVideoPreset) => void;
  resetToDefaults: () => void;
}

const DEFAULT_SETTINGS = {
  rendererMode: 'webgl2' as RendererMode,
  videoPreset: 'balanced' as VideoPreset,
  seatColorPalette: 'default' as SeatColorPalette,
  ...VIDEO_PRESET_CONFIGS.balanced,
  animatedMenuBackdrop: false,
  audioMuted: false,
  sfxVolume: 0.7,
  musicVolume: 0.35,
  menuBgmTrack: 'none',
  matchDialogueEnabled: readInitialMatchDialogueEnabled(),
  matchHudSide: 'right' as MatchHudSide,
  showMatchControlsRibbon: true,
  renderDelay: 75,
  adaptiveRenderDelay: true,
  debugCollisions: false,
  debugRadarRanges: false,
  aiUpdateIntervalTicks: 1,
  netSimulatedLatency: 0,
};

export const useSettingsStore = create<DeveloperSettings>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      setSetting: (key, value) => {
        if (key === 'matchDialogueEnabled') {
          persistMatchDialogueEnabled(Boolean(value));
        }
        let nextVal: unknown = value;
        if (key === 'allyVfxOpacity' && typeof value === 'number') {
          nextVal = Math.max(0.15, Math.min(1, value));
        } else if (key === 'enemyVfxOpacity' && typeof value === 'number') {
          nextVal = Math.max(0.25, Math.min(1, value));
        }
        if (PRESET_TRACKED_KEYS.has(key as string)) {
          set({ [key]: nextVal, videoPreset: 'custom' } as Partial<DeveloperSettings>);
        } else {
          set({ [key]: nextVal } as Partial<DeveloperSettings>);
        }
      },
      applyVideoPreset: (preset) => {
        const patch = VIDEO_PRESET_CONFIGS[preset];
        if (!patch) return;
        set({ ...patch, videoPreset: preset });
      },
      resetToDefaults: () => {
        persistMatchDialogueEnabled(true);
        set({ ...DEFAULT_SETTINGS, matchDialogueEnabled: true });
      },
    }),
    {
      name: 'space-tactics-dev-settings',
    }
  )
);
