// src/components/common/fleetDock/fleetDockUtils.ts
import type React from 'react';
import { ALL_SQUAD_IDS } from '../../../utils/groupingColors';
import { formatUnitClassName } from '../../../utils/unitFormatting';
import { ENV_OBJECT_TYPE_META, type EnvObjectType } from '../../../services/envService';
import type { PilotProfile } from '../../../services/pilotAdminService';
import type { PlayerPilotCatalogResponse } from '../../../services/pilotFleetService';
import type {
  SPASquadComp,
  SPASquadDoctrine,
  SPASquadFormation,
  SPAUnitConfig,
} from '../../../services/spaService';
import type {
  ActiveMapManifest,
  SquadConflictEvaluation,
  TacticalOption,
} from './fleetDockTypes';

export function resolveDronePilotProfile(
  catalog: PlayerPilotCatalogResponse | null | undefined,
  dronePilotSlug?: string | null
): PilotProfile | undefined {
  const slug = (dronePilotSlug || '').trim();
  if (!slug || !catalog?.pilots?.length) return undefined;
  return catalog.pilots.find((p) => p.slug === slug);
}

export const FORMATION_SLOTS = [0, 1, 2, 3, 4] as const;

export const FORMATION_OPTIONS: readonly TacticalOption<SPASquadFormation>[] = [
  { value: 'wedge', label: 'Wedge', dotColor: '#fbbf24' },
  { value: 'line', label: 'Line', dotColor: '#38bdf8' },
  { value: 'flank', label: 'Flank', dotColor: '#a855f7' },
  { value: 'guard', label: 'Guard', dotColor: '#34d399' },
  { value: 'guard_ring', label: 'Guard Ring', dotColor: '#34d399' },
  { value: 'column', label: 'Column', dotColor: '#94a3b8' },
  { value: 'diamond', label: 'Diamond', dotColor: '#22d3ee' },
  { value: 'echelon', label: 'Echelon', dotColor: '#f472b6' },
  { value: 'echelon_left', label: 'Echelon L', dotColor: '#fb923c' },
  { value: 'echelon_right', label: 'Echelon R', dotColor: '#f472b6' },
  { value: 'phalanx', label: 'Phalanx', dotColor: '#60a5fa' },
  { value: 'crescent', label: 'Crescent', dotColor: '#facc15' },
  { value: 'skirmish_spread', label: 'Skirmish Spread', dotColor: '#2dd4bf' },
  { value: 'none', label: 'Loose Scatter', dotColor: '#64748b' },
];

export const DOCTRINE_OPTIONS: readonly TacticalOption<SPASquadDoctrine>[] = [
  { value: 'nearest_threat', label: 'Nearest Threat', dotColor: '#22d3ee' },
  { value: 'resource_hunter', label: 'Resource Hunter', dotColor: '#fbbf24' },
  { value: 'cargo_hunter', label: 'Cargo Hunter', dotColor: '#fb7185' },
  { value: 'harvesting_loop', label: 'Harvesting Loop', dotColor: '#facc15' },
  { value: 'flagship', label: 'Flagship', dotColor: '#f97316' },
  { value: 'base', label: 'Base', dotColor: '#ef4444' },
  { value: 'structure_hunter', label: 'Structure Hunter', dotColor: '#a855f7' },
  { value: 'harvester_escort', label: 'Harvester Escort', dotColor: '#34d399' },
  { value: 'healing_loop', label: 'Healing Loop', dotColor: '#4ade80' },
];

export function formatEnvObjectTypeLabel(objectType: string): string {
  const meta = ENV_OBJECT_TYPE_META[objectType as EnvObjectType];
  if (meta) return meta.label;
  return objectType
    .split('_')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');
}

export function doctrineUsesTargetRef(doctrine: SPASquadDoctrine): boolean {
  return (
    doctrine === 'resource_hunter' ||
    doctrine === 'structure_hunter' ||
    doctrine === 'flagship' ||
    doctrine === 'base' ||
    doctrine === 'harvester_escort' ||
    doctrine === 'healing_loop'
  );
}

export function evaluateSquadConflicts(
  sq: SPASquadComp | undefined,
  units: Record<string, SPAUnitConfig>,
  _activeMapManifest?: ActiveMapManifest | null
): SquadConflictEvaluation {
  const incompatibleSlots = new Set<number>();
  if (!sq || !Array.isArray(sq.units) || sq.units.length === 0) {
    return { squadMapConflict: false, incompatibleSlots, reason: null };
  }

  let reason: string | null = null;
  sq.units.forEach((cls, idx) => {
    const cfg = units[cls];
    if (!cfg || !cfg.isEnabled || cfg.isBase) {
      incompatibleSlots.add(idx);
      if (!reason) {
        reason = `Squad ${sq.id}: "${formatUnitClassName(cls)}" is not an enabled deployable chassis.`;
      }
    }
  });

  return { squadMapConflict: false, incompatibleSlots, reason };
}

export function computeUnitDps(unit: SPAUnitConfig): number {
  if (!unit.canFire || unit.maxCooldown <= 0 || unit.damagePerShot <= 0) return 0;
  return Math.round((unit.damagePerShot * 60) / unit.maxCooldown);
}

export function buildSquadsMap(squads?: SPASquadComp[]): Record<number, SPASquadComp> {
  const nextSquads: Record<number, SPASquadComp> = {};
  for (const sqId of ALL_SQUAD_IDS) {
    const found = (squads || []).find((s) => s.id === sqId);
    nextSquads[sqId] = found
      ? {
          ...found,
          units: Array.isArray(found.units) ? [...found.units] : [],
          pilotIds: Array.isArray(found.pilotIds) ? [...found.pilotIds] : undefined,
        }
      : {
          id: sqId,
          name: `Squad ${sqId}`,
          formation: 'wedge',
          doctrine: 'nearest_threat',
          leaderSlot: 0,
          units: [],
        };
  }
  return nextSquads;
}

// Package-internal helpers & visual constants

export const FORMATION_DOT_COORDS: Record<SPASquadFormation, readonly [number, number][]> = {
  none: [[14, 7], [6, 10], [22, 10], [9, 14], [19, 14]],
  wedge: [[14, 3], [9, 7], [19, 7], [4, 12], [24, 12]],
  line: [[4, 8], [9, 8], [14, 8], [19, 8], [24, 8]],
  flank: [[4, 4], [4, 12], [14, 8], [24, 4], [24, 12]],
  guard: [[14, 8], [8, 4], [20, 4], [8, 12], [20, 12]],
  guard_ring: [[14, 8], [8, 4], [20, 4], [8, 12], [20, 12]],
  column: [[14, 2], [14, 5], [14, 8], [14, 11], [14, 14]],
  diamond: [[14, 3], [8, 8], [20, 8], [14, 13], [14, 8]],
  echelon: [[5, 3], [9, 5.5], [14, 8], [19, 10.5], [23, 13]],
  echelon_left: [[23, 3], [19, 5.5], [14, 8], [9, 10.5], [5, 13]],
  echelon_right: [[5, 3], [9, 5.5], [14, 8], [19, 10.5], [23, 13]],
  phalanx: [[7, 5], [14, 5], [21, 5], [10, 11], [18, 11]],
  crescent: [[5, 11], [9, 6], [14, 4], [19, 6], [23, 11]],
  skirmish_spread: [[14, 3], [5, 6], [23, 7], [8, 12], [20, 13]],
};

export const BLUEPRINT_GRID_STYLE: React.CSSProperties = {
  backgroundColor: 'rgba(6, 13, 26, 0.94)',
  backgroundImage:
    'linear-gradient(to right, rgba(34,211,238,0.11) 1px, transparent 1px), linear-gradient(to bottom, rgba(34,211,238,0.11) 1px, transparent 1px)',
  backgroundSize: '10px 10px',
};

export const HANGAR_SCRIM_STYLE: React.CSSProperties = {
  backgroundImage:
    'linear-gradient(180deg, rgba(5,8,15,0.68) 0%, rgba(5,8,15,0.82) 55%, rgba(5,8,15,0.90) 100%), repeating-linear-gradient(0deg, rgba(255,255,255,0.028) 0px, rgba(255,255,255,0.028) 1px, transparent 1px, transparent 3px)',
};

export const BAY_CARD_CLIP =
  'polygon(7px 0, calc(100% - 7px) 0, 100% 7px, 100% calc(100% - 7px), calc(100% - 7px) 100%, 7px 100%, 0 calc(100% - 7px), 0 7px)';

export const BAY_GRID_CLASS =
  'grid grid-cols-3 sm:grid-cols-5 gap-[var(--spa-layout-pilot-bay-gap,6px)]';

export const BAY_FACTION_FALLBACK: Record<string, string> = {
  iun: '#38bdf8',
  voss_syndicates: '#f97316',
  cloud_leagues: '#a855f7',
  vesper_monarchy: '#fbbf24',
  independent: '#94a3b8',
};

export function formatSnakeLabel(val: string): string {
  return val
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function resolveFormationOption(
  summary: string | undefined,
  fallback: SPASquadFormation | undefined
): TacticalOption<SPASquadFormation> {
  const norm = (summary || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const exact = FORMATION_OPTIONS.find((o) => o.value === norm);
  if (exact) return exact;
  const bySummary = FORMATION_OPTIONS.find(
    (o) => norm.includes(o.value) || norm.includes(o.label.toLowerCase().replace(/\s+/g, '_'))
  );
  if (bySummary) return bySummary;
  return FORMATION_OPTIONS.find((o) => o.value === fallback) ?? FORMATION_OPTIONS[0];
}

export function resolveDoctrineOption(
  summaries: string[],
  fallback: SPASquadDoctrine | undefined
): TacticalOption<SPASquadDoctrine> {
  for (const s of summaries) {
    const norm = s.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    const match = DOCTRINE_OPTIONS.find(
      (o) => norm.includes(o.value) || norm.includes(o.label.toLowerCase().replace(/\s+/g, '_'))
    );
    if (match) return match;
  }
  return DOCTRINE_OPTIONS.find((o) => o.value === fallback) ?? DOCTRINE_OPTIONS[0];
}

export function parseBayHexRgb(raw?: string | null): [number, number, number] | null {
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

export function bayHexToRgba(hex: string, alpha: number): string {
  const rgb = parseBayHexRgb(hex);
  if (!rgb) return `rgba(148, 163, 184, ${alpha})`;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

export function darkenBayHex(hex: string, factor = 0.62): string {
  const rgb = parseBayHexRgb(hex);
  if (!rgb) return '#475569';
  const r = Math.max(0, Math.min(255, Math.round(rgb[0] * factor)));
  const g = Math.max(0, Math.min(255, Math.round(rgb[1] * factor)));
  const b = Math.max(0, Math.min(255, Math.round(rgb[2] * factor)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}
