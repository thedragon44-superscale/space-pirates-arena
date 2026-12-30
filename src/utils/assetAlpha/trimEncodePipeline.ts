// src/utils/assetAlpha/trimEncodePipeline.ts
import { clamp } from '../colorUtils';
import { canvasToBlob, replaceExt, sniffBlobFormat } from '../imageOptimize';
import {
  ALPHA_TRIM_THRESHOLD,
  THUMB_MAX_EDGE,
  THUMB_QUALITY,
  type ProcessAssetPipelineOptions,
  type ProcessedAssetResult,
  type TrimEncodeOptions,
  decodeBlobToImageData,
} from './assetAlphaTypes';
import { defringeAlphaEdges, removeBackgroundAI } from './aiCutoutAndDefringe';
import {
  applyManualSnipSeeds,
  isNearWhiteColor,
  removeInteriorKeyPockets,
  removeSolidBackground,
  sampleCornerBackgroundColor,
} from './solidBgKey';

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

  const scaledDrawX = drawX * scale;
  const scaledDrawY = drawY * scale;
  const scaledDrawW = drawW * scale;
  const scaledDrawH = drawH * scale;

  outCtx.drawImage(
    srcCanvas,
    bbox.x,
    bbox.y,
    bbox.width,
    bbox.height,
    scaledDrawX,
    scaledDrawY,
    scaledDrawW,
    scaledDrawH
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
    cropTransform: {
      srcWidth: imageData.width,
      srcHeight: imageData.height,
      bboxX: bbox.x,
      bboxY: bbox.y,
      bboxWidth: bbox.width,
      bboxHeight: bbox.height,
      drawX: scaledDrawX,
      drawY: scaledDrawY,
      drawWidth: scaledDrawW,
      drawHeight: scaledDrawH,
      outWidth: outW,
      outHeight: outH,
    },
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
    const sourceForCorner =
      options.cleanupWhitePockets !== false ? await decodeBlobToImageData(input) : null;
    const cornerRgb = sourceForCorner ? sampleCornerBackgroundColor(sourceForCorner) : null;

    working = await removeBackgroundAI(input, {
      maxDim: options.maxDim,
      publicPath: options.publicPath,
      onProgress: options.onProgress,
    });

    if (
      options.cleanupWhitePockets !== false &&
      cornerRgb &&
      isNearWhiteColor(cornerRgb)
    ) {
      working = removeInteriorKeyPockets(working, {
        keyColor: options.keyColor ?? cornerRgb,
        tolerance: options.tolerance ?? 24,
        feather: options.feather ?? 4,
        interiorTolerance: options.interiorTolerance,
        minPocketPixels: options.minPocketPixels,
      });
    }

    if (options.extraSeeds && options.extraSeeds.length > 0) {
      working = applyManualSnipSeeds(
        working,
        options.extraSeeds,
        options.tolerance ?? 24,
        options.feather ?? 4
      );
    }
  } else {
    working = await decodeBlobToImageData(input);
    if (options.mode === 'solid_key') {
      working = removeSolidBackground(working, {
        tolerance: options.tolerance,
        feather: options.feather,
        keyColor: options.keyColor,
        scope: options.scope ?? 'smart_pockets',
        interiorTolerance: options.interiorTolerance,
        minPocketPixels: options.minPocketPixels,
        extraSeeds: options.extraSeeds,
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
