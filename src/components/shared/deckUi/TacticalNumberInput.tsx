// src/components/admin/ui/TacticalNumberInput.tsx
// Broadcast Deck numeric composite wrapping Phase 1 BufferedNumberInput.
// Features flush right-docked unit block (zero text overlap), optional drag-scrub grip, and micro-steppers.
import React, { useRef } from 'react';
import { GripVertical, Minus, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { BufferedNumberInput } from '@/components/mapBuilder/shared/BufferedNumberInput';
import type { DeckControlSize } from './DeckButton';

export interface TacticalNumberInputProps {
  value: number;
  onCommit: (next: number) => void;
  min?: number;
  max?: number;
  step?: number;
  fallback?: number;
  integer?: boolean;
  allowNegative?: boolean;
  unit?: string;
  size?: DeckControlSize;
  scrubbable?: boolean;
  showSteppers?: boolean;
  dirty?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  placeholder?: string;
  className?: string;
}

function normalizePrecision(val: number, step: number, integer: boolean): number {
  if (integer) return Math.round(val);
  const stepStr = String(step);
  const decIdx = stepStr.indexOf('.');
  const decimals = decIdx >= 0 ? Math.min(6, stepStr.length - decIdx - 1) : 2;
  const factor = 10 ** decimals;
  const out = Math.round(val * factor) / factor;
  return Object.is(out, -0) ? 0 : out;
}

export const TacticalNumberInput: React.FC<TacticalNumberInputProps> = ({
  value,
  onCommit,
  min,
  max,
  step = 1,
  fallback,
  integer = false,
  allowNegative = false,
  unit,
  size = 'sm',
  scrubbable = false,
  showSteppers = false,
  dirty = false,
  disabled = false,
  ariaLabel,
  className,
}) => {
  const scrubStartRef = useRef<{ clientX: number; originValue: number } | null>(null);

  const clampAndCommit = (raw: number) => {
    let next = normalizePrecision(raw, step, integer);
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    if (next !== value) {
      onCommit(next);
    }
  };

  const handleScrubDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubStartRef.current = { clientX: e.clientX, originValue: value };
  };

  const handleScrubMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!scrubStartRef.current || disabled) return;
    const dx = e.clientX - scrubStartRef.current.clientX;
    const mult = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
    const deltaSteps = Math.trunc(dx / 4);
    const next = scrubStartRef.current.originValue + deltaSteps * step * mult;
    clampAndCommit(next);
  };

  const handleScrubUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (scrubStartRef.current) {
      scrubStartRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  const heightCls = size === 'sm' ? 'h-7' : 'h-8';
  const textCls = size === 'sm' ? 'text-[11px]' : 'text-xs';

  return (
    <div
      className={cn(
        'spa-input-chrome-sm inline-flex items-stretch w-full overflow-hidden p-[2px]',
        heightCls,
        dirty && 'spa-input-chrome-amber shadow-[inset_3px_0_0_var(--spa-amber)]',
        disabled && 'opacity-50 pointer-events-none',
        className
      )}
    >
      {scrubbable && (
        <div
          role="presentation"
          title="Drag horizontally to scrub (Shift = 10x, Alt = 0.1x)"
          onPointerDown={handleScrubDown}
          onPointerMove={handleScrubMove}
          onPointerUp={handleScrubUp}
          onPointerCancel={handleScrubUp}
          className="relative z-10 flex items-center justify-center px-1 border-r border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] text-[var(--spa-text-muted)] hover:text-[var(--spa-cyan)] cursor-ew-resize select-none shrink-0"
        >
          <GripVertical className="size-3" />
        </div>
      )}

      {showSteppers && (
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled || (min !== undefined && value <= min)}
          aria-label={`Decrease ${ariaLabel || 'value'}`}
          onClick={() => clampAndCommit(value - step)}
          className="relative z-10 flex items-center justify-center w-6 border-r border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] text-[var(--spa-text-secondary)] hover:bg-[var(--spa-cyan)] hover:text-[#06070a] disabled:opacity-35 spa-snap cursor-pointer shrink-0"
        >
          <Minus className="size-3" />
        </button>
      )}

      <BufferedNumberInput
        bare
        value={value}
        onCommit={onCommit}
        min={min}
        max={max}
        fallback={fallback}
        integer={integer}
        allowNegative={allowNegative || (min !== undefined && min < 0)}
        disabled={disabled}
        ariaLabel={ariaLabel}
        className={cn(
          'relative z-10 h-full flex-1 min-w-0 rounded-none border-0 bg-transparent px-1.5 text-right font-mono font-semibold text-[#f4f5f0] spa-tabular shadow-none focus-visible:ring-0 focus-visible:border-0',
          textCls
        )}
      />

      {unit && (
        <span className="relative z-10 inline-flex items-center justify-center border-l border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] px-1.5 font-mono text-[10px] font-bold uppercase text-[var(--spa-text-muted)] select-none shrink-0">
          {unit}
        </span>
      )}

      {showSteppers && (
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled || (max !== undefined && value >= max)}
          aria-label={`Increase ${ariaLabel || 'value'}`}
          onClick={() => clampAndCommit(value + step)}
          className="relative z-10 flex items-center justify-center w-6 border-l border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] text-[var(--spa-text-secondary)] hover:bg-[var(--spa-cyan)] hover:text-[#06070a] disabled:opacity-35 spa-snap cursor-pointer shrink-0"
        >
          <Plus className="size-3" />
        </button>
      )}
    </div>
  );
};
