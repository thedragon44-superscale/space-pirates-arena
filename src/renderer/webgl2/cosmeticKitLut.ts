// src/renderer/webgl2/cosmeticKitLut.ts
// Unified client registry + 9-texel RGBA16F DataTexture GPU Palette LUT + shared GLSL livery/PBR helper
// consumed by ShipBatcher (60Hz Arena), MeshPass3D (3D .glb), UnitWebGLInspect (Hangar/Studio),
// and ShipThumbnailBaker (Fleet Docker).

import { parseHexRGB } from './glUtils';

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

const UNSET_RGB: RgbTuple = [-1.0, -1.0, -1.0];

function parseOptionalHex(hex: string | undefined): RgbTuple | null {
  if (!hex || hex.trim().length < 6) return null;
  const sentinel: [number, number, number] = [-1, -1, -1];
  const parsed = parseHexRGB(hex, sentinel);
  return parsed[0] < 0 ? null : parsed;
}

function clampNum(v: number | undefined, fallback: number, min: number, max: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return n < min ? min : n > max ? max : n;
}

export function buildCosmeticKitGpuRecord(
  kit: Partial<SPACosmeticKit>,
  lutRow: number
): CosmeticKitGpuRecord {
  const fx = normalizeSPACosmeticKitExtendedFX(kit.extendedFx);
  const resolvedPat = resolveCosmeticPattern(kit.patternType, kit.patternKey);
  const full: SPACosmeticKit = {
    id: kit.id ?? 0,
    wireId: kit.wireId ?? 0,
    slug: kit.slug ?? '',
    displayName: kit.displayName ?? '',
    rarity: kit.rarity ?? 'common',
    teamFactionKey: (kit.teamFactionKey ?? '').trim().toLowerCase(),
    primaryHex: kit.primaryHex ?? '',
    secondaryHex: kit.secondaryHex ?? '',
    emissiveHex: kit.emissiveHex ?? '',
    emissiveGain: clampNum(kit.emissiveGain, 1.0, 0.0, 8.0),
    roughnessBias: clampNum(kit.roughnessBias, 0.0, -0.5, 0.5),
    metallicBias: clampNum(kit.metallicBias, 0.0, -0.5, 0.5),
    finishMode: Math.round(clampNum(kit.finishMode, 0, 0, 10)),
    patternType: resolvedPat.patternType,
    patternKey: resolvedPat.patternKey,
    patternScale: clampNum(kit.patternScale, 1.0, 0.05, 16.0),
    animSpeed: clampNum(kit.animSpeed, 0.0, 0.0, 10.0),
    wearAmount: clampNum(kit.wearAmount, 0.0, 0.0, 1.0),
    glbAssetUrl: kit.glbAssetUrl ?? '',
    shieldPattern: Math.round(clampNum(kit.shieldPattern, 0, 0, 9)),
    shieldHexScale: clampNum(kit.shieldHexScale, 1.0, 0.05, 16.0),
    shieldPulseSpeed: clampNum(kit.shieldPulseSpeed, 1.0, 0.0, 10.0),
    shieldFresnelPower: clampNum(kit.shieldFresnelPower, 2.4, 0.25, 8.0),
    shieldImpactHex: kit.shieldImpactHex ?? '',
    trailCoreHex: kit.trailCoreHex ?? '',
    trailOuterHex: kit.trailOuterHex ?? '',
    trailWidthScale: clampNum(kit.trailWidthScale, 1.0, 0.05, 4.0),
    trailLengthScale: clampNum(kit.trailLengthScale, 1.0, 0.05, 4.0),
    trailStyle: Math.round(clampNum(kit.trailStyle, 0, 0, 9)),
    projCoreHex: kit.projCoreHex ?? '',
    projGlowHex: kit.projGlowHex ?? '',
    tracerHex: kit.tracerHex ?? '',
    muzzleHex: kit.muzzleHex ?? '',
    explosionHex: kit.explosionHex ?? '',
    cardBgPreset: kit.cardBgPreset ?? 'nebula',
    cardBgHex1: kit.cardBgHex1 ?? '',
    cardBgHex2: kit.cardBgHex2 ?? '',
    cardOverlayPreset: kit.cardOverlayPreset ?? 'none',
    cardFramePreset: kit.cardFramePreset ?? 'standard',
    cardFoilIntensity: clampNum(kit.cardFoilIntensity, 0.35, 0.0, 1.0),
    extendedFx: fx,
    isActive: kit.isActive ?? true,
    createdAt: kit.createdAt,
    updatedAt: kit.updatedAt,
  };

  return {
    kit: full,
    fx,
    wireId: full.wireId,
    lutRow,
    primaryRgb: parseOptionalHex(full.primaryHex),
    secondaryRgb: parseOptionalHex(full.secondaryHex),
    tertiaryRgb: parseOptionalHex(fx.tertiaryHex),
    emissiveRgb: parseOptionalHex(full.emissiveHex),
    decalRgb: parseOptionalHex(fx.decalColorHex),
    emissiveGain: full.emissiveGain,
    roughnessBias: full.roughnessBias,
    metallicBias: full.metallicBias,
    finishMode: full.finishMode,
    patternType: full.patternType,
    patternKey: resolvedPat.patternKey,
    patternScale: full.patternScale,
    animSpeed: full.animSpeed,
    wearAmount: full.wearAmount,
    shieldPattern: full.shieldPattern,
    shieldHexScale: full.shieldHexScale,
    shieldPulseSpeed: full.shieldPulseSpeed,
    shieldFresnelPower: full.shieldFresnelPower,
    shieldImpactRgb: parseOptionalHex(full.shieldImpactHex),
    trailCoreRgb: parseOptionalHex(full.trailCoreHex),
    trailOuterRgb: parseOptionalHex(full.trailOuterHex),
    trailWidthScale: full.trailWidthScale,
    trailLengthScale: full.trailLengthScale,
    trailStyle: full.trailStyle,
    projCoreRgb: parseOptionalHex(full.projCoreHex),
    projGlowRgb: parseOptionalHex(full.projGlowHex),
    tracerRgb: parseOptionalHex(full.tracerHex),
    muzzleRgb: parseOptionalHex(full.muzzleHex),
    explosionRgb: parseOptionalHex(full.explosionHex),
    explosionSecondaryRgb: parseOptionalHex(fx.explosionSecondaryHex),
  };
}

function writeLutRow(data: Float32Array, row: number, rec: CosmeticKitGpuRecord | null): void {
  const base = row * COSMETIC_LUT_WIDTH * 4;
  if (!rec) {
    // Row 0 default: unset RGB sentinels (-1), neutral PBR biases, emissive gain 1
    data[base + 0] = UNSET_RGB[0];
    data[base + 1] = UNSET_RGB[1];
    data[base + 2] = UNSET_RGB[2];
    data[base + 3] = 0.0;

    data[base + 4] = UNSET_RGB[0];
    data[base + 5] = UNSET_RGB[1];
    data[base + 6] = UNSET_RGB[2];
    data[base + 7] = 0.0;

    data[base + 8] = UNSET_RGB[0];
    data[base + 9] = UNSET_RGB[1];
    data[base + 10] = UNSET_RGB[2];
    data[base + 11] = 1.0;

    data[base + 12] = 0.0;
    data[base + 13] = 0.0;
    data[base + 14] = 1.0;
    data[base + 15] = 0.0;

    data[base + 16] = 0.0;
    data[base + 17] = 0.0;
    data[base + 18] = 0.0;
    data[base + 19] = 0.82;

    data[base + 20] = UNSET_RGB[0];
    data[base + 21] = UNSET_RGB[1];
    data[base + 22] = UNSET_RGB[2];
    data[base + 23] = 0.0;

    data[base + 24] = 0.0;
    data[base + 25] = 0.0;
    data[base + 26] = 1.0;
    data[base + 27] = 0.0;

    data[base + 28] = 0.0;
    data[base + 29] = 1.0;
    data[base + 30] = 0.0;
    data[base + 31] = 0.0;

    data[base + 32] = UNSET_RGB[0];
    data[base + 33] = UNSET_RGB[1];
    data[base + 34] = UNSET_RGB[2];
    data[base + 35] = 0.0;
    return;
  }

  const p = rec.primaryRgb ?? UNSET_RGB;
  const s = rec.secondaryRgb ?? UNSET_RGB;
  const e = rec.emissiveRgb ?? UNSET_RGB;
  const t = rec.tertiaryRgb ?? UNSET_RGB;
  const dc = rec.decalRgb ?? UNSET_RGB;
  const fx = rec.fx;

  // Texel 0: primary.rgb, roughness_bias
  data[base + 0] = p[0];
  data[base + 1] = p[1];
  data[base + 2] = p[2];
  data[base + 3] = rec.roughnessBias;

  // Texel 1: secondary.rgb, metallic_bias
  data[base + 4] = s[0];
  data[base + 5] = s[1];
  data[base + 6] = s[2];
  data[base + 7] = rec.metallicBias;

  // Texel 2: emissive.rgb, emissive_gain
  data[base + 8] = e[0];
  data[base + 9] = e[1];
  data[base + 10] = e[2];
  data[base + 11] = rec.emissiveGain;

  // Texel 3: finish_mode, pattern_type, pattern_scale, anim_speed
  data[base + 12] = rec.finishMode;
  data[base + 13] = rec.patternType;
  data[base + 14] = rec.patternScale;
  data[base + 15] = rec.animSpeed;

  // Texel 4: wear_amount, grime_amount, scorch_amount, paint_opacity
  data[base + 16] = rec.wearAmount;
  data[base + 17] = fx.grimeAmount;
  data[base + 18] = fx.scorchAmount;
  data[base + 19] = fx.paintOpacity;

  // Texel 5: tertiary.rgb, pattern_angle_rad
  data[base + 20] = t[0];
  data[base + 21] = t[1];
  data[base + 22] = t[2];
  data[base + 23] = (fx.patternAngleDeg * Math.PI) / 180;

  // Texel 6: pattern_offset_x, pattern_offset_y, pattern_contrast, pattern_invert
  data[base + 24] = fx.patternOffsetX;
  data[base + 25] = fx.patternOffsetY;
  data[base + 26] = fx.patternContrast;
  data[base + 27] = fx.patternInvert ? 1.0 : 0.0;

  // Texel 7: decal_type, decal_scale, decal_offset_y, clearcoat_strength
  data[base + 28] = fx.decalType;
  data[base + 29] = fx.decalScale;
  data[base + 30] = fx.decalOffsetY;
  data[base + 31] = fx.clearcoatStrength;

  // Texel 8: decal_color.rgb, wear_tint_mode
  data[base + 32] = dc[0];
  data[base + 33] = dc[1];
  data[base + 34] = dc[2];
  data[base + 35] = fx.wearTintMode;
}

// --- Faction Crest Registry (Hydrated off-tick from LoreNation[] so 60Hz shields stay O(1)) ---

const factionCrestByKey = new Map<string, string>();

export function hydrateFactionCrestMap(
  nations: readonly { nationKey: string; symbolAssetKey?: string }[]
): void {
  factionCrestByKey.clear();
  for (let i = 0; i < nations.length; i++) {
    const n = nations[i];
    const key = (n.nationKey || '').trim().toLowerCase();
    const sym = (n.symbolAssetKey || '').trim();
    if (key && sym) {
      factionCrestByKey.set(key, sym);
    }
  }
}

export function resolveFactionCrestAssetKey(factionKey?: string | null): string {
  if (!factionKey) return '';
  return factionCrestByKey.get(factionKey.trim().toLowerCase()) ?? '';
}

export function resolveKitShieldCrestAssetKey(
  kit: Partial<SPACosmeticKit> | null | undefined,
  fallbackFactionSymbolKey?: string | null
): string {
  if (!kit) return '';
  const fx = normalizeSPACosmeticKitExtendedFX(kit.extendedFx);
  if (fx.shieldCrestMode <= 0 || fx.shieldCrestSource === 'none') return '';
  if (fx.shieldCrestSource === 'custom') {
    return fx.shieldCrestAssetKey;
  }
  // source === 'faction'
  if (kit.teamFactionKey) {
    const fromTeam = resolveFactionCrestAssetKey(kit.teamFactionKey);
    if (fromTeam) return fromTeam;
  }
  return (fallbackFactionSymbolKey || '').trim();
}

// --- Singleton Off-Tick Hydrated Kit Table ---

let catalogVersion = 0;
let lutRevision = 1;
let orderedRecords: CosmeticKitGpuRecord[] = [];
const recordsByWireId = new Map<number, CosmeticKitGpuRecord>();
const recordsById = new Map<number, CosmeticKitGpuRecord>();
let packedLutData = new Float32Array(COSMETIC_LUT_WIDTH * 4);
let packedLutRows = 1;
writeLutRow(packedLutData, 0, null);

type CatalogListener = (version: number) => void;
const listeners = new Set<CatalogListener>();

export function hydrateCosmeticKitTable(kits: readonly SPACosmeticKit[], version: number): void {
  recordsByWireId.clear();
  recordsById.clear();
  orderedRecords = [];

  const activeKits = kits
    .filter((k) => k && k.wireId > 0 && k.isActive !== false)
    .slice()
    .sort((a, b) => a.wireId - b.wireId);

  const rowCount = activeKits.length + 1;
  const buf = new Float32Array(COSMETIC_LUT_WIDTH * rowCount * 4);
  writeLutRow(buf, 0, null);

  for (let i = 0; i < activeKits.length; i++) {
    const row = i + 1;
    const rec = buildCosmeticKitGpuRecord(activeKits[i], row);
    orderedRecords.push(rec);
    recordsByWireId.set(rec.wireId, rec);
    if (rec.kit.id > 0) {
      recordsById.set(rec.kit.id, rec);
    }
    writeLutRow(buf, row, rec);
  }

  packedLutData = buf;
  packedLutRows = rowCount;
  catalogVersion = version > 0 ? version : catalogVersion + 1;
  lutRevision++;

  for (const fn of listeners) {
    try {
      fn(catalogVersion);
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function resolveCosmeticKit(wireId: number | undefined): CosmeticKitGpuRecord | null {
  if (!wireId || wireId <= 0) return null;
  return recordsByWireId.get(wireId) ?? null;
}

export function resolveCosmeticKitById(id: number | undefined): CosmeticKitGpuRecord | null {
  if (!id || id <= 0) return null;
  return recordsById.get(id) ?? null;
}

export function getCosmeticKitLutRow(wireId: number | undefined): number {
  if (!wireId || wireId <= 0) return 0;
  return recordsByWireId.get(wireId)?.lutRow ?? 0;
}

export function getCosmeticCatalogVersion(): number {
  return catalogVersion;
}

export function getAllCosmeticKits(): readonly SPACosmeticKit[] {
  return orderedRecords.map((r) => r.kit);
}

export function subscribeCosmeticKits(listener: CatalogListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// --- Per-WebGL2-Context GPU Texture Sync ---

export interface CosmeticKitLutGlState {
  tex: WebGLTexture | null;
  uploadedRevision: number;
  uploadedDraftSig: string;
  rows: number;
  draftRow: number;
}

export function createCosmeticKitLutGlState(): CosmeticKitLutGlState {
  return {
    tex: null,
    uploadedRevision: -1,
    uploadedDraftSig: '',
    rows: 0,
    draftRow: 0,
  };
}

function uploadFloatLutTexture(
  gl: WebGL2RenderingContext,
  tex: WebGLTexture,
  data: Float32Array,
  rows: number
): void {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA16F,
    COSMETIC_LUT_WIDTH,
    rows,
    0,
    gl.RGBA,
    gl.FLOAT,
    data
  );
  if (gl.getError() !== gl.NO_ERROR) {
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA32F,
      COSMETIC_LUT_WIDTH,
      rows,
      0,
      gl.RGBA,
      gl.FLOAT,
      data
    );
  }
}

function draftKitSignature(draft: Partial<SPACosmeticKit> | null | undefined): string {
  if (!draft) return '';
  const fx = normalizeSPACosmeticKitExtendedFX(draft.extendedFx);
  return [
    draft.primaryHex ?? '',
    draft.secondaryHex ?? '',
    draft.emissiveHex ?? '',
    draft.emissiveGain ?? 1,
    draft.roughnessBias ?? 0,
    draft.metallicBias ?? 0,
    draft.finishMode ?? 0,
    draft.patternType ?? 0,
    draft.patternScale ?? 1,
    draft.animSpeed ?? 0,
    draft.wearAmount ?? 0,
    fx.tertiaryHex,
    fx.paintOpacity,
    fx.patternAngleDeg,
    fx.patternOffsetX,
    fx.patternOffsetY,
    fx.patternContrast,
    fx.patternInvert ? 1 : 0,
    fx.grimeAmount,
    fx.scorchAmount,
    fx.wearTintMode,
    fx.decalType,
    fx.decalScale,
    fx.decalOffsetY,
    fx.decalColorHex,
    fx.clearcoatStrength,
  ].join('|');
}

export function syncCosmeticKitLutTexture(
  gl: WebGL2RenderingContext,
  state: CosmeticKitLutGlState,
  draftKit?: Partial<SPACosmeticKit> | null
): WebGLTexture | null {
  const sig = draftKitSignature(draftKit);
  if (
    state.tex &&
    state.uploadedRevision === lutRevision &&
    state.uploadedDraftSig === sig
  ) {
    return state.tex;
  }

  if (!state.tex) {
    state.tex = gl.createTexture();
    if (!state.tex) return null;
  }

  if (draftKit) {
    const totalRows = packedLutRows + 1;
    const combined = new Float32Array(COSMETIC_LUT_WIDTH * totalRows * 4);
    combined.set(packedLutData, 0);
    const draftRec = buildCosmeticKitGpuRecord(draftKit, packedLutRows);
    writeLutRow(combined, packedLutRows, draftRec);
    uploadFloatLutTexture(gl, state.tex, combined, totalRows);
    state.rows = totalRows;
    state.draftRow = packedLutRows;
  } else {
    uploadFloatLutTexture(gl, state.tex, packedLutData, packedLutRows);
    state.rows = packedLutRows;
    state.draftRow = 0;
  }

  state.uploadedRevision = lutRevision;
  state.uploadedDraftSig = sig;
  return state.tex;
}

export function getActiveCosmeticAtlasPatternTypes(): number[] {
  const out: number[] = [];
  for (const rec of recordsByWireId.values()) {
    if (rec.patternType >= 40 && rec.patternType <= 64) {
      out.push(rec.patternType);
    }
  }
  return out;
}

export function destroyCosmeticKitLutGlState(
  gl: WebGL2RenderingContext,
  state: CosmeticKitLutGlState
): void {
  if (state.tex) {
    gl.deleteTexture(state.tex);
    state.tex = null;
  }
  state.uploadedRevision = -1;
  state.uploadedDraftSig = '';
  state.rows = 0;
  state.draftRow = 0;
}

// --- Shared GLSL ES 3.00 Hull Livery, 16 Patterns, 11 PBR Finishes, 9 Decals & 3-Channel Weathering ---
// Used identically by INSTANCED_SHIP_FS (Arena), MESH_3D_FS (.glb), HANGAR_SHIP_FS (Studio), and ShipThumbnailBaker.

export const COSMETIC_KIT_LIVERY_GLSL = /* glsl */ `
struct CosmeticKitEval {
  vec3 albedo;
  float roughness;
  float metallic;
  vec3 emissiveColor;
  float emissiveGain;
  float patternEmissiveAdd;
  float hasKit;
  float hasEmissiveColor;
  float alphaMult;
};

float _ckHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float _ckNoise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(_ckHash21(i), _ckHash21(i + vec2(1.0, 0.0)), u.x),
    mix(_ckHash21(i + vec2(0.0, 1.0)), _ckHash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float _ckHexDist(vec2 p) {
  p = abs(p);
  return max(dot(p, normalize(vec2(1.0, 1.7320508))), p.x);
}

float _ckHexGridMask(vec2 uv) {
  vec2 r = vec2(1.0, 1.7320508);
  vec2 h = r * 0.5;
  vec2 a = mod(uv, r) - h;
  vec2 b = mod(uv - h, r) - h;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  float edge = 0.5 - _ckHexDist(gv);
  return smoothstep(0.03, 0.09, edge);
}

float _ckSdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.0001), 0.0, 1.0);
  return length(pa - ba * h);
}

float _ckEvalDecal(int decalType, vec2 p) {
  if (decalType <= 0) return 0.0;
  if (decalType == 1) {
    // 1: Ace 5-point Star
    float a = atan(p.y, p.x) + 1.5707963;
    float seg = 6.2831853 / 5.0;
    float r = length(p);
    float ha = abs(mod(a + seg * 0.5, seg) - seg * 0.5);
    float starR = mix(0.18, 0.44, pow(max(0.0, cos(ha * 2.5)), 2.2));
    return 1.0 - smoothstep(starR - 0.025, starR + 0.025, r);
  }
  if (decalType == 2) {
    // 2: Twin Tactical Chevrons
    vec2 ap = vec2(abs(p.x), p.y);
    float d1 = abs((ap.y + 0.08) + ap.x * 0.85);
    float d2 = abs((ap.y - 0.14) + ap.x * 0.85);
    float b = step(ap.x, 0.40);
    return b * clamp((1.0 - smoothstep(0.04, 0.065, d1)) + (1.0 - smoothstep(0.04, 0.065, d2)), 0.0, 1.0);
  }
  if (decalType == 3) {
    // 3: Stylized Corsair Skull
    float cranium = 1.0 - smoothstep(0.28, 0.31, length(p - vec2(0.0, -0.05)));
    float jaw = (1.0 - smoothstep(0.16, 0.19, abs(p.x))) * (1.0 - smoothstep(0.14, 0.17, abs(p.y - 0.22)));
    float eyes = 1.0 - smoothstep(0.065, 0.085, length(vec2(abs(p.x) - 0.11, p.y + 0.04)));
    float nose = 1.0 - smoothstep(0.04, 0.055, length(p - vec2(0.0, 0.08)));
    return clamp(max(cranium, jaw) - eyes - nose, 0.0, 1.0);
  }
  if (decalType == 4) {
    // 4: Lightning Bolt
    float d1 = _ckSdSegment(p, vec2(0.14, -0.42), vec2(-0.14, 0.02));
    float d2 = _ckSdSegment(p, vec2(-0.14, 0.02), vec2(0.12, 0.02));
    float d3 = _ckSdSegment(p, vec2(0.12, 0.02), vec2(-0.14, 0.42));
    return 1.0 - smoothstep(0.045, 0.07, min(d1, min(d2, d3)));
  }
  if (decalType == 5) {
    // 5: Symmetric Triple Wing Stripes
    float ax = abs(p.x);
    float inSpan = smoothstep(0.10, 0.13, ax) * (1.0 - smoothstep(0.46, 0.49, ax));
    float s1 = 1.0 - smoothstep(0.032, 0.05, abs(p.y + 0.14));
    float s2 = 1.0 - smoothstep(0.032, 0.05, abs(p.y));
    float s3 = 1.0 - smoothstep(0.032, 0.05, abs(p.y - 0.14));
    return inSpan * clamp(s1 + s2 + s3, 0.0, 1.0);
  }
  if (decalType == 6) {
    // 6: Nose Shark / War-Paint Jaws
    float ax = abs(p.x);
    float arch = p.y - (ax * ax * 1.4 - 0.16);
    float mouth = smoothstep(-0.02, 0.02, arch) * (1.0 - smoothstep(0.16, 0.20, arch)) * (1.0 - smoothstep(0.38, 0.42, ax));
    float teeth = step(0.45, fract(ax * 14.0)) * (1.0 - smoothstep(0.07, 0.09, abs(arch - 0.08)));
    return clamp(mouth * (0.45 + 0.55 * teeth), 0.0, 1.0);
  }
  if (decalType == 7) {
    // 7: Tactical Reticle
    float r = length(p);
    float ring = 1.0 - smoothstep(0.028, 0.048, abs(r - 0.30));
    float ticks = (1.0 - smoothstep(0.02, 0.035, min(abs(p.x), abs(p.y)))) * smoothstep(0.16, 0.19, r) * (1.0 - smoothstep(0.42, 0.45, r));
    float dotC = 1.0 - smoothstep(0.05, 0.07, r);
    return clamp(ring + ticks + dotC, 0.0, 1.0);
  }
  // 8: Royal Crown
  vec2 ap = vec2(abs(p.x), p.y);
  float base = (1.0 - smoothstep(0.32, 0.35, ap.x)) * (1.0 - smoothstep(0.06, 0.08, abs(ap.y - 0.18)));
  float p1 = 1.0 - smoothstep(0.05, 0.075, _ckSdSegment(ap, vec2(0.0, -0.26), vec2(0.14, 0.16)));
  float p2 = 1.0 - smoothstep(0.05, 0.075, _ckSdSegment(ap, vec2(0.32, -0.18), vec2(0.28, 0.16)));
  float p3 = 1.0 - smoothstep(0.05, 0.075, _ckSdSegment(ap, vec2(0.14, 0.16), vec2(0.32, -0.18)));
  return clamp(max(base, max(p1, max(p2, p3))), 0.0, 1.0);
}

CosmeticKitEval evalCosmeticKitHull(
  sampler2D lutTex,
  sampler2DArray patternAtlasTex,
  int lutRow,
  vec2 uv,
  vec3 baseAlbedo,
  float baseLuma,
  vec3 factionLin,
  float teamPaintMask,
  float inRoughness,
  float inMetallic,
  vec3 worldN,
  vec3 viewDir,
  float timeSec
) {
  CosmeticKitEval res;
  res.albedo = baseAlbedo;
  res.roughness = inRoughness;
  res.metallic = inMetallic;
  res.emissiveColor = baseAlbedo;
  res.emissiveGain = 1.0;
  res.patternEmissiveAdd = 0.0;
  res.hasKit = 0.0;
  res.hasEmissiveColor = 0.0;
  res.alphaMult = 1.0;

  if (lutRow <= 0) {
    vec3 paintedPanel = factionLin * (0.35 + 1.35 * baseLuma);
    res.albedo = mix(baseAlbedo, paintedPanel, clamp(teamPaintMask * 0.55, 0.0, 0.88));
    return res;
  }

  vec4 t0 = texelFetch(lutTex, ivec2(0, lutRow), 0); // primary.rgb, roughness_bias
  vec4 t1 = texelFetch(lutTex, ivec2(1, lutRow), 0); // secondary.rgb, metallic_bias
  vec4 t2 = texelFetch(lutTex, ivec2(2, lutRow), 0); // emissive.rgb, emissive_gain
  vec4 t3 = texelFetch(lutTex, ivec2(3, lutRow), 0); // finish_mode, pattern_type, pattern_scale, anim_speed
  vec4 t4 = texelFetch(lutTex, ivec2(4, lutRow), 0); // wear_amount, grime_amount, scorch_amount, paint_opacity
  vec4 t5 = texelFetch(lutTex, ivec2(5, lutRow), 0); // tertiary.rgb, pattern_angle_rad
  vec4 t6 = texelFetch(lutTex, ivec2(6, lutRow), 0); // pattern_offset_x, pattern_offset_y, pattern_contrast, pattern_invert
  vec4 t7 = texelFetch(lutTex, ivec2(7, lutRow), 0); // decal_type, decal_scale, decal_offset_y, clearcoat_strength
  vec4 t8 = texelFetch(lutTex, ivec2(8, lutRow), 0); // decal_color.rgb, wear_tint_mode

  res.hasKit = 1.0;

  bool hasPrimary = t0.r >= -0.5;
  bool hasSecondary = t1.r >= -0.5;
  bool hasEmissive = t2.r >= -0.5;
  bool hasTertiary = t5.r >= -0.5;
  bool hasDecalColor = t8.r >= -0.5;

  vec3 primaryLin = hasPrimary ? pow(max(t0.rgb, vec3(0.0)), vec3(2.2)) : factionLin;
  vec3 secondaryLin = hasSecondary ? pow(max(t1.rgb, vec3(0.0)), vec3(2.2)) : (primaryLin * 0.34);
  vec3 tertiaryLin = hasTertiary ? pow(max(t5.rgb, vec3(0.0)), vec3(2.2)) : mix(primaryLin, vec3(1.0), 0.38);

  int finishMode = int(floor(t3.x + 0.5));
  int patternType = int(floor(t3.y + 0.5));
  float patternScale = max(0.05, t3.z);
  float animSpeed = max(0.0, t3.w);
  float wearAmount = clamp(t4.x, 0.0, 1.0);
  float grimeAmount = clamp(t4.y, 0.0, 1.0);
  float scorchAmount = clamp(t4.z, 0.0, 1.0);
  float paintOpacity = clamp(t4.w, 0.0, 1.0);

  // Pattern UV transform (offset + rotation)
  vec2 centeredUv = uv - vec2(0.5) - t6.xy;
  float ca = cos(t5.w);
  float sa = sin(t5.w);
  vec2 pUv = vec2(centeredUv.x * ca - centeredUv.y * sa, centeredUv.x * sa + centeredUv.y * ca) + vec2(0.5);

  float patMask = 0.0;
  float trimMask = 0.0;
  float weaveRelief = 0.5;
  float patternGlow = 0.0;

  if (patternType == 0) {
    patMask = smoothstep(0.32, 0.58, baseLuma);
  } else if (patternType == 1) {
    float ax = abs(pUv.x - 0.5) * patternScale;
    float centerStripe = 1.0 - smoothstep(0.04, 0.068, ax);
    float twinStripe = 1.0 - smoothstep(0.015, 0.032, abs(ax - 0.135));
    patMask = clamp(max(centerStripe, twinStripe), 0.0, 1.0);
  } else if (patternType == 2) {
    float chev = fract((pUv.y * 4.5 + abs(pUv.x - 0.5) * 4.5) * patternScale);
    patMask = smoothstep(0.45, 0.52, chev) * (1.0 - smoothstep(0.92, 0.98, chev));
  } else if (patternType == 3) {
    vec2 cell = floor(pUv * (6.0 * patternScale));
    float h = _ckHash21(cell + floor(pUv * (3.0 * patternScale)) * 0.37);
    patMask = step(0.52, h);
  } else if (patternType == 4) {
    patMask = 1.0 - _ckHexGridMask(pUv * (9.0 * patternScale));
  } else if (patternType == 5) {
    patMask = smoothstep(0.15, 0.85, clamp((pUv.y - 0.5) * patternScale + 0.5, 0.0, 1.0));
  } else if (patternType == 6) {
    float flow = timeSec * max(animSpeed, 0.45);
    float waveA = sin((pUv.x * 10.0 + pUv.y * 6.0) * patternScale - flow * 2.4);
    float waveB = cos((pUv.x * 7.0 - pUv.y * 11.0) * patternScale + flow * 1.7);
    float vein = pow(clamp(1.0 - abs(waveA + waveB) * 0.55, 0.0, 1.0), 5.0);
    patMask = vein;
    patternGlow = vein * 0.85;
  } else if (patternType == 7) {
    float flow = timeSec * max(animSpeed, 0.6);
    float scan = 0.5 + 0.5 * sin(pUv.y * 38.0 * patternScale - flow * 4.5);
    float sweep = pow(0.5 + 0.5 * sin((pUv.x + pUv.y) * 5.0 * patternScale - flow * 1.8), 3.0);
    patMask = clamp(scan * 0.45 + sweep * 0.65, 0.0, 1.0);
    patternGlow = sweep * 0.35;
  } else if (patternType == 8) {
    // 8: Digital Tigerstripe
    vec2 q = floor(vec2(pUv.x * 14.0, pUv.y * 7.0) * patternScale);
    float wave = sin(q.x * 0.55 + _ckHash21(vec2(q.y, 3.1)) * 6.2831);
    patMask = smoothstep(0.15, 0.45, wave * 0.5 + 0.5) * step(0.32, _ckHash21(q));
  } else if (patternType == 9) {
    // 9: Dazzle Naval Camo (high-contrast intersecting geometric wedges)
    float s1 = step(0.5, fract((pUv.x * 2.4 + pUv.y * 3.8) * patternScale));
    float s2 = step(0.5, fract((pUv.x * 3.6 - pUv.y * 2.1) * patternScale));
    patMask = abs(s1 - s2);
  } else if (patternType == 10) {
    // 10: Animated Circuit Traces
    vec2 grid = pUv * (10.0 * patternScale);
    vec2 gId = floor(grid);
    vec2 gUv = fract(grid);
    float dir = step(0.5, _ckHash21(gId));
    float line = 1.0 - smoothstep(0.06, 0.11, dir > 0.5 ? abs(gUv.x - 0.5) : abs(gUv.y - 0.5));
    float node = 1.0 - smoothstep(0.12, 0.17, length(gUv - 0.5));
    float pulse = 0.5 + 0.5 * sin((gId.x + gId.y) * 1.4 - timeSec * max(animSpeed, 0.8) * 3.2);
    patMask = clamp(max(line, node), 0.0, 1.0);
    patternGlow = patMask * pow(pulse, 2.5) * 0.78;
  } else if (patternType == 11) {
    // 11: Carbon Twill Weave
    vec2 w = pUv * (28.0 * patternScale);
    float diag = fract((w.x + w.y) * 0.5);
    float cell = step(0.5, fract(w.x)) * step(0.5, diag) + (1.0 - step(0.5, fract(w.x))) * (1.0 - step(0.5, diag));
    patMask = clamp(cell * 0.65 + 0.2 * sin(w.x * 6.2831) * sin(w.y * 6.2831), 0.0, 1.0);
  } else if (patternType == 12) {
    // 12: Damascus / Liquid Metal Swirls
    vec2 q = pUv * (5.5 * patternScale);
    float n = _ckNoise2D(q + vec2(_ckNoise2D(q * 1.7), _ckNoise2D(q * 2.1 + 4.3)));
    patMask = 0.5 + 0.5 * sin(n * 18.0 + (pUv.x + pUv.y) * 6.0);
  } else if (patternType == 13) {
    // 13: Galaxy / Starfield Portal (Anim)
    float flow = timeSec * max(animSpeed, 0.25);
    vec2 sp = pUv * (6.0 * patternScale) + vec2(flow * 0.12, -flow * 0.08);
    float neb = _ckNoise2D(sp) * 0.65 + _ckNoise2D(sp * 2.3 + 5.1) * 0.35;
    vec2 starCell = floor(pUv * (24.0 * patternScale));
    float starRnd = _ckHash21(starCell);
    float star = step(0.955, starRnd) * (0.65 + 0.35 * sin(timeSec * 4.5 + starRnd * 50.0));
    patMask = clamp(neb, 0.0, 1.0);
    patternGlow = star * 1.35 + smoothstep(0.65, 0.92, neb) * 0.28;
  } else if (patternType == 14) {
    // 14: Industrial Stencil Bands
    float bandA = (1.0 - smoothstep(0.06, 0.08, abs(pUv.y - 0.28))) * step(0.18, fract(pUv.x * 6.0 * patternScale));
    float bandB = (1.0 - smoothstep(0.03, 0.045, abs(pUv.y - 0.72)));
    patMask = clamp(max(bandA, bandB), 0.0, 1.0);
  } else if (patternType == 15) {
    // 15: Plasma Cracks (Anim)
    float flow = timeSec * max(animSpeed, 0.55);
    vec2 q = pUv * (7.5 * patternScale);
    float n1 = abs(_ckNoise2D(q + flow * 0.18) - 0.5);
    float n2 = abs(_ckNoise2D(q * 1.9 - flow * 0.24 + 7.2) - 0.5);
    float crack = pow(clamp(1.0 - min(n1, n2) * 8.5, 0.0, 1.0), 3.0);
    patMask = crack;
    patternGlow = crack * 1.15;
  } else if (patternType == 16) {
    // 16: Gingham Check (3-value woven check)
    vec2 g = fract(pUv * (8.0 * patternScale));
    float bx = step(0.5, g.x);
    float by = step(0.5, g.y);
    patMask = (bx + by) * 0.5;
    trimMask = (bx * by) * (1.0 - smoothstep(0.0, 0.08, min(abs(g.x - 0.5), abs(g.y - 0.5)))) * 0.45;
    weaveRelief = 0.44 + 0.12 * step(0.5, fract((pUv.x + pUv.y) * 64.0 * patternScale));
  } else if (patternType == 17) {
    // 17: Windowpane Grid
    vec2 g = abs(fract(pUv * (5.0 * patternScale)) - 0.5);
    float lx = 1.0 - smoothstep(0.022, 0.042, g.x);
    float ly = 1.0 - smoothstep(0.022, 0.042, g.y);
    patMask = clamp(max(lx, ly), 0.0, 1.0);
    trimMask = clamp(lx * ly, 0.0, 1.0) * 0.9;
    weaveRelief = 0.46 + 0.08 * sin((pUv.x + pUv.y) * 180.0 * patternScale);
  } else if (patternType == 18) {
    // 18: Houndstooth (classic notched 4-subcell twill)
    vec2 cell = fract(pUv * (6.0 * patternScale));
    float qx = step(0.5, cell.x);
    float qy = step(0.5, cell.y);
    vec2 sub = fract(cell * 2.0);
    float diag = step(sub.x + sub.y, 1.0);
    float toothA = (1.0 - qx) * (1.0 - qy);
    float toothB = qx * (1.0 - qy) * diag;
    float toothC = (1.0 - qx) * qy * (1.0 - diag);
    float notch = qx * qy * step(abs(sub.x - sub.y), 0.24) * step(sub.x + sub.y, 0.92);
    patMask = clamp(toothA + toothB + toothC + notch, 0.0, 1.0);
    trimMask = clamp(notch * 0.7, 0.0, 1.0);
    weaveRelief = 0.44 + 0.12 * step(0.5, fract((cell.x + cell.y) * 8.0));
  } else if (patternType == 19) {
    // 19: Linear Stripes — Hairline Pinstripes
    float u = fract(pUv.x * (18.0 * patternScale));
    float pin = 1.0 - smoothstep(0.05, 0.09, abs(u - 0.5));
    float alt = step(0.5, fract(pUv.x * (9.0 * patternScale)));
    patMask = pin * (1.0 - alt * 0.35);
    trimMask = pin * alt * 0.85;
  } else if (patternType == 20) {
    // 20: Linear Stripes — Candy Stripes
    float u = fract(pUv.x * (10.0 * patternScale));
    patMask = smoothstep(0.46, 0.54, u);
    trimMask = (1.0 - smoothstep(0.0, 0.05, abs(u - 0.5))) * 0.75;
  } else if (patternType == 21) {
    // 21: Linear Stripes — Awning / Regatta Stripes
    float u = fract(pUv.x * (4.0 * patternScale));
    patMask = smoothstep(0.47, 0.53, u);
    trimMask = 1.0 - smoothstep(0.03, 0.055, abs(u - 0.25));
  } else if (patternType == 22) {
    // 22: Linear Stripes — Broken / Ticking Stripes
    vec2 g = pUv * vec2(12.0, 6.0) * patternScale;
    float stripe = 1.0 - smoothstep(0.16, 0.22, abs(fract(g.x) - 0.5));
    float dash = step(0.24, fract(g.y + floor(g.x) * 0.37));
    patMask = stripe * dash;
    trimMask = stripe * (1.0 - dash) * step(0.06, fract(g.y + floor(g.x) * 0.37)) * 0.85;
  } else if (patternType == 23) {
    // 23: Chevron Zigzag Bands
    vec2 g = pUv * (6.0 * patternScale);
    float zig = abs(fract(g.x) - 0.5) * 2.0;
    float w = fract(g.y + zig * 0.75);
    patMask = smoothstep(0.45, 0.55, w);
    trimMask = (1.0 - smoothstep(0.0, 0.08, abs(w - 0.5))) * 0.8;
  } else if (patternType == 24) {
    // 24: Herringbone Weave
    vec2 g = pUv * vec2(10.0, 14.0) * patternScale;
    float col = floor(g.x);
    float parity = mod(col, 2.0);
    float localX = fract(g.x);
    float slope = parity > 0.5 ? (1.0 - localX) : localX;
    float w = fract(g.y + slope * 1.0);
    patMask = smoothstep(0.42, 0.58, w);
    trimMask = (1.0 - smoothstep(0.0, 0.09, abs(localX - 0.5))) * 0.25;
    weaveRelief = 0.38 + 0.24 * sin(w * 6.2831853);
  } else if (patternType == 25) {
    // 25: Bargello Flame Stitch
    vec2 g = pUv * vec2(18.0, 4.5) * patternScale;
    float col = floor(g.x);
    float flame = sin(col * 0.65) * 0.38 + sin(col * 1.3 + 1.2) * 0.16;
    float band = fract(g.y + flame);
    patMask = smoothstep(0.28, 0.36, band) * (1.0 - smoothstep(0.72, 0.80, band));
    trimMask = (1.0 - smoothstep(0.0, 0.11, abs(band - 0.54))) * 0.92;
    weaveRelief = 0.42 + 0.16 * step(0.5, fract(g.x));
  } else if (patternType == 26) {
    // 26: Greek Key / Meander Fretwork
    vec2 cell = floor(fract(pUv * (4.0 * patternScale)) * 8.0);
    int cx = int(cell.x);
    int cy = int(cell.y);
    bool key =
      (cy == 0) ||
      (cx == 0 && cy <= 6) ||
      (cy == 6 && cx <= 6) ||
      (cx == 6 && cy >= 2 && cy <= 6) ||
      (cy == 2 && cx >= 2 && cx <= 6) ||
      (cx == 2 && cy >= 2 && cy <= 4) ||
      (cy == 4 && cx >= 2 && cx <= 4);
    patMask = key ? 1.0 : 0.0;
    trimMask = (cy == 0 || cy == 7) ? 0.55 : 0.0;
  } else if (patternType == 27) {
    // 27: Honeycomb Hex
    vec2 uvH = pUv * (8.5 * patternScale);
    vec2 r = vec2(1.0, 1.7320508);
    vec2 h = r * 0.5;
    vec2 a = mod(uvH, r) - h;
    vec2 b = mod(uvH - h, r) - h;
    vec2 gv = dot(a, a) < dot(b, b) ? a : b;
    float d = 0.5 - _ckHexDist(gv);
    patMask = 1.0 - smoothstep(0.05, 0.10, d);
    trimMask = (1.0 - smoothstep(0.0, 0.045, abs(d - 0.15))) * 0.8;
    weaveRelief = 0.40 + 0.22 * smoothstep(0.05, 0.42, d);
  } else if (patternType == 28) {
    // 28: Trellis / Lattice
    vec2 g = pUv * (6.0 * patternScale);
    float d1 = abs(fract(g.x + g.y) - 0.5);
    float d2 = abs(fract(g.x - g.y) - 0.5);
    float bars = max(1.0 - smoothstep(0.055, 0.085, d1), 1.0 - smoothstep(0.055, 0.085, d2));
    float knot = 1.0 - smoothstep(0.09, 0.13, length(vec2(d1, d2)));
    patMask = clamp(bars, 0.0, 1.0);
    trimMask = clamp(knot, 0.0, 1.0);
  } else if (patternType == 29) {
    // 29: Polka Dot (half-drop stagger)
    vec2 g = pUv * (7.5 * patternScale);
    float row = floor(g.y);
    vec2 cell = fract(vec2(g.x + mod(row, 2.0) * 0.5, g.y)) - 0.5;
    float d = length(cell);
    patMask = 1.0 - smoothstep(0.24, 0.28, d);
    trimMask = (1.0 - smoothstep(0.0, 0.045, abs(d - 0.27))) * 0.75;
  } else if (patternType == 30) {
    // 30: Ombré Multi-Stop Silk Fade
    float t = clamp((pUv.y - 0.5) * patternScale + 0.5, 0.0, 1.0);
    float smoothT = smoothstep(0.05, 0.95, t);
    patMask = smoothT;
    trimMask = pow(smoothstep(0.55, 1.0, t), 1.4) * 0.72;
    weaveRelief = 0.46 + 0.08 * _ckNoise2D(pUv * 40.0);
  } else if (patternType == 31) {
    // 31: Moiré Optical Watered-Silk Interference
    float phase = timeSec * animSpeed * 1.4;
    vec2 c1 = (pUv - vec2(0.38, 0.45)) * (26.0 * patternScale);
    vec2 c2 = (pUv - vec2(0.62, 0.55)) * (27.4 * patternScale);
    float w1 = sin(length(c1) - phase);
    float w2 = sin(length(c2) + phase * 0.7);
    float inter = 0.5 + 0.5 * (w1 * w2);
    patMask = smoothstep(0.25, 0.80, inter);
    trimMask = pow(smoothstep(0.65, 1.0, inter), 2.0) * 0.65;
    weaveRelief = 0.36 + 0.28 * inter;
  } else if (patternType == 32) {
    // 32: Organic Woodland / Corsair Camouflage
    vec2 q = pUv * (5.2 * patternScale);
    float nA = _ckNoise2D(q + vec2(_ckNoise2D(q * 1.6), _ckNoise2D(q * 1.4 + 3.1)));
    float nB = _ckNoise2D(q * 1.45 + vec2(5.7, 2.3) + vec2(_ckNoise2D(q * 2.1)));
    patMask = smoothstep(0.44, 0.52, nA);
    trimMask = smoothstep(0.60, 0.68, nB) * 0.92;
  } else if (patternType == 33) {
    // 33: Animal Print — Leopard / Cheetah Rosette Spots
    vec2 q = pUv * (7.5 * patternScale);
    vec2 id = floor(q);
    vec2 f = fract(q) - 0.5;
    vec2 jitter = vec2(_ckHash21(id) - 0.5, _ckHash21(id + 17.3) - 0.5) * 0.42;
    vec2 dVec = f - jitter;
    float ang = atan(dVec.y, dVec.x);
    float r = length(dVec) + 0.055 * sin(ang * 3.0 + _ckHash21(id + 5.1) * 6.2831);
    float ring = (1.0 - smoothstep(0.18, 0.24, r)) * smoothstep(0.08, 0.13, r);
    float core = 1.0 - smoothstep(0.11, 0.16, r);
    patMask = clamp(ring, 0.0, 1.0);
    trimMask = clamp(core * 0.85, 0.0, 1.0);
  } else if (patternType == 34) {
    // 34: Animal Print — Tiger / Zebra Stripes
    vec2 q = pUv * vec2(3.5, 11.0) * patternScale;
    float warp = _ckNoise2D(vec2(q.x * 1.4, q.y * 0.5)) * 1.85;
    float s = sin((q.y + warp) * 3.14159);
    float width = 0.25 + 0.35 * _ckNoise2D(q * 0.9 + 4.2);
    patMask = smoothstep(width - 0.12, width + 0.12, s);
    trimMask = (1.0 - smoothstep(0.0, 0.14, abs(s - width))) * 0.45;
  } else if (patternType == 35) {
    // 35: Animal Print — Overlapping Reptile / Dragon Scales
    vec2 g = pUv * vec2(8.0, 10.0) * patternScale;
    float row = floor(g.y);
    vec2 cell = fract(vec2(g.x + mod(row, 2.0) * 0.5, g.y));
    float d0 = length(vec2(cell.x - 0.5, cell.y));
    float d1 = length(vec2(cell.x, cell.y - 0.5));
    float d2 = length(vec2(cell.x - 1.0, cell.y - 0.5));
    float scaleD = min(d0, min(d1, d2));
    patMask = smoothstep(0.32, 0.54, scaleD);
    trimMask = (1.0 - smoothstep(0.0, 0.065, abs(scaleD - 0.48))) * 0.9;
    weaveRelief = 0.26 + 0.48 * clamp(1.0 - scaleD * 1.4, 0.0, 1.0);
  } else if (patternType >= 40) {
    // 40..64: Atlas-backed Ornate Textile / Print (single TEXTURE_2D_ARRAY fetch)
    float layer = clamp(float(patternType - 40), 0.0, 24.0);
    vec3 atlasS = texture(patternAtlasTex, vec3(pUv * patternScale, layer)).rgb;
    patMask = atlasS.r;
    trimMask = atlasS.g;
    weaveRelief = atlasS.b;
  }

  // Pattern contrast & invert
  patMask = clamp((patMask - 0.5) * max(0.25, t6.z) + 0.5, 0.0, 1.0);
  if (t6.w > 0.5) {
    patMask = 1.0 - patMask;
  }

  vec3 liveryCol = mix(primaryLin, secondaryLin, patMask);

  // 3rd Trim / Piping Zone (explicit textile trimMask + panel highlights/seam trim)
  if (trimMask > 0.01) {
    liveryCol = mix(liveryCol, tertiaryLin, clamp(trimMask * 0.92, 0.0, 0.92));
  } else if (hasTertiary) {
    float seamTrim = (1.0 - smoothstep(0.0, 0.12, abs(patMask - 0.5))) * 0.45;
    float hiBevel = smoothstep(0.66, 0.90, baseLuma) * 0.65;
    liveryCol = mix(liveryCol, tertiaryLin, clamp(max(seamTrim, hiBevel), 0.0, 0.85));
  }

  // Subtle tactile woven textile relief shading (neutral at 0.5)
  if (abs(weaveRelief - 0.5) > 0.01) {
    liveryCol *= clamp(0.84 + 0.32 * weaveRelief, 0.72, 1.18);
  }

  // PBR finish modes (0..10) + roughness/metallic bias
  float rough = clamp(inRoughness + t0.a, 0.06, 0.96);
  float metal = clamp(inMetallic + t1.a, 0.0, 0.98);
  float ndotv = clamp(dot(normalize(worldN), normalize(viewDir)), 0.0, 1.0);
  float clearcoat = clamp(t7.w, 0.0, 1.0);

  if (finishMode == 1) {
    // Matte
    rough = clamp(max(rough, 0.78), 0.06, 0.96);
    metal = clamp(metal * 0.35, 0.0, 0.98);
  } else if (finishMode == 2) {
    // Anodized
    rough = clamp(min(rough, 0.34), 0.08, 0.96);
    metal = clamp(max(metal, 0.78), 0.0, 0.98);
  } else if (finishMode == 3) {
    // Chrome
    rough = clamp(min(rough, 0.14), 0.06, 0.96);
    metal = clamp(max(metal, 0.95), 0.0, 0.98);
  } else if (finishMode == 4) {
    // Iridescent
    float irid = pow(1.0 - ndotv, 1.6);
    liveryCol = mix(liveryCol, mix(secondaryLin, primaryLin * vec3(1.15, 0.92, 1.25), 0.5), irid * 0.75);
    rough = clamp(min(rough, 0.28), 0.06, 0.96);
    metal = clamp(max(metal, 0.72), 0.0, 0.98);
  } else if (finishMode == 5) {
    // Brushed Titanium
    float brush = _ckNoise2D(vec2(uv.x * 160.0, uv.y * 14.0));
    rough = clamp(0.24 + brush * 0.18, 0.08, 0.92);
    metal = clamp(max(metal, 0.88), 0.0, 0.98);
  } else if (finishMode == 6) {
    // Carbon Fiber
    vec2 cf = uv * 48.0;
    float weave = step(0.5, fract(cf.x)) * step(0.5, fract(cf.y)) + (1.0 - step(0.5, fract(cf.x))) * (1.0 - step(0.5, fract(cf.y)));
    liveryCol *= mix(0.68, 1.05, weave);
    rough = clamp(mix(0.22, 0.52, weave), 0.08, 0.92);
    metal = clamp(mix(0.35, 0.65, weave), 0.0, 0.95);
  } else if (finishMode == 7) {
    // Pearlescent Two-Tone
    float pearl = pow(1.0 - ndotv, 1.35);
    liveryCol = mix(liveryCol, tertiaryLin, pearl * 0.82);
    rough = clamp(min(rough, 0.22), 0.06, 0.96);
    metal = clamp(mix(metal, 0.55, 0.5), 0.0, 0.98);
  } else if (finishMode == 8) {
    // Gold / Copper Leaf
    liveryCol = mix(liveryCol, liveryCol * vec3(1.25, 0.96, 0.52), 0.55);
    rough = clamp(min(rough, 0.18), 0.06, 0.96);
    metal = clamp(max(metal, 0.94), 0.0, 0.98);
  } else if (finishMode == 9) {
    // Obsidian Clearcoat
    liveryCol *= 0.42;
    rough = clamp(min(rough, 0.10), 0.06, 0.96);
    metal = clamp(max(metal, 0.82), 0.0, 0.98);
    clearcoat = max(clearcoat, 0.85);
  } else if (finishMode == 10) {
    // Hard-Light Hologram
    float edge = pow(1.0 - ndotv, 1.8);
    float scan = 0.72 + 0.28 * sin(uv.y * 80.0 - timeSec * max(animSpeed, 1.0) * 6.0);
    patternGlow += (0.28 + edge * 1.15) * scan;
    res.alphaMult = clamp(0.36 + edge * 0.64, 0.30, 1.0);
    rough = 0.15;
    metal = 0.2;
  }

  if (clearcoat > 0.01) {
    rough = mix(rough, 0.09, clearcoat * 0.65);
  }

  float paintBlend = clamp(teamPaintMask * paintOpacity, 0.0, 0.94);
  vec3 shadedPaint = liveryCol * (0.35 + 1.35 * baseLuma);
  vec3 albedo = mix(baseAlbedo, shadedPaint, paintBlend);

  // Procedural Hull Decal Stamp
  int decalType = int(floor(t7.x + 0.5));
  if (decalType > 0) {
    vec2 dp = (uv - vec2(0.5, 0.5 + t7.z)) / max(0.2, t7.y);
    float dMask = _ckEvalDecal(decalType, dp);
    if (dMask > 0.01) {
      vec3 decalLin = hasDecalColor ? pow(max(t8.rgb, vec3(0.0)), vec3(2.2)) : tertiaryLin;
      albedo = mix(albedo, decalLin * (0.45 + 1.15 * baseLuma), dMask * 0.92);
      rough = mix(rough, 0.32, dMask * 0.5);
    }
  }

  // 3-Channel Weathering: Edge Chipping + Panel Grime + Battle Scorch
  if (wearAmount > 0.005) {
    float edgeCurve = clamp(length(worldN.xy) * 1.35, 0.0, 1.0);
    float chipNoise = _ckHash21(floor(uv * 96.0));
    float chipMask = smoothstep(1.0 - wearAmount * 0.85, 1.0, edgeCurve * 0.68 + chipNoise * 0.52) * wearAmount;
    int wearTint = int(floor(t8.w + 0.5));
    vec3 chipCol = vec3(0.42, 0.45, 0.50);
    if (wearTint == 1) {
      chipCol = vec3(0.06, 0.06, 0.07); // Burnt Carbon
    } else if (wearTint == 2) {
      chipCol = vec3(0.88, 0.68, 0.22); // Gold Kintsugi
    } else if (wearTint == 3) {
      chipCol = vec3(0.95, 0.38, 0.12); // Plasma Burn
      patternGlow += chipMask * 0.75;
    }
    albedo = mix(albedo, chipCol * (0.55 + 0.9 * baseLuma), chipMask * 0.85);
    rough = mix(rough, wearTint == 2 ? 0.16 : 0.28, chipMask * 0.7);
    metal = mix(metal, wearTint == 1 ? 0.12 : 0.88, chipMask * 0.7);
  }

  if (grimeAmount > 0.005) {
    float gNoise = _ckNoise2D(uv * 18.0) * 0.6 + _ckNoise2D(uv * 42.0) * 0.4;
    float crevice = (1.0 - smoothstep(0.18, 0.65, baseLuma)) * gNoise * grimeAmount;
    albedo = mix(albedo, vec3(0.05, 0.045, 0.04), clamp(crevice * 0.9, 0.0, 0.78));
    rough = mix(rough, 0.94, clamp(crevice, 0.0, 0.85));
    metal = mix(metal, 0.08, clamp(crevice * 0.8, 0.0, 0.8));
  }

  if (scorchAmount > 0.005) {
    float sNoise = _ckNoise2D(uv * 11.0 + vec2(3.1, 1.7));
    float aftBias = smoothstep(0.35, 0.95, uv.y);
    float scorch = clamp((aftBias * 0.7 + sNoise * 0.55) * scorchAmount, 0.0, 0.9);
    albedo *= (1.0 - scorch * 0.65);
    rough = mix(rough, 0.90, scorch * 0.75);
  }

  float emPulse = animSpeed > 0.001 ? (0.78 + 0.22 * sin(timeSec * animSpeed * 4.0)) : 1.0;
  res.albedo = albedo;
  res.roughness = rough;
  res.metallic = metal;
  if (hasEmissive) {
    res.emissiveColor = pow(max(t2.rgb, vec3(0.0)), vec3(2.2));
    res.hasEmissiveColor = 1.0;
  } else {
    res.emissiveColor = liveryCol;
  }
  res.emissiveGain = max(0.0, t2.a) * emPulse;
  res.patternEmissiveAdd = patternGlow * max(0.35, t2.a) * emPulse;
  return res;
}
`;
