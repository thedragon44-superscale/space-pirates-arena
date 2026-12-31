// src/components/spacePiratesArena/SpacePiratesArenaView.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChamferButton } from '@/components/ui/tactical';
import { BGM_TRACK_DEFAULT } from '../../audio/bgmCatalog';
import { spAudio } from '../../audio/spacePiratesAudio';
import { getSeatPaletteColors, useSettingsStore } from '../../config/settingsStore';
import { useShellStore } from '../../config/shellStore';
import { useMatchTelemetryStream } from '../../hooks/useMatchTelemetryStream';
import { useSpacePiratesArenaSocket } from '../../hooks/useSpacePiratesArenaSocket';
import { MatchPhase, SeatKind } from '../../parsers/spacePiratesArenaCodec';
import { useDiagnosticsModalStore } from '../../services/diagnosticsCollector';
import {
  type SPAPlayerLoadout,
  closeSPARoom,
  createSPARoom,
} from '../../services/spaService';
import { type PlayerSession, isHouseAdminRole } from '../../services/walletService';
import { useCommsUiStore } from '../../stores/useCommsUiStore';
import { useClientSettingsUiStore } from '../common/ClientSettingsSidebar';
import { MapPickerModal } from '../common/MapPickerModal';
import { ArenaBgmPickerModal } from './ArenaBgmPickerModal';
import { ArenaLobbyView } from './ArenaLobbyView';
import { ArenaActiveStage } from './match/ArenaActiveStage';
import {
  ArenaBootErrorScreen,
  ArenaLoadingScreen,
  ArenaRoomClosedScreen,
} from './match/ArenaStatusScreens';
import { useArenaAudioAndPhase } from './match/useArenaAudioAndPhase';
import { useArenaMatchControls } from './match/useArenaMatchControls';
import {
  type PendingPracticeConfig,
  useArenaCommsSync,
  useArenaRoomBootstrap,
} from './match/useArenaRoomBootstrap';
import { PracticeLobbyView } from './practice/PracticeLobbyView';
import { usePracticeSession } from './practice/usePracticeSession';

export interface SpacePiratesArenaViewProps {
  player: PlayerSession;
  refreshNonce?: number;
  externalOverlayOpen?: boolean;
  initialOpenRoomBrowser?: boolean;
  onConsumedInitialRoomBrowser?: () => void;
  initialAdminPracticeLab?: boolean;
  onConsumedInitialAdminPracticeLab?: () => void;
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
  initialAdminPracticeLab = false,
  onConsumedInitialAdminPracticeLab,
  initialJoinRoomId = null,
  onConsumedInitialJoinRoom,
  onExitToMenu,
  onOpenBarracks,
  onOpenMapBuilder,
  onOpenAdmin,
  onOpenSettings,
}) => {
  const [roomId, setRoomId] = useState<string>('');
  const [matchMode, setMatchMode] = useState<'pve' | 'pvp' | 'practice'>(() =>
    initialAdminPracticeLab && __ENABLE_ADMIN_TOOLS__ && isHouseAdminRole(player.role)
      ? 'practice'
      : 'pve'
  );
  const [mapPickerOpen, setMapPickerOpen] = useState<boolean>(false);
  const [bgmPickerOpen, setBgmPickerOpen] = useState<boolean>(false);
  const [matchMenuOpen, setMatchMenuOpen] = useState<boolean>(false);

  const autoSeatedRoomRef = useRef<string>('');
  const autoMappedRoomRef = useRef<string>('');
  const pendingPracticeConfigRef = useRef<PendingPracticeConfig | null>(null);
  const intentionalCloseRef = useRef<boolean>(false);
  const invitedRoomIdRef = useRef<string | null>(initialJoinRoomId);
  if (initialJoinRoomId) {
    invitedRoomIdRef.current = initialJoinRoomId;
  }

  const seatColorPalette = useSettingsStore((s) => s.seatColorPalette);
  const seatColors = useMemo(() => getSeatPaletteColors(seatColorPalette), [seatColorPalette]);
  const clientSettingsOpen = useClientSettingsUiStore((s) => s.open);
  const diagnosticsOpen = useDiagnosticsModalStore((s) => s.open);
  const commsModalOpen = useCommsUiStore((s) => s.modalOpen);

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
    setLobbyDuelLoadout,
  } = useSpacePiratesArenaSocket(roomId, matchMode, player.id);

  // Reset intentional-close suppression whenever entering a new room
  useEffect(() => {
    intentionalCloseRef.current = false;
  }, [roomId]);

  const {
    config,
    setConfig,
    loadouts,
    setLoadouts,
    arenaMaps,
    setRoomMapOverride,
    loreAI,
    selectedLoadoutSlot,
    setSelectedLoadoutSlot,
    error,
    setBootRetryNonce,
    handleSetMap,
    effectiveArenaMaps,
    selectedMap,
    activeGameMode,
    activeLoadout,
  } = useArenaRoomBootstrap({
    playerId: player.id,
    playerRole: player.role,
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
  });

  const {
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
  } = usePracticeSession({
    playerId: player.id,
    playerUsername: player.username,
    playerRole: player.role,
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
  });

  // Publish active Arena room gameModeKey to shellStore so global Field Manual auto-selects it
  useEffect(() => {
    const modeKey = activeGameMode?.modeKey ?? (hud.gameModeKey || null);
    useShellStore.getState().setActiveArenaModeKey(modeKey);
    return () => {
      useShellStore.getState().setActiveArenaModeKey(null);
    };
  }, [activeGameMode?.modeKey, hud.gameModeKey]);

  useArenaCommsSync({
    roomId,
    matchMode,
    hud,
    isHost,
    adminPracticeLabMode,
    activeGameModeDisplayName: activeGameMode?.displayName,
    selectedMapName: selectedMap?.name,
    setRoomOpen,
  });

  useArenaAudioAndPhase({
    hud,
    mySeat,
    config,
    roomClosedReason,
    bgmPickerOpen,
    setBgmPickerOpen,
    setMatchMenuOpen,
    onAutoOpenLabMenu: consumeAutoOpenLabMenu,
  });

  const { events: telemetryEvents, pushDeployEcho } = useMatchTelemetryStream({
    hud,
    mySeatIndex: mySeat?.seatIndex ?? -1,
    latestStateRef,
    subscribeServerEvents,
    config,
  });

  const isOverlayOpenForPilot =
    matchMenuOpen ||
    mapPickerOpen ||
    bgmPickerOpen ||
    externalOverlayOpen ||
    clientSettingsOpen ||
    diagnosticsOpen ||
    commsModalOpen;

  const isHotkeysModalOpen =
    mapPickerOpen ||
    bgmPickerOpen ||
    externalOverlayOpen ||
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

  const handleToggleMatchMenu = useCallback(() => {
    setMatchMenuOpen((prev) => !prev);
  }, []);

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
    (targetRoomId: string, mode: 'pve' | 'pvp' | 'practice' = 'pvp') => {
      const resolvedMode: 'pve' | 'pvp' | 'practice' = targetRoomId.startsWith('practice-')
        ? 'practice'
        : mode;
      if (
        isHost &&
        (matchMode === 'pvp' || matchMode === 'practice') &&
        roomId &&
        roomId !== targetRoomId
      ) {
        intentionalCloseRef.current = true;
        closeRoom();
      } else {
        leaveSeat();
      }
      cancelPendingPractice();
      autoSeatedRoomRef.current = targetRoomId; // let user choose seat in PvP room
      autoMappedRoomRef.current = targetRoomId;
      setRoomId(targetRoomId);
      setMatchMode(resolvedMode);
    },
    [isHost, matchMode, roomId, closeRoom, leaveSeat, cancelPendingPractice]
  );

  // Allow joining an invited Arena room while SpacePiratesArenaView is already mounted
  useEffect(() => {
    if (!initialJoinRoomId || initialJoinRoomId === roomId) return;
    handleJoinExistingRoom(
      initialJoinRoomId,
      initialJoinRoomId.startsWith('practice-') ? 'practice' : 'pvp'
    );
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

  const handleSelectLoadoutSlot = useCallback(
    (slot: number) => {
      setSelectedLoadoutSlot(slot);
      selectLoadout(slot);
    },
    [selectLoadout, setSelectedLoadoutSlot]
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
    [selectLoadout, setLoadouts, setSelectedLoadoutSlot]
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

  const handleStartMatch = useCallback(() => {
    spAudio.unlock();
    startMatch();
  }, [startMatch]);

  const handleExitLobbyToMenu = useCallback(() => {
    resetAdminPracticeLabState();
    if (isHost && (matchMode === 'pvp' || matchMode === 'practice')) {
      intentionalCloseRef.current = true;
      closeRoom();
    } else {
      leaveSeat();
    }
    onExitToMenu();
  }, [resetAdminPracticeLabState, isHost, matchMode, closeRoom, leaveSeat, onExitToMenu]);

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
        config={effectivePracticeConfig ?? config}
        loadouts={loadouts}
        initialArenaMaps={effectivePracticeMaps}
        playerRole={player.role}
        playerId={player.id}
        playerUsername={player.username}
        sandboxAuthorId={selectedSandboxAuthorId}
        onSandboxAuthorIdChange={setSelectedSandboxAuthorId}
        sandboxBundle={sandboxBundle}
        sandboxLoading={sandboxLoading}
        launching={practiceLaunching}
        launchError={practiceLaunchError}
        onBackToLobby={handleBackFromPracticeToLobby}
        onLaunchPractice={handleLaunchPractice}
      />
    );
  }

  if (hud.phase === MatchPhase.Lobby) {
    if (
      matchMode === 'practice' ||
      initialAdminPracticeLab ||
      practiceLaunching ||
      pendingPracticeConfigRef.current
    ) {
      if (!initialAdminPracticeLab && !adminPracticeLabMode) {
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
      return <ArenaLoadingScreen />;
    }
    return (
      <>
        <ArenaLobbyView
          playerId={player.id}
          isAdmin={isHouseAdminRole(player.role)}
          refreshNonce={refreshNonce}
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
          onSetLobbyDuelLoadout={setLobbyDuelLoadout}
          onOpenMapPicker={handleOpenMapPicker}
          onOpenBgmPicker={handleOpenBgmPicker}
          onOpenBarracks={onOpenBarracks}
          onOpenAdmin={onOpenAdmin}
          onOpenPractice={() => {
            setPracticeLaunchError(null);
            setAdminPracticeLabMode(false);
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
      </>
    );
  }

  return (
    <ArenaActiveStage
      player={player}
      status={status}
      roomId={roomId}
      matchMode={matchMode}
      config={matchMode === 'practice' && effectivePracticeConfig ? effectivePracticeConfig : config}
      hud={hud}
      displayHud={displayHud}
      mySeat={mySeat}
      displayMySeat={displayMySeat}
      isHost={isHost}
      roomOpen={roomOpen}
      latestStateRef={latestStateRef}
      consumeLatestSnapshot={consumeLatestSnapshot}
      consumeQueuedSnapshots={consumeQueuedSnapshots}
      latestCommsEvent={latestCommsEvent}
      seatColors={seatColors}
      loadouts={loadouts}
      effectiveArenaMaps={matchMode === 'practice' ? effectivePracticeMaps : effectiveArenaMaps}
      loreAI={loreAI}
      selectedLoadoutSlot={selectedLoadoutSlot}
      activeLoadout={activeLoadout}
      selectedMap={selectedMap}
      activePracticeConfig={activePracticeConfig}
      sandboxAuthorId={matchMode === 'practice' ? activeSandboxAuthorId : null}
      sandboxAuthorUsername={matchMode === 'practice' ? activeSandboxAuthorUsername : null}
      sandboxPilotsOverride={
        matchMode === 'practice' && activeSandboxAuthorId && activeSandboxAuthorId > 0
          ? (sandboxBundle?.pilots ?? null)
          : null
      }
      sandboxMapsOverride={
        matchMode === 'practice' &&
        activeSandboxAuthorId &&
        activeSandboxAuthorId > 0 &&
        sandboxBundle?.maps?.length
          ? sandboxBundle.maps
          : null
      }
      showCompactPracticeDps={showCompactPracticeDps}
      adminPracticeLabMode={adminPracticeLabMode}
      matchMenuOpen={matchMenuOpen}
      mapPickerOpen={mapPickerOpen}
      isOverlayOpenForPilot={isOverlayOpenForPilot}
      isHotkeysModalOpen={isHotkeysModalOpen}
      activeBattalion={activeBattalion}
      selectedSquadSlot={selectedSquadSlot}
      recentDeploySlot={recentDeploySlot}
      deployCooldown={deployCooldown}
      deployErrorFlashNonce={deployErrorFlashNonce}
      pendingDeployRef={pendingDeployRef}
      lastDeployMsRef={lastDeployMsRef}
      deployControlsEnabled={deployControlsEnabled}
      manualFlagshipEnabled={manualFlagshipEnabled}
      selectedSquadLocked={selectedSquadLocked}
      radialSlots={radialSlots}
      telemetryEvents={telemetryEvents}
      onSetMatchMenuOpen={setMatchMenuOpen}
      onToggleMatchMenu={handleToggleMatchMenu}
      onSetMapPickerOpen={setMapPickerOpen}
      onOpenMapPicker={handleOpenMapPicker}
      onSetMap={handleSetMap}
      onSetRoomOpen={setRoomOpen}
      onSetFlagshipNav={setFlagshipNav}
      onSendPracticeCommand={sendPracticeCommand}
      onPracticeClickWorldPoint={handlePracticeClickWorldPoint}
      onToggleCompactPracticeDps={setShowCompactPracticeDps}
      onApplyPracticeConfig={(cfg, map, closeAfter) => {
        void handleLaunchPractice(cfg, map, Boolean(closeAfter));
      }}
      onAdminUnitsConfigSaved={handleAdminUnitsConfigSaved}
      onRespawnPracticeWithLatestConfig={() => {
        void handleRespawnPracticeWithLatestConfig();
      }}
      onBackFromPracticeToLobby={() => {
        void handleBackFromPracticeToLobby();
      }}
      onSelectLoadoutSlot={handleSelectLoadoutSlot}
      onLoadoutSaved={handleLoadoutSaved}
      onRematch={rematch}
      onResetMatch={resetMatch}
      onExitToMenu={handleExitLobbyToMenu}
      onJoinExistingRoom={handleJoinExistingRoom}
      onToggleBattalion={handleToggleBattalion}
      onSelectSquadSlot={handleSelectSquadSlot}
      onDeploySquadWithAudio={handleDeploySquadWithAudio}
      onDeploySlotIfValid={handleDeploySlotIfValid}
      onDeployBlocked={handleDeployBlocked}
      onFlagshipMoveChange={handleFlagshipMoveChange}
      onFlagshipAimChange={handleFlagshipAimChange}
      onOpenAdmin={onOpenAdmin}
      onOpenSettings={onOpenSettings}
      onOpenMapBuilder={onOpenMapBuilder}
    />
  );
};
