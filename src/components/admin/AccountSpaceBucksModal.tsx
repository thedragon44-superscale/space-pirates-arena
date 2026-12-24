// src/components/admin/AccountSpaceBucksModal.tsx
// Super-Admin EXCLUSIVE Space Bucks Treasury Modals:
//   1. AccountSpaceBucksModal: Mint, grant, or debit Space Bucks for a player with audit log.
//   2. SpaceBucksBundlesModal: Regulate 1:1 USD -> Space Bucks Stripe top-up bundles.
import React, { useCallback, useEffect, useState } from 'react';
import { Coins, Minus, Plus, RefreshCw, Trash2 } from 'lucide-react';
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
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Switch } from '@/components/ui/switch';
import { ChamferButton, TacticalFrame } from '@/components/ui/tactical';
import {
  type SpaceBucksBundle,
  type WalletSummary,
  formatSpaceBucks,
  formatUsdCents,
  superAdminAdjustSpaceBucks,
  superAdminDeleteSpaceBucksBundle,
  superAdminFetchPlayerWallet,
  superAdminListSpaceBucksBundles,
  superAdminUpsertSpaceBucksBundle,
} from '../../services/storeService';
import type { PlayerProfile } from '../../services/walletService';

export interface AccountSpaceBucksModalProps {
  target: PlayerProfile | null;
  onClose: () => void;
  onBalanceUpdated?: (playerId: number, nextBalanceCents: number) => void;
}

export const AccountSpaceBucksModal: React.FC<AccountSpaceBucksModalProps> = ({
  target,
  onClose,
  onBalanceUpdated,
}) => {
  const [summary, setSummary] = useState<WalletSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [amountSB, setAmountSB] = useState('10.00');
  const [reason, setReason] = useState('super_admin_mint');
  const [note, setNote] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const loadWallet = useCallback(async (playerId: number) => {
    setLoading(true);
    try {
      const s = await superAdminFetchPlayerWallet(playerId, 40);
      setSummary(s);
    } catch (e) {
      setStatusMsg({
        kind: 'err',
        text: e instanceof Error ? e.message : 'Failed to load player Space Bucks ledger.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!target) {
      setSummary(null);
      setStatusMsg(null);
      return;
    }
    setAmountSB('10.00');
    setReason('super_admin_mint');
    setNote('');
    setStatusMsg(null);
    void loadWallet(target.playerId);
  }, [target, loadWallet]);

  const handleAdjust = async (sign: 1 | -1) => {
    if (!target || saving) return;
    const parsed = Number.parseFloat(amountSB.trim());
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setStatusMsg({ kind: 'err', text: 'Enter a positive Space Bucks amount.' });
      return;
    }
    const deltaCents = Math.round(parsed * 100) * sign;
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await superAdminAdjustSpaceBucks({
        playerId: target.playerId,
        deltaCents,
        reason: reason.trim() || (sign > 0 ? 'super_admin_mint' : 'super_admin_debit'),
        note: note.trim(),
      });
      onBalanceUpdated?.(target.playerId, res.balanceCents);
      await loadWallet(target.playerId);
      setNote('');
      setStatusMsg({
        kind: 'ok',
        text: `${sign > 0 ? 'Minted' : 'Debited'} ${formatSpaceBucks(Math.abs(deltaCents))} — New balance: ${formatSpaceBucks(res.balanceCents)}.`,
      });
    } catch (e) {
      setStatusMsg({
        kind: 'err',
        text: e instanceof Error ? e.message : 'Space Bucks adjustment failed.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg p-0 border-0 bg-transparent shadow-none text-[var(--spa-text-primary)]">
        <TacticalFrame
          variant="bulkhead"
          chamfer="md"
          accent="amber"
          className="w-full"
          contentClassName="p-5 flex flex-col gap-4"
        >
        <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
          <DialogDescription className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--spa-amber)] flex items-center gap-1.5">
            <Coins className="size-3.5" />
            <span>Super-Admin Space Bucks Treasury · 1:1 USD Parity</span>
          </DialogDescription>
          <DialogTitle className="font-display text-base uppercase tracking-wider spa-tabular">
            {target?.username} — {formatSpaceBucks(summary?.balanceCents ?? target?.balanceCents ?? 0)}
          </DialogTitle>
        </DialogHeader>

        {statusMsg && (
          <div
            className={`px-3 py-2 spa-chamfer-sm border font-mono text-xs ${
              statusMsg.kind === 'ok'
                ? 'bg-emerald-950/40 border-emerald-500/45 text-emerald-200'
                : 'bg-rose-950/40 border-rose-500/45 text-rose-200'
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <Label className="text-[10px] font-mono uppercase text-[var(--spa-text-secondary)]">Amount (Space Bucks)</Label>
            <Input
              type="number"
              min="0.01"
              step="0.01"
              value={amountSB}
              onChange={(e) => setAmountSB(e.target.value)}
              className="h-8 rounded-none text-xs font-mono spa-tabular bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)]"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-[10px] font-mono uppercase text-[var(--spa-text-secondary)]">Reason Tag</Label>
            <Input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="h-8 rounded-none text-xs font-mono bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)]"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <Label className="text-[10px] font-mono uppercase text-[var(--spa-text-secondary)]">Audit Note</Label>
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g., Founder grant / Tournament prize / Correction"
            className="h-8 rounded-none text-xs font-mono bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)]"
          />
        </div>

        <div className="flex items-center gap-2">
          <ChamferButton
            type="button"
            size="sm"
            variant="primary"
            disabled={saving}
            onClick={() => void handleAdjust(1)}
            className="flex-1"
          >
            <Plus className="size-3.5" />
            <span>Mint / Grant Space Bucks</span>
          </ChamferButton>
          <ChamferButton
            type="button"
            size="sm"
            variant="danger"
            disabled={saving}
            onClick={() => void handleAdjust(-1)}
            className="flex-1"
          >
            <Minus className="size-3.5" />
            <span>Debit Space Bucks</span>
          </ChamferButton>
        </div>

        <div className="flex flex-col gap-1.5 pt-2 border-t border-[var(--spa-border-dim)]">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase text-[var(--spa-text-secondary)]">
            <span>Immutable Ledger History</span>
            {loading && <RefreshCw className="size-3 animate-spin" />}
          </div>
          <ScrollArea className="max-h-52 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-2">
            {(summary?.ledger ?? []).length === 0 ? (
              <div className="py-5 text-center font-mono text-[11px] text-[var(--spa-text-muted)]">
                No transactions yet.
              </div>
            ) : (
              <div className="flex flex-col divide-y divide-slate-800/70">
                {(summary?.ledger ?? []).map((e) => (
                  <div key={e.id} className="py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono">
                    <div className="min-w-0">
                      <div className="text-slate-200 truncate">
                        {e.note || e.reason}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {new Date(e.createdAt).toLocaleString()}
                        {e.actorUsername ? ` · by ${e.actorUsername}` : ''}
                      </div>
                    </div>
                    <div className="text-right shrink-0 spa-tabular">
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
  );
};

export interface SpaceBucksBundlesModalProps {
  open: boolean;
  onClose: () => void;
}

export const SpaceBucksBundlesModal: React.FC<SpaceBucksBundlesModalProps> = ({
  open,
  onClose,
}) => {
  const [bundles, setBundles] = useState<SpaceBucksBundle[]>([]);
  const [stripeEnabled, setStripeEnabled] = useState(false);
  const [saving, setSaving] = useState(false);
  const [slug, setSlug] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [usdDollars, setUsdDollars] = useState('10.00');
  const [bonusDollars, setBonusDollars] = useState('0.00');
  const [active, setActive] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  const loadBundles = useCallback(async () => {
    try {
      const res = await superAdminListSpaceBucksBundles();
      setBundles(res.bundles ?? []);
      setStripeEnabled(Boolean(res.stripeEnabled));
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Failed to load bundles.');
    }
  }, []);

  useEffect(() => {
    if (open) void loadBundles();
  }, [open, loadBundles]);

  const handleSave = async () => {
    setSaving(true);
    setMsg(null);
    try {
      const usdCents = Math.round(Number.parseFloat(usdDollars) * 100);
      const bonusCents = Math.max(0, Math.round(Number.parseFloat(bonusDollars || '0') * 100));
      if (!Number.isFinite(usdCents) || usdCents < 50) {
        throw new Error('USD price must be at least $0.50.');
      }
      await superAdminUpsertSpaceBucksBundle({
        slug: slug.trim().toLowerCase(),
        displayName: displayName.trim(),
        usdCents,
        spaceBucksCents: usdCents, // Strict 1:1 base parity
        bonusCents,
        isActive: active,
        sortOrder: usdCents,
      });
      setSlug('');
      setDisplayName('');
      setBonusDollars('0.00');
      await loadBundles();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Failed to save bundle.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl p-0 border-0 bg-transparent shadow-none text-[var(--spa-text-primary)]">
        <TacticalFrame
          variant="bulkhead"
          chamfer="md"
          accent="amber"
          className="w-full"
          contentClassName="p-5 flex flex-col gap-4"
        >
        <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
          <DialogDescription className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--spa-amber)] flex items-center justify-between pr-4">
            <span>Super-Admin Space Bucks Top-Up Bundles (1:1 USD)</span>
            <Badge
              variant="outline"
              className={
                stripeEnabled
                  ? 'border-emerald-500/50 text-emerald-300 text-[9px]'
                  : 'border-amber-500/50 text-amber-300 text-[9px]'
              }
            >
              {stripeEnabled ? 'Stripe Live' : 'Stripe Unconfigured'}
            </Badge>
          </DialogDescription>
          <DialogTitle className="font-display text-base uppercase tracking-wider">
            Regulate Space Bucks Top-Up Tiers
          </DialogTitle>
        </DialogHeader>

        {msg && (
          <div className="px-3 py-2 spa-chamfer-sm border border-rose-500/45 bg-rose-950/40 font-mono text-xs text-rose-200">
            {msg}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <Input
            placeholder="slug (sb_2500)"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            className="h-8 rounded-none text-xs font-mono bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)]"
          />
          <Input
            placeholder="25.00 Space Bucks"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="h-8 rounded-none text-xs font-mono bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)]"
          />
          <Input
            type="number"
            step="0.01"
            min="0.50"
            placeholder="USD (1:1 SB)"
            value={usdDollars}
            onChange={(e) => setUsdDollars(e.target.value)}
            className="h-8 rounded-none text-xs font-mono spa-tabular bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)]"
          />
          <Input
            type="number"
            step="0.01"
            min="0"
            placeholder="Bonus SB"
            value={bonusDollars}
            onChange={(e) => setBonusDollars(e.target.value)}
            className="h-8 rounded-none text-xs font-mono spa-tabular bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)]"
          />
        </div>
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2 text-xs font-mono text-slate-300 cursor-pointer">
            <Switch checked={active} onCheckedChange={setActive} />
            <span>Active for Purchase</span>
          </label>
          <ChamferButton
            type="button"
            size="sm"
            variant="primary"
            disabled={saving || !slug.trim() || !displayName.trim()}
            onClick={() => void handleSave()}
          >
            Save Bundle
          </ChamferButton>
        </div>

        <ScrollArea className="max-h-60 pr-2">
          <div className="flex flex-col gap-2">
            {bundles.map((b) => (
              <div
                key={b.slug}
                className="p-2.5 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] flex items-center justify-between gap-2 text-xs font-mono"
              >
                <div>
                  <div className="font-bold text-amber-200">
                    {b.displayName}{' '}
                    <span className="text-slate-500 font-normal">({b.slug})</span>
                  </div>
                  <div className="text-[11px] text-slate-400 spa-tabular">
                    {formatUsdCents(b.usdCents)} USD → {formatSpaceBucks(b.spaceBucksCents)}
                    {b.bonusCents > 0 ? ` (+${formatSpaceBucks(b.bonusCents)} bonus)` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className={b.isActive ? 'border-emerald-500/45 text-emerald-300' : 'border-slate-700 text-slate-500'}>
                    {b.isActive ? 'Active' : 'Disabled'}
                  </Badge>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={async () => {
                      await superAdminDeleteSpaceBucksBundle(b.slug);
                      await loadBundles();
                    }}
                    className="size-7 text-rose-400 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </ScrollArea>
        </TacticalFrame>
      </DialogContent>
    </Dialog>
  );
};
