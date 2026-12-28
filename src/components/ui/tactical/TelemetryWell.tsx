// src/components/ui/tactical/TelemetryWell.tsx
import React from 'react';
import { cn } from '@/lib/utils';

export type TelemetryWellTone =
  | 'default'
  | 'cyan'
  | 'amber'
  | 'danger'
  | 'emerald'
  | 'magenta';

export interface TelemetryWellProps extends React.HTMLAttributes<HTMLDivElement> {
  label?: React.ReactNode;
  unit?: React.ReactNode;
  tone?: TelemetryWellTone;
  chamfer?: 'sm' | 'none';
  /** Optional 3px color-coded vertical pip (e.g., 5-resource economy indicators). */
  pipColor?: string;
  compact?: boolean;
  contentClassName?: string;
  children?: React.ReactNode;
}

const TONE_BORDER: Record<TelemetryWellTone, string> = {
  default: 'bg-[rgba(90,125,165,0.28)]',
  cyan: 'bg-[var(--spa-border-cyan)]',
  amber: 'bg-[var(--spa-border-amber)]',
  danger: 'bg-[var(--spa-border-danger)]',
  emerald: 'bg-[var(--spa-border-emerald)]',
  magenta: 'bg-[var(--spa-border-magenta)]',
};

const INLET_TONE_CLASS: Record<TelemetryWellTone, string> = {
  default: '',
  cyan: 'spa-inlet-tone-cyan',
  amber: 'spa-inlet-tone-amber',
  danger: 'spa-inlet-tone-danger',
  emerald: 'spa-inlet-tone-emerald',
  magenta: 'spa-inlet-tone-magenta',
};

const TONE_TINT: Record<TelemetryWellTone, string> = {
  default: '',
  cyan: 'bg-[rgba(0,229,255,0.06)]',
  amber: 'bg-[rgba(255,157,0,0.07)]',
  danger: 'bg-[rgba(255,59,92,0.11)]',
  emerald: 'bg-[rgba(16,232,152,0.06)]',
  magenta: 'bg-[rgba(255,42,133,0.08)]',
};

export const TelemetryWell = React.forwardRef<HTMLDivElement, TelemetryWellProps>(
  (
    {
      label,
      unit,
      tone = 'default',
      chamfer = 'sm',
      pipColor,
      compact = false,
      className,
      contentClassName,
      children,
      ...rest
    },
    ref
  ) => {
    const useInlet = chamfer !== 'none';

    return (
      <div
        ref={ref}
        className={cn(
          'relative spa-snap',
          useInlet
            ? compact
              ? 'p-[4px]'
              : 'p-[5px]'
            : ['p-[1px]', TONE_BORDER[tone]],
          className
        )}
        {...rest}
      >
        <div
          className={cn(
            'relative z-10 h-full w-full spa-surface-well-fill spa-tabular',
            compact ? 'px-2 py-1' : 'px-3 py-2',
            TONE_TINT[tone],
            contentClassName
          )}
        >
          {pipColor && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-1 left-0 w-[3px]"
              style={{ backgroundColor: pipColor }}
            />
          )}

          {(label !== undefined || unit !== undefined) && (
            <div className="flex items-center justify-between gap-2 mb-0.5 text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--spa-text-muted)]">
              <span className="truncate">{label}</span>
              {unit !== undefined && <span className="shrink-0">{unit}</span>}
            </div>
          )}

          {children}
        </div>

        {useInlet && (
          <span
            aria-hidden="true"
            className={cn(
              'spa-inlet-chrome',
              compact && 'spa-inlet-chrome-compact',
              INLET_TONE_CLASS[tone]
            )}
          />
        )}
      </div>
    );
  }
);

TelemetryWell.displayName = 'TelemetryWell';
