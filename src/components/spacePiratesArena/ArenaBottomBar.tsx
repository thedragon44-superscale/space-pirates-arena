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
import { ARENA_SEAT_COLORS } from '../../config/arenaSeats';
import { useSettingsStore } from '../../config/settingsStore';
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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
  recentDeploySlot?: number | null;
  onOpenRules: () => void;
  onOpenMenu: () => void;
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
    recentDeploySlot = null,
    onOpenRules,
    onOpenMenu,
    showFlagshipNav = false,
    flagshipNavMode = FlagshipNavMode.Hold,
    onSelectFlagshipNav,
  }) => {
    const audioMuted = useSettingsStore((s) => s.audioMuted);
    const matchDialogueEnabled = useSettingsStore((s) => s.matchDialogueEnabled);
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

    // Only render active seats on the current map
    const activeSeats = hud.seats.filter(
      (seat) => seat && seat.kind !== SeatKind.Closed && (seat.occupied || seat.eliminated)
    );

    return (
      <TooltipProvider delay={150}>
        <footer className="relative w-full shrink-0 bg-[#070b15]/96 border-t border-white/[0.1] px-2.5 py-1.5 text-slate-100 select-none z-30 shadow-[0_-8px_24px_rgba(0,0,0,0.5)]">
          <div className="pointer-events-none absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-cyan-400/25 via-amber-400/30 to-cyan-400/25" />

          <div className="flex items-center justify-between gap-2.5 min-w-0">
            {/* Far Left: Ultra-Compact Command Card (4x2 Battalions + optional 4x1 Flagship Nav) */}
            {mySeat && (
              <div className="shrink-0 pr-2.5 border-r border-white/[0.08]">
                <ArenaCommandCard
                  embedded
                  status={status}
                  hud={hud}
                  mySeat={mySeat}
                  config={config}
                  activeLoadout={activeLoadout}
                  onDeploySquad={onDeploySquad}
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
                const color = ARENA_SEAT_COLORS[idx] ?? '#38bdf8';
                const isMe = seat.kind === SeatKind.Human && seat.playerId === myPlayerId;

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
                    className={`w-[224px] xl:w-[240px] shrink-0 px-2.5 py-1.5 rounded-none bg-[#0a1020]/95 border shadow-[0_6px_18px_rgba(0,0,0,0.4)] flex flex-col justify-between ${
                      seat.eliminated ? 'opacity-55 grayscale' : ''
                    }`}
                    style={{
                      borderColor: seat.eliminated
                        ? 'rgba(244,63,94,0.45)'
                        : `${color}${isMe ? 'cc' : '66'}`,
                      boxShadow: isMe && !seat.eliminated ? `0 0 18px ${color}24` : undefined,
                    }}
                  >
                    {/* Header: Seat Badge + Name + Series Wins / AI / YOU */}
                    <div className="flex items-center justify-between gap-1.5 mb-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Badge
                                variant="default"
                                className="h-4 px-1 py-0 text-[9px] font-extrabold text-slate-950 border-0 leading-none"
                                style={{
                                  backgroundColor: seat.eliminated ? '#f43f5e' : color,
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
                        <span className="font-display text-xs font-bold tracking-wide truncate text-slate-100 leading-tight">
                          {seat.username || `Commander ${idx + 1}`}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {seat.seriesWins > 0 && (
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <Badge
                                  variant="outline"
                                  className="h-4 px-1 py-0 bg-amber-500/20 border-amber-400/45 text-amber-300 text-[9px] font-bold leading-none"
                                />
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
                          <Badge
                            variant="default"
                            className="h-4 px-1 py-0 text-[9px] font-bold text-slate-950 border-0 leading-none"
                            style={{ backgroundColor: color }}
                          >
                            YOU
                          </Badge>
                        )}
                      </div>
                    </div>

                    {seat.eliminated ? (
                      <Badge
                        variant="destructive"
                        className="w-full h-auto py-1.5 justify-center text-[10px] font-bold tracking-wider"
                      >
                        {formatEliminationLabel(seat.eliminationReason)}
                      </Badge>
                    ) : (
                      <div className="flex flex-col gap-1">
                        {/* Capital Goal Bar */}
                        <Tooltip>
                          <TooltipTrigger render={<div className="cursor-default" />}>
                            <div className="flex items-center justify-between text-[9px] font-mono leading-tight mb-0.5">
                              <span className="text-amber-300 font-bold truncate tabular-nums">
                                ${seat.resourceCurrent.toLocaleString()} / $
                                {seat.resourceMax.toLocaleString()}
                              </span>
                              {seat.inTransitCargo > 0 && (
                                <span className="text-emerald-300 font-semibold shrink-0 ml-1 tabular-nums">
                                  +${seat.inTransitCargo.toLocaleString()}
                                </span>
                              )}
                            </div>
                            <div className="h-1.5 rounded-none bg-slate-900 border border-white/10 overflow-hidden">
                              <div
                                className="h-full rounded-none transition-all duration-150"
                                style={{
                                  width: `${resPct}%`,
                                  backgroundColor: resPct >= 75 ? '#facc15' : color,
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

                        {/* Unified Base Vitals */}
                        <Tooltip>
                          <TooltipTrigger render={<div className="grid grid-cols-2 gap-1.5 cursor-default" />}>
                            <div>
                              <div className="flex justify-between text-[8px] font-mono text-sky-300/90 leading-tight tabular-nums">
                                <span>SHIELD</span>
                                <span>{baseShPct}%</span>
                              </div>
                              <div className="h-1 rounded-none bg-slate-900 overflow-hidden mt-0.5">
                                <div
                                  className="h-full rounded-none bg-sky-400 transition-all duration-150"
                                  style={{ width: `${baseShPct}%` }}
                                />
                              </div>
                            </div>
                            <div>
                              <div className="flex justify-between text-[8px] font-mono text-emerald-300/90 leading-tight tabular-nums">
                                <span>BASE HULL</span>
                                <span>{baseHpPct}%</span>
                              </div>
                              <div className="h-1 rounded-none bg-slate-900 overflow-hidden mt-0.5">
                                <div
                                  className="h-full rounded-none bg-emerald-400 transition-all duration-150"
                                  style={{ width: `${baseHpPct}%` }}
                                />
                              </div>
                            </div>
                          </TooltipTrigger>
                          <TooltipContent side="top" className="font-mono text-[10px]">
                            <div className="flex flex-col gap-0.5">
                              <div className="text-sky-300">
                                Shield: {Math.round(seat.baseShield).toLocaleString()} /{' '}
                                {Math.round(seat.baseShieldMax).toLocaleString()} ({baseShPct}%)
                              </div>
                              <div className="text-emerald-300">
                                Base Hull: {Math.round(seat.baseHull).toLocaleString()} /{' '}
                                {Math.round(seat.baseHullMax).toLocaleString()} ({baseHpPct}%)
                              </div>
                            </div>
                          </TooltipContent>
                        </Tooltip>

                        {/* Fleet Telemetry */}
                        <div className="flex items-center justify-between text-[9px] font-mono text-slate-400 pt-0.5 border-t border-white/[0.06] leading-tight tabular-nums">
                          <span>
                            Ships: <strong className="text-slate-200">{seat.activeUnitCount}</strong>/
                            {maxActiveUnitsPerSeat}
                          </span>
                          <span>
                            Harv: <strong className="text-amber-300">{seat.activeHarvesterCount}</strong>
                          </span>
                          <span>
                            Kills: <strong className="text-cyan-300">{seat.kills}</strong>
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Far Right: Slim 2-Row Match Status & Icon Utility Cluster */}
            <div className="shrink-0 flex flex-col items-end justify-center gap-1.5 pl-2.5 border-l border-white/[0.08]">
              {/* Row 1: Connection, Mission/Mode, Round, Timer */}
              <div className="flex items-center gap-1.5 text-[10px] font-mono">
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <span
                        className={`inline-block size-2 rounded-none shrink-0 ${
                          status === 'connected' ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                        }`}
                      />
                    }
                  />
                  <TooltipContent side="top" className="font-mono text-[10px] uppercase">
                    Link Status: {status}
                  </TooltipContent>
                </Tooltip>

                {missionLabel ? (
                  <Badge
                    variant="outline"
                    className="h-4.5 px-1.5 bg-emerald-500/15 border-emerald-400/40 text-emerald-200 text-[9px] font-bold max-w-[200px] truncate"
                  >
                    {missionLabel}
                  </Badge>
                ) : (
                  <>
                    <span className="uppercase text-slate-300 font-semibold">
                      {hud.roomId} · {hud.matchMode.toUpperCase()}
                    </span>
                    <Badge
                      variant="outline"
                      className={
                        hud.skirmishMode === SkirmishMode.FlagshipBattle
                          ? 'h-4.5 px-1.5 bg-amber-500/15 border-amber-400/40 text-amber-200 text-[9px] font-bold'
                          : 'h-4.5 px-1.5 bg-cyan-500/12 border-cyan-400/35 text-cyan-200 text-[9px] font-bold'
                      }
                    >
                      {hud.skirmishMode === SkirmishMode.FlagshipBattle ? 'FLAGSHIP' : 'BASE DEF'}
                    </Badge>
                  </>
                )}

                {hud.roundNumber > 0 && !missionLabel && (
                  <Badge
                    variant="outline"
                    className="h-4.5 px-1.5 bg-cyan-500/15 border-cyan-400/35 text-cyan-200 text-[9px] font-bold"
                  >
                    R{hud.roundNumber}
                  </Badge>
                )}

                {!mySeat && (
                  <Badge
                    variant="outline"
                    className="h-4.5 px-1.5 bg-violet-500/18 border-violet-400/40 text-violet-200 text-[9px] font-bold"
                  >
                    OBSERVER
                  </Badge>
                )}

                <span className="text-slate-600">|</span>

                <Tooltip>
                  <TooltipTrigger
                    render={
                      <span
                        className={`inline-flex items-center gap-1 font-bold text-[11px] tabular-nums cursor-default ${
                          timerUrgent
                            ? 'text-rose-400 animate-pulse'
                            : hasTimeLimit
                            ? 'text-amber-300'
                            : 'text-cyan-300'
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

              {/* Row 2: Compact Icon-Only Square Utility Controls */}
              <div className="flex items-center gap-1.5">
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label={
                          matchDialogueEnabled
                            ? 'Disable Mid-Battle Dialogue & Comms Voice'
                            : 'Enable Mid-Battle Dialogue & Comms Voice'
                        }
                        onClick={(e) => {
                          e.currentTarget.blur();
                          setSetting('matchDialogueEnabled', !matchDialogueEnabled);
                        }}
                        className={
                          matchDialogueEnabled
                            ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/45 text-emerald-200 hover:text-emerald-100'
                            : 'bg-slate-900/80 hover:bg-slate-800 border-white/15 text-slate-400 hover:text-slate-200'
                        }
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
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label={audioMuted ? 'Unmute Audio' : 'Mute Audio'}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          setSetting('audioMuted', !audioMuted);
                        }}
                        className={
                          audioMuted
                            ? 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-400/45 text-rose-200 hover:text-rose-100'
                            : 'bg-white/[0.05] hover:bg-white/[0.12] border-white/15 text-slate-200'
                        }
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

                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label="Toggle Live Diagnostic Telemetry"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          toggleDiagnostics();
                        }}
                        className={
                          diagnosticsOpen
                            ? 'bg-cyan-500/25 hover:bg-cyan-500/35 border-cyan-400/65 text-cyan-100 shadow-[0_0_12px_rgba(34,211,238,0.22)]'
                            : 'bg-white/[0.05] hover:bg-cyan-500/18 border-white/15 hover:border-cyan-400/45 text-slate-300 hover:text-cyan-200'
                        }
                      />
                    }
                  >
                    <Activity className="size-3.5" />
                  </TooltipTrigger>
                  <TooltipContent side="top" className="font-mono text-[10px]">
                    {diagnosticsOpen ? 'Hide Diagnostic Telemetry' : 'Live Diagnostic Telemetry'}
                  </TooltipContent>
                </Tooltip>

                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label="Arena Field Manual & Roster"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onOpenRules();
                        }}
                        className="bg-cyan-500/12 hover:bg-cyan-500/24 border-cyan-400/40 text-cyan-200 hover:text-cyan-100"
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
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label="Open Tactical Command Menu (Esc)"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onOpenMenu();
                        }}
                        className="bg-white/[0.08] hover:bg-white/[0.16] border-white/20 text-slate-100"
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
