// src/components/admin/panels/storefrontAdmin/StorefrontOrdersTab.tsx
import React from 'react';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { type StoreOrder, formatSpaceBucks } from '@/services/storeService';
import { DeckButton, DeckIconButton, TacticalSegmentedControl } from '../../ui';

export interface StorefrontOrdersTabProps {
  orders: StoreOrder[];
  filteredOrders: StoreOrder[];
  pagedOrders: StoreOrder[];
  orderQuery: string;
  orderStatusFilter: string;
  orderStatuses: Array<{ value: string; label: string }>;
  orderFetchLimit: number;
  clampedOrderPage: number;
  totalOrderPages: number;
  loading: boolean;
  onOrderQueryChange: (q: string) => void;
  onOrderStatusFilterChange: (status: string) => void;
  onLoadMoreOrders: () => void;
  onPrevPage: () => void;
  onNextPage: () => void;
}

export const StorefrontOrdersTab: React.FC<StorefrontOrdersTabProps> = ({
  orders,
  filteredOrders,
  pagedOrders,
  orderQuery,
  orderStatusFilter,
  orderStatuses,
  orderFetchLimit,
  clampedOrderPage,
  totalOrderPages,
  loading,
  onOrderQueryChange,
  onOrderStatusFilterChange,
  onLoadMoreOrders,
  onPrevPage,
  onNextPage,
}) => (
  <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
    <div className="shrink-0 px-4 py-2.5 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] flex flex-wrap items-center justify-between gap-2.5">
      <div className="relative flex-1 min-w-[200px] max-w-md">
        <Search className="size-3.5 text-[var(--spa-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={orderQuery}
          onChange={(e) => onOrderQueryChange(e.target.value)}
          placeholder="Search order #, buyer, item, or promo code..."
          className="spa-input-deck h-7 w-full pl-8 pr-7 font-mono text-[11px]"
        />
        {orderQuery && (
          <button
            type="button"
            onClick={() => onOrderQueryChange('')}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] cursor-pointer"
          >
            <X className="size-3" />
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <TacticalSegmentedControl
          value={orderStatusFilter}
          onValueChange={onOrderStatusFilterChange}
          options={orderStatuses}
          accent="cyan"
          size="sm"
          ariaLabel="Order Status Filter"
        />
        {orders.length >= orderFetchLimit && (
          <DeckButton
            type="button"
            size="sm"
            variant="secondary"
            disabled={loading}
            onClick={onLoadMoreOrders}
          >
            Load More ({orderFetchLimit}+)
          </DeckButton>
        )}
      </div>
    </div>

    <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-2">
      {pagedOrders.map((o) => (
        <div
          key={o.id}
          className="p-3 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] flex flex-col gap-1.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
            <div className="flex items-center gap-2">
              <span className="font-bold text-[var(--spa-text-primary)] select-text">
                Order #{o.id}
              </span>
              <span className="text-[var(--spa-cyan)] select-text">
                {o.buyerUsername || `Player #${o.buyerId}`}
              </span>
              <span className="px-1.5 py-0.5 bg-[var(--spa-emerald-dim)] border border-[var(--spa-emerald)] text-[10px] font-bold text-[var(--spa-emerald)] uppercase">
                {o.status}
              </span>
            </div>
            <span className="font-bold text-[var(--spa-amber-hot)] spa-tabular">
              {formatSpaceBucks(o.totalCents)}
            </span>
          </div>
          <div className="text-[10px] font-mono text-[var(--spa-text-secondary)]">
            {new Date(o.createdAt).toLocaleString()}
            {o.promoCodeSnapshot
              ? ` · Promo ${o.promoCodeSnapshot} (-${formatSpaceBucks(o.discountCents)})`
              : ''}
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {o.items.map((it) => (
              <span
                key={it.id}
                className="px-2 py-0.5 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] font-mono text-[10px] text-[var(--spa-text-primary)] spa-tabular"
              >
                {it.quantity}x {it.titleSnapshot} ({formatSpaceBucks(it.unitPriceCents)})
              </span>
            ))}
          </div>
        </div>
      ))}
      {pagedOrders.length === 0 && (
        <div className="text-xs font-mono text-[var(--spa-text-muted)] py-10 text-center border-2 border-dashed border-[var(--spa-border-dim)]">
          No storefront orders match current filters.
        </div>
      )}
    </div>

    <div className="shrink-0 px-4 py-2 border-t-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] flex items-center justify-between font-mono text-[11px] text-[var(--spa-text-secondary)] spa-tabular">
      <span>
        Showing {pagedOrders.length} of {filteredOrders.length} matching orders
      </span>
      <div className="flex items-center gap-1.5">
        <DeckIconButton
          type="button"
          size="sm"
          variant="secondary"
          disabled={clampedOrderPage <= 1}
          ariaLabel="Previous page"
          onClick={onPrevPage}
        >
          <ChevronLeft className="size-3.5" />
        </DeckIconButton>
        <span className="px-2 font-bold text-[var(--spa-text-primary)]">
          PAGE {clampedOrderPage} / {totalOrderPages}
        </span>
        <DeckIconButton
          type="button"
          size="sm"
          variant="secondary"
          disabled={clampedOrderPage >= totalOrderPages}
          ariaLabel="Next page"
          onClick={onNextPage}
        >
          <ChevronRight className="size-3.5" />
        </DeckIconButton>
      </div>
    </div>
  </div>
);
