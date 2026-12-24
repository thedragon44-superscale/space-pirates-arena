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
import { ChamferButton, TacticalFrame, TacticalSelect } from '@/components/ui/tactical';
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
      <DialogContent className="sm:max-w-3xl w-[95vw] max-h-[88vh] p-0 border-0 bg-transparent shadow-none flex flex-col">
        <TacticalFrame
          variant="bulkhead"
          chamfer="md"
          accent="cyan"
          className="w-full max-h-[88vh] shadow-[0_24px_64px_rgba(0,0,0,0.88)]"
          contentClassName="p-5 gap-3.5 flex flex-col min-h-0"
        >
        <DialogHeader className="shrink-0 border-b border-[var(--spa-border-dim)] pb-3 pr-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <DialogTitle className="font-display text-base font-bold uppercase tracking-[0.08em] text-[var(--spa-cyan)] flex items-center gap-2">
                <Gift className="size-4 text-[var(--spa-amber)]" />
                <span>
                  Pilots &amp; Packs — {target?.username} (#{target?.playerId})
                </span>
              </DialogTitle>
              <DialogDescription className="text-xs font-mono text-[var(--spa-text-secondary)] spa-tabular mt-0.5">
                Owned Pilots: <strong className="text-[var(--spa-emerald)]">{totalOwnedUnique}</strong> ·
                Unopened Packs: <strong className="text-[var(--spa-amber-hot)]">{totalPacks}</strong> · T1:{' '}
                <strong className="text-[var(--spa-text-primary)]">{inventory?.resources.tier1 ?? 0}</strong> · T2:{' '}
                <strong className="text-[var(--spa-cyan)]">{inventory?.resources.tier2 ?? 0}</strong> · T3:{' '}
                <strong className="text-purple-300">{inventory?.resources.tier3 ?? 0}</strong>
              </DialogDescription>
            </div>
            {target && (
              <ChamferButton
                type="button"
                size="xs"
                variant="telemetry"
                disabled={loading || busy}
                onClick={() => void loadData(target.playerId)}
              >
                <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </ChamferButton>
            )}
          </div>
        </DialogHeader>

        {banner && (
          <div
            className={`shrink-0 px-3 py-2 spa-chamfer-sm border text-xs font-mono flex items-center gap-2 ${
              banner.kind === 'ok'
                ? 'border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)]'
                : 'border-[var(--spa-border-danger)] bg-[var(--spa-danger-dim)] text-[var(--spa-danger)]'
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
                className={`inline-flex items-center gap-1.5 h-8 px-3 spa-chamfer-sm border text-xs font-semibold spa-snap cursor-pointer ${
                  tab === t.id
                    ? 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
                    : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          {tab === 'pilots' && (
            <ChamferButton
              type="button"
              size="sm"
              variant="primary"
              disabled={busy || loading}
              onClick={() =>
                void applyGrant(
                  { grantAllEnabledPilots: true },
                  `Granted all enabled pilots to ${target?.username}.`
                )
              }
            >
              <Sparkles className="size-3.5" />
              <span>Grant All Enabled Pilots</span>
            </ChamferButton>
          )}
        </div>

        {loading && !inventory ? (
          <div className="py-12 text-center font-mono text-xs text-[var(--spa-text-secondary)]">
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
                        className="spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-[var(--spa-amber-hot)] truncate">
                              {pc.displayName}
                            </span>
                            <Badge
                              variant="outline"
                              className={
                                qty > 0
                                  ? 'rounded-none font-mono text-[10px] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]'
                                  : 'rounded-none font-mono text-[10px] border-[var(--spa-border-dim)] text-[var(--spa-text-muted)]'
                              }
                            >
                              Owned: x{qty}
                            </Badge>
                            {!pc.isEnabled && (
                              <Badge variant="outline" className="rounded-none text-[10px] border-[var(--spa-border-danger)] text-[var(--spa-danger)]">
                                Disabled
                              </Badge>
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
                            className="h-7 w-7 p-0 rounded-none border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-danger)] cursor-pointer"
                            title="Remove 1 pack"
                          >
                            <Minus className="size-3.5" />
                          </Button>
                          <ChamferButton
                            type="button"
                            size="xs"
                            variant="primary"
                            disabled={busy}
                            onClick={() =>
                              void applyGrant(
                                { packGrants: [{ packSlug: pc.packSlug, delta: 1 }] },
                                `Granted +1 ${pc.displayName} to ${target?.username}.`
                              )
                            }
                          >
                            +1
                          </ChamferButton>
                          <ChamferButton
                            type="button"
                            size="xs"
                            variant="telemetry"
                            disabled={busy}
                            onClick={() =>
                              void applyGrant(
                                { packGrants: [{ packSlug: pc.packSlug, delta: 5 }] },
                                `Granted +5 ${pc.displayName} to ${target?.username}.`
                              )
                            }
                          >
                            +5
                          </ChamferButton>
                        </div>
                      </div>
                    );
                  })}
                  {packList.length === 0 && (
                    <div className="py-10 text-center text-xs text-[var(--spa-text-muted)]">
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
                    <Search className="size-3.5 text-[var(--spa-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <Input
                      value={pilotSearch}
                      onChange={(e) => setPilotSearch(e.target.value)}
                      placeholder="Search pilot name, callsign, slug..."
                      className="h-8 rounded-none pl-8 text-xs bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)]"
                    />
                  </div>
                  <TacticalSelect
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
                    className="w-40"
                  />
                  <label className="flex items-center gap-1.5 text-xs text-[var(--spa-text-secondary)] cursor-pointer">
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
                          className={`spa-chamfer-sm border px-3 py-2 flex flex-wrap items-center justify-between gap-2 ${
                            owned > 0
                              ? 'border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)]'
                              : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)]'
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
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--spa-text-primary)]">
                                <span className="truncate">{p.name}</span>
                                <span className="font-mono text-[10px] text-[var(--spa-amber-hot)] shrink-0">
                                  {rk?.abbreviation ?? p.rankSlug}
                                </span>
                                {p.isStarter && (
                                  <Badge variant="outline" className="rounded-none text-[9px] px-1 py-0 border-[var(--spa-border-cyan)] text-[var(--spa-cyan)]">
                                    STARTER
                                  </Badge>
                                )}
                                {isSlotted && (
                                  <Badge variant="outline" className="rounded-none text-[9px] px-1 py-0 border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]">
                                    SLOTTED
                                  </Badge>
                                )}
                              </div>
                              <div className="text-[10px] font-mono text-[var(--spa-text-secondary)] truncate">
                                #{p.pilotId} · {p.slug} · {p.factionSlug}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <Badge
                              variant="outline"
                              className={
                                owned > 0
                                  ? 'rounded-none font-mono text-xs border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] min-w-[44px] justify-center'
                                  : 'rounded-none font-mono text-xs border-[var(--spa-border-dim)] text-[var(--spa-text-muted)] min-w-[44px] justify-center'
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
                              className="h-7 w-7 p-0 rounded-none border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-danger)] cursor-pointer"
                              title="Remove 1 copy"
                            >
                              <Minus className="size-3.5" />
                            </Button>
                            <ChamferButton
                              type="button"
                              size="xs"
                              variant="primary"
                              disabled={busy}
                              onClick={() =>
                                void applyGrant(
                                  { pilotGrants: [{ pilotId: p.pilotId, delta: 1 }] },
                                  `Granted +1 ${p.name} to ${target?.username}.`
                                )
                              }
                            >
                              <Plus className="size-3" />
                              <span>1</span>
                            </ChamferButton>
                            <ChamferButton
                              type="button"
                              size="xs"
                              variant="telemetry"
                              disabled={busy}
                              onClick={() =>
                                void applyGrant(
                                  { pilotGrants: [{ pilotId: p.pilotId, delta: 5 }] },
                                  `Granted +5 ${p.name} to ${target?.username}.`
                                )
                              }
                            >
                              +5
                            </ChamferButton>
                          </div>
                        </div>
                      );
                    })}
                    {filteredPilots.length === 0 && (
                      <div className="py-10 text-center text-xs text-[var(--spa-text-muted)]">
                        No pilots match this filter.
                      </div>
                    )}
                  </div>
                </ScrollArea>
              </>
            )}

            {tab === 'resources' && (
              <TacticalFrame variant="telemetry" chamfer="sm" accent="none" contentClassName="p-4 flex flex-col gap-4">
                <div className="grid grid-cols-3 gap-3 font-mono spa-tabular">
                  <div className="spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-3">
                    <div className="text-[10px] uppercase text-[var(--spa-text-secondary)]">Tier 1 Scrap</div>
                    <div className="text-lg font-bold text-[var(--spa-text-primary)] mt-0.5">
                      {inventory?.resources.tier1 ?? 0}
                    </div>
                  </div>
                  <div className="spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-3">
                    <div className="text-[10px] uppercase text-[var(--spa-cyan)]">Tier 2 Cores</div>
                    <div className="text-lg font-bold text-[var(--spa-cyan)] mt-0.5">
                      {inventory?.resources.tier2 ?? 0}
                    </div>
                  </div>
                  <div className="spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-3">
                    <div className="text-[10px] uppercase text-purple-300">Tier 3 Relics</div>
                    <div className="text-lg font-bold text-purple-200 mt-0.5">
                      {inventory?.resources.tier3 ?? 0}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="flex flex-col gap-1">
                    <span className="text-xs text-[var(--spa-text-secondary)]">T1 Delta (+/-)</span>
                    <Input
                      type="number"
                      value={t1Delta}
                      onChange={(e) => setT1Delta(e.target.value)}
                      className="h-8 rounded-none text-xs font-mono bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)]"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-xs text-[var(--spa-cyan)]">T2 Delta (+/-)</span>
                    <Input
                      type="number"
                      value={t2Delta}
                      onChange={(e) => setT2Delta(e.target.value)}
                      className="h-8 rounded-none text-xs font-mono bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)]"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-xs text-purple-300">T3 Delta (+/-)</span>
                    <Input
                      type="number"
                      value={t3Delta}
                      onChange={(e) => setT3Delta(e.target.value)}
                      className="h-8 rounded-none text-xs font-mono bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)]"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <ChamferButton
                    type="button"
                    size="sm"
                    variant="primary"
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
                  >
                    <Sparkles className="size-3.5" />
                    <span>Apply Crafting Delta</span>
                  </ChamferButton>
                </div>
              </TacticalFrame>
            )}
          </div>
        )}
        </TacticalFrame>
      </DialogContent>
    </Dialog>
  );
};
