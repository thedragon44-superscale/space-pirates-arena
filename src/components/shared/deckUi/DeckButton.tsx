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

const PLATE_BY_VARIANT: Partial<Record<DeckButtonVariant, string>> = {
  primary: 'spa-btn-plate-primary',
  amber: 'spa-btn-plate-primary',
  secondary: 'spa-btn-plate-telemetry',
  outline: 'spa-btn-plate-telemetry',
  cyan: 'spa-btn-plate-telemetry',
  emerald: 'spa-btn-plate-telemetry spa-inlet-tone-emerald',
  magenta: 'spa-btn-plate-danger',
  danger: 'spa-btn-plate-danger',
};

const TEXT_BY_VARIANT: Record<DeckButtonVariant, string> = {
  primary:
    'text-[#fff3d1] font-extrabold [text-shadow:0_1px_2px_rgba(0,0,0,0.95)] hover:text-white',
  secondary:
    'text-[var(--spa-text-primary)] [text-shadow:0_1px_2px_rgba(0,0,0,0.9)] hover:text-white',
  amber:
    'text-[var(--spa-amber-hot)] [text-shadow:0_1px_2px_rgba(0,0,0,0.92)] hover:text-white',
  cyan:
    'text-[var(--spa-cyan)] [text-shadow:0_1px_2px_rgba(0,0,0,0.92)] hover:text-white',
  magenta:
    'text-[#ff8cc0] [text-shadow:0_1px_2px_rgba(0,0,0,0.92)] hover:text-white',
  emerald:
    'text-[var(--spa-emerald)] [text-shadow:0_1px_2px_rgba(0,0,0,0.92)] hover:text-white',
  danger:
    'text-[#ffb4c4] [text-shadow:0_1px_2px_rgba(0,0,0,0.92)] hover:text-white',
  outline:
    'text-[var(--spa-text-primary)] [text-shadow:0_1px_2px_rgba(0,0,0,0.9)] hover:text-white',
  ghost:
    'border border-transparent bg-transparent text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-dim)] hover:bg-[var(--spa-surface-well)] hover:text-[var(--spa-text-primary)] spa-snap',
};

const ICON_TONE_CLASS: Record<DeckButtonVariant, string> = {
  primary: 'text-[#fff3d1] spa-icon-bezel-active-amber',
  amber: 'text-[var(--spa-amber-hot)] spa-icon-bezel-active-amber',
  secondary: 'text-[var(--spa-text-primary)] hover:text-[var(--spa-cyan)]',
  outline: 'text-[var(--spa-text-secondary)] hover:text-[var(--spa-cyan)]',
  cyan: 'text-[var(--spa-cyan)]',
  emerald: 'text-[var(--spa-emerald)] spa-icon-bezel-active-emerald',
  magenta: 'text-[#ff8cc0] spa-icon-bezel-hover-danger',
  danger: 'text-[#ff8aa0] spa-icon-bezel-active-danger',
  ghost: 'text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]',
};

export const DeckButton = React.forwardRef<HTMLButtonElement, DeckButtonProps>(
  ({ variant = 'outline', size = 'md', active = false, type = 'button', className, children, ...rest }, ref) => {
    const isPlated = variant !== 'ghost';

    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'group/btn relative inline-flex items-center justify-center gap-1.5 rounded-none font-mono font-bold uppercase tracking-[0.08em] whitespace-nowrap cursor-pointer active:translate-y-[1px] disabled:opacity-45 disabled:cursor-not-allowed spa-snap',
          size === 'sm' ? 'h-7 px-3.5 text-[10px]' : 'h-8 px-4 text-[11px]',
          TEXT_BY_VARIANT[variant],
          !isPlated && active && 'border-[var(--spa-border-bright)] bg-[var(--spa-surface-well)] text-[var(--spa-text-primary)]',
          className
        )}
        {...rest}
      >
        {isPlated && (
          <span
            aria-hidden="true"
            className={cn(
              'spa-btn-plate',
              size === 'sm' ? 'spa-btn-plate-xs' : 'spa-btn-plate-sm',
              PLATE_BY_VARIANT[variant],
              active && 'brightness-125 drop-shadow-[0_0_5px_rgba(0,229,255,0.45)]'
            )}
          />
        )}
        <span className="relative z-10 inline-flex items-center justify-center gap-1.5">
          {children}
        </span>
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
          'shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed',
          variant === 'ghost'
            ? 'inline-flex items-center justify-center border border-transparent hover:border-[var(--spa-border-dim)] hover:bg-[var(--spa-surface-well)] spa-snap'
            : 'spa-icon-bezel-btn',
          size === 'sm' ? 'h-7 w-7' : 'h-8 w-8',
          ICON_TONE_CLASS[variant],
          active && 'brightness-125',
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
