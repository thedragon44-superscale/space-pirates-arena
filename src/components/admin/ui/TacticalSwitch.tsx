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
import { SkinChrome } from '@/components/ui/tactical/SkinChrome';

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

const ACTIVE_ACCENT_RING: Record<TacticalSwitchAccent, string> = {
  cyan: 'drop-shadow-[0_0_4px_rgba(0,229,255,0.45)]',
  emerald: 'drop-shadow-[0_0_4px_rgba(34,245,158,0.45)]',
  amber: 'drop-shadow-[0_0_4px_rgba(255,176,0,0.45)]',
  magenta: 'drop-shadow-[0_0_4px_rgba(255,46,122,0.45)]',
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
        'relative isolate inline-grid grid-cols-2 shrink-0 rounded-none border-0 bg-[var(--spa-bg-obsidian)] p-[3px] font-mono font-bold uppercase tracking-wider spa-snap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed',
        isSm ? 'h-6 min-w-[54px] text-[9px]' : 'h-7 min-w-[74px] text-[10px]',
        className
      )}
    >
      <SkinChrome slot="switch-track" tone={checked ? accent : 'none'} className="z-20" />
      <span
        className={cn(
          'relative z-10 inline-flex items-center justify-center px-1 leading-none spa-snap',
          !checked
            ? 'text-[var(--spa-ink-dark)] font-extrabold [text-shadow:none]'
            : 'text-[var(--spa-text-muted)]'
        )}
      >
        {!checked && <SkinChrome slot="switch-thumb" underlay />}
        <span className="relative z-10">{offLabel}</span>
      </span>
      <span
        className={cn(
          'relative z-10 inline-flex items-center justify-center px-1 leading-none spa-snap',
          checked
            ? 'text-[var(--spa-ink-dark)] font-extrabold [text-shadow:none]'
            : 'text-[var(--spa-text-muted)]'
        )}
      >
        {checked && (
          <SkinChrome
            slot="switch-thumb"
            underlay
            className={ACTIVE_ACCENT_RING[accent]}
          />
        )}
        <span className="relative z-10">{onLabel}</span>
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
        'relative h-full flex items-center justify-between gap-2 px-2 py-2 rounded-none bg-[var(--spa-surface-well)] spa-snap',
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

      <div className="relative z-10 flex flex-col gap-0.5 min-w-0 flex-1">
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
