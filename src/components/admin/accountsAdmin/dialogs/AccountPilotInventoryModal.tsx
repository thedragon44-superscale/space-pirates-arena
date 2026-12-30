// src/components/admin/accountsAdmin/dialogs/AccountPilotInventoryModal.tsx
// Toonami Broadcast Deck Accounts Admin dialog for inspecting & granting player Pilots,
// Requisition Packs, and Crafting Stock. Uses flex-1 min-h-0 panes, unified DeckIconButton
// -1/+1/+5 steppers, zero-default crafting deltas with old -> new preview, clearable search,
// Grant All Enabled Pilots confirmation, and explicit Done footer.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Gift,
  Minus,
  Package,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { TacticalFrame, TacticalTabBar, type TacticalTabItem } from '@/components/ui/tactical';
import {
  type AdminPilotInventoryGrantRequest,
  type PilotAdminCatalogResponse,
  adminGrantPlayerPilotInventory,
  fetchAdminPilotCatalog,
  fetchAdminPlayerPilotInventory,
} from '../../../../services/pilotAdminService';
import type { PlayerPilotInventory } from '../../../../services/pilotFleetService';
import type { PlayerProfile } from '../../../../services/walletService';
import { RankSymbolIcon } from '../../../common/RankSymbolIcon';
import { cn } from '@/lib/utils';
import {
  AdminConfirmDialog,
  DeckButton,
  DeckIconButton,
  TacticalField,
  TacticalNumberInput,
  TacticalSelect,
  TacticalSwitchRow,
} from '../../ui';

export interface AccountPilotInventoryModalProps {
  target: PlayerProfile | null;
  onClose: () => void;
}

type ModalTab = 'packs' | 'pilots' | 'resources';

export const AccountPilotInventoryModal: React.FC<AccountPilotInventoryModalProps> = ({
  target,
  onClose,
}) => {
  const [tab, setTab] = useState<ModalTab>('packs');
  const [catalog, setCatalog] = useState<PilotAdminCatalogResponse | null>(null);
  const [inventory, setInventory] = useState<PlayerPilotInventory | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [confirmGrantAllOpen, setConfirmGrantAllOpen] = useState<boolean>(false);

  // Pilot list filters
  const [pilotSearch, setPilotSearch] = useState<string>('');
  const [rankFilter, setRankFilter] = useState<string>('all');
  const [ownedOnly, setOwnedOnly] = useState<boolean>(false);

  // Zero-default crafting stock deltas
  const [t1Delta, setT1Delta] = useState<number>(0);
  const [t2Delta, setT2Delta] = useState<number>(0);
  const [t3Delta, setT3Delta] = useState<number>(0);

  const loadSeqRef = useRef<number>(0);
  const grantSeqRef = useRef<number>(0);
  const activePlayerIdRef = useRef<number | null>(null);

  const loadData = useCallback(async (playerId: number) => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setBanner(null);
    try {
      const [cat, inv] = await Promise.all([
        fetchAdminPilotCatalog(),
        fetchAdminPlayerPilotInventory(playerId),
      ]);
      if (loadSeqRef.current !== seq || activePlayerIdRef.current !== playerId) return;
      setCatalog(cat);
      setInventory(inv);
    } catch (err) {
      if (loadSeqRef.current !== seq || activePlayerIdRef.current !== playerId) return;
      setBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to load player pilot inventory',
      });
    } finally {
      if (loadSeqRef.current === seq) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    activePlayerIdRef.current = target?.playerId ?? null;
    if (target) {
      setTab('packs');
      setPilotSearch('');
      setRankFilter('all');
      setOwnedOnly(false);
      setT1Delta(0);
      setT2Delta(0);
      setT3Delta(0);
      setConfirmGrantAllOpen(false);
      setBusy(false);
      grantSeqRef.current++;
      void loadData(target.playerId);
    } else {
      loadSeqRef.current++;
      grantSeqRef.current++;
      setLoading(false);
      setBusy(false);
      setInventory(null);
      setBanner(null);
      setConfirmGrantAllOpen(false);
    }
    return () => {
      activePlayerIdRef.current = null;
      loadSeqRef.current++;
      grantSeqRef.current++;
    };
  }, [target, loadData]);

  const ranksBySlug = useMemo(
    () => new Map((catalog?.ranks ?? []).map((r) => [r.rankSlug, r])),
    [catalog]
  );

  const slottedSet = useMemo(() => new Set(inventory?.slottedPilotIds ?? []), [inventory]);

  const applyGrant = async (req: AdminPilotInventoryGrantRequest, successText: string) => {
    if (!target) return;
    const playerId = target.playerId;
    const seq = ++grantSeqRef.current;
    setBusy(true);
    setBanner(null);
    try {
      const res = await adminGrantPlayerPilotInventory({ ...req, playerId });
      if (grantSeqRef.current !== seq || activePlayerIdRef.current !== playerId) return;
      setInventory(res.inventory);
      setBanner({ kind: 'ok', text: successText });
    } catch (err) {
      if (grantSeqRef.current !== seq || activePlayerIdRef.current !== playerId) return;
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : 'Grant failed' });
    } finally {
      if (grantSeqRef.current === seq) {
        setBusy(false);
      }
    }
  };

  const filteredPilots = useMemo(() => {
    if (!catalog) return [];
    const q = pilotSearch.trim().toLowerCase();
    return catalog.pilots
      .filter((p) => {
        if (rankFilter !== 'all' && p.rankSlug !== rankFilter) return false;
        const owned = inventory?.ownedCounts?.[String(p.pilotId)] ?? 0;
        if (ownedOnly && owned < 1) return false;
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
  }, [catalog, inventory, pilotSearch, rankFilter, ownedOnly, ranksBySlug]);

  const enabledPilotCount = useMemo(
    () => (catalog?.pilots ?? []).filter((p) => p.isEnabled).length,
    [catalog]
  );

  const totalOwnedUnique = Object.values(inventory?.ownedCounts ?? {}).filter((c) => c > 0).length;
  const totalPacks = Object.values(inventory?.packs ?? {}).reduce((a, b) => a + b, 0);
  const packList = catalog?.packConfigs ?? inventory?.packConfigs ?? [];

  const curT1 = inventory?.resources.tier1 ?? 0;
  const curT2 = inventory?.resources.tier2 ?? 0;
  const curT3 = inventory?.resources.tier3 ?? 0;
  const nextT1 = Math.max(0, curT1 + t1Delta);
  const nextT2 = Math.max(0, curT2 + t2Delta);
  const nextT3 = Math.max(0, curT3 + t3Delta);
  const hasResourceDelta = t1Delta !== 0 || t2Delta !== 0 || t3Delta !== 0;

  const modalTabItems = useMemo<TacticalTabItem<ModalTab>[]>(
    () => [
      { id: 'packs', label: 'Packs', icon: <Package className="size-3.5" />, badge: totalPacks, accent: 'amber' },
      { id: 'pilots', label: 'Pilots', icon: <Users className="size-3.5" />, badge: totalOwnedUnique, accent: 'emerald' },
      { id: 'resources', label: 'Crafting Stock', icon: <Sparkles className="size-3.5" />, accent: 'cyan' },
    ],
    [totalPacks, totalOwnedUnique]
  );

  return (
    <>
      <Dialog open={Boolean(target)} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="sm:max-w-3xl w-[95vw] h-[86vh] max-h-[86vh] p-0 border-0 bg-transparent shadow-none flex flex-col overflow-hidden">
          <TacticalFrame
            variant="bulkhead"
            chamfer="md"
            accent="cyan"
            className="w-full h-full flex flex-col overflow-hidden shadow-[4px_4px_0px_#000000]"
            contentClassName="p-5 gap-3 flex flex-col min-h-0 flex-1 overflow-hidden"
          >
            <DialogHeader className="shrink-0 border-b-2 border-[var(--spa-border-dim)] pb-3 pr-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <DialogTitle className="font-display text-base font-bold uppercase tracking-[0.08em] text-[var(--spa-cyan)] flex items-center gap-2">
                    <Gift className="size-4 text-[var(--spa-amber-hot)]" />
                    <span>
                      Pilots &amp; Packs — {target?.username} (#{target?.playerId})
                    </span>
                  </DialogTitle>
                  <DialogDescription className="text-xs font-mono text-[var(--spa-text-secondary)] spa-tabular mt-0.5">
                    Owned Pilots: <strong className="text-[var(--spa-emerald)]">{totalOwnedUnique}</strong> ·
                    Unopened Packs: <strong className="text-[var(--spa-amber-hot)]">{totalPacks}</strong> ·
                    T1: <strong className="text-[var(--spa-text-primary)]">{curT1}</strong> ·
                    T2: <strong className="text-[var(--spa-cyan)]">{curT2}</strong> ·
                    T3: <strong className="text-[var(--spa-magenta)]">{curT3}</strong>
                  </DialogDescription>
                </div>
                {target && (
                  <DeckButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={loading || busy}
                    onClick={() => void loadData(target.playerId)}
                  >
                    <RefreshCw className={cn('size-3', loading && 'animate-spin')} />
                    <span>Refresh</span>
                  </DeckButton>
                )}
              </div>
            </DialogHeader>

            {banner && (
              <div
                className={cn(
                  'shrink-0 px-3 py-2 rounded-none border-2 text-xs font-mono flex items-center justify-between gap-2',
                  banner.kind === 'ok'
                    ? 'border-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)]'
                    : 'border-[var(--spa-danger)] bg-[var(--spa-danger-dim)] text-[var(--spa-danger)]'
                )}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {banner.kind === 'ok' ? (
                    <Check className="size-3.5 shrink-0" />
                  ) : (
                    <AlertTriangle className="size-3.5 shrink-0" />
                  )}
                  <span className="truncate">{banner.text}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setBanner(null)}
                  className="opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            )}

            {/* Sub-tabs */}
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)]">
              <TacticalTabBar items={modalTabItems} value={tab} onChange={setTab} size="sm" />

              {tab === 'pilots' && (
                <div className="pb-1.5">
                  <DeckButton
                    type="button"
                    size="sm"
                    variant="amber"
                    disabled={busy || loading}
                    onClick={() => setConfirmGrantAllOpen(true)}
                  >
                    <Sparkles className="size-3" />
                    <span>Grant All Enabled Pilots</span>
                  </DeckButton>
                </div>
              )}
            </div>

            {loading && !inventory ? (
              <div className="flex-1 flex items-center justify-center font-mono text-xs text-[var(--spa-text-secondary)]">
                Loading inventory...
              </div>
            ) : (
              <div className="flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden">
                {/* PACKS TAB */}
                {tab === 'packs' && (
                  <div className="flex-1 min-h-0 overflow-y-auto pr-1 flex flex-col gap-2">
                    {packList.map((pc) => {
                      const qty = inventory?.packs?.[pc.packSlug] ?? 0;
                      const modeSummary =
                        pc.packMode === 'curated'
                          ? `Curated · ${pc.guaranteedPilotIds?.length ?? 0} fixed pilots`
                          : pc.packMode === 'hybrid'
                          ? `Hybrid · ${pc.guaranteedPilotIds?.length ?? 0} fixed + ${pc.cardsPerPack} random`
                          : `Random · ${pc.cardsPerPack} pilots`;
                      return (
                        <div
                          key={pc.packSlug}
                          className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-3 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-bold text-[var(--spa-amber-hot)] truncate">
                                {pc.displayName}
                              </span>
                              <span
                                className={cn(
                                  'px-1.5 py-0.5 border font-mono text-[10px] font-bold spa-tabular',
                                  qty > 0
                                    ? 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
                                    : 'border-[var(--spa-border-dim)] text-[var(--spa-text-muted)]'
                                )}
                              >
                                OWNED: x{qty}
                              </span>
                              {!pc.isEnabled && (
                                <span className="px-1.5 py-0.5 border border-[var(--spa-danger)] bg-[var(--spa-danger-dim)] font-mono text-[9px] font-bold uppercase text-[var(--spa-danger)]">
                                  DISABLED
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-mono text-[var(--spa-text-secondary)] mt-0.5">
                              {pc.packSlug} · {modeSummary}
                              {pc.guaranteedRankSlug && pc.guaranteedRankCount > 0
                                ? ` · Guaranteed ${pc.guaranteedRankCount}x ${pc.guaranteedRankSlug}${pc.guaranteedRankExact ? '' : '+'}`
                                : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <DeckIconButton
                              type="button"
                              size="sm"
                              variant="danger"
                              disabled={busy || qty < 1}
                              ariaLabel={`Remove 1 ${pc.displayName}`}
                              title="Remove 1 pack"
                              onClick={() =>
                                void applyGrant(
                                  { packGrants: [{ packSlug: pc.packSlug, delta: -1 }] },
                                  `Removed 1x ${pc.displayName} from ${target?.username}.`
                                )
                              }
                            >
                              <Minus className="size-3.5" />
                            </DeckIconButton>
                            <DeckIconButton
                              type="button"
                              size="sm"
                              variant="primary"
                              disabled={busy}
                              ariaLabel={`Grant +1 ${pc.displayName}`}
                              title="Grant +1 pack"
                              onClick={() =>
                                void applyGrant(
                                  { packGrants: [{ packSlug: pc.packSlug, delta: 1 }] },
                                  `Granted +1 ${pc.displayName} to ${target?.username}.`
                                )
                              }
                              className="w-auto px-2 font-mono text-[10px] font-bold"
                            >
                              <Plus className="size-3" />
                              <span>1</span>
                            </DeckIconButton>
                            <DeckIconButton
                              type="button"
                              size="sm"
                              variant="secondary"
                              disabled={busy}
                              ariaLabel={`Grant +5 ${pc.displayName}`}
                              title="Grant +5 packs"
                              onClick={() =>
                                void applyGrant(
                                  { packGrants: [{ packSlug: pc.packSlug, delta: 5 }] },
                                  `Granted +5 ${pc.displayName} to ${target?.username}.`
                                )
                              }
                              className="w-auto px-2 font-mono text-[10px] font-bold"
                            >
                              +5
                            </DeckIconButton>
                          </div>
                        </div>
                      );
                    })}
                    {packList.length === 0 && (
                      <div className="py-10 text-center font-mono text-xs text-[var(--spa-text-muted)]">
                        No requisition packs configured yet.
                      </div>
                    )}
                  </div>
                )}

                {/* PILOTS TAB */}
                {tab === 'pilots' && (
                  <>
                    <div className="shrink-0 flex flex-wrap items-center gap-2">
                      <div className="relative flex-1 min-w-[180px]">
                        <Search className="size-3.5 text-[var(--spa-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={pilotSearch}
                          onChange={(e) => setPilotSearch(e.target.value)}
                          placeholder="Search pilot name, callsign, slug..."
                          className="spa-input-deck h-8 w-full pl-8 pr-7 font-mono text-xs"
                        />
                        {pilotSearch && (
                          <button
                            type="button"
                            aria-label="Clear pilot search"
                            onClick={() => setPilotSearch('')}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] cursor-pointer"
                          >
                            <X className="size-3.5" />
                          </button>
                        )}
                      </div>
                      <div className="w-44">
                        <TacticalSelect
                          size="md"
                          accent="cyan"
                          ariaLabel="Filter pilots by rank"
                          value={rankFilter}
                          onValueChange={setRankFilter}
                          options={[
                            { value: 'all', label: 'All Ranks' },
                            ...(catalog?.ranks ?? []).map((r) => ({
                              value: r.rankSlug,
                              label: r.displayName,
                              colorDot: r.accentColor || undefined,
                            })),
                          ]}
                        />
                      </div>
                      <TacticalSwitchRow
                        label="Owned Only"
                        size="sm"
                        accent="emerald"
                        checked={ownedOnly}
                        onCheckedChange={setOwnedOnly}
                      />
                    </div>

                    <div className="flex-1 min-h-0 overflow-y-auto pr-1 flex flex-col gap-1.5">
                      {filteredPilots.map((p) => {
                        const rk = ranksBySlug.get(p.rankSlug);
                        const owned = inventory?.ownedCounts?.[String(p.pilotId)] ?? 0;
                        const isSlotted = slottedSet.has(p.pilotId);
                        return (
                          <div
                            key={p.pilotId}
                            className={cn(
                              'rounded-none border-2 px-3 py-2 flex flex-wrap items-center justify-between gap-2',
                              owned > 0
                                ? 'border-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)]'
                                : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)]'
                            )}
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <RankSymbolIcon
                                symbolKey={rk?.symbolKey}
                                rankSlug={p.rankSlug}
                                primaryColor={rk?.accentColor || undefined}
                                secondaryColor={rk?.accentColorSecondary || undefined}
                                size={15}
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--spa-text-primary)]">
                                  <span className="truncate">{p.name}</span>
                                  <span className="font-mono text-[10px] text-[var(--spa-amber-hot)] shrink-0">
                                    {rk?.abbreviation ?? p.rankSlug}
                                  </span>
                                  {p.isStarter && (
                                    <span className="px-1 py-0.5 border border-[var(--spa-cyan)] font-mono text-[9px] font-bold text-[var(--spa-cyan)]">
                                      STARTER
                                    </span>
                                  )}
                                  {isSlotted && (
                                    <span className="px-1 py-0.5 border border-[var(--spa-amber)] font-mono text-[9px] font-bold text-[var(--spa-amber-hot)]">
                                      SLOTTED
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] font-mono text-[var(--spa-text-secondary)] truncate">
                                  #{p.pilotId} · {p.slug} · {p.factionSlug}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <span
                                className={cn(
                                  'px-2 h-7 inline-flex items-center justify-center border-2 font-mono text-xs font-bold min-w-[44px] spa-tabular',
                                  owned > 0
                                    ? 'border-[var(--spa-emerald)] text-[var(--spa-emerald)] bg-[#06070a]'
                                    : 'border-[var(--spa-border-dim)] text-[var(--spa-text-muted)] bg-[#06070a]'
                                )}
                              >
                                x{owned}
                              </span>
                              <DeckIconButton
                                type="button"
                                size="sm"
                                variant="danger"
                                disabled={busy || owned < 1 || (p.isStarter && owned <= 1)}
                                ariaLabel={`Remove 1 copy of ${p.name}`}
                                title="Remove 1 copy"
                                onClick={() =>
                                  void applyGrant(
                                    { pilotGrants: [{ pilotId: p.pilotId, delta: -1 }] },
                                    `Removed 1x ${p.name} from ${target?.username}.`
                                  )
                                }
                              >
                                <Minus className="size-3.5" />
                              </DeckIconButton>
                              <DeckIconButton
                                type="button"
                                size="sm"
                                variant="primary"
                                disabled={busy}
                                ariaLabel={`Grant +1 copy of ${p.name}`}
                                title="Grant +1 copy"
                                onClick={() =>
                                  void applyGrant(
                                    { pilotGrants: [{ pilotId: p.pilotId, delta: 1 }] },
                                    `Granted +1 ${p.name} to ${target?.username}.`
                                  )
                                }
                                className="w-auto px-2 font-mono text-[10px] font-bold"
                              >
                                <Plus className="size-3" />
                                <span>1</span>
                              </DeckIconButton>
                              <DeckIconButton
                                type="button"
                                size="sm"
                                variant="secondary"
                                disabled={busy}
                                ariaLabel={`Grant +5 copies of ${p.name}`}
                                title="Grant +5 copies"
                                onClick={() =>
                                  void applyGrant(
                                    { pilotGrants: [{ pilotId: p.pilotId, delta: 5 }] },
                                    `Granted +5 ${p.name} to ${target?.username}.`
                                  )
                                }
                                className="w-auto px-2 font-mono text-[10px] font-bold"
                              >
                                +5
                              </DeckIconButton>
                            </div>
                          </div>
                        );
                      })}
                      {filteredPilots.length === 0 && (
                        <div className="py-10 text-center font-mono text-xs text-[var(--spa-text-muted)]">
                          No pilots match this filter.
                        </div>
                      )}
                    </div>
                  </>
                )}

                {/* CRAFTING STOCK TAB (Zero-Default Inputs + Old -> New Preview) */}
                {tab === 'resources' && (
                  <div className="flex-1 min-h-0 overflow-y-auto">
                    <div className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-4 flex flex-col gap-4">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono spa-tabular">
                        <div className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] p-3">
                          <div className="text-[10px] font-bold uppercase text-[var(--spa-text-secondary)]">
                            Tier 1 Scrap
                          </div>
                          <div className="text-lg font-bold text-[var(--spa-text-primary)] mt-0.5 flex items-baseline gap-2">
                            <span>{curT1}</span>
                            {t1Delta !== 0 && (
                              <span
                                className={cn(
                                  'text-xs font-bold',
                                  t1Delta > 0 ? 'text-[var(--spa-emerald)]' : 'text-[var(--spa-danger)]'
                                )}
                              >
                                → {nextT1}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] p-3">
                          <div className="text-[10px] font-bold uppercase text-[var(--spa-cyan)]">
                            Tier 2 Cores
                          </div>
                          <div className="text-lg font-bold text-[var(--spa-cyan)] mt-0.5 flex items-baseline gap-2">
                            <span>{curT2}</span>
                            {t2Delta !== 0 && (
                              <span
                                className={cn(
                                  'text-xs font-bold',
                                  t2Delta > 0 ? 'text-[var(--spa-emerald)]' : 'text-[var(--spa-danger)]'
                                )}
                              >
                                → {nextT2}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] p-3">
                          <div className="text-[10px] font-bold uppercase text-[var(--spa-magenta)]">
                            Tier 3 Relics
                          </div>
                          <div className="text-lg font-bold text-[var(--spa-magenta)] mt-0.5 flex items-baseline gap-2">
                            <span>{curT3}</span>
                            {t3Delta !== 0 && (
                              <span
                                className={cn(
                                  'text-xs font-bold',
                                  t3Delta > 0 ? 'text-[var(--spa-emerald)]' : 'text-[var(--spa-danger)]'
                                )}
                              >
                                → {nextT3}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <TacticalField label="T1 Delta (+/-)">
                          <TacticalNumberInput
                            value={t1Delta}
                            onCommit={setT1Delta}
                            integer
                            allowNegative
                            step={25}
                            unit="Δ"
                            size="md"
                            scrubbable
                            showSteppers
                          />
                        </TacticalField>

                        <TacticalField label="T2 Delta (+/-)">
                          <TacticalNumberInput
                            value={t2Delta}
                            onCommit={setT2Delta}
                            integer
                            allowNegative
                            step={10}
                            unit="Δ"
                            size="md"
                            scrubbable
                            showSteppers
                          />
                        </TacticalField>

                        <TacticalField label="T3 Delta (+/-)">
                          <TacticalNumberInput
                            value={t3Delta}
                            onCommit={setT3Delta}
                            integer
                            allowNegative
                            step={5}
                            unit="Δ"
                            size="md"
                            scrubbable
                            showSteppers
                          />
                        </TacticalField>
                      </div>

                      <div className="flex items-center justify-end gap-2">
                        {hasResourceDelta && (
                          <DeckButton
                            type="button"
                            size="md"
                            variant="ghost"
                            onClick={() => {
                              setT1Delta(0);
                              setT2Delta(0);
                              setT3Delta(0);
                            }}
                          >
                            Reset Deltas
                          </DeckButton>
                        )}
                        <DeckButton
                          type="button"
                          size="md"
                          variant="primary"
                          disabled={busy || !hasResourceDelta}
                          onClick={async () => {
                            await applyGrant(
                              {
                                tier1Delta: t1Delta,
                                tier2Delta: t2Delta,
                                tier3Delta: t3Delta,
                              },
                              `Adjusted crafting resources for ${target?.username}.`
                            );
                            setT1Delta(0);
                            setT2Delta(0);
                            setT3Delta(0);
                          }}
                        >
                          <Sparkles className="size-3.5" />
                          <span>Apply Crafting Delta</span>
                        </DeckButton>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Explicit Done Footer */}
            <div className="shrink-0 border-t-2 border-[var(--spa-border-dim)] pt-3 flex items-center justify-end">
              <DeckButton type="button" size="md" variant="secondary" onClick={onClose}>
                Done
              </DeckButton>
            </div>
          </TacticalFrame>
        </DialogContent>
      </Dialog>

      <AdminConfirmDialog
        open={confirmGrantAllOpen && Boolean(target)}
        accent="amber"
        title="Grant All Enabled Pilots"
        description="Unlock at least 1 copy of every enabled pilot in the database catalog for this player account."
        impactItems={
          target
            ? [
                { label: 'Target Account', value: `${target.username} (#${target.playerId})`, tone: 'amber' },
                { label: 'Enabled Catalog Pilots', value: String(enabledPilotCount), tone: 'emerald' },
                { label: 'Currently Owned Unique', value: String(totalOwnedUnique) },
              ]
            : undefined
        }
        confirmLabel="Grant All Pilots"
        busy={busy}
        onCancel={() => setConfirmGrantAllOpen(false)}
        onConfirm={async () => {
          await applyGrant(
            { grantAllEnabledPilots: true },
            `Granted all enabled pilots to ${target?.username}.`
          );
          setConfirmGrantAllOpen(false);
        }}
      />
    </>
  );
};
