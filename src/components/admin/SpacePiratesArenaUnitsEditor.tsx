// src/components/admin/SpacePiratesArenaUnitsEditor.tsx
// Sharp accordion editor for Space Pirate's Arena units (spa_unit_configs).
// Powered by Base UI primitives + lucide-react + universal `?` Config Help & Search Highlights.
import React, { useEffect, useId, useMemo, useState } from 'react';
import { ChevronDown, Maximize2, Plus, Save, Search, Trash2, X } from 'lucide-react';
import {
  SPAResource,
  SPUnitTemplateSummary,
  SPAUnitConfig,
  SPA_AI_BEHAVIORS,
  adminDeleteSPAUnit,
  adminSaveSPAUnit,
  defaultSPAUnitExtendedStats,
  formatSPAAIBehaviorLabel,
  getDefaultArenaUnitSizePx,
  resolveArenaUnitSizePx,
} from '../../services/spaService';
import {
  formatUnitClassName,
  getUnitSpriteUrl,
} from '../../utils/unitFormatting';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  ConfigHelpTrigger,
  useConfigFieldHighlight,
  useVariableInfoStore,
} from '../common/VariableInfoModal';
import { UnitSizeScaleModal } from './UnitSizeScaleModal';
import { SPAUnitExtendedStatsPanel } from './SPAUnitExtendedStatsPanel';

export interface SpacePiratesArenaUnitsEditorProps {
  units: Record<string, SPAUnitConfig>;
  unitTemplates: Record<string, SPUnitTemplateSummary>;
  resources?: Record<string, SPAResource>;
  defaultArenaMapId?: number;
  onConfigChanged: () => Promise<void>;
}

interface UnitSelectOpt {
  value: string;
  label: string;
  dotColor?: string;
  badge?: string;
  meta?: string;
}

type RosterFilter = 'all' | 'combat' | 'harvesters' | 'disabled';

const PROJ_TYPE_OPTIONS: readonly UnitSelectOpt[] = [
  { value: 'laser', label: 'Laser', dotColor: '#38bdf8' },
  { value: 'rotary', label: 'Rotary', dotColor: '#fbbf24' },
  { value: 'ion', label: 'Ion', dotColor: '#22d3ee' },
  { value: 'railgun', label: 'Railgun', dotColor: '#a78bfa' },
  { value: 'torpedo', label: 'Torpedo', dotColor: '#fb923c' },
  { value: 'cryo', label: 'Cryo AoE', dotColor: '#67e8f9' },
  { value: 'none', label: 'None', dotColor: '#64748b' },
];

const HARVESTER_ONLY_FIELDS = new Set(['units.cargoCapacity', 'units.harvestRatePerSec']);
const CRYO_ONLY_FIELDS = new Set([
  'units.cryoRadius',
  'units.cryoDurationSeconds',
  'units.cryoSlowFactor',
]);
const WEAPON_ONLY_FIELDS = new Set([
  'units.projType',
  'units.damagePerShot',
  'units.maxCooldown',
  'units.projectileSpeed',
  'units.projectileRange',
  'units.optimalRange',
]);
const NON_BASE_ONLY_FIELDS = new Set(['units.resourceCost', 'units.speed', 'units.isEnabled']);

function unitExposesField(u: SPAUnitConfig, fieldId: string): boolean {
  if (HARVESTER_ONLY_FIELDS.has(fieldId)) return u.isHarvester;
  if (CRYO_ONLY_FIELDS.has(fieldId)) return u.canFire && u.projType === 'cryo';
  if (WEAPON_ONLY_FIELDS.has(fieldId)) return u.canFire;
  if (NON_BASE_ONLY_FIELDS.has(fieldId)) return !u.isBase;
  return true;
}

interface SharpUnitSelectProps {
  value: string;
  options: readonly UnitSelectOpt[];
  onValueChange: (val: string) => void;
  ariaLabel: string;
  placeholder?: string;
  triggerClassName?: string;
}

const SharpUnitSelect: React.FC<SharpUnitSelectProps> = ({
  value,
  options,
  onValueChange,
  ariaLabel,
  placeholder = 'Select...',
  triggerClassName,
}) => {
  const activeOpt = options.find((o) => o.value === value);
  return (
    <Select
      value={value}
      onValueChange={(val) => {
        if (val) onValueChange(val);
      }}
    >
      <SelectTrigger
        size="sm"
        aria-label={ariaLabel}
        className={cn(
          'h-7 w-full px-2 text-[11px] font-mono bg-[#040814]/95 border-white/12 text-slate-100 hover:border-cyan-400/50',
          triggerClassName
        )}
      >
        <span className="flex items-center gap-1.5 min-w-0 truncate">
          {activeOpt?.dotColor && (
            <span
              className="size-1.5 rounded-none shrink-0"
              style={{ backgroundColor: activeOpt.dotColor }}
            />
          )}
          <span className="truncate">{activeOpt?.label ?? (value || placeholder)}</span>
          {activeOpt?.badge && (
            <span className="px-1 bg-white/[0.06] border border-white/10 text-[9px] text-slate-300 shrink-0">
              {activeOpt.badge}
            </span>
          )}
        </span>
      </SelectTrigger>
      <SelectContent align="start">
        {options.map((opt) => (
          <SelectItem key={opt.value} value={opt.value} className="font-mono text-[11px]">
            {opt.dotColor && (
              <span
                className="size-1.5 rounded-none shrink-0"
                style={{ backgroundColor: opt.dotColor }}
              />
            )}
            <span className="truncate">{opt.label}</span>
            {opt.badge && (
              <span className="ml-1 px-1 bg-white/[0.06] border border-white/10 text-[9px] text-slate-300 shrink-0">
                {opt.badge}
              </span>
            )}
            {opt.meta && (
              <span className="ml-auto pl-2 text-[9px] uppercase text-emerald-300/80 shrink-0">
                {opt.meta}
              </span>
            )}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

interface UnitFieldBoxProps {
  fieldId: string;
  label: string;
  labelClassName?: string;
  className?: string;
  children: React.ReactNode;
}

const UnitFieldBox: React.FC<UnitFieldBoxProps> = ({
  fieldId,
  label,
  labelClassName = 'text-slate-400',
  className,
  children,
}) => {
  const { highlightClass } = useConfigFieldHighlight(fieldId);
  return (
    <div
      data-config-field={fieldId}
      className={cn('flex flex-col gap-1 p-1 -m-1 transition-all', highlightClass, className)}
    >
      <div className="flex items-center justify-between gap-1">
        <Label className={cn('font-mono text-[9px] uppercase tracking-wide', labelClassName)}>
          {label}
        </Label>
        <ConfigHelpTrigger fieldKey={fieldId} />
      </div>
      {children}
    </div>
  );
};

interface UnitSwitchChipProps {
  fieldId: string;
  label: string;
  labelClassName?: string;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
}

const UnitSwitchChip: React.FC<UnitSwitchChipProps> = ({
  fieldId,
  label,
  labelClassName = 'text-slate-200',
  checked,
  disabled,
  onCheckedChange,
}) => {
  const id = useId();
  const { highlightClass } = useConfigFieldHighlight(fieldId);
  return (
    <div
      data-config-field={fieldId}
      className={cn(
        'inline-flex items-center gap-1.5 h-7 px-2 bg-[#040814]/95 border border-white/12 transition-all',
        disabled && 'opacity-50',
        highlightClass
      )}
    >
      <Switch
        id={id}
        size="sm"
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
      />
      <Label
        htmlFor={id}
        className={cn(
          'font-mono text-[10px] uppercase tracking-wide',
          disabled ? 'cursor-not-allowed' : 'cursor-pointer',
          labelClassName
        )}
      >
        {label}
      </Label>
      <ConfigHelpTrigger fieldKey={fieldId} />
    </div>
  );
};

export const SpacePiratesArenaUnitsEditor: React.FC<SpacePiratesArenaUnitsEditorProps> = ({
  units,
  unitTemplates,
  resources,
  defaultArenaMapId = 0,
  onConfigChanged,
}) => {
  const [selectedTemplate, setSelectedTemplate] = useState<string>('');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, SPAUnitConfig>>({});
  const [sizeModalUnitClass, setSizeModalUnitClass] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [rosterSearch, setRosterSearch] = useState<string>('');
  const [rosterFilter, setRosterFilter] = useState<RosterFilter>('all');

  const highlightedFieldId = useVariableInfoStore((s) => s.highlightedFieldId);
  const infoModalOpen = useVariableInfoStore((s) => s.open);
  const { highlightClass: isEnabledHighlightClass } = useConfigFieldHighlight('units.isEnabled');

  const unitList = useMemo(() => {
    return Object.values(units).sort((a, b) => {
      if (a.isBase !== b.isBase) return a.isBase ? 1 : -1;
      if (a.weightClass !== b.weightClass) return a.weightClass - b.weightClass;
      if (a.resourceCost !== b.resourceCost) return a.resourceCost - b.resourceCost;
      return a.unitClass.localeCompare(b.unitClass);
    });
  }, [units]);

  const filterCounts = useMemo(() => {
    let combat = 0;
    let harvesters = 0;
    let disabled = 0;
    for (const u of unitList) {
      if (u.isHarvester) harvesters++;
      else if (!u.isBase) combat++;
      if (!u.isEnabled) disabled++;
    }
    return { all: unitList.length, combat, harvesters, disabled };
  }, [unitList]);

  const filteredUnits = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    return unitList.filter((u) => {
      if (rosterFilter === 'combat' && (u.isHarvester || u.isBase)) return false;
      if (rosterFilter === 'harvesters' && !u.isHarvester) return false;
      if (rosterFilter === 'disabled' && u.isEnabled) return false;
      if (!q) return true;
      const haystack = `${u.displayName} ${u.unitClass} ${u.roleTag} ${u.aiBehavior}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [unitList, rosterFilter, rosterSearch]);

  const firstNonBaseKey = useMemo(() => {
    return filteredUnits.find((u) => !u.isBase)?.unitClass ?? null;
  }, [filteredUnits]);

  // Auto-expand the best matching unit drawer when jumping from Ctrl+K Search Engine to any `units.*` field
  useEffect(() => {
    if (!highlightedFieldId || !highlightedFieldId.startsWith('units.') || infoModalOpen) return;

    if (highlightedFieldId === 'units.isEnabled') {
      if (!firstNonBaseKey) {
        setRosterFilter('all');
        setRosterSearch('');
      }
      return;
    }

    const currentUnit = expandedKey ? units[expandedKey] : undefined;
    const currentDraft = currentUnit ? drafts[currentUnit.unitClass] || currentUnit : undefined;
    const currentIsVisible = currentUnit
      ? filteredUnits.some((u) => u.unitClass === currentUnit.unitClass)
      : false;

    if (!currentDraft || !currentIsVisible || !unitExposesField(currentDraft, highlightedFieldId)) {
      const candidate =
        unitList.find((u) => unitExposesField(drafts[u.unitClass] || u, highlightedFieldId)) ||
        unitList[0];
      if (candidate) {
        if (!filteredUnits.some((u) => u.unitClass === candidate.unitClass)) {
          setRosterFilter('all');
          setRosterSearch('');
        }
        setExpandedKey(candidate.unitClass);
      }
    }

    let raf1 = 0;
    let raf2 = 0;
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>(
          `[data-config-field="${CSS.escape(highlightedFieldId)}"]`
        );
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, [highlightedFieldId, infoModalOpen, expandedKey, units, drafts, unitList, filteredUnits, firstNonBaseKey]);

  const templateOptions = useMemo<UnitSelectOpt[]>(() => {
    return Object.keys(unitTemplates)
      .sort()
      .map((key) => {
        const tmpl = unitTemplates[key];
        const exists = Boolean(units[key]);
        return {
          value: key,
          label: formatUnitClassName(key),
          badge: tmpl?.weightClass ? `${tmpl.weightClass}W` : undefined,
          meta: exists ? 'Added' : undefined,
        };
      });
  }, [unitTemplates, units]);

  const activeTemplateKey = selectedTemplate || templateOptions[0]?.value || '';

  const aiBehaviorOptions = useMemo<UnitSelectOpt[]>(
    () =>
      SPA_AI_BEHAVIORS.map((b) => ({
        value: b.value,
        label: b.label,
      })),
    []
  );

  const getDraft = (u: SPAUnitConfig): SPAUnitConfig => drafts[u.unitClass] || u;

  const patchDraft = (u: SPAUnitConfig, patch: Partial<SPAUnitConfig>) => {
    const cur = getDraft(u);
    setDrafts((prev) => ({
      ...prev,
      [u.unitClass]: { ...cur, ...patch },
    }));
    setStatusMsg(null);
  };

  const handleAddUnit = async () => {
    if (!activeTemplateKey) return;
    if (units[activeTemplateKey]) {
      setRosterFilter('all');
      setRosterSearch('');
      setExpandedKey(activeTemplateKey);
      setStatusMsg(`"${formatUnitClassName(activeTemplateKey)}" is already in the Arena roster.`);
      return;
    }

    const tmpl = unitTemplates[activeTemplateKey];
    const weight = Math.max(1, Math.min(5, Math.round(tmpl?.weightClass || 2)));
    const isHarvester =
      activeTemplateKey === 'mining_barge' ||
      activeTemplateKey === 'plasma_skimmer' ||
      activeTemplateKey === 'grav_extractor';
    const isRepair = activeTemplateKey === 'aegis_repair';
    const isCryo = activeTemplateKey === 'cryo_flak';

    const rawTurn = tmpl?.turnRate || 0.1;
    const turnRate = Number((rawTurn > 0.8 ? rawTurn / 60 : rawTurn).toFixed(3));
    const speed = Number(Math.min(4.5, Math.max(1.0, (tmpl?.speed || 1.5) * 1.6)).toFixed(2));
    const projRange = isHarvester
      ? 0
      : Math.min(900, Math.max(320, Math.round(tmpl?.projectileRange || 420)));
    const optRange = isHarvester
      ? 0
      : Math.min(
          Math.round(projRange * 0.88),
          Math.round(
            tmpl?.optimalRange && tmpl.optimalRange > 0 ? tmpl.optimalRange : projRange * 0.68
          )
        );

    const newUnit: SPAUnitConfig = {
      unitClass: activeTemplateKey,
      displayName: formatUnitClassName(activeTemplateKey),
      roleTag: isHarvester ? 'Harvester' : isRepair ? 'Field Support' : 'Combat',
      weightClass: weight,
      unitSizePx: getDefaultArenaUnitSizePx(activeTemplateKey, false, weight),
      resourceCost: weight * 50,
      isBase: false,
      unifiedVitals: false,
      isHarvester,
      isCommandShip: activeTemplateKey === 'battalion_command_ship' || activeTemplateKey === 'flagship',
      cargoCapacity: isHarvester ? 240 : 0,
      harvestRatePerSec: isHarvester ? 35 : 0,
      aiBehavior: isHarvester
        ? 'harvester_gather_return'
        : isRepair
        ? 'aegis_repair'
        : isCryo
        ? 'cryo_support'
        : 'skirmish_seek',
      projType: isHarvester ? 'none' : isCryo ? 'cryo' : 'laser',
      canFire: !isHarvester,
      shieldBase: Math.round(tmpl?.shieldBase || weight * 75),
      hullBase: Math.round(tmpl?.hullBase || weight * 80),
      shieldRegenRate: 0,
      shieldRegenDelaySec: 6,
      healRatePerSec: isRepair ? 90 : 0,
      maxHealSupply: isRepair ? -1 : 0,
      speed,
      turnRate,
      damagePerShot: isHarvester ? 0 : Math.max(12, Math.round((tmpl?.dps || 25) * 0.8)),
      maxCooldown: isHarvester ? 60 : Math.max(8, Math.round(tmpl?.maxCooldown || 14)),
      projectileSpeed: isHarvester ? 0 : Math.min(32, Math.max(12, Math.round(tmpl?.projectileSpeed || 20))),
      projectileRange: projRange,
      optimalRange: optRange,
      maxAmmo: -1,
      cryoRadius: isCryo ? 90 : 0,
      cryoDurationSeconds: isCryo ? 5.5 : 0,
      cryoSlowFactor: isCryo ? 0.45 : 0,
      rallyAuraRadius: isRepair ? 210 : 0,
      isEnabled: true,
      extendedStats: defaultSPAUnitExtendedStats(),
    };

    setBusyKey('add');
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await adminSaveSPAUnit(newUnit);
      await onConfigChanged();
      setRosterFilter('all');
      setRosterSearch('');
      setExpandedKey(activeTemplateKey);
      setStatusMsg(`Added ${newUnit.displayName} (applies to new rooms).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add Arena unit');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleAvailable = async (u: SPAUnitConfig, nextEnabled: boolean) => {
    setBusyKey(u.unitClass);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const cur = getDraft(u);
      await adminSaveSPAUnit({ ...cur, isEnabled: nextEnabled });
      setDrafts((prev) => {
        const copy = { ...prev };
        delete copy[u.unitClass];
        return copy;
      });
      await onConfigChanged();
      setStatusMsg(
        `${u.displayName || formatUnitClassName(u.unitClass)} ${
          nextEnabled ? 'enabled' : 'disabled'
        } (new rooms).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to toggle unit');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveUnit = async (u: SPAUnitConfig) => {
    const cur = getDraft(u);
    setBusyKey(u.unitClass);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await adminSaveSPAUnit(cur);
      setDrafts((prev) => {
        const copy = { ...prev };
        delete copy[u.unitClass];
        return copy;
      });
      await onConfigChanged();
      setStatusMsg(`Saved ${cur.displayName || formatUnitClassName(cur.unitClass)} (new rooms).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save unit');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteUnit = async (u: SPAUnitConfig, e: React.MouseEvent) => {
    e.stopPropagation();
    if (u.isBase) return;
    setBusyKey(u.unitClass);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await adminDeleteSPAUnit(u.unitClass);
      setExpandedKey((prev) => (prev === u.unitClass ? null : prev));
      setDrafts((prev) => {
        const copy = { ...prev };
        delete copy[u.unitClass];
        return copy;
      });
      await onConfigChanged();
      setStatusMsg(`Removed ${u.displayName || formatUnitClassName(u.unitClass)}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to remove unit');
    } finally {
      setBusyKey(null);
    }
  };

  const numCls =
    'h-7 px-2 bg-[#040814]/95 border-white/12 focus-visible:border-cyan-400/70 text-slate-100 font-mono text-[11px] tabular-nums';

  return (
    <div className="flex flex-col gap-3">
      {/* Add Hull & Roster Filter Toolbar */}
      <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-white/[0.08]">
        <div className="flex items-center gap-1.5">
          <div className="w-56">
            <SharpUnitSelect
              value={activeTemplateKey}
              options={templateOptions}
              onValueChange={setSelectedTemplate}
              ariaLabel="Select Hull Template"
              placeholder="Select hull..."
              triggerClassName="border-cyan-400/35 text-cyan-100"
            />
          </div>

          <Button
            type="button"
            size="sm"
            disabled={!activeTemplateKey || busyKey === 'add'}
            onClick={handleAddUnit}
            className="h-7 px-3 bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display text-[11px] font-bold uppercase tracking-wider cursor-pointer shrink-0"
          >
            <Plus className="size-3.5" />
            <span>{busyKey === 'add' ? 'Adding...' : 'Add Hull'}</span>
          </Button>
        </div>

        <div className="h-4 w-px bg-white/10 hidden md:block" />

        {/* Inline Roster Filter */}
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex items-center w-48">
            <Search className="pointer-events-none absolute left-2 size-3 text-slate-500" />
            <Input
              type="text"
              value={rosterSearch}
              onChange={(e) => setRosterSearch(e.target.value)}
              placeholder="Filter roster..."
              aria-label="Filter Arena units roster"
              className="h-7 pl-7 pr-6 bg-[#040814]/95 border-white/12 focus-visible:border-cyan-400/60 font-mono text-[11px] text-slate-100"
            />
            {rosterSearch && (
              <button
                type="button"
                aria-label="Clear roster filter"
                onClick={() => setRosterSearch('')}
                className="absolute right-1.5 size-4 flex items-center justify-center text-slate-500 hover:text-slate-200 cursor-pointer"
              >
                <X className="size-3" />
              </button>
            )}
          </div>

          <ToggleGroup
            multiple={false}
            value={[rosterFilter]}
            onValueChange={(next) => {
              if (next.length === 0) return;
              setRosterFilter(next[0] as RosterFilter);
            }}
            className="bg-[#040814]/95 border border-white/12 p-0.5 gap-0.5"
          >
            <ToggleGroupItem
              value="all"
              className="h-6 px-2 font-mono text-[10px] uppercase text-slate-400 data-[pressed]:bg-cyan-500/20 data-[pressed]:text-cyan-200 cursor-pointer"
            >
              All ({filterCounts.all})
            </ToggleGroupItem>
            <ToggleGroupItem
              value="combat"
              className="h-6 px-2 font-mono text-[10px] uppercase text-slate-400 data-[pressed]:bg-amber-500/20 data-[pressed]:text-amber-200 cursor-pointer"
            >
              Combat ({filterCounts.combat})
            </ToggleGroupItem>
            <ToggleGroupItem
              value="harvesters"
              className="h-6 px-2 font-mono text-[10px] uppercase text-slate-400 data-[pressed]:bg-emerald-500/20 data-[pressed]:text-emerald-200 cursor-pointer"
            >
              Harvesters ({filterCounts.harvesters})
            </ToggleGroupItem>
            <ToggleGroupItem
              value="disabled"
              className="h-6 px-2 font-mono text-[10px] uppercase text-slate-400 data-[pressed]:bg-rose-500/20 data-[pressed]:text-rose-200 cursor-pointer"
            >
              Disabled ({filterCounts.disabled})
            </ToggleGroupItem>
          </ToggleGroup>

          <span className="text-[10px] font-mono text-slate-500 ml-auto hidden xl:inline">
            spa_unit_configs · Individual deployments follow AI behavior
          </span>
        </div>
      </div>

      {errorMsg && <div className="text-[11px] font-mono text-rose-300">{errorMsg}</div>}
      {!errorMsg && statusMsg && (
        <div className="text-[11px] font-mono text-emerald-300">{statusMsg}</div>
      )}

      {/* Sharp Accordion Roster */}
      <div className="flex flex-col gap-1.5">
        {filteredUnits.length === 0 ? (
          <div className="py-8 text-center text-xs font-mono text-slate-500 bg-[#040814]/70 border border-white/[0.08]">
            {unitList.length === 0
              ? 'No Arena units configured.'
              : 'No Arena units match the current filter.'}
          </div>
        ) : (
          filteredUnits.map((u) => {
            const isExpanded = expandedKey === u.unitClass;
            const isBusy = busyKey === u.unitClass;
            const draft = getDraft(u);
            const isDirty = Boolean(drafts[u.unitClass]);
            const sprite = getUnitSpriteUrl(u.unitClass);
            const aiMeta = SPA_AI_BEHAVIORS.find((b) => b.value === draft.aiBehavior);
            const isFirstNonBase = u.unitClass === firstNonBaseKey;
            const liveDps =
              draft.canFire && draft.maxCooldown > 0 && draft.damagePerShot > 0
                ? Math.round((draft.damagePerShot * 60) / draft.maxCooldown)
                : 0;

            return (
              <div
                key={u.unitClass}
                className={cn(
                  'rounded-none border transition-colors',
                  !u.isEnabled
                    ? 'bg-[#040814]/60 border-white/[0.06] opacity-70'
                    : isExpanded
                    ? 'bg-[#081022] border-cyan-400/50'
                    : 'bg-[#050a16]/90 border-white/[0.09] hover:border-white/[0.18]'
                )}
              >
                {/* Row Header */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setExpandedKey(isExpanded ? null : u.unitClass)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setExpandedKey(isExpanded ? null : u.unitClass);
                    }
                  }}
                  className="px-3 py-2 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <ChevronDown
                      className={cn(
                        'size-3.5 text-slate-400 shrink-0 transition-transform duration-150',
                        isExpanded ? 'rotate-0 text-cyan-300' : '-rotate-90'
                      )}
                    />
                    {sprite && (
                      <img
                        src={sprite}
                        alt={u.displayName}
                        className="size-5 object-contain shrink-0"
                      />
                    )}
                    <span className="font-semibold text-xs text-slate-100 truncate">
                      {u.displayName || formatUnitClassName(u.unitClass)}
                    </span>
                    <Badge
                      variant="outline"
                      className="h-4 px-1.5 py-0 text-[9px] font-mono bg-white/[0.04] border-white/12 text-slate-300 shrink-0"
                    >
                      {u.weightClass}W
                    </Badge>
                    {u.isBase && (
                      <Badge
                        variant="outline"
                        className="h-4 px-1.5 py-0 text-[9px] font-mono font-bold uppercase bg-amber-500/15 border-amber-400/45 text-amber-300 shrink-0"
                      >
                        Base
                      </Badge>
                    )}
                    {u.isHarvester && (
                      <Badge
                        variant="outline"
                        className="h-4 px-1.5 py-0 text-[9px] font-mono font-bold uppercase bg-emerald-500/15 border-emerald-400/40 text-emerald-300 shrink-0"
                      >
                        Harv
                      </Badge>
                    )}
                    <span className="hidden sm:inline text-[10px] font-mono text-cyan-200/80 truncate">
                      {formatSPAAIBehaviorLabel(u.aiBehavior)}
                    </span>
                    {isDirty && (
                      <Badge
                        variant="outline"
                        className="h-4 px-1 py-0 text-[9px] font-mono bg-amber-500/15 border-amber-400/45 text-amber-300 shrink-0"
                      >
                        *
                      </Badge>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-mono font-bold text-cyan-300 tabular-nums">
                      {u.isBase ? 'CITADEL' : `$${u.resourceCost}`}
                    </span>

                    {!u.isBase && (
                      <div
                        data-config-field={isFirstNonBase ? 'units.isEnabled' : undefined}
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => e.stopPropagation()}
                        className={cn(
                          'inline-flex items-center gap-1 p-0.5 transition-all',
                          isFirstNonBase && isEnabledHighlightClass
                        )}
                      >
                        {(isFirstNonBase || isExpanded) && (
                          <ConfigHelpTrigger fieldKey="units.isEnabled" />
                        )}
                        <Tooltip>
                          <TooltipTrigger render={<span className="inline-flex items-center" />}>
                            <Switch
                              size="sm"
                              checked={u.isEnabled}
                              disabled={isBusy}
                              aria-label={`Toggle ${u.displayName || u.unitClass} availability`}
                              onCheckedChange={(checked) => handleToggleAvailable(u, checked)}
                            />
                          </TooltipTrigger>
                          <TooltipContent side="top" className="font-mono text-[10px]">
                            {u.isEnabled ? 'Available in new rooms' : 'Disabled in new rooms'}
                          </TooltipContent>
                        </Tooltip>
                      </div>
                    )}

                    {!u.isBase && (
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <Button
                              type="button"
                              variant="outline"
                              size="icon-xs"
                              disabled={isBusy}
                              onClick={(e) => handleDeleteUnit(u, e)}
                              aria-label={`Remove ${u.displayName || u.unitClass}`}
                              className="bg-rose-500/10 hover:bg-rose-500/24 border-rose-400/30 text-rose-300 cursor-pointer"
                            />
                          }
                        >
                          <Trash2 className="size-3" />
                        </TooltipTrigger>
                        <TooltipContent side="top" className="font-mono text-[10px]">
                          Remove from Arena
                        </TooltipContent>
                      </Tooltip>
                    )}
                  </div>
                </div>

                {/* Expanded Editor Drawer */}
                {isExpanded && (
                  <div className="px-3.5 pb-3.5 pt-3 border-t border-white/[0.08] bg-[#040814]/92 flex flex-col gap-3">
                    {/* 3.1 Identity & Role Flags */}
                    <div className="flex flex-wrap items-end gap-3 text-[10px]">
                      <UnitFieldBox fieldId="units.displayName" label="Display Name">
                        <Input
                          type="text"
                          maxLength={64}
                          value={draft.displayName}
                          onChange={(e) => patchDraft(u, { displayName: e.target.value })}
                          className={cn(numCls, 'w-44 font-sans text-white font-semibold')}
                        />
                      </UnitFieldBox>

                      <UnitFieldBox fieldId="units.roleTag" label="Role Tag">
                        <Input
                          type="text"
                          maxLength={48}
                          value={draft.roleTag}
                          onChange={(e) => patchDraft(u, { roleTag: e.target.value })}
                          className={cn(numCls, 'w-36 font-sans text-slate-200')}
                        />
                      </UnitFieldBox>

                      <UnitSwitchChip
                        fieldId="units.isHarvester"
                        label="Harvester"
                        labelClassName="text-emerald-300"
                        checked={draft.isHarvester}
                        disabled={u.isBase}
                        onCheckedChange={(checked) => patchDraft(u, { isHarvester: checked })}
                      />

                      <UnitSwitchChip
                        fieldId="units.isCommandShip"
                        label="Command Ship"
                        labelClassName="text-amber-300"
                        checked={draft.isCommandShip}
                        onCheckedChange={(checked) => patchDraft(u, { isCommandShip: checked })}
                      />

                      <UnitSwitchChip
                        fieldId="units.unifiedVitals"
                        label="Unified Vitals"
                        labelClassName="text-sky-300"
                        checked={draft.unifiedVitals}
                        onCheckedChange={(checked) => patchDraft(u, { unifiedVitals: checked })}
                      />

                      <Button
                        type="button"
                        size="sm"
                        variant={isDirty ? 'default' : 'outline'}
                        disabled={isBusy}
                        onClick={() => handleSaveUnit(u)}
                        className={cn(
                          'h-7 px-3.5 text-[10px] font-display font-bold uppercase tracking-wider cursor-pointer ml-auto',
                          isDirty
                            ? 'bg-cyan-400 hover:bg-cyan-300 text-slate-950'
                            : 'bg-white/[0.06] hover:bg-white/[0.14] border-white/12 text-slate-200'
                        )}
                      >
                        <Save className="size-3" />
                        <span>{isBusy ? '...' : isDirty ? 'Save*' : 'Save'}</span>
                      </Button>
                    </div>

                    {/* 3.2 Economy, Role & Autonomous AI */}
                    <div className="flex flex-wrap items-end gap-3 text-[10px] pt-2.5 border-t border-white/[0.06]">
                      {!u.isBase && (
                        <UnitFieldBox
                          fieldId="units.resourceCost"
                          label="Cost ($)"
                          labelClassName="text-cyan-300"
                        >
                          <Input
                            type="number"
                            min={0}
                            step={5}
                            value={draft.resourceCost}
                            onChange={(e) =>
                              patchDraft(u, {
                                resourceCost: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                              })
                            }
                            className={cn(numCls, 'w-20 text-cyan-300 font-bold')}
                          />
                        </UnitFieldBox>
                      )}

                      <UnitFieldBox fieldId="units.weightClass" label="Weight">
                        <Input
                          type="number"
                          min={1}
                          max={10}
                          value={draft.weightClass}
                          onChange={(e) =>
                            patchDraft(u, {
                              weightClass: Math.min(10, Math.max(1, Number(e.target.value) || 1)),
                            })
                          }
                          className={cn(numCls, 'w-16')}
                        />
                      </UnitFieldBox>

                      <UnitFieldBox
                        fieldId="units.unitSizePx"
                        label="Size (px)"
                        labelClassName="text-cyan-300"
                      >
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setSizeModalUnitClass(u.unitClass)}
                          title="Open ratio-scaled Arena map preview to adjust unit size"
                          className="h-7 px-2.5 bg-[#040814]/95 hover:bg-cyan-500/18 border-cyan-400/35 hover:border-cyan-400/70 text-cyan-200 font-mono text-[11px] font-bold tabular-nums cursor-pointer gap-1.5"
                        >
                          <span>
                            {Math.round(
                              resolveArenaUnitSizePx(
                                draft.unitClass,
                                draft.unitSizePx,
                                draft.isBase,
                                draft.weightClass
                              )
                            )}
                            px
                          </span>
                          <Maximize2 className="size-3 text-cyan-400/80" />
                        </Button>
                      </UnitFieldBox>

                      <UnitFieldBox
                        fieldId="units.aiBehavior"
                        label="AI Behavior"
                        labelClassName="text-amber-300"
                        className="w-48"
                      >
                        <SharpUnitSelect
                          value={draft.aiBehavior}
                          options={aiBehaviorOptions}
                          onValueChange={(val) => patchDraft(u, { aiBehavior: val })}
                          ariaLabel={`${draft.displayName} AI Behavior`}
                          triggerClassName="border-amber-400/30 text-amber-100"
                        />
                      </UnitFieldBox>

                      <UnitFieldBox
                        fieldId="units.rallyAuraRadius"
                        label="Aura / Heal Rad"
                        labelClassName="text-emerald-300"
                      >
                        <Input
                          type="number"
                          min={0}
                          max={600}
                          step={10}
                          value={draft.rallyAuraRadius}
                          onChange={(e) =>
                            patchDraft(u, {
                              rallyAuraRadius: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className={cn(numCls, 'w-24')}
                        />
                      </UnitFieldBox>

                      <UnitFieldBox fieldId="units.maxAmmo" label="Max Ammo">
                        <Input
                          type="number"
                          min={-1}
                          step={1}
                          value={draft.maxAmmo}
                          title="-1 = unlimited"
                          onChange={(e) =>
                            patchDraft(u, {
                              maxAmmo: Math.max(-1, Math.floor(Number(e.target.value) || -1)),
                            })
                          }
                          className={cn(numCls, 'w-20')}
                        />
                      </UnitFieldBox>
                    </div>

                    {/* 3.3 Vitals, Movement & Harvester Logistics */}
                    <div className="flex flex-wrap items-end gap-3 text-[10px] pt-2.5 border-t border-white/[0.06]">
                      <UnitFieldBox
                        fieldId="units.shieldBase"
                        label="Shield"
                        labelClassName="text-cyan-300"
                      >
                        <Input
                          type="number"
                          min={0}
                          step={10}
                          value={draft.shieldBase}
                          onChange={(e) =>
                            patchDraft(u, { shieldBase: Math.max(0, Number(e.target.value) || 0) })
                          }
                          className={cn(numCls, 'w-20')}
                        />
                      </UnitFieldBox>

                      <UnitFieldBox
                        fieldId="units.hullBase"
                        label="Hull"
                        labelClassName="text-cyan-300"
                      >
                        <Input
                          type="number"
                          min={1}
                          step={10}
                          value={draft.hullBase}
                          onChange={(e) =>
                            patchDraft(u, { hullBase: Math.max(1, Number(e.target.value) || 1) })
                          }
                          className={cn(numCls, 'w-20')}
                        />
                      </UnitFieldBox>

                      <UnitFieldBox
                        fieldId="units.shieldRegenRate"
                        label="Shield Regen/s"
                        labelClassName="text-sky-300"
                      >
                        <Input
                          type="number"
                          min={0}
                          step={1}
                          value={draft.shieldRegenRate ?? 0}
                          onChange={(e) =>
                            patchDraft(u, {
                              shieldRegenRate: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className={cn(numCls, 'w-20 text-sky-200')}
                        />
                      </UnitFieldBox>

                      <UnitFieldBox
                        fieldId="units.shieldRegenDelaySec"
                        label="Regen Delay (s)"
                        labelClassName="text-sky-300"
                      >
                        <Input
                          type="number"
                          min={0}
                          step={0.5}
                          value={draft.shieldRegenDelaySec ?? 6}
                          onChange={(e) =>
                            patchDraft(u, {
                              shieldRegenDelaySec: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className={cn(numCls, 'w-20 text-sky-200')}
                        />
                      </UnitFieldBox>

                      <UnitFieldBox
                        fieldId="units.healRatePerSec"
                        label="Heal Rate/s"
                        labelClassName="text-emerald-300"
                      >
                        <Input
                          type="number"
                          min={0}
                          step={5}
                          value={draft.healRatePerSec ?? 0}
                          onChange={(e) =>
                            patchDraft(u, {
                              healRatePerSec: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className={cn(numCls, 'w-20 text-emerald-200')}
                        />
                      </UnitFieldBox>

                      <UnitFieldBox
                        fieldId="units.maxHealSupply"
                        label="Max Heal Supply"
                        labelClassName="text-emerald-300"
                      >
                        <div className="flex items-center gap-1.5">
                          <div className="inline-flex items-center gap-1.5 h-7 px-2 bg-[#040814]/95 border border-emerald-400/25">
                            <Switch
                              size="sm"
                              checked={(draft.maxHealSupply ?? 0) < 0}
                              aria-label={`${draft.displayName} Unlimited Max Heal Supply`}
                              onCheckedChange={(unlimited) =>
                                patchDraft(u, {
                                  maxHealSupply: unlimited ? -1 : 600,
                                })
                              }
                            />
                            <span className="font-mono text-[10px] uppercase text-emerald-200">
                              ∞
                            </span>
                          </div>
                          {(draft.maxHealSupply ?? 0) >= 0 && (
                            <Input
                              type="number"
                              min={-1}
                              step={50}
                              value={draft.maxHealSupply ?? 0}
                              title="-1 = unlimited, 0 = none, > 0 = finite heal cap"
                              onChange={(e) => {
                                const raw = Number(e.target.value);
                                const next = !Number.isFinite(raw)
                                  ? 0
                                  : raw < 0
                                  ? -1
                                  : raw;
                                patchDraft(u, { maxHealSupply: next });
                              }}
                              className={cn(numCls, 'w-20 text-emerald-200')}
                            />
                          )}
                        </div>
                      </UnitFieldBox>

                      {!u.isBase && (
                        <UnitFieldBox fieldId="units.speed" label="Speed">
                          <Input
                            type="number"
                            min={0}
                            max={12}
                            step={0.1}
                            value={draft.speed}
                            onChange={(e) =>
                              patchDraft(u, { speed: Math.max(0, Number(e.target.value) || 0) })
                            }
                            className={cn(numCls, 'w-18')}
                          />
                        </UnitFieldBox>
                      )}

                      <UnitFieldBox fieldId="units.turnRate" label="Turn">
                        <Input
                          type="number"
                          min={0.01}
                          max={0.8}
                          step={0.01}
                          value={draft.turnRate}
                          onChange={(e) =>
                            patchDraft(u, {
                              turnRate: Math.max(0.01, Number(e.target.value) || 0.05),
                            })
                          }
                          className={cn(numCls, 'w-18')}
                        />
                      </UnitFieldBox>

                      {draft.isHarvester && (
                        <>
                          <UnitFieldBox
                            fieldId="units.cargoCapacity"
                            label="Cargo Cap"
                            labelClassName="text-emerald-300"
                          >
                            <Input
                              type="number"
                              min={0}
                              step={10}
                              value={draft.cargoCapacity}
                              onChange={(e) =>
                                patchDraft(u, {
                                  cargoCapacity: Math.max(
                                    0,
                                    Math.floor(Number(e.target.value) || 0)
                                  ),
                                })
                              }
                              className={cn(numCls, 'w-22 text-emerald-300')}
                            />
                          </UnitFieldBox>

                          <UnitFieldBox
                            fieldId="units.harvestRatePerSec"
                            label="Harvest/s"
                            labelClassName="text-emerald-300"
                          >
                            <Input
                              type="number"
                              min={0}
                              step={2}
                              value={draft.harvestRatePerSec}
                              onChange={(e) =>
                                patchDraft(u, {
                                  harvestRatePerSec: Math.max(
                                    0,
                                    Math.floor(Number(e.target.value) || 0)
                                  ),
                                })
                              }
                              className={cn(numCls, 'w-20 text-emerald-300')}
                            />
                          </UnitFieldBox>
                        </>
                      )}
                    </div>

                    {/* 3.4 Weapons, Ballistics & Cryo AoE */}
                    <div className="flex flex-wrap items-end gap-3 text-[10px] pt-2.5 border-t border-white/[0.06]">
                      <UnitSwitchChip
                        fieldId="units.canFire"
                        label={draft.canFire ? 'Can Fire: Yes' : 'Can Fire: No'}
                        labelClassName={draft.canFire ? 'text-cyan-300' : 'text-slate-400'}
                        checked={draft.canFire}
                        onCheckedChange={(nextFire) => {
                          patchDraft(u, {
                            canFire: nextFire,
                            projType: nextFire
                              ? draft.projType && draft.projType !== 'none'
                                ? draft.projType
                                : 'laser'
                              : 'none',
                          });
                        }}
                      />

                      {draft.canFire && (
                        <>
                          <UnitFieldBox
                            fieldId="units.projType"
                            label="Projectile"
                            labelClassName="text-sky-300"
                            className="w-32"
                          >
                            <SharpUnitSelect
                              value={draft.projType || 'laser'}
                              options={PROJ_TYPE_OPTIONS}
                              ariaLabel={`${draft.displayName} Projectile Type`}
                              onValueChange={(val) => {
                                const patch: Partial<SPAUnitConfig> = {
                                  projType: val,
                                  canFire: val !== 'none',
                                };
                                if (val === 'cryo') {
                                  if (draft.cryoRadius <= 0) patch.cryoRadius = 90;
                                  if (draft.cryoDurationSeconds <= 0) patch.cryoDurationSeconds = 5.5;
                                  if (draft.cryoSlowFactor <= 0) patch.cryoSlowFactor = 0.45;
                                }
                                patchDraft(u, patch);
                              }}
                              triggerClassName="border-sky-400/35 text-sky-100"
                            />
                          </UnitFieldBox>

                          <UnitFieldBox fieldId="units.damagePerShot" label="Dmg/Shot">
                            <Input
                              type="number"
                              min={0}
                              value={draft.damagePerShot}
                              onChange={(e) =>
                                patchDraft(u, {
                                  damagePerShot: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className={cn(numCls, 'w-20')}
                            />
                          </UnitFieldBox>

                          <UnitFieldBox fieldId="units.maxCooldown" label="Cooldown">
                            <Input
                              type="number"
                              min={1}
                              value={draft.maxCooldown}
                              onChange={(e) =>
                                patchDraft(u, {
                                  maxCooldown: Math.max(
                                    1,
                                    Math.floor(Number(e.target.value) || 1)
                                  ),
                                })
                              }
                              className={cn(numCls, 'w-18')}
                            />
                          </UnitFieldBox>

                          <UnitFieldBox fieldId="units.projectileSpeed" label="Proj Spd">
                            <Input
                              type="number"
                              min={1}
                              max={100}
                              value={draft.projectileSpeed}
                              onChange={(e) =>
                                patchDraft(u, {
                                  projectileSpeed: Math.max(1, Number(e.target.value) || 1),
                                })
                              }
                              className={cn(numCls, 'w-18')}
                            />
                          </UnitFieldBox>

                          <UnitFieldBox fieldId="units.projectileRange" label="Range">
                            <Input
                              type="number"
                              min={100}
                              max={2000}
                              step={20}
                              value={draft.projectileRange}
                              onChange={(e) =>
                                patchDraft(u, {
                                  projectileRange: Math.max(100, Number(e.target.value) || 100),
                                })
                              }
                              className={cn(numCls, 'w-20')}
                            />
                          </UnitFieldBox>

                          <UnitFieldBox fieldId="units.optimalRange" label="Opt Rng">
                            <Input
                              type="number"
                              min={50}
                              max={2000}
                              step={20}
                              value={draft.optimalRange}
                              onChange={(e) =>
                                patchDraft(u, {
                                  optimalRange: Math.max(50, Number(e.target.value) || 50),
                                })
                              }
                              className={cn(numCls, 'w-20')}
                            />
                          </UnitFieldBox>
                        </>
                      )}

                      {draft.canFire && draft.projType === 'cryo' && (
                        <>
                          <UnitFieldBox
                            fieldId="units.cryoRadius"
                            label="Cryo Rad"
                            labelClassName="text-cyan-300"
                          >
                            <Input
                              type="number"
                              min={10}
                              max={400}
                              step={5}
                              value={draft.cryoRadius}
                              onChange={(e) =>
                                patchDraft(u, {
                                  cryoRadius: Math.max(10, Number(e.target.value) || 10),
                                })
                              }
                              className={cn(numCls, 'w-18 text-cyan-200')}
                            />
                          </UnitFieldBox>

                          <UnitFieldBox
                            fieldId="units.cryoDurationSeconds"
                            label="Dur (s)"
                            labelClassName="text-cyan-300"
                          >
                            <Input
                              type="number"
                              min={0.5}
                              max={30}
                              step={0.5}
                              value={draft.cryoDurationSeconds}
                              onChange={(e) =>
                                patchDraft(u, {
                                  cryoDurationSeconds: Math.max(
                                    0.5,
                                    Number(e.target.value) || 0.5
                                  ),
                                })
                              }
                              className={cn(numCls, 'w-18 text-cyan-200')}
                            />
                          </UnitFieldBox>

                          <UnitFieldBox
                            fieldId="units.cryoSlowFactor"
                            label="Slow"
                            labelClassName="text-cyan-300"
                          >
                            <Input
                              type="number"
                              min={0.1}
                              max={0.95}
                              step={0.05}
                              value={draft.cryoSlowFactor}
                              onChange={(e) =>
                                patchDraft(u, {
                                  cryoSlowFactor: Math.min(
                                    0.95,
                                    Math.max(0.1, Number(e.target.value) || 0.45)
                                  ),
                                })
                              }
                              className={cn(numCls, 'w-18 text-cyan-200')}
                            />
                          </UnitFieldBox>
                        </>
                      )}
                    </div>

                    {/* 3.5–3.9 Extended Unit Config (All 64 unit_templates DB Stats) */}
                    <SPAUnitExtendedStatsPanel
                      unitClass={u.unitClass}
                      stats={draft.extendedStats}
                      onPatch={(extPatch) =>
                        patchDraft(u, {
                          extendedStats: {
                            ...defaultSPAUnitExtendedStats(),
                            ...(draft.extendedStats || {}),
                            ...extPatch,
                          },
                        })
                      }
                    />

                    {/* Footer Telemetry Summary */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-400 pt-2 border-t border-white/[0.06]">
                      <span className="text-slate-400">
                        {aiMeta?.summary || "Space Pirate's Arena autonomous AI protocol"}
                      </span>
                      <span className="tabular-nums text-slate-300">
                        {draft.weightClass}W ·{' '}
                        {Math.round(
                          resolveArenaUnitSizePx(
                            draft.unitClass,
                            draft.unitSizePx,
                            draft.isBase,
                            draft.weightClass
                          )
                        )}
                        px · {draft.shieldBase}/{draft.hullBase} HP
                        {draft.shieldRegenRate > 0 ? ` · +${draft.shieldRegenRate} Shld/s` : ''}
                        {draft.healRatePerSec > 0
                          ? ` · Heal ${draft.healRatePerSec}/s (${
                              draft.maxHealSupply < 0 ? '∞' : draft.maxHealSupply
                            })`
                          : ''}
                        {liveDps > 0 ? ` · ${liveDps} DPS` : ''} · Spd {draft.speed}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <UnitSizeScaleModal
        open={Boolean(sizeModalUnitClass && units[sizeModalUnitClass])}
        unit={
          sizeModalUnitClass && units[sizeModalUnitClass]
            ? getDraft(units[sizeModalUnitClass])
            : null
        }
        allUnits={units}
        resources={resources}
        defaultArenaMapId={defaultArenaMapId}
        saving={Boolean(sizeModalUnitClass && busyKey === sizeModalUnitClass)}
        onClose={() => setSizeModalUnitClass(null)}
        onApply={(nextPx) => {
          if (!sizeModalUnitClass || !units[sizeModalUnitClass]) return;
          patchDraft(units[sizeModalUnitClass], { unitSizePx: nextPx });
        }}
        onApplyAndSave={async (nextPx) => {
          if (!sizeModalUnitClass || !units[sizeModalUnitClass]) return;
          const baseUnit = units[sizeModalUnitClass];
          const nextUnit: SPAUnitConfig = { ...getDraft(baseUnit), unitSizePx: nextPx };
          setBusyKey(baseUnit.unitClass);
          setErrorMsg(null);
          setStatusMsg(null);
          try {
            await adminSaveSPAUnit(nextUnit);
            setDrafts((prev) => {
              const copy = { ...prev };
              delete copy[baseUnit.unitClass];
              return copy;
            });
            await onConfigChanged();
            setStatusMsg(
              `Saved ${nextUnit.displayName || formatUnitClassName(baseUnit.unitClass)} size (${Math.round(nextPx)}px, new rooms).`
            );
          } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : 'Failed to save unit size');
          } finally {
            setBusyKey(null);
          }
        }}
      />
    </div>
  );
};
