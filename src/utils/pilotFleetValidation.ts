// src/utils/pilotFleetValidation.ts
// 100% DB-driven client-side validator & pre-match synergy evaluator for the 40-Pilot Fleet.
// Reads all caps and rules strictly from PlayerPilotCatalogResponse (spa_pilot_ranks + catalogs).
import type {
  CatalogDoctrine,
  CatalogPerk,
  CatalogSkill,
  PilotProfile,
  PilotRank,
  UnitStatVarMeta,
} from '../services/pilotAdminService';
import type {
  PlayerFleetPilotSlot,
  PlayerPilotCatalogResponse,
} from '../services/pilotFleetService';
import type { SPAUnitConfig } from '../services/spaService';
import {
  buildUnitModifierRegistryMap,
  formatPerkModifierSummary,
} from './unitStatModifiers';

export interface FleetValidationResult {
  valid: boolean;
  errors: string[];
  slotErrors: Map<string, string>; // key: `${b}-${q}-${s}`
  admiralCountByBattalion: Record<number, number>;
  grandAdmiralCount: number;
  assignedPilotIds: Set<number>;
}

export interface SquadBrainLayerStatus {
  layer: 'base_loop' | 'formation' | 'targeting' | 'tactical' | 'macro';
  label: string;
  active: boolean;
  officerName: string | null;
  summary: string;
}

export interface EmergentPerkEffect {
  sourceName: string;
  perkName: string;
  statSummary: string;
  category: CatalogPerk['perkCategory'];
  unitClass?: string;
}

export interface EmergentSkillSummary {
  pilotName: string;
  skillName: string;
  cooldownSec: number;
  scopeType: string;
}

export interface EmergentAuxSummary {
  pilotName: string;
  count: number;
  unitClass: string;
}

export interface SquadSynergySummary {
  battalionIndex: number;
  squadSlot: number;
  leaderName: string | null;
  leaderRankLabel: string | null;
  leaderRankSlug: string | null;
  leaderSymbolKey: string | null;
  leaderAccentColor: string | null;
  leaderPlacementPref: string;
  fullChainOfCommand: boolean;
  presentChainTiers: Set<string>;
  preferredMatches: number;
  slottedCount: number;
  droneCount: number;
  layers: SquadBrainLayerStatus[];
  activeAffinityEffects: EmergentPerkEffect[];
  activeSquadAuras: EmergentPerkEffect[];
  activeChainPerks: EmergentPerkEffect[];
  activeSkills: EmergentSkillSummary[];
  auxSummaries: EmergentAuxSummary[];
}

export function formatPerkStatSummary(
  perk: CatalogPerk,
  registryMap?: Map<string, UnitStatVarMeta>
): string {
  return formatPerkModifierSummary(perk, registryMap, 2);
}

function formatDroneFallbackName(displayName: string): string {
  return displayName.replace(/^drone:\s*/i, '').trim() || displayName.trim();
}

/**
 * Resolves the class-locked drone fallback base_loop display label for a unit hull
 * (e.g. "Drone fallback: Sniper Standoff"), returning null if unset or unavailable.
 */
export function resolveDroneFallbackLabel(
  unitClass: string,
  units?: Record<string, SPAUnitConfig>,
  catalog?: PlayerPilotCatalogResponse
): string | null {
  const slug = units?.[unitClass]?.defaultBaseLoopSlug?.trim();
  if (!slug || !catalog) return null;
  const doc =
    catalog.droneFallbacksBySlug?.[slug] ??
    catalog.doctrines.find((d) => d.slug === slug);
  if (!doc?.displayName) return null;
  return `Drone fallback: ${formatDroneFallbackName(doc.displayName)}`;
}

/**
 * Resolves a concise squad-level drone fallback label for unpiloted hulls in a squad,
 * falling back to "Base drone protocol" when no class-locked fallback metadata is present.
 */
export function resolveSquadDroneFallbackSummary(
  squadUnits: string[],
  pilotIds: number[] | undefined,
  units?: Record<string, SPAUnitConfig>,
  catalog?: PlayerPilotCatalogResponse
): string {
  if (!catalog || !units) return 'Base drone protocol';
  const names: string[] = [];
  const seen = new Set<string>();
  squadUnits.forEach((cls, idx) => {
    if ((pilotIds?.[idx] ?? 0) > 0) return;
    const slug = units[cls]?.defaultBaseLoopSlug?.trim();
    if (!slug) return;
    const doc =
      catalog.droneFallbacksBySlug?.[slug] ??
      catalog.doctrines.find((d) => d.slug === slug);
    if (!doc?.displayName) return;
    const shortName = formatDroneFallbackName(doc.displayName);
    if (shortName && !seen.has(shortName)) {
      seen.add(shortName);
      names.push(shortName);
    }
  });
  if (names.length === 0) return 'Base drone protocol';
  return `Drone fallback: ${names.join(' / ')}`;
}

export function fleetSlotKey(b: number, q: number, s: number): string {
  return `${b}-${q}-${s}`;
}

export function getAdmiralTierCaps(ranks: PilotRank[]): {
  squadCap: number;
  battalionCap: number;
  fleetCap: number;
} {
  let squadCap = 0;
  let battalionCap = 0;
  let fleetCap = 0;
  for (const r of ranks) {
    if (!r.isAdmiralTier) continue;
    if (r.maxPerSquad > squadCap) squadCap = r.maxPerSquad;
    if (r.maxPerBattalion && r.maxPerBattalion > battalionCap) battalionCap = r.maxPerBattalion;
    if (r.maxPerFleet && r.maxPerFleet > fleetCap) fleetCap = r.maxPerFleet;
  }
  return { squadCap, battalionCap, fleetCap };
}

export function validateFleetPilots(
  slots: PlayerFleetPilotSlot[],
  catalog: PlayerPilotCatalogResponse,
  units: Record<string, SPAUnitConfig>
): FleetValidationResult {
  const errors: string[] = [];
  const slotErrors = new Map<string, string>();
  const ranksBySlug = new Map(catalog.ranks.map((r) => [r.rankSlug, r]));
  const pilotsById = new Map(catalog.pilots.map((p) => [p.pilotId, p]));
  const admCaps = getAdmiralTierCaps(catalog.ranks);

  const seenPilot = new Map<number, string>();
  const assignedPilotIds = new Set<number>();
  const squadRankCnt = new Map<string, number>();
  const battRankCnt = new Map<string, number>();
  const fleetRankCnt = new Map<string, number>();
  const admSquadCnt = new Map<string, number>();
  const admBattCnt: Record<number, number> = { 1: 0, 2: 0 };
  let admFleetCnt = 0;
  let grandAdmiralCount = 0;

  const pushErr = (key: string, msg: string) => {
    errors.push(msg);
    if (!slotErrors.has(key)) slotErrors.set(key, msg);
  };

  for (const slot of slots) {
    const key = fleetSlotKey(slot.battalionIndex, slot.squadSlot, slot.shipIndex);
    const label = `B${slot.battalionIndex}-S${slot.squadSlot}-Ship${slot.shipIndex + 1}`;
    assignedPilotIds.add(slot.pilotId);

    const prevLoc = seenPilot.get(slot.pilotId);
    if (prevLoc) {
      pushErr(key, `${label}: Duplicate pilot #${slot.pilotId} (already assigned at ${prevLoc}).`);
    } else {
      seenPilot.set(slot.pilotId, label);
    }

    const pilot = pilotsById.get(slot.pilotId);
    if (!pilot) {
      pushErr(key, `${label}: Unknown or disabled pilot #${slot.pilotId}.`);
      continue;
    }
    const rank = ranksBySlug.get(pilot.rankSlug);
    if (!rank) {
      pushErr(key, `${label}: Unknown rank "${pilot.rankSlug}".`);
      continue;
    }

    const unitCfg = units[slot.unitClass];
    if (!unitCfg || unitCfg.isBase) {
      pushErr(key, `${label}: Invalid chassis "${slot.unitClass}".`);
      continue;
    }

    if (unitCfg.isCommandShip && !rank.canPilotCommandShip) {
      pushErr(
        key,
        `${label}: Command Ship "${unitCfg.displayName}" requires an Admiral-tier pilot (assigned: ${rank.displayName}).`
      );
    }

    const srKey = `${slot.battalionIndex}-${slot.squadSlot}-${rank.rankSlug}`;
    const nextSr = (squadRankCnt.get(srKey) ?? 0) + 1;
    squadRankCnt.set(srKey, nextSr);
    if (nextSr > rank.maxPerSquad) {
      pushErr(
        key,
        `${label}: Max ${rank.maxPerSquad} ${rank.displayName} per squad exceeded.`
      );
    }

    const brKey = `${slot.battalionIndex}-${rank.rankSlug}`;
    const nextBr = (battRankCnt.get(brKey) ?? 0) + 1;
    battRankCnt.set(brKey, nextBr);
    if (rank.maxPerBattalion != null && nextBr > rank.maxPerBattalion) {
      pushErr(
        key,
        `${label}: Max ${rank.maxPerBattalion} ${rank.displayName} per Battalion ${slot.battalionIndex} exceeded.`
      );
    }

    const nextFr = (fleetRankCnt.get(rank.rankSlug) ?? 0) + 1;
    fleetRankCnt.set(rank.rankSlug, nextFr);
    if (rank.maxPerFleet != null && nextFr > rank.maxPerFleet) {
      pushErr(
        key,
        `${label}: Max ${rank.maxPerFleet} ${rank.displayName} per fleet exceeded.`
      );
    }

    if (rank.rankSlug === 'grand_admiral') {
      grandAdmiralCount++;
    }

    if (rank.isAdmiralTier) {
      const asKey = `${slot.battalionIndex}-${slot.squadSlot}`;
      const nextAs = (admSquadCnt.get(asKey) ?? 0) + 1;
      admSquadCnt.set(asKey, nextAs);
      if (admCaps.squadCap > 0 && nextAs > admCaps.squadCap) {
        pushErr(key, `${label}: Max ${admCaps.squadCap} Admiral-tier pilot per squad.`);
      }
      admBattCnt[slot.battalionIndex] = (admBattCnt[slot.battalionIndex] ?? 0) + 1;
      if (admCaps.battalionCap > 0 && admBattCnt[slot.battalionIndex] > admCaps.battalionCap) {
        pushErr(
          key,
          `${label}: Max ${admCaps.battalionCap} Admiral-tier pilot per Battalion ${slot.battalionIndex}.`
        );
      }
      admFleetCnt++;
      if (admCaps.fleetCap > 0 && admFleetCnt > admCaps.fleetCap) {
        pushErr(key, `${label}: Max ${admCaps.fleetCap} Admiral-tier pilots per fleet.`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    slotErrors,
    admiralCountByBattalion: admBattCnt,
    grandAdmiralCount,
    assignedPilotIds,
  };
}

/**
 * Checks whether assigning `candidatePilot` into `(b, q, s)` with `unitClass` would be legal
 * given the other currently assigned fleet slots. Returns `null` if legal, or the blocking reason.
 */
export function checkCandidatePilotForSlot(
  candidatePilot: PilotProfile,
  target: { battalionIndex: number; squadSlot: number; shipIndex: number; unitClass: string },
  currentSlots: PlayerFleetPilotSlot[],
  catalog: PlayerPilotCatalogResponse,
  units: Record<string, SPAUnitConfig>
): string | null {
  const withoutTarget = currentSlots.filter(
    (s) =>
      !(
        s.battalionIndex === target.battalionIndex &&
        s.squadSlot === target.squadSlot &&
        s.shipIndex === target.shipIndex
      )
  );
  const trial: PlayerFleetPilotSlot[] = [
    ...withoutTarget,
    {
      battalionIndex: target.battalionIndex,
      squadSlot: target.squadSlot,
      shipIndex: target.shipIndex,
      unitClass: target.unitClass,
      pilotId: candidatePilot.pilotId,
    },
  ];
  const res = validateFleetPilots(trial, catalog, units);
  if (res.valid) return null;
  const targetKey = fleetSlotKey(target.battalionIndex, target.squadSlot, target.shipIndex);
  return res.slotErrors.get(targetKey) ?? null;
}

/**
 * Computes real-time pre-match synergy indicators for one squad:
 * preferred-class matches, 5-layer brain breakdown, leader placement pref, and Full Chain of Command.
 */
export function evaluateSquadSynergy(
  battalionIndex: number,
  squadSlot: number,
  squadSlots: PlayerFleetPilotSlot[],
  catalog: PlayerPilotCatalogResponse,
  totalDockedUnits?: number,
  units?: Record<string, SPAUnitConfig>
): SquadSynergySummary {
  const ranksBySlug = new Map(catalog.ranks.map((r) => [r.rankSlug, r]));
  const pilotsById = new Map(catalog.pilots.map((p) => [p.pilotId, p]));
  const doctrinesById = new Map(catalog.doctrines.map((d) => [d.doctrineId, d]));
  const skillsById = new Map<number, CatalogSkill>(catalog.skills.map((s) => [s.skillId, s]));
  const perksById = new Map<number, CatalogPerk>(catalog.perks.map((p) => [p.perkId, p]));

  const presentChainTiers = new Set<string>();
  let preferredMatches = 0;
  let leaderPilot: PilotProfile | null = null;
  let leaderRank: PilotRank | null = null;

  const layerOwners: Partial<Record<'formation' | 'targeting' | 'tactical' | 'macro', { pilot: PilotProfile; rank: PilotRank }>> = {};

  for (const s of squadSlots) {
    const pilot = pilotsById.get(s.pilotId);
    if (!pilot) continue;
    const rank = ranksBySlug.get(pilot.rankSlug);
    if (!rank) continue;

    presentChainTiers.add(rank.chainTierGroup);
    if (pilot.preferredUnitClass && pilot.preferredUnitClass === s.unitClass) {
      preferredMatches++;
    }
    if (!leaderRank || rank.rankOrder > leaderRank.rankOrder) {
      leaderPilot = pilot;
      leaderRank = rank;
    }

    if (
      rank.brainLayer === 'formation' ||
      rank.brainLayer === 'targeting' ||
      rank.brainLayer === 'tactical' ||
      rank.brainLayer === 'macro'
    ) {
      const prev = layerOwners[rank.brainLayer];
      if (!prev || rank.rankOrder > prev.rank.rankOrder) {
        layerOwners[rank.brainLayer] = { pilot, rank };
      }
    }
  }

  const pickDoc = (pilot: PilotProfile | undefined, layer: string): CatalogDoctrine | undefined => {
    if (pilot) {
      for (const did of pilot.doctrineIds ?? []) {
        const d = doctrinesById.get(did);
        if (d && !d.isDroneFallback && d.brainLayer === layer) return d;
      }
    }
    return catalog.ensignDefaultsByLayer[layer];
  };

  const formOwner = layerOwners.formation;
  const targOwner = layerOwners.targeting;
  const tactOwner = layerOwners.tactical;
  const macroOwner = layerOwners.macro;

  const formDoc = pickDoc(formOwner?.pilot, 'formation');
  const targDoc = pickDoc(targOwner?.pilot, 'targeting');
  const tactDoc = pickDoc(tactOwner?.pilot, 'tactical');
  const macroDoc = pickDoc(macroOwner?.pilot, 'macro');

  const fullChainOfCommand =
    presentChainTiers.has('ensign') &&
    presentChainTiers.has('lieutenant') &&
    presentChainTiers.has('commander') &&
    presentChainTiers.has('captain') &&
    presentChainTiers.has('admiral');

  // Collect emergent squad perks (affinities, squad auras, 5/5 chain), active skills & Admiral aux
  const unitModRegistryMap = buildUnitModifierRegistryMap(catalog.unitModifierRegistry);
  const activeAffinityEffects: EmergentPerkEffect[] = [];
  const activeSquadAuras: EmergentPerkEffect[] = [];
  const activeChainPerks: EmergentPerkEffect[] = [];
  const activeSkills: EmergentSkillSummary[] = [];
  const auxSummaries: EmergentAuxSummary[] = [];

  for (const s of squadSlots) {
    const pilot = pilotsById.get(s.pilotId);
    if (!pilot) continue;
    const rank = ranksBySlug.get(pilot.rankSlug);
    const prefMatched = Boolean(pilot.preferredUnitClass && pilot.preferredUnitClass === s.unitClass);
    const isCommandHull = units ? Boolean(units[s.unitClass]?.isCommandShip) : true;

    let auxBonus = 0;
    for (const pkId of pilot.perkIds ?? []) {
      const pk = perksById.get(pkId);
      if (!pk || !pk.isEnabled) continue;
      if (pk.perkCategory === 'fleet_perk' || pk.scopeType === 'fleet') continue;
      if (pk.requiresPreferredClass && !prefMatched) continue;
      if (pk.requiresFullChain && !fullChainOfCommand) continue;
      for (const m of pk.modifiers ?? []) {
        if (m.varKey === 'special.auxCapAdd' && typeof m.value === 'number') {
          auxBonus += Math.round(m.value);
        }
      }
      if ((!pk.modifiers || pk.modifiers.length === 0) && pk.statKey === 'aux_cap_add') {
        auxBonus += Math.round(pk.modifierValue);
      }

      const entry: EmergentPerkEffect = {
        sourceName: pilot.name,
        perkName: pk.displayName,
        statSummary: formatPerkStatSummary(pk, unitModRegistryMap),
        category: pk.perkCategory,
        unitClass: s.unitClass,
      };

      if (pk.perkCategory === 'class_affinity' || pk.perkCategory === 'personal_passive') {
        activeAffinityEffects.push(entry);
      } else if (pk.perkCategory === 'squad_aura') {
        activeSquadAuras.push(entry);
      } else if (pk.perkCategory === 'chain_of_command' && fullChainOfCommand) {
        activeChainPerks.push(entry);
      }
    }

    const totalAuxCap = Math.max(0, (pilot.commandShipAuxCap || 0) + auxBonus);
    if ((rank?.isAdmiralTier || rank?.canPilotCommandShip) && isCommandHull && totalAuxCap > 0) {
      auxSummaries.push({
        pilotName: pilot.name,
        count: totalAuxCap,
        unitClass: pilot.commandShipAuxUnitClass || 'auxiliary',
      });
    }

    for (const skId of pilot.skillIds ?? []) {
      const sk = skillsById.get(skId);
      if (!sk || !sk.isEnabled) continue;
      activeSkills.push({
        pilotName: pilot.name,
        skillName: sk.displayName,
        cooldownSec: sk.cooldownSec,
        scopeType: sk.scopeType,
      });
    }
  }

  // Mirror backend HydrateSquadBrain: when officer layers are degraded, reflect leader's custom base_loop
  let customBaseDoc: CatalogDoctrine | undefined;
  if (leaderPilot) {
    for (const did of leaderPilot.doctrineIds ?? []) {
      const d = doctrinesById.get(did);
      if (d && d.isEnabled && d.brainLayer === 'base_loop' && !d.isEnsignDefault && !d.isDroneFallback) {
        customBaseDoc = d;
        break;
      }
    }
  }

  const droneCount =
    totalDockedUnits !== undefined ? Math.max(0, totalDockedUnits - squadSlots.length) : 0;

  const effMacroSummary =
    macroOwner?.pilot ? macroDoc?.macroObjective : (customBaseDoc?.macroObjective || macroDoc?.macroObjective);
  const effTactSummary =
    tactOwner?.pilot ? tactDoc?.tacticalManeuver : (customBaseDoc?.tacticalManeuver || tactDoc?.tacticalManeuver);
  const effTargSummary =
    targOwner?.pilot ? targDoc?.targetPriority : (customBaseDoc?.targetPriority || targDoc?.targetPriority);

  const layers: SquadBrainLayerStatus[] = [
    {
      layer: 'macro',
      label: 'Macro',
      active: Boolean(macroOwner),
      officerName: macroOwner?.pilot.name ?? null,
      summary: effMacroSummary ?? 'balanced_skirmish',
    },
    {
      layer: 'tactical',
      label: 'Tactical',
      active: Boolean(tactOwner),
      officerName: tactOwner?.pilot.name ?? null,
      summary: effTactSummary ?? 'hold_engage',
    },
    {
      layer: 'targeting',
      label: 'Targeting',
      active: Boolean(targOwner),
      officerName: targOwner?.pilot.name ?? null,
      summary: effTargSummary ?? 'nearest_threat',
    },
    {
      layer: 'formation',
      label: 'Formation',
      active: Boolean(formOwner),
      officerName: formOwner?.pilot.name ?? null,
      summary: formDoc?.formationShape ?? 'none',
    },
    {
      layer: 'base_loop',
      label: 'Base Loop',
      active: squadSlots.length > 0,
      officerName: squadSlots.length > 0 ? `${squadSlots.length} pilot(s)` : null,
      summary: droneCount > 0 && squadSlots.length === 0 ? 'drone_protocol' : 'personal_protocol',
    },
  ];

  const effLeaderPlacement =
    leaderPilot?.formationPlacementPref &&
    !(leaderPilot.formationPlacementPref === 'center' && formOwner && formDoc?.formationPlacement && formDoc.formationPlacement !== 'center')
      ? leaderPilot.formationPlacementPref
      : (formDoc?.formationPlacement ?? 'center');

  return {
    battalionIndex,
    squadSlot,
    leaderName: leaderPilot?.name ?? null,
    leaderRankLabel: leaderRank?.abbreviation ?? null,
    leaderRankSlug: leaderRank?.rankSlug ?? null,
    leaderSymbolKey: leaderRank?.symbolKey ?? null,
    leaderAccentColor: leaderRank?.accentColor ?? null,
    leaderPlacementPref: effLeaderPlacement,
    fullChainOfCommand,
    presentChainTiers,
    preferredMatches,
    slottedCount: squadSlots.length,
    droneCount,
    layers,
    activeAffinityEffects,
    activeSquadAuras,
    activeChainPerks,
    activeSkills,
    auxSummaries,
  };
}
