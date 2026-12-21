// src/services/pilotFleetService.ts
import { getApiBaseUrl } from '../config';
import { getAuthHeaders } from './walletService';
import type { LoreNation } from './spaService';
import type {
  CatalogDoctrine,
  CatalogPerk,
  CatalogSkill,
  PilotEvoEdge,
  PilotProfile,
  PilotRank,
  UnitStatVarMeta,
} from './pilotAdminService';

export interface PlayerFleetPilotSlot {
  playerId?: number;
  battalionIndex: number; // 1..2
  squadSlot: number;      // 1..4
  shipIndex: number;      // 0..4
  unitClass: string;
  pilotId: number;
  updatedAt?: string;
}

export interface PlayerPilotCatalogResponse {
  ranks: PilotRank[];
  doctrines: CatalogDoctrine[];
  ensignDefaultsByLayer: Record<string, CatalogDoctrine>;
  skills: CatalogSkill[];
  perks: CatalogPerk[];
  pilots: PilotProfile[];
  evoEdges: PilotEvoEdge[];
  factions?: LoreNation[];
  unitModifierRegistry?: UnitStatVarMeta[];
}

async function parseJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const txt = (await res.text()).trim();
    throw new Error(txt || `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export async function fetchPlayerPilotCatalog(): Promise<PlayerPilotCatalogResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/arena/sp/pilots/catalog`, {
    method: 'GET',
    headers: getAuthHeaders(),
  });
  return parseJson<PlayerPilotCatalogResponse>(res);
}

export async function fetchMyFleetPilots(): Promise<{
  playerId: number;
  slots: PlayerFleetPilotSlot[];
}> {
  const res = await fetch(`${getApiBaseUrl()}/api/arena/sp/fleet/pilots`, {
    method: 'GET',
    headers: getAuthHeaders(),
  });
  return parseJson(res);
}

export async function saveMyFleetPilots(slots: PlayerFleetPilotSlot[]): Promise<{
  success: boolean;
  playerId: number;
  slots: PlayerFleetPilotSlot[];
}> {
  const res = await fetch(`${getApiBaseUrl()}/api/arena/sp/fleet/pilots`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ slots }),
  });
  return parseJson(res);
}

// --- Phase 5: CCG Economy, Packs, Inventory, Dismantle & Evolution ---

export type PilotPackMode = 'curated' | 'weighted_random' | 'hybrid';

export interface PilotPackConfig {
  packSlug: string;
  displayName: string;
  description: string;
  packMode: PilotPackMode;
  cardsPerPack: number;
  rankWeights: Record<string, number>;
  guaranteedPilotIds: number[];
  guaranteedRankSlug?: string;
  guaranteedRankCount: number;
  guaranteedRankExact: boolean;
  tier1Grant: number;
  tier2Grant: number;
  tier3Grant: number;
  priceCents: number;
  isShopListed: boolean;
  isEnabled: boolean;
}

export interface PilotDismantleYield {
  rankSlug: string;
  tier1Yield: number;
  tier2Yield: number;
  tier3Yield: number;
}

export interface CraftingResourceBundle {
  tier1: number;
  tier2: number;
  tier3: number;
}

export interface PlayerPilotInventory {
  playerId: number;
  ownedCounts: Record<string, number>;
  slottedPilotIds: number[];
  resources: CraftingResourceBundle;
  packs: Record<string, number>;
  packConfigs: PilotPackConfig[];
  dismantleYields: Record<string, PilotDismantleYield>;
}

export interface PilotPackOpenResult {
  packSlug: string;
  pulledPilotIds: number[];
  bonusResources: CraftingResourceBundle;
  inventory: PlayerPilotInventory;
}

export interface PilotDismantleResult {
  pilotId: number;
  quantity: number;
  remainingCount: number;
  grantedResources: CraftingResourceBundle;
  inventory: PlayerPilotInventory;
}

export interface PilotEvolutionResult {
  sourcePilotId: number;
  targetPilotId: number;
  consumedDupes: number;
  consumedResources: CraftingResourceBundle;
  remainingSourceCount: number;
  newTargetCount: number;
  inventory: PlayerPilotInventory;
}

export async function fetchPlayerPilotInventory(): Promise<PlayerPilotInventory> {
  const res = await fetch(`${getApiBaseUrl()}/api/arena/sp/pilots/inventory`, {
    method: 'GET',
    headers: getAuthHeaders(),
  });
  return parseJson<PlayerPilotInventory>(res);
}

export async function openPilotPack(packSlug: string): Promise<PilotPackOpenResult> {
  const res = await fetch(`${getApiBaseUrl()}/api/arena/sp/pilots/packs/open`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ packSlug }),
  });
  return parseJson<PilotPackOpenResult>(res);
}

export async function dismantlePilotDuplicates(
  pilotId: number,
  quantity: number
): Promise<PilotDismantleResult> {
  const res = await fetch(`${getApiBaseUrl()}/api/arena/sp/pilots/dismantle`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ pilotId, quantity }),
  });
  return parseJson<PilotDismantleResult>(res);
}

export async function evolvePilot(sourcePilotId: number): Promise<PilotEvolutionResult> {
  const res = await fetch(`${getApiBaseUrl()}/api/arena/sp/pilots/evolve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ sourcePilotId }),
  });
  return parseJson<PilotEvolutionResult>(res);
}
