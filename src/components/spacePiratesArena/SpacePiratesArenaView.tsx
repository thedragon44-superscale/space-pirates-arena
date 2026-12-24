// src/components/spacePiratesArena/SpacePiratesArenaView.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BGM_TRACK_DEFAULT, BGM_TRACK_NONE } from '../../audio/bgmCatalog';
import { spAudio } from '../../audio/spacePiratesAudio';
import { getSeatPaletteColors, useSettingsStore } from '../../config/settingsStore';
import { useHideGlobalNav } from '../../config/shellStore';
import { useMatchTelemetryStream } from '../../hooks/useMatchTelemetryStream';
import { useSpacePiratesArenaSocket } from '../../hooks/useSpacePiratesArenaSocket';
import {
  EliminationReason,
  MatchPhase,
  SPASeatSnapshot,
  SeatKind,
  SkirmishMode,
  WinReason,
} from '../../parsers/spacePiratesArenaCodec';
import { MapDefinition, fetchMapDetail, fetchMaps } from '../../services/mapService';
import {
  LoreAISnapshot,
  SPAConfigSnapshot,
  SPAPlayerLoadout,
  closeSPARoom,
  computeSPASquadCost,
  createSPARoom,
  fetchSPAConfig,
  fetchSPACosmeticsCatalog,
  fetchSPACosmeticKits,
  fetchSPALoadouts,
  fetchSPALoreAI,
} from '../../services/spaService';
import { PlayerSession, isDevTesterOrAdminRole } from '../../services/walletService';
import { SpacePiratesArenaRulesModal } from '../admin/SpacePiratesArenaRulesModal';
import { useClientSettingsUiStore } from '../common/ClientSettingsSidebar';
import { MapPickerModal } from '../common/MapPickerModal';
import {
  Clock,
  Crown,
  LogOut,
  Map as MapIcon,
  Monitor,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import {
  ChamferButton,
  TacticalFrame,
  TelemetryWell,
} from '@/components/ui/tactical';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { ArenaBottomBar } from './ArenaBottomBar';
import { ArenaBgmPickerModal } from './ArenaBgmPickerModal';
import { ArenaHotkeys } from './ArenaHotkeys';
import { ArenaLobbyView } from './ArenaLobbyView';
import { ArenaViewport } from './ArenaViewport';
import { CommsHudOverlay } from '../campaign/CommsHudOverlay';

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

function formatElimLabel(reason: EliminationReason): string {
  switch (reason) {
    case EliminationReason.BaseDestroyed:
      return 'Base Destroyed';
    case EliminationReason.BankruptNoUnits:
      return 'Fleet Wiped';
    case EliminationReason.Forfeit:
      return 'Forfeit';
    default:
      return 'Eliminated';
  }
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
  const [confirmExitMenu, setConfirmExitMenu] = useState<boolean>(false);
  const [selectedLoadoutSlot, setSelectedLoadoutSlot] = useState<number>(1);
  const [activeBattalion, setActiveBattalion] = useState<1 | 2>(1);
  const [selectedSquadRow, setSelectedSquadRow] = useState<number>(0);
  const [recentDeploySlot, setRecentDeploySlot] = useState<number | null>(null);
  const [deployCooldown, setDeployCooldown] = useState<{ endMs: number; durationMs: number }>({
    endMs: 0,
    durationMs: 0,
  });
  const flagshipInputRef = useRef({
    moveForward: 0,
    moveStrafe: 0,
    aimX: 0,
    aimY: 0,
    hasAim: false,
    manualFire: false,
  });
  const lastFlagshipSendMsRef = useRef<number>(0);
  const flagshipTrailingTimerRef = useRef<number | null>(null);
  const deployPulseTimerRef = useRef<number | null>(null);
  const [pendingDeploy, setPendingDeploy] = useState<{
    cost: number;
    units: number;
    baseResource: number;
    baseUnits: number;
  } | null>(null);
  const pendingDeployRef = useRef<{ cost: number; units: number } | null>(null);
  const lastDeployMsRef = useRef<number>(0);
  const pendingDeployTimerRef = useRef<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bootRetryNonce, setBootRetryNonce] = useState<number>(0);

  const [roomId, setRoomId] = useState<string>('');
  const [matchMode, setMatchMode] = useState<'pve' | 'pvp'>('pve');

  const autoSeatedRoomRef = useRef<string>('');
  const autoMappedRoomRef = useRef<string>('');
  const intentionalCloseRef = useRef<boolean>(false);
  const prevPhaseRef = useRef<MatchPhase>(MatchPhase.Lobby);
  const prevCountdownSecRef = useRef<number>(0);
  const prevRoundRef = useRef<number>(0);

  const audioMuted = useSettingsStore((s) => s.audioMuted);
  const sfxVolume = useSettingsStore((s) => s.sfxVolume);
  const musicVolume = useSettingsStore((s) => s.musicVolume);
  const matchDialogueEnabled = useSettingsStore((s) => s.matchDialogueEnabled);
  const matchHudSide = useSettingsStore((s) => s.matchHudSide);
  const showMatchControlsRibbon = useSettingsStore((s) => s.showMatchControlsRibbon);
  const seatColorPalette = useSettingsStore((s) => s.seatColorPalette);
  const seatColors = useMemo(() => getSeatPaletteColors(seatColorPalette), [seatColorPalette]);
  const setSetting = useSettingsStore((s) => s.setSetting);

  // Bootstrap Arena config, player Arena loadouts, Arena maps, Lore AI Commanders, and an initial PvE room.
  // Decouple room creation from the metadata fetches so the WebSocket handshake overlaps with config/maps/loadouts.
  useEffect(() => {
    let active = true;
    const isRetry = bootRetryNonce > 0;
    setError(null);
    setLoadoutsReady(false);

    if (initialJoinRoomId && !isRetry) {
      autoSeatedRoomRef.current = initialJoinRoomId;
      autoMappedRoomRef.current = initialJoinRoomId;
      setRoomId(initialJoinRoomId);
      setMatchMode('pvp');
      onConsumedInitialJoinRoom?.();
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
    setBgmTrack,
    sendFlagshipInput,
    selectLoadout,
    setReady,
    startReadyTimer,
    startMatch,
    resetMatch,
    rematch,
    deploySquad,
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
  }, [status, roomId, hud.roomId, loadoutsReady, hud.phase, hud.seats, mySeat, joinSeat, player.id, selectedLoadoutSlot]);

  // Auto-select default or last-used Arena map in Lobby when room has no map yet
  useEffect(() => {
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
    [status, roomId, hud.roomId, hud.phase, hud.mapId, hud.hostPlayerId, hud.seats, isHost, arenaMaps, config?.ruleset?.defaultArenaMapId, handleSetMap]
  );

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
    } else if (hud.phase === MatchPhase.Finished && prev !== MatchPhase.Finished) {
      stopOwnedMatchBgm();
      setMatchMenuOpen(false);
      setConfirmExitMenu(false);
      const iWon = !!(mySeat && hud.winnerSeatIndex === mySeat.seatIndex);
      spAudio.playBossJackpot(iWon);
    } else if (hud.phase === MatchPhase.Lobby && prev !== MatchPhase.Lobby) {
      stopOwnedMatchBgm();
      setMatchMenuOpen(false);
      setConfirmExitMenu(false);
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
      setConfirmExitMenu(false);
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
      if (deployPulseTimerRef.current !== null) {
        window.clearTimeout(deployPulseTimerRef.current);
      }
      if (pendingDeployTimerRef.current !== null) {
        window.clearTimeout(pendingDeployTimerRef.current);
      }
    };
  }, []);

  // Reconcile optimistic deploy overlay as soon as authoritative server echo updates resources or ship count
  useEffect(() => {
    if (!pendingDeploy) return;
    const confirmed =
      hud.phase !== MatchPhase.Active ||
      !mySeat ||
      mySeat.resourceCurrent < pendingDeploy.baseResource ||
      mySeat.activeUnitCount > pendingDeploy.baseUnits;
    if (confirmed) {
      if (pendingDeployTimerRef.current !== null) {
        window.clearTimeout(pendingDeployTimerRef.current);
        pendingDeployTimerRef.current = null;
      }
      pendingDeployRef.current = null;
      setPendingDeploy(null);
    }
  }, [pendingDeploy, hud.phase, hud.roundNumber, mySeat]);

  const handleToggleMatchMenu = useCallback(() => {
    setConfirmExitMenu(false);
    setMatchMenuOpen((prev) => !prev);
  }, []);

  const activeLoadout = useMemo<SPAPlayerLoadout | null>(() => {
    return loadouts.find((l) => l.slotIndex === selectedLoadoutSlot) || null;
  }, [selectedLoadoutSlot, loadouts]);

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
    config,
  });

  const handleDeploySquadWithAudio = useCallback(
    (compId: number) => {
      const nowMs = performance.now();
      lastDeployMsRef.current = nowMs;
      const cooldownTicks = config?.ruleset.deployCooldownTicks ?? 0;
      if (cooldownTicks > 0) {
        const durationMs = (cooldownTicks * 1000) / 60;
        setDeployCooldown({ endMs: nowMs + durationMs, durationMs });
      }
      spAudio.unlock();
      spAudio.playDeployUnit(4, 1);
      setRecentDeploySlot(compId);
      if (deployPulseTimerRef.current !== null) {
        window.clearTimeout(deployPulseTimerRef.current);
      }
      deployPulseTimerRef.current = window.setTimeout(() => {
        deployPulseTimerRef.current = null;
        setRecentDeploySlot(null);
      }, 220);

      // Immediate 0ms optimistic deduction preview until authoritative server confirmation arrives (or 400ms safety timeout)
      if (config && activeLoadout && mySeat && hud.phase === MatchPhase.Active) {
        const sq = activeLoadout.squads.find((s) => s.id === compId);
        if (sq && sq.units.length > 0) {
          const cost = computeSPASquadCost(sq, config.units, config.ruleset.squadCostMultiplier);
          if (cost > 0) {
            pushDeployEcho(sq.name || `Squad ${sq.id}`, cost);
            const prevSync = pendingDeployRef.current;
            pendingDeployRef.current = prevSync
              ? { cost: prevSync.cost + cost, units: prevSync.units + sq.units.length }
              : { cost, units: sq.units.length };
            setPendingDeploy((prev) =>
              prev
                ? {
                    ...prev,
                    cost: prev.cost + cost,
                    units: prev.units + sq.units.length,
                  }
                : {
                    cost,
                    units: sq.units.length,
                    baseResource: mySeat.resourceCurrent,
                    baseUnits: mySeat.activeUnitCount,
                  }
            );
            if (pendingDeployTimerRef.current !== null) {
              window.clearTimeout(pendingDeployTimerRef.current);
            }
            pendingDeployTimerRef.current = window.setTimeout(() => {
              pendingDeployTimerRef.current = null;
              pendingDeployRef.current = null;
              setPendingDeploy(null);
            }, 400);
          }
        }
      }

      setActiveBattalion(compId > 4 ? 2 : 1);
      setSelectedSquadRow((compId - 1) % 4);
      deploySquad(compId);
    },
    [deploySquad, config, activeLoadout, mySeat, hud.phase, pushDeployEcho]
  );

  const selectedSquadSlot = activeBattalion === 1 ? selectedSquadRow + 1 : selectedSquadRow + 5;

  const getPopulatedRowsForBattalion = useCallback(
    (bat: 1 | 2): number[] => {
      if (!activeLoadout) return [];
      const base = bat === 1 ? 1 : 5;
      const rows: number[] = [];
      for (let r = 0; r < 4; r++) {
        const sq = activeLoadout.squads.find((s) => s.id === base + r);
        if (sq && sq.units.length > 0) rows.push(r);
      }
      return rows;
    },
    [activeLoadout]
  );

  const handleToggleBattalion = useCallback(() => {
    setActiveBattalion((prevBat) => {
      const nextBat: 1 | 2 = prevBat === 1 ? 2 : 1;
      const populated = getPopulatedRowsForBattalion(nextBat);
      if (populated.length > 0) {
        setSelectedSquadRow((prevRow) =>
          populated.includes(prevRow) ? prevRow : populated[0]
        );
      }
      return nextBat;
    });
  }, [getPopulatedRowsForBattalion]);

  const handleScrollSquad = useCallback(
    (delta: 1 | -1) => {
      const populated = getPopulatedRowsForBattalion(activeBattalion);
      setSelectedSquadRow((prevRow) => {
        if (populated.length === 0) {
          return (prevRow + delta + 4) % 4;
        }
        const idx = populated.indexOf(prevRow);
        if (idx === -1) {
          return delta > 0 ? populated[0] : populated[populated.length - 1];
        }
        return populated[(idx + delta + populated.length) % populated.length];
      });
    },
    [activeBattalion, getPopulatedRowsForBattalion]
  );

  // Keep highlighted squad row pointing at a populated slot when loadout changes
  useEffect(() => {
    const populated = getPopulatedRowsForBattalion(activeBattalion);
    if (populated.length > 0 && !populated.includes(selectedSquadRow)) {
      setSelectedSquadRow(populated[0]);
    }
  }, [activeBattalion, selectedSquadRow, getPopulatedRowsForBattalion]);

  const activeGameModeForPilot = config?.gameModes?.find((m) => m.modeKey === hud.gameModeKey) ?? null;
  const deployLocksOnFlagshipLoss = Boolean(
    activeGameModeForPilot?.rules.spawnFlagship && activeGameModeForPilot.rules.flagshipLossLocksDeploy
  );
  const modeHasFlagship =
    Boolean(
      activeGameModeForPilot
        ? activeGameModeForPilot.rules.spawnFlagship
        : hud.skirmishMode === SkirmishMode.FlagshipBattle
    ) || Boolean(mySeat?.flagshipAlive);
  const isOverlayOpenForPilot =
    matchMenuOpen || rulesModalOpen || mapPickerOpen || bgmPickerOpen || externalOverlayOpen;
  const deployControlsEnabled =
    status === 'connected' &&
    !isOverlayOpenForPilot &&
    (hud.phase === MatchPhase.Active || hud.phase === MatchPhase.Countdown) &&
    Boolean(
      mySeat &&
        !mySeat.eliminated &&
        mySeat.baseAlive &&
        !(hud.phase === MatchPhase.Active && deployLocksOnFlagshipLoss && !mySeat.flagshipAlive)
    );

  const handleRightClickDeploy = useCallback(() => {
    if (
      status !== 'connected' ||
      hud.phase !== MatchPhase.Active ||
      isOverlayOpenForPilot ||
      !activeLoadout ||
      !mySeat
    ) {
      return;
    }
    const cooldownTicks = config?.ruleset.deployCooldownTicks ?? 0;
    if (cooldownTicks > 0 && lastDeployMsRef.current > 0) {
      const minIntervalMs = (cooldownTicks * 1000) / 60 - 10;
      if (performance.now() - lastDeployMsRef.current < minIntervalMs) {
        return;
      }
    }
    const sq = activeLoadout.squads.find((s) => s.id === selectedSquadSlot);
    if (!sq || sq.units.length === 0) return;
    const cost = config
      ? computeSPASquadCost(sq, config.units, config.ruleset.squadCostMultiplier)
      : 0;
    const liveSeat = latestStateRef.current?.seats?.[mySeat.seatIndex] ?? mySeat;
    if (
      liveSeat.eliminated ||
      !liveSeat.baseAlive ||
      (deployLocksOnFlagshipLoss && !liveSeat.flagshipAlive)
    ) {
      return;
    }
    const pendingCost = pendingDeployRef.current?.cost ?? 0;
    const pendingUnits = pendingDeployRef.current?.units ?? 0;
    const resCurrent = Math.max(0, (liveSeat.resourceCurrent ?? 0) - pendingCost);
    const shipCount = (liveSeat.activeUnitCount ?? 0) + pendingUnits;
    const shipCap =
      latestStateRef.current?.maxActiveUnitsPerSeat || hud.maxActiveUnitsPerSeat || 40;
    if (cost > 0 && resCurrent >= cost && shipCount + sq.units.length <= shipCap) {
      handleDeploySquadWithAudio(sq.id);
    }
  }, [
    status,
    hud.phase,
    hud.maxActiveUnitsPerSeat,
    isOverlayOpenForPilot,
    activeLoadout,
    mySeat,
    selectedSquadSlot,
    config,
    latestStateRef,
    deployLocksOnFlagshipLoss,
    handleDeploySquadWithAudio,
  ]);
  const hasLiveFlagship = Boolean(
    mySeat &&
      !mySeat.eliminated &&
      (hud.phase === MatchPhase.Countdown
        ? mySeat.flagshipAlive || (modeHasFlagship && mySeat.baseAlive)
        : mySeat.flagshipAlive)
  );
  const manualFlagshipEnabled =
    status === 'connected' &&
    modeHasFlagship &&
    !isOverlayOpenForPilot &&
    (hud.phase === MatchPhase.Active || hud.phase === MatchPhase.Countdown) &&
    hasLiveFlagship;

  const flushFlagshipInput = useCallback(
    (force = false) => {
      const now = performance.now();
      const elapsed = now - lastFlagshipSendMsRef.current;
      if (!force && elapsed < 40) {
        if (flagshipTrailingTimerRef.current === null) {
          flagshipTrailingTimerRef.current = window.setTimeout(() => {
            flagshipTrailingTimerRef.current = null;
            lastFlagshipSendMsRef.current = performance.now();
            const inp = flagshipInputRef.current;
            sendFlagshipInput(
              inp.moveForward,
              inp.moveStrafe,
              inp.aimX,
              inp.aimY,
              inp.hasAim,
              inp.manualFire
            );
          }, Math.max(8, 40 - elapsed));
        }
        return;
      }
      if (flagshipTrailingTimerRef.current !== null) {
        window.clearTimeout(flagshipTrailingTimerRef.current);
        flagshipTrailingTimerRef.current = null;
      }
      lastFlagshipSendMsRef.current = now;
      const inp = flagshipInputRef.current;
      sendFlagshipInput(
        inp.moveForward,
        inp.moveStrafe,
        inp.aimX,
        inp.aimY,
        inp.hasAim,
        inp.manualFire
      );
    },
    [sendFlagshipInput]
  );

  const handleFlagshipMoveChange = useCallback(
    (moveForward: number, moveStrafe: number) => {
      flagshipInputRef.current.moveForward = moveForward;
      flagshipInputRef.current.moveStrafe = moveStrafe;
      flushFlagshipInput(true);
    },
    [flushFlagshipInput]
  );

  const handleFlagshipAimChange = useCallback(
    (aimX: number, aimY: number, isFiring: boolean, immediate = false) => {
      flagshipInputRef.current.aimX = aimX;
      flagshipInputRef.current.aimY = aimY;
      flagshipInputRef.current.hasAim = true;
      flagshipInputRef.current.manualFire = isFiring;
      flushFlagshipInput(immediate);
    },
    [flushFlagshipInput]
  );

  // Keep server deadman timer alive while holding movement keys or fire button,
  // and immediately zero thrust/fire if overlay opens or match leaves Active.
  useEffect(() => {
    if (!manualFlagshipEnabled) {
      if (flagshipTrailingTimerRef.current !== null) {
        window.clearTimeout(flagshipTrailingTimerRef.current);
        flagshipTrailingTimerRef.current = null;
      }
      const inp = flagshipInputRef.current;
      if (inp.moveForward !== 0 || inp.moveStrafe !== 0 || inp.manualFire) {
        inp.moveForward = 0;
        inp.moveStrafe = 0;
        inp.manualFire = false;
        flushFlagshipInput(true);
      }
      return;
    }
    const timer = window.setInterval(() => {
      const inp = flagshipInputRef.current;
      if (inp.moveForward !== 0 || inp.moveStrafe !== 0 || inp.manualFire) {
        flushFlagshipInput(true);
      }
    }, 50);
    return () => {
      window.clearInterval(timer);
      if (flagshipTrailingTimerRef.current !== null) {
        window.clearTimeout(flagshipTrailingTimerRef.current);
        flagshipTrailingTimerRef.current = null;
      }
    };
  }, [manualFlagshipEnabled, flushFlagshipInput]);

  // Reset active battalion, highlighted squad, deploy cooldown, and stale flagship aim on Lobby / Countdown / Finished / round change
  useEffect(() => {
    if (hud.phase === MatchPhase.Lobby || hud.phase === MatchPhase.Countdown || hud.phase === MatchPhase.Finished) {
      flagshipInputRef.current.hasAim = false;
      flagshipInputRef.current.aimX = 0;
      flagshipInputRef.current.aimY = 0;
      setDeployCooldown({ endMs: 0, durationMs: 0 });
      if (hud.phase !== MatchPhase.Finished) {
        setActiveBattalion(1);
        const populated = getPopulatedRowsForBattalion(1);
        setSelectedSquadRow(populated.length > 0 ? populated[0] : 0);
      }
    }
  }, [hud.phase, hud.roundNumber, roomId, getPopulatedRowsForBattalion]);

  const displayMySeat = useMemo<SPASeatSnapshot | null>(() => {
    if (!mySeat || !pendingDeploy) return mySeat;
    return {
      ...mySeat,
      resourceCurrent: Math.max(0, mySeat.resourceCurrent - pendingDeploy.cost),
      activeUnitCount: Math.min(
        hud.maxActiveUnitsPerSeat || 40,
        mySeat.activeUnitCount + pendingDeploy.units
      ),
    };
  }, [mySeat, pendingDeploy, hud.maxActiveUnitsPerSeat]);

  const displayHud = useMemo(() => {
    if (!displayMySeat || !pendingDeploy) return hud;
    return {
      ...hud,
      seats: hud.seats.map((s) =>
        s.seatIndex === displayMySeat.seatIndex ? displayMySeat : s
      ),
    };
  }, [hud, displayMySeat, pendingDeploy]);

  const selectedSquadPill = useMemo(() => {
    const sq = activeLoadout?.squads.find((s) => s.id === selectedSquadSlot);
    if (!sq || sq.units.length === 0) {
      return { name: '', cost: 0, affordable: false, capBlocked: false, locked: false };
    }
    const cost = config
      ? computeSPASquadCost(sq, config.units, config.ruleset.squadCostMultiplier)
      : 0;
    const shipCap = hud.maxActiveUnitsPerSeat || 40;
    const locked = Boolean(
      displayMySeat &&
        hud.phase === MatchPhase.Active &&
        deployLocksOnFlagshipLoss &&
        !displayMySeat.flagshipAlive
    );
    const capBlocked = Boolean(
      displayMySeat && displayMySeat.activeUnitCount + sq.units.length > shipCap
    );
    const affordable = Boolean(
      displayMySeat &&
        !displayMySeat.eliminated &&
        displayMySeat.baseAlive &&
        !locked &&
        !capBlocked &&
        cost > 0 &&
        displayMySeat.resourceCurrent >= cost
    );
    return { name: sq.name || `Squad ${sq.id}`, cost, affordable, capBlocked, locked };
  }, [
    activeLoadout,
    selectedSquadSlot,
    config,
    displayMySeat,
    hud.maxActiveUnitsPerSeat,
    hud.phase,
    deployLocksOnFlagshipLoss,
  ]);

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
    return [...active].sort((a, b) => {
      if (a.seatIndex === hud.winnerSeatIndex) return -1;
      if (b.seatIndex === hud.winnerSeatIndex) return 1;
      if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
      return b.resourceCurrent - a.resourceCurrent || b.totalHarvested - a.totalHarvested;
    });
  }, [hud.seats, hud.winnerSeatIndex]);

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
      <div className="h-full w-full spa-backdrop-combat-flash text-[var(--spa-text-primary)] flex flex-col items-center justify-center gap-4 p-6">
        <TacticalFrame
          variant="bulkhead"
          chamfer="lg"
          accent="amber"
          className="w-full max-w-md"
          contentClassName="p-6 flex flex-col items-center gap-4 text-center"
        >
          <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-[var(--spa-amber-hot)]">
            Room Closed
          </div>
          <p className="text-xs leading-relaxed text-[var(--spa-text-secondary)]">
            {roomClosedReason}
          </p>
          <div className="flex items-center gap-3 pt-1">
            <ChamferButton
              type="button"
              variant="primary"
              size="sm"
              onClick={() => {
                void handleLeaveRoom();
              }}
            >
              Return to Private Lobby
            </ChamferButton>
            <ChamferButton
              type="button"
              variant="ghost"
              size="sm"
              onClick={onExitToMenu}
              className="bg-[var(--spa-border-dim)]"
            >
              Main Menu
            </ChamferButton>
          </div>
        </TacticalFrame>
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-full w-full spa-backdrop-combat-flash text-[var(--spa-text-primary)] flex flex-col items-center justify-center gap-4 p-6">
        <TelemetryWell
          tone="danger"
          className="w-full max-w-lg"
          contentClassName="max-h-60 overflow-y-auto px-4 py-3 text-[#ffb4c2] text-xs leading-relaxed break-words text-center"
        >
          {error}
        </TelemetryWell>
        <div className="flex items-center gap-3">
          <ChamferButton
            type="button"
            variant="telemetry"
            size="sm"
            onClick={() => setBootRetryNonce((n) => n + 1)}
          >
            Retry
          </ChamferButton>
          <ChamferButton
            type="button"
            variant="ghost"
            size="sm"
            onClick={onExitToMenu}
            className="bg-[var(--spa-border-dim)]"
          >
            Back to Main Menu
          </ChamferButton>
        </div>
      </div>
    );
  }

  if (!config) {
    return (
      <div className="h-full w-full spa-backdrop-combat-flash text-[var(--spa-cyan)] font-mono text-xs uppercase tracking-[0.2em] flex items-center justify-center">
        Loading Space Pirate&apos;s Arena...
      </div>
    );
  }

  if (hud.phase === MatchPhase.Lobby) {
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
          matchMode={matchMode}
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
          onOpenMapPicker={handleOpenMapPicker}
          onOpenBgmPicker={handleOpenBgmPicker}
          onOpenRules={handleOpenRules}
          onOpenBarracks={onOpenBarracks}
          onOpenAdmin={onOpenAdmin}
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
          canEdit={isHost}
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

  const winnerSeat = hud.winnerSeatIndex >= 0 ? hud.seats[hud.winnerSeatIndex] : null;
  const countdownSec = Math.ceil(hud.countdownTicks / 60);
  const finalElapsedSec = Math.max(0, Math.floor(hud.elapsedTicks / 60));
  const finalTimeStr = `${Math.floor(finalElapsedSec / 60)}:${String(finalElapsedSec % 60).padStart(2, '0')}`;

  return (
    <div
      className={`fixed inset-0 w-screen h-screen bg-[#06070a] overflow-hidden select-none flex ${
        matchHudSide === 'left' ? 'flex-row-reverse' : 'flex-row'
      }`}
    >
      {/* Full-Bleed Playable Arena Canvas (auto-adapts to sidebar width via ResizeObserver) */}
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
            selectedSquadSlot={selectedSquadSlot}
            selectedSquadName={selectedSquadPill.name}
            selectedSquadCost={selectedSquadPill.cost}
            selectedSquadAffordable={selectedSquadPill.affordable}
            selectedSquadCapBlocked={selectedSquadPill.capBlocked}
            selectedSquadLocked={selectedSquadPill.locked}
            activeBattalion={activeBattalion}
            deployControlsEnabled={deployControlsEnabled}
            onScrollSquad={handleScrollSquad}
            onToggleBattalion={handleToggleBattalion}
            onRightClickDeploy={handleRightClickDeploy}
          />
        </div>

        {/* Playable Arena Overlay */}
        <div className="pointer-events-none absolute inset-0 z-20">
          {/* Non-blocking Live Combat Comms-HUD (top-center) */}
          {hud.phase === MatchPhase.Active && (
            <CommsHudOverlay incomingEvent={latestCommsEvent} topOffsetPx={12} />
          )}

        {/* Countdown Overlay (Opaque Bulkhead Plate, Zero backdrop-filter) */}
        {hud.phase === MatchPhase.Countdown && (
          <div className="absolute inset-0 flex items-center justify-center">
            <TacticalFrame
              variant="bulkhead"
              chamfer="lg"
              accent="cyan"
              microgrid
              contentClassName="px-10 py-6 text-center"
            >
              <div className="text-xs font-mono uppercase tracking-[0.22em] text-[var(--spa-cyan)]">
                {hud.roundNumber > 1
                  ? `Rematch · Round ${hud.roundNumber} Launching In`
                  : 'Arena Launching In'}
              </div>
              <div className="font-display text-6xl font-extrabold text-[var(--spa-text-primary)] mt-1 spa-tabular">
                {countdownSec}
              </div>
              {selectedMap && (
                <div className="text-[11px] font-mono text-[var(--spa-text-secondary)] mt-1.5">
                  Sector: <strong className="text-[var(--spa-text-primary)]">{selectedMap.name}</strong>
                </div>
              )}
            </TacticalFrame>
          </div>
        )}

        {/* Finished Victory & In-Place Rematch Overlay */}
        {hud.phase === MatchPhase.Finished && (
          <TooltipProvider delay={150}>
            <div className="pointer-events-auto absolute inset-0 bg-[rgba(3,5,10,0.84)] flex items-center justify-center p-4">
              <TacticalFrame
                variant="bulkhead"
                chamfer="lg"
                accent="amber"
                className="w-full max-w-2xl shadow-[0_24px_64px_rgba(0,0,0,0.88)]"
                contentClassName="p-6 gap-5"
              >
                {/* Winner Banner */}
                <div className="text-center border-b border-[var(--spa-border-dim)] pb-4">
                  <div className="inline-flex items-center gap-2 text-[10px] font-mono uppercase tracking-[0.2em] text-[var(--spa-amber-hot)]">
                    <span>Round {Math.max(1, hud.roundNumber)} Complete</span>
                    <span className="text-[var(--spa-text-muted)]">·</span>
                    <span>
                      {hud.winReason === WinReason.ResourceGoalReached
                        ? 'Capital Victory Goal Reached'
                        : hud.winReason === WinReason.TimeLimitReached
                        ? 'Match Time Limit Reached'
                        : 'Last Commander Standing'}
                    </span>
                  </div>
                  <h2
                    className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-wider mt-1"
                    style={{
                      color:
                        hud.winnerSeatIndex >= 0
                          ? seatColors[hud.winnerSeatIndex]
                          : '#eef5ff',
                    }}
                  >
                    {winnerSeat ? `${winnerSeat.username} Wins!` : 'Draw Match'}
                  </h2>
                  <div className="mt-2.5 flex items-center justify-center">
                    <TelemetryWell
                      compact
                      contentClassName="px-2.5 py-1 inline-flex items-center gap-1.5 font-mono text-xs"
                    >
                      <Clock className="size-3 text-[var(--spa-text-muted)] shrink-0" />
                      <span className="text-[9px] uppercase tracking-wider text-[var(--spa-text-muted)]">
                        Final Time
                      </span>
                      <strong className="text-[var(--spa-cyan)] spa-tabular">
                        {finalTimeStr}
                      </strong>
                    </TelemetryWell>
                  </div>
                </div>

                {/* Post-Match Scoreboard */}
                <div className="spa-surface-well spa-chamfer-sm overflow-hidden">
                  <table className="w-full text-left text-xs border-collapse font-mono">
                    <thead className="bg-[rgba(17,22,34,0.88)] text-[10px] uppercase tracking-wider text-[var(--spa-text-muted)] border-b border-[var(--spa-border-dim)]">
                      <tr>
                        <th className="px-3 py-2">Commander</th>
                        <th className="px-2 py-2 text-center">Wins</th>
                        <th className="px-2 py-2 text-right">Capital</th>
                        <th className="px-2 py-2 text-right">Harvested</th>
                        <th className="px-2 py-2 text-right">Stolen</th>
                        <th className="px-2 py-2 text-right">K / L</th>
                        <th className="px-3 py-2 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--spa-border-dim)] spa-tabular">
                      {rankedSeats.map((s) => {
                        const color = seatColors[s.seatIndex] || '#9ab0cc';
                        const isWinner = s.seatIndex === hud.winnerSeatIndex;
                        const isMe = s.kind === SeatKind.Human && s.playerId === player.id;
                        return (
                          <tr
                            key={s.seatIndex}
                            className={
                              isWinner
                                ? 'bg-[rgba(255,157,0,0.08)]'
                                : 'hover:bg-[rgba(16,23,38,0.55)]'
                            }
                          >
                            <td className="px-3 py-2 font-sans font-semibold text-[var(--spa-text-primary)]">
                              <span className="inline-flex items-center gap-2">
                                <span
                                  className="size-2.5 shrink-0"
                                  style={{ backgroundColor: color }}
                                />
                                <span className="truncate max-w-[150px]">{s.username}</span>
                                {isMe && (
                                  <span className="h-4 px-1 inline-flex items-center spa-chamfer-sm bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] text-[9px] font-mono">
                                    YOU
                                  </span>
                                )}
                              </span>
                            </td>
                            <td className="px-2 py-2 text-center font-bold text-[var(--spa-amber-hot)]">
                              {s.seriesWins > 0 ? `★ ${s.seriesWins}` : '—'}
                            </td>
                            <td className="px-2 py-2 text-right font-bold text-[var(--spa-cyan)]">
                              ${s.resourceCurrent.toLocaleString()}
                            </td>
                            <td className="px-2 py-2 text-right text-[var(--spa-emerald)]">
                              ${s.totalHarvested.toLocaleString()}
                            </td>
                            <td className="px-2 py-2 text-right text-[var(--spa-amber-hot)]">
                              ${s.totalStolen.toLocaleString()}
                            </td>
                            <td className="px-2 py-2 text-right text-[var(--spa-text-secondary)]">
                              {s.kills}/{s.losses}
                            </td>
                            <td className="px-3 py-2 text-right text-[10px] uppercase">
                              {isWinner ? (
                                <span className="h-4.5 px-1.5 inline-flex items-center spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] text-[9px] font-bold">
                                  Victor
                                </span>
                              ) : s.eliminated ? (
                                <span className="h-4.5 px-1.5 inline-flex items-center spa-chamfer-sm bg-[var(--spa-danger-dim)] border border-[var(--spa-border-danger)] text-[#ff9bb0] text-[9px] font-bold">
                                  {formatElimLabel(s.eliminationReason)}
                                </span>
                              ) : (
                                <span className="h-4.5 px-1.5 inline-flex items-center spa-chamfer-sm bg-[rgba(16,23,38,0.8)] border border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] text-[9px]">
                                  Survived
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Between-Round Quick Tweaks (Loadout & Map without returning to Lobby) */}
                <TelemetryWell contentClassName="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5">
                  {mySeat && (
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono uppercase text-[var(--spa-text-muted)]">
                        Next Round Loadout:
                      </span>
                      <ToggleGroup
                        multiple={false}
                        spacing={1}
                        value={[String(selectedLoadoutSlot)]}
                        onValueChange={(nextValues) => {
                          if (nextValues.length === 0) return;
                          const slot = Number(nextValues[0]);
                          if (Number.isInteger(slot) && slot >= 1 && slot <= 5) {
                            setSelectedLoadoutSlot(slot);
                            selectLoadout(slot);
                          }
                        }}
                        aria-label="Next Round Loadout Slot"
                        className="gap-1"
                      >
                        {[1, 2, 3, 4, 5].map((slot) => {
                          const saved = loadouts.find((l) => l.slotIndex === slot);
                          const hasUnits = Boolean(
                            saved?.squads?.some((sq) => sq.units.length > 0)
                          );
                          return (
                            <Tooltip key={slot}>
                              <TooltipTrigger
                                render={
                                  <ToggleGroupItem
                                    value={String(slot)}
                                    disabled={!hasUnits}
                                    variant="outline"
                                    size="xs"
                                    className="font-mono text-[10px] font-bold px-2 h-6 spa-chamfer-sm bg-[rgba(8,12,22,0.9)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:border-[var(--spa-cyan)] data-pressed:text-[var(--spa-cyan)] disabled:opacity-40 disabled:cursor-not-allowed spa-snap cursor-pointer"
                                  />
                                }
                              >
                                0{slot}
                                {hasUnits ? '●' : ''}
                              </TooltipTrigger>
                              <TooltipContent side="top" className="font-mono text-[10px]">
                                {hasUnits && saved
                                  ? saved.name
                                  : `Slot 0${slot} (Not configured in Barracks)`}
                              </TooltipContent>
                            </Tooltip>
                          );
                        })}
                      </ToggleGroup>
                    </div>
                  )}

                  <div className="flex items-center gap-2 ml-auto">
                    <span className="text-[10px] font-mono text-[var(--spa-text-secondary)]">
                      Map:{' '}
                      <strong className="text-[var(--spa-cyan)]">
                        {selectedMap ? selectedMap.name : `Sector #${hud.mapId || 'Default'}`}
                      </strong>
                    </span>
                    {isHost && (
                      <ChamferButton
                        type="button"
                        variant="telemetry"
                        size="xs"
                        onClick={() => setMapPickerOpen(true)}
                      >
                        <MapIcon className="size-3 text-[var(--spa-cyan)]" />
                        <span>Swap Map</span>
                      </ChamferButton>
                    )}
                  </div>
                </TelemetryWell>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  {!isHost ? (
                    <div className="text-xs font-mono text-[var(--spa-cyan)] flex items-center gap-2">
                      <span className="size-2 bg-[var(--spa-cyan)]" />
                      <span>
                        Waiting for Host to start Round {Math.max(1, hud.roundNumber) + 1} or return
                        to lobby...
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2.5">
                      {hud.allowInstantRematch && (
                        <ChamferButton
                          type="button"
                          variant="primary"
                          size="md"
                          onClick={() => {
                            spAudio.unlock();
                            rematch();
                          }}
                        >
                          <RotateCcw className="size-3.5" />
                          <span>Rematch · Round {Math.max(1, hud.roundNumber) + 1}</span>
                        </ChamferButton>
                      )}

                      <ChamferButton
                        type="button"
                        variant="telemetry"
                        size="md"
                        onClick={resetMatch}
                      >
                        Return to Lobby
                      </ChamferButton>
                    </div>
                  )}

                  <ChamferButton
                    type="button"
                    variant="ghost"
                    size="md"
                    onClick={handleExitLobbyToMenu}
                    className="ml-auto bg-[var(--spa-border-dim)]"
                  >
                    {isHost && matchMode === 'pvp' ? 'Close Room & Exit' : 'Main Menu'}
                  </ChamferButton>
                </div>
              </TacticalFrame>
            </div>
          </TooltipProvider>
        )}

        {/* In-Match Tactical Command Menu (<Dialog>) */}
        <Dialog
          open={
            matchMenuOpen &&
            (hud.phase === MatchPhase.Active || hud.phase === MatchPhase.Countdown)
          }
          onOpenChange={(open) => {
            setMatchMenuOpen(open);
            if (!open) {
              setConfirmExitMenu(false);
            }
          }}
        >
          <DialogContent className="max-w-md border-0 bg-transparent p-0 shadow-none">
            <TacticalFrame
              variant="bulkhead"
              chamfer="lg"
              accent="cyan"
              contentClassName="p-6 gap-4"
            >
              <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
                <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-cyan)]">
                  Room {hud.roomId} · Round {Math.max(1, hud.roundNumber)}
                </DialogDescription>
                <DialogTitle className="font-display text-xl font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
                  Tactical Command Menu
                </DialogTitle>
              </DialogHeader>

              {/* Audio & Comms Quick Controls */}
              <TelemetryWell contentClassName="p-3.5 flex flex-col gap-3 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <Label
                    htmlFor="spa-pause-dialogue"
                    className="text-[var(--spa-text-secondary)] uppercase text-[10px] tracking-wider cursor-pointer"
                  >
                    Match Dialogue
                  </Label>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] uppercase text-[var(--spa-text-muted)]">
                      {matchDialogueEnabled ? 'On' : 'Off'}
                    </span>
                    <Switch
                      id="spa-pause-dialogue"
                      checked={matchDialogueEnabled}
                      onCheckedChange={(checked) => setSetting('matchDialogueEnabled', checked)}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <Label
                    htmlFor="spa-pause-audio"
                    className="text-[var(--spa-text-secondary)] uppercase text-[10px] tracking-wider cursor-pointer"
                  >
                    Master Audio
                  </Label>
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[10px] uppercase ${
                        audioMuted ? 'text-[#ff9bb0]' : 'text-[var(--spa-emerald)]'
                      }`}
                    >
                      {audioMuted ? 'Muted' : 'Active'}
                    </span>
                    <Switch
                      id="spa-pause-audio"
                      checked={!audioMuted}
                      onCheckedChange={(checked) => setSetting('audioMuted', !checked)}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-1 border-t border-[var(--spa-border-dim)]">
                  <Label className="text-[10px] uppercase text-[var(--spa-text-muted)] w-9 shrink-0">
                    SFX
                  </Label>
                  <Slider
                    aria-label="SFX Volume"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(sfxVolume * 100)}
                    onValueChange={(val) => {
                      const pct = Array.isArray(val) ? val[0] : val;
                      setSetting('sfxVolume', Math.max(0, Math.min(1, pct / 100)));
                    }}
                    className="flex-1"
                  />
                  <span className="w-9 text-right text-[10px] text-[var(--spa-text-primary)] spa-tabular shrink-0">
                    {Math.round(sfxVolume * 100)}%
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <Label className="text-[10px] uppercase text-[var(--spa-text-muted)] w-9 shrink-0">
                    BGM
                  </Label>
                  <Slider
                    aria-label="BGM Volume"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(musicVolume * 100)}
                    onValueChange={(val) => {
                      const pct = Array.isArray(val) ? val[0] : val;
                      setSetting('musicVolume', Math.max(0, Math.min(1, pct / 100)));
                    }}
                    className="flex-1"
                  />
                  <span className="w-9 text-right text-[10px] text-[var(--spa-text-primary)] spa-tabular shrink-0">
                    {Math.round(musicVolume * 100)}%
                  </span>
                </div>

                {/* Match HUD Dock Side & Controls Ribbon */}
                <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--spa-border-dim)]">
                  <Label className="text-[var(--spa-text-secondary)] uppercase text-[10px] tracking-wider">
                    HUD Dock
                  </Label>
                  <div className="inline-flex border-2 border-[#2b3040] bg-[#06070a]">
                    <button
                      type="button"
                      onClick={() => setSetting('matchHudSide', 'left')}
                      className={`px-2.5 py-1 font-mono text-[10px] font-bold uppercase spa-snap cursor-pointer ${
                        matchHudSide === 'left'
                          ? 'bg-[#00e5ff] text-[#06070a]'
                          : 'text-[#9aa3b5] hover:text-[#f4f5f0]'
                      }`}
                    >
                      LEFT
                    </button>
                    <button
                      type="button"
                      onClick={() => setSetting('matchHudSide', 'right')}
                      className={`px-2.5 py-1 font-mono text-[10px] font-bold uppercase spa-snap cursor-pointer ${
                        matchHudSide === 'right'
                          ? 'bg-[#00e5ff] text-[#06070a]'
                          : 'text-[#9aa3b5] hover:text-[#f4f5f0]'
                      }`}
                    >
                      RIGHT
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <Label
                    htmlFor="spa-pause-controls-ribbon"
                    className="text-[var(--spa-text-secondary)] uppercase text-[10px] tracking-wider cursor-pointer"
                  >
                    Controls Ribbon
                  </Label>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] uppercase text-[var(--spa-text-muted)]">
                      {showMatchControlsRibbon ? 'On' : 'Off'}
                    </span>
                    <Switch
                      id="spa-pause-controls-ribbon"
                      checked={showMatchControlsRibbon}
                      onCheckedChange={(checked) => setSetting('showMatchControlsRibbon', checked)}
                    />
                  </div>
                </div>
              </TelemetryWell>

              <div className="flex flex-col gap-2">
                <ChamferButton
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={() => setMatchMenuOpen(false)}
                  className="w-full"
                >
                  Resume Match
                </ChamferButton>

                {isHost && matchMode === 'pve' && (
                  <ChamferButton
                    type="button"
                    variant="telemetry"
                    size="sm"
                    onClick={() => {
                      setMatchMenuOpen(false);
                      rematch();
                    }}
                    className="w-full"
                  >
                    <RotateCcw className="size-3.5 text-[var(--spa-emerald)]" />
                    <span>Restart Match (Instant Rematch)</span>
                  </ChamferButton>
                )}

                {isHost && (
                  <ChamferButton
                    type="button"
                    variant="telemetry"
                    size="sm"
                    onClick={() => {
                      setMatchMenuOpen(false);
                      resetMatch();
                    }}
                    className="w-full"
                  >
                    Return Room to Lobby
                  </ChamferButton>
                )}

                <ChamferButton
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setMatchMenuOpen(false);
                    useClientSettingsUiStore.getState().openSidebar();
                  }}
                  className="w-full bg-[var(--spa-border-dim)]"
                >
                  <Monitor className="size-3.5 text-[var(--spa-cyan)]" />
                  <span>Graphics &amp; Pacing Settings</span>
                </ChamferButton>

                {onOpenSettings && (
                  <ChamferButton
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setMatchMenuOpen(false);
                      onOpenSettings();
                    }}
                    className="w-full bg-[var(--spa-border-dim)]"
                  >
                    <SlidersHorizontal className="size-3.5 text-[var(--spa-amber-hot)]" />
                    <span>Engine Settings</span>
                  </ChamferButton>
                )}

                {!confirmExitMenu ? (
                  <ChamferButton
                    type="button"
                    variant="danger"
                    size="sm"
                    onClick={() => setConfirmExitMenu(true)}
                    className="w-full mt-1"
                  >
                    <LogOut className="size-3.5" />
                    <span>
                      {isHost && matchMode === 'pvp'
                        ? 'Close Room & Exit to Main Menu'
                        : 'Leave Match & Exit to Main Menu'}
                    </span>
                  </ChamferButton>
                ) : (
                  <TelemetryWell
                    tone="danger"
                    compact
                    className="mt-1"
                    contentClassName="px-2.5 py-2 flex items-center justify-between gap-2"
                  >
                    <span className="text-[11px] text-[#ffb4c2]">
                      {isHost && matchMode === 'pvp'
                        ? 'Close room for all players & exit?'
                        : 'Forfeit seat & exit?'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <ChamferButton
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => setConfirmExitMenu(false)}
                        className="bg-[var(--spa-border-dim)]"
                      >
                        Cancel
                      </ChamferButton>
                      <ChamferButton
                        type="button"
                        variant="danger"
                        size="xs"
                        onClick={handleExitLobbyToMenu}
                      >
                        {isHost && matchMode === 'pvp' ? 'Close & Exit' : 'Confirm Exit'}
                      </ChamferButton>
                    </div>
                  </TelemetryWell>
                )}
              </div>
            </TacticalFrame>
          </DialogContent>
        </Dialog>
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
        isModalOpen={mapPickerOpen || bgmPickerOpen || externalOverlayOpen}
        isLobbyOpen={false}
        manualFlagshipEnabled={manualFlagshipEnabled}
        onFlagshipMoveChange={handleFlagshipMoveChange}
        onDeploySquad={handleDeploySquadWithAudio}
        onToggleMenu={handleToggleMatchMenu}
        escapeManagedByDialog
      />

      {/* Docked Toonami Broadcast Sidebar (Left or Right via matchHudSide) */}
      <ArenaBottomBar
        status={status}
        hud={displayHud}
        myPlayerId={player.id}
        mySeat={displayMySeat}
        config={config}
        activeLoadout={activeLoadout}
        activeBattalion={activeBattalion}
        selectedSquadSlot={selectedSquadSlot}
        onToggleBattalion={handleToggleBattalion}
        onDeploySquad={handleDeploySquadWithAudio}
        recentDeploySlot={recentDeploySlot}
        dockSide={matchHudSide}
        telemetryEvents={telemetryEvents}
        deployCooldownEndMs={deployCooldown.endMs}
        deployCooldownDurationMs={deployCooldown.durationMs}
        canAccessDiagnostics={isDevTesterOrAdminRole(player.role)}
        onOpenMenu={() => {
          setConfirmExitMenu(false);
          setMatchMenuOpen(true);
        }}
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
