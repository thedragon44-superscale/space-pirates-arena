// src/components/admin/ui/TacticalDateTimePicker.tsx
// Broadcast Deck dark obsidian date/time popover (z-[110]) replacing native datetime-local.
// Supports quick presets (+24H, +7D, +30D, NO EXPIRY) and explicit LOCAL -> UTC badge.
import React, { useMemo, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Clock, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { SkinChrome } from '@/components/ui/tactical/SkinChrome';
import type { DeckControlSize } from '@/components/shared/deckUi';

export interface TacticalDateTimePickerProps {
  /** ISO-8601 UTC string (e.g., "2026-12-31T23:59:00.000Z") or empty string for No Expiry */
  value: string;
  onChange: (nextIsoUtc: string) => void;
  size?: DeckControlSize;
  dirty?: boolean;
  disabled?: boolean;
  placeholder?: string;
  allowClear?: boolean;
  ariaLabel?: string;
  className?: string;
}

const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;
const MONTHS = [
  'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN',
  'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC',
] as const;

function parseDateSafe(iso: string): Date | null {
  if (!iso || !iso.trim()) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatLocalSummary(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${hh}:${mm}`;
}

function formatUtcSummary(d: Date): string {
  return `${d.toISOString().slice(0, 16).replace('T', ' ')}Z`;
}

export const TacticalDateTimePicker: React.FC<TacticalDateTimePickerProps> = ({
  value,
  onChange,
  size = 'md',
  dirty = false,
  disabled = false,
  placeholder = 'NO EXPIRY',
  allowClear = true,
  ariaLabel = 'Select date and time',
  className,
}) => {
  const parsed = useMemo(() => parseDateSafe(value), [value]);
  const [open, setOpen] = useState(false);

  const initialView = parsed ?? new Date();
  const [viewYear, setViewYear] = useState<number>(initialView.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(initialView.getMonth());

  const daysInMonth = useMemo(
    () => new Date(viewYear, viewMonth + 1, 0).getDate(),
    [viewYear, viewMonth]
  );
  const firstWeekday = useMemo(
    () => new Date(viewYear, viewMonth, 1).getDay(),
    [viewYear, viewMonth]
  );

  const commitDate = (d: Date) => {
    onChange(d.toISOString());
  };

  const applyPresetHours = (hours: number) => {
    const next = new Date(Date.now() + hours * 3600 * 1000);
    next.setSeconds(0, 0);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
    commitDate(next);
  };

  const handleSelectDay = (day: number) => {
    const base = parsed ?? new Date();
    const next = new Date(
      viewYear,
      viewMonth,
      day,
      base.getHours(),
      base.getMinutes(),
      0,
      0
    );
    commitDate(next);
  };

  const handleTimePart = (part: 'hour' | 'minute', raw: string) => {
    const num = parseInt(raw, 10);
    if (!Number.isFinite(num)) return;
    const base = parsed ?? new Date();
    const next = new Date(base.getTime());
    if (part === 'hour') {
      next.setHours(Math.max(0, Math.min(23, num)));
    } else {
      next.setMinutes(Math.max(0, Math.min(59, num)));
    }
    next.setSeconds(0, 0);
    commitDate(next);
  };

  const shiftMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        if (disabled) return;
        setOpen(nextOpen);
        if (nextOpen) {
          const refDate = parsed ?? new Date();
          setViewYear(refDate.getFullYear());
          setViewMonth(refDate.getMonth());
        }
      }}
    >
      <div className={cn('flex items-stretch w-full', className)}>
        <PopoverTrigger
          disabled={disabled}
          aria-label={ariaLabel}
          className={cn(
            'spa-select-trigger-skin relative isolate flex-1 min-w-0 flex items-center justify-between gap-2 px-3 font-mono text-left text-[var(--spa-text-primary)] border-0 bg-transparent outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/70 cursor-pointer disabled:opacity-45',
            size === 'sm' ? 'h-7 text-[11px]' : 'h-8 text-xs',
            dirty && 'shadow-[inset_3px_0_0_var(--spa-amber)]'
          )}
        >
          <SkinChrome
            slot="select-trigger"
            size={size}
            tone={dirty ? 'amber' : 'none'}
            underlay
          />
          <span className="relative z-10 flex items-center gap-1.5 min-w-0 truncate">
            <Calendar className="size-3.5 text-[var(--spa-cyan)] shrink-0" />
            <span
              className={cn(
                'truncate spa-tabular',
                !parsed && 'text-[var(--spa-text-muted)]'
              )}
            >
              {parsed ? formatLocalSummary(parsed) : placeholder}
            </span>
          </span>
          {parsed && (
            <span className="relative z-10 px-1 bg-[var(--spa-bg-deck)] border border-[var(--spa-border-dim)] text-[9px] font-bold text-[var(--spa-text-muted)] shrink-0">
              LOCAL→UTC
            </span>
          )}
        </PopoverTrigger>

        {allowClear && parsed && !disabled && (
          <button
            type="button"
            aria-label="Clear date"
            onClick={() => onChange('')}
            className={cn(
              'inline-flex items-center justify-center shrink-0 rounded-none border-2 border-l-0 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] text-[var(--spa-text-muted)] hover:text-[var(--spa-danger)] hover:border-[var(--spa-danger)] spa-snap cursor-pointer',
              size === 'sm' ? 'h-7 w-7' : 'h-8 w-8'
            )}
          >
            <X className="size-3" />
          </button>
        )}
      </div>

      <PopoverContent
        align="start"
        sideOffset={4}
        className="z-[110] w-[308px] font-mono"
      >
        <div className="flex flex-col gap-2.5 p-2.5">
        {/* Quick Presets */}
        <div className="grid grid-cols-4 gap-1">
          {[
            { label: '+24H', hours: 24 },
            { label: '+7D', hours: 24 * 7 },
            { label: '+30D', hours: 24 * 30 },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => applyPresetHours(preset.hours)}
              className="h-6 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] hover:border-[var(--spa-cyan)] hover:text-[var(--spa-cyan)] text-[9px] font-bold uppercase text-[var(--spa-text-secondary)] spa-snap cursor-pointer"
            >
              [{preset.label}]
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              onChange('');
              setOpen(false);
            }}
            className="h-6 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] hover:border-[var(--spa-danger)] hover:text-[var(--spa-danger)] text-[9px] font-bold uppercase text-[var(--spa-text-muted)] spa-snap cursor-pointer"
          >
            [NONE]
          </button>
        </div>

        {/* Month Navigation */}
        <div className="flex items-center justify-between border-y border-[var(--spa-border-dim)] py-1">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => shiftMonth(-1)}
            className="h-6 w-6 inline-flex items-center justify-center rounded-none border border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] hover:border-[var(--spa-cyan)] text-[var(--spa-text-primary)] cursor-pointer"
          >
            <ChevronLeft className="size-3.5" />
          </button>
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--spa-text-primary)] spa-tabular">
            {MONTHS[viewMonth]} {viewYear}
          </span>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => shiftMonth(1)}
            className="h-6 w-6 inline-flex items-center justify-center rounded-none border border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] hover:border-[var(--spa-cyan)] text-[var(--spa-text-primary)] cursor-pointer"
          >
            <ChevronRight className="size-3.5" />
          </button>
        </div>

        {/* Weekday Headers & Calendar Grid */}
        <div className="grid grid-cols-7 gap-0.5 text-center">
          {WEEKDAYS.map((wd) => (
            <div
              key={wd}
              className="py-0.5 text-[9px] font-bold text-[var(--spa-text-muted)]"
            >
              {wd}
            </div>
          ))}
          {Array.from({ length: firstWeekday }, (_, i) => (
            <div key={`pad-${i}`} className="h-6" />
          ))}
          {Array.from({ length: daysInMonth }, (_, i) => {
            const day = i + 1;
            const isSelected =
              parsed !== null &&
              parsed.getFullYear() === viewYear &&
              parsed.getMonth() === viewMonth &&
              parsed.getDate() === day;
            return (
              <button
                key={day}
                type="button"
                onClick={() => handleSelectDay(day)}
                className={cn(
                  'h-6 rounded-none border text-[10px] font-bold spa-tabular spa-snap cursor-pointer',
                  isSelected
                    ? 'border-[var(--spa-cyan)] bg-[var(--spa-cyan)] text-[#06070a]'
                    : 'border-transparent bg-[var(--spa-surface-well)] text-[var(--spa-text-primary)] hover:border-[var(--spa-border-bright)]'
                )}
              >
                {day}
              </button>
            );
          })}
        </div>

        {/* Local Time HH:MM & Explicit UTC Readout */}
        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--spa-border-dim)]">
          <div className="flex items-center gap-1">
            <Clock className="size-3 text-[var(--spa-amber)]" />
            <input
              type="text"
              inputMode="numeric"
              aria-label="Hours (00-23)"
              maxLength={2}
              value={parsed ? String(parsed.getHours()).padStart(2, '0') : '23'}
              onChange={(e) => handleTimePart('hour', e.target.value)}
              className="spa-input-skin w-9 h-6 text-center text-[11px] font-bold text-[var(--spa-text-primary)] spa-tabular outline-none"
            />
            <span className="text-[var(--spa-text-muted)]">:</span>
            <input
              type="text"
              inputMode="numeric"
              aria-label="Minutes (00-59)"
              maxLength={2}
              value={parsed ? String(parsed.getMinutes()).padStart(2, '0') : '59'}
              onChange={(e) => handleTimePart('minute', e.target.value)}
              className="spa-input-skin w-9 h-6 text-center text-[11px] font-bold text-[var(--spa-text-primary)] spa-tabular outline-none"
            />
          </div>

          <span className="px-1.5 py-0.5 rounded-none bg-[var(--spa-bg-obsidian)] border border-[var(--spa-border-dim)] text-[9px] text-[var(--spa-cyan)] spa-tabular truncate">
            {parsed ? `UTC: ${formatUtcSummary(parsed)}` : 'NO EXPIRY'}
          </span>
        </div>
        </div>
      </PopoverContent>
    </Popover>
  );
};
