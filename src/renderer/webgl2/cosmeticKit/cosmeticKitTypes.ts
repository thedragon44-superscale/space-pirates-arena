// src/renderer/webgl2/cosmeticKit/cosmeticKitTypes.ts
// Core types, LUT dimensions, pattern registry maps, and normalization helpers for Pilot Cosmetic Kits.

export type CosmeticKitRarity = 'common' | 'rare' | 'epic' | 'legendary';
export type CardBgPreset =
  | 'nebula'
  | 'starfield'
  | 'hex_grid'
  | 'sunburst'
  | 'vortex'
  | 'alloy'
  | 'warp_tunnel'
  | 'circuit_grid'
  | 'solar_eclipse'
  | 'shattered_glass'
  | 'blueprint'
  | 'cyber_horizon';
export type CardOverlayPreset =
  | 'none'
  | 'holo_foil'
  | 'scanlines'
  | 'embers'
  | 'crackle'
  | 'scratched_glass'
  | 'matrix_rain'
  | 'prism_sheen'
  | 'electric_border'
  | 'floating_sparks';
export type CardFramePreset =
  | 'standard'
  | 'rare_anodized'
  | 'epic_gilded'
  | 'legendary_animated'
  | 'esports_championship'
  | 'stealth_carbon'
  | 'crystalline_prism'
  | 'hazard_industrial';

export type ShieldCrestSource = 'none' | 'faction' | 'custom';

export interface SPACosmeticKitExtendedFX {
  // Hull Multi-Zone, Pattern Transform, Weathering & Procedural Decals
  tertiaryHex: string;
  paintOpacity: number;
  patternAngleDeg: number;
  patternOffsetX: number;
  patternOffsetY: number;
  patternContrast: number;
  patternInvert: boolean;
  grimeAmount: number;
  scorchAmount: number;
  wearTintMode: number; // 0=RawSteel, 1=BurntCarbon, 2=GoldKintsugi, 3=PlasmaBurn
  decalType: number; // 0..8
  decalScale: number;
  decalOffsetY: number;
  decalColorHex: string;
  clearcoatStrength: number;

  // Shield FX v2 + Esports Holographic Team Crest Projection
  shieldOpacity: number;
  shieldRimThickness: number;
  shieldRotationSpeed: number;
  shieldImpactStyle: number; // 0=Ring, 1=HexShatter, 2=ElectricArc
  shieldCrestSource: ShieldCrestSource;
  shieldCrestAssetKey: string;
  shieldCrestMode: number; // 0=Off, 1=CenterDome, 2=WorldBanner, 3=ImpactFlare, 4=QuadrantSignets
  shieldCrestColorMode: number; // 0=FactionHolo, 1=TeamFullColor, 2=EmissiveTint
  shieldCrestScale: number;
  shieldCrestOpacity: number;
  shieldCrestScanlines: number;
  shieldCrestAngleDeg: number;

  // Thruster Plume v2
  trailFlicker: number;
  trailCoreRatio: number;

  // Combat, Projectiles & Signature Death FX v2
  projStyle: number; // 0=Default, 1=HyperLance, 2=PlasmaOrb, 3=ArcLightning, 4=PhaseBlade, 5=GlitchBolt
  projScale: number;
  tracerLengthScale: number;
  muzzleStyle: number; // 0=Default, 1=Starburst, 2=RingPulse, 3=PlasmaFlare
  deathFxStyle: number; // 0=ClassicFireball, 1=EmpNova, 2=SingularityImplosion, 3=CryoShatter, 4=DigitalDisintegration, 5=SupernovaRing
  explosionSecondaryHex: string;

  // 4-Layer Pilot Collector Card v2
  cardShowTeamCrest: boolean;
  cardCrestOpacity: number;
  cardPortraitRimGain: number;
  cardSponsorTag: string;
}

export function clampNum(v: number | undefined, fallback: number, min: number, max: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return n < min ? min : n > max ? max : n;
}

export function defaultSPACosmeticKitExtendedFX(): SPACosmeticKitExtendedFX {
  return {
    tertiaryHex: '',
    paintOpacity: 0.82,
    patternAngleDeg: 0,
    patternOffsetX: 0,
    patternOffsetY: 0,
    patternContrast: 1.0,
    patternInvert: false,
    grimeAmount: 0,
    scorchAmount: 0,
    wearTintMode: 0,
    decalType: 0,
    decalScale: 1.0,
    decalOffsetY: 0,
    decalColorHex: '',
    clearcoatStrength: 0,

    shieldOpacity: 1.0,
    shieldRimThickness: 1.0,
    shieldRotationSpeed: 1.0,
    shieldImpactStyle: 0,
    shieldCrestSource: 'none',
    shieldCrestAssetKey: '',
    shieldCrestMode: 0,
    shieldCrestColorMode: 0,
    shieldCrestScale: 0.62,
    shieldCrestOpacity: 0.78,
    shieldCrestScanlines: 0.45,
    shieldCrestAngleDeg: 0,

    trailFlicker: 1.0,
    trailCoreRatio: 0.5,

    projStyle: 0,
    projScale: 1.0,
    tracerLengthScale: 1.0,
    muzzleStyle: 0,
    deathFxStyle: 0,
    explosionSecondaryHex: '',

    cardShowTeamCrest: false,
    cardCrestOpacity: 0.22,
    cardPortraitRimGain: 1.0,
    cardSponsorTag: '',
  };
}

export function normalizeSPACosmeticKitExtendedFX(
  raw?: Partial<SPACosmeticKitExtendedFX> | null
): SPACosmeticKitExtendedFX {
  const def = defaultSPACosmeticKitExtendedFX();
  const m = { ...def, ...(raw ?? {}) };
  const src = String(m.shieldCrestSource || 'none').toLowerCase();
  return {
    tertiaryHex: (m.tertiaryHex || '').trim(),
    paintOpacity: clampNum(m.paintOpacity, 0.82, 0, 1),
    patternAngleDeg: clampNum(m.patternAngleDeg, 0, -180, 180),
    patternOffsetX: clampNum(m.patternOffsetX, 0, -1, 1),
    patternOffsetY: clampNum(m.patternOffsetY, 0, -1, 1),
    patternContrast: clampNum(m.patternContrast, 1.0, 0.25, 3.0),
    patternInvert: Boolean(m.patternInvert),
    grimeAmount: clampNum(m.grimeAmount, 0, 0, 1),
    scorchAmount: clampNum(m.scorchAmount, 0, 0, 1),
    wearTintMode: Math.round(clampNum(m.wearTintMode, 0, 0, 3)),
    decalType: Math.round(clampNum(m.decalType, 0, 0, 8)),
    decalScale: clampNum(m.decalScale, 1.0, 0.25, 2.5),
    decalOffsetY: clampNum(m.decalOffsetY, 0, -0.45, 0.45),
    decalColorHex: (m.decalColorHex || '').trim(),
    clearcoatStrength: clampNum(m.clearcoatStrength, 0, 0, 1),

    shieldOpacity: clampNum(m.shieldOpacity, 1.0, 0.2, 1.5),
    shieldRimThickness: clampNum(m.shieldRimThickness, 1.0, 0.4, 2.5),
    shieldRotationSpeed: clampNum(m.shieldRotationSpeed, 1.0, -4.0, 4.0),
    shieldImpactStyle: Math.round(clampNum(m.shieldImpactStyle, 0, 0, 2)),
    shieldCrestSource: src === 'faction' || src === 'custom' ? src : 'none',
    shieldCrestAssetKey: (m.shieldCrestAssetKey || '').trim(),
    shieldCrestMode: Math.round(clampNum(m.shieldCrestMode, 0, 0, 4)),
    shieldCrestColorMode: Math.round(clampNum(m.shieldCrestColorMode, 0, 0, 2)),
    shieldCrestScale: clampNum(m.shieldCrestScale, 0.62, 0.2, 1.25),
    shieldCrestOpacity: clampNum(m.shieldCrestOpacity, 0.78, 0, 1),
    shieldCrestScanlines: clampNum(m.shieldCrestScanlines, 0.45, 0, 1),
    shieldCrestAngleDeg: clampNum(m.shieldCrestAngleDeg, 0, -180, 180),

    trailFlicker: clampNum(m.trailFlicker, 1.0, 0, 2.5),
    trailCoreRatio: clampNum(m.trailCoreRatio, 0.5, 0.15, 0.9),

    projStyle: Math.round(clampNum(m.projStyle, 0, 0, 5)),
    projScale: clampNum(m.projScale, 1.0, 0.5, 2.0),
    tracerLengthScale: clampNum(m.tracerLengthScale, 1.0, 0.4, 2.5),
    muzzleStyle: Math.round(clampNum(m.muzzleStyle, 0, 0, 3)),
    deathFxStyle: Math.round(clampNum(m.deathFxStyle, 0, 0, 5)),
    explosionSecondaryHex: (m.explosionSecondaryHex || '').trim(),

    cardShowTeamCrest: Boolean(m.cardShowTeamCrest),
    cardCrestOpacity: clampNum(m.cardCrestOpacity, 0.22, 0, 0.85),
    cardPortraitRimGain: clampNum(m.cardPortraitRimGain, 1.0, 0, 2.0),
    cardSponsorTag: (m.cardSponsorTag || '').trim().slice(0, 32),
  };
}

export interface SPACosmeticKit {
  id: number;
  wireId: number;
  slug: string;
  displayName: string;
  rarity: CosmeticKitRarity;
  teamFactionKey?: string;

  // Hull & PBR Material Overrides
  primaryHex: string;
  secondaryHex: string;
  emissiveHex: string;
  emissiveGain: number;
  roughnessBias: number;
  metallicBias: number;
  finishMode: number; // 0..10
  patternType: number; // 0..15 tactical, 16..35 procedural textile, 40..64 atlas textile
  patternKey?: string; // Canonical semantic textile/print key synced with patternType
  patternScale: number;
  animSpeed: number;
  wearAmount: number;
  glbAssetUrl: string;

  // Shield FX (Primary RGB locked to Faction for IFF)
  shieldPattern: number; // 0..9
  shieldHexScale: number;
  shieldPulseSpeed: number;
  shieldFresnelPower: number;
  shieldImpactHex: string;

  // Thruster Plume FX
  trailCoreHex: string;
  trailOuterHex: string;
  trailWidthScale: number;
  trailLengthScale: number;
  trailStyle: number; // 0..9

  // Projectiles, Tracers & Combat FX
  projCoreHex: string;
  projGlowHex: string;
  tracerHex: string;
  muzzleHex: string;
  explosionHex: string;

  // 4-Layer Pilot Collector Card Styling
  cardBgPreset: CardBgPreset;
  cardBgHex1: string;
  cardBgHex2: string;
  cardOverlayPreset: CardOverlayPreset;
  cardFramePreset: CardFramePreset;
  cardFoilIntensity: number;

  // Extensible v2 GPU/FX & Holographic Shield Crest parameters
  extendedFx?: Partial<SPACosmeticKitExtendedFX>;

  isActive?: boolean;
  authorId?: number | null;
  authorUsername?: string;
  isPublished?: boolean;
  isSandboxActive?: boolean;
  baseId?: number | null;
  createdAt?: string;
  updatedAt?: string;
}

export type RgbTuple = readonly [number, number, number];

export interface CosmeticKitGpuRecord {
  readonly kit: SPACosmeticKit;
  readonly fx: SPACosmeticKitExtendedFX;
  readonly wireId: number;
  readonly lutRow: number;

  readonly primaryRgb: RgbTuple | null;
  readonly secondaryRgb: RgbTuple | null;
  readonly tertiaryRgb: RgbTuple | null;
  readonly emissiveRgb: RgbTuple | null;
  readonly decalRgb: RgbTuple | null;
  readonly emissiveGain: number;
  readonly roughnessBias: number;
  readonly metallicBias: number;
  readonly finishMode: number;
  readonly patternType: number;
  readonly patternKey: string;
  readonly patternScale: number;
  readonly animSpeed: number;
  readonly wearAmount: number;

  // Shield FX (resting RGB strictly locked to factionColor)
  readonly shieldPattern: number;
  readonly shieldHexScale: number;
  readonly shieldPulseSpeed: number;
  readonly shieldFresnelPower: number;
  readonly shieldImpactRgb: RgbTuple | null;

  // Thruster Plume FX
  readonly trailCoreRgb: RgbTuple | null;
  readonly trailOuterRgb: RgbTuple | null;
  readonly trailWidthScale: number;
  readonly trailLengthScale: number;
  readonly trailStyle: number;

  // Projectiles, Tracers & Combat FX
  readonly projCoreRgb: RgbTuple | null;
  readonly projGlowRgb: RgbTuple | null;
  readonly tracerRgb: RgbTuple | null;
  readonly muzzleRgb: RgbTuple | null;
  readonly explosionRgb: RgbTuple | null;
  readonly explosionSecondaryRgb: RgbTuple | null;
}

export const COSMETIC_LUT_WIDTH = 9;

export const COSMETIC_PATTERN_TYPE_TO_KEY: Readonly<Record<number, string>> = {
  // 0..15: Tactical & Sci-Fi (v1/v2)
  0: 'luma_split',
  1: 'racing_stripes',
  2: 'hazard_chevrons',
  3: 'splinter_camo',
  4: 'hex_armor',
  5: 'nose_to_tail_fade',
  6: 'energy_veins',
  7: 'holo_sheen',
  8: 'digital_tigerstripe',
  9: 'dazzle_naval',
  10: 'circuit_traces',
  11: 'carbon_twill',
  12: 'damascus_swirls',
  13: 'galaxy_portal',
  14: 'industrial_stencil',
  15: 'plasma_cracks',
  // 16..35: Procedural Textile & Print
  16: 'gingham',
  17: 'windowpane',
  18: 'houndstooth',
  19: 'stripes_hairline',
  20: 'stripes_candy',
  21: 'stripes_awning',
  22: 'stripes_broken',
  23: 'chevron',
  24: 'herringbone',
  25: 'bargello_flame',
  26: 'greek_key',
  27: 'honeycomb_hex',
  28: 'trellis_lattice',
  29: 'polka_dot',
  30: 'ombre',
  31: 'moire',
  32: 'camouflage',
  33: 'animal_spots',
  34: 'animal_stripes',
  35: 'animal_scales',
  // 40..64: Atlas-backed Textile & Print (TEXTURE_2D_ARRAY layer = patternType - 40)
  40: 'tartan_plaid',
  41: 'glen_plaid',
  42: 'argyle',
  43: 'harlequin',
  44: 'ogee',
  45: 'quatrefoil',
  46: 'paisley',
  47: 'ditsy_floral',
  48: 'jacobean',
  49: 'toile',
  50: 'chinoiserie',
  51: 'chintz',
  52: 'medallion',
  53: 'fleur_de_lis',
  54: 'damask',
  55: 'brocade',
  56: 'matelasse',
  57: 'basketweave',
  58: 'ikat',
  59: 'batik',
  60: 'kente',
  61: 'kilim',
  62: 'mudcloth',
  63: 'nautical',
  64: 'celestial',
};

const COSMETIC_PATTERN_KEY_TO_TYPE: Record<string, number> = (() => {
  const m: Record<string, number> = {};
  for (const [idStr, key] of Object.entries(COSMETIC_PATTERN_TYPE_TO_KEY)) {
    m[key] = Number(idStr);
  }
  m.stripes_linear = 19;
  m.animal_print = 33;
  return m;
})();

export function resolveCosmeticPattern(
  patternType: number | undefined,
  patternKey: string | undefined
): { patternType: number; patternKey: string } {
  const normKey = (patternKey ?? '').trim().toLowerCase();
  if (normKey && normKey in COSMETIC_PATTERN_KEY_TO_TYPE) {
    const id = COSMETIC_PATTERN_KEY_TO_TYPE[normKey];
    return { patternType: id, patternKey: COSMETIC_PATTERN_TYPE_TO_KEY[id] };
  }
  const pt = typeof patternType === 'number' && Number.isFinite(patternType) ? Math.round(patternType) : 0;
  if (pt in COSMETIC_PATTERN_TYPE_TO_KEY) {
    return { patternType: pt, patternKey: COSMETIC_PATTERN_TYPE_TO_KEY[pt] };
  }
  return { patternType: 0, patternKey: COSMETIC_PATTERN_TYPE_TO_KEY[0] };
}
