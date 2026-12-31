// src/components/admin/ui/TacticalChipMatrix.tsx
// Unified 2px-bordered multi-select toggle chip matrix with [SELECTED: N / M] header & [CLEAR].
import React from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface TacticalChipOption {
  value: string;
  label: string;
  badge?: string;
  dotColor?: string;
  iconUrl?: string;
  disabled?: boolean;
}

export type TacticalChipAccent = 'cyan' | 'amber' | 'emerald' | 'magenta';

export interface TacticalChipMatrixProps {
  label?: string;
  options: ReadonlyArray<TacticalChipOption>;
  selectedValues: readonly string[];
  onChange: (nextValues: string[]) => void;
  maxSelected?: number;
  accent?: TacticalChipAccent;
  columnsClassName?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
}

const ACTIVE_CHIP_CLS: Record<TacticalChipAccent, string> = {
  cyan: 'border-[var(--spa-cyan)] bg-[var(--spa-cyan)] text-[#06070a]',
  amber: 'border-[var(--spa-amber)] bg-[var(--spa-amber)] text-[#06070a]',
  emerald: 'border-[var(--spa-emerald)] bg-[var(--spa-emerald)] text-[#06070a]',
  magenta: 'border-[var(--spa-magenta)] bg-[var(--spa-magenta)] text-[#06070a]',
};

export const TacticalChipMatrix: React.FC<TacticalChipMatrixProps> = ({
  label,
  options,
  selectedValues,
  onChange,
  maxSelected,
  accent = 'cyan',
  columnsClassName = 'grid-cols-2 sm:grid-cols-3',
  emptyText = 'No items available',
  disabled = false,
  className,
}) => {
  const selectedSet = new Set(selectedValues);
  const atLimit = maxSelected !== undefined && selectedValues.length >= maxSelected;

  const toggle = (val: string) => {
    if (disabled) return;
    if (selectedSet.has(val)) {
      onChange(selectedValues.filter((v) => v !== val));
      return;
    }
    if (atLimit) return;
    onChange([...selectedValues, val]);
  };

  return (
    <div
      className={cn(
        'flex flex-col gap-2 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-2.5',
        className
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {label && (
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--spa-text-secondary)] whitespace-normal break-words leading-tight text-balance">
              {label}
            </span>
          )}
          <span className="px-1.5 py-0.5 rounded-none bg-[var(--spa-bg-deck)] border border-[var(--spa-border-dim)] font-mono text-[9px] font-bold uppercase text-[var(--spa-text-primary)] spa-tabular">
            [SELECTED: {selectedValues.length}
            {maxSelected !== undefined ? ` / ${maxSelected} MAX` : ` / ${options.length}`}]
          </span>
        </div>

        {selectedValues.length > 0 && !disabled && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="inline-flex items-center gap-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-text-muted)] hover:text-[var(--spa-danger)] spa-snap cursor-pointer"
          >
            <X className="size-2.5" />
            <span>[CLEAR]</span>
          </button>
        )}
      </div>

      {options.length === 0 ? (
        <div className="py-2 text-center font-mono text-[10px] text-[var(--spa-text-muted)]">
          {emptyText}
        </div>
      ) : (
        <div className={cn('grid gap-1.5', columnsClassName)}>
          {options.map((opt) => {
            const active = selectedSet.has(opt.value);
            const itemDisabled = disabled || opt.disabled || (!active && atLimit);
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                disabled={itemDisabled}
                onClick={() => toggle(opt.value)}
                className={cn(
                  'h-7 px-2 rounded-none border-2 font-mono text-[10px] font-bold uppercase flex items-center justify-between gap-1.5 text-left spa-snap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
                  active
                    ? ACTIVE_CHIP_CLS[accent]
                    : 'border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] hover:text-[var(--spa-text-primary)]'
                )}
              >
                <span className="flex items-center gap-1.5 min-w-0 truncate">
                  {opt.iconUrl && (
                    <img
                      src={opt.iconUrl}
                      alt=""
                      className="size-4 object-contain shrink-0"
                      draggable={false}
                    />
                  )}
                  {opt.dotColor && (
                    <span
                      className={cn(
                        'size-2 shrink-0 rounded-none',
                        active && 'border border-[#06070a]'
                      )}
                      style={{ backgroundColor: opt.dotColor }}
                    />
                  )}
                  <span className="truncate">{opt.label}</span>
                </span>
                {opt.badge && (
                  <span
                    className={cn(
                      'px-1 text-[8px] font-bold uppercase shrink-0',
                      active
                        ? 'bg-[#06070a]/20 text-[#06070a]'
                        : 'bg-[var(--spa-surface-well)] text-[var(--spa-text-muted)]'
                    )}
                  >
                    {opt.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
