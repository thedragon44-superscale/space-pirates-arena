// src/components/shared/deckUi/DeckButton.tsx
// Broadcast Deck tactile buttons backed by 01_tactical_gunmetal SkinChrome plates.
import React from 'react';
import { cn } from '@/lib/utils';
import { SkinChrome, type SkinChromeSlot, type SkinChromeTone } from '@/components/ui/tactical/SkinChrome';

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

const SKIN_BY_VARIANT: Partial<
  Record<DeckButtonVariant, { slot: SkinChromeSlot; tone: SkinChromeTone }>
> = {
  primary: { slot: 'btn-primary', tone: 'none' },
  amber: { slot: 'btn-primary', tone: 'none' },
  secondary: { slot: 'btn-secondary', tone: 'none' },
  outline: { slot: 'btn-secondary', tone: 'none' },
  cyan: { slot: 'btn-secondary', tone: 'cyan' },
  emerald: { slot: 'btn-secondary', tone: 'emerald' },
  magenta: { slot: 'btn-secondary', tone: 'magenta' },
  danger: { slot: 'btn-secondary', tone: 'danger' },
};

const TEXT_BY_VARIANT: Record<DeckButtonVariant, string> = {
  primary: 'text-[var(--spa-ink-dark)] font-extrabold [text-shadow:none]',
  amber: 'text-[var(--spa-ink-dark)] font-extrabold [text-shadow:none]',
  secondary:
    'text-[#f4f5f0] font-bold [text-shadow:0_1px_2px_rgba(0,0,0,0.95)] hover:text-white',
  cyan:
    'text-[#d8fbff] font-bold [text-shadow:0_1px_2px_rgba(0,0,0,0.95)] hover:text-white',
  magenta:
    'text-[#ffd6ea] font-bold [text-shadow:0_1px_2px_rgba(0,0,0,0.95)] hover:text-white',
  emerald:
    'text-[#d5ffec] font-bold [text-shadow:0_1px_2px_rgba(0,0,0,0.95)] hover:text-white',
  danger:
    'text-[#ffe0eb] font-bold [text-shadow:0_1px_2px_rgba(0,0,0,0.95)] hover:text-white',
  outline:
    'text-[#f4f5f0] font-bold [text-shadow:0_1px_2px_rgba(0,0,0,0.95)] hover:text-white',
  ghost:
    'border border-transparent bg-transparent text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-dim)] hover:bg-[var(--spa-surface-well)] hover:text-[var(--spa-text-primary)] spa-snap',
};

const ICON_TONE_CLASS: Record<DeckButtonVariant, string> = {
  primary: 'text-[#fff3d1] spa-icon-bezel-active-amber',
  amber: 'text-[var(--spa-amber-hot)] spa-icon-bezel-active-amber',
  secondary: 'text-[var(--spa-text-primary)] hover:text-[var(--spa-cyan)]',
  outline: 'text-[var(--spa-text-secondary)] hover:text-[var(--spa-cyan)]',
  cyan: 'text-[var(--spa-cyan)] spa-icon-bezel-active-cyan',
  emerald: 'text-[var(--spa-emerald)] spa-icon-bezel-active-emerald',
  magenta: 'text-[#ff8cc0] spa-icon-bezel-hover-danger',
  danger: 'text-[#ff8aa0] spa-icon-bezel-active-danger',
  ghost: 'text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]',
};

export const DeckButton = React.forwardRef<HTMLButtonElement, DeckButtonProps>(
  ({ variant = 'outline', size = 'md', active = false, type = 'button', className, children, ...rest }, ref) => {
    const skin = SKIN_BY_VARIANT[variant];
    const isPlated = Boolean(skin);

    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'group/btn relative isolate inline-flex items-center justify-center gap-1.5 rounded-none border-0 bg-transparent font-mono uppercase tracking-[0.05em] leading-none whitespace-nowrap cursor-pointer outline-none active:translate-y-[1px] disabled:opacity-45 disabled:cursor-not-allowed spa-snap',
          isPlated && 'focus-visible:brightness-115 focus-visible:drop-shadow-[0_0_5px_var(--spa-cyan)]',
          // Endcap-safe padding: sm (20px endcap -> px-6=24px), md (24px endcap -> px-7=28px)
          size === 'sm' ? 'h-7 px-6 text-[10px]' : 'h-8 px-7 text-[11px]',
          TEXT_BY_VARIANT[variant],
          !isPlated && active && 'border-[var(--spa-border-bright)] bg-[var(--spa-surface-well)] text-[var(--spa-text-primary)]',
          className
        )}
        {...rest}
      >
        {skin && (
          <SkinChrome
            slot={skin.slot}
            tone={skin.tone}
            size={size === 'sm' ? 'xs' : 'sm'}
            underlay
            className={cn(
              skin.slot === 'btn-primary'
                ? 'group-hover/btn:brightness-105 group-focus-visible/btn:brightness-105'
                : 'group-hover/btn:brightness-110 group-focus-visible/btn:brightness-110',
              active && 'brightness-110 drop-shadow-[0_0_5px_rgba(0,229,255,0.45)]'
            )}
          />
        )}
        <span className="relative z-10 inline-flex min-w-0 max-w-full items-center justify-center gap-1.5 truncate leading-none">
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
          'shrink-0 cursor-pointer outline-none disabled:opacity-45 disabled:cursor-not-allowed',
          variant === 'ghost'
            ? 'inline-flex items-center justify-center border border-transparent hover:border-[var(--spa-border-dim)] hover:bg-[var(--spa-surface-well)] spa-snap'
            : 'spa-icon-bezel-btn border-0 focus-visible:brightness-115 focus-visible:drop-shadow-[0_0_5px_var(--spa-cyan)]',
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
