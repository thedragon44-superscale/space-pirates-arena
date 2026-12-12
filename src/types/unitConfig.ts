// src/components/UnitConfig/types.ts

export interface UnitConfigConfigPayload {
  weightClass?: number;
  visionRange?: number;
  sensorRange?: number;
  aggroRange?: number;
  aggroThreatWeight?: number;
  retreatMoraleThreshold?: number;
  squadCohesionLeashRange?: number;
  
  shieldBase?: number;
  hullBase?: number;
  quadrantShieldingEnabled?: boolean;
  quadrantShieldPoolsEnabled?: boolean;
  quadrantHullPoolsEnabled?: boolean;
  shieldRegenRate?: number;
  shieldRechargeDelayTicks?: number;
  directionalShieldArc?: number;
  armorMitigation?: number;
  armorHardnessRating?: number;
  ablativePlatingDurability?: number;
  asymmetricVulnerabilityEnabled?: boolean;
  rearHullBoostScalingEnabled?: boolean;
  subsystemVulnerabilityMask?: Record<string, unknown>;

  speed?: number;
  strafingSpeed?: number;
  turnRate?: number;
  angularVelocity?: number;
  lateralThrustPower?: number;
  reverseThrustPower?: number;
  driftCoefficient?: number;
  accelerationCurve?: number;
  brakingThrustPower?: number;
  inertialDamping?: number;
  aftQuadrantPropulsionPenalty?: boolean;

  dps?: number;
  maxCooldown?: number;
  projectileRange?: number;
  projectileSpeed?: number;
  optimalRange?: number;
  maxRange?: number;
  engagementRangeCap?: number;
  ammoCapacity?: number;
  initialOrdnanceCapacity?: number;
  turretTraverseSpeed?: number;
  weaponDispersionBloom?: number;
  projectileTrackingCapability?: number;
  shieldPenetrationFactor?: number;
  frontQuadrantWeaponInterlock?: boolean;
  sustainedFireLimitSeconds?: number;
  barrelCoolingDurationSeconds?: number;
  burstSalvoCooldown?: number;
  beamRaycastDuration?: number;
  maxThermalCapacity?: number;
  thermalDissipationRate?: number;
  powerGridAllocationWeight?: number;
  weaponPayloadType?: string;
  payloadConfig?: Record<string, unknown>;

  radarCrossSection?: number;
  sensorResolutionTier?: number;
  jammingSusceptibility?: number;
  targetLockTime?: number;
  radarImmunityActive?: boolean;
  shieldGatedStealthThreshold?: number;
  decloakOnActionFlag?: boolean;
  stealthRecoveryDelaySeconds?: number;

  resourceHarvestingType?: number;
  requiresReconTelemetry?: boolean;
  requiresAnchorDrone?: boolean;
  requiresReconAnchor?: boolean;
  isStationaryAfterDeployment?: boolean;
  isStationaryLandmarkBound?: boolean;
  portDockingBayStatus?: boolean;
  starboardDeploymentBayStatus?: boolean;
  salvageableUponDestruction?: boolean;
  cryoGasRadius?: number;
  cryoEffectDuration?: number;
  gravitonVortexDuration?: number;
  warpCanisterCapacity?: number;
  emergencyWarpEvacuationTarget?: boolean;
  repairResourceRequirementMask?: Record<string, unknown>;
  wreckageProfile?: Record<string, unknown>;
}

export interface UnitTemplateOverride {
  type: string;
  config: UnitConfigConfigPayload;
}

// Squad and Battalion Grouping Payload extensions (per formations.md)
export interface UnitGroupingPayload {
  unitId: string;
  battalionId: number;       // e.g., 5W Command context
  squadId: number;           // Hotkey group 1–4 (0 for unassigned/flagship)
  isLeader: boolean;         // Cascading retreat & telemetry leader flag
  buddyId?: string;          // Exclusive 1-to-1 support tether (e.g., Repair Corvette anchor)
}

export type ConfigTabType = 'movement' | 'vitals' | 'combat' | 'ai' | 'logistics';
