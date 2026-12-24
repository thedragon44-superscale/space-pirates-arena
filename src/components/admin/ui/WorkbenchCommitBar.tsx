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
import { DeckButton } from './DeckButton';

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
  saveAllCount,
  onSaveAll,
  alwaysVisible = false,
  hotkeysDisabled = false,
  className,
}) => {
  const isDirty = dirtyCount > 0;
  const blocked = hasInvalidJson || Boolean(invalidReason);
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
        'shrink-0 z-20 border-t-2 bg-[#06070a] px-4 py-2 flex flex-wrap items-center justify-between gap-2.5 font-mono spa-snap',
        blocked || errorMessage
          ? 'border-[var(--spa-danger)]'
          : isDirty
          ? 'border-[var(--spa-amber)]'
          : 'border-[var(--spa-border-dim)]',
        className
      )}
    >
      {/* Left: Broadcast Status Badge */}
      <div className="flex items-center gap-2 shrink-0">
        {blocked ? (
          <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-none bg-[var(--spa-danger)] text-[#06070a] text-[10px] font-bold uppercase tracking-wider">
            <AlertTriangle className="size-3" />
            <span>[ {invalidReason || 'INVALID JSON — FIX TO SAVE'} ]</span>
          </span>
        ) : isDirty ? (
          <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-none bg-[var(--spa-amber)] text-[#06070a] text-[10px] font-bold uppercase tracking-wider spa-tabular">
            <span>
              [ {dirtyCount} UNSAVED {dirtyCount === 1 ? 'CHANGE' : 'CHANGES'} ]
            </span>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-none border border-[var(--spa-emerald)]/50 bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)] text-[10px] font-bold uppercase tracking-wider">
            <CheckCircle2 className="size-3" />
            <span>[ SYNCED ]</span>
          </span>
        )}
      </div>

      {/* Center: Unified Save / Error Toast Ticker */}
      <div className="flex-1 min-w-[160px] flex items-center justify-center">
        {errorMessage ? (
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-none border border-[var(--spa-danger)] bg-[var(--spa-danger-dim)] text-[11px] font-semibold text-[var(--spa-danger)] max-w-full">
            <AlertTriangle className="size-3.5 shrink-0" />
            <span className="truncate">{errorMessage}</span>
            {onDismissToast && (
              <button
                type="button"
                aria-label="Dismiss error"
                onClick={onDismissToast}
                className="shrink-0 hover:text-white cursor-pointer"
              >
                <X className="size-3" />
              </button>
            )}
          </div>
        ) : statusMessage ? (
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-none border border-[var(--spa-emerald)]/60 bg-[var(--spa-emerald-dim)] text-[11px] font-semibold text-[var(--spa-emerald)] max-w-full">
            <CheckCircle2 className="size-3.5 shrink-0" />
            <span className="truncate">{statusMessage}</span>
            {onDismissToast && (
              <button
                type="button"
                aria-label="Dismiss status"
                onClick={onDismissToast}
                className="shrink-0 hover:text-white cursor-pointer"
              >
                <X className="size-3" />
              </button>
            )}
          </div>
        ) : null}
      </div>

      {/* Right: Undo, Discard, Commit & Optional Save All */}
      <div className="flex items-center gap-1.5 shrink-0">
        {onUndo && (
          <DeckButton
            size="sm"
            variant="outline"
            disabled={!canUndo || saving}
            onClick={onUndo}
          >
            <Undo2 className="size-3" />
            <span>[UNDO CTRL+Z]</span>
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
            <span>[DISCARD]</span>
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
            <span>[SAVE ALL ({saveAllCount})]</span>
          </DeckButton>
        )}

        <DeckButton
          size="sm"
          variant="primary"
          disabled={!canCommit}
          onClick={onCommit}
        >
          <Save className="size-3" />
          <span>{saving ? '[SAVING...]' : `[${commitLabel} CTRL+S]`}</span>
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
        showCloseButton={!saving}
        className="p-0 gap-0 rounded-none border-2 border-[var(--spa-amber)] bg-[var(--spa-surface-bulkhead)] shadow-[4px_4px_0px_#000000] sm:max-w-md"
      >
        <DialogHeader className="px-4 py-3 border-b-2 border-[var(--spa-border-dim)] spa-hazard-hatch">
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
      </DialogContent>
    </Dialog>
  );
};
