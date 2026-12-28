// src/components/admin/ui/AdminConfirmDialog.tsx
// Tier 2 Broadcast Deck destructive / high-impact confirmation modal (z-[100])
// extending ConfirmDeleteDialog conventions with hazard-hatched header & Impact Summary rows.
import React from 'react';
import { AlertTriangle, ShieldAlert } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { TacticalFrame } from '@/components/ui/tactical';
import { DeckButton } from './DeckButton';

export type AdminConfirmAccent = 'danger' | 'magenta' | 'amber';

export interface AdminConfirmImpactItem {
  label: string;
  value: string;
  tone?: 'default' | 'danger' | 'amber' | 'emerald' | 'magenta';
}

export interface AdminConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  impactItems?: ReadonlyArray<AdminConfirmImpactItem>;
  confirmLabel?: string;
  cancelLabel?: string;
  accent?: AdminConfirmAccent;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

const TITLE_COLOR_BY_ACCENT: Record<AdminConfirmAccent, string> = {
  danger: 'text-[var(--spa-danger)]',
  magenta: 'text-[var(--spa-magenta)]',
  amber: 'text-[var(--spa-amber-hot)]',
};

export const AdminConfirmDialog: React.FC<AdminConfirmDialogProps> = ({
  open,
  title,
  description,
  impactItems,
  confirmLabel = 'Confirm Action',
  cancelLabel = 'Cancel',
  accent = 'danger',
  busy = false,
  onCancel,
  onConfirm,
}) => {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !busy) onCancel();
      }}
    >
      <DialogContent
        showCloseButton={!busy}
        className="p-0 gap-0 border-0 bg-transparent shadow-none sm:max-w-md"
      >
        <TacticalFrame
          variant="bulkhead"
          chamfer="md"
          accent={accent === 'amber' ? 'amber' : 'magenta'}
        >
          <DialogHeader
            className={cn(
              'px-4 py-3 border-b border-[var(--spa-border-dim)] pr-10',
              accent === 'danger' ? 'spa-hazard-hatch-danger' : 'spa-hazard-hatch'
            )}
          >
            <DialogTitle
              className={cn(
                'flex items-center gap-2 font-display text-sm font-bold uppercase tracking-[0.12em]',
                TITLE_COLOR_BY_ACCENT[accent]
              )}
            >
              {accent === 'magenta' ? (
                <ShieldAlert className="size-4 shrink-0" />
              ) : (
                <AlertTriangle className="size-4 shrink-0" />
              )}
              <span>{title}</span>
            </DialogTitle>
            <DialogDescription className="pt-1 font-sans text-xs leading-relaxed text-[var(--spa-text-secondary)]">
              {description}
            </DialogDescription>
          </DialogHeader>

          {impactItems && impactItems.length > 0 && (
            <div className="px-4 py-3 flex flex-col gap-1.5 bg-[var(--spa-surface-well)] border-b border-[var(--spa-border-dim)]">
              <div className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-[var(--spa-text-muted)]">
                [IMPACT SUMMARY]
              </div>
              {impactItems.map((item, idx) => (
                <div
                  key={`${item.label}-${idx}`}
                  className="flex items-center justify-between gap-2 font-mono text-[11px]"
                >
                  <span className="text-[var(--spa-text-secondary)] uppercase text-[10px]">
                    {item.label}
                  </span>
                  <span
                    className={cn(
                      'font-bold spa-tabular text-right',
                      item.tone === 'danger' && 'text-[var(--spa-danger)]',
                      item.tone === 'amber' && 'text-[var(--spa-amber-hot)]',
                      item.tone === 'emerald' && 'text-[var(--spa-emerald)]',
                      item.tone === 'magenta' && 'text-[var(--spa-magenta)]',
                      (!item.tone || item.tone === 'default') && 'text-[var(--spa-text-primary)]'
                    )}
                  >
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          )}

          <DialogFooter className="px-4 py-3 bg-[var(--spa-bg-deck)] flex-row justify-end gap-2">
            <DeckButton
              size="md"
              variant="outline"
              disabled={busy}
              onClick={onCancel}
            >
              {cancelLabel}
            </DeckButton>
            <DeckButton
              size="md"
              variant={accent === 'magenta' ? 'magenta' : accent === 'amber' ? 'primary' : 'danger'}
              disabled={busy}
              onClick={onConfirm}
            >
              {busy ? 'EXECUTING...' : confirmLabel}
            </DeckButton>
          </DialogFooter>
        </TacticalFrame>
      </DialogContent>
    </Dialog>
  );
};
