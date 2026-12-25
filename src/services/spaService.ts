// src/services/spaService.ts
import { getApiBaseUrl } from '../config';
import {
  DEFAULT_ADMIN_DEV_TUNING,
  useDisplayConfigStore,
  type AdminDevTuningConfig,
  type AdminDevTuningPatch,
  type PublicDevTuningConfig,
} from '../config/displayConfigResolver';
import { useGraphicsConfigStore } from '../config/graphicsConfig';
import { hydrateCosmeticWireTable } from '../renderer/webgl2/shipBatcher';
import {
  type SPACosmeticKit,
  hydrateCosmeticKitTable,
  hydrateFactionCrestMap,
} from '../renderer/webgl2/cosmeticKitLut';
import type { NarrativeCharacter, SpriteFraming } from './campaignService';
import { getAuthHeaders } from './walletService';

export interface SPUnitTemplateSummary {
  type?: string;
  weightClass?: number;
  shieldBase?: number;
  hullBase?: number;
  speed?: number;
  turnRate?: number;
  dps?: number;
  maxCooldown?: number;
  projectileSpeed?: number;
  projectileRange?: number;
  optimalRange?: number;
}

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
export type SPATiebreakerMode = 'highest_capital' | 'highest_base_hp' | 'sudden_death';
export type SPARematchMapMode = 'same' | 'random_arena' | 'rotate_arena';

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
  recruitIntervalMult: number;
  tacticianIntervalMult: number;
  corsairIntervalMult: number;
  broadcastHz: number;
  minRenderDelayMs: number;
  maxRenderDelayMs: number;
  healingRebindRange: number;
  multiplayerReadyTimerSec: number;
  baseRaidDamagePerDrop: number;
  baseRaidCargoValue: number;
  cargoBoxColorHex: string;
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
    recruitIntervalMult: 1.35,
    tacticianIntervalMult: 1.0,
    corsairIntervalMult: 0.72,
    broadcastHz: 30,
    minRenderDelayMs: 65,
    maxRenderDelayMs: 200,
    healingRebindRange: 650,
    multiplayerReadyTimerSec: 45,
    baseRaidDamagePerDrop: 1500,
    baseRaidCargoValue: 250,
    cargoBoxColorHex: '#22c55e',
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

export const SPA_WEAPON_PAYLOAD_TYPES = [
  'none',
  'kinetic_laser',
  'kinetic_rotary',
  'ion_pulse',
  'railgun_slug',
  'torpedo_explosive',
  'cryo_flak_shell',
  'graviton_mine',
  'heavy_artillery',
  'beam_raycast',
  'sabotage_pulse',
  'repair_nanite_beam',
  'umbrella_shield_emitter',
  'extraction_beam',
  'resupply_tether',
] as const;

export interface SPAUnitExtendedStats {
  // Armor & Quadrant Vitals
  armorMitigation: number;
  armorHardnessRating: number;
  ablativePlatingDurability: number;
  quadrantShieldingEnabled: boolean;
  quadrantShieldPoolsEnabled: boolean;
  quadrantHullPoolsEnabled: boolean;
  directionalShieldArc: number;
  asymmetricVulnerabilityEnabled: boolean;
  rearHullBoostScalingEnabled: boolean;
  subsystemVulnerabilityMask: Record<string, unknown>;

  // Flight & Propulsion Physics
  strafingSpeed: number;
  angularVelocity: number;
  lateralThrustPower: number;
  reverseThrustPower: number;
  driftCoefficient: number;
  accelerationCurve: number;
  brakingThrustPower: number;
  inertialDamping: number;
  aftQuadrantPropulsionPenalty: boolean;

  // Weapons, Ballistics, Thermal & Power
  maxRange: number;
  engagementRangeCap: number;
  initialOrdnanceCapacity: number;
  turretTraverseSpeed: number;
  weaponDispersionBloom: number;
  projectileTrackingCapability: number;
  shieldPenetrationFactor: number;
  frontQuadrantWeaponInterlock: boolean;
  sustainedFireLimitSeconds: number;
  barrelCoolingDurationSeconds: number;
  burstSalvoCooldown: number;
  beamRaycastDuration: number;
  maxThermalCapacity: number;
  thermalDissipationRate: number;
  powerGridAllocationWeight: number;
  weaponPayloadType: string;
  payloadConfig: Record<string, unknown>;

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
    asymmetricVulnerabilityEnabled: false,
    rearHullBoostScalingEnabled: false,
    subsystemVulnerabilityMask: {},

    strafingSpeed: 1,
    angularVelocity: 30,
    lateralThrustPower: 1,
    reverseThrustPower: 1,
    driftCoefficient: 0,
    accelerationCurve: 1,
    brakingThrustPower: 2,
    inertialDamping: 1,
    aftQuadrantPropulsionPenalty: false,

    maxRange: 600,
    engagementRangeCap: 600,
    initialOrdnanceCapacity: -1,
    turretTraverseSpeed: 15,
    weaponDispersionBloom: 0,
    projectileTrackingCapability: 0,
    shieldPenetrationFactor: 0,
    frontQuadrantWeaponInterlock: false,
    sustainedFireLimitSeconds: 0,
    barrelCoolingDurationSeconds: 0,
    burstSalvoCooldown: 0,
    beamRaycastDuration: 0,
    maxThermalCapacity: 100,
    thermalDissipationRate: 10,
    powerGridAllocationWeight: 1,
    weaponPayloadType: 'kinetic_laser',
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
}

export interface SPAGameModeWinConditions {
  enableBaseDestructionVictory: boolean;
  enableFlagshipEliminationVictory: boolean;
  enableCapitalVictory: boolean;
  enableBankruptcyElimination: boolean;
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

const DEFAULT_MUTATION_TIMEOUT_MS = 15_000;

export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_MUTATION_TIMEOUT_MS,
  timeoutMessage = 'Request timed out — server did not respond in time. Please retry.'
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = init.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError' && !externalSignal?.aborted) {
      throw new Error(timeoutMessage);
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

export async function readHttpError(res: Response, fallback: string): Promise<string> {
  const status = res.status;
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  let text = '';
  try {
    text = (await res.text()).trim();
  } catch {
    return `${fallback} (HTTP ${status})`;
  }

  const looksLikeHtml =
    contentType.includes('text/html') ||
    /^<!doctype\s+html/i.test(text) ||
    /^<html[\s>]/i.test(text) ||
    /<\/html>/i.test(text);

  if (looksLikeHtml || !text) {
    if (status === 408) {
      return `${fallback}: Request timed out (HTTP 408). Please try again.`;
    }
    if (status === 502) {
      return `${fallback}: Bad gateway (HTTP 502). The server may be restarting.`;
    }
    if (status === 503) {
      return `${fallback}: Service temporarily unavailable (HTTP 503).`;
    }
    if (status === 504) {
      return `${fallback}: Gateway timed out (HTTP 504). Please try again.`;
    }
    if (status >= 520 && status <= 524) {
      return `${fallback}: Server timed out behind proxy (Cloudflare HTTP ${status}). Please retry.`;
    }
    return `${fallback} (HTTP ${status})`;
  }

  const normalized = text.replace(/\s+/g, ' ');
  return normalized.length > 240 ? `${normalized.slice(0, 237)}...` : normalized;
}

const readError = readHttpError;

// --- IN-MEMORY CACHE & IN-FLIGHT DEDUPLICATION FOR SEMI-STATIC ARENA PAYLOADS ---

const SPA_CACHE_TTL_MS = 5 * 60 * 1000;

let spaConfigCache: { apiBase: string; fetchedAt: number; data: SPAConfigSnapshot } | null = null;
let spaConfigInFlight: { apiBase: string; promise: Promise<SPAConfigSnapshot> } | null = null;
let spaConfigCacheVersion = 0;

const loreAICache = new Map<string, { fetchedAt: number; data: LoreAISnapshot }>();
const loreAIInFlight = new Map<string, Promise<LoreAISnapshot>>();
let loreAICacheVersion = 0;

export function invalidateSPAConfigCache(): void {
  spaConfigCacheVersion++;
  spaConfigCache = null;
  spaConfigInFlight = null;
}

export function invalidateSPALoreAICache(): void {
  loreAICacheVersion++;
  loreAICache.clear();
  loreAIInFlight.clear();
}

// --- REST API CALLS ---

export async function fetchSPAConfig(forceRefresh = false): Promise<SPAConfigSnapshot> {
  const apiBase = getApiBaseUrl();
  const now = Date.now();
  if (
    !forceRefresh &&
    spaConfigCache &&
    spaConfigCache.apiBase === apiBase &&
    now - spaConfigCache.fetchedAt < SPA_CACHE_TTL_MS
  ) {
    return spaConfigCache.data;
  }
  if (!forceRefresh && spaConfigInFlight && spaConfigInFlight.apiBase === apiBase) {
    return spaConfigInFlight.promise;
  }

  const reqVersion = spaConfigCacheVersion;
  const promise = (async () => {
    const res = await fetch(`${apiBase}/api/arena/sp/config`);
    if (!res.ok) {
      throw new Error(await readError(res, "Failed to load Space Pirate's Arena config"));
    }
    const data = (await res.json()) as SPAConfigSnapshot;
    const normalized: SPAConfigSnapshot = {
      ...data,
      ruleset: hydrateRulesetDefaults(data.ruleset),
      units: hydrateUnitMapDefaults(data.units || {}),
      resources: data.resources || {},
      aiPresets: Array.isArray(data.aiPresets) ? data.aiPresets : [],
      gameModes: Array.isArray(data.gameModes) ? data.gameModes : [],
      devTuning: data.devTuning,
    };
    if (reqVersion === spaConfigCacheVersion) {
      spaConfigCache = { apiBase, fetchedAt: Date.now(), data: normalized };
    }
    if (normalized.devTuning) {
      useDisplayConfigStore.getState().setAdminConfig(normalized.devTuning);
    }
    const minDelayBound =
      normalized.devTuning?.netcode?.minRenderDelayMs ??
      normalized.ruleset.tuning.minRenderDelayMs;
    const maxDelayBound =
      normalized.devTuning?.netcode?.maxRenderDelayMs ??
      normalized.ruleset.tuning.maxRenderDelayMs;
    useGraphicsConfigStore.getState().setDevNetBounds(minDelayBound, maxDelayBound);
    return normalized;
  })().finally(() => {
    if (spaConfigInFlight?.promise === promise) {
      spaConfigInFlight = null;
    }
  });

  spaConfigInFlight = { apiBase, promise };
  return promise;
}

export async function fetchSPALoadouts(): Promise<SPALoadoutsResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/arena/sp/loadouts`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await readError(res, 'Failed to load Arena Garage loadouts'));
  }
  const data = (await res.json()) as SPALoadoutsResponse;
  return {
    loadouts: Array.isArray(data.loadouts) ? data.loadouts : [],
  };
}

export async function saveSPALoadout(
  req: SaveSPALoadoutRequest
): Promise<{ success: boolean; loadout: SPAPlayerLoadout }> {
  const res = await fetch(`${getApiBaseUrl()}/api/arena/sp/loadouts/save`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(req),
  });
  if (!res.ok) {
    throw new Error(await readError(res, 'Failed to save Arena Garage loadout'));
  }
  return (await res.json()) as { success: boolean; loadout: SPAPlayerLoadout };
}

export async function fetchSPARooms(): Promise<SPARoomSummary[]> {
  const res = await fetch(`${getApiBaseUrl()}/api/arena/sp/rooms`);
  if (!res.ok) {
    throw new Error(await readError(res, 'Failed to list Arena PvP rooms'));
  }
  const data = await res.json();
  return Array.isArray(data) ? (data as SPARoomSummary[]) : [];
}

export async function createSPARoom(
  mode: 'pve' | 'pvp'
): Promise<{ success: boolean; roomId: string; mode: 'pve' | 'pvp' }> {
  const res = await fetchWithTimeout(
    `${getApiBaseUrl()}/api/arena/sp/rooms/create`,
    {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ mode }),
    },
    DEFAULT_MUTATION_TIMEOUT_MS,
    'Timed out creating Arena room. Please retry.'
  );
  if (!res.ok) {
    throw new Error(await readError(res, 'Failed to create Arena room'));
  }
  return (await res.json()) as { success: boolean; roomId: string; mode: 'pve' | 'pvp' };
}

export async function closeSPARoom(
  roomId: string
): Promise<{ success: boolean; closed: boolean }> {
  const res = await fetchWithTimeout(
    `${getApiBaseUrl()}/api/arena/sp/rooms/close`,
    {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ roomId }),
    },
    DEFAULT_MUTATION_TIMEOUT_MS,
    'Timed out closing Arena room.'
  );
  if (!res.ok) {
    throw new Error(await readError(res, 'Failed to close Arena room'));
  }
  return (await res.json()) as { success: boolean; closed: boolean };
}

// --- SPACE PIRATE'S ARENA ADMIN TYPES & API (HOUSE_ADMIN ONLY) ---

export interface SPAAdminConfigResponse {
  ruleset: SPARuleset;
  rulesets: SPARuleset[];
  units: Record<string, SPAUnitConfig>;
  resources: Record<string, SPAResource>;
  aiPresets: SPAAIPreset[];
  gameModes?: SPAGameMode[];
  unitTemplates: Record<string, SPUnitTemplateSummary>;
  devTuning: AdminDevTuningConfig;
}

export interface SPADevTuningPatchError extends Error {
  field?: string;
}

export interface SPAAIBehaviorOption {
  value: string;
  label: string;
  summary: string;
}

export const SPA_AI_BEHAVIORS: SPAAIBehaviorOption[] = [
  {
    value: 'skirmish_seek',
    label: 'Skirmish Seek',
    summary: 'Engage enemy ships and disrupt loaded harvesters with decoupled strafing.',
  },
  {
    value: 'harvester_hunter',
    label: 'Harvester Hunter',
    summary: 'Interdict rival harvesters by positioning between them and their flagship/base.',
  },
  {
    value: 'raid_harvesters',
    label: 'Raid Harvesters',
    summary: 'Cut off rival harvesters by moving between them and their flagship/base while firing.',
  },
  {
    value: 'escort_harvesters',
    label: 'Escort Harvesters',
    summary: 'Screen friendly harvesters and peel incoming raiders.',
  },
  {
    value: 'escort_interceptor',
    label: 'Escort Interceptor',
    summary: 'Protect allied convoys and prioritize hostile combat escorts.',
  },
  {
    value: 'defend_flagship',
    label: 'Defend Flagship',
    summary: 'Screen the allied flagship and peel hostiles entering its defensive perimeter.',
  },
  {
    value: 'aegis_repair',
    label: 'Aegis Repair Loop',
    summary: 'Seek damaged allies, heal shields/hull, then return to base to resupply.',
  },
  {
    value: 'standoff_sniper',
    label: 'Standoff Sniper',
    summary: 'Engage heavy targets and harvesters from maximum optimal range.',
  },
  {
    value: 'cryo_support',
    label: 'Cryo Support',
    summary: 'Target clustered hostiles and loaded harvesters with Cryo AoE slows.',
  },
  {
    value: 'assault_base',
    label: 'Assault Base',
    summary: 'Push rival Corner Command Bases while engaging defenders in range.',
  },
  {
    value: 'heavy_bounty_striker',
    label: 'Heavy Striker',
    summary: 'Focus high-tier harvesters, capital ships, and rival Corner Bases.',
  },
  {
    value: 'battalion_anchor',
    label: 'Battalion Anchor',
    summary: 'Heavy frontline anchor emitting a passive shield rally aura.',
  },
  {
    value: 'nearest_threat',
    label: 'Nearest Threat',
    summary: 'Engage the closest visible hostile target.',
  },
  {
    value: 'harvester_gather_return',
    label: 'Harvester Loop',
    summary: 'Scoop dropped cargo pods, mine drifting nodes, and offload at base.',
  },
  {
    value: 'base_point_defense',
    label: 'Base Point Defense',
    summary: 'Stationary corner citadel turret (health equals held bank balance).',
  },
];

export function formatSPAAIBehaviorLabel(behavior: string): string {
  const found = SPA_AI_BEHAVIORS.find((b) => b.value === behavior);
  if (found) return found.label;
  return behavior
    .split('_')
    .map((p) => (p ? p.charAt(0).toUpperCase() + p.slice(1) : ''))
    .join(' ');
}

function hydrateUnitMapDefaults(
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
      extendedStats: {
        ...defaultSPAUnitExtendedStats(),
        ...(u.extendedStats || {}),
      },
    };
  }
  return out;
}

function hydrateRulesetDefaults(rs: SPARuleset): SPARuleset {
  return {
    ...rs,
    allowInstantRematch: rs.allowInstantRematch ?? true,
    rematchCountdownSec: rs.rematchCountdownSec ?? 3,
    rematchMapMode: rs.rematchMapMode || 'same',
    reloadConfigOnRematch: rs.reloadConfigOnRematch ?? true,
    defaultArenaMapId: rs.defaultArenaMapId ?? 0,
    tuning: { ...defaultSPATuningConfig(), ...(rs.tuning || {}) },
  };
}

export async function adminFetchSPAConfig(): Promise<SPAAdminConfigResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/config`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await readError(res, "Failed to load Space Pirate's Arena admin config"));
  }
  const data = (await res.json()) as SPAAdminConfigResponse;
  const activeRs = hydrateRulesetDefaults(data.ruleset);
  const rulesets = Array.isArray(data.rulesets) && data.rulesets.length > 0
    ? data.rulesets.map(hydrateRulesetDefaults)
    : [activeRs];
  const devTuning: AdminDevTuningConfig = data.devTuning
    ? {
        displayDefaults: {
          ...DEFAULT_ADMIN_DEV_TUNING.displayDefaults,
          ...(data.devTuning.displayDefaults || {}),
        },
        drs: { ...DEFAULT_ADMIN_DEV_TUNING.drs, ...(data.devTuning.drs || {}) },
        renderPasses: {
          ...DEFAULT_ADMIN_DEV_TUNING.renderPasses,
          ...(data.devTuning.renderPasses || {}),
        },
        textureBudgets: {
          ...DEFAULT_ADMIN_DEV_TUNING.textureBudgets,
          ...(data.devTuning.textureBudgets || {}),
        },
        netcode: { ...DEFAULT_ADMIN_DEV_TUNING.netcode, ...(data.devTuning.netcode || {}) },
        serverRoomLimits: {
          ...DEFAULT_ADMIN_DEV_TUNING.serverRoomLimits,
          ...(data.devTuning.serverRoomLimits || {}),
        },
        telemetry: {
          ...DEFAULT_ADMIN_DEV_TUNING.telemetry,
          ...(data.devTuning.telemetry || {}),
        },
      }
    : DEFAULT_ADMIN_DEV_TUNING;
  useDisplayConfigStore.getState().setAdminConfig(devTuning);
  return {
    ruleset: activeRs,
    rulesets,
    units: hydrateUnitMapDefaults(data.units || {}),
    resources: data.resources || {},
    aiPresets: Array.isArray(data.aiPresets) ? data.aiPresets : [],
    gameModes: Array.isArray(data.gameModes) ? data.gameModes : [],
    unitTemplates: data.unitTemplates || {},
    devTuning,
  };
}

export async function adminPatchSPADevTuning(
  patch: AdminDevTuningPatch
): Promise<{ success: boolean; devTuning: AdminDevTuningConfig }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/config`, {
    method: 'PATCH',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(patch),
  });
  if (!res.ok) {
    let field: string | undefined;
    let message = 'Failed to update Admin Dev Tuning config';
    try {
      const errBody = (await res.json()) as {
        error?: string;
        field?: string;
        message?: string;
      };
      if (errBody.field) field = errBody.field;
      if (errBody.message) {
        message = field ? `${field}: ${errBody.message}` : errBody.message;
      }
    } catch {
      message = await readError(res, message);
    }
    const err = new Error(message) as SPADevTuningPatchError;
    err.field = field;
    throw err;
  }
  const payload = (await res.json()) as {
    success: boolean;
    devTuning: AdminDevTuningConfig;
  };
  invalidateSPAConfigCache();
  if (payload.devTuning) {
    useDisplayConfigStore.getState().setAdminConfig(payload.devTuning);
    useGraphicsConfigStore
      .getState()
      .setDevNetBounds(
        payload.devTuning.netcode.minRenderDelayMs,
        payload.devTuning.netcode.maxRenderDelayMs
      );
  }
  return payload;
}

export async function adminUpdateSPARuleset(
  ruleset: SPARuleset,
  activate = false
): Promise<{ success: boolean; ruleset: SPARuleset; rulesets?: SPARuleset[] }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/ruleset`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ ruleset, activate }),
  });
  if (!res.ok) {
    throw new Error(await readError(res, 'Failed to update Arena ruleset'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as { success: boolean; ruleset: SPARuleset; rulesets?: SPARuleset[] };
}

export async function adminActivateSPARuleset(
  rulesetId: number
): Promise<{ success: boolean; ruleset: SPARuleset; rulesets: SPARuleset[] }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/ruleset/activate`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ rulesetId }),
  });
  if (!res.ok) {
    throw new Error(await readError(res, 'Failed to activate Arena ruleset'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as { success: boolean; ruleset: SPARuleset; rulesets: SPARuleset[] };
}

export async function adminDeleteSPARuleset(
  rulesetId: number
): Promise<{ success: boolean; rulesets: SPARuleset[] }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/arena/sp/ruleset?id=${encodeURIComponent(rulesetId)}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(),
    }
  );
  if (!res.ok) {
    throw new Error(await readError(res, 'Failed to delete Arena ruleset'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as { success: boolean; rulesets: SPARuleset[] };
}

export async function adminSaveSPAAIPreset(
  preset: SPAAIPreset
): Promise<{ success: boolean; preset: SPAAIPreset; aiPresets: SPAAIPreset[] }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/preset`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ preset }),
  });
  if (!res.ok) {
    throw new Error(await readError(res, 'Failed to save AI/Starter preset'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as { success: boolean; preset: SPAAIPreset; aiPresets: SPAAIPreset[] };
}

export async function adminDeleteSPAAIPreset(
  presetKey: string
): Promise<{ success: boolean; aiPresets: SPAAIPreset[] }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/arena/sp/preset?presetKey=${encodeURIComponent(presetKey)}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(),
    }
  );
  if (!res.ok) {
    throw new Error(await readError(res, 'Failed to delete AI/Starter preset'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as { success: boolean; aiPresets: SPAAIPreset[] };
}

export async function adminUpdateSPAResource(
  resource: SPAResource
): Promise<{ success: boolean; resource: SPAResource; resources?: Record<string, SPAResource> }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/resource`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ resource }),
  });
  if (!res.ok) {
    throw new Error(await readError(res, 'Failed to save Arena resource'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as {
    success: boolean;
    resource: SPAResource;
    resources?: Record<string, SPAResource>;
  };
}

export async function adminDeleteSPAResource(
  resourceKey: string
): Promise<{ success: boolean; resources?: Record<string, SPAResource> }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/arena/sp/resource?resourceKey=${encodeURIComponent(resourceKey)}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(),
    }
  );
  if (!res.ok) {
    throw new Error(await readError(res, 'Failed to delete Arena resource'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as { success: boolean; resources?: Record<string, SPAResource> };
}

export async function adminSaveSPAGameMode(
  mode: SPAGameMode
): Promise<{ success: boolean; mode: SPAGameMode }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/mode`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ mode }),
  });
  if (!res.ok) {
    throw new Error(await readError(res, 'Failed to save Arena game mode'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as { success: boolean; mode: SPAGameMode };
}

export async function adminDeleteSPAGameMode(modeKey: string): Promise<{ success: boolean }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/arena/sp/mode?modeKey=${encodeURIComponent(modeKey)}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(),
    }
  );
  if (!res.ok) {
    throw new Error(await readError(res, 'Failed to delete Arena game mode'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as { success: boolean };
}

export async function adminSaveSPAUnit(
  unit: SPAUnitConfig
): Promise<{ success: boolean; unit: SPAUnitConfig }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/unit`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ unit }),
  });
  if (!res.ok) {
    throw new Error(await readError(res, 'Failed to save Arena unit'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as { success: boolean; unit: SPAUnitConfig };
}

export async function adminDeleteSPAUnit(unitClass: string): Promise<{ success: boolean }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/arena/sp/unit?unitClass=${encodeURIComponent(unitClass)}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(),
    }
  );
  if (!res.ok) {
    throw new Error(await readError(res, 'Failed to remove Arena unit'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as { success: boolean };
}

// --- CANON LORE & AI NAVAL COMMANDERS ---

export type AIDeployTempo = 'swarm_stream' | 'wave_hoarder' | 'adaptive';
export type AIOpeningDoctrine = 'eco_boom' | 'early_raider' | 'balanced';
export type AISquadRotation = 'weighted_random' | 'sequential' | 'situational';

export interface LorePlanet {
  planetId: number;
  planetKey: string;
  name: string;
  description: string;
  accentColor: string;
  createdAt?: string;
}

export interface LoreNation {
  nationId: number;
  planetId: number;
  nationKey: string;
  name: string;
  description: string;
  accentColor: string;
  symbolAssetKey?: string;
  createdAt?: string;
}

export interface LoreNavy {
  navyId: number;
  nationId: number;
  navyKey: string;
  name: string;
  doctrineSummary: string;
  accentColor: string;
  createdAt?: string;
}

export interface LoreNavalRank {
  rankId: number;
  rankOrder: number;
  title: string;
  abbreviation: string;
  symbolKey?: string;
}

export interface AIDeployProfile {
  deployTempo: AIDeployTempo;
  openingDoctrine: AIOpeningDoctrine;
  openingSequence: number[];
  openingWindowSec: number;
  minHarvesters: number;
  maxHarvesters: number;
  emergencyReserveDollars: number;
  waveTargetDollars: number;
  fleetCapTargetPct: number;
  capitalClinchHoldPct: number;
  baseDefenseTriggerPct: number;
  leaderSuppressionPct: number;
  squadRotation: AISquadRotation;
  decisionIntervalSec: number;
  economySquadId: number;
  defenseSquadId: number;
  raidSquadId: number;
  siegeSquadId: number;
  squadWeights: number[];
  squadCooldownsSec: number[];
}

export type AIFlagshipNavStance = 'hold' | 'advance' | 'support' | 'evade';

export interface AIFlagshipNavConfig {
  defaultStance: AIFlagshipNavStance;
  evalIntervalSec: number;
  minHoldSec: number;
  evadeShieldPct: number;
  evadeHullPct: number;
  reengageShieldPct: number;
  supportHarvesterUnderFire: boolean;
  supportMinFriendlyEscorts: number;
  advanceFleetPowerRatio: number;
  advanceEnemyFlagshipHullPct: number;
  advanceAfterMatchSec: number;
  holdWhenEnemyInRange: boolean;
}

export interface SPAAICommander {
  commanderId: number;
  navyId: number;
  rankId: number;
  name: string;
  callsign: string;
  bio: string;
  portraitPath?: string;
  portraitFraming?: Partial<SpriteFraming>;
  individualUnits: string[];
  squads: SPASquadComp[];
  deployProfile: AIDeployProfile;
  flagshipNavConfig?: AIFlagshipNavConfig;
  isEnabled: boolean;
  createdAt?: string;
  updatedAt?: string;

  // Hydrated relational lore metadata
  rankOrder?: number;
  rankTitle?: string;
  rankAbbr?: string;
  navyName?: string;
  navyAccentColor?: string;
  nationId?: number;
  nationName?: string;
  planetId?: number;
  planetName?: string;
}

export interface LoreAISnapshot {
  planets: LorePlanet[];
  nations: LoreNation[];
  navies: LoreNavy[];
  ranks: LoreNavalRank[];
  commanders: SPAAICommander[];
  characters?: NarrativeCharacter[];
}

export function defaultAIDeployProfile(): AIDeployProfile {
  return {
    deployTempo: 'adaptive',
    openingDoctrine: 'balanced',
    openingSequence: [],
    openingWindowSec: 0,
    minHarvesters: 1,
    maxHarvesters: 3,
    emergencyReserveDollars: 150,
    waveTargetDollars: 0,
    fleetCapTargetPct: 100,
    capitalClinchHoldPct: 0,
    baseDefenseTriggerPct: 70,
    leaderSuppressionPct: 70,
    squadRotation: 'situational',
    decisionIntervalSec: 2.0,
    economySquadId: 0,
    defenseSquadId: 0,
    raidSquadId: 0,
    siegeSquadId: 0,
    squadWeights: [25, 25, 25, 25, 25, 25, 25, 25],
    squadCooldownsSec: [0, 0, 0, 0, 0, 0, 0, 0],
  };
}

export function normalizeAIDeployProfile(raw?: Partial<AIDeployProfile> | null): AIDeployProfile {
  const def = defaultAIDeployProfile();
  const merged = { ...def, ...(raw || {}) };
  const weights = Array.isArray(raw?.squadWeights)
    ? Array.from({ length: 8 }, (_, i) => {
        const v = Number(raw?.squadWeights?.[i]);
        return Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : 25;
      })
    : [...def.squadWeights];
  const cooldowns = Array.isArray(raw?.squadCooldownsSec)
    ? Array.from({ length: 8 }, (_, i) => {
        const v = Number(raw?.squadCooldownsSec?.[i]);
        return Number.isFinite(v) ? Math.max(0, Math.min(60, v)) : 0;
      })
    : [...def.squadCooldownsSec];
  const openingSeq = Array.isArray(raw?.openingSequence)
    ? raw.openingSequence
        .map((n) => Math.floor(Number(n)))
        .filter((n) => n >= 1 && n <= 8)
        .slice(0, 6)
    : [];
  return {
    ...merged,
    openingSequence: openingSeq,
    fleetCapTargetPct: merged.fleetCapTargetPct > 0 ? merged.fleetCapTargetPct : 100,
    squadWeights: weights.some((w) => w > 0) ? weights : [...def.squadWeights],
    squadCooldownsSec: cooldowns,
  };
}

export function defaultAIFlagshipNavConfig(): AIFlagshipNavConfig {
  return {
    defaultStance: 'hold',
    evalIntervalSec: 0.5,
    minHoldSec: 2.5,
    evadeShieldPct: 25,
    evadeHullPct: 60,
    reengageShieldPct: 65,
    supportHarvesterUnderFire: true,
    supportMinFriendlyEscorts: 1,
    advanceFleetPowerRatio: 1.15,
    advanceEnemyFlagshipHullPct: 45,
    advanceAfterMatchSec: 120,
    holdWhenEnemyInRange: true,
  };
}

export function normalizeAIFlagshipNavConfig(
  raw?: Partial<AIFlagshipNavConfig> | null
): AIFlagshipNavConfig {
  const def = defaultAIFlagshipNavConfig();
  const merged = { ...def, ...(raw || {}) };
  const validStances: AIFlagshipNavStance[] = ['hold', 'advance', 'support', 'evade'];
  const defaultStance = validStances.includes(merged.defaultStance)
    ? merged.defaultStance
    : def.defaultStance;
  const evalIntervalSec = Number.isFinite(Number(merged.evalIntervalSec))
    ? Math.max(0.25, Math.min(10, Number(merged.evalIntervalSec)))
    : def.evalIntervalSec;
  const minHoldSec = Number.isFinite(Number(merged.minHoldSec))
    ? Math.max(0.5, Math.min(15, Number(merged.minHoldSec)))
    : def.minHoldSec;
  const evadeShieldPct = Number.isFinite(Number(merged.evadeShieldPct))
    ? Math.max(0, Math.min(95, Math.round(Number(merged.evadeShieldPct))))
    : def.evadeShieldPct;
  const evadeHullPct = Number.isFinite(Number(merged.evadeHullPct))
    ? Math.max(0, Math.min(95, Math.round(Number(merged.evadeHullPct))))
    : def.evadeHullPct;
  let reengageShieldPct = Number.isFinite(Number(merged.reengageShieldPct))
    ? Math.max(10, Math.min(100, Math.round(Number(merged.reengageShieldPct))))
    : def.reengageShieldPct;
  if (evadeShieldPct > 0 && reengageShieldPct < evadeShieldPct + 10) {
    reengageShieldPct = Math.min(100, evadeShieldPct + 10);
  }
  return {
    defaultStance,
    evalIntervalSec,
    minHoldSec,
    evadeShieldPct,
    evadeHullPct,
    reengageShieldPct,
    supportHarvesterUnderFire: Boolean(merged.supportHarvesterUnderFire),
    supportMinFriendlyEscorts: Math.max(
      0,
      Math.min(10, Math.round(Number(merged.supportMinFriendlyEscorts) || 0))
    ),
    advanceFleetPowerRatio: Math.max(
      0,
      Math.min(3, Number(merged.advanceFleetPowerRatio) || 0)
    ),
    advanceEnemyFlagshipHullPct: Math.max(
      0,
      Math.min(100, Math.round(Number(merged.advanceEnemyFlagshipHullPct) || 0))
    ),
    advanceAfterMatchSec: Math.max(
      0,
      Math.min(600, Math.round(Number(merged.advanceAfterMatchSec) || 0))
    ),
    holdWhenEnemyInRange: Boolean(merged.holdWhenEnemyInRange),
  };
}

export const AI_FLAGSHIP_NAV_ARCHETYPES: Record<
  string,
  { label: string; config: AIFlagshipNavConfig }
> = {
  brawler: {
    label: 'Aggressive Brawler',
    config: {
      defaultStance: 'advance',
      evalIntervalSec: 0.4,
      minHoldSec: 2.0,
      evadeShieldPct: 20,
      evadeHullPct: 45,
      reengageShieldPct: 55,
      supportHarvesterUnderFire: false,
      supportMinFriendlyEscorts: 0,
      advanceFleetPowerRatio: 0.95,
      advanceEnemyFlagshipHullPct: 60,
      advanceAfterMatchSec: 45,
      holdWhenEnemyInRange: false,
    },
  },
  guardian: {
    label: 'Harvester Guardian',
    config: {
      defaultStance: 'support',
      evalIntervalSec: 0.5,
      minHoldSec: 2.5,
      evadeShieldPct: 30,
      evadeHullPct: 65,
      reengageShieldPct: 70,
      supportHarvesterUnderFire: true,
      supportMinFriendlyEscorts: 2,
      advanceFleetPowerRatio: 1.35,
      advanceEnemyFlagshipHullPct: 40,
      advanceAfterMatchSec: 150,
      holdWhenEnemyInRange: true,
    },
  },
  skirmisher: {
    label: 'Cautious Skirmisher',
    config: {
      defaultStance: 'hold',
      evalIntervalSec: 0.35,
      minHoldSec: 2.0,
      evadeShieldPct: 40,
      evadeHullPct: 75,
      reengageShieldPct: 80,
      supportHarvesterUnderFire: true,
      supportMinFriendlyEscorts: 2,
      advanceFleetPowerRatio: 1.5,
      advanceEnemyFlagshipHullPct: 35,
      advanceAfterMatchSec: 180,
      holdWhenEnemyInRange: true,
    },
  },
  admiral: {
    label: 'Balanced Admiral',
    config: defaultAIFlagshipNavConfig(),
  },
};

export async function fetchSPALoreAI(
  includeDisabled = false,
  forceRefresh = false
): Promise<LoreAISnapshot> {
  const apiBase = getApiBaseUrl();
  const cacheKey = `${apiBase}|${includeDisabled ? 'all' : 'enabled'}`;
  const now = Date.now();

  if (!forceRefresh) {
    const cached = loreAICache.get(cacheKey);
    if (cached && now - cached.fetchedAt < SPA_CACHE_TTL_MS) {
      return cached.data;
    }
    const existing = loreAIInFlight.get(cacheKey);
    if (existing) {
      return existing;
    }
  }

  const qs = includeDisabled ? '?includeDisabled=true' : '';
  const reqVersion = loreAICacheVersion;
  const promise = (async () => {
    const res = await fetch(`${apiBase}/api/arena/sp/lore-ai${qs}`);
    if (!res.ok) {
      throw new Error(await readError(res, 'Failed to load Lore & AI Commanders'));
    }
    const data = (await res.json()) as LoreAISnapshot;
    const normalized: LoreAISnapshot = {
      planets: Array.isArray(data.planets) ? data.planets : [],
      nations: Array.isArray(data.nations) ? data.nations : [],
      navies: Array.isArray(data.navies) ? data.navies : [],
      ranks: Array.isArray(data.ranks) ? data.ranks : [],
      commanders: Array.isArray(data.commanders) ? data.commanders : [],
      characters: Array.isArray(data.characters)
        ? data.characters.map((c) => ({
            ...c,
            expressions: Array.isArray(c.expressions) ? c.expressions : [],
          }))
        : [],
    };
    hydrateFactionCrestMap(normalized.nations);
    if (reqVersion === loreAICacheVersion) {
      loreAICache.set(cacheKey, { fetchedAt: Date.now(), data: normalized });
    }
    return normalized;
  })().finally(() => {
    if (loreAIInFlight.get(cacheKey) === promise) {
      loreAIInFlight.delete(cacheKey);
    }
  });

  loreAIInFlight.set(cacheKey, promise);
  return promise;
}

export async function adminSaveLorePlanet(
  planet: Omit<LorePlanet, 'planetId'> & { planetId?: number }
): Promise<{ success: boolean; planetId: number; snapshot: LoreAISnapshot }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/lore/planet`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(planet),
  });
  if (!res.ok) throw new Error(await readError(res, 'Failed to save planet'));
  invalidateSPALoreAICache();
  return await res.json();
}

export async function adminDeleteLorePlanet(
  planetId: number
): Promise<{ success: boolean; snapshot: LoreAISnapshot }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/arena/sp/lore/planet?id=${encodeURIComponent(planetId)}`,
    { method: 'DELETE', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readError(res, 'Failed to delete planet'));
  invalidateSPALoreAICache();
  return await res.json();
}

export async function adminSaveLoreNation(
  nation: Omit<LoreNation, 'nationId'> & { nationId?: number }
): Promise<{ success: boolean; nationId: number; snapshot: LoreAISnapshot }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/lore/nation`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(nation),
  });
  if (!res.ok) throw new Error(await readError(res, 'Failed to save nation'));
  invalidateSPALoreAICache();
  return await res.json();
}

export async function adminDeleteLoreNation(
  nationId: number
): Promise<{ success: boolean; snapshot: LoreAISnapshot }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/arena/sp/lore/nation?id=${encodeURIComponent(nationId)}`,
    { method: 'DELETE', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readError(res, 'Failed to delete nation'));
  invalidateSPALoreAICache();
  return await res.json();
}

export async function adminSaveLoreNavy(
  navy: Omit<LoreNavy, 'navyId'> & { navyId?: number }
): Promise<{ success: boolean; navyId: number; snapshot: LoreAISnapshot }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/lore/navy`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(navy),
  });
  if (!res.ok) throw new Error(await readError(res, 'Failed to save navy'));
  invalidateSPALoreAICache();
  return await res.json();
}

export async function adminDeleteLoreNavy(
  navyId: number
): Promise<{ success: boolean; snapshot: LoreAISnapshot }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/arena/sp/lore/navy?id=${encodeURIComponent(navyId)}`,
    { method: 'DELETE', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readError(res, 'Failed to delete navy'));
  invalidateSPALoreAICache();
  return await res.json();
}

export async function adminSaveLoreNavalRank(
  rank: Omit<LoreNavalRank, 'rankId'> & { rankId?: number }
): Promise<{ success: boolean; rankId: number; snapshot: LoreAISnapshot }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/lore/rank`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(rank),
  });
  if (!res.ok) throw new Error(await readError(res, 'Failed to save naval rank'));
  invalidateSPALoreAICache();
  return await res.json();
}

export async function adminDeleteLoreNavalRank(
  rankId: number
): Promise<{ success: boolean; snapshot: LoreAISnapshot }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/arena/sp/lore/rank?id=${encodeURIComponent(rankId)}`,
    { method: 'DELETE', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readError(res, 'Failed to delete naval rank'));
  invalidateSPALoreAICache();
  return await res.json();
}

export async function adminSaveSPAAICommander(
  commander: Omit<SPAAICommander, 'commanderId'> & { commanderId?: number }
): Promise<{ success: boolean; commanderId: number; snapshot: LoreAISnapshot }> {
  const res = await fetchWithTimeout(
    `${getApiBaseUrl()}/api/admin/arena/sp/commanders`,
    {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(commander),
    },
    DEFAULT_MUTATION_TIMEOUT_MS,
    'Timed out saving AI commander. Check server connection and retry.'
  );
  if (!res.ok) throw new Error(await readError(res, 'Failed to save AI commander'));
  invalidateSPALoreAICache();
  return await res.json();
}

export async function adminDeleteSPAAICommander(
  commanderId: number
): Promise<{ success: boolean; snapshot: LoreAISnapshot }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/arena/sp/commanders?id=${encodeURIComponent(commanderId)}`,
    { method: 'DELETE', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readError(res, 'Failed to delete AI commander'));
  invalidateSPALoreAICache();
  return await res.json();
}

// --- COSMETICS CATALOG, ENTITLEMENTS & LOADOUTS (Migration 027) ---

export interface SPACosmeticItem {
  id: number;
  slug: string;
  wireId: number;
  category: 'skin' | 'livery' | 'trail' | 'shield';
  displayName: string;
  description: string;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  unitType: string;
  priceCents: number;
  primaryHex: string;
  secondaryHex: string;
  emissiveHex: string;
  trailHex: string;
  shieldHex: string;
  glbAssetUrl: string;
  isActive: boolean;
  sortOrder: number;
}

export interface SPACosmeticLoadout {
  skinWireId: number;
  liveryWireId: number;
  trailWireId: number;
  shieldWireId: number;
}

export interface SPAMyCosmeticsResponse {
  items: SPACosmeticItem[];
  ownedWireIds: number[];
  loadoutsByUnit: Record<string, SPACosmeticLoadout>;
}

let spaCosmeticsCatalogCache: {
  apiBase: string;
  fetchedAt: number;
  data: SPACosmeticItem[];
} | null = null;
let spaCosmeticsCatalogInFlight: {
  apiBase: string;
  promise: Promise<SPACosmeticItem[]>;
} | null = null;
let spaCosmeticsCatalogVersion = 0;

export function invalidateSPACosmeticsCatalogCache(): void {
  spaCosmeticsCatalogVersion++;
  spaCosmeticsCatalogCache = null;
  spaCosmeticsCatalogInFlight = null;
}

/**
 * Fetches active cosmetics from PostgreSQL-backed SPACache and immediately hydrates
 * the zero-string uint16 -> RGB GPU lookup table in ShipBatcher/RibbonTrails/Shields.
 */
export async function fetchSPACosmeticsCatalog(
  forceRefresh = false
): Promise<SPACosmeticItem[]> {
  const apiBase = getApiBaseUrl();
  const now = Date.now();
  if (
    !forceRefresh &&
    spaCosmeticsCatalogCache &&
    spaCosmeticsCatalogCache.apiBase === apiBase &&
    now - spaCosmeticsCatalogCache.fetchedAt < SPA_CACHE_TTL_MS
  ) {
    return spaCosmeticsCatalogCache.data;
  }
  if (
    !forceRefresh &&
    spaCosmeticsCatalogInFlight &&
    spaCosmeticsCatalogInFlight.apiBase === apiBase
  ) {
    return spaCosmeticsCatalogInFlight.promise;
  }

  const reqVersion = spaCosmeticsCatalogVersion;
  const promise = (async () => {
    try {
      const res = await fetch(`${apiBase}/api/arena/sp/cosmetics/catalog`);
      if (!res.ok) return [];
      const data = (await res.json()) as { items?: SPACosmeticItem[] };
      const items = Array.isArray(data.items) ? data.items : [];
      hydrateCosmeticWireTable(items);
      if (reqVersion === spaCosmeticsCatalogVersion) {
        spaCosmeticsCatalogCache = { apiBase, fetchedAt: Date.now(), data: items };
      }
      return items;
    } catch {
      return [];
    }
  })().finally(() => {
    if (spaCosmeticsCatalogInFlight?.promise === promise) {
      spaCosmeticsCatalogInFlight = null;
    }
  });

  spaCosmeticsCatalogInFlight = { apiBase, promise };
  return promise;
}

export async function fetchMySPACosmetics(): Promise<SPAMyCosmeticsResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/arena/sp/cosmetics/me`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readError(res, 'Failed to load player cosmetics'));
  const data = (await res.json()) as SPAMyCosmeticsResponse;
  const items = Array.isArray(data.items) ? data.items : [];
  hydrateCosmeticWireTable(items);
  return {
    items,
    ownedWireIds: Array.isArray(data.ownedWireIds) ? data.ownedWireIds : [],
    loadoutsByUnit: data.loadoutsByUnit ?? {},
  };
}

export async function equipSPACosmeticLoadout(
  unitType: string,
  loadout: SPACosmeticLoadout
): Promise<{ success: boolean; loadout: SPACosmeticLoadout }> {
  const res = await fetch(`${getApiBaseUrl()}/api/arena/sp/cosmetics/equip`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      unitType: unitType || '__global__',
      skinWireId: loadout.skinWireId,
      liveryWireId: loadout.liveryWireId,
      trailWireId: loadout.trailWireId,
      shieldWireId: loadout.shieldWireId,
    }),
  });
  if (!res.ok) throw new Error(await readError(res, 'Failed to equip cosmetic loadout'));
  return await res.json();
}

export async function grantSPACosmetic(
  wireId: number
): Promise<{ success: boolean; wireId: number }> {
  const res = await fetch(`${getApiBaseUrl()}/api/arena/sp/cosmetics/grant`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ wireId }),
  });
  if (!res.ok) throw new Error(await readError(res, 'Failed to unlock cosmetic'));
  return await res.json();
}

// ============================================================================
// Pilot-Bound Signature Cosmetic Kits API (Migration 044)
// ============================================================================

export type { SPACosmeticKit };

export interface SPACosmeticKitsResponse {
  version: number;
  kits: SPACosmeticKit[];
}

let spaCosmeticKitsCache: { apiBase: string; fetchedAt: number; data: SPACosmeticKitsResponse } | null =
  null;
let spaCosmeticKitsInFlight: { apiBase: string; promise: Promise<SPACosmeticKitsResponse> } | null =
  null;

export function invalidateSPACosmeticKitsCache(): void {
  spaCosmeticKitsCache = null;
}

export async function fetchSPACosmeticKits(
  forceRefresh = false
): Promise<SPACosmeticKitsResponse> {
  const apiBase = getApiBaseUrl();
  if (
    !forceRefresh &&
    spaCosmeticKitsCache &&
    spaCosmeticKitsCache.apiBase === apiBase &&
    Date.now() - spaCosmeticKitsCache.fetchedAt < 30_000
  ) {
    return spaCosmeticKitsCache.data;
  }
  if (!forceRefresh && spaCosmeticKitsInFlight && spaCosmeticKitsInFlight.apiBase === apiBase) {
    return spaCosmeticKitsInFlight.promise;
  }

  const promise = (async () => {
    try {
      const res = await fetch(`${apiBase}/api/arena/sp/cosmetics/kits`);
      if (!res.ok) return { version: 0, kits: [] };
      const data = (await res.json()) as Partial<SPACosmeticKitsResponse>;
      const kits = Array.isArray(data.kits) ? data.kits : [];
      const version = typeof data.version === 'number' ? data.version : 1;
      hydrateCosmeticKitTable(kits, version);
      const out: SPACosmeticKitsResponse = { version, kits };
      spaCosmeticKitsCache = { apiBase, fetchedAt: Date.now(), data: out };
      return out;
    } catch {
      return { version: 0, kits: [] };
    }
  })().finally(() => {
    if (spaCosmeticKitsInFlight?.promise === promise) {
      spaCosmeticKitsInFlight = null;
    }
  });

  spaCosmeticKitsInFlight = { apiBase, promise };
  return promise;
}

export async function createAdminSPACosmeticKit(
  kit: Partial<SPACosmeticKit>
): Promise<{ kit: SPACosmeticKit; version: number; kits: SPACosmeticKit[] }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/cosmetics/kits`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(kit),
  });
  if (!res.ok) throw new Error(await readError(res, 'Failed to create cosmetic kit'));
  const data = (await res.json()) as {
    kit: SPACosmeticKit;
    version: number;
    kits: SPACosmeticKit[];
  };
  hydrateCosmeticKitTable(data.kits ?? [], data.version ?? 0);
  invalidateSPACosmeticKitsCache();
  return data;
}

export async function updateAdminSPACosmeticKit(
  id: number,
  kit: Partial<SPACosmeticKit>
): Promise<{ kit: SPACosmeticKit; version: number; kits: SPACosmeticKit[] }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/cosmetics/kits/${id}`, {
    method: 'PATCH',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(kit),
  });
  if (!res.ok) throw new Error(await readError(res, 'Failed to update cosmetic kit'));
  const data = (await res.json()) as {
    kit: SPACosmeticKit;
    version: number;
    kits: SPACosmeticKit[];
  };
  hydrateCosmeticKitTable(data.kits ?? [], data.version ?? 0);
  invalidateSPACosmeticKitsCache();
  return data;
}

export async function deleteAdminSPACosmeticKit(
  id: number,
  hardDelete = false
): Promise<{ success: boolean; id: number; version: number; kits: SPACosmeticKit[] }> {
  const qs = hardDelete ? '?hard=true' : '';
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/cosmetics/kits/${id}${qs}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readError(res, 'Failed to delete cosmetic kit'));
  const data = (await res.json()) as {
    success: boolean;
    id: number;
    version: number;
    kits: SPACosmeticKit[];
  };
  hydrateCosmeticKitTable(data.kits ?? [], data.version ?? 0);
  invalidateSPACosmeticKitsCache();
  return data;
}
