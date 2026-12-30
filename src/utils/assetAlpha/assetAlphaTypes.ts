// src/utils/assetAlpha/assetAlphaTypes.ts
export type CutoutMode = 'ai' | 'solid_key' | 'none';
export type SolidKeyScope = 'smart_pockets' | 'global' | 'edges_only';
export type AssetAspectPreset = 'free' | 'portrait_3_4' | 'square_1_1';
export type RGBColor = [number, number, number];
/** Normalized [u, v] coordinate in [0..1, 0..1] relative to the working image dimensions. */
export type NormalizedPoint = [number, number];

export interface SolidBgKeyOptions {
  /** Euclidean RGB distance tolerance (0..80, default 24). */
  tolerance?: number;
  /** Soft edge feather band beyond tolerance (0..12, default 4). */
  feather?: number;
  /** Optional custom RGB key color (e.g. from eyedropper); defaults to 4-corner auto-sample. */
  keyColor?: RGBColor | null;
  /**
   * Keying coverage mode (default 'smart_pockets'):
   * - 'smart_pockets': outer border BFS + interior pure-key pocket seeding expanded with full tolerance/feather.
   * - 'global': non-contiguous removal of every matching pixel anywhere in the image.
   * - 'edges_only': border-connected flood-fill only.
   */
  scope?: SolidKeyScope;
  /** Tighter RGB distance used to seed interior pockets in 'smart_pockets' mode (0..tolerance, default min(tolerance, 12)). */
  interiorTolerance?: number;
  /** Minimum connected pixel area for auto-detected interior pockets (default 6; protects tiny specular catchlights). */
  minPocketPixels?: number;
  /** Optional normalized [u, v] manual click seeds to flood-remove stubborn pockets. */
  extraSeeds?: NormalizedPoint[];
}

export interface InteriorPocketCleanupOptions {
  /** Key color to target for trapped pockets (default [255, 255, 255]). */
  keyColor?: RGBColor;
  /** Full RGB distance used when expanding confirmed interior pockets (0..80, default 24). */
  tolerance?: number;
  /** Soft edge feather band beyond tolerance (0..12, default 4). */
  feather?: number;
  /** Tight RGB distance used to seed interior pockets (0..tolerance, default min(tolerance, 12)). */
  interiorTolerance?: number;
  /** Minimum connected pixel area for auto-detected interior pockets (default 6). */
  minPocketPixels?: number;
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

export interface AssetCropTransform {
  srcWidth: number;
  srcHeight: number;
  bboxX: number;
  bboxY: number;
  bboxWidth: number;
  bboxHeight: number;
  drawX: number;
  drawY: number;
  drawWidth: number;
  drawHeight: number;
  outWidth: number;
  outHeight: number;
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
  cropTransform: AssetCropTransform;
}

export interface ProcessAssetPipelineOptions {
  mode: CutoutMode;
  tolerance?: number;
  feather?: number;
  keyColor?: RGBColor | null;
  scope?: SolidKeyScope;
  interiorTolerance?: number;
  minPocketPixels?: number;
  cleanupWhitePockets?: boolean;
  extraSeeds?: NormalizedPoint[];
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

export const THUMB_MAX_EDGE = 256;
export const THUMB_QUALITY = 0.78;
export const ALPHA_TRIM_THRESHOLD = 8;

export function cloneImageData(src: ImageData): ImageData {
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

