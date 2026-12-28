// src/components/spacePiratesArena/ArenaBottomBar.tsx
import React from 'react';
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
  type MatchHudSide,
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
import { ArenaCommandCard } from './ArenaCommandCard';

export interface ArenaBottomBarProps {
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
  /** Optional legacy prop retained for non-breaking caller compatibility (Field Manual removed from active match HUD) */
  onOpenRules?: () => void;
  onOpenMenu: () => void;
  canAccessDiagnostics?: boolean;
  /** Broadcast sidebar dock edge ('right' | 'left'); falls back to persisted settingsStore.matchHudSide */
  dockSide?: MatchHudSide;
  /** Per-player/observer FIFO telemetry stream entries */
  telemetryEvents?: readonly MatchTelemetryEntry[];
  /** Active deploy cooldown end timestamp (performance.now() ms) */
  deployCooldownEndMs?: number;
  /** Active deploy cooldown duration (ms) */
  deployCooldownDurationMs?: number;
}

export type ArenaMatchSidebarProps = ArenaBottomBarProps;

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

export const ArenaMatchSidebar: React.FC<ArenaMatchSidebarProps> = React.memo(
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
    dockSide,
    telemetryEvents = [],
    deployCooldownEndMs = 0,
    deployCooldownDurationMs = 0,
  }) => {
    const audioMuted = useSettingsStore((s) => s.audioMuted);
    const matchDialogueEnabled = useSettingsStore((s) => s.matchDialogueEnabled);
    const seatColorPalette = useSettingsStore((s) => s.seatColorPalette);
    const storedHudSide = useSettingsStore((s) => s.matchHudSide);
    const seatColors = getSeatPaletteColors(seatColorPalette);
    const setSetting = useSettingsStore((s) => s.setSetting);
    const diagnosticsOpen = useDiagnosticsModalStore((s) => s.open);
    const toggleDiagnostics = useDiagnosticsModalStore((s) => s.toggleModal);

    const effectiveDockSide: MatchHudSide = dockSide ?? storedHudSide ?? 'right';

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
            Math.min(100, Math.round((resolvedMySeat.baseShield / resolvedMySeat.baseShieldMax) * 100))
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

    return (
      <aside
        aria-label="Match Broadcast Sidebar"
        className={`w-[284px] xl:w-[308px] shrink-0 h-full bg-[#0c0e14] text-[#f4f5f0] flex flex-col select-none z-30 ${
          effectiveDockSide === 'left'
            ? 'border-r-2 border-[#2b3040]'
            : 'border-l-2 border-[#2b3040]'
        }`}
      >
        {/* ZONE 1 — Broadcast Clock & Utility Header */}
        <div className="shrink-0 p-2.5 border-b-2 border-[#2b3040] bg-[#12141c]">
          {/* Row 1: Link Square + Bold 22px Clock + Mode / Mission Badge */}
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span
                title={`Link Status: ${status.toUpperCase()}`}
                className={`inline-block size-2.5 shrink-0 border border-[#06070a] ${
                  status === 'connected' ? 'bg-[#22f59e]' : 'bg-[#ffb000]'
                }`}
              />
              <div
                className={`inline-flex items-center gap-1.5 font-mono font-extrabold text-[22px] leading-none spa-tabular ${
                  timerUrgent
                    ? 'text-[#ff3b5c]'
                    : hasTimeLimit
                    ? 'text-[#ffb000]'
                    : 'text-[#00e5ff]'
                }`}
              >
                {hasTimeLimit && <Clock className="size-4 shrink-0" />}
                <span>{timerStr}</span>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0 min-w-0">
              {missionLabel ? (
                <span className="px-1.5 py-0.5 bg-[#08090e] border-2 border-[#22f59e] text-[#22f59e] font-mono text-[9px] font-bold uppercase tracking-wider max-w-[136px] truncate">
                  {missionLabel}
                </span>
              ) : (
                <span
                  className={
                    hud.skirmishMode === SkirmishMode.FlagshipBattle
                      ? 'px-1.5 py-0.5 bg-[#08090e] border-2 border-[#ffb000] text-[#ffb000] font-mono text-[9px] font-bold uppercase tracking-wider'
                      : 'px-1.5 py-0.5 bg-[#08090e] border-2 border-[#00e5ff] text-[#00e5ff] font-mono text-[9px] font-bold uppercase tracking-wider'
                  }
                >
                  {hud.skirmishMode === SkirmishMode.FlagshipBattle ? 'FLAGSHIP' : 'BASE DEF'}
                </span>
              )}
              {!resolvedMySeat && (
                <span className="px-1.5 py-0.5 bg-[#ff2e7a] text-[#06070a] font-mono text-[9px] font-extrabold uppercase">
                  OBS
                </span>
              )}
            </div>
          </div>

          {/* Row 2: Toonami Utility Buttons (No Field Manual) */}
          <div className="mt-2 flex items-center gap-1.5">
            <button
              type="button"
              aria-label={
                matchDialogueEnabled
                  ? 'Disable Mid-Battle Dialogue & Comms Voice'
                  : 'Enable Mid-Battle Dialogue & Comms Voice'
              }
              title={matchDialogueEnabled ? 'Comms Voice: ON' : 'Comms Voice: OFF'}
              onClick={(e) => {
                e.currentTarget.blur();
                setSetting('matchDialogueEnabled', !matchDialogueEnabled);
              }}
              className={`h-7 px-1.5 rounded-none spa-btn-deck inline-flex items-center justify-center gap-1 font-mono text-[9px] font-bold uppercase cursor-pointer ${
                matchDialogueEnabled
                  ? 'bg-[#08090e] border-[#22f59e] text-[#22f59e]'
                  : 'bg-[#08090e] border-[#2b3040] text-[#5c6475] hover:border-[#f4f5f0] hover:text-[#f4f5f0]'
              }`}
            >
              {matchDialogueEnabled ? (
                <MessageSquare className="size-3 shrink-0" />
              ) : (
                <MessageSquareOff className="size-3 shrink-0" />
              )}
              <span>[VOICE]</span>
            </button>

            <button
              type="button"
              aria-label={audioMuted ? 'Unmute Audio' : 'Mute Audio'}
              title={audioMuted ? 'Audio: MUTED' : 'Audio: ON'}
              onClick={(e) => {
                e.currentTarget.blur();
                setSetting('audioMuted', !audioMuted);
              }}
              className={`h-7 px-1.5 rounded-none spa-btn-deck inline-flex items-center justify-center gap-1 font-mono text-[9px] font-bold uppercase cursor-pointer ${
                audioMuted
                  ? 'bg-[#08090e] border-[#ff3b5c] text-[#ff3b5c]'
                  : 'bg-[#08090e] border-[#2b3040] text-[#9aa3b5] hover:border-[#f4f5f0] hover:text-[#f4f5f0]'
              }`}
            >
              {audioMuted ? (
                <VolumeX className="size-3 shrink-0" />
              ) : (
                <Volume2 className="size-3 shrink-0" />
              )}
              <span>[AUDIO]</span>
            </button>

            {canAccessDiagnostics && (
              <button
                type="button"
                aria-label="Toggle Live Diagnostic Telemetry"
                title={diagnosticsOpen ? 'Hide Diagnostics' : 'Live Diagnostics'}
                onClick={(e) => {
                  e.currentTarget.blur();
                  toggleDiagnostics();
                }}
                className={`h-7 px-1.5 rounded-none spa-btn-deck inline-flex items-center justify-center gap-1 font-mono text-[9px] font-bold uppercase cursor-pointer ${
                  diagnosticsOpen
                    ? 'bg-[#08090e] border-[#00e5ff] text-[#00e5ff]'
                    : 'bg-[#08090e] border-[#2b3040] text-[#9aa3b5] hover:border-[#00e5ff] hover:text-[#00e5ff]'
                }`}
              >
                <Activity className="size-3 shrink-0" />
                <span>[DIAG]</span>
              </button>
            )}

            {hud.phase !== MatchPhase.Finished && (
              <button
                type="button"
                aria-label="Open Tactical Command Menu (Esc)"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenMenu();
                }}
                className="h-7 px-2 ml-auto rounded-none spa-btn-deck bg-[#08090e] border-[#f4f5f0] text-[#f4f5f0] hover:border-[#00e5ff] hover:text-[#00e5ff] inline-flex items-center justify-center gap-1 font-mono text-[9px] font-extrabold uppercase cursor-pointer"
              >
                <Menu className="size-3 shrink-0" />
                <span>[ESC MENU]</span>
              </button>
            )}
          </div>
        </div>

        {/* ZONE 2 — Conditional Capital Victory Race Track */}
        {hasBankEconomy && capitalRaceGoal > 0 && (
          <div className="shrink-0 px-2.5 py-1.5 border-b-2 border-[#2b3040] bg-[#06070a]">
            <div className="flex items-center justify-between text-[9px] font-mono leading-none">
              <span className="font-bold uppercase tracking-wider text-[#9aa3b5]">
                [CAPITAL RACE]
              </span>
              <span className="font-bold text-[#ffb000] spa-tabular">
                ${capitalRaceGoal.toLocaleString()}
              </span>
            </div>
            <div
              className="relative h-2 mt-1.5 bg-[#08090e] border border-[#2b3040] overflow-hidden"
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
          </div>
        )}

        {/* ZONE 3 — Your Seat Telemetry Core */}
        {resolvedMySeat && (
          <div className="shrink-0 relative bg-[#08090e] border-b-2 border-[#2b3040] pl-3.5 pr-2.5 py-2">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-[3px]"
              style={{
                backgroundColor: resolvedMySeat.eliminated ? '#ff3b5c' : mySeatColor,
              }}
            />

            {/* Header: [S{n}] + Username + [YOU] + Series Wins */}
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className="px-1 py-0.5 font-mono text-[9px] font-extrabold text-[#06070a] leading-none shrink-0 spa-tabular"
                  style={{
                    backgroundColor: resolvedMySeat.eliminated ? '#ff3b5c' : mySeatColor,
                  }}
                >
                  [S{resolvedMySeat.seatIndex + 1}]
                </span>
                <span className="font-mono text-[11px] font-bold uppercase tracking-wide truncate text-[#f4f5f0] leading-none">
                  {resolvedMySeat.username || `COMMANDER ${resolvedMySeat.seatIndex + 1}`}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {resolvedMySeat.seriesWins > 0 && (
                  <span className="px-1 py-0.5 bg-[#12141c] border border-[#ffb000] text-[#ffb000] font-mono text-[9px] font-bold leading-none spa-tabular">
                    ★{resolvedMySeat.seriesWins}
                  </span>
                )}
                <span
                  className="px-1 py-0.5 font-mono text-[9px] font-extrabold text-[#06070a] leading-none"
                  style={{ backgroundColor: mySeatColor }}
                >
                  [YOU]
                </span>
              </div>
            </div>

            {resolvedMySeat.eliminated ? (
              <div className="mt-2 py-1.5 text-center bg-[#06070a] spa-hazard-hatch-danger border-2 border-[#ff3b5c] text-[#ff3b5c] font-mono text-[10px] font-extrabold uppercase tracking-wider">
                [{formatEliminationLabel(resolvedMySeat.eliminationReason)}]
              </div>
            ) : (
              <div className="mt-1.5 flex flex-col gap-1.5">
                {/* Conditional Bank Balance */}
                {resolvedMySeat.resourceMax > 0 && (
                  <div className="flex items-baseline justify-between gap-2 leading-none">
                    <div className="flex items-baseline gap-1 min-w-0 spa-tabular">
                      <span className="font-mono text-[16px] font-extrabold text-[#ffb000]">
                        ${resolvedMySeat.resourceCurrent.toLocaleString()}
                      </span>
                      <span className="font-mono text-[10px] text-[#9aa3b5]">
                        / ${resolvedMySeat.resourceMax.toLocaleString()}
                      </span>
                    </div>
                    {resolvedMySeat.inTransitCargo > 0 && (
                      <span className="px-1 py-0.5 bg-[#06070a] border border-[#22f59e] text-[#22f59e] font-mono text-[9px] font-bold spa-tabular shrink-0">
                        +${resolvedMySeat.inTransitCargo.toLocaleString()}
                      </span>
                    )}
                  </div>
                )}

                {/* Shield Health & Hull Health (8px Segmented Toonami Bars; dual Base + Flagship in Base Defense) */}
                <div className="flex flex-col gap-1">
                  <div>
                    <div className="flex items-center justify-between font-mono text-[10px] leading-none mb-0.5 spa-tabular">
                      <span className="text-[#00e5ff] font-bold">
                        {isDualAssetMode ? 'FLAGSHIP SHIELD' : 'SHIELD'}
                      </span>
                      <span className="text-[#f4f5f0] font-bold">{myBaseShPct}%</span>
                    </div>
                    <div
                      className="h-2 bg-[#06070a] border border-[#2b3040] overflow-hidden"
                      style={{ backgroundImage: SEGMENTED_METER_BG }}
                    >
                      <div
                        className="h-full bg-[#00e5ff]"
                        style={{ width: `${myBaseShPct}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between font-mono text-[10px] leading-none mb-0.5 spa-tabular">
                      <span className="text-[#22f59e] font-bold">
                        {myShowFlagshipVitals ? 'FLAGSHIP HULL' : 'BASE HULL'}
                      </span>
                      <span className="text-[#f4f5f0] font-bold">{myBaseHpPct}%</span>
                    </div>
                    <div
                      className="h-2 bg-[#06070a] border border-[#2b3040] overflow-hidden"
                      style={{ backgroundImage: SEGMENTED_METER_BG }}
                    >
                      <div
                        className="h-full bg-[#22f59e]"
                        style={{ width: `${myBaseHpPct}%` }}
                      />
                    </div>
                  </div>

                  {isDualAssetMode && (() => {
                    const liveBaseUnit = latestStateRef?.current?.units?.find(
                      (u) =>
                        u.isBase &&
                        u.unitType !== 'flagship' &&
                        u.seatIndex === resolvedMySeat.seatIndex
                    );
                    const usesCapital = activeGameMode ? activeGameMode.rules.baseHealthIsResource : true;
                    const basePct = !resolvedMySeat.baseAlive
                      ? 0
                      : usesCapital && resolvedMySeat.resourceMax > 0
                      ? Math.max(
                          0,
                          Math.min(
                            100,
                            Math.round(
                              (resolvedMySeat.resourceCurrent / resolvedMySeat.resourceMax) * 100
                            )
                          )
                        )
                      : liveBaseUnit && liveBaseUnit.hullBase > 0
                      ? Math.max(
                          0,
                          Math.min(
                            100,
                            Math.round((liveBaseUnit.unifiedHull / liveBaseUnit.hullBase) * 100)
                          )
                        )
                      : resolvedMySeat.baseAlive
                      ? 100
                      : 0;
                    return (
                      <div>
                        <div className="flex items-center justify-between font-mono text-[10px] leading-none mb-0.5 spa-tabular">
                          <span className="text-[#ffb000] font-bold">
                            {usesCapital ? 'BASE VAULT' : 'BASE HULL'}
                          </span>
                          <span className="text-[#f4f5f0] font-bold">{basePct}%</span>
                        </div>
                        <div
                          className="h-1.5 bg-[#06070a] border border-[#2b3040] overflow-hidden"
                          style={{ backgroundImage: SEGMENTED_METER_BG }}
                        >
                          <div
                            className="h-full bg-[#ffb000]"
                            style={{ width: `${basePct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Fleet Telemetry Row */}
                <div className="flex items-center justify-between pt-1 border-t border-[#2b3040] font-mono text-[10px] spa-tabular leading-none text-[#9aa3b5]">
                  <span>
                    SHIPS{' '}
                    <strong className="text-[#f4f5f0]">{resolvedMySeat.activeUnitCount}</strong>/
                    {maxActiveUnitsPerSeat}
                  </span>
                  {myHarvesterStalled ? (
                    <span className="px-1 py-0.5 bg-[#ffb000] text-[#06070a] font-extrabold text-[9px] leading-none">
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
                    KILLS <strong className="text-[#00e5ff]">{resolvedMySeat.kills}</strong>
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ZONE 4 — Battalion Command Deck */}
        {resolvedMySeat && (
          <div className="shrink-0 p-2 border-b-2 border-[#2b3040] bg-[#0c0e14]">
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
        )}

        {/* ZONE 5 — Stacked Opponent Seat HUD */}
        {opponentSeats.length > 0 && (
          <div className="shrink-0 p-2 border-b-2 border-[#2b3040] bg-[#0c0e14] flex flex-col gap-1.5">
            {opponentSeats.map((seat) => {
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
                  className={`relative bg-[#08090e] border-2 pl-2.5 pr-2 py-1.5 ${
                    seat.eliminated
                      ? 'border-[#ff3b5c]/70 opacity-75'
                      : nearCapitalGoal
                      ? 'border-[#ffb000]'
                      : 'border-[#2b3040]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-0 w-[3px]"
                    style={{ backgroundColor: seat.eliminated ? '#ff3b5c' : color }}
                  />

                  {/* Top Row: [S{n}] + Commander Name + Conditional Bank Balance */}
                  <div className="flex items-center justify-between gap-1.5 leading-none">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="px-1 py-0.5 font-mono text-[9px] font-extrabold text-[#06070a] leading-none shrink-0 spa-tabular"
                        style={{ backgroundColor: seat.eliminated ? '#ff3b5c' : color }}
                      >
                        [S{idx + 1}]
                      </span>
                      <span className="font-mono text-[10px] font-bold uppercase truncate text-[#f4f5f0]">
                        {seat.username || `COMMANDER ${idx + 1}`}
                      </span>
                    </div>

                    {seat.resourceMax > 0 && !seat.eliminated && (
                      <span
                        className={`font-mono text-[10px] font-extrabold spa-tabular shrink-0 ${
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
                    <div className="mt-1 py-0.5 text-center bg-[#06070a] border border-[#ff3b5c] text-[#ff3b5c] font-mono text-[9px] font-extrabold uppercase tracking-wider">
                      [{formatEliminationLabel(seat.eliminationReason)}]
                    </div>
                  ) : (
                    <div className="mt-1 grid grid-cols-2 gap-1.5">
                      <div>
                        <div className="flex items-center justify-between font-mono text-[9px] leading-none mb-0.5 spa-tabular">
                          <span className="text-[#00e5ff] font-bold">SHD</span>
                          <span className="text-[#f4f5f0]">{shPct}%</span>
                        </div>
                        <div
                          className="h-1.5 bg-[#06070a] border border-[#2b3040] overflow-hidden"
                          style={{ backgroundImage: SEGMENTED_METER_BG }}
                        >
                          <div
                            className="h-full bg-[#00e5ff]"
                            style={{ width: `${shPct}%` }}
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between font-mono text-[9px] leading-none mb-0.5 spa-tabular">
                          <span className="text-[#22f59e] font-bold">HULL</span>
                          <span className="text-[#f4f5f0]">{hpPct}%</span>
                        </div>
                        <div
                          className="h-1.5 bg-[#06070a] border border-[#2b3040] overflow-hidden"
                          style={{ backgroundImage: SEGMENTED_METER_BG }}
                        >
                          <div
                            className="h-full bg-[#22f59e]"
                            style={{ width: `${hpPct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* ZONE 6 — Docked Faction Telemetry Stream (Strict Top-Down FIFO, No Scrollbars) */}
        <div className="flex-1 min-h-0 flex flex-col bg-[#06070a]">
          <div className="h-6 px-2.5 border-b border-[#2b3040] bg-[#0c0e14] flex items-center justify-between shrink-0 font-mono text-[9px] uppercase tracking-wider">
            <span className="font-bold text-[#9aa3b5]">[TELEMETRY STREAM]</span>
            <span className="font-bold text-[#00e5ff]">
              {resolvedMySeat ? '[FACTION]' : '[ALL SEATS]'}
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-hidden px-2 py-1.5 flex flex-col gap-1">
            {telemetryEvents.length === 0 ? (
              <div className="font-mono text-[9px] uppercase tracking-wider text-[#5c6475] py-1">
                [LINK ACTIVE · AWAITING EVENTS]
              </div>
            ) : (
              telemetryEvents.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center gap-1.5 min-w-0 leading-tight"
                >
                  <span className="font-mono text-[10px] spa-tabular text-[#5c6475] shrink-0">
                    {entry.timestamp}
                  </span>

                  {entry.seatIndex !== null && (
                    <span
                      className="px-1 py-0.5 font-mono text-[9px] font-extrabold text-[#06070a] leading-none shrink-0 spa-tabular"
                      style={{
                        backgroundColor: seatColors[entry.seatIndex] ?? '#00e5ff',
                      }}
                    >
                      [S{entry.seatIndex + 1}]
                    </span>
                  )}

                  <span
                    className="px-1 py-0.5 font-mono text-[9px] font-extrabold text-[#06070a] leading-none shrink-0"
                    style={{ backgroundColor: TELEMETRY_TONE_BG[entry.tone] }}
                  >
                    [{entry.tag}]
                  </span>

                  <span className="font-mono text-[10px] text-[#f4f5f0] uppercase truncate flex-1 min-w-0">
                    {entry.message}
                  </span>

                  {entry.repeatCount > 1 && (
                    <span className="px-1 py-0.5 bg-[#12141c] border border-[#2b3040] font-mono text-[9px] font-bold text-[#ffb000] leading-none shrink-0 spa-tabular">
                      ×{entry.repeatCount}
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </aside>
    );
  }
);

export const ArenaBottomBar = ArenaMatchSidebar;
