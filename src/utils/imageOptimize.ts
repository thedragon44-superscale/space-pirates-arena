// src/utils/imageOptimize.ts
// Client-side image resize + WebP compression for admin & user image uploads (portraits,
// backdrops, avatars, social feed posts). Verifies actual output magic bytes so WebViews
// without WebP canvas encoding (e.g. older WebKitGTK) fall back cleanly to JPEG/PNG/original
// without failing backend magic-byte validation.
import type { NarrativeAssetCategory } from '../services/campaignAdminService';

export type ImageOptimizeCategory = NarrativeAssetCategory | 'avatar' | 'social_post';

type OptimizableImageCategory = 'portrait' | 'backdrop' | 'avatar' | 'social_post';

export interface OptimizedUploadResult {
  file: File;
  thumbnail?: File;
  originalBytes: number;
  finalBytes: number;
  optimized: boolean;
}

const THUMBNAIL_MAX_EDGE = 256;
const THUMBNAIL_QUALITY = 0.78;

const IMAGE_OPTIMIZE_PRESETS: Record<
  OptimizableImageCategory,
  { maxEdge: number; quality: number; allowJpegFallback: boolean }
> = {
  portrait: { maxEdge: 1024, quality: 0.86, allowJpegFallback: false },
  backdrop: { maxEdge: 1920, quality: 0.85, allowJpegFallback: true },
  avatar: { maxEdge: 512, quality: 0.86, allowJpegFallback: true },
  social_post: { maxEdge: 1600, quality: 0.85, allowJpegFallback: true },
};

function isOptimizableImageCategory(cat: ImageOptimizeCategory): cat is OptimizableImageCategory {
  return cat === 'portrait' || cat === 'backdrop' || cat === 'avatar' || cat === 'social_post';
}

export function formatCompactBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function replaceExt(filename: string, nextExt: string): string {
  const stem = filename.replace(/\.[^.]+$/, '') || 'asset';
  return `${stem}${nextExt}`;
}

export async function sniffBlobFormat(blob: Blob): Promise<'webp' | 'png' | 'jpeg' | 'unknown'> {
  try {
    const buf = await blob.slice(0, 12).arrayBuffer();
    const b = new Uint8Array(buf);
    if (
      b.length >= 12 &&
      b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && // RIFF
      b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50 // WEBP
    ) {
      return 'webp';
    }
    if (
      b.length >= 8 &&
      b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
      b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a
    ) {
      return 'png';
    }
    if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
      return 'jpeg';
    }
  } catch {
    // ignore
  }
  return 'unknown';
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((b) => resolve(b), mimeType, quality);
    } catch {
      resolve(null);
    }
  });
}

async function loadImageSource(
  file: File
): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; cleanup: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file);
      return {
        width: bmp.width,
        height: bmp.height,
        draw: (ctx, w, h) => ctx.drawImage(bmp, 0, 0, w, h),
        cleanup: () => bmp.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image'));
      el.src = objectUrl;
    });
    return {
      width: img.naturalWidth,
      height: img.naturalHeight,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

async function buildThumbnailFile(
  source: { width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void },
  originalName: string,
  lastModified: number,
  allowJpegFallback: boolean,
  fullSizeBytes: number
): Promise<File | undefined> {
  try {
    const longest = Math.max(source.width, source.height);
    if (longest <= 0) return undefined;
    const scale = longest > THUMBNAIL_MAX_EDGE ? THUMBNAIL_MAX_EDGE / longest : 1;
    const w = Math.max(1, Math.round(source.width * scale));
    const h = Math.max(1, Math.round(source.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    source.draw(ctx, w, h);

    const webpBlob = await canvasToBlob(canvas, 'image/webp', THUMBNAIL_QUALITY);
    if (webpBlob && webpBlob.size > 0 && webpBlob.size < fullSizeBytes) {
      const fmt = await sniffBlobFormat(webpBlob);
      if (fmt === 'webp') {
        return new File([webpBlob], replaceExt(originalName, '.webp'), {
          type: 'image/webp',
          lastModified,
        });
      }
      if (fmt === 'png') {
        return new File([webpBlob], replaceExt(originalName, '.png'), {
          type: 'image/png',
          lastModified,
        });
      }
    }

    if (allowJpegFallback) {
      const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', THUMBNAIL_QUALITY);
      if (jpegBlob && jpegBlob.size > 0 && jpegBlob.size < fullSizeBytes) {
        const fmt = await sniffBlobFormat(jpegBlob);
        if (fmt === 'jpeg') {
          return new File([jpegBlob], replaceExt(originalName, '.jpg'), {
            type: 'image/jpeg',
            lastModified,
          });
        }
      }
    }
  } catch {
    // Non-fatal: full asset still uploads without thumbnail
  }
  return undefined;
}

export async function optimizeImageForUpload(
  file: File,
  category: ImageOptimizeCategory
): Promise<OptimizedUploadResult> {
  const originalBytes = file.size;
  if (!isOptimizableImageCategory(category)) {
    return { file, originalBytes, finalBytes: originalBytes, optimized: false };
  }

  const preset = IMAGE_OPTIMIZE_PRESETS[category];
  let source: Awaited<ReturnType<typeof loadImageSource>> | null = null;

  try {
    source = await loadImageSource(file);
    if (source.width <= 0 || source.height <= 0) {
      return { file, originalBytes, finalBytes: originalBytes, optimized: false };
    }

    const longest = Math.max(source.width, source.height);
    const scale = longest > preset.maxEdge ? preset.maxEdge / longest : 1;
    const targetW = Math.max(1, Math.round(source.width * scale));
    const targetH = Math.max(1, Math.round(source.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { file, originalBytes, finalBytes: originalBytes, optimized: false };
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    source.draw(ctx, targetW, targetH);

    let finalFile = file;
    let optimized = false;

    // 1. Prefer WebP (preserves alpha transparency and compresses ~15-20x vs PNG)
    const webpBlob = await canvasToBlob(canvas, 'image/webp', preset.quality);
    if (webpBlob && webpBlob.size > 0 && webpBlob.size < originalBytes) {
      const fmt = await sniffBlobFormat(webpBlob);
      if (fmt === 'webp') {
        finalFile = new File([webpBlob], replaceExt(file.name, '.webp'), {
          type: 'image/webp',
          lastModified: file.lastModified,
        });
        optimized = true;
      } else if (fmt === 'png') {
        // Some WebKitGTK builds return PNG bytes when WebP encoding is unavailable
        finalFile = new File([webpBlob], replaceExt(file.name, '.png'), {
          type: 'image/png',
          lastModified: file.lastModified,
        });
        optimized = true;
      }
    }

    // 2. Fallback: for backdrops & user photos, JPEG is allowed and much smaller than uncompressed PNG
    if (!optimized && preset.allowJpegFallback) {
      const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', preset.quality);
      if (jpegBlob && jpegBlob.size > 0 && jpegBlob.size < originalBytes) {
        const fmt = await sniffBlobFormat(jpegBlob);
        if (fmt === 'jpeg') {
          finalFile = new File([jpegBlob], replaceExt(file.name, '.jpg'), {
            type: 'image/jpeg',
            lastModified: file.lastModified,
          });
          optimized = true;
        }
      }
    }

    // 3. Fallback: if we downscaled a large portrait PNG on a WebView without WebP encoding
    if (!optimized && scale < 1) {
      const pngBlob = await canvasToBlob(canvas, 'image/png');
      if (pngBlob && pngBlob.size > 0 && pngBlob.size < originalBytes) {
        const fmt = await sniffBlobFormat(pngBlob);
        if (fmt === 'png') {
          finalFile = new File([pngBlob], replaceExt(file.name, '.png'), {
            type: 'image/png',
            lastModified: file.lastModified,
          });
          optimized = true;
        }
      }
    }

    // 4. Generate lightweight 256px WebP thumbnail in the same decode pass (zero server CPU)
    const thumbnail = await buildThumbnailFile(
      source,
      file.name,
      file.lastModified,
      preset.allowJpegFallback,
      finalFile.size
    );

    return {
      file: finalFile,
      thumbnail,
      originalBytes,
      finalBytes: finalFile.size,
      optimized,
    };
  } catch {
    // Non-fatal: upload the original file unchanged
  } finally {
    source?.cleanup();
  }

  return { file, originalBytes, finalBytes: originalBytes, optimized: false };
}
