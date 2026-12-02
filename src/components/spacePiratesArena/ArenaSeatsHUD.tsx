// src/components/spacePiratesArena/ArenaSeatsHUD.tsx
import React from 'react';
import { CARDINAL_SEATS } from '../../config/arenaSeats';
import {
  EliminationReason,
  SPASeatSnapshot,
  SeatKind,
} from '../../parsers/spacePiratesArenaCodec';

export interface ArenaSeatsHUDProps {
  seats: SPASeatSnapshot[];
  myPlayerId: number;
  maxActiveUnitsPerSeat: number;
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

export const ArenaSeatsHUD: React.FC<ArenaSeatsHUDProps> = React.memo(
  ({ seats, myPlayerId, maxActiveUnitsPerSeat }) => {
    return (
      <div className="pointer-events-none absolute inset-0 z-20">
        {CARDINAL_SEATS.map((seatMeta) => {
          const idx = seatMeta.index;
          const seat = seats[idx];
          if (!seat || seat.kind === SeatKind.Closed || (!seat.occupied && !seat.eliminated)) {
            return null;
          }

          const color = seatMeta.color;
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
              key={seatMeta.key}
              className={`pointer-events-auto absolute ${seatMeta.hudPositionClass} w-64 px-3.5 py-2.5 rounded-xl bg-[#070c18]/92 border shadow-[0_10px_28px_rgba(0,0,0,0.55)] ${
                seat.eliminated ? 'opacity-55 grayscale' : ''
              }`}
              style={{
                borderColor: seat.eliminated
                  ? 'rgba(244,63,94,0.45)'
                  : `${color}${isMe ? 'cc' : '66'}`,
                boxShadow: isMe && !seat.eliminated ? `0 0 22px ${color}24` : undefined,
              }}
            >
              {/* Header */}
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="px-1.5 py-0.25 rounded text-[9px] font-mono font-extrabold text-slate-950 shrink-0"
                    style={{
                      backgroundColor: seat.eliminated ? '#f43f5e' : color,
                    }}
                    title={`${seatMeta.label} Bay`}
                  >
                    {seatMeta.shortLabel}
                  </span>
                  <span className="font-display text-sm font-bold tracking-wide truncate text-slate-100">
                    {seat.username || `${seatMeta.label} Commander`}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {seat.seriesWins > 0 && (
                    <span
                      className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/45 text-amber-300 text-[9px] font-mono font-bold"
                      title="Series Wins in this Room"
                    >
                      ★{seat.seriesWins}
                    </span>
                  )}
                  {isAI && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-700/70 text-slate-200 text-[9px] font-mono font-bold uppercase">
                      AI
                    </span>
                  )}
                  {isMe && (
                    <span
                      className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase text-slate-950"
                      style={{ backgroundColor: color }}
                    >
                      YOU
                    </span>
                  )}
                </div>
              </div>

              {seat.eliminated ? (
                <div className="py-1.5 text-center rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 font-mono text-[11px] font-bold uppercase tracking-wider">
                  {formatEliminationLabel(seat.eliminationReason)}
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {/* Capital Goal Bar */}
                  <div>
                    <div className="flex items-center justify-between text-[10px] font-mono mb-0.5">
                      <span className="text-amber-300 font-bold">
                        ${seat.resourceCurrent.toLocaleString()} / $
                        {seat.resourceMax.toLocaleString()}
                      </span>
                      {seat.inTransitCargo > 0 && (
                        <span className="text-emerald-300 font-semibold">
                          +${seat.inTransitCargo.toLocaleString()} in transit
                        </span>
                      )}
                    </div>
                    <div className="h-2 rounded-full bg-slate-900 border border-white/10 overflow-hidden">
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
                      <div className="flex justify-between text-[9px] font-mono text-sky-300/90">
                        <span>SHIELD</span>
                        <span>{baseShPct}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-900 overflow-hidden">
                        <div
                          className="h-full bg-sky-400 transition-all duration-150"
                          style={{ width: `${baseShPct}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-[9px] font-mono text-emerald-300/90">
                        <span>BASE HULL</span>
                        <span>{baseHpPct}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-900 overflow-hidden">
                        <div
                          className="h-full bg-emerald-400 transition-all duration-150"
                          style={{ width: `${baseHpPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Fleet Telemetry */}
                  <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 pt-0.5 border-t border-white/[0.06]">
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
    );
  }
);
