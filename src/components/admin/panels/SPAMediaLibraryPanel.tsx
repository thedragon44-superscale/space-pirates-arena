// src/components/admin/panels/SPAMediaLibraryPanel.tsx
// Admin-only central Media Library workbench for managing MinIO/server-hosted
// Music, SFX, Voice Clips, Portraits, and Backdrops (batch upload, filter, audition, delete).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Image as ImageIcon,
  ImageOff,
  Mic,
  Music,
  RefreshCw,
  Scissors,
  Search,
  UploadCloud,
  UserSquare2,
  Volume2,
  X,
} from 'lucide-react';
import {
  NarrativeAsset,
  NarrativeAssetCategory,
  NarrativeAssetReference,
  adminCloneNarrativeAssetToDraft,
  adminDeactivateNarrativeAsset,
  adminDeleteNarrativeAsset,
  adminDeleteSfxBinding,
  adminListNarrativeAssets,
  adminPublishNarrativeAsset,
  adminPutSfxBinding,
  adminSetNarrativeAssetSandboxActive,
  adminUploadNarrativeAsset,
} from '../../../services/campaignAdminService';
import { loadRemoteBgmTracks } from '../../../audio/bgmCatalog';
import {
  SFX_CUE_SLOTS,
  getSfxBindingsList,
  loadSfxBank,
  useSfxBankVersion,
} from '../../../audio/sfxBank';
import { resolveNarrativeMediaUrl, withMediaRetryParam } from '../../../utils/mediaUrl';
import { useAdminAudioStore } from '../../../stores/useAdminAudioStore';
import type { MediaLibraryMode } from '../../../stores/useMediaLibraryStore';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { AlphaCutoutDialog } from '@/components/shared/AlphaCutoutDialog';
import { SmartAssetDropzone } from '@/components/shared/SmartAssetDropzone';
import {
  DeckButton,
  DeckIconButton,
  InlineConfirmArm,
  type LaneScope,
  LaneScopeBar,
  type LaneSortBy,
  TacticalAudioStrip,
  TacticalMediaSlot,
  TacticalSegmentedControl,
  TacticalSelect,
  useDevAuthors,
} from '../ui';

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

function cleanLabelFromFilename(filename: string): string {
  const stem = filename.replace(/\.[^.]+$/, '');
  return stem
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

export interface SPAMediaLibraryPanelProps {
  category: NarrativeAssetCategory;
  mode: MediaLibraryMode;
  currentValue?: string;
  defaultTags?: string[];
  initialFile?: File | null;
  initialFiles?: File[];
  autoSelectOnUpload?: boolean;
  canDelete?: boolean;
  canManageSfxBindings?: boolean;
  onModeChange: (mode: MediaLibraryMode) => void;
  onSelect?: (asset: NarrativeAsset) => void;
  onUploaded?: (created: NarrativeAsset[]) => void;
  onConsumedInitialMedia?: () => void;
}

export const SPAMediaLibraryPanel: React.FC<SPAMediaLibraryPanelProps> = ({
  category,
  mode,
  currentValue,
  defaultTags = [],
  initialFile = null,
  initialFiles,
  autoSelectOnUpload = false,
  canDelete = true,
  canManageSfxBindings = true,
  onModeChange,
  onSelect,
  onUploaded,
  onConsumedInitialMedia,
}) => {
  const [query, setQuery] = useState<string>('');
  const [codecFilter, setCodecFilter] = useState<string>('ALL');
  const [tagFilter, setTagFilter] = useState<string>('ALL');
  const [unassignedOnly, setUnassignedOnly] = useState<boolean>(false);

  const isAdmin = canManageSfxBindings;
  const [laneScope, setLaneScope] = useState<LaneScope>(isAdmin ? 'live' : 'drafts');
  const [authorFilter, setAuthorFilter] = useState<number | null>(null);
  const [sortBy, setSortBy] = useState<LaneSortBy>('updated_desc');
  const devAuthors = useDevAuthors(isAdmin);
  const scopeQuery = useMemo(
    () => ({ scope: laneScope, authorId: isAdmin ? authorFilter : null, sortBy }),
    [laneScope, isAdmin, authorFilter, sortBy]
  );

  const [assets, setAssets] = useState<NarrativeAsset[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [brokenById, setBrokenById] = useState<Record<number, string>>({});
  const [thumbFallbackById, setThumbFallbackById] = useState<Record<number, boolean>>({});
  const [retryNonceById, setRetryNonceById] = useState<Record<number, number>>({});
  const [deleteConflict, setDeleteConflict] = useState<{
    asset: NarrativeAsset;
    message: string;
    references: NarrativeAssetReference[];
  } | null>(null);
  const [busyBindingAssetId, setBusyBindingAssetId] = useState<number | null>(null);
  const [armedUnbind, setArmedUnbind] = useState<{ assetId: number; cueKey: string } | null>(null);
  const [existingCutoutAsset, setExistingCutoutAsset] = useState<NarrativeAsset | null>(null);

  const defaultTagsKey = defaultTags.join(', ');

  // Pre-save image workbench metadata (reset on category change)
  const [customLabel, setCustomLabel] = useState<string>('');
  const [customTags, setCustomTags] = useState<string>(defaultTagsKey);
  const [uploadingCutout, setUploadingCutout] = useState<boolean>(false);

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

  // Auto-disarm SFX cue unbind confirmation after 4s
  useEffect(() => {
    if (!armedUnbind) return;
    const timer = window.setTimeout(() => setArmedUnbind(null), 4000);
    return () => window.clearTimeout(timer);
  }, [armedUnbind]);

  // Reset category-scoped filters & pre-save metadata when switching category
  useEffect(() => {
    setCodecFilter('ALL');
    setTagFilter('ALL');
    setUnassignedOnly(false);
    setArmedUnbind(null);
    setExistingCutoutAsset(null);
    setCustomLabel('');
    setCustomTags('');
  }, [category]);

  useEffect(() => {
    if (defaultTagsKey) {
      setCustomTags(defaultTagsKey);
    }
  }, [defaultTagsKey]);

  const handleAssetsCreated = useCallback(
    (created: NarrativeAsset[]) => {
      if (!created.length) return;
      setAssets((prev) => {
        const existingIds = new Set(prev.map((a) => a.id));
        const fresh = created.filter((c) => !existingIds.has(c.id));
        return [...fresh, ...prev];
      });
      onUploaded?.(created);
      if (category === 'music') {
        void loadRemoteBgmTracks(true);
      } else if (category === 'sfx' || category === 'voice') {
        void loadSfxBank(true);
      }
    },
    [category, onUploaded]
  );

  const fetchSeqRef = useRef<number>(0);

  const fetchAssets = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const list = await adminListNarrativeAssets(category, query, scopeQuery);
      if (fetchSeqRef.current !== seq) return;
      setAssets(list);
      setBrokenById({});
      setThumbFallbackById({});
    } catch (e) {
      if (fetchSeqRef.current !== seq) return;
      setError(e instanceof Error ? e.message : 'Failed to load media library');
    } finally {
      if (fetchSeqRef.current === seq) {
        setLoading(false);
      }
    }
  }, [category, query, scopeQuery]);

  useEffect(() => {
    useAdminAudioStore.getState().stop();
    setDeleteConflict(null);
    const timer = window.setTimeout(() => {
      void fetchAssets();
    }, 160);
    return () => {
      window.clearTimeout(timer);
      fetchSeqRef.current++;
    };
  }, [fetchAssets]);

  useEffect(() => {
    return () => {
      useAdminAudioStore.getState().stop();
    };
  }, []);

  const activeCategoryMeta = useMemo(
    () => CATEGORY_TABS.find((t) => t.id === category) || CATEGORY_TABS[0],
    [category]
  );

  const isAudioCategory = category === 'music' || category === 'voice' || category === 'sfx';
  const effectiveMode: MediaLibraryMode =
    isAudioCategory && mode === 'cutout' ? 'upload' : mode;

  const modeOptions = useMemo(
    () =>
      isAudioCategory
        ? [
            { value: 'browse' as const, label: 'Browse' },
            { value: 'upload' as const, label: 'Batch Upload' },
          ]
        : [
            { value: 'browse' as const, label: 'Browse' },
            { value: 'cutout' as const, label: 'Snip & Upload' },
            { value: 'upload' as const, label: 'Batch Upload' },
          ],
    [isAudioCategory]
  );

  // Dynamic codecs present in loaded assets (falls back to category defaults when empty)
  const codecOptions = useMemo(() => {
    const set = new Set<string>();
    for (const a of assets) {
      set.add(formatCodecBadge(a.mimeType, a.filePath));
    }
    const ordered = Array.from(set).sort();
    return [
      { value: 'ALL', label: 'ALL' },
      ...ordered.map((c) => ({ value: c, label: c })),
    ];
  }, [assets]);

  // Dynamic tags extracted from loaded assets
  const tagOptions = useMemo(() => {
    const tagCounts = new Map<string, number>();
    for (const a of assets) {
      for (const t of a.tags || []) {
        const clean = t.trim();
        if (clean) tagCounts.set(clean, (tagCounts.get(clean) || 0) + 1);
      }
    }
    const sorted = Array.from(tagCounts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    return [
      { value: 'ALL', label: 'All Tags', metaRight: String(assets.length) },
      ...sorted.map(([tag, count]) => ({
        value: tag,
        label: tag,
        metaRight: String(count),
      })),
    ];
  }, [assets]);

  const unassignedSfxCount = useMemo(() => {
    if (category !== 'sfx') return 0;
    return assets.filter((a) => (cuesByAssetId.get(a.id)?.length ?? 0) === 0).length;
  }, [assets, category, cuesByAssetId]);

  const filteredAssets = useMemo(() => {
    return assets.filter((a) => {
      if (codecFilter !== 'ALL' && formatCodecBadge(a.mimeType, a.filePath) !== codecFilter) {
        return false;
      }
      if (tagFilter !== 'ALL' && !(a.tags || []).some((t) => t.trim() === tagFilter)) {
        return false;
      }
      if (category === 'sfx' && unassignedOnly && (cuesByAssetId.get(a.id)?.length ?? 0) > 0) {
        return false;
      }
      return true;
    });
  }, [assets, category, codecFilter, cuesByAssetId, tagFilter, unassignedOnly]);

  const totalBytes = useMemo(
    () => filteredAssets.reduce((sum, a) => sum + (a.fileSizeBytes || 0), 0),
    [filteredAssets]
  );

  const hasActiveFilters =
    query.trim().length > 0 ||
    codecFilter !== 'ALL' ||
    tagFilter !== 'ALL' ||
    (category === 'sfx' && unassignedOnly);

  const handleClearFilters = () => {
    setQuery('');
    setCodecFilter('ALL');
    setTagFilter('ALL');
    setUnassignedOnly(false);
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
    if (!canDelete) return;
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
      // Stop audio if the deleted asset was actively playing
      const audioState = useAdminAudioStore.getState();
      const resolvedUrl = resolveNarrativeMediaUrl(asset.filePath);
      if (
        audioState.activeSrc === asset.filePath ||
        (audioState.resolvedUrl && audioState.resolvedUrl === resolvedUrl)
      ) {
        audioState.stop();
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
    if (!canManageSfxBindings || !cueKey) return;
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
    if (!canManageSfxBindings) return;
    setError(null);
    setArmedUnbind(null);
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

  const sfxCueOptions = useMemo(
    () => [
      ...uiCueSlots.map((slot) => ({
        value: slot.cueKey,
        label: `${slot.cueKey} (${slot.label})`,
        badge: 'UI',
      })),
      ...combatCueSlots.map((slot) => ({
        value: slot.cueKey,
        label: `${slot.cueKey} (${slot.label})`,
        badge: 'COMBAT',
      })),
    ],
    [uiCueSlots, combatCueSlots]
  );

  return (
    <div className="flex-1 min-h-0 h-full w-full flex flex-col overflow-hidden bg-[var(--spa-surface-deck)]">
      {/* Fixed Top Deck Header + Search + Filters */}
      <div className="shrink-0 px-5 py-3 bg-[var(--spa-surface-bulkhead)] border-b-2 border-[var(--spa-border-dim)] flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center gap-2 text-[var(--spa-cyan)] font-display text-sm font-bold uppercase tracking-[0.08em]">
              {activeCategoryMeta.icon}
              <span>{activeCategoryMeta.label}</span>
            </span>
            <span className="px-2 py-0.5 border border-[var(--spa-border-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)] font-mono text-[10px] font-bold uppercase tabular-nums select-text">
              {filteredAssets.length}
              {filteredAssets.length !== assets.length ? ` / ${assets.length}` : ''} ·{' '}
              {formatBytes(totalBytes)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 flex-1 justify-end min-w-[240px]">
            {effectiveMode === 'browse' && (
              <div className="relative flex-1 max-w-xs min-w-[160px]">
                <Search className="size-3.5 text-[var(--spa-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={`Search ${activeCategoryMeta.label.toLowerCase()}...`}
                  aria-label="Search media library"
                  className="h-8 pl-8 pr-7 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] text-xs font-mono text-[var(--spa-text-primary)]"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] cursor-pointer"
                  >
                    <X className="size-3" />
                  </button>
                )}
              </div>
            )}

            <TacticalSegmentedControl
              size="sm"
              accent="cyan"
              value={effectiveMode}
              onValueChange={(next) => onModeChange(next)}
              options={modeOptions}
              ariaLabel="Media library mode"
            />

            <DeckIconButton
              type="button"
              variant="secondary"
              onClick={() => void fetchAssets()}
              ariaLabel="Refresh media library"
              title="Refresh media library"
            >
              <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
            </DeckIconButton>
          </div>
        </div>

        {/* Editor-Local Lane Scope Bar + Filter Bar (Browse mode only) */}
        {effectiveMode === 'browse' && (
          <div className="flex flex-col gap-2 pt-0.5">
            <LaneScopeBar
              compact
              scope={laneScope}
              onScopeChange={setLaneScope}
              authorFilter={authorFilter}
              onAuthorFilterChange={setAuthorFilter}
              sortBy={sortBy}
              onSortChange={setSortBy}
              devAuthors={devAuthors}
              isAdmin={isAdmin}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {codecOptions.length > 2 && (
                <TacticalSegmentedControl
                  size="sm"
                  accent="cyan"
                  value={codecFilter}
                  onValueChange={setCodecFilter}
                  options={codecOptions}
                  ariaLabel="Filter by codec"
                />
              )}

              {tagOptions.length > 1 && (
                <TacticalSelect
                  size="sm"
                  searchable
                  accent="cyan"
                  value={tagFilter}
                  onValueChange={setTagFilter}
                  options={tagOptions}
                  ariaLabel="Filter by tag"
                  className="w-40"
                />
              )}

              {category === 'sfx' && (
                <DeckButton
                  type="button"
                  variant={unassignedOnly ? 'amber' : 'outline'}
                  size="sm"
                  onClick={() => setUnassignedOnly((v) => !v)}
                  title="Show only sound effects not yet assigned to any UI or Combat cue"
                >
                  <span>UNASSIGNED ONLY ({unassignedSfxCount})</span>
                </DeckButton>
              )}

              {hasActiveFilters && (
                <DeckButton type="button" variant="ghost" size="sm" onClick={handleClearFilters}>
                  <X className="size-3" />
                  <span>CLEAR FILTERS</span>
                </DeckButton>
              )}
            </div>

            <span className="text-[10px] font-mono text-[var(--spa-text-muted)]">
              {activeCategoryMeta.hint}
            </span>
            </div>
          </div>
        )}
      </div>

      {/* Scrollable Main Region */}
      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 flex flex-col gap-3.5">
        {/* Error Banner */}
        {error && (
          <div className="px-3 py-2 bg-[var(--spa-danger-dim)] border-2 border-[var(--spa-danger)] text-[var(--spa-text-primary)] text-xs font-mono flex items-center justify-between gap-2">
            <span className="text-[var(--spa-danger)] font-bold">{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              aria-label="Dismiss error"
              className="text-[var(--spa-danger)] hover:text-[var(--spa-text-primary)] cursor-pointer"
            >
              <X className="size-3.5" />
            </button>
          </div>
        )}

        {/* Delete Reference Conflict Banner */}
        {deleteConflict && (
          <div className="p-3 bg-[var(--spa-amber-dim)] border-2 border-[var(--spa-amber)] text-[var(--spa-text-primary)] text-xs font-mono flex flex-col gap-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-[var(--spa-amber-hot)]">
                <AlertTriangle className="size-4 shrink-0" />
                <span>{deleteConflict.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setDeleteConflict(null)}
                aria-label="Dismiss conflict warning"
                className="text-[var(--spa-amber-hot)] hover:text-[var(--spa-text-primary)] cursor-pointer"
              >
                <X className="size-3.5" />
              </button>
            </div>
            {deleteConflict.references.length > 0 && (
              <div className="text-[10px] flex flex-wrap gap-1.5 select-text">
                {deleteConflict.references.map((ref, idx) => (
                  <span
                    key={`${ref.table}_${ref.id}_${idx}`}
                    className="px-1.5 py-0.5 border border-[var(--spa-border-amber)] bg-[var(--spa-surface-well)] text-[var(--spa-amber-hot)] text-[9px] font-mono"
                  >
                    {ref.table}: {ref.label}
                  </span>
                ))}
              </div>
            )}
            <div className="flex items-center gap-2 pt-1">
              <DeckButton
                type="button"
                size="sm"
                variant="danger"
                onClick={() => void handleDelete(deleteConflict.asset, true)}
              >
                FORCE DELETE ANYWAY
              </DeckButton>
              <DeckButton
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setDeleteConflict(null)}
              >
                CANCEL
              </DeckButton>
            </div>
          </div>
        )}

        {/* MODE: PRE-SAVE IMAGE CUTOUT WORKBENCH */}
        {effectiveMode === 'cutout' && !isAudioCategory ? (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)]">
              <label className="flex flex-col gap-1">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--spa-text-secondary)]">
                  Custom Label (Optional)
                </span>
                <Input
                  type="text"
                  value={customLabel}
                  disabled={uploadingCutout}
                  onChange={(e) => setCustomLabel(e.target.value)}
                  placeholder="Defaults to cleaned filename..."
                  className="h-8 rounded-none bg-[var(--spa-bg-obsidian)] border-2 border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] text-xs font-mono text-[var(--spa-text-primary)]"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--spa-text-secondary)]">
                  Tags (Comma-Separated)
                </span>
                <Input
                  type="text"
                  value={customTags}
                  disabled={uploadingCutout}
                  onChange={(e) => setCustomTags(e.target.value)}
                  placeholder="e.g. corsair, commander, hero"
                  className="h-8 rounded-none bg-[var(--spa-bg-obsidian)] border-2 border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] text-xs font-mono text-[var(--spa-text-primary)]"
                />
              </label>
            </div>

            <SmartAssetDropzone
              key={category}
              label={`Pre-Save Snip & Upload · ${activeCategoryMeta.label}`}
              initialFile={initialFile}
              disabled={uploadingCutout}
              defaultMode="solid_key"
              defaultAspect={category === 'portrait' ? 'portrait_3_4' : 'free'}
              maxDim={category === 'portrait' ? 1024 : 1920}
              confirmLabel={
                autoSelectOnUpload && onSelect ? 'Save & Select WebP' : 'Confirm & Upload WebP'
              }
              onCancel={() => {
                onConsumedInitialMedia?.();
                onModeChange('browse');
              }}
              onConfirmFile={async (file, _previewUrl, thumbnail) => {
                setError(null);
                setUploadingCutout(true);
                try {
                  const parsedTags = customTags
                    .split(',')
                    .map((t) => t.trim())
                    .filter(Boolean);
                  const created = await adminUploadNarrativeAsset({
                    file,
                    thumbnail,
                    category,
                    label: customLabel.trim() || cleanLabelFromFilename(file.name),
                    tags: parsedTags,
                    scope: laneScope,
                  });
                  handleAssetsCreated([created]);
                  onConsumedInitialMedia?.();
                  if (autoSelectOnUpload && onSelect) {
                    onSelect(created);
                  } else {
                    setCustomLabel('');
                    setCustomTags('');
                    onModeChange('browse');
                  }
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Failed to upload image asset');
                  throw e;
                } finally {
                  setUploadingCutout(false);
                }
              }}
            />
          </div>
        ) : effectiveMode === 'upload' ? (
          /* MODE: BATCH UPLOAD */
          <div className="flex flex-col gap-3">
            <TacticalMediaSlot
              key={category}
              variant="batch"
              category={category}
              label={`Batch Upload · ${activeCategoryMeta.label}`}
              tags={defaultTags}
              showBatchMeta
              initialFiles={initialFiles}
              onConsumedInitialFiles={onConsumedInitialMedia}
              onBatchUploaded={(created) => {
                handleAssetsCreated(created);
                if (autoSelectOnUpload && onSelect && created.length > 0) {
                  onSelect(created[0]);
                }
              }}
              onError={(msg) => setError(msg)}
            />
          </div>
        ) : loading && assets.length === 0 ? (
          <div className="py-12 text-center font-mono text-xs text-[var(--spa-text-secondary)]">
            Loading {activeCategoryMeta.label.toLowerCase()}...
          </div>
        ) : assets.length === 0 ? (
          <div className="py-12 text-center font-mono text-xs text-[var(--spa-text-muted)] border-2 border-dashed border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] flex flex-col items-center gap-3">
            <span>No {activeCategoryMeta.label.toLowerCase()} uploaded yet.</span>
            <DeckButton
              type="button"
              variant="primary"
              size="sm"
              onClick={() => onModeChange(isAudioCategory ? 'upload' : 'cutout')}
            >
              {isAudioCategory ? (
                <>
                  <UploadCloud className="size-3.5" />
                  <span>Batch Upload {activeCategoryMeta.label}</span>
                </>
              ) : (
                <>
                  <Scissors className="size-3.5" />
                  <span>Snip &amp; Upload {activeCategoryMeta.label}</span>
                </>
              )}
            </DeckButton>
          </div>
        ) : filteredAssets.length === 0 ? (
          <div className="py-12 text-center font-mono text-xs text-[var(--spa-text-muted)] border-2 border-dashed border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] flex flex-col items-center gap-2.5">
            <span>No {activeCategoryMeta.label.toLowerCase()} match the active filters.</span>
            <DeckButton type="button" variant="secondary" size="sm" onClick={handleClearFilters}>
              CLEAR FILTERS
            </DeckButton>
          </div>
        ) : isAudioCategory ? (
          <div className="flex flex-col gap-2">
            {filteredAssets.map((asset) => {
              const codec = formatCodecBadge(asset.mimeType, asset.filePath);
              const boundCues = cuesByAssetId.get(asset.id) ?? [];
              const isSelected = Boolean(currentValue && currentValue === asset.filePath);

              return (
                <div
                  key={asset.id}
                  className={cn(
                    'p-3 border-2 bg-[var(--spa-surface-well)] flex flex-col gap-2 spa-snap',
                    isSelected
                      ? 'border-[var(--spa-emerald)]'
                      : 'border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)]'
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-display text-xs font-bold uppercase tracking-wide text-[var(--spa-text-primary)] truncate select-text">
                          {asset.label}
                        </span>
                        <span
                          className={cn(
                            'h-4 px-1.5 inline-flex items-center border font-mono text-[9px] font-bold uppercase',
                            codec === 'OPUS'
                              ? 'border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)]'
                              : 'border-[var(--spa-border-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)]'
                          )}
                        >
                          {codec}
                        </span>

                        {category === 'sfx' &&
                          boundCues.map((cueKey) => {
                            if (!canManageSfxBindings) {
                              return (
                                <span
                                  key={cueKey}
                                  className="inline-flex items-center h-4 px-1.5 text-[9px] font-mono border border-[var(--spa-border-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]"
                                >
                                  {cueKey}
                                </span>
                              );
                            }
                            const isArmed =
                              armedUnbind?.assetId === asset.id &&
                              armedUnbind?.cueKey === cueKey;
                            if (isArmed) {
                              return (
                                <span
                                  key={cueKey}
                                  className="inline-flex items-center gap-1 h-5 px-1.5 border border-[var(--spa-danger)] bg-[var(--spa-surface-void)] font-mono text-[9px] font-bold uppercase"
                                >
                                  <span className="text-[var(--spa-danger)]">UNBIND {cueKey}?</span>
                                  <button
                                    type="button"
                                    disabled={busyBindingAssetId === asset.id}
                                    onClick={() => void handleUnbindSfxCue(cueKey, asset.id)}
                                    className="px-1 bg-[var(--spa-danger)] text-[#06070a] font-bold cursor-pointer disabled:opacity-40"
                                  >
                                    [YES]
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setArmedUnbind(null)}
                                    className="px-1 border border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] cursor-pointer"
                                  >
                                    [NO]
                                  </button>
                                </span>
                              );
                            }
                            return (
                              <button
                                key={cueKey}
                                type="button"
                                onClick={() => setArmedUnbind({ assetId: asset.id, cueKey })}
                                title={`Click to arm unbind for ${cueKey} (reverts to built-in synth)`}
                                className="inline-flex items-center gap-1 h-4 px-1.5 text-[9px] font-mono border border-[var(--spa-border-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)] hover:bg-[var(--spa-danger-dim)] hover:border-[var(--spa-danger)] hover:text-[var(--spa-danger)] spa-snap cursor-pointer"
                              >
                                <span>{cueKey}</span>
                                <X className="size-2.5" />
                              </button>
                            );
                          })}

                        {asset.tags?.map((tag) => (
                          <span
                            key={tag}
                            className="h-4 px-1.5 inline-flex items-center border border-[var(--spa-border-dim)] bg-[var(--spa-surface-deck)] font-mono text-[9px] text-[var(--spa-text-secondary)]"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                      <div
                        className="text-[10px] font-mono text-[var(--spa-text-muted)] truncate select-text mt-0.5 tabular-nums"
                        title={asset.filePath}
                      >
                        {formatDurationMs(asset.durationMs)} · {formatBytes(asset.fileSizeBytes)} ·{' '}
                        {asset.filePath}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {onSelect && (
                        <DeckButton
                          type="button"
                          size="sm"
                          variant={isSelected ? 'emerald' : 'primary'}
                          onClick={() => onSelect(asset)}
                        >
                          {isSelected ? 'ASSIGNED' : 'SELECT'}
                        </DeckButton>
                      )}

                      {category === 'sfx' && canManageSfxBindings && (
                        <TacticalSelect
                          size="sm"
                          searchable
                          accent="cyan"
                          value=""
                          placeholder="+ Assign Cue..."
                          disabled={busyBindingAssetId === asset.id}
                          ariaLabel={`Assign ${asset.label} to SFX cue`}
                          onValueChange={(cueKey) => {
                            if (cueKey) {
                              void handleAssignSfxCue(asset, cueKey);
                            }
                          }}
                          options={sfxCueOptions}
                          className="w-48"
                        />
                      )}

                      <DeckIconButton
                        type="button"
                        variant="secondary"
                        onClick={() => void handleCopyPath(asset)}
                        title="Copy stored asset URL/path"
                        ariaLabel={`Copy URL for ${asset.label}`}
                      >
                        {copiedId === asset.id ? (
                          <Check className="size-3.5 text-[var(--spa-emerald)]" />
                        ) : (
                          <Copy className="size-3.5" />
                        )}
                      </DeckIconButton>

                      {canDelete && (
                        <InlineConfirmArm
                          iconOnly
                          confirmPrompt="DEL?"
                          ariaLabel={`Delete ${asset.label}`}
                          onConfirm={() => void handleDelete(asset, false)}
                        />
                      )}
                    </div>
                  </div>

                  {/* Singleton Broadcast Audio Audition Strip */}
                  <TacticalAudioStrip
                    src={asset.filePath}
                    compact
                    showRadioToggle={category === 'voice'}
                    showVolume
                  />
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
            {filteredAssets.map((asset) => {
              const useThumb = Boolean(asset.thumbnailPath && !thumbFallbackById[asset.id]);
              const rawDisplayPath = useThumb ? asset.thumbnailPath! : asset.filePath;
              const baseUrl = resolveNarrativeMediaUrl(rawDisplayPath);
              const retryNonce = retryNonceById[asset.id] || 0;
              const url = withMediaRetryParam(baseUrl, retryNonce);
              const brokenUrl = brokenById[asset.id];
              const codec = formatCodecBadge(asset.mimeType, asset.filePath);
              const isSelected = Boolean(currentValue && currentValue === asset.filePath);

              return (
                <div
                  key={asset.id}
                  draggable={!brokenUrl}
                  onDragStart={(e) => {
                    if (brokenUrl) return;
                    const haystack = `${asset.label || ''} ${(asset.tags || []).join(' ')}`.toLowerCase();
                    const inferredKind =
                      /(vfx|fx|explos|blast|flare|beam|spark|glow|smoke|fire|laser|muzzle|shield)/.test(
                        haystack
                      )
                        ? 'vfx'
                        : 'prop';
                    e.dataTransfer.setData(
                      'application/x-spa-cutscene-asset',
                      JSON.stringify({
                        kind: inferredKind,
                        asset_url: asset.filePath,
                        label: asset.label,
                      })
                    );
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  onDoubleClick={() => {
                    if (onSelect) onSelect(asset);
                  }}
                  title="Drag onto Cutscene Stage to spawn layer, or double-click to select"
                  className={cn(
                    'rounded-none overflow-hidden border-2 bg-[var(--spa-surface-well)] flex flex-col spa-snap',
                    isSelected
                      ? 'border-[var(--spa-emerald)]'
                      : 'border-[var(--spa-border-dim)] hover:border-[var(--spa-cyan)]',
                    onSelect ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
                  )}
                >
                  {brokenUrl ? (
                    <div
                      className={cn(
                        'w-full bg-[var(--spa-danger-dim)] p-3 flex flex-col items-center justify-center text-center gap-1.5',
                        category === 'backdrop' ? 'aspect-video' : 'aspect-[5/6]'
                      )}
                    >
                      <ImageOff className="size-5 text-[var(--spa-danger)]" />
                      <span className="text-[10px] font-mono text-[var(--spa-danger)] uppercase font-bold">
                        Load Failed
                      </span>
                      <DeckButton
                        type="button"
                        size="sm"
                        variant="secondary"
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
                        RETRY
                      </DeckButton>
                    </div>
                  ) : (
                    <div
                      className={cn(
                        'relative w-full overflow-hidden bg-[var(--spa-surface-void)]',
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
                      {isSelected && (
                        <span className="absolute top-1.5 left-1.5 h-4 px-1.5 inline-flex items-center gap-1 font-mono text-[8px] font-bold uppercase bg-[var(--spa-emerald)] text-[#06070a]">
                          <Check className="size-2.5" />
                          <span>ASSIGNED</span>
                        </span>
                      )}
                      <span className="absolute top-1.5 right-1.5 h-4 px-1.5 inline-flex items-center font-mono text-[8px] font-bold uppercase bg-[var(--spa-surface-void)]/90 border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)]">
                        {codec}
                        {useThumb ? ' · THUMB' : ''}
                      </span>
                    </div>
                  )}

                  <div className="p-2.5 flex flex-col gap-1.5 border-t border-[var(--spa-border-dim)]">
                    <div
                      className="font-display text-[11px] font-bold uppercase text-[var(--spa-text-primary)] truncate select-text"
                      title={asset.label}
                    >
                      {asset.label}
                    </div>
                    {asset.tags && asset.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {asset.tags.slice(0, 3).map((tag) => (
                          <span
                            key={tag}
                            className="px-1 py-0.5 border border-[var(--spa-border-dim)] bg-[var(--spa-surface-deck)] font-mono text-[8px] text-[var(--spa-text-muted)]"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-[var(--spa-text-muted)] tabular-nums">
                      <span className="select-text">{formatBytes(asset.fileSizeBytes)}</span>
                      <div className="flex items-center gap-1">
                        <DeckIconButton
                          type="button"
                          variant="secondary"
                          onClick={() => setExistingCutoutAsset(asset)}
                          title="Remove background / alpha cutout"
                          ariaLabel={`Alpha cutout for ${asset.label}`}
                        >
                          <Scissors className="size-3 text-[var(--spa-cyan)]" />
                        </DeckIconButton>
                        <DeckIconButton
                          type="button"
                          variant="secondary"
                          onClick={() => void handleCopyPath(asset)}
                          title="Copy URL"
                          ariaLabel={`Copy URL for ${asset.label}`}
                        >
                          {copiedId === asset.id ? (
                            <Check className="size-3 text-[var(--spa-emerald)]" />
                          ) : (
                            <Copy className="size-3" />
                          )}
                        </DeckIconButton>
                        {(canDelete || asset.isPublished === false) && (
                          <InlineConfirmArm
                            iconOnly
                            confirmPrompt="DEL?"
                            ariaLabel={`Delete ${asset.label}`}
                            onConfirm={() => void handleDelete(asset, false)}
                          />
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-[var(--spa-border-dim)]/60 font-mono text-[9px]">
                      {asset.isPublished !== false ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              void adminCloneNarrativeAssetToDraft(asset.id)
                                .then(() => setLaneScope('drafts'))
                                .catch((e) => setError(e instanceof Error ? e.message : String(e)));
                            }}
                            className="px-1.5 py-0.5 border border-cyan-400/50 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20 uppercase cursor-pointer"
                          >
                            Clone Draft
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => {
                                void adminDeactivateNarrativeAsset(asset.id)
                                  .then(() => fetchAssets())
                                  .catch((e) => setError(e instanceof Error ? e.message : String(e)));
                              }}
                              className="px-1.5 py-0.5 border border-rose-400/50 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20 uppercase cursor-pointer"
                            >
                              Deactivate
                            </button>
                          )}
                        </>
                      ) : (
                        <>
                          <label className="inline-flex items-center gap-1 px-1.5 py-0.5 border border-amber-400/40 bg-black/30 text-amber-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(asset.isSandboxActive)}
                              onChange={(e) => {
                                const next = e.target.checked;
                                void adminSetNarrativeAssetSandboxActive(asset.id, next)
                                  .then(() =>
                                    setAssets((prev) =>
                                      prev.map((x) =>
                                        x.id === asset.id ? { ...x, isSandboxActive: next } : x
                                      )
                                    )
                                  )
                                  .catch((err) => setError(err instanceof Error ? err.message : String(err)));
                              }}
                              className="spa-checkbox-skin spa-checkbox-skin-amber"
                            />
                            <span>SANDBOX</span>
                          </label>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => {
                                void adminPublishNarrativeAsset(asset.id)
                                  .then(() => fetchAssets())
                                  .catch((e) => setError(e instanceof Error ? e.message : String(e)));
                              }}
                              className="px-1.5 py-0.5 border border-emerald-400/60 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/35 uppercase cursor-pointer"
                            >
                              Publish
                            </button>
                          )}
                        </>
                      )}
                    </div>
                    {onSelect && (
                      <DeckButton
                        type="button"
                        size="sm"
                        variant={isSelected ? 'emerald' : 'primary'}
                        onClick={() => onSelect(asset)}
                        className="w-full mt-0.5"
                      >
                        {isSelected ? 'ASSIGNED' : 'SELECT'}
                      </DeckButton>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {existingCutoutAsset && !isAudioCategory && (
        <AlphaCutoutDialog
          open={Boolean(existingCutoutAsset)}
          onOpenChange={(open) => {
            if (!open) setExistingCutoutAsset(null);
          }}
          title={`Alpha Cutout — ${existingCutoutAsset.label}`}
          sourceUrl={resolveNarrativeMediaUrl(existingCutoutAsset.filePath)}
          sourceFilename={`${existingCutoutAsset.slug || existingCutoutAsset.label}.webp`}
          defaultMode="solid_key"
          defaultAspect={category === 'portrait' ? 'portrait_3_4' : 'free'}
          maxDim={category === 'portrait' ? 1024 : 1920}
          confirmLabel={
            autoSelectOnUpload && onSelect ? 'Save & Select Cutout' : 'Upload Cutout Copy'
          }
          onConfirm={async (file, thumbnail) => {
            const created = await adminUploadNarrativeAsset({
              file,
              thumbnail,
              category,
              label: `${existingCutoutAsset.label} (Cutout)`,
              tags: existingCutoutAsset.tags,
            });
            handleAssetsCreated([created]);
            if (autoSelectOnUpload && onSelect) {
              onSelect(created);
            }
          }}
        />
      )}
    </div>
  );
};
