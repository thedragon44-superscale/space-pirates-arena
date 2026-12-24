// src/components/admin/PortraitUploadFrame.tsx
// Interactive portrait preview frame that acts directly as a click-to-upload and
// drag-and-drop upload/replace target with live SpriteFraming preview.
import React, { useEffect, useRef, useState } from 'react';
import { ImageOff, RefreshCw, Scissors, UploadCloud } from 'lucide-react';
import {
  NarrativeAsset,
  adminUploadNarrativeAsset,
} from '../../services/campaignAdminService';
import { SpriteFraming } from '../../services/campaignService';
import type { AssetAspectPreset, CutoutMode } from '../../utils/assetAlphaProcessor';
import { optimizeImageForUpload } from '../../utils/imageOptimize';
import { resolveNarrativeMediaUrl, withMediaRetryParam } from '../../utils/mediaUrl';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { AlphaCutoutDialog } from '@/components/shared/AlphaCutoutDialog';
import { buildSpriteTransformStyle } from '../campaign/factionStyles';

export interface PortraitUploadFrameProps {
  imagePath: string;
  framing: SpriteFraming;
  alt: string;
  tags?: string[];
  emptyLabel?: string;
  emptySublabel?: string;
  compact?: boolean;
  disabled?: boolean;
  enableAlphaCutout?: boolean;
  defaultCutoutMode?: CutoutMode;
  defaultCutoutAspect?: AssetAspectPreset;
  maxCutoutDim?: number;
  className?: string;
  borderClassName?: string;
  onUploaded: (asset: NarrativeAsset) => void;
  onError?: (errMsg: string) => void;
}

const ACCEPT_PORTRAIT_ALPHA = '.png,.webp,.jpg,.jpeg,image/png,image/webp,image/jpeg';
const ACCEPT_PORTRAIT = '.png,.webp,image/png,image/webp';

function cleanLabelFromFilename(filename: string): string {
  const stem = filename.replace(/\.[^.]+$/, '');
  return stem
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

export const PortraitUploadFrame: React.FC<PortraitUploadFrameProps> = ({
  imagePath,
  framing,
  alt,
  tags = [],
  emptyLabel = 'Upload Portrait',
  emptySublabel = 'Click or Drop',
  compact = false,
  disabled = false,
  enableAlphaCutout = true,
  defaultCutoutMode = 'solid_key',
  defaultCutoutAspect = 'portrait_3_4',
  maxCutoutDim = 1024,
  className,
  borderClassName,
  onUploaded,
  onError,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState<boolean>(false);
  const [uploading, setUploading] = useState<boolean>(false);
  const [progressPct, setProgressPct] = useState<number>(0);
  const [imgErrorUrl, setImgErrorUrl] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState<number>(0);
  const [cutoutOpen, setCutoutOpen] = useState<boolean>(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);

  const resolvedUrl = resolveNarrativeMediaUrl(imagePath);

  useEffect(() => {
    setImgErrorUrl(null);
    setRetryNonce(0);
  }, [imagePath]);

  const uploadFinalPortrait = async (file: File, thumbnail?: File) => {
    setUploading(true);
    setProgressPct(0);
    try {
      const asset = await adminUploadNarrativeAsset({
        file,
        thumbnail,
        category: 'portrait',
        label: cleanLabelFromFilename(file.name),
        tags,
        onProgress: (pct) => setProgressPct(pct),
      });
      setImgErrorUrl(null);
      setRetryNonce(0);
      onUploaded(asset);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to upload portrait';
      onError?.(msg);
      throw e;
    } finally {
      setUploading(false);
      setProgressPct(0);
      if (inputRef.current) {
        inputRef.current.value = '';
      }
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
    setUploading(true);
    setProgressPct(0);
    try {
      const opt = await optimizeImageForUpload(file, 'portrait');
      await uploadFinalPortrait(opt.file, opt.thumbnail);
    } catch {
      // handled inside uploadFinalPortrait
    }
  };

  const triggerFilePicker = () => {
    if (disabled || uploading) return;
    inputRef.current?.click();
  };

  const hasImage = Boolean(resolvedUrl);

  return (
    <>
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled || uploading}
      aria-label={hasImage ? `Replace ${alt}` : `Upload ${alt}`}
      title={
        hasImage
          ? 'Click or drop an image to replace portrait (alpha cutout supported)'
          : 'Click or drop an image to upload portrait (alpha cutout supported)'
      }
      onClick={triggerFilePicker}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          triggerFilePicker();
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
        if (file) {
          void handleFile(file);
        }
      }}
      className={cn(
        'group relative overflow-hidden rounded-none border bg-[var(--spa-bg-obsidian)] flex items-center justify-center select-none transition-all duration-75 ease-linear',
        disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer',
        dragging
          ? 'border-[var(--spa-emerald)] bg-[var(--spa-emerald)]/15 shadow-[0_0_20px_rgba(16,185,129,0.28)]'
          : imgErrorUrl
          ? 'border-[var(--spa-danger)]/70 bg-rose-950/35'
          : hasImage
          ? borderClassName || 'border-[var(--spa-emerald)]/60 hover:border-[var(--spa-cyan)]'
          : 'border-dashed border-[var(--spa-border-bright)] hover:border-[var(--spa-cyan)]/75 hover:bg-[var(--spa-surface-smoked-hover)]',
        className
      )}
    >
      <input
        ref={inputRef}
        type="file"
        accept={enableAlphaCutout ? ACCEPT_PORTRAIT_ALPHA : ACCEPT_PORTRAIT}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void handleFile(file);
          }
        }}
      />

      {hasImage && imgErrorUrl ? (
        <div className="w-full h-full p-1.5 flex flex-col items-center justify-center text-center gap-1 text-rose-300">
          <ImageOff className={compact ? 'size-3.5 shrink-0' : 'size-5 shrink-0'} />
          <span
            className={cn(
              'font-mono font-bold uppercase leading-tight text-rose-200',
              compact ? 'text-[8px]' : 'text-[9px]'
            )}
          >
            {compact ? 'Error' : 'Load Failed'}
          </span>
          {!compact && (
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={(e) => {
                e.stopPropagation();
                setImgErrorUrl(null);
                setRetryNonce((n) => n + 1);
              }}
              className="mt-0.5 h-5 px-1.5 rounded-none bg-rose-500/20 hover:bg-rose-500/35 border-rose-400/50 text-rose-100 font-mono text-[8px] uppercase cursor-pointer"
            >
              <RefreshCw className="size-2.5" />
              <span>Retry</span>
            </Button>
          )}
        </div>
      ) : hasImage ? (
        <img
          src={withMediaRetryParam(resolvedUrl, retryNonce)}
          alt={alt}
          onError={() => setImgErrorUrl(resolvedUrl || imagePath)}
          style={buildSpriteTransformStyle(framing)}
          className="w-full h-full object-cover object-top pointer-events-none"
          draggable={false}
        />
      ) : (
        <div className="w-full h-full p-1.5 flex flex-col items-center justify-center text-center gap-1 text-slate-400 group-hover:text-[var(--spa-cyan)] transition-colors">
          <UploadCloud className={compact ? 'size-3.5 shrink-0' : 'size-5 shrink-0'} />
          <span
            className={cn(
              'font-display font-bold uppercase tracking-wider leading-tight',
              compact ? 'text-[8px]' : 'text-[10px]'
            )}
          >
            {emptyLabel}
          </span>
          {!compact && emptySublabel && (
            <span className="font-mono text-[8px] uppercase text-slate-500 group-hover:text-slate-300">
              {emptySublabel}
            </span>
          )}
        </div>
      )}

      {/* Hover / Drag Replace Overlay (only when image is present or dragging over) */}
      {!uploading && (dragging || hasImage) && (
        <div
          className={cn(
            'pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center gap-1 bg-black/65 transition-opacity duration-100',
            dragging ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'
          )}
        >
          <UploadCloud
            className={cn(
              compact ? 'size-3.5' : 'size-5',
              dragging ? 'text-[var(--spa-emerald)]' : 'text-[var(--spa-cyan)]'
            )}
          />
          <span
            className={cn(
              'font-mono font-bold uppercase tracking-wider px-1 leading-tight',
              compact ? 'text-[7px]' : 'text-[9px]',
              dragging ? 'text-[var(--spa-emerald)]' : 'text-white'
            )}
          >
            {dragging ? 'Drop Image' : compact ? 'Replace' : 'Click / Drop Replace'}
          </span>
        </div>
      )}

      {/* Re-Cutout Existing Portrait Trigger */}
      {hasImage && enableAlphaCutout && !uploading && !disabled && (
        <button
          type="button"
          title="Edit alpha / remove background on existing portrait"
          aria-label={`Edit alpha cutout for ${alt}`}
          onClick={(e) => {
            e.stopPropagation();
            setPendingFile(null);
            setCutoutOpen(true);
          }}
          className="absolute top-1 right-1 z-10 size-6 inline-flex items-center justify-center rounded-none border border-cyan-400/60 bg-[#040814]/85 text-cyan-300 hover:bg-cyan-400 hover:text-[#040814] opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity cursor-pointer"
        >
          <Scissors className="size-3" />
        </button>
      )}

      {/* Upload Progress Overlay */}
      {uploading && (
        <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center gap-1.5 p-2">
          <span className="font-mono text-[10px] font-bold text-[var(--spa-emerald)] tabular-nums">
            {progressPct > 0 ? `${progressPct}%` : '...'}
          </span>
          <div className="w-full h-1 bg-white/15 overflow-hidden">
            <div
              className="h-full bg-[var(--spa-emerald)] transition-all duration-75"
              style={{ width: `${Math.max(10, progressPct)}%` }}
            />
          </div>
        </div>
      )}
    </div>

    {enableAlphaCutout && cutoutOpen && (
      <AlphaCutoutDialog
        open={cutoutOpen}
        onOpenChange={(nextOpen) => {
          setCutoutOpen(nextOpen);
          if (!nextOpen) setPendingFile(null);
        }}
        title={`Alpha Cutout — ${alt}`}
        initialFile={pendingFile}
        sourceUrl={pendingFile ? null : resolvedUrl || null}
        defaultMode={defaultCutoutMode}
        defaultAspect={defaultCutoutAspect}
        maxDim={maxCutoutDim}
        onConfirm={uploadFinalPortrait}
      />
    )}
    </>
  );
};
