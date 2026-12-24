// src/components/admin/SPAPilotPacksEditor.tsx
// Admin Requisition Pack Studio & Dismantle Yield Editor.
// Supports Curated (fixed roster), Weighted Random (with optional guaranteed rank/rarity slot),
// and Hybrid packs, plus 1-click self-grants for instant Barracks testing.
import React, { useEffect, useMemo, useState } from 'react';
import {
  Gift,
  Package,
  Plus,
  Recycle,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { TacticalSelect } from '@/components/ui/tactical';
import {
  type PilotAdminCatalogResponse,
  type PilotProfile,
  adminGrantPlayerPilotInventory,
  deleteAdminPilotPack,
  saveAdminDismantleYield,
  saveAdminPilotPack,
} from '../../services/pilotAdminService';
import type {
  PilotDismantleYield,
  PilotPackConfig,
  PilotPackMode,
} from '../../services/pilotFleetService';
import { RankSymbolIcon } from '../common/RankSymbolIcon';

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
    label: 'Curated Roster',
    hint: 'Opening grants every specific pilot listed in this pack.',
  },
  {
    value: 'weighted_random',
    label: 'Weighted Random',
    hint: 'Rolls random pilots by rank weights, with optional guaranteed rank slot.',
  },
  {
    value: 'hybrid',
    label: 'Hybrid (Curated + Random)',
    hint: 'Grants all listed pilots PLUS random weighted draws.',
  },
];

function createBlankPackDraft(): PilotPackConfig {
  return {
    packSlug: '',
    displayName: '',
    description: '',
    packMode: 'curated',
    cardsPerPack: 0,
    rankWeights: { ensign: 60, lieutenant: 25, commander: 10, captain: 5 },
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

function formatCents(cents: number): string {
  const safe = Math.max(0, Math.round(cents || 0));
  return `$${(safe / 100).toFixed(2)}`;
}

export const SPAPilotPacksEditor: React.FC<SPAPilotPacksEditorProps> = ({
  catalog,
  onCatalogUpdated,
  onNotify,
}) => {
  const packConfigs = catalog.packConfigs ?? [];
  const [selectedSlug, setSelectedSlug] = useState<string>(packConfigs[0]?.packSlug ?? '');
  const [isCreatingNew, setIsCreatingNew] = useState<boolean>(packConfigs.length === 0);
  const [draft, setDraft] = useState<PilotPackConfig>(() =>
    packConfigs[0] ? { ...packConfigs[0] } : createBlankPackDraft()
  );
  const [priceDollarsText, setPriceDollarsText] = useState<string>(() =>
    ((packConfigs[0]?.priceCents ?? 0) / 100).toFixed(2)
  );
  const [busy, setBusy] = useState<boolean>(false);

  // Pilot picker filters for curated roster
  const [pilotSearch, setPilotSearch] = useState<string>('');
  const [pilotRankFilter, setPilotRankFilter] = useState<string>('all');

  // Local dismantle yield drafts keyed by rankSlug
  const [yieldDrafts, setYieldDrafts] = useState<Record<string, PilotDismantleYield>>({});

  useEffect(() => {
    const next: Record<string, PilotDismantleYield> = {};
    for (const r of catalog.ranks) {
      const existing = catalog.dismantleYields?.[r.rankSlug];
      next[r.rankSlug] = existing
        ? { ...existing }
        : { rankSlug: r.rankSlug, tier1Yield: 0, tier2Yield: 0, tier3Yield: 0 };
    }
    setYieldDrafts(next);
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

  const selectPack = (pc: PilotPackConfig) => {
    setIsCreatingNew(false);
    setSelectedSlug(pc.packSlug);
    setDraft({
      ...pc,
      packMode: pc.packMode || 'weighted_random',
      rankWeights: { ...(pc.rankWeights ?? {}) },
      guaranteedPilotIds: [...(pc.guaranteedPilotIds ?? [])],
      guaranteedRankSlug: pc.guaranteedRankSlug ?? '',
      guaranteedRankCount: pc.guaranteedRankCount ?? 0,
      guaranteedRankExact: Boolean(pc.guaranteedRankExact),
      priceCents: pc.priceCents ?? 0,
      isShopListed: Boolean(pc.isShopListed),
    });
    setPriceDollarsText(((pc.priceCents ?? 0) / 100).toFixed(2));
    onNotify(null);
  };

  const startNewPack = () => {
    setIsCreatingNew(true);
    setSelectedSlug('');
    const blank = createBlankPackDraft();
    setDraft(blank);
    setPriceDollarsText('0.00');
    onNotify(null);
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

  const handleModeChange = (mode: PilotPackMode) => {
    setDraft((prev) => ({
      ...prev,
      packMode: mode,
      cardsPerPack:
        mode === 'curated' ? 0 : prev.cardsPerPack < 1 ? 3 : prev.cardsPerPack,
      guaranteedRankSlug: mode === 'curated' ? '' : prev.guaranteedRankSlug,
      guaranteedRankCount: mode === 'curated' ? 0 : prev.guaranteedRankCount,
    }));
  };

  const handleAddGuaranteedPilot = (pilotId: number) => {
    setDraft((prev) => ({
      ...prev,
      guaranteedPilotIds: [...(prev.guaranteedPilotIds ?? []), pilotId],
    }));
  };

  const handleRemoveGuaranteedPilotAt = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      guaranteedPilotIds: (prev.guaranteedPilotIds ?? []).filter((_, i) => i !== idx),
    }));
  };

  const handleSavePack = async () => {
    const parsedDollars = Number.parseFloat(priceDollarsText || '0');
    const safePriceCents = Number.isFinite(parsedDollars)
      ? Math.max(0, Math.round(parsedDollars * 100))
      : 0;

    const payload: PilotPackConfig = {
      ...draft,
      packSlug: draft.packSlug.trim().toLowerCase(),
      displayName: draft.displayName.trim(),
      description: draft.description.trim(),
      priceCents: safePriceCents,
    };

    setBusy(true);
    onNotify(null);
    try {
      const res = await saveAdminPilotPack(payload);
      onCatalogUpdated(res.catalog);
      const saved = (res.catalog.packConfigs ?? []).find((p) => p.packSlug === res.packSlug);
      if (saved) selectPack(saved);
      onNotify({ kind: 'ok', text: `Saved pack "${payload.displayName}" (${res.packSlug}).` });
    } catch (err) {
      onNotify({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to save pack' });
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePack = async () => {
    if (!draft.packSlug || isCreatingNew) return;
    if (!window.confirm(`Delete requisition pack "${draft.displayName}" (${draft.packSlug})?`)) {
      return;
    }
    setBusy(true);
    onNotify(null);
    try {
      const res = await deleteAdminPilotPack(draft.packSlug);
      onCatalogUpdated(res.catalog);
      const remaining = res.catalog.packConfigs ?? [];
      if (remaining[0]) {
        selectPack(remaining[0]);
      } else {
        startNewPack();
      }
      onNotify({ kind: 'ok', text: `Deleted pack "${draft.packSlug}".` });
    } catch (err) {
      onNotify({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to delete pack' });
    } finally {
      setBusy(false);
    }
  };

  const handleGrantPackToSelf = async (packSlug: string, qty = 1) => {
    setBusy(true);
    onNotify(null);
    try {
      const res = await adminGrantPlayerPilotInventory({
        packGrants: [{ packSlug, delta: qty }],
      });
      const nowQty = res.inventory.packs?.[packSlug] ?? 0;
      onNotify({
        kind: 'ok',
        text: `Granted +${qty} "${packSlug}" to your account (you now have x${nowQty} unopened in Barracks).`,
      });
    } catch (err) {
      onNotify({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to grant pack' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveYield = async (rankSlug: string) => {
    const y = yieldDrafts[rankSlug];
    if (!y) return;
    setBusy(true);
    onNotify(null);
    try {
      const res = await saveAdminDismantleYield(y);
      onCatalogUpdated(res.catalog);
      onNotify({ kind: 'ok', text: `Updated dismantle yields for ${rankSlug}.` });
    } catch (err) {
      onNotify({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to save yield' });
    } finally {
      setBusy(false);
    }
  };

  const showCurated = draft.packMode === 'curated' || draft.packMode === 'hybrid';
  const showRandom = draft.packMode === 'weighted_random' || draft.packMode === 'hybrid';

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT: Configured Packs Roster */}
        <div className="lg:col-span-4 rounded-lg border border-slate-800 bg-slate-900/60 p-3.5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-300">
              <Package className="size-4" />
              <span>Requisition Packs ({packConfigs.length})</span>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={startNewPack}
              className="h-7 px-2.5 text-xs font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer"
            >
              <Plus className="size-3.5 mr-1" />
              New Pack
            </Button>
          </div>

          <div className="flex flex-col gap-2 max-h-[540px] overflow-y-auto pr-1">
            {packConfigs.map((pc) => {
              const active = !isCreatingNew && selectedSlug === pc.packSlug;
              const modeLabel =
                pc.packMode === 'curated'
                  ? `Curated (${pc.guaranteedPilotIds?.length ?? 0})`
                  : pc.packMode === 'hybrid'
                  ? `Hybrid (${pc.guaranteedPilotIds?.length ?? 0}+${pc.cardsPerPack})`
                  : `Random (${pc.cardsPerPack})`;
              return (
                <div
                  key={pc.packSlug}
                  onClick={() => selectPack(pc)}
                  className={`rounded-md border p-2.5 cursor-pointer transition flex flex-col gap-1.5 ${
                    active
                      ? 'border-amber-400 bg-amber-500/12 text-amber-100'
                      : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-xs truncate">{pc.displayName}</span>
                    <Badge
                      variant="outline"
                      className={
                        pc.packMode === 'curated'
                          ? 'text-[10px] border-emerald-500/50 text-emerald-300 shrink-0'
                          : pc.packMode === 'hybrid'
                          ? 'text-[10px] border-purple-500/50 text-purple-300 shrink-0'
                          : 'text-[10px] border-cyan-500/50 text-cyan-300 shrink-0'
                      }
                    >
                      {modeLabel}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
                    <span className="truncate">{pc.packSlug}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {pc.guaranteedRankSlug && pc.guaranteedRankCount > 0 && (
                        <span className="text-amber-300">
                          ★{pc.guaranteedRankCount} {pc.guaranteedRankSlug}
                          {pc.guaranteedRankExact ? '' : '+'}
                        </span>
                      )}
                      {!pc.isEnabled && <span className="text-rose-400">OFF</span>}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-white/5">
                    <span className="text-[10px] font-mono text-slate-500">
                      {pc.priceCents > 0 ? formatCents(pc.priceCents) : 'Reward / Grant'}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleGrantPackToSelf(pc.packSlug, 1);
                      }}
                      className="h-6 px-2 text-[10px] font-mono border-emerald-500/45 text-emerald-300 hover:bg-emerald-950/50 cursor-pointer"
                    >
                      <Gift className="size-3 mr-1" />
                      +1 to Me
                    </Button>
                  </div>
                </div>
              );
            })}
            {packConfigs.length === 0 && (
              <div className="py-8 text-center text-xs text-slate-500">
                No requisition packs yet. Click New Pack to create one.
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: Pack Config Editor */}
        <div className="lg:col-span-8 rounded-lg border border-slate-800 bg-slate-900/60 p-4 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div>
              <div className="text-sm font-semibold text-cyan-300">
                {isCreatingNew ? 'Create New Requisition Pack' : `Edit Pack: ${draft.displayName}`}
              </div>
              <div className="text-xs text-slate-400 mt-0.5">
                Configure curated fixed rosters, random rank-weighted drops with guaranteed rank floors, or both.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!isCreatingNew && draft.packSlug && (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void handleGrantPackToSelf(draft.packSlug, 1)}
                    className="h-8 px-2.5 text-xs font-semibold border-emerald-500/50 text-emerald-200 hover:bg-emerald-950/40 cursor-pointer"
                  >
                    <Gift className="size-3.5 mr-1" />
                    Grant +1 to Me
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={busy}
                    onClick={() => void handleDeletePack()}
                    className="h-8 px-2.5 text-xs font-semibold cursor-pointer"
                  >
                    <Trash2 className="size-3.5 mr-1" />
                    Delete
                  </Button>
                </>
              )}
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => void handleSavePack()}
                className="h-8 px-3.5 text-xs font-semibold bg-emerald-500 text-slate-950 hover:bg-emerald-400 cursor-pointer"
              >
                <Save className="size-3.5 mr-1.5" />
                Save Pack
              </Button>
            </div>
          </div>

          {/* Core Identity */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <Label className="text-xs text-slate-300">Pack Slug (unique ID)</Label>
              <Input
                value={draft.packSlug}
                disabled={!isCreatingNew}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    packSlug: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '_'),
                  })
                }
                placeholder="e.g. starter_squad_pack"
                className="h-8 text-xs font-mono bg-slate-950 border-slate-700"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-xs text-slate-300">Display Name</Label>
              <Input
                value={draft.displayName}
                onChange={(e) => setDraft({ ...draft, displayName: e.target.value })}
                placeholder="e.g. Vanguard Starter Pack"
                className="h-8 text-xs bg-slate-950 border-slate-700"
              />
            </div>
            <div className="sm:col-span-2 flex flex-col gap-1">
              <Label className="text-xs text-slate-300">Description</Label>
              <Textarea
                rows={2}
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                placeholder="Shown to players in Barracks Unopened Packs & Shop."
                className="text-xs bg-slate-950 border-slate-700"
              />
            </div>
          </div>

          {/* Pack Mode Selector */}
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-slate-300">Pack Distribution Mode</Label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {PACK_MODES.map((m) => {
                const active = draft.packMode === m.value;
                return (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => handleModeChange(m.value)}
                    className={`rounded-md border p-2.5 text-left transition cursor-pointer ${
                      active
                        ? 'border-amber-400 bg-amber-500/15 text-amber-100'
                        : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="text-xs font-semibold">{m.label}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">{m.hint}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* CURATED ROSTER BUILDER */}
          {showCurated && (
            <div className="rounded-md border border-emerald-500/35 bg-emerald-950/15 p-3.5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-emerald-300">
                  Guaranteed Curated Pilots ({draft.guaranteedPilotIds?.length ?? 0} selected)
                </div>
                {(draft.guaranteedPilotIds?.length ?? 0) > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setDraft({ ...draft, guaranteedPilotIds: [] })}
                    className="h-6 px-2 text-[11px] text-slate-400 hover:text-rose-300 cursor-pointer"
                  >
                    Clear All
                  </Button>
                )}
              </div>

              {/* Selected pilot chips */}
              <div className="flex flex-wrap gap-1.5 min-h-[32px] p-2 rounded border border-slate-800 bg-slate-950/75">
                {(draft.guaranteedPilotIds ?? []).length === 0 ? (
                  <span className="text-xs text-slate-500">
                    Click pilots below to include them in this pack. Opening the pack grants every listed pilot.
                  </span>
                ) : (
                  (draft.guaranteedPilotIds ?? []).map((pid, idx) => {
                    const p = pilotsById.get(pid);
                    const rk = p ? ranksBySlug.get(p.rankSlug) : undefined;
                    return (
                      <span
                        key={`${pid}-${idx}`}
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-emerald-500/45 bg-emerald-950/50 text-xs text-emerald-100"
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
                          onClick={() => handleRemoveGuaranteedPilotAt(idx)}
                          aria-label="Remove pilot from pack"
                          className="text-emerald-300/70 hover:text-rose-300 cursor-pointer"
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
                  <Search className="size-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={pilotSearch}
                    onChange={(e) => setPilotSearch(e.target.value)}
                    placeholder="Filter pilots to add..."
                    className="h-7 pl-8 text-xs bg-slate-950 border-slate-700"
                  />
                </div>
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
                  className="w-40"
                />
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
                      onClick={() => handleAddGuaranteedPilot(p.pilotId)}
                      className={`px-2.5 py-1.5 rounded border text-left text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                        countInPack > 0
                          ? 'border-emerald-400/70 bg-emerald-950/35 text-emerald-100'
                          : 'border-slate-800 bg-slate-950/80 text-slate-200 hover:border-cyan-400/60'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <RankSymbolIcon
                          symbolKey={rk?.symbolKey}
                          rankSlug={p.rankSlug}
                          primaryColor={rk?.accentColor || undefined}
                          secondaryColor={rk?.accentColorSecondary || undefined}
                          size={12}
                        />
                        <span className="truncate font-medium">{p.name}</span>
                      </div>
                      <span className="font-mono text-[10px] text-emerald-300 shrink-0">
                        {countInPack > 0 ? `x${countInPack} +` : '+ Add'}
                      </span>
                    </button>
                  );
                })}
                {filteredPilots.length === 0 && (
                  <div className="col-span-full py-4 text-center text-xs text-slate-500">
                    No enabled pilots match this filter.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* WEIGHTED RANDOM + GUARANTEED RANK SLOT */}
          {showRandom && (
            <div className="rounded-md border border-cyan-500/35 bg-cyan-950/10 p-3.5 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-cyan-300 flex items-center gap-1.5">
                  <Sparkles className="size-3.5" />
                  Random Weighted Pulls &amp; Guaranteed Rank Floor
                </div>
                <div className="flex items-center gap-2">
                  <Label className="text-xs text-slate-300">Random Draws / Pack</Label>
                  <Input
                    type="number"
                    min={1}
                    max={20}
                    value={draft.cardsPerPack}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        cardsPerPack: Math.max(0, Math.min(20, parseInt(e.target.value || '0', 10) || 0)),
                      })
                    }
                    className="h-7 w-20 text-xs font-mono bg-slate-950 border-slate-700"
                  />
                </div>
              </div>

              {/* Guaranteed Rank Slot */}
              <div className="rounded border border-amber-500/30 bg-amber-950/15 p-2.5 grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                <div className="flex flex-col gap-1">
                  <Label className="text-[11px] text-amber-200">Guaranteed Rank / Rarity Slot</Label>
                  <TacticalSelect
                    compact
                    accent="amber"
                    ariaLabel="Guaranteed rank slot"
                    value={draft.guaranteedRankSlug || '__none__'}
                    onValueChange={(val) => {
                      const slug = val === '__none__' ? '' : val;
                      setDraft({
                        ...draft,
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
                </div>

                <div className="flex flex-col gap-1">
                  <Label className="text-[11px] text-amber-200">Guaranteed Slots</Label>
                  <Input
                    type="number"
                    min={0}
                    max={Math.max(1, draft.cardsPerPack)}
                    disabled={!draft.guaranteedRankSlug}
                    value={draft.guaranteedRankCount}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        guaranteedRankCount: Math.max(
                          0,
                          Math.min(draft.cardsPerPack || 20, parseInt(e.target.value || '0', 10) || 0)
                        ),
                      })
                    }
                    className="h-7 text-xs font-mono bg-slate-950 border-slate-700"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs text-amber-100 h-7 cursor-pointer">
                  <Switch
                    disabled={!draft.guaranteedRankSlug}
                    checked={Boolean(draft.guaranteedRankExact)}
                    onCheckedChange={(v) => setDraft({ ...draft, guaranteedRankExact: v })}
                  />
                  <span>{draft.guaranteedRankExact ? 'Exact Rank Only' : 'At Least Rank (≥)'}</span>
                </label>
              </div>

              {/* Per-Rank Drop Weights */}
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
                {catalog.ranks.map((r) => {
                  const w = draft.rankWeights?.[r.rankSlug] ?? 0;
                  const pct = totalWeight > 0 ? ((w / totalWeight) * 100).toFixed(1) : '0.0';
                  return (
                    <div
                      key={r.rankSlug}
                      className="rounded border border-slate-800 bg-slate-950/75 p-2 flex flex-col gap-1"
                    >
                      <div className="flex items-center justify-between gap-1 text-[10px] font-mono">
                        <span className="inline-flex items-center gap-1 text-slate-200 font-semibold">
                          <RankSymbolIcon
                            symbolKey={r.symbolKey}
                            rankSlug={r.rankSlug}
                            primaryColor={r.accentColor || undefined}
                            secondaryColor={r.accentColorSecondary || undefined}
                            size={11}
                          />
                          {r.abbreviation}
                        </span>
                        <span className="text-cyan-300">{pct}%</span>
                      </div>
                      <Input
                        type="number"
                        min={0}
                        value={w}
                        onChange={(e) => {
                          const val = Math.max(0, parseInt(e.target.value || '0', 10) || 0);
                          setDraft({
                            ...draft,
                            rankWeights: { ...(draft.rankWeights ?? {}), [r.rankSlug]: val },
                          });
                        }}
                        className="h-7 text-xs font-mono bg-slate-900 border-slate-700"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Crafting Grants, Price (Integer Cents) & Visibility */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 border-t border-slate-800">
            <div className="flex flex-col gap-1">
              <Label className="text-[11px] text-slate-400">Bonus T1 Scrap</Label>
              <Input
                type="number"
                min={0}
                value={draft.tier1Grant}
                onChange={(e) =>
                  setDraft({ ...draft, tier1Grant: Math.max(0, parseInt(e.target.value || '0', 10) || 0) })
                }
                className="h-8 text-xs font-mono bg-slate-950 border-slate-700"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[11px] text-cyan-300">Bonus T2 Cores</Label>
              <Input
                type="number"
                min={0}
                value={draft.tier2Grant}
                onChange={(e) =>
                  setDraft({ ...draft, tier2Grant: Math.max(0, parseInt(e.target.value || '0', 10) || 0) })
                }
                className="h-8 text-xs font-mono bg-slate-950 border-slate-700"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[11px] text-purple-300">Bonus T3 Relics</Label>
              <Input
                type="number"
                min={0}
                value={draft.tier3Grant}
                onChange={(e) =>
                  setDraft({ ...draft, tier3Grant: Math.max(0, parseInt(e.target.value || '0', 10) || 0) })
                }
                className="h-8 text-xs font-mono bg-slate-950 border-slate-700"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[11px] text-amber-300">Shop Price (USD → cents)</Label>
              <Input
                type="number"
                step="0.01"
                min={0}
                value={priceDollarsText}
                onChange={(e) => setPriceDollarsText(e.target.value)}
                className="h-8 text-xs font-mono bg-slate-950 border-slate-700"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-1">
            <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
              <Switch
                checked={draft.isEnabled}
                onCheckedChange={(v) => setDraft({ ...draft, isEnabled: v })}
              />
              <span>Pack Enabled (can be granted &amp; opened)</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
              <Switch
                checked={Boolean(draft.isShopListed)}
                onCheckedChange={(v) => setDraft({ ...draft, isShopListed: v })}
              />
              <span>Show in Barracks Shop Catalog</span>
            </label>
          </div>
        </div>
      </div>

      {/* BOTTOM: Per-Rank Duplicate Dismantle Yields */}
      <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-4 flex flex-col gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-cyan-300 border-b border-slate-800 pb-2">
          <Recycle className="size-4" />
          <span>Duplicate Dismantle Yields (Per Excess Copy)</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {catalog.ranks.map((r) => {
            const yd = yieldDrafts[r.rankSlug] ?? {
              rankSlug: r.rankSlug,
              tier1Yield: 0,
              tier2Yield: 0,
              tier3Yield: 0,
            };
            return (
              <div
                key={r.rankSlug}
                className="rounded border border-slate-800 bg-slate-950/70 p-2.5 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                    <RankSymbolIcon
                      symbolKey={r.symbolKey}
                      rankSlug={r.rankSlug}
                      primaryColor={r.accentColor || undefined}
                      secondaryColor={r.accentColorSecondary || undefined}
                      size={13}
                    />
                    {r.displayName}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void handleSaveYield(r.rankSlug)}
                    className="h-6 px-2 text-[10px] border-cyan-500/45 text-cyan-200 hover:bg-cyan-950/50 cursor-pointer"
                  >
                    Save
                  </Button>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['tier1Yield', 'tier2Yield', 'tier3Yield'] as const).map((field, i) => (
                    <div key={field} className="flex flex-col gap-0.5">
                      <span className="text-[10px] font-mono text-slate-400">T{i + 1}</span>
                      <Input
                        type="number"
                        min={0}
                        value={yd[field]}
                        onChange={(e) =>
                          setYieldDrafts((prev) => ({
                            ...prev,
                            [r.rankSlug]: {
                              ...yd,
                              [field]: Math.max(0, parseInt(e.target.value || '0', 10) || 0),
                            },
                          }))
                        }
                        className="h-7 text-xs font-mono bg-slate-900 border-slate-700"
                      />
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
