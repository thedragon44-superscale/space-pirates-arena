// src/components/common/pilotCards/collectorCardStyle.ts
import {
  type CardBgPreset,
  type CardFramePreset,
  type CardOverlayPreset,
  type SPACosmeticKit,
  normalizeSPACosmeticKitExtendedFX,
  resolveFactionCrestAssetKey,
} from '@/renderer/webgl2/cosmeticKitLut';
import { parseHexRgb } from '@/utils/colorUtils';

export function collectorCardRgba(hex: string, alpha: number): string {
  const rgb = parseHexRgb(hex);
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
  let frameGlow = `0 8px 22px ${collectorCardRgba(bgHex1, 0.25)}`;
  let cornerColor = bgHex1;

  if (framePreset === 'rare_anodized') {
    frameGradient = `linear-gradient(145deg, #38bdf8 0%, ${bgHex1} 35%, #0ea5e9 68%, ${bgHex2} 100%)`;
    frameGlow = `0 0 22px ${collectorCardRgba(bgHex1, 0.42)}, inset 0 0 12px ${collectorCardRgba('#38bdf8', 0.25)}`;
    cornerColor = '#7dd3fc';
  } else if (framePreset === 'epic_gilded') {
    frameGradient = `linear-gradient(140deg, #fde047 0%, #f59e0b 28%, ${bgHex1} 58%, #f59e0b 84%, #fef08a 100%)`;
    frameGlow = `0 0 26px ${collectorCardRgba('#f59e0b', 0.48)}, 0 0 12px ${collectorCardRgba(emissiveHex, 0.35)}`;
    cornerColor = '#fde047';
  } else if (framePreset === 'legendary_animated') {
    frameGradient = `conic-gradient(from var(--collector-angle, 0deg), #fb7185, #fbbf24, ${emissiveHex}, #38bdf8, #c084fc, #fb7185)`;
    frameGlow = `0 0 30px ${collectorCardRgba(emissiveHex, 0.55)}, 0 0 18px ${collectorCardRgba('#fbbf24', 0.42)}`;
    cornerColor = '#fef08a';
  } else if (framePreset === 'esports_championship') {
    frameGradient = `linear-gradient(135deg, #fef08a 0%, #eab308 22%, #0f172a 48%, ${emissiveHex} 72%, #fde047 100%)`;
    frameGlow = `0 0 28px ${collectorCardRgba('#eab308', 0.5)}, 0 0 14px ${collectorCardRgba(emissiveHex, 0.45)}`;
    cornerColor = '#fde047';
  } else if (framePreset === 'stealth_carbon') {
    frameGradient = `repeating-linear-gradient(135deg, #1e293b 0px, #1e293b 3px, #090d16 3px, #090d16 6px)`;
    frameGlow = `0 6px 20px rgba(0, 0, 0, 0.72), 0 0 14px ${collectorCardRgba(emissiveHex, 0.32)}`;
    cornerColor = emissiveHex;
  } else if (framePreset === 'crystalline_prism') {
    frameGradient = `linear-gradient(130deg, #e0f2fe 0%, #38bdf8 26%, #c084fc 52%, ${emissiveHex} 76%, #f0f9ff 100%)`;
    frameGlow = `0 0 26px ${collectorCardRgba('#38bdf8', 0.46)}, 0 0 16px ${collectorCardRgba('#c084fc', 0.38)}`;
    cornerColor = '#bae6fd';
  } else if (framePreset === 'hazard_industrial') {
    frameGradient = `repeating-linear-gradient(135deg, #f59e0b 0px, #f59e0b 8px, #111827 8px, #111827 16px)`;
    frameGlow = `0 0 22px ${collectorCardRgba('#f59e0b', 0.4)}, 0 8px 18px rgba(0, 0, 0, 0.65)`;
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
    return `drop-shadow(0 0 ${r1}px ${emissiveHex}) drop-shadow(0 0 ${r2}px ${collectorCardRgba(emissiveHex, 0.65)}) drop-shadow(0 6px 14px rgba(0,0,0,0.82))`;
  }
  return `drop-shadow(0 0 ${r1}px ${collectorCardRgba(emissiveHex, Math.min(1, 0.55 + g * 0.45))}) drop-shadow(0 6px 14px rgba(0,0,0,0.82))`;
}

