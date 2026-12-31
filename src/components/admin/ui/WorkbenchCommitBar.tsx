// src/components/admin/ui/WorkbenchCommitBar.tsx
// Adult Swim / Toonami Broadcast Deck Bottom Chyron Commit Bar + UnsavedChangesGuardDialog.
// Docks at the bottom of the active admin workspace (shrink-0), wiring Ctrl+S / Ctrl+Z safely.
import React from 'react';
import { AlertTriangle, CheckCircle2, RotateCcw, Save, Undo2, X } from 'lucide-react';
import { useHotkeys } from 'react-hotkeys-hook';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { isInteractiveControlTarget } from '@/components/mapBuilder/shared/editorHotkeys';
import { TacticalFrame, SkinChrome } from '@/components/ui/tactical';
import { DeckButton } from '@/components/shared/deckUi';

export interface WorkbenchCommitBarProps {
  dirtyCount: number;
  saving?: boolean;
  hasInvalidJson?: boolean;
  invalidReason?: string | null;
  statusMessage?: string | null;
  errorMessage?: string | null;
  onDismissToast?: () => void;
  canUndo?: boolean;
  onUndo?: () => void;
  onDiscard?: () => void;
  onCommit: () => void;
  commitLabel?: string;
  commitDisabled?: boolean;
  /** Optional multi-record Save All action (e.g. Units Roster / Resources) */
  saveAllCount?: number;
  onSaveAll?: () => void;
  /** Keep bar mounted even when clean (displays toast/status strip) */
  alwaysVisible?: boolean;
  hotkeysDisabled?: boolean;
  className?: string;
}

export const WorkbenchCommitBar: React.FC<WorkbenchCommitBarProps> = ({
  dirtyCount,
  saving = false,
  hasInvalidJson = false,
  invalidReason,
  statusMessage,
  errorMessage,
  onDismissToast,
  canUndo = false,
  onUndo,
  onDiscard,
  onCommit,
  commitLabel = 'COMMIT',
  commitDisabled = false,
  saveAllCount,
  onSaveAll,
  alwaysVisible = false,
  hotkeysDisabled = false,
  className,
}) => {
  const isDirty = dirtyCount > 0;
  const blocked = hasInvalidJson || Boolean(invalidReason) || commitDisabled;
  const canCommit = isDirty && !saving && !blocked;

  useHotkeys(
    'mod+s',
    (e) => {
      e.preventDefault();
      if (canCommit) onCommit();
    },
    {
      enabled: !hotkeysDisabled && canCommit,
      enableOnFormTags: true,
      preventDefault: true,
    }
  );

  useHotkeys(
    'mod+z',
    (e) => {
      e.preventDefault();
      if (canUndo && onUndo) onUndo();
    },
    {
      enabled: !hotkeysDisabled && canUndo && Boolean(onUndo),
      preventDefault: true,
      ignoreEventWhen: (e) => isInteractiveControlTarget(e.target),
    }
  );

  const hasToast = Boolean(statusMessage || errorMessage);
  if (!alwaysVisible && !isDirty && !hasToast && !blocked) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="Workbench Commit Bar"
      className={cn(
        'relative shrink-0 z-20 min-h-[52px] bg-[#06070a] px-6 sm:px-8 py-2 flex flex-wrap items-center justify-between gap-2.5 font-mono spa-snap overflow-hidden',
        className
      )}
    >
      {/* 3-slice armored bottom bulkhead rail */}
      <span aria-hidden="true" className="spa-rail-bottom-bg" />

      {/* Left: Armored Status / Alert Bay */}
      <div className="relative z-10 flex items-center gap-2 shrink-0">
        {blocked ? (
          <span className="relative h-8 px-6 inline-flex items-center gap-1.5 text-[#ffb4c2] text-[10px] font-bold uppercase tracking-wider [text-shadow:0_1px_2px_rgba(0,0,0,0.92)]">
            <span aria-hidden="true" className="spa-alert-bay-bg spa-inlet-tone-danger" />
            <AlertTriangle className="relative z-10 size-3 text-[var(--spa-danger)]" />
            <span className="relative z-10">{invalidReason || 'INVALID JSON — FIX TO SAVE'}</span>
          </span>
        ) : isDirty ? (
          <span className="relative h-8 px-6 inline-flex items-center gap-1.5 text-[var(--spa-amber-hot)] text-[10px] font-bold uppercase tracking-wider spa-tabular [text-shadow:0_1px_2px_rgba(0,0,0,0.92)]">
            <span aria-hidden="true" className="spa-alert-bay-bg spa-inlet-tone-amber" />
            <span className="relative z-10">
              {dirtyCount} UNSAVED {dirtyCount === 1 ? 'CHANGE' : 'CHANGES'}
            </span>
          </span>
        ) : (
          <span className="relative h-8 px-6 inline-flex items-center gap-1.5 text-[var(--spa-emerald)] text-[10px] font-bold uppercase tracking-wider [text-shadow:0_1px_2px_rgba(0,0,0,0.92)]">
            <span aria-hidden="true" className="spa-alert-bay-bg spa-inlet-tone-emerald" />
            <CheckCircle2 className="relative z-10 size-3" />
            <span className="relative z-10">SYNCED</span>
          </span>
        )}
      </div>

      {/* Center: Unified Save / Error Toast Ticker */}
      <div className="relative z-10 flex-1 min-w-[160px] flex items-center justify-center">
        {errorMessage ? (
          <div className="relative isolate inline-flex items-center gap-2 px-5 py-1.5 rounded-none border-0 bg-transparent text-[11px] font-semibold text-[#ffb4c2] max-w-full overflow-hidden [text-shadow:0_1px_2px_rgba(0,0,0,0.9)]">
            <SkinChrome slot="toast-banner" tone="danger" underlay />
            <AlertTriangle className="relative z-10 size-3.5 shrink-0 text-[var(--spa-danger)]" />
            <span className="relative z-10 truncate">{errorMessage}</span>
            {onDismissToast && (
              <button
                type="button"
                aria-label="Dismiss error"
                onClick={onDismissToast}
                className="relative z-10 shrink-0 hover:text-white cursor-pointer"
              >
                <X className="size-3" />
              </button>
            )}
          </div>
        ) : statusMessage ? (
          <div className="relative isolate inline-flex items-center gap-2 px-5 py-1.5 rounded-none border-0 bg-transparent text-[11px] font-semibold text-[var(--spa-emerald)] max-w-full overflow-hidden [text-shadow:0_1px_2px_rgba(0,0,0,0.9)]">
            <SkinChrome slot="toast-banner" tone="emerald" underlay />
            <CheckCircle2 className="relative z-10 size-3.5 shrink-0" />
            <span className="relative z-10 truncate">{statusMessage}</span>
            {onDismissToast && (
              <button
                type="button"
                aria-label="Dismiss status"
                onClick={onDismissToast}
                className="relative z-10 shrink-0 hover:text-white cursor-pointer"
              >
                <X className="size-3" />
              </button>
            )}
          </div>
        ) : null}
      </div>

      {/* Right: Undo, Discard, Commit & Optional Save All */}
      <div className="relative z-10 flex items-center gap-1.5 shrink-0">
        {onUndo && (
          <DeckButton
            size="sm"
            variant="outline"
            disabled={!canUndo || saving}
            onClick={onUndo}
          >
            <Undo2 className="size-3" />
            <span>UNDO CTRL+Z</span>
          </DeckButton>
        )}

        {onDiscard && isDirty && (
          <DeckButton
            size="sm"
            variant="danger"
            disabled={saving}
            onClick={onDiscard}
          >
            <RotateCcw className="size-3" />
            <span>DISCARD</span>
          </DeckButton>
        )}

        {onSaveAll && saveAllCount !== undefined && saveAllCount > 1 && (
          <DeckButton
            size="sm"
            variant="cyan"
            disabled={saving || blocked}
            onClick={onSaveAll}
          >
            <Save className="size-3" />
            <span>SAVE ALL ({saveAllCount})</span>
          </DeckButton>
        )}

        <DeckButton
          size="sm"
          variant="primary"
          disabled={!canCommit}
          onClick={onCommit}
        >
          <Save className="size-3" />
          <span>{saving ? 'SAVING...' : `${commitLabel} CTRL+S`}</span>
        </DeckButton>
      </div>
    </div>
  );
};

export interface UnsavedChangesGuardDialogProps {
  open: boolean;
  title?: string;
  description: string;
  saving?: boolean;
  canSave?: boolean;
  onSaveAndContinue?: () => void;
  onDiscardAndContinue: () => void;
  onCancel: () => void;
}

export const UnsavedChangesGuardDialog: React.FC<UnsavedChangesGuardDialogProps> = ({
  open,
  title = 'Unsaved Broadcast Changes',
  description,
  saving = false,
  canSave = true,
  onSaveAndContinue,
  onDiscardAndContinue,
  onCancel,
}) => {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !saving) onCancel();
      }}
    >
      <DialogContent
        frameless
        showCloseButton={!saving}
        className="p-0 gap-0 border-0 bg-transparent shadow-none sm:max-w-md"
      >
        <TacticalFrame variant="bulkhead" chamfer="md" accent="amber">
          <DialogHeader className="px-4 py-3 border-b border-[var(--spa-border-dim)] spa-hazard-hatch pr-10">
            <DialogTitle className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)]">
              <AlertTriangle className="size-4 shrink-0" />
              <span>{title}</span>
            </DialogTitle>
            <DialogDescription className="pt-1 font-sans text-xs leading-relaxed text-[var(--spa-text-secondary)]">
              {description}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="px-4 py-3 bg-[var(--spa-bg-deck)] flex-row justify-end gap-2">
            <DeckButton size="sm" variant="outline" disabled={saving} onClick={onCancel}>
              Cancel
            </DeckButton>
            <DeckButton
              size="sm"
              variant="danger"
              disabled={saving}
              onClick={onDiscardAndContinue}
            >
              Discard &amp; Continue
            </DeckButton>
            {onSaveAndContinue && (
              <DeckButton
                size="sm"
                variant="primary"
                disabled={saving || !canSave}
                onClick={onSaveAndContinue}
              >
                {saving ? 'Saving...' : 'Save & Continue'}
              </DeckButton>
            )}
          </DialogFooter>
        </TacticalFrame>
      </DialogContent>
    </Dialog>
  );
};
