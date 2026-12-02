// src/components/admin/campaign/AssetDropzone.tsx
// Admin-only drag-and-drop & click-to-browse batch media uploader scoped to a NarrativeAssetCategory.
import React, { useRef, useState } from 'react';
import {
  NarrativeAsset,
  NarrativeAssetCategory,
  adminUploadNarrativeAsset,
} from '../../../services/campaignAdminService';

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
  const [queue, setQueue] = useState<UploadItemState[]>([]);
  const [busy, setBusy] = useState<boolean>(false);

  const spec = CATEGORY_SPEC[category];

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
        const asset = await adminUploadNarrativeAsset({
          file: f,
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
          prev.map((q) => (q.id === itemId ? { ...q, progress: 100, status: 'done' } : q))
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
    <div className="flex flex-col gap-2">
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
        className={`rounded-xl border-2 border-dashed transition cursor-pointer flex flex-col items-center justify-center text-center ${
          compact ? 'px-3 py-3' : 'px-5 py-5'
        } ${
          dragging
            ? 'bg-emerald-500/15 border-emerald-400 shadow-[0_0_24px_rgba(52,211,153,0.2)]'
            : 'bg-[#040814]/80 border-white/15 hover:border-cyan-400/55 hover:bg-[#081024]/85'
        }`}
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
        <div className="font-display text-xs font-bold uppercase tracking-wider text-cyan-200">
          {busy
            ? `Uploading ${spec.title}...`
            : dragging
            ? `Release to Upload ${spec.title}`
            : `Drop ${spec.title} Here or Click to Browse`}
        </div>
        <div className="text-[10px] font-mono text-slate-400 mt-0.5">{spec.hint}</div>
      </div>

      {/* Optional Label & Tags Metadata Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <input
          type="text"
          value={labelOverride}
          onChange={(e) => setLabelOverride(e.target.value)}
          placeholder="Optional label (auto-fills from filename on batch drop)"
          className="h-7 px-2.5 rounded-lg bg-[#040814]/90 border border-white/10 focus:border-cyan-400/60 focus:outline-none text-[11px] text-slate-200"
        />
        <input
          type="text"
          value={tagsInput}
          onChange={(e) => setTagsInput(e.target.value)}
          placeholder="Optional tags (comma-separated, e.g. vesper, boss, briefing)"
          className="h-7 px-2.5 rounded-lg bg-[#040814]/90 border border-white/10 focus:border-cyan-400/60 focus:outline-none text-[11px] font-mono text-slate-200"
        />
      </div>

      {/* Batch Upload Progress List */}
      {queue.length > 0 && (
        <div className="flex flex-col gap-1.5 max-h-36 overflow-y-auto pr-1">
          {queue.map((item) => (
            <div
              key={item.id}
              className="px-2.5 py-1.5 rounded-lg bg-[#050a18] border border-white/10 flex flex-col gap-1"
            >
              <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                <span className="text-slate-200 truncate">{item.filename}</span>
                {item.status === 'done' ? (
                  <span className="text-emerald-300 font-bold shrink-0">✓ Uploaded</span>
                ) : item.status === 'error' ? (
                  <span className="text-rose-300 truncate max-w-[220px]" title={item.error}>
                    ✕ {item.error}
                  </span>
                ) : (
                  <span className="text-cyan-300 shrink-0">{item.progress}%</span>
                )}
              </div>
              {item.status === 'uploading' && (
                <div className="h-1 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-400 to-cyan-400 transition-all"
                    style={{ width: `${item.progress}%` }}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
