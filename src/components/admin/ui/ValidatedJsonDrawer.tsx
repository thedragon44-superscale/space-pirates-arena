// src/components/admin/ui/ValidatedJsonDrawer.tsx
// Collapsible Broadcast Deck JSONB editor with live syntax validation badge.
// Exposes onValidityChange so parent forms disable Save instead of silently discarding bad JSON.
import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, ChevronDown, ChevronRight, Code2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SkinChrome } from '@/components/ui/tactical/SkinChrome';

export interface ValidatedJsonDrawerProps {
  label: string;
  value: unknown;
  onChangeValid: (parsed: unknown) => void;
  onValidityChange?: (isValid: boolean) => void;
  defaultOpen?: boolean;
  rows?: number;
  disabled?: boolean;
  className?: string;
}

function safeStringify(val: unknown): string {
  try {
    return JSON.stringify(val ?? {}, null, 2);
  } catch {
    return '{}';
  }
}

export const ValidatedJsonDrawer: React.FC<ValidatedJsonDrawerProps> = ({
  label,
  value,
  onChangeValid,
  onValidityChange,
  defaultOpen = false,
  rows = 6,
  disabled = false,
  className,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const serializedValue = safeStringify(value);
  const lastPropJsonRef = useRef<string>(serializedValue);
  const [text, setText] = useState<string>(serializedValue);
  const [parseError, setParseError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);

  // Only re-sync editor text when the external value prop actually changed (e.g. Undo/Discard/Record switch),
  // never merely because the user blurred the textarea with invalid JSON.
  useEffect(() => {
    if (serializedValue !== lastPropJsonRef.current) {
      lastPropJsonRef.current = serializedValue;
      if (!focused) {
        setText(serializedValue);
        setParseError(null);
        onValidityChange?.(true);
      }
    }
  }, [serializedValue, focused, onValidityChange]);

  const handleChange = (nextText: string) => {
    setText(nextText);
    const trimmed = nextText.trim();
    if (!trimmed) {
      setParseError('JSON cannot be empty (use {} or [])');
      onValidityChange?.(false);
      return;
    }
    try {
      const parsed = JSON.parse(trimmed);
      lastPropJsonRef.current = safeStringify(parsed);
      setParseError(null);
      onValidityChange?.(true);
      onChangeValid(parsed);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Invalid JSON');
      onValidityChange?.(false);
    }
  };

  return (
    <div
      className={cn(
        'relative flex flex-col rounded-none bg-[var(--spa-surface-well)] p-[4px]',
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'spa-inlet-chrome spa-inlet-chrome-compact',
          parseError && 'spa-inlet-tone-danger'
        )}
      />

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="relative z-10 isolate flex items-center justify-between gap-2 px-3 py-1.5 bg-[var(--spa-bg-deck)] font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] spa-snap cursor-pointer overflow-hidden"
      >
        <SkinChrome
          slot="section-header"
          size="sm"
          tone={parseError ? 'danger' : 'none'}
          underlay
        />
        <span className="relative z-10 flex items-start gap-1.5 min-w-0 text-left">
          {open ? <ChevronDown className="size-3.5 shrink-0 mt-0.5" /> : <ChevronRight className="size-3.5 shrink-0 mt-0.5" />}
          <Code2 className="size-3.5 text-[var(--spa-cyan)] shrink-0 mt-0.5" />
          <span className="whitespace-normal break-words leading-tight tracking-[0.06em]">{label}</span>
        </span>

        {parseError ? (
          <span className="relative z-10 inline-flex items-center gap-1 px-1.5 py-0.5 bg-[var(--spa-danger)] text-[#06070a] text-[9px] font-bold shrink-0">
            <AlertTriangle className="size-2.5" />
            <span>INVALID JSON</span>
          </span>
        ) : (
          <span className="relative z-10 inline-flex items-center gap-1 px-1.5 py-0.5 bg-[var(--spa-emerald)] text-[#06070a] text-[9px] font-bold shrink-0">
            <Check className="size-2.5" />
            <span>VALID JSON</span>
          </span>
        )}
      </button>

      {open && (
        <div className="relative z-10 flex flex-col gap-1.5 p-2 border-t border-[var(--spa-border-dim)]">
          <textarea
            rows={rows}
            disabled={disabled}
            spellCheck={false}
            value={text}
            aria-invalid={Boolean(parseError)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onChange={(e) => handleChange(e.target.value)}
            className="spa-textarea-skin w-full p-2.5 rounded-none font-mono text-[11px] leading-relaxed text-[var(--spa-text-primary)] select-text outline-none resize-y disabled:opacity-50"
          />
          {parseError && (
            <div className="px-2 py-1 rounded-none border border-[var(--spa-danger)] bg-[var(--spa-danger-dim)] font-mono text-[10px] text-[var(--spa-danger)]">
              {parseError}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
