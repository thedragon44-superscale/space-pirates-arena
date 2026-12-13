// src/utils/imageOptimize.ts
// Client-side image resize + WebP compression for admin portrait & backdrop uploads.
// Verifies actual output magic bytes so WebViews without WebP canvas encoding (e.g. older WebKitGTK)
// fall back cleanly to PNG/original without failing backend magic-byte validation.
import type { NarrativeAssetCategory } from '../services/campaignAdminService';

export interface OptimizedUploadResult {
  file: File;
  originalBytes: number;
  finalBytes: number;
  optimized: boolean;
}

const IMAGE_OPTIMIZE_PRESETS: Record<
  'portrait' | 'backdrop',
  { maxEdge: number; quality: number }
> = {
  portrait: { maxEdge: 1024, quality: 0.86 },
  backdrop: { maxEdge: 1920, quality: 0.85 },
};

export function formatCompactBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function replaceExt(filename: string, nextExt: string): string {
  const stem = filename.replace(/\.[^.]+$/, '') || 'asset';
  return `${stem}${nextExt}`;
}

async function sniffBlobFormat(blob: Blob): Promise<'webp' | 'png' | 'jpeg' | 'unknown'> {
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

function canvasToBlob(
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

export async function optimizeImageForUpload(
  file: File,
  category: NarrativeAssetCategory
): Promise<OptimizedUploadResult> {
  const originalBytes = file.size;
  if (category !== 'portrait' && category !== 'backdrop') {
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

    // 1. Prefer WebP (preserves alpha transparency and compresses ~15-20x vs PNG)
    const webpBlob = await canvasToBlob(canvas, 'image/webp', preset.quality);
    if (webpBlob && webpBlob.size > 0 && webpBlob.size < originalBytes) {
      const fmt = await sniffBlobFormat(webpBlob);
      if (fmt === 'webp') {
        const nextFile = new File([webpBlob], replaceExt(file.name, '.webp'), {
          type: 'image/webp',
          lastModified: file.lastModified,
        });
        return {
          file: nextFile,
          originalBytes,
          finalBytes: nextFile.size,
          optimized: true,
        };
      }
      // Some WebKitGTK builds return PNG bytes when WebP encoding is unavailable
      if (fmt === 'png') {
        const nextFile = new File([webpBlob], replaceExt(file.name, '.png'), {
          type: 'image/png',
          lastModified: file.lastModified,
        });
        return {
          file: nextFile,
          originalBytes,
          finalBytes: nextFile.size,
          optimized: true,
        };
      }
    }

    // 2. Fallback: for backdrops only, JPEG is allowed and much smaller than uncompressed PNG
    if (category === 'backdrop') {
      const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', preset.quality);
      if (jpegBlob && jpegBlob.size > 0 && jpegBlob.size < originalBytes) {
        const fmt = await sniffBlobFormat(jpegBlob);
        if (fmt === 'jpeg') {
          const nextFile = new File([jpegBlob], replaceExt(file.name, '.jpg'), {
            type: 'image/jpeg',
            lastModified: file.lastModified,
          });
          return {
            file: nextFile,
            originalBytes,
            finalBytes: nextFile.size,
            optimized: true,
          };
        }
      }
    }

    // 3. Fallback: if we downscaled a large portrait PNG on a WebView without WebP encoding
    if (scale < 1) {
      const pngBlob = await canvasToBlob(canvas, 'image/png');
      if (pngBlob && pngBlob.size > 0 && pngBlob.size < originalBytes) {
        const fmt = await sniffBlobFormat(pngBlob);
        if (fmt === 'png') {
          const nextFile = new File([pngBlob], replaceExt(file.name, '.png'), {
            type: 'image/png',
            lastModified: file.lastModified,
          });
          return {
            file: nextFile,
            originalBytes,
            finalBytes: nextFile.size,
            optimized: true,
          };
        }
      }
    }
  } catch {
    // Non-fatal: upload the original file unchanged
  } finally {
    source?.cleanup();
  }

  return { file, originalBytes, finalBytes: originalBytes, optimized: false };
}
