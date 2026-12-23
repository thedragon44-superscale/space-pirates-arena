// src/components/spacePiratesArena/ArenaBottomBar.tsx
import React from 'react';
import {
  Activity,
  BookOpen,
  Clock,
  Menu,
  MessageSquare,
  MessageSquareOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getSeatPaletteColors, useSettingsStore } from '../../config/settingsStore';
import { useDiagnosticsModalStore } from '../../services/diagnosticsCollector';
import {
  SPAConnectionStatus,
  SPAHudState,
} from '../../hooks/useSpacePiratesArenaSocket';
import {
  EliminationReason,
  SPASeatSnapshot,
  SeatKind,
  SkirmishMode,
} from '../../parsers/spacePiratesArenaCodec';
import {
  SPAConfigSnapshot,
  SPAPlayerLoadout,
} from '../../services/spaService';
import { TelemetryWell } from '@/components/ui/tactical';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { ArenaCommandCard, FlagshipNavMode } from './ArenaCommandCard';

export interface ArenaBottomBarProps {
  status: SPAConnectionStatus;
  hud: SPAHudState;
  myPlayerId: number;
  mySeat: SPASeatSnapshot | null;
  config: SPAConfigSnapshot | null;
  activeLoadout: SPAPlayerLoadout | null;
  missionLabel?: string;
  onDeploySquad: (compId: number) => void;
  activeBattalion?: 1 | 2;
  onToggleBattalion?: () => void;
  recentDeploySlot?: number | null;
  onOpenRules: () => void;
  onOpenMenu: () => void;
  canAccessDiagnostics?: boolean;
  /** Flagship Battle 4x1 nav column props (hidden when not in Flagship Battle) */
  showFlagshipNav?: boolean;
  flagshipNavMode?: FlagshipNavMode;
  onSelectFlagshipNav?: (mode: FlagshipNavMode) => void;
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

export const ArenaBottomBar: React.FC<ArenaBottomBarProps> = React.memo(
  ({
    status,
    hud,
    myPlayerId,
    mySeat,
    config,
    activeLoadout,
    missionLabel,
    onDeploySquad,
    activeBattalion = 1,
    onToggleBattalion,
    recentDeploySlot = null,
    onOpenRules,
    onOpenMenu,
    canAccessDiagnostics = false,
    showFlagshipNav = false,
    flagshipNavMode = FlagshipNavMode.Hold,
    onSelectFlagshipNav,
  }) => {
    const audioMuted = useSettingsStore((s) => s.audioMuted);
    const matchDialogueEnabled = useSettingsStore((s) => s.matchDialogueEnabled);
    const seatColorPalette = useSettingsStore((s) => s.seatColorPalette);
    const seatColors = getSeatPaletteColors(seatColorPalette);
    const setSetting = useSettingsStore((s) => s.setSetting);
    const diagnosticsOpen = useDiagnosticsModalStore((s) => s.open);
    const toggleDiagnostics = useDiagnosticsModalStore((s) => s.toggleModal);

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
      : hud.skirmishMode === SkirmishMode.FlagshipBattle || Boolean(showFlagshipNav);

    // Only render active seats on the current map
    const activeSeats = hud.seats.filter(
      (seat) => seat && seat.kind !== SeatKind.Closed && (seat.occupied || seat.eliminated)
    );

    return (
      <TooltipProvider delay={150}>
        <footer className="relative w-full shrink-0 spa-surface-bulkhead border-x-0 border-b-0 border-t border-[rgba(0,229,255,0.28)] px-2.5 py-1.5 text-[var(--spa-text-primary)] select-none z-30">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 right-0 h-[1px] bg-[linear-gradient(90deg,rgba(0,229,255,0.35)_0%,rgba(255,157,0,0.4)_50%,rgba(0,229,255,0.35)_100%)]"
          />

          <div className="flex items-center justify-between gap-2.5 min-w-0">
            {/* Far Left: Ultra-Compact Command Card (4x2 Battalions + optional 4x1 Flagship Nav) */}
            {mySeat && (
              <div className="shrink-0 pr-2.5 border-r border-[var(--spa-border-dim)]">
                <ArenaCommandCard
                  embedded
                  status={status}
                  hud={hud}
                  mySeat={mySeat}
                  config={config}
                  activeLoadout={activeLoadout}
                  onDeploySquad={onDeploySquad}
                  activeBattalion={activeBattalion}
                  onToggleBattalion={onToggleBattalion}
                  recentDeploySlot={recentDeploySlot}
                  showFlagshipNav={showFlagshipNav}
                  flagshipNavMode={flagshipNavMode}
                  onSelectFlagshipNav={onSelectFlagshipNav}
                />
              </div>
            )}

            {/* Center: Horizontal Strip of Active Seat Cards (100% existing telemetry preserved) */}
            <div className="flex items-stretch gap-2 min-w-0 flex-1 overflow-x-auto no-scrollbar">
              {activeSeats.map((seat) => {
                const idx = seat.seatIndex;
                const color = seatColors[idx] ?? '#38bdf8';
                const isMe = seat.kind === SeatKind.Human && seat.playerId === myPlayerId;
                const showFlagshipVitals = modeSpawnsFlagship || seat.flagshipAlive;

                const resPct =
                  seat.resourceMax > 0
                    ? Math.min(100, Math.round((seat.resourceCurrent / seat.resourceMax) * 100))
                    : 0;
                const baseShPct =
                  seat.baseShieldMax > 0
                    ? Math.min(100, Math.round((seat.baseShield / seat.baseShieldMax) * 100))
                    : 0;
                const baseHpPct =
                  seat.baseHullMax > 0
                    ? Math.min(100, Math.round((seat.baseHull / seat.baseHullMax) * 100))
                    : 0;

                return (
                  <div
                    key={idx}
                    className={`relative w-[224px] xl:w-[240px] shrink-0 pl-3 pr-2.5 py-1.5 spa-chamfer-sm bg-[rgba(8,12,20,0.92)] border flex flex-col justify-between ${
                      seat.eliminated
                        ? 'opacity-55 grayscale border-[var(--spa-border-danger)]'
                        : isMe
                        ? 'border-[var(--spa-border-bright)]'
                        : 'border-[var(--spa-border-dim)]'
                    }`}
                  >
                    {/* Localized 3px left-edge seat color strip */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 left-0 w-[3px]"
                      style={{ backgroundColor: seat.eliminated ? '#ff3b5c' : color }}
                    />

                    {/* Header: Seat Badge + Name + Series Wins / YOU */}
                    <div className="flex items-center justify-between gap-1.5 mb-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <span
                                className="h-4 px-1 inline-flex items-center spa-tabular text-[9px] font-extrabold text-[#05070d] leading-none shrink-0"
                                style={{
                                  backgroundColor: seat.eliminated ? '#ff3b5c' : color,
                                }}
                              />
                            }
                          >
                            S{idx + 1}
                          </TooltipTrigger>
                          <TooltipContent side="top" className="font-mono text-[10px]">
                            Seat {idx + 1} · {seat.username || `Commander ${idx + 1}`}
                          </TooltipContent>
                        </Tooltip>
                        <span className="font-display text-[11px] font-bold tracking-wide truncate text-[var(--spa-text-primary)] leading-tight">
                          {seat.username || `Commander ${idx + 1}`}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {seat.seriesWins > 0 && (
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <span className="h-4 px-1 inline-flex items-center spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] spa-tabular text-[9px] font-bold leading-none" />
                              }
                            >
                              ★{seat.seriesWins}
                            </TooltipTrigger>
                            <TooltipContent side="top" className="font-mono text-[10px]">
                              Series Wins in this Room: {seat.seriesWins}
                            </TooltipContent>
                          </Tooltip>
                        )}
                        {isMe && (
                          <span
                            className="h-4 px-1 inline-flex items-center spa-tabular text-[9px] font-extrabold text-[#05070d] leading-none"
                            style={{ backgroundColor: color }}
                          >
                            YOU
                          </span>
                        )}
                      </div>
                    </div>

                    {seat.eliminated ? (
                      <div className="w-full py-1.5 text-center spa-chamfer-sm bg-[var(--spa-danger-dim)] border border-[var(--spa-border-danger)] text-[#ff9bb0] font-display text-[10px] font-bold tracking-wider">
                        {formatEliminationLabel(seat.eliminationReason)}
                      </div>
                    ) : (
                      <div className="flex flex-col gap-1">
                        {/* Capital Goal Bar (Deterministic Width) */}
                        <Tooltip>
                          <TooltipTrigger render={<div className="cursor-default" />}>
                            <div className="flex items-center justify-between text-[9px] spa-tabular leading-tight mb-0.5">
                              <span className="text-[var(--spa-amber-hot)] font-bold truncate">
                                ${seat.resourceCurrent.toLocaleString()} / $
                                {seat.resourceMax.toLocaleString()}
                              </span>
                              {seat.inTransitCargo > 0 && (
                                <span className="text-[var(--spa-emerald)] font-semibold shrink-0 ml-1">
                                  +${seat.inTransitCargo.toLocaleString()}
                                </span>
                              )}
                            </div>
                            <div className="h-1.5 bg-[#04070d] border border-[var(--spa-border-dim)] overflow-hidden">
                              <div
                                className="h-full"
                                style={{
                                  width: `${resPct}%`,
                                  backgroundColor: resPct >= 75 ? '#ffb700' : color,
                                }}
                              />
                            </div>
                          </TooltipTrigger>
                          <TooltipContent side="top" className="font-mono text-[10px]">
                            <div className="flex flex-col gap-0.5">
                              <div className="text-amber-300 font-bold">
                                Capital: ${seat.resourceCurrent.toLocaleString()} / $
                                {seat.resourceMax.toLocaleString()} ({resPct}%)
                              </div>
                              {seat.inTransitCargo > 0 && (
                                <div className="text-emerald-300">
                                  In-Transit Cargo: +${seat.inTransitCargo.toLocaleString()}
                                </div>
                              )}
                            </div>
                          </TooltipContent>
                        </Tooltip>

                        {/* Unified Base Vitals (Deterministic Width) */}
                        <Tooltip>
                          <TooltipTrigger render={<div className="grid grid-cols-2 gap-1.5 cursor-default" />}>
                            <div>
                              <div className="flex justify-between text-[8px] spa-tabular text-[var(--spa-cyan)] leading-tight">
                                <span>SHIELD</span>
                                <span>{baseShPct}%</span>
                              </div>
                              <div className="h-1 bg-[#04070d] overflow-hidden mt-0.5">
                                <div
                                  className="h-full bg-[var(--spa-cyan)]"
                                  style={{ width: `${baseShPct}%` }}
                                />
                              </div>
                            </div>
                            <div>
                              <div className="flex justify-between text-[8px] spa-tabular text-[var(--spa-emerald)] leading-tight">
                                <span>{showFlagshipVitals ? 'FLAGSHIP HULL' : 'BASE HULL'}</span>
                                <span>{baseHpPct}%</span>
                              </div>
                              <div className="h-1 bg-[#04070d] overflow-hidden mt-0.5">
                                <div
                                  className="h-full bg-[var(--spa-emerald)]"
                                  style={{ width: `${baseHpPct}%` }}
                                />
                              </div>
                            </div>
                          </TooltipTrigger>
                          <TooltipContent side="top" className="font-mono text-[10px]">
                            <div className="flex flex-col gap-0.5">
                              <div className="text-sky-300">
                                {showFlagshipVitals ? 'Flagship Shield' : 'Shield'}:{' '}
                                {Math.round(seat.baseShield).toLocaleString()} /{' '}
                                {Math.round(seat.baseShieldMax).toLocaleString()} ({baseShPct}%)
                              </div>
                              <div className="text-emerald-300">
                                {showFlagshipVitals ? 'Flagship Hull' : 'Base Hull'}:{' '}
                                {Math.round(seat.baseHull).toLocaleString()} /{' '}
                                {Math.round(seat.baseHullMax).toLocaleString()} ({baseHpPct}%)
                              </div>
                            </div>
                          </TooltipContent>
                        </Tooltip>

                        {/* Fleet Telemetry */}
                        <div className="flex items-center justify-between text-[9px] spa-tabular text-[var(--spa-text-secondary)] pt-0.5 border-t border-[var(--spa-border-dim)] leading-tight">
                          <span>
                            Ships:{' '}
                            <strong className="text-[var(--spa-text-primary)]">
                              {seat.activeUnitCount}
                            </strong>
                            /{maxActiveUnitsPerSeat}
                          </span>
                          <span>
                            Harv:{' '}
                            <strong className="text-[var(--spa-amber-hot)]">
                              {seat.activeHarvesterCount}
                            </strong>
                          </span>
                          <span>
                            Kills:{' '}
                            <strong className="text-[var(--spa-cyan)]">{seat.kills}</strong>
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Far Right: Slim 2-Row Match Status & Icon Utility Cluster */}
            <div className="shrink-0 flex flex-col items-end justify-center gap-1.5 pl-2.5 border-l border-[var(--spa-border-dim)]">
              {/* Row 1: Connection, Mission/Mode, Round, Timer (Zero idle pulse) */}
              <div className="flex items-center gap-1.5 text-[10px] font-mono">
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <span
                        className={`inline-block size-2 shrink-0 ${
                          status === 'connected' ? 'bg-[var(--spa-emerald)]' : 'bg-[var(--spa-amber)]'
                        }`}
                      />
                    }
                  />
                  <TooltipContent side="top" className="font-mono text-[10px] uppercase">
                    Link Status: {status}
                  </TooltipContent>
                </Tooltip>

                {missionLabel ? (
                  <span className="h-4.5 px-1.5 inline-flex items-center spa-chamfer-sm bg-[var(--spa-emerald-dim)] border border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] text-[9px] font-bold max-w-[200px] truncate">
                    {missionLabel}
                  </span>
                ) : (
                  <>
                    <span className="uppercase text-[var(--spa-text-secondary)] font-semibold">
                      {hud.roomId} · {hud.matchMode.toUpperCase()}
                    </span>
                    <span
                      className={
                        hud.skirmishMode === SkirmishMode.FlagshipBattle
                          ? 'h-4.5 px-1.5 inline-flex items-center spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] text-[9px] font-bold'
                          : 'h-4.5 px-1.5 inline-flex items-center spa-chamfer-sm bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] text-[9px] font-bold'
                      }
                    >
                      {hud.skirmishMode === SkirmishMode.FlagshipBattle ? 'FLAGSHIP' : 'BASE DEF'}
                    </span>
                  </>
                )}

                {hud.roundNumber > 0 && !missionLabel && (
                  <span className="h-4.5 px-1.5 inline-flex items-center spa-chamfer-sm bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] text-[9px] font-bold">
                    R{hud.roundNumber}
                  </span>
                )}

                {!mySeat && (
                  <span className="h-4.5 px-1.5 inline-flex items-center spa-chamfer-sm bg-[var(--spa-magenta-dim)] border border-[var(--spa-border-magenta)] text-[#ff8ac0] text-[9px] font-bold">
                    OBSERVER
                  </span>
                )}

                <Tooltip>
                  <TooltipTrigger
                    render={
                      <TelemetryWell
                        compact
                        tone={timerUrgent ? 'danger' : 'default'}
                        className="cursor-default"
                        contentClassName={`px-2 py-0.5 inline-flex items-center gap-1 font-bold text-[11px] leading-none ${
                          timerUrgent
                            ? 'text-[var(--spa-danger)]'
                            : hasTimeLimit
                            ? 'text-[var(--spa-amber-hot)]'
                            : 'text-[var(--spa-cyan)]'
                        }`}
                      />
                    }
                  >
                    {hasTimeLimit && <Clock className="size-3 shrink-0" />}
                    <span>{timerStr}</span>
                  </TooltipTrigger>
                  <TooltipContent side="top" className="font-mono text-[10px]">
                    {hasTimeLimit ? 'Match Time Remaining' : 'Match Elapsed Time'}
                  </TooltipContent>
                </Tooltip>
              </div>

              {/* Row 2: Compact Chamfered Icon Utility Controls (Focus-Safe via blur()) */}
              <div className="flex items-center gap-1.5">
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
                        className={`size-7 inline-flex items-center justify-center spa-chamfer-sm border spa-snap cursor-pointer ${
                          matchDialogueEnabled
                            ? 'bg-[var(--spa-emerald-dim)] border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] hover:brightness-110'
                            : 'bg-[rgba(8,12,22,0.9)] border-[var(--spa-border-dim)] text-[var(--spa-text-muted)] hover:border-[var(--spa-border-bright)] hover:text-[var(--spa-text-primary)]'
                        }`}
                      />
                    }
                  >
                    {matchDialogueEnabled ? (
                      <MessageSquare className="size-3.5" />
                    ) : (
                      <MessageSquareOff className="size-3.5" />
                    )}
                  </TooltipTrigger>
                  <TooltipContent side="top" className="font-mono text-[10px]">
                    {matchDialogueEnabled
                      ? 'Comms Voice: ON — Click to mute dialogue'
                      : 'Comms Voice: OFF — Click to enable dialogue'}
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
                        className={`size-7 inline-flex items-center justify-center spa-chamfer-sm border spa-snap cursor-pointer ${
                          audioMuted
                            ? 'bg-[var(--spa-danger-dim)] border-[var(--spa-border-danger)] text-[#ff9bb0] hover:brightness-110'
                            : 'bg-[rgba(8,12,22,0.9)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] hover:text-[var(--spa-text-primary)]'
                        }`}
                      />
                    }
                  >
                    {audioMuted ? (
                      <VolumeX className="size-3.5" />
                    ) : (
                      <Volume2 className="size-3.5" />
                    )}
                  </TooltipTrigger>
                  <TooltipContent side="top" className="font-mono text-[10px]">
                    {audioMuted ? 'Audio: MUTED — Click to unmute' : 'Audio: ON — Click to mute'}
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
                          className={`size-7 inline-flex items-center justify-center spa-chamfer-sm border spa-snap cursor-pointer ${
                            diagnosticsOpen
                              ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] text-[var(--spa-cyan)]'
                              : 'bg-[rgba(8,12,22,0.9)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-cyan)] hover:text-[var(--spa-cyan)]'
                          }`}
                        />
                      }
                    >
                      <Activity className="size-3.5" />
                    </TooltipTrigger>
                    <TooltipContent side="top" className="font-mono text-[10px]">
                      {diagnosticsOpen ? 'Hide Diagnostic Telemetry' : 'Live Diagnostic Telemetry'}
                    </TooltipContent>
                  </Tooltip>
                )}

                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        aria-label="Arena Field Manual & Roster"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onOpenRules();
                        }}
                        className="size-7 inline-flex items-center justify-center spa-chamfer-sm border bg-[var(--spa-cyan-dim)] border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] hover:brightness-115 spa-snap cursor-pointer"
                      />
                    }
                  >
                    <BookOpen className="size-3.5" />
                  </TooltipTrigger>
                  <TooltipContent side="top" className="font-mono text-[10px]">
                    Arena Field Manual &amp; Roster
                  </TooltipContent>
                </Tooltip>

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
                        className="size-7 inline-flex items-center justify-center spa-chamfer-sm border bg-[rgba(16,23,38,0.94)] border-[var(--spa-border-bright)] text-[var(--spa-text-primary)] hover:border-[var(--spa-cyan)] hover:text-[var(--spa-cyan)] spa-snap cursor-pointer"
                      />
                    }
                  >
                    <Menu className="size-3.5" />
                  </TooltipTrigger>
                  <TooltipContent side="top" className="font-mono text-[10px]">
                    Tactical Command Menu (Esc)
                  </TooltipContent>
                </Tooltip>
              </div>
            </div>
          </div>
        </footer>
      </TooltipProvider>
    );
  }
);
