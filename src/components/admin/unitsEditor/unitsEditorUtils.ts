import {
  type SPUnitTemplateSummary,
  type SPAUnitConfig,
  type SPAUnitExtendedStats,
  SPA_WEAPON_PAYLOAD_TYPES,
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
  { value: 'none', label: 'None', dotColor: '#64748b' },
];

export const PAYLOAD_TYPE_OPTIONS: readonly UnitSelectOpt[] = SPA_WEAPON_PAYLOAD_TYPES.map(
  (opt) => ({
    value: opt,
    label: opt,
    dotColor: opt === 'none' ? '#64748b' : '#fbbf24',
  })
);

// Unified Ctrl+K & dirty-tab mapping covering all core SPAUnitConfig and all 64 SPAUnitExtendedStats fields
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
  'units.ext.asymmetricVulnerabilityEnabled': 'vitals',
  'units.ext.rearHullBoostScalingEnabled': 'vitals',
  'units.ext.subsystemVulnerabilityMask': 'vitals',

  // Tab 3: Weapons & Thermal
  'units.canFire': 'weapons',
  'units.projType': 'weapons',
  'units.ext.weaponPayloadType': 'weapons',
  'units.damagePerShot': 'weapons',
  'units.maxCooldown': 'weapons',
  'units.projectileSpeed': 'weapons',
  'units.projectileRange': 'weapons',
  'units.optimalRange': 'weapons',
  'units.maxAmmo': 'weapons',
  'units.cryoRadius': 'weapons',
  'units.cryoDurationSeconds': 'weapons',
  'units.cryoSlowFactor': 'weapons',
  'units.ext.shieldPenetrationFactor': 'weapons',
  'units.ext.maxRange': 'weapons',
  'units.ext.engagementRangeCap': 'weapons',
  'units.ext.initialOrdnanceCapacity': 'weapons',
  'units.ext.turretTraverseSpeed': 'weapons',
  'units.ext.weaponDispersionBloom': 'weapons',
  'units.ext.projectileTrackingCapability': 'weapons',
  'units.ext.frontQuadrantWeaponInterlock': 'weapons',
  'units.ext.sustainedFireLimitSeconds': 'weapons',
  'units.ext.barrelCoolingDurationSeconds': 'weapons',
  'units.ext.burstSalvoCooldown': 'weapons',
  'units.ext.beamRaycastDuration': 'weapons',
  'units.ext.maxThermalCapacity': 'weapons',
  'units.ext.thermalDissipationRate': 'weapons',
  'units.ext.powerGridAllocationWeight': 'weapons',
  'units.ext.payloadConfig': 'weapons',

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
  'units.ext.aftQuadrantPropulsionPenalty': 'flight',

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
  'units.ext.asymmetricVulnerabilityEnabled',
  'units.ext.rearHullBoostScalingEnabled',
  'units.ext.subsystemVulnerabilityMask',
]);

export function mergeExtStats(ext?: Partial<SPAUnitExtendedStats>): SPAUnitExtendedStats {
  return {
    ...defaultSPAUnitExtendedStats(),
    ...(ext || {}),
  };
}

export function valuesDiffer(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') {
    return Math.abs(a - b) > 1e-6;
  }
  if (typeof a === 'object' || typeof b === 'object') {
    return JSON.stringify(a || {}) !== JSON.stringify(b || {});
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

  const burstDps =
    u.canFire && u.maxCooldown > 0 && u.damagePerShot > 0
      ? (u.damagePerShot * 60) / u.maxCooldown
      : 0;
  const sustainLim = Math.max(0, ext.sustainedFireLimitSeconds || 0);
  const coolDur = Math.max(0, ext.barrelCoolingDurationSeconds || 0);
  const sustainedDps =
    sustainLim > 0 && coolDur > 0 ? burstDps * (sustainLim / (sustainLim + coolDur)) : burstDps;

  const cost = Math.max(0, u.resourceCost || 0);
  const ehpPerDollar = !u.isBase && cost > 0 ? ehp / cost : 0;
  const dpsPer100 = !u.isBase && cost > 0 ? (burstDps / cost) * 100 : 0;

  const optimalRange = u.canFire ? Math.max(0, u.optimalRange || 0) : 0;
  const weaponRange = u.canFire
    ? Math.max(Math.max(0, u.projectileRange || 0), Math.max(0, ext.maxRange || 0))
    : 0;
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

export function buildNewUnitFromTemplate(
  unitClass: string,
  tmpl?: SPUnitTemplateSummary
): SPAUnitConfig {
  const weight = Math.max(1, Math.min(5, Math.round(tmpl?.weightClass || 2)));
  const isHarvester =
    unitClass === 'mining_barge' ||
    unitClass === 'plasma_skimmer' ||
    unitClass === 'grav_extractor';
  const isRepair = unitClass === 'aegis_repair';
  const isCryo = unitClass === 'cryo_flak';

  const rawTurn = tmpl?.turnRate || 0.1;
  const turnRate = Number((rawTurn > 0.8 ? rawTurn / 60 : rawTurn).toFixed(3));
  const speed = Number(Math.min(4.5, Math.max(1.0, (tmpl?.speed || 1.5) * 1.6)).toFixed(2));
  const projRange = isHarvester
    ? 0
    : Math.min(900, Math.max(320, Math.round(tmpl?.projectileRange || 420)));
  const optRange = isHarvester
    ? 0
    : Math.min(
        Math.round(projRange * 0.88),
        Math.round(
          tmpl?.optimalRange && tmpl.optimalRange > 0 ? tmpl.optimalRange : projRange * 0.68
        )
      );

  return {
    unitClass,
    displayName: formatUnitClassName(unitClass),
    roleTag: isHarvester ? 'Harvester' : isRepair ? 'Field Support' : 'Combat',
    weightClass: weight,
    unitSizePx: getDefaultArenaUnitSizePx(unitClass, false, weight),
    resourceCost: weight * 50,
    isBase: false,
    unifiedVitals: false,
    isHarvester,
    isCommandShip: unitClass === 'battalion_command_ship' || unitClass === 'flagship',
    cargoCapacity: isHarvester ? 240 : 0,
    harvestRatePerSec: isHarvester ? 35 : 0,
    aiBehavior: isHarvester
      ? 'harvester_gather_return'
      : isRepair
      ? 'aegis_repair'
      : isCryo
      ? 'cryo_support'
      : 'skirmish_seek',
    projType: isHarvester ? 'none' : isCryo ? 'cryo' : 'laser',
    canFire: !isHarvester,
    shieldBase: Math.round(tmpl?.shieldBase || weight * 75),
    hullBase: Math.round(tmpl?.hullBase || weight * 80),
    shieldRegenRate: 0,
    shieldRegenDelaySec: 6,
    healRatePerSec: isRepair ? 90 : 0,
    maxHealSupply: isRepair ? -1 : 0,
    speed,
    turnRate,
    damagePerShot: isHarvester ? 0 : Math.max(12, Math.round((tmpl?.dps || 25) * 0.8)),
    maxCooldown: isHarvester ? 60 : Math.max(8, Math.round(tmpl?.maxCooldown || 14)),
    projectileSpeed: isHarvester
      ? 0
      : Math.min(32, Math.max(12, Math.round(tmpl?.projectileSpeed || 20))),
    projectileRange: projRange,
    optimalRange: optRange,
    maxAmmo: -1,
    cryoRadius: isCryo ? 90 : 0,
    cryoDurationSeconds: isCryo ? 5.5 : 0,
    cryoSlowFactor: isCryo ? 0.45 : 0,
    rallyAuraRadius: isRepair ? 210 : 0,
    isEnabled: true,
    compatibleDoctrines: defaultSPACompatibleDoctrines(false, isHarvester, isRepair ? 90 : 0),
    extendedStats: defaultSPAUnitExtendedStats(),
  };
}
