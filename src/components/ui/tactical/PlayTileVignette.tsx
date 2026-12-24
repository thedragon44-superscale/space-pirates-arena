// src/components/ui/tactical/PlayTileVignette.tsx
// Live-engine visual vignettes for the Cockpit PLAY Hub cards using actual unit sprites
// from the PostgreSQL unit roster (with graceful slug fallbacks) + pure CSS/SVG VFX.
// Zero extra WebGL contexts. Zero backdrop-filter.
import React, { useMemo } from 'react';
import { cn } from '@/lib/utils';
import { useUnitTemplates } from '@/hooks/useUnitTemplates';
import { getUnitDisplayRotationDeg, getUnitSpriteAssetUrl } from './UnitSpriteShowcase';

export type PlayTileVignetteVariant = 'arena' | 'campaign' | 'mapstudio';

export interface PlayTileVignetteProps {
  variant: PlayTileVignetteVariant;
  /** Optional variant override (e.g. 'amber' for Public PvP Arena tile). */
  accent?: 'cyan' | 'amber' | 'emerald';
  className?: string;
}

function pickRosterSlug(
  templateKeys: ReadonlySet<string>,
  preferredOrder: readonly string[]
): string {
  for (const slug of preferredOrder) {
    if (templateKeys.has(slug) && getUnitSpriteAssetUrl(slug)) {
      return slug;
    }
  }
  for (const slug of preferredOrder) {
    if (getUnitSpriteAssetUrl(slug)) {
      return slug;
    }
  }
  return 'flagship';
}

export const PlayTileVignette: React.FC<PlayTileVignetteProps> = ({
  variant,
  accent,
  className,
}) => {
  const { templates } = useUnitTemplates();

  const resolvedSprites = useMemo(() => {
    const keys = new Set(Object.keys(templates));
    return {
      flagship: pickRosterSlug(keys, ['flagship', 'battalion_command_ship', 'warp_frigate']),
      interceptor: pickRosterSlug(keys, ['viper_interceptor', 'ion_interceptor', 'recon_probe']),
      corvette: pickRosterSlug(keys, ['lancer_corvette', 'plasma_skimmer', 'assault_gunship']),
      opposingLead: pickRosterSlug(keys, ['assault_frigate', 'assault_gunship', 'warp_frigate']),
      opposingHeavy: pickRosterSlug(keys, ['plasma_destroyer', 'plasma_skimmer', 'torpedo_bomber']),
      lightScale: pickRosterSlug(keys, ['viper_interceptor', 'recon_probe']),
      midScale: pickRosterSlug(keys, ['lancer_corvette', 'assault_gunship']),
      heavyScale: pickRosterSlug(keys, ['flagship', 'warp_frigate']),
    };
  }, [templates]);

  const effectiveAccent = accent ?? (variant === 'campaign' ? 'amber' : 'cyan');
  const accentHex =
    effectiveAccent === 'amber'
      ? '#ff9d00'
      : effectiveAccent === 'emerald'
      ? '#10e898'
      : '#00e5ff';

  const renderShip = (
    slug: string,
    facingDeg: number,
    imgClassName: string
  ) => {
    const url = getUnitSpriteAssetUrl(slug);
    if (!url) return null;
    const rot = getUnitDisplayRotationDeg(slug, facingDeg);
    return (
      <img
        src={url}
        alt=""
        aria-hidden="true"
        draggable={false}
        style={{ transform: `rotate(${rot}deg)` }}
        className={cn(
          'pointer-events-none select-none object-contain drop-shadow-[0_4px_12px_rgba(0,0,0,0.85)]',
          imgClassName
        )}
      />
    );
  };

  return (
    <div
      aria-hidden="true"
      className={cn(
        'relative w-full h-full overflow-hidden bg-[#050811] select-none pointer-events-none',
        className
      )}
    >
      {variant === 'arena' && (
        <>
          {/* Tactical sector microgrid + radial combat flash */}
          <div
            className="absolute inset-0 spa-microgrid opacity-80"
            style={{
              backgroundImage: [
                `radial-gradient(circle at 24% 38%, ${effectiveAccent === 'amber' ? 'rgba(255,157,0,0.18)' : 'rgba(0,229,255,0.18)'} 0%, transparent 52%)`,
                'radial-gradient(circle at 78% 36%, rgba(255,42,133,0.16) 0%, transparent 50%)',
                'linear-gradient(rgba(0,229,255,0.045) 1px, transparent 1px)',
                'linear-gradient(90deg, rgba(0,229,255,0.045) 1px, transparent 1px)',
              ].join(', '),
              backgroundSize: '100% 100%, 100% 100%, 18px 18px, 18px 18px',
            }}
          />

          {/* SVG Laser Tracers, Exhaust Trails & Hex-Shield Impact Arc */}
          <svg
            viewBox="0 0 320 150"
            preserveAspectRatio="xMidYMid slice"
            className="absolute inset-0 w-full h-full"
          >
            <defs>
              <linearGradient id={`spa-laser-c-${effectiveAccent}`} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor={accentHex} stopOpacity="0" />
                <stop offset="65%" stopColor={accentHex} stopOpacity="0.95" />
                <stop offset="100%" stopColor="#ffffff" stopOpacity="1" />
              </linearGradient>
              <linearGradient id="spa-laser-m" x1="100%" y1="0%" x2="0%" y2="0%">
                <stop offset="0%" stopColor="#ff9d00" stopOpacity="0" />
                <stop offset="70%" stopColor="#ff3b5c" stopOpacity="0.9" />
                <stop offset="100%" stopColor="#ffe1a6" stopOpacity="1" />
              </linearGradient>
              <linearGradient id="spa-thruster" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor={accentHex} stopOpacity="0" />
                <stop offset="100%" stopColor={accentHex} stopOpacity="0.55" />
              </linearGradient>
            </defs>

            {/* Thruster exhaust ribbons */}
            <path d="M 12 72 L 62 62" stroke="url(#spa-thruster)" strokeWidth="4" strokeLinecap="round" />
            <path d="M 28 36 L 78 34" stroke="url(#spa-thruster)" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M 32 96 L 88 88" stroke="url(#spa-thruster)" strokeWidth="2.4" strokeLinecap="round" />

            {/* Cyan / Amber laser tracers firing right */}
            <line
              x1="102"
              y1="52"
              x2="196"
              y2="46"
              stroke={`url(#spa-laser-c-${effectiveAccent})`}
              strokeWidth="2"
              strokeDasharray="24 14"
              className="motion-safe:animate-pulse"
            />
            <line
              x1="112"
              y1="78"
              x2="212"
              y2="68"
              stroke={`url(#spa-laser-c-${effectiveAccent})`}
              strokeWidth="1.5"
              strokeDasharray="18 16"
            />

            {/* Opposing amber/crimson return salvo firing left */}
            <line
              x1="230"
              y1="40"
              x2="146"
              y2="54"
              stroke="url(#spa-laser-m)"
              strokeWidth="1.8"
              strokeDasharray="20 14"
            />
            <line
              x1="238"
              y1="78"
              x2="164"
              y2="72"
              stroke="url(#spa-laser-m)"
              strokeWidth="1.4"
              strokeDasharray="14 18"
            />

            {/* Pulsing Hex-Shield Impact Arc */}
            <g className="motion-safe:animate-pulse" opacity="0.85">
              <path
                d="M 196 32 A 28 28 0 0 0 196 84"
                fill="none"
                stroke={accentHex}
                strokeWidth="2"
              />
              <polygon
                points="192,48 198,44 204,48 204,55 198,59 192,55"
                fill="rgba(0,229,255,0.2)"
                stroke={accentHex}
                strokeWidth="1"
              />
              <circle cx="195" cy="52" r="3.5" fill="#ffffff" opacity="0.9" />
            </g>
          </svg>

          {/* Left Friendly Formation */}
          {renderShip(
            resolvedSprites.flagship,
            -12,
            'absolute left-4 top-5 w-16 h-16 opacity-95'
          )}
          {renderShip(
            resolvedSprites.interceptor,
            -8,
            'absolute left-[31%] top-2.5 w-8 h-8 opacity-90'
          )}
          {renderShip(
            resolvedSprites.corvette,
            -14,
            'absolute left-[26%] top-[48%] w-10 h-10 opacity-90'
          )}

          {/* Right Opposing Formation */}
          {renderShip(
            resolvedSprites.opposingLead,
            168,
            'absolute right-6 top-3 w-12 h-12 opacity-90'
          )}
          {renderShip(
            resolvedSprites.opposingHeavy,
            174,
            'absolute right-11 top-[44%] w-11 h-11 opacity-85'
          )}
        </>
      )}

      {variant === 'campaign' && (
        <>
          {/* Deep-space nebula wash */}
          <div
            className="absolute inset-0"
            style={{
              backgroundImage: [
                'radial-gradient(ellipse 65% 58% at 76% 32%, rgba(255,157,0,0.2) 0%, transparent 65%)',
                'radial-gradient(ellipse 60% 55% at 22% 52%, rgba(0,229,255,0.16) 0%, transparent 65%)',
                'radial-gradient(circle at 52% 24%, rgba(255,42,133,0.12) 0%, transparent 45%)',
              ].join(', '),
            }}
          />

          {/* Orbital Waypoint Vector Trajectory (OP-01 -> OP-05) */}
          <svg
            viewBox="0 0 320 150"
            preserveAspectRatio="xMidYMid slice"
            className="absolute inset-0 w-full h-full"
          >
            {/* Dashed campaign vector arc */}
            <path
              d="M 46 84 Q 112 36, 168 58 T 286 38"
              fill="none"
              stroke="rgba(255,183,0,0.58)"
              strokeWidth="1.5"
              strokeDasharray="5 4"
            />
            <path
              d="M 46 84 Q 112 36, 168 58 T 286 38"
              fill="none"
              stroke="rgba(0,229,255,0.22)"
              strokeWidth="4"
            />

            {[
              { x: 96, y: 54, label: 'OP-01', cleared: true },
              { x: 146, y: 53, label: 'OP-02', cleared: true },
              { x: 196, y: 56, label: 'OP-03', cleared: false },
              { x: 244, y: 47, label: 'OP-04', cleared: false },
              { x: 286, y: 38, label: 'OP-05', cleared: false },
            ].map((wp) => (
              <g key={wp.label}>
                <circle
                  cx={wp.x}
                  cy={wp.y}
                  r={wp.cleared ? 5.5 : 4.5}
                  fill={wp.cleared ? 'rgba(16,232,152,0.22)' : 'rgba(255,157,0,0.18)'}
                  stroke={wp.cleared ? '#10e898' : '#ffb700'}
                  strokeWidth="1.2"
                />
                <circle
                  cx={wp.x}
                  cy={wp.y}
                  r="2"
                  fill={wp.cleared ? '#10e898' : '#ffb700'}
                />
                <text
                  x={wp.x}
                  y={wp.y - 9}
                  textAnchor="middle"
                  fill={wp.cleared ? '#a7f3d0' : '#ffe1a6'}
                  fontSize="7"
                  fontFamily="monospace"
                  fontWeight="700"
                >
                  {wp.label}
                </text>
              </g>
            ))}
          </svg>

          {/* Lead Flagship + Escort Wing advancing toward OP-01 */}
          {renderShip(
            resolvedSprites.flagship,
            -22,
            'absolute left-4 top-8 w-16 h-16 opacity-95'
          )}
          {renderShip(
            resolvedSprites.interceptor,
            -20,
            'absolute left-[22%] top-4 w-8 h-8 opacity-85'
          )}
          {renderShip(
            resolvedSprites.corvette,
            -18,
            'absolute left-[18%] top-[54%] w-9 h-9 opacity-85'
          )}
        </>
      )}

      {variant === 'mapstudio' && (
        <>
          {/* Holographic Cyan Blueprint Wireframe Grid */}
          <div
            className="absolute inset-0"
            style={{
              backgroundImage: [
                'radial-gradient(circle at 64% 40%, rgba(0,229,255,0.16) 0%, transparent 56%)',
                'linear-gradient(rgba(0,229,255,0.08) 1px, transparent 1px)',
                'linear-gradient(90deg, rgba(0,229,255,0.08) 1px, transparent 1px)',
              ].join(', '),
              backgroundSize: '100% 100%, 16px 16px, 16px 16px',
            }}
          />

          {/* Procedural Asteroid/Orbit Ring Wireframes & Dashed Gravity Field Radii */}
          <svg
            viewBox="0 0 320 150"
            preserveAspectRatio="xMidYMid slice"
            className="absolute inset-0 w-full h-full"
          >
            {/* Gravity field radius circles */}
            <circle
              cx="212"
              cy="58"
              r="52"
              fill="rgba(0,229,255,0.04)"
              stroke="rgba(0,229,255,0.34)"
              strokeWidth="1"
              strokeDasharray="4 4"
            />
            <circle
              cx="212"
              cy="58"
              r="30"
              fill="none"
              stroke="rgba(255,157,0,0.42)"
              strokeWidth="1"
              strokeDasharray="3 3"
            />

            {/* Procedural wireframe planetoid core */}
            <polygon
              points="212,41 226,48 228,64 216,74 198,69 196,52"
              fill="rgba(0,229,255,0.12)"
              stroke="#00e5ff"
              strokeWidth="1.2"
            />
            {/* Orbiting moon node */}
            <circle cx="242" cy="48" r="5" fill="rgba(255,183,0,0.22)" stroke="#ffb700" strokeWidth="1" />
            <line x1="212" y1="58" x2="242" y2="48" stroke="rgba(255,183,0,0.45)" strokeWidth="0.9" strokeDasharray="2 2" />

            {/* Secondary asteroid belt wireframe */}
            <polygon
              points="96,34 109,30 116,42 106,50 92,46"
              fill="rgba(0,229,255,0.09)"
              stroke="rgba(0,229,255,0.55)"
              strokeWidth="1"
            />
            <line x1="0" y1="58" x2="320" y2="58" stroke="rgba(0,229,255,0.12)" strokeWidth="0.8" />
            <line x1="212" y1="0" x2="212" y2="150" stroke="rgba(0,229,255,0.12)" strokeWidth="0.8" />

            {/* 1W / 3W / 5W Scale Reference Labels */}
            <text x="26" y="30" fill="#67e8f9" fontSize="7" fontFamily="monospace" opacity="0.85">
              1W
            </text>
            <text x="64" y="30" fill="#67e8f9" fontSize="7" fontFamily="monospace" opacity="0.85">
              3W
            </text>
            <text x="114" y="30" fill="#67e8f9" fontSize="7" fontFamily="monospace" opacity="0.85">
              5W
            </text>
          </svg>

          {/* 1W / 3W / 5W Ship Scale-Ghost Silhouettes */}
          {renderShip(
            resolvedSprites.lightScale,
            -90,
            'absolute left-4 top-8 w-6 h-6 opacity-50 brightness-150 saturate-50'
          )}
          {renderShip(
            resolvedSprites.midScale,
            -90,
            'absolute left-12 top-7 w-9 h-9 opacity-45 brightness-150 saturate-50'
          )}
          {renderShip(
            resolvedSprites.heavyScale,
            -90,
            'absolute left-[96px] top-6 w-12 h-12 opacity-40 brightness-150 saturate-50'
          )}
        </>
      )}

      {/* Legibility Guard: Bottom-third dark gradient scrim so Orbitron titles & chips stay razor-sharp */}
      <div
        className="absolute inset-0 bg-gradient-to-t from-[#05070d] via-[#05070d]/70 to-transparent"
      />
    </div>
  );
};
