// src/components/common/FleetDockCard.tsx
// Global canonical Fleet Docking Card (2 Battalions × 4 Squads × 5 True-Square Ship Bays)
// shared across Arena Lobby, Admin AI Naval Commander Studio, and Campaign Curated Loadout.
import React, { useEffect, useMemo, useState } from 'react';
import { Anchor, Plus, Star, Trash2, X } from 'lucide-react';
import {
  ALL_SQUAD_IDS,
  BATTALION_1_SQUAD_IDS,
  BATTALION_2_SQUAD_IDS,
  SQUAD_COLORS,
} from '../../utils/groupingColors';
import { formatUnitClassName, getUnitSpriteUrl } from '../../utils/unitFormatting';
import { ENV_OBJECT_TYPE_META, EnvObjectType } from '../../services/envService';
import {
  SPAResource,
  SPASquadComp,
  SPASquadDoctrine,
  SPASquadFormation,
  SPAUnitConfig,
  computeSPASquadCost,
  isUnitCompatibleWithDoctrine,
} from '../../services/spaService';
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select';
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

// TODO: Conflict bright-red glow color will later be moved to data-driven config.
export const CONFLICT_SLOT_GLOW_CLASS =
  'border-red-400 bg-red-600/35 shadow-[0_0_12px_rgba(239,68,68,0.85),inset_0_0_10px_rgba(239,68,68,0.55)]';
// TODO: Conflict bright-red glow color will later be moved to data-driven config.
export const CONFLICT_SLOT_RADIAL_COLOR = 'rgba(239, 68, 68, 0.9)';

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
  activeMapManifest?: ActiveMapManifest | null
): SquadConflictEvaluation {
  const incompatibleSlots = new Set<number>();
  if (!sq || sq.units.length === 0) {
    return { squadMapConflict: false, incompatibleSlots, reason: null };
  }

  let reason: string | null = null;
  let squadMapConflict = false;
  const ref = sq.doctrineTargetRef?.trim() || '';

  if (activeMapManifest) {
    if (sq.doctrine === 'structure_hunter') {
      if (!ref || !activeMapManifest.objectTypes.includes(ref as EnvObjectType)) {
        squadMapConflict = true;
        reason = ref
          ? `Squad ${sq.id}: "${formatEnvObjectTypeLabel(ref)}" is not on the selected map.`
          : `Squad ${sq.id}: Select a map object target for Structure Hunter.`;
      }
    } else if (sq.doctrine === 'resource_hunter') {
      if (!ref || !activeMapManifest.resourceKeys.includes(ref)) {
        squadMapConflict = true;
        reason = ref
          ? `Squad ${sq.id}: Resource "${ref}" does not spawn on the selected map.`
          : `Squad ${sq.id}: Select a resource target for Resource Hunter.`;
      }
    }
  }

  sq.units.forEach((cls, idx) => {
    const cfg = units[cls];
    if (!cfg || !isUnitCompatibleWithDoctrine(cfg, sq.doctrine)) {
      incompatibleSlots.add(idx);
      if (!reason) {
        const unitLabel = cfg?.displayName || formatUnitClassName(cls);
        const docLabel =
          DOCTRINE_OPTIONS.find((d) => d.value === sq.doctrine)?.label || sq.doctrine;
        reason = `Squad ${sq.id}: ${unitLabel} is incompatible with ${docLabel}.`;
      }
    }
  });

  return { squadMapConflict, incompatibleSlots, reason };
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

export interface FleetDockCardProps {
  units: Record<string, SPAUnitConfig>;
  resources?: Record<string, SPAResource>;
  activeMapManifest?: ActiveMapManifest | null;
  squadCostMultiplier: number;
  squadsById: Record<number, SPASquadComp>;
  onUpdateSquad: (squadId: number, updater: (sq: SPASquadComp) => SPASquadComp) => void;
  deployableUnits?: SPAUnitConfig[];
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
  resources,
  activeMapManifest,
  squadCostMultiplier,
  squadsById,
  onUpdateSquad,
  deployableUnits: deployableUnitsProp,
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

  const harvesterUnits = useMemo<SPAUnitConfig[]>(
    () => deployableUnits.filter((u) => u.isHarvester),
    [deployableUnits]
  );

  const pickerDoctrine: SPASquadDoctrine =
    (pickerTarget ? squadsById[pickerTarget.squadId]?.doctrine : undefined) ?? 'nearest_threat';

  const compatiblePickerUnits = useMemo<SPAUnitConfig[]>(() => {
    if (!pickerTarget) return deployableUnits;
    return deployableUnits.filter((u) => isUnitCompatibleWithDoctrine(u, pickerDoctrine));
  }, [deployableUnits, pickerTarget, pickerDoctrine]);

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
    onUpdateSquad(squadId, (sq) => ({ ...sq, ...patch }));
  };

  const handleDockUnit = (unitClass: string) => {
    if (!pickerTarget) return;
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

  const handleUndockSquadUnit = (squadId: number, slotIdx: number) => {
    onUpdateSquad(squadId, (sq) => {
      const nextUnits = sq.units.filter((_, i) => i !== slotIdx);
      const nextLeader =
        sq.leaderSlot === slotIdx
          ? 0
          : sq.leaderSlot > slotIdx
          ? sq.leaderSlot - 1
          : sq.leaderSlot;
      return { ...sq, units: nextUnits, leaderSlot: Math.max(0, nextLeader) };
    });
  };

  const handleSetSquadLeader = (squadId: number, slotIdx: number) => {
    onUpdateSquad(squadId, (sq) => ({ ...sq, leaderSlot: slotIdx }));
  };

  const handleClearSquad = (squadId: number) => {
    onUpdateSquad(squadId, (sq) => ({ ...sq, units: [], leaderSlot: 0 }));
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
      contentClassName="relative p-3.5 gap-2.5"
    >
      {/* Compact Header & Inline Battalion Toggle (I / II) */}
      <div className="flex flex-wrap justify-between items-center gap-2 border-b border-[var(--spa-border-dim)] pb-2">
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
                Battalion I · Keys Q–R ({battalionCounts.b1}/4)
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
                Battalion II · Keys Shift+Q–R ({battalionCounts.b2}/4) · Black-Bordered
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

      {/* Squad Docking Bays (Active Battalion: 4 Squads × 5 True-Square Units) */}
      {/* Uniform 1px border across both battalions; Battalion II uses ring so dimensions stay locked */}
      <div
        className={`flex flex-col gap-2 p-2.5 spa-surface-well border spa-snap ${
          activeBattalion === 2
            ? 'border-black ring-2 ring-black/90 outline outline-1 outline-[rgba(0,229,255,0.28)]'
            : 'border-[var(--spa-border-dim)]'
        }`}
      >
        <div className="grid grid-cols-1 gap-2">
          {visibleSquadIds.map((sqId, sqIdx) => {
            const isFirstVisible = sqIdx === 0;
            const sqStyle = SQUAD_COLORS[sqId];
            const sq = squadsById[sqId];
            const squadUnits = sq?.units || [];
            const cost = sq ? computeSPASquadCost(sq, units, squadCostMultiplier) : 0;
            const currentFormation =
              FORMATION_OPTIONS.find((o) => o.value === (sq?.formation ?? 'wedge')) ||
              FORMATION_OPTIONS[0];
            const currentDoctrine =
              DOCTRINE_OPTIONS.find((o) => o.value === (sq?.doctrine ?? 'nearest_threat')) ||
              DOCTRINE_OPTIONS[0];
            const conflict = evaluateSquadConflicts(sq, units, activeMapManifest);
            const hasSubMenu = doctrineUsesTargetRef(currentDoctrine.value);
            const currentTargetRef = sq?.doctrineTargetRef ?? '';
            const targetOptions: TacticalOption<string>[] = (() => {
              switch (currentDoctrine.value) {
                case 'structure_hunter': {
                  const list = activeMapManifest
                    ? activeMapManifest.objectTypes
                    : (Object.keys(ENV_OBJECT_TYPE_META) as EnvObjectType[]).filter(
                        (t) => t !== 'command_base'
                      );
                  return list.map((objType) => ({
                    value: objType,
                    label: formatEnvObjectTypeLabel(objType),
                    dotColor: ENV_OBJECT_TYPE_META[objType]?.color ?? '#a855f7',
                  }));
                }
                case 'resource_hunter': {
                  const keys = activeMapManifest
                    ? activeMapManifest.resourceKeys
                    : Object.keys(resources ?? {});
                  return keys.map((key) => ({
                    value: key,
                    label: resources?.[key]?.displayName || formatEnvObjectTypeLabel(key),
                    dotColor: resources?.[key]?.colorHex || '#fbbf24',
                  }));
                }
                case 'flagship':
                  return [
                    { value: 'ally', label: 'Ally Flagship', dotColor: '#38bdf8' },
                    { value: 'enemy', label: 'Enemy Flagship', dotColor: '#f97316' },
                  ];
                case 'base':
                  return [
                    { value: 'ally', label: 'Ally Base', dotColor: '#38bdf8' },
                    { value: 'enemy', label: 'Enemy Base', dotColor: '#ef4444' },
                  ];
                case 'harvester_escort':
                  return harvesterUnits.map((h) => ({
                    value: h.unitClass,
                    label: h.displayName || formatUnitClassName(h.unitClass),
                    dotColor: '#34d399',
                  }));
                case 'healing_loop':
                  return ALL_SQUAD_IDS.map((id) => ({
                    value: String(id),
                    label: `Dock ${id}`,
                    dotColor: SQUAD_COLORS[id]?.hex || '#4ade80',
                  }));
                default:
                  return [];
              }
            })();
            const selectedTargetOpt = targetOptions.find((o) => o.value === currentTargetRef);
            const chipTextClass =
              sqStyle.hex === '#22c55e' ? 'text-[#05070d]' : 'text-white';
            const bindings = getSquadFieldBindings?.({ squadId: sqId, isFirstVisible });
            const topRightExtras = renderSquadTopRightExtras?.({
              squadId: sqId,
              isFirstVisible,
            });
            const footerExtras = renderSquadFooter?.({ squadId: sqId, isFirstVisible });

            return (
              <div
                key={sqId}
                className={`group/squad relative spa-surface-telemetry-fill pl-3 pr-2.5 py-2 border flex flex-col gap-1.5 spa-snap ${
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

                <div className="flex flex-wrap sm:flex-nowrap items-stretch justify-between gap-3">
                  {/* Left Column: Hotkey + Ghost Name over 5 True-Square Sprite Docks */}
                  <div className="flex flex-col gap-1.5 min-w-0">
                    <div
                      data-config-field={bindings?.name?.fieldId}
                      className={cn(
                        'flex items-center gap-1.5 h-6 spa-snap',
                        bindings?.name?.highlightClass
                      )}
                    >
                      <span
                        className={`size-5 inline-flex items-center justify-center spa-tabular text-[10px] font-black leading-none shrink-0 border ${chipTextClass} ${
                          sqStyle.hasBlackBorder
                            ? 'border-black ring-1 ring-white/35'
                            : 'border-transparent'
                        }`}
                        style={{ backgroundColor: sqStyle.hex }}
                      >
                        {sqId}
                      </span>

                      <Input
                        type="text"
                        maxLength={32}
                        value={sq?.name ?? `Squad ${sqId}`}
                        onChange={(e) => handleUpdateSquadMeta(sqId, { name: e.target.value })}
                        aria-label={`Squad ${sqId} Label`}
                        className="h-6 px-1.5 py-0.5 bg-transparent border-transparent hover:bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-dim)] focus-visible:bg-[var(--spa-surface-well)] focus-visible:border-[var(--spa-cyan)] text-[11px] font-bold text-[var(--spa-text-primary)] w-36 spa-snap"
                      />
                      {bindings?.name?.helpTrigger}
                    </div>

                    {/* 5-Ship True-Square Sprite-Only Cartridge Bays (Locked 52×52px) */}
                    <div
                      data-config-field={bindings?.units?.fieldId}
                      className={cn(
                        'flex items-center gap-1.5 shrink-0 spa-snap',
                        bindings?.units?.highlightClass
                      )}
                    >
                      {FORMATION_SLOTS.map((slotIdx) => {
                        const unitClass = squadUnits[slotIdx];
                        const cfg = unitClass ? units[unitClass] : null;
                        const isLeader = (sq?.leaderSlot ?? 0) === slotIdx;
                        const leaderBinding = slotIdx === 0 ? bindings?.leaderSlot : undefined;

                        if (unitClass && cfg) {
                          const spriteUrl = getUnitSpriteUrl(unitClass);
                          const displayName = cfg.displayName || formatUnitClassName(unitClass);
                          const isSlotConflict =
                            conflict.squadMapConflict || conflict.incompatibleSlots.has(slotIdx);
                          return (
                            <Tooltip key={slotIdx}>
                              <TooltipTrigger
                                render={
                                  <div
                                    role="button"
                                    tabIndex={0}
                                    aria-label={`Replace ${displayName} in Squad ${sqId} slot ${slotIdx + 1}`}
                                    onClick={() =>
                                      setPickerTarget({ squadId: sqId, replaceSlotIdx: slotIdx })
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        setPickerTarget({ squadId: sqId, replaceSlotIdx: slotIdx });
                                      }
                                    }}
                                    className={cn(
                                      'group/slot relative size-[52px] shrink-0 overflow-hidden border flex items-center justify-center cursor-pointer spa-snap',
                                      isSlotConflict
                                        ? CONFLICT_SLOT_GLOW_CLASS
                                        : 'spa-surface-well hover:border-[var(--spa-cyan)] hover:bg-[#0b1529]'
                                    )}
                                    style={isSlotConflict ? undefined : { borderColor: sqStyle.hex }}
                                  />
                                }
                              >
                                {/* Corner cartridge ticks */}
                                <span
                                  aria-hidden="true"
                                  className="pointer-events-none absolute top-0 left-0 w-1.5 h-1.5 border-t border-l border-[var(--spa-cyan)] opacity-60"
                                />
                                <span
                                  aria-hidden="true"
                                  className="pointer-events-none absolute bottom-0 right-0 w-1.5 h-1.5 border-b border-r border-[var(--spa-cyan)] opacity-60"
                                />

                                {/* Subtle squad-tinted radial floor glow (bright red on conflict) */}
                                <div
                                  className={cn(
                                    'pointer-events-none absolute inset-0 spa-snap',
                                    isSlotConflict
                                      ? 'opacity-65'
                                      : 'opacity-20 group-hover/slot:opacity-35'
                                  )}
                                  style={{
                                    background: `radial-gradient(circle at center, ${
                                      isSlotConflict ? CONFLICT_SLOT_RADIAL_COLOR : sqStyle.hex
                                    } 0%, transparent 72%)`,
                                  }}
                                />

                                {spriteUrl ? (
                                  <img
                                    src={spriteUrl}
                                    alt={displayName}
                                    className="relative z-[1] w-[86%] h-[86%] object-contain"
                                    draggable={false}
                                  />
                                ) : (
                                  <span className="relative z-[1] font-display text-xs font-extrabold uppercase tracking-wider text-[var(--spa-text-secondary)]">
                                    {displayName.slice(0, 3)}
                                  </span>
                                )}

                                {/* Top-Left: Squad Leader Toggle */}
                                <button
                                  type="button"
                                  data-config-field={leaderBinding?.fieldId}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleSetSquadLeader(sqId, slotIdx);
                                  }}
                                  aria-label={isLeader ? 'Squad Leader' : 'Set as Squad Leader'}
                                  className={cn(
                                    'absolute top-0.5 left-0.5 z-10 size-3.5 flex items-center justify-center spa-snap cursor-pointer',
                                    isLeader
                                      ? 'opacity-100 bg-[var(--spa-amber)] text-[#05070d]'
                                      : 'opacity-0 group-hover/slot:opacity-100 focus-visible:opacity-100 bg-[#05070d]/90 border border-[var(--spa-border-dim)] text-[var(--spa-text-muted)] hover:text-[var(--spa-amber-hot)]',
                                    leaderBinding?.highlightClass
                                  )}
                                >
                                  <Star
                                    className="size-2.5"
                                    fill={isLeader ? 'currentColor' : 'none'}
                                  />
                                </button>

                                {/* Top-Right: Hover/Focus Revealed Undock Button */}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleUndockSquadUnit(sqId, slotIdx);
                                  }}
                                  aria-label={`Undock ${displayName}`}
                                  className="absolute top-0.5 right-0.5 z-10 size-3.5 flex items-center justify-center bg-[#05070d]/90 border border-[var(--spa-border-dim)] hover:bg-[var(--spa-danger)] hover:border-[var(--spa-danger)] text-[var(--spa-text-muted)] hover:text-white opacity-0 group-hover/slot:opacity-100 focus-visible:opacity-100 spa-snap cursor-pointer"
                                >
                                  <X className="size-2.5" />
                                </button>
                              </TooltipTrigger>
                              <TooltipContent side="top" className="w-56 p-2.5">
                                {isSlotConflict && conflict.reason && (
                                  <div className="mb-1.5 px-1.5 py-1 border border-red-400/70 bg-red-600/25 font-mono text-[9px] font-bold text-red-200 leading-snug">
                                    {conflict.reason}
                                  </div>
                                )}
                                <UnitTelemetryTooltipBody unit={cfg} />
                              </TooltipContent>
                            </Tooltip>
                          );
                        }

                        return (
                          <button
                            key={slotIdx}
                            type="button"
                            data-config-field={leaderBinding?.fieldId}
                            aria-label={`Dock unit into Squad ${sqId} slot ${slotIdx + 1}`}
                            onClick={() =>
                              setPickerTarget({ squadId: sqId, replaceSlotIdx: null })
                            }
                            className={cn(
                              'relative size-[52px] shrink-0 overflow-hidden bg-[rgba(4,7,13,0.68)] border border-dashed border-[var(--spa-border-dim)] flex items-center justify-center text-[var(--spa-text-muted)] hover:border-[var(--spa-cyan)] hover:text-[var(--spa-cyan)] hover:bg-[var(--spa-cyan-dim)] spa-snap cursor-pointer',
                              leaderBinding?.highlightClass
                            )}
                          >
                            <Plus className="size-4" />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Right Column: Fixed-Track Cost + Optional Extras + Trash over Formation + Doctrine */}
                  <div className="flex flex-col justify-between items-end shrink-0">
                    {/* Top Row: Optional Extras + Fixed-Width Cost ($0 muted when empty) + Reserved Trash Slot */}
                    <div className="flex flex-wrap items-center justify-end gap-1.5 min-h-6">
                      {topRightExtras}
                      <span
                        className={`w-14 text-right text-[11px] font-bold spa-tabular shrink-0 ${
                          cost > 0 ? 'text-[var(--spa-amber-hot)]' : 'text-[var(--spa-text-muted)]'
                        }`}
                      >
                        ${cost.toLocaleString()}
                      </span>

                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <button
                              type="button"
                              disabled={squadUnits.length === 0}
                              tabIndex={squadUnits.length > 0 ? 0 : -1}
                              aria-label={`Clear Squad ${sqId}`}
                              onClick={() => handleClearSquad(sqId)}
                              className={`size-5 shrink-0 inline-flex items-center justify-center spa-chamfer-sm border border-[var(--spa-border-danger)] bg-[var(--spa-danger-dim)] hover:bg-[rgba(255,59,92,0.3)] text-[#ff9bb0] spa-snap ${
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
                    </div>

                    {/* Bottom Row: Formation & Doctrine Fixed-Width Selects */}
                    <div className="flex items-center gap-1.5 h-[52px]">
                      <div
                        data-config-field={bindings?.formation?.fieldId}
                        className={cn(
                          'inline-flex items-center gap-1 spa-snap',
                          bindings?.formation?.highlightClass
                        )}
                      >
                        <Select
                          value={currentFormation.value}
                          onValueChange={(val) => {
                            if (val) {
                              handleUpdateSquadMeta(sqId, {
                                formation: val as SPASquadFormation,
                              });
                            }
                          }}
                        >
                          <SelectTrigger
                            size="sm"
                            aria-label={`Squad ${sqId} Formation`}
                            className="h-7 w-[88px] px-1.5 text-[9px] font-mono font-bold uppercase bg-[var(--spa-surface-well)] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] hover:border-[var(--spa-amber)] shrink-0"
                          >
                            <span className="flex items-center gap-1.5 min-w-0 truncate">
                              <span
                                className="size-1.5 shrink-0"
                                style={{ backgroundColor: currentFormation.dotColor }}
                              />
                              <span className="truncate">{currentFormation.label}</span>
                            </span>
                          </SelectTrigger>
                          <SelectContent align="start" className="max-h-64 overflow-y-auto">
                            {FORMATION_OPTIONS.map((opt) => (
                              <SelectItem
                                key={opt.value}
                                value={opt.value}
                                className="font-mono text-[10px] uppercase"
                              >
                                <span
                                  className="size-1.5 shrink-0"
                                  style={{ backgroundColor: opt.dotColor }}
                                />
                                <span>{opt.label}</span>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {bindings?.formation?.helpTrigger}
                      </div>

                      <div
                        data-config-field={bindings?.doctrine?.fieldId}
                        className={cn(
                          'inline-flex flex-col items-end justify-center gap-0.5 spa-snap',
                          bindings?.doctrine?.highlightClass
                        )}
                      >
                        <div className="inline-flex items-center gap-1">
                          <Select
                            value={currentDoctrine.value}
                            onValueChange={(val) => {
                              if (val) {
                                const nextDoc = val as SPASquadDoctrine;
                                let nextRef: string | null = null;
                                if (nextDoc === 'flagship' || nextDoc === 'base') nextRef = 'enemy';
                                handleUpdateSquadMeta(sqId, {
                                  doctrine: nextDoc,
                                  doctrineTargetRef: nextRef,
                                });
                              }
                            }}
                          >
                            <SelectTrigger
                              size="sm"
                              aria-label={`Squad ${sqId} Doctrine`}
                              className={cn(
                                'w-[132px] px-1.5 text-[9px] font-mono font-bold uppercase bg-[var(--spa-surface-well)] border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] hover:border-[var(--spa-cyan)] shrink-0',
                                hasSubMenu ? 'h-[24px]' : 'h-7'
                              )}
                            >
                              <span className="flex items-center gap-1.5 min-w-0 truncate">
                                <span
                                  className="size-1.5 shrink-0"
                                  style={{ backgroundColor: currentDoctrine.dotColor }}
                                />
                                <span className="truncate">{currentDoctrine.label}</span>
                              </span>
                            </SelectTrigger>
                            <SelectContent align="end" className="max-h-64 overflow-y-auto">
                              {DOCTRINE_OPTIONS.map((opt) => (
                                <SelectItem
                                  key={opt.value}
                                  value={opt.value}
                                  className="font-mono text-[10px] uppercase"
                                >
                                  <span
                                    className="size-1.5 shrink-0"
                                    style={{ backgroundColor: opt.dotColor }}
                                  />
                                  <span>{opt.label}</span>
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          {bindings?.doctrine?.helpTrigger}
                        </div>

                        {hasSubMenu && (
                          <Select
                            value={selectedTargetOpt ? currentTargetRef : ''}
                            disabled={targetOptions.length === 0}
                            onValueChange={(val) => {
                              if (val) {
                                handleUpdateSquadMeta(sqId, { doctrineTargetRef: val });
                              }
                            }}
                          >
                            <SelectTrigger
                              size="sm"
                              aria-label={`Squad ${sqId} Doctrine Target`}
                              className={cn(
                                'h-[22px] w-[132px] px-1.5 text-[8px] font-mono font-bold uppercase bg-[var(--spa-surface-well)] shrink-0 disabled:opacity-55',
                                conflict.squadMapConflict
                                  ? 'border-red-400 text-red-200'
                                  : 'border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-cyan)]'
                              )}
                            >
                              <span className="flex items-center gap-1 min-w-0 truncate">
                                <span
                                  className="size-1.5 shrink-0"
                                  style={{
                                    backgroundColor:
                                      selectedTargetOpt?.dotColor ??
                                      (conflict.squadMapConflict ? '#ef4444' : '#64748b'),
                                  }}
                                />
                                <span className="truncate">
                                  {selectedTargetOpt
                                    ? selectedTargetOpt.label
                                    : currentTargetRef
                                      ? `${formatEnvObjectTypeLabel(currentTargetRef)} (N/A)`
                                      : targetOptions.length === 0
                                        ? 'None on map'
                                        : 'Select target'}
                                </span>
                              </span>
                            </SelectTrigger>
                            <SelectContent align="end" className="max-h-64 overflow-y-auto">
                              {targetOptions.map((opt) => (
                                <SelectItem
                                  key={opt.value}
                                  value={opt.value}
                                  className="font-mono text-[10px] uppercase"
                                >
                                  <span
                                    className="size-1.5 shrink-0"
                                    style={{ backgroundColor: opt.dotColor }}
                                  />
                                  <span>{opt.label}</span>
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {footerExtras}
              </div>
            );
          })}
        </div>
      </div>

      {/* Rapid Dock / Replace Unit Picker (<Dialog>) — Inline Telemetry Cards (No Tooltips) */}
      <Dialog
        open={pickerTarget !== null}
        onOpenChange={(open) => {
          if (!open) setPickerTarget(null);
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="sm:max-w-2xl max-h-[85vh] flex flex-col border-0 bg-transparent p-0 shadow-none"
        >
          <TacticalFrame
            variant="bulkhead"
            chamfer="lg"
            accent="cyan"
            className="max-h-[85vh] min-h-0"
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
                    Filtered for{' '}
                    {DOCTRINE_OPTIONS.find((d) => d.value === pickerDoctrine)?.label ||
                      pickerDoctrine}{' '}
                    ({compatiblePickerUnits.length} compatible)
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
              <ScrollArea className="flex-1 min-h-0 max-h-[64vh]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3">
                  {compatiblePickerUnits.length === 0 && (
                    <div className="sm:col-span-2 py-8 text-center font-mono text-xs text-[var(--spa-text-muted)]">
                      No enabled units are compatible with this doctrine.
                    </div>
                  )}
                  {compatiblePickerUnits.map((unit) => {
                    const spriteUrl = getUnitSpriteUrl(unit.unitClass);
                    const dps = computeUnitDps(unit);
                    const isCurrentReplacement = replacingUnitClass === unit.unitClass;
                    const displayName = unit.displayName || formatUnitClassName(unit.unitClass);

                    return (
                      <button
                        key={unit.unitClass}
                        type="button"
                        onClick={() => handleDockUnit(unit.unitClass)}
                        className={`w-full spa-chamfer-sm spa-surface-well border p-2.5 flex flex-col gap-2 text-left font-mono spa-snap cursor-pointer ${
                          isCurrentReplacement
                            ? 'border-[var(--spa-amber)] bg-[rgba(255,157,0,0.08)] hover:border-[var(--spa-amber-hot)]'
                            : 'border-[var(--spa-border-dim)] hover:border-[var(--spa-cyan)] hover:bg-[#0b1529]'
                        }`}
                      >
                        {/* Top Row: Sprite, Name, Role/Weight, Cost */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="size-9 spa-chamfer-sm bg-[#080d18] border border-[var(--spa-border-dim)] flex items-center justify-center shrink-0">
                              {spriteUrl ? (
                                <img
                                  src={spriteUrl}
                                  alt={displayName}
                                  className="size-7 object-contain"
                                  draggable={false}
                                />
                              ) : (
                                <span className="text-[9px] font-bold text-[var(--spa-text-muted)] uppercase">
                                  {displayName.slice(0, 2)}
                                </span>
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-display text-xs font-bold uppercase text-[var(--spa-text-primary)] truncate leading-tight">
                                  {displayName}
                                </span>
                                {isCurrentReplacement && (
                                  <span className="h-3.5 px-1 inline-flex items-center spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] text-[7px] font-bold shrink-0">
                                    CURRENT
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1 mt-0.5 text-[9px] uppercase text-[var(--spa-text-secondary)] truncate">
                                <span className="truncate">
                                  {unit.roleTag || 'Combat Craft'} · {unit.weightClass}W
                                </span>
                                {unit.isHarvester && (
                                  <span className="h-3.5 px-1 inline-flex items-center spa-chamfer-sm bg-[var(--spa-emerald-dim)] border border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] text-[8px] font-bold shrink-0">
                                    HARV
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <span className="text-xs font-bold text-[var(--spa-amber-hot)] spa-tabular shrink-0">
                            ${unit.resourceCost}
                          </span>
                        </div>

                        {/* Middle Row: Shield / Hull / DPS */}
                        <div className="grid grid-cols-3 gap-1.5 border-t border-[var(--spa-border-dim)] pt-1.5 text-[10px] spa-tabular">
                          <div>
                            <div className="text-[var(--spa-text-muted)] uppercase text-[8px]">
                              Shield
                            </div>
                            <div className="text-[var(--spa-cyan)] font-bold">
                              {Math.round(unit.shieldBase)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[var(--spa-text-muted)] uppercase text-[8px]">
                              Hull
                            </div>
                            <div className="text-[var(--spa-emerald)] font-bold">
                              {Math.round(unit.hullBase)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[var(--spa-text-muted)] uppercase text-[8px]">
                              DPS
                            </div>
                            <div className="text-[var(--spa-amber-hot)] font-bold">
                              {dps > 0 ? `${dps}/s` : '—'}
                            </div>
                          </div>
                        </div>

                        {/* Bottom Row: Speed & Cargo/Range */}
                        <div className="flex items-center justify-between gap-2 border-t border-[var(--spa-border-dim)] pt-1 text-[9px] text-[var(--spa-text-secondary)] spa-tabular">
                          <span>
                            Spd:{' '}
                            <strong className="text-[var(--spa-text-primary)]">
                              {Math.round(unit.speed)}
                            </strong>
                          </span>
                          {unit.isHarvester ? (
                            <span>
                              Cargo:{' '}
                              <strong className="text-[var(--spa-amber-hot)]">
                                ${unit.cargoCapacity}
                              </strong>{' '}
                              ·{' '}
                              <strong className="text-[var(--spa-emerald)]">
                                {unit.harvestRatePerSec}/s
                              </strong>
                            </span>
                          ) : (
                            <span>
                              Rng:{' '}
                              <strong className="text-[var(--spa-cyan)]">
                                {Math.round(unit.projectileRange)}px
                              </strong>
                            </span>
                          )}
                        </div>
                      </button>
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
