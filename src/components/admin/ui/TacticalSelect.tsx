// src/components/admin/ui/TacticalSelect.tsx
// Admin Broadcast Deck wrapper around shared TacticalSelect (2px ink borders, hard-offset popover, accent-only styling).
import React from 'react';
import { cn } from '@/lib/utils';
import {
  TacticalSelect as BaseTacticalSelect,
  type TacticalSelectAccent,
  type TacticalSelectOption,
  type TacticalSelectProps,
} from '@/components/ui/tactical';

import type { DeckControlSize } from '@/components/shared/deckUi';

export type { TacticalSelectAccent, TacticalSelectOption };

export interface AdminTacticalSelectProps extends TacticalSelectProps {
  size?: DeckControlSize;
}

export type { AdminTacticalSelectProps as TacticalSelectProps };

const ACCENT_BORDER_ACTIVE: Record<TacticalSelectAccent, string> = {
  cyan: 'hover:border-[var(--spa-cyan)] focus-visible:border-[var(--spa-cyan)] focus-visible:shadow-[2px_2px_0px_var(--spa-cyan)]',
  amber: 'hover:border-[var(--spa-amber)] focus-visible:border-[var(--spa-amber)] focus-visible:shadow-[2px_2px_0px_var(--spa-amber)]',
  magenta: 'hover:border-[var(--spa-magenta)] focus-visible:border-[var(--spa-magenta)]',
  emerald: 'hover:border-[var(--spa-emerald)] focus-visible:border-[var(--spa-emerald)]',
};

export const TacticalSelect: React.FC<AdminTacticalSelectProps> = ({
  accent = 'cyan',
  dirty = false,
  size,
  compact,
  triggerClassName,
  contentClassName,
  ...rest
}) => {
  const isCompact = compact ?? size === 'sm';
  return (
    <BaseTacticalSelect
      accent={accent}
      dirty={dirty}
      compact={isCompact}
      triggerClassName={cn(
        'border-2 rounded-none bg-[var(--spa-surface-well)]',
        size === 'md' && 'h-8',
        dirty
          ? 'border-[var(--spa-border-dim)] border-l-4 border-l-[var(--spa-amber)] bg-[rgba(255,176,0,0.07)] shadow-none'
          : ACCENT_BORDER_ACTIVE[accent],
        triggerClassName
      )}
      contentClassName={cn(
        'z-[110] rounded-none border-2 border-[var(--spa-border-bright)] bg-[var(--spa-surface-bulkhead)] shadow-[4px_4px_0px_#000000]',
        contentClassName
      )}
      {...rest}
    />
  );
};
