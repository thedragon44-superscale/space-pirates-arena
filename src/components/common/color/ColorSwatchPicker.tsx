import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import {
  ARENA_BACKDROP_OKLCH,
  DEFAULT_OKLCH_COLOR,
  formatColor,
  parseColorToOklch,
  type OklchColor,
} from '../../../utils/colorUtils';
import { ColorStudioPopover } from './ColorStudioPopover';

const DEFAULT_CONTRAST_TARGET = {
  label: 'Arena Space (#050811)',
  color: ARENA_BACKDROP_OKLCH,
};

export interface ColorSwatchPickerProps {
  value: string;
  onChange: (nextHex: string) => void;
  title?: string;
  ariaLabel?: string;
  allowAlpha?: boolean;
  disabled?: boolean;
  showHexLabel?: boolean;
  onReset?: () => void;
  resetLabel?: string;
  contrastAgainst?: { label: string; color: OklchColor } | null;
  className?: string;
}

export function ColorSwatchPicker({
  value,
  onChange,
  title = 'Color Studio',
  ariaLabel,
  allowAlpha = false,
  disabled = false,
  showHexLabel = false,
  onReset,
  resetLabel,
  contrastAgainst = DEFAULT_CONTRAST_TARGET,
  className,
}: ColorSwatchPickerProps) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  const normalizedHex = (value || '#38bdf8').trim().toLowerCase();
  const lastEmittedRef = useRef<string>(normalizedHex);

  const [oklch, setOklch] = useState<OklchColor>(
    () => parseColorToOklch(normalizedHex) ?? DEFAULT_OKLCH_COLOR
  );

  // Sync from external prop only when the incoming hex differs from what we emitted
  useEffect(() => {
    if (normalizedHex === lastEmittedRef.current) return;
    lastEmittedRef.current = normalizedHex;
    const parsed = parseColorToOklch(normalizedHex);
    if (parsed) {
      setOklch(allowAlpha ? parsed : { ...parsed, alpha: 1 });
    }
  }, [normalizedHex, allowAlpha]);

  const handleOklchChange = useCallback(
    (next: OklchColor) => {
      const clampedNext = allowAlpha ? next : { ...next, alpha: 1 };
      setOklch(clampedNext);
      const nextHex = formatColor(clampedNext, 'hex', allowAlpha).toLowerCase();
      lastEmittedRef.current = nextHex;
      onChange(nextHex);
    },
    [allowAlpha, onChange]
  );

  const handleClose = useCallback(() => setOpen(false), []);

  const displayHex = formatColor(oklch, 'hex', allowAlpha);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        aria-label={ariaLabel || title}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={`${title} (${displayHex.toUpperCase()})`}
        className={cn(
          'inline-flex items-center justify-center rounded-none border border-white/15 bg-[#040814] transition-colors hover:border-cyan-400/70 focus-visible:outline-none focus-visible:border-cyan-400 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0',
          showHexLabel ? 'h-7 gap-2 px-2' : 'h-7 w-7 p-0.5',
          open && 'border-cyan-400 ring-1 ring-cyan-400/40',
          className
        )}
      >
        <span
          className={cn(
            'block rounded-none border border-white/20 shrink-0',
            showHexLabel ? 'h-4 w-4' : 'h-full w-full'
          )}
          style={{ backgroundColor: displayHex }}
        />
        {showHexLabel && (
          <span className="font-mono text-[11px] uppercase tracking-wider text-slate-200 tabular-nums">
            {displayHex}
          </span>
        )}
      </button>

      <ColorStudioPopover
        open={open && !disabled}
        anchorEl={buttonRef.current}
        title={title}
        value={oklch}
        onChange={handleOklchChange}
        onClose={handleClose}
        allowAlpha={allowAlpha}
        contrastAgainst={contrastAgainst}
        onReset={onReset}
        resetLabel={resetLabel}
      />
    </>
  );
}
