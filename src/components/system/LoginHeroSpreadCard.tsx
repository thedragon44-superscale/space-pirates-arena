// src/components/system/LoginHeroSpreadCard.tsx
// Top-row editorial Hero Mechanics Card: 68% Cover Stage + 32% Docked View Switcher Rail.
import React, { useEffect, useState } from 'react';
import { ChevronRight, Layers } from 'lucide-react';
import {
  LOGIN_FALLBACK_IMAGE_URL,
  type LoginHeroSlide,
} from '../../services/loginShowcaseService';
import { cn } from '@/lib/utils';
import { TacticalFrame } from '@/components/ui/tactical';

export interface LoginHeroSpreadCardProps {
  slides: LoginHeroSlide[];
  className?: string;
}

export const LoginHeroSpreadCard: React.FC<LoginHeroSpreadCardProps> = ({
  slides,
  className,
}) => {
  const [activeId, setActiveId] = useState<string>(() => slides[0]?.id ?? '');
  const [brokenImageUrls, setBrokenImageUrls] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (slides.length === 0) return;
    if (!slides.some((s) => s.id === activeId)) {
      setActiveId(slides[0].id);
    }
  }, [slides, activeId]);

  const activeIndex = Math.max(
    0,
    slides.findIndex((s) => s.id === activeId)
  );
  const activeSlide = slides[activeIndex] ?? slides[0];

  if (!activeSlide) return null;

  const showRail = slides.length > 1;
  const resolveSlideSrc = (url?: string): string => {
    if (!url || brokenImageUrls[url]) return LOGIN_FALLBACK_IMAGE_URL;
    return url;
  };

  const markBroken = (url?: string) => {
    if (!url || url === LOGIN_FALLBACK_IMAGE_URL) return;
    setBrokenImageUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };

  const coverSrc = resolveSlideSrc(activeSlide.imageUrl);
  const captionText = activeSlide.caption.trim();
  const kickerText = activeSlide.kicker.trim();

  return (
    <TacticalFrame
      variant="bulkhead"
      chamfer="lg"
      accent="cyan"
      microgrid
      className={cn('h-full min-h-[300px] lg:min-h-0 shadow-[0_20px_56px_rgba(0,0,0,0.85)]', className)}
      contentClassName="h-full min-h-0 p-0 overflow-hidden"
    >
      <div
        className={cn(
          'grid h-full min-h-0',
          showRail
            ? 'grid-cols-1 lg:grid-cols-[minmax(0,68fr)_minmax(0,32fr)]'
            : 'grid-cols-1'
        )}
      >
        {/* Left ~68%: Editorial Cover Stage */}
        <div className="relative min-h-[240px] sm:min-h-[280px] lg:min-h-0 h-full overflow-hidden bg-[#060b16]">
          <img
            key={activeSlide.id}
            src={coverSrc}
            alt={activeSlide.headline || activeSlide.tabLabel}
            onError={() => markBroken(activeSlide.imageUrl)}
            className="absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-150"
          />

          {/* Editorial Scrims */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#04070f]/95 via-[#04070f]/35 to-[#04070f]/25" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#04070f]/75 via-transparent to-transparent" />

          {/* Top-Left Dossier Index Stamp */}
          <div className="absolute top-3 left-3.5 z-10 flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-[#050912]/85 border border-[var(--spa-border-cyan)] text-[10px] font-mono font-bold uppercase tracking-[0.16em] text-[var(--spa-cyan)]">
              <Layers className="size-3 shrink-0" />
              <span>
                {String(activeIndex + 1).padStart(2, '0')} / {String(slides.length).padStart(2, '0')}
              </span>
            </span>
            {activeSlide.subTag.trim() && (
              <span className="hidden sm:inline-block px-2 py-0.5 bg-[#050912]/75 border border-[var(--spa-border-dim)] text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--spa-text-secondary)]">
                {activeSlide.subTag}
              </span>
            )}
          </div>

          {/* Bottom-Left Editorial Kicker + Display Headline + Optional Caption */}
          <div className="absolute inset-x-0 bottom-0 z-10 p-4 sm:p-5 lg:p-6 flex flex-col gap-2">
            {kickerText && (
              <div className="inline-flex self-start -skew-x-12 bg-[var(--spa-amber)] text-[#050811] px-2.5 py-0.5 shadow-[0_2px_12px_rgba(255,157,0,0.35)]">
                <span className="skew-x-12 font-mono text-[10px] sm:text-[11px] font-extrabold uppercase tracking-[0.16em]">
                  {kickerText}
                </span>
              </div>
            )}

            <h1 className="font-display text-xl sm:text-3xl xl:text-[34px] font-black uppercase tracking-[0.06em] leading-[1.06] text-white drop-shadow-[0_2px_16px_rgba(0,0,0,0.9)] max-w-3xl">
              {activeSlide.headline}
            </h1>

            {captionText && (
              <p className="text-xs sm:text-[13px] font-mono text-slate-200/90 leading-snug line-clamp-2 max-w-2xl drop-shadow-[0_1px_8px_rgba(0,0,0,0.9)]">
                {captionText}
              </p>
            )}
          </div>
        </div>

        {/* Right ~32%: Docked View Switcher Rail (Hidden when <= 1 slide) */}
        {showRail && (
          <div className="flex flex-col min-h-0 bg-[#070c18]/95 border-t lg:border-t-0 lg:border-l border-[var(--spa-border-dim)] p-2.5 sm:p-3 gap-2">
            <div className="shrink-0 flex items-center justify-between gap-2 px-1 pb-1 border-b border-[var(--spa-border-dim)]">
              <span className="font-display text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--spa-cyan)]">
                Feature Dossier
              </span>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--spa-text-muted)]">
                Select View
              </span>
            </div>

            <div
              role="tablist"
              aria-label="Featured Mechanics"
              className="flex-1 min-h-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 gap-1.5 auto-rows-fr"
            >
              {slides.map((slide, idx) => {
                const isActive = slide.id === activeSlide.id;
                const thumbSrc = resolveSlideSrc(slide.thumbnailUrl || slide.imageUrl);
                return (
                  <button
                    key={slide.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveId(slide.id)}
                    className={cn(
                      'group relative flex items-center gap-2.5 p-1.5 sm:p-2 text-left spa-chamfer-sm border spa-snap cursor-pointer min-h-[48px] overflow-hidden',
                      isActive
                        ? 'bg-[rgba(0,229,255,0.14)] border-[var(--spa-cyan)] shadow-[inset_3px_0_0_var(--spa-cyan)]'
                        : 'bg-[#0b1222]/85 border-[var(--spa-border-dim)] hover:border-[var(--spa-border-cyan)] hover:bg-[#101a30]'
                    )}
                  >
                    <div className="relative w-12 sm:w-16 h-10 lg:h-full lg:min-h-[38px] lg:max-h-[54px] shrink-0 overflow-hidden border border-white/10 bg-[#050811]">
                      <img
                        src={thumbSrc}
                        alt=""
                        aria-hidden="true"
                        onError={() => markBroken(slide.thumbnailUrl || slide.imageUrl)}
                        className={cn(
                          'w-full h-full object-cover',
                          isActive ? 'opacity-100' : 'opacity-75 group-hover:opacity-95'
                        )}
                      />
                    </div>

                    <div className="min-w-0 flex-1 flex flex-col justify-center">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={cn(
                            'font-mono text-[9px] font-bold shrink-0',
                            isActive ? 'text-[var(--spa-cyan)]' : 'text-[var(--spa-text-muted)]'
                          )}
                        >
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span
                          className={cn(
                            'font-display text-[11px] sm:text-xs font-bold uppercase tracking-[0.09em] truncate',
                            isActive ? 'text-white' : 'text-[var(--spa-text-primary)] group-hover:text-white'
                          )}
                        >
                          {slide.tabLabel}
                        </span>
                      </div>
                      {slide.subTag.trim() && (
                        <span className="font-mono text-[10px] text-[var(--spa-text-secondary)] truncate mt-0.5">
                          {slide.subTag}
                        </span>
                      )}
                    </div>

                    <ChevronRight
                      className={cn(
                        'size-3.5 shrink-0 hidden lg:block',
                        isActive
                          ? 'text-[var(--spa-cyan)]'
                          : 'text-[var(--spa-text-muted)] opacity-50 group-hover:opacity-100'
                      )}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </TacticalFrame>
  );
};
