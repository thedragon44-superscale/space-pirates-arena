// src/components/spacePiratesArena/ArenaCommandCard.tsx
import React from 'react';
import { getSeatPaletteColors, useSettingsStore } from '../../config/settingsStore';
import {
  SPAConnectionStatus,
  SPAHudState,
} from '../../hooks/useSpacePiratesArenaSocket';
import {
  MatchPhase,
  SPASeatSnapshot,
} from '../../parsers/spacePiratesArenaCodec';
import {
  SPAConfigSnapshot,
  SPAPlayerLoadout,
  computeSPASquadCost,
} from '../../services/spaService';
import {
  BATTALION_1_SQUAD_IDS,
  BATTALION_2_SQUAD_IDS,
  SQUAD_COLORS,
} from '../../utils/groupingColors';
import { TacticalKeycap } from '@/components/ui/tactical';

const SQUAD_DEPLOY_KEYS = ['1', '2', '3', '4'] as const;

const getSquadHotkey = (slotNum: number): { compact: string; full: string } => {
  const num = SQUAD_DEPLOY_KEYS[(slotNum - 1) % 4] ?? String(slotNum);
  return { compact: num, full: slotNum > 4 ? `Shift → ${num}` : num };
};

export interface ArenaCommandCardProps {
  status: SPAConnectionStatus;
  hud: SPAHudState;
  mySeat: SPASeatSnapshot | null;
  config: SPAConfigSnapshot | null;
  activeLoadout: SPAPlayerLoadout | null;
  onDeploySquad: (compId: number) => void;
  /** Currently active battalion for scroll/right-click & 1–4 hotkeys (toggle with Middle-Click / Shift) */
  activeBattalion?: 1 | 2;
  /** Currently highlighted squad slot (1..8) targeted by scroll wheel & right-click deploy */
  selectedSquadSlot?: number;
  /** Toggle active battalion callback when clicking the header pill */
  onToggleBattalion?: () => void;
  /** Slot ID (1..8) currently flashing from an immediate local deploy click/hotkey */
  recentDeploySlot?: number | null;
  /** Timestamp (performance.now() ms) when the active deploy cooldown ends */
  deployCooldownEndMs?: number;
  /** Total duration (ms) of the active deploy cooldown window for linear CSS sweep */
  deployCooldownDurationMs?: number;
  /** When true, render flush/inline inside the Toonami Broadcast Sidebar */
  embedded?: boolean;
}

export const ArenaCommandCard: React.FC<ArenaCommandCardProps> = React.memo(
  ({
    status,
    hud,
    mySeat,
    config,
    activeLoadout,
    onDeploySquad,
    activeBattalion = 1,
    selectedSquadSlot = 1,
    onToggleBattalion,
    recentDeploySlot = null,
    deployCooldownEndMs = 0,
    deployCooldownDurationMs = 0,
    embedded = false,
  }) => {
    const seatColorPalette = useSettingsStore((s) => s.seatColorPalette);
    const seatColors = getSeatPaletteColors(seatColorPalette);
    const seatColor = mySeat ? seatColors[mySeat.seatIndex] || '#00e5ff' : '#5c6475';
    const activeGameMode = config?.gameModes?.find((m) => m.modeKey === hud.gameModeKey) ?? null;
    const deployLocksOnFlagshipLoss = Boolean(
      activeGameMode?.rules.spawnFlagship && activeGameMode.rules.flagshipLossLocksDeploy
    );
    const flagshipDeployLocked = Boolean(
      deployLocksOnFlagshipLoss && mySeat && !mySeat.flagshipAlive
    );
    const canCommand =
      status === 'connected' &&
      hud.phase === MatchPhase.Active &&
      !!mySeat &&
      !mySeat.eliminated &&
      mySeat.baseAlive &&
      !flagshipDeployLocked;

    const resCurrent = mySeat?.resourceCurrent ?? 0;
    const inTransitCargo = mySeat?.inTransitCargo ?? 0;
    const shipCount = mySeat?.activeUnitCount ?? 0;
    const shipCap = hud.maxActiveUnitsPerSeat || 40;
    const atShipCap = shipCount >= shipCap;

    if (!mySeat) {
      return null;
    }

    const showCooldownSweep = deployCooldownEndMs > 0 && deployCooldownDurationMs > 0;

    const renderSquadColumn = (
      slotIds: readonly number[],
      isBlackBordered: boolean,
      isActiveBat: boolean
    ) => (
      <div
        className={`flex flex-col ${embedded ? 'gap-[3px] w-full' : 'gap-1 w-[152px]'} min-w-0 ${
          isActiveBat ? 'opacity-100' : 'opacity-55'
        }`}
      >
        {slotIds.map((slotNum) => {
          const sq = activeLoadout?.squads.find((s) => s.id === slotNum);
          const color = SQUAD_COLORS[slotNum] || SQUAD_COLORS[0];
          const hotkey = getSquadHotkey(slotNum);

          if (!sq || sq.units.length === 0) {
            return (
              <div
                key={slotNum}
                className={`${embedded ? 'h-[23px]' : 'h-7'} pl-2 pr-1.5 relative bg-[#08090e] opacity-40 rounded-none border flex items-center justify-between gap-1 text-[9px] font-mono ${
                  isBlackBordered
                    ? 'border-[#06070a] ring-1 ring-inset ring-[#2b3040]'
                    : 'border-dashed border-[#2b3040]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 w-[3px]"
                  style={{ backgroundColor: `${color.hex}55` }}
                />
                <div className="flex items-center gap-1 min-w-0">
                  <TacticalKeycap
                    hotkey={isActiveBat ? hotkey.compact : '·'}
                    title={isActiveBat ? hotkey.full : 'Press Shift to toggle battalion'}
                    size="xs"
                    className="opacity-65 shrink-0 whitespace-nowrap"
                  />
                  <span className="text-[#5c6475] uppercase truncate">EMPTY</span>
                </div>
                <span className="text-[#5c6475]">—</span>
              </div>
            );
          }

          const cost = config
            ? computeSPASquadCost(sq, config.units, config.ruleset.squadCostMultiplier)
            : 0;
          const capBlocked = shipCount + sq.units.length > shipCap;
          const unaffordable = !capBlocked && cost > 0 && resCurrent < cost;
          const incomingFunds = unaffordable && resCurrent + inTransitCargo >= cost;
          const affordable = canCommand && cost > 0 && resCurrent >= cost && !capBlocked;
          const justDeployed = recentDeploySlot === slotNum;
          const isSelected = selectedSquadSlot === slotNum;

          return (
            <button
              key={slotNum}
              type="button"
              disabled={!affordable && !justDeployed}
              aria-label={`Deploy ${sq.name} (${hotkey.full} / Right-Click, $${cost})`}
              aria-current={isSelected ? 'true' : undefined}
              onClick={(e) => {
                e.currentTarget.blur();
                if (affordable) {
                  onDeploySquad(sq.id);
                }
              }}
              className={`${embedded ? 'h-[23px] border' : 'h-7 border-2'} relative w-full pl-2 pr-1.5 rounded-none inline-flex items-center justify-between gap-1 spa-snap cursor-pointer disabled:cursor-not-allowed active:translate-x-[1px] active:translate-y-[1px] hover:brightness-115`}
              style={{
                backgroundColor: justDeployed
                  ? `${color.hex}44`
                  : isSelected
                  ? `${color.hex}24`
                  : affordable
                  ? '#12141c'
                  : '#08090e',
                borderColor: justDeployed
                  ? '#00e5ff'
                  : isSelected
                  ? color.hex
                  : isBlackBordered
                  ? '#06070a'
                  : affordable
                  ? `${color.hex}aa`
                  : '#2b3040',
                boxShadow: justDeployed
                  ? '2px 2px 0px #000000'
                  : isSelected
                  ? '2px 2px 0px #000000'
                  : isBlackBordered
                  ? `inset 0 0 0 1px ${affordable ? color.hex : '#2b3040'}`
                  : undefined,
                opacity: !affordable && !justDeployed ? (incomingFunds ? 0.82 : 0.62) : 1,
              }}
            >
              {/* Localized left-edge squad color bar */}
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute inset-y-0 left-0 ${
                  isSelected ? 'w-[4px]' : 'w-[3px]'
                }`}
                style={{ backgroundColor: color.hex }}
              />

              {/* Incoming in-transit cargo coverage cue */}
              {incomingFunds && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-0 w-[3px] bg-[#22f59e]"
                />
              )}

              <div className="flex items-center gap-1 min-w-0 flex-1">
                <TacticalKeycap
                  hotkey={isActiveBat ? (isSelected ? '▸' : hotkey.compact) : '·'}
                  title={
                    isSelected
                      ? `Highlighted for Right-Click deploy (Scroll to switch · ${hotkey.full})`
                      : isActiveBat
                      ? `${hotkey.full} · Scroll to select for Right-Click`
                      : 'Middle-Click or press Shift to toggle battalion'
                  }
                  size="xs"
                  active={justDeployed || isSelected || (isActiveBat && affordable)}
                  tone="cyan"
                  className={
                    isBlackBordered && !justDeployed
                      ? 'shrink-0 whitespace-nowrap border-[#06070a] ring-1 ring-white/25'
                      : 'shrink-0 whitespace-nowrap'
                  }
                />
                <span
                  className={`font-mono text-[10px] font-bold uppercase tracking-tight truncate leading-none ${
                    isSelected ? 'text-[#f4f5f0]' : 'text-[#f4f5f0]/90'
                  }`}
                >
                  {sq.name}
                </span>
              </div>

              {capBlocked ? (
                <span className="px-1 py-0.5 bg-[#ffb000] text-[#06070a] font-mono text-[8px] font-extrabold leading-none shrink-0">
                  [CAP]
                </span>
              ) : (
                <span
                  className={`spa-tabular text-[10px] font-bold shrink-0 text-right leading-none ${
                    unaffordable ? 'text-[#ff3b5c]' : 'text-[#ffb000]'
                  }`}
                >
                  ${cost}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );

    return (
      <div
        className={
          embedded
            ? 'pointer-events-auto relative w-full text-[#f4f5f0] select-none'
            : 'pointer-events-auto relative bg-[#12141c] border-2 border-[#2b3040] p-2 shadow-[3px_3px_0px_#000000] text-[#f4f5f0] select-none'
        }
        style={
          embedded
            ? undefined
            : {
                borderLeftWidth: 3,
                borderLeftColor: seatColor,
              }
        }
      >
        {/* Header: BAT I / ⇧ / BAT II + 2px Linear Cooldown Sweep Bar */}
        <div className="mb-1">
          <div className="flex items-center justify-between gap-1.5 pb-1 text-[9px] font-mono leading-none">
            <div className="flex items-center gap-1 uppercase tracking-[0.1em]">
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleBattalion?.();
                }}
                title="Toggle active battalion (Middle-Click / Shift)"
                className={`relative h-5 px-2.5 inline-flex items-center font-bold spa-snap cursor-pointer [text-shadow:0_1px_2px_rgba(0,0,0,0.92)] ${
                  activeBattalion === 1
                    ? 'text-[var(--spa-cyan)]'
                    : 'text-[#6c7589] hover:text-[#f4f5f0]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={
                    activeBattalion === 1
                      ? 'spa-nav-pill-bg spa-nav-pill-bg-sm brightness-125 drop-shadow-[0_0_4px_rgba(0,229,255,0.45)]'
                      : 'spa-nav-pill-bg spa-nav-pill-bg-sm opacity-55'
                  }
                />
                <span className="relative z-10">BAT I</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleBattalion?.();
                }}
                title="Toggle active battalion (Middle-Click / Shift)"
                className="size-5 spa-icon-bezel-btn text-[8px] font-bold text-[#9aa3b5] hover:text-[#00e5ff] cursor-pointer"
              >
                ⇧
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleBattalion?.();
                }}
                title="Toggle active battalion (Middle-Click / Shift)"
                className={`relative h-5 px-2.5 inline-flex items-center font-bold spa-snap cursor-pointer [text-shadow:0_1px_2px_rgba(0,0,0,0.92)] ${
                  activeBattalion === 2
                    ? 'text-[var(--spa-cyan)]'
                    : 'text-[#6c7589] hover:text-[#f4f5f0]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={
                    activeBattalion === 2
                      ? 'spa-nav-pill-bg spa-nav-pill-bg-sm brightness-125 drop-shadow-[0_0_4px_rgba(0,229,255,0.45)]'
                      : 'spa-nav-pill-bg spa-nav-pill-bg-sm opacity-55'
                  }
                />
                <span className="relative z-10">BAT II</span>
              </button>
            </div>

            {!embedded ? (
              <div className="flex items-center gap-2 shrink-0 spa-tabular">
                <span className="font-bold text-[#ffb000]">
                  ${resCurrent.toLocaleString()}
                </span>
                <span className={atShipCap ? 'text-[#ffb000] font-bold' : 'text-[#9aa3b5]'}>
                  <strong className={atShipCap ? 'text-[#ffb000]' : 'text-[#f4f5f0]'}>
                    {shipCount}
                  </strong>
                  /{shipCap}
                </span>
              </div>
            ) : (
              <span className="text-[8px] font-mono uppercase tracking-wider text-[#6c7589]">
                [1–4 / R-CLK]
              </span>
            )}
          </div>

          {/* 2px Deploy Cooldown Sweep Track */}
          <div className="h-[2px] w-full bg-[#2b3040] overflow-hidden">
            {showCooldownSweep && (
              <div
                key={deployCooldownEndMs}
                className="h-full w-full bg-[#00e5ff] spa-cooldown-bar"
                style={{
                  animationDuration: `${Math.max(50, Math.round(deployCooldownDurationMs))}ms`,
                }}
              />
            )}
          </div>
        </div>

        {/* Hazard-Hatched Flagship Lock Banner */}
        {flagshipDeployLocked && (
          <div
            className={`${
              embedded ? 'mb-1 px-1 py-0.5 border text-[8px]' : 'mb-1.5 px-1.5 py-1 border-2 text-[9px]'
            } bg-[#08090e] spa-hazard-hatch-danger border-[#ff3b5c] text-[#ff3b5c] font-mono font-extrabold uppercase tracking-wider text-center leading-tight`}
          >
            [FLAGSHIP LOST — DEPLOY LOCKED]
          </div>
        )}

        {/* Main Body: 4x2 Battalions */}
        <div className={embedded ? 'grid grid-cols-2 gap-1.5 w-full' : 'flex items-stretch gap-1'}>
          {renderSquadColumn(BATTALION_1_SQUAD_IDS, false, activeBattalion === 1)}
          {renderSquadColumn(BATTALION_2_SQUAD_IDS, true, activeBattalion === 2)}
        </div>
      </div>
    );
  }
);
