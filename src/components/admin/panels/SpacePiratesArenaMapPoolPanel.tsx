// src/components/admin/panels/SpacePiratesArenaMapPoolPanel.tsx
// Broadcast Deck per-map floating celestial spawn pool editor.
// Eliminates silent onBlur auto-save: unifies Map Cap + Pool Rows under WorkbenchCommitBar (Ctrl+S),
// aligned sticky-header CSS Grid, live sharePct% bars, DB-default placeholders, InlineConfirmArm & nav guard.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import {
  ENV_OBJECT_TYPE_META,
  EnvBlueprint,
  MapEnvSpawnPoolEntry,
  deleteMapEnvSpawnPoolEntry,
  fetchEnvBlueprints,
  fetchMapEnvSpawnPool,
  saveMapEnvSpawnPoolEntry,
  updateMapFloatingSettings,
} from '../../../services/envService';
import { MapDefinition, fetchMaps } from '../../../services/mapService';
import { useNavigationGuard, useWorkspaceDirty } from '../../../config/shellStore';
import { cn } from '@/lib/utils';
import {
  ConfigHelpTrigger,
  useConfigFieldHighlight,
  useVariableInfoStore,
} from '../../common/VariableInfoModal';
import {
  DeckButton,
  InlineConfirmArm,
  TacticalField,
  TacticalNumberInput,
  TacticalSelect,
  TacticalSwitch,
  UnsavedChangesGuardDialog,
  WorkbenchCommitBar,
  useUndoStack,
} from '@/components/admin/ui';

export interface SpacePiratesArenaMapPoolPanelProps {
  onChanged?: () => void;
}

interface PoolSelectOpt {
  value: string;
  label: string;
  dotColor?: string;
  badge?: string;
}

interface PoolDraftState {
  maxFloat: number;
  spawnIntervalSec: number;
  entries: MapEnvSpawnPoolEntry[];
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

function entriesEqual(a: MapEnvSpawnPoolEntry, b: MapEnvSpawnPoolEntry): boolean {
  return (
    a.spawnWeight === b.spawnWeight &&
    a.maxConcurrent === b.maxConcurrent &&
    a.scaleOverride === b.scaleOverride &&
    a.speedMin === b.speedMin &&
    a.speedMax === b.speedMax &&
    a.minWraps === b.minWraps &&
    a.maxWraps === b.maxWraps &&
    a.isEnabled === b.isEnabled
  );
}

interface NullableNumberCellProps {
  value: number | null;
  placeholder: string;
  min?: number;
  max?: number;
  integer?: boolean;
  dirty?: boolean;
  ariaLabel: string;
  onCommit: (next: number | null) => void;
}

const NullableNumberCell: React.FC<NullableNumberCellProps> = ({
  value,
  placeholder,
  min,
  max,
  integer = false,
  dirty = false,
  ariaLabel,
  onCommit,
}) => {
  const [text, setText] = useState<string>(value === null ? '' : String(value));
  const [focused, setFocused] = useState<boolean>(false);
  const editedRef = useRef<boolean>(false);

  useEffect(() => {
    if (!focused) {
      setText(value === null ? '' : String(value));
      editedRef.current = false;
    }
  }, [value, focused]);

  const pattern = integer ? /^\d*$/ : /^\d*\.?\d*$/;

  return (
    <input
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={focused ? text : value === null ? '' : String(value)}
      onFocus={(e) => {
        setFocused(true);
        setText(value === null ? '' : String(value));
        editedRef.current = false;
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const nextText = e.target.value;
        if (!pattern.test(nextText)) return;
        editedRef.current = true;
        setText(nextText);
      }}
      onBlur={() => {
        setFocused(false);
        if (!editedRef.current) return;
        editedRef.current = false;
        const trimmed = text.trim();
        if (trimmed === '' || trimmed === '.') {
          if (value !== null) onCommit(null);
          setText('');
          return;
        }
        const parsed = Number(trimmed);
        if (!Number.isFinite(parsed)) {
          setText(value === null ? '' : String(value));
          return;
        }
        let next = integer ? Math.round(parsed) : parsed;
        if (min !== undefined) next = Math.max(min, next);
        if (max !== undefined) next = Math.min(max, next);
        setText(String(next));
        if (next !== value) onCommit(next);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        else if (e.key === 'Escape') {
          e.stopPropagation();
          editedRef.current = false;
          setText(value === null ? '' : String(value));
          e.currentTarget.blur();
        }
      }}
      className={cn(
        'spa-input-deck h-7 w-full px-1.5 text-right font-mono text-[11px] font-semibold spa-tabular placeholder:text-[var(--spa-text-muted)] placeholder:text-[9px]',
        dirty && 'border-l-4 border-l-[var(--spa-amber)] bg-[rgba(255,176,0,0.07)]'
      )}
    />
  );
};

interface HeaderColProps {
  fieldId?: string;
  label: string;
  align?: 'left' | 'right' | 'center';
}

const GridHeaderCell: React.FC<HeaderColProps> = ({ fieldId, label, align = 'left' }) => {
  const { highlightClass } = useConfigFieldHighlight(fieldId ?? '__none__');
  return (
    <div
      data-config-field={fieldId}
      className={cn(
        'flex items-end gap-1 font-mono text-[9px] font-bold uppercase tracking-[0.06em] text-[var(--spa-text-secondary)] px-1 py-1',
        align === 'right' && 'justify-end text-right',
        align === 'center' && 'justify-center text-center',
        highlightClass
      )}
    >
      <span className="whitespace-normal leading-tight">{label}</span>
      {fieldId && (
        <span className="shrink-0">
          <ConfigHelpTrigger fieldKey={fieldId} />
        </span>
      )}
    </div>
  );
};

export const SpacePiratesArenaMapPoolPanel: React.FC<SpacePiratesArenaMapPoolPanelProps> = ({
  onChanged,
}) => {
  const [maps, setMaps] = useState<MapDefinition[]>([]);
  const [blueprints, setBlueprints] = useState<EnvBlueprint[]>([]);
  const [selectedMapId, setSelectedMapId] = useState<number>(0);
  const [selectedBpId, setSelectedBpId] = useState<number>(0);

  const [baseline, setBaseline] = useState<PoolDraftState>({
    maxFloat: 4,
    spawnIntervalSec: 18,
    entries: [],
  });
  const history = useUndoStack<PoolDraftState>(
    { maxFloat: 4, spawnIntervalSec: 18, entries: [] },
    50
  );
  const draft = history.state;

  const [pendingMapSwitch, setPendingMapSwitch] = useState<number | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const highlightedFieldId = useVariableInfoStore((s) => s.highlightedFieldId);
  const mapsRef = useRef<MapDefinition[]>(maps);
  mapsRef.current = maps;

  const loadBase = useCallback(async () => {
    try {
      const [arenaMaps, bps] = await Promise.all([
        fetchMaps('arena', false, false, true, true),
        fetchEnvBlueprints(),
      ]);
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

  const loadPool = useCallback(
    async (mapId: number) => {
      if (mapId <= 0) {
        const empty: PoolDraftState = { maxFloat: 4, spawnIntervalSec: 18, entries: [] };
        setBaseline(empty);
        history.reset(empty);
        return;
      }
      try {
        const list = await fetchMapEnvSpawnPool(mapId);
        const m = mapsRef.current.find((item) => item.id === mapId);
        const loaded: PoolDraftState = {
          maxFloat: m?.maxFloatingObjects ?? 4,
          spawnIntervalSec: m?.floatSpawnIntervalSec ?? 18,
          entries: list.map((e) => ({ ...e })),
        };
        setBaseline(loaded);
        history.reset(loaded);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load map floating pool');
      }
    },
    [history.reset]
  );

  useEffect(() => {
    if (selectedMapId <= 0) return;
    void loadPool(selectedMapId);
  }, [selectedMapId, loadPool]);

  const baselineById = useMemo(() => {
    const map = new Map<number, MapEnvSpawnPoolEntry>();
    for (const e of baseline.entries) map.set(e.poolId, e);
    return map;
  }, [baseline.entries]);

  const capDirty =
    draft.maxFloat !== baseline.maxFloat ||
    draft.spawnIntervalSec !== baseline.spawnIntervalSec;

  const dirtyEntryIds = useMemo(() => {
    const ids = new Set<number>();
    for (const e of draft.entries) {
      const base = baselineById.get(e.poolId);
      if (!base || !entriesEqual(e, base)) ids.add(e.poolId);
    }
    return ids;
  }, [draft.entries, baselineById]);

  const dirtyCount =
    (draft.maxFloat !== baseline.maxFloat ? 1 : 0) +
    (draft.spawnIntervalSec !== baseline.spawnIntervalSec ? 1 : 0) +
    dirtyEntryIds.size;

  useWorkspaceDirty('spawn-pools', dirtyCount);
  useNavigationGuard('spawn-pools', () =>
    dirtyCount > 0
      ? `You have ${dirtyCount} unsaved Map Spawn Pool change${dirtyCount === 1 ? '' : 's'}.`
      : null
  );

  const mapOptions = useMemo<PoolSelectOpt[]>(
    () =>
      maps.map((m) => ({
        value: String(m.id),
        label: `${m.name} (${Math.round(m.width)}×${Math.round(m.height)})`,
        dotColor: '#00e5ff',
      })),
    [maps]
  );

  const blueprintOptions = useMemo<PoolSelectOpt[]>(
    () =>
      blueprints.map((bp) => ({
        value: String(bp.blueprintId),
        label: bp.name,
        badge: ENV_OBJECT_TYPE_META[bp.objectType]?.short || bp.objectType,
        dotColor: ENV_OBJECT_TYPE_META[bp.objectType]?.color || '#9aa3b5',
      })),
    [blueprints]
  );

  const bpById = useMemo(() => {
    const map = new Map<number, EnvBlueprint>();
    for (const bp of blueprints) map.set(bp.blueprintId, bp);
    return map;
  }, [blueprints]);

  const totalEnabledWeight = useMemo(() => {
    return draft.entries.reduce(
      (sum, entry) => sum + (entry.isEnabled ? Math.max(0, entry.spawnWeight) : 0),
      0
    );
  }, [draft.entries]);

  const patchEntryLocal = (poolId: number, patch: Partial<MapEnvSpawnPoolEntry>) => {
    history.push((prev) => ({
      ...prev,
      entries: prev.entries.map((e) => (e.poolId === poolId ? { ...e, ...patch } : e)),
    }));
    setStatusMsg(null);
    setErrorMsg(null);
  };

  const handleCommitAll = async (): Promise<boolean> => {
    if (selectedMapId <= 0 || dirtyCount === 0) return true;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const promises: Promise<unknown>[] = [];
      if (capDirty) {
        promises.push(
          updateMapFloatingSettings(selectedMapId, draft.maxFloat, draft.spawnIntervalSec)
        );
      }
      for (const entry of draft.entries) {
        if (!dirtyEntryIds.has(entry.poolId)) continue;
        promises.push(
          saveMapEnvSpawnPoolEntry({
            poolId: entry.poolId,
            mapId: entry.mapId,
            blueprintId: entry.blueprintId,
            spawnWeight: entry.spawnWeight,
            maxConcurrent: entry.maxConcurrent,
            scaleOverride: entry.scaleOverride,
            speedMin: entry.speedMin,
            speedMax: entry.speedMax,
            minWraps: entry.minWraps,
            maxWraps: entry.maxWraps,
            isEnabled: entry.isEnabled,
          })
        );
      }
      await Promise.all(promises);
      setMaps((prev) =>
        prev.map((m) =>
          m.id === selectedMapId
            ? {
                ...m,
                maxFloatingObjects: draft.maxFloat,
                floatSpawnIntervalSec: draft.spawnIntervalSec,
              }
            : m
        )
      );
      await loadPool(selectedMapId);
      setStatusMsg(`Committed ${dirtyCount} Map Spawn Pool change${dirtyCount === 1 ? '' : 's'}.`);
      onChanged?.();
      return true;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to commit pool changes');
      return false;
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

  const requestMapSwitch = (nextMapId: number) => {
    if (nextMapId === selectedMapId) return;
    if (dirtyCount > 0) {
      setPendingMapSwitch(nextMapId);
      return;
    }
    setSelectedMapId(nextMapId);
  };

  const highlightEmptyPool =
    draft.entries.length === 0 &&
    Boolean(highlightedFieldId && PER_ENTRY_POOL_FIELDS.has(highlightedFieldId));

  if (maps.length === 0) {
    return (
      <div className="py-8 text-center text-xs font-mono text-[var(--spa-text-secondary)] bg-[var(--spa-surface-well)] border-2 border-[var(--spa-border-dim)]">
        No Arena maps found. Create an Arena map in the Universal Map Builder first.
      </div>
    );
  }

  return (
    <div className="flex flex-col flex-1 min-h-0 gap-3">
      {/* Main Scrollable Pool Workspace */}
      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3 pr-0.5">
        {/* Top Deck: Arena Selector + Floating Cap/Interval */}
        <div className="rounded-none bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] p-3 grid grid-cols-1 md:grid-cols-12 gap-3 items-stretch">
          <div className="md:col-span-5">
            <TacticalField label="Arena Map">
              <TacticalSelect
                compact
                searchable
                accent="cyan"
                value={String(selectedMapId)}
                options={mapOptions}
                onValueChange={(val) => requestMapSwitch(Number(val))}
                ariaLabel="Select Arena Map"
              />
            </TacticalField>
          </div>

          <div className="md:col-span-3">
            <TacticalField
              label="Max Floating Objects"
              fieldId="pool.maxFloatingObjects"
              helpKey="pool.maxFloatingObjects"
              dirty={draft.maxFloat !== baseline.maxFloat}
              delta={draft.maxFloat - baseline.maxFloat}
              baselineLabel={String(baseline.maxFloat)}
              onUndo={() =>
                history.push((prev) => ({ ...prev, maxFloat: baseline.maxFloat }))
              }
            >
              <TacticalNumberInput
                value={draft.maxFloat}
                min={0}
                max={30}
                integer
                unit="OBJ"
                size="sm"
                onCommit={(maxFloat) =>
                  history.push((prev) => ({ ...prev, maxFloat }))
                }
                ariaLabel="Max Floating Objects"
              />
            </TacticalField>
          </div>

          <div className="md:col-span-4">
            <TacticalField
              label="Spawn Interval"
              fieldId="pool.floatSpawnIntervalSec"
              helpKey="pool.floatSpawnIntervalSec"
              dirty={draft.spawnIntervalSec !== baseline.spawnIntervalSec}
              delta={draft.spawnIntervalSec - baseline.spawnIntervalSec}
              baselineLabel={`${baseline.spawnIntervalSec}s`}
              onUndo={() =>
                history.push((prev) => ({
                  ...prev,
                  spawnIntervalSec: baseline.spawnIntervalSec,
                }))
              }
            >
              <TacticalNumberInput
                value={draft.spawnIntervalSec}
                min={1}
                max={300}
                integer
                unit="SEC"
                size="sm"
                onCommit={(spawnIntervalSec) =>
                  history.push((prev) => ({ ...prev, spawnIntervalSec }))
                }
                ariaLabel="Spawn Interval Seconds"
              />
            </TacticalField>
          </div>
        </div>

        {/* Add Blueprint Bar */}
        <div className="rounded-none bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] p-3 flex flex-wrap items-end gap-3">
          <div className="w-72 max-w-full">
            <TacticalField
              label="Celestial Blueprint"
              fieldId="pool.blueprintId"
              helpKey="pool.blueprintId"
            >
              <TacticalSelect
                compact
                searchable
                accent="cyan"
                value={String(selectedBpId)}
                options={blueprintOptions}
                onValueChange={(val) => setSelectedBpId(Number(val))}
                ariaLabel="Select Celestial Blueprint"
                placeholder="Select blueprint..."
              />
            </TacticalField>
          </div>

          <DeckButton
            size="md"
            variant="cyan"
            disabled={busy || selectedBpId <= 0}
            onClick={() => void handleAddEntry()}
          >
            <Plus className="size-3.5" />
            <span>Add to Map Pool</span>
          </DeckButton>

          <div className="ml-auto flex items-center gap-2 font-mono text-[10px]">
            <span className="px-2 py-1 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] text-[var(--spa-text-secondary)] spa-tabular font-bold uppercase">
              [POOL ENTRIES: {draft.entries.length}]
            </span>
            <span className="px-2 py-1 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] text-[var(--spa-cyan)] spa-tabular font-bold uppercase">
              [ACTIVE WEIGHT: {totalEnabledWeight}]
            </span>
          </div>
        </div>

        {/* Aligned Sticky-Header CSS Grid Pool Table */}
        <div className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] overflow-x-auto">
          {draft.entries.length === 0 ? (
            <div
              data-config-field={highlightEmptyPool ? highlightedFieldId ?? undefined : undefined}
              className={cn(
                'py-8 px-4 text-center font-mono text-xs text-[var(--spa-text-secondary)]',
                highlightEmptyPool && 'spa-field-highlight text-[var(--spa-cyan)]'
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
            <div className="min-w-[960px]">
              {/* Sticky Column Headers */}
              <div className="sticky top-0 z-10 grid grid-cols-[minmax(200px,1.5fr)_74px_76px_82px_88px_88px_124px_82px_56px] gap-2 items-end px-3 py-1.5 bg-[var(--spa-bg-deck)] border-b-2 border-[var(--spa-border-dim)]">
                <GridHeaderCell label="Blueprint / Share" />
                <GridHeaderCell fieldId="pool.spawnWeight" label="Weight" align="right" />
                <GridHeaderCell fieldId="pool.maxConcurrent" label="Max Copies" align="right" />
                <GridHeaderCell fieldId="pool.scaleOverride" label="Scale" align="right" />
                <GridHeaderCell fieldId="pool.speedMin" label="Min Speed" align="right" />
                <GridHeaderCell fieldId="pool.speedMax" label="Max Speed" align="right" />
                <GridHeaderCell fieldId="pool.wraps" label="Wraps (Min–Max)" align="center" />
                <GridHeaderCell fieldId="pool.isEnabled" label="Active" align="center" />
                <GridHeaderCell label="Remove" align="right" />
              </div>

              {/* Pool Rows */}
              <div className="divide-y-2 divide-[var(--spa-border-dim)]">
                {draft.entries.map((entry) => {
                  const bp = entry.blueprint || bpById.get(entry.blueprintId);
                  const meta = bp ? ENV_OBJECT_TYPE_META[bp.objectType] : null;
                  const entryName = bp?.name || `Blueprint #${entry.blueprintId}`;
                  const sharePct =
                    entry.isEnabled && totalEnabledWeight > 0
                      ? Math.round((entry.spawnWeight / totalEnabledWeight) * 100)
                      : 0;
                  const rowDirty = dirtyEntryIds.has(entry.poolId);
                  const baseEntry = baselineById.get(entry.poolId);

                  // Strictly DB-derived motionProfile defaults for placeholders
                  const mot = bp?.motionProfile;
                  const scalePh = mot ? `def:${mot.scale_min}` : 'def';
                  const spdMinPh = mot ? `def:${mot.speed_min}` : 'def';
                  const spdMaxPh = mot ? `def:${mot.speed_max}` : 'def';
                  const minWrapPh = mot ? `${mot.min_wraps}` : 'min';
                  const maxWrapPh = mot ? `${mot.max_wraps}` : 'max';

                  return (
                    <div
                      key={entry.poolId}
                      className={cn(
                        'grid grid-cols-[minmax(200px,1.5fr)_74px_76px_82px_88px_88px_124px_82px_56px] gap-2 items-center px-3 py-2 spa-snap',
                        entry.isEnabled
                          ? 'bg-[var(--spa-surface-well)] hover:bg-[var(--spa-bg-deck)]/70'
                          : 'bg-[var(--spa-bg-obsidian)] opacity-65',
                        rowDirty && 'spa-field-dirty'
                      )}
                    >
                      {/* Blueprint Identity + Live Share Bar */}
                      <div className="flex flex-col gap-1 min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="size-2.5 rounded-none shrink-0"
                            style={{ backgroundColor: meta?.color || '#9aa3b5' }}
                          />
                          <span className="font-mono text-xs font-bold text-[var(--spa-text-primary)] truncate">
                            {entryName}
                          </span>
                          <span className="px-1 py-0.5 rounded-none bg-[var(--spa-bg-deck)] border border-[var(--spa-border-dim)] font-mono text-[8px] font-bold uppercase text-[var(--spa-text-secondary)] shrink-0">
                            {meta?.short || 'OBJ'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 bg-[var(--spa-bg-obsidian)] border border-[var(--spa-border-dim)] overflow-hidden">
                            <div
                              className="h-full"
                              style={{
                                width: `${sharePct}%`,
                                backgroundColor: entry.isEnabled
                                  ? meta?.color || 'var(--spa-cyan)'
                                  : 'var(--spa-border-dim)',
                              }}
                            />
                          </div>
                          <span className="font-mono text-[10px] font-bold text-[var(--spa-cyan)] spa-tabular w-9 text-right shrink-0">
                            {entry.isEnabled ? `${sharePct}%` : 'OFF'}
                          </span>
                        </div>
                      </div>

                      {/* Weight */}
                      <TacticalNumberInput
                        value={entry.spawnWeight}
                        min={1}
                        max={500}
                        integer
                        size="sm"
                        dirty={baseEntry !== undefined && entry.spawnWeight !== baseEntry.spawnWeight}
                        ariaLabel={`${entryName} spawn weight`}
                        onCommit={(spawnWeight) =>
                          patchEntryLocal(entry.poolId, { spawnWeight })
                        }
                      />

                      {/* Max Concurrent */}
                      <TacticalNumberInput
                        value={entry.maxConcurrent}
                        min={1}
                        max={20}
                        integer
                        size="sm"
                        dirty={
                          baseEntry !== undefined && entry.maxConcurrent !== baseEntry.maxConcurrent
                        }
                        ariaLabel={`${entryName} max concurrent`}
                        onCommit={(maxConcurrent) =>
                          patchEntryLocal(entry.poolId, { maxConcurrent })
                        }
                      />

                      {/* Scale Override */}
                      <NullableNumberCell
                        value={entry.scaleOverride}
                        placeholder={scalePh}
                        min={0.2}
                        max={3}
                        dirty={
                          baseEntry !== undefined && entry.scaleOverride !== baseEntry.scaleOverride
                        }
                        ariaLabel={`${entryName} scale override`}
                        onCommit={(scaleOverride) =>
                          patchEntryLocal(entry.poolId, { scaleOverride })
                        }
                      />

                      {/* Speed Min */}
                      <NullableNumberCell
                        value={entry.speedMin}
                        placeholder={spdMinPh}
                        min={0}
                        max={20}
                        dirty={baseEntry !== undefined && entry.speedMin !== baseEntry.speedMin}
                        ariaLabel={`${entryName} min drift speed`}
                        onCommit={(speedMin) => patchEntryLocal(entry.poolId, { speedMin })}
                      />

                      {/* Speed Max */}
                      <NullableNumberCell
                        value={entry.speedMax}
                        placeholder={spdMaxPh}
                        min={0}
                        max={20}
                        dirty={baseEntry !== undefined && entry.speedMax !== baseEntry.speedMax}
                        ariaLabel={`${entryName} max drift speed`}
                        onCommit={(speedMax) => patchEntryLocal(entry.poolId, { speedMax })}
                      />

                      {/* Wraps Min–Max */}
                      <div className="flex items-center gap-1">
                        <NullableNumberCell
                          value={entry.minWraps}
                          placeholder={minWrapPh}
                          min={0}
                          max={20}
                          integer
                          dirty={baseEntry !== undefined && entry.minWraps !== baseEntry.minWraps}
                          ariaLabel={`${entryName} min wraps`}
                          onCommit={(minWraps) => patchEntryLocal(entry.poolId, { minWraps })}
                        />
                        <span className="font-mono text-[10px] text-[var(--spa-text-muted)]">–</span>
                        <NullableNumberCell
                          value={entry.maxWraps}
                          placeholder={maxWrapPh}
                          min={0}
                          max={20}
                          integer
                          dirty={baseEntry !== undefined && entry.maxWraps !== baseEntry.maxWraps}
                          ariaLabel={`${entryName} max wraps`}
                          onCommit={(maxWraps) => patchEntryLocal(entry.poolId, { maxWraps })}
                        />
                      </div>

                      {/* Enabled Rocker */}
                      <div className="flex justify-center">
                        <TacticalSwitch
                          checked={entry.isEnabled}
                          size="sm"
                          accent="cyan"
                          disabled={busy}
                          ariaLabel={`Toggle ${entryName} in spawn pool`}
                          onCheckedChange={(isEnabled) =>
                            patchEntryLocal(entry.poolId, { isEnabled })
                          }
                        />
                      </div>

                      {/* Tier 1 Inline Confirm Remove */}
                      <div className="flex justify-end">
                        <InlineConfirmArm
                          disabled={busy}
                          onConfirm={() => void handleDeleteEntry(entry.poolId)}
                          ariaLabel={`Remove ${entryName} from map pool`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Unified Bottom Chyron Commit Bar */}
      <WorkbenchCommitBar
        dirtyCount={dirtyCount}
        saving={busy}
        statusMessage={statusMsg}
        errorMessage={errorMsg}
        onDismissToast={() => {
          setStatusMsg(null);
          setErrorMsg(null);
        }}
        canUndo={history.canUndo}
        onUndo={history.undo}
        onDiscard={() => history.reset(baseline)}
        onCommit={() => void handleCommitAll()}
        hotkeysDisabled={pendingMapSwitch !== null}
      />

      {/* Map Switch Dirty Guard */}
      <UnsavedChangesGuardDialog
        open={pendingMapSwitch !== null}
        title="Unsaved Map Spawn Pool Changes"
        description={`You have ${dirtyCount} unsaved change${dirtyCount === 1 ? '' : 's'} on the current Arena map. Save before switching maps?`}
        saving={busy}
        onCancel={() => setPendingMapSwitch(null)}
        onDiscardAndContinue={() => {
          const target = pendingMapSwitch;
          setPendingMapSwitch(null);
          if (target !== null) setSelectedMapId(target);
        }}
        onSaveAndContinue={async () => {
          const target = pendingMapSwitch;
          const ok = await handleCommitAll();
          if (ok && target !== null) {
            setPendingMapSwitch(null);
            setSelectedMapId(target);
          }
        }}
      />
    </div>
  );
};
