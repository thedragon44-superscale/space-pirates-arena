// src/utils/assetAlpha/aiCutoutAndDefringe.ts
import { clamp } from '../colorUtils';
import { canvasToBlob } from '../imageOptimize';
import {
  type AiCutoutOptions,
  type DefringeOptions,
  cloneImageData,
  decodeBlobToImageData,
} from './assetAlphaTypes';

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

