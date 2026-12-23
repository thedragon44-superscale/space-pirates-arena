// src/components/spacePiratesArena/ArenaCommandCard.tsx
import React from 'react';
import { Anchor, Navigation, Shield, Swords } from 'lucide-react';
import { getSeatPaletteColors, useSettingsStore } from '../../config/settingsStore';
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
import { TacticalKeycap } from '@/components/ui/tactical';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

export { FlagshipNavMode };

interface FlagshipNavOption {
  mode: FlagshipNavMode;
  hotkey: string;
  label: string;
  accentHex: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const SQUAD_DEPLOY_KEYS = ['1', '2', '3', '4'] as const;

const getSquadHotkey = (slotNum: number): { compact: string; full: string } => {
  const num = SQUAD_DEPLOY_KEYS[(slotNum - 1) % 4] ?? String(slotNum);
  return { compact: num, full: slotNum > 4 ? `Shift → ${num}` : num };
};

const FLAGSHIP_NAV_OPTIONS: readonly FlagshipNavOption[] = [
  {
    mode: FlagshipNavMode.Hold,
    hotkey: '1',
    label: 'HOLD',
    accentHex: '#00e5ff',
    Icon: Anchor,
  },
  {
    mode: FlagshipNavMode.Advance,
    hotkey: '2',
    label: 'ADVANCE',
    accentHex: '#ff9d00',
    Icon: Swords,
  },
  {
    mode: FlagshipNavMode.Support,
    hotkey: '3',
    label: 'SUPPORT',
    accentHex: '#10e898',
    Icon: Shield,
  },
  {
    mode: FlagshipNavMode.Evade,
    hotkey: '4',
    label: 'EVADE',
    accentHex: '#ff2a85',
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
  /** Currently active battalion for 1–4 hotkeys (toggle with Shift) */
  activeBattalion?: 1 | 2;
  /** Toggle active battalion callback when clicking the header pill */
  onToggleBattalion?: () => void;
  /** Slot ID (1..8) currently flashing from an immediate local deploy click/hotkey */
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
    activeBattalion = 1,
    onToggleBattalion,
    recentDeploySlot = null,
    showFlagshipNav = false,
    flagshipNavMode = FlagshipNavMode.Hold,
    onSelectFlagshipNav,
    embedded = false,
  }) => {
    const seatColorPalette = useSettingsStore((s) => s.seatColorPalette);
    const seatColors = getSeatPaletteColors(seatColorPalette);
    const seatColor = mySeat ? seatColors[mySeat.seatIndex] || '#00e5ff' : '#5d728e';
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
    const canNavCommand =
      status === 'connected' &&
      (hud.phase === MatchPhase.Active || hud.phase === MatchPhase.Countdown) &&
      !!mySeat &&
      !mySeat.eliminated &&
      (hud.phase === MatchPhase.Countdown
        ? mySeat.baseAlive || mySeat.flagshipAlive
        : mySeat.flagshipAlive);

    const resCurrent = mySeat?.resourceCurrent ?? 0;
    const shipCount = mySeat?.activeUnitCount ?? 0;
    const shipCap = hud.maxActiveUnitsPerSeat || 40;
    const atShipCap = shipCount >= shipCap;

    if (!mySeat) {
      return null;
    }

    const rowHeightClass = embedded ? 'h-6' : 'h-7';

    const renderSquadColumn = (slotIds: readonly number[], isBlackBordered: boolean, isActiveBat: boolean) => (
      <div
        className={`flex flex-col gap-1 w-[152px] transition-opacity ${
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
                className={`${rowHeightClass} pl-2 pr-1.5 relative spa-surface-well opacity-40 border flex items-center justify-between gap-1 text-[9px] font-mono ${
                  isBlackBordered
                    ? 'border-black ring-1 ring-inset ring-white/15'
                    : 'border-dashed border-[var(--spa-border-dim)]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 w-[2px]"
                  style={{ backgroundColor: `${color.hex}55` }}
                />
                <div className="flex items-center gap-1.5 min-w-0">
                  <TacticalKeycap
                    hotkey={isActiveBat ? hotkey.compact : '·'}
                    title={isActiveBat ? hotkey.full : 'Press Shift to toggle battalion'}
                    size="xs"
                    className="opacity-65 shrink-0 whitespace-nowrap"
                  />
                  <span className="text-[var(--spa-text-muted)] truncate">Empty</span>
                </div>
                <span className="text-[var(--spa-text-muted)]">—</span>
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
            <button
              key={slotNum}
              type="button"
              disabled={!affordable && !justDeployed}
              aria-label={`Deploy ${sq.name} (${hotkey.full}, $${cost})`}
              onClick={(e) => {
                e.currentTarget.blur();
                if (affordable) {
                  onDeploySquad(sq.id);
                }
              }}
              className={`${rowHeightClass} relative w-full pl-2 pr-1.5 border inline-flex items-center justify-between gap-1.5 spa-snap cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed hover:brightness-125`}
              style={{
                backgroundColor: justDeployed
                  ? `${color.hex}44`
                  : affordable
                  ? 'rgba(8, 13, 24, 0.94)'
                  : 'rgba(5, 8, 15, 0.85)',
                borderColor: justDeployed
                  ? '#00e5ff'
                  : isBlackBordered
                  ? '#000000'
                  : affordable
                  ? `${color.hex}cc`
                  : 'rgba(120, 155, 195, 0.22)',
                boxShadow: justDeployed
                  ? 'inset 0 0 0 1px #00e5ff'
                  : isBlackBordered
                  ? `inset 0 0 0 1px ${affordable ? color.hex : `${color.hex}55`}`
                  : undefined,
              }}
            >
              {/* Localized 3px left-edge squad color bar */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-[3px]"
                style={{ backgroundColor: color.hex }}
              />

              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <TacticalKeycap
                  hotkey={isActiveBat ? hotkey.compact : '·'}
                  title={isActiveBat ? hotkey.full : 'Press Shift to toggle battalion'}
                  size="xs"
                  active={justDeployed || (isActiveBat && affordable)}
                  tone="cyan"
                  className={
                    isBlackBordered && !justDeployed
                      ? 'shrink-0 whitespace-nowrap border-black ring-1 ring-white/30'
                      : 'shrink-0 whitespace-nowrap'
                  }
                />
                <span className="font-display text-[10px] font-bold uppercase tracking-tight text-[var(--spa-text-primary)] truncate leading-none">
                  {sq.name}
                </span>
              </div>

              <span className="spa-tabular text-[10px] font-bold text-[var(--spa-amber-hot)] shrink-0 text-right">
                ${cost}
              </span>
            </button>
          );
        })}
      </div>
    );

    return (
      <div
        className={
          embedded
            ? 'pointer-events-auto relative shrink-0 text-[var(--spa-text-primary)] select-none'
            : 'pointer-events-auto relative spa-surface-bulkhead spa-chamfer-sm p-1.5 text-[var(--spa-text-primary)] select-none'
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
        {/* Slim 1-Line Header */}
        <div className="flex items-center justify-between gap-2 px-0.5 pb-1 mb-1 border-b border-[var(--spa-border-dim)] text-[9px] font-mono leading-none">
          <div className="flex items-center gap-1.5 text-[var(--spa-text-muted)] uppercase tracking-[0.12em]">
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleBattalion?.();
              }}
              title="Toggle active battalion for 1–4 hotkeys (Shift)"
              className={`font-bold cursor-pointer hover:text-[var(--spa-cyan)] ${
                activeBattalion === 1 ? 'text-[var(--spa-cyan)]' : 'text-[var(--spa-text-muted)]'
              }`}
            >
              BAT I
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleBattalion?.();
              }}
              title="Toggle active battalion for 1–4 hotkeys (Shift)"
              className="px-1 py-[1px] border border-[var(--spa-border-dim)] bg-[rgba(8,13,24,0.9)] text-[8px] font-bold text-[var(--spa-text-secondary)] hover:border-[var(--spa-cyan)] hover:text-[var(--spa-cyan)] cursor-pointer"
            >
              ⇧
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleBattalion?.();
              }}
              title="Toggle active battalion for 1–4 hotkeys (Shift)"
              className={`font-bold cursor-pointer hover:text-[var(--spa-cyan)] ${
                activeBattalion === 2 ? 'text-[var(--spa-cyan)]' : 'text-[var(--spa-text-muted)]'
              }`}
            >
              BAT II
            </button>
            {showFlagshipNav && (
              <>
                <span>|</span>
                <span className="font-bold text-[var(--spa-cyan)]">NAV</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0 spa-tabular">
            <span className="font-bold text-[var(--spa-amber-hot)]">
              ${resCurrent.toLocaleString()}
            </span>
            <span className={atShipCap ? 'text-[var(--spa-amber-hot)] font-bold' : 'text-[var(--spa-text-secondary)]'}>
              <strong className={atShipCap ? 'text-[var(--spa-amber-hot)]' : 'text-[var(--spa-text-primary)]'}>
                {shipCount}
              </strong>
              /{shipCap}
            </span>
          </div>
        </div>

        {/* Main Body: Left (4x2 Battalions) + Right (4x1 Flagship Nav Single-Select Group) */}
        <div className="flex items-stretch gap-1.5">
          <div className="flex items-stretch gap-1">
            {renderSquadColumn(BATTALION_1_SQUAD_IDS, false, activeBattalion === 1)}
            {renderSquadColumn(BATTALION_2_SQUAD_IDS, true, activeBattalion === 2)}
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
              className="flex flex-col gap-1 w-11 pl-1.5 border-l border-[var(--spa-border-dim)]"
            >
              {FLAGSHIP_NAV_OPTIONS.map((opt) => {
                const active = flagshipNavMode === opt.mode;
                const IconComp = opt.Icon;
                return (
                  <ToggleGroupItem
                    key={opt.mode}
                    value={String(opt.mode)}
                    variant="outline"
                    aria-label={`${opt.label} (${opt.hotkey})`}
                    onClick={(e) => {
                      e.currentTarget.blur();
                    }}
                    className={`${rowHeightClass} relative w-full min-w-0 px-1 rounded-none border inline-flex items-center justify-between gap-0.5 spa-snap cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                      active
                        ? 'text-white'
                        : 'bg-[rgba(8,12,22,0.88)] hover:bg-[rgba(16,23,38,0.94)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
                    }`}
                    style={
                      active
                        ? {
                            backgroundColor: `${opt.accentHex}29`,
                            borderColor: opt.accentHex,
                            color: '#ffffff',
                          }
                        : undefined
                    }
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
                        style={{ backgroundColor: opt.accentHex }}
                      />
                    )}
                    <span className="spa-tabular text-[8px] font-extrabold leading-none opacity-85">
                      {opt.hotkey}
                    </span>
                    <IconComp className="size-3 shrink-0" />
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
