// src/renderer/canvas2d/drawUnits.ts
// Stateless 60Hz Canvas2D unit rendering (range circles, shield rings/arcs, stealth/hitbox/harvester
// rings, additive thruster plumes, command base presets, mipmapped ship sprites, muzzle flashes,
// bars, labels, and sandbox ghost sprite).
import { drawCommandBasePreset } from '../commandBasePresets';
import {
  getUnitHitboxRadius,
  getUnitHullOutlineSprite,
  getUnitRotationOffset,
  getUnitSpriteMip,
} from '../spriteRegistry';
import { GlowColor, getGlowSprite, getPlumeSprite } from '../vfxSprites';
import type { WorldBounds } from '../viewportCamera';
import type { RenderGhostSprite, RenderUnit } from '../viewportRenderer';

function drawShieldArcs(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  sh: NonNullable<RenderUnit['shieldArcs']>
): void {
  const drawArc = (startDeg: number, endDeg: number, val: number) => {
    if (val <= 0) return;
    const a0 = angle + (startDeg * Math.PI) / 180;
    const a1 = angle + (endDeg * Math.PI) / 180;
    ctx.strokeStyle = `rgba(0, 243, 255, ${Math.min(val, 1)})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, sh.radius, a0, a1);
    ctx.stroke();
  };
  drawArc(-40, 40, sh.front);
  drawArc(50, 130, sh.starboard);
  drawArc(140, 220, sh.rear);
  drawArc(230, 310, sh.port);
}

export function drawUnits(
  ctx: CanvasRenderingContext2D,
  units: readonly RenderUnit[],
  now: number,
  bounds: WorldBounds,
  cameraScale: number,
  pixelScale: number
): void {
  const zoomStrokeMult = 1 / Math.sqrt(Math.max(0.25, cameraScale));

  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    const pad = Math.max(u.size, 120);
    // Skip off-screen units unless they have large range circles enabled
    if (
      !u.ranges &&
      (u.x + pad < bounds.minX ||
        u.x - pad > bounds.maxX ||
        u.y + pad < bounds.minY ||
        u.y - pad > bounds.maxY)
    ) {
      continue;
    }

    const half = u.size / 2;

    // 1. Optional debug range circles (behind everything)
    if (u.ranges && u.ranges.length > 0) {
      ctx.lineWidth = Math.max(0.75, 1 * zoomStrokeMult);
      for (let r = 0; r < u.ranges.length; r++) {
        const rc = u.ranges[r];
        ctx.save();
        ctx.globalAlpha = rc.alpha;
        ctx.strokeStyle = rc.color;
        ctx.beginPath();
        ctx.arc(u.x, u.y, rc.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 2. Selection / Faction shield ring (full 360° or per-quadrant shield arcs)
    if (u.ring) {
      ctx.save();
      if (u.ring.fillColor && (u.ring.fillAlpha ?? 0) > 0) {
        ctx.globalAlpha = u.ring.fillAlpha!;
        ctx.fillStyle = u.ring.fillColor;
        ctx.beginPath();
        ctx.arc(u.x, u.y, u.ring.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = u.ring.strokeAlpha ?? 0.85;
      ctx.strokeStyle = u.ring.strokeColor;
      ctx.lineWidth = (u.ring.lineWidth ?? 2) * zoomStrokeMult;
      if (u.ring.dashed) ctx.setLineDash([6 * zoomStrokeMult, 5 * zoomStrokeMult]);
      const q = u.ring.quadrants;
      if (!q || (q.front && q.starboard && q.rear && q.port)) {
        ctx.beginPath();
        ctx.arc(u.x, u.y, u.ring.radius, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const q45 = Math.PI / 4;
        const q135 = (3 * Math.PI) / 4;
        const q225 = (5 * Math.PI) / 4;
        if (q.front) {
          ctx.beginPath();
          ctx.arc(u.x, u.y, u.ring.radius, u.angle - q45, u.angle + q45);
          ctx.stroke();
        }
        if (q.starboard) {
          ctx.beginPath();
          ctx.arc(u.x, u.y, u.ring.radius, u.angle + q45, u.angle + q135);
          ctx.stroke();
        }
        if (q.rear) {
          ctx.beginPath();
          ctx.arc(u.x, u.y, u.ring.radius, u.angle + q135, u.angle + q225);
          ctx.stroke();
        }
        if (q.port) {
          ctx.beginPath();
          ctx.arc(u.x, u.y, u.ring.radius, u.angle - q135, u.angle - q45);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // 3. Stealth dashed ring
    if (u.stealthRingRadius) {
      ctx.save();
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.72)';
      ctx.lineWidth = 1.8 * zoomStrokeMult;
      ctx.setLineDash([6 * zoomStrokeMult, 6 * zoomStrokeMult]);
      ctx.beginPath();
      ctx.arc(u.x, u.y, u.stealthRingRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Optional hitbox (matches backend envphysics.ShipHitboxRadius 1:1)
    if (u.hitbox) {
      const hitR = getUnitHitboxRadius(u.unitType);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
      ctx.lineWidth = 1.25 * zoomStrokeMult;
      ctx.beginPath();
      ctx.arc(u.x, u.y, hitR, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 5. Harvester cargo ring
    if (u.harvester) {
      const ringR = u.harvester.ringRadius;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(u.x, u.y, ringR, 0, Math.PI * 2);
      ctx.stroke();

      if (u.harvester.cargoRatio > 0.01) {
        const startA = -Math.PI / 2;
        const endA = startA + Math.PI * 2 * u.harvester.cargoRatio;
        ctx.strokeStyle = u.harvester.cargoColor;
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(u.x, u.y, ringR, startA, endA);
        ctx.stroke();
      }
    }

    // 6. Universal additive velocity-reactive engine plumes (behind sprite)
    const rawSpd = Math.hypot(u.vx ?? 0, u.vy ?? 0);
    const spd = rawSpd * (u.thrustScale ?? 1);
    if (u.thrustFlames || spd > 0.65) {
      const cos = Math.cos(u.angle);
      const sin = Math.sin(u.angle);
      const fwdDot = rawSpd > 0.01 ? ((u.vx ?? 0) * cos + (u.vy ?? 0) * sin) / rawSpd : 1;
      const speedNorm = Math.min(1.0, spd / 9.0);
      const thrustIntensity = u.thrustFlames
        ? Math.max(0.75, speedNorm)
        : speedNorm * (fwdDot > -0.25 ? 0.85 : 0.45);

      if (thrustIntensity > 0.08) {
        const flicker = 0.88 + 0.18 * Math.sin(now * 0.045 + i * 2.3);
        const plumeColor: GlowColor = u.plumeColor ?? (u.faction === 'enemy' ? 'rose' : 'cyan');
        const plumeImg = getPlumeSprite(plumeColor);
        const plumeLen = u.size * (0.42 + 0.58 * thrustIntensity) * flicker;
        const plumeThick = u.size * (0.24 + 0.14 * thrustIntensity);
        const aftOffset = u.size * 0.34;
        const isTwin = u.size >= 64 || u.thrustFlames;

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.min(0.95, (u.alpha ?? 1) * (0.55 + 0.45 * thrustIntensity));
        ctx.translate(u.x, u.y);
        ctx.rotate(u.angle);

        if (isTwin) {
          const side = u.size * 0.135;
          ctx.drawImage(plumeImg, -aftOffset - plumeLen, -side - plumeThick * 0.5, plumeLen, plumeThick);
          ctx.drawImage(plumeImg, -aftOffset - plumeLen, side - plumeThick * 0.5, plumeLen, plumeThick);
        } else {
          ctx.drawImage(plumeImg, -aftOffset - plumeLen, -plumeThick * 0.5, plumeLen, plumeThick);
        }
        ctx.restore();
      }
    }

    // 7. Procedural Command Base Preset OR Mipmapped Unit PNG Sprite
    if (u.baseVisualPreset) {
      drawCommandBasePreset(
        ctx,
        u.baseVisualPreset,
        u.x,
        u.y,
        u.size * 0.48,
        u.fallbackColor,
        now,
        u.shieldRatio ?? 1,
        u.angle
      );
      if (u.hullOutlineColor) {
        ctx.save();
        ctx.globalAlpha = (u.alpha ?? 1) * 0.92;
        ctx.strokeStyle = u.hullOutlineColor;
        ctx.lineWidth = 2.6 * zoomStrokeMult;
        ctx.beginPath();
        ctx.arc(u.x, u.y, u.size * 0.48, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    } else {
      const img = getUnitSpriteMip(u.unitType, u.size * pixelScale);
      ctx.save();
      ctx.translate(u.x, u.y);
      ctx.globalAlpha = u.alpha ?? 1;
      if (img) {
        ctx.rotate(u.angle + getUnitRotationOffset(u.unitType));
        ctx.drawImage(img, -half, -half, u.size, u.size);
        if (u.hullOutlineColor) {
          const outline = getUnitHullOutlineSprite(u.unitType, u.hullOutlineColor);
          if (outline) {
            ctx.drawImage(outline, -half, -half, u.size, u.size);
          }
        }
      } else {
        ctx.rotate(u.angle);
        const r = Math.max(12, half * 0.65);
        ctx.fillStyle = u.fallbackColor;
        ctx.beginPath();
        ctx.moveTo(r, 0);
        ctx.lineTo(-r * 0.7, r * 0.6);
        ctx.lineTo(-r * 0.7, -r * 0.6);
        ctx.closePath();
        ctx.fill();
        if (u.hullOutlineColor) {
          ctx.strokeStyle = u.hullOutlineColor;
          ctx.lineWidth = 2 * zoomStrokeMult;
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // 8. Front combat & harvester overlays
    if (u.flagshipMuzzleFlash) {
      const cos = Math.cos(u.angle);
      const sin = Math.sin(u.angle);
      const glow = getGlowSprite('amber');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(254, 243, 199, 0.95)';
      ctx.lineWidth = 3;
      for (const side of [-11, 11]) {
        const fx = u.x + cos * 38 - sin * side;
        const fy = u.y + sin * 38 + cos * side;
        const ex = u.x + cos * 60 - sin * side;
        const ey = u.y + sin * 60 + cos * side;
        ctx.drawImage(glow, fx - 14, fy - 14, 28, 28);
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
      }
      ctx.restore();
    } else if (u.muzzleFlashDot || u.isFiring) {
      const halfR = u.size * 0.46;
      const mx = u.x + Math.cos(u.angle) * halfR;
      const my = u.y + Math.sin(u.angle) * halfR;
      const glowColor: GlowColor = u.faction === 'enemy' ? 'rose' : 'cyan';
      const glowSize = Math.max(16, u.size * 0.36);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(getGlowSprite(glowColor), mx - glowSize * 0.5, my - glowSize * 0.5, glowSize, glowSize);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.beginPath();
      ctx.arc(mx, my, Math.max(2.5, u.size * 0.055), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (u.harvester?.isHarvesting) {
      const halfR = u.size * 0.48;
      ctx.save();
      ctx.globalAlpha = 0.65 + 0.25 * Math.sin(now * 0.02);
      ctx.strokeStyle = u.harvester.beamColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(u.x + Math.cos(u.angle) * halfR, u.y + Math.sin(u.angle) * halfR);
      ctx.lineTo(
        u.x + Math.cos(u.angle) * (halfR + u.harvester.beamLength),
        u.y + Math.sin(u.angle) * (halfR + u.harvester.beamLength)
      );
      ctx.stroke();
      ctx.restore();
    }

    if (u.shieldArcs) {
      drawShieldArcs(ctx, u.x, u.y, u.angle, u.shieldArcs);
    }

    if (u.umbrellaArc) {
      const halfArc = ((u.umbrellaArc.arcDeg * Math.PI) / 180) * 0.5;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = u.umbrellaArc.color;
      ctx.globalAlpha = 0.88;
      ctx.lineWidth = 8 * zoomStrokeMult;
      ctx.beginPath();
      ctx.arc(u.x, u.y, u.umbrellaArc.radius, u.angle - halfArc, u.angle + halfArc);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.globalAlpha = 1;
      ctx.lineWidth = 2.5 * zoomStrokeMult;
      ctx.beginPath();
      ctx.arc(u.x, u.y, u.umbrellaArc.radius, u.angle - halfArc, u.angle + halfArc);
      ctx.stroke();
      ctx.restore();
    }

    if (u.velocityVector) {
      const { vx, vy, scale: vScale, color } = u.velocityVector;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.75 * zoomStrokeMult;
      ctx.beginPath();
      ctx.moveTo(u.x, u.y);
      ctx.lineTo(u.x + vx * vScale, u.y + vy * vScale);
      ctx.stroke();
    }

    if (u.bars && u.bars.length > 0) {
      for (let b = 0; b < u.bars.length; b++) {
        const bar = u.bars[b];
        const bx = u.x - bar.width / 2;
        const by = u.y + bar.yOffset;
        ctx.fillStyle = bar.bgColor || 'rgba(15, 23, 42, 0.85)';
        ctx.fillRect(bx, by, bar.width, bar.height);
        if (bar.ratio > 0) {
          ctx.fillStyle = bar.fillColor;
          ctx.fillRect(bx, by, bar.width * Math.min(1, bar.ratio), bar.height);
        }
      }
    }

    if (u.labels && u.labels.length > 0) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let l = 0; l < u.labels.length; l++) {
        const lbl = u.labels[l];
        ctx.font = `${lbl.bold === false ? '500' : '700'} ${lbl.fontSize}px monospace`;
        // Fast 1px dark drop-offset fillText (~4x faster than strokeText on Linux Cairo/Skia)
        ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
        ctx.fillText(lbl.text, u.x + 1, u.y + lbl.yOffset + 1);
        ctx.fillStyle = lbl.color;
        ctx.fillText(lbl.text, u.x, u.y + lbl.yOffset);
      }
      ctx.restore();
    }
  }
}

export function drawGhostSprite(
  ctx: CanvasRenderingContext2D,
  ghost: RenderGhostSprite,
  pixelScale: number
): void {
  const img = getUnitSpriteMip(ghost.unitType, ghost.size * pixelScale);
  if (img) {
    const half = ghost.size / 2;
    ctx.save();
    ctx.translate(ghost.x, ghost.y);
    ctx.rotate(getUnitRotationOffset(ghost.unitType));
    ctx.globalAlpha = ghost.alpha ?? 0.55;
    ctx.drawImage(img, -half, -half, ghost.size, ghost.size);
    ctx.restore();
  }

  ctx.save();
  ctx.strokeStyle = ghost.ringColor;
  ctx.globalAlpha = 0.9;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.arc(ghost.x, ghost.y, ghost.size * 0.65, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}
