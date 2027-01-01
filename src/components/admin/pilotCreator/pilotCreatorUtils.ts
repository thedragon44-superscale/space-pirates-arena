import {
  defaultSpriteFraming,
  mergeSpriteFraming,
} from '@/utils/factionStyles';
import type {
  CatalogDoctrine,
  CatalogPerk,
  CatalogSkill,
  PilotBrainLayer,
  PilotFormationPlacement,
  PilotProfile,
  PilotRank,
} from '../../../services/pilotAdminService';

export type PilotInspectorTab =
  | 'identity'
  | 'framing'
  | 'cosmetics'
  | 'combat'
  | 'comms'
  | 'doctrines'
  | 'skills'
  | 'perks';

export type PendingConfirmDelete =
  | { kind: 'pilot'; id: number; name: string; slug: string }
  | { kind: 'doctrine'; id: number; name: string; slug: string }
  | { kind: 'skill'; id: number; name: string; slug: string }
  | { kind: 'perk'; id: number; name: string; slug: string };

export type DoctrineFilterKey = 'all' | PilotBrainLayer;

export const CORE_BASE_LOOP_SLUGS = new Set([
  'harvester_loop',
  'repair_loop',
  'skirmish_nearest',
]);

export const CORE_MACRO_SLUGS = new Set([
  'macro_defend_ally_base',
  'macro_defend_ally_flagship',
  'macro_defend_ally_harvesters',
  'macro_attack_enemy_base',
  'macro_attack_enemy_flagship',
  'macro_attack_enemy_harvesters',
  'macro_gatekeep_resource_node',
  'macro_combat_skirmish',
]);

export function isProtectedCoreDoctrine(d: Pick<CatalogDoctrine, 'slug' | 'isEnsignDefault' | 'isDroneFallback'>): boolean {
  return (
    CORE_BASE_LOOP_SLUGS.has(d.slug) ||
    CORE_MACRO_SLUGS.has(d.slug) ||
    Boolean(d.isEnsignDefault) ||
    Boolean(d.isDroneFallback)
  );
}

export function defaultMinRankForLayer(layer: PilotBrainLayer): number {
  switch (layer) {
    case 'base_loop':
      return 1;
    case 'formation':
    case 'targeting':
    case 'tactical':
      return 2;
    case 'macro':
      return 3;
    default:
      return 1;
  }
}

export interface SkillTriggerMeta {
  value: string;
  label: string;
  group: 'Unit / Squad State' | 'Arena Telemetry Event';
  hint: string;
  usesThreshold?: boolean;
}

export const SKILL_TRIGGER_META: readonly SkillTriggerMeta[] = [
  // Group 1 — Unit & Squad State Triggers (9)
  { value: 'on_cooldown', label: 'On Cooldown', group: 'Unit / Squad State', hint: 'Fires automatically whenever cooldown reaches 0' },
  { value: 'on_spawn', label: 'On Spawn', group: 'Unit / Squad State', hint: 'Fires once when the unit deploys' },
  { value: 'on_low_shield', label: 'On Low Shield', group: 'Unit / Squad State', hint: 'Unit shield ratio drops below threshold %', usesThreshold: true },
  { value: 'on_low_hull', label: 'On Low Hull', group: 'Unit / Squad State', hint: 'Unit hull ratio drops below threshold %', usesThreshold: true },
  { value: 'on_ally_low_hp', label: 'On Ally Low HP', group: 'Unit / Squad State', hint: 'Any living squadmate hull drops below threshold %', usesThreshold: true },
  { value: 'on_enemy_in_range', label: 'On Enemy In Range', group: 'Unit / Squad State', hint: 'Hostile enters weapon or sensor range' },
  { value: 'on_squad_engaged', label: 'On Squad Engaged', group: 'Unit / Squad State', hint: 'Any living squad member is actively in combat' },
  { value: 'on_kill', label: 'On Kill', group: 'Unit / Squad State', hint: 'Unit scores a kill (15-tick server window)' },
  { value: 'on_cargo_full', label: 'On Cargo Full', group: 'Unit / Squad State', hint: 'Harvester cargo reaches full capacity' },
  // Group 2 — Authoritative Arena Telemetry Triggers (10)
  { value: 'on_quadrant_shield_broken', label: 'On Quadrant Shield Broken', group: 'Arena Telemetry Event', hint: 'Directional shield arc breaks (>0 -> 0) on unit or squadmate' },
  { value: 'on_base_under_attack', label: 'On Base Under Attack', group: 'Arena Telemetry Event', hint: 'Friendly base hit or flagship lost while base survives' },
  { value: 'on_flagship_hull_critical', label: 'On Flagship Hull Critical', group: 'Arena Telemetry Event', hint: 'Friendly flagship or command ship drops <= 35% hull' },
  { value: 'on_docking_under_fire', label: 'On Docking Under Fire', group: 'Arena Telemetry Event', hint: 'Friendly harvester attacked while offloading or returning near base' },
  { value: 'on_harvester_wiped', label: 'On Harvester Wiped', group: 'Arena Telemetry Event', hint: 'Friendly harvester destroyed' },
  { value: 'on_cargo_delivered', label: 'On Cargo Delivered', group: 'Arena Telemetry Event', hint: 'Friendly normal cargo offload completed' },
  { value: 'on_cargo_stolen', label: 'On Cargo Stolen', group: 'Arena Telemetry Event', hint: 'Stolen enemy cargo offloaded at friendly base' },
  { value: 'on_cargo_dropped', label: 'On Cargo Dropped', group: 'Arena Telemetry Event', hint: 'Base raid ejection or harvester cargo spill' },
  { value: 'on_first_5w_deployed', label: 'On First 5W Deployed', group: 'Arena Telemetry Event', hint: 'First WeightClass >= 5 capital hull deploys in match' },
  { value: 'on_resource_milestone', label: 'On Resource Milestone', group: 'Arena Telemetry Event', hint: 'Friendly seat reaches 75% or 90% capital victory threshold' },
];

export const THRESHOLD_SKILL_TRIGGERS = new Set(
  SKILL_TRIGGER_META.filter((m) => m.usesThreshold).map((m) => m.value)
);

export const RADIUS_SKILL_SCOPES = new Set(['radius_allies', 'radius_enemies', 'battalion']);

export const PERK_SCOPE_DESCRIPTIONS: Record<CatalogPerk['scopeType'], string> = {
  self: 'Applies only to this pilot. Requires Preferred Hull (Fleet Commanders use Flagship Moveset overrides instead of perks).',
  squad: 'Squad aura for piloted squadmates (emitter must fly Preferred Hull; drones immune).',
  battalion: 'Captain Battalion perk for piloted units in this battalion (excludes Admiral squad & drones; emitter Preferred Hull gated).',
  fleet: 'Admiral Fleet perk for all deployed friendly squads with a living Commander (including Admiral own squad; emitter Preferred Hull gated; drones immune).',
  command_auxiliaries: 'Admiral Command Ship auxiliary cap & auxiliary HP bonus (emitter Preferred Hull gated).',
};

export type StatusBanner = { kind: 'ok' | 'err'; text: string };

export const MAX_ACTIVE_PILOT_SKILLS = 4;
export const MAX_FLAGSHIP_ONLY_PERKS = 3;

export const COMMAND_SCOPES = [
  'flagship',
  'fleet',
  'battalion',
  'squad',
  'squad_fallback',
  'self',
] as const;

export const MACRO_RESOURCE_TIER_OPTIONS = [
  { value: '0', label: 'Any Tier (0)' },
  { value: '1', label: 'Tier 1' },
  { value: '2', label: 'Tier 2' },
  { value: '3', label: 'Tier 3' },
] as const;

export const PLACEMENT_OPTIONS: PilotFormationPlacement[] = [
  'vanguard',
  'center',
  'rear',
  'flank_left',
  'flank_right',
  'anchor',
];

export const BRAIN_LAYERS: PilotBrainLayer[] = [
  'macro',
  'targeting',
  'formation',
  'tactical',
  'base_loop',
];

export function formatDoctrineCategoryLabel(layer?: string): string {
  switch (layer) {
    case 'macro':
      return 'Macro Objective';
    case 'targeting':
      return 'Targeting';
    case 'formation':
      return 'Formation';
    case 'tactical':
      return 'Approach Tactic';
    case 'base_loop':
      return 'Base Loop';
    default:
      return layer ? formatEnumLabel(layer) : '';
  }
}

export function formatCommandScopeLabel(rank?: PilotRank | null): string {
  if (!rank) return '';
  if (rank.isFlagshipOnly || rank.commandScope === 'flagship') {
    return 'Flagship Slot';
  }
  switch (rank.commandScope) {
    case 'fleet':
      return 'Fleet Command';
    case 'battalion':
      return 'Battalion Officer';
    case 'squad':
      return 'Squad Commander';
    case 'squad_fallback':
      return 'Tactical XO Fallback';
    case 'self':
    default:
      return 'Personal Loop';
  }
}

export function getRankDoctrineCategories(rank?: PilotRank | null): PilotBrainLayer[] {
  if (!rank) return [];
  if (rank.isFlagshipOnly || rank.commandScope === 'flagship') {
    return [];
  }
  const allowed = Array.isArray(rank.allowedDoctrineLayers)
    ? rank.allowedDoctrineLayers
    : [rank.brainLayer];
  const allowedSet = new Set(allowed);
  return BRAIN_LAYERS.filter((layer) => allowedSet.has(layer));
}

export const TARGET_PRIORITIES = [
  'nearest_threat',
  'lowest_hp',
  'highest_dps',
  'harvesters',
  'cargo_carriers',
  'flagship',
  'enemy_base',
  'ally_base_defense',
  'ally_harvester_escort',
  'healers',
  'focus_leader_target',
];

export const TACTICAL_MANEUVERS = [
  'hold_engage',
  'flank_left',
  'flank_right',
  'pincer_flank',
  'kite_standoff',
  'brawl_dive',
  'disengage_regroup',
  'screen_intercept',
];

export const MACRO_OBJECTIVES = [
  'defend_ally_base',
  'defend_ally_flagship',
  'defend_ally_harvesters',
  'attack_enemy_base',
  'attack_enemy_flagship',
  'attack_enemy_harvesters',
  'gatekeep_resource_node',
  'combat_skirmish',
];

export const FORMATION_SHAPES = [
  'none',
  'wedge',
  'line',
  'flank',
  'guard_ring',
  'column',
  'diamond',
  'echelon_left',
  'echelon_right',
  'phalanx',
  'crescent',
  'skirmish_spread',
];

export const SKILL_TRIGGERS = [
  // Group 1: Unit & Squad State Triggers (9)
  'on_cooldown',
  'on_spawn',
  'on_low_shield',
  'on_low_hull',
  'on_ally_low_hp',
  'on_enemy_in_range',
  'on_squad_engaged',
  'on_kill',
  'on_cargo_full',
  // Group 2: Authoritative spa_room.go Telemetry Event Triggers (10)
  'on_quadrant_shield_broken',
  'on_base_under_attack',
  'on_flagship_hull_critical',
  'on_docking_under_fire',
  'on_harvester_wiped',
  'on_cargo_delivered',
  'on_cargo_stolen',
  'on_cargo_dropped',
  'on_first_5w_deployed',
  'on_resource_milestone',
];

export const SKILL_SCOPES = [
  'self',
  'squad',
  'radius_allies',
  'radius_enemies',
  'single_target',
  'command_auxiliaries',
  'battalion',
];

export const PERK_CATEGORIES: CatalogPerk['perkCategory'][] = [
  'class_affinity',
  'personal_passive',
  'squad_aura',
  'chain_of_command',
  'fleet_perk',
];

export const PERK_SCOPES: CatalogPerk['scopeType'][] = [
  'self',
  'squad',
  'battalion',
  'fleet',
  'command_auxiliaries',
];

export const fieldLabelCls =
  'block font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[var(--spa-text-secondary)] mb-1';
export const inputCls =
  'spa-input-deck h-8 w-full px-2.5 text-xs placeholder:text-[var(--spa-text-muted)]';
export const monoInputCls =
  'spa-input-deck h-8 w-full px-2.5 text-xs font-mono spa-tabular placeholder:text-[var(--spa-text-muted)]';

export function emptyPilot(defaultRankSlug = 'ensign'): PilotProfile {
  return {
    pilotId: 0,
    slug: '',
    loreCharacterGroup: '',
    name: '',
    callsign: '',
    bio: '',
    factionSlug: 'independent',
    rankSlug: defaultRankSlug,
    preferredUnitClass: '',
    formationPlacementPref: 'center',
    commandShipAuxCap: 0,
    commandShipAuxUnitClass: '',
    portraitAssetKey: '',
    portraitFraming: defaultSpriteFraming(false),
    backgroundAssetKey: '',
    cardFrameColor: '',
    cardRailColor: '',
    commsPackKey: '',
    cosmeticKitId: 0,
    cosmeticKitWireId: 0,
    isStarter: false,
    isEnabled: true,
    isFleetCommander: false,
    fleetCommanderConfig: undefined,
    doctrineIds: [],
    skillIds: [],
    perkIds: [],
  };
}

export function emptyDoctrine(layer: PilotBrainLayer = 'tactical'): CatalogDoctrine {
  return {
    doctrineId: 0,
    slug: '',
    displayName: '',
    description: '',
    brainLayer: layer,
    minRankOrder: defaultMinRankForLayer(layer),
    isEnsignDefault: false,
    isDroneFallback: false,
    aggression: 0.5,
    caution: 0.5,
    cohesionWeight: 0.5,
    disengageHpPct: 0.15,
    engagementRangeMult: 1.0,
    flankAngleDeg: 0,
    spacingPx: 72,
    targetPriority: 'nearest_threat',
    tacticalManeuver: 'hold_engage',
    macroObjective: 'combat_skirmish',
    macroResourceTier: null,
    formationShape: 'none',
    formationPlacement: 'center',
    compatibleMacros: [],
    extraParams: {},
    isEnabled: true,
  };
}

export function emptySkill(): CatalogSkill {
  return {
    skillId: 0,
    slug: '',
    displayName: '',
    description: '',
    minRankOrder: 1,
    triggerType: 'on_cooldown',
    scopeType: 'self',
    effectType: 'unit_modifiers',
    thresholdPct: 0,
    radius: 0,
    magnitude: 0,
    durationSec: 4,
    cooldownSec: 18,
    modifiers: [{ varKey: 'speed', op: 'percent', value: 0.2 }],
    isEnabled: true,
  };
}

export function emptyPerk(): CatalogPerk {
  return {
    perkId: 0,
    slug: '',
    displayName: '',
    description: '',
    minRankOrder: 1,
    perkCategory: 'class_affinity',
    requiresPreferredClass: true,
    requiresFullChain: false,
    scopeType: 'self',
    statKey: 'unit_modifiers',
    modifierValue: 0,
    modifiers: [{ varKey: 'damagePerShot', op: 'percent', value: 0.1 }],
    isEnabled: true,
  };
}

export function formatEnumLabel(val: string): string {
  return val
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function sanitizeDoctrineForBrainLayer(d: CatalogDoctrine): CatalogDoctrine {
  const neutral = emptyDoctrine(d.brainLayer);
  const layer = d.brainLayer;
  return {
    ...d,
    isEnsignDefault: false,
    isDroneFallback: false,
    targetPriority: layer === 'targeting' || layer === 'base_loop' ? d.targetPriority : neutral.targetPriority,
    tacticalManeuver: layer === 'tactical' || layer === 'base_loop' ? d.tacticalManeuver : neutral.tacticalManeuver,
    flankAngleDeg: layer === 'tactical' ? d.flankAngleDeg : neutral.flankAngleDeg,
    macroObjective: layer === 'macro' || layer === 'base_loop' ? d.macroObjective : neutral.macroObjective,
    macroResourceTier:
      layer === 'macro' && d.macroObjective === 'gatekeep_resource_node'
        ? (d.macroResourceTier ?? 0)
        : null,
    formationShape: layer === 'formation' ? d.formationShape : 'none',
    formationPlacement: layer === 'formation' ? d.formationPlacement : neutral.formationPlacement,
    spacingPx: layer === 'formation' || layer === 'base_loop' ? d.spacingPx : neutral.spacingPx,
    disengageHpPct:
      layer === 'base_loop' || layer === 'tactical' ? d.disengageHpPct : neutral.disengageHpPct,
    engagementRangeMult:
      layer === 'base_loop' || layer === 'tactical'
        ? d.engagementRangeMult
        : neutral.engagementRangeMult,
    compatibleMacros:
      layer === 'targeting' || layer === 'tactical'
        ? [...(d.compatibleMacros ?? [])]
        : [],
    extraParams: { ...(d.extraParams ?? {}) },
  };
}

export function formatDoctrineLayerSummary(d: CatalogDoctrine): string {
  switch (d.brainLayer) {
    case 'formation':
      return `Formation: ${formatEnumLabel(d.formationShape)} · ${formatEnumLabel(
        d.formationPlacement
      )} · ${Math.round(d.spacingPx)}px`;
    case 'targeting':
      return `Target: ${formatEnumLabel(d.targetPriority)}`;
    case 'tactical':
      return `Approach: ${formatEnumLabel(d.tacticalManeuver)} · Flank ${Math.round(
        d.flankAngleDeg
      )}° · Diseng ${Math.round(d.disengageHpPct * 100)}%`;
    case 'macro': {
      const tierSuffix =
        d.macroObjective === 'gatekeep_resource_node'
          ? ` (Tier ${d.macroResourceTier && d.macroResourceTier > 0 ? d.macroResourceTier : 'Any'})`
          : '';
      return `Objective: ${formatEnumLabel(d.macroObjective)}${tierSuffix}`;
    }
    case 'base_loop':
    default:
      return `Aggr ${Math.round(d.aggression * 100)}% · Caut ${Math.round(
        d.caution * 100
      )}% · Diseng ${Math.round(d.disengageHpPct * 100)}% · ${d.engagementRangeMult.toFixed(
        2
      )}× Rng`;
  }
}

export function validateDoctrineDraft(
  d: CatalogDoctrine,
  _allDoctrines?: CatalogDoctrine[]
): string | null {
  if (!d.slug.trim()) return 'Slug is required.';
  if (!d.displayName.trim()) return 'Display Name is required.';
  if (d.minRankOrder < 1 || d.minRankOrder > 6) return 'Min Rank Order must be between 1 and 6.';
  const unitRanges: Array<[string, number]> = [
    ['Aggression', d.aggression],
    ['Caution', d.caution],
    ['Cohesion Weight', d.cohesionWeight],
    ['Disengage HP %', d.disengageHpPct],
  ];
  for (const [label, val] of unitRanges) {
    if (!Number.isFinite(val) || val < 0 || val > 1) {
      return `${label} must be between 0.0 and 1.0.`;
    }
  }
  if (
    !Number.isFinite(d.engagementRangeMult) ||
    d.engagementRangeMult <= 0 ||
    d.engagementRangeMult > 3
  ) {
    return 'Engagement Range Mult must be > 0.0 and ≤ 3.0.';
  }
  if (!Number.isFinite(d.flankAngleDeg) || d.flankAngleDeg < 0 || d.flankAngleDeg > 180) {
    return 'Flank Angle must be between 0° and 180°.';
  }
  if (!Number.isFinite(d.spacingPx) || d.spacingPx < 0 || d.spacingPx > 500) {
    return 'Spacing (px) must be between 0 and 500.';
  }
  return null;
}

export function validateRankDraft(r: PilotRank): string | null {
  if (!r.displayName.trim()) return 'Rank Display Name is required.';
  if (!Number.isInteger(r.maxPerSquad) || r.maxPerSquad < 0 || r.maxPerSquad > 5) {
    return 'Max / Squad must be an integer between 0 (∞) and 5.';
  }
  if (
    r.maxPerBattalion !== null &&
    r.maxPerBattalion !== undefined &&
    (!Number.isInteger(r.maxPerBattalion) || r.maxPerBattalion < 0)
  ) {
    return 'Max / Battalion must be blank (∞) or an integer ≥ 0.';
  }
  if (
    r.maxPerFleet !== null &&
    r.maxPerFleet !== undefined &&
    (!Number.isInteger(r.maxPerFleet) || r.maxPerFleet < 0)
  ) {
    return 'Max / Fleet must be blank (∞) or an integer ≥ 0.';
  }
  return null;
}

export function validateSkillDraft(s: CatalogSkill): string | null {
  if (!s.slug.trim()) return 'Skill Slug is required.';
  if (!s.displayName.trim()) return 'Skill Display Name is required.';
  if (!Number.isInteger(s.minRankOrder) || s.minRankOrder < 1 || s.minRankOrder > 6) {
    return 'Min Rank Order must be an integer between 1 and 6.';
  }
  if (!Number.isFinite(s.cooldownSec) || s.cooldownSec < 0) {
    return 'Cooldown (sec) must be ≥ 0.';
  }
  if (!Number.isFinite(s.durationSec) || s.durationSec < 0) {
    return 'Duration (sec) must be ≥ 0.';
  }
  if (!Number.isFinite(s.radius) || s.radius < 0) {
    return 'Radius (px) must be ≥ 0.';
  }
  if ((s.scopeType === 'radius_allies' || s.scopeType === 'radius_enemies') && s.radius <= 0) {
    return 'Effect Radius (px) must be > 0 for AoE radius scopes.';
  }
  if (!Number.isFinite(s.thresholdPct) || s.thresholdPct < 0 || s.thresholdPct > 1) {
    return 'Threshold % must be between 0.0 and 1.0.';
  }
  if (!s.modifiers || s.modifiers.length === 0) {
    return 'At least one unit stat modifier is required.';
  }
  return null;
}

export function validatePerkDraft(p: CatalogPerk): string | null {
  if (!p.slug.trim()) return 'Perk Slug is required.';
  if (!p.displayName.trim()) return 'Perk Display Name is required.';
  if (!Number.isInteger(p.minRankOrder) || p.minRankOrder < 1 || p.minRankOrder > 6) {
    return 'Min Rank Order must be an integer between 1 and 6.';
  }
  if (!p.modifiers || p.modifiers.length === 0) {
    return 'At least one unit stat modifier is required.';
  }
  return null;
}

export function isTargetPriorityCompatibleWithMacro(
  macroObjective: string,
  targetPriority: string
): boolean {
  if (
    !targetPriority ||
    targetPriority === 'nearest_threat' ||
    targetPriority === 'lowest_hp' ||
    targetPriority === 'highest_dps' ||
    targetPriority === 'healers' ||
    targetPriority === 'focus_leader_target'
  ) {
    return true;
  }
  switch (macroObjective) {
    case 'defend_ally_base':
    case 'defend_ally_flagship':
      return targetPriority === 'ally_base_defense';
    case 'defend_ally_harvesters':
      return targetPriority === 'ally_harvester_escort';
    case 'attack_enemy_base':
      return targetPriority === 'enemy_base';
    case 'attack_enemy_flagship':
      return targetPriority === 'flagship';
    case 'attack_enemy_harvesters':
    case 'gatekeep_resource_node':
      return targetPriority === 'harvesters' || targetPriority === 'cargo_carriers';
    case 'combat_skirmish':
    default:
      return false;
  }
}

export function isTacticalManeuverCompatibleWithMacro(
  macroObjective: string,
  tacticalManeuver: string
): boolean {
  if (tacticalManeuver !== 'screen_intercept') {
    return true;
  }
  return (
    macroObjective === 'defend_ally_base' ||
    macroObjective === 'defend_ally_flagship' ||
    macroObjective === 'defend_ally_harvesters'
  );
}

export function normalizeMacroObjective(raw?: string): string {
  switch ((raw ?? '').trim().toLowerCase()) {
    case 'defend_ally_base':
    case 'home_defense':
      return 'defend_ally_base';
    case 'defend_ally_flagship':
      return 'defend_ally_flagship';
    case 'defend_ally_harvesters':
    case 'escort_convoy':
    case 'economic_harvest':
      return 'defend_ally_harvesters';
    case 'attack_enemy_base':
    case 'base_siege':
      return 'attack_enemy_base';
    case 'attack_enemy_flagship':
    case 'flagship_spearhead':
      return 'attack_enemy_flagship';
    case 'attack_enemy_harvesters':
    case 'cargo_raid':
      return 'attack_enemy_harvesters';
    case 'gatekeep_resource_node':
    case 'map_control':
      return 'gatekeep_resource_node';
    case 'combat_skirmish':
    case 'balanced_skirmish':
      return 'combat_skirmish';
    default:
      return 'combat_skirmish';
  }
}

export function isDoctrineCompatibleWithMacro(
  doctrine: Pick<
    CatalogDoctrine,
    'brainLayer' | 'targetPriority' | 'tacticalManeuver' | 'compatibleMacros'
  >,
  selectedMacro?: Pick<CatalogDoctrine, 'macroObjective'> | null
): boolean {
  if (!selectedMacro) return true;
  const normMacro = normalizeMacroObjective(selectedMacro.macroObjective);
  if (
    (doctrine.brainLayer === 'targeting' || doctrine.brainLayer === 'tactical') &&
    (doctrine.compatibleMacros?.length ?? 0) > 0
  ) {
    return doctrine.compatibleMacros!.map(normalizeMacroObjective).includes(normMacro);
  }
  if (doctrine.brainLayer === 'targeting') {
    return isTargetPriorityCompatibleWithMacro(normMacro, doctrine.targetPriority);
  }
  if (doctrine.brainLayer === 'tactical') {
    return isTacticalManeuverCompatibleWithMacro(normMacro, doctrine.tacticalManeuver);
  }
  return true;
}

export function isDoctrineEligibleForRank(d: CatalogDoctrine, rank?: PilotRank): boolean {
  if (!d.isEnabled || !rank) return false;
  if (rank.isFlagshipOnly || rank.commandScope === 'flagship') {
    return false;
  }
  // Exclude class-locked drone fallback doctrines from pilot loadout pickers
  if (d.isDroneFallback) return false;
  // Exclude degraded non-base_loop officer fallbacks (internal runtime fallbacks when an officer dies)
  if (d.isEnsignDefault && d.brainLayer !== 'base_loop') return false;
  if (d.minRankOrder > rank.rankOrder) return false;
  if (Array.isArray(rank.allowedDoctrineLayers)) {
    return rank.allowedDoctrineLayers.includes(d.brainLayer);
  }
  return d.brainLayer === 'base_loop' || d.brainLayer === rank.brainLayer;
}

export function isSkillEligibleForRank(s: CatalogSkill, rank?: PilotRank): boolean {
  if (!s.isEnabled || !rank) return false;
  if (rank.isFlagshipOnly || rank.commandScope === 'flagship') {
    return false;
  }
  if (s.scopeType === 'command_auxiliaries' && !rank.canPilotCommandShip) return false;
  if (s.minRankOrder <= rank.rankOrder) return true;
  return false;
}

export function isPerkEligibleForRank(p: CatalogPerk, rank?: PilotRank): boolean {
  if (!p.isEnabled || !rank) return false;
  if (p.minRankOrder > rank.rankOrder) return false;
  const isFlagshipOnly = Boolean(rank.isFlagshipOnly || rank.commandScope === 'flagship');
  if (isFlagshipOnly) {
    // Flagship-only rank equips self-scoped passives only (never AI fleet/battalion/squad auras)
    return p.scopeType === 'self';
  }
  if (p.scopeType === 'command_auxiliaries' && !rank.canPilotCommandShip) return false;
  if (p.perkCategory === 'fleet_perk' || p.scopeType === 'fleet') {
    return rank.isAdmiralTier || rank.commandScope === 'fleet';
  }
  if (p.scopeType === 'battalion') {
    return rank.commandScope === 'battalion' || rank.chainTierGroup === 'captain';
  }
  if (p.perkCategory === 'class_affinity') {
    return true;
  }
  if (p.perkCategory === 'chain_of_command') {
    return rank.isAdmiralTier || rank.commandScope === 'battalion';
  }
  return p.minRankOrder <= rank.rankOrder;
}

export function normalizeComparableField<K extends keyof PilotProfile>(
  p: PilotProfile,
  key: K
): unknown {
  if (key === 'portraitFraming') {
    const f = mergeSpriteFraming(defaultSpriteFraming(false), p.portraitFraming);
    return {
      scale: Number(f.scale.toFixed(2)),
      offsetX: Math.round(f.offsetX),
      offsetY: Math.round(f.offsetY),
      flipX: Boolean(f.flipX),
    };
  }
  if (key === 'cosmeticKitId' || key === 'cosmeticKitWireId') {
    return p[key] ?? 0;
  }
  if (key === 'backgroundAssetKey' || key === 'cardFrameColor' || key === 'cardRailColor') {
    return p[key] ?? '';
  }
  return p[key];
}

function normalizeModifiersForCompare(
  mods?: Array<{ varKey: string; op: string; value?: number; boolValue?: boolean; stringValue?: string }>
) {
  return (mods ?? []).map((m) => ({
    varKey: m.varKey,
    op: m.op,
    value: m.value ?? 0,
    boolValue: Boolean(m.boolValue),
    stringValue: m.stringValue ?? '',
  }));
}

export function isRankDraftDirty(draft: PilotRank | null, ranks: PilotRank[]): boolean {
  if (!draft) return false;
  const saved = ranks.find((r) => r.rankSlug === draft.rankSlug);
  if (!saved) return false;
  const sortedDraftLayers = [...(draft.allowedDoctrineLayers ?? [])].sort();
  const sortedSavedLayers = [...(saved.allowedDoctrineLayers ?? [])].sort();
  return (
    draft.displayName !== saved.displayName ||
    (draft.symbolKey ?? '') !== (saved.symbolKey ?? '') ||
    (draft.accentColor ?? '') !== (saved.accentColor ?? '') ||
    (draft.accentColorSecondary ?? '') !== (saved.accentColorSecondary ?? '') ||
    (draft.commandScope ?? 'self') !== (saved.commandScope ?? 'self') ||
    draft.maxPerSquad !== saved.maxPerSquad ||
    (draft.maxPerBattalion ?? null) !== (saved.maxPerBattalion ?? null) ||
    (draft.maxPerFleet ?? null) !== (saved.maxPerFleet ?? null) ||
    Boolean(draft.canPilotCommandShip) !== Boolean(saved.canPilotCommandShip) ||
    Boolean(draft.isAdmiralTier) !== Boolean(saved.isAdmiralTier) ||
    Boolean(draft.isFlagshipOnly) !== Boolean(saved.isFlagshipOnly) ||
    Boolean(draft.canEvolveInto) !== Boolean(saved.canEvolveInto) ||
    JSON.stringify(sortedDraftLayers) !== JSON.stringify(sortedSavedLayers)
  );
}

const OPTIONAL_ZERO_EXTRA_PARAM_KEYS = new Set([
  'kiteFrac',
  'escortPeelRange',
  'escortOrbitRadius',
]);

function normalizeMacroList(list?: string[] | null): string[] {
  if (!list || list.length === 0) return [];
  const unique = new Set<string>();
  for (const raw of list) {
    const trimmed = raw.trim().toLowerCase();
    if (!trimmed) continue;
    unique.add(normalizeMacroObjective(trimmed));
  }
  return Array.from(unique).sort();
}

function canonicalExtraParams(params?: Record<string, unknown> | null): string {
  if (!params) return '[]';
  const entries = Object.entries(params)
    .filter(([key, val]) => {
      if (val === undefined || val === null) return false;
      if (OPTIONAL_ZERO_EXTRA_PARAM_KEYS.has(key) && val === 0) return false;
      return true;
    })
    .sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify(entries);
}

export function isDoctrineDraftDirty(
  draft: CatalogDoctrine,
  doctrines: CatalogDoctrine[]
): boolean {
  const baseline =
    draft.doctrineId > 0
      ? doctrines.find((d) => d.doctrineId === draft.doctrineId) ?? null
      : emptyDoctrine(draft.brainLayer);
  if (!baseline) return false;
  const draftMacros = normalizeMacroList(draft.compatibleMacros);
  const baselineMacros = normalizeMacroList(baseline.compatibleMacros);
  const macrosDiffer =
    draftMacros.length !== baselineMacros.length ||
    draftMacros.some((macro, idx) => macro !== baselineMacros[idx]);
  if (macrosDiffer) return true;
  if (canonicalExtraParams(draft.extraParams) !== canonicalExtraParams(baseline.extraParams)) {
    return true;
  }
  return (
    draft.slug !== baseline.slug ||
    draft.displayName !== baseline.displayName ||
    (draft.description ?? '') !== (baseline.description ?? '') ||
    draft.brainLayer !== baseline.brainLayer ||
    draft.minRankOrder !== baseline.minRankOrder ||
    draft.aggression !== baseline.aggression ||
    draft.caution !== baseline.caution ||
    draft.cohesionWeight !== baseline.cohesionWeight ||
    draft.disengageHpPct !== baseline.disengageHpPct ||
    draft.engagementRangeMult !== baseline.engagementRangeMult ||
    draft.flankAngleDeg !== baseline.flankAngleDeg ||
    draft.spacingPx !== baseline.spacingPx ||
    draft.targetPriority !== baseline.targetPriority ||
    draft.tacticalManeuver !== baseline.tacticalManeuver ||
    draft.macroObjective !== baseline.macroObjective ||
    (draft.macroResourceTier ?? null) !== (baseline.macroResourceTier ?? null) ||
    draft.formationShape !== baseline.formationShape ||
    draft.formationPlacement !== baseline.formationPlacement ||
    Boolean(draft.isEnabled) !== Boolean(baseline.isEnabled)
  );
}

export function isSkillDraftDirty(draft: CatalogSkill, skills: CatalogSkill[]): boolean {
  const baseline =
    draft.skillId > 0
      ? skills.find((s) => s.skillId === draft.skillId) ?? null
      : emptySkill();
  if (!baseline) return false;
  return (
    draft.slug !== baseline.slug ||
    draft.displayName !== baseline.displayName ||
    (draft.description ?? '') !== (baseline.description ?? '') ||
    draft.minRankOrder !== baseline.minRankOrder ||
    draft.triggerType !== baseline.triggerType ||
    draft.scopeType !== baseline.scopeType ||
    draft.thresholdPct !== baseline.thresholdPct ||
    draft.radius !== baseline.radius ||
    draft.durationSec !== baseline.durationSec ||
    draft.cooldownSec !== baseline.cooldownSec ||
    Boolean(draft.isEnabled) !== Boolean(baseline.isEnabled) ||
    JSON.stringify(normalizeModifiersForCompare(draft.modifiers)) !==
      JSON.stringify(normalizeModifiersForCompare(baseline.modifiers))
  );
}

export function isPerkDraftDirty(draft: CatalogPerk, perks: CatalogPerk[]): boolean {
  const baseline =
    draft.perkId > 0
      ? perks.find((p) => p.perkId === draft.perkId) ?? null
      : emptyPerk();
  if (!baseline) return false;
  return (
    draft.slug !== baseline.slug ||
    draft.displayName !== baseline.displayName ||
    (draft.description ?? '') !== (baseline.description ?? '') ||
    draft.minRankOrder !== baseline.minRankOrder ||
    draft.perkCategory !== baseline.perkCategory ||
    draft.scopeType !== baseline.scopeType ||
    Boolean(draft.requiresFullChain) !== Boolean(baseline.requiresFullChain) ||
    Boolean(draft.isEnabled) !== Boolean(baseline.isEnabled) ||
    JSON.stringify(normalizeModifiersForCompare(draft.modifiers)) !==
      JSON.stringify(normalizeModifiersForCompare(baseline.modifiers))
  );
}
