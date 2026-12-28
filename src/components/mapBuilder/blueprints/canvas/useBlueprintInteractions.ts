// src/components/mapBuilder/blueprints/canvas/useBlueprintInteractions.ts
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  EnvBlueprint,
  EnvComponentKind,
  EnvComponentSpec,
} from '../../../../services/envService';
import type { CanvasToolMode } from '../../shared/editorHotkeys';
import { createComponentByKind } from '../componentMeta';
import {
  MAX_OFFSET,
  MAX_ZOOM,
  MIN_ZOOM,
  type RayPoint,
  hitTestComponent,
  hitTestResizeHandle,
  screenToLocal,
} from './blueprintGeometry';

export interface UseBlueprintInteractionsParams {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  canvasSize: { width: number; height: number };
  blueprint: EnvBlueprint | null;
  selectedIndex: number | null;
  placementKind: EnvComponentKind;
  toolMode: CanvasToolMode;
  snapGrid: number;
  spaceDown: boolean;
  previewMotion: boolean;
  testShotMode: boolean;
  zoom: number;
  pan: { x: number; y: number };
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  setPan: React.Dispatch<React.SetStateAction<{ x: number; y: number }>>;
  setTestRay: React.Dispatch<React.SetStateAction<{ start: RayPoint; end: RayPoint } | null>>;
  onSelectIndex: (idx: number | null) => void;
  onChangeComponents: (components: EnvComponentSpec[]) => void;
  onCommitHistorySnapshot: () => void;
  onReplaceComponents: (components: EnvComponentSpec[]) => void;
}

export function useBlueprintInteractions({
  canvasRef,
  canvasSize,
  blueprint,
  selectedIndex,
  placementKind,
  toolMode,
  snapGrid,
  spaceDown,
  previewMotion,
  testShotMode,
  zoom,
  pan,
  setZoom,
  setPan,
  setTestRay,
  onSelectIndex,
  onChangeComponents,
  onCommitHistorySnapshot,
  onReplaceComponents,
}: UseBlueprintInteractionsParams) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [hoveredResizeHandle, setHoveredResizeHandle] = useState<boolean>(false);
  const [cursorWorld, setCursorWorld] = useState<RayPoint | null>(null);

  const testRayDraggingRef = useRef<boolean>(false);
  const draggingIndexRef = useRef<number | null>(null);
  const resizingIndexRef = useRef<number | null>(null);
  const dragSnapshottedRef = useRef<boolean>(false);
  const dragOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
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
    draggingIndexRef.current = null;
    resizingIndexRef.current = null;
    dragSnapshottedRef.current = false;
    testRayDraggingRef.current = false;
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

  const toLocal = useCallback(
    (clientX: number, clientY: number): RayPoint => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      return screenToLocal(
        clientX,
        clientY,
        canvas.getBoundingClientRect(),
        canvasSize,
        pan,
        zoom
      );
    },
    [canvasRef, canvasSize, pan, zoom]
  );

  const replaceComponent = useCallback(
    (idx: number, patch: Partial<EnvComponentSpec>) => {
      if (!blueprint) return;
      onReplaceComponents(blueprint.components.map((c, i) => (i === idx ? { ...c, ...patch } : c)));
    },
    [blueprint, onReplaceComponents]
  );

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    // Middle-click or Space+left-click pans the canvas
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

    if (!blueprint || previewMotion) return;
    const local = toLocal(e.clientX, e.clientY);

    if (testShotMode) {
      if (e.button === 0) {
        testRayDraggingRef.current = true;
        attachWindowMouseUp();
        setTestRay({ start: local, end: local });
      }
      return;
    }

    if (e.button === 2) {
      const hit = hitTestComponent(local.x, local.y, blueprint, zoom);
      if (hit !== null) {
        onChangeComponents(blueprint.components.filter((_, i) => i !== hit));
        if (selectedIndex === hit) {
          onSelectIndex(null);
        } else if (selectedIndex !== null && selectedIndex > hit) {
          onSelectIndex(selectedIndex - 1);
        }
      }
      return;
    }
    if (e.button !== 0) return;

    if (toolMode === 'place') {
      const clampedX = Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, snapCoord(local.x)));
      const clampedY = Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, snapCoord(local.y)));
      const nextComp = createComponentByKind(
        placementKind,
        clampedX,
        clampedY,
        blueprint.components.length + 1
      );
      const next = [...blueprint.components, nextComp];
      onChangeComponents(next);
      onSelectIndex(next.length - 1);
      return;
    }

    // Select mode: check resize handle on selected component first
    if (selectedIndex !== null && hitTestResizeHandle(local.x, local.y, blueprint, selectedIndex, zoom)) {
      resizingIndexRef.current = selectedIndex;
      dragSnapshottedRef.current = false;
      attachWindowMouseUp();
      return;
    }

    const hit = hitTestComponent(local.x, local.y, blueprint, zoom);
    if (hit !== null) {
      draggingIndexRef.current = hit;
      dragSnapshottedRef.current = false;
      dragOffsetRef.current = {
        x: local.x - blueprint.components[hit].dx,
        y: local.y - blueprint.components[hit].dy,
      };
      attachWindowMouseUp();
      onSelectIndex(hit);
    } else {
      onSelectIndex(null);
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

    if (!blueprint || previewMotion) return;
    const local = toLocal(e.clientX, e.clientY);

    if (testShotMode) {
      if (testRayDraggingRef.current) {
        setTestRay((prev) => (prev ? { ...prev, end: local } : null));
      }
      return;
    }

    if (resizingIndexRef.current !== null) {
      const idx = resizingIndexRef.current;
      const comp = blueprint.components[idx];
      if (!comp) return;
      const rawR = Math.hypot(local.x - comp.dx, local.y - comp.dy);
      const snappedR = snapGrid > 0 ? Math.round(rawR / snapGrid) * snapGrid : Math.round(rawR);
      const nextR = Math.max(12, Math.min(320, snappedR));
      const clampedInner = Math.min(comp.inner_radius, Math.max(0, nextR - 4));
      if (nextR !== comp.radius || clampedInner !== comp.inner_radius) {
        if (!dragSnapshottedRef.current) {
          onCommitHistorySnapshot();
          dragSnapshottedRef.current = true;
        }
        replaceComponent(
          idx,
          clampedInner !== comp.inner_radius
            ? { radius: nextR, inner_radius: clampedInner }
            : { radius: nextR }
        );
      }
      return;
    }

    if (draggingIndexRef.current !== null) {
      const idx = draggingIndexRef.current;
      const comp = blueprint.components[idx];
      if (!comp) return;
      const clampedX = Math.max(
        -MAX_OFFSET,
        Math.min(MAX_OFFSET, snapCoord(local.x - dragOffsetRef.current.x))
      );
      const clampedY = Math.max(
        -MAX_OFFSET,
        Math.min(MAX_OFFSET, snapCoord(local.y - dragOffsetRef.current.y))
      );
      if (clampedX !== comp.dx || clampedY !== comp.dy) {
        if (!dragSnapshottedRef.current) {
          onCommitHistorySnapshot();
          dragSnapshottedRef.current = true;
        }
        replaceComponent(idx, { dx: clampedX, dy: clampedY });
      }
      return;
    }

    if (toolMode === 'place') {
      setCursorWorld({
        x: Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, snapCoord(local.x))),
        y: Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, snapCoord(local.y))),
      });
      setHoveredIndex(null);
      setHoveredResizeHandle(false);
    } else {
      setCursorWorld(null);
      const overHandle = hitTestResizeHandle(local.x, local.y, blueprint, selectedIndex, zoom);
      setHoveredResizeHandle(overHandle);
      setHoveredIndex(overHandle ? selectedIndex : hitTestComponent(local.x, local.y, blueprint, zoom));
    }
  };

  const handleMouseLeave = () => {
    setCursorWorld(null);
    setHoveredResizeHandle(false);
  };

  const handleWheelRef = useRef<(e: WheelEvent) => void>(() => {});
  handleWheelRef.current = (e: WheelEvent) => {
    e.preventDefault();
    if (!blueprint || previewMotion || testShotMode) return;

    if (e.shiftKey && selectedIndex !== null && blueprint.components[selectedIndex]) {
      const cur = blueprint.components[selectedIndex];
      const delta = e.deltaY < 0 ? 4 : -4;
      const nextR = Math.max(12, Math.min(320, Math.round(cur.radius + delta)));
      const clampedInner = Math.min(cur.inner_radius, Math.max(0, nextR - 4));
      if (nextR !== cur.radius || clampedInner !== cur.inner_radius) {
        if (!wheelBurstActiveRef.current || wheelBurstTargetRef.current !== selectedIndex) {
          onCommitHistorySnapshot();
          wheelBurstActiveRef.current = true;
          wheelBurstTargetRef.current = selectedIndex;
        }
        replaceComponent(
          selectedIndex,
          clampedInner !== cur.inner_radius
            ? { radius: nextR, inner_radius: clampedInner }
            : { radius: nextR }
        );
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
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number((zoom * factor).toFixed(3))));
    if (nextZoom === zoom) return;

    const worldX = (mouseX - (canvasSize.width / 2 + pan.x)) / zoom;
    const worldY = (mouseY - (canvasSize.height / 2 + pan.y)) / zoom;
    setZoom(nextZoom);
    setPan({
      x: Math.round(mouseX - canvasSize.width / 2 - worldX * nextZoom),
      y: Math.round(mouseY - canvasSize.height / 2 - worldY * nextZoom),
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
    hoveredIndex,
    hoveredResizeHandle,
    cursorWorld,
    resizingIndexRef,
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    handleMouseLeave,
  };
}
