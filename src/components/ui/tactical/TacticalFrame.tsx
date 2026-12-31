// src/components/ui/tactical/TacticalFrame.tsx
import React from 'react';
import { cn } from '@/lib/utils';
import { SkinChrome } from './SkinChrome';

export type TacticalFrameVariant = 'telemetry' | 'bulkhead' | 'well';
export type TacticalFrameChamfer = 'sm' | 'md' | 'lg' | 'none';
export type TacticalFrameAccent = 'cyan' | 'magenta' | 'amber' | 'emerald' | 'none';
export type TacticalFrameChrome = 'auto' | 'bezel' | 'bezel-lg' | 'inlet' | 'flat';

export interface TacticalFrameProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: TacticalFrameVariant;
  chamfer?: TacticalFrameChamfer;
  accent?: TacticalFrameAccent;
  /** Controls 9-slice metal bezel rendering. 'auto' applies slim bezel to md/lg non-well cards; set 'flat' to disable on a specific card. */
  frameChrome?: TacticalFrameChrome;
  /** Optional localized 3px left-edge accent strip for faction dossiers, seats, or commanders ONLY. */
  factionColor?: string;
  headerLeft?: React.ReactNode;
  headerRight?: React.ReactNode;
  microgrid?: boolean;
  /** Enables crisp 75ms linear hover border/surface snap for clickable cards. */
  interactive?: boolean;
  /** Optional classes applied to the inner content wrapper. */
  contentClassName?: string;
  children: React.ReactNode;
}

const OUTER_CHAMFER: Record<TacticalFrameChamfer, string> = {
  sm: 'spa-chamfer-sm',
  md: 'spa-chamfer-md',
  lg: 'spa-chamfer-lg',
  none: '',
};

const INNER_CHAMFER: Record<TacticalFrameChamfer, string> = {
  sm: 'spa-chamfer-sm-inner',
  md: 'spa-chamfer-md-inner',
  lg: 'spa-chamfer-lg-inner',
  none: '',
};

const SURFACE_FILL: Record<TacticalFrameVariant, string> = {
  telemetry: 'spa-surface-telemetry-fill',
  bulkhead: 'spa-surface-bulkhead-fill',
  well: 'spa-surface-well-fill',
};

const BORDER_SHELL_COLOR: Record<TacticalFrameAccent, string> = {
  none: 'bg-[var(--spa-border-dim)]',
  cyan: 'bg-[var(--spa-border-cyan)]',
  magenta: 'bg-[var(--spa-border-magenta)]',
  amber: 'bg-[var(--spa-border-amber)]',
  emerald: 'bg-[var(--spa-border-emerald)]',
};

const INTERACTIVE_HOVER_BORDER: Record<TacticalFrameAccent, string> = {
  none: 'hover:bg-[var(--spa-border-cyan)]',
  cyan: 'hover:bg-[var(--spa-cyan)]',
  magenta: 'hover:bg-[var(--spa-magenta)]',
  amber: 'hover:bg-[var(--spa-amber)]',
  emerald: 'hover:bg-[var(--spa-emerald)]',
};

const BRACKET_COLOR: Record<TacticalFrameAccent, string> = {
  none: 'border-[rgba(0,229,255,0.45)]',
  cyan: 'border-[var(--spa-cyan)]',
  magenta: 'border-[var(--spa-magenta)]',
  amber: 'border-[var(--spa-amber)]',
  emerald: 'border-[var(--spa-emerald)]',
};

const BEZEL_HOVER_ACCENT: Record<TacticalFrameAccent, string> = {
  none: 'spa-bezel-chrome-none',
  cyan: 'spa-bezel-chrome-cyan',
  magenta: 'spa-bezel-chrome-magenta',
  amber: 'spa-bezel-chrome-amber',
  emerald: 'spa-bezel-chrome-emerald',
};

const INLET_ACCENT_CLASS: Record<TacticalFrameAccent, string> = {
  none: '',
  cyan: 'spa-inlet-tone-cyan',
  magenta: 'spa-inlet-tone-magenta',
  amber: 'spa-inlet-tone-amber',
  emerald: 'spa-inlet-tone-emerald',
};

export const TacticalFrame = React.forwardRef<HTMLDivElement, TacticalFrameProps>(
  (
    {
      variant = 'telemetry',
      chamfer = 'md',
      accent = 'none',
      frameChrome = 'auto',
      factionColor,
      headerLeft,
      headerRight,
      microgrid = false,
      interactive = false,
      className,
      contentClassName,
      children,
      ...rest
    },
    ref
  ) => {
    const hasHeader = headerLeft !== undefined || headerRight !== undefined;
    const baseBorderClass =
      accent === 'none' && variant === 'bulkhead'
        ? 'bg-[var(--spa-border-bright)]'
        : BORDER_SHELL_COLOR[accent];

    const resolvedChrome: 'bezel' | 'bezel-lg' | 'inlet' | 'flat' =
      frameChrome === 'auto'
        ? chamfer === 'none'
          ? 'flat'
          : variant === 'well' || chamfer === 'sm'
            ? 'inlet'
            : 'bezel'
        : frameChrome;
    const isBezel = resolvedChrome === 'bezel' || resolvedChrome === 'bezel-lg';
    const isBezelLg = resolvedChrome === 'bezel-lg';
    const isInlet = resolvedChrome === 'inlet';
    const hasGraphicFrame = isBezel || isInlet;

    return (
      <div
        ref={ref}
        className={cn(
          'relative flex flex-col spa-snap',
          hasGraphicFrame
            ? [
                isBezelLg ? 'p-[16px]' : isBezel ? 'p-[12px]' : 'p-[5px]',
                interactive && 'group cursor-pointer focus-visible:outline-none',
              ]
            : [
                'p-[1px]',
                OUTER_CHAMFER[chamfer],
                baseBorderClass,
                interactive && [
                  'group cursor-pointer focus-visible:outline-none focus-visible:bg-[var(--spa-cyan)]',
                  INTERACTIVE_HOVER_BORDER[accent],
                ],
              ],
          className
        )}
        {...rest}
      >
        <div
          className={cn(
            'relative flex-auto min-h-0 w-full overflow-hidden flex flex-col',
            !hasGraphicFrame && INNER_CHAMFER[chamfer],
            SURFACE_FILL[variant],
            microgrid && 'spa-microgrid'
          )}
        >
          {/* Specular hairline top highlight (flat chrome only) */}
          {!hasGraphicFrame && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-[rgba(180,225,255,0.22)] z-20"
            />
          )}

          {/* Localized 3px faction color strip (left edge ONLY) */}
          {factionColor && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-[3px] z-20"
              style={{ backgroundColor: factionColor }}
            />
          )}

          {/* CSS L-bracket corner accents (flat chrome only; bezel/inlet uses physical armored corners) */}
          {!hasGraphicFrame &&
            (chamfer === 'none' ? (
              <>
                <span
                  aria-hidden="true"
                  className={cn(
                    'pointer-events-none absolute top-0 left-0 w-2.5 h-2.5 border-t-2 border-l-2 z-20',
                    BRACKET_COLOR[accent]
                  )}
                />
                <span
                  aria-hidden="true"
                  className={cn(
                    'pointer-events-none absolute bottom-0 right-0 w-2.5 h-2.5 border-b-2 border-r-2 z-20',
                    BRACKET_COLOR[accent]
                  )}
                />
              </>
            ) : (
              <>
                <span
                  aria-hidden="true"
                  className={cn(
                    'pointer-events-none absolute top-1.5 right-1.5 w-2 h-2 border-t-2 border-r-2 z-20 opacity-85',
                    BRACKET_COLOR[accent]
                  )}
                />
                <span
                  aria-hidden="true"
                  className={cn(
                    'pointer-events-none absolute bottom-1.5 left-1.5 w-2 h-2 border-b-2 border-l-2 z-20 opacity-85',
                    BRACKET_COLOR[accent]
                  )}
                />
              </>
            ))}

          {/* Optional slim bulkhead header bar */}
          {hasHeader && (
            <div className="relative z-10 h-8 shrink-0 px-3 flex items-center justify-between gap-2 bg-[rgba(14,19,30,0.92)] border-b border-[var(--spa-border-dim)] overflow-hidden">
              <SkinChrome
                slot="section-header"
                size="sm"
                tone={accent === 'none' ? 'none' : accent}
                underlay
              />
              <div className="relative z-10 min-w-0 flex items-center gap-2 font-display text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--spa-text-primary)] truncate">
                {headerLeft}
              </div>
              {headerRight !== undefined && (
                <div className="relative z-10 shrink-0 flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-[var(--spa-text-secondary)]">
                  {headerRight}
                </div>
              )}
            </div>
          )}

          {/* Frame Body */}
          <div
            className={cn('relative z-10 flex-1 min-h-0 flex flex-col', contentClassName)}
          >
            {children}
          </div>
        </div>

        {/* 9-slice armored metal bezel or sub-inlet overlay */}
        {isBezel && (
          <span
            aria-hidden="true"
            className={cn(
              'spa-bezel-chrome',
              isBezelLg ? 'spa-bezel-chrome-lg' : 'spa-bezel-chrome-sm',
              interactive && BEZEL_HOVER_ACCENT[accent]
            )}
          />
        )}
        {isInlet && (
          <span
            aria-hidden="true"
            className={cn('spa-inlet-chrome', INLET_ACCENT_CLASS[accent])}
          />
        )}
      </div>
    );
  }
);

TacticalFrame.displayName = 'TacticalFrame';
