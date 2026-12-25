// src/components/ui/tactical/TelemetryWell.tsx
import React from 'react';
import { cn } from '@/lib/utils';
import { useUiKitStore } from '../../../services/uiKitService';
import { resolveNarrativeMediaUrl } from '../../../utils/mediaUrl';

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
  uiId?: string;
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
      uiId,
      children,
      ...rest
    },
    ref
  ) => {
    const wellBezelSlot = useUiKitStore((s) => s.activeKit?.slots?.well_bezel_9slice);
    const wellBezelUrl = resolveNarrativeMediaUrl(wellBezelSlot?.assetUrl);

    return (
      <div
        ref={ref}
        data-ui-id={uiId}
        data-ui-kind="chamfer-shell"
        className={cn(
          'relative p-[1px] spa-snap',
          chamfer === 'sm' && 'spa-chamfer-sm',
          TONE_BORDER[tone],
          className
        )}
        {...rest}
      >
        <div
          data-ui-surface="true"
          data-ui-body="true"
          className={cn(
            'relative h-full w-full spa-surface-well-fill spa-tabular',
            chamfer === 'sm' && 'spa-chamfer-sm-inner',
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

          {wellBezelUrl && (
            <span
              aria-hidden="true"
              className="spa-kit-9slice-well pointer-events-none absolute inset-0 z-10"
              style={{
                opacity: wellBezelSlot?.opacity ?? 0.85,
                mixBlendMode:
                  (wellBezelSlot?.blendMode as React.CSSProperties['mixBlendMode']) || 'normal',
              }}
            />
          )}

          {children}
        </div>
      </div>
    );
  }
);

TelemetryWell.displayName = 'TelemetryWell';
