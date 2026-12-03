// src/components/spacePiratesArena/ArenaCommandCard.tsx
import React, { useEffect, useRef } from 'react';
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

export { FlagshipNavMode };

interface FlagshipNavOption {
  mode: FlagshipNavMode;
  label: string;
  hotkey: string;
  accentHex: string;
  description: string;
}

const FLAGSHIP_NAV_OPTIONS: readonly FlagshipNavOption[] = [
  {
    mode: FlagshipNavMode.Hold,
    label: 'HOLD',
    hotkey: 'Q',
    accentHex: '#38bdf8',
    description: '[Q] Anchor position and orient weapons toward threats in range',
  },
  {
    mode: FlagshipNavMode.Advance,
    label: 'ADVANCE',
    hotkey: 'W',
    accentHex: '#f97316',
    description: '[W] Push toward enemy flagship to optimal engagement range',
  },
  {
    mode: FlagshipNavMode.Support,
    label: 'SUPPORT',
    hotkey: 'E',
    accentHex: '#34d399',
    description: '[E] Escort harvesters (or nearest friendly combat ship) with shield rally aura',
  },
  {
    mode: FlagshipNavMode.Evade,
    label: 'EVADE',
    hotkey: 'R',
    accentHex: '#c084fc',
    description: '[R] Hide behind projectile-blocking cover or evade threats to regen shields',
  },
];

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

    // Keep latest combat values in a ref so window keydown listener never re-binds on 60Hz ticks
    const hotkeyRef = useRef({
      canCommand,
      canNavCommand,
      activeLoadout,
      config,
      resCurrent,
      shipCount,
      shipCap,
      onDeploySquad,
      showFlagshipNav,
      onSelectFlagshipNav,
    });
    hotkeyRef.current = {
      canCommand,
      canNavCommand,
      activeLoadout,
      config,
      resCurrent,
      shipCount,
      shipCap,
      onDeploySquad,
      showFlagshipNav,
      onSelectFlagshipNav,
    };

    // Squad hotkeys (1–8) + Flagship Nav hotkeys (Q/W/E/R in Flagship Battle)
    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        const st = hotkeyRef.current;
        const target = e.target as HTMLElement | null;
        if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
        if (e.ctrlKey || e.metaKey || e.altKey) return;

        if (st.canNavCommand && st.showFlagshipNav && st.onSelectFlagshipNav) {
          const lower = e.key.toLowerCase();
          if (lower === 'q') {
            st.onSelectFlagshipNav(FlagshipNavMode.Hold);
            return;
          }
          if (lower === 'w') {
            st.onSelectFlagshipNav(FlagshipNavMode.Advance);
            return;
          }
          if (lower === 'e') {
            st.onSelectFlagshipNav(FlagshipNavMode.Support);
            return;
          }
          if (lower === 'r') {
            st.onSelectFlagshipNav(FlagshipNavMode.Evade);
            return;
          }
        }

        if (!st.canCommand || !st.activeLoadout) return;
        if (e.key >= '1' && e.key <= '8') {
          const slotNum = Number(e.key);
          const sq = st.activeLoadout.squads.find((s) => s.id === slotNum);
          if (!sq || sq.units.length === 0) return;
          const cost = st.config
            ? computeSPASquadCost(sq, st.config.units, st.config.ruleset.squadCostMultiplier)
            : 0;
          if (cost > 0 && st.resCurrent >= cost && st.shipCount + sq.units.length <= st.shipCap) {
            st.onDeploySquad(sq.id);
          }
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }, []);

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
                className={`${rowHeightClass} px-1.5 rounded-md bg-white/[0.02] opacity-35 flex items-center justify-between gap-1 text-[9px] font-mono ${
                  isBlackBordered
                    ? 'border-2 border-black ring-1 ring-white/10'
                    : 'border border-dashed border-white/[0.09]'
                }`}
              >
                <div className="flex items-center gap-1 min-w-0">
                  <span
                    className={`w-4 h-4 rounded flex items-center justify-center text-[9px] font-extrabold text-slate-950 shrink-0 ${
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
          const affordable = canCommand && cost > 0 && resCurrent >= cost && !capBlocked;

          return (
            <button
              key={slotNum}
              type="button"
              disabled={!affordable}
              onClick={() => onDeploySquad(sq.id)}
              title={`[Key ${slotNum}] ${sq.name} (${sq.units.length} ships · ${sq.formation} · ${sq.doctrine}) — $${cost}${
                capBlocked ? ' [Fleet Cap Reached]' : ''
              }`}
              className={`${rowHeightClass} px-1.5 rounded-md flex items-center justify-between gap-1.5 transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed hover:brightness-125 ${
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
                  className={`w-4 h-4 rounded flex items-center justify-center text-[9px] font-mono font-extrabold text-slate-950 shrink-0 ${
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
            </button>
          );
        })}
      </div>
    );

    return (
      <div
        className={
          embedded
            ? 'pointer-events-auto relative shrink-0 text-slate-100 select-none'
            : 'pointer-events-auto relative rounded-xl bg-[#070b15]/90 backdrop-blur-md border border-white/[0.12] p-1.5 text-slate-100 select-none shadow-[0_12px_32px_rgba(0,0,0,0.65)]'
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

        {/* Main Body: Left (4x2 Battalions) + Right (4x1 Flagship Nav Selector) */}
        <div className="flex items-stretch gap-1.5">
          <div className="flex items-stretch gap-1">
            {renderSquadColumn(BATTALION_1_SQUAD_IDS, false)}
            {renderSquadColumn(BATTALION_2_SQUAD_IDS, true)}
          </div>

          {showFlagshipNav && (
            <div className="flex flex-col gap-1 w-[94px] pl-1.5 border-l border-white/[0.1]">
              {FLAGSHIP_NAV_OPTIONS.map((opt) => {
                const active = flagshipNavMode === opt.mode;
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    disabled={!canNavCommand}
                    onClick={() => onSelectFlagshipNav?.(opt.mode)}
                    title={`${opt.label}: ${opt.description}`}
                    className={`${rowHeightClass} px-1.5 rounded-md border flex items-center justify-between gap-1 font-mono text-[10px] font-bold uppercase tracking-wider transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                      active
                        ? 'text-white'
                        : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/[0.1] text-slate-300'
                    }`}
                    style={
                      active
                        ? {
                            backgroundColor: `${opt.accentHex}2e`,
                            borderColor: `${opt.accentHex}d9`,
                            boxShadow: `0 0 12px ${opt.accentHex}38`,
                          }
                        : undefined
                    }
                  >
                    <span className="truncate">{opt.label}</span>
                    <span className="flex items-center gap-1 shrink-0">
                      <span className="text-[8px] font-mono text-slate-400">{opt.hotkey}</span>
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: active ? opt.accentHex : 'rgba(148,163,184,0.35)',
                        }}
                      />
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }
);
