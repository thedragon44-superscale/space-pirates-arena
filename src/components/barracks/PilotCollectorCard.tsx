// src/components/barracks/PilotCollectorCard.tsx
// Composable 4-layer Pilot Collector Card driven by SPACosmeticKit styling:
//   Layer 1: Procedural Backdrop (nebula, starfield, hex_grid, sunburst, vortex, alloy)
//   Layer 2: Character Portrait + Dynamic Emissive Rim Drop-Shadow
//   Layer 3: Foreground FX Overlay (holo_foil, scanlines, embers, crackle, scratched_glass)
//   Layer 4: Rarity/Faction Frame (standard, rare_anodized, epic_gilded, legendary_animated)

import React, { useEffect, useId, useMemo, useState } from 'react';
import type { PilotProfile, PilotRank } from '../../services/pilotAdminService';
import type { LoreNation } from '../../services/spaService';
import { resolveNarrativeMediaUrl } from '../../utils/mediaUrl';
import {
  buildSpriteTransformStyle,
  defaultSpriteFraming,
  mergeSpriteFraming,
} from '../campaign/factionStyles';
import { RankSymbolIcon } from '../common/RankSymbolIcon';
import {
  type CardBgPreset,
  type CardFramePreset,
  type CardOverlayPreset,
  type SPACosmeticKit,
  normalizeSPACosmeticKitExtendedFX,
  resolveCosmeticKit,
  resolveFactionCrestAssetKey,
  subscribeCosmeticKits,
} from '../../renderer/webgl2/cosmeticKitLut';
import { cn } from '@/lib/utils';

function parseHexTuple(raw?: string | null): [number, number, number] | null {
  const s = (raw || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(s)) {
    return [
      parseInt(s[0] + s[0], 16),
      parseInt(s[1] + s[1], 16),
      parseInt(s[2] + s[2], 16),
    ];
  }
  if (/^[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(s)) {
    return [
      parseInt(s.slice(0, 2), 16),
      parseInt(s.slice(2, 4), 16),
      parseInt(s.slice(4, 6), 16),
    ];
  }
  return null;
}

function rgba(hex: string, alpha: number): string {
  const rgb = parseHexTuple(hex);
  if (!rgb) return `rgba(56, 189, 248, ${alpha})`;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

export interface ResolvedCollectorCardStyle {
  bgPreset: CardBgPreset;
  bgHex1: string;
  bgHex2: string;
  emissiveHex: string;
  overlayPreset: CardOverlayPreset;
  framePreset: CardFramePreset;
  foilIntensity: number;
  rarity: string;
  frameGradient: string;
  frameGlow: string;
  cornerColor: string;
  showTeamCrest: boolean;
  crestOpacity: number;
  crestAssetKey: string;
  portraitRimGain: number;
  sponsorTag: string;
}

export function resolveCollectorCardStyle(
  kit: Partial<SPACosmeticKit> | null | undefined,
  fallbackPrimary = '#38bdf8',
  fallbackSecondary = '#0f172a',
  fallbackCrestAssetKey?: string | null
): ResolvedCollectorCardStyle {
  const fx = normalizeSPACosmeticKitExtendedFX(kit?.extendedFx);
  const bgHex1 =
    (kit?.cardBgHex1 || '').trim() ||
    (kit?.primaryHex || '').trim() ||
    fallbackPrimary;
  const bgHex2 =
    (kit?.cardBgHex2 || '').trim() ||
    (kit?.secondaryHex || '').trim() ||
    fallbackSecondary;
  const emissiveHex =
    (kit?.emissiveHex || '').trim() ||
    (kit?.primaryHex || '').trim() ||
    fallbackPrimary;
  const bgPreset: CardBgPreset = kit?.cardBgPreset || 'nebula';
  const overlayPreset: CardOverlayPreset = kit?.cardOverlayPreset || 'none';
  const framePreset: CardFramePreset = kit?.cardFramePreset || 'standard';
  const foilIntensity = Math.max(
    0,
    Math.min(1, typeof kit?.cardFoilIntensity === 'number' ? kit.cardFoilIntensity : 0.35)
  );
  const rarity = kit?.rarity || 'common';

  let frameGradient = `linear-gradient(155deg, ${bgHex1} 0%, ${bgHex2} 52%, ${bgHex1} 100%)`;
  let frameGlow = `0 8px 22px ${rgba(bgHex1, 0.25)}`;
  let cornerColor = bgHex1;

  if (framePreset === 'rare_anodized') {
    frameGradient = `linear-gradient(145deg, #38bdf8 0%, ${bgHex1} 35%, #0ea5e9 68%, ${bgHex2} 100%)`;
    frameGlow = `0 0 22px ${rgba(bgHex1, 0.42)}, inset 0 0 12px ${rgba('#38bdf8', 0.25)}`;
    cornerColor = '#7dd3fc';
  } else if (framePreset === 'epic_gilded') {
    frameGradient = `linear-gradient(140deg, #fde047 0%, #f59e0b 28%, ${bgHex1} 58%, #f59e0b 84%, #fef08a 100%)`;
    frameGlow = `0 0 26px ${rgba('#f59e0b', 0.48)}, 0 0 12px ${rgba(emissiveHex, 0.35)}`;
    cornerColor = '#fde047';
  } else if (framePreset === 'legendary_animated') {
    frameGradient = `conic-gradient(from var(--collector-angle, 0deg), #fb7185, #fbbf24, ${emissiveHex}, #38bdf8, #c084fc, #fb7185)`;
    frameGlow = `0 0 30px ${rgba(emissiveHex, 0.55)}, 0 0 18px ${rgba('#fbbf24', 0.42)}`;
    cornerColor = '#fef08a';
  } else if (framePreset === 'esports_championship') {
    frameGradient = `linear-gradient(135deg, #fef08a 0%, #eab308 22%, #0f172a 48%, ${emissiveHex} 72%, #fde047 100%)`;
    frameGlow = `0 0 28px ${rgba('#eab308', 0.5)}, 0 0 14px ${rgba(emissiveHex, 0.45)}`;
    cornerColor = '#fde047';
  } else if (framePreset === 'stealth_carbon') {
    frameGradient = `repeating-linear-gradient(135deg, #1e293b 0px, #1e293b 3px, #090d16 3px, #090d16 6px)`;
    frameGlow = `0 6px 20px rgba(0, 0, 0, 0.72), 0 0 14px ${rgba(emissiveHex, 0.32)}`;
    cornerColor = emissiveHex;
  } else if (framePreset === 'crystalline_prism') {
    frameGradient = `linear-gradient(130deg, #e0f2fe 0%, #38bdf8 26%, #c084fc 52%, ${emissiveHex} 76%, #f0f9ff 100%)`;
    frameGlow = `0 0 26px ${rgba('#38bdf8', 0.46)}, 0 0 16px ${rgba('#c084fc', 0.38)}`;
    cornerColor = '#bae6fd';
  } else if (framePreset === 'hazard_industrial') {
    frameGradient = `repeating-linear-gradient(135deg, #f59e0b 0px, #f59e0b 8px, #111827 8px, #111827 16px)`;
    frameGlow = `0 0 22px ${rgba('#f59e0b', 0.4)}, 0 8px 18px rgba(0, 0, 0, 0.65)`;
    cornerColor = '#fbbf24';
  }

  const crestAssetKey =
    (kit?.teamFactionKey ? resolveFactionCrestAssetKey(kit.teamFactionKey) : '') ||
    (fx.shieldCrestAssetKey || '').trim() ||
    (fallbackCrestAssetKey || '').trim();

  return {
    bgPreset,
    bgHex1,
    bgHex2,
    emissiveHex,
    overlayPreset,
    framePreset,
    foilIntensity,
    rarity,
    frameGradient,
    frameGlow,
    cornerColor,
    showTeamCrest: fx.cardShowTeamCrest,
    crestOpacity: fx.cardCrestOpacity,
    crestAssetKey,
    portraitRimGain: fx.cardPortraitRimGain,
    sponsorTag: fx.cardSponsorTag,
  };
}

export function buildPortraitRimFilter(emissiveHex: string, rimGain: number): string {
  const g = Math.max(0, Math.min(2.5, rimGain));
  if (g <= 0.02) {
    return 'drop-shadow(0 6px 14px rgba(0,0,0,0.82))';
  }
  const r1 = Math.round(6 + g * 6);
  const r2 = Math.round(12 + g * 10);
  if (g > 1.25) {
    return `drop-shadow(0 0 ${r1}px ${emissiveHex}) drop-shadow(0 0 ${r2}px ${rgba(emissiveHex, 0.65)}) drop-shadow(0 6px 14px rgba(0,0,0,0.82))`;
  }
  return `drop-shadow(0 0 ${r1}px ${rgba(emissiveHex, Math.min(1, 0.55 + g * 0.45))}) drop-shadow(0 6px 14px rgba(0,0,0,0.82))`;
}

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

// --- Layer 4: Rarity / Faction Frame Accents ---

export const CollectorCardFrameAccents: React.FC<{
  preset: CardFramePreset;
  cornerColor: string;
}> = React.memo(({ preset, cornerColor }) => {
  if (preset === 'standard') return null;

  return (
    <div aria-hidden="true" className="absolute inset-0 pointer-events-none z-[22]">
      {/* Corner tactical chevrons & preset-specific geometry */}
      <svg className="absolute inset-0 w-full h-full" viewBox="0 0 200 300" preserveAspectRatio="none">
        <path
          d="M12 4 L4 12 L4 30 M188 4 L196 12 L196 30 M4 270 L4 288 L12 296 M196 270 L196 288 L188 296"
          fill="none"
          stroke={cornerColor}
          strokeWidth={preset === 'legendary_animated' || preset === 'esports_championship' ? '2.4' : '1.8'}
          strokeOpacity="0.92"
        />
        {(preset === 'epic_gilded' || preset === 'legendary_animated' || preset === 'esports_championship') && (
          <path
            d="M42 4 L158 4 M42 296 L158 296"
            fill="none"
            stroke={cornerColor}
            strokeWidth="1.6"
            strokeDasharray={preset === 'legendary_animated' ? '12 4 4 4' : 'none'}
            strokeOpacity="0.88"
          />
        )}
        {preset === 'esports_championship' && (
          <path
            d="M84 4 L100 13 L116 4 M84 296 L100 287 L116 296"
            fill="none"
            stroke={cornerColor}
            strokeWidth="2.0"
            strokeOpacity="0.95"
          />
        )}
        {preset === 'stealth_carbon' && (
          <path
            d="M22 4 L34 4 M166 4 L178 4 M4 135 L4 165 M196 135 L196 165"
            fill="none"
            stroke={cornerColor}
            strokeWidth="2.2"
            strokeOpacity="0.8"
          />
        )}
        {preset === 'crystalline_prism' && (
          <g fill="none" stroke={cornerColor} strokeWidth="1.4" strokeOpacity="0.9">
            <polygon points="10,4 16,10 10,16 4,10" />
            <polygon points="190,4 196,10 190,16 184,10" />
            <polygon points="10,284 16,290 10,296 4,290" />
            <polygon points="190,284 196,290 190,296 184,290" />
          </g>
        )}
        {preset === 'hazard_industrial' && (
          <g fill={cornerColor} opacity="0.9">
            <rect x="6" y="6" width="5" height="5" />
            <rect x="189" y="6" width="5" height="5" />
            <rect x="6" y="289" width="5" height="5" />
            <rect x="189" y="289" width="5" height="5" />
          </g>
        )}
      </svg>
    </div>
  );
});
CollectorCardFrameAccents.displayName = 'CollectorCardFrameAccents';

// --- Optional Team Crest Watermark & Esports Sponsor Ribbon ---

export const CollectorCardCrestWatermark: React.FC<{
  assetKey?: string | null;
  opacity: number;
  tintHex?: string;
  className?: string;
}> = React.memo(({ assetKey, opacity, tintHex, className }) => {
  const [broken, setBroken] = useState(false);
  const url = resolveNarrativeMediaUrl(assetKey || undefined);
  useEffect(() => setBroken(false), [url]);

  if (!url || broken || opacity <= 0.01) return null;

  return (
    <div
      aria-hidden="true"
      className={cn(
        'absolute inset-0 flex items-center justify-center pointer-events-none z-[6]',
        className
      )}
    >
      <img
        src={url}
        alt=""
        onError={() => setBroken(true)}
        draggable={false}
        className="w-[62%] h-[62%] object-contain select-none"
        style={{
          opacity: Math.max(0.02, Math.min(0.85, opacity)),
          filter: tintHex ? `drop-shadow(0 0 12px ${rgba(tintHex, 0.55)})` : undefined,
        }}
      />
    </div>
  );
});
CollectorCardCrestWatermark.displayName = 'CollectorCardCrestWatermark';

export const CollectorCardSponsorRibbon: React.FC<{
  tag?: string | null;
  accentHex: string;
  className?: string;
}> = React.memo(({ tag, accentHex, className }) => {
  const clean = (tag || '').trim();
  if (!clean) return null;

  return (
    <div
      className={cn(
        'pointer-events-none z-[25] inline-flex items-center rounded border px-1.5 py-[1px] font-mono text-[7.5px] font-bold uppercase tracking-[0.16em] backdrop-blur-sm max-w-[85%] truncate',
        className
      )}
      style={{
        borderColor: rgba(accentHex, 0.55),
        backgroundColor: 'rgba(5, 8, 17, 0.82)',
        color: accentHex,
      }}
    >
      {clean}
    </div>
  );
});
CollectorCardSponsorRibbon.displayName = 'CollectorCardSponsorRibbon';

// --- Full Standalone 4-Layer Pilot Collector Card ---

export interface PilotCollectorCardProps {
  pilot: Partial<PilotProfile> & { name: string };
  rank?: PilotRank;
  faction?: LoreNation | null;
  /** Optional unsaved draft cosmetic kit (Pilot Kit Creator live split preview). */
  cosmeticKit?: Partial<SPACosmeticKit> | null;
  selected?: boolean;
  compact?: boolean;
  onClick?: () => void;
  className?: string;
}

const CARD_CLIP =
  'polygon(10px 0, calc(100% - 10px) 0, 100% 10px, 100% calc(100% - 10px), calc(100% - 10px) 100%, 10px 100%, 0 calc(100% - 10px), 0 10px)';

export const PilotCollectorCard: React.FC<PilotCollectorCardProps> = ({
  pilot,
  rank,
  faction,
  cosmeticKit,
  selected = false,
  compact = false,
  onClick,
  className,
}) => {
  const [catalogVer, setCatalogVer] = useState(0);
  const [portraitBroken, setPortraitBroken] = useState(false);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number }>({ x: 0.5, y: 0.35 });

  useEffect(() => subscribeCosmeticKits((v) => setCatalogVer(v)), []);

  const resolvedKit = useMemo(() => {
    if (cosmeticKit) return cosmeticKit;
    if (pilot.cosmeticKitWireId && pilot.cosmeticKitWireId > 0) {
      return resolveCosmeticKit(pilot.cosmeticKitWireId)?.kit ?? null;
    }
    return null;
  }, [cosmeticKit, pilot.cosmeticKitWireId, catalogVer]);

  const style = useMemo(
    () =>
      resolveCollectorCardStyle(
        resolvedKit,
        (pilot.cardFrameColor || '').trim() || rank?.accentColor || '#38bdf8',
        rank?.accentColorSecondary || '#0f172a',
        faction?.symbolAssetKey
      ),
    [resolvedKit, pilot.cardFrameColor, rank?.accentColor, rank?.accentColorSecondary, faction?.symbolAssetKey]
  );

  const portraitUrl = resolveNarrativeMediaUrl(pilot.portraitAssetKey);
  useEffect(() => setPortraitBroken(false), [portraitUrl]);

  const portraitFraming = useMemo(
    () => mergeSpriteFraming(defaultSpriteFraming(false), pilot.portraitFraming),
    [pilot.portraitFraming]
  );

  const initials = (pilot.name || 'PL')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    setHoverPos({
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    });
  };

  return (
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onPointerMove={handlePointerMove}
      onKeyDown={(e) => {
        if (onClick && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onClick();
        }
      }}
      style={{
        boxShadow: selected
          ? `0 0 0 2px #fbbf24, ${style.frameGlow}`
          : style.frameGlow,
      }}
      className={cn(
        'group relative w-full aspect-[2/3] select-none transition-transform duration-150',
        onClick && 'cursor-pointer hover:-translate-y-0.5',
        className
      )}
    >
      {/* Layer 4: Outer Rarity / Faction Frame */}
      <div
        className={cn(
          'absolute inset-0 p-[3.5px]',
          style.framePreset === 'legendary_animated' && 'animate-[pulse_3.2s_ease-in-out_infinite]'
        )}
        style={{
          clipPath: CARD_CLIP,
          background: style.frameGradient,
        }}
      >
        <div
          className="relative w-full h-full overflow-hidden bg-[#050811]"
          style={{ clipPath: CARD_CLIP }}
        >
          {/* Layer 1: Procedural Backdrop */}
          <CollectorCardBackdropLayer
            preset={style.bgPreset}
            hex1={style.bgHex1}
            hex2={style.bgHex2}
          />

          {/* Contrast vignette */}
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'linear-gradient(180deg, rgba(5,8,17,0.62) 0%, rgba(5,8,17,0.08) 28%, rgba(5,8,17,0.14) 64%, rgba(5,8,17,0.88) 100%)',
            }}
          />

          {/* Optional Team Crest Watermark */}
          {style.showTeamCrest && (
            <CollectorCardCrestWatermark
              assetKey={style.crestAssetKey}
              opacity={style.crestOpacity}
              tintHex={style.emissiveHex}
            />
          )}

          {/* Layer 2: Character Portrait + Dynamic Emissive Rim */}
          {portraitUrl && !portraitBroken ? (
            <img
              src={portraitUrl}
              alt={pilot.name}
              onError={() => setPortraitBroken(true)}
              style={{
                ...buildSpriteTransformStyle(portraitFraming),
                filter: buildPortraitRimFilter(style.emissiveHex, style.portraitRimGain),
              }}
              className="absolute inset-x-0 bottom-0 top-[10%] w-full h-[90%] object-contain object-bottom pointer-events-none z-[10]"
              draggable={false}
            />
          ) : (
            <div className="absolute inset-x-0 top-[18%] bottom-[26%] flex items-center justify-center pointer-events-none z-[10]">
              <div
                className="rounded-full border flex items-center justify-center font-display font-black tracking-wider"
                style={{
                  width: compact ? 52 : 68,
                  height: compact ? 52 : 68,
                  borderColor: rgba(style.emissiveHex, 0.55),
                  backgroundColor: 'rgba(5, 8, 17, 0.72)',
                  color: style.emissiveHex,
                  boxShadow: `0 0 16px ${rgba(style.emissiveHex, 0.45)}`,
                  fontSize: compact ? '18px' : '24px',
                }}
              >
                {initials}
              </div>
            </div>
          )}

          {/* Layer 3: Foreground FX Overlay */}
          <CollectorCardOverlayLayer
            preset={style.overlayPreset}
            intensity={style.foilIntensity}
            accentHex={style.emissiveHex}
            hoverPos={hoverPos}
          />

          {/* Layer 4: Frame Corner Geometry */}
          <CollectorCardFrameAccents
            preset={style.framePreset}
            cornerColor={style.cornerColor}
          />

          {/* Top Header Strip (Rank + Rarity Pill) */}
          <div className="absolute top-2 inset-x-2.5 z-[24] flex items-center justify-between gap-1.5 pointer-events-none">
            <div className="flex items-center gap-1 min-w-0">
              {rank && (
                <RankSymbolIcon
                  symbolKey={rank.symbolKey}
                  rankSlug={rank.rankSlug}
                  primaryColor={style.cornerColor}
                  secondaryColor={rank.accentColorSecondary || undefined}
                  size={16}
                  className="shrink-0"
                />
              )}
              <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-slate-200 truncate">
                {rank?.displayName || pilot.rankSlug?.replace(/_/g, ' ') || 'Pilot'}
              </span>
            </div>
            <span
              className="px-1.5 py-0.5 rounded font-mono text-[8px] font-bold uppercase tracking-widest border backdrop-blur-sm shrink-0"
              style={{
                borderColor: rgba(style.cornerColor, 0.55),
                backgroundColor: 'rgba(5, 8, 17, 0.72)',
                color: style.cornerColor,
              }}
            >
              {style.rarity}
            </span>
          </div>

          {/* Bottom Collector Identity Plate */}
          <div className="absolute bottom-2 inset-x-2.5 z-[24] pointer-events-none flex flex-col gap-1">
            {style.sponsorTag && (
              <div className="flex justify-end">
                <CollectorCardSponsorRibbon tag={style.sponsorTag} accentHex={style.cornerColor} />
              </div>
            )}
            <div
              className="rounded border px-2 py-1.5 backdrop-blur-md"
              style={{
                borderColor: rgba(style.cornerColor, 0.4),
                backgroundColor: 'rgba(5, 8, 17, 0.78)',
              }}
            >
              <div className="font-display text-xs font-black uppercase tracking-wide text-white truncate leading-tight">
                {pilot.name || 'Unnamed Pilot'}
              </div>
              <div className="flex items-center justify-between gap-1.5 mt-0.5">
                <span
                  className="font-mono text-[9px] uppercase tracking-wider truncate"
                  style={{ color: style.emissiveHex }}
                >
                  {pilot.callsign ? `"${pilot.callsign}"` : faction?.name || pilot.factionSlug || 'Independent'}
                </span>
                {resolvedKit?.displayName && (
                  <span className="font-mono text-[8px] uppercase text-slate-400 truncate max-w-[48%]">
                    {resolvedKit.displayName}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
