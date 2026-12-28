// src/components/spacePiratesArena/match/ArenaVictoryOverlay.tsx
import React from 'react';
import { Clock, Map as MapIcon, RotateCcw } from 'lucide-react';
import {
  ChamferButton,
  TacticalFrame,
  TelemetryWell,
} from '@/components/ui/tactical';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { spAudio } from '../../../audio/spacePiratesAudio';
import { SPAHudState } from '../../../hooks/useSpacePiratesArenaSocket';
import {
  EliminationReason,
  SPASeatSnapshot,
  SeatKind,
  WinReason,
} from '../../../parsers/spacePiratesArenaCodec';
import { MapDefinition } from '../../../services/mapService';
import { SPAPlayerLoadout } from '../../../services/spaService';

export function formatElimLabel(reason: EliminationReason): string {
  switch (reason) {
    case EliminationReason.BaseDestroyed:
      return 'Base Destroyed';
    case EliminationReason.BankruptNoUnits:
      return 'Fleet Wiped';
    case EliminationReason.Forfeit:
      return 'Forfeit';
    default:
      return 'Eliminated';
  }
}

export interface ArenaVictoryOverlayProps {
  hud: SPAHudState;
  mySeat: SPASeatSnapshot | null;
  myPlayerId: number;
  rankedSeats: SPASeatSnapshot[];
  seatColors: readonly string[];
  loadouts: SPAPlayerLoadout[];
  selectedLoadoutSlot: number;
  selectedMap: MapDefinition | null;
  isHost: boolean;
  matchMode: 'pve' | 'pvp';
  onSelectLoadoutSlot: (slot: number) => void;
  onOpenMapPicker: () => void;
  onRematch: () => void;
  onReturnToLobby: () => void;
  onExitToMenu: () => void;
}

export const ArenaVictoryOverlay: React.FC<ArenaVictoryOverlayProps> = ({
  hud,
  mySeat,
  myPlayerId,
  rankedSeats,
  seatColors,
  loadouts,
  selectedLoadoutSlot,
  selectedMap,
  isHost,
  matchMode,
  onSelectLoadoutSlot,
  onOpenMapPicker,
  onRematch,
  onReturnToLobby,
  onExitToMenu,
}) => {
  const winnerSeat = hud.winnerSeatIndex >= 0 ? hud.seats[hud.winnerSeatIndex] : null;
  const winnerTeamId = hud.winnerTeamId ?? 0;
  const winningTeamNames =
    winnerTeamId > 0
      ? rankedSeats
          .filter((s) => (s.teamId ?? 0) === winnerTeamId)
          .map((s) => s.username)
          .join(' & ')
      : '';
  const finalElapsedSec = Math.max(0, Math.floor(hud.elapsedTicks / 60));
  const finalTimeStr = `${Math.floor(finalElapsedSec / 60)}:${String(finalElapsedSec % 60).padStart(2, '0')}`;

  return (
    <TooltipProvider delay={150}>
      <div className="pointer-events-auto absolute inset-0 bg-[rgba(3,5,10,0.84)] flex items-center justify-center p-4">
        <TacticalFrame
          variant="bulkhead"
          chamfer="lg"
          accent="amber"
          className="w-full max-w-2xl shadow-[0_24px_64px_rgba(0,0,0,0.88)]"
          contentClassName="p-6 gap-5"
        >
          {/* Winner Banner */}
          <div className="text-center border-b border-[var(--spa-border-dim)] pb-4">
            <div className="inline-flex items-center gap-2 text-[10px] font-mono uppercase tracking-[0.2em] text-[var(--spa-amber-hot)]">
              <span>Round {Math.max(1, hud.roundNumber)} Complete</span>
              <span className="text-[var(--spa-text-muted)]">·</span>
              <span>
                {hud.winReason === WinReason.ResourceGoalReached
                  ? 'Capital Victory Goal Reached'
                  : hud.winReason === WinReason.TimeLimitReached
                  ? 'Match Time Limit Reached'
                  : hud.winReason === WinReason.KillTargetReached
                  ? 'Kill Score Victory Target Reached'
                  : winnerTeamId > 0
                  ? 'Last Team Standing'
                  : 'Last Commander Standing'}
              </span>
            </div>
            <h2
              className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-wider mt-1"
              style={{
                color:
                  hud.winnerSeatIndex >= 0
                    ? seatColors[hud.winnerSeatIndex]
                    : '#eef5ff',
              }}
            >
              {winnerTeamId > 0
                ? `Team ${winnerTeamId} Wins!`
                : winnerSeat
                ? `${winnerSeat.username} Wins!`
                : 'Draw Match'}
            </h2>
            {winnerTeamId > 0 && winningTeamNames && (
              <div className="mt-1 font-mono text-xs text-[var(--spa-text-secondary)]">
                {winningTeamNames}
              </div>
            )}
            <div className="mt-2.5 flex items-center justify-center">
              <TelemetryWell
                compact
                contentClassName="px-2.5 py-1 inline-flex items-center gap-1.5 font-mono text-xs"
              >
                <Clock className="size-3 text-[var(--spa-text-muted)] shrink-0" />
                <span className="text-[9px] uppercase tracking-wider text-[var(--spa-text-muted)]">
                  Final Time
                </span>
                <strong className="text-[var(--spa-cyan)] spa-tabular">
                  {finalTimeStr}
                </strong>
              </TelemetryWell>
            </div>
          </div>

          {/* Post-Match Scoreboard */}
          <div className="spa-surface-well spa-chamfer-sm overflow-hidden">
            <table className="w-full text-left text-xs border-collapse font-mono">
              <thead className="bg-[rgba(17,22,34,0.88)] text-[10px] uppercase tracking-wider text-[var(--spa-text-muted)] border-b border-[var(--spa-border-dim)]">
                <tr>
                  <th className="px-3 py-2">Commander</th>
                  <th className="px-2 py-2 text-center">Wins</th>
                  <th className="px-2 py-2 text-right">Capital</th>
                  <th className="px-2 py-2 text-right">Harvested</th>
                  <th className="px-2 py-2 text-right">Stolen</th>
                  <th className="px-2 py-2 text-right">K / L</th>
                  <th className="px-3 py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--spa-border-dim)] spa-tabular">
                {rankedSeats.map((s) => {
                  const color = seatColors[s.seatIndex] || '#9ab0cc';
                  const isWinner =
                    s.seatIndex === hud.winnerSeatIndex ||
                    (winnerTeamId > 0 && (s.teamId ?? 0) === winnerTeamId);
                  const isMe = s.kind === SeatKind.Human && s.playerId === myPlayerId;
                  return (
                    <tr
                      key={s.seatIndex}
                      className={
                        isWinner
                          ? 'bg-[rgba(255,157,0,0.08)]'
                          : 'hover:bg-[rgba(16,23,38,0.55)]'
                      }
                    >
                      <td className="px-3 py-2 font-sans font-semibold text-[var(--spa-text-primary)]">
                        <span className="inline-flex items-center gap-2">
                          <span
                            className="size-2.5 shrink-0"
                            style={{ backgroundColor: color }}
                          />
                          {(s.teamId ?? 0) > 0 && (
                            <span className="h-4 px-1 inline-flex items-center bg-[var(--spa-surface-well)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] text-[9px] font-mono font-bold">
                              T{s.teamId}
                            </span>
                          )}
                          <span className="truncate max-w-[150px]">{s.username}</span>
                          {isMe && (
                            <span className="h-4 px-1 inline-flex items-center spa-chamfer-sm bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] text-[9px] font-mono">
                              YOU
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-center font-bold text-[var(--spa-amber-hot)]">
                        {s.seriesWins > 0 ? `★ ${s.seriesWins}` : '—'}
                      </td>
                      <td className="px-2 py-2 text-right font-bold text-[var(--spa-cyan)]">
                        ${s.resourceCurrent.toLocaleString()}
                      </td>
                      <td className="px-2 py-2 text-right text-[var(--spa-emerald)]">
                        ${s.totalHarvested.toLocaleString()}
                      </td>
                      <td className="px-2 py-2 text-right text-[var(--spa-amber-hot)]">
                        ${s.totalStolen.toLocaleString()}
                      </td>
                      <td className="px-2 py-2 text-right text-[var(--spa-text-secondary)]">
                        {s.kills}/{s.losses}
                      </td>
                      <td className="px-3 py-2 text-right text-[10px] uppercase">
                        {isWinner ? (
                          <span className="h-4.5 px-1.5 inline-flex items-center spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] text-[9px] font-bold">
                            Victor
                          </span>
                        ) : s.eliminated ? (
                          <span className="h-4.5 px-1.5 inline-flex items-center spa-chamfer-sm bg-[var(--spa-danger-dim)] border border-[var(--spa-border-danger)] text-[#ff9bb0] text-[9px] font-bold">
                            {formatElimLabel(s.eliminationReason)}
                          </span>
                        ) : (
                          <span className="h-4.5 px-1.5 inline-flex items-center spa-chamfer-sm bg-[rgba(16,23,38,0.8)] border border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] text-[9px]">
                            Survived
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Between-Round Quick Tweaks (Loadout & Map without returning to Lobby) */}
          <TelemetryWell contentClassName="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5">
            {mySeat && (
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono uppercase text-[var(--spa-text-muted)]">
                  Next Round Loadout:
                </span>
                <ToggleGroup
                  multiple={false}
                  spacing={1}
                  value={[String(selectedLoadoutSlot)]}
                  onValueChange={(nextValues) => {
                    if (nextValues.length === 0) return;
                    const slot = Number(nextValues[0]);
                    if (Number.isInteger(slot) && slot >= 1 && slot <= 5) {
                      onSelectLoadoutSlot(slot);
                    }
                  }}
                  aria-label="Next Round Loadout Slot"
                  className="gap-1"
                >
                  {[1, 2, 3, 4, 5].map((slot) => {
                    const saved = loadouts.find((l) => l.slotIndex === slot);
                    const hasUnits = Boolean(
                      saved?.squads?.some((sq) => sq.units.length > 0)
                    );
                    return (
                      <Tooltip key={slot}>
                        <TooltipTrigger
                          render={
                            <ToggleGroupItem
                              value={String(slot)}
                              disabled={!hasUnits}
                              variant="outline"
                              size="xs"
                              className="font-mono text-[10px] font-bold px-2 h-6 spa-chamfer-sm bg-[rgba(8,12,22,0.9)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:border-[var(--spa-cyan)] data-pressed:text-[var(--spa-cyan)] disabled:opacity-40 disabled:cursor-not-allowed spa-snap cursor-pointer"
                            />
                          }
                        >
                          0{slot}
                          {hasUnits ? '●' : ''}
                        </TooltipTrigger>
                        <TooltipContent side="top" className="font-mono text-[10px]">
                          {hasUnits && saved
                            ? saved.name
                            : `Slot 0${slot} (Not configured in Barracks)`}
                        </TooltipContent>
                      </Tooltip>
                    );
                  })}
                </ToggleGroup>
                {mySeat.loadoutName && (
                  <span className="text-[10px] font-mono text-[var(--spa-emerald)] uppercase">
                    ✓ {mySeat.loadoutName}
                  </span>
                )}
              </div>
            )}

            <div className="flex items-center gap-2 ml-auto">
              <span className="text-[10px] font-mono text-[var(--spa-text-secondary)]">
                Map:{' '}
                <strong className="text-[var(--spa-cyan)]">
                  {selectedMap ? selectedMap.name : `Sector #${hud.mapId || 'Default'}`}
                </strong>
              </span>
              {isHost && (
                <ChamferButton
                  type="button"
                  variant="telemetry"
                  size="xs"
                  onClick={onOpenMapPicker}
                >
                  <MapIcon className="size-3 text-[var(--spa-cyan)]" />
                  <span>Swap Map</span>
                </ChamferButton>
              )}
            </div>
          </TelemetryWell>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            {!isHost ? (
              <div className="text-xs font-mono text-[var(--spa-cyan)] flex items-center gap-2">
                <span className="size-2 bg-[var(--spa-cyan)]" />
                <span>
                  Waiting for Host to start Round {Math.max(1, hud.roundNumber) + 1} or return
                  to lobby...
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2.5">
                {hud.allowInstantRematch && (
                  <ChamferButton
                    type="button"
                    variant="primary"
                    size="md"
                    onClick={() => {
                      spAudio.unlock();
                      onRematch();
                    }}
                  >
                    <RotateCcw className="size-3.5" />
                    <span>Rematch · Round {Math.max(1, hud.roundNumber) + 1}</span>
                  </ChamferButton>
                )}

                <ChamferButton
                  type="button"
                  variant="telemetry"
                  size="md"
                  onClick={onReturnToLobby}
                >
                  Return to Lobby
                </ChamferButton>
              </div>
            )}

            <ChamferButton
              type="button"
              variant="ghost"
              size="md"
              onClick={onExitToMenu}
              className="ml-auto bg-[var(--spa-border-dim)]"
            >
              {isHost && matchMode === 'pvp' ? 'Close Room & Exit' : 'Main Menu'}
            </ChamferButton>
          </div>
        </TacticalFrame>
      </div>
    </TooltipProvider>
  );
};
