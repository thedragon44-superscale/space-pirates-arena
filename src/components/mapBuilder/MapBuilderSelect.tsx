// src/components/mapBuilder/MapBuilderSelect.tsx
// Shared sharp Base UI <Select> wrapper for Map Builder floating inspectors & toolbars.
import React from 'react';
import { cn } from '@/lib/utils';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select';

export interface MapBuilderSelectItem {
  value: string;
  label: string;
  dotColor?: string;
  badge?: string;
  badgeColor?: string;
  meta?: string;
}

export interface MapBuilderSelectProps {
  value: string;
  options: readonly MapBuilderSelectItem[];
  onValueChange: (val: string) => void;
  ariaLabel: string;
  placeholder?: string;
  emptyText?: string;
  title?: string;
  align?: 'start' | 'center' | 'end';
  triggerClassName?: string;
  disabled?: boolean;
}

export const MapBuilderSelect: React.FC<MapBuilderSelectProps> = ({
  value,
  options,
  onValueChange,
  ariaLabel,
  placeholder = 'Select...',
  emptyText = 'No options',
  title,
  align = 'start',
  triggerClassName,
  disabled = false,
}) => {
  const isEmpty = options.length === 0;
  const activeOpt = options.find((o) => o.value === value);

  return (
    <Select
      value={value}
      disabled={disabled || isEmpty}
      onValueChange={(val) => {
        if (val !== null && val !== undefined) onValueChange(val);
      }}
    >
      <SelectTrigger
        size="sm"
        aria-label={ariaLabel}
        title={title}
        className={cn(
          'h-8 w-full rounded-none px-2 text-xs font-mono bg-[var(--spa-bg-well)] border-[var(--spa-border-subtle)] text-[var(--spa-text-primary)] hover:border-[var(--spa-cyan)]/60 focus-visible:border-[var(--spa-cyan)] transition-colors duration-75 ease-linear disabled:opacity-50',
          triggerClassName
        )}
      >
        <span className="flex items-center gap-1.5 min-w-0 truncate">
          {activeOpt?.dotColor && (
            <span
              className="size-1.5 rounded-none shrink-0"
              style={{ backgroundColor: activeOpt.dotColor }}
            />
          )}
          <span className={cn('truncate', !activeOpt && 'text-[var(--spa-text-muted)]')}>
            {isEmpty ? emptyText : activeOpt?.label ?? placeholder}
          </span>
          {activeOpt?.badge && (
            <span
              className="px-1 bg-[var(--spa-bg-surface)] border border-[var(--spa-border-subtle)] text-[9px] uppercase font-bold shrink-0"
              style={activeOpt.badgeColor ? { color: activeOpt.badgeColor } : undefined}
            >
              {activeOpt.badge}
            </span>
          )}
        </span>
      </SelectTrigger>
      <SelectContent align={align}>
        {options.map((opt) => (
          <SelectItem key={opt.value} value={opt.value} className="font-mono text-[11px]">
            {opt.dotColor && (
              <span
                className="size-1.5 rounded-none shrink-0"
                style={{ backgroundColor: opt.dotColor }}
              />
            )}
            <span className="truncate">{opt.label}</span>
            {opt.badge && (
              <span
                className="ml-1 px-1 bg-[var(--spa-bg-well)] border border-[var(--spa-border-subtle)] text-[9px] uppercase font-bold shrink-0"
                style={opt.badgeColor ? { color: opt.badgeColor } : undefined}
              >
                {opt.badge}
              </span>
            )}
            {opt.meta && (
              <span className="ml-auto pl-2 text-[9px] text-[var(--spa-text-muted)] tabular-nums shrink-0">
                {opt.meta}
              </span>
            )}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};
