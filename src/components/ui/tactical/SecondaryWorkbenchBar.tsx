// src/components/ui/tactical/SecondaryWorkbenchBar.tsx
// Standardized h-10 (40px) sticky bulkhead sub-header used across Player & Engineering Bay views.
import React from 'react';
import { cn } from '@/lib/utils';

export type SecondaryWorkbenchBarAccent = 'cyan' | 'amber' | 'magenta' | 'emerald' | 'none';

export interface SecondaryWorkbenchBarProps {
  left?: React.ReactNode;
  center?: React.ReactNode;
  right?: React.ReactNode;
  accent?: SecondaryWorkbenchBarAccent;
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
  className,
}) => {
  return (
    <div
      className={cn(
        'sticky top-0 z-20 h-10 shrink-0 w-full px-6 sm:px-9 bg-transparent flex items-center justify-between gap-2 select-none overflow-hidden',
        accent !== 'none' &&
          'after:pointer-events-none after:absolute after:inset-x-8 after:bottom-0 after:z-10 after:h-[1px] after:opacity-70',
        ACCENT_BOTTOM_HAIRLINE[accent],
        className
      )}
    >
      {/* 3-slice armored hanging sub-header tray */}
      <span aria-hidden="true" className="spa-sub-tray-bg" />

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
