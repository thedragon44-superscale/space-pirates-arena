// src/services/spa/spaTypes.ts
import type { PublicDevTuningConfig } from '../../config/displayConfigResolver';

// --- SPACE PIRATE'S ARENA TYPES (1:1 with backend/internal/models/spa.go) ---

export type SPASquadFormation =
  | 'none'
  | 'wedge'
  | 'line'
  | 'flank'
  | 'guard'
  | 'guard_ring'
  | 'column'
  | 'diamond'
  | 'echelon'
  | 'echelon_left'
  | 'echelon_right'
  | 'phalanx'
  | 'crescent'
  | 'skirmish_spread';
export type SPASquadDoctrine =
  | 'resource_hunter'
  | 'cargo_hunter'
  | 'harvesting_loop'
  | 'flagship'
  | 'base'
  | 'structure_hunter'
  | 'nearest_threat'
  | 'harvester_escort'
  | 'healing_loop';

export interface SPASquadDoctrineMeta {
  value: SPASquadDoctrine;
  label: string;
  dotColor: string;
  summary: string;
}

export const SPA_SQUAD_DOCTRINES: readonly SPASquadDoctrineMeta[] = [
  {
    value: 'nearest_threat',
    label: 'Nearest Threat',
    dotColor: '#22d3ee',
    summary: 'Dynamic combat scan for the closest enemy unit or squad.',
  },
  {
    value: 'resource_hunter',
    label: 'Resource Hunter',
    dotColor: '#fbbf24',
    summary: 'Pathfind to and patrol around the selected active map resource type.',
  },
  {
    value: 'cargo_hunter',
    label: 'Cargo Hunter',
    dotColor: '#fb7185',
    summary: 'Pathfind to and target any available cargo on the map.',
  },
  {
    value: 'harvesting_loop',
    label: 'Harvesting Loop',
    dotColor: '#facc15',
    summary: 'Execute native gather-and-return harvesting loop to PrimaryAnchor.',
  },
  {
    value: 'flagship',
    label: 'Flagship',
    dotColor: '#f97316',
    summary: 'Escort allied flagship (PrimaryAnchor) or hunt nearest enemy flagship.',
  },
  {
    value: 'base',
    label: 'Base',
    dotColor: '#ef4444',
    summary:
      'Defend allied Command Base or hard-assault nearest enemy Command Base (even while enemy flagships remain).',
  },
  {
    value: 'structure_hunter',
    label: 'Structure Hunter',
    dotColor: '#a855f7',
    summary: 'Pathfind to and engage the selected map object class on the active map.',
  },
  {
    value: 'harvester_escort',
    label: 'Harvester Escort',
    dotColor: '#34d399',
    summary: 'Escort active friendly harvesters of the selected blueprint.',
  },
  {
    value: 'healing_loop',
    label: 'Healing Loop',
    dotColor: '#4ade80',
    summary: 'Bind to a friendly squad dock (1–8), falling back to nearest squad if wiped.',
  },
];

export function defaultSPACompatibleDoctrines(
  isBase: boolean,
  isHarvester: boolean,
  healRatePerSec: number
): SPASquadDoctrine[] {
  if (isBase) return [];
  if (isHarvester) return ['harvesting_loop'];
  if (healRatePerSec > 0) return ['healing_loop', 'flagship', 'base', 'harvester_escort'];
  return [
    'resource_hunter',
    'cargo_hunter',
    'flagship',
    'base',
    'structure_hunter',
    'nearest_threat',
    'harvester_escort',
  ];
}

export function isUnitCompatibleWithDoctrine(
  unit: Pick<SPAUnitConfig, 'isBase' | 'isHarvester' | 'healRatePerSec' | 'compatibleDoctrines'>,
  doctrine: SPASquadDoctrine
): boolean {
  if (unit.isBase) return false;
  const list =
    unit.compatibleDoctrines ??
    defaultSPACompatibleDoctrines(unit.isBase, unit.isHarvester, unit.healRatePerSec);
  return list.includes(doctrine);
}
export type SPABattalionStance = 'vanguard' | 'siege' | 'defensive';
export type SPATiebreakerMode = 'highest_capital' | 'highest_base_hp' | 'highest_kills' | 'sudden_death';
export type SPARematchMapMode = 'same' | 'random_arena' | 'rotate_arena';
export type SPAGameModeFlagshipSpawnMode =
  | 'symmetric_random'
  | 'random_safe'
  | 'random_perimeter'
  | 'near_base'
  | 'map_anchor';
export type SPAGameModeBaseSpawnMode = 'map_anchor' | 'corners';
export type SPAGameModeSeatAvailabilityMode = 'map_anchors' | 'mode_seat_cap';
export type SPAGameModeDeployOrigin = 'flagship_or_base' | 'base_only' | 'flagship_only';
export type SPAGameModeTeamFormat = 'any' | 'ffa_only' | 'teams_only' | 'coop_vs_ai';
export type SPAGameModeMatchFormat =
  | 'standard'
  | 'solo_duel'
  | 'squad_duel'
  | 'full_fleet_elimination';
export type SPAGameModePlayerLoadoutMode =
  | 'barracks_fleet'
  | 'lobby_duel_picker'
  | 'mode_preconfigured';
export type SPAGameModeRespawnGranularity = 'individual' | 'whole_squad';

export interface SPAModeUnitSlot {
  unitClass: string;
  pilotId?: number;
}

export type SPAWeaponTargetTeam = 'hostile' | 'allied' | 'both';
export type SPAWeaponHealMode = 'none' | 'projectile' | 'beam' | 'field' | 'aura';

export interface SPAAITargetingTuning {
  leaderFocusBonus: number;
  squadSaturationPenalty: number;
  harvesterSaturationPenalty: number;
  losBlockedPenalty: number;
  stealthUnacquiredPenalty: number;
  rivalNearGoalPct: number;
  rivalNearGoalBonus: number;
  baseDefenseRadius: number;
  baseDefenseBonus: number;
  retaliationWindowSec: number;
  retaliationRangeMult: number;
}

export interface SPAAIManeuverTuning {
  kiteFracDefault: number;
  kiteFracStandoff: number;
  kiteFracBrawl: number;
  kiteFracDisengage: number;
  kiteFracScreen: number;
  aggressionKiteScale: number;
  cautionKiteScale: number;
  escortPeelBase: number;
  escortPeelAnchor: number;
  leashMinScale: number;
  leashMaxScale: number;
  disengageHullHysteresis: number;
  disengageShieldRecoveryPct: number;
}

export interface SPAAIRepairTuning {
  dmgRatioWeight: number;
  missingHullWeight: number;
  distancePenalty: number;
  loadedHarvesterBonus: number;
  ownSeatBonus: number;
  proactiveResupplyPct: number;
  resupplyRefillSec: number;
}

export interface SPAAIHarvesterTuning {
  homeDistWeight: number;
  sameSeatNodePenalty: number;
  sameSeatClusterPenalty: number;
  enemyHarvNodePenalty: number;
  enemyThreatRadius: number;
  allyCoverRadius: number;
  allyCoverBonus: number;
  allyCoverCap: number;
  nodeStickinessBonus: number;
  reevalIntervalTicks: number;
}

export interface SPAAIFlagshipTuning {
  holdEnterMult: number;
  holdExitMult: number;
  coverMaxDist: number;
  supportHarvUnderFireBonus: number;
  supportHarvCargoBonus: number;
  supportHarvStickyBonus: number;
}

export interface SPATuningConfig {
  nonSpecialtyHarvestMult: number;
  cargoPickupRadius: number;
  cargoSeekRange: number;
  harvesterRetreatShieldPct: number;
  rallyAuraRegenPerSec: number;
  baseRallyRegenPerSec: number;
  repairSupplyMax: number;
  cryoDamageMult: number;
  cryoBaseDamageMult: number;
  cryoMinSpeedFloor: number;
  squadLeashRadius: number;
  cornerBaseMargin: number;
  openingWindowSec: number;
  capitalClinchHoldPct: number;
  broadcastHz: number;
  minRenderDelayMs: number;
  maxRenderDelayMs: number;
  healingRebindRange: number;
  multiplayerReadyTimerSec: number;
  baseRaidDamagePerDrop: number;
  baseRaidCargoValue: number;
  cargoBoxColorHex: string;
  dronePilotSlug?: string;
  aiTargeting?: SPAAITargetingTuning;
  aiManeuver?: SPAAIManeuverTuning;
  aiRepair?: SPAAIRepairTuning;
  aiHarvester?: SPAAIHarvesterTuning;
  aiFlagship?: SPAAIFlagshipTuning;
}

export function defaultSPATuningConfig(): SPATuningConfig {
  return {
    nonSpecialtyHarvestMult: 0,
    cargoPickupRadius: 52,
    cargoSeekRange: 950,
    harvesterRetreatShieldPct: 0,
    rallyAuraRegenPerSec: 15,
    baseRallyRegenPerSec: 27,
    repairSupplyMax: 600,
    cryoDamageMult: 1.5,
    cryoBaseDamageMult: 0.35,
    cryoMinSpeedFloor: 0.25,
    squadLeashRadius: 210,
    cornerBaseMargin: 175,
    openingWindowSec: 45,
    capitalClinchHoldPct: 0.85,
    broadcastHz: 30,
    minRenderDelayMs: 65,
    maxRenderDelayMs: 200,
    healingRebindRange: 650,
    multiplayerReadyTimerSec: 45,
    baseRaidDamagePerDrop: 1500,
    baseRaidCargoValue: 250,
    cargoBoxColorHex: '#22c55e',
    dronePilotSlug: '',
    aiTargeting: {
      leaderFocusBonus: -280,
      squadSaturationPenalty: 240,
      harvesterSaturationPenalty: 420,
      losBlockedPenalty: 95,
      stealthUnacquiredPenalty: 170,
      rivalNearGoalPct: 0.72,
      rivalNearGoalBonus: -220,
      baseDefenseRadius: 420,
      baseDefenseBonus: -360,
      retaliationWindowSec: 4.0,
      retaliationRangeMult: 1.35,
    },
    aiManeuver: {
      kiteFracDefault: 0.48,
      kiteFracStandoff: 0.74,
      kiteFracBrawl: 0.22,
      kiteFracDisengage: 0.62,
      kiteFracScreen: 0.36,
      aggressionKiteScale: 0.16,
      cautionKiteScale: 0.22,
      escortPeelBase: 460,
      escortPeelAnchor: 580,
      leashMinScale: 0.65,
      leashMaxScale: 1.55,
      disengageHullHysteresis: 0.15,
      disengageShieldRecoveryPct: 0.75,
    },
    aiRepair: {
      dmgRatioWeight: 1200,
      missingHullWeight: 2.5,
      distancePenalty: 0.45,
      loadedHarvesterBonus: 220,
      ownSeatBonus: 80,
      proactiveResupplyPct: 0.5,
      resupplyRefillSec: 2.0,
    },
    aiHarvester: {
      homeDistWeight: 0.35,
      sameSeatNodePenalty: 980,
      sameSeatClusterPenalty: 340,
      enemyHarvNodePenalty: 180,
      enemyThreatRadius: 420,
      allyCoverRadius: 380,
      allyCoverBonus: 110,
      allyCoverCap: 240,
      nodeStickinessBonus: -220,
      reevalIntervalTicks: 55,
    },
    aiFlagship: {
      holdEnterMult: 0.94,
      holdExitMult: 1.12,
      coverMaxDist: 1250,
      supportHarvUnderFireBonus: -800,
      supportHarvCargoBonus: -220,
      supportHarvStickyBonus: -260,
    },
  };
}

export function mergeSPATuningDefaults(raw?: Partial<SPATuningConfig>): SPATuningConfig {
  const def = defaultSPATuningConfig();
  return {
    ...def,
    ...(raw || {}),
    aiTargeting: { ...def.aiTargeting!, ...(raw?.aiTargeting || {}) },
    aiManeuver: { ...def.aiManeuver!, ...(raw?.aiManeuver || {}) },
    aiRepair: { ...def.aiRepair!, ...(raw?.aiRepair || {}) },
    aiHarvester: { ...def.aiHarvester!, ...(raw?.aiHarvester || {}) },
    aiFlagship: { ...def.aiFlagship!, ...(raw?.aiFlagship || {}) },
  };
}

export interface SPARuleset {
  rulesetId: number;
  name: string;
  arenaWidth: number;
  arenaHeight: number;
  targetClusterCount: number;
  startingResource: number;
  maxResourceMeter: number;
  maxActiveUnitsPerSeat: number;
  cargoDropTtlSec: number;
  baseOffloadRadius: number;
  squadCostMultiplier: number;
  battalionCostMultiplier: number;
  deployCooldownTicks: number;
  countdownSec: number;
  baseShieldRegenPerSec: number;
  baseRegenDelaySec: number;
  isActive: boolean;
  updatedAt: string;

  // Beta Game Conditions & Dollar Capital Levers
  enableCapitalVictory: boolean;
  enableBaseDestructionVictory: boolean;
  enableBankruptcyElimination: boolean;
  matchTimeLimitSec: number;
  tiebreakerMode: SPATiebreakerMode;
  passiveCapitalPerSec: number;
  cargoDropPct: number;
  fullCargoOffloadBonusPct: number;
  minPlayersToStart: number;
  baseSafeZoneRadius: number;
  basePointDefenseEnabled: boolean;

  // Rematch Lifecycle, Default Map & Simulation Tuning (Migration 017)
  allowInstantRematch: boolean;
  rematchCountdownSec: number;
  rematchMapMode: SPARematchMapMode;
  reloadConfigOnRematch: boolean;
  defaultArenaMapId: number;
  bgmTrack: string;
  menuBgmTrack: string;
  tuning: SPATuningConfig;
  authorId?: number | null;
  authorUsername?: string;
  isPublished?: boolean;
  isSandboxActive?: boolean;
  baseId?: number | null;
}

export interface SPAResource {
  resourceKey: string;
  enumCode: number;
  displayName: string;
  tier: 'common' | 'mid' | 'rare';
  tierRank: number;
  dollarValuePerUnit: number;
  allowedObjectTypes: string[];
  harvesterUnitClass: string;
  yieldPerSec: number;
  maxCargoValue: number;
  spawnWeight: number;
  colorHex: string;
  imageAssetKey?: string;
}

export const MIN_SPA_UNIT_SIZE_PX = 16;
export const MAX_SPA_UNIT_SIZE_PX = 320;
export const FACTION_RING_HALF_FACTOR = 0.48;
export const BASE_FACTION_RING_PAD_PX = 12;
export const LEADER_FACTION_RING_PAD_PX = 7;
export const SHIP_FACTION_RING_PAD_PX = 4;
export const SHIP_HITBOX_RADIUS_FACTOR = FACTION_RING_HALF_FACTOR;
export const BASE_HITBOX_RADIUS_FACTOR = FACTION_RING_HALF_FACTOR;

const DEFAULT_ARENA_UNIT_SIZE_PX: Record<string, number> = {
  corner_base: 118,
  flagship: 90,
  battalion_command_ship: 90,
  aegis_wall: 74,
  warp_frigate: 74,
  grav_extractor: 72,
  torpedo_bomber: 72,
  gun_emplacement: 68,
  specter_jammer: 64,
  cryo_flak: 62,
  command_escort: 62,
  mining_barge: 62,
  plasma_skimmer: 62,
  aegis_repair: 58,
  vortex_minelayer: 58,
  assault_gunship: 56,
  lancer_corvette: 56,
  supply_tender: 54,
  viper_interceptor: 46,
  phantom_transport: 46,
  ion_interceptor: 46,
  recon_probe: 42,
};

export function getDefaultArenaUnitSizePx(
  unitClass: string,
  isBase = false,
  weightClass = 2
): number {
  const known = DEFAULT_ARENA_UNIT_SIZE_PX[unitClass];
  if (known !== undefined) return known;
  if (isBase) return 118;
  const w = Math.max(1, Math.round(weightClass || 1));
  return Math.max(MIN_SPA_UNIT_SIZE_PX, Math.min(MAX_SPA_UNIT_SIZE_PX, 38 + w * 8));
}

export function clampArenaUnitSizePx(px: number): number {
  if (!Number.isFinite(px)) return 56;
  return Math.max(MIN_SPA_UNIT_SIZE_PX, Math.min(MAX_SPA_UNIT_SIZE_PX, Math.round(px)));
}

export function resolveArenaUnitSizePx(
  unitClass: string,
  configuredPx?: number,
  isBase = false,
  weightClass = 2
): number {
  if (typeof configuredPx === 'number' && Number.isFinite(configuredPx) && configuredPx > 0) {
    return clampArenaUnitSizePx(configuredPx);
  }
  return getDefaultArenaUnitSizePx(unitClass, isBase, weightClass);
}

export function computeArenaUnitHitboxRadius(
  _unitClass: string,
  unitSizePx: number,
  isBase = false,
  isSquadLeader = false
): number {
  const pad = isBase
    ? BASE_FACTION_RING_PAD_PX
    : isSquadLeader
    ? LEADER_FACTION_RING_PAD_PX
    : SHIP_FACTION_RING_PAD_PX;
  return Number((unitSizePx * FACTION_RING_HALF_FACTOR + pad).toFixed(1));
}

export interface SPAUnitExtendedStats {
  // Armor & Quadrant Vitals
  armorMitigation: number;
  armorHardnessRating: number;
  ablativePlatingDurability: number;
  quadrantShieldingEnabled: boolean;
  quadrantShieldPoolsEnabled: boolean;
  quadrantHullPoolsEnabled: boolean;
  directionalShieldArc: number;

  // Flight & Propulsion Physics
  strafingSpeed: number;
  angularVelocity: number;
  lateralThrustPower: number;
  reverseThrustPower: number;
  driftCoefficient: number;
  accelerationCurve: number;
  brakingThrustPower: number;
  inertialDamping: number;

  // Weapons, Ballistics & Thermal (live in 60Hz sim)
  weaponDispersionBloom: number;
  projectileTrackingCapability: number;
  shieldPenetrationFactor: number;
  sustainedFireLimitSeconds: number;
  barrelCoolingDurationSeconds: number;
  // Legacy unwired weapon JSONB fields kept optional for non-destructive DB deserialization
  maxRange?: number;
  engagementRangeCap?: number;
  initialOrdnanceCapacity?: number;
  turretTraverseSpeed?: number;
  burstSalvoCooldown?: number;
  beamRaycastDuration?: number;
  maxThermalCapacity?: number;
  thermalDissipationRate?: number;
  powerGridAllocationWeight?: number;
  weaponDeliveryType?: string;
  weaponPayloadType?: string;
  payloadConfig?: Record<string, unknown>;

  // Sensors, Radar, Stealth & AI Control
  visionRange: number;
  sensorRange: number;
  aggroRange: number;
  aggroThreatWeight: number;
  retreatMoraleThreshold: number;
  squadCohesionLeashRange: number;
  radarCrossSection: number;
  sensorResolutionTier: number;
  jammingSusceptibility: number;
  targetLockTime: number;
  radarImmunityActive: boolean;
  shieldGatedStealthThreshold: number;
  decloakOnActionFlag: boolean;
  stealthRecoveryDelaySeconds: number;

  // Logistics, Bays & Special Systems
  resourceHarvestingType: number;
  requiresReconTelemetry: boolean;
  requiresAnchorDrone: boolean;
  requiresReconAnchor: boolean;
  isStationaryAfterDeployment: boolean;
  isStationaryLandmarkBound: boolean;
  salvageableUponDestruction: boolean;
  portDockingBayStatus: boolean;
  starboardDeploymentBayStatus: boolean;
  gravitonVortexDuration: number;
  warpCanisterCapacity: number;
  emergencyWarpEvacuationTarget: boolean;
  repairResourceRequirementMask: Record<string, unknown>;
  wreckageProfile: Record<string, unknown>;
}

export function defaultSPAUnitExtendedStats(): SPAUnitExtendedStats {
  return {
    armorMitigation: 0,
    armorHardnessRating: 0,
    ablativePlatingDurability: 0,
    quadrantShieldingEnabled: false,
    quadrantShieldPoolsEnabled: false,
    quadrantHullPoolsEnabled: false,
    directionalShieldArc: 0,

    strafingSpeed: 1,
    angularVelocity: 30,
    lateralThrustPower: 1,
    reverseThrustPower: 1,
    driftCoefficient: 0,
    accelerationCurve: 1,
    brakingThrustPower: 2,
    inertialDamping: 1,

    weaponDispersionBloom: 0,
    projectileTrackingCapability: 0,
    shieldPenetrationFactor: 0,
    sustainedFireLimitSeconds: 0,
    barrelCoolingDurationSeconds: 0,
    burstSalvoCooldown: 0,
    beamRaycastDuration: 0,
    weaponDeliveryType: 'single',
    weaponPayloadType: '',
    payloadConfig: {},

    visionRange: 600,
    sensorRange: 500,
    aggroRange: 600,
    aggroThreatWeight: 1,
    retreatMoraleThreshold: 0,
    squadCohesionLeashRange: 500,
    radarCrossSection: 1,
    sensorResolutionTier: 1,
    jammingSusceptibility: 0,
    targetLockTime: 0,
    radarImmunityActive: false,
    shieldGatedStealthThreshold: 0,
    decloakOnActionFlag: true,
    stealthRecoveryDelaySeconds: 5,

    resourceHarvestingType: 0,
    requiresReconTelemetry: false,
    requiresAnchorDrone: false,
    requiresReconAnchor: false,
    isStationaryAfterDeployment: false,
    isStationaryLandmarkBound: false,
    salvageableUponDestruction: true,
    portDockingBayStatus: true,
    starboardDeploymentBayStatus: true,
    gravitonVortexDuration: 0,
    warpCanisterCapacity: 0,
    emergencyWarpEvacuationTarget: false,
    repairResourceRequirementMask: {},
    wreckageProfile: {},
  };
}

export interface SPAUnitConfig {
  unitClass: string;
  displayName: string;
  roleTag: string;
  weightClass: number;
  unitSizePx: number;
  resourceCost: number;
  isBase: boolean;
  unifiedVitals: boolean;
  isHarvester: boolean;
  isCommandShip: boolean;
  cargoCapacity: number;
  harvestRatePerSec: number;
  aiBehavior: string;
  projType: string;
  canFire: boolean;
  shieldBase: number;
  hullBase: number;
  shieldRegenRate: number;
  shieldRegenDelaySec: number;
  healRatePerSec: number;
  maxHealSupply: number;
  speed: number;
  turnRate: number;
  damagePerShot: number;
  maxCooldown: number;
  projectileSpeed: number;
  projectileRange: number;
  optimalRange: number;
  maxAmmo: number;
  cryoRadius: number;
  cryoDurationSeconds: number;
  cryoSlowFactor: number;
  rallyAuraRadius: number;
  isEnabled: boolean;
  defaultBaseLoopSlug?: string | null;
  compatibleDoctrines?: SPASquadDoctrine[];
  extendedStats: SPAUnitExtendedStats;
  authorId?: number | null;
  authorUsername?: string;
  isPublished?: boolean;
  isSandboxActive?: boolean;
  baseId?: string | null;
}

export interface SPASquadComp {
  id: number;
  name: string;
  formation: SPASquadFormation;
  doctrine: SPASquadDoctrine;
  doctrineTargetRef?: string | null;
  leaderSlot: number;
  units: string[];
  pilotIds?: number[];
}

export interface SPABattalionComp {
  id: number;
  name: string;
  stance: SPABattalionStance;
  commandUnit: string;
  units: string[];
}

export interface SPAPlayerLoadout {
  loadoutId: number;
  playerId: number;
  slotIndex: number;
  name: string;
  flagshipPilotId?: number;
  individualUnits: string[];
  squads: SPASquadComp[];
  battalions: SPABattalionComp[];
  updatedAt: string;
}

export interface SPAAIPreset {
  presetKey: string;
  displayName: string;
  description: string;
  isStarterDefault: boolean;
  individualUnits: string[];
  squads: SPASquadComp[];
  battalions: SPABattalionComp[];
  isEnabled: boolean;
}

export interface SPAGameModeRules {
  spawnBase: boolean;
  spawnFlagship: boolean;
  resourceHolder: 'base' | 'flagship';
  harvesterDeliveryTarget: 'base' | 'flagship';
  baseHealthIsResource: boolean;
  flagshipLossLocksDeploy: boolean;
  flagshipLossDefersToBase: boolean;
  keepDerelictBaseOnElim?: boolean;
  basePointDefenseEnabled: boolean;
  baseSafeZoneRadius: number;
  baseRaidDamagePerDrop: number;
  baseRaidCargoValue: number;
  cargoBoxColorHex: string;
  startingResource: number;
  maxResourceMeter: number;
  passiveCapitalPerSec: number;
  maxActiveUnitsPerSeat: number;
  matchTimeLimitSec: number;
  tiebreakerMode: string;

  // Spawning, Placement & Seat Bounds (Migration 059)
  flagshipSpawnMode?: SPAGameModeFlagshipSpawnMode;
  baseSpawnMode?: SPAGameModeBaseSpawnMode;
  minSpawnSeparationPx?: number;
  spawnEdgeMarginPx?: number;
  spawnObstacleClearancePx?: number;
  seatAvailabilityMode?: SPAGameModeSeatAvailabilityMode;
  deployOrigin?: SPAGameModeDeployOrigin;
  flagshipRespawnSec?: number;

  // Teams & Co-op Rules (Migration 059)
  allowTeams?: boolean;
  teamFormat?: SPAGameModeTeamFormat;
  sharedTeamCapitalVictory?: boolean;
  sharedAlliedHealing?: boolean;
  friendlyFireEnabled?: boolean;

  // Starting Force & Unit Roster Rules (Migration 059)
  startingEscortUnits?: string[];
  enableHarvesters?: boolean;
  allowedUnitClasses?: string[];
  bannedUnitClasses?: string[];

  // Combat, Economy & Pace Multipliers (Migration 059)
  unitCostMult?: number;
  harvestYieldMult?: number;
  deployCooldownMult?: number;
  damageMult?: number;
  speedMult?: number;
  flagshipHpMult?: number;
  baseHpMult?: number;
  cargoDropPctOverride?: number;

  // Match Format, Loadout Source & Duel Slots
  matchFormat?: SPAGameModeMatchFormat;
  playerLoadoutMode?: SPAGameModePlayerLoadoutMode;
  duelMaxSquadSize?: number;
  allowPlayerPilots?: boolean;
  pveEnemySlots?: SPAModeUnitSlot[];
  preconfiguredPlayerSlots?: SPAModeUnitSlot[];

  // Full-Fleet Start, Deploy Caps & Free Cost
  deployFullFleetOnStart?: boolean;
  fullFleetRespectUnitCap?: boolean;
  disableMidMatchDeploy?: boolean;
  freeDeployEnabled?: boolean;
  maxTotalUnitsDeployedPerSeat?: number;
  maxTotalSquadsDeployedPerSeat?: number;

  // Free Unit Respawns & Stock Lives
  freeUnitRespawnSec?: number;
  freeRespawnMaxLives?: number;
  freeRespawnGranularity?: SPAGameModeRespawnGranularity;
  respawnPreservesPilots?: boolean;
}

export interface SPAGameModeWinConditions {
  enableBaseDestructionVictory: boolean;
  enableFlagshipEliminationVictory: boolean;
  enableCapitalVictory: boolean;
  enableBankruptcyElimination: boolean;
  killScoreVictoryTarget?: number;
}

export type SPAGameModeShowcaseScene = 'battle' | 'logistics' | 'siege';

export interface SPAGameMode {
  modeKey: string;
  displayName: string;
  description: string;
  accentColor: string;
  isBuiltin: boolean;
  isEnabled: boolean;
  displayOrder: number;
  requiresBaseAnchors: boolean;
  compatibleMapIds: number[];
  minSeats: number;
  maxSeats: number;
  rules: SPAGameModeRules;
  winConditions: SPAGameModeWinConditions;
  showcaseScene: SPAGameModeShowcaseScene;
  showcaseUnits: string[];
  updatedAt?: string;
  authorId?: number | null;
  authorUsername?: string;
  isPublished?: boolean;
  isSandboxActive?: boolean;
  baseId?: string | null;
}

export interface SPAConfigSnapshot {
  ruleset: SPARuleset;
  units: Record<string, SPAUnitConfig>;
  resources: Record<string, SPAResource>;
  aiPresets: SPAAIPreset[];
  gameModes?: SPAGameMode[];
  devTuning?: PublicDevTuningConfig;
}

export interface SaveSPALoadoutRequest {
  playerId?: number;
  slotIndex: number;
  name: string;
  flagshipPilotId?: number;
  individualUnits: string[];
  squads: SPASquadComp[];
  battalions: SPABattalionComp[];
}

export interface SPARoomSummary {
  roomId: string;
  matchMode: 'pve' | 'pvp' | string;
  phase: string;
  mapId: number;
  humanCount: number;
  aiCount: number;
  openSlots: number;
  hostUsername: string;
}

export interface SPALoadoutsResponse {
  loadouts: SPAPlayerLoadout[];
}

// --- COST HELPERS (Integer Math, matching backend/internal/db/spa_db.go) ---

export function computeSPASquadCost(
  sq: SPASquadComp,
  units: Record<string, SPAUnitConfig>,
  multiplier = 1.0
): number {
  if (!sq.units || sq.units.length === 0) return 0;
  const mult = multiplier > 0 ? multiplier : 1.0;
  let sum = 0;
  for (const cls of sq.units) {
    const cfg = units[cls];
    if (!cfg || !cfg.isEnabled || cfg.isBase) return 0;
    sum += Math.trunc(cfg.resourceCost);
  }
  return mult === 1.0 ? sum : Math.round(sum * mult);
}

export function computeSPABattalionCost(
  bt: SPABattalionComp,
  units: Record<string, SPAUnitConfig>,
  multiplier = 1.0
): number {
  const mult = multiplier > 0 ? multiplier : 1.0;
  let sum = 0;
  let count = 0;
  if (bt.commandUnit && bt.commandUnit.trim()) {
    const cfg = units[bt.commandUnit];
    if (!cfg || !cfg.isEnabled || cfg.isBase) return 0;
    sum += Math.trunc(cfg.resourceCost);
    count++;
  }
  for (const cls of bt.units || []) {
    const cfg = units[cls];
    if (!cfg || !cfg.isEnabled || cfg.isBase) return 0;
    sum += Math.trunc(cfg.resourceCost);
    count++;
  }
  if (count === 0) return 0;
  return mult === 1.0 ? sum : Math.round(sum * mult);
}

export function hydrateUnitMapDefaults(
  raw: Record<string, SPAUnitConfig>
): Record<string, SPAUnitConfig> {
  const out: Record<string, SPAUnitConfig> = {};
  for (const [k, u] of Object.entries(raw)) {
    out[k] = {
      ...u,
      unitSizePx: resolveArenaUnitSizePx(u.unitClass || k, u.unitSizePx, u.isBase, u.weightClass),
      shieldRegenRate: u.shieldRegenRate ?? 0,
      shieldRegenDelaySec: u.shieldRegenDelaySec ?? 6,
      healRatePerSec: u.healRatePerSec ?? 0,
      maxHealSupply: u.maxHealSupply ?? 0,
      defaultBaseLoopSlug: u.defaultBaseLoopSlug ?? '',
      extendedStats: {
        ...defaultSPAUnitExtendedStats(),
        ...(u.extendedStats || {}),
        payloadConfig: { ...(u.extendedStats?.payloadConfig || {}) },
      },
    };
  }
  return out;
}

export function hydrateRulesetDefaults(rs: SPARuleset): SPARuleset {
  return {
    ...rs,
    allowInstantRematch: rs.allowInstantRematch ?? true,
    rematchCountdownSec: rs.rematchCountdownSec ?? 3,
    rematchMapMode: rs.rematchMapMode || 'same',
    reloadConfigOnRematch: rs.reloadConfigOnRematch ?? true,
    defaultArenaMapId: rs.defaultArenaMapId ?? 0,
    tuning: mergeSPATuningDefaults(rs.tuning),
  };
}
