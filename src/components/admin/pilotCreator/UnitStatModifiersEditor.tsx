// src/components/admin/pilotCreator/UnitStatModifiersEditor.tsx
// Broadcast Deck Dialect-A composable multi-variable Unit Config modifier builder for Pilot Skills & Perks.
// Single grouped TacticalCombobox, duplicate-variable guard, polarity-colored rows, full units, dirty/undo.
import React, { useMemo, useRef, useState } from 'react';
import { AlertTriangle, Filter, RotateCcw, Sliders } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  InlineConfirmArm,
  TacticalCombobox,
  TacticalNumberInput,
  TacticalSegmentedControl,
  TacticalSelect,
  type TacticalComboboxOption,
} from '@/components/admin/ui';
import type {
  UnitStatModifier,
  UnitStatModifierOp,
  UnitStatVarMeta,
} from '../../../services/pilotAdminService';
import type { SPAUnitConfig } from '../../../services/spaService';
import {
  buildUnitModifierRegistryMap,
  classifyUnitStatModifierTone,
  formatEnumOptionLabel,
  formatUnitStatModifier,
} from '../../../utils/unitStatModifiers';

const MAX_MODIFIERS = 16;

const INSTANT_SKILL_KEYS = new Set([
  'special.deployAuxiliary',
  'special.shieldBurstPct',
  'special.hullRepairPct',
]);

const HARVESTER_STAT_KEYS = new Set(['cargoCapacity', 'harvestRatePerSec']);
const REPAIR_STAT_KEYS = new Set(['healRatePerSec', 'maxHealSupply']);
const CRYO_STAT_KEYS = new Set(['cryoRadius', 'cryoDurationSeconds', 'cryoSlowFactor']);
const AUX_STAT_KEYS = new Set([
  'special.auxCapAdd',
  'special.auxHpMult',
  'special.deployAuxiliary',
]);
const WEAPON_STAT_KEYS = new Set([
  'projType',
  'damagePerShot',
  'maxCooldown',
  'projectileSpeed',
  'projectileRange',
  'optimalRange',
  'maxAmmo',
  'ext.shieldPenetrationFactor',
  'ext.maxRange',
  'ext.engagementRangeCap',
  'ext.weaponDispersionBloom',
  'ext.projectileTrackingCapability',
  'ext.sustainedFireLimitSeconds',
  'ext.barrelCoolingDurationSeconds',
  'ext.frontQuadrantWeaponInterlock',
]);

function isStatApplicableToUnitClass(varKey: string, unit: SPAUnitConfig): boolean {
  if (HARVESTER_STAT_KEYS.has(varKey)) return Boolean(unit.isHarvester);
  if (REPAIR_STAT_KEYS.has(varKey)) return unit.healRatePerSec > 0 || Boolean(unit.isCommandShip);
  if (CRYO_STAT_KEYS.has(varKey)) return Boolean(unit.canFire && unit.projType === 'cryo');
  if (AUX_STAT_KEYS.has(varKey)) return Boolean(unit.isCommandShip && unit.unitClass !== 'flagship');
  if (WEAPON_STAT_KEYS.has(varKey)) return Boolean(unit.canFire);
  if (varKey === 'speed' && unit.isBase && unit.unitClass !== 'flagship') return false;
  return true;
}

export interface UnitStatModifiersEditorProps {
  context: 'skill' | 'perk';
  modifiers: UnitStatModifier[];
  registry: UnitStatVarMeta[];
  usingFallbackRegistry?: boolean;
  onChange: (next: UnitStatModifier[]) => void;
  durationSec?: number;
  /** Optional baseline list for row-level dirty indicators & single-click undo */
  baselineModifiers?: UnitStatModifier[];
  /** Optional unit catalog for class-aware live stat filtering */
  unitClasses?: SPAUnitConfig[];
  /** Optional default PreferredUnitClass filter */
  defaultTargetUnitClass?: string;
}

function defaultModifierForMeta(meta: UnitStatVarMeta): UnitStatModifier {
  if (meta.valueType === 'boolean') {
    return { varKey: meta.varKey, op: 'bool', boolValue: true };
  }
  if (meta.valueType === 'enum') {
    return {
      varKey: meta.varKey,
      op: 'enum',
      stringValue: meta.enumOptions?.[0] ?? '',
    };
  }
  const op: UnitStatModifierOp = meta.defaultOp === 'flat' ? 'flat' : 'percent';
  const defaultVal =
    op === 'percent' ? (meta.lowerIsBetter ? -0.15 : 0.15) : meta.unit === 'ratio' ? 0.15 : 1;
  return { varKey: meta.varKey, op, value: defaultVal };
}

function modifiersEqual(a?: UnitStatModifier, b?: UnitStatModifier): boolean {
  if (!a || !b) return false;
  return (
    a.varKey === b.varKey &&
    a.op === b.op &&
    (a.value ?? 0) === (b.value ?? 0) &&
    Boolean(a.boolValue) === Boolean(b.boolValue) &&
    (a.stringValue ?? '') === (b.stringValue ?? '')
  );
}

const BOOL_SEGMENT_OPTIONS = [
  { value: 'true', label: 'TRUE (ON)' },
  { value: 'false', label: 'FALSE (OFF)' },
] as const;

export const UnitStatModifiersEditor: React.FC<UnitStatModifiersEditorProps> = ({
  context,
  modifiers,
  registry,
  usingFallbackRegistry = false,
  onChange,
  durationSec,
  baselineModifiers,
  unitClasses,
  defaultTargetUnitClass = '',
}) => {
  const fallbackBaselineRef = useRef<UnitStatModifier[] | null>(null);
  if (baselineModifiers === undefined && fallbackBaselineRef.current === null) {
    fallbackBaselineRef.current = modifiers.map((m) => ({ ...m }));
  }
  const effectiveBaseline = baselineModifiers ?? fallbackBaselineRef.current ?? [];

  const [filterUnitClass, setFilterUnitClass] = useState<string>(defaultTargetUnitClass);
  const [showAllLiveStats, setShowAllLiveStats] = useState<boolean>(!defaultTargetUnitClass);

  const selectedFilterUnit = useMemo(
    () => (unitClasses ?? []).find((u) => u.unitClass === filterUnitClass) ?? null,
    [unitClasses, filterUnitClass]
  );

  const eligibleRegistry = useMemo(
    () => registry.filter((m) => (context === 'skill' ? !m.perkOnly : !m.skillOnly)),
    [registry, context]
  );

  const pickerRegistry = useMemo(() => {
    if (!selectedFilterUnit || showAllLiveStats) return eligibleRegistry;
    return eligibleRegistry.filter((m) => isStatApplicableToUnitClass(m.varKey, selectedFilterUnit));
  }, [eligibleRegistry, selectedFilterUnit, showAllLiveStats]);

  const registryMap = useMemo(
    () => buildUnitModifierRegistryMap(eligibleRegistry),
    [eligibleRegistry]
  );

  const usedVarKeys = useMemo(() => new Set(modifiers.map((m) => m.varKey)), [modifiers]);

  const baselineByKey = useMemo(() => {
    const map = new Map<string, UnitStatModifier>();
    for (const m of effectiveBaseline) map.set(m.varKey, m);
    return map;
  }, [effectiveBaseline]);

  const addComboboxOptions = useMemo<TacticalComboboxOption[]>(() => {
    return pickerRegistry.map((item) => {
      const alreadyAdded = usedVarKeys.has(item.varKey);
      const typeTag =
        item.valueType === 'boolean'
          ? 'BOOL'
          : item.valueType === 'enum'
          ? 'ENUM'
          : item.unit || item.defaultOp?.toUpperCase() || 'NUM';
      return {
        value: item.varKey,
        label: item.label,
        group: item.categoryLabel,
        badge: alreadyAdded ? 'ADDED' : typeTag,
        meta: item.varKey,
        searchText: `${item.shortLabel} ${item.unit ?? ''}`,
        disabled: alreadyAdded,
      };
    });
  }, [pickerRegistry, usedVarKeys]);

  const rowSelectOptions = useMemo(() => {
    return eligibleRegistry.map((item) => ({
      value: item.varKey,
      label: `${item.label}${item.unit ? ` (${item.unit})` : ''}`,
      badge: item.categoryLabel,
      searchText: `${item.varKey} ${item.shortLabel}`,
    }));
  }, [eligibleRegistry]);

  const addVariable = (varKey: string) => {
    if (!varKey || modifiers.length >= MAX_MODIFIERS || usedVarKeys.has(varKey)) return;
    const meta = registryMap.get(varKey);
    if (!meta) return;
    onChange([...modifiers, defaultModifierForMeta(meta)]);
  };

  const updateRow = (index: number, nextMod: UnitStatModifier) => {
    const copy = modifiers.slice();
    copy[index] = nextMod;
    onChange(copy);
  };

  const removeRow = (index: number) => {
    onChange(modifiers.filter((_, i) => i !== index));
  };

  const handleRowVarChange = (index: number, newVarKey: string) => {
    const cur = modifiers[index];
    if (!cur || newVarKey === cur.varKey) return;
    // Duplicate-variable guard across rows
    if (modifiers.some((m, i) => i !== index && m.varKey === newVarKey)) return;

    const nextMeta = registryMap.get(newVarKey);
    if (!nextMeta) {
      updateRow(index, { ...cur, varKey: newVarKey });
      return;
    }
    if (nextMeta.valueType === 'boolean') {
      updateRow(index, {
        varKey: newVarKey,
        op: 'bool',
        boolValue: cur.op === 'bool' ? Boolean(cur.boolValue) : true,
      });
      return;
    }
    if (nextMeta.valueType === 'enum') {
      updateRow(index, {
        varKey: newVarKey,
        op: 'enum',
        stringValue:
          cur.op === 'enum' && cur.stringValue && nextMeta.enumOptions?.includes(cur.stringValue)
            ? cur.stringValue
            : nextMeta.enumOptions?.[0] ?? '',
      });
      return;
    }
    if (
      cur.op === 'bool' ||
      cur.op === 'enum' ||
      newVarKey.startsWith('special.') ||
      cur.varKey.startsWith('special.') ||
      (nextMeta.defaultOp && nextMeta.defaultOp !== cur.op)
    ) {
      updateRow(index, defaultModifierForMeta(nextMeta));
    } else {
      updateRow(index, {
        varKey: newVarKey,
        op: cur.op,
        value: cur.value ?? 0,
      });
    }
  };

  const needsDurationWarning =
    context === 'skill' &&
    (durationSec ?? 0) <= 0 &&
    modifiers.some((m) => !INSTANT_SKILL_KEYS.has(m.varKey));

  const isDirtyList =
    modifiers.length !== effectiveBaseline.length ||
    modifiers.some((m, i) => !modifiersEqual(m, effectiveBaseline[i]));

  return (
    <div
      className={cn(
        'sm:col-span-2 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-3 flex flex-col gap-3',
        isDirtyList && 'border-l-4 border-l-[var(--spa-amber)]'
      )}
    >
      {/* Header + Count + Undo All */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b-2 border-[var(--spa-border-dim)]">
        <div className="flex items-center gap-2">
          <Sliders className="size-3.5 text-[var(--spa-amber)]" />
          <span className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)]">
            [UNIT TUNING VARIABLE MODIFIERS]
          </span>
          <span className="px-1.5 py-0.5 rounded-none bg-[var(--spa-bg-deck)] border border-[var(--spa-border-dim)] font-mono text-[10px] font-bold text-[var(--spa-text-primary)] spa-tabular">
            [{modifiers.length}/{MAX_MODIFIERS}]
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] uppercase text-[var(--spa-text-muted)] spa-tabular">
            {pickerRegistry.length}/{eligibleRegistry.length} VARS
          </span>
          {isDirtyList && (
            <button
              type="button"
              onClick={() => onChange(effectiveBaseline.map((m) => ({ ...m })))}
              className="h-6 px-1.5 inline-flex items-center gap-1 rounded-none border border-[var(--spa-amber)] bg-[var(--spa-bg-deck)] hover:bg-[var(--spa-amber)] text-[var(--spa-amber-hot)] hover:text-[#06070a] font-mono text-[9px] font-bold uppercase spa-snap cursor-pointer"
            >
              <RotateCcw className="size-2.5" />
              <span>[RESET]</span>
            </button>
          )}
        </div>
      </div>

      {/* Class-Aware Filtering Bar (defaults to target class stats + "Show All 63 Live Stats" toggle) */}
      {unitClasses && unitClasses.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-none border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] px-2.5 py-1.5">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Filter className="size-3 text-[var(--spa-cyan)] shrink-0" />
            <span className="font-mono text-[10px] uppercase text-[var(--spa-text-secondary)] shrink-0">
              Class Filter:
            </span>
            <div className="w-48 max-w-full">
              <TacticalSelect
                compact
                searchable
                accent="cyan"
                ariaLabel="Filter stats by target unit class"
                value={filterUnitClass || '__all__'}
                onValueChange={(val) => {
                  const next = val === '__all__' ? '' : val;
                  setFilterUnitClass(next);
                  setShowAllLiveStats(!next);
                }}
                options={[
                  { value: '__all__', label: 'All Unit Classes (63 Live Stats)' },
                  ...unitClasses.map((u) => ({
                    value: u.unitClass,
                    label: u.displayName,
                    metaRight: u.unitClass,
                  })),
                ]}
              />
            </div>
          </div>
          {selectedFilterUnit && (
            <button
              type="button"
              onClick={() => setShowAllLiveStats((prev) => !prev)}
              className={cn(
                'h-6 px-2 rounded-none border font-mono text-[10px] uppercase spa-snap cursor-pointer shrink-0',
                showAllLiveStats
                  ? 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)] font-bold'
                  : 'border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-cyan)]'
              )}
            >
              {showAllLiveStats ? 'Showing All 63 Live Stats' : 'Show All 63 Live Stats'}
            </button>
          )}
        </div>
      )}

      {/* Live Inverted Polarity Preview Chips */}
      {modifiers.length > 0 && (
        <div className="flex flex-wrap gap-1.5 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-obsidian)] px-2.5 py-2">
          {modifiers.map((m, idx) => {
            const tone = classifyUnitStatModifierTone(m, registryMap);
            const cls =
              tone === 'buff'
                ? 'bg-[var(--spa-emerald)] text-[#06070a]'
                : tone === 'debuff'
                ? 'bg-[var(--spa-danger)] text-[#06070a]'
                : 'bg-[var(--spa-cyan)] text-[#06070a]';
            return (
              <span
                key={`${m.varKey}-${idx}`}
                className={cn(
                  'px-1.5 py-0.5 rounded-none font-mono text-[10px] font-bold uppercase spa-tabular',
                  cls
                )}
              >
                [{formatUnitStatModifier(m, registryMap)}]
              </span>
            );
          })}
        </div>
      )}

      {/* Backend binary staleness notice */}
      {usingFallbackRegistry && (
        <div className="flex items-center gap-2 rounded-none border-2 border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] px-2.5 py-1.5 font-mono text-[10px] text-[var(--spa-amber-hot)]">
          <AlertTriangle className="size-3.5 shrink-0" />
          <span>
            Using client variable catalog fallback — rebuild &amp; restart the Go backend binary so saved variable modifiers persist and simulate.
          </span>
        </div>
      )}

      {/* Duration hint for skills with unit stat modifiers */}
      {needsDurationWarning && (
        <div className="flex items-center gap-2 rounded-none border-2 border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] px-2.5 py-1.5 font-mono text-[10px] text-[var(--spa-amber-hot)]">
          <AlertTriangle className="size-3.5 shrink-0" />
          <span>
            Unit stat buffs/debuffs require Duration &gt; 0 sec to stay active when triggered.
          </span>
        </div>
      )}

      {/* Single Grouped Combobox Adder (Dialect A — replaces redundant pills + search + select + add) */}
      <div className="flex items-center gap-2">
        <div className="flex-1 min-w-0">
          <TacticalCombobox
            value=""
            onChange={addVariable}
            options={addComboboxOptions}
            placeholder={
              modifiers.length >= MAX_MODIFIERS
                ? `Maximum ${MAX_MODIFIERS} modifiers reached`
                : '+ Search & add unit tuning variable...'
            }
            searchPlaceholder="Filter by variable name, subsystem, or key..."
            emptyText="No eligible variables match"
            allowClear={false}
            size="md"
            disabled={modifiers.length >= MAX_MODIFIERS || eligibleRegistry.length === 0}
            ariaLabel="Add unit tuning variable modifier"
          />
        </div>
      </div>

      {/* Active Modifier Rows */}
      <div className="flex flex-col gap-1.5">
        {modifiers.length === 0 && (
          <div className="rounded-none border-2 border-dashed border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] px-3 py-4 text-center font-mono text-[11px] text-[var(--spa-text-muted)]">
            No unit variable modifiers configured. Select a variable from the combobox above to add one.
          </div>
        )}

        {modifiers.map((mod, idx) => {
          const meta = registryMap.get(mod.varKey);
          const tone = classifyUnitStatModifierTone(mod, registryMap);
          const isBool = meta?.valueType === 'boolean' || mod.op === 'bool';
          const isEnum = meta?.valueType === 'enum' || mod.op === 'enum';
          const isPct = !isBool && !isEnum && mod.op === 'percent';
          const displayNum = isPct
            ? Math.round((mod.value ?? 0) * 10000) / 100
            : mod.value ?? 0;

          const baseRow = baselineByKey.get(mod.varKey);
          const rowDirty = !baseRow || !modifiersEqual(mod, baseRow);

          const polarityBorder =
            tone === 'buff'
              ? 'border-l-[var(--spa-emerald)]'
              : tone === 'debuff'
              ? 'border-l-[var(--spa-danger)]'
              : 'border-l-[var(--spa-cyan)]';

          const rowOptions = [
            ...(!meta
              ? [{ value: mod.varKey, label: `${mod.varKey} (custom)`, badge: 'CUSTOM' }]
              : []),
            ...rowSelectOptions.map((opt) => ({
              ...opt,
              disabled: opt.value !== mod.varKey && usedVarKeys.has(opt.value),
            })),
          ];

          const fullUnit = isPct ? '%' : meta?.unit || undefined;

          return (
            <div
              key={`${idx}-${mod.varKey}`}
              className={cn(
                'grid grid-cols-12 gap-2 items-center rounded-none border-2 border-[var(--spa-border-dim)] border-l-4 bg-[var(--spa-surface-well)] p-2 spa-snap',
                polarityBorder
              )}
            >
              {/* Variable selector */}
              <div className="col-span-12 sm:col-span-5 min-w-0">
                <TacticalSelect
                  compact
                  searchable
                  dirty={rowDirty}
                  ariaLabel={`Modifier ${idx + 1} variable`}
                  value={mod.varKey}
                  onValueChange={(val) => handleRowVarChange(idx, val)}
                  options={rowOptions}
                />
              </div>

              {/* Operation + Value */}
              {isBool ? (
                <div className="col-span-9 sm:col-span-5 flex items-center gap-1.5">
                  <span className="font-mono text-[10px] font-bold uppercase text-[var(--spa-text-muted)] shrink-0">
                    [SET]
                  </span>
                  <TacticalSegmentedControl
                    value={mod.boolValue ? 'true' : 'false'}
                    onValueChange={(v) =>
                      updateRow(idx, { varKey: mod.varKey, op: 'bool', boolValue: v === 'true' })
                    }
                    options={BOOL_SEGMENT_OPTIONS}
                    accent={mod.boolValue ? 'emerald' : 'danger'}
                    size="sm"
                    fullWidth
                    ariaLabel={`Modifier ${idx + 1} boolean value`}
                  />
                </div>
              ) : isEnum ? (
                <div className="col-span-9 sm:col-span-5 flex items-center gap-1.5">
                  <span className="font-mono text-[10px] font-bold uppercase text-[var(--spa-text-muted)] shrink-0">
                    [SET]
                  </span>
                  <div className="flex-1 min-w-0">
                    <TacticalSelect
                      compact
                      ariaLabel={`Modifier ${idx + 1} option`}
                      value={mod.stringValue ?? meta?.enumOptions?.[0] ?? ''}
                      onValueChange={(val) =>
                        updateRow(idx, {
                          varKey: mod.varKey,
                          op: 'enum',
                          stringValue: val,
                        })
                      }
                      options={(meta?.enumOptions ?? []).map((opt) => ({
                        value: opt,
                        label: formatEnumOptionLabel(opt),
                      }))}
                    />
                  </div>
                </div>
              ) : (
                <>
                  <div className="col-span-5 sm:col-span-2">
                    {mod.varKey.startsWith('special.') ? (
                      <TacticalSelect
                        compact
                        ariaLabel={`Modifier ${idx + 1} operation`}
                        value={meta?.defaultOp || mod.op}
                        onValueChange={() => {}}
                        disabled
                        options={[
                          (meta?.defaultOp || mod.op) === 'percent'
                            ? { value: 'percent', label: '% Pct' }
                            : { value: 'flat', label: '+/- Flat' },
                        ]}
                      />
                    ) : (
                      <TacticalSelect
                        compact
                        ariaLabel={`Modifier ${idx + 1} operation`}
                        value={mod.op}
                        onValueChange={(val) => {
                          const nextOp = val as UnitStatModifierOp;
                          updateRow(idx, {
                            varKey: mod.varKey,
                            op: nextOp,
                            value: mod.value ?? 0,
                          });
                        }}
                        options={[
                          { value: 'percent', label: '% Pct' },
                          { value: 'flat', label: '+/- Flat' },
                          { value: 'set', label: '= Set' },
                        ]}
                      />
                    )}
                  </div>
                  <div className="col-span-4 sm:col-span-3">
                    <TacticalNumberInput
                      value={displayNum}
                      allowNegative
                      unit={fullUnit}
                      size="sm"
                      dirty={rowDirty}
                      ariaLabel={`${meta?.label || mod.varKey} value`}
                      onCommit={(num) => {
                        const stored = isPct ? Math.round(num * 100) / 10000 : num;
                        updateRow(idx, { varKey: mod.varKey, op: mod.op, value: stored });
                      }}
                    />
                  </div>
                </>
              )}

              {/* Row Undo & Tier 1 Inline Confirm Delete */}
              <div className="col-span-3 sm:col-span-2 flex items-center justify-end gap-1">
                {baseRow && rowDirty && (
                  <button
                    type="button"
                    aria-label={`Revert ${meta?.label || mod.varKey}`}
                    title="Revert modifier to baseline"
                    onClick={() => updateRow(idx, { ...baseRow })}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-none border-2 border-[var(--spa-amber)]/60 bg-[var(--spa-bg-deck)] text-[var(--spa-amber)] hover:bg-[var(--spa-amber)] hover:text-[#06070a] spa-snap cursor-pointer shrink-0"
                  >
                    <RotateCcw className="size-3" />
                  </button>
                )}
                <InlineConfirmArm
                  onConfirm={() => removeRow(idx)}
                  ariaLabel={`Remove modifier ${meta?.label || mod.varKey}`}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
