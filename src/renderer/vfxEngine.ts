// src/renderer/vfxEngine.ts
// Zero-GC pre-allocated combat VFX & particle engine for Canvas2DRenderer.
// Reactively detects unit destruction, shield impacts, weapon muzzle flashes, and
// engine ion exhaust trails from consecutive ViewportFrameState snapshots.

import { useDisplayConfigStore } from '../config/displayConfigResolver';
import { useGraphicsConfigStore } from '../config/graphicsConfig';
import { useSettingsStore } from '../config/settingsStore';
import { CombatFxKind } from '../parsers/spacePiratesArenaCodec';
import type { WorldBounds } from './viewportCamera';
import type { RenderCombatFxEvent, RenderProjectile, RenderUnit } from './viewportRenderer';
import { GlowColor, getGlowSprite } from './vfxSprites';
import { resolveCosmeticKit } from './webgl2/cosmeticKitLut';

const MAX_PARTICLES = 1200;
const MAX_RINGS = 64;
const MAX_SHIELD_ARCS = 48;
const MAX_CAP_KILLS = 12;
const MAX_LANCES = 24;
const MAX_LIGHTNING_ARCS = 32;
const MAX_FLAK_BURSTS = 24;

const COLOR_LIST: readonly GlowColor[] = [
  'cyan',
  'blue',
  'amber',
  'rose',
  'violet',
  'ice',
  'emerald',
  'white',
];

const COLOR_INDEX: Record<GlowColor, number> = {
  cyan: 0,
  blue: 1,
  amber: 2,
  rose: 3,
  violet: 4,
  ice: 5,
  emerald: 6,
  white: 7,
};

const CORE_HEX: readonly string[] = [
  '#e0f2fe',
  '#dbeafe',
  '#fef3c7',
  '#ffe4e6',
  '#f3e8ff',
  '#f0f9ff',
  '#d1fae5',
  '#ffffff',
];

const RING_RGB: readonly string[] = [
  '34, 211, 238',
  '96, 165, 250',
  '251, 191, 36',
  '251, 113, 133',
  '192, 132, 252',
  '125, 211, 252',
  '52, 211, 153',
  '255, 255, 255',
];

interface TrackedUnit {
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

const LIGHT_RGB: readonly [number, number, number][] = [
  [0.2, 0.88, 1.0],  // cyan
  [0.35, 0.65, 1.0], // blue
  [1.0, 0.68, 0.22], // amber
  [1.0, 0.3, 0.48],  // rose
  [0.72, 0.42, 1.0], // violet
  [0.55, 0.86, 1.0], // ice
  [0.25, 0.92, 0.62],// emerald
  [1.0, 0.98, 0.94], // white
];

export class VfxEngine {
  // Flat typed-array particle pool (zero GC allocations during 60Hz combat)
  private pActive = new Uint8Array(MAX_PARTICLES);
  private pX = new Float32Array(MAX_PARTICLES);
  private pY = new Float32Array(MAX_PARTICLES);
  private pVx = new Float32Array(MAX_PARTICLES);
  private pVy = new Float32Array(MAX_PARTICLES);
  private pLife = new Float32Array(MAX_PARTICLES);
  private pMaxLife = new Float32Array(MAX_PARTICLES);
  private pSize = new Float32Array(MAX_PARTICLES);
  private pDrag = new Float32Array(MAX_PARTICLES);
  private pColor = new Uint8Array(MAX_PARTICLES);
  private pKind = new Uint8Array(MAX_PARTICLES); // 0 = glow spark, 1 = streak ember
  private pKitId = new Uint16Array(MAX_PARTICLES);
  private pSecondary = new Uint8Array(MAX_PARTICLES);
  private pCursor = 0;
  private activeParticleLimit = MAX_PARTICLES;

  // Flat typed-array shockwave & shield ripple ring pool
  private rActive = new Uint8Array(MAX_RINGS);
  private rX = new Float32Array(MAX_RINGS);
  private rY = new Float32Array(MAX_RINGS);
  private rStartRadius = new Float32Array(MAX_RINGS);
  private rRadius = new Float32Array(MAX_RINGS);
  private rMaxRadius = new Float32Array(MAX_RINGS);
  private rLife = new Float32Array(MAX_RINGS);
  private rMaxLife = new Float32Array(MAX_RINGS);
  private rWidth = new Float32Array(MAX_RINGS);
  private rColor = new Uint8Array(MAX_RINGS);
  private rKitId = new Uint16Array(MAX_RINGS);
  private rSecondary = new Uint8Array(MAX_RINGS);
  private rCursor = 0;

  // Flat typed-array directional shield impact arc pool
  private sActive = new Uint8Array(MAX_SHIELD_ARCS);
  private sX = new Float32Array(MAX_SHIELD_ARCS);
  private sY = new Float32Array(MAX_SHIELD_ARCS);
  private sVx = new Float32Array(MAX_SHIELD_ARCS);
  private sVy = new Float32Array(MAX_SHIELD_ARCS);
  private sRadius = new Float32Array(MAX_SHIELD_ARCS);
  private sAngle = new Float32Array(MAX_SHIELD_ARCS);
  private sSpread = new Float32Array(MAX_SHIELD_ARCS);
  private sLife = new Float32Array(MAX_SHIELD_ARCS);
  private sMaxLife = new Float32Array(MAX_SHIELD_ARCS);
  private sCursor = 0;

  // Flat typed-array multi-stage capital destruction sequence pool (zero GC)
  private cActive = new Uint8Array(MAX_CAP_KILLS);
  private cX = new Float32Array(MAX_CAP_KILLS);
  private cY = new Float32Array(MAX_CAP_KILLS);
  private cVx = new Float32Array(MAX_CAP_KILLS);
  private cVy = new Float32Array(MAX_CAP_KILLS);
  private cSize = new Float32Array(MAX_CAP_KILLS);
  private cTimer = new Float32Array(MAX_CAP_KILLS);
  private cStage = new Uint8Array(MAX_CAP_KILLS);
  private cPrimary = new Uint8Array(MAX_CAP_KILLS);
  private cAccent = new Uint8Array(MAX_CAP_KILLS);
  private cDensity = new Float32Array(MAX_CAP_KILLS);
  private cKitId = new Uint16Array(MAX_CAP_KILLS);
  private cDeathStyle = new Uint8Array(MAX_CAP_KILLS);
  private cCursor = 0;

  // Flat typed-array fading railgun lance pool (120ms, zero GC)
  private lActive = new Uint8Array(MAX_LANCES);
  private lX0 = new Float32Array(MAX_LANCES);
  private lY0 = new Float32Array(MAX_LANCES);
  private lX1 = new Float32Array(MAX_LANCES);
  private lY1 = new Float32Array(MAX_LANCES);
  private lLife = new Float32Array(MAX_LANCES);
  private lMaxLife = new Float32Array(MAX_LANCES);
  private lColor = new Uint8Array(MAX_LANCES);
  private lKitId = new Uint16Array(MAX_LANCES);
  private lCursor = 0;

  // Flat typed-array EMP / chain lightning arc filament pool (mode 20, zero GC)
  private aActive = new Uint8Array(MAX_LIGHTNING_ARCS);
  private aX0 = new Float32Array(MAX_LIGHTNING_ARCS);
  private aY0 = new Float32Array(MAX_LIGHTNING_ARCS);
  private aX1 = new Float32Array(MAX_LIGHTNING_ARCS);
  private aY1 = new Float32Array(MAX_LIGHTNING_ARCS);
  private aLife = new Float32Array(MAX_LIGHTNING_ARCS);
  private aMaxLife = new Float32Array(MAX_LIGHTNING_ARCS);
  private aSeed = new Float32Array(MAX_LIGHTNING_ARCS);
  private aColor = new Uint8Array(MAX_LIGHTNING_ARCS);
  private aKitId = new Uint16Array(MAX_LIGHTNING_ARCS);
  private aCursor = 0;

  // Flat typed-array flak 8-spike radial airburst pool (mode 19, zero GC)
  private fActive = new Uint8Array(MAX_FLAK_BURSTS);
  private fX = new Float32Array(MAX_FLAK_BURSTS);
  private fY = new Float32Array(MAX_FLAK_BURSTS);
  private fRadius = new Float32Array(MAX_FLAK_BURSTS);
  private fLife = new Float32Array(MAX_FLAK_BURSTS);
  private fMaxLife = new Float32Array(MAX_FLAK_BURSTS);
  private fSeed = new Float32Array(MAX_FLAK_BURSTS);
  private fColor = new Uint8Array(MAX_FLAK_BURSTS);
  private fKitId = new Uint16Array(MAX_FLAK_BURSTS);
  private fCursor = 0;

  // Proximity-weighted damped camera micro-shake state
  private shakeTrauma = 0;
  private shakeX = 0;
  private shakeY = 0;
  private camX = 0;
  private camY = 0;
  private hasCamPos = false;
  private shakeFalloffDist = 1450;

  private trackedUnits = new Map<string, TrackedUnit>();
  private vanishedScratch: TrackedUnit[] = [];
  private frameSeq = 0;
  private lastNow = 0;
  private trailAccum = 0;

  public reset(): void {
    this.pActive.fill(0);
    this.rActive.fill(0);
    this.sActive.fill(0);
    this.cActive.fill(0);
    this.lActive.fill(0);
    this.aActive.fill(0);
    this.fActive.fill(0);
    this.shakeTrauma = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.hasCamPos = false;
    this.trackedUnits.clear();
    this.vanishedScratch.length = 0;
    this.frameSeq = 0;
    this.lastNow = 0;
    this.trailAccum = 0;
  }

  private spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    size: number,
    drag: number,
    color: GlowColor,
    kind: 0 | 1 = 0,
    kitId = 0,
    useSecondary = false
  ): void {
    const limit = this.activeParticleLimit;
    const idx = this.pCursor % limit;
    this.pCursor = (idx + 1) % limit;

    this.pActive[idx] = 1;
    this.pX[idx] = x;
    this.pY[idx] = y;
    this.pVx[idx] = vx;
    this.pVy[idx] = vy;
    this.pLife[idx] = life;
    this.pMaxLife[idx] = life;
    this.pSize[idx] = size;
    this.pDrag[idx] = drag;
    this.pColor[idx] = COLOR_INDEX[color];
    this.pKind[idx] = kind;
    this.pKitId[idx] = kitId;
    this.pSecondary[idx] = useSecondary ? 1 : 0;
  }

  private spawnRing(
    x: number,
    y: number,
    startRadius: number,
    maxRadius: number,
    life: number,
    lineWidth: number,
    color: GlowColor,
    kitId = 0,
    useSecondary = false
  ): void {
    const idx = this.rCursor;
    this.rCursor = (idx + 1) % MAX_RINGS;

    this.rActive[idx] = 1;
    this.rX[idx] = x;
    this.rY[idx] = y;
    this.rStartRadius[idx] = startRadius;
    this.rRadius[idx] = startRadius;
    this.rMaxRadius[idx] = maxRadius;
    this.rLife[idx] = life;
    this.rMaxLife[idx] = life;
    this.rWidth[idx] = lineWidth;
    this.rColor[idx] = COLOR_INDEX[color];
    this.rKitId[idx] = kitId;
    this.rSecondary[idx] = useSecondary ? 1 : 0;
  }

  private spawnLance(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    life: number,
    color: GlowColor,
    kitId = 0
  ): void {
    const idx = this.lCursor;
    this.lCursor = (idx + 1) % MAX_LANCES;
    this.lActive[idx] = 1;
    this.lX0[idx] = x0;
    this.lY0[idx] = y0;
    this.lX1[idx] = x1;
    this.lY1[idx] = y1;
    this.lLife[idx] = life;
    this.lMaxLife[idx] = life;
    this.lColor[idx] = COLOR_INDEX[color];
    this.lKitId[idx] = kitId;
  }

  private spawnLightningArc(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    life: number,
    color: GlowColor,
    kitId = 0
  ): void {
    const idx = this.aCursor;
    this.aCursor = (idx + 1) % MAX_LIGHTNING_ARCS;
    this.aActive[idx] = 1;
    this.aX0[idx] = x0;
    this.aY0[idx] = y0;
    this.aX1[idx] = x1;
    this.aY1[idx] = y1;
    this.aLife[idx] = life;
    this.aMaxLife[idx] = life;
    this.aSeed[idx] = Math.random();
    this.aColor[idx] = COLOR_INDEX[color];
    this.aKitId[idx] = kitId;
  }

  private spawnFlakBurst(
    x: number,
    y: number,
    radius: number,
    life: number,
    color: GlowColor,
    kitId = 0
  ): void {
    const idx = this.fCursor;
    this.fCursor = (idx + 1) % MAX_FLAK_BURSTS;
    this.fActive[idx] = 1;
    this.fX[idx] = x;
    this.fY[idx] = y;
    this.fRadius[idx] = radius;
    this.fLife[idx] = life;
    this.fMaxLife[idx] = life;
    this.fSeed[idx] = Math.random();
    this.fColor[idx] = COLOR_INDEX[color];
    this.fKitId[idx] = kitId;
  }

  /**
   * Zero-allocation combat FX dispatcher driven directly by binary SPACombatFxEvent structs.
   */
  public spawnCombatFx(evt: RenderCombatFxEvent): void {
    const density = this.resolveParticleScalar();
    if (density <= 0.01) return;

    const x = evt.x;
    const y = evt.y;
    const kitId = evt.cosmeticKitId || 0;
    const baseColor: GlowColor = evt.faction === 'enemy' ? 'rose' : 'cyan';

    switch (evt.fxKind) {
      case CombatFxKind.KineticHit: {
        // 4-6 reflected streak embers
        const count = Math.max(3, Math.min(6, Math.round(5 * density)));
        const reflAng =
          Math.abs(evt.auxX) + Math.abs(evt.auxY) > 0.01
            ? Math.atan2(evt.auxY, evt.auxX)
            : Math.random() * Math.PI * 2;
        for (let i = 0; i < count; i++) {
          const ang = reflAng + (Math.random() - 0.5) * 1.35;
          const spd = 95 + Math.random() * 145;
          this.spawnParticle(
            x,
            y,
            Math.cos(ang) * spd,
            Math.sin(ang) * spd,
            0.14 + Math.random() * 0.14,
            7.5 + Math.random() * 4.5,
            0.9,
            i === 0 ? 'white' : 'amber',
            1,
            i === 0 ? 0 : kitId,
            false
          );
        }
        break;
      }

      case CombatFxKind.ThermalHit: {
        // Glow orb + 3 hot sparks
        this.spawnParticle(x, y, 0, 0, 0.18, 22, 0.9, 'amber', 0, kitId, false);
        const count = Math.max(2, Math.min(4, Math.round(3 * density)));
        for (let i = 0; i < count; i++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 65 + Math.random() * 95;
          this.spawnParticle(
            x,
            y,
            Math.cos(ang) * spd,
            Math.sin(ang) * spd,
            0.18 + Math.random() * 0.16,
            9,
            0.92,
            i === 0 ? 'white' : 'amber',
            1,
            i === 0 ? 0 : kitId,
            i % 2 === 1
          );
        }
        break;
      }

      case CombatFxKind.EmpHit: {
        // Electric ring (mode 1) + 2 arc segments (mode 20)
        const rad = Math.max(24, evt.auxX > 0 ? evt.auxX * 1.25 : 32);
        this.spawnRing(x, y, rad * 0.35, rad * 1.35, 0.24, 2.8, 'violet', kitId, false);
        for (let i = 0; i < 2; i++) {
          const a0 = Math.random() * Math.PI * 2;
          const a1 = a0 + 0.9 + Math.random() * 1.3;
          this.spawnLightningArc(
            x + Math.cos(a0) * rad * 0.75,
            y + Math.sin(a0) * rad * 0.75,
            x + Math.cos(a1) * rad * 0.95,
            y + Math.sin(a1) * rad * 0.95,
            0.22,
            i === 0 ? 'cyan' : 'violet',
            kitId
          );
        }
        break;
      }

      case CombatFxKind.RailgunPierce: {
        // 120ms fading lance + entry/exit spark cones
        const ex = evt.auxX;
        const ey = evt.auxY;
        const dx = ex - x;
        const dy = ey - y;
        const len = Math.hypot(dx, dy);
        if (len > 4) {
          this.spawnLance(x, y, ex, ey, 0.12, baseColor, kitId);
          const dirAng = Math.atan2(dy, dx);
          const coneCount = Math.max(3, Math.min(6, Math.round(4 * density)));
          for (let i = 0; i < coneCount; i++) {
            // Entry/exit cones at impact endpoint
            const a = dirAng + (Math.random() - 0.5) * 0.85;
            const spd = 120 + Math.random() * 180;
            this.spawnParticle(
              ex,
              ey,
              Math.cos(a) * spd,
              Math.sin(a) * spd,
              0.16 + Math.random() * 0.12,
              9.5,
              0.91,
              i % 2 === 0 ? 'white' : 'amber',
              1,
              i % 2 === 0 ? 0 : kitId,
              false
            );
          }
        }
        break;
      }

      case CombatFxKind.TorpedoDetonate: {
        // Shockwave (mode 1, maxR >= 70 triggers COMPOSITE_FS mode 1 distortion) + fireball (mode 2)
        // + 12-16 radial embers + proximity-scaled shakeTrauma
        const blastR = Math.max(75, evt.auxX > 0 ? evt.auxX : 100);
        this.spawnRing(x, y, blastR * 0.15, blastR * 1.15, 0.42, 4.4, 'amber', kitId, false);
        this.spawnRing(x, y, blastR * 0.08, blastR * 0.72, 0.24, 5.2, 'white', 0, false);
        this.spawnParticle(x, y, 0, 0, 0.34, blastR * 1.45, 0.9, 'amber', 0, kitId, false);
        this.spawnParticle(x, y, 0, 0, 0.18, blastR * 0.9, 0.88, 'white', 0, 0, false);

        const emberCount = Math.max(10, Math.min(16, Math.round(14 * density)));
        for (let i = 0; i < emberCount; i++) {
          const ang = (i / emberCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.28;
          const spd = 110 + Math.random() * 210;
          this.spawnParticle(
            x + Math.cos(ang) * 8,
            y + Math.sin(ang) * 8,
            Math.cos(ang) * spd,
            Math.sin(ang) * spd,
            0.28 + Math.random() * 0.34,
            10 + Math.random() * 5,
            0.92,
            i % 3 === 0 ? 'white' : i % 2 === 0 ? 'amber' : 'rose',
            1,
            i % 3 === 0 ? 0 : kitId,
            i % 2 === 1
          );
        }

        if (this.hasCamPos) {
          const dist = Math.hypot(x - this.camX, y - this.camY);
          const prox = Math.max(0, 1 - dist / this.shakeFalloffDist);
          if (prox > 0.01) {
            this.shakeTrauma = Math.min(1.0, this.shakeTrauma + 0.36 * prox * prox);
          }
        }
        break;
      }

      case CombatFxKind.FlakBurst: {
        // Mode 19 8-spike radial airburst + 6 outward streaks
        const rad = Math.max(42, evt.auxX > 0 ? evt.auxX : 58);
        this.spawnFlakBurst(x, y, rad, 0.24, 'amber', kitId);
        const count = Math.max(4, Math.min(8, Math.round(6 * density)));
        for (let i = 0; i < count; i++) {
          const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
          const spd = 125 + Math.random() * 145;
          this.spawnParticle(
            x,
            y,
            Math.cos(ang) * spd,
            Math.sin(ang) * spd,
            0.2 + Math.random() * 0.18,
            9,
            0.91,
            i % 2 === 0 ? 'white' : 'amber',
            1,
            i % 2 === 0 ? 0 : kitId,
            false
          );
        }
        break;
      }

      case CombatFxKind.ChainArc: {
        this.spawnLightningArc(x, y, evt.auxX, evt.auxY, 0.24, 'cyan', kitId);
        this.spawnParticle(evt.auxX, evt.auxY, 0, 0, 0.16, 18, 0.9, 'cyan', 0, kitId, false);
        break;
      }

      case CombatFxKind.FieldDeploy: {
        const rad = Math.max(45, evt.auxX > 0 ? evt.auxX : 85);
        this.spawnRing(x, y, rad * 0.2, rad * 1.02, 0.3, 2.8, baseColor, 0, false);
        break;
      }

      case CombatFxKind.ShieldBreak: {
        const rad = Math.max(26, evt.auxX > 0 ? evt.auxX * 1.35 : 38);
        this.spawnRing(x, y, rad * 0.72, rad * 1.55, 0.34, 3.8, 'cyan', 0, false);
        this.spawnRing(x, y, rad * 0.55, rad * 1.15, 0.2, 4.4, 'white', 0, false);
        const count = Math.max(6, Math.min(12, Math.round(8 * density)));
        for (let i = 0; i < count; i++) {
          const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
          const spd = 90 + Math.random() * 120;
          this.spawnParticle(
            x + Math.cos(ang) * rad * 0.7,
            y + Math.sin(ang) * rad * 0.7,
            Math.cos(ang) * spd,
            Math.sin(ang) * spd,
            0.22 + Math.random() * 0.16,
            8.5,
            0.92,
            i % 2 === 0 ? 'cyan' : 'white',
            1,
            0,
            false
          );
        }
        break;
      }
    }
  }

  /** Emits 1 pooled ember particle every 3rd frame for each in-flight Torpedo projectile (zero GC). */
  public emitTorpedoTrails(projectiles: readonly RenderProjectile[]): void {
    if (this.frameSeq % 3 !== 0 || projectiles.length === 0) return;
    const density = this.resolveParticleScalar();
    if (density <= 0.05) return;
    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      if (p.kind !== 'torpedo') continue;
      const vx = p.vx ?? 0;
      const vy = p.vy ?? 0;
      const spd = Math.hypot(vx, vy);
      const dirX = spd > 0.1 ? vx / spd : 1;
      const dirY = spd > 0.1 ? vy / spd : 0;
      this.spawnParticle(
        p.x - dirX * 10,
        p.y - dirY * 10,
        -dirX * (28 + Math.random() * 24) + (Math.random() - 0.5) * 26,
        -dirY * (28 + Math.random() * 24) + (Math.random() - 0.5) * 26,
        0.22 + Math.random() * 0.16,
        7.5 + Math.random() * 3.5,
        0.92,
        Math.random() < 0.3 ? 'white' : 'amber',
        0,
        p.cosmeticKitId ?? 0,
        false
      );
    }
  }

  private spawnBreachSpark(u: RenderUnit, hpRatio: number): void {
    const rad = u.size * (0.14 + Math.random() * 0.24);
    const ang = Math.random() * Math.PI * 2;
    const px = u.x + Math.cos(ang) * rad;
    const py = u.y + Math.sin(ang) * rad;
    const spd = 38 + Math.random() * 68;
    const severity = Math.max(0.35, 1 - hpRatio / 0.25);

    this.spawnParticle(
      px,
      py,
      Math.cos(ang) * spd + (u.vx ?? 0) * 18,
      Math.sin(ang) * spd + (u.vy ?? 0) * 18,
      0.16 + Math.random() * 0.16,
      (6.5 + Math.random() * 4.5) * (0.75 + 0.45 * severity),
      0.9,
      Math.random() < 0.35 ? 'white' : 'amber',
      1
    );
    this.spawnParticle(
      px,
      py,
      (u.vx ?? 0) * 10,
      (u.vy ?? 0) * 10,
      0.14,
      Math.max(8, u.size * 0.16),
      0.92,
      'rose',
      0
    );
  }

  /** Single unified non-compounded particle density scalar (never multiplies both stores). */
  private resolveParticleScalar(): number {
    const eff = useDisplayConfigStore.getState().getEffectiveConfig();
    const displayDensity = eff.values.renderPasses.particleDensity;
    if (eff.sources.particleDensity === 'user_override') {
      return Math.max(0, Math.min(1.5, displayDensity));
    }
    const gfxCfg = useGraphicsConfigStore.getState().config;
    if (gfxCfg.preset !== 'auto') {
      return Math.max(0, Math.min(1.5, gfxCfg.particleBudget));
    }
    return Math.max(0, Math.min(1.5, displayDensity));
  }

  /** Off-match Studio/Inspect preview of a kit's signature death FX (deathFxStyle 0..5). */
  public previewSignatureDeath(opts: SignatureDeathPreviewOptions): void {
    const size = Math.max(24, opts.size ?? 60);
    const kitId = opts.kitWireId ?? 0;
    const kit = resolveCosmeticKit(kitId);
    const deathStyle =
      opts.deathFxStyle !== undefined
        ? opts.deathFxStyle
        : kit
        ? kit.fx.deathFxStyle
        : 0;
    const density = Math.max(0.75, Math.min(1.5, this.resolveParticleScalar()));
    this.emitSignatureDeath(
      opts.x,
      opts.y,
      0,
      0,
      size,
      'cyan',
      'amber',
      density,
      kitId,
      deathStyle,
      size >= 72
    );
  }

  /**
   * Dispatches one of the 6 kit-configurable signature death FX:
   * 0=ClassicFireball, 1=EmpNova, 2=SingularityImplosion,
   * 3=CryoShatter, 4=DigitalDisintegration, 5=SupernovaRing.
   */
  private emitSignatureDeath(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    primaryColor: GlowColor,
    accentColor: GlowColor,
    density: number,
    kitId: number,
    deathStyle: number,
    isCapital: boolean
  ): void {
    const scale = isCapital ? Math.max(1.25, size / 54) : Math.max(0.75, size / 54);
    const ringReach = isCapital ? 2.9 : 2.1;

    if (deathStyle === 1) {
      // 1: EmpNova — crisp blue-white electromagnetic nova + rapid crackling radial bolts
      this.spawnRing(x, y, size * 0.16, size * (ringReach * 1.18), isCapital ? 0.56 : 0.42, 4.8 * scale, 'cyan', kitId, false);
      this.spawnRing(x, y, size * 0.08, size * (ringReach * 0.82), isCapital ? 0.36 : 0.26, 3.8 * scale, 'ice', kitId, true);
      this.spawnRing(x, y, size * 0.06, size * 1.35, 0.2, 5.2 * scale, 'white', 0, false);
      this.spawnParticle(x, y, vx * 0.2, vy * 0.2, 0.22, size * 2.1, 0.88, 'white', 0, 0, false);
      this.spawnParticle(x, y, vx * 0.15, vy * 0.15, 0.38, size * 2.4, 0.9, 'cyan', 0, kitId, false);

      const arcCount = Math.max(12, Math.min(44, Math.round((isCapital ? 32 : 22) * scale * density)));
      for (let i = 0; i < arcCount; i++) {
        const ang = (i / arcCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.22;
        const spd = (150 + Math.random() * 240) * scale;
        const isHot = i % 4 === 0;
        const isSec = i % 2 === 1;
        this.spawnParticle(
          x + Math.cos(ang) * size * 0.18,
          y + Math.sin(ang) * size * 0.18,
          Math.cos(ang) * spd + vx * 0.25,
          Math.sin(ang) * spd + vy * 0.25,
          0.18 + Math.random() * 0.24,
          (isHot ? 9 : 12) * scale,
          0.89,
          isHot ? 'white' : isSec ? 'ice' : 'cyan',
          1,
          isHot ? 0 : kitId,
          isSec
        );
      }
      return;
    }

    if (deathStyle === 2) {
      // 2: SingularityImplosion — inward-collapsing gravity ring + imploding matter streams + rebound flash
      this.spawnRing(x, y, size * (ringReach * 0.95), size * 0.08, 0.38, 4.4 * scale, 'violet', kitId, false);
      this.spawnRing(x, y, size * 0.12, size * (ringReach * 0.78), 0.62, 3.6 * scale, accentColor, kitId, true);
      this.spawnRing(x, y, size * 0.06, size * 1.15, 0.24, 5.0 * scale, 'white', 0, false);
      this.spawnParticle(x, y, 0, 0, 0.42, size * 1.9, 0.92, 'violet', 0, kitId, false);
      this.spawnParticle(x, y, 0, 0, 0.22, size * 1.4, 0.9, 'white', 0, 0, false);

      const pullCount = Math.max(12, Math.min(44, Math.round((isCapital ? 30 : 20) * scale * density)));
      for (let i = 0; i < pullCount; i++) {
        const ang = (i / pullCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
        const spawnR = size * (1.25 + Math.random() * 0.85);
        const inwardSpd = (145 + Math.random() * 140) * scale;
        const tangential = (i % 2 === 0 ? 1 : -1) * inwardSpd * 0.32;
        const isSec = i % 2 === 1;
        this.spawnParticle(
          x + Math.cos(ang) * spawnR,
          y + Math.sin(ang) * spawnR,
          -Math.cos(ang) * inwardSpd - Math.sin(ang) * tangential,
          -Math.sin(ang) * inwardSpd + Math.cos(ang) * tangential,
          0.34 + Math.random() * 0.28,
          (11 + Math.random() * 5) * scale,
          0.95,
          isSec ? accentColor : 'violet',
          1,
          kitId,
          isSec
        );
      }
      return;
    }

    if (deathStyle === 3) {
      // 3: CryoShatter — symmetric crystalline shards with slow drift + frost mist rings
      this.spawnRing(x, y, size * 0.14, size * (ringReach * 0.92), isCapital ? 0.72 : 0.55, 3.8 * scale, 'ice', kitId, false);
      this.spawnRing(x, y, size * 0.1, size * (ringReach * 0.62), isCapital ? 0.48 : 0.36, 2.8 * scale, 'cyan', kitId, true);
      this.spawnParticle(x, y, vx * 0.2, vy * 0.2, 0.28, size * 1.85, 0.92, 'white', 0, 0, false);

      const shardCount = Math.max(12, Math.min(48, Math.round((isCapital ? 30 : 18) * scale * density)));
      for (let i = 0; i < shardCount; i++) {
        // Snap onto 6-fold crystal symmetry with slight angular scatter
        const symAxis = ((i % 6) / 6) * Math.PI * 2;
        const ang = symAxis + (Math.random() - 0.5) * 0.28;
        const spd = (55 + Math.random() * 155) * scale;
        const isHot = i % 5 === 0;
        const isSec = i % 2 === 1;
        this.spawnParticle(
          x + Math.cos(ang) * size * 0.15,
          y + Math.sin(ang) * size * 0.15,
          Math.cos(ang) * spd + vx * 0.3,
          Math.sin(ang) * spd + vy * 0.3,
          0.55 + Math.random() * 0.55,
          (isHot ? 9 : 14) * scale,
          0.965,
          isHot ? 'white' : isSec ? 'cyan' : 'ice',
          1,
          isHot ? 0 : kitId,
          isSec
        );
      }
      const mistCount = Math.max(4, Math.round((isCapital ? 8 : 5) * scale * density));
      for (let i = 0; i < mistCount; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = (12 + Math.random() * 34) * scale;
        this.spawnParticle(
          x,
          y,
          Math.cos(ang) * spd,
          Math.sin(ang) * spd,
          0.7 + Math.random() * 0.45,
          (26 + Math.random() * 18) * scale,
          0.97,
          'ice',
          0,
          kitId,
          i % 2 === 1
        );
      }
      return;
    }

    if (deathStyle === 4) {
      // 4: DigitalDisintegration — grid-quantized voxel sparks dispersing in staggered cardinal bursts
      const gridStep = Math.max(8, size * 0.16);
      this.spawnRing(x, y, size * 0.2, size * (ringReach * 0.85), 0.4, 3.2 * scale, 'emerald', kitId, false);
      this.spawnRing(x, y, size * 0.08, size * (ringReach * 0.55), 0.28, 4.2 * scale, primaryColor, kitId, true);
      this.spawnParticle(x, y, 0, 0, 0.2, size * 1.65, 0.9, 'white', 0, 0, false);

      const voxelCount = Math.max(14, Math.min(48, Math.round((isCapital ? 34 : 24) * scale * density)));
      for (let i = 0; i < voxelCount; i++) {
        const gx = (Math.floor(Math.random() * 7) - 3) * gridStep;
        const gy = (Math.floor(Math.random() * 7) - 3) * gridStep;
        // Axis-aligned digital scatter with slight upward drift
        const dir = i % 4;
        const mag = (65 + Math.random() * 165) * scale;
        const dvx = dir === 0 ? mag : dir === 1 ? -mag : (Math.random() - 0.5) * 35;
        const dvy = dir === 2 ? -mag * 1.15 : dir === 3 ? mag * 0.85 : -mag * 0.45;
        const isHot = i % 6 === 0;
        const isSec = i % 2 === 1;
        this.spawnParticle(
          x + gx,
          y + gy,
          dvx + vx * 0.2,
          dvy + vy * 0.2,
          0.28 + Math.random() * 0.55,
          (10 + (i % 3) * 4) * scale,
          0.94,
          isHot ? 'white' : isSec ? accentColor : 'emerald',
          i % 3 === 0 ? 1 : 0,
          isHot ? 0 : kitId,
          isSec
        );
      }
      return;
    }

    if (deathStyle === 5) {
      // 5: SupernovaRing — multi-concentric shockwaves + blinding core + long radial plasma rays
      this.spawnRing(x, y, size * 0.22, size * (ringReach * 1.38), isCapital ? 0.88 : 0.68, 5.4 * scale, primaryColor, kitId, false);
      this.spawnRing(x, y, size * 0.16, size * (ringReach * 1.05), isCapital ? 0.66 : 0.50, 4.4 * scale, accentColor, kitId, true);
      this.spawnRing(x, y, size * 0.10, size * (ringReach * 0.72), isCapital ? 0.46 : 0.34, 4.8 * scale, primaryColor, kitId, false);
      this.spawnRing(x, y, size * 0.06, size * 1.55, 0.26, 6.2 * scale, 'white', 0, false);
      this.spawnParticle(x, y, vx * 0.25, vy * 0.25, 0.38, size * 2.6, 0.9, 'white', 0, 0, false);
      this.spawnParticle(x, y, vx * 0.2, vy * 0.2, 0.72, size * 3.1, 0.93, primaryColor, 0, kitId, false);

      const rayCount = Math.max(16, Math.min(52, Math.round((isCapital ? 38 : 26) * scale * density)));
      for (let i = 0; i < rayCount; i++) {
        const ang = (i / rayCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
        const spd = (120 + Math.random() * 260) * scale;
        const isHot = i % 4 === 0;
        const isSec = i % 2 === 1;
        this.spawnParticle(
          x + Math.cos(ang) * size * 0.18,
          y + Math.sin(ang) * size * 0.18,
          Math.cos(ang) * spd + vx * 0.3,
          Math.sin(ang) * spd + vy * 0.3,
          0.42 + Math.random() * 0.48,
          (isHot ? 11 : 15) * scale,
          0.935,
          isHot ? 'white' : isSec ? accentColor : primaryColor,
          1,
          isHot ? 0 : kitId,
          isSec
        );
      }
      return;
    }

    // 0: ClassicFireball (preserved default with full kitId + explosionSecondaryRgb support)
    if (isCapital) {
      this.spawnRing(x, y, size * 0.24, size * 2.9, 0.68, 4.6 * scale, primaryColor, kitId, false);
      this.spawnRing(x, y, size * 0.16, size * 2.1, 0.52, 3.6 * scale, accentColor, kitId, true);
      this.spawnRing(x, y, size * 0.12, size * 1.75, 0.34, 5.4 * scale, 'white', 0, false);
      this.spawnParticle(x, y, vx * 0.4, vy * 0.4, 0.32, size * 2.2, 0.9, 'white', 0, 0, false);
      this.spawnParticle(x, y, vx * 0.3, vy * 0.3, 0.62, size * 2.8, 0.93, primaryColor, 0, kitId, false);

      const debrisCount = Math.max(6, Math.min(10, Math.round(7 * density)));
      for (let i = 0; i < debrisCount; i++) {
        const ang = (i / debrisCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
        const spd = (65 + Math.random() * 145) * scale;
        const isSec = i % 2 === 1;
        this.spawnParticle(
          x + Math.cos(ang) * size * 0.22,
          y + Math.sin(ang) * size * 0.22,
          Math.cos(ang) * spd + vx * 0.5,
          Math.sin(ang) * spd + vy * 0.5,
          0.65 + Math.random() * 0.45,
          (14 + Math.random() * 8) * scale,
          0.95,
          isSec ? accentColor : 'amber',
          1,
          kitId,
          isSec
        );
      }

      const sparkCount = Math.max(14, Math.min(48, Math.round(28 * scale * density)));
      for (let i = 0; i < sparkCount; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = (80 + Math.random() * 240) * scale;
        const isHot = i % 3 === 0;
        const isSec = i % 2 === 1;
        this.spawnParticle(
          x,
          y,
          Math.cos(ang) * spd + vx * 0.4,
          Math.sin(ang) * spd + vy * 0.4,
          0.34 + Math.random() * 0.52,
          (isHot ? 10 : 14) * scale,
          0.93,
          isHot ? 'white' : isSec ? accentColor : primaryColor,
          1,
          isHot ? 0 : kitId,
          isSec
        );
      }
      return;
    }

    // Standard ship ClassicFireball
    this.spawnRing(x, y, size * 0.2, size * 2.1, 0.52, 3.2 * scale, primaryColor, kitId, false);
    this.spawnRing(x, y, size * 0.1, size * 1.25, 0.28, 4.5 * scale, 'white', 0, false);

    this.spawnParticle(x, y, vx * 0.6, vy * 0.6, 0.24, size * 1.6, 0.9, 'white', 0, 0, false);
    this.spawnParticle(x, y, vx * 0.4, vy * 0.4, 0.48, size * 2.1, 0.92, primaryColor, 0, kitId, false);

    const sparkCount = Math.max(8, Math.min(44, Math.round(22 * scale * density)));
    for (let i = 0; i < sparkCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (55 + Math.random() * 210) * scale;
      const life = 0.28 + Math.random() * 0.58;
      const isHot = i % 3 === 0;
      const isSec = i % 2 === 1;
      this.spawnParticle(
        x + Math.cos(ang) * (Math.random() * size * 0.25),
        y + Math.sin(ang) * (Math.random() * size * 0.25),
        Math.cos(ang) * spd + vx,
        Math.sin(ang) * spd + vy,
        life,
        (isHot ? 9 : 13) * scale,
        0.93,
        isHot ? 'white' : isSec ? accentColor : primaryColor,
        1,
        isHot ? 0 : kitId,
        isSec
      );
    }

    const cloudCount = Math.max(3, Math.round(6 * scale * density));
    for (let i = 0; i < cloudCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (15 + Math.random() * 48) * scale;
      const isSec = i % 2 === 1;
      this.spawnParticle(
        x,
        y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        0.55 + Math.random() * 0.5,
        (24 + Math.random() * 22) * scale,
        0.95,
        isSec ? accentColor : 'amber',
        0,
        kitId,
        isSec
      );
    }
  }

  private queueCapitalDestruction(
    unit: TrackedUnit,
    primaryColor: GlowColor,
    accentColor: GlowColor,
    density: number
  ): void {
    const idx = this.cCursor;
    this.cCursor = (idx + 1) % MAX_CAP_KILLS;
    const kitId = unit.cosmeticKitId || 0;
    const kit = resolveCosmeticKit(kitId);
    this.cActive[idx] = 1;
    this.cX[idx] = unit.x;
    this.cY[idx] = unit.y;
    this.cVx[idx] = unit.vx * 18;
    this.cVy[idx] = unit.vy * 18;
    this.cSize[idx] = unit.size;
    this.cTimer[idx] = 0.12;
    this.cStage[idx] = 0;
    this.cPrimary[idx] = COLOR_INDEX[primaryColor];
    this.cAccent[idx] = COLOR_INDEX[accentColor];
    this.cDensity[idx] = density;
    this.cKitId[idx] = kitId;
    this.cDeathStyle[idx] = kit ? kit.fx.deathFxStyle : 0;

    // Stage 0: initial internal hull rupture flash (preserving kit tint on secondary ring)
    this.spawnRing(unit.x, unit.y, unit.size * 0.12, unit.size * 1.1, 0.22, 3.2, 'white', 0, false);
    this.spawnParticle(unit.x, unit.y, unit.vx * 10, unit.vy * 10, 0.22, unit.size * 1.35, 0.9, 'white', 0, 0, false);
    if (kitId > 0) {
      this.spawnParticle(unit.x, unit.y, unit.vx * 8, unit.vy * 8, 0.28, unit.size * 1.5, 0.92, primaryColor, 0, kitId, true);
    }
  }

  private triggerCapitalFinalDetonation(idx: number): void {
    const x = this.cX[idx];
    const y = this.cY[idx];
    const vx = this.cVx[idx];
    const vy = this.cVy[idx];
    const size = this.cSize[idx];
    const density = this.cDensity[idx];
    const scale = Math.max(1.25, size / 54);
    const primaryColor = COLOR_LIST[this.cPrimary[idx]];
    const accentColor = COLOR_LIST[this.cAccent[idx]];
    const kitId = this.cKitId[idx];
    const deathStyle = this.cDeathStyle[idx];

    if (this.hasCamPos) {
      const dist = Math.hypot(x - this.camX, y - this.camY);
      const prox = Math.max(0, 1 - dist / this.shakeFalloffDist);
      if (prox > 0.01) {
        this.shakeTrauma = Math.min(1.0, this.shakeTrauma + Math.min(0.95, 0.42 * scale) * prox * prox);
      }
    }

    this.emitSignatureDeath(
      x,
      y,
      vx,
      vy,
      size,
      primaryColor,
      accentColor,
      density,
      kitId,
      deathStyle,
      true
    );
  }

  private spawnExplosion(unit: TrackedUnit, density: number): void {
    const scale = Math.max(0.75, unit.size / 54);
    const primaryColor: GlowColor = unit.faction === 'player' ? 'cyan' : 'amber';
    const accentColor: GlowColor = unit.faction === 'player' ? 'ice' : 'rose';

    // Capital ships, flagships, and bases trigger multi-stage staggered destruction
    if (unit.size >= 72) {
      this.queueCapitalDestruction(unit, primaryColor, accentColor, density);
      return;
    }

    // Proximity-weighted camera micro-shake impulse (heavier hulls hit harder; distant pops = 0)
    if (this.hasCamPos) {
      const dist = Math.hypot(unit.x - this.camX, unit.y - this.camY);
      const prox = Math.max(0, 1 - dist / this.shakeFalloffDist);
      if (prox > 0.01) {
        const massImpulse = Math.min(0.85, 0.24 * scale * scale);
        this.shakeTrauma = Math.min(1.0, this.shakeTrauma + massImpulse * prox * prox);
      }
    }

    const kitId = unit.cosmeticKitId || 0;
    const kit = resolveCosmeticKit(kitId);
    const deathStyle = kit ? kit.fx.deathFxStyle : 0;

    this.emitSignatureDeath(
      unit.x,
      unit.y,
      unit.vx * 20,
      unit.vy * 20,
      unit.size,
      primaryColor,
      accentColor,
      density,
      kitId,
      deathStyle,
      false
    );
  }

  private spawnShieldArc(
    x: number,
    y: number,
    vx: number,
    vy: number,
    radius: number,
    angle: number,
    spread: number
  ): void {
    const idx = this.sCursor;
    this.sCursor = (idx + 1) % MAX_SHIELD_ARCS;
    this.sActive[idx] = 1;
    this.sX[idx] = x;
    this.sY[idx] = y;
    this.sVx[idx] = vx * 60;
    this.sVy[idx] = vy * 60;
    this.sRadius[idx] = radius;
    this.sAngle[idx] = angle;
    this.sSpread[idx] = spread;
    this.sLife[idx] = 0.28;
    this.sMaxLife[idx] = 0.28;
  }

  private spawnShieldImpact(u: RenderUnit, density: number): void {
    const r = Math.max(20, u.size * 0.56);
    this.spawnRing(u.x, u.y, r * 0.85, r * 1.24, 0.22, 2.2, 'cyan');

    // Directional glowing segmented shield impact arc along hull perimeter
    const impactAngle = u.angle + (Math.random() - 0.5) * Math.PI * 1.2;
    this.spawnShieldArc(u.x, u.y, u.vx ?? 0, u.vy ?? 0, r * 1.02, impactAngle, 0.95);

    const count = Math.max(3, Math.round(6 * density));
    for (let i = 0; i < count; i++) {
      const ang = impactAngle + (Math.random() - 0.5) * 1.4;
      const spd = 45 + Math.random() * 90;
      this.spawnParticle(
        u.x + Math.cos(ang) * r,
        u.y + Math.sin(ang) * r,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        0.2 + Math.random() * 0.18,
        8 + Math.random() * 5,
        0.91,
        i % 2 === 0 ? 'cyan' : 'ice',
        1
      );
    }
  }

  private spawnShieldBreak(u: RenderUnit, density: number): void {
    const r = Math.max(22, u.size * 0.56);

    // Expanding white-hot core flash ring + outer cyan glass-shatter wave
    this.spawnRing(u.x, u.y, r * 0.9, r * 1.65, 0.32, 3.4, 'white');
    this.spawnRing(u.x, u.y, r * 0.85, r * 1.9, 0.44, 2.8, 'cyan');

    // Radial glass-shatter streak sparks around shield perimeter
    const sparkCount = Math.max(8, Math.round(14 * density));
    for (let i = 0; i < sparkCount; i++) {
      const ang = (i / sparkCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const spd = 85 + Math.random() * 100;
      const color: GlowColor = i % 3 === 0 ? 'white' : i % 2 === 0 ? 'cyan' : 'ice';
      this.spawnParticle(
        u.x + Math.cos(ang) * r,
        u.y + Math.sin(ang) * r,
        Math.cos(ang) * spd + (u.vx ?? 0) * 16,
        Math.sin(ang) * spd + (u.vy ?? 0) * 16,
        0.26 + Math.random() * 0.24,
        8 + Math.random() * 5,
        0.92,
        color,
        1
      );
    }

    // Proximity-weighted micro-shake impulse on shield collapse
    if (this.hasCamPos) {
      const dist = Math.hypot(u.x - this.camX, u.y - this.camY);
      const prox = Math.max(0, 1 - dist / this.shakeFalloffDist);
      if (prox > 0.01) {
        this.shakeTrauma = Math.min(1.0, this.shakeTrauma + 0.12 * prox * prox);
      }
    }
  }

  private spawnRcsPuff(u: RenderUnit, ax: number, ay: number): void {
    // Emit crisp blue-white RCS maneuvering jet opposite the sudden acceleration vector
    const jx = -ax;
    const jy = -ay;
    const offset = u.size * 0.36;
    const px = u.x + jx * offset;
    const py = u.y + jy * offset;
    const jetSpd = 65 + Math.random() * 45;
    const spread = (Math.random() - 0.5) * 22;

    this.spawnParticle(
      px,
      py,
      jx * jetSpd - jy * spread,
      jy * jetSpd + jx * spread,
      0.11 + Math.random() * 0.06,
      Math.max(6.5, u.size * 0.16),
      0.88,
      'ice',
      0
    );
  }

  private spawnMuzzleFlash(u: RenderUnit, density: number): void {
    const cos = Math.cos(u.angle);
    const sin = Math.sin(u.angle);
    const noseDist = u.size * 0.46;
    const mx = u.x + cos * noseDist;
    const my = u.y + sin * noseDist;
    const color: GlowColor = u.plumeColor ?? (u.faction === 'enemy' ? 'rose' : 'cyan');

    this.spawnParticle(mx, my, cos * 30, sin * 30, 0.09, Math.max(14, u.size * 0.34), 0.85, color, 0);
    if (density >= 0.5) {
      const sparkAng = u.angle + (Math.random() - 0.5) * 0.65;
      const spd = 90 + Math.random() * 90;
      this.spawnParticle(mx, my, Math.cos(sparkAng) * spd, Math.sin(sparkAng) * spd, 0.14, 7, 0.88, 'white', 1);
    }
  }

  private spawnEngineMote(u: RenderUnit, speed: number): void {
    const cos = Math.cos(u.angle);
    const sin = Math.sin(u.angle);
    const aftDist = u.size * 0.42;
    const isTwin = u.size >= 64;
    const sideOffset = isTwin ? (Math.random() < 0.5 ? -u.size * 0.14 : u.size * 0.14) : (Math.random() - 0.5) * 4;

    const ex = u.x - cos * aftDist - sin * sideOffset;
    const ey = u.y - sin * aftDist + cos * sideOffset;
    const exhaustSpeed = 24 + speed * 8;
    const spread = (Math.random() - 0.5) * 26;
    const color: GlowColor = u.plumeColor ?? (u.faction === 'enemy' ? 'rose' : 'cyan');

    this.spawnParticle(
      ex,
      ey,
      -cos * exhaustSpeed - sin * spread,
      -sin * exhaustSpeed + cos * spread,
      0.16 + Math.random() * 0.18,
      Math.max(8, u.size * 0.22),
      0.92,
      color,
      0
    );
  }

  public update(
    units: readonly RenderUnit[],
    now: number,
    camX?: number,
    camY?: number,
    worldWidth?: number,
    worldHeight?: number,
    options?: VfxEngineUpdateOptions
  ): void {
    const emitEngineMotes = options?.emitEngineMotes ?? true;
    const emitMuzzleFlashes = options?.emitMuzzleFlashes ?? true;
    const emitShieldImpacts = options?.emitShieldImpacts ?? true;
    if (camX !== undefined && camY !== undefined) {
      this.camX = camX;
      this.camY = camY;
      this.hasCamPos = true;
    }
    this.shakeFalloffDist = worldWidth && worldWidth > 0 ? Math.max(1450, worldWidth * 0.85) : 1450;

    const density = this.resolveParticleScalar();
    this.activeParticleLimit = Math.max(
      64,
      Math.min(MAX_PARTICLES, Math.floor(MAX_PARTICLES * Math.min(1, density)))
    );
    const dt = this.lastNow > 0 ? Math.min(Math.max((now - this.lastNow) / 1000, 0), 0.05) : 1 / 60;
    this.lastNow = now;
    this.frameSeq++;

    const hadTracked = this.trackedUnits.size;
    let movedCount = 0;

    // 1. Update unit tracker & trigger live combat VFX
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      const vx = u.vx ?? 0;
      const vy = u.vy ?? 0;
      const thrustScale = u.thrustScale ?? 1;
      const faction = u.faction ?? 'neutral';
      const shieldRatio = u.shieldRatio ?? -1;

      const prev = this.trackedUnits.get(u.id);
      if (prev) {
        if (Math.abs(u.x - prev.x) > 0.05 || Math.abs(u.y - prev.y) > 0.05) {
          movedCount++;
        }

        // Reactive shield break & hit detection
        if (density > 0 && shieldRatio >= 0 && prev.shieldRatio >= 0) {
          if (prev.shieldRatio > 0.01 && shieldRatio <= 0.001) {
            this.spawnShieldBreak(u, density);
          } else if (emitShieldImpacts && prev.shieldRatio - shieldRatio > 0.015) {
            this.spawnShieldImpact(u, density);
          }
        }

        // Reactive weapon muzzle burst (throttled per unit)
        if (emitMuzzleFlashes && density > 0 && u.isFiring && now - prev.lastMuzzleMs >= 110) {
          prev.lastMuzzleMs = now;
          this.spawnMuzzleFlash(u, density);
        }

        // Sparking hull breach vents under 25% HP
        const hpRatio = u.hpRatio ?? u.bars?.[0]?.ratio ?? -1;
        if (density > 0 && hpRatio >= 0 && hpRatio < 0.25 && now - prev.lastBreachMs >= 145) {
          prev.lastBreachMs = now;
          this.spawnBreachSpark(u, hpRatio);
        }

        // RCS counter-thrust puffs during sharp reversals/cuts OR sustained lateral/reverse 6-DOF thrust
        if (density > 0 && now - prev.lastRcsMs >= 65) {
          const dvx = vx - prev.vx;
          const dvy = vy - prev.vy;
          const effDv = Math.hypot(dvx, dvy) * thrustScale;
          const cosA = Math.cos(u.angle);
          const sinA = Math.sin(u.angle);

          if (effDv > 0.72) {
            const invDv = 1 / Math.hypot(dvx, dvy);
            const ax = dvx * invDv;
            const ay = dvy * invDv;
            const fwdAlign = ax * cosA + ay * sinA;
            if (fwdAlign < 0.55) {
              prev.lastRcsMs = now;
              this.spawnRcsPuff(u, ax, ay);
            }
          } else if (thrustScale > 1.05) {
            const rawSpd = Math.hypot(vx, vy);
            if (rawSpd * thrustScale > 2.2) {
              const vxDir = vx / rawSpd;
              const vyDir = vy / rawSpd;
              const velAlign = vxDir * cosA + vyDir * sinA;
              if (velAlign < 0.35 && now - prev.lastRcsMs >= 115) {
                prev.lastRcsMs = now;
                this.spawnRcsPuff(u, vxDir, vyDir);
              }
            }
          }
        }

        prev.x = u.x;
        prev.y = u.y;
        prev.vx = vx;
        prev.vy = vy;
        prev.angle = u.angle;
        prev.size = u.size;
        prev.faction = faction;
        prev.shieldRatio = shieldRatio;
        prev.cosmeticKitId = u.cosmeticKitId ?? 0;
        prev.lastSeenFrame = this.frameSeq;
      } else {
        this.trackedUnits.set(u.id, {
          x: u.x,
          y: u.y,
          vx,
          vy,
          angle: u.angle,
          size: u.size,
          faction,
          shieldRatio,
          cosmeticKitId: u.cosmeticKitId ?? 0,
          lastMuzzleMs: 0,
          lastRcsMs: 0,
          lastBreachMs: 0,
          lastSeenFrame: this.frameSeq,
        });
      }
    }

    // 2. Detect destroyed units (with bulk reset/clear guard & edge-escape guard)
    this.vanishedScratch.length = 0;
    for (const [id, tracked] of this.trackedUnits) {
      if (tracked.lastSeenFrame !== this.frameSeq) {
        const escapedEdge =
          worldWidth &&
          worldHeight &&
          (tracked.x < 28 || tracked.x > worldWidth - 28 || tracked.y < 28 || tracked.y > worldHeight - 28);
        if (!escapedEdge) {
          this.vanishedScratch.push(tracked);
        }
        this.trackedUnits.delete(id);
      }
    }

    const isBulkReset =
      units.length === 0 ||
      (hadTracked >= 4 && this.vanishedScratch.length > Math.max(3, hadTracked * 0.4));

    if (density > 0 && !isBulkReset && this.vanishedScratch.length > 0) {
      for (let i = 0; i < this.vanishedScratch.length; i++) {
        this.spawnExplosion(this.vanishedScratch[i], density);
      }
    }

    // 3. Emit lightweight engine exhaust motes when simulation is actively moving (Canvas2D fallback only)
    if (emitEngineMotes && density > 0 && movedCount > 0 && dt > 0) {
      this.trailAccum += dt * 45 * density;
      if (this.trailAccum >= 1) {
        const emitSteps = Math.min(2, Math.floor(this.trailAccum));
        this.trailAccum -= emitSteps;
        for (let i = 0; i < units.length; i++) {
          const u = units[i];
          const effSpd = Math.hypot(u.vx ?? 0, u.vy ?? 0) * (u.thrustScale ?? 1);
          if (effSpd < 1.35) continue;
          // Emit probabilistically scaled by speed so 40 ships stay smooth and atmospheric
          if (Math.random() < Math.min(0.85, effSpd * 0.08)) {
            this.spawnEngineMote(u, effSpd);
          }
        }
      }
    }

    // 4. Advance particle & ring pools
    if (dt <= 0) return;
    const dragStep = dt * 60;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.pActive[i] === 0) continue;
      const nextLife = this.pLife[i] - dt;
      if (nextLife <= 0) {
        this.pActive[i] = 0;
        continue;
      }
      this.pLife[i] = nextLife;
      const damp = Math.pow(this.pDrag[i], dragStep);
      this.pVx[i] *= damp;
      this.pVy[i] *= damp;
      this.pX[i] += this.pVx[i] * dt;
      this.pY[i] += this.pVy[i] * dt;
    }

    for (let i = 0; i < MAX_RINGS; i++) {
      if (this.rActive[i] === 0) continue;
      const nextLife = this.rLife[i] - dt;
      if (nextLife <= 0) {
        this.rActive[i] = 0;
        continue;
      }
      this.rLife[i] = nextLife;
      const t = 1 - nextLife / this.rMaxLife[i];
      // Ease-out cubic expansion from startRadius to maxRadius
      const eased = 1 - Math.pow(1 - t, 3);
      this.rRadius[i] =
        this.rStartRadius[i] + (this.rMaxRadius[i] - this.rStartRadius[i]) * eased;
    }

    for (let i = 0; i < MAX_SHIELD_ARCS; i++) {
      if (this.sActive[i] === 0) continue;
      const nextLife = this.sLife[i] - dt;
      if (nextLife <= 0) {
        this.sActive[i] = 0;
        continue;
      }
      this.sLife[i] = nextLife;
      this.sX[i] += this.sVx[i] * dt;
      this.sY[i] += this.sVy[i] * dt;
    }

    for (let i = 0; i < MAX_LANCES; i++) {
      if (this.lActive[i] === 0) continue;
      const nextLife = this.lLife[i] - dt;
      if (nextLife <= 0) {
        this.lActive[i] = 0;
      } else {
        this.lLife[i] = nextLife;
      }
    }

    for (let i = 0; i < MAX_LIGHTNING_ARCS; i++) {
      if (this.aActive[i] === 0) continue;
      const nextLife = this.aLife[i] - dt;
      if (nextLife <= 0) {
        this.aActive[i] = 0;
      } else {
        this.aLife[i] = nextLife;
      }
    }

    for (let i = 0; i < MAX_FLAK_BURSTS; i++) {
      if (this.fActive[i] === 0) continue;
      const nextLife = this.fLife[i] - dt;
      if (nextLife <= 0) {
        this.fActive[i] = 0;
      } else {
        this.fLife[i] = nextLife;
      }
    }

    // Advance staggered multi-stage capital destruction sequences (120ms internal pops -> final shockwave)
    for (let i = 0; i < MAX_CAP_KILLS; i++) {
      if (this.cActive[i] === 0) continue;
      this.cX[i] += this.cVx[i] * dt;
      this.cY[i] += this.cVy[i] * dt;
      this.cTimer[i] -= dt;
      if (this.cTimer[i] > 0) continue;

      const stage = this.cStage[i];
      if (stage < 2) {
        const spread = this.cSize[i] * 0.28;
        const ang = Math.random() * Math.PI * 2;
        const fx = this.cX[i] + Math.cos(ang) * spread;
        const fy = this.cY[i] + Math.sin(ang) * spread;
        const pCol = COLOR_LIST[this.cPrimary[i]];
        const cKit = this.cKitId[i];
        this.spawnRing(fx, fy, this.cSize[i] * 0.08, this.cSize[i] * 0.85, 0.18, 2.6, 'white', 0, false);
        this.spawnParticle(fx, fy, this.cVx[i] * 0.4, this.cVy[i] * 0.4, 0.2, this.cSize[i] * 1.15, 0.9, 'white', 0, 0, false);
        this.spawnParticle(fx, fy, this.cVx[i] * 0.3, this.cVy[i] * 0.3, 0.32, this.cSize[i] * 1.4, 0.92, pCol, 0, cKit, stage === 1);
        this.cStage[i] = stage + 1;
        this.cTimer[i] = 0.12;
      } else {
        this.triggerCapitalFinalDetonation(i);
        this.cActive[i] = 0;
      }
    }

    // Damped proximity camera micro-shake decay
    if (this.shakeTrauma > 0.001) {
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.1);
      const mag = this.shakeTrauma * this.shakeTrauma * 9.0;
      this.shakeX = (Math.sin(now * 0.067) * 0.65 + Math.cos(now * 0.113) * 0.35) * mag;
      this.shakeY = (Math.cos(now * 0.079) * 0.65 + Math.sin(now * 0.127) * 0.35) * mag;
    } else {
      this.shakeTrauma = 0;
      this.shakeX = 0;
      this.shakeY = 0;
    }
  }

  public getCameraShake(): { x: number; y: number } {
    const effectiveShake =
      useDisplayConfigStore.getState().getEffectiveConfig().values.renderPasses.screenShake;
    if (!effectiveShake || !(useSettingsStore.getState().cameraShakeEnabled ?? true)) {
      return { x: 0, y: 0 };
    }
    return { x: this.shakeX, y: this.shakeY };
  }

  public render(ctx: CanvasRenderingContext2D, bounds: WorldBounds): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // 1. Expanding shockwave & shield ripple rings
    for (let i = 0; i < MAX_RINGS; i++) {
      if (this.rActive[i] === 0) continue;
      const x = this.rX[i];
      const y = this.rY[i];
      const r = this.rRadius[i];
      if (
        x + r < bounds.minX ||
        x - r > bounds.maxX ||
        y + r < bounds.minY ||
        y - r > bounds.maxY
      ) {
        continue;
      }

      const ratio = this.rLife[i] / this.rMaxLife[i];
      const rgb = RING_RGB[this.rColor[i]];
      ctx.strokeStyle = `rgba(${rgb}, ${(ratio * ratio * 0.85).toFixed(3)})`;
      ctx.lineWidth = Math.max(1, this.rWidth[i] * ratio);
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1, r), 0, Math.PI * 2);
      ctx.stroke();
    }

    // 1b. Directional segmented shield impact flash arcs
    for (let i = 0; i < MAX_SHIELD_ARCS; i++) {
      if (this.sActive[i] === 0) continue;
      const x = this.sX[i];
      const y = this.sY[i];
      const r = this.sRadius[i];
      if (x + r < bounds.minX || x - r > bounds.maxX || y + r < bounds.minY || y - r > bounds.maxY) {
        continue;
      }
      const ratio = this.sLife[i] / this.sMaxLife[i];
      const a0 = this.sAngle[i] - this.sSpread[i] * 0.5;
      const a1 = this.sAngle[i] + this.sSpread[i] * 0.5;

      ctx.strokeStyle = `rgba(56, 189, 248, ${(ratio * 0.92).toFixed(3)})`;
      ctx.lineWidth = 4.2 * ratio + 1.2;
      ctx.beginPath();
      ctx.arc(x, y, r, a0, a1);
      ctx.stroke();

      ctx.strokeStyle = `rgba(224, 242, 254, ${(ratio * 0.95).toFixed(3)})`;
      ctx.lineWidth = 1.6 * ratio + 0.6;
      ctx.beginPath();
      ctx.arc(x, y, r, a0 + 0.08, a1 - 0.08);
      ctx.stroke();
    }

    // 2. Additive glowing particles & streak embers
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.pActive[i] === 0) continue;
      const x = this.pX[i];
      const y = this.pY[i];
      const size = this.pSize[i];
      if (
        x + size < bounds.minX ||
        x - size > bounds.maxX ||
        y + size < bounds.minY ||
        y - size > bounds.maxY
      ) {
        continue;
      }

      const ratio = this.pLife[i] / this.pMaxLife[i];
      const alpha = Math.min(1, ratio * 1.15);
      const colIdx = this.pColor[i];
      const glow = getGlowSprite(COLOR_LIST[colIdx]);
      const drawSize = size * (0.45 + 0.55 * ratio);

      ctx.globalAlpha = alpha * 0.85;
      ctx.drawImage(glow, x - drawSize * 0.5, y - drawSize * 0.5, drawSize, drawSize);

      if (this.pKind[i] === 1) {
        // Crisp directional spark streak
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = CORE_HEX[colIdx];
        ctx.lineWidth = Math.max(1.2, drawSize * 0.16);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - this.pVx[i] * 0.045, y - this.pVy[i] * 0.045);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  /**
   * Read-only iteration helpers allowing GPU renderers (WebGL2Renderer) to draw the
   * exact same zero-GC particle/shockwave pools and harvest bright explosions as point lights.
   */
  public forEachRing(
    bounds: WorldBounds,
    cb: (
      x: number,
      y: number,
      radius: number,
      width: number,
      ratio: number,
      color: GlowColor,
      kitId: number,
      useSecondary: boolean
    ) => void
  ): void {
    for (let i = 0; i < MAX_RINGS; i++) {
      if (this.rActive[i] === 0) continue;
      const x = this.rX[i];
      const y = this.rY[i];
      const r = this.rRadius[i];
      if (x + r < bounds.minX || x - r > bounds.maxX || y + r < bounds.minY || y - r > bounds.maxY) {
        continue;
      }
      const ratio = this.rLife[i] / this.rMaxLife[i];
      cb(
        x,
        y,
        Math.max(1, r),
        Math.max(1, this.rWidth[i] * ratio),
        ratio,
        COLOR_LIST[this.rColor[i]],
        this.rKitId[i],
        this.rSecondary[i] === 1
      );
    }
  }

  public forEachParticle(
    bounds: WorldBounds,
    cb: (
      x: number,
      y: number,
      vx: number,
      vy: number,
      drawSize: number,
      alpha: number,
      color: GlowColor,
      isStreak: boolean,
      kitId: number,
      useSecondary: boolean
    ) => void
  ): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.pActive[i] === 0) continue;
      const x = this.pX[i];
      const y = this.pY[i];
      const size = this.pSize[i];
      if (
        x + size < bounds.minX ||
        x - size > bounds.maxX ||
        y + size < bounds.minY ||
        y - size > bounds.maxY
      ) {
        continue;
      }
      const ratio = this.pLife[i] / this.pMaxLife[i];
      const alpha = Math.min(1, ratio * 1.15);
      const drawSize = size * (0.45 + 0.55 * ratio);
      cb(
        x,
        y,
        this.pVx[i],
        this.pVy[i],
        drawSize,
        alpha,
        COLOR_LIST[this.pColor[i]],
        this.pKind[i] === 1,
        this.pKitId[i],
        this.pSecondary[i] === 1
      );
    }
  }

  public collectBrightLights(bounds: WorldBounds, out: VfxLightSample[], maxLights: number): void {
    for (let i = 0; i < MAX_RINGS && out.length < maxLights; i++) {
      if (this.rActive[i] === 0) continue;
      // Tier 1 bright lights: capital kills & torpedo detonations (skip small EMP/shield ripples)
      if (this.rMaxRadius[i] < 70) continue;
      const x = this.rX[i];
      const y = this.rY[i];
      const rad = Math.max(180, this.rMaxRadius[i] * 2.8);
      if (
        x + rad < bounds.minX ||
        x - rad > bounds.maxX ||
        y + rad < bounds.minY ||
        y - rad > bounds.maxY
      ) {
        continue;
      }
      const ratio = this.rLife[i] / this.rMaxLife[i];
      const intensity = ratio * ratio * 2.4;
      const kitId = this.rKitId[i];
      const kit = kitId > 0 && COLOR_LIST[this.rColor[i]] !== 'white' ? resolveCosmeticKit(kitId) : null;
      const rgb = kit
        ? (this.rSecondary[i] === 1 ? (kit.explosionSecondaryRgb ?? kit.explosionRgb) : kit.explosionRgb) ?? LIGHT_RGB[this.rColor[i]]
        : LIGHT_RGB[this.rColor[i]];
      out.push({
        x,
        y,
        radius: rad,
        r: rgb[0] * intensity,
        g: rgb[1] * intensity,
        b: rgb[2] * intensity,
      });
    }
  }

  /** Tier 2 dynamic point lights for EMP hits & lightning arc discharges. */
  public collectEmpLights(bounds: WorldBounds, out: VfxLightSample[], maxLights: number): void {
    for (let i = 0; i < MAX_LIGHTNING_ARCS && out.length < maxLights; i++) {
      if (this.aActive[i] === 0) continue;
      const x = (this.aX0[i] + this.aX1[i]) * 0.5;
      const y = (this.aY0[i] + this.aY1[i]) * 0.5;
      if (x + 160 < bounds.minX || x - 160 > bounds.maxX || y + 160 < bounds.minY || y - 160 > bounds.maxY) {
        continue;
      }
      const ratio = this.aLife[i] / this.aMaxLife[i];
      const rgb = LIGHT_RGB[this.aColor[i]];
      out.push({
        x,
        y,
        radius: 170,
        r: rgb[0] * ratio * 1.4,
        g: rgb[1] * ratio * 1.4,
        b: rgb[2] * ratio * 1.4,
      });
    }
  }

  public forEachLance(
    bounds: WorldBounds,
    cb: (
      x0: number,
      y0: number,
      x1: number,
      y1: number,
      ratio: number,
      color: GlowColor,
      kitId: number
    ) => void
  ): void {
    for (let i = 0; i < MAX_LANCES; i++) {
      if (this.lActive[i] === 0) continue;
      const x0 = this.lX0[i];
      const y0 = this.lY0[i];
      const x1 = this.lX1[i];
      const y1 = this.lY1[i];
      if (
        Math.max(x0, x1) + 40 < bounds.minX ||
        Math.min(x0, x1) - 40 > bounds.maxX ||
        Math.max(y0, y1) + 40 < bounds.minY ||
        Math.min(y0, y1) - 40 > bounds.maxY
      ) {
        continue;
      }
      cb(x0, y0, x1, y1, this.lLife[i] / this.lMaxLife[i], COLOR_LIST[this.lColor[i]], this.lKitId[i]);
    }
  }

  public forEachLightningArc(
    bounds: WorldBounds,
    cb: (
      x0: number,
      y0: number,
      x1: number,
      y1: number,
      ratio: number,
      seed: number,
      color: GlowColor,
      kitId: number
    ) => void
  ): void {
    for (let i = 0; i < MAX_LIGHTNING_ARCS; i++) {
      if (this.aActive[i] === 0) continue;
      const x0 = this.aX0[i];
      const y0 = this.aY0[i];
      const x1 = this.aX1[i];
      const y1 = this.aY1[i];
      if (
        Math.max(x0, x1) + 40 < bounds.minX ||
        Math.min(x0, x1) - 40 > bounds.maxX ||
        Math.max(y0, y1) + 40 < bounds.minY ||
        Math.min(y0, y1) - 40 > bounds.maxY
      ) {
        continue;
      }
      cb(
        x0,
        y0,
        x1,
        y1,
        this.aLife[i] / this.aMaxLife[i],
        this.aSeed[i],
        COLOR_LIST[this.aColor[i]],
        this.aKitId[i]
      );
    }
  }

  public forEachFlakBurst(
    bounds: WorldBounds,
    cb: (
      x: number,
      y: number,
      radius: number,
      age: number,
      seed: number,
      color: GlowColor,
      kitId: number
    ) => void
  ): void {
    for (let i = 0; i < MAX_FLAK_BURSTS; i++) {
      if (this.fActive[i] === 0) continue;
      const x = this.fX[i];
      const y = this.fY[i];
      const r = this.fRadius[i];
      if (x + r < bounds.minX || x - r > bounds.maxX || y + r < bounds.minY || y - r > bounds.maxY) {
        continue;
      }
      const age = 1 - this.fLife[i] / this.fMaxLife[i];
      cb(x, y, r, age, this.fSeed[i], COLOR_LIST[this.fColor[i]], this.fKitId[i]);
    }
  }

  public forEachShieldArc(
    bounds: WorldBounds,
    cb: (x: number, y: number, radius: number, startAngle: number, endAngle: number, ratio: number) => void
  ): void {
    for (let i = 0; i < MAX_SHIELD_ARCS; i++) {
      if (this.sActive[i] === 0) continue;
      const x = this.sX[i];
      const y = this.sY[i];
      const r = this.sRadius[i];
      if (x + r < bounds.minX || x - r > bounds.maxX || y + r < bounds.minY || y - r > bounds.maxY) {
        continue;
      }
      const ratio = this.sLife[i] / this.sMaxLife[i];
      const half = this.sSpread[i] * 0.5;
      cb(x, y, r, this.sAngle[i] - half, this.sAngle[i] + half, ratio);
    }
  }

  public collectDistortions(
    bounds: WorldBounds,
    out: VfxDistortionSample[],
    maxCount: number
  ): void {
    for (let i = 0; i < MAX_RINGS && out.length < maxCount; i++) {
      if (this.rActive[i] === 0) continue;
      // Only large explosion shockwaves warp space (skip small shield hit ripples)
      const maxR = this.rMaxRadius[i];
      if (maxR < 70) continue;
      const x = this.rX[i];
      const y = this.rY[i];
      const r = this.rRadius[i];
      if (x + maxR < bounds.minX || x - maxR > bounds.maxX || y + maxR < bounds.minY || y - maxR > bounds.maxY) {
        continue;
      }
      const ratio = this.rLife[i] / this.rMaxLife[i];
      const progress = Math.min(1, r / Math.max(1, maxR));
      out.push({
        x,
        y,
        radius: maxR * 1.15,
        strength: ratio * ratio * 0.022,
        progress,
      });
    }
  }
}
