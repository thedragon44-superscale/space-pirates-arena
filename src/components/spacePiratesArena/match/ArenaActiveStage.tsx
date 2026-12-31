// src/components/spacePiratesArena/match/ArenaActiveStage.tsx
import React, { useMemo } from 'react';
import { Crown } from 'lucide-react';
import { ChamferButton } from '@/components/ui/tactical';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type { MatchTelemetryEntry } from '../../../hooks/useMatchTelemetryStream';
import type {
  SPAConnectionStatus,
  SPAHudState,
  SPAQueuedSnapshot,
} from '../../../hooks/useSpacePiratesArenaSocket';
import {
  type FlagshipNavMode,
  MatchPhase,
  type PracticeCommandInput,
  PracticeDeployScope,
  type PracticeRoomConfigInput,
  type SPACommsEventSnapshot,
  type SPASeatSnapshot,
  type SPAServerStateSnapshot,
  SeatKind,
} from '../../../parsers/spacePiratesArenaCodec';
import type { MapDefinition } from '../../../services/mapService';
import type { PilotProfile } from '../../../services/pilotAdminService';
import type {
  LoreAISnapshot,
  SPAConfigSnapshot,
  SPAPlayerLoadout,
} from '../../../services/spaService';
import {
  type PlayerSession,
  isDevTesterOrAdminRole,
} from '../../../services/walletService';
import { CommsHudOverlay } from '@/components/common/CommsHudOverlay';
import { MapPickerModal } from '../../common/MapPickerModal';
import { ArenaHotkeys } from '../ArenaHotkeys';
import { ArenaMatchHud } from '../ArenaMatchHud';
import { ArenaViewport } from '../ArenaViewport';
import { PracticeHudOverlay } from '../practice/PracticeHudOverlay';
import type { RadialSquadSlotViewModel } from '../viewport/ArenaRadialDeployWheel';
import { ArenaCountdownOverlay } from './ArenaStatusScreens';
import { ArenaVictoryOverlay } from './ArenaVictoryOverlay';

export interface ArenaActiveStageProps {
  player: PlayerSession;
  status: SPAConnectionStatus;
  roomId: string;
  matchMode: 'pve' | 'pvp' | 'practice';
  config: SPAConfigSnapshot;
  hud: SPAHudState;
  displayHud: SPAHudState;
  mySeat: SPASeatSnapshot | null;
  displayMySeat: SPASeatSnapshot | null;
  isHost: boolean;
  roomOpen: boolean;
  latestStateRef: React.MutableRefObject<SPAServerStateSnapshot | null>;
  consumeLatestSnapshot: () => SPAServerStateSnapshot | null;
  consumeQueuedSnapshots: () => readonly SPAQueuedSnapshot[];
  latestCommsEvent: SPACommsEventSnapshot | null;
  seatColors: readonly string[];
  loadouts: SPAPlayerLoadout[];
  effectiveArenaMaps: MapDefinition[];
  loreAI: LoreAISnapshot | null;
  selectedLoadoutSlot: number;
  activeLoadout: SPAPlayerLoadout | null;
  selectedMap: MapDefinition | null;
  activePracticeConfig: PracticeRoomConfigInput | null;
  sandboxAuthorId?: number | null;
  sandboxAuthorUsername?: string | null;
  sandboxPilotsOverride?: PilotProfile[] | null;
  sandboxMapsOverride?: MapDefinition[] | null;
  showCompactPracticeDps: boolean;
  adminPracticeLabMode: boolean;
  matchMenuOpen: boolean;
  mapPickerOpen: boolean;
  isOverlayOpenForPilot: boolean;
  isHotkeysModalOpen: boolean;
  activeBattalion: 1 | 2;
  selectedSquadSlot: number;
  recentDeploySlot: number | null;
  deployCooldown: { endMs: number; durationMs: number };
  deployErrorFlashNonce: number;
  pendingDeployRef: React.MutableRefObject<{ cost: number; units: number } | null>;
  lastDeployMsRef: React.MutableRefObject<number>;
  deployControlsEnabled: boolean;
  manualFlagshipEnabled: boolean;
  selectedSquadLocked: boolean;
  radialSlots: RadialSquadSlotViewModel[];
  telemetryEvents: readonly MatchTelemetryEntry[];
  onSetMatchMenuOpen: (open: boolean) => void;
  onToggleMatchMenu: () => void;
  onSetMapPickerOpen: (open: boolean) => void;
  onOpenMapPicker: () => void;
  onSetMap: (mapId: number) => void;
  onSetRoomOpen: (open: boolean) => void;
  onSetFlagshipNav: (mode: FlagshipNavMode) => void;
  onSendPracticeCommand: (cmd: PracticeCommandInput) => void;
  onPracticeClickWorldPoint: (worldX: number, worldY: number) => void;
  onToggleCompactPracticeDps: (show: boolean) => void;
  onApplyPracticeConfig: (
    cfg: PracticeRoomConfigInput,
    map: MapDefinition | null,
    closeAfter?: boolean
  ) => void;
  onAdminUnitsConfigSaved: () => Promise<void>;
  onRespawnPracticeWithLatestConfig: () => void;
  onBackFromPracticeToLobby: () => void;
  onSelectLoadoutSlot: (slot: number) => void;
  onLoadoutSaved: (saved: SPAPlayerLoadout) => void;
  onRematch: () => void;
  onResetMatch: () => void;
  onExitToMenu: () => void;
  onJoinExistingRoom: (targetRoomId: string, mode?: 'pve' | 'pvp' | 'practice') => void;
  onToggleBattalion: () => void;
  onSelectSquadSlot: (slot: number) => void;
  onDeploySquadWithAudio: (compId: number) => void;
  onDeploySlotIfValid: (slot: number) => void;
  onDeployBlocked: () => void;
  onFlagshipMoveChange: (moveForward: number, moveStrafe: number) => void;
  onFlagshipAimChange: (
    aimX: number,
    aimY: number,
    isFiring: boolean,
    immediate?: boolean
  ) => void;
  onOpenAdmin?: () => void;
  onOpenSettings?: () => void;
  onOpenMapBuilder?: () => void;
}

export const ArenaActiveStage: React.FC<ArenaActiveStageProps> = ({
  player,
  status,
  roomId,
  matchMode,
  config,
  hud,
  displayHud,
  mySeat,
  displayMySeat,
  isHost,
  roomOpen,
  latestStateRef,
  consumeLatestSnapshot,
  consumeQueuedSnapshots,
  latestCommsEvent,
  seatColors,
  loadouts,
  effectiveArenaMaps,
  loreAI,
  selectedLoadoutSlot,
  activeLoadout,
  selectedMap,
  activePracticeConfig,
  sandboxAuthorId = null,
  sandboxAuthorUsername = null,
  sandboxPilotsOverride = null,
  sandboxMapsOverride = null,
  showCompactPracticeDps,
  adminPracticeLabMode,
  matchMenuOpen,
  mapPickerOpen,
  isOverlayOpenForPilot,
  isHotkeysModalOpen,
  activeBattalion,
  selectedSquadSlot,
  recentDeploySlot,
  deployCooldown,
  deployErrorFlashNonce,
  pendingDeployRef,
  lastDeployMsRef,
  deployControlsEnabled,
  manualFlagshipEnabled,
  selectedSquadLocked,
  radialSlots,
  telemetryEvents,
  onSetMatchMenuOpen,
  onToggleMatchMenu,
  onSetMapPickerOpen,
  onOpenMapPicker,
  onSetMap,
  onSetRoomOpen,
  onSetFlagshipNav,
  onSendPracticeCommand,
  onPracticeClickWorldPoint,
  onToggleCompactPracticeDps,
  onApplyPracticeConfig,
  onAdminUnitsConfigSaved,
  onRespawnPracticeWithLatestConfig,
  onBackFromPracticeToLobby,
  onSelectLoadoutSlot,
  onLoadoutSaved,
  onRematch,
  onResetMatch,
  onExitToMenu,
  onJoinExistingRoom,
  onToggleBattalion,
  onSelectSquadSlot,
  onDeploySquadWithAudio,
  onDeploySlotIfValid,
  onDeployBlocked,
  onFlagshipMoveChange,
  onFlagshipAimChange,
  onOpenAdmin,
  onOpenSettings,
  onOpenMapBuilder,
}) => {
  const rankedSeats = useMemo<SPASeatSnapshot[]>(() => {
    const active = hud.seats.filter(
      (s) =>
        s.kind !== SeatKind.Closed &&
        (s.occupied || s.eliminated || s.totalHarvested > 0 || s.kills > 0)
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
            onFlagshipAimChange={onFlagshipAimChange}
            selectedSquadLocked={selectedSquadLocked}
            activeBattalion={activeBattalion}
            radialSlots={radialSlots}
            deployControlsEnabled={deployControlsEnabled}
            onToggleBattalion={onToggleBattalion}
            onSelectSquadSlot={onSelectSquadSlot}
            onDeploySquad={onDeploySlotIfValid}
            deployCooldown={deployCooldown}
            recentDeploySlot={recentDeploySlot}
            deployErrorFlashNonce={deployErrorFlashNonce}
            onClickWorldPoint={
              matchMode === 'practice' ? onPracticeClickWorldPoint : undefined
            }
            hideControlsRibbon={matchMode === 'practice'}
          />
        </div>

        {/* Practice Mode Compact Telemetry Dock & Squad/Fleet Command Bar */}
        {matchMode === 'practice' && hud.phase === MatchPhase.Active && (
          <PracticeHudOverlay
            config={config}
            telemetry={hud.practiceTelemetry}
            mySeat={mySeat}
            latestStateRef={latestStateRef}
            isDialogOpen={isOverlayOpenForPilot}
            showCompactDps={showCompactPracticeDps}
            sandboxAuthorId={sandboxAuthorId}
            sandboxAuthorUsername={sandboxAuthorUsername}
            onSendCommand={onSendPracticeCommand}
            onSetFlagshipNav={onSetFlagshipNav}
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
          {hud.phase === MatchPhase.Finished && matchMode !== 'practice' && (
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
              onSelectLoadoutSlot={onSelectLoadoutSlot}
              onOpenMapPicker={onOpenMapPicker}
              onRematch={onRematch}
              onReturnToLobby={onResetMatch}
              onExitToMenu={onExitToMenu}
            />
          )}
        </div>

        {onOpenAdmin && hud.phase === MatchPhase.Finished && matchMode !== 'practice' && (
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

        {/* Minimal Corner Live HUD Trigger + Unified Tactical Pause & Practice/Admin Lab Pop-Out */}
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
          onOpenChange={onSetMatchMenuOpen}
          roomId={hud.roomId}
          roundNumber={hud.roundNumber}
          isHost={isHost}
          roomOpen={roomOpen}
          onSetRoomOpen={onSetRoomOpen}
          matchMode={matchMode}
          adminPracticeLab={
            __ENABLE_ADMIN_TOOLS__ && adminPracticeLabMode && isDevTesterOrAdminRole(player.role)
          }
          onRematch={onRematch}
          onResetMatch={
            matchMode === 'practice'
              ? () => {
                  onSetMatchMenuOpen(false);
                  onBackFromPracticeToLobby();
                }
              : onResetMatch
          }
          onOpenSettings={onOpenSettings}
          onExitToMenu={onExitToMenu}
          onJoinArenaRoom={(targetRoomId) => {
            onSetMatchMenuOpen(false);
            onJoinExistingRoom(
              targetRoomId,
              targetRoomId.startsWith('practice-') ? 'practice' : 'pvp'
            );
          }}
          activeBattalion={activeBattalion}
          selectedSquadSlot={selectedSquadSlot}
          onToggleBattalion={onToggleBattalion}
          onDeploySquad={onDeploySquadWithAudio}
          recentDeploySlot={recentDeploySlot}
          telemetryEvents={telemetryEvents}
          deployCooldownEndMs={deployCooldown.endMs}
          deployCooldownDurationMs={deployCooldown.durationMs}
          canAccessDiagnostics={isDevTesterOrAdminRole(player.role)}
          loreAI={loreAI}
          loadouts={loadouts}
          arenaMaps={effectiveArenaMaps}
          activePracticeConfig={activePracticeConfig}
          sandboxAuthorId={sandboxAuthorId}
          sandboxAuthorUsername={sandboxAuthorUsername}
          sandboxPilotsOverride={sandboxPilotsOverride}
          sandboxMapsOverride={sandboxMapsOverride}
          showCompactPracticeDps={showCompactPracticeDps}
          onToggleCompactPracticeDps={onToggleCompactPracticeDps}
          onSendPracticeCommand={onSendPracticeCommand}
          onApplyPracticeConfig={onApplyPracticeConfig}
          onLoadoutSaved={onLoadoutSaved}
          onAdminUnitsConfigSaved={onAdminUnitsConfigSaved}
          onRespawnPracticeWithLatestConfig={onRespawnPracticeWithLatestConfig}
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
        onToggleBattalion={onToggleBattalion}
        isPaused={matchMenuOpen}
        isModalOpen={isHotkeysModalOpen}
        isLobbyOpen={false}
        manualFlagshipEnabled={manualFlagshipEnabled}
        onFlagshipMoveChange={onFlagshipMoveChange}
        onDeploySquad={onDeploySquadWithAudio}
        onDeployBlocked={onDeployBlocked}
        onToggleMenu={onToggleMatchMenu}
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
          onBack={() => onSetMapPickerOpen(false)}
          onLaunch={(pickedMapId) => {
            onSetMap(pickedMapId);
            onSetMapPickerOpen(false);
          }}
          onOpenMapBuilder={() => {
            onSetMapPickerOpen(false);
            onOpenMapBuilder?.();
          }}
        />
      )}
    </div>
  );
};
