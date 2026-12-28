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

const SIZE_CLASSES: Record<ChamferButtonSize, string> = {
  xs: 'h-6 px-3 text-[10px] tracking-[0.12em] gap-1',
  sm: 'h-8 px-4 text-[11px] tracking-[0.13em] gap-1.5',
  md: 'h-10 px-5 text-xs tracking-[0.14em] gap-2',
  lg: 'h-12 px-7 text-sm tracking-[0.16em] gap-2.5',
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
    'text-[#fff3d1] font-extrabold [text-shadow:0_1px_2px_rgba(0,0,0,0.95)] group-hover/btn:text-white',
  telemetry:
    'text-[var(--spa-text-primary)] font-bold [text-shadow:0_1px_2px_rgba(0,0,0,0.9)] group-hover/btn:text-white',
  danger:
    'text-[#ffd4e4] font-bold [text-shadow:0_1px_2px_rgba(0,0,0,0.9)] group-hover/btn:text-white',
  ghost:
    'bg-transparent text-[var(--spa-text-secondary)] font-bold hover:bg-[rgba(16,23,38,0.72)] hover:text-[var(--spa-text-primary)]',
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
      'group/btn relative inline-flex spa-snap select-none',
      isPlated
        ? 'bg-transparent'
        : 'p-[1px] spa-chamfer-sm bg-transparent hover:bg-[var(--spa-border-dim)]',
      'active:translate-y-[1px] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--spa-cyan)]',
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
            'relative z-10 w-full h-full inline-flex items-center justify-center uppercase font-display spa-snap',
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
