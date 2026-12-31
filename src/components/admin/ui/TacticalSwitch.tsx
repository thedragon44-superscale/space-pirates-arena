// src/components/admin/ui/TacticalSwitch.tsx
// Toonami Broadcast Deck rectangular [OFF] / [ON] rocker switch + TacticalSwitchRow.
import React from 'react';
import { RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  ConfigHelpTrigger,
  useConfigFieldHighlight,
} from '@/components/common/VariableInfoModal';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

export type TacticalSwitchAccent = 'cyan' | 'emerald' | 'amber' | 'magenta';

export interface TacticalSwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  size?: 'sm' | 'default';
  accent?: TacticalSwitchAccent;
  onLabel?: string;
  offLabel?: string;
  disabled?: boolean;
  ariaLabel?: string;
  id?: string;
  className?: string;
}

const ACTIVE_FILL: Record<TacticalSwitchAccent, string> = {
  cyan: 'bg-[var(--spa-cyan)] text-[#06070a]',
  emerald: 'bg-[var(--spa-emerald)] text-[#06070a]',
  amber: 'bg-[var(--spa-amber)] text-[#06070a]',
  magenta: 'bg-[var(--spa-magenta)] text-[#06070a]',
};

const ACTIVE_BORDER: Record<TacticalSwitchAccent, string> = {
  cyan: 'border-[var(--spa-cyan)]',
  emerald: 'border-[var(--spa-emerald)]',
  amber: 'border-[var(--spa-amber)]',
  magenta: 'border-[var(--spa-magenta)]',
};

export const TacticalSwitch: React.FC<TacticalSwitchProps> = ({
  checked,
  onCheckedChange,
  size = 'default',
  accent = 'emerald',
  onLabel = 'ON',
  offLabel = 'OFF',
  disabled = false,
  ariaLabel,
  id,
  className,
}) => {
  const isSm = size === 'sm';
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => {
        if (!disabled) onCheckedChange(!checked);
      }}
      className={cn(
        'inline-grid grid-cols-2 shrink-0 rounded-none border-2 bg-[var(--spa-bg-obsidian)] p-0.5 font-mono font-bold uppercase tracking-wider spa-snap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed',
        checked ? ACTIVE_BORDER[accent] : 'border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)]',
        isSm ? 'h-6 min-w-[66px] text-[9px]' : 'h-7 min-w-[78px] text-[10px]',
        className
      )}
    >
      <span
        className={cn(
          'inline-flex items-center justify-center px-1.5 leading-none spa-snap',
          !checked
            ? 'bg-[var(--spa-border-dim)] text-[var(--spa-text-primary)]'
            : 'text-[var(--spa-text-muted)]'
        )}
      >
        {offLabel}
      </span>
      <span
        className={cn(
          'inline-flex items-center justify-center px-1.5 leading-none spa-snap',
          checked ? ACTIVE_FILL[accent] : 'text-[var(--spa-text-muted)]'
        )}
      >
        {onLabel}
      </span>
    </button>
  );
};

export interface TacticalSwitchRowProps {
  label: string;
  description?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  size?: 'sm' | 'default';
  accent?: TacticalSwitchAccent;
  onLabel?: string;
  offLabel?: string;
  fieldId?: string;
  helpKey?: string;
  dirty?: boolean;
  baselineChecked?: boolean;
  onUndo?: () => void;
  disabled?: boolean;
  className?: string;
}

export const TacticalSwitchRow: React.FC<TacticalSwitchRowProps> = ({
  label,
  description,
  checked,
  onCheckedChange,
  size = 'default',
  accent = 'emerald',
  onLabel = 'ON',
  offLabel = 'OFF',
  fieldId,
  helpKey,
  dirty = false,
  baselineChecked,
  onUndo,
  disabled = false,
  className,
}) => {
  const { isHighlighted } = useConfigFieldHighlight(fieldId ?? '__none__');
  const resolvedHelpKey = helpKey ?? fieldId;
  const toneClass = isHighlighted
    ? 'spa-inlet-tone-cyan'
    : dirty
    ? 'spa-inlet-tone-amber'
    : '';

  return (
    <div
      data-config-field={fieldId}
      className={cn(
        'relative h-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-none bg-[var(--spa-surface-well)] spa-snap',
        dirty && 'bg-[rgba(255,176,0,0.07)]',
        isHighlighted && 'bg-[var(--spa-cyan-dim)]',
        disabled && 'opacity-65',
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn('spa-inlet-chrome spa-inlet-chrome-compact', toneClass)}
      />

      <div className="relative z-10 flex flex-col gap-0.5 min-w-0">
        <div className="flex items-start gap-1.5 min-w-0">
          <span
            title={label}
            className="font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--spa-text-primary)] whitespace-normal break-words leading-tight text-balance"
          >
            {label}
          </span>
          {resolvedHelpKey && (
            <span className="shrink-0">
              <ConfigHelpTrigger fieldKey={resolvedHelpKey} />
            </span>
          )}
        </div>
        {description && (
          <span className="font-sans text-[11px] text-[var(--spa-text-secondary)] leading-snug">
            {description}
          </span>
        )}
      </div>

      <div className="relative z-10 flex items-center gap-1.5 shrink-0">
        {dirty && onUndo && !disabled && (
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label={`Revert ${label}`}
                  onClick={onUndo}
                  className="inline-flex h-5 px-1 items-center justify-center rounded-none border border-[var(--spa-amber)]/60 bg-[var(--spa-bg-deck)] text-[var(--spa-amber)] hover:bg-[var(--spa-amber)] hover:text-[#06070a] spa-snap cursor-pointer shrink-0"
                >
                  <RotateCcw className="size-2.5" />
                </button>
              }
            />
            <TooltipContent side="top" className="z-[110] font-mono text-[10px]">
              Revert to {baselineChecked !== undefined ? (baselineChecked ? onLabel : offLabel) : 'baseline'}
            </TooltipContent>
          </Tooltip>
        )}

        <TacticalSwitch
          checked={checked}
          onCheckedChange={onCheckedChange}
          size={size}
          accent={accent}
          onLabel={onLabel}
          offLabel={offLabel}
          disabled={disabled}
          ariaLabel={label}
        />
      </div>
    </div>
  );
};
