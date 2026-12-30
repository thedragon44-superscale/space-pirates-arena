// src/components/store/storefront/dialogs/StoreWalletDialog.tsx
import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Coins, CreditCard, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ChamferButton, TacticalFrame, TelemetryWell } from '@/components/ui/tactical';
import { cn } from '@/lib/utils';
import { useStoreCartStore } from '../../../../config/storeCartStore';
import {
  type SpaceBucksBundle,
  createSpaceBucksStripeSession,
  fetchSpaceBucksBundles,
  formatSpaceBucks,
  formatUsdCents,
} from '../../../../services/storeService';

export const StoreWalletDialog: React.FC = () => {
  const walletModalOpen = useStoreCartStore((s) => s.walletModalOpen);
  const setWalletModalOpen = useStoreCartStore((s) => s.setWalletModalOpen);
  const balanceCents = useStoreCartStore((s) => s.balanceCents);
  const stripeEnabled = useStoreCartStore((s) => s.stripeEnabled);
  const ledger = useStoreCartStore((s) => s.ledger);
  const refreshWallet = useStoreCartStore((s) => s.refreshWallet);

  const [bundles, setBundles] = useState<SpaceBucksBundle[]>([]);
  const [bundlesLoading, setBundlesLoading] = useState(false);
  const [bundlesError, setBundlesError] = useState<string | null>(null);
  const [purchasingBundleSlug, setPurchasingBundleSlug] = useState<string | null>(null);
  const [topupError, setTopupError] = useState<string | null>(null);
  const [topupNotice, setTopupNotice] = useState<{
    bundleName: string;
    topupOrderId: number;
    usdCents: number;
    spaceBucksCents: number;
    checkoutUrl?: string;
  } | null>(null);

  const loadBundles = useCallback(() => {
    setBundlesLoading(true);
    setBundlesError(null);
    fetchSpaceBucksBundles()
      .then((res) => setBundles(res.bundles ?? []))
      .catch((e) => {
        setBundles([]);
        setBundlesError(e instanceof Error ? e.message : 'Failed to load Space Bucks bundles.');
      })
      .finally(() => setBundlesLoading(false));
  }, []);

  useEffect(() => {
    if (!walletModalOpen) return;
    setTopupError(null);
    setTopupNotice(null);
    void refreshWallet();
    loadBundles();
  }, [walletModalOpen, refreshWallet, loadBundles]);

  const handlePurchaseBundle = async (bundle: SpaceBucksBundle) => {
    if (!stripeEnabled || purchasingBundleSlug) return;
    setPurchasingBundleSlug(bundle.slug);
    setTopupError(null);
    setTopupNotice(null);
    try {
      const session = await createSpaceBucksStripeSession(bundle.slug);
      const extended = session as typeof session & { checkoutUrl?: string; url?: string };
      const checkoutUrl = extended.checkoutUrl || extended.url;
      setTopupNotice({
        bundleName: bundle.displayName,
        topupOrderId: session.topupOrderId,
        usdCents: session.usdCents,
        spaceBucksCents: session.spaceBucksCents,
        checkoutUrl,
      });
      if (checkoutUrl) {
        const win = window.open(checkoutUrl, '_blank', 'noopener,noreferrer');
        if (!win) {
          window.location.assign(checkoutUrl);
        }
      }
    } catch (err) {
      setTopupError(err instanceof Error ? err.message : 'Failed to initiate Stripe top-up.');
    } finally {
      setPurchasingBundleSlug(null);
    }
  };

  return (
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

            {bundlesError ? (
              <div className="spa-surface-well spa-chamfer-sm p-3 border border-[var(--spa-border-danger)] flex items-center justify-between gap-2 text-xs font-mono text-[var(--spa-danger)]">
                <span className="truncate">{bundlesError}</span>
                <ChamferButton
                  type="button"
                  variant="telemetry"
                  size="xs"
                  disabled={bundlesLoading}
                  onClick={loadBundles}
                >
                  <RefreshCw className={cn('size-3', bundlesLoading && 'animate-spin')} />
                  <span>Retry</span>
                </ChamferButton>
              </div>
            ) : bundlesLoading ? (
              <div className="text-xs font-mono text-slate-400 py-3">Loading bundles...</div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {bundles.map((b) => {
                  const isBuying = purchasingBundleSlug === b.slug;
                  return (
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
                        disabled={!stripeEnabled || Boolean(purchasingBundleSlug)}
                        onClick={() => void handlePurchaseBundle(b)}
                        title={
                          stripeEnabled
                            ? `Purchase ${b.displayName} for ${formatUsdCents(b.usdCents)}`
                            : 'Configure STRIPE_SECRET_KEY & STRIPE_WEBHOOK_SECRET on server to enable real-money top-ups'
                        }
                      >
                        <CreditCard className="size-3" />
                        <span>{isBuying ? 'Starting...' : formatUsdCents(b.usdCents)}</span>
                      </ChamferButton>
                    </div>
                  );
                })}
              </div>
            )}
            {topupError && (
              <div className="text-xs font-mono text-rose-300 bg-rose-950/40 border border-rose-500/40 px-2.5 py-1.5 rounded flex items-center gap-1.5">
                <AlertTriangle className="size-3.5 shrink-0" />
                <span>{topupError}</span>
              </div>
            )}
            {topupNotice && (
              <TelemetryWell tone="emerald" compact>
                <div className="flex flex-col gap-1 text-[11px] font-mono">
                  <div className="text-emerald-200 font-bold">
                    Top-Up Order #{topupNotice.topupOrderId} Initiated ({topupNotice.bundleName})
                  </div>
                  <div className="text-slate-300">
                    {formatUsdCents(topupNotice.usdCents)} → {formatSpaceBucks(topupNotice.spaceBucksCents)}.
                    {topupNotice.checkoutUrl
                      ? ' Complete payment in the opened Stripe checkout window, then refresh your balance.'
                      : ' Stripe PaymentIntent created — balance updates automatically upon payment settlement.'}
                  </div>
                  <div className="flex items-center gap-2 pt-0.5">
                    {topupNotice.checkoutUrl && (
                      <a
                        href={topupNotice.checkoutUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[var(--spa-cyan)] underline hover:brightness-110"
                      >
                        Open Stripe Checkout
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => void refreshWallet()}
                      className="text-[var(--spa-amber-hot)] underline hover:brightness-110 cursor-pointer"
                    >
                      Refresh Balance
                    </button>
                  </div>
                </div>
              </TelemetryWell>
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
                    <div
                      key={e.id}
                      className="py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono"
                    >
                      <div className="min-w-0">
                        <div className="text-slate-200 truncate">
                          {e.note || e.reason.replace(/_/g, ' ')}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {new Date(e.createdAt).toLocaleString()}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div
                          className={
                            e.deltaCents >= 0
                              ? 'text-emerald-300 font-bold'
                              : 'text-rose-300 font-bold'
                          }
                        >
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
  );
};
