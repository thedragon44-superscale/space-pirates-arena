// src/components/admin/campaign/AssetDropzone.tsx
// Admin-only drag-and-drop & click-to-browse batch media uploader scoped to a NarrativeAssetCategory.
import React, { useRef, useState } from 'react';
import { Check, Tag, UploadCloud, X } from 'lucide-react';
import {
  NarrativeAsset,
  NarrativeAssetCategory,
  adminUploadNarrativeAsset,
} from '../../../services/campaignAdminService';
import { formatCompactBytes, optimizeImageForUpload } from '../../../utils/imageOptimize';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';

export interface AssetDropzoneProps {
  category: NarrativeAssetCategory;
  defaultTags?: string[];
  compact?: boolean;
  onUploaded: (assets: NarrativeAsset[]) => void;
}

const CATEGORY_SPEC: Record<
  NarrativeAssetCategory,
  { accept: string; hint: string; title: string }
> = {
  portrait: {
    accept: '.png,.webp,image/png,image/webp',
    hint: '.png, .webp (max 12 MB)',
    title: 'Portrait Sprites',
  },
  backdrop: {
    accept: '.png,.webp,.jpg,.jpeg,image/png,image/webp,image/jpeg',
    hint: '.png, .webp, .jpg (max 12 MB)',
    title: 'Cutscene Backdrops',
  },
  voice: {
    accept: '.ogg,.opus,.wav,.mp3,audio/ogg,audio/opus,audio/wav,audio/mpeg',
    hint: '.ogg, .opus, .wav, .mp3 (max 25 MB · batch drop supported)',
    title: 'Voice Clips',
  },
  music: {
    accept: '.ogg,.opus,.mp3,audio/ogg,audio/opus,audio/mpeg',
    hint: '.ogg, .opus, .mp3 (max 25 MB)',
    title: 'Music Tracks',
  },
};

interface UploadItemState {
  id: string;
  filename: string;
  progress: number;
  status: 'uploading' | 'done' | 'error';
  sizeNote?: string;
  error?: string;
}

function cleanLabelFromFilename(filename: string): string {
  const stem = filename.replace(/\.[^.]+$/, '');
  return stem
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

export const AssetDropzone: React.FC<AssetDropzoneProps> = ({
  category,
  defaultTags = [],
  compact = false,
  onUploaded,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState<boolean>(false);
  const [tagsInput, setTagsInput] = useState<string>(defaultTags.join(', '));
  const [labelOverride, setLabelOverride] = useState<string>('');
  const [showMeta, setShowMeta] = useState<boolean>(!compact);
  const [autoOptimize, setAutoOptimize] = useState<boolean>(true);
  const [queue, setQueue] = useState<UploadItemState[]>([]);
  const [busy, setBusy] = useState<boolean>(false);

  const spec = CATEGORY_SPEC[category];
  const isImageCategory = category === 'portrait' || category === 'backdrop';

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const tags = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const batch: UploadItemState[] = files.map((f, i) => ({
      id: `${Date.now()}_${i}_${f.name}`,
      filename: f.name,
      progress: 0,
      status: 'uploading',
    }));
    setQueue(batch);
    setBusy(true);

    const created: NarrativeAsset[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const itemId = batch[i].id;
      const label =
        files.length === 1 && labelOverride.trim()
          ? labelOverride.trim()
          : cleanLabelFromFilename(f.name);

      try {
        let uploadFile = f;
        let sizeNote: string | undefined;
        if (autoOptimize && isImageCategory) {
          const opt = await optimizeImageForUpload(f, category);
          uploadFile = opt.file;
          if (opt.optimized) {
            sizeNote = `${formatCompactBytes(opt.originalBytes)} → ${formatCompactBytes(opt.finalBytes)}`;
            setQueue((prev) =>
              prev.map((q) =>
                q.id === itemId ? { ...q, filename: opt.file.name, sizeNote } : q
              )
            );
          }
        }

        const asset = await adminUploadNarrativeAsset({
          file: uploadFile,
          category,
          label,
          tags,
          onProgress: (pct) => {
            setQueue((prev) =>
              prev.map((q) => (q.id === itemId ? { ...q, progress: pct } : q))
            );
          },
        });
        created.push(asset);
        setQueue((prev) =>
          prev.map((q) =>
            q.id === itemId ? { ...q, progress: 100, status: 'done', sizeNote } : q
          )
        );
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Upload failed';
        setQueue((prev) =>
          prev.map((q) => (q.id === itemId ? { ...q, status: 'error', error: msg } : q))
        );
      }
    }

    setBusy(false);
    if (created.length > 0) {
      setLabelOverride('');
      onUploaded(created);
    }
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  return (
    <div className={cn('flex flex-col', compact ? 'gap-1.5' : 'gap-2')}>
      <div
        onDragOver={(e) => {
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
          if (e.dataTransfer?.files?.length) {
            void handleFiles(e.dataTransfer.files);
          }
        }}
        onClick={() => inputRef.current?.click()}
        className={cn(
          'rounded-none border-dashed transition-colors cursor-pointer',
          compact
            ? 'border px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-left'
            : 'border-2 px-4 py-3 flex flex-col items-center justify-center text-center gap-1',
          dragging
            ? 'bg-emerald-500/15 border-emerald-400 shadow-[0_0_20px_rgba(52,211,153,0.2)]'
            : 'bg-[#040814]/88 border-white/15 hover:border-cyan-400/55 hover:bg-[#081024]/90'
        )}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={spec.accept}
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              void handleFiles(e.target.files);
            }
          }}
        />

        {compact ? (
          <>
            <div className="flex items-center gap-2 min-w-0">
              <UploadCloud
                className={cn('size-4 shrink-0', dragging ? 'text-emerald-300' : 'text-cyan-300')}
              />
              <span className="font-display text-[11px] font-bold uppercase tracking-wider text-cyan-200 truncate">
                {busy
                  ? `Uploading ${spec.title}...`
                  : dragging
                  ? `Drop to Upload ${spec.title}`
                  : `Drop ${spec.title} or Click to Browse`}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0 ml-auto">
              <span className="text-[10px] font-mono text-slate-400 hidden sm:inline">
                {spec.hint}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowMeta((v) => !v);
                }}
                aria-expanded={showMeta}
                title="Toggle optional label and tags fields"
                className={cn(
                  'inline-flex items-center gap-1 h-5 px-1.5 rounded-none border text-[9px] font-mono uppercase transition-colors cursor-pointer',
                  showMeta
                    ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                    : 'bg-white/[0.04] hover:bg-white/[0.1] border-white/12 text-slate-400 hover:text-slate-200'
                )}
              >
                <Tag className="size-2.5" />
                <span>{showMeta ? 'Hide Meta' : 'Label / Tags'}</span>
              </button>
            </div>
          </>
        ) : (
          <>
            <UploadCloud className={cn('size-4', dragging ? 'text-emerald-300' : 'text-cyan-300')} />
            <div className="font-display text-xs font-bold uppercase tracking-wider text-cyan-200">
              {busy
                ? `Uploading ${spec.title}...`
                : dragging
                ? `Release to Upload ${spec.title}`
                : `Drop ${spec.title} Here or Click to Browse`}
            </div>
            <div className="text-[10px] font-mono text-slate-400">{spec.hint}</div>
          </>
        )}
      </div>

      {/* Optional Label & Tags Metadata Row */}
      {showMeta && (
        <div className="flex flex-wrap items-center gap-1.5">
          <Input
            type="text"
            value={labelOverride}
            onChange={(e) => setLabelOverride(e.target.value)}
            placeholder="Optional label (auto-fills from filename)"
            aria-label="Optional upload label"
            className="h-6 px-2 flex-1 min-w-[160px] bg-[#040814]/95 border-white/12 focus-visible:border-cyan-400/70 text-[10px] text-slate-200"
          />
          <Input
            type="text"
            value={tagsInput}
            onChange={(e) => setTagsInput(e.target.value)}
            placeholder="Optional tags (comma-separated)"
            aria-label="Optional upload tags"
            className="h-6 px-2 flex-1 min-w-[160px] bg-[#040814]/95 border-white/12 focus-visible:border-cyan-400/70 text-[10px] font-mono text-slate-200"
          />
          {isImageCategory && (
            <button
              type="button"
              onClick={() => setAutoOptimize((v) => !v)}
              title="Automatically resize & compress images to WebP before upload for faster loading"
              className={cn(
                'h-6 px-2 rounded-none border text-[9px] font-mono uppercase shrink-0 transition-colors cursor-pointer',
                autoOptimize
                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                  : 'bg-white/[0.04] border-white/15 text-slate-400 hover:text-slate-200'
              )}
            >
              {autoOptimize ? 'Auto-WebP: ON' : 'Original PNG'}
            </button>
          )}
        </div>
      )}

      {/* Batch Upload Progress List */}
      {queue.length > 0 && (
        <ScrollArea className={cn('pr-1', compact ? 'max-h-24' : 'max-h-32')}>
          <div className="flex flex-col gap-1">
            {queue.map((item) => (
              <div
                key={item.id}
                className="px-2 py-1 rounded-none bg-[#050a18] border border-white/12 flex flex-col gap-1"
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-slate-200 truncate">{item.filename}</span>
                    {item.sizeNote && (
                      <span className="text-[9px] text-cyan-300 shrink-0 tabular-nums">
                        ({item.sizeNote})
                      </span>
                    )}
                  </div>
                  {item.status === 'done' ? (
                    <span className="inline-flex items-center gap-1 text-emerald-300 font-bold shrink-0">
                      <Check className="size-3" />
                      <span>Uploaded</span>
                    </span>
                  ) : item.status === 'error' ? (
                    <span
                      className="inline-flex items-center gap-1 text-rose-300 truncate max-w-[220px]"
                      title={item.error}
                    >
                      <X className="size-3 shrink-0" />
                      <span className="truncate">{item.error}</span>
                    </span>
                  ) : (
                    <span className="text-cyan-300 tabular-nums shrink-0">{item.progress}%</span>
                  )}
                </div>
                {item.status === 'uploading' && (
                  <div className="h-1 w-full rounded-none bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-emerald-400 transition-all"
                      style={{ width: `${item.progress}%` }}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        </ScrollArea>
      )}
    </div>
  );
};
