// src/components/mapBuilder/composer/canvas/useCanvasInteractions.ts
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { EnvBlueprint } from '../../../../services/envService';
import type { CanvasToolMode } from '../../shared/editorHotkeys';
import type { EditorPlacement } from '../composerTypes';
import {
  type CanvasTransform,
  MAX_ZOOM,
  MIN_ZOOM,
  getPlacementBaseRadius,
  hitTestPlacement,
  hitTestScaleHandle,
  resolvePlacementPositions,
} from './canvasGeometry';

export interface UseCanvasInteractionsParams {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  canvasSize: { width: number; height: number };
  hasActiveMap: boolean;
  previewMotion: boolean;
  spaceDown: boolean;
  toolMode: CanvasToolMode;
  snapGrid: number;
  arenaW: number;
  arenaH: number;
  baseUnitRadiusPx: number;
  placements: EditorPlacement[];
  bpById: Map<number, EnvBlueprint>;
  brushBlueprintId: number | null;
  selectedIdx: number | null;
  zoom: number;
  pan: { x: number; y: number };
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  setPan: React.Dispatch<React.SetStateAction<{ x: number; y: number }>>;
  getTransform: () => CanvasTransform;
  onSelectIdx: (idx: number | null) => void;
  onPlaceAt: (posX: number, posY: number) => number | null;
  onPatchPlacement: (idx: number, patch: Partial<EditorPlacement>) => void;
  onCommitHistorySnapshot: () => void;
  onReplacePlacement: (idx: number, patch: Partial<EditorPlacement>) => void;
  onRemovePlacement: (idx: number) => void;
}

export function useCanvasInteractions({
  canvasRef,
  canvasSize,
  hasActiveMap,
  previewMotion,
  spaceDown,
  toolMode,
  snapGrid,
  arenaW,
  arenaH,
  baseUnitRadiusPx,
  placements,
  bpById,
  brushBlueprintId,
  selectedIdx,
  zoom,
  pan,
  setZoom,
  setPan,
  getTransform,
  onSelectIdx,
  onPlaceAt,
  onCommitHistorySnapshot,
  onReplacePlacement,
  onRemovePlacement,
}: UseCanvasInteractionsParams) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [hoveredScaleHandle, setHoveredScaleHandle] = useState<boolean>(false);
  const [cursorWorld, setCursorWorld] = useState<{ x: number; y: number } | null>(null);

  const draggingIdxRef = useRef<number | null>(null);
  const scalingIdxRef = useRef<number | null>(null);
  const dragSnapshottedRef = useRef<boolean>(false);
  const dragOffsetRef = useRef({ x: 0, y: 0 });
  const panningRef = useRef<{
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const windowMouseUpListenerRef = useRef<(() => void) | null>(null);
  const wheelBurstActiveRef = useRef<boolean>(false);
  const wheelBurstTargetRef = useRef<number | null>(null);
  const wheelBurstTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const detachWindowMouseUp = useCallback(() => {
    if (windowMouseUpListenerRef.current) {
      window.removeEventListener('mouseup', windowMouseUpListenerRef.current);
      windowMouseUpListenerRef.current = null;
    }
  }, []);

  const handleMouseUp = useCallback(() => {
    panningRef.current = null;
    draggingIdxRef.current = null;
    scalingIdxRef.current = null;
    dragSnapshottedRef.current = false;
    detachWindowMouseUp();
  }, [detachWindowMouseUp]);

  const attachWindowMouseUp = useCallback(() => {
    if (windowMouseUpListenerRef.current) return;
    const onWindowMouseUp = () => {
      handleMouseUp();
    };
    windowMouseUpListenerRef.current = onWindowMouseUp;
    window.addEventListener('mouseup', onWindowMouseUp);
  }, [handleMouseUp]);

  useEffect(() => {
    return () => {
      detachWindowMouseUp();
      if (wheelBurstTimerRef.current) {
        clearTimeout(wheelBurstTimerRef.current);
        wheelBurstTimerRef.current = null;
      }
    };
  }, [detachWindowMouseUp]);

  const snapCoord = useCallback(
    (v: number): number => (snapGrid > 0 ? Math.round(v / snapGrid) * snapGrid : Math.round(v)),
    [snapGrid]
  );

  const screenToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
      const { scale, ox, oy } = getTransform();
      return {
        x: (clientX - rect.left - ox) / scale,
        y: (clientY - rect.top - oy) / scale,
      };
    },
    [canvasRef, getTransform]
  );

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    // Middle-click or Space+left-click pans the viewport
    if (e.button === 1 || (e.button === 0 && spaceDown)) {
      e.preventDefault();
      panningRef.current = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        originX: pan.x,
        originY: pan.y,
      };
      attachWindowMouseUp();
      return;
    }

    if (!hasActiveMap || previewMotion) return;
    const w = screenToWorld(e.clientX, e.clientY);
    const { scale } = getTransform();

    if (e.button === 2) {
      const hit = hitTestPlacement({
        wx: w.x,
        wy: w.y,
        placements,
        arenaW,
        arenaH,
        bpById,
        baseUnitRadiusPx,
        scale,
      });
      if (hit !== null) {
        onRemovePlacement(hit);
      }
      return;
    }
    if (e.button !== 0) return;

    if (toolMode === 'place') {
      if (
        brushBlueprintId !== null &&
        w.x >= 0 &&
        w.x <= arenaW &&
        w.y >= 0 &&
        w.y <= arenaH
      ) {
        const clampedX = Math.max(40, Math.min(arenaW - 40, snapCoord(w.x)));
        const clampedY = Math.max(40, Math.min(arenaH - 40, snapCoord(w.y)));
        onPlaceAt(clampedX, clampedY);
      }
      return;
    }

    // Select mode: check scale handle on selected placement first
    if (
      selectedIdx !== null &&
      hitTestScaleHandle({
        wx: w.x,
        wy: w.y,
        selectedIdx,
        placements,
        arenaW,
        arenaH,
        bpById,
        baseUnitRadiusPx,
        scale,
      })
    ) {
      scalingIdxRef.current = selectedIdx;
      dragSnapshottedRef.current = false;
      attachWindowMouseUp();
      return;
    }

    const hit = hitTestPlacement({
      wx: w.x,
      wy: w.y,
      placements,
      arenaW,
      arenaH,
      bpById,
      baseUnitRadiusPx,
      scale,
    });
    if (hit !== null) {
      const hitP = placements[hit];
      const posByKey = resolvePlacementPositions(placements, 0, false, arenaW, arenaH);
      const visualPos = posByKey.get(hitP.localKey) || { x: hitP.posX, y: hitP.posY };
      draggingIdxRef.current = hit;
      dragSnapshottedRef.current = false;
      dragOffsetRef.current = { x: w.x - visualPos.x, y: w.y - visualPos.y };
      attachWindowMouseUp();
      onSelectIdx(hit);
    } else {
      onSelectIdx(null);
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (panningRef.current) {
      const st = panningRef.current;
      setPan({
        x: Math.round(st.originX + (e.clientX - st.startClientX)),
        y: Math.round(st.originY + (e.clientY - st.startClientY)),
      });
      return;
    }

    if (!hasActiveMap || previewMotion) return;
    const w = screenToWorld(e.clientX, e.clientY);

    if (scalingIdxRef.current !== null) {
      const idx = scalingIdxRef.current;
      const target = placements[idx];
      if (!target) return;
      const posByKey = resolvePlacementPositions(placements, 0, false, arenaW, arenaH);
      const pos = posByKey.get(target.localKey) || { x: target.posX, y: target.posY };
      const baseR = Math.max(
        10,
        getPlacementBaseRadius(bpById.get(target.blueprintId), baseUnitRadiusPx)
      );
      const nextScale = Math.max(
        0.2,
        Math.min(4.0, Number((Math.hypot(w.x - pos.x, w.y - pos.y) / baseR).toFixed(2)))
      );
      if (nextScale !== target.scale) {
        if (!dragSnapshottedRef.current) {
          onCommitHistorySnapshot();
          dragSnapshottedRef.current = true;
        }
        onReplacePlacement(idx, { scale: nextScale });
      }
      return;
    }

    if (draggingIdxRef.current !== null) {
      const idx = draggingIdxRef.current;
      const dragged = placements[idx];
      if (!dragged) return;
      const targetX = Math.max(
        20,
        Math.min(arenaW - 20, snapCoord(w.x - dragOffsetRef.current.x))
      );
      const targetY = Math.max(
        20,
        Math.min(arenaH - 20, snapCoord(w.y - dragOffsetRef.current.y))
      );
      if (dragged.parentKey && dragged.orbitRadius > 0) {
        const posByKey = resolvePlacementPositions(placements, 0, false, arenaW, arenaH);
        const parentPos = posByKey.get(dragged.parentKey);
        if (parentPos) {
          const dx = targetX - parentPos.x;
          const dy = targetY - parentPos.y;
          const nextOrbitR = Math.max(20, Math.round(Math.hypot(dx, dy)));
          const nextAngle = Number(Math.atan2(dy, dx).toFixed(3));
          const nextPosX = Math.round(targetX);
          const nextPosY = Math.round(targetY);
          if (
            nextOrbitR !== dragged.orbitRadius ||
            nextAngle !== dragged.angle ||
            nextPosX !== dragged.posX ||
            nextPosY !== dragged.posY
          ) {
            if (!dragSnapshottedRef.current) {
              onCommitHistorySnapshot();
              dragSnapshottedRef.current = true;
            }
            onReplacePlacement(idx, {
              orbitRadius: nextOrbitR,
              angle: nextAngle,
              posX: nextPosX,
              posY: nextPosY,
            });
          }
          return;
        }
      }
      if (targetX !== dragged.posX || targetY !== dragged.posY) {
        if (!dragSnapshottedRef.current) {
          onCommitHistorySnapshot();
          dragSnapshottedRef.current = true;
        }
        onReplacePlacement(idx, { posX: targetX, posY: targetY });
      }
      return;
    }

    if (toolMode === 'place') {
      if (w.x >= 0 && w.x <= arenaW && w.y >= 0 && w.y <= arenaH) {
        setCursorWorld({
          x: Math.max(40, Math.min(arenaW - 40, snapCoord(w.x))),
          y: Math.max(40, Math.min(arenaH - 40, snapCoord(w.y))),
        });
      } else {
        setCursorWorld(null);
      }
      setHoveredIdx(null);
      setHoveredScaleHandle(false);
    } else {
      const { scale } = getTransform();
      setCursorWorld(null);
      const overHandle = hitTestScaleHandle({
        wx: w.x,
        wy: w.y,
        selectedIdx,
        placements,
        arenaW,
        arenaH,
        bpById,
        baseUnitRadiusPx,
        scale,
      });
      setHoveredScaleHandle(overHandle);
      setHoveredIdx(
        overHandle
          ? selectedIdx
          : hitTestPlacement({
              wx: w.x,
              wy: w.y,
              placements,
              arenaW,
              arenaH,
              bpById,
              baseUnitRadiusPx,
              scale,
            })
      );
    }
  };

  const handleMouseLeave = () => {
    setCursorWorld(null);
    setHoveredScaleHandle(false);
  };

  const handleWheelRef = useRef<(e: WheelEvent) => void>(() => {});
  handleWheelRef.current = (e: WheelEvent) => {
    e.preventDefault();
    if (!hasActiveMap || previewMotion) return;

    if (e.shiftKey && selectedIdx !== null && placements[selectedIdx]) {
      const cur = placements[selectedIdx];
      const delta = e.deltaY < 0 ? 0.08 : -0.08;
      const nextScale = Math.max(0.2, Math.min(4.0, Number((cur.scale + delta).toFixed(2))));
      if (nextScale !== cur.scale) {
        if (!wheelBurstActiveRef.current || wheelBurstTargetRef.current !== selectedIdx) {
          onCommitHistorySnapshot();
          wheelBurstActiveRef.current = true;
          wheelBurstTargetRef.current = selectedIdx;
        }
        onReplacePlacement(selectedIdx, { scale: nextScale });
        if (wheelBurstTimerRef.current) {
          clearTimeout(wheelBurstTimerRef.current);
        }
        wheelBurstTimerRef.current = setTimeout(() => {
          wheelBurstActiveRef.current = false;
          wheelBurstTargetRef.current = null;
          wheelBurstTimerRef.current = null;
        }, 350);
      }
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    const { scale, fitScale, safeW, safeH, ox, oy } = getTransform();
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number((zoom * factor).toFixed(3))));
    if (nextZoom === zoom) return;

    const worldX = (mouseX - ox) / scale;
    const worldY = (mouseY - oy) / scale;
    const nextScale = fitScale * nextZoom;
    setZoom(nextZoom);
    setPan({
      x: Math.round(mouseX - worldX * nextScale - (canvasSize.width - safeW * nextScale) / 2),
      y: Math.round(mouseY - worldY * nextScale - (canvasSize.height - safeH * nextScale) / 2),
    });
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => handleWheelRef.current(e);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [canvasRef]);

  return {
    hoveredIdx,
    hoveredScaleHandle,
    cursorWorld,
    scalingIdxRef,
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    handleMouseLeave,
  };
}
