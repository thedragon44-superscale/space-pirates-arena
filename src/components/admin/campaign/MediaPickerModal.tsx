// src/components/admin/campaign/MediaPickerModal.tsx
// Admin-only Media Picker Modal with category filter tabs, search, visual image grid
// (thumbnails + dimensions + file size), inline HTML5 audio auditioning with progress scrubbers,
// integrated batch <AssetDropzone />, reference-conflict delete guard, and one-click assignment.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ImageOff,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  NarrativeAsset,
  NarrativeAssetCategory,
  NarrativeAssetReference,
  adminDeleteNarrativeAsset,
  adminListNarrativeAssets,
} from '../../../services/campaignAdminService';
import { resolveNarrativeMediaUrl, withMediaRetryParam } from '../../../utils/mediaUrl';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Slider } from '@/components/ui/slider';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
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
  const [brokenById, setBrokenById] = useState<Record<number, string>>({});
  const [thumbFallbackById, setThumbFallbackById] = useState<Record<number, boolean>>({});
  const [retryNonceById, setRetryNonceById] = useState<Record<number, number>>({});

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

  const loadSeqRef = useRef<number>(0);

  const stopAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setPlayingId(null);
    setAudioCurrentSec(0);
    setAudioDurationSec(0);
  }, []);

  useEffect(() => {
    if (open) {
      setCategory(initialCategory);
      setQuery('');
      setDeleteConflict(null);
    } else {
      loadSeqRef.current++;
      stopAudio();
    }
  }, [open, initialCategory, stopAudio]);

  useEffect(() => {
    return () => {
      loadSeqRef.current++;
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.ontimeupdate = null;
        audio.onloadedmetadata = null;
        audio.onended = null;
        audio.removeAttribute('src');
        audio.load();
        audioRef.current = null;
      }
    };
  }, []);

  const loadAssets = useCallback(async () => {
    if (!open) return;
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const list = await adminListNarrativeAssets(category, query);
      if (loadSeqRef.current !== seq) return;
      setAssets(list);
      setBrokenById({});
    } catch (e) {
      if (loadSeqRef.current !== seq) return;
      setError(e instanceof Error ? e.message : 'Failed to load narrative assets');
    } finally {
      if (loadSeqRef.current === seq) {
        setLoading(false);
      }
    }
  }, [open, category, query]);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => {
      void loadAssets();
    }, 120);
    return () => {
      window.clearTimeout(t);
      loadSeqRef.current++;
    };
  }, [open, loadAssets]);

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

  const isImageCategory = category === 'backdrop' || category === 'portrait';

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          stopAudio();
          onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-5xl max-h-[88vh] flex flex-col border-[var(--spa-cyan)]/45 bg-[var(--spa-surface-bulkhead)] p-0 gap-0 overflow-hidden select-none">
        {/* Header */}
        <DialogHeader className="shrink-0 px-5 py-3.5 bg-[var(--spa-surface-well)] border-b border-[var(--spa-border-dim)] pr-12">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.2em] text-[var(--spa-cyan)]">
                Narrative Media Registry
              </DialogDescription>
              <DialogTitle className="font-display text-lg font-bold uppercase tracking-[0.1em] text-[var(--spa-text-primary)]">
                {title || 'Select or Upload Media Asset'}
              </DialogTitle>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant={showUpload ? 'default' : 'outline'}
                onClick={() => setShowUpload((v) => !v)}
                className={cn(
                  'h-8 rounded-none px-3 font-display text-xs font-bold uppercase tracking-wider transition-colors duration-75 ease-linear cursor-pointer',
                  showUpload
                    ? 'bg-[var(--spa-emerald)] hover:bg-[var(--spa-emerald)]/90 text-slate-950'
                    : 'bg-[var(--spa-emerald)]/18 hover:bg-[var(--spa-emerald)]/28 border-[var(--spa-emerald)]/50 text-[var(--spa-emerald)]'
                )}
              >
                <Plus className="size-3.5" />
                <span>{showUpload ? 'Hide Uploader' : 'Upload New'}</span>
              </Button>

              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="outline"
                      onClick={() => void loadAssets()}
                      aria-label="Refresh assets"
                      className="rounded-none bg-[var(--spa-surface-bulkhead)] hover:bg-[var(--spa-surface-smoked-hover)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] cursor-pointer"
                    />
                  }
                >
                  <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
                </TooltipTrigger>
                <TooltipContent side="bottom" className="font-mono text-[10px]">
                  Refresh Assets
                </TooltipContent>
              </Tooltip>
            </div>
          </div>
        </DialogHeader>

        {/* Filter Tabs & Search Bar */}
        <div className="shrink-0 px-5 py-2.5 bg-[var(--spa-bg-obsidian)]/75 border-b border-[var(--spa-border-dim)] flex flex-wrap items-center justify-between gap-3">
          <Tabs
            value={category}
            onValueChange={(val) => {
              stopAudio();
              setCategory(val as NarrativeAssetCategory);
              setDeleteConflict(null);
            }}
          >
            <TabsList className="h-8 rounded-none bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] p-0.5 gap-0.5">
              {TABS.map((t) => (
                <TabsTrigger
                  key={t.id}
                  value={t.id}
                  className="rounded-none px-3 font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] data-active:bg-[var(--spa-cyan)]/20 data-active:text-[var(--spa-cyan)] transition-colors duration-75 ease-linear cursor-pointer"
                >
                  {t.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>

          <div className="relative flex items-center w-full sm:w-72">
            <Search className="pointer-events-none absolute left-2.5 size-3.5 text-[var(--spa-text-muted)]" />
            <Input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search label, slug, or tags..."
              aria-label="Search narrative media assets"
              className="h-8 rounded-none pl-8 pr-7 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] text-xs text-[var(--spa-text-primary)]"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery('')}
                className="absolute right-2 size-4 flex items-center justify-center text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] cursor-pointer"
              >
                <X className="size-3" />
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Batch Upload Dropzone */}
        {showUpload && (
          <div className="shrink-0 px-5 py-2 bg-[var(--spa-surface-smoked-hover)] border-b border-[var(--spa-border-dim)]">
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
          <div className="shrink-0 mx-5 mt-3 p-3.5 rounded-none bg-amber-500/14 border border-amber-400/55 flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-amber-200">
                <AlertTriangle className="size-3.5 shrink-0" />
                <span>{deleteConflict.message}</span>
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="xs"
                  onClick={() => void handleDelete(deleteConflict.asset, true)}
                  className="bg-rose-500 hover:bg-rose-400 text-white font-mono text-[10px] font-bold uppercase cursor-pointer"
                >
                  Force Delete
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => setDeleteConflict(null)}
                  className="bg-white/10 border-white/15 text-slate-200 font-mono text-[10px] uppercase cursor-pointer"
                >
                  Cancel
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-amber-100/90">
              {deleteConflict.references.map((r, idx) => (
                <Badge
                  key={idx}
                  variant="outline"
                  className="h-5 px-2 bg-black/40 border-amber-400/30 text-amber-100 normal-case"
                >
                  {r.table} #{r.id}: {r.label}
                </Badge>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div className="shrink-0 mx-5 mt-3 p-2.5 rounded-none bg-rose-500/15 border border-rose-400/45 text-rose-200 text-xs font-mono">
            {error}
          </div>
        )}

        {/* Main Asset Grid / Audio List */}
        <ScrollArea className="flex-1 min-h-0 max-h-[60vh]">
          <div className="p-5">
            {loading && assets.length === 0 ? (
              <div className="py-14 text-center text-xs font-mono text-slate-400">
                Loading {category} registry...
              </div>
            ) : assets.length === 0 ? (
              <div className="py-12 flex flex-col items-center justify-center gap-3 text-center">
                <div className="text-xs font-mono text-slate-400">
                  No {category} assets found{query ? ` matching "${query}"` : ''}.
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setShowUpload(true)}
                  className="bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display text-xs font-extrabold uppercase tracking-wider cursor-pointer"
                >
                  <Plus className="size-3.5" />
                  <span>Upload {category} Assets</span>
                </Button>
              </div>
            ) : isImageCategory ? (
              /* VISUAL IMAGE GRID (Backdrops & Portraits) */
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
                {assets.map((asset) => {
                  const selected = currentValue === asset.filePath;
                  const useThumb = Boolean(asset.thumbnailPath && !thumbFallbackById[asset.id]);
                  const rawDisplayPath = useThumb ? asset.thumbnailPath! : asset.filePath;
                  const baseUrl = resolveNarrativeMediaUrl(rawDisplayPath);
                  const retryNonce = retryNonceById[asset.id] || 0;
                  const url = withMediaRetryParam(baseUrl, retryNonce);
                  const brokenUrl = brokenById[asset.id];
                  return (
                    <div
                      key={asset.id}
                      className={cn(
                        'group rounded-none overflow-hidden border-2 bg-[var(--spa-surface-well)] flex flex-col transition-colors duration-75 ease-linear',
                        selected
                          ? 'border-[var(--spa-emerald)] shadow-[0_0_20px_rgba(16,185,129,0.22)]'
                          : brokenUrl
                          ? 'border-[var(--spa-danger)]/60'
                          : 'border-[var(--spa-border-dim)] hover:border-[var(--spa-cyan)]/65'
                      )}
                    >
                      {brokenUrl ? (
                        <div
                          className={cn(
                            'relative w-full overflow-hidden bg-rose-950/35 border-b border-rose-400/30 p-3 flex flex-col items-center justify-center text-center gap-1.5',
                            category === 'backdrop' ? 'aspect-video' : 'aspect-[5/6]'
                          )}
                        >
                          <ImageOff className="size-6 text-rose-300 shrink-0" />
                          <div className="font-display text-[11px] font-bold uppercase tracking-wider text-rose-200">
                            Image Failed to Load
                          </div>
                          <div
                            title={brokenUrl}
                            className="w-full text-[9px] font-mono text-rose-200/80 break-all line-clamp-2 px-1"
                          >
                            {brokenUrl}
                          </div>
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={() => {
                              setBrokenById((prev) => {
                                const next = { ...prev };
                                delete next[asset.id];
                                return next;
                              });
                              setRetryNonceById((prev) => ({
                                ...prev,
                                [asset.id]: (prev[asset.id] || 0) + 1,
                              }));
                            }}
                            className="mt-1 h-6 px-2.5 bg-rose-500/20 hover:bg-rose-500/35 border-rose-400/50 text-rose-100 font-mono text-[10px] uppercase cursor-pointer"
                          >
                            <RefreshCw className="size-2.5" />
                            <span>Retry</span>
                          </Button>
                          {selected && (
                            <Badge className="absolute top-2 left-2 h-5 px-2 bg-emerald-500 text-slate-950 text-[9px] font-mono font-bold uppercase gap-1">
                              <Check className="size-2.5" />
                              <span>Assigned</span>
                            </Badge>
                          )}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            stopAudio();
                            onSelect(asset);
                            onClose();
                          }}
                          className={cn(
                            'relative w-full overflow-hidden bg-black/50 cursor-pointer',
                            category === 'backdrop' ? 'aspect-video' : 'aspect-[5/6]'
                          )}
                        >
                          <img
                            src={url}
                            alt={asset.label}
                            loading="lazy"
                            decoding="async"
                            onLoad={(e) => {
                              const img = e.currentTarget;
                              if (img.naturalWidth > 0) {
                                setDimsById((prev) => ({
                                  ...prev,
                                  [asset.id]: useThumb
                                    ? 'THUMB'
                                    : `${img.naturalWidth}×${img.naturalHeight}`,
                                }));
                              }
                            }}
                            onError={() => {
                              if (useThumb) {
                                setThumbFallbackById((prev) => ({ ...prev, [asset.id]: true }));
                                return;
                              }
                              setBrokenById((prev) => ({
                                ...prev,
                                [asset.id]: baseUrl || asset.filePath,
                              }));
                            }}
                            className="w-full h-full object-cover"
                          />
                          {selected && (
                            <Badge className="absolute top-2 left-2 h-5 px-2 bg-emerald-500 text-slate-950 text-[9px] font-mono font-bold uppercase gap-1">
                              <Check className="size-2.5" />
                              <span>Assigned</span>
                            </Badge>
                          )}
                        </button>
                      )}

                      <div className="p-2.5 flex flex-col gap-1.5">
                        <div className="font-display text-xs font-bold uppercase text-white truncate">
                          {asset.label}
                        </div>
                        <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 tabular-nums">
                          <span className={brokenUrl ? 'text-rose-300 font-bold uppercase' : undefined}>
                            {brokenUrl
                              ? 'Load Error'
                              : dimsById[asset.id] || asset.mimeType.replace('image/', '')}
                          </span>
                          <span>{formatBytes(asset.fileSizeBytes)}</span>
                        </div>
                        {asset.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {asset.tags.slice(0, 3).map((tag) => (
                              <Badge
                                key={tag}
                                variant="outline"
                                className="h-4 px-1.5 py-0 bg-white/[0.04] border-white/10 text-[9px] font-mono text-cyan-300 normal-case"
                              >
                                #{tag}
                              </Badge>
                            ))}
                          </div>
                        )}
                        <div className="pt-1.5 border-t border-white/[0.08] flex items-center justify-between gap-1.5">
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={() => {
                              stopAudio();
                              onSelect(asset);
                              onClose();
                            }}
                            className="flex-1 bg-cyan-400/20 hover:bg-cyan-400/35 border-cyan-400/45 text-cyan-100 font-display text-[10px] font-bold uppercase cursor-pointer"
                          >
                            Assign
                          </Button>
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <Button
                                  type="button"
                                  size="icon-xs"
                                  variant="outline"
                                  onClick={() => void handleDelete(asset)}
                                  aria-label={`Delete ${asset.label}`}
                                  className="bg-rose-500/15 hover:bg-rose-500/28 border-rose-400/35 text-rose-300 cursor-pointer"
                                />
                              }
                            >
                              <Trash2 className="size-3" />
                            </TooltipTrigger>
                            <TooltipContent side="top" className="font-mono text-[10px]">
                              Delete Asset
                            </TooltipContent>
                          </Tooltip>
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
                  const maxTicks = Math.max(1, Math.round((durSec || 1) * 20));
                  const valTicks = isPlaying
                    ? Math.min(maxTicks, Math.round(audioCurrentSec * 20))
                    : 0;

                  return (
                    <div
                      key={asset.id}
                      className={cn(
                        'p-3 rounded-none border-2 bg-[var(--spa-surface-well)] flex flex-col sm:flex-row sm:items-center gap-3 transition-colors duration-75 ease-linear',
                        selected
                          ? 'border-[var(--spa-emerald)] shadow-[0_0_16px_rgba(16,185,129,0.18)]'
                          : 'border-[var(--spa-border-dim)] hover:border-[var(--spa-cyan)]/50'
                      )}
                    >
                      {/* Play / Pause Button */}
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <Button
                              type="button"
                              size="icon"
                              variant={isPlaying ? 'default' : 'outline'}
                              onClick={() => togglePlayAudio(asset)}
                              aria-label={isPlaying ? `Pause ${asset.label}` : `Play ${asset.label}`}
                              className={cn(
                                'size-9 shrink-0 cursor-pointer',
                                isPlaying
                                  ? 'bg-emerald-400 hover:bg-emerald-300 text-slate-950'
                                  : 'bg-cyan-500/15 hover:bg-cyan-500/28 border-cyan-400/45 text-cyan-200'
                              )}
                            />
                          }
                        >
                          {isPlaying ? <Pause className="size-4" /> : <Play className="size-4" />}
                        </TooltipTrigger>
                        <TooltipContent side="top" className="font-mono text-[10px]">
                          {isPlaying ? 'Pause' : 'Play'}
                        </TooltipContent>
                      </Tooltip>

                      {/* Label + Scrubber + Meta */}
                      <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-display text-sm font-bold uppercase text-white truncate">
                              {asset.label}
                            </span>
                            <span className="text-[10px] font-mono text-cyan-300 tabular-nums">
                              {formatDurationMs(
                                isPlaying && audioDurationSec > 0
                                  ? Math.round(audioDurationSec * 1000)
                                  : asset.durationMs
                              )}
                            </span>
                            <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                              {formatBytes(asset.fileSizeBytes)}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono text-slate-500 truncate max-w-[260px]">
                            {asset.filePath}
                          </span>
                        </div>

                        {/* Audio Progress Scrubber */}
                        <div className="flex items-center gap-2.5">
                          <span className="text-[10px] font-mono text-slate-400 w-10 tabular-nums">
                            {isPlaying
                              ? formatDurationMs(Math.round(audioCurrentSec * 1000))
                              : '0:00.0'}
                          </span>
                          <Slider
                            min={0}
                            max={maxTicks}
                            step={1}
                            value={[valTicks]}
                            disabled={!isPlaying}
                            onValueChange={(val) => {
                              const n = Array.isArray(val) ? val[0] : val;
                              handleSeek(asset, n / 20);
                            }}
                            className="flex-1"
                          />
                        </div>

                        {asset.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {asset.tags.map((tag) => (
                              <Badge
                                key={tag}
                                variant="outline"
                                className="h-4 px-1.5 py-0 bg-white/[0.04] border-white/10 text-[9px] font-mono text-purple-300 normal-case"
                              >
                                #{tag}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Assign & Delete Actions */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            stopAudio();
                            onSelect(asset);
                            onClose();
                          }}
                          className="h-8 px-3.5 bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display text-xs font-extrabold uppercase tracking-wider cursor-pointer"
                        >
                          {selected ? 'Assigned' : 'Assign'}
                        </Button>
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="outline"
                                onClick={() => void handleDelete(asset)}
                                aria-label={`Delete ${asset.label}`}
                                className="bg-rose-500/15 hover:bg-rose-500/28 border-rose-400/35 text-rose-300 cursor-pointer"
                              />
                            }
                          >
                            <Trash2 className="size-3.5" />
                          </TooltipTrigger>
                          <TooltipContent side="top" className="font-mono text-[10px]">
                            Delete Audio Asset
                          </TooltipContent>
                        </Tooltip>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
};
