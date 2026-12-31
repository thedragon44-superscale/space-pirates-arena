// src/components/spacePiratesArena/practice/usePracticeSession.ts
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  SPAConnectionStatus,
  SPAHudState,
} from '../../../hooks/useSpacePiratesArenaSocket';
import {
  MatchPhase,
  PracticeAction,
  type PracticeCommandInput,
  PracticeDeployScope,
  type PracticeRoomConfigInput,
  type SPASeatSnapshot,
  type SPAServerStateSnapshot,
} from '../../../parsers/spacePiratesArenaCodec';
import type { MapDefinition } from '../../../services/mapService';
import {
  type PracticeSandboxBundleResponse,
  type SPAConfigSnapshot,
  createSPARoom,
  fetchPracticeSandboxBundle,
  fetchSPAConfig,
  invalidateSPAConfigCache,
} from '../../../services/spaService';
import {
  isDevTesterOrAdminRole,
  isHouseAdminRole,
} from '../../../services/walletService';
import type { PendingPracticeConfig } from '../match/useArenaRoomBootstrap';

export interface UsePracticeSessionParams {
  playerId: number;
  playerUsername: string;
  playerRole: string;
  initialAdminPracticeLab: boolean;
  onConsumedInitialAdminPracticeLab?: () => void;
  config: SPAConfigSnapshot | null;
  setConfig: React.Dispatch<React.SetStateAction<SPAConfigSnapshot | null>>;
  arenaMaps: MapDefinition[];
  setRoomMapOverride: React.Dispatch<React.SetStateAction<MapDefinition | null>>;
  setSelectedLoadoutSlot: React.Dispatch<React.SetStateAction<number>>;
  roomId: string;
  setRoomId: React.Dispatch<React.SetStateAction<string>>;
  matchMode: 'pve' | 'pvp' | 'practice';
  setMatchMode: React.Dispatch<React.SetStateAction<'pve' | 'pvp' | 'practice'>>;
  setMatchMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  status: SPAConnectionStatus;
  hud: SPAHudState;
  mySeat: SPASeatSnapshot | null;
  isHost: boolean;
  roomClosedReason: string | null;
  latestStateRef: React.MutableRefObject<SPAServerStateSnapshot | null>;
  closeRoom: () => void;
  leaveSeat: () => void;
  practiceInit: (config: PracticeRoomConfigInput) => boolean;
  sendPracticeCommand: (cmd: PracticeCommandInput) => void;
  intentionalCloseRef: React.MutableRefObject<boolean>;
  autoSeatedRoomRef: React.MutableRefObject<string>;
  autoMappedRoomRef: React.MutableRefObject<string>;
  pendingPracticeConfigRef: React.MutableRefObject<PendingPracticeConfig | null>;
  onExitToMenu: () => void;
}

export function usePracticeSession({
  playerId,
  playerUsername,
  playerRole,
  initialAdminPracticeLab,
  onConsumedInitialAdminPracticeLab,
  config,
  setConfig,
  arenaMaps,
  setRoomMapOverride,
  setSelectedLoadoutSlot,
  roomId,
  setRoomId,
  matchMode,
  setMatchMode,
  setMatchMenuOpen,
  status,
  hud,
  mySeat,
  isHost,
  roomClosedReason,
  latestStateRef,
  closeRoom,
  leaveSeat,
  practiceInit,
  sendPracticeCommand,
  intentionalCloseRef,
  autoSeatedRoomRef,
  autoMappedRoomRef,
  pendingPracticeConfigRef,
  onExitToMenu,
}: UsePracticeSessionParams) {
  const isAdmin = isHouseAdminRole(playerRole);
  const canUseSandbox = isDevTesterOrAdminRole(playerRole);

  const [practiceStagingOpen, setPracticeStagingOpen] = useState<boolean>(false);
  const [practiceLaunching, setPracticeLaunching] = useState<boolean>(false);
  const [practiceLaunchError, setPracticeLaunchError] = useState<string | null>(null);
  const [adminPracticeLabMode, setAdminPracticeLabMode] = useState<boolean>(false);
  const [activePracticeConfig, setActivePracticeConfig] =
    useState<PracticeRoomConfigInput | null>(null);
  const [showCompactPracticeDps, setShowCompactPracticeDps] = useState<boolean>(true);
  const autoOpenLabMenuOnActiveRef = useRef<boolean>(false);

  // Sandbox Bundle selection:
  // - dev_tester defaults to their own bundle (can switch to Live Baseline)
  // - admin defaults to Live Baseline (can pick any dev's bundle)
  const [selectedSandboxAuthorId, setSelectedSandboxAuthorId] = useState<number | null>(() =>
    canUseSandbox && !isAdmin && playerId > 0 ? playerId : null
  );
  const [activeSandboxAuthorId, setActiveSandboxAuthorId] = useState<number | null>(null);
  const [activeSandboxAuthorUsername, setActiveSandboxAuthorUsername] = useState<string>('');
  const [sandboxBundle, setSandboxBundle] = useState<PracticeSandboxBundleResponse | null>(null);
  const [sandboxLoading, setSandboxLoading] = useState<boolean>(false);

  const loadSandboxBundle = useCallback(
    async (authorId: number | null) => {
      if (!canUseSandbox || !authorId || authorId <= 0) {
        setSandboxBundle(null);
        return;
      }
      setSandboxLoading(true);
      try {
        const res = await fetchPracticeSandboxBundle(authorId);
        setSandboxBundle(res);
      } catch {
        setSandboxBundle(null);
      } finally {
        setSandboxLoading(false);
      }
    },
    [canUseSandbox]
  );

  // Fetch sandbox bundle whenever staging or active Practice has a selected sandbox author
  useEffect(() => {
    const targetAuthorId =
      matchMode === 'practice' ? activeSandboxAuthorId : selectedSandboxAuthorId;
    if (!canUseSandbox || (!practiceStagingOpen && matchMode !== 'practice')) {
      return;
    }
    void loadSandboxBundle(targetAuthorId);
  }, [
    canUseSandbox,
    practiceStagingOpen,
    matchMode,
    selectedSandboxAuthorId,
    activeSandboxAuthorId,
    loadSandboxBundle,
  ]);

  const effectivePracticeConfig = useMemo<SPAConfigSnapshot | null>(() => {
    if (!config) return null;
    const targetAuthorId =
      matchMode === 'practice' ? activeSandboxAuthorId : selectedSandboxAuthorId;
    if (
      !targetAuthorId ||
      targetAuthorId <= 0 ||
      !sandboxBundle ||
      sandboxBundle.sandboxAuthorId !== targetAuthorId
    ) {
      return config;
    }
    return {
      ...config,
      ruleset: sandboxBundle.ruleset,
      units: sandboxBundle.units,
      gameModes: sandboxBundle.gameModes,
    };
  }, [config, matchMode, activeSandboxAuthorId, selectedSandboxAuthorId, sandboxBundle]);

  const effectivePracticeMaps = useMemo<MapDefinition[]>(() => {
    const targetAuthorId =
      matchMode === 'practice' ? activeSandboxAuthorId : selectedSandboxAuthorId;
    if (
      targetAuthorId &&
      targetAuthorId > 0 &&
      sandboxBundle &&
      sandboxBundle.sandboxAuthorId === targetAuthorId &&
      sandboxBundle.maps.length > 0
    ) {
      return sandboxBundle.maps;
    }
    return arenaMaps;
  }, [arenaMaps, matchMode, activeSandboxAuthorId, selectedSandboxAuthorId, sandboxBundle]);

  // 1. Send pending PracticeInit payload ONLY once the new Practice room WebSocket is truly OPEN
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
  }, [status, matchMode, roomId, hud.roomId, hud.tick, practiceInit, pendingPracticeConfigRef]);

  // 3. Clear pending Practice state if room closes unexpectedly
  useEffect(() => {
    if (roomClosedReason) {
      pendingPracticeConfigRef.current = null;
      setPracticeLaunching(false);
    }
  }, [roomClosedReason, pendingPracticeConfigRef]);

  const consumeAutoOpenLabMenu = useCallback(() => {
    if (autoOpenLabMenuOnActiveRef.current) {
      autoOpenLabMenuOnActiveRef.current = false;
      setMatchMenuOpen(true);
    }
  }, [setMatchMenuOpen]);

  const resetAdminPracticeLabState = useCallback(() => {
    setAdminPracticeLabMode(false);
    autoOpenLabMenuOnActiveRef.current = false;
  }, []);

  const cancelPendingPractice = useCallback(() => {
    pendingPracticeConfigRef.current = null;
    setPracticeLaunching(false);
    setPracticeStagingOpen(false);
  }, [pendingPracticeConfigRef]);

  const handleLaunchPractice = useCallback(
    async (
      practiceCfg: PracticeRoomConfigInput,
      pickedMap: MapDefinition | null,
      closeMenuAfter = false
    ) => {
      setPracticeLaunching(true);
      setPracticeLaunchError(null);
      setActivePracticeConfig(practiceCfg);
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
          if (closeMenuAfter) {
            setMatchMenuOpen(false);
          }
          return;
        }
        const created = await createSPARoom('practice', {
          sandboxAuthorId: canUseSandbox ? selectedSandboxAuthorId : null,
        });
        if (created.mode !== 'practice') {
          setPracticeLaunching(false);
          setPracticeLaunchError(
            'Server returned a PvE room instead of Practice Mode — rebuild & restart the Go backend server.'
          );
          return;
        }
        const resolvedSandboxId =
          created.sandboxAuthorId && created.sandboxAuthorId > 0
            ? created.sandboxAuthorId
            : null;
        setActiveSandboxAuthorId(resolvedSandboxId);
        setActiveSandboxAuthorUsername(
          resolvedSandboxId
            ? created.sandboxAuthorUsername ||
                sandboxBundle?.sandboxAuthorUsername ||
                (resolvedSandboxId === playerId ? playerUsername : `dev_${resolvedSandboxId}`)
            : ''
        );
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
    [
      matchMode,
      roomId,
      status,
      isHost,
      closeRoom,
      leaveSeat,
      sendPracticeCommand,
      setRoomMapOverride,
      setSelectedLoadoutSlot,
      setMatchMenuOpen,
      setRoomId,
      setMatchMode,
      intentionalCloseRef,
      autoSeatedRoomRef,
      autoMappedRoomRef,
      canUseSandbox,
      selectedSandboxAuthorId,
      sandboxBundle?.sandboxAuthorUsername,
      playerId,
      playerUsername,
      pendingPracticeConfigRef,
    ]
  );

  // 2. Auto-enter Admin Practice & Unit Config Lab directly from the global Deck Ops dropdown
  useEffect(() => {
    if (!initialAdminPracticeLab || !config) return;
    if (!__ENABLE_ADMIN_TOOLS__ || !isDevTesterOrAdminRole(playerRole)) {
      onConsumedInitialAdminPracticeLab?.();
      return;
    }
    onConsumedInitialAdminPracticeLab?.();
    setAdminPracticeLabMode(true);

    if (matchMode === 'practice' && hud.phase === MatchPhase.Active) {
      setMatchMenuOpen(true);
      return;
    }

    const playableUnits = Object.values(config.units || {})
      .filter((u) => u.isEnabled && !u.isBase)
      .sort((a, b) => a.weightClass - b.weightClass || a.displayName.localeCompare(b.displayName));
    const defaultUnit =
      playableUnits.find((u) => !u.isHarvester)?.unitClass ?? playableUnits[0]?.unitClass ?? '';
    const preferredMapId = config.ruleset?.defaultArenaMapId || arenaMaps[0]?.id || 0;
    const preferredMap = arenaMaps.find((m) => m.id === preferredMapId) ?? arenaMaps[0] ?? null;

    autoOpenLabMenuOnActiveRef.current = true;
    void handleLaunchPractice(
      {
        mapId: preferredMap ? String(preferredMap.id) : '',
        deployScope: PracticeDeployScope.SOLO,
        soloUnitTemplateId: defaultUnit,
        soloPilotId: '',
        initialControlSlotIdx: 0,
        enforceChainOfCommand: false,
      },
      preferredMap,
      false
    );
  }, [
    initialAdminPracticeLab,
    config,
    playerRole,
    matchMode,
    hud.phase,
    arenaMaps,
    onConsumedInitialAdminPracticeLab,
    handleLaunchPractice,
    setMatchMenuOpen,
  ]);

  const handleRespawnPracticeWithLatestConfig = useCallback(async () => {
    invalidateSPAConfigCache();
    try {
      const freshCfg = await fetchSPAConfig(true);
      setConfig(freshCfg);
    } catch {
      // non-fatal
    }
    if (activeSandboxAuthorId && activeSandboxAuthorId > 0) {
      await loadSandboxBundle(activeSandboxAuthorId);
    }
    if (matchMode === 'practice' && status === 'connected') {
      if (activePracticeConfig) {
        sendPracticeCommand({
          action: PracticeAction.SWAP_LOADOUT,
          roomConfig: activePracticeConfig,
        });
      } else {
        sendPracticeCommand({ action: PracticeAction.RESET_PLAYER });
      }
    }
  }, [
    matchMode,
    status,
    activePracticeConfig,
    activeSandboxAuthorId,
    loadSandboxBundle,
    sendPracticeCommand,
    setConfig,
  ]);

  const handleAdminUnitsConfigSaved = useCallback(async () => {
    await handleRespawnPracticeWithLatestConfig();
  }, [handleRespawnPracticeWithLatestConfig]);

  const handleBackFromPracticeToLobby = useCallback(async () => {
    setPracticeStagingOpen(false);
    setMatchMenuOpen(false);
    setAdminPracticeLabMode(false);
    setActiveSandboxAuthorId(null);
    setActiveSandboxAuthorUsername('');
    autoOpenLabMenuOnActiveRef.current = false;
    if (matchMode === 'practice') {
      intentionalCloseRef.current = true;
      if (isHost) {
        closeRoom();
      } else {
        leaveSeat();
      }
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
  }, [
    matchMode,
    isHost,
    closeRoom,
    leaveSeat,
    onExitToMenu,
    setMatchMenuOpen,
    setRoomId,
    setMatchMode,
    intentionalCloseRef,
    autoSeatedRoomRef,
    autoMappedRoomRef,
  ]);

  const handlePracticeClickWorldPoint = useCallback(
    (worldX: number, worldY: number) => {
      if (matchMode !== 'practice' || !isHost || hud.phase !== MatchPhase.Active) return;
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
    [matchMode, isHost, hud.phase, latestStateRef, mySeat?.seatIndex, sendPracticeCommand]
  );

  return {
    practiceStagingOpen,
    setPracticeStagingOpen,
    practiceLaunching,
    setPracticeLaunching,
    practiceLaunchError,
    setPracticeLaunchError,
    adminPracticeLabMode,
    setAdminPracticeLabMode,
    activePracticeConfig,
    showCompactPracticeDps,
    setShowCompactPracticeDps,
    selectedSandboxAuthorId,
    setSelectedSandboxAuthorId,
    activeSandboxAuthorId,
    activeSandboxAuthorUsername,
    sandboxBundle,
    sandboxLoading,
    effectivePracticeConfig,
    effectivePracticeMaps,
    consumeAutoOpenLabMenu,
    resetAdminPracticeLabState,
    cancelPendingPractice,
    handleLaunchPractice,
    handleRespawnPracticeWithLatestConfig,
    handleAdminUnitsConfigSaved,
    handleBackFromPracticeToLobby,
    handlePracticeClickWorldPoint,
  };
}
