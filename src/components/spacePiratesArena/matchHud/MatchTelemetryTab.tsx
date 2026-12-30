// src/components/spacePiratesArena/matchHud/MatchTelemetryTab.tsx
import React from 'react';
import { getSeatPaletteColors, useSettingsStore } from '../../../config/settingsStore';
import type { MatchTelemetryEntry } from '../../../hooks/useMatchTelemetryStream';
import type {
  SPAConnectionStatus,
  SPAHudState,
} from '../../../hooks/useSpacePiratesArenaSocket';
import {
  MatchPhase,
  type SPASeatSnapshot,
  type SPAServerStateSnapshot,
  SeatKind,
  SkirmishMode,
} from '../../../parsers/spacePiratesArenaCodec';
import type { SPAConfigSnapshot, SPAPlayerLoadout } from '../../../services/spaService';
import { TacticalFrame, TelemetryWell } from '@/components/ui/tactical';
import { ArenaCommandCard } from '../ArenaCommandCard';
import { TELEMETRY_TONE_BG, formatEliminationLabel } from './matchHudTypes';

export interface MatchTelemetryTabProps {
  status: SPAConnectionStatus;
  hud: SPAHudState;
  resolvedMySeat: SPASeatSnapshot | null;
  latestStateRef?: React.MutableRefObject<SPAServerStateSnapshot | null>;
  config: SPAConfigSnapshot | null;
  activeLoadout: SPAPlayerLoadout | null;
  onDeploySquad: (compId: number) => void;
  activeBattalion: 1 | 2;
  selectedSquadSlot: number;
  onToggleBattalion?: () => void;
  recentDeploySlot: number | null;
  telemetryEvents: readonly MatchTelemetryEntry[];
  deployCooldownEndMs: number;
  deployCooldownDurationMs: number;
}

export const MatchTelemetryTab: React.FC<MatchTelemetryTabProps> = ({
  status,
  hud,
  resolvedMySeat,
  latestStateRef,
  config,
  activeLoadout,
  onDeploySquad,
  activeBattalion,
  selectedSquadSlot,
  onToggleBattalion,
  recentDeploySlot,
  telemetryEvents,
  deployCooldownEndMs,
  deployCooldownDurationMs,
}) => {
  const seatColorPalette = useSettingsStore((s) => s.seatColorPalette);
  const seatColors = getSeatPaletteColors(seatColorPalette);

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
  const myShowFlagshipVitals = Boolean(modeSpawnsFlagship || resolvedMySeat?.flagshipAlive);
  const myHarvesterStalled = Boolean(
    resolvedMySeat &&
      !resolvedMySeat.eliminated &&
      hud.phase === MatchPhase.Active &&
      resolvedMySeat.activeHarvesterCount === 0
  );

  const dualUsesCapital = activeGameMode ? activeGameMode.rules.baseHealthIsResource : true;
  const myBaseVaultPct = (() => {
    if (!resolvedMySeat || !isDualAssetMode) return 0;
    const liveBaseUnit = latestStateRef?.current?.units?.find(
      (u) =>
        u.isBase &&
        u.unitType !== 'flagship' &&
        u.seatIndex === resolvedMySeat.seatIndex
    );
    if (!resolvedMySeat.baseAlive) return 0;
    if (dualUsesCapital && resolvedMySeat.resourceMax > 0) {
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

  const renderSeatCard = (seat: SPASeatSnapshot) => {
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
      <TelemetryWell
        key={idx}
        compact
        tone={seat.eliminated ? 'danger' : nearCapitalGoal ? 'amber' : 'default'}
        pipColor={seat.eliminated ? '#ff3b5c' : color}
        className={seat.eliminated ? 'opacity-75' : undefined}
        contentClassName="pl-3 pr-2 py-2 min-w-0"
      >
        <div className="flex items-center justify-between gap-2 leading-none">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="px-1 py-0.5 font-mono text-[9px] font-extrabold text-[#06070a] leading-none shrink-0 spa-tabular"
              style={{ backgroundColor: seat.eliminated ? '#ff3b5c' : color }}
            >
              S{idx + 1}
            </span>
            <span className="font-mono text-[10px] font-bold uppercase truncate text-[#f4f5f0]">
              {seat.username || `CMD ${idx + 1}`}
            </span>
            {seat.seriesWins > 0 && (
              <span className="px-1 py-0.5 bg-[#12141c] border border-[#ffb000]/75 text-[#ffb000] font-mono text-[8px] font-bold leading-none spa-tabular shrink-0">
                ★{seat.seriesWins}
              </span>
            )}
          </div>
          {seat.resourceMax > 0 && !seat.eliminated && (
            <span
              className={`font-mono text-[11px] font-extrabold spa-tabular shrink-0 ${
                nearCapitalGoal
                  ? 'px-1 py-0.5 bg-[#ffb000] text-[#06070a]'
                  : 'text-[#ffb000]'
              }`}
            >
              ${seat.resourceCurrent.toLocaleString()}
            </span>
          )}
        </div>

        {seat.eliminated ? (
          <div className="mt-1.5 py-1 text-center bg-[#06070a] spa-hazard-hatch-danger border border-[#ff3b5c]/80 text-[#ff3b5c] font-mono text-[8px] font-extrabold uppercase tracking-wider truncate">
            [{formatEliminationLabel(seat.eliminationReason)}]
          </div>
        ) : (
          <>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              <div>
                <div className="flex items-center justify-between font-mono text-[8px] leading-none mb-0.5 spa-tabular">
                  <span className="text-[#00e5ff] font-bold">SHD</span>
                  <span className="text-[#f4f5f0]">{shPct}%</span>
                </div>
                <div className="spa-meter-track h-2 border">
                  <div className="h-full bg-[#00e5ff]" style={{ width: `${shPct}%` }} />
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between font-mono text-[8px] leading-none mb-0.5 spa-tabular">
                  <span className="text-[#22f59e] font-bold">HULL</span>
                  <span className="text-[#f4f5f0]">{hpPct}%</span>
                </div>
                <div className="spa-meter-track h-2 border">
                  <div className="h-full bg-[#22f59e]" style={{ width: `${hpPct}%` }} />
                </div>
              </div>
            </div>

            <div className="mt-1.5 flex items-center justify-between pt-1 border-t border-[#2b3040]/70 font-mono text-[8px] text-[#9aa3b5] spa-tabular">
              <span>
                SHIPS <strong className="text-[#f4f5f0]">{seat.activeUnitCount}</strong>/
                {maxActiveUnitsPerSeat}
              </span>
              <span>
                HARV <strong className="text-[#ffb000]">{seat.activeHarvesterCount}</strong>
              </span>
              <span>
                KILLS <strong className="text-[#00e5ff]">{seat.kills}</strong>
              </span>
            </div>
          </>
        )}
      </TelemetryWell>
    );
  };

  const listedSeats = resolvedMySeat ? opponentSeats : activeSeats;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-3 flex flex-col gap-2.5">
      {/* Capital Victory Race Track */}
      {hasBankEconomy && capitalRaceGoal > 0 && (
        <TelemetryWell
          compact
          tone="amber"
          label="Capital Victory Race"
          unit={`GOAL $${capitalRaceGoal.toLocaleString()}`}
          contentClassName="px-2.5 py-2"
        >
          <div className="relative spa-meter-track h-2.5 mt-1 border overflow-hidden">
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
        </TelemetryWell>
      )}

      {/* Your Seat Telemetry Core */}
      {resolvedMySeat && (
        <TelemetryWell
          tone={resolvedMySeat.eliminated ? 'danger' : 'cyan'}
          pipColor={resolvedMySeat.eliminated ? '#ff3b5c' : mySeatColor}
          className="shrink-0"
          contentClassName="pl-3.5 pr-2.5 py-2.5 flex flex-col gap-2"
        >
          <div className="flex items-center justify-between gap-2 leading-none">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="px-1.5 py-0.5 font-mono text-[9px] font-extrabold text-[#06070a] leading-none shrink-0 spa-tabular"
                style={{
                  backgroundColor: resolvedMySeat.eliminated ? '#ff3b5c' : mySeatColor,
                }}
              >
                S{resolvedMySeat.seatIndex + 1}
              </span>
              <span className="font-mono text-[11px] font-bold uppercase tracking-wide truncate text-[#f4f5f0]">
                {resolvedMySeat.username || `COMMANDER ${resolvedMySeat.seatIndex + 1}`}
              </span>
              {resolvedMySeat.seriesWins > 0 && (
                <span className="px-1 py-0.5 bg-[#12141c] border border-[#ffb000]/80 text-[#ffb000] font-mono text-[8px] font-bold leading-none spa-tabular shrink-0">
                  ★{resolvedMySeat.seriesWins}
                </span>
              )}
            </div>

            {!resolvedMySeat.eliminated && resolvedMySeat.resourceMax > 0 && (
              <div className="flex items-baseline gap-1 shrink-0 spa-tabular">
                <span className="font-mono text-[15px] font-extrabold text-[#ffb000]">
                  ${resolvedMySeat.resourceCurrent.toLocaleString()}
                </span>
                {resolvedMySeat.inTransitCargo > 0 && (
                  <span className="px-1 py-0.5 bg-[#06070a] border border-[#22f59e]/80 text-[#22f59e] font-mono text-[8px] font-bold">
                    +${resolvedMySeat.inTransitCargo.toLocaleString()}
                  </span>
                )}
              </div>
            )}
          </div>

          {resolvedMySeat.eliminated ? (
            <div className="py-1.5 text-center bg-[#06070a] spa-hazard-hatch-danger border border-[#ff3b5c] text-[#ff3b5c] font-mono text-[9px] font-extrabold uppercase tracking-wider">
              [{formatEliminationLabel(resolvedMySeat.eliminationReason)}]
            </div>
          ) : (
            <>
              <div className={`grid gap-1.5 ${isDualAssetMode ? 'grid-cols-3' : 'grid-cols-2'}`}>
                <div>
                  <div className="flex items-center justify-between font-mono text-[8px] leading-none mb-0.5 spa-tabular">
                    <span className="text-[#00e5ff] font-bold">SHIELD</span>
                    <span className="text-[#f4f5f0] font-bold">{myBaseShPct}%</span>
                  </div>
                  <div className="spa-meter-track h-2 border">
                    <div className="h-full bg-[#00e5ff]" style={{ width: `${myBaseShPct}%` }} />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between font-mono text-[8px] leading-none mb-0.5 spa-tabular">
                    <span className="text-[#22f59e] font-bold">
                      {myShowFlagshipVitals ? 'FLAGSHIP' : 'HULL'}
                    </span>
                    <span className="text-[#f4f5f0] font-bold">{myBaseHpPct}%</span>
                  </div>
                  <div className="spa-meter-track h-2 border">
                    <div className="h-full bg-[#22f59e]" style={{ width: `${myBaseHpPct}%` }} />
                  </div>
                </div>

                {isDualAssetMode && (
                  <div>
                    <div className="flex items-center justify-between font-mono text-[8px] leading-none mb-0.5 spa-tabular">
                      <span className="text-[#ffb000] font-bold">
                        {dualUsesCapital ? 'VAULT' : 'BASE'}
                      </span>
                      <span className="text-[#f4f5f0] font-bold">{myBaseVaultPct}%</span>
                    </div>
                    <div className="spa-meter-track h-2 border">
                      <div
                        className="h-full bg-[#ffb000]"
                        style={{ width: `${myBaseVaultPct}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-4 gap-1.5 pt-1.5 border-t border-[#2b3040]/80 font-mono text-[9px] spa-tabular">
                <TelemetryWell compact label="Ships" contentClassName="px-1.5 py-1">
                  <div className="font-bold text-[#f4f5f0]">
                    {resolvedMySeat.activeUnitCount}/{maxActiveUnitsPerSeat}
                  </div>
                </TelemetryWell>
                <TelemetryWell compact label="Harv" contentClassName="px-1.5 py-1">
                  {myHarvesterStalled ? (
                    <div className="font-extrabold text-[#ffb000]">0 STALL</div>
                  ) : (
                    <div className="font-bold text-[#ffb000]">
                      {resolvedMySeat.activeHarvesterCount}
                    </div>
                  )}
                </TelemetryWell>
                <TelemetryWell compact label="Kills" contentClassName="px-1.5 py-1">
                  <div className="font-bold text-[#00e5ff]">{resolvedMySeat.kills}</div>
                </TelemetryWell>
                <TelemetryWell compact label="Haul" contentClassName="px-1.5 py-1">
                  <div className="font-bold text-[#22f59e] truncate">
                    ${resolvedMySeat.totalHarvested.toLocaleString()}
                  </div>
                </TelemetryWell>
              </div>
            </>
          )}
        </TelemetryWell>
      )}

      {/* 4x2 Battalion Command Deck */}
      {resolvedMySeat && (
        <TacticalFrame
          variant="well"
          chamfer="sm"
          className="shrink-0"
          contentClassName="p-1.5"
        >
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
        </TacticalFrame>
      )}

      {/* Opponents / All Seats Grid */}
      {listedSeats.length > 0 && (
        <div className="shrink-0 flex flex-col gap-1">
          <div className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-[#9aa3b5]">
            {resolvedMySeat ? 'Opposing Commanders' : 'Active Fleet Commanders'}
          </div>
          <div className={`grid gap-1.5 ${listedSeats.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
            {listedSeats.map((seat) => renderSeatCard(seat))}
          </div>
        </div>
      )}

      {/* Live Telemetry Event Stream */}
      <TacticalFrame
        variant="well"
        chamfer="sm"
        accent="cyan"
        headerLeft={<span>Live Telemetry Stream</span>}
        headerRight={
          <span className="text-[var(--spa-cyan)]">{resolvedMySeat ? 'FACTION' : 'ALL'}</span>
        }
        className="flex-1 min-h-[120px]"
        contentClassName="overflow-y-auto p-2 flex flex-col gap-0.5"
      >
        {telemetryEvents.length === 0 ? (
          <div className="text-center py-4 font-mono text-[9px] uppercase tracking-wider text-[#5c6475]">
            Awaiting tactical combat telemetry...
          </div>
        ) : (
          telemetryEvents.map((entry) => (
            <div key={entry.id} className="flex items-center gap-1 min-w-0 leading-tight">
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
              <span className="font-mono text-[9px] text-[#f4f5f0] uppercase truncate flex-1 min-w-0">
                {entry.message}
              </span>
              {entry.repeatCount > 1 && (
                <span className="px-1 py-0 bg-[#12141c] border border-[#2b3040] font-mono text-[8px] font-bold text-[#ffb000] leading-none shrink-0 spa-tabular">
                  ×{entry.repeatCount}
                </span>
              )}
            </div>
          ))
        )}
      </TacticalFrame>
    </div>
  );
};
