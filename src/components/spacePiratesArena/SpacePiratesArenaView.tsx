// src/components/spacePiratesArena/SpacePiratesArenaView.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BGM_TRACK_DEFAULT, BGM_TRACK_NONE } from '../../audio/bgmCatalog';
import { spAudio } from '../../audio/spacePiratesAudio';
import { getSeatPaletteColors, useSettingsStore } from '../../config/settingsStore';
import { useHideGlobalNav } from '../../config/shellStore';
import { useMatchTelemetryStream } from '../../hooks/useMatchTelemetryStream';
import { useSpacePiratesArenaSocket } from '../../hooks/useSpacePiratesArenaSocket';
import {
  MatchPhase,
  PracticeAction,
  PracticeDeployScope,
  type PracticeRoomConfigInput,
  SPASeatSnapshot,
  SeatKind,
  SkirmishMode,
} from '../../parsers/spacePiratesArenaCodec';
import { MapDefinition, fetchMapDetail, fetchMaps } from '../../services/mapService';
import {
  LoreAISnapshot,
  SPAConfigSnapshot,
  SPAPlayerLoadout,
  closeSPARoom,
  createSPARoom,
  fetchSPAConfig,
  fetchSPACosmeticsCatalog,
  fetchSPACosmeticKits,
  fetchSPALoadouts,
  fetchSPALoreAI,
} from '../../services/spaService';
import { PlayerSession, isDevTesterOrAdminRole } from '../../services/walletService';
import { useClientSettingsUiStore } from '../common/ClientSettingsSidebar';
import { useDiagnosticsModalStore } from '../../services/diagnosticsCollector';
import { useCommsUiStore } from '../../stores/useCommsUiStore';
import { SpacePiratesArenaRulesModal } from '../admin/SpacePiratesArenaRulesModal';
import { MapPickerModal } from '../common/MapPickerModal';
import { Crown } from 'lucide-react';
import { ChamferButton } from '@/components/ui/tactical';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { ArenaMatchHud } from './ArenaMatchHud';
import { ArenaBgmPickerModal } from './ArenaBgmPickerModal';
import { ArenaHotkeys } from './ArenaHotkeys';
import { ArenaLobbyView } from './ArenaLobbyView';
import { ArenaViewport } from './ArenaViewport';
import { CommsHudOverlay } from '../campaign/CommsHudOverlay';
import {
  ArenaBootErrorScreen,
  ArenaCountdownOverlay,
  ArenaLoadingScreen,
  ArenaRoomClosedScreen,
} from './match/ArenaStatusScreens';
import { ArenaVictoryOverlay } from './match/ArenaVictoryOverlay';
import { useArenaMatchControls } from './match/useArenaMatchControls';
import { PracticeHudOverlay } from './practice/PracticeHudOverlay';
import { PracticeLobbyView } from './practice/PracticeLobbyView';

const LAST_MAP_STORAGE_KEY = 'spa_last_arena_map_id';

export interface SpacePiratesArenaViewProps {
  player: PlayerSession;
  refreshNonce?: number;
  externalOverlayOpen?: boolean;
  initialOpenRoomBrowser?: boolean;
  onConsumedInitialRoomBrowser?: () => void;
  initialJoinRoomId?: string | null;
  onConsumedInitialJoinRoom?: () => void;
  onExitToMenu: () => void;
  onOpenBarracks?: () => void;
  onOpenMapBuilder?: () => void;
  onOpenAdmin?: () => void;
  onOpenSettings?: () => void;
}

export const SpacePiratesArenaView: React.FC<SpacePiratesArenaViewProps> = ({
  player,
  refreshNonce = 0,
  externalOverlayOpen = false,
  initialOpenRoomBrowser = false,
  onConsumedInitialRoomBrowser,
  initialJoinRoomId = null,
  onConsumedInitialJoinRoom,
  onExitToMenu,
  onOpenBarracks,
  onOpenMapBuilder,
  onOpenAdmin,
  onOpenSettings,
}) => {
  const [config, setConfig] = useState<SPAConfigSnapshot | null>(null);
  const [loadouts, setLoadouts] = useState<SPAPlayerLoadout[]>([]);
  const [loadoutsReady, setLoadoutsReady] = useState<boolean>(false);
  const [arenaMaps, setArenaMaps] = useState<MapDefinition[]>([]);
  const [roomMapOverride, setRoomMapOverride] = useState<MapDefinition | null>(null);
  const [loreAI, setLoreAI] = useState<LoreAISnapshot | null>(null);
  const [mapPickerOpen, setMapPickerOpen] = useState<boolean>(false);
  const [bgmPickerOpen, setBgmPickerOpen] = useState<boolean>(false);
  const [rulesModalOpen, setRulesModalOpen] = useState<boolean>(false);
  const [matchMenuOpen, setMatchMenuOpen] = useState<boolean>(false);
  const [selectedLoadoutSlot, setSelectedLoadoutSlot] = useState<number>(1);
  const [error, setError] = useState<string | null>(null);
  const [bootRetryNonce, setBootRetryNonce] = useState<number>(0);

  const [roomId, setRoomId] = useState<string>('');
  const [matchMode, setMatchMode] = useState<'pve' | 'pvp' | 'practice'>('pve');
  const [practiceStagingOpen, setPracticeStagingOpen] = useState<boolean>(false);
  const [practiceLaunching, setPracticeLaunching] = useState<boolean>(false);
  const [practiceLaunchError, setPracticeLaunchError] = useState<string | null>(null);
  const pendingPracticeConfigRef = useRef<{ roomId: string; config: PracticeRoomConfigInput } | null>(null);

  const autoSeatedRoomRef = useRef<string>('');
  const autoMappedRoomRef = useRef<string>('');
  const invitedRoomIdRef = useRef<string | null>(initialJoinRoomId);
  if (initialJoinRoomId) {
    invitedRoomIdRef.current = initialJoinRoomId;
  }
  const intentionalCloseRef = useRef<boolean>(false);
  const prevPhaseRef = useRef<MatchPhase>(MatchPhase.Lobby);
  const prevCountdownSecRef = useRef<number>(0);
  const prevRoundRef = useRef<number>(0);

  const seatColorPalette = useSettingsStore((s) => s.seatColorPalette);
  const seatColors = useMemo(() => getSeatPaletteColors(seatColorPalette), [seatColorPalette]);
  const clientSettingsOpen = useClientSettingsUiStore((s) => s.open);
  const diagnosticsOpen = useDiagnosticsModalStore((s) => s.open);
  const commsModalOpen = useCommsUiStore((s) => s.modalOpen);

  // Bootstrap Arena config, player Arena loadouts, Arena maps, Lore AI Commanders, and an initial PvE room.
  // Decouple room creation from the metadata fetches so the WebSocket handshake overlaps with config/maps/loadouts.
  useEffect(() => {
    let active = true;
    const isRetry = bootRetryNonce > 0;
    setError(null);
    setLoadoutsReady(false);

    const targetInviteRoomId = initialJoinRoomId || invitedRoomIdRef.current;
    if (targetInviteRoomId) {
      autoSeatedRoomRef.current = targetInviteRoomId;
      autoMappedRoomRef.current = targetInviteRoomId;
      setRoomId(targetInviteRoomId);
      setMatchMode('pvp');
      if (initialJoinRoomId) {
        onConsumedInitialJoinRoom?.();
      }
    } else {
      createSPARoom('pve')
        .then((room) => {
          if (!active) return;
          setRoomId(room.roomId);
          setMatchMode(room.mode);
        })
        .catch((err) => {
          if (active) {
            setError(
              err instanceof Error ? err.message : "Failed to initialize Space Pirate's Arena room"
            );
          }
        });
    }

    Promise.all([
      fetchSPAConfig(isRetry),
      fetchSPALoadouts(),
      fetchMaps('arena', true, isRetry),
      fetchSPALoreAI(false, isRetry).catch(() => null),
    ])
      .then(([cfg, ld, maps, lore]) => {
        if (!active) return;
        setConfig(cfg);
        setLoadouts(ld.loadouts);
        setArenaMaps(maps);
        setLoreAI(lore);
        const firstConfigured = ld.loadouts.find((l) =>
          l.squads?.some((sq) => sq.units.length > 0)
        );
        if (firstConfigured) {
          setSelectedLoadoutSlot(firstConfigured.slotIndex);
        } else if (ld.loadouts.length > 0) {
          setSelectedLoadoutSlot(ld.loadouts[0].slotIndex);
        }
        setLoadoutsReady(true);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to initialize Space Pirate's Arena"
          );
        }
      });

    return () => {
      active = false;
    };
  }, [bootRetryNonce]);

  const {
    status,
    latestStateRef,
    consumeLatestSnapshot,
    consumeQueuedSnapshots,
    subscribeServerEvents,
    hud,
    latestCommsEvent,
    mySeat,
    isHost,
    roomOpen,
    roomClosedReason,
    closeRoom,
    setRoomOpen,
    joinSeat,
    leaveSeat,
    configureSeat,
    setMap,
    setSkirmishMode,
    setGameMode,
    setSeatTeam,
    setBgmTrack,
    setFlagshipNav,
    sendFlagshipInput,
    selectLoadout,
    setReady,
    startReadyTimer,
    startMatch,
    resetMatch,
    rematch,
    deploySquad,
    practiceInit,
    sendPracticeCommand,
  } = useSpacePiratesArenaSocket(roomId, matchMode, player.id);

  const lobbyRefreshSyncRef = useRef({
    status,
    phase: hud.phase,
    hasSeat: Boolean(mySeat),
    selectedSlot: selectedLoadoutSlot,
    selectLoadout,
  });
  lobbyRefreshSyncRef.current = {
    status,
    phase: hud.phase,
    hasSeat: Boolean(mySeat),
    selectedSlot: selectedLoadoutSlot,
    selectLoadout,
  };

  // Re-fetch live config, loadouts, maps & lore whenever returning from Barracks, Admin, or Map Builder overlay,
  // and re-sync the seated player's loadout slot with the room server.
  useEffect(() => {
    if (refreshNonce <= 0) return;
    let active = true;
    Promise.all([
      fetchSPAConfig(true),
      fetchSPALoadouts().catch(() => null),
      fetchMaps('arena', true, true),
      fetchSPALoreAI(false, true).catch(() => null),
    ])
      .then(([cfg, ld, maps, lore]) => {
        if (!active) return;
        setConfig(cfg);
        if (ld) {
          setLoadouts(ld.loadouts);
          const sync = lobbyRefreshSyncRef.current;
          const hasUnits = (l?: SPAPlayerLoadout) =>
            Boolean(l?.squads?.some((sq) => sq.units.length > 0));
          const current = ld.loadouts.find((l) => l.slotIndex === sync.selectedSlot);
          let nextSlot = sync.selectedSlot;
          if (!hasUnits(current)) {
            const firstConfigured = ld.loadouts.find((l) => hasUnits(l));
            if (firstConfigured) {
              nextSlot = firstConfigured.slotIndex;
              setSelectedLoadoutSlot(nextSlot);
            }
          }
          if (
            sync.status === 'connected' &&
            sync.hasSeat &&
            (sync.phase === MatchPhase.Lobby || sync.phase === MatchPhase.Finished)
          ) {
            sync.selectLoadout(nextSlot);
          }
        }
        setArenaMaps(maps);
        if (lore) setLoreAI(lore);
      })
      .catch(() => {
        // non-fatal background refresh
      });
    return () => {
      active = false;
    };
  }, [refreshNonce]);

  // Auto-hide GlobalNavHeader whenever an active match canvas (Countdown / Active / Finished) is running
  useHideGlobalNav(hud.phase !== MatchPhase.Lobby && !roomClosedReason);

  const handleSetMap = useCallback(
    (mapId: number) => {
      setMap(mapId);
      try {
        if (mapId > 0) localStorage.setItem(LAST_MAP_STORAGE_KEY, String(mapId));
      } catch {
        // ignore storage errors
      }
    },
    [setMap]
  );

  // Reset intentional-close suppression whenever entering a new room
  useEffect(() => {
    intentionalCloseRef.current = false;
  }, [roomId]);

  // Hydrate uint16 cosmetic wire & pilot cosmetic kit LUT tables from PostgreSQL catalog off the 60Hz tick
  useEffect(() => {
    void fetchSPACosmeticsCatalog();
    void fetchSPACosmeticKits();
  }, []);

  // Auto-seat creator into Seat 0 when entering a newly created PvE or PvP room
  // (joining an existing PvP room presets autoSeatedRoomRef = targetRoomId so guests pick their own seat).
  useEffect(() => {
    if (matchMode === 'practice') return;
    if (
      status === 'connected' &&
      roomId &&
      hud.roomId === roomId &&
      loadoutsReady &&
      hud.phase === MatchPhase.Lobby &&
      !mySeat &&
      autoSeatedRoomRef.current !== roomId &&
      hud.seats.length >= 4 &&
      !hud.seats[0].occupied &&
      hud.seats[0].kind === SeatKind.Human
    ) {
      autoSeatedRoomRef.current = roomId;
      joinSeat(player.id, 0, selectedLoadoutSlot);
    }
  }, [matchMode, status, roomId, hud.roomId, loadoutsReady, hud.phase, hud.seats, mySeat, joinSeat, player.id, selectedLoadoutSlot]);

  // Auto-select default or last-used Arena map in Lobby when room has no map yet
  useEffect(() => {
    if (matchMode === 'practice') return;
    if (
      status === 'connected' &&
      roomId &&
      hud.roomId === roomId &&
      hud.phase === MatchPhase.Lobby &&
      hud.mapId === 0 &&
      arenaMaps.length > 0 &&
      autoMappedRoomRef.current !== roomId &&
      (isHost || (hud.hostPlayerId <= 0 && !hud.seats.some((s) => s.occupied && s.kind === SeatKind.Human)))
    ) {
      autoMappedRoomRef.current = roomId;
      let preferredId = config?.ruleset?.defaultArenaMapId || 0;
      if (!preferredId || !arenaMaps.some((m) => m.id === preferredId)) {
        try {
          const saved = Number(localStorage.getItem(LAST_MAP_STORAGE_KEY) || 0);
          if (saved > 0 && arenaMaps.some((m) => m.id === saved)) {
            preferredId = saved;
          }
        } catch {
          // ignore
        }
      }
      if (!preferredId || !arenaMaps.some((m) => m.id === preferredId)) {
        preferredId = arenaMaps[0].id;
      }
      handleSetMap(preferredId);
    }
    },
    [matchMode, status, roomId, hud.roomId, hud.phase, hud.mapId, hud.hostPlayerId, hud.seats, isHost, arenaMaps, config?.ruleset?.defaultArenaMapId, handleSetMap]
  );

  // Send pending PracticeInit payload ONLY once the new Practice room WebSocket is truly OPEN
  // and has delivered its first snapshot (hud.tick > 0), avoiding the stale 'connected' race from the prior room.
  useEffect(() => {
    const pending = pendingPracticeConfigRef.current;
    if (!pending) return;
    if (
      status === 'connected' &&
      matchMode === 'practice' &&
      roomId === pending.roomId &&
      hud.roomId === pending.roomId &&
      hud.tick > 0
    ) {
      if (practiceInit(pending.config)) {
        pendingPracticeConfigRef.current = null;
        setPracticeLaunching(false);
      }
    }
  }, [status, matchMode, roomId, hud.roomId, hud.tick, practiceInit]);

  // Refresh client-side config snapshot on rematch round transitions so deck costs match reloaded server rules
  useEffect(() => {
    if (hud.roundNumber > 1 && hud.roundNumber !== prevRoundRef.current) {
      prevRoundRef.current = hud.roundNumber;
      fetchSPAConfig(true)
        .then((cfg) => setConfig(cfg))
        .catch(() => {});
    } else if (hud.roundNumber <= 1) {
      prevRoundRef.current = hud.roundNumber;
    }
  }, [hud.roundNumber]);

  const activeMatchBgm = hud.bgmTrack || config?.ruleset?.bgmTrack || BGM_TRACK_DEFAULT;
  const activeMatchBgmRef = useRef<string>(activeMatchBgm);
  activeMatchBgmRef.current = activeMatchBgm;
  const matchBgmOwnedRef = useRef<boolean>(false);

  const stopOwnedMatchBgm = useCallback(() => {
    if (matchBgmOwnedRef.current) {
      matchBgmOwnedRef.current = false;
      spAudio.stopBGM();
    }
  }, []);

  // Wire spAudio BGM + phase/countdown/victory SFX (only stops BGM when this match actually started it)
  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = hud.phase;

    if (hud.phase === MatchPhase.Active && prev !== MatchPhase.Active) {
      const track = activeMatchBgmRef.current;
      matchBgmOwnedRef.current = track !== BGM_TRACK_NONE;
      spAudio.startBGM(track);
    } else if (hud.phase === MatchPhase.Countdown && prev !== MatchPhase.Countdown) {
      setMatchMenuOpen(false);
    } else if (hud.phase === MatchPhase.Finished && prev !== MatchPhase.Finished) {
      stopOwnedMatchBgm();
      setMatchMenuOpen(false);
      const iWon = !!(
        mySeat &&
        (hud.winnerSeatIndex === mySeat.seatIndex ||
          (hud.winnerTeamId > 0 && (mySeat.teamId ?? 0) === hud.winnerTeamId))
      );
      if (iWon) {
        spAudio.playBossJackpot(true);
      } else {
        spAudio.playMatchDefeat();
      }
    } else if (hud.phase === MatchPhase.Lobby && prev !== MatchPhase.Lobby) {
      stopOwnedMatchBgm();
      setMatchMenuOpen(false);
    }
  }, [hud.phase, hud.winnerSeatIndex, mySeat, stopOwnedMatchBgm]);

  // Keep active match BGM synced if config/room snapshot arrives after entering Active phase
  useEffect(() => {
    if (hud.phase !== MatchPhase.Active) return;
    if (spAudio.getDesiredBGMTrack() !== activeMatchBgm) {
      matchBgmOwnedRef.current = activeMatchBgm !== BGM_TRACK_NONE;
      spAudio.startBGM(activeMatchBgm);
    }
  }, [hud.phase, activeMatchBgm]);

  useEffect(() => {
    if (roomClosedReason) {
      stopOwnedMatchBgm();
      setMatchMenuOpen(false);
    }
  }, [roomClosedReason, stopOwnedMatchBgm]);

  useEffect(() => {
    if (hud.phase !== MatchPhase.Lobby && bgmPickerOpen) {
      setBgmPickerOpen(false);
    }
  }, [hud.phase, bgmPickerOpen]);

  useEffect(() => {
    if (hud.phase !== MatchPhase.Countdown) {
      prevCountdownSecRef.current = 0;
      return;
    }
    const sec = Math.ceil(hud.countdownTicks / 60);
    if (sec > 0 && sec !== prevCountdownSecRef.current) {
      prevCountdownSecRef.current = sec;
      spAudio.playBossCountdownTick(sec);
    }
  }, [hud.phase, hud.countdownTicks]);

  useEffect(() => {
    return () => {
      stopOwnedMatchBgm();
    };
  }, [stopOwnedMatchBgm]);

  const handleToggleMatchMenu = useCallback(() => {
    setMatchMenuOpen((prev) => !prev);
  }, []);

  const activeLoadout = useMemo<SPAPlayerLoadout | null>(() => {
    return loadouts.find((l) => l.slotIndex === selectedLoadoutSlot) || null;
  }, [selectedLoadoutSlot, loadouts]);

  const handleLaunchPractice = useCallback(
    async (practiceCfg: PracticeRoomConfigInput, pickedMap: MapDefinition | null) => {
      setPracticeLaunching(true);
      setPracticeLaunchError(null);
      if (pickedMap) {
        setRoomMapOverride(pickedMap);
      }
      if (practiceCfg.deployScope === PracticeDeployScope.FULL_FLEET && practiceCfg.fleetPresetId) {
        const parsedSlot = Number.parseInt(practiceCfg.fleetPresetId, 10);
        if (parsedSlot >= 1 && parsedSlot <= 5) {
          setSelectedLoadoutSlot(parsedSlot);
        }
      }
      try {
        if (matchMode === 'practice' && roomId && status === 'connected') {
          sendPracticeCommand({
            action: PracticeAction.SWAP_LOADOUT,
            roomConfig: practiceCfg,
          });
          setPracticeStagingOpen(false);
          setPracticeLaunching(false);
          return;
        }
        const created = await createSPARoom('practice');
        if (created.mode !== 'practice') {
          setPracticeLaunching(false);
          setPracticeLaunchError(
            'Server returned a PvE room instead of Practice Mode — rebuild & restart the Go backend server.'
          );
          return;
        }
        if (isHost && matchMode === 'pvp' && roomId) {
          intentionalCloseRef.current = true;
          closeRoom();
        } else {
          leaveSeat();
        }
        pendingPracticeConfigRef.current = { roomId: created.roomId, config: practiceCfg };
        autoSeatedRoomRef.current = created.roomId;
        autoMappedRoomRef.current = created.roomId;
        setPracticeStagingOpen(false);
        setRoomId(created.roomId);
        setMatchMode('practice');
      } catch (err) {
        setPracticeLaunching(false);
        setPracticeLaunchError(
          err instanceof Error ? err.message : 'Failed to launch Practice Mode'
        );
      }
    },
    [matchMode, roomId, status, isHost, closeRoom, leaveSeat, sendPracticeCommand]
  );

  const handleBackFromPracticeToLobby = useCallback(async () => {
    setPracticeStagingOpen(false);
    setMatchMenuOpen(false);
    if (matchMode === 'practice') {
      intentionalCloseRef.current = true;
      closeRoom();
      try {
        const created = await createSPARoom('pve');
        autoSeatedRoomRef.current = '';
        autoMappedRoomRef.current = '';
        setRoomId(created.roomId);
        setMatchMode('pve');
      } catch {
        onExitToMenu();
      }
    }
  }, [matchMode, closeRoom, onExitToMenu]);

  const handlePracticeClickWorldPoint = useCallback(
    (worldX: number, worldY: number) => {
      if (matchMode !== 'practice' || hud.phase !== MatchPhase.Active) return;
      const snap = latestStateRef.current;
      if (!snap) return;
      const mySeatIdx = mySeat?.seatIndex ?? 0;
      let bestId = 0;
      let bestDistSq = 68 * 68;
      for (const u of snap.units) {
        if (u.seatIndex !== mySeatIdx) continue;
        const dx = u.pos.x - worldX;
        const dy = u.pos.y - worldY;
        const dSq = dx * dx + dy * dy;
        if (dSq <= bestDistSq) {
          const raw = u.id.startsWith('a') ? u.id.slice(1) : u.id;
          const seq = Number.parseInt(raw, 10);
          if (Number.isFinite(seq) && seq > 0) {
            bestDistSq = dSq;
            bestId = seq;
          }
        }
      }
      if (bestId > 0) {
        sendPracticeCommand({
          action: PracticeAction.SWAP_CONTROLLED_ENTITY,
          targetEntityId: bestId,
        });
      }
    },
    [matchMode, hud.phase, latestStateRef, mySeat?.seatIndex, sendPracticeCommand]
  );

  const handleCreateRoom = useCallback(
    async (mode: 'pve' | 'pvp') => {
      const created = await createSPARoom(mode);
      if (isHost && matchMode === 'pvp' && roomId) {
        intentionalCloseRef.current = true;
        closeRoom();
      } else {
        leaveSeat();
      }
      autoSeatedRoomRef.current = '';
      autoMappedRoomRef.current = '';
      setRoomId(created.roomId);
      setMatchMode(created.mode);
    },
    [isHost, matchMode, roomId, closeRoom, leaveSeat]
  );

  const handleJoinExistingRoom = useCallback(
    (targetRoomId: string, mode: 'pve' | 'pvp') => {
      if (isHost && matchMode === 'pvp' && roomId && roomId !== targetRoomId) {
        intentionalCloseRef.current = true;
        closeRoom();
      } else {
        leaveSeat();
      }
      autoSeatedRoomRef.current = targetRoomId; // let user choose seat in PvP room
      autoMappedRoomRef.current = targetRoomId;
      setRoomId(targetRoomId);
      setMatchMode(mode);
    },
    [isHost, matchMode, roomId, closeRoom, leaveSeat]
  );

  // Allow joining an invited Arena room while SpacePiratesArenaView is already mounted
  useEffect(() => {
    if (!initialJoinRoomId || initialJoinRoomId === roomId) return;
    handleJoinExistingRoom(initialJoinRoomId, 'pvp');
    onConsumedInitialJoinRoom?.();
  }, [initialJoinRoomId, roomId, handleJoinExistingRoom, onConsumedInitialJoinRoom]);

  const handleCloseRoom = useCallback(async () => {
    const closingId = roomId;
    intentionalCloseRef.current = true;
    closeRoom();
    if (closingId) {
      void closeSPARoom(closingId).catch(() => {});
    }
    try {
      const created = await createSPARoom('pve');
      autoSeatedRoomRef.current = '';
      autoMappedRoomRef.current = '';
      setRoomId(created.roomId);
      setMatchMode(created.mode);
    } catch {
      onExitToMenu();
    }
  }, [roomId, closeRoom, onExitToMenu]);

  const handleLeaveRoom = useCallback(async () => {
    intentionalCloseRef.current = true;
    leaveSeat();
    try {
      const created = await createSPARoom('pve');
      autoSeatedRoomRef.current = '';
      autoMappedRoomRef.current = '';
      setRoomId(created.roomId);
      setMatchMode(created.mode);
    } catch {
      onExitToMenu();
    }
  }, [leaveSeat, onExitToMenu]);

  const { events: telemetryEvents, pushDeployEcho } = useMatchTelemetryStream({
    hud,
    mySeatIndex: mySeat?.seatIndex ?? -1,
    latestStateRef,
    subscribeServerEvents,
    config,
  });

  const isOverlayOpenForPilot =
    matchMenuOpen ||
    rulesModalOpen ||
    mapPickerOpen ||
    bgmPickerOpen ||
    externalOverlayOpen ||
    clientSettingsOpen ||
    diagnosticsOpen ||
    commsModalOpen;

  const {
    activeBattalion,
    selectedSquadSlot,
    recentDeploySlot,
    deployCooldown,
    deployErrorFlashNonce,
    pendingDeployRef,
    lastDeployMsRef,
    deployControlsEnabled,
    manualFlagshipEnabled,
    displayMySeat,
    displayHud,
    selectedSquadLocked,
    radialSlots,
    handleDeploySquadWithAudio,
    handleDeploySlotIfValid,
    handleDeployBlocked,
    handleSelectSquadSlot,
    handleToggleBattalion,
    handleFlagshipMoveChange,
    handleFlagshipAimChange,
  } = useArenaMatchControls({
    status,
    hud,
    mySeat,
    latestStateRef,
    config,
    activeLoadout,
    roomId,
    isOverlayOpen: isOverlayOpenForPilot,
    deploySquad,
    sendFlagshipInput,
    pushDeployEcho,
  });

  const handleSelectLoadoutSlot = useCallback(
    (slot: number) => {
      setSelectedLoadoutSlot(slot);
      selectLoadout(slot);
    },
    [selectLoadout]
  );

  const handleLoadoutSaved = useCallback(
    (saved: SPAPlayerLoadout) => {
      setLoadouts((prev) => {
        const next = prev.filter((l) => l.slotIndex !== saved.slotIndex);
        return [...next, saved].sort((a, b) => a.slotIndex - b.slotIndex);
      });
      setSelectedLoadoutSlot(saved.slotIndex);
      selectLoadout(saved.slotIndex);
    },
    [selectLoadout]
  );

  const handleJoinSeat = useCallback(
    (idx: number) => {
      spAudio.unlock();
      spAudio.playSeatJoin();
      joinSeat(player.id, idx, selectedLoadoutSlot);
    },
    [joinSeat, player.id, selectedLoadoutSlot]
  );

  const handleLeaveSeat = useCallback(() => {
    spAudio.playSeatLeave();
    leaveSeat();
  }, [leaveSeat]);

  const handleOpenMapPicker = useCallback(() => setMapPickerOpen(true), []);
  const handleOpenBgmPicker = useCallback(() => setBgmPickerOpen(true), []);
  const handleCloseBgmPicker = useCallback(() => setBgmPickerOpen(false), []);
  const handleOpenRules = useCallback(() => setRulesModalOpen(true), []);
  const handleCloseRules = useCallback(() => setRulesModalOpen(false), []);

  const handleStartMatch = useCallback(() => {
    spAudio.unlock();
    startMatch();
  }, [startMatch]);

  const handleExitLobbyToMenu = useCallback(() => {
    if (isHost && matchMode === 'pvp') {
      intentionalCloseRef.current = true;
      closeRoom();
    } else {
      leaveSeat();
    }
    onExitToMenu();
  }, [isHost, matchMode, closeRoom, leaveSeat, onExitToMenu]);

  const rankedSeats = useMemo<SPASeatSnapshot[]>(() => {
    const active = hud.seats.filter(
      (s) => s.kind !== SeatKind.Closed && (s.occupied || s.eliminated || s.totalHarvested > 0 || s.kills > 0)
    );
    const isSeatWinner = (s: SPASeatSnapshot) =>
      s.seatIndex === hud.winnerSeatIndex ||
      (hud.winnerTeamId > 0 && (s.teamId ?? 0) === hud.winnerTeamId);
    return [...active].sort((a, b) => {
      const aw = isSeatWinner(a);
      const bw = isSeatWinner(b);
      if (aw !== bw) return aw ? -1 : 1;
      if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
      return b.resourceCurrent - a.resourceCurrent || b.totalHarvested - a.totalHarvested;
    });
  }, [hud.seats, hud.winnerSeatIndex, hud.winnerTeamId]);

  // When a room uses a private map (e.g. created by a non-admin host) not in the viewer's own
  // /api/maps list, fetch its read-only detail scoped to the active room so lobby preview and
  // docking manifest/conflict checks work identically for every player in the room.
  useEffect(() => {
    if (!roomId || hud.mapId <= 0 || arenaMaps.some((m) => m.id === hud.mapId)) {
      setRoomMapOverride(null);
      return;
    }
    let active = true;
    fetchMapDetail(hud.mapId, roomId).then((detail) => {
      if (active) {
        setRoomMapOverride(detail);
      }
    });
    return () => {
      active = false;
    };
  }, [roomId, hud.mapId, arenaMaps]);

  const effectiveArenaMaps = useMemo<MapDefinition[]>(() => {
    if (!roomMapOverride || arenaMaps.some((m) => m.id === roomMapOverride.id)) {
      return arenaMaps;
    }
    return [...arenaMaps, roomMapOverride];
  }, [arenaMaps, roomMapOverride]);

  const selectedMap = useMemo(
    () => effectiveArenaMaps.find((m) => m.id === hud.mapId) || null,
    [effectiveArenaMaps, hud.mapId]
  );

  const activeGameMode = useMemo(() => {
    const list = config?.gameModes ?? [];
    if (list.length === 0) return null;
    const key =
      hud.gameModeKey ||
      (hud.skirmishMode === SkirmishMode.FlagshipBattle ? 'flagship_battle' : 'base_defense');
    return list.find((m) => m.modeKey === key) || list[0];
  }, [config?.gameModes, hud.gameModeKey, hud.skirmishMode]);

  const rulesPreviewConfig = useMemo(() => {
    if (!config) return null;
    return {
      ruleset: config.ruleset,
      units: config.units,
      resources: config.resources,
    };
  }, [config]);

  if (roomClosedReason && !intentionalCloseRef.current) {
    return (
      <ArenaRoomClosedScreen
        reason={roomClosedReason}
        onReturnToPrivateLobby={() => {
          void handleLeaveRoom();
        }}
        onExitToMenu={onExitToMenu}
      />
    );
  }

  if (error) {
    return (
      <ArenaBootErrorScreen
        error={error}
        onRetry={() => setBootRetryNonce((n) => n + 1)}
        onExitToMenu={onExitToMenu}
      />
    );
  }

  if (!config) {
    return <ArenaLoadingScreen />;
  }

  if (practiceStagingOpen) {
    return (
      <PracticeLobbyView
        config={config}
        loadouts={loadouts}
        initialArenaMaps={effectiveArenaMaps}
        launching={practiceLaunching}
        launchError={practiceLaunchError}
        onBackToLobby={handleBackFromPracticeToLobby}
        onLaunchPractice={handleLaunchPractice}
      />
    );
  }

  if (hud.phase === MatchPhase.Lobby) {
    if (matchMode === 'practice') {
      return (
        <div className="relative w-full h-full">
          <ArenaLoadingScreen />
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2">
            <ChamferButton
              type="button"
              variant="telemetry"
              size="sm"
              onClick={() => {
                pendingPracticeConfigRef.current = null;
                setPracticeLaunching(false);
                setPracticeStagingOpen(true);
              }}
            >
              <span>Back to Practice Staging</span>
            </ChamferButton>
          </div>
        </div>
      );
    }
    return (
      <>
        <ArenaLobbyView
          playerId={player.id}
          config={config}
          loadouts={loadouts}
          arenaMaps={effectiveArenaMaps}
          loreAI={loreAI}
          selectedLoadoutSlot={selectedLoadoutSlot}
          onSelectLoadoutSlot={handleSelectLoadoutSlot}
          onLoadoutSaved={handleLoadoutSaved}
          roomId={roomId}
          matchMode={matchMode === 'pvp' ? 'pvp' : 'pve'}
          status={status}
          hud={hud}
          mySeat={mySeat}
          isHost={isHost}
          roomOpen={roomOpen}
          initialOpenRoomBrowser={initialOpenRoomBrowser}
          onConsumedInitialRoomBrowser={onConsumedInitialRoomBrowser}
          onSetRoomOpen={setRoomOpen}
          onCloseRoom={handleCloseRoom}
          onLeaveRoom={handleLeaveRoom}
          onJoinSeat={handleJoinSeat}
          onLeaveSeat={handleLeaveSeat}
          onConfigureSeat={configureSeat}
          onSetMap={handleSetMap}
          onSetSkirmishMode={setSkirmishMode}
          onSetGameMode={setGameMode}
          onSetSeatTeam={setSeatTeam}
          onOpenMapPicker={handleOpenMapPicker}
          onOpenBgmPicker={handleOpenBgmPicker}
          onOpenRules={handleOpenRules}
          onOpenBarracks={onOpenBarracks}
          onOpenAdmin={onOpenAdmin}
          onOpenPractice={() => {
            setPracticeLaunchError(null);
            setPracticeStagingOpen(true);
          }}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinExistingRoom}
          onSetReady={setReady}
          onStartReadyTimer={startReadyTimer}
          onStartMatch={handleStartMatch}
          onExitToMenu={handleExitLobbyToMenu}
        />

        {mapPickerOpen && (
          <MapPickerModal
            mode="arena"
            initialMapId={hud.mapId}
            subtitle={`Room: ${roomId} · ${matchMode.toUpperCase()} Arena`}
            backLabel="Arena Lobby"
            onBack={() => setMapPickerOpen(false)}
            onLaunch={(pickedMapId) => {
              handleSetMap(pickedMapId);
              setMapPickerOpen(false);
            }}
            onOpenMapBuilder={() => {
              setMapPickerOpen(false);
              onOpenMapBuilder?.();
            }}
          />
        )}

        <ArenaBgmPickerModal
          open={bgmPickerOpen}
          currentTrack={hud.bgmTrack || config.ruleset.bgmTrack || BGM_TRACK_DEFAULT}
          defaultTrack={config.ruleset.bgmTrack || BGM_TRACK_DEFAULT}
          canEdit={
            isHost ||
            (hud.hostPlayerId <= 0 &&
              !hud.seats.some((s) => s.occupied && s.kind === SeatKind.Human))
          }
          onSelectTrack={setBgmTrack}
          onClose={handleCloseBgmPicker}
        />

        {rulesModalOpen && (
          <SpacePiratesArenaRulesModal
            open={rulesModalOpen}
            onClose={handleCloseRules}
            config={rulesPreviewConfig}
            activeMode={activeGameMode}
          />
        )}
      </>
    );
  }

  const countdownSec = Math.ceil(hud.countdownTicks / 60);

  return (
    <div className="fixed inset-0 w-screen h-screen bg-[#06070a] overflow-hidden select-none flex">
      {/* Full-Bleed Playable Arena Canvas with Central Bottom Cockpit Cutout HUD */}
      <div className="relative flex-1 min-w-0 min-h-0 h-full">
        <div className="absolute inset-0">
          <ArenaViewport
            latestStateRef={latestStateRef}
            consumeLatestSnapshot={consumeLatestSnapshot}
            consumeQueuedSnapshots={consumeQueuedSnapshots}
            resources={config.resources}
            units={config.units}
            mySeatIndex={mySeat?.seatIndex ?? -1}
            manualControlEnabled={manualFlagshipEnabled}
            onFlagshipAimChange={handleFlagshipAimChange}
            selectedSquadLocked={selectedSquadLocked}
            activeBattalion={activeBattalion}
            radialSlots={radialSlots}
            deployControlsEnabled={deployControlsEnabled}
            onToggleBattalion={handleToggleBattalion}
            onSelectSquadSlot={handleSelectSquadSlot}
            onDeploySquad={handleDeploySlotIfValid}
            deployCooldown={deployCooldown}
            recentDeploySlot={recentDeploySlot}
            deployErrorFlashNonce={deployErrorFlashNonce}
            onClickWorldPoint={
              matchMode === 'practice' ? handlePracticeClickWorldPoint : undefined
            }
          />
        </div>

        {/* Practice Mode Collapsible Drawer, Telemetry Dock & Squad/Fleet Command Bar */}
        {matchMode === 'practice' && hud.phase === MatchPhase.Active && (
          <PracticeHudOverlay
            config={config}
            loreAI={loreAI}
            telemetry={hud.practiceTelemetry}
            mySeat={mySeat}
            latestStateRef={latestStateRef}
            arenaWidth={hud.arenaWidth}
            arenaHeight={hud.arenaHeight}
            isDialogOpen={isOverlayOpenForPilot}
            onSendCommand={sendPracticeCommand}
            onSetFlagshipNav={setFlagshipNav}
            onOpenStaging={() => {
              setMatchMenuOpen(false);
              setPracticeStagingOpen(true);
            }}
          />
        )}

        {/* Playable Arena Overlay */}
        <div className="pointer-events-none absolute inset-0 z-30">
          {/* Non-blocking Live Combat Comms-HUD (top-center) */}
          {hud.phase === MatchPhase.Active && (
            <CommsHudOverlay incomingEvent={latestCommsEvent} topOffsetPx={12} />
          )}

          {/* Countdown Overlay (Opaque Bulkhead Plate, Zero backdrop-filter) */}
          {hud.phase === MatchPhase.Countdown && (
            <ArenaCountdownOverlay
              roundNumber={hud.roundNumber}
              countdownSec={countdownSec}
              mapName={selectedMap?.name}
            />
          )}

          {/* Finished Victory & In-Place Rematch Overlay */}
          {hud.phase === MatchPhase.Finished && (
            <ArenaVictoryOverlay
              hud={hud}
              mySeat={mySeat}
              myPlayerId={player.id}
              rankedSeats={rankedSeats}
              seatColors={seatColors}
              loadouts={loadouts}
              selectedLoadoutSlot={selectedLoadoutSlot}
              selectedMap={selectedMap}
              isHost={isHost}
              matchMode={matchMode === 'pvp' ? 'pvp' : 'pve'}
              onSelectLoadoutSlot={handleSelectLoadoutSlot}
              onOpenMapPicker={handleOpenMapPicker}
              onRematch={rematch}
              onReturnToLobby={resetMatch}
              onExitToMenu={handleExitLobbyToMenu}
            />
          )}
        </div>

        {onOpenAdmin && hud.phase === MatchPhase.Finished && (
          <TooltipProvider delay={150}>
            <Tooltip>
              <TooltipTrigger
                render={
                  <ChamferButton
                    type="button"
                    variant="telemetry"
                    size="sm"
                    onClick={onOpenAdmin}
                    className="absolute top-3 right-3 z-40"
                  />
                }
              >
                <Crown className="size-3.5 text-[var(--spa-amber-hot)]" />
                <span>Live Balance</span>
              </TooltipTrigger>
              <TooltipContent side="left" className="font-mono text-[10px]">
                Quick-tweak DB balance before triggering Rematch
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}

        {/* Minimal Corner Live HUD Trigger + Fortnite-Style Live Pause, Telemetry & Comms/Party Pop-Out */}
        <ArenaMatchHud
          player={player}
          status={status}
          hud={displayHud}
          mySeat={displayMySeat}
          latestStateRef={latestStateRef}
          config={config}
          activeLoadout={activeLoadout}
          open={
            matchMenuOpen &&
            (hud.phase === MatchPhase.Active || hud.phase === MatchPhase.Countdown)
          }
          onOpenChange={setMatchMenuOpen}
          roomId={hud.roomId}
          roundNumber={hud.roundNumber}
          isHost={isHost}
          matchMode={matchMode}
          onRematch={rematch}
          onResetMatch={
            matchMode === 'practice'
              ? () => {
                  setMatchMenuOpen(false);
                  handleBackFromPracticeToLobby();
                }
              : resetMatch
          }
          onOpenSettings={onOpenSettings}
          onExitToMenu={handleExitLobbyToMenu}
          onJoinArenaRoom={(targetRoomId) => {
            setMatchMenuOpen(false);
            handleJoinExistingRoom(targetRoomId, 'pvp');
          }}
          activeBattalion={activeBattalion}
          selectedSquadSlot={selectedSquadSlot}
          onToggleBattalion={handleToggleBattalion}
          onDeploySquad={handleDeploySquadWithAudio}
          recentDeploySlot={recentDeploySlot}
          telemetryEvents={telemetryEvents}
          deployCooldownEndMs={deployCooldown.endMs}
          deployCooldownDurationMs={deployCooldown.durationMs}
          canAccessDiagnostics={isDevTesterOrAdminRole(player.role)}
        />
      </div>

      {/* Dedicated Match Hotkeys Controller (auto-unmounts when returning to ArenaLobbyView) */}
      <ArenaHotkeys
        status={status}
        hud={displayHud}
        mySeat={displayMySeat}
        latestStateRef={latestStateRef}
        pendingDeployRef={pendingDeployRef}
        lastDeployMsRef={lastDeployMsRef}
        config={config}
        activeLoadout={activeLoadout}
        activeBattalion={activeBattalion}
        onToggleBattalion={handleToggleBattalion}
        isPaused={matchMenuOpen}
        isModalOpen={
          rulesModalOpen ||
          mapPickerOpen ||
          bgmPickerOpen ||
          externalOverlayOpen ||
          diagnosticsOpen ||
          commsModalOpen
        }
        isLobbyOpen={false}
        manualFlagshipEnabled={manualFlagshipEnabled}
        onFlagshipMoveChange={handleFlagshipMoveChange}
        onDeploySquad={handleDeploySquadWithAudio}
        onDeployBlocked={handleDeployBlocked}
        onToggleMenu={handleToggleMatchMenu}
        escapeManagedByDialog
        disableDeployDigitHotkeys={
          matchMode === 'practice' &&
          hud.practiceTelemetry?.deployScope !== PracticeDeployScope.FULL_FLEET
        }
      />

      {/* Host Map Picker during Finished screen */}
      {mapPickerOpen && (
        <MapPickerModal
          mode="arena"
          initialMapId={hud.mapId}
          subtitle={`Next Rematch Sector · Room ${roomId}`}
          backLabel="Victory Screen"
          onBack={() => setMapPickerOpen(false)}
          onLaunch={(pickedMapId) => {
            handleSetMap(pickedMapId);
            setMapPickerOpen(false);
          }}
          onOpenMapBuilder={() => {
            setMapPickerOpen(false);
            onOpenMapBuilder?.();
          }}
        />
      )}
    </div>
  );
};
