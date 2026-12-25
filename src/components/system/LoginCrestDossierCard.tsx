// src/components/system/LoginCrestDossierCard.tsx
// Bottom-right Wild Card: Faction & Esports Crest Dossier with responsive emblem plates
// and interactive 1-line bottom Intel Strip.
import React, { useEffect, useState } from 'react';
import { Shield } from 'lucide-react';
import {
  LOGIN_FALLBACK_IMAGE_URL,
  type LoginCrestItem,
  type LoginWildCardConfig,
} from '../../services/loginShowcaseService';
import { cn } from '@/lib/utils';
import { TacticalFrame, TelemetryWell } from '@/components/ui/tactical';

export interface LoginCrestDossierCardProps {
  wildCard: LoginWildCardConfig;
  className?: string;
}

export const LoginCrestDossierCard: React.FC<LoginCrestDossierCardProps> = ({
  wildCard,
  className,
}) => {
  const crests = wildCard.crests;
  const [selectedId, setSelectedId] = useState<string>(() => crests[0]?.id ?? '');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [brokenUrls, setBrokenUrls] = useState<Record<string, boolean>>({});
  const [fallbackBroken, setFallbackBroken] = useState(false);

  useEffect(() => {
    setFallbackBroken(false);
  }, [wildCard.fallbackImageUrl]);

  useEffect(() => {
    if (crests.length === 0) return;
    if (!crests.some((c) => c.id === selectedId)) {
      setSelectedId(crests[0].id);
    }
  }, [crests, selectedId]);

  const activeId = hoveredId ?? selectedId;
  const activeCrest: LoginCrestItem | undefined =
    crests.find((c) => c.id === activeId) ?? crests[0];

  const markBroken = (url?: string) => {
    if (!url) return;
    setBrokenUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };

  // Pick a balanced column count so 4 crests look sharp in a single row on 1080p,
  // while 5-8+ crests pack cleanly into 2 rows without vertical overflow.
  const gridColsClass =
    crests.length <= 2
      ? 'grid-cols-2'
      : crests.length === 3
      ? 'grid-cols-2 sm:grid-cols-3'
      : crests.length <= 4
      ? 'grid-cols-2 sm:grid-cols-4'
      : crests.length <= 6
      ? 'grid-cols-2 sm:grid-cols-3'
      : 'grid-cols-2 sm:grid-cols-4';

  const fallbackStageSrc =
    wildCard.fallbackImageUrl && !fallbackBroken
      ? wildCard.fallbackImageUrl
      : LOGIN_FALLBACK_IMAGE_URL;

  if (crests.length === 0) {
    return (
      <TacticalFrame
        variant="bulkhead"
        chamfer="lg"
        accent="amber"
        microgrid
        className={cn('h-full min-h-[220px] lg:min-h-0 shadow-[0_20px_56px_rgba(0,0,0,0.85)]', className)}
        contentClassName="h-full min-h-0 p-0 overflow-hidden"
      >
        <div className="relative h-full w-full min-h-[220px] lg:min-h-0 overflow-hidden bg-[#060b16]">
          <img
            src={fallbackStageSrc}
            alt={wildCard.title || 'Space Pirates Arena'}
            onError={() => {
              if (wildCard.fallbackImageUrl && !fallbackBroken) {
                setFallbackBroken(true);
              }
            }}
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#04070f]/80 via-[#04070f]/15 to-[#04070f]/35" />
          {wildCard.title.trim() && (
            <div className="absolute top-3 left-3.5 z-10 inline-flex items-center gap-2 px-2.5 py-1 bg-[#050912]/80 border border-[var(--spa-border-amber)]">
              <Shield className="size-3.5 shrink-0 text-[var(--spa-amber-hot)]" />
              <span className="font-display text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--spa-text-primary)]">
                {wildCard.title}
              </span>
            </div>
          )}
        </div>
      </TacticalFrame>
    );
  }

  return (
    <TacticalFrame
      variant="bulkhead"
      chamfer="lg"
      accent="amber"
      microgrid
      className={cn('h-full shadow-[0_20px_56px_rgba(0,0,0,0.85)]', className)}
      contentClassName="h-full min-h-0 p-4 sm:p-5 flex flex-col gap-3"
    >
      {/* Editorial Header */}
      <div className="shrink-0 flex items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Shield className="size-4 shrink-0 text-[var(--spa-amber-hot)]" />
          <h2 className="font-display text-xs sm:text-sm font-extrabold uppercase tracking-[0.14em] text-[var(--spa-text-primary)] truncate">
            {wildCard.title || 'FACTION & SQUAD CRESTS'}
          </h2>
        </div>
        <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--spa-text-secondary)]">
          Shield Projections · {crests.length}
        </span>
      </div>

      {/* Emblem Plates Grid */}
      <div
        className={cn(
          'flex-1 min-h-0 grid gap-2.5 auto-rows-fr overflow-y-auto lg:overflow-hidden pr-0.5',
          gridColsClass
        )}
      >
        {crests.map((crest) => {
          const isActive = activeCrest?.id === crest.id;
          const accent = crest.accentColor || '#38bdf8';
          const hasValidImage = Boolean(crest.imageUrl && !brokenUrls[crest.imageUrl]);

          return (
            <button
              key={crest.id}
              type="button"
              onClick={() => setSelectedId(crest.id)}
              onMouseEnter={() => setHoveredId(crest.id)}
              onMouseLeave={() => setHoveredId(null)}
              onFocus={() => setHoveredId(crest.id)}
              onBlur={() => setHoveredId(null)}
              style={{
                borderColor: isActive ? accent : undefined,
                boxShadow: isActive ? `0 0 18px ${accent}33, inset 0 0 18px ${accent}18` : undefined,
              }}
              className={cn(
                'group relative flex flex-col items-center justify-between gap-1.5 p-2.5 sm:p-3 spa-chamfer-sm border spa-snap cursor-pointer min-h-[104px] lg:min-h-0 bg-[#070c18]/90 text-center overflow-hidden',
                !isActive && 'border-[var(--spa-border-dim)] hover:bg-[#0d1527]'
              )}
            >
              {/* Top Accent Hairline */}
              <span
                aria-hidden="true"
                style={{ backgroundColor: accent }}
                className={cn(
                  'pointer-events-none absolute top-0 inset-x-0 h-[2px] transition-opacity duration-100',
                  isActive ? 'opacity-100' : 'opacity-35 group-hover:opacity-75'
                )}
              />

              {/* Crest Emblem or Styled Code Badge Fallback */}
              <div className="flex-1 min-h-0 w-full flex items-center justify-center py-1">
                {hasValidImage ? (
                  <img
                    src={crest.imageUrl}
                    alt={`${crest.name} (${crest.code}) crest`}
                    onError={() => markBroken(crest.imageUrl)}
                    className="max-h-14 sm:max-h-20 lg:max-h-[76px] max-w-[88%] object-contain drop-shadow-[0_4px_12px_rgba(0,0,0,0.75)]"
                  />
                ) : (
                  <div
                    style={{
                      borderColor: `${accent}88`,
                      backgroundColor: `${accent}16`,
                      color: accent,
                    }}
                    className="size-12 sm:size-14 lg:size-[58px] spa-chamfer-sm border-2 flex flex-col items-center justify-center font-display font-black tracking-[0.14em] text-sm sm:text-base shadow-inner"
                  >
                    <span>{crest.code}</span>
                  </div>
                )}
              </div>

              {/* Code + Name Plate */}
              <div className="w-full min-w-0 flex flex-col items-center">
                <span
                  style={{ color: isActive ? accent : undefined }}
                  className={cn(
                    'font-mono text-[10px] font-bold uppercase tracking-[0.18em] leading-none',
                    !isActive && 'text-[var(--spa-text-secondary)]'
                  )}
                >
                  {crest.code}
                </span>
                <span className="font-display text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--spa-text-primary)] truncate w-full mt-1">
                  {crest.name}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Interactive 1-Line Intel Strip */}
      {activeCrest && (
        <TelemetryWell
          compact
          className="shrink-0"
          contentClassName="px-3 py-2 flex items-center gap-2.5 text-[11px] font-mono min-w-0"
        >
          <span
            aria-hidden="true"
            style={{ backgroundColor: activeCrest.accentColor || '#38bdf8' }}
            className="w-1 h-4 shrink-0"
          />
          <span
            style={{ color: activeCrest.accentColor || '#38bdf8' }}
            className="font-bold uppercase tracking-[0.14em] shrink-0"
          >
            [{activeCrest.code}]
          </span>
          <span className="font-display text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--spa-text-primary)] shrink-0">
            {activeCrest.name}
          </span>
          {activeCrest.caption.trim() && (
            <>
              <span className="text-[var(--spa-text-muted)] shrink-0">//</span>
              <span className="text-[var(--spa-text-secondary)] truncate">
                {activeCrest.caption}
              </span>
            </>
          )}
        </TelemetryWell>
      )}
    </TacticalFrame>
  );
};
