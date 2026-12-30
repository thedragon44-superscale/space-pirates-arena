// src/renderer/vfx/signatureDeaths.ts
// Kit-configurable signature death choreographies (deathFxStyle 0..5) spawning directly into VfxPools.
import type { GlowColor } from '../vfxSprites';
import type { VfxPools } from './vfxPools';

/**
 * Dispatches one of the 6 kit-configurable signature death FX:
 * 0=ClassicFireball, 1=EmpNova, 2=SingularityImplosion,
 * 3=CryoShatter, 4=DigitalDisintegration, 5=SupernovaRing.
 */
export function emitSignatureDeath(
  pools: VfxPools,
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
    pools.spawnRing(x, y, size * 0.16, size * (ringReach * 1.18), isCapital ? 0.56 : 0.42, 4.8 * scale, 'cyan', kitId, false);
    pools.spawnRing(x, y, size * 0.08, size * (ringReach * 0.82), isCapital ? 0.36 : 0.26, 3.8 * scale, 'ice', kitId, true);
    pools.spawnRing(x, y, size * 0.06, size * 1.35, 0.2, 5.2 * scale, 'white', 0, false);
    pools.spawnParticle(x, y, vx * 0.2, vy * 0.2, 0.22, size * 2.1, 0.88, 'white', 0, 0, false);
    pools.spawnParticle(x, y, vx * 0.15, vy * 0.15, 0.38, size * 2.4, 0.9, 'cyan', 0, kitId, false);

    const arcCount = Math.max(12, Math.min(44, Math.round((isCapital ? 32 : 22) * scale * density)));
    for (let i = 0; i < arcCount; i++) {
      const ang = (i / arcCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.22;
      const spd = (150 + Math.random() * 240) * scale;
      const isHot = i % 4 === 0;
      const isSec = i % 2 === 1;
      pools.spawnParticle(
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
    pools.spawnRing(x, y, size * (ringReach * 0.95), size * 0.08, 0.38, 4.4 * scale, 'violet', kitId, false);
    pools.spawnRing(x, y, size * 0.12, size * (ringReach * 0.78), 0.62, 3.6 * scale, accentColor, kitId, true);
    pools.spawnRing(x, y, size * 0.06, size * 1.15, 0.24, 5.0 * scale, 'white', 0, false);
    pools.spawnParticle(x, y, 0, 0, 0.42, size * 1.9, 0.92, 'violet', 0, kitId, false);
    pools.spawnParticle(x, y, 0, 0, 0.22, size * 1.4, 0.9, 'white', 0, 0, false);

    const pullCount = Math.max(12, Math.min(44, Math.round((isCapital ? 30 : 20) * scale * density)));
    for (let i = 0; i < pullCount; i++) {
      const ang = (i / pullCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
      const spawnR = size * (1.25 + Math.random() * 0.85);
      const inwardSpd = (145 + Math.random() * 140) * scale;
      const tangential = (i % 2 === 0 ? 1 : -1) * inwardSpd * 0.32;
      const isSec = i % 2 === 1;
      pools.spawnParticle(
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
    pools.spawnRing(x, y, size * 0.14, size * (ringReach * 0.92), isCapital ? 0.72 : 0.55, 3.8 * scale, 'ice', kitId, false);
    pools.spawnRing(x, y, size * 0.1, size * (ringReach * 0.62), isCapital ? 0.48 : 0.36, 2.8 * scale, 'cyan', kitId, true);
    pools.spawnParticle(x, y, vx * 0.2, vy * 0.2, 0.28, size * 1.85, 0.92, 'white', 0, 0, false);

    const shardCount = Math.max(12, Math.min(48, Math.round((isCapital ? 30 : 18) * scale * density)));
    for (let i = 0; i < shardCount; i++) {
      // Snap onto 6-fold crystal symmetry with slight angular scatter
      const symAxis = ((i % 6) / 6) * Math.PI * 2;
      const ang = symAxis + (Math.random() - 0.5) * 0.28;
      const spd = (55 + Math.random() * 155) * scale;
      const isHot = i % 5 === 0;
      const isSec = i % 2 === 1;
      pools.spawnParticle(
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
      pools.spawnParticle(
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
    pools.spawnRing(x, y, size * 0.2, size * (ringReach * 0.85), 0.4, 3.2 * scale, 'emerald', kitId, false);
    pools.spawnRing(x, y, size * 0.08, size * (ringReach * 0.55), 0.28, 4.2 * scale, primaryColor, kitId, true);
    pools.spawnParticle(x, y, 0, 0, 0.2, size * 1.65, 0.9, 'white', 0, 0, false);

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
      pools.spawnParticle(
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
    pools.spawnRing(x, y, size * 0.22, size * (ringReach * 1.38), isCapital ? 0.88 : 0.68, 5.4 * scale, primaryColor, kitId, false);
    pools.spawnRing(x, y, size * 0.16, size * (ringReach * 1.05), isCapital ? 0.66 : 0.50, 4.4 * scale, accentColor, kitId, true);
    pools.spawnRing(x, y, size * 0.10, size * (ringReach * 0.72), isCapital ? 0.46 : 0.34, 4.8 * scale, primaryColor, kitId, false);
    pools.spawnRing(x, y, size * 0.06, size * 1.55, 0.26, 6.2 * scale, 'white', 0, false);
    pools.spawnParticle(x, y, vx * 0.25, vy * 0.25, 0.38, size * 2.6, 0.9, 'white', 0, 0, false);
    pools.spawnParticle(x, y, vx * 0.2, vy * 0.2, 0.72, size * 3.1, 0.93, primaryColor, 0, kitId, false);

    const rayCount = Math.max(16, Math.min(52, Math.round((isCapital ? 38 : 26) * scale * density)));
    for (let i = 0; i < rayCount; i++) {
      const ang = (i / rayCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
      const spd = (120 + Math.random() * 260) * scale;
      const isHot = i % 4 === 0;
      const isSec = i % 2 === 1;
      pools.spawnParticle(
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
    pools.spawnRing(x, y, size * 0.24, size * 2.9, 0.68, 4.6 * scale, primaryColor, kitId, false);
    pools.spawnRing(x, y, size * 0.16, size * 2.1, 0.52, 3.6 * scale, accentColor, kitId, true);
    pools.spawnRing(x, y, size * 0.12, size * 1.75, 0.34, 5.4 * scale, 'white', 0, false);
    pools.spawnParticle(x, y, vx * 0.4, vy * 0.4, 0.32, size * 2.2, 0.9, 'white', 0, 0, false);
    pools.spawnParticle(x, y, vx * 0.3, vy * 0.3, 0.62, size * 2.8, 0.93, primaryColor, 0, kitId, false);

    const debrisCount = Math.max(6, Math.min(10, Math.round(7 * density)));
    for (let i = 0; i < debrisCount; i++) {
      const ang = (i / debrisCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const spd = (65 + Math.random() * 145) * scale;
      const isSec = i % 2 === 1;
      pools.spawnParticle(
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
      pools.spawnParticle(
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
  pools.spawnRing(x, y, size * 0.2, size * 2.1, 0.52, 3.2 * scale, primaryColor, kitId, false);
  pools.spawnRing(x, y, size * 0.1, size * 1.25, 0.28, 4.5 * scale, 'white', 0, false);

  pools.spawnParticle(x, y, vx * 0.6, vy * 0.6, 0.24, size * 1.6, 0.9, 'white', 0, 0, false);
  pools.spawnParticle(x, y, vx * 0.4, vy * 0.4, 0.48, size * 2.1, 0.92, primaryColor, 0, kitId, false);

  const sparkCount = Math.max(8, Math.min(44, Math.round(22 * scale * density)));
  for (let i = 0; i < sparkCount; i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = (55 + Math.random() * 210) * scale;
    const life = 0.28 + Math.random() * 0.58;
    const isHot = i % 3 === 0;
    const isSec = i % 2 === 1;
    pools.spawnParticle(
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
    pools.spawnParticle(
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
