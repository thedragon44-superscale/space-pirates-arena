// src/renderer/webgl2/cosmeticKit/cosmeticKitPacker.ts
// GPU record builder, 9-texel RGBA16F LUT row packer, and draft cache signature serializer.
import { parseHexRGB } from '../glUtils';
import {
  COSMETIC_LUT_WIDTH,
  type CosmeticKitGpuRecord,
  type RgbTuple,
  type SPACosmeticKit,
  clampNum,
  normalizeSPACosmeticKitExtendedFX,
  resolveCosmeticPattern,
} from './cosmeticKitTypes';

export const UNSET_RGB: RgbTuple = [-1.0, -1.0, -1.0];

export function parseOptionalHex(hex: string | undefined): RgbTuple | null {
  if (!hex || hex.trim().length < 6) return null;
  const sentinel: [number, number, number] = [-1, -1, -1];
  const parsed = parseHexRGB(hex, sentinel);
  return parsed[0] < 0 ? null : parsed;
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

export function writeLutRow(data: Float32Array, row: number, rec: CosmeticKitGpuRecord | null): void {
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

export function draftKitSignature(draft: Partial<SPACosmeticKit> | null | undefined): string {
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
