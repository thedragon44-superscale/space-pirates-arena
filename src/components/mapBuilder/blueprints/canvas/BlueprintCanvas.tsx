// src/components/mapBuilder/blueprints/canvas/BlueprintCanvas.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type EnvBlueprint,
  type EnvComponentKind,
  type EnvComponentSpec,
  type OrbitingChildSpec,
  computeEnvBoundingRadius,
} from '../../../../services/envService';
import type { SPAResource } from '../../../../services/spaService';
import type { CanvasToolMode } from '../../shared/editorHotkeys';
import { COMPONENT_KIND_META } from '../componentMeta';
import { OrbitingMoonsWindow } from '../OrbitingMoonsWindow';
import { MAX_ZOOM, MIN_ZOOM, type RayPoint, SNAP_STEPS } from './blueprintGeometry';
import { BlueprintHintBar, BlueprintToolbar } from './BlueprintToolbar';
import { renderBlueprintCanvas } from './renderBlueprintCanvas';
import { useBlueprintHotkeys } from './useBlueprintHotkeys';
import { useBlueprintInteractions } from './useBlueprintInteractions';

export interface BlueprintCanvasProps {
  blueprint: EnvBlueprint | null;
  allBlueprints: EnvBlueprint[];
  resources: Record<string, SPAResource>;
  selectedIndex: number | null;
  placementKind: EnvComponentKind;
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
  onReplaceComponents: (components: EnvComponentSpec[]) => void;
  saving: boolean;
  dirty: boolean;
  propertiesOpen: boolean;
  componentsModalOpen: boolean;
  moonsModalOpen: boolean;
  moonsZIndex: number;
  boundsRef: React.RefObject<HTMLDivElement | null>;
  onSelectIndex: (idx: number | null) => void;
  onAddComponent: () => void;
  onChangeComponents: (components: EnvComponentSpec[]) => void;
  onChangeOrbitingChildren: (children: OrbitingChildSpec[]) => void;
  onOpenNewModal: () => void;
  onOpenLibraryModal: () => void;
  onToggleProperties: () => void;
  onToggleComponentsModal: () => void;
  onToggleMoonsModal: () => void;
  onFocusMoonsModal: () => void;
  onSave: () => void;
  hotkeysDisabled?: boolean;
  children?: React.ReactNode;
}

export const BlueprintCanvas: React.FC<BlueprintCanvasProps> = ({
  blueprint,
  allBlueprints,
  resources,
  selectedIndex,
  placementKind,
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
  onReplaceComponents,
  saving,
  dirty,
  propertiesOpen,
  componentsModalOpen,
  moonsModalOpen,
  moonsZIndex,
  boundsRef,
  onSelectIndex,
  onAddComponent,
  onChangeComponents,
  onChangeOrbitingChildren,
  onOpenNewModal,
  onOpenLibraryModal,
  onToggleProperties,
  onToggleComponentsModal,
  onToggleMoonsModal,
  onFocusMoonsModal,
  onSave,
  hotkeysDisabled = false,
  children,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const blueprintRef = useRef<EnvBlueprint | null>(blueprint);
  blueprintRef.current = blueprint;

  const [canvasSize, setCanvasSize] = useState({ width: 1024, height: 640 });
  const [zoom, setZoom] = useState<number>(1.0);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [showShipGhost, setShowShipGhost] = useState<boolean>(true);
  const [showCorridorOverlay, setShowCorridorOverlay] = useState<boolean>(false);
  const [previewMotion, setPreviewMotion] = useState<boolean>(false);
  const [testShotMode, setTestShotMode] = useState<boolean>(false);
  const [testRay, setTestRay] = useState<{ start: RayPoint; end: RayPoint } | null>(null);

  const previewRef = useRef({ x: 0, y: 0, angle: 0, tick: 0, vx: 0.6, vy: 0.25 });

  const boundingRadius = useMemo(
    () => (blueprint ? computeEnvBoundingRadius(blueprint, allBlueprints) : 0),
    [blueprint, allBlueprints]
  );

  const editableBlueprintCount = useMemo(
    () => allBlueprints.filter((b) => b.objectType !== 'command_base').length,
    [allBlueprints]
  );

  const moonBlueprints = useMemo(
    () =>
      blueprint
        ? allBlueprints.filter(
            (b) => b.objectType === 'moon' && b.blueprintId !== blueprint.blueprintId
          )
        : [],
    [allBlueprints, blueprint]
  );

  const canAttachMoons =
    blueprint !== null &&
    (blueprint.objectType === 'major_world' ||
      blueprint.objectType === 'gas_giant' ||
      blueprint.objectType === 'mineral_planetoid');

  const nodeCount = useMemo(
    () => (blueprint ? blueprint.components.filter((c) => c.is_node).length : 0),
    [blueprint]
  );

  const handleFitView = useCallback(() => {
    const targetSpan = Math.max(boundingRadius, 80) * 2.4;
    const minDim = Math.max(200, Math.min(canvasSize.width, canvasSize.height));
    const nextZoom = Math.max(
      MIN_ZOOM,
      Math.min(MAX_ZOOM, Number((minDim / targetSpan).toFixed(2)))
    );
    setZoom(nextZoom);
    setPan({ x: 0, y: 0 });
  }, [boundingRadius, canvasSize.width, canvasSize.height]);

  const cycleSnapGrid = useCallback(() => {
    const idx = SNAP_STEPS.indexOf(snapGrid as (typeof SNAP_STEPS)[number]);
    const next = SNAP_STEPS[(idx + 1) % SNAP_STEPS.length];
    onChangeSnapGrid(next);
  }, [snapGrid, onChangeSnapGrid]);

  // Sync canvas dimensions to full workspace container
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

  // Reset camera, motion preview & test ray ONLY when explicitly switching/creating a blueprint
  useEffect(() => {
    setPreviewMotion(false);
    setTestShotMode(false);
    setTestRay(null);
    setPan({ x: 0, y: 0 });
    setZoom(1.0);
  }, [viewResetKey]);

  // Preview motion initialization (read latest motionProfile via ref so live edits don't reset position)
  useEffect(() => {
    const bp = blueprintRef.current;
    if (!previewMotion || !bp) {
      previewRef.current = { x: 0, y: 0, angle: 0, tick: 0, vx: 0, vy: 0 };
      return;
    }
    const mot = bp.motionProfile;
    const avgSpd = Math.max(0.15, (mot.speed_min + mot.speed_max) / 2);
    const boost = mot.mode === 'transient_transit' ? 1.0 : 1.7;
    previewRef.current = {
      x: 0,
      y: 0,
      angle: 0,
      tick: 0,
      vx: Math.cos(0.35) * avgSpd * boost,
      vy: Math.sin(0.35) * avgSpd * boost,
    };
  }, [previewMotion]);

  const { spaceDown } = useBlueprintHotkeys({
    hotkeysDisabled,
    blueprint,
    previewMotion,
    testShotMode,
    setTestShotMode,
    toolMode,
    selectedIndex,
    canUndo,
    canRedo,
    onChangeToolMode,
    onSelectIndex,
    onUndo,
    onRedo,
    onDuplicateSelected,
    onNudgeSelected,
    onChangeComponents,
  });

  const {
    hoveredIndex,
    hoveredResizeHandle,
    cursorWorld,
    resizingIndexRef,
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    handleMouseLeave,
  } = useBlueprintInteractions({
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
  });

  // Render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;

    const draw = () => {
      let ox = 0;
      let oy = 0;
      let rot = 0;
      let tick = 0;

      if (previewMotion && blueprint) {
        const st = previewRef.current;
        st.tick++;
        st.x += st.vx;
        st.y += st.vy;
        st.angle += blueprint.motionProfile.spin_rate;
        const halfW = canvasSize.width / (2 * zoom) + boundingRadius;
        const halfH = canvasSize.height / (2 * zoom) + boundingRadius;
        if (st.x > halfW) st.x = -halfW;
        if (st.x < -halfW) st.x = halfW;
        if (st.y > halfH) st.y = -halfH;
        if (st.y < -halfH) st.y = halfH;
        ox = st.x;
        oy = st.y;
        rot = st.angle;
        tick = st.tick;
      }

      renderBlueprintCanvas(ctx, {
        canvasSize,
        zoom,
        pan,
        ox,
        oy,
        rot,
        tick,
        showShipGhost,
        showCorridorOverlay,
        previewMotion,
        testShotMode,
        testRay,
        blueprint,
        allBlueprints,
        boundingRadius,
        selectedIndex,
        hoveredIndex,
        hoveredResizeHandle,
        toolMode,
        placementKind,
        cursorWorld,
        resources,
      });

      if (previewMotion && blueprint) {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [
    canvasSize,
    zoom,
    pan,
    showShipGhost,
    showCorridorOverlay,
    previewMotion,
    testShotMode,
    testRay,
    blueprint,
    allBlueprints,
    boundingRadius,
    selectedIndex,
    hoveredIndex,
    hoveredResizeHandle,
    toolMode,
    placementKind,
    cursorWorld,
    resources,
  ]);

  const placementMeta = COMPONENT_KIND_META[placementKind] || COMPONENT_KIND_META.solid_rock;

  return (
    <div className="relative flex flex-col flex-1 min-h-0 w-full bg-[var(--spa-bg-obsidian)] select-none overflow-hidden font-mono">
      {/* Unified Canvas-First Top Toolbar */}
      <BlueprintToolbar
        blueprint={blueprint}
        editableBlueprintCount={editableBlueprintCount}
        nodeCount={nodeCount}
        boundingRadius={boundingRadius}
        canAttachMoons={canAttachMoons}
        placementLabel={placementMeta.label}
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
        componentsModalOpen={componentsModalOpen}
        moonsModalOpen={moonsModalOpen}
        zoom={zoom}
        onZoomChange={setZoom}
        onResetView={() => {
          setZoom(1.0);
          setPan({ x: 0, y: 0 });
        }}
        onFitView={handleFitView}
        showShipGhost={showShipGhost}
        onToggleShipGhost={() => setShowShipGhost((v) => !v)}
        showCorridorOverlay={showCorridorOverlay}
        onToggleCorridorOverlay={() => setShowCorridorOverlay((v) => !v)}
        testShotMode={testShotMode}
        onToggleTestShot={() => {
          setTestShotMode((v) => !v);
          setPreviewMotion(false);
        }}
        previewMotion={previewMotion}
        onTogglePreviewMotion={() => {
          setPreviewMotion((v) => !v);
          setTestShotMode(false);
        }}
        onOpenNewModal={onOpenNewModal}
        onOpenLibraryModal={onOpenLibraryModal}
        onAddComponent={onAddComponent}
        onToggleProperties={onToggleProperties}
        onToggleComponentsModal={onToggleComponentsModal}
        onToggleMoonsModal={onToggleMoonsModal}
        onSave={onSave}
      />

      {/* Full-Bleed Canvas Viewport & Floating Modals Bounds */}
      <div ref={boundsRef} className="relative flex-1 min-h-0 w-full overflow-hidden">
        <canvas
          ref={canvasRef}
          style={{ width: canvasSize.width, height: canvasSize.height }}
          className={`block ${
            spaceDown
              ? 'cursor-grab active:cursor-grabbing'
              : !blueprint || previewMotion
              ? 'cursor-default'
              : testShotMode || toolMode === 'place'
              ? 'cursor-crosshair'
              : hoveredResizeHandle || resizingIndexRef.current !== null
              ? 'cursor-ew-resize'
              : hoveredIndex !== null
              ? 'cursor-grab'
              : 'cursor-default'
          }`}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseLeave}
          onContextMenu={(e) => e.preventDefault()}
        />

        {/* Draggable Orbiting Moons FloatingWindow */}
        {blueprint && canAttachMoons && (
          <OrbitingMoonsWindow
            blueprint={blueprint}
            moonBlueprints={moonBlueprints}
            boundingRadius={boundingRadius}
            isOpen={moonsModalOpen}
            onClose={onToggleMoonsModal}
            boundsRef={boundsRef}
            zIndex={moonsZIndex}
            onFocus={onFocusMoonsModal}
            onChangeOrbitingChildren={onChangeOrbitingChildren}
          />
        )}

        {/* Draggable Studio Modals mounted inside canvas bounds */}
        {children}

        {/* Hint bar */}
        {blueprint && (
          <BlueprintHintBar
            testShotMode={testShotMode}
            previewMotion={previewMotion}
            toolMode={toolMode}
            placementLabel={placementMeta.label}
          />
        )}
      </div>
    </div>
  );
};
