// src/components/ui/tactical/TacticalSelect.tsx
// Single canonical Base UI Select portal dropdown for Space Pirate's Arena.
// Always portals at z-[110] above WebGL2/Canvas2D viewports with zero backdrop-filter.
import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select';

export type TacticalSelectAccent = 'cyan' | 'amber' | 'magenta' | 'emerald';

export interface TacticalSelectOption {
  value: string;
  label: string;
  colorDot?: string;
  /** Alias for colorDot. */
  dotColor?: string;
  badge?: string;
  badgeColor?: string;
  icon?: React.ReactNode;
  metaRight?: string;
  /** Alias for metaRight. */
  meta?: string;
  disabled?: boolean;
  /** Optional extra text included when searchable filtering is active. */
  searchText?: string;
}

export interface TacticalSelectProps {
  value: string;
  onValueChange: (value: string) => void;
  options: ReadonlyArray<TacticalSelectOption>;
  placeholder?: string;
  emptyText?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  compact?: boolean;
  accent?: TacticalSelectAccent;
  /** Highlights the trigger with an amber dirty-state border when modified. */
  dirty?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  title?: string;
  align?: 'start' | 'center' | 'end';
  className?: string;
  triggerClassName?: string;
  contentClassName?: string;
  positionerClassName?: string;
}

const ACCENT_HOVER_FOCUS: Record<TacticalSelectAccent, string> = {
  cyan: 'hover:border-[var(--spa-border-cyan)] focus-visible:border-[var(--spa-cyan)]',
  amber: 'hover:border-[var(--spa-border-amber)] focus-visible:border-[var(--spa-amber)]',
  magenta: 'hover:border-[var(--spa-border-magenta)] focus-visible:border-[var(--spa-magenta)]',
  emerald: 'hover:border-[var(--spa-border-emerald)] focus-visible:border-[var(--spa-emerald)]',
};

const ACCENT_ITEM_HIGHLIGHT: Record<TacticalSelectAccent, string> = {
  cyan: 'focus:bg-[var(--spa-cyan-dim)] data-highlighted:bg-[var(--spa-cyan-dim)]',
  amber: 'focus:bg-[var(--spa-amber-dim)] data-highlighted:bg-[var(--spa-amber-dim)]',
  magenta: 'focus:bg-[var(--spa-magenta-dim)] data-highlighted:bg-[var(--spa-magenta-dim)]',
  emerald: 'focus:bg-[var(--spa-emerald-dim)] data-highlighted:bg-[var(--spa-emerald-dim)]',
};

export const TacticalSelect: React.FC<TacticalSelectProps> = ({
  value,
  onValueChange,
  options,
  placeholder = 'Select...',
  emptyText = 'No options',
  searchable = false,
  searchPlaceholder = 'Filter options...',
  compact = false,
  accent = 'cyan',
  dirty = false,
  disabled = false,
  ariaLabel,
  title,
  align = 'start',
  className,
  triggerClassName,
  contentClassName,
  positionerClassName,
}) => {
  const [query, setQuery] = useState('');
  const isEmpty = options.length === 0;
  const activeOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    if (!searchable) return options;
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return options;
    return options.filter((opt) => {
      const hay = `${opt.label} ${opt.badge ?? ''} ${opt.metaRight ?? opt.meta ?? ''} ${opt.searchText ?? ''}`.toLowerCase();
      return hay.includes(trimmed);
    });
  }, [options, query, searchable]);

  return (
    <Select
      value={value}
      disabled={disabled || isEmpty}
      onOpenChange={(open) => {
        if (!open && query) setQuery('');
      }}
      onValueChange={(nextVal) => {
        if (nextVal !== null && nextVal !== undefined) {
          onValueChange(nextVal);
        }
      }}
    >
      <SelectTrigger
        size={compact ? 'sm' : 'default'}
        aria-label={ariaLabel}
        title={title}
        className={cn(
          'w-full rounded-none font-mono font-bold text-[var(--spa-ink-dark)] [text-shadow:none] spa-snap disabled:opacity-50',
          compact ? 'h-7 px-3 text-[11px]' : 'h-8 px-3 text-xs',
          dirty && 'shadow-[inset_3px_0_0_var(--spa-amber)]',
          !dirty && ACCENT_HOVER_FOCUS[accent],
          className,
          triggerClassName
        )}
      >
        <span className="relative z-10 flex items-center gap-1.5 min-w-0 flex-1 truncate">
          {(activeOption?.colorDot || activeOption?.dotColor) && (
            <span
              className="size-1.5 rounded-none shrink-0"
              style={{ backgroundColor: activeOption.colorDot || activeOption.dotColor }}
            />
          )}
          {activeOption?.icon && (
            <span className="shrink-0 inline-flex items-center">{activeOption.icon}</span>
          )}
          <span
            className={cn(
              'truncate',
              !activeOption ? 'text-[var(--spa-ink-dark-muted)] font-semibold' : 'text-[var(--spa-ink-dark)] font-bold'
            )}
          >
            {isEmpty ? emptyText : activeOption?.label ?? placeholder}
          </span>
          {activeOption?.badge && (
            <Badge
              size="xs"
              variant={
                activeOption.badge === 'LIVE'
                  ? 'emerald'
                  : activeOption.badge === 'BASE'
                  ? 'cyan'
                  : 'muted'
              }
              style={activeOption.badgeColor ? { color: activeOption.badgeColor } : undefined}
              className="shrink-0"
            >
              {activeOption.badge}
            </Badge>
          )}
          {(activeOption?.metaRight || activeOption?.meta) && (
            <span className="ml-auto pl-1.5 text-[10px] text-[var(--spa-ink-dark-muted)] font-semibold spa-tabular shrink-0">
              {activeOption.metaRight || activeOption.meta}
            </span>
          )}
        </span>
      </SelectTrigger>

      <SelectContent
        align={align}
        positionerClassName={positionerClassName}
        className={cn('min-w-[180px]', contentClassName)}
      >
        {searchable && (
          <div
            className="sticky top-0 z-10 p-1.5 bg-[var(--spa-surface-bulkhead)] border-b border-[var(--spa-border-dim)]"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="relative">
              <Search className="size-3 text-[var(--spa-text-muted)] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Escape' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Enter') {
                    e.stopPropagation();
                  }
                }}
                placeholder={searchPlaceholder}
                className="spa-input-skin-sm w-full h-7 pl-6 pr-2 outline-none font-mono text-[11px] text-[var(--spa-text-primary)] placeholder:text-[var(--spa-text-muted)]"
              />
            </div>
          </div>
        )}

        {filteredOptions.length === 0 ? (
          <div className="px-2.5 py-3 text-center font-mono text-[11px] text-[var(--spa-text-muted)]">
            {isEmpty ? emptyText : 'No matching options'}
          </div>
        ) : (
          filteredOptions.map((opt) => (
            <SelectItem
              key={opt.value}
              value={opt.value}
              disabled={opt.disabled}
              className={cn(
                'font-mono',
                compact ? 'text-[11px] py-1' : 'text-xs py-1.5',
                ACCENT_ITEM_HIGHLIGHT[accent]
              )}
            >
              {(opt.colorDot || opt.dotColor) && (
                <span
                  className="size-1.5 rounded-none shrink-0"
                  style={{ backgroundColor: opt.colorDot || opt.dotColor }}
                />
              )}
              {opt.icon && (
                <span className="shrink-0 inline-flex items-center">{opt.icon}</span>
              )}
              <span className="truncate">{opt.label}</span>
              {opt.badge && (
                <Badge
                  size="xs"
                  variant={
                    opt.badge === 'LIVE'
                      ? 'emerald'
                      : opt.badge === 'BASE'
                      ? 'cyan'
                      : 'muted'
                  }
                  style={opt.badgeColor ? { color: opt.badgeColor } : undefined}
                  className="ml-1 shrink-0"
                >
                  {opt.badge}
                </Badge>
              )}
              {(opt.metaRight || opt.meta) && (
                <span className="ml-auto pl-2 text-[10px] text-[var(--spa-text-muted)] spa-tabular shrink-0">
                  {opt.metaRight || opt.meta}
                </span>
              )}
            </SelectItem>
          ))
        )}
      </SelectContent>
    </Select>
  );
};
