// src/components/admin/UnitStatModifiersEditor.tsx
// Composable multi-variable Unit Config modifier builder for Pilot Skills & Perks.
import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Plus, Search, Sliders, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type {
  UnitStatModifier,
  UnitStatModifierOp,
  UnitStatVarMeta,
} from '../../services/pilotAdminService';
import {
  buildUnitModifierRegistryMap,
  classifyUnitStatModifierTone,
  formatEnumOptionLabel,
  formatUnitStatModifier,
} from '../../utils/unitStatModifiers';

const MAX_MODIFIERS = 16;

const CATEGORY_ORDER: readonly { id: string; label: string; short: string }[] = [
  { id: 'all', label: 'All Variables', short: 'All' },
  { id: 'vitals', label: 'Vitals & Armor', short: 'Vitals' },
  { id: 'weapons', label: 'Weapons & Thermal', short: 'Weapons' },
  { id: 'flight', label: 'Flight & Handling', short: 'Flight' },
  { id: 'sensors', label: 'Sensors & Stealth', short: 'Sensors' },
  { id: 'logistics', label: 'Logistics & Bays', short: 'Logistics' },
  { id: 'special', label: 'Special / Admiral', short: 'Special' },
];

const INSTANT_SKILL_KEYS = new Set([
  'special.deployAuxiliary',
  'special.shieldBurstPct',
  'special.hullRepairPct',
]);

interface ModifierNumberInputProps {
  value: number;
  isPct: boolean;
  onCommitStored: (storedVal: number) => void;
  className?: string;
}

const ModifierNumberInput: React.FC<ModifierNumberInputProps> = ({
  value,
  isPct,
  onCommitStored,
  className,
}) => {
  const [text, setText] = useState<string>(String(value));
  const [focused, setFocused] = useState<boolean>(false);

  useEffect(() => {
    if (!focused) {
      setText(String(value));
    }
  }, [value, focused]);

  const toStored = (num: number) => (isPct ? Math.round(num * 100) / 10000 : num);

  return (
    <Input
      type="text"
      inputMode="decimal"
      value={focused ? text : String(value)}
      onFocus={() => {
        setFocused(true);
        setText(String(value));
      }}
      onChange={(e) => {
        const nextText = e.target.value;
        // Allow optional leading minus, digits, and single decimal point while typing
        if (!/^-?\d*\.?\d*$/.test(nextText)) return;
        setText(nextText);
        if (
          nextText === '' ||
          nextText === '-' ||
          nextText === '.' ||
          nextText === '-.' ||
          nextText.endsWith('.')
        ) {
          return;
        }
        const parsed = Number(nextText);
        if (Number.isFinite(parsed)) {
          onCommitStored(toStored(parsed));
        }
      }}
      onBlur={() => {
        setFocused(false);
        const trimmed = text.trim();
        if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.') {
          setText(String(value));
          return;
        }
        const parsed = Number(trimmed);
        if (Number.isFinite(parsed)) {
          onCommitStored(toStored(parsed));
          setText(String(parsed));
        } else {
          setText(String(value));
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        }
      }}
      className={className}
    />
  );
};

export interface UnitStatModifiersEditorProps {
  context: 'skill' | 'perk';
  modifiers: UnitStatModifier[];
  registry: UnitStatVarMeta[];
  usingFallbackRegistry?: boolean;
  onChange: (next: UnitStatModifier[]) => void;
  durationSec?: number;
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
  const defaultVal = op === 'percent' ? (meta.lowerIsBetter ? -0.15 : 0.15) : meta.unit === 'ratio' ? 0.15 : 1;
  return { varKey: meta.varKey, op, value: defaultVal };
}

export const UnitStatModifiersEditor: React.FC<UnitStatModifiersEditorProps> = ({
  context,
  modifiers,
  registry,
  usingFallbackRegistry = false,
  onChange,
  durationSec,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [search, setSearch] = useState<string>('');
  const [pickerVarKey, setPickerVarKey] = useState<string>('');

  const eligibleRegistry = useMemo(
    () =>
      registry.filter((m) =>
        context === 'skill' ? !m.perkOnly : !m.skillOnly
      ),
    [registry, context]
  );

  const registryMap = useMemo(
    () => buildUnitModifierRegistryMap(eligibleRegistry),
    [eligibleRegistry]
  );

  const filteredRegistry = useMemo(() => {
    const q = search.trim().toLowerCase();
    return eligibleRegistry.filter((m) => {
      if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        m.label.toLowerCase().includes(q) ||
        m.shortLabel.toLowerCase().includes(q) ||
        m.varKey.toLowerCase().includes(q) ||
        m.categoryLabel.toLowerCase().includes(q)
      );
    });
  }, [eligibleRegistry, categoryFilter, search]);

  const groupedAll = useMemo(() => {
    const groups = new Map<string, { label: string; items: UnitStatVarMeta[] }>();
    for (const item of eligibleRegistry) {
      let g = groups.get(item.category);
      if (!g) {
        g = { label: item.categoryLabel, items: [] };
        groups.set(item.category, g);
      }
      g.items.push(item);
    }
    return Array.from(groups.values());
  }, [eligibleRegistry]);

  const groupedFiltered = useMemo(() => {
    const groups = new Map<string, { label: string; items: UnitStatVarMeta[] }>();
    for (const item of filteredRegistry) {
      let g = groups.get(item.category);
      if (!g) {
        g = { label: item.categoryLabel, items: [] };
        groups.set(item.category, g);
      }
      g.items.push(item);
    }
    return Array.from(groups.values());
  }, [filteredRegistry]);

  const effectivePickerKey = useMemo(() => {
    if (pickerVarKey && filteredRegistry.some((m) => m.varKey === pickerVarKey)) {
      return pickerVarKey;
    }
    return filteredRegistry[0]?.varKey ?? eligibleRegistry[0]?.varKey ?? '';
  }, [pickerVarKey, filteredRegistry, eligibleRegistry]);

  const addVariable = (varKey: string) => {
    if (modifiers.length >= MAX_MODIFIERS) return;
    const meta = registryMap.get(varKey) ?? eligibleRegistry[0];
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
    // Numeric variable: reset to nextMeta's default op/value when switching from bool/enum,
    // crossing special.* boundaries, or changing between mismatched default ops.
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

  const selectCls =
    'h-8 w-full rounded-md bg-slate-950/95 border border-slate-700/90 px-2 text-xs text-slate-100 focus:outline-none focus:border-amber-400 cursor-pointer';

  return (
    <div className="sm:col-span-2 rounded-lg border border-slate-800 bg-slate-900/55 p-3.5 flex flex-col gap-3">
      {/* Header + Count */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sliders className="size-3.5 text-amber-400" />
          <Label className="text-xs font-semibold uppercase tracking-wide text-amber-300 m-0">
            Unit Tuning Variable Modifiers
          </Label>
          <Badge variant="outline" className="text-[10px] font-mono border-slate-700 text-slate-300">
            {modifiers.length}/{MAX_MODIFIERS}
          </Badge>
        </div>
        <span className="text-[11px] text-slate-400">
          Mix &amp; match any unit config variables ({eligibleRegistry.length} available)
        </span>
      </div>

      {/* Live Preview Chips */}
      {modifiers.length > 0 && (
        <div className="flex flex-wrap gap-1.5 rounded-md border border-slate-800/90 bg-slate-950/75 px-2.5 py-2">
          {modifiers.map((m, idx) => {
            const tone = classifyUnitStatModifierTone(m, registryMap);
            const cls =
              tone === 'buff'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                : tone === 'debuff'
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                  : 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200';
            return (
              <Badge key={`${m.varKey}-${idx}`} variant="outline" className={`text-[11px] font-mono ${cls}`}>
                {formatUnitStatModifier(m, registryMap)}
              </Badge>
            );
          })}
        </div>
      )}

      {/* Backend binary staleness notice */}
      {usingFallbackRegistry && (
        <div className="flex items-center gap-2 rounded-md border border-amber-500/45 bg-amber-950/40 px-2.5 py-1.5 text-[11px] text-amber-200">
          <AlertTriangle className="size-3.5 shrink-0 text-amber-400" />
          Using client variable catalog fallback — rebuild &amp; restart the Go backend binary on the target server so saved variable modifiers persist and simulate.
        </div>
      )}

      {/* Duration hint for skills with unit stat modifiers */}
      {needsDurationWarning && (
        <div className="flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-950/35 px-2.5 py-1.5 text-[11px] text-amber-200">
          <AlertTriangle className="size-3.5 shrink-0 text-amber-400" />
          Unit stat buffs/debuffs require Duration &gt; 0 sec to stay active when triggered.
        </div>
      )}

      {/* Active Modifier Rows */}
      <div className="flex flex-col gap-2">
        {modifiers.length === 0 && (
          <div className="rounded-md border border-dashed border-slate-700/80 bg-slate-950/40 px-3 py-4 text-center text-xs text-slate-400">
            No unit variable modifiers yet. Pick a variable below and click <strong className="text-slate-200">Add Variable</strong>.
          </div>
        )}

        {modifiers.map((mod, idx) => {
          const meta = registryMap.get(mod.varKey);
          const isBool = meta?.valueType === 'boolean' || mod.op === 'bool';
          const isEnum = meta?.valueType === 'enum' || mod.op === 'enum';
          const isPct = !isBool && !isEnum && mod.op === 'percent';
          const displayNum = isPct
            ? Math.round((mod.value ?? 0) * 10000) / 100
            : mod.value ?? 0;

          return (
            <div
              key={`${idx}-${mod.varKey}`}
              className="grid grid-cols-12 gap-2 items-center rounded-md border border-slate-800 bg-slate-950/80 p-2"
            >
              {/* Variable selector */}
              <div className="col-span-12 sm:col-span-5">
                <select
                  aria-label={`Modifier ${idx + 1} variable`}
                  className={selectCls}
                  value={mod.varKey}
                  onChange={(e) => handleRowVarChange(idx, e.target.value)}
                >
                  {!meta && (
                    <option value={mod.varKey}>{mod.varKey} (custom)</option>
                  )}
                  {groupedAll.map((grp) => (
                    <optgroup key={grp.label} label={grp.label}>
                      {grp.items.map((item) => (
                        <option key={item.varKey} value={item.varKey}>
                          {item.label}
                          {item.unit ? ` (${item.unit})` : ''}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>

              {/* Operation + Value */}
              {isBool ? (
                <div className="col-span-10 sm:col-span-6 flex items-center gap-1.5">
                  <span className="text-[11px] font-mono text-slate-400 px-1.5">SET</span>
                  <button
                    type="button"
                    onClick={() => updateRow(idx, { varKey: mod.varKey, op: 'bool', boolValue: true })}
                    className={`flex-1 h-8 rounded-md border text-xs font-mono font-semibold cursor-pointer transition ${
                      mod.boolValue
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                        : 'border-slate-700 bg-slate-900/70 text-slate-400 hover:border-slate-500'
                    }`}
                  >
                    TRUE (ON)
                  </button>
                  <button
                    type="button"
                    onClick={() => updateRow(idx, { varKey: mod.varKey, op: 'bool', boolValue: false })}
                    className={`flex-1 h-8 rounded-md border text-xs font-mono font-semibold cursor-pointer transition ${
                      !mod.boolValue
                        ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                        : 'border-slate-700 bg-slate-900/70 text-slate-400 hover:border-slate-500'
                    }`}
                  >
                    FALSE (OFF)
                  </button>
                </div>
              ) : isEnum ? (
                <div className="col-span-10 sm:col-span-6 flex items-center gap-1.5">
                  <span className="text-[11px] font-mono text-slate-400 px-1.5 shrink-0">SET</span>
                  <select
                    aria-label={`Modifier ${idx + 1} option`}
                    className={selectCls}
                    value={mod.stringValue ?? meta?.enumOptions?.[0] ?? ''}
                    onChange={(e) =>
                      updateRow(idx, {
                        varKey: mod.varKey,
                        op: 'enum',
                        stringValue: e.target.value,
                      })
                    }
                  >
                    {(meta?.enumOptions ?? []).map((opt) => (
                      <option key={opt} value={opt}>
                        {formatEnumOptionLabel(opt)}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <>
                  <div className="col-span-5 sm:col-span-3">
                    {mod.varKey.startsWith('special.') ? (
                      <select
                        aria-label={`Modifier ${idx + 1} operation`}
                        className={selectCls}
                        value={meta?.defaultOp || mod.op}
                        disabled
                      >
                        {(meta?.defaultOp || mod.op) === 'percent' ? (
                          <option value="percent">% Percent</option>
                        ) : (
                          <option value="flat">+/- Flat</option>
                        )}
                      </select>
                    ) : (
                      <select
                        aria-label={`Modifier ${idx + 1} operation`}
                        className={selectCls}
                        value={mod.op}
                        onChange={(e) => {
                          const nextOp = e.target.value as UnitStatModifierOp;
                          updateRow(idx, { varKey: mod.varKey, op: nextOp, value: mod.value ?? 0 });
                        }}
                      >
                        <option value="percent">% Percent</option>
                        <option value="flat">+/- Flat</option>
                        <option value="set">= Override</option>
                      </select>
                    )}
                  </div>
                  <div className="col-span-5 sm:col-span-3 relative">
                    <ModifierNumberInput
                      value={displayNum}
                      isPct={isPct}
                      onCommitStored={(stored) =>
                        updateRow(idx, { varKey: mod.varKey, op: mod.op, value: stored })
                      }
                      className="h-8 bg-slate-950 border-slate-700/90 font-mono text-xs pr-9 text-slate-100"
                    />
                    <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-mono text-slate-400">
                      {isPct ? '%' : meta?.unit && meta.unit.length <= 5 ? meta.unit : ''}
                    </span>
                  </div>
                </>
              )}

              {/* Remove row */}
              <div className="col-span-2 sm:col-span-1 flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => removeRow(idx)}
                  aria-label={`Remove modifier ${idx + 1}`}
                  className="h-8 w-8 p-0 text-slate-400 hover:text-rose-300 hover:bg-rose-950/40 cursor-pointer"
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add Variable Bar with Subsystem Filter & Search */}
      <div className="rounded-md border border-slate-800/90 bg-slate-950/60 p-2.5 flex flex-col gap-2">
        <div className="flex flex-wrap gap-1">
          {CATEGORY_ORDER.map((cat) => {
            const active = categoryFilter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`px-2 py-0.5 rounded text-[11px] font-medium transition cursor-pointer border ${
                  active
                    ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
                    : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200 hover:border-slate-600'
                }`}
              >
                {cat.short}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
          <div className="sm:col-span-4 relative">
            <Search className="size-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search variable..."
              className="h-8 pl-8 bg-slate-950 border-slate-700/90 text-xs text-slate-100 placeholder:text-slate-500"
            />
          </div>
          <div className="sm:col-span-5">
            <select
              aria-label="Variable to add"
              className={selectCls}
              value={effectivePickerKey}
              onChange={(e) => setPickerVarKey(e.target.value)}
              disabled={filteredRegistry.length === 0}
            >
              {filteredRegistry.length === 0 ? (
                <option value="">No matching variables</option>
              ) : (
                groupedFiltered.map((grp) => (
                  <optgroup key={grp.label} label={grp.label}>
                    {grp.items.map((item) => (
                      <option key={item.varKey} value={item.varKey}>
                        {item.label}
                        {item.valueType === 'boolean'
                          ? ' [Bool]'
                          : item.valueType === 'enum'
                            ? ' [Enum]'
                            : item.unit
                              ? ` (${item.unit})`
                              : ''}
                      </option>
                    ))}
                  </optgroup>
                ))
              )}
            </select>
          </div>
          <div className="sm:col-span-3">
            <Button
              type="button"
              size="sm"
              disabled={!effectivePickerKey || modifiers.length >= MAX_MODIFIERS}
              onClick={() => addVariable(effectivePickerKey)}
              className="h-8 w-full text-xs font-semibold bg-amber-500/90 text-slate-950 hover:bg-amber-400 cursor-pointer"
            >
              <Plus className="size-3.5 mr-1" /> Add Variable
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
