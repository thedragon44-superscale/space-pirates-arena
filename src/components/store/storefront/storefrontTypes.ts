// src/components/store/storefront/storefrontTypes.ts
import type {
  CatalogDoctrine,
  CatalogPerk,
  CatalogSkill,
  PilotProfile,
  PilotRank,
} from '../../../services/pilotAdminService';
import type { PlayerPilotCatalogResponse } from '../../../services/pilotFleetService';
import type { LoreNation } from '../../../services/spaService';
import { buildUnitModifierRegistryMap } from '../../../utils/unitStatModifiers';

export type StoreFilterTab = 'all' | 'pilot_pack' | 'pilot' | 'unopened_packs';

export interface PilotLookupMaps {
  pilotsById: Map<number, PilotProfile>;
  ranksBySlug: Map<string, PilotRank>;
  factionsByKey: Map<string, LoreNation>;
  doctrinesById: Map<number, CatalogDoctrine>;
  skillsById: Map<number, CatalogSkill>;
  perksById: Map<number, CatalogPerk>;
  unitModifierRegistryMap: ReturnType<typeof buildUnitModifierRegistryMap>;
}

export function buildPilotLookupMaps(
  pilotCatalog: PlayerPilotCatalogResponse | null
): PilotLookupMaps {
  const pilotsById = new Map<number, PilotProfile>();
  for (const p of pilotCatalog?.pilots ?? []) {
    pilotsById.set(p.pilotId, p);
  }

  return {
    pilotsById,
    ranksBySlug: new Map(pilotCatalog?.ranks.map((r) => [r.rankSlug, r]) ?? []),
    factionsByKey: new Map(pilotCatalog?.factions?.map((f) => [f.nationKey, f]) ?? []),
    doctrinesById: new Map(pilotCatalog?.doctrines.map((d) => [d.doctrineId, d]) ?? []),
    skillsById: new Map(pilotCatalog?.skills.map((s) => [s.skillId, s]) ?? []),
    perksById: new Map(pilotCatalog?.perks.map((p) => [p.perkId, p]) ?? []),
    unitModifierRegistryMap: buildUnitModifierRegistryMap(pilotCatalog?.unitModifierRegistry),
  };
}
