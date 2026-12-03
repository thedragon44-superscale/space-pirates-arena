// src/components/spacePiratesArena/ArenaBottomBar.tsx
import React from 'react';
import { ARENA_SEAT_COLORS } from '../../config/arenaSeats';
import { useSettingsStore } from '../../config/settingsStore';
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
import { IconBook, IconSliders } from '../common/TacticalIcons';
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
    onOpenRules,
    onOpenMenu,
    showFlagshipNav = false,
    flagshipNavMode = FlagshipNavMode.Hold,
    onSelectFlagshipNav,
  }) => {
    const audioMuted = useSettingsStore((s) => s.audioMuted);
    const matchDialogueEnabled = useSettingsStore((s) => s.matchDialogueEnabled);
    const setSetting = useSettingsStore((s) => s.setSetting);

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
              const isAI = seat.kind === SeatKind.AI;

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
                  className={`w-[224px] xl:w-[240px] shrink-0 px-2.5 py-1.5 rounded-lg bg-[#0a1020]/95 border shadow-[0_6px_18px_rgba(0,0,0,0.4)] flex flex-col justify-between ${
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
                      <span
                        className="px-1 py-0.25 rounded text-[9px] font-mono font-extrabold text-slate-950 shrink-0 leading-none"
                        style={{
                          backgroundColor: seat.eliminated ? '#f43f5e' : color,
                        }}
                        title={`Seat ${idx + 1}`}
                      >
                        S{idx + 1}
                      </span>
                      <span className="font-display text-xs font-bold tracking-wide truncate text-slate-100 leading-tight">
                        {seat.username || `Commander ${idx + 1}`}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {seat.seriesWins > 0 && (
                        <span
                          className="px-1 py-0.25 rounded bg-amber-500/20 border border-amber-400/45 text-amber-300 text-[9px] font-mono font-bold leading-none"
                          title="Series Wins in this Room"
                        >
                          ★{seat.seriesWins}
                        </span>
                      )}
                      {isAI && (
                        <span className="px-1 py-0.25 rounded bg-slate-700/75 text-slate-200 text-[9px] font-mono font-bold uppercase leading-none">
                          AI
                        </span>
                      )}
                      {isMe && (
                        <span
                          className="px-1 py-0.25 rounded text-[9px] font-mono font-bold uppercase text-slate-950 leading-none"
                          style={{ backgroundColor: color }}
                        >
                          YOU
                        </span>
                      )}
                    </div>
                  </div>

                  {seat.eliminated ? (
                    <div className="py-1.5 text-center rounded bg-rose-500/15 border border-rose-500/40 text-rose-300 font-mono text-[10px] font-bold uppercase tracking-wider">
                      {formatEliminationLabel(seat.eliminationReason)}
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1">
                      {/* Capital Goal Bar */}
                      <div>
                        <div className="flex items-center justify-between text-[9px] font-mono leading-tight mb-0.5">
                          <span className="text-amber-300 font-bold truncate">
                            ${seat.resourceCurrent.toLocaleString()} / $
                            {seat.resourceMax.toLocaleString()}
                          </span>
                          {seat.inTransitCargo > 0 && (
                            <span
                              className="text-emerald-300 font-semibold shrink-0 ml-1"
                              title="In-transit cargo returning to base"
                            >
                              +${seat.inTransitCargo.toLocaleString()}
                            </span>
                          )}
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-900 border border-white/10 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-150"
                            style={{
                              width: `${resPct}%`,
                              backgroundColor: resPct >= 75 ? '#facc15' : color,
                            }}
                          />
                        </div>
                      </div>

                      {/* Unified Base Vitals */}
                      <div className="grid grid-cols-2 gap-1.5">
                        <div>
                          <div className="flex justify-between text-[8px] font-mono text-sky-300/90 leading-tight">
                            <span>SHIELD</span>
                            <span>{baseShPct}%</span>
                          </div>
                          <div className="h-1 rounded-full bg-slate-900 overflow-hidden mt-0.5">
                            <div
                              className="h-full bg-sky-400 transition-all duration-150"
                              style={{ width: `${baseShPct}%` }}
                            />
                          </div>
                        </div>
                        <div>
                          <div className="flex justify-between text-[8px] font-mono text-emerald-300/90 leading-tight">
                            <span>BASE HULL</span>
                            <span>{baseHpPct}%</span>
                          </div>
                          <div className="h-1 rounded-full bg-slate-900 overflow-hidden mt-0.5">
                            <div
                              className="h-full bg-emerald-400 transition-all duration-150"
                              style={{ width: `${baseHpPct}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Fleet Telemetry */}
                      <div className="flex items-center justify-between text-[9px] font-mono text-slate-400 pt-0.5 border-t border-white/[0.06] leading-tight">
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

          {/* Far Right: Slim 2-Row Match Status & Utility Cluster */}
          <div className="shrink-0 flex flex-col items-end justify-center gap-1.5 pl-2.5 border-l border-white/[0.08]">
            {/* Row 1: Connection, Mission/Mode, Round, Timer */}
            <div className="flex items-center gap-2 text-[10px] font-mono">
              <span
                className={`inline-block w-2 h-2 rounded-full shrink-0 ${
                  status === 'connected' ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                }`}
                title={`Connection: ${status}`}
              />
              {missionLabel ? (
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 font-bold uppercase tracking-wider max-w-[200px] truncate">
                  {missionLabel}
                </span>
              ) : (
                <>
                  <span className="uppercase text-slate-300 font-semibold">
                    {hud.roomId} · {hud.matchMode.toUpperCase()}
                  </span>
                  <span
                    className={`px-1.5 py-0.25 rounded border text-[9px] font-bold uppercase ${
                      hud.skirmishMode === SkirmishMode.FlagshipBattle
                        ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                        : 'bg-cyan-500/12 border-cyan-400/35 text-cyan-200'
                    }`}
                  >
                    {hud.skirmishMode === SkirmishMode.FlagshipBattle ? 'FLAGSHIP' : 'BASE DEF'}
                  </span>
                </>
              )}
              {hud.roundNumber > 0 && !missionLabel && (
                <span className="px-1.5 py-0.25 rounded bg-cyan-500/15 border border-cyan-400/35 text-cyan-200 text-[9px] font-bold">
                  R{hud.roundNumber}
                </span>
              )}
              {!mySeat && (
                <span className="px-1.5 py-0.25 rounded bg-violet-500/18 border border-violet-400/40 text-violet-200 text-[9px] font-bold uppercase tracking-wider">
                  OBSERVER
                </span>
              )}
              <span className="text-slate-600">|</span>
              <span
                className={`font-bold text-[11px] tabular-nums ${
                  timerUrgent
                    ? 'text-rose-400 animate-pulse'
                    : hasTimeLimit
                    ? 'text-amber-300'
                    : 'text-cyan-300'
                }`}
                title={hasTimeLimit ? 'Match Time Remaining' : 'Match Elapsed Time'}
              >
                {hasTimeLimit ? `⏱ ${timerStr}` : timerStr}
              </span>
            </div>

            {/* Row 2: Utility Controls (COMMS, SFX, MANUAL, MENU) */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSetting('matchDialogueEnabled', !matchDialogueEnabled)}
                title={
                  matchDialogueEnabled
                    ? 'Disable Mid-Battle Dialogue & Comms Voice'
                    : 'Enable Mid-Battle Dialogue & Comms Voice'
                }
                className={`px-2 py-1 rounded-md border text-[10px] font-mono font-semibold uppercase cursor-pointer transition leading-none ${
                  matchDialogueEnabled
                    ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/40 text-emerald-200'
                    : 'bg-slate-800/80 hover:bg-slate-700/80 border-white/15 text-slate-400'
                }`}
              >
                {matchDialogueEnabled ? 'COMMS ON' : 'COMMS OFF'}
              </button>

              <button
                type="button"
                onClick={() => setSetting('audioMuted', !audioMuted)}
                title={audioMuted ? 'Unmute Audio' : 'Mute Audio'}
                className={`px-2 py-1 rounded-md border text-[10px] font-mono font-semibold uppercase cursor-pointer transition leading-none ${
                  audioMuted
                    ? 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                    : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/10 text-slate-300'
                }`}
              >
                {audioMuted ? 'SFX OFF' : 'SFX ON'}
              </button>

              <button
                type="button"
                onClick={onOpenRules}
                title="Arena Field Manual & Roster"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-cyan-500/12 hover:bg-cyan-500/24 border border-cyan-400/35 text-cyan-200 text-[10px] font-mono font-semibold uppercase cursor-pointer transition leading-none"
              >
                <IconBook size={10} />
                <span>Manual</span>
              </button>

              <button
                type="button"
                onClick={onOpenMenu}
                title="Open Tactical Command Menu (Esc)"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-slate-100 text-[10px] font-mono font-semibold uppercase tracking-wide cursor-pointer transition leading-none"
              >
                <IconSliders size={10} />
                <span>Menu</span>
              </button>
            </div>
          </div>
        </div>
      </footer>
    );
  }
);
