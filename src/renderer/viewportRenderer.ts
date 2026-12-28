// src/renderer/viewportRenderer.ts
// Swappable, stateless ViewportRenderer contract shared by Sandbox, TDM, and Space Pirates.
// Viewports produce plain ViewportFrameState data and talk only to this interface, allowing
// Canvas2DRenderer to be swapped for PixiRenderer / WebGPURenderer later without touching game modes.
import type { CombatFxKind, FieldKind } from '../parsers/spacePiratesArenaCodec';
import type { RenderableEnvObject } from '../utils/envRenderer';
import type { GlowColor } from './vfxSprites';
import type { ViewportCameraState } from './viewportCamera';

export interface ViewportRendererInitOptions {
  backgroundColor?: string;
}

export interface RenderStarDot {
  x: number;
  y: number;
  r: number;
  alpha: number;
}

export type RenderBackdrop =
  | {
      kind: 'grid';
      spacing: number;
      lineColor: string;
      borderColor?: string;
      borderWidth?: number;
      /** When true, extend the faint tactical grid edge-to-edge across the entire visible canvas. */
      infiniteGrid?: boolean;
    }
  | {
      kind: 'arena';
      fillColor: string;
      glowColor?: string;
      gridSpacing: number;
      gridColor: string;
      borderColor: string;
      stars?: readonly RenderStarDot[];
    };

export interface RenderBeacon {
  x: number;
  y: number;
  radius: number;
  color: string;
  occupied: boolean;
  label: string;
}

export interface RenderCargoBox {
  id: number;
  x: number;
  y: number;
  size: number;
  color: string;
}

export interface RenderLegacyRock {
  id: number;
  x: number;
  y: number;
  radius: number;
  isNode: boolean;
  color: string;
}

export type RenderFaction = 'player' | 'enemy' | 'neutral';

export interface RenderCryoCloud {
  id: number;
  x: number;
  y: number;
  radius: number;
  ratio: number;
  color?: string;
  accentColor?: string;
  faction?: RenderFaction;
}

export interface RenderTacticalField {
  id: number;
  x: number;
  y: number;
  radius: number;
  ratio: number;
  fieldKind: FieldKind;
  armed: boolean;
  faction: RenderFaction;
  color?: string;
  accentColor?: string;
}

export interface RenderCombatFxEvent {
  fxKind: CombatFxKind;
  x: number;
  y: number;
  auxX: number;
  auxY: number;
  seatIndex: number;
  faction: RenderFaction;
  cosmeticKitId: number;
}

export interface RenderBeam {
  id?: string;
  ox: number;
  oy: number;
  ex: number;
  ey: number;
  width: number;
  color: string;
  accentColor?: string;
  piercing?: boolean;
  faction?: RenderFaction;
}

export interface RenderVortexMine {
  id?: number | string;
  x: number;
  y: number;
  radius: number;
  triggered: boolean;
  color?: string;
  accentColor?: string;
  faction?: RenderFaction;
}

export interface RenderWormhole {
  id?: number | string;
  ox: number;
  oy: number;
  ex: number;
  ey: number;
  radius: number;
  color: string;
  accentColor?: string;
  isTow?: boolean;
  faction?: RenderFaction;
}

export interface RenderResourceNode {
  id: number;
  x: number;
  y: number;
  radius: number;
  color: string;
  label: string;
  depleted: boolean;
}

export interface RenderWreckField {
  id: number;
  x: number;
  y: number;
  label: string;
  hasAmmo: boolean;
}

export interface RenderRadarBlip {
  x: number;
  y: number;
  label: string;
  color?: string;
}

export interface RenderUnitUmbrellaArc {
  radius: number;
  arcDeg: number;
  color: string;
}

export interface RenderUnitRingQuadrants {
  front: boolean;
  starboard: boolean;
  rear: boolean;
  port: boolean;
}

export interface RenderUnitRing {
  radius: number;
  strokeColor: string;
  strokeAlpha?: number;
  lineWidth?: number;
  fillColor?: string;
  fillAlpha?: number;
  dashed?: boolean;
  /** Optional 4-quadrant shield visibility mask; omitted draws a full 360° ring. */
  quadrants?: RenderUnitRingQuadrants;
}

export interface RenderUnitRangeCircle {
  radius: number;
  color: string;
  alpha: number;
}

export interface RenderUnitBar {
  yOffset: number;
  width: number;
  height: number;
  ratio: number;
  fillColor: string;
  bgColor?: string;
}

export interface RenderUnitLabel {
  text: string;
  yOffset: number;
  color: string;
  fontSize: number;
  bold?: boolean;
}

export interface RenderUnitShieldArcs {
  radius: number;
  front: number;
  rear: number;
  port: number;
  starboard: number;
}

export interface RenderHarvesterOverlay {
  ringRadius: number;
  cargoRatio: number;
  cargoColor: string;
  isHarvesting: boolean;
  beamColor: string;
  beamLength: number;
}

export interface RenderUnit {
  id: string;
  unitType: string;
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  faction?: 'player' | 'enemy' | 'neutral';
  factionColor?: string;
  isFiring?: boolean;
  hpRatio?: number;
  shieldRatio?: number;
  angle: number;
  size: number;
  alpha?: number;
  fallbackColor: string;
  /** Strictly aesthetic Command Base procedural preset key (skips ship PNG when set). */
  baseVisualPreset?: string;
  ring?: RenderUnitRing;
  /** Faction hull silhouette outline drawn when outer shield ring is completely broken. */
  hullOutlineColor?: string;
  stealthRingRadius?: number;
  hitbox?: boolean;
  ranges?: RenderUnitRangeCircle[];
  thrustFlames?: boolean;
  thrustScale?: number;
  plumeColor?: GlowColor;
  flagshipMuzzleFlash?: boolean;
  muzzleFlashDot?: boolean;
  shieldArcs?: RenderUnitShieldArcs;
  umbrellaArc?: RenderUnitUmbrellaArc;
  harvester?: RenderHarvesterOverlay;
  velocityVector?: { vx: number; vy: number; scale: number; color: string };
  bars?: RenderUnitBar[];
  labels?: RenderUnitLabel[];
  /** Compact uint16 cosmetic wire IDs (0 = default/none; zero string lookups in 60Hz hot path). */
  cosmeticSkinId?: number;
  cosmeticLiveryId?: number;
  cosmeticTrailId?: number;
  cosmeticShieldId?: number;
  cosmeticKitId?: number;
}

export type RenderProjectileKind =
  | 'dot'
  | 'laser'
  | 'rotary'
  | 'ion'
  | 'railgun'
  | 'torpedo'
  | 'cryo'
  | 'plasma'
  | 'flak'
  | 'vortex_mine'
  | 'phase_dart'
  | 'nanite_pod'
  | 'artillery'
  | 'sabotage';

export interface RenderProjectile {
  id?: string;
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  kind: RenderProjectileKind;
  color: string;
  accentColor?: string;
  radius?: number;
  faction?: RenderFaction;
  cosmeticKitId?: number;
}

export interface RenderGhostSprite {
  unitType: string;
  x: number;
  y: number;
  size: number;
  ringColor: string;
  alpha?: number;
}

export interface RenderFloatingText {
  text: string;
  x: number;
  y: number;
  color: string;
  fontSize: number;
  alpha: number;
}

export interface ViewportFrameState {
  now: number;
  worldWidth: number;
  worldHeight: number;
  backgroundColor: string;
  /** When true, strictly clip background, objects, units, VFX, and 2D overlays to [0..worldWidth, 0..worldHeight]. */
  clipToWorldBounds?: boolean;
  backdrop?: RenderBackdrop;
  beacons?: readonly RenderBeacon[];
  legacyRocks?: readonly RenderLegacyRock[];
  cargoBoxes?: readonly RenderCargoBox[];
  cryoClouds?: readonly RenderCryoCloud[];
  tacticalFields?: readonly RenderTacticalField[];
  combatFxEvents?: readonly RenderCombatFxEvent[];
  beams?: readonly RenderBeam[];
  vortexMines?: readonly RenderVortexMine[];
  wormholes?: readonly RenderWormhole[];
  resourceNodes?: readonly RenderResourceNode[];
  wrecks?: readonly RenderWreckField[];
  radarBlips?: readonly RenderRadarBlip[];
  units: readonly RenderUnit[];
  projectiles: readonly RenderProjectile[];
  ghostSprite?: RenderGhostSprite | null;
  floatingTexts?: readonly RenderFloatingText[];
}

/**
 * Single rendering interface implemented by Canvas2DRenderer (and any future Pixi/WebGPU renderer).
 */
export interface ViewportRenderer {
  init(canvas: HTMLCanvasElement, options?: ViewportRendererInitOptions): void;
  resize(width: number, height: number, dpr?: number): void;
  setEnvObjects(
    envObjects: readonly RenderableEnvObject[],
    colorByResourceEnum?: Record<number, string>
  ): void;
  render(frame: ViewportFrameState, camera: ViewportCameraState): void;
  destroy(): void;
}
