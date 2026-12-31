// src/components/ui/tactical/ChamferButton.tsx
import React from 'react';
import { cn } from '@/lib/utils';

export type ChamferButtonVariant = 'primary' | 'telemetry' | 'danger' | 'ghost';
export type ChamferButtonSize = 'xs' | 'sm' | 'md' | 'lg';

export interface ChamferButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ChamferButtonVariant;
  size?: ChamferButtonSize;
  /** Renders a visual span instead of a native <button> (for CTAs nested inside clickable cards). */
  asSpan?: boolean;
}

// Endcap-safe horizontal padding: px >= border-image-width-x + 4px
// xs: 20+4=24px (px-6), sm: 24+4=28px (px-7), md: 32+4=36px (px-9), lg: 40+4=44px (px-11)
const SIZE_CLASSES: Record<ChamferButtonSize, string> = {
  xs: 'h-6 px-6 text-[10px] font-sans font-bold tracking-[0.05em] leading-none whitespace-nowrap gap-1',
  sm: 'h-8 px-7 text-[11px] font-sans font-bold tracking-[0.05em] leading-none whitespace-nowrap gap-1.5',
  md: 'h-10 px-9 text-xs font-display tracking-[0.06em] leading-none whitespace-nowrap gap-2',
  lg: 'h-12 px-11 text-sm font-display tracking-[0.07em] leading-none whitespace-nowrap gap-2.5',
};

const PLATE_SIZE_CLASS: Record<ChamferButtonSize, string> = {
  xs: 'spa-btn-plate-xs',
  sm: 'spa-btn-plate-sm',
  md: 'spa-btn-plate-md',
  lg: 'spa-btn-plate-lg',
};

const PLATE_VARIANT_CLASS: Partial<Record<ChamferButtonVariant, string>> = {
  primary: 'spa-btn-plate-primary',
  telemetry: 'spa-btn-plate-telemetry',
  danger: 'spa-btn-plate-danger',
};

const INNER_TEXT_VARIANT: Record<ChamferButtonVariant, string> = {
  primary:
    'text-[var(--spa-ink-dark)] font-semibold [text-shadow:none]',
  telemetry:
    'text-[#f4f5f0] font-normal [text-shadow:0_1px_2px_rgba(0,0,0,0.95)] group-hover/btn:text-white',
  danger:
    'text-[#ffe0eb] font-normal [text-shadow:0_1px_2px_rgba(0,0,0,0.95)] group-hover/btn:text-white',
  ghost:
    'bg-transparent text-[var(--spa-text-secondary)] font-normal hover:bg-[rgba(16,23,38,0.72)] hover:text-[var(--spa-text-primary)]',
};

export const ChamferButton = React.forwardRef<HTMLButtonElement, ChamferButtonProps>(
  (
    {
      variant = 'telemetry',
      size = 'md',
      asSpan = false,
      disabled,
      className,
      children,
      type = 'button',
      ...rest
    },
    ref
  ) => {
    const isPlated = variant !== 'ghost';

    const outerClasses = cn(
      'group/btn relative inline-flex spa-snap select-none outline-none',
      isPlated
        ? 'border-0 bg-transparent focus-visible:brightness-115 focus-visible:drop-shadow-[0_0_5px_var(--spa-cyan)]'
        : 'p-[1px] spa-chamfer-sm bg-transparent hover:bg-[var(--spa-border-dim)] focus-visible:ring-1 focus-visible:ring-[var(--spa-cyan)]',
      'active:translate-y-[1px]',
      disabled ? 'opacity-45 pointer-events-none' : 'cursor-pointer',
      className
    );

    const innerContent = (
      <>
        {isPlated && (
          <span
            aria-hidden="true"
            className={cn(
              'spa-btn-plate',
              PLATE_VARIANT_CLASS[variant],
              PLATE_SIZE_CLASS[size]
            )}
          />
        )}

        <span
          className={cn(
            'relative z-10 w-full h-full min-w-0 max-w-full inline-flex items-center justify-center uppercase overflow-hidden spa-snap',
            !isPlated && 'spa-chamfer-sm-inner',
            SIZE_CLASSES[size],
            INNER_TEXT_VARIANT[variant]
          )}
        >
          {/* Hover corner brackets for ghost variant */}
          {variant === 'ghost' && (
            <>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0.5 left-0.5 w-1.5 h-1.5 border-t border-l border-[var(--spa-cyan)] opacity-0 group-hover/btn:opacity-100 spa-snap"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-0.5 right-0.5 w-1.5 h-1.5 border-b border-r border-[var(--spa-cyan)] opacity-0 group-hover/btn:opacity-100 spa-snap"
              />
            </>
          )}

          {children}
        </span>
      </>
    );

    if (asSpan) {
      return <span className={outerClasses}>{innerContent}</span>;
    }

    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled}
        className={outerClasses}
        {...rest}
      >
        {innerContent}
      </button>
    );
  }
);

ChamferButton.displayName = 'ChamferButton';
