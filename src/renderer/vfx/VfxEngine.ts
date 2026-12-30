// src/renderer/vfx/VfxEngine.ts
// Zero-GC pre-allocated combat VFX & particle orchestrator shared by Canvas2DRenderer,
// WebGL2Renderer, and UnitWebGLInspect. Reactively detects unit destruction, shield impacts,
// weapon muzzle flashes, RCS puffs, and engine trails from consecutive ViewportFrameState snapshots.
import { useDisplayConfigStore } from '../../config/displayConfigResolver';
import { useGraphicsConfigStore } from '../../config/graphicsConfig';
import { useSettingsStore } from '../../config/settingsStore';
import type { WorldBounds } from '../viewportCamera';
import type { RenderCombatFxEvent, RenderProjectile, RenderUnit } from '../viewportRenderer';
import type { GlowColor } from '../vfxSprites';
import { resolveCosmeticKit } from '../webgl2/cosmeticKitLut';
import { dispatchCombatFx, emitTorpedoTrails } from './combatFxDispatcher';
import { renderVfxPoolsCanvas2D } from './renderVfxCanvas2d';
import { emitSignatureDeath } from './signatureDeaths';
import { VfxPools } from './vfxPools';
import {
  COLOR_INDEX,
  COLOR_LIST,
  MAX_CAP_KILLS,
  MAX_PARTICLES,
  type SignatureDeathPreviewOptions,
  type TrackedUnit,
  type VfxDistortionSample,
  type VfxEngineUpdateOptions,
  type VfxLightSample,
} from './vfxTypes';

export class VfxEngine {
  private pools = new VfxPools();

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

  // Pre-bound callback to avoid per-event closure allocations in spawnCombatFx
  private readonly handleTorpedoBlast = (x: number, y: number): void => {
    if (!this.hasCamPos) return;
    const dist = Math.hypot(x - this.camX, y - this.camY);
    const prox = Math.max(0, 1 - dist / this.shakeFalloffDist);
    if (prox > 0.01) {
      this.shakeTrauma = Math.min(1.0, this.shakeTrauma + 0.36 * prox * prox);
    }
  };

  public reset(): void {
    this.pools.reset();
    this.cActive.fill(0);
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

  /**
   * Zero-allocation combat FX dispatcher driven directly by binary SPACombatFxEvent structs.
   */
  public spawnCombatFx(evt: RenderCombatFxEvent): void {
    const density = this.resolveParticleScalar();
    dispatchCombatFx(this.pools, evt, density, this.handleTorpedoBlast);
  }

  /** Emits 1 pooled ember particle every 3rd frame for each in-flight Torpedo projectile (zero GC). */
  public emitTorpedoTrails(projectiles: readonly RenderProjectile[]): void {
    const density = this.resolveParticleScalar();
    emitTorpedoTrails(this.pools, projectiles, this.frameSeq, density);
  }

  private spawnBreachSpark(u: RenderUnit, hpRatio: number): void {
    const rad = u.size * (0.14 + Math.random() * 0.24);
    const ang = Math.random() * Math.PI * 2;
    const px = u.x + Math.cos(ang) * rad;
    const py = u.y + Math.sin(ang) * rad;
    const spd = 38 + Math.random() * 68;
    const severity = Math.max(0.35, 1 - hpRatio / 0.25);

    this.pools.spawnParticle(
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
    this.pools.spawnParticle(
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
    emitSignatureDeath(
      this.pools,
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
    this.pools.spawnRing(unit.x, unit.y, unit.size * 0.12, unit.size * 1.1, 0.22, 3.2, 'white', 0, false);
    this.pools.spawnParticle(unit.x, unit.y, unit.vx * 10, unit.vy * 10, 0.22, unit.size * 1.35, 0.9, 'white', 0, 0, false);
    if (kitId > 0) {
      this.pools.spawnParticle(unit.x, unit.y, unit.vx * 8, unit.vy * 8, 0.28, unit.size * 1.5, 0.92, primaryColor, 0, kitId, true);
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

    emitSignatureDeath(
      this.pools,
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

    emitSignatureDeath(
      this.pools,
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

  private spawnShieldImpact(u: RenderUnit, density: number): void {
    const r = Math.max(20, u.size * 0.56);
    this.pools.spawnRing(u.x, u.y, r * 0.85, r * 1.24, 0.22, 2.2, 'cyan');

    // Directional glowing segmented shield impact arc along hull perimeter
    const impactAngle = u.angle + (Math.random() - 0.5) * Math.PI * 1.2;
    this.pools.spawnShieldArc(u.x, u.y, u.vx ?? 0, u.vy ?? 0, r * 1.02, impactAngle, 0.95);

    const count = Math.max(3, Math.round(6 * density));
    for (let i = 0; i < count; i++) {
      const ang = impactAngle + (Math.random() - 0.5) * 1.4;
      const spd = 45 + Math.random() * 90;
      this.pools.spawnParticle(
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
    this.pools.spawnRing(u.x, u.y, r * 0.9, r * 1.65, 0.32, 3.4, 'white');
    this.pools.spawnRing(u.x, u.y, r * 0.85, r * 1.9, 0.44, 2.8, 'cyan');

    // Radial glass-shatter streak sparks around shield perimeter
    const sparkCount = Math.max(8, Math.round(14 * density));
    for (let i = 0; i < sparkCount; i++) {
      const ang = (i / sparkCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const spd = 85 + Math.random() * 100;
      const color: GlowColor = i % 3 === 0 ? 'white' : i % 2 === 0 ? 'cyan' : 'ice';
      this.pools.spawnParticle(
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

    this.pools.spawnParticle(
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

    this.pools.spawnParticle(mx, my, cos * 30, sin * 30, 0.09, Math.max(14, u.size * 0.34), 0.85, color, 0);
    if (density >= 0.5) {
      const sparkAng = u.angle + (Math.random() - 0.5) * 0.65;
      const spd = 90 + Math.random() * 90;
      this.pools.spawnParticle(mx, my, Math.cos(sparkAng) * spd, Math.sin(sparkAng) * spd, 0.14, 7, 0.88, 'white', 1);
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

    this.pools.spawnParticle(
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
    this.pools.activeParticleLimit = Math.max(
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
    this.pools.stepPools(dt);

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
        this.pools.spawnRing(fx, fy, this.cSize[i] * 0.08, this.cSize[i] * 0.85, 0.18, 2.6, 'white', 0, false);
        this.pools.spawnParticle(fx, fy, this.cVx[i] * 0.4, this.cVy[i] * 0.4, 0.2, this.cSize[i] * 1.15, 0.9, 'white', 0, 0, false);
        this.pools.spawnParticle(fx, fy, this.cVx[i] * 0.3, this.cVy[i] * 0.3, 0.32, this.cSize[i] * 1.4, 0.92, pCol, 0, cKit, stage === 1);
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
    renderVfxPoolsCanvas2D(ctx, this.pools, bounds);
  }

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
    this.pools.forEachRing(bounds, cb);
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
    this.pools.forEachParticle(bounds, cb);
  }

  public collectBrightLights(bounds: WorldBounds, out: VfxLightSample[], maxLights: number): void {
    this.pools.collectBrightLights(bounds, out, maxLights);
  }

  /** Tier 2 dynamic point lights for EMP hits & lightning arc discharges. */
  public collectEmpLights(bounds: WorldBounds, out: VfxLightSample[], maxLights: number): void {
    this.pools.collectEmpLights(bounds, out, maxLights);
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
    this.pools.forEachLance(bounds, cb);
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
    this.pools.forEachLightningArc(bounds, cb);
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
    this.pools.forEachFlakBurst(bounds, cb);
  }

  public forEachShieldArc(
    bounds: WorldBounds,
    cb: (x: number, y: number, radius: number, startAngle: number, endAngle: number, ratio: number) => void
  ): void {
    this.pools.forEachShieldArc(bounds, cb);
  }

  public collectDistortions(
    bounds: WorldBounds,
    out: VfxDistortionSample[],
    maxCount: number
  ): void {
    this.pools.collectDistortions(bounds, out, maxCount);
  }
}
