// src/renderer/webgl2/patternAtlas.ts
// Hybrid GPU Textile & Print Atlas: 256x256 x 25-layer seamless tileable WebGL2 TEXTURE_2D_ARRAY.
// Each layer is procedurally baked on-demand via offscreen Canvas2D and cached in CPU memory across
// WebGL2 contexts (Arena, MeshPass3D, UnitWebGLInspect, ShipThumbnailBaker).
//
// Channel packing (RGBA8):
//   R = Secondary motif / weave weight (0..1)  -> blends primaryHex (ground) -> secondaryHex (motif)
//   G = Tertiary trim / piping weight (0..1)   -> blends in extendedFx.tertiaryHex (trim/piping)
//   B = Woven micro-relief / luster (0..1)     -> subtle textile shading (0.5 = neutral)
//   A = 255

import type { AnisoInfo } from './glUtils';

export const PATTERN_ATLAS_SIZE = 256;
export const PATTERN_ATLAS_BASE_TYPE = 40;
export const PATTERN_ATLAS_LAYER_COUNT = 25;

export const PATTERN_ATLAS_KEYS: readonly string[] = [
  // Checks / Tartans (layers 0..3 -> patternType 40..43)
  'tartan_plaid',
  'glen_plaid',
  'argyle',
  'harlequin',
  // Geometrics (layers 4..5 -> patternType 44..45)
  'ogee',
  'quatrefoil',
  // Florals / Motifs (layers 6..13 -> patternType 46..53)
  'paisley',
  'ditsy_floral',
  'jacobean',
  'toile',
  'chinoiserie',
  'chintz',
  'medallion',
  'fleur_de_lis',
  // Cultural / Woven (layers 14..22 -> patternType 54..62)
  'damask',
  'brocade',
  'matelasse',
  'basketweave',
  'ikat',
  'batik',
  'kente',
  'kilim',
  'mudcloth',
  // Pictorial (layers 23..24 -> patternType 63..64)
  'nautical',
  'celestial',
] as const;

export function isAtlasPatternType(patternType: number): boolean {
  const pt = Math.round(patternType);
  return pt >= PATTERN_ATLAS_BASE_TYPE && pt < PATTERN_ATLAS_BASE_TYPE + PATTERN_ATLAS_LAYER_COUNT;
}

export function patternTypeToAtlasLayer(patternType: number): number {
  const pt = Math.round(patternType);
  if (pt < PATTERN_ATLAS_BASE_TYPE || pt >= PATTERN_ATLAS_BASE_TYPE + PATTERN_ATLAS_LAYER_COUNT) {
    return -1;
  }
  return pt - PATTERN_ATLAS_BASE_TYPE;
}

// Shared CPU pixel cache so Arena, Hangar Inspect, and Thumbnail Baker never re-bake the same layer.
const cpuLayerCache = new Map<number, Uint8Array>();

let sharedCanvas: HTMLCanvasElement | null = null;
let sharedCtx: CanvasRenderingContext2D | null = null;

function getBakeContext(): CanvasRenderingContext2D | null {
  if (sharedCtx) return sharedCtx;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = PATTERN_ATLAS_SIZE;
  c.height = PATTERN_ATLAS_SIZE;
  sharedCanvas = c;
  sharedCtx = c.getContext('2d', { willReadFrequently: true });
  return sharedCtx;
}

/** Draw callback repeated across 3x3 wrap offsets for guaranteed seamless tiling across [0, S). */
function drawWrapped(
  _ctx: CanvasRenderingContext2D,
  S: number,
  drawFn: (ox: number, oy: number) => void
): void {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      drawFn(dx * S, dy * S);
    }
  }
}

/** Deterministic PRNG for organic prints (batik, ditsy, toile, mudcloth). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Helper to compose RGB strings representing (R=secondary, G=tertiary, B=relief) channels cleanly. */
function ch(r: number, g: number, b = 128, a = 1): string {
  const cr = Math.max(0, Math.min(255, Math.round(r)));
  const cg = Math.max(0, Math.min(255, Math.round(g)));
  const cb = Math.max(0, Math.min(255, Math.round(b)));
  return a < 1 ? `rgba(${cr},${cg},${cb},${a.toFixed(3)})` : `rgb(${cr},${cg},${cb})`;
}

/** Applies a subtle seamless woven fabric micro-relief into the B channel (leaving R/G intact). */
function applyWovenRelief(
  data: Uint8ClampedArray,
  S: number,
  mode: 'twill' | 'linen' | 'satin' | 'rib' | 'none',
  amp: number
): void {
  if (mode === 'none' || amp <= 0) return;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const idx = (y * S + x) * 4;
      let d = 0;
      if (mode === 'twill') {
        const t = ((x + y) & 3) < 2 ? 1 : -1;
        d = t * amp;
      } else if (mode === 'linen') {
        const warp = Math.sin((x / S) * Math.PI * 64) * 0.5;
        const weft = Math.sin((y / S) * Math.PI * 64) * 0.5;
        d = (warp + weft) * amp;
      } else if (mode === 'satin') {
        const t = Math.sin(((x * 2 + y) / S) * Math.PI * 32);
        d = t * amp;
      } else if (mode === 'rib') {
        const t = Math.sin((y / S) * Math.PI * 96);
        d = t * amp;
      }
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(data[idx + 2] + d)));
      data[idx + 3] = 255;
    }
  }
}

function drawPaisleyMotif(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  rot: number
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.scale(scale, scale);

  // Outer scalloped boteh silhouette (R channel)
  ctx.beginPath();
  ctx.moveTo(0, -34);
  ctx.bezierCurveTo(22, -26, 26, 10, 8, 28);
  ctx.bezierCurveTo(-8, 42, -28, 28, -22, 6);
  ctx.bezierCurveTo(-18, -10, -4, -14, -10, -28);
  ctx.bezierCurveTo(-12, -34, -5, -36, 0, -34);
  ctx.closePath();
  ctx.fillStyle = ch(235, 15, 168);
  ctx.fill();
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = ch(120, 230, 190);
  ctx.stroke();

  // Inner teardrop core (G trim accent + recessed center)
  ctx.beginPath();
  ctx.moveTo(0, -16);
  ctx.bezierCurveTo(11, -10, 13, 8, 2, 18);
  ctx.bezierCurveTo(-6, 25, -15, 17, -11, 5);
  ctx.bezierCurveTo(-9, -4, -3, -9, 0, -16);
  ctx.closePath();
  ctx.fillStyle = ch(55, 215, 195);
  ctx.fill();

  // Center jewel dot
  ctx.beginPath();
  ctx.arc(0, 7, 5, 0, Math.PI * 2);
  ctx.fillStyle = ch(245, 95, 220);
  ctx.fill();

  // Outer dot fringe
  for (let i = 0; i < 7; i++) {
    const a = -0.9 + i * 0.48;
    const rx = Math.cos(a) * 24;
    const ry = Math.sin(a) * 26 + 6;
    ctx.beginPath();
    ctx.arc(rx, ry, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = ch(60, 225, 185);
    ctx.fill();
  }
  ctx.restore();
}

function drawFleurDeLis(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.fillStyle = ch(235, 30, 185);

  // Central spearhead petal
  ctx.beginPath();
  ctx.moveTo(0, -38);
  ctx.bezierCurveTo(12, -22, 13, -4, 5, 12);
  ctx.lineTo(-5, 12);
  ctx.bezierCurveTo(-13, -4, -12, -22, 0, -38);
  ctx.closePath();
  ctx.fill();

  // Symmetric curling side petals
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(dir * 5, 10);
    ctx.bezierCurveTo(dir * 14, -14, dir * 32, -16, dir * 30, 2);
    ctx.bezierCurveTo(dir * 29, 13, dir * 18, 13, dir * 16, 4);
    ctx.bezierCurveTo(dir * 16, 0, dir * 22, -2, dir * 20, -4);
    ctx.bezierCurveTo(dir * 16, -6, dir * 10, 4, dir * 7, 14);
    ctx.closePath();
    ctx.fill();

    // Lower flaring tail
    ctx.beginPath();
    ctx.moveTo(dir * 4, 18);
    ctx.bezierCurveTo(dir * 14, 20, dir * 18, 28, dir * 13, 33);
    ctx.bezierCurveTo(dir * 8, 30, dir * 5, 25, dir * 2, 24);
    ctx.closePath();
    ctx.fill();
  }

  // Center lower point
  ctx.beginPath();
  ctx.moveTo(-4, 18);
  ctx.lineTo(4, 18);
  ctx.lineTo(0, 35);
  ctx.closePath();
  ctx.fill();

  // Gilded horizontal tie-band (G trim channel)
  ctx.fillStyle = ch(90, 245, 225);
  ctx.fillRect(-16, 11, 32, 7);
  ctx.restore();
}

function drawBlossom(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  petals: number,
  rVal = 230,
  gCenter = 240
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = ch(rVal, 20, 175);
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.62, r * 0.38, r * 0.56, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2);
  ctx.fillStyle = ch(60, gCenter, 210);
  ctx.fill();
  ctx.restore();
}

function bakeLayerPixels(layer: number): Uint8Array {
  const cached = cpuLayerCache.get(layer);
  if (cached) return cached;

  const S = PATTERN_ATLAS_SIZE;
  const ctx = getBakeContext();
  if (!ctx || !sharedCanvas) {
    const empty = new Uint8Array(S * S * 4);
    for (let i = 0; i < S * S; i++) {
      empty[i * 4 + 2] = 128;
      empty[i * 4 + 3] = 255;
    }
    cpuLayerCache.set(layer, empty);
    return empty;
  }

  // Clear to ground (R=0, G=0, B=128 neutral relief, A=255)
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.fillStyle = ch(0, 0, 128);
  ctx.fillRect(0, 0, S, S);

  let weaveMode: 'twill' | 'linen' | 'satin' | 'rib' | 'none' = 'linen';
  let weaveAmp = 10;

  switch (layer) {
    case 0: {
      // 40: tartan_plaid — Scottish multi-band sett + overchecks
      weaveMode = 'twill';
      weaveAmp = 18;
      const drawBands = (vertical: boolean) => {
        const bands: Array<[number, number, number, number]> = [
          [0, 56, 175, 0],
          [72, 18, 220, 0],
          [116, 44, 155, 0],
          [184, 16, 215, 0],
          [222, 14, 125, 0],
        ];
        for (const [pos, w, rVal, gVal] of bands) {
          ctx.fillStyle = ch(rVal, gVal, 138, 0.56);
          if (vertical) ctx.fillRect(pos, 0, w, S);
          else ctx.fillRect(0, pos, S, w);
        }
        // Crisp tertiary overcheck piping stripes
        const pipes: Array<[number, number]> = [
          [26, 4],
          [136, 5],
          [190, 3],
        ];
        for (const [pos, w] of pipes) {
          ctx.fillStyle = ch(40, 240, 180, 0.85);
          if (vertical) ctx.fillRect(pos, 0, w, S);
          else ctx.fillRect(0, pos, S, w);
        }
      };
      drawBands(true);
      drawBands(false);
      break;
    }

    case 1: {
      // 41: glen_plaid — Prince of Wales suiting check + crisp windowpane overcheck
      weaveMode = 'twill';
      weaveAmp = 16;
      const half = S / 2;
      // Quadrant fine striping & houndstooth blocks
      for (let y = 0; y < S; y += 4) {
        for (let x = 0; x < S; x += 4) {
          const qx = x < half ? 0 : 1;
          const qy = y < half ? 0 : 1;
          let hit = false;
          if (qx === 0 && qy === 0) {
            hit = ((x >> 2) & 1) === 0;
          } else if (qx === 1 && qy === 1) {
            hit = ((y >> 2) & 1) === 0;
          } else {
            const cx = (x >> 3) & 1;
            const cy = (y >> 3) & 1;
            const sub = ((x + y) >> 2) & 1;
            hit = cx === cy ? sub === 0 : (x & 4) === 0 && (y & 4) === 0;
          }
          if (hit) {
            ctx.fillStyle = ch(215, 0, 148);
            ctx.fillRect(x, y, 4, 4);
          }
        }
      }
      // Contrasting tertiary windowpane overcheck
      ctx.fillStyle = ch(25, 245, 195);
      ctx.fillRect(62, 0, 4, S);
      ctx.fillRect(0, 62, S, 4);
      ctx.fillRect(190, 0, 3, S);
      ctx.fillRect(0, 190, S, 3);
      break;
    }

    case 2: {
      // 42: argyle — Interlocking diamonds + dashed diagonal raker overstitch
      weaveMode = 'twill';
      weaveAmp = 14;
      const cols = 2;
      const rows = 2;
      const cw = S / cols;
      const chH = S / rows;
      for (let r = -1; r <= rows; r++) {
        for (let c = -1; c <= cols; c++) {
          const cx = (c + 0.5) * cw;
          const cy = (r + 0.5) * chH;
          // Primary diamond
          ctx.beginPath();
          ctx.moveTo(cx, cy - chH * 0.5);
          ctx.lineTo(cx + cw * 0.5, cy);
          ctx.lineTo(cx, cy + chH * 0.5);
          ctx.lineTo(cx - cw * 0.5, cy);
          ctx.closePath();
          ctx.fillStyle = ch((c + r) % 2 === 0 ? 225 : 115, 0, 145);
          ctx.fill();
        }
      }
      // Dashed tertiary raker lines through diamond centers
      ctx.strokeStyle = ch(35, 245, 198);
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      for (let k = -2; k <= 3; k++) {
        ctx.beginPath();
        ctx.moveTo(k * cw, 0);
        ctx.lineTo(k * cw + S, S);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(k * cw + S, 0);
        ctx.lineTo(k * cw, S);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      break;
    }

    case 3: {
      // 43: harlequin — Tall jester diamond checkerboard + gilded trim borders
      weaveMode = 'satin';
      weaveAmp = 16;
      const nx = 4;
      const ny = 2;
      const dx = S / nx;
      const dy = S / ny;
      for (let row = -1; row <= ny + 1; row++) {
        for (let col = -1; col <= nx + 1; col++) {
          const cx = col * dx + (row & 1 ? dx * 0.5 : 0);
          const cy = row * (dy * 0.5);
          ctx.beginPath();
          ctx.moveTo(cx, cy - dy * 0.5);
          ctx.lineTo(cx + dx * 0.5, cy);
          ctx.lineTo(cx, cy + dy * 0.5);
          ctx.lineTo(cx - dx * 0.5, cy);
          ctx.closePath();
          const alt = (row + col) & 1;
          ctx.fillStyle = alt ? ch(235, 0, 165) : ch(15, 0, 112);
          ctx.fill();
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = ch(60, 235, 205);
          ctx.stroke();
        }
      }
      break;
    }

    case 4: {
      // 44: ogee — Ornate S-curve lantern lattice + inner finials
      weaveMode = 'satin';
      weaveAmp = 12;
      const cols = 2;
      const rows = 2;
      const cw = S / cols;
      const chH = S / rows;
      drawWrapped(ctx, S, (ox, oy) => {
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const cx = ox + (c + 0.5) * cw;
            const cy = oy + (r + 0.5) * chH;
            ctx.beginPath();
            ctx.moveTo(cx, cy - chH * 0.5);
            ctx.bezierCurveTo(cx + cw * 0.08, cy - chH * 0.2, cx + cw * 0.5, cy - chH * 0.25, cx + cw * 0.5, cy);
            ctx.bezierCurveTo(cx + cw * 0.5, cy + chH * 0.25, cx + cw * 0.08, cy + chH * 0.2, cx, cy + chH * 0.5);
            ctx.bezierCurveTo(cx - cw * 0.08, cy + chH * 0.2, cx - cw * 0.5, cy + chH * 0.25, cx - cw * 0.5, cy);
            ctx.bezierCurveTo(cx - cw * 0.5, cy - chH * 0.25, cx - cw * 0.08, cy - chH * 0.2, cx, cy - chH * 0.5);
            ctx.closePath();
            ctx.lineWidth = 10;
            ctx.strokeStyle = ch(230, 10, 185);
            ctx.stroke();
            ctx.lineWidth = 3;
            ctx.strokeStyle = ch(40, 240, 215);
            ctx.stroke();

            // Inner diamond finial
            ctx.beginPath();
            ctx.moveTo(cx, cy - 18);
            ctx.lineTo(cx + 12, cy);
            ctx.lineTo(cx, cy + 18);
            ctx.lineTo(cx - 12, cy);
            ctx.closePath();
            ctx.fillStyle = ch(190, 150, 200);
            ctx.fill();
          }
        }
      });
      break;
    }

    case 5: {
      // 45: quatrefoil — Interlocking 4-lobed Moroccan/Gothic tile
      weaveMode = 'linen';
      weaveAmp = 10;
      const step = S / 2;
      drawWrapped(ctx, S, (ox, oy) => {
        for (let r = 0; r < 2; r++) {
          for (let c = 0; c < 2; c++) {
            const cx = ox + (c + 0.5) * step;
            const cy = oy + (r + 0.5) * step;
            const lobeR = step * 0.26;
            const off = step * 0.22;

            // Outer thick ring
            ctx.fillStyle = ch(235, 10, 182);
            for (const [dx, dy] of [
              [0, -off],
              [off, 0],
              [0, off],
              [-off, 0],
            ]) {
              ctx.beginPath();
              ctx.arc(cx + dx, cy + dy, lobeR, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.fillRect(cx - off, cy - off, off * 2, off * 2);

            // Cut inner cutout back to ground + tertiary piping
            ctx.fillStyle = ch(12, 0, 118);
            const innerR = lobeR - 8;
            for (const [dx, dy] of [
              [0, -off],
              [off, 0],
              [0, off],
              [-off, 0],
            ]) {
              ctx.beginPath();
              ctx.arc(cx + dx, cy + dy, innerR, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.fillRect(cx - off + 6, cy - off + 6, (off - 6) * 2, (off - 6) * 2);

            // Center cross-star accent in G
            ctx.strokeStyle = ch(45, 240, 212);
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.moveTo(cx - 14, cy);
            ctx.lineTo(cx + 14, cy);
            ctx.moveTo(cx, cy - 14);
            ctx.lineTo(cx, cy + 14);
            ctx.stroke();
          }
        }
      });
      break;
    }

    case 6: {
      // 46: paisley — Layered boteh teardrops & micro-jewels
      weaveMode = 'satin';
      weaveAmp = 14;
      const placements: Array<[number, number, number, number]> = [
        [64, 68, 1.38, -0.35],
        [192, 196, 1.38, 2.75],
        [194, 62, 1.02, 0.55],
        [62, 192, 1.02, -2.55],
        [128, 128, 0.72, 1.2],
      ];
      drawWrapped(ctx, S, (ox, oy) => {
        for (const [x, y, sc, rot] of placements) {
          drawPaisleyMotif(ctx, ox + x, oy + y, sc, rot);
        }
      });
      break;
    }

    case 7: {
      // 47: ditsy_floral — Scattered delicate micro-blossoms & tiny leaves
      weaveMode = 'linen';
      weaveAmp = 10;
      const rand = mulberry32(74747);
      const pts: Array<[number, number, number, number]> = [];
      for (let i = 0; i < 34; i++) {
        pts.push([rand() * S, rand() * S, 7 + rand() * 8, rand() * Math.PI * 2]);
      }
      drawWrapped(ctx, S, (ox, oy) => {
        for (const [x, y, rad, rot] of pts) {
          // Small paired leaves
          ctx.save();
          ctx.translate(ox + x, oy + y);
          ctx.rotate(rot);
          ctx.fillStyle = ch(145, 55, 148);
          ctx.beginPath();
          ctx.ellipse(rad * 0.9, rad * 0.35, rad * 0.65, rad * 0.25, 0.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.ellipse(-rad * 0.85, -rad * 0.3, rad * 0.55, rad * 0.22, -0.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          drawBlossom(ctx, ox + x, oy + y, rad, 5, 235, 245);
        }
      });
      break;
    }

    case 8: {
      // 48: jacobean — Scrolling botanical vines + stylized crewel blooms
      weaveMode = 'linen';
      weaveAmp = 16;
      drawWrapped(ctx, S, (ox, oy) => {
        // Sinuous scrolling main stem
        ctx.strokeStyle = ch(195, 20, 165);
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(ox + 0, oy + 64);
        ctx.bezierCurveTo(ox + 80, oy + 0, ox + 176, oy + 128, ox + 256, oy + 64);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(ox + 0, oy + 192);
        ctx.bezierCurveTo(ox + 80, oy + 256, ox + 176, oy + 128, ox + 256, oy + 192);
        ctx.stroke();

        // Bold Jacobean serrated foliage
        const leaves: Array<[number, number, number]> = [
          [42, 42, -0.5],
          [128, 72, 0.6],
          [214, 96, -0.4],
          [60, 212, 0.5],
          [176, 178, -0.6],
        ];
        for (const [lx, ly, rot] of leaves) {
          ctx.save();
          ctx.translate(ox + lx, oy + ly);
          ctx.rotate(rot);
          ctx.fillStyle = ch(210, 45, 172);
          ctx.beginPath();
          ctx.ellipse(0, 0, 24, 10, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = ch(60, 220, 195);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-20, 0);
          ctx.lineTo(20, 0);
          ctx.stroke();
          ctx.restore();
        }

        // Stylized multi-layered Jacobean blossoms
        drawBlossom(ctx, ox + 92, oy + 42, 24, 7, 245, 245);
        drawBlossom(ctx, ox + 206, oy + 168, 26, 8, 245, 245);
        drawBlossom(ctx, ox + 38, oy + 150, 16, 6, 220, 235);
      });
      break;
    }

    case 9: {
      // 49: toile — Engraved Toile de Jouy vignettes (fine hatching + ornate frames)
      weaveMode = 'linen';
      weaveAmp = 14;
      drawWrapped(ctx, S, (ox, oy) => {
        const vignettes: Array<[number, number]> = [
          [68, 68],
          [196, 196],
        ];
        for (const [vx, vy] of vignettes) {
          const cx = ox + vx;
          const cy = oy + vy;
          // Ornate baroque cartouche frame
          ctx.strokeStyle = ch(220, 35, 165);
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(cx, cy, 48, 36, 0, 0, Math.PI * 2);
          ctx.stroke();

          // Engraved sky hatching lines
          ctx.strokeStyle = ch(155, 20, 145);
          ctx.lineWidth = 1.5;
          for (let h = -24; h <= 24; h += 5) {
            const span = Math.sqrt(Math.max(0, 1 - (h / 34) ** 2)) * 42;
            ctx.beginPath();
            ctx.moveTo(cx - span, cy + h);
            ctx.lineTo(cx + span, cy + h);
            ctx.stroke();
          }

          // Stylized corsair galleon / spire silhouette inside vignette
          ctx.fillStyle = ch(245, 95, 190);
          ctx.beginPath();
          ctx.moveTo(cx - 28, cy + 8);
          ctx.lineTo(cx + 28, cy + 8);
          ctx.lineTo(cx + 18, cy + 20);
          ctx.lineTo(cx - 18, cy + 20);
          ctx.closePath();
          ctx.fill();

          // Sweeping sails / wings
          ctx.beginPath();
          ctx.moveTo(cx, cy - 22);
          ctx.quadraticCurveTo(cx + 20, cy - 8, cx + 12, cy + 6);
          ctx.lineTo(cx - 12, cy + 6);
          ctx.quadraticCurveTo(cx - 20, cy - 8, cx, cy - 22);
          ctx.fillStyle = ch(235, 215, 205);
          ctx.fill();
        }
        // Small engraved floral sprig spacers in alternating corners
        drawBlossom(ctx, ox + 196, oy + 68, 14, 5, 205, 190);
        drawBlossom(ctx, ox + 68, oy + 196, 14, 5, 205, 190);
      });
      break;
    }

    case 10: {
      // 50: chinoiserie — Bamboo stems, cloud scrolls & cherry blossoms
      weaveMode = 'satin';
      weaveAmp = 14;
      drawWrapped(ctx, S, (ox, oy) => {
        // Vertical segmented bamboo stalks
        const stalks = [48, 152, 224];
        for (const sx of stalks) {
          ctx.strokeStyle = ch(195, 20, 165);
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(ox + sx, oy);
          ctx.lineTo(ox + sx + 8, oy + S);
          ctx.stroke();
          // Bamboo joints
          ctx.strokeStyle = ch(75, 230, 195);
          ctx.lineWidth = 3;
          for (let jy = 24; jy < S; jy += 48) {
            ctx.beginPath();
            ctx.moveTo(ox + sx - 4, oy + jy);
            ctx.lineTo(ox + sx + 10, oy + jy);
            ctx.stroke();
          }
        }

        // Stylized auspicious cloud scrolls
        const clouds: Array<[number, number]> = [
          [102, 74],
          [194, 184],
        ];
        for (const [cx, cy] of clouds) {
          ctx.strokeStyle = ch(235, 165, 195);
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(ox + cx - 16, oy + cy, 12, Math.PI * 0.5, Math.PI * 1.9);
          ctx.arc(ox + cx, oy + cy - 6, 15, Math.PI, Math.PI * 2);
          ctx.arc(ox + cx + 18, oy + cy, 11, Math.PI * 1.1, Math.PI * 0.5);
          ctx.stroke();
        }

        // Blossoms along boughs
        drawBlossom(ctx, ox + 62, oy + 132, 16, 5, 240, 245);
        drawBlossom(ctx, ox + 164, oy + 46, 15, 5, 240, 245);
        drawBlossom(ctx, ox + 136, oy + 218, 17, 5, 240, 245);
      });
      break;
    }

    case 11: {
      // 51: chintz — Lush glazed botanical clusters with layered petals
      weaveMode = 'satin';
      weaveAmp = 18;
      drawWrapped(ctx, S, (ox, oy) => {
        const bouquets: Array<[number, number, number]> = [
          [72, 72, 34],
          [198, 196, 36],
          [192, 64, 22],
          [64, 198, 24],
        ];
        for (const [bx, by, br] of bouquets) {
          // Foliage fan behind rose
          ctx.fillStyle = ch(150, 35, 150);
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2 + 0.3;
            ctx.save();
            ctx.translate(ox + bx, oy + by);
            ctx.rotate(a);
            ctx.beginPath();
            ctx.ellipse(br * 0.9, 0, br * 0.6, br * 0.25, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          // Outer & inner layered petals
          drawBlossom(ctx, ox + bx, oy + by, br, 8, 225, 120);
          drawBlossom(ctx, ox + bx, oy + by, br * 0.58, 6, 250, 245);
        }
      });
      break;
    }

    case 12: {
      // 52: medallion — Concentric ornate 12-petal rosette + corner spandrels
      weaveMode = 'satin';
      weaveAmp = 12;
      drawWrapped(ctx, S, (ox, oy) => {
        const drawRosette = (cx: number, cy: number, rad: number) => {
          // Outer beaded ring
          ctx.strokeStyle = ch(95, 235, 200);
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(cx, cy, rad, 0, Math.PI * 2);
          ctx.stroke();

          // 12 pointed lotus petals
          ctx.fillStyle = ch(235, 35, 185);
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2;
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(a);
            ctx.beginPath();
            ctx.moveTo(0, -rad * 0.25);
            ctx.quadraticCurveTo(rad * 0.2, -rad * 0.65, 0, -rad * 0.94);
            ctx.quadraticCurveTo(-rad * 0.2, -rad * 0.65, 0, -rad * 0.25);
            ctx.fill();
            ctx.restore();
          }

          // Inner sunburst ring
          ctx.beginPath();
          ctx.arc(cx, cy, rad * 0.38, 0, Math.PI * 2);
          ctx.fillStyle = ch(40, 240, 215);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(cx, cy, rad * 0.18, 0, Math.PI * 2);
          ctx.fillStyle = ch(245, 70, 230);
          ctx.fill();
        };
        drawRosette(ox + 128, oy + 128, 86);
        drawRosette(ox + 0, oy + 0, 48);
      });
      break;
    }

    case 13: {
      // 53: fleur_de_lis — Heraldic half-drop royal Fleur-de-Lis + diamond trellis dots
      weaveMode = 'satin';
      weaveAmp = 16;
      drawWrapped(ctx, S, (ox, oy) => {
        // Subtle diamond trellis in background
        ctx.strokeStyle = ch(95, 85, 145);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(ox, oy + 128);
        ctx.lineTo(ox + 128, oy);
        ctx.lineTo(ox + 256, oy + 128);
        ctx.lineTo(ox + 128, oy + 256);
        ctx.closePath();
        ctx.stroke();

        drawFleurDeLis(ctx, ox + 128, oy + 128, 1.35);
        drawFleurDeLis(ctx, ox + 0, oy + 0, 1.35);
      });
      break;
    }

    case 14: {
      // 54: damask — Symmetrical baroque acanthus & urn jacquard
      weaveMode = 'satin';
      weaveAmp = 20;
      drawWrapped(ctx, S, (ox, oy) => {
        const drawDamaskUnit = (cx: number, cy: number) => {
          for (const dir of [-1, 1]) {
            ctx.save();
            ctx.translate(cx, cy);
            ctx.scale(dir, 1);

            // Sweeping baroque acanthus scroll
            ctx.fillStyle = ch(220, 25, 195);
            ctx.beginPath();
            ctx.moveTo(0, -64);
            ctx.bezierCurveTo(38, -56, 58, -16, 46, 20);
            ctx.bezierCurveTo(36, 48, 16, 62, 0, 68);
            ctx.bezierCurveTo(8, 38, 26, 26, 22, 0);
            ctx.bezierCurveTo(18, -24, 6, -34, 0, -64);
            ctx.closePath();
            ctx.fill();

            // Inner curling fern tendril
            ctx.strokeStyle = ch(90, 195, 220);
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(4, -22);
            ctx.bezierCurveTo(28, -32, 36, 6, 14, 18);
            ctx.stroke();
            ctx.restore();
          }
          // Central crown finial
          ctx.beginPath();
          ctx.moveTo(cx, cy - 36);
          ctx.lineTo(cx + 14, cy);
          ctx.lineTo(cx, cy + 32);
          ctx.lineTo(cx - 14, cy);
          ctx.closePath();
          ctx.fillStyle = ch(190, 165, 225);
          ctx.fill();
        };
        drawDamaskUnit(ox + 128, oy + 128);
        drawDamaskUnit(ox + 0, oy + 0);
      });
      break;
    }

    case 15: {
      // 55: brocade — Heavy gilded filigree & baroque rosette jacquard
      weaveMode = 'satin';
      weaveAmp = 22;
      drawWrapped(ctx, S, (ox, oy) => {
        // Dense gilded vine web
        ctx.strokeStyle = ch(110, 235, 215);
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(ox + 128, oy + 128, 92, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(ox + 0, oy + 0, 64, 0, Math.PI * 2);
        ctx.stroke();

        // Ornate petals + metallic highlights
        drawBlossom(ctx, ox + 128, oy + 128, 56, 8, 235, 250);
        drawBlossom(ctx, ox + 0, oy + 0, 38, 8, 225, 245);

        // Interlocking gilded beading
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(ox + 128 + Math.cos(a) * 76, oy + 128 + Math.sin(a) * 76, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = ch(85, 250, 235);
          ctx.fill();
        }
      });
      break;
    }

    case 16: {
      // 56: matelasse — Quilted pillowed diamond upholstery + tufted intersection stitches
      weaveMode = 'none';
      weaveAmp = 0;
      const img = ctx.createImageData(S, S);
      const d = img.data;
      const freq = 4; // 4x4 quilted diamonds
      for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
          const u = (x / S) * freq;
          const v = (y / S) * freq;
          // Rotated diamond coordinates
          const du = Math.abs(((u + v) % 1 + 1) % 1 - 0.5) * 2;
          const dv = Math.abs(((u - v) % 1 + 1) % 1 - 0.5) * 2;
          const edge = Math.min(1 - du, 1 - dv);
          // Smooth pillow dome height
          const pillow = Math.pow(Math.max(0, Math.min(1, edge * 1.45)), 0.55);
          const crease = 1 - Math.min(1, edge * 10);
          const stitch = edge < 0.09 && (((x + y) >> 2) & 1) === 0 ? 1 : 0;
          const tuft = Math.hypot(du - 1, dv - 1) < 0.14 || Math.hypot(du, dv) < 0.14 ? 1 : 0;

          const idx = (y * S + x) * 4;
          d[idx] = Math.round(crease * 205 + pillow * 35); // R: channel shadow + subtle sheen
          d[idx + 1] = Math.round(Math.max(stitch * 220, tuft * 245)); // G: quilt stitches & buttons
          d[idx + 2] = Math.round(60 + pillow * 185); // B: strong 3D puffy relief
          d[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      break;
    }

    case 17: {
      // 57: basketweave — 3-strand over-under woven blocks with edge bevel shading
      weaveMode = 'none';
      weaveAmp = 0;
      const img = ctx.createImageData(S, S);
      const d = img.data;
      const cells = 4; // 4x4 weave blocks across 256px
      const cellPx = S / cells;
      for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
          const cx = Math.floor(x / cellPx);
          const cy = Math.floor(y / cellPx);
          const horiz = ((cx + cy) & 1) === 0;
          const lx = (x % cellPx) / cellPx;
          const ly = (y % cellPx) / cellPx;
          const along = horiz ? lx : ly;
          const across = horiz ? ly : lx;

          // 3 parallel strands inside each block
          const strandPos = (across * 3) % 1;
          const strandGap = Math.min(strandPos, 1 - strandPos);
          const arch = Math.sin(along * Math.PI); // 0 at tucked ends, 1 at center crest
          const strandRound = Math.sin(strandPos * Math.PI);
          const groove = strandGap < 0.08 ? 0.25 : 1.0;

          const idx = (y * S + x) * 4;
          const rVal = horiz ? 210 * arch * groove : 55 * arch * groove;
          const gVal = strandRound > 0.85 && arch > 0.72 ? 215 : 0;
          const bVal = 55 + 190 * (arch * 0.72 + strandRound * 0.28) * groove;
          d[idx] = Math.round(rVal);
          d[idx + 1] = Math.round(gVal);
          d[idx + 2] = Math.round(Math.max(0, Math.min(255, bVal)));
          d[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      break;
    }

    case 18: {
      // 58: ikat — Resist-dyed feathered stepped diamonds (characteristic warp bleed)
      weaveMode = 'rib';
      weaveAmp = 14;
      const rand = mulberry32(5858);
      for (let x = 0; x < S; x += 2) {
        const u = (x / S) * 4; // 4 columns of ikat diamonds
        const tri = 1 - Math.abs((u % 1) * 2 - 1);
        const bleed = (rand() - 0.5) * 18;
        const h1 = tri * 44;
        for (const cy of [64, 192]) {
          // Outer feathered diamond band
          ctx.fillStyle = ch(225, 10, 155);
          ctx.fillRect(x, cy - h1 + bleed, 2, h1 * 2);
          // Inner resist core
          const h2 = Math.max(0, h1 - 14);
          if (h2 > 2) {
            ctx.fillStyle = ch(25, 0, 118);
            ctx.fillRect(x, cy - h2 + bleed * 0.7, 2, h2 * 2);
          }
          // Bright feathered accent diamond center
          const h3 = Math.max(0, h1 - 26);
          if (h3 > 2) {
            ctx.fillStyle = ch(45, 240, 195);
            ctx.fillRect(x, cy - h3 + bleed * 0.5, 2, h3 * 2);
          }
        }
      }
      break;
    }

    case 19: {
      // 59: batik — Organic wax-resist Kawung blossoms + fine wax crackle veins
      weaveMode = 'linen';
      weaveAmp = 12;
      drawWrapped(ctx, S, (ox, oy) => {
        // Kawung 4-petal geometric palm-fruit medallions
        for (let r = 0; r < 2; r++) {
          for (let c = 0; c < 2; c++) {
            const cx = ox + (c + 0.5) * 128;
            const cy = oy + (r + 0.5) * 128;
            for (let k = 0; k < 4; k++) {
              const a = (k / 4) * Math.PI * 2 + Math.PI * 0.25;
              ctx.save();
              ctx.translate(cx, cy);
              ctx.rotate(a);
              ctx.fillStyle = ch(225, 25, 165);
              ctx.beginPath();
              ctx.ellipse(28, 0, 26, 16, 0, 0, Math.PI * 2);
              ctx.fill();
              // Two inner resist dots
              ctx.fillStyle = ch(40, 240, 200);
              ctx.beginPath();
              ctx.arc(24, 0, 4, 0, Math.PI * 2);
              ctx.arc(38, 0, 3, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            }
          }
        }
        // Organic wax-crackle network
        const rand = mulberry32(5959);
        ctx.strokeStyle = ch(65, 210, 185);
        ctx.lineWidth = 1.4;
        for (let i = 0; i < 24; i++) {
          let px = rand() * S;
          let py = rand() * S;
          ctx.beginPath();
          ctx.moveTo(ox + px, oy + py);
          for (let s = 0; s < 4; s++) {
            px += (rand() - 0.5) * 34;
            py += (rand() - 0.5) * 34;
            ctx.lineTo(ox + px, oy + py);
          }
          ctx.stroke();
        }
      });
      break;
    }

    case 20: {
      // 60: kente — Authentic Ashanti strip-woven geometric bands & stepped blocks
      weaveMode = 'rib';
      weaveAmp = 18;
      // 4 horizontal woven strips across 256px
      const stripH = 64;
      for (let s = 0; s < 4; s++) {
        const y0 = s * stripH;
        // Border pinstripes
        ctx.fillStyle = ch(45, 245, 195);
        ctx.fillRect(0, y0, S, 5);
        ctx.fillRect(0, y0 + stripH - 5, S, 5);

        if (s % 2 === 0) {
          // Alternating dense warp-stripe & checkered kente blocks
          for (let b = 0; b < 4; b++) {
            const x0 = b * 64;
            if (b % 2 === 0) {
              for (let lx = 0; lx < 64; lx += 8) {
                ctx.fillStyle = (lx >> 3) & 1 ? ch(235, 0, 165) : ch(35, 235, 190);
                ctx.fillRect(x0 + lx, y0 + 8, 6, stripH - 16);
              }
            } else {
              for (let r = 0; r < 4; r++) {
                for (let c = 0; c < 4; c++) {
                  if ((r + c) & 1) {
                    ctx.fillStyle = ch(235, 20, 170);
                    ctx.fillRect(x0 + c * 16, y0 + 8 + r * 12, 16, 12);
                  }
                }
              }
            }
          }
        } else {
          // Stepped zigzag adwinasa band
          for (let c = 0; c < 16; c++) {
            const stepY = Math.abs((c % 4) - 2) * 12;
            ctx.fillStyle = ch(230, 15, 175);
            ctx.fillRect(c * 16, y0 + 10 + stepY, 16, 20);
            ctx.fillStyle = ch(40, 245, 205);
            ctx.fillRect(c * 16 + 4, y0 + 16 + stepY, 8, 8);
          }
        }
      }
      break;
    }

    case 21: {
      // 61: kilim — Flat-weave stepped sawtooth tribal medallions & border bars
      weaveMode = 'rib';
      weaveAmp = 18;
      // Top & bottom tribal sawtooth bands
      for (const yBase of [0, 128]) {
        ctx.fillStyle = ch(190, 15, 155);
        ctx.fillRect(0, yBase, S, 12);
        // Stepped diamond medallion centered in band
        for (let cx of [64, 192]) {
          const cy = yBase + 68;
          for (let step = 0; step < 5; step++) {
            const w = (5 - step) * 20;
            const h = 10;
            ctx.fillStyle = step % 2 === 0 ? ch(235, 0, 175) : ch(45, 240, 200);
            ctx.fillRect(cx - w / 2, cy - step * h - h / 2, w, h);
            ctx.fillRect(cx - w / 2, cy + step * h - h / 2, w, h);
          }
          // Center eye diamond
          ctx.fillStyle = ch(20, 245, 215);
          ctx.fillRect(cx - 10, cy - 6, 20, 12);
        }
      }
      break;
    }

    case 22: {
      // 62: mudcloth — Hand-drawn Bògòlanfini geometric bands (chevrons, X's, comb-teeth, dots)
      weaveMode = 'linen';
      weaveAmp = 18;
      ctx.strokeStyle = ch(235, 15, 172);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Row 1: Bold double chevrons
      ctx.lineWidth = 6;
      for (const yOff of [20, 38]) {
        ctx.beginPath();
        for (let x = 0; x <= S; x += 32) {
          ctx.lineTo(x, yOff + ((x / 32) & 1 ? 14 : 0));
        }
        ctx.stroke();
      }

      // Row 2: Divider + dotted diamonds
      ctx.fillStyle = ch(220, 40, 165);
      ctx.fillRect(0, 74, S, 5);
      for (let x = 16; x < S; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 86);
        ctx.lineTo(x + 14, 108);
        ctx.lineTo(x, 130);
        ctx.lineTo(x - 14, 108);
        ctx.closePath();
        ctx.lineWidth = 4;
        ctx.strokeStyle = ch(235, 10, 170);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, 108, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = ch(45, 240, 200);
        ctx.fill();
      }

      // Row 3: Cross-hatched X's & vertical comb bars
      ctx.fillStyle = ch(220, 40, 165);
      ctx.fillRect(0, 144, S, 5);
      ctx.lineWidth = 5;
      for (let x = 24; x < S; x += 64) {
        ctx.strokeStyle = ch(235, 15, 170);
        ctx.beginPath();
        ctx.moveTo(x - 14, 162);
        ctx.lineTo(x + 14, 198);
        ctx.moveTo(x + 14, 162);
        ctx.lineTo(x - 14, 198);
        ctx.stroke();
        // Comb dashes beside X
        ctx.strokeStyle = ch(60, 235, 195);
        for (let k = 0; k < 3; k++) {
          ctx.beginPath();
          ctx.moveTo(x + 26 + k * 8, 164);
          ctx.lineTo(x + 26 + k * 8, 196);
          ctx.stroke();
        }
      }

      // Row 4: Dash-and-dot footer
      ctx.fillStyle = ch(220, 40, 165);
      ctx.fillRect(0, 214, S, 5);
      for (let x = 10; x < S; x += 24) {
        ctx.fillStyle = (x / 24) & 1 ? ch(235, 0, 165) : ch(50, 240, 200);
        ctx.beginPath();
        ctx.arc(x, 236, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 23: {
      // 63: nautical — Corsair anchors, compass roses & coiled rope rings
      weaveMode = 'linen';
      weaveAmp = 14;
      const drawAnchor = (cx: number, cy: number, rot: number) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.strokeStyle = ch(235, 25, 185);
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        // Shank
        ctx.beginPath();
        ctx.moveTo(0, -24);
        ctx.lineTo(0, 24);
        // Stock bar
        ctx.moveTo(-14, -14);
        ctx.lineTo(14, -14);
        ctx.stroke();
        // Fluke arc
        ctx.beginPath();
        ctx.arc(0, 4, 21, 0.18 * Math.PI, 0.82 * Math.PI);
        ctx.stroke();
        // Crown ring (G trim)
        ctx.strokeStyle = ch(60, 245, 210);
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, -28, 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      };
      const drawCompass = (cx: number, cy: number) => {
        ctx.save();
        ctx.translate(cx, cy);
        // Outer ring
        ctx.strokeStyle = ch(185, 80, 175);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 24, 0, Math.PI * 2);
        ctx.stroke();
        // 4 major points (R) + 4 minor points (G)
        for (let i = 0; i < 8; i++) {
          const major = (i & 1) === 0;
          const len = major ? 28 : 17;
          ctx.save();
          ctx.rotate((i / 8) * Math.PI * 2);
          ctx.fillStyle = major ? ch(240, 20, 195) : ch(50, 245, 215);
          ctx.beginPath();
          ctx.moveTo(0, -len);
          ctx.lineTo(5, 0);
          ctx.lineTo(-5, 0);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      };
      drawWrapped(ctx, S, (ox, oy) => {
        drawAnchor(ox + 64, oy + 64, -0.3);
        drawAnchor(ox + 192, oy + 192, 0.3);
        drawCompass(ox + 192, oy + 64);
        drawCompass(ox + 64, oy + 192);
      });
      break;
    }

    case 24: {
      // 64: celestial — Crescent moons, 8-point starbursts, ringed planets & constellations
      weaveMode = 'satin';
      weaveAmp = 10;
      const drawStar8 = (cx: number, cy: number, r: number) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.fillStyle = ch(240, 215, 225);
        for (let i = 0; i < 8; i++) {
          const len = (i & 1) === 0 ? r : r * 0.52;
          ctx.save();
          ctx.rotate((i / 8) * Math.PI * 2);
          ctx.beginPath();
          ctx.moveTo(0, -len);
          ctx.lineTo(3.5, 0);
          ctx.lineTo(-3.5, 0);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      };
      const drawCrescent = (cx: number, cy: number, r: number, rot: number) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fillStyle = ch(235, 35, 190);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(r * 0.42, -r * 0.14, r * 0.84, 0, Math.PI * 2);
        ctx.fillStyle = ch(0, 0, 128);
        ctx.fill();
        ctx.restore();
      };
      drawWrapped(ctx, S, (ox, oy) => {
        // Dotted orbital constellation arcs
        ctx.strokeStyle = ch(95, 190, 170);
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 7]);
        ctx.beginPath();
        ctx.arc(ox + 128, oy + 128, 96, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        drawCrescent(ox + 68, oy + 68, 28, -0.4);
        drawCrescent(ox + 196, oy + 196, 24, 2.5);
        drawStar8(ox + 192, oy + 64, 26);
        drawStar8(ox + 64, oy + 196, 22);

        // Ringed planet at center
        ctx.save();
        ctx.translate(ox + 128, oy + 128);
        ctx.fillStyle = ch(230, 30, 185);
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = ch(75, 245, 225);
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.ellipse(0, 0, 32, 9, -0.35, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Scattered pinpoint stars
        const rand = mulberry32(6464);
        for (let i = 0; i < 28; i++) {
          ctx.beginPath();
          ctx.arc(ox + rand() * S, oy + rand() * S, 1.5 + rand() * 2, 0, Math.PI * 2);
          ctx.fillStyle = ch(120, 245, 225);
          ctx.fill();
        }
      });
      break;
    }

    default:
      break;
  }

  const imageData = ctx.getImageData(0, 0, S, S);
  applyWovenRelief(imageData.data, S, weaveMode, weaveAmp);
  const out = new Uint8Array(imageData.data.buffer.slice(0));
  cpuLayerCache.set(layer, out);
  return out;
}

export class PatternAtlas2DArray {
  private tex: WebGLTexture | null = null;
  private readonly uploaded = new Uint8Array(PATTERN_ATLAS_LAYER_COUNT);
  private needsMipmap = false;

  public init(gl: WebGL2RenderingContext, aniso?: AnisoInfo): void {
    this.destroy(gl);
    const tex = gl.createTexture();
    if (!tex) return;

    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.texImage3D(
      gl.TEXTURE_2D_ARRAY,
      0,
      gl.RGBA8,
      PATTERN_ATLAS_SIZE,
      PATTERN_ATLAS_SIZE,
      PATTERN_ATLAS_LAYER_COUNT,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null
    );
    // Seamless REPEAT wrap + trilinear mipmaps + optional anisotropic filtering
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    if (aniso?.ext && aniso.maxAniso > 1) {
      gl.texParameterf(
        gl.TEXTURE_2D_ARRAY,
        aniso.ext.TEXTURE_MAX_ANISOTROPY_EXT,
        Math.min(4, aniso.maxAniso)
      );
    }

    // Seed layer 0 immediately so the texture is complete even before any atlas kit is active.
    const layer0 = bakeLayerPixels(0);
    gl.texSubImage3D(
      gl.TEXTURE_2D_ARRAY,
      0,
      0,
      0,
      0,
      PATTERN_ATLAS_SIZE,
      PATTERN_ATLAS_SIZE,
      1,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      layer0
    );
    this.uploaded[0] = 1;
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);

    this.tex = tex;
    this.needsMipmap = false;
  }

  public getTexture(): WebGLTexture | null {
    return this.tex;
  }

  /** Lazily uploads a single atlas layer (0..24) on demand. */
  public ensureLayer(gl: WebGL2RenderingContext, layer: number): void {
    if (!this.tex) return;
    if (layer < 0 || layer >= PATTERN_ATLAS_LAYER_COUNT) return;
    if (this.uploaded[layer]) return;

    const pixels = bakeLayerPixels(layer);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
    gl.texSubImage3D(
      gl.TEXTURE_2D_ARRAY,
      0,
      0,
      0,
      layer,
      PATTERN_ATLAS_SIZE,
      PATTERN_ATLAS_SIZE,
      1,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      pixels
    );
    this.uploaded[layer] = 1;
    this.needsMipmap = true;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  }

  /** Ensures the atlas layer for a cosmetic kit patternType (40..64) is uploaded. */
  public ensurePatternType(gl: WebGL2RenderingContext, patternType: number): void {
    const layer = patternTypeToAtlasLayer(patternType);
    if (layer >= 0) {
      this.ensureLayer(gl, layer);
    }
  }

  /** Flushes mipmap regeneration if any new layers were uploaded since last flush. */
  public flushMipmaps(gl: WebGL2RenderingContext): void {
    if (!this.tex || !this.needsMipmap) return;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    this.needsMipmap = false;
  }

  /** Convenience: ensure a batch of patternTypes and regenerate mipmaps once. */
  public syncPatternTypes(gl: WebGL2RenderingContext, patternTypes: Iterable<number>): void {
    if (!this.tex) return;
    for (const pt of patternTypes) {
      this.ensurePatternType(gl, pt);
    }
    this.flushMipmaps(gl);
  }

  public destroy(gl: WebGL2RenderingContext): void {
    if (this.tex) {
      gl.deleteTexture(this.tex);
      this.tex = null;
    }
    this.uploaded.fill(0);
    this.needsMipmap = false;
  }
}
