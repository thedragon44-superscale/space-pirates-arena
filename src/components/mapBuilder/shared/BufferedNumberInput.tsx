// src/components/mapBuilder/shared/BufferedNumberInput.tsx
import React, { useEffect, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export interface BufferedNumberInputProps {
  value: number;
  onCommit: (next: number) => void;
  min?: number;
  max?: number;
  fallback?: number;
  integer?: boolean;
  allowNegative?: boolean;
  className?: string;
  ariaLabel?: string;
  disabled?: boolean;
  /** Strips outer input_field border-image when embedded inside a compound .spa-input-chrome-sm wrapper. */
  bare?: boolean;
}

function clampNumber(
  n: number,
  min: number | undefined,
  max: number | undefined,
  integer: boolean,
): number {
  let out = integer ? Math.round(n) : n;
  if (min !== undefined) out = Math.max(min, out);
  if (max !== undefined) out = Math.min(max, out);
  return Object.is(out, -0) ? 0 : out;
}

function isIntermediateText(text: string, integer: boolean): boolean {
  if (text === '' || text === '-') return true;
  if (!integer && (text === '.' || text === '-.' || text.endsWith('.'))) return true;
  return false;
}

export const BufferedNumberInput: React.FC<BufferedNumberInputProps> = ({
  value,
  onCommit,
  min,
  max,
  fallback,
  integer = false,
  allowNegative = false,
  className,
  ariaLabel,
  disabled = false,
  bare = false,
}) => {
  const [text, setText] = useState<string>(String(value));
  const [focused, setFocused] = useState<boolean>(false);
  const userEditedRef = useRef<boolean>(false);
  const lastCommittedRef = useRef<number>(value);

  useEffect(() => {
    if (!focused) {
      setText(String(value));
      userEditedRef.current = false;
      lastCommittedRef.current = value;
      return;
    }
    if (value !== lastCommittedRef.current) {
      setText(String(value));
      userEditedRef.current = false;
      lastCommittedRef.current = value;
    }
  }, [value, focused]);

  const pattern = integer
    ? allowNegative
      ? /^-?\d*$/
      : /^\d*$/
    : allowNegative
      ? /^-?\d*\.?\d*$/
      : /^\d*\.?\d*$/;

  return (
    <Input
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      aria-label={ariaLabel}
      disabled={disabled}
      value={focused ? text : String(value)}
      onFocus={(e) => {
        setFocused(true);
        setText(String(value));
        userEditedRef.current = false;
        lastCommittedRef.current = value;
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const nextText = e.target.value;
        if (!pattern.test(nextText)) return;
        userEditedRef.current = true;
        setText(nextText);
        if (isIntermediateText(nextText, integer)) return;

        const parsed = Number(nextText);
        if (!Number.isFinite(parsed)) return;
        const normalized = integer ? Math.round(parsed) : parsed;
        if (
          (min === undefined || normalized >= min) &&
          (max === undefined || normalized <= max)
        ) {
          const clean = Object.is(normalized, -0) ? 0 : normalized;
          if (clean !== value) {
            lastCommittedRef.current = clean;
            onCommit(clean);
          }
        }
      }}
      onBlur={() => {
        setFocused(false);
        if (!userEditedRef.current) {
          setText(String(value));
          return;
        }
        userEditedRef.current = false;
        const trimmed = text.trim();
        const fallbackValue = fallback ?? value;
        if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.') {
          const clampedFallback = clampNumber(fallbackValue, min, max, integer);
          setText(String(clampedFallback));
          if (clampedFallback !== value) {
            lastCommittedRef.current = clampedFallback;
            onCommit(clampedFallback);
          }
          return;
        }
        const parsed = Number(trimmed);
        const clamped = clampNumber(
          Number.isFinite(parsed) ? parsed : fallbackValue,
          min,
          max,
          integer,
        );
        setText(String(clamped));
        if (clamped !== value) {
          lastCommittedRef.current = clamped;
          onCommit(clamped);
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          e.stopPropagation();
          userEditedRef.current = false;
          setText(String(value));
          e.currentTarget.blur();
        }
      }}
      className={cn(
        bare
          ? '[border-image:none] border-0 bg-transparent text-[var(--spa-text-primary)] shadow-none focus-visible:shadow-none focus:shadow-none'
          : 'spa-input-skin-sm px-2',
        className
      )}
    />
  );
};
