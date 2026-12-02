// src/components/admin/campaign/MediaPickerModal.tsx
// Admin-only Media Picker Modal with category filter tabs, search, visual image grid
// (thumbnails + dimensions + file size), inline HTML5 audio auditioning with progress scrubbers,
// integrated batch <AssetDropzone />, reference-conflict delete guard, and one-click assignment.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  NarrativeAsset,
  NarrativeAssetCategory,
  NarrativeAssetReference,
  adminDeleteNarrativeAsset,
  adminListNarrativeAssets,
} from '../../../services/campaignAdminService';
import { resolveNarrativeMediaUrl } from '../../../utils/mediaUrl';
import { IconCheck, IconClose, IconRefresh, IconTrash } from '../../common/TacticalIcons';
import { AssetDropzone } from './AssetDropzone';

export interface MediaPickerModalProps {
  open: boolean;
  initialCategory: NarrativeAssetCategory;
  title?: string;
  currentValue?: string;
  onSelect: (asset: NarrativeAsset) => void;
  onClose: () => void;
}

const TABS: Array<{ id: NarrativeAssetCategory; label: string }> = [
  { id: 'backdrop', label: 'Backdrops' },
  { id: 'portrait', label: 'Portraits' },
  { id: 'voice', label: 'Voice Clips' },
  { id: 'music', label: 'Music' },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDurationMs(ms: number | null | undefined): string {
  if (!ms || ms <= 0) return '—';
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs.toFixed(1)}`;
}

export const MediaPickerModal: React.FC<MediaPickerModalProps> = ({
  open,
  initialCategory,
  title,
  currentValue,
  onSelect,
  onClose,
}) => {
  const [category, setCategory] = useState<NarrativeAssetCategory>(initialCategory);
  const [query, setQuery] = useState<string>('');
  const [assets, setAssets] = useState<NarrativeAsset[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [showUpload, setShowUpload] = useState<boolean>(false);
  const [dimsById, setDimsById] = useState<Record<number, string>>({});

  // Conflict confirmation state when deleting a referenced asset
  const [deleteConflict, setDeleteConflict] = useState<{
    asset: NarrativeAsset;
    message: string;
    references: NarrativeAssetReference[];
  } | null>(null);

  // Shared HTML5 <audio> audition state (uses Go server Accept-Ranges for smooth seeking)
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playingId, setPlayingId] = useState<number | null>(null);
  const [audioCurrentSec, setAudioCurrentSec] = useState<number>(0);
  const [audioDurationSec, setAudioDurationSec] = useState<number>(0);

  useEffect(() => {
    if (open) {
      setCategory(initialCategory);
      setQuery('');
      setDeleteConflict(null);
    } else if (audioRef.current) {
      audioRef.current.pause();
      setPlayingId(null);
    }
  }, [open, initialCategory]);

  const loadAssets = useCallback(async () => {
    if (!open) return;
    setLoading(true);
    setError(null);
    try {
      const list = await adminListNarrativeAssets(category, query);
      setAssets(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load narrative assets');
    } finally {
      setLoading(false);
    }
  }, [open, category, query]);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => {
      void loadAssets();
    }, 120);
    return () => window.clearTimeout(t);
  }, [open, loadAssets]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const stopAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setPlayingId(null);
    setAudioCurrentSec(0);
    setAudioDurationSec(0);
  }, []);

  const togglePlayAudio = (asset: NarrativeAsset) => {
    if (!audioRef.current) {
      const a = new Audio();
      a.preload = 'metadata';
      a.ontimeupdate = () => setAudioCurrentSec(a.currentTime || 0);
      a.onloadedmetadata = () => setAudioDurationSec(isFinite(a.duration) ? a.duration : 0);
      a.onended = () => {
        setPlayingId(null);
        setAudioCurrentSec(0);
      };
      audioRef.current = a;
    }
    const audio = audioRef.current;
    if (playingId === asset.id) {
      audio.pause();
      setPlayingId(null);
      return;
    }
    const url = resolveNarrativeMediaUrl(asset.filePath);
    if (audio.src !== url) {
      audio.src = url;
      setAudioCurrentSec(0);
      setAudioDurationSec(asset.durationMs ? asset.durationMs / 1000 : 0);
    }
    setPlayingId(asset.id);
    void audio.play().catch((err) => {
      setError(`Audio playback failed: ${err instanceof Error ? err.message : String(err)}`);
      setPlayingId(null);
    });
  };

  const handleSeek = (asset: NarrativeAsset, nextSec: number) => {
    if (playingId !== asset.id || !audioRef.current) return;
    audioRef.current.currentTime = nextSec;
    setAudioCurrentSec(nextSec);
  };

  const handleDelete = async (asset: NarrativeAsset, force = false) => {
    setError(null);
    try {
      const res = await adminDeleteNarrativeAsset(asset.id, force);
      if (res.conflict) {
        setDeleteConflict({
          asset,
          message: res.message || 'Asset is referenced by existing narrative records.',
          references: res.references || [],
        });
        return;
      }
      if (playingId === asset.id) stopAudio();
      setDeleteConflict(null);
      await loadAssets();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to delete asset');
    }
  };

  if (!open) return null;

  const isImageCategory = category === 'backdrop' || category === 'portrait';

  return createPortal(
    <div
      onClick={() => {
        stopAudio();
        onClose();
      }}
      className="fixed inset-0 z-[95] bg-[#03060f]/82 backdrop-blur-md flex items-center justify-center p-4 select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[88vh] glass-panel-elevated tactical-corners rounded-2xl border-2 border-cyan-400/45 flex flex-col overflow-hidden shadow-2xl animate-menu-in"
      >
        {/* Header */}
        <header className="shrink-0 px-5 py-3.5 bg-[#070b18]/95 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-cyan-300">
              Narrative Media Registry
            </div>
            <h3 className="font-display text-lg font-bold uppercase tracking-wider text-white">
              {title || 'Select or Upload Media Asset'}
            </h3>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowUpload((v) => !v)}
              className={`px-3 py-1.5 rounded-lg border text-xs font-display font-bold uppercase tracking-wider cursor-pointer transition ${
                showUpload
                  ? 'bg-emerald-400 border-emerald-300 text-slate-950'
                  : 'bg-emerald-500/18 hover:bg-emerald-500/28 border-emerald-400/50 text-emerald-200'
              }`}
            >
              {showUpload ? 'Hide Uploader' : '+ Upload New'}
            </button>
            <button
              type="button"
              onClick={() => void loadAssets()}
              className="p-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-300 cursor-pointer"
              title="Refresh assets"
            >
              <IconRefresh size={13} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={() => {
                stopAudio();
                onClose();
              }}
              className="p-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-300 cursor-pointer"
              title="Close [Esc]"
            >
              <IconClose size={14} />
            </button>
          </div>
        </header>

        {/* Filter Tabs & Search Bar */}
        <div className="shrink-0 px-5 py-3 bg-[#060a16]/90 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {TABS.map((t) => {
              const active = category === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    stopAudio();
                    setCategory(t.id);
                    setDeleteConflict(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg font-display text-xs font-bold uppercase tracking-wider border transition cursor-pointer ${
                    active
                      ? 'bg-cyan-400/20 border-cyan-400/75 text-cyan-200'
                      : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search label, slug, or tags..."
            className="h-8 w-full sm:w-72 px-3 rounded-lg bg-[#040814] border border-white/15 focus:border-cyan-400/65 focus:outline-none text-xs text-slate-100"
          />
        </div>

        {/* Collapsible Batch Upload Dropzone */}
        {showUpload && (
          <div className="shrink-0 px-5 py-3 bg-[#080f20]/90 border-b border-white/[0.08]">
            <AssetDropzone
              category={category}
              compact
              onUploaded={() => {
                void loadAssets();
              }}
            />
          </div>
        )}

        {/* Reference Conflict Warning Banner */}
        {deleteConflict && (
          <div className="shrink-0 mx-5 mt-3 p-3.5 rounded-xl bg-amber-500/14 border border-amber-400/55 flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-mono font-bold text-amber-200">
                ⚠ {deleteConflict.message}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleDelete(deleteConflict.asset, true)}
                  className="px-3 py-1 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-[10px] font-mono font-bold uppercase cursor-pointer"
                >
                  Force Delete
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteConflict(null)}
                  className="px-2.5 py-1 rounded-lg bg-white/10 text-slate-200 text-[10px] font-mono uppercase cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-amber-100/90">
              {deleteConflict.references.map((r, idx) => (
                <span key={idx} className="px-2 py-0.5 rounded bg-black/40 border border-amber-400/30">
                  {r.table} #{r.id}: {r.label}
                </span>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div className="shrink-0 mx-5 mt-3 p-2.5 rounded-xl bg-rose-500/15 border border-rose-400/45 text-rose-200 text-xs font-mono">
            {error}
          </div>
        )}

        {/* Main Asset Grid / Audio List */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 casino-scroll">
          {loading && assets.length === 0 ? (
            <div className="py-14 text-center text-xs font-mono text-slate-400">
              Loading {category} registry...
            </div>
          ) : assets.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-center">
              <div className="text-xs font-mono text-slate-400">
                No {category} assets found{query ? ` matching "${query}"` : ''}.
              </div>
              <button
                type="button"
                onClick={() => setShowUpload(true)}
                className="px-4 py-2 rounded-xl bg-emerald-400 text-slate-950 font-display text-xs font-extrabold uppercase tracking-wider cursor-pointer"
              >
                Upload {category} Assets
              </button>
            </div>
          ) : isImageCategory ? (
            /* VISUAL IMAGE GRID (Backdrops & Portraits) */
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
              {assets.map((asset) => {
                const selected = currentValue === asset.filePath;
                const url = resolveNarrativeMediaUrl(asset.filePath);
                return (
                  <div
                    key={asset.id}
                    className={`group rounded-xl overflow-hidden border-2 bg-[#050a18] flex flex-col transition ${
                      selected
                        ? 'border-emerald-400 shadow-[0_0_20px_rgba(52,211,153,0.22)]'
                        : 'border-white/10 hover:border-cyan-400/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        stopAudio();
                        onSelect(asset);
                        onClose();
                      }}
                      className={`relative w-full overflow-hidden bg-black/50 cursor-pointer ${
                        category === 'backdrop' ? 'aspect-video' : 'aspect-[5/6]'
                      }`}
                    >
                      <img
                        src={url}
                        alt={asset.label}
                        onLoad={(e) => {
                          const img = e.currentTarget;
                          if (img.naturalWidth > 0) {
                            setDimsById((prev) => ({
                              ...prev,
                              [asset.id]: `${img.naturalWidth}×${img.naturalHeight}`,
                            }));
                          }
                        }}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      {selected && (
                        <span className="absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500 text-slate-950 text-[9px] font-mono font-bold uppercase">
                          <IconCheck size={10} /> Assigned
                        </span>
                      )}
                    </button>

                    <div className="p-2.5 flex flex-col gap-1.5">
                      <div className="font-display text-xs font-bold uppercase text-white truncate">
                        {asset.label}
                      </div>
                      <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                        <span>{dimsById[asset.id] || asset.mimeType.replace('image/', '')}</span>
                        <span>{formatBytes(asset.fileSizeBytes)}</span>
                      </div>
                      {asset.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {asset.tags.slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className="px-1.5 py-0.25 rounded bg-white/5 text-[9px] font-mono text-cyan-300"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="pt-1.5 border-t border-white/[0.07] flex items-center justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            stopAudio();
                            onSelect(asset);
                            onClose();
                          }}
                          className="flex-1 py-1 rounded-lg bg-cyan-400/20 hover:bg-cyan-400/35 border border-cyan-400/45 text-cyan-100 text-[10px] font-display font-bold uppercase cursor-pointer"
                        >
                          Assign
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(asset)}
                          title="Delete asset"
                          className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-300 cursor-pointer"
                        >
                          <IconTrash size={11} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* AUDIO LIST (Voice Clips & Music) */
            <div className="flex flex-col gap-2.5">
              {assets.map((asset) => {
                const selected = currentValue === asset.filePath;
                const isPlaying = playingId === asset.id;
                const durSec =
                  isPlaying && audioDurationSec > 0
                    ? audioDurationSec
                    : asset.durationMs
                    ? asset.durationMs / 1000
                    : 0;

                return (
                  <div
                    key={asset.id}
                    className={`p-3 rounded-xl border-2 bg-[#050a18] flex flex-col sm:flex-row sm:items-center gap-3 transition ${
                      selected
                        ? 'border-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.18)]'
                        : 'border-white/10 hover:border-cyan-400/45'
                    }`}
                  >
                    {/* Play / Pause Button */}
                    <button
                      type="button"
                      onClick={() => togglePlayAudio(asset)}
                      className={`w-10 h-10 rounded-xl border flex items-center justify-center font-mono text-sm font-bold shrink-0 cursor-pointer transition ${
                        isPlaying
                          ? 'bg-emerald-400 border-emerald-300 text-slate-950'
                          : 'bg-cyan-500/15 hover:bg-cyan-500/28 border-cyan-400/45 text-cyan-200'
                      }`}
                      title={isPlaying ? 'Pause' : 'Play'}
                    >
                      {isPlaying ? '❚❚' : '▶'}
                    </button>

                    {/* Label + Scrubber + Meta */}
                    <div className="flex-1 min-w-0 flex flex-col gap-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-display text-sm font-bold uppercase text-white truncate">
                            {asset.label}
                          </span>
                          <span className="text-[10px] font-mono text-cyan-300">
                            {formatDurationMs(
                              isPlaying && audioDurationSec > 0
                                ? Math.round(audioDurationSec * 1000)
                                : asset.durationMs
                            )}
                          </span>
                          <span className="text-[10px] font-mono text-slate-500">
                            {formatBytes(asset.fileSizeBytes)}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-slate-500 truncate max-w-[260px]">
                          {asset.filePath}
                        </span>
                      </div>

                      {/* Audio Progress Scrubber */}
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono text-slate-400 w-9">
                          {isPlaying ? formatDurationMs(Math.round(audioCurrentSec * 1000)) : '0:00.0'}
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={Math.max(0.1, durSec || 1)}
                          step={0.05}
                          value={isPlaying ? Math.min(audioCurrentSec, durSec || 1) : 0}
                          disabled={!isPlaying}
                          onChange={(e) => handleSeek(asset, Number(e.target.value))}
                          className="flex-1 accent-emerald-400 h-1.5 cursor-pointer disabled:opacity-40"
                        />
                      </div>

                      {asset.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {asset.tags.map((tag) => (
                            <span
                              key={tag}
                              className="px-1.5 py-0.25 rounded bg-white/5 text-[9px] font-mono text-purple-300"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Assign & Delete Actions */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          stopAudio();
                          onSelect(asset);
                          onClose();
                        }}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display text-xs font-extrabold uppercase tracking-wider cursor-pointer"
                      >
                        {selected ? 'Assigned' : 'Assign'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(asset)}
                        title="Delete audio asset"
                        className="p-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-300 cursor-pointer"
                      >
                        <IconTrash size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
