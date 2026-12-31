// src/services/spa/spaCosmeticsApi.ts
import { getApiBaseUrl } from '../../config';
import { hydrateCosmeticWireTable } from '../../renderer/webgl2/shipBatcher';
import {
  type SPACosmeticKit,
  hydrateCosmeticKitTable,
} from '../../renderer/webgl2/cosmeticKitLut';
import { getAuthHeaders } from '../walletService';
import { SPA_CACHE_TTL_MS, readHttpError } from './httpUtils';
import {
  type ContentScopeQuery,
  appendContentScopeParams,
} from '../../components/shared/deckUi/LaneScopeBar';

// --- COSMETICS CATALOG, ENTITLEMENTS & LOADOUTS (Migration 027) ---

export interface SPACosmeticItem {
  id: number;
  slug: string;
  wireId: number;
  category: 'skin' | 'livery' | 'trail' | 'shield';
  displayName: string;
  description: string;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  unitType: string;
  priceCents: number;
  primaryHex: string;
  secondaryHex: string;
  emissiveHex: string;
  trailHex: string;
  shieldHex: string;
  glbAssetUrl: string;
  isActive: boolean;
  sortOrder: number;
}

export interface SPACosmeticLoadout {
  skinWireId: number;
  liveryWireId: number;
  trailWireId: number;
  shieldWireId: number;
}

export interface SPAMyCosmeticsResponse {
  items: SPACosmeticItem[];
  ownedWireIds: number[];
  loadoutsByUnit: Record<string, SPACosmeticLoadout>;
}

let spaCosmeticsCatalogCache: {
  apiBase: string;
  fetchedAt: number;
  data: SPACosmeticItem[];
} | null = null;
let spaCosmeticsCatalogInFlight: {
  apiBase: string;
  promise: Promise<SPACosmeticItem[]>;
} | null = null;
let spaCosmeticsCatalogVersion = 0;

export function invalidateSPACosmeticsCatalogCache(): void {
  spaCosmeticsCatalogVersion++;
  spaCosmeticsCatalogCache = null;
  spaCosmeticsCatalogInFlight = null;
}

/**
 * Fetches active cosmetics from PostgreSQL-backed SPACache and immediately hydrates
 * the zero-string uint16 -> RGB GPU lookup table in ShipBatcher/RibbonTrails/Shields.
 */
export async function fetchSPACosmeticsCatalog(
  forceRefresh = false
): Promise<SPACosmeticItem[]> {
  const apiBase = getApiBaseUrl();
  const now = Date.now();
  if (
    !forceRefresh &&
    spaCosmeticsCatalogCache &&
    spaCosmeticsCatalogCache.apiBase === apiBase &&
    now - spaCosmeticsCatalogCache.fetchedAt < SPA_CACHE_TTL_MS
  ) {
    return spaCosmeticsCatalogCache.data;
  }
  if (
    !forceRefresh &&
    spaCosmeticsCatalogInFlight &&
    spaCosmeticsCatalogInFlight.apiBase === apiBase
  ) {
    return spaCosmeticsCatalogInFlight.promise;
  }

  const reqVersion = spaCosmeticsCatalogVersion;
  const promise = (async () => {
    try {
      const res = await fetch(`${apiBase}/api/arena/sp/cosmetics/catalog`);
      if (!res.ok) return [];
      const data = (await res.json()) as { items?: SPACosmeticItem[] };
      const items = Array.isArray(data.items) ? data.items : [];
      hydrateCosmeticWireTable(items);
      if (reqVersion === spaCosmeticsCatalogVersion) {
        spaCosmeticsCatalogCache = { apiBase, fetchedAt: Date.now(), data: items };
      }
      return items;
    } catch {
      return [];
    }
  })().finally(() => {
    if (spaCosmeticsCatalogInFlight?.promise === promise) {
      spaCosmeticsCatalogInFlight = null;
    }
  });

  spaCosmeticsCatalogInFlight = { apiBase, promise };
  return promise;
}

export async function fetchMySPACosmetics(): Promise<SPAMyCosmeticsResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/arena/sp/cosmetics/me`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readHttpError(res, 'Failed to load player cosmetics'));
  const data = (await res.json()) as SPAMyCosmeticsResponse;
  const items = Array.isArray(data.items) ? data.items : [];
  hydrateCosmeticWireTable(items);
  return {
    items,
    ownedWireIds: Array.isArray(data.ownedWireIds) ? data.ownedWireIds : [],
    loadoutsByUnit: data.loadoutsByUnit ?? {},
  };
}

export async function equipSPACosmeticLoadout(
  unitType: string,
  loadout: SPACosmeticLoadout
): Promise<{ success: boolean; loadout: SPACosmeticLoadout }> {
  const res = await fetch(`${getApiBaseUrl()}/api/arena/sp/cosmetics/equip`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      unitType: unitType || '__global__',
      skinWireId: loadout.skinWireId,
      liveryWireId: loadout.liveryWireId,
      trailWireId: loadout.trailWireId,
      shieldWireId: loadout.shieldWireId,
    }),
  });
  if (!res.ok) throw new Error(await readHttpError(res, 'Failed to equip cosmetic loadout'));
  return await res.json();
}

export async function grantSPACosmetic(
  wireId: number
): Promise<{ success: boolean; wireId: number }> {
  const res = await fetch(`${getApiBaseUrl()}/api/arena/sp/cosmetics/grant`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ wireId }),
  });
  if (!res.ok) throw new Error(await readHttpError(res, 'Failed to unlock cosmetic'));
  return await res.json();
}

// ============================================================================
// Pilot-Bound Signature Cosmetic Kits API (Migration 044)
// ============================================================================

export type { SPACosmeticKit };

export interface SPACosmeticKitsResponse {
  version: number;
  kits: SPACosmeticKit[];
}

let spaCosmeticKitsCache: { apiBase: string; fetchedAt: number; data: SPACosmeticKitsResponse } | null =
  null;
let spaCosmeticKitsInFlight: { apiBase: string; promise: Promise<SPACosmeticKitsResponse> } | null =
  null;
let spaCosmeticKitsVersion = 0;

export function invalidateSPACosmeticKitsCache(): void {
  spaCosmeticKitsVersion++;
  spaCosmeticKitsCache = null;
  spaCosmeticKitsInFlight = null;
}

export async function fetchSPACosmeticKits(
  forceRefresh = false
): Promise<SPACosmeticKitsResponse> {
  const apiBase = getApiBaseUrl();
  if (
    !forceRefresh &&
    spaCosmeticKitsCache &&
    spaCosmeticKitsCache.apiBase === apiBase &&
    Date.now() - spaCosmeticKitsCache.fetchedAt < 30_000
  ) {
    return spaCosmeticKitsCache.data;
  }
  if (!forceRefresh && spaCosmeticKitsInFlight && spaCosmeticKitsInFlight.apiBase === apiBase) {
    return spaCosmeticKitsInFlight.promise;
  }

  const reqVersion = spaCosmeticKitsVersion;
  const promise = (async () => {
    try {
      const res = await fetch(`${apiBase}/api/arena/sp/cosmetics/kits`);
      if (!res.ok) return { version: 0, kits: [] };
      const data = (await res.json()) as Partial<SPACosmeticKitsResponse>;
      const kits = Array.isArray(data.kits) ? data.kits : [];
      const version = typeof data.version === 'number' ? data.version : 1;
      const out: SPACosmeticKitsResponse = { version, kits };
      if (reqVersion === spaCosmeticKitsVersion) {
        hydrateCosmeticKitTable(kits, version);
        spaCosmeticKitsCache = { apiBase, fetchedAt: Date.now(), data: out };
      }
      return out;
    } catch {
      return { version: 0, kits: [] };
    }
  })().finally(() => {
    if (spaCosmeticKitsInFlight?.promise === promise) {
      spaCosmeticKitsInFlight = null;
    }
  });

  spaCosmeticKitsInFlight = { apiBase, promise };
  return promise;
}

export async function fetchAdminSPACosmeticKits(
  scopeQuery?: ContentScopeQuery
): Promise<SPACosmeticKitsResponse> {
  const params = appendContentScopeParams(new URLSearchParams(), scopeQuery);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/cosmetics/kits${qs}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readHttpError(res, 'Failed to fetch cosmetic kits'));
  const data = (await res.json()) as Partial<SPACosmeticKitsResponse>;
  return {
    version: typeof data.version === 'number' ? data.version : 1,
    kits: Array.isArray(data.kits) ? data.kits : [],
  };
}

export async function createAdminSPACosmeticKit(
  kit: Partial<SPACosmeticKit>,
  scopeQuery?: ContentScopeQuery
): Promise<{ kit: SPACosmeticKit; version: number; kits: SPACosmeticKit[] }> {
  const params = appendContentScopeParams(new URLSearchParams(), scopeQuery);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/cosmetics/kits${qs}`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(kit),
  });
  if (!res.ok) throw new Error(await readHttpError(res, 'Failed to create cosmetic kit'));
  const data = (await res.json()) as {
    kit: SPACosmeticKit;
    version: number;
    kits: SPACosmeticKit[];
  };
  hydrateCosmeticKitTable(data.kits ?? [], data.version ?? 0);
  invalidateSPACosmeticKitsCache();
  return data;
}

export async function updateAdminSPACosmeticKit(
  id: number,
  kit: Partial<SPACosmeticKit>,
  scopeQuery?: ContentScopeQuery
): Promise<{ kit: SPACosmeticKit; version: number; kits: SPACosmeticKit[] }> {
  const params = appendContentScopeParams(new URLSearchParams(), scopeQuery);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/cosmetics/kits/${id}${qs}`, {
    method: 'PATCH',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(kit),
  });
  if (!res.ok) throw new Error(await readHttpError(res, 'Failed to update cosmetic kit'));
  const data = (await res.json()) as {
    kit: SPACosmeticKit;
    version: number;
    kits: SPACosmeticKit[];
  };
  hydrateCosmeticKitTable(data.kits ?? [], data.version ?? 0);
  invalidateSPACosmeticKitsCache();
  return data;
}

export async function deleteAdminSPACosmeticKit(
  id: number,
  hardDelete = false,
  scopeQuery?: ContentScopeQuery
): Promise<{ success: boolean; id: number; version: number; kits: SPACosmeticKit[] }> {
  const params = appendContentScopeParams(new URLSearchParams(), scopeQuery);
  if (hardDelete) params.set('hard', 'true');
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/cosmetics/kits/${id}${qs}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readHttpError(res, 'Failed to delete cosmetic kit'));
  const data = (await res.json()) as {
    success: boolean;
    id: number;
    version: number;
    kits: SPACosmeticKit[];
  };
  hydrateCosmeticKitTable(data.kits ?? [], data.version ?? 0);
  invalidateSPACosmeticKitsCache();
  return data;
}

export async function cloneAdminSPACosmeticKitToDraft(
  id: number,
  scopeQuery?: ContentScopeQuery
): Promise<{ success: boolean; kit: SPACosmeticKit; version: number; kits: SPACosmeticKit[] }> {
  const params = appendContentScopeParams(new URLSearchParams(), scopeQuery);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/arena/sp/cosmetics/kits/${id}/clone-draft${qs}`,
    { method: 'POST', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readHttpError(res, 'Failed to clone cosmetic kit to drafts'));
  invalidateSPACosmeticKitsCache();
  return await res.json();
}

export async function setAdminSPACosmeticKitSandboxActive(
  id: number,
  isSandboxActive: boolean,
  scopeQuery?: ContentScopeQuery
): Promise<{ success: boolean; id: number; isSandboxActive: boolean; kits: SPACosmeticKit[] }> {
  const params = appendContentScopeParams(new URLSearchParams(), scopeQuery);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/arena/sp/cosmetics/kits/${id}/sandbox${qs}`,
    {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ isSandboxActive }),
    }
  );
  if (!res.ok) throw new Error(await readHttpError(res, 'Failed to update cosmetic kit sandbox state'));
  return await res.json();
}

export async function publishAdminSPACosmeticKit(
  id: number
): Promise<{ success: boolean; kit: SPACosmeticKit; version: number }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/cosmetics/kits/${id}/publish`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readHttpError(res, 'Failed to publish cosmetic kit'));
  invalidateSPACosmeticKitsCache();
  return await res.json();
}

export async function deactivateAdminSPACosmeticKit(
  id: number
): Promise<{ success: boolean; id: number; version: number }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/cosmetics/kits/${id}/deactivate`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readHttpError(res, 'Failed to deactivate cosmetic kit'));
  invalidateSPACosmeticKitsCache();
  return await res.json();
}
