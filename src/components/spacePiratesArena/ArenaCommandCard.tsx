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
  SPASquadComp,
  computeSPASquadCost,
} from '../../services/spaService';
import {
  BATTALION_1_SQUAD_IDS,
  BATTALION_2_SQUAD_IDS,
  SQUAD_COLORS,
} from '../../utils/groupingColors';
import { formatUnitClassName } from '../../utils/unitFormatting';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

export { FlagshipNavMode };

interface FlagshipNavOption {
  mode: FlagshipNavMode;
  label: string;
  hotkey: string;
  accentHex: string;
  description: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const FLAGSHIP_NAV_OPTIONS: readonly FlagshipNavOption[] = [
  {
    mode: FlagshipNavMode.Hold,
    label: 'HOLD',
    hotkey: 'Q',
    accentHex: '#38bdf8',
    description: 'Anchor position and orient weapons toward threats in range',
    Icon: Anchor,
  },
  {
    mode: FlagshipNavMode.Advance,
    label: 'ADVANCE',
    hotkey: 'W',
    accentHex: '#f97316',
    description: 'Push toward enemy flagship to optimal engagement range',
    Icon: Swords,
  },
  {
    mode: FlagshipNavMode.Support,
    label: 'SUPPORT',
    hotkey: 'E',
    accentHex: '#34d399',
    description: 'Escort harvesters (or nearest friendly combat ship) with shield rally aura',
    Icon: Shield,
  },
  {
    mode: FlagshipNavMode.Evade,
    label: 'EVADE',
    hotkey: 'R',
    accentHex: '#c084fc',
    description: 'Hide behind projectile-blocking cover or evade threats to regen shields',
    Icon: Navigation,
  },
];

function formatTagLabel(raw: string): string {
  return raw
    .split('_')
    .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

interface SquadTelemetry {
  composition: Array<{ name: string; count: number }>;
  totalShield: number;
  totalHull: number;
  totalDps: number;
  harvesterCount: number;
}

function computeSquadTelemetry(
  sq: SPASquadComp,
  config: SPAConfigSnapshot | null
): SquadTelemetry {
  const counts = new Map<string, number>();
  let totalShield = 0;
  let totalHull = 0;
  let totalDps = 0;
  let harvesterCount = 0;

  for (const unitClass of sq.units) {
    const unitCfg = config?.units[unitClass];
    const displayName = unitCfg?.displayName || formatUnitClassName(unitClass);
    counts.set(displayName, (counts.get(displayName) ?? 0) + 1);

    if (unitCfg) {
      totalShield += unitCfg.shieldBase;
      totalHull += unitCfg.hullBase;
      if (unitCfg.canFire && unitCfg.maxCooldown > 0 && unitCfg.damagePerShot > 0) {
        totalDps += (unitCfg.damagePerShot * 60) / unitCfg.maxCooldown;
      }
      if (unitCfg.isHarvester) {
        harvesterCount += 1;
      }
    }
  }

  return {
    composition: Array.from(counts.entries()).map(([name, count]) => ({ name, count })),
    totalShield: Math.round(totalShield),
    totalHull: Math.round(totalHull),
    totalDps: Math.round(totalDps),
    harvesterCount,
  };
}

export interface ArenaCommandCardProps {
  status: SPAConnectionStatus;
  hud: SPAHudState;
  mySeat: SPASeatSnapshot | null;
  config: SPAConfigSnapshot | null;
  activeLoadout: SPAPlayerLoadout | null;
  onDeploySquad: (compId: number) => void;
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
                className={`${rowHeightClass} px-1.5 rounded-none bg-white/[0.02] opacity-35 flex items-center justify-between gap-1 text-[9px] font-mono ${
                  isBlackBordered
                    ? 'border-2 border-black ring-1 ring-white/10'
                    : 'border border-dashed border-white/[0.09]'
                }`}
              >
                <div className="flex items-center gap-1 min-w-0">
                  <span
                    className={`w-4 h-4 rounded-none flex items-center justify-center text-[9px] font-extrabold text-slate-950 shrink-0 ${
                      isBlackBordered ? 'border border-black ring-1 ring-white/25' : ''
                    }`}
                    style={{ backgroundColor: `${color.hex}66` }}
                  >
                    {slotNum}
                  </span>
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
          const fundsShortfall = Math.max(0, cost - resCurrent);
          const affordable = canCommand && cost > 0 && resCurrent >= cost && !capBlocked;
          const telemetry = computeSquadTelemetry(sq, config);

          return (
            <Tooltip key={slotNum}>
              <TooltipTrigger render={<span className="block w-full" />}>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!affordable}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onDeploySquad(sq.id);
                  }}
                  className={`${rowHeightClass} w-full px-1.5 rounded-none justify-between gap-1.5 transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed hover:brightness-125 ${
                    isBlackBordered ? 'border-2 border-black' : 'border'
                  }`}
                  style={{
                    backgroundColor: `${color.hex}22`,
                    borderColor: isBlackBordered
                      ? '#000000'
                      : affordable
                      ? `${color.hex}cc`
                      : `${color.hex}44`,
                    boxShadow: isBlackBordered
                      ? `inset 0 0 0 1px ${affordable ? color.hex : `${color.hex}55`}`
                      : undefined,
                  }}
                >
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <span
                      className={`w-4 h-4 rounded-none flex items-center justify-center text-[9px] font-mono font-extrabold text-slate-950 shrink-0 ${
                        isBlackBordered ? 'border border-black ring-1 ring-white/45' : ''
                      }`}
                      style={{ backgroundColor: color.hex }}
                    >
                      {slotNum}
                    </span>
                    <span className="font-display text-[11px] font-bold uppercase tracking-tight text-white truncate leading-none">
                      {sq.name}
                    </span>
                  </div>

                  <span className="font-mono text-[10px] font-bold text-amber-300 tabular-nums shrink-0 text-right">
                    ${cost}
                  </span>
                </Button>
              </TooltipTrigger>

              <TooltipContent side="top" align="start" className="w-60 p-2.5 font-mono text-[10px]">
                <div className="flex flex-col gap-1.5">
                  {/* Header: Name + Hotkey + Cost */}
                  <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Badge
                        variant="default"
                        className="h-4 px-1 py-0 text-[9px] font-extrabold text-slate-950 border-0"
                        style={{ backgroundColor: color.hex }}
                      >
                        KEY {slotNum}
                      </Badge>
                      <span className="font-display text-xs font-bold uppercase tracking-wide text-white truncate">
                        {sq.name}
                      </span>
                    </div>
                    <span className="font-bold text-amber-300 tabular-nums shrink-0">${cost}</span>
                  </div>

                  {/* Formation & Doctrine */}
                  <div className="flex items-center justify-between text-[9px] text-slate-400">
                    <span>
                      Form: <strong className="text-slate-200">{formatTagLabel(sq.formation)}</strong>
                    </span>
                    <span>
                      Doc: <strong className="text-cyan-300">{formatTagLabel(sq.doctrine)}</strong>
                    </span>
                  </div>

                  {/* Unit Roster */}
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {telemetry.composition.map((entry) => (
                      <Badge
                        key={entry.name}
                        variant="outline"
                        className="h-4 px-1.5 py-0 bg-white/[0.04] border-white/12 text-slate-200 text-[9px] font-semibold normal-case tracking-normal"
                      >
                        {entry.count}× {entry.name}
                      </Badge>
                    ))}
                  </div>

                  {/* Full Live Telemetry Summary (from PostgreSQL config.units) */}
                  <div className="grid grid-cols-3 gap-1 border-t border-white/10 pt-1.5 text-[9px] tabular-nums">
                    <div>
                      <div className="text-slate-500 uppercase text-[8px]">Shield</div>
                      <div className="text-sky-300 font-bold">
                        {telemetry.totalShield.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 uppercase text-[8px]">Hull</div>
                      <div className="text-emerald-300 font-bold">
                        {telemetry.totalHull.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 uppercase text-[8px]">Squad DPS</div>
                      <div className="text-orange-300 font-bold">
                        {telemetry.totalDps.toLocaleString()}/s
                      </div>
                    </div>
                  </div>

                  {/* Deploy Readiness / Lock Reason */}
                  <div className="border-t border-white/10 pt-1 text-[9px] flex items-center justify-between">
                    <span className="text-slate-400">
                      Ships: +{sq.units.length} ({shipCount + sq.units.length}/{shipCap})
                    </span>
                    {capBlocked ? (
                      <span className="text-rose-400 font-bold uppercase">Cap Blocked</span>
                    ) : fundsShortfall > 0 ? (
                      <span className="text-amber-400 font-bold tabular-nums">
                        Need +${fundsShortfall.toLocaleString()}
                      </span>
                    ) : !canCommand ? (
                      <span className="text-slate-400 uppercase">Standby</span>
                    ) : (
                      <span className="text-emerald-300 font-bold uppercase">Ready</span>
                    )}
                  </div>
                </div>
              </TooltipContent>
            </Tooltip>
          );
        })}
      </div>
    );

    const cardBody = (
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
            <span className="font-bold text-slate-300">BAT I · 1–4</span>
            <span className="text-slate-600">|</span>
            <span className="font-bold text-slate-300">BAT II · 5–8</span>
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
              className="flex flex-col gap-1 w-[46px] pl-1.5 border-l border-white/[0.1]"
            >
              {FLAGSHIP_NAV_OPTIONS.map((opt) => {
                const active = flagshipNavMode === opt.mode;
                const IconComp = opt.Icon;
                return (
                  <Tooltip key={opt.mode}>
                    <TooltipTrigger
                      render={
                        <ToggleGroupItem
                          value={String(opt.mode)}
                          variant="outline"
                          aria-label={`${opt.label} [${opt.hotkey}]`}
                          onClick={(e) => {
                            e.currentTarget.blur();
                          }}
                          className={`${rowHeightClass} w-full min-w-0 px-1 rounded-none border flex items-center justify-between gap-1 font-mono transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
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
                        />
                      }
                    >
                      <IconComp
                        className="size-3.5 shrink-0"
                      />
                      <span
                        className="text-[8px] font-mono font-bold leading-none shrink-0"
                        style={{
                          color: active ? opt.accentHex : 'rgba(148,163,184,0.75)',
                        }}
                      >
                        {opt.hotkey}
                      </span>
                    </TooltipTrigger>

                    <TooltipContent side="top" align="end" className="w-56 p-2 font-mono text-[10px]">
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="font-display text-xs font-bold uppercase tracking-wider"
                            style={{ color: opt.accentHex }}
                          >
                            {opt.label}
                          </span>
                          <Badge
                            variant="outline"
                            className="h-4 px-1 py-0 text-[9px] border-white/20 text-slate-200"
                          >
                            KEY {opt.hotkey}
                          </Badge>
                        </div>
                        <p className="text-[10px] leading-snug text-slate-300 font-sans">
                          {opt.description}
                        </p>
                      </div>
                    </TooltipContent>
                  </Tooltip>
                );
              })}
            </ToggleGroup>
          )}
        </div>
      </div>
    );

    if (embedded) {
      return cardBody;
    }

    return <TooltipProvider delay={150}>{cardBody}</TooltipProvider>;
  }
);
