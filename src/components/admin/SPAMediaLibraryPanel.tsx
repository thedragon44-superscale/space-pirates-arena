// src/components/admin/SPAMediaLibraryPanel.tsx
// Admin-only central Media Library workbench for managing MinIO/server-hosted
// Music, Voice Clips, Portraits, and Backdrops (batch upload, search, audition, delete).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Image as ImageIcon,
  ImageOff,
  Mic,
  Music,
  Pause,
  Play,
  RefreshCw,
  Search,
  Trash2,
  UploadCloud,
  UserSquare2,
  Volume2,
  X,
} from 'lucide-react';
import {
  NarrativeAsset,
  NarrativeAssetCategory,
  NarrativeAssetReference,
  adminDeleteNarrativeAsset,
  adminDeleteSfxBinding,
  adminListNarrativeAssets,
  adminPutSfxBinding,
} from '../../services/campaignAdminService';
import { loadRemoteBgmTracks } from '../../audio/bgmCatalog';
import {
  SFX_CUE_SLOTS,
  getSfxBindingsList,
  loadSfxBank,
  useSfxBankVersion,
} from '../../audio/sfxBank';
import { resolveNarrativeMediaUrl, withMediaRetryParam } from '../../utils/mediaUrl';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import { AssetDropzone } from './campaign/AssetDropzone';

const CATEGORY_TABS: Array<{
  id: NarrativeAssetCategory;
  label: string;
  hint: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'music',
    label: 'Music (BGM)',
    hint: 'Auto-transcoded to Stereo Ogg Opus 96 kbps on upload · streams via MinIO',
    icon: <Music className="size-3.5" />,
  },
  {
    id: 'sfx',
    label: 'Sound Effects',
    hint: 'Auto-transcoded to Mono Ogg Opus 48 kbps · assign any clip to global UI or Combat cues',
    icon: <Volume2 className="size-3.5" />,
  },
  {
    id: 'voice',
    label: 'Voice Clips',
    hint: 'Auto-transcoded to Mono Ogg Opus 40 kbps on upload',
    icon: <Mic className="size-3.5" />,
  },
  {
    id: 'portrait',
    label: 'Portraits',
    hint: 'Auto-resized to 1024px WebP + 256px thumbnail before upload',
    icon: <UserSquare2 className="size-3.5" />,
  },
  {
    id: 'backdrop',
    label: 'Backdrops',
    hint: 'Auto-resized to 1920px WebP + 256px thumbnail before upload',
    icon: <ImageIcon className="size-3.5" />,
  },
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

function formatSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const mins = Math.floor(sec / 60);
  const rem = Math.floor(sec % 60);
  return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
}

function formatCodecBadge(mimeType?: string, filePath?: string): string {
  const m = (mimeType || '').toLowerCase();
  const p = (filePath || '').toLowerCase();
  if (m.includes('opus') || m.includes('ogg') || p.endsWith('.ogg') || p.endsWith('.opus')) {
    return 'OPUS';
  }
  if (m.includes('mpeg') || p.endsWith('.mp3')) return 'MP3';
  if (m.includes('wav') || p.endsWith('.wav')) return 'WAV';
  if (m.includes('webp') || p.endsWith('.webp')) return 'WEBP';
  if (m.includes('png') || p.endsWith('.png')) return 'PNG';
  if (m.includes('jpeg') || p.endsWith('.jpg') || p.endsWith('.jpeg')) return 'JPG';
  return 'FILE';
}

export const SPAMediaLibraryPanel: React.FC = () => {
  const [category, setCategory] = useState<NarrativeAssetCategory>('music');
  const [query, setQuery] = useState<string>('');
  const [assets, setAssets] = useState<NarrativeAsset[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [showDropzone, setShowDropzone] = useState<boolean>(true);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [brokenById, setBrokenById] = useState<Record<number, string>>({});
  const [thumbFallbackById, setThumbFallbackById] = useState<Record<number, boolean>>({});
  const [retryNonceById, setRetryNonceById] = useState<Record<number, number>>({});
  const [deleteConflict, setDeleteConflict] = useState<{
    asset: NarrativeAsset;
    message: string;
    references: NarrativeAssetReference[];
  } | null>(null);

  // Shared HTML5 <audio> player for smooth Range-request auditioning
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playingId, setPlayingId] = useState<number | null>(null);
  const [audioCurrentSec, setAudioCurrentSec] = useState<number>(0);
  const [audioDurationSec, setAudioDurationSec] = useState<number>(0);
  const [busyBindingAssetId, setBusyBindingAssetId] = useState<number | null>(null);

  const sfxBankVersion = useSfxBankVersion();
  const sfxBindings = useMemo(() => getSfxBindingsList(), [sfxBankVersion]);
  const cuesByAssetId = useMemo(() => {
    const map = new Map<number, string[]>();
    for (const b of sfxBindings) {
      const list = map.get(b.assetId) ?? [];
      list.push(b.cueKey);
      map.set(b.assetId, list);
    }
    return map;
  }, [sfxBindings]);
  const uiCueSlots = useMemo(() => SFX_CUE_SLOTS.filter((s) => s.group === 'UI'), []);
  const combatCueSlots = useMemo(() => SFX_CUE_SLOTS.filter((s) => s.group === 'Combat'), []);

  const stopAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setPlayingId(null);
    setAudioCurrentSec(0);
    setAudioDurationSec(0);
  }, []);

  const fetchAssets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await adminListNarrativeAssets(category, query);
      setAssets(list);
      setBrokenById({});
      setThumbFallbackById({});
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load media library');
    } finally {
      setLoading(false);
    }
  }, [category, query]);

  useEffect(() => {
    stopAudio();
    setDeleteConflict(null);
    const timer = window.setTimeout(() => {
      void fetchAssets();
    }, 160);
    return () => window.clearTimeout(timer);
  }, [fetchAssets, stopAudio]);

  useEffect(() => {
    return () => {
      stopAudio();
    };
  }, [stopAudio]);

  const activeCategoryMeta = useMemo(
    () => CATEGORY_TABS.find((t) => t.id === category) || CATEGORY_TABS[0],
    [category]
  );

  const totalBytes = useMemo(
    () => assets.reduce((sum, a) => sum + (a.fileSizeBytes || 0), 0),
    [assets]
  );

  const isAudioCategory = category === 'music' || category === 'voice' || category === 'sfx';

  const handleTogglePlay = (asset: NarrativeAsset) => {
    const el = audioRef.current;
    if (!el) return;
    if (playingId === asset.id) {
      stopAudio();
      return;
    }
    const url = resolveNarrativeMediaUrl(asset.filePath);
    if (!url) return;
    el.src = url;
    el.currentTime = 0;
    setPlayingId(asset.id);
    setAudioCurrentSec(0);
    setAudioDurationSec(asset.durationMs ? asset.durationMs / 1000 : 0);
    void el.play().catch((err) => {
      setError(err instanceof Error ? err.message : 'Unable to play audio preview');
      stopAudio();
    });
  };

  const handleCopyPath = async (asset: NarrativeAsset) => {
    try {
      await navigator.clipboard.writeText(asset.filePath);
      setCopiedId(asset.id);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === asset.id ? null : cur));
      }, 1500);
    } catch {
      // Clipboard unavailable in restricted WebView
    }
  };

  const handleDelete = async (asset: NarrativeAsset, force = false) => {
    setError(null);
    try {
      const res = await adminDeleteNarrativeAsset(asset.id, force);
      if (res.conflict) {
        setDeleteConflict({
          asset,
          message:
            res.message ||
            'Asset is currently referenced in the database. Force delete anyway?',
          references: res.references || [],
        });
        return;
      }
      if (playingId === asset.id) {
        stopAudio();
      }
      setDeleteConflict(null);
      setAssets((prev) => prev.filter((a) => a.id !== asset.id));
      if (asset.category === 'music') {
        void loadRemoteBgmTracks(true);
      } else if (asset.category === 'sfx' || asset.category === 'voice') {
        void loadSfxBank(true);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to delete asset');
    }
  };

  const handleAssignSfxCue = async (asset: NarrativeAsset, cueKey: string) => {
    if (!cueKey) return;
    setError(null);
    setBusyBindingAssetId(asset.id);
    try {
      await adminPutSfxBinding({ cueKey, assetId: asset.id, gain: 1.0, pitchJitter: 0.06 });
      await loadSfxBank(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to assign SFX cue');
    } finally {
      setBusyBindingAssetId(null);
    }
  };

  const handleUnbindSfxCue = async (cueKey: string, assetId: number) => {
    setError(null);
    setBusyBindingAssetId(assetId);
    try {
      await adminDeleteSfxBinding(cueKey);
      await loadSfxBank(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to unbind SFX cue');
    } finally {
      setBusyBindingAssetId(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <audio
        ref={audioRef}
        preload="metadata"
        onTimeUpdate={(e) => setAudioCurrentSec(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration)) {
            setAudioDurationSec(e.currentTarget.duration);
          }
        }}
        onEnded={() => stopAudio()}
      />

      {/* Category Switcher + Search + Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORY_TABS.map((tab) => {
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={cn(
                  'h-8 px-3 inline-flex items-center gap-1.5 spa-chamfer-sm border text-[11px] font-display font-bold uppercase tracking-wider spa-snap cursor-pointer',
                  active
                    ? 'bg-[rgba(0,229,255,0.16)] border-[var(--spa-border-cyan)] text-[var(--spa-cyan)]'
                    : 'spa-surface-well border-[var(--spa-border-dim)] text-slate-400 hover:text-slate-100 hover:border-[var(--spa-border-bright)]'
                )}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 flex-1 justify-end min-w-[240px]">
          <div className="relative flex-1 max-w-xs min-w-[180px]">
            <Search className="size-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${activeCategoryMeta.label.toLowerCase()}...`}
              aria-label="Search media library"
              className="h-8 pl-8 pr-7 rounded-none spa-surface-well border-[var(--spa-border-dim)] text-xs font-mono text-white"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="size-3" />
              </button>
            )}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowDropzone((v) => !v)}
            className={cn(
              'h-8 px-2.5 text-[10px] font-mono uppercase cursor-pointer',
              showDropzone
                ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/25'
                : 'spa-surface-well border-[var(--spa-border-dim)] text-slate-300'
            )}
          >
            <UploadCloud className="size-3.5" />
            <span>{showDropzone ? 'Hide Upload' : 'Upload'}</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => void fetchAssets()}
            aria-label="Refresh media library"
            className="h-8 w-8 spa-surface-well border-[var(--spa-border-dim)] text-slate-300 hover:text-cyan-200 cursor-pointer"
          >
            <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
          </Button>
        </div>
      </div>

      {/* Category Info + Storage Telemetry Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
        <span>{activeCategoryMeta.hint}</span>
        <span className="tabular-nums text-cyan-300">
          {assets.length} asset{assets.length === 1 ? '' : 's'} · {formatBytes(totalBytes)}
        </span>
      </div>

      {/* Integrated Batch Upload Dropzone */}
      {showDropzone && (
        <AssetDropzone
          key={category}
          category={category}
          onUploaded={(created) => {
            setAssets((prev) => [...created, ...prev]);
          }}
        />
      )}

      {/* Error / Delete Reference Conflict Banners */}
      {error && (
        <div className="px-3 py-2 bg-rose-950/50 border border-rose-500/50 text-rose-200 text-xs font-mono flex items-center justify-between gap-2">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-rose-300 hover:text-white cursor-pointer"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {deleteConflict && (
        <div className="p-3 bg-amber-950/50 border border-amber-400/60 text-amber-100 text-xs font-mono flex flex-col gap-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-amber-300">
              <AlertTriangle className="size-4 shrink-0" />
              <span>{deleteConflict.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setDeleteConflict(null)}
              className="text-amber-300 hover:text-white cursor-pointer"
            >
              <X className="size-3.5" />
            </button>
          </div>
          {deleteConflict.references.length > 0 && (
            <div className="text-[10px] text-amber-200/85 flex flex-wrap gap-1.5">
              {deleteConflict.references.map((ref, idx) => (
                <Badge
                  key={`${ref.table}_${ref.id}_${idx}`}
                  variant="outline"
                  className="border-amber-400/40 bg-amber-500/10 text-amber-200 text-[9px] font-mono"
                >
                  {ref.table}: {ref.label}
                </Badge>
              ))}
            </div>
          )}
          <div className="flex items-center gap-2 pt-1">
            <Button
              type="button"
              size="xs"
              variant="destructive"
              onClick={() => void handleDelete(deleteConflict.asset, true)}
              className="h-6 px-2.5 text-[10px] font-mono uppercase cursor-pointer"
            >
              Force Delete Anyway
            </Button>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => setDeleteConflict(null)}
              className="h-6 px-2.5 text-[10px] font-mono uppercase cursor-pointer"
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Asset List / Grid */}
      {loading && assets.length === 0 ? (
        <div className="py-12 text-center font-mono text-xs text-slate-400">
          Loading {activeCategoryMeta.label.toLowerCase()}...
        </div>
      ) : assets.length === 0 ? (
        <div className="py-12 text-center font-mono text-xs text-slate-500 border border-dashed border-white/10">
          No {activeCategoryMeta.label.toLowerCase()} uploaded yet. Drop files above to upload to
          MinIO.
        </div>
      ) : isAudioCategory ? (
        <div className="flex flex-col gap-2">
          {assets.map((asset) => {
            const isPlaying = playingId === asset.id;
            const durSec =
              isPlaying && audioDurationSec > 0
                ? audioDurationSec
                : asset.durationMs
                ? asset.durationMs / 1000
                : 0;
            const codec = formatCodecBadge(asset.mimeType, asset.filePath);
            return (
              <div
                key={asset.id}
                className={cn(
                  'p-2.5 spa-chamfer-sm border flex flex-col gap-2 transition-colors',
                  isPlaying
                    ? 'bg-[rgba(0,229,255,0.08)] border-[var(--spa-border-cyan)]'
                    : 'spa-surface-well border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)]'
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => handleTogglePlay(asset)}
                      aria-label={isPlaying ? `Pause ${asset.label}` : `Play ${asset.label}`}
                      className={cn(
                        'h-8 w-8 shrink-0 cursor-pointer',
                        isPlaying
                          ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                          : 'bg-[#040814]/90 border-white/15 text-slate-200 hover:border-cyan-400/60'
                      )}
                    >
                      {isPlaying ? (
                        <Pause className="size-3.5 fill-current" />
                      ) : (
                        <Play className="size-3.5 fill-current" />
                      )}
                    </Button>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-display text-xs font-bold uppercase tracking-wide text-white truncate">
                          {asset.label}
                        </span>
                        <Badge
                          variant="outline"
                          className={cn(
                            'h-4 px-1.5 text-[9px] font-mono uppercase',
                            codec === 'OPUS'
                              ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-200'
                              : 'border-cyan-400/35 bg-cyan-500/10 text-cyan-200'
                          )}
                        >
                          {codec}
                        </Badge>
                        {category === 'sfx' &&
                          (cuesByAssetId.get(asset.id) ?? []).map((cueKey) => (
                            <button
                              key={cueKey}
                              type="button"
                              onClick={() => void handleUnbindSfxCue(cueKey, asset.id)}
                              title={`Click to unbind ${cueKey} (reverts to built-in synth)`}
                              className="inline-flex items-center gap-1 h-4 px-1.5 text-[9px] font-mono border border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-rose-500/20 hover:border-rose-400/50 hover:text-rose-200 cursor-pointer"
                            >
                              <span>{cueKey}</span>
                              <X className="size-2.5" />
                            </button>
                          ))}
                        {asset.tags?.map((tag) => (
                          <Badge
                            key={tag}
                            variant="outline"
                            className="h-4 px-1.5 text-[9px] font-mono border-white/15 text-slate-300"
                          >
                            {tag}
                          </Badge>
                        ))}
                      </div>
                      <div
                        className="text-[10px] font-mono text-slate-400 truncate"
                        title={asset.filePath}
                      >
                        {formatDurationMs(asset.durationMs)} · {formatBytes(asset.fileSizeBytes)} ·{' '}
                        {asset.filePath}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {category === 'sfx' && (
                      <select
                        value=""
                        disabled={busyBindingAssetId === asset.id}
                        aria-label={`Assign ${asset.label} to SFX cue`}
                        onChange={(e) => {
                          const cueKey = e.target.value;
                          e.currentTarget.value = '';
                          if (cueKey) {
                            void handleAssignSfxCue(asset, cueKey);
                          }
                        }}
                        className="h-7 px-2 bg-[#040814] border border-cyan-400/40 text-cyan-200 text-[10px] font-mono uppercase cursor-pointer focus:outline-none focus:border-cyan-300"
                      >
                        <option value="">+ Assign Cue...</option>
                        <optgroup label="UI Cues">
                          {uiCueSlots.map((slot) => (
                            <option key={slot.cueKey} value={slot.cueKey}>
                              {slot.cueKey} ({slot.label})
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="Combat Cues">
                          {combatCueSlots.map((slot) => (
                            <option key={slot.cueKey} value={slot.cueKey}>
                              {slot.cueKey} ({slot.label})
                            </option>
                          ))}
                        </optgroup>
                      </select>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => void handleCopyPath(asset)}
                      title="Copy stored asset URL/path"
                      aria-label={`Copy URL for ${asset.label}`}
                      className="h-7 w-7 bg-white/[0.04] border-white/15 text-slate-300 hover:text-cyan-200 cursor-pointer"
                    >
                      {copiedId === asset.id ? (
                        <Check className="size-3 text-emerald-300" />
                      ) : (
                        <Copy className="size-3" />
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => void handleDelete(asset, false)}
                      title="Delete asset from MinIO & database"
                      aria-label={`Delete ${asset.label}`}
                      className="h-7 w-7 bg-rose-500/10 border-rose-500/35 text-rose-300 hover:bg-rose-500/25 cursor-pointer"
                    >
                      <Trash2 className="size-3" />
                    </Button>
                  </div>
                </div>

                {isPlaying && durSec > 0 && (
                  <div className="flex items-center gap-2.5 pl-10 pr-1">
                    <span className="text-[10px] font-mono text-cyan-300 tabular-nums w-9">
                      {formatSec(audioCurrentSec)}
                    </span>
                    <Slider
                      value={[Math.min(audioCurrentSec, durSec)]}
                      min={0}
                      max={durSec}
                      step={0.1}
                      onValueChange={(vals) => {
                        const next = Array.isArray(vals) ? vals[0] : vals;
                        if (audioRef.current && Number.isFinite(next)) {
                          audioRef.current.currentTime = next;
                          setAudioCurrentSec(next);
                        }
                      }}
                      className="flex-1"
                    />
                    <span className="text-[10px] font-mono text-slate-400 tabular-nums w-9 text-right">
                      {formatSec(durSec)}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
          {assets.map((asset) => {
            const useThumb = Boolean(asset.thumbnailPath && !thumbFallbackById[asset.id]);
            const rawDisplayPath = useThumb ? asset.thumbnailPath! : asset.filePath;
            const baseUrl = resolveNarrativeMediaUrl(rawDisplayPath);
            const retryNonce = retryNonceById[asset.id] || 0;
            const url = withMediaRetryParam(baseUrl, retryNonce);
            const brokenUrl = brokenById[asset.id];
            const codec = formatCodecBadge(asset.mimeType, asset.filePath);

            return (
              <div
                key={asset.id}
                className="rounded-none overflow-hidden border bg-[var(--spa-bg-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-cyan)] flex flex-col transition-colors"
              >
                {brokenUrl ? (
                  <div
                    className={cn(
                      'w-full bg-rose-950/35 p-3 flex flex-col items-center justify-center text-center gap-1.5',
                      category === 'backdrop' ? 'aspect-video' : 'aspect-[5/6]'
                    )}
                  >
                    <ImageOff className="size-5 text-rose-300" />
                    <span className="text-[10px] font-mono text-rose-200 uppercase">
                      Load Failed
                    </span>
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
                      className="h-5 px-2 text-[9px] font-mono uppercase cursor-pointer"
                    >
                      Retry
                    </Button>
                  </div>
                ) : (
                  <div
                    className={cn(
                      'relative w-full overflow-hidden bg-black/50',
                      category === 'backdrop' ? 'aspect-video' : 'aspect-[5/6]'
                    )}
                  >
                    <img
                      src={url}
                      alt={asset.label}
                      loading="lazy"
                      decoding="async"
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
                    <Badge
                      variant="outline"
                      className="absolute top-1.5 right-1.5 h-4 px-1 text-[8px] font-mono uppercase bg-black/75 border-white/20 text-cyan-200"
                    >
                      {codec}
                      {useThumb ? ' · THUMB' : ''}
                    </Badge>
                  </div>
                )}

                <div className="p-2 flex flex-col gap-1.5">
                  <div
                    className="font-display text-[11px] font-bold uppercase text-white truncate"
                    title={asset.label}
                  >
                    {asset.label}
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-slate-400 tabular-nums">
                    <span>{formatBytes(asset.fileSizeBytes)}</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleCopyPath(asset)}
                        title="Copy URL"
                        className="p-1 text-slate-400 hover:text-cyan-300 cursor-pointer"
                      >
                        {copiedId === asset.id ? (
                          <Check className="size-3 text-emerald-300" />
                        ) : (
                          <Copy className="size-3" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(asset, false)}
                        title="Delete asset"
                        className="p-1 text-rose-400/80 hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
