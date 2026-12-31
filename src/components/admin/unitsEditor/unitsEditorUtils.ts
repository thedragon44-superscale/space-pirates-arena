import {
  type SPAUnitConfig,
  type SPAUnitExtendedStats,
  defaultSPACompatibleDoctrines,
  defaultSPAUnitExtendedStats,
  getDefaultArenaUnitSizePx,
  resolveArenaUnitSizePx,
} from '../../../services/spaService';
import { formatUnitClassName } from '../../../utils/unitFormatting';

export interface UnitSelectOpt {
  value: string;
  label: string;
  dotColor?: string;
  badge?: string;
  meta?: string;
}

export type RosterFilter = 'all' | 'combat' | 'harvesters' | 'disabled';
export type UnitSubTab = 'identity' | 'vitals' | 'weapons' | 'flight' | 'sensors' | 'logistics';

export interface UnitDerivedMetrics {
  ehp: number;
  armorPct: number;
  burstDps: number;
  sustainedDps: number;
  shieldPenPct: number;
  ehpPerDollar: number;
  dpsPer100: number;
  optimalRange: number;
  weaponRange: number;
  visionRange: number;
  sensorRange: number;
  outRangesSensors: boolean;
  mobilityScore: number;
  sensorScore: number;
}

export interface FleetBenchmarks {
  maxDps: number;
  maxEhp: number;
  maxMob: number;
  maxSns: number;
}

export const NO_COMPARE_VALUE = '__none__';

export const PROJ_TYPE_OPTIONS: readonly UnitSelectOpt[] = [
  { value: 'laser', label: 'Laser', dotColor: '#38bdf8' },
  { value: 'rotary', label: 'Rotary', dotColor: '#fbbf24' },
  { value: 'ion', label: 'Ion', dotColor: '#22d3ee' },
  { value: 'railgun', label: 'Railgun', dotColor: '#a78bfa' },
  { value: 'torpedo', label: 'Torpedo', dotColor: '#fb923c' },
  { value: 'cryo', label: 'Cryo AoE', dotColor: '#67e8f9' },
  { value: 'plasma', label: 'Plasma', dotColor: '#f97316' },
  { value: 'flak', label: 'Flak', dotColor: '#facc15' },
  { value: 'vortex_mine', label: 'Vortex Mine', dotColor: '#c084fc' },
  { value: 'phase_dart', label: 'Phase Dart', dotColor: '#e879f9' },
  { value: 'nanite_pod', label: 'Nanite Pod', dotColor: '#34d399' },
  { value: 'none', label: 'None', dotColor: '#64748b' },
];

export const WEAPON_DELIVERY_OPTIONS: readonly UnitSelectOpt[] = [
  { value: 'single', label: 'Single Shot', dotColor: '#38bdf8' },
  { value: 'burst_salvo', label: 'Burst Salvo', dotColor: '#fbbf24' },
  { value: 'spread_fan', label: 'Spread Fan', dotColor: '#fb923c' },
  { value: 'raycast_beam', label: 'Raycast Beam', dotColor: '#f43f5e' },
  { value: 'deployable_field', label: 'Deployable Field', dotColor: '#c084fc' },
  { value: 'hitscan_lance', label: 'Hitscan Lance', dotColor: '#a78bfa' },
];

export const WEAPON_PAYLOAD_OPTIONS: readonly UnitSelectOpt[] = [
  { value: '', label: 'None (Standard)', dotColor: '#64748b' },
  { value: 'kinetic_shred', label: 'Kinetic Shred', dotColor: '#fbbf24' },
  { value: 'thermal_burn', label: 'Thermal Burn', dotColor: '#f97316' },
  { value: 'emp_drain', label: 'EMP Drain', dotColor: '#22d3ee' },
  { value: 'overpen_pierce', label: 'Overpen Pierce', dotColor: '#a78bfa' },
  { value: 'concussion_splash', label: 'Concussion Splash', dotColor: '#fb7185' },
  { value: 'cryo_field', label: 'Cryo Field', dotColor: '#67e8f9' },
  { value: 'corrosive_pool', label: 'Corrosive Pool', dotColor: '#fb923c' },
  { value: 'ramp_thermal_beam', label: 'Ramp Thermal Beam', dotColor: '#f43f5e' },
  { value: 'graviton_well', label: 'Graviton Well', dotColor: '#c084fc' },
  { value: 'sensor_decloak', label: 'Sensor Decloak', dotColor: '#e879f9' },
  { value: 'shrapnel_burst', label: 'Shrapnel Burst', dotColor: '#facc15' },
  { value: 'nanite_cloud', label: 'Nanite Cloud', dotColor: '#34d399' },
];

export const WEAPON_TARGET_TEAM_OPTIONS: readonly UnitSelectOpt[] = [
  { value: 'hostile', label: 'Hostile (Enemies)', dotColor: '#fb7185' },
  { value: 'allied', label: 'Allied (Friendlies)', dotColor: '#34d399' },
  { value: 'both', label: 'Both (Heal Ally / Dmg Enemy)', dotColor: '#38bdf8' },
];

export const WEAPON_HEAL_MODE_OPTIONS: readonly UnitSelectOpt[] = [
  { value: 'none', label: 'None', dotColor: '#64748b' },
  { value: 'projectile', label: 'Projectile Blast', dotColor: '#34d399' },
  { value: 'beam', label: 'Healing Beam', dotColor: '#22d3ee' },
  { value: 'field', label: 'Deployable Field', dotColor: '#a78bfa' },
  { value: 'aura', label: 'Passive Proximity Aura', dotColor: '#fbbf24' },
];

export interface PayloadParamSchema {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  unit?: string;
  default: number;
  isPercent?: boolean;
  integer?: boolean;
}

export const PAYLOAD_UI_SCHEMAS: Readonly<Record<string, readonly PayloadParamSchema[]>> = {
  kinetic_shred: [
    { key: 'armorShredPct', label: 'Armor Shred', min: 0.05, max: 0.5, step: 0.05, unit: '%', default: 0.25, isPercent: true },
    { key: 'armorShredSec', label: 'Shred Duration', min: 0.5, max: 12, step: 0.5, unit: 's', default: 3.0 },
  ],
  thermal_burn: [
    { key: 'dotDps', label: 'Burn Hull DPS', min: 2, max: 150, step: 2, unit: '/s', default: 18 },
    { key: 'dotDurationSec', label: 'Burn Duration', min: 0.5, max: 12, step: 0.5, unit: 's', default: 3.0 },
  ],
  emp_drain: [
    { key: 'shieldDrainMult', label: 'Shield Drain Mult', min: 1.0, max: 4.0, step: 0.1, unit: 'x', default: 1.75 },
  ],
  overpen_pierce: [
    { key: 'pierceCount', label: 'Max Pierced Hulls', min: 1, max: 4, step: 1, default: 2, integer: true },
    { key: 'pierceDamageDecay', label: 'Pierce Damage Decay', min: 0, max: 0.75, step: 0.05, unit: '%', default: 0.25, isPercent: true },
    { key: 'armorHardnessBypass', label: 'Hardness Bypass', min: 0, max: 1.0, step: 0.05, unit: '%', default: 0.75, isPercent: true },
  ],
  concussion_splash: [
    { key: 'splashRadius', label: 'Blast Radius', min: 30, max: 320, step: 10, unit: 'px', default: 110, integer: true },
    { key: 'splashFalloff', label: 'Edge Falloff', min: 0, max: 0.85, step: 0.05, unit: '%', default: 0.5, isPercent: true },
    { key: 'proxTriggerRadius', label: 'Proximity Fuse', min: 0, max: 120, step: 5, unit: 'px', default: 35, integer: true },
  ],
  cryo_field: [
    { key: 'fieldRadius', label: 'Cryo Field Radius', min: 20, max: 400, step: 5, unit: 'px', default: 95, integer: true },
    { key: 'fieldDurationSec', label: 'Cryo Duration', min: 0.5, max: 20, step: 0.5, unit: 's', default: 5.5 },
    { key: 'fieldStrength', label: 'Cryo Slow Factor', min: 0.1, max: 0.85, step: 0.05, unit: '%', default: 0.45, isPercent: true },
  ],
  corrosive_pool: [
    { key: 'fieldRadius', label: 'Pool Radius', min: 25, max: 300, step: 5, unit: 'px', default: 85, integer: true },
    { key: 'fieldDurationSec', label: 'Pool Duration', min: 1, max: 15, step: 0.5, unit: 's', default: 5.0 },
    { key: 'dotDps', label: 'Ablative / Hull DPS', min: 4, max: 160, step: 2, unit: '/s', default: 28 },
  ],
  ramp_thermal_beam: [
    { key: 'beamRampMaxMult', label: 'Max Thermal Ramp', min: 1.0, max: 4.0, step: 0.1, unit: 'x', default: 2.2 },
    { key: 'dotDps', label: 'Residual Burn DPS', min: 0, max: 120, step: 2, unit: '/s', default: 14 },
    { key: 'dotDurationSec', label: 'Burn Duration', min: 0, max: 8, step: 0.5, unit: 's', default: 2.0 },
  ],
  graviton_well: [
    { key: 'fieldRadius', label: 'Vortex Radius', min: 40, max: 360, step: 10, unit: 'px', default: 140, integer: true },
    { key: 'fieldDurationSec', label: 'Vortex Duration', min: 1, max: 15, step: 0.5, unit: 's', default: 5.0 },
    { key: 'fieldStrength', label: 'Pull Strength', min: 0.1, max: 2.5, step: 0.1, default: 0.6 },
    { key: 'dotDps', label: 'Core Crush DPS', min: 0, max: 100, step: 2, unit: '/s', default: 12 },
  ],
  sensor_decloak: [
    { key: 'decloakSec', label: 'Decloak Duration', min: 1, max: 15, step: 0.5, unit: 's', default: 5.0 },
  ],
  shrapnel_burst: [
    { key: 'splashRadius', label: 'Airburst Radius', min: 25, max: 240, step: 5, unit: 'px', default: 80, integer: true },
    { key: 'splashFalloff', label: 'Edge Falloff', min: 0, max: 0.85, step: 0.05, unit: '%', default: 0.45, isPercent: true },
  ],
  nanite_cloud: [
    { key: 'fieldRadius', label: 'Repair Cloud Radius', min: 30, max: 320, step: 10, unit: 'px', default: 110, integer: true },
    { key: 'fieldDurationSec', label: 'Cloud Duration', min: 1, max: 15, step: 0.5, unit: 's', default: 6.0 },
    { key: 'fieldStrength', label: 'Allied Heal / Sec', min: 5, max: 200, step: 5, unit: '/s', default: 45 },
  ],
};

// Unified Ctrl+K & dirty-tab mapping covering all active SPAUnitConfig and SPAUnitExtendedStats fields
export const UNIT_FIELD_TO_TAB: Record<string, UnitSubTab> = {
  // Tab 1: Identity & AI
  'units.displayName': 'identity',
  'units.roleTag': 'identity',
  'units.resourceCost': 'identity',
  'units.weightClass': 'identity',
  'units.unitSizePx': 'identity',
  'units.defaultBaseLoopSlug': 'identity',
  'units.compatibleDoctrines': 'identity',
  'units.isHarvester': 'identity',
  'units.isCommandShip': 'identity',
  'units.unifiedVitals': 'identity',

  // Tab 2: Vitals & Armor
  'units.shieldBase': 'vitals',
  'units.hullBase': 'vitals',
  'units.shieldRegenRate': 'vitals',
  'units.shieldRegenDelaySec': 'vitals',
  'units.healRatePerSec': 'vitals',
  'units.maxHealSupply': 'vitals',
  'units.ext.armorMitigation': 'vitals',
  'units.ext.armorHardnessRating': 'vitals',
  'units.ext.ablativePlatingDurability': 'vitals',
  'units.ext.directionalShieldArc': 'vitals',
  'units.ext.quadrantShieldingEnabled': 'vitals',
  'units.ext.quadrantShieldPoolsEnabled': 'vitals',
  'units.ext.quadrantHullPoolsEnabled': 'vitals',

  // Tab 3: Weapons & Thermal
  'units.canFire': 'weapons',
  'units.projType': 'weapons',
  'units.damagePerShot': 'weapons',
  'units.maxCooldown': 'weapons',
  'units.projectileSpeed': 'weapons',
  'units.projectileRange': 'weapons',
  'units.optimalRange': 'weapons',
  'units.maxAmmo': 'weapons',
  'units.cryoRadius': 'weapons',
  'units.cryoDurationSeconds': 'weapons',
  'units.cryoSlowFactor': 'weapons',
  'units.ext.weaponDeliveryType': 'weapons',
  'units.ext.weaponPayloadType': 'weapons',
  'units.ext.payloadConfig': 'weapons',
  'units.ext.payload.targetTeam': 'weapons',
  'units.ext.payload.healMode': 'weapons',
  'units.ext.payload.healPerHit': 'weapons',
  'units.ext.payload.supplyCostPerShot': 'weapons',
  'units.ext.payload.passThroughEnemies': 'weapons',
  'units.ext.payload.canHealFlagships': 'weapons',
  'units.ext.payload.canHealBases': 'weapons',
  'units.ext.burstSalvoCooldown': 'weapons',
  'units.ext.beamRaycastDuration': 'weapons',
  'units.ext.shieldPenetrationFactor': 'weapons',
  'units.ext.weaponDispersionBloom': 'weapons',
  'units.ext.projectileTrackingCapability': 'weapons',
  'units.ext.sustainedFireLimitSeconds': 'weapons',
  'units.ext.barrelCoolingDurationSeconds': 'weapons',

  // Tab 4: Flight & Handling
  'units.speed': 'flight',
  'units.turnRate': 'flight',
  'units.ext.strafingSpeed': 'flight',
  'units.ext.angularVelocity': 'flight',
  'units.ext.accelerationCurve': 'flight',
  'units.ext.lateralThrustPower': 'flight',
  'units.ext.reverseThrustPower': 'flight',
  'units.ext.brakingThrustPower': 'flight',
  'units.ext.driftCoefficient': 'flight',
  'units.ext.inertialDamping': 'flight',

  // Tab 5: Sensors & Stealth
  'units.ext.visionRange': 'sensors',
  'units.ext.sensorRange': 'sensors',
  'units.ext.aggroRange': 'sensors',
  'units.ext.squadCohesionLeashRange': 'sensors',
  'units.ext.aggroThreatWeight': 'sensors',
  'units.ext.retreatMoraleThreshold': 'sensors',
  'units.ext.radarCrossSection': 'sensors',
  'units.ext.sensorResolutionTier': 'sensors',
  'units.ext.jammingSusceptibility': 'sensors',
  'units.ext.targetLockTime': 'sensors',
  'units.ext.shieldGatedStealthThreshold': 'sensors',
  'units.ext.stealthRecoveryDelaySeconds': 'sensors',
  'units.ext.radarImmunityActive': 'sensors',
  'units.ext.decloakOnActionFlag': 'sensors',

  // Tab 6: Logistics & Bays
  'units.cargoCapacity': 'logistics',
  'units.harvestRatePerSec': 'logistics',
  'units.rallyAuraRadius': 'logistics',
  'units.ext.resourceHarvestingType': 'logistics',
  'units.ext.gravitonVortexDuration': 'logistics',
  'units.ext.warpCanisterCapacity': 'logistics',
  'units.ext.requiresReconTelemetry': 'logistics',
  'units.ext.requiresAnchorDrone': 'logistics',
  'units.ext.requiresReconAnchor': 'logistics',
  'units.ext.isStationaryAfterDeployment': 'logistics',
  'units.ext.isStationaryLandmarkBound': 'logistics',
  'units.ext.salvageableUponDestruction': 'logistics',
  'units.ext.portDockingBayStatus': 'logistics',
  'units.ext.starboardDeploymentBayStatus': 'logistics',
  'units.ext.emergencyWarpEvacuationTarget': 'logistics',
  'units.ext.repairResourceRequirementMask': 'logistics',
  'units.ext.wreckageProfile': 'logistics',
};

export const HARVESTER_ONLY_FIELDS = new Set(['units.cargoCapacity', 'units.harvestRatePerSec']);
export const CRYO_ONLY_FIELDS = new Set([
  'units.cryoRadius',
  'units.cryoDurationSeconds',
  'units.cryoSlowFactor',
]);
export const WEAPON_ONLY_FIELDS = new Set([
  'units.projType',
  'units.damagePerShot',
  'units.maxCooldown',
  'units.projectileSpeed',
  'units.projectileRange',
  'units.optimalRange',
  'units.ext.weaponDeliveryType',
  'units.ext.weaponPayloadType',
  'units.ext.payloadConfig',
  'units.ext.payload.targetTeam',
  'units.ext.payload.healMode',
  'units.ext.payload.healPerHit',
  'units.ext.payload.supplyCostPerShot',
  'units.ext.payload.passThroughEnemies',
  'units.ext.payload.canHealFlagships',
  'units.ext.payload.canHealBases',
  'units.ext.burstSalvoCooldown',
  'units.ext.beamRaycastDuration',
  'units.ext.shieldPenetrationFactor',
  'units.ext.weaponDispersionBloom',
  'units.ext.projectileTrackingCapability',
  'units.ext.sustainedFireLimitSeconds',
  'units.ext.barrelCoolingDurationSeconds',
]);
export const NON_BASE_ONLY_FIELDS = new Set([
  'units.resourceCost',
  'units.isEnabled',
]);

export const CORE_COMPARED_KEYS: readonly (keyof Omit<
  SPAUnitConfig,
  'unitClass' | 'isBase' | 'extendedStats'
>)[] = [
  'displayName',
  'roleTag',
  'weightClass',
  'unitSizePx',
  'resourceCost',
  'unifiedVitals',
  'isHarvester',
  'isCommandShip',
  'cargoCapacity',
  'harvestRatePerSec',
  'defaultBaseLoopSlug',
  'projType',
  'canFire',
  'shieldBase',
  'hullBase',
  'shieldRegenRate',
  'shieldRegenDelaySec',
  'healRatePerSec',
  'maxHealSupply',
  'speed',
  'turnRate',
  'damagePerShot',
  'maxCooldown',
  'projectileSpeed',
  'projectileRange',
  'optimalRange',
  'maxAmmo',
  'cryoRadius',
  'cryoDurationSeconds',
  'cryoSlowFactor',
  'rallyAuraRadius',
  'isEnabled',
  'compatibleDoctrines',
];

export const EXT_COMPARED_KEYS = Object.keys(
  defaultSPAUnitExtendedStats()
) as (keyof SPAUnitExtendedStats)[];

export const STATIONARY_BASE_HIDDEN_VITALS_FIELDS = new Set<string>([
  'units.shieldBase',
  'units.hullBase',
  'units.shieldRegenRate',
  'units.shieldRegenDelaySec',
  'units.healRatePerSec',
  'units.maxHealSupply',
  'units.ext.armorMitigation',
  'units.ext.armorHardnessRating',
  'units.ext.ablativePlatingDurability',
  'units.ext.directionalShieldArc',
  'units.ext.quadrantShieldingEnabled',
  'units.ext.quadrantShieldPoolsEnabled',
  'units.ext.quadrantHullPoolsEnabled',
]);

export function mergeExtStats(ext?: Partial<SPAUnitExtendedStats>): SPAUnitExtendedStats {
  return {
    ...defaultSPAUnitExtendedStats(),
    ...(ext || {}),
  };
}

export function resolveNormalizedPayloadType(
  draft: Pick<SPAUnitConfig, 'projType'>,
  ext: Pick<SPAUnitExtendedStats, 'weaponPayloadType'>
): string {
  const raw = (ext.weaponPayloadType || '').trim().toLowerCase();
  if (raw && raw !== 'kinetic_laser') return raw;
  if (draft.projType === 'cryo') return 'cryo_field';
  return '';
}

export function readPayloadNum(
  cfg: Record<string, unknown> | undefined,
  key: string,
  fallback: number
): number {
  const raw = cfg?.[key];
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  return fallback;
}

export function readPayloadString(
  cfg: Record<string, unknown> | undefined,
  key: string,
  fallback: string
): string {
  const raw = cfg?.[key];
  if (typeof raw === 'string' && raw.trim()) return raw.trim().toLowerCase();
  return fallback;
}

export function readPayloadBool(
  cfg: Record<string, unknown> | undefined,
  key: string,
  fallback: boolean
): boolean {
  const raw = cfg?.[key];
  if (typeof raw === 'boolean') return raw;
  return fallback;
}

export interface UnitWeaponTelemetry {
  burstDmg: number;
  burstDps: number;
  sustainedDps: number;
  shieldDps: number;
  effectiveRange: number;
}

export function computeUnitWeaponTelemetry(
  u: SPAUnitConfig,
  extInput?: SPAUnitExtendedStats
): UnitWeaponTelemetry {
  if (!u.canFire || u.damagePerShot <= 0) {
    return { burstDmg: 0, burstDps: 0, sustainedDps: 0, shieldDps: 0, effectiveRange: 0 };
  }
  const ext = extInput ?? mergeExtStats(u.extendedStats);
  const deliveryType = ext.weaponDeliveryType || 'single';
  const payloadType = resolveNormalizedPayloadType(u, ext);
  const cfg = (ext.payloadConfig ?? {}) as Record<string, unknown>;
  const cdSec = Math.max(1, u.maxCooldown) / 60;
  const salvoCount =
    deliveryType === 'burst_salvo' || deliveryType === 'spread_fan'
      ? Math.max(2, Math.round(readPayloadNum(cfg, 'salvoCount', 3)))
      : 1;

  let burstDmg = u.damagePerShot * salvoCount;
  let rawDps = 0;

  if (deliveryType === 'raycast_beam') {
    const beamDur =
      ext.beamRaycastDuration && ext.beamRaycastDuration > 0
        ? Math.max(0.2, ext.beamRaycastDuration)
        : 2.0;
    const rampMax = Math.max(1.0, readPayloadNum(cfg, 'beamRampMaxMult', 1.0));
    const avgMult = (1.0 + rampMax) * 0.5;
    const ticksPerCycle = Math.max(1, Math.floor((beamDur * 60) / 6));
    burstDmg = u.damagePerShot * rampMax;
    rawDps = (ticksPerCycle * u.damagePerShot * avgMult) / (beamDur + cdSec);
  } else if (deliveryType === 'burst_salvo') {
    const gapSec =
      ext.burstSalvoCooldown && ext.burstSalvoCooldown > 0
        ? Math.max(1 / 60, ext.burstSalvoCooldown)
        : 4 / 60;
    const cycleSec = cdSec + Math.max(0, salvoCount - 1) * gapSec;
    rawDps = burstDmg / Math.max(0.05, cycleSec);
  } else {
    rawDps = burstDmg / Math.max(1 / 60, cdSec);
  }

  const fireLim = Math.max(0, ext.sustainedFireLimitSeconds || 0);
  const coolDur = Math.max(0, ext.barrelCoolingDurationSeconds || 0);
  const dutyCycle = fireLim > 0 && coolDur > 0 ? fireLim / (fireLim + coolDur) : 1.0;

  const dotDps = readPayloadNum(cfg, 'dotDps', 0);
  const burstDps = rawDps + (dotDps > 0 ? dotDps : 0);
  const sustainedDps = rawDps * dutyCycle + (dotDps > 0 ? dotDps : 0);

  const shieldPen = Math.max(0, Math.min(1, ext.shieldPenetrationFactor || 0));
  const drainMult =
    payloadType === 'emp_drain'
      ? Math.max(1.0, readPayloadNum(cfg, 'shieldDrainMult', 1.75))
      : 1.0;
  const shieldDps = rawDps * dutyCycle * (1 - shieldPen) * drainMult;

  const effectiveRange = Math.max(u.optimalRange || 0, u.projectileRange || 0);
  return { burstDmg, burstDps, sustainedDps, shieldDps, effectiveRange };
}

export function valuesDiffer(a: unknown, b: unknown): boolean {
  if (a === b) return false;
  if (typeof a === 'number' && typeof b === 'number') {
    return Math.abs(a - b) > 1e-6;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return true;
    for (let i = 0; i < a.length; i++) {
      if (valuesDiffer(a[i], b[i])) return true;
    }
    return false;
  }
  if (
    (typeof a === 'object' && a !== null) ||
    (typeof b === 'object' && b !== null)
  ) {
    const objA = (a && typeof a === 'object' ? a : {}) as Record<string, unknown>;
    const objB = (b && typeof b === 'object' ? b : {}) as Record<string, unknown>;
    const keysA = Object.keys(objA).filter((k) => objA[k] !== undefined);
    const keysB = Object.keys(objB).filter((k) => objB[k] !== undefined);
    if (keysA.length !== keysB.length) return true;
    for (const k of keysA) {
      if (!(k in objB) || valuesDiffer(objA[k], objB[k])) return true;
    }
    return false;
  }
  return a !== b;
}

export function getDirtyFieldIds(draft: SPAUnitConfig, saved: SPAUnitConfig): Set<string> {
  const dirty = new Set<string>();
  for (const key of CORE_COMPARED_KEYS) {
    if (key === 'unitSizePx') {
      const dPx = resolveArenaUnitSizePx(
        draft.unitClass,
        draft.unitSizePx,
        draft.isBase,
        draft.weightClass
      );
      const sPx = resolveArenaUnitSizePx(
        saved.unitClass,
        saved.unitSizePx,
        saved.isBase,
        saved.weightClass
      );
      if (dPx !== sPx) dirty.add('units.unitSizePx');
      continue;
    }
    if (key === 'defaultBaseLoopSlug') {
      if ((draft.defaultBaseLoopSlug || '') !== (saved.defaultBaseLoopSlug || '')) {
        dirty.add('units.defaultBaseLoopSlug');
      }
      continue;
    }
    if (valuesDiffer(draft[key], saved[key])) {
      dirty.add(`units.${key}`);
    }
  }
  const dExt = mergeExtStats(draft.extendedStats);
  const sExt = mergeExtStats(saved.extendedStats);
  for (const key of EXT_COMPARED_KEYS) {
    if (valuesDiffer(dExt[key], sExt[key])) {
      dirty.add(`units.ext.${key}`);
    }
  }
  return dirty;
}

export function isStationaryBase(u: Pick<SPAUnitConfig, 'isBase' | 'unitClass'>): boolean {
  return u.isBase && u.unitClass !== 'flagship';
}

export function unitExposesField(u: SPAUnitConfig, fieldId: string): boolean {
  if (isStationaryBase(u) && STATIONARY_BASE_HIDDEN_VITALS_FIELDS.has(fieldId)) return false;
  if (fieldId === 'units.speed') return !isStationaryBase(u);
  if (HARVESTER_ONLY_FIELDS.has(fieldId)) return u.isHarvester;
  if (CRYO_ONLY_FIELDS.has(fieldId)) return u.canFire && u.projType === 'cryo';
  if (WEAPON_ONLY_FIELDS.has(fieldId)) return u.canFire;
  if (NON_BASE_ONLY_FIELDS.has(fieldId)) return !u.isBase;
  return true;
}

export function computeUnitMetrics(u: SPAUnitConfig): UnitDerivedMetrics {
  const ext = mergeExtStats(u.extendedStats);
  const armorMit = Math.min(0.95, Math.max(0, ext.armorMitigation || 0));
  const shield = Math.max(0, u.shieldBase || 0);
  const hull = Math.max(0, u.hullBase || 0);
  const ablative = Math.max(0, ext.ablativePlatingDurability || 0);
  const ehp = Math.round(shield + hull / (1 - armorMit) + ablative);

  const weaponTel = computeUnitWeaponTelemetry(u, ext);
  const burstDps = weaponTel.burstDps;
  const sustainedDps = weaponTel.sustainedDps;

  const cost = Math.max(0, u.resourceCost || 0);
  const ehpPerDollar = !u.isBase && cost > 0 ? ehp / cost : 0;
  const dpsPer100 = !u.isBase && cost > 0 ? (burstDps / cost) * 100 : 0;

  const optimalRange = u.canFire ? Math.max(0, u.optimalRange || 0) : 0;
  const weaponRange = u.canFire ? Math.max(0, u.projectileRange || 0) : 0;
  const visionRange = Math.max(0, ext.visionRange || 0);
  const sensorRange = Math.max(0, ext.sensorRange || 0);
  const outRangesSensors = u.canFire && weaponRange > 0 && weaponRange > sensorRange;

  const mobilityScore = isStationaryBase(u)
    ? 0
    : Math.max(0, u.speed || 0) * 20 +
      Math.max(0, u.turnRate || 0) * 45 +
      Math.max(0, ext.strafingSpeed || 0) * 8;
  const sensorScore = Math.max(visionRange, sensorRange) + (ext.sensorResolutionTier || 0) * 80;

  return {
    ehp,
    armorPct: Math.round(armorMit * 100),
    burstDps,
    sustainedDps,
    shieldPenPct: Math.round(Math.min(1, Math.max(0, ext.shieldPenetrationFactor || 0)) * 100),
    ehpPerDollar,
    dpsPer100,
    optimalRange,
    weaponRange,
    visionRange,
    sensorRange,
    outRangesSensors,
    mobilityScore,
    sensorScore,
  };
}

export function formatNumberCompact(val: number, maxDecimals = 2): string {
  if (!Number.isFinite(val)) return '0';
  if (Math.abs(val - Math.round(val)) < 1e-4) return String(Math.round(val));
  return Number(val.toFixed(maxDecimals)).toString();
}

const DEFAULT_HULL_WEIGHT_CLASS: Record<string, number> = {
  viper_interceptor: 1,
  recon_probe: 1,
  phantom_transport: 1,
  ion_interceptor: 1,
  mining_barge: 2,
  supply_tender: 2,
  plasma_skimmer: 2,
  grav_extractor: 2,
  assault_gunship: 3,
  command_escort: 3,
  aegis_repair: 3,
  vortex_minelayer: 3,
  lancer_corvette: 4,
  cryo_flak: 4,
  specter_jammer: 4,
  gun_emplacement: 4,
  aegis_wall: 5,
  torpedo_bomber: 5,
  warp_frigate: 5,
  battalion_command_ship: 5,
  flagship: 5,
};

export function getDefaultHullWeightClass(unitClass: string): number {
  return DEFAULT_HULL_WEIGHT_CLASS[unitClass] ?? 2;
}

export function buildNewUnitFromHullClass(unitClass: string): SPAUnitConfig {
  const weight = getDefaultHullWeightClass(unitClass);
  const isHarvester =
    unitClass === 'mining_barge' ||
    unitClass === 'plasma_skimmer' ||
    unitClass === 'grav_extractor';
  const isRepair = unitClass === 'aegis_repair';
  const isCryo = unitClass === 'cryo_flak';
  const isStationary = unitClass === 'gun_emplacement';
  const isCommand = unitClass === 'battalion_command_ship' || unitClass === 'flagship';

  const turnRate = Number(Math.max(0.05, 0.14 - (weight - 1) * 0.02).toFixed(3));
  const speed = isStationary ? 0 : Number(Math.max(1.7, 3.6 - (weight - 1) * 0.42).toFixed(2));
  const projRange = isHarvester ? 0 : 380 + weight * 40;
  const optRange = isHarvester ? 0 : Math.round(projRange * 0.7);

  const ext = defaultSPAUnitExtendedStats();
  if (isStationary) {
    ext.isStationaryAfterDeployment = true;
  }

  return {
    unitClass,
    displayName: formatUnitClassName(unitClass),
    roleTag: isHarvester ? 'Harvester' : isRepair ? 'Field Support' : 'Combat',
    weightClass: weight,
    unitSizePx: getDefaultArenaUnitSizePx(unitClass, false, weight),
    resourceCost: weight * 20,
    isBase: false,
    unifiedVitals: false,
    isHarvester,
    isCommandShip: isCommand,
    cargoCapacity: isHarvester ? 240 : 0,
    harvestRatePerSec: isHarvester ? 30 : 0,
    aiBehavior: isHarvester
      ? 'harvester_gather_return'
      : isRepair
      ? 'aegis_repair'
      : isCryo
      ? 'cryo_support'
      : 'skirmish_seek',
    projType: isHarvester ? 'none' : isCryo ? 'cryo' : 'laser',
    canFire: !isHarvester,
    shieldBase: Math.round(weight * 100),
    hullBase: Math.round(weight * 100),
    shieldRegenRate: 0,
    shieldRegenDelaySec: 6,
    healRatePerSec: isRepair ? 90 : 0,
    maxHealSupply: isRepair ? -1 : 0,
    speed,
    turnRate,
    damagePerShot: isHarvester ? 0 : Math.round(16 + weight * 12),
    maxCooldown: isHarvester ? 60 : Math.round(10 + weight * 4),
    projectileSpeed: isHarvester ? 0 : 20,
    projectileRange: projRange,
    optimalRange: optRange,
    maxAmmo: -1,
    cryoRadius: isCryo ? 90 : 0,
    cryoDurationSeconds: isCryo ? 5.5 : 0,
    cryoSlowFactor: isCryo ? 0.45 : 0,
    rallyAuraRadius: isRepair || isCommand ? 210 : 0,
    isEnabled: true,
    compatibleDoctrines: defaultSPACompatibleDoctrines(false, isHarvester, isRepair ? 90 : 0),
    extendedStats: ext,
  };
}
