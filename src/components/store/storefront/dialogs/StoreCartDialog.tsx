// src/components/store/storefront/dialogs/StoreCartDialog.tsx
import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Coins,
  Minus,
  PackageOpen,
  Plus,
  ShoppingCart,
  Tag,
  Trash2,
  UserCheck,
} from 'lucide-react';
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
import { ChamferButton, TacticalFrame, TelemetryWell } from '@/components/ui/tactical';
import { useStoreCartStore } from '../../../../config/storeCartStore';
import { computeClientTotals, formatSpaceBucks } from '../../../../services/storeService';

export interface StoreCartDialogProps {
  onCheckoutSuccess: () => void;
  onOpenUnopenedPacks: () => void;
  onOpenBarracks?: () => void;
}

export const StoreCartDialog: React.FC<StoreCartDialogProps> = ({
  onCheckoutSuccess,
  onOpenUnopenedPacks,
  onOpenBarracks,
}) => {
  const balanceCents = useStoreCartStore((s) => s.balanceCents);
  const cartItems = useStoreCartStore((s) => s.items);
  const drawerOpen = useStoreCartStore((s) => s.drawerOpen);
  const appliedPromo = useStoreCartStore((s) => s.appliedPromo);
  const promoError = useStoreCartStore((s) => s.promoError);
  const checkingOut = useStoreCartStore((s) => s.checkingOut);
  const checkoutError = useStoreCartStore((s) => s.checkoutError);
  const lastOrder = useStoreCartStore((s) => s.lastOrder);

  const setDrawerOpen = useStoreCartStore((s) => s.setDrawerOpen);
  const setWalletModalOpen = useStoreCartStore((s) => s.setWalletModalOpen);
  const setQuantity = useStoreCartStore((s) => s.setQuantity);
  const removeItem = useStoreCartStore((s) => s.removeItem);
  const clearCart = useStoreCartStore((s) => s.clearCart);
  const applyPromo = useStoreCartStore((s) => s.applyPromo);
  const clearPromo = useStoreCartStore((s) => s.clearPromo);
  const checkout = useStoreCartStore((s) => s.checkout);

  const [promoInput, setPromoInput] = useState('');
  const [validatingPromo, setValidatingPromo] = useState(false);

  const cartCount = useMemo(
    () => cartItems.reduce((sum, it) => sum + it.quantity, 0),
    [cartItems]
  );

  const lastOrderHasPack = useMemo(
    () => Boolean(lastOrder?.items?.some((it) => it.itemType === 'pilot_pack')),
    [lastOrder]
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
      onCheckoutSuccess();
    }
  };

  return (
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
                      {lastOrderHasPack
                        ? 'Purchased items are now in your inventory — open your Requisition Packs or visit Fleet Barracks.'
                        : 'Purchased Pilots are now unlocked in your Fleet Barracks roster.'}
                    </div>
                  </div>
                </div>
              </TelemetryWell>

              <div className="flex flex-wrap items-center justify-end gap-2">
                {lastOrderHasPack ? (
                  <>
                    <ChamferButton
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={onOpenUnopenedPacks}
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
                        View in Barracks
                      </ChamferButton>
                    )}
                  </>
                ) : (
                  onOpenBarracks && (
                    <ChamferButton
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setDrawerOpen(false);
                        onOpenBarracks();
                      }}
                    >
                      <UserCheck className="size-3.5" />
                      <span>View in Barracks</span>
                    </ChamferButton>
                  )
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
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleApplyPromo();
                        }
                      }}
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
  );
};
