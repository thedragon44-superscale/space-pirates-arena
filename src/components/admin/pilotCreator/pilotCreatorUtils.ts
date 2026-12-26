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
  'balanced_skirmish',
  'economic_harvest',
  'cargo_raid',
  'base_siege',
  'home_defense',
  'escort_convoy',
  'flagship_spearhead',
  'map_control',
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
  'on_cooldown',
  'on_low_shield',
  'on_low_hull',
  'on_enemy_in_range',
  'on_ally_low_hp',
  'on_kill',
  'on_cargo_full',
  'on_squad_engaged',
  'on_spawn',
  'on_flagship_threatened',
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
    macroObjective: 'balanced_skirmish',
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

export function isDoctrineEligibleForRank(d: CatalogDoctrine, rank?: PilotRank): boolean {
  if (!d.isEnabled || !rank) return false;
  // Exclude class-locked drone fallback doctrines from pilot loadout pickers
  if (d.isDroneFallback) return false;
  // Exclude degraded non-base_loop officer fallbacks (internal runtime fallbacks when an officer dies)
  if (d.isEnsignDefault && d.brainLayer !== 'base_loop') return false;
  if (d.minRankOrder > rank.rankOrder) return false;
  return d.brainLayer === 'base_loop' || d.brainLayer === rank.brainLayer;
}

export function isSkillEligibleForRank(s: CatalogSkill, rank?: PilotRank): boolean {
  if (!s.isEnabled || !rank) return false;
  if (s.minRankOrder === rank.rankOrder) return true;
  // Allow Admiral-tier command ship ranks (e.g. Grand Admiral) to equip Admiral auxiliary deployment skills
  if (
    rank.canPilotCommandShip &&
    s.scopeType === 'command_auxiliaries' &&
    s.minRankOrder <= rank.rankOrder
  ) {
    return true;
  }
  return false;
}

export function isPerkEligibleForRank(p: CatalogPerk, rank?: PilotRank): boolean {
  if (!p.isEnabled || !rank) return false;
  if (p.minRankOrder > rank.rankOrder) return false;
  if (p.scopeType === 'command_auxiliaries' && !rank.canPilotCommandShip) return false;
  if (p.perkCategory === 'class_affinity') {
    return true;
  }
  if (p.perkCategory === 'chain_of_command') {
    return rank.isAdmiralTier;
  }
  // squad_aura, personal_passive, fleet_perk: exact rank tier match
  return p.minRankOrder === rank.rankOrder;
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
