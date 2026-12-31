// src/components/ui/tactical/SpaTitleLockup.tsx
import React from 'react';
import { cn } from '@/lib/utils';

export interface SpaTitleLockupProps {
  mode?: 'compact' | 'hero';
  showBadge?: boolean;
  surface?: 'dark' | 'light';
  subtitle?: string;
  className?: string;
}

export const SpaTitleLockup: React.FC<SpaTitleLockupProps> = ({
  mode = 'compact',
  showBadge = true,
  surface = 'dark',
  subtitle,
  className,
}) => {
  if (mode === 'hero') {
    return (
      <div className={cn('inline-flex flex-col gap-1 select-none', className)}>
        <div className="flex items-center gap-3">
          {showBadge && (
            <span className="spa-logo-badge spa-chamfer-sm px-2.5 py-1 text-xs leading-none shrink-0">
              SPA
            </span>
          )}
          <span className="spa-title-chrome text-xl sm:text-2xl uppercase leading-none">
            SPACE PIRATE&apos;S
          </span>
        </div>
        <div className="spa-title-molten text-4xl sm:text-5xl uppercase leading-[0.95] tracking-[0.12em]">
          ARENA
        </div>
        {subtitle && (
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--spa-text-secondary)] mt-0.5">
            {subtitle}
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      className={cn(
        'inline-flex items-center select-none min-w-0',
        showBadge && 'gap-2',
        className
      )}
    >
      {showBadge && (
        <span className="spa-logo-badge spa-chamfer-sm px-2 py-0.5 text-[11px] leading-none shrink-0">
          SPA
        </span>
      )}
      <div className="flex items-baseline gap-1.5 min-w-0 truncate">
        <span
          className={cn(
            surface === 'light'
              ? 'font-display font-bold text-[var(--spa-ink-dark)] [text-shadow:none]'
              : 'spa-title-chrome',
            '!tracking-[0.04em] text-xs sm:text-sm uppercase leading-none truncate'
          )}
        >
          SPACE PIRATE&apos;S
        </span>
        <span
          className={cn(
            surface === 'light'
              ? 'font-display font-bold text-[var(--spa-ink-dark)] [text-shadow:none]'
              : 'spa-title-molten',
            '!tracking-[0.04em] text-xs sm:text-sm uppercase leading-none shrink-0'
          )}
        >
          ARENA
        </span>
      </div>
    </div>
  );
};
