// src/components/admin/ui/TacticalCurrencyInput.tsx
// Integer-cents currency input for Space Bucks (BIGINT cents law — zero float multiplication).
import React, { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { SkinChrome } from '@/components/ui/tactical/SkinChrome';
import type { DeckControlSize } from '@/components/shared/deckUi';

/**
 * Parses a decimal dollar string directly into exact integer cents using string splitting
 * (never multiplies floats by 100). Returns null if the string cannot be parsed cleanly.
 */
export function parseDollarsToCents(raw: string, allowNegative = false): number | null {
  const cleaned = raw.replace(/[$,\s]/g, '');
  if (!cleaned) return null;
  const pattern = allowNegative ? /^-?\d*(?:\.\d{0,2})?$/ : /^\d*(?:\.\d{0,2})?$/;
  if (!pattern.test(cleaned)) return null;
  if (cleaned === '-' || cleaned === '.' || cleaned === '-.') return null;

  const negative = cleaned.startsWith('-');
  const unsigned = negative ? cleaned.slice(1) : cleaned;
  const [wholePart = '0', fracPart = ''] = unsigned.split('.');
  const wholeInt = wholePart === '' ? 0 : parseInt(wholePart, 10);
  const paddedFrac = (fracPart + '00').slice(0, 2);
  const fracInt = parseInt(paddedFrac, 10);
  if (!Number.isSafeInteger(wholeInt) || !Number.isSafeInteger(fracInt)) return null;

  const total = wholeInt * 100 + fracInt;
  if (!Number.isSafeInteger(total)) return null;
  const signed = negative ? -total : total;
  return Object.is(signed, -0) ? 0 : signed;
}

/** Formats exact integer cents into a fixed 2-decimal dollar string (e.g., 1050 -> "10.50"). */
export function formatCentsToDollars(cents: number): string {
  const safe = Number.isFinite(cents) ? Math.trunc(cents) : 0;
  const neg = safe < 0;
  const abs = Math.abs(safe);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  return `${neg ? '-' : ''}${whole}.${String(frac).padStart(2, '0')}`;
}

export function formatCentsBadge(cents: number): string {
  const safe = Number.isFinite(cents) ? Math.trunc(cents) : 0;
  return `${safe.toLocaleString()}¢`;
}

export interface TacticalCurrencyInputProps {
  /** Authoritative value in exact integer cents */
  valueCents: number;
  onCommitCents: (nextCents: number) => void;
  minCents?: number;
  maxCents?: number;
  allowNegative?: boolean;
  size?: DeckControlSize;
  disabled?: boolean;
  dirty?: boolean;
  ariaLabel?: string;
  /** Optional quick increment chip amounts in cents (e.g. [500, 1000, 2500]) */
  quickIncrementsCents?: readonly number[];
  /** Optional balance preview mode for Space Bucks ledger adjustments */
  currentBalanceCents?: number;
  balanceMode?: 'credit' | 'debit';
  className?: string;
}

export const TacticalCurrencyInput: React.FC<TacticalCurrencyInputProps> = ({
  valueCents,
  onCommitCents,
  minCents = 0,
  maxCents,
  allowNegative = false,
  size = 'md',
  disabled = false,
  dirty = false,
  ariaLabel = 'Amount in Space Bucks',
  quickIncrementsCents,
  currentBalanceCents,
  balanceMode,
  className,
}) => {
  const [text, setText] = useState<string>(() => formatCentsToDollars(valueCents));
  const [focused, setFocused] = useState<boolean>(false);
  const userEditedRef = useRef<boolean>(false);
  const lastCommittedRef = useRef<number>(valueCents);

  useEffect(() => {
    if (!focused || valueCents !== lastCommittedRef.current) {
      setText(formatCentsToDollars(valueCents));
      userEditedRef.current = false;
      lastCommittedRef.current = valueCents;
    }
  }, [valueCents, focused]);

  const clampCents = (c: number): number => {
    let out = Math.trunc(c);
    if (minCents !== undefined) out = Math.max(minCents, out);
    if (maxCents !== undefined) out = Math.min(maxCents, out);
    return Object.is(out, -0) ? 0 : out;
  };

  const commitDeltaChip = (deltaCents: number) => {
    if (disabled) return;
    const next = clampCents(valueCents + deltaCents);
    lastCommittedRef.current = next;
    setText(formatCentsToDollars(next));
    if (next !== valueCents) {
      onCommitCents(next);
    }
  };

  const hasPreview = currentBalanceCents !== undefined && balanceMode !== undefined;
  const resultingBalanceCents = hasPreview
    ? balanceMode === 'debit'
      ? currentBalanceCents - valueCents
      : currentBalanceCents + valueCents
    : null;
  const insufficientFunds =
    balanceMode === 'debit' && resultingBalanceCents !== null && resultingBalanceCents < 0;

  const heightCls = size === 'sm' ? 'h-7' : 'h-8';
  const inputTextCls = size === 'sm' ? 'text-[11px]' : 'text-xs';

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <div
        className={cn(
          'spa-input-chrome-sm inline-flex items-stretch w-full overflow-hidden',
          heightCls,
          insufficientFunds && 'spa-input-chrome-danger',
          !insufficientFunds && dirty && 'spa-input-chrome-amber spa-input-chrome-dirty',
          disabled && 'opacity-50 pointer-events-none'
        )}
      >
        <span className="relative z-10 inline-flex items-center justify-center border-r border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] px-2 font-mono text-xs font-bold text-[var(--spa-amber)] select-none shrink-0">
          $
        </span>

        <input
          type="text"
          inputMode="decimal"
          aria-label={ariaLabel}
          disabled={disabled}
          value={focused ? text : formatCentsToDollars(valueCents)}
          onFocus={(e) => {
            setFocused(true);
            setText(formatCentsToDollars(valueCents));
            userEditedRef.current = false;
            lastCommittedRef.current = valueCents;
            e.currentTarget.select();
          }}
          onChange={(e) => {
            const raw = e.target.value;
            const pattern = allowNegative ? /^-?\d*(?:\.\d{0,2})?$/ : /^\d*(?:\.\d{0,2})?$/;
            if (!pattern.test(raw)) return;
            userEditedRef.current = true;
            setText(raw);
            if (raw === '' || raw === '-' || raw === '.' || raw === '-.' || raw.endsWith('.')) {
              return;
            }
            const parsed = parseDollarsToCents(raw, allowNegative);
            if (parsed === null) return;
            if (
              (minCents === undefined || parsed >= minCents) &&
              (maxCents === undefined || parsed <= maxCents)
            ) {
              if (parsed !== valueCents) {
                lastCommittedRef.current = parsed;
                onCommitCents(parsed);
              }
            }
          }}
          onBlur={() => {
            setFocused(false);
            if (!userEditedRef.current) {
              setText(formatCentsToDollars(valueCents));
              return;
            }
            userEditedRef.current = false;
            const parsed = parseDollarsToCents(text, allowNegative);
            const clamped = clampCents(parsed ?? valueCents);
            setText(formatCentsToDollars(clamped));
            if (clamped !== valueCents) {
              lastCommittedRef.current = clamped;
              onCommitCents(clamped);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.currentTarget.blur();
            } else if (e.key === 'Escape') {
              e.stopPropagation();
              userEditedRef.current = false;
              setText(formatCentsToDollars(valueCents));
              e.currentTarget.blur();
            }
          }}
          className={cn(
            'relative z-10 h-full flex-1 min-w-0 rounded-none border-0 bg-transparent px-2 text-right font-mono font-bold text-[var(--spa-text-primary)] spa-tabular shadow-none outline-none',
            inputTextCls
          )}
        />

        <span className="relative z-10 inline-flex items-center justify-center border-l border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] px-2 font-mono text-[10px] font-bold text-[var(--spa-text-muted)] spa-tabular select-none shrink-0">
          [{formatCentsBadge(valueCents)}]
        </span>
      </div>

      {quickIncrementsCents && quickIncrementsCents.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          {quickIncrementsCents.map((inc) => (
            <button
              key={inc}
              type="button"
              disabled={disabled}
              onClick={() => commitDeltaChip(inc)}
              className="relative isolate h-6 px-2.5 inline-flex items-center justify-center rounded-none border-0 bg-transparent font-mono text-[10px] font-bold text-[#f4f5f0] [text-shadow:0_1px_2px_rgba(0,0,0,0.9)] hover:text-[var(--spa-amber-hot)] spa-tabular spa-snap cursor-pointer disabled:opacity-45"
            >
              <SkinChrome slot="badge-chip" size="xs" tone="amber" underlay />
              <span className="relative z-10">
                [+${(inc / 100).toFixed(inc % 100 === 0 ? 0 : 2)}]
              </span>
            </button>
          ))}
        </div>
      )}

      {hasPreview && resultingBalanceCents !== null && (
        <div
          className={cn(
            'flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-none border-2 font-mono text-[11px] spa-tabular',
            insufficientFunds
              ? 'border-[var(--spa-danger)] bg-[var(--spa-danger-dim)] text-[var(--spa-danger)]'
              : balanceMode === 'credit'
              ? 'border-[var(--spa-emerald)]/60 bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)]'
              : 'border-[var(--spa-amber)]/60 bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
          )}
        >
          <span className="text-[10px] uppercase font-bold tracking-wider">
            {insufficientFunds ? '[INSUFFICIENT FUNDS]' : '[BALANCE PREVIEW]'}
          </span>
          <span className="font-bold">
            ${formatCentsToDollars(currentBalanceCents)} → ${formatCentsToDollars(resultingBalanceCents)}
          </span>
        </div>
      )}
    </div>
  );
};
