// src/components/mapBuilder/composer/canvas/renderComposerCanvas.ts
import { ARENA_SEAT_COLORS, getDefaultCornerAnchors } from '../../../../config/arenaSeats';
import { drawCommandBasePreset } from '../../../../renderer/commandBasePresets';
import type { EnvBlueprint } from '../../../../services/envService';
import type { MapType } from '../../../../services/mapService';
import type { SPAResource } from '../../../../services/spaService';
import {
  type RenderableEnvObject,
  blueprintToRenderableEnvObject,
  buildResourceColorMap,
  drawEnvLayer,
} from '../../../../utils/envRenderer';
import type { CanvasToolMode } from '../../shared/editorHotkeys';
import type { EditorPlacement } from '../composerTypes';
import {
  type CanvasTransform,
  getPlacementBaseRadius,
  getPlacementRadius,
  resolvePlacementPositions,
} from './canvasGeometry';

export interface RenderComposerCanvasParams {
  now: number;
  tick: number;
  canvasSize: { width: number; height: number };
  hasActiveMap: boolean;
  mapType: MapType;
  arenaW: number;
  arenaH: number;
  baseUnitRadiusPx: number;
  baseOffloadRadiusPx: number;
  placements: EditorPlacement[];
  bpById: Map<number, EnvBlueprint>;
  resources?: Record<string, SPAResource>;
  selectedIdx: number | null;
  hoveredIdx: number | null;
  hoveredScaleHandle: boolean;
  toolMode: CanvasToolMode;
  brushBlueprintId: number | null;
  cursorWorld: { x: number; y: number } | null;
  previewMotion: boolean;
  transform: CanvasTransform;
}

export function renderComposerCanvas(
  ctx: CanvasRenderingContext2D,
  params: RenderComposerCanvasParams
): void {
  const {
    now,
    tick,
    canvasSize,
    hasActiveMap,
    mapType,
    arenaW,
    arenaH,
    baseUnitRadiusPx,
    baseOffloadRadiusPx,
    placements,
    bpById,
    resources,
    selectedIdx,
    hoveredIdx,
    hoveredScaleHandle,
    toolMode,
    brushBlueprintId,
    cursorWorld,
    previewMotion,
    transform,
  } = params;

  const canvas = ctx.canvas;
  const dpr = window.devicePixelRatio || 1;
  const targetW = Math.round(canvasSize.width * dpr);
  const targetH = Math.round(canvasSize.height * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#03060c';
  ctx.fillRect(0, 0, canvasSize.width, canvasSize.height);

  if (hasActiveMap) {
    const { scale, ox, oy } = transform;

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    ctx.fillStyle = '#070d1a';
    ctx.fillRect(0, 0, arenaW, arenaH);

    // Arena Grid
    const step = arenaW > 5000 ? 1000 : 200;
    ctx.strokeStyle = 'rgba(56,189,248,0.08)';
    ctx.lineWidth = 1 / scale;
    for (let gx = step; gx < arenaW; gx += step) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, arenaH);
      ctx.stroke();
    }
    for (let gy = step; gy < arenaH; gy += step) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(arenaW, gy);
      ctx.stroke();
    }

    // Center Crosshair
    ctx.strokeStyle = 'rgba(56,189,248,0.18)';
    ctx.beginPath();
    ctx.moveTo(arenaW / 2, 0);
    ctx.lineTo(arenaW / 2, arenaH);
    ctx.moveTo(0, arenaH / 2);
    ctx.lineTo(arenaW, arenaH / 2);
    ctx.stroke();

    // Arena Boundary
    ctx.strokeStyle =
      mapType === 'arena' ? 'rgba(251,191,36,0.55)' : 'rgba(56,189,248,0.48)';
    ctx.lineWidth = 2 / scale;
    ctx.strokeRect(0, 0, arenaW, arenaH);

    const hasPlacedCommandBases = placements.some(
      (p) => bpById.get(p.blueprintId)?.objectType === 'command_base'
    );

    // Fallback 4-Corner Anchor Guides ONLY when no Command Bases are placed yet
    if (mapType === 'arena' && !hasPlacedCommandBases) {
      const inset = Math.min(175, arenaW * 0.14, arenaH * 0.18);
      const safeR = baseOffloadRadiusPx;
      const cornerGuides = getDefaultCornerAnchors(arenaW, arenaH, inset);
      for (let gIdx = 0; gIdx < cornerGuides.length; gIdx++) {
        const g = cornerGuides[gIdx];
        ctx.save();
        ctx.fillStyle = `${g.seat.color}0d`;
        ctx.strokeStyle = `${g.seat.color}44`;
        ctx.lineWidth = 1.5 / scale;
        ctx.setLineDash([6 / scale, 5 / scale]);
        ctx.beginPath();
        ctx.arc(g.x, g.y, safeR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = `${g.seat.color}aa`;
        ctx.font = `700 ${11 / scale}px ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.fillText(`DEFAULT S${gIdx + 1}`, g.x, g.y + 4 / scale);
        ctx.restore();
      }
    }

    // Resolve preview world coordinates (including parent-child orbital moons)
    const keyToId = new Map<string, number>();
    placements.forEach((p, idx) => keyToId.set(p.localKey, idx + 1));

    const posByKey = resolvePlacementPositions(placements, tick, previewMotion, arenaW, arenaH);

    // Build shared RenderableEnvObjects (skip command_base — drawn with procedural base presets)
    const colorByResourceEnum = buildResourceColorMap(resources);
    const renderables: RenderableEnvObject[] = [];
    placements.forEach((p, idx) => {
      const bp = bpById.get(p.blueprintId);
      if (!bp || bp.objectType === 'command_base') return;
      const pos = posByKey.get(p.localKey) || { x: p.posX, y: p.posY };
      const spin = previewMotion ? bp.motionProfile.spin_rate * tick : 0;
      const parentObjId = p.parentKey ? keyToId.get(p.parentKey) ?? 0 : 0;
      renderables.push(
        blueprintToRenderableEnvObject({
          id: idx + 1,
          blueprint: bp,
          posX: pos.x,
          posY: pos.y,
          scale: p.scale,
          angle: p.angle + spin,
          velX: p.velX,
          velY: p.velY,
          parentObjectId: parentObjId,
          orbitRadius: p.orbitRadius,
          resources,
        })
      );
    });

    // Draw identical soft + solid celestial layers via shared envRenderer.ts
    drawEnvLayer(ctx, renderables, 'soft', now, arenaW, arenaH, colorByResourceEnum);
    drawEnvLayer(ctx, renderables, 'solid', now, arenaW, arenaH, colorByResourceEnum);

    // Draw placed Command Base aesthetic presets + seat-colored offload safe-zone rings
    placements.forEach((p) => {
      const bp = bpById.get(p.blueprintId);
      if (!bp || bp.objectType !== 'command_base') return;
      const pos = posByKey.get(p.localKey) || { x: p.posX, y: p.posY };
      const seatIdx = p.seatIndex ?? 0;
      const seatColor = ARENA_SEAT_COLORS[seatIdx] ?? '#22d3ee';
      const placementScale = p.scale || 1;
      const baseDrawR = baseUnitRadiusPx * placementScale;
      const offloadR = baseOffloadRadiusPx * placementScale;
      const spin = previewMotion ? bp.motionProfile.spin_rate * tick : 0;

      ctx.save();
      ctx.fillStyle = `${seatColor}10`;
      ctx.strokeStyle = `${seatColor}66`;
      ctx.lineWidth = 1.5 / scale;
      ctx.setLineDash([6 / scale, 5 / scale]);
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, offloadR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      drawCommandBasePreset(
        ctx,
        bp.visualPreset || 'dread_sphere',
        pos.x,
        pos.y,
        baseDrawR,
        seatColor,
        now,
        1,
        p.angle + spin
      );

      ctx.save();
      ctx.fillStyle = seatColor;
      ctx.font = `700 ${11 / scale}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(
        `S${seatIdx + 1} · ${bp.name.toUpperCase()}`,
        pos.x,
        pos.y - baseDrawR - 14 / scale
      );
      ctx.restore();
    });

    // Draw orbital guide rings, selection highlight halos & #N labels
    placements.forEach((p, idx) => {
      const bp = bpById.get(p.blueprintId);
      const pos = posByKey.get(p.localKey) || { x: p.posX, y: p.posY };
      const isSel = idx === selectedIdx;
      const isHov = idx === hoveredIdx;
      const br = getPlacementRadius(p, bp, baseUnitRadiusPx);

      if (p.parentKey && p.orbitRadius > 0) {
        const parentPos = posByKey.get(p.parentKey);
        if (parentPos) {
          ctx.save();
          ctx.strokeStyle = isSel ? 'rgba(251, 191, 36, 0.65)' : 'rgba(251, 191, 36, 0.28)';
          ctx.lineWidth = (isSel ? 1.8 : 1.1) / scale;
          ctx.setLineDash([6 / scale, 5 / scale]);
          ctx.beginPath();
          ctx.arc(parentPos.x, parentPos.y, p.orbitRadius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }
      }

      if (isSel || isHov) {
        ctx.save();
        ctx.strokeStyle = isSel ? '#38bdf8' : 'rgba(226, 232, 240, 0.45)';
        ctx.lineWidth = (isSel ? 2.5 : 1.5) / scale;
        ctx.setLineDash([7 / scale, 4 / scale]);
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, br + (isSel ? 8 / scale : 4 / scale), 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        if (isSel && toolMode === 'select' && !previewMotion) {
          const hx = pos.x + br;
          const hy = pos.y;
          const handleR = 6 / scale;
          ctx.fillStyle = hoveredScaleHandle ? '#ffffff' : '#38bdf8';
          ctx.strokeStyle = '#060a12';
          ctx.lineWidth = 1.6 / scale;
          ctx.beginPath();
          ctx.arc(hx, hy, handleR, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.fillStyle = isSel ? '#7dd3fc' : '#cbd5e1';
      ctx.font = `${isSel ? 800 : 700} ${11 / scale}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(
        `#${idx + 1} ${bp?.name || `BP #${p.blueprintId}`}`,
        pos.x,
        pos.y + br + 16 / scale
      );
    });

    // Place-mode ghost preview at cursor
    if (toolMode === 'place' && !previewMotion && cursorWorld && brushBlueprintId !== null) {
      const ghostBp = bpById.get(brushBlueprintId);
      if (ghostBp) {
        const gr = getPlacementBaseRadius(ghostBp, baseUnitRadiusPx);
        ctx.save();
        ctx.fillStyle = 'rgba(251, 191, 36, 0.12)';
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
        ctx.lineWidth = 2 / scale;
        ctx.setLineDash([7 / scale, 4 / scale]);
        ctx.beginPath();
        ctx.arc(cursorWorld.x, cursorWorld.y, gr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#fde68a';
        ctx.font = `700 ${11 / scale}px ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.fillText(
          `+ ${ghostBp.name} (${cursorWorld.x}, ${cursorWorld.y})`,
          cursorWorld.x,
          cursorWorld.y + gr + 16 / scale
        );
        ctx.restore();
      }
    }

    ctx.restore();
  } else {
    // Subtle background grid when no map is open
    ctx.strokeStyle = 'rgba(148,163,184,0.05)';
    ctx.lineWidth = 1;
    for (let gx = 0; gx < canvasSize.width; gx += 48) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, canvasSize.height);
      ctx.stroke();
    }
    for (let gy = 0; gy < canvasSize.height; gy += 48) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(canvasSize.width, gy);
      ctx.stroke();
    }
  }

  ctx.restore();
}
