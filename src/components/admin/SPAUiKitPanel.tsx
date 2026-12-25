// src/components/admin/SPAUiKitPanel.tsx
// Admin Modular UI Kit Manager (6 core asset slots + 6 bounded layout override regions
// shared across Player Cockpit & Admin Workbench).
// Matches SPAAdminDashboard Broadcast Deck conventions with sticky profile bar, TacticalTabBar,
// 6-slot modular grid, 6-region layout grid, Pop-Out Live Tuner trigger, and WorkbenchCommitBar.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Layers,
  Palette,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  UI_KIT_SLOT_KEYS,
  UI_KIT_SLOT_META,
  UI_KIT_UPDATED_EVENT,
  UI_LAYOUT_REGION_KEYS,
  UI_LAYOUT_REGION_META,
  type UiKitBlendMode,
  type UiKitConfig,
  type UiKitSlotConfig,
  type UiKitSlotKey,
  type UiLayoutFieldKey,
  type UiLayoutRegionConfig,
  type UiLayoutRegionKey,
  adminActivateUiKit,
  adminCreateUiKit,
  adminDeleteUiKit,
  adminFetchUiKits,
  adminSaveUiKit,
  cloneElementOverrides,
  cloneLayoutOverrides,
  cloneThemeTokens,
  countAllUiKitDraftDiffs,
  countLayoutOverrideDiffs,
  useUiKitStore,
} from '../../services/uiKitService';
import { useWorkspaceDirty } from '../../config/shellStore';
import { resolveNarrativeMediaUrl } from '../../utils/mediaUrl';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  ChamferButton,
  TacticalTabBar,
  type TacticalTabItem,
  TelemetryWell,
} from '@/components/ui/tactical';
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

type UiKitWorkspaceTab = 'assets' | 'layout';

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
    layoutOverrides: cloneLayoutOverrides(kit.layoutOverrides),
    themeTokens: cloneThemeTokens(kit.themeTokens),
    elementOverrides: cloneElementOverrides(kit.elementOverrides),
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

  count += countLayoutOverrideDiffs(draft.layoutOverrides, baseline.layoutOverrides);
  return count;
}

function countTotalLayoutOverrides(kit: UiKitConfig | null): number {
  if (!kit?.layoutOverrides) return 0;
  let total = 0;
  for (const regionKey of UI_LAYOUT_REGION_KEYS) {
    const reg = kit.layoutOverrides[regionKey];
    if (!reg) continue;
    for (const field of UI_LAYOUT_REGION_META[regionKey].fields) {
      const v = reg[field.key];
      if (typeof v === 'number' && Number.isFinite(v)) total += 1;
    }
  }
  return total;
}

function dispatchUiKitUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(UI_KIT_UPDATED_EVENT));
  }
}

export const SPAUiKitPanel: React.FC = () => {
  const [kits, setKits] = useState<UiKitConfig[]>([]);
  const [selectedKitId, setSelectedKitId] = useState<number | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<UiKitWorkspaceTab>('assets');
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

  const activeKit = useUiKitStore((s) => s.activeKit);
  const liveTunerOpen = useUiKitStore((s) => s.liveTunerOpen);
  const draftLayoutOverrides = useUiKitStore((s) => s.draftLayoutOverrides);
  const draftThemeTokens = useUiKitStore((s) => s.draftThemeTokens);
  const draftElementOverrides = useUiKitStore((s) => s.draftElementOverrides);
  const activeHeaderPlateSlot = useUiKitStore((s) => s.activeKit?.slots?.panel_header_plate);
  const activeHeaderPlateUrl = resolveNarrativeMediaUrl(activeHeaderPlateSlot?.assetUrl);

  const liveTunerDirtyCount = useMemo(
    () =>
      countAllUiKitDraftDiffs(
        activeKit,
        draftLayoutOverrides,
        draftThemeTokens,
        draftElementOverrides
      ),
    [activeKit, draftLayoutOverrides, draftThemeTokens, draftElementOverrides]
  );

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

  // Keep panel in sync when the Pop-Out Live Layout Tuner commits to the active kit
  useEffect(() => {
    const onExternalUpdate = () => {
      if (dirtyCount > 0) return;
      void loadKits(selectedKitId);
    };
    window.addEventListener(UI_KIT_UPDATED_EVENT, onExternalUpdate);
    return () => window.removeEventListener(UI_KIT_UPDATED_EVENT, onExternalUpdate);
  }, [dirtyCount, loadKits, selectedKitId]);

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

  const updateLayoutField = useCallback(
    (regionKey: UiLayoutRegionKey, fieldKey: UiLayoutFieldKey, nextVal: number | undefined) => {
      setKitDraft((prev) => {
        if (!prev) return prev;
        const nextLayouts = cloneLayoutOverrides(prev.layoutOverrides);
        const currentReg: UiLayoutRegionConfig = { ...(nextLayouts[regionKey] ?? {}) };
        if (typeof nextVal === 'number' && Number.isFinite(nextVal)) {
          currentReg[fieldKey] = nextVal;
        } else {
          delete currentReg[fieldKey];
        }
        if (Object.keys(currentReg).length > 0) {
          nextLayouts[regionKey] = currentReg;
        } else {
          delete nextLayouts[regionKey];
        }
        return {
          ...prev,
          layoutOverrides: nextLayouts,
        };
      });
      setStatusMessage(null);
    },
    [setKitDraft]
  );

  const resetLayoutRegion = useCallback(
    (regionKey: UiLayoutRegionKey) => {
      setKitDraft((prev) => {
        if (!prev) return prev;
        const nextLayouts = cloneLayoutOverrides(prev.layoutOverrides);
        delete nextLayouts[regionKey];
        return {
          ...prev,
          layoutOverrides: nextLayouts,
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
        layoutOverrides: cloneLayoutOverrides(kitDraft.layoutOverrides),
        themeTokens: cloneThemeTokens(kitDraft.themeTokens),
        elementOverrides: cloneElementOverrides(kitDraft.elementOverrides),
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

  const totalLayoutOverrides = useMemo(
    () => countTotalLayoutOverrides(kitDraft),
    [kitDraft]
  );

  const tabItems = useMemo<readonly TacticalTabItem<UiKitWorkspaceTab>[]>(
    () => [
      {
        id: 'assets',
        label: 'Modular Assets (6)',
        icon: <Layers className="size-3.5" />,
        accent: 'cyan',
        badge: `${configuredSlotCount}/6`,
      },
      {
        id: 'layout',
        label: 'Layout & Dimensions',
        icon: <SlidersHorizontal className="size-3.5" />,
        accent: 'amber',
        badge: totalLayoutOverrides > 0 ? totalLayoutOverrides : undefined,
      },
    ],
    [configuredSlotCount, totalLayoutOverrides]
  );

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

          <div className="w-[200px] sm:w-[240px] shrink-0">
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
                'spa-input-deck h-8 px-2.5 text-xs font-mono min-w-[130px] max-w-[240px] flex-1',
                savedKit && kitDraft.name.trim() !== savedKit.name.trim() && 'spa-field-dirty'
              )}
            />
          )}
        </div>

        <div className="relative z-10 flex items-center gap-2 shrink-0">
          {/* Pop-Out Live Layout Tuner trigger */}
          <ChamferButton
            variant={liveTunerOpen ? 'primary' : 'telemetry'}
            size="xs"
            onClick={() => useUiKitStore.getState().toggleLiveTuner()}
            className="h-7 shrink-0"
            title="Pop out draggable Live Layout Tuner over Play, Fleet, Barracks, or Comms"
          >
            <SlidersHorizontal className="size-3" />
            <span className="hidden sm:inline">Pop-Out Live Tuner</span>
            <span className="sm:hidden">Tuner</span>
            {liveTunerDirtyCount > 0 && (
              <span
                aria-label={`${liveTunerDirtyCount} unsaved live tuner changes`}
                className="size-1.5 rounded-full bg-[var(--spa-amber-hot)] shadow-[0_0_6px_var(--spa-amber)] shrink-0"
              />
            )}
          </ChamferButton>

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
                      Copy assets &amp; layout from{' '}
                      <strong className="text-[var(--spa-text-primary)]">{kitDraft.name}</strong>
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
                <span className="hidden lg:inline">LIVE ACTIVE</span>
                <span className="lg:hidden">LIVE</span>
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

      {/* Sub-Mode Tab Bar: Modular Assets (6) vs Layout & Dimensions */}
      <div className="shrink-0 px-4 sm:px-5 pt-2 bg-[var(--spa-bg-deck)] border-b border-[var(--spa-border-dim)] flex items-center justify-between gap-3">
        <TacticalTabBar
          items={tabItems}
          value={activeSubTab}
          onChange={setActiveSubTab}
          size="sm"
          className="border-b-0"
        />
        {kitDraft && (
          <span className="hidden sm:inline font-mono text-[10px] uppercase tracking-wider text-[var(--spa-text-muted)] pb-1.5">
            Slug: <code className="text-[var(--spa-text-primary)]">{kitDraft.slug}</code>
          </span>
        )}
      </div>

      {/* Main Scrollable Workspace Body */}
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
          ) : activeSubTab === 'assets' ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] text-[11px] font-mono text-[var(--spa-text-secondary)]">
                <span>
                  Upload transparent or white-backed PNGs —{' '}
                  <strong className="text-[var(--spa-cyan)]">Solid Key</strong> strips backgrounds
                  to RGBA WebP in MinIO and skins Player + Admin live on commit.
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
          ) : (
            /* LAYOUT & DIMENSIONS TAB: 2-column grid of all 6 bounded UI regions */
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] text-[11px] font-mono text-[var(--spa-text-secondary)]">
                <span>
                  Configure bounded per-region dimensions &amp; spacing for{' '}
                  <strong className="text-[var(--spa-amber-hot)]">{kitDraft.name}</strong>. Unset
                  values inherit native responsive CSS defaults. Use{' '}
                  <strong className="text-[var(--spa-cyan)]">Pop-Out Live Tuner</strong> to scrub
                  live over Play, Fleet, or Barracks.
                </span>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5 pb-4">
                {UI_LAYOUT_REGION_KEYS.map((regionKey) => {
                  const meta = UI_LAYOUT_REGION_META[regionKey];
                  const draftReg = kitDraft.layoutOverrides?.[regionKey] ?? {};
                  const savedReg = savedKit?.layoutOverrides?.[regionKey] ?? {};
                  const regionDirtyCount = countLayoutOverrideDiffs(
                    { [regionKey]: draftReg },
                    { [regionKey]: savedReg }
                  );
                  const regionHasOverrides = Object.keys(draftReg).length > 0;

                  return (
                    <section
                      key={regionKey}
                      className={cn(
                        'flex flex-col border-2 bg-[var(--spa-surface-bulkhead)] shadow-[3px_3px_0px_#000000]',
                        regionDirtyCount > 0
                          ? 'border-[var(--spa-amber)]'
                          : regionHasOverrides
                            ? 'border-[var(--spa-border-cyan)]'
                            : 'border-[var(--spa-border-dim)]'
                      )}
                    >
                      <div className="px-3 py-2 bg-[var(--spa-bg-deck)] border-b-2 border-[var(--spa-border-dim)] flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-text-primary)] truncate">
                            {meta.label}
                          </h3>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={cn(
                                'px-1.5 py-0.5 border font-mono text-[9px] font-bold uppercase tracking-wider',
                                regionHasOverrides
                                  ? 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
                                  : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-muted)]'
                              )}
                            >
                              {regionHasOverrides
                                ? `${Object.keys(draftReg).length} OVERRIDE${Object.keys(draftReg).length === 1 ? '' : 'S'}`
                                : 'CSS DEFAULT'}
                            </span>
                            <DeckButton
                              variant="ghost"
                              size="sm"
                              onClick={() => resetLayoutRegion(regionKey)}
                              disabled={!regionHasOverrides}
                              className="h-6 px-2 text-[9.5px]"
                              title={`Reset all ${meta.label} fields to CSS defaults`}
                            >
                              <RotateCcw className="size-2.5" />
                              <span>Reset</span>
                            </DeckButton>
                          </div>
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
                            {regionKey}
                          </span>
                        </div>
                      </div>

                      <div className="p-3 flex-1 flex flex-col gap-3">
                        <p className="text-[11px] leading-snug text-[var(--spa-text-secondary)]">
                          {meta.description}
                        </p>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-[var(--spa-border-dim)]/70">
                          {meta.fields.map((field) => {
                            const rawVal = draftReg[field.key];
                            const isOverridden =
                              typeof rawVal === 'number' && Number.isFinite(rawVal);
                            const displayVal = isOverridden
                              ? (rawVal as number)
                              : field.defaultValue;
                            const savedVal = savedReg[field.key];
                            const savedSet =
                              typeof savedVal === 'number' && Number.isFinite(savedVal);
                            const isFieldDirty =
                              isOverridden !== savedSet ||
                              (isOverridden &&
                                savedSet &&
                                Math.abs((rawVal as number) - (savedVal as number)) > 0.0005);

                            return (
                              <TacticalSliderField
                                key={`${regionKey}-${field.key}`}
                                label={field.label}
                                value={displayVal}
                                onChange={(next) => updateLayoutField(regionKey, field.key, next)}
                                min={field.min}
                                max={field.max}
                                step={field.step}
                                integer={field.integer}
                                unit={field.unit}
                                accent="amber"
                                size="sm"
                                dirty={isFieldDirty}
                                baselineLabel={
                                  isOverridden ? `def ${field.defaultValue}${field.unit}` : 'default'
                                }
                                onUndo={
                                  isOverridden
                                    ? () => updateLayoutField(regionKey, field.key, undefined)
                                    : undefined
                                }
                              />
                            );
                          })}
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
        description="This permanently removes the inactive UI kit, its 6 slot mappings, and its layout overrides from PostgreSQL. Uploaded media files in MinIO remain untouched in the Media Library."
        impactItems={
          kitDraft
            ? [
                { label: 'UI Kit Name', value: kitDraft.name, tone: 'danger' },
                { label: 'Slug', value: kitDraft.slug },
                {
                  label: 'Configured Slots',
                  value: `${configuredSlotCount} / ${UI_KIT_SLOT_KEYS.length}`,
                },
                {
                  label: 'Layout Overrides',
                  value: String(totalLayoutOverrides),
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
