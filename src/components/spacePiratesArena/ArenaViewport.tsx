// src/components/spacePiratesArena/ArenaViewport.tsx
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ARENA_SEAT_COLORS,
  CARDINAL_SEATS,
  getDefaultCornerAnchors,
} from '../../config/arenaSeats';
import { useDisplayConfigStore } from '../../config/displayConfigResolver';
import {
  type RenderScale,
  liveGraphicsRuntime,
  useGraphicsConfigStore,
} from '../../config/graphicsConfig';
import { getSeatPaletteColors, useSettingsStore } from '../../config/settingsStore';
import { CombatAudioBridge } from '../../audio/combatAudioBridge';
import type { SPAQueuedSnapshot } from '../../hooks/useSpacePiratesArenaSocket';
import {
  ArenaEventKind,
  FlagshipNavMode,
  MatchPhase,
  ResourceType,
  SPAServerStateSnapshot,
  SPAUnitSnapshot,
  SeatKind,
} from '../../parsers/spacePiratesArenaCodec';
import {
  SPAResource,
  SPAUnitConfig,
  resolveArenaUnitSizePx,
} from '../../services/spaService';
import {
  getLatestWsReceiptMs,
  recordArenaViewportMount,
  recordArenaViewportRender,
  recordInterpolationStats,
} from '../../services/diagnosticsCollector';
import { createViewportRenderer } from '../../renderer/createRenderer';
import { screenToWorld } from '../../renderer/viewportCamera';
import {
  InterpolationSnapshot,
  InterpolationTelemetryOut,
  ServerClockJitterTracker,
  getInterpolatedUnitById,
  getInterpolatedUnits,
} from '../../renderer/interpolation';
import { getUnitSpriteSize } from '../../renderer/spriteRegistry';
import type { GlowColor } from '../../renderer/vfxSprites';
import { DEFAULT_CARGO_BOX_COLOR, resolveCargoBoxColor } from '../../renderer/cargoBoxVector';
import { SQUAD_COLORS } from '../../utils/groupingColors';
import type {
  RenderBeacon,
  RenderCargoBox,
  RenderCryoCloud,
  RenderFloatingText,
  RenderLegacyRock,
  RenderProjectile,
  RenderUnit,
  RenderUnitLabel,
  ViewportFrameState,
  ViewportRenderer,
} from '../../renderer/viewportRenderer';

export { ARENA_SEAT_COLORS };

const SEAT_PLUME_COLORS: readonly GlowColor[] = CARDINAL_SEATS.map((s) => s.plumeColor);
const AUTO_TUNE_CANDIDATES: readonly RenderScale[] = [1.0, 0.85, 0.75, 0.65, 0.5];
const AUTO_TUNE_STEP_MS = 600; // 5 steps * 600ms = 3.0s live benchmark

const ArenaPerfHudOverlay: React.FC = React.memo(() => {
  const [snap, setSnap] = useState(() => ({
    fps: 0,
    avgFrameMs: 0,
    activeScale: liveGraphicsRuntime.activeRenderScale,
    targetScale: useGraphicsConfigStore.getState().config.renderScale,
    p95GapMs: 0,
    delayMs: liveGraphicsRuntime.effectiveRenderDelayMs,
    netMode: useGraphicsConfigStore.getState().config.netSmoothing,
  }));

  useEffect(() => {
    const id = window.setInterval(() => {
      const cfg = useGraphicsConfigStore.getState().config;
      setSnap({
        fps: Math.round(liveGraphicsRuntime.fps),
        avgFrameMs: Math.round(liveGraphicsRuntime.avgFrameMs * 10) / 10,
        activeScale: Math.round(liveGraphicsRuntime.activeRenderScale * 100) / 100,
        targetScale: cfg.renderScale,
        p95GapMs: Math.round(liveGraphicsRuntime.arrivalGapP95Ms),
        delayMs: Math.round(liveGraphicsRuntime.effectiveRenderDelayMs),
        netMode: cfg.netSmoothing,
      });
    }, 250);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div
      aria-label="Performance Telemetry Overlay"
      className="pointer-events-none absolute top-2.5 left-2.5 z-20 bg-[#06070a]/90 border-2 border-[#2b3040] px-2.5 py-1.5 shadow-[3px_3px_0px_#000000] font-mono text-[10px] leading-tight text-[#f4f5f0] spa-tabular flex items-center gap-3"
    >
      <span>
        <strong className={snap.fps >= 55 ? 'text-[#22f59e]' : snap.fps >= 30 ? 'text-[#ffb000]' : 'text-[#ff3b5c]'}>
          {snap.fps}
        </strong>{' '}
        <span className="text-[#9aa3b5]">FPS</span>
      </span>
      <span>
        <strong className="text-[#00e5ff]">{snap.avgFrameMs.toFixed(1)}</strong>
        <span className="text-[#9aa3b5]">ms</span>
      </span>
      <span>
        <span className="text-[#9aa3b5]">SCALE </span>
        <strong className={snap.activeScale < snap.targetScale ? 'text-[#ffb000]' : 'text-[#f4f5f0]'}>
          {snap.activeScale.toFixed(2)}x
        </strong>
      </span>
      <span>
        <span className="text-[#9aa3b5]">WS p95 </span>
        <strong className="text-[#00e5ff]">{snap.p95GapMs}ms</strong>
      </span>
      <span>
        <span className="text-[#9aa3b5]">DELAY </span>
        <strong className="text-[#22f59e]">{snap.delayMs}ms</strong>
        <span className="text-[#5c6475] uppercase ml-1">[{snap.netMode === 'high_jitter' ? 'JITTER' : snap.netMode}]</span>
      </span>
    </div>
  );
});
ArenaPerfHudOverlay.displayName = 'ArenaPerfHudOverlay';

const aimDotCursorCache = new Map<string, string>();

/**
 * Generates a crisp 16x16 hardware-cursor aiming dot centered at hotspot (8, 8)
 * colored to match the currently highlighted squad, keeping 0ms aiming precision
 * while the GPU-composited squad pill floats cleanly beneath it.
 */
function getAimDotCursor(squadSlot: number, battalion: 1 | 2): string {
  const spec = SQUAD_COLORS[squadSlot] || SQUAD_COLORS[battalion === 2 ? 5 : 1];
  const hex = spec.hex;
  const key = `${battalion}:${hex}`;
  const cached = aimDotCursorCache.get(key);
  if (cached) return cached;

  const ringStroke = battalion === 2 ? '#000000' : 'rgba(2,6,23,0.85)';
  const outerRim =
    battalion === 2
      ? `<circle cx="8" cy="8" r="5.6" fill="none" stroke="rgba(255,255,255,0.6)" stroke-width="1"/>`
      : '';
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">` +
    outerRim +
    `<circle cx="8" cy="8" r="4.4" fill="${ringStroke}"/>` +
    `<circle cx="8" cy="8" r="3.0" fill="${hex}"/>` +
    `<circle cx="8" cy="8" r="1.2" fill="#ffffff"/>` +
    `</svg>`;

  const cursorUrl = `url("data:image/svg+xml,${encodeURIComponent(svg)}") 8 8, crosshair`;
  aimDotCursorCache.set(key, cursorUrl);
  return cursorUrl;
}

export interface ArenaViewportProps {
  latestStateRef: React.MutableRefObject<SPAServerStateSnapshot | null>;
  consumeLatestSnapshot?: () => SPAServerStateSnapshot | null;
  consumeQueuedSnapshots?: () => readonly SPAQueuedSnapshot[];
  resources: Record<string, SPAResource>;
  units?: Record<string, SPAUnitConfig>;
  mySeatIndex?: number;
  manualControlEnabled?: boolean;
  onFlagshipAimChange?: (aimX: number, aimY: number, isFiring: boolean, immediate?: boolean) => void;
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
}

interface FloatingArenaPopup {
  eventId: number;
  x: number;
  y: number;
  text: string;
  color: string;
  fontSize: number;
  durationMs: number;
  bornMs: number;
}

function getArenaSpriteSize(
  u: SPAUnitSnapshot,
  unitConfigs?: Record<string, SPAUnitConfig>
): number {
  const cfg = unitConfigs?.[u.unitType];
  if (cfg && typeof cfg.unitSizePx === 'number' && cfg.unitSizePx > 0) {
    return resolveArenaUnitSizePx(u.unitType, cfg.unitSizePx, u.isBase, cfg.weightClass);
  }
  if (u.isBase) {
    const baseCfg = unitConfigs?.['corner_base'];
    if (baseCfg && baseCfg.unitSizePx > 0) {
      return resolveArenaUnitSizePx('corner_base', baseCfg.unitSizePx, true, baseCfg.weightClass);
    }
    return 118;
  }
  switch (u.unitType) {
    case 'viper_interceptor':
      return 46;
    case 'assault_gunship':
    case 'lancer_corvette':
      return 56;
    case 'cryo_flak':
    case 'command_escort':
    case 'mining_barge':
    case 'plasma_skimmer':
      return 62;
    case 'grav_extractor':
    case 'torpedo_bomber':
      return 72;
    case 'battalion_command_ship':
    case 'flagship':
      return 90;
    default:
      return getUnitSpriteSize(u.unitType);
  }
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
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pillRef = useRef<HTMLDivElement | null>(null);
  const pointerLocalRef = useRef<{ x: number; y: number; inside: boolean }>({
    x: 0,
    y: 0,
    inside: false,
  });
  const rendererRef = useRef<ViewportRenderer | null>(null);
  const canvasRectRef = useRef<{ left: number; top: number; width: number; height: number } | null>(null);
  const isFiringRef = useRef<boolean>(false);
  const lastAimRef = useRef<{ x: number; y: number; valid: boolean }>({ x: 0, y: 0, valid: false });
  const manualControlRef = useRef<boolean>(manualControlEnabled);
  manualControlRef.current = manualControlEnabled;
  const onAimChangeRef = useRef(onFlagshipAimChange);
  onAimChangeRef.current = onFlagshipAimChange;
  const deployControlsRef = useRef<boolean>(deployControlsEnabled);
  deployControlsRef.current = deployControlsEnabled;
  const onScrollSquadRef = useRef(onScrollSquad);
  onScrollSquadRef.current = onScrollSquad;
  const onToggleBattalionRef = useRef(onToggleBattalion);
  onToggleBattalionRef.current = onToggleBattalion;
  const onRightClickDeployRef = useRef(onRightClickDeploy);
  onRightClickDeployRef.current = onRightClickDeploy;
  const lastWheelStepMsRef = useRef<number>(0);
  const seenEventIdsRef = useRef<Set<number>>(new Set());
  const activePopupsRef = useRef<FloatingArenaPopup[]>([]);
  const unitHistoryRef = useRef<InterpolationSnapshot<SPAUnitSnapshot>[]>([]);
  const clockTrackerRef = useRef<ServerClockJitterTracker>(new ServerClockJitterTracker());
  const combatAudioRef = useRef<CombatAudioBridge>(new CombatAudioBridge());
  const lastSnapTickRef = useRef<number>(-1);
  const lastRoundRef = useRef<number>(-1);
  const lastSnapTimeRef = useRef<number>(0);
  const rendererMode = useSettingsStore((s) => s.rendererMode);
  const resolutionScale = useSettingsStore((s) => s.resolutionScale);
  const gfxRenderScale = useGraphicsConfigStore((s) => s.config.renderScale);
  const displayUserSettings = useDisplayConfigStore((s) => s.userSettings);
  const displayAdminConfig = useDisplayConfigStore((s) => s.adminConfig);
  const showPerfHud = useGraphicsConfigStore((s) => s.config.showPerfHud);
  const showMatchControlsRibbon = useSettingsStore((s) => s.showMatchControlsRibbon);
  const setSetting = useSettingsStore((s) => s.setSetting);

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

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    let destroyed = false;
    let rafId = 0;
    let lastErrLogMs = 0;
    let lastEnvSyncVersion = -1;
    let lastEnvColorRef: Record<number, string> | null = null;
    const interpTelemetry: InterpolationTelemetryOut = { starved: false, overshootMs: 0 };

    // Zero-allocation frame-pacing, 120-frame ring buffer, dynamic resolution & 3s Auto-Tune state
    const frameRing = new Float32Array(120);
    let frameRingHead = 0;
    let frameRingCount = 0;
    let frameRingSum = 0;
    let lastRenderMs = 0;
    let currentDynScale: number = useGraphicsConfigStore.getState().config.renderScale;
    let lastCfgScale: number = useGraphicsConfigStore.getState().config.renderScale;
    let slowSinceMs = 0;
    let fastSinceMs = 0;

    let tuneActive = false;
    let tuneStepIdx = 0;
    let tuneStepStartMs = 0;
    let tuneStepSumMs = 0;
    let tuneStepFrames = 0;
    let tuneBestScale: RenderScale | null = null;
    let tuneBestAvgMs = 999;
    let tunePrevScale: RenderScale = useGraphicsConfigStore.getState().config.renderScale;

    unitHistoryRef.current = [];
    clockTrackerRef.current.reset();
    lastSnapTickRef.current = -1;
    lastSnapTimeRef.current = performance.now();

    const renderer: ViewportRenderer = createViewportRenderer();
    renderer.init(canvas, { backgroundColor: '#050811' });
    rendererRef.current = renderer;
    const detectedScale: RenderScale = useGraphicsConfigStore.getState().config.renderScale;
    currentDynScale = detectedScale;
    lastCfgScale = detectedScale;
    liveGraphicsRuntime.activeRenderScale = detectedScale;
    liveGraphicsRuntime.viewportMounted = true;
    recordArenaViewportMount(1);

    const syncSize = () => {
      if (destroyed) return;
      const r = container.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) {
        canvasRectRef.current = null;
        return;
      }
      canvasRectRef.current = { left: r.left, top: r.top, width: r.width, height: r.height };
      renderer.resize(Math.max(320, Math.floor(r.width)), Math.max(240, Math.floor(r.height)));
    };
    syncSize();
    const resizeObserver = new ResizeObserver(syncSize);
    resizeObserver.observe(container);

    const renderLoop = (rafNow: number) => {
      if (destroyed) return;
      rafId = requestAnimationFrame(renderLoop);

      // Pause 60Hz WebGL2/Canvas2D work when hidden (display: none) behind overlays
      if (container.clientWidth <= 0 || container.clientHeight <= 0) {
        return;
      }

      const gfxStore = useGraphicsConfigStore.getState();
      const gfxCfg = gfxStore.config;

      // Frame cap pacing (skip render tick when under interval threshold; bypassed during active Auto-Tune)
      if (!tuneActive && lastRenderMs > 0) {
        const elapsedSinceRender = rafNow - lastRenderMs;
        if (gfxCfg.frameCap === 60 && elapsedSinceRender < 15.8) {
          return;
        }
        if (gfxCfg.frameCap === 30 && elapsedSinceRender < 32.5) {
          return;
        }
      }

      const frameIntervalMs = lastRenderMs > 0 ? Math.min(250, Math.max(0.5, rafNow - lastRenderMs)) : 16.67;
      lastRenderMs = rafNow;

      // Update pre-allocated 120-frame ring buffer (zero allocations)
      if (frameRingCount === 120) {
        frameRingSum -= frameRing[frameRingHead];
      } else {
        frameRingCount++;
      }
      frameRing[frameRingHead] = frameIntervalMs;
      frameRingSum += frameIntervalMs;
      frameRingHead = (frameRingHead + 1) % 120;
      const avgFrameMs = frameRingCount > 0 ? frameRingSum / frameRingCount : frameIntervalMs;

      liveGraphicsRuntime.lastFrameMs = frameIntervalMs;
      liveGraphicsRuntime.avgFrameMs = avgFrameMs;
      liveGraphicsRuntime.fps = avgFrameMs > 0 ? 1000 / avgFrameMs : 0;

      // 3-second Auto-Tune live GPU benchmark driver
      if (liveGraphicsRuntime.autoTuneRequested && !tuneActive) {
        liveGraphicsRuntime.autoTuneRequested = false;
        liveGraphicsRuntime.autoTuneActive = true;
        tuneActive = true;
        tuneStepIdx = 0;
        tuneStepStartMs = rafNow;
        tuneStepSumMs = 0;
        tuneStepFrames = 0;
        tuneBestScale = null;
        tuneBestAvgMs = 999;
        tunePrevScale = gfxCfg.renderScale;
        currentDynScale = AUTO_TUNE_CANDIDATES[0];
        liveGraphicsRuntime.activeRenderScale = currentDynScale;
      }

      if (tuneActive) {
        const stepElapsed = rafNow - tuneStepStartMs;
        // Skip first 2 frames after scale change so backbuffer resize settles
        if (stepElapsed > 50) {
          tuneStepSumMs += frameIntervalMs;
          tuneStepFrames++;
        }
        if (stepElapsed >= AUTO_TUNE_STEP_MS) {
          const stepAvg = tuneStepFrames > 0 ? tuneStepSumMs / tuneStepFrames : frameIntervalMs;
          const testedScale = AUTO_TUNE_CANDIDATES[tuneStepIdx];
          if (tuneBestScale === null && stepAvg < 16.0) {
            tuneBestScale = testedScale;
            tuneBestAvgMs = stepAvg;
          }
          tuneStepIdx++;
          if (tuneStepIdx >= AUTO_TUNE_CANDIDATES.length) {
            tuneActive = false;
            const chosen: RenderScale = tuneBestScale ?? 0.5;
            const summary =
              tuneBestScale !== null
                ? `Auto-Tune applied ${chosen}x (${tuneBestAvgMs.toFixed(1)}ms avg).`
                : `Auto-Tune applied ${chosen}x (lowest scale for max headroom).`;
            currentDynScale = chosen;
            lastCfgScale = chosen;
            liveGraphicsRuntime.activeRenderScale = chosen;
            gfxStore.finishAutoTune(chosen, summary);
          } else {
            tuneStepStartMs = rafNow;
            tuneStepSumMs = 0;
            tuneStepFrames = 0;
            currentDynScale = AUTO_TUNE_CANDIDATES[tuneStepIdx];
            liveGraphicsRuntime.activeRenderScale = currentDynScale;
          }
        }
      } else {
        // Dynamic Resolution Stepper driven by effectiveConfig.drs / autoResolutionScale
        const displayStore = useDisplayConfigStore.getState();
        const rectNow = canvasRectRef.current;
        const resolvedDisplay = displayStore.getEffectiveConfig({
          devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
          viewportWidth: rectNow?.width || container.clientWidth || 1280,
          viewportHeight: rectNow?.height || container.clientHeight || 720,
        });
        const drsCfg = resolvedDisplay.values.drs;
        const drsActive =
          drsCfg.enabled ||
          resolvedDisplay.values.display.autoResolutionScale ||
          gfxCfg.dynamicResolution;
        const baseTargetScale = resolvedDisplay.values.display.resolutionScale;
        const fpsCap = resolvedDisplay.values.display.targetFpsCap;

        if (Math.abs(baseTargetScale - lastCfgScale) > 0.001) {
          lastCfgScale = baseTargetScale;
          currentDynScale = baseTargetScale;
          slowSinceMs = 0;
          fastSinceMs = 0;
          displayStore.setDrsState({ active: drsActive, currentScale: null });
          liveGraphicsRuntime.activeRenderScale = resolvedDisplay.values.display.effectiveDpr;
        }

        if (drsActive && fpsCap !== 30 && gfxCfg.frameCap !== 30) {
          const sampleWindow = Math.max(5, Math.min(120, drsCfg.sampleWindowFrames || 30));
          const targetFrameMs = drsCfg.targetFrameMs || 25.0;
          const cooldownMs = drsCfg.cooldownMs || 1200;
          if (frameRingCount >= sampleWindow && avgFrameMs > targetFrameMs && currentDynScale > drsCfg.minScale) {
            fastSinceMs = 0;
            if (slowSinceMs === 0) {
              slowSinceMs = rafNow;
            } else if (rafNow - slowSinceMs >= cooldownMs) {
              currentDynScale = Math.max(
                drsCfg.minScale,
                Math.round((currentDynScale - drsCfg.stepDown) * 100) / 100
              );
              slowSinceMs = rafNow;
              displayStore.setDrsState({ active: true, currentScale: currentDynScale });
              liveGraphicsRuntime.activeRenderScale = currentDynScale;
            }
          } else if (
            frameRingCount >= sampleWindow &&
            avgFrameMs < targetFrameMs * 0.72 &&
            currentDynScale < Math.min(baseTargetScale, drsCfg.maxScale)
          ) {
            slowSinceMs = 0;
            if (fastSinceMs === 0) {
              fastSinceMs = rafNow;
            } else if (rafNow - fastSinceMs >= cooldownMs * 2) {
              currentDynScale = Math.min(
                Math.min(baseTargetScale, drsCfg.maxScale),
                Math.round((currentDynScale + drsCfg.stepUp) * 100) / 100
              );
              fastSinceMs = rafNow;
              displayStore.setDrsState({ active: true, currentScale: currentDynScale });
              liveGraphicsRuntime.activeRenderScale = currentDynScale;
            }
          } else {
            slowSinceMs = 0;
            fastSinceMs = 0;
          }
        } else {
          if (currentDynScale !== baseTargetScale) {
            currentDynScale = baseTargetScale;
            slowSinceMs = 0;
            fastSinceMs = 0;
          }
          displayStore.setDrsState({ active: false, currentScale: null });
          liveGraphicsRuntime.activeRenderScale = resolvedDisplay.values.display.effectiveDpr;
        }
      }

      try {
        const now = performance.now();
        const queued = consumeQueuedSnapshots ? consumeQueuedSnapshots() : null;
        const snap =
          queued && queued.length > 0
            ? queued[queued.length - 1].snapshot
            : consumeQueuedSnapshots
            ? latestStateRef.current
            : consumeLatestSnapshot
            ? consumeLatestSnapshot()
            : latestStateRef.current;
        const arenaW = snap && snap.arenaWidth > 0 ? snap.arenaWidth : 3200;
        const arenaH = snap && snap.arenaHeight > 0 ? snap.arenaHeight : 1800;
        const resColorMap = colorMapRef.current;

        // Clear transient popups & interpolation history when a new rematch round starts
        if (snap && snap.roundNumber !== lastRoundRef.current) {
          lastRoundRef.current = snap.roundNumber;
          seenEventIdsRef.current.clear();
          activePopupsRef.current = [];
          unitHistoryRef.current = [];
          clockTrackerRef.current.reset();
        } else if (snap && snap.phase === MatchPhase.Countdown && activePopupsRef.current.length > 0) {
          activePopupsRef.current = [];
        }

        // 1. Authoritative Map-Driven Seat Anchor Beacons (active/configured seats only)
        const settingsState = useSettingsStore.getState();
        const seatColors = getSeatPaletteColors(settingsState.seatColorPalette);
        const activeMySeat = mySeatIndexRef.current;
        const resolveSeatFaction = (seatIdx: number): 'player' | 'enemy' | 'neutral' => {
          if (activeMySeat < 0 || seatIdx < 0) return 'neutral';
          return seatIdx === activeMySeat ? 'player' : 'enemy';
        };

        const margin = snap && snap.cornerBaseMargin >= 80 ? snap.cornerBaseMargin : 175;
        const defaultAnchors = getDefaultCornerAnchors(arenaW, arenaH, margin);
        const beacons: RenderBeacon[] = [];
        if (snap) {
          for (let idx = 0; idx < snap.seats.length; idx++) {
            const seat = snap.seats[idx];
            if (!seat || seat.kind === SeatKind.Closed || (!seat.occupied && !seat.eliminated)) {
              continue;
            }
            const seatIdx = seat.seatIndex >= 0 ? seat.seatIndex : idx;
            const fallback = defaultAnchors[seatIdx] ?? defaultAnchors[0];
            const hasAuthoritativeAnchor =
              seat.anchorPos && (seat.anchorPos.x > 0 || seat.anchorPos.y > 0);
            const ax = hasAuthoritativeAnchor ? seat.anchorPos.x : fallback.x;
            const ay = hasAuthoritativeAnchor ? seat.anchorPos.y : fallback.y;
            const seatColor = seatColors[seatIdx] ?? '#38bdf8';
            beacons.push({
              x: ax,
              y: ay,
              radius: 78,
              color: seat.eliminated ? '#475569' : seatColor,
              occupied: seat.occupied && !seat.eliminated,
              label: seat.username || `SEAT ${seatIdx + 1}`,
            });
          }
        }

        const legacyRocks: RenderLegacyRock[] = [];
        const cargoBoxes: RenderCargoBox[] = [];
        const cryoClouds: RenderCryoCloud[] = [];
        const projectiles: RenderProjectile[] = [];
        const units: RenderUnit[] = [];
        const floatingTexts: RenderFloatingText[] = [];

        if (snap) {
          // 2. Universal Environment Objects (only sync into GPU cache when envVersion or resource colors change)
          const envVer = snap.envVersion ?? snap.tick;
          if (envVer !== lastEnvSyncVersion || resColorMap !== lastEnvColorRef) {
            lastEnvSyncVersion = envVer;
            lastEnvColorRef = resColorMap;
            renderer.setEnvObjects(snap.envObjects, resColorMap);
          }

          // 3. Stealable Cargo Drops (rendered as 3D isometric vector cubes + amount label)
          for (let i = 0; i < snap.cargoDrops.length; i++) {
            const drop = snap.cargoDrops[i];
            const color = resolveCargoBoxColor(drop);
            const secLeft = Math.ceil(drop.remainingTicks / 60);
            cargoBoxes.push({
              id: drop.id,
              x: drop.pos.x,
              y: drop.pos.y,
              size: 18,
              color,
            });
            floatingTexts.push({
              text: `CARGO $${drop.amount} (${secLeft}s)`,
              x: drop.pos.x,
              y: drop.pos.y - 30,
              color,
              fontSize: 13,
              alpha: 0.95,
            });
          }

          // 4. Cryo Clouds
          for (let i = 0; i < snap.cryoClouds.length; i++) {
            const cl = snap.cryoClouds[i];
            const ratio =
              cl.maxTicks > 0 ? Math.max(0, Math.min(1, cl.remainingTicks / cl.maxTicks)) : 0.5;
            cryoClouds.push({
              id: cl.id,
              x: cl.pos.x,
              y: cl.pos.y,
              radius: cl.radius,
              ratio,
              faction: resolveSeatFaction(cl.seatIndex),
            });
          }

          // Authoritative server-tick clock & adaptive jitter tracking for smooth unit/projectile motion
          const clockTracker = clockTrackerRef.current;
          if (queued && queued.length > 0) {
            for (let qi = 0; qi < queued.length; qi++) {
              const qSnap = queued[qi].snapshot;
              if (qSnap.roundNumber !== snap.roundNumber || qSnap.tick === lastSnapTickRef.current) {
                continue;
              }
              const qArenaW = qSnap.arenaWidth > 0 ? qSnap.arenaWidth : arenaW;
              const sample = clockTracker.recordSnapshot(
                qSnap.tick,
                queued[qi].receivedAtMs,
                now,
                qSnap.phase === MatchPhase.Active
              );
              if (sample.resetHistory) {
                unitHistoryRef.current = [];
              }
              combatAudioRef.current.ingestSnapshot(
                qSnap,
                qArenaW,
                mySeatIndexRef.current,
                now,
                sample.resetHistory
              );
              lastSnapTickRef.current = qSnap.tick;
              lastSnapTimeRef.current = sample.snapshotTs;
              unitHistoryRef.current.push({ timestamp: sample.snapshotTs, units: qSnap.units });
              if (unitHistoryRef.current.length > 24) {
                unitHistoryRef.current.shift();
              }
            }
          } else if (snap.tick !== lastSnapTickRef.current) {
            const sample = clockTracker.recordSnapshot(
              snap.tick,
              getLatestWsReceiptMs(),
              now,
              snap.phase === MatchPhase.Active
            );
            if (sample.resetHistory) {
              unitHistoryRef.current = [];
            }
            combatAudioRef.current.ingestSnapshot(
              snap,
              arenaW,
              mySeatIndexRef.current,
              now,
              sample.resetHistory
            );
            lastSnapTickRef.current = snap.tick;
            lastSnapTimeRef.current = sample.snapshotTs;
            unitHistoryRef.current.push({ timestamp: sample.snapshotTs, units: snap.units });
            if (unitHistoryRef.current.length > 24) {
              unitHistoryRef.current.shift();
            }
          }
          const effectiveNetcode =
            useDisplayConfigStore.getState().getEffectiveConfig().values.netcode;
          const adaptiveRenderDelay = effectiveNetcode.adaptiveRenderDelay;
          const effectiveRenderDelay = clockTracker.getResolvedRenderDelayMs(
            effectiveNetcode.renderDelayMs,
            adaptiveRenderDelay,
            now,
            effectiveNetcode.minRenderDelayMs,
            effectiveNetcode.maxRenderDelayMs
          );
          liveGraphicsRuntime.arrivalGapP95Ms = clockTracker.getArrivalGapP95Ms();
          liveGraphicsRuntime.effectiveRenderDelayMs = effectiveRenderDelay;
          const ownProjLeadTicks = Math.min(
            2.0,
            Math.max(0, (now - Math.min(20, effectiveRenderDelay) - lastSnapTimeRef.current) * 0.06)
          );
          const fleetProjLeadTicks = Math.min(
            1.5,
            Math.max(0, (now - Math.min(40, effectiveRenderDelay) - lastSnapTimeRef.current) * 0.06)
          );

          // 5. Projectiles
          for (let i = 0; i < snap.projectiles.length; i++) {
            const p = snap.projectiles[i];
            const color = seatColors[p.seatIndex] ?? '#38bdf8';
            const kind: RenderProjectile['kind'] =
              p.projType === 'cryo'
                ? 'cryo'
                : p.projType === 'torpedo'
                ? 'torpedo'
                : p.projType === 'railgun'
                ? 'railgun'
                : p.projType === 'rotary'
                ? 'rotary'
                : p.projType === 'ion'
                ? 'ion'
                : 'laser';
            const projLeadTicks =
              manualControlRef.current && activeMySeat >= 0 && p.seatIndex === activeMySeat
                ? ownProjLeadTicks
                : fleetProjLeadTicks;
            projectiles.push({
              x: p.pos.x + p.vel.x * projLeadTicks,
              y: p.pos.y + p.vel.y * projLeadTicks,
              vx: p.vel.x,
              vy: p.vel.y,
              kind,
              color,
              radius: kind === 'torpedo' ? 4.2 : 3.2,
              faction: resolveSeatFaction(p.seatIndex),
              cosmeticKitId: p.cosmeticKitId || 0,
            });
          }

          // 6. Units (Corner Bases + Mobile Ships)
          interpTelemetry.starved = false;
          interpTelemetry.overshootMs = 0;
          const renderUnits =
            unitHistoryRef.current.length > 0
              ? getInterpolatedUnits(
                  unitHistoryRef.current,
                  now,
                  true,
                  effectiveRenderDelay,
                  interpTelemetry,
                  effectiveNetcode.maxExtrapolationMs
                )
              : snap.units;
          const isActiveCombat = snap.phase === MatchPhase.Active;
          recordInterpolationStats(
            effectiveRenderDelay,
            adaptiveRenderDelay,
            isActiveCombat && interpTelemetry.starved,
            interpTelemetry.overshootMs
          );

          for (let i = 0; i < renderUnits.length; i++) {
            const u = renderUnits[i];
            const seatColor = seatColors[u.seatIndex] ?? '#38bdf8';
            const unitSeat = snap.seats[u.seatIndex];
            const size = getArenaSpriteSize(u, unitConfigsRef.current);
            const halfR = size * 0.48;
            const labels: RenderUnitLabel[] = [];

            const isMobileFlagship = u.isBase && u.unitType === 'flagship';
            let ux = u.pos.x;
            let uy = u.pos.y;
            let uAngle = u.angle;
            // Use low-latency broadcast-matched interpolation (24..48ms + bounded velocity dead-reckoning)
            // for the human player's own piloted flagship so WASD/mouse steering is both responsive and stutter-free.
            if (
              isMobileFlagship &&
              manualControlRef.current &&
              activeMySeat >= 0 &&
              u.seatIndex === activeMySeat &&
              unitHistoryRef.current.length > 0
            ) {
              const flagshipDelayMs = Math.min(
                effectiveRenderDelay,
                Math.max(24, Math.min(48, clockTracker.getObservedBroadcastGapMs() + 6))
              );
              const fastPose = getInterpolatedUnitById(
                unitHistoryRef.current,
                u.id,
                now,
                flagshipDelayMs
              );
              if (fastPose) {
                ux = fastPose.x;
                uy = fastPose.y;
                uAngle = fastPose.angle;
              }
            }
            if (u.isBase) {
              const hpPct =
                u.hullBase > 0 ? Math.max(0, Math.round((u.unifiedHull / u.hullBase) * 100)) : 0;
              const shPct =
                u.shieldBase > 0
                  ? Math.max(0, Math.round((u.unifiedShield / u.shieldBase) * 100))
                  : 0;
              let baseTitle = 'BASE';
              if (isMobileFlagship) {
                if (unitSeat?.kind === SeatKind.Human) {
                  baseTitle = 'FLAGSHIP [PILOT]';
                } else {
                  const seatNav = unitSeat?.flagshipNavMode;
                  const navTag =
                    seatNav === FlagshipNavMode.Advance
                      ? 'ADV'
                      : seatNav === FlagshipNavMode.Support
                      ? 'SUP'
                      : seatNav === FlagshipNavMode.Evade
                      ? 'EVD'
                      : 'HOLD';
                  baseTitle = `FLAGSHIP [${navTag}]`;
                }
              }
              labels.push({
                text: `${baseTitle} · SH ${shPct}% · HP ${hpPct}%`,
                yOffset: -halfR - 18,
                color: seatColor,
                fontSize: 13,
                bold: true,
              });
            } else if (u.isHarvester && u.cargoHeld > 0) {
              labels.push({
                text: u.carryingStolen ? `★ $${u.cargoHeld}` : `$${u.cargoHeld}`,
                yOffset: -halfR - 12,
                color: u.carryingStolen ? '#fde047' : '#e2e8f0',
                fontSize: 12,
                bold: true,
              });
            } else if (u.isCommandShip) {
              labels.push({
                text: 'CMD',
                yOffset: -halfR - 12,
                color: '#fde047',
                fontSize: 11,
                bold: true,
              });
            }

            const shieldRatio = u.unifiedVitals
              ? u.shieldBase > 0
                ? Math.max(0, Math.min(1, u.unifiedShield / u.shieldBase))
                : -1
              : u.shieldBase > 0
              ? Math.max(
                  0,
                  Math.min(
                    1,
                    ((u.shields.front + u.shields.rear + u.shields.port + u.shields.starboard) *
                      0.25) /
                      u.shieldBase
                  )
                )
              : -1;

            const isCapitalMuzzle =
              u.isBase ||
              u.isCommandShip ||
              u.unitType === 'flagship' ||
              u.unitType === 'torpedo_bomber';
            const unitSpd = Math.hypot(u.vel.x, u.vel.y);
            const cargoRatio =
              u.cargoCapacity > 0 ? Math.max(0, Math.min(1, u.cargoHeld / u.cargoCapacity)) : 0;

            const ringColor = u.carryingStolen ? '#fde047' : seatColor;
            const ringRadius = halfR + (u.isBase ? 12 : u.isSquadLeader ? 7 : 4);
            let ring: RenderUnit['ring'] = undefined;
            let hullOutlineColor: string | undefined = undefined;

            if (u.unifiedVitals) {
              if (u.shieldBase > 0 && u.unifiedShield > 0.01) {
                ring = {
                  radius: ringRadius,
                  strokeColor: ringColor,
                  strokeAlpha: u.isStealthed ? 0.25 : 0.85,
                  lineWidth: 3,
                };
              } else {
                hullOutlineColor = ringColor;
              }
            } else {
              const qFront = u.shieldBase > 0 && u.shields.front > 0.01;
              const qStarboard = u.shieldBase > 0 && u.shields.starboard > 0.01;
              const qRear = u.shieldBase > 0 && u.shields.rear > 0.01;
              const qPort = u.shieldBase > 0 && u.shields.port > 0.01;
              if (qFront || qStarboard || qRear || qPort) {
                ring = {
                  radius: ringRadius,
                  strokeColor: ringColor,
                  strokeAlpha: u.isStealthed ? 0.25 : u.isBase ? 0.85 : 0.65,
                  lineWidth: u.isBase ? 3 : u.isSquadLeader ? 2.2 : 1.6,
                  quadrants: {
                    front: qFront,
                    starboard: qStarboard,
                    rear: qRear,
                    port: qPort,
                  },
                };
              } else {
                hullOutlineColor = ringColor;
              }
            }

            const hpRatio = u.unifiedVitals
              ? u.hullBase > 0
                ? Math.max(0, Math.min(1, u.unifiedHull / u.hullBase))
                : -1
              : u.hullBase > 0
              ? Math.max(
                  0,
                  Math.min(
                    1,
                    ((u.hull.front + u.hull.rear + u.hull.port + u.hull.starboard) * 0.25) /
                      u.hullBase
                  )
                )
              : -1;

            units.push({
              id: u.id,
              unitType: u.isBase ? 'flagship' : u.unitType,
              x: ux,
              y: uy,
              vx: u.vel.x,
              vy: u.vel.y,
              faction: resolveSeatFaction(u.seatIndex),
              factionColor: seatColor,
              isFiring: u.isFiring,
              hpRatio,
              shieldRatio,
              angle: uAngle,
              size,
              alpha: u.isStealthed ? 0.45 : 1,
              fallbackColor: seatColor,
              baseVisualPreset:
                u.isBase && !isMobileFlagship ? u.visualPreset || 'dread_sphere' : undefined,
              ring,
              hullOutlineColor,
              stealthRingRadius: u.isStealthed ? halfR + 10 : undefined,
              thrustScale: u.isBase && !isMobileFlagship ? 0 : 2.3,
              plumeColor: SEAT_PLUME_COLORS[u.seatIndex] ?? 'cyan',
              thrustFlames:
                (!u.isBase || isMobileFlagship) &&
                (u.isCommandShip || u.unitType === 'flagship') &&
                unitSpd > 0.25,
              flagshipMuzzleFlash: u.isFiring && isCapitalMuzzle,
              muzzleFlashDot: u.isFiring && !isCapitalMuzzle,
              harvester: u.isHarvester
                ? {
                    ringRadius: halfR + 11,
                    cargoRatio,
                    cargoColor: DEFAULT_CARGO_BOX_COLOR,
                    isHarvesting: u.aiState === 'HARVEST',
                    beamColor: resColorMap[u.resourceType] || '#38bdf8',
                    beamLength: 44,
                  }
                : undefined,
              labels: labels.length > 0 ? labels : undefined,
              cosmeticSkinId: u.cosmeticSkinId || unitSeat?.cosmeticSkinId || 0,
              cosmeticLiveryId: u.cosmeticLiveryId || unitSeat?.cosmeticLiveryId || 0,
              cosmeticTrailId: u.cosmeticTrailId || unitSeat?.cosmeticTrailId || 0,
              cosmeticShieldId: u.cosmeticShieldId || unitSeat?.cosmeticShieldId || 0,
              cosmeticKitId: u.cosmeticKitId || unitSeat?.cosmeticKitId || 0,
            });
          }

          // 7. Floating Arena Events
          for (let i = 0; i < snap.events.length; i++) {
            const ev = snap.events[i];
            if (!seenEventIdsRef.current.has(ev.eventId)) {
              seenEventIdsRef.current.add(ev.eventId);
              const isBig =
                ev.kind === ArenaEventKind.CargoStolen ||
                ev.kind === ArenaEventKind.SeatEliminated ||
                ev.kind === ArenaEventKind.ResourceMilestone;
              const color =
                ev.kind === ArenaEventKind.CargoStolen
                  ? '#fde047'
                  : ev.kind === ArenaEventKind.SeatEliminated ||
                    ev.kind === ArenaEventKind.BaseUnderAttack
                  ? '#fb7185'
                  : ev.kind === ArenaEventKind.CargoDropped
                  ? '#fb923c'
                  : seatColors[ev.seatIndex] ?? '#4ade80';

              activePopupsRef.current.push({
                eventId: ev.eventId,
                x: ev.pos.x,
                y: ev.pos.y,
                text: ev.label || (ev.amount > 0 ? `+$${ev.amount}` : ''),
                color,
                fontSize: isBig ? 24 : 18,
                durationMs: isBig ? 2000 : 1300,
                bornMs: now,
              });
              if (seenEventIdsRef.current.size > 400) {
                const first = seenEventIdsRef.current.values().next().value;
                if (first !== undefined) seenEventIdsRef.current.delete(first);
              }
            }
          }

          const surviving: FloatingArenaPopup[] = [];
          for (let i = 0; i < activePopupsRef.current.length; i++) {
            const pop = activePopupsRef.current[i];
            const age = now - pop.bornMs;
            if (age >= pop.durationMs) continue;
            surviving.push(pop);
            const t = age / pop.durationMs;
            floatingTexts.push({
              text: pop.text,
              x: pop.x,
              y: pop.y - 18 - t * 70,
              color: pop.color,
              fontSize: pop.fontSize,
              alpha: t < 0.7 ? 1 : Math.max(0, 1 - (t - 0.7) / 0.3),
            });
          }
          activePopupsRef.current = surviving;
        } else {
          renderer.setEnvObjects([], resColorMap);
        }

        const frame: ViewportFrameState = {
          now,
          worldWidth: arenaW,
          worldHeight: arenaH,
          backgroundColor: '#050811',
          clipToWorldBounds: false,
          backdrop: {
            kind: 'grid',
            spacing: 250,
            lineColor: 'rgba(0, 243, 255, 0.042)',
            borderWidth: 0,
            infiniteGrid: true,
          },
          beacons,
          legacyRocks,
          cargoBoxes,
          cryoClouds,
          units,
          projectiles,
          floatingTexts,
        };

        renderer.render(frame, {
          mode: 'fit',
          arenaWidth: arenaW,
          arenaHeight: arenaH,
          padding: {
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
          },
        });
        recordArenaViewportRender(performance.now() - now);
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
      if (tuneActive) {
        tuneActive = false;
        liveGraphicsRuntime.activeRenderScale = tunePrevScale;
        useGraphicsConfigStore
          .getState()
          .finishAutoTune(null, 'Auto-Tune cancelled (viewport unmounted).');
      }
      rendererRef.current = null;
      canvasRectRef.current = null;
      combatAudioRef.current.reset();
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

  const releaseFireRef = useRef<() => void>(() => {});

  useEffect(() => {
    const releaseFire = () => {
      if (!isFiringRef.current) return;
      isFiringRef.current = false;
      if (lastAimRef.current.valid) {
        onAimChangeRef.current?.(lastAimRef.current.x, lastAimRef.current.y, false, true);
      }
    };
    releaseFireRef.current = releaseFire;
    const handlePointerUp = (e: PointerEvent) => {
      if (e.button === 0) releaseFire();
    };
    const handleVisibility = () => {
      if (document.hidden) releaseFire();
    };
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', releaseFire);
    window.addEventListener('blur', releaseFire);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', releaseFire);
      window.removeEventListener('blur', releaseFire);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const clientToWorldPoint = (clientX: number, clientY: number, requireInside = false) => {
    let rect = canvasRectRef.current;
    if (!rect) {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const domRect = canvas.getBoundingClientRect();
      if (domRect.width <= 0 || domRect.height <= 0) return null;
      rect = {
        left: domRect.left,
        top: domRect.top,
        width: domRect.width,
        height: domRect.height,
      };
      canvasRectRef.current = rect;
    }
    if (rect.width <= 0 || rect.height <= 0) return null;
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    if (
      requireInside &&
      (localX < 0 || localX > rect.width || localY < 0 || localY > rect.height)
    ) {
      return null;
    }
    const snap = latestStateRef.current;
    const arenaW = snap && snap.arenaWidth > 0 ? snap.arenaWidth : 3200;
    const arenaH = snap && snap.arenaHeight > 0 ? snap.arenaHeight : 1800;
    return screenToWorld(
      localX,
      localY,
      { mode: 'fit', arenaWidth: arenaW, arenaHeight: arenaH, padding: { top: 0, right: 0, bottom: 0, left: 0 } },
      rect.width,
      rect.height
    );
  };

  useEffect(() => {
    if (!manualControlEnabled) {
      if (isFiringRef.current) {
        isFiringRef.current = false;
        if (lastAimRef.current.valid) {
          onAimChangeRef.current?.(lastAimRef.current.x, lastAimRef.current.y, false, true);
        }
      }
      lastAimRef.current.valid = false;
      return;
    }

    const handleWindowPointerMove = (e: PointerEvent) => {
      if (!manualControlRef.current) return;
      // Self-heal if LMB was released outside the window without delivering pointerup.
      let fireReleased = false;
      if (isFiringRef.current && (e.buttons & 1) === 0) {
        isFiringRef.current = false;
        fireReleased = true;
      }
      const pt = clientToWorldPoint(e.clientX, e.clientY, !isFiringRef.current && !fireReleased);
      if (!pt) {
        if (fireReleased && lastAimRef.current.valid) {
          onAimChangeRef.current?.(lastAimRef.current.x, lastAimRef.current.y, false, true);
        }
        return;
      }
      lastAimRef.current = { x: pt.x, y: pt.y, valid: true };
      onAimChangeRef.current?.(pt.x, pt.y, isFiringRef.current, fireReleased);
    };

    window.addEventListener('pointermove', handleWindowPointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
    };
  }, [manualControlEnabled]);

  // Native non-passive wheel listener on container so scroll-wheel squad selection prevents default scrolling cleanly.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleWheel = (e: WheelEvent) => {
      if (!deployControlsRef.current) return;
      e.preventDefault();
      if (Math.abs(e.deltaY) < 1) return;
      const nowMs = performance.now();
      if (nowMs - lastWheelStepMsRef.current < 45) return;
      lastWheelStepMsRef.current = nowMs;
      onScrollSquadRef.current?.(e.deltaY > 0 ? 1 : -1);
    };

    container.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      container.removeEventListener('wheel', handleWheel);
    };
  }, []);

  // Position the GPU-composited squad-name pill directly via style.transform (zero React re-renders).
  const syncReticlePillPosition = () => {
    const pill = pillRef.current;
    if (!pill) return;
    const ptr = pointerLocalRef.current;
    const rect = canvasRectRef.current;
    if (!deployControlsRef.current || !ptr.inside || !rect) {
      pill.style.opacity = '0';
      return;
    }
    const pillW = pill.offsetWidth || 96;
    const pillH = pill.offsetHeight || 20;
    const margin = 8;
    const x = Math.max(margin, Math.min(rect.width - pillW - margin, ptr.x - pillW * 0.5));
    const flipAbove = ptr.y + 14 + pillH + margin > rect.height;
    const y = flipAbove
      ? Math.max(margin, ptr.y - 14 - pillH)
      : Math.max(margin, ptr.y + 14);
    pill.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
    pill.style.opacity = '1';
  };

  // Re-center pill synchronously before paint if squad name/cost width or affordability changes without moving mouse.
  useLayoutEffect(() => {
    if (!deployControlsEnabled || !selectedSquadName) {
      if (pillRef.current) pillRef.current.style.opacity = '0';
      return;
    }
    syncReticlePillPosition();
  }, [
    deployControlsEnabled,
    selectedSquadSlot,
    selectedSquadName,
    selectedSquadCost,
    selectedSquadAffordable,
    selectedSquadCapBlocked,
    selectedSquadLocked,
    activeBattalion,
  ]);

  // Track pointer position inside canvas container for the reticle pill (zero React re-renders).
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateFromPointer = (e: PointerEvent) => {
      if (!deployControlsRef.current) {
        pointerLocalRef.current.inside = false;
        if (pillRef.current) pillRef.current.style.opacity = '0';
        return;
      }
      let rect = canvasRectRef.current;
      if (!rect) {
        const domRect = container.getBoundingClientRect();
        if (domRect.width <= 0 || domRect.height <= 0) return;
        rect = {
          left: domRect.left,
          top: domRect.top,
          width: domRect.width,
          height: domRect.height,
        };
        canvasRectRef.current = rect;
      }
      const lx = e.clientX - rect.left;
      const ly = e.clientY - rect.top;
      const inside = lx >= 0 && lx <= rect.width && ly >= 0 && ly <= rect.height;
      pointerLocalRef.current = { x: lx, y: ly, inside };
      syncReticlePillPosition();
    };

    const hidePill = () => {
      pointerLocalRef.current.inside = false;
      if (pillRef.current) pillRef.current.style.opacity = '0';
    };

    const handleVisibility = () => {
      if (document.hidden) hidePill();
    };

    container.addEventListener('pointermove', updateFromPointer, { passive: true });
    container.addEventListener('pointerenter', updateFromPointer, { passive: true });
    container.addEventListener('pointerleave', hidePill);
    window.addEventListener('blur', hidePill);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      container.removeEventListener('pointermove', updateFromPointer);
      container.removeEventListener('pointerenter', updateFromPointer);
      container.removeEventListener('pointerleave', hidePill);
      window.removeEventListener('blur', hidePill);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const handleCanvasContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
  };

  const squadColorSpec =
    SQUAD_COLORS[selectedSquadSlot] || SQUAD_COLORS[activeBattalion === 2 ? 5 : 1];
  const squadHex = squadColorSpec.hex;
  const showReticlePill = deployControlsEnabled && Boolean(selectedSquadName);
  const canvasCursor = deployControlsEnabled
    ? getAimDotCursor(selectedSquadSlot, activeBattalion)
    : 'crosshair';

  return (
    <div
      ref={containerRef}
      className="relative flex-1 w-full h-full overflow-hidden bg-slate-950 select-none"
      onContextMenu={handleCanvasContextMenu}
    >
      <canvas
        key={rendererMode}
        ref={canvasRef}
        style={{ cursor: canvasCursor }}
        onContextMenu={handleCanvasContextMenu}
        onMouseDown={(e) => {
          // Block browser middle-click autoscroll indicator when toggling battalion with scroll wheel press
          if (e.button === 1 && deployControlsRef.current) {
            e.preventDefault();
          }
        }}
        onAuxClick={(e) => {
          if (e.button === 1 && deployControlsRef.current) {
            e.preventDefault();
          }
        }}
        onLostPointerCapture={() => {
          releaseFireRef.current();
        }}
        onPointerDown={(e) => {
          if (e.button === 1) {
            if (!deployControlsRef.current) return;
            e.preventDefault();
            onToggleBattalionRef.current?.();
            return;
          }
          if (e.button === 2) {
            if (!deployControlsRef.current) return;
            e.preventDefault();
            onRightClickDeployRef.current?.();
            return;
          }
          if (!manualControlRef.current || e.button !== 0) return;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore pointer capture failures on synthetic/unsupported events
          }
          const canvas = canvasRef.current;
          if (canvas) {
            const domRect = canvas.getBoundingClientRect();
            if (domRect.width > 0 && domRect.height > 0) {
              canvasRectRef.current = {
                left: domRect.left,
                top: domRect.top,
                width: domRect.width,
                height: domRect.height,
              };
            }
          }
          const pt = clientToWorldPoint(e.clientX, e.clientY, false);
          if (pt) {
            lastAimRef.current = { x: pt.x, y: pt.y, valid: true };
          }
          isFiringRef.current = true;
          if (lastAimRef.current.valid) {
            onAimChangeRef.current?.(lastAimRef.current.x, lastAimRef.current.y, true, true);
          }
        }}
        className="block w-full h-full"
      />

      {/* Lightweight Client Performance HUD Overlay (showPerfHud) */}
      {showPerfHud && <ArenaPerfHudOverlay />}

      {/* GPU-composited Toonami Squad Reticle Pill (tracks aim dot with zero React re-renders) */}
      {showReticlePill && (
        <div
          ref={pillRef}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 z-10 opacity-0 inline-flex items-center gap-1.5 rounded-none px-2 py-0.5 leading-none whitespace-nowrap will-change-transform"
          style={{
            backgroundColor: selectedSquadAffordable ? '#06070a' : '#08090e',
            borderWidth: 2,
            borderStyle: 'solid',
            borderColor:
              activeBattalion === 2
                ? '#06070a'
                : selectedSquadAffordable
                ? squadHex
                : '#2b3040',
            boxShadow:
              activeBattalion === 2
                ? `inset 0 0 0 1px ${selectedSquadAffordable ? squadHex : '#2b3040'}, 2px 2px 0px #000000`
                : '2px 2px 0px #000000',
          }}
        >
          <span
            className="size-2 rounded-none shrink-0"
            style={{ backgroundColor: squadHex, opacity: selectedSquadAffordable ? 1 : 0.5 }}
          />
          <span
            className={`font-mono text-[10px] font-bold uppercase tracking-wide max-w-[132px] truncate ${
              selectedSquadAffordable ? 'text-[#f4f5f0]' : 'text-[#9aa3b5]'
            }`}
          >
            {selectedSquadName}
          </span>
          {selectedSquadCost > 0 && (
            <span
              className={`font-mono text-[10px] font-bold spa-tabular shrink-0 ${
                selectedSquadAffordable ? 'text-[#ffb000]' : 'text-[#5c6475]'
              }`}
            >
              ${selectedSquadCost}
            </span>
          )}
          {selectedSquadLocked ? (
            <span className="px-1 py-0.5 bg-[#ff3b5c] text-[#06070a] font-mono text-[8px] font-extrabold leading-none shrink-0">
              [LOCK]
            </span>
          ) : selectedSquadCapBlocked ? (
            <span className="px-1 py-0.5 bg-[#ffb000] text-[#06070a] font-mono text-[8px] font-extrabold leading-none shrink-0">
              [CAP]
            </span>
          ) : null}
        </div>
      )}

      {/* Dismissible Bottom-Center Controls Ribbon */}
      {showMatchControlsRibbon && deployControlsEnabled && (
        <div className="pointer-events-none absolute bottom-2.5 inset-x-0 z-10 flex justify-center px-3">
          <div className="inline-flex items-center gap-2 bg-[#0c0e14] border-2 border-[#2b3040] px-2.5 py-1 shadow-[3px_3px_0px_#000000] font-mono text-[10px] text-[#9aa3b5] uppercase tracking-wide">
            <span className="truncate">
              <strong className="text-[#00e5ff]">[WASD]</strong> PILOT ·{' '}
              <strong className="text-[#00e5ff]">[LMB]</strong> FIRE ·{' '}
              <strong className="text-[#00e5ff]">[SCROLL]</strong> SQUAD ·{' '}
              <strong className="text-[#00e5ff]">[RMB]</strong> DEPLOY ·{' '}
              <strong className="text-[#00e5ff]">[SHIFT]</strong> BAT I/II
            </span>
            <button
              type="button"
              aria-label="Dismiss Controls Ribbon"
              onClick={(e) => {
                e.currentTarget.blur();
                setSetting('showMatchControlsRibbon', false);
              }}
              className="pointer-events-auto ml-1 px-1 py-0.5 border border-[#2b3040] bg-[#08090e] text-[#f4f5f0] hover:border-[#00e5ff] hover:text-[#00e5ff] leading-none spa-snap cursor-pointer shrink-0"
            >
              ×
            </button>
          </div>
        </div>
      )}
    </div>
  );
});
ArenaViewport.displayName = 'ArenaViewport';
