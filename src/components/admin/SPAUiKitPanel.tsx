// src/components/admin/SPAUiKitPanel.tsx
// Admin Modular UI Kit Manager (6 core slots shared across Player Cockpit & Admin Workbench).
// Matches SPAAdminDashboard Broadcast Deck conventions with sticky profile bar, 6-slot modular grid,
// TacticalMediaSlot alpha-cutout pipeline, 9-slice/opacity controls, and WorkbenchCommitBar.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Layers,
  Palette,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  UI_KIT_SLOT_KEYS,
  UI_KIT_SLOT_META,
  UI_KIT_UPDATED_EVENT,
  type UiKitBlendMode,
  type UiKitConfig,
  type UiKitSlotConfig,
  type UiKitSlotKey,
  adminActivateUiKit,
  adminCreateUiKit,
  adminDeleteUiKit,
  adminFetchUiKits,
  adminSaveUiKit,
  useUiKitStore,
} from '../../services/uiKitService';
import { useWorkspaceDirty } from '../../config/shellStore';
import { resolveNarrativeMediaUrl } from '../../utils/mediaUrl';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { TelemetryWell } from '@/components/ui/tactical';
import {
  AdminConfirmDialog,
  DeckButton,
  DeckIconButton,
  TacticalField,
  TacticalMediaSlot,
  TacticalNumberInput,
  TacticalSelect,
  type TacticalSelectOption,
  TacticalSliderField,
  WorkbenchCommitBar,
  useUndoStack,
} from './ui';

const BLEND_MODE_OPTIONS: ReadonlyArray<TacticalSelectOption> = [
  { value: 'normal', label: 'Normal' },
  { value: 'screen', label: 'Screen' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'multiply', label: 'Multiply' },
];

function getNormalizedSlot(
  kit: UiKitConfig | null | undefined,
  slotKey: UiKitSlotKey
): UiKitSlotConfig {
  const meta = UI_KIT_SLOT_META[slotKey];
  const existing = kit?.slots?.[slotKey];
  return {
    slotKey,
    assetUrl: existing?.assetUrl ?? '',
    sliceInsetPx: existing?.sliceInsetPx ?? meta.defaultSlicePx,
    opacity: existing?.opacity ?? meta.defaultOpacity,
    blendMode: (existing?.blendMode as UiKitBlendMode) || 'normal',
  };
}

function hydrateFullDraft(kit: UiKitConfig): UiKitConfig {
  const slots: Partial<Record<UiKitSlotKey, UiKitSlotConfig>> = {};
  for (const key of UI_KIT_SLOT_KEYS) {
    slots[key] = getNormalizedSlot(kit, key);
  }
  return {
    ...kit,
    slots,
  };
}

function countKitChanges(draft: UiKitConfig | null, baseline: UiKitConfig | null): number {
  if (!draft || !baseline || draft.id !== baseline.id) return 0;
  let count = 0;
  if (draft.name.trim() !== baseline.name.trim()) count += 1;

  for (const key of UI_KIT_SLOT_KEYS) {
    const a = getNormalizedSlot(draft, key);
    const b = getNormalizedSlot(baseline, key);
    if (
      a.assetUrl.trim() !== b.assetUrl.trim() ||
      a.sliceInsetPx !== b.sliceInsetPx ||
      Math.abs(a.opacity - b.opacity) > 0.001 ||
      a.blendMode !== b.blendMode
    ) {
      count += 1;
    }
  }
  return count;
}

function dispatchUiKitUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(UI_KIT_UPDATED_EVENT));
  }
}

export const SPAUiKitPanel: React.FC = () => {
  const [kits, setKits] = useState<UiKitConfig[]>([]);
  const [selectedKitId, setSelectedKitId] = useState<number | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [activating, setActivating] = useState<boolean>(false);
  const [cloning, setCloning] = useState<boolean>(false);
  const [deleting, setDeleting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [cloneOpen, setCloneOpen] = useState<boolean>(false);
  const [cloneName, setCloneName] = useState<string>('');
  const [cloneFromCurrent, setCloneFromCurrent] = useState<boolean>(true);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState<boolean>(false);

  const activeHeaderPlateSlot = useUiKitStore((s) => s.activeKit?.slots?.panel_header_plate);
  const activeHeaderPlateUrl = resolveNarrativeMediaUrl(activeHeaderPlateSlot?.assetUrl);

  const {
    state: kitDraft,
    push: setKitDraft,
    reset: resetKitDraft,
    undo,
    canUndo,
  } = useUndoStack<UiKitConfig | null>(null, 40);

  const savedKit = useMemo(
    () => kits.find((k) => k.id === selectedKitId) ?? null,
    [kits, selectedKitId]
  );

  const dirtyCount = useMemo(
    () => countKitChanges(kitDraft, savedKit),
    [kitDraft, savedKit]
  );

  useWorkspaceDirty('ui-kits', dirtyCount);

  const loadKits = useCallback(
    async (preferredId?: number | null) => {
      setLoading(true);
      setError(null);
      try {
        const list = await adminFetchUiKits();
        setKits(list);
        const target =
          (preferredId != null ? list.find((k) => k.id === preferredId) : undefined) ??
          list.find((k) => k.isActive) ??
          list[0] ??
          null;
        if (target) {
          setSelectedKitId(target.id);
          resetKitDraft(hydrateFullDraft(target));
        } else {
          setSelectedKitId(null);
          resetKitDraft(null);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load UI kits');
      } finally {
        setLoading(false);
      }
    },
    [resetKitDraft]
  );

  useEffect(() => {
    void loadKits();
  }, [loadKits]);

  const handleSelectKit = useCallback(
    (kitIdStr: string) => {
      const nextId = Number(kitIdStr);
      const next = kits.find((k) => k.id === nextId);
      if (!next) return;
      setSelectedKitId(next.id);
      resetKitDraft(hydrateFullDraft(next));
      setError(null);
      setStatusMessage(null);
    },
    [kits, resetKitDraft]
  );

  const updateSlot = useCallback(
    (slotKey: UiKitSlotKey, patch: Partial<UiKitSlotConfig>) => {
      setKitDraft((prev) => {
        if (!prev) return prev;
        const current = getNormalizedSlot(prev, slotKey);
        return {
          ...prev,
          slots: {
            ...prev.slots,
            [slotKey]: {
              ...current,
              ...patch,
              slotKey,
            },
          },
        };
      });
      setStatusMessage(null);
    },
    [setKitDraft]
  );

  const handleCommit = useCallback(async () => {
    if (!kitDraft) return;
    const trimmedName = kitDraft.name.trim();
    if (!trimmedName) {
      setError('Kit name is required.');
      return;
    }

    setSaving(true);
    setError(null);
    setStatusMessage(null);
    try {
      const slotsPayload: Partial<Record<UiKitSlotKey, UiKitSlotConfig>> = {};
      for (const key of UI_KIT_SLOT_KEYS) {
        slotsPayload[key] = getNormalizedSlot(kitDraft, key);
      }
      const saved = await adminSaveUiKit(kitDraft.id, {
        name: trimmedName,
        slots: slotsPayload,
      });

      setKits((prev) => prev.map((k) => (k.id === saved.id ? saved : k)));
      resetKitDraft(hydrateFullDraft(saved));
      if (saved.isActive) {
        useUiKitStore.getState().setActiveKit(saved);
      }
      dispatchUiKitUpdated();
      setStatusMessage(`Committed UI Kit "${saved.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save UI kit');
    } finally {
      setSaving(false);
    }
  }, [kitDraft, resetKitDraft]);

  const handleDiscard = useCallback(() => {
    if (!savedKit) return;
    resetKitDraft(hydrateFullDraft(savedKit));
    setError(null);
    setStatusMessage('Reverted unsaved UI kit changes.');
  }, [savedKit, resetKitDraft]);

  const handleActivate = useCallback(async () => {
    if (!kitDraft) return;
    setActivating(true);
    setError(null);
    setStatusMessage(null);
    try {
      const activated = await adminActivateUiKit(kitDraft.id);
      setKits((prev) =>
        prev.map((k) =>
          k.id === activated.id ? activated : { ...k, isActive: false }
        )
      );
      resetKitDraft(hydrateFullDraft(activated));
      useUiKitStore.getState().setActiveKit(activated);
      dispatchUiKitUpdated();
      setStatusMessage(`Activated "${activated.name}" live across Player & Admin UI.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to activate UI kit');
    } finally {
      setActivating(false);
    }
  }, [kitDraft, resetKitDraft]);

  const handleCloneSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const trimmed = cloneName.trim();
      if (!trimmed) return;

      setCloning(true);
      setError(null);
      setStatusMessage(null);
      try {
        const created = await adminCreateUiKit({
          name: trimmed,
          sourceKitId: cloneFromCurrent && kitDraft ? kitDraft.id : undefined,
        });
        setKits((prev) => [...prev, created]);
        setSelectedKitId(created.id);
        resetKitDraft(hydrateFullDraft(created));
        setCloneOpen(false);
        setCloneName('');
        setStatusMessage(
          cloneFromCurrent && kitDraft
            ? `Cloned "${kitDraft.name}" → "${created.name}".`
            : `Created blank UI Kit "${created.name}".`
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to create UI kit');
      } finally {
        setCloning(false);
      }
    },
    [cloneName, cloneFromCurrent, kitDraft, resetKitDraft]
  );

  const handleConfirmDelete = useCallback(async () => {
    if (!kitDraft || kitDraft.isActive) return;
    setDeleting(true);
    setError(null);
    setStatusMessage(null);
    try {
      await adminDeleteUiKit(kitDraft.id);
      const remaining = kits.filter((k) => k.id !== kitDraft.id);
      setKits(remaining);
      const next = remaining.find((k) => k.isActive) ?? remaining[0] ?? null;
      setSelectedKitId(next?.id ?? null);
      resetKitDraft(next ? hydrateFullDraft(next) : null);
      setDeleteDialogOpen(false);
      setStatusMessage(`Deleted UI Kit "${kitDraft.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete UI kit');
    } finally {
      setDeleting(false);
    }
  }, [kitDraft, kits, resetKitDraft]);

  const kitOptions = useMemo<TacticalSelectOption[]>(
    () =>
      kits.map((k) => ({
        value: String(k.id),
        label: k.isActive ? `★ Active · ${k.name}` : k.name,
        dotColor: k.isActive ? 'var(--spa-emerald)' : 'var(--spa-text-muted)',
      })),
    [kits]
  );

  const configuredSlotCount = useMemo(() => {
    if (!kitDraft) return 0;
    return UI_KIT_SLOT_KEYS.filter((k) => Boolean(kitDraft.slots?.[k]?.assetUrl?.trim())).length;
  }, [kitDraft]);

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[var(--spa-bg-obsidian)]">
      {/* Sticky Profile Bar (h-12, Broadcast Deck bulkhead) */}
      <div className="sticky top-0 z-20 relative h-12 shrink-0 px-3 sm:px-4 bg-[var(--spa-surface-bulkhead)] border-b-2 border-[var(--spa-border-dim)] flex items-center justify-between gap-2.5 overflow-hidden">
        {activeHeaderPlateUrl && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0"
            style={{
              backgroundImage: `url("${activeHeaderPlateUrl.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}")`,
              backgroundSize: '100% 100%',
              backgroundRepeat: 'no-repeat',
              opacity: activeHeaderPlateSlot?.opacity ?? 0.35,
              mixBlendMode:
                (activeHeaderPlateSlot?.blendMode as React.CSSProperties['mixBlendMode']) ||
                'normal',
            }}
          />
        )}

        <div className="relative z-10 flex items-center gap-2.5 min-w-0 flex-1">
          <div className="hidden md:flex items-center gap-1.5 shrink-0">
            <Palette className="size-4 text-[var(--spa-cyan)]" />
            <span className="font-display text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--spa-text-primary)]">
              UI Kit
            </span>
          </div>

          <div className="w-[210px] sm:w-[250px] shrink-0">
            <TacticalSelect
              size="md"
              accent="cyan"
              value={selectedKitId != null ? String(selectedKitId) : ''}
              options={kitOptions}
              placeholder={loading ? 'Loading kits...' : 'Select UI Kit'}
              disabled={loading || kits.length === 0}
              onValueChange={handleSelectKit}
            />
          </div>

          {kitDraft && (
            <input
              type="text"
              value={kitDraft.name}
              maxLength={80}
              onChange={(e) => {
                const nextName = e.target.value;
                setKitDraft((prev) => (prev ? { ...prev, name: nextName } : prev));
                setStatusMessage(null);
              }}
              aria-label="UI Kit Name"
              placeholder="UI Kit display name..."
              className={cn(
                'spa-input-deck h-8 px-2.5 text-xs font-mono min-w-[140px] max-w-[260px] flex-1',
                savedKit && kitDraft.name.trim() !== savedKit.name.trim() && 'spa-field-dirty'
              )}
            />
          )}

          {kitDraft && (
            <span className="hidden xl:inline-flex items-center gap-1.5 px-2 h-6 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] font-mono text-[10px] uppercase tracking-wider text-[var(--spa-text-secondary)] shrink-0 spa-tabular">
              <Layers className="size-3 text-[var(--spa-cyan)]" />
              {configuredSlotCount}/{UI_KIT_SLOT_KEYS.length} Slots
            </span>
          )}
        </div>

        <div className="relative z-10 flex items-center gap-2 shrink-0">
          {/* Clone / Create Popover */}
          <Popover
            open={cloneOpen}
            onOpenChange={(open) => {
              setCloneOpen(open);
              if (open) {
                setCloneName(kitDraft ? `${kitDraft.name} Copy` : 'New UI Kit');
                setCloneFromCurrent(true);
              }
            }}
          >
            <PopoverTrigger
              render={
                <DeckButton variant="cyan" size="sm" disabled={loading}>
                  <Copy className="size-3" />
                  <span>Clone</span>
                </DeckButton>
              }
            />
            <PopoverContent
              side="bottom"
              align="end"
              className="z-[110] w-80 rounded-none border-2 border-[var(--spa-cyan)] bg-[var(--spa-surface-bulkhead)] p-3 shadow-[4px_4px_0px_#000000]"
            >
              <form onSubmit={(e) => void handleCloneSubmit(e)} className="flex flex-col gap-2.5">
                <div className="font-display text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--spa-cyan)]">
                  Clone / Create UI Kit
                </div>
                <input
                  type="text"
                  value={cloneName}
                  onChange={(e) => setCloneName(e.target.value)}
                  maxLength={80}
                  placeholder="e.g., Gunmetal MK-II"
                  className="spa-input-deck h-8 px-2.5 text-xs font-mono w-full"
                  autoFocus
                />
                {kitDraft && (
                  <label className="flex items-center gap-2 text-[11px] font-mono text-[var(--spa-text-secondary)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={cloneFromCurrent}
                      onChange={(e) => setCloneFromCurrent(e.target.checked)}
                      className="accent-[var(--spa-cyan)]"
                    />
                    <span className="truncate">
                      Copy all 6 slots from <strong className="text-[var(--spa-text-primary)]">{kitDraft.name}</strong>
                    </span>
                  </label>
                )}
                <div className="flex items-center justify-end gap-2 pt-1">
                  <DeckButton
                    variant="ghost"
                    size="sm"
                    onClick={() => setCloneOpen(false)}
                    disabled={cloning}
                  >
                    Cancel
                  </DeckButton>
                  <DeckButton
                    type="submit"
                    variant="cyan"
                    size="sm"
                    disabled={cloning || !cloneName.trim()}
                  >
                    {cloning ? 'Creating...' : cloneFromCurrent ? 'Clone Kit' : 'Create Blank'}
                  </DeckButton>
                </div>
              </form>
            </PopoverContent>
          </Popover>

          {/* Set Active / LIVE ACTIVE badge */}
          {kitDraft &&
            (kitDraft.isActive ? (
              <span className="inline-flex items-center gap-1.5 h-7 px-2.5 border-2 border-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)] font-mono text-[10px] font-bold uppercase tracking-[0.12em]">
                <CheckCircle2 className="size-3.5" />
                <span>LIVE ACTIVE</span>
              </span>
            ) : (
              <DeckButton
                variant="emerald"
                size="sm"
                onClick={() => void handleActivate()}
                disabled={activating || saving}
                title={
                  dirtyCount > 0
                    ? 'Activate this saved kit live (commit draft changes first if needed)'
                    : 'Activate this UI kit live across Player & Admin'
                }
              >
                <Sparkles className="size-3" />
                <span>{activating ? 'Activating...' : 'Set Active'}</span>
              </DeckButton>
            ))}

          {/* Reload */}
          <DeckIconButton
            variant="outline"
            size="sm"
            onClick={() => void loadKits(selectedKitId)}
            disabled={loading}
            aria-label="Reload UI Kits"
            title="Reload UI Kits from PostgreSQL"
          >
            <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
          </DeckIconButton>

          {/* Delete (hidden on active kit) */}
          {kitDraft && !kitDraft.isActive && (
            <DeckIconButton
              variant="danger"
              size="sm"
              onClick={() => setDeleteDialogOpen(true)}
              disabled={deleting}
              aria-label="Delete UI Kit"
              title="Delete inactive UI kit"
            >
              <Trash2 className="size-3.5" />
            </DeckIconButton>
          )}
        </div>
      </div>

      {/* Main Scrollable 6-Slot Modular Grid */}
      <ScrollArea className="flex-1 min-h-0">
        <div className="max-w-[1440px] mx-auto w-full px-4 sm:px-5 py-4 flex flex-col gap-4">
          {error && (
            <TelemetryWell tone="danger" contentClassName="p-2.5 text-xs font-mono text-[#ffb4c2]">
              {error}
            </TelemetryWell>
          )}

          {loading && !kitDraft ? (
            <div className="py-16 text-center font-mono text-xs text-[var(--spa-text-secondary)]">
              Loading modular UI kit profiles from PostgreSQL...
            </div>
          ) : !kitDraft ? (
            <div className="py-16 text-center font-mono text-xs text-[var(--spa-text-secondary)]">
              No UI kits found. Click Clone to create a profile.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] text-[11px] font-mono text-[var(--spa-text-secondary)]">
                <span>
                  Upload transparent or white-backed PNGs —{' '}
                  <strong className="text-[var(--spa-cyan)]">Solid Key</strong> strips backgrounds
                  to RGBA WebP in MinIO and skins Player + Admin live on commit.
                </span>
                <span className="text-[10px] uppercase tracking-wider text-[var(--spa-text-muted)]">
                  Slug: <code className="text-[var(--spa-text-primary)]">{kitDraft.slug}</code>
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 pb-4">
                {UI_KIT_SLOT_KEYS.map((slotKey) => {
                  const meta = UI_KIT_SLOT_META[slotKey];
                  const slot = getNormalizedSlot(kitDraft, slotKey);
                  const baselineSlot = getNormalizedSlot(savedKit, slotKey);
                  const isSlotDirty =
                    slot.assetUrl.trim() !== baselineSlot.assetUrl.trim() ||
                    slot.sliceInsetPx !== baselineSlot.sliceInsetPx ||
                    Math.abs(slot.opacity - baselineSlot.opacity) > 0.001 ||
                    slot.blendMode !== baselineSlot.blendMode;
                  const hasAsset = Boolean(slot.assetUrl.trim());

                  return (
                    <section
                      key={slotKey}
                      className={cn(
                        'flex flex-col border-2 bg-[var(--spa-surface-bulkhead)] shadow-[3px_3px_0px_#000000]',
                        isSlotDirty
                          ? 'border-[var(--spa-amber)]'
                          : hasAsset
                            ? 'border-[var(--spa-border-cyan)]'
                            : 'border-[var(--spa-border-dim)]'
                      )}
                    >
                      {/* Slot Header */}
                      <div className="px-3 py-2 bg-[var(--spa-bg-deck)] border-b-2 border-[var(--spa-border-dim)] flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-text-primary)] truncate">
                            {meta.label}
                          </h3>
                          <span
                            className={cn(
                              'px-1.5 py-0.5 border font-mono text-[9px] font-bold uppercase tracking-wider shrink-0',
                              hasAsset
                                ? 'border-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)]'
                                : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-muted)]'
                            )}
                          >
                            {hasAsset ? 'ASSET SET' : 'CSS FALLBACK'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1">
                          {meta.targets.map((target) => (
                            <span
                              key={target}
                              className="px-1.5 py-0.5 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] font-mono text-[9px] text-[var(--spa-cyan)]"
                            >
                              {target}
                            </span>
                          ))}
                          <span className="ml-auto font-mono text-[9px] text-[var(--spa-text-muted)]">
                            {slotKey}
                          </span>
                        </div>
                      </div>

                      {/* Slot Body */}
                      <div className="p-3 flex-1 flex flex-col gap-3">
                        <p className="text-[11px] leading-snug text-[var(--spa-text-secondary)]">
                          {meta.description}
                        </p>

                        <TacticalMediaSlot
                          variant="portrait"
                          category="portrait"
                          fit="contain"
                          value={slot.assetUrl}
                          pickerTitle={`Select Asset · ${meta.label}`}
                          tags={['ui-kit', kitDraft.slug, slotKey]}
                          alphaCutout={{
                            enabled: true,
                            defaultMode: 'solid_key',
                            defaultAspect: 'free',
                            maxDim: 1024,
                          }}
                          onChange={(nextUrl) => updateSlot(slotKey, { assetUrl: nextUrl })}
                          onError={(msg) => setError(msg)}
                        />

                        {/* Controls: Opacity Slider + optional 9-slice Inset + Blend Mode */}
                        <div className="pt-1 border-t border-[var(--spa-border-dim)]/70 flex flex-col gap-2.5">
                          <TacticalSliderField
                            label="Opacity"
                            value={slot.opacity}
                            onChange={(next) =>
                              updateSlot(slotKey, {
                                opacity: Math.round(next * 100) / 100,
                              })
                            }
                            min={0.05}
                            max={1.0}
                            step={0.05}
                            accent="cyan"
                            size="sm"
                            dirty={Math.abs(slot.opacity - baselineSlot.opacity) > 0.001}
                          />

                          <div
                            className={cn(
                              'grid gap-2.5',
                              meta.uses9Slice ? 'grid-cols-2' : 'grid-cols-1'
                            )}
                          >
                            {meta.uses9Slice && (
                              <TacticalField
                                label="9-Slice Inset"
                                dirty={slot.sliceInsetPx !== baselineSlot.sliceInsetPx}
                              >
                                <TacticalNumberInput
                                  value={slot.sliceInsetPx}
                                  onCommit={(next) =>
                                    updateSlot(slotKey, { sliceInsetPx: Math.round(next) })
                                  }
                                  min={0}
                                  max={128}
                                  step={1}
                                  integer
                                  unit="px"
                                  size="sm"
                                  showSteppers
                                  dirty={slot.sliceInsetPx !== baselineSlot.sliceInsetPx}
                                  ariaLabel={`${meta.label} 9-slice inset px`}
                                />
                              </TacticalField>
                            )}

                            <TacticalField
                              label="Blend Mode"
                              dirty={slot.blendMode !== baselineSlot.blendMode}
                            >
                              <TacticalSelect
                                size="sm"
                                accent="cyan"
                                value={slot.blendMode}
                                options={BLEND_MODE_OPTIONS}
                                dirty={slot.blendMode !== baselineSlot.blendMode}
                                onValueChange={(next) =>
                                  updateSlot(slotKey, {
                                    blendMode: next as UiKitBlendMode,
                                  })
                                }
                              />
                            </TacticalField>
                          </div>
                        </div>
                      </div>
                    </section>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </ScrollArea>

      {/* Bottom Broadcast Deck Commit Bar */}
      <WorkbenchCommitBar
        dirtyCount={dirtyCount}
        saving={saving}
        invalidReason={kitDraft && !kitDraft.name.trim() ? 'Kit name is required' : null}
        statusMessage={statusMessage}
        errorMessage={error}
        onDismissToast={() => {
          setStatusMessage(null);
          setError(null);
        }}
        canUndo={canUndo}
        onUndo={undo}
        onDiscard={handleDiscard}
        onCommit={() => void handleCommit()}
        commitLabel="COMMIT UI KIT"
        alwaysVisible
        hotkeysDisabled={deleteDialogOpen || cloneOpen}
      />

      {/* Delete Inactive Kit Confirmation Dialog */}
      <AdminConfirmDialog
        open={deleteDialogOpen}
        title="Delete UI Kit Profile?"
        description="This permanently removes the inactive UI kit and its 6 slot mappings from PostgreSQL. Uploaded media files in MinIO remain untouched in the Media Library."
        impactItems={
          kitDraft
            ? [
                { label: 'UI Kit Name', value: kitDraft.name, tone: 'danger' },
                { label: 'Slug', value: kitDraft.slug },
                {
                  label: 'Configured Slots',
                  value: `${configuredSlotCount} / ${UI_KIT_SLOT_KEYS.length}`,
                },
              ]
            : undefined
        }
        confirmLabel="DELETE UI KIT"
        accent="danger"
        busy={deleting}
        onCancel={() => setDeleteDialogOpen(false)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
};
