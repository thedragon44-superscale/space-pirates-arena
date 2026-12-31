// src/components/ui/tactical/SkinChrome.tsx
import * as React from 'react';
import { cn } from '../../../lib/utils';

export type SkinChromeSlot =
  // 9-slice hollow containers (10)
  | 'panel-bezel'
  | 'panel-inlet'
  | 'dialog'
  | 'floating-window'
  | 'popover'
  | 'dropdown'
  | 'tooltip'
  | 'dropzone'
  | 'textarea'
  | 'card-outer'
  // Hollow horizontal / vertical controls (6)
  | 'input'
  | 'segment-tray'
  | 'slider-track'
  | 'switch-track'
  | 'progress-track'
  | 'scroll-track'
  // Solid brushed-metal plates (7)
  | 'btn-primary'
  | 'btn-secondary'
  | 'badge-chip'
  | 'tab-item'
  | 'segment-active'
  | 'keycap'
  | 'progress-fill'
  // Cream-inlay structural bars (7)
  | 'select-trigger'
  | 'header-bar'
  | 'footer-bar'
  | 'section-header'
  | 'toast-banner'
  | 'hud-match-header'
  | 'side-rail'
  // Vertical thumb & 1:1 square caps/sockets (6)
  | 'scroll-thumb'
  | 'btn-icon'
  | 'checkbox'
  | 'radio'
  | 'switch-thumb'
  | 'slider-thumb'
  // Pure-white RGBA CSS masks (2)
  | 'divider'
  | 'hud-reticle';

export type SkinChromeTone = 'none' | 'cyan' | 'amber' | 'emerald' | 'magenta' | 'danger';
export type SkinChromeSize = 'xs' | 'sm' | 'md' | 'lg';

export interface SkinChromeProps {
  slot: SkinChromeSlot;
  tone?: SkinChromeTone;
  size?: SkinChromeSize;
  /** Force underlay stacking (z-0) instead of default overlay (z-15). */
  underlay?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

const MASK_SLOTS: ReadonlySet<SkinChromeSlot> = new Set(['divider', 'hud-reticle']);

const PLATE_SLOTS: ReadonlySet<SkinChromeSlot> = new Set([
  'btn-primary',
  'btn-secondary',
  'badge-chip',
  'tab-item',
  'segment-active',
  'keycap',
  'progress-fill',
]);

const BAR_SLOTS: ReadonlySet<SkinChromeSlot> = new Set([
  'select-trigger',
  'header-bar',
  'footer-bar',
  'section-header',
  'toast-banner',
  'hud-match-header',
  'side-rail',
]);

const SIZE_CLASSES: Record<SkinChromeSize, string> = {
  xs: 'spa-skin-size-xs',
  sm: 'spa-skin-size-sm',
  md: 'spa-skin-size-md',
  lg: 'spa-skin-size-lg',
};

const TONE_CLASSES: Record<SkinChromeTone, string> = {
  none: 'spa-skin-tone-none',
  cyan: 'spa-skin-tone-cyan',
  amber: 'spa-skin-tone-amber',
  emerald: 'spa-skin-tone-emerald',
  magenta: 'spa-skin-tone-magenta',
  danger: 'spa-skin-tone-danger',
};

/**
 * Non-interactive chrome overlay / underlay mapped to a tokenized `01_tactical_gunmetal`
 * asset slot in `src/styles/spa-tactical.css`.
 * Zero backdrop-filter, zero idle animations, <= 80ms linear filter snaps.
 */
export const SkinChrome: React.FC<SkinChromeProps> = ({
  slot,
  tone = 'none',
  size = 'md',
  underlay = false,
  className,
  style,
}) => {
  const isMask = MASK_SLOTS.has(slot);
  const surfaceKindClass = PLATE_SLOTS.has(slot)
    ? 'spa-skin-plate'
    : BAR_SLOTS.has(slot)
      ? 'spa-skin-bar'
      : undefined;

  return (
    <span
      aria-hidden="true"
      style={style}
      className={cn(
        isMask ? 'spa-skin-mask pointer-events-none absolute inset-0' : 'spa-skin-chrome',
        `spa-skin-${slot}`,
        surfaceKindClass,
        SIZE_CLASSES[size],
        (isMask || tone !== 'none') && TONE_CLASSES[tone],
        underlay && 'spa-skin-chrome-under',
        className
      )}
    />
  );
};
