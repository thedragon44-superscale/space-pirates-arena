// src/audio/bgmCatalog.ts
// Pure data-driven BGM catalog backed by MinIO/server-hosted music assets
// (GET /api/arena/sp/bgm-tracks) plus the built-in Silent ("none") option.
import { useEffect, useSyncExternalStore } from 'react';
import { getApiBaseUrl } from '../config';

export const BGM_TRACK_NONE = 'none';
export const BGM_TRACK_DEFAULT = BGM_TRACK_NONE;

export type BgmTrackSource = 'builtin' | 'remote' | 'missing' | 'custom';

export interface BgmTrackOption {
  value: string;
  label: string;
  filename?: string;
  source: BgmTrackSource;
  dotColor: string;
  mimeType?: string;
  fileSizeBytes?: number;
  durationMs?: number | null;
}

export function formatBgmLabel(filename: string): string {
  const stem = filename.replace(/\.(ogg|opus|mp3|wav)$/i, '');
  const spaced = stem
    .replace(/[_-]+/g, ' ')
    .replace(/([a-zA-Z])(\d)/g, '$1 $2')
    .replace(/(\d)([a-zA-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
  if (!spaced) return filename;
  return spaced.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function isLegacyRemovedBgmKey(trackKey?: string | null): boolean {
  const key = (trackKey || '').trim();
  return key === 'pit' || key === 'boss' || key.startsWith('bundled:');
}

export const BUILTIN_BGM_TRACKS: readonly BgmTrackOption[] = [
  {
    value: BGM_TRACK_NONE,
    label: 'None (Silent)',
    source: 'builtin',
    dotColor: '#64748b',
  },
];

interface RemoteBgmTrackRow {
  id: number;
  label: string;
  slug: string;
  filePath: string;
  mimeType?: string;
  fileSizeBytes?: number;
  durationMs?: number | null;
}

let remoteBgmTracks: readonly BgmTrackOption[] = [];
let combinedBgmOptions: readonly BgmTrackOption[] = [...BUILTIN_BGM_TRACKS];
let optionByValue = new Map<string, BgmTrackOption>(
  combinedBgmOptions.map((opt) => [opt.value, opt])
);

let catalogVersion = 0;
let remoteFetchBaseUrl = '';
let remoteFetchInflight: Promise<void> | null = null;
let remoteFetchInflightBaseUrl = '';
let remoteFetchSeq = 0;
const catalogListeners = new Set<() => void>();

function rebuildCombinedCatalog(): void {
  const seen = new Set<string>();
  const merged: BgmTrackOption[] = [];
  for (const list of [BUILTIN_BGM_TRACKS, remoteBgmTracks]) {
    for (const opt of list) {
      if (seen.has(opt.value)) continue;
      seen.add(opt.value);
      merged.push(opt);
    }
  }
  combinedBgmOptions = merged;
  optionByValue = new Map<string, BgmTrackOption>(merged.map((opt) => [opt.value, opt]));
  catalogVersion++;
  catalogListeners.forEach((fn) => fn());
}

function subscribeBgmCatalog(listener: () => void): () => void {
  catalogListeners.add(listener);
  return () => {
    catalogListeners.delete(listener);
  };
}

function getBgmCatalogVersionSnapshot(): number {
  return catalogVersion;
}

export function getRemoteBgmTracks(): readonly BgmTrackOption[] {
  return remoteBgmTracks;
}

export function getAllBgmTrackOptions(): readonly BgmTrackOption[] {
  return combinedBgmOptions;
}

/**
 * Fetches MinIO/server-hosted music tracks from GET /api/arena/sp/bgm-tracks.
 * Safe to call repeatedly; deduplicates concurrent fetches and refreshes whenever
 * the active server base URL changes or force=true is passed.
 */
export function loadRemoteBgmTracks(force = false): Promise<void> {
  if (typeof fetch === 'undefined') return Promise.resolve();
  const baseUrl = getApiBaseUrl().replace(/\/$/, '');
  if (!baseUrl) return Promise.resolve();
  if (!force && remoteFetchBaseUrl === baseUrl && remoteFetchInflight === null) {
    return Promise.resolve();
  }
  if (!force && remoteFetchInflight && remoteFetchInflightBaseUrl === baseUrl) {
    return remoteFetchInflight;
  }

  const seq = ++remoteFetchSeq;
  remoteFetchInflightBaseUrl = baseUrl;

  const run = (async () => {
    try {
      const res = await fetch(`${baseUrl}/api/arena/sp/bgm-tracks`);
      if (!res.ok) return;
      const body = (await res.json()) as { tracks?: RemoteBgmTrackRow[] };
      if (seq !== remoteFetchSeq || getApiBaseUrl().replace(/\/$/, '') !== baseUrl) {
        return;
      }
      const rows = Array.isArray(body?.tracks) ? body.tracks : [];
      const mapped: BgmTrackOption[] = [];
      for (const row of rows) {
        const filePath = (row.filePath || '').trim();
        if (!filePath) continue;
        const filename = filePath.split('/').pop() || undefined;
        mapped.push({
          value: filePath,
          label: (row.label || '').trim() || formatBgmLabel(filename || filePath),
          filename,
          source: 'remote',
          dotColor: '#22d3ee',
          mimeType: row.mimeType,
          fileSizeBytes: row.fileSizeBytes,
          durationMs: row.durationMs,
        });
      }
      remoteFetchBaseUrl = baseUrl;
      remoteBgmTracks = mapped;
      rebuildCombinedCatalog();
    } catch {
      // Non-fatal: Silent option remains available offline
    }
  })();

  remoteFetchInflight = run;
  return run.finally(() => {
    if (remoteFetchInflight === run) {
      remoteFetchInflight = null;
      remoteFetchInflightBaseUrl = '';
    }
  });
}

/**
 * Subscribes a React component to remote MinIO BGM catalog updates and kicks off
 * an initial fetch if not yet loaded for the active API endpoint.
 */
export function useBgmCatalogVersion(): number {
  const version = useSyncExternalStore(
    subscribeBgmCatalog,
    getBgmCatalogVersionSnapshot,
    getBgmCatalogVersionSnapshot
  );
  useEffect(() => {
    void loadRemoteBgmTracks(false);
  }, []);
  return version;
}

export function getBgmTrackLabel(
  trackKey?: string | null,
  fallbackKey: string = BGM_TRACK_DEFAULT
): string {
  const key = (trackKey || '').trim() || fallbackKey;
  const known = optionByValue.get(key);
  if (known) return known.label;
  if (isLegacyRemovedBgmKey(key)) {
    const tail = key.startsWith('bundled:') ? key.slice('bundled:'.length) : key;
    return `Removed: ${tail}`;
  }
  if (key.startsWith('http://') || key.startsWith('https://') || key.startsWith('/assets/')) {
    const tail = key.split('/').pop() || key;
    return formatBgmLabel(tail);
  }
  return key;
}

export function getBgmOptionsWithFallback(
  currentValue?: string | null,
  includeNone = true
): readonly BgmTrackOption[] {
  const base = includeNone
    ? combinedBgmOptions
    : combinedBgmOptions.filter((o) => o.value !== BGM_TRACK_NONE);
  const key = (currentValue || '').trim();
  if (!key || optionByValue.has(key)) return base;
  const isLegacy = isLegacyRemovedBgmKey(key);
  return [
    ...base,
    {
      value: key,
      label: getBgmTrackLabel(key),
      source: isLegacy ? 'missing' : 'custom',
      dotColor: '#fb7185',
    },
  ];
}
