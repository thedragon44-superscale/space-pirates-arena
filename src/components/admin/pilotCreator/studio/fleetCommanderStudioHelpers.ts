// src/components/admin/pilotCreator/studio/fleetCommanderStudioHelpers.ts
// Pure helper utilities for FleetCommanderStudioWindow and its tab sub-components.

import type {
  FlagshipUnitOverrides,
  PilotAdminCatalogResponse,
  PilotProfile,
} from '../../../../services/pilotAdminService';
import type {
  PlayerFleetPilotSlot,
  PlayerPilotCatalogResponse,
} from '../../../../services/pilotFleetService';
import type { SPASquadComp, SPAUnitConfig } from '../../../../services/spaService';
import type { NarrativeCharacter } from '../../../../services/campaignService';
import { ALL_SQUAD_IDS } from '../../../../utils/groupingColors';
import { checkCandidatePilotForSlot } from '../../../../utils/pilotFleetValidation';
import { buildSquadsMap } from '../../../common/FleetDockCard';

export const CORE_EXPRESSION_TAGS = [
  'neutral',
  'alert',
  'smirk',
  'damaged',
  'victory',
] as const;

export function squadsArrayToMap(squads?: SPASquadComp[] | null): Record<number, SPASquadComp> {
  return buildSquadsMap(squads ?? []);
}

export function squadsMapToArray(map: Record<number, SPASquadComp>): SPASquadComp[] {
  return ALL_SQUAD_IDS.map((id) => map[id]).filter((sq): sq is SPASquadComp => Boolean(sq));
}

export function cloneSquadPilotIds(
  sq: SPASquadComp,
  overrideIndex?: number,
  nextPilotId?: number
): number[] {
  const next = Array.from({ length: sq.units.length }, (_, i) => sq.pilotIds?.[i] ?? 0);
  if (overrideIndex !== undefined && overrideIndex >= 0 && overrideIndex < next.length) {
    next[overrideIndex] = nextPilotId ?? 0;
  }
  return next;
}

export function buildFleetSlotsFromSquads(
  squadsById: Record<number, SPASquadComp>
): PlayerFleetPilotSlot[] {
  const slots: PlayerFleetPilotSlot[] = [];
  for (const sqId of ALL_SQUAD_IDS) {
    const sq = squadsById[sqId];
    if (!sq) continue;
    const battalionIndex = sqId <= 4 ? 1 : 2;
    const squadSlot = sqId <= 4 ? sqId : sqId - 4;
    sq.units.forEach((unitClass, shipIndex) => {
      const pilotId = sq.pilotIds?.[shipIndex] ?? 0;
      if (pilotId > 0) {
        slots.push({ battalionIndex, squadSlot, shipIndex, unitClass, pilotId });
      }
    });
  }
  return slots;
}

export function buildPlayerCatalogShim(
  catalog: PilotAdminCatalogResponse
): PlayerPilotCatalogResponse {
  return {
    ranks: catalog.ranks,
    doctrines: catalog.doctrines,
    skills: catalog.skills,
    perks: catalog.perks,
    pilots: catalog.pilots,
    evoEdges: catalog.evoEdges,
    ensignDefaultsByLayer: Object.fromEntries(
      catalog.doctrines.filter((d) => d.isEnsignDefault).map((d) => [d.brainLayer, d])
    ),
  };
}

export function computeAutoFillFleetPilots(params: {
  catalog: PilotAdminCatalogResponse;
  squadsById: Record<number, SPASquadComp>;
  unitsByClass: Record<string, SPAUnitConfig>;
  factionSlug: string;
  excludePilotId?: number;
}): { nextSquads: Record<number, SPASquadComp>; filled: number } {
  const { catalog, squadsById, unitsByClass, factionSlug, excludePilotId } = params;
  const validationCatalog = buildPlayerCatalogShim(catalog);

  const nextSquads: Record<number, SPASquadComp> = {};
  for (const id of ALL_SQUAD_IDS) {
    const sq = squadsById[id];
    if (sq) {
      nextSquads[id] = {
        ...sq,
        units: [...sq.units],
        pilotIds: cloneSquadPilotIds(sq),
      };
    }
  }

  const workingSlots = buildFleetSlotsFromSquads(nextSquads);
  const ranksBySlug = new Map(catalog.ranks.map((r) => [r.rankSlug, r]));
  let filled = 0;

  const targets: Array<{
    sqId: number;
    b: number;
    q: number;
    sIdx: number;
    unitClass: string;
    isCmd: boolean;
  }> = [];
  for (const sqId of ALL_SQUAD_IDS) {
    const sq = nextSquads[sqId];
    if (!sq) continue;
    const b = sqId <= 4 ? 1 : 2;
    const q = sqId <= 4 ? sqId : sqId - 4;
    sq.units.forEach((cls, sIdx) => {
      if ((sq.pilotIds?.[sIdx] ?? 0) > 0) return;
      targets.push({
        sqId,
        b,
        q,
        sIdx,
        unitClass: cls,
        isCmd: Boolean(unitsByClass[cls]?.isCommandShip),
      });
    });
  }
  targets.sort((a, b) => Number(b.isCmd) - Number(a.isCmd));

  for (const t of targets) {
    const candidates = catalog.pilots
      .filter((p) => p.isEnabled && p.pilotId !== excludePilotId)
      .map((p) => {
        const block = checkCandidatePilotForSlot(
          p,
          { battalionIndex: t.b, squadSlot: t.q, shipIndex: t.sIdx, unitClass: t.unitClass },
          workingSlots,
          validationCatalog,
          unitsByClass
        );
        if (block) return null;
        let score = 0;
        if (factionSlug && p.factionSlug === factionSlug) score += 100;
        if (p.preferredUnitClass === t.unitClass) score += 40;
        score += (ranksBySlug.get(p.rankSlug)?.rankOrder ?? 0) * 5;
        return { pilot: p, score };
      })
      .filter((x): x is { pilot: PilotProfile; score: number } => x !== null)
      .sort((a, b) => b.score - a.score);

    if (candidates.length > 0) {
      const chosen = candidates[0].pilot;
      nextSquads[t.sqId].pilotIds![t.sIdx] = chosen.pilotId;
      workingSlots.push({
        battalionIndex: t.b,
        squadSlot: t.q,
        shipIndex: t.sIdx,
        unitClass: t.unitClass,
        pilotId: chosen.pilotId,
      });
      filled++;
    }
  }

  return { nextSquads, filled };
}

export function findLinkedCharacterForPilot(
  pilot: PilotProfile,
  characters: NarrativeCharacter[]
): NarrativeCharacter | null {
  const slugNorm = pilot.slug.trim().toLowerCase();
  const nameNorm = pilot.name.trim().toLowerCase();
  if (slugNorm) {
    const bySlug = characters.find((c) => c.slug.trim().toLowerCase() === slugNorm);
    if (bySlug) return bySlug;
  }
  if (nameNorm) {
    const nameAsSlug = nameNorm.replace(/\s+/g, '_');
    const byNameSlug = characters.find((c) => c.slug.trim().toLowerCase() === nameAsSlug);
    if (byNameSlug) return byNameSlug;
    const byName = characters.find((c) => c.name.trim().toLowerCase() === nameNorm);
    if (byName) return byName;
  }
  return null;
}

export function formatNumDelta(
  base: number,
  curr: number | null | undefined,
  suffix = ''
): string | null {
  if (curr == null || Math.abs(curr - base) < 0.0001) return null;
  const diff = curr - base;
  const sign = diff > 0 ? '+' : '';
  const rounded = Math.abs(diff) >= 10 ? diff.toFixed(0) : diff.toFixed(2).replace(/\.?0+$/, '');
  return `${sign}${rounded}${suffix}`;
}

export function compactOverrides(
  base: FlagshipUnitOverrides | null | undefined,
  patch: Partial<FlagshipUnitOverrides>
): FlagshipUnitOverrides | undefined {
  const next: FlagshipUnitOverrides = { ...(base ?? {}), ...patch };
  for (const k of Object.keys(next) as Array<keyof FlagshipUnitOverrides>) {
    if (next[k] === undefined || next[k] === null) {
      delete next[k];
    }
  }
  return Object.keys(next).length > 0 ? next : undefined;
}
