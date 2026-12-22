// src/components/admin/SpacePiratesArenaResourcesEditor.tsx
// Admin Resource Catalog Editor: create, edit, delete PostgreSQL spa_resources rows
// and upload/assign resource icon artwork via the shared MinIO asset pipeline.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, RotateCcw, Save, Trash2, X } from 'lucide-react';
import { ENV_OBJECT_TYPE_META, EnvObjectType } from '../../services/envService';
import {
  SPAResource,
  SPAUnitConfig,
  adminDeleteSPAResource,
  adminUpdateSPAResource,
} from '../../services/spaService';
import { formatUnitClassName } from '../../utils/unitFormatting';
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
import { ColorSwatchPicker } from '../common/color/ColorSwatchPicker';
import {
  ConfigHelpTrigger,
  useConfigFieldHighlight,
} from '../common/VariableInfoModal';
import { MinioAssetUploadSlot } from './MinioAssetUploadSlot';

export interface SpacePiratesArenaResourcesEditorProps {
  resources: Record<string, SPAResource>;
  units: Record<string, SPAUnitConfig>;
  onDirtyCountChange?: (count: number) => void;
  onConfigChanged: () => Promise<void>;
}

interface SelectOpt {
  value: string;
  label: string;
  dotColor?: string;
}

const RESOURCE_TIER_OPTIONS: readonly SelectOpt[] = [
  { value: 'common', label: 'Common', dotColor: '#94a3b8' },
  { value: 'mid', label: 'Mid Tier', dotColor: '#38bdf8' },
  { value: 'rare', label: 'Rare', dotColor: '#ec4899' },
];

const ALL_ENV_TYPES = (Object.keys(ENV_OBJECT_TYPE_META) as EnvObjectType[]).filter(
  (t) => t !== 'command_base'
);

const RESOURCE_KEY_RE = /^[a-z0-9][a-z0-9_]{0,31}$/;

function slugifyResourceKey(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
}

interface FieldBoxProps {
  fieldId: string;
  label: string;
  labelClassName?: string;
  className?: string;
  children: React.ReactNode;
}

const FieldBox: React.FC<FieldBoxProps> = ({
  fieldId,
  label,
  labelClassName = 'text-slate-400',
  className,
  children,
}) => {
  const { highlightClass } = useConfigFieldHighlight(fieldId);
  return (
    <div
      data-config-field={fieldId || undefined}
      className={cn('flex flex-col gap-1 p-1 -m-1 transition-all', highlightClass, className)}
    >
      <div className="flex items-center justify-between gap-1">
        <Label className={cn('font-mono text-[10px] uppercase tracking-wide', labelClassName)}>
          {label}
        </Label>
        {fieldId && <ConfigHelpTrigger fieldKey={fieldId} />}
      </div>
      {children}
    </div>
  );
};

interface SharpSelectProps {
  value: string;
  options: readonly SelectOpt[];
  onValueChange: (val: string) => void;
  ariaLabel: string;
  triggerClassName?: string;
}

const SharpSelect: React.FC<SharpSelectProps> = ({
  value,
  options,
  onValueChange,
  ariaLabel,
  triggerClassName,
}) => {
  const activeOpt = options.find((o) => o.value === value) || options[0];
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
          'h-7 w-full px-2 text-[11px] font-mono spa-surface-well border-[var(--spa-border-dim)] text-[var(--spa-text-primary)] hover:border-[var(--spa-border-cyan)]',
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
          <span className="truncate">{activeOpt?.label ?? value}</span>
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
            <span>{opt.label}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

const numCls =
  'h-7 px-2 spa-surface-well border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] text-[var(--spa-text-primary)] spa-tabular text-[11px]';

export const SpacePiratesArenaResourcesEditor: React.FC<SpacePiratesArenaResourcesEditorProps> = ({
  resources,
  units,
  onDirtyCountChange,
  onConfigChanged,
}) => {
  const [resDrafts, setResDrafts] = useState<Record<string, SPAResource>>({});
  const [busyResKey, setBusyResKey] = useState<string | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [resMsg, setResMsg] = useState<string | null>(null);
  const [resErr, setResErr] = useState<string | null>(null);

  const harvesterOptions = useMemo<SelectOpt[]>(() => {
    const opts = Object.values(units)
      .filter((u) => u.isHarvester)
      .sort((a, b) => a.weightClass - b.weightClass || a.unitClass.localeCompare(b.unitClass))
      .map((u) => ({
        value: u.unitClass,
        label: u.displayName || formatUnitClassName(u.unitClass),
        dotColor: '#34d399',
      }));
    return opts.length > 0
      ? opts
      : [{ value: 'mining_barge', label: 'Mining Barge', dotColor: '#34d399' }];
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
    colorHex: '#38bdf8',
    imageAssetKey: '',
  });

  const [createOpen, setCreateOpen] = useState<boolean>(false);
  const [keyManuallyEdited, setKeyManuallyEdited] = useState<boolean>(false);
  const [newDraft, setNewDraft] = useState<SPAResource>(makeBlankResource);
  const [creating, setCreating] = useState<boolean>(false);

  const { highlightClass: allowedObjHighlightClass } =
    useConfigFieldHighlight('res.allowedObjectTypes');
  const { highlightClass: imageHighlightClass } =
    useConfigFieldHighlight('res.imageAssetKey');

  const onDirtyCountChangeRef = useRef(onDirtyCountChange);
  onDirtyCountChangeRef.current = onDirtyCountChange;

  useEffect(() => {
    const dirtyCount =
      Object.keys(resDrafts).length +
      (createOpen && (newDraft.displayName.trim() || newDraft.resourceKey.trim()) ? 1 : 0);
    onDirtyCountChange?.(dirtyCount);
  }, [resDrafts, createOpen, newDraft.displayName, newDraft.resourceKey, onDirtyCountChange]);

  useEffect(() => {
    return () => {
      onDirtyCountChangeRef.current?.(0);
    };
  }, []);

  const getResDraft = (r: SPAResource): SPAResource => resDrafts[r.resourceKey] || r;

  const patchResDraft = (r: SPAResource, patch: Partial<SPAResource>) => {
    const cur = getResDraft(r);
    setResDrafts((prev) => ({ ...prev, [r.resourceKey]: { ...cur, ...patch } }));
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

  const toggleAllowedObjType = (r: SPAResource, objType: EnvObjectType) => {
    const cur = getResDraft(r);
    const list = cur.allowedObjectTypes || [];
    const next = list.includes(objType)
      ? list.filter((t) => t !== objType)
      : [...list, objType];
    patchResDraft(r, { allowedObjectTypes: next });
  };

  const toggleNewAllowedObjType = (objType: EnvObjectType) => {
    setNewDraft((prev) => {
      const list = prev.allowedObjectTypes || [];
      const next = list.includes(objType)
        ? list.filter((t) => t !== objType)
        : [...list, objType];
      return { ...prev, allowedObjectTypes: next };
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
    const resourceKey = (newDraft.resourceKey.trim() || slugifyResourceKey(displayName)).toLowerCase();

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
    setBusyResKey(r.resourceKey);
    setResErr(null);
    setResMsg(null);
    try {
      await adminUpdateSPAResource(cur);
      setResDrafts((prev) => {
        const copy = { ...prev };
        delete copy[r.resourceKey];
        return copy;
      });
      await onConfigChanged();
      window.dispatchEvent(new CustomEvent('spa:config-updated'));
      setResMsg(`Updated ${cur.displayName}.`);
    } catch (err) {
      setResErr(err instanceof Error ? err.message : 'Failed to update resource');
    } finally {
      setBusyResKey(null);
    }
  };

  const handleDeleteResource = async (r: SPAResource) => {
    setBusyResKey(r.resourceKey);
    setResErr(null);
    setResMsg(null);
    try {
      await adminDeleteSPAResource(r.resourceKey);
      setConfirmDeleteKey(null);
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
    <section className="spa-surface-telemetry spa-chamfer-sm p-4 flex flex-col gap-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
        <div className="flex items-center gap-2.5">
          <h3 className="font-display text-sm font-bold uppercase tracking-wider text-sky-300">
            Dollar Resource Catalog ({resourcesSorted.length})
          </h3>
          <Badge
            variant="outline"
            className="h-5 px-2 text-[9px] font-mono uppercase bg-white/[0.03] border-white/12 text-slate-400"
          >
            {resourcesSorted.length} / 255 Wire Slots
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="text-xs font-mono">
            {resErr && <span className="text-rose-300">{resErr}</span>}
            {!resErr && resMsg && <span className="text-emerald-300">{resMsg}</span>}
          </div>

          <Button
            type="button"
            size="sm"
            onClick={() => (createOpen ? setCreateOpen(false) : openCreator())}
            className={cn(
              'h-7 px-3 font-display text-[11px] font-bold uppercase tracking-wider cursor-pointer',
              createOpen
                ? 'bg-white/[0.08] hover:bg-white/[0.14] text-slate-200 border border-white/15'
                : 'bg-emerald-400 hover:bg-emerald-300 text-slate-950'
            )}
          >
            {createOpen ? <X className="size-3.5" /> : <Plus className="size-3.5" />}
            <span>{createOpen ? 'Close Creator' : 'Add Resource'}</span>
          </Button>
        </div>
      </div>

      {/* New Resource Creator Panel */}
      {createOpen && (
        <div className="rounded-none bg-[#061121]/95 border border-emerald-400/45 p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between border-b border-emerald-400/20 pb-2">
            <div>
              <h4 className="font-display text-xs font-bold uppercase tracking-wider text-emerald-300">
                Create New Resource
              </h4>
              <p className="text-[11px] font-mono text-slate-400">
                Automatically receives the next available FlatBuffers wire ID and becomes selectable in Map Builder &amp; Harvesters immediately.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={creating}
                onClick={() => setCreateOpen(false)}
                className="h-7 px-2.5 text-[10px] font-mono border-white/15 bg-white/[0.05] text-slate-300 cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={creating}
                onClick={handleCreateResource}
                className="h-7 px-3.5 text-[10px] font-display font-bold uppercase tracking-wider bg-emerald-400 hover:bg-emerald-300 text-slate-950 cursor-pointer"
              >
                <Plus className="size-3.5" />
                <span>{creating ? 'Creating...' : 'Create Resource'}</span>
              </Button>
            </div>
          </div>

          <div className="flex flex-col lg:flex-row gap-4">
            <div className="flex-1 min-w-0 flex flex-col gap-3">
              <div className="flex flex-wrap items-end gap-2.5 text-[10px]">
                <FieldBox fieldId="" label="Color">
                  <ColorSwatchPicker
                    value={newDraft.colorHex || '#38bdf8'}
                    onChange={(hex) => setNewDraft((p) => ({ ...p, colorHex: hex }))}
                    title="New Resource Color"
                    ariaLabel="New Resource Color"
                    showHexLabel
                  />
                </FieldBox>

                <FieldBox fieldId="" label="Display Name" labelClassName="text-emerald-300">
                  <Input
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
                    className={cn(numCls, 'w-40 font-sans text-white font-semibold')}
                  />
                </FieldBox>

                <FieldBox fieldId="" label="Resource Key (Slug)">
                  <Input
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
                    className={cn(numCls, 'w-36 font-mono text-cyan-200')}
                  />
                </FieldBox>

                <FieldBox fieldId="" label="Rarity Tier" className="w-28">
                  <SharpSelect
                    value={newDraft.tier}
                    options={RESOURCE_TIER_OPTIONS}
                    onValueChange={(val) =>
                      setNewDraft((p) => ({ ...p, tier: val as SPAResource['tier'] }))
                    }
                    ariaLabel="New Resource Rarity Tier"
                    triggerClassName="border-cyan-400/35 text-cyan-100"
                  />
                </FieldBox>

                <FieldBox fieldId="" label="Rank (1–99)" labelClassName="text-amber-300">
                  <Input
                    type="number"
                    min={1}
                    max={99}
                    value={newDraft.tierRank}
                    onChange={(e) =>
                      setNewDraft((p) => ({
                        ...p,
                        tierRank: Math.min(99, Math.max(1, Math.floor(Number(e.target.value) || 1))),
                      }))
                    }
                    className={cn(numCls, 'w-16 text-amber-300 font-bold')}
                  />
                </FieldBox>

                <FieldBox fieldId="" label="$/Unit" labelClassName="text-emerald-300">
                  <Input
                    type="number"
                    min={1}
                    value={newDraft.dollarValuePerUnit}
                    onChange={(e) =>
                      setNewDraft((p) => ({
                        ...p,
                        dollarValuePerUnit: Math.max(1, Math.floor(Number(e.target.value) || 1)),
                      }))
                    }
                    className={cn(numCls, 'w-18 text-emerald-300 font-bold')}
                  />
                </FieldBox>

                <FieldBox fieldId="" label="Yield/s">
                  <Input
                    type="number"
                    min={1}
                    value={newDraft.yieldPerSec}
                    onChange={(e) =>
                      setNewDraft((p) => ({
                        ...p,
                        yieldPerSec: Math.max(1, Math.floor(Number(e.target.value) || 1)),
                      }))
                    }
                    className={cn(numCls, 'w-16')}
                  />
                </FieldBox>

                <FieldBox fieldId="" label="Max Cargo ($)" labelClassName="text-cyan-300">
                  <Input
                    type="number"
                    min={10}
                    step={10}
                    value={newDraft.maxCargoValue}
                    onChange={(e) =>
                      setNewDraft((p) => ({
                        ...p,
                        maxCargoValue: Math.max(10, Math.floor(Number(e.target.value) || 10)),
                      }))
                    }
                    className={cn(numCls, 'w-20 text-cyan-300 font-bold')}
                  />
                </FieldBox>

                <FieldBox fieldId="" label="Spawn Wt">
                  <Input
                    type="number"
                    min={1}
                    max={500}
                    value={newDraft.spawnWeight}
                    onChange={(e) =>
                      setNewDraft((p) => ({
                        ...p,
                        spawnWeight: Math.max(1, Math.floor(Number(e.target.value) || 1)),
                      }))
                    }
                    className={cn(numCls, 'w-16')}
                  />
                </FieldBox>

                <FieldBox fieldId="" label="Required Harvester" className="w-40">
                  <SharpSelect
                    value={newDraft.harvesterUnitClass}
                    options={harvesterOptions}
                    onValueChange={(val) =>
                      setNewDraft((p) => ({ ...p, harvesterUnitClass: val }))
                    }
                    ariaLabel="New Resource Required Harvester"
                    triggerClassName="border-cyan-400/35 text-cyan-100"
                  />
                </FieldBox>
              </div>

              <div className="pt-2 border-t border-white/[0.08] flex flex-wrap items-center gap-1.5">
                <span className="text-[9px] font-mono uppercase text-slate-400 mr-1">
                  Allowed Celestial Archetypes:
                </span>
                {ALL_ENV_TYPES.map((objType) => {
                  const active = (newDraft.allowedObjectTypes || []).includes(objType);
                  const meta = ENV_OBJECT_TYPE_META[objType];
                  return (
                    <Button
                      key={objType}
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => toggleNewAllowedObjType(objType)}
                      className={cn(
                        'h-5 px-2 text-[10px] font-mono cursor-pointer',
                        active
                          ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200 hover:bg-emerald-500/30'
                          : 'bg-white/[0.02] border-white/[0.09] text-slate-500 hover:text-slate-300'
                      )}
                    >
                      {meta.short}
                    </Button>
                  );
                })}
              </div>
            </div>

            {/* MinIO Image Upload Slot */}
            <div className="w-full lg:w-64 shrink-0 border-t lg:border-t-0 lg:border-l border-white/[0.08] pt-3 lg:pt-0 lg:pl-4">
              <MinioAssetUploadSlot
                label="Resource Image (MinIO)"
                helperText="Auto WebP + 256px thumb · alpha preserved"
                category="portrait"
                value={newDraft.imageAssetKey || ''}
                tags={['resource_icon', newDraft.resourceKey || 'resource']}
                fit="contain"
                disabled={creating}
                pickerTitle="Select or Upload Resource Image"
                onChange={(nextPath) =>
                  setNewDraft((p) => ({ ...p, imageAssetKey: nextPath }))
                }
                onError={(msg) => setResErr(msg)}
              />
            </div>
          </div>
        </div>
      )}

      {/* Existing Resources List */}
      <div className="flex flex-col gap-3">
        {resourcesSorted.map((r, rowIdx) => {
          const draft = getResDraft(r);
          const isDirty = Boolean(resDrafts[r.resourceKey]);
          const isBusy = busyResKey === r.resourceKey;
          const isConfirmingDelete = confirmDeleteKey === r.resourceKey;

          return (
            <div
              key={r.resourceKey}
              className={cn(
                'rounded-none bg-[#040814]/88 border p-3.5 flex flex-col gap-3 transition-colors',
                isDirty ? 'border-sky-400/45' : 'border-white/[0.1]'
              )}
            >
              {/* Card Identity & Action Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.06]">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="size-2.5 shrink-0 border border-white/25"
                    style={{ backgroundColor: draft.colorHex || '#38bdf8' }}
                  />
                  <span className="font-mono text-[11px] font-semibold text-cyan-200">
                    {r.resourceKey}
                  </span>
                  <Badge
                    variant="outline"
                    className="h-4 px-1.5 text-[9px] font-mono bg-white/[0.03] border-white/12 text-slate-400"
                  >
                    wire #{r.enumCode}
                  </Badge>
                  {isDirty && (
                    <Badge
                      variant="outline"
                      className="h-4 px-1.5 text-[9px] font-mono bg-sky-500/15 border-sky-400/45 text-sky-300"
                    >
                      Unsaved
                    </Badge>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {isDirty && (
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      disabled={isBusy}
                      onClick={() => revertResDraft(r.resourceKey)}
                      className="h-6 px-2 text-[10px] font-mono border-white/15 bg-white/[0.04] text-slate-300 hover:text-white cursor-pointer"
                    >
                      <RotateCcw className="size-3" />
                      <span>Revert</span>
                    </Button>
                  )}

                  {isConfirmingDelete ? (
                    <div className="flex items-center gap-1 bg-rose-950/50 border border-rose-400/45 px-2 py-0.5">
                      <span className="text-[10px] font-mono text-rose-200">Delete?</span>
                      <Button
                        type="button"
                        size="xs"
                        disabled={isBusy}
                        onClick={() => handleDeleteResource(r)}
                        className="h-5 px-2 text-[10px] font-mono bg-rose-500 hover:bg-rose-400 text-white cursor-pointer"
                      >
                        Yes
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteKey(null)}
                        className="h-5 px-1.5 text-[10px] font-mono border-white/15 bg-transparent text-slate-300 cursor-pointer"
                      >
                        No
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      disabled={isBusy || resourcesSorted.length <= 1}
                      title={
                        resourcesSorted.length <= 1
                          ? 'At least one resource must remain'
                          : `Delete ${r.displayName}`
                      }
                      onClick={() => setConfirmDeleteKey(r.resourceKey)}
                      className="h-6 px-1.5 text-[10px] border-rose-500/35 bg-rose-950/25 text-rose-300 hover:bg-rose-950/55 cursor-pointer"
                    >
                      <Trash2 className="size-3" />
                    </Button>
                  )}

                  <Button
                    type="button"
                    size="sm"
                    variant={isDirty ? 'default' : 'outline'}
                    disabled={isBusy}
                    onClick={() => handleSaveResource(r)}
                    className={cn(
                      'h-6 px-3 text-[10px] font-display font-bold uppercase tracking-wider cursor-pointer',
                      isDirty
                        ? 'bg-sky-400 hover:bg-sky-300 text-slate-950'
                        : 'bg-white/[0.06] hover:bg-white/[0.14] border-white/12 text-slate-200'
                    )}
                  >
                    <Save className="size-3" />
                    <span>{isBusy ? '...' : isDirty ? 'Save*' : 'Save'}</span>
                  </Button>
                </div>
              </div>

              {/* Card Body: Stats + Allowed Archetypes on left, MinIO Image Upload on right */}
              <div className="flex flex-col lg:flex-row gap-3.5">
                <div className="flex-1 min-w-0 flex flex-col gap-3">
                  <div className="flex flex-wrap items-end gap-2.5 text-[10px]">
                    <FieldBox
                      fieldId={rowIdx === 0 ? 'res.colorHex' : ''}
                      label="Color"
                    >
                      <ColorSwatchPicker
                        value={draft.colorHex || '#38bdf8'}
                        onChange={(hex) => patchResDraft(r, { colorHex: hex })}
                        title={`${draft.displayName} Color`}
                        ariaLabel={`${draft.displayName} Color`}
                        showHexLabel
                        onReset={
                          (draft.colorHex || '#38bdf8').toLowerCase() !==
                          (r.colorHex || '#38bdf8').toLowerCase()
                            ? () =>
                                patchResDraft(r, {
                                  colorHex: r.colorHex || '#38bdf8',
                                })
                            : undefined
                        }
                        resetLabel="Revert Saved"
                      />
                    </FieldBox>

                    <FieldBox
                      fieldId={rowIdx === 0 ? 'res.displayName' : ''}
                      label="Display Name"
                    >
                      <Input
                        type="text"
                        maxLength={64}
                        value={draft.displayName}
                        onChange={(e) =>
                          patchResDraft(r, { displayName: e.target.value })
                        }
                        className={cn(numCls, 'w-36 font-sans text-white font-semibold')}
                      />
                    </FieldBox>

                    <FieldBox
                      fieldId={rowIdx === 0 ? 'res.tier' : ''}
                      label="Rarity Tier"
                      className="w-28"
                    >
                      <SharpSelect
                        value={draft.tier}
                        options={RESOURCE_TIER_OPTIONS}
                        onValueChange={(val) =>
                          patchResDraft(r, { tier: val as SPAResource['tier'] })
                        }
                        ariaLabel={`${draft.displayName} Rarity Tier`}
                        triggerClassName="border-cyan-400/35 text-cyan-100"
                      />
                    </FieldBox>

                    <FieldBox
                      fieldId={rowIdx === 0 ? 'res.tierRank' : ''}
                      label="Rank (1–99)"
                      labelClassName="text-amber-300"
                    >
                      <Input
                        type="number"
                        min={1}
                        max={99}
                        value={draft.tierRank || 1}
                        onChange={(e) =>
                          patchResDraft(r, {
                            tierRank: Math.min(
                              99,
                              Math.max(1, Math.floor(Number(e.target.value) || 1))
                            ),
                          })
                        }
                        className={cn(numCls, 'w-14 text-amber-300 font-bold')}
                      />
                    </FieldBox>

                    <FieldBox
                      fieldId={rowIdx === 0 ? 'res.dollarValuePerUnit' : ''}
                      label="$/Unit"
                      labelClassName="text-emerald-300"
                    >
                      <Input
                        type="number"
                        min={1}
                        value={draft.dollarValuePerUnit}
                        onChange={(e) =>
                          patchResDraft(r, {
                            dollarValuePerUnit: Math.max(
                              1,
                              Math.floor(Number(e.target.value) || 1)
                            ),
                          })
                        }
                        className={cn(numCls, 'w-18 text-emerald-300 font-bold')}
                      />
                    </FieldBox>

                    <FieldBox
                      fieldId={rowIdx === 0 ? 'res.yieldPerSec' : ''}
                      label="Yield/s"
                    >
                      <Input
                        type="number"
                        min={1}
                        value={draft.yieldPerSec}
                        onChange={(e) =>
                          patchResDraft(r, {
                            yieldPerSec: Math.max(
                              1,
                              Math.floor(Number(e.target.value) || 1)
                            ),
                          })
                        }
                        className={cn(numCls, 'w-16')}
                      />
                    </FieldBox>

                    <FieldBox
                      fieldId={rowIdx === 0 ? 'res.maxCargoValue' : ''}
                      label="Max Cargo ($)"
                      labelClassName="text-cyan-300"
                    >
                      <Input
                        type="number"
                        min={10}
                        step={10}
                        value={draft.maxCargoValue}
                        onChange={(e) =>
                          patchResDraft(r, {
                            maxCargoValue: Math.max(
                              10,
                              Math.floor(Number(e.target.value) || 10)
                            ),
                          })
                        }
                        className={cn(numCls, 'w-20 text-cyan-300 font-bold')}
                      />
                    </FieldBox>

                    <FieldBox
                      fieldId={rowIdx === 0 ? 'res.spawnWeight' : ''}
                      label="Spawn Wt"
                    >
                      <Input
                        type="number"
                        min={1}
                        max={500}
                        value={draft.spawnWeight}
                        onChange={(e) =>
                          patchResDraft(r, {
                            spawnWeight: Math.max(
                              1,
                              Math.floor(Number(e.target.value) || 1)
                            ),
                          })
                        }
                        className={cn(numCls, 'w-16')}
                      />
                    </FieldBox>

                    <FieldBox
                      fieldId={rowIdx === 0 ? 'res.harvesterUnitClass' : ''}
                      label="Required Harvester"
                      className="w-40"
                    >
                      <SharpSelect
                        value={draft.harvesterUnitClass}
                        options={harvesterOptions}
                        onValueChange={(val) =>
                          patchResDraft(r, { harvesterUnitClass: val })
                        }
                        ariaLabel={`${draft.displayName} Required Harvester`}
                        triggerClassName="border-cyan-400/35 text-cyan-100"
                      />
                    </FieldBox>
                  </div>

                  <div
                    data-config-field={
                      rowIdx === 0 ? 'res.allowedObjectTypes' : undefined
                    }
                    className={cn(
                      'pt-2 border-t border-white/[0.06] flex flex-wrap items-center gap-1.5 transition-all',
                      rowIdx === 0 && allowedObjHighlightClass && 'p-1.5 -mx-1.5',
                      rowIdx === 0 && allowedObjHighlightClass
                    )}
                  >
                    <span className="inline-flex items-center gap-1 text-[9px] font-mono uppercase text-slate-400 mr-1">
                      <span>Allowed Celestial Archetypes:</span>
                      <ConfigHelpTrigger fieldKey="res.allowedObjectTypes" />
                    </span>
                    {ALL_ENV_TYPES.map((objType) => {
                      const active = (draft.allowedObjectTypes || []).includes(objType);
                      const meta = ENV_OBJECT_TYPE_META[objType];
                      return (
                        <Button
                          key={objType}
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => toggleAllowedObjType(r, objType)}
                          className={cn(
                            'h-5 px-2 text-[10px] font-mono cursor-pointer',
                            active
                              ? 'bg-sky-500/20 border-sky-400/70 text-sky-200 hover:bg-sky-500/30'
                              : 'bg-white/[0.02] border-white/[0.09] text-slate-500 hover:text-slate-300'
                          )}
                        >
                          {meta.short}
                        </Button>
                      );
                    })}
                  </div>
                </div>

                {/* Per-Resource MinIO Image Upload Slot */}
                <div
                  data-config-field={rowIdx === 0 ? 'res.imageAssetKey' : undefined}
                  className={cn(
                    'w-full lg:w-60 shrink-0 border-t lg:border-t-0 lg:border-l border-white/[0.08] pt-2.5 lg:pt-0 lg:pl-3.5 transition-all',
                    rowIdx === 0 && imageHighlightClass
                  )}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-mono text-[10px] uppercase tracking-wide text-slate-400">
                      Resource Image (MinIO)
                    </span>
                    {rowIdx === 0 && <ConfigHelpTrigger fieldKey="res.imageAssetKey" />}
                  </div>
                  <MinioAssetUploadSlot
                    label={`${draft.displayName || r.resourceKey} Icon`}
                    category="portrait"
                    value={draft.imageAssetKey || ''}
                    tags={['resource_icon', r.resourceKey]}
                    fit="contain"
                    compact
                    disabled={isBusy}
                    pickerTitle={`Select Resource Image — ${draft.displayName || r.resourceKey}`}
                    onChange={(nextPath) => patchResDraft(r, { imageAssetKey: nextPath })}
                    onError={(msg) => setResErr(msg)}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
