// src/renderer/vfx/vfxPools.ts
// Zero-GC flat typed-array pools for particles, rings, shield arcs, railgun lances,
// lightning arcs, and flak airbursts, plus WebGL2 read-only iterators and light/distortion collectors.
import type { WorldBounds } from '../viewportCamera';
import type { GlowColor } from '../vfxSprites';
import { resolveCosmeticKit } from '../webgl2/cosmeticKitLut';
import {
  COLOR_INDEX,
  COLOR_LIST,
  LIGHT_RGB,
  MAX_FLAK_BURSTS,
  MAX_LANCES,
  MAX_LIGHTNING_ARCS,
  MAX_PARTICLES,
  MAX_RINGS,
  MAX_SHIELD_ARCS,
  type VfxDistortionSample,
  type VfxLightSample,
} from './vfxTypes';

export class VfxPools {
  // Flat typed-array particle pool (zero GC allocations during 60Hz combat)
  public readonly pActive = new Uint8Array(MAX_PARTICLES);
  public readonly pX = new Float32Array(MAX_PARTICLES);
  public readonly pY = new Float32Array(MAX_PARTICLES);
  public readonly pVx = new Float32Array(MAX_PARTICLES);
  public readonly pVy = new Float32Array(MAX_PARTICLES);
  public readonly pLife = new Float32Array(MAX_PARTICLES);
  public readonly pMaxLife = new Float32Array(MAX_PARTICLES);
  public readonly pSize = new Float32Array(MAX_PARTICLES);
  public readonly pDrag = new Float32Array(MAX_PARTICLES);
  public readonly pColor = new Uint8Array(MAX_PARTICLES);
  public readonly pKind = new Uint8Array(MAX_PARTICLES); // 0 = glow spark, 1 = streak ember
  public readonly pKitId = new Uint16Array(MAX_PARTICLES);
  public readonly pSecondary = new Uint8Array(MAX_PARTICLES);
  private pCursor = 0;
  public activeParticleLimit = MAX_PARTICLES;

  // Flat typed-array shockwave & shield ripple ring pool
  public readonly rActive = new Uint8Array(MAX_RINGS);
  public readonly rX = new Float32Array(MAX_RINGS);
  public readonly rY = new Float32Array(MAX_RINGS);
  public readonly rStartRadius = new Float32Array(MAX_RINGS);
  public readonly rRadius = new Float32Array(MAX_RINGS);
  public readonly rMaxRadius = new Float32Array(MAX_RINGS);
  public readonly rLife = new Float32Array(MAX_RINGS);
  public readonly rMaxLife = new Float32Array(MAX_RINGS);
  public readonly rWidth = new Float32Array(MAX_RINGS);
  public readonly rColor = new Uint8Array(MAX_RINGS);
  public readonly rKitId = new Uint16Array(MAX_RINGS);
  public readonly rSecondary = new Uint8Array(MAX_RINGS);
  private rCursor = 0;

  // Flat typed-array directional shield impact arc pool
  public readonly sActive = new Uint8Array(MAX_SHIELD_ARCS);
  public readonly sX = new Float32Array(MAX_SHIELD_ARCS);
  public readonly sY = new Float32Array(MAX_SHIELD_ARCS);
  public readonly sVx = new Float32Array(MAX_SHIELD_ARCS);
  public readonly sVy = new Float32Array(MAX_SHIELD_ARCS);
  public readonly sRadius = new Float32Array(MAX_SHIELD_ARCS);
  public readonly sAngle = new Float32Array(MAX_SHIELD_ARCS);
  public readonly sSpread = new Float32Array(MAX_SHIELD_ARCS);
  public readonly sLife = new Float32Array(MAX_SHIELD_ARCS);
  public readonly sMaxLife = new Float32Array(MAX_SHIELD_ARCS);
  private sCursor = 0;

  // Flat typed-array fading railgun lance pool (120ms, zero GC)
  public readonly lActive = new Uint8Array(MAX_LANCES);
  public readonly lX0 = new Float32Array(MAX_LANCES);
  public readonly lY0 = new Float32Array(MAX_LANCES);
  public readonly lX1 = new Float32Array(MAX_LANCES);
  public readonly lY1 = new Float32Array(MAX_LANCES);
  public readonly lLife = new Float32Array(MAX_LANCES);
  public readonly lMaxLife = new Float32Array(MAX_LANCES);
  public readonly lColor = new Uint8Array(MAX_LANCES);
  public readonly lKitId = new Uint16Array(MAX_LANCES);
  private lCursor = 0;

  // Flat typed-array EMP / chain lightning arc filament pool (mode 20, zero GC)
  public readonly aActive = new Uint8Array(MAX_LIGHTNING_ARCS);
  public readonly aX0 = new Float32Array(MAX_LIGHTNING_ARCS);
  public readonly aY0 = new Float32Array(MAX_LIGHTNING_ARCS);
  public readonly aX1 = new Float32Array(MAX_LIGHTNING_ARCS);
  public readonly aY1 = new Float32Array(MAX_LIGHTNING_ARCS);
  public readonly aLife = new Float32Array(MAX_LIGHTNING_ARCS);
  public readonly aMaxLife = new Float32Array(MAX_LIGHTNING_ARCS);
  public readonly aSeed = new Float32Array(MAX_LIGHTNING_ARCS);
  public readonly aColor = new Uint8Array(MAX_LIGHTNING_ARCS);
  public readonly aKitId = new Uint16Array(MAX_LIGHTNING_ARCS);
  private aCursor = 0;

  // Flat typed-array flak 8-spike radial airburst pool (mode 19, zero GC)
  public readonly fActive = new Uint8Array(MAX_FLAK_BURSTS);
  public readonly fX = new Float32Array(MAX_FLAK_BURSTS);
  public readonly fY = new Float32Array(MAX_FLAK_BURSTS);
  public readonly fRadius = new Float32Array(MAX_FLAK_BURSTS);
  public readonly fLife = new Float32Array(MAX_FLAK_BURSTS);
  public readonly fMaxLife = new Float32Array(MAX_FLAK_BURSTS);
  public readonly fSeed = new Float32Array(MAX_FLAK_BURSTS);
  public readonly fColor = new Uint8Array(MAX_FLAK_BURSTS);
  public readonly fKitId = new Uint16Array(MAX_FLAK_BURSTS);
  private fCursor = 0;

  public reset(): void {
    this.pActive.fill(0);
    this.rActive.fill(0);
    this.sActive.fill(0);
    this.lActive.fill(0);
    this.aActive.fill(0);
    this.fActive.fill(0);
  }

  public spawnParticle(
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

  public spawnRing(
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

  public spawnShieldArc(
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

  public spawnLance(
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

  public spawnLightningArc(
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

  public spawnFlakBurst(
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

  public stepPools(dt: number): void {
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
