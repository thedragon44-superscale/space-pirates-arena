// src/components/common/fleetDock/index.ts
export { FleetDockCard } from './FleetDockCard';
export { UnitTelemetryTooltipBody } from './UnitTelemetryTooltipBody';
export {
  FORMATION_SLOTS,
  FORMATION_OPTIONS,
  DOCTRINE_OPTIONS,
  formatEnvObjectTypeLabel,
  doctrineUsesTargetRef,
  evaluateSquadConflicts,
  computeUnitDps,
  buildSquadsMap,
} from './fleetDockUtils';
export type {
  TacticalOption,
  ActiveMapManifest,
  SquadConflictEvaluation,
  LoadoutConflictSummary,
  FleetDockFieldBinding,
  FleetDockSquadBindings,
  FleetDockStatusToast,
  FleetDockPilotContext,
  FleetDockCardProps,
} from './fleetDockTypes';
