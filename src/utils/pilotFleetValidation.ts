// src/utils/pilotFleetValidation.ts
// 100% DB-driven client-side validator & pre-match synergy evaluator for the 40-Pilot Fleet.
// Reads all caps and rules strictly from PlayerPilotCatalogResponse (spa_pilot_ranks + catalogs).
import type {
  CatalogDoctrine,
  PilotProfile,
  PilotRank,
} from '../services/pilotAdminService';
import type {
  PlayerFleetPilotSlot,
  PlayerPilotCatalogResponse,
} from '../services/pilotFleetService';
import type { SPAUnitConfig } from '../services/spaService';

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

export interface SquadSynergySummary {
  battalionIndex: number;
  squadSlot: number;
  leaderName: string | null;
  leaderRankLabel: string | null;
  leaderPlacementPref: string;
  fullChainOfCommand: boolean;
  presentChainTiers: Set<string>;
  preferredMatches: number;
  slottedCount: number;
  layers: SquadBrainLayerStatus[];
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
  return res.slotErrors.get(targetKey) ?? res.errors[0] ?? 'Illegal pilot assignment.';
}

/**
 * Computes real-time pre-match synergy indicators for one squad:
 * preferred-class matches, 5-layer brain breakdown, leader placement pref, and Full Chain of Command.
 */
export function evaluateSquadSynergy(
  battalionIndex: number,
  squadSlot: number,
  squadSlots: PlayerFleetPilotSlot[],
  catalog: PlayerPilotCatalogResponse
): SquadSynergySummary {
  const ranksBySlug = new Map(catalog.ranks.map((r) => [r.rankSlug, r]));
  const pilotsById = new Map(catalog.pilots.map((p) => [p.pilotId, p]));
  const doctrinesById = new Map(catalog.doctrines.map((d) => [d.doctrineId, d]));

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
      for (const did of pilot.doctrineIds) {
        const d = doctrinesById.get(did);
        if (d && d.brainLayer === layer) return d;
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

  const layers: SquadBrainLayerStatus[] = [
    {
      layer: 'macro',
      label: 'Macro (ADM)',
      active: Boolean(macroOwner),
      officerName: macroOwner?.pilot.name ?? null,
      summary: macroDoc?.macroObjective ?? 'balanced_skirmish',
    },
    {
      layer: 'tactical',
      label: 'Tactical (CAPT)',
      active: Boolean(tactOwner),
      officerName: tactOwner?.pilot.name ?? null,
      summary: tactDoc?.tacticalManeuver ?? 'hold_engage',
    },
    {
      layer: 'targeting',
      label: 'Targeting (CDR)',
      active: Boolean(targOwner),
      officerName: targOwner?.pilot.name ?? null,
      summary: targDoc?.targetPriority ?? 'nearest_threat',
    },
    {
      layer: 'formation',
      label: 'Formation (LT)',
      active: Boolean(formOwner),
      officerName: formOwner?.pilot.name ?? null,
      summary: formDoc?.formationShape ?? 'none',
    },
    {
      layer: 'base_loop',
      label: 'Base Loop (ENS)',
      active: squadSlots.length > 0,
      officerName: squadSlots.length > 0 ? `${squadSlots.length} pilot(s)` : null,
      summary: 'personal_protocol',
    },
  ];

  return {
    battalionIndex,
    squadSlot,
    leaderName: leaderPilot?.name ?? null,
    leaderRankLabel: leaderRank?.abbreviation ?? null,
    leaderPlacementPref: leaderPilot?.formationPlacementPref ?? formDoc?.formationPlacement ?? 'center',
    fullChainOfCommand,
    presentChainTiers,
    preferredMatches,
    slottedCount: squadSlots.length,
    layers,
  };
}
