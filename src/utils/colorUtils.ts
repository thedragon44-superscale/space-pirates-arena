export const MAX_CHROMA = 0.37;

export interface OklchColor {
  l: number; // 0..1
  c: number; // 0..0.37 (display max; sRGB gamut clamped on conversion)
  h: number; // 0..360
  alpha: number; // 0..1
}

export type ColorFormat = 'oklch' | 'hex' | 'rgb' | 'hsl';
export type HarmonyMode = 'none' | 'complementary' | 'analogous' | 'triadic' | 'split';
export type WcagGrade = 'AAA' | 'AA' | 'AA Large' | 'Fail';

export interface ShadeStep {
  step: number;
  color: OklchColor;
  hex: string;
  css: string;
}

export interface DerivedVariants {
  hover: OklchColor;
  active: OklchColor;
  mutedBorder: OklchColor;
}

export const DEFAULT_OKLCH_COLOR: OklchColor = {
  l: 0.65,
  c: 0.16,
  h: 230,
  alpha: 1,
};

/** Deep-space arena backdrop (#050811) used as default WCAG contrast reference. */
export const ARENA_BACKDROP_OKLCH: OklchColor = {
  l: 0.128,
  c: 0.022,
  h: 262.8,
  alpha: 1,
};

export function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

/** Parse a 3-, 6-, or 8-digit hex string into RGB byte triple `[r, g, b]`, or `null` if invalid. */
export function parseHexRgb(raw?: string | null): [number, number, number] | null {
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

/** Convert a hex color to an `rgba(...)` string, falling back to slate `#94a3b8` on invalid input. */
export function hexToRgba(hex: string | null | undefined, alpha: number): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return `rgba(148, 163, 184, ${alpha})`;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

/** Darken a hex color by multiplying RGB channels by `factor` (default 0.62). */
export function darkenHex(hex: string, factor = 0.62): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return '#475569';
  const r = Math.max(0, Math.min(255, Math.round(rgb[0] * factor)));
  const g = Math.max(0, Math.min(255, Math.round(rgb[1] * factor)));
  const b = Math.max(0, Math.min(255, Math.round(rgb[2] * factor)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function normalizeHue(h: number): number {
  if (!Number.isFinite(h)) return 0;
  return ((h % 360) + 360) % 360;
}

export function normalizeOklch(color: Partial<OklchColor>): OklchColor {
  return {
    l: clamp(color.l ?? DEFAULT_OKLCH_COLOR.l, 0, 1),
    c: clamp(color.c ?? DEFAULT_OKLCH_COLOR.c, 0, MAX_CHROMA),
    h: normalizeHue(color.h ?? 0),
    alpha: clamp(color.alpha ?? 1, 0, 1),
  };
}

/**
 * Direct OKLCH -> linear sRGB conversion (Björn Ottosson / CSS Color 4 matrices).
 * Zero allocations for fast canvas rendering and gamut boundary checks.
 */
function oklchToLinearSrgb(l: number, c: number, h: number): { r: number; g: number; b: number } {
  const rad = (h * Math.PI) / 180;
  const a = c * Math.cos(rad);
  const b = c * Math.sin(rad);

  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.291485548 * b;

  const l3 = l_ * l_ * l_;
  const m3 = m_ * m_ * m_;
  const s3 = s_ * s_ * s_;

  return {
    r: 4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    g: -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    b: -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
  };
}

function linearToSrgbChannel(x: number): number {
  const clamped = x <= 0 ? 0 : x >= 1 ? 1 : x;
  return clamped <= 0.0031308
    ? 12.92 * clamped
    : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
}

function srgbToLinearChannel(x: number): number {
  const clamped = clamp(x, 0, 1);
  return clamped <= 0.04045 ? clamped / 12.92 : Math.pow((clamped + 0.055) / 1.055, 2.4);
}

/**
 * Direct sRGB (0..1 channels) -> OKLCH conversion using Björn Ottosson's canonical matrices.
 */
export function srgbToOklch(r: number, g: number, b: number, alpha = 1): OklchColor {
  const lr = srgbToLinearChannel(r);
  const lg = srgbToLinearChannel(g);
  const lb = srgbToLinearChannel(b);

  const l_ = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m_ = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s_ = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

  const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const okb = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;

  const C = Math.hypot(a, okb);
  const H = C < 1e-6 ? 0 : normalizeHue((Math.atan2(okb, a) * 180) / Math.PI);

  return normalizeOklch({ l: L, c: C, h: H, alpha });
}

const GAMUT_EPSILON = 1e-5;

export function isInSrgbGamut(l: number, c: number, h: number): boolean {
  if (l < 0 || l > 1 || c < 0) return false;
  if (c === 0) return true;
  const { r, g, b } = oklchToLinearSrgb(l, c, h);
  return (
    r >= -GAMUT_EPSILON &&
    r <= 1 + GAMUT_EPSILON &&
    g >= -GAMUT_EPSILON &&
    g <= 1 + GAMUT_EPSILON &&
    b >= -GAMUT_EPSILON &&
    b <= 1 + GAMUT_EPSILON
  );
}

export function oklchToSrgbBytes(
  l: number,
  c: number,
  h: number
): { r: number; g: number; b: number; inGamut: boolean } {
  const lin = oklchToLinearSrgb(l, c, h);
  const inGamut =
    l >= 0 &&
    l <= 1 &&
    lin.r >= -GAMUT_EPSILON &&
    lin.r <= 1 + GAMUT_EPSILON &&
    lin.g >= -GAMUT_EPSILON &&
    lin.g <= 1 + GAMUT_EPSILON &&
    lin.b >= -GAMUT_EPSILON &&
    lin.b <= 1 + GAMUT_EPSILON;

  return {
    r: Math.round(linearToSrgbChannel(lin.r) * 255),
    g: Math.round(linearToSrgbChannel(lin.g) * 255),
    b: Math.round(linearToSrgbChannel(lin.b) * 255),
    inGamut,
  };
}

/**
 * Exact sRGB gamut boundary chroma for a given Lightness and Hue via binary search.
 */
export function getMaxSrgbChroma(l: number, h: number): number {
  if (l <= 0 || l >= 1) return 0;
  let lo = 0;
  let hi = MAX_CHROMA;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) * 0.5;
    if (isInSrgbGamut(l, mid, h)) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return lo;
}

/**
 * Clamps chroma into sRGB gamut while preserving Lightness, Hue, and Alpha.
 */
export function clampToSrgb(color: OklchColor): OklchColor {
  const norm = normalizeOklch(color);
  if (isInSrgbGamut(norm.l, norm.c, norm.h)) {
    return norm;
  }
  const maxC = getMaxSrgbChroma(norm.l, norm.h);
  return {
    l: norm.l,
    c: Math.min(norm.c, maxC),
    h: norm.h,
    alpha: norm.alpha,
  };
}

function oklchToSrgbUnit(color: OklchColor): { r: number; g: number; b: number; alpha: number } {
  const clamped = clampToSrgb(color);
  const lin = oklchToLinearSrgb(clamped.l, clamped.c, clamped.h);
  return {
    r: linearToSrgbChannel(lin.r),
    g: linearToSrgbChannel(lin.g),
    b: linearToSrgbChannel(lin.b),
    alpha: clamped.alpha,
  };
}

function hslToSrgb(hDeg: number, s: number, l: number): { r: number; g: number; b: number } {
  const h = normalizeHue(hDeg) / 360;
  const sat = clamp(s, 0, 1);
  const lig = clamp(l, 0, 1);
  if (sat === 0) return { r: lig, g: lig, b: lig };

  const q = lig < 0.5 ? lig * (1 + sat) : lig + sat - lig * sat;
  const p = 2 * lig - q;
  const hue2rgb = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return {
    r: hue2rgb(h + 1 / 3),
    g: hue2rgb(h),
    b: hue2rgb(h - 1 / 3),
  };
}

function srgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d < 1e-6) return { h: 0, s: 0, l };

  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) {
    h = (g - b) / d + (g < b ? 6 : 0);
  } else if (max === g) {
    h = (b - r) / d + 2;
  } else {
    h = (r - g) / d + 4;
  }
  return { h: normalizeHue(h * 60), s: clamp(s, 0, 1), l: clamp(l, 0, 1) };
}

function parseAlphaToken(raw: string | undefined): number {
  if (!raw) return 1;
  const trimmed = raw.trim();
  if (trimmed.endsWith('%')) {
    const pct = Number(trimmed.slice(0, -1));
    return Number.isFinite(pct) ? clamp(pct / 100, 0, 1) : 1;
  }
  const num = Number(trimmed);
  return Number.isFinite(num) ? clamp(num, 0, 1) : 1;
}

function parseAngleDegrees(raw: string): number | null {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === 'none') return 0;
  const match = trimmed.match(/^([+-]?(?:\d+\.?\d*|\.\d+))(deg|rad|grad|turn)?$/);
  if (!match) return null;
  const val = Number(match[1]);
  if (!Number.isFinite(val)) return null;
  switch (match[2]) {
    case 'rad':
      return normalizeHue((val * 180) / Math.PI);
    case 'grad':
      return normalizeHue(val * 0.9);
    case 'turn':
      return normalizeHue(val * 360);
    case 'deg':
    default:
      return normalizeHue(val);
  }
}

function parseHexColor(raw: string): OklchColor | null {
  const hex = raw.startsWith('#') ? raw.slice(1) : raw;
  if (!/^[0-9a-fA-F]+$/.test(hex)) return null;

  let r: number;
  let g: number;
  let b: number;
  let a = 255;

  if (hex.length === 3 || hex.length === 4) {
    r = parseInt(hex[0] + hex[0], 16);
    g = parseInt(hex[1] + hex[1], 16);
    b = parseInt(hex[2] + hex[2], 16);
    if (hex.length === 4) a = parseInt(hex[3] + hex[3], 16);
  } else if (hex.length === 6 || hex.length === 8) {
    r = parseInt(hex.slice(0, 2), 16);
    g = parseInt(hex.slice(2, 4), 16);
    b = parseInt(hex.slice(4, 6), 16);
    if (hex.length === 8) a = parseInt(hex.slice(6, 8), 16);
  } else {
    return null;
  }

  return srgbToOklch(r / 255, g / 255, b / 255, a / 255);
}

/**
 * Parses oklch(...), #hex (3/4/6/8 digits), rgb(...), rgba(...), hsl(...), or hsla(...).
 */
export function parseColorToOklch(input: string): OklchColor | null {
  const raw = input.trim();
  if (!raw || /^var\(/i.test(raw)) return null;

  // Hex (#rgb, #rgba, #rrggbb, #rrggbbaa, or bare 6-digit hex)
  if (raw.startsWith('#') || /^[0-9a-fA-F]{6}$/.test(raw)) {
    return parseHexColor(raw);
  }

  const normalized = raw.replace(/_/g, ' ');

  // oklch(L C H [/ A])
  const oklchMatch = normalized.match(/^oklch\(\s*([^)]+)\s*\)$/i);
  if (oklchMatch) {
    const [mainPart, alphaPart] = oklchMatch[1].split('/');
    const parts = mainPart.trim().split(/[\s,]+/).filter(Boolean);
    if (parts.length < 3) return null;

    const lToken = parts[0];
    const l = lToken.endsWith('%') ? Number(lToken.slice(0, -1)) / 100 : Number(lToken);
    const cToken = parts[1];
    const c = cToken.endsWith('%') ? (Number(cToken.slice(0, -1)) / 100) * 0.4 : Number(cToken);
    const h = parseAngleDegrees(parts[2]);

    if (!Number.isFinite(l) || !Number.isFinite(c) || h === null) return null;
    const alpha = parseAlphaToken(alphaPart ?? parts[3]);
    return normalizeOklch({ l, c, h, alpha });
  }

  // rgb(...) / rgba(...)
  const rgbMatch = normalized.match(/^rgba?\(\s*([^)]+)\s*\)$/i);
  if (rgbMatch) {
    const [mainPart, alphaPart] = rgbMatch[1].split('/');
    const parts = mainPart.trim().split(/[\s,]+/).filter(Boolean);
    if (parts.length < 3) return null;

    const parseChan = (tok: string): number => {
      if (tok.endsWith('%')) return clamp(Number(tok.slice(0, -1)) / 100, 0, 1);
      return clamp(Number(tok) / 255, 0, 1);
    };
    const r = parseChan(parts[0]);
    const g = parseChan(parts[1]);
    const b = parseChan(parts[2]);
    if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return null;
    const alpha = parseAlphaToken(alphaPart ?? parts[3]);
    return srgbToOklch(r, g, b, alpha);
  }

  // hsl(...) / hsla(...)
  const hslMatch = normalized.match(/^hsla?\(\s*([^)]+)\s*\)$/i);
  if (hslMatch) {
    const [mainPart, alphaPart] = hslMatch[1].split('/');
    const parts = mainPart.trim().split(/[\s,]+/).filter(Boolean);
    if (parts.length < 3) return null;

    const h = parseAngleDegrees(parts[0]);
    const s = Number(parts[1].replace(/%$/, '')) / 100;
    const l = Number(parts[2].replace(/%$/, '')) / 100;
    if (h === null || !Number.isFinite(s) || !Number.isFinite(l)) return null;
    const alpha = parseAlphaToken(alphaPart ?? parts[3]);
    const rgb = hslToSrgb(h, s, l);
    return srgbToOklch(rgb.r, rgb.g, rgb.b, alpha);
  }

  return null;
}

export function formatOklchCss(color: OklchColor, allowAlpha = true): string {
  const norm = normalizeOklch(color);
  const l = norm.l.toFixed(3);
  const c = norm.c.toFixed(3);
  const h = norm.h.toFixed(1);
  if (allowAlpha && norm.alpha < 0.999) {
    return `oklch(${l} ${c} ${h} / ${norm.alpha.toFixed(2)})`;
  }
  return `oklch(${l} ${c} ${h})`;
}

function byteToHex(n: number): string {
  return clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
}

export function formatColor(color: OklchColor, fmt: ColorFormat, allowAlpha = true): string {
  const norm = normalizeOklch(color);
  const effAlpha = allowAlpha ? norm.alpha : 1;

  if (fmt === 'oklch') {
    return formatOklchCss({ ...norm, alpha: effAlpha }, allowAlpha);
  }

  const srgb = oklchToSrgbUnit({ ...norm, alpha: effAlpha });
  const rByte = Math.round(srgb.r * 255);
  const gByte = Math.round(srgb.g * 255);
  const bByte = Math.round(srgb.b * 255);

  if (fmt === 'hex') {
    const base = `#${byteToHex(rByte)}${byteToHex(gByte)}${byteToHex(bByte)}`;
    if (allowAlpha && effAlpha < 0.999) {
      return `${base}${byteToHex(effAlpha * 255)}`;
    }
    return base;
  }

  if (fmt === 'rgb') {
    if (allowAlpha && effAlpha < 0.999) {
      return `rgb(${rByte} ${gByte} ${bByte} / ${Math.round(effAlpha * 100)}%)`;
    }
    return `rgb(${rByte}, ${gByte}, ${bByte})`;
  }

  const hsl = srgbToHsl(srgb.r, srgb.g, srgb.b);
  const hStr = Math.round(hsl.h);
  const sStr = Math.round(hsl.s * 100);
  const lStr = Math.round(hsl.l * 100);
  if (allowAlpha && effAlpha < 0.999) {
    return `hsl(${hStr} ${sStr}% ${lStr}% / ${Math.round(effAlpha * 100)}%)`;
  }
  return `hsl(${hStr}, ${sStr}%, ${lStr}%)`;
}

const SHADE_SPECS: { step: number; l: number; chromaFactor: number }[] = [
  { step: 50, l: 0.97, chromaFactor: 0.22 },
  { step: 100, l: 0.93, chromaFactor: 0.36 },
  { step: 200, l: 0.86, chromaFactor: 0.56 },
  { step: 300, l: 0.77, chromaFactor: 0.78 },
  { step: 400, l: 0.67, chromaFactor: 0.94 },
  { step: 500, l: 0.57, chromaFactor: 1.0 },
  { step: 600, l: 0.48, chromaFactor: 0.98 },
  { step: 700, l: 0.39, chromaFactor: 0.9 },
  { step: 800, l: 0.31, chromaFactor: 0.78 },
  { step: 900, l: 0.23, chromaFactor: 0.62 },
  { step: 950, l: 0.16, chromaFactor: 0.46 },
];

/**
 * Generates an 11-step perceptual shade ramp (50-950) sweeping L (0.97 -> 0.16)
 * with gentle chroma tapering at light/dark extremes and sRGB clamping.
 */
export function generateShadeRamp(color: OklchColor): ShadeStep[] {
  const norm = normalizeOklch(color);
  return SHADE_SPECS.map(({ step, l, chromaFactor }) => {
    const stepped = clampToSrgb({
      l,
      c: norm.c * chromaFactor,
      h: norm.h,
      alpha: norm.alpha,
    });
    return {
      step,
      color: stepped,
      hex: formatColor({ ...stepped, alpha: 1 }, 'hex', false),
      css: formatOklchCss(stepped),
    };
  });
}

export function getDerivedVariants(color: OklchColor): DerivedVariants {
  const norm = normalizeOklch(color);
  return {
    hover: clampToSrgb({ ...norm, l: Math.min(1, norm.l + 0.06) }),
    active: clampToSrgb({ ...norm, l: Math.max(0, norm.l - 0.06) }),
    mutedBorder: clampToSrgb({ ...norm, c: norm.c * 0.45 }),
  };
}

export function getHarmonyAngles(h: number, mode: HarmonyMode): number[] {
  const base = normalizeHue(h);
  switch (mode) {
    case 'complementary':
      return [normalizeHue(base + 180)];
    case 'analogous':
      return [normalizeHue(base - 30), normalizeHue(base + 30)];
    case 'triadic':
      return [normalizeHue(base + 120), normalizeHue(base + 240)];
    case 'split':
      return [normalizeHue(base + 150), normalizeHue(base + 210)];
    case 'none':
    default:
      return [];
  }
}

function relativeLuminance(r: number, g: number, b: number): number {
  const lr = srgbToLinearChannel(r);
  const lg = srgbToLinearChannel(g);
  const lb = srgbToLinearChannel(b);
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

export function getContrastRatio(
  fg: OklchColor,
  bg: OklchColor
): { ratio: number; grade: WcagGrade } {
  const fgRgb = oklchToSrgbUnit(fg);
  const bgRgb = oklchToSrgbUnit(bg);

  // Alpha-composite foreground over background when fg is translucent
  const a = fgRgb.alpha;
  const cr = fgRgb.r * a + bgRgb.r * (1 - a);
  const cg = fgRgb.g * a + bgRgb.g * (1 - a);
  const cb = fgRgb.b * a + bgRgb.b * (1 - a);

  const l1 = relativeLuminance(cr, cg, cb);
  const l2 = relativeLuminance(bgRgb.r, bgRgb.g, bgRgb.b);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  const ratio = (lighter + 0.05) / (darker + 0.05);

  if (ratio >= 7) return { ratio, grade: 'AAA' };
  if (ratio >= 4.5) return { ratio, grade: 'AA' };
  if (ratio >= 3) return { ratio, grade: 'AA Large' };
  return { ratio, grade: 'Fail' };
}
