// src/components/mapBuilder/blueprints/canvas/blueprintGeometry.ts
import type { EnvBlueprint, EnvComponentKind } from '../../../../services/envService';

export const SOLID_COLLIDER_KINDS = new Set<EnvComponentKind>([
  'solid_rock',
  'solid_core',
  'resource_node',
  'crater_node',
  'cave_mouth',
  'gas_core',
  'rift_core',
  'comet_core',
]);

export const SNAP_STEPS = [0, 10, 25] as const;

export const TIER_COLORS: Record<string, string> = {
  common: '#d97706',
  mid: '#a855f7',
  rare: '#38bdf8',
  any: '#facc15',
};

export const MAX_OFFSET = 2400;
export const MIN_ZOOM = 0.2;
export const MAX_ZOOM = 2.5;

export interface RayPoint {
  x: number;
  y: number;
}

export function drawPolygonRock(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  seed: number
) {
  const verts = 11;
  ctx.beginPath();
  for (let i = 0; i < verts; i++) {
    const a = (i / verts) * Math.PI * 2;
    const jitter = 0.87 + 0.13 * Math.sin(seed * 3.1 + i * 2.2) * Math.cos(seed * 1.7 - i * 1.1);
    const r = radius * jitter;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** Traces a live Test Shot ray against solid cover & Singularity Rift refraction fields. */
export function traceTestShot(
  start: RayPoint,
  target: RayPoint,
  bp: EnvBlueprint
): { points: RayPoint[]; outcome: 'clear' | 'blocked' | 'refracted' } {
  const dx = target.x - start.x;
  const dy = target.y - start.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) return { points: [start], outcome: 'clear' };

  let vx = (dx / dist) * 6;
  let vy = (dy / dist) * 6;
  let x = start.x;
  let y = start.y;
  let refractedFallback = false;
  const refractedRifts = new Set<number>();
  const riftFields = bp.components
    .map((c, idx) => ({ c, idx }))
    .filter(({ c }) => c.kind === 'rift_field');
  let outcome: 'clear' | 'blocked' | 'refracted' = 'clear';
  const points: RayPoint[] = [{ x, y }];

  for (let step = 0; step < 180; step++) {
    x += vx;
    y += vy;

    if (
      bp.physicsProfile.projectile_behavior === 'refract' &&
      bp.physicsProfile.refract_angle_rad !== 0
    ) {
      if (riftFields.length > 0) {
        for (const { c: rField, idx } of riftFields) {
          if (refractedRifts.has(idx)) continue;
          if (rField.radius > 0 && Math.hypot(x - rField.dx, y - rField.dy) <= rField.radius) {
            const cross = (x - rField.dx) * vy - (y - rField.dy) * vx;
            const sign = cross >= 0 ? 1 : -1;
            const ang = Math.atan2(vy, vx) + sign * bp.physicsProfile.refract_angle_rad;
            const spd = Math.hypot(vx, vy);
            vx = Math.cos(ang) * spd;
            vy = Math.sin(ang) * spd;
            refractedRifts.add(idx);
            outcome = 'refracted';
            points.push({ x, y });
          }
        }
      } else if (!refractedFallback) {
        const rRad = bp.physicsProfile.repulsion_radius;
        if (rRad > 0 && Math.hypot(x, y) <= rRad) {
          const cross = x * vy - y * vx;
          const sign = cross >= 0 ? 1 : -1;
          const ang = Math.atan2(vy, vx) + sign * bp.physicsProfile.refract_angle_rad;
          const spd = Math.hypot(vx, vy);
          vx = Math.cos(ang) * spd;
          vy = Math.sin(ang) * spd;
          refractedFallback = true;
          outcome = 'refracted';
          points.push({ x, y });
        }
      }
    }

    if (bp.physicsProfile.projectile_behavior === 'block') {
      let hit = false;
      for (const c of bp.components) {
        if (SOLID_COLLIDER_KINDS.has(c.kind)) {
          if (Math.hypot(x - c.dx, y - c.dy) <= c.radius) {
            hit = true;
            break;
          }
        }
      }
      if (hit) {
        points.push({ x, y });
        return { points, outcome: 'blocked' };
      }
    }

    if (step % 4 === 0) points.push({ x, y });
  }
  points.push({ x, y });
  return { points, outcome };
}

export function screenToLocal(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  canvasSize: { width: number; height: number },
  pan: { x: number; y: number },
  zoom: number
): RayPoint {
  return {
    x: (clientX - rect.left - (canvasSize.width / 2 + pan.x)) / zoom,
    y: (clientY - rect.top - (canvasSize.height / 2 + pan.y)) / zoom,
  };
}

/** Hit-test smallest/topmost component first using screen-space tolerance. */
export function hitTestComponent(
  lx: number,
  ly: number,
  blueprint: EnvBlueprint | null,
  zoom: number
): number | null {
  if (!blueprint) return null;
  const hitPad = Math.max(4, 14 / zoom);
  let bestIdx: number | null = null;
  let bestRad = Infinity;
  blueprint.components.forEach((c, idx) => {
    const d = Math.hypot(lx - c.dx, ly - c.dy);
    if (d <= c.radius + hitPad && c.radius <= bestRad) {
      bestRad = c.radius;
      bestIdx = idx;
    }
  });
  return bestIdx;
}

export function hitTestResizeHandle(
  lx: number,
  ly: number,
  blueprint: EnvBlueprint | null,
  selectedIndex: number | null,
  zoom: number
): boolean {
  if (!blueprint || selectedIndex === null) return false;
  const sel = blueprint.components[selectedIndex];
  if (!sel) return false;
  const hx = sel.dx + sel.radius;
  const hy = sel.dy;
  const tol = Math.max(8, 12 / zoom);
  return Math.hypot(lx - hx, ly - hy) <= tol;
}
