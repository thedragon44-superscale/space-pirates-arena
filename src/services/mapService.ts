// src/services/mapService.ts
import { getApiBaseUrl } from '../config';
import { readHttpError as readErr } from './httpClient';
import type { EnvBlueprint, MapEnvPlacement } from './envService';
import { getAuthHeaders, getAuthToken } from './walletService';
import {
  type ContentScopeQuery,
  appendContentScopeParams,
} from '../components/shared/deckUi/LaneScopeBar';

export interface HydratedMapPlacement extends MapEnvPlacement {
  blueprint?: EnvBlueprint;
}

export type MapType = 'arena' | 'theatre';

export interface MapSeatAnchor {
  anchorId?: number;
  mapId?: number;
  seatIndex: number;
  posX: number;
  posY: number;
  rotationDeg: number;
  baseVisualPreset?: string;
  blueprintId?: number;
}

export interface MapResourceShare {
  resourceKey: string;
  displayName?: string;
  enumCode?: number;
  colorHex: string;
  imageAssetKey?: string;
  spawnPercent: number;
}

export interface MapDefinition {
  id: number;
  mapKey: string;
  name: string;
  description: string;
  mapType: MapType;
  width: number;
  height: number;
  maxFloatingObjects?: number;
  floatSpawnIntervalSec?: number;
  placementCount?: number;
  baseCount?: number;
  ownerPlayerId?: number | null;
  ownerUsername?: string;
  isUniversal?: boolean;
  authorId?: number | null;
  authorUsername?: string;
  isPublished?: boolean;
  isSandboxActive?: boolean;
  baseId?: number | null;
  updatedAt?: string;
  placements?: HydratedMapPlacement[];
  seatAnchors?: MapSeatAnchor[];
  resourceProfile?: MapResourceShare[];
}

export interface SaveUniversalMapPayload {
  id?: number | null;
  name: string;
  description: string;
  mapType: MapType;
  width: number;
  height: number;
  maxFloatingObjects?: number;
  floatSpawnIntervalSec?: number;
  placements: MapEnvPlacement[];
  seatAnchors?: MapSeatAnchor[];
  isPublished?: boolean;
  isSandboxActive?: boolean;
}

const MAPS_CACHE_TTL_MS = 5 * 60 * 1000;
const mapsCache = new Map<string, { fetchedAt: number; data: MapDefinition[] }>();
const mapsInFlight = new Map<string, Promise<MapDefinition[]>>();
let mapsCacheVersion = 0;

export function invalidateMapsCache(): void {
  mapsCacheVersion++;
  mapsCache.clear();
  mapsInFlight.clear();
}

export async function fetchMaps(
  mapType?: MapType,
  includePreview = false,
  forceRefresh = false,
  includePrivate = false,
  throwOnError = false
): Promise<MapDefinition[]> {
  const apiBase = getApiBaseUrl();
  const tok = getAuthToken();
  const authScope = tok ? `u:${tok.slice(-12)}` : 'anon';
  const privFlag = includePrivate ? '1' : '0';
  const cacheKey = `${apiBase}|${authScope}|${mapType || 'all'}|${includePreview ? '1' : '0'}|${privFlag}`;
  const now = Date.now();

  const handleErrors = (p: Promise<MapDefinition[]>): Promise<MapDefinition[]> =>
    throwOnError
      ? p
      : p.catch((err) => {
          console.error('Error fetching maps:', err);
          return [];
        });

  if (!forceRefresh) {
    const cached = mapsCache.get(cacheKey);
    if (cached && now - cached.fetchedAt < MAPS_CACHE_TTL_MS) {
      return cached.data;
    }
    if (!includePreview) {
      const previewKey = `${apiBase}|${authScope}|${mapType || 'all'}|1|${privFlag}`;
      const previewCached = mapsCache.get(previewKey);
      if (previewCached && now - previewCached.fetchedAt < MAPS_CACHE_TTL_MS) {
        return previewCached.data;
      }
      const previewInFlight = mapsInFlight.get(previewKey);
      if (previewInFlight) {
        return handleErrors(previewInFlight);
      }
    }
    const existing = mapsInFlight.get(cacheKey);
    if (existing) {
      return handleErrors(existing);
    }
  }

  const reqVersion = mapsCacheVersion;
  const promise = (async (): Promise<MapDefinition[]> => {
    const params = new URLSearchParams();
    if (mapType) params.set('mapType', mapType);
    if (includePreview) params.set('includePreview', 'true');
    if (includePrivate) params.set('includePrivate', 'true');
    const qs = params.toString() ? `?${params.toString()}` : '';
    const response = await fetch(`${apiBase}/api/maps${qs}`, {
      headers: getAuthHeaders(),
    });
    if (!response.ok) {
      throw new Error(await readErr(response, 'Failed to fetch maps'));
    }
    const data = await response.json();
    const list = Array.isArray(data) ? (data as MapDefinition[]) : [];
    if (reqVersion === mapsCacheVersion) {
      mapsCache.set(cacheKey, { fetchedAt: Date.now(), data: list });
    }
    return list;
  })().finally(() => {
    if (mapsInFlight.get(cacheKey) === promise) {
      mapsInFlight.delete(cacheKey);
    }
  });

  mapsInFlight.set(cacheKey, promise);
  return handleErrors(promise);
}

export async function fetchMapDetail(mapId: number, roomId?: string): Promise<MapDefinition | null> {
  try {
    const params = new URLSearchParams({ id: String(mapId) });
    if (roomId && roomId.trim()) {
      params.set('roomId', roomId.trim());
    }
    const response = await fetch(`${getApiBaseUrl()}/api/map-detail?${params.toString()}`, {
      headers: getAuthHeaders(),
    });
    if (!response.ok) throw new Error('Failed to fetch map detail');
    return (await response.json()) as MapDefinition;
  } catch (err) {
    console.error('Error fetching map detail:', err);
    return null;
  }
}

export async function fetchScopedMaps(
  scopeQuery: ContentScopeQuery,
  mapType?: MapType,
  includePreview = false
): Promise<MapDefinition[]> {
  const params = new URLSearchParams();
  if (mapType) params.set('mapType', mapType);
  if (includePreview) params.set('includePreview', 'true');
  appendContentScopeParams(params, scopeQuery);
  const res = await fetch(`${getApiBaseUrl()}/api/maps?${params.toString()}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to fetch maps'));
  const data = await res.json();
  return Array.isArray(data) ? (data as MapDefinition[]) : [];
}

export async function saveUniversalMap(
  payload: SaveUniversalMapPayload,
  scopeQuery?: ContentScopeQuery
): Promise<{ success: boolean; map: MapDefinition }> {
  const params = appendContentScopeParams(new URLSearchParams(), scopeQuery);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const response = await fetch(`${getApiBaseUrl()}/api/maps${qs}`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await readErr(response, 'Failed to save map'));
  }
  invalidateMapsCache();
  return await response.json();
}

export async function cloneMapToDraft(
  mapId: number
): Promise<{ success: boolean; mapId: number; map: MapDefinition }> {
  const response = await fetch(`${getApiBaseUrl()}/api/maps/clone-draft`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ mapId }),
  });
  if (!response.ok) {
    throw new Error(await readErr(response, 'Failed to clone map to drafts'));
  }
  invalidateMapsCache();
  return await response.json();
}

export async function setMapSandboxActive(
  mapId: number,
  isSandboxActive: boolean
): Promise<{ success: boolean; mapId: number; isSandboxActive: boolean }> {
  const response = await fetch(`${getApiBaseUrl()}/api/maps/sandbox`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ mapId, isSandboxActive }),
  });
  if (!response.ok) {
    throw new Error(await readErr(response, 'Failed to update map sandbox state'));
  }
  invalidateMapsCache();
  return await response.json();
}

export async function deactivateMap(mapId: number): Promise<{ success: boolean; mapId: number }> {
  const response = await fetch(`${getApiBaseUrl()}/api/admin/maps/deactivate`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ mapId }),
  });
  if (!response.ok) {
    throw new Error(await readErr(response, 'Failed to deactivate map'));
  }
  invalidateMapsCache();
  return await response.json();
}

export async function deleteUniversalMap(mapId: number): Promise<{ success: boolean }> {
  const response = await fetch(`${getApiBaseUrl()}/api/maps?id=${encodeURIComponent(mapId)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!response.ok) {
    throw new Error(await readErr(response, 'Failed to delete map'));
  }
  invalidateMapsCache();
  return await response.json();
}

export async function setMapUniversal(
  mapId: number,
  isUniversal: boolean
): Promise<{ success: boolean; mapId: number; isUniversal: boolean }> {
  const response = await fetch(`${getApiBaseUrl()}/api/admin/maps/publish`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ mapId, isUniversal }),
  });
  if (!response.ok) {
    throw new Error(await readErr(response, 'Failed to update map roster visibility'));
  }
  invalidateMapsCache();
  return await response.json();
}
