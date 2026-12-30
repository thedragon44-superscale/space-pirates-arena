// src/components/common/fleetDock/fleetDockTypes.ts
import type React from 'react';
import type { EnvObjectType } from '../../../services/envService';
import type {
  CatalogDoctrine,
  CatalogPerk,
  CatalogSkill,
  PilotProfile,
  PilotRank,
} from '../../../services/pilotAdminService';
import type { PlayerPilotCatalogResponse } from '../../../services/pilotFleetService';
import type {
  LoreNation,
  SPAResource,
  SPASquadComp,
  SPAUnitConfig,
} from '../../../services/spaService';

export interface TacticalOption<T extends string> {
  value: T;
  label: string;
  dotColor: string;
}

export interface ActiveMapManifest {
  objectTypes: EnvObjectType[];
  resourceKeys: string[];
}

export interface SquadConflictEvaluation {
  /** True when the squad's map-scoped doctrine target (structure_hunter / resource_hunter) is missing on the active map. */
  squadMapConflict: boolean;
  /** Slot indices (0..4) whose slotted unit is incompatible with the dock's selected doctrine. */
  incompatibleSlots: Set<number>;
  /** Human-readable first blocking reason for statusMsg / tooltips, or null when valid. */
  reason: string | null;
}

export interface LoadoutConflictSummary {
  hasConflict: boolean;
  reason: string | null;
}

export interface FleetDockFieldBinding {
  fieldId?: string;
  highlightClass?: string;
  helpTrigger?: React.ReactNode;
}

export interface FleetDockSquadBindings {
  name?: FleetDockFieldBinding;
  formation?: FleetDockFieldBinding;
  doctrine?: FleetDockFieldBinding;
  units?: FleetDockFieldBinding;
  leaderSlot?: FleetDockFieldBinding;
}

export interface FleetDockStatusToast {
  kind: 'ok' | 'err';
  text: string;
}

export interface FleetDockPilotContext {
  catalog: PlayerPilotCatalogResponse;
  slotErrors: Map<string, string>;
  /** Optional admin-configured generic Drone pilot slug for unpiloted bays. */
  dronePilotSlug?: string | null;
  /** Optional Fleet Commander pilot ID assigned to the player-controlled Flagship bay (0,0,0). */
  flagshipPilotId?: number;
  /** When true, displays the dedicated Fleet Commander (Flagship Pilot) bay above the squad rows. */
  showFlagshipBay?: boolean;
  onOpenFlagshipEnlistment?: () => void;
  onClearFlagshipPilot?: () => void;
  onOpenPilotEnlistment?: (target: {
    squadId: number;
    battalionIndex: number;
    squadSlot: number;
    shipIndex: number;
    unitClass: string;
  }) => void;
  onClearPilot?: (squadId: number, shipIndex: number) => void;
  onInspectPilot?: (pilotId: number) => void;
}

export interface FleetDockCardProps {
  units: Record<string, SPAUnitConfig>;
  resources?: Record<string, SPAResource>;
  activeMapManifest?: ActiveMapManifest | null;
  squadCostMultiplier: number;
  squadsById: Record<number, SPASquadComp>;
  onUpdateSquad?: (squadId: number, updater: (sq: SPASquadComp) => SPASquadComp) => void;
  deployableUnits?: SPAUnitConfig[];
  pilotDock?: FleetDockPilotContext;
  readOnly?: boolean;
  title?: string;
  headerRight?: React.ReactNode;
  statusToast?: FleetDockStatusToast | null;
  onDismissStatus?: () => void;
  resetKey?: string | number;
  renderSquadTopRightExtras?: (ctx: { squadId: number; isFirstVisible: boolean }) => React.ReactNode;
  renderSquadFooter?: (ctx: { squadId: number; isFirstVisible: boolean }) => React.ReactNode;
  getSquadFieldBindings?: (ctx: {
    squadId: number;
    isFirstVisible: boolean;
  }) => FleetDockSquadBindings | undefined;
  /** Constrain card to parent height, pin header & Fleet Commander bay at top, and scroll squad rows internally. */
  scrollableSquads?: boolean;
  className?: string;
}

// Package-internal helper types

export interface PickerTarget {
  squadId: number;
  replaceSlotIdx: number | null;
}

export interface PilotLookups {
  pilotsById: Map<number, PilotProfile>;
  ranksBySlug: Map<string, PilotRank>;
  factionsByKey: Map<string, LoreNation>;
  doctrinesById: Map<number, CatalogDoctrine>;
  skillsById: Map<number, CatalogSkill>;
  perksById: Map<number, CatalogPerk>;
}

export interface UnitStatMax {
  maxShield: number;
  maxHull: number;
  maxDps: number;
  maxCargo: number;
}

export interface SquadDragState {
  squadId: number;
  fromIdx: number;
}

export interface SquadDragSlot {
  squadId: number;
  slotIdx: number;
}
