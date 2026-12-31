// src/components/admin/ui/TacticalMediaSlot.tsx
// Unified Broadcast Deck media upload, library picker, alpha cutout, and batch dropzone
// component (variants: portrait | backdrop | audio | batch).
// Keyboard-focusable, dragDepthRef flicker-free, h-7 action bar, WebP savings badge, resilient Retry.
import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  FolderOpen,
  ImageOff,
  Music,
  RefreshCw,
  Scissors,
  Tag,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { loadRemoteBgmTracks } from '@/audio/bgmCatalog';
import {
  type NarrativeAsset,
  type NarrativeAssetCategory,
  adminUploadNarrativeAsset,
} from '@/services/campaignAdminService';
import type { SpriteFraming } from '@/services/campaignService';
import {
  type AssetAspectPreset,
  type CutoutMode,
  processAssetAlpha,
} from '@/utils/assetAlphaProcessor';
import { formatCompactBytes, optimizeImageForUpload } from '@/utils/imageOptimize';
import { resolveNarrativeMediaUrl, withMediaRetryParam } from '@/utils/mediaUrl';
import { cn } from '@/lib/utils';
import { SkinChrome } from '@/components/ui/tactical/SkinChrome';
import { AlphaCutoutDialog } from '@/components/shared/AlphaCutoutDialog';
import { buildSpriteTransformStyle } from '@/utils/factionStyles';
import {
  type MediaLibraryMode,
  useMediaLibraryStore,
} from '@/stores/useMediaLibraryStore';
import { TacticalAudioStrip } from './TacticalAudioStrip';

export type TacticalMediaVariant = 'portrait' | 'backdrop' | 'audio' | 'batch';

export interface TacticalMediaAlphaConfig {
  enabled?: boolean;
  defaultMode?: CutoutMode;
  defaultAspect?: AssetAspectPreset;
  maxDim?: number;
}

interface BatchQueueItem {
  id: string;
  filename: string;
  status: 'uploading' | 'done' | 'error';
  progressPct: number;
  stageNote?: string;
  sizeNote?: string;
  note?: string;
}

export interface TacticalMediaSlotProps {
  variant: TacticalMediaVariant;
  category?: NarrativeAssetCategory;
  label?: string;
  helperText?: string;
  value?: string;
  framing?: SpriteFraming;
  tags?: string[];
  fit?: 'contain' | 'cover';
  compact?: boolean;
  disabled?: boolean;
  pickerTitle?: string;
  alphaCutout?: TacticalMediaAlphaConfig;
  /** Optional tags & custom-label metadata row for batch variant (default false when compact). */
  showBatchMeta?: boolean;
  /** Optional pre-queued files for batch variant (auto-processed once on mount/change). */
  initialFiles?: File[];
  onConsumedInitialFiles?: () => void;
  frameClassName?: string;
  borderClassName?: string;
  onChange?: (nextPath: string) => void;
  onUploaded?: (asset: NarrativeAsset) => void;
  onBatchUploaded?: (assets: NarrativeAsset[]) => void;
  onError?: (msg: string) => void;
  className?: string;
}

function getDefaultHelperText(cat: NarrativeAssetCategory, isBatch: boolean): string {
  if (cat === 'portrait') {
    return isBatch
      ? 'PNG / WebP / JPG • Auto-WebP & optional Alpha Cutout (max 12 MB)'
      : 'PNG / WebP / JPG • Alpha Cutout & Auto-WebP';
  }
  if (cat === 'backdrop') {
    return 'PNG / WebP / JPG • Auto-WebP (max 12 MB)';
  }
  if (cat === 'music') {
    return 'OGG / Opus / MP3 • Stereo Opus 96 kbps (max 25 MB)';
  }
  return 'OGG / Opus / WAV / MP3 • Auto-Opus (batch supported)';
}

function cleanLabelFromFilename(filename: string): string {
  const stem = filename.replace(/\.[^.]+$/, '');
  return stem
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

function getAcceptForCategory(cat: NarrativeAssetCategory, allowAlphaJpg = false): string {
  if (cat === 'portrait') {
    return allowAlphaJpg
      ? '.png,.webp,.jpg,.jpeg,image/png,image/webp,image/jpeg'
      : '.png,.webp,image/png,image/webp';
  }
  if (cat === 'backdrop') return '.png,.webp,.jpg,.jpeg,image/png,image/webp,image/jpeg';
  return '.ogg,.opus,.mp3,.wav,audio/ogg,audio/mpeg,audio/wav';
}

export const TacticalMediaSlot: React.FC<TacticalMediaSlotProps> = ({
  variant,
  category,
  label,
  helperText,
  value = '',
  framing,
  tags = [],
  fit = variant === 'portrait' ? 'contain' : 'cover',
  compact = false,
  disabled = false,
  pickerTitle,
  alphaCutout,
  showBatchMeta,
  initialFiles,
  onConsumedInitialFiles,
  frameClassName,
  borderClassName,
  onChange,
  onUploaded,
  onBatchUploaded,
  onError,
  className,
}) => {
  const effectiveCategory: NarrativeAssetCategory =
    category ?? (variant === 'audio' ? 'voice' : variant === 'backdrop' ? 'backdrop' : 'portrait');
  const isImage = effectiveCategory === 'portrait' || effectiveCategory === 'backdrop';
  const isBatch = variant === 'batch';
  const wantsAlpha =
    alphaCutout?.enabled !== undefined ? alphaCutout.enabled : effectiveCategory === 'portrait';
  const alphaEnabled = !isBatch && isImage && wantsAlpha;
  const batchAlphaAvailable = isBatch && isImage && wantsAlpha;
  const effectiveHelperText = helperText ?? getDefaultHelperText(effectiveCategory, isBatch);
  const tagsKey = tags.join(', ');

  const inputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef<number>(0);

  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [savingsBadge, setSavingsBadge] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [copied, setCopied] = useState(false);
  const [cutoutOpen, setCutoutOpen] = useState(false);
  const [batchCutoutMode, setBatchCutoutMode] = useState<CutoutMode>(
    alphaCutout?.defaultMode ?? 'none'
  );
  const [batchTagsInput, setBatchTagsInput] = useState<string>(tagsKey);
  const [batchLabelOverride, setBatchLabelOverride] = useState<string>('');
  const [metaOpen, setMetaOpen] = useState<boolean>(showBatchMeta ?? false);
  const [batchQueue, setBatchQueue] = useState<BatchQueueItem[]>([]);

  const resolvedUrl = resolveNarrativeMediaUrl(value);
  const hasValue = Boolean(value.trim());

  const openUnifiedMediaLibrary = (
    targetMode: MediaLibraryMode,
    extra?: { initialFile?: File | null; initialFiles?: File[] }
  ) => {
    if (disabled) return;
    useMediaLibraryStore.getState().open({
      category: effectiveCategory,
      lockCategory: false,
      mode: targetMode,
      title:
        pickerTitle ||
        (label ? `Media Library · ${label}` : `Select or Upload ${effectiveCategory}`),
      currentValue: value || undefined,
      defaultTags: tags.length > 0 ? tags : undefined,
      initialFile: extra?.initialFile ?? null,
      initialFiles: extra?.initialFiles ?? [],
      autoSelectOnUpload: true,
      onSelect: (asset) => {
        setImgError(false);
        setRetryNonce(0);
        onChange?.(asset.filePath);
        onUploaded?.(asset);
      },
    });
  };

  useEffect(() => {
    setImgError(false);
    setRetryNonce(0);
  }, [value]);

  useEffect(() => {
    setBatchTagsInput(tagsKey);
  }, [tagsKey]);

  useEffect(() => {
    if (effectiveCategory !== 'portrait') {
      setBatchCutoutMode('none');
    }
  }, [effectiveCategory]);

  const uploadSingleFile = async (
    file: File,
    opts?: {
      itemId?: string;
      overrideTags?: string[];
      overrideLabel?: string;
    }
  ): Promise<NarrativeAsset> => {
    let uploadFile = file;
    let thumbnail: File | undefined;
    let savedNote: string | null = null;
    let sizeNote: string | undefined;

    if (batchAlphaAvailable && batchCutoutMode !== 'none') {
      if (opts?.itemId) {
        setBatchQueue((prev) =>
          prev.map((q) =>
            q.id === opts.itemId
              ? { ...q, stageNote: batchCutoutMode === 'ai' ? 'AI 0%' : 'KEYING...' }
              : q
          )
        );
      }
      const processed = await processAssetAlpha(file, {
        mode: batchCutoutMode,
        aspectPreset: alphaCutout?.defaultAspect ?? 'portrait_3_4',
        maxDim: alphaCutout?.maxDim ?? 1024,
        filename: file.name,
        generateThumbnail: true,
        onProgress: (_stage, pct) => {
          if (opts?.itemId) {
            setBatchQueue((prev) =>
              prev.map((q) => (q.id === opts.itemId ? { ...q, stageNote: `AI ${pct}%` } : q))
            );
          }
        },
      });
      uploadFile = processed.file;
      thumbnail = processed.thumbnail;
      sizeNote = `${formatCompactBytes(file.size)} → ${formatCompactBytes(processed.bytes)} (${
        batchCutoutMode === 'ai' ? 'AI' : 'KEY'
      })`;
      savedNote = `ALPHA-${batchCutoutMode === 'ai' ? 'AI' : 'KEY'} | ${formatCompactBytes(processed.bytes)}`;
    } else if (effectiveCategory === 'portrait' || effectiveCategory === 'backdrop') {
      const opt = await optimizeImageForUpload(file, effectiveCategory);
      uploadFile = opt.file;
      thumbnail = opt.thumbnail;
      if (opt.originalBytes > 0 && opt.finalBytes < opt.originalBytes) {
        const pct = Math.round(((opt.originalBytes - opt.finalBytes) / opt.originalBytes) * 100);
        savedNote = `WEBP -${pct}% (${formatCompactBytes(opt.finalBytes)})`;
        sizeNote = `${formatCompactBytes(opt.originalBytes)} → ${formatCompactBytes(opt.finalBytes)}`;
      } else {
        savedNote = `WEBP (${formatCompactBytes(opt.finalBytes)})`;
      }
    }

    if (opts?.itemId) {
      setBatchQueue((prev) =>
        prev.map((q) =>
          q.id === opts.itemId
            ? { ...q, filename: uploadFile.name, stageNote: undefined, sizeNote }
            : q
        )
      );
    }

    const asset = await adminUploadNarrativeAsset({
      file: uploadFile,
      thumbnail,
      category: effectiveCategory,
      label: opts?.overrideLabel?.trim() || cleanLabelFromFilename(file.name),
      tags: opts?.overrideTags ?? tags,
      onProgress: (pct) => {
        setProgressPct(pct);
        if (opts?.itemId) {
          setBatchQueue((prev) =>
            prev.map((q) => (q.id === opts.itemId ? { ...q, progressPct: pct } : q))
          );
        }
      },
    });

    if (effectiveCategory === 'music') {
      void loadRemoteBgmTracks();
    }
    if (savedNote) setSavingsBadge(savedNote);
    return asset;
  };

  const handleFiles = async (fileList: FileList | File[] | null | undefined) => {
    if (!fileList || fileList.length === 0 || disabled || uploading) return;
    const files = Array.from(fileList);
    setUploadError(null);

    if (isBatch) {
      setUploading(true);
      const parsedTags = batchTagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const created: NarrativeAsset[] = [];

      for (const file of files) {
        const itemId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        setBatchQueue((prev) => [
          { id: itemId, filename: file.name, status: 'uploading', progressPct: 0 },
          ...prev,
        ]);
        try {
          const asset = await uploadSingleFile(file, {
            itemId,
            overrideTags: parsedTags,
            overrideLabel: files.length === 1 ? batchLabelOverride : undefined,
          });
          created.push(asset);
          setBatchQueue((prev) =>
            prev.map((q) =>
              q.id === itemId
                ? { ...q, status: 'done', progressPct: 100, stageNote: undefined, note: asset.filePath }
                : q
            )
          );
          onUploaded?.(asset);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Upload failed';
          setBatchQueue((prev) =>
            prev.map((q) =>
              q.id === itemId ? { ...q, status: 'error', stageNote: undefined, note: msg } : q
            )
          );
          onError?.(msg);
        }
      }
      setUploading(false);
      if (created.length > 0) {
        setBatchLabelOverride('');
        onBatchUploaded?.(created);
      }
      return;
    }

    // Non-batch slots route all dropped/picked files through the unified floating Media Library
    // so images always pass through pre-save background snipping + Label/Tags first.
    if (isImage) {
      openUnifiedMediaLibrary('cutout', { initialFile: files[0] });
      return;
    }
    openUnifiedMediaLibrary('upload', { initialFiles: files });
  };

  useEffect(() => {
    if (!isBatch || !initialFiles || initialFiles.length === 0) return;
    const queued = [...initialFiles];
    onConsumedInitialFiles?.();
    void handleFiles(queued);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBatch, initialFiles]);

  const handleConfirmCutout = async (processedFile: File, thumbnail?: File) => {
    setUploading(true);
    setProgressPct(0);
    setUploadError(null);
    try {
      const asset = await adminUploadNarrativeAsset({
        file: processedFile,
        thumbnail,
        category: effectiveCategory,
        label: cleanLabelFromFilename(processedFile.name),
        tags,
        onProgress: (pct) => setProgressPct(pct),
      });
      setSavingsBadge(`ALPHA-WEBP | ${formatCompactBytes(processedFile.size)}`);
      setImgError(false);
      setRetryNonce(0);
      onChange?.(asset.filePath);
      onUploaded?.(asset);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed';
      setUploadError(msg);
      onError?.(msg);
      throw err;
    } finally {
      setUploading(false);
    }
  };

  const handleCopyPath = async () => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard unavailable
    }
  };

  const previewTransformStyle: React.CSSProperties | undefined = framing
    ? buildSpriteTransformStyle(framing)
    : undefined;

  return (
    <div
      className={cn(
        'relative flex flex-col gap-2 rounded-none bg-[var(--spa-surface-well)] p-3',
        className
      )}
    >
      <span aria-hidden="true" className="spa-inlet-chrome spa-inlet-chrome-compact" />

      {/* Header Row */}
      {(label || savingsBadge || batchAlphaAvailable || isBatch) && (
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-1.5">
          {label && (
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--spa-text-secondary)] whitespace-normal break-words leading-tight">
              {label}
            </span>
          )}
          <div className="flex items-center gap-1.5 ml-auto">
            {isBatch && (
              <button
                type="button"
                disabled={disabled || uploading}
                onClick={() => setMetaOpen((v) => !v)}
                className={cn(
                  'h-5 px-1.5 inline-flex items-center gap-1 rounded-none border font-mono text-[9px] font-bold uppercase spa-snap cursor-pointer disabled:opacity-40',
                  metaOpen
                    ? 'border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)]'
                    : 'border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)]'
                )}
              >
                <Tag className="size-2.5" />
                <span>Tags</span>
              </button>
            )}
            {batchAlphaAvailable && (
              <button
                type="button"
                disabled={disabled || uploading}
                onClick={() =>
                  setBatchCutoutMode((prev) =>
                    prev === 'none' ? 'solid_key' : prev === 'solid_key' ? 'ai' : 'none'
                  )
                }
                title="Cycle batch background removal mode: OFF → Solid-BG Key → AI Cutout"
                className={cn(
                  'h-5 px-1.5 rounded-none border font-mono text-[9px] font-bold uppercase spa-snap cursor-pointer disabled:opacity-40',
                  batchCutoutMode === 'none'
                    ? 'border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] text-[var(--spa-text-muted)]'
                    : batchCutoutMode === 'solid_key'
                    ? 'border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)]'
                    : 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
                )}
              >
                {batchCutoutMode === 'none'
                  ? 'BG CUTOUT: OFF'
                  : batchCutoutMode === 'solid_key'
                  ? 'BG CUTOUT: KEY'
                  : 'BG CUTOUT: AI'}
              </button>
            )}
            {savingsBadge && (
              <span className="px-1.5 py-0.5 rounded-none bg-[var(--spa-emerald)] text-[#06070a] font-mono text-[9px] font-bold uppercase">
                [{savingsBadge}]
              </span>
            )}
          </div>
        </div>
      )}

      {/* Optional Batch Tags & Custom Label Row */}
      {isBatch && metaOpen && (
        <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          <input
            type="text"
            value={batchTagsInput}
            disabled={disabled || uploading}
            onChange={(e) => setBatchTagsInput(e.target.value)}
            placeholder="Tags (comma-separated, e.g. corsair, commander)"
            className="spa-input-deck h-7 px-2 font-mono text-[10px]"
          />
          <input
            type="text"
            value={batchLabelOverride}
            disabled={disabled || uploading}
            onChange={(e) => setBatchLabelOverride(e.target.value)}
            placeholder="Custom label (single-file drop)"
            className="spa-input-deck h-7 px-2 font-mono text-[10px]"
          />
        </div>
      )}

      {/* Hidden File Input (batch mode inside Media Library only) */}
      {isBatch && (
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={getAcceptForCategory(
            effectiveCategory,
            batchAlphaAvailable && batchCutoutMode !== 'none'
          )}
          disabled={disabled}
          className="hidden"
          onChange={(e) => {
            void handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
      )}

      {/* Keyboard-Focusable Dropzone / Preview Frame */}
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-label={label ? `Upload ${label}` : 'Upload media asset'}
        onClick={() => {
          if (disabled || uploading) return;
          if (isBatch) {
            inputRef.current?.click();
          } else {
            openUnifiedMediaLibrary(isImage ? 'cutout' : 'upload');
          }
        }}
        onKeyDown={(e) => {
          if (disabled || uploading) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (isBatch) {
              inputRef.current?.click();
            } else {
              openUnifiedMediaLibrary(isImage ? 'cutout' : 'upload');
            }
          }
        }}
        onDragEnter={(e) => {
          e.preventDefault();
          dragDepthRef.current += 1;
          if (!disabled) setDragging(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
          if (dragDepthRef.current === 0) setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          dragDepthRef.current = 0;
          setDragging(false);
          if (!disabled) void handleFiles(e.dataTransfer.files);
        }}
        className={cn(
          'relative z-10 w-full overflow-hidden rounded-none border-0 bg-[var(--spa-bg-obsidian)] p-2 flex items-center justify-center cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-[var(--spa-cyan)] spa-snap',
          dragging && 'bg-[var(--spa-cyan-dim)]',
          borderClassName,
          compact ? 'min-h-[84px]' : isBatch ? 'min-h-[96px]' : 'min-h-[140px]',
          frameClassName,
          disabled && 'opacity-50 pointer-events-none'
        )}
      >
        <SkinChrome slot="dropzone" tone={dragging ? 'cyan' : 'none'} className="z-20" />
        {isImage && !isBatch && resolvedUrl && !imgError ? (
          <img
            src={retryNonce > 0 ? withMediaRetryParam(resolvedUrl, retryNonce) : resolvedUrl}
            alt={label || 'Asset preview'}
            style={previewTransformStyle}
            onError={() => setImgError(true)}
            className={cn(
              'w-full h-full max-h-[220px] select-none pointer-events-none',
              fit === 'contain' ? 'object-contain' : 'object-cover'
            )}
          />
        ) : isImage && !isBatch && resolvedUrl && imgError ? (
          <div className="flex flex-col items-center gap-1.5 p-3 text-center">
            <ImageOff className="size-5 text-[var(--spa-danger)]" />
            <span className="font-mono text-[10px] font-bold uppercase text-[var(--spa-danger)]">
              Preview Failed to Load
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setImgError(false);
                setRetryNonce((n) => n + 1);
              }}
              className="h-7 px-2.5 inline-flex items-center gap-1 rounded-none border-2 border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)] font-mono text-[10px] font-bold uppercase cursor-pointer"
            >
              <RefreshCw className="size-3" />
              <span>Retry</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-1 p-3 text-center">
            {effectiveCategory === 'music' ||
            effectiveCategory === 'sfx' ||
            effectiveCategory === 'voice' ? (
              <Music className="size-5 text-[var(--spa-cyan)]" />
            ) : (
              <UploadCloud className="size-5 text-[var(--spa-amber)]" />
            )}
            <span className="font-mono text-[10px] font-bold uppercase text-[var(--spa-text-primary)]">
              {dragging
                ? 'Drop Files to Upload'
                : isBatch
                ? 'Click or Drop Batch Assets'
                : hasValue
                ? 'Click or Drop to Replace'
                : 'Click or Drop to Upload'}
            </span>
            {effectiveHelperText && (
              <span className="font-mono text-[9px] text-[var(--spa-text-muted)]">
                {effectiveHelperText}
              </span>
            )}
          </div>
        )}

        {/* Upload Progress Bar Overlay */}
        {uploading && (
          <div className="absolute inset-0 bg-[#06070a]/90 flex flex-col items-center justify-center gap-2 p-4">
            <span className="font-mono text-[10px] font-bold uppercase text-[var(--spa-cyan)] spa-tabular">
              UPLOADING... {Math.round(progressPct)}%
            </span>
            <div className="relative w-full max-w-[180px] h-3.5 bg-[var(--spa-surface-well)] overflow-hidden">
              <div
                className="relative h-full overflow-hidden transition-all duration-75 ease-linear"
                style={{ width: `${Math.max(8, Math.min(100, progressPct))}%` }}
              >
                <SkinChrome slot="progress-fill" tone="cyan" className="inset-y-[2px]" />
              </div>
              <SkinChrome slot="progress-track" tone="cyan" className="z-10" />
            </div>
          </div>
        )}
      </div>

      {/* Audio Audition Strip for audio variant */}
      {variant === 'audio' && hasValue && (
        <div className="relative z-10">
          <TacticalAudioStrip src={value} compact={compact} />
        </div>
      )}

      {/* Unified h-7 Action Bar (non-batch) */}
      {!isBatch && (
        <div className="relative z-10 flex flex-wrap items-center gap-1">
          <button
            type="button"
            disabled={disabled || uploading}
            onClick={() => openUnifiedMediaLibrary(isImage ? 'cutout' : 'upload')}
            className="h-7 px-2 inline-flex items-center gap-1 rounded-none border-2 border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] hover:bg-[var(--spa-amber)] text-[var(--spa-amber-hot)] hover:text-[#06070a] font-mono text-[10px] font-bold uppercase spa-snap cursor-pointer disabled:opacity-40"
          >
            {isImage ? <Scissors className="size-3" /> : <UploadCloud className="size-3" />}
            <span>{isImage ? 'Snip & Upload' : 'Upload'}</span>
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={() => openUnifiedMediaLibrary('browse')}
            className="h-7 px-2 inline-flex items-center gap-1 rounded-none border-2 border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)] hover:bg-[var(--spa-cyan)] text-[var(--spa-cyan)] hover:text-[#06070a] font-mono text-[10px] font-bold uppercase spa-snap cursor-pointer disabled:opacity-40"
          >
            <FolderOpen className="size-3" />
            <span>Library</span>
          </button>

          {alphaEnabled && hasValue && (
            <button
              type="button"
              disabled={disabled || uploading}
              onClick={() => {
                setCutoutOpen(true);
              }}
              title="Re-cut background / alpha on the currently assigned asset"
              className="h-7 px-2 inline-flex items-center gap-1 rounded-none border-2 border-emerald-400/70 bg-emerald-950/40 hover:bg-emerald-400 text-emerald-300 hover:text-[#06070a] font-mono text-[10px] font-bold uppercase spa-snap cursor-pointer disabled:opacity-40"
            >
              <Scissors className="size-3" />
              <span>Alpha</span>
            </button>
          )}

          {hasValue && (
            <>
              <button
                type="button"
                onClick={() => void handleCopyPath()}
                title={value}
                className="h-7 px-2 inline-flex items-center gap-1 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] hover:border-[var(--spa-border-bright)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] font-mono text-[10px] font-bold uppercase spa-snap cursor-pointer"
              >
                {copied ? (
                  <Check className="size-3 text-[var(--spa-emerald)]" />
                ) : (
                  <Copy className="size-3" />
                )}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>

              {onChange && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    onChange('');
                    setSavingsBadge(null);
                  }}
                  className="h-7 px-2 ml-auto inline-flex items-center gap-1 rounded-none border-2 border-[var(--spa-danger)]/60 bg-[var(--spa-danger-dim)] hover:bg-[var(--spa-danger)] text-[var(--spa-danger)] hover:text-[#06070a] font-mono text-[10px] font-bold uppercase spa-snap cursor-pointer disabled:opacity-40"
                >
                  <Trash2 className="size-3" />
                  <span>Clear</span>
                </button>
              )}
            </>
          )}
        </div>
      )}

      {/* Resilient Upload Error Banner */}
      {uploadError && (
        <div className="relative z-10 flex items-center justify-between gap-2 px-2 py-1.5 rounded-none border-2 border-[var(--spa-danger)] bg-[var(--spa-danger-dim)] font-mono text-[10px] text-[var(--spa-danger)]">
          <span className="break-words">{uploadError}</span>
          <button
            type="button"
            onClick={() => setUploadError(null)}
            aria-label="Dismiss error"
            className="shrink-0 hover:text-white cursor-pointer"
          >
            <X className="size-3" />
          </button>
        </div>
      )}

      {/* Batch Upload Queue with CLEAR action */}
      {isBatch && batchQueue.length > 0 && (
        <div className="relative z-10 flex flex-col gap-1 border-t-2 border-[var(--spa-border-dim)] pt-2">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[9px] font-bold uppercase text-[var(--spa-text-muted)]">
              QUEUE: {batchQueue.length}
            </span>
            <button
              type="button"
              disabled={uploading}
              onClick={() => setBatchQueue([])}
              className="font-mono text-[9px] font-bold uppercase text-[var(--spa-text-secondary)] hover:text-[var(--spa-danger)] disabled:opacity-40 cursor-pointer"
            >
              CLEAR
            </button>
          </div>
          <div className="max-h-28 overflow-y-auto flex flex-col gap-1">
            {batchQueue.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 px-2 py-1 bg-[var(--spa-bg-deck)] border border-[var(--spa-border-dim)] font-mono text-[10px]"
              >
                <div className="min-w-0 flex items-center gap-2">
                  <span className="truncate text-[var(--spa-text-primary)]">{item.filename}</span>
                  {item.sizeNote && (
                    <span className="text-[9px] text-[var(--spa-text-muted)] shrink-0">
                      {item.sizeNote}
                    </span>
                  )}
                </div>
                <span
                  className={cn(
                    'uppercase font-bold shrink-0',
                    item.status === 'done' && 'text-[var(--spa-emerald)]',
                    item.status === 'error' && 'text-[var(--spa-danger)]',
                    item.status === 'uploading' && 'text-[var(--spa-cyan)]'
                  )}
                >
                  {item.status === 'uploading'
                    ? item.stageNote || `${item.progressPct}%`
                    : item.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Client-Side Alpha & Background Removal Modal (re-cut existing assigned URL) */}
      {alphaEnabled && cutoutOpen && (
        <AlphaCutoutDialog
          open={cutoutOpen}
          onOpenChange={(nextOpen) => {
            setCutoutOpen(nextOpen);
          }}
          title={label ? `Alpha Cutout — ${label}` : 'Alpha & Background Cutout Studio'}
          sourceUrl={resolvedUrl || null}
          defaultMode={alphaCutout?.defaultMode ?? 'solid_key'}
          defaultAspect={alphaCutout?.defaultAspect ?? 'portrait_3_4'}
          maxDim={alphaCutout?.maxDim ?? 1024}
          onConfirm={handleConfirmCutout}
        />
      )}
    </div>
  );
};
