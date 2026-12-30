// src/utils/pilotFleet/squadSynergy.ts
import type {
  CatalogDoctrine,
  CatalogPerk,
  CatalogSkill,
  PilotProfile,
  PilotRank,
  UnitStatVarMeta,
} from '@/services/pilotAdminService';
import type {
  PlayerFleetPilotSlot,
  PlayerPilotCatalogResponse,
} from '@/services/pilotFleetService';
import type { SPAUnitConfig } from '@/services/spaService';
import {
  buildUnitModifierRegistryMap,
  formatPerkModifierSummary,
} from '../unitStatModifiers';
import {
  isFlagshipPilotSlot,
  isRankAdmiralEchelon,
  isRankCaptainEchelon,
  isRankCommanderEchelon,
  isRankFlagshipOnly,
  isRankLieutenantEchelon,
} from './rankEchelons';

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
  nonPreferredCount: number;
  slottedCount: number;
  droneCount: number;
  // Echelon Readiness metadata
  macroSourceLabel: string;
  tacticalSourceLabel: string;
  squadBaseLoopLabel: string;
  isAdmiralsOwnSquad: boolean;
  hasCommanderInSquad: boolean;
  fleetAdmiralName: string | null;
  fleetPerkLinkActive: boolean;
  battalionCaptainName: string | null;
  battalionPerkActive: boolean;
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


/**
 * Computes real-time pre-match Echelon Readiness & synergy indicators for one squad:
 * Macro source (Admiral / Commander / 3-tier Base Loop), Tactical source (Commander / Captain /
 * Random LT / Base Loop), Battalion Captain perk link, Admiral fleet_perk link, fleet-wide
 * Full Chain of Command (Admiral + >=1 Captain), and PreferredUnitClass activation status.
 */
export function evaluateSquadSynergy(
  battalionIndex: number,
  squadSlot: number,
  squadSlots: PlayerFleetPilotSlot[],
  catalog: PlayerPilotCatalogResponse,
  totalDockedUnits?: number,
  units?: Record<string, SPAUnitConfig>,
  allFleetSlots?: PlayerFleetPilotSlot[]
): SquadSynergySummary {
  const ranksBySlug = new Map(catalog.ranks.map((r) => [r.rankSlug, r]));
  const pilotsById = new Map(catalog.pilots.map((p) => [p.pilotId, p]));
  const doctrinesById = new Map(catalog.doctrines.map((d) => [d.doctrineId, d]));
  const skillsById = new Map<number, CatalogSkill>(catalog.skills.map((s) => [s.skillId, s]));
  const perksById = new Map<number, CatalogPerk>(catalog.perks.map((p) => [p.perkId, p]));

  const fleetPool = allFleetSlots && allFleetSlots.length > 0 ? allFleetSlots : squadSlots;

  // Fleet-wide AI echelon presence (excludes Fleet Commander Flagship sentinel)
  let fleetAdmiral: { pilot: PilotProfile; slot: PlayerFleetPilotSlot } | null = null;
  let anyFleetCaptain = false;
  let battalionCaptain: { pilot: PilotProfile; slot: PlayerFleetPilotSlot } | null = null;

  for (const fs of fleetPool) {
    if (isFlagshipPilotSlot(fs)) continue;
    const p = pilotsById.get(fs.pilotId);
    if (!p) continue;
    const r = ranksBySlug.get(p.rankSlug);
    if (!r || isRankFlagshipOnly(r)) continue;
    if (isRankAdmiralEchelon(r) && !fleetAdmiral) {
      fleetAdmiral = { pilot: p, slot: fs };
    } else if (isRankCaptainEchelon(r)) {
      anyFleetCaptain = true;
      if (fs.battalionIndex === battalionIndex && !battalionCaptain) {
        battalionCaptain = { pilot: p, slot: fs };
      }
    }
  }

  const fullChainOfCommand = Boolean(fleetAdmiral && anyFleetCaptain);

  // Squad-level officers & composition
  const presentChainTiers = new Set<string>();
  let preferredMatches = 0;
  let nonPreferredCount = 0;
  let leaderPilot: PilotProfile | null = null;
  let leaderRank: PilotRank | null = null;

  let squadAdmiral: PilotProfile | null = null;
  let squadCommander: PilotProfile | null = null;
  let squadCaptain: PilotProfile | null = null;
  const squadLieutenants: PilotProfile[] = [];

  for (const s of squadSlots) {
    const pilot = pilotsById.get(s.pilotId);
    if (!pilot) continue;
    const rank = ranksBySlug.get(pilot.rankSlug);
    if (!rank) continue;

    presentChainTiers.add(rank.chainTierGroup);
    if (pilot.preferredUnitClass && pilot.preferredUnitClass === s.unitClass) {
      preferredMatches++;
    } else if (pilot.preferredUnitClass) {
      nonPreferredCount++;
    }
    if (!leaderRank || rank.rankOrder > leaderRank.rankOrder) {
      leaderPilot = pilot;
      leaderRank = rank;
    }

    if (isRankAdmiralEchelon(rank) && !squadAdmiral) {
      squadAdmiral = pilot;
    } else if (isRankCommanderEchelon(rank) && !squadCommander) {
      squadCommander = pilot;
    } else if (isRankCaptainEchelon(rank) && !squadCaptain) {
      squadCaptain = pilot;
    } else if (isRankLieutenantEchelon(rank)) {
      squadLieutenants.push(pilot);
    }
  }

  // Resolve 3-tier Squad-Cohesive Base Loop label from docked squad hulls (Harvester > Repair > Skirmish)
  let hasHarvesterHull = false;
  let hasRepairHull = false;
  for (const s of squadSlots) {
    const cfg = units?.[s.unitClass];
    if (!cfg) continue;
    if (cfg.isHarvester) hasHarvesterHull = true;
    else if (cfg.healRatePerSec > 0 && !cfg.isCommandShip && !cfg.isBase) hasRepairHull = true;
  }
  const squadBaseLoopSlug = hasHarvesterHull
    ? 'harvester_loop'
    : hasRepairHull
    ? 'repair_loop'
    : 'skirmish_nearest';
  const squadBaseLoopLabel = hasHarvesterHull
    ? 'Harvester Loop'
    : hasRepairHull
    ? 'Repair Loop'
    : 'Skirmish Nearest';
  const squadBaseLoopDoc =
    catalog.doctrines.find((d) => d.slug === squadBaseLoopSlug) ??
    catalog.ensignDefaultsByLayer['base_loop'];

  const pickDoc = (
    pilot: PilotProfile | null | undefined,
    layer: string,
    fallback?: CatalogDoctrine
  ): CatalogDoctrine | undefined => {
    if (pilot) {
      for (const did of pilot.doctrineIds ?? []) {
        const d = doctrinesById.get(did);
        if (d && !d.isDroneFallback && d.brainLayer === layer) return d;
      }
    }
    return fallback ?? catalog.ensignDefaultsByLayer[layer];
  };

  // A. Macro Source: Admiral (own squad) -> Commander -> Squad-Cohesive Base Loop
  const macroOwner = squadAdmiral ?? squadCommander ?? null;
  const macroSourceLabel = squadAdmiral
    ? `Admiral (${squadAdmiral.name})`
    : squadCommander
    ? `Commander (${squadCommander.name})`
    : `Base Loop (${squadBaseLoopLabel})`;
  const macroDoc = pickDoc(macroOwner, 'macro', squadBaseLoopDoc);

  // B. Tactical Source: Commander -> Captain fallback -> Random LT fallback -> Base Loop
  const tacticalOwner =
    squadCommander ?? squadCaptain ?? (squadLieutenants.length > 0 ? squadLieutenants[0] : null);
  const tacticalSourceLabel = squadCommander
    ? `Commander (${squadCommander.name})`
    : squadCaptain
    ? `Captain Fallback (${squadCaptain.name})`
    : squadLieutenants.length > 0
    ? squadLieutenants.length > 1
      ? `Random LT Fallback (${squadLieutenants.length} LTs)`
      : `LT Fallback (${squadLieutenants[0].name})`
    : `Base Loop (${squadBaseLoopLabel})`;

  const formDoc = tacticalOwner ? pickDoc(tacticalOwner, 'formation') : undefined;
  const targDoc = pickDoc(tacticalOwner, 'targeting', squadBaseLoopDoc);
  const tactDoc = pickDoc(tacticalOwner, 'tactical', squadBaseLoopDoc);

  const isAdmiralsOwnSquad = Boolean(squadAdmiral);
  const hasCommanderInSquad = Boolean(squadCommander);
  const fleetAdmiralPrefMatched = Boolean(
    fleetAdmiral &&
      fleetAdmiral.pilot.preferredUnitClass &&
      fleetAdmiral.pilot.preferredUnitClass === fleetAdmiral.slot.unitClass
  );
  const battalionCaptainPrefMatched = Boolean(
    battalionCaptain &&
      battalionCaptain.pilot.preferredUnitClass &&
      battalionCaptain.pilot.preferredUnitClass === battalionCaptain.slot.unitClass
  );
  const fleetPerkLinkActive = Boolean(
    fleetAdmiral && fleetAdmiralPrefMatched && hasCommanderInSquad
  );
  const battalionPerkActive = Boolean(
    battalionCaptain &&
      battalionCaptainPrefMatched &&
      !isAdmiralsOwnSquad &&
      squadSlots.length > 0
  );

  // Collect emergent squad perks, active skills & Admiral aux (PreferredUnitClass-gated!)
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
    // PreferredUnitClass gate: all Skills & Perks activate ONLY when flying PreferredUnitClass
    if (prefMatched) {
      for (const pkId of pilot.perkIds ?? []) {
        const pk = perksById.get(pkId);
        if (!pk || !pk.isEnabled) continue;
        if (pk.perkCategory === 'fleet_perk' || pk.scopeType === 'fleet') continue;
        if (isAdmiralsOwnSquad && pk.scopeType === 'battalion') continue;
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

    const totalAuxCap = Math.max(0, (pilot.commandShipAuxCap || 0) + auxBonus);
    if ((rank?.isAdmiralTier || rank?.canPilotCommandShip) && isCommandHull && totalAuxCap > 0) {
      auxSummaries.push({
        pilotName: pilot.name,
        count: totalAuxCap,
        unitClass: pilot.commandShipAuxUnitClass || 'auxiliary',
      });
    }
  }

  const droneCount =
    totalDockedUnits !== undefined ? Math.max(0, totalDockedUnits - squadSlots.length) : 0;

  const layers: SquadBrainLayerStatus[] = [
    {
      layer: 'macro',
      label: 'Macro',
      active: Boolean(macroOwner),
      officerName: macroOwner?.name ?? null,
      summary: macroDoc?.macroObjective ?? 'combat_skirmish',
    },
    {
      layer: 'targeting',
      label: 'Targeting',
      active: Boolean(tacticalOwner),
      officerName: tacticalOwner?.name ?? null,
      summary: targDoc?.targetPriority ?? 'nearest_threat',
    },
    {
      layer: 'formation',
      label: 'Formation',
      active: Boolean(tacticalOwner && formDoc && formDoc.formationShape !== 'none'),
      officerName: tacticalOwner?.name ?? null,
      summary: formDoc?.formationShape ?? 'none',
    },
    {
      layer: 'tactical',
      label: 'Approach Tactic',
      active: Boolean(tacticalOwner),
      officerName: tacticalOwner?.name ?? null,
      summary: tactDoc?.tacticalManeuver ?? 'hold_engage',
    },
    {
      layer: 'base_loop',
      label: 'Base Loop',
      active: squadSlots.length > 0,
      officerName: squadSlots.length > 0 ? `${squadSlots.length} pilot(s)` : null,
      summary: squadBaseLoopSlug,
    },
  ];

  const effLeaderPlacement =
    leaderPilot?.formationPlacementPref &&
    !(
      leaderPilot.formationPlacementPref === 'center' &&
      tacticalOwner &&
      formDoc?.formationPlacement &&
      formDoc.formationPlacement !== 'center'
    )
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
    nonPreferredCount,
    slottedCount: squadSlots.length,
    droneCount,
    macroSourceLabel,
    tacticalSourceLabel,
    squadBaseLoopLabel,
    isAdmiralsOwnSquad,
    hasCommanderInSquad,
    fleetAdmiralName: fleetAdmiral?.pilot.name ?? null,
    fleetPerkLinkActive,
    battalionCaptainName: battalionCaptain?.pilot.name ?? null,
    battalionPerkActive,
    layers,
    activeAffinityEffects,
    activeSquadAuras,
    activeChainPerks,
    activeSkills,
    auxSummaries,
  };
}

