// src/components/spacePiratesArena/ArenaLobbyView.tsx
// Thin modular layout orchestrator for the Space Pirate's Arena Lobby.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  Lock,
  LogOut,
  MessageSquare,
  MessageSquareOff,
  Music,
  Power,
  Unlock,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  BGM_TRACK_DEFAULT,
  getBgmTrackLabel,
  useBgmCatalogVersion,
} from '../../audio/bgmCatalog';
import { useSettingsStore } from '../../config/settingsStore';
import {
  SPAConnectionStatus,
  SPAHudState,
} from '../../hooks/useSpacePiratesArenaSocket';
import {
  AIDifficulty,
  PracticeSlotSpecInput,
  SPASeatSnapshot,
  SeatKind,
  SkirmishMode,
} from '../../parsers/spacePiratesArenaCodec';
import { MapDefinition } from '../../services/mapService';
import {
  type PlayerPilotCatalogResponse,
  fetchPlayerPilotCatalog,
  fetchPlayerPilotInventory,
} from '../../services/pilotFleetService';
import {
  LoreAISnapshot,
  SPAConfigSnapshot,
  SPAPlayerLoadout,
  SPARoomSummary,
  fetchSPARooms,
  saveSPALoadout,
} from '../../services/spaService';
import { ArenaRoomBrowserDialog } from './lobby';
import {
  ChamferButton,
  CockpitCanopyOverlay,
  SecondaryWorkbenchBar,
  TelemetryWell,
} from '@/components/ui/tactical';
import { MenuSpaceBackdrop } from '../common/MenuSpaceBackdrop';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type { EnvObjectType } from '../../services/envService';
import type { ActiveMapManifest, LoadoutConflictSummary } from '../common/FleetDockCard';
import { ArenaDockingCard } from './ArenaDockingCard';
import { ArenaDuelPickerCard, type DuelDraftSlot } from './ArenaDuelPickerCard';
import { ArenaDuelSeatCard } from './ArenaDuelSeatCard';
import { ArenaMapModeCard, getMapModeCompatibility } from './ArenaMapModeCard';
import { ArenaModePickerModal } from './ArenaModePickerModal';
import { ArenaSeatRosterCard } from './ArenaSeatRosterCard';

export interface ArenaLobbyViewProps {
  playerId: number;
  isAdmin?: boolean;
  refreshNonce?: number;
  config: SPAConfigSnapshot;
  loadouts: SPAPlayerLoadout[];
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
  roomOpen?: boolean;
  initialOpenRoomBrowser?: boolean;
  onConsumedInitialRoomBrowser?: () => void;
  onSetRoomOpen?: (open: boolean) => void;
  onCloseRoom?: () => Promise<void> | void;
  onLeaveRoom?: () => Promise<void> | void;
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
  onSetGameMode?: (modeKey: string) => void;
  onSetSeatTeam?: (seatIndex: number, teamId: number) => void;
  onSetLobbyDuelLoadout?: (slots: PracticeSlotSpecInput[], seatIndex?: number) => void;
  onOpenMapPicker?: () => void;
  onOpenBgmPicker?: () => void;
  onOpenBarracks?: () => void;
  onOpenAdmin?: () => void;
  onOpenPractice?: () => void;
  onCreateRoom?: (mode: 'pve' | 'pvp') => Promise<void>;
  onJoinRoom?: (roomId: string, mode: 'pve' | 'pvp') => void;
  onSetReady?: (ready: boolean) => void;
  onStartReadyTimer?: () => void;
  onStartMatch: () => void;
  onExitToMenu?: () => void;
}

export const ArenaLobbyView: React.FC<ArenaLobbyViewProps> = ({
  playerId,
  isAdmin = false,
  refreshNonce = 0,
  config,
  loadouts,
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
  roomOpen = true,
  initialOpenRoomBrowser = false,
  onConsumedInitialRoomBrowser,
  onSetRoomOpen,
  onCloseRoom,
  onLeaveRoom,
  onJoinSeat,
  onLeaveSeat,
  onConfigureSeat,
  onSetSkirmishMode,
  onSetGameMode,
  onSetSeatTeam,
  onSetLobbyDuelLoadout,
  onOpenMapPicker,
  onOpenBgmPicker,
  onOpenBarracks,
  onOpenPractice,
  onCreateRoom,
  onJoinRoom,
  onSetReady,
  onStartReadyTimer,
  onStartMatch,
}) => {
  const [roomBrowserOpen, setRoomBrowserOpen] = useState<boolean>(initialOpenRoomBrowser);
  useEffect(() => {
    if (initialOpenRoomBrowser) {
      setRoomBrowserOpen(true);
      onConsumedInitialRoomBrowser?.();
    }
  }, [initialOpenRoomBrowser, onConsumedInitialRoomBrowser]);
  const [modePickerOpen, setModePickerOpen] = useState<boolean>(false);
  const [openRooms, setOpenRooms] = useState<SPARoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState<boolean>(false);
  const [roomBusy, setRoomBusy] = useState<boolean>(false);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [loadoutConflict, setLoadoutConflict] = useState<LoadoutConflictSummary>({
    hasConflict: false,
    reason: null,
  });
  const [dockStatusMsg, setDockStatusMsg] = useState<{
    kind: 'ok' | 'err';
    text: string;
    nonce: number;
  } | null>(null);
  const [pilotCatalog, setPilotCatalog] = useState<PlayerPilotCatalogResponse | null>(null);
  const [ownedCounts, setOwnedCounts] = useState<Record<string, number>>({});
  const [rosterRefreshNonce, setRosterRefreshNonce] = useState<number>(0);
  const [editingDuelSeatIndex, setEditingDuelSeatIndex] = useState<number>(-1);
  const [duelSlotsBySeat, setDuelSlotsBySeat] = useState<Record<number, DuelDraftSlot[]>>({});

  const handleDuelLocalSlotsChange = useCallback((sIdx: number, nextSlots: DuelDraftSlot[]) => {
    setDuelSlotsBySeat((prev) => (prev[sIdx] === nextSlots ? prev : { ...prev, [sIdx]: nextSlots }));
  }, []);

  const handleReturnToMyDuelLoadout = useCallback(() => {
    setEditingDuelSeatIndex(-1);
  }, []);

  const handleRefreshRoster = useCallback(() => {
    setRosterRefreshNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let active = true;
    const force = refreshNonce > 0 || rosterRefreshNonce > 0;
    Promise.all([
      fetchPlayerPilotCatalog(force).catch(() => null),
      playerId > 0 ? fetchPlayerPilotInventory().catch(() => null) : Promise.resolve(null),
    ]).then(([cat, inv]) => {
      if (!active) return;
      if (cat) setPilotCatalog(cat);
      if (inv?.ownedCounts) setOwnedCounts(inv.ownedCounts);
    });
    return () => {
      active = false;
    };
  }, [loadouts, refreshNonce, rosterRefreshNonce, playerId]);

  const activeLoadout = useMemo(
    () => loadouts.find((l) => l.slotIndex === selectedLoadoutSlot) ?? null,
    [loadouts, selectedLoadoutSlot]
  );

  const handleSwapMyFlagshipCommander = useCallback(
    async (pilotId: number) => {
      if (pilotId <= 0) return;
      const pilotName =
        pilotCatalog?.pilots.find((p) => p.pilotId === pilotId)?.name || 'Fleet Commander';
      if (activeLoadout && activeLoadout.squads.some((sq) => sq.units.length > 0)) {
        // Clear this Fleet Commander from any battalion bay if flex-slotted so fleet uniqueness passes
        const cleanedSquads = activeLoadout.squads.map((sq) => {
          if (!sq.pilotIds || !sq.pilotIds.includes(pilotId)) return sq;
          return {
            ...sq,
            pilotIds: sq.pilotIds.map((pid) => (pid === pilotId ? 0 : pid)),
          };
        });
        try {
          const res = await saveSPALoadout({
            slotIndex: activeLoadout.slotIndex,
            name: activeLoadout.name,
            flagshipPilotId: pilotId,
            individualUnits: activeLoadout.individualUnits,
            squads: cleanedSquads,
            battalions: activeLoadout.battalions,
          });
          onLoadoutSaved(res.loadout);
          if (mySeat && mySeat.kind === SeatKind.Human) {
            onConfigureSeat(mySeat.seatIndex, SeatKind.Human, undefined, '', pilotId, 0);
          }
          setDockStatusMsg({
            kind: 'ok',
            text: `Flagship Commander set to ${pilotName} (Slot ${res.loadout.slotIndex}).`,
            nonce: Date.now(),
          });
        } catch (err) {
          setDockStatusMsg({
            kind: 'err',
            text: err instanceof Error ? err.message : 'Failed to swap Flagship Commander.',
            nonce: Date.now(),
          });
        }
        return;
      }

      // Unsaved/empty loadout slot: still set Human seat identity and guide player to Barracks
      if (mySeat && mySeat.kind === SeatKind.Human) {
        onConfigureSeat(mySeat.seatIndex, SeatKind.Human, undefined, '', pilotId, 0);
      }
      setDockStatusMsg({
        kind: 'ok',
        text: `Selected ${pilotName}. Dock squads in Barracks to save this Fleet Commander to Slot ${selectedLoadoutSlot}.`,
        nonce: Date.now(),
      });
    },
    [
      activeLoadout,
      mySeat,
      onConfigureSeat,
      onLoadoutSaved,
      pilotCatalog?.pilots,
      selectedLoadoutSlot,
    ]
  );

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
  }, [roomBrowserOpen, loadOpenRooms]);

  const selectedMap = useMemo(
    () => arenaMaps.find((m) => m.id === hud.mapId) || null,
    [arenaMaps, hud.mapId]
  );

  const activeMapManifest = useMemo<ActiveMapManifest>(() => {
    const objSet = new Set<EnvObjectType>();
    for (const p of selectedMap?.placements ?? []) {
      if (p.blueprint?.objectType && p.blueprint.objectType !== 'command_base') {
        objSet.add(p.blueprint.objectType);
      }
    }
    const resSet = new Set<string>();
    for (const r of selectedMap?.resourceProfile ?? []) {
      if (r.resourceKey && r.spawnPercent > 0) {
        resSet.add(r.resourceKey);
      }
    }
    return {
      objectTypes: Array.from(objSet).sort(),
      resourceKeys: Array.from(resSet).sort(),
    };
  }, [selectedMap]);

  // Map-driven seat slots only
  const mapSeats = useMemo(
    () => hud.seats.filter((s) => Boolean(s) && s.anchorAvailable),
    [hud.seats]
  );

  const activeGameMode = useMemo(() => {
    const list = config.gameModes ?? [];
    if (list.length === 0) return null;
    const key =
      hud.gameModeKey ||
      (hud.skirmishMode === SkirmishMode.FlagshipBattle ? 'flagship_battle' : 'base_defense');
    return list.find((m) => m.modeKey === key) || list[0];
  }, [config.gameModes, hud.gameModeKey, hud.skirmishMode]);

  const mapCompat = useMemo(
    () => getMapModeCompatibility(selectedMap, hud.skirmishMode, activeGameMode),
    [selectedMap, hud.skirmishMode, activeGameMode]
  );

  const isDuelFormat =
    activeGameMode?.rules.matchFormat === 'solo_duel' ||
    activeGameMode?.rules.matchFormat === 'squad_duel';

  const readySeatCount = mapSeats.filter(
    (s) => s.occupied && (s.kind !== SeatKind.AI || isDuelFormat || s.aiCommanderId > 0)
  ).length;
  const hasUnassignedAI = !isDuelFormat && mapSeats.some(
    (s) => s.kind === SeatKind.AI && s.aiCommanderId <= 0
  );
  const humanSeats = mapSeats.filter(
    (s) => s.occupied && s.kind === SeatKind.Human
  );
  const hasAnyHumanSeated = humanSeats.length > 0;
  const isMultiplayer = humanSeats.length >= 2;
  const allHumansReady = humanSeats.every((s) => s.isReady);
  const unreadyHumanCount = humanSeats.filter((s) => !s.isReady).length;
  const myIsReady = Boolean(mySeat && mySeat.kind === SeatKind.Human && mySeat.isReady);
  const readyCountdownSec = hud.readyCountdownSec || 0;
  const isAllBotLobby = !hasAnyHumanSeated && readySeatCount > 0;
  const canManageSeats = isHost || (hud.hostPlayerId <= 0 && !hasAnyHumanSeated);
  useBgmCatalogVersion();
  const activeBgmTrack = hud.bgmTrack || config.ruleset.bgmTrack || BGM_TRACK_DEFAULT;
  const activeBgmLabel = getBgmTrackLabel(activeBgmTrack, BGM_TRACK_DEFAULT);
  const minPlayers = Math.max(
    1,
    activeGameMode?.minSeats || config.ruleset.minPlayersToStart || 2
  );
  const opposingSideCount = useMemo(() => {
    const sides = new Set<number>();
    for (const s of mapSeats) {
      if (!s.occupied || (s.kind === SeatKind.AI && !isDuelFormat && s.aiCommanderId <= 0)) continue;
      const tid = s.teamId ?? 0;
      sides.add(tid > 0 ? tid : 100 + s.seatIndex);
    }
    return sides.size;
  }, [mapSeats, isDuelFormat]);
  const missingRequiredTeam = useMemo(() => {
    if (activeGameMode?.rules?.teamFormat !== 'teams_only') return false;
    return mapSeats.some(
      (s) =>
        s.occupied &&
        (s.kind !== SeatKind.AI || isDuelFormat || s.aiCommanderId > 0) &&
        (s.teamId ?? 0) <= 0
    );
  }, [activeGameMode?.rules?.teamFormat, mapSeats, isDuelFormat]);
  const hasValidTeams =
    minPlayers <= 1 || (opposingSideCount >= 2 && !missingRequiredTeam);
  const effectiveStartingResource =
    activeGameMode && activeGameMode.rules.startingResource > 0
      ? activeGameMode.rules.startingResource
      : config.ruleset.startingResource;
  const effectiveMaxResource =
    activeGameMode && activeGameMode.rules.maxResourceMeter > 0
      ? activeGameMode.rules.maxResourceMeter
      : config.ruleset.maxResourceMeter;

  // Auto-unready if the player switches to (or develops) a conflicted loadout while already Ready
  useEffect(() => {
    if (mySeat && myIsReady && loadoutConflict.hasConflict && onSetReady) {
      onSetReady(false);
      setDockStatusMsg({
        kind: 'err',
        text:
          loadoutConflict.reason ||
          'Un-readied: resolve glowing red squad conflicts before launching.',
        nonce: Date.now(),
      });
    }
  }, [mySeat, myIsReady, loadoutConflict, onSetReady]);

  const handleToggleReady = useCallback(() => {
    if (!mySeat || !onSetReady) return;
    if (!myIsReady && loadoutConflict.hasConflict) {
      setDockStatusMsg({
        kind: 'err',
        text: loadoutConflict.reason || 'Resolve glowing red squad conflicts before readying up.',
        nonce: Date.now(),
      });
      return;
    }
    onSetReady(!myIsReady);
  }, [mySeat, myIsReady, loadoutConflict, onSetReady]);

  const canStart =
    canManageSeats &&
    mapCompat.compatible &&
    !hasUnassignedAI &&
    !(mySeat && loadoutConflict.hasConflict) &&
    readySeatCount >= minPlayers &&
    hasValidTeams &&
    allHumansReady &&
    status === 'connected';

  const canStartReadyTimer =
    isMultiplayer &&
    canManageSeats &&
    mapCompat.compatible &&
    !hasUnassignedAI &&
    readySeatCount >= minPlayers &&
    hasValidTeams &&
    !allHumansReady &&
    readyCountdownSec === 0 &&
    status === 'connected';

  const startBlockers = useMemo<string[]>(() => {
    const reasons: string[] = [];
    if (status !== 'connected') reasons.push('Connecting to Arena server');
    if (!canManageSeats) reasons.push('Waiting for Host');
    if (!mapCompat.compatible && mapCompat.reason) reasons.push(mapCompat.reason);
    if (hasUnassignedAI) reasons.push('Assign a Soldier to every active slot');
    if (readySeatCount < minPlayers) {
      reasons.push(
        `Need at least ${minPlayers} ready Soldiers (${readySeatCount}/${minPlayers})`
      );
    } else if (missingRequiredTeam) {
      reasons.push('Assign every Soldier to a team (T1–T4) for this mode');
    } else if (minPlayers >= 2 && opposingSideCount < 2) {
      reasons.push('Need at least 2 opposing teams or FFA commanders to launch');
    }
    if (mySeat && loadoutConflict.hasConflict && loadoutConflict.reason) {
      reasons.push(loadoutConflict.reason);
    } else if (!allHumansReady) {
      reasons.push(
        isMultiplayer
          ? `Waiting on ${unreadyHumanCount} player${unreadyHumanCount > 1 ? 's' : ''} to ready up`
          : 'Click Ready before launching'
      );
    }
    return reasons;
  }, [
    status,
    canManageSeats,
    mapCompat,
    hasUnassignedAI,
    readySeatCount,
    minPlayers,
    missingRequiredTeam,
    opposingSideCount,
    mySeat,
    myIsReady,
    loadoutConflict,
    allHumansReady,
    isMultiplayer,
    unreadyHumanCount,
  ]);

  const isMapIncompatBlocker = Boolean(selectedMap && !mapCompat.compatible);
  const launchLabel = !canManageSeats
    ? 'Waiting for Host...'
    : isAllBotLobby
    ? 'Launch Spectate Match'
    : 'Launch Arena Match';

  const statusDotClass =
    status === 'connected'
      ? 'bg-[var(--spa-emerald)]'
      : status === 'connecting'
      ? 'bg-[var(--spa-amber)]'
      : 'bg-[var(--spa-danger)]';

  const launchButton = (
    <ChamferButton
      type="button"
      variant="primary"
      size="md"
      disabled={!canStart}
      onClick={onStartMatch}
      className="shrink-0"
    >
      {launchLabel}
    </ChamferButton>
  );

  return (
    <TooltipProvider delay={150}>
      <div className="relative h-full w-full bg-transparent text-[var(--spa-text-primary)] flex flex-col overflow-hidden select-none">
        {/* Live Space Windshield & 4-Corner Cockpit Canopy Frame (fits cleanly between bar & footer) */}
        <MenuSpaceBackdrop accentTint={readyCountdownSec > 0 ? 'amber' : 'cyan'} />
        <CockpitCanopyOverlay
          accent={readyCountdownSec > 0 ? 'amber' : 'cyan'}
          showBottomCowling={false}
          className="top-10 bottom-[56px]"
        />

        {/* Standardized h-10 Room Utility Sub-Bar */}
        <SecondaryWorkbenchBar
          accent={readyCountdownSec > 0 ? 'amber' : 'cyan'}
          left={
            <>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <span
                      className={`size-2 shrink-0 ${statusDotClass}`}
                      aria-label={`Connection status: ${status}`}
                    />
                  }
                />
                <TooltipContent side="bottom" className="font-mono text-[10px] uppercase">
                  Arena Link: {status}
                </TooltipContent>
              </Tooltip>

              <span className="font-display text-xs sm:text-sm font-bold uppercase tracking-[0.12em] text-[var(--spa-text-primary)] truncate">
                {roomId || 'Connecting...'}
              </span>

              <span
                className={
                  matchMode === 'pvp'
                    ? 'h-5 px-2 inline-flex items-center spa-chamfer-sm bg-[var(--spa-emerald-dim)] border border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] text-[9px] font-mono font-bold uppercase tracking-wider shrink-0'
                    : 'h-5 px-2 inline-flex items-center spa-chamfer-sm bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] text-[9px] font-mono font-bold uppercase tracking-wider shrink-0'
                }
              >
                {matchMode.toUpperCase()}
              </span>

              {matchMode === 'pvp' && isHost && (
                <span className="h-5 px-2 inline-flex items-center spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] text-[9px] font-mono font-bold uppercase tracking-wider shrink-0">
                  HOST
                </span>
              )}

              {matchMode === 'pvp' && !roomOpen && (
                <span className="h-5 px-2 inline-flex items-center gap-1 spa-chamfer-sm bg-[var(--spa-danger-dim)] border border-[var(--spa-border-danger)] text-[#ff9bb0] text-[9px] font-mono font-bold uppercase tracking-wider shrink-0">
                  <Lock className="size-2.5" />
                  <span>LOCKED</span>
                </span>
              )}
            </>
          }
          right={
            <>
              {matchMode === 'pvp' && isHost && onSetRoomOpen && (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <ChamferButton
                        type="button"
                        variant="telemetry"
                        size="xs"
                        disabled={status !== 'connected'}
                        onClick={() => onSetRoomOpen(!roomOpen)}
                        className={
                          roomOpen
                            ? 'h-7'
                            : 'h-7 border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]'
                        }
                      />
                    }
                  >
                    {roomOpen ? (
                      <Unlock className="size-3.5 text-[var(--spa-emerald)]" />
                    ) : (
                      <Lock className="size-3.5 text-[var(--spa-amber-hot)]" />
                    )}
                    <span className="hidden sm:inline">{roomOpen ? 'Open' : 'Locked'}</span>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" className="font-mono text-[10px]">
                    {roomOpen
                      ? 'Room Open — Click to lock and stop new players joining'
                      : 'Room Locked — Click to reopen for new players'}
                  </TooltipContent>
                </Tooltip>
              )}

              {matchMode === 'pvp' && isHost && onCloseRoom && (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <ChamferButton
                        type="button"
                        variant="danger"
                        size="xs"
                        disabled={roomBusy}
                        onClick={async () => {
                          setRoomBusy(true);
                          setRoomError(null);
                          try {
                            await onCloseRoom();
                          } catch (err) {
                            setRoomError(err instanceof Error ? err.message : 'Failed to close room');
                          } finally {
                            setRoomBusy(false);
                          }
                        }}
                        className="h-7"
                      />
                    }
                  >
                    <Power className="size-3.5" />
                    <span className="hidden sm:inline">Close Room</span>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" className="font-mono text-[10px]">
                    Close this PvP room and disconnect all guests
                  </TooltipContent>
                </Tooltip>
              )}

              {matchMode === 'pvp' && !isHost && onLeaveRoom && (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <ChamferButton
                        type="button"
                        variant="telemetry"
                        size="xs"
                        disabled={roomBusy}
                        onClick={async () => {
                          setRoomBusy(true);
                          setRoomError(null);
                          try {
                            await onLeaveRoom();
                          } catch (err) {
                            setRoomError(err instanceof Error ? err.message : 'Failed to leave room');
                          } finally {
                            setRoomBusy(false);
                          }
                        }}
                        className="h-7"
                      />
                    }
                  >
                    <LogOut className="size-3.5 text-[var(--spa-amber-hot)]" />
                    <span className="hidden sm:inline">Leave</span>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" className="font-mono text-[10px]">
                    Leave this PvP room and return to a private lobby
                  </TooltipContent>
                </Tooltip>
              )}
              {onOpenPractice && (
                <ChamferButton
                  type="button"
                  variant="telemetry"
                  size="xs"
                  onClick={onOpenPractice}
                  className="h-7 border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]"
                >
                  <Crosshair className="size-3.5 text-[var(--spa-amber-hot)]" />
                  <span>Practice</span>
                </ChamferButton>
              )}

              {(onCreateRoom || onJoinRoom) && (
                <ChamferButton
                  type="button"
                  variant="telemetry"
                  size="xs"
                  onClick={() => {
                    setRoomError(null);
                    setRoomBrowserOpen(true);
                  }}
                  className="h-7"
                >
                  <Users className="size-3.5 text-[var(--spa-emerald)]" />
                  <span>Rooms</span>
                </ChamferButton>
              )}

              {onOpenBgmPicker && (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <span className="inline-flex">
                        <ChamferButton
                          type="button"
                          variant="telemetry"
                          size="xs"
                          disabled={!canManageSeats}
                          onClick={onOpenBgmPicker}
                          aria-label="Select Match Background Music"
                          className="h-7"
                        >
                          <Music className="size-3.5 text-[var(--spa-amber-hot)]" />
                          <span className="hidden sm:inline">BGM</span>
                        </ChamferButton>
                      </span>
                    }
                  />
                  <TooltipContent side="bottom" className="font-mono text-[10px]">
                    {canManageSeats
                      ? `Match BGM: ${activeBgmLabel} — Click to change`
                      : `Match BGM: ${activeBgmLabel} (Host only)`}
                  </TooltipContent>
                </Tooltip>
              )}

              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      aria-label={
                        matchDialogueEnabled
                          ? 'Disable Mid-Battle Comms Dialogue'
                          : 'Enable Mid-Battle Comms Dialogue'
                      }
                      onClick={() =>
                        setSetting('matchDialogueEnabled', !matchDialogueEnabled)
                      }
                      className={
                        matchDialogueEnabled
                          ? 'size-7 spa-icon-bezel-btn spa-icon-bezel-active-emerald text-[var(--spa-emerald)] cursor-pointer'
                          : 'size-7 spa-icon-bezel-btn text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] cursor-pointer'
                      }
                    />
                  }
                >
                  {matchDialogueEnabled ? (
                    <MessageSquare className="size-3.5" />
                  ) : (
                    <MessageSquareOff className="size-3.5" />
                  )}
                </TooltipTrigger>
                <TooltipContent side="bottom" className="font-mono text-[10px]">
                  {matchDialogueEnabled
                    ? 'Comms Dialogue: ON — Click to mute'
                    : 'Comms Dialogue: OFF — Click to enable'}
                </TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      aria-label={audioMuted ? 'Unmute Audio' : 'Mute Audio'}
                      onClick={() => setSetting('audioMuted', !audioMuted)}
                      className={
                        audioMuted
                          ? 'size-7 spa-icon-bezel-btn spa-icon-bezel-active-danger text-[#ff8aa0] cursor-pointer'
                          : 'size-7 spa-icon-bezel-btn text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] cursor-pointer'
                      }
                    />
                  }
                >
                  {audioMuted ? (
                    <VolumeX className="size-3.5" />
                  ) : (
                    <Volume2 className="size-3.5" />
                  )}
                </TooltipTrigger>
                <TooltipContent side="bottom" className="font-mono text-[10px]">
                  {audioMuted ? 'Audio: MUTED — Click to unmute' : 'Audio: ON — Click to mute'}
                </TooltipContent>
              </Tooltip>
            </>
          }
        />

        {/* Two-Column Modular Card Workspace — inset cleanly inside CockpitCanopyOverlay perimeter struts */}
        <div
          style={
            {
              '--canopy-safe': 'calc(clamp(124px, 12.2vw, 208px) * 0.192 + 14px)',
            } as React.CSSProperties
          }
          className="relative z-10 flex-1 min-h-0 overflow-y-auto lg:overflow-hidden px-4 py-[var(--canopy-safe)] sm:p-[var(--canopy-safe)]"
        >
          <div
            className="max-w-[1360px] w-full mx-auto lg:h-full grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(560px,760px)] xl:grid-cols-[minmax(0,1fr)_760px] gap-4 items-start lg:items-stretch"
          >
            {/* Left Column: Map & Mode Card + Seat Roster Card */}
            <div className="min-w-0 min-h-0 flex flex-col gap-4 lg:overflow-y-auto lg:pr-0.5">
              <ArenaMapModeCard
                selectedMap={selectedMap}
                skirmishMode={hud.skirmishMode}
                activeGameMode={activeGameMode}
                mapSeatCount={mapSeats.length}
                canManageSeats={canManageSeats}
                onSetSkirmishMode={onSetSkirmishMode}
                onOpenModePicker={() => setModePickerOpen(true)}
                onOpenMapPicker={onOpenMapPicker}
              />

              {isDuelFormat && activeGameMode ? (
                <ArenaDuelSeatCard
                  playerId={playerId}
                  matchMode={matchMode}
                  hostSeatIndex={hud.hostSeatIndex}
                  config={config}
                  activeGameMode={activeGameMode}
                  pilotCatalog={pilotCatalog}
                  mapSeats={mapSeats}
                  mySeat={mySeat}
                  isHost={isHost}
                  canManageSeats={canManageSeats}
                  editingSeatIndex={editingDuelSeatIndex}
                  duelSlotsBySeat={duelSlotsBySeat}
                  onSelectEditSeat={setEditingDuelSeatIndex}
                  onJoinSeat={onJoinSeat}
                  onLeaveSeat={onLeaveSeat}
                  onConfigureSeat={onConfigureSeat}
                  onSetSeatTeam={onSetSeatTeam}
                />
              ) : (
                <ArenaSeatRosterCard
                  playerId={playerId}
                  isAdmin={isAdmin}
                  matchMode={matchMode}
                  hostSeatIndex={hud.hostSeatIndex}
                  activeGameMode={activeGameMode}
                  loreAI={loreAI}
                  pilotCatalog={pilotCatalog}
                  ownedCounts={ownedCounts}
                  stockFlagship={config?.units?.['flagship'] ?? null}
                  mySelectedLoadoutSlot={selectedLoadoutSlot}
                  myActiveFlagshipPilotId={
                    activeLoadout ? activeLoadout.flagshipPilotId ?? 0 : undefined
                  }
                  mapSeats={mapSeats}
                  mySeat={mySeat}
                  isHost={isHost}
                  canManageSeats={canManageSeats}
                  onJoinSeat={onJoinSeat}
                  onLeaveSeat={onLeaveSeat}
                  onConfigureSeat={(seatIndex, kind, presetKey, aiCommanderId, characterId) =>
                    onConfigureSeat(seatIndex, kind, undefined, presetKey, aiCommanderId, characterId)
                  }
                  onSwapMyFlagshipCommander={handleSwapMyFlagshipCommander}
                  onRefreshRoster={handleRefreshRoster}
                  onSetSeatTeam={onSetSeatTeam}
                />
              )}
            </div>

            {/* Right Column: Duel Picker Card (when mode uses lobby_duel_picker) or Canonical 760px Fleet Docking Card */}
            <div className="min-w-0 min-h-0 max-h-[68vh] lg:max-h-none lg:h-full flex flex-col">
              {activeGameMode?.rules.playerLoadoutMode === 'lobby_duel_picker' &&
              onSetLobbyDuelLoadout ? (
                <ArenaDuelPickerCard
                  config={config}
                  activeGameMode={activeGameMode}
                  pilotCatalog={pilotCatalog}
                  connected={status === 'connected'}
                  targetSeatIndex={editingDuelSeatIndex}
                  targetSeatLabel={
                    editingDuelSeatIndex >= 0 ? `S${editingDuelSeatIndex + 1}` : undefined
                  }
                  initialSlots={duelSlotsBySeat[editingDuelSeatIndex]}
                  onReturnToMyLoadout={handleReturnToMyDuelLoadout}
                  onChangeDuelSlots={onSetLobbyDuelLoadout}
                  onLocalSlotsChange={handleDuelLocalSlotsChange}
                  onConflictChange={setLoadoutConflict}
                  externalStatus={dockStatusMsg}
                />
              ) : (
                <ArenaDockingCard
                  config={config}
                  loadouts={loadouts}
                  selectedSlot={selectedLoadoutSlot}
                  onSelectSlot={onSelectLoadoutSlot}
                  onSaved={onLoadoutSaved}
                  activeMapManifest={activeMapManifest}
                  activeGameMode={activeGameMode}
                  onConflictChange={setLoadoutConflict}
                  externalStatus={dockStatusMsg}
                  onOpenBarracks={onOpenBarracks}
                  pilotCatalog={pilotCatalog}
                  scrollableSquads
                />
              )}
            </div>
          </div>
        </div>

        {/* Full-Width Pinned Bottom Bulkhead Launch & Telemetry Cowling */}
        <footer
          className="relative z-20 shrink-0 min-h-[56px] px-6 sm:px-9 py-2 bg-[var(--spa-bg-obsidian)] flex flex-wrap items-center justify-between gap-4 overflow-hidden"
        >
          {/* 3-slice armored bottom bulkhead rail */}
          <span aria-hidden="true" className="spa-rail-bottom-bg" />

          {/* Left Zone: Basic Rules Telemetry Wells */}
          <div className="relative z-10 flex flex-wrap items-center gap-2 text-[11px]">
            <TelemetryWell
              compact
              contentClassName="flex items-center gap-1.5 px-2.5 py-1"
            >
              <span className="text-[9px] uppercase tracking-[0.12em] text-[var(--spa-text-muted)]">
                Start
              </span>
              <strong className="text-[var(--spa-amber-hot)]">
                ${effectiveStartingResource.toLocaleString()}
              </strong>
            </TelemetryWell>

            {(activeGameMode ? activeGameMode.winConditions.enableCapitalVictory : true) && (
              <TelemetryWell
                compact
                contentClassName="flex items-center gap-1.5 px-2.5 py-1"
              >
                <span className="text-[9px] uppercase tracking-[0.12em] text-[var(--spa-text-muted)]">
                  Victory Goal
                </span>
                <strong className="text-[var(--spa-emerald)]">
                  ${effectiveMaxResource.toLocaleString()}
                </strong>
              </TelemetryWell>
            )}

            <TelemetryWell
              compact
              contentClassName="flex items-center gap-1.5 px-2.5 py-1"
            >
              <span className="text-[9px] uppercase tracking-[0.12em] text-[var(--spa-text-muted)]">
                Ready Soldiers
              </span>
              <strong className="text-[var(--spa-cyan)]">
                {readySeatCount}/{mapSeats.length}
              </strong>
            </TelemetryWell>
          </div>

          {/* Center Zone: Armored Center Status / Alert Bay (Zero Layout Shift) */}
          <div className="relative z-10 flex items-center justify-center min-w-0">
            {!canStart && startBlockers.length > 0 ? (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <div
                      className="relative h-9 px-7 max-w-md inline-flex items-center gap-2 text-[11px] font-mono cursor-help select-none"
                    />
                  }
                >
                  <span
                    aria-hidden="true"
                    className={
                      isMapIncompatBlocker
                        ? 'spa-alert-bay-bg spa-inlet-tone-danger'
                        : 'spa-alert-bay-bg spa-inlet-tone-amber'
                    }
                  />
                  <AlertTriangle
                    className={`relative z-10 size-3.5 shrink-0 ${
                      isMapIncompatBlocker
                        ? 'text-[var(--spa-danger)]'
                        : 'text-[var(--spa-amber-hot)]'
                    }`}
                  />
                  <span
                    className={`relative z-10 truncate [text-shadow:0_1px_2px_rgba(0,0,0,0.92)] ${
                      isMapIncompatBlocker ? 'text-[#ffb4c2]' : 'text-[#ffe0a3]'
                    }`}
                  >
                    {startBlockers[0]}
                  </span>
                  {startBlockers.length > 1 && (
                    <span className="relative z-10 h-4 px-1.5 inline-flex items-center spa-chamfer-sm bg-black/55 border border-current/35 text-[9px] font-bold shrink-0">
                      +{startBlockers.length - 1} more
                    </span>
                  )}
                </TooltipTrigger>
                <TooltipContent side="top" className="max-w-xs p-2.5 font-mono text-[10px]">
                  <div className="text-[9px] uppercase tracking-wider text-slate-400 mb-1">
                    Launch Requirements ({startBlockers.length})
                  </div>
                  <ul className="flex flex-col gap-1 list-disc pl-3.5 text-slate-200">
                    {startBlockers.map((reason, i) => (
                      <li key={i}>{reason}</li>
                    ))}
                  </ul>
                </TooltipContent>
              </Tooltip>
            ) : (
              <div className="relative h-9 px-7 inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold text-[var(--spa-emerald)] [text-shadow:0_1px_2px_rgba(0,0,0,0.92)]">
                <span aria-hidden="true" className="spa-alert-bay-bg spa-inlet-tone-emerald" />
                <CheckCircle2 className="relative z-10 size-3.5 shrink-0" />
                <span className="relative z-10">All Systems Ready</span>
              </div>
            )}
          </div>

          {/* Right Zone: Ready Toggle, Multiplayer Ready Up! Timer, & Primary Launch CTA */}
          <div className="relative z-10 shrink-0 flex items-center gap-2">
            {isMultiplayer && readyCountdownSec > 0 && (
              <TelemetryWell
                tone="amber"
                compact
                contentClassName="h-9 px-3 py-0 flex items-center gap-1.5 text-xs font-mono font-extrabold text-[var(--spa-amber-hot)]"
              >
                <span>STARTING IN {readyCountdownSec}s</span>
              </TelemetryWell>
            )}

            {mySeat && mySeat.kind === SeatKind.Human && onSetReady && (
              <ChamferButton
                type="button"
                variant={myIsReady ? 'telemetry' : 'primary'}
                size="md"
                onClick={handleToggleReady}
                className={
                  myIsReady
                    ? 'shrink-0 border-emerald-400/70 text-emerald-300'
                    : loadoutConflict.hasConflict
                      ? 'shrink-0 opacity-75 border-red-400'
                      : 'shrink-0'
                }
              >
                {myIsReady ? 'Ready ✓' : 'Ready'}
              </ChamferButton>
            )}

            {isMultiplayer && canManageSeats && !allHumansReady && readyCountdownSec === 0 && onStartReadyTimer && (
              <ChamferButton
                type="button"
                variant="primary"
                size="md"
                disabled={!canStartReadyTimer}
                onClick={() => onStartReadyTimer()}
                className="shrink-0"
              >
                Ready Up!
              </ChamferButton>
            )}

            {(!isMultiplayer || allHumansReady || !canManageSeats) && (
              !canStart && startBlockers.length > 0 ? (
                <Tooltip>
                  <TooltipTrigger render={<span className="inline-flex" />}>
                    {launchButton}
                  </TooltipTrigger>
                  <TooltipContent side="top" className="max-w-xs p-2.5 font-mono text-[10px]">
                    <div className="text-[9px] uppercase tracking-wider text-amber-300 mb-1">
                      Cannot Launch Yet
                    </div>
                    <ul className="flex flex-col gap-1 list-disc pl-3.5 text-slate-200">
                      {startBlockers.map((reason, i) => (
                        <li key={i}>{reason}</li>
                      ))}
                    </ul>
                  </TooltipContent>
                </Tooltip>
              ) : (
                launchButton
              )
            )}
          </div>
        </footer>

        {/* Data-Driven Arena Mode Picker Modal */}
        <ArenaModePickerModal
          open={modePickerOpen}
          onOpenChange={setModePickerOpen}
          gameModes={config.gameModes ?? []}
          activeModeKey={activeGameMode?.modeKey ?? hud.gameModeKey ?? 'base_defense'}
          ruleset={config.ruleset}
          selectedMap={selectedMap}
          arenaMaps={arenaMaps}
          onSelectMode={(modeKey) => {
            if (onSetGameMode) {
              onSetGameMode(modeKey);
            } else if (onSetSkirmishMode) {
              onSetSkirmishMode(
                modeKey === 'flagship_battle'
                  ? SkirmishMode.FlagshipBattle
                  : SkirmishMode.BaseDefense
              );
            }
          }}
        />

        {/* PvE / PvP Room Browser (<Dialog>) */}
        <ArenaRoomBrowserDialog
          open={roomBrowserOpen}
          onOpenChange={setRoomBrowserOpen}
          roomId={roomId}
          matchMode={matchMode}
          openRooms={openRooms}
          loadingRooms={loadingRooms}
          roomBusy={roomBusy}
          roomError={roomError}
          onDismissError={() => setRoomError(null)}
          onRefresh={loadOpenRooms}
          onCreateRoom={onCreateRoom}
          onJoinRoom={onJoinRoom}
          onSetRoomBusy={setRoomBusy}
          onSetRoomError={setRoomError}
        />
      </div>
    </TooltipProvider>
  );
};
