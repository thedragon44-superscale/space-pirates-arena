// src/components/admin/MinioAssetUploadSlot.tsx
// Reusable Admin MinIO image upload & Media Library picker slot.
// Uses the exact game-wide pipeline: client-side optimizeImageForUpload (WebP + resize + 256px thumb)
// -> adminUploadNarrativeAsset (/api/admin/arena/sp/narrative-assets -> MinIO).
import React, { useEffect, useRef, useState } from 'react';
import { FolderOpen, ImageOff, RefreshCw, Scissors, UploadCloud, X } from 'lucide-react';
import {
  type NarrativeAsset,
  adminUploadNarrativeAsset,
} from '../../services/campaignAdminService';
import type { AssetAspectPreset, CutoutMode } from '../../utils/assetAlphaProcessor';
import { formatCompactBytes, optimizeImageForUpload } from '../../utils/imageOptimize';
import { resolveNarrativeMediaUrl, withMediaRetryParam } from '../../utils/mediaUrl';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { AlphaCutoutDialog } from '@/components/shared/AlphaCutoutDialog';
import { MediaPickerModal } from './campaign/MediaPickerModal';

export interface MinioAssetUploadSlotProps {
  label: string;
  helperText?: string;
  category: 'portrait' | 'backdrop';
  value: string;
  tags?: string[];
  fit?: 'contain' | 'cover';
  compact?: boolean;
  disabled?: boolean;
  pickerTitle?: string;
  enableAlphaCutout?: boolean;
  defaultCutoutMode?: CutoutMode;
  defaultCutoutAspect?: AssetAspectPreset;
  maxCutoutDim?: number;
  onChange: (nextPath: string) => void;
  onError?: (msg: string) => void;
  className?: string;
}

const ACCEPT_BY_CAT: Record<'portrait' | 'backdrop', string> = {
  portrait: '.png,.webp,image/png,image/webp',
  backdrop: '.png,.webp,.jpg,.jpeg,image/png,image/webp,image/jpeg',
};

function cleanLabelFromFilename(filename: string): string {
  const stem = filename.replace(/\.[^.]+$/, '');
  return stem
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

export const MinioAssetUploadSlot: React.FC<MinioAssetUploadSlotProps> = ({
  label,
  helperText,
  category,
  value,
  tags = [],
  fit = category === 'portrait' ? 'contain' : 'cover',
  compact = false,
  disabled = false,
  pickerTitle,
  enableAlphaCutout = category === 'portrait',
  defaultCutoutMode = 'solid_key',
  defaultCutoutAspect = 'portrait_3_4',
  maxCutoutDim = 1024,
  onChange,
  onError,
  className,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [sizeNote, setSizeNote] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [cutoutOpen, setCutoutOpen] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);

  const resolvedUrl = resolveNarrativeMediaUrl(value);
  const hasImage = Boolean(resolvedUrl);

  useEffect(() => {
    setImgError(false);
    setRetryNonce(0);
  }, [value]);

  const uploadFinalAsset = async (
    file: File,
    thumbnail?: File,
    originalBytes?: number
  ) => {
    setUploading(true);
    setProgressPct(0);
    setSizeNote(null);
    try {
      const asset: NarrativeAsset = await adminUploadNarrativeAsset({
        file,
        thumbnail,
        category,
        label: cleanLabelFromFilename(file.name),
        tags,
        onProgress: (pct) => setProgressPct(pct),
      });
      if (originalBytes && originalBytes > file.size) {
        setSizeNote(`${formatCompactBytes(originalBytes)} → ${formatCompactBytes(file.size)}`);
      }
      setImgError(false);
      setRetryNonce(0);
      onChange(asset.filePath);
    } catch (e) {
      const msg = e instanceof Error ? e.message : `Failed to upload ${label}`;
      onError?.(msg);
      throw e;
    } finally {
      setUploading(false);
      setProgressPct(0);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleFile = async (file: File | undefined | null) => {
    if (!file || disabled || uploading) return;
    if (enableAlphaCutout) {
      setPendingFile(file);
      setCutoutOpen(true);
      if (inputRef.current) inputRef.current.value = '';
      return;
    }
    try {
      const opt = await optimizeImageForUpload(file, category);
      await uploadFinalAsset(opt.file, opt.thumbnail, opt.optimized ? opt.originalBytes : undefined);
    } catch {
      // handled inside uploadFinalAsset
    }
  };

  const triggerPicker = () => {
    if (disabled || uploading) return;
    inputRef.current?.click();
  };

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className={cn('font-medium text-slate-200 truncate', compact ? 'text-[11px]' : 'text-xs')}>
            {label}
          </div>
          {helperText && !compact && (
            <div className="text-[11px] text-slate-400 leading-snug">{helperText}</div>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={disabled || uploading}
            onClick={() => setPickerOpen(true)}
            className="h-6 px-2 text-[10px] border-slate-700 bg-slate-900/90 text-cyan-200 hover:border-cyan-400 cursor-pointer"
          >
            <FolderOpen className="size-3 mr-1" />
            Library
          </Button>
          {enableAlphaCutout && hasImage && (
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={disabled || uploading}
              onClick={() => {
                setPendingFile(null);
                setCutoutOpen(true);
              }}
              title="Remove background / edit alpha on existing asset"
              className="h-6 px-2 text-[10px] border-cyan-500/40 bg-cyan-950/30 text-cyan-200 hover:border-cyan-400 cursor-pointer"
            >
              <Scissors className="size-3 mr-1" />
              Cutout
            </Button>
          )}
          {hasImage && (
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={disabled || uploading}
              onClick={() => {
                setSizeNote(null);
                onChange('');
              }}
              aria-label={`Clear ${label}`}
              className="h-6 px-1.5 text-[10px] border-rose-500/40 bg-rose-950/30 text-rose-200 hover:bg-rose-950/60 cursor-pointer"
            >
              <X className="size-3" />
            </Button>
          )}
        </div>
      </div>

      {/* Dropzone & Preview Frame */}
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled || uploading}
        onClick={triggerPicker}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            triggerPicker();
          }
        }}
        onDragOver={(e) => {
          if (disabled || uploading) return;
          e.preventDefault();
          e.stopPropagation();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragging(false);
          if (disabled || uploading) return;
          const file = e.dataTransfer?.files?.[0];
          if (file) void handleFile(file);
        }}
        className={cn(
          'group relative overflow-hidden rounded border transition-colors select-none flex items-center justify-center',
          compact ? 'h-16' : 'h-28',
          disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
          dragging
            ? 'border-emerald-400 bg-emerald-950/30'
            : hasImage
            ? 'border-slate-700 bg-slate-950 hover:border-cyan-400/70'
            : 'border-dashed border-slate-700 bg-slate-950/80 hover:border-cyan-400/70 hover:bg-slate-900/70'
        )}
      >
        <input
          ref={inputRef}
          type="file"
          accept={enableAlphaCutout ? ACCEPT_BY_CAT.backdrop : ACCEPT_BY_CAT[category]}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleFile(file);
          }}
        />

        {hasImage && imgError ? (
          <div className="flex flex-col items-center gap-1 text-rose-300 text-[10px]">
            <ImageOff className="size-4" />
            <span>Preview failed</span>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={(e) => {
                e.stopPropagation();
                setImgError(false);
                setRetryNonce((n) => n + 1);
              }}
              className="h-5 px-1.5 text-[9px] border-rose-400/50 bg-rose-950/50 text-rose-100"
            >
              <RefreshCw className="size-2.5 mr-1" />
              Retry
            </Button>
          </div>
        ) : hasImage ? (
          <img
            src={withMediaRetryParam(resolvedUrl, retryNonce)}
            alt={label}
            onError={() => setImgError(true)}
            className={cn(
              'w-full h-full pointer-events-none',
              fit === 'contain' ? 'object-contain p-1.5' : 'object-cover'
            )}
            draggable={false}
          />
        ) : (
          <div className="flex flex-col items-center justify-center text-center gap-1 px-2 text-slate-400 group-hover:text-cyan-300 transition-colors">
            <UploadCloud className={compact ? 'size-4' : 'size-5'} />
            <span className={cn('font-medium', compact ? 'text-[10px]' : 'text-xs')}>
              Click or drop image (auto WebP → MinIO)
            </span>
            {!compact && (
              <span className="text-[10px] text-slate-500">
                {category === 'portrait'
                  ? 'PNG / WebP · transparency preserved · max 1024px'
                  : 'PNG / WebP / JPG · max 1920px'}
              </span>
            )}
          </div>
        )}

        {/* Hover / Drag Replace Overlay */}
        {!uploading && (dragging || hasImage) && (
          <div
            className={cn(
              'pointer-events-none absolute inset-0 bg-black/65 flex flex-col items-center justify-center gap-1 transition-opacity',
              dragging ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
            )}
          >
            <UploadCloud className={cn('size-4', dragging ? 'text-emerald-300' : 'text-cyan-300')} />
            <span className="text-[10px] font-medium text-white">
              {dragging ? 'Drop to Upload' : 'Click or Drop to Replace'}
            </span>
          </div>
        )}

        {/* Upload Progress Overlay */}
        {uploading && (
          <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center gap-1.5 px-4">
            <span className="font-mono text-[11px] font-semibold text-emerald-300 tabular-nums">
              Optimizing &amp; Uploading… {progressPct > 0 ? `${progressPct}%` : ''}
            </span>
            <div className="w-full h-1.5 bg-slate-800 rounded overflow-hidden">
              <div
                className="h-full bg-emerald-400 transition-all duration-100"
                style={{ width: `${Math.max(12, progressPct)}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Subtle Path + Auto-Optimization Savings Readout */}
      {(value || sizeNote) && (
        <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
          <span className="truncate" title={value}>
            {value || 'No asset selected'}
          </span>
          {sizeNote && <span className="text-emerald-300 shrink-0">{sizeNote}</span>}
        </div>
      )}

      <MediaPickerModal
        open={pickerOpen}
        initialCategory={category}
        title={pickerTitle || `Select ${label}`}
        currentValue={value}
        onSelect={(asset) => {
          setSizeNote(null);
          onChange(asset.filePath);
          setPickerOpen(false);
        }}
        onClose={() => setPickerOpen(false)}
      />

      {enableAlphaCutout && cutoutOpen && (
        <AlphaCutoutDialog
          open={cutoutOpen}
          onOpenChange={(nextOpen) => {
            setCutoutOpen(nextOpen);
            if (!nextOpen) setPendingFile(null);
          }}
          title={`Alpha Cutout — ${label}`}
          initialFile={pendingFile}
          sourceUrl={pendingFile ? null : resolvedUrl || null}
          defaultMode={defaultCutoutMode}
          defaultAspect={defaultCutoutAspect}
          maxDim={maxCutoutDim}
          onConfirm={(file, thumb) =>
            uploadFinalAsset(file, thumb, pendingFile?.size)
          }
        />
      )}
    </div>
  );
};
