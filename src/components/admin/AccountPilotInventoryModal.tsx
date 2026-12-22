// src/components/admin/AccountPilotInventoryModal.tsx
// Accounts Admin dialog for inspecting any player's pilot/pack inventory and granting
// requisition packs, individual pilots, or crafting resources in one click.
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
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Switch } from '@/components/ui/switch';
import {
  type AdminPilotInventoryGrantRequest,
  type PilotAdminCatalogResponse,
  adminGrantPlayerPilotInventory,
  fetchAdminPilotCatalog,
  fetchAdminPlayerPilotInventory,
} from '../../services/pilotAdminService';
import type { PlayerPilotInventory } from '../../services/pilotFleetService';
import type { PlayerProfile } from '../../services/walletService';
import { RankSymbolIcon } from '../common/RankSymbolIcon';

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

  // Pilot list filters
  const [pilotSearch, setPilotSearch] = useState<string>('');
  const [rankFilter, setRankFilter] = useState<string>('all');
  const [ownedOnly, setOwnedOnly] = useState<boolean>(false);

  // Custom resource delta inputs
  const [t1Delta, setT1Delta] = useState<string>('100');
  const [t2Delta, setT2Delta] = useState<string>('50');
  const [t3Delta, setT3Delta] = useState<string>('10');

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

  const slottedSet = useMemo(
    () => new Set(inventory?.slottedPilotIds ?? []),
    [inventory]
  );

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

  const totalOwnedUnique = Object.values(inventory?.ownedCounts ?? {}).filter((c) => c > 0).length;
  const totalPacks = Object.values(inventory?.packs ?? {}).reduce((a, b) => a + b, 0);
  const packList = catalog?.packConfigs ?? inventory?.packConfigs ?? [];

  return (
    <Dialog open={Boolean(target)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-3xl w-[95vw] max-h-[88vh] flex flex-col border-cyan-500/45 bg-slate-950 text-slate-100 p-5 gap-3.5">
        <DialogHeader className="shrink-0 border-b border-slate-800 pb-3 pr-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <DialogTitle className="text-base font-bold text-cyan-200 flex items-center gap-2">
                <Gift className="size-4 text-amber-400" />
                <span>
                  Pilots &amp; Packs — {target?.username} (#{target?.playerId})
                </span>
              </DialogTitle>
              <DialogDescription className="text-xs font-mono text-slate-400 mt-0.5">
                Owned Pilots: <strong className="text-emerald-300">{totalOwnedUnique}</strong> ·
                Unopened Packs: <strong className="text-amber-300">{totalPacks}</strong> · T1:{' '}
                <strong className="text-slate-200">{inventory?.resources.tier1 ?? 0}</strong> · T2:{' '}
                <strong className="text-cyan-300">{inventory?.resources.tier2 ?? 0}</strong> · T3:{' '}
                <strong className="text-purple-300">{inventory?.resources.tier3 ?? 0}</strong>
              </DialogDescription>
            </div>
            {target && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={loading || busy}
                onClick={() => void loadData(target.playerId)}
                className="h-7 px-2.5 text-xs border-slate-700 bg-slate-900 text-slate-200 cursor-pointer"
              >
                <RefreshCw className={`size-3.5 mr-1 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            )}
          </div>
        </DialogHeader>

        {banner && (
          <div
            className={`shrink-0 px-3 py-2 rounded border text-xs font-mono flex items-center gap-2 ${
              banner.kind === 'ok'
                ? 'border-emerald-500/50 bg-emerald-950/50 text-emerald-200'
                : 'border-rose-500/50 bg-rose-950/50 text-rose-200'
            }`}
          >
            {banner.kind === 'ok' ? (
              <Check className="size-3.5 shrink-0" />
            ) : (
              <AlertTriangle className="size-3.5 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
        )}

        {/* Sub-tabs */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'packs', label: `Packs (${totalPacks})`, icon: <Package className="size-3.5" /> },
                { id: 'pilots', label: `Pilots (${totalOwnedUnique})`, icon: <Users className="size-3.5" /> },
                { id: 'resources', label: 'Crafting Stock', icon: <Sparkles className="size-3.5" /> },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 h-8 px-3 rounded border text-xs font-semibold transition cursor-pointer ${
                  tab === t.id
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          {tab === 'pilots' && (
            <Button
              type="button"
              size="sm"
              disabled={busy || loading}
              onClick={() =>
                void applyGrant(
                  { grantAllEnabledPilots: true },
                  `Granted all enabled pilots to ${target?.username}.`
                )
              }
              className="h-8 px-3 text-xs font-semibold bg-emerald-500 text-slate-950 hover:bg-emerald-400 cursor-pointer"
            >
              <Sparkles className="size-3.5 mr-1" />
              Grant All Enabled Pilots
            </Button>
          )}
        </div>

        {loading && !inventory ? (
          <div className="py-12 text-center font-mono text-xs text-slate-400">
            Loading inventory...
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col gap-2.5">
            {tab === 'packs' && (
              <ScrollArea className="h-[420px] pr-2">
                <div className="flex flex-col gap-2 pb-1">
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
                        className="rounded border border-slate-800 bg-slate-900/65 p-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-amber-200 truncate">
                              {pc.displayName}
                            </span>
                            <Badge
                              variant="outline"
                              className={
                                qty > 0
                                  ? 'font-mono text-[10px] border-amber-400 text-amber-200'
                                  : 'font-mono text-[10px] border-slate-700 text-slate-500'
                              }
                            >
                              Owned: x{qty}
                            </Badge>
                            {!pc.isEnabled && (
                              <Badge variant="outline" className="text-[10px] border-rose-500/50 text-rose-300">
                                Disabled
                              </Badge>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                            {pc.packSlug} · {modeSummary}
                            {pc.guaranteedRankSlug && pc.guaranteedRankCount > 0
                              ? ` · Guaranteed ${pc.guaranteedRankCount}x ${pc.guaranteedRankSlug}${pc.guaranteedRankExact ? '' : '+'}`
                              : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy || qty < 1}
                            onClick={() =>
                              void applyGrant(
                                { packGrants: [{ packSlug: pc.packSlug, delta: -1 }] },
                                `Removed 1x ${pc.displayName} from ${target?.username}.`
                              )
                            }
                            className="h-7 w-7 p-0 border-slate-700 text-slate-300 hover:text-rose-300 cursor-pointer"
                            title="Remove 1 pack"
                          >
                            <Minus className="size-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            disabled={busy}
                            onClick={() =>
                              void applyGrant(
                                { packGrants: [{ packSlug: pc.packSlug, delta: 1 }] },
                                `Granted +1 ${pc.displayName} to ${target?.username}.`
                              )
                            }
                            className="h-7 px-2.5 text-xs font-mono font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer"
                          >
                            +1
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() =>
                              void applyGrant(
                                { packGrants: [{ packSlug: pc.packSlug, delta: 5 }] },
                                `Granted +5 ${pc.displayName} to ${target?.username}.`
                              )
                            }
                            className="h-7 px-2.5 text-xs font-mono border-amber-500/50 text-amber-200 hover:bg-amber-950/40 cursor-pointer"
                          >
                            +5
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                  {packList.length === 0 && (
                    <div className="py-10 text-center text-xs text-slate-500">
                      No requisition packs configured yet. Create one in Admin → Pilot Creator → Requisition Packs.
                    </div>
                  )}
                </div>
              </ScrollArea>
            )}

            {tab === 'pilots' && (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="size-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <Input
                      value={pilotSearch}
                      onChange={(e) => setPilotSearch(e.target.value)}
                      placeholder="Search pilot name, callsign, slug..."
                      className="h-8 pl-8 text-xs bg-slate-900 border-slate-700"
                    />
                  </div>
                  <select
                    aria-label="Filter pilots by rank"
                    value={rankFilter}
                    onChange={(e) => setRankFilter(e.target.value)}
                    className="h-8 rounded bg-slate-900 border border-slate-700 px-2 text-xs text-slate-200"
                  >
                    <option value="all">All Ranks</option>
                    {(catalog?.ranks ?? []).map((r) => (
                      <option key={r.rankSlug} value={r.rankSlug}>
                        {r.displayName}
                      </option>
                    ))}
                  </select>
                  <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                    <Switch checked={ownedOnly} onCheckedChange={setOwnedOnly} />
                    Owned
                  </label>
                </div>

                <ScrollArea className="h-[370px] pr-2">
                  <div className="flex flex-col gap-1.5 pb-1">
                    {filteredPilots.map((p) => {
                      const rk = ranksBySlug.get(p.rankSlug);
                      const owned = inventory?.ownedCounts?.[String(p.pilotId)] ?? 0;
                      const isSlotted = slottedSet.has(p.pilotId);
                      return (
                        <div
                          key={p.pilotId}
                          className={`rounded border px-3 py-2 flex flex-wrap items-center justify-between gap-2 ${
                            owned > 0
                              ? 'border-emerald-500/35 bg-emerald-950/15'
                              : 'border-slate-800 bg-slate-900/55'
                          }`}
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
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                                <span className="truncate">{p.name}</span>
                                <span className="font-mono text-[10px] text-amber-300 shrink-0">
                                  {rk?.abbreviation ?? p.rankSlug}
                                </span>
                                {p.isStarter && (
                                  <Badge variant="outline" className="text-[9px] px-1 py-0 border-cyan-500/50 text-cyan-300">
                                    STARTER
                                  </Badge>
                                )}
                                {isSlotted && (
                                  <Badge variant="outline" className="text-[9px] px-1 py-0 border-amber-500/50 text-amber-300">
                                    SLOTTED
                                  </Badge>
                                )}
                              </div>
                              <div className="text-[10px] font-mono text-slate-400 truncate">
                                #{p.pilotId} · {p.slug} · {p.factionSlug}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <Badge
                              variant="outline"
                              className={
                                owned > 0
                                  ? 'font-mono text-xs border-emerald-400 text-emerald-200 min-w-[44px] justify-center'
                                  : 'font-mono text-xs border-slate-700 text-slate-500 min-w-[44px] justify-center'
                              }
                            >
                              x{owned}
                            </Badge>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busy || owned < 1 || (p.isStarter && owned <= 1)}
                              onClick={() =>
                                void applyGrant(
                                  { pilotGrants: [{ pilotId: p.pilotId, delta: -1 }] },
                                  `Removed 1x ${p.name} from ${target?.username}.`
                                )
                              }
                              className="h-7 w-7 p-0 border-slate-700 text-slate-300 hover:text-rose-300 cursor-pointer"
                              title="Remove 1 copy"
                            >
                              <Minus className="size-3.5" />
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              disabled={busy}
                              onClick={() =>
                                void applyGrant(
                                  { pilotGrants: [{ pilotId: p.pilotId, delta: 1 }] },
                                  `Granted +1 ${p.name} to ${target?.username}.`
                                )
                              }
                              className="h-7 px-2.5 text-xs font-mono font-semibold bg-emerald-500 text-slate-950 hover:bg-emerald-400 cursor-pointer"
                            >
                              <Plus className="size-3 mr-0.5" />1
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() =>
                                void applyGrant(
                                  { pilotGrants: [{ pilotId: p.pilotId, delta: 5 }] },
                                  `Granted +5 ${p.name} to ${target?.username}.`
                                )
                              }
                              className="h-7 px-2 text-xs font-mono border-emerald-500/45 text-emerald-200 hover:bg-emerald-950/40 cursor-pointer"
                            >
                              +5
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                    {filteredPilots.length === 0 && (
                      <div className="py-10 text-center text-xs text-slate-500">
                        No pilots match this filter.
                      </div>
                    )}
                  </div>
                </ScrollArea>
              </>
            )}

            {tab === 'resources' && (
              <div className="rounded border border-slate-800 bg-slate-900/60 p-4 flex flex-col gap-4">
                <div className="grid grid-cols-3 gap-3 font-mono">
                  <div className="rounded border border-slate-800 bg-slate-950/75 p-3">
                    <div className="text-[10px] uppercase text-slate-400">Tier 1 Scrap</div>
                    <div className="text-lg font-bold text-slate-100 mt-0.5">
                      {inventory?.resources.tier1 ?? 0}
                    </div>
                  </div>
                  <div className="rounded border border-slate-800 bg-slate-950/75 p-3">
                    <div className="text-[10px] uppercase text-cyan-400">Tier 2 Cores</div>
                    <div className="text-lg font-bold text-cyan-200 mt-0.5">
                      {inventory?.resources.tier2 ?? 0}
                    </div>
                  </div>
                  <div className="rounded border border-slate-800 bg-slate-950/75 p-3">
                    <div className="text-[10px] uppercase text-purple-400">Tier 3 Relics</div>
                    <div className="text-lg font-bold text-purple-200 mt-0.5">
                      {inventory?.resources.tier3 ?? 0}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="flex flex-col gap-1">
                    <span className="text-xs text-slate-300">T1 Delta (+/-)</span>
                    <Input
                      type="number"
                      value={t1Delta}
                      onChange={(e) => setT1Delta(e.target.value)}
                      className="h-8 text-xs font-mono bg-slate-950 border-slate-700"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-xs text-cyan-300">T2 Delta (+/-)</span>
                    <Input
                      type="number"
                      value={t2Delta}
                      onChange={(e) => setT2Delta(e.target.value)}
                      className="h-8 text-xs font-mono bg-slate-950 border-slate-700"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-xs text-purple-300">T3 Delta (+/-)</span>
                    <Input
                      type="number"
                      value={t3Delta}
                      onChange={(e) => setT3Delta(e.target.value)}
                      className="h-8 text-xs font-mono bg-slate-950 border-slate-700"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void applyGrant(
                        {
                          tier1Delta: parseInt(t1Delta || '0', 10) || 0,
                          tier2Delta: parseInt(t2Delta || '0', 10) || 0,
                          tier3Delta: parseInt(t3Delta || '0', 10) || 0,
                        },
                        `Adjusted crafting resources for ${target?.username}.`
                      )
                    }
                    className="h-8 px-4 text-xs font-semibold bg-cyan-500 text-slate-950 hover:bg-cyan-400 cursor-pointer"
                  >
                    <Sparkles className="size-3.5 mr-1.5" />
                    Apply Crafting Delta
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
