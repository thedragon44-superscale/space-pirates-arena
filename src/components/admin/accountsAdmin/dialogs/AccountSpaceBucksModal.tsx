// src/components/admin/accountsAdmin/dialogs/AccountSpaceBucksModal.tsx
// Super-Admin EXCLUSIVE Toonami Broadcast Deck Space Bucks Treasury Modals:
//   1. AccountSpaceBucksModal: Integer-cents TacticalCurrencyInput, Current -> Resulting preview,
//      auto-switching Reason Tag, Debit AdminConfirmDialog, and immutable ledger history.
//   2. SpaceBucksBundlesModal: Explicit labels, integer-cents inputs, click-to-edit bundles,
//      and Tier 2 delete confirmation.
import React, { useCallback, useEffect, useState } from 'react';
import { Coins, Minus, Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { TacticalFrame } from '@/components/ui/tactical';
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
} from '../../../../services/storeService';
import type { PlayerProfile } from '../../../../services/walletService';
import { cn } from '@/lib/utils';
import {
  AdminConfirmDialog,
  DeckButton,
  DeckIconButton,
  TacticalCurrencyInput,
  TacticalField,
  TacticalSegmentedControl,
  TacticalSwitchRow,
} from '../../ui';

export interface AccountSpaceBucksModalProps {
  target: PlayerProfile | null;
  onClose: () => void;
  onBalanceUpdated?: (playerId: number, nextBalanceCents: number) => void;
}

const MODE_OPTIONS = [
  { value: 'credit' as const, label: 'Mint / Grant (+)', icon: <Plus className="size-3" /> },
  { value: 'debit' as const, label: 'Debit (−)', icon: <Minus className="size-3" /> },
];

export const AccountSpaceBucksModal: React.FC<AccountSpaceBucksModalProps> = ({
  target,
  onClose,
  onBalanceUpdated,
}) => {
  const [summary, setSummary] = useState<WalletSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<'credit' | 'debit'>('credit');
  const [amountCents, setAmountCents] = useState<number>(1000);
  const [reason, setReason] = useState('super_admin_mint');
  const [note, setNote] = useState('');
  const [confirmDebitOpen, setConfirmDebitOpen] = useState(false);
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
      setConfirmDebitOpen(false);
      return;
    }
    setMode('credit');
    setAmountCents(1000);
    setReason('super_admin_mint');
    setNote('');
    setConfirmDebitOpen(false);
    setStatusMsg(null);
    void loadWallet(target.playerId);
  }, [target, loadWallet]);

  const currentBalanceCents = summary?.balanceCents ?? target?.balanceCents ?? 0;

  const handleModeChange = (nextMode: 'credit' | 'debit') => {
    setMode(nextMode);
    setReason((prev) => {
      const trimmed = prev.trim();
      if (!trimmed || trimmed === 'super_admin_mint' || trimmed === 'super_admin_debit') {
        return nextMode === 'credit' ? 'super_admin_mint' : 'super_admin_debit';
      }
      return prev;
    });
  };

  const executeAdjust = async (sign: 1 | -1) => {
    if (!target || saving) return;
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
      setStatusMsg({ kind: 'err', text: 'Enter a positive Space Bucks amount.' });
      return;
    }
    const deltaCents = amountCents * sign;
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await superAdminAdjustSpaceBucks({
        playerId: target.playerId,
        deltaCents,
        reason: reason.trim() || (sign > 0 ? 'super_admin_mint' : 'super_admin_debit'),
        note: note.trim(),
      });
      setConfirmDebitOpen(false);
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

  const handleSubmit = () => {
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
      setStatusMsg({ kind: 'err', text: 'Enter a positive Space Bucks amount.' });
      return;
    }
    if (mode === 'debit') {
      setConfirmDebitOpen(true);
    } else {
      void executeAdjust(1);
    }
  };

  return (
    <>
      <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] p-0 border-0 bg-transparent shadow-none text-[var(--spa-text-primary)] flex flex-col overflow-hidden">
          <TacticalFrame
            variant="bulkhead"
            chamfer="md"
            accent="amber"
            className="w-full max-h-[90vh] flex flex-col overflow-hidden"
            contentClassName="p-5 flex flex-col gap-3.5 min-h-0 flex-1 overflow-hidden"
          >
            <DialogHeader className="shrink-0 border-b-2 border-[var(--spa-border-dim)] pb-3 pr-8">
              <DialogDescription className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--spa-amber-hot)] flex items-center gap-1.5">
                <Coins className="size-3.5" />
                <span>Super-Admin Space Bucks Treasury · 1:1 USD Parity</span>
              </DialogDescription>
              <DialogTitle className="font-display text-base uppercase tracking-wider spa-tabular">
                {target?.username} — {formatSpaceBucks(currentBalanceCents)}
              </DialogTitle>
            </DialogHeader>

            {statusMsg && (
              <div
                className={cn(
                  'shrink-0 px-3 py-2 rounded-none border-2 font-mono text-xs',
                  statusMsg.kind === 'ok'
                    ? 'bg-[var(--spa-emerald-dim)] border-[var(--spa-emerald)] text-[var(--spa-emerald)]'
                    : 'bg-[var(--spa-danger-dim)] border-[var(--spa-danger)] text-[var(--spa-danger)]'
                )}
              >
                {statusMsg.text}
              </div>
            )}

            <div className="shrink-0 flex flex-col gap-3">
              <TacticalSegmentedControl
                value={mode}
                onValueChange={handleModeChange}
                options={MODE_OPTIONS}
                accent={mode === 'credit' ? 'emerald' : 'danger'}
                size="md"
                fullWidth
                ariaLabel="Treasury Adjustment Mode"
              />

              <TacticalField label="Amount (Space Bucks · Integer Cents)">
                <TacticalCurrencyInput
                  valueCents={amountCents}
                  onCommitCents={setAmountCents}
                  minCents={1}
                  size="md"
                  quickIncrementsCents={[500, 1000, 2500]}
                  currentBalanceCents={currentBalanceCents}
                  balanceMode={mode}
                  ariaLabel="Space Bucks Adjustment Amount"
                />
              </TacticalField>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <TacticalField label="Reason Tag">
                  <input
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="spa-input-deck h-8 w-full px-2.5 font-mono text-xs"
                  />
                </TacticalField>

                <TacticalField label="Audit Note">
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Founder grant / Correction..."
                    className="spa-input-deck h-8 w-full px-2.5 font-mono text-xs"
                  />
                </TacticalField>
              </div>

              <DeckButton
                type="button"
                size="md"
                variant={mode === 'credit' ? 'emerald' : 'danger'}
                disabled={saving || amountCents <= 0}
                onClick={handleSubmit}
                className="w-full"
              >
                {mode === 'credit' ? (
                  <>
                    <Plus className="size-3.5" />
                    <span>Mint / Grant {formatSpaceBucks(amountCents)}</span>
                  </>
                ) : (
                  <>
                    <Minus className="size-3.5" />
                    <span>Debit {formatSpaceBucks(amountCents)} (Confirm)</span>
                  </>
                )}
              </DeckButton>
            </div>

            {/* Immutable Ledger History */}
            <div className="flex-1 min-h-0 flex flex-col gap-1.5 pt-2 border-t-2 border-[var(--spa-border-dim)] overflow-hidden">
              <div className="shrink-0 flex items-center justify-between text-[10px] font-mono font-bold uppercase text-[var(--spa-text-secondary)]">
                <span>[IMMUTABLE LEDGER HISTORY]</span>
                {loading && <RefreshCw className="size-3 animate-spin text-[var(--spa-cyan)]" />}
              </div>
              <div className="flex-1 min-h-[140px] overflow-y-auto rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-2">
                {(summary?.ledger ?? []).length === 0 ? (
                  <div className="py-6 text-center font-mono text-[11px] text-[var(--spa-text-muted)]">
                    No transactions yet.
                  </div>
                ) : (
                  <div className="flex flex-col divide-y divide-[var(--spa-border-dim)]">
                    {(summary?.ledger ?? []).map((e) => (
                      <div
                        key={e.id}
                        className="py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono"
                      >
                        <div className="min-w-0">
                          <div className="text-[var(--spa-text-primary)] truncate">
                            {e.note || e.reason}
                          </div>
                          <div className="text-[10px] text-[var(--spa-text-muted)]">
                            {new Date(e.createdAt).toLocaleString()}
                            {e.actorUsername ? ` · by ${e.actorUsername}` : ''}
                          </div>
                        </div>
                        <div className="text-right shrink-0 spa-tabular">
                          <div
                            className={
                              e.deltaCents >= 0
                                ? 'text-[var(--spa-emerald)] font-bold'
                                : 'text-[var(--spa-danger)] font-bold'
                            }
                          >
                            {e.deltaCents >= 0 ? '+' : ''}
                            {formatSpaceBucks(e.deltaCents)}
                          </div>
                          <div className="text-[10px] text-[var(--spa-text-muted)]">
                            Bal: {formatSpaceBucks(e.balanceAfterCents)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </TacticalFrame>
        </DialogContent>
      </Dialog>

      <AdminConfirmDialog
        open={confirmDebitOpen && Boolean(target)}
        accent="danger"
        title="Confirm Space Bucks Debit"
        description="Deduct Space Bucks directly from this player's ledger. An immutable audit row will be recorded in PostgreSQL."
        impactItems={
          target
            ? [
                { label: 'Account', value: `${target.username} (#${target.playerId})` },
                { label: 'Current Balance', value: formatSpaceBucks(currentBalanceCents) },
                { label: 'Debit Amount', value: `−${formatSpaceBucks(amountCents)}`, tone: 'danger' },
                {
                  label: 'Resulting Balance',
                  value: formatSpaceBucks(Math.max(0, currentBalanceCents - amountCents)),
                  tone: 'amber',
                },
                { label: 'Reason Tag', value: reason.trim() || 'super_admin_debit' },
              ]
            : undefined
        }
        confirmLabel="Confirm Debit"
        busy={saving}
        onCancel={() => setConfirmDebitOpen(false)}
        onConfirm={() => void executeAdjust(-1)}
      />
    </>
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
  const [editingSlug, setEditingSlug] = useState<string | null>(null);
  const [slug, setSlug] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [usdCents, setUsdCents] = useState<number>(1000);
  const [bonusCents, setBonusCents] = useState<number>(0);
  const [active, setActive] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<SpaceBucksBundle | null>(null);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const loadBundles = useCallback(async () => {
    try {
      const res = await superAdminListSpaceBucksBundles();
      setBundles(res.bundles ?? []);
      setStripeEnabled(Boolean(res.stripeEnabled));
    } catch (e) {
      setMsg({
        kind: 'err',
        text: e instanceof Error ? e.message : 'Failed to load bundles.',
      });
    }
  }, []);

  useEffect(() => {
    if (open) {
      setMsg(null);
      void loadBundles();
    }
  }, [open, loadBundles]);

  const resetForm = () => {
    setEditingSlug(null);
    setSlug('');
    setDisplayName('');
    setUsdCents(1000);
    setBonusCents(0);
    setActive(true);
  };

  const selectBundleForEdit = (b: SpaceBucksBundle) => {
    setEditingSlug(b.slug);
    setSlug(b.slug);
    setDisplayName(b.displayName);
    setUsdCents(Math.max(50, Math.trunc(b.usdCents)));
    setBonusCents(Math.max(0, Math.trunc(b.bonusCents)));
    setActive(b.isActive);
    setMsg(null);
  };

  const handleSave = async () => {
    setSaving(true);
    setMsg(null);
    try {
      const cleanUsd = Math.trunc(usdCents);
      const cleanBonus = Math.max(0, Math.trunc(bonusCents));
      if (!Number.isSafeInteger(cleanUsd) || cleanUsd < 50) {
        throw new Error('USD price must be at least $0.50.');
      }
      await superAdminUpsertSpaceBucksBundle({
        slug: slug.trim().toLowerCase(),
        displayName: displayName.trim(),
        usdCents: cleanUsd,
        spaceBucksCents: cleanUsd, // Strict 1:1 base parity
        bonusCents: cleanBonus,
        isActive: active,
        sortOrder: cleanUsd,
      });
      setMsg({ kind: 'ok', text: `Saved bundle "${displayName.trim()}".` });
      resetForm();
      await loadBundles();
    } catch (e) {
      setMsg({
        kind: 'err',
        text: e instanceof Error ? e.message : 'Failed to save bundle.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    setMsg(null);
    try {
      await superAdminDeleteSpaceBucksBundle(deleteTarget.slug);
      if (editingSlug === deleteTarget.slug) resetForm();
      setMsg({ kind: 'ok', text: `Deleted bundle "${deleteTarget.displayName}".` });
      setDeleteTarget(null);
      await loadBundles();
    } catch (e) {
      setMsg({
        kind: 'err',
        text: e instanceof Error ? e.message : 'Failed to delete bundle.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] p-0 border-0 bg-transparent shadow-none text-[var(--spa-text-primary)] flex flex-col overflow-hidden">
          <TacticalFrame
            variant="bulkhead"
            chamfer="md"
            accent="amber"
            className="w-full max-h-[90vh] flex flex-col overflow-hidden"
            contentClassName="p-5 flex flex-col gap-3.5 min-h-0 flex-1 overflow-hidden"
          >
            <DialogHeader className="shrink-0 border-b-2 border-[var(--spa-border-dim)] pb-3 pr-8">
              <DialogDescription className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--spa-amber-hot)] flex items-center justify-between pr-4">
                <span>Super-Admin Space Bucks Top-Up Bundles (1:1 USD)</span>
                <span
                  className={cn(
                    'px-1.5 py-0.5 border font-mono text-[9px] font-bold uppercase',
                    stripeEnabled
                      ? 'border-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)]'
                      : 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
                  )}
                >
                  {stripeEnabled ? 'STRIPE LIVE' : 'STRIPE UNCONFIGURED'}
                </span>
              </DialogDescription>
              <DialogTitle className="font-display text-base uppercase tracking-wider">
                Regulate Space Bucks Top-Up Tiers
              </DialogTitle>
            </DialogHeader>

            {msg && (
              <div
                className={cn(
                  'shrink-0 px-3 py-2 rounded-none border-2 font-mono text-xs',
                  msg.kind === 'ok'
                    ? 'border-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)]'
                    : 'border-[var(--spa-danger)] bg-[var(--spa-danger-dim)] text-[var(--spa-danger)]'
                )}
              >
                {msg.text}
              </div>
            )}

            {/* Bundle Editor Form with Explicit Labels */}
            <div className="shrink-0 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-3 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)]">
                  {editingSlug ? `[EDITING BUNDLE: ${editingSlug}]` : '[CREATE NEW BUNDLE]'}
                </span>
                {editingSlug && (
                  <DeckButton type="button" size="sm" variant="ghost" onClick={resetForm}>
                    New Bundle
                  </DeckButton>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <TacticalField label="Bundle Slug" locked={Boolean(editingSlug)}>
                  <input
                    type="text"
                    disabled={Boolean(editingSlug)}
                    placeholder="sb_2500"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    className="spa-input-deck h-8 w-full px-2.5 font-mono text-xs disabled:opacity-55"
                  />
                </TacticalField>

                <TacticalField label="Display Name">
                  <input
                    type="text"
                    placeholder="25.00 Space Bucks"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="spa-input-deck h-8 w-full px-2.5 font-mono text-xs"
                  />
                </TacticalField>

                <TacticalField label="USD Price (1:1 Base SB)">
                  <TacticalCurrencyInput
                    valueCents={usdCents}
                    onCommitCents={setUsdCents}
                    minCents={50}
                    size="md"
                    ariaLabel="Bundle USD Price"
                  />
                </TacticalField>

                <TacticalField label="Bonus Space Bucks">
                  <TacticalCurrencyInput
                    valueCents={bonusCents}
                    onCommitCents={setBonusCents}
                    minCents={0}
                    size="md"
                    ariaLabel="Bundle Bonus Space Bucks"
                  />
                </TacticalField>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <TacticalSwitchRow
                  label="Active for Purchase"
                  size="sm"
                  accent="emerald"
                  checked={active}
                  onCheckedChange={setActive}
                />
                <DeckButton
                  type="button"
                  size="md"
                  variant="amber"
                  disabled={saving || !slug.trim() || !displayName.trim()}
                  onClick={() => void handleSave()}
                >
                  {editingSlug ? 'Update Bundle' : 'Save Bundle'}
                </DeckButton>
              </div>
            </div>

            {/* Click-to-Edit Bundle List */}
            <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-2">
              {bundles.map((b) => {
                const isSelected = editingSlug === b.slug;
                return (
                  <div
                    key={b.slug}
                    onClick={() => selectBundleForEdit(b)}
                    className={cn(
                      'p-2.5 rounded-none border-2 flex items-center justify-between gap-2 text-xs font-mono cursor-pointer spa-snap',
                      isSelected
                        ? 'border-[var(--spa-amber)] border-l-4 bg-[var(--spa-amber-dim)]'
                        : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-bright)]'
                    )}
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[var(--spa-amber-hot)] truncate">
                        {b.displayName}{' '}
                        <span className="text-[var(--spa-text-muted)] font-normal">({b.slug})</span>
                      </div>
                      <div className="text-[11px] text-[var(--spa-text-secondary)] spa-tabular">
                        {formatUsdCents(b.usdCents)} USD → {formatSpaceBucks(b.spaceBucksCents)}
                        {b.bonusCents > 0 ? ` (+${formatSpaceBucks(b.bonusCents)} bonus)` : ''}
                      </div>
                    </div>
                    <div
                      className="flex items-center gap-2 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span
                        className={cn(
                          'px-1.5 py-0.5 border text-[9px] font-bold uppercase',
                          b.isActive
                            ? 'border-[var(--spa-emerald)] text-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)]'
                            : 'border-[var(--spa-border-dim)] text-[var(--spa-text-muted)]'
                        )}
                      >
                        {b.isActive ? 'ACTIVE' : 'OFF'}
                      </span>
                      <DeckIconButton
                        type="button"
                        size="sm"
                        variant="danger"
                        ariaLabel={`Delete bundle ${b.displayName}`}
                        onClick={() => setDeleteTarget(b)}
                      >
                        <Trash2 className="size-3" />
                      </DeckIconButton>
                    </div>
                  </div>
                );
              })}
            </div>
          </TacticalFrame>
        </DialogContent>
      </Dialog>

      <AdminConfirmDialog
        open={deleteTarget !== null}
        accent="danger"
        title="Delete Space Bucks Bundle"
        description="Permanently remove this top-up bundle tier from the player Storefront."
        impactItems={
          deleteTarget
            ? [
                { label: 'Bundle', value: deleteTarget.displayName, tone: 'danger' },
                { label: 'Slug', value: deleteTarget.slug },
                { label: 'Price', value: formatUsdCents(deleteTarget.usdCents), tone: 'amber' },
                ...(deleteTarget.bonusCents > 0
                  ? [{ label: 'Bonus', value: `+${formatSpaceBucks(deleteTarget.bonusCents)}` }]
                  : []),
              ]
            : undefined
        }
        confirmLabel="Delete Bundle"
        busy={saving}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </>
  );
};
