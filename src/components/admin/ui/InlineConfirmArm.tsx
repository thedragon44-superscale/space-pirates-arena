// src/components/admin/ui/InlineConfirmArm.tsx
// Tier 1 inline destructive safety: morphs delete trigger into `CONFIRM? [YES] [NO]` (h-7, auto-disarms after 4s or blur).
import React, { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SkinChrome } from '@/components/ui/tactical/SkinChrome';

export interface InlineConfirmArmProps {
  onConfirm: () => void;
  label?: string;
  confirmPrompt?: string;
  disabled?: boolean;
  busy?: boolean;
  autoDisarmMs?: number;
  iconOnly?: boolean;
  ariaLabel?: string;
  className?: string;
}

export const InlineConfirmArm: React.FC<InlineConfirmArmProps> = ({
  onConfirm,
  label = 'Remove',
  confirmPrompt = 'CONFIRM?',
  disabled = false,
  busy = false,
  autoDisarmMs = 4000,
  iconOnly = true,
  ariaLabel = 'Delete item',
  className,
}) => {
  const [armed, setArmed] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), autoDisarmMs);
    return () => window.clearTimeout(timer);
  }, [armed, autoDisarmMs]);

  if (!armed) {
    return (
      <button
        type="button"
        disabled={disabled || busy}
        aria-label={ariaLabel}
        title={ariaLabel}
        onClick={(e) => {
          e.stopPropagation();
          setArmed(true);
        }}
        className={cn(
          iconOnly
            ? 'spa-icon-bezel-btn spa-icon-bezel-hover-danger h-7 w-7 text-[var(--spa-danger)] hover:text-[#ff6b85] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0'
            : 'relative isolate inline-flex items-center justify-center gap-1 rounded-none border-0 bg-transparent text-[#ffe0eb] [text-shadow:0_1px_2px_rgba(0,0,0,0.95)] hover:text-white font-mono text-[10px] font-bold uppercase spa-snap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0 h-7 px-3',
          className
        )}
      >
        {!iconOnly && (
          <SkinChrome slot="btn-secondary" size="xs" tone="danger" underlay />
        )}
        <span className="relative z-10 inline-flex items-center gap-1">
          <Trash2 className="size-3.5" />
          {!iconOnly && <span>{label}</span>}
        </span>
      </button>
    );
  }

  return (
    <div
      ref={containerRef}
      tabIndex={-1}
      onBlur={(e) => {
        if (!containerRef.current?.contains(e.relatedTarget as Node | null)) {
          setArmed(false);
        }
      }}
      onClick={(e) => e.stopPropagation()}
      className={cn(
        'relative inline-flex items-center gap-1 min-h-8 px-2.5 py-1 rounded-none bg-[#06070a] font-mono text-[9px] font-bold uppercase shrink-0',
        className
      )}
    >
      <span
        aria-hidden="true"
        className="spa-inlet-chrome spa-inlet-chrome-compact spa-inlet-tone-danger"
      />
      <span className="relative z-30 text-[var(--spa-danger)] tracking-wider px-0.5">
        {confirmPrompt}
      </span>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setArmed(false);
          onConfirm();
        }}
        className="relative z-30 h-5 px-1.5 rounded-none bg-[var(--spa-danger)] text-[#06070a] hover:brightness-110 font-bold cursor-pointer disabled:opacity-40"
      >
        YES
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => setArmed(false)}
        className="relative z-30 h-5 px-1.5 rounded-none border border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] font-bold cursor-pointer"
      >
        NO
      </button>
    </div>
  );
};
