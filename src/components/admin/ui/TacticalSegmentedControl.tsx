// src/components/admin/ui/TacticalSegmentedControl.tsx
// Broadcast Deck segmented control using Base UI v1 ToggleGroup with `data-pressed:` inverted accent fills.
import React from 'react';
import { Toggle as TogglePrimitive } from '@base-ui/react/toggle';
import { ToggleGroup as ToggleGroupPrimitive } from '@base-ui/react/toggle-group';
import { cn } from '@/lib/utils';
import { SkinChrome } from '@/components/ui/tactical/SkinChrome';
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

const PRESSED_ACCENT_BAR: Record<TacticalSegmentAccent, string> = {
  cyan: 'bg-[var(--spa-cyan)]',
  amber: 'bg-[var(--spa-amber)]',
  emerald: 'bg-[var(--spa-emerald)]',
  magenta: 'bg-[var(--spa-magenta)]',
  danger: 'bg-[var(--spa-danger)]',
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
      <SkinChrome slot="segment-tray" className="z-20" />
      {options.map((opt) => {
        const isActive = opt.value === value;
        return (
          <TogglePrimitive
            key={opt.value}
            value={opt.value}
            disabled={disabled || opt.disabled}
            title={opt.title}
            className={cn(
              'relative isolate z-10 inline-flex items-center justify-center gap-1 rounded-none border border-transparent font-mono font-bold uppercase tracking-[0.06em] spa-snap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed outline-none',
              size === 'sm' ? 'h-6 px-2.5 text-[10px]' : 'h-7 px-3 text-[11px]',
              fullWidth && 'flex-1 min-w-0',
              isActive
                ? 'text-[var(--spa-ink-dark)] font-extrabold [text-shadow:none]'
                : 'text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
            )}
          >
            {isActive && (
              <>
                <SkinChrome slot="segment-active" tone={accent} size="xs" underlay />
                <span
                  aria-hidden="true"
                  className={cn(
                    'pointer-events-none absolute inset-x-1.5 bottom-0 z-10 h-[2px]',
                    PRESSED_ACCENT_BAR[accent]
                  )}
                />
              </>
            )}
            <span className="relative z-10 inline-flex items-center gap-1 min-w-0">
              {opt.icon && <span className="shrink-0 inline-flex items-center">{opt.icon}</span>}
              <span className="truncate">{opt.label}</span>
            </span>
          </TogglePrimitive>
        );
      })}
    </ToggleGroupPrimitive>
  );
}
