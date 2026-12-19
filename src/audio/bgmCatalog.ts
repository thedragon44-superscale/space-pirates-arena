// src/audio/bgmCatalog.ts
// Combines built-in BGM, MinIO/server-hosted music tracks (GET /api/arena/sp/bgm-tracks),
// and any remaining Vite-bundled .mp3 files in src/audio/mp3_output.
// Stored DB/network values use stable URLs (for MinIO/server tracks) or logical keys
// ("pit", "boss", "none", "bundled:<filename>").
import { useEffect, useSyncExternalStore } from 'react';
import { getApiBaseUrl } from '../config';

export const BGM_TRACK_DEFAULT = 'pit';
export const BGM_TRACK_NONE = 'none';
export const BUNDLED_BGM_PREFIX = 'bundled:';

export type BgmTrackSource = 'builtin' | 'remote' | 'bundled' | 'missing' | 'custom';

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

const bundledModules = import.meta.glob<string>(
  ['./mp3_output/*.mp3', './mp3_output/*.MP3'],
  { eager: true, query: '?url', import: 'default' }
);

export function formatBgmLabel(filename: string): string {
  const stem = filename.replace(/\.mp3$/i, '');
  const spaced = stem
    .replace(/[_-]+/g, ' ')
    .replace(/([a-zA-Z])(\d)/g, '$1 $2')
    .replace(/(\d)([a-zA-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
  if (!spaced) return filename;
  return spaced.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

const bundledEntries: Array<{ key: string; filename: string; url: string }> = [];
const seenKeys = new Set<string>();

for (const [modulePath, assetUrl] of Object.entries(bundledModules)) {
  const filename = modulePath.split('/').pop() || '';
  if (!filename || typeof assetUrl !== 'string' || !assetUrl) continue;
  const key = `${BUNDLED_BGM_PREFIX}${filename}`;
  if (seenKeys.has(key)) continue;
  seenKeys.add(key);
  bundledEntries.push({ key, filename, url: assetUrl });
}

bundledEntries.sort((a, b) =>
  a.filename.localeCompare(b.filename, undefined, { numeric: true, sensitivity: 'base' })
);

const BUNDLED_URL_BY_KEY = new Map<string, string>(
  bundledEntries.map((entry) => [entry.key, entry.url])
);

export const BUILTIN_BGM_TRACKS: readonly BgmTrackOption[] = [
  {
    value: 'pit',
    label: 'Pit Theme (Default)',
    source: 'builtin',
    dotColor: '#38bdf8',
  },
  {
    value: 'boss',
    label: 'Boss Theme',
    source: 'builtin',
    dotColor: '#fbbf24',
  },
  {
    value: BGM_TRACK_NONE,
    label: 'None (Silent)',
    source: 'builtin',
    dotColor: '#64748b',
  },
];

export const BUNDLED_BGM_TRACKS: readonly BgmTrackOption[] = bundledEntries.map((entry) => ({
  value: entry.key,
  label: formatBgmLabel(entry.filename),
  filename: entry.filename,
  source: 'bundled',
  dotColor: '#34d399',
}));

export const ALL_BGM_TRACK_OPTIONS: readonly BgmTrackOption[] = [
  ...BUILTIN_BGM_TRACKS,
  ...BUNDLED_BGM_TRACKS,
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
let combinedBgmOptions: readonly BgmTrackOption[] = ALL_BGM_TRACK_OPTIONS;
let optionByValue = new Map<string, BgmTrackOption>(
  combinedBgmOptions.map((opt) => [opt.value, opt])
);

let catalogVersion = 0;
let remoteFetchBaseUrl = '';
let remoteFetchInflight: Promise<void> | null = null;
const catalogListeners = new Set<() => void>();

function rebuildCombinedCatalog(): void {
  const seen = new Set<string>();
  const merged: BgmTrackOption[] = [];
  for (const list of [BUILTIN_BGM_TRACKS, remoteBgmTracks, BUNDLED_BGM_TRACKS]) {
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
  if (!force && remoteFetchInflight) {
    return remoteFetchInflight;
  }

  const run = (async () => {
    try {
      const res = await fetch(`${baseUrl}/api/arena/sp/bgm-tracks`);
      if (!res.ok) return;
      const body = (await res.json()) as { tracks?: RemoteBgmTrackRow[] };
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
      // Non-fatal: built-in & bundled tracks remain available offline
    }
  })();

  remoteFetchInflight = run;
  return run.finally(() => {
    if (remoteFetchInflight === run) {
      remoteFetchInflight = null;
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

export function isBundledBgmKey(trackKey?: string | null): boolean {
  return (trackKey || '').trim().startsWith(BUNDLED_BGM_PREFIX);
}

export function resolveBundledBgmUrl(trackKey?: string | null): string | null {
  const key = (trackKey || '').trim();
  if (!key.startsWith(BUNDLED_BGM_PREFIX)) return null;
  return BUNDLED_URL_BY_KEY.get(key) ?? null;
}

export function getBgmTrackLabel(
  trackKey?: string | null,
  fallbackKey: string = BGM_TRACK_DEFAULT
): string {
  const key = (trackKey || '').trim() || fallbackKey;
  const known = optionByValue.get(key);
  if (known) return known.label;
  if (key.startsWith(BUNDLED_BGM_PREFIX)) {
    return `Missing: ${key.slice(BUNDLED_BGM_PREFIX.length)}`;
  }
  if (key.startsWith('http://') || key.startsWith('https://') || key.startsWith('/assets/')) {
    const tail = key.split('/').pop() || key;
    return formatBgmLabel(tail.replace(/\.(ogg|opus|mp3|wav)$/i, ''));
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
  return [
    ...base,
    {
      value: key,
      label: key.startsWith(BUNDLED_BGM_PREFIX)
        ? `Missing: ${key.slice(BUNDLED_BGM_PREFIX.length)}`
        : getBgmTrackLabel(key),
      filename: key.startsWith(BUNDLED_BGM_PREFIX) ? key.slice(BUNDLED_BGM_PREFIX.length) : undefined,
      source: key.startsWith(BUNDLED_BGM_PREFIX) ? 'missing' : 'custom',
      dotColor: '#fb7185',
    },
  ];
}
