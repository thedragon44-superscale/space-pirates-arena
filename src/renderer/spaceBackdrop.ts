// src/renderer/spaceBackdrop.ts
// Multi-layer deep-space parallax starfield and subtle pre-baked cosmic nebula wash.
// Drawn in screen space for pin-sharp stars at every zoom level with zero per-frame allocations.

interface StarLayerConfig {
  tileSize: number;
  parallax: number;
  starsPerTile: number;
  minRadius: number;
  maxRadius: number;
  minAlpha: number;
  maxAlpha: number;
  twinkle: boolean;
  glintChance: number;
  seedOffset: number;
}

const STAR_LAYERS: readonly StarLayerConfig[] = [
  // Layer 1: Distant deep-field star dust
  {
    tileSize: 300,
    parallax: 0.1,
    starsPerTile: 12,
    minRadius: 0.65,
    maxRadius: 1.05,
    minAlpha: 0.18,
    maxAlpha: 0.42,
    twinkle: false,
    glintChance: 0,
    seedOffset: 101,
  },
  // Layer 2: Mid-field stars
  {
    tileSize: 340,
    parallax: 0.24,
    starsPerTile: 7,
    minRadius: 0.95,
    maxRadius: 1.55,
    minAlpha: 0.34,
    maxAlpha: 0.68,
    twinkle: false,
    glintChance: 0,
    seedOffset: 733,
  },
  // Layer 3: Near hero stars with gentle spectral twinkle & subtle cross glint
  {
    tileSize: 420,
    parallax: 0.46,
    starsPerTile: 3,
    minRadius: 1.25,
    maxRadius: 2.15,
    minAlpha: 0.52,
    maxAlpha: 0.9,
    twinkle: true,
    glintChance: 0.24,
    seedOffset: 2029,
  },
];

// Subtle astronomical spectral tint palette (O/B blue-white, A/F white, G/K pale gold, nebula cyan/violet)
const STAR_COLORS = [
  '#e0f2fe',
  '#f8fafc',
  '#f8fafc',
  '#bae6fd',
  '#fef3c7',
  '#e9d5ff',
  '#dbeafe',
];

const NEBULA_TILE_SIZE = 1024;
const FBM_GRID_SIZE = 256;

export type NebulaBiomeKey = 'deep_void' | 'crimson_rift' | 'cryo_expanse' | 'nebula_gold';

interface NebulaBiomePalette {
  seed: number;
  primaryRgb: readonly [number, number, number];
  secondaryRgb: readonly [number, number, number];
  accentRgb: readonly [number, number, number];
  clouds: readonly { x: number; y: number; r: number; inner: string; outer: string }[];
}

const BIOME_PALETTES: Record<NebulaBiomeKey, NebulaBiomePalette> = {
  deep_void: {
    seed: 101,
    primaryRgb: [14, 116, 144],
    secondaryRgb: [67, 56, 202],
    accentRgb: [88, 28, 135],
    clouds: [
      { x: 220, y: 280, r: 440, inner: 'rgba(14, 116, 144, 0.10)', outer: 'rgba(14, 116, 144, 0)' },
      { x: 740, y: 620, r: 490, inner: 'rgba(67, 56, 202, 0.095)', outer: 'rgba(67, 56, 202, 0)' },
      { x: 520, y: 160, r: 380, inner: 'rgba(88, 28, 135, 0.08)', outer: 'rgba(88, 28, 135, 0)' },
      { x: 860, y: 920, r: 370, inner: 'rgba(30, 64, 175, 0.085)', outer: 'rgba(30, 64, 175, 0)' },
      { x: 180, y: 800, r: 320, inner: 'rgba(8, 145, 178, 0.07)', outer: 'rgba(8, 145, 178, 0)' },
    ],
  },
  crimson_rift: {
    seed: 317,
    primaryRgb: [159, 18, 57],
    secondaryRgb: [126, 34, 206],
    accentRgb: [194, 65, 12],
    clouds: [
      { x: 260, y: 310, r: 460, inner: 'rgba(159, 18, 57, 0.10)', outer: 'rgba(159, 18, 57, 0)' },
      { x: 760, y: 580, r: 480, inner: 'rgba(126, 34, 206, 0.09)', outer: 'rgba(126, 34, 206, 0)' },
      { x: 540, y: 190, r: 390, inner: 'rgba(194, 65, 12, 0.075)', outer: 'rgba(194, 65, 12, 0)' },
      { x: 820, y: 880, r: 360, inner: 'rgba(136, 19, 55, 0.085)', outer: 'rgba(136, 19, 55, 0)' },
      { x: 190, y: 780, r: 340, inner: 'rgba(107, 33, 168, 0.07)', outer: 'rgba(107, 33, 168, 0)' },
    ],
  },
  cryo_expanse: {
    seed: 547,
    primaryRgb: [8, 145, 178],
    secondaryRgb: [29, 78, 216],
    accentRgb: [56, 189, 248],
    clouds: [
      { x: 240, y: 260, r: 460, inner: 'rgba(8, 145, 178, 0.105)', outer: 'rgba(8, 145, 178, 0)' },
      { x: 710, y: 650, r: 490, inner: 'rgba(29, 78, 216, 0.09)', outer: 'rgba(29, 78, 216, 0)' },
      { x: 510, y: 170, r: 370, inner: 'rgba(56, 189, 248, 0.075)', outer: 'rgba(56, 189, 248, 0)' },
      { x: 860, y: 890, r: 380, inner: 'rgba(14, 116, 144, 0.085)', outer: 'rgba(14, 116, 144, 0)' },
      { x: 210, y: 820, r: 330, inner: 'rgba(37, 99, 235, 0.07)', outer: 'rgba(37, 99, 235, 0)' },
    ],
  },
  nebula_gold: {
    seed: 787,
    primaryRgb: [180, 83, 9],
    secondaryRgb: [14, 116, 144],
    accentRgb: [217, 119, 6],
    clouds: [
      { x: 250, y: 290, r: 450, inner: 'rgba(180, 83, 9, 0.095)', outer: 'rgba(180, 83, 9, 0)' },
      { x: 730, y: 610, r: 470, inner: 'rgba(14, 116, 144, 0.09)', outer: 'rgba(14, 116, 144, 0)' },
      { x: 520, y: 180, r: 380, inner: 'rgba(217, 119, 6, 0.07)', outer: 'rgba(217, 119, 6, 0)' },
      { x: 840, y: 870, r: 360, inner: 'rgba(146, 64, 14, 0.08)', outer: 'rgba(146, 64, 14, 0)' },
      { x: 200, y: 810, r: 330, inner: 'rgba(30, 64, 175, 0.07)', outer: 'rgba(30, 64, 175, 0)' },
    ],
  },
};

const nebulaTileCache = new Map<NebulaBiomeKey, HTMLCanvasElement>();

function hash2D(ix: number, iy: number, salt: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(salt, 1442695041);
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function periodicValueNoise(u: number, v: number, period: number, salt: number): number {
  const fx = u * period;
  const fy = v * period;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);

  const ix0 = ((x0 % period) + period) % period;
  const iy0 = ((y0 % period) + period) % period;
  const ix1 = (ix0 + 1) % period;
  const iy1 = (iy0 + 1) % period;

  const n00 = hash2D(ix0, iy0, salt);
  const n10 = hash2D(ix1, iy0, salt);
  const n01 = hash2D(ix0, iy1, salt);
  const n11 = hash2D(ix1, iy1, salt);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

export function normalizeNebulaBiome(biomeKey?: string | null): NebulaBiomeKey {
  if (
    biomeKey === 'deep_void' ||
    biomeKey === 'crimson_rift' ||
    biomeKey === 'cryo_expanse' ||
    biomeKey === 'nebula_gold'
  ) {
    return biomeKey;
  }
  return 'deep_void';
}

/**
 * Deterministically maps an arena background color or explicit biome hint to one of the
 * 4 cached seamless nebula palettes without per-frame allocations.
 */
export function resolveNebulaBiome(backgroundColor?: string, biomeHint?: string): NebulaBiomeKey {
  if (biomeHint) return normalizeNebulaBiome(biomeHint);
  if (!backgroundColor) return 'deep_void';

  const clean = backgroundColor.trim().replace(/^#/, '');
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      if (r > b + 8 && r > g + 6) return 'crimson_rift';
      if (r > b + 6 && g >= b + 4) return 'nebula_gold';
      if (g >= r + 6 && b >= r + 10) return 'cryo_expanse';
    }
  }
  return 'deep_void';
}

export function buildSeamlessNebulaTile(biomeKey?: string): HTMLCanvasElement {
  const key = normalizeNebulaBiome(biomeKey);
  const cached = nebulaTileCache.get(key);
  if (cached) return cached;

  const palette = BIOME_PALETTES[key];
  const canvas = document.createElement('canvas');
  canvas.width = NEBULA_TILE_SIZE;
  canvas.height = NEBULA_TILE_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  // 1. Toroidally wrapped broad radial nebula washes (1024x1024 seamless)
  const clouds = palette.clouds;
  for (let i = 0; i < clouds.length; i++) {
    const c = clouds[i];
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const cx = c.x + ox * NEBULA_TILE_SIZE;
        const cy = c.y + oy * NEBULA_TILE_SIZE;
        const g = ctx.createRadialGradient(cx, cy, c.r * 0.06, cx, cy, c.r);
        g.addColorStop(0, c.inner);
        g.addColorStop(1, c.outer);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, c.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 2. Periodic 3-octave FBM cosmic gas wisps (synthesized at 256x256, smoothly upscaled to 1024x1024)
  const fbmCanvas = document.createElement('canvas');
  fbmCanvas.width = FBM_GRID_SIZE;
  fbmCanvas.height = FBM_GRID_SIZE;
  const fbmCtx = fbmCanvas.getContext('2d');
  if (fbmCtx) {
    const img = fbmCtx.createImageData(FBM_GRID_SIZE, FBM_GRID_SIZE);
    const out = img.data;
    const s = palette.seed;
    const p1 = palette.primaryRgb;
    const p2 = palette.secondaryRgb;
    const p3 = palette.accentRgb;

    for (let y = 0; y < FBM_GRID_SIZE; y++) {
      const v = y / FBM_GRID_SIZE;
      for (let x = 0; x < FBM_GRID_SIZE; x++) {
        const u = x / FBM_GRID_SIZE;
        const n1 = periodicValueNoise(u, v, 4, s);
        const n2 = periodicValueNoise(u, v, 8, s + 31);
        const n3 = periodicValueNoise(u, v, 16, s + 73);
        const fbm = n1 * 0.54 + n2 * 0.30 + n3 * 0.16;

        const wisp = Math.max(0, (fbm - 0.44) / 0.56);
        const density = wisp * wisp * 0.22;
        if (density <= 0.002) continue;

        const colorMix = periodicValueNoise(u, v, 3, s + 119);
        const accentMix = Math.max(0, (n3 - 0.58) / 0.42) * 0.45;
        const baseR = p1[0] + (p2[0] - p1[0]) * colorMix;
        const baseG = p1[1] + (p2[1] - p1[1]) * colorMix;
        const baseB = p1[2] + (p2[2] - p1[2]) * colorMix;

        const o = (y * FBM_GRID_SIZE + x) * 4;
        out[o] = Math.min(255, Math.round(baseR + (p3[0] - baseR) * accentMix));
        out[o + 1] = Math.min(255, Math.round(baseG + (p3[1] - baseG) * accentMix));
        out[o + 2] = Math.min(255, Math.round(baseB + (p3[2] - baseB) * accentMix));
        out[o + 3] = Math.min(255, Math.round(density * 255));
      }
    }
    fbmCtx.putImageData(img, 0, 0);

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(fbmCanvas, 0, 0, NEBULA_TILE_SIZE, NEBULA_TILE_SIZE);
    ctx.restore();
  }

  nebulaTileCache.set(key, canvas);
  return canvas;
}

export class SpaceBackdropRenderer {
  private nebulaTile: HTMLCanvasElement | null = null;

  public draw(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    cameraX: number,
    cameraY: number,
    now: number
  ): void {
    if (!this.nebulaTile) {
      this.nebulaTile = buildSeamlessNebulaTile();
    }

    // 1. Subtle deep-space cosmic nebula wash (tiled seamlessly at 0.06x parallax)
    const nebScale = 1.15;
    const tileScreen = NEBULA_TILE_SIZE * nebScale;
    const nebOffX = -(((cameraX * 0.06) % tileScreen) + tileScreen) % tileScreen;
    const nebOffY = -(((cameraY * 0.06) % tileScreen) + tileScreen) % tileScreen;

    for (let x = nebOffX; x < viewW; x += tileScreen) {
      for (let y = nebOffY; y < viewH; y += tileScreen) {
        ctx.drawImage(this.nebulaTile, x, y, tileScreen, tileScreen);
      }
    }

    // 2. Three-layer deterministic parallax starfield
    ctx.save();
    for (let l = 0; l < STAR_LAYERS.length; l++) {
      const layer = STAR_LAYERS[l];
      const ts = layer.tileSize;
      const scrollX = cameraX * layer.parallax;
      const scrollY = cameraY * layer.parallax;

      const minTileX = Math.floor(scrollX / ts) - 1;
      const maxTileX = Math.floor((scrollX + viewW) / ts) + 1;
      const minTileY = Math.floor(scrollY / ts) - 1;
      const maxTileY = Math.floor((scrollY + viewH) / ts) + 1;

      for (let tx = minTileX; tx <= maxTileX; tx++) {
        for (let ty = minTileY; ty <= maxTileY; ty++) {
          for (let s = 0; s < layer.starsPerTile; s++) {
            const salt = layer.seedOffset + s * 17;
            const rx = hash2D(tx, ty, salt);
            const ry = hash2D(tx, ty, salt + 3);
            const sx = tx * ts + rx * ts - scrollX;
            const sy = ty * ts + ry * ts - scrollY;

            if (sx < -6 || sx > viewW + 6 || sy < -6 || sy > viewH + 6) continue;

            const rFrac = hash2D(tx, ty, salt + 5);
            const aFrac = hash2D(tx, ty, salt + 7);
            const cFrac = hash2D(tx, ty, salt + 11);

            const radius = layer.minRadius + (layer.maxRadius - layer.minRadius) * rFrac;
            let alpha = layer.minAlpha + (layer.maxAlpha - layer.minAlpha) * aFrac;
            if (layer.twinkle) {
              const phase = rFrac * Math.PI * 2 + now * (0.0014 + aFrac * 0.0016);
              alpha *= 0.78 + 0.22 * Math.sin(phase);
            }

            const color = STAR_COLORS[Math.floor(cFrac * STAR_COLORS.length) % STAR_COLORS.length];
            ctx.globalAlpha = alpha;
            ctx.fillStyle = color;

            if (radius <= 1.2) {
              // Fast crisp sub-2px rect for distant star dust
              const d = radius * 1.65;
              ctx.fillRect(sx - d * 0.5, sy - d * 0.5, d, d);
            } else {
              ctx.beginPath();
              ctx.arc(sx, sy, radius, 0, Math.PI * 2);
              ctx.fill();

              // Subtle 4-point optical diffraction glint on brightest hero stars
              if (layer.glintChance > 0 && rFrac > 1 - layer.glintChance) {
                const arm = radius * 3.4;
                ctx.globalAlpha = alpha * 0.42;
                ctx.fillRect(sx - arm, sy - 0.5, arm * 2, 1);
                ctx.fillRect(sx - 0.5, sy - arm, 1, arm * 2);
              }
            }
          }
        }
      }
    }
    ctx.restore();
  }

  public destroy(): void {
    this.nebulaTile = null;
  }
}
