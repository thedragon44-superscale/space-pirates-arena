// src/components/admin/panels/SpacePiratesArenaResourcesEditor.tsx
// Toonami Broadcast Deck Resource Catalog Workstation: create, edit, delete PostgreSQL
// spa_resources rows with aligned tabular grids, unified --spa-amber dirty markers,
// TacticalChipMatrix archetypes, TacticalMediaSlot MinIO pipeline, Save All & WorkbenchCommitBar.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, RotateCcw, Save, Trash2, X } from 'lucide-react';
import { useWorkspaceDirty } from '../../../config/shellStore';
import { ENV_OBJECT_TYPE_META, EnvObjectType } from '../../../services/envService';
import {
  SPAResource,
  SPAUnitConfig,
  adminDeleteSPAResource,
  adminUpdateSPAResource,
} from '../../../services/spaService';
import { formatUnitClassName } from '../../../utils/unitFormatting';
import { cn } from '@/lib/utils';
import { ColorSwatchPicker } from '../../common/color/ColorSwatchPicker';
import {
  AdminConfirmDialog,
  DeckButton,
  DeckIconButton,
  TacticalChipMatrix,
  type TacticalChipOption,
  TacticalField,
  TacticalMediaSlot,
  TacticalNumberInput,
  TacticalSegmentedControl,
  TacticalSelect,
  WorkbenchCommitBar,
} from '../ui';

export interface SpacePiratesArenaResourcesEditorProps {
  resources: Record<string, SPAResource>;
  units: Record<string, SPAUnitConfig>;
  onDirtyCountChange?: (count: number) => void;
  onConfigChanged: () => Promise<void>;
}

const RESOURCE_TIER_SEGMENTS: ReadonlyArray<{
  value: SPAResource['tier'];
  label: string;
}> = [
  { value: 'common', label: 'Common' },
  { value: 'mid', label: 'Mid' },
  { value: 'rare', label: 'Rare' },
];

const ALL_ENV_TYPES = (Object.keys(ENV_OBJECT_TYPE_META) as EnvObjectType[]).filter(
  (t) => t !== 'command_base'
);

const ENV_CHIP_OPTIONS: readonly TacticalChipOption[] = ALL_ENV_TYPES.map((objType) => ({
  value: objType,
  label: ENV_OBJECT_TYPE_META[objType].short,
  dotColor: ENV_OBJECT_TYPE_META[objType].color,
}));

const RESOURCE_KEY_RE = /^[a-z0-9][a-z0-9_]{0,31}$/;

function slugifyResourceKey(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
}

function isResourceEqual(a: SPAResource, b: SPAResource): boolean {
  return (
    a.displayName === b.displayName &&
    a.tier === b.tier &&
    (a.tierRank || 1) === (b.tierRank || 1) &&
    a.dollarValuePerUnit === b.dollarValuePerUnit &&
    a.yieldPerSec === b.yieldPerSec &&
    a.maxCargoValue === b.maxCargoValue &&
    a.spawnWeight === b.spawnWeight &&
    a.harvesterUnitClass === b.harvesterUnitClass &&
    (a.colorHex || '#38bdf8').toLowerCase() === (b.colorHex || '#38bdf8').toLowerCase() &&
    (a.imageAssetKey || '') === (b.imageAssetKey || '') &&
    JSON.stringify([...(a.allowedObjectTypes || [])].sort()) ===
      JSON.stringify([...(b.allowedObjectTypes || [])].sort())
  );
}

export const SpacePiratesArenaResourcesEditor: React.FC<SpacePiratesArenaResourcesEditorProps> = ({
  resources,
  units,
  onDirtyCountChange,
  onConfigChanged,
}) => {
  const [resDrafts, setResDrafts] = useState<Record<string, SPAResource>>({});
  const [busyResKey, setBusyResKey] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState<boolean>(false);
  const [deleteTarget, setDeleteTarget] = useState<SPAResource | null>(null);
  const [resMsg, setResMsg] = useState<string | null>(null);
  const [resErr, setResErr] = useState<string | null>(null);

  const harvesterOptions = useMemo(() => {
    const opts = Object.values(units)
      .filter((u) => u.isHarvester)
      .sort((a, b) => a.weightClass - b.weightClass || a.unitClass.localeCompare(b.unitClass))
      .map((u) => ({
        value: u.unitClass,
        label: u.displayName || formatUnitClassName(u.unitClass),
        colorDot: '#00ff88',
      }));
    return opts.length > 0
      ? opts
      : [{ value: 'mining_barge', label: 'Mining Barge', colorDot: '#00ff88' }];
  }, [units]);

  const resourcesSorted = useMemo(
    () =>
      Object.values(resources).sort(
        (a, b) => (a.tierRank || 1) - (b.tierRank || 1) || a.enumCode - b.enumCode
      ),
    [resources]
  );

  const nextDefaultRank = useMemo(() => {
    const maxRank = resourcesSorted.reduce((acc, r) => Math.max(acc, r.tierRank || 1), 0);
    return Math.min(99, maxRank + 1);
  }, [resourcesSorted]);

  const makeBlankResource = (): SPAResource => ({
    resourceKey: '',
    enumCode: 0,
    displayName: '',
    tier: 'mid',
    tierRank: nextDefaultRank,
    dollarValuePerUnit: 50,
    allowedObjectTypes: ['asteroid_cluster'],
    harvesterUnitClass: harvesterOptions[0]?.value || 'mining_barge',
    yieldPerSec: 30,
    maxCargoValue: 250,
    spawnWeight: 15,
    colorHex: '#00e5ff',
    imageAssetKey: '',
  });

  const [createOpen, setCreateOpen] = useState<boolean>(false);
  const [keyManuallyEdited, setKeyManuallyEdited] = useState<boolean>(false);
  const [newDraft, setNewDraft] = useState<SPAResource>(makeBlankResource);
  const [creating, setCreating] = useState<boolean>(false);

  const dirtyResourceKeys = useMemo(
    () =>
      Object.entries(resDrafts)
        .filter(([key, draft]) => {
          const saved = resources[key];
          return saved ? !isResourceEqual(draft, saved) : true;
        })
        .map(([key]) => key),
    [resDrafts, resources]
  );

  const hasUnsavedNewDraft = Boolean(
    createOpen && (newDraft.displayName.trim() || newDraft.resourceKey.trim())
  );

  const totalDirtyCount = dirtyResourceKeys.length + (hasUnsavedNewDraft ? 1 : 0);

  const onDirtyCountChangeRef = useRef(onDirtyCountChange);
  onDirtyCountChangeRef.current = onDirtyCountChange;

  useEffect(() => {
    onDirtyCountChange?.(totalDirtyCount);
  }, [totalDirtyCount, onDirtyCountChange]);

  useEffect(() => {
    return () => {
      onDirtyCountChangeRef.current?.(0);
    };
  }, []);

  useWorkspaceDirty('resources', totalDirtyCount);

  const getResDraft = (r: SPAResource): SPAResource => resDrafts[r.resourceKey] || r;

  const patchResDraft = (r: SPAResource, patch: Partial<SPAResource>) => {
    const cur = getResDraft(r);
    const next = { ...cur, ...patch };
    setResDrafts((prev) => {
      const copy = { ...prev };
      if (isResourceEqual(next, r)) {
        delete copy[r.resourceKey];
      } else {
        copy[r.resourceKey] = next;
      }
      return copy;
    });
    setResMsg(null);
    setResErr(null);
  };

  const revertResDraft = (resourceKey: string) => {
    setResDrafts((prev) => {
      const copy = { ...prev };
      delete copy[resourceKey];
      return copy;
    });
    setResErr(null);
  };

  const openCreator = () => {
    setNewDraft(makeBlankResource());
    setKeyManuallyEdited(false);
    setCreateOpen(true);
    setResErr(null);
    setResMsg(null);
  };

  const handleCreateResource = async () => {
    const displayName = newDraft.displayName.trim();
    const resourceKey = (
      newDraft.resourceKey.trim() || slugifyResourceKey(displayName)
    ).toLowerCase();

    if (!displayName) {
      setResErr('Display Name is required for a new resource.');
      return;
    }
    if (!RESOURCE_KEY_RE.test(resourceKey)) {
      setResErr(
        'Resource Key must be 1–32 lowercase letters, numbers, or underscores (starting with a letter or digit).'
      );
      return;
    }
    if (resources[resourceKey]) {
      setResErr(`A resource with key "${resourceKey}" already exists.`);
      return;
    }
    if (!newDraft.allowedObjectTypes || newDraft.allowedObjectTypes.length === 0) {
      setResErr('Select at least one Allowed Celestial Archetype so this resource can spawn.');
      return;
    }

    setCreating(true);
    setResErr(null);
    setResMsg(null);
    try {
      const res = await adminUpdateSPAResource({
        ...newDraft,
        resourceKey,
        displayName,
      });
      setCreateOpen(false);
      setKeyManuallyEdited(false);
      await onConfigChanged();
      window.dispatchEvent(new CustomEvent('spa:config-updated'));
      setResMsg(
        `Created "${res.resource.displayName}" (${res.resource.resourceKey} · wire #${res.resource.enumCode}).`
      );
    } catch (err) {
      setResErr(err instanceof Error ? err.message : 'Failed to create resource');
    } finally {
      setCreating(false);
    }
  };

  const handleSaveResource = async (r: SPAResource) => {
    const cur = getResDraft(r);
    const trimmedName = cur.displayName.trim();
    if (!trimmedName) {
      setResErr(`${r.resourceKey}: Display Name cannot be empty.`);
      return;
    }
    if (!cur.allowedObjectTypes || cur.allowedObjectTypes.length === 0) {
      setResErr(`${trimmedName}: select at least one Allowed Celestial Archetype.`);
      return;
    }
    setBusyResKey(r.resourceKey);
    setResErr(null);
    setResMsg(null);
    try {
      await adminUpdateSPAResource({ ...cur, displayName: trimmedName });
      setResDrafts((prev) => {
        const copy = { ...prev };
        delete copy[r.resourceKey];
        return copy;
      });
      await onConfigChanged();
      window.dispatchEvent(new CustomEvent('spa:config-updated'));
      setResMsg(`Updated ${trimmedName}.`);
    } catch (err) {
      setResErr(err instanceof Error ? err.message : 'Failed to update resource');
    } finally {
      setBusyResKey(null);
    }
  };

  const handleSaveAll = async () => {
    if (dirtyResourceKeys.length === 0 && !hasUnsavedNewDraft) return;
    for (const key of dirtyResourceKeys) {
      const cur = resDrafts[key];
      if (!cur) continue;
      const trimmedName = cur.displayName.trim();
      if (!trimmedName) {
        setResErr(`${key}: Display Name cannot be empty.`);
        return;
      }
      if (!cur.allowedObjectTypes || cur.allowedObjectTypes.length === 0) {
        setResErr(`${trimmedName}: select at least one Allowed Celestial Archetype.`);
        return;
      }
    }
    let validatedNewDraft: SPAResource | null = null;
    if (hasUnsavedNewDraft) {
      const displayName = newDraft.displayName.trim();
      const resourceKey = (
        newDraft.resourceKey.trim() || slugifyResourceKey(displayName)
      ).toLowerCase();
      if (!displayName) {
        setResErr('Display Name is required for a new resource.');
        return;
      }
      if (!RESOURCE_KEY_RE.test(resourceKey)) {
        setResErr(
          'Resource Key must be 1–32 lowercase letters, numbers, or underscores (starting with a letter or digit).'
        );
        return;
      }
      if (resources[resourceKey]) {
        setResErr(`A resource with key "${resourceKey}" already exists.`);
        return;
      }
      if (!newDraft.allowedObjectTypes || newDraft.allowedObjectTypes.length === 0) {
        setResErr('Select at least one Allowed Celestial Archetype so this resource can spawn.');
        return;
      }
      validatedNewDraft = { ...newDraft, resourceKey, displayName };
    }
    setSavingAll(true);
    setResErr(null);
    setResMsg(null);
    let savedCount = 0;
    const expectedTotal = dirtyResourceKeys.length + (validatedNewDraft ? 1 : 0);
    try {
      for (const key of dirtyResourceKeys) {
        const cur = resDrafts[key];
        if (!cur) continue;
        await adminUpdateSPAResource({ ...cur, displayName: cur.displayName.trim() });
        savedCount++;
        setResDrafts((prev) => {
          const copy = { ...prev };
          delete copy[key];
          return copy;
        });
      }
      if (validatedNewDraft) {
        await adminUpdateSPAResource(validatedNewDraft);
        savedCount++;
        setCreateOpen(false);
        setKeyManuallyEdited(false);
        setNewDraft(makeBlankResource());
      }
      await onConfigChanged();
      window.dispatchEvent(new CustomEvent('spa:config-updated'));
      setResMsg(
        `Committed ${savedCount} resource ${savedCount === 1 ? 'update' : 'updates'}.`
      );
    } catch (err) {
      if (savedCount > 0) {
        await onConfigChanged().catch(() => {});
        window.dispatchEvent(new CustomEvent('spa:config-updated'));
      }
      setResErr(
        err instanceof Error
          ? `${err.message} (${savedCount}/${expectedTotal} saved)`
          : 'Failed to save all resources'
      );
    } finally {
      setSavingAll(false);
    }
  };

  const handleDiscardAll = () => {
    setResDrafts({});
    if (createOpen) {
      setCreateOpen(false);
      setKeyManuallyEdited(false);
      setNewDraft(makeBlankResource());
    }
    setResMsg(null);
    setResErr(null);
  };

  const handleDeleteResource = async () => {
    if (!deleteTarget) return;
    const r = deleteTarget;
    setBusyResKey(r.resourceKey);
    setResErr(null);
    setResMsg(null);
    try {
      await adminDeleteSPAResource(r.resourceKey);
      setDeleteTarget(null);
      setResDrafts((prev) => {
        const copy = { ...prev };
        delete copy[r.resourceKey];
        return copy;
      });
      await onConfigChanged();
      window.dispatchEvent(new CustomEvent('spa:config-updated'));
      setResMsg(`Deleted resource "${r.displayName}" (${r.resourceKey}).`);
    } catch (err) {
      setResErr(err instanceof Error ? err.message : 'Failed to delete resource');
    } finally {
      setBusyResKey(null);
    }
  };

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
      {/* Top Sticky Header Bar */}
      <div className="shrink-0 z-20 min-h-12 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] px-4 py-2 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <h3 className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)]">
            Dollar Resource Catalog ({resourcesSorted.length})
          </h3>
          <span className="px-2 py-0.5 rounded-none border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] font-mono text-[10px] font-bold uppercase text-[var(--spa-text-secondary)] spa-tabular">
            {resourcesSorted.length} / 255 WIRE SLOTS
          </span>
        </div>

        <DeckButton
          type="button"
          variant={createOpen ? 'secondary' : 'emerald'}
          size="md"
          onClick={() => (createOpen ? setCreateOpen(false) : openCreator())}
        >
          {createOpen ? <X className="size-3.5" /> : <Plus className="size-3.5" />}
          <span>{createOpen ? 'Close Creator' : 'Add Resource'}</span>
        </DeckButton>
      </div>

      {/* Scrollable Catalog Deck */}
      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
        <div className="max-w-7xl mx-auto w-full flex flex-col gap-4 pb-2">
          {/* New Resource Creator Panel */}
          {createOpen && (
            <div className="rounded-none border-2 border-[var(--spa-emerald)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
                <div>
                  <h4 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-emerald)]">
                    [NEW RESOURCE // CREATE CATALOG ENTRY]
                  </h4>
                  <p className="text-[10px] font-mono text-[var(--spa-text-secondary)] mt-0.5">
                    Receives the next FlatBuffers wire ID and becomes selectable in Map Builder &amp;
                    Harvesters immediately.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <DeckButton
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={creating}
                    onClick={() => setCreateOpen(false)}
                  >
                    Cancel
                  </DeckButton>
                  <DeckButton
                    type="button"
                    variant="emerald"
                    size="sm"
                    disabled={creating}
                    onClick={() => void handleCreateResource()}
                  >
                    <Plus className="size-3" />
                    <span>{creating ? 'Creating...' : 'Create Resource'}</span>
                  </DeckButton>
                </div>
              </div>

              <div className="flex flex-col lg:flex-row gap-4">
                <div className="flex-1 min-w-0 flex flex-col gap-3">
                  {/* Aligned Tabular Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5">
                    <TacticalField label="Display Name" helpKey="res.displayName" className="col-span-2">
                      <input
                        type="text"
                        maxLength={64}
                        placeholder="e.g. Aether Crystal"
                        value={newDraft.displayName}
                        onChange={(e) => {
                          const nextName = e.target.value;
                          setNewDraft((p) => ({
                            ...p,
                            displayName: nextName,
                            resourceKey: keyManuallyEdited
                              ? p.resourceKey
                              : slugifyResourceKey(nextName),
                          }));
                          setResErr(null);
                        }}
                        className="spa-input-deck h-7 w-full px-2 text-xs font-semibold"
                      />
                    </TacticalField>

                    <TacticalField label="Resource Key" helpKey="res.resourceKey" className="col-span-2">
                      <input
                        type="text"
                        maxLength={32}
                        placeholder="aether_crystal"
                        value={newDraft.resourceKey}
                        onChange={(e) => {
                          setKeyManuallyEdited(true);
                          setNewDraft((p) => ({
                            ...p,
                            resourceKey: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''),
                          }));
                          setResErr(null);
                        }}
                        className="spa-input-deck h-7 w-full px-2 font-mono text-[11px] text-[var(--spa-cyan)]"
                      />
                    </TacticalField>

                    <TacticalField label="Color" helpKey="res.colorHex">
                      <ColorSwatchPicker
                        value={newDraft.colorHex || '#00e5ff'}
                        onChange={(hex) => setNewDraft((p) => ({ ...p, colorHex: hex }))}
                        title="New Resource Color"
                        ariaLabel="New Resource Color"
                        showHexLabel
                        className="h-7 w-full rounded-none border-2"
                      />
                    </TacticalField>

                    <TacticalField label="Tier Rank" helpKey="res.tierRank">
                      <TacticalNumberInput
                        min={1}
                        max={99}
                        step={1}
                        integer
                        unit="#"
                        scrubbable
                        value={newDraft.tierRank}
                        onCommit={(v) => setNewDraft((p) => ({ ...p, tierRank: v }))}
                      />
                    </TacticalField>

                    <TacticalField label="Rarity Tier" helpKey="res.tier" className="col-span-2">
                      <TacticalSegmentedControl
                        value={newDraft.tier}
                        onValueChange={(v) => setNewDraft((p) => ({ ...p, tier: v }))}
                        options={RESOURCE_TIER_SEGMENTS}
                        accent="cyan"
                        size="sm"
                        fullWidth
                        ariaLabel="New Resource Rarity Tier"
                      />
                    </TacticalField>

                    <TacticalField label="Value / Unit" helpKey="res.dollarValuePerUnit">
                      <TacticalNumberInput
                        min={1}
                        step={5}
                        integer
                        unit="$/u"
                        scrubbable
                        value={newDraft.dollarValuePerUnit}
                        onCommit={(v) => setNewDraft((p) => ({ ...p, dollarValuePerUnit: v }))}
                      />
                    </TacticalField>

                    <TacticalField label="Yield Rate" helpKey="res.yieldPerSec">
                      <TacticalNumberInput
                        min={1}
                        step={5}
                        integer
                        unit="/s"
                        scrubbable
                        value={newDraft.yieldPerSec}
                        onCommit={(v) => setNewDraft((p) => ({ ...p, yieldPerSec: v }))}
                      />
                    </TacticalField>

                    <TacticalField label="Max Cargo" helpKey="res.maxCargoValue">
                      <TacticalNumberInput
                        min={10}
                        step={10}
                        integer
                        unit="$"
                        scrubbable
                        value={newDraft.maxCargoValue}
                        onCommit={(v) => setNewDraft((p) => ({ ...p, maxCargoValue: v }))}
                      />
                    </TacticalField>

                    <TacticalField label="Spawn Weight" helpKey="res.spawnWeight">
                      <TacticalNumberInput
                        min={1}
                        max={500}
                        step={1}
                        integer
                        unit="wt"
                        scrubbable
                        value={newDraft.spawnWeight}
                        onCommit={(v) => setNewDraft((p) => ({ ...p, spawnWeight: v }))}
                      />
                    </TacticalField>

                    <TacticalField label="Required Harvester" helpKey="res.harvesterUnitClass" className="col-span-2">
                      <TacticalSelect
                        size="sm"
                        accent="cyan"
                        value={newDraft.harvesterUnitClass}
                        options={harvesterOptions}
                        onValueChange={(val) =>
                          setNewDraft((p) => ({ ...p, harvesterUnitClass: val }))
                        }
                        ariaLabel="New Resource Required Harvester"
                      />
                    </TacticalField>
                  </div>

                  <TacticalField label="Allowed Celestial Archetypes" helpKey="res.allowedObjectTypes">
                    <TacticalChipMatrix
                      label="ALLOWED CELESTIAL ARCHETYPES"
                      options={ENV_CHIP_OPTIONS}
                      selectedValues={newDraft.allowedObjectTypes || []}
                      onChange={(next) => {
                        setNewDraft((p) => ({
                          ...p,
                          allowedObjectTypes: next as EnvObjectType[],
                        }));
                        setResErr(null);
                      }}
                      accent="emerald"
                      columnsClassName="grid-cols-2 sm:grid-cols-3 xl:grid-cols-5"
                    />
                  </TacticalField>
                </div>

                {/* MinIO Image Upload Slot */}
                <div className="w-full lg:w-64 shrink-0 border-t-2 lg:border-t-0 lg:border-l-2 border-[var(--spa-border-dim)] pt-3 lg:pt-0 lg:pl-4">
                  <TacticalField label="Resource Image (MinIO)" helpKey="res.imageAssetKey">
                    <TacticalMediaSlot
                      variant="portrait"
                      category="portrait"
                      label="Resource Image (MinIO)"
                      helperText="Auto WebP + 256px thumb · alpha cutout ready"
                      value={newDraft.imageAssetKey || ''}
                      tags={['resource_icon', newDraft.resourceKey || 'resource']}
                      fit="contain"
                      disabled={creating}
                      pickerTitle="Select or Upload Resource Image"
                      alphaCutout={{ defaultMode: 'solid_key', defaultAspect: 'square_1_1', maxDim: 512 }}
                      onChange={(nextPath) =>
                        setNewDraft((p) => ({ ...p, imageAssetKey: nextPath }))
                      }
                      onError={(msg) => setResErr(msg)}
                    />
                  </TacticalField>
                </div>
              </div>
            </div>
          )}

          {/* Existing Resources List */}
          <div className="flex flex-col gap-3">
            {resourcesSorted.map((r, rowIdx) => {
              const draft = getResDraft(r);
              const isDirty = dirtyResourceKeys.includes(r.resourceKey);
              const isBusy = busyResKey === r.resourceKey || savingAll;
              const archetypesDirty =
                JSON.stringify([...(draft.allowedObjectTypes || [])].sort()) !==
                JSON.stringify([...(r.allowedObjectTypes || [])].sort());
              const colorDirty =
                (draft.colorHex || '#38bdf8').toLowerCase() !==
                (r.colorHex || '#38bdf8').toLowerCase();

              return (
                <div
                  key={r.resourceKey}
                  className={cn(
                    'rounded-none border-2 bg-[var(--spa-surface-bulkhead)] p-3.5 flex flex-col gap-3 spa-snap',
                    isDirty
                      ? 'border-[var(--spa-amber)] border-l-4'
                      : 'border-[var(--spa-border-dim)]'
                  )}
                >
                  {/* Card Identity & Action Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b-2 border-[var(--spa-border-dim)]">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="size-3 shrink-0 border border-white/30"
                        style={{ backgroundColor: draft.colorHex || '#00e5ff' }}
                      />
                      <span className="font-mono text-xs font-bold text-[var(--spa-cyan)]">
                        {r.resourceKey}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-none border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] font-mono text-[9px] font-bold uppercase text-[var(--spa-text-secondary)] spa-tabular">
                        WIRE #{r.enumCode}
                      </span>
                      {isDirty && (
                        <span className="px-1.5 py-0.5 rounded-none bg-[var(--spa-amber)] text-[#06070a] font-mono text-[9px] font-bold uppercase tracking-wider">
                          UNSAVED
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {isDirty && (
                        <DeckButton
                          type="button"
                          variant="amber"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => revertResDraft(r.resourceKey)}
                        >
                          <RotateCcw className="size-3" />
                          <span>Revert</span>
                        </DeckButton>
                      )}

                      <DeckIconButton
                        type="button"
                        variant="danger"
                        size="sm"
                        disabled={isBusy || resourcesSorted.length <= 1}
                        ariaLabel={`Delete ${r.displayName}`}
                        title={
                          resourcesSorted.length <= 1
                            ? 'At least one resource must remain'
                            : `Delete ${r.displayName}`
                        }
                        onClick={() => setDeleteTarget(r)}
                      >
                        <Trash2 className="size-3" />
                      </DeckIconButton>

                      <DeckButton
                        type="button"
                        variant={isDirty ? 'primary' : 'secondary'}
                        size="sm"
                        disabled={isBusy || !isDirty}
                        onClick={() => void handleSaveResource(r)}
                      >
                        <Save className="size-3" />
                        <span>{busyResKey === r.resourceKey ? '...' : isDirty ? 'Save*' : 'Saved'}</span>
                      </DeckButton>
                    </div>
                  </div>

                  {/* Card Body: Aligned Tabular Grid + Archetypes on left, MinIO Slot on right */}
                  <div className="flex flex-col lg:flex-row gap-3.5">
                    <div className="flex-1 min-w-0 flex flex-col gap-3">
                      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5">
                        <TacticalField
                          fieldId={rowIdx === 0 ? 'res.displayName' : undefined}
                          helpKey="res.displayName"
                          label="Display Name"
                          className="col-span-2"
                          dirty={draft.displayName !== r.displayName}
                          delta="MOD"
                          onUndo={() => patchResDraft(r, { displayName: r.displayName })}
                        >
                          <input
                            type="text"
                            maxLength={64}
                            value={draft.displayName}
                            onChange={(e) => patchResDraft(r, { displayName: e.target.value })}
                            className={cn(
                              'spa-input-deck h-7 w-full px-2 text-xs font-semibold',
                              draft.displayName !== r.displayName &&
                                'border-l-4 border-l-[var(--spa-amber)] text-[var(--spa-amber-hot)]'
                            )}
                          />
                        </TacticalField>

                        <TacticalField
                          fieldId={rowIdx === 0 ? 'res.tier' : undefined}
                          helpKey="res.tier"
                          label="Rarity Tier"
                          className="col-span-2"
                          dirty={draft.tier !== r.tier}
                          delta={`${r.tier}→${draft.tier}`}
                          onUndo={() => patchResDraft(r, { tier: r.tier })}
                        >
                          <TacticalSegmentedControl
                            value={draft.tier}
                            onValueChange={(v) => patchResDraft(r, { tier: v })}
                            options={RESOURCE_TIER_SEGMENTS}
                            accent="cyan"
                            size="sm"
                            fullWidth
                            ariaLabel={`${draft.displayName} Rarity Tier`}
                          />
                        </TacticalField>

                        <TacticalField
                          fieldId={rowIdx === 0 ? 'res.colorHex' : undefined}
                          helpKey="res.colorHex"
                          label="Color"
                          dirty={colorDirty}
                          delta={colorDirty ? 'MOD' : undefined}
                          onUndo={
                            colorDirty
                              ? () => patchResDraft(r, { colorHex: r.colorHex || '#38bdf8' })
                              : undefined
                          }
                        >
                          <ColorSwatchPicker
                            value={draft.colorHex || '#38bdf8'}
                            onChange={(hex) => patchResDraft(r, { colorHex: hex })}
                            title={`${draft.displayName} Color`}
                            ariaLabel={`${draft.displayName} Color`}
                            showHexLabel
                            onReset={
                              colorDirty
                                ? () => patchResDraft(r, { colorHex: r.colorHex || '#38bdf8' })
                                : undefined
                            }
                            resetLabel="Revert Saved"
                            className="h-7 w-full rounded-none border-2"
                          />
                        </TacticalField>

                        <TacticalField
                          fieldId={rowIdx === 0 ? 'res.tierRank' : undefined}
                          helpKey="res.tierRank"
                          label="Tier Rank"
                          dirty={(draft.tierRank || 1) !== (r.tierRank || 1)}
                          delta={`${r.tierRank || 1}→${draft.tierRank || 1}`}
                          onUndo={() => patchResDraft(r, { tierRank: r.tierRank || 1 })}
                        >
                          <TacticalNumberInput
                            min={1}
                            max={99}
                            step={1}
                            integer
                            unit="#"
                            scrubbable
                            dirty={(draft.tierRank || 1) !== (r.tierRank || 1)}
                            value={draft.tierRank || 1}
                            onCommit={(v) => patchResDraft(r, { tierRank: v })}
                          />
                        </TacticalField>

                        <TacticalField
                          fieldId={rowIdx === 0 ? 'res.dollarValuePerUnit' : undefined}
                          helpKey="res.dollarValuePerUnit"
                          label="Value / Unit"
                          dirty={draft.dollarValuePerUnit !== r.dollarValuePerUnit}
                          delta={`${r.dollarValuePerUnit}→${draft.dollarValuePerUnit}`}
                          onUndo={() =>
                            patchResDraft(r, { dollarValuePerUnit: r.dollarValuePerUnit })
                          }
                        >
                          <TacticalNumberInput
                            min={1}
                            step={5}
                            integer
                            unit="$/u"
                            scrubbable
                            dirty={draft.dollarValuePerUnit !== r.dollarValuePerUnit}
                            value={draft.dollarValuePerUnit}
                            onCommit={(v) => patchResDraft(r, { dollarValuePerUnit: v })}
                          />
                        </TacticalField>

                        <TacticalField
                          fieldId={rowIdx === 0 ? 'res.yieldPerSec' : undefined}
                          helpKey="res.yieldPerSec"
                          label="Yield Rate"
                          dirty={draft.yieldPerSec !== r.yieldPerSec}
                          delta={`${r.yieldPerSec}→${draft.yieldPerSec}`}
                          onUndo={() => patchResDraft(r, { yieldPerSec: r.yieldPerSec })}
                        >
                          <TacticalNumberInput
                            min={1}
                            step={5}
                            integer
                            unit="/s"
                            scrubbable
                            dirty={draft.yieldPerSec !== r.yieldPerSec}
                            value={draft.yieldPerSec}
                            onCommit={(v) => patchResDraft(r, { yieldPerSec: v })}
                          />
                        </TacticalField>

                        <TacticalField
                          fieldId={rowIdx === 0 ? 'res.maxCargoValue' : undefined}
                          helpKey="res.maxCargoValue"
                          label="Max Cargo"
                          dirty={draft.maxCargoValue !== r.maxCargoValue}
                          delta={`${r.maxCargoValue}→${draft.maxCargoValue}`}
                          onUndo={() => patchResDraft(r, { maxCargoValue: r.maxCargoValue })}
                        >
                          <TacticalNumberInput
                            min={10}
                            step={10}
                            integer
                            unit="$"
                            scrubbable
                            dirty={draft.maxCargoValue !== r.maxCargoValue}
                            value={draft.maxCargoValue}
                            onCommit={(v) => patchResDraft(r, { maxCargoValue: v })}
                          />
                        </TacticalField>

                        <TacticalField
                          fieldId={rowIdx === 0 ? 'res.spawnWeight' : undefined}
                          helpKey="res.spawnWeight"
                          label="Spawn Weight"
                          dirty={draft.spawnWeight !== r.spawnWeight}
                          delta={`${r.spawnWeight}→${draft.spawnWeight}`}
                          onUndo={() => patchResDraft(r, { spawnWeight: r.spawnWeight })}
                        >
                          <TacticalNumberInput
                            min={1}
                            max={500}
                            step={1}
                            integer
                            unit="wt"
                            scrubbable
                            dirty={draft.spawnWeight !== r.spawnWeight}
                            value={draft.spawnWeight}
                            onCommit={(v) => patchResDraft(r, { spawnWeight: v })}
                          />
                        </TacticalField>

                        <TacticalField
                          fieldId={rowIdx === 0 ? 'res.harvesterUnitClass' : undefined}
                          helpKey="res.harvesterUnitClass"
                          label="Required Harvester"
                          className="col-span-2"
                          dirty={draft.harvesterUnitClass !== r.harvesterUnitClass}
                          delta="MOD"
                          onUndo={() =>
                            patchResDraft(r, { harvesterUnitClass: r.harvesterUnitClass })
                          }
                        >
                          <TacticalSelect
                            size="sm"
                            accent="cyan"
                            dirty={draft.harvesterUnitClass !== r.harvesterUnitClass}
                            value={draft.harvesterUnitClass}
                            options={harvesterOptions}
                            onValueChange={(val) =>
                              patchResDraft(r, { harvesterUnitClass: val })
                            }
                            ariaLabel={`${draft.displayName} Required Harvester`}
                          />
                        </TacticalField>
                      </div>

                      <TacticalField
                        fieldId={rowIdx === 0 ? 'res.allowedObjectTypes' : undefined}
                        helpKey="res.allowedObjectTypes"
                        label="Allowed Celestial Archetypes"
                        dirty={archetypesDirty}
                        delta={archetypesDirty ? 'MOD' : undefined}
                        onUndo={
                          archetypesDirty
                            ? () =>
                                patchResDraft(r, {
                                  allowedObjectTypes: [...(r.allowedObjectTypes || [])],
                                })
                            : undefined
                        }
                      >
                        <TacticalChipMatrix
                          label="CELESTIAL ARCHETYPES"
                          options={ENV_CHIP_OPTIONS}
                          selectedValues={draft.allowedObjectTypes || []}
                          onChange={(next) =>
                            patchResDraft(r, {
                              allowedObjectTypes: next as EnvObjectType[],
                            })
                          }
                          accent="emerald"
                          columnsClassName="grid-cols-2 sm:grid-cols-3 xl:grid-cols-5"
                        />
                      </TacticalField>
                    </div>

                    {/* Per-Resource MinIO Image Upload Slot */}
                    <div className="w-full lg:w-60 shrink-0 border-t-2 lg:border-t-0 lg:border-l-2 border-[var(--spa-border-dim)] pt-3 lg:pt-0 lg:pl-3.5">
                      <TacticalField
                        fieldId={rowIdx === 0 ? 'res.imageAssetKey' : undefined}
                        helpKey="res.imageAssetKey"
                        label="Resource Image (MinIO)"
                        dirty={(draft.imageAssetKey || '') !== (r.imageAssetKey || '')}
                        delta="MOD"
                        onUndo={() => patchResDraft(r, { imageAssetKey: r.imageAssetKey || '' })}
                      >
                        <TacticalMediaSlot
                          variant="portrait"
                          category="portrait"
                          label={`${draft.displayName || r.resourceKey} Icon`}
                          value={draft.imageAssetKey || ''}
                          tags={['resource_icon', r.resourceKey]}
                          fit="contain"
                          compact
                          disabled={isBusy}
                          pickerTitle={`Select Resource Image — ${draft.displayName || r.resourceKey}`}
                          alphaCutout={{ defaultMode: 'solid_key', defaultAspect: 'square_1_1', maxDim: 512 }}
                          onChange={(nextPath) => patchResDraft(r, { imageAssetKey: nextPath })}
                          onError={(msg) => setResErr(msg)}
                        />
                      </TacticalField>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Docked Commit Bar with Save All */}
      <WorkbenchCommitBar
        alwaysVisible
        dirtyCount={totalDirtyCount}
        saving={savingAll || creating || busyResKey !== null}
        statusMessage={resMsg}
        errorMessage={resErr}
        onDismissToast={() => {
          setResMsg(null);
          setResErr(null);
        }}
        onDiscard={handleDiscardAll}
        onCommit={() => void handleSaveAll()}
        commitLabel={
          totalDirtyCount > 1
            ? `COMMIT ALL (${totalDirtyCount})`
            : hasUnsavedNewDraft
            ? 'CREATE RESOURCE'
            : 'COMMIT RESOURCE'
        }
        hotkeysDisabled={deleteTarget !== null}
      />

      <AdminConfirmDialog
        open={deleteTarget !== null}
        accent="danger"
        title="Delete Resource Catalog Entry"
        description="Permanently delete this resource from PostgreSQL. Map spawn pools referencing this key will no longer spawn it."
        impactItems={
          deleteTarget
            ? [
                { label: 'Resource Name', value: deleteTarget.displayName, tone: 'danger' },
                { label: 'Resource Key', value: deleteTarget.resourceKey },
                { label: 'FlatBuffers Wire Slot', value: `#${deleteTarget.enumCode}` },
              ]
            : undefined
        }
        confirmLabel="Delete Resource"
        busy={busyResKey !== null}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDeleteResource()}
      />
    </div>
  );
};
