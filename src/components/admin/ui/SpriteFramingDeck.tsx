// src/components/admin/ui/SpriteFramingDeck.tsx
// Deduplicated sprite framing studio with COMMS-HUD | FULL-STAGE | CCG CARD live viewport switcher,
// 3 TacticalSliderFields (Scale 50-300%, X -100..100%, Y -100..100%), Flip X rocker, and presets.
import React, { useState } from 'react';
import type { SpriteFraming } from '@/services/campaignService';
import { resolveNarrativeMediaUrl } from '@/utils/mediaUrl';
import { cn } from '@/lib/utils';
import { SkinChrome } from '@/components/ui/tactical/SkinChrome';
import { TacticalSegmentedControl } from './TacticalSegmentedControl';
import { TacticalSliderField } from '@/components/shared/deckUi';
import { TacticalSwitchRow } from './TacticalSwitch';

export type FramingViewportMode = 'comms' | 'stage' | 'ccg';

export interface SpriteFramingDeckProps {
  imagePath: string;
  framing: SpriteFraming;
  onChange: (next: SpriteFraming) => void;
  defaultViewport?: FramingViewportMode;
  alt?: string;
  disabled?: boolean;
  className?: string;
}

const VIEWPORT_OPTIONS = [
  { value: 'comms' as const, label: 'COMMS-HUD' },
  { value: 'stage' as const, label: 'FULL-STAGE' },
  { value: 'ccg' as const, label: 'CCG CARD' },
];

const PRESETS: ReadonlyArray<{ label: string; framing: SpriteFraming }> = [
  { label: 'CENTER', framing: { scale: 1.0, offsetX: 0, offsetY: 0, flipX: false } },
  { label: 'BUST', framing: { scale: 1.35, offsetX: 0, offsetY: 14, flipX: false } },
  { label: 'CLOSE-UP', framing: { scale: 1.8, offsetX: 0, offsetY: 26, flipX: false } },
  { label: 'RESET', framing: { scale: 1.0, offsetX: 0, offsetY: 0, flipX: false } },
];

export const SpriteFramingDeck: React.FC<SpriteFramingDeckProps> = ({
  imagePath,
  framing,
  onChange,
  defaultViewport = 'comms',
  alt = 'Character framing preview',
  disabled = false,
  className,
}) => {
  const [viewport, setViewport] = useState<FramingViewportMode>(defaultViewport);
  const resolvedUrl = resolveNarrativeMediaUrl(imagePath);

  const scalePct = Math.round((Number.isFinite(framing.scale) ? framing.scale : 1) * 100);
  const offsetX = Math.round(Number.isFinite(framing.offsetX) ? framing.offsetX : 0);
  const offsetY = Math.round(Number.isFinite(framing.offsetY) ? framing.offsetY : 0);
  const flipX = Boolean(framing.flipX);

  const frameBoxClass =
    viewport === 'comms'
      ? 'w-28 h-28'
      : viewport === 'ccg'
      ? 'w-32 h-44'
      : 'w-full max-w-[260px] h-40';

  return (
    <div
      className={cn(
        'relative flex flex-col gap-2.5 rounded-none bg-[var(--spa-surface-bulkhead)] p-3',
        className
      )}
    >
      <span aria-hidden="true" className="spa-inlet-chrome spa-inlet-chrome-compact" />

      {/* Top Switcher & Quick Presets */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
        <TacticalSegmentedControl
          value={viewport}
          onValueChange={setViewport}
          options={VIEWPORT_OPTIONS}
          accent="cyan"
          size="sm"
          ariaLabel="Framing Preview Viewport"
        />

        <div className="flex flex-wrap items-center gap-1">
          {PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              disabled={disabled}
              onClick={() =>
                onChange({
                  ...preset.framing,
                  flipX: preset.label === 'RESET' ? false : flipX,
                })
              }
              className="relative isolate h-6 px-2 rounded-none border-0 bg-transparent font-mono text-[9px] font-bold uppercase text-[#f4f5f0] [text-shadow:0_1px_2px_rgba(0,0,0,0.92)] hover:text-[var(--spa-amber-hot)] spa-snap cursor-pointer disabled:opacity-40"
            >
              <SkinChrome
                slot="badge-chip"
                size="xs"
                tone={preset.label === 'RESET' ? 'amber' : 'none'}
                underlay
              />
              <span className="relative z-10">[{preset.label}]</span>
            </button>
          ))}
        </div>
      </div>

      {/* Live Cropped Viewport Stage */}
      <div className="relative z-10 flex items-center justify-center p-3 rounded-none border border-[var(--spa-border-dim)] bg-[var(--spa-bg-obsidian)] spa-microgrid">
        <div
          className={cn(
            'relative overflow-hidden rounded-none border-2 border-[var(--spa-cyan)] bg-[#08090e] flex items-center justify-center shadow-[3px_3px_0px_#000000]',
            frameBoxClass
          )}
        >
          {resolvedUrl ? (
            <img
              src={resolvedUrl}
              alt={alt}
              draggable={false}
              style={{
                transform: `translate(${offsetX}%, ${offsetY}%) scale(${scalePct / 100})${
                  flipX ? ' scaleX(-1)' : ''
                }`,
              }}
              className="w-full h-full object-contain select-none pointer-events-none"
            />
          ) : (
            <span className="font-mono text-[9px] font-bold uppercase text-[var(--spa-text-muted)] text-center px-2">
              NO SPRITE
            </span>
          )}
          <span className="pointer-events-none absolute bottom-1 right-1 px-1 bg-[#06070a]/85 border border-[var(--spa-border-dim)] font-mono text-[8px] font-bold uppercase text-[var(--spa-cyan)] spa-tabular">
            {scalePct}% · {offsetX},{offsetY}
          </span>
        </div>
      </div>

      {/* 3 Sliders + Flip X Rocker */}
      <div className="relative z-10 grid grid-cols-1 gap-2">
        <TacticalSliderField
          label="Scale"
          value={scalePct}
          onChange={(pct) =>
            onChange({
              scale: Number((pct / 100).toFixed(2)),
              offsetX,
              offsetY,
              flipX,
            })
          }
          min={50}
          max={300}
          step={5}
          integer
          unit="%"
          accent="cyan"
          locked={disabled}
        />

        <TacticalSliderField
          label="Offset X"
          value={offsetX}
          onChange={(nextX) =>
            onChange({
              scale: scalePct / 100,
              offsetX: nextX,
              offsetY,
              flipX,
            })
          }
          min={-100}
          max={100}
          step={1}
          integer
          unit="%"
          accent="amber"
          locked={disabled}
        />

        <TacticalSliderField
          label="Offset Y"
          value={offsetY}
          onChange={(nextY) =>
            onChange({
              scale: scalePct / 100,
              offsetX,
              offsetY: nextY,
              flipX,
            })
          }
          min={-100}
          max={100}
          step={1}
          integer
          unit="%"
          accent="amber"
          locked={disabled}
        />

        <TacticalSwitchRow
          label="Flip Horizontal (Mirror X)"
          checked={flipX}
          onCheckedChange={(nextFlip) =>
            onChange({
              scale: scalePct / 100,
              offsetX,
              offsetY,
              flipX: nextFlip,
            })
          }
          size="sm"
          accent="cyan"
          onLabel="FLIP"
          offLabel="NORM"
          disabled={disabled}
        />
      </div>
    </div>
  );
};
