// src/components/ui/tactical/ChamferButton.tsx
import React from 'react';
import { cn } from '@/lib/utils';
import { useUiKitStore } from '../../../services/uiKitService';
import { resolveNarrativeMediaUrl } from '../../../utils/mediaUrl';

export type ChamferButtonVariant = 'primary' | 'telemetry' | 'danger' | 'ghost';
export type ChamferButtonSize = 'xs' | 'sm' | 'md' | 'lg';

export interface ChamferButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ChamferButtonVariant;
  size?: ChamferButtonSize;
  /** Renders a visual span instead of a native <button> (for CTAs nested inside clickable cards). */
  asSpan?: boolean;
  uiId?: string;
}

const SIZE_CLASSES: Record<ChamferButtonSize, string> = {
  xs: 'h-6 px-2.5 text-[10px] tracking-[0.12em] gap-1',
  sm: 'h-8 px-3.5 text-[11px] tracking-[0.13em] gap-1.5',
  md: 'h-10 px-5 text-xs tracking-[0.14em] gap-2',
  lg: 'h-12 px-6 text-sm tracking-[0.16em] gap-2.5',
};

const OUTER_VARIANT: Record<ChamferButtonVariant, string> = {
  primary: 'bg-[rgba(255,198,64,0.85)] hover:bg-[var(--spa-cyan)]',
  telemetry: 'bg-[var(--spa-border-cyan)] hover:bg-[var(--spa-cyan)]',
  danger: 'bg-[var(--spa-border-magenta)] hover:bg-[var(--spa-magenta)]',
  ghost: 'bg-transparent hover:bg-[var(--spa-border-dim)]',
};

const INNER_VARIANT: Record<ChamferButtonVariant, string> = {
  primary:
    'bg-[linear-gradient(180deg,#ffb700_0%,#ff9d00_48%,#d96b00_100%)] text-[#070a10] font-extrabold hover:brightness-110',
  telemetry:
    'bg-[rgba(9,14,24,0.92)] text-[var(--spa-text-primary)] font-bold hover:bg-[rgba(0,229,255,0.16)] hover:text-white',
  danger:
    'bg-[rgba(34,8,20,0.92)] text-[#ffd0e2] font-bold hover:bg-[rgba(255,42,133,0.22)] hover:text-white',
  ghost:
    'bg-transparent text-[var(--spa-text-secondary)] font-bold hover:bg-[rgba(16,23,38,0.72)] hover:text-[var(--spa-text-primary)]',
};

export const ChamferButton = React.forwardRef<HTMLButtonElement, ChamferButtonProps>(
  (
    {
      variant = 'telemetry',
      size = 'md',
      asSpan = false,
      uiId,
      disabled,
      className,
      children,
      type = 'button',
      ...rest
    },
    ref
  ) => {
    const buttonBezelSlot = useUiKitStore((s) => s.activeKit?.slots?.button_bezel_9slice);
    const buttonBezelUrl = resolveNarrativeMediaUrl(buttonBezelSlot?.assetUrl);

    const outerClasses = cn(
      'group/btn relative inline-flex p-[1px] spa-chamfer-sm spa-snap select-none',
      'active:translate-y-[1px] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--spa-cyan)]',
      disabled ? 'opacity-45 pointer-events-none' : 'cursor-pointer',
      OUTER_VARIANT[variant],
      className
    );

    const innerContent = (
      <span
        data-ui-surface="true"
        data-ui-body="true"
        className={cn(
          'relative w-full h-full inline-flex items-center justify-center uppercase font-display spa-chamfer-sm-inner spa-snap',
          SIZE_CLASSES[size],
          INNER_VARIANT[variant]
        )}
      >
        {/* Electric cyan top-edge specular line on primary molten CTA */}
        {variant === 'primary' && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-[rgba(0,229,255,0.88)]"
          />
        )}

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

        {/* Modular UI Kit 9-slice button bezel overlay */}
        {buttonBezelUrl && (
          <span
            aria-hidden="true"
            className="spa-kit-9slice-btn pointer-events-none absolute inset-0 z-10"
            style={{
              opacity: buttonBezelSlot?.opacity ?? 0.9,
              mixBlendMode:
                (buttonBezelSlot?.blendMode as React.CSSProperties['mixBlendMode']) || 'normal',
            }}
          />
        )}

        {children}
      </span>
    );

    if (asSpan) {
      return (
        <span data-ui-id={uiId} data-ui-kind="chamfer-shell" className={outerClasses}>
          {innerContent}
        </span>
      );
    }

    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled}
        data-ui-id={uiId}
        data-ui-kind="chamfer-shell"
        className={outerClasses}
        {...rest}
      >
        {innerContent}
      </button>
    );
  }
);

ChamferButton.displayName = 'ChamferButton';
