// src/components/common/pilotCards/CollectorCardOverlayLayer.tsx
import React, { useId } from 'react';
import type { CardOverlayPreset } from '@/renderer/webgl2/cosmeticKitLut';
import { cn } from '@/lib/utils';
import { collectorCardRgba as rgba } from './collectorCardStyle';

// --- Layer 3: Foreground FX Overlay (pointer-events-none, screen / color-dodge) ---

export const CollectorCardOverlayLayer: React.FC<{
  preset: CardOverlayPreset;
  intensity: number;
  accentHex: string;
  hoverPos?: { x: number; y: number };
  className?: string;
}> = React.memo(({ preset, intensity, accentHex, hoverPos, className }) => {
  const uid = useId().replace(/:/g, '');
  if (preset === 'none' || intensity <= 0.01) return null;

  const mx = hoverPos ? Math.round(hoverPos.x * 100) : 50;
  const my = hoverPos ? Math.round(hoverPos.y * 100) : 35;

  return (
    <div
      aria-hidden="true"
      className={cn('absolute inset-0 pointer-events-none overflow-hidden z-[18]', className)}
      style={{
        opacity: Math.max(0.05, Math.min(1, intensity)),
        mixBlendMode:
          preset === 'holo_foil' || preset === 'crackle' || preset === 'prism_sheen'
            ? 'color-dodge'
            : 'screen',
      }}
    >
      {preset === 'holo_foil' && (
        <div
          className="absolute inset-0 transition-opacity duration-150"
          style={{
            background: `linear-gradient(${115 + (mx - 50) * 0.8}deg, transparent 8%, rgba(56,189,248,0.42) 28%, rgba(250,204,21,0.45) 44%, rgba(244,114,182,0.42) 58%, rgba(167,139,250,0.42) 72%, transparent 90%)`,
            backgroundSize: '200% 200%',
            backgroundPosition: `${mx}% ${my}%`,
          }}
        />
      )}

      {preset === 'scanlines' && (
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: `repeating-linear-gradient(0deg, ${rgba(accentHex, 0.24)} 0px, ${rgba(accentHex, 0.24)} 1px, transparent 1px, transparent 4px)`,
          }}
        />
      )}

      {preset === 'embers' && (
        <svg
          className="absolute inset-0 w-full h-full"
          viewBox="0 0 200 300"
          preserveAspectRatio="xMidYMid slice"
        >
          <defs>
            <radialGradient id={`em-${uid}`} cx="50%" cy="92%" r="75%">
              <stop offset="0%" stopColor={accentHex} stopOpacity="0.65" />
              <stop offset="100%" stopColor={accentHex} stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="200" height="300" fill={`url(#em-${uid})`} />
          {[
            [24, 240, 2.2], [44, 196, 1.4], [78, 258, 2.5], [116, 212, 1.8],
            [148, 246, 2.1], [174, 188, 1.6], [62, 146, 1.3], [134, 162, 1.5],
            [94, 118, 1.1], [164, 128, 1.4], [32, 168, 1.7], [182, 266, 2.0],
          ].map(([cx, cy, r], i) => (
            <circle
              key={i}
              cx={cx}
              cy={cy}
              r={r}
              fill={i % 2 === 0 ? '#fef08a' : accentHex}
              opacity={0.75}
            />
          ))}
        </svg>
      )}

      {preset === 'crackle' && (
        <svg
          className="absolute inset-0 w-full h-full"
          viewBox="0 0 200 300"
          preserveAspectRatio="none"
        >
          <path
            d="M12 40 L48 64 L36 96 L74 118 M188 52 L152 86 L168 112 L134 146 M18 220 L58 202 L82 232 L114 214 M184 236 L148 212 L132 248"
            fill="none"
            stroke={accentHex}
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter="drop-shadow(0 0 4px white)"
          />
        </svg>
      )}

      {preset === 'scratched_glass' && (
        <svg
          className="absolute inset-0 w-full h-full"
          viewBox="0 0 200 300"
          preserveAspectRatio="none"
        >
          <g stroke="rgba(241,245,249,0.48)" strokeWidth="0.7" fill="none">
            <line x1="16" y1="22" x2="88" y2="76" />
            <line x1="142" y1="18" x2="184" y2="54" />
            <line x1="22" y1="184" x2="112" y2="146" />
            <line x1="94" y1="268" x2="188" y2="206" />
            <line x1="48" y1="112" x2="72" y2="128" />
          </g>
        </svg>
      )}

      {preset === 'matrix_rain' && (
        <svg className="absolute inset-0 w-full h-full" viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice">
          {[14, 34, 56, 78, 104, 128, 152, 174, 190].map((x, idx) => {
            const top = (idx * 37) % 140;
            const len = 70 + (idx % 3) * 35;
            return (
              <g key={x}>
                <line
                  x1={x}
                  y1={top}
                  x2={x}
                  y2={top + len}
                  stroke={accentHex}
                  strokeWidth="1.4"
                  strokeDasharray="4 3"
                  strokeOpacity="0.65"
                />
                <circle cx={x} cy={top + len} r="1.8" fill="#ffffff" opacity="0.9" />
              </g>
            );
          })}
        </svg>
      )}

      {preset === 'prism_sheen' && (
        <div
          className="absolute inset-0"
          style={{
            background: [
              `linear-gradient(${130 + (mx - 50) * 0.6}deg, transparent 15%, rgba(125,211,252,0.45) 30%, rgba(255,255,255,0.52) 42%, rgba(192,132,252,0.42) 54%, transparent 70%)`,
              `linear-gradient(${48 - (my - 50) * 0.5}deg, transparent 28%, ${rgba(accentHex, 0.35)} 48%, transparent 68%)`,
            ].join(', '),
          }}
        />
      )}

      {preset === 'electric_border' && (
        <svg className="absolute inset-0 w-full h-full" viewBox="0 0 200 300" preserveAspectRatio="none">
          <path
            d="M8 14 L42 6 L78 13 L118 5 L158 12 L192 8 M8 286 L46 294 L88 287 L132 295 L192 288 M7 24 L13 78 L6 134 L12 198 L7 274 M193 24 L187 86 L194 148 L188 212 L193 276"
            fill="none"
            stroke={accentHex}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter="drop-shadow(0 0 4px white)"
          />
        </svg>
      )}

      {preset === 'floating_sparks' && (
        <svg className="absolute inset-0 w-full h-full" viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice">
          {[
            [28, 52, 2.2], [64, 96, 1.4], [148, 44, 2.6], [174, 118, 1.5],
            [42, 168, 2.0], [116, 134, 1.3], [162, 184, 2.3], [88, 224, 1.8],
            [24, 248, 2.1], [138, 256, 1.6], [182, 242, 1.9], [96, 68, 1.5],
          ].map(([cx, cy, r], i) => (
            <g key={i}>
              <circle cx={cx} cy={cy} r={r * 2.2} fill={accentHex} opacity="0.28" />
              <circle cx={cx} cy={cy} r={r * 0.85} fill="#ffffff" opacity="0.88" />
            </g>
          ))}
        </svg>
      )}
    </div>
  );
});
CollectorCardOverlayLayer.displayName = 'CollectorCardOverlayLayer';

