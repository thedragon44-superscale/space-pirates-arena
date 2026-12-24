// src/renderer/webgl2/cosmeticKitLut.ts
// Unified client registry + RGBA16F DataTexture GPU Palette LUT + shared GLSL livery/PBR helper
// consumed by ShipBatcher (60Hz Arena), UnitWebGLInspect (Hangar/Studio), and ShipThumbnailBaker (Fleet Docker).

import { parseHexRGB } from './glUtils';

export type CosmeticKitRarity = 'common' | 'rare' | 'epic' | 'legendary';
export type CardBgPreset = 'nebula' | 'starfield' | 'hex_grid' | 'sunburst' | 'vortex' | 'alloy';
export type CardOverlayPreset =
  | 'none'
  | 'holo_foil'
  | 'scanlines'
  | 'embers'
  | 'crackle'
  | 'scratched_glass';
export type CardFramePreset = 'standard' | 'rare_anodized' | 'epic_gilded' | 'legendary_animated';

export interface SPACosmeticKit {
  id: number;
  wireId: number;
  slug: string;
  displayName: string;
  rarity: CosmeticKitRarity;

  // Hull & PBR Material Overrides
  primaryHex: string;
  secondaryHex: string;
  emissiveHex: string;
  emissiveGain: number;
  roughnessBias: number;
  metallicBias: number;
  finishMode: number; // 0=Satin, 1=Matte, 2=Anodized, 3=Chrome, 4=Iridescent
  patternType: number; // 0=None, 1=RacingStripe, 2=Chevrons, 3=SplinterCamo, 4=HexArmor, 5=NoseFade, 6=EnergyVeins, 7=HoloSheen
  patternScale: number;
  animSpeed: number;
  wearAmount: number;
  glbAssetUrl: string;

  // Shield FX (Primary RGB locked to Faction for IFF)
  shieldPattern: number; // 0=HexGrid, 1=SmoothBubble, 2=VoronoiLattice, 3=TechRings
  shieldHexScale: number;
  shieldPulseSpeed: number;
  shieldFresnelPower: number;
  shieldImpactHex: string;

  // Thruster Plume FX
  trailCoreHex: string;
  trailOuterHex: string;
  trailWidthScale: number;
  trailLengthScale: number;
  trailStyle: number; // 0=Ion, 1=Plasma, 2=SolarFlare, 3=VoidSmoke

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

  isActive?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type RgbTuple = readonly [number, number, number];

export interface CosmeticKitGpuRecord {
  readonly kit: SPACosmeticKit;
  readonly wireId: number;
  readonly lutRow: number;

  readonly primaryRgb: RgbTuple | null;
  readonly secondaryRgb: RgbTuple | null;
  readonly emissiveRgb: RgbTuple | null;
  readonly emissiveGain: number;
  readonly roughnessBias: number;
  readonly metallicBias: number;
  readonly finishMode: number;
  readonly patternType: number;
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
}

export const COSMETIC_LUT_WIDTH = 5;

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
  const full: SPACosmeticKit = {
    id: kit.id ?? 0,
    wireId: kit.wireId ?? 0,
    slug: kit.slug ?? '',
    displayName: kit.displayName ?? '',
    rarity: kit.rarity ?? 'common',
    primaryHex: kit.primaryHex ?? '',
    secondaryHex: kit.secondaryHex ?? '',
    emissiveHex: kit.emissiveHex ?? '',
    emissiveGain: clampNum(kit.emissiveGain, 1.0, 0.0, 8.0),
    roughnessBias: clampNum(kit.roughnessBias, 0.0, -0.5, 0.5),
    metallicBias: clampNum(kit.metallicBias, 0.0, -0.5, 0.5),
    finishMode: Math.round(clampNum(kit.finishMode, 0, 0, 4)),
    patternType: Math.round(clampNum(kit.patternType, 0, 0, 7)),
    patternScale: clampNum(kit.patternScale, 1.0, 0.05, 16.0),
    animSpeed: clampNum(kit.animSpeed, 0.0, 0.0, 10.0),
    wearAmount: clampNum(kit.wearAmount, 0.0, 0.0, 1.0),
    glbAssetUrl: kit.glbAssetUrl ?? '',
    shieldPattern: Math.round(clampNum(kit.shieldPattern, 0, 0, 3)),
    shieldHexScale: clampNum(kit.shieldHexScale, 1.0, 0.05, 16.0),
    shieldPulseSpeed: clampNum(kit.shieldPulseSpeed, 1.0, 0.0, 10.0),
    shieldFresnelPower: clampNum(kit.shieldFresnelPower, 2.4, 0.25, 8.0),
    shieldImpactHex: kit.shieldImpactHex ?? '',
    trailCoreHex: kit.trailCoreHex ?? '',
    trailOuterHex: kit.trailOuterHex ?? '',
    trailWidthScale: clampNum(kit.trailWidthScale, 1.0, 0.05, 4.0),
    trailLengthScale: clampNum(kit.trailLengthScale, 1.0, 0.05, 4.0),
    trailStyle: Math.round(clampNum(kit.trailStyle, 0, 0, 3)),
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
    isActive: kit.isActive ?? true,
    createdAt: kit.createdAt,
    updatedAt: kit.updatedAt,
  };

  return {
    kit: full,
    wireId: full.wireId,
    lutRow,
    primaryRgb: parseOptionalHex(full.primaryHex),
    secondaryRgb: parseOptionalHex(full.secondaryHex),
    emissiveRgb: parseOptionalHex(full.emissiveHex),
    emissiveGain: full.emissiveGain,
    roughnessBias: full.roughnessBias,
    metallicBias: full.metallicBias,
    finishMode: full.finishMode,
    patternType: full.patternType,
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
    data[base + 19] = 0.0;
    return;
  }

  const p = rec.primaryRgb ?? UNSET_RGB;
  const s = rec.secondaryRgb ?? UNSET_RGB;
  const e = rec.emissiveRgb ?? UNSET_RGB;

  // Texel (0, row): primary_r, primary_g, primary_b, roughness_bias
  data[base + 0] = p[0];
  data[base + 1] = p[1];
  data[base + 2] = p[2];
  data[base + 3] = rec.roughnessBias;

  // Texel (1, row): secondary_r, secondary_g, secondary_b, metallic_bias
  data[base + 4] = s[0];
  data[base + 5] = s[1];
  data[base + 6] = s[2];
  data[base + 7] = rec.metallicBias;

  // Texel (2, row): emissive_r, emissive_g, emissive_b, emissive_gain
  data[base + 8] = e[0];
  data[base + 9] = e[1];
  data[base + 10] = e[2];
  data[base + 11] = rec.emissiveGain;

  // Texel (3, row): finish_mode, pattern_type, pattern_scale, anim_speed
  data[base + 12] = rec.finishMode;
  data[base + 13] = rec.patternType;
  data[base + 14] = rec.patternScale;
  data[base + 15] = rec.animSpeed;

  // Texel (4, row): wear_amount, 0, 0, 0
  data[base + 16] = rec.wearAmount;
  data[base + 17] = 0.0;
  data[base + 18] = 0.0;
  data[base + 19] = 0.0;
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

  // Core WebGL2 supports RGBA16F sized internalFormat with FLOAT source data; fallback to RGBA32F if needed.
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
  ].join('|');
}

/**
 * Ensures the WebGL2 context has an up-to-date RGBA16F LUT texture.
 * When `draftKit` is supplied (e.g. Pilot Kit Creator live preview), appends the unsaved draft
 * at row `packedLutRows` on this local GL context only and returns its `draftRow` index.
 */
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

// --- Shared GLSL ES 3.00 Hull Livery, Pattern, PBR Finish & Weathering Helper ---
// Used identically by INSTANCED_SHIP_FS (Arena), HANGAR_SHIP_FS (Hangar/Studio), and ShipThumbnailBaker.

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
};

float _ckHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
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

CosmeticKitEval evalCosmeticKitHull(
  sampler2D lutTex,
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

  if (lutRow <= 0) {
    vec3 paintedPanel = factionLin * (0.35 + 1.35 * baseLuma);
    res.albedo = mix(baseAlbedo, paintedPanel, clamp(teamPaintMask * 0.55, 0.0, 0.88));
    return res;
  }

  vec4 t0 = texelFetch(lutTex, ivec2(0, lutRow), 0); // primary.rgb, roughness_bias
  vec4 t1 = texelFetch(lutTex, ivec2(1, lutRow), 0); // secondary.rgb, metallic_bias
  vec4 t2 = texelFetch(lutTex, ivec2(2, lutRow), 0); // emissive.rgb, emissive_gain
  vec4 t3 = texelFetch(lutTex, ivec2(3, lutRow), 0); // finish_mode, pattern_type, pattern_scale, anim_speed
  vec4 t4 = texelFetch(lutTex, ivec2(4, lutRow), 0); // wear_amount, 0, 0, 0

  res.hasKit = 1.0;

  bool hasPrimary = t0.r >= -0.5;
  bool hasSecondary = t1.r >= -0.5;
  bool hasEmissive = t2.r >= -0.5;

  vec3 primaryLin = hasPrimary ? pow(max(t0.rgb, vec3(0.0)), vec3(2.2)) : factionLin;
  vec3 secondaryLin = hasSecondary ? pow(max(t1.rgb, vec3(0.0)), vec3(2.2)) : (primaryLin * 0.34);

  int finishMode = int(floor(t3.x + 0.5));
  int patternType = int(floor(t3.y + 0.5));
  float patternScale = max(0.05, t3.z);
  float animSpeed = max(0.0, t3.w);
  float wearAmount = clamp(t4.x, 0.0, 1.0);

  // Dual-tone & procedural pattern factor [0..1]
  float patMask = 0.0;
  float patternGlow = 0.0;

  if (patternType == 0) {
    // 0: Luminance / bevel split
    patMask = smoothstep(0.32, 0.58, baseLuma);
  } else if (patternType == 1) {
    // 1: Twin / center racing stripes along ship axis
    float ax = abs(uv.x - 0.5) * patternScale;
    float centerStripe = 1.0 - smoothstep(0.04, 0.068, ax);
    float twinStripe = 1.0 - smoothstep(0.015, 0.032, abs(ax - 0.135));
    patMask = clamp(max(centerStripe, twinStripe), 0.0, 1.0);
  } else if (patternType == 2) {
    // 2: Diagonal hazard chevrons
    float chev = fract((uv.y * 4.5 + abs(uv.x - 0.5) * 4.5) * patternScale);
    patMask = smoothstep(0.45, 0.52, chev) * (1.0 - smoothstep(0.92, 0.98, chev));
  } else if (patternType == 3) {
    // 3: Digital splinter camo (hash grid)
    vec2 cell = floor(uv * (6.0 * patternScale));
    float h = _ckHash21(cell + floor(uv * (3.0 * patternScale)) * 0.37);
    patMask = step(0.52, h);
  } else if (patternType == 4) {
    // 4: Hex / scale armor tiling
    patMask = 1.0 - _ckHexGridMask(uv * (9.0 * patternScale));
  } else if (patternType == 5) {
    // 5: Nose-to-tail linear gradient
    patMask = smoothstep(0.15, 0.85, clamp((uv.y - 0.5) * patternScale + 0.5, 0.0, 1.0));
  } else if (patternType == 6) {
    // 6: Animated scrolling energy veins (feeds HDR emissive)
    float flow = timeSec * max(animSpeed, 0.45);
    float waveA = sin((uv.x * 10.0 + uv.y * 6.0) * patternScale - flow * 2.4);
    float waveB = cos((uv.x * 7.0 - uv.y * 11.0) * patternScale + flow * 1.7);
    float vein = pow(clamp(1.0 - abs(waveA + waveB) * 0.55, 0.0, 1.0), 5.0);
    patMask = vein;
    patternGlow = vein * 0.85;
  } else if (patternType == 7) {
    // 7: Animated holographic scanline sheen
    float flow = timeSec * max(animSpeed, 0.6);
    float scan = 0.5 + 0.5 * sin(uv.y * 38.0 * patternScale - flow * 4.5);
    float sweep = pow(0.5 + 0.5 * sin((uv.x + uv.y) * 5.0 * patternScale - flow * 1.8), 3.0);
    patMask = clamp(scan * 0.45 + sweep * 0.65, 0.0, 1.0);
    patternGlow = sweep * 0.35;
  }

  vec3 liveryCol = mix(primaryLin, secondaryLin, patMask);

  // PBR finish modes + roughness/metallic bias
  float rough = clamp(inRoughness + t0.a, 0.06, 0.96);
  float metal = clamp(inMetallic + t1.a, 0.0, 0.98);
  float ndotv = clamp(dot(normalize(worldN), normalize(viewDir)), 0.0, 1.0);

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
    // Iridescent view-angle shift between primary and secondary
    float irid = pow(1.0 - ndotv, 1.6);
    liveryCol = mix(liveryCol, mix(secondaryLin, primaryLin * vec3(1.15, 0.92, 1.25), 0.5), irid * 0.75);
    rough = clamp(min(rough, 0.28), 0.06, 0.96);
    metal = clamp(max(metal, 0.72), 0.0, 0.98);
  }

  // Unified blend curve across Live Arena, Hangar, and Fleet Docker Thumbnails
  float paintBlend = clamp(teamPaintMask * 0.82, 0.0, 0.88);
  vec3 shadedPaint = liveryCol * (0.35 + 1.35 * baseLuma);
  vec3 albedo = mix(baseAlbedo, shadedPaint, paintBlend);

  // Edge weathering: high-frequency noise x normal curvature chips paint back to raw steel
  if (wearAmount > 0.005) {
    float edgeCurve = clamp(length(worldN.xy) * 1.35, 0.0, 1.0);
    float chipNoise = _ckHash21(floor(uv * 96.0));
    float chipMask = smoothstep(1.0 - wearAmount * 0.85, 1.0, edgeCurve * 0.68 + chipNoise * 0.52) * wearAmount;
    vec3 rawSteel = vec3(0.42, 0.45, 0.50) * (0.55 + 0.9 * baseLuma);
    albedo = mix(albedo, rawSteel, chipMask * 0.85);
    rough = mix(rough, 0.28, chipMask * 0.7);
    metal = mix(metal, 0.88, chipMask * 0.7);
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
