// src/components/admin/pilotCosmeticKitStudioPresets.ts
// Authoring UI constants, starter archetype templates, HSL color harmony generator,
// and validated JSON import/export helpers for PilotCosmeticKitStudio.

import {
  type CardBgPreset,
  type CardFramePreset,
  type CardOverlayPreset,
  type CosmeticKitRarity,
  type SPACosmeticKit,
  type SPACosmeticKitExtendedFX,
  type ShieldCrestSource,
  defaultSPACosmeticKitExtendedFX,
  normalizeSPACosmeticKitExtendedFX,
} from '../../renderer/webgl2/cosmeticKitLut';

export const FINISH_MODES = [
  { value: 0, label: '0 · Satin' },
  { value: 1, label: '1 · Matte' },
  { value: 2, label: '2 · Anodized' },
  { value: 3, label: '3 · Chrome' },
  { value: 4, label: '4 · Iridescent' },
  { value: 5, label: '5 · Brushed Titanium' },
  { value: 6, label: '6 · Carbon Fiber' },
  { value: 7, label: '7 · Pearlescent Two-Tone' },
  { value: 8, label: '8 · Gold / Copper Leaf' },
  { value: 9, label: '9 · Obsidian Clearcoat' },
  { value: 10, label: '10 · Hard-Light Hologram' },
] as const;

export const PATTERN_TYPES = [
  { value: 0, label: '0 · Luma Split' },
  { value: 1, label: '1 · Racing Stripes' },
  { value: 2, label: '2 · Hazard Chevrons' },
  { value: 3, label: '3 · Splinter Camo' },
  { value: 4, label: '4 · Hex Armor' },
  { value: 5, label: '5 · Nose-to-Tail Fade' },
  { value: 6, label: '6 · Energy Veins (Anim)' },
  { value: 7, label: '7 · Holo Sheen (Anim)' },
  { value: 8, label: '8 · Digital Tigerstripe' },
  { value: 9, label: '9 · Dazzle Naval Camo' },
  { value: 10, label: '10 · Circuit Traces (Anim)' },
  { value: 11, label: '11 · Carbon Twill Weave' },
  { value: 12, label: '12 · Damascus Swirls' },
  { value: 13, label: '13 · Galaxy Portal (Anim)' },
  { value: 14, label: '14 · Industrial Stencil' },
  { value: 15, label: '15 · Plasma Cracks (Anim)' },
] as const;

export const DECAL_TYPES = [
  { value: 0, label: '0 · None' },
  { value: 1, label: '1 · Ace 5-Point Star' },
  { value: 2, label: '2 · Twin Tactical Chevrons' },
  { value: 3, label: '3 · Corsair Skull' },
  { value: 4, label: '4 · Lightning Bolt' },
  { value: 5, label: '5 · Triple Wing Stripes' },
  { value: 6, label: '6 · Nose Shark Jaws' },
  { value: 7, label: '7 · Tactical Reticle' },
  { value: 8, label: '8 · Royal Crown' },
] as const;

export const WEAR_TINT_MODES = [
  { value: 0, label: '0 · Raw Steel' },
  { value: 1, label: '1 · Burnt Carbon' },
  { value: 2, label: '2 · Gold Kintsugi' },
  { value: 3, label: '3 · Plasma Burn' },
] as const;

export const SHIELD_PATTERNS = [
  { value: 0, label: '0 · Hex Grid' },
  { value: 1, label: '1 · Smooth Bubble' },
  { value: 2, label: '2 · Voronoi Lattice' },
  { value: 3, label: '3 · Tech Rings' },
  { value: 4, label: '4 · Honeycomb Pulse' },
  { value: 5, label: '5 · Tri-Lattice' },
  { value: 6, label: '6 · Dragon Scale' },
  { value: 7, label: '7 · Circuit Grid' },
  { value: 8, label: '8 · Star Lattice' },
  { value: 9, label: '9 · Glitch Matrix' },
] as const;

export const SHIELD_IMPACT_STYLES = [
  { value: 0, label: '0 · Expanding Ring' },
  { value: 1, label: '1 · Hex Shatter' },
  { value: 2, label: '2 · Electric Arc' },
] as const;

export const SHIELD_CREST_SOURCES: ReadonlyArray<{ value: ShieldCrestSource; label: string }> = [
  { value: 'none', label: 'Off (None)' },
  { value: 'faction', label: 'Team / Faction Crest' },
  { value: 'custom', label: 'Custom Asset Key' },
];

export const SHIELD_CREST_MODES = [
  { value: 0, label: '0 · Off' },
  { value: 1, label: '1 · Center Dome (Unit Aligned)' },
  { value: 2, label: '2 · World Banner (Upright)' },
  { value: 3, label: '3 · Impact Flare (On Hit)' },
  { value: 4, label: '4 · Quadrant Signets (4x Rim)' },
] as const;

export const SHIELD_CREST_COLOR_MODES = [
  { value: 0, label: '0 · Faction Holo (IFF Locked)' },
  { value: 1, label: '1 · Team Full Color' },
  { value: 2, label: '2 · Kit Emissive Tint' },
] as const;

export const TRAIL_STYLES = [
  { value: 0, label: '0 · Ion' },
  { value: 1, label: '1 · Plasma Packets' },
  { value: 2, label: '2 · Solar Flare' },
  { value: 3, label: '3 · Void Smoke' },
  { value: 4, label: '4 · Twin Helix' },
  { value: 5, label: '5 · Ion Pulse Dashes' },
  { value: 6, label: '6 · Ember Sparks' },
  { value: 7, label: '7 · Prism Rainbow' },
  { value: 8, label: '8 · Arc Lightning' },
  { value: 9, label: '9 · Glitch Stream' },
] as const;

export const PROJ_STYLES = [
  { value: 0, label: '0 · Default' },
  { value: 1, label: '1 · Hyper Lance' },
  { value: 2, label: '2 · Plasma Orb' },
  { value: 3, label: '3 · Arc Lightning' },
  { value: 4, label: '4 · Phase Blade' },
  { value: 5, label: '5 · Glitch Bolt' },
] as const;

export const MUZZLE_STYLES = [
  { value: 0, label: '0 · Default Orb' },
  { value: 1, label: '1 · Starburst' },
  { value: 2, label: '2 · Ring Pulse' },
  { value: 3, label: '3 · Plasma Flare Cone' },
] as const;

export const DEATH_FX_STYLES = [
  { value: 0, label: '0 · Classic Fireball' },
  { value: 1, label: '1 · EMP Nova' },
  { value: 2, label: '2 · Singularity Implosion' },
  { value: 3, label: '3 · Cryo Shatter' },
  { value: 4, label: '4 · Digital Disintegration' },
  { value: 5, label: '5 · Supernova Ring' },
] as const;

export const CARD_BG_PRESETS: ReadonlyArray<{ value: CardBgPreset; label: string }> = [
  { value: 'nebula', label: 'Nebula' },
  { value: 'starfield', label: 'Starfield' },
  { value: 'hex_grid', label: 'Hex Grid' },
  { value: 'sunburst', label: 'Sunburst' },
  { value: 'vortex', label: 'Vortex' },
  { value: 'alloy', label: 'Brushed Alloy' },
  { value: 'warp_tunnel', label: 'Warp Tunnel' },
  { value: 'circuit_grid', label: 'Circuit Grid' },
  { value: 'solar_eclipse', label: 'Solar Eclipse' },
  { value: 'shattered_glass', label: 'Shattered Glass' },
  { value: 'blueprint', label: 'Tactical Blueprint' },
  { value: 'cyber_horizon', label: 'Cyber Horizon' },
];

export const CARD_OVERLAY_PRESETS: ReadonlyArray<{ value: CardOverlayPreset; label: string }> = [
  { value: 'none', label: 'None' },
  { value: 'holo_foil', label: 'Holo Foil' },
  { value: 'scanlines', label: 'Scanlines' },
  { value: 'embers', label: 'Embers' },
  { value: 'crackle', label: 'Energy Crackle' },
  { value: 'scratched_glass', label: 'Scratched Glass' },
  { value: 'matrix_rain', label: 'Matrix Rain' },
  { value: 'prism_sheen', label: 'Prism Sheen' },
  { value: 'electric_border', label: 'Electric Border' },
  { value: 'floating_sparks', label: 'Floating Sparks' },
];

export const CARD_FRAME_PRESETS: ReadonlyArray<{ value: CardFramePreset; label: string }> = [
  { value: 'standard', label: 'Standard' },
  { value: 'rare_anodized', label: 'Rare Anodized' },
  { value: 'epic_gilded', label: 'Epic Gilded' },
  { value: 'legendary_animated', label: 'Legendary Animated' },
  { value: 'esports_championship', label: 'Esports Championship' },
  { value: 'stealth_carbon', label: 'Stealth Carbon' },
  { value: 'crystalline_prism', label: 'Crystalline Prism' },
  { value: 'hazard_industrial', label: 'Hazard Industrial' },
];

export const RARITIES: readonly CosmeticKitRarity[] = ['common', 'rare', 'epic', 'legendary'];

// --- Starter Authoring Archetype Templates (UI authoring helpers, not game data) ---

export interface StarterKitArchetype {
  id: string;
  label: string;
  patch: Partial<Omit<SPACosmeticKit, 'id' | 'wireId' | 'slug' | 'displayName' | 'extendedFx'>> & {
    extendedFx: Partial<SPACosmeticKitExtendedFX>;
  };
}

export const STARTER_KIT_ARCHETYPES: readonly StarterKitArchetype[] = [
  {
    id: 'esports_champion',
    label: 'Esports Champion',
    patch: {
      rarity: 'legendary',
      primaryHex: '#f59e0b',
      secondaryHex: '#0f172a',
      emissiveHex: '#fde047',
      emissiveGain: 1.85,
      finishMode: 8,
      patternType: 1,
      patternScale: 1.2,
      animSpeed: 1.0,
      wearAmount: 0.0,
      shieldPattern: 4,
      shieldHexScale: 1.15,
      shieldPulseSpeed: 1.25,
      shieldFresnelPower: 2.2,
      shieldImpactHex: '#fef08a',
      trailCoreHex: '#fef9c3',
      trailOuterHex: '#f59e0b',
      trailWidthScale: 1.2,
      trailLengthScale: 1.25,
      trailStyle: 4,
      projCoreHex: '#ffffff',
      projGlowHex: '#fbbf24',
      tracerHex: '#f59e0b',
      muzzleHex: '#fde047',
      explosionHex: '#fbbf24',
      cardBgPreset: 'sunburst',
      cardBgHex1: '#f59e0b',
      cardBgHex2: '#111827',
      cardOverlayPreset: 'holo_foil',
      cardFramePreset: 'esports_championship',
      cardFoilIntensity: 0.55,
      extendedFx: {
        tertiaryHex: '#fef08a',
        clearcoatStrength: 0.85,
        decalType: 8,
        decalColorHex: '#fef08a',
        shieldImpactStyle: 1,
        shieldCrestSource: 'faction',
        shieldCrestMode: 1,
        shieldCrestColorMode: 1,
        shieldCrestScale: 0.62,
        shieldCrestOpacity: 0.85,
        projStyle: 1,
        muzzleStyle: 1,
        deathFxStyle: 5,
        explosionSecondaryHex: '#38bdf8',
        cardShowTeamCrest: true,
        cardCrestOpacity: 0.28,
        cardPortraitRimGain: 1.45,
      },
    },
  },
  {
    id: 'void_corsair',
    label: 'Void Corsair',
    patch: {
      rarity: 'epic',
      primaryHex: '#7c3aed',
      secondaryHex: '#09090b',
      emissiveHex: '#e879f9',
      emissiveGain: 2.1,
      finishMode: 9,
      patternType: 13,
      patternScale: 1.1,
      animSpeed: 1.4,
      wearAmount: 0.15,
      shieldPattern: 2,
      shieldHexScale: 1.0,
      shieldPulseSpeed: 1.1,
      shieldFresnelPower: 2.6,
      shieldImpactHex: '#e879f9',
      trailCoreHex: '#f5d0fe',
      trailOuterHex: '#9333ea',
      trailWidthScale: 1.15,
      trailLengthScale: 1.3,
      trailStyle: 3,
      projCoreHex: '#fdf4ff',
      projGlowHex: '#c084fc',
      tracerHex: '#a855f7',
      muzzleHex: '#e879f9',
      explosionHex: '#a855f7',
      cardBgPreset: 'vortex',
      cardBgHex1: '#a855f7',
      cardBgHex2: '#09090b',
      cardOverlayPreset: 'crackle',
      cardFramePreset: 'stealth_carbon',
      cardFoilIntensity: 0.48,
      extendedFx: {
        tertiaryHex: '#e879f9',
        clearcoatStrength: 0.9,
        decalType: 3,
        decalColorHex: '#f0abfc',
        wearTintMode: 1,
        shieldImpactStyle: 2,
        projStyle: 4,
        muzzleStyle: 2,
        deathFxStyle: 2,
        explosionSecondaryHex: '#ec4899',
        cardPortraitRimGain: 1.5,
      },
    },
  },
  {
    id: 'cyber_ghost',
    label: 'Cyber Ghost',
    patch: {
      rarity: 'epic',
      primaryHex: '#10b981',
      secondaryHex: '#04121b',
      emissiveHex: '#34d399',
      emissiveGain: 2.2,
      finishMode: 10,
      patternType: 10,
      patternScale: 1.35,
      animSpeed: 1.8,
      wearAmount: 0.0,
      shieldPattern: 9,
      shieldHexScale: 1.2,
      shieldPulseSpeed: 1.6,
      shieldFresnelPower: 2.0,
      shieldImpactHex: '#6ee7b7',
      trailCoreHex: '#d1fae5',
      trailOuterHex: '#10b981',
      trailWidthScale: 0.95,
      trailLengthScale: 1.15,
      trailStyle: 9,
      projCoreHex: '#ecfdf5',
      projGlowHex: '#34d399',
      tracerHex: '#10b981',
      muzzleHex: '#6ee7b7',
      explosionHex: '#10b981',
      cardBgPreset: 'circuit_grid',
      cardBgHex1: '#10b981',
      cardBgHex2: '#04121b',
      cardOverlayPreset: 'matrix_rain',
      cardFramePreset: 'stealth_carbon',
      cardFoilIntensity: 0.6,
      extendedFx: {
        tertiaryHex: '#38bdf8',
        decalType: 7,
        decalColorHex: '#6ee7b7',
        shieldImpactStyle: 2,
        shieldCrestScanlines: 0.75,
        projStyle: 5,
        muzzleStyle: 2,
        deathFxStyle: 4,
        explosionSecondaryHex: '#38bdf8',
        cardPortraitRimGain: 1.35,
      },
    },
  },
  {
    id: 'cryo_vanguard',
    label: 'Cryo Vanguard',
    patch: {
      rarity: 'rare',
      primaryHex: '#38bdf8',
      secondaryHex: '#0c1f38',
      emissiveHex: '#bae6fd',
      emissiveGain: 1.6,
      finishMode: 7,
      patternType: 9,
      patternScale: 1.25,
      animSpeed: 0.5,
      wearAmount: 0.08,
      shieldPattern: 5,
      shieldHexScale: 1.1,
      shieldPulseSpeed: 0.8,
      shieldFresnelPower: 2.8,
      shieldImpactHex: '#e0f2fe',
      trailCoreHex: '#f0f9ff',
      trailOuterHex: '#38bdf8',
      trailWidthScale: 1.05,
      trailLengthScale: 1.2,
      trailStyle: 5,
      projCoreHex: '#ffffff',
      projGlowHex: '#7dd3fc',
      tracerHex: '#38bdf8',
      muzzleHex: '#bae6fd',
      explosionHex: '#38bdf8',
      cardBgPreset: 'shattered_glass',
      cardBgHex1: '#38bdf8',
      cardBgHex2: '#0c1f38',
      cardOverlayPreset: 'prism_sheen',
      cardFramePreset: 'crystalline_prism',
      cardFoilIntensity: 0.52,
      extendedFx: {
        tertiaryHex: '#e0f2fe',
        clearcoatStrength: 0.7,
        decalType: 2,
        decalColorHex: '#e0f2fe',
        shieldImpactStyle: 1,
        projStyle: 1,
        muzzleStyle: 1,
        deathFxStyle: 3,
        explosionSecondaryHex: '#e0f2fe',
        cardPortraitRimGain: 1.3,
      },
    },
  },
  {
    id: 'industrial_hazard',
    label: 'Industrial Hazard',
    patch: {
      rarity: 'rare',
      primaryHex: '#f97316',
      secondaryHex: '#1f2937',
      emissiveHex: '#fb923c',
      emissiveGain: 1.4,
      finishMode: 5,
      patternType: 2,
      patternScale: 1.4,
      animSpeed: 0.0,
      wearAmount: 0.42,
      shieldPattern: 7,
      shieldHexScale: 1.0,
      shieldPulseSpeed: 0.9,
      shieldFresnelPower: 2.2,
      shieldImpactHex: '#fed7aa',
      trailCoreHex: '#fef3c7',
      trailOuterHex: '#f97316',
      trailWidthScale: 1.25,
      trailLengthScale: 1.1,
      trailStyle: 6,
      projCoreHex: '#fff7ed',
      projGlowHex: '#fb923c',
      tracerHex: '#f97316',
      muzzleHex: '#fbbf24',
      explosionHex: '#f97316',
      cardBgPreset: 'alloy',
      cardBgHex1: '#f97316',
      cardBgHex2: '#111827',
      cardOverlayPreset: 'embers',
      cardFramePreset: 'hazard_industrial',
      cardFoilIntensity: 0.45,
      extendedFx: {
        tertiaryHex: '#fbbf24',
        grimeAmount: 0.35,
        scorchAmount: 0.4,
        wearTintMode: 3,
        decalType: 6,
        decalColorHex: '#fef08a',
        shieldImpactStyle: 0,
        projStyle: 2,
        muzzleStyle: 3,
        deathFxStyle: 0,
        explosionSecondaryHex: '#ef4444',
        cardPortraitRimGain: 1.1,
      },
    },
  },
];

// --- HSL Color Harmony Auto-Fill ---

function hexToHsl(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  const full =
    clean.length === 3
      ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
      : clean.slice(0, 6);
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return [195, 82, 55];
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return [h * 360, s * 100, l * 100];
}

function hslToHex(h: number, s: number, l: number): string {
  const hh = ((h % 360) + 360) % 360;
  const ss = Math.max(0, Math.min(100, s)) / 100;
  const ll = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * ll - 1)) * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = ll - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hh < 60) [r, g, b] = [c, x, 0];
  else if (hh < 120) [r, g, b] = [x, c, 0];
  else if (hh < 180) [r, g, b] = [0, c, x];
  else if (hh < 240) [r, g, b] = [0, x, c];
  else if (hh < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const toHex = (v: number) =>
    Math.max(0, Math.min(255, Math.round((v + m) * 255)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export type ColorHarmonyMode = 'complementary' | 'analogous' | 'triadic';

export function buildHarmonyPatch(
  primaryHex: string,
  mode: ColorHarmonyMode,
  existingFx?: Partial<SPACosmeticKitExtendedFX>
): Partial<SPACosmeticKit> {
  const [h, s, l] = hexToHsl(primaryHex || '#22d3ee');
  const sat = Math.max(45, Math.min(95, s));
  const secondaryHue =
    mode === 'complementary' ? h + 180 : mode === 'analogous' ? h + 32 : h + 120;
  const tertiaryHue =
    mode === 'complementary' ? h + 150 : mode === 'analogous' ? h - 32 : h + 240;

  const secondaryHex = hslToHex(secondaryHue, Math.max(25, sat * 0.55), Math.max(12, Math.min(26, l * 0.35)));
  const tertiaryHex = hslToHex(tertiaryHue, sat, Math.min(72, Math.max(52, l + 10)));
  const emissiveHex = hslToHex(h, Math.min(100, sat + 12), Math.min(72, Math.max(56, l + 12)));
  const trailCoreHex = hslToHex(h, Math.min(100, sat), 88);
  const trailOuterHex = hslToHex(secondaryHue, sat, 56);
  const projGlowHex = emissiveHex;
  const explosionSecondaryHex = hslToHex(tertiaryHue, sat, 60);

  return {
    secondaryHex,
    emissiveHex,
    shieldImpactHex: hslToHex(tertiaryHue, Math.min(100, sat), 84),
    trailCoreHex,
    trailOuterHex,
    projCoreHex: '#ffffff',
    projGlowHex,
    tracerHex: trailOuterHex,
    muzzleHex: tertiaryHex,
    explosionHex: emissiveHex,
    cardBgHex1: primaryHex || '#22d3ee',
    cardBgHex2: secondaryHex,
    extendedFx: {
      ...normalizeSPACosmeticKitExtendedFX(existingFx),
      tertiaryHex,
      decalColorHex: tertiaryHex,
      explosionSecondaryHex,
    },
  };
}

// --- JSON Import / Export ---

export function serializeCosmeticKitJson(kit: SPACosmeticKit): string {
  const payload = {
    schemaVersion: 2,
    ...kit,
    extendedFx: normalizeSPACosmeticKitExtendedFX(kit.extendedFx),
  };
  return JSON.stringify(payload, null, 2);
}

export function parseCosmeticKitJson(
  rawText: string,
  baseDraft: SPACosmeticKit
): { ok: true; kit: SPACosmeticKit } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    return { ok: false, error: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}` };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'JSON root must be an object.' };
  }
  const obj = parsed as Record<string, unknown>;
  const str = (k: string, fb: string) => (typeof obj[k] === 'string' ? (obj[k] as string) : fb);
  const num = (k: string, fb: number) =>
    typeof obj[k] === 'number' && Number.isFinite(obj[k] as number) ? (obj[k] as number) : fb;

  const rarityRaw = str('rarity', baseDraft.rarity);
  const rarity: CosmeticKitRarity = (RARITIES as readonly string[]).includes(rarityRaw)
    ? (rarityRaw as CosmeticKitRarity)
    : baseDraft.rarity;

  const bgRaw = str('cardBgPreset', baseDraft.cardBgPreset);
  const cardBgPreset: CardBgPreset = CARD_BG_PRESETS.some((p) => p.value === bgRaw)
    ? (bgRaw as CardBgPreset)
    : baseDraft.cardBgPreset;

  const ovRaw = str('cardOverlayPreset', baseDraft.cardOverlayPreset);
  const cardOverlayPreset: CardOverlayPreset = CARD_OVERLAY_PRESETS.some((p) => p.value === ovRaw)
    ? (ovRaw as CardOverlayPreset)
    : baseDraft.cardOverlayPreset;

  const frRaw = str('cardFramePreset', baseDraft.cardFramePreset);
  const cardFramePreset: CardFramePreset = CARD_FRAME_PRESETS.some((p) => p.value === frRaw)
    ? (frRaw as CardFramePreset)
    : baseDraft.cardFramePreset;

  const extRaw =
    obj.extendedFx && typeof obj.extendedFx === 'object' && !Array.isArray(obj.extendedFx)
      ? (obj.extendedFx as Partial<SPACosmeticKitExtendedFX>)
      : defaultSPACosmeticKitExtendedFX();

  const merged: SPACosmeticKit = {
    ...baseDraft,
    displayName: str('displayName', baseDraft.displayName),
    slug: str('slug', baseDraft.slug),
    rarity,
    teamFactionKey: str('teamFactionKey', baseDraft.teamFactionKey || ''),
    primaryHex: str('primaryHex', baseDraft.primaryHex),
    secondaryHex: str('secondaryHex', baseDraft.secondaryHex),
    emissiveHex: str('emissiveHex', baseDraft.emissiveHex),
    emissiveGain: num('emissiveGain', baseDraft.emissiveGain),
    roughnessBias: num('roughnessBias', baseDraft.roughnessBias),
    metallicBias: num('metallicBias', baseDraft.metallicBias),
    finishMode: Math.max(0, Math.min(10, Math.round(num('finishMode', baseDraft.finishMode)))),
    patternType: Math.max(0, Math.min(15, Math.round(num('patternType', baseDraft.patternType)))),
    patternScale: num('patternScale', baseDraft.patternScale),
    animSpeed: num('animSpeed', baseDraft.animSpeed),
    wearAmount: num('wearAmount', baseDraft.wearAmount),
    glbAssetUrl: str('glbAssetUrl', baseDraft.glbAssetUrl),
    shieldPattern: Math.max(0, Math.min(9, Math.round(num('shieldPattern', baseDraft.shieldPattern)))),
    shieldHexScale: num('shieldHexScale', baseDraft.shieldHexScale),
    shieldPulseSpeed: num('shieldPulseSpeed', baseDraft.shieldPulseSpeed),
    shieldFresnelPower: num('shieldFresnelPower', baseDraft.shieldFresnelPower),
    shieldImpactHex: str('shieldImpactHex', baseDraft.shieldImpactHex),
    trailCoreHex: str('trailCoreHex', baseDraft.trailCoreHex),
    trailOuterHex: str('trailOuterHex', baseDraft.trailOuterHex),
    trailWidthScale: num('trailWidthScale', baseDraft.trailWidthScale),
    trailLengthScale: num('trailLengthScale', baseDraft.trailLengthScale),
    trailStyle: Math.max(0, Math.min(9, Math.round(num('trailStyle', baseDraft.trailStyle)))),
    projCoreHex: str('projCoreHex', baseDraft.projCoreHex),
    projGlowHex: str('projGlowHex', baseDraft.projGlowHex),
    tracerHex: str('tracerHex', baseDraft.tracerHex),
    muzzleHex: str('muzzleHex', baseDraft.muzzleHex),
    explosionHex: str('explosionHex', baseDraft.explosionHex),
    cardBgPreset,
    cardBgHex1: str('cardBgHex1', baseDraft.cardBgHex1),
    cardBgHex2: str('cardBgHex2', baseDraft.cardBgHex2),
    cardOverlayPreset,
    cardFramePreset,
    cardFoilIntensity: num('cardFoilIntensity', baseDraft.cardFoilIntensity),
    extendedFx: normalizeSPACosmeticKitExtendedFX(extRaw),
  };

  return { ok: true, kit: merged };
}
