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
        'flex gap-1 border-0',
        isVertical
          ? 'flex-col'
          : 'flex-row flex-wrap items-end',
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
              'group/tab relative isolate inline-flex items-center gap-1.5 rounded-none border-0 bg-transparent font-sans uppercase leading-none tracking-[0.04em] whitespace-nowrap spa-snap select-none overflow-hidden outline-none focus-visible:brightness-115 focus-visible:drop-shadow-[0_0_5px_var(--spa-cyan)]',
              isVertical ? 'w-full justify-between text-left' : 'justify-center',
              size === 'sm'
                ? 'h-7 px-6 text-[10px]'
                : 'h-8 px-7 text-[11px]',
              item.disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer',
              active
                ? 'text-[var(--spa-ink-dark)] font-bold [text-shadow:none]'
                : 'font-semibold text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
            )}
          >
            <SkinChrome
              slot="tab-item"
              size="sm"
              tone={active ? accent : 'none'}
              underlay
              className={
                active
                  ? 'spa-skin-tab-active opacity-100'
                  : 'opacity-65 group-hover/tab:opacity-100 group-hover/tab:brightness-90'
              }
            />
            {/* Active indicator strip */}
            {active && (
              <span
                aria-hidden="true"
                className={cn(
                  'pointer-events-none absolute z-10',
                  isVertical ? 'inset-y-0 left-0 w-[3px]' : 'inset-x-2 bottom-0 h-[2px]',
                  ACCENT_BAR[accent]
                )}
              />
            )}

            <span className="relative z-10 inline-flex items-center gap-1.5 min-w-0 max-w-full truncate leading-none">
              {item.icon && <span className="shrink-0">{item.icon}</span>}
              <span className="truncate">{item.label}</span>
            </span>

            {item.badge !== undefined && (
              <span className="relative z-10 shrink-0 spa-tabular text-[9px] leading-none">{item.badge}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
