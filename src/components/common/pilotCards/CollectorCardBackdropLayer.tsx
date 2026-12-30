// src/components/common/pilotCards/CollectorCardBackdropLayer.tsx
import React, { useId } from 'react';
import type { CardBgPreset } from '@/renderer/webgl2/cosmeticKitLut';
import { cn } from '@/lib/utils';
import { collectorCardRgba as rgba } from './collectorCardStyle';

// --- Layer 1: Procedural Backdrop (CSS / Inline SVG) ---

export const CollectorCardBackdropLayer: React.FC<{
  preset: CardBgPreset;
  hex1: string;
  hex2: string;
  className?: string;
}> = React.memo(({ preset, hex1, hex2, className }) => {
  const uid = useId().replace(/:/g, '');

  return (
    <div className={cn('absolute inset-0 overflow-hidden pointer-events-none', className)}>
      {preset === 'nebula' && (
        <div
          className="absolute inset-0"
          style={{
            background: [
              `radial-gradient(ellipse 85% 65% at 24% 24%, ${rgba(hex1, 0.56)} 0%, transparent 65%)`,
              `radial-gradient(ellipse 75% 70% at 82% 74%, ${rgba(hex2, 0.62)} 0%, transparent 68%)`,
              `radial-gradient(circle at 55% 42%, ${rgba(hex1, 0.22)} 0%, rgba(5, 8, 17, 0.96) 72%)`,
              '#050811',
            ].join(', '),
          }}
        />
      )}

      {preset === 'starfield' && (
        <>
          <div
            className="absolute inset-0"
            style={{
              background: `linear-gradient(165deg, ${rgba(hex2, 0.55)} 0%, #050811 52%, ${rgba(hex1, 0.35)} 100%)`,
            }}
          />
          <svg
            className="absolute inset-0 w-full h-full opacity-90"
            viewBox="0 0 200 300"
            preserveAspectRatio="xMidYMid slice"
          >
            <defs>
              <radialGradient id={`st-${uid}`} cx="50%" cy="35%" r="60%">
                <stop offset="0%" stopColor={hex1} stopOpacity="0.32" />
                <stop offset="100%" stopColor="#050811" stopOpacity="0" />
              </radialGradient>
            </defs>
            <rect width="200" height="300" fill={`url(#st-${uid})`} />
            {[
              [22, 34, 1.4], [58, 18, 0.9], [140, 28, 1.6], [178, 54, 1.1],
              [36, 92, 0.8], [92, 66, 1.8], [162, 110, 0.9], [18, 148, 1.2],
              [74, 138, 0.9], [126, 96, 1.3], [186, 164, 1.5], [48, 198, 1.1],
              [112, 178, 0.8], [154, 212, 1.4], [28, 256, 1.0], [88, 242, 1.6],
              [172, 268, 1.2], [134, 276, 0.9], [64, 284, 1.1], [15, 72, 0.7],
            ].map(([cx, cy, r], idx) => (
              <circle
                key={idx}
                cx={cx}
                cy={cy}
                r={r}
                fill={idx % 3 === 0 ? hex1 : '#f8fafc'}
                opacity={0.45 + ((idx * 17) % 55) / 100}
              />
            ))}
          </svg>
        </>
      )}

      {preset === 'hex_grid' && (
        <>
          <div
            className="absolute inset-0"
            style={{
              background: `radial-gradient(circle at 50% 35%, ${rgba(hex1, 0.34)} 0%, ${rgba(hex2, 0.65)} 60%, #050811 100%)`,
            }}
          />
          <svg className="absolute inset-0 w-full h-full opacity-55" width="100%" height="100%">
            <defs>
              <pattern
                id={`hx-${uid}`}
                width="28"
                height="24.25"
                patternUnits="userSpaceOnUse"
              >
                <polygon
                  points="14,1 27,7 27,17.25 14,23.25 1,17.25 1,7"
                  fill="none"
                  stroke={hex1}
                  strokeWidth="0.9"
                  strokeOpacity="0.58"
                />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill={`url(#hx-${uid})`} />
          </svg>
        </>
      )}

      {preset === 'sunburst' && (
        <div
          className="absolute inset-0"
          style={{
            background: [
              `radial-gradient(circle at 50% 36%, ${rgba(hex1, 0.62)} 0%, transparent 56%)`,
              `repeating-conic-gradient(from 0deg at 50% 36%, ${rgba(hex1, 0.26)} 0deg 10deg, ${rgba(hex2, 0.32)} 10deg 20deg)`,
              '#050811',
            ].join(', '),
          }}
        />
      )}

      {preset === 'vortex' && (
        <>
          <div
            className="absolute inset-0"
            style={{
              background: [
                `conic-gradient(from 40deg at 50% 42%, ${rgba(hex1, 0.45)}, ${rgba(hex2, 0.65)}, ${rgba(hex1, 0.2)}, #050811, ${rgba(hex1, 0.45)})`,
                `radial-gradient(circle at 50% 42%, ${rgba(hex1, 0.55)} 0%, rgba(5, 8, 17, 0.92) 74%)`,
              ].join(', '),
            }}
          />
          <svg
            className="absolute inset-0 w-full h-full opacity-45"
            viewBox="0 0 200 300"
            preserveAspectRatio="xMidYMid slice"
          >
            {[28, 52, 78, 108, 142].map((rad, i) => (
              <circle
                key={rad}
                cx="100"
                cy="126"
                r={rad}
                fill="none"
                stroke={i % 2 === 0 ? hex1 : hex2}
                strokeWidth="1.2"
                strokeDasharray={i % 2 === 0 ? '14 8' : '6 10'}
              />
            ))}
          </svg>
        </>
      )}

      {preset === 'alloy' && (
        <div
          className="absolute inset-0"
          style={{
            background: [
              `repeating-linear-gradient(135deg, ${rgba(hex1, 0.14)} 0px, ${rgba(hex1, 0.14)} 2px, transparent 2px, transparent 7px)`,
              `linear-gradient(155deg, ${rgba(hex2, 0.85)} 0%, #0b1120 46%, ${rgba(hex1, 0.42)} 100%)`,
            ].join(', '),
          }}
        />
      )}

      {preset === 'warp_tunnel' && (
        <>
          <div
            className="absolute inset-0"
            style={{
              background: `radial-gradient(circle at 50% 42%, ${rgba(hex1, 0.45)} 0%, ${rgba(hex2, 0.72)} 45%, #040711 100%)`,
            }}
          />
          <svg className="absolute inset-0 w-full h-full opacity-65" viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice">
            {Array.from({ length: 24 }).map((_, i) => {
              const a = (i / 24) * Math.PI * 2;
              const x1 = 100 + Math.cos(a) * (16 + (i % 3) * 8);
              const y1 = 126 + Math.sin(a) * (16 + (i % 3) * 8);
              const x2 = 100 + Math.cos(a) * 190;
              const y2 = 126 + Math.sin(a) * 210;
              return (
                <line
                  key={i}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={i % 2 === 0 ? hex1 : '#e2e8f0'}
                  strokeWidth={i % 3 === 0 ? '1.6' : '0.8'}
                  strokeOpacity={i % 3 === 0 ? 0.65 : 0.35}
                />
              );
            })}
          </svg>
        </>
      )}

      {preset === 'circuit_grid' && (
        <>
          <div
            className="absolute inset-0"
            style={{
              background: `linear-gradient(160deg, ${rgba(hex2, 0.82)} 0%, #050a14 55%, ${rgba(hex1, 0.35)} 100%)`,
            }}
          />
          <svg className="absolute inset-0 w-full h-full opacity-60" viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice">
            <g fill="none" stroke={hex1} strokeWidth="1.15" strokeOpacity="0.68">
              <path d="M18 0 V68 L44 94 V162 L24 182 V300" />
              <path d="M62 0 V42 L94 74 H146 L172 100 V192" />
              <path d="M134 0 V52 L112 74 V142 L148 178 V252 L124 276 V300" />
              <path d="M184 0 V82 L156 110 V218 L182 244 V300" />
              <path d="M0 128 H36 L60 152 H102" />
              <path d="M200 210 H164 L138 236 H74 L48 262 H0" />
            </g>
            {[
              [44, 94], [94, 74], [146, 74], [112, 142], [148, 178],
              [60, 152], [102, 152], [74, 236], [172, 192], [24, 182],
            ].map(([cx, cy], idx) => (
              <circle
                key={idx}
                cx={cx}
                cy={cy}
                r="2.6"
                fill="#050a14"
                stroke={idx % 2 === 0 ? hex1 : '#f8fafc'}
                strokeWidth="1.2"
              />
            ))}
          </svg>
        </>
      )}

      {preset === 'solar_eclipse' && (
        <div
          className="absolute inset-0"
          style={{
            background: [
              `radial-gradient(circle at 50% 34%, #03050b 0%, #03050b 21%, ${rgba(hex1, 0.92)} 23.5%, ${rgba(hex1, 0.36)} 32%, ${rgba(hex2, 0.45)} 56%, #050811 88%)`,
              `radial-gradient(ellipse 95% 24% at 50% 34%, ${rgba(hex1, 0.48)} 0%, transparent 72%)`,
              '#050811',
            ].join(', '),
          }}
        />
      )}

      {preset === 'shattered_glass' && (
        <>
          <div
            className="absolute inset-0"
            style={{
              background: `linear-gradient(145deg, ${rgba(hex1, 0.36)} 0%, ${rgba(hex2, 0.78)} 52%, #050811 100%)`,
            }}
          />
          <svg className="absolute inset-0 w-full h-full opacity-65" viewBox="0 0 200 300" preserveAspectRatio="none">
            <g stroke={hex1} strokeWidth="0.9" strokeOpacity="0.6">
              <polygon points="0,0 84,0 56,78 0,58" fill={rgba(hex1, 0.16)} />
              <polygon points="84,0 162,0 124,92 56,78" fill={rgba(hex2, 0.24)} />
              <polygon points="162,0 200,0 200,98 124,92" fill={rgba(hex1, 0.12)} />
              <polygon points="0,58 56,78 96,154 0,172" fill={rgba(hex2, 0.2)} />
              <polygon points="56,78 124,92 152,188 96,154" fill={rgba(hex1, 0.22)} />
              <polygon points="124,92 200,98 200,214 152,188" fill={rgba(hex2, 0.18)} />
              <polygon points="0,172 96,154 68,248 0,300" fill={rgba(hex1, 0.14)} />
              <polygon points="96,154 152,188 134,300 68,248" fill={rgba(hex2, 0.28)} />
              <polygon points="152,188 200,214 200,300 134,300" fill={rgba(hex1, 0.18)} />
            </g>
          </svg>
        </>
      )}

      {preset === 'blueprint' && (
        <>
          <div
            className="absolute inset-0"
            style={{
              background: `linear-gradient(170deg, ${rgba(hex2, 0.88)} 0%, #071730 58%, #040d1d 100%)`,
            }}
          />
          <svg className="absolute inset-0 w-full h-full opacity-55" viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice">
            <defs>
              <pattern id={`bp-${uid}`} width="20" height="20" patternUnits="userSpaceOnUse">
                <path d="M 20 0 L 0 0 0 20" fill="none" stroke={hex1} strokeWidth="0.6" strokeOpacity="0.45" />
              </pattern>
            </defs>
            <rect width="200" height="300" fill={`url(#bp-${uid})`} />
            <circle cx="100" cy="128" r="64" fill="none" stroke={hex1} strokeWidth="0.9" strokeDasharray="5 4" strokeOpacity="0.7" />
            <circle cx="100" cy="128" r="38" fill="none" stroke={hex1} strokeWidth="0.7" strokeOpacity="0.55" />
            <line x1="16" y1="128" x2="184" y2="128" stroke={hex1} strokeWidth="0.65" strokeOpacity="0.5" />
            <line x1="100" y1="36" x2="100" y2="220" stroke={hex1} strokeWidth="0.65" strokeOpacity="0.5" />
          </svg>
        </>
      )}

      {preset === 'cyber_horizon' && (
        <>
          <div
            className="absolute inset-0"
            style={{
              background: [
                `linear-gradient(180deg, #060816 0%, ${rgba(hex2, 0.72)} 42%, ${rgba(hex1, 0.58)} 56%, #09061a 58%, #050712 100%)`,
              ].join(', '),
            }}
          />
          <svg className="absolute inset-0 w-full h-full opacity-70" viewBox="0 0 200 300" preserveAspectRatio="none">
            <line x1="0" y1="168" x2="200" y2="168" stroke={hex1} strokeWidth="1.6" />
            {[176, 188, 204, 224, 248, 276].map((y) => (
              <line key={y} x1="0" y1={y} x2="200" y2={y} stroke={hex1} strokeWidth="0.8" strokeOpacity="0.55" />
            ))}
            {[-120, -60, -10, 40, 100, 160, 210, 260, 320].map((bx, i) => (
              <line key={i} x1="100" y1="168" x2={bx} y2="300" stroke={hex1} strokeWidth="0.8" strokeOpacity="0.5" />
            ))}
          </svg>
        </>
      )}
    </div>
  );
});
CollectorCardBackdropLayer.displayName = 'CollectorCardBackdropLayer';

