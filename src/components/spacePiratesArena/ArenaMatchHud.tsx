// src/components/spacePiratesArena/ArenaMatchHud.tsx
import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  Activity,
  Clock,
  Menu,
  MessageSquare,
  MessageSquareOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  ARENA_HUD_DESIGN_HEIGHT,
  ARENA_HUD_DESIGN_WIDTH,
  type ArenaHudScreenRect,
  computeArenaHudScreenRect,
} from '../../config/arenaHudCutout';
import {
  getSeatPaletteColors,
  useSettingsStore,
} from '../../config/settingsStore';
import type {
  MatchTelemetryEntry,
  MatchTelemetryTone,
} from '../../hooks/useMatchTelemetryStream';
import { useDiagnosticsModalStore } from '../../services/diagnosticsCollector';
import {
  SPAConnectionStatus,
  SPAHudState,
} from '../../hooks/useSpacePiratesArenaSocket';
import {
  EliminationReason,
  MatchPhase,
  SPASeatSnapshot,
  SPAServerStateSnapshot,
  SeatKind,
  SkirmishMode,
} from '../../parsers/spacePiratesArenaCodec';
import {
  SPAConfigSnapshot,
  SPAPlayerLoadout,
} from '../../services/spaService';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { ArenaCommandCard } from './ArenaCommandCard';

export interface ArenaMatchHudProps {
  status: SPAConnectionStatus;
  hud: SPAHudState;
  myPlayerId: number;
  mySeat: SPASeatSnapshot | null;
  latestStateRef?: React.MutableRefObject<SPAServerStateSnapshot | null>;
  config: SPAConfigSnapshot | null;
  activeLoadout: SPAPlayerLoadout | null;
  missionLabel?: string;
  onDeploySquad: (compId: number) => void;
  activeBattalion?: 1 | 2;
  selectedSquadSlot?: number;
  onToggleBattalion?: () => void;
  recentDeploySlot?: number | null;
  /** Optional legacy prop retained for non-breaking caller compatibility */
  onOpenRules?: () => void;
  onOpenMenu: () => void;
  canAccessDiagnostics?: boolean;
  /** Per-player/observer FIFO telemetry stream entries */
  telemetryEvents?: readonly MatchTelemetryEntry[];
  /** Active deploy cooldown end timestamp (performance.now() ms) */
  deployCooldownEndMs?: number;
  /** Active deploy cooldown duration (ms) */
  deployCooldownDurationMs?: number;
}

function formatEliminationLabel(reason: EliminationReason): string {
  switch (reason) {
    case EliminationReason.BaseDestroyed:
      return 'BASE DESTROYED';
    case EliminationReason.BankruptNoUnits:
      return 'FLEET WIPED';
    case EliminationReason.Forfeit:
      return 'FORFEIT';
    default:
      return 'ELIMINATED';
  }
}

const TELEMETRY_TONE_BG: Record<MatchTelemetryTone, string> = {
  danger: '#ff3b5c',
  amber: '#ffb000',
  emerald: '#22f59e',
  cyan: '#00e5ff',
};

const SEGMENTED_METER_BG =
  'repeating-linear-gradient(90deg, transparent 0px, transparent 9px, rgba(255,255,255,0.09) 9px, rgba(255,255,255,0.09) 10px)';

export const ArenaMatchHud: React.FC<ArenaMatchHudProps> = React.memo(
  ({
    status,
    hud,
    myPlayerId,
    mySeat,
    latestStateRef,
    config,
    activeLoadout,
    missionLabel,
    onDeploySquad,
    activeBattalion = 1,
    selectedSquadSlot = 1,
    onToggleBattalion,
    recentDeploySlot = null,
    onOpenMenu,
    canAccessDiagnostics = false,
    telemetryEvents = [],
    deployCooldownEndMs = 0,
    deployCooldownDurationMs = 0,
  }) => {
    const hostRef = useRef<HTMLElement | null>(null);
    const [screenRect, setScreenRect] = useState<ArenaHudScreenRect | null>(null);

    const audioMuted = useSettingsStore((s) => s.audioMuted);
    const matchDialogueEnabled = useSettingsStore((s) => s.matchDialogueEnabled);
    const seatColorPalette = useSettingsStore((s) => s.seatColorPalette);
    const seatColors = getSeatPaletteColors(seatColorPalette);
    const setSetting = useSettingsStore((s) => s.setSetting);
    const diagnosticsOpen = useDiagnosticsModalStore((s) => s.open);
    const toggleDiagnostics = useDiagnosticsModalStore((s) => s.toggleModal);

    const arenaWidth = hud.arenaWidth > 0 ? hud.arenaWidth : config?.ruleset?.arenaWidth || 3200;
    const arenaHeight =
      hud.arenaHeight > 0 ? hud.arenaHeight : config?.ruleset?.arenaHeight || 1800;

    // Lock the cockpit HUD precisely to the server-enforced center-bottom world cutout rectangle.
    useLayoutEffect(() => {
      const parent = hostRef.current?.parentElement;
      if (!parent) return;

      const syncRect = () => {
        const w = parent.clientWidth;
        const h = parent.clientHeight;
        const next = computeArenaHudScreenRect(arenaWidth, arenaHeight, w, h);
        setScreenRect((prev) => {
          if (!next && !prev) return prev;
          if (
            next &&
            prev &&
            Math.abs(prev.left - next.left) < 0.5 &&
            Math.abs(prev.top - next.top) < 0.5 &&
            Math.abs(prev.width - next.width) < 0.5 &&
            Math.abs(prev.height - next.height) < 0.5
          ) {
            return prev;
          }
          return next;
        });
      };

      syncRect();
      const ro = new ResizeObserver(syncRect);
      ro.observe(parent);
      return () => ro.disconnect();
    }, [arenaWidth, arenaHeight, hud.phase]);

    // Yield cleanly on match finish so Victory Overlay & Live Balance CTA own the viewport
    if (hud.phase === MatchPhase.Finished) {
      return null;
    }

    const hasTimeLimit = hud.matchTimeRemainingSec >= 0;
    const displaySec = hasTimeLimit
      ? Math.max(0, Math.ceil(hud.matchTimeRemainingSec))
      : Math.floor(hud.elapsedTicks / 60);
    const mins = Math.floor(displaySec / 60);
    const secs = displaySec % 60;
    const timerStr = `${mins}:${secs < 10 ? `0${secs}` : secs}`;
    const timerUrgent = hasTimeLimit && displaySec <= 30;

    const maxActiveUnitsPerSeat = hud.maxActiveUnitsPerSeat || 40;
    const activeGameMode = config?.gameModes?.find((m) => m.modeKey === hud.gameModeKey) ?? null;
    const modeSpawnsFlagship = activeGameMode
      ? activeGameMode.rules.spawnFlagship
      : hud.skirmishMode === SkirmishMode.FlagshipBattle;
    const modeSpawnsBase = activeGameMode
      ? activeGameMode.rules.spawnBase
      : hud.skirmishMode !== SkirmishMode.FlagshipBattle;
    const isDualAssetMode = modeSpawnsBase && modeSpawnsFlagship;

    const activeSeats = hud.seats.filter(
      (seat) => seat && seat.kind !== SeatKind.Closed && (seat.occupied || seat.eliminated)
    );

    const hasBankEconomy = activeSeats.some((seat) => seat.resourceMax > 0);
    const capitalRaceGoal = activeSeats.reduce(
      (maxGoal, seat) => (seat.resourceMax > maxGoal ? seat.resourceMax : maxGoal),
      0
    );

    const resolvedMySeat =
      mySeat ??
      activeSeats.find((s) => s.kind === SeatKind.Human && s.playerId === myPlayerId) ??
      null;

    const opponentSeats = activeSeats.filter(
      (seat) => !resolvedMySeat || seat.seatIndex !== resolvedMySeat.seatIndex
    );

    const mySeatColor = resolvedMySeat
      ? seatColors[resolvedMySeat.seatIndex] ?? '#00e5ff'
      : '#00e5ff';

    const myBaseShPct =
      resolvedMySeat && resolvedMySeat.baseShieldMax > 0
        ? Math.max(
            0,
            Math.min(
              100,
              Math.round((resolvedMySeat.baseShield / resolvedMySeat.baseShieldMax) * 100)
            )
          )
        : 0;
    const myBaseHpPct =
      resolvedMySeat && resolvedMySeat.baseHullMax > 0
        ? Math.max(
            0,
            Math.min(100, Math.round((resolvedMySeat.baseHull / resolvedMySeat.baseHullMax) * 100))
          )
        : 0;
    const myShowFlagshipVitals = Boolean(
      modeSpawnsFlagship || resolvedMySeat?.flagshipAlive
    );
    const myHarvesterStalled = Boolean(
      resolvedMySeat &&
        !resolvedMySeat.eliminated &&
        hud.phase === MatchPhase.Active &&
        resolvedMySeat.activeHarvesterCount === 0
    );

    const myBaseVaultPct = (() => {
      if (!resolvedMySeat || !isDualAssetMode) return 0;
      const liveBaseUnit = latestStateRef?.current?.units?.find(
        (u) =>
          u.isBase &&
          u.unitType !== 'flagship' &&
          u.seatIndex === resolvedMySeat.seatIndex
      );
      const usesCapital = activeGameMode ? activeGameMode.rules.baseHealthIsResource : true;
      if (!resolvedMySeat.baseAlive) return 0;
      if (usesCapital && resolvedMySeat.resourceMax > 0) {
        return Math.max(
          0,
          Math.min(
            100,
            Math.round((resolvedMySeat.resourceCurrent / resolvedMySeat.resourceMax) * 100)
          )
        );
      }
      if (liveBaseUnit && liveBaseUnit.hullBase > 0) {
        return Math.max(
          0,
          Math.min(100, Math.round((liveBaseUnit.unifiedHull / liveBaseUnit.hullBase) * 100))
        );
      }
      return resolvedMySeat.baseAlive ? 100 : 0;
    })();
    const dualUsesCapital = activeGameMode ? activeGameMode.rules.baseHealthIsResource : true;

    const visibleTelemetryEvents = telemetryEvents.slice(0, resolvedMySeat ? 4 : 6);

    const renderSeatCard = (seat: SPASeatSnapshot, compact: boolean) => {
      const idx = seat.seatIndex;
      const color = seatColors[idx] ?? '#00e5ff';
      const resPct =
        seat.resourceMax > 0
          ? Math.min(100, Math.round((seat.resourceCurrent / seat.resourceMax) * 100))
          : 0;
      const shPct =
        seat.baseShieldMax > 0
          ? Math.max(0, Math.min(100, Math.round((seat.baseShield / seat.baseShieldMax) * 100)))
          : 0;
      const hpPct =
        seat.baseHullMax > 0
          ? Math.max(0, Math.min(100, Math.round((seat.baseHull / seat.baseHullMax) * 100)))
          : 0;
      const nearCapitalGoal = seat.resourceMax > 0 && resPct >= 75;

      return (
        <div
          key={idx}
          className={`relative bg-[#080b13] border pl-2 pr-1.5 ${
            compact ? 'py-0.5' : 'py-1'
          } min-w-0 ${
            seat.eliminated
              ? 'border-[#ff3b5c]/70 opacity-70'
              : nearCapitalGoal
              ? 'border-[#ffb000]'
              : 'border-[#2b3040]'
          }`}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-[2px]"
            style={{ backgroundColor: seat.eliminated ? '#ff3b5c' : color }}
          />

          <div className="flex items-center justify-between gap-1 leading-none">
            <div className="flex items-center gap-1 min-w-0">
              <span
                className="px-1 py-0.5 font-mono text-[8px] font-extrabold text-[#06070a] leading-none shrink-0 spa-tabular"
                style={{ backgroundColor: seat.eliminated ? '#ff3b5c' : color }}
              >
                S{idx + 1}
              </span>
              <span className="font-mono text-[9px] font-bold uppercase truncate text-[#f4f5f0]">
                {seat.username || `CMD ${idx + 1}`}
              </span>
            </div>
            {seat.resourceMax > 0 && !seat.eliminated && (
              <span
                className={`font-mono text-[9px] font-extrabold spa-tabular shrink-0 ${
                  nearCapitalGoal
                    ? 'px-0.5 bg-[#ffb000] text-[#06070a]'
                    : 'text-[#ffb000]'
                }`}
              >
                ${seat.resourceCurrent.toLocaleString()}
              </span>
            )}
          </div>

          {seat.eliminated ? (
            <div className="mt-0.5 py-0.5 text-center bg-[#06070a] border border-[#ff3b5c]/80 text-[#ff3b5c] font-mono text-[7px] font-extrabold uppercase truncate">
              {formatEliminationLabel(seat.eliminationReason)}
            </div>
          ) : (
            <div className="mt-0.5 grid grid-cols-2 gap-1">
              <div
                title={`Shield ${shPct}%`}
                className="h-1 bg-[#06070a] border border-[#2b3040] overflow-hidden"
              >
                <div className="h-full bg-[#00e5ff]" style={{ width: `${shPct}%` }} />
              </div>
              <div
                title={`Hull ${hpPct}%`}
                className="h-1 bg-[#06070a] border border-[#2b3040] overflow-hidden"
              >
                <div className="h-full bg-[#22f59e]" style={{ width: `${hpPct}%` }} />
              </div>
            </div>
          )}
        </div>
      );
    };

    const boxStyle: React.CSSProperties = screenRect
      ? {
          left: Math.round(screenRect.left),
          top: Math.round(screenRect.top),
          width: Math.round(screenRect.width),
          height: Math.round(screenRect.height),
        }
      : {
          left: '30%',
          bottom: 0,
          width: '40%',
          height: '18%',
        };

    const innerScale = screenRect?.scale ?? 1;

    return (
      <TooltipProvider delay={150}>
        <aside
          ref={hostRef}
          aria-label="Central Cockpit Match Telemetry HUD"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.stopPropagation()}
          style={boxStyle}
          className="pointer-events-auto absolute z-20 select-none overflow-hidden bg-[#05070c] border-t-2 border-x-2 border-[#00e5ff]/60 shadow-[0_-8px_30px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(0,229,255,0.3)] flex items-center justify-center"
        >
          {/* Physical Armored Corner Brackets Marking the Exact World Collision Edge */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 w-3 h-3 border-t-2 border-l-2 border-[#00e5ff] z-30"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0 right-0 w-3 h-3 border-t-2 border-r-2 border-[#00e5ff] z-30"
          />

          {/* Canonical 768×194 Cockpit Deck Scaled Uniformly Inside the Authoritative Cutout */}
          <div
            style={{
              width: ARENA_HUD_DESIGN_WIDTH,
              height: ARENA_HUD_DESIGN_HEIGHT,
              transform: `scale(${innerScale})`,
              transformOrigin: 'center center',
            }}
            className="shrink-0 p-1.5 flex flex-col gap-1.5 bg-[#070a12] text-[#f4f5f0] overflow-hidden"
          >
            {/* ZONE 1 — Top Cockpit Strip (Clock + Mode + Inline Capital Race + Utility Bezels) */}
            <div className="h-[28px] shrink-0 px-2 bg-[#0b101b] border border-[#2b3040]/90 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0 shrink-0">
                <span
                  title={`Link Status: ${status.toUpperCase()}`}
                  className={`inline-block size-2 shrink-0 border border-[#06070a] ${
                    status === 'connected' ? 'bg-[#22f59e]' : 'bg-[#ffb000]'
                  }`}
                />
                <div
                  className={`inline-flex items-center gap-1 font-mono font-extrabold text-[15px] leading-none spa-tabular ${
                    timerUrgent
                      ? 'text-[#ff3b5c]'
                      : hasTimeLimit
                      ? 'text-[#ffb000]'
                      : 'text-[#00e5ff]'
                  }`}
                >
                  {hasTimeLimit && <Clock className="size-3 shrink-0" />}
                  <span>{timerStr}</span>
                </div>

                {missionLabel ? (
                  <span className="px-1.5 py-0.5 bg-[#060910] border border-[#22f59e]/75 text-[#22f59e] font-mono text-[8px] font-bold uppercase tracking-wider max-w-[116px] truncate">
                    {missionLabel}
                  </span>
                ) : (
                  <span
                    className={
                      hud.skirmishMode === SkirmishMode.FlagshipBattle
                        ? 'px-1.5 py-0.5 bg-[#060910] border border-[#ffb000]/80 text-[#ffb000] font-mono text-[8px] font-bold uppercase tracking-wider shrink-0'
                        : 'px-1.5 py-0.5 bg-[#060910] border border-[#00e5ff]/80 text-[#00e5ff] font-mono text-[8px] font-bold uppercase tracking-wider shrink-0'
                    }
                  >
                    {hud.skirmishMode === SkirmishMode.FlagshipBattle ? 'FLAGSHIP' : 'BASE DEF'}
                  </span>
                )}

                {!resolvedMySeat && (
                  <span className="px-1 py-0.5 bg-[#ff2e7a] text-[#06070a] font-mono text-[8px] font-extrabold uppercase shrink-0">
                    OBS
                  </span>
                )}
              </div>

              {/* Inline Capital Victory Race Track */}
              {hasBankEconomy && capitalRaceGoal > 0 ? (
                <div className="flex-1 min-w-0 max-w-[300px] flex items-center gap-1.5 px-2 py-0.5 bg-[#060910] border border-[#2b3040]/85">
                  <span className="font-mono text-[8px] font-bold uppercase tracking-wider text-[#9aa3b5] shrink-0">
                    RACE
                  </span>
                  <div
                    className="relative flex-1 h-2 bg-[#08090e] border border-[#2b3040] overflow-hidden"
                    style={{ backgroundImage: SEGMENTED_METER_BG }}
                  >
                    {activeSeats.map((seat) => {
                      if (seat.eliminated || seat.resourceMax <= 0) return null;
                      const seatColor = seatColors[seat.seatIndex] ?? '#00e5ff';
                      const currentPct = Math.max(
                        0,
                        Math.min(100, (seat.resourceCurrent / seat.resourceMax) * 100)
                      );
                      const projectedPct = Math.max(
                        currentPct,
                        Math.min(
                          100,
                          ((seat.resourceCurrent + Math.max(0, seat.inTransitCargo)) /
                            seat.resourceMax) *
                            100
                        )
                      );
                      const hasGhost = seat.inTransitCargo > 0 && projectedPct > currentPct;
                      return (
                        <React.Fragment key={seat.seatIndex}>
                          {hasGhost && (
                            <span
                              aria-hidden="true"
                              className="absolute inset-y-0 w-[4px] -ml-[2px] opacity-45"
                              style={{
                                left: `${projectedPct}%`,
                                backgroundColor: seatColor,
                              }}
                            />
                          )}
                          <span
                            title={`S${seat.seatIndex + 1} ${seat.username}: $${seat.resourceCurrent.toLocaleString()}`}
                            className="absolute inset-y-0 w-[5px] -ml-[2.5px] border-x border-[#06070a]"
                            style={{
                              left: `${currentPct}%`,
                              backgroundColor: seatColor,
                            }}
                          />
                        </React.Fragment>
                      );
                    })}
                  </div>
                  <span className="font-mono text-[8px] font-bold text-[#ffb000] spa-tabular shrink-0">
                    ${capitalRaceGoal.toLocaleString()}
                  </span>
                </div>
              ) : (
                <div className="flex-1" />
              )}

              {/* Compact Utility Icon Bezels */}
              <div className="flex items-center gap-1 shrink-0">
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        aria-label={
                          matchDialogueEnabled
                            ? 'Disable Mid-Battle Dialogue & Comms Voice'
                            : 'Enable Mid-Battle Dialogue & Comms Voice'
                        }
                        onClick={(e) => {
                          e.currentTarget.blur();
                          setSetting('matchDialogueEnabled', !matchDialogueEnabled);
                        }}
                        className={`size-6 spa-icon-bezel-btn cursor-pointer ${
                          matchDialogueEnabled
                            ? 'spa-icon-bezel-active-emerald text-[#22f59e]'
                            : 'text-[#6c7589] hover:text-[#f4f5f0]'
                        }`}
                      />
                    }
                  >
                    {matchDialogueEnabled ? (
                      <MessageSquare className="size-3" />
                    ) : (
                      <MessageSquareOff className="size-3" />
                    )}
                  </TooltipTrigger>
                  <TooltipContent side="top" className="font-mono text-[10px]">
                    {matchDialogueEnabled ? 'Comms Voice: ON' : 'Comms Voice: OFF'}
                  </TooltipContent>
                </Tooltip>

                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        aria-label={audioMuted ? 'Unmute Audio' : 'Mute Audio'}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          setSetting('audioMuted', !audioMuted);
                        }}
                        className={`size-6 spa-icon-bezel-btn cursor-pointer ${
                          audioMuted
                            ? 'spa-icon-bezel-active-danger text-[#ff3b5c]'
                            : 'text-[#9aa3b5] hover:text-[#f4f5f0]'
                        }`}
                      />
                    }
                  >
                    {audioMuted ? (
                      <VolumeX className="size-3" />
                    ) : (
                      <Volume2 className="size-3" />
                    )}
                  </TooltipTrigger>
                  <TooltipContent side="top" className="font-mono text-[10px]">
                    {audioMuted ? 'Audio: MUTED' : 'Audio: ON'}
                  </TooltipContent>
                </Tooltip>

                {canAccessDiagnostics && (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <button
                          type="button"
                          aria-label="Toggle Live Diagnostic Telemetry"
                          onClick={(e) => {
                            e.currentTarget.blur();
                            toggleDiagnostics();
                          }}
                          className={`size-6 spa-icon-bezel-btn cursor-pointer ${
                            diagnosticsOpen
                              ? 'text-[#00e5ff] brightness-125'
                              : 'text-[#9aa3b5] hover:text-[#00e5ff]'
                          }`}
                        />
                      }
                    >
                      <Activity className="size-3" />
                    </TooltipTrigger>
                    <TooltipContent side="top" className="font-mono text-[10px]">
                      {diagnosticsOpen ? 'Hide Diagnostics' : 'Live Diagnostics'}
                    </TooltipContent>
                  </Tooltip>
                )}

                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        aria-label="Open Tactical Command Menu (Esc)"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onOpenMenu();
                        }}
                        className="size-6 spa-icon-bezel-btn spa-icon-bezel-active-amber text-[#fff3d1] hover:text-white cursor-pointer"
                      />
                    }
                  >
                    <Menu className="size-3" />
                  </TooltipTrigger>
                  <TooltipContent side="top" className="font-mono text-[10px]">
                    Tactical Menu (ESC)
                  </TooltipContent>
                </Tooltip>
              </div>
            </div>

            {/* ZONE 2 — 3-Column Horizontal Cockpit Body */}
            {resolvedMySeat ? (
              <div className="flex-1 min-h-0 grid grid-cols-[208px_1fr_214px] gap-1.5">
                {/* COL 1 — Your Seat Telemetry Core (Sub-Inlet Framed) */}
                <div className="relative h-full p-[4px] flex flex-col">
                  <span aria-hidden="true" className="spa-inlet-chrome spa-inlet-chrome-compact" />
                  <div className="relative z-10 flex-1 bg-[#080b13] pl-2.5 pr-2 py-1.5 flex flex-col justify-between min-h-0">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 left-0 w-[3px]"
                      style={{
                        backgroundColor: resolvedMySeat.eliminated ? '#ff3b5c' : mySeatColor,
                      }}
                    />

                    {/* Commander + Wins */}
                    <div className="flex items-center justify-between gap-1 leading-none">
                      <div className="flex items-center gap-1 min-w-0">
                        <span
                          className="px-1 py-0.5 font-mono text-[8px] font-extrabold text-[#06070a] leading-none shrink-0 spa-tabular"
                          style={{
                            backgroundColor: resolvedMySeat.eliminated ? '#ff3b5c' : mySeatColor,
                          }}
                        >
                          S{resolvedMySeat.seatIndex + 1}
                        </span>
                        <span className="font-mono text-[10px] font-bold uppercase tracking-wide truncate text-[#f4f5f0]">
                          {resolvedMySeat.username || `COMMANDER ${resolvedMySeat.seatIndex + 1}`}
                        </span>
                      </div>
                      {resolvedMySeat.seriesWins > 0 && (
                        <span className="px-1 py-0.5 bg-[#12141c] border border-[#ffb000]/80 text-[#ffb000] font-mono text-[8px] font-bold leading-none spa-tabular shrink-0">
                          ★{resolvedMySeat.seriesWins}
                        </span>
                      )}
                    </div>

                    {/* Bank Balance + Incoming Cargo */}
                    {!resolvedMySeat.eliminated && resolvedMySeat.resourceMax > 0 && (
                      <div className="flex items-baseline justify-between gap-1 leading-none spa-tabular">
                        <span className="font-mono text-[16px] font-extrabold text-[#ffb000]">
                          ${resolvedMySeat.resourceCurrent.toLocaleString()}
                        </span>
                        {resolvedMySeat.inTransitCargo > 0 && (
                          <span className="px-1 py-0.5 bg-[#06070a] border border-[#22f59e]/80 text-[#22f59e] font-mono text-[8px] font-bold">
                            +${resolvedMySeat.inTransitCargo.toLocaleString()}
                          </span>
                        )}
                      </div>
                    )}

                    {resolvedMySeat.eliminated ? (
                      <div className="py-1.5 text-center bg-[#06070a] spa-hazard-hatch-danger border border-[#ff3b5c] text-[#ff3b5c] font-mono text-[9px] font-extrabold uppercase tracking-wider">
                        [{formatEliminationLabel(resolvedMySeat.eliminationReason)}]
                      </div>
                    ) : (
                      <>
                        {/* Vitals Bars */}
                        <div
                          className={`grid gap-1.5 ${
                            isDualAssetMode ? 'grid-cols-3' : 'grid-cols-2'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between font-mono text-[8px] leading-none mb-0.5 spa-tabular">
                              <span className="text-[#00e5ff] font-bold">SHD</span>
                              <span className="text-[#f4f5f0] font-bold">{myBaseShPct}%</span>
                            </div>
                            <div
                              className="h-1.5 bg-[#06070a] border border-[#2b3040] overflow-hidden"
                              style={{ backgroundImage: SEGMENTED_METER_BG }}
                            >
                              <div
                                className="h-full bg-[#00e5ff]"
                                style={{ width: `${myBaseShPct}%` }}
                              />
                            </div>
                          </div>

                          <div>
                            <div className="flex items-center justify-between font-mono text-[8px] leading-none mb-0.5 spa-tabular">
                              <span className="text-[#22f59e] font-bold">
                                {myShowFlagshipVitals ? 'FLAG' : 'HULL'}
                              </span>
                              <span className="text-[#f4f5f0] font-bold">{myBaseHpPct}%</span>
                            </div>
                            <div
                              className="h-1.5 bg-[#06070a] border border-[#2b3040] overflow-hidden"
                              style={{ backgroundImage: SEGMENTED_METER_BG }}
                            >
                              <div
                                className="h-full bg-[#22f59e]"
                                style={{ width: `${myBaseHpPct}%` }}
                              />
                            </div>
                          </div>

                          {isDualAssetMode && (
                            <div>
                              <div className="flex items-center justify-between font-mono text-[8px] leading-none mb-0.5 spa-tabular">
                                <span className="text-[#ffb000] font-bold">
                                  {dualUsesCapital ? 'VLT' : 'BASE'}
                                </span>
                                <span className="text-[#f4f5f0] font-bold">{myBaseVaultPct}%</span>
                              </div>
                              <div
                                className="h-1.5 bg-[#06070a] border border-[#2b3040] overflow-hidden"
                                style={{ backgroundImage: SEGMENTED_METER_BG }}
                              >
                                <div
                                  className="h-full bg-[#ffb000]"
                                  style={{ width: `${myBaseVaultPct}%` }}
                                />
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Micro Fleet Telemetry Row */}
                        <div className="flex items-center justify-between pt-1 border-t border-[#2b3040]/80 font-mono text-[9px] spa-tabular leading-none text-[#9aa3b5]">
                          <span>
                            SHIPS{' '}
                            <strong className="text-[#f4f5f0]">
                              {resolvedMySeat.activeUnitCount}
                            </strong>
                            /{maxActiveUnitsPerSeat}
                          </span>
                          {myHarvesterStalled ? (
                            <span className="px-1 py-0.5 bg-[#ffb000] text-[#06070a] font-extrabold text-[8px] leading-none">
                              [0 HARV]
                            </span>
                          ) : (
                            <span>
                              HARV{' '}
                              <strong className="text-[#ffb000]">
                                {resolvedMySeat.activeHarvesterCount}
                              </strong>
                            </span>
                          )}
                          <span>
                            KILLS{' '}
                            <strong className="text-[#00e5ff]">{resolvedMySeat.kills}</strong>
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* COL 2 — Compact 4×2 Battalion Command Deck */}
                <div className="h-full min-h-0 px-1.5 py-1 bg-[#060910] border border-[#2b3040]/85 flex flex-col justify-center overflow-hidden">
                  <ArenaCommandCard
                    embedded
                    status={status}
                    hud={hud}
                    mySeat={resolvedMySeat}
                    config={config}
                    activeLoadout={activeLoadout}
                    onDeploySquad={onDeploySquad}
                    activeBattalion={activeBattalion}
                    selectedSquadSlot={selectedSquadSlot}
                    onToggleBattalion={onToggleBattalion}
                    recentDeploySlot={recentDeploySlot}
                    deployCooldownEndMs={deployCooldownEndMs}
                    deployCooldownDurationMs={deployCooldownDurationMs}
                  />
                </div>

                {/* COL 3 — Opponents Strip + Live Telemetry Ticker */}
                <div className="h-full min-h-0 flex flex-col gap-1 overflow-hidden">
                  {opponentSeats.length > 0 && (
                    <div
                      className={`shrink-0 grid gap-1 ${
                        opponentSeats.length === 1
                          ? 'grid-cols-1'
                          : opponentSeats.length === 2
                          ? 'grid-cols-2'
                          : 'grid-cols-1'
                      }`}
                    >
                      {opponentSeats.map((seat) =>
                        renderSeatCard(seat, opponentSeats.length >= 3)
                      )}
                    </div>
                  )}

                  <div className="flex-1 min-h-0 bg-[#05070c] border border-[#2b3040]/80 px-1.5 py-1 flex flex-col gap-0.5 overflow-hidden">
                    {visibleTelemetryEvents.length === 0 ? (
                      <div className="flex items-center justify-between font-mono text-[8px] uppercase tracking-wider text-[#5c6475]">
                        <span>[TELEMETRY LINK]</span>
                        <span className="text-[#00e5ff]">[FACTION]</span>
                      </div>
                    ) : (
                      visibleTelemetryEvents.map((entry) => (
                        <div
                          key={entry.id}
                          className="flex items-center gap-1 min-w-0 leading-tight"
                        >
                          <span className="font-mono text-[7px] spa-tabular text-[#5c6475] shrink-0">
                            {entry.timestamp}
                          </span>
                          {entry.seatIndex !== null && (
                            <span
                              className="px-0.5 py-0 font-mono text-[7px] font-extrabold text-[#06070a] leading-none shrink-0 spa-tabular"
                              style={{
                                backgroundColor: seatColors[entry.seatIndex] ?? '#00e5ff',
                              }}
                            >
                              S{entry.seatIndex + 1}
                            </span>
                          )}
                          <span
                            className="px-0.5 py-0 font-mono text-[7px] font-extrabold text-[#06070a] leading-none shrink-0"
                            style={{ backgroundColor: TELEMETRY_TONE_BG[entry.tone] }}
                          >
                            {entry.tag}
                          </span>
                          <span className="font-mono text-[8px] text-[#f4f5f0] uppercase truncate flex-1 min-w-0">
                            {entry.message}
                          </span>
                          {entry.repeatCount > 1 && (
                            <span className="px-0.5 py-0 bg-[#12141c] border border-[#2b3040] font-mono text-[7px] font-bold text-[#ffb000] leading-none shrink-0 spa-tabular">
                              ×{entry.repeatCount}
                            </span>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            ) : (
              /* Observer / Spectator Cockpit Layout */
              <div className="flex-1 min-h-0 grid grid-cols-[1fr_260px] gap-1.5">
                <div className="grid grid-cols-2 gap-1 content-start overflow-hidden">
                  {activeSeats.map((seat) => renderSeatCard(seat, false))}
                </div>
                <div className="h-full min-h-0 bg-[#05070c] border border-[#2b3040]/80 px-2 py-1 flex flex-col gap-0.5 overflow-hidden">
                  {visibleTelemetryEvents.length === 0 ? (
                    <div className="flex items-center justify-between font-mono text-[8px] uppercase tracking-wider text-[#5c6475]">
                      <span>[TELEMETRY LINK ACTIVE]</span>
                      <span className="text-[#00e5ff]">[ALL]</span>
                    </div>
                  ) : (
                    visibleTelemetryEvents.map((entry) => (
                      <div
                        key={entry.id}
                        className="flex items-center gap-1 min-w-0 leading-tight"
                      >
                        <span className="font-mono text-[8px] spa-tabular text-[#5c6475] shrink-0">
                          {entry.timestamp}
                        </span>
                        {entry.seatIndex !== null && (
                          <span
                            className="px-1 py-0 font-mono text-[8px] font-extrabold text-[#06070a] leading-none shrink-0 spa-tabular"
                            style={{
                              backgroundColor: seatColors[entry.seatIndex] ?? '#00e5ff',
                            }}
                          >
                            S{entry.seatIndex + 1}
                          </span>
                        )}
                        <span
                          className="px-1 py-0 font-mono text-[8px] font-extrabold text-[#06070a] leading-none shrink-0"
                          style={{ backgroundColor: TELEMETRY_TONE_BG[entry.tone] }}
                        >
                          {entry.tag}
                        </span>
                        <span className="font-mono text-[8px] text-[#f4f5f0] uppercase truncate flex-1 min-w-0">
                          {entry.message}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </aside>
      </TooltipProvider>
    );
  }
);
ArenaMatchHud.displayName = 'ArenaMatchHud';
