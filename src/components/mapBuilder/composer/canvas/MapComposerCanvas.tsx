// src/components/mapBuilder/composer/canvas/MapComposerCanvas.tsx
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { EnvBlueprint } from '../../../../services/envService';
import type { MapType } from '../../../../services/mapService';
import type { SPAResource } from '../../../../services/spaService';
import type { CanvasToolMode } from '../../shared/editorHotkeys';
import type { EditorPlacement } from '../composerTypes';
import { SNAP_STEPS, computeCanvasTransform } from './canvasGeometry';
import {
  CanvasHintBar,
  EmptyCanvasOverlay,
  MapComposerToolbar,
} from './MapComposerToolbar';
import { renderComposerCanvas } from './renderComposerCanvas';
import { useCanvasInteractions } from './useCanvasInteractions';
import { useComposerHotkeys } from './useComposerHotkeys';

export interface MapComposerCanvasProps {
  hasActiveMap: boolean;
  editingMapId: number | null;
  mapType: MapType;
  mapName: string;
  arenaW: number;
  arenaH: number;
  baseUnitRadiusPx: number;
  baseOffloadRadiusPx: number;
  savedMapCount: number;
  placements: EditorPlacement[];
  bpById: Map<number, EnvBlueprint>;
  resources?: Record<string, SPAResource>;
  brushBlueprintId: number | null;
  selectedIdx: number | null;
  viewResetKey: number;
  toolMode: CanvasToolMode;
  onChangeToolMode: (mode: CanvasToolMode) => void;
  snapGrid: number;
  onChangeSnapGrid: (grid: number) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onDuplicateSelected: () => void;
  onNudgeSelected: (dx: number, dy: number) => void;
  onCommitHistorySnapshot: () => void;
  onReplacePlacement: (idx: number, patch: Partial<EditorPlacement>) => void;
  saving: boolean;
  dirty: boolean;
  propertiesOpen: boolean;
  objectsModalOpen: boolean;
  hotkeysDisabled?: boolean;
  boundsRef: React.RefObject<HTMLDivElement | null>;
  onSelectIdx: (idx: number | null) => void;
  onPlaceAt: (posX: number, posY: number) => number | null;
  onAddObject: () => void;
  onPatchPlacement: (idx: number, patch: Partial<EditorPlacement>) => void;
  onRemovePlacement: (idx: number) => void;
  onOpenNewModal: () => void;
  onOpenLibraryModal: () => void;
  onToggleProperties: () => void;
  onToggleObjectsModal: () => void;
  onSaveMap: () => void;
  children?: React.ReactNode;
}

export const MapComposerCanvas: React.FC<MapComposerCanvasProps> = ({
  hasActiveMap,
  editingMapId,
  mapType,
  mapName,
  arenaW,
  arenaH,
  baseUnitRadiusPx,
  baseOffloadRadiusPx,
  savedMapCount,
  placements,
  bpById,
  resources,
  brushBlueprintId,
  selectedIdx,
  viewResetKey,
  toolMode,
  onChangeToolMode,
  snapGrid,
  onChangeSnapGrid,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onDuplicateSelected,
  onNudgeSelected,
  onCommitHistorySnapshot,
  onReplacePlacement,
  saving,
  dirty,
  propertiesOpen,
  objectsModalOpen,
  hotkeysDisabled = false,
  boundsRef,
  onSelectIdx,
  onPlaceAt,
  onAddObject,
  onPatchPlacement,
  onRemovePlacement,
  onOpenNewModal,
  onOpenLibraryModal,
  onToggleProperties,
  onToggleObjectsModal,
  onSaveMap,
  children,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [canvasSize, setCanvasSize] = useState({ width: 1024, height: 640 });
  const [zoom, setZoom] = useState<number>(1.0);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [previewMotion, setPreviewMotion] = useState<boolean>(false);
  const previewTickRef = useRef<number>(0);

  const cycleSnapGrid = useCallback(() => {
    const idx = SNAP_STEPS.indexOf(snapGrid as (typeof SNAP_STEPS)[number]);
    const next = SNAP_STEPS[(idx + 1) % SNAP_STEPS.length];
    onChangeSnapGrid(next);
  }, [snapGrid, onChangeSnapGrid]);

  // Sync canvas dimensions to full workspace bounds
  useEffect(() => {
    const el = boundsRef.current;
    if (!el) return;
    const sync = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setCanvasSize({ width: Math.floor(r.width), height: Math.floor(r.height) });
      }
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [boundsRef]);

  // Reset camera & motion preview ONLY when switching/creating a map
  useEffect(() => {
    setPreviewMotion(false);
    setZoom(1.0);
    setPan({ x: 0, y: 0 });
  }, [viewResetKey]);

  const { spaceDown } = useComposerHotkeys({
    hotkeysDisabled,
    hasActiveMap,
    previewMotion,
    toolMode,
    selectedIdx,
    canUndo,
    canRedo,
    onChangeToolMode,
    onSelectIdx,
    onUndo,
    onRedo,
    onDuplicateSelected,
    onNudgeSelected,
    onRemovePlacement,
  });

  const getTransform = useCallback(
    () => computeCanvasTransform(canvasSize, arenaW, arenaH, zoom, pan),
    [canvasSize, arenaW, arenaH, zoom, pan]
  );

  const {
    hoveredIdx,
    hoveredScaleHandle,
    cursorWorld,
    scalingIdxRef,
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    handleMouseLeave,
  } = useCanvasInteractions({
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
    onPatchPlacement,
    onCommitHistorySnapshot,
    onReplacePlacement,
    onRemovePlacement,
  });

  // Render Arena Canvas using shared envRenderer.ts
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;

    const render = (now: number) => {
      if (previewMotion) previewTickRef.current++;
      else previewTickRef.current = 0;

      renderComposerCanvas(ctx, {
        now,
        tick: previewTickRef.current,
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
        transform: getTransform(),
      });

      if (previewMotion && hasActiveMap) {
        rafId = requestAnimationFrame(render);
      }
    };

    render(performance.now());
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [
    hasActiveMap,
    mapType,
    canvasSize,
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
    getTransform,
  ]);

  const brushBp = brushBlueprintId !== null ? bpById.get(brushBlueprintId) ?? null : null;

  return (
    <div className="relative flex flex-col flex-1 min-h-0 w-full bg-[var(--spa-bg-obsidian)] select-none overflow-hidden font-mono">
      {/* Unified Canvas-First Top Toolbar */}
      <MapComposerToolbar
        hasActiveMap={hasActiveMap}
        editingMapId={editingMapId}
        mapType={mapType}
        mapName={mapName}
        arenaW={arenaW}
        arenaH={arenaH}
        placementCount={placements.length}
        savedMapCount={savedMapCount}
        brushBlueprintId={brushBlueprintId}
        brushBp={brushBp}
        toolMode={toolMode}
        onChangeToolMode={onChangeToolMode}
        snapGrid={snapGrid}
        onCycleSnapGrid={cycleSnapGrid}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={onUndo}
        onRedo={onRedo}
        saving={saving}
        dirty={dirty}
        propertiesOpen={propertiesOpen}
        objectsModalOpen={objectsModalOpen}
        zoom={zoom}
        pan={pan}
        onZoomChange={setZoom}
        onResetView={() => {
          setZoom(1.0);
          setPan({ x: 0, y: 0 });
        }}
        previewMotion={previewMotion}
        onTogglePreviewMotion={() => setPreviewMotion((v) => !v)}
        onOpenNewModal={onOpenNewModal}
        onOpenLibraryModal={onOpenLibraryModal}
        onSaveMap={onSaveMap}
        onAddObject={onAddObject}
        onToggleProperties={onToggleProperties}
        onToggleObjectsModal={onToggleObjectsModal}
      />

      {/* Full-Bleed Arena Canvas & Floating Modal Bounds */}
      <div ref={boundsRef} className="relative flex-1 min-h-0 w-full overflow-hidden">
        <canvas
          ref={canvasRef}
          style={{ width: canvasSize.width, height: canvasSize.height }}
          className={`block ${
            spaceDown
              ? 'cursor-grab active:cursor-grabbing'
              : !hasActiveMap || previewMotion
              ? 'cursor-default'
              : toolMode === 'place'
              ? 'cursor-crosshair'
              : hoveredScaleHandle || scalingIdxRef.current !== null
              ? 'cursor-ew-resize'
              : hoveredIdx !== null
              ? 'cursor-grab'
              : 'cursor-default'
          }`}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseLeave}
          onContextMenu={(e) => e.preventDefault()}
        />

        {/* Empty Canvas Prompt when no map is currently loaded */}
        {!hasActiveMap && (
          <EmptyCanvasOverlay
            savedMapCount={savedMapCount}
            onOpenNewModal={onOpenNewModal}
            onOpenLibraryModal={onOpenLibraryModal}
          />
        )}

        {/* Draggable Map Properties & Map Objects Modals */}
        {children}

        {/* Hint bar */}
        {hasActiveMap && (
          <CanvasHintBar
            previewMotion={previewMotion}
            brushBp={brushBp}
            toolMode={toolMode}
          />
        )}
      </div>
    </div>
  );
};
