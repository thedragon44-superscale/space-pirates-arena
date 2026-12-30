// src/components/admin/pilotCreator/pilotCreatorRankGating.ts
// Pure rank-eligibility pruning helpers shared by rank changes and rank undo.

import type {
  PilotAdminCatalogResponse,
  PilotProfile,
  PilotRank,
} from '../../../services/pilotAdminService';
import {
  MAX_FLAGSHIP_ONLY_PERKS,
  isDoctrineEligibleForRank,
  isPerkEligibleForRank,
  isSkillEligibleForRank,
} from './pilotCreatorUtils';

export function isFlagshipOnlyRank(rank?: PilotRank | null): boolean {
  return Boolean(rank?.isFlagshipOnly || rank?.commandScope === 'flagship');
}

export interface RankLegalIdSets {
  legalDocIds: Set<number>;
  legalSkillIds: Set<number>;
  legalPerkIds: Set<number>;
}

export function buildLegalIdSetsForRank(
  catalog: PilotAdminCatalogResponse | null,
  rank?: PilotRank
): RankLegalIdSets {
  const legalDocIds = new Set(
    (catalog?.doctrines ?? [])
      .filter((d) => isDoctrineEligibleForRank(d, rank))
      .map((d) => d.doctrineId)
  );
  const legalSkillIds = new Set(
    (catalog?.skills ?? [])
      .filter((s) => isSkillEligibleForRank(s, rank))
      .map((s) => s.skillId)
  );
  const legalPerkIds = new Set(
    (catalog?.perks ?? [])
      .filter((p) => isPerkEligibleForRank(p, rank))
      .map((p) => p.perkId)
  );
  return { legalDocIds, legalSkillIds, legalPerkIds };
}

export function prunePilotDraftForRank(params: {
  prev: PilotProfile;
  source?: PilotProfile;
  nextRankSlug: string;
  nextRank?: PilotRank;
  catalog: PilotAdminCatalogResponse | null;
  capFlagshipPerks?: boolean;
}): PilotProfile {
  const { prev, source = prev, nextRankSlug, nextRank, catalog, capFlagshipPerks = true } = params;
  const allowAux = Boolean(nextRank?.canPilotCommandShip);
  const { legalDocIds, legalSkillIds, legalPerkIds } = buildLegalIdSetsForRank(catalog, nextRank);
  const isNextFlagshipOnly = isFlagshipOnlyRank(nextRank);
  const nextPerks = source.perkIds.filter((id) => legalPerkIds.has(id));

  return {
    ...prev,
    rankSlug: nextRankSlug,
    commandShipAuxCap: allowAux ? source.commandShipAuxCap : 0,
    commandShipAuxUnitClass: allowAux ? source.commandShipAuxUnitClass : '',
    doctrineIds: source.doctrineIds.filter((id) => legalDocIds.has(id)),
    skillIds: source.skillIds.filter((id) => legalSkillIds.has(id)),
    perkIds:
      capFlagshipPerks && isNextFlagshipOnly
        ? nextPerks.slice(0, MAX_FLAGSHIP_ONLY_PERKS)
        : nextPerks,
  };
}
