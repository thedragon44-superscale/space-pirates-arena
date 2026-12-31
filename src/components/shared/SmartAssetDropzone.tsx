// src/components/shared/SmartAssetDropzone.tsx
// Reusable client-side alpha removal, edge defringing, auto-trimming, and RGBA WebP
// preview/editor dropzone. Zero server overhead; outputs standard RGBA WebP Files.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Crop,
  Crosshair,
  Eye,
  Loader2,
  Pipette,
  RotateCcw,
  Scissors,
  Sparkles,
  Undo2,
  UploadCloud,
  Wand2,
} from 'lucide-react';
import {
  type AssetAspectPreset,
  type CutoutMode,
  type NormalizedPoint,
  type ProcessedAssetResult,
  type RGBColor,
  type SolidKeyScope,
  applyManualSnipSeeds,
  decodeBlobToImageData,
  defringeAlphaEdges,
  isNearWhiteColor,
  removeBackgroundAI,
  removeInteriorKeyPockets,
  removeSolidBackground,
  sampleCornerBackgroundColor,
  trimAndEncodeWebp,
} from '@/utils/assetAlphaProcessor';
import { formatCompactBytes } from '@/utils/imageOptimize';
import { cn } from '@/lib/utils';
import { Slider } from '@/components/ui/slider';
import { SkinChrome } from '@/components/ui/tactical/SkinChrome';

export type { AssetAspectPreset, CutoutMode };

export interface SmartAssetDropzoneProps {
  label?: string;
  currentImageUrl?: string | null;
  defaultMode?: CutoutMode;
  defaultAspect?: AssetAspectPreset;
  maxDim?: number;
  onConfirmFile: (file: File, previewUrl: string, thumbnail?: File) => void | Promise<void>;
  disabled?: boolean;
  /** Optional preloaded file (used when hosted inside AlphaCutoutDialog). */
  initialFile?: File | null;
  /** Optional cancel callback (renders a Cancel button when provided). */
  onCancel?: () => void;
  /** Custom label for the confirm CTA button. */
  confirmLabel?: string;
  className?: string;
}

const ACCEPT_IMAGES = '.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp';

const CHECKERBOARD_STYLE: React.CSSProperties = {
  backgroundColor: '#0f172a',
  backgroundImage:
    'linear-gradient(45deg, #1e293b 25%, transparent 25%), ' +
    'linear-gradient(-45deg, #1e293b 25%, transparent 25%), ' +
    'linear-gradient(45deg, transparent 75%, #1e293b 75%), ' +
    'linear-gradient(-45deg, transparent 75%, #1e293b 75%)',
  backgroundSize: '16px 16px',
  backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
};

function rgbToHex([r, g, b]: RGBColor): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function formatAiStage(stage: string): string {
  const s = stage.toLowerCase();
  if (s.includes('fetch') || s.includes('download')) return 'FETCHING ONNX MODEL';
  if (s.includes('compute') || s.includes('infer')) return 'RUNNING AI CUTOUT';
  return 'INITIALIZING AI ENGINE';
}

export const SmartAssetDropzone: React.FC<SmartAssetDropzoneProps> = ({
  label = 'Smart Alpha Asset Pipeline',
  currentImageUrl,
  defaultMode = 'solid_key',
  defaultAspect = 'portrait_3_4',
  maxDim = 1024,
  onConfirmFile,
  disabled = false,
  initialFile = null,
  onCancel,
  confirmLabel = 'Confirm & Upload WebP',
  className,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef<number>(0);
  const previewImgRef = useRef<HTMLImageElement | null>(null);

  // Cached per-file pixel buffers so slider adjustments never re-decode or re-run ONNX
  const sourceImageDataRef = useRef<ImageData | null>(null);
  const aiImageDataRef = useRef<ImageData | null>(null);
  const runIdRef = useRef<number>(0);

  // Object URL refs for deterministic leak-free revocation
  const originalUrlRef = useRef<string | null>(null);
  const processedUrlRef = useRef<string | null>(null);

  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [originalPreviewUrl, setOriginalPreviewUrl] = useState<string | null>(null);
  const [processedPreviewUrl, setProcessedPreviewUrl] = useState<string | null>(null);
  const [processedResult, setProcessedResult] = useState<ProcessedAssetResult | null>(null);

  const [dragging, setDragging] = useState(false);
  const [mode, setMode] = useState<CutoutMode>(defaultMode);
  const [aspectPreset, setAspectPreset] = useState<AssetAspectPreset>(defaultAspect);
  const [tolerance, setTolerance] = useState<number>(24);
  const [feather, setFeather] = useState<number>(4);
  const [solidScope, setSolidScope] = useState<SolidKeyScope>('smart_pockets');
  const [interiorTolerance, setInteriorTolerance] = useState<number>(12);
  const [aiCleanWhitePockets, setAiCleanWhitePockets] = useState<boolean>(true);
  const [autoCornerRgb, setAutoCornerRgb] = useState<RGBColor>([255, 255, 255]);
  const [customKeyRgb, setCustomKeyRgb] = useState<RGBColor | null>(null);
  const [eyedropperActive, setEyedropperActive] = useState<boolean>(false);
  const [snipWandActive, setSnipWandActive] = useState<boolean>(false);
  const [manualSnipSeeds, setManualSnipSeeds] = useState<NormalizedPoint[]>([]);
  const [erodePx, setErodePx] = useState<number>(1);
  const [decontaminate, setDecontaminate] = useState<boolean>(true);
  const [autoTrim, setAutoTrim] = useState<boolean>(true);
  const [showOriginal, setShowOriginal] = useState<boolean>(false);

  const [processing, setProcessing] = useState<boolean>(false);
  const [aiProgress, setAiProgress] = useState<{ stage: string; pct: number } | null>(null);
  const [confirming, setConfirming] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Sync defaults when reused across different asset types
  useEffect(() => {
    setMode(defaultMode);
  }, [defaultMode]);

  useEffect(() => {
    setAspectPreset(defaultAspect);
  }, [defaultAspect]);

  // Revoke all created object URLs on unmount
  useEffect(() => {
    return () => {
      if (originalUrlRef.current) {
        URL.revokeObjectURL(originalUrlRef.current);
        originalUrlRef.current = null;
      }
      if (processedUrlRef.current) {
        URL.revokeObjectURL(processedUrlRef.current);
        processedUrlRef.current = null;
      }
    };
  }, []);

  const loadLocalFile = useCallback(async (file: File) => {
    setErrorMsg(null);
    setEyedropperActive(false);
    setSnipWandActive(false);
    setManualSnipSeeds([]);
    setShowOriginal(false);
    setCustomKeyRgb(null);
    aiImageDataRef.current = null;
    sourceImageDataRef.current = null;

    if (originalUrlRef.current) {
      URL.revokeObjectURL(originalUrlRef.current);
      originalUrlRef.current = null;
    }
    if (processedUrlRef.current) {
      URL.revokeObjectURL(processedUrlRef.current);
      processedUrlRef.current = null;
    }
    setProcessedPreviewUrl(null);
    setProcessedResult(null);

    const nextOrigUrl = URL.createObjectURL(file);
    originalUrlRef.current = nextOrigUrl;
    setOriginalPreviewUrl(nextOrigUrl);
    setSourceFile(file);

    try {
      const decoded = await decodeBlobToImageData(file);
      sourceImageDataRef.current = decoded;
      const corner = sampleCornerBackgroundColor(decoded);
      setAutoCornerRgb(corner);
      setAiCleanWhitePockets(isNearWhiteColor(corner));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to decode selected image');
    }
  }, []);

  // Load initialFile when passed from a parent/dialog
  useEffect(() => {
    if (initialFile) {
      void loadLocalFile(initialFile);
    }
  }, [initialFile, loadLocalFile]);

  // Live processing pipeline whenever sourceFile or tuning parameters change
  useEffect(() => {
    if (!sourceFile) return;

    const myRunId = ++runIdRef.current;
    const debounceMs = mode === 'ai' ? 0 : 40;

    const timer = window.setTimeout(() => {
      void (async () => {
        setProcessing(true);
        setErrorMsg(null);
        if (mode === 'ai' && !aiImageDataRef.current) {
          setAiProgress({ stage: 'INITIALIZING AI ENGINE', pct: 4 });
        }

        try {
          if (!sourceImageDataRef.current) {
            const decoded = await decodeBlobToImageData(sourceFile);
            if (runIdRef.current !== myRunId) return;
            sourceImageDataRef.current = decoded;
            setAutoCornerRgb(sampleCornerBackgroundColor(decoded));
          }

          let working: ImageData;
          if (mode === 'ai') {
            if (!aiImageDataRef.current) {
              const aiData = await removeBackgroundAI(sourceFile, {
                onProgress: (stage, pct) => {
                  if (runIdRef.current !== myRunId) return;
                  setAiProgress({ stage: formatAiStage(stage), pct });
                },
              });
              if (runIdRef.current !== myRunId) return;
              aiImageDataRef.current = aiData;
            }
            working = aiImageDataRef.current;
            if (aiCleanWhitePockets) {
              const aiKeyColor = isNearWhiteColor(autoCornerRgb)
                ? autoCornerRgb
                : ([255, 255, 255] as RGBColor);
              const aiExpandTol = Math.max(tolerance, 24);
              working = removeInteriorKeyPockets(working, {
                keyColor: customKeyRgb ?? aiKeyColor,
                tolerance: aiExpandTol,
                feather,
                interiorTolerance: Math.min(interiorTolerance, aiExpandTol),
              });
            }
            if (manualSnipSeeds.length > 0) {
              working = applyManualSnipSeeds(
                working,
                manualSnipSeeds,
                Math.max(tolerance, 24),
                feather
              );
            }
          } else if (mode === 'solid_key') {
            working = removeSolidBackground(sourceImageDataRef.current, {
              tolerance,
              feather,
              keyColor: customKeyRgb,
              scope: solidScope,
              interiorTolerance: Math.min(interiorTolerance, tolerance),
              extraSeeds: manualSnipSeeds,
            });
          } else {
            working = sourceImageDataRef.current;
          }

          if (mode !== 'none' && (erodePx > 0 || decontaminate)) {
            working = defringeAlphaEdges(working, { erodePx, decontaminate });
          }

          const result = await trimAndEncodeWebp(working, {
            autoTrim: mode === 'none' ? false : autoTrim,
            aspectPreset,
            maxDim,
            filename: sourceFile.name,
            generateThumbnail: true,
          });

          if (runIdRef.current !== myRunId) return;

          const nextUrl = URL.createObjectURL(result.file);
          if (processedUrlRef.current) {
            URL.revokeObjectURL(processedUrlRef.current);
          }
          processedUrlRef.current = nextUrl;
          setProcessedPreviewUrl(nextUrl);
          setProcessedResult(result);
        } catch (err) {
          if (runIdRef.current !== myRunId) return;
          setErrorMsg(
            err instanceof Error ? err.message : 'Background removal failed for this asset'
          );
        } finally {
          if (runIdRef.current === myRunId) {
            setProcessing(false);
            setAiProgress(null);
          }
        }
      })();
    }, debounceMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    sourceFile,
    mode,
    tolerance,
    feather,
    solidScope,
    interiorTolerance,
    aiCleanWhitePockets,
    autoCornerRgb,
    customKeyRgb,
    manualSnipSeeds,
    erodePx,
    decontaminate,
    autoTrim,
    aspectPreset,
    maxDim,
  ]);

  const handlePreviewClick = (e: React.MouseEvent<HTMLImageElement>) => {
    if (!previewImgRef.current) return;
    const rect = previewImgRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    if (eyedropperActive && sourceImageDataRef.current) {
      const imgData = sourceImageDataRef.current;
      const scale = Math.min(rect.width / imgData.width, rect.height / imgData.height);
      const drawW = imgData.width * scale;
      const drawH = imgData.height * scale;
      const offsetX = (rect.width - drawW) / 2;
      const offsetY = (rect.height - drawH) / 2;

      const relX = (e.clientX - rect.left - offsetX) / drawW;
      const relY = (e.clientY - rect.top - offsetY) / drawH;
      if (relX < 0 || relX > 1 || relY < 0 || relY > 1) return;

      const px = Math.min(imgData.width - 1, Math.max(0, Math.floor(relX * imgData.width)));
      const py = Math.min(imgData.height - 1, Math.max(0, Math.floor(relY * imgData.height)));
      const off = (py * imgData.width + px) * 4;
      setCustomKeyRgb([imgData.data[off], imgData.data[off + 1], imgData.data[off + 2]]);
      setEyedropperActive(false);
      setShowOriginal(false);
      return;
    }

    if (snipWandActive && processedResult && !showOriginal) {
      const ct = processedResult.cropTransform;
      const scale = Math.min(rect.width / ct.outWidth, rect.height / ct.outHeight);
      const drawW = ct.outWidth * scale;
      const drawH = ct.outHeight * scale;
      const offsetX = (rect.width - drawW) / 2;
      const offsetY = (rect.height - drawH) / 2;

      const relX = (e.clientX - rect.left - offsetX) / drawW;
      const relY = (e.clientY - rect.top - offsetY) / drawH;
      if (relX < 0 || relX > 1 || relY < 0 || relY > 1) return;

      const ox = relX * ct.outWidth;
      const oy = relY * ct.outHeight;
      if (ct.drawWidth <= 0 || ct.drawHeight <= 0) return;
      const subX = (ox - ct.drawX) / ct.drawWidth;
      const subY = (oy - ct.drawY) / ct.drawHeight;
      if (subX < 0 || subX > 1 || subY < 0 || subY > 1) return;

      const sx = ct.bboxX + subX * ct.bboxWidth;
      const sy = ct.bboxY + subY * ct.bboxHeight;
      const u = Math.min(1, Math.max(0, sx / ct.srcWidth));
      const v = Math.min(1, Math.max(0, sy / ct.srcHeight));
      setManualSnipSeeds((prev) => [...prev, [u, v]]);
    }
  };

  const handleConfirm = async () => {
    if (!processedResult || !processedPreviewUrl || disabled || processing || confirming) return;
    setConfirming(true);
    setErrorMsg(null);
    try {
      await onConfirmFile(processedResult.file, processedPreviewUrl, processedResult.thumbnail);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to upload processed asset');
    } finally {
      setConfirming(false);
    }
  };

  const activeKeyRgb = customKeyRgb ?? autoCornerRgb;
  const activePreviewSrc = eyedropperActive
    ? originalPreviewUrl
    : showOriginal
    ? originalPreviewUrl
    : processedPreviewUrl || originalPreviewUrl || currentImageUrl || null;

  const isBusy = disabled || processing || confirming;

  return (
    <div
      className={cn(
        'flex flex-col gap-3 rounded-none border border-white/12 bg-[#040814] p-3 font-mono text-slate-200',
        className
      )}
    >
      {/* Top Bar: Label + Replace File + Output Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
        <div className="flex items-center gap-2 min-w-0">
          <Scissors className="size-3.5 text-cyan-400 shrink-0" />
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-100 truncate">
            {label}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {processedResult && (
            <span className="px-2 py-0.5 border border-emerald-500/40 bg-emerald-950/40 text-emerald-300 text-[10px] font-bold tabular-nums">
              {processedResult.width}×{processedResult.height} •{' '}
              {formatCompactBytes(processedResult.bytes)} {processedResult.format.toUpperCase()}
            </span>
          )}
          <button
            type="button"
            disabled={isBusy}
            onClick={() => inputRef.current?.click()}
            className="h-6 px-2 inline-flex items-center gap-1 border border-white/15 bg-slate-900/90 hover:border-cyan-400 text-[10px] font-bold uppercase text-cyan-300 cursor-pointer disabled:opacity-40"
          >
            <UploadCloud className="size-3" />
            <span>{sourceFile ? 'Change File' : 'Browse'}</span>
          </button>
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT_IMAGES}
        disabled={disabled || confirming}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void loadLocalFile(f);
          e.target.value = '';
        }}
      />

      {/* Main Split: Live Checkerboard Preview + Tactical Controls */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        {/* Preview Stage (7 cols) */}
        <div className="md:col-span-7 flex flex-col gap-2">
          <div
            onDragEnter={(e) => {
              e.preventDefault();
              dragDepthRef.current += 1;
              if (!disabled && !confirming) setDragging(true);
            }}
            onDragOver={(e) => e.preventDefault()}
            onDragLeave={(e) => {
              e.preventDefault();
              dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
              if (dragDepthRef.current === 0) setDragging(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              dragDepthRef.current = 0;
              setDragging(false);
              if (disabled || confirming) return;
              const f = e.dataTransfer?.files?.[0];
              if (f) void loadLocalFile(f);
            }}
            onClick={() => {
              if (!sourceFile && !disabled && !confirming) {
                inputRef.current?.click();
              }
            }}
            style={CHECKERBOARD_STYLE}
            className={cn(
              'relative h-[300px] sm:h-[340px] w-full overflow-hidden border-0 p-2.5 flex items-center justify-center select-none transition-colors',
              !sourceFile && 'cursor-pointer'
            )}
          >
            <SkinChrome
              slot="dropzone"
              tone={
                dragging
                  ? 'emerald'
                  : eyedropperActive
                    ? 'amber'
                    : snipWandActive
                      ? 'cyan'
                      : 'none'
              }
              className="z-20"
            />
            {activePreviewSrc ? (
              <img
                ref={previewImgRef}
                src={activePreviewSrc}
                alt={sourceFile?.name || label}
                draggable={false}
                onClick={eyedropperActive || snipWandActive ? handlePreviewClick : undefined}
                className={cn(
                  'w-full h-full object-contain',
                  eyedropperActive || snipWandActive ? 'cursor-crosshair' : 'pointer-events-none'
                )}
              />
            ) : (
              <div className="flex flex-col items-center justify-center gap-2 p-6 text-center bg-[#040814]/80 border border-white/10">
                <UploadCloud className="size-7 text-cyan-400" />
                <div className="text-xs font-bold uppercase tracking-wider text-slate-100">
                  Drop Image or Click to Browse
                </div>
                <div className="text-[10px] text-slate-400">
                  PNG / JPG / WebP • Client-side Alpha &amp; RGBA WebP Export
                </div>
              </div>
            )}

            {/* Eyedropper / Snip Wand Instruction Banner */}
            {eyedropperActive && (
              <div className="pointer-events-none absolute top-2 left-2 right-2 px-2.5 py-1 bg-amber-950/90 border border-amber-400/70 text-[10px] font-bold uppercase text-amber-200 text-center">
                Click background pixel on original image to sample key color
              </div>
            )}
            {snipWandActive && !eyedropperActive && (
              <div className="pointer-events-none absolute top-2 left-2 right-2 px-2.5 py-1 bg-cyan-950/90 border border-cyan-400/70 text-[10px] font-bold uppercase text-cyan-200 text-center">
                Click any remaining trapped white gap on the preview to snip it
              </div>
            )}

            {/* Before/After Badge */}
            {sourceFile && !eyedropperActive && !snipWandActive && (
              <div className="pointer-events-none absolute top-2 left-2 px-1.5 py-0.5 bg-black/75 border border-white/15 text-[9px] font-bold uppercase text-slate-200">
                {showOriginal ? 'BEFORE (ORIGINAL)' : `AFTER (${mode.toUpperCase()})`}
              </div>
            )}

            {/* Processing / AI Progress Overlay */}
            {processing && (
              <div className="absolute inset-0 bg-[#040814]/82 flex flex-col items-center justify-center gap-2 px-6">
                <Loader2 className="size-5 text-cyan-400 animate-spin" />
                <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300 tabular-nums">
                  {aiProgress
                    ? `${aiProgress.stage}... ${aiProgress.pct}%`
                    : 'PROCESSING ALPHA & WEBP...'}
                </span>
                {aiProgress && (
                  <div className="relative w-full max-w-[240px] h-3.5 bg-[var(--spa-surface-well)] overflow-hidden">
                    <div
                      className="relative h-full overflow-hidden transition-all duration-75 ease-linear"
                      style={{ width: `${Math.max(8, aiProgress.pct)}%` }}
                    >
                      <SkinChrome slot="progress-fill" tone="cyan" className="inset-y-[2px]" />
                    </div>
                    <SkinChrome slot="progress-track" tone="cyan" className="z-10" />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Before / After Comparison Strip */}
          {sourceFile && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={processing}
                  onClick={() => {
                    setEyedropperActive(false);
                    setSnipWandActive(false);
                    setShowOriginal((v) => !v);
                  }}
                  className={cn(
                    'h-7 px-2.5 inline-flex items-center gap-1.5 border text-[10px] font-bold uppercase cursor-pointer',
                    showOriginal
                      ? 'border-amber-400 bg-amber-950/50 text-amber-200'
                      : 'border-white/15 bg-slate-900/80 text-slate-200 hover:border-cyan-400'
                  )}
                >
                  <Eye className="size-3" />
                  <span>{showOriginal ? 'Viewing: Before' : 'Compare Before / After'}</span>
                </button>
                <button
                  type="button"
                  disabled={processing}
                  onPointerDown={() => {
                    setEyedropperActive(false);
                    setSnipWandActive(false);
                    setShowOriginal(true);
                  }}
                  onPointerUp={() => setShowOriginal(false)}
                  onPointerLeave={() => setShowOriginal(false)}
                  className="h-7 px-2 border border-white/12 bg-slate-950 text-[10px] uppercase text-slate-400 hover:text-slate-100 cursor-pointer select-none"
                >
                  Hold: Original
                </button>
              </div>
              {sourceFile && (
                <span className="text-[10px] text-slate-400 truncate max-w-[180px]" title={sourceFile.name}>
                  {sourceFile.name} ({formatCompactBytes(sourceFile.size)})
                </span>
              )}
            </div>
          )}
        </div>

        {/* Tuning Controls Column (5 cols) */}
        <div className="md:col-span-5 flex flex-col gap-3 border border-white/10 bg-slate-950/60 p-2.5">
          {/* 1. Mode Switcher */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
              [CUTOUT MODE]
            </span>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'ai', label: 'AI Cutout', icon: Sparkles },
                  { id: 'solid_key', label: 'Solid Key', icon: Wand2 },
                  { id: 'none', label: 'WebP Only', icon: Crop },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = mode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={disabled || confirming}
                    onClick={() => {
                      setEyedropperActive(false);
                      setSnipWandActive(false);
                      setMode(item.id);
                    }}
                    className={cn(
                      'h-8 px-1.5 flex items-center justify-center gap-1 border text-[10px] font-bold uppercase cursor-pointer transition-colors',
                      active
                        ? 'border-cyan-400 bg-cyan-950/60 text-cyan-200'
                        : 'border-white/12 bg-[#040814] text-slate-400 hover:border-white/30 hover:text-slate-200'
                    )}
                  >
                    <Icon className="size-3 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Solid-BG Key Tuning */}
          {mode === 'solid_key' && (
            <div className="flex flex-col gap-2 border-t border-white/10 pt-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                  [KEY COLOR &amp; COVERAGE]
                </span>
                <div className="flex items-center gap-1">
                  <span
                    className="size-4 border border-white/30 inline-block shrink-0"
                    style={{ backgroundColor: rgbToHex(activeKeyRgb) }}
                    title={`Key RGB: ${activeKeyRgb.join(', ')}`}
                  />
                  <button
                    type="button"
                    disabled={!sourceFile || disabled || confirming}
                    onClick={() => {
                      setSnipWandActive(false);
                      setEyedropperActive((v) => !v);
                    }}
                    className={cn(
                      'h-6 px-1.5 inline-flex items-center gap-1 border text-[9px] font-bold uppercase cursor-pointer disabled:opacity-40',
                      eyedropperActive
                        ? 'border-amber-400 bg-amber-950/60 text-amber-200'
                        : 'border-white/15 bg-[#040814] text-slate-300 hover:border-cyan-400'
                    )}
                  >
                    <Pipette className="size-2.5" />
                    <span>{eyedropperActive ? 'Picking...' : 'Pick'}</span>
                  </button>
                  {customKeyRgb && (
                    <button
                      type="button"
                      onClick={() => setCustomKeyRgb(null)}
                      title="Reset to 4-corner auto sample"
                      className="h-6 px-1.5 border border-white/15 bg-[#040814] text-slate-400 hover:text-white cursor-pointer"
                    >
                      <RotateCcw className="size-2.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Coverage Scope: Smart Pockets | Global All | Edges Only */}
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    {
                      id: 'smart_pockets',
                      label: 'Smart Gaps',
                      title: 'Outer edges + enclosed pure-white gaps between limbs/gear',
                    },
                    {
                      id: 'global',
                      label: 'Global All',
                      title: 'Remove every matching pixel anywhere in the image',
                    },
                    {
                      id: 'edges_only',
                      label: 'Edges Only',
                      title: 'Border-connected background only (never touches interior)',
                    },
                  ] as const
                ).map((item) => {
                  const active = solidScope === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={item.title}
                      disabled={disabled || confirming}
                      onClick={() => setSolidScope(item.id)}
                      className={cn(
                        'h-6 px-1 border text-[9px] font-bold uppercase cursor-pointer transition-colors',
                        active
                          ? 'border-cyan-400 bg-cyan-950/60 text-cyan-200'
                          : 'border-white/12 bg-[#040814] text-slate-400 hover:border-white/30 hover:text-slate-200'
                      )}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-slate-300">Tolerance</span>
                  <span className="text-cyan-300 tabular-nums">{tolerance}</span>
                </div>
                <Slider
                  aria-label="Color Key Tolerance"
                  min={0}
                  max={80}
                  step={1}
                  value={tolerance}
                  disabled={disabled || confirming}
                  onValueChange={(val) =>
                    setTolerance(Math.round(Array.isArray(val) ? val[0] : val))
                  }
                />
              </div>

              {solidScope === 'smart_pockets' && (
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-slate-300">Gap Purity</span>
                    <span className="text-cyan-300 tabular-nums">
                      {Math.min(interiorTolerance, Math.max(24, tolerance))}
                    </span>
                  </div>
                  <Slider
                    aria-label="Solid Key Gap Purity"
                    min={0}
                    max={Math.max(24, tolerance)}
                    step={1}
                    value={Math.min(interiorTolerance, Math.max(24, tolerance))}
                    disabled={disabled || confirming}
                    onValueChange={(val) =>
                      setInteriorTolerance(Math.round(Array.isArray(val) ? val[0] : val))
                    }
                  />
                </div>
              )}

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-slate-300">Edge Feather</span>
                  <span className="text-cyan-300 tabular-nums">{feather}px</span>
                </div>
                <Slider
                  aria-label="Edge Feather"
                  min={0}
                  max={12}
                  step={1}
                  value={feather}
                  disabled={disabled || confirming}
                  onValueChange={(val) =>
                    setFeather(Math.round(Array.isArray(val) ? val[0] : val))
                  }
                />
              </div>
            </div>
          )}

          {/* 2b. AI Cutout White-Gap Cleanup */}
          {mode === 'ai' && (
            <div className="flex flex-col gap-2 border-t border-white/10 pt-2.5">
              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                [INTERIOR WHITE GAPS]
              </span>
              <label className="flex items-center gap-1.5 text-[10px] text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={aiCleanWhitePockets}
                  disabled={disabled || confirming}
                  onChange={(e) => setAiCleanWhitePockets(e.target.checked)}
                  className="spa-checkbox-skin"
                />
                <span>Punch Trapped White Gaps (limbs/gear)</span>
              </label>
              {aiCleanWhitePockets && (
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-slate-300">Gap Purity</span>
                    <span className="text-cyan-300 tabular-nums">
                      {Math.min(interiorTolerance, Math.max(24, tolerance))}
                    </span>
                  </div>
                  <Slider
                    aria-label="AI White Gap Purity"
                    min={0}
                    max={Math.max(24, tolerance)}
                    step={1}
                    value={Math.min(interiorTolerance, Math.max(24, tolerance))}
                    disabled={disabled || confirming}
                    onValueChange={(val) =>
                      setInteriorTolerance(Math.round(Array.isArray(val) ? val[0] : val))
                    }
                  />
                </div>
              )}
            </div>
          )}

          {/* 2c. Manual Click-to-Snip Pocket Tool (Solid Key & AI) */}
          {mode !== 'none' && (
            <div className="flex items-center justify-between gap-1.5 border-t border-white/10 pt-2">
              <button
                type="button"
                disabled={!sourceFile || !processedResult || disabled || confirming}
                onClick={() => {
                  setEyedropperActive(false);
                  setShowOriginal(false);
                  setSnipWandActive((v) => !v);
                }}
                className={cn(
                  'h-7 px-2 inline-flex items-center gap-1.5 border text-[9px] font-bold uppercase cursor-pointer disabled:opacity-40 transition-colors',
                  snipWandActive
                    ? 'border-cyan-400 bg-cyan-950/70 text-cyan-200'
                    : 'border-white/15 bg-[#040814] text-slate-300 hover:border-cyan-400'
                )}
              >
                <Crosshair className="size-3" />
                <span>{snipWandActive ? 'Snipping Gaps (Click)...' : 'Snip Gap'}</span>
              </button>
              {manualSnipSeeds.length > 0 && (
                <div className="flex items-center gap-1">
                  <span className="text-[9px] text-cyan-300 tabular-nums">
                    {manualSnipSeeds.length} snipped
                  </span>
                  <button
                    type="button"
                    title="Undo last manual snip"
                    onClick={() => setManualSnipSeeds((prev) => prev.slice(0, -1))}
                    className="h-6 px-1.5 border border-white/15 bg-[#040814] text-slate-300 hover:text-white cursor-pointer"
                  >
                    <Undo2 className="size-2.5" />
                  </button>
                  <button
                    type="button"
                    title="Clear all manual snips"
                    onClick={() => setManualSnipSeeds([])}
                    className="h-6 px-1.5 border border-white/15 bg-[#040814] text-slate-400 hover:text-white cursor-pointer"
                  >
                    <RotateCcw className="size-2.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 3. Edge Cleanup (AI & Solid Key) */}
          {mode !== 'none' && (
            <div className="flex flex-col gap-2 border-t border-white/10 pt-2.5">
              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                [EDGE DEFRINGE &amp; TRIM]
              </span>
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-slate-300">Defringe Erode</span>
                  <span className="text-cyan-300 tabular-nums">{erodePx}px</span>
                </div>
                <Slider
                  aria-label="Defringe Erode"
                  min={0}
                  max={3}
                  step={1}
                  value={erodePx}
                  disabled={disabled || confirming}
                  onValueChange={(val) =>
                    setErodePx(Math.round(Array.isArray(val) ? val[0] : val))
                  }
                />
              </div>

              <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                <label className="flex items-center gap-1.5 text-[10px] text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={decontaminate}
                    disabled={disabled || confirming}
                    onChange={(e) => setDecontaminate(e.target.checked)}
                    className="spa-checkbox-skin spa-checkbox-skin-emerald"
                  />
                  <span>Decontaminate</span>
                </label>
                <label className="flex items-center gap-1.5 text-[10px] text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoTrim}
                    disabled={disabled || confirming}
                    onChange={(e) => setAutoTrim(e.target.checked)}
                    className="spa-checkbox-skin spa-checkbox-skin-emerald"
                  />
                  <span>Auto-Trim</span>
                </label>
              </div>
            </div>
          )}

          {/* 4. Framing Aspect Preset */}
          <div className="flex flex-col gap-1.5 border-t border-white/10 pt-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                [FRAMING ASPECT]
              </span>
              <span className="text-[9px] text-slate-500">MAX {maxDim}px</span>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'free', label: 'Free' },
                  { id: 'portrait_3_4', label: '3:4 Portrait' },
                  { id: 'square_1_1', label: '1:1 Icon' },
                ] as const
              ).map((item) => {
                const active = aspectPreset === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={disabled || confirming}
                    onClick={() => setAspectPreset(item.id)}
                    className={cn(
                      'h-7 px-1 border text-[9px] font-bold uppercase cursor-pointer',
                      active
                        ? 'border-emerald-400 bg-emerald-950/50 text-emerald-200'
                        : 'border-white/12 bg-[#040814] text-slate-400 hover:border-white/30 hover:text-slate-200'
                    )}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Inline Error */}
          {errorMsg && (
            <div className="flex items-start gap-1.5 p-2 border border-rose-500/60 bg-rose-950/40 text-rose-200 text-[10px] leading-snug">
              <AlertTriangle className="size-3.5 shrink-0 mt-0.5 text-rose-400" />
              <span className="break-words">{errorMsg}</span>
            </div>
          )}

          {/* Confirm / Cancel Footer */}
          <div className="mt-auto pt-2 border-t border-white/10 flex items-center justify-end gap-2">
            {onCancel && (
              <button
                type="button"
                disabled={confirming}
                onClick={onCancel}
                className="h-8 px-3 border border-white/15 bg-slate-900 text-[10px] font-bold uppercase text-slate-300 hover:border-white/35 hover:text-white cursor-pointer disabled:opacity-40"
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              disabled={!processedResult || isBusy}
              onClick={() => void handleConfirm()}
              className="h-8 px-3.5 inline-flex items-center gap-1.5 border border-emerald-400 bg-emerald-500/20 hover:bg-emerald-500 text-emerald-200 hover:text-[#040814] text-[10px] font-bold uppercase cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              {confirming ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  <span>Uploading...</span>
                </>
              ) : (
                <>
                  <Check className="size-3.5" />
                  <span>{confirmLabel}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
