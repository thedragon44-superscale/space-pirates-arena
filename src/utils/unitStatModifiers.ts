// src/utils/unitStatModifiers.ts
import type {
  CatalogPerk,
  CatalogSkill,
  UnitStatModifier,
  UnitStatVarMeta,
} from '../services/pilotAdminService';
import { SPA_WEAPON_PAYLOAD_TYPES } from '../services/spaService';

// Mirrors backend/internal/models/unit_stat_modifiers.go so the UI remains usable
// even if a remote backend binary hasn't been rebuilt yet. Always prefer the server's
// catalog.unitModifierRegistry when present.
export const FALLBACK_UNIT_MODIFIER_REGISTRY: UnitStatVarMeta[] = [
  // Vitals & Armor (Core)
  { varKey: 'shieldBase', label: 'Max Shields', shortLabel: 'Shields', category: 'vitals', categoryLabel: 'Vitals & Armor', valueType: 'number', defaultOp: 'percent', unit: 'HP' },
  { varKey: 'hullBase', label: 'Max Hull', shortLabel: 'Hull', category: 'vitals', categoryLabel: 'Vitals & Armor', valueType: 'number', defaultOp: 'percent', unit: 'HP' },
  { varKey: 'shieldRegenRate', label: 'Shield Regen Rate', shortLabel: 'Shield Regen', category: 'vitals', categoryLabel: 'Vitals & Armor', valueType: 'number', defaultOp: 'flat', unit: 'HP/s' },
  { varKey: 'shieldRegenDelaySec', label: 'Shield Regen Delay', shortLabel: 'Regen Delay', category: 'vitals', categoryLabel: 'Vitals & Armor', valueType: 'number', defaultOp: 'percent', unit: 'sec', lowerIsBetter: true },
  { varKey: 'healRatePerSec', label: 'Repair Output / Sec', shortLabel: 'Repair Rate', category: 'vitals', categoryLabel: 'Vitals & Armor', valueType: 'number', defaultOp: 'percent', unit: 'HP/s' },
  { varKey: 'maxHealSupply', label: 'Max Repair Supply', shortLabel: 'Heal Supply', category: 'vitals', categoryLabel: 'Vitals & Armor', valueType: 'number', defaultOp: 'percent', unit: 'HP' },
  // Vitals & Armor (Extended)
  { varKey: 'ext.armorMitigation', label: 'Armor Mitigation', shortLabel: 'Armor Mit.', category: 'vitals', categoryLabel: 'Vitals & Armor', valueType: 'number', defaultOp: 'flat', unit: '0..0.95' },
  { varKey: 'ext.armorHardnessRating', label: 'Armor Hardness Rating', shortLabel: 'Armor Hardness', category: 'vitals', categoryLabel: 'Vitals & Armor', valueType: 'number', defaultOp: 'flat', unit: 'pts' },
  { varKey: 'ext.ablativePlatingDurability', label: 'Ablative Plating Durability', shortLabel: 'Ablative', category: 'vitals', categoryLabel: 'Vitals & Armor', valueType: 'number', defaultOp: 'flat', unit: 'HP' },
  { varKey: 'ext.directionalShieldArc', label: 'Directional Shield Arc', shortLabel: 'Shield Arc', category: 'vitals', categoryLabel: 'Vitals & Armor', valueType: 'number', defaultOp: 'flat', unit: 'deg' },
  { varKey: 'ext.quadrantShieldingEnabled', label: 'Quadrant Shielding', shortLabel: 'Quad Shield', category: 'vitals', categoryLabel: 'Vitals & Armor', valueType: 'boolean', defaultOp: 'bool' },
  { varKey: 'ext.quadrantShieldPoolsEnabled', label: 'Quadrant Shield Pools', shortLabel: 'Quad Shield Pools', category: 'vitals', categoryLabel: 'Vitals & Armor', valueType: 'boolean', defaultOp: 'bool' },
  { varKey: 'ext.quadrantHullPoolsEnabled', label: 'Quadrant Hull Pools', shortLabel: 'Quad Hull Pools', category: 'vitals', categoryLabel: 'Vitals & Armor', valueType: 'boolean', defaultOp: 'bool' },
  { varKey: 'ext.asymmetricVulnerabilityEnabled', label: 'Asymmetric Vulnerability', shortLabel: 'Asym. Vuln.', category: 'vitals', categoryLabel: 'Vitals & Armor', valueType: 'boolean', defaultOp: 'bool' },
  { varKey: 'ext.rearHullBoostScalingEnabled', label: 'Rear Hull Boost Scaling', shortLabel: 'Rear Hull Boost', category: 'vitals', categoryLabel: 'Vitals & Armor', valueType: 'boolean', defaultOp: 'bool' },

  // Weapons & Thermal (Core + Enum Payloads)
  { varKey: 'projType', label: 'Projectile Type', shortLabel: 'Projectile', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'enum', defaultOp: 'enum', enumOptions: ['laser', 'rotary', 'ion', 'railgun', 'torpedo', 'cryo', 'none'] },
  { varKey: 'ext.weaponPayloadType', label: 'Weapon Payload Type', shortLabel: 'Payload', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'enum', defaultOp: 'enum', enumOptions: [...SPA_WEAPON_PAYLOAD_TYPES] },
  { varKey: 'damagePerShot', label: 'Damage Per Shot', shortLabel: 'Weapon Dmg', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'number', defaultOp: 'percent', unit: 'dmg' },
  { varKey: 'maxCooldown', label: 'Weapon Cooldown (Ticks)', shortLabel: 'Cooldown', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'number', defaultOp: 'percent', unit: 'ticks', lowerIsBetter: true },
  { varKey: 'projectileSpeed', label: 'Projectile Speed', shortLabel: 'Proj. Speed', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'number', defaultOp: 'percent', unit: 'px/t' },
  { varKey: 'projectileRange', label: 'Projectile Range', shortLabel: 'Proj. Range', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'number', defaultOp: 'percent', unit: 'px' },
  { varKey: 'optimalRange', label: 'Optimal Range', shortLabel: 'Opt. Range', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'number', defaultOp: 'percent', unit: 'px' },
  { varKey: 'maxAmmo', label: 'Max Ammo (-1 = Infinite)', shortLabel: 'Max Ammo', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'number', defaultOp: 'flat', unit: 'rds' },
  { varKey: 'cryoRadius', label: 'Cryo Cloud Radius', shortLabel: 'Cryo Radius', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'number', defaultOp: 'percent', unit: 'px' },
  { varKey: 'cryoDurationSeconds', label: 'Cryo Cloud Duration', shortLabel: 'Cryo Dur.', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'number', defaultOp: 'percent', unit: 'sec' },
  { varKey: 'cryoSlowFactor', label: 'Cryo Slow Factor', shortLabel: 'Cryo Slow', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'number', defaultOp: 'flat', unit: '0..1' },
  { varKey: 'canFire', label: 'Weapons Enabled', shortLabel: 'Can Fire', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'boolean', defaultOp: 'bool' },
  // Weapons & Thermal (Extended)
  { varKey: 'ext.shieldPenetrationFactor', label: 'Shield Penetration', shortLabel: 'Shield Pen.', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'number', defaultOp: 'flat', unit: '0..1' },
  { varKey: 'ext.maxRange', label: 'Max Firing Range', shortLabel: 'Max Range', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'number', defaultOp: 'percent', unit: 'px' },
  { varKey: 'ext.engagementRangeCap', label: 'Engagement Range Cap', shortLabel: 'Engage Cap', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'number', defaultOp: 'percent', unit: 'px' },
  { varKey: 'ext.initialOrdnanceCapacity', label: 'Initial Ordnance Capacity', shortLabel: 'Ordnance Cap', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'number', defaultOp: 'flat', unit: 'rds' },
  { varKey: 'ext.turretTraverseSpeed', label: 'Turret Traverse Speed', shortLabel: 'Turret Speed', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'number', defaultOp: 'percent', unit: 'deg/s' },
  { varKey: 'ext.weaponDispersionBloom', label: 'Weapon Dispersion Bloom', shortLabel: 'Dispersion', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'number', defaultOp: 'percent', unit: 'deg', lowerIsBetter: true },
  { varKey: 'ext.projectileTrackingCapability', label: 'Projectile Tracking', shortLabel: 'Tracking', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'number', defaultOp: 'flat', unit: 'pts' },
  { varKey: 'ext.sustainedFireLimitSeconds', label: 'Sustained Fire Limit', shortLabel: 'Fire Limit', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'number', defaultOp: 'percent', unit: 'sec' },
  { varKey: 'ext.barrelCoolingDurationSeconds', label: 'Barrel Cooling Duration', shortLabel: 'Barrel Cool', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'number', defaultOp: 'percent', unit: 'sec', lowerIsBetter: true },
  { varKey: 'ext.burstSalvoCooldown', label: 'Burst Salvo Cooldown', shortLabel: 'Salvo CD', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'number', defaultOp: 'percent', unit: 'sec', lowerIsBetter: true },
  { varKey: 'ext.beamRaycastDuration', label: 'Beam Raycast Duration', shortLabel: 'Beam Dur.', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'number', defaultOp: 'percent', unit: 'sec' },
  { varKey: 'ext.maxThermalCapacity', label: 'Max Thermal Capacity', shortLabel: 'Thermal Cap', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'number', defaultOp: 'percent', unit: 'pts' },
  { varKey: 'ext.thermalDissipationRate', label: 'Thermal Dissipation Rate', shortLabel: 'Thermal Diss.', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'number', defaultOp: 'percent', unit: 'pts/s' },
  { varKey: 'ext.powerGridAllocationWeight', label: 'Power Grid Allocation', shortLabel: 'Power Grid', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'number', defaultOp: 'percent', unit: 'wt' },
  { varKey: 'ext.frontQuadrantWeaponInterlock', label: 'Front Quadrant Weapon Interlock', shortLabel: 'Front Interlock', category: 'weapons', categoryLabel: 'Weapons & Thermal', valueType: 'boolean', defaultOp: 'bool' },

  // Flight & Handling (Core + Extended)
  { varKey: 'speed', label: 'Max Speed', shortLabel: 'Speed', category: 'flight', categoryLabel: 'Flight & Handling', valueType: 'number', defaultOp: 'percent', unit: 'px/t' },
  { varKey: 'turnRate', label: 'Turn Rate', shortLabel: 'Turn Rate', category: 'flight', categoryLabel: 'Flight & Handling', valueType: 'number', defaultOp: 'percent', unit: 'rad/t' },
  { varKey: 'ext.strafingSpeed', label: 'Strafing Speed', shortLabel: 'Strafe Speed', category: 'flight', categoryLabel: 'Flight & Handling', valueType: 'number', defaultOp: 'percent', unit: 'mult' },
  { varKey: 'ext.angularVelocity', label: 'Angular Velocity', shortLabel: 'Ang. Vel.', category: 'flight', categoryLabel: 'Flight & Handling', valueType: 'number', defaultOp: 'percent', unit: 'deg/s' },
  { varKey: 'ext.accelerationCurve', label: 'Acceleration Curve', shortLabel: 'Accel.', category: 'flight', categoryLabel: 'Flight & Handling', valueType: 'number', defaultOp: 'percent', unit: 'mult' },
  { varKey: 'ext.lateralThrustPower', label: 'Lateral Thrust Power', shortLabel: 'Lat. Thrust', category: 'flight', categoryLabel: 'Flight & Handling', valueType: 'number', defaultOp: 'percent', unit: 'mult' },
  { varKey: 'ext.reverseThrustPower', label: 'Reverse Thrust Power', shortLabel: 'Rev. Thrust', category: 'flight', categoryLabel: 'Flight & Handling', valueType: 'number', defaultOp: 'percent', unit: 'mult' },
  { varKey: 'ext.brakingThrustPower', label: 'Braking Thrust Power', shortLabel: 'Brake Thrust', category: 'flight', categoryLabel: 'Flight & Handling', valueType: 'number', defaultOp: 'percent', unit: 'mult' },
  { varKey: 'ext.driftCoefficient', label: 'Drift Coefficient', shortLabel: 'Drift', category: 'flight', categoryLabel: 'Flight & Handling', valueType: 'number', defaultOp: 'flat', unit: '0..1' },
  { varKey: 'ext.inertialDamping', label: 'Inertial Damping', shortLabel: 'Inertial Damp.', category: 'flight', categoryLabel: 'Flight & Handling', valueType: 'number', defaultOp: 'percent', unit: 'mult' },
  { varKey: 'ext.aftQuadrantPropulsionPenalty', label: 'Aft Quadrant Propulsion Penalty', shortLabel: 'Aft Prop. Penalty', category: 'flight', categoryLabel: 'Flight & Handling', valueType: 'boolean', defaultOp: 'bool' },

  // Sensors & Stealth (Extended)
  { varKey: 'ext.visionRange', label: 'Vision Range', shortLabel: 'Vision', category: 'sensors', categoryLabel: 'Sensors & Stealth', valueType: 'number', defaultOp: 'percent', unit: 'px' },
  { varKey: 'ext.sensorRange', label: 'Sensor Range', shortLabel: 'Sensor Range', category: 'sensors', categoryLabel: 'Sensors & Stealth', valueType: 'number', defaultOp: 'percent', unit: 'px' },
  { varKey: 'ext.aggroRange', label: 'Aggro Range', shortLabel: 'Aggro Range', category: 'sensors', categoryLabel: 'Sensors & Stealth', valueType: 'number', defaultOp: 'percent', unit: 'px' },
  { varKey: 'ext.squadCohesionLeashRange', label: 'Squad Cohesion Leash', shortLabel: 'Leash Range', category: 'sensors', categoryLabel: 'Sensors & Stealth', valueType: 'number', defaultOp: 'percent', unit: 'px' },
  { varKey: 'ext.aggroThreatWeight', label: 'Aggro Threat Weight', shortLabel: 'Threat Weight', category: 'sensors', categoryLabel: 'Sensors & Stealth', valueType: 'number', defaultOp: 'percent', unit: 'wt' },
  { varKey: 'ext.retreatMoraleThreshold', label: 'Retreat Morale Threshold', shortLabel: 'Retreat Thresh.', category: 'sensors', categoryLabel: 'Sensors & Stealth', valueType: 'number', defaultOp: 'flat', unit: '0..1' },
  { varKey: 'ext.radarCrossSection', label: 'Radar Cross Section', shortLabel: 'RCS', category: 'sensors', categoryLabel: 'Sensors & Stealth', valueType: 'number', defaultOp: 'percent', unit: 'mult', lowerIsBetter: true },
  { varKey: 'ext.sensorResolutionTier', label: 'Sensor Resolution Tier', shortLabel: 'Sensor Tier', category: 'sensors', categoryLabel: 'Sensors & Stealth', valueType: 'number', defaultOp: 'flat', unit: 'tier' },
  { varKey: 'ext.jammingSusceptibility', label: 'Jamming Susceptibility', shortLabel: 'Jam Suscept.', category: 'sensors', categoryLabel: 'Sensors & Stealth', valueType: 'number', defaultOp: 'flat', unit: '0..1', lowerIsBetter: true },
  { varKey: 'ext.targetLockTime', label: 'Target Lock Time', shortLabel: 'Lock Time', category: 'sensors', categoryLabel: 'Sensors & Stealth', valueType: 'number', defaultOp: 'percent', unit: 'sec', lowerIsBetter: true },
  { varKey: 'ext.shieldGatedStealthThreshold', label: 'Shield-Gated Stealth Threshold', shortLabel: 'Stealth Thresh.', category: 'sensors', categoryLabel: 'Sensors & Stealth', valueType: 'number', defaultOp: 'flat', unit: '0..1' },
  { varKey: 'ext.stealthRecoveryDelaySeconds', label: 'Stealth Recovery Delay', shortLabel: 'Stealth Delay', category: 'sensors', categoryLabel: 'Sensors & Stealth', valueType: 'number', defaultOp: 'percent', unit: 'sec', lowerIsBetter: true },
  { varKey: 'ext.radarImmunityActive', label: 'Radar Immunity Active', shortLabel: 'Radar Immunity', category: 'sensors', categoryLabel: 'Sensors & Stealth', valueType: 'boolean', defaultOp: 'bool' },
  { varKey: 'ext.decloakOnActionFlag', label: 'Decloak On Action', shortLabel: 'Decloak on Fire', category: 'sensors', categoryLabel: 'Sensors & Stealth', valueType: 'boolean', defaultOp: 'bool' },

  // Logistics & Bays (Core + Extended)
  { varKey: 'cargoCapacity', label: 'Cargo Capacity', shortLabel: 'Cargo Cap', category: 'logistics', categoryLabel: 'Logistics & Bays', valueType: 'number', defaultOp: 'percent', unit: 'units' },
  { varKey: 'harvestRatePerSec', label: 'Harvest Rate / Sec', shortLabel: 'Harvest Rate', category: 'logistics', categoryLabel: 'Logistics & Bays', valueType: 'number', defaultOp: 'percent', unit: 'u/s' },
  { varKey: 'rallyAuraRadius', label: 'Rally Aura Radius', shortLabel: 'Rally Radius', category: 'logistics', categoryLabel: 'Logistics & Bays', valueType: 'number', defaultOp: 'percent', unit: 'px' },
  { varKey: 'ext.gravitonVortexDuration', label: 'Graviton Vortex Duration', shortLabel: 'Vortex Dur.', category: 'logistics', categoryLabel: 'Logistics & Bays', valueType: 'number', defaultOp: 'percent', unit: 'sec' },
  { varKey: 'ext.warpCanisterCapacity', label: 'Warp Canister Capacity', shortLabel: 'Warp Canisters', category: 'logistics', categoryLabel: 'Logistics & Bays', valueType: 'number', defaultOp: 'flat', unit: 'units' },
  { varKey: 'ext.requiresReconTelemetry', label: 'Requires Recon Telemetry', shortLabel: 'Req. Recon', category: 'logistics', categoryLabel: 'Logistics & Bays', valueType: 'boolean', defaultOp: 'bool' },
  { varKey: 'ext.requiresAnchorDrone', label: 'Requires Anchor Drone', shortLabel: 'Req. Anchor', category: 'logistics', categoryLabel: 'Logistics & Bays', valueType: 'boolean', defaultOp: 'bool' },
  { varKey: 'ext.requiresReconAnchor', label: 'Requires Recon Anchor', shortLabel: 'Req. Recon Anchor', category: 'logistics', categoryLabel: 'Logistics & Bays', valueType: 'boolean', defaultOp: 'bool' },
  { varKey: 'ext.isStationaryAfterDeployment', label: 'Stationary After Deployment', shortLabel: 'Stationary', category: 'logistics', categoryLabel: 'Logistics & Bays', valueType: 'boolean', defaultOp: 'bool' },
  { varKey: 'ext.isStationaryLandmarkBound', label: 'Stationary Landmark Bound', shortLabel: 'Landmark Bound', category: 'logistics', categoryLabel: 'Logistics & Bays', valueType: 'boolean', defaultOp: 'bool' },
  { varKey: 'ext.salvageableUponDestruction', label: 'Salvageable Upon Destruction', shortLabel: 'Salvageable', category: 'logistics', categoryLabel: 'Logistics & Bays', valueType: 'boolean', defaultOp: 'bool' },
  { varKey: 'ext.portDockingBayStatus', label: 'Port Docking Bay Open', shortLabel: 'Port Bay', category: 'logistics', categoryLabel: 'Logistics & Bays', valueType: 'boolean', defaultOp: 'bool' },
  { varKey: 'ext.starboardDeploymentBayStatus', label: 'Starboard Deployment Bay Open', shortLabel: 'Starboard Bay', category: 'logistics', categoryLabel: 'Logistics & Bays', valueType: 'boolean', defaultOp: 'bool' },
  { varKey: 'ext.emergencyWarpEvacuationTarget', label: 'Emergency Warp Evac Target', shortLabel: 'Warp Evac', category: 'logistics', categoryLabel: 'Logistics & Bays', valueType: 'boolean', defaultOp: 'bool' },

  // Special / Admiral Extras
  { varKey: 'special.damageTakenMult', label: 'Incoming Damage Taken Ratio', shortLabel: 'Dmg Taken', category: 'special', categoryLabel: 'Special / Admiral', valueType: 'number', defaultOp: 'flat', unit: 'ratio', lowerIsBetter: true },
  { varKey: 'special.hullRegenAdd', label: 'Hull Regen / Sec', shortLabel: 'Hull Regen', category: 'special', categoryLabel: 'Special / Admiral', valueType: 'number', defaultOp: 'flat', unit: 'HP/s' },
  { varKey: 'special.shieldBurstPct', label: 'Instant Shield Restore (% Max)', shortLabel: 'Shield Burst', category: 'special', categoryLabel: 'Special / Admiral', valueType: 'number', defaultOp: 'flat', unit: 'ratio', skillOnly: true },
  { varKey: 'special.hullRepairPct', label: 'Hull Repair (% Max over Duration)', shortLabel: 'Hull Repair', category: 'special', categoryLabel: 'Special / Admiral', valueType: 'number', defaultOp: 'flat', unit: 'ratio', skillOnly: true },
  { varKey: 'special.deployAuxiliary', label: 'Deploy Admiral Auxiliary Wing', shortLabel: 'Deploy Aux', category: 'special', categoryLabel: 'Special / Admiral', valueType: 'number', defaultOp: 'flat', unit: 'ships', skillOnly: true },
  { varKey: 'special.skillCdrPct', label: 'Skill Cooldown Reduction', shortLabel: 'Skill CDR', category: 'special', categoryLabel: 'Special / Admiral', valueType: 'number', defaultOp: 'flat', unit: 'ratio', perkOnly: true },
  { varKey: 'special.auxCapAdd', label: 'Admiral Auxiliary Cap Bonus', shortLabel: 'Aux Cap', category: 'special', categoryLabel: 'Special / Admiral', valueType: 'number', defaultOp: 'flat', unit: 'ships', perkOnly: true },
  { varKey: 'special.auxHpMult', label: 'Admiral Auxiliary HP Bonus', shortLabel: 'Aux HP', category: 'special', categoryLabel: 'Special / Admiral', valueType: 'number', defaultOp: 'percent', unit: 'ratio', perkOnly: true },
];

export function resolveUnitModifierRegistry(
  serverRegistry?: UnitStatVarMeta[]
): { registry: UnitStatVarMeta[]; usingFallback: boolean } {
  if (serverRegistry && serverRegistry.length > 0) {
    return { registry: serverRegistry, usingFallback: false };
  }
  return { registry: FALLBACK_UNIT_MODIFIER_REGISTRY, usingFallback: true };
}

export function buildUnitModifierRegistryMap(
  registry?: UnitStatVarMeta[]
): Map<string, UnitStatVarMeta> {
  const map = new Map<string, UnitStatVarMeta>();
  const list = registry && registry.length > 0 ? registry : FALLBACK_UNIT_MODIFIER_REGISTRY;
  for (const item of list) {
    map.set(item.varKey, item);
  }
  return map;
}

export function humanizeUnitVarKey(varKey: string): string {
  const raw = varKey.replace(/^(ext|special)\./, '');
  return raw
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatEnumOptionLabel(opt: string): string {
  return opt
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatCleanNumber(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const rounded = Math.round(n * 1000) / 1000;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

export function formatUnitStatModifier(
  mod: UnitStatModifier,
  registryMap?: Map<string, UnitStatVarMeta>
): string {
  const meta = registryMap?.get(mod.varKey);
  const label = meta?.shortLabel || meta?.label || humanizeUnitVarKey(mod.varKey);

  if (mod.op === 'bool' || meta?.valueType === 'boolean') {
    return `${label} ${mod.boolValue ? 'ON' : 'OFF'}`;
  }

  if (mod.op === 'enum' || meta?.valueType === 'enum') {
    const valStr = mod.stringValue ? formatEnumOptionLabel(mod.stringValue) : '—';
    return `${label} = ${valStr}`;
  }

  const val = Number.isFinite(mod.value) ? (mod.value as number) : 0;

  if (mod.op === 'percent') {
    const pct = Math.round(val * 1000) / 10;
    const sign = pct >= 0 ? '+' : '';
    return `${sign}${formatCleanNumber(pct)}% ${label}`;
  }

  if (mod.op === 'set') {
    const unitSuffix = meta?.unit && meta.unit !== 'ratio' && meta.unit !== 'mult' ? ` ${meta.unit}` : '';
    return `${label} = ${formatCleanNumber(val)}${unitSuffix}`;
  }

  // Flat additive delta
  if (meta?.unit === 'ratio') {
    const pct = Math.round(val * 1000) / 10;
    const sign = pct >= 0 ? '+' : '';
    return `${sign}${formatCleanNumber(pct)}% ${label}`;
  }
  const sign = val >= 0 ? '+' : '';
  const unitSuffix =
    meta?.unit && !meta.unit.includes('..') && meta.unit !== 'mult' && meta.unit !== 'wt' && meta.unit !== 'pts'
      ? ` ${meta.unit}`
      : '';
  return `${sign}${formatCleanNumber(val)}${unitSuffix} ${label}`;
}

export function classifyUnitStatModifierTone(
  mod: UnitStatModifier,
  registryMap?: Map<string, UnitStatVarMeta>
): 'buff' | 'debuff' | 'neutral' {
  const meta = registryMap?.get(mod.varKey);
  if (
    mod.op === 'bool' ||
    mod.op === 'enum' ||
    mod.op === 'set' ||
    meta?.valueType === 'boolean' ||
    meta?.valueType === 'enum'
  ) {
    return 'neutral';
  }
  const val = mod.value ?? 0;
  if (val === 0) return 'neutral';
  const positive = meta?.lowerIsBetter ? val < 0 : val > 0;
  return positive ? 'buff' : 'debuff';
}

export function formatUnitStatModifierList(
  mods: UnitStatModifier[] | undefined,
  registryMap?: Map<string, UnitStatVarMeta>,
  maxItems?: number
): string {
  if (!mods || mods.length === 0) return '';
  const limit = maxItems && maxItems > 0 ? maxItems : mods.length;
  const shown = mods.slice(0, limit).map((m) => formatUnitStatModifier(m, registryMap));
  if (mods.length > limit) {
    shown.push(`+${mods.length - limit} more`);
  }
  return shown.join(' · ');
}

export function formatSkillModifierSummary(
  skill: CatalogSkill,
  registryMap?: Map<string, UnitStatVarMeta>,
  maxItems?: number
): string {
  if (skill.modifiers && skill.modifiers.length > 0) {
    return formatUnitStatModifierList(skill.modifiers, registryMap, maxItems);
  }
  if (skill.effectType && skill.effectType !== 'unit_modifiers') {
    return skill.effectType.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return skill.displayName;
}

export function formatPerkModifierSummary(
  perk: CatalogPerk,
  registryMap?: Map<string, UnitStatVarMeta>,
  maxItems?: number
): string {
  if (perk.modifiers && perk.modifiers.length > 0) {
    return formatUnitStatModifierList(perk.modifiers, registryMap, maxItems);
  }
  if (perk.statKey && perk.statKey !== 'unit_modifiers') {
    const sign = perk.modifierValue >= 0 ? '+' : '';
    return `${perk.statKey}: ${sign}${perk.modifierValue}`;
  }
  return perk.displayName;
}
