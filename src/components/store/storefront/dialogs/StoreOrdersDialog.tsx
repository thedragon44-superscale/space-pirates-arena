// src/components/store/storefront/dialogs/StoreOrdersDialog.tsx
import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Receipt, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ChamferButton, TacticalFrame } from '@/components/ui/tactical';
import { cn } from '@/lib/utils';
import {
  type StoreOrder,
  fetchMyStoreOrders,
  formatSpaceBucks,
} from '../../../../services/storeService';

export interface StoreOrdersDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const StoreOrdersDialog: React.FC<StoreOrdersDialogProps> = ({ open, onOpenChange }) => {
  const [orders, setOrders] = useState<StoreOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);

  const loadOrders = useCallback(() => {
    setOrdersLoading(true);
    setOrdersError(null);
    fetchMyStoreOrders(40)
      .then((list) => setOrders(list))
      .catch((e) => {
        setOrders([]);
        setOrdersError(e instanceof Error ? e.message : 'Failed to load order history.');
      })
      .finally(() => setOrdersLoading(false));
  }, []);

  useEffect(() => {
    if (!open) return;
    loadOrders();
  }, [open, loadOrders]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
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
            {ordersError ? (
              <div className="py-6 flex flex-col items-center gap-2 text-center font-mono text-xs text-[var(--spa-danger)]">
                <AlertTriangle className="size-5" />
                <span>{ordersError}</span>
                <ChamferButton
                  type="button"
                  variant="telemetry"
                  size="xs"
                  disabled={ordersLoading}
                  onClick={loadOrders}
                >
                  <RefreshCw className={cn('size-3', ordersLoading && 'animate-spin')} />
                  <span>Retry</span>
                </ChamferButton>
              </div>
            ) : ordersLoading ? (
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
                      <Badge
                        variant="outline"
                        className="text-[10px] border-emerald-500/45 text-emerald-300 uppercase"
                      >
                        {ord.status}
                      </Badge>
                    </div>
                    <div className="text-[10px] font-mono text-slate-400">
                      {new Date(ord.createdAt).toLocaleString()}
                      {ord.promoCodeSnapshot ? ` · Promo: ${ord.promoCodeSnapshot}` : ''}
                    </div>
                    <div className="flex flex-col gap-0.5 pt-1 border-t border-slate-800/70">
                      {ord.items.map((it) => (
                        <div
                          key={it.id}
                          className="flex justify-between text-[11px] font-mono text-slate-300"
                        >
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
  );
};
