// src/components/spacePiratesArena/ArenaLobbyView.tsx
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { CARDINAL_SEATS } from '../../config/arenaSeats';
import { useSettingsStore } from '../../config/settingsStore';
import {
  SPAConnectionStatus,
  SPAHudState,
} from '../../hooks/useSpacePiratesArenaSocket';
import {
  AIDifficulty,
  SPASeatSnapshot,
  SeatKind,
  SkirmishMode,
} from '../../parsers/spacePiratesArenaCodec';
import type { NarrativeCharacter } from '../../services/campaignService';
import { MapDefinition } from '../../services/mapService';
import {
  LoreAISnapshot,
  SPAAICommander,
  SPAConfigSnapshot,
  SPAPlayerLoadout,
  SPARoomSummary,
  fetchSPARooms,
} from '../../services/spaService';
import { resolveNarrativeMediaUrl } from '../../utils/mediaUrl';
import {
  IconBook,
  IconCheck,
  IconClose,
  IconCrown,
  IconMap,
  IconRefresh,
} from '../common/TacticalIcons';
import { ArenaDockingCard } from './ArenaDockingCard';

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
    aiCommanderId?: number,
    characterId?: number
  ) => void;
  onSetMap?: (mapId: number) => void;
  onSetSkirmishMode?: (mode: SkirmishMode) => void;
  onOpenMapPicker?: () => void;
  onOpenRules?: () => void;
  onOpenAdmin?: () => void;
  onCreateRoom?: (mode: 'pve' | 'pvp') => Promise<void>;
  onJoinRoom?: (roomId: string, mode: 'pve' | 'pvp') => void;
  onStartMatch: () => void;
  onExitToMenu: () => void;
}

interface RosterCharacterOption {
  key: string;
  displayName: string;
  subtitle: string;
  bio: string;
  accentColor: string;
  portraitUrl: string;
  characterId: number;
  commanderId: number;
  commander: SPAAICommander | null;
}

function getCharacterPortraitUrl(ch: NarrativeCharacter | null | undefined): string {
  if (!ch) return '';
  const neutral = ch.expressions?.find(
    (e) => e.expressionTag.toLowerCase() === 'neutral' && e.spritePath
  );
  if (neutral?.spritePath) return resolveNarrativeMediaUrl(neutral.spritePath);
  const first = ch.expressions?.find((e) => Boolean(e.spritePath));
  if (first?.spritePath) return resolveNarrativeMediaUrl(first.spritePath);
  if (ch.portraitBasePath) {
    return resolveNarrativeMediaUrl(`${ch.portraitBasePath.replace(/\/+$/, '')}/neutral.svg`);
  }
  return '';
}

function matchCharacterForCommander(
  cmd: SPAAICommander,
  characters: NarrativeCharacter[]
): NarrativeCharacter | null {
  const norm = cmd.name.trim().toLowerCase();
  const slug = norm.replace(/\s+/g, '_');
  const bySlug = characters.find((c) => c.slug.toLowerCase() === slug);
  if (bySlug) return bySlug;
  return characters.find((c) => c.name.toLowerCase().includes(norm)) || null;
}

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
  onSetSkirmishMode,
  onOpenMapPicker,
  onOpenRules,
  onOpenAdmin,
  onCreateRoom,
  onJoinRoom,
  onStartMatch,
  onExitToMenu,
}) => {
  const [characterPickerTarget, setCharacterPickerTarget] = useState<{
    seatIndex: number;
    targetKind: 'human' | 'ai';
  } | null>(null);
  const [roomBrowserOpen, setRoomBrowserOpen] = useState<boolean>(false);
  const [openRooms, setOpenRooms] = useState<SPARoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState<boolean>(false);
  const [roomBusy, setRoomBusy] = useState<boolean>(false);

  const audioMuted = useSettingsStore((s) => s.audioMuted);
  const matchDialogueEnabled = useSettingsStore((s) => s.matchDialogueEnabled);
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
    if (characterPickerTarget === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCharacterPickerTarget(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [characterPickerTarget]);

  const enabledCommanders = useMemo<SPAAICommander[]>(
    () => (loreAI?.commanders || []).filter((c) => c.isEnabled),
    [loreAI]
  );

  const narrativeCharacters = useMemo<NarrativeCharacter[]>(
    () => loreAI?.characters || [],
    [loreAI]
  );

  const commanderById = useMemo(() => {
    const map = new Map<number, SPAAICommander>();
    for (const c of enabledCommanders) map.set(c.commanderId, c);
    return map;
  }, [enabledCommanders]);

  const characterById = useMemo(() => {
    const map = new Map<number, NarrativeCharacter>();
    for (const c of narrativeCharacters) map.set(c.id, c);
    return map;
  }, [narrativeCharacters]);

  const aiRosterOptions = useMemo<RosterCharacterOption[]>(() => {
    return enabledCommanders.map((cmd) => {
      const matchedChar = matchCharacterForCommander(cmd, narrativeCharacters);
      return {
        key: `cmd-${cmd.commanderId}`,
        displayName: `${cmd.rankAbbr ? `${cmd.rankAbbr} ` : ''}${cmd.name}`,
        subtitle: [cmd.navyName || 'Independent Fleet', cmd.nationName, cmd.planetName]
          .filter(Boolean)
          .join(' · '),
        bio: cmd.bio || '',
        accentColor: cmd.navyAccentColor || '#38bdf8',
        portraitUrl: getCharacterPortraitUrl(matchedChar),
        characterId: matchedChar?.id ?? 0,
        commanderId: cmd.commanderId,
        commander: cmd,
      };
    });
  }, [enabledCommanders, narrativeCharacters]);

  // Human character roster includes cast characters (e.g., Capt. Mara Vey) plus all naval commanders
  const humanRosterOptions = useMemo<RosterCharacterOption[]>(() => {
    const out: RosterCharacterOption[] = [];
    const linkedCharIds = new Set<number>();

    // Lead with narrative-only cast characters (like protagonist Capt. Mara Vey)
    for (const ch of narrativeCharacters) {
      const matchedCmd = enabledCommanders.find(
        (cmd) => matchCharacterForCommander(cmd, [ch]) !== null
      );
      if (!matchedCmd) {
        linkedCharIds.add(ch.id);
        out.push({
          key: `char-${ch.id}`,
          displayName: ch.name,
          subtitle: `${ch.frameStyle.toUpperCase()} · Narrative Cast`,
          bio: 'Assigned as your commander persona for live match dialogue & comms.',
          accentColor: '#22d3ee',
          portraitUrl: getCharacterPortraitUrl(ch),
          characterId: ch.id,
          commanderId: 0,
          commander: null,
        });
      }
    }

    for (const opt of aiRosterOptions) {
      if (opt.characterId > 0) linkedCharIds.add(opt.characterId);
      out.push(opt);
    }

    return out;
  }, [narrativeCharacters, enabledCommanders, aiRosterOptions]);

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
  const isAllBotLobby = !hasAnyHumanSeated && readySeatCount > 0;
  const canManageSeats = isHost || !hasAnyHumanSeated;
  const minPlayers = Math.max(1, config.ruleset.minPlayersToStart || 2);
  const canStart =
    canManageSeats &&
    hasValidArenaMap &&
    !hasUnassignedAI &&
    readySeatCount >= minPlayers &&
    status === 'connected';

  const startBlockers = useMemo<string[]>(() => {
    const reasons: string[] = [];
    if (status !== 'connected') reasons.push('Connecting to Arena server');
    if (!canManageSeats) reasons.push('Waiting for Host');
    if (!hasValidArenaMap) reasons.push('Choose an Arena map');
    if (hasUnassignedAI) reasons.push('Assign commander to every AI seat');
    if (readySeatCount < minPlayers) {
      reasons.push(`Need at least ${minPlayers} ready commanders (${readySeatCount}/${minPlayers})`);
    }
    return reasons;
  }, [status, canManageSeats, hasValidArenaMap, hasUnassignedAI, readySeatCount, minPlayers]);

  const characterPickerSeatIdx = characterPickerTarget?.seatIndex ?? null;
  const pickerSeat =
    characterPickerSeatIdx !== null ? hud.seats[characterPickerSeatIdx] || null : null;
  const pickerSeatMeta =
    characterPickerSeatIdx !== null ? CARDINAL_SEATS[characterPickerSeatIdx] || null : null;
  const pickerIsHuman = characterPickerTarget?.targetKind === 'human';
  const pickerOptions = pickerIsHuman ? humanRosterOptions : aiRosterOptions;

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
            onClick={() => setSetting('matchDialogueEnabled', !matchDialogueEnabled)}
            title="Toggle Mid-Battle Comms Dialogue & Voice"
            className={`px-3 py-2 rounded-xl border text-xs font-mono uppercase cursor-pointer transition ${
              matchDialogueEnabled
                ? 'bg-emerald-500/14 hover:bg-emerald-500/24 border-emerald-400/40 text-emerald-200'
                : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/10 text-slate-400'
            }`}
          >
            {matchDialogueEnabled ? 'Comms On' : 'Comms Off'}
          </button>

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
          {/* Left Card: Cardinal Seat Setup (North, South, East, West) */}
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
                <div className="flex flex-col items-end gap-1">
                  <div className="text-xs font-mono text-slate-300">
                    Seats Ready: <strong className="text-cyan-300">{readySeatCount}</strong> / 4
                  </div>
                  {isAllBotLobby && (
                    <span className="px-2 py-0.5 rounded bg-violet-500/20 border border-violet-400/45 text-violet-200 text-[9px] font-mono font-bold uppercase tracking-wider">
                      All-Bot Match
                    </span>
                  )}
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
                        <strong className="text-cyan-300">
                          {selectedMap.baseCount && selectedMap.baseCount > 0
                            ? `${selectedMap.baseCount} Placed Base${selectedMap.baseCount === 1 ? '' : 's'}`
                            : 'Default 4-Corner Anchors'}
                        </strong>{' '}
                        ·{' '}
                        <strong className="text-amber-300">
                          {selectedMap.placementCount ?? 0}
                        </strong>{' '}
                        Objects · Max{' '}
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

              {/* Skirmish Mode Selector (Base Defense vs Flagship Battle) */}
              <div className="mb-4 p-2.5 rounded-xl bg-[#040814]/80 border border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-col">
                  <span className="text-[9px] font-mono uppercase tracking-[0.16em] text-slate-400">
                    Skirmish Mode
                  </span>
                  <span className="text-[11px] font-sans text-slate-300">
                    {hud.skirmishMode === SkirmishMode.FlagshipBattle
                      ? 'Mobile Flagships spawn at each map anchor instead of stationary bases.'
                      : 'Stationary Command Bases hold each seat anchor with unified shields & hull.'}
                  </span>
                </div>
                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-950/90 border border-white/10 shrink-0">
                  <button
                    type="button"
                    disabled={!canManageSeats}
                    onClick={() => onSetSkirmishMode?.(SkirmishMode.BaseDefense)}
                    className={`px-3 py-1.5 rounded-md text-[10px] font-mono font-bold uppercase tracking-wider transition cursor-pointer disabled:cursor-not-allowed ${
                      hud.skirmishMode === SkirmishMode.BaseDefense
                        ? 'bg-cyan-400 text-slate-950 shadow-[0_0_14px_rgba(34,211,238,0.4)]'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    Base Defense
                  </button>
                  <button
                    type="button"
                    disabled={!canManageSeats}
                    onClick={() => onSetSkirmishMode?.(SkirmishMode.FlagshipBattle)}
                    className={`px-3 py-1.5 rounded-md text-[10px] font-mono font-bold uppercase tracking-wider transition cursor-pointer disabled:cursor-not-allowed ${
                      hud.skirmishMode === SkirmishMode.FlagshipBattle
                        ? 'bg-amber-400 text-slate-950 shadow-[0_0_14px_rgba(251,191,36,0.4)]'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    Flagship Battle
                  </button>
                </div>
              </div>

              {(() => {
                const availableSeatMetas = CARDINAL_SEATS.filter((seatMeta) => {
                  const s = hud.seats[seatMeta.index];
                  return !s || s.anchorAvailable;
                });
                return (
                  <>
                    <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-2">
                      Commander Seats ({availableSeatMetas.length} Map Slot
                      {availableSeatMetas.length === 1 ? '' : 's'}) · Click any seat card to pick a
                      character
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {availableSeatMetas.map((seatMeta) => {
                  const idx = seatMeta.index;
                  const seat = hud.seats[idx];
                  const color = seatMeta.color;
                  const isMe =
                    !!seat?.occupied &&
                    seat.kind === SeatKind.Human &&
                    seat.playerId === playerId;
                  const canConfigureMode = canManageSeats;
                  const canOpenCharacterPicker = Boolean(
                    seat && (isMe || (canManageSeats && !(seat.occupied && seat.kind === SeatKind.Human && !isMe)))
                  );

                  const assignedCmd =
                    seat && seat.aiCommanderId > 0
                      ? commanderById.get(seat.aiCommanderId) || null
                      : null;
                  const assignedChar =
                    (seat && seat.characterId > 0 ? characterById.get(seat.characterId) : null) ||
                    (assignedCmd ? matchCharacterForCommander(assignedCmd, narrativeCharacters) : null);
                  const portraitUrl = getCharacterPortraitUrl(assignedChar);

                  const isUnassignedAI = seat?.kind === SeatKind.AI && seat.aiCommanderId <= 0;
                  const isSeatReady = !!seat?.occupied && !isUnassignedAI;

                  const assignedPersonaLabel = assignedChar
                    ? assignedChar.name
                    : assignedCmd
                    ? `${assignedCmd.rankAbbr ? `${assignedCmd.rankAbbr} ` : ''}${assignedCmd.name}`
                    : null;

                  return (
                    <div
                      key={seatMeta.key}
                      role={canOpenCharacterPicker ? 'button' : undefined}
                      tabIndex={canOpenCharacterPicker ? 0 : undefined}
                      onClick={() => {
                        if (canOpenCharacterPicker && seat) {
                          const targetKind =
                            seat.occupied && seat.kind === SeatKind.Human ? 'human' : 'ai';
                          setCharacterPickerTarget({ seatIndex: idx, targetKind });
                        }
                      }}
                      onKeyDown={(e) => {
                        if (canOpenCharacterPicker && seat && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          const targetKind =
                            seat.occupied && seat.kind === SeatKind.Human ? 'human' : 'ai';
                          setCharacterPickerTarget({ seatIndex: idx, targetKind });
                        }
                      }}
                      className={`p-3.5 rounded-xl bg-[#070c18]/90 border flex flex-col gap-2.5 transition ${
                        canOpenCharacterPicker
                          ? 'cursor-pointer hover:bg-[#0b1326] hover:border-cyan-300/75'
                          : ''
                      }`}
                      style={{
                        borderColor: isSeatReady
                          ? `${color}88`
                          : isUnassignedAI
                          ? 'rgba(251,191,36,0.45)'
                          : 'rgba(255,255,255,0.09)',
                      }}
                    >
                      {/* Cardinal Header */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-mono font-extrabold text-slate-950 shrink-0"
                            style={{
                              backgroundColor: isSeatReady
                                ? color
                                : isUnassignedAI
                                ? '#f59e0b'
                                : '#475569',
                            }}
                          >
                            {seatMeta.shortLabel}
                          </span>
                          <span className="font-mono text-xs font-bold uppercase text-slate-200">
                            {seatMeta.label}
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
                        {!isMe && seat?.kind === SeatKind.AI && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-700/80 text-slate-200 text-[9px] font-mono font-bold uppercase">
                            AI
                          </span>
                        )}
                      </div>

                      {/* Character Identity / Commander Preview (One-Click Picker Target) */}
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-11 h-12 rounded-lg overflow-hidden border border-white/10 bg-[#040814] shrink-0 flex items-center justify-center">
                          {portraitUrl ? (
                            <img
                              src={portraitUrl}
                              alt={assignedPersonaLabel || seatMeta.label}
                              className="w-full h-full object-cover object-top"
                              draggable={false}
                            />
                          ) : (
                            <span
                              className="text-[10px] font-mono font-bold uppercase"
                              style={{ color: isSeatReady ? color : '#64748b' }}
                            >
                              {seatMeta.shortLabel}
                            </span>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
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
                                : 'Click to Pick Commander'
                              : seat?.occupied
                              ? seat.username
                              : seat?.kind === SeatKind.Human
                              ? 'Open Human Bay'
                              : 'Closed Bay'}
                          </div>

                          <div className="text-[10px] font-mono truncate mt-0.5">
                            {seat?.kind === SeatKind.Human && seat.occupied ? (
                              assignedPersonaLabel ? (
                                <span className="text-cyan-300">
                                  Persona: {assignedPersonaLabel}
                                </span>
                              ) : (
                                <span className="text-slate-400">
                                  {isMe ? 'Click card to choose character' : 'Default Corsair XO'}
                                </span>
                              )
                            ) : seat?.kind === SeatKind.AI && assignedCmd ? (
                              <span className="text-amber-300">
                                {assignedCmd.navyName || 'Independent'} ·{' '}
                                {assignedCmd.deployProfile?.openingDoctrine || 'balanced'}
                              </span>
                            ) : canOpenCharacterPicker ? (
                              <span className="text-slate-400">Click card to assign bot</span>
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Quick Action Buttons (stopPropagation so card click stays clean) */}
                      <div
                        className="flex flex-col gap-1.5 pt-2 border-t border-white/[0.07]"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {!mySeat && seat && !seat.occupied && seat.kind === SeatKind.Human && (
                          <button
                            type="button"
                            onClick={() => onJoinSeat(idx)}
                            className="w-full px-3 py-1.5 rounded-lg font-display text-xs font-bold uppercase text-slate-950 cursor-pointer"
                            style={{ backgroundColor: color }}
                          >
                            Take {seatMeta.label} Seat
                          </button>
                        )}

                        {isMe && (
                          <button
                            type="button"
                            onClick={onLeaveSeat}
                            className="w-full px-3 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-200 font-display text-[11px] font-bold uppercase tracking-wider cursor-pointer transition"
                          >
                            Leave Seat (Spectate)
                          </button>
                        )}

                        {canConfigureMode && seat && (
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
                                onClick={() => {
                                  if (opt.k === SeatKind.AI) {
                                    // Clicking AI Bot on any seat (including your own Human seat) opens AI picker directly
                                    if (seat.kind !== SeatKind.AI || seat.aiCommanderId <= 0) {
                                      setCharacterPickerTarget({ seatIndex: idx, targetKind: 'ai' });
                                      return;
                                    }
                                    return;
                                  }
                                  if (seat.kind === opt.k) return;
                                  onConfigureSeat(idx, opt.k, undefined, '', 0, 0);
                                }}
                                className={`py-1 rounded text-[10px] font-mono font-bold uppercase cursor-pointer border transition ${
                                  seat.kind === opt.k
                                    ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                                    : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-slate-200'
                                }`}
                              >
                                {opt.l}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
                  </>
                );
              })()}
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
                  {!canManageSeats
                    ? 'Waiting for Host...'
                    : isAllBotLobby
                    ? 'Launch AI Match'
                    : 'Launch Arena Match'}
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

      {/* One-Click Character / Commander Roster Picker Modal (Supports both Human & AI Seats) */}
      {characterPickerSeatIdx !== null &&
        pickerSeat &&
        pickerSeatMeta &&
        createPortal(
          <div
            onClick={() => setCharacterPickerTarget(null)}
            className="fixed inset-0 z-50 bg-[#03060d]/82 backdrop-blur-md flex items-center justify-center p-4 select-none"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-3xl max-h-[82vh] glass-panel-elevated tactical-corners rounded-2xl flex flex-col overflow-hidden animate-menu-in"
            >
              <div className="shrink-0 px-5 py-3.5 bg-[#070b15]/92 border-b border-white/[0.08] flex items-center justify-between gap-3">
                <div>
                  <span
                    className="text-[10px] font-mono uppercase tracking-[0.16em] block font-bold"
                    style={{ color: pickerSeatMeta.color }}
                  >
                    {pickerSeatMeta.label} Bay ({pickerSeatMeta.shortLabel}) ·{' '}
                    {pickerIsHuman ? 'Human Character Identity' : 'AI Commander Roster'}
                  </span>
                  <h3 className="font-display text-lg font-bold uppercase tracking-wider text-white">
                    {pickerIsHuman
                      ? 'Choose Your Character Persona'
                      : `Assign ${pickerSeatMeta.label} AI Commander`}
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  {pickerIsHuman && (pickerSeat.characterId > 0 || pickerSeat.aiCommanderId > 0) && (
                    <button
                      type="button"
                      onClick={() => {
                        onConfigureSeat(characterPickerSeatIdx, SeatKind.Human, undefined, '', 0, 0);
                        setCharacterPickerTarget(null);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-rose-500/20 border border-white/10 text-slate-300 hover:text-rose-200 text-[10px] font-mono uppercase cursor-pointer transition"
                    >
                      Clear Persona
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setCharacterPickerTarget(null)}
                    aria-label="Close Character Picker"
                    className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-rose-500/25 border border-white/10 text-slate-300 hover:text-rose-100 cursor-pointer transition"
                  >
                    <IconClose size={14} />
                  </button>
                </div>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto casino-scroll casino-scroll-panel p-5">
                {pickerOptions.length === 0 ? (
                  <div className="py-12 px-4 text-center rounded-xl bg-[#070c18]/75 border border-white/[0.08]">
                    <div className="font-display text-sm font-bold uppercase tracking-wider text-amber-300">
                      No Roster Characters Available
                    </div>
                    <p className="text-xs font-mono text-slate-400 mt-1.5 max-w-md mx-auto">
                      Seed or create enabled commanders/characters in Admin &rarr; Canon Lore &amp; AI
                      or Campaign Builder to assign them here.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {pickerOptions.map((opt) => {
                      const isSelected = pickerIsHuman
                        ? (opt.characterId > 0 && pickerSeat.characterId === opt.characterId) ||
                          (opt.commanderId > 0 && pickerSeat.aiCommanderId === opt.commanderId)
                        : pickerSeat.kind === SeatKind.AI &&
                          opt.commanderId > 0 &&
                          pickerSeat.aiCommanderId === opt.commanderId;
                      const squadCount = opt.commander
                        ? (opt.commander.squads || []).filter((s) => s.units.length >= 2).length
                        : 0;
                      const prof = opt.commander?.deployProfile;

                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => {
                            onConfigureSeat(
                              characterPickerSeatIdx,
                              pickerIsHuman ? SeatKind.Human : SeatKind.AI,
                              undefined,
                              '',
                              opt.commanderId,
                              opt.characterId
                            );
                            setCharacterPickerTarget(null);
                          }}
                          className={`text-left p-3.5 rounded-xl border transition flex flex-col justify-between gap-2.5 cursor-pointer ${
                            isSelected
                              ? 'bg-cyan-500/14 border-cyan-400 shadow-[0_0_24px_rgba(34,211,238,0.18)]'
                              : 'bg-[#070c18]/85 border-white/[0.08] hover:border-amber-400/60'
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <div className="w-12 h-14 rounded-lg overflow-hidden border border-white/15 bg-[#040814] shrink-0 flex items-center justify-center">
                              {opt.portraitUrl ? (
                                <img
                                  src={opt.portraitUrl}
                                  alt={opt.displayName}
                                  className="w-full h-full object-cover object-top"
                                  draggable={false}
                                />
                              ) : (
                                <span
                                  className="text-xs font-display font-bold uppercase"
                                  style={{ color: opt.accentColor }}
                                >
                                  {opt.displayName.slice(0, 2)}
                                </span>
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2 mb-0.5">
                                <span
                                  className="text-[10px] font-mono font-bold uppercase truncate"
                                  style={{ color: opt.accentColor }}
                                >
                                  {opt.commander?.rankTitle || 'Roster Character'}
                                </span>
                                {isSelected && (
                                  <span className="inline-flex items-center gap-1 text-[9px] font-mono font-bold text-cyan-300 shrink-0">
                                    <IconCheck size={11} /> SELECTED
                                  </span>
                                )}
                              </div>
                              <div className="font-display text-base font-bold uppercase text-white truncate">
                                {opt.displayName}
                                {opt.commander?.callsign ? (
                                  <span className="ml-1.5 text-[11px] font-mono text-amber-300">
                                    &ldquo;{opt.commander.callsign}&rdquo;
                                  </span>
                                ) : null}
                              </div>
                              <div className="text-[10px] font-mono text-slate-300 mt-0.5 truncate">
                                {opt.subtitle}
                              </div>
                              {opt.bio && (
                                <p className="text-xs text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                                  {opt.bio}
                                </p>
                              )}
                            </div>
                          </div>

                          {prof && (
                            <div className="pt-2 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
                              <span>
                                {squadCount} Squads · {prof.minHarvesters}–{prof.maxHarvesters} Harv
                              </span>
                              <span className="text-cyan-300 uppercase">
                                {prof.openingDoctrine} · {prof.deployTempo} ·{' '}
                                {prof.decisionIntervalSec}s
                              </span>
                            </div>
                          )}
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
                        New Solo / PvE / All-Bot Room
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Private room with instant rematch, custom AI commanders &amp; AI-vs-AI showcases.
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
