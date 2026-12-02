// src/components/spacePiratesArena/ArenaLobbyView.tsx
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSettingsStore } from '../../config/settingsStore';
import {
  SPAConnectionStatus,
  SPAHudState,
} from '../../hooks/useSpacePiratesArenaSocket';
import {
  AIDifficulty,
  SPASeatSnapshot,
  SeatKind,
} from '../../parsers/spacePiratesArenaCodec';
import { MapDefinition } from '../../services/mapService';
import {
  LoreAISnapshot,
  SPAAICommander,
  SPAConfigSnapshot,
  SPAPlayerLoadout,
  SPARoomSummary,
  fetchSPARooms,
} from '../../services/spaService';
import { ARENA_SEAT_COLORS } from './ArenaViewport';
import { ArenaDockingCard } from './ArenaDockingCard';
import {
  IconBook,
  IconCheck,
  IconClose,
  IconCrown,
  IconMap,
  IconRefresh,
} from '../common/TacticalIcons';

export interface ArenaLobbyViewProps {
  playerId: number;
  config: SPAConfigSnapshot;
  loadouts: SPAPlayerLoadout[];
  starterDefault?: SPAPlayerLoadout | null;
  arenaMaps: MapDefinition[];
  loreAI: LoreAISnapshot | null;
  selectedLoadoutSlot: number;
  onSelectLoadoutSlot: (slot: number) => void;
  onLoadoutSaved: (saved: SPAPlayerLoadout) => void;
  roomId: string;
  matchMode: 'pve' | 'pvp';
  status: SPAConnectionStatus;
  hud: SPAHudState;
  mySeat: SPASeatSnapshot | null;
  isHost: boolean;
  onJoinSeat: (seatIndex: number) => void;
  onLeaveSeat: () => void;
  onConfigureSeat: (
    seatIndex: number,
    kind: SeatKind,
    difficulty?: AIDifficulty,
    presetKey?: string,
    aiCommanderId?: number
  ) => void;
  onSetMap?: (mapId: number) => void;
  onOpenMapPicker?: () => void;
  onOpenRules?: () => void;
  onOpenAdmin?: () => void;
  onCreateRoom?: (mode: 'pve' | 'pvp') => Promise<void>;
  onJoinRoom?: (roomId: string, mode: 'pve' | 'pvp') => void;
  onStartMatch: () => void;
  onExitToMenu: () => void;
}

const SEAT_CORNERS = ['NW · Seat 1', 'NE · Seat 2', 'SW · Seat 3', 'SE · Seat 4'];
const AI_DIFFICULTY_OPTIONS: Array<{ val: AIDifficulty; label: string }> = [
  { val: AIDifficulty.Recruit, label: 'Recruit' },
  { val: AIDifficulty.Tactician, label: 'Tactician' },
  { val: AIDifficulty.Corsair, label: 'Corsair' },
];

export const ArenaLobbyView: React.FC<ArenaLobbyViewProps> = ({
  playerId,
  config,
  loadouts,
  starterDefault,
  arenaMaps,
  loreAI,
  selectedLoadoutSlot,
  onSelectLoadoutSlot,
  onLoadoutSaved,
  roomId,
  matchMode,
  status,
  hud,
  mySeat,
  isHost,
  onJoinSeat,
  onLeaveSeat,
  onConfigureSeat,
  onOpenMapPicker,
  onOpenRules,
  onOpenAdmin,
  onCreateRoom,
  onJoinRoom,
  onStartMatch,
  onExitToMenu,
}) => {
  const [commanderPickerSeatIdx, setCommanderPickerSeatIdx] = useState<number | null>(null);
  const [roomBrowserOpen, setRoomBrowserOpen] = useState<boolean>(false);
  const [openRooms, setOpenRooms] = useState<SPARoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState<boolean>(false);
  const [roomBusy, setRoomBusy] = useState<boolean>(false);

  const audioMuted = useSettingsStore((s) => s.audioMuted);
  const setSetting = useSettingsStore((s) => s.setSetting);

  const loadOpenRooms = useCallback(async () => {
    setLoadingRooms(true);
    try {
      const list = await fetchSPARooms();
      setOpenRooms(list);
    } catch {
      setOpenRooms([]);
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  useEffect(() => {
    if (!roomBrowserOpen) return;
    loadOpenRooms();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRoomBrowserOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [roomBrowserOpen, loadOpenRooms]);

  useEffect(() => {
    if (commanderPickerSeatIdx === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCommanderPickerSeatIdx(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commanderPickerSeatIdx]);

  const enabledCommanders = useMemo<SPAAICommander[]>(
    () => (loreAI?.commanders || []).filter((c) => c.isEnabled),
    [loreAI]
  );

  const commanderById = useMemo(() => {
    const map = new Map<number, SPAAICommander>();
    for (const c of enabledCommanders) map.set(c.commanderId, c);
    return map;
  }, [enabledCommanders]);

  const selectedMap = useMemo(
    () => arenaMaps.find((m) => m.id === hud.mapId) || null,
    [arenaMaps, hud.mapId]
  );

  const hasValidArenaMap = Boolean(selectedMap);
  const readySeatCount = hud.seats.filter(
    (s) => s.occupied && (s.kind !== SeatKind.AI || s.aiCommanderId > 0)
  ).length;
  const hasUnassignedAI = hud.seats.some(
    (s) => s.kind === SeatKind.AI && s.aiCommanderId <= 0
  );
  const hasAnyHumanSeated = hud.seats.some((s) => s.occupied && s.kind === SeatKind.Human);
  const canManageSeats = isHost || !hasAnyHumanSeated;
  const minPlayers = Math.max(1, config.ruleset.minPlayersToStart || 2);
  const canStart =
    isHost &&
    hasValidArenaMap &&
    !hasUnassignedAI &&
    readySeatCount >= minPlayers &&
    status === 'connected';

  const startBlockers = useMemo<string[]>(() => {
    const reasons: string[] = [];
    if (status !== 'connected') reasons.push('Connecting to Arena server');
    if (!mySeat) reasons.push('Take a seat');
    else if (!isHost) reasons.push('Waiting for Host');
    if (!hasValidArenaMap) reasons.push('Choose an Arena map');
    if (hasUnassignedAI) reasons.push('Assign AI Commander to every AI seat');
    if (readySeatCount < minPlayers) {
      reasons.push(`Need at least ${minPlayers} ready commanders (${readySeatCount}/${minPlayers})`);
    }
    return reasons;
  }, [status, mySeat, isHost, hasValidArenaMap, hasUnassignedAI, readySeatCount, minPlayers]);

  const pickerSeat =
    commanderPickerSeatIdx !== null ? hud.seats[commanderPickerSeatIdx] || null : null;

  return (
    <div className="fixed inset-0 w-screen h-screen bg-[#050811] text-slate-100 flex flex-col overflow-hidden select-none">
      {/* Header */}
      <header className="shrink-0 px-6 py-3.5 bg-[#070b15]/90 border-b border-white/[0.08] flex items-center justify-between gap-4">
        <div>
          <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-cyan-300">
            Dollar Capital Economy · First to ${config.ruleset.maxResourceMeter.toLocaleString()}
          </div>
          <h1 className="font-display text-2xl font-bold uppercase tracking-[0.12em] text-white">
            Space Pirate&apos;s Arena
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(onCreateRoom || onJoinRoom) && (
            <button
              type="button"
              onClick={() => setRoomBrowserOpen(true)}
              className="px-3 py-2 rounded-xl bg-emerald-500/14 hover:bg-emerald-500/24 border border-emerald-400/40 text-emerald-200 text-xs font-semibold uppercase cursor-pointer transition"
            >
              PvE / PvP Rooms
            </button>
          )}

          {onOpenRules && (
            <button
              type="button"
              onClick={onOpenRules}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-cyan-500/12 hover:bg-cyan-500/24 border border-cyan-400/35 text-cyan-200 text-xs font-semibold uppercase cursor-pointer transition"
            >
              <IconBook size={13} />
              <span className="hidden sm:inline">Field Manual</span>
            </button>
          )}

          {onOpenAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/14 hover:bg-amber-500/24 border border-amber-400/40 text-amber-200 text-xs font-semibold uppercase cursor-pointer transition"
            >
              <IconCrown size={13} />
              <span className="hidden sm:inline">Admin</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSetting('audioMuted', !audioMuted)}
            className={`px-3 py-2 rounded-xl border text-xs font-mono uppercase cursor-pointer transition ${
              audioMuted
                ? 'bg-rose-500/14 border-rose-400/40 text-rose-200'
                : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/10 text-slate-300'
            }`}
          >
            {audioMuted ? 'Muted' : 'SFX'}
          </button>

          <button
            type="button"
            onClick={onExitToMenu}
            className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold uppercase cursor-pointer transition"
          >
            Main Menu
          </button>
        </div>
      </header>

      <main className="flex-1 min-h-0 overflow-y-auto p-6">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Card: 4-Corner Seat Setup */}
          <div className="lg:col-span-5 p-5 rounded-2xl bg-white/[0.03] border border-white/[0.08] flex flex-col justify-between gap-5">
            <div>
              <div className="flex items-center justify-between mb-4">
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    Active Room · {matchMode.toUpperCase()} · {status}
                  </span>
                  <h2 className="font-display text-xl font-bold uppercase tracking-wider text-white">
                    {roomId || 'Connecting...'}
                  </h2>
                </div>
                <div className="text-xs font-mono text-slate-300">
                  Seats Ready: <strong className="text-cyan-300">{readySeatCount}</strong> / 4
                </div>
              </div>

              {/* Arena Map Selection Bar */}
              <div
                className={`mb-4 p-3 rounded-xl bg-[#070c18]/90 border flex items-center justify-between gap-3 ${
                  hasValidArenaMap ? 'border-cyan-400/35' : 'border-amber-400/45'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider">
                    <IconMap
                      size={12}
                      className={hasValidArenaMap ? 'text-cyan-300' : 'text-amber-300'}
                    />
                    <span className={hasValidArenaMap ? 'text-cyan-300' : 'text-amber-300'}>
                      Arena Map
                    </span>
                  </div>
                  {selectedMap ? (
                    <>
                      <div className="text-sm font-display font-bold uppercase tracking-wide text-white truncate mt-0.5">
                        {selectedMap.name}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400">
                        {Math.round(selectedMap.width)}×{Math.round(selectedMap.height)} ·{' '}
                        <strong className="text-amber-300">
                          {selectedMap.placementCount ?? 0}
                        </strong>{' '}
                        Landmarks · Max{' '}
                        <strong className="text-sky-300">
                          {selectedMap.maxFloatingObjects ?? 0}
                        </strong>{' '}
                        Floaters
                      </div>
                    </>
                  ) : (
                    <div className="text-xs font-mono font-bold text-amber-300 mt-0.5">
                      No Arena Map Selected — Choose Map Required
                    </div>
                  )}
                </div>

                {canManageSeats && onOpenMapPicker && (
                  <button
                    type="button"
                    onClick={onOpenMapPicker}
                    className="px-3 py-2 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/45 text-cyan-200 font-display text-xs font-bold uppercase tracking-wider cursor-pointer transition shrink-0"
                  >
                    {selectedMap ? 'Change Map' : 'Choose Map'}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {SEAT_CORNERS.map((label, idx) => {
                  const seat = hud.seats[idx];
                  const color = ARENA_SEAT_COLORS[idx];
                  const isMe =
                    !!seat?.occupied &&
                    seat.kind === SeatKind.Human &&
                    seat.playerId === playerId;
                  const canConfigure =
                    canManageSeats && !(seat?.occupied && seat.kind === SeatKind.Human);
                  const canClear =
                    canManageSeats && !isMe && (!!seat?.occupied || seat?.kind === SeatKind.Closed);
                  const assignedCmd =
                    seat?.kind === SeatKind.AI && seat.aiCommanderId > 0
                      ? commanderById.get(seat.aiCommanderId) || null
                      : null;
                  const isUnassignedAI = seat?.kind === SeatKind.AI && seat.aiCommanderId <= 0;
                  const isSeatReady = !!seat?.occupied && !isUnassignedAI;

                  return (
                    <div
                      key={idx}
                      className="p-4 rounded-xl bg-[#070c18]/90 border flex flex-col gap-3"
                      style={{
                        borderColor: isSeatReady
                          ? `${color}88`
                          : isUnassignedAI
                          ? 'rgba(251,191,36,0.4)'
                          : 'rgba(255,255,255,0.09)',
                      }}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{
                              backgroundColor: isSeatReady
                                ? color
                                : isUnassignedAI
                                ? '#f59e0b'
                                : '#475569',
                            }}
                          />
                          <span className="font-mono text-xs font-bold uppercase text-slate-300">
                            {label}
                          </span>
                        </div>
                        {isMe && (
                          <span
                            className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold text-slate-950"
                            style={{ backgroundColor: color }}
                          >
                            YOU{isHost ? ' · HOST' : ''}
                          </span>
                        )}
                      </div>

                      <div
                        className={`text-sm font-display font-bold truncate ${
                          isUnassignedAI ? 'text-amber-300' : 'text-white'
                        }`}
                      >
                        {seat?.kind === SeatKind.AI
                          ? assignedCmd
                            ? `${assignedCmd.rankAbbr ? `${assignedCmd.rankAbbr} ` : ''}${
                                assignedCmd.name
                              }`
                            : seat.aiCommanderId > 0
                            ? seat.username
                            : 'No AI Commander Selected'
                          : seat?.occupied
                          ? seat.username
                          : seat?.kind === SeatKind.Human
                          ? 'Open Human Slot'
                          : 'Closed Corner'}
                      </div>

                      {!mySeat && seat && !seat.occupied && seat.kind === SeatKind.Human && (
                        <button
                          type="button"
                          onClick={() => onJoinSeat(idx)}
                          className="px-3 py-1.5 rounded-lg font-display text-xs font-bold uppercase text-slate-950 cursor-pointer"
                          style={{ backgroundColor: color }}
                        >
                          Take Seat
                        </button>
                      )}

                      {isMe && (
                        <button
                          type="button"
                          onClick={onLeaveSeat}
                          className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-200 font-display text-xs font-bold uppercase tracking-wider cursor-pointer transition"
                        >
                          Leave Seat
                        </button>
                      )}

                      {canClear && (
                        <button
                          type="button"
                          onClick={() => onConfigureSeat(idx, SeatKind.Human)}
                          className="px-3 py-1.5 rounded-lg bg-slate-800/80 hover:bg-rose-500/20 border border-white/10 hover:border-rose-400/40 text-slate-300 hover:text-rose-200 font-display text-xs font-bold uppercase tracking-wider cursor-pointer transition"
                        >
                          Clear Seat
                        </button>
                      )}

                      {canConfigure && seat && (
                        <div className="flex flex-col gap-2 pt-2 border-t border-white/[0.07]">
                          <div className="grid grid-cols-3 gap-1">
                            {(
                              [
                                { k: SeatKind.Human, l: 'Human' },
                                { k: SeatKind.AI, l: 'AI Bot' },
                                { k: SeatKind.Closed, l: 'Closed' },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.l}
                                type="button"
                                onClick={() =>
                                  onConfigureSeat(
                                    idx,
                                    opt.k,
                                    undefined,
                                    '',
                                    opt.k === SeatKind.AI ? seat.aiCommanderId : 0
                                  )
                                }
                                className={`py-1 rounded text-[10px] font-mono font-bold uppercase cursor-pointer border ${
                                  seat.kind === opt.k
                                    ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                                    : 'bg-white/[0.03] border-white/10 text-slate-400'
                                }`}
                              >
                                {opt.l}
                              </button>
                            ))}
                          </div>

                          {seat.kind === SeatKind.AI && (
                            <div className="flex flex-col gap-1.5">
                              {/* DB-scaled AI Difficulty selector */}
                              <div className="grid grid-cols-3 gap-1">
                                {AI_DIFFICULTY_OPTIONS.map((opt) => (
                                  <button
                                    key={opt.label}
                                    type="button"
                                    onClick={() =>
                                      onConfigureSeat(
                                        idx,
                                        SeatKind.AI,
                                        opt.val,
                                        seat.aiPresetKey,
                                        seat.aiCommanderId
                                      )
                                    }
                                    className={`py-0.5 rounded text-[9px] font-mono uppercase cursor-pointer border ${
                                      seat.aiDifficulty === opt.val
                                        ? 'bg-amber-500/25 border-amber-400/70 text-amber-200 font-bold'
                                        : 'bg-white/[0.02] border-white/[0.08] text-slate-400 hover:text-slate-200'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>

                              {assignedCmd ? (
                                <div className="p-2 rounded-lg bg-[#040814]/80 border border-cyan-400/30 flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="text-[11px] font-display font-bold uppercase text-white truncate">
                                      {assignedCmd.rankAbbr ? `${assignedCmd.rankAbbr} ` : ''}
                                      {assignedCmd.name}
                                    </div>
                                    <div className="text-[9px] font-mono text-amber-300 truncate">
                                      {assignedCmd.navyName || 'Unassigned Navy'}
                                      {assignedCmd.planetName
                                        ? ` · ${assignedCmd.planetName}`
                                        : ''}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => setCommanderPickerSeatIdx(idx)}
                                      className="px-2 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 text-cyan-200 text-[9px] font-mono font-bold uppercase cursor-pointer"
                                    >
                                      Swap
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onConfigureSeat(idx, SeatKind.AI, undefined, '', 0)
                                      }
                                      className="px-1.5 py-1 rounded bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-slate-400 text-[9px] font-mono uppercase cursor-pointer"
                                      title="Clear AI Commander"
                                    >
                                      ✕
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setCommanderPickerSeatIdx(idx)}
                                    className="w-full py-1.5 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-200 font-display text-[11px] font-bold uppercase tracking-wider cursor-pointer transition"
                                  >
                                    Choose AI Commander
                                  </button>
                                  {enabledCommanders.length === 0 && (
                                    <div className="text-[10px] font-mono text-slate-400 text-center">
                                      No AI commanders seeded yet
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                          )}

                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="pt-4 border-t border-white/[0.08] flex flex-col gap-2.5">
              {!canStart && startBlockers.length > 0 && (
                <div className="px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-400/35 text-[11px] font-mono text-amber-200">
                  To launch: {startBlockers.join(' · ')}
                </div>
              )}
              <div className="flex items-center justify-between gap-4">
                <div className="text-xs text-slate-400">
                  Start with{' '}
                  <strong className="text-amber-300">
                    ${config.ruleset.startingResource.toLocaleString()}
                  </strong>
                  . Harvest nodes &amp; steal enemy cargo pods. First to{' '}
                  <strong className="text-amber-300">
                    ${config.ruleset.maxResourceMeter.toLocaleString()}
                  </strong>{' '}
                  or last base standing wins.
                </div>
                <button
                  type="button"
                  disabled={!canStart}
                  onClick={onStartMatch}
                  className="px-6 py-3 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:brightness-110 disabled:opacity-35 text-slate-950 font-display text-sm font-bold uppercase tracking-[0.14em] cursor-pointer transition shrink-0"
                >
                  {isHost ? 'Launch Arena Match' : 'Waiting for Host...'}
                </button>
              </div>
            </div>
          </div>

          {/* Right Card: Fleet Docking Card */}
          <div className="lg:col-span-7">
            <ArenaDockingCard
              config={config}
              loadouts={loadouts}
              starterDefault={starterDefault}
              selectedSlot={selectedLoadoutSlot}
              onSelectSlot={onSelectLoadoutSlot}
              onSaved={onLoadoutSaved}
            />
          </div>
        </div>
      </main>

      {/* AI Naval Commander Picker Modal */}
      {commanderPickerSeatIdx !== null &&
        pickerSeat &&
        createPortal(
          <div
            onClick={() => setCommanderPickerSeatIdx(null)}
            className="fixed inset-0 z-50 bg-[#03060d]/82 backdrop-blur-md flex items-center justify-center p-4 select-none"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-3xl max-h-[82vh] glass-panel-elevated tactical-corners rounded-2xl flex flex-col overflow-hidden animate-menu-in"
            >
              <div className="shrink-0 px-5 py-3.5 bg-[#070b15]/92 border-b border-white/[0.08] flex items-center justify-between gap-3">
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-[0.16em] text-amber-300 block">
                    {SEAT_CORNERS[commanderPickerSeatIdx]} · Lore Naval Roster
                  </span>
                  <h3 className="font-display text-lg font-bold uppercase tracking-wider text-white">
                    Select AI Naval Commander
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setCommanderPickerSeatIdx(null)}
                  aria-label="Close Commander Picker"
                  className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-rose-500/25 border border-white/10 text-slate-300 hover:text-rose-100 cursor-pointer transition"
                >
                  <IconClose size={14} />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto casino-scroll casino-scroll-panel p-5">
                {enabledCommanders.length === 0 ? (
                  <div className="py-12 px-4 text-center rounded-xl bg-[#070c18]/75 border border-white/[0.08]">
                    <div className="font-display text-sm font-bold uppercase tracking-wider text-amber-300">
                      No AI Naval Commanders Available
                    </div>
                    <p className="text-xs font-mono text-slate-400 mt-1.5 max-w-md mx-auto">
                      Seed or create enabled AI Naval Commanders in Admin &rarr; Canon Lore &amp; AI
                      to assign them to AI seats.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {enabledCommanders.map((cmd) => {
                      const isSelected = pickerSeat.aiCommanderId === cmd.commanderId;
                      const squadCount = (cmd.squads || []).filter((s) => s.units.length >= 2).length;
                      const accent = cmd.navyAccentColor || '#38bdf8';

                      return (
                        <button
                          key={cmd.commanderId}
                          type="button"
                          onClick={() => {
                            onConfigureSeat(
                              commanderPickerSeatIdx,
                              SeatKind.AI,
                              pickerSeat.aiDifficulty,
                              '',
                              cmd.commanderId
                            );
                            setCommanderPickerSeatIdx(null);
                          }}
                          className={`text-left p-4 rounded-xl border transition flex flex-col justify-between gap-2.5 cursor-pointer ${
                            isSelected
                              ? 'bg-cyan-500/14 border-cyan-400 shadow-[0_0_24px_rgba(34,211,238,0.18)]'
                              : 'bg-[#070c18]/85 border-white/[0.08] hover:border-amber-400/60'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span
                                className="text-[10px] font-mono font-bold uppercase"
                                style={{ color: accent }}
                              >
                                {cmd.rankTitle || 'Commander'}
                              </span>
                              {isSelected && (
                                <span className="inline-flex items-center gap-1 text-[9px] font-mono font-bold text-cyan-300">
                                  <IconCheck size={11} /> ASSIGNED
                                </span>
                              )}
                            </div>
                            <div className="font-display text-base font-bold uppercase text-white">
                              {cmd.rankAbbr ? `${cmd.rankAbbr} ` : ''}
                              {cmd.name}
                              {cmd.callsign ? (
                                <span className="ml-1.5 text-xs font-mono text-amber-300">
                                  &ldquo;{cmd.callsign}&rdquo;
                                </span>
                              ) : null}
                            </div>
                            <div className="text-[11px] font-mono text-slate-300 mt-0.5">
                              {cmd.navyName || 'Independent Fleet'}
                              {cmd.nationName ? ` · ${cmd.nationName}` : ''}
                              {cmd.planetName ? ` (${cmd.planetName})` : ''}
                            </div>
                            {cmd.bio && (
                              <p className="text-xs text-slate-400 mt-1.5 line-clamp-2 leading-relaxed">
                                {cmd.bio}
                              </p>
                            )}
                          </div>

                          <div className="pt-2 border-t border-white/[0.07] flex items-center justify-between text-[10px] font-mono text-slate-400">
                            <span>{squadCount} Docked Squads</span>
                            <span className="text-cyan-300 uppercase">
                              {cmd.deployProfile?.openingDoctrine || 'balanced'}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* PvE / PvP Room Browser Modal */}
      {roomBrowserOpen &&
        createPortal(
          <div
            onClick={() => setRoomBrowserOpen(false)}
            className="fixed inset-0 z-50 bg-[#03060d]/82 backdrop-blur-md flex items-center justify-center p-4 select-none"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl max-h-[80vh] glass-panel-elevated tactical-corners rounded-2xl flex flex-col overflow-hidden animate-menu-in"
            >
              <div className="shrink-0 px-5 py-3.5 bg-[#070b15]/92 border-b border-white/[0.08] flex items-center justify-between gap-3">
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-[0.16em] text-emerald-300 block">
                    Current Room: {roomId} ({matchMode.toUpperCase()})
                  </span>
                  <h3 className="font-display text-lg font-bold uppercase tracking-wider text-white">
                    PvE &amp; PvP Arena Rooms
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={loadOpenRooms}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-mono text-slate-300 cursor-pointer"
                  >
                    <IconRefresh size={11} className={loadingRooms ? 'animate-spin' : ''} />
                    <span>Refresh</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRoomBrowserOpen(false)}
                    className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-rose-500/25 border border-white/10 text-slate-300 cursor-pointer"
                  >
                    <IconClose size={14} />
                  </button>
                </div>
              </div>

              <div className="p-5 flex flex-col gap-4 overflow-y-auto casino-scroll">
                {onCreateRoom && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={roomBusy}
                      onClick={async () => {
                        setRoomBusy(true);
                        try {
                          await onCreateRoom('pve');
                          setRoomBrowserOpen(false);
                        } finally {
                          setRoomBusy(false);
                        }
                      }}
                      className="p-3.5 rounded-xl bg-cyan-500/12 hover:bg-cyan-500/22 border border-cyan-400/40 text-left cursor-pointer transition"
                    >
                      <div className="font-display text-sm font-bold uppercase text-cyan-200">
                        New Solo / PvE Room
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Private room with instant rematch &amp; custom AI Naval Commanders.
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={roomBusy}
                      onClick={async () => {
                        setRoomBusy(true);
                        try {
                          await onCreateRoom('pvp');
                          setRoomBrowserOpen(false);
                        } finally {
                          setRoomBusy(false);
                        }
                      }}
                      className="p-3.5 rounded-xl bg-emerald-500/12 hover:bg-emerald-500/22 border border-emerald-400/40 text-left cursor-pointer transition"
                    >
                      <div className="font-display text-sm font-bold uppercase text-emerald-200">
                        Host Public PvP Room
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Listed below so LAN/online commanders can join open human seats.
                      </div>
                    </button>
                  </div>
                )}

                <div className="flex flex-col gap-2">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    Open PvP Lobbies ({openRooms.length})
                  </div>
                  {loadingRooms ? (
                    <div className="py-8 text-center text-xs font-mono text-slate-400">
                      Scanning active PvP lobbies...
                    </div>
                  ) : openRooms.length === 0 ? (
                    <div className="py-8 text-center rounded-xl bg-[#040814]/65 border border-dashed border-white/10 text-xs font-mono text-slate-500">
                      No open PvP lobbies right now. Host one above to invite commanders!
                    </div>
                  ) : (
                    openRooms.map((rm) => {
                      const isCurrent = rm.roomId === roomId;
                      return (
                        <div
                          key={rm.roomId}
                          className="px-3.5 py-2.5 rounded-xl bg-[#040814]/75 border border-white/[0.08] flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="font-display text-sm font-bold uppercase text-white flex items-center gap-2">
                              <span>{rm.roomId}</span>
                              {isCurrent && (
                                <span className="px-1.5 py-0.25 rounded bg-cyan-500/20 text-cyan-200 text-[9px] font-mono">
                                  CURRENT
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400">
                              Host: <strong className="text-slate-200">{rm.hostUsername || 'Open'}</strong>{' '}
                              · {rm.humanCount} Human · {rm.aiCount} AI ·{' '}
                              <strong className="text-emerald-300">{rm.openSlots} open</strong>
                            </div>
                          </div>
                          {onJoinRoom && !isCurrent && (
                            <button
                              type="button"
                              onClick={() => {
                                onJoinRoom(rm.roomId, 'pvp');
                                setRoomBrowserOpen(false);
                              }}
                              className="px-3.5 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display text-xs font-bold uppercase tracking-wider cursor-pointer"
                            >
                              Join
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
