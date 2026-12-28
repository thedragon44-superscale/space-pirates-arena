// src/components/spacePiratesArena/ArenaViewport.tsx
import React, { useEffect, useMemo, useRef } from 'react';
import { ARENA_SEAT_COLORS } from '../../config/arenaSeats';
import { useDisplayConfigStore } from '../../config/displayConfigResolver';
import {
  type RenderScale,
  liveGraphicsRuntime,
  useGraphicsConfigStore,
} from '../../config/graphicsConfig';
import { useSettingsStore } from '../../config/settingsStore';
import type { SPAQueuedSnapshot } from '../../hooks/useSpacePiratesArenaSocket';
import { ResourceType, SPAServerStateSnapshot } from '../../parsers/spacePiratesArenaCodec';
import { SPAResource, SPAUnitConfig } from '../../services/spaService';
import {
  recordArenaViewportMount,
  recordArenaViewportRender,
} from '../../services/diagnosticsCollector';
import { initViewportRendererWithFallback } from '../../renderer/createRenderer';
import type { ViewportRenderer } from '../../renderer/viewportRenderer';
import { ArenaPerfHudOverlay } from './viewport/ArenaPerfHudOverlay';
import {
  ArenaRadialDeployWheel,
  type RadialSquadSlotViewModel,
} from './viewport/ArenaRadialDeployWheel';
import { ArenaReticleOverlay } from './viewport/ArenaReticleOverlay';
import { FlagshipBattalionPopup } from './viewport/FlagshipBattalionPopup';
import {
  type ArenaFrameBuilder,
  type FlagshipWorldPose,
  createArenaFrameBuilder,
} from './viewport/buildArenaFrame';
import { type CanvasRect, createFramePacingController } from './viewport/framePacingController';
import { useArenaViewportInputs } from './viewport/useArenaViewportInputs';

export { ARENA_SEAT_COLORS };

export interface ArenaViewportProps {
  latestStateRef: React.MutableRefObject<SPAServerStateSnapshot | null>;
  consumeLatestSnapshot?: () => SPAServerStateSnapshot | null;
  consumeQueuedSnapshots?: () => readonly SPAQueuedSnapshot[];
  resources: Record<string, SPAResource>;
  units?: Record<string, SPAUnitConfig>;
  mySeatIndex?: number;
  manualControlEnabled?: boolean;
  onFlagshipAimChange?: (
    aimX: number,
    aimY: number,
    isFiring: boolean,
    immediate?: boolean
  ) => void;
  /** True when deploy is locked due to flagship loss */
  selectedSquadLocked?: boolean;
  /** Currently active battalion (1 = Bat I, 2 = Bat II) */
  activeBattalion?: 1 | 2;
  /** Precomputed 4 squad pods for the active battalion in the directional selector */
  radialSlots?: readonly RadialSquadSlotViewModel[];
  /** True when mouse-wheel battalion toggle and right-click directional deploy are active */
  deployControlsEnabled?: boolean;
  onToggleBattalion?: () => void;
  onSelectSquadSlot?: (slotId: number) => void;
  onDeploySquad?: (slotId: number) => void;
  /** Active deploy cooldown window for the directional pod linear cooldown bar */
  deployCooldown?: { endMs: number; durationMs: number };
  /** Slot ID (1..8) recently deployed for the 220ms cyan pod confirm flash */
  recentDeploySlot?: number | null;
  /** Incrementing nonce to trigger a brief red blocked-deploy flash */
  deployErrorFlashNonce?: number;
  /** Optional world-space left-click callback when direct manual piloting is inactive (e.g. Practice click-to-pilot) */
  onClickWorldPoint?: (worldX: number, worldY: number) => void;
  /** Suppress the bottom controls ribbon overlay (e.g. in Practice Mode) */
  hideControlsRibbon?: boolean;
}

const EMPTY_RADIAL_SLOTS: readonly RadialSquadSlotViewModel[] = [];
const ZERO_DEPLOY_COOLDOWN = { endMs: 0, durationMs: 0 };

export const ArenaViewport: React.FC<ArenaViewportProps> = React.memo(({
  latestStateRef,
  consumeLatestSnapshot,
  consumeQueuedSnapshots,
  resources,
  units: unitConfigs,
  mySeatIndex = -1,
  manualControlEnabled = false,
  onFlagshipAimChange,
  selectedSquadLocked = false,
  activeBattalion = 1,
  radialSlots = EMPTY_RADIAL_SLOTS,
  deployControlsEnabled = false,
  onToggleBattalion,
  onSelectSquadSlot,
  onDeploySquad,
  deployCooldown = ZERO_DEPLOY_COOLDOWN,
  recentDeploySlot = null,
  deployErrorFlashNonce = 0,
  onClickWorldPoint,
  hideControlsRibbon = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<ViewportRenderer | null>(null);
  const canvasRectRef = useRef<CanvasRect | null>(null);
  const flagshipPoseRef = useRef<FlagshipWorldPose>({
    x: 0,
    y: 0,
    arenaWidth: 3200,
    arenaHeight: 1800,
    valid: false,
  });
  const frameBuilderRef = useRef<ArenaFrameBuilder | null>(null);
  if (frameBuilderRef.current === null) {
    frameBuilderRef.current = createArenaFrameBuilder();
  }

  const rendererMode = useSettingsStore((s) => s.rendererMode);
  const resolutionScale = useSettingsStore((s) => s.resolutionScale);
  const gfxRenderScale = useGraphicsConfigStore((s) => s.config.renderScale);
  const displayUserSettings = useDisplayConfigStore((s) => s.userSettings);
  const displayAdminConfig = useDisplayConfigStore((s) => s.adminConfig);
  const showPerfHud = useGraphicsConfigStore((s) => s.config.showPerfHud);

  const colorByResourceEnum = useMemo(() => {
    const map: Record<number, string> = {
      [ResourceType.Metal]: '#94a3b8',
      [ResourceType.Ore]: '#d97706',
      [ResourceType.Isotope]: '#22c55e',
      [ResourceType.PlasmaGas]: '#a855f7',
      [ResourceType.GravitonCore]: '#38bdf8',
    };
    for (const r of Object.values(resources)) {
      map[r.enumCode] = r.colorHex;
    }
    return map;
  }, [resources]);

  const colorMapRef = useRef(colorByResourceEnum);
  useEffect(() => {
    colorMapRef.current = colorByResourceEnum;
  }, [colorByResourceEnum]);

  const unitConfigsRef = useRef(unitConfigs);
  useEffect(() => {
    unitConfigsRef.current = unitConfigs;
  }, [unitConfigs]);

  const mySeatIndexRef = useRef(mySeatIndex);
  useEffect(() => {
    mySeatIndexRef.current = mySeatIndex;
  }, [mySeatIndex]);

  const {
    manualControlRef,
    isRadialOpen,
    isPointerLocked,
    radialAnchor,
    hoveredQuadrant,
    handleContextMenu,
    handleCanvasMouseDown,
    handleCanvasAuxClick,
    handleCanvasLostPointerCapture,
    handleCanvasPointerDown,
  } = useArenaViewportInputs({
    containerRef,
    canvasRef,
    canvasRectRef,
    latestStateRef,
    flagshipPoseRef,
    mySeatIndex,
    manualControlEnabled,
    onFlagshipAimChange,
    deployControlsEnabled,
    radialSlots,
    onToggleBattalion,
    onSelectSquadSlot,
    onDeploySquad,
    onClickWorldPoint,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    const frameBuilder = frameBuilderRef.current;
    if (!canvas || !container || !frameBuilder) return;

    let destroyed = false;
    let rafId = 0;
    let lastErrLogMs = 0;

    frameBuilder.onRendererMount();

    const renderer: ViewportRenderer = initViewportRendererWithFallback(canvas, {
      backgroundColor: '#050811',
    });
    rendererRef.current = renderer;
    const detectedScale: RenderScale = useGraphicsConfigStore.getState().config.renderScale;
    const framePacing = createFramePacingController(detectedScale);
    liveGraphicsRuntime.viewportMounted = true;
    recordArenaViewportMount(1);

    const syncSize = () => {
      if (destroyed) return;
      const r = container.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) {
        canvasRectRef.current = null;
        return;
      }
      const clampedW = Math.max(320, Math.floor(r.width));
      const clampedH = Math.max(240, Math.floor(r.height));
      canvasRectRef.current = { left: r.left, top: r.top, width: r.width, height: r.height };
      renderer.resize(clampedW, clampedH);
    };
    syncSize();
    const resizeObserver = new ResizeObserver(syncSize);
    resizeObserver.observe(container);

    let lastFrameTimeMs = 0;

    const renderLoop = (rafNow: number) => {
      if (destroyed) return;
      rafId = requestAnimationFrame(renderLoop);

      // Pause 60Hz WebGL2/Canvas2D work when hidden (display: none) behind overlays
      if (container.clientWidth <= 0 || container.clientHeight <= 0) {
        return;
      }

      if (!framePacing.step(rafNow, container, canvasRectRef.current)) {
        return;
      }

      try {
        // Anchor simulation/interpolation clock to monotonic VSync timestamp (rafNow) to eliminate
        // sub-frame phase jitter, while timing CPU render cost with performance.now().
        const cpuStart = performance.now();
        const renderNow = rafNow > lastFrameTimeMs ? rafNow : lastFrameTimeMs + 0.001;
        lastFrameTimeMs = renderNow;
        const { frame, arenaWidth, arenaHeight } = frameBuilder.buildFrame({
          now: renderNow,
          renderer,
          latestSnapshot: latestStateRef.current,
          consumeLatestSnapshot,
          consumeQueuedSnapshots,
          resColorMap: colorMapRef.current,
          unitConfigs: unitConfigsRef.current,
          mySeatIndex: mySeatIndexRef.current,
          manualControlEnabled: manualControlRef.current,
          flagshipPoseOut: flagshipPoseRef.current,
          netcodeConfig: framePacing.getLastResolvedDisplay()?.values.netcode,
        });

        renderer.render(frame, {
          mode: 'fit',
          arenaWidth,
          arenaHeight,
          padding: {
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
          },
        });
        recordArenaViewportRender(performance.now() - cpuStart);
      } catch (err) {
        const errNow = performance.now();
        if (errNow - lastErrLogMs > 2000) {
          lastErrLogMs = errNow;
          console.error('[SPA VIEWPORT] Render tick error:', err);
        }
      }
    };

    rafId = requestAnimationFrame(renderLoop);

    return () => {
      destroyed = true;
      liveGraphicsRuntime.viewportMounted = false;
      framePacing.cancelOnUnmount();
      rendererRef.current = null;
      canvasRectRef.current = null;
      frameBuilder.onRendererUnmount();
      recordArenaViewportMount(-1);
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.destroy();
    };
  }, [latestStateRef, consumeLatestSnapshot, consumeQueuedSnapshots, rendererMode]);

  // Apply resolutionScale / dprCap / adminConfig changes via lightweight resize instead of tearing down WebGL2 context
  useEffect(() => {
    const renderer = rendererRef.current;
    const container = containerRef.current;
    if (!renderer || !container) return;
    const r = container.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    const w = Math.max(320, Math.floor(r.width));
    const h = Math.max(240, Math.floor(r.height));
    const eff = useDisplayConfigStore.getState().getEffectiveConfig({
      devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
      viewportWidth: w,
      viewportHeight: h,
    });
    liveGraphicsRuntime.activeRenderScale = eff.values.display.effectiveDpr;
    canvasRectRef.current = { left: r.left, top: r.top, width: r.width, height: r.height };
    renderer.resize(w, h);
  }, [resolutionScale, gfxRenderScale, displayUserSettings, displayAdminConfig]);

  // Hide OS cursor during live Flagship virtual-joystick piloting or while Pointer-Locked radial
  // selector hijacks mouse; keep OS cursor visible in unlocked Base Defense fallback so users
  // can see edge position if Pointer Lock is unavailable.
  const hideCanvasCursor =
    manualControlEnabled || (deployControlsEnabled && isRadialOpen && isPointerLocked);
  const canvasCursor = hideCanvasCursor ? 'none' : 'default';

  return (
    <div
      ref={containerRef}
      className="relative flex-1 w-full h-full overflow-hidden bg-slate-950 select-none"
      onContextMenu={handleContextMenu}
    >
      <canvas
        key={rendererMode}
        ref={canvasRef}
        style={{ cursor: canvasCursor }}
        onContextMenu={handleContextMenu}
        onMouseDown={handleCanvasMouseDown}
        onAuxClick={handleCanvasAuxClick}
        onLostPointerCapture={handleCanvasLostPointerCapture}
        onPointerDown={handleCanvasPointerDown}
        className="block w-full h-full"
      />

      {/* Lightweight Client Performance HUD Overlay (showPerfHud) */}
      {showPerfHud && <ArenaPerfHudOverlay />}

      {/* Flagship-Lost Alert & Controls Ribbon */}
      <ArenaReticleOverlay
        deployControlsEnabled={deployControlsEnabled}
        manualControlEnabled={manualControlEnabled}
        selectedSquadLocked={selectedSquadLocked}
        hideControlsRibbon={hideControlsRibbon}
      />

      {/* Directional Single-Bezel Squad Deployment Selector (Hold RMB) */}
      <ArenaRadialDeployWheel
        isOpen={isRadialOpen}
        anchorPoint={radialAnchor}
        followFlagship={manualControlEnabled}
        latestStateRef={latestStateRef}
        flagshipPoseRef={flagshipPoseRef}
        canvasRectRef={canvasRectRef}
        mySeatIndex={mySeatIndex}
        activeBattalion={activeBattalion}
        slots={radialSlots}
        hoveredQuadrant={hoveredQuadrant}
        deployCooldown={deployCooldown}
        deployErrorFlashNonce={deployErrorFlashNonce}
        recentDeploySlot={recentDeploySlot}
      />

      {/* Flagship Battalion Swap Indicator ("I" / "II") */}
      <FlagshipBattalionPopup
        activeBattalion={activeBattalion}
        deployControlsEnabled={deployControlsEnabled}
        latestStateRef={latestStateRef}
        flagshipPoseRef={flagshipPoseRef}
        canvasRectRef={canvasRectRef}
        mySeatIndex={mySeatIndex}
      />
    </div>
  );
});
ArenaViewport.displayName = 'ArenaViewport';
