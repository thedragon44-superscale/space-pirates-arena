// src/components/shared/deckUi/TacticalField.tsx
// Canonical Broadcast Deck field plate replacing ConfigFieldBox, FieldBox,
// HighlightedModeField, LoreFieldBox, and PoolFieldBox.
import React from 'react';
import { Lock, RotateCcw } from 'lucide-react';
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

export interface TacticalFieldProps {
  label: string;
  /** Variable ID matching SPA_CONFIG_DOCS for Ctrl+K jump highlighting */
  fieldId?: string;
  /** Optional VariableDoc key/id for inline `?` help tooltip + modal (defaults to fieldId) */
  helpKey?: string;
  dirty?: boolean;
  /** Numeric delta (positive = emerald, negative = danger) or preformatted badge string */
  delta?: number | string | null;
  /** Baseline value description displayed in the single-click undo tooltip */
  baselineLabel?: string;
  onUndo?: () => void;
  locked?: boolean;
  lockedReason?: string;
  error?: string | null;
  hint?: string;
  headerRight?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

function formatDeltaBadge(delta: number | string | null | undefined): {
  text: string;
  tone: 'positive' | 'negative' | 'neutral';
} | null {
  if (delta === null || delta === undefined || delta === '' || delta === 0) return null;
  if (typeof delta === 'number') {
    if (!Number.isFinite(delta) || delta === 0) return null;
    const rounded = Math.abs(delta) >= 10 ? Math.round(delta) : Number(delta.toFixed(2));
    return {
      text: rounded > 0 ? `+${rounded}` : `${rounded}`,
      tone: rounded > 0 ? 'positive' : 'negative',
    };
  }
  const trimmed = delta.trim();
  if (!trimmed) return null;
  const tone = trimmed.startsWith('+')
    ? 'positive'
    : trimmed.startsWith('-')
    ? 'negative'
    : 'neutral';
  return { text: trimmed, tone };
}

export const TacticalField: React.FC<TacticalFieldProps> = ({
  label,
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
  headerRight,
  className,
  children,
}) => {
  const { isHighlighted } = useConfigFieldHighlight(fieldId ?? '__none__');
  const deltaBadge = formatDeltaBadge(delta);
  const resolvedHelpKey = helpKey ?? fieldId;
  const toneClass = error
    ? 'spa-inlet-tone-danger'
    : isHighlighted
    ? 'spa-inlet-tone-cyan'
    : dirty
    ? 'spa-inlet-tone-amber'
    : '';

  return (
    <div
      data-config-field={fieldId}
      className={cn(
        'relative h-full flex flex-col justify-between gap-1.5 rounded-none bg-[var(--spa-surface-well)] p-3 spa-snap',
        dirty && 'bg-[rgba(255,176,0,0.07)]',
        isHighlighted && 'bg-[var(--spa-cyan-dim)]',
        locked && 'opacity-80',
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn('spa-inlet-chrome spa-inlet-chrome-compact', toneClass)}
      />

      {/* Top Chyron Header */}
      <div
        className={cn(
          'relative z-10 flex items-start justify-between gap-1.5 min-h-[18px]',
          locked && 'spa-hazard-hatch px-1.5 py-1 border-b border-[var(--spa-border-dim)]'
        )}
      >
        <div className="flex items-start gap-1.5 min-w-0">
          {locked && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <span className="inline-flex items-center text-[var(--spa-amber)] shrink-0 mt-0.5">
                    <Lock className="size-3" />
                  </span>
                }
              />
              <TooltipContent side="top" className="z-[110] font-mono text-[10px]">
                {lockedReason || 'Field is locked by active profile or mode'}
              </TooltipContent>
            </Tooltip>
          )}
          <span
            title={label}
            className="font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--spa-text-secondary)] whitespace-normal break-words leading-tight text-balance"
          >
            {label}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {deltaBadge && (
            <span
              className={cn(
                'px-1 py-0.5 rounded-none font-mono text-[9px] font-bold uppercase leading-none spa-tabular',
                deltaBadge.tone === 'positive' &&
                  'bg-[var(--spa-emerald)] text-[#06070a]',
                deltaBadge.tone === 'negative' &&
                  'bg-[var(--spa-danger)] text-[#06070a]',
                deltaBadge.tone === 'neutral' &&
                  'bg-[var(--spa-amber)] text-[#06070a]'
              )}
            >
              [{deltaBadge.text}]
            </span>
          )}

          {dirty && onUndo && !locked && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-label={`Revert ${label}`}
                    onClick={onUndo}
                    className="inline-flex h-4 px-1 items-center justify-center rounded-none border border-[var(--spa-amber)]/60 bg-[var(--spa-bg-deck)] text-[var(--spa-amber)] hover:bg-[var(--spa-amber)] hover:text-[#06070a] font-mono text-[9px] font-bold spa-snap cursor-pointer"
                  >
                    <RotateCcw className="size-2.5" />
                  </button>
                }
              />
              <TooltipContent side="top" className="z-[110] font-mono text-[10px]">
                {baselineLabel ? `Revert to baseline (${baselineLabel})` : 'Revert to baseline'}
              </TooltipContent>
            </Tooltip>
          )}

          {headerRight}

          {resolvedHelpKey && <ConfigHelpTrigger fieldKey={resolvedHelpKey} />}
        </div>
      </div>

      {/* Control Slot */}
      <div className="relative z-10 mt-auto pt-1 min-w-0">{children}</div>

      {/* Hint or Validation Error Footer */}
      {error ? (
        <div className="relative z-10 font-mono text-[10px] font-semibold text-[var(--spa-danger)] leading-tight">
          {error}
        </div>
      ) : hint ? (
        <div className="relative z-10 font-mono text-[10px] text-[var(--spa-text-muted)] leading-tight">
          {hint}
        </div>
      ) : null}
    </div>
  );
};
