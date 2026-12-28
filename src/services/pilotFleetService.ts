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
  droneFallbacksBySlug?: Record<string, CatalogDoctrine>;
  skills: CatalogSkill[];
  perks: CatalogPerk[];
  pilots: PilotProfile[];
  evoEdges: PilotEvoEdge[];
  factions?: LoreNation[];
  unitModifierRegistry?: UnitStatVarMeta[];
}

export interface FleetValidationErrorBody {
  error?: string;
  message?: string;
  fleetErrors?: string[];
  slotErrors?: Record<string, string>;
}

export interface PilotFleetApiError extends Error {
  fleetErrors?: string[];
  slotErrors?: Record<string, string>;
}

async function parseJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const txt = (await res.text()).trim();
    let parsed: FleetValidationErrorBody | null = null;
    if (txt) {
      try {
        const candidate = JSON.parse(txt);
        if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
          parsed = candidate as FleetValidationErrorBody;
        }
      } catch {
        parsed = null;
      }
    }
    if (parsed) {
      const fleetErrors = Array.isArray(parsed.fleetErrors)
        ? parsed.fleetErrors.filter((e): e is string => typeof e === 'string' && e.trim().length > 0)
        : [];
      const slotErrors =
        parsed.slotErrors &&
        typeof parsed.slotErrors === 'object' &&
        !Array.isArray(parsed.slotErrors)
          ? Object.fromEntries(
              Object.entries(parsed.slotErrors).filter(
                ([, v]) => typeof v === 'string' && v.trim().length > 0
              )
            )
          : undefined;
      const details = Array.from(
        new Set([...fleetErrors, ...(slotErrors ? Object.values(slotErrors) : [])])
      );
      const primary =
        (typeof parsed.error === 'string' && parsed.error.trim()) ||
        (typeof parsed.message === 'string' && parsed.message.trim()) ||
        '';
      let humanMsg = primary;
      if (!humanMsg && details.length > 0) {
        humanMsg = details.join('; ');
      } else if (humanMsg && details.length > 0) {
        const extra = details.filter((d) => !humanMsg.includes(d));
        if (extra.length > 0) {
          humanMsg = `${humanMsg} (${extra.join('; ')})`;
        }
      }
      if (humanMsg) {
        const err = new Error(humanMsg) as PilotFleetApiError;
        if (fleetErrors.length > 0) err.fleetErrors = fleetErrors;
        if (slotErrors && Object.keys(slotErrors).length > 0) err.slotErrors = slotErrors;
        throw err;
      }
    }
    throw new Error(txt || `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

const PILOT_CATALOG_CACHE_TTL_MS = 5 * 60 * 1000;

let pilotCatalogCache: {
  apiBase: string;
  fetchedAt: number;
  data: PlayerPilotCatalogResponse;
} | null = null;
let pilotCatalogInFlight: {
  apiBase: string;
  promise: Promise<PlayerPilotCatalogResponse>;
} | null = null;
let pilotCatalogVersion = 0;

export function invalidatePlayerPilotCatalogCache(): void {
  pilotCatalogVersion++;
  pilotCatalogCache = null;
  pilotCatalogInFlight = null;
}

export async function fetchPlayerPilotCatalog(
  forceRefresh = false
): Promise<PlayerPilotCatalogResponse> {
  const apiBase = getApiBaseUrl();
  const now = Date.now();
  if (
    !forceRefresh &&
    pilotCatalogCache &&
    pilotCatalogCache.apiBase === apiBase &&
    now - pilotCatalogCache.fetchedAt < PILOT_CATALOG_CACHE_TTL_MS
  ) {
    return pilotCatalogCache.data;
  }
  if (!forceRefresh && pilotCatalogInFlight && pilotCatalogInFlight.apiBase === apiBase) {
    return pilotCatalogInFlight.promise;
  }

  const reqVersion = pilotCatalogVersion;
  const promise = (async () => {
    const res = await fetch(`${apiBase}/api/arena/sp/pilots/catalog`, {
      method: 'GET',
      headers: getAuthHeaders(),
    });
    const data = await parseJson<PlayerPilotCatalogResponse>(res);
    if (reqVersion === pilotCatalogVersion) {
      pilotCatalogCache = { apiBase, fetchedAt: Date.now(), data };
    }
    return data;
  })().finally(() => {
    if (pilotCatalogInFlight?.promise === promise) {
      pilotCatalogInFlight = null;
    }
  });

  pilotCatalogInFlight = { apiBase, promise };
  return promise;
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
