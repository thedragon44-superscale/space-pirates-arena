// src/utils/pilotFleet/fleetValidator.ts
import type { PilotProfile, PilotRank } from '@/services/pilotAdminService';
import type {
  PlayerFleetPilotSlot,
  PlayerPilotCatalogResponse,
} from '@/services/pilotFleetService';
import type { SPAUnitConfig } from '@/services/spaService';
import {
  type FleetValidationResult,
  fleetSlotKey,
  getAdmiralTierCaps,
  isFlagshipPilotSlot,
  isRankCaptainEchelon,
} from './rankEchelons';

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
  let fleetCommanderCount = 0;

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
        fleetCommanderCount++;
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
    fleetCommanderCount,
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

