// src/components/spacePiratesArena/matchHud/matchHudTypes.ts
import type React from 'react';
import type {
  MatchTelemetryEntry,
  MatchTelemetryTone,
} from '../../../hooks/useMatchTelemetryStream';
import type {
  SPAConnectionStatus,
  SPAHudState,
} from '../../../hooks/useSpacePiratesArenaSocket';
import {
  EliminationReason,
  type PracticeCommandInput,
  type PracticeRoomConfigInput,
  type SPASeatSnapshot,
  type SPAServerStateSnapshot,
} from '../../../parsers/spacePiratesArenaCodec';
import type { MapDefinition } from '../../../services/mapService';
import type { PilotProfile } from '../../../services/pilotAdminService';
import type {
  LoreAISnapshot,
  SPAConfigSnapshot,
  SPAPlayerLoadout,
} from '../../../services/spaService';
import type { PlayerSession } from '../../../services/walletService';

export type ArenaMatchPauseTab =
  | 'sandbox'
  | 'unit-config'
  | 'unit-library'
  | 'fleet-docker'
  | 'pilot-library'
  | 'sector'
  | 'telemetry'
  | 'comms'
  | 'settings';

export interface ArenaMatchHudProps {
  player: PlayerSession;
  status: SPAConnectionStatus;
  hud: SPAHudState;
  mySeat: SPASeatSnapshot | null;
  latestStateRef?: React.MutableRefObject<SPAServerStateSnapshot | null>;
  config: SPAConfigSnapshot | null;
  activeLoadout: SPAPlayerLoadout | null;
  /** Controlled open state of the live pause & telemetry pop-out modal */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Suppress both trigger pill and pop-out when victory/defeat/room-closed owns the screen */
  disabled?: boolean;
  /** Optional campaign mission subtitle/badge (when omitted, renders Arena room/round metadata) */
  missionLabel?: string;
  missionTitle?: string;
  /** Arena match metadata & actions */
  roomId?: string;
  roundNumber?: number;
  isHost?: boolean;
  roomOpen?: boolean;
  onSetRoomOpen?: (open: boolean) => void;
  matchMode?: 'pve' | 'pvp' | 'practice';
  /** Enables the Admin Practice & Unit Config Lab tabs inside the Pause Menu (admin builds + house admin role only) */
  adminPracticeLab?: boolean;
  onRematch?: () => void;
  onResetMatch?: () => void;
  onOpenSettings?: () => void;
  onExitToMenu?: () => void;
  onJoinArenaRoom?: (roomId: string) => void;
  /** Campaign-specific pause actions */
  canInstantRetry?: boolean;
  retrying?: boolean;
  retryError?: string | null;
  onInstantRetry?: () => Promise<void> | void;
  onRefitAndRetry?: () => void;
  onReturnToCampaignSelect?: () => void;
  /** Squad deployment & telemetry props */
  onDeploySquad: (compId: number) => void;
  activeBattalion?: 1 | 2;
  selectedSquadSlot?: number;
  onToggleBattalion?: () => void;
  recentDeploySlot?: number | null;
  canAccessDiagnostics?: boolean;
  telemetryEvents?: readonly MatchTelemetryEntry[];
  deployCooldownEndMs?: number;
  deployCooldownDurationMs?: number;
  /** Practice Mode & Admin Practice Lab configuration props */
  loreAI?: LoreAISnapshot | null;
  loadouts?: SPAPlayerLoadout[];
  arenaMaps?: MapDefinition[];
  activePracticeConfig?: PracticeRoomConfigInput | null;
  sandboxAuthorId?: number | null;
  sandboxAuthorUsername?: string | null;
  sandboxPilotsOverride?: PilotProfile[] | null;
  sandboxMapsOverride?: MapDefinition[] | null;
  showCompactPracticeDps?: boolean;
  onToggleCompactPracticeDps?: (show: boolean) => void;
  onSendPracticeCommand?: (cmd: PracticeCommandInput, seatIndex?: number) => void;
  onApplyPracticeConfig?: (
    cfg: PracticeRoomConfigInput,
    selectedMap: MapDefinition | null,
    closeAfter?: boolean
  ) => void;
  onLoadoutSaved?: (saved: SPAPlayerLoadout) => void;
  onAdminUnitsConfigSaved?: () => Promise<void>;
  onRespawnPracticeWithLatestConfig?: () => void;
}

export function formatEliminationLabel(reason: EliminationReason): string {
  switch (reason) {
    case EliminationReason.BaseDestroyed:
      return 'BASE DESTROYED';
    case EliminationReason.BankruptNoUnits:
      return 'FLEET WIPED';
    case EliminationReason.Forfeit:
      return 'FORFEIT';
    default:
      return 'ELIMINATED';
  }
}

export const TELEMETRY_TONE_BG: Record<MatchTelemetryTone, string> = {
  danger: '#ff3b5c',
  amber: '#ffb000',
  emerald: '#22f59e',
  cyan: '#00e5ff',
};

export const PAUSE_DIALOG_POPUP_CLASS =
  'fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[80] w-[min(96vw,1380px)] h-[min(92vh,860px)]';
