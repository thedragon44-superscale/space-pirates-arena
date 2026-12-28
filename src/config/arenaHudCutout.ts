// src/config/arenaHudCutout.ts
// Authoritative shared proportions for the center-bottom cockpit HUD cutout border.
// Must stay synchronized with ArenaHudCutoutWidthRatio / ArenaHudCutoutHeightRatio
// in backend/internal/game/spacePiratesArena/spa_world.go.

import { computeCameraTransform } from '../renderer/viewportCamera';

export const ARENA_HUD_CUTOUT_WIDTH_RATIO = 0.4;
export const ARENA_HUD_CUTOUT_HEIGHT_RATIO = 0.18;

/**
 * Canonical 1:1 design dimensions of the cockpit HUD console.
 * Matches 40% × 18% of a 3200×1800 arena fitted into 1920×1080 (scale = 0.6 -> 768×194.4 px).
 */
export const ARENA_HUD_DESIGN_WIDTH = 768;
export const ARENA_HUD_DESIGN_HEIGHT = 194;

export interface ArenaHudWorldRect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export interface ArenaHudScreenRect {
  left: number;
  top: number;
  width: number;
  height: number;
  scale: number;
}

export function getArenaHudWorldRect(
  arenaWidth: number,
  arenaHeight: number
): ArenaHudWorldRect {
  const safeW = arenaWidth > 0 ? arenaWidth : 3200;
  const safeH = arenaHeight > 0 ? arenaHeight : 1800;
  const width = safeW * ARENA_HUD_CUTOUT_WIDTH_RATIO;
  const height = safeH * ARENA_HUD_CUTOUT_HEIGHT_RATIO;
  const minX = (safeW - width) * 0.5;
  const minY = safeH - height;
  return {
    minX,
    minY,
    maxX: minX + width,
    maxY: safeH,
    width,
    height,
  };
}

/**
 * Maps the authoritative server-side center-bottom cockpit cutout rectangle into
 * logical pixel coordinates inside the ArenaViewport container.
 */
export function computeArenaHudScreenRect(
  arenaWidth: number,
  arenaHeight: number,
  viewWidth: number,
  viewHeight: number
): ArenaHudScreenRect | null {
  if (viewWidth <= 0 || viewHeight <= 0) return null;
  const safeArenaW = arenaWidth > 0 ? arenaWidth : 3200;
  const safeArenaH = arenaHeight > 0 ? arenaHeight : 1800;
  const worldRect = getArenaHudWorldRect(safeArenaW, safeArenaH);
  const { scale: worldScale, offsetX, offsetY } = computeCameraTransform(
    {
      mode: 'fit',
      arenaWidth: safeArenaW,
      arenaHeight: safeArenaH,
      padding: { top: 0, right: 0, bottom: 0, left: 0 },
    },
    viewWidth,
    viewHeight
  );

  const left = worldRect.minX * worldScale + offsetX;
  const top = worldRect.minY * worldScale + offsetY;
  const width = worldRect.width * worldScale;
  const height = worldRect.height * worldScale;
  if (width <= 0 || height <= 0) return null;

  const scale = Math.min(
    width / ARENA_HUD_DESIGN_WIDTH,
    height / ARENA_HUD_DESIGN_HEIGHT
  );

  return {
    left,
    top,
    width,
    height,
    scale: Math.max(0.25, scale),
  };
}
