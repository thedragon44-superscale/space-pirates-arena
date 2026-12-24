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
} from '../../services/spaService';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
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
} from '@/components/ui/tactical';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { RankSymbolIcon } from './RankSymbolIcon';
import { UnitCcgCard } from './UnitCcgCard';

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
  { value: 'column', label: 'Column', dotColor: '#94a3b8' },
  { value: 'diamond', label: 'Diamond', dotColor: '#22d3ee' },
  { value: 'echelon_left', label: 'Echelon L', dotColor: '#fb923c' },
  { value: 'echelon_right', label: 'Echelon R', dotColor: '#f472b6' },
  { value: 'phalanx', label: 'Phalanx', dotColor: '#60a5fa' },
  { value: 'crescent', label: 'Crescent', dotColor: '#facc15' },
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

  useEffect(() => {
    setPickerTarget(null);
  }, [resetKey]);

  const deployableUnits = useMemo<SPAUnitConfig[]>(() => {
    if (deployableUnitsProp) return deployableUnitsProp;
    return Object.values(units)
      .filter((u) => u.isEnabled && !u.isBase)
      .sort((a, b) => a.weightClass - b.weightClass || a.resourceCost - b.resourceCost);
  }, [deployableUnitsProp, units]);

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
      contentClassName="relative p-2.5 gap-1.5"
    >
      {/* Compact Header & Inline Battalion Toggle (I / II) */}
      <div className="flex flex-wrap justify-between items-center gap-2 border-b border-[var(--spa-border-dim)] pb-1.5">
        <div className="flex items-center gap-2">
          <div className="size-6 spa-surface-well spa-chamfer-sm flex items-center justify-center text-[var(--spa-amber-hot)] shrink-0">
            <Anchor className="size-3.5" />
          </div>
          <h2 className="font-display text-sm font-bold text-[var(--spa-text-primary)] uppercase tracking-wider leading-none whitespace-nowrap">
            {title}
          </h2>

          {/* Compact Inline Battalion Toggle (I / II) — uniform 1px border, ring cue for II */}
          <ToggleGroup
            multiple={false}
            spacing={1}
            value={[String(activeBattalion)]}
            onValueChange={(nextValues) => {
              if (nextValues.length === 0) return;
              const val = nextValues[0];
              if (val === '1' || val === '2') {
                setActiveBattalion(Number(val) as 1 | 2);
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

      {/* Squad Docking Bays (Active Battalion: 4 Squads × 5 Pilot/Hull Bays) */}
      {/* Uniform 1px border across both battalions; Battalion II uses ring so dimensions stay locked */}
      <div
        className={cn(
          'flex flex-col gap-1.5 p-1.5 spa-surface-well border spa-snap',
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

            // While the pilot catalog is still loading, hold exact Pilot-First bay geometry
            if (!pilotDock || !pilotLookups) {
              return (
                <div
                  key={sqId}
                  className={cn(
                    'relative spa-surface-telemetry-fill pl-2.5 pr-2 py-1.5 border flex flex-col gap-1.5',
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
                        className={`size-4.5 inline-flex items-center justify-center spa-tabular text-[10px] font-black leading-none shrink-0 border ${chipTextClass} ${
                          sqStyle.hasBlackBorder
                            ? 'border-black ring-1 ring-white/35'
                            : 'border-transparent'
                        }`}
                        style={{ backgroundColor: sqStyle.hex }}
                      >
                        {sqId}
                      </span>
                      <span className="h-5 px-1 inline-flex items-center text-[11px] font-bold text-[var(--spa-text-primary)] truncate">
                        {sq?.name ?? `Squad ${sqId}`}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-[var(--spa-text-muted)] animate-pulse">
                      Syncing pilots...
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-start gap-2.5">
                    <div className="flex items-start gap-1.5 shrink-0 overflow-x-auto pb-0.5 sm:pb-0">
                      {FORMATION_SLOTS.map((slotIdx) => (
                        <div
                          key={slotIdx}
                          className="flex flex-col gap-1 w-[64px] sm:w-[68px] shrink-0 animate-pulse"
                        >
                          <div className="w-full aspect-[2/3] rounded border border-slate-800/90 bg-slate-950/75" />
                          <div className="h-[22px] w-full rounded-full border border-slate-800/80 bg-slate-900/70" />
                        </div>
                      ))}
                    </div>
                    <div className="flex-1 min-w-0 flex flex-col gap-1.5 py-1 animate-pulse">
                      <div className="h-4 w-28 rounded bg-slate-900/75 border border-slate-800/70" />
                      <div className="h-4 w-24 rounded bg-slate-900/60 border border-slate-800/60" />
                    </div>
                  </div>
                </div>
              );
            }

            // =================================================================
            // CANONICAL PILOT-FIRST SQUAD CARD
            // =================================================================
            {
              const bIdx = sqId <= 4 ? 1 : 2;
              const qSlot = sqId <= 4 ? sqId : sqId - 4;
              const sqPilotSlots: PlayerFleetPilotSlot[] = [];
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
                }
              });

              const synergy = evaluateSquadSynergy(
                bIdx,
                qSlot,
                sqPilotSlots,
                pilotDock.catalog,
                squadUnits.length
              );

              const behaviorLayers = synergy.layers.filter(
                (l) => l.layer !== 'base_loop' && l.summary && l.summary !== 'none'
              );
              const thumbClip =
                'polygon(6px 0, calc(100% - 6px) 0, 100% 6px, 100% calc(100% - 6px), calc(100% - 6px) 100%, 6px 100%, 0 calc(100% - 6px), 0 6px)';

              return (
                <div
                  key={sqId}
                  className={`group/squad relative spa-surface-telemetry-fill pl-2.5 pr-2 py-1.5 border flex flex-col gap-1.5 spa-snap ${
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

                  {/* Compact Single-Line Header Strip */}
                  <div className="flex flex-wrap items-center justify-between gap-1.5 min-h-5">
                    <div
                      data-config-field={bindings?.name?.fieldId}
                      className={cn(
                        'flex flex-wrap items-center gap-1.5 min-w-0 spa-snap',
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
                        <span className="h-5 px-1 inline-flex items-center text-[11px] font-sans font-semibold text-[var(--spa-text-primary)] truncate max-w-[130px]">
                          {sq?.name || `Squad ${sqId}`}
                        </span>
                      ) : (
                        <Input
                          type="text"
                          maxLength={32}
                          value={sq?.name ?? `Squad ${sqId}`}
                          onChange={(e) => handleUpdateSquadMeta(sqId, { name: e.target.value })}
                          aria-label={`Squad ${sqId} Label`}
                          className="h-5 px-1 py-0 bg-transparent border-transparent hover:bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-dim)] focus-visible:bg-[var(--spa-surface-well)] focus-visible:border-[var(--spa-cyan)] text-[11px] font-sans font-semibold text-[var(--spa-text-primary)] w-28 sm:w-32 spa-snap"
                        />
                      )}

                      {squadUnits.length > 0 &&
                        (synergy.leaderName ? (
                          <span className="inline-flex items-center gap-1 px-1.5 h-4 rounded bg-amber-950/50 border border-amber-500/35 text-[9.5px] font-sans text-amber-100">
                            <RankSymbolIcon
                              symbolKey={synergy.leaderSymbolKey}
                              rankSlug={synergy.leaderRankSlug}
                              primaryColor={synergy.leaderAccentColor || '#fbbf24'}
                              size={10}
                            />
                            <span className="font-medium truncate max-w-[100px]">
                              {synergy.leaderName}
                            </span>
                            <span className="text-[8.5px] font-mono text-amber-300/80 uppercase">
                              · {formatSnakeLabel(synergy.leaderPlacementPref)}
                            </span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-1.5 h-4 rounded bg-slate-900/90 border border-slate-700 text-[9.5px] font-sans text-slate-300">
                            <Bot className="size-2.5 text-slate-400" />
                            <span>Drone Squad</span>
                          </span>
                        ))}

                      {squadUnits.length > 0 && (
                        <Badge
                          variant="outline"
                          className={cn(
                            'text-[8.5px] font-mono px-1.5 py-0 h-4',
                            synergy.fullChainOfCommand
                              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                              : 'border-slate-700/90 text-slate-400'
                          )}
                        >
                          <Sparkles className="size-2 mr-0.5" />
                          {synergy.fullChainOfCommand
                            ? '5/5 CHAIN'
                            : `${synergy.presentChainTiers.size}/5`}
                        </Badge>
                      )}

                      {synergy.droneCount > 0 && (
                        <Badge
                          variant="outline"
                          className="text-[8.5px] font-mono px-1.5 py-0 h-4 border-slate-700/90 bg-slate-900/80 text-slate-300"
                        >
                          <Bot className="size-2.5 mr-0.5 text-slate-400" />
                          {synergy.droneCount} {synergy.droneCount === 1 ? 'Drone' : 'Drones'}
                        </Badge>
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

                  {/* Compact Row: 5 Larger 2:3 Pilot Card Thumbnails + Vertical Stack of Emergent Properties */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-start gap-2.5">
                    {/* Left: 5 Compact 2:3 Pilot Card Thumbnails (+15% larger) + Rapid Docker Hull Pills */}
                    <div className="flex items-start gap-1.5 shrink-0 overflow-x-auto pb-0.5 sm:pb-0">
                      {FORMATION_SLOTS.map((slotIdx) => {
                        const unitClass = squadUnits[slotIdx];
                        const cfg = unitClass ? units[unitClass] : null;
                        const pid = sq?.pilotIds?.[slotIdx] ?? 0;
                        const pilot = pid > 0 ? pilotLookups.pilotsById.get(pid) : undefined;
                        const rank = pilot ? pilotLookups.ranksBySlug.get(pilot.rankSlug) : undefined;
                        const faction = pilot ? pilotLookups.factionsByKey.get(pilot.factionSlug) : undefined;
                        const slotKey = fleetSlotKey(bIdx, qSlot, slotIdx);
                        const slotErr = pilotDock.slotErrors.get(slotKey);
                        const isSlotConflict =
                          conflict.squadMapConflict || conflict.incompatibleSlots.has(slotIdx);
                        const isCmdShip = Boolean(cfg?.isCommandShip);
                        const prefMatched = Boolean(
                          pilot && unitClass && pilot.preferredUnitClass === unitClass
                        );
                        const spriteUrl = unitClass ? getUnitSpriteUrl(unitClass) : '';
                        const hullDisplayName = cfg
                          ? cfg.displayName || formatUnitClassName(unitClass)
                          : '';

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
                        const portraitUrl = pilot ? resolveNarrativeMediaUrl(pilot.portraitAssetKey) : '';
                        const bgUrl = pilot ? resolveNarrativeMediaUrl(pilot.backgroundAssetKey) : '';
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

                        return (
                          <div key={slotIdx} className="flex flex-col gap-1 w-[64px] sm:w-[68px] shrink-0">
                            {/* TOP 2:3 PILOT CARD THUMBNAIL (Outline + Portrait + Rank SVG Only; Telemetry in Tooltip) */}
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
                                    aria-label={
                                      pilot
                                        ? `${readOnly ? '' : 'Swap pilot '}${pilot.name} in Squad ${sqId} bay ${slotIdx + 1}`
                                        : unitClass
                                        ? `${readOnly ? 'Drone ' : 'Enlist pilot for drone '}${hullDisplayName} in Squad ${sqId} bay ${slotIdx + 1}`
                                        : `${readOnly ? 'Empty bay' : `Dock unit into Squad ${sqId} bay ${slotIdx + 1}`}`
                                    }
                                    style={
                                      pilot
                                        ? {
                                            clipPath: thumbClip,
                                            background:
                                              slotErr || isSlotConflict
                                                ? '#f87171'
                                                : `linear-gradient(155deg, ${frameCol} 0%, ${frameSec} 55%, ${frameCol} 100%)`,
                                            padding: '2px',
                                          }
                                        : { clipPath: thumbClip }
                                    }
                                    className={cn(
                                      'group/pbay relative w-full aspect-[2/3] transition select-none',
                                      readOnly ? 'cursor-default' : 'cursor-pointer',
                                      pilot
                                        ? readOnly
                                          ? ''
                                          : 'hover:brightness-115 hover:-translate-y-0.5'
                                        : unitClass
                                        ? isCmdShip
                                          ? cn(
                                              'border border-amber-500/65 bg-amber-950/25',
                                              !readOnly && 'hover:border-amber-400'
                                            )
                                          : cn(
                                              'border border-slate-700/90 bg-slate-950/90',
                                              !readOnly && 'hover:border-cyan-400/80 hover:bg-slate-900'
                                            )
                                        : cn(
                                            'border border-dashed border-slate-800 bg-slate-950/45',
                                            !readOnly && 'hover:border-cyan-500/60 hover:bg-slate-900/50'
                                          )
                                    )}
                                  />
                                }
                              >
                                {pilot ? (
                                  <div
                                    className="relative w-full h-full overflow-hidden bg-[#070b14]"
                                    style={{ clipPath: thumbClip }}
                                  >
                                    {/* Backdrop */}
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
                                          'linear-gradient(180deg, rgba(6,10,18,0.4) 0%, rgba(6,10,18,0.08) 50%, rgba(6,10,18,0.55) 100%)',
                                      }}
                                    />

                                    {/* Left & Right Faction Energy Rails */}
                                    <span
                                      aria-hidden="true"
                                      className="absolute left-[2px] top-[18%] bottom-[14%] w-[2px] rounded-full z-10 pointer-events-none"
                                      style={{ backgroundColor: railCol }}
                                    />
                                    <span
                                      aria-hidden="true"
                                      className="absolute right-[2px] top-[18%] bottom-[14%] w-[2px] rounded-full z-10 pointer-events-none"
                                      style={{ backgroundColor: railCol }}
                                    />

                                    {/* Full-Bleed Portrait or Initials */}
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
                                        className="absolute inset-0 w-full h-full object-contain object-bottom pt-2 pointer-events-none drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)]"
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

                                    {/* Top-Left Subtle Affinity Star Dot */}
                                    {prefMatched && (
                                      <span
                                        aria-hidden="true"
                                        className="absolute top-[3px] left-[3px] z-10 size-3.5 rounded-full bg-emerald-950/95 border border-emerald-400/90 flex items-center justify-center text-[8px] text-emerald-300 shadow"
                                      >
                                        ★
                                      </span>
                                    )}

                                    {/* Top-Right Riveted Rank SVG Medallion */}
                                    <div
                                      className="absolute top-[2px] right-[2px] z-10 size-[21px] rounded-full border flex items-center justify-center bg-[#080c16]/95 shadow"
                                      style={{ borderColor: frameCol }}
                                    >
                                      <RankSymbolIcon
                                        symbolKey={rank?.symbolKey}
                                        rankSlug={pilot.rankSlug}
                                        primaryColor={frameCol}
                                        secondaryColor={frameSec}
                                        size={13}
                                        variant="medallion"
                                      />
                                    </div>

                                    {/* Bottom-Right Hover Actions (Inspect & Revert to Drone) */}
                                    {!readOnly && (pilotDock.onInspectPilot || pilotDock.onClearPilot) && (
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
                                  </div>
                                ) : unitClass ? (
                                  /* 2:3 Drone Unit Slot */
                                  <div className="w-full h-full flex flex-col items-center justify-center gap-1 p-1 text-center">
                                    {isCmdShip ? (
                                      <>
                                        <Lock className="size-3.5 text-amber-400" />
                                        <span className="font-mono text-[8.5px] font-bold uppercase text-amber-300 leading-none">
                                          ADM
                                        </span>
                                      </>
                                    ) : (
                                      <>
                                        <Bot className="size-4 text-slate-400 group-hover/pbay:text-cyan-300 transition-colors" />
                                        <span className="font-mono text-[8px] font-bold uppercase tracking-wider text-slate-400 group-hover/pbay:text-cyan-200 leading-none">
                                          DRONE
                                        </span>
                                      </>
                                    )}
                                  </div>
                                ) : (
                                  /* 2:3 Empty Bay Slot */
                                  <div className="w-full h-full flex items-center justify-center text-slate-700 group-hover/pbay:text-cyan-400 transition-colors">
                                    {readOnly ? (
                                      <span className="font-mono text-[8px] uppercase text-slate-600">—</span>
                                    ) : (
                                      <Plus className="size-4" />
                                    )}
                                  </div>
                                )}
                              </TooltipTrigger>

                              {/* Rich Pilot / Drone Telemetry Tooltip */}
                              <TooltipContent side="top" className="w-64 font-sans text-xs p-2.5">
                                {slotErr && (
                                  <div className="mb-1.5 px-1.5 py-1 rounded bg-rose-950/90 border border-rose-400/70 text-[10px] font-mono text-rose-200">
                                    {slotErr}
                                  </div>
                                )}
                                {pilot ? (
                                  <div className="flex flex-col gap-1.5">
                                    <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1">
                                      <div className="min-w-0">
                                        <div className="font-semibold text-white truncate">
                                          {pilot.name}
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
                                      <span>{faction?.name || formatSnakeLabel(pilot.factionSlug)}</span>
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
                                        Click card to open Pilot Enlistment · × to revert to Drone
                                      </div>
                                    )}
                                  </div>
                                ) : unitClass ? (
                                  <div className="flex flex-col gap-1">
                                    <div className="font-semibold text-cyan-200">
                                      {isCmdShip ? 'Command Ship (Admiral Required)' : 'Drone Unit'}
                                    </div>
                                    {!isCmdShip && (() => {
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
                                        : 'Unpiloted drones fall back to squad officer AI behavior (or class drone protocol if unled). Click to enlist a pilot.'}
                                    </div>
                                  </div>
                                ) : (
                                  <div className="text-[11px] text-slate-300">
                                    {readOnly
                                      ? 'Empty bay (configure squads in Barracks).'
                                      : 'Click to dock a ship hull via Rapid Docker.'}
                                  </div>
                                )}
                              </TooltipContent>
                            </Tooltip>

                            {/* BOTTOM CLICKABLE HULL PILL (Rapid Docker Trigger) */}
                            {unitClass && cfg ? (
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <div
                                      role={readOnly ? undefined : 'button'}
                                      tabIndex={readOnly ? undefined : 0}
                                      onClick={
                                        readOnly
                                          ? undefined
                                          : () =>
                                              setPickerTarget({
                                                squadId: sqId,
                                                replaceSlotIdx: slotIdx,
                                              })
                                      }
                                      onKeyDown={
                                        readOnly
                                          ? undefined
                                          : (e) => {
                                              if (e.key === 'Enter' || e.key === ' ') {
                                                e.preventDefault();
                                                setPickerTarget({
                                                  squadId: sqId,
                                                  replaceSlotIdx: slotIdx,
                                                });
                                              }
                                            }
                                      }
                                      aria-label={
                                        readOnly
                                          ? `${hullDisplayName} in Squad ${sqId} bay ${slotIdx + 1}`
                                          : `Rapid Docker: swap ${hullDisplayName} in Squad ${sqId} bay ${slotIdx + 1}`
                                      }
                                      className={cn(
                                        'group/pill relative h-[22px] w-full rounded-full border px-1.5 flex items-center justify-center transition select-none',
                                        readOnly ? 'cursor-default' : 'cursor-pointer',
                                        isSlotConflict
                                          ? 'border-red-400 bg-red-950/60 text-red-100'
                                          : prefMatched
                                          ? cn(
                                              'border-emerald-500/75 bg-emerald-950/45 text-emerald-100',
                                              !readOnly && 'hover:border-emerald-300'
                                            )
                                          : cn(
                                              'border-slate-700/90 bg-slate-900/95 text-slate-200',
                                              !readOnly && 'hover:border-cyan-400 hover:bg-slate-800'
                                            )
                                      )}
                                    />
                                  }
                                >
                                  {spriteUrl ? (
                                    <img
                                      src={spriteUrl}
                                      alt={hullDisplayName}
                                      className="size-4 object-contain pointer-events-none"
                                      draggable={false}
                                    />
                                  ) : (
                                    <span className="font-mono text-[9px] font-bold uppercase text-slate-300">
                                      {hullDisplayName.slice(0, 3)}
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
                                      className="absolute right-1 size-3.5 rounded-full flex items-center justify-center text-slate-400 hover:bg-rose-500 hover:text-white opacity-0 group-hover/pill:opacity-100 focus-visible:opacity-100 transition cursor-pointer"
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
                            ) : readOnly ? (
                              <div className="h-[22px] w-full rounded-full border border-dashed border-slate-800/70 bg-slate-950/35" />
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  setPickerTarget({ squadId: sqId, replaceSlotIdx: null })
                                }
                                aria-label={`Rapid Docker: dock hull into Squad ${sqId} bay ${slotIdx + 1}`}
                                className="h-[22px] w-full rounded-full border border-dashed border-slate-700/90 bg-slate-950/70 flex items-center justify-center text-slate-400 hover:border-cyan-400 hover:text-cyan-200 hover:bg-cyan-950/30 transition cursor-pointer"
                              >
                                <Plus className="size-3" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Right: Tight Vertical Stack of Emergent Squad Properties */}
                    <div className="flex-1 min-w-0 flex flex-col gap-1 font-sans">
                      {squadUnits.length === 0 ? (
                        <div className="text-[11px] text-slate-500 py-2">
                          {readOnly ? (
                            'Empty squad'
                          ) : (
                            <>
                              Click <strong className="text-slate-300">+</strong> to add hulls, then click a bay to enlist a pilot.
                            </>
                          )}
                        </div>
                      ) : (
                        <>
                          {/* Vertical Stack: Value-Only Emergent Behavior Pills */}
                          <div className="flex flex-col gap-1">
                            {behaviorLayers.map((l) => (
                              <Tooltip key={l.layer}>
                                <TooltipTrigger
                                  render={
                                    <div
                                      className={cn(
                                        'px-2 py-0.5 rounded border text-[10px] font-medium cursor-default leading-tight truncate',
                                        l.active
                                          ? 'border-cyan-500/45 bg-cyan-950/35 text-cyan-100'
                                          : 'border-slate-800 bg-slate-900/60 text-slate-400'
                                      )}
                                    />
                                  }
                                >
                                  {formatSnakeLabel(l.summary)}
                                </TooltipTrigger>
                                <TooltipContent side="top" className="font-sans text-[11px]">
                                  <strong>{l.label}:</strong>{' '}
                                  {l.active
                                    ? `${formatSnakeLabel(l.summary)} (${l.officerName})`
                                    : `${formatSnakeLabel(l.summary)} (Drone fallback)`}
                                </TooltipContent>
                              </Tooltip>
                            ))}

                            {/* Active Emergent Effects Stacked Vertically Below Behavior */}
                            {synergy.activeAffinityEffects.map((ef, i) => (
                              <Tooltip key={`aff-${i}`}>
                                <TooltipTrigger
                                  render={
                                    <div className="flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/50 text-[10px] font-medium text-emerald-200 cursor-default leading-tight truncate" />
                                  }
                                >
                                  <Award className="size-2.5 text-emerald-300 shrink-0" />
                                  <span className="truncate">{ef.statSummary}</span>
                                </TooltipTrigger>
                                <TooltipContent side="top" className="font-sans text-[11px]">
                                  <strong>{ef.perkName}</strong> · {ef.sourceName} affinity
                                </TooltipContent>
                              </Tooltip>
                            ))}

                            {synergy.activeSquadAuras.map((ef, i) => (
                              <Tooltip key={`aura-${i}`}>
                                <TooltipTrigger
                                  render={
                                    <div className="flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-950/60 border border-cyan-500/50 text-[10px] font-medium text-cyan-200 cursor-default leading-tight truncate" />
                                  }
                                >
                                  <Crown className="size-2.5 text-cyan-300 shrink-0" />
                                  <span className="truncate">{ef.statSummary}</span>
                                </TooltipTrigger>
                                <TooltipContent side="top" className="font-sans text-[11px]">
                                  <strong>{ef.perkName}</strong> · Squad Aura from {ef.sourceName}
                                </TooltipContent>
                              </Tooltip>
                            ))}

                            {synergy.activeChainPerks.map((ef, i) => (
                              <div
                                key={`coc-${i}`}
                                className="flex items-center gap-1 px-2 py-0.5 rounded bg-amber-950/60 border border-amber-400/60 text-[10px] font-semibold text-amber-200 leading-tight truncate"
                              >
                                <Sparkles className="size-2.5 shrink-0" />
                                <span className="truncate">5/5 {ef.statSummary}</span>
                              </div>
                            ))}

                            {synergy.auxSummaries.map((ax, i) => (
                              <div
                                key={`aux-${i}`}
                                className="flex items-center gap-1 px-2 py-0.5 rounded bg-amber-950/45 border border-amber-500/45 text-[10px] font-mono text-amber-200 leading-tight truncate"
                              >
                                <span className="truncate">
                                  {ax.count}× {formatUnitClassName(ax.unitClass)}
                                </span>
                              </div>
                            ))}

                            {synergy.activeSkills.slice(0, 2).map((sk, i) => (
                              <div
                                key={`sk-${i}`}
                                className="flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-950/55 border border-indigo-400/40 text-[10px] text-indigo-200 leading-tight truncate"
                              >
                                <Zap className="size-2.5 text-indigo-300 shrink-0" />
                                <span className="truncate">
                                  {sk.skillName} ({Math.round(sk.cooldownSec)}s)
                                </span>
                              </div>
                            ))}
                            {synergy.activeSkills.length > 2 && (
                              <div className="text-[9.5px] font-mono text-slate-400 px-1">
                                +{synergy.activeSkills.length - 2} more skills
                              </div>
                            )}

                            {synergy.droneCount > 0 && (() => {
                              const droneSummary =
                                synergy.slottedCount > 0
                                  ? 'Drones follow squad'
                                  : resolveSquadDroneFallbackSummary(
                                      squadUnits,
                                      sq?.pilotIds,
                                      units,
                                      pilotDock.catalog
                                    );
                              return (
                                <div
                                  title={droneSummary}
                                  className="text-[9.5px] text-slate-400 flex items-center gap-1 px-1 pt-0.5"
                                >
                                  <Bot className="size-2.5 shrink-0" />
                                  <span className="truncate">{droneSummary}</span>
                                </div>
                              );
                            })()}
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
