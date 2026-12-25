// src/components/store/StorefrontView.tsx
// Fleet's Mercy Digital Storefront for Pilots & Pilot Card Packs (transacted in Space Bucks).
// Enforces CLI_HANDOFF fixes: separate Featured hero slot (BUG-04), cursor pagination (PERF-04),
// debounced AbortController search (PERF-06), working Buy Now (BUG-10), integer-cent math (BUG-06).
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Coins,
  CreditCard,
  Minus,
  Package,
  PackageOpen,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShoppingCart,
  Sparkles,
  Tag,
  Trash2,
  UserCheck,
  X,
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
import {
  ChamferButton,
  SecondaryWorkbenchBar,
  TacticalFrame,
  TelemetryWell,
} from '@/components/ui/tactical';
import { useSubmodeTag } from '../../config/shellStore';
import { useStoreCartStore } from '../../config/storeCartStore';
import {
  type PilotPackConfig,
  type PlayerPilotCatalogResponse,
  type PlayerPilotInventory,
  fetchPlayerPilotCatalog,
  fetchPlayerPilotInventory,
  openPilotPack,
} from '../../services/pilotFleetService';
import type { PilotProfile } from '../../services/pilotAdminService';
import {
  type SpaceBucksBundle,
  type StoreListing,
  type StoreOrder,
  computeClientTotals,
  fetchMyStoreOrders,
  fetchSpaceBucksBundles,
  fetchStoreCatalog,
  formatSpaceBucks,
  formatUsdCents,
} from '../../services/storeService';
import type { PlayerSession } from '../../services/walletService';
import { resolveNarrativeMediaUrl } from '../../utils/mediaUrl';
import { PilotCcgCard } from '../common/PilotCcgCard';
import { RankSymbolIcon } from '../common/RankSymbolIcon';
import { cn } from '@/lib/utils';

export interface StorefrontViewProps {
  player: PlayerSession;
  exitLabel?: string;
  onExit: () => void;
  onOpenBarracks?: () => void;
}

type StoreFilterTab = 'all' | 'pilot_pack' | 'pilot' | 'unopened_packs';

export const StorefrontView: React.FC<StorefrontViewProps> = ({
  exitLabel = 'Main Menu',
  onExit,
  onOpenBarracks,
}) => {
  useSubmodeTag('Requisition Store');

  const balanceCents = useStoreCartStore((s) => s.balanceCents);
  const stripeEnabled = useStoreCartStore((s) => s.stripeEnabled);
  const ledger = useStoreCartStore((s) => s.ledger);
  const cartItems = useStoreCartStore((s) => s.items);
  const drawerOpen = useStoreCartStore((s) => s.drawerOpen);
  const walletModalOpen = useStoreCartStore((s) => s.walletModalOpen);
  const appliedPromo = useStoreCartStore((s) => s.appliedPromo);
  const promoError = useStoreCartStore((s) => s.promoError);
  const checkingOut = useStoreCartStore((s) => s.checkingOut);
  const checkoutError = useStoreCartStore((s) => s.checkoutError);
  const lastOrder = useStoreCartStore((s) => s.lastOrder);

  const setDrawerOpen = useStoreCartStore((s) => s.setDrawerOpen);
  const setWalletModalOpen = useStoreCartStore((s) => s.setWalletModalOpen);
  const refreshWallet = useStoreCartStore((s) => s.refreshWallet);
  const addItem = useStoreCartStore((s) => s.addItem);
  const buyNow = useStoreCartStore((s) => s.buyNow);
  const setQuantity = useStoreCartStore((s) => s.setQuantity);
  const removeItem = useStoreCartStore((s) => s.removeItem);
  const clearCart = useStoreCartStore((s) => s.clearCart);
  const applyPromo = useStoreCartStore((s) => s.applyPromo);
  const clearPromo = useStoreCartStore((s) => s.clearPromo);
  const checkout = useStoreCartStore((s) => s.checkout);

  // Catalog state
  const [filterTab, setFilterTab] = useState<StoreFilterTab>('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [items, setItems] = useState<StoreListing[]>([]);
  const [featured, setFeatured] = useState<StoreListing | null>(null);
  const [nextCursor, setNextCursor] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  // Promo input
  const [promoInput, setPromoInput] = useState('');
  const [validatingPromo, setValidatingPromo] = useState(false);

  // Order history & Space Bucks top-up bundles
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [orders, setOrders] = useState<StoreOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [bundles, setBundles] = useState<SpaceBucksBundle[]>([]);
  const [bundlesLoading, setBundlesLoading] = useState(false);

  // Relocated Unopened Packs Bay & Pack Reveal Stage state
  const [pilotCatalog, setPilotCatalog] = useState<PlayerPilotCatalogResponse | null>(null);
  const [inventory, setInventory] = useState<PlayerPilotInventory | null>(null);
  const [packsLoading, setPacksLoading] = useState(false);
  const [openingPackSlug, setOpeningPackSlug] = useState<string | null>(null);
  const [packReveal, setPackReveal] = useState<{
    packName: string;
    pulledIds: number[];
    bonus: { tier1: number; tier2: number; tier3: number };
  } | null>(null);
  const [packBanner, setPackBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const loadPackBay = useCallback(async () => {
    setPacksLoading(true);
    try {
      const [cat, inv] = await Promise.all([
        fetchPlayerPilotCatalog(),
        fetchPlayerPilotInventory(),
      ]);
      setPilotCatalog(cat);
      setInventory(inv);
      const total = Object.values(inv.packs ?? {}).reduce((s, n) => s + (n > 0 ? n : 0), 0);
      useStoreCartStore.getState().setUnopenedPacksCount(total);
    } catch {
      // Non-fatal
    } finally {
      setPacksLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPackBay();
  }, [loadPackBay]);

  const totalUnopenedPacks = useMemo(
    () => Object.values(inventory?.packs ?? {}).reduce((s, n) => s + (n > 0 ? n : 0), 0),
    [inventory]
  );

  const pilotsById = useMemo(() => {
    const m = new Map<number, PilotProfile>();
    for (const p of pilotCatalog?.pilots ?? []) m.set(p.pilotId, p);
    return m;
  }, [pilotCatalog]);

  const ranksBySlug = useMemo(
    () => new Map(pilotCatalog?.ranks.map((r) => [r.rankSlug, r]) ?? []),
    [pilotCatalog]
  );

  const factionsByKey = useMemo(
    () => new Map(pilotCatalog?.factions?.map((f) => [f.nationKey, f]) ?? []),
    [pilotCatalog]
  );

  const doctrinesById = useMemo(
    () => new Map(pilotCatalog?.doctrines.map((d) => [d.doctrineId, d]) ?? []),
    [pilotCatalog]
  );

  const skillsById = useMemo(
    () => new Map(pilotCatalog?.skills.map((s) => [s.skillId, s]) ?? []),
    [pilotCatalog]
  );

  const perksById = useMemo(
    () => new Map(pilotCatalog?.perks.map((p) => [p.perkId, p]) ?? []),
    [pilotCatalog]
  );

  const handleOpenPack = async (pc: PilotPackConfig) => {
    if (openingPackSlug) return;
    setOpeningPackSlug(pc.packSlug);
    setPackBanner(null);
    try {
      const res = await openPilotPack(pc.packSlug);
      setInventory(res.inventory);
      const nextTotal = Object.values(res.inventory.packs ?? {}).reduce(
        (s, n) => s + (n > 0 ? n : 0),
        0
      );
      useStoreCartStore.getState().setUnopenedPacksCount(nextTotal);
      setPackReveal({
        packName: pc.displayName,
        pulledIds: res.pulledPilotIds,
        bonus: res.bonusResources,
      });
      setPackBanner({
        kind: 'ok',
        text: `Opened ${pc.displayName}: Pulled ${res.pulledPilotIds.length} pilot card${res.pulledPilotIds.length === 1 ? '' : 's'} (+T1:${res.bonusResources.tier1} T2:${res.bonusResources.tier2} T3:${res.bonusResources.tier3}).`,
      });
    } catch (err) {
      setPackBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to open requisition pack.',
      });
    } finally {
      setOpeningPackSlug(null);
    }
  };

  // Debounce search input (280ms)
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput.trim()), 280);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Fetch initial catalog page with AbortController to prevent stale out-of-order responses
  const loadCatalog = useCallback(
    async (signal?: AbortSignal) => {
      if (filterTab === 'unopened_packs') return;
      setLoading(true);
      setCatalogError(null);
      try {
        const res = await fetchStoreCatalog(
          { itemType: filterTab, search: debouncedSearch, limit: 20 },
          signal
        );
        if (signal?.aborted) return;
        setItems(res.items ?? []);
        setFeatured(res.featured ?? null);
        setNextCursor(res.nextCursor ?? null);
        setHasMore(Boolean(res.hasMore));
      } catch (e) {
        if (signal?.aborted) return;
        setCatalogError(e instanceof Error ? e.message : 'Failed to load storefront.');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [filterTab, debouncedSearch]
  );

  useEffect(() => {
    if (filterTab === 'unopened_packs') return;
    const controller = new AbortController();
    void loadCatalog(controller.signal);
    return () => controller.abort();
  }, [loadCatalog, filterTab]);

  const handleLoadMore = async () => {
    if (!hasMore || !nextCursor || loadingMore || filterTab === 'unopened_packs') return;
    setLoadingMore(true);
    try {
      const res = await fetchStoreCatalog({
        itemType: filterTab,
        search: debouncedSearch,
        cursor: nextCursor,
        limit: 20,
      });
      setItems((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        const merged = [...prev];
        for (const it of res.items ?? []) {
          if (!seen.has(it.id)) merged.push(it);
        }
        return merged;
      });
      setNextCursor(res.nextCursor ?? null);
      setHasMore(Boolean(res.hasMore));
    } catch (e) {
      setCatalogError(e instanceof Error ? e.message : 'Failed to load next page.');
    } finally {
      setLoadingMore(false);
    }
  };

  // Load Space Bucks bundles & latest ledger whenever Wallet modal opens
  useEffect(() => {
    if (!walletModalOpen) return;
    void refreshWallet();
    setBundlesLoading(true);
    fetchSpaceBucksBundles()
      .then((res) => setBundles(res.bundles ?? []))
      .catch(() => setBundles([]))
      .finally(() => setBundlesLoading(false));
  }, [walletModalOpen, refreshWallet]);

  // Load Order History when Orders modal opens
  useEffect(() => {
    if (!ordersOpen) return;
    setOrdersLoading(true);
    fetchMyStoreOrders(40)
      .then((list) => setOrders(list))
      .catch(() => setOrders([]))
      .finally(() => setOrdersLoading(false));
  }, [ordersOpen]);

  const cartCount = useMemo(
    () => cartItems.reduce((sum, it) => sum + it.quantity, 0),
    [cartItems]
  );

  const totals = useMemo(
    () =>
      computeClientTotals(
        cartItems.map((it) => ({ priceCents: it.listing.priceCents, quantity: it.quantity })),
        appliedPromo?.discountPercent ?? 0
      ),
    [cartItems, appliedPromo]
  );

  const insufficientFunds = totals.totalCents > balanceCents;

  const handleApplyPromo = async () => {
    if (!promoInput.trim() || validatingPromo) return;
    setValidatingPromo(true);
    try {
      await applyPromo(promoInput);
    } finally {
      setValidatingPromo(false);
    }
  };

  const handleCheckout = async () => {
    const order = await checkout();
    if (order) {
      setPromoInput('');
      void loadCatalog();
      void loadPackBay();
    }
  };

  const renderListingCard = (listing: StoreListing, isHero = false) => {
    const imgUrl = resolveNarrativeMediaUrl(
      listing.thumbnailUrl || listing.imageUrl || listing.pilot?.portraitAssetKey || ''
    );
    const outOfStock = listing.stockQuantity !== null && listing.stockQuantity !== undefined && listing.stockQuantity <= 0;
    const isPack = listing.itemType === 'pilot_pack';
    const packCfg = listing.packConfig;
    const pilot = listing.pilot;

    return (
      <TacticalFrame
        key={isHero ? `hero-${listing.id}` : listing.id}
        variant={isHero ? 'bulkhead' : 'telemetry'}
        chamfer={isHero ? 'lg' : 'md'}
        accent={isHero ? 'amber' : isPack ? 'cyan' : 'magenta'}
        contentClassName={cn(
          isHero
            ? 'p-4 sm:p-5 flex flex-col md:flex-row gap-4 items-stretch md:items-center'
            : 'p-3.5 flex flex-col gap-3 h-full'
        )}
      >
        {/* Artwork / Portrait Preview */}
        <div
          className={cn(
            'relative overflow-hidden spa-surface-well spa-chamfer-sm border border-[var(--spa-border-dim)] flex items-center justify-center shrink-0',
            isHero ? 'w-full md:w-52 h-40' : 'w-full h-36'
          )}
        >
          {imgUrl ? (
            <img
              src={imgUrl}
              alt={listing.title}
              className="w-full h-full object-contain p-1.5"
              loading="lazy"
            />
          ) : (
            <div className="flex flex-col items-center gap-1.5 text-[var(--spa-text-muted)]">
              {isPack ? <Package className="size-10 text-[var(--spa-cyan)]/70" /> : <UserCheck className="size-10 text-fuchsia-400/70" />}
              <span className="text-[10px] font-mono uppercase tracking-widest">
                {isPack ? 'Requisition Pack' : 'Pilot Commission'}
              </span>
            </div>
          )}

          {/* Top-left item type pill */}
          <Badge
            variant="outline"
            className={cn(
              'absolute top-2 left-2 text-[9px] font-mono uppercase px-1.5 py-0',
              isPack
                ? 'border-cyan-400/50 bg-slate-950/85 text-cyan-200'
                : 'border-fuchsia-400/50 bg-slate-950/85 text-fuchsia-200'
            )}
          >
            {isPack ? (packCfg?.packMode ? `${packCfg.packMode.replace('_', ' ')} Pack` : 'Card Pack') : 'Pilot'}
          </Badge>

          {/* Top-right owned count pill */}
          {(listing.ownedCount ?? 0) > 0 && (
            <Badge
              variant="outline"
              className="absolute top-2 right-2 text-[9px] font-mono border-emerald-400/50 bg-slate-950/85 text-emerald-300"
            >
              Owned: {listing.ownedCount}
            </Badge>
          )}
        </div>

        {/* Details & Actions */}
        <div className="flex-1 min-w-0 flex flex-col justify-between gap-2.5">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                {isHero && (
                  <div className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-amber-hot)] mb-0.5">
                    <Sparkles className="size-3" />
                    <span>Featured Fleet Drop</span>
                  </div>
                )}
                <h3 className="font-display font-bold uppercase tracking-wider text-sm sm:text-base text-[var(--spa-text-primary)] truncate">
                  {listing.title}
                </h3>
                {pilot && (
                  <div className="flex items-center gap-1.5 text-[11px] font-mono text-[var(--spa-text-secondary)] mt-0.5">
                    <RankSymbolIcon rankSlug={pilot.rankSlug} size={12} />
                    <span className="uppercase">{pilot.rankSlug.replace('_', ' ')}</span>
                    {pilot.callsign && <span className="text-[var(--spa-cyan)]">"{pilot.callsign}"</span>}
                  </div>
                )}
              </div>

              <div className="text-right shrink-0">
                <div className="inline-flex items-center gap-1 px-2 py-0.5 spa-chamfer-sm bg-[rgba(255,157,0,0.14)] border border-[var(--spa-border-amber)] font-mono text-xs font-bold text-[var(--spa-amber-hot)]">
                  <Coins className="size-3" />
                  <span>{formatSpaceBucks(listing.priceCents)}</span>
                </div>
                {listing.stockQuantity != null && (
                  <div className="text-[10px] font-mono text-[var(--spa-text-muted)] mt-0.5">
                    {outOfStock ? 'Sold Out' : `${listing.stockQuantity} left`}
                  </div>
                )}
              </div>
            </div>

            {listing.description && (
              <p className="text-xs text-[var(--spa-text-secondary)] line-clamp-2 leading-relaxed">
                {listing.description}
              </p>
            )}

            {isPack && packCfg && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {packCfg.cardsPerPack > 0 && (
                  <Badge variant="outline" className="text-[10px] font-mono border-slate-700 text-slate-300">
                    {packCfg.cardsPerPack} Random Pull{packCfg.cardsPerPack === 1 ? '' : 's'}
                  </Badge>
                )}
                {(packCfg.guaranteedPilotIds?.length ?? 0) > 0 && (
                  <Badge variant="outline" className="text-[10px] font-mono border-emerald-500/40 text-emerald-300">
                    +{packCfg.guaranteedPilotIds?.length} Guaranteed Pilot{(packCfg.guaranteedPilotIds?.length ?? 0) > 1 ? 's' : ''}
                  </Badge>
                )}
                {packCfg.guaranteedRankSlug && (packCfg.guaranteedRankCount ?? 0) > 0 && (
                  <Badge variant="outline" className="text-[10px] font-mono border-amber-500/40 text-amber-200">
                    {packCfg.guaranteedRankCount}x {packCfg.guaranteedRankSlug.replace('_', ' ')}{packCfg.guaranteedRankExact ? '' : '+'}
                  </Badge>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 pt-1">
            <ChamferButton
              type="button"
              variant="telemetry"
              size="sm"
              disabled={outOfStock}
              onClick={() => addItem(listing, 1)}
              className="flex-1"
            >
              <ShoppingCart className="size-3.5" />
              <span>{outOfStock ? 'Sold Out' : 'Add to Cart'}</span>
            </ChamferButton>
            <ChamferButton
              type="button"
              variant="primary"
              size="sm"
              disabled={outOfStock}
              onClick={() => buyNow(listing)}
              className="flex-1"
            >
              <span>Buy Now</span>
            </ChamferButton>
          </div>
        </div>
      </TacticalFrame>
    );
  };

  const showOverlayBack = Boolean(exitLabel && exitLabel !== 'Main Menu');

  return (
    <div className="relative h-full w-full flex flex-col overflow-hidden bg-[#05070d]">
      {/* Baked Armory Vault Backdrop + Warm Dark Vignette (Zero backdrop-filter) */}
      <img
        src="/assets/ui/armory_vault_backdrop.webp"
        alt=""
        aria-hidden="true"
        draggable={false}
        className="fixed inset-0 z-0 w-full h-full object-cover opacity-50 pointer-events-none select-none"
      />
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 pointer-events-none"
        style={{
          backgroundImage: [
            'radial-gradient(ellipse 75% 65% at 50% 25%, rgba(255,157,0,0.10) 0%, transparent 68%)',
            'linear-gradient(180deg, rgba(5,7,13,0.78) 0%, rgba(7,10,16,0.68) 40%, rgba(5,7,13,0.94) 100%)',
          ].join(', '),
        }}
      />

      {/* Standardized h-10 SecondaryWorkbenchBar */}
      <SecondaryWorkbenchBar
        accent="amber"
        left={
          <>
            {showOverlayBack && (
              <ChamferButton type="button" variant="telemetry" size="xs" onClick={onExit}>
                <ArrowLeft className="size-3.5" />
                <span>{exitLabel}</span>
              </ChamferButton>
            )}

            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'all' as const, label: 'All Drops' },
                  { id: 'pilot_pack' as const, label: 'Card Packs' },
                  { id: 'pilot' as const, label: 'Pilots' },
                  {
                    id: 'unopened_packs' as const,
                    label: `Unopened Packs (${totalUnopenedPacks})`,
                  },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFilterTab(t.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 h-7 px-2.5 spa-chamfer-sm border font-display text-[10px] font-bold uppercase tracking-[0.1em] cursor-pointer spa-snap whitespace-nowrap',
                    filterTab === t.id
                      ? t.id === 'unopened_packs'
                        ? 'bg-[var(--spa-amber-dim)] border-[var(--spa-amber)] text-[var(--spa-amber-hot)]'
                        : 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] text-[var(--spa-cyan)]'
                      : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-white'
                  )}
                >
                  {t.id === 'unopened_packs' && <PackageOpen className="size-3" />}
                  <span className="spa-tabular">{t.label}</span>
                </button>
              ))}
            </div>
          </>
        }
        right={
          <>
            {filterTab !== 'unopened_packs' && (
              <div className="hidden md:flex items-center gap-1.5">
                <div className="relative w-44 lg:w-56">
                  <Search className="size-3.5 text-[var(--spa-text-muted)] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search pilots or packs..."
                    className="h-7 rounded-none pl-7 pr-6 text-[11px] font-mono bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)]"
                  />
                  {searchInput && (
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => setSearchInput('')}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[var(--spa-text-muted)] hover:text-white cursor-pointer"
                    >
                      <X className="size-3" />
                    </button>
                  )}
                </div>
                <ChamferButton
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => void loadCatalog()}
                  title="Refresh Storefront"
                  className="w-7"
                >
                  <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
                </ChamferButton>
              </div>
            )}

            <button
              type="button"
              onClick={() => setWalletModalOpen(true)}
              className="h-7 px-2.5 spa-chamfer-sm border border-[var(--spa-border-amber)] bg-[rgba(255,157,0,0.14)] hover:bg-[rgba(255,157,0,0.22)] text-[var(--spa-amber-hot)] font-mono text-[11px] font-bold spa-tabular inline-flex items-center gap-1.5 cursor-pointer spa-snap"
            >
              <Coins className="size-3.5 shrink-0" />
              <span>{formatSpaceBucks(balanceCents)}</span>
              <span className="hidden sm:inline text-[9px] uppercase tracking-wider opacity-85">
                + Top Up
              </span>
            </button>

            <ChamferButton type="button" variant="ghost" size="xs" onClick={() => setOrdersOpen(true)}>
              <Receipt className="size-3.5" />
              <span className="hidden sm:inline">Orders</span>
            </ChamferButton>

            <ChamferButton
              type="button"
              variant="primary"
              size="xs"
              onClick={() => setDrawerOpen(true)}
            >
              <ShoppingCart className="size-3.5" />
              <span className="spa-tabular">Cart ({cartCount})</span>
            </ChamferButton>
          </>
        }
      />

      {/* Scrollable Armory Vault Workspace */}
      <ScrollArea className="relative z-10 flex-1 min-h-0">
        {filterTab === 'unopened_packs' ? (
          /* UNOPENED PACKS BAY + PACK REVEAL STAGE */
          <div data-ui-id="store.packs_workspace" className="max-w-7xl mx-auto p-4 sm:p-5 flex flex-col gap-4">
            {/* Crafting Material Strip */}
            <TacticalFrame
              uiId="store.crafting_strip"
              variant="bulkhead"
              chamfer="sm"
              accent="amber"
              contentClassName="px-4 py-2.5 flex flex-row flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2">
                <PackageOpen className="size-4 text-[var(--spa-amber-hot)] shrink-0" />
                <span className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-text-primary)]">
                  Unopened Requisition Packs Bay
                </span>
                <Badge variant="outline" className="rounded-none font-mono text-[10px] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] spa-tabular">
                  {totalUnopenedPacks} Ready
                </Badge>
              </div>
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs spa-tabular">
                <span className="text-[10px] uppercase tracking-wider text-[var(--spa-text-muted)]">
                  Crafting Stock:
                </span>
                <span className="px-2 py-0.5 spa-surface-well border border-[var(--spa-border-dim)] text-[var(--spa-text-primary)]">
                  T1: <strong>{inventory?.resources.tier1 ?? 0}</strong>
                </span>
                <span className="px-2 py-0.5 spa-surface-well border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)]">
                  T2: <strong>{inventory?.resources.tier2 ?? 0}</strong>
                </span>
                <span className="px-2 py-0.5 spa-surface-well border border-purple-500/45 text-purple-300">
                  T3: <strong>{inventory?.resources.tier3 ?? 0}</strong>
                </span>
                <ChamferButton
                  type="button"
                  variant="ghost"
                  size="xs"
                  disabled={packsLoading}
                  onClick={() => void loadPackBay()}
                  title="Refresh pack inventory"
                >
                  <RefreshCw className={cn('size-3.5', packsLoading && 'animate-spin')} />
                </ChamferButton>
              </div>
            </TacticalFrame>

            {packBanner && (
              <div
                className={cn(
                  'px-3 py-2 spa-chamfer-sm border text-xs font-mono flex items-center gap-2',
                  packBanner.kind === 'ok'
                    ? 'border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)]'
                    : 'border-[var(--spa-border-danger)] bg-[var(--spa-danger-dim)] text-[var(--spa-danger)]'
                )}
              >
                {packBanner.kind === 'ok' ? (
                  <Check className="size-3.5 shrink-0" />
                ) : (
                  <AlertTriangle className="size-3.5 shrink-0" />
                )}
                <span>{packBanner.text}</span>
              </div>
            )}

            {/* Dedicated Pack Reveal Stage displaying newly pulled intact <PilotCcgCard>s */}
            {packReveal && (
              <TacticalFrame
                variant="bulkhead"
                chamfer="lg"
                accent="amber"
                microgrid
                headerLeft={
                  <>
                    <Sparkles className="size-3.5 text-[var(--spa-amber-hot)]" />
                    <span>Pack Reveal Stage · {packReveal.packName}</span>
                  </>
                }
                headerRight={
                  <div className="flex items-center gap-2">
                    <span className="text-[var(--spa-emerald)] spa-tabular">
                      +T1:{packReveal.bonus.tier1} · T2:{packReveal.bonus.tier2} · T3:{packReveal.bonus.tier3}
                    </span>
                    <ChamferButton
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => setPackReveal(null)}
                    >
                      <X className="size-3" />
                      <span>Clear Stage</span>
                    </ChamferButton>
                  </div>
                }
                contentClassName="p-4"
              >
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
                  {packReveal.pulledIds.map((pid, idx) => {
                    const pilot = pilotsById.get(pid);
                    if (!pilot) return null;
                    return (
                      <PilotCcgCard
                        key={`${pid}-${idx}`}
                        pilot={pilot}
                        rank={ranksBySlug.get(pilot.rankSlug)}
                        faction={factionsByKey.get(pilot.factionSlug)}
                        doctrinesById={doctrinesById}
                        skillsById={skillsById}
                        perksById={perksById}
                        ownedCount={inventory?.ownedCounts?.[String(pid)] ?? 1}
                        compact
                      />
                    );
                  })}
                </div>
              </TacticalFrame>
            )}

            {/* Owned & Configured Requisition Pack Cards */}
            {packsLoading && !inventory ? (
              <div className="py-12 text-center font-mono text-xs text-[var(--spa-text-muted)]">
                Loading Requisition Pack Vault...
              </div>
            ) : !inventory || (inventory.packConfigs ?? []).length === 0 ? (
              <TacticalFrame variant="telemetry" chamfer="md" contentClassName="p-8 text-center gap-2">
                <PackageOpen className="size-8 mx-auto text-[var(--spa-text-muted)]" />
                <div className="font-display text-sm uppercase tracking-wider text-[var(--spa-text-primary)]">
                  No Requisition Packs Configured
                </div>
                <p className="text-xs font-mono text-[var(--spa-text-muted)]">
                  Purchase Card Packs in the Armory Storefront or earn them through Campaign Operations.
                </p>
              </TacticalFrame>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {inventory.packConfigs.map((pc) => {
                  const qty = inventory.packs?.[pc.packSlug] ?? 0;
                  const fixedCount = pc.guaranteedPilotIds?.length ?? 0;
                  const randCount = pc.cardsPerPack ?? 0;
                  const modeBadge =
                    pc.packMode === 'curated'
                      ? 'Curated'
                      : pc.packMode === 'hybrid'
                      ? 'Hybrid'
                      : 'Random';
                  const guaranteedPilots = (pc.guaranteedPilotIds ?? [])
                    .map((id) => pilotsById.get(id))
                    .filter((p): p is PilotProfile => Boolean(p));

                  return (
                    <TacticalFrame
                      key={pc.packSlug}
                      variant="telemetry"
                      chamfer="md"
                      accent={qty > 0 ? 'amber' : 'none'}
                      contentClassName="p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="flex flex-col gap-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <Badge
                                variant="outline"
                                className="rounded-none font-mono text-[9px] uppercase border-[var(--spa-border-cyan)] text-[var(--spa-cyan)]"
                              >
                                {modeBadge}
                              </Badge>
                              {pc.guaranteedRankSlug && pc.guaranteedRankCount > 0 && (
                                <Badge
                                  variant="outline"
                                  className="rounded-none font-mono text-[9px] uppercase border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]"
                                >
                                  ★ {pc.guaranteedRankCount}x{' '}
                                  {ranksBySlug.get(pc.guaranteedRankSlug)?.abbreviation ??
                                    pc.guaranteedRankSlug}
                                  {pc.guaranteedRankExact ? '' : '+'}
                                </Badge>
                              )}
                            </div>
                            <h3 className="font-display text-sm font-bold uppercase tracking-[0.06em] text-[var(--spa-text-primary)] mt-1.5 truncate">
                              {pc.displayName}
                            </h3>
                          </div>
                          <Badge
                            variant="outline"
                            className={cn(
                              'rounded-none font-mono text-xs font-bold spa-tabular shrink-0',
                              qty > 0
                                ? 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
                                : 'border-[var(--spa-border-dim)] text-[var(--spa-text-muted)]'
                            )}
                          >
                            x{qty}
                          </Badge>
                        </div>

                        <div className="text-[11px] font-mono text-[var(--spa-text-secondary)] spa-tabular">
                          {pc.packMode === 'curated'
                            ? `${fixedCount} fixed pilot${fixedCount === 1 ? '' : 's'}`
                            : pc.packMode === 'hybrid'
                            ? `${fixedCount} fixed + ${randCount} random`
                            : `${randCount} random pilot${randCount === 1 ? '' : 's'}`}{' '}
                          · +T1:{pc.tier1Grant} T2:{pc.tier2Grant} T3:{pc.tier3Grant}
                        </div>

                        {guaranteedPilots.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {guaranteedPilots.slice(0, 6).map((gp) => (
                              <span
                                key={gp.pilotId}
                                className="px-1.5 py-0.5 spa-surface-well border border-[var(--spa-border-dim)] font-mono text-[10px] text-[var(--spa-text-primary)]"
                              >
                                {gp.name}
                              </span>
                            ))}
                            {guaranteedPilots.length > 6 && (
                              <span className="px-1.5 py-0.5 font-mono text-[10px] text-[var(--spa-text-muted)]">
                                +{guaranteedPilots.length - 6} more
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="pt-2 border-t border-[var(--spa-border-dim)] flex items-center justify-between gap-2">
                        {qty > 0 ? (
                          <ChamferButton
                            type="button"
                            variant="primary"
                            size="sm"
                            disabled={openingPackSlug === pc.packSlug}
                            onClick={() => void handleOpenPack(pc)}
                            className="w-full"
                          >
                            <PackageOpen className="size-3.5" />
                            <span>
                              {openingPackSlug === pc.packSlug ? 'Opening Pack...' : 'Open Pack'}
                            </span>
                          </ChamferButton>
                        ) : (
                          <ChamferButton
                            type="button"
                            variant="telemetry"
                            size="sm"
                            onClick={() => setFilterTab('pilot_pack')}
                            className="w-full"
                          >
                            <span>Acquire in Card Packs</span>
                          </ChamferButton>
                        )}
                      </div>
                    </TacticalFrame>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* STOREFRONT CATALOG */
          <div className="max-w-7xl mx-auto p-4 sm:p-5 flex flex-col gap-5">
            {catalogError && (
              <TelemetryWell tone="amber">
                <div className="text-xs font-mono text-amber-200">{catalogError}</div>
              </TelemetryWell>
            )}

            {/* Dedicated Featured Hero (separate from paginated grid — BUG-04) */}
            {featured &&
              !debouncedSearch &&
              (filterTab === 'all' || featured.itemType === filterTab) && (
                <section aria-label="Featured Drop">{renderListingCard(featured, true)}</section>
              )}

            {/* Main Grid */}
            {loading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-72 spa-surface-well spa-chamfer-md border border-[var(--spa-border-dim)] animate-pulse"
                  />
                ))}
              </div>
            ) : items.length === 0 ? (
              <TacticalFrame variant="telemetry" chamfer="md" contentClassName="p-8 text-center gap-2">
                <Package className="size-8 mx-auto text-[var(--spa-text-muted)]" />
                <div className="font-display text-sm uppercase tracking-wider text-[var(--spa-text-primary)]">
                  No Active Listings Found
                </div>
                <p className="text-xs font-mono text-[var(--spa-text-muted)]">
                  {debouncedSearch
                    ? `No pilots or packs matched "${debouncedSearch}".`
                    : 'Admins can list Pilot Card Packs and individual Pilots from the Admin Storefront manager.'}
                </p>
              </TacticalFrame>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {items.map((item) => renderListingCard(item, false))}
              </div>
            )}

            {hasMore && (
              <div className="flex justify-center pt-2">
                <ChamferButton
                  type="button"
                  variant="telemetry"
                  size="sm"
                  disabled={loadingMore}
                  onClick={() => void handleLoadMore()}
                >
                  {loadingMore ? 'Loading More...' : 'Load More Listings'}
                </ChamferButton>
              </div>
            )}
          </div>
        )}
      </ScrollArea>

      {/* Cart & Space Bucks Checkout Dialog */}
      <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DialogContent className="sm:max-w-lg border-0 bg-transparent p-0 shadow-none">
          <TacticalFrame variant="bulkhead" chamfer="lg" accent="cyan" contentClassName="p-5 gap-4">
            <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
              <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-cyan)] flex items-center gap-1.5">
                <ShoppingCart className="size-3.5" />
                <span>Requisition Cart · Space Bucks Checkout</span>
              </DialogDescription>
              <DialogTitle className="font-display text-lg font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
                Your Cart ({cartCount})
              </DialogTitle>
            </DialogHeader>

            {lastOrder && cartItems.length === 0 ? (
              <div className="flex flex-col gap-3">
                <TelemetryWell tone="emerald">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="size-5 text-emerald-400 shrink-0 mt-0.5" />
                    <div className="text-xs font-mono space-y-1">
                      <div className="font-bold text-emerald-200 uppercase">
                        Order #{lastOrder.id} Fulfilled Immediately
                      </div>
                      <div className="text-slate-300">
                        Total Charged: {formatSpaceBucks(lastOrder.totalCents)} · Remaining Balance:{' '}
                        {formatSpaceBucks(balanceCents)}
                      </div>
                      <div className="text-slate-400">
                        Purchased Pilots and Requisition Packs are now in your Barracks inventory.
                      </div>
                    </div>
                  </div>
                </TelemetryWell>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <ChamferButton
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setDrawerOpen(false);
                      setFilterTab('unopened_packs');
                      void loadPackBay();
                    }}
                  >
                    <PackageOpen className="size-3.5" />
                    <span>Open Unopened Packs</span>
                  </ChamferButton>
                  {onOpenBarracks && (
                    <ChamferButton
                      type="button"
                      variant="telemetry"
                      size="sm"
                      onClick={() => {
                        setDrawerOpen(false);
                        onOpenBarracks();
                      }}
                    >
                      Open Fleet Barracks
                    </ChamferButton>
                  )}
                  <ChamferButton
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setDrawerOpen(false)}
                  >
                    Continue Browsing
                  </ChamferButton>
                </div>
              </div>
            ) : cartItems.length === 0 ? (
              <div className="py-8 text-center font-mono text-xs text-[var(--spa-text-muted)]">
                Your cart is empty. Add Pilot Card Packs or Pilots from the Storefront.
              </div>
            ) : (
              <div className="flex flex-col gap-3.5">
                <ScrollArea className="max-h-60 pr-2">
                  <div className="flex flex-col gap-2">
                    {cartItems.map((entry) => (
                      <div
                        key={entry.listingId}
                        className="spa-surface-well spa-chamfer-sm p-2.5 flex items-center justify-between gap-2.5 border border-[var(--spa-border-dim)]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-slate-100 truncate">
                            {entry.listing.title}
                          </div>
                          <div className="text-[10px] font-mono text-[var(--spa-amber-hot)]">
                            {formatSpaceBucks(entry.listing.priceCents)} each
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            type="button"
                            size="icon"
                            variant="outline"
                            className="size-6 border-slate-700"
                            onClick={() => setQuantity(entry.listingId, entry.quantity - 1)}
                          >
                            <Minus className="size-3" />
                          </Button>
                          <span className="w-7 text-center font-mono text-xs text-slate-100">
                            {entry.quantity}
                          </span>
                          <Button
                            type="button"
                            size="icon"
                            variant="outline"
                            className="size-6 border-slate-700"
                            onClick={() => setQuantity(entry.listingId, entry.quantity + 1)}
                          >
                            <Plus className="size-3" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="size-6 text-rose-400 hover:text-rose-300"
                            onClick={() => removeItem(entry.listingId)}
                          >
                            <Trash2 className="size-3" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </ScrollArea>

                {/* Promo Code */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Tag className="size-3.5 text-[var(--spa-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <Input
                        value={promoInput}
                        onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                        placeholder="Promo code..."
                        className="h-8 pl-8 text-xs font-mono uppercase bg-[rgba(7,11,20,0.9)] border-[var(--spa-border-dim)]"
                      />
                    </div>
                    <ChamferButton
                      type="button"
                      variant="telemetry"
                      size="sm"
                      disabled={validatingPromo || !promoInput.trim()}
                      onClick={() => void handleApplyPromo()}
                    >
                      Apply
                    </ChamferButton>
                  </div>

                  {appliedPromo && (
                    <div className="flex items-center justify-between text-[11px] font-mono text-emerald-300 px-1">
                      <span>
                        Promo <strong>{appliedPromo.code}</strong> ({appliedPromo.discountPercent}% OFF) applied
                      </span>
                      <button
                        type="button"
                        onClick={clearPromo}
                        className="text-slate-400 hover:text-white cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                  {promoError && (
                    <div className="text-[11px] font-mono text-rose-300 px-1">{promoError}</div>
                  )}
                </div>

                {/* Totals */}
                <TelemetryWell tone="cyan" compact>
                  <div className="flex flex-col gap-1 text-xs font-mono">
                    <div className="flex justify-between text-slate-300">
                      <span>Subtotal</span>
                      <span>{formatSpaceBucks(totals.subtotalCents)}</span>
                    </div>
                    {totals.discountCents > 0 && (
                      <div className="flex justify-between text-emerald-300">
                        <span>Promo Discount</span>
                        <span>-{formatSpaceBucks(totals.discountCents)}</span>
                      </div>
                    )}
                    <div className="flex justify-between font-bold text-sm text-[var(--spa-amber-hot)] border-t border-[var(--spa-border-dim)] pt-1 mt-0.5">
                      <span>Total Due</span>
                      <span>{formatSpaceBucks(totals.totalCents)}</span>
                    </div>
                    <div className="flex justify-between text-[11px] text-slate-400">
                      <span>Your Space Bucks Balance</span>
                      <span className={insufficientFunds ? 'text-rose-400 font-bold' : 'text-emerald-300'}>
                        {formatSpaceBucks(balanceCents)}
                      </span>
                    </div>
                  </div>
                </TelemetryWell>

                {checkoutError && (
                  <div className="text-xs font-mono text-rose-300 bg-rose-950/40 border border-rose-500/40 px-2.5 py-1.5 rounded">
                    {checkoutError}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-xs font-mono text-slate-400"
                    onClick={clearCart}
                  >
                    Clear Cart
                  </Button>

                  <div className="flex items-center gap-2">
                    {insufficientFunds ? (
                      <ChamferButton
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          setDrawerOpen(false);
                          setWalletModalOpen(true);
                        }}
                      >
                        <Coins className="size-3.5" />
                        <span>Get Space Bucks</span>
                      </ChamferButton>
                    ) : (
                      <ChamferButton
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={checkingOut}
                        onClick={() => void handleCheckout()}
                      >
                        <Coins className="size-3.5" />
                        <span>{checkingOut ? 'Processing...' : 'Purchase with Space Bucks'}</span>
                      </ChamferButton>
                    )}
                  </div>
                </div>
              </div>
            )}
          </TacticalFrame>
        </DialogContent>
      </Dialog>

      {/* Space Bucks Wallet & 1:1 Top-Up Dialog */}
      <Dialog open={walletModalOpen} onOpenChange={setWalletModalOpen}>
        <DialogContent className="sm:max-w-xl border-0 bg-transparent p-0 shadow-none">
          <TacticalFrame variant="bulkhead" chamfer="lg" accent="amber" contentClassName="p-5 gap-4">
            <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
              <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-amber-hot)] flex items-center gap-1.5">
                <Coins className="size-3.5" />
                <span>Premium Currency Treasury · 1:1 USD Parity</span>
              </DialogDescription>
              <DialogTitle className="font-display text-lg font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
                Space Bucks Balance: {formatSpaceBucks(balanceCents)}
              </DialogTitle>
            </DialogHeader>

            {/* Space Bucks Bundles */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono uppercase tracking-wider text-slate-300">
                  Real-Money Space Bucks Bundles
                </span>
                <Badge
                  variant="outline"
                  className={cn(
                    'text-[10px] font-mono',
                    stripeEnabled
                      ? 'border-emerald-500/50 text-emerald-300'
                      : 'border-amber-500/50 text-amber-200'
                  )}
                >
                  {stripeEnabled ? 'Stripe Ready' : 'Admin Mint Only (Stripe Offline)'}
                </Badge>
              </div>

              {bundlesLoading ? (
                <div className="text-xs font-mono text-slate-400 py-3">Loading bundles...</div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {bundles.map((b) => (
                    <div
                      key={b.slug}
                      className="spa-surface-well spa-chamfer-sm p-3 border border-[var(--spa-border-dim)] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[var(--spa-amber-hot)] font-mono">
                          {formatSpaceBucks(b.spaceBucksCents + b.bonusCents)}
                        </div>
                        <div className="text-[11px] text-slate-200 truncate">{b.displayName}</div>
                        {b.bonusCents > 0 && (
                          <div className="text-[10px] font-mono text-emerald-300">
                            Includes +{formatSpaceBucks(b.bonusCents)} bonus
                          </div>
                        )}
                      </div>
                      <ChamferButton
                        type="button"
                        variant={stripeEnabled ? 'primary' : 'ghost'}
                        size="sm"
                        disabled={!stripeEnabled}
                        title={
                          stripeEnabled
                            ? `Purchase ${b.displayName} for ${formatUsdCents(b.usdCents)}`
                            : 'Configure STRIPE_SECRET_KEY & STRIPE_WEBHOOK_SECRET on server to enable real-money top-ups'
                        }
                      >
                        <CreditCard className="size-3" />
                        <span>{formatUsdCents(b.usdCents)}</span>
                      </ChamferButton>
                    </div>
                  ))}
                </div>
              )}
              {!stripeEnabled && (
                <p className="text-[10px] font-mono text-slate-400 leading-relaxed">
                  Real-money Stripe purchases are currently disabled on this server. A Super Admin can mint or grant Space Bucks directly from Accounts Admin.
                </p>
              )}
            </div>

            {/* Immutable Ledger */}
            <div className="flex flex-col gap-1.5">
              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-300">
                Recent Ledger Activity
              </div>
              <ScrollArea className="max-h-44 spa-surface-well spa-chamfer-sm border border-[var(--spa-border-dim)] p-2">
                {ledger.length === 0 ? (
                  <div className="text-[11px] font-mono text-slate-500 py-4 text-center">
                    No Space Bucks transactions recorded yet.
                  </div>
                ) : (
                  <div className="flex flex-col divide-y divide-slate-800/70">
                    {ledger.map((e) => (
                      <div key={e.id} className="py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono">
                        <div className="min-w-0">
                          <div className="text-slate-200 truncate">
                            {e.note || e.reason.replace(/_/g, ' ')}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {new Date(e.createdAt).toLocaleString()}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className={e.deltaCents >= 0 ? 'text-emerald-300 font-bold' : 'text-rose-300 font-bold'}>
                            {e.deltaCents >= 0 ? '+' : ''}
                            {formatSpaceBucks(e.deltaCents)}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            Bal: {formatSpaceBucks(e.balanceAfterCents)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </ScrollArea>
            </div>
          </TacticalFrame>
        </DialogContent>
      </Dialog>

      {/* Player Order History Dialog */}
      <Dialog open={ordersOpen} onOpenChange={setOrdersOpen}>
        <DialogContent className="sm:max-w-lg border-0 bg-transparent p-0 shadow-none">
          <TacticalFrame variant="bulkhead" chamfer="lg" accent="cyan" contentClassName="p-5 gap-4">
            <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
              <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-cyan)] flex items-center gap-1.5">
                <Receipt className="size-3.5" />
                <span>Verified Fulfillment Archive</span>
              </DialogDescription>
              <DialogTitle className="font-display text-lg font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
                Your Store Orders
              </DialogTitle>
            </DialogHeader>

            <ScrollArea className="max-h-80 pr-2">
              {ordersLoading ? (
                <div className="py-6 text-center font-mono text-xs text-slate-400">
                  Loading orders...
                </div>
              ) : orders.length === 0 ? (
                <div className="py-6 text-center font-mono text-xs text-slate-500">
                  You haven&apos;t placed any Storefront orders yet.
                </div>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {orders.map((ord) => (
                    <div
                      key={ord.id}
                      className="spa-surface-well spa-chamfer-sm p-3 border border-[var(--spa-border-dim)] flex flex-col gap-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-mono">
                        <span className="font-bold text-slate-100">Order #{ord.id}</span>
                        <Badge variant="outline" className="text-[10px] border-emerald-500/45 text-emerald-300 uppercase">
                          {ord.status}
                        </Badge>
                      </div>
                      <div className="text-[10px] font-mono text-slate-400">
                        {new Date(ord.createdAt).toLocaleString()}
                        {ord.promoCodeSnapshot ? ` · Promo: ${ord.promoCodeSnapshot}` : ''}
                      </div>
                      <div className="flex flex-col gap-0.5 pt-1 border-t border-slate-800/70">
                        {ord.items.map((it) => (
                          <div key={it.id} className="flex justify-between text-[11px] font-mono text-slate-300">
                            <span className="truncate">
                              {it.quantity}x {it.titleSnapshot}
                            </span>
                            <span className="shrink-0 ml-2">
                              {formatSpaceBucks(it.unitPriceCents * it.quantity)}
                            </span>
                          </div>
                        ))}
                      </div>
                      <div className="flex justify-between text-xs font-mono font-bold text-[var(--spa-amber-hot)] pt-1 border-t border-slate-800/70">
                        <span>Total Paid</span>
                        <span>{formatSpaceBucks(ord.totalCents)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </ScrollArea>
          </TacticalFrame>
        </DialogContent>
      </Dialog>
    </div>
  );
};
