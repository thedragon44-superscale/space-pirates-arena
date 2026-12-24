// src/utils/assetAlphaProcessor.ts
// Pure client-side Canvas2D + lazy ONNX WASM/WebGPU alpha cutout, edge defringing,
// auto-trimming, aspect framing, and RGBA WebP encoding pipeline.
// Zero backend/Pi 5 CPU overhead; outputs standard File objects compatible with MinIO/S3.
import { canvasToBlob, replaceExt, sniffBlobFormat } from './imageOptimize';

export type CutoutMode = 'ai' | 'solid_key' | 'none';
export type AssetAspectPreset = 'free' | 'portrait_3_4' | 'square_1_1';
export type RGBColor = [number, number, number];

export interface SolidBgKeyOptions {
  /** Euclidean RGB distance tolerance (0..80, default 24). */
  tolerance?: number;
  /** Soft edge feather band beyond tolerance (0..12, default 4). */
  feather?: number;
  /** Optional custom RGB key color (e.g. from eyedropper); defaults to 4-corner auto-sample. */
  keyColor?: RGBColor | null;
}

export interface AiCutoutOptions {
  /** Maximum edge sent to ONNX (ISNet runs at 1024px internally; default 1024). */
  maxDim?: number;
  /** Optional self-hosted WASM/model directory (e.g. '/vendor/bg-removal/'). */
  publicPath?: string;
  /** Optional progress callback receiving (stageKey, progressPct 0..100). */
  onProgress?: (stage: string, progressPct: number) => void;
}

export interface DefringeOptions {
  /** Edge alpha erosion radius in pixels (0..3, default 1). */
  erodePx?: number;
  /** Replace semi-transparent fringe RGB with nearest opaque neighbor RGB (default true). */
  decontaminate?: boolean;
}

export interface TrimEncodeOptions {
  /** Auto-trim transparent margins around subject (default true). */
  autoTrim?: boolean;
  /** Output framing preset (default 'free'). */
  aspectPreset?: AssetAspectPreset;
  /** Padding ratio around cropped subject (default 0.04 = 4%). */
  padRatio?: number;
  /** Maximum output width or height in pixels (default 1024). */
  maxDim?: number;
  /** WebP quality 0..1 (default 0.92). */
  quality?: number;
  /** Original filename used to derive '<stem>.webp'. */
  filename?: string;
  /** Also build a 256px WebP thumbnail matching the MinIO upload pipeline (default true). */
  generateThumbnail?: boolean;
}

export interface ProcessedAssetResult {
  file: File;
  thumbnail?: File;
  width: number;
  height: number;
  bytes: number;
  format: 'webp' | 'png';
  originalWidth: number;
  originalHeight: number;
}

export interface ProcessAssetPipelineOptions {
  mode: CutoutMode;
  tolerance?: number;
  feather?: number;
  keyColor?: RGBColor | null;
  erodePx?: number;
  decontaminate?: boolean;
  autoTrim?: boolean;
  aspectPreset?: AssetAspectPreset;
  padRatio?: number;
  maxDim?: number;
  quality?: number;
  filename?: string;
  generateThumbnail?: boolean;
  publicPath?: string;
  onProgress?: (stage: string, progressPct: number) => void;
}

const THUMB_MAX_EDGE = 256;
const THUMB_QUALITY = 0.78;
const ALPHA_TRIM_THRESHOLD = 8;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function cloneImageData(src: ImageData): ImageData {
  return new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
}

/**
 * Decodes any browser-supported image File/Blob into an RGBA ImageData buffer.
 */
export async function decodeBlobToImageData(input: Blob | File): Promise<ImageData> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(input);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = bmp.width;
        canvas.height = bmp.height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('Canvas 2D context unavailable');
        ctx.drawImage(bmp, 0, 0);
        return ctx.getImageData(0, 0, bmp.width, bmp.height);
      } finally {
        bmp.close();
      }
    } catch {
      // Fall through to HTMLImageElement decoder
    }
  }

  const objectUrl = URL.createObjectURL(input);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image'));
      el.src = objectUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.drawImage(img, 0, 0);
    return ctx.getImageData(0, 0, img.naturalWidth, img.naturalHeight);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Samples the 4 image corners and picks the dominant/consensus background RGB.
 * Resilient if 1 corner happens to overlap foreground artwork.
 */
export function sampleCornerBackgroundColor(imageData: ImageData): RGBColor {
  const { width, height, data } = imageData;
  if (width <= 0 || height <= 0) return [255, 255, 255];

  const insetX = width > 4 ? 1 : 0;
  const insetY = height > 4 ? 1 : 0;
  const coords: Array<[number, number]> = [
    [insetX, insetY],
    [width - 1 - insetX, insetY],
    [insetX, height - 1 - insetY],
    [width - 1 - insetX, height - 1 - insetY],
  ];

  const samples: RGBColor[] = [];
  for (const [x, y] of coords) {
    const off = (y * width + x) * 4;
    if (data[off + 3] > ALPHA_TRIM_THRESHOLD) {
      samples.push([data[off], data[off + 1], data[off + 2]]);
    }
  }

  if (samples.length === 0) return [255, 255, 255];
  if (samples.length === 1) return samples[0];

  // Choose the sample with the smallest sum of distances to all other corner samples (medoid)
  let bestIdx = 0;
  let bestDistSum = Number.POSITIVE_INFINITY;
  for (let i = 0; i < samples.length; i++) {
    let distSum = 0;
    for (let j = 0; j < samples.length; j++) {
      if (i === j) continue;
      const dr = samples[i][0] - samples[j][0];
      const dg = samples[i][1] - samples[j][1];
      const db = samples[i][2] - samples[j][2];
      distSum += Math.sqrt(dr * dr + dg * dg + db * db);
    }
    if (distSum < bestDistSum) {
      bestDistSum = distSum;
      bestIdx = i;
    }
  }

  // Average corners within 20 RGB distance of the medoid for stable noise averaging
  const anchor = samples[bestIdx];
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;
  for (const s of samples) {
    const dr = s[0] - anchor[0];
    const dg = s[1] - anchor[1];
    const db = s[2] - anchor[2];
    if (Math.sqrt(dr * dr + dg * dg + db * db) <= 20) {
      rSum += s[0];
      gSum += s[1];
      bSum += s[2];
      count++;
    }
  }

  return count > 0
    ? [Math.round(rSum / count), Math.round(gSum / count), Math.round(bSum / count)]
    : anchor;
}

/**
 * Mode A — Solid-BG Key (<20ms):
 * Runs an iterative 4-way BFS flood-fill from image borders within Euclidean RGB `tolerance`
 * so interior white eyes/highlights/armor are never punched out, with soft alpha feathering
 * along border-connected pixels between `tolerance` and `tolerance + feather`.
 */
export function removeSolidBackground(
  imageData: ImageData,
  options: SolidBgKeyOptions = {}
): ImageData {
  const tolerance = clamp(options.tolerance ?? 24, 0, 80);
  const feather = clamp(options.feather ?? 4, 0, 12);
  const out = cloneImageData(imageData);
  const { width, height, data } = out;
  const total = width * height;
  if (total === 0) return out;

  const [kr, kg, kb] = options.keyColor ?? sampleCornerBackgroundColor(out);
  const tolSq = tolerance * tolerance;
  const maxFeatherDist = tolerance + feather;
  const maxFeatherSq = maxFeatherDist * maxFeatherDist;

  // 0 = unvisited, 1 = queued/removed (flooded), 2 = feathered rim
  const state = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const distSqAt = (idx: number): number => {
    const off = idx * 4;
    const dr = data[off] - kr;
    const dg = data[off + 1] - kg;
    const db = data[off + 2] - kb;
    return dr * dr + dg * dg + db * db;
  };

  const trySeedOrVisit = (idx: number) => {
    if (state[idx] === 1) return;
    const off = idx * 4;
    const origA = data[off + 3];

    // Pre-existing transparent pixels let border flood-fill traverse cleanly
    if (origA <= ALPHA_TRIM_THRESHOLD) {
      state[idx] = 1;
      data[off + 3] = 0;
      queue[tail++] = idx;
      return;
    }

    const dSq = distSqAt(idx);
    if (dSq <= tolSq) {
      state[idx] = 1;
      data[off + 3] = 0;
      queue[tail++] = idx;
    } else if (feather > 0 && dSq <= maxFeatherSq && state[idx] === 0) {
      state[idx] = 2;
      const dist = Math.sqrt(dSq);
      const ratio = clamp((dist - tolerance) / feather, 0, 1);
      data[off + 3] = Math.round(origA * ratio);
    }
  };

  // Seed all 4 borders
  for (let x = 0; x < width; x++) {
    trySeedOrVisit(x);
    if (height > 1) trySeedOrVisit((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    trySeedOrVisit(y * width);
    if (width > 1) trySeedOrVisit(y * width + (width - 1));
  }

  // Iterative 4-way BFS
  while (head < tail) {
    const idx = queue[head++];
    const x = idx % width;
    const y = (idx - x) / width;

    if (x > 0) trySeedOrVisit(idx - 1);
    if (x + 1 < width) trySeedOrVisit(idx + 1);
    if (y > 0) trySeedOrVisit(idx - width);
    if (y + 1 < height) trySeedOrVisit(idx + width);
  }

  return out;
}

async function downscaleBlobForAi(input: Blob | File, maxDim = 1024): Promise<Blob> {
  const cap = Math.max(64, Math.round(maxDim));
  const decoded = await decodeBlobToImageData(input);
  const longest = Math.max(decoded.width, decoded.height);
  if (longest <= cap) {
    return input;
  }
  const scale = cap / longest;
  const outW = Math.max(1, Math.round(decoded.width * scale));
  const outH = Math.max(1, Math.round(decoded.height * scale));

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = decoded.width;
  srcCanvas.height = decoded.height;
  const srcCtx = srcCanvas.getContext('2d');
  if (!srcCtx) return input;
  srcCtx.putImageData(decoded, 0, 0);

  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = outW;
  dstCanvas.height = outH;
  const dstCtx = dstCanvas.getContext('2d');
  if (!dstCtx) return input;
  dstCtx.imageSmoothingEnabled = true;
  dstCtx.imageSmoothingQuality = 'high';
  dstCtx.drawImage(srcCanvas, 0, 0, outW, outH);

  const resized = await canvasToBlob(dstCanvas, 'image/png');
  return resized && resized.size > 0 ? resized : input;
}

/**
 * Mode B — AI Cutout (lazy-loaded ONNX WASM, admin builds only):
 * Tree-shaken out of player builds via `__ENABLE_ADMIN_TOOLS__`.
 * Pre-downscales to `maxDim` (1024px) and forces quantized `isnet_quint8` on CPU
 * to avoid tab OOM and Linux WebGPU/Vulkan crashes.
 */
export async function removeBackgroundAI(
  input: Blob | File,
  options: AiCutoutOptions = {}
): Promise<ImageData> {
  if (!__ENABLE_ADMIN_TOOLS__) {
    throw new Error('AI background removal is disabled in player builds. Use Solid Key mode instead.');
  }

  const preparedInput = await downscaleBlobForAi(input, options.maxDim ?? 1024);
  const { removeBackground } = await import('@imgly/background-removal');

  const progressCb = options.onProgress
    ? (key: string, current: number, total: number) => {
        const pct = total > 0 ? clamp(Math.round((current / total) * 100), 0, 100) : 0;
        options.onProgress?.(key, pct);
      }
    : undefined;

  const pngBlob = await removeBackground(preparedInput, {
    model: 'isnet_quint8',
    device: 'cpu',
    output: { format: 'image/png' as const },
    ...(options.publicPath ? { publicPath: options.publicPath } : {}),
    ...(progressCb ? { progress: progressCb } : {}),
  });

  return decodeBlobToImageData(pngBlob);
}

/**
 * Edge Defringe & Color Decontamination:
 * 1) Gently erodes outer semi-transparent/boundary alpha by `erodePx` (0..3) to shave 1px bleed.
 * 2) Replaces remaining fringe pixels (10 < a < 235) RGB with distance-weighted average RGB
 *    of nearest fully opaque (a >= 240) neighbors within a 2px radius while preserving alpha.
 */
export function defringeAlphaEdges(
  imageData: ImageData,
  options: DefringeOptions = {}
): ImageData {
  const erodePx = clamp(Math.round(options.erodePx ?? 1), 0, 3);
  const decontaminate = options.decontaminate ?? true;
  const out = cloneImageData(imageData);
  const { width, height, data } = out;
  const total = width * height;
  if (total === 0) return out;

  // Stage 1: Alpha Erode (erodePx passes)
  if (erodePx > 0) {
    let curAlpha = new Uint8Array(total);
    let nextAlpha = new Uint8Array(total);
    for (let i = 0; i < total; i++) {
      curAlpha[i] = data[i * 4 + 3];
    }

    for (let pass = 0; pass < erodePx; pass++) {
      for (let y = 0; y < height; y++) {
        const row = y * width;
        for (let x = 0; x < width; x++) {
          const idx = row + x;
          const a = curAlpha[idx];
          if (a === 0) {
            nextAlpha[idx] = 0;
            continue;
          }

          let minNeighbor = 255;
          let sumNeighbor = 0;
          let countNeighbor = 0;

          if (x > 0) {
            const n = curAlpha[idx - 1];
            if (n < minNeighbor) minNeighbor = n;
            sumNeighbor += n;
            countNeighbor++;
          }
          if (x + 1 < width) {
            const n = curAlpha[idx + 1];
            if (n < minNeighbor) minNeighbor = n;
            sumNeighbor += n;
            countNeighbor++;
          }
          if (y > 0) {
            const n = curAlpha[idx - width];
            if (n < minNeighbor) minNeighbor = n;
            sumNeighbor += n;
            countNeighbor++;
          }
          if (y + 1 < height) {
            const n = curAlpha[idx + width];
            if (n < minNeighbor) minNeighbor = n;
            sumNeighbor += n;
            countNeighbor++;
          }

          if (a < 255) {
            // Semi-transparent edge pixel: tighten directly toward minimum neighbor alpha
            nextAlpha[idx] = Math.min(a, minNeighbor);
          } else if (minNeighbor === 0 && countNeighbor > 0) {
            // Hard opaque pixel directly bordering transparent void: soften into anti-aliased fringe
            // so color decontamination can clean any baked backdrop halo
            const avg = sumNeighbor / countNeighbor;
            nextAlpha[idx] = clamp(Math.round(avg * 0.65), 0, 234);
          } else {
            nextAlpha[idx] = a;
          }
        }
      }
      const swap = curAlpha;
      curAlpha = nextAlpha;
      nextAlpha = swap;
    }

    for (let i = 0; i < total; i++) {
      data[i * 4 + 3] = curAlpha[i];
    }
  }

  // Stage 2: Color Decontamination on fringe pixels (10 < a < 235)
  if (decontaminate) {
    const srcCopy = new Uint8ClampedArray(data);
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const idx = row + x;
        const off = idx * 4;
        const a = srcCopy[off + 3];
        if (a <= 10 || a >= 235) continue;

        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let wSum = 0;

        const yMin = Math.max(0, y - 2);
        const yMax = Math.min(height - 1, y + 2);
        const xMin = Math.max(0, x - 2);
        const xMax = Math.min(width - 1, x + 2);

        for (let ny = yMin; ny <= yMax; ny++) {
          const nRow = ny * width;
          const dy = ny - y;
          for (let nx = xMin; nx <= xMax; nx++) {
            const dx = nx - x;
            if (dx === 0 && dy === 0) continue;
            const nOff = (nRow + nx) * 4;
            if (srcCopy[nOff + 3] >= 240) {
              const weight = 1 / (dx * dx + dy * dy);
              rSum += srcCopy[nOff] * weight;
              gSum += srcCopy[nOff + 1] * weight;
              bSum += srcCopy[nOff + 2] * weight;
              wSum += weight;
            }
          }
        }

        if (wSum > 0) {
          data[off] = Math.round(rSum / wSum);
          data[off + 1] = Math.round(gSum / wSum);
          data[off + 2] = Math.round(bSum / wSum);
        }
      }
    }
  }

  return out;
}

interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

function findAlphaBoundingBox(imageData: ImageData, alphaThreshold = ALPHA_TRIM_THRESHOLD): BoundingBox {
  const { width, height, data } = imageData;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (data[(row + x) * 4 + 3] > alphaThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return { x: 0, y: 0, width: Math.max(1, width), height: Math.max(1, height) };
  }
  return {
    x: minX,
    y: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  };
}

async function encodeCanvasRgba(
  canvas: HTMLCanvasElement,
  filename: string,
  quality: number
): Promise<{ file: File; format: 'webp' | 'png' }> {
  const webpBlob = await canvasToBlob(canvas, 'image/webp', quality);
  if (webpBlob && webpBlob.size > 0) {
    const fmt = await sniffBlobFormat(webpBlob);
    if (fmt === 'webp') {
      return {
        file: new File([webpBlob], replaceExt(filename, '.webp'), {
          type: 'image/webp',
          lastModified: Date.now(),
        }),
        format: 'webp',
      };
    }
    if (fmt === 'png') {
      return {
        file: new File([webpBlob], replaceExt(filename, '.png'), {
          type: 'image/png',
          lastModified: Date.now(),
        }),
        format: 'png',
      };
    }
  }

  const pngBlob = await canvasToBlob(canvas, 'image/png');
  if (!pngBlob || pngBlob.size === 0) {
    throw new Error('Failed to encode RGBA WebP/PNG asset');
  }
  return {
    file: new File([pngBlob], replaceExt(filename, '.png'), {
      type: 'image/png',
      lastModified: Date.now(),
    }),
    format: 'png',
  };
}

async function buildThumbFromCanvas(
  sourceCanvas: HTMLCanvasElement,
  filename: string,
  fullSizeBytes: number
): Promise<File | undefined> {
  try {
    const longest = Math.max(sourceCanvas.width, sourceCanvas.height);
    if (longest <= 0) return undefined;
    const scale = longest > THUMB_MAX_EDGE ? THUMB_MAX_EDGE / longest : 1;
    const w = Math.max(1, Math.round(sourceCanvas.width * scale));
    const h = Math.max(1, Math.round(sourceCanvas.height * scale));

    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = w;
    thumbCanvas.height = h;
    const ctx = thumbCanvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sourceCanvas, 0, 0, w, h);

    const encoded = await encodeCanvasRgba(thumbCanvas, filename, THUMB_QUALITY);
    if (encoded.file.size > 0 && encoded.file.size < fullSizeBytes) {
      return encoded.file;
    }
  } catch {
    // Non-fatal: full asset still uploads without thumbnail
  }
  return undefined;
}

/**
 * Auto-Trim, Aspect Normalization & RGBA WebP Export:
 * - Tightly trims transparent margins (a > 8) when `autoTrim` is enabled.
 * - Normalizes into 'free' (tight + pad), 'portrait_3_4' (bottom-aligned), or 'square_1_1' (centered).
 * - Clamps output dimensions to `maxDim` with high-quality resampling.
 * - Encodes RGBA WebP (0.92) with WebKitGTK magic-byte PNG fallback + 256px WebP thumbnail.
 */
export async function trimAndEncodeWebp(
  imageData: ImageData,
  options: TrimEncodeOptions = {}
): Promise<ProcessedAssetResult> {
  const autoTrim = options.autoTrim ?? true;
  const aspectPreset = options.aspectPreset ?? 'free';
  const padRatio = clamp(options.padRatio ?? 0.04, 0, 0.25);
  const maxDim = Math.max(32, Math.round(options.maxDim ?? 1024));
  const quality = clamp(options.quality ?? 0.92, 0.4, 1);
  const filename = options.filename || 'asset.webp';
  const generateThumbnail = options.generateThumbnail ?? true;

  // Paint ImageData onto a staging canvas for high-quality scaled drawImage
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = imageData.width;
  srcCanvas.height = imageData.height;
  const srcCtx = srcCanvas.getContext('2d');
  if (!srcCtx) throw new Error('Canvas 2D context unavailable');
  srcCtx.putImageData(imageData, 0, 0);

  const bbox: BoundingBox = autoTrim
    ? findAlphaBoundingBox(imageData)
    : { x: 0, y: 0, width: imageData.width, height: imageData.height };

  let frameW: number;
  let frameH: number;
  let drawX: number;
  let drawY: number;
  let drawW = bbox.width;
  let drawH = bbox.height;

  if (aspectPreset === 'portrait_3_4') {
    const sidePad = Math.round(bbox.width * padRatio);
    const topPad = Math.round(bbox.height * padRatio);
    const neededW = bbox.width + sidePad * 2;
    const neededH = bbox.height + topPad; // bottom-aligned: zero dead gap under bust/character
    const targetRatio = 3 / 4;
    if (neededW / neededH > targetRatio) {
      frameW = neededW;
      frameH = Math.ceil(neededW / targetRatio);
    } else {
      frameH = neededH;
      frameW = Math.ceil(neededH * targetRatio);
    }
    drawX = (frameW - drawW) / 2;
    drawY = frameH - drawH; // align cleanly to bottom edge
  } else if (aspectPreset === 'square_1_1') {
    const pad = Math.round(Math.max(bbox.width, bbox.height) * padRatio);
    const side = Math.max(bbox.width, bbox.height) + pad * 2;
    frameW = side;
    frameH = side;
    drawX = (frameW - drawW) / 2;
    drawY = (frameH - drawH) / 2;
  } else {
    const pad = autoTrim ? Math.round(Math.max(bbox.width, bbox.height) * padRatio) : 0;
    frameW = bbox.width + pad * 2;
    frameH = bbox.height + pad * 2;
    drawX = pad;
    drawY = pad;
  }

  // Clamp maximum output dimension while preserving exact aspect ratio
  const longest = Math.max(frameW, frameH);
  const scale = longest > maxDim ? maxDim / longest : 1;
  const outW = Math.max(1, Math.round(frameW * scale));
  const outH = Math.max(1, Math.round(frameH * scale));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) throw new Error('Canvas 2D context unavailable');
  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';

  outCtx.drawImage(
    srcCanvas,
    bbox.x,
    bbox.y,
    bbox.width,
    bbox.height,
    drawX * scale,
    drawY * scale,
    drawW * scale,
    drawH * scale
  );

  const encoded = await encodeCanvasRgba(outCanvas, filename, quality);
  const thumbnail = generateThumbnail
    ? await buildThumbFromCanvas(outCanvas, filename, encoded.file.size)
    : undefined;

  return {
    file: encoded.file,
    thumbnail,
    width: outW,
    height: outH,
    bytes: encoded.file.size,
    format: encoded.format,
    originalWidth: imageData.width,
    originalHeight: imageData.height,
  };
}

/**
 * Full end-to-end client-side alpha & WebP pipeline convenience helper.
 * Used for both interactive preview confirmation and batch portrait drops.
 */
export async function processAssetAlpha(
  input: File | Blob,
  options: ProcessAssetPipelineOptions
): Promise<ProcessedAssetResult> {
  const filename =
    options.filename || (input instanceof File ? input.name : 'asset.webp');

  let working: ImageData;
  if (options.mode === 'ai') {
    working = await removeBackgroundAI(input, {
      maxDim: options.maxDim,
      publicPath: options.publicPath,
      onProgress: options.onProgress,
    });
  } else {
    working = await decodeBlobToImageData(input);
    if (options.mode === 'solid_key') {
      working = removeSolidBackground(working, {
        tolerance: options.tolerance,
        feather: options.feather,
        keyColor: options.keyColor,
      });
    }
  }

  if (options.mode !== 'none' && ((options.erodePx ?? 1) > 0 || (options.decontaminate ?? true))) {
    working = defringeAlphaEdges(working, {
      erodePx: options.erodePx,
      decontaminate: options.decontaminate,
    });
  }

  return trimAndEncodeWebp(working, {
    autoTrim: options.autoTrim ?? options.mode !== 'none',
    aspectPreset: options.aspectPreset ?? 'free',
    padRatio: options.padRatio,
    maxDim: options.maxDim,
    quality: options.quality,
    filename,
    generateThumbnail: options.generateThumbnail ?? true,
  });
}
