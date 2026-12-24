// src/components/admin/campaign/AssetDropzone.tsx
// Toonami Broadcast Deck batch media uploader scoped to a NarrativeAssetCategory.
// Flicker-free dragDepthRef, keyboard-focusable, WebP savings badge, and batch queue CLEAR.
import React, { useEffect, useRef, useState } from 'react';
import { Check, Tag, UploadCloud, X } from 'lucide-react';
import {
  NarrativeAsset,
  NarrativeAssetCategory,
  adminUploadNarrativeAsset,
} from '../../../services/campaignAdminService';
import { type CutoutMode, processAssetAlpha } from '../../../utils/assetAlphaProcessor';
import { formatCompactBytes, optimizeImageForUpload } from '../../../utils/imageOptimize';
import { loadRemoteBgmTracks } from '../../../audio/bgmCatalog';
import { cn } from '@/lib/utils';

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
  sfx: {
    accept: '.ogg,.opus,.wav,.mp3,audio/ogg,audio/opus,audio/wav,audio/mpeg',
    hint: '.ogg, .opus, .wav, .mp3 (max 4 MB · batch drop supported)',
    title: 'Sound Effects (SFX)',
  },
};

interface UploadItemState {
  id: string;
  filename: string;
  progress: number;
  status: 'uploading' | 'done' | 'error';
  stageNote?: string;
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
  const dragDepthRef = useRef<number>(0);
  const busyRef = useRef<boolean>(false);
  const defaultTagsKey = defaultTags.join(', ');
  const [dragging, setDragging] = useState<boolean>(false);
  const [tagsInput, setTagsInput] = useState<string>(defaultTagsKey);
  const [labelOverride, setLabelOverride] = useState<string>('');
  const [showMeta, setShowMeta] = useState<boolean>(!compact);
  const [autoOptimize, setAutoOptimize] = useState<boolean>(true);
  const [cutoutMode, setCutoutMode] = useState<CutoutMode>('none');
  const [queue, setQueue] = useState<UploadItemState[]>([]);
  const [busy, setBusy] = useState<boolean>(false);

  useEffect(() => {
    setTagsInput(defaultTagsKey);
  }, [defaultTagsKey]);

  useEffect(() => {
    if (category !== 'portrait') {
      setCutoutMode('none');
    }
  }, [category]);

  const spec = CATEGORY_SPEC[category];
  const isImageCategory = category === 'portrait' || category === 'backdrop';
  const effectiveAccept =
    category === 'portrait' && cutoutMode !== 'none'
      ? '.png,.webp,.jpg,.jpeg,image/png,image/webp,image/jpeg'
      : spec.accept;
  const effectiveHint =
    category === 'portrait' && cutoutMode !== 'none'
      ? '.png, .webp, .jpg (alpha cutout → RGBA WebP, max 12 MB)'
      : spec.hint;

  const handleFiles = async (fileList: FileList | File[]) => {
    if (busyRef.current) return;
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
    busyRef.current = true;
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
        let thumbnailFile: File | undefined;
        let sizeNote: string | undefined;
        if (category === 'portrait' && cutoutMode !== 'none') {
          setQueue((prev) =>
            prev.map((q) =>
              q.id === itemId
                ? { ...q, stageNote: cutoutMode === 'ai' ? 'AI 0%' : 'KEYING...' }
                : q
            )
          );
          const processed = await processAssetAlpha(f, {
            mode: cutoutMode,
            aspectPreset: 'portrait_3_4',
            maxDim: 1024,
            filename: f.name,
            generateThumbnail: true,
            onProgress: (_stage, pct) => {
              setQueue((prev) =>
                prev.map((q) =>
                  q.id === itemId ? { ...q, stageNote: `AI ${pct}%` } : q
                )
              );
            },
          });
          uploadFile = processed.file;
          thumbnailFile = processed.thumbnail;
          sizeNote = `${formatCompactBytes(f.size)} → ${formatCompactBytes(processed.bytes)} (${
            cutoutMode === 'ai' ? 'AI' : 'KEY'
          })`;
          setQueue((prev) =>
            prev.map((q) =>
              q.id === itemId
                ? { ...q, filename: processed.file.name, stageNote: undefined, sizeNote }
                : q
            )
          );
        } else if (autoOptimize && isImageCategory) {
          const opt = await optimizeImageForUpload(f, category);
          uploadFile = opt.file;
          thumbnailFile = opt.thumbnail;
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
          thumbnail: thumbnailFile,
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

    busyRef.current = false;
    setBusy(false);
    if (created.length > 0) {
      setLabelOverride('');
      if (category === 'music') {
        void loadRemoteBgmTracks(true);
      }
      onUploaded(created);
    }
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  return (
    <div className={cn('flex flex-col', compact ? 'gap-1.5' : 'gap-2')}>
      <div
        role="button"
        tabIndex={0}
        aria-label={`Upload ${spec.title}`}
        onKeyDown={(e) => {
          if (busyRef.current) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragEnter={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (busyRef.current) return;
          dragDepthRef.current++;
          setDragging(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
          if (dragDepthRef.current === 0) setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          dragDepthRef.current = 0;
          setDragging(false);
          if (busyRef.current) return;
          if (e.dataTransfer?.files?.length) {
            void handleFiles(e.dataTransfer.files);
          }
        }}
        onClick={() => {
          if (!busyRef.current) inputRef.current?.click();
        }}
        className={cn(
          'rounded-none border-2 border-dashed spa-snap cursor-pointer outline-none focus-visible:border-[var(--spa-cyan)]',
          compact
            ? 'px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-left'
            : 'px-4 py-3.5 flex flex-col items-center justify-center text-center gap-1',
          dragging
            ? 'bg-[var(--spa-emerald-dim)] border-[var(--spa-emerald)]'
            : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-cyan)]'
        )}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          disabled={busy}
          accept={effectiveAccept}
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
                className={cn(
                  'size-4 shrink-0',
                  dragging ? 'text-[var(--spa-emerald)]' : 'text-[var(--spa-cyan)]'
                )}
              />
              <span className="font-display text-[11px] font-bold uppercase tracking-wider text-[var(--spa-cyan)] truncate">
                {busy
                  ? `Uploading ${spec.title}...`
                  : dragging
                  ? `Drop to Upload ${spec.title}`
                  : `Drop ${spec.title} or Click to Browse`}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0 ml-auto">
              <span className="text-[10px] font-mono text-[var(--spa-text-secondary)] hidden sm:inline">
                {effectiveHint}
              </span>
              {category === 'portrait' && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setCutoutMode((prev) =>
                      prev === 'none' ? 'solid_key' : prev === 'solid_key' ? 'ai' : 'none'
                    );
                  }}
                  title="Cycle batch background removal mode: OFF → Solid-BG Key → AI Cutout"
                  className={cn(
                    'h-6 px-2 rounded-none border-2 text-[9px] font-mono font-bold uppercase shrink-0 spa-snap cursor-pointer',
                    cutoutMode === 'none'
                      ? 'bg-[var(--spa-surface-bulkhead)] border-[var(--spa-border-dim)] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)]'
                      : cutoutMode === 'solid_key'
                      ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] text-[var(--spa-cyan)]'
                      : 'bg-[var(--spa-amber-dim)] border-[var(--spa-amber)] text-[var(--spa-amber-hot)]'
                  )}
                >
                  {cutoutMode === 'none'
                    ? 'CUTOUT: OFF'
                    : cutoutMode === 'solid_key'
                    ? 'CUTOUT: KEY'
                    : 'CUTOUT: AI'}
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowMeta((v) => !v);
                }}
                aria-expanded={showMeta}
                title="Toggle optional label and tags fields"
                className={cn(
                  'inline-flex items-center gap-1 h-6 px-2 rounded-none border-2 text-[9px] font-mono font-bold uppercase spa-snap cursor-pointer',
                  showMeta
                    ? 'bg-[var(--spa-cyan)] border-[var(--spa-cyan)] text-[#06070a]'
                    : 'bg-[var(--spa-surface-bulkhead)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)]'
                )}
              >
                <Tag className="size-2.5" />
                <span>{showMeta ? 'Hide Meta' : 'Label / Tags'}</span>
              </button>
            </div>
          </>
        ) : (
          <>
            <UploadCloud
              className={cn(
                'size-4',
                dragging ? 'text-[var(--spa-emerald)]' : 'text-[var(--spa-cyan)]'
              )}
            />
            <div className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-cyan)]">
              {busy
                ? `Uploading ${spec.title}...`
                : dragging
                ? `Release to Upload ${spec.title}`
                : `Drop ${spec.title} Here or Click to Browse`}
            </div>
            <div className="text-[10px] font-mono text-[var(--spa-text-secondary)]">{effectiveHint}</div>
          </>
        )}
      </div>

      {/* Optional Label & Tags Metadata Row */}
      {showMeta && (
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            type="text"
            value={labelOverride}
            onChange={(e) => setLabelOverride(e.target.value)}
            placeholder="Optional label (auto-fills from filename)"
            aria-label="Optional upload label"
            className="spa-input-deck h-7 px-2 flex-1 min-w-[160px] text-[10px] font-mono"
          />
          <input
            type="text"
            value={tagsInput}
            onChange={(e) => setTagsInput(e.target.value)}
            placeholder="Optional tags (comma-separated)"
            aria-label="Optional upload tags"
            className="spa-input-deck h-7 px-2 flex-1 min-w-[160px] text-[10px] font-mono"
          />
          {isImageCategory && (
            <button
              type="button"
              onClick={() => setAutoOptimize((v) => !v)}
              title="Automatically resize & compress images to WebP before upload"
              className={cn(
                'h-7 px-2.5 rounded-none border-2 text-[9px] font-mono font-bold uppercase shrink-0 spa-snap cursor-pointer',
                autoOptimize
                  ? 'bg-[var(--spa-emerald-dim)] border-[var(--spa-emerald)] text-[var(--spa-emerald)]'
                  : 'bg-[var(--spa-surface-bulkhead)] border-[var(--spa-border-dim)] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)]'
              )}
            >
              {autoOptimize ? 'AUTO-WEBP: ON' : 'ORIGINAL PNG'}
            </button>
          )}
          {category === 'portrait' && (
            <button
              type="button"
              onClick={() =>
                setCutoutMode((prev) =>
                  prev === 'none' ? 'solid_key' : prev === 'solid_key' ? 'ai' : 'none'
                )
              }
              title="Cycle batch background removal mode: OFF → Solid-BG Key → AI Cutout"
              className={cn(
                'h-7 px-2.5 rounded-none border-2 text-[9px] font-mono font-bold uppercase shrink-0 spa-snap cursor-pointer',
                cutoutMode === 'none'
                  ? 'bg-[var(--spa-surface-bulkhead)] border-[var(--spa-border-dim)] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)]'
                  : cutoutMode === 'solid_key'
                  ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] text-[var(--spa-cyan)]'
                  : 'bg-[var(--spa-amber-dim)] border-[var(--spa-amber)] text-[var(--spa-amber-hot)]'
              )}
            >
              {cutoutMode === 'none'
                ? 'BG CUTOUT: OFF'
                : cutoutMode === 'solid_key'
                ? 'BG CUTOUT: SOLID-KEY'
                : 'BG CUTOUT: AI'}
            </button>
          )}
        </div>
      )}

      {/* Batch Upload Progress List + CLEAR */}
      {queue.length > 0 && (
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between font-mono text-[9px] uppercase text-[var(--spa-text-muted)] px-0.5">
            <span>UPLOAD QUEUE ({queue.length})</span>
            {!busy && (
              <button
                type="button"
                onClick={() => setQueue([])}
                className="font-bold text-[var(--spa-text-secondary)] hover:text-[var(--spa-danger)] cursor-pointer"
              >
                [CLEAR]
              </button>
            )}
          </div>
          <div className={cn('overflow-y-auto flex flex-col gap-1', compact ? 'max-h-24' : 'max-h-32')}>
            {queue.map((item) => (
              <div
                key={item.id}
                className="px-2.5 py-1.5 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-border-dim)] flex flex-col gap-1"
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[var(--spa-text-primary)] truncate">{item.filename}</span>
                    {item.sizeNote && (
                      <span className="text-[9px] text-[var(--spa-cyan)] shrink-0 spa-tabular">
                        ({item.sizeNote})
                      </span>
                    )}
                  </div>
                  {item.status === 'done' ? (
                    <span className="inline-flex items-center gap-1 text-[var(--spa-emerald)] font-bold shrink-0">
                      <Check className="size-3" />
                      <span>UPLOADED</span>
                    </span>
                  ) : item.status === 'error' ? (
                    <span
                      className="inline-flex items-center gap-1 text-[var(--spa-danger)] truncate max-w-[220px]"
                      title={item.error}
                    >
                      <X className="size-3 shrink-0" />
                      <span className="truncate">{item.error}</span>
                    </span>
                  ) : (
                    <span className="text-[var(--spa-cyan)] spa-tabular shrink-0">
                      {item.stageNote ? item.stageNote : `${item.progress}%`}
                    </span>
                  )}
                </div>
                {item.status === 'uploading' && (
                  <div className="h-1.5 w-full bg-[var(--spa-surface-bulkhead)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--spa-emerald)] transition-all duration-75 ease-linear"
                      style={{ width: `${item.progress}%` }}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
