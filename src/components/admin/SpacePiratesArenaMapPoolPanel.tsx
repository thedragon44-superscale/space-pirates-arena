// src/components/admin/SpacePiratesArenaMapPoolPanel.tsx
// Sharp per-map floating celestial spawn pool editor for Space Pirate's Arena.
// Powered by Base UI primitives + lucide-react + universal `?` Config Help & Search Highlights.
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import {
  ENV_OBJECT_TYPE_META,
  EnvBlueprint,
  MapEnvSpawnPoolEntry,
  deleteMapEnvSpawnPoolEntry,
  fetchEnvBlueprints,
  fetchMapEnvSpawnPool,
  saveMapEnvSpawnPoolEntry,
  updateMapFloatingSettings,
} from '../../services/envService';
import { MapDefinition, fetchMaps } from '../../services/mapService';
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

export interface SpacePiratesArenaMapPoolPanelProps {
  onChanged?: () => void;
}

interface PoolSelectOpt {
  value: string;
  label: string;
  dotColor?: string;
  badge?: string;
}

const PER_ENTRY_POOL_FIELDS = new Set([
  'pool.spawnWeight',
  'pool.maxConcurrent',
  'pool.scaleOverride',
  'pool.speedMin',
  'pool.speedMax',
  'pool.wraps',
  'pool.isEnabled',
]);

interface SharpPoolSelectProps {
  value: string;
  options: readonly PoolSelectOpt[];
  onValueChange: (val: string) => void;
  ariaLabel: string;
  placeholder?: string;
  triggerClassName?: string;
}

const SharpPoolSelect: React.FC<SharpPoolSelectProps> = ({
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
          'h-7 w-full rounded-none px-2 text-[11px] font-mono bg-[var(--spa-bg-well)] border-[var(--spa-border-subtle)] text-[var(--spa-text-primary)] hover:border-[var(--spa-cyan)]/60 transition-colors duration-75 ease-linear',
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
            <span className="px-1 bg-[var(--spa-bg-surface)] border border-[var(--spa-border-subtle)] text-[9px] text-[var(--spa-text-secondary)] shrink-0">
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
              <span className="ml-auto pl-2 px-1 bg-[var(--spa-bg-well)] border border-[var(--spa-border-subtle)] text-[9px] text-[var(--spa-text-secondary)] shrink-0">
                {opt.badge}
              </span>
            )}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

interface PoolFieldBoxProps {
  fieldId: string;
  label: string;
  labelClassName?: string;
  className?: string;
  children: React.ReactNode;
}

const PoolFieldBox: React.FC<PoolFieldBoxProps> = ({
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

interface PoolInlineCellProps {
  fieldId: string;
  isFirstRow: boolean;
  label: string;
  title: string;
  children: React.ReactNode;
}

const PoolInlineCell: React.FC<PoolInlineCellProps> = ({
  fieldId,
  isFirstRow,
  label,
  title,
  children,
}) => {
  const { highlightClass } = useConfigFieldHighlight(isFirstRow ? fieldId : '__inactive__');
  return (
    <div
      data-config-field={isFirstRow ? fieldId : undefined}
      title={title}
      className={cn(
        'inline-flex items-center gap-1 p-0.5 transition-all',
        isFirstRow && highlightClass
      )}
    >
      <span className="inline-flex items-center gap-0.5 text-slate-400">
        <span>{label}</span>
        {isFirstRow && <ConfigHelpTrigger fieldKey={fieldId} />}
      </span>
      {children}
    </div>
  );
};

interface PoolSwitchCellProps {
  isFirstRow: boolean;
  checked: boolean;
  disabled: boolean;
  entryName: string;
  onCheckedChange: (checked: boolean) => void;
}

const PoolSwitchCell: React.FC<PoolSwitchCellProps> = ({
  isFirstRow,
  checked,
  disabled,
  entryName,
  onCheckedChange,
}) => {
  const id = useId();
  const { highlightClass } = useConfigFieldHighlight(isFirstRow ? 'pool.isEnabled' : '__inactive__');
  return (
    <div
      data-config-field={isFirstRow ? 'pool.isEnabled' : undefined}
      className={cn(
        'inline-flex items-center gap-1.5 h-7 px-2 bg-[var(--spa-bg-well)] border border-[var(--spa-border-subtle)] transition-all',
        isFirstRow && highlightClass
      )}
    >
      <Switch
        id={id}
        size="sm"
        checked={checked}
        disabled={disabled}
        aria-label={`Toggle ${entryName} in spawn pool`}
        onCheckedChange={onCheckedChange}
      />
      <Label
        htmlFor={id}
        className={cn(
          'font-mono text-[10px] uppercase cursor-pointer',
          checked ? 'text-[var(--spa-cyan)]' : 'text-[var(--spa-text-muted)]'
        )}
      >
        {checked ? 'On' : 'Off'}
      </Label>
      {isFirstRow && <ConfigHelpTrigger fieldKey="pool.isEnabled" />}
    </div>
  );
};

export const SpacePiratesArenaMapPoolPanel: React.FC<SpacePiratesArenaMapPoolPanelProps> = ({
  onChanged,
}) => {
  const [maps, setMaps] = useState<MapDefinition[]>([]);
  const [blueprints, setBlueprints] = useState<EnvBlueprint[]>([]);
  const [selectedMapId, setSelectedMapId] = useState<number>(0);
  const [poolEntries, setPoolEntries] = useState<MapEnvSpawnPoolEntry[]>([]);
  const [selectedBpId, setSelectedBpId] = useState<number>(0);

  const [maxFloat, setMaxFloat] = useState<number>(4);
  const [spawnIntervalSec, setSpawnIntervalSec] = useState<number>(18);
  const [busy, setBusy] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const highlightedFieldId = useVariableInfoStore((s) => s.highlightedFieldId);

  const mapsRef = useRef<MapDefinition[]>(maps);
  mapsRef.current = maps;

  const loadBase = useCallback(async () => {
    try {
      const [arenaMaps, bps] = await Promise.all([fetchMaps('arena'), fetchEnvBlueprints()]);
      const enabledBps = bps.filter((b) => b.isEnabled);
      mapsRef.current = arenaMaps;
      setMaps(arenaMaps);
      setBlueprints(enabledBps);
      if (arenaMaps.length > 0) {
        setSelectedMapId((prev) =>
          prev > 0 && arenaMaps.some((m) => m.id === prev) ? prev : arenaMaps[0].id
        );
      }
      if (enabledBps.length > 0) {
        setSelectedBpId((prev) =>
          prev > 0 && enabledBps.some((b) => b.blueprintId === prev)
            ? prev
            : enabledBps[0].blueprintId
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load Arena maps');
    }
  }, []);

  useEffect(() => {
    void loadBase();
  }, [loadBase]);

  const loadPool = useCallback(async (mapId: number) => {
    if (mapId <= 0) {
      setPoolEntries([]);
      return;
    }
    try {
      const list = await fetchMapEnvSpawnPool(mapId);
      setPoolEntries(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load map floating pool');
    }
  }, []);

  useEffect(() => {
    if (selectedMapId <= 0) return;
    const m = mapsRef.current.find((item) => item.id === selectedMapId);
    if (m) {
      setMaxFloat(m.maxFloatingObjects ?? 4);
      setSpawnIntervalSec(m.floatSpawnIntervalSec ?? 18);
    }
    void loadPool(selectedMapId);
  }, [selectedMapId, loadPool]);

  const mapOptions = useMemo<PoolSelectOpt[]>(
    () =>
      maps.map((m) => ({
        value: String(m.id),
        label: `${m.name} (${Math.round(m.width)}×${Math.round(m.height)})`,
        dotColor: '#38bdf8',
      })),
    [maps]
  );

  const blueprintOptions = useMemo<PoolSelectOpt[]>(
    () =>
      blueprints.map((bp) => ({
        value: String(bp.blueprintId),
        label: bp.name,
        badge: ENV_OBJECT_TYPE_META[bp.objectType]?.short || bp.objectType,
        dotColor: ENV_OBJECT_TYPE_META[bp.objectType]?.color || '#94a3b8',
      })),
    [blueprints]
  );

  const bpById = useMemo(() => {
    const map = new Map<number, EnvBlueprint>();
    for (const bp of blueprints) map.set(bp.blueprintId, bp);
    return map;
  }, [blueprints]);

  const totalEnabledWeight = useMemo(() => {
    return poolEntries.reduce(
      (sum, entry) => sum + (entry.isEnabled ? Math.max(0, entry.spawnWeight) : 0),
      0
    );
  }, [poolEntries]);

  const handleSaveFloatingSettings = async () => {
    if (selectedMapId <= 0) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await updateMapFloatingSettings(selectedMapId, maxFloat, spawnIntervalSec);
      setMaps((prev) =>
        prev.map((m) =>
          m.id === selectedMapId
            ? { ...m, maxFloatingObjects: maxFloat, floatSpawnIntervalSec: spawnIntervalSec }
            : m
        )
      );
      setStatusMsg('Saved map floating cap & interval.');
      onChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save floating settings');
    } finally {
      setBusy(false);
    }
  };

  const handleAddEntry = async () => {
    if (selectedMapId <= 0 || selectedBpId <= 0) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await saveMapEnvSpawnPoolEntry({
        mapId: selectedMapId,
        blueprintId: selectedBpId,
        spawnWeight: 10,
        maxConcurrent: 2,
        scaleOverride: null,
        speedMin: null,
        speedMax: null,
        minWraps: null,
        maxWraps: null,
        isEnabled: true,
      });
      await loadPool(selectedMapId);
      setStatusMsg('Added blueprint to map floating pool.');
      onChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add pool entry');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateEntry = async (
    entry: MapEnvSpawnPoolEntry,
    patch: Partial<MapEnvSpawnPoolEntry>
  ) => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const next = { ...entry, ...patch };
      await saveMapEnvSpawnPoolEntry({
        poolId: next.poolId,
        mapId: next.mapId,
        blueprintId: next.blueprintId,
        spawnWeight: next.spawnWeight,
        maxConcurrent: next.maxConcurrent,
        scaleOverride: next.scaleOverride,
        speedMin: next.speedMin,
        speedMax: next.speedMax,
        minWraps: next.minWraps,
        maxWraps: next.maxWraps,
        isEnabled: next.isEnabled,
      });
      await loadPool(selectedMapId);
      setStatusMsg('Updated pool entry.');
      onChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update pool entry');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteEntry = async (poolId: number) => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await deleteMapEnvSpawnPoolEntry(poolId);
      await loadPool(selectedMapId);
      setStatusMsg('Removed pool entry.');
      onChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete pool entry');
    } finally {
      setBusy(false);
    }
  };

  const numCls =
    'h-7 rounded-none px-1.5 bg-[var(--spa-bg-well)] border-[var(--spa-border-subtle)] focus-visible:border-[var(--spa-cyan)] text-[var(--spa-text-primary)] font-mono text-[11px] tabular-nums';

  const highlightEmptyPool =
    poolEntries.length === 0 &&
    Boolean(highlightedFieldId && PER_ENTRY_POOL_FIELDS.has(highlightedFieldId));

  if (maps.length === 0) {
    return (
      <div className="py-8 text-center text-xs font-mono text-[var(--spa-text-secondary)] bg-[var(--spa-bg-well)] border border-[var(--spa-border-subtle)]">
        No Arena maps found. Create an Arena map in the Universal Map Builder first.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {/* 4.1 Map Selector + Floating Cap/Interval */}
      <div className="rounded-none bg-[var(--spa-bg-well)] border border-[var(--spa-border-subtle)] p-3.5 flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1 min-w-[240px] flex-1">
          <Label className="font-mono text-[9px] uppercase tracking-wide text-[var(--spa-cyan)]">
            Arena Map
          </Label>
          <SharpPoolSelect
            value={String(selectedMapId)}
            options={mapOptions}
            onValueChange={(val) => setSelectedMapId(Number(val))}
            ariaLabel="Select Arena Map"
            triggerClassName="border-[var(--spa-cyan)]/40 text-[var(--spa-cyan)]"
          />
        </div>

        <PoolFieldBox
          fieldId="pool.maxFloatingObjects"
          label="Max Floaters"
          labelClassName="text-[var(--spa-amber)]"
        >
          <Input
            type="number"
            min={0}
            max={30}
            value={maxFloat}
            onChange={(e) => setMaxFloat(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
            className={cn(numCls, 'w-22 text-[var(--spa-amber)] font-bold')}
          />
        </PoolFieldBox>

        <PoolFieldBox
          fieldId="pool.floatSpawnIntervalSec"
          label="Spawn Interval (s)"
          labelClassName="text-[var(--spa-text-secondary)]"
        >
          <Input
            type="number"
            min={1}
            max={300}
            value={spawnIntervalSec}
            onChange={(e) =>
              setSpawnIntervalSec(Math.max(1, Math.floor(Number(e.target.value) || 1)))
            }
            className={cn(numCls, 'w-26')}
          />
        </PoolFieldBox>

        <Button
          type="button"
          size="sm"
          disabled={busy}
          onClick={handleSaveFloatingSettings}
          className="h-7 rounded-none px-3.5 bg-[var(--spa-cyan)] hover:bg-[var(--spa-cyan-hi)] text-slate-950 font-display text-[11px] font-bold uppercase tracking-wider transition-colors duration-75 ease-linear cursor-pointer shrink-0"
        >
          <Save className="size-3.5" />
          <span>Save Cap</span>
        </Button>
      </div>

      {/* Add Blueprint to Map Pool */}
      <div className="flex flex-wrap items-end gap-2.5 pb-2 border-b border-[var(--spa-border-subtle)]">
        <PoolFieldBox
          fieldId="pool.blueprintId"
          label="Celestial Blueprint"
          labelClassName="text-[var(--spa-cyan)]"
          className="w-64"
        >
          <SharpPoolSelect
            value={String(selectedBpId)}
            options={blueprintOptions}
            onValueChange={(val) => setSelectedBpId(Number(val))}
            ariaLabel="Select Celestial Blueprint"
            placeholder="Select blueprint..."
            triggerClassName="border-[var(--spa-cyan)]/40 text-[var(--spa-cyan)]"
          />
        </PoolFieldBox>

        <Button
          type="button"
          size="sm"
          disabled={busy || selectedBpId <= 0}
          onClick={handleAddEntry}
          className="h-7 rounded-none px-3 bg-[var(--spa-cyan)] hover:bg-[var(--spa-cyan-hi)] text-slate-950 font-display text-[11px] font-bold uppercase tracking-wider transition-colors duration-75 ease-linear cursor-pointer shrink-0"
        >
          <Plus className="size-3.5" />
          <span>Add to Map Pool</span>
        </Button>

        <div className="ml-auto flex items-center gap-2 text-[11px] font-mono">
          {errorMsg && <span className="text-[var(--spa-crimson)]">{errorMsg}</span>}
          {!errorMsg && statusMsg && <span className="text-[var(--spa-emerald)]">{statusMsg}</span>}
          <Badge
            variant="outline"
            className="h-5 rounded-none px-2 text-[9px] bg-[var(--spa-bg-well)] border-[var(--spa-border-subtle)] text-[var(--spa-text-secondary)]"
          >
            {poolEntries.length} Pool Entr{poolEntries.length === 1 ? 'y' : 'ies'}
          </Badge>
        </div>
      </div>

      {/* 4.2 Strict Per-Map Pool Table */}
      <div className="flex flex-col gap-1.5">
        {poolEntries.length === 0 ? (
          <div
            data-config-field={highlightEmptyPool ? highlightedFieldId ?? undefined : undefined}
            className={cn(
              'py-7 px-4 text-center rounded-none border border-dashed border-[var(--spa-border-subtle)] bg-[var(--spa-bg-well)] text-xs font-mono text-[var(--spa-text-secondary)] transition-all',
              highlightEmptyPool &&
                'ring-2 ring-[var(--spa-cyan)] bg-[var(--spa-cyan)]/12 border-[var(--spa-cyan)]/60 shadow-[0_0_20px_rgba(34,211,238,0.28)] text-[var(--spa-cyan)]'
            )}
          >
            <div>
              No floating objects configured for this map. Only permanent landmarks will appear.
            </div>
            {highlightEmptyPool && (
              <div className="mt-1.5 text-[10px] text-[var(--spa-cyan)]">
                Per-blueprint pool tuning controls appear here once a blueprint is added above.
              </div>
            )}
          </div>
        ) : (
          poolEntries.map((entry, rowIdx) => {
            const isFirstRow = rowIdx === 0;
            const bp = entry.blueprint || bpById.get(entry.blueprintId);
            const meta = bp ? ENV_OBJECT_TYPE_META[bp.objectType] : null;
            const entryName = bp?.name || `Blueprint #${entry.blueprintId}`;
            const sharePct =
              entry.isEnabled && totalEnabledWeight > 0
                ? Math.round((entry.spawnWeight / totalEnabledWeight) * 100)
                : 0;

            return (
              <div
                key={entry.poolId}
                className={cn(
                  'px-3 py-2 rounded-none border flex flex-wrap items-center justify-between gap-2 text-xs transition-colors duration-75 ease-linear',
                  entry.isEnabled
                    ? 'bg-[var(--spa-bg-well)] border-[var(--spa-border-subtle)] hover:border-[var(--spa-border-strong)]'
                    : 'bg-[var(--spa-bg-void)]/60 border-[var(--spa-border-subtle)] opacity-70'
                )}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="size-2.5 rounded-none shrink-0"
                    style={{ backgroundColor: meta?.color || '#94a3b8' }}
                  />
                  <span className="font-semibold text-[var(--spa-text-primary)] truncate">{entryName}</span>
                  <Badge
                    variant="outline"
                    className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono bg-[var(--spa-bg-surface)] border-[var(--spa-border-subtle)] text-[var(--spa-text-secondary)] shrink-0"
                  >
                    {meta?.short || 'Object'}
                  </Badge>
                  {entry.isEnabled ? (
                    <Badge
                      variant="outline"
                      className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono bg-[var(--spa-cyan)]/15 border-[var(--spa-cyan)]/40 text-[var(--spa-cyan)] tabular-nums shrink-0"
                    >
                      {sharePct}%
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono bg-[var(--spa-bg-surface)] border-[var(--spa-border-subtle)] text-[var(--spa-text-muted)] shrink-0"
                    >
                      OFF
                    </Badge>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                  <PoolInlineCell
                    fieldId="pool.spawnWeight"
                    isFirstRow={isFirstRow}
                    label="Wt"
                    title="Weighted spawn chance"
                  >
                    <Input
                      key={`${entry.poolId}-wt-${entry.spawnWeight}`}
                      type="number"
                      min={1}
                      max={500}
                      defaultValue={entry.spawnWeight}
                      onBlur={(e) => {
                        const val = Math.max(1, Math.floor(Number(e.target.value) || 1));
                        if (val !== entry.spawnWeight) {
                          handleUpdateEntry(entry, { spawnWeight: val });
                        }
                      }}
                      className={cn(numCls, 'w-14')}
                    />
                  </PoolInlineCell>

                  <PoolInlineCell
                    fieldId="pool.maxConcurrent"
                    isFirstRow={isFirstRow}
                    label="Max"
                    title="Max concurrent instances"
                  >
                    <Input
                      key={`${entry.poolId}-max-${entry.maxConcurrent}`}
                      type="number"
                      min={1}
                      max={20}
                      defaultValue={entry.maxConcurrent}
                      onBlur={(e) => {
                        const val = Math.max(1, Math.floor(Number(e.target.value) || 1));
                        if (val !== entry.maxConcurrent) {
                          handleUpdateEntry(entry, { maxConcurrent: val });
                        }
                      }}
                      className={cn(numCls, 'w-14')}
                    />
                  </PoolInlineCell>

                  <PoolInlineCell
                    fieldId="pool.scaleOverride"
                    isFirstRow={isFirstRow}
                    label="Scale"
                    title="Scale override (blank = blueprint default)"
                  >
                    <Input
                      key={`${entry.poolId}-sc-${entry.scaleOverride ?? 'auto'}`}
                      type="number"
                      min={0.2}
                      max={3}
                      step={0.05}
                      placeholder="auto"
                      defaultValue={entry.scaleOverride ?? ''}
                      onBlur={(e) => {
                        const raw = e.target.value.trim();
                        const val = raw === '' ? null : Math.max(0.2, Number(raw) || 1);
                        if (val !== entry.scaleOverride) {
                          handleUpdateEntry(entry, { scaleOverride: val });
                        }
                      }}
                      className={cn(numCls, 'w-16')}
                    />
                  </PoolInlineCell>

                  <PoolInlineCell
                    fieldId="pool.speedMin"
                    isFirstRow={isFirstRow}
                    label="SpdMin"
                    title="Min drift speed override"
                  >
                    <Input
                      key={`${entry.poolId}-smin-${entry.speedMin ?? 'auto'}`}
                      type="number"
                      min={0}
                      max={20}
                      step={0.1}
                      placeholder="auto"
                      defaultValue={entry.speedMin ?? ''}
                      onBlur={(e) => {
                        const raw = e.target.value.trim();
                        const val = raw === '' ? null : Math.max(0, Number(raw) || 0);
                        if (val !== entry.speedMin) {
                          handleUpdateEntry(entry, { speedMin: val });
                        }
                      }}
                      className={cn(numCls, 'w-16')}
                    />
                  </PoolInlineCell>

                  <PoolInlineCell
                    fieldId="pool.speedMax"
                    isFirstRow={isFirstRow}
                    label="SpdMax"
                    title="Max drift speed override"
                  >
                    <Input
                      key={`${entry.poolId}-smax-${entry.speedMax ?? 'auto'}`}
                      type="number"
                      min={0}
                      max={20}
                      step={0.1}
                      placeholder="auto"
                      defaultValue={entry.speedMax ?? ''}
                      onBlur={(e) => {
                        const raw = e.target.value.trim();
                        const val = raw === '' ? null : Math.max(0, Number(raw) || 0);
                        if (val !== entry.speedMax) {
                          handleUpdateEntry(entry, { speedMax: val });
                        }
                      }}
                      className={cn(numCls, 'w-16')}
                    />
                  </PoolInlineCell>

                  <PoolInlineCell
                    fieldId="pool.wraps"
                    isFirstRow={isFirstRow}
                    label="Wraps"
                    title="Min–max screen wraps before despawn"
                  >
                    <Input
                      key={`${entry.poolId}-wmin-${entry.minWraps ?? 'auto'}`}
                      type="number"
                      min={0}
                      max={20}
                      placeholder="min"
                      defaultValue={entry.minWraps ?? ''}
                      onBlur={(e) => {
                        const raw = e.target.value.trim();
                        const val = raw === '' ? null : Math.max(0, Math.floor(Number(raw) || 0));
                        if (val !== entry.minWraps) {
                          handleUpdateEntry(entry, { minWraps: val });
                        }
                      }}
                      className={cn(numCls, 'w-12')}
                    />
                    <span className="text-slate-600">–</span>
                    <Input
                      key={`${entry.poolId}-wmax-${entry.maxWraps ?? 'auto'}`}
                      type="number"
                      min={0}
                      max={20}
                      placeholder="max"
                      defaultValue={entry.maxWraps ?? ''}
                      onBlur={(e) => {
                        const raw = e.target.value.trim();
                        const val = raw === '' ? null : Math.max(0, Math.floor(Number(raw) || 0));
                        if (val !== entry.maxWraps) {
                          handleUpdateEntry(entry, { maxWraps: val });
                        }
                      }}
                      className={cn(numCls, 'w-12')}
                    />
                  </PoolInlineCell>

                  <PoolSwitchCell
                    isFirstRow={isFirstRow}
                    checked={entry.isEnabled}
                    disabled={busy}
                    entryName={entryName}
                    onCheckedChange={(checked) =>
                      handleUpdateEntry(entry, { isEnabled: checked })
                    }
                  />

                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-xs"
                          disabled={busy}
                          onClick={() => handleDeleteEntry(entry.poolId)}
                          aria-label={`Remove ${entryName} from map pool`}
                          className="h-7 w-7 rounded-none bg-[var(--spa-crimson)]/12 hover:bg-[var(--spa-crimson)]/26 border-[var(--spa-crimson)]/35 text-[var(--spa-crimson)] transition-colors duration-75 ease-linear cursor-pointer"
                        />
                      }
                    >
                      <Trash2 className="size-3" />
                    </TooltipTrigger>
                    <TooltipContent side="top" className="font-mono text-[10px]">
                      Remove from map pool
                    </TooltipContent>
                  </Tooltip>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
