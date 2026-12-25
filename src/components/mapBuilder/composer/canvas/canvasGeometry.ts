// src/components/mapBuilder/composer/canvas/canvasGeometry.ts
import type { EnvBlueprint } from '../../../../services/envService';
import type { EditorPlacement } from '../composerTypes';

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 6.0;
export const SNAP_STEPS = [0, 50, 100] as const;

export interface CanvasTransform {
  scale: number;
  fitScale: number;
  safeW: number;
  safeH: number;
  ox: number;
  oy: number;
}

export function resolvePlacementPositions(
  placements: EditorPlacement[],
  tick: number,
  previewMotion: boolean,
  arenaW: number,
  arenaH: number
): Map<string, { x: number; y: number }> {
  const posByKey = new Map<string, { x: number; y: number }>();
  for (const p of placements) {
    if (!p.parentKey) {
      let x = p.posX + p.velX * tick;
      let y = p.posY + p.velY * tick;
      if (previewMotion) {
        x = ((x % arenaW) + arenaW) % arenaW;
        y = ((y % arenaH) + arenaH) % arenaH;
      }
      posByKey.set(p.localKey, { x, y });
    }
  }
  for (const p of placements) {
    if (p.parentKey) {
      const parentPos = posByKey.get(p.parentKey);
      if (parentPos && p.orbitRadius > 0) {
        const ang = p.angle + tick * (p.orbitSpeed ?? 0.005);
        posByKey.set(p.localKey, {
          x: parentPos.x + Math.cos(ang) * p.orbitRadius,
          y: parentPos.y + Math.sin(ang) * p.orbitRadius,
        });
      } else {
        posByKey.set(p.localKey, { x: p.posX, y: p.posY });
      }
    }
  }
  return posByKey;
}

export function computeCanvasTransform(
  canvasSize: { width: number; height: number },
  arenaW: number,
  arenaH: number,
  zoom: number,
  pan: { x: number; y: number }
): CanvasTransform {
  const pad = 32;
  const safeW = Math.max(400, arenaW);
  const safeH = Math.max(400, arenaH);
  const fitScale = Math.max(
    0.01,
    Math.min(
      Math.max(1, canvasSize.width - pad * 2) / safeW,
      Math.max(1, canvasSize.height - pad * 2) / safeH
    )
  );
  const scale = fitScale * zoom;
  const ox = (canvasSize.width - safeW * scale) / 2 + pan.x;
  const oy = (canvasSize.height - safeH * scale) / 2 + pan.y;
  return { scale, fitScale, safeW, safeH, ox, oy };
}

export function getPlacementBaseRadius(
  bp: EnvBlueprint | undefined,
  baseUnitRadiusPx: number
): number {
  return bp?.objectType === 'command_base' ? baseUnitRadiusPx : bp?.boundingRadius || 80;
}

export function getPlacementRadius(
  p: EditorPlacement,
  bp: EnvBlueprint | undefined,
  baseUnitRadiusPx: number
): number {
  return getPlacementBaseRadius(bp, baseUnitRadiusPx) * (p.scale || 1);
}

export function hitTestScaleHandle(params: {
  wx: number;
  wy: number;
  selectedIdx: number | null;
  placements: EditorPlacement[];
  arenaW: number;
  arenaH: number;
  bpById: Map<number, EnvBlueprint>;
  baseUnitRadiusPx: number;
  scale: number;
}): boolean {
  const {
    wx,
    wy,
    selectedIdx,
    placements,
    arenaW,
    arenaH,
    bpById,
    baseUnitRadiusPx,
    scale,
  } = params;
  if (selectedIdx === null) return false;
  const sel = placements[selectedIdx];
  if (!sel) return false;
  const posByKey = resolvePlacementPositions(placements, 0, false, arenaW, arenaH);
  const pos = posByKey.get(sel.localKey) || { x: sel.posX, y: sel.posY };
  const br = getPlacementRadius(sel, bpById.get(sel.blueprintId), baseUnitRadiusPx);
  const hx = pos.x + br;
  const hy = pos.y;
  const tol = Math.max(12, 14 / Math.max(0.001, scale));
  return Math.hypot(wx - hx, wy - hy) <= tol;
}

export function hitTestPlacement(params: {
  wx: number;
  wy: number;
  placements: EditorPlacement[];
  arenaW: number;
  arenaH: number;
  bpById: Map<number, EnvBlueprint>;
  baseUnitRadiusPx: number;
  scale: number;
}): number | null {
  const { wx, wy, placements, arenaW, arenaH, bpById, baseUnitRadiusPx, scale } = params;
  const minScreenHitWorld = 16 / Math.max(0.001, scale);
  const posByKey = resolvePlacementPositions(placements, 0, false, arenaW, arenaH);
  for (let i = placements.length - 1; i >= 0; i--) {
    const p = placements[i];
    const bp = bpById.get(p.blueprintId);
    const pos = posByKey.get(p.localKey) || { x: p.posX, y: p.posY };
    const r = Math.max(minScreenHitWorld, getPlacementRadius(p, bp, baseUnitRadiusPx) * 0.85);
    if (Math.hypot(wx - pos.x, wy - pos.y) <= r) return i;
  }
  return null;
}
