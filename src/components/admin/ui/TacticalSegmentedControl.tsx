// src/components/admin/ui/TacticalSegmentedControl.tsx
// Broadcast Deck segmented control using Base UI v1 ToggleGroup with `data-pressed:` inverted accent fills.
import React from 'react';
import { Toggle as TogglePrimitive } from '@base-ui/react/toggle';
import { ToggleGroup as ToggleGroupPrimitive } from '@base-ui/react/toggle-group';
import { cn } from '@/lib/utils';
import type { DeckControlSize } from '@/components/shared/deckUi';

export type TacticalSegmentAccent = 'cyan' | 'amber' | 'emerald' | 'magenta' | 'danger';

export interface TacticalSegmentOption<T extends string = string> {
  value: T;
  label: string;
  icon?: React.ReactNode;
  title?: string;
  disabled?: boolean;
}

export interface TacticalSegmentedControlProps<T extends string = string> {
  value: T;
  onValueChange: (next: T) => void;
  options: ReadonlyArray<TacticalSegmentOption<T>>;
  accent?: TacticalSegmentAccent;
  size?: DeckControlSize;
  fullWidth?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}

const PRESSED_CLS: Record<TacticalSegmentAccent, string> = {
  cyan: 'data-pressed:bg-[var(--spa-cyan)] data-pressed:text-[#06070a] data-pressed:border-[var(--spa-cyan)]',
  amber: 'data-pressed:bg-[var(--spa-amber)] data-pressed:text-[#06070a] data-pressed:border-[var(--spa-amber)]',
  emerald: 'data-pressed:bg-[var(--spa-emerald)] data-pressed:text-[#06070a] data-pressed:border-[var(--spa-emerald)]',
  magenta: 'data-pressed:bg-[var(--spa-magenta)] data-pressed:text-[#06070a] data-pressed:border-[var(--spa-magenta)]',
  danger: 'data-pressed:bg-[var(--spa-danger)] data-pressed:text-[#06070a] data-pressed:border-[var(--spa-danger)]',
};

export function TacticalSegmentedControl<T extends string = string>({
  value,
  onValueChange,
  options,
  accent = 'cyan',
  size = 'sm',
  fullWidth = false,
  disabled = false,
  ariaLabel,
  className,
}: TacticalSegmentedControlProps<T>): React.ReactElement {
  return (
    <ToggleGroupPrimitive
      value={[value]}
      disabled={disabled}
      aria-label={ariaLabel}
      onValueChange={(nextValues) => {
        const picked = nextValues[0] as T | undefined;
        if (picked !== undefined && picked !== value) {
          onValueChange(picked);
        }
      }}
      className={cn(
        'relative inline-flex items-stretch bg-[var(--spa-surface-well)] p-[5px] gap-0.5',
        fullWidth && 'w-full',
        className
      )}
    >
      <span aria-hidden="true" className="spa-inlet-chrome spa-inlet-chrome-compact" />
      {options.map((opt) => (
        <TogglePrimitive
          key={opt.value}
          value={opt.value}
          disabled={disabled || opt.disabled}
          title={opt.title}
          className={cn(
            'relative z-10 inline-flex items-center justify-center gap-1 rounded-none border border-transparent font-mono font-bold uppercase tracking-[0.08em] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] hover:bg-[var(--spa-bg-deck)] spa-snap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed outline-none',
            size === 'sm' ? 'h-6 px-2 text-[10px]' : 'h-7 px-2.5 text-[11px]',
            fullWidth && 'flex-1 min-w-0',
            PRESSED_CLS[accent]
          )}
        >
          {opt.icon && <span className="shrink-0 inline-flex items-center">{opt.icon}</span>}
          <span className="truncate">{opt.label}</span>
        </TogglePrimitive>
      ))}
    </ToggleGroupPrimitive>
  );
}
