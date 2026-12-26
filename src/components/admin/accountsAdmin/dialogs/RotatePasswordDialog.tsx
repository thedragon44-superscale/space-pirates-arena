import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { TacticalFrame } from '@/components/ui/tactical';
import {
  type PlayerProfile,
  adminRotatePlayerPassword,
  persistAuthToken,
} from '../../../../services/walletService';
import { DeckButton, TacticalSwitchRow } from '../../ui';

export interface RotatePasswordDialogProps {
  target: PlayerProfile | null;
  currentPlayerId: number;
  onClose: () => void;
  schemaSample: string;
  onRotated: (
    updated: PlayerProfile,
    generatedPassword?: string | null,
    refreshedSelf?: boolean
  ) => void;
}

export const RotatePasswordDialog: React.FC<RotatePasswordDialogProps> = ({
  target,
  currentPlayerId,
  onClose,
  schemaSample,
  onRotated,
}) => {
  const [generate, setGenerate] = useState<boolean>(true);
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
    if (target) {
      setGenerate(true);
      setManualPw('');
      setShowPw(false);
      setErr(null);
    }
  }, [target]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;
    setErr(null);
    if (!generate && manualPw.length < 4) {
      setErr('Manual password must be at least 4 characters.');
      return;
    }

    setBusy(true);
    try {
      const { player: updated, generatedPassword, refreshedToken } =
        await adminRotatePlayerPassword({
          playerId: target.playerId,
          generatePassword: generate,
          password: generate ? undefined : manualPw,
        });
      if (refreshedToken) {
        persistAuthToken(refreshedToken);
      }
      if (!mountedRef.current) return;
      onClose();
      onRotated(updated, generatedPassword, Boolean(refreshedToken));
    } catch (error) {
      if (!mountedRef.current) return;
      setErr(error instanceof Error ? error.message : 'Failed to rotate password');
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="sm:max-w-md max-h-[90vh] p-0 border-0 bg-transparent shadow-none overflow-hidden">
        <TacticalFrame
          variant="bulkhead"
          chamfer="md"
          accent="amber"
          className="w-full max-h-[90vh]"
          contentClassName="p-6 flex flex-col gap-4 overflow-y-auto"
        >
          <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
            <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-amber)] flex items-center gap-1.5">
              <KeyRound className="size-3.5" />
              <span>Rotate Password &amp; Revoke Prior Sessions</span>
            </DialogDescription>
            <DialogTitle className="font-display text-lg font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
              {target?.username}
            </DialogTitle>
          </DialogHeader>

          {target && (
            <form onSubmit={handleSubmit} className="flex flex-col gap-3.5 font-mono text-xs">
              <p className="text-[11px] text-[var(--spa-text-secondary)] leading-relaxed">
                Rotating this password immediately bumps{' '}
                <code className="text-[var(--spa-amber-hot)]">token_version</code> in PostgreSQL,
                invalidating every existing session token for{' '}
                <strong className="text-[var(--spa-text-primary)]">{target.username}</strong>.
                {target.playerId === currentPlayerId && (
                  <span className="text-[var(--spa-emerald)]">
                    {' '}
                    Your current browser session will stay logged in with a refreshed token.
                  </span>
                )}
              </p>

              <div className="flex flex-col gap-2 p-3 bg-[var(--spa-surface-well)] border-2 border-[var(--spa-border-dim)]">
                <TacticalSwitchRow
                  label="Generate Random via Schema"
                  size="sm"
                  accent="amber"
                  checked={generate}
                  onCheckedChange={setGenerate}
                />
                {generate ? (
                  <div className="text-[10px] text-[var(--spa-text-secondary)]">
                    Server generates a fresh cryptographic password from your active PostgreSQL
                    schema (sample:{' '}
                    <code className="text-[var(--spa-amber-hot)]">{schemaSample || '—'}</code>).
                  </div>
                ) : (
                  <div className="relative flex items-center">
                    <Input
                      type={showPw ? 'text' : 'password'}
                      value={manualPw}
                      onChange={(e) => setManualPw(e.target.value)}
                      placeholder="Enter new password (min 4 chars)..."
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

              {err && (
                <div className="px-2.5 py-1.5 bg-[var(--spa-danger-dim)] border-2 border-[var(--spa-danger)] text-[var(--spa-danger)] text-[11px]">
                  {err}
                </div>
              )}

              <DialogFooter className="gap-2 pt-1">
                <DeckButton type="button" size="md" variant="ghost" onClick={onClose}>
                  Cancel
                </DeckButton>
                <DeckButton type="submit" size="md" variant="amber" disabled={busy}>
                  {busy ? 'Rotating...' : 'Rotate Password'}
                </DeckButton>
              </DialogFooter>
            </form>
          )}
        </TacticalFrame>
      </DialogContent>
    </Dialog>
  );
};
