// src/components/admin/pilotCreator/SPAPilotPacksEditor.tsx
// Broadcast Deck Requisition Pack Studio & Dismantle Yield Editor.
// TacticalSegmentedControl mode, live horizontal drop-probability stacked bar + validation,
// TacticalCurrencyInput (exact integer cents), unified WorkbenchCommitBar (Pack + Dismantle Yields),
// and Tier 2 AdminConfirmDialog replacing window.confirm.
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Gift,
  Package,
  Plus,
  Recycle,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useNavigationGuard, useWorkspaceDirty } from '../../../config/shellStore';
import {
  type PilotAdminCatalogResponse,
  type PilotProfile,
  adminGrantPlayerPilotInventory,
  deleteAdminPilotPack,
  saveAdminDismantleYield,
  saveAdminPilotPack,
} from '../../../services/pilotAdminService';
import type {
  PilotDismantleYield,
  PilotPackConfig,
  PilotPackMode,
} from '../../../services/pilotFleetService';
import { RankSymbolIcon } from '../../common/RankSymbolIcon';
import {
  AdminConfirmDialog,
  DeckButton,
  TacticalCurrencyInput,
  TacticalField,
  TacticalNumberInput,
  TacticalSegmentedControl,
  TacticalSelect,
  TacticalSwitchRow,
  UnsavedChangesGuardDialog,
  WorkbenchCommitBar,
  formatCentsToDollars,
  useUndoStack,
} from '@/components/admin/ui';

export interface SPAPilotPacksEditorProps {
  catalog: PilotAdminCatalogResponse;
  onCatalogUpdated: (next: PilotAdminCatalogResponse) => void;
  onNotify: (msg: { kind: 'ok' | 'err'; text: string } | null) => void;
}

const PACK_MODES: ReadonlyArray<{
  value: PilotPackMode;
  label: string;
  hint: string;
}> = [
  {
    value: 'curated',
    label: 'CURATED',
    hint: 'Opening grants every specific pilot listed in this pack.',
  },
  {
    value: 'weighted_random',
    label: 'WEIGHTED RANDOM',
    hint: 'Rolls random pilots by rank weights, with optional guaranteed rank slot.',
  },
  {
    value: 'hybrid',
    label: 'HYBRID',
    hint: 'Grants all listed pilots PLUS random weighted draws.',
  },
];

function clonePack(pc: PilotPackConfig): PilotPackConfig {
  return {
    ...pc,
    packMode: pc.packMode || 'weighted_random',
    rankWeights: { ...(pc.rankWeights ?? {}) },
    guaranteedPilotIds: [...(pc.guaranteedPilotIds ?? [])],
    guaranteedRankSlug: pc.guaranteedRankSlug ?? '',
    guaranteedRankCount: pc.guaranteedRankCount ?? 0,
    guaranteedRankExact: Boolean(pc.guaranteedRankExact),
    priceCents: Math.trunc(pc.priceCents ?? 0),
    isShopListed: Boolean(pc.isShopListed),
    isEnabled: Boolean(pc.isEnabled),
  };
}

function createBlankPackDraft(ranks: PilotAdminCatalogResponse['ranks']): PilotPackConfig {
  const rankWeights: Record<string, number> = {};
  ranks.forEach((r, idx) => {
    rankWeights[r.rankSlug] = idx === 0 ? 60 : idx === 1 ? 25 : idx === 2 ? 10 : idx === 3 ? 5 : 0;
  });
  return {
    packSlug: '',
    displayName: '',
    description: '',
    packMode: 'curated',
    cardsPerPack: 0,
    rankWeights,
    guaranteedPilotIds: [],
    guaranteedRankSlug: '',
    guaranteedRankCount: 0,
    guaranteedRankExact: false,
    tier1Grant: 25,
    tier2Grant: 5,
    tier3Grant: 0,
    priceCents: 0,
    isShopListed: false,
    isEnabled: true,
  };
}

function buildYieldMap(catalog: PilotAdminCatalogResponse): Record<string, PilotDismantleYield> {
  const next: Record<string, PilotDismantleYield> = {};
  for (const r of catalog.ranks) {
    const existing = catalog.dismantleYields?.[r.rankSlug];
    next[r.rankSlug] = existing
      ? { ...existing }
      : { rankSlug: r.rankSlug, tier1Yield: 0, tier2Yield: 0, tier3Yield: 0 };
  }
  return next;
}

function packsEqual(a: PilotPackConfig, b: PilotPackConfig): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function yieldsEqual(a?: PilotDismantleYield, b?: PilotDismantleYield): boolean {
  if (!a || !b) return false;
  return (
    a.tier1Yield === b.tier1Yield &&
    a.tier2Yield === b.tier2Yield &&
    a.tier3Yield === b.tier3Yield
  );
}

type PendingAction =
  | { type: 'select'; pack: PilotPackConfig }
  | { type: 'new' };

export const SPAPilotPacksEditor: React.FC<SPAPilotPacksEditorProps> = ({
  catalog,
  onCatalogUpdated,
  onNotify,
}) => {
  const packConfigs = catalog.packConfigs ?? [];
  const [selectedSlug, setSelectedSlug] = useState<string>(packConfigs[0]?.packSlug ?? '');
  const [isCreatingNew, setIsCreatingNew] = useState<boolean>(packConfigs.length === 0);

  const initialPack = packConfigs[0]
    ? clonePack(packConfigs[0])
    : createBlankPackDraft(catalog.ranks);

  const [packBaseline, setPackBaseline] = useState<PilotPackConfig>(initialPack);
  const packHistory = useUndoStack<PilotPackConfig>(initialPack, 50);
  const draft = packHistory.state;

  const [yieldBaseline, setYieldBaseline] = useState<Record<string, PilotDismantleYield>>(() =>
    buildYieldMap(catalog)
  );
  const [yieldDrafts, setYieldDrafts] = useState<Record<string, PilotDismantleYield>>(() =>
    buildYieldMap(catalog)
  );

  const [busy, setBusy] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState<boolean>(false);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);

  // Pilot picker filters for curated roster
  const [pilotSearch, setPilotSearch] = useState<string>('');
  const [pilotRankFilter, setPilotRankFilter] = useState<string>('all');

  useEffect(() => {
    const fresh = buildYieldMap(catalog);
    setYieldBaseline(fresh);
    setYieldDrafts(fresh);
  }, [catalog.ranks, catalog.dismantleYields]);

  const pilotsById = useMemo(() => {
    const m = new Map<number, PilotProfile>();
    for (const p of catalog.pilots) m.set(p.pilotId, p);
    return m;
  }, [catalog.pilots]);

  const ranksBySlug = useMemo(
    () => new Map(catalog.ranks.map((r) => [r.rankSlug, r])),
    [catalog.ranks]
  );

  const applySelectPack = (pc: PilotPackConfig) => {
    const cloned = clonePack(pc);
    setIsCreatingNew(false);
    setSelectedSlug(cloned.packSlug);
    setPackBaseline(cloned);
    packHistory.reset(cloned);
    setStatusMsg(null);
    setErrorMsg(null);
    onNotify(null);
  };

  const applyStartNewPack = () => {
    const blank = createBlankPackDraft(catalog.ranks);
    setIsCreatingNew(true);
    setSelectedSlug('');
    setPackBaseline(blank);
    packHistory.reset(blank);
    setStatusMsg(null);
    setErrorMsg(null);
    onNotify(null);
  };

  const packDirty = !packsEqual(draft, packBaseline);
  const dirtyYieldSlugs = useMemo(() => {
    return catalog.ranks
      .map((r) => r.rankSlug)
      .filter((slug) => !yieldsEqual(yieldDrafts[slug], yieldBaseline[slug]));
  }, [catalog.ranks, yieldDrafts, yieldBaseline]);

  const dirtyCount = (packDirty ? 1 : 0) + dirtyYieldSlugs.length;

  useWorkspaceDirty('pilot-packs', dirtyCount);
  useNavigationGuard('pilot-packs', () =>
    dirtyCount > 0
      ? `You have ${dirtyCount} unsaved Requisition Pack / Yield change${dirtyCount === 1 ? '' : 's'}.`
      : null
  );

  const requestSelectPack = (pc: PilotPackConfig) => {
    if (!isCreatingNew && selectedSlug === pc.packSlug) return;
    if (packDirty) {
      setPendingAction({ type: 'select', pack: pc });
      return;
    }
    applySelectPack(pc);
  };

  const requestStartNewPack = () => {
    if (isCreatingNew && !packDirty) return;
    if (packDirty) {
      setPendingAction({ type: 'new' });
      return;
    }
    applyStartNewPack();
  };

  const filteredPilots = useMemo(() => {
    const q = pilotSearch.trim().toLowerCase();
    return catalog.pilots
      .filter((p) => {
        if (!p.isEnabled) return false;
        if (pilotRankFilter !== 'all' && p.rankSlug !== pilotRankFilter) return false;
        if (
          q &&
          !p.name.toLowerCase().includes(q) &&
          !p.slug.toLowerCase().includes(q) &&
          !p.callsign.toLowerCase().includes(q) &&
          !p.factionSlug.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const ra = ranksBySlug.get(a.rankSlug)?.rankOrder ?? 0;
        const rb = ranksBySlug.get(b.rankSlug)?.rankOrder ?? 0;
        if (ra !== rb) return rb - ra;
        return a.name.localeCompare(b.name);
      });
  }, [catalog.pilots, pilotSearch, pilotRankFilter, ranksBySlug]);

  const totalWeight = useMemo(
    () => Object.values(draft.rankWeights ?? {}).reduce((sum, w) => sum + Math.max(0, w || 0), 0),
    [draft.rankWeights]
  );

  const showCurated = draft.packMode === 'curated' || draft.packMode === 'hybrid';
  const showRandom = draft.packMode === 'weighted_random' || draft.packMode === 'hybrid';

  // Validation: prevent empty curated roster or zero total random weights
  const validationError = useMemo<string | null>(() => {
    if (packDirty || isCreatingNew) {
      if (!draft.packSlug.trim()) return 'PACK SLUG REQUIRED';
      if (!draft.displayName.trim()) return 'DISPLAY NAME REQUIRED';
      if (showCurated && (draft.guaranteedPilotIds?.length ?? 0) === 0) {
        return 'CURATED ROSTER EMPTY — ADD AT LEAST 1 PILOT';
      }
      if (showRandom && draft.cardsPerPack < 1) {
        return 'RANDOM DRAWS MUST BE >= 1';
      }
      if (showRandom && totalWeight <= 0) {
        return 'TOTAL DROP WEIGHT IS 0 — SET AT LEAST ONE RANK WEIGHT > 0';
      }
    }
    return null;
  }, [
    packDirty,
    isCreatingNew,
    draft.packSlug,
    draft.displayName,
    draft.guaranteedPilotIds,
    draft.cardsPerPack,
    showCurated,
    showRandom,
    totalWeight,
  ]);

  const patchDraft = (patch: Partial<PilotPackConfig>) => {
    packHistory.push((prev) => ({ ...prev, ...patch }));
    setStatusMsg(null);
    setErrorMsg(null);
  };

  const handleModeChange = (mode: PilotPackMode) => {
    packHistory.push((prev) => ({
      ...prev,
      packMode: mode,
      cardsPerPack: mode === 'curated' ? 0 : prev.cardsPerPack < 1 ? 3 : prev.cardsPerPack,
      guaranteedRankSlug: mode === 'curated' ? '' : prev.guaranteedRankSlug,
      guaranteedRankCount: mode === 'curated' ? 0 : prev.guaranteedRankCount,
    }));
  };

  const handleCommitAll = async (): Promise<boolean> => {
    if (validationError || dirtyCount === 0) return false;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    onNotify(null);
    try {
      let latestCatalog = catalog;
      let savedPackSlug = selectedSlug;

      if (packDirty) {
        const payload: PilotPackConfig = {
          ...draft,
          packSlug: draft.packSlug.trim().toLowerCase(),
          displayName: draft.displayName.trim(),
          description: draft.description.trim(),
          priceCents: Math.max(0, Math.trunc(draft.priceCents || 0)),
        };
        const res = await saveAdminPilotPack(payload);
        latestCatalog = res.catalog;
        savedPackSlug = res.packSlug;
      }

      for (const slug of dirtyYieldSlugs) {
        const y = yieldDrafts[slug];
        if (!y) continue;
        const res = await saveAdminDismantleYield(y);
        latestCatalog = res.catalog;
      }

      onCatalogUpdated(latestCatalog);

      if (packDirty) {
        const saved = (latestCatalog.packConfigs ?? []).find((p) => p.packSlug === savedPackSlug);
        if (saved) {
          const cloned = clonePack(saved);
          setIsCreatingNew(false);
          setSelectedSlug(cloned.packSlug);
          setPackBaseline(cloned);
          packHistory.reset(cloned);
        }
      }

      if (dirtyYieldSlugs.length > 0) {
        const freshYields = buildYieldMap(latestCatalog);
        setYieldBaseline(freshYields);
        setYieldDrafts(freshYields);
      }

      const summaryParts: string[] = [];
      if (packDirty) summaryParts.push(`pack "${draft.displayName.trim()}"`);
      if (dirtyYieldSlugs.length > 0) {
        summaryParts.push(`${dirtyYieldSlugs.length} dismantle yield(s)`);
      }
      const msg = `Committed ${summaryParts.join(' & ')}.`;
      setStatusMsg(msg);
      onNotify({ kind: 'ok', text: msg });
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to commit pack changes';
      setErrorMsg(msg);
      onNotify({ kind: 'err', text: msg });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeletePack = async () => {
    if (!draft.packSlug || isCreatingNew) return;
    setBusy(true);
    setErrorMsg(null);
    onNotify(null);
    try {
      const res = await deleteAdminPilotPack(draft.packSlug);
      setConfirmDeleteOpen(false);
      onCatalogUpdated(res.catalog);
      const remaining = res.catalog.packConfigs ?? [];
      if (remaining[0]) {
        applySelectPack(remaining[0]);
      } else {
        applyStartNewPack();
      }
      const msg = `Deleted pack "${draft.packSlug}".`;
      setStatusMsg(msg);
      onNotify({ kind: 'ok', text: msg });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to delete pack';
      setErrorMsg(msg);
      onNotify({ kind: 'err', text: msg });
    } finally {
      setBusy(false);
    }
  };

  const handleGrantPackToSelf = async (packSlug: string, qty = 1) => {
    setBusy(true);
    setErrorMsg(null);
    onNotify(null);
    try {
      const res = await adminGrantPlayerPilotInventory({
        packGrants: [{ packSlug, delta: qty }],
      });
      const nowQty = res.inventory.packs?.[packSlug] ?? 0;
      const msg = `Granted +${qty} "${packSlug}" to your account (x${nowQty} unopened in Barracks).`;
      setStatusMsg(msg);
      onNotify({ kind: 'ok', text: msg });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to grant pack';
      setErrorMsg(msg);
      onNotify({ kind: 'err', text: msg });
    } finally {
      setBusy(false);
    }
  };

  const activeModeMeta = PACK_MODES.find((m) => m.value === draft.packMode) ?? PACK_MODES[0];

  return (
    <div className="flex flex-col flex-1 min-h-0 gap-3">
      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-4 pr-0.5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* LEFT: Configured Packs Roster */}
          <div className="lg:col-span-4 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-3 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
              <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-[var(--spa-amber-hot)]">
                <Package className="size-4" />
                <span>[PACKS ({packConfigs.length})]</span>
              </div>
              <DeckButton size="sm" variant="primary" onClick={requestStartNewPack}>
                <Plus className="size-3.5" />
                <span>New Pack</span>
              </DeckButton>
            </div>

            <div className="flex flex-col gap-2 max-h-[540px] overflow-y-auto pr-1">
              {packConfigs.map((pc) => {
                const active = !isCreatingNew && selectedSlug === pc.packSlug;
                const modeLabel =
                  pc.packMode === 'curated'
                    ? `CURATED (${pc.guaranteedPilotIds?.length ?? 0})`
                    : pc.packMode === 'hybrid'
                    ? `HYBRID (${pc.guaranteedPilotIds?.length ?? 0}+${pc.cardsPerPack})`
                    : `RANDOM (${pc.cardsPerPack})`;
                return (
                  <div
                    key={pc.packSlug}
                    role="button"
                    tabIndex={0}
                    onClick={() => requestSelectPack(pc)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        requestSelectPack(pc);
                      }
                    }}
                    className={cn(
                      'rounded-none border-2 p-2.5 cursor-pointer spa-snap flex flex-col gap-1.5',
                      active
                        ? 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-text-primary)]'
                        : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)]'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-xs text-[var(--spa-text-primary)] truncate">
                        {pc.displayName}
                      </span>
                      <span
                        className={cn(
                          'px-1.5 py-0.5 rounded-none font-mono text-[9px] font-bold uppercase shrink-0',
                          pc.packMode === 'curated'
                            ? 'bg-[var(--spa-emerald)] text-[#06070a]'
                            : pc.packMode === 'hybrid'
                            ? 'bg-[var(--spa-magenta)] text-[#06070a]'
                            : 'bg-[var(--spa-cyan)] text-[#06070a]'
                        )}
                      >
                        {modeLabel}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[var(--spa-text-muted)]">
                      <span className="truncate">{pc.packSlug}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {pc.guaranteedRankSlug && pc.guaranteedRankCount > 0 && (
                          <span className="text-[var(--spa-amber-hot)] font-bold">
                            ★{pc.guaranteedRankCount} {pc.guaranteedRankSlug}
                            {pc.guaranteedRankExact ? '' : '+'}
                          </span>
                        )}
                        {!pc.isEnabled && (
                          <span className="px-1 bg-[var(--spa-danger)] text-[#06070a] font-bold text-[9px]">
                            OFF
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-1.5 pt-1.5 border-t border-[var(--spa-border-dim)]">
                      <span className="text-[10px] font-mono text-[var(--spa-amber-hot)] spa-tabular font-bold">
                        {pc.priceCents > 0
                          ? `$${formatCentsToDollars(pc.priceCents)}`
                          : 'REWARD / GRANT'}
                      </span>
                      <DeckButton
                        size="sm"
                        variant="emerald"
                        disabled={busy}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleGrantPackToSelf(pc.packSlug, 1);
                        }}
                      >
                        <Gift className="size-3" />
                        <span>+1 to Me</span>
                      </DeckButton>
                    </div>
                  </div>
                );
              })}
              {packConfigs.length === 0 && (
                <div className="py-8 text-center font-mono text-xs text-[var(--spa-text-muted)]">
                  No requisition packs yet. Click New Pack to create one.
                </div>
              )}
            </div>
          </div>

          {/* RIGHT: Pack Config Editor */}
          <div className="lg:col-span-8 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-3">
              <div>
                <div className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)]">
                  {isCreatingNew
                    ? 'Create New Requisition Pack'
                    : `Edit Pack: ${draft.displayName}`}
                </div>
                <div className="font-sans text-xs text-[var(--spa-text-secondary)] mt-0.5">
                  Configure curated fixed rosters, random rank-weighted drops with guaranteed rank floors, or both.
                </div>
              </div>
              {!isCreatingNew && draft.packSlug && (
                <div className="flex flex-wrap items-center gap-2">
                  <DeckButton
                    size="sm"
                    variant="emerald"
                    disabled={busy}
                    onClick={() => void handleGrantPackToSelf(draft.packSlug, 1)}
                  >
                    <Gift className="size-3.5" />
                    <span>Grant +1 to Me</span>
                  </DeckButton>
                  <DeckButton
                    size="sm"
                    variant="danger"
                    disabled={busy}
                    onClick={() => setConfirmDeleteOpen(true)}
                  >
                    <Trash2 className="size-3.5" />
                    <span>Delete</span>
                  </DeckButton>
                </div>
              )}
            </div>

            {/* Core Identity */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <TacticalField
                label="Pack Slug (Unique ID)"
                dirty={draft.packSlug !== packBaseline.packSlug}
                locked={!isCreatingNew}
                lockedReason="Pack slug is immutable after creation"
              >
                <input
                  type="text"
                  value={draft.packSlug}
                  disabled={!isCreatingNew}
                  onChange={(e) =>
                    patchDraft({
                      packSlug: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '_'),
                    })
                  }
                  placeholder="e.g. starter_squad_pack"
                  className="spa-input-deck h-8 w-full px-2 font-mono text-xs disabled:opacity-50"
                />
              </TacticalField>

              <TacticalField
                label="Display Name"
                dirty={draft.displayName !== packBaseline.displayName}
                onUndo={() => patchDraft({ displayName: packBaseline.displayName })}
              >
                <input
                  type="text"
                  value={draft.displayName}
                  onChange={(e) => patchDraft({ displayName: e.target.value })}
                  placeholder="e.g. Vanguard Starter Pack"
                  className="spa-input-deck h-8 w-full px-2 font-sans text-xs font-semibold"
                />
              </TacticalField>

              <TacticalField
                label="Description"
                dirty={draft.description !== packBaseline.description}
                onUndo={() => patchDraft({ description: packBaseline.description })}
                className="sm:col-span-2"
              >
                <textarea
                  rows={2}
                  value={draft.description}
                  onChange={(e) => patchDraft({ description: e.target.value })}
                  placeholder="Shown to players in Barracks Unopened Packs & Shop."
                  className="spa-input-deck w-full p-2 font-sans text-xs resize-y"
                />
              </TacticalField>
            </div>

            {/* Pack Mode TacticalSegmentedControl */}
            <TacticalField
              label="Pack Distribution Mode"
              dirty={draft.packMode !== packBaseline.packMode}
              onUndo={() => patchDraft({ packMode: packBaseline.packMode })}
              hint={activeModeMeta.hint}
            >
              <TacticalSegmentedControl
                value={draft.packMode}
                onValueChange={handleModeChange}
                options={PACK_MODES.map((m) => ({
                  value: m.value,
                  label: m.label,
                  title: m.hint,
                }))}
                accent="amber"
                size="md"
                fullWidth
                ariaLabel="Pack Distribution Mode"
              />
            </TacticalField>

            {/* CURATED ROSTER BUILDER */}
            {showCurated && (
              <div
                className={cn(
                  'rounded-none border-2 bg-[var(--spa-surface-well)] p-3 flex flex-col gap-3',
                  (draft.guaranteedPilotIds?.length ?? 0) === 0
                    ? 'border-[var(--spa-danger)]'
                    : 'border-[var(--spa-emerald)]/60'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--spa-emerald)]">
                    [GUARANTEED CURATED PILOTS: {draft.guaranteedPilotIds?.length ?? 0}]
                  </span>
                  {(draft.guaranteedPilotIds?.length ?? 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => patchDraft({ guaranteedPilotIds: [] })}
                      className="font-mono text-[10px] font-bold uppercase text-[var(--spa-text-muted)] hover:text-[var(--spa-danger)] cursor-pointer"
                    >
                      [CLEAR ALL]
                    </button>
                  )}
                </div>

                {/* Selected pilot chips */}
                <div className="flex flex-wrap gap-1.5 min-h-[36px] p-2 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-obsidian)]">
                  {(draft.guaranteedPilotIds ?? []).length === 0 ? (
                    <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--spa-danger)]">
                      <AlertTriangle className="size-3.5 shrink-0" />
                      <span>
                        Curated roster is empty. Click pilots below to include at least 1 pilot.
                      </span>
                    </span>
                  ) : (
                    (draft.guaranteedPilotIds ?? []).map((pid, idx) => {
                      const p = pilotsById.get(pid);
                      const rk = p ? ranksBySlug.get(p.rankSlug) : undefined;
                      return (
                        <span
                          key={`${pid}-${idx}`}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-none border-2 border-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)] font-mono text-[11px] font-bold text-[var(--spa-text-primary)]"
                        >
                          <RankSymbolIcon
                            symbolKey={rk?.symbolKey}
                            rankSlug={p?.rankSlug ?? 'ensign'}
                            primaryColor={rk?.accentColor || undefined}
                            secondaryColor={rk?.accentColorSecondary || undefined}
                            size={11}
                          />
                          <span>{p ? p.name : `#${pid}`}</span>
                          <button
                            type="button"
                            onClick={() =>
                              patchDraft({
                                guaranteedPilotIds: (draft.guaranteedPilotIds ?? []).filter(
                                  (_, i) => i !== idx
                                ),
                              })
                            }
                            aria-label="Remove pilot from pack"
                            className="text-[var(--spa-emerald)] hover:text-[var(--spa-danger)] cursor-pointer"
                          >
                            <X className="size-3" />
                          </button>
                        </span>
                      );
                    })
                  )}
                </div>

                {/* Pilot picker */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="size-3.5 text-[var(--spa-text-muted)] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={pilotSearch}
                      onChange={(e) => setPilotSearch(e.target.value)}
                      placeholder="Filter pilots to add..."
                      className="spa-input-deck h-7 w-full pl-7 pr-2 font-mono text-[11px]"
                    />
                  </div>
                  <div className="w-44">
                    <TacticalSelect
                      compact
                      ariaLabel="Filter pilots by rank"
                      value={pilotRankFilter}
                      onValueChange={setPilotRankFilter}
                      options={[
                        { value: 'all', label: 'All Ranks' },
                        ...catalog.ranks.map((r) => ({
                          value: r.rankSlug,
                          label: r.displayName,
                          colorDot: r.accentColor || undefined,
                        })),
                      ]}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5 max-h-[210px] overflow-y-auto pr-1">
                  {filteredPilots.map((p) => {
                    const rk = ranksBySlug.get(p.rankSlug);
                    const countInPack = (draft.guaranteedPilotIds ?? []).filter(
                      (id) => id === p.pilotId
                    ).length;
                    return (
                      <button
                        key={p.pilotId}
                        type="button"
                        onClick={() =>
                          patchDraft({
                            guaranteedPilotIds: [...(draft.guaranteedPilotIds ?? []), p.pilotId],
                          })
                        }
                        className={cn(
                          'h-7 px-2 rounded-none border-2 text-left font-mono text-[11px] flex items-center justify-between gap-2 spa-snap cursor-pointer',
                          countInPack > 0
                            ? 'border-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-text-primary)]'
                            : 'border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-cyan)] hover:text-[var(--spa-text-primary)]'
                        )}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <RankSymbolIcon
                            symbolKey={rk?.symbolKey}
                            rankSlug={p.rankSlug}
                            primaryColor={rk?.accentColor || undefined}
                            secondaryColor={rk?.accentColorSecondary || undefined}
                            size={12}
                          />
                          <span className="truncate font-semibold">{p.name}</span>
                        </div>
                        <span className="font-mono text-[10px] font-bold text-[var(--spa-emerald)] shrink-0">
                          {countInPack > 0 ? `×${countInPack} +` : '+ ADD'}
                        </span>
                      </button>
                    );
                  })}
                  {filteredPilots.length === 0 && (
                    <div className="col-span-full py-4 text-center font-mono text-xs text-[var(--spa-text-muted)]">
                      No enabled pilots match this filter.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* WEIGHTED RANDOM + GUARANTEED RANK SLOT + LIVE STACKED DROP BAR */}
            {showRandom && (
              <div
                className={cn(
                  'rounded-none border-2 bg-[var(--spa-surface-well)] p-3 flex flex-col gap-3',
                  totalWeight <= 0 ? 'border-[var(--spa-danger)]' : 'border-[var(--spa-cyan)]/60'
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--spa-cyan)] flex items-center gap-1.5">
                    <Sparkles className="size-3.5" />
                    <span>[RANDOM WEIGHTED PULLS &amp; GUARANTEED RANK FLOOR]</span>
                  </span>
                  <div className="w-40">
                    <TacticalNumberInput
                      value={draft.cardsPerPack}
                      min={1}
                      max={20}
                      integer
                      unit="DRAWS"
                      size="sm"
                      ariaLabel="Random Draws Per Pack"
                      onCommit={(cardsPerPack) => patchDraft({ cardsPerPack })}
                    />
                  </div>
                </div>

                {/* Live Horizontal Drop-Probability Stacked Bar */}
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between font-mono text-[9px] uppercase text-[var(--spa-text-muted)]">
                    <span>[LIVE DROP PROBABILITY DISTRIBUTION]</span>
                    <span
                      className={cn(
                        'font-bold spa-tabular',
                        totalWeight <= 0 ? 'text-[var(--spa-danger)]' : 'text-[var(--spa-cyan)]'
                      )}
                    >
                      TOTAL WEIGHT: {totalWeight}
                    </span>
                  </div>
                  {totalWeight <= 0 ? (
                    <div className="h-5 px-2 flex items-center gap-1.5 rounded-none border-2 border-[var(--spa-danger)] bg-[var(--spa-danger-dim)] font-mono text-[10px] font-bold text-[var(--spa-danger)]">
                      <AlertTriangle className="size-3 shrink-0" />
                      <span>ZERO TOTAL WEIGHT — SET AT LEAST ONE RANK WEIGHT ABOVE 0</span>
                    </div>
                  ) : (
                    <div className="h-5 w-full flex rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-obsidian)] overflow-hidden">
                      {catalog.ranks.map((r) => {
                        const w = Math.max(0, draft.rankWeights?.[r.rankSlug] ?? 0);
                        if (w <= 0) return null;
                        const pct = (w / totalWeight) * 100;
                        return (
                          <div
                            key={r.rankSlug}
                            title={`${r.displayName}: ${pct.toFixed(1)}% (weight ${w})`}
                            style={{
                              width: `${pct}%`,
                              backgroundColor: r.accentColor || '#00e5ff',
                            }}
                            className="h-full flex items-center justify-center overflow-hidden border-r border-[#06070a] last:border-r-0"
                          >
                            {pct >= 9 && (
                              <span className="font-mono text-[9px] font-bold text-[#06070a] truncate px-1 spa-tabular">
                                {r.abbreviation} {Math.round(pct)}%
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Guaranteed Rank Slot */}
                <div className="rounded-none border-2 border-[var(--spa-amber)]/50 bg-[var(--spa-bg-deck)] p-2.5 grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                  <TacticalField label="Guaranteed Rank Slot">
                    <TacticalSelect
                      compact
                      accent="amber"
                      ariaLabel="Guaranteed rank slot"
                      value={draft.guaranteedRankSlug || '__none__'}
                      onValueChange={(val) => {
                        const slug = val === '__none__' ? '' : val;
                        patchDraft({
                          guaranteedRankSlug: slug,
                          guaranteedRankCount: slug ? Math.max(1, draft.guaranteedRankCount || 1) : 0,
                        });
                      }}
                      options={[
                        { value: '__none__', label: 'None (Pure Weights)' },
                        ...catalog.ranks.map((r) => ({
                          value: r.rankSlug,
                          label: r.displayName,
                          badge: r.abbreviation,
                          colorDot: r.accentColor || undefined,
                        })),
                      ]}
                    />
                  </TacticalField>

                  <TacticalField label="Guaranteed Slots" locked={!draft.guaranteedRankSlug}>
                    <TacticalNumberInput
                      value={draft.guaranteedRankCount}
                      min={0}
                      max={Math.max(1, draft.cardsPerPack)}
                      integer
                      disabled={!draft.guaranteedRankSlug}
                      size="sm"
                      ariaLabel="Guaranteed Slots"
                      onCommit={(guaranteedRankCount) => patchDraft({ guaranteedRankCount })}
                    />
                  </TacticalField>

                  <TacticalSwitchRow
                    label={draft.guaranteedRankExact ? 'Exact Rank Only' : 'At Least Rank (≥)'}
                    checked={Boolean(draft.guaranteedRankExact)}
                    onCheckedChange={(guaranteedRankExact) => patchDraft({ guaranteedRankExact })}
                    size="sm"
                    accent="amber"
                    onLabel="EXACT"
                    offLabel="MIN ≥"
                    disabled={!draft.guaranteedRankSlug}
                  />
                </div>

                {/* Per-Rank Drop Weights */}
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
                  {catalog.ranks.map((r) => {
                    const w = draft.rankWeights?.[r.rankSlug] ?? 0;
                    const pct = totalWeight > 0 ? ((w / totalWeight) * 100).toFixed(1) : '0.0';
                    return (
                      <div
                        key={r.rankSlug}
                        className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] p-2 flex flex-col gap-1.5"
                      >
                        <div className="flex items-center justify-between gap-1 font-mono text-[10px]">
                          <span className="inline-flex items-center gap-1 text-[var(--spa-text-primary)] font-bold">
                            <RankSymbolIcon
                              symbolKey={r.symbolKey}
                              rankSlug={r.rankSlug}
                              primaryColor={r.accentColor || undefined}
                              secondaryColor={r.accentColorSecondary || undefined}
                              size={11}
                            />
                            {r.abbreviation}
                          </span>
                          <span className="text-[var(--spa-cyan)] font-bold spa-tabular">
                            {pct}%
                          </span>
                        </div>
                        <TacticalNumberInput
                          value={w}
                          min={0}
                          integer
                          size="sm"
                          ariaLabel={`${r.displayName} drop weight`}
                          onCommit={(val) =>
                            patchDraft({
                              rankWeights: { ...(draft.rankWeights ?? {}), [r.rankSlug]: val },
                            })
                          }
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Crafting Grants & Exact Integer-Cents Shop Price */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t-2 border-[var(--spa-border-dim)]">
              <TacticalField
                label="Bonus T1 Scrap"
                dirty={draft.tier1Grant !== packBaseline.tier1Grant}
                onUndo={() => patchDraft({ tier1Grant: packBaseline.tier1Grant })}
              >
                <TacticalNumberInput
                  value={draft.tier1Grant}
                  min={0}
                  integer
                  unit="T1"
                  size="sm"
                  onCommit={(tier1Grant) => patchDraft({ tier1Grant })}
                  ariaLabel="Bonus T1 Scrap"
                />
              </TacticalField>

              <TacticalField
                label="Bonus T2 Cores"
                dirty={draft.tier2Grant !== packBaseline.tier2Grant}
                onUndo={() => patchDraft({ tier2Grant: packBaseline.tier2Grant })}
              >
                <TacticalNumberInput
                  value={draft.tier2Grant}
                  min={0}
                  integer
                  unit="T2"
                  size="sm"
                  onCommit={(tier2Grant) => patchDraft({ tier2Grant })}
                  ariaLabel="Bonus T2 Cores"
                />
              </TacticalField>

              <TacticalField
                label="Bonus T3 Relics"
                dirty={draft.tier3Grant !== packBaseline.tier3Grant}
                onUndo={() => patchDraft({ tier3Grant: packBaseline.tier3Grant })}
              >
                <TacticalNumberInput
                  value={draft.tier3Grant}
                  min={0}
                  integer
                  unit="T3"
                  size="sm"
                  onCommit={(tier3Grant) => patchDraft({ tier3Grant })}
                  ariaLabel="Bonus T3 Relics"
                />
              </TacticalField>

              <TacticalField
                label="Shop Price"
                dirty={draft.priceCents !== packBaseline.priceCents}
                onUndo={() => patchDraft({ priceCents: packBaseline.priceCents })}
              >
                <TacticalCurrencyInput
                  valueCents={draft.priceCents}
                  onCommitCents={(priceCents) => patchDraft({ priceCents })}
                  minCents={0}
                  size="sm"
                  ariaLabel="Pack Shop Price in Space Bucks"
                />
              </TacticalField>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <TacticalSwitchRow
                label="Pack Enabled"
                description="Can be granted & opened in Barracks"
                checked={draft.isEnabled}
                onCheckedChange={(isEnabled) => patchDraft({ isEnabled })}
                size="sm"
                accent="emerald"
                dirty={draft.isEnabled !== packBaseline.isEnabled}
                baselineChecked={packBaseline.isEnabled}
                onUndo={() => patchDraft({ isEnabled: packBaseline.isEnabled })}
              />
              <TacticalSwitchRow
                label="Shop Catalog Listed"
                description="Visible for direct Space Bucks purchase"
                checked={Boolean(draft.isShopListed)}
                onCheckedChange={(isShopListed) => patchDraft({ isShopListed })}
                size="sm"
                accent="amber"
                dirty={Boolean(draft.isShopListed) !== Boolean(packBaseline.isShopListed)}
                baselineChecked={Boolean(packBaseline.isShopListed)}
                onUndo={() => patchDraft({ isShopListed: Boolean(packBaseline.isShopListed) })}
              />
            </div>
          </div>
        </div>

        {/* BOTTOM: Per-Rank Duplicate Dismantle Yields (Unified into WorkbenchCommitBar) */}
        <div className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-3.5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
            <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-[var(--spa-cyan)]">
              <Recycle className="size-4" />
              <span>[DUPLICATE DISMANTLE YIELDS (PER EXCESS COPY)]</span>
            </div>
            <span className="font-mono text-[10px] uppercase text-[var(--spa-text-muted)]">
              SAVED WITH COMMIT BAR (CTRL+S)
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {catalog.ranks.map((r) => {
              const yd = yieldDrafts[r.rankSlug] ?? {
                rankSlug: r.rankSlug,
                tier1Yield: 0,
                tier2Yield: 0,
                tier3Yield: 0,
              };
              const baseYd = yieldBaseline[r.rankSlug];
              const isYieldDirty = !yieldsEqual(yd, baseYd);

              return (
                <div
                  key={r.rankSlug}
                  className={cn(
                    'rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-2.5 flex flex-col gap-2',
                    isYieldDirty && 'spa-field-dirty'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-[var(--spa-text-primary)]">
                      <RankSymbolIcon
                        symbolKey={r.symbolKey}
                        rankSlug={r.rankSlug}
                        primaryColor={r.accentColor || undefined}
                        secondaryColor={r.accentColorSecondary || undefined}
                        size={13}
                      />
                      {r.displayName}
                    </span>
                    {isYieldDirty && (
                      <span className="px-1.5 py-0.5 bg-[var(--spa-amber)] text-[#06070a] font-mono text-[9px] font-bold uppercase">
                        [MODIFIED]
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['tier1Yield', 'tier2Yield', 'tier3Yield'] as const).map((field, i) => (
                      <TacticalNumberInput
                        key={field}
                        value={yd[field]}
                        min={0}
                        integer
                        unit={`T${i + 1}`}
                        size="sm"
                        ariaLabel={`${r.displayName} Tier ${i + 1} dismantle yield`}
                        onCommit={(val) =>
                          setYieldDrafts((prev) => ({
                            ...prev,
                            [r.rankSlug]: {
                              ...yd,
                              [field]: val,
                            },
                          }))
                        }
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Unified Bottom Chyron Commit Bar */}
      <WorkbenchCommitBar
        dirtyCount={dirtyCount}
        saving={busy}
        invalidReason={validationError}
        statusMessage={statusMsg}
        errorMessage={errorMsg}
        onDismissToast={() => {
          setStatusMsg(null);
          setErrorMsg(null);
        }}
        canUndo={packHistory.canUndo}
        onUndo={packHistory.undo}
        onDiscard={() => {
          packHistory.reset(packBaseline);
          setYieldDrafts(yieldBaseline);
        }}
        onCommit={() => void handleCommitAll()}
        hotkeysDisabled={confirmDeleteOpen || pendingAction !== null}
      />

      {/* Tier 2 Pack Delete Confirmation */}
      <AdminConfirmDialog
        open={confirmDeleteOpen}
        title="Delete Requisition Pack"
        description={`Permanently delete requisition pack "${draft.displayName}" from PostgreSQL?`}
        accent="danger"
        confirmLabel="Delete Pack"
        busy={busy}
        impactItems={[
          { label: 'Pack Slug', value: draft.packSlug, tone: 'danger' },
          { label: 'Distribution Mode', value: draft.packMode.toUpperCase() },
          {
            label: 'Shop Price',
            value:
              draft.priceCents > 0
                ? `$${formatCentsToDollars(draft.priceCents)}`
                : 'Reward / Grant',
            tone: 'amber',
          },
          {
            label: 'Shop Listed',
            value: draft.isShopListed ? 'YES (LIVE IN SHOP)' : 'NO',
            tone: draft.isShopListed ? 'danger' : 'default',
          },
        ]}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => void handleConfirmDeletePack()}
      />

      {/* Unsaved Pack Switch Guard */}
      <UnsavedChangesGuardDialog
        open={pendingAction !== null}
        title="Unsaved Pack Changes"
        description={`You have unsaved edits on "${draft.displayName || 'New Pack'}". Save before switching?`}
        saving={busy}
        canSave={!validationError}
        onCancel={() => setPendingAction(null)}
        onDiscardAndContinue={() => {
          const act = pendingAction;
          setPendingAction(null);
          if (act?.type === 'select') applySelectPack(act.pack);
          else if (act?.type === 'new') applyStartNewPack();
        }}
        onSaveAndContinue={async () => {
          const act = pendingAction;
          const ok = await handleCommitAll();
          if (ok) {
            setPendingAction(null);
            if (act?.type === 'select') applySelectPack(act.pack);
            else if (act?.type === 'new') applyStartNewPack();
          }
        }}
      />
    </div>
  );
};
