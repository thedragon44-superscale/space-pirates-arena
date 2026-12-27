// src/components/admin/campaign/MediaPickerModal.tsx
// Toonami Broadcast Deck Media Picker Modal with 5 category tabs (Backdrops | Portraits | Voice | Music | SFX),
// search, visual image grid, TacticalAudioStrip auditioning, integrated <TacticalMediaSlot variant="batch" />,
// Tier 1 delete arm + reference-conflict force delete guard.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ImageOff,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import {
  NarrativeAsset,
  NarrativeAssetCategory,
  NarrativeAssetReference,
  adminDeleteNarrativeAsset,
  adminListNarrativeAssets,
} from '../../../services/campaignAdminService';
import { useAdminAudioStore } from '../../../stores/useAdminAudioStore';
import { loadRemoteBgmTracks } from '../../../audio/bgmCatalog';
import { resolveNarrativeMediaUrl, withMediaRetryParam } from '../../../utils/mediaUrl';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { TacticalFrame, TacticalTabBar, type TacticalTabItem } from '@/components/ui/tactical';
import {
  DeckButton,
  DeckIconButton,
  InlineConfirmArm,
  TacticalAudioStrip,
} from '../ui';
import { TacticalMediaSlot } from '../ui/TacticalMediaSlot';

export interface MediaPickerModalProps {
  open: boolean;
  initialCategory: NarrativeAssetCategory;
  title?: string;
  currentValue?: string;
  onSelect: (asset: NarrativeAsset) => void;
  onClose: () => void;
}

const CATEGORY_TABS: readonly TacticalTabItem<NarrativeAssetCategory>[] = [
  { id: 'backdrop', label: 'Backdrops', accent: 'cyan' },
  { id: 'portrait', label: 'Portraits', accent: 'emerald' },
  { id: 'voice', label: 'Voice Clips', accent: 'amber' },
  { id: 'music', label: 'Music', accent: 'cyan' },
  { id: 'sfx', label: 'SFX', accent: 'magenta' },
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

  const [deleteConflict, setDeleteConflict] = useState<{
    asset: NarrativeAsset;
    message: string;
    references: NarrativeAssetReference[];
  } | null>(null);

  const loadSeqRef = useRef<number>(0);

  const stopAudio = useCallback(() => {
    useAdminAudioStore.getState().stop();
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
      stopAudio();
    };
  }, [stopAudio]);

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
      if (useAdminAudioStore.getState().activeSrc === asset.filePath) {
        stopAudio();
      }
      if (asset.category === 'music') {
        void loadRemoteBgmTracks(true);
      }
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
      <DialogContent className="sm:max-w-5xl w-[95vw] h-[86vh] max-h-[86vh] p-0 border-0 bg-transparent shadow-none gap-0 overflow-hidden select-none flex flex-col">
        <TacticalFrame
          variant="bulkhead"
          chamfer="md"
          accent="cyan"
          className="w-full h-full flex flex-col overflow-hidden shadow-[4px_4px_0px_#000000]"
          contentClassName="flex flex-col flex-1 min-h-0 overflow-hidden"
        >
          {/* Header */}
          <DialogHeader className="shrink-0 px-5 py-3.5 bg-[var(--spa-surface-well)] border-b-2 border-[var(--spa-border-dim)] pr-12">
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
                <DeckButton
                  type="button"
                  size="md"
                  variant={showUpload ? 'primary' : 'secondary'}
                  onClick={() => setShowUpload((v) => !v)}
                >
                  <Plus className="size-3.5" />
                  <span>{showUpload ? 'Hide Uploader' : 'Upload New'}</span>
                </DeckButton>

                <DeckIconButton
                  type="button"
                  size="md"
                  variant="secondary"
                  ariaLabel="Refresh assets"
                  title="Refresh Assets"
                  onClick={() => void loadAssets()}
                >
                  <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
                </DeckIconButton>
              </div>
            </div>
          </DialogHeader>

          {/* Filter Tabs & Search Bar */}
          <div className="shrink-0 px-5 py-2 bg-[var(--spa-bg-deck)] border-b-2 border-[var(--spa-border-dim)] flex flex-wrap items-center justify-between gap-3">
            <TacticalTabBar
              items={CATEGORY_TABS}
              value={category}
              onChange={(val) => {
                stopAudio();
                setCategory(val);
                setDeleteConflict(null);
              }}
              size="sm"
            />

            <div className="relative flex items-center w-full sm:w-72">
              <Search className="pointer-events-none absolute left-2.5 size-3.5 text-[var(--spa-text-muted)]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search label, slug, or tags..."
                aria-label="Search narrative media assets"
                className="spa-input-deck h-8 w-full pl-8 pr-7 font-mono text-xs"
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
            <div className="shrink-0 px-5 py-2.5 bg-[var(--spa-surface-bulkhead)] border-b-2 border-[var(--spa-border-dim)]">
              <TacticalMediaSlot
                variant="batch"
                category={category}
                compact
                onBatchUploaded={() => {
                  void loadAssets();
                }}
              />
            </div>
          )}

          {/* Reference Conflict Warning Banner */}
          {deleteConflict && (
            <div className="shrink-0 mx-5 mt-3 p-3.5 rounded-none bg-[var(--spa-amber-dim)] border-2 border-[var(--spa-amber)] flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-[var(--spa-amber-hot)]">
                  <AlertTriangle className="size-3.5 shrink-0" />
                  <span>{deleteConflict.message}</span>
                </span>
                <div className="flex items-center gap-2">
                  <DeckButton
                    type="button"
                    size="sm"
                    variant="danger"
                    onClick={() => void handleDelete(deleteConflict.asset, true)}
                  >
                    Force Delete
                  </DeckButton>
                  <DeckButton
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setDeleteConflict(null)}
                  >
                    Cancel
                  </DeckButton>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[10px] font-mono">
                {deleteConflict.references.map((r, idx) => (
                  <span
                    key={idx}
                    className="px-2 py-0.5 bg-[#06070a] border border-[var(--spa-amber)] text-[var(--spa-amber-hot)]"
                  >
                    {r.table} #{r.id}: {r.label}
                  </span>
                ))}
              </div>
            </div>
          )}

          {error && (
            <div className="shrink-0 mx-5 mt-3 p-2.5 rounded-none bg-[var(--spa-danger-dim)] border-2 border-[var(--spa-danger)] text-[var(--spa-danger)] text-xs font-mono">
              {error}
            </div>
          )}

          {/* Main Asset Grid / Audio List (Viewport-Locked Scroll) */}
          <div className="flex-1 min-h-0 overflow-y-auto p-5">
            {loading && assets.length === 0 ? (
              <div className="py-14 text-center text-xs font-mono text-[var(--spa-text-secondary)]">
                Loading {category} registry...
              </div>
            ) : assets.length === 0 ? (
              <div className="py-12 flex flex-col items-center justify-center gap-3 text-center">
                <div className="text-xs font-mono text-[var(--spa-text-secondary)]">
                  No {category} assets found{query ? ` matching "${query}"` : ''}.
                </div>
                <DeckButton
                  type="button"
                  size="md"
                  variant="primary"
                  onClick={() => setShowUpload(true)}
                >
                  <Plus className="size-3.5" />
                  <span>Upload {category.toUpperCase()} Assets</span>
                </DeckButton>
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
                        'group rounded-none overflow-hidden border-2 bg-[var(--spa-surface-well)] flex flex-col spa-snap',
                        selected
                          ? 'border-[var(--spa-emerald)]'
                          : brokenUrl
                          ? 'border-[var(--spa-danger)]'
                          : 'border-[var(--spa-border-dim)] hover:border-[var(--spa-cyan)]'
                      )}
                    >
                      {brokenUrl ? (
                        <div
                          className={cn(
                            'relative w-full overflow-hidden bg-[var(--spa-danger-dim)] border-b-2 border-[var(--spa-danger)] p-3 flex flex-col items-center justify-center text-center gap-1.5',
                            category === 'backdrop' ? 'aspect-video' : 'aspect-[5/6]'
                          )}
                        >
                          <ImageOff className="size-6 text-[var(--spa-danger)] shrink-0" />
                          <div className="font-display text-[11px] font-bold uppercase tracking-wider text-[var(--spa-danger)]">
                            Image Failed to Load
                          </div>
                          <div
                            title={brokenUrl}
                            className="w-full text-[9px] font-mono text-[var(--spa-text-secondary)] break-all line-clamp-2 px-1"
                          >
                            {brokenUrl}
                          </div>
                          <DeckButton
                            type="button"
                            size="sm"
                            variant="danger"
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
                          >
                            <RefreshCw className="size-2.5" />
                            <span>Retry</span>
                          </DeckButton>
                          {selected && (
                            <span className="absolute top-2 left-2 px-2 py-0.5 bg-[var(--spa-emerald)] text-[#06070a] text-[9px] font-mono font-bold uppercase inline-flex items-center gap-1">
                              <Check className="size-2.5" />
                              <span>ASSIGNED</span>
                            </span>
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
                            'relative w-full overflow-hidden bg-[#06070a] cursor-pointer',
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
                            <span className="absolute top-2 left-2 px-2 py-0.5 bg-[var(--spa-emerald)] text-[#06070a] text-[9px] font-mono font-bold uppercase inline-flex items-center gap-1">
                              <Check className="size-2.5" />
                              <span>ASSIGNED</span>
                            </span>
                          )}
                        </button>
                      )}

                      <div className="p-2.5 flex flex-col gap-1.5">
                        <div className="font-display text-xs font-bold uppercase text-[var(--spa-text-primary)] truncate">
                          {asset.label}
                        </div>
                        <div className="flex items-center justify-between text-[10px] font-mono text-[var(--spa-text-secondary)] spa-tabular">
                          <span className={brokenUrl ? 'text-[var(--spa-danger)] font-bold uppercase' : undefined}>
                            {brokenUrl
                              ? 'LOAD ERROR'
                              : dimsById[asset.id] || asset.mimeType.replace('image/', '')}
                          </span>
                          <span>{formatBytes(asset.fileSizeBytes)}</span>
                        </div>
                        {asset.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {asset.tags.slice(0, 3).map((tag) => (
                              <span
                                key={tag}
                                className="px-1.5 py-0.5 bg-[var(--spa-bg-deck)] border border-[var(--spa-border-dim)] text-[9px] font-mono text-[var(--spa-cyan)]"
                              >
                                #{tag}
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="pt-1.5 border-t border-[var(--spa-border-dim)] flex items-center justify-between gap-1.5">
                          <DeckButton
                            type="button"
                            size="sm"
                            variant={selected ? 'emerald' : 'secondary'}
                            onClick={() => {
                              stopAudio();
                              onSelect(asset);
                              onClose();
                            }}
                            className="flex-1"
                          >
                            {selected ? 'Assigned' : 'Assign'}
                          </DeckButton>
                          <InlineConfirmArm
                            iconOnly
                            confirmPrompt="DEL?"
                            ariaLabel={`Delete ${asset.label}`}
                            onConfirm={() => void handleDelete(asset)}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* AUDIO LIST (Voice Clips, Music & SFX via TacticalAudioStrip) */
              <div className="flex flex-col gap-2.5">
                {assets.map((asset) => {
                  const selected = currentValue === asset.filePath;
                  return (
                    <div
                      key={asset.id}
                      className={cn(
                        'p-3 rounded-none border-2 bg-[var(--spa-surface-well)] flex flex-col gap-2 spa-snap',
                        selected
                          ? 'border-[var(--spa-emerald)]'
                          : 'border-[var(--spa-border-dim)] hover:border-[var(--spa-cyan)]'
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 flex items-center gap-2">
                          <span className="font-display text-sm font-bold uppercase text-[var(--spa-text-primary)] truncate">
                            {asset.label}
                          </span>
                          <span className="text-[10px] font-mono text-[var(--spa-cyan)] spa-tabular">
                            {formatDurationMs(asset.durationMs)}
                          </span>
                          <span className="text-[10px] font-mono text-[var(--spa-text-muted)] spa-tabular">
                            {formatBytes(asset.fileSizeBytes)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <DeckButton
                            type="button"
                            size="sm"
                            variant={selected ? 'emerald' : 'primary'}
                            onClick={() => {
                              stopAudio();
                              onSelect(asset);
                              onClose();
                            }}
                          >
                            {selected ? 'Assigned' : 'Assign'}
                          </DeckButton>
                          <InlineConfirmArm
                            iconOnly
                            confirmPrompt="DEL?"
                            ariaLabel={`Delete ${asset.label}`}
                            onConfirm={() => void handleDelete(asset)}
                          />
                        </div>
                      </div>

                      <TacticalAudioStrip
                        src={asset.filePath}
                        showRadioToggle={category === 'voice'}
                        defaultRadioFilter={category === 'voice'}
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-1">
                          {asset.tags.map((tag) => (
                            <span
                              key={tag}
                              className="px-1.5 py-0.5 bg-[var(--spa-bg-deck)] border border-[var(--spa-border-dim)] text-[9px] font-mono text-[var(--spa-magenta)]"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                        <span className="text-[10px] font-mono text-[var(--spa-text-muted)] truncate max-w-[300px] select-text">
                          {asset.filePath}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </TacticalFrame>
      </DialogContent>
    </Dialog>
  );
};
