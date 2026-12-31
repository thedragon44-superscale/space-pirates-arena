import React, { useEffect, useRef, useState } from 'react';
import { Pencil } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { TacticalFrame } from '@/components/ui/tactical';
import { type PlayerProfile, adminUpdatePlayer } from '../../../../services/walletService';
import { DeckButton, TacticalField, TacticalSelect, TacticalSwitchRow } from '../../ui';
import {
  ASSIGNABLE_ROLE_OPTIONS,
  ROLE_LABELS,
  type AssignableRole,
  type NavalRankOption,
} from '../accountsAdminUtils';

export interface EditAccountDialogProps {
  target: PlayerProfile | null;
  currentPlayerId: number;
  onClose: () => void;
  navalRankOptions: NavalRankOption[];
  onRequestAdminPromotion: (target: PlayerProfile, runConfirmed: () => Promise<void>) => void;
  onUpdated: (updated: PlayerProfile) => void;
}

export const EditAccountDialog: React.FC<EditAccountDialogProps> = ({
  target,
  currentPlayerId,
  onClose,
  navalRankOptions,
  onRequestAdminPromotion,
  onUpdated,
}) => {
  const [username, setUsername] = useState<string>('');
  const [role, setRole] = useState<AssignableRole>('player');
  const [active, setActive] = useState<boolean>(true);
  const [rankId, setRankId] = useState<string>('0');
  const [notes, setNotes] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);
  const [err, setErr] = useState<string | null>(null);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (target) {
      setUsername(target.username);
      setRole(target.role === 'super_admin' ? 'house_admin' : target.role);
      setActive(target.isActive);
      setRankId(target.rankId ? String(target.rankId) : '0');
      setNotes(target.adminNotes || '');
      setErr(null);
    }
  }, [target]);

  const executeEdit = async () => {
    if (!target) return;
    const trimmed = username.trim();
    setBusy(true);
    try {
      const isProtected = target.role === 'super_admin' || target.playerId === currentPlayerId;
      const parsedRank = Number(rankId);
      const updated = await adminUpdatePlayer(target.playerId, {
        username: trimmed,
        role: isProtected ? undefined : role,
        isActive: isProtected ? undefined : active,
        rankId: Number.isFinite(parsedRank) && parsedRank > 0 ? parsedRank : 0,
        adminNotes: notes.trim(),
      });
      if (!mountedRef.current) return;
      onClose();
      onUpdated(updated);
    } catch (error) {
      if (!mountedRef.current) return;
      setErr(error instanceof Error ? error.message : 'Failed to update account');
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;
    setErr(null);
    const trimmed = username.trim();
    if (trimmed.length < 3) {
      setErr('Username must be at least 3 characters.');
      return;
    }
    const isProtected = target.role === 'super_admin' || target.playerId === currentPlayerId;
    if (!isProtected && role === 'house_admin' && target.role !== 'house_admin') {
      onRequestAdminPromotion(target, executeEdit);
      return;
    }
    await executeEdit();
  };

  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="sm:max-w-lg max-h-[90vh] p-0 border-0 bg-transparent shadow-none overflow-hidden">
        <TacticalFrame
          variant="bulkhead"
          chamfer="md"
          accent="cyan"
          className="w-full max-h-[90vh]"
          contentClassName="p-6 flex flex-col gap-4 overflow-y-auto"
        >
          <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
            <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-cyan)] flex items-center gap-1.5">
              <Pencil className="size-3.5" />
              <span>Account #{target?.playerId}</span>
            </DialogDescription>
            <DialogTitle className="font-display text-lg font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
              Edit {target?.username}
            </DialogTitle>
          </DialogHeader>

          {target && (
            <form onSubmit={handleSubmit} className="flex flex-col gap-3.5 font-mono text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <TacticalField label="Username" helpKey="acct.username">
                  <Input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                    className="spa-input-deck h-8 text-xs rounded-none"
                  />
                </TacticalField>

                <TacticalField label="Authorization Role" helpKey="acct.role">
                  {target.role === 'super_admin' || target.playerId === currentPlayerId ? (
                    <div className="h-8 px-2.5 bg-[var(--spa-bg-obsidian)] border-2 border-[var(--spa-danger)]/55 text-[var(--spa-danger)] flex items-center text-[11px] font-bold">
                      {ROLE_LABELS[target.role]} (Protected)
                    </div>
                  ) : (
                    <TacticalSelect
                      size="md"
                      accent={role === 'house_admin' ? 'amber' : 'cyan'}
                      value={role}
                      options={ASSIGNABLE_ROLE_OPTIONS}
                      onValueChange={(v) => setRole((v as AssignableRole) || 'player')}
                      ariaLabel="Edit Account Authorization Role"
                    />
                  )}
                </TacticalField>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <TacticalField label="Naval Rank" helpKey="acct.rankId">
                  <TacticalSelect
                    size="md"
                    searchable
                    accent="cyan"
                    value={rankId}
                    options={navalRankOptions}
                    onValueChange={(v) => setRankId(v || '0')}
                    ariaLabel="Edit Account Naval Rank"
                    placeholder="Unassigned"
                  />
                </TacticalField>

                <TacticalSwitchRow
                  label="Account Active"
                  helpKey="acct.isActive"
                  size="sm"
                  accent="emerald"
                  checked={active}
                  disabled={target.role === 'super_admin' || target.playerId === currentPlayerId}
                  onCheckedChange={setActive}
                />
              </div>

              <TacticalField label="Private Admin Notes (super_admin only)" helpKey="acct.adminNotes">
                <Textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={2}
                  className="spa-input-deck text-xs rounded-none"
                />
              </TacticalField>

              {err && (
                <div className="px-2.5 py-1.5 bg-[var(--spa-danger-dim)] border-2 border-[var(--spa-danger)] text-[var(--spa-danger)] text-[11px]">
                  {err}
                </div>
              )}

              <DialogFooter className="gap-2 pt-1">
                <DeckButton type="button" size="md" variant="ghost" onClick={onClose}>
                  Cancel
                </DeckButton>
                <DeckButton type="submit" size="md" variant="primary" disabled={busy}>
                  {busy ? 'Saving...' : 'Save Credentials'}
                </DeckButton>
              </DialogFooter>
            </form>
          )}
        </TacticalFrame>
      </DialogContent>
    </Dialog>
  );
};
