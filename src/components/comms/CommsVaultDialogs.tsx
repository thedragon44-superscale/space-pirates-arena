// src/components/comms/CommsVaultDialogs.tsx
import React from 'react';
import { KeyRound, Lock, ShieldCheck, Unlock } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ChamferButton, TacticalFrame, TelemetryWell } from '@/components/ui/tactical';
import type { E2EEVaultController } from './useE2EEVault';

function formatVaultStatusLabel(status: E2EEVaultController['vaultStatus']): string {
  switch (status) {
    case 'ready':
      return 'UNLOCKED';
    case 'needs_unlock':
      return 'LOCKED';
    case 'needs_setup':
      return 'UNINITIALIZED';
    case 'error':
      return 'SYNC ERROR';
    default:
      return 'SYNCING';
  }
}

const VaultEpochReadout: React.FC<{ vault: E2EEVaultController }> = ({ vault }) => {
  const localEpochCount = vault.localKeysRef.current.size;
  const activeVer = vault.serverActiveKey?.keyVersion;
  const archivedCount = vault.serverHistoricalKeys.length;
  const statusLabel = formatVaultStatusLabel(vault.vaultStatus);

  return (
    <div className="spa-surface-well spa-comms-signal-emerald p-2.5 grid grid-cols-3 gap-2 border border-[var(--spa-border-emerald)]">
      <div className="min-w-0">
        <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--spa-text-muted)]">
          Key Status
        </div>
        <div className="spa-tabular text-[11px] font-bold text-[var(--spa-emerald)] truncate mt-0.5">
          {statusLabel}
        </div>
      </div>
      <div className="min-w-0 border-l border-[var(--spa-border-dim)] pl-2">
        <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--spa-text-muted)]">
          Active Epoch
        </div>
        <div className="spa-tabular text-[11px] font-bold text-[var(--spa-text-primary)] truncate mt-0.5">
          {activeVer ? `v${activeVer}` : 'NONE'}
        </div>
      </div>
      <div className="min-w-0 border-l border-[var(--spa-border-dim)] pl-2">
        <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--spa-text-muted)]">
          Local / Hist
        </div>
        <div className="spa-tabular text-[11px] font-bold text-[var(--spa-text-primary)] truncate mt-0.5">
          {localEpochCount} / {archivedCount}
        </div>
      </div>
    </div>
  );
};

export interface CommsVaultCardProps {
  vault: E2EEVaultController;
  inModal: boolean;
  onUnlocked?: () => void;
}

export const CommsVaultCard: React.FC<CommsVaultCardProps> = ({
  vault,
  inModal,
  onUnlocked,
}) => {
  const {
    vaultStatus,
    pinInput,
    setPinInput,
    pinConfirm,
    setPinConfirm,
    vaultError,
    vaultBusy,
    handleCreateOrRotateKey,
    handleUnlockBackup,
    resetToSetup,
  } = vault;

  return (
    <TacticalFrame
      variant="bulkhead"
      chamfer="lg"
      accent="emerald"
      className={inModal ? 'w-full' : 'w-full max-w-md'}
      contentClassName="p-5 gap-3.5"
    >
      <div className="flex items-center gap-2.5 spa-comms-rail-divider pb-3 pr-6">
        <div className="size-9 spa-chamfer-sm border border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] flex items-center justify-center shrink-0">
          {vaultStatus === 'needs_setup' ? (
            <KeyRound className="size-4 text-[var(--spa-emerald)]" />
          ) : (
            <Unlock className="size-4 text-[var(--spa-emerald)]" />
          )}
        </div>
        <div className="min-w-0">
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.12em] text-[var(--spa-text-primary)]">
            {vaultStatus === 'needs_setup'
              ? 'Opt In to E2EE Secret DMs'
              : 'Unlock E2EE Key Vault'}
          </h2>
          <p className="text-[11px] font-mono text-[var(--spa-text-secondary)]">
            {vaultStatus === 'needs_setup'
              ? 'Create a Recovery Passphrase/PIN independent of your login password.'
              : 'Enter your Recovery Passphrase/PIN to unwrap your private key on this device.'}
          </p>
        </div>
      </div>

      <VaultEpochReadout vault={vault} />

      <TelemetryWell tone="emerald" compact>
        <p className="text-[11px] font-mono text-[var(--spa-text-secondary)] leading-relaxed">
          Standard (TLS) DMs, Friends, Party Chat, and Group Chats remain active without this
          vault. Opting in enables{' '}
          <strong className="text-[var(--spa-emerald)]">zero-knowledge client-side E2EE</strong>{' '}
          (ECDH P-256 + AES-256-GCM) for Secret DM threads.
        </p>
      </TelemetryWell>

      {vaultError && (
        <div className="px-3 py-2 spa-surface-well spa-comms-signal-danger border border-[var(--spa-border-danger)] font-mono text-xs text-rose-200">
          {vaultError}
        </div>
      )}

      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (vaultStatus === 'needs_setup') {
            void handleCreateOrRotateKey(false).then((ok) => {
              if (ok) onUnlocked?.();
            });
          } else {
            void handleUnlockBackup().then((ok) => {
              if (ok) onUnlocked?.();
            });
          }
        }}
      >
        <div className="flex flex-col gap-1">
          <Label className="text-[10px] font-mono uppercase text-[var(--spa-text-secondary)]">
            Recovery Passphrase / PIN (min 6 chars)
          </Label>
          <Input
            type="password"
            autoComplete={vaultStatus === 'needs_setup' ? 'new-password' : 'current-password'}
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            placeholder="Enter Recovery Passphrase..."
            className="h-9 text-xs font-mono spa-input-skin-sm spa-comms-input-e2ee text-[#f4f5f0]"
          />
        </div>

        {vaultStatus === 'needs_setup' && (
          <div className="flex flex-col gap-1">
            <Label className="text-[10px] font-mono uppercase text-[var(--spa-text-secondary)]">
              Confirm Recovery Passphrase / PIN
            </Label>
            <Input
              type="password"
              autoComplete="new-password"
              value={pinConfirm}
              onChange={(e) => setPinConfirm(e.target.value)}
              placeholder="Re-enter Recovery Passphrase..."
              className="h-9 text-xs font-mono spa-input-skin-sm spa-comms-input-e2ee text-[#f4f5f0]"
            />
          </div>
        )}

        {vaultStatus === 'needs_setup' ? (
          <ChamferButton type="submit" variant="primary" size="md" disabled={vaultBusy}>
            <ShieldCheck className="size-4" />
            <span>{vaultBusy ? 'Generating ECDH Keypair...' : 'Enable E2EE & Save Backup'}</span>
          </ChamferButton>
        ) : (
          <div className="flex flex-col gap-2">
            <ChamferButton type="submit" variant="primary" size="md" disabled={vaultBusy}>
              <Unlock className="size-4" />
              <span>{vaultBusy ? 'Unwrapping Private Key...' : 'Unlock E2EE History'}</span>
            </ChamferButton>
            <button
              type="button"
              onClick={resetToSetup}
              className="text-[11px] font-mono text-[var(--spa-text-secondary)] hover:text-[var(--spa-amber-hot)] underline spa-snap cursor-pointer pt-1"
            >
              Forgot Recovery Passphrase? Generate a new key epoch (older E2EE messages stay locked)
            </button>
          </div>
        )}
      </form>
    </TacticalFrame>
  );
};

export interface CommsVaultModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vault: E2EEVaultController;
}

export const CommsVaultModal: React.FC<CommsVaultModalProps> = ({
  open,
  onOpenChange,
  vault,
}) => {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md border-0 bg-transparent p-0 shadow-none">
        <DialogHeader className="sr-only">
          <DialogTitle>E2EE Key Vault</DialogTitle>
          <DialogDescription>
            Opt in to or unlock your End-to-End Encrypted DM Vault.
          </DialogDescription>
        </DialogHeader>
        {vault.vaultStatus === 'ready' ? (
          <TacticalFrame
            variant="bulkhead"
            chamfer="lg"
            accent="emerald"
            contentClassName="p-5 gap-3.5"
          >
            <div className="flex items-center justify-between gap-2 spa-comms-rail-divider pb-2.5 pr-6">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="size-5 text-[var(--spa-emerald)] shrink-0" />
                <span className="font-display text-sm font-bold uppercase tracking-[0.12em] text-[var(--spa-text-primary)] truncate">
                  E2EE Key Vault Active
                </span>
              </div>
              <span className="spa-comms-chip px-1.5 py-0.5 border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] text-[9px] font-bold text-[var(--spa-emerald)] shrink-0">
                <Lock className="size-2.5" />
                <span>v{vault.serverActiveKey?.keyVersion ?? 1}</span>
              </span>
            </div>

            <VaultEpochReadout vault={vault} />

            <p className="text-xs font-mono text-[var(--spa-text-secondary)] leading-relaxed">
              Your non-extractable <span className="text-[var(--spa-emerald)]">ECDH P-256</span>{' '}
              identity key is unlocked on this device. Switch freely between Standard TLS DMs and
              Opt-In E2EE Secret DMs in any thread.
            </p>
          </TacticalFrame>
        ) : (
          <CommsVaultCard vault={vault} inModal onUnlocked={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
};

export interface CommsSafetyNumberDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  peerName: string;
  safetyBlocks: string[];
}

export const CommsSafetyNumberDialog: React.FC<CommsSafetyNumberDialogProps> = ({
  open,
  onOpenChange,
  peerName,
  safetyBlocks,
}) => {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md border-0 bg-transparent p-0 shadow-none">
        <TacticalFrame
          variant="bulkhead"
          chamfer="lg"
          accent="emerald"
          contentClassName="p-5 gap-4"
        >
          <DialogHeader className="spa-comms-rail-divider pb-3 pr-8">
            <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-emerald)] flex items-center gap-1.5">
              <ShieldCheck className="size-3.5" />
              <span>Out-of-Band MITM Verification</span>
            </DialogDescription>
            <DialogTitle className="font-display text-base font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
              Safety Number with {peerName}
            </DialogTitle>
          </DialogHeader>

          <p className="text-xs font-mono text-[var(--spa-text-secondary)] leading-relaxed">
            Compare these 12 verification blocks with{' '}
            <strong className="text-[var(--spa-text-primary)]">{peerName}</strong>. Matching blocks
            confirm your <span className="text-[var(--spa-emerald)]">ECDH P-256</span> public keys
            have not been substituted.
          </p>

          <div className="grid grid-cols-3 gap-1.5 spa-surface-well spa-comms-signal-emerald p-3 border border-[var(--spa-border-emerald)]">
            {safetyBlocks.map((blk, i) => (
              <div
                key={i}
                className="px-2 py-1.5 bg-[var(--spa-bg-deck)] border border-[var(--spa-border-dim)] text-center"
              >
                <div className="spa-tabular text-[8px] text-[var(--spa-text-muted)]">
                  {String(i + 1).padStart(2, '0')}
                </div>
                <div className="spa-tabular text-xs font-bold text-[var(--spa-emerald)] tracking-widest">
                  {blk}
                </div>
              </div>
            ))}
          </div>
        </TacticalFrame>
      </DialogContent>
    </Dialog>
  );
};
