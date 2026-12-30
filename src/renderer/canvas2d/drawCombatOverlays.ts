// src/renderer/canvas2d/drawCombatOverlays.ts
// Stateless 60Hz Canvas2D combat & tactical overlay draw helpers (projectiles, beams,
// radar blips, and floating combat/payout texts).
import { getGlowSprite, resolveGlowColor } from '../vfxSprites';
import type { WorldBounds } from '../viewportCamera';
import type {
  RenderBeam,
  RenderFloatingText,
  RenderProjectile,
  RenderRadarBlip,
} from '../viewportRenderer';

export function drawProjectiles(
  ctx: CanvasRenderingContext2D,
  projectiles: readonly RenderProjectile[],
  bounds: WorldBounds
): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';

  for (let i = 0; i < projectiles.length; i++) {
    const p = projectiles[i];
    if (
      p.x + 56 < bounds.minX ||
      p.x - 56 > bounds.maxX ||
      p.y + 56 < bounds.minY ||
      p.y - 56 > bounds.maxY
    ) {
      continue;
    }

    const glowColor = resolveGlowColor(p.color);
    const glowSprite = getGlowSprite(glowColor);
    const vx = p.vx ?? 0;
    const vy = p.vy ?? 0;
    const hasVel = Math.abs(vx) > 0.05 || Math.abs(vy) > 0.05;

    if (p.kind === 'dot') {
      const r = p.radius ?? 3;
      const halo = r * 5.2;
      ctx.globalAlpha = 0.82;
      ctx.drawImage(glowSprite, p.x - halo * 0.5, p.y - halo * 0.5, halo, halo);

      if (hasVel) {
        const tx = p.x - vx * 1.15;
        const ty = p.y - vy * 1.15;
        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = r * 1.45;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1.4, r * 0.65);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - vx * 0.65, p.y - vy * 0.65);
        ctx.stroke();
      } else {
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (p.kind === 'cryo') {
      ctx.globalAlpha = 0.9;
      ctx.drawImage(getGlowSprite('ice'), p.x - 18, p.y - 18, 36, 36);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'torpedo') {
      ctx.globalAlpha = 0.9;
      ctx.drawImage(glowSprite, p.x - 18, p.y - 18, 36, 36);
      if (hasVel) {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - vx * 1.3, p.y - vy * 1.3);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'railgun') {
      ctx.globalAlpha = 0.85;
      ctx.drawImage(glowSprite, p.x - 16, p.y - 16, 32, 32);
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - vx * 1.7, p.y - vy * 1.7);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - vx * 1.4, p.y - vy * 1.4);
      ctx.stroke();
    } else if (p.kind === 'ion') {
      ctx.globalAlpha = 0.9;
      ctx.drawImage(getGlowSprite('violet'), p.x - 16, p.y - 16, 32, 32);
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 6.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#f3e8ff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.4, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'rotary') {
      ctx.globalAlpha = 0.82;
      ctx.drawImage(glowSprite, p.x - 10, p.y - 10, 20, 20);
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - vx * 0.85, p.y - vy * 0.85);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - vx * 0.5, p.y - vy * 0.5);
      ctx.stroke();
    } else {
      ctx.globalAlpha = 0.85;
      ctx.drawImage(glowSprite, p.x - 13, p.y - 13, 26, 26);
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - vx * 1.15, p.y - vy * 1.15);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - vx * 0.75, p.y - vy * 0.75);
      ctx.stroke();
    }
  }

  ctx.restore();
}

export function drawBeams(
  ctx: CanvasRenderingContext2D,
  beams: readonly RenderBeam[],
  bounds: WorldBounds
): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';

  for (let i = 0; i < beams.length; i++) {
    const bm = beams[i];
    const pad = bm.width + 64;
    const minX = Math.min(bm.ox, bm.ex) - pad;
    const maxX = Math.max(bm.ox, bm.ex) + pad;
    const minY = Math.min(bm.oy, bm.ey) - pad;
    const maxY = Math.max(bm.oy, bm.ey) + pad;
    if (maxX < bounds.minX || minX > bounds.maxX || maxY < bounds.minY || minY > bounds.maxY) {
      continue;
    }

    const glow = getGlowSprite(resolveGlowColor(bm.color));
    const endHalo = Math.max(36, bm.width * 3.0);

    // Outer atmospheric bloom stroke
    ctx.globalAlpha = 0.34;
    ctx.strokeStyle = bm.color;
    ctx.lineWidth = bm.width * 2.1;
    ctx.beginPath();
    ctx.moveTo(bm.ox, bm.oy);
    ctx.lineTo(bm.ex, bm.ey);
    ctx.stroke();

    // Primary beam body
    ctx.globalAlpha = 0.88;
    ctx.strokeStyle = bm.color;
    ctx.lineWidth = bm.width;
    ctx.beginPath();
    ctx.moveTo(bm.ox, bm.oy);
    ctx.lineTo(bm.ex, bm.ey);
    ctx.stroke();

    // White-hot core
    ctx.globalAlpha = 0.96;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(2.2, bm.width * 0.36);
    ctx.beginPath();
    ctx.moveTo(bm.ox, bm.oy);
    ctx.lineTo(bm.ex, bm.ey);
    ctx.stroke();

    // Origin & impact flare sprites
    ctx.globalAlpha = 0.9;
    ctx.drawImage(glow, bm.ox - endHalo * 0.5, bm.oy - endHalo * 0.5, endHalo, endHalo);
    ctx.drawImage(glow, bm.ex - endHalo * 0.5, bm.ey - endHalo * 0.5, endHalo, endHalo);
  }

  ctx.restore();
}

export function drawRadarBlips(
  ctx: CanvasRenderingContext2D,
  blips: readonly RenderRadarBlip[],
  now: number,
  bounds: WorldBounds,
  cameraScale: number
): void {
  const zoomStrokeMult = 1 / Math.sqrt(Math.max(0.25, cameraScale));
  const pulseFrac = (now * 0.0012) % 1;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 12px monospace';

  for (let i = 0; i < blips.length; i++) {
    const b = blips[i];
    if (
      b.x + 48 < bounds.minX ||
      b.x - 48 > bounds.maxX ||
      b.y + 48 < bounds.minY ||
      b.y - 48 > bounds.maxY
    ) {
      continue;
    }
    const color = b.color || '#f59e0b';

    // Subtle expanding sonar ping ring
    ctx.strokeStyle = color;
    ctx.globalAlpha = (1 - pulseFrac) * 0.45;
    ctx.lineWidth = 1.6 * zoomStrokeMult;
    ctx.beginPath();
    ctx.arc(b.x, b.y, 16 + pulseFrac * 24, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = 1;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2 * zoomStrokeMult;
    ctx.fillRect(-14, -14, 28, 28);
    ctx.strokeRect(-14, -14, 28, 28);
    ctx.restore();

    ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
    ctx.fillText(b.label, b.x + 1, b.y + 1);
    ctx.fillStyle = '#fde68a';
    ctx.fillText(b.label, b.x, b.y);
  }

  ctx.restore();
}

export function drawFloatingTexts(
  ctx: CanvasRenderingContext2D,
  texts: readonly RenderFloatingText[]
): void {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < texts.length; i++) {
    const t = texts[i];
    ctx.globalAlpha = Math.max(0, Math.min(1, t.alpha));
    ctx.font = `900 ${t.fontSize}px monospace`;
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, t.x, t.y);
  }
  ctx.restore();
}
