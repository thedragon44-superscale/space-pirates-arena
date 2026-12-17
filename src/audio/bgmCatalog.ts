// src/audio/bgmCatalog.ts
// Auto-discovers all .mp3 files in src/audio/mp3_output via Vite's import.meta.glob
// so Vite packages them into dist/assets/ for player, admin, and Tauri builds.
// Stored DB/network values use stable logical keys ("bundled:<filename>") rather than
// Vite's content-hashed asset URLs.

export const BGM_TRACK_DEFAULT = 'pit';
export const BGM_TRACK_NONE = 'none';
export const BUNDLED_BGM_PREFIX = 'bundled:';

export type BgmTrackSource = 'builtin' | 'bundled' | 'missing' | 'custom';

export interface BgmTrackOption {
  value: string;
  label: string;
  filename?: string;
  source: BgmTrackSource;
  dotColor: string;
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

const OPTION_BY_VALUE = new Map<string, BgmTrackOption>(
  ALL_BGM_TRACK_OPTIONS.map((opt) => [opt.value, opt])
);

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
  const known = OPTION_BY_VALUE.get(key);
  if (known) return known.label;
  if (key.startsWith(BUNDLED_BGM_PREFIX)) {
    return `Missing: ${key.slice(BUNDLED_BGM_PREFIX.length)}`;
  }
  return key;
}

export function getBgmOptionsWithFallback(
  currentValue?: string | null,
  includeNone = true
): readonly BgmTrackOption[] {
  const base = includeNone
    ? ALL_BGM_TRACK_OPTIONS
    : ALL_BGM_TRACK_OPTIONS.filter((o) => o.value !== BGM_TRACK_NONE);
  const key = (currentValue || '').trim();
  if (!key || OPTION_BY_VALUE.has(key)) return base;
  return [
    ...base,
    {
      value: key,
      label: key.startsWith(BUNDLED_BGM_PREFIX)
        ? `Missing: ${key.slice(BUNDLED_BGM_PREFIX.length)}`
        : key,
      filename: key.startsWith(BUNDLED_BGM_PREFIX) ? key.slice(BUNDLED_BGM_PREFIX.length) : undefined,
      source: key.startsWith(BUNDLED_BGM_PREFIX) ? 'missing' : 'custom',
      dotColor: '#fb7185',
    },
  ];
}
