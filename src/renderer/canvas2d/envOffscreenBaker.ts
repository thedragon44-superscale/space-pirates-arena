// src/renderer/canvas2d/envOffscreenBaker.ts
// Offscreen caching & baking for static Environment Object geometry (nebulas, gas giants,
// singularity rifts, comets, planets, asteroid clusters/belts) in local unrotated object space.
import {
  ENV_COMPONENT_KIND,
  ENV_OBJECT_TYPE,
  RenderableEnvObject,
  drawRockPolygon,
  hexToRgba,
  mixHexRgb,
} from '../../utils/envRenderer';

export const MAX_ENV_CACHE_CANVAS_DIM = 1536;

export interface CachedEnvSprite {
  canvas: HTMLCanvasElement;
  halfWorldSize: number;
  blueprintId: number;
  componentCount: number;
  boundingRadius: number;
  colorSig: string;
  bakeDpr: number;
  soft: boolean;
}

export function serializeColorMap(map: Record<number, string>): string {
  const keys = Object.keys(map).sort();
  let out = '';
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    out += `${k}:${map[Number(k)]}|`;
  }
  return out;
}

export function serializeEnvObjectColorSig(
  obj: RenderableEnvObject,
  baseColorSig: string
): string {
  let out = baseColorSig;
  for (let i = 0; i < obj.components.length; i++) {
    const c = obj.components[i];
    out += `#${c.kind}:${c.colorHex || ''}`;
  }
  return out;
}

export function computeEnvLocalExtent(obj: RenderableEnvObject): number {
  let maxExtent = Math.max(40, obj.boundingRadius || 40);
  for (let i = 0; i < obj.components.length; i++) {
    const c = obj.components[i];
    const d = Math.hypot(c.pos.x - obj.pos.x, c.pos.y - obj.pos.y) + c.radius;
    if (d > maxExtent) maxExtent = d;
  }
  // Margin for glow/stroke bleed on baked offscreen canvas
  return Math.ceil(maxExtent + 36);
}

/**
 * Bakes one EnvObject's static geometry ONCE in local unrotated object space onto an
 * offscreen canvas (all gradients, rock polygons, and node glows baked once — zero 60Hz shadowBlur).
 */
export function bakeEnvObjectOffscreen(
  obj: RenderableEnvObject,
  colorByResourceEnum: Record<number, string>,
  colorSig: string,
  soft: boolean,
  bakeDpr: number
): CachedEnvSprite {
  const halfWorldSize = computeEnvLocalExtent(obj);
  const fullWorldSize = halfWorldSize * 2;
  const pixelDim = Math.min(
    MAX_ENV_CACHE_CANVAS_DIM,
    Math.max(64, Math.ceil(fullWorldSize * bakeDpr))
  );
  const drawScale = pixelDim / fullWorldSize;

  const offscreen = document.createElement('canvas');
  offscreen.width = pixelDim;
  offscreen.height = pixelDim;
  const ctx = offscreen.getContext('2d');

  if (ctx) {
    ctx.save();
    ctx.translate(pixelDim / 2, pixelDim / 2);
    ctx.scale(drawScale, drawScale);

    const cosNeg = Math.cos(-obj.angle);
    const sinNeg = Math.sin(-obj.angle);
    const sorted = [...obj.components].sort((a, b) => b.radius - a.radius);

    for (let i = 0; i < sorted.length; i++) {
      const c = sorted[i];
      const wx = c.pos.x - obj.pos.x;
      const wy = c.pos.y - obj.pos.y;
      const lx = wx * cosNeg - wy * sinNeg;
      const ly = wx * sinNeg + wy * cosNeg;
      const resColor = colorByResourceEnum[c.resourceType] || c.colorHex || '#94a3b8';

      ctx.save();
      switch (c.kind) {
        case ENV_COMPONENT_KIND.NebulaBlob: {
          const base = c.colorHex || '#7c3aed';
          const ng = ctx.createRadialGradient(lx, ly, c.radius * 0.12, lx, ly, c.radius);
          ng.addColorStop(0, hexToRgba(base, 0.4, '#7c3aed'));
          ng.addColorStop(0.65, hexToRgba(base, 0.17, '#7c3aed'));
          ng.addColorStop(1, hexToRgba(base, 0, '#7c3aed'));
          ctx.fillStyle = ng;
          ctx.beginPath();
          ctx.arc(lx, ly, c.radius, 0, Math.PI * 2);
          ctx.fill();
          if (c.isNode) {
            ctx.shadowColor = resColor;
            ctx.shadowBlur = 16;
            ctx.fillStyle = resColor;
            ctx.beginPath();
            ctx.arc(lx, ly, Math.max(9, c.radius * 0.18), 0, Math.PI * 2);
            ctx.fill();
          }
          break;
        }

        case ENV_COMPONENT_KIND.GasOuter:
        case ENV_COMPONENT_KIND.GasDeep:
        case ENV_COMPONENT_KIND.GasCore: {
          const fallback =
            c.kind === ENV_COMPONENT_KIND.GasCore
              ? '#581c87'
              : c.kind === ENV_COMPONENT_KIND.GasDeep
              ? '#7e22ce'
              : '#c084fc';
          const col = c.colorHex || fallback;
          const g = ctx.createRadialGradient(lx, ly, c.innerRadius * 0.6, lx, ly, c.radius);
          if (c.kind === ENV_COMPONENT_KIND.GasCore) {
            g.addColorStop(0, mixHexRgb(col, fallback, [15, 23, 42], 0.45));
            g.addColorStop(1, hexToRgba(col, 0.87, fallback));
          } else if (c.kind === ENV_COMPONENT_KIND.GasDeep) {
            g.addColorStop(0, hexToRgba(col, 0.4, fallback));
            g.addColorStop(1, hexToRgba(col, 0.13, fallback));
          } else {
            g.addColorStop(0, hexToRgba(col, 0.17, fallback));
            g.addColorStop(1, hexToRgba(col, 0.03, fallback));
          }
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(lx, ly, c.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle =
            c.kind === ENV_COMPONENT_KIND.GasCore
              ? mixHexRgb(col, fallback, [255, 255, 255], 0.3)
              : hexToRgba(col, 0.6, fallback);
          ctx.lineWidth = c.kind === ENV_COMPONENT_KIND.GasCore ? 3 : 1.8;
          ctx.stroke();
          break;
        }

        case ENV_COMPONENT_KIND.RiftField: {
          const base = c.colorHex || '#38bdf8';
          const rg = ctx.createRadialGradient(lx, ly, c.innerRadius, lx, ly, c.radius);
          rg.addColorStop(0, hexToRgba(base, 0.34, '#38bdf8'));
          rg.addColorStop(0.6, hexToRgba(base, 0.16, '#38bdf8'));
          rg.addColorStop(1, hexToRgba(base, 0, '#38bdf8'));
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.arc(lx, ly, c.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = hexToRgba(base, 0.35, '#7dd3fc');
          ctx.lineWidth = 1.8;
          ctx.stroke();
          break;
        }

        case ENV_COMPONENT_KIND.RiftCore: {
          const base = c.colorHex || '#38bdf8';
          ctx.shadowColor = base;
          ctx.shadowBlur = 22;
          ctx.fillStyle = mixHexRgb(base, '#38bdf8', [2, 6, 23], 0.88);
          ctx.strokeStyle = base;
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(lx, ly, c.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          if (c.isNode) {
            ctx.shadowBlur = 0;
            ctx.fillStyle = resColor;
            ctx.beginPath();
            ctx.arc(lx, ly, c.radius * 0.42, 0, Math.PI * 2);
            ctx.fill();
          }
          break;
        }

        case ENV_COMPONENT_KIND.CometCore: {
          const base = c.colorHex || '#e0f2fe';
          ctx.shadowColor = base;
          ctx.shadowBlur = 24;
          ctx.fillStyle = mixHexRgb(base, '#e0f2fe', [255, 255, 255], 0.35);
          ctx.strokeStyle = base;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(lx, ly, c.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          break;
        }

        case ENV_COMPONENT_KIND.SolidCore: {
          const base = c.colorHex || '#475569';
          const pg = ctx.createRadialGradient(
            lx - c.radius * 0.3,
            ly - c.radius * 0.3,
            c.radius * 0.1,
            lx,
            ly,
            c.radius
          );
          pg.addColorStop(0, base);
          pg.addColorStop(1, mixHexRgb(base, '#475569', [15, 23, 42], 0.72));
          ctx.fillStyle = pg;
          ctx.beginPath();
          ctx.arc(lx, ly, c.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = mixHexRgb(base, '#475569', [226, 232, 240], 0.35);
          ctx.lineWidth = 2.6;
          ctx.stroke();
          break;
        }

        case ENV_COMPONENT_KIND.CaveMouth:
        case ENV_COMPONENT_KIND.CraterNode: {
          const base = c.colorHex || '#94a3b8';
          ctx.fillStyle = c.colorHex ? mixHexRgb(base, '#090d16', [9, 13, 22], 0.72) : '#090d16';
          ctx.strokeStyle = c.isNode ? resColor : base;
          ctx.lineWidth = c.isNode ? 2.8 : 2;
          if (c.isNode) {
            ctx.shadowColor = resColor;
            ctx.shadowBlur = 16;
          }
          ctx.beginPath();
          ctx.arc(lx, ly, c.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          if (c.isNode) {
            ctx.shadowBlur = 0;
            ctx.fillStyle = resColor;
            ctx.globalAlpha = 0.88;
            ctx.beginPath();
            ctx.arc(lx, ly, Math.max(5, c.radius * 0.42), 0, Math.PI * 2);
            ctx.fill();
          }
          break;
        }

        default: {
          const rockFallback =
            obj.objectType === ENV_OBJECT_TYPE.AsteroidBelt ? '#64748b' : '#475569';
          if (c.isNode) {
            ctx.shadowColor = resColor;
            ctx.shadowBlur = 18;
          }
          drawRockPolygon(ctx, lx, ly, c.radius, c.id);
          ctx.fillStyle = c.colorHex
            ? mixHexRgb(c.colorHex, rockFallback, [15, 23, 42], 0.48)
            : c.isNode || obj.objectType === ENV_OBJECT_TYPE.AsteroidBelt
            ? '#1e293b'
            : '#2d3748';
          ctx.fill();
          ctx.lineWidth = c.isNode ? 2.8 : 2;
          ctx.strokeStyle = c.isNode ? resColor : c.colorHex || rockFallback;
          ctx.stroke();

          if (c.isNode) {
            ctx.shadowBlur = 0;
            ctx.fillStyle = resColor;
            ctx.globalAlpha = 0.9;
            ctx.beginPath();
            ctx.arc(lx, ly, Math.max(7, c.radius * 0.36), 0, Math.PI * 2);
            ctx.fill();
          }
          break;
        }
      }
      ctx.restore();
    }

    ctx.restore();
  }

  return {
    canvas: offscreen,
    halfWorldSize,
    blueprintId: obj.blueprintId,
    componentCount: obj.components.length,
    boundingRadius: obj.boundingRadius,
    colorSig,
    bakeDpr,
    soft,
  };
}
