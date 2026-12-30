// src/components/store/storefront/StoreCatalogSection.tsx
import React from 'react';
import { Package } from 'lucide-react';
import { ChamferButton, TacticalFrame, TelemetryWell } from '@/components/ui/tactical';
import type { StoreListing } from '../../../services/storeService';
import { StoreListingCard } from './StoreListingCard';
import type { StoreFilterTab } from './storefrontTypes';

export interface StoreCatalogSectionProps {
  filterTab: Exclude<StoreFilterTab, 'unopened_packs'>;
  debouncedSearch: string;
  items: StoreListing[];
  featured: StoreListing | null;
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  catalogError: string | null;
  cartQtyByListingId: Map<number, number>;
  onLoadMore: () => void;
  onInspect: (listing: StoreListing) => void;
  onAddToCart: (listing: StoreListing) => void;
  onBuyNow: (listing: StoreListing) => void;
}

export const StoreCatalogSection: React.FC<StoreCatalogSectionProps> = ({
  filterTab,
  debouncedSearch,
  items,
  featured,
  loading,
  loadingMore,
  hasMore,
  catalogError,
  cartQtyByListingId,
  onLoadMore,
  onInspect,
  onAddToCart,
  onBuyNow,
}) => {
  return (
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
          <section aria-label="Featured Drop">
            <StoreListingCard
              key={`hero-${featured.id}`}
              listing={featured}
              isHero
              inCartQty={cartQtyByListingId.get(featured.id) ?? 0}
              onInspect={onInspect}
              onAddToCart={onAddToCart}
              onBuyNow={onBuyNow}
            />
          </section>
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
          {items.map((item) => (
            <StoreListingCard
              key={item.id}
              listing={item}
              inCartQty={cartQtyByListingId.get(item.id) ?? 0}
              onInspect={onInspect}
              onAddToCart={onAddToCart}
              onBuyNow={onBuyNow}
            />
          ))}
        </div>
      )}

      {hasMore && (
        <div className="flex justify-center pt-2">
          <ChamferButton
            type="button"
            variant="telemetry"
            size="sm"
            disabled={loadingMore}
            onClick={onLoadMore}
          >
            {loadingMore ? 'Loading More...' : 'Load More Listings'}
          </ChamferButton>
        </div>
      )}
    </div>
  );
};
