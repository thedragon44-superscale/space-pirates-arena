import { Check, Copy, RotateCcw, Sparkles, X } from 'lucide-react';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import {
  MAX_CHROMA,
  formatColor,
  formatOklchCss,
  generateShadeRamp,
  getContrastRatio,
  getDerivedVariants,
  normalizeHue,
  parseColorToOklch,
  type ColorFormat,
  type HarmonyMode,
  type OklchColor,
} from '../../../utils/colorUtils';
import { PolarColorWheel } from './PolarColorWheel';

const POPOVER_WIDTH = 292;
const VIEWPORT_MARGIN = 10;
const ANCHOR_GAP = 10;

const HARMONY_OPTIONS: { id: HarmonyMode; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'complementary', label: 'Comp' },
  { id: 'analogous', label: 'Analog' },
  { id: 'triadic', label: 'Triad' },
  { id: 'split', label: 'Split' },
];

const FORMAT_OPTIONS: { id: ColorFormat; label: string }[] = [
  { id: 'hex', label: 'HEX' },
  { id: 'oklch', label: 'OKLCH' },
  { id: 'rgb', label: 'RGB' },
  { id: 'hsl', label: 'HSL' },
];

export interface ColorStudioPopoverProps {
  open: boolean;
  anchorEl: HTMLElement | null;
  title?: string;
  value: OklchColor;
  onChange: (next: OklchColor) => void;
  onClose: () => void;
  allowAlpha?: boolean;
  contrastAgainst?: { label: string; color: OklchColor } | null;
  onReset?: () => void;
  resetLabel?: string;
  zIndexClass?: string;
  tunerChrome?: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

interface MicroFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  fineStep: number;
  decimals: number;
  suffix?: string;
  wrapHue?: boolean;
  onChange: (next: number) => void;
}

function MicroStepper({
  label,
  value,
  min,
  max,
  step,
  fineStep,
  decimals,
  suffix = '',
  wrapHue = false,
  onChange,
}: MicroFieldProps) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(value.toFixed(decimals));

  useEffect(() => {
    if (!focused) {
      setDraft(value.toFixed(decimals));
    }
  }, [value, decimals, focused]);

  const applyNumeric = (raw: number) => {
    if (!Number.isFinite(raw)) return;
    const next = wrapHue ? normalizeHue(raw) : clamp(raw, min, max);
    onChange(Number(next.toFixed(decimals)));
  };

  const commitDraft = () => {
    const parsed = Number(draft.replace(/%$|°$/, '').trim());
    if (Number.isFinite(parsed)) {
      applyNumeric(parsed);
    } else {
      setDraft(value.toFixed(decimals));
    }
  };

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const delta = (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? fineStep : step);
      const next = wrapHue ? normalizeHue(value + delta) : clamp(value + delta, min, max);
      const rounded = Number(next.toFixed(decimals));
      setDraft(rounded.toFixed(decimals));
      onChange(rounded);
    } else if (e.key === 'Enter') {
      commitDraft();
      e.currentTarget.blur();
    }
  };

  return (
    <label className="flex flex-col gap-0.5">
      <span className="font-mono text-[9px] font-medium uppercase tracking-wider text-slate-500">
        {label}
      </span>
      <div className="relative flex items-center">
        <input
          type="text"
          inputMode="decimal"
          value={draft}
          onFocus={(e) => {
            setFocused(true);
            e.currentTarget.select();
          }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            setFocused(false);
            commitDraft();
          }}
          onKeyDown={handleKeyDown}
          title={`${label}: ArrowUp/Down (${step}), Shift+Arrow (${fineStep})`}
          className="h-6 w-full rounded-none border border-white/12 bg-[#040814] px-1.5 font-mono text-[10px] text-slate-100 tabular-nums outline-none focus:border-cyan-400/70"
        />
        {suffix && (
          <span className="pointer-events-none absolute right-1.5 font-mono text-[9px] text-slate-500">
            {suffix}
          </span>
        )}
      </div>
    </label>
  );
}

export function ColorStudioPopover({
  open,
  anchorEl,
  title = 'Color Studio',
  value,
  onChange,
  onClose,
  allowAlpha = false,
  contrastAgainst = null,
  onReset,
  resetLabel = 'Reset Default',
  zIndexClass = 'z-[120]',
  tunerChrome = false,
}: ColorStudioPopoverProps) {
  const [harmony, setHarmony] = useState<HarmonyMode>('none');
  const [format, setFormat] = useState<ColorFormat>('hex');
  const [formatFocused, setFormatFocused] = useState(false);
  const [formatDraft, setFormatDraft] = useState('');
  const [copied, setCopied] = useState(false);

  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>({
    top: VIEWPORT_MARGIN,
    left: VIEWPORT_MARGIN,
  });

  const formattedValue = useMemo(
    () => formatColor(value, format, allowAlpha),
    [value, format, allowAlpha]
  );

  useEffect(() => {
    if (!formatFocused) {
      setFormatDraft(formattedValue);
    }
  }, [formattedValue, formatFocused]);

  const shadeRamp = useMemo(() => generateShadeRamp(value), [value]);
  const derived = useMemo(() => getDerivedVariants(value), [value]);

  const contrast = useMemo(
    () =>
      contrastAgainst
        ? getContrastRatio(allowAlpha ? value : { ...value, alpha: 1 }, contrastAgainst.color)
        : null,
    [value, allowAlpha, contrastAgainst]
  );

  // Compute clamped floating position beside anchor
  useLayoutEffect(() => {
    if (!open || !anchorEl) return;

    const updatePosition = () => {
      const rect = anchorEl.getBoundingClientRect();
      const popH = popoverRef.current?.offsetHeight ?? 520;
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      let left = rect.right + ANCHOR_GAP;
      if (left + POPOVER_WIDTH > vw - VIEWPORT_MARGIN) {
        const leftCandidate = rect.left - POPOVER_WIDTH - ANCHOR_GAP;
        if (leftCandidate >= VIEWPORT_MARGIN) {
          left = leftCandidate;
        } else {
          left = clamp(
            leftCandidate,
            VIEWPORT_MARGIN,
            Math.max(VIEWPORT_MARGIN, vw - POPOVER_WIDTH - VIEWPORT_MARGIN)
          );
        }
      }

      const maxTop = Math.max(VIEWPORT_MARGIN, vh - popH - VIEWPORT_MARGIN);
      const top = clamp(rect.top - 16, VIEWPORT_MARGIN, maxTop);
      setPos({ top, left });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, anchorEl]);

  // Close on Escape or outside pointerdown
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (anchorEl?.contains(target)) return;
      onClose();
    };

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('pointerdown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [open, anchorEl, onClose]);

  if (!open || !anchorEl) return null;

  const commitFormatDraft = () => {
    const parsed = parseColorToOklch(formatDraft);
    if (parsed) {
      onChange(allowAlpha ? parsed : { ...parsed, alpha: 1 });
    } else {
      setFormatDraft(formattedValue);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formattedValue);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const previewCss = formatColor(value, 'hex', allowAlpha);

  return createPortal(
    <div
      ref={popoverRef}
      data-ui-tuner-chrome={tunerChrome ? 'true' : undefined}
      style={{ top: pos.top, left: pos.left, width: POPOVER_WIDTH }}
      onPointerDown={(e) => e.stopPropagation()}
      className={cn(
        'fixed max-h-[calc(100vh-20px)] overflow-y-auto rounded-none border border-[var(--spa-border-bright)] bg-[var(--spa-surface-bulkhead)] p-3 text-[var(--spa-text-primary)] shadow-[0_20px_54px_rgba(0,0,0,0.88)]',
        zIndexClass
      )}
    >
      {/* Header */}
      <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="h-4 w-4 shrink-0 rounded-none border border-white/25"
            style={{
              backgroundImage: `linear-gradient(${previewCss}, ${previewCss}), linear-gradient(45deg, #334155 25%, transparent 25%), linear-gradient(-45deg, #334155 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #334155 75%), linear-gradient(-45deg, transparent 75%, #334155 75%)`,
              backgroundSize: '100% 100%, 6px 6px, 6px 6px, 6px 6px, 6px 6px',
              backgroundPosition: '0 0, 0 0, 0 3px, 3px -3px, -3px 0',
            }}
          />
          <span className="truncate font-display text-xs font-bold uppercase tracking-wider text-slate-100">
            {title}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {contrast && (
            <span
              className={cn(
                'rounded-none px-1.5 py-0.5 font-mono text-[9px] font-semibold tabular-nums',
                contrast.grade === 'AAA' || contrast.grade === 'AA'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : contrast.grade === 'AA Large'
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-rose-500/20 text-rose-300'
              )}
              title={`WCAG 2.1 contrast vs ${contrastAgainst?.label}: ${contrast.ratio.toFixed(2)}:1`}
            >
              {contrast.ratio.toFixed(1)}:1 {contrast.grade}
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-none p-0.5 text-slate-400 hover:bg-white/10 hover:text-slate-100 cursor-pointer"
            title="Close (Esc)"
            aria-label="Close color studio"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="space-y-2.5">
        {/* Polar Wheel + Vertical L Bar (+ optional Alpha Bar) */}
        <div className="rounded-none border border-white/[0.08] bg-[#040814]/90 p-2">
          <PolarColorWheel
            value={value}
            onChange={(next) => onChange(allowAlpha ? next : { ...next, alpha: 1 })}
            harmony={harmony}
            showAlpha={allowAlpha}
          />
        </div>

        {/* Harmony Selector */}
        <div className="flex items-center justify-between gap-1">
          <span className="flex items-center gap-1 font-mono text-[10px] font-medium text-slate-400">
            <Sparkles className="h-3 w-3 text-cyan-400" />
            Harmony
          </span>
          <div className="flex items-center gap-0.5 rounded-none border border-white/10 bg-[#040814] p-0.5">
            {HARMONY_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setHarmony(opt.id)}
                className={cn(
                  'rounded-none px-1.5 py-0.5 font-mono text-[10px] font-medium transition-colors cursor-pointer',
                  harmony === opt.id
                    ? 'bg-cyan-500/20 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Format Readout + Editable Input */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-0.5 rounded-none border border-white/10 bg-[#040814] p-0.5">
              {FORMAT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFormat(opt.id)}
                  className={cn(
                    'rounded-none px-1.5 py-0.5 font-mono text-[9px] font-semibold transition-colors cursor-pointer',
                    format === opt.id
                      ? 'bg-white/12 text-cyan-300'
                      : 'text-slate-400 hover:text-slate-200'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="flex items-center gap-1 rounded-none border border-white/12 bg-[#040814] px-1.5 py-0.5 font-mono text-[10px] text-slate-300 hover:border-white/25 hover:text-white cursor-pointer"
              title="Copy color value"
            >
              {copied ? (
                <Check className="h-3 w-3 text-emerald-400" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          <input
            type="text"
            value={formatDraft}
            onFocus={(e) => {
              setFormatFocused(true);
              e.currentTarget.select();
            }}
            onChange={(e) => setFormatDraft(e.target.value)}
            onBlur={() => {
              setFormatFocused(false);
              commitFormatDraft();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitFormatDraft();
                e.currentTarget.blur();
              }
            }}
            className="h-7 w-full rounded-none border border-white/12 bg-[#040814] px-2 font-mono text-[11px] text-cyan-200 outline-none focus:border-cyan-400/70"
            aria-label={`${format.toUpperCase()} color value`}
          />
        </div>

        {/* Numeric L / C / H (/ A) Micro-Steppers */}
        <div className={cn('grid gap-1.5', allowAlpha ? 'grid-cols-4' : 'grid-cols-3')}>
          <MicroStepper
            label="L"
            value={value.l}
            min={0}
            max={1}
            step={0.01}
            fineStep={0.001}
            decimals={3}
            onChange={(l) => onChange({ ...value, l })}
          />
          <MicroStepper
            label="C"
            value={value.c}
            min={0}
            max={MAX_CHROMA}
            step={0.005}
            fineStep={0.001}
            decimals={3}
            onChange={(c) => onChange({ ...value, c })}
          />
          <MicroStepper
            label="H"
            value={value.h}
            min={0}
            max={360}
            step={1}
            fineStep={0.1}
            decimals={1}
            suffix="°"
            wrapHue
            onChange={(h) => onChange({ ...value, h })}
          />
          {allowAlpha && (
            <MicroStepper
              label="A"
              value={value.alpha}
              min={0}
              max={1}
              step={0.02}
              fineStep={0.001}
              decimals={2}
              onChange={(alpha) => onChange({ ...value, alpha })}
            />
          )}
        </div>

        {/* 11-step Perceptual Shade Ramp (50-950) */}
        <div className="space-y-1">
          <div className="flex items-center justify-between font-mono text-[10px] text-slate-400">
            <span>Shade Ramp</span>
            <span className="text-[9px] text-slate-500">50 → 950</span>
          </div>
          <div className="grid grid-cols-11 overflow-hidden rounded-none border border-white/12">
            {shadeRamp.map((step) => (
              <button
                key={step.step}
                type="button"
                onClick={() => onChange(allowAlpha ? step.color : { ...step.color, alpha: 1 })}
                style={{ backgroundColor: step.hex }}
                className="h-5 w-full transition-transform hover:z-10 hover:scale-y-125 focus:z-10 focus:outline-none focus:ring-1 focus:ring-white cursor-pointer"
                title={`${step.step}: ${step.hex}`}
                aria-label={`Shade ${step.step}`}
              />
            ))}
          </div>
        </div>

        {/* 1-Click Derived State Chips */}
        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { label: 'Hover +6%', color: derived.hover },
              { label: 'Active -6%', color: derived.active },
              { label: 'Border', color: derived.mutedBorder },
            ] as const
          ).map((chip) => {
            const chipHex = formatColor({ ...chip.color, alpha: 1 }, 'hex', false);
            return (
              <button
                key={chip.label}
                type="button"
                onClick={() => onChange(allowAlpha ? chip.color : { ...chip.color, alpha: 1 })}
                className="flex items-center gap-1.5 rounded-none border border-white/10 bg-[#040814]/90 px-1.5 py-1 font-mono text-[10px] text-slate-300 transition-colors hover:border-white/25 hover:text-white cursor-pointer"
                title={`Apply ${chip.label} (${formatOklchCss(chip.color, allowAlpha)})`}
              >
                <span
                  className="h-3 w-3 shrink-0 rounded-none border border-white/20"
                  style={{ backgroundColor: chipHex }}
                />
                <span className="truncate">{chip.label}</span>
              </button>
            );
          })}
        </div>

        {/* Optional Reset Action */}
        {onReset && (
          <div className="border-t border-white/[0.08] pt-2">
            <button
              type="button"
              onClick={onReset}
              className="flex w-full items-center justify-center gap-1.5 rounded-none border border-white/12 bg-[#040814] px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-300 hover:border-cyan-400/50 hover:text-cyan-200 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>{resetLabel}</span>
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
