// src/renderer/canvas2d/drawBackdropAndWorld.ts
// Stateless 60Hz Canvas2D world-layer draw helpers (backdrop, beacons, cached EnvObjects,
// dynamic env effects, legacy rocks, cryo clouds, resource nodes, wrecks, vortex mines, wormholes).
import {
  ENV_COMPONENT_KIND,
  ENV_OBJECT_TYPE,
  RenderableEnvObject,
  drawRockPolygon,
  hexToRgba,
} from '../../utils/envRenderer';
import { GlowColor, getGlowSprite } from '../vfxSprites';
import type { WorldBounds } from '../viewportCamera';
import type {
  RenderBackdrop,
  RenderBeacon,
  RenderCryoCloud,
  RenderLegacyRock,
  RenderResourceNode,
  RenderVortexMine,
  RenderWormhole,
  RenderWreckField,
} from '../viewportRenderer';
import type { CachedEnvSprite } from './envOffscreenBaker';

export interface CachedArenaBackdrop {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  fillColor: string;
}

export function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  backdrop: RenderBackdrop,
  worldW: number,
  worldH: number,
  bounds: WorldBounds,
  cache: CachedArenaBackdrop | null
): CachedArenaBackdrop | null {
  if (backdrop.kind === 'grid') {
    const spacing = Math.max(50, backdrop.spacing);
    const minX = backdrop.infiniteGrid ? bounds.minX : Math.max(0, bounds.minX);
    const maxX = backdrop.infiniteGrid ? bounds.maxX : Math.min(worldW, bounds.maxX);
    const minY = backdrop.infiniteGrid ? bounds.minY : Math.max(0, bounds.minY);
    const maxY = backdrop.infiniteGrid ? bounds.maxY : Math.min(worldH, bounds.maxY);
    const startX = Math.floor(minX / spacing) * spacing;
    const endX = Math.ceil(maxX / spacing) * spacing;
    const startY = Math.floor(minY / spacing) * spacing;
    const endY = Math.ceil(maxY / spacing) * spacing;

    ctx.strokeStyle = backdrop.lineColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = startX; gx <= endX; gx += spacing) {
      ctx.moveTo(gx, minY);
      ctx.lineTo(gx, maxY);
    }
    for (let gy = startY; gy <= endY; gy += spacing) {
      ctx.moveTo(minX, gy);
      ctx.lineTo(maxX, gy);
    }
    ctx.stroke();

    if (backdrop.borderColor && (backdrop.borderWidth ?? 4) > 0) {
      ctx.strokeStyle = backdrop.borderColor;
      ctx.lineWidth = backdrop.borderWidth ?? 4;
      ctx.strokeRect(0, 0, worldW, worldH);
    }
    return cache;
  }

  // Cached offscreen arena backdrop (Space Pirates)
  const w = Math.max(1, Math.round(worldW));
  const h = Math.max(1, Math.round(worldH));
  let nextCache = cache;
  if (
    !nextCache ||
    nextCache.width !== w ||
    nextCache.height !== h ||
    nextCache.fillColor !== backdrop.fillColor
  ) {
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const bctx = off.getContext('2d');
    if (bctx) {
      bctx.fillStyle = backdrop.fillColor;
      bctx.fillRect(0, 0, w, h);

      if (backdrop.glowColor) {
        const grad = bctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * 0.44);
        grad.addColorStop(0, backdrop.glowColor);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        bctx.fillStyle = grad;
        bctx.fillRect(0, 0, w, h);
      }

      const step = Math.max(50, backdrop.gridSpacing);
      bctx.strokeStyle = backdrop.gridColor;
      bctx.lineWidth = 1.5;
      bctx.beginPath();
      for (let gx = step; gx < w; gx += step) {
        bctx.moveTo(gx, 0);
        bctx.lineTo(gx, h);
      }
      for (let gy = step; gy < h; gy += step) {
        bctx.moveTo(0, gy);
        bctx.lineTo(w, gy);
      }
      bctx.stroke();

      if (backdrop.stars) {
        for (let i = 0; i < backdrop.stars.length; i++) {
          const s = backdrop.stars[i];
          bctx.fillStyle = `rgba(226, 232, 240, ${s.alpha})`;
          bctx.beginPath();
          bctx.arc(s.x * w, s.y * h, s.r * 1.5, 0, Math.PI * 2);
          bctx.fill();
        }
      }

      bctx.strokeStyle = backdrop.borderColor;
      bctx.lineWidth = 3;
      bctx.strokeRect(1.5, 1.5, w - 3, h - 3);
    }

    nextCache = {
      canvas: off,
      width: w,
      height: h,
      fillColor: backdrop.fillColor,
    };
  }

  ctx.drawImage(nextCache.canvas, 0, 0);
  return nextCache;
}

export function drawBeacons(
  ctx: CanvasRenderingContext2D,
  beacons: readonly RenderBeacon[]
): void {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 18px monospace';

  for (let i = 0; i < beacons.length; i++) {
    const b = beacons[i];
    if (b.occupied) {
      ctx.save();
      ctx.globalAlpha = 0.1;
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha = b.occupied ? 0.9 : 0.35;
    ctx.strokeStyle = b.occupied ? b.color : '#64748b';
    ctx.lineWidth = b.occupied ? 3 : 1.5;
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = b.occupied ? b.color : '#64748b';
    ctx.fillText(b.label, b.x, b.y + b.radius + 24);
  }

  ctx.restore();
}

export function drawCachedEnvPass(
  ctx: CanvasRenderingContext2D,
  envObjects: readonly RenderableEnvObject[],
  envCache: ReadonlyMap<number, CachedEnvSprite>,
  softPass: boolean,
  bounds: WorldBounds
): void {
  for (let i = 0; i < envObjects.length; i++) {
    const obj = envObjects[i];
    const cached = envCache.get(obj.id);
    if (!cached || cached.soft !== softPass) continue;

    const r = cached.halfWorldSize;
    if (
      obj.pos.x + r < bounds.minX ||
      obj.pos.x - r > bounds.maxX ||
      obj.pos.y + r < bounds.minY ||
      obj.pos.y - r > bounds.maxY
    ) {
      continue;
    }

    ctx.save();
    ctx.translate(obj.pos.x, obj.pos.y);
    if (obj.angle !== 0) ctx.rotate(obj.angle);
    ctx.drawImage(cached.canvas, -r, -r, r * 2, r * 2);
    ctx.restore();
  }
}

export function drawEnvDynamicEffects(
  ctx: CanvasRenderingContext2D,
  envObjects: readonly RenderableEnvObject[],
  envParentById: ReadonlyMap<number, RenderableEnvObject>,
  now: number,
  worldW: number,
  worldH: number
): void {
  for (let i = 0; i < envObjects.length; i++) {
    const obj = envObjects[i];

    // Orbiting moon dashed trajectory ring
    if (obj.parentObjectId > 0 && obj.orbitRadius > 0) {
      const parent = envParentById.get(obj.parentObjectId);
      if (parent) {
        ctx.save();
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.24)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([10, 8]);
        ctx.beginPath();
        ctx.arc(parent.pos.x, parent.pos.y, obj.orbitRadius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Singularity Rift animated ripple rings
    if (obj.objectType === ENV_OBJECT_TYPE.SingularityRift) {
      for (let j = 0; j < obj.components.length; j++) {
        const c = obj.components[j];
        if (c.kind !== ENV_COMPONENT_KIND.RiftField) continue;
        for (let rIdx = 0; rIdx < 2; rIdx++) {
          const frac = (now * 0.0005 + rIdx * 0.5) % 1;
          const ringR = c.innerRadius + (c.radius - c.innerRadius) * frac;
          ctx.strokeStyle = hexToRgba(c.colorHex, 0.45 * (1 - frac), '#7dd3fc');
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(c.pos.x, c.pos.y, ringR, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }

    // Comet full-arena warning trajectory + ice tail
    if (obj.objectType === ENV_OBJECT_TYPE.Comet) {
      const spd = Math.hypot(obj.vel.x, obj.vel.y);
      if (spd > 0.2) {
        const nx = obj.vel.x / spd;
        const ny = obj.vel.y / spd;
        const maxSpan = Math.hypot(worldW, worldH);

        ctx.save();
        ctx.strokeStyle = 'rgba(248, 113, 113, 0.55)';
        ctx.lineWidth = 3;
        ctx.setLineDash([18, 14]);
        ctx.beginPath();
        ctx.moveTo(obj.pos.x, obj.pos.y);
        ctx.lineTo(obj.pos.x + nx * maxSpan, obj.pos.y + ny * maxSpan);
        ctx.stroke();
        ctx.setLineDash([]);

        const tailGrad = ctx.createLinearGradient(
          obj.pos.x,
          obj.pos.y,
          obj.pos.x - nx * 190,
          obj.pos.y - ny * 190
        );
        tailGrad.addColorStop(0, 'rgba(186, 230, 253, 0.85)');
        tailGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.35)');
        tailGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.strokeStyle = tailGrad;
        ctx.lineWidth = 22;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(obj.pos.x, obj.pos.y);
        ctx.lineTo(obj.pos.x - nx * 190, obj.pos.y - ny * 190);
        ctx.stroke();
        ctx.restore();
      }
    }
  }
}

export function drawLegacyRocks(
  ctx: CanvasRenderingContext2D,
  rocks: readonly RenderLegacyRock[],
  bounds: WorldBounds
): void {
  for (let i = 0; i < rocks.length; i++) {
    const rock = rocks[i];
    if (
      rock.x + rock.radius < bounds.minX ||
      rock.x - rock.radius > bounds.maxX ||
      rock.y + rock.radius < bounds.minY ||
      rock.y - rock.radius > bounds.maxY
    ) {
      continue;
    }
    drawRockPolygon(ctx, rock.x, rock.y, rock.radius, rock.id);
    ctx.fillStyle = rock.isNode ? '#1e293b' : '#2d3748';
    ctx.fill();
    ctx.strokeStyle = rock.isNode ? rock.color : '#475569';
    ctx.lineWidth = rock.isNode ? 2.8 : 2;
    ctx.stroke();
  }
}

export function drawCryoClouds(
  ctx: CanvasRenderingContext2D,
  clouds: readonly RenderCryoCloud[],
  now: number,
  bounds: WorldBounds
): void {
  for (let i = 0; i < clouds.length; i++) {
    const cl = clouds[i];
    const pulse = 0.94 + 0.06 * Math.sin(now * 0.008 + cl.id);
    const rad = cl.radius * pulse;
    if (
      cl.x + rad < bounds.minX ||
      cl.x - rad > bounds.maxX ||
      cl.y + rad < bounds.minY ||
      cl.y - rad > bounds.maxY
    ) {
      continue;
    }

    ctx.save();
    const tint = cl.color || '#38bdf8';
    ctx.fillStyle = tint;
    ctx.globalAlpha = 0.16 * cl.ratio;
    ctx.beginPath();
    ctx.arc(cl.x, cl.y, rad, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.2 * cl.ratio;
    ctx.beginPath();
    ctx.arc(cl.x, cl.y, rad * 0.55, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = cl.accentColor || tint;
    ctx.globalAlpha = 0.58 * cl.ratio;
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.arc(cl.x, cl.y, rad, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

export function drawResourceNodes(
  ctx: CanvasRenderingContext2D,
  nodes: readonly RenderResourceNode[],
  bounds: WorldBounds,
  cameraScale: number
): void {
  const zoomStrokeMult = 1 / Math.sqrt(Math.max(0.25, cameraScale));
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 13px monospace';

  for (let i = 0; i < nodes.length; i++) {
    const rn = nodes[i];
    if (
      rn.x + rn.radius + 32 < bounds.minX ||
      rn.x - rn.radius - 32 > bounds.maxX ||
      rn.y + rn.radius + 32 < bounds.minY ||
      rn.y - rn.radius - 32 > bounds.maxY
    ) {
      continue;
    }

    ctx.beginPath();
    ctx.arc(rn.x, rn.y, rn.radius, 0, Math.PI * 2);
    ctx.fillStyle = rn.depleted ? 'rgba(71, 85, 105, 0.14)' : hexToRgba(rn.color, 0.125, '#38bdf8');
    ctx.fill();
    ctx.strokeStyle = rn.depleted ? 'rgba(100, 116, 139, 0.55)' : rn.color;
    ctx.lineWidth = 2 * zoomStrokeMult;
    ctx.stroke();

    ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
    ctx.fillText(rn.label, rn.x + 1, rn.y + 1);
    ctx.fillStyle = rn.depleted ? '#64748b' : rn.color;
    ctx.fillText(rn.label, rn.x, rn.y);
  }

  ctx.restore();
}

export function drawWrecks(
  ctx: CanvasRenderingContext2D,
  wrecks: readonly RenderWreckField[],
  now: number,
  bounds: WorldBounds,
  cameraScale: number
): void {
  const zoomStrokeMult = 1 / Math.sqrt(Math.max(0.25, cameraScale));
  const pulse = 0.78 + 0.22 * Math.sin(now * 0.007);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 10px monospace';

  for (let i = 0; i < wrecks.length; i++) {
    const wf = wrecks[i];
    if (
      wf.x + 32 < bounds.minX ||
      wf.x - 32 > bounds.maxX ||
      wf.y + 32 < bounds.minY ||
      wf.y - 32 > bounds.maxY
    ) {
      continue;
    }

    ctx.save();
    ctx.translate(wf.x, wf.y);
    ctx.fillStyle = wf.hasAmmo
      ? `rgba(250, 204, 21, ${(0.22 * pulse).toFixed(3)})`
      : 'rgba(100, 116, 139, 0.2)';
    ctx.strokeStyle = wf.hasAmmo ? '#facc15' : '#64748b';
    ctx.lineWidth = 1.8 * zoomStrokeMult;
    ctx.fillRect(-13, -13, 26, 26);
    ctx.strokeRect(-13, -13, 26, 26);

    ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
    ctx.fillText(wf.label, 1, 1);
    ctx.fillStyle = wf.hasAmmo ? '#fde047' : '#94a3b8';
    ctx.fillText(wf.label, 0, 0);
    ctx.restore();
  }

  ctx.restore();
}

export function drawVortexMines(
  ctx: CanvasRenderingContext2D,
  mines: readonly RenderVortexMine[],
  now: number,
  bounds: WorldBounds,
  cameraScale: number
): void {
  const zoomStrokeMult = 1 / Math.sqrt(Math.max(0.25, cameraScale));
  const glow = getGlowSprite('violet');

  for (let i = 0; i < mines.length; i++) {
    const vm = mines[i];
    const rad = vm.triggered ? vm.radius : 18;
    if (
      vm.x + rad + 24 < bounds.minX ||
      vm.x - rad - 24 > bounds.maxX ||
      vm.y + rad + 24 < bounds.minY ||
      vm.y - rad - 24 > bounds.maxY
    ) {
      continue;
    }

    const color = vm.color || '#c084fc';
    ctx.save();
    if (vm.triggered) {
      const pulse = 0.92 + 0.08 * Math.sin(now * 0.012 + i);
      const r = rad * pulse;
      ctx.fillStyle = 'rgba(168, 85, 247, 0.16)';
      ctx.beginPath();
      ctx.arc(vm.x, vm.y, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2 * zoomStrokeMult;
      ctx.setLineDash([10 * zoomStrokeMult, 8 * zoomStrokeMult]);
      ctx.beginPath();
      ctx.arc(vm.x, vm.y, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalCompositeOperation = 'lighter';
      const gSize = r * 0.9;
      ctx.drawImage(glow, vm.x - gSize * 0.5, vm.y - gSize * 0.5, gSize, gSize);
    } else {
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(glow, vm.x - 22, vm.y - 22, 44, 44);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = 'rgba(192, 132, 252, 0.48)';
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.8 * zoomStrokeMult;
      ctx.beginPath();
      ctx.arc(vm.x, vm.y, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function drawWormholes(
  ctx: CanvasRenderingContext2D,
  wormholes: readonly RenderWormhole[],
  now: number,
  bounds: WorldBounds,
  cameraScale: number
): void {
  const zoomStrokeMult = 1 / Math.sqrt(Math.max(0.25, cameraScale));
  for (let i = 0; i < wormholes.length; i++) {
    const wh = wormholes[i];
    const pad = wh.radius + 40;
    const minX = Math.min(wh.ox, wh.ex) - pad;
    const maxX = Math.max(wh.ox, wh.ex) + pad;
    const minY = Math.min(wh.oy, wh.ey) - pad;
    const maxY = Math.max(wh.oy, wh.ey) + pad;
    if (maxX < bounds.minX || minX > bounds.maxX || maxY < bounds.minY || minY > bounds.maxY) {
      continue;
    }

    const glowColor: GlowColor = wh.isTow ? 'amber' : 'cyan';
    const glow = getGlowSprite(glowColor);
    const portalR = Math.max(18, wh.radius * 0.48);
    const spin = now * 0.0025;

    ctx.save();
    ctx.strokeStyle = wh.isTow ? 'rgba(251, 191, 36, 0.5)' : 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 2.8 * zoomStrokeMult;
    ctx.setLineDash([14 * zoomStrokeMult, 10 * zoomStrokeMult]);
    ctx.beginPath();
    ctx.moveTo(wh.ox, wh.oy);
    ctx.lineTo(wh.ex, wh.ey);
    ctx.stroke();
    ctx.setLineDash([]);

    for (const [px, py] of [
      [wh.ox, wh.oy],
      [wh.ex, wh.ey],
    ]) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const gSize = portalR * 2.8;
      ctx.drawImage(glow, px - gSize * 0.5, py - gSize * 0.5, gSize, gSize);
      ctx.restore();

      ctx.fillStyle = '#020617';
      ctx.strokeStyle = wh.color;
      ctx.lineWidth = 3 * zoomStrokeMult;
      ctx.beginPath();
      ctx.arc(px, py, portalR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1.6 * zoomStrokeMult;
      ctx.beginPath();
      ctx.arc(px, py, portalR * 0.65, spin, spin + Math.PI * 1.25);
      ctx.stroke();
    }
    ctx.restore();
  }
}
