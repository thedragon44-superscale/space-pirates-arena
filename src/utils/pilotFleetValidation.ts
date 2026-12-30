// src/utils/pilotFleetValidation.ts
// 100% DB-driven client-side validator & pre-match synergy evaluator for the 40-Pilot Fleet.
// Reads all caps and rules strictly from PlayerPilotCatalogResponse (spa_pilot_ranks + catalogs).
import type {
  CatalogDoctrine,
  CatalogPerk,
  CatalogSkill,
  FlagshipUnitOverrides,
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
  slotErrors: Map<string, string>; // key: `${b}-${q}-${s}` (0-0-0 for Flagship)
  admiralCountByBattalion: Record<number, number>;
  admiralFleetCount: number;
  captainCountByBattalion: Record<number, number>;
  grandAdmiralCount: number;
  assignedPilotIds: Set<number>;
}

export function isFlagshipPilotSlot(s: {
  battalionIndex: number;
  squadSlot: number;
  shipIndex: number;
}): boolean {
  return s.battalionIndex === 0 && s.squadSlot === 0 && s.shipIndex === 0;
}

export function isRankFlagshipOnly(rank?: PilotRank | null): boolean {
  if (!rank) return false;
  return Boolean(
    rank.isFlagshipOnly ||
      rank.commandScope === 'flagship' ||
      rank.rankSlug === 'grand_admiral'
  );
}

export function isRankAdmiralEchelon(rank?: PilotRank | null): boolean {
  if (!rank || isRankFlagshipOnly(rank)) return false;
  return Boolean(
    rank.commandScope === 'fleet' ||
      rank.isAdmiralTier ||
      rank.chainTierGroup === 'admiral'
  );
}

export function isRankCaptainEchelon(rank?: PilotRank | null): boolean {
  if (!rank) return false;
  return Boolean(rank.commandScope === 'battalion' || rank.chainTierGroup === 'captain');
}

export function isRankCommanderEchelon(rank?: PilotRank | null): boolean {
  if (!rank) return false;
  return Boolean(rank.commandScope === 'squad' || rank.chainTierGroup === 'commander');
}

export function isRankLieutenantEchelon(rank?: PilotRank | null): boolean {
  if (!rank) return false;
  return Boolean(
    rank.commandScope === 'squad_fallback' || rank.chainTierGroup === 'lieutenant'
  );
}

/**
 * Resolves the fleet-wide cosmetic kit override wire ID from a slotted Fleet Commander
 * in Flagship sentinel (0,0,0). Returns 0 when no Fleet Commander override is active.
 */
export function resolveFleetCosmeticOverrideKitWireId(
  slots: PlayerFleetPilotSlot[],
  catalog?: PlayerPilotCatalogResponse | null
): number {
  if (!catalog) return 0;
  const flagSlot = slots.find((s) => isFlagshipPilotSlot(s) && s.pilotId > 0);
  if (!flagSlot) return 0;
  const pilot = catalog.pilots.find((p) => p.pilotId === flagSlot.pilotId);
  if (!pilot || !pilot.isFleetCommander) return 0;
  return pilot.cosmeticKitWireId && pilot.cosmeticKitWireId > 0
    ? pilot.cosmeticKitWireId
    : 0;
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
    if (!r.isAdmiralTier || isRankFlagshipOnly(r)) continue;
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

  const assignedPilotIds = new Set<number>();
  const pilotSlotKeys = new Map<number, string[]>();
  const squadRankKeys = new Map<string, { rank: PilotRank; b: number; q: number; keys: string[] }>();
  const battRankKeys = new Map<string, { rank: PilotRank; b: number; keys: string[] }>();
  const fleetRankKeys = new Map<string, { rank: PilotRank; keys: string[] }>();
  const admSquadKeys = new Map<string, { b: number; q: number; keys: string[] }>();
  const admBattKeys: Record<number, string[]> = { 1: [], 2: [] };
  const admFleetKeys: string[] = [];
  const admBattCnt: Record<number, number> = { 1: 0, 2: 0 };
  const captBattCnt: Record<number, number> = { 1: 0, 2: 0 };
  let grandAdmiralCount = 0;

  const pushErr = (key: string, msg: string) => {
    errors.push(msg);
    if (!slotErrors.has(key)) slotErrors.set(key, msg);
  };

  if (slots.length > 41) {
    errors.push(
      `Fleet cannot exceed 41 pilot slots (40 fleet + 1 flagship; got ${slots.length}).`
    );
  }

  const seenPos = new Set<string>();
  const hasUnitsCatalog = Object.keys(units).length > 0;

  for (const slot of slots) {
    const isFlagship = isFlagshipPilotSlot(slot);
    const key = fleetSlotKey(slot.battalionIndex, slot.squadSlot, slot.shipIndex);
    const label = isFlagship
      ? 'Flagship'
      : `B${slot.battalionIndex}-S${slot.squadSlot}-Ship${slot.shipIndex + 1}`;

    if (!isFlagship) {
      if (slot.battalionIndex < 1 || slot.battalionIndex > 2) {
        pushErr(
          key,
          `${label}: Invalid battalionIndex ${slot.battalionIndex} (must be 1..2, or 0 for Flagship).`
        );
        continue;
      }
      if (slot.squadSlot < 1 || slot.squadSlot > 4) {
        pushErr(key, `${label}: Invalid squadSlot ${slot.squadSlot} (must be 1..4).`);
        continue;
      }
      if (slot.shipIndex < 0 || slot.shipIndex > 4) {
        pushErr(key, `${label}: Invalid shipIndex ${slot.shipIndex} (must be 0..4).`);
        continue;
      }
    }

    if (seenPos.has(key)) {
      pushErr(key, `Duplicate fleet position ${label}.`);
      continue;
    }
    seenPos.add(key);

    assignedPilotIds.add(slot.pilotId);

    const pList = pilotSlotKeys.get(slot.pilotId) ?? [];
    pList.push(key);
    pilotSlotKeys.set(slot.pilotId, pList);

    const unitCfg = units[slot.unitClass];
    if (hasUnitsCatalog && (!unitCfg || !unitCfg.isEnabled)) {
      pushErr(key, `${label}: Invalid or disabled hull "${slot.unitClass}".`);
      continue;
    }

    const pilot = pilotsById.get(slot.pilotId);
    if (!pilot || !pilot.isEnabled) {
      pushErr(key, `${label}: Unknown or disabled pilot #${slot.pilotId}.`);
      continue;
    }
    const rank = ranksBySlug.get(pilot.rankSlug);
    if (!rank) {
      pushErr(key, `${label}: Unknown rank "${pilot.rankSlug}".`);
      continue;
    }

    if (isFlagship) {
      if (slot.unitClass !== 'flagship') {
        pushErr(key, `Flagship slot requires chassis "flagship" (got "${slot.unitClass}").`);
      }
      if (!pilot.isFleetCommander) {
        pushErr(
          key,
          `Flagship slot requires a Fleet Commander pilot (assigned: ${pilot.name}).`
        );
      } else {
        grandAdmiralCount++;
      }
      continue;
    }

    if (!unitCfg || unitCfg.isBase || slot.unitClass === 'flagship') {
      pushErr(key, `${label}: Base or Flagship hull "${slot.unitClass}" cannot be slotted in a battalion.`);
      continue;
    }

    if (unitCfg.isCommandShip && !rank.canPilotCommandShip) {
      pushErr(
        key,
        `${label}: Command Ship "${unitCfg.displayName}" requires an Admiral pilot (assigned: ${rank.displayName}).`
      );
    }

    if (isRankCaptainEchelon(rank)) {
      captBattCnt[slot.battalionIndex] = (captBattCnt[slot.battalionIndex] ?? 0) + 1;
    }

    const srKey = `${slot.battalionIndex}-${slot.squadSlot}-${rank.rankSlug}`;
    const srEntry = squadRankKeys.get(srKey) ?? {
      rank,
      b: slot.battalionIndex,
      q: slot.squadSlot,
      keys: [],
    };
    srEntry.keys.push(key);
    squadRankKeys.set(srKey, srEntry);

    const brKey = `${slot.battalionIndex}-${rank.rankSlug}`;
    const brEntry = battRankKeys.get(brKey) ?? {
      rank,
      b: slot.battalionIndex,
      keys: [],
    };
    brEntry.keys.push(key);
    battRankKeys.set(brKey, brEntry);

    const frEntry = fleetRankKeys.get(rank.rankSlug) ?? { rank, keys: [] };
    frEntry.keys.push(key);
    fleetRankKeys.set(rank.rankSlug, frEntry);

    if (rank.isAdmiralTier) {
      const asKey = `${slot.battalionIndex}-${slot.squadSlot}`;
      const asEntry = admSquadKeys.get(asKey) ?? {
        b: slot.battalionIndex,
        q: slot.squadSlot,
        keys: [],
      };
      asEntry.keys.push(key);
      admSquadKeys.set(asKey, asEntry);
      admBattCnt[slot.battalionIndex] = (admBattCnt[slot.battalionIndex] ?? 0) + 1;
      admBattKeys[slot.battalionIndex] = [...(admBattKeys[slot.battalionIndex] ?? []), key];
      admFleetKeys.push(key);
    }
  }

  // Flag every duplicate pilot slot across all 41 slots
  for (const [pilotId, keys] of pilotSlotKeys.entries()) {
    if (keys.length > 1) {
      const msg = `Duplicate pilot #${pilotId} assigned to ${keys.length} slots.`;
      errors.push(msg);
      for (const k of keys) {
        if (!slotErrors.has(k)) slotErrors.set(k, msg);
      }
    }
  }

  // Per-squad rank caps (0 = unlimited)
  for (const { rank, b, q, keys } of squadRankKeys.values()) {
    if (rank.maxPerSquad > 0 && keys.length > rank.maxPerSquad) {
      const msg = `Max ${rank.maxPerSquad} ${rank.displayName} per squad in B${b}-S${q} (${keys.length}/${rank.maxPerSquad}).`;
      errors.push(msg);
      for (const k of keys) {
        if (!slotErrors.has(k)) slotErrors.set(k, msg);
      }
    }
  }

  // Per-battalion rank caps (null or <= 0 = unlimited)
  for (const { rank, b, keys } of battRankKeys.values()) {
    if (rank.maxPerBattalion != null && rank.maxPerBattalion > 0 && keys.length > rank.maxPerBattalion) {
      const msg = `Max ${rank.maxPerBattalion} ${rank.displayName} per Battalion ${b} (${keys.length}/${rank.maxPerBattalion}).`;
      errors.push(msg);
      for (const k of keys) {
        if (!slotErrors.has(k)) slotErrors.set(k, msg);
      }
    }
  }

  // Per-fleet rank caps (null or <= 0 = unlimited)
  for (const { rank, keys } of fleetRankKeys.values()) {
    if (rank.maxPerFleet != null && rank.maxPerFleet > 0 && keys.length > rank.maxPerFleet) {
      const msg = `Max ${rank.maxPerFleet} ${rank.displayName} per fleet (${keys.length}/${rank.maxPerFleet}).`;
      errors.push(msg);
      for (const k of keys) {
        if (!slotErrors.has(k)) slotErrors.set(k, msg);
      }
    }
  }

  // Shared AI Admiral-tier caps
  if (admCaps.squadCap > 0) {
    for (const { b, q, keys } of admSquadKeys.values()) {
      if (keys.length > admCaps.squadCap) {
        const msg = `Max ${admCaps.squadCap} Admiral per squad in B${b}-S${q}.`;
        errors.push(msg);
        for (const k of keys) {
          if (!slotErrors.has(k)) slotErrors.set(k, msg);
        }
      }
    }
  }
  if (admCaps.battalionCap > 0) {
    for (const bn of [1, 2]) {
      const keys = admBattKeys[bn] ?? [];
      if (keys.length > admCaps.battalionCap) {
        const msg = `Max ${admCaps.battalionCap} Admiral per Battalion ${bn}.`;
        errors.push(msg);
        for (const k of keys) {
          if (!slotErrors.has(k)) slotErrors.set(k, msg);
        }
      }
    }
  }
  if (admCaps.fleetCap > 0 && admFleetKeys.length > admCaps.fleetCap) {
    const msg = `Max ${admCaps.fleetCap} Admiral per fleet (${admFleetKeys.length}/${admCaps.fleetCap}).`;
    errors.push(msg);
    for (const k of admFleetKeys) {
      if (!slotErrors.has(k)) slotErrors.set(k, msg);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    slotErrors,
    admiralCountByBattalion: admBattCnt,
    admiralFleetCount: admFleetKeys.length,
    captainCountByBattalion: captBattCnt,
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

  // Fleet-wide AI echelon presence (excludes Grand Admiral Flagship sentinel)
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

export const ECHELON_DOCTRINE_ORDER = [
  'macro',
  'targeting',
  'formation',
  'tactical',
  'base_loop',
] as const;

function titleCaseSnake(val?: string): string {
  return (val || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatDoctrineCategoryName(layer?: string): string {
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
      return titleCaseSnake(layer);
  }
}

export function formatDoctrineCategoryShortTag(layer?: string): string {
  switch (layer) {
    case 'macro':
      return 'MAC';
    case 'targeting':
      return 'TGT';
    case 'formation':
      return 'FRM';
    case 'tactical':
      return 'APP';
    case 'base_loop':
      return 'BASE';
    default:
      return (layer || 'DOC').toUpperCase();
  }
}

export function formatDoctrineChoiceDetail(d: CatalogDoctrine): string {
  switch (d.brainLayer) {
    case 'macro': {
      const tier =
        d.macroObjective === 'gatekeep_resource_node'
          ? ` (T${d.macroResourceTier && d.macroResourceTier > 0 ? d.macroResourceTier : 'Any'})`
          : '';
      return `${titleCaseSnake(d.macroObjective)}${tier}`;
    }
    case 'targeting':
      return titleCaseSnake(d.targetPriority);
    case 'formation':
      return `${titleCaseSnake(d.formationShape)} · ${titleCaseSnake(d.formationPlacement)} (${Math.round(
        d.spacingPx
      )}px)`;
    case 'tactical':
      return `${titleCaseSnake(d.tacticalManeuver)} · Flank ${Math.round(
        d.flankAngleDeg
      )}°`;
    case 'base_loop':
    default:
      return d.displayName || titleCaseSnake(d.slug);
  }
}

export function formatDoctrineChoiceCompact(d: CatalogDoctrine): string {
  switch (d.brainLayer) {
    case 'macro':
      return titleCaseSnake(d.macroObjective);
    case 'targeting':
      return titleCaseSnake(d.targetPriority);
    case 'formation':
      return titleCaseSnake(d.formationShape);
    case 'tactical':
      return titleCaseSnake(d.tacticalManeuver);
    case 'base_loop':
    default:
      return d.displayName || titleCaseSnake(d.slug);
  }
}

export function sortDoctrinesByEchelon(docs: CatalogDoctrine[]): CatalogDoctrine[] {
  const rankMap = new Map<string, number>(
    ECHELON_DOCTRINE_ORDER.map((k, idx) => [k, idx])
  );
  return [...docs].sort(
    (a, b) => (rankMap.get(a.brainLayer) ?? 99) - (rankMap.get(b.brainLayer) ?? 99)
  );
}

export function formatRankEchelonScope(rank?: PilotRank | null): string {
  if (!rank) return '';
  if (rank.isFlagshipOnly || rank.commandScope === 'flagship' || rank.rankSlug === 'grand_admiral') {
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

export function formatRankEchelonRoleTag(rank?: PilotRank | null): string {
  return formatRankEchelonScope(rank);
}

export interface FleetCommanderSummary {
  overrideCount: number;
  squadCount: number;
  projLabel: string;
  thrustDeltaPct: number | null;
  dps: number | null;
  isTuned: boolean;
}

export function countFlagshipOverrides(ov?: FlagshipUnitOverrides | null): number {
  if (!ov) return 0;
  let count = 0;
  for (const val of Object.values(ov)) {
    if (val !== undefined && val !== null) count++;
  }
  return count;
}

export function summarizeFleetCommanderConfig(
  pilot: Pick<PilotProfile, 'isFleetCommander' | 'fleetCommanderConfig'>,
  stockFlagship?: SPAUnitConfig | null
): FleetCommanderSummary {
  const cfg = pilot.fleetCommanderConfig;
  const ov = cfg?.flagshipOverrides ?? null;
  const overrideCount = countFlagshipOverrides(ov);
  const squadCount = (cfg?.squads ?? []).filter((sq) => (sq.units?.length ?? 0) > 0).length;

  const effProj = (ov?.projType ?? stockFlagship?.projType ?? 'laser').toUpperCase();
  const baseSpeed = stockFlagship?.speed ?? 0;
  const effSpeed = ov?.speed ?? baseSpeed;
  const thrustDeltaPct =
    ov?.speed != null && baseSpeed > 0
      ? Math.round(((effSpeed - baseSpeed) / baseSpeed) * 100)
      : null;

  const effDmg = ov?.damagePerShot ?? stockFlagship?.damagePerShot ?? 0;
  const effCd = Math.max(1, ov?.maxCooldown ?? stockFlagship?.maxCooldown ?? 30);
  const effBurst = Math.max(
    1,
    ov?.burstCount ??
      Number(
        (stockFlagship?.extendedStats?.payloadConfig as Record<string, unknown> | undefined)
          ?.salvoCount ?? 1
      )
  );
  const effBurstGap =
    ov?.burstIntervalTicks != null
      ? ov.burstIntervalTicks / 60
      : Math.max(1 / 60, stockFlagship?.extendedStats?.burstSalvoCooldown ?? 4 / 60);
  const cycleSec = effCd / 60 + Math.max(0, effBurst - 1) * effBurstGap;
  const canFire = ov?.canFire ?? stockFlagship?.canFire ?? true;
  const dps = canFire && effDmg > 0 ? Math.round((effDmg * effBurst) / Math.max(0.05, cycleSec)) : 0;

  return {
    overrideCount,
    squadCount,
    projLabel: effProj,
    thrustDeltaPct,
    dps,
    isTuned: overrideCount > 0,
  };
}
