// src/config/settingsStore.ts
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type RendererMode = 'webgl2' | 'canvas2d';
export type ResolutionScale = '1x' | '1.5x' | 'native';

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
  resolutionScale: ResolutionScale; // DPR cap: 1x (fastest), 1.5x (crisp balanced), native (up to 2x)
  autoResolutionScale: boolean;     // Auto-cap DPR to 1x on software WebGL or GPU fill-rate stalls
  dynamicLighting: boolean;         // Real-time weapon/explosion point lights in WebGL2
  bloomIntensity: number;           // Dual-Kawase HDR Bloom strength (0.0 Off .. 1.5)
  spaceDistortion: boolean;         // Singularity Rift gravitational lensing & explosion shockwave ripples
  cameraShakeEnabled: boolean;      // Proximity-weighted camera micro-shake on nearby explosions
  animatedMenuBackdrop: boolean;    // Continuous 2D starfield animation on menus (off = static crisp starfield for 60 FPS UI)
  audioMuted: boolean;              // Master mute for game SFX & music
  sfxVolume: number;                // 0.0 .. 1.0 combat & UI sound effects volume
  musicVolume: number;              // 0.0 .. 1.0 background music volume
  menuBgmTrack: string;             // Local per-client menu BGM ("none", "pit", "boss", or "bundled:<file>.mp3")
  matchDialogueEnabled: boolean;    // Persisted match_dialogue_enabled toggle for live Comms-HUD & voice barks
  renderDelay: number;              // Base/fixed interpolation buffer delay (ms); 75ms gives ~25ms jitter headroom at 20Hz combat broadcasts
  adaptiveRenderDelay: boolean;     // Smoothly expand renderDelay up to 250ms during WAN jitter/stalls (false = fixed renderDelay)
  debugCollisions: boolean;         // Toggle bounding box wireframes
  debugRadarRanges: boolean;        // Toggle sensor and aggro circles
  particleDensityMultiplier: number;// Scale explosion/exhaust particles
  aiUpdateIntervalTicks: number;    // Simulation frequency tuning
  netSimulatedLatency: number;      // Test network lag locally
  
  setSetting: <K extends keyof DeveloperSettings>(key: K, value: DeveloperSettings[K]) => void;
  resetToDefaults: () => void;
}

const DEFAULT_SETTINGS = {
  rendererMode: 'webgl2' as RendererMode,
  resolutionScale: '1.5x' as ResolutionScale,
  autoResolutionScale: true,
  dynamicLighting: true,
  bloomIntensity: 0.65,
  spaceDistortion: true,
  cameraShakeEnabled: true,
  animatedMenuBackdrop: false,
  audioMuted: false,
  sfxVolume: 0.7,
  musicVolume: 0.35,
  menuBgmTrack: 'none',
  matchDialogueEnabled: readInitialMatchDialogueEnabled(),
  renderDelay: 75,
  adaptiveRenderDelay: true,
  debugCollisions: false,
  debugRadarRanges: false,
  particleDensityMultiplier: 1.0,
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
        set({ [key]: value });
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
