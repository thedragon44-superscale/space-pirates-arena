// src/components/admin/ui/TacticalSliderField.tsx
// Broadcast Deck slider + numeric composite wrapped in TacticalField.
// Uses canonical skinned <Slider /> (slider_track.webp + LED rail + white-leather slider_thumb.webp).
import React from 'react';
import { Infinity as InfinityIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Slider } from '@/components/ui/slider';
import { TacticalField } from './TacticalField';
import { TacticalNumberInput } from './TacticalNumberInput';
import type { DeckControlSize } from './DeckButton';

export type TacticalSliderAccent = 'cyan' | 'amber' | 'emerald' | 'magenta';

export interface TacticalSliderFieldProps {
  label: string;
  value: number;
  onChange: (next: number) => void;
  min: number;
  max: number;
  step?: number;
  integer?: boolean;
  unit?: string;
  accent?: TacticalSliderAccent;
  size?: DeckControlSize;
  fieldId?: string;
  helpKey?: string;
  dirty?: boolean;
  delta?: number | string | null;
  baselineLabel?: string;
  onUndo?: () => void;
  locked?: boolean;
  lockedReason?: string;
  error?: string | null;
  hint?: string;
  /** Enables a [∞] toggle that stores unlimitedValue (default -1) */
  allowUnlimited?: boolean;
  unlimitedValue?: number;
  defaultFiniteValue?: number;
  /** Optional utility slot rendered inline next to the numeric readout (e.g., Map Scale button) */
  utilitySlot?: React.ReactNode;
  className?: string;
}

export const TacticalSliderField: React.FC<TacticalSliderFieldProps> = ({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  integer = false,
  unit,
  accent = 'cyan',
  size = 'sm',
  fieldId,
  helpKey,
  dirty = false,
  delta,
  baselineLabel,
  onUndo,
  locked = false,
  lockedReason,
  error,
  hint,
  allowUnlimited = false,
  unlimitedValue = -1,
  defaultFiniteValue,
  utilitySlot,
  className,
}) => {
  const isUnlimited = allowUnlimited && value === unlimitedValue;
  const clampedSliderVal = isUnlimited
    ? max
    : Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));

  const numericMinWidth = unit && unit.length >= 3 ? 'min-w-[108px] w-[108px]' : 'min-w-[96px] w-[96px]';

  return (
    <TacticalField
      label={label}
      fieldId={fieldId}
      helpKey={helpKey}
      dirty={dirty}
      delta={delta}
      baselineLabel={baselineLabel}
      onUndo={onUndo}
      locked={locked}
      lockedReason={lockedReason}
      error={error}
      hint={hint}
      className={className}
    >
      <div className="flex items-center gap-2">
        {/* Recessed LED Hardware Slider */}
        <div className="flex-1 min-w-[80px]">
          <Slider
            aria-label={label}
            accent={accent}
            value={clampedSliderVal}
            min={min}
            max={max}
            step={step}
            disabled={locked || isUnlimited}
            onValueChange={(nextRaw) => {
              const scalar = Array.isArray(nextRaw) ? Number(nextRaw[0]) : Number(nextRaw);
              if (!Number.isFinite(scalar)) return;
              const normalized = integer ? Math.round(scalar) : scalar;
              const clamped = Math.max(min, Math.min(max, normalized));
              if (clamped !== value) {
                onChange(clamped);
              }
            }}
          />
        </div>

        {/* Flush Numeric Readout or Unlimited Indicator */}
        {isUnlimited ? (
          <div
            className={cn(
              'inline-flex items-center justify-center rounded-none border-2 border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)] font-mono text-[11px] font-bold uppercase text-[var(--spa-cyan)] shrink-0',
              size === 'sm' ? 'h-7' : 'h-8',
              numericMinWidth
            )}
          >
            [∞ UNLIM]
          </div>
        ) : (
          <TacticalNumberInput
            value={value}
            onCommit={onChange}
            min={min}
            max={max}
            step={step}
            integer={integer}
            allowNegative={min < 0}
            unit={unit}
            size={size}
            disabled={locked}
            ariaLabel={label}
            className={cn(numericMinWidth, 'shrink-0')}
          />
        )}

        {/* Optional [∞] Unlimited Toggle */}
        {allowUnlimited && (
          <button
            type="button"
            disabled={locked}
            aria-pressed={isUnlimited}
            title={isUnlimited ? 'Switch to finite value' : 'Set Unlimited (-1)'}
            onClick={() => {
              if (isUnlimited) {
                onChange(defaultFiniteValue ?? Math.max(min, 0));
              } else {
                onChange(unlimitedValue);
              }
            }}
            className={cn(
              'inline-flex items-center justify-center rounded-none border-2 font-mono text-[10px] font-bold shrink-0 spa-snap cursor-pointer disabled:opacity-45',
              size === 'sm' ? 'h-7 w-7' : 'h-8 w-8',
              isUnlimited
                ? 'border-[var(--spa-cyan)] bg-[var(--spa-cyan)] text-[#06070a]'
                : 'border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] hover:text-[var(--spa-text-primary)]'
            )}
          >
            <InfinityIcon className="size-3.5" />
          </button>
        )}

        {/* Optional Utility Slot (e.g. Map Scale Modal Trigger) */}
        {utilitySlot && <div className="shrink-0">{utilitySlot}</div>}
      </div>
    </TacticalField>
  );
};
