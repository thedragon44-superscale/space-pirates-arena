// src/components/spacePiratesArena/ArenaDeployDeck.tsx
import React, { useEffect, useRef } from 'react';
import { ARENA_SEAT_COLORS } from '../../config/arenaSeats';
import { useSettingsStore } from '../../config/settingsStore';
import {
  SPAConnectionStatus,
  SPAHudState,
} from '../../hooks/useSpacePiratesArenaSocket';
import { MatchPhase, SPASeatSnapshot } from '../../parsers/spacePiratesArenaCodec';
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
import { getUnitSpriteUrl } from '../../utils/unitFormatting';
import { IconBook, IconShield, IconSliders } from '../common/TacticalIcons';

export interface ArenaDeployDeckProps {
  status: SPAConnectionStatus;
  hud: SPAHudState;
  mySeat: SPASeatSnapshot | null;
  config: SPAConfigSnapshot | null;
  activeLoadout: SPAPlayerLoadout | null;
  onDeploySquad: (compId: number) => void;
  onOpenRules: () => void;
  onOpenMenu: () => void;
}

export const ArenaDeployDeck: React.FC<ArenaDeployDeckProps> = React.memo(({
  status,
  hud,
  mySeat,
  config,
  activeLoadout,
  onDeploySquad,
  onOpenRules,
  onOpenMenu,
}) => {
  const audioMuted = useSettingsStore((s) => s.audioMuted);
  const matchDialogueEnabled = useSettingsStore((s) => s.matchDialogueEnabled);
  const setSetting = useSettingsStore((s) => s.setSetting);

  const seatColor = mySeat ? ARENA_SEAT_COLORS[mySeat.seatIndex] || '#22d3ee' : '#64748b';
  const canCommand =
    status === 'connected' &&
    hud.phase === MatchPhase.Active &&
    !!mySeat &&
    !mySeat.eliminated &&
    mySeat.baseAlive;

  const resCurrent = mySeat?.resourceCurrent ?? 0;
  const resMax = mySeat?.resourceMax || hud.maxResourceMeter || 5000;
  const resPct = resMax > 0 ? Math.min(100, Math.round((resCurrent / resMax) * 100)) : 0;
  const shipCount = mySeat?.activeUnitCount ?? 0;
  const shipCap = hud.maxActiveUnitsPerSeat || 40;
  const atShipCap = shipCount >= shipCap;

  // Keep latest combat values in a ref so window keydown listener is never re-bound on capital ticks
  const hotkeyRef = useRef({
    canCommand,
    activeLoadout,
    config,
    resCurrent,
    shipCount,
    shipCap,
    onDeploySquad,
  });
  hotkeyRef.current = {
    canCommand,
    activeLoadout,
    config,
    resCurrent,
    shipCount,
    shipCap,
    onDeploySquad,
  };

  // Squad-only hotkeys: 1–4 (Battalion I) and 5–8 (Battalion II)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const st = hotkeyRef.current;
      if (!st.canCommand || !st.activeLoadout) return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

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

  const hasTimeLimit = hud.matchTimeRemainingSec >= 0;
  const displaySec = hasTimeLimit
    ? Math.max(0, Math.ceil(hud.matchTimeRemainingSec))
    : Math.floor(hud.elapsedTicks / 60);
  const mins = Math.floor(displaySec / 60);
  const secs = displaySec % 60;
  const timerStr = `${mins}:${secs < 10 ? `0${secs}` : secs}`;
  const timerUrgent = hasTimeLimit && displaySec <= 30;

  const renderSquadStack = (slotIds: readonly number[], battalionLabel: string, isBlackBordered: boolean) => (
    <div className="flex-1 min-w-0 flex flex-col gap-1">
      <div className="flex items-center justify-between px-1">
        <span className="text-[9px] font-mono font-bold uppercase tracking-[0.14em] text-slate-400">
          {battalionLabel}
        </span>
        <span className="text-[8px] font-mono uppercase text-slate-500">
          {isBlackBordered ? 'Keys 5–8' : 'Keys 1–4'}
        </span>
      </div>
      {slotIds.map((slotNum) => {
        const sq = activeLoadout?.squads.find((s) => s.id === slotNum);
        const color = SQUAD_COLORS[slotNum] || SQUAD_COLORS[0];

        if (!sq || sq.units.length === 0) {
          return (
            <div
              key={slotNum}
              className={`h-8 px-2.5 rounded-lg bg-white/[0.02] opacity-40 flex items-center justify-between gap-2 text-[10px] font-mono ${
                isBlackBordered
                  ? 'border-2 border-black ring-1 ring-white/10'
                  : 'border border-dashed border-white/[0.09]'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-5 h-5 rounded flex items-center justify-center text-[10px] font-extrabold text-slate-950 shrink-0 ${
                    isBlackBordered ? 'border-2 border-black ring-1 ring-white/30' : ''
                  }`}
                  style={{ backgroundColor: `${color.hex}66` }}
                >
                  {slotNum}
                </span>
                <span className="text-slate-500 truncate">Squad {slotNum} · Empty</span>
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
            className={`h-8 px-2.5 rounded-lg flex items-center justify-between gap-2 transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed hover:brightness-125 ${
              isBlackBordered
                ? 'border-2 border-black ring-1'
                : 'border'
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
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`w-5 h-5 rounded flex items-center justify-center text-[10px] font-mono font-extrabold text-slate-950 shrink-0 ${
                  isBlackBordered ? 'border-2 border-black ring-1 ring-white/45' : ''
                }`}
                style={{ backgroundColor: color.hex }}
              >
                {slotNum}
              </span>
              <span className="font-display text-xs font-bold uppercase tracking-wide text-white truncate">
                {sq.name}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* Compact squad ship roster silhouettes */}
              <div className="hidden sm:flex items-center gap-0.5">
                {sq.units.map((cls, i) => {
                  const sprite = getUnitSpriteUrl(cls);
                  return sprite ? (
                    <img
                      key={`${cls}-${i}`}
                      src={sprite}
                      alt={cls}
                      className="w-4 h-4 object-contain opacity-90"
                      draggable={false}
                    />
                  ) : (
                    <IconShield key={`${cls}-${i}`} size={11} className="text-cyan-300" />
                  );
                })}
              </div>
              <span className="font-mono text-[11px] font-bold text-amber-300 min-w-[44px] text-right">
                ${cost}
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="relative w-full shrink-0 bg-[#070b15]/96 border-t border-white/[0.09] px-4 py-2 text-slate-100 select-none z-30 shadow-[0_-12px_36px_rgba(0,0,0,0.55)]">
      <div className="pointer-events-none absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-cyan-400/35 via-amber-400/40 to-cyan-400/35" />

      {/* Pinned Top Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-1.5">
        <div className="flex items-center gap-2.5 text-[11px] font-mono">
          <span
            className={`inline-block w-2 h-2 rounded-full ${
              status === 'connected' ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
            }`}
          />
          <span className="uppercase text-slate-300 font-semibold">
            {hud.roomId} · {hud.matchMode.toUpperCase()}
          </span>
          {hud.roundNumber > 0 && (
            <span className="px-1.5 py-0.25 rounded bg-cyan-500/15 border border-cyan-400/35 text-cyan-200 text-[10px] font-bold">
              R{hud.roundNumber}
            </span>
          )}
          <span className="text-slate-600">|</span>
          <span
            className={`font-bold ${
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
          <span className="text-slate-600">|</span>
          <span className={atShipCap ? 'text-amber-300 font-bold' : 'text-slate-300'}>
            Fleet: <strong className={atShipCap ? 'text-amber-300' : 'text-white'}>{shipCount}</strong>/{shipCap}
          </span>
        </div>

        {mySeat ? (
          <div className="flex-1 max-w-xl flex items-center gap-2.5">
            <span className="text-[10px] font-mono font-bold uppercase tracking-[0.14em] text-amber-300 shrink-0">
              Victory Meter
            </span>
            <div className="flex-1 h-2.5 rounded-full bg-[#040814] border border-white/10 overflow-hidden p-[1px]">
              <div
                className="h-full rounded-full transition-all duration-150"
                style={{
                  width: `${resPct}%`,
                  background:
                    resPct >= 75
                      ? 'linear-gradient(90deg, #facc15, #f97316)'
                      : `linear-gradient(90deg, ${seatColor}, #38bdf8)`,
                }}
              />
            </div>
            <span className="text-xs font-mono font-bold text-amber-300 shrink-0 min-w-[132px] text-right">
              ${resCurrent.toLocaleString()} / ${resMax.toLocaleString()}
              {mySeat.inTransitCargo > 0 && (
                <span className="text-emerald-300 ml-1">
                  (+${mySeat.inTransitCargo.toLocaleString()})
                </span>
              )}
            </span>
          </div>
        ) : (
          <div className="flex-1 max-w-xl flex items-center justify-center">
            <span className="px-3 py-0.5 rounded-full bg-violet-500/15 border border-violet-400/40 text-violet-200 text-[10px] font-mono font-bold uppercase tracking-[0.16em]">
              Observer Mode · All-Bot Showcase
            </span>
          </div>
        )}

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSetting('matchDialogueEnabled', !matchDialogueEnabled)}
            title={
              matchDialogueEnabled
                ? 'Disable Mid-Battle Dialogue & Comms Voice'
                : 'Enable Mid-Battle Dialogue & Comms Voice'
            }
            className={`px-2 py-1 rounded-lg border text-[10px] font-mono font-semibold uppercase cursor-pointer transition ${
              matchDialogueEnabled
                ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/40 text-emerald-200'
                : 'bg-slate-800/80 hover:bg-slate-700/80 border-white/15 text-slate-400'
            }`}
          >
            {matchDialogueEnabled ? 'Comms On' : 'Comms Off'}
          </button>

          <button
            type="button"
            onClick={() => setSetting('audioMuted', !audioMuted)}
            title={audioMuted ? 'Unmute Audio' : 'Mute Audio'}
            className={`px-2 py-1 rounded-lg border text-[10px] font-mono font-semibold uppercase cursor-pointer transition ${
              audioMuted
                ? 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/10 text-slate-300'
            }`}
          >
            {audioMuted ? 'Muted' : 'SFX On'}
          </button>

          <button
            type="button"
            onClick={onOpenRules}
            title="Arena Field Manual & Roster"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-cyan-500/12 hover:bg-cyan-500/24 border border-cyan-400/35 text-cyan-200 text-[10px] font-semibold uppercase cursor-pointer transition"
          >
            <IconBook size={11} />
            <span className="hidden sm:inline">Manual</span>
          </button>

          <button
            type="button"
            onClick={onOpenMenu}
            title="Open Tactical Command Menu (Esc)"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] border border-white/15 text-slate-100 text-[10px] font-semibold uppercase tracking-wide cursor-pointer transition"
          >
            <IconSliders size={11} />
            <span>Menu (Esc)</span>
          </button>
        </div>
      </div>

      {/* Main Squad-Only Deck: Two 4-Stacks Side-by-Side (Battalion I [1–4] | Battalion II [5–8]) */}
      {mySeat && (
        <div className="max-w-4xl mx-auto grid grid-cols-2 gap-3">
          {renderSquadStack(BATTALION_1_SQUAD_IDS, 'Battalion I', false)}
          {renderSquadStack(BATTALION_2_SQUAD_IDS, 'Battalion II', true)}
        </div>
      )}
    </div>
  );
});
