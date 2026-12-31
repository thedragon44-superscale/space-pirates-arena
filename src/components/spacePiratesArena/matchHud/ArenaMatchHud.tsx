// src/components/spacePiratesArena/matchHud/ArenaMatchHud.tsx
// Universal Top-Right Live HUD Trigger Pill + Full-Tactical-Parity Live Pause Menu.
// Houses standard Arena/Campaign Telemetry, Comms & Audio tabs, plus the unified
// Practice Mode & Admin Practice Unit-Config Lab workbench tabs when matchMode === 'practice'.
import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import {
  Anchor,
  BarChart3,
  Crosshair,
  LayoutGrid,
  Map as MapIcon,
  Radio,
  SlidersHorizontal,
  Users,
  Wrench,
} from 'lucide-react';
import {
  MatchPhase,
  PracticeDeployScope,
  SeatKind,
} from '../../../parsers/spacePiratesArenaCodec';
import { useCommsBadgeStore } from '../../../services/commsService';
import {
  isDevTesterOrAdminRole,
  isHouseAdminRole,
} from '../../../services/walletService';
import { E2EECommsView } from '../../comms/E2EECommsView';
import { cn } from '@/lib/utils';
import {
  TacticalFrame,
  TacticalTabBar,
  type TacticalTabItem,
} from '@/components/ui/tactical';
import { TooltipProvider } from '@/components/ui/tooltip';
import { PracticeSandboxPanel } from '../practice/PracticeSandboxPanel';
import { PracticeUnitLibraryPanel } from '../practice/PracticeUnitLibraryPanel';
import { PracticeSectorPanel } from '../practice/PracticeSectorPanel';
import { PracticeFleetDockerPanel } from '../practice/PracticeFleetDockerPanel';
import { PracticePilotLibraryPanel } from '../practice/PracticePilotLibraryPanel';
import {
  type ArenaMatchHudProps,
  type ArenaMatchPauseTab,
  PAUSE_DIALOG_POPUP_CLASS,
} from './matchHudTypes';
import { usePracticeHudBridge } from './usePracticeHudBridge';
import { MatchHudTriggerDock } from './MatchHudTriggerDock';
import { MatchPauseHeader } from './MatchPauseHeader';
import { MatchPauseFooter } from './MatchPauseFooter';
import { MatchTelemetryTab } from './MatchTelemetryTab';
import { MatchSettingsTab } from './MatchSettingsTab';

// Compile-time guarded lazy Admin Unit Config Lab — completely tree-shaken from player builds
const LazyAdminPracticeUnitsTab = __ENABLE_ADMIN_TOOLS__
  ? React.lazy(() =>
      import('../../admin/unitsEditor/AdminPracticeUnitsTab').then((m) => ({
        default: m.AdminPracticeUnitsTab,
      }))
    )
  : null;

export const ArenaMatchHud: React.FC<ArenaMatchHudProps> = React.memo(
  ({
    player,
    status,
    hud,
    mySeat,
    latestStateRef,
    config,
    activeLoadout,
    open,
    onOpenChange,
    disabled = false,
    missionLabel,
    missionTitle,
    roomId,
    roundNumber = 1,
    isHost = false,
    roomOpen = true,
    onSetRoomOpen,
    matchMode = 'pve',
    adminPracticeLab = false,
    onRematch,
    onResetMatch,
    onOpenSettings,
    onExitToMenu,
    onJoinArenaRoom,
    canInstantRetry = false,
    retrying = false,
    retryError = null,
    onInstantRetry,
    onRefitAndRetry,
    onReturnToCampaignSelect,
    onDeploySquad,
    activeBattalion = 1,
    selectedSquadSlot = 1,
    onToggleBattalion,
    recentDeploySlot = null,
    canAccessDiagnostics = false,
    telemetryEvents = [],
    deployCooldownEndMs = 0,
    deployCooldownDurationMs = 0,
    loreAI = null,
    loadouts = [],
    arenaMaps = [],
    activePracticeConfig = null,
    sandboxAuthorId = null,
    sandboxAuthorUsername = null,
    sandboxPilotsOverride = null,
    sandboxMapsOverride = null,
    showCompactPracticeDps = true,
    onToggleCompactPracticeDps,
    onSendPracticeCommand,
    onApplyPracticeConfig,
    onLoadoutSaved,
    onAdminUnitsConfigSaved,
    onRespawnPracticeWithLatestConfig,
  }) => {
    const isPracticeMode = matchMode === 'practice' || hud.matchMode === 'practice';
    const isPracticeGuest = isPracticeMode && !isHost;
    const guestSeat = useMemo(
      () =>
        hud.seats.find(
          (s) => s.seatIndex === 2 && s.occupied && s.kind === SeatKind.Human
        ) ?? null,
      [hud.seats]
    );
    const isAdminLabActive = Boolean(
      __ENABLE_ADMIN_TOOLS__ &&
        isPracticeMode &&
        isHost &&
        adminPracticeLab &&
        isDevTesterOrAdminRole(player.role) &&
        LazyAdminPracticeUnitsTab
    );

    const defaultTab: ArenaMatchPauseTab = isPracticeGuest
      ? 'unit-library'
      : isAdminLabActive
      ? 'unit-config'
      : isPracticeMode
      ? 'sandbox'
      : 'telemetry';

    const [activeTab, setActiveTab] = useState<ArenaMatchPauseTab>(defaultTab);
    const [commsMountedForPlayerId, setCommsMountedForPlayerId] = useState<number | null>(null);
    const [confirmExit, setConfirmExit] = useState(false);

    const {
      waveState,
      editingUnitClass,
      setEditingUnitClass,
      inspectingPilotId,
      setInspectingPilotId,
      adminAllUnits,
      setAdminAllUnits,
      livePilotedUnitClass,
      handleWaveStateChange,
      handlePilotSoloUnit,
      handleTestPilotSolo,
      handleSetGuestUnit,
      handleDeployFullFleet,
      handleDeployPracticeSquad,
      handleSpawnEnemyUnit,
    } = usePracticeHudBridge({
      open,
      playerId: player.id,
      hud,
      mySeat,
      latestStateRef,
      config,
      isHost,
      isPracticeGuest,
      activePracticeConfig,
      onOpenChange,
      onSendPracticeCommand,
      onApplyPracticeConfig,
    });

    const unreadComms = useCommsBadgeStore((s) => s.unreadCount);

    // Switch default tab cleanly when entering/leaving Practice or Admin Practice Lab
    useEffect(() => {
      setActiveTab(defaultTab);
    }, [defaultTab]);

    // Lazy-mount live E2EE/Party Comms view only on first open of the Comms & Party tab
    useEffect(() => {
      if (open && activeTab === 'comms' && commsMountedForPlayerId !== player.id) {
        setCommsMountedForPlayerId(player.id);
      }
    }, [open, activeTab, player.id, commsMountedForPlayerId]);

    useEffect(() => {
      if (!open) {
        setConfirmExit(false);
      }
    }, [open]);

    const handleEditUnitFromLibrary = useCallback(
      (unitClass: string) => {
        setEditingUnitClass(unitClass);
        setActiveTab('unit-config');
      },
      [setEditingUnitClass]
    );

    const handleInspectPilotFromDocker = useCallback(
      (pilotId: number) => {
        setInspectingPilotId(pilotId);
        setActiveTab('pilot-library');
      },
      [setInspectingPilotId]
    );

    const handleOpenToTab = useCallback(
      (tab: ArenaMatchPauseTab) => {
        setActiveTab(tab);
        onOpenChange(true);
      },
      [onOpenChange]
    );

    const handleClose = useCallback(() => {
      onOpenChange(false);
    }, [onOpenChange]);

    const navTabs = useMemo<TacticalTabItem<ArenaMatchPauseTab>[]>(() => {
      if (!isPracticeMode) {
        return [
          { id: 'telemetry', label: 'Telemetry', icon: <BarChart3 className="size-3" />, accent: 'cyan' },
          {
            id: 'comms',
            label: 'Comms & Party',
            icon: <Radio className="size-3" />,
            accent: 'emerald',
            badge:
              unreadComms > 0 ? (
                <span className="px-1 py-0.5 bg-[#ff2e7a] text-[#06070a] font-mono text-[8px] font-extrabold leading-none spa-tabular">
                  {unreadComms > 99 ? '99+' : unreadComms}
                </span>
              ) : undefined,
          },
          { id: 'settings', label: 'Audio & Match', icon: <SlidersHorizontal className="size-3" />, accent: 'amber' },
        ];
      }

      if (isPracticeGuest) {
        return [
          { id: 'unit-library', label: 'Unit Library', icon: <LayoutGrid className="size-3" />, accent: 'cyan' },
          { id: 'pilot-library', label: 'Pilot Library', icon: <Users className="size-3" />, accent: 'emerald' },
          { id: 'telemetry', label: 'Telemetry', icon: <BarChart3 className="size-3" />, accent: 'cyan' },
          {
            id: 'comms',
            label: 'Comms',
            icon: <Radio className="size-3" />,
            accent: 'emerald',
            badge:
              unreadComms > 0 ? (
                <span className="px-1 py-0.5 bg-[#ff2e7a] text-[#06070a] font-mono text-[8px] font-extrabold leading-none spa-tabular">
                  {unreadComms > 99 ? '99+' : unreadComms}
                </span>
              ) : undefined,
          },
          { id: 'settings', label: 'Audio', icon: <SlidersHorizontal className="size-3" />, accent: 'amber' },
        ];
      }

      const items: TacticalTabItem<ArenaMatchPauseTab>[] = [
        {
          id: 'sandbox',
          label: 'Sandbox',
          icon: <Crosshair className="size-3" />,
          accent: 'amber',
          badge:
            (hud.practiceTelemetry?.activeEnemyCount ?? 0) > 0
              ? hud.practiceTelemetry?.activeEnemyCount
              : undefined,
        },
      ];

      if (isAdminLabActive) {
        items.push({
          id: 'unit-config',
          label: 'Unit Config',
          icon: <Wrench className="size-3" />,
          accent: 'amber',
        });
      }

      items.push(
        { id: 'unit-library', label: 'Unit Library', icon: <LayoutGrid className="size-3" />, accent: 'cyan' },
        { id: 'fleet-docker', label: 'Fleet Docker', icon: <Anchor className="size-3" />, accent: 'amber' },
        { id: 'pilot-library', label: 'Pilot Library', icon: <Users className="size-3" />, accent: 'emerald' },
        { id: 'sector', label: 'Sector', icon: <MapIcon className="size-3" />, accent: 'cyan' },
        { id: 'telemetry', label: 'Telemetry', icon: <BarChart3 className="size-3" />, accent: 'cyan' },
        {
          id: 'comms',
          label: 'Comms',
          icon: <Radio className="size-3" />,
          accent: 'emerald',
          badge:
            unreadComms > 0 ? (
              <span className="px-1 py-0.5 bg-[#ff2e7a] text-[#06070a] font-mono text-[8px] font-extrabold leading-none spa-tabular">
                {unreadComms > 99 ? '99+' : unreadComms}
              </span>
            ) : undefined,
        },
        { id: 'settings', label: 'Audio', icon: <SlidersHorizontal className="size-3" />, accent: 'amber' }
      );
      return items;
    }, [isPracticeMode, isPracticeGuest, isAdminLabActive, hud.practiceTelemetry?.activeEnemyCount, unreadComms]);

    // Yield cleanly on match finish or when Victory/Defeat/RoomClosed owns the viewport
    if (disabled || hud.phase === MatchPhase.Finished) {
      return null;
    }

    const hasTimeLimit = hud.matchTimeRemainingSec >= 0;
    const displaySec = hasTimeLimit
      ? Math.max(0, Math.ceil(hud.matchTimeRemainingSec))
      : Math.floor(hud.elapsedTicks / 60);
    const mins = Math.floor(displaySec / 60);
    const secs = displaySec % 60;
    const timerStr = `${mins}:${secs < 10 ? `0${secs}` : secs}`;
    const timerUrgent = hasTimeLimit && displaySec <= 30;

    const maxActiveUnitsPerSeat = hud.maxActiveUnitsPerSeat || 40;
    const resolvedMySeat =
      mySeat ??
      hud.seats.find(
        (s) =>
          s &&
          s.kind === SeatKind.Human &&
          (s.occupied || s.eliminated) &&
          s.playerId === player.id
      ) ??
      null;

    const isCampaignMode = Boolean(missionLabel || onRefitAndRetry || onReturnToCampaignSelect);
    const shouldMountComms =
      commsMountedForPlayerId === player.id || (open && activeTab === 'comms');

    const activeEnemyCount = hud.practiceTelemetry?.activeEnemyCount ?? 0;
    const practiceScopeLabel =
      hud.practiceTelemetry?.deployScope === PracticeDeployScope.FULL_FLEET
        ? 'FLEET'
        : hud.practiceTelemetry?.deployScope === PracticeDeployScope.SQUAD
        ? 'SQUAD'
        : 'SOLO';

    return (
      <TooltipProvider delay={150}>
        {/* Tactical Armored Top-Right Live HUD Trigger Dock */}
        <MatchHudTriggerDock
          status={status}
          isPracticeMode={isPracticeMode}
          isAdminLabActive={isAdminLabActive}
          practiceScopeLabel={practiceScopeLabel}
          activeEnemyCount={activeEnemyCount}
          hasTimeLimit={hasTimeLimit}
          timerStr={timerStr}
          timerUrgent={timerUrgent}
          resolvedMySeat={resolvedMySeat}
          maxActiveUnitsPerSeat={maxActiveUnitsPerSeat}
          unreadComms={unreadComms}
          defaultTab={defaultTab}
          onOpenToTab={handleOpenToTab}
        />

        {/* Universal Live Pause Menu & Practice / Admin Lab Workbench Dialog */}
        <DialogPrimitive.Root
          open={open}
          onOpenChange={(nextOpen) => {
            onOpenChange(nextOpen);
            if (!nextOpen) {
              setConfirmExit(false);
            }
          }}
        >
          <DialogPrimitive.Portal>
            {/* Subtle flat scrim (zero backdrop-filter) so the live 60Hz battle stays clearly viewable */}
            <DialogPrimitive.Backdrop
              data-slot="dialog-overlay"
              className="fixed inset-0 isolate z-[80] bg-[rgba(3,5,10,0.38)] transition-opacity duration-75 ease-linear data-ending-style:opacity-0 data-starting-style:opacity-0"
            />
            <DialogPrimitive.Popup
              data-slot="dialog-content"
              className={cn(
                PAUSE_DIALOG_POPUP_CLASS,
                'outline-none transition-opacity duration-75 ease-linear data-ending-style:opacity-0 data-starting-style:opacity-0'
              )}
            >
              <TacticalFrame
                variant="bulkhead"
                chamfer="md"
                accent={isPracticeMode ? 'amber' : 'cyan'}
                microgrid
                className="w-full h-full shadow-[0_22px_58px_rgba(0,0,0,0.92)]"
                contentClassName="h-full min-h-0 flex flex-col overflow-hidden bg-[#070a12] text-[#f4f5f0]"
              >
                {/* ARMORED HEADER RAIL (3-slice bulkhead_rail.webp) */}
                <MatchPauseHeader
                  status={status}
                  hasTimeLimit={hasTimeLimit}
                  timerStr={timerStr}
                  timerUrgent={timerUrgent}
                  isPracticeMode={isPracticeMode}
                  isAdminLabActive={isAdminLabActive}
                  practiceScopeLabel={practiceScopeLabel}
                  activeEnemyCount={activeEnemyCount}
                  skirmishMode={hud.skirmishMode}
                  missionLabel={missionLabel}
                  missionTitle={missionTitle}
                  roomId={roomId || hud.roomId || 'ARENA'}
                  roundNumber={roundNumber}
                  isObserver={!resolvedMySeat}
                  canAccessDiagnostics={canAccessDiagnostics}
                />

                {/* TACTICAL INTERLOCKING TAB BAR */}
                <div className="shrink-0 px-3 pt-2 bg-[#060910]">
                  <TacticalTabBar
                    size="sm"
                    items={navTabs}
                    value={activeTab}
                    onChange={setActiveTab}
                  />
                </div>

                {/* MAIN WORKSPACE */}
                <section className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#080b13] overflow-hidden">
                  {/* PRACTICE TAB — SANDBOX CONTROLS (Host only) */}
                  {isPracticeMode && isHost && activeTab === 'sandbox' && config && onSendPracticeCommand && (
                    <PracticeSandboxPanel
                      config={config}
                      loreAI={loreAI}
                      telemetry={hud.practiceTelemetry}
                      waveState={waveState}
                      onWaveStateChange={handleWaveStateChange}
                      showCompactDpsHud={showCompactPracticeDps}
                      onToggleCompactDpsHud={(show) => onToggleCompactPracticeDps?.(show)}
                      onSendCommand={onSendPracticeCommand}
                      onRespawnWithLatestConfig={onRespawnPracticeWithLatestConfig}
                      isHost={isHost}
                      guestSeat={guestSeat}
                      roomOpen={roomOpen}
                      onSetRoomOpen={onSetRoomOpen}
                    />
                  )}

                  {/* ADMIN LAB TAB — LIVE UNIT CONFIG WORKBENCH */}
                  {isAdminLabActive &&
                    activeTab === 'unit-config' &&
                    LazyAdminPracticeUnitsTab && (
                      <Suspense
                        fallback={
                          <div className="flex-1 min-h-0 flex items-center justify-center font-mono text-xs uppercase tracking-[0.18em] text-[var(--spa-amber-hot)]">
                            Mounting Unit Config Workbench...
                          </div>
                        }
                      >
                        <LazyAdminPracticeUnitsTab
                          dialogOpen={open}
                          initialSelectedUnitClass={editingUnitClass ?? livePilotedUnitClass}
                          isAdmin={isHouseAdminRole(player.role)}
                          playerId={player.id}
                          onPilotUnitLive={handlePilotSoloUnit}
                          onSpawnEnemyUnit={handleSpawnEnemyUnit}
                          onUnitsConfigSaved={async () => {
                            await onAdminUnitsConfigSaved?.();
                          }}
                          onRespawnWithLatestConfig={() => {
                            onRespawnPracticeWithLatestConfig?.();
                          }}
                          onAdminAllUnitsLoaded={setAdminAllUnits}
                        />
                      </Suspense>
                    )}

                  {/* PRACTICE TAB — 2:3 UNIT COLLECTOR CARD LIBRARY */}
                  {isPracticeMode && activeTab === 'unit-library' && config && (
                    <PracticeUnitLibraryPanel
                      config={config}
                      allUnits={
                        sandboxAuthorId && sandboxAuthorId > 0
                          ? null
                          : isAdminLabActive
                          ? adminAllUnits
                          : null
                      }
                      activeUnitClass={livePilotedUnitClass}
                      isHost={isHost}
                      guestSeat={guestSeat}
                      sandboxAuthorUsername={sandboxAuthorUsername}
                      onPilotSoloUnit={handlePilotSoloUnit}
                      onSpawnEnemyUnit={isHost ? handleSpawnEnemyUnit : undefined}
                      onSetGuestUnit={isHost && guestSeat ? handleSetGuestUnit : undefined}
                      onEditUnitConfig={isAdminLabActive ? handleEditUnitFromLibrary : undefined}
                    />
                  )}

                  {/* PRACTICE TAB — EMBEDDED LIVE FLEET DOCKER (Host only) */}
                  {isPracticeMode && isHost && activeTab === 'fleet-docker' && config && (
                    <PracticeFleetDockerPanel
                      config={config}
                      loadouts={loadouts}
                      initialSlot={activeLoadout?.slotIndex ?? 1}
                      onLoadoutSaved={onLoadoutSaved}
                      onDeployFullFleet={handleDeployFullFleet}
                      onDeploySquad={handleDeployPracticeSquad}
                      onInspectPilot={handleInspectPilotFromDocker}
                    />
                  )}

                  {/* PRACTICE TAB — EMBEDDED PILOT & KIT LIBRARY */}
                  {isPracticeMode && activeTab === 'pilot-library' && config && (
                    <PracticePilotLibraryPanel
                      config={config}
                      loadouts={loadouts}
                      initialPilotId={inspectingPilotId}
                      activeUnitClass={livePilotedUnitClass}
                      sandboxPilotsOverride={sandboxPilotsOverride}
                      sandboxAuthorUsername={sandboxAuthorUsername}
                      onTestPilotSolo={handleTestPilotSolo}
                    />
                  )}

                  {/* PRACTICE TAB — SCOPE & COMBAT SECTOR (Host only) */}
                  {isPracticeMode && isHost && activeTab === 'sector' && config && onApplyPracticeConfig && (
                    <PracticeSectorPanel
                      config={config}
                      loadouts={loadouts}
                      initialArenaMaps={arenaMaps}
                      initialConfig={activePracticeConfig}
                      sandboxPilotsOverride={sandboxPilotsOverride}
                      sandboxMapsOverride={sandboxMapsOverride}
                      showInlineApplyBar
                      applyLabel="Apply & Respawn Live"
                      onApplyConfig={(cfg, map) => onApplyPracticeConfig(cfg, map, true)}
                    />
                  )}

                  {/* UNIVERSAL TAB — FULL TELEMETRY & FLEET METRICS */}
                  {activeTab === 'telemetry' && (
                    <MatchTelemetryTab
                      status={status}
                      hud={hud}
                      resolvedMySeat={resolvedMySeat}
                      latestStateRef={latestStateRef}
                      config={config}
                      activeLoadout={activeLoadout}
                      onDeploySquad={onDeploySquad}
                      activeBattalion={activeBattalion}
                      selectedSquadSlot={selectedSquadSlot}
                      onToggleBattalion={onToggleBattalion}
                      recentDeploySlot={recentDeploySlot}
                      telemetryEvents={telemetryEvents}
                      deployCooldownEndMs={deployCooldownEndMs}
                      deployCooldownDurationMs={deployCooldownDurationMs}
                    />
                  )}

                  {/* UNIVERSAL TAB — LIVE FLEET COMMS & PARTY TERMINAL */}
                  {shouldMountComms && (
                    <div
                      className={
                        activeTab === 'comms'
                          ? 'flex-1 min-h-0 flex flex-col overflow-hidden'
                          : 'hidden'
                      }
                    >
                      <E2EECommsView
                        player={player}
                        drawerMode
                        isVisible={open && activeTab === 'comms'}
                        exitLabel="Resume Match"
                        onExit={handleClose}
                        onJoinArenaRoom={onJoinArenaRoom}
                      />
                    </div>
                  )}

                  {/* UNIVERSAL TAB — AUDIO & MATCH PREFERENCES */}
                  {activeTab === 'settings' && (
                    <MatchSettingsTab
                      canAccessDiagnostics={canAccessDiagnostics}
                      onClose={handleClose}
                      onOpenSettings={onOpenSettings}
                    />
                  )}
                </section>

                {/* PINNED ARMORED COMMAND FOOTER (3-slice bottom_bulkhead_rail.webp) */}
                <MatchPauseFooter
                  retryError={retryError}
                  confirmExit={confirmExit}
                  onConfirmExitChange={setConfirmExit}
                  isCampaignMode={isCampaignMode}
                  isPracticeMode={isPracticeMode}
                  isPracticeGuest={isPracticeGuest}
                  isHost={isHost}
                  matchMode={matchMode}
                  retrying={retrying}
                  canInstantRetry={canInstantRetry}
                  onClose={handleClose}
                  onSendPracticeCommand={onSendPracticeCommand}
                  onRematch={onRematch}
                  onResetMatch={onResetMatch}
                  onInstantRetry={onInstantRetry}
                  onRefitAndRetry={onRefitAndRetry}
                  onReturnToCampaignSelect={onReturnToCampaignSelect}
                  onExitToMenu={onExitToMenu}
                />
              </TacticalFrame>
            </DialogPrimitive.Popup>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
      </TooltipProvider>
    );
  }
);
ArenaMatchHud.displayName = 'ArenaMatchHud';
