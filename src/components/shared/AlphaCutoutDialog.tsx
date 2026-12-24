// src/components/shared/AlphaCutoutDialog.tsx
// Modal wrapper hosting <SmartAssetDropzone /> on Base UI Portal (z-[100]) for
// compact upload frames (TacticalMediaSlot, PortraitUploadFrame) and existing-asset re-cutout.
import React, { useEffect, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  type AssetAspectPreset,
  type CutoutMode,
  SmartAssetDropzone,
} from './SmartAssetDropzone';

export interface AlphaCutoutDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  /** Newly dropped or selected local File. */
  initialFile?: File | null;
  /** Existing remote MinIO/S3 URL to fetch for re-cutout when no local file is provided. */
  sourceUrl?: string | null;
  sourceFilename?: string;
  defaultMode?: CutoutMode;
  defaultAspect?: AssetAspectPreset;
  maxDim?: number;
  confirmLabel?: string;
  onConfirm: (file: File, thumbnail?: File) => void | Promise<void>;
}

function filenameFromUrl(url: string, fallback = 'asset.webp'): string {
  try {
    const clean = url.split('?')[0];
    const seg = clean.substring(clean.lastIndexOf('/') + 1);
    return seg && seg.includes('.') ? seg : fallback;
  } catch {
    return fallback;
  }
}

export const AlphaCutoutDialog: React.FC<AlphaCutoutDialogProps> = ({
  open,
  onOpenChange,
  title = 'Alpha & Background Cutout Studio',
  description = 'Client-side background removal, edge defringe, and RGBA WebP framing before MinIO upload.',
  initialFile = null,
  sourceUrl = null,
  sourceFilename,
  defaultMode = 'solid_key',
  defaultAspect = 'portrait_3_4',
  maxDim = 1024,
  confirmLabel = 'Confirm & Upload WebP',
  onConfirm,
}) => {
  const [resolvedFile, setResolvedFile] = useState<File | null>(initialFile);
  const [loadingSource, setLoadingSource] = useState<boolean>(false);
  const [fetchWarning, setFetchWarning] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setLoadingSource(false);
      setFetchWarning(null);
      return;
    }

    if (initialFile) {
      setResolvedFile(initialFile);
      setFetchWarning(null);
      setLoadingSource(false);
      return;
    }

    if (!sourceUrl) {
      setResolvedFile(null);
      setFetchWarning(null);
      setLoadingSource(false);
      return;
    }

    let cancelled = false;
    setLoadingSource(true);
    setFetchWarning(null);

    void (async () => {
      try {
        const res = await fetch(sourceUrl, { mode: 'cors' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        if (cancelled) return;
        const name = sourceFilename || filenameFromUrl(sourceUrl);
        const file = new File([blob], name, {
          type: blob.type || 'image/webp',
          lastModified: Date.now(),
        });
        setResolvedFile(file);
      } catch {
        if (cancelled) return;
        setResolvedFile(null);
        setFetchWarning(
          'Could not fetch existing asset for pixel editing (CORS/network). Drop a local image below to replace it.'
        );
      } finally {
        if (!cancelled) setLoadingSource(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, initialFile, sourceUrl, sourceFilename]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl bg-[#040814] border border-white/15 p-4 gap-3">
        <DialogHeader>
          <DialogTitle className="font-mono text-sm tracking-wider text-cyan-300">
            {title}
          </DialogTitle>
          <DialogDescription className="font-mono text-[11px] text-slate-400">
            {description}
          </DialogDescription>
        </DialogHeader>

        {fetchWarning && (
          <div className="flex items-center gap-2 px-2.5 py-1.5 border border-amber-500/50 bg-amber-950/40 font-mono text-[10px] text-amber-200">
            <AlertTriangle className="size-3.5 shrink-0 text-amber-400" />
            <span>{fetchWarning}</span>
          </div>
        )}

        {loadingSource ? (
          <div className="h-[320px] flex flex-col items-center justify-center gap-2 border border-white/10 bg-slate-950/80 font-mono text-xs text-cyan-300">
            <Loader2 className="size-5 animate-spin" />
            <span>LOADING EXISTING ASSET...</span>
          </div>
        ) : (
          <SmartAssetDropzone
            label={title}
            currentImageUrl={sourceUrl}
            initialFile={resolvedFile}
            defaultMode={defaultMode}
            defaultAspect={defaultAspect}
            maxDim={maxDim}
            confirmLabel={confirmLabel}
            onCancel={() => onOpenChange(false)}
            onConfirmFile={async (file, _previewUrl, thumbnail) => {
              await onConfirm(file, thumbnail);
              onOpenChange(false);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};
