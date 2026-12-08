// src/components/spacePiratesArena/ArenaCommandCard.tsx
import React from 'react';
import { Anchor, Navigation, Shield, Swords } from 'lucide-react';
import { ARENA_SEAT_COLORS } from '../../config/arenaSeats';
import {
  SPAConnectionStatus,
  SPAHudState,
} from '../../hooks/useSpacePiratesArenaSocket';
import {
  FlagshipNavMode,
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
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

export { FlagshipNavMode };

interface FlagshipNavOption {
  mode: FlagshipNavMode;
  label: string;
  accentHex: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const FLAGSHIP_NAV_OPTIONS: readonly FlagshipNavOption[] = [
  {
    mode: FlagshipNavMode.Hold,
    label: 'HOLD',
    accentHex: '#38bdf8',
    Icon: Anchor,
  },
  {
    mode: FlagshipNavMode.Advance,
    label: 'ADVANCE',
    accentHex: '#f97316',
    Icon: Swords,
  },
  {
    mode: FlagshipNavMode.Support,
    label: 'SUPPORT',
    accentHex: '#34d399',
    Icon: Shield,
  },
  {
    mode: FlagshipNavMode.Evade,
    label: 'EVADE',
    accentHex: '#c084fc',
    Icon: Navigation,
  },
];

export interface ArenaCommandCardProps {
  status: SPAConnectionStatus;
  hud: SPAHudState;
  mySeat: SPASeatSnapshot | null;
  config: SPAConfigSnapshot | null;
  activeLoadout: SPAPlayerLoadout | null;
  onDeploySquad: (compId: number) => void;
  /** Slot ID (1..8) currently pulsing from an immediate local deploy click/hotkey */
  recentDeploySlot?: number | null;
  /** Flagship Battle 4x1 nav column (hidden when not in Flagship Battle) */
  showFlagshipNav?: boolean;
  flagshipNavMode?: FlagshipNavMode;
  onSelectFlagshipNav?: (mode: FlagshipNavMode) => void;
  /** When true, render flush/inline inside ArenaBottomBar with ultra-slim 24px rows */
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
    recentDeploySlot = null,
    showFlagshipNav = false,
    flagshipNavMode = FlagshipNavMode.Hold,
    onSelectFlagshipNav,
    embedded = false,
  }) => {
    const seatColor = mySeat ? ARENA_SEAT_COLORS[mySeat.seatIndex] || '#22d3ee' : '#64748b';
    const canCommand =
      status === 'connected' &&
      hud.phase === MatchPhase.Active &&
      !!mySeat &&
      !mySeat.eliminated &&
      mySeat.baseAlive;
    const canNavCommand =
      status === 'connected' &&
      (hud.phase === MatchPhase.Active || hud.phase === MatchPhase.Countdown) &&
      !!mySeat &&
      !mySeat.eliminated &&
      mySeat.baseAlive;

    const resCurrent = mySeat?.resourceCurrent ?? 0;
    const shipCount = mySeat?.activeUnitCount ?? 0;
    const shipCap = hud.maxActiveUnitsPerSeat || 40;
    const atShipCap = shipCount >= shipCap;

    if (!mySeat) {
      return null;
    }

    const rowHeightClass = embedded ? 'h-6' : 'h-7';

    const renderSquadColumn = (slotIds: readonly number[], isBlackBordered: boolean) => (
      <div className="flex flex-col gap-1 w-[144px]">
        {slotIds.map((slotNum) => {
          const sq = activeLoadout?.squads.find((s) => s.id === slotNum);
          const color = SQUAD_COLORS[slotNum] || SQUAD_COLORS[0];

          if (!sq || sq.units.length === 0) {
            return (
              <div
                key={slotNum}
                className={`${rowHeightClass} px-1.5 rounded-none bg-white/[0.02] opacity-35 border flex items-center justify-between gap-1 text-[9px] font-mono ${
                  isBlackBordered
                    ? 'border-black ring-1 ring-inset ring-white/15'
                    : 'border-dashed border-white/[0.09]'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`size-2.5 rounded-none shrink-0 ${
                      isBlackBordered ? 'border border-black ring-1 ring-white/25' : ''
                    }`}
                    style={{ backgroundColor: `${color.hex}66` }}
                  />
                  <span className="text-slate-500 truncate">Empty</span>
                </div>
                <span className="text-slate-600">—</span>
              </div>
            );
          }

          const cost = config
            ? computeSPASquadCost(sq, config.units, config.ruleset.squadCostMultiplier)
            : 0;
          const capBlocked = shipCount + sq.units.length > shipCap;
          const affordable = canCommand && cost > 0 && resCurrent >= cost && !capBlocked;
          const justDeployed = recentDeploySlot === slotNum;

          return (
            <Button
              key={slotNum}
              type="button"
              variant="outline"
              disabled={!affordable && !justDeployed}
              aria-label={`Deploy ${sq.name} ($${cost})`}
              onClick={(e) => {
                e.currentTarget.blur();
                if (affordable) {
                  onDeploySquad(sq.id);
                }
              }}
              className={`${rowHeightClass} w-full px-1.5 rounded-none border justify-between gap-1.5 transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed hover:brightness-125 ${
                justDeployed ? 'brightness-150 scale-[0.97]' : ''
              }`}
              style={{
                backgroundColor: justDeployed ? `${color.hex}55` : `${color.hex}22`,
                borderColor: justDeployed
                  ? '#ffffff'
                  : isBlackBordered
                  ? '#000000'
                  : affordable
                  ? `${color.hex}cc`
                  : `${color.hex}44`,
                boxShadow: justDeployed
                  ? `0 0 12px ${color.hex}cc, inset 0 0 0 1px #ffffff`
                  : isBlackBordered
                  ? `inset 0 0 0 1px ${affordable ? color.hex : `${color.hex}55`}`
                  : undefined,
              }}
            >
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <span
                  className={`size-2.5 rounded-none shrink-0 ${
                    isBlackBordered ? 'border border-black ring-1 ring-white/45' : ''
                  }`}
                  style={{ backgroundColor: color.hex }}
                />
                <span className="font-display text-[11px] font-bold uppercase tracking-tight text-white truncate leading-none">
                  {sq.name}
                </span>
              </div>

              <span className="font-mono text-[10px] font-bold text-amber-300 tabular-nums shrink-0 text-right">
                ${cost}
              </span>
            </Button>
          );
        })}
      </div>
    );

    return (
      <div
        className={
          embedded
            ? 'pointer-events-auto relative shrink-0 text-slate-100 select-none'
            : 'pointer-events-auto relative rounded-none bg-[#070b15]/96 border border-white/[0.12] p-1.5 text-slate-100 select-none shadow-[0_12px_32px_rgba(0,0,0,0.65)]'
        }
        style={
          embedded
            ? undefined
            : {
                boxShadow: `0 12px 32px rgba(0,0,0,0.65), 0 0 0 1px ${seatColor}26`,
              }
        }
      >
        {/* Slim 1-Line Header */}
        <div className="flex items-center justify-between gap-2 px-0.5 pb-1 mb-1 border-b border-white/[0.07] text-[9px] font-mono leading-none">
          <div className="flex items-center gap-2 text-slate-400 uppercase tracking-[0.12em]">
            <span className="font-bold text-slate-300">BAT I</span>
            <span className="text-slate-600">|</span>
            <span className="font-bold text-slate-300">BAT II</span>
            {showFlagshipNav && (
              <>
                <span className="text-slate-600">|</span>
                <span className="font-bold text-cyan-300">NAV</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0 tabular-nums">
            <span className="font-bold text-amber-300">${resCurrent.toLocaleString()}</span>
            <span className={atShipCap ? 'text-amber-300 font-bold' : 'text-slate-400'}>
              <strong className={atShipCap ? 'text-amber-300' : 'text-slate-200'}>
                {shipCount}
              </strong>
              /{shipCap}
            </span>
          </div>
        </div>

        {/* Main Body: Left (4x2 Battalions) + Right (4x1 Icon-Only Flagship Nav ToggleGroup) */}
        <div className="flex items-stretch gap-1.5">
          <div className="flex items-stretch gap-1">
            {renderSquadColumn(BATTALION_1_SQUAD_IDS, false)}
            {renderSquadColumn(BATTALION_2_SQUAD_IDS, true)}
          </div>

          {showFlagshipNav && (
            <ToggleGroup
              orientation="vertical"
              multiple={false}
              disabled={!canNavCommand}
              spacing={1}
              value={[String(flagshipNavMode)]}
              onValueChange={(nextValues) => {
                if (nextValues.length === 0) return;
                const nextMode = Number(nextValues[0]) as FlagshipNavMode;
                if (!Number.isNaN(nextMode)) {
                  onSelectFlagshipNav?.(nextMode);
                }
              }}
              aria-label="Flagship Navigation Doctrine"
              className="flex flex-col gap-1 w-8 pl-1.5 border-l border-white/[0.1]"
            >
              {FLAGSHIP_NAV_OPTIONS.map((opt) => {
                const active = flagshipNavMode === opt.mode;
                const IconComp = opt.Icon;
                return (
                  <ToggleGroupItem
                    key={opt.mode}
                    value={String(opt.mode)}
                    variant="outline"
                    aria-label={opt.label}
                    onClick={(e) => {
                      e.currentTarget.blur();
                    }}
                    className={`${rowHeightClass} w-full min-w-0 px-0 rounded-none border flex items-center justify-center transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                      active
                        ? 'text-white'
                        : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/[0.12] text-slate-300 hover:text-white'
                    }`}
                    style={
                      active
                        ? {
                            backgroundColor: `${opt.accentHex}2e`,
                            borderColor: `${opt.accentHex}d9`,
                            color: '#ffffff',
                            boxShadow: `0 0 12px ${opt.accentHex}38`,
                          }
                        : undefined
                    }
                  >
                    <IconComp className="size-3.5 shrink-0" />
                  </ToggleGroupItem>
                );
              })}
            </ToggleGroup>
          )}
        </div>
      </div>
    );
  }
);
