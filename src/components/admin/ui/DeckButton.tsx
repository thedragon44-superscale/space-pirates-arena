// src/components/admin/ui/DeckButton.tsx
// Toonami Broadcast Deck tactile buttons (zero rounded corners, 2px borders, hard-offset snap).
import React from 'react';
import { cn } from '@/lib/utils';

export type DeckButtonVariant =
  | 'primary'
  | 'secondary'
  | 'amber'
  | 'cyan'
  | 'magenta'
  | 'emerald'
  | 'danger'
  | 'outline'
  | 'ghost';

export type DeckControlSize = 'sm' | 'md';

export interface DeckButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: DeckButtonVariant;
  size?: DeckControlSize;
  active?: boolean;
}

const VARIANT_CLASSES: Record<DeckButtonVariant, string> = {
  primary:
    'spa-btn-deck border-[var(--spa-amber)] bg-[var(--spa-amber)] text-[#06070a] hover:bg-[var(--spa-amber-hot)] hover:border-[var(--spa-amber-hot)]',
  secondary:
    'spa-btn-deck border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] text-[var(--spa-text-primary)] hover:border-[var(--spa-cyan)] hover:text-[var(--spa-cyan)]',
  amber:
    'spa-btn-deck border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)] hover:bg-[var(--spa-amber)] hover:text-[#06070a]',
  cyan:
    'spa-btn-deck border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)] hover:bg-[var(--spa-cyan)] hover:text-[#06070a]',
  magenta:
    'spa-btn-deck border-[var(--spa-magenta)] bg-[var(--spa-magenta-dim)] text-[var(--spa-magenta)] hover:bg-[var(--spa-magenta)] hover:text-[#06070a]',
  emerald:
    'spa-btn-deck border-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)] hover:bg-[var(--spa-emerald)] hover:text-[#06070a]',
  danger:
    'spa-btn-deck border-[var(--spa-danger)] bg-[var(--spa-danger-dim)] text-[var(--spa-danger)] hover:bg-[var(--spa-danger)] hover:text-[#06070a]',
  outline:
    'spa-btn-deck border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] text-[var(--spa-text-primary)] hover:border-[var(--spa-border-bright)] hover:bg-[var(--spa-bg-deck)]',
  ghost:
    'border-2 border-transparent bg-transparent text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-dim)] hover:bg-[var(--spa-surface-well)] hover:text-[var(--spa-text-primary)] spa-snap',
};

const ACTIVE_VARIANT_CLASSES: Record<DeckButtonVariant, string> = {
  primary: 'border-[var(--spa-border-bright)] bg-[var(--spa-amber-hot)] text-[#06070a]',
  secondary: 'border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)]',
  amber: 'border-[var(--spa-amber)] bg-[var(--spa-amber)] text-[#06070a]',
  cyan: 'border-[var(--spa-cyan)] bg-[var(--spa-cyan)] text-[#06070a]',
  magenta: 'border-[var(--spa-magenta)] bg-[var(--spa-magenta)] text-[#06070a]',
  emerald: 'border-[var(--spa-emerald)] bg-[var(--spa-emerald)] text-[#06070a]',
  danger: 'border-[var(--spa-danger)] bg-[var(--spa-danger)] text-[#06070a]',
  outline: 'border-[var(--spa-border-bright)] bg-[var(--spa-bg-deck)] text-[var(--spa-text-primary)]',
  ghost: 'border-[var(--spa-border-bright)] bg-[var(--spa-surface-well)] text-[var(--spa-text-primary)]',
};

export const DeckButton = React.forwardRef<HTMLButtonElement, DeckButtonProps>(
  ({ variant = 'outline', size = 'md', active = false, type = 'button', className, children, ...rest }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center gap-1.5 rounded-none font-mono font-bold uppercase tracking-[0.08em] whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed',
          size === 'sm' ? 'h-7 px-2.5 text-[10px]' : 'h-8 px-3 text-[11px]',
          VARIANT_CLASSES[variant],
          active && ACTIVE_VARIANT_CLASSES[variant],
          className
        )}
        {...rest}
      >
        {children}
      </button>
    );
  }
);
DeckButton.displayName = 'DeckButton';

export interface DeckIconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: DeckButtonVariant;
  size?: DeckControlSize;
  active?: boolean;
  ariaLabel?: string;
}

export const DeckIconButton = React.forwardRef<HTMLButtonElement, DeckIconButtonProps>(
  (
    {
      variant = 'outline',
      size = 'sm',
      active = false,
      type = 'button',
      ariaLabel,
      className,
      children,
      ...rest
    },
    ref
  ) => {
    return (
      <button
        ref={ref}
        type={type}
        aria-label={ariaLabel ?? rest['aria-label']}
        className={cn(
          'inline-flex items-center justify-center shrink-0 rounded-none cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed',
          size === 'sm' ? 'h-7 w-7' : 'h-8 w-8',
          VARIANT_CLASSES[variant],
          active && ACTIVE_VARIANT_CLASSES[variant],
          className
        )}
        {...rest}
      >
        {children}
      </button>
    );
  }
);
DeckIconButton.displayName = 'DeckIconButton';
