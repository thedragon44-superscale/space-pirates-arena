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

export { darkenHex, hexToRgba, parseHexRgb } from '@/utils/colorUtils';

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
