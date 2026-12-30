// src/renderer/vfx/renderVfxCanvas2d.ts
// Zero-allocation Canvas2D additive draw pass for VfxPools (expanding rings, shield arcs, particles).
import type { WorldBounds } from '../viewportCamera';
import { getGlowSprite } from '../vfxSprites';
import type { VfxPools } from './vfxPools';
import {
  COLOR_LIST,
  CORE_HEX,
  MAX_PARTICLES,
  MAX_RINGS,
  MAX_SHIELD_ARCS,
  RING_RGB,
} from './vfxTypes';

export function renderVfxPoolsCanvas2D(
  ctx: CanvasRenderingContext2D,
  pools: VfxPools,
  bounds: WorldBounds
): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // 1. Expanding shockwave & shield ripple rings
  for (let i = 0; i < MAX_RINGS; i++) {
    if (pools.rActive[i] === 0) continue;
    const x = pools.rX[i];
    const y = pools.rY[i];
    const r = pools.rRadius[i];
    if (
      x + r < bounds.minX ||
      x - r > bounds.maxX ||
      y + r < bounds.minY ||
      y - r > bounds.maxY
    ) {
      continue;
    }

    const ratio = pools.rLife[i] / pools.rMaxLife[i];
    const rgb = RING_RGB[pools.rColor[i]];
    ctx.strokeStyle = `rgba(${rgb}, ${(ratio * ratio * 0.85).toFixed(3)})`;
    ctx.lineWidth = Math.max(1, pools.rWidth[i] * ratio);
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1, r), 0, Math.PI * 2);
    ctx.stroke();
  }

  // 1b. Directional segmented shield impact flash arcs
  for (let i = 0; i < MAX_SHIELD_ARCS; i++) {
    if (pools.sActive[i] === 0) continue;
    const x = pools.sX[i];
    const y = pools.sY[i];
    const r = pools.sRadius[i];
    if (x + r < bounds.minX || x - r > bounds.maxX || y + r < bounds.minY || y - r > bounds.maxY) {
      continue;
    }

    const ratio = pools.sLife[i] / pools.sMaxLife[i];
    const a0 = pools.sAngle[i] - pools.sSpread[i] * 0.5;
    const a1 = pools.sAngle[i] + pools.sSpread[i] * 0.5;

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
    if (pools.pActive[i] === 0) continue;
    const x = pools.pX[i];
    const y = pools.pY[i];
    const size = pools.pSize[i];
    if (
      x + size < bounds.minX ||
      x - size > bounds.maxX ||
      y + size < bounds.minY ||
      y - size > bounds.maxY
    ) {
      continue;
    }

    const ratio = pools.pLife[i] / pools.pMaxLife[i];
    const alpha = Math.min(1, ratio * 1.15);
    const colIdx = pools.pColor[i];
    const glow = getGlowSprite(COLOR_LIST[colIdx]);
    const drawSize = size * (0.45 + 0.55 * ratio);

    ctx.globalAlpha = alpha * 0.85;
    ctx.drawImage(glow, x - drawSize * 0.5, y - drawSize * 0.5, drawSize, drawSize);

    if (pools.pKind[i] === 1) {
      // Crisp directional spark streak
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = CORE_HEX[colIdx];
      ctx.lineWidth = Math.max(1.2, drawSize * 0.16);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - pools.pVx[i] * 0.045, y - pools.pVy[i] * 0.045);
      ctx.stroke();
    }
  }

  ctx.restore();
}
