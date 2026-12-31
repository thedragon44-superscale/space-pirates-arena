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

  return (
    <div
      data-config-field={fieldId}
      className={cn(
        'flex flex-col gap-1.5 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-2 spa-snap',
        dirty && 'spa-field-dirty',
        error && 'border-[var(--spa-danger)]',
        isHighlighted && 'spa-field-highlight',
        locked && 'opacity-80',
        className
      )}
    >
      {/* Top Chyron Header */}
      <div
        className={cn(
          'flex items-center justify-between gap-1.5 min-h-[18px]',
          locked && 'spa-hazard-hatch -mx-2 -mt-2 px-2 py-1 border-b border-[var(--spa-border-dim)]'
        )}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {locked && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <span className="inline-flex items-center text-[var(--spa-amber)] shrink-0">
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
            className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[var(--spa-text-secondary)] truncate"
          >
            [{label}]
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
      <div className="min-w-0">{children}</div>

      {/* Hint or Validation Error Footer */}
      {error ? (
        <div className="font-mono text-[10px] font-semibold text-[var(--spa-danger)] leading-tight">
          {error}
        </div>
      ) : hint ? (
        <div className="font-mono text-[10px] text-[var(--spa-text-muted)] leading-tight">
          {hint}
        </div>
      ) : null}
    </div>
  );
};
