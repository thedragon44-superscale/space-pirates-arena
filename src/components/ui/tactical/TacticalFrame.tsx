// src/components/ui/tactical/TacticalFrame.tsx
import React from 'react';
import { cn } from '@/lib/utils';
import { useUiKitStore } from '../../../services/uiKitService';
import { resolveNarrativeMediaUrl } from '../../../utils/mediaUrl';

export type TacticalFrameVariant = 'telemetry' | 'bulkhead' | 'well';
export type TacticalFrameChamfer = 'sm' | 'md' | 'lg' | 'none';
export type TacticalFrameAccent = 'cyan' | 'magenta' | 'amber' | 'emerald' | 'none';

export interface TacticalFrameProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: TacticalFrameVariant;
  chamfer?: TacticalFrameChamfer;
  accent?: TacticalFrameAccent;
  /** Optional localized 3px left-edge accent strip for faction dossiers, seats, or commanders ONLY. */
  factionColor?: string;
  headerLeft?: React.ReactNode;
  headerRight?: React.ReactNode;
  microgrid?: boolean;
  /** Enables crisp 75ms linear hover border/surface snap for clickable cards. */
  interactive?: boolean;
  /** Optional classes applied to the inner content wrapper. */
  contentClassName?: string;
  /** Optional stable identifier enabling click-to-edit overrides in the Live UI Editor. */
  uiId?: string;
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

export const TacticalFrame = React.forwardRef<HTMLDivElement, TacticalFrameProps>(
  (
    {
      variant = 'telemetry',
      chamfer = 'md',
      accent = 'none',
      factionColor,
      headerLeft,
      headerRight,
      microgrid = false,
      interactive = false,
      className,
      contentClassName,
      uiId,
      children,
      ...rest
    },
    ref
  ) => {
    const hasHeader = headerLeft !== undefined || headerRight !== undefined;
    const bracketSlot = useUiKitStore((s) => s.activeKit?.slots?.frame_corner_bracket);
    const headerPlateSlot = useUiKitStore((s) => s.activeKit?.slots?.panel_header_plate);
    const bracketUrl = resolveNarrativeMediaUrl(bracketSlot?.assetUrl);
    const headerPlateUrl = resolveNarrativeMediaUrl(headerPlateSlot?.assetUrl);
    const bracketStyle: React.CSSProperties | undefined = bracketUrl
      ? {
          opacity: bracketSlot?.opacity ?? 0.95,
          mixBlendMode:
            (bracketSlot?.blendMode as React.CSSProperties['mixBlendMode']) || 'normal',
        }
      : undefined;
    const baseBorderClass =
      accent === 'none' && variant === 'bulkhead'
        ? 'bg-[var(--spa-border-bright)]'
        : BORDER_SHELL_COLOR[accent];

    return (
      <div
        ref={ref}
        data-ui-id={uiId}
        data-ui-kind="chamfer-shell"
        className={cn(
          'relative flex flex-col p-[1px] spa-snap',
          OUTER_CHAMFER[chamfer],
          baseBorderClass,
          interactive && [
            'group cursor-pointer focus-visible:outline-none focus-visible:bg-[var(--spa-cyan)]',
            INTERACTIVE_HOVER_BORDER[accent],
          ],
          className
        )}
        {...rest}
      >
        <div
          data-ui-surface="true"
          className={cn(
            'relative flex-auto min-h-0 w-full overflow-hidden flex flex-col',
            INNER_CHAMFER[chamfer],
            SURFACE_FILL[variant],
            microgrid && 'spa-microgrid'
          )}
        >
          {/* Specular hairline top highlight */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-[rgba(180,225,255,0.22)] z-20"
          />

          {/* Localized 3px faction color strip (left edge ONLY) */}
          {factionColor && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-[3px] z-20"
              style={{ backgroundColor: factionColor }}
            />
          )}

          {/* Modular UI Kit 4-way mirrored corner brackets or CSS L-bracket fallback */}
          {bracketUrl ? (
            <>
              <img
                src={bracketUrl}
                alt=""
                aria-hidden="true"
                draggable={false}
                style={bracketStyle}
                className="pointer-events-none select-none absolute top-0 left-0 w-5 h-5 object-contain z-20"
              />
              <img
                src={bracketUrl}
                alt=""
                aria-hidden="true"
                draggable={false}
                style={bracketStyle}
                className="pointer-events-none select-none absolute top-0 right-0 w-5 h-5 object-contain scale-x-[-1] z-20"
              />
              <img
                src={bracketUrl}
                alt=""
                aria-hidden="true"
                draggable={false}
                style={bracketStyle}
                className="pointer-events-none select-none absolute bottom-0 left-0 w-5 h-5 object-contain scale-y-[-1] z-20"
              />
              <img
                src={bracketUrl}
                alt=""
                aria-hidden="true"
                draggable={false}
                style={bracketStyle}
                className="pointer-events-none select-none absolute bottom-0 right-0 w-5 h-5 object-contain scale-x-[-1] scale-y-[-1] z-20"
              />
            </>
          ) : chamfer === 'none' ? (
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
          )}

          {/* Optional slim bulkhead header bar */}
          {hasHeader && (
            <div className="relative z-10 h-8 shrink-0 px-3 flex items-center justify-between gap-2 bg-[rgba(14,19,30,0.92)] border-b border-[var(--spa-border-dim)] overflow-hidden">
              {headerPlateUrl && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-0"
                  style={{
                    backgroundImage: `url("${headerPlateUrl.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}")`,
                    backgroundSize: '100% 100%',
                    backgroundRepeat: 'no-repeat',
                    opacity: headerPlateSlot?.opacity ?? 0.35,
                    mixBlendMode:
                      (headerPlateSlot?.blendMode as React.CSSProperties['mixBlendMode']) ||
                      'normal',
                  }}
                />
              )}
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
            data-ui-body="true"
            className={cn('relative z-10 flex-1 min-h-0 flex flex-col', contentClassName)}
          >
            {children}
          </div>
        </div>
      </div>
    );
  }
);

TacticalFrame.displayName = 'TacticalFrame';
