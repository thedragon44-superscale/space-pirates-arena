import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, UserPlus } from 'lucide-react';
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
import { type PlayerProfile, adminCreatePlayer } from '../../../../services/walletService';
import { DeckButton, TacticalField, TacticalSelect, TacticalSwitchRow } from '../../ui';
import {
  ASSIGNABLE_ROLE_OPTIONS,
  type AssignableRole,
  type NavalRankOption,
} from '../accountsAdminUtils';

export interface MintAccountDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  navalRankOptions: NavalRankOption[];
  schemaSample: string;
  onRequestAdminPromotion: (username: string, runConfirmed: () => Promise<void>) => void;
  onMinted: (created: PlayerProfile, generatedPassword?: string | null) => void;
}

export const MintAccountDialog: React.FC<MintAccountDialogProps> = ({
  open,
  onOpenChange,
  navalRankOptions,
  schemaSample,
  onRequestAdminPromotion,
  onMinted,
}) => {
  const [username, setUsername] = useState<string>('');
  const [role, setRole] = useState<AssignableRole>('dev_tester');
  const [active, setActive] = useState<boolean>(true);
  const [rankId, setRankId] = useState<string>('0');
  const [notes, setNotes] = useState<string>('');
  const [generatePw, setGeneratePw] = useState<boolean>(true);
  const [manualPw, setManualPw] = useState<string>('');
  const [showPw, setShowPw] = useState<boolean>(false);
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
    if (open) {
      setUsername('');
      setRole('dev_tester');
      setActive(true);
      setRankId('0');
      setNotes('');
      setGeneratePw(true);
      setManualPw('');
      setShowPw(false);
      setErr(null);
    }
  }, [open]);

  const executeMint = async () => {
    const trimmed = username.trim();
    setBusy(true);
    try {
      const parsedRank = Number(rankId);
      const { player: created, generatedPassword } = await adminCreatePlayer({
        username: trimmed,
        role,
        isActive: active,
        rankId: parsedRank > 0 ? parsedRank : null,
        adminNotes: notes.trim(),
        generatePassword: generatePw,
        password: generatePw ? undefined : manualPw,
      });
      if (!mountedRef.current) return;
      onOpenChange(false);
      onMinted(created, generatedPassword);
    } catch (error) {
      if (!mountedRef.current) return;
      setErr(error instanceof Error ? error.message : 'Failed to mint account');
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const trimmed = username.trim();
    if (trimmed.length < 3) {
      setErr('Username must be at least 3 characters.');
      return;
    }
    if (!generatePw && manualPw.length < 4) {
      setErr('Manual password must be at least 4 characters.');
      return;
    }
    if (role === 'house_admin') {
      onRequestAdminPromotion(trimmed, executeMint);
      return;
    }
    await executeMint();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] p-0 border-0 bg-transparent shadow-none overflow-hidden">
        <TacticalFrame
          variant="bulkhead"
          chamfer="md"
          accent="emerald"
          className="w-full max-h-[90vh]"
          contentClassName="p-6 flex flex-col gap-4 overflow-y-auto"
        >
          <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
            <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-emerald)] flex items-center gap-1.5">
              <UserPlus className="size-3.5" />
              <span>PostgreSQL Account Provisioning</span>
            </DialogDescription>
            <DialogTitle className="font-display text-lg font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
              Mint New Account
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="flex flex-col gap-3.5 font-mono text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <TacticalField label="Username" helpKey="acct.username">
                <Input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="tester01"
                  required
                  className="spa-input-deck h-8 text-xs rounded-none"
                />
              </TacticalField>

              <TacticalField label="Authorization Role" helpKey="acct.role">
                <TacticalSelect
                  size="md"
                  accent={role === 'house_admin' ? 'amber' : 'cyan'}
                  value={role}
                  options={ASSIGNABLE_ROLE_OPTIONS}
                  onValueChange={(v) => setRole((v as AssignableRole) || 'player')}
                  ariaLabel="New Account Authorization Role"
                />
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
                  ariaLabel="New Account Naval Rank"
                  placeholder="Unassigned"
                />
              </TacticalField>

              <TacticalSwitchRow
                label="Account Active"
                helpKey="acct.isActive"
                size="sm"
                accent="emerald"
                checked={active}
                onCheckedChange={setActive}
              />
            </div>

            <div className="flex flex-col gap-2 p-3 bg-[var(--spa-surface-well)] border-2 border-[var(--spa-border-dim)]">
              <TacticalSwitchRow
                label="Auto-Generate via Active Password Schema"
                helpKey="acct.generatePassword"
                size="sm"
                accent="amber"
                checked={generatePw}
                onCheckedChange={setGeneratePw}
              />
              {generatePw ? (
                <div className="text-[10px] text-[var(--spa-text-secondary)]">
                  Uses server <code className="text-[var(--spa-cyan)]">crypto/rand</code> + your
                  saved schema (e.g.{' '}
                  <code className="text-[var(--spa-amber-hot)]">{schemaSample || 'SPA-****'}</code>
                  ). One-time password will be displayed after creation.
                </div>
              ) : (
                <div className="relative flex items-center">
                  <Input
                    type={showPw ? 'text' : 'password'}
                    value={manualPw}
                    onChange={(e) => setManualPw(e.target.value)}
                    placeholder="Enter initial password (min 4 chars)..."
                    className="spa-input-deck h-8 pr-9 text-xs rounded-none w-full"
                  />
                  <button
                    type="button"
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--spa-text-secondary)] hover:text-[var(--spa-cyan)] cursor-pointer"
                  >
                    {showPw ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                  </button>
                </div>
              )}
            </div>

            <TacticalField label="Private Admin Notes (super_admin only)" helpKey="acct.adminNotes">
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                placeholder="e.g., Friend dev tester account"
                className="spa-input-deck text-xs rounded-none"
              />
            </TacticalField>

            {err && (
              <div className="px-2.5 py-1.5 bg-[var(--spa-danger-dim)] border-2 border-[var(--spa-danger)] text-[var(--spa-danger)] text-[11px]">
                {err}
              </div>
            )}

            <DialogFooter className="gap-2 pt-1">
              <DeckButton type="button" size="md" variant="ghost" onClick={() => onOpenChange(false)}>
                Cancel
              </DeckButton>
              <DeckButton type="submit" size="md" variant="emerald" disabled={busy}>
                {busy ? 'Minting...' : 'Mint Account'}
              </DeckButton>
            </DialogFooter>
          </form>
        </TacticalFrame>
      </DialogContent>
    </Dialog>
  );
};
