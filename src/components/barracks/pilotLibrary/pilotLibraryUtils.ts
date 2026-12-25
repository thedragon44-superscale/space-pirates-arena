// src/components/barracks/pilotLibrary/pilotLibraryUtils.ts

export type CardViewMode = 'ccg' | 'collector';
export type TelemetryDeckTab = 'brain' | 'cosmetic' | 'evo';

export interface UnitStatMax {
  maxShield: number;
  maxHull: number;
  maxDps: number;
  maxCargo: number;
}

export interface LibraryBanner {
  kind: 'ok' | 'err';
  text: string;
}

export const BAY_CARD_CLIP =
  'polygon(7px 0, calc(100% - 7px) 0, 100% 7px, 100% calc(100% - 7px), calc(100% - 7px) 100%, 7px 100%, 0 calc(100% - 7px), 0 7px)';

export const FACTION_COLOR_FALLBACK: Record<string, string> = {
  iun: '#38bdf8',
  voss_syndicates: '#f97316',
  cloud_leagues: '#a855f7',
  vesper_monarchy: '#fbbf24',
  independent: '#94a3b8',
};

export const RARITY_BADGE_STYLE: Record<string, string> = {
  legendary:
    'border-[var(--spa-border-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]',
  epic: 'border-purple-400/70 bg-purple-500/15 text-purple-200',
  rare: 'border-[var(--spa-border-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)]',
  common:
    'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)]',
};

export function parseHexRgb(raw?: string | null): [number, number, number] | null {
  const s = (raw || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(s)) {
    return [
      parseInt(s[0] + s[0], 16),
      parseInt(s[1] + s[1], 16),
      parseInt(s[2] + s[2], 16),
    ];
  }
  if (/^[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(s)) {
    return [
      parseInt(s.slice(0, 2), 16),
      parseInt(s.slice(2, 4), 16),
      parseInt(s.slice(4, 6), 16),
    ];
  }
  return null;
}

export function hexToRgba(hex: string, alpha: number): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return `rgba(148, 163, 184, ${alpha})`;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

export function darkenHex(hex: string, factor = 0.62): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return '#475569';
  const r = Math.max(0, Math.min(255, Math.round(rgb[0] * factor)));
  const g = Math.max(0, Math.min(255, Math.round(rgb[1] * factor)));
  const b = Math.max(0, Math.min(255, Math.round(rgb[2] * factor)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function formatSnakeLabel(val?: string | null): string {
  if (!val) return '';
  return val
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function findPresetLabel<T extends string | number>(
  list: ReadonlyArray<{ value: T; label: string }>,
  val: T
): string {
  const found = list.find((item) => item.value === val);
  if (!found) return String(val);
  return found.label.replace(/^\d+\s*·\s*/, '');
}
