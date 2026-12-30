// src/components/barracks/workspace/BarracksDialogs.tsx
// Unsaved-changes guard & Copy Loadout Slot <Dialog> modals for BarracksView.
import React from 'react';
import { AlertTriangle, Copy } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ChamferButton, TacticalFrame } from '@/components/ui/tactical';
import { ALL_SQUAD_IDS } from '@/utils/groupingColors';
import { LOADOUT_SLOTS, type SlotDraft, buildDraft } from './barracksTypes';

export interface BarracksDialogsProps {
  confirmDiscardAction: 'exit' | 'refresh' | null;
  onDismissDiscard: () => void;
  onConfirmDiscard: (action: 'exit' | 'refresh') => void;
  dirtySlotCount: number;
  copySlotModalOpen: boolean;
  onCopySlotModalOpenChange: (open: boolean) => void;
  editSlot: number;
  draftsBySlot: Record<number, SlotDraft>;
  onCopyFromSlot: (sourceSlot: number) => void;
}

export const BarracksDialogs: React.FC<BarracksDialogsProps> = ({
  confirmDiscardAction,
  onDismissDiscard,
  onConfirmDiscard,
  dirtySlotCount,
  copySlotModalOpen,
  onCopySlotModalOpenChange,
  editSlot,
  draftsBySlot,
  onCopyFromSlot,
}) => (
  <>
    {/* Unsaved Edits Confirmation Dialog (Exit / Refresh Guard) */}
    <Dialog
      open={confirmDiscardAction !== null}
      onOpenChange={(open) => {
        if (!open) onDismissDiscard();
      }}
    >
      <DialogContent className="sm:max-w-md border-0 bg-transparent p-0 shadow-none">
        <TacticalFrame variant="bulkhead" chamfer="md" accent="amber" contentClassName="p-5 gap-4">
          <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-2.5 pr-6">
            <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--spa-amber-hot)] flex items-center gap-1.5">
              <AlertTriangle className="size-3.5" />
              <span>Unsaved Barracks Changes</span>
            </DialogDescription>
            <DialogTitle className="font-display text-base font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
              {confirmDiscardAction === 'exit'
                ? 'Discard Unsaved Edits & Leave?'
                : 'Discard Unsaved Edits & Reload?'}
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs font-mono text-[var(--spa-text-secondary)] leading-relaxed">
            You have unsaved fleet or pilot changes in {dirtySlotCount} loadout slot
            {dirtySlotCount === 1 ? '' : 's'}. Continuing will discard those edits.
          </p>
          <div className="flex items-center justify-end gap-2">
            <ChamferButton
              type="button"
              size="sm"
              variant="ghost"
              onClick={onDismissDiscard}
            >
              Cancel
            </ChamferButton>
            <ChamferButton
              type="button"
              size="sm"
              variant="primary"
              onClick={() => {
                if (confirmDiscardAction) {
                  onConfirmDiscard(confirmDiscardAction);
                }
              }}
            >
              {confirmDiscardAction === 'exit' ? 'Discard & Leave' : 'Discard & Reload'}
            </ChamferButton>
          </div>
        </TacticalFrame>
      </DialogContent>
    </Dialog>

    {/* Copy Loadout Slot Dialog */}
    <Dialog open={copySlotModalOpen} onOpenChange={onCopySlotModalOpenChange}>
      <DialogContent className="sm:max-w-md border-0 bg-transparent p-0 shadow-none">
        <TacticalFrame variant="bulkhead" chamfer="md" accent="cyan" contentClassName="p-5 gap-4">
          <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-2.5 pr-6">
            <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--spa-cyan)] flex items-center gap-1.5">
              <Copy className="size-3.5" />
              <span>Copy Into Slot 0{editSlot}</span>
            </DialogDescription>
            <DialogTitle className="font-display text-base font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
              Select Source Loadout Slot
            </DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            {LOADOUT_SLOTS.filter((s) => s !== editSlot).map((slot) => {
              const src = draftsBySlot[slot] ?? buildDraft(slot);
              const squadCount = ALL_SQUAD_IDS.filter(
                (id) => (src.squadsById[id]?.units.length ?? 0) > 0
              ).length;
              const shipCount = ALL_SQUAD_IDS.reduce(
                (sum, id) => sum + (src.squadsById[id]?.units.length ?? 0),
                0
              );
              return (
                <button
                  key={slot}
                  type="button"
                  onClick={() => onCopyFromSlot(slot)}
                  className="px-3 py-2 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-cyan)] text-left flex items-center justify-between gap-2 cursor-pointer spa-snap"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-bold text-[var(--spa-text-primary)] truncate">
                      0{slot} · {src.name}
                    </div>
                    <div className="font-mono text-[10px] text-[var(--spa-text-muted)] spa-tabular">
                      {squadCount} squad{squadCount === 1 ? '' : 's'} · {shipCount} hull
                      {shipCount === 1 ? '' : 's'}
                      {src.flagshipPilotId > 0 ? ' · Fleet Commander' : ''}
                    </div>
                  </div>
                  <span className="font-mono text-[10px] uppercase text-[var(--spa-cyan)] shrink-0">
                    Copy →
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flex justify-end">
            <ChamferButton
              type="button"
              size="xs"
              variant="ghost"
              onClick={() => onCopySlotModalOpenChange(false)}
            >
              Cancel
            </ChamferButton>
          </div>
        </TacticalFrame>
      </DialogContent>
    </Dialog>
  </>
);
