// src/components/common/FleetDockCard.tsx
// Global canonical Pilot-First Fleet Docking Card (2 Battalions × 4 Squads × 5 Pilot/Hull Bays)
// shared across Arena Lobby, Barracks, Admin AI Naval Commander Studio, and Campaign Curated Loadout.
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Anchor,
  Award,
  Bot,
  Crown,
  GitBranch,
  Lock,
  Plus,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  ALL_SQUAD_IDS,
  BATTALION_1_SQUAD_IDS,
  BATTALION_2_SQUAD_IDS,
  SQUAD_COLORS,
} from '../../utils/groupingColors';
import {
  buildSpriteTransformStyle,
  defaultSpriteFraming,
  mergeSpriteFraming,
} from '../campaign/factionStyles';
import { resolveNarrativeMediaUrl } from '../../utils/mediaUrl';
import { formatUnitClassName, getUnitSpriteUrl } from '../../utils/unitFormatting';
import {
  evaluateSquadSynergy,
  fleetSlotKey,
  formatPerkStatSummary,
  resolveDroneFallbackLabel,
  resolveSquadDroneFallbackSummary,
} from '../../utils/pilotFleetValidation';
import { ENV_OBJECT_TYPE_META, EnvObjectType } from '../../services/envService';
import type {
  CatalogDoctrine,
  CatalogPerk,
  CatalogSkill,
  PilotProfile,
  PilotRank,
} from '../../services/pilotAdminService';
import type { PlayerFleetPilotSlot, PlayerPilotCatalogResponse } from '../../services/pilotFleetService';
import {
  LoreNation,
  SPAResource,
  SPASquadComp,
  SPASquadDoctrine,
  SPASquadFormation,
  SPAUnitConfig,
  computeSPASquadCost,
  fetchSPACosmeticKits,
} from '../../services/spaService';
import { useSkinnedUnitThumbnail } from '../../renderer/webgl2/shipThumbnailBaker';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  ChamferButton,
  TacticalFrame,
  TelemetryWell,
  getUnitDisplayRotationDeg,
} from '@/components/ui/tactical';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { getPilotRankTheme } from './PilotCcgCard';
import { RankSymbolIcon } from './RankSymbolIcon';
import { UnitCcgCard } from './UnitCcgCard';

const SkinnedBayUnitImg: React.FC<{
  unitType: string;
  kitWireId?: number;
  alt: string;
  rotationDeg: number;
  filter?: string;
  className: string;
}> = React.memo(({ unitType, kitWireId, alt, rotationDeg, filter, className }) => {
  const src = useSkinnedUnitThumbnail(unitType, kitWireId);
  if (!src) return null;
  return (
    <img
      src={src}
      alt={alt}
      style={{
        transform: `rotate(${rotationDeg}deg)`,
        ...(filter ? { filter } : {}),
      }}
      className={className}
      draggable={false}
    />
  );
});
SkinnedBayUnitImg.displayName = 'SkinnedBayUnitImg';

export const FORMATION_SLOTS = [0, 1, 2, 3, 4] as const;

export interface TacticalOption<T extends string> {
  value: T;
  label: string;
  dotColor: string;
}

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

export interface ActiveMapManifest {
  objectTypes: EnvObjectType[];
  resourceKeys: string[];
}

export interface SquadConflictEvaluation {
  /** True when the squad's map-scoped doctrine target (structure_hunter / resource_hunter) is missing on the active map. */
  squadMapConflict: boolean;
  /** Slot indices (0..4) whose slotted unit is incompatible with the dock's selected doctrine. */
  incompatibleSlots: Set<number>;
  /** Human-readable first blocking reason for statusMsg / tooltips, or null when valid. */
  reason: string | null;
}

export interface LoadoutConflictSummary {
  hasConflict: boolean;
  reason: string | null;
}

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
  if (!sq || sq.units.length === 0) {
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
      ? { ...found, units: [...found.units] }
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

export const UnitTelemetryTooltipBody: React.FC<{ unit: SPAUnitConfig }> = ({ unit }) => {
  const spriteUrl = getUnitSpriteUrl(unit.unitClass);
  const dps = computeUnitDps(unit);
  const displayName = unit.displayName || formatUnitClassName(unit.unitClass);
  const armorPct = Math.round(Math.min(0.95, Math.max(0, unit.extendedStats?.armorMitigation ?? 0)) * 100);
  const penPct = Math.round(Math.min(1, Math.max(0, unit.extendedStats?.shieldPenetrationFactor ?? 0)) * 100);
  const regenRate = unit.shieldRegenRate ?? 0;
  const healRate = unit.healRatePerSec ?? 0;
  const hasCombatTraits = armorPct > 0 || penPct > 0 || regenRate > 0 || healRate > 0;
  return (
    <div className="flex flex-col gap-1.5 font-mono text-[10px]">
      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1">
        <div className="flex items-center gap-1.5 min-w-0">
          {spriteUrl && (
            <img
              src={spriteUrl}
              alt={displayName}
              className="size-5 object-contain shrink-0"
              draggable={false}
            />
          )}
          <div className="min-w-0">
            <div className="font-display text-xs font-bold uppercase text-white truncate leading-tight">
              {displayName}
            </div>
            <div className="text-[8px] uppercase text-slate-400 truncate">
              {unit.roleTag || 'Combat Craft'} · {unit.weightClass}W
              {unit.isHarvester ? ' · Harvester' : ''}
            </div>
          </div>
        </div>
        <span className="font-bold text-amber-300 tabular-nums shrink-0">
          ${unit.resourceCost}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-1.5 text-[9px] tabular-nums">
        <div>
          <div className="text-slate-500 uppercase text-[8px]">Shield</div>
          <div className="text-sky-300 font-bold">{Math.round(unit.shieldBase)}</div>
        </div>
        <div>
          <div className="text-slate-500 uppercase text-[8px]">Hull</div>
          <div className="text-emerald-300 font-bold">{Math.round(unit.hullBase)}</div>
        </div>
        <div>
          <div className="text-slate-500 uppercase text-[8px]">DPS</div>
          <div className="text-orange-300 font-bold">{dps > 0 ? `${dps}/s` : '—'}</div>
        </div>
      </div>

      {hasCombatTraits && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[8.5px] tabular-nums border-t border-white/10 pt-1">
          {armorPct > 0 && <span className="text-cyan-300">ARM {armorPct}%</span>}
          {penPct > 0 && <span className="text-amber-300">PEN {penPct}%</span>}
          {regenRate > 0 && <span className="text-sky-300">+{Math.round(regenRate)} SH/s</span>}
          {healRate > 0 && <span className="text-emerald-300">HEAL {Math.round(healRate)}/s</span>}
        </div>
      )}

      <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-1 text-[9px] text-slate-400 tabular-nums">
        <span>
          Spd: <strong className="text-slate-200">{Math.round(unit.speed)}</strong>
        </span>
        {unit.isHarvester ? (
          <span>
            Cargo: <strong className="text-amber-300">${unit.cargoCapacity}</strong> ·{' '}
            <strong className="text-emerald-300">{unit.harvestRatePerSec}/s</strong>
          </span>
        ) : (
          <span>
            Rng: <strong className="text-cyan-300">{Math.round(unit.projectileRange)}px</strong>
          </span>
        )}
      </div>
    </div>
  );
};

export interface FleetDockFieldBinding {
  fieldId?: string;
  highlightClass?: string;
  helpTrigger?: React.ReactNode;
}

export interface FleetDockSquadBindings {
  name?: FleetDockFieldBinding;
  formation?: FleetDockFieldBinding;
  doctrine?: FleetDockFieldBinding;
  units?: FleetDockFieldBinding;
  leaderSlot?: FleetDockFieldBinding;
}

export interface FleetDockStatusToast {
  kind: 'ok' | 'err';
  text: string;
}

export interface FleetDockPilotContext {
  catalog: PlayerPilotCatalogResponse;
  slotErrors: Map<string, string>;
  onOpenPilotEnlistment?: (target: {
    squadId: number;
    battalionIndex: number;
    squadSlot: number;
    shipIndex: number;
    unitClass: string;
  }) => void;
  onClearPilot?: (squadId: number, shipIndex: number) => void;
  onInspectPilot?: (pilotId: number) => void;
}

function formatSnakeLabel(val: string): string {
  return val
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export interface FleetDockCardProps {
  units: Record<string, SPAUnitConfig>;
  resources?: Record<string, SPAResource>;
  activeMapManifest?: ActiveMapManifest | null;
  squadCostMultiplier: number;
  squadsById: Record<number, SPASquadComp>;
  onUpdateSquad?: (squadId: number, updater: (sq: SPASquadComp) => SPASquadComp) => void;
  deployableUnits?: SPAUnitConfig[];
  pilotDock?: FleetDockPilotContext;
  readOnly?: boolean;
  title?: string;
  headerRight?: React.ReactNode;
  statusToast?: FleetDockStatusToast | null;
  onDismissStatus?: () => void;
  resetKey?: string | number;
  renderSquadTopRightExtras?: (ctx: { squadId: number; isFirstVisible: boolean }) => React.ReactNode;
  renderSquadFooter?: (ctx: { squadId: number; isFirstVisible: boolean }) => React.ReactNode;
  getSquadFieldBindings?: (ctx: {
    squadId: number;
    isFirstVisible: boolean;
  }) => FleetDockSquadBindings | undefined;
  className?: string;
}

interface PickerTarget {
  squadId: number;
  replaceSlotIdx: number | null;
}

const FORMATION_DOT_COORDS: Record<SPASquadFormation, readonly [number, number][]> = {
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

function resolveFormationOption(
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

function resolveDoctrineOption(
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

const BLUEPRINT_GRID_STYLE: React.CSSProperties = {
  backgroundColor: 'rgba(6, 13, 26, 0.94)',
  backgroundImage:
    'linear-gradient(to right, rgba(34,211,238,0.11) 1px, transparent 1px), linear-gradient(to bottom, rgba(34,211,238,0.11) 1px, transparent 1px)',
  backgroundSize: '10px 10px',
};

const HANGAR_SCRIM_STYLE: React.CSSProperties = {
  backgroundImage:
    'linear-gradient(180deg, rgba(5,8,15,0.68) 0%, rgba(5,8,15,0.82) 55%, rgba(5,8,15,0.90) 100%), repeating-linear-gradient(0deg, rgba(255,255,255,0.028) 0px, rgba(255,255,255,0.028) 1px, transparent 1px, transparent 3px)',
};

const BAY_CARD_CLIP =
  'polygon(7px 0, calc(100% - 7px) 0, 100% 7px, 100% calc(100% - 7px), calc(100% - 7px) 100%, 7px 100%, 0 calc(100% - 7px), 0 7px)';

const BAY_GRID_CLASS =
  'grid grid-cols-3 sm:grid-cols-5 gap-[var(--spa-layout-pilot-bay-gap,6px)]';

const BAY_FACTION_FALLBACK: Record<string, string> = {
  iun: '#38bdf8',
  voss_syndicates: '#f97316',
  cloud_leagues: '#a855f7',
  vesper_monarchy: '#fbbf24',
  independent: '#94a3b8',
};

function parseBayHexRgb(raw?: string | null): [number, number, number] | null {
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

function bayHexToRgba(hex: string, alpha: number): string {
  const rgb = parseBayHexRgb(hex);
  if (!rgb) return `rgba(148, 163, 184, ${alpha})`;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

function darkenBayHex(hex: string, factor = 0.62): string {
  const rgb = parseBayHexRgb(hex);
  if (!rgb) return '#475569';
  const r = Math.max(0, Math.min(255, Math.round(rgb[0] * factor)));
  const g = Math.max(0, Math.min(255, Math.round(rgb[1] * factor)));
  const b = Math.max(0, Math.min(255, Math.round(rgb[2] * factor)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

interface PilotBayCardProps {
  sqId: number;
  slotIdx: number;
  unitClass?: string;
  cfg: SPAUnitConfig | null;
  pilot?: PilotProfile;
  rank?: PilotRank;
  faction?: LoreNation;
  pilotDoctrines: CatalogDoctrine[];
  pilotSkills: CatalogSkill[];
  pilotPerks: CatalogPerk[];
  droneFallbackLabel?: string | null;
  slotErr?: string;
  isSlotConflict: boolean;
  conflictReason?: string | null;
  prefMatched: boolean;
  isLeaderSlot: boolean;
  readOnly: boolean;
  shieldBarPct: number;
  hullBarPct: number;
  thirdBarPct: number;
  useCargoBar: boolean;
  isDraggable: boolean;
  isDraggingSelf: boolean;
  isDropTarget: boolean;
  onDragStart: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragOver: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragLeave: () => void;
  onDrop: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
  onOpenEnlist: () => void;
  onOpenHullDocker: () => void;
  onUndockUnit: () => void;
  onInspectPilot?: (pilotId: number) => void;
  onClearPilot?: () => void;
}

const PilotBayCard: React.FC<PilotBayCardProps> = React.memo(
  ({
    sqId,
    slotIdx,
    unitClass,
    cfg,
    pilot,
    rank,
    faction,
    pilotDoctrines,
    pilotSkills,
    pilotPerks,
    droneFallbackLabel,
    slotErr,
    isSlotConflict,
    conflictReason,
    prefMatched,
    isLeaderSlot,
    readOnly,
    shieldBarPct,
    hullBarPct,
    thirdBarPct,
    useCargoBar,
    isDraggable,
    isDraggingSelf,
    isDropTarget,
    onDragStart,
    onDragOver,
    onDragLeave,
    onDrop,
    onDragEnd,
    onOpenEnlist,
    onOpenHullDocker,
    onUndockUnit,
    onInspectPilot,
    onClearPilot,
  }) => {
    const [portraitBroken, setPortraitBroken] = useState(false);
    const [bgBroken, setBgBroken] = useState(false);
    const [factionIconBroken, setFactionIconBroken] = useState(false);

    const portraitUrl = pilot ? resolveNarrativeMediaUrl(pilot.portraitAssetKey) : '';
    const bgUrl = pilot ? resolveNarrativeMediaUrl(pilot.backgroundAssetKey) : '';
    const factionSymbolUrl = faction ? resolveNarrativeMediaUrl(faction.symbolAssetKey) : '';

    useEffect(() => setPortraitBroken(false), [portraitUrl]);
    useEffect(() => setBgBroken(false), [bgUrl]);
    useEffect(() => setFactionIconBroken(false), [factionSymbolUrl]);

    const portraitFraming = useMemo(
      () => mergeSpriteFraming(defaultSpriteFraming(false), pilot?.portraitFraming),
      [pilot?.portraitFraming]
    );

    const isCmdShip = Boolean(cfg?.isCommandShip);
    const hasError = Boolean(slotErr || isSlotConflict);
    const spriteUrl = unitClass ? getUnitSpriteUrl(unitClass) : '';
    const hullDisplayName = cfg ? cfg.displayName || formatUnitClassName(unitClass || '') : '';
    const spriteRotDeg = unitClass ? getUnitDisplayRotationDeg(unitClass) : 0;

    const rankTheme = getPilotRankTheme(pilot?.rankSlug ?? 'ensign');
    const framePrimary =
      (pilot?.cardFrameColor || '').trim() ||
      (rank?.accentColor || '').trim() ||
      rankTheme.primary;
    const frameSecondary = (pilot?.cardFrameColor || '').trim()
      ? darkenBayHex(framePrimary, 0.62)
      : (rank?.accentColorSecondary || '').trim() || rankTheme.secondary;
    const railColor =
      (pilot?.cardRailColor || '').trim() ||
      (faction?.accentColor || '').trim() ||
      (pilot ? BAY_FACTION_FALLBACK[pilot.factionSlug] : undefined) ||
      '#38bdf8';

    const resolvedFactionName = faction?.name || (pilot ? formatSnakeLabel(pilot.factionSlug) : '');
    const factionInitials = resolvedFactionName
      .split(/[\s_-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('');
    const pilotInitials = pilot
      ? pilot.name
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((w) => w[0]?.toUpperCase() ?? '')
          .join('')
      : '';

    const frameBackground = hasError
      ? 'linear-gradient(155deg, #f87171 0%, #be123c 55%, #f87171 100%)'
      : pilot
      ? `linear-gradient(155deg, ${framePrimary} 0%, ${frameSecondary} 52%, ${framePrimary} 100%)`
      : isCmdShip
      ? 'linear-gradient(155deg, #f59e0b 0%, #b45309 100%)'
      : 'linear-gradient(155deg, #334155 0%, #1e293b 100%)';

    const frameShadow = hasError
      ? '0 0 0 1px rgba(248,113,113,0.75), 0 0 12px rgba(244,63,94,0.35)'
      : prefMatched
      ? '0 0 0 1px rgba(52,211,153,0.85), 0 2px 12px rgba(16,185,129,0.22)'
      : pilot && (rank?.isAdmiralTier || rankTheme.glow || pilot.cardFrameColor)
      ? `0 0 10px ${bayHexToRgba(framePrimary, 0.28)}`
      : '0 3px 10px rgba(0,0,0,0.5)';

    const shipStickerFilter = isSlotConflict
      ? 'drop-shadow(0 0 1.5px rgba(254,202,202,0.98)) drop-shadow(0 0 4px rgba(248,113,113,0.95)) drop-shadow(0 2px 4px rgba(0,0,0,0.95))'
      : prefMatched
      ? 'drop-shadow(0 0 1.5px rgba(167,243,208,0.98)) drop-shadow(0 0 4px rgba(52,211,153,0.95)) drop-shadow(0 2px 4px rgba(0,0,0,0.95))'
      : 'drop-shadow(0 0 1px rgba(248,250,252,0.95)) drop-shadow(0 0 3.5px rgba(56,189,248,0.88)) drop-shadow(0 2px 4px rgba(0,0,0,0.95))';

    return (
      <div
        data-layout-region="pilot_bay_card"
        draggable={isDraggable}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        onDragEnd={onDragEnd}
        className={cn(
          'relative w-full max-w-[var(--spa-layout-pilot-bay-max-w,92px)] aspect-[2/3] min-w-0 transition-opacity select-none',
          isDraggingSelf && 'opacity-45',
          isDropTarget && 'outline outline-2 outline-cyan-400 outline-offset-1 rounded-[5px]'
        )}
      >
        {unitClass && cfg ? (
          <div
            style={{
              clipPath: BAY_CARD_CLIP,
              background: frameBackground,
              boxShadow: frameShadow,
              padding: pilot || hasError ? '2px' : '1.5px',
            }}
            className={cn(
              'w-full h-full transition-transform duration-150',
              !readOnly && 'hover:-translate-y-0.5 hover:brightness-110'
            )}
          >
            <div
              className="relative w-full h-full flex flex-col overflow-hidden bg-[#070b14]"
              style={{ clipPath: BAY_CARD_CLIP }}
            >
              {pilot ? (
                /* =========================================================
                   COMPACT 2:3 PILOT CARD + STICKER SHIP SPRITE OVERLAY
                   ========================================================= */
                <div className="group/pbay relative flex-1 min-h-0 w-full overflow-hidden bg-[#070b14]">
                  {/* Pilot Portrait & Card Surface (Enlistment Trigger + Pilot Tooltip) */}
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <div
                          role={readOnly ? undefined : 'button'}
                          tabIndex={readOnly ? undefined : 0}
                          onClick={readOnly ? undefined : onOpenEnlist}
                          onKeyDown={
                            readOnly
                              ? undefined
                              : (e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    onOpenEnlist();
                                  }
                                }
                          }
                          aria-label={`${readOnly ? '' : 'Swap pilot '}${pilot.name} in Squad ${sqId} bay ${slotIdx + 1}`}
                          className={cn(
                            'absolute inset-0 overflow-hidden bg-[#070b14]',
                            readOnly ? 'cursor-default' : 'cursor-pointer'
                          )}
                        />
                      }
                    >
                      {/* Layer 1: Card Backdrop */}
                      {bgUrl && !bgBroken ? (
                        <img
                          src={bgUrl}
                          alt=""
                          aria-hidden="true"
                          onError={() => setBgBroken(true)}
                          className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none"
                          draggable={false}
                        />
                      ) : (
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 pointer-events-none"
                          style={{
                            background: `radial-gradient(ellipse at 35% 32%, ${bayHexToRgba(
                              railColor,
                              0.24
                            )} 0%, rgba(12, 18, 32, 0.94) 55%, rgba(5, 8, 16, 1) 100%)`,
                          }}
                        />
                      )}

                      {/* Subtle Top/Bottom Contrast Vignette */}
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 pointer-events-none"
                        style={{
                          background:
                            'linear-gradient(180deg, rgba(6,10,18,0.55) 0%, rgba(6,10,18,0.06) 28%, rgba(6,10,18,0.06) 70%, rgba(5,8,16,0.52) 100%)',
                        }}
                      />

                      {/* Layer 2: Full-Bleed Pilot Portrait */}
                      {portraitUrl && !portraitBroken ? (
                        <img
                          src={portraitUrl}
                          alt={pilot.name}
                          onError={() => setPortraitBroken(true)}
                          style={buildSpriteTransformStyle(portraitFraming)}
                          className="absolute inset-x-0 bottom-0 top-[11%] w-full h-[89%] object-contain object-bottom drop-shadow-[0_4px_10px_rgba(0,0,0,0.85)] pointer-events-none"
                          draggable={false}
                        />
                      ) : (
                        <div className="absolute inset-x-0 top-[20%] bottom-[22%] flex items-center justify-center pointer-events-none">
                          <div
                            className="size-10 rounded-full border flex items-center justify-center font-display font-black text-sm tracking-wider"
                            style={{
                              borderColor: bayHexToRgba(framePrimary, 0.45),
                              backgroundColor: 'rgba(10, 15, 28, 0.78)',
                              color: framePrimary,
                            }}
                          >
                            {pilotInitials || 'PL'}
                          </div>
                        </div>
                      )}

                      {/* Dual Side Faction Energy Rails */}
                      <span
                        aria-hidden="true"
                        className="absolute left-[2px] top-[18%] bottom-[12%] w-[2px] rounded-full z-10 pointer-events-none"
                        style={{
                          backgroundColor: railColor,
                          boxShadow: `0 0 6px ${bayHexToRgba(railColor, 0.85)}`,
                        }}
                      />
                      <span
                        aria-hidden="true"
                        className="absolute right-[2px] top-[18%] bottom-[12%] w-[2px] rounded-full z-10 pointer-events-none"
                        style={{
                          backgroundColor: railColor,
                          boxShadow: `0 0 6px ${bayHexToRgba(railColor, 0.85)}`,
                        }}
                      />

                      {/* Top Bulkhead Nameplate + Dual Medallions */}
                      <div className="absolute inset-x-0 top-0 z-10 pointer-events-none">
                        <div
                          className="relative mx-[2px] mt-[2px] h-[22px] pl-[23px] pr-[22px] border-b flex flex-col justify-center min-w-0"
                          style={{
                            background: `linear-gradient(90deg, rgba(8,12,22,0.94) 0%, rgba(12,18,32,0.9) 72%, ${bayHexToRgba(
                              framePrimary,
                              0.2
                            )} 100%)`,
                            borderColor: bayHexToRgba(framePrimary, 0.55),
                            clipPath: 'polygon(0 0, 100% 0, 100% 72%, 82% 72%, 74% 100%, 0 100%)',
                          }}
                        >
                          <div
                            className="font-display text-[8px] font-extrabold uppercase tracking-wide text-slate-50 truncate leading-none"
                            style={{
                              textShadow: `0 1px 4px ${bayHexToRgba(framePrimary, 0.45)}`,
                            }}
                          >
                            {pilot.name}
                          </div>
                          {pilot.callsign && (
                            <div
                              className="font-mono text-[6px] uppercase tracking-[0.08em] truncate leading-none mt-[1px]"
                              style={{ color: framePrimary }}
                            >
                              {pilot.callsign}
                            </div>
                          )}
                        </div>

                        {/* Top-Left Faction Medallion */}
                        <div
                          className="absolute top-[2px] left-[2px] size-[20px] rounded-full flex items-center justify-center overflow-hidden border"
                          style={{
                            borderColor: railColor,
                            background: `radial-gradient(circle at 35% 30%, ${bayHexToRgba(
                              railColor,
                              0.38
                            )} 0%, rgba(7, 11, 20, 0.96) 72%)`,
                            boxShadow: '0 1px 6px rgba(0,0,0,0.85)',
                          }}
                        >
                          {factionSymbolUrl && !factionIconBroken ? (
                            <img
                              src={factionSymbolUrl}
                              alt={resolvedFactionName}
                              onError={() => setFactionIconBroken(true)}
                              className="w-[74%] h-[74%] object-contain drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]"
                              draggable={false}
                            />
                          ) : (
                            <span
                              className="font-display font-black text-[7px] tracking-tight"
                              style={{ color: railColor }}
                            >
                              {factionInitials || 'IN'}
                            </span>
                          )}
                        </div>

                        {/* Top-Right Rank Symbol Medallion */}
                        <div
                          className="absolute top-[2px] right-[2px] size-[20px] rounded-full border flex items-center justify-center"
                          style={{
                            borderColor: framePrimary,
                            background: `radial-gradient(circle at 32% 28%, ${bayHexToRgba(
                              framePrimary,
                              0.32
                            )} 0%, rgba(8, 12, 22, 0.96) 74%)`,
                            boxShadow: '0 1px 6px rgba(0,0,0,0.85)',
                          }}
                        >
                          <RankSymbolIcon
                            symbolKey={rank?.symbolKey}
                            rankSlug={pilot.rankSlug}
                            primaryColor={framePrimary}
                            secondaryColor={frameSecondary}
                            size={12}
                            variant="medallion"
                          />
                        </div>
                      </div>

                      {/* Upper-Left Status Pips (Affinity / Leader / Slot Error) */}
                      {(prefMatched || isLeaderSlot || hasError) && (
                        <div className="absolute top-[26px] left-[3px] z-20 flex flex-col gap-0.5 pointer-events-none">
                          {hasError && (
                            <span
                              aria-label="Slot validation error"
                              className="px-1 py-0.5 rounded-sm bg-rose-950/95 border border-rose-400/90 inline-flex items-center gap-0.5 text-[6.5px] font-mono font-bold uppercase text-rose-200 shadow"
                            >
                              <AlertTriangle className="size-2 shrink-0" />
                              <span>ERR</span>
                            </span>
                          )}
                          {prefMatched && (
                            <span
                              aria-hidden="true"
                              className="size-3.5 rounded-full bg-emerald-950/95 border border-emerald-400/90 flex items-center justify-center text-[8px] leading-none text-emerald-300 shadow"
                            >
                              ★
                            </span>
                          )}
                          {isLeaderSlot && (
                            <span
                              aria-hidden="true"
                              className="size-3.5 rounded-full bg-amber-950/95 border border-amber-400/90 flex items-center justify-center text-amber-300 shadow"
                            >
                              <Crown className="size-2" />
                            </span>
                          )}
                        </div>
                      )}

                      {/* Lower-Left Compact Cost Pill */}
                      <span className="pointer-events-none absolute left-[4px] bottom-[4px] z-20 px-1 py-0.5 rounded-sm bg-[#060a14]/85 font-mono text-[7.5px] font-bold spa-tabular text-amber-300 leading-none">
                        ${cfg.resourceCost}
                      </span>
                    </TooltipTrigger>

                    <TooltipContent side="top" className="w-64 font-sans text-xs p-2.5">
                      {slotErr && (
                        <div className="mb-1.5 px-1.5 py-1 rounded bg-rose-950/90 border border-rose-400/70 text-[10px] font-mono text-rose-200">
                          {slotErr}
                        </div>
                      )}
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1">
                          <div className="min-w-0">
                            <div className="font-semibold text-white truncate flex items-center gap-1">
                              {isLeaderSlot && <Crown className="size-3 text-amber-300 shrink-0" />}
                              <span className="truncate">{pilot.name}</span>
                            </div>
                            {pilot.callsign && (
                              <div
                                className="font-mono text-[9.5px] uppercase tracking-wider truncate"
                                style={{ color: framePrimary }}
                              >
                                {pilot.callsign}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <RankSymbolIcon
                              symbolKey={rank?.symbolKey}
                              rankSlug={pilot.rankSlug}
                              primaryColor={framePrimary}
                              secondaryColor={frameSecondary}
                              size={15}
                            />
                            <span className="font-mono text-[10px] text-amber-200">
                              {rank?.displayName ?? pilot.rankSlug}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px] text-slate-300">
                          <span>{resolvedFactionName}</span>
                          <span className="font-mono text-[9.5px] uppercase text-slate-400">
                            {formatSnakeLabel(pilot.formationPlacementPref)}
                          </span>
                        </div>

                        <div className="text-[10.5px]">
                          {prefMatched ? (
                            <span className="text-emerald-300 font-medium">
                              ★ Preferred Hull Affinity Active ({hullDisplayName})
                            </span>
                          ) : pilot.preferredUnitClass ? (
                            <span className="text-slate-400">
                              Prefers {formatUnitClassName(pilot.preferredUnitClass)}
                            </span>
                          ) : (
                            <span className="text-slate-400">Universal Hull Affinity</span>
                          )}
                        </div>

                        {(rank?.isAdmiralTier || rank?.canPilotCommandShip) &&
                          pilot.commandShipAuxCap > 0 && (
                            <div className="text-[10px] font-mono text-amber-300">
                              AUX {pilot.commandShipAuxCap}×{' '}
                              {formatUnitClassName(pilot.commandShipAuxUnitClass)}
                            </div>
                          )}

                        {pilotDoctrines.length > 0 && (
                          <div className="border-t border-white/10 pt-1 text-[10.5px] text-cyan-200">
                            <span className="font-mono text-[9px] uppercase text-slate-400 mr-1">
                              Doctrine:
                            </span>
                            {pilotDoctrines.map((d) => d.displayName).join(', ')}
                          </div>
                        )}

                        {pilotSkills.length > 0 && (
                          <div className="text-[10.5px] text-emerald-200">
                            <span className="font-mono text-[9px] uppercase text-slate-400 mr-1">
                              Skills:
                            </span>
                            {pilotSkills
                              .map((s) => `${s.displayName} (${Math.round(s.cooldownSec)}s)`)
                              .join(', ')}
                          </div>
                        )}

                        {pilotPerks.length > 0 && (
                          <div className="flex flex-col gap-0.5 text-[10px] text-purple-200">
                            {pilotPerks.map((pk) => (
                              <div key={pk.perkId} className="truncate">
                                <span className="font-mono text-[9px] text-purple-300 mr-1">
                                  [{formatSnakeLabel(pk.perkCategory)}]
                                </span>
                                {formatPerkStatSummary(pk)}
                              </div>
                            ))}
                          </div>
                        )}

                        {!readOnly && (
                          <div className="border-t border-white/10 pt-1 text-[9.5px] text-slate-400">
                            Click card to enlist · Click ship sprite to swap hull · Drag bay to reorder
                          </div>
                        )}
                      </div>
                    </TooltipContent>
                  </Tooltip>

                  {/* Upper-Right Hover Inspect / Clear Pilot Micro-Actions (Sibling, non-nested) */}
                  {!readOnly && (onInspectPilot || onClearPilot) && (
                    <div className="absolute top-[26px] right-[3px] z-30 flex flex-col gap-0.5 opacity-0 group-hover/pbay:opacity-100 focus-within:opacity-100 transition-opacity">
                      {onInspectPilot && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onInspectPilot(pilot.pilotId);
                          }}
                          aria-label={`Inspect ${pilot.name}`}
                          className="size-4 rounded bg-slate-950/95 border border-amber-400/75 flex items-center justify-center text-amber-300 hover:bg-amber-500 hover:text-slate-950 cursor-pointer shadow"
                        >
                          <GitBranch className="size-2.5" />
                        </button>
                      )}
                      {onClearPilot && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onClearPilot();
                          }}
                          aria-label={`Unassign ${pilot.name} (revert to Drone)`}
                          className="size-4 rounded bg-slate-950/95 border border-rose-500/75 flex items-center justify-center text-rose-300 hover:bg-rose-500 hover:text-white cursor-pointer shadow"
                        >
                          <X className="size-2.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {/* Floating Docked Ship Sprite Sticker (Borderless + Contour Glow — Sibling Tooltip) */}
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <div
                          role={readOnly ? undefined : 'button'}
                          tabIndex={readOnly ? undefined : 0}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!readOnly) onOpenHullDocker();
                          }}
                          onKeyDown={
                            readOnly
                              ? undefined
                              : (e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    onOpenHullDocker();
                                  }
                                }
                          }
                          aria-label={
                            readOnly
                              ? `${hullDisplayName} in Squad ${sqId} bay ${slotIdx + 1}`
                              : `Rapid Docker: swap ${hullDisplayName} in Squad ${sqId} bay ${slotIdx + 1}`
                          }
                          className={cn(
                            'group/hull absolute right-[3px] bottom-[3px] z-30 size-[var(--spa-layout-pilot-bay-sticker,46px)] bg-transparent border-0 p-0 flex items-center justify-center transition-transform duration-150',
                            readOnly
                              ? 'cursor-default'
                              : 'cursor-pointer hover:scale-110 hover:brightness-115'
                          )}
                        />
                      }
                    >
                      {spriteUrl ? (
                        <SkinnedBayUnitImg
                          unitType={unitClass}
                          kitWireId={pilot.cosmeticKitWireId}
                          alt={hullDisplayName}
                          rotationDeg={spriteRotDeg}
                          filter={shipStickerFilter}
                          className="w-full h-full object-contain pointer-events-none"
                        />
                      ) : (
                        <span className="font-mono text-[8px] font-bold uppercase text-slate-200 drop-shadow-[0_0_4px_rgba(56,189,248,0.9)]">
                          {hullDisplayName.slice(0, 3)}
                        </span>
                      )}

                      {!readOnly && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onUndockUnit();
                          }}
                          aria-label={`Undock ${hullDisplayName}`}
                          className="absolute -top-0.5 -right-0.5 size-3.5 rounded-full bg-slate-950/95 border border-slate-600/80 flex items-center justify-center text-slate-300 hover:bg-rose-500 hover:border-rose-400 hover:text-white opacity-0 group-hover/hull:opacity-100 focus-visible:opacity-100 transition cursor-pointer"
                        >
                          <X className="size-2" />
                        </button>
                      )}
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="w-56 p-2.5">
                      {isSlotConflict && conflictReason && (
                        <div className="mb-1.5 px-1.5 py-1 border border-red-400/70 bg-red-600/25 font-mono text-[9px] font-bold text-red-200 leading-snug">
                          {conflictReason}
                        </div>
                      )}
                      <UnitTelemetryTooltipBody unit={cfg} />
                    </TooltipContent>
                  </Tooltip>
                </div>
              ) : (
                /* =========================================================
                   HOLO-BLUEPRINT DRONE / UNASSIGNED 2:3 BAY CARD
                   ========================================================= */
                <div className="relative flex-1 min-h-0 w-full flex flex-col overflow-hidden">
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <div
                          role={readOnly ? undefined : 'button'}
                          tabIndex={readOnly ? undefined : 0}
                          onClick={readOnly ? undefined : onOpenEnlist}
                          onKeyDown={
                            readOnly
                              ? undefined
                              : (e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    onOpenEnlist();
                                  }
                                }
                          }
                          aria-label={`${readOnly ? 'Drone ' : 'Enlist pilot for drone '}${hullDisplayName} in Squad ${sqId} bay ${slotIdx + 1}`}
                          style={BLUEPRINT_GRID_STYLE}
                          className={cn(
                            'group/pbay relative flex-1 min-h-0 w-full flex flex-col items-center justify-center overflow-hidden px-1',
                            readOnly ? 'cursor-default' : 'cursor-pointer'
                          )}
                        />
                      }
                    >
                      {/* Top Header Strip */}
                      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 px-1.5 pt-1 pb-1 bg-gradient-to-b from-[#050914]/90 to-transparent flex items-center justify-between gap-1">
                        <span
                          className={cn(
                            'font-mono text-[7px] font-bold uppercase tracking-wider truncate',
                            isCmdShip ? 'text-amber-300' : 'text-cyan-300/85'
                          )}
                        >
                          {isCmdShip ? 'ADM REQ' : 'DRONE'}
                        </span>
                        <span
                          aria-hidden="true"
                          className={cn(
                            'size-4 rounded-full border flex items-center justify-center shadow shrink-0',
                            isCmdShip
                              ? 'bg-amber-950/95 border-amber-400/90 text-amber-300'
                              : 'bg-slate-950/90 border-cyan-500/50 text-cyan-300/90'
                          )}
                        >
                          {isCmdShip ? <Lock className="size-2" /> : <Bot className="size-2.5" />}
                        </span>
                      </div>

                      {/* Error Badge */}
                      {hasError && (
                        <span
                          aria-label="Slot validation error"
                          className="pointer-events-none absolute top-[22px] left-[3px] z-20 px-1 py-0.5 rounded-sm bg-rose-950/95 border border-rose-400/90 inline-flex items-center gap-0.5 text-[6.5px] font-mono font-bold uppercase text-rose-200 shadow"
                        >
                          <AlertTriangle className="size-2 shrink-0" />
                          <span>ERR</span>
                        </span>
                      )}

                      {/* Centered Recognizable Ship Sprite */}
                      {spriteUrl ? (
                        <img
                          src={spriteUrl}
                          alt={hullDisplayName}
                          style={{
                            transform: `rotate(${spriteRotDeg}deg)`,
                            filter: shipStickerFilter,
                          }}
                          className="size-11 sm:size-12 object-contain pointer-events-none"
                          draggable={false}
                        />
                      ) : (
                        <span className="font-mono text-[9px] font-bold uppercase text-cyan-200/80">
                          {hullDisplayName.slice(0, 3)}
                        </span>
                      )}
                    </TooltipTrigger>

                    <TooltipContent side="top" className="w-64 font-sans text-xs p-2.5">
                      {slotErr && (
                        <div className="mb-1.5 px-1.5 py-1 rounded bg-rose-950/90 border border-rose-400/70 text-[10px] font-mono text-rose-200">
                          {slotErr}
                        </div>
                      )}
                      <div className="flex flex-col gap-1">
                        <div className="font-semibold text-cyan-200">
                          {isCmdShip
                            ? 'Command Ship (Admiral Required)'
                            : `Drone Bay · ${hullDisplayName}`}
                        </div>
                        {!isCmdShip && droneFallbackLabel && (
                          <div className="font-mono text-[10px] text-cyan-300/90 leading-snug">
                            {droneFallbackLabel}
                          </div>
                        )}
                        <div className="text-[11px] text-slate-300 leading-snug">
                          {isCmdShip
                            ? readOnly
                              ? 'Command Ships require an Admiral-tier pilot (configure in Barracks).'
                              : 'Command Ships require an Admiral-tier pilot. Click to enlist.'
                            : readOnly
                            ? 'Unpiloted drones fall back to squad officer AI behavior (or class drone protocol if unled).'
                            : 'Click blueprint to enlist a pilot · Click hull bar below to swap chassis · Drag bay to reorder.'}
                        </div>
                      </div>
                    </TooltipContent>
                  </Tooltip>

                  {/* Lower Hull Footer Bar (Rapid Docker Trigger for Drone Bays) */}
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <div
                          role={readOnly ? undefined : 'button'}
                          tabIndex={readOnly ? undefined : 0}
                          onClick={readOnly ? undefined : onOpenHullDocker}
                          onKeyDown={
                            readOnly
                              ? undefined
                              : (e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    onOpenHullDocker();
                                  }
                                }
                          }
                          aria-label={
                            readOnly
                              ? `${hullDisplayName} in Squad ${sqId} bay ${slotIdx + 1}`
                              : `Rapid Docker: swap ${hullDisplayName} in Squad ${sqId} bay ${slotIdx + 1}`
                          }
                          className={cn(
                            'group/hull relative shrink-0 w-full px-1.5 py-1 border-t flex items-center justify-between gap-1 transition',
                            readOnly ? 'cursor-default' : 'cursor-pointer',
                            isSlotConflict
                              ? 'bg-red-950/80 border-red-400/60'
                              : 'bg-gradient-to-b from-slate-900/95 to-[#050810] border-cyan-500/25 hover:from-slate-800/95'
                          )}
                        />
                      }
                    >
                      <span className="font-display text-[8px] font-bold uppercase text-slate-100 truncate">
                        {hullDisplayName}
                      </span>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <span className="font-mono text-[8px] font-bold spa-tabular text-amber-300/95">
                          ${cfg.resourceCost}
                        </span>
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onUndockUnit();
                            }}
                            aria-label={`Undock ${hullDisplayName}`}
                            className="size-3.5 rounded-full bg-slate-950/90 border border-slate-700/80 flex items-center justify-center text-slate-300 hover:bg-rose-500 hover:border-rose-400 hover:text-white opacity-0 group-hover/hull:opacity-100 focus-visible:opacity-100 transition cursor-pointer"
                          >
                            <X className="size-2" />
                          </button>
                        )}
                      </div>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="w-56 p-2.5">
                      {isSlotConflict && conflictReason && (
                        <div className="mb-1.5 px-1.5 py-1 border border-red-400/70 bg-red-600/25 font-mono text-[9px] font-bold text-red-200 leading-snug">
                          {conflictReason}
                        </div>
                      )}
                      <UnitTelemetryTooltipBody unit={cfg} />
                    </TooltipContent>
                  </Tooltip>
                </div>
              )}

              {/* 3-SEGMENT MICRO-TELEMETRY FOOTER (3px bars) */}
              <div
                aria-hidden="true"
                className="h-[3px] shrink-0 w-full flex gap-[1px] bg-slate-950"
              >
                <div className="flex-1 h-full bg-slate-900/90 overflow-hidden">
                  <div className="h-full bg-sky-400" style={{ width: `${shieldBarPct}%` }} />
                </div>
                <div className="flex-1 h-full bg-slate-900/90 overflow-hidden">
                  <div className="h-full bg-emerald-400" style={{ width: `${hullBarPct}%` }} />
                </div>
                <div className="flex-1 h-full bg-slate-900/90 overflow-hidden">
                  <div
                    className={cn('h-full', useCargoBar ? 'bg-amber-400' : 'bg-orange-400')}
                    style={{ width: `${thirdBarPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* =========================================================
             EMPTY HANGAR BAY SLOT (2:3 PROPORTIONS)
             ========================================================= */
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  disabled={readOnly}
                  onClick={readOnly ? undefined : onOpenHullDocker}
                  aria-label={
                    readOnly
                      ? `Empty bay ${slotIdx + 1} in Squad ${sqId}`
                      : `Rapid Docker: dock hull into Squad ${sqId} bay ${slotIdx + 1}`
                  }
                  style={{ clipPath: BAY_CARD_CLIP }}
                  className={cn(
                    'w-full h-full border border-dashed border-slate-800/90 bg-[rgba(5,9,17,0.52)] flex flex-col items-center justify-center gap-1.5 transition',
                    readOnly
                      ? 'cursor-default text-slate-700'
                      : 'cursor-pointer text-slate-500 hover:border-cyan-500/70 hover:text-cyan-300 hover:bg-cyan-950/20'
                  )}
                />
              }
            >
              {readOnly ? (
                <span className="font-mono text-[10px] text-slate-700">—</span>
              ) : (
                <>
                  <Plus className="size-4" />
                  <span className="font-mono text-[8px] uppercase tracking-wider opacity-75">
                    0{slotIdx + 1}
                  </span>
                </>
              )}
            </TooltipTrigger>
            <TooltipContent side="top" className="font-sans text-[11px]">
              {readOnly
                ? 'Empty bay (configure squads in Barracks).'
                : 'Click to dock a ship hull via Rapid Docker.'}
            </TooltipContent>
          </Tooltip>
        )}
      </div>
    );
  }
);
PilotBayCard.displayName = 'PilotBayCard';

export const FleetDockCard: React.FC<FleetDockCardProps> = React.memo(({
  units,
  resources: _resources,
  activeMapManifest,
  squadCostMultiplier,
  squadsById,
  onUpdateSquad,
  deployableUnits: deployableUnitsProp,
  pilotDock,
  readOnly = false,
  title = 'Fleet Dock',
  headerRight,
  statusToast,
  onDismissStatus,
  resetKey,
  renderSquadTopRightExtras,
  renderSquadFooter,
  getSquadFieldBindings,
  className,
}) => {
  const [activeBattalion, setActiveBattalion] = useState<1 | 2>(1);
  const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null);
  const [dragState, setDragState] = useState<{ squadId: number; fromIdx: number } | null>(null);
  const [dragOverSlot, setDragOverSlot] = useState<{ squadId: number; slotIdx: number } | null>(null);

  useEffect(() => {
    void fetchSPACosmeticKits();
  }, []);

  useEffect(() => {
    setPickerTarget(null);
    setDragState(null);
    setDragOverSlot(null);
  }, [resetKey]);

  const deployableUnits = useMemo<SPAUnitConfig[]>(() => {
    if (deployableUnitsProp) return deployableUnitsProp;
    return Object.values(units)
      .filter((u) => u.isEnabled && !u.isBase)
      .sort((a, b) => a.weightClass - b.weightClass || a.resourceCost - b.resourceCost);
  }, [deployableUnitsProp, units]);

  const unitStatMax = useMemo(() => {
    let maxShield = 1;
    let maxHull = 1;
    let maxDps = 1;
    let maxCargo = 1;
    for (const u of deployableUnits) {
      if (u.shieldBase > maxShield) maxShield = u.shieldBase;
      if (u.hullBase > maxHull) maxHull = u.hullBase;
      const d = computeUnitDps(u);
      if (d > maxDps) maxDps = d;
      if (u.cargoCapacity > maxCargo) maxCargo = u.cargoCapacity;
    }
    return { maxShield, maxHull, maxDps, maxCargo };
  }, [deployableUnits]);

  const compatiblePickerUnits = deployableUnits;

  const visibleSquadIds =
    activeBattalion === 1 ? BATTALION_1_SQUAD_IDS : BATTALION_2_SQUAD_IDS;

  const battalionCounts = useMemo(() => {
    let b1 = 0;
    let b2 = 0;
    for (const id of BATTALION_1_SQUAD_IDS) {
      if ((squadsById[id]?.units.length ?? 0) > 0) b1++;
    }
    for (const id of BATTALION_2_SQUAD_IDS) {
      if ((squadsById[id]?.units.length ?? 0) > 0) b2++;
    }
    return { b1, b2 };
  }, [squadsById]);

  const battalionTelemetry = useMemo(() => {
    const bySquad: Record<number, { ehp: number; dps: number }> = {};
    let maxEhp = 1;
    let maxDps = 1;
    for (const sqId of visibleSquadIds) {
      const sqUnits = squadsById[sqId]?.units || [];
      let ehp = 0;
      let dps = 0;
      for (const cls of sqUnits) {
        const cfg = units[cls];
        if (!cfg) continue;
        ehp += Math.max(0, cfg.shieldBase) + Math.max(0, cfg.hullBase);
        dps += computeUnitDps(cfg);
      }
      bySquad[sqId] = { ehp: Math.round(ehp), dps: Math.round(dps) };
      if (ehp > maxEhp) maxEhp = ehp;
      if (dps > maxDps) maxDps = dps;
    }
    return { bySquad, maxEhp, maxDps };
  }, [visibleSquadIds, squadsById, units]);

  const handleUpdateSquadMeta = (
    squadId: number,
    patch: Partial<Pick<SPASquadComp, 'name' | 'formation' | 'doctrine' | 'doctrineTargetRef'>>
  ) => {
    if (readOnly || !onUpdateSquad) return;
    onUpdateSquad(squadId, (sq) => ({ ...sq, ...patch }));
  };

  const handleDockUnit = (unitClass: string) => {
    if (readOnly || !onUpdateSquad || !pickerTarget) return;
    const { squadId, replaceSlotIdx } = pickerTarget;
    const currentUnits = squadsById[squadId]?.units || [];

    if (replaceSlotIdx !== null && replaceSlotIdx >= 0 && replaceSlotIdx < currentUnits.length) {
      onUpdateSquad(squadId, (sq) => {
        if (replaceSlotIdx >= sq.units.length) return sq;
        const nextUnits = [...sq.units];
        nextUnits[replaceSlotIdx] = unitClass;
        return { ...sq, units: nextUnits };
      });

      // Auto-close only if all 5 slots are full; otherwise switch to rapid-fill mode for remaining empty slots
      if (currentUnits.length >= 5) {
        setPickerTarget(null);
      } else {
        setPickerTarget({ squadId, replaceSlotIdx: null });
      }
      return;
    }

    if (currentUnits.length >= 5) {
      setPickerTarget(null);
      return;
    }

    onUpdateSquad(squadId, (sq) => {
      if (sq.units.length >= 5) return sq;
      return { ...sq, units: [...sq.units, unitClass] };
    });

    if (currentUnits.length + 1 >= 5) {
      setPickerTarget(null);
    }
  };

  const pilotLookups = useMemo(() => {
    if (!pilotDock) return null;
    return {
      pilotsById: new Map(pilotDock.catalog.pilots.map((p) => [p.pilotId, p])),
      ranksBySlug: new Map(pilotDock.catalog.ranks.map((r) => [r.rankSlug, r])),
      factionsByKey: new Map((pilotDock.catalog.factions ?? []).map((f) => [f.nationKey, f])),
      doctrinesById: new Map(pilotDock.catalog.doctrines.map((d) => [d.doctrineId, d])),
      skillsById: new Map(pilotDock.catalog.skills.map((s) => [s.skillId, s])),
      perksById: new Map(pilotDock.catalog.perks.map((p) => [p.perkId, p])),
    };
  }, [pilotDock]);

  const handleUndockSquadUnit = (squadId: number, slotIdx: number) => {
    if (readOnly || !onUpdateSquad) return;
    onUpdateSquad(squadId, (sq) => {
      const nextUnits = sq.units.filter((_, i) => i !== slotIdx);
      const nextPilotIds = sq.pilotIds
        ? sq.pilotIds.filter((_, i) => i !== slotIdx)
        : undefined;
      const nextLeader =
        sq.leaderSlot === slotIdx
          ? 0
          : sq.leaderSlot > slotIdx
          ? sq.leaderSlot - 1
          : sq.leaderSlot;
      return {
        ...sq,
        units: nextUnits,
        ...(nextPilotIds ? { pilotIds: nextPilotIds } : {}),
        leaderSlot: Math.max(0, nextLeader),
      };
    });
  };

  const handleClearSquad = (squadId: number) => {
    if (readOnly || !onUpdateSquad) return;
    onUpdateSquad(squadId, (sq) => ({
      ...sq,
      units: [],
      ...(sq.pilotIds ? { pilotIds: [] } : {}),
      leaderSlot: 0,
    }));
  };

  const handleDropSwapSlot = (squadId: number, fromIdx: number, toIdx: number) => {
    if (readOnly || !onUpdateSquad || fromIdx === toIdx) return;
    onUpdateSquad(squadId, (sq) => {
      const len = sq.units.length;
      if (fromIdx < 0 || fromIdx >= len) return sq;
      const clampedTo = Math.max(0, Math.min(toIdx, len - 1));
      if (fromIdx === clampedTo) return sq;

      const nextUnits = [...sq.units];
      const normPilots = Array.from({ length: len }, (_, i) => sq.pilotIds?.[i] ?? 0);

      if (toIdx >= len) {
        const [movedUnit] = nextUnits.splice(fromIdx, 1);
        const [movedPilot] = normPilots.splice(fromIdx, 1);
        nextUnits.push(movedUnit);
        normPilots.push(movedPilot);
        let nextLeader = sq.leaderSlot;
        if (sq.leaderSlot === fromIdx) {
          nextLeader = len - 1;
        } else if (sq.leaderSlot > fromIdx) {
          nextLeader = sq.leaderSlot - 1;
        }
        return {
          ...sq,
          units: nextUnits,
          pilotIds: normPilots,
          leaderSlot: Math.max(0, Math.min(nextLeader, len - 1)),
        };
      }

      [nextUnits[fromIdx], nextUnits[clampedTo]] = [nextUnits[clampedTo], nextUnits[fromIdx]];
      [normPilots[fromIdx], normPilots[clampedTo]] = [normPilots[clampedTo], normPilots[fromIdx]];
      let nextLeader = sq.leaderSlot;
      if (sq.leaderSlot === fromIdx) {
        nextLeader = clampedTo;
      } else if (sq.leaderSlot === clampedTo) {
        nextLeader = fromIdx;
      }

      return {
        ...sq,
        units: nextUnits,
        pilotIds: normPilots,
        leaderSlot: Math.max(0, Math.min(nextLeader, len - 1)),
      };
    });
  };

  const pickerSquadUnits = pickerTarget ? squadsById[pickerTarget.squadId]?.units || [] : [];
  const replacingUnitClass =
    pickerTarget && pickerTarget.replaceSlotIdx !== null
      ? pickerSquadUnits[pickerTarget.replaceSlotIdx] ?? null
      : null;

  return (
    <TacticalFrame
      uiId="fleet.dock_card"
      data-layout-region="fleet_dock"
      variant="telemetry"
      chamfer="md"
      accent="amber"
      className={cn(
        'font-mono select-none w-full max-w-[var(--spa-layout-fleet-dock-max-w,760px)] mx-auto',
        className
      )}
      contentClassName="relative overflow-hidden p-[var(--spa-layout-fleet-dock-pad,10px)] gap-[var(--spa-layout-fleet-dock-gap,6px)]"
    >
      {/* z-0: Static Hangar Bay Backdrop */}
      <img
        src="/assets/ui/hangar_bay_backdrop.webp"
        alt=""
        aria-hidden="true"
        draggable={false}
        className="pointer-events-none absolute inset-0 z-0 w-full h-full object-cover object-center opacity-35"
      />

      {/* z-[1]: Smoked Dark Tactical Scrim + 3px Horizontal Scanlines */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1]"
        style={HANGAR_SCRIM_STYLE}
      />

      {/* Compact Header & Strict I / II Battalion Toggle */}
      <div className="relative z-10 shrink-0 flex flex-wrap justify-between items-center gap-2 border-b border-[var(--spa-border-dim)] pb-1.5">
        <div className="flex items-center gap-2">
          <div className="size-6 spa-surface-well spa-chamfer-sm flex items-center justify-center text-[var(--spa-amber-hot)] shrink-0">
            <Anchor className="size-3.5" />
          </div>
          <h2 className="font-display text-sm font-bold text-[var(--spa-text-primary)] uppercase tracking-wider leading-none whitespace-nowrap">
            {title}
          </h2>

          {/* Strict I / II Inline Battalion Toggle — uniform 1px border, ring cue for II */}
          <ToggleGroup
            multiple={false}
            spacing={1}
            value={[String(activeBattalion)]}
            onValueChange={(nextValues) => {
              if (nextValues.length === 0) return;
              const val = nextValues[0];
              if (val === '1' || val === '2') {
                setActiveBattalion(Number(val) as 1 | 2);
                setDragState(null);
                setDragOverSlot(null);
              }
            }}
            aria-label="Active Battalion"
            className="gap-1 ml-0.5"
          >
            <Tooltip>
              <TooltipTrigger
                render={
                  <ToggleGroupItem
                    value="1"
                    variant="outline"
                    size="xs"
                    className="h-6 w-7 px-0 spa-chamfer-sm text-[10px] font-black uppercase bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] data-pressed:bg-[var(--spa-amber-dim)] data-pressed:border-[var(--spa-amber)] data-pressed:text-[var(--spa-amber-hot)] spa-snap cursor-pointer"
                  />
                }
              >
                I
              </TooltipTrigger>
              <TooltipContent side="top" className="font-mono text-[10px]">
                Battalion I · Keys 1–4 ({battalionCounts.b1}/4)
              </TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger
                render={
                  <ToggleGroupItem
                    value="2"
                    variant="outline"
                    size="xs"
                    className="h-6 w-7 px-0 spa-chamfer-sm text-[10px] font-black uppercase bg-[var(--spa-surface-well)] border border-black ring-1 ring-slate-600/80 text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:border-black data-pressed:ring-[var(--spa-cyan)] data-pressed:text-[var(--spa-cyan)] spa-snap cursor-pointer"
                  />
                }
              >
                II
              </TooltipTrigger>
              <TooltipContent side="top" className="font-mono text-[10px]">
                Battalion II · Shift → Keys 1–4 ({battalionCounts.b2}/4) · Black-Bordered
              </TooltipContent>
            </Tooltip>
          </ToggleGroup>
        </div>

        {headerRight && <div className="flex flex-wrap items-center gap-1.5">{headerRight}</div>}
      </div>

      {/* Zero-Shift Status Overlay Toast */}
      {statusToast && (
        <TelemetryWell
          role="status"
          tone={statusToast.kind === 'ok' ? 'emerald' : 'danger'}
          compact
          className="pointer-events-auto absolute top-11 right-3.5 z-30 max-w-[calc(100%-1.75rem)] shadow-md"
          contentClassName={`px-2.5 py-1 text-[10px] font-bold flex items-center gap-2 ${
            statusToast.kind === 'ok' ? 'text-[var(--spa-emerald)]' : 'text-[#ffb4c2]'
          }`}
        >
          <span className="truncate">{statusToast.text}</span>
          {onDismissStatus && (
            <button
              type="button"
              aria-label="Dismiss status"
              onClick={onDismissStatus}
              className="text-current opacity-70 hover:opacity-100 spa-snap cursor-pointer shrink-0"
            >
              <X className="size-3" />
            </button>
          )}
        </TelemetryWell>
      )}

      {/* Squad Docking Bays (Canonical Vertical 4-Squad Stack + Emergence Data Panel) */}
      <div
        className={cn(
          'relative z-10 flex flex-col gap-1.5 p-1.5 bg-[rgba(6,10,18,0.66)] border spa-snap',
          activeBattalion === 2
            ? 'border-black ring-2 ring-black/90 outline outline-1 outline-[rgba(0,229,255,0.28)]'
            : 'border-[var(--spa-border-dim)]'
        )}
      >
        <div data-ui-id="fleet.squad_list" className="grid grid-cols-1 gap-[var(--spa-layout-fleet-dock-gap,6px)]">
          {visibleSquadIds.map((sqId, sqIdx) => {
            const isFirstVisible = sqIdx === 0;
            const sqStyle = SQUAD_COLORS[sqId];
            const sq = squadsById[sqId];
            const squadUnits = sq?.units || [];
            const cost = sq ? computeSPASquadCost(sq, units, squadCostMultiplier) : 0;
            const conflict = evaluateSquadConflicts(sq, units, activeMapManifest);
            const chipTextClass =
              sqStyle.hex === '#22c55e' ? 'text-[#05070d]' : 'text-white';
            const bindings = getSquadFieldBindings?.({ squadId: sqId, isFirstVisible });
            const topRightExtras = renderSquadTopRightExtras?.({
              squadId: sqId,
              isFirstVisible,
            });
            const footerExtras = renderSquadFooter?.({ squadId: sqId, isFirstVisible });

            // Loading skeleton matching exact Sync-Pair + Telemetry Spine geometry
            if (!pilotDock || !pilotLookups) {
              return (
                <div
                  key={sqId}
                  className={cn(
                    'relative bg-[rgba(9,14,26,0.78)] pl-2.5 pr-2 py-1.5 border flex flex-col gap-1.5',
                    sqStyle.hasBlackBorder
                      ? 'border-black ring-1 ring-white/15'
                      : 'border-[var(--spa-border-dim)]'
                  )}
                >
                  <div
                    className="pointer-events-none absolute inset-y-0 left-0 w-[3px]"
                    style={{ backgroundColor: sqStyle.hex }}
                  />

                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`size-4 inline-flex items-center justify-center spa-tabular text-[9px] font-black leading-none shrink-0 border ${chipTextClass} ${
                          sqStyle.hasBlackBorder
                            ? 'border-black ring-1 ring-white/35'
                            : 'border-transparent'
                        }`}
                        style={{ backgroundColor: sqStyle.hex }}
                      >
                        {sqId}
                      </span>
                      <span className="h-5 px-1 inline-flex items-center text-[11px] font-sans font-semibold text-[var(--spa-text-primary)] truncate">
                        {sq?.name ?? `Squad ${sqId}`}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-[var(--spa-text-muted)]">
                      Syncing pilots...
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch gap-2">
                    <div className={cn('flex-1 min-w-0', BAY_GRID_CLASS)}>
                      {FORMATION_SLOTS.map((slotIdx) => (
                        <div
                          key={slotIdx}
                          style={{ clipPath: BAY_CARD_CLIP }}
                          className="w-full max-w-[var(--spa-layout-pilot-bay-max-w,92px)] aspect-[2/3] border border-slate-800/80 bg-slate-950/65"
                        />
                      ))}
                    </div>
                    <div className="w-full sm:w-[var(--spa-layout-fleet-dock-side-w,220px)] shrink-0 flex flex-col justify-between gap-1.5 border-t sm:border-t-0 sm:border-l border-white/10 pt-1.5 sm:pt-0 sm:pl-2.5 py-0.5">
                      <div className="h-5 w-full rounded bg-slate-900/75" />
                      <div className="h-6 w-full rounded bg-slate-900/65" />
                      <div className="h-6 w-full rounded bg-slate-900/60" />
                      <div className="h-11 w-full rounded bg-slate-900/55" />
                    </div>
                  </div>
                </div>
              );
            }

            // =================================================================
            // CANONICAL CCG SYNC-PAIR SQUAD CARD
            // =================================================================
            {
              const bIdx = sqId <= 4 ? 1 : 2;
              const qSlot = sqId <= 4 ? sqId : sqId - 4;
              const sqPilotSlots: PlayerFleetPilotSlot[] = [];
              let activeLeaderShipIndex: number | null = null;
              let activeLeaderRankOrder = -Infinity;

              squadUnits.forEach((cls, sIdx) => {
                const pid = sq?.pilotIds?.[sIdx] ?? 0;
                if (pid > 0) {
                  sqPilotSlots.push({
                    battalionIndex: bIdx,
                    squadSlot: qSlot,
                    shipIndex: sIdx,
                    unitClass: cls,
                    pilotId: pid,
                  });
                  const p = pilotLookups.pilotsById.get(pid);
                  const r = p ? pilotLookups.ranksBySlug.get(p.rankSlug) : undefined;
                  if (r && r.rankOrder > activeLeaderRankOrder) {
                    activeLeaderRankOrder = r.rankOrder;
                    activeLeaderShipIndex = sIdx;
                  }
                }
              });

              const synergy = evaluateSquadSynergy(
                bIdx,
                qSlot,
                sqPilotSlots,
                pilotDock.catalog,
                squadUnits.length,
                units
              );

              const behaviorLayers = synergy.layers.filter(
                (l) => l.layer !== 'base_loop' && l.summary && l.summary !== 'none'
              );
              const formationLayer = synergy.layers.find((l) => l.layer === 'formation');
              const formationOpt = resolveFormationOption(formationLayer?.summary, sq?.formation);
              const doctrineOpt = resolveDoctrineOption(
                behaviorLayers
                  .filter((l) => l.layer !== 'formation')
                  .map((l) => l.summary),
                sq?.doctrine
              );
              const formationDots = FORMATION_DOT_COORDS[formationOpt.value];
              const sqTelemetry = battalionTelemetry.bySquad[sqId] ?? { ehp: 0, dps: 0 };
              const ehpPct = Math.min(
                100,
                Math.round((sqTelemetry.ehp / battalionTelemetry.maxEhp) * 100)
              );
              const dpsPct = Math.min(
                100,
                Math.round((sqTelemetry.dps / battalionTelemetry.maxDps) * 100)
              );
              const auxTotalCount = synergy.auxSummaries.reduce((acc, ax) => acc + ax.count, 0);

              return (
                <div
                  key={sqId}
                  className={`group/squad relative bg-[rgba(9,14,26,0.78)] pl-2.5 pr-2 py-1.5 border flex flex-col gap-1.5 spa-snap ${
                    sqStyle.hasBlackBorder
                      ? 'border-black ring-1 ring-white/15'
                      : 'border-[var(--spa-border-dim)]'
                  }`}
                >
                  {/* Left-Edge Squad Accent Bar */}
                  <div
                    className="pointer-events-none absolute inset-y-0 left-0 w-[3px]"
                    style={{ backgroundColor: sqStyle.hex }}
                  />

                  {/* Minimal Single-Line Squad Header Strip */}
                  <div className="flex flex-wrap items-center justify-between gap-1.5 min-h-5">
                    <div
                      data-config-field={bindings?.name?.fieldId}
                      className={cn(
                        'flex items-center gap-1.5 min-w-0 spa-snap',
                        bindings?.name?.highlightClass
                      )}
                    >
                      <span
                        className={`size-4 inline-flex items-center justify-center spa-tabular text-[9px] font-black leading-none shrink-0 border ${chipTextClass} ${
                          sqStyle.hasBlackBorder
                            ? 'border-black ring-1 ring-white/35'
                            : 'border-transparent'
                        }`}
                        style={{ backgroundColor: sqStyle.hex }}
                      >
                        {sqId}
                      </span>

                      {readOnly ? (
                        <span className="h-5 px-1 inline-flex items-center text-[11px] font-sans font-semibold text-[var(--spa-text-primary)] truncate max-w-[160px]">
                          {sq?.name || `Squad ${sqId}`}
                        </span>
                      ) : (
                        <Input
                          type="text"
                          maxLength={32}
                          value={sq?.name ?? `Squad ${sqId}`}
                          onChange={(e) => handleUpdateSquadMeta(sqId, { name: e.target.value })}
                          aria-label={`Squad ${sqId} Label`}
                          className="h-5 px-1 py-0 bg-transparent border-transparent hover:bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-dim)] focus-visible:bg-[var(--spa-surface-well)] focus-visible:border-[var(--spa-cyan)] text-[11px] font-sans font-semibold text-[var(--spa-text-primary)] w-32 sm:w-40 spa-snap"
                        />
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {topRightExtras}
                      <span
                        className={`text-[11px] font-bold spa-tabular ${
                          cost > 0 ? 'text-[var(--spa-amber-hot)]' : 'text-[var(--spa-text-muted)]'
                        }`}
                      >
                        ${cost.toLocaleString()}
                      </span>
                      {!readOnly && (
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <button
                                type="button"
                                disabled={squadUnits.length === 0}
                                tabIndex={squadUnits.length > 0 ? 0 : -1}
                                aria-label={`Clear Squad ${sqId}`}
                                onClick={() => handleClearSquad(sqId)}
                                className={`size-4 shrink-0 inline-flex items-center justify-center spa-chamfer-sm border border-[var(--spa-border-danger)] bg-[var(--spa-danger-dim)] hover:bg-[rgba(255,59,92,0.3)] text-[#ff9bb0] spa-snap ${
                                  squadUnits.length > 0
                                    ? 'opacity-0 group-hover/squad:opacity-100 focus-visible:opacity-100 cursor-pointer'
                                    : 'invisible pointer-events-none'
                                }`}
                              />
                            }
                          >
                            <Trash2 className="size-2.5" />
                          </TooltipTrigger>
                          <TooltipContent side="top" className="font-mono text-[10px]">
                            Clear Squad [{sqId}]
                          </TooltipContent>
                        </Tooltip>
                      )}
                    </div>
                  </div>

                  {/* Row Body: Responsive Wrapping 2:3 Pilot Bay Grid + 96px Right-Hand Telemetry Spine */}
                  <div className="flex flex-col sm:flex-row items-stretch gap-2.5">
                    {/* Left: Responsive 2:3 PilotBayCard Grid */}
                    <div
                      data-config-field={bindings?.units?.fieldId}
                      className={cn(
                        'flex-1 min-w-0',
                        BAY_GRID_CLASS,
                        bindings?.units?.highlightClass
                      )}
                    >
                      {FORMATION_SLOTS.map((slotIdx) => {
                        const unitClass = squadUnits[slotIdx];
                        const cfg = unitClass ? units[unitClass] : null;
                        const pid = sq?.pilotIds?.[slotIdx] ?? 0;
                        const pilot = pid > 0 ? pilotLookups.pilotsById.get(pid) : undefined;
                        const rank = pilot ? pilotLookups.ranksBySlug.get(pilot.rankSlug) : undefined;
                        const faction = pilot
                          ? pilotLookups.factionsByKey.get(pilot.factionSlug)
                          : undefined;
                        const slotKey = fleetSlotKey(bIdx, qSlot, slotIdx);
                        const slotErr = pilotDock.slotErrors.get(slotKey);
                        const isSlotConflict =
                          conflict.squadMapConflict || conflict.incompatibleSlots.has(slotIdx);
                        const prefMatched = Boolean(
                          pilot && unitClass && pilot.preferredUnitClass === unitClass
                        );
                        const isLeaderSlot =
                          pilot !== undefined && activeLeaderShipIndex === slotIdx;

                        const pilotDoctrines =
                          pilot && Array.isArray(pilot.doctrineIds)
                            ? pilot.doctrineIds
                                .map((id) => pilotLookups.doctrinesById.get(id))
                                .filter((d): d is NonNullable<typeof d> => Boolean(d))
                            : [];
                        const pilotSkills =
                          pilot && Array.isArray(pilot.skillIds)
                            ? pilot.skillIds
                                .map((id) => pilotLookups.skillsById.get(id))
                                .filter((s): s is NonNullable<typeof s> => Boolean(s))
                            : [];
                        const pilotPerks =
                          pilot && Array.isArray(pilot.perkIds)
                            ? pilot.perkIds
                                .map((id) => pilotLookups.perksById.get(id))
                                .filter((p): p is NonNullable<typeof p> => Boolean(p))
                            : [];

                        const droneFallbackLabel =
                          !pilot && unitClass && cfg && !cfg.isCommandShip
                            ? resolveDroneFallbackLabel(unitClass, units, pilotDock.catalog)
                            : null;

                        const unitDps = cfg ? computeUnitDps(cfg) : 0;
                        const useCargoBar = Boolean(
                          cfg && (cfg.isHarvester || (unitDps === 0 && cfg.cargoCapacity > 0))
                        );
                        const shieldBarPct = cfg
                          ? Math.min(100, Math.round((cfg.shieldBase / unitStatMax.maxShield) * 100))
                          : 0;
                        const hullBarPct = cfg
                          ? Math.min(100, Math.round((cfg.hullBase / unitStatMax.maxHull) * 100))
                          : 0;
                        const thirdBarPct = cfg
                          ? useCargoBar
                            ? Math.min(
                                100,
                                Math.round((cfg.cargoCapacity / unitStatMax.maxCargo) * 100)
                              )
                            : Math.min(100, Math.round((unitDps / unitStatMax.maxDps) * 100))
                          : 0;

                        const isDraggable = !readOnly && Boolean(unitClass);
                        const isDraggingSelf =
                          dragState?.squadId === sqId && dragState?.fromIdx === slotIdx;
                        const isDropTarget =
                          dragState !== null &&
                          dragState.squadId === sqId &&
                          dragState.fromIdx !== slotIdx &&
                          dragOverSlot?.squadId === sqId &&
                          dragOverSlot?.slotIdx === slotIdx;

                        const openEnlist = () => {
                          if (readOnly) return;
                          if (!unitClass) {
                            setPickerTarget({ squadId: sqId, replaceSlotIdx: null });
                            return;
                          }
                          pilotDock.onOpenPilotEnlistment?.({
                            squadId: sqId,
                            battalionIndex: bIdx,
                            squadSlot: qSlot,
                            shipIndex: slotIdx,
                            unitClass,
                          });
                        };

                        const openHullDocker = () => {
                          if (readOnly) return;
                          setPickerTarget({
                            squadId: sqId,
                            replaceSlotIdx: unitClass ? slotIdx : null,
                          });
                        };

                        return (
                          <PilotBayCard
                            key={slotIdx}
                            sqId={sqId}
                            slotIdx={slotIdx}
                            unitClass={unitClass}
                            cfg={cfg}
                            pilot={pilot}
                            rank={rank}
                            faction={faction}
                            pilotDoctrines={pilotDoctrines}
                            pilotSkills={pilotSkills}
                            pilotPerks={pilotPerks}
                            droneFallbackLabel={droneFallbackLabel}
                            slotErr={slotErr}
                            isSlotConflict={isSlotConflict}
                            conflictReason={conflict.reason}
                            prefMatched={prefMatched}
                            isLeaderSlot={isLeaderSlot}
                            readOnly={readOnly}
                            shieldBarPct={shieldBarPct}
                            hullBarPct={hullBarPct}
                            thirdBarPct={thirdBarPct}
                            useCargoBar={useCargoBar}
                            isDraggable={isDraggable}
                            isDraggingSelf={isDraggingSelf}
                            isDropTarget={isDropTarget}
                            onDragStart={(e) => {
                              if (!isDraggable) return;
                              setDragState({ squadId: sqId, fromIdx: slotIdx });
                              e.dataTransfer.effectAllowed = 'move';
                              try {
                                e.dataTransfer.setData('text/plain', `${sqId}:${slotIdx}`);
                              } catch {
                                // Ignore dataTransfer errors in restricted environments
                              }
                            }}
                            onDragOver={(e) => {
                              if (!dragState || dragState.squadId !== sqId) return;
                              e.preventDefault();
                              e.dataTransfer.dropEffect = 'move';
                              if (
                                dragOverSlot?.squadId !== sqId ||
                                dragOverSlot?.slotIdx !== slotIdx
                              ) {
                                setDragOverSlot({ squadId: sqId, slotIdx });
                              }
                            }}
                            onDragLeave={() => {
                              if (
                                dragOverSlot?.squadId === sqId &&
                                dragOverSlot?.slotIdx === slotIdx
                              ) {
                                setDragOverSlot(null);
                              }
                            }}
                            onDrop={(e) => {
                              if (!dragState || dragState.squadId !== sqId) return;
                              e.preventDefault();
                              const fromIdx = dragState.fromIdx;
                              setDragState(null);
                              setDragOverSlot(null);
                              handleDropSwapSlot(sqId, fromIdx, slotIdx);
                            }}
                            onDragEnd={() => {
                              setDragState(null);
                              setDragOverSlot(null);
                            }}
                            onOpenEnlist={openEnlist}
                            onOpenHullDocker={openHullDocker}
                            onUndockUnit={() => handleUndockSquadUnit(sqId, slotIdx)}
                            onInspectPilot={pilotDock.onInspectPilot}
                            onClearPilot={
                              pilotDock.onClearPilot
                                ? () => pilotDock.onClearPilot?.(sqId, slotIdx)
                                : undefined
                            }
                          />
                        );
                      })}
                    </div>

                    {/* Right-Hand Emergence Data Panel (220px default) */}
                    <div
                      data-ui-id="fleet.emergence_panel"
                      className="w-full sm:w-[var(--spa-layout-fleet-dock-side-w,220px)] shrink-0 flex flex-col justify-between gap-1.5 border-t sm:border-t-0 sm:border-l border-white/10 pt-1.5 sm:pt-0 sm:pl-2.5"
                    >
                      {squadUnits.length === 0 ? (
                        <div className="w-full h-full flex items-center justify-center text-[10px] font-mono text-slate-600">
                          No hulls docked
                        </div>
                      ) : (
                        <>
                          {/* 1. Chain-of-Command LED + Squad Leader */}
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <div className="flex flex-col gap-1 cursor-default min-w-0" />
                              }
                            >
                              <div className="flex items-center justify-between gap-1.5 text-[8.5px] font-mono leading-none">
                                <span className="uppercase text-slate-400 shrink-0">
                                  CHAIN{' '}
                                  <strong
                                    className={cn(
                                      'spa-tabular',
                                      synergy.fullChainOfCommand
                                        ? 'text-emerald-300'
                                        : 'text-slate-200'
                                    )}
                                  >
                                    {synergy.presentChainTiers.size}/5
                                  </strong>
                                </span>
                                <span
                                  className={cn(
                                    'truncate text-right',
                                    synergy.leaderName ? 'text-amber-200/95' : 'text-slate-500'
                                  )}
                                >
                                  {synergy.leaderName || 'Unled Drones'}
                                </span>
                              </div>
                              <div className="flex items-center gap-[2px]">
                                {FORMATION_SLOTS.map((pipIdx) => {
                                  const lit = pipIdx < synergy.presentChainTiers.size;
                                  return (
                                    <span
                                      key={pipIdx}
                                      className={cn(
                                        'h-1.5 flex-1 rounded-[1px]',
                                        lit
                                          ? synergy.fullChainOfCommand
                                            ? 'bg-emerald-400 shadow-[0_0_4px_rgba(52,211,153,0.75)]'
                                            : 'bg-amber-400'
                                          : 'bg-slate-800/90'
                                      )}
                                    />
                                  );
                                })}
                              </div>
                            </TooltipTrigger>
                            <TooltipContent side="left" className="w-56 font-sans text-[11px]">
                              <div className="font-semibold text-white mb-0.5">
                                Chain of Command ({synergy.presentChainTiers.size}/5)
                              </div>
                              {synergy.leaderName ? (
                                <div className="text-amber-200 text-[10.5px]">
                                  Lead: {synergy.leaderName} ·{' '}
                                  {formatSnakeLabel(synergy.leaderPlacementPref)}
                                </div>
                              ) : (
                                <div className="text-slate-400 text-[10.5px]">
                                  Unled Drone Squad
                                </div>
                              )}
                              {synergy.fullChainOfCommand && (
                                <div className="text-emerald-300 text-[10px] mt-0.5">
                                  Full 5/5 Chain of Command Active
                                </div>
                              )}
                            </TooltipContent>
                          </Tooltip>

                          {/* 2. Emergent Formation + Doctrine Readout */}
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <div className="h-6 px-1.5 rounded bg-slate-950/75 border border-slate-800/90 flex items-center justify-between gap-1.5 cursor-default min-w-0" />
                              }
                            >
                              <div className="flex items-center gap-1 min-w-0">
                                <svg
                                  viewBox="0 0 28 16"
                                  className="w-6 h-3.5 shrink-0"
                                  aria-hidden="true"
                                >
                                  {formationDots.map(([cx, cy], idx) => (
                                    <circle
                                      key={idx}
                                      cx={cx}
                                      cy={cy}
                                      r={idx === 0 ? 1.8 : 1.4}
                                      fill={
                                        idx < squadUnits.length
                                          ? formationOpt.dotColor
                                          : 'rgba(148,163,184,0.28)'
                                      }
                                    />
                                  ))}
                                </svg>
                                <span className="font-mono text-[8.5px] text-slate-200 truncate">
                                  {formationOpt.label}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 min-w-0 max-w-[54%]">
                                <span
                                  aria-hidden="true"
                                  className="size-2 rounded-full border border-black/80 shrink-0"
                                  style={{ backgroundColor: doctrineOpt.dotColor }}
                                />
                                <span className="font-mono text-[8.5px] text-cyan-200/90 truncate">
                                  {doctrineOpt.label}
                                </span>
                              </div>
                            </TooltipTrigger>
                            <TooltipContent side="left" className="w-60 font-sans text-[11px] p-2">
                              <div className="font-mono text-[9.5px] uppercase text-slate-400 mb-1">
                                Tactical Behavior Stack
                              </div>
                              {behaviorLayers.length > 0 ? (
                                <div className="flex flex-col gap-1">
                                  {behaviorLayers.map((l) => (
                                    <div key={l.layer} className="leading-snug">
                                      <span className="text-slate-400">{l.label}: </span>
                                      <span
                                        className={
                                          l.active ? 'text-cyan-200 font-medium' : 'text-slate-300'
                                        }
                                      >
                                        {formatSnakeLabel(l.summary)}
                                      </span>
                                      <span className="text-[10px] text-slate-500">
                                        {' '}
                                        ({l.active ? l.officerName : 'Drone'})
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="text-slate-300">
                                  {formationOpt.label} · {doctrineOpt.label}
                                </div>
                              )}
                            </TooltipContent>
                          </Tooltip>

                          {/* 3. Squad EHP & DPS Bars + Numeric Readouts */}
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <div className="flex flex-col gap-1 cursor-default min-w-0" />
                              }
                            >
                              <div className="flex items-center gap-1.5">
                                <span className="w-6 text-[8px] font-mono font-bold text-emerald-300/90 leading-none shrink-0">
                                  EHP
                                </span>
                                <div className="flex-1 h-1.5 bg-slate-900/90 rounded-[1px] overflow-hidden">
                                  <div
                                    className="h-full bg-gradient-to-r from-sky-400 to-emerald-400"
                                    style={{ width: `${ehpPct}%` }}
                                  />
                                </div>
                                <span className="w-11 text-right text-[8.5px] font-mono font-bold spa-tabular text-emerald-200 leading-none shrink-0">
                                  {sqTelemetry.ehp.toLocaleString()}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="w-6 text-[8px] font-mono font-bold text-orange-300/90 leading-none shrink-0">
                                  DPS
                                </span>
                                <div className="flex-1 h-1.5 bg-slate-900/90 rounded-[1px] overflow-hidden">
                                  <div
                                    className="h-full bg-gradient-to-r from-amber-400 to-orange-400"
                                    style={{ width: `${dpsPct}%` }}
                                  />
                                </div>
                                <span className="w-11 text-right text-[8.5px] font-mono font-bold spa-tabular text-orange-200 leading-none shrink-0">
                                  {sqTelemetry.dps.toLocaleString()}/s
                                </span>
                              </div>
                            </TooltipTrigger>
                            <TooltipContent side="left" className="font-mono text-[10px]">
                              <div>EHP: {sqTelemetry.ehp.toLocaleString()}</div>
                              <div>DPS: {sqTelemetry.dps.toLocaleString()}/s</div>
                            </TooltipContent>
                          </Tooltip>

                          {/* 4. 3×2 Emergence Telemetry Chips (Icon + Tag + Count) */}
                          <div className="grid grid-cols-3 gap-1 shrink-0">
                            {/* Affinity */}
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <div
                                    className={cn(
                                      'h-5 px-1 rounded border flex items-center justify-between gap-0.5 text-[8px] font-mono spa-tabular cursor-default',
                                      synergy.activeAffinityEffects.length > 0
                                        ? 'border-emerald-500/60 bg-emerald-950/60 text-emerald-200'
                                        : 'border-slate-800/80 bg-slate-950/50 text-slate-600'
                                    )}
                                  />
                                }
                              >
                                <span className="inline-flex items-center gap-0.5">
                                  <Award className="size-2.5 shrink-0" />
                                  <span>AFF</span>
                                </span>
                                <span className="font-bold">{synergy.activeAffinityEffects.length}</span>
                              </TooltipTrigger>
                              <TooltipContent side="left" className="w-56 font-sans text-[11px]">
                                <div className="font-semibold text-emerald-200 mb-0.5">
                                  Hull Affinities ({synergy.activeAffinityEffects.length})
                                </div>
                                {synergy.activeAffinityEffects.length > 0 ? (
                                  synergy.activeAffinityEffects.map((ef, i) => (
                                    <div key={i} className="text-[10.5px] text-slate-200">
                                      <strong>{ef.perkName}</strong> ({ef.sourceName}): {ef.statSummary}
                                    </div>
                                  ))
                                ) : (
                                  <div className="text-slate-400">No active affinity perks</div>
                                )}
                              </TooltipContent>
                            </Tooltip>

                            {/* Squad Auras */}
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <div
                                    className={cn(
                                      'h-5 px-1 rounded border flex items-center justify-between gap-0.5 text-[8px] font-mono spa-tabular cursor-default',
                                      synergy.activeSquadAuras.length > 0
                                        ? 'border-cyan-500/60 bg-cyan-950/60 text-cyan-200'
                                        : 'border-slate-800/80 bg-slate-950/50 text-slate-600'
                                    )}
                                  />
                                }
                              >
                                <span className="inline-flex items-center gap-0.5">
                                  <Crown className="size-2.5 shrink-0" />
                                  <span>AUR</span>
                                </span>
                                <span className="font-bold">{synergy.activeSquadAuras.length}</span>
                              </TooltipTrigger>
                              <TooltipContent side="left" className="w-56 font-sans text-[11px]">
                                <div className="font-semibold text-cyan-200 mb-0.5">
                                  Squad Auras ({synergy.activeSquadAuras.length})
                                </div>
                                {synergy.activeSquadAuras.length > 0 ? (
                                  synergy.activeSquadAuras.map((ef, i) => (
                                    <div key={i} className="text-[10.5px] text-slate-200">
                                      <strong>{ef.perkName}</strong> ({ef.sourceName}): {ef.statSummary}
                                    </div>
                                  ))
                                ) : (
                                  <div className="text-slate-400">No active squad auras</div>
                                )}
                              </TooltipContent>
                            </Tooltip>

                            {/* Chain Perks */}
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <div
                                    className={cn(
                                      'h-5 px-1 rounded border flex items-center justify-between gap-0.5 text-[8px] font-mono spa-tabular cursor-default',
                                      synergy.activeChainPerks.length > 0
                                        ? 'border-amber-400/70 bg-amber-950/60 text-amber-200'
                                        : 'border-slate-800/80 bg-slate-950/50 text-slate-600'
                                    )}
                                  />
                                }
                              >
                                <span className="inline-flex items-center gap-0.5">
                                  <Sparkles className="size-2.5 shrink-0" />
                                  <span>CHN</span>
                                </span>
                                <span className="font-bold">{synergy.activeChainPerks.length}</span>
                              </TooltipTrigger>
                              <TooltipContent side="left" className="w-56 font-sans text-[11px]">
                                <div className="font-semibold text-amber-200 mb-0.5">
                                  Chain Perks ({synergy.activeChainPerks.length})
                                </div>
                                {synergy.activeChainPerks.length > 0 ? (
                                  synergy.activeChainPerks.map((ef, i) => (
                                    <div key={i} className="text-[10.5px] text-slate-200">
                                      5/5 {ef.statSummary}
                                    </div>
                                  ))
                                ) : (
                                  <div className="text-slate-400">
                                    Requires 5/5 Chain of Command
                                  </div>
                                )}
                              </TooltipContent>
                            </Tooltip>

                            {/* Active Skills */}
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <div
                                    className={cn(
                                      'h-5 px-1 rounded border flex items-center justify-between gap-0.5 text-[8px] font-mono spa-tabular cursor-default',
                                      synergy.activeSkills.length > 0
                                        ? 'border-indigo-400/60 bg-indigo-950/60 text-indigo-200'
                                        : 'border-slate-800/80 bg-slate-950/50 text-slate-600'
                                    )}
                                  />
                                }
                              >
                                <span className="inline-flex items-center gap-0.5">
                                  <Zap className="size-2.5 shrink-0" />
                                  <span>SKL</span>
                                </span>
                                <span className="font-bold">{synergy.activeSkills.length}</span>
                              </TooltipTrigger>
                              <TooltipContent side="left" className="w-56 font-sans text-[11px]">
                                <div className="font-semibold text-indigo-200 mb-0.5">
                                  Active Skills ({synergy.activeSkills.length})
                                </div>
                                {synergy.activeSkills.length > 0 ? (
                                  synergy.activeSkills.map((sk, i) => (
                                    <div key={i} className="text-[10.5px] text-slate-200">
                                      {sk.skillName} ({Math.round(sk.cooldownSec)}s)
                                    </div>
                                  ))
                                ) : (
                                  <div className="text-slate-400">No active pilot skills</div>
                                )}
                              </TooltipContent>
                            </Tooltip>

                            {/* Drones */}
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <div
                                    className={cn(
                                      'h-5 px-1 rounded border flex items-center justify-between gap-0.5 text-[8px] font-mono spa-tabular cursor-default',
                                      synergy.droneCount > 0
                                        ? 'border-slate-600 bg-slate-900/80 text-slate-200'
                                        : 'border-slate-800/80 bg-slate-950/50 text-slate-600'
                                    )}
                                  />
                                }
                              >
                                <span className="inline-flex items-center gap-0.5">
                                  <Bot className="size-2.5 shrink-0" />
                                  <span>DRN</span>
                                </span>
                                <span className="font-bold">{synergy.droneCount}</span>
                              </TooltipTrigger>
                              <TooltipContent side="left" className="w-56 font-sans text-[11px]">
                                <div className="font-semibold text-slate-200 mb-0.5">
                                  Unpiloted Drones ({synergy.droneCount})
                                </div>
                                <div className="text-[10.5px] text-slate-300">
                                  {synergy.droneCount === 0
                                    ? 'All hulls piloted'
                                    : synergy.slottedCount > 0
                                    ? 'Drones follow squad officer AI'
                                    : resolveSquadDroneFallbackSummary(
                                        squadUnits,
                                        sq?.pilotIds,
                                        units,
                                        pilotDock.catalog
                                      )}
                                </div>
                              </TooltipContent>
                            </Tooltip>

                            {/* Auxiliary Craft */}
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <div
                                    className={cn(
                                      'h-5 px-1 rounded border flex items-center justify-between gap-0.5 text-[8px] font-mono spa-tabular cursor-default',
                                      auxTotalCount > 0
                                        ? 'border-amber-500/60 bg-amber-950/50 text-amber-200'
                                        : 'border-slate-800/80 bg-slate-950/50 text-slate-600'
                                    )}
                                  />
                                }
                              >
                                <span>AUX</span>
                                <span className="font-bold">×{auxTotalCount}</span>
                              </TooltipTrigger>
                              <TooltipContent side="left" className="w-56 font-sans text-[11px]">
                                <div className="font-semibold text-amber-200 mb-0.5">
                                  Auxiliary Craft (×{auxTotalCount})
                                </div>
                                {synergy.auxSummaries.length > 0 ? (
                                  synergy.auxSummaries.map((ax, i) => (
                                    <div key={i} className="text-[10.5px] text-slate-200">
                                      {ax.count}× {formatUnitClassName(ax.unitClass)}
                                    </div>
                                  ))
                                ) : (
                                  <div className="text-slate-400">No command ship auxiliaries</div>
                                )}
                              </TooltipContent>
                            </Tooltip>
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  {footerExtras}
                </div>
              );
            }
          })}
        </div>
      </div>

      {/* Rapid Dock / Replace Unit Picker (<Dialog>) — 2:3 Unit Collector Cards */}
      <Dialog
        open={pickerTarget !== null}
        onOpenChange={(open) => {
          if (!open) setPickerTarget(null);
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="sm:max-w-4xl lg:max-w-5xl max-h-[86vh] flex flex-col border-0 bg-transparent p-0 shadow-none"
        >
          <TacticalFrame
            variant="bulkhead"
            chamfer="lg"
            accent="cyan"
            className="max-h-[86vh] min-h-0"
            contentClassName="flex flex-col overflow-hidden"
          >
            <DialogHeader className="shrink-0 px-4 py-3 bg-[rgba(8,12,22,0.94)] border-b border-[var(--spa-border-dim)]">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <DialogDescription className="text-[9px] font-mono uppercase tracking-[0.16em] text-[var(--spa-cyan)]">
                    {pickerTarget?.replaceSlotIdx !== null &&
                    pickerTarget?.replaceSlotIdx !== undefined
                      ? `Replace Slot #${pickerTarget.replaceSlotIdx + 1} · Click a ship to swap`
                      : 'Rapid Dock · Click ships to fill squad'}
                  </DialogDescription>
                  <DialogTitle className="font-display text-base font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
                    Squad [{pickerTarget?.squadId ?? 1}] ({pickerSquadUnits.length}/5)
                  </DialogTitle>
                  <p className="text-[9px] font-mono uppercase text-[var(--spa-text-muted)] mt-0.5">
                    All deployable chassis ({compatiblePickerUnits.length} available — AI behavior governed by assigned Pilots)
                  </p>
                </div>
                <ChamferButton
                  type="button"
                  variant="telemetry"
                  size="xs"
                  onClick={() => setPickerTarget(null)}
                >
                  Done
                </ChamferButton>
              </div>
            </DialogHeader>

            {pickerTarget !== null && (
              <ScrollArea className="flex-1 min-h-0 max-h-[68vh]">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 p-3">
                  {compatiblePickerUnits.length === 0 && (
                    <div className="col-span-full py-8 text-center font-mono text-xs text-[var(--spa-text-muted)]">
                      No enabled units are compatible with this doctrine.
                    </div>
                  )}
                  {compatiblePickerUnits.map((unit) => {
                    const isCurrentReplacement = replacingUnitClass === unit.unitClass;

                    return (
                      <UnitCcgCard
                        key={unit.unitClass}
                        unit={unit}
                        isCurrent={isCurrentReplacement}
                        selected={isCurrentReplacement}
                        compact
                        onClick={() => handleDockUnit(unit.unitClass)}
                      />
                    );
                  })}
                </div>
              </ScrollArea>
            )}
          </TacticalFrame>
        </DialogContent>
      </Dialog>
    </TacticalFrame>
  );
});
FleetDockCard.displayName = 'FleetDockCard';
