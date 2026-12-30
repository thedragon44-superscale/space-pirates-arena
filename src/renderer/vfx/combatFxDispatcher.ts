// src/renderer/vfx/combatFxDispatcher.ts
// Zero-allocation dispatcher for binary SPACombatFxEvent structs and in-flight torpedo trails.
import { CombatFxKind } from '../../parsers/spacePiratesArenaCodec';
import type { GlowColor } from '../vfxSprites';
import type { RenderCombatFxEvent, RenderProjectile } from '../viewportRenderer';
import type { VfxPools } from './vfxPools';

/**
 * Zero-allocation combat FX dispatcher driven directly by binary SPACombatFxEvent structs.
 */
export function dispatchCombatFx(
  pools: VfxPools,
  evt: RenderCombatFxEvent,
  density: number,
  onTorpedoBlast: (x: number, y: number) => void
): void {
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
        pools.spawnParticle(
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
      pools.spawnParticle(x, y, 0, 0, 0.18, 22, 0.9, 'amber', 0, kitId, false);
      const count = Math.max(2, Math.min(4, Math.round(3 * density)));
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 65 + Math.random() * 95;
        pools.spawnParticle(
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
      pools.spawnRing(x, y, rad * 0.35, rad * 1.35, 0.24, 2.8, 'violet', kitId, false);
      for (let i = 0; i < 2; i++) {
        const a0 = Math.random() * Math.PI * 2;
        const a1 = a0 + 0.9 + Math.random() * 1.3;
        pools.spawnLightningArc(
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
        pools.spawnLance(x, y, ex, ey, 0.12, baseColor, kitId);
        const dirAng = Math.atan2(dy, dx);
        const coneCount = Math.max(3, Math.min(6, Math.round(4 * density)));
        for (let i = 0; i < coneCount; i++) {
          // Entry/exit cones at impact endpoint
          const a = dirAng + (Math.random() - 0.5) * 0.85;
          const spd = 120 + Math.random() * 180;
          pools.spawnParticle(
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
      pools.spawnRing(x, y, blastR * 0.15, blastR * 1.15, 0.42, 4.4, 'amber', kitId, false);
      pools.spawnRing(x, y, blastR * 0.08, blastR * 0.72, 0.24, 5.2, 'white', 0, false);
      pools.spawnParticle(x, y, 0, 0, 0.34, blastR * 1.45, 0.9, 'amber', 0, kitId, false);
      pools.spawnParticle(x, y, 0, 0, 0.18, blastR * 0.9, 0.88, 'white', 0, 0, false);

      const emberCount = Math.max(10, Math.min(16, Math.round(14 * density)));
      for (let i = 0; i < emberCount; i++) {
        const ang = (i / emberCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.28;
        const spd = 110 + Math.random() * 210;
        pools.spawnParticle(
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

      onTorpedoBlast(x, y);
      break;
    }

    case CombatFxKind.FlakBurst: {
      // Mode 19 8-spike radial airburst + 6 outward streaks
      const rad = Math.max(42, evt.auxX > 0 ? evt.auxX : 58);
      pools.spawnFlakBurst(x, y, rad, 0.24, 'amber', kitId);
      const count = Math.max(4, Math.min(8, Math.round(6 * density)));
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
        const spd = 125 + Math.random() * 145;
        pools.spawnParticle(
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
      pools.spawnLightningArc(x, y, evt.auxX, evt.auxY, 0.24, 'cyan', kitId);
      pools.spawnParticle(evt.auxX, evt.auxY, 0, 0, 0.16, 18, 0.9, 'cyan', 0, kitId, false);
      break;
    }

    case CombatFxKind.FieldDeploy: {
      const rad = Math.max(45, evt.auxX > 0 ? evt.auxX : 85);
      pools.spawnRing(x, y, rad * 0.2, rad * 1.02, 0.3, 2.8, baseColor, 0, false);
      break;
    }

    case CombatFxKind.ShieldBreak: {
      const rad = Math.max(26, evt.auxX > 0 ? evt.auxX * 1.35 : 38);
      pools.spawnRing(x, y, rad * 0.72, rad * 1.55, 0.34, 3.8, 'cyan', 0, false);
      pools.spawnRing(x, y, rad * 0.55, rad * 1.15, 0.2, 4.4, 'white', 0, false);
      const count = Math.max(6, Math.min(12, Math.round(8 * density)));
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
        const spd = 90 + Math.random() * 120;
        pools.spawnParticle(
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
export function emitTorpedoTrails(
  pools: VfxPools,
  projectiles: readonly RenderProjectile[],
  frameSeq: number,
  density: number
): void {
  if (frameSeq % 3 !== 0 || projectiles.length === 0) return;
  if (density <= 0.05) return;
  for (let i = 0; i < projectiles.length; i++) {
    const p = projectiles[i];
    if (p.kind !== 'torpedo') continue;
    const vx = p.vx ?? 0;
    const vy = p.vy ?? 0;
    const spd = Math.hypot(vx, vy);
    const dirX = spd > 0.1 ? vx / spd : 1;
    const dirY = spd > 0.1 ? vy / spd : 0;
    pools.spawnParticle(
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
