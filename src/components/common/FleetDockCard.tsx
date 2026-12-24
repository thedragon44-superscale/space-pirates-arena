// src/components/common/FleetDockCard.tsx
// Global canonical Pilot-First Fleet Docking Card (2 Battalions × 4 Squads × 5 Pilot/Hull Bays)
// shared across Arena Lobby, Barracks, Admin AI Naval Commander Studio, and Campaign Curated Loadout.
import React, { useEffect, useMemo, useState } from 'react';
import {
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
import type { PlayerFleetPilotSlot, PlayerPilotCatalogResponse } from '../../services/pilotFleetService';
import {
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
import { RankSymbolIcon } from './RankSymbolIcon';
import { UnitCcgCard } from './UnitCcgCard';

const SkinnedBayUnitImg: React.FC<{
  unitType: string;
  kitWireId?: number;
  alt: string;
  rotationDeg: number;
  className: string;
}> = React.memo(({ unitType, kitWireId, alt, rotationDeg, className }) => {
  const src = useSkinnedUnitThumbnail(unitType, kitWireId);
  if (!src) return null;
  return (
    <img
      src={src}
      alt={alt}
      style={{ transform: `rotate(${rotationDeg}deg)` }}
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
      variant="telemetry"
      chamfer="md"
      accent="amber"
      className={cn('font-mono select-none', className)}
      contentClassName="relative overflow-hidden p-2.5 gap-1.5"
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
      <div className="relative z-10 flex flex-wrap justify-between items-center gap-2 border-b border-[var(--spa-border-dim)] pb-1.5">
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

      {/* Squad Docking Bays (Active Battalion: 4 Squads × 5 Sync-Pair Bays + Telemetry Spine) */}
      <div
        className={cn(
          'relative z-10 flex flex-col gap-1.5 p-1.5 bg-[rgba(6,10,18,0.66)] border spa-snap',
          activeBattalion === 2
            ? 'border-black ring-2 ring-black/90 outline outline-1 outline-[rgba(0,229,255,0.28)]'
            : 'border-[var(--spa-border-dim)]'
        )}
      >
        <div className="grid grid-cols-1 gap-1.5">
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
                    <div className="flex-1 min-w-0 grid grid-cols-5 gap-1.5">
                      {FORMATION_SLOTS.map((slotIdx) => (
                        <div
                          key={slotIdx}
                          className="h-[124px] sm:h-[130px] rounded border border-slate-800/80 bg-slate-950/65"
                        />
                      ))}
                    </div>
                    <div className="w-full sm:w-[96px] shrink-0 flex flex-col justify-between gap-1.5 py-0.5">
                      <div className="h-2 w-full rounded bg-slate-900/75" />
                      <div className="h-6 w-full rounded bg-slate-900/65" />
                      <div className="h-6 w-full rounded bg-slate-900/60" />
                      <div className="h-10 w-full rounded bg-slate-900/55" />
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

              const thumbClip =
                'polygon(6px 0, calc(100% - 6px) 0, 100% 6px, 100% calc(100% - 6px), calc(100% - 6px) 100%, 6px 100%, 0 calc(100% - 6px), 0 6px)';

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

                  {/* Row Body: 5-Column Fused Sync-Pair CCG Bays + 96px Right-Hand Telemetry Spine */}
                  <div className="flex flex-col sm:flex-row items-stretch gap-2">
                    {/* Left: 5-Column Fused Sync-Pair Bay Grid */}
                    <div
                      data-config-field={bindings?.units?.fieldId}
                      className={cn(
                        'flex-1 min-w-0 grid grid-cols-5 gap-1.5',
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
                        const isCmdShip = Boolean(cfg?.isCommandShip);
                        const prefMatched = Boolean(
                          pilot && unitClass && pilot.preferredUnitClass === unitClass
                        );
                        const isLeaderSlot =
                          pilot !== undefined && activeLeaderShipIndex === slotIdx;
                        const spriteUrl = unitClass ? getUnitSpriteUrl(unitClass) : '';
                        const hullDisplayName = cfg
                          ? cfg.displayName || formatUnitClassName(unitClass)
                          : '';
                        const spriteRotDeg = unitClass ? getUnitDisplayRotationDeg(unitClass) : 0;

                        const frameCol =
                          (pilot?.cardFrameColor || '').trim() ||
                          (rank?.accentColor || '').trim() ||
                          '#64748b';
                        const frameSec =
                          (pilot?.cardFrameColor || '').trim()
                            ? frameCol
                            : (rank?.accentColorSecondary || '').trim() || frameCol;
                        const railCol =
                          (pilot?.cardRailColor || '').trim() ||
                          (faction?.accentColor || '').trim() ||
                          '#38bdf8';
                        const portraitUrl = pilot
                          ? resolveNarrativeMediaUrl(pilot.portraitAssetKey)
                          : '';
                        const bgUrl = pilot
                          ? resolveNarrativeMediaUrl(pilot.backgroundAssetKey)
                          : '';
                        const initials = pilot
                          ? pilot.name
                              .split(/\s+/)
                              .filter(Boolean)
                              .slice(0, 2)
                              .map((w) => w[0]?.toUpperCase() ?? '')
                              .join('')
                          : '';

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
                          <div
                            key={slotIdx}
                            draggable={isDraggable}
                            onDragStart={(e) => {
                              if (!isDraggable) return;
                              setDragState({ squadId: sqId, fromIdx: slotIdx });
                              e.dataTransfer.effectAllowed = 'move';
                              try {
                                e.dataTransfer.setData(
                                  'text/plain',
                                  `${sqId}:${slotIdx}`
                                );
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
                            className={cn(
                              'relative h-[124px] sm:h-[130px] min-w-0 transition-opacity select-none',
                              isDraggingSelf && 'opacity-45',
                              isDropTarget &&
                                'outline outline-2 outline-cyan-400 outline-offset-1 rounded-[4px]'
                            )}
                          >
                            {unitClass && cfg ? (
                              /* FUSED SYNC-PAIR OR HOLO-BLUEPRINT DRONE CARD */
                              <div
                                style={{
                                  clipPath: thumbClip,
                                  background:
                                    slotErr || isSlotConflict
                                      ? '#f87171'
                                      : pilot
                                      ? `linear-gradient(155deg, ${frameCol} 0%, ${frameSec} 55%, ${frameCol} 100%)`
                                      : isCmdShip
                                      ? 'linear-gradient(155deg, #f59e0b 0%, #b45309 100%)'
                                      : 'linear-gradient(155deg, #334155 0%, #1e293b 100%)',
                                  padding: pilot ? '2px' : '1px',
                                }}
                                className={cn(
                                  'w-full h-full transition',
                                  !readOnly && 'hover:brightness-110'
                                )}
                              >
                                <div
                                  className="relative w-full h-full flex flex-col overflow-hidden bg-[#070b14]"
                                  style={{ clipPath: thumbClip }}
                                >
                                  {pilot ? (
                                    /* =======================================
                                       UPPER ~68% PILOT ZONE (SYNC-PAIR)
                                       ======================================= */
                                    <Tooltip>
                                      <TooltipTrigger
                                        render={
                                          <div
                                            role={readOnly ? undefined : 'button'}
                                            tabIndex={readOnly ? undefined : 0}
                                            onClick={readOnly ? undefined : openEnlist}
                                            onKeyDown={
                                              readOnly
                                                ? undefined
                                                : (e) => {
                                                    if (e.key === 'Enter' || e.key === ' ') {
                                                      e.preventDefault();
                                                      openEnlist();
                                                    }
                                                  }
                                            }
                                            aria-label={`${readOnly ? '' : 'Swap pilot '}${pilot.name} in Squad ${sqId} bay ${slotIdx + 1}`}
                                            className={cn(
                                              'group/pbay relative flex-[68] min-h-0 w-full overflow-hidden bg-[#070b14]',
                                              readOnly ? 'cursor-default' : 'cursor-pointer'
                                            )}
                                          />
                                        }
                                      >
                                        {bgUrl && (
                                          <img
                                            src={bgUrl}
                                            alt=""
                                            aria-hidden="true"
                                            className="absolute inset-0 w-full h-full object-cover opacity-75 pointer-events-none"
                                            draggable={false}
                                          />
                                        )}
                                        <div
                                          className="absolute inset-0 pointer-events-none"
                                          style={{
                                            background:
                                              'linear-gradient(180deg, rgba(6,10,18,0.38) 0%, rgba(6,10,18,0.08) 52%, rgba(6,10,18,0.62) 100%)',
                                          }}
                                        />

                                        {/* Left & Right Faction Energy Rails */}
                                        <span
                                          aria-hidden="true"
                                          className="absolute left-[2px] top-[16%] bottom-[12%] w-[2px] rounded-full z-10 pointer-events-none"
                                          style={{ backgroundColor: railCol }}
                                        />
                                        <span
                                          aria-hidden="true"
                                          className="absolute right-[2px] top-[16%] bottom-[12%] w-[2px] rounded-full z-10 pointer-events-none"
                                          style={{ backgroundColor: railCol }}
                                        />

                                        {/* Portrait or Initials */}
                                        {portraitUrl ? (
                                          <img
                                            src={portraitUrl}
                                            alt={pilot.name}
                                            style={buildSpriteTransformStyle(
                                              mergeSpriteFraming(
                                                defaultSpriteFraming(false),
                                                pilot.portraitFraming
                                              )
                                            )}
                                            className="absolute inset-0 w-full h-full object-contain object-bottom pt-1.5 pointer-events-none drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]"
                                            draggable={false}
                                          />
                                        ) : (
                                          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                            <span
                                              className="font-display font-black text-sm tracking-tight"
                                              style={{ color: frameCol }}
                                            >
                                              {initials || 'PL'}
                                            </span>
                                          </div>
                                        )}

                                        {/* Top-Left Affinity ★ & Commander Crown Pips */}
                                        {(prefMatched || isLeaderSlot) && (
                                          <div className="absolute top-[3px] left-[3px] z-10 flex flex-col gap-0.5 pointer-events-none">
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

                                        {/* Top-Right Riveted Rank Medallion */}
                                        <div
                                          className="absolute top-[2px] right-[2px] z-10 size-[20px] rounded-full border flex items-center justify-center bg-[#080c16]/95 shadow pointer-events-none"
                                          style={{ borderColor: frameCol }}
                                        >
                                          <RankSymbolIcon
                                            symbolKey={rank?.symbolKey}
                                            rankSlug={pilot.rankSlug}
                                            primaryColor={frameCol}
                                            secondaryColor={frameSec}
                                            size={12}
                                            variant="medallion"
                                          />
                                        </div>

                                        {/* Bottom-Right Hover Inspect / Clear Micro-Buttons */}
                                        {!readOnly &&
                                          (pilotDock.onInspectPilot || pilotDock.onClearPilot) && (
                                            <div className="absolute bottom-[3px] right-[3px] z-20 flex items-center gap-0.5 opacity-0 group-hover/pbay:opacity-100 focus-within:opacity-100 transition-opacity">
                                              {pilotDock.onInspectPilot && (
                                                <button
                                                  type="button"
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    pilotDock.onInspectPilot?.(pilot.pilotId);
                                                  }}
                                                  aria-label={`Inspect ${pilot.name}`}
                                                  className="size-4 rounded bg-slate-950/95 border border-amber-400/70 flex items-center justify-center text-amber-300 hover:bg-amber-500 hover:text-slate-950 cursor-pointer"
                                                >
                                                  <GitBranch className="size-2.5" />
                                                </button>
                                              )}
                                              {pilotDock.onClearPilot && (
                                                <button
                                                  type="button"
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    pilotDock.onClearPilot?.(sqId, slotIdx);
                                                  }}
                                                  aria-label={`Unassign ${pilot.name} (revert to Drone)`}
                                                  className="size-4 rounded bg-slate-950/95 border border-rose-500/70 flex items-center justify-center text-rose-300 hover:bg-rose-500 hover:text-white cursor-pointer"
                                                >
                                                  <X className="size-2.5" />
                                                </button>
                                              )}
                                            </div>
                                          )}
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
                                                {isLeaderSlot && (
                                                  <Crown className="size-3 text-amber-300 shrink-0" />
                                                )}
                                                <span className="truncate">{pilot.name}</span>
                                              </div>
                                              {pilot.callsign && (
                                                <div
                                                  className="font-mono text-[9.5px] uppercase tracking-wider truncate"
                                                  style={{ color: frameCol }}
                                                >
                                                  {pilot.callsign}
                                                </div>
                                              )}
                                            </div>
                                            <div className="flex items-center gap-1 shrink-0">
                                              <RankSymbolIcon
                                                symbolKey={rank?.symbolKey}
                                                rankSlug={pilot.rankSlug}
                                                primaryColor={frameCol}
                                                secondaryColor={frameSec}
                                                size={15}
                                              />
                                              <span className="font-mono text-[10px] text-amber-200">
                                                {rank?.displayName ?? pilot.rankSlug}
                                              </span>
                                            </div>
                                          </div>

                                          <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px] text-slate-300">
                                            <span>
                                              {faction?.name || formatSnakeLabel(pilot.factionSlug)}
                                            </span>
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
                                              <span className="text-slate-400">
                                                Universal Hull Affinity
                                              </span>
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
                                                .map(
                                                  (s) =>
                                                    `${s.displayName} (${Math.round(s.cooldownSec)}s)`
                                                )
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
                                              Click to enlist · Drag bay to reorder · × to revert to Drone
                                            </div>
                                          )}
                                        </div>
                                      </TooltipContent>
                                    </Tooltip>
                                  ) : (
                                    /* =======================================
                                       HOLO-BLUEPRINT DRONE STATE (UPPER ~68%)
                                       ======================================= */
                                    <Tooltip>
                                      <TooltipTrigger
                                        render={
                                          <div
                                            role={readOnly ? undefined : 'button'}
                                            tabIndex={readOnly ? undefined : 0}
                                            onClick={readOnly ? undefined : openEnlist}
                                            onKeyDown={
                                              readOnly
                                                ? undefined
                                                : (e) => {
                                                    if (e.key === 'Enter' || e.key === ' ') {
                                                      e.preventDefault();
                                                      openEnlist();
                                                    }
                                                  }
                                            }
                                            aria-label={`${readOnly ? 'Drone ' : 'Enlist pilot for drone '}${hullDisplayName} in Squad ${sqId} bay ${slotIdx + 1}`}
                                            style={BLUEPRINT_GRID_STYLE}
                                            className={cn(
                                              'group/pbay relative flex-[68] min-h-0 w-full flex items-center justify-center overflow-hidden',
                                              readOnly ? 'cursor-default' : 'cursor-pointer'
                                            )}
                                          />
                                        }
                                      >
                                        {spriteUrl ? (
                                          <img
                                            src={spriteUrl}
                                            alt={hullDisplayName}
                                            style={{
                                              transform: `rotate(${spriteRotDeg}deg)`,
                                            }}
                                            className="size-11 sm:size-12 object-contain pointer-events-none opacity-90 drop-shadow-[0_0_8px_rgba(34,211,238,0.35)]"
                                            draggable={false}
                                          />
                                        ) : (
                                          <span className="font-mono text-[10px] font-bold uppercase text-cyan-200/80">
                                            {hullDisplayName.slice(0, 3)}
                                          </span>
                                        )}

                                        {/* Top-Right Bot or Command Lock Pip */}
                                        <span
                                          aria-hidden="true"
                                          className={cn(
                                            'absolute top-[3px] right-[3px] z-10 size-[18px] rounded-full border flex items-center justify-center shadow pointer-events-none',
                                            isCmdShip
                                              ? 'bg-amber-950/95 border-amber-400/90 text-amber-300'
                                              : 'bg-slate-950/90 border-cyan-500/50 text-cyan-300/90'
                                          )}
                                        >
                                          {isCmdShip ? (
                                            <Lock className="size-2.5" />
                                          ) : (
                                            <Bot className="size-2.5" />
                                          )}
                                        </span>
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
                                          {!isCmdShip &&
                                            (() => {
                                              const droneFallbackLabel = resolveDroneFallbackLabel(
                                                unitClass,
                                                units,
                                                pilotDock.catalog
                                              );
                                              return droneFallbackLabel ? (
                                                <div className="font-mono text-[10px] text-cyan-300/90 leading-snug">
                                                  {droneFallbackLabel}
                                                </div>
                                              ) : null;
                                            })()}
                                          <div className="text-[11px] text-slate-300 leading-snug">
                                            {isCmdShip
                                              ? readOnly
                                                ? 'Command Ships require an Admiral-tier pilot (configure in Barracks).'
                                                : 'Command Ships require an Admiral-tier pilot. Click to enlist.'
                                              : readOnly
                                              ? 'Unpiloted drones fall back to squad officer AI behavior (or class drone protocol if unled).'
                                              : 'Click upper blueprint to enlist a pilot · Click hull plate below to swap chassis · Drag bay to reorder.'}
                                          </div>
                                        </div>
                                      </TooltipContent>
                                    </Tooltip>
                                  )}

                                  {/* 2px AFFINITY SEAM */}
                                  <div
                                    aria-hidden="true"
                                    className={cn(
                                      'h-[2px] shrink-0 w-full',
                                      prefMatched
                                        ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]'
                                        : pilot
                                        ? 'bg-slate-800/95'
                                        : 'bg-cyan-500/25'
                                    )}
                                  />

                                  {/* LOWER ~32% RECESSED HULL BAY PLATE (RAPID DOCKER TRIGGER) */}
                                  <Tooltip>
                                    <TooltipTrigger
                                      render={
                                        <div
                                          role={readOnly ? undefined : 'button'}
                                          tabIndex={readOnly ? undefined : 0}
                                          onClick={readOnly ? undefined : openHullDocker}
                                          onKeyDown={
                                            readOnly
                                              ? undefined
                                              : (e) => {
                                                  if (e.key === 'Enter' || e.key === ' ') {
                                                    e.preventDefault();
                                                    openHullDocker();
                                                  }
                                                }
                                          }
                                          aria-label={
                                            readOnly
                                              ? `${hullDisplayName} in Squad ${sqId} bay ${slotIdx + 1}`
                                              : `Rapid Docker: swap ${hullDisplayName} in Squad ${sqId} bay ${slotIdx + 1}`
                                          }
                                          className={cn(
                                            'group/hull relative flex-[32] min-h-0 w-full flex items-center justify-center px-1 border-t border-white/5',
                                            readOnly ? 'cursor-default' : 'cursor-pointer',
                                            isSlotConflict
                                              ? 'bg-red-950/70'
                                              : prefMatched
                                              ? 'bg-gradient-to-b from-emerald-950/50 to-[#050810] hover:from-emerald-900/55'
                                              : 'bg-gradient-to-b from-slate-900/95 to-[#050810] hover:from-slate-800/95'
                                          )}
                                        />
                                      }
                                    >
                                      {pilot ? (
                                        spriteUrl ? (
                                          <SkinnedBayUnitImg
                                            unitType={unitClass}
                                            kitWireId={pilot.cosmeticKitWireId}
                                            alt={hullDisplayName}
                                            rotationDeg={spriteRotDeg}
                                            className="size-7 sm:size-8 object-contain pointer-events-none drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]"
                                          />
                                        ) : (
                                          <span className="font-mono text-[9px] font-bold uppercase text-slate-300">
                                            {hullDisplayName.slice(0, 3)}
                                          </span>
                                        )
                                      ) : (
                                        <span className="font-mono text-[9.5px] font-bold spa-tabular text-amber-300/90 pointer-events-none">
                                          ${cfg.resourceCost}
                                        </span>
                                      )}

                                      {!readOnly && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleUndockSquadUnit(sqId, slotIdx);
                                          }}
                                          aria-label={`Undock ${hullDisplayName}`}
                                          className="absolute top-1 right-1 size-3.5 rounded-full bg-slate-950/90 border border-slate-700/80 flex items-center justify-center text-slate-300 hover:bg-rose-500 hover:border-rose-400 hover:text-white opacity-0 group-hover/hull:opacity-100 focus-visible:opacity-100 transition cursor-pointer"
                                        >
                                          <X className="size-2.5" />
                                        </button>
                                      )}
                                    </TooltipTrigger>
                                    <TooltipContent side="bottom" className="w-56 p-2.5">
                                      {isSlotConflict && conflict.reason && (
                                        <div className="mb-1.5 px-1.5 py-1 border border-red-400/70 bg-red-600/25 font-mono text-[9px] font-bold text-red-200 leading-snug">
                                          {conflict.reason}
                                        </div>
                                      )}
                                      <UnitTelemetryTooltipBody unit={cfg} />
                                    </TooltipContent>
                                  </Tooltip>

                                  {/* 3-SEGMENT MICRO-TELEMETRY FOOTER (3px bars) */}
                                  <div
                                    aria-hidden="true"
                                    className="h-[3px] shrink-0 w-full flex gap-[1px] bg-slate-950"
                                  >
                                    <div className="flex-1 h-full bg-slate-900/90 overflow-hidden">
                                      <div
                                        className="h-full bg-sky-400"
                                        style={{ width: `${shieldBarPct}%` }}
                                      />
                                    </div>
                                    <div className="flex-1 h-full bg-slate-900/90 overflow-hidden">
                                      <div
                                        className="h-full bg-emerald-400"
                                        style={{ width: `${hullBarPct}%` }}
                                      />
                                    </div>
                                    <div className="flex-1 h-full bg-slate-900/90 overflow-hidden">
                                      <div
                                        className={cn(
                                          'h-full',
                                          useCargoBar ? 'bg-amber-400' : 'bg-orange-400'
                                        )}
                                        style={{ width: `${thirdBarPct}%` }}
                                      />
                                    </div>
                                  </div>
                                </div>
                              </div>
                            ) : (
                              /* EMPTY HANGAR BAY SLOT */
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <button
                                      type="button"
                                      disabled={readOnly}
                                      onClick={readOnly ? undefined : openHullDocker}
                                      aria-label={
                                        readOnly
                                          ? `Empty bay ${slotIdx + 1} in Squad ${sqId}`
                                          : `Rapid Docker: dock hull into Squad ${sqId} bay ${slotIdx + 1}`
                                      }
                                      style={{ clipPath: thumbClip }}
                                      className={cn(
                                        'w-full h-full border border-dashed border-slate-800/90 bg-[rgba(5,9,17,0.48)] flex items-center justify-center transition',
                                        readOnly
                                          ? 'cursor-default text-slate-700'
                                          : 'cursor-pointer text-slate-600 hover:border-cyan-500/70 hover:text-cyan-300 hover:bg-cyan-950/20'
                                      )}
                                    />
                                  }
                                >
                                  {readOnly ? (
                                    <span className="font-mono text-[10px] text-slate-700">—</span>
                                  ) : (
                                    <Plus className="size-4" />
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
                      })}
                    </div>

                    {/* Right-Hand Telemetry Spine (~96px) */}
                    <div className="w-full sm:w-[96px] shrink-0 flex flex-row sm:flex-col justify-between gap-1.5 border-t sm:border-t-0 sm:border-l border-white/10 pt-1.5 sm:pt-0 sm:pl-2">
                      {squadUnits.length === 0 ? (
                        <div className="w-full h-full flex items-center justify-center text-[10px] font-mono text-slate-600">
                          —
                        </div>
                      ) : (
                        <>
                          {/* 1. 5-Pip Chain-of-Command LED */}
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <div className="flex flex-col gap-0.5 cursor-default min-w-[72px] sm:min-w-0" />
                              }
                            >
                              <div className="flex items-center justify-between text-[8px] font-mono uppercase text-slate-400 leading-none">
                                <span>CHAIN</span>
                                <span
                                  className={cn(
                                    'font-bold spa-tabular',
                                    synergy.fullChainOfCommand
                                      ? 'text-emerald-300'
                                      : 'text-slate-300'
                                  )}
                                >
                                  {synergy.presentChainTiers.size}/5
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

                          {/* 2. Formation 5-Dot Inline SVG + Doctrine Color Dot */}
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <div className="h-6 px-1.5 rounded bg-slate-950/75 border border-slate-800/90 flex items-center justify-between gap-1 cursor-default shrink-0" />
                              }
                            >
                              <svg
                                viewBox="0 0 28 16"
                                className="w-7 h-4 shrink-0"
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
                              <span
                                aria-hidden="true"
                                className="size-2.5 rounded-full border border-black/80 shrink-0"
                                style={{ backgroundColor: doctrineOpt.dotColor }}
                              />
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

                          {/* 3. Squad EHP & DPS Bars (Battalion-Normalized) */}
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <div className="flex flex-col gap-1 cursor-default min-w-[76px] sm:min-w-0" />
                              }
                            >
                              <div className="flex items-center gap-1">
                                <span className="w-5 text-[7.5px] font-mono font-bold text-emerald-300/90 leading-none">
                                  EHP
                                </span>
                                <div className="flex-1 h-1.5 bg-slate-900/90 rounded-[1px] overflow-hidden">
                                  <div
                                    className="h-full bg-gradient-to-r from-sky-400 to-emerald-400"
                                    style={{ width: `${ehpPct}%` }}
                                  />
                                </div>
                              </div>
                              <div className="flex items-center gap-1">
                                <span className="w-5 text-[7.5px] font-mono font-bold text-orange-300/90 leading-none">
                                  DPS
                                </span>
                                <div className="flex-1 h-1.5 bg-slate-900/90 rounded-[1px] overflow-hidden">
                                  <div
                                    className="h-full bg-gradient-to-r from-amber-400 to-orange-400"
                                    style={{ width: `${dpsPct}%` }}
                                  />
                                </div>
                              </div>
                            </TooltipTrigger>
                            <TooltipContent side="left" className="font-mono text-[10px]">
                              <div>EHP: {sqTelemetry.ehp.toLocaleString()}</div>
                              <div>DPS: {sqTelemetry.dps.toLocaleString()}/s</div>
                            </TooltipContent>
                          </Tooltip>

                          {/* 4. Compact 2×3 Icon-Count Medallions */}
                          <div className="grid grid-cols-3 gap-1 shrink-0">
                            {/* Affinity */}
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <div
                                    className={cn(
                                      'h-4.5 px-1 rounded border flex items-center justify-center gap-0.5 text-[8.5px] font-mono spa-tabular cursor-default',
                                      synergy.activeAffinityEffects.length > 0
                                        ? 'border-emerald-500/60 bg-emerald-950/60 text-emerald-200'
                                        : 'border-slate-800/80 bg-slate-950/50 text-slate-600'
                                    )}
                                  />
                                }
                              >
                                <Award className="size-2.5 shrink-0" />
                                <span>{synergy.activeAffinityEffects.length}</span>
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
                                      'h-4.5 px-1 rounded border flex items-center justify-center gap-0.5 text-[8.5px] font-mono spa-tabular cursor-default',
                                      synergy.activeSquadAuras.length > 0
                                        ? 'border-cyan-500/60 bg-cyan-950/60 text-cyan-200'
                                        : 'border-slate-800/80 bg-slate-950/50 text-slate-600'
                                    )}
                                  />
                                }
                              >
                                <Crown className="size-2.5 shrink-0" />
                                <span>{synergy.activeSquadAuras.length}</span>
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
                                      'h-4.5 px-1 rounded border flex items-center justify-center gap-0.5 text-[8.5px] font-mono spa-tabular cursor-default',
                                      synergy.activeChainPerks.length > 0
                                        ? 'border-amber-400/70 bg-amber-950/60 text-amber-200'
                                        : 'border-slate-800/80 bg-slate-950/50 text-slate-600'
                                    )}
                                  />
                                }
                              >
                                <Sparkles className="size-2.5 shrink-0" />
                                <span>{synergy.activeChainPerks.length}</span>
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
                                      'h-4.5 px-1 rounded border flex items-center justify-center gap-0.5 text-[8.5px] font-mono spa-tabular cursor-default',
                                      synergy.activeSkills.length > 0
                                        ? 'border-indigo-400/60 bg-indigo-950/60 text-indigo-200'
                                        : 'border-slate-800/80 bg-slate-950/50 text-slate-600'
                                    )}
                                  />
                                }
                              >
                                <Zap className="size-2.5 shrink-0" />
                                <span>{synergy.activeSkills.length}</span>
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
                                      'h-4.5 px-1 rounded border flex items-center justify-center gap-0.5 text-[8.5px] font-mono spa-tabular cursor-default',
                                      synergy.droneCount > 0
                                        ? 'border-slate-600 bg-slate-900/80 text-slate-200'
                                        : 'border-slate-800/80 bg-slate-950/50 text-slate-600'
                                    )}
                                  />
                                }
                              >
                                <Bot className="size-2.5 shrink-0" />
                                <span>{synergy.droneCount}</span>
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
                                      'h-4.5 px-1 rounded border flex items-center justify-center text-[8.5px] font-mono spa-tabular cursor-default',
                                      auxTotalCount > 0
                                        ? 'border-amber-500/60 bg-amber-950/50 text-amber-200'
                                        : 'border-slate-800/80 bg-slate-950/50 text-slate-600'
                                    )}
                                  />
                                }
                              >
                                <span>×{auxTotalCount}</span>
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
