import {
  defaultSpriteFraming,
  mergeSpriteFraming,
} from '../../campaign/factionStyles';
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

export type DoctrineFilterKey = 'all' | 'degraded' | 'drone' | `rank:${number}`;

export type StatusBanner = { kind: 'ok' | 'err'; text: string };

export const MAX_ACTIVE_PILOT_SKILLS = 4;
export const MAX_GRAND_ADMIRAL_PERKS = 3;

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
  'base_loop',
  'formation',
  'targeting',
  'tactical',
  'macro',
];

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
    doctrineIds: [],
    skillIds: [],
    perkIds: [],
  };
}

export function emptyDoctrine(): CatalogDoctrine {
  return {
    doctrineId: 0,
    slug: '',
    displayName: '',
    description: '',
    brainLayer: 'base_loop',
    minRankOrder: 1,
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

export function isDegradedOfficerDefault(d: CatalogDoctrine): boolean {
  return Boolean(d.isEnsignDefault) && d.brainLayer !== 'base_loop';
}

export function isPersonalOrOfficerDoctrine(d: CatalogDoctrine): boolean {
  return !d.isDroneFallback && !isDegradedOfficerDefault(d);
}

/**
 * Resets cross-layer fields to neutral defaults so a pilot doctrine only dictates its own brainLayer.
 * Unpiloted class-locked drone fallbacks retain full fallback parameters.
 */
export function sanitizeDoctrineForBrainLayer(d: CatalogDoctrine): CatalogDoctrine {
  if (d.isDroneFallback) return d;
  const neutral = emptyDoctrine();
  const layer = d.brainLayer;
  return {
    ...d,
    targetPriority: layer === 'targeting' ? d.targetPriority : neutral.targetPriority,
    tacticalManeuver: layer === 'tactical' ? d.tacticalManeuver : neutral.tacticalManeuver,
    flankAngleDeg: layer === 'tactical' ? d.flankAngleDeg : neutral.flankAngleDeg,
    macroObjective: layer === 'macro' ? d.macroObjective : neutral.macroObjective,
    formationShape: layer === 'formation' ? d.formationShape : neutral.formationShape,
    formationPlacement: layer === 'formation' ? d.formationPlacement : neutral.formationPlacement,
    spacingPx: layer === 'formation' ? d.spacingPx : neutral.spacingPx,
    disengageHpPct:
      layer === 'base_loop' || layer === 'tactical' ? d.disengageHpPct : neutral.disengageHpPct,
    engagementRangeMult:
      layer === 'base_loop' || layer === 'tactical'
        ? d.engagementRangeMult
        : neutral.engagementRangeMult,
  };
}

export function formatDoctrineLayerSummary(d: CatalogDoctrine): string {
  switch (d.brainLayer) {
    case 'formation':
      return `${formatEnumLabel(d.formationShape)} · ${formatEnumLabel(d.formationPlacement)} · ${Math.round(
        d.spacingPx
      )}px`;
    case 'targeting':
      return `Target: ${formatEnumLabel(d.targetPriority)}`;
    case 'tactical':
      return `${formatEnumLabel(d.tacticalManeuver)} · Flank ${Math.round(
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
  allDoctrines: CatalogDoctrine[]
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
  if (d.isEnsignDefault && d.isDroneFallback) {
    return 'A doctrine cannot be both an Ensign Default and a Drone Fallback.';
  }
  if (d.isEnsignDefault && d.minRankOrder !== 1) {
    return 'Ensign Default doctrines must use Min Rank Order = 1.';
  }
  if (d.isEnsignDefault) {
    const conflict = allDoctrines.find(
      (other) =>
        other.isEnsignDefault &&
        other.brainLayer === d.brainLayer &&
        other.doctrineId !== d.doctrineId
    );
    if (conflict) {
      return `Brain layer "${d.brainLayer}" already has an Ensign Default (${conflict.slug}).`;
    }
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

export function isDoctrineEligibleForRank(d: CatalogDoctrine, rank?: PilotRank): boolean {
  if (!d.isEnabled || !rank) return false;
  if (rank.isFlagshipOnly || rank.commandScope === 'flagship' || rank.rankSlug === 'grand_admiral') {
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
  if (rank.isFlagshipOnly || rank.commandScope === 'flagship' || rank.rankSlug === 'grand_admiral') {
    return false;
  }
  if (s.scopeType === 'command_auxiliaries' && !rank.canPilotCommandShip) return false;
  if (s.minRankOrder <= rank.rankOrder) return true;
  return false;
}

export function isPerkEligibleForRank(p: CatalogPerk, rank?: PilotRank): boolean {
  if (!p.isEnabled || !rank) return false;
  if (p.minRankOrder > rank.rankOrder) return false;
  const isFlagshipOnly = Boolean(
    rank.isFlagshipOnly || rank.commandScope === 'flagship' || rank.rankSlug === 'grand_admiral'
  );
  if (isFlagshipOnly) {
    // Grand Admiral equips up to 3 Flagship-only passives (never AI fleet/battalion/squad auras)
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
