// src/components/ui/tactical/TacticalTabBar.tsx
import React from 'react';
import { cn } from '@/lib/utils';
import { SkinChrome } from './SkinChrome';

export type TacticalTabAccent = 'cyan' | 'amber' | 'magenta' | 'emerald';

export interface TacticalTabItem<T extends string = string> {
  id: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  accent?: TacticalTabAccent;
  disabled?: boolean;
}

export interface TacticalTabBarProps<T extends string = string> {
  items: readonly TacticalTabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  orientation?: 'horizontal' | 'vertical';
  size?: 'sm' | 'md';
  className?: string;
}

const ACCENT_BAR: Record<TacticalTabAccent, string> = {
  cyan: 'bg-[var(--spa-cyan)]',
  amber: 'bg-[var(--spa-amber)]',
  magenta: 'bg-[var(--spa-magenta)]',
  emerald: 'bg-[var(--spa-emerald)]',
};

const ACCENT_ACTIVE_TEXT: Record<TacticalTabAccent, string> = {
  cyan: 'text-[var(--spa-cyan)]',
  amber: 'text-[var(--spa-amber-hot)]',
  magenta: 'text-[#ff7bb6]',
  emerald: 'text-[var(--spa-emerald)]',
};

export function TacticalTabBar<T extends string = string>({
  items,
  value,
  onChange,
  orientation = 'horizontal',
  size = 'md',
  className,
}: TacticalTabBarProps<T>) {
  const isVertical = orientation === 'vertical';

  return (
    <div
      role="tablist"
      aria-orientation={orientation}
      className={cn(
        'flex gap-1',
        isVertical
          ? 'flex-col'
          : 'flex-row flex-wrap items-end border-b border-[var(--spa-border-dim)]',
        className
      )}
    >
      {items.map((item) => {
        const active = item.id === value;
        const accent = item.accent ?? 'cyan';

        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={item.disabled}
            onClick={() => onChange(item.id)}
            className={cn(
              'relative isolate inline-flex items-center gap-2 font-display font-bold uppercase spa-snap select-none overflow-hidden',
              isVertical ? 'w-full justify-between text-left' : '',
              size === 'sm'
                ? 'px-3.5 py-1.5 text-[10px] tracking-[0.12em]'
                : 'px-4 py-2 text-[11px] tracking-[0.14em]',
              item.disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer',
              active
                ? cn(
                    'border-0 bg-transparent',
                    ACCENT_ACTIVE_TEXT[accent]
                  )
                : 'border-0 bg-transparent text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
            )}
          >
            <SkinChrome
              slot="tab-item"
              size="sm"
              tone={active ? accent : 'none'}
              underlay
              className={active ? 'opacity-100' : 'opacity-55 hover:opacity-80'}
            />
            {/* Active indicator strip */}
            {active && (
              <span
                aria-hidden="true"
                className={cn(
                  'pointer-events-none absolute z-10',
                  isVertical ? 'inset-y-0 left-0 w-[3px]' : 'inset-x-0 bottom-0 h-[2px]',
                  ACCENT_BAR[accent]
                )}
              />
            )}

            <span className="relative z-10 inline-flex items-center gap-1.5 min-w-0 truncate">
              {item.icon && <span className="shrink-0">{item.icon}</span>}
              <span className="truncate">{item.label}</span>
            </span>

            {item.badge !== undefined && (
              <span className="relative z-10 shrink-0 spa-tabular text-[9px]">{item.badge}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
