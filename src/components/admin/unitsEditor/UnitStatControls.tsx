import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  TacticalField,
  TacticalSliderField,
  TacticalSwitchRow,
  ValidatedJsonDrawer,
} from '@/components/admin/ui';
import { ConfigHelpTrigger, useConfigFieldHighlight } from '../../common/VariableInfoModal';
import { formatNumberCompact } from './unitsEditorUtils';

export interface SubsystemCardProps {
  title: string;
  subtitle?: string;
  accentClass?: string;
  fullWidth?: boolean;
  /** Optional hazard-hatched lock banner rendered when a subsystem is inactive (e.g., !canFire) */
  disabledBanner?: string;
  children: React.ReactNode;
}

export const SubsystemCard: React.FC<SubsystemCardProps> = ({
  title,
  subtitle,
  accentClass = 'bg-[var(--spa-cyan)]',
  fullWidth = false,
  disabledBanner,
  children,
}) => (
  <section
    className={cn(
      'rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] flex flex-col overflow-hidden',
      fullWidth && 'lg:col-span-2'
    )}
  >
    <header className="px-3.5 py-2 bg-[var(--spa-bg-deck)] border-b-2 border-[var(--spa-border-dim)] flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <span className={cn('w-1.5 h-3.5 shrink-0', accentClass)} />
        <h3 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-text-primary)] whitespace-normal break-words leading-tight">
          {title}
        </h3>
      </div>
      {subtitle && (
        <span className="font-mono text-[10px] text-[var(--spa-text-muted)] truncate">
          {subtitle}
        </span>
      )}
    </header>
    {disabledBanner && (
      <div className="spa-hazard-hatch px-3.5 py-2 border-b-2 border-[var(--spa-amber)]/50 flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--spa-amber-hot)]">
        <AlertTriangle className="size-3.5 shrink-0" />
        <span>[{disabledBanner}]</span>
      </div>
    )}
    <div
      className={cn(
        'p-3 flex flex-col gap-2',
        disabledBanner && 'opacity-50 pointer-events-none select-none'
      )}
    >
      {children}
    </div>
  </section>
);

export interface StatSliderFieldProps {
  fieldId: string;
  label: string;
  value: number;
  savedValue: number;
  min: number;
  max: number;
  step?: number;
  integer?: boolean;
  unit?: string;
  isPercent?: boolean;
  allowUnlimited?: boolean;
  unlimitedResetValue?: number;
  labelClassName?: string;
  disabled?: boolean;
  extraAction?: React.ReactNode;
  onChange: (next: number) => void;
  onRevert: () => void;
}

export const StatSliderField: React.FC<StatSliderFieldProps> = ({
  fieldId,
  label,
  value,
  savedValue,
  min,
  max,
  step = 1,
  integer = false,
  unit,
  isPercent = false,
  allowUnlimited = false,
  unlimitedResetValue = 100,
  disabled = false,
  extraAction,
  onChange,
  onRevert,
}) => {
  const safeVal = Number.isFinite(value) ? value : min;
  const safeSaved = Number.isFinite(savedValue) ? savedValue : min;
  const isUnlimited = allowUnlimited && safeVal < 0;
  const isDirty = Math.abs(safeVal - safeSaved) > 1e-6;

  const displayMin = isPercent ? Math.round(min * 100) : min;
  const displayMax = isPercent ? Math.round(max * 100) : max;
  const displayStep = isPercent ? Math.max(1, Math.round(step * 100)) : step;
  const displayVal = isUnlimited
    ? -1
    : isPercent
    ? Number((safeVal * 100).toFixed(1))
    : integer
    ? Math.round(safeVal)
    : Number(safeVal.toFixed(4));

  let deltaText: string | null = null;
  if (isDirty) {
    if (allowUnlimited && safeVal < 0 && safeSaved >= 0) {
      deltaText = '→ ∞';
    } else if (allowUnlimited && safeVal >= 0 && safeSaved < 0) {
      deltaText = `→ ${formatNumberCompact(displayVal)}${unit || ''}`;
    } else {
      const diff = isPercent ? (safeVal - safeSaved) * 100 : safeVal - safeSaved;
      const sign = diff >= 0 ? '+' : '';
      deltaText = `${sign}${formatNumberCompact(diff, isPercent ? 1 : 2)}${
        isPercent ? '%' : unit ? unit : ''
      }`;
    }
  }

  const baselineLabel =
    allowUnlimited && safeSaved < 0
      ? '∞'
      : isPercent
      ? `${Math.round(safeSaved * 100)}%`
      : `${formatNumberCompact(safeSaved)}${unit ? ` ${unit}` : ''}`;

  const commitDisplayVal = (nextDisplay: number) => {
    if (!Number.isFinite(nextDisplay)) return;
    if (allowUnlimited && nextDisplay < 0) {
      onChange(-1);
      return;
    }
    const clamped = Math.max(displayMin, Math.min(displayMax, nextDisplay));
    if (isPercent) {
      onChange(Number((clamped / 100).toFixed(4)));
    } else {
      onChange(integer ? Math.round(clamped) : Number(clamped.toFixed(4)));
    }
  };

  return (
    <TacticalSliderField
      label={label}
      fieldId={fieldId}
      helpKey={fieldId}
      value={displayVal}
      onChange={commitDisplayVal}
      min={displayMin}
      max={displayMax}
      step={displayStep}
      integer={integer || isPercent}
      unit={isPercent ? '%' : unit}
      accent="cyan"
      size="sm"
      dirty={isDirty}
      delta={deltaText}
      baselineLabel={baselineLabel}
      onUndo={onRevert}
      locked={disabled}
      allowUnlimited={allowUnlimited}
      unlimitedValue={-1}
      defaultFiniteValue={unlimitedResetValue}
      utilitySlot={extraAction}
    />
  );
};

export interface StatSwitchFieldProps {
  fieldId: string;
  label: string;
  checked: boolean;
  savedChecked: boolean;
  disabled?: boolean;
  labelClassName?: string;
  onCheckedChange: (checked: boolean) => void;
  onRevert: () => void;
}

export const StatSwitchField: React.FC<StatSwitchFieldProps> = ({
  fieldId,
  label,
  checked,
  savedChecked,
  disabled = false,
  onCheckedChange,
  onRevert,
}) => (
  <TacticalSwitchRow
    fieldId={fieldId}
    helpKey={fieldId}
    label={label}
    checked={checked}
    baselineChecked={savedChecked}
    dirty={checked !== savedChecked}
    disabled={disabled}
    size="sm"
    accent="emerald"
    onCheckedChange={onCheckedChange}
    onUndo={onRevert}
  />
);

export interface StatJsonFieldProps {
  fieldId: string;
  label: string;
  unitKey: string;
  value: Record<string, unknown>;
  savedValue: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
  onRevert: () => void;
  onValidityChange?: (fieldId: string, valid: boolean) => void;
}

export const StatJsonField: React.FC<StatJsonFieldProps> = ({
  fieldId,
  label,
  unitKey,
  value,
  savedValue,
  onChange,
  onRevert,
  onValidityChange,
}) => {
  const { highlightClass } = useConfigFieldHighlight(fieldId);
  const serialized = JSON.stringify(value || {}, null, 2);
  const savedSerialized = JSON.stringify(savedValue || {}, null, 2);
  const isDirty = serialized !== savedSerialized;

  return (
    <div
      data-config-field={fieldId}
      className={cn('flex flex-col gap-1', isDirty && 'spa-field-dirty p-1', highlightClass)}
    >
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-1.5">
          <ConfigHelpTrigger fieldKey={fieldId} />
          <span className="font-mono text-[9px] uppercase text-[var(--spa-text-muted)]">
            {fieldId}
          </span>
        </div>
        {isDirty && (
          <button
            type="button"
            onClick={onRevert}
            className="font-mono text-[9px] font-bold uppercase text-[var(--spa-amber)] hover:text-[var(--spa-amber-hot)] cursor-pointer"
          >
            [REVERT JSON]
          </button>
        )}
      </div>
      <ValidatedJsonDrawer
        key={`${unitKey}-${fieldId}`}
        label={label}
        value={value}
        defaultOpen
        rows={4}
        onChangeValid={(parsed) => {
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            onChange(parsed as Record<string, unknown>);
          }
        }}
        onValidityChange={(valid) => onValidityChange?.(fieldId, valid)}
      />
    </div>
  );
};

export interface StatGenericBoxProps {
  fieldId: string;
  label: string;
  isDirty: boolean;
  labelClassName?: string;
  onRevert: () => void;
  children: React.ReactNode;
}

export const StatGenericBox: React.FC<StatGenericBoxProps> = ({
  fieldId,
  label,
  isDirty,
  onRevert,
  children,
}) => (
  <TacticalField
    fieldId={fieldId}
    helpKey={fieldId}
    label={label}
    dirty={isDirty}
    onUndo={onRevert}
  >
    {children}
  </TacticalField>
);
