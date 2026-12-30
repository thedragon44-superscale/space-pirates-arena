// src/components/store/storefront/StorefrontView.tsx
// Fleet's Mercy Digital Storefront for Pilots & Pilot Card Packs (transacted in Space Bucks).
// Enforces CLI_HANDOFF fixes: separate Featured hero slot (BUG-04), cursor pagination (PERF-04),
// debounced AbortController search (PERF-06), working Buy Now (BUG-10), integer-cent math (BUG-06).
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Coins,
  PackageOpen,
  Receipt,
  RefreshCw,
  Search,
  ShoppingCart,
  X,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ChamferButton, SecondaryWorkbenchBar } from '@/components/ui/tactical';
import { cn } from '@/lib/utils';
import { useSubmodeTag } from '../../../config/shellStore';
import { countEnabledUnopenedPacks, useStoreCartStore } from '../../../config/storeCartStore';
import {
  type PlayerPilotCatalogResponse,
  type PlayerPilotInventory,
  fetchPlayerPilotCatalog,
  fetchPlayerPilotInventory,
} from '../../../services/pilotFleetService';
import {
  type StoreListing,
  fetchStoreCatalog,
  formatSpaceBucks,
} from '../../../services/storeService';
import type { PlayerSession } from '../../../services/walletService';
import { StoreCatalogSection } from './StoreCatalogSection';
import { UnopenedPacksBay } from './UnopenedPacksBay';
import { StoreCartDialog } from './dialogs/StoreCartDialog';
import { StoreListingInspectDialog } from './dialogs/StoreListingInspectDialog';
import { StoreOrdersDialog } from './dialogs/StoreOrdersDialog';
import { StoreWalletDialog } from './dialogs/StoreWalletDialog';
import { type StoreFilterTab, buildPilotLookupMaps } from './storefrontTypes';

export interface StorefrontViewProps {
  player: PlayerSession;
  exitLabel?: string;
  onExit: () => void;
  onOpenBarracks?: () => void;
}

export const StorefrontView: React.FC<StorefrontViewProps> = ({
  exitLabel = 'Main Menu',
  onExit,
  onOpenBarracks,
}) => {
  useSubmodeTag('Requisition Store');

  const balanceCents = useStoreCartStore((s) => s.balanceCents);
  const cartItems = useStoreCartStore((s) => s.items);
  const setDrawerOpen = useStoreCartStore((s) => s.setDrawerOpen);
  const setWalletModalOpen = useStoreCartStore((s) => s.setWalletModalOpen);
  const addItem = useStoreCartStore((s) => s.addItem);
  const buyNow = useStoreCartStore((s) => s.buyNow);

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

  // Dialog state
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [inspectListing, setInspectListing] = useState<StoreListing | null>(null);

  // Unopened Packs Bay & pilot lookup state
  const [pilotCatalog, setPilotCatalog] = useState<PlayerPilotCatalogResponse | null>(null);
  const [inventory, setInventory] = useState<PlayerPilotInventory | null>(null);
  const [packsLoading, setPacksLoading] = useState(false);
  const [packsError, setPacksError] = useState<string | null>(null);

  const loadPackBay = useCallback(async () => {
    setPacksLoading(true);
    setPacksError(null);
    try {
      const [cat, inv] = await Promise.all([
        fetchPlayerPilotCatalog(),
        fetchPlayerPilotInventory(),
      ]);
      setPilotCatalog(cat);
      setInventory(inv);
      useStoreCartStore.getState().setUnopenedPacksCount(countEnabledUnopenedPacks(inv));
    } catch (err) {
      setPacksError(err instanceof Error ? err.message : 'Failed to load requisition pack inventory.');
    } finally {
      setPacksLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPackBay();
  }, [loadPackBay]);

  const totalUnopenedPacks = useMemo(
    () => countEnabledUnopenedPacks(inventory),
    [inventory]
  );

  const lookups = useMemo(() => buildPilotLookupMaps(pilotCatalog), [pilotCatalog]);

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

  const handleLoadMore = useCallback(async () => {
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
  }, [hasMore, nextCursor, loadingMore, filterTab, debouncedSearch]);

  const cartQtyByListingId = useMemo(() => {
    const m = new Map<number, number>();
    for (const entry of cartItems) {
      m.set(entry.listingId, entry.quantity);
    }
    return m;
  }, [cartItems]);

  const cartCount = useMemo(
    () => cartItems.reduce((sum, it) => sum + it.quantity, 0),
    [cartItems]
  );

  const handleAddToCart = useCallback(
    (listing: StoreListing) => {
      addItem(listing, 1);
    },
    [addItem]
  );

  const handleBuyNow = useCallback(
    (listing: StoreListing) => {
      buyNow(listing);
    },
    [buyNow]
  );

  const handleCheckoutSuccess = useCallback(() => {
    void loadCatalog();
    void loadPackBay();
  }, [loadCatalog, loadPackBay]);

  const handleOpenUnopenedPacks = useCallback(() => {
    setDrawerOpen(false);
    setFilterTab('unopened_packs');
    void loadPackBay();
  }, [setDrawerOpen, loadPackBay]);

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
              <div className="flex items-center gap-1.5">
                <div className="relative w-32 sm:w-44 lg:w-56">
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
          <UnopenedPacksBay
            inventory={inventory}
            totalUnopenedPacks={totalUnopenedPacks}
            packsLoading={packsLoading}
            packsError={packsError}
            lookups={lookups}
            onRefresh={() => void loadPackBay()}
            onInventoryUpdated={setInventory}
            onBrowseCardPacks={() => setFilterTab('pilot_pack')}
          />
        ) : (
          <StoreCatalogSection
            filterTab={filterTab}
            debouncedSearch={debouncedSearch}
            items={items}
            featured={featured}
            loading={loading}
            loadingMore={loadingMore}
            hasMore={hasMore}
            catalogError={catalogError}
            cartQtyByListingId={cartQtyByListingId}
            onLoadMore={() => void handleLoadMore()}
            onInspect={setInspectListing}
            onAddToCart={handleAddToCart}
            onBuyNow={handleBuyNow}
          />
        )}
      </ScrollArea>

      <StoreCartDialog
        onCheckoutSuccess={handleCheckoutSuccess}
        onOpenUnopenedPacks={handleOpenUnopenedPacks}
        onOpenBarracks={onOpenBarracks}
      />

      <StoreWalletDialog />

      <StoreOrdersDialog open={ordersOpen} onOpenChange={setOrdersOpen} />

      <StoreListingInspectDialog
        listing={inspectListing}
        inventory={inventory}
        lookups={lookups}
        onClose={() => setInspectListing(null)}
        onAddToCart={handleAddToCart}
        onBuyNow={handleBuyNow}
      />
    </div>
  );
};
