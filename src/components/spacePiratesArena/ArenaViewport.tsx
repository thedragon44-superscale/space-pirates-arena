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
import { ArenaReticleOverlay, getAimDotCursor } from './viewport/ArenaReticleOverlay';
import { type ArenaFrameBuilder, createArenaFrameBuilder } from './viewport/buildArenaFrame';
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
  /** Currently highlighted squad slot (1..8) for mouse-wheel selection & pill accent color */
  selectedSquadSlot?: number;
  /** Display name of the currently highlighted squad shown inside the reticle pill */
  selectedSquadName?: string;
  /** Deploy cost ($) of the currently highlighted squad shown inside the reticle pill */
  selectedSquadCost?: number;
  /** Whether the currently highlighted squad can be deployed right now */
  selectedSquadAffordable?: boolean;
  /** True when active ship count + squad size exceeds seat unit cap */
  selectedSquadCapBlocked?: boolean;
  /** True when deploy is locked due to flagship loss */
  selectedSquadLocked?: boolean;
  /** Currently active battalion (1 = squad-colored border, 2 = black outline on pill) */
  activeBattalion?: 1 | 2;
  /** True when mouse-wheel squad highlight, middle-click battalion toggle, and right-click deploy are active */
  deployControlsEnabled?: boolean;
  onScrollSquad?: (delta: 1 | -1) => void;
  onToggleBattalion?: () => void;
  onRightClickDeploy?: () => void;
  /** Optional deploy cooldown progress (0..1 remaining) mirrored on the cursor reticle */
  deployCooldownProgress?: number;
  /** Optional incoming harvester cargo ($) mirrored on the cursor reticle */
  incomingFunds?: number;
  /** Incrementing nonce to trigger a brief red blocked-deploy flash on the cursor reticle */
  deployErrorFlashNonce?: number;
}

export const ArenaViewport: React.FC<ArenaViewportProps> = React.memo(({
  latestStateRef,
  consumeLatestSnapshot,
  consumeQueuedSnapshots,
  resources,
  units: unitConfigs,
  mySeatIndex = -1,
  manualControlEnabled = false,
  onFlagshipAimChange,
  selectedSquadSlot = 1,
  selectedSquadName = '',
  selectedSquadCost = 0,
  selectedSquadAffordable = false,
  selectedSquadCapBlocked = false,
  selectedSquadLocked = false,
  activeBattalion = 1,
  deployControlsEnabled = false,
  onScrollSquad,
  onToggleBattalion,
  onRightClickDeploy,
  deployCooldownProgress = 0,
  incomingFunds = 0,
  deployErrorFlashNonce = 0,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pillRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<ViewportRenderer | null>(null);
  const canvasRectRef = useRef<CanvasRect | null>(null);
  const frameBuilderRef = useRef<ArenaFrameBuilder | null>(null);
  if (frameBuilderRef.current === null) {
    frameBuilderRef.current = createArenaFrameBuilder();
  }

  const rendererMode = useSettingsStore((s) => s.rendererMode);
  const matchHudSide = useSettingsStore((s) => s.matchHudSide);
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
    handleContextMenu,
    handleCanvasMouseDown,
    handleCanvasAuxClick,
    handleCanvasLostPointerCapture,
    handleCanvasPointerDown,
  } = useArenaViewportInputs({
    containerRef,
    canvasRef,
    pillRef,
    canvasRectRef,
    latestStateRef,
    manualControlEnabled,
    onFlagshipAimChange,
    deployControlsEnabled,
    onScrollSquad,
    onToggleBattalion,
    onRightClickDeploy,
    selectedSquadSlot,
    selectedSquadName,
    selectedSquadCost,
    selectedSquadAffordable,
    selectedSquadCapBlocked,
    selectedSquadLocked,
    activeBattalion,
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

  // Re-sync cached canvasRectRef whenever HUD side flips (flex-row <-> flex-row-reverse shifts left offset without resizing width/height)
  useEffect(() => {
    const refreshRect = () => {
      const container = containerRef.current;
      if (!container) return;
      const r = container.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) {
        canvasRectRef.current = null;
        return;
      }
      canvasRectRef.current = { left: r.left, top: r.top, width: r.width, height: r.height };
    };
    refreshRect();
    const raf = requestAnimationFrame(refreshRect);
    return () => cancelAnimationFrame(raf);
  }, [matchHudSide]);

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

  const canvasCursor = deployControlsEnabled
    ? getAimDotCursor(selectedSquadSlot, activeBattalion)
    : 'crosshair';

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

      {/* Squad Reticle Pill & Controls Ribbon */}
      <ArenaReticleOverlay
        pillRef={pillRef}
        deployControlsEnabled={deployControlsEnabled}
        manualControlEnabled={manualControlEnabled}
        selectedSquadSlot={selectedSquadSlot}
        selectedSquadName={selectedSquadName}
        selectedSquadCost={selectedSquadCost}
        selectedSquadAffordable={selectedSquadAffordable}
        selectedSquadCapBlocked={selectedSquadCapBlocked}
        selectedSquadLocked={selectedSquadLocked}
        activeBattalion={activeBattalion}
        deployCooldownProgress={deployCooldownProgress}
        incomingFunds={incomingFunds}
        deployErrorFlashNonce={deployErrorFlashNonce}
      />
    </div>
  );
});
ArenaViewport.displayName = 'ArenaViewport';
