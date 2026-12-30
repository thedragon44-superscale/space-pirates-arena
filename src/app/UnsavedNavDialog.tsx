// src/app/UnsavedNavDialog.tsx
// Shell-level confirmation dialog shown when navigating away from dirty workspaces.
import React from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ChamferButton, TacticalFrame, TelemetryWell } from '@/components/ui/tactical';
import type { PendingNavConfirm } from './lazyStudios';

export interface UnsavedNavDialogProps {
  pending: PendingNavConfirm | null;
  onDismiss: () => void;
  onConfirmDiscard: () => void;
}

export const UnsavedNavDialog: React.FC<UnsavedNavDialogProps> = ({
  pending,
  onDismiss,
  onConfirmDiscard,
}) => (
  <Dialog
    open={pending !== null}
    onOpenChange={(open) => {
      if (!open) onDismiss();
    }}
  >
    <DialogContent className="sm:max-w-md border-0 bg-transparent p-0 shadow-none">
      <TacticalFrame
        variant="bulkhead"
        chamfer="lg"
        accent="amber"
        contentClassName="p-6 gap-4"
      >
        <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
          <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-amber-hot)] flex items-center gap-1.5">
            <AlertTriangle className="size-3.5" />
            <span>Unsaved Edits Detected</span>
          </DialogDescription>
          <DialogTitle className="font-display text-lg font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
            Discard Unsaved Changes?
          </DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-2 text-xs text-[var(--spa-text-secondary)]">
          {pending?.warnings.map((msg, i) => (
            <TelemetryWell key={i} tone="amber" compact>
              <div className="text-[11px] text-[#ffe1a6]">{msg}</div>
            </TelemetryWell>
          ))}
          <p className="text-[var(--spa-text-muted)] leading-relaxed">
            Leaving this screen now will discard your unsaved edits.
          </p>
        </div>

        <DialogFooter className="gap-2">
          <ChamferButton
            type="button"
            variant="ghost"
            size="sm"
            onClick={onDismiss}
          >
            Stay &amp; Keep Editing
          </ChamferButton>
          <ChamferButton
            type="button"
            variant="danger"
            size="sm"
            onClick={onConfirmDiscard}
          >
            Discard &amp; Leave
          </ChamferButton>
        </DialogFooter>
      </TacticalFrame>
    </DialogContent>
  </Dialog>
);
