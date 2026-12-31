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
        'spa-segment-tray-shell relative inline-flex items-stretch border-0 p-[5px] gap-0.5',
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
              'relative isolate z-10 inline-flex min-w-0 items-center justify-center gap-1 rounded-none border-0 bg-transparent font-sans font-bold uppercase tracking-[0.04em] leading-none spa-snap cursor-pointer outline-none focus-visible:brightness-115 focus-visible:drop-shadow-[0_0_5px_var(--spa-cyan)] disabled:opacity-40 disabled:cursor-not-allowed',
              size === 'sm' ? 'h-6 px-3 text-[10px]' : 'h-7 px-3.5 text-[11px]',
              fullWidth && 'flex-1',
              isActive
                ? 'text-[var(--spa-ink-dark)] font-bold [text-shadow:none]'
                : 'text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
            )}
          >
            {isActive && (
              <>
                <SkinChrome slot="segment-active" tone={accent} size="xs" underlay />
                <span
                  aria-hidden="true"
                  className={cn(
                    'pointer-events-none absolute inset-x-2 bottom-0 z-10 h-[2px]',
                    PRESSED_ACCENT_BAR[accent]
                  )}
                />
              </>
            )}
            <span className="relative z-10 inline-flex items-center justify-center gap-1 min-w-0 max-w-full truncate leading-none">
              {opt.icon && <span className="shrink-0 inline-flex items-center">{opt.icon}</span>}
              <span className="truncate">{opt.label}</span>
            </span>
          </TogglePrimitive>
        );
      })}
    </ToggleGroupPrimitive>
  );
}
