// src/services/spa/spaCoreApi.ts
import { getApiBaseUrl } from '../../config';
import { useDisplayConfigStore } from '../../config/displayConfigResolver';
import { useGraphicsConfigStore } from '../../config/graphicsConfig';
import { getAuthHeaders } from '../walletService';
import {
  DEFAULT_MUTATION_TIMEOUT_MS,
  SPA_CACHE_TTL_MS,
  fetchWithTimeout,
  readHttpError,
} from './httpUtils';
import {
  hydrateRulesetDefaults,
  hydrateUnitMapDefaults,
  type SPAConfigSnapshot,
  type SPAGameMode,
  type SPALoadoutsResponse,
  type SPAPlayerLoadout,
  type SPARoomSummary,
  type SPARuleset,
  type SPAUnitConfig,
  type SaveSPALoadoutRequest,
} from './spaTypes';
import type { PilotProfile } from '../pilotAdminService';
import type { MapDefinition } from '../mapService';

// --- IN-MEMORY CACHE & IN-FLIGHT DEDUPLICATION FOR SEMI-STATIC ARENA PAYLOADS ---

let spaConfigCache: { apiBase: string; fetchedAt: number; data: SPAConfigSnapshot } | null = null;
let spaConfigInFlight: { apiBase: string; promise: Promise<SPAConfigSnapshot> } | null = null;
let spaConfigCacheVersion = 0;

export function invalidateSPAConfigCache(): void {
  spaConfigCacheVersion++;
  spaConfigCache = null;
  spaConfigInFlight = null;
}

// --- REST API CALLS ---

export async function fetchSPAConfig(forceRefresh = false): Promise<SPAConfigSnapshot> {
  const apiBase = getApiBaseUrl();
  const now = Date.now();
  if (
    !forceRefresh &&
    spaConfigCache &&
    spaConfigCache.apiBase === apiBase &&
    now - spaConfigCache.fetchedAt < SPA_CACHE_TTL_MS
  ) {
    return spaConfigCache.data;
  }
  if (!forceRefresh && spaConfigInFlight && spaConfigInFlight.apiBase === apiBase) {
    return spaConfigInFlight.promise;
  }

  const reqVersion = spaConfigCacheVersion;
  const promise = (async () => {
    const res = await fetch(`${apiBase}/api/arena/sp/config`);
    if (!res.ok) {
      throw new Error(await readHttpError(res, "Failed to load Space Pirate's Arena config"));
    }
    const data = (await res.json()) as SPAConfigSnapshot;
    const normalized: SPAConfigSnapshot = {
      ...data,
      ruleset: hydrateRulesetDefaults(data.ruleset),
      units: hydrateUnitMapDefaults(data.units || {}),
      resources: data.resources || {},
      aiPresets: Array.isArray(data.aiPresets) ? data.aiPresets : [],
      gameModes: Array.isArray(data.gameModes) ? data.gameModes : [],
      devTuning: data.devTuning,
    };
    if (reqVersion === spaConfigCacheVersion) {
      spaConfigCache = { apiBase, fetchedAt: Date.now(), data: normalized };
    }
    if (normalized.devTuning) {
      useDisplayConfigStore.getState().setAdminConfig(normalized.devTuning);
    }
    const minDelayBound =
      normalized.devTuning?.netcode?.minRenderDelayMs ??
      normalized.ruleset.tuning.minRenderDelayMs;
    const maxDelayBound =
      normalized.devTuning?.netcode?.maxRenderDelayMs ??
      normalized.ruleset.tuning.maxRenderDelayMs;
    useGraphicsConfigStore.getState().setDevNetBounds(minDelayBound, maxDelayBound);
    return normalized;
  })().finally(() => {
    if (spaConfigInFlight?.promise === promise) {
      spaConfigInFlight = null;
    }
  });

  spaConfigInFlight = { apiBase, promise };
  return promise;
}

export async function fetchSPALoadouts(): Promise<SPALoadoutsResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/arena/sp/loadouts`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to load Arena Garage loadouts'));
  }
  const data = (await res.json()) as SPALoadoutsResponse;
  return {
    loadouts: Array.isArray(data.loadouts) ? data.loadouts : [],
  };
}

export async function saveSPALoadout(
  req: SaveSPALoadoutRequest
): Promise<{ success: boolean; loadout: SPAPlayerLoadout }> {
  const res = await fetch(`${getApiBaseUrl()}/api/arena/sp/loadouts/save`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(req),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to save Arena Garage loadout'));
  }
  return (await res.json()) as { success: boolean; loadout: SPAPlayerLoadout };
}

export async function fetchSPARooms(): Promise<SPARoomSummary[]> {
  const res = await fetch(`${getApiBaseUrl()}/api/arena/sp/rooms`);
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to list Arena PvP rooms'));
  }
  const data = await res.json();
  return Array.isArray(data) ? (data as SPARoomSummary[]) : [];
}

export interface PracticeSandboxBundleResponse {
  sandboxAuthorId: number;
  sandboxAuthorUsername: string;
  ruleset: SPARuleset;
  units: Record<string, SPAUnitConfig>;
  gameModes: SPAGameMode[];
  pilots: PilotProfile[];
  maps: MapDefinition[];
  activeDraftCounts: {
    units: number;
    ruleset: number;
    gameModes: number;
    pilots: number;
    maps: number;
  };
}

export async function fetchPracticeSandboxBundle(
  authorId: number | null
): Promise<PracticeSandboxBundleResponse> {
  const qs = authorId && authorId > 0 ? `?author_id=${encodeURIComponent(authorId)}` : '';
  const res = await fetch(`${getApiBaseUrl()}/api/arena/sp/practice/sandbox-bundle${qs}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to load Practice sandbox bundle'));
  }
  const data = (await res.json()) as PracticeSandboxBundleResponse;
  return {
    ...data,
    ruleset: hydrateRulesetDefaults(data.ruleset),
    units: hydrateUnitMapDefaults(data.units || {}),
    gameModes: Array.isArray(data.gameModes) ? data.gameModes : [],
    pilots: Array.isArray(data.pilots) ? data.pilots : [],
    maps: Array.isArray(data.maps) ? data.maps : [],
    activeDraftCounts: data.activeDraftCounts ?? {
      units: 0,
      ruleset: 0,
      gameModes: 0,
      pilots: 0,
      maps: 0,
    },
  };
}

export async function createSPARoom(
  mode: 'pve' | 'pvp' | 'practice',
  options?: { sandboxAuthorId?: number | null }
): Promise<{
  success: boolean;
  roomId: string;
  mode: 'pve' | 'pvp' | 'practice';
  sandboxAuthorId?: number;
  sandboxAuthorUsername?: string;
}> {
  const payload: Record<string, unknown> = { mode };
  if (mode === 'practice' && options?.sandboxAuthorId && options.sandboxAuthorId > 0) {
    payload.sandboxAuthorId = options.sandboxAuthorId;
  }
  const res = await fetchWithTimeout(
    `${getApiBaseUrl()}/api/arena/sp/rooms/create`,
    {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    },
    DEFAULT_MUTATION_TIMEOUT_MS,
    'Timed out creating Arena room. Please retry.'
  );
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to create Arena room'));
  }
  return (await res.json()) as {
    success: boolean;
    roomId: string;
    mode: 'pve' | 'pvp' | 'practice';
    sandboxAuthorId?: number;
    sandboxAuthorUsername?: string;
  };
}

export async function closeSPARoom(
  roomId: string
): Promise<{ success: boolean; closed: boolean }> {
  const res = await fetchWithTimeout(
    `${getApiBaseUrl()}/api/arena/sp/rooms/close`,
    {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ roomId }),
    },
    DEFAULT_MUTATION_TIMEOUT_MS,
    'Timed out closing Arena room.'
  );
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to close Arena room'));
  }
  return (await res.json()) as { success: boolean; closed: boolean };
}
