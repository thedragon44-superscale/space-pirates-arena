// src/components/ui/tactical/SecondaryWorkbenchBar.tsx
// Standardized h-10 (40px) sticky bulkhead sub-header used across Player & Engineering Bay views.
import React from 'react';
import { cn } from '@/lib/utils';
import { useUiKitStore } from '../../../services/uiKitService';
import { resolveNarrativeMediaUrl } from '../../../utils/mediaUrl';

export type SecondaryWorkbenchBarAccent = 'cyan' | 'amber' | 'magenta' | 'emerald' | 'none';

export interface SecondaryWorkbenchBarProps {
  left?: React.ReactNode;
  center?: React.ReactNode;
  right?: React.ReactNode;
  accent?: SecondaryWorkbenchBarAccent;
  uiId?: string;
  className?: string;
}

const ACCENT_BOTTOM_HAIRLINE: Record<SecondaryWorkbenchBarAccent, string> = {
  none: '',
  cyan: 'after:bg-[linear-gradient(90deg,var(--spa-cyan)_0%,transparent_48%)]',
  amber: 'after:bg-[linear-gradient(90deg,var(--spa-amber)_0%,transparent_48%)]',
  magenta: 'after:bg-[linear-gradient(90deg,var(--spa-magenta)_0%,transparent_48%)]',
  emerald: 'after:bg-[linear-gradient(90deg,var(--spa-emerald)_0%,transparent_48%)]',
};

export const SecondaryWorkbenchBar: React.FC<SecondaryWorkbenchBarProps> = ({
  left,
  center,
  right,
  accent = 'none',
  uiId,
  className,
}) => {
  const headerPlateSlot = useUiKitStore((s) => s.activeKit?.slots?.panel_header_plate);
  const headerPlateUrl = resolveNarrativeMediaUrl(headerPlateSlot?.assetUrl);

  return (
    <div
      data-ui-id={uiId}
      className={cn(
        'sticky top-0 z-20 h-10 shrink-0 w-full px-3 sm:px-4 spa-surface-bulkhead border-x-0 border-t-0 border-b border-[var(--spa-border-dim)] flex items-center justify-between gap-2 select-none overflow-hidden',
        accent !== 'none' &&
          'after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-[1px] after:opacity-70',
        ACCENT_BOTTOM_HAIRLINE[accent],
        className
      )}
    >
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
              (headerPlateSlot?.blendMode as React.CSSProperties['mixBlendMode']) || 'normal',
          }}
        />
      )}

      <div className="relative z-10 flex items-center gap-2 min-w-0 shrink">
        {left}
      </div>

      {center !== undefined && (
        <div className="relative z-10 flex items-center justify-center gap-1.5 min-w-0 shrink">
          {center}
        </div>
      )}

      <div className="relative z-10 flex items-center justify-end gap-1.5 min-w-0 shrink-0">
        {right}
      </div>
    </div>
  );
};
