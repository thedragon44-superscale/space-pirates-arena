// src/components/admin/ui/TacticalAudioStrip.tsx
// Broadcast Deck audio audition strip wired to singleton useAdminAudioStore.
// True Play/Pause (preserves playback position), dedicated Stop, 20Hz seek scrubber,
// tabular 0:04.2 / 0:18.5 readout, CLEAN | RADIO filter toggle, and volume/mute.
import React from 'react';
import { Slider as SliderPrimitive } from '@base-ui/react/slider';
import { Pause, Play, Radio, Square, Volume2, VolumeX } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SkinChrome } from '@/components/ui/tactical/SkinChrome';
import { useAdminAudioStore } from '@/stores/useAdminAudioStore';

function formatAudioClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00.0';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  const wholeSecs = Math.floor(secs);
  const tenths = Math.floor((secs - wholeSecs) * 10);
  return `${mins}:${String(wholeSecs).padStart(2, '0')}.${tenths}`;
}

export interface TacticalAudioStripProps {
  src: string | null | undefined;
  label?: string;
  compact?: boolean;
  showRadioToggle?: boolean;
  showVolume?: boolean;
  defaultRadioFilter?: boolean;
  className?: string;
}

export const TacticalAudioStrip: React.FC<TacticalAudioStripProps> = ({
  src,
  label,
  compact = false,
  showRadioToggle = true,
  showVolume = true,
  defaultRadioFilter,
  className,
}) => {
  const {
    activeSrc,
    isPlaying,
    currentTime,
    duration,
    radioFilter,
    volume,
    muted,
    error,
    togglePlay,
    stop,
    seek,
    setRadioFilter,
    setVolume,
    toggleMute,
  } = useAdminAudioStore();

  const normalizedSrc = src?.trim() || '';
  const hasSrc = normalizedSrc.length > 0;
  const isCurrent = hasSrc && activeSrc === normalizedSrc;
  const playingHere = isCurrent && isPlaying;
  const displayCurrent = isCurrent ? currentTime : 0;
  const displayDuration = isCurrent ? duration : 0;

  return (
    <div
      className={cn(
        'relative flex flex-col gap-1.5 rounded-none bg-[var(--spa-surface-well)] p-2.5 spa-snap',
        !hasSrc && 'opacity-50',
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'spa-inlet-chrome spa-inlet-chrome-compact',
          playingHere && 'spa-inlet-tone-cyan'
        )}
      />

      {label && (
        <div className="relative z-10 flex items-center justify-between gap-2 px-1">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--spa-text-secondary)] truncate">
            [{label}]
          </span>
          {isCurrent && error && (
            <span className="font-mono text-[9px] font-bold text-[var(--spa-danger)] truncate">
              {error}
            </span>
          )}
        </div>
      )}

      <div className="relative z-10 flex flex-wrap items-center gap-1.5">
        {/* Play / Pause (never resets position on Pause) */}
        <button
          type="button"
          disabled={!hasSrc}
          aria-label={playingHere ? 'Pause audio' : 'Play audio'}
          onClick={() => {
            if (!hasSrc) return;
            togglePlay(
              normalizedSrc,
              defaultRadioFilter !== undefined && !isCurrent
                ? { radioFilter: defaultRadioFilter }
                : undefined
            );
          }}
          className={cn(
            'relative isolate inline-flex items-center justify-center shrink-0 rounded-none spa-snap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
            compact
              ? cn(
                  'spa-icon-bezel-btn h-7 w-7',
                  playingHere
                    ? 'spa-icon-bezel-active-cyan text-[var(--spa-cyan-hot)]'
                    : 'text-[var(--spa-text-primary)] hover:text-[var(--spa-cyan)]'
                )
              : cn(
                  'h-7 px-3 gap-1 border-0 bg-transparent font-mono text-[10px] uppercase',
                  playingHere
                    ? 'text-[var(--spa-ink-dark)] font-extrabold [text-shadow:none]'
                    : 'text-[#f4f5f0] font-bold [text-shadow:0_1px_2px_rgba(0,0,0,0.95)] hover:text-[var(--spa-cyan-hot)]'
                )
          )}
        >
          {!compact && (
            <SkinChrome
              slot={playingHere ? 'btn-primary' : 'btn-secondary'}
              tone={playingHere ? 'none' : 'cyan'}
              size="xs"
              underlay
            />
          )}
          <span className="relative z-10 inline-flex items-center gap-1">
            {playingHere ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
            {!compact && <span>{playingHere ? 'PAUSE' : 'PLAY'}</span>}
          </span>
        </button>

        {/* Dedicated Stop */}
        <button
          type="button"
          disabled={!isCurrent}
          aria-label="Stop audio"
          title="Stop and reset to 0:00.0"
          onClick={() => stop()}
          className="spa-icon-bezel-btn spa-icon-bezel-hover-danger h-7 w-7 shrink-0 text-[var(--spa-text-secondary)] hover:text-[var(--spa-danger)] disabled:opacity-35 cursor-pointer"
        >
          <Square className="size-3" />
        </button>

        {/* Seekable Broadcast Meter Slider */}
        <div className="flex-1 min-w-[90px] px-1">
          <SliderPrimitive.Root
            value={displayCurrent}
            min={0}
            max={Math.max(0.1, displayDuration)}
            step={0.05}
            disabled={!isCurrent || displayDuration <= 0}
            onValueChange={(raw) => {
              const scalar = Array.isArray(raw) ? Number(raw[0]) : Number(raw);
              if (Number.isFinite(scalar)) seek(scalar);
            }}
            className="w-full"
          >
            <SliderPrimitive.Control className="relative flex w-full touch-none items-center select-none data-disabled:opacity-40">
              <SliderPrimitive.Track className="relative h-3 grow overflow-hidden rounded-none bg-[var(--spa-surface-well)] w-full">
                <SliderPrimitive.Indicator className="relative h-full overflow-hidden">
                  <SkinChrome slot="progress-fill" tone="cyan" className="inset-y-[2px]" />
                </SliderPrimitive.Indicator>
                <SkinChrome slot="slider-track" tone="cyan" className="z-10" />
              </SliderPrimitive.Track>
              <SliderPrimitive.Thumb
                aria-label="Audio playback position"
                className="relative block w-3 h-4.5 shrink-0 cursor-pointer rounded-none border-0 bg-transparent outline-none"
              >
                <SkinChrome slot="slider-thumb" tone="cyan" />
              </SliderPrimitive.Thumb>
            </SliderPrimitive.Control>
          </SliderPrimitive.Root>
        </div>

        {/* Tabular Timecode Readout */}
        <span className="font-mono text-[10px] font-bold text-[var(--spa-text-secondary)] spa-tabular shrink-0 px-1">
          {formatAudioClock(displayCurrent)} / {formatAudioClock(displayDuration)}
        </span>

        {/* CLEAN | RADIO Bandpass Filter Toggle */}
        {showRadioToggle && (
          <button
            type="button"
            aria-pressed={radioFilter}
            title="Toggle tactical radio bandpass filter"
            onClick={() => setRadioFilter(!radioFilter)}
            className={cn(
              'relative isolate inline-flex h-7 items-center gap-1 px-2.5 rounded-none border-0 bg-transparent font-mono text-[9px] uppercase tracking-wider shrink-0 spa-snap cursor-pointer',
              radioFilter
                ? 'text-[var(--spa-ink-dark)] font-extrabold [text-shadow:none]'
                : 'text-[#f4f5f0] font-bold [text-shadow:0_1px_2px_rgba(0,0,0,0.92)] hover:text-white'
            )}
          >
            <SkinChrome
              slot={radioFilter ? 'btn-primary' : 'btn-secondary'}
              size="xs"
              underlay
            />
            <span className="relative z-10 inline-flex items-center gap-1">
              <Radio className="size-3" />
              <span>{radioFilter ? 'RADIO' : 'CLEAN'}</span>
            </span>
          </button>
        )}

        {/* Volume & Mute */}
        {showVolume && (
          <div className="inline-flex items-center gap-1 shrink-0">
            <button
              type="button"
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              onClick={toggleMute}
              className={cn(
                'spa-icon-bezel-btn h-7 w-7 cursor-pointer',
                muted || volume === 0
                  ? 'spa-icon-bezel-active-danger text-[var(--spa-danger)]'
                  : 'text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
              )}
            >
              {muted || volume === 0 ? (
                <VolumeX className="size-3.5" />
              ) : (
                <Volume2 className="size-3.5" />
              )}
            </button>
            {!compact && (
              <div className="w-14">
                <SliderPrimitive.Root
                  value={muted ? 0 : Math.round(volume * 100)}
                  min={0}
                  max={100}
                  step={5}
                  onValueChange={(raw) => {
                    const scalar = Array.isArray(raw) ? Number(raw[0]) : Number(raw);
                    if (Number.isFinite(scalar)) setVolume(scalar / 100);
                  }}
                  className="w-full"
                >
                  <SliderPrimitive.Control className="relative flex w-full touch-none items-center select-none">
                    <SliderPrimitive.Track className="relative h-2.5 grow overflow-hidden rounded-none bg-[var(--spa-bg-obsidian)] w-full">
                      <SliderPrimitive.Indicator className="relative h-full overflow-hidden">
                        <SkinChrome slot="progress-fill" tone="amber" className="inset-y-[2px]" />
                      </SliderPrimitive.Indicator>
                      <SkinChrome slot="slider-track" tone="amber" className="z-10" />
                    </SliderPrimitive.Track>
                    <SliderPrimitive.Thumb
                      aria-label="Audio volume"
                      className="relative block w-2.5 h-3.5 shrink-0 cursor-pointer rounded-none border-0 bg-transparent outline-none"
                    >
                      <SkinChrome slot="slider-thumb" tone="amber" />
                    </SliderPrimitive.Thumb>
                  </SliderPrimitive.Control>
                </SliderPrimitive.Root>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
