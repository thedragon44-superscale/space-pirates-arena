// src/renderer/vfx/vfxTypes.ts
// Shared pool caps, palette lookup tables, and public option/sample interfaces for VfxEngine.
import type { GlowColor } from '../vfxSprites';

export const MAX_PARTICLES = 1200;
export const MAX_RINGS = 64;
export const MAX_SHIELD_ARCS = 48;
export const MAX_CAP_KILLS = 12;
export const MAX_LANCES = 24;
export const MAX_LIGHTNING_ARCS = 32;
export const MAX_FLAK_BURSTS = 24;

export const COLOR_LIST: readonly GlowColor[] = [
  'cyan',
  'blue',
  'amber',
  'rose',
  'violet',
  'ice',
  'emerald',
  'white',
];

export const COLOR_INDEX: Record<GlowColor, number> = {
  cyan: 0,
  blue: 1,
  amber: 2,
  rose: 3,
  violet: 4,
  ice: 5,
  emerald: 6,
  white: 7,
};

export const CORE_HEX: readonly string[] = [
  '#e0f2fe',
  '#dbeafe',
  '#fef3c7',
  '#ffe4e6',
  '#f3e8ff',
  '#f0f9ff',
  '#d1fae5',
  '#ffffff',
];

export const RING_RGB: readonly string[] = [
  '34, 211, 238',
  '96, 165, 250',
  '251, 191, 36',
  '251, 113, 133',
  '192, 132, 252',
  '125, 211, 252',
  '52, 211, 153',
  '255, 255, 255',
];

export const LIGHT_RGB: readonly [number, number, number][] = [
  [0.2, 0.88, 1.0],  // cyan
  [0.35, 0.65, 1.0], // blue
  [1.0, 0.68, 0.22], // amber
  [1.0, 0.3, 0.48],  // rose
  [0.72, 0.42, 1.0], // violet
  [0.55, 0.86, 1.0], // ice
  [0.25, 0.92, 0.62],// emerald
  [1.0, 0.98, 0.94], // white
];

export interface TrackedUnit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  size: number;
  faction: 'player' | 'enemy' | 'neutral';
  shieldRatio: number;
  cosmeticKitId: number;
  lastMuzzleMs: number;
  lastRcsMs: number;
  lastBreachMs: number;
  lastSeenFrame: number;
}

/** Off-match Studio/Inspect preview of a kit's signature death FX (deathFxStyle 0..5). */
export interface SignatureDeathPreviewOptions {
  x: number;
  y: number;
  size?: number;
  kitWireId?: number;
  deathFxStyle?: number;
}

export interface VfxEngineUpdateOptions {
  /** Emit legacy Canvas2D engine exhaust orb motes (disabled in WebGL2 where RibbonTrailBatcher owns thruster trails). */
  emitEngineMotes?: boolean;
  /** Emit legacy Canvas2D muzzle flash orbs/sparks (disabled in WebGL2 where VfxBatcher owns kit muzzle styles). */
  emitMuzzleFlashes?: boolean;
  /** Emit legacy Canvas2D cyan shield impact rings/arcs (disabled in WebGL2 where ShieldBatcher owns kit shield ripples). */
  emitShieldImpacts?: boolean;
}

export interface VfxLightSample {
  x: number;
  y: number;
  radius: number;
  r: number;
  g: number;
  b: number;
}

export interface VfxDistortionSample {
  x: number;
  y: number;
  radius: number;
  strength: number;
  progress: number;
}
