// src/components/spacePiratesArena/match/useArenaRoomBootstrap.ts
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  SPAConnectionStatus,
  SPAHudState,
} from '../../../hooks/useSpacePiratesArenaSocket';
import {
  MatchPhase,
  type PracticeRoomConfigInput,
  type SPASeatSnapshot,
  SeatKind,
  SkirmishMode,
} from '../../../parsers/spacePiratesArenaCodec';
import { type MapDefinition, fetchMapDetail, fetchMaps } from '../../../services/mapService';
import {
  type LoreAISnapshot,
  type SPAConfigSnapshot,
  type SPAPlayerLoadout,
  createSPARoom,
  fetchSPAConfig,
  fetchSPACosmeticKits,
  fetchSPACosmeticsCatalog,
  fetchSPALoadouts,
  fetchSPALoreAI,
} from '../../../services/spaService';
import { isHouseAdminRole } from '../../../services/walletService';
import { useCommsUiStore } from '../../../stores/useCommsUiStore';

export const LAST_MAP_STORAGE_KEY = 'spa_last_arena_map_id';

export interface PendingPracticeConfig {
  roomId: string;
  config: PracticeRoomConfigInput;
}

export interface UseArenaRoomBootstrapParams {
  playerId: number;
  playerRole: string;
  refreshNonce: number;
  initialAdminPracticeLab: boolean;
  initialJoinRoomId: string | null;
  onConsumedInitialJoinRoom?: () => void;
  roomId: string;
  setRoomId: React.Dispatch<React.SetStateAction<string>>;
  matchMode: 'pve' | 'pvp' | 'practice';
  setMatchMode: React.Dispatch<React.SetStateAction<'pve' | 'pvp' | 'practice'>>;
  status: SPAConnectionStatus;
  hud: SPAHudState;
  mySeat: SPASeatSnapshot | null;
  isHost: boolean;
  selectLoadout: (slotIndex: number) => void;
  joinSeat: (playerId: number, seatIndex: number, loadoutSlot: number) => void;
  setMap: (mapId: number) => void;
  autoSeatedRoomRef: React.MutableRefObject<string>;
  autoMappedRoomRef: React.MutableRefObject<string>;
  invitedRoomIdRef: React.MutableRefObject<string | null>;
  pendingPracticeConfigRef: React.MutableRefObject<PendingPracticeConfig | null>;
}

export function useArenaRoomBootstrap({
  playerId,
  playerRole,
  refreshNonce,
  initialAdminPracticeLab,
  initialJoinRoomId,
  onConsumedInitialJoinRoom,
  roomId,
  setRoomId,
  matchMode,
  setMatchMode,
  status,
  hud,
  mySeat,
  isHost,
  selectLoadout,
  joinSeat,
  setMap,
  autoSeatedRoomRef,
  autoMappedRoomRef,
  invitedRoomIdRef,
  pendingPracticeConfigRef,
}: UseArenaRoomBootstrapParams) {
  const [config, setConfig] = useState<SPAConfigSnapshot | null>(null);
  const [loadouts, setLoadouts] = useState<SPAPlayerLoadout[]>([]);
  const [loadoutsReady, setLoadoutsReady] = useState<boolean>(false);
  const [arenaMaps, setArenaMaps] = useState<MapDefinition[]>([]);
  const [roomMapOverride, setRoomMapOverride] = useState<MapDefinition | null>(null);
  const [loreAI, setLoreAI] = useState<LoreAISnapshot | null>(null);
  const [selectedLoadoutSlot, setSelectedLoadoutSlot] = useState<number>(1);
  const [error, setError] = useState<string | null>(null);
  const [bootRetryNonce, setBootRetryNonce] = useState<number>(0);

  const prevRoundRef = useRef<number>(0);

  // 1. Bootstrap Arena config, player Arena loadouts, Arena maps, Lore AI Commanders, and an initial PvE room.
  // Decouple room creation from the metadata fetches so the WebSocket handshake overlaps with config/maps/loadouts.
  useEffect(() => {
    let active = true;
    const isRetry = bootRetryNonce > 0;
    setError(null);
    setLoadoutsReady(false);

    const targetInviteRoomId = initialJoinRoomId || invitedRoomIdRef.current;
    const bootingIntoAdminLab = Boolean(
      initialAdminPracticeLab && __ENABLE_ADMIN_TOOLS__ && isHouseAdminRole(playerRole)
    );
    if (targetInviteRoomId) {
      pendingPracticeConfigRef.current = null;
      autoSeatedRoomRef.current = targetInviteRoomId;
      autoMappedRoomRef.current = targetInviteRoomId;
      setRoomId(targetInviteRoomId);
      setMatchMode(targetInviteRoomId.startsWith('practice-') ? 'practice' : 'pvp');
      if (initialJoinRoomId) {
        onConsumedInitialJoinRoom?.();
      }
    } else if (!bootingIntoAdminLab) {
      createSPARoom('pve')
        .then((room) => {
          if (!active || pendingPracticeConfigRef.current) return;
          setRoomId(room.roomId);
          setMatchMode(room.mode);
        })
        .catch((err) => {
          if (active && !pendingPracticeConfigRef.current) {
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

  // 2. Re-fetch live config, loadouts, maps & lore whenever returning from Barracks, Admin, or Map Builder overlay,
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

  // 3. Hydrate uint16 cosmetic wire & pilot cosmetic kit LUT tables from PostgreSQL catalog off the 60Hz tick
  useEffect(() => {
    void fetchSPACosmeticsCatalog();
    void fetchSPACosmeticKits();
  }, []);

  // 4. Auto-seat creator into Seat 0 when entering a newly created PvE or PvP room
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
      joinSeat(playerId, 0, selectedLoadoutSlot);
    }
  }, [
    matchMode,
    status,
    roomId,
    hud.roomId,
    loadoutsReady,
    hud.phase,
    hud.seats,
    mySeat,
    joinSeat,
    playerId,
    selectedLoadoutSlot,
    autoSeatedRoomRef,
  ]);

  // 5. Auto-select default or last-used Arena map in Lobby when room has no map yet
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
      (isHost ||
        (hud.hostPlayerId <= 0 &&
          !hud.seats.some((s) => s.occupied && s.kind === SeatKind.Human)))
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
  }, [
    matchMode,
    status,
    roomId,
    hud.roomId,
    hud.phase,
    hud.mapId,
    hud.hostPlayerId,
    hud.seats,
    isHost,
    arenaMaps,
    config?.ruleset?.defaultArenaMapId,
    handleSetMap,
    autoMappedRoomRef,
  ]);

  // 6. Refresh client-side config snapshot on rematch round transitions so deck costs match reloaded server rules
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

  // 7. Private room map detail fetch so lobby preview and docking manifest/conflict checks work for guests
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

  const activeLoadout = useMemo<SPAPlayerLoadout | null>(() => {
    return loadouts.find((l) => l.slotIndex === selectedLoadoutSlot) || null;
  }, [selectedLoadoutSlot, loadouts]);

  const rulesPreviewConfig = useMemo(() => {
    if (!config) return null;
    return {
      ruleset: config.ruleset,
      units: config.units,
      resources: config.resources,
    };
  }, [config]);

  return {
    config,
    setConfig,
    loadouts,
    setLoadouts,
    loadoutsReady,
    arenaMaps,
    roomMapOverride,
    setRoomMapOverride,
    loreAI,
    selectedLoadoutSlot,
    setSelectedLoadoutSlot,
    error,
    bootRetryNonce,
    setBootRetryNonce,
    handleSetMap,
    effectiveArenaMaps,
    selectedMap,
    activeGameMode,
    activeLoadout,
    rulesPreviewConfig,
  };
}

export interface UseArenaCommsSyncParams {
  roomId: string;
  matchMode: 'pve' | 'pvp' | 'practice';
  hud: SPAHudState;
  isHost: boolean;
  adminPracticeLabMode: boolean;
  activeGameModeDisplayName?: string;
  selectedMapName?: string;
  setRoomOpen: (open: boolean) => void;
}

// 8. Publish live room state to Fleet Comms so players can invite friends or pull their party in 1 click
export function useArenaCommsSync({
  roomId,
  matchMode,
  hud,
  isHost,
  adminPracticeLabMode,
  activeGameModeDisplayName,
  selectedMapName,
  setRoomOpen,
}: UseArenaCommsSyncParams) {
  const { occupiedSeats, maxSeats } = useMemo(() => {
    const nonClosed = hud.seats.filter((s) => s.kind !== SeatKind.Closed);
    const occupied = nonClosed.filter((s) => s.occupied).length;
    const max = nonClosed.length || hud.seats.length || (matchMode === 'practice' ? 2 : 4);
    return { occupiedSeats: occupied, maxSeats: max };
  }, [hud.seats, matchMode]);

  const activeCommsModeName = useMemo(() => {
    if (matchMode === 'practice') {
      return adminPracticeLabMode ? 'Admin Practice Lab' : 'Practice Sandbox';
    }
    return activeGameModeDisplayName || (matchMode === 'pvp' ? 'PvP Arena' : 'PvE Arena');
  }, [matchMode, adminPracticeLabMode, activeGameModeDisplayName]);

  useEffect(() => {
    if (!roomId) {
      useCommsUiStore.getState().setActiveRoom(null);
      return;
    }
    useCommsUiStore.getState().setActiveRoom({
      roomId,
      matchMode,
      gameModeKey: hud.gameModeKey || undefined,
      modeName: activeCommsModeName,
      mapName: selectedMapName,
      isHost,
      roomOpen: hud.roomOpen,
      occupiedSeats,
      maxSeats,
      onSetRoomOpen: setRoomOpen,
    });
  }, [
    roomId,
    matchMode,
    hud.gameModeKey,
    activeCommsModeName,
    selectedMapName,
    isHost,
    hud.roomOpen,
    occupiedSeats,
    maxSeats,
    setRoomOpen,
  ]);

  useEffect(() => {
    return () => {
      useCommsUiStore.getState().setActiveRoom(null);
    };
  }, []);
}
