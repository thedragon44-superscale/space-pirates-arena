// src/components/admin/campaign/cutsceneSequencer/CutsceneSequencerPanel.tsx
// Panel 2 of Admin Campaign Builder: Full-bleed WYSIWYG Cutscene Canvas with
// combined draggable/resizable Floating Beat Studio Window and Floating Dialogue Writer.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import {
  CampaignAdminSnapshot,
  StudioMediaListing,
  adminCloneCutsceneToDraft,
  adminDeactivateCutscene,
  adminDeleteCutscene,
  adminPublishCutscene,
  adminSaveCutscene,
  adminSetCutsceneSandboxActive,
} from '../../../../services/campaignAdminService';
import {
  Cutscene,
  CutsceneBeat,
  CutsceneBottomDeck,
  CutsceneSpeechBubble,
  CutsceneStageCue,
  CutsceneStageLayer,
  NarrativeCharacter,
} from '../../../../services/campaignService';
import {
  AdminConfirmDialog,
  type ContentScopeQuery,
  type DevAuthorOption,
  DraftActionBar,
  type LaneScope,
  LaneScopeBar,
  type LaneSortBy,
  UnsavedChangesGuardDialog,
  WorkbenchCommitBar,
  useUndoStack,
} from '../../ui';
import { useMediaLibraryStore } from '@/stores/useMediaLibraryStore';
import {
  DEFAULT_DIALOGUE_WRITER_STATE,
  DialogueWriterWindowState,
  FloatingDialogueWriter,
} from '../FloatingDialogueWriter';
import { CutsceneMetadataHeader } from './CutsceneMetadataHeader';
import { CutsceneRosterRail } from './CutsceneRosterRail';
import { CutsceneStageZone } from './CutsceneStageZone';
import {
  BeatStudioWindowState,
  DEFAULT_BEAT_STUDIO_WINDOW_STATE,
  FloatingBeatStudioWindow,
} from './FloatingBeatStudioWindow';
import { QuickScriptPasteDialog } from './QuickScriptPasteDialog';
import {
  CutsceneAssetDragPayload,
  ParsedScriptLine,
  SelectedStageItem,
  cloneBeatWithFreshIds,
  cloneCutscene,
  createBlankBeat,
  createStudioItemId,
  inferAssetLayerKind,
} from './sequencerUtils';
import { useInlineCutscenePreview } from './useInlineCutscenePreview';

export interface CutsceneSequencerPanelProps {
  snapshot: CampaignAdminSnapshot;
  media: StudioMediaListing;
  refreshNonce?: number;
  onSnapshotUpdated: (next: CampaignAdminSnapshot) => void;
  onMediaRefresh?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  isAdmin?: boolean;
  laneScope?: LaneScope;
  onLaneScopeChange?: (next: LaneScope) => void;
  authorFilter?: number | null;
  onAuthorFilterChange?: (next: number | null) => void;
  sortBy?: LaneSortBy;
  onSortChange?: (next: LaneSortBy) => void;
  devAuthors?: DevAuthorOption[];
  scopeQuery?: ContentScopeQuery;
  onRefreshAll?: () => Promise<void>;
}

const isFormTarget = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  target.closest('input, textarea, select, [contenteditable="true"]') !== null;

export const CutsceneSequencerPanel: React.FC<CutsceneSequencerPanelProps> = ({
  snapshot,
  refreshNonce = 0,
  onSnapshotUpdated,
  onMediaRefresh,
  onDirtyChange,
  isAdmin = true,
  laneScope = 'live',
  onLaneScopeChange,
  authorFilter = null,
  onAuthorFilterChange,
  sortBy = 'updated_desc',
  onSortChange,
  devAuthors = [],
  scopeQuery,
  onRefreshAll,
}) => {
  const workspaceBoundsRef = useRef<HTMLDivElement | null>(null);

  const [selectedId, setSelectedId] = useState<number>(snapshot.cutscenes[0]?.id || 0);
  const [cutscenesRailOpen, setCutscenesRailOpen] = useState<boolean>(true);
  const draftStack = useUndoStack<Cutscene | null>(
    snapshot.cutscenes[0] ? cloneCutscene(snapshot.cutscenes[0]) : null
  );
  const draft = draftStack.state;

  const [selectedBeatIdx, setSelectedBeatIdx] = useState<number>(0);
  const [selectedStageItem, setSelectedStageItem] = useState<SelectedStageItem>(null);
  const [invalidCueMap, setInvalidCueMap] = useState<Record<number, boolean>>({});
  const [deleteDialogOpen, setDeleteDialogOpen] = useState<boolean>(false);
  const [pendingSelect, setPendingSelect] = useState<
    { kind: 'id'; id: number } | { kind: 'new' } | null
  >(null);

  // Floating Beat Studio window state (combined Beats + Layer Stack + Inspector + Cues)
  const [beatStudioOpen, setBeatStudioOpen] = useState<boolean>(true);
  const [beatStudioState, setBeatStudioState] = useState<BeatStudioWindowState>(
    DEFAULT_BEAT_STUDIO_WINDOW_STATE
  );

  // Floating Dialogue Writer window state
  const [writerOpen, setWriterOpen] = useState<boolean>(false);
  const [writerWindowState, setWriterWindowState] = useState<DialogueWriterWindowState>(
    DEFAULT_DIALOGUE_WRITER_STATE
  );
  const [writerFocusNonce, setWriterFocusNonce] = useState<number>(0);

  // Coordinate z-index focus between the two floating windows (both below Base UI z-50+ portals)
  const [focusedWindow, setFocusedWindow] = useState<'studio' | 'writer'>('studio');

  // Quick Script Paste dialog state
  const [pasteDialogOpen, setPasteDialogOpen] = useState<boolean>(false);

  const [busy, setBusy] = useState<boolean>(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const {
    isPlayingPreview,
    revealedCount,
    previewShaking,
    previewTypingDone,
    startInlinePreview,
    stopInlinePreview,
    handlePreviewAdvance,
  } = useInlineCutscenePreview({
    draft,
    selectedBeatIdx,
    setSelectedBeatIdx,
  });

  const savedCutscene = useMemo(
    () => (selectedId > 0 ? snapshot.cutscenes.find((c) => c.id === selectedId) ?? null : null),
    [selectedId, snapshot.cutscenes]
  );

  useEffect(() => {
    if (selectedId === 0) return;
    if (savedCutscene) {
      draftStack.reset(cloneCutscene(savedCutscene));
      setInvalidCueMap({});
      setSelectedBeatIdx(0);
    } else {
      const fallback = snapshot.cutscenes[0] ?? null;
      setSelectedId(fallback?.id || 0);
      draftStack.reset(fallback ? cloneCutscene(fallback) : null);
      setInvalidCueMap({});
      setSelectedBeatIdx(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, savedCutscene, refreshNonce]);

  useEffect(() => {
    setSelectedStageItem(null);
  }, [selectedId, selectedBeatIdx]);

  useEffect(() => {
    if (!draft) return;
    if (draft.beats.length === 0) {
      if (selectedBeatIdx !== 0) setSelectedBeatIdx(0);
    } else if (selectedBeatIdx >= draft.beats.length) {
      setSelectedBeatIdx(draft.beats.length - 1);
    }
  }, [draft, selectedBeatIdx]);

  const dirtyCount = useMemo(() => {
    if (!draft) return 0;
    if (!savedCutscene) return 1;
    const baseline = cloneCutscene(savedCutscene);
    let changes = 0;
    if (draft.slug !== baseline.slug) changes++;
    if (draft.title !== baseline.title) changes++;
    if (draft.defaultBackdropPath !== baseline.defaultBackdropPath) changes++;
    if (draft.musicTrack !== baseline.musicTrack) changes++;
    if (JSON.stringify(draft.beats) !== JSON.stringify(baseline.beats)) changes++;
    return changes;
  }, [draft, savedCutscene]);

  const hasInvalidJson = useMemo(
    () => Object.values(invalidCueMap).some(Boolean),
    [invalidCueMap]
  );

  useEffect(() => {
    onDirtyChange?.(dirtyCount > 0);
  }, [dirtyCount, onDirtyChange]);

  useEffect(() => {
    return () => {
      onDirtyChange?.(false);
    };
  }, [onDirtyChange]);

  const updateDraft = useCallback(
    (updater: (prev: Cutscene) => Cutscene) => {
      draftStack.push((prev) => (prev ? updater(prev) : prev));
      setMsg(null);
    },
    [draftStack]
  );

  // New cutscene starts on a truly blank canvas (solid dark matte, empty layers/bubbles, hidden deck)
  const executeSelect = (target: { kind: 'id'; id: number } | { kind: 'new' }) => {
    stopInlinePreview();
    setMsg(null);
    setErr(null);
    setInvalidCueMap({});
    setSelectedBeatIdx(0);
    setSelectedStageItem(null);
    if (target.kind === 'id') {
      setSelectedId(target.id);
    } else {
      setSelectedId(0);
      draftStack.reset({
        id: 0,
        slug: `cutscene_${Date.now().toString(36)}`,
        title: 'New Cutscene',
        defaultBackdropPath: 'blank',
        musicTrack: '',
        beats: [createBlankBeat(0, 1)],
      });
    }
  };

  const requestSelect = (target: { kind: 'id'; id: number } | { kind: 'new' }) => {
    if (target.kind === 'id' && target.id === selectedId) return;
    if (dirtyCount > 0) {
      setPendingSelect(target);
      return;
    }
    executeSelect(target);
  };

  const updateBeat = useCallback(
    (idx: number, patch: Partial<CutsceneBeat>) => {
      updateDraft((prev) => ({
        ...prev,
        beats: prev.beats.map((b, i) => (i === idx ? { ...b, ...patch } : b)),
      }));
    },
    [updateDraft]
  );

  const patchBeatStageCue = useCallback(
    (idx: number, cuePatch: Partial<CutsceneStageCue>) => {
      updateDraft((prev) => {
        const beat = prev.beats[idx];
        if (!beat) return prev;
        const nextCue: CutsceneStageCue = {
          ...((beat.stageCueJson || {}) as CutsceneStageCue),
          ...cuePatch,
        };
        return {
          ...prev,
          beats: prev.beats.map((b, i) => (i === idx ? { ...b, stageCueJson: nextCue } : b)),
        };
      });
    },
    [updateDraft]
  );

  const addBeat = useCallback(() => {
    if (!draft) return;
    const insertAfter =
      draft.beats.length > 0 ? Math.min(selectedBeatIdx, draft.beats.length - 1) : -1;
    const refBeat = insertAfter >= 0 ? draft.beats[insertAfter] : null;
    const refCue = (refBeat?.stageCueJson || {}) as CutsceneStageCue;

    const newBeat = createBlankBeat(draft.id, insertAfter + 2, refCue.backdropOverride);
    const nextIdx = insertAfter + 1;

    updateDraft((prev) => {
      const next = [...prev.beats];
      next.splice(nextIdx, 0, newBeat);
      return { ...prev, beats: next.map((b, i) => ({ ...b, beatOrder: i + 1 })) };
    });
    setSelectedBeatIdx(nextIdx);
    setSelectedStageItem(null);
    setWriterFocusNonce((n) => n + 1);
  }, [draft, selectedBeatIdx, updateDraft]);

  const duplicateBeat = useCallback(
    (idx: number) => {
      if (!draft || !draft.beats[idx]) return;
      const copy = cloneBeatWithFreshIds(draft.beats[idx], { keepBubbles: true });
      const nextIdx = idx + 1;
      updateDraft((prev) => {
        const next = [...prev.beats];
        next.splice(nextIdx, 0, copy);
        return { ...prev, beats: next.map((b, i) => ({ ...b, beatOrder: i + 1 })) };
      });
      setSelectedBeatIdx(nextIdx);
    },
    [draft, updateDraft]
  );

  // Studio Layer & Bubble CRUD helpers
  const spawnAssetLayer = useCallback(
    (payload: CutsceneAssetDragPayload, xPct = 50, yPct = 58) => {
      if (!draft || !draft.beats[selectedBeatIdx]) return;
      const beat = draft.beats[selectedBeatIdx];
      const existing = beat.layers || [];
      const maxZ = existing.reduce((m, l) => Math.max(m, l.z_index ?? 0), 0);
      const newLayer: CutsceneStageLayer = {
        id: createStudioItemId('lyr'),
        kind: payload.kind,
        asset_url: payload.asset_url,
        ...(payload.pilot_id ? { pilot_id: payload.pilot_id } : {}),
        ...(payload.emote ? { emote: payload.emote } : {}),
        x: xPct,
        y: yPct,
        scale: 1.0,
        rotation: 0,
        flip_x: false,
        opacity: 1,
        z_index: existing.length === 0 ? 1 : maxZ + 1,
        blend_mode: payload.kind === 'vfx' ? 'screen' : 'normal',
      };
      updateBeat(selectedBeatIdx, { layers: [...existing, newLayer] });
      setSelectedStageItem({ kind: 'layer', id: newLayer.id });
    },
    [draft, selectedBeatIdx, updateBeat]
  );

  const spawnCharacterLayerCentered = useCallback(
    (ch: NarrativeCharacter) => {
      const existingCount = draft?.beats[selectedBeatIdx]?.layers?.length ?? 0;
      const offsetX = Math.min(82, 32 + (existingCount % 4) * 14);
      const defaultEmote = ch.expressions?.[0]?.expressionTag || 'neutral';
      const rawSprite = ch.expressions?.[0]?.spritePath || ch.portraitBasePath || '';
      spawnAssetLayer(
        {
          kind: 'character',
          pilot_id: String(ch.id),
          emote: defaultEmote,
          asset_url: rawSprite,
          label: ch.name,
        },
        offsetX,
        62
      );
    },
    [draft?.beats, selectedBeatIdx, spawnAssetLayer]
  );

  const openMediaPickerForStage = useCallback(() => {
    useMediaLibraryStore.getState().open({
      category: 'portrait',
      lockCategory: false,
      mode: 'browse',
      title: 'Spawn Prop / VFX Layer (Select or Drag onto Stage)',
      autoSelectOnUpload: true,
      onSelect: (asset) => {
        const kind = inferAssetLayerKind(asset.label, asset.tags);
        spawnAssetLayer({ kind, asset_url: asset.filePath, label: asset.label }, 50, 50);
        onMediaRefresh?.();
      },
      onUploaded: () => onMediaRefresh?.(),
    });
  }, [spawnAssetLayer, onMediaRefresh]);

  const updateLayer = useCallback(
    (beatIdx: number, layerId: string, patch: Partial<CutsceneStageLayer>) => {
      updateDraft((prev) => {
        const beat = prev.beats[beatIdx];
        if (!beat || !beat.layers) return prev;
        return {
          ...prev,
          beats: prev.beats.map((b, i) =>
            i === beatIdx
              ? {
                  ...b,
                  layers: (b.layers || []).map((l) =>
                    l.id === layerId ? { ...l, ...patch } : l
                  ),
                }
              : b
          ),
        };
      });
    },
    [updateDraft]
  );

  const duplicateLayer = useCallback(
    (beatIdx: number, layerId: string) => {
      const beat = draft?.beats[beatIdx];
      const src = beat?.layers?.find((l) => l.id === layerId);
      if (!beat || !src) return;
      const existing = beat.layers || [];
      const maxZ = existing.reduce((m, l) => Math.max(m, l.z_index ?? 0), 0);
      const copy: CutsceneStageLayer = {
        ...JSON.parse(JSON.stringify(src)),
        id: createStudioItemId('lyr'),
        x: Math.min(92, src.x + 4),
        y: Math.min(92, src.y + 4),
        z_index: maxZ + 1,
        locked: false,
      };
      updateBeat(beatIdx, { layers: [...existing, copy] });
      setSelectedStageItem({ kind: 'layer', id: copy.id });
    },
    [draft?.beats, updateBeat]
  );

  const deleteLayer = useCallback(
    (beatIdx: number, layerId: string) => {
      const beat = draft?.beats[beatIdx];
      if (!beat?.layers) return;
      const next = beat.layers.filter((l) => l.id !== layerId);
      updateBeat(beatIdx, { layers: next });
      setSelectedStageItem((cur) =>
        cur?.kind === 'layer' && cur.id === layerId ? null : cur
      );
    },
    [draft?.beats, updateBeat]
  );

  const moveLayerZ = useCallback(
    (beatIdx: number, layerId: string, delta: -1 | 1) => {
      const beat = draft?.beats[beatIdx];
      if (!beat?.layers) return;
      const sorted = [...beat.layers].sort((a, b) => (a.z_index ?? 0) - (b.z_index ?? 0));
      const idx = sorted.findIndex((l) => l.id === layerId);
      const target = idx + delta;
      if (idx < 0 || target < 0 || target >= sorted.length) return;
      const tmp = sorted[idx];
      sorted[idx] = sorted[target];
      sorted[target] = tmp;
      const reindexed = sorted.map((l, i) => ({ ...l, z_index: i + 1 }));
      updateBeat(beatIdx, { layers: reindexed });
    },
    [draft?.beats, updateBeat]
  );

  const moveLayerEdgeZ = useCallback(
    (beatIdx: number, layerId: string, edge: 'front' | 'back') => {
      const beat = draft?.beats[beatIdx];
      if (!beat?.layers) return;
      const sorted = [...beat.layers].sort((a, b) => (a.z_index ?? 0) - (b.z_index ?? 0));
      const idx = sorted.findIndex((l) => l.id === layerId);
      if (idx < 0) return;
      const [item] = sorted.splice(idx, 1);
      if (edge === 'front') sorted.push(item);
      else sorted.unshift(item);
      const reindexed = sorted.map((l, i) => ({ ...l, z_index: i + 1 }));
      updateBeat(beatIdx, { layers: reindexed });
    },
    [draft?.beats, updateBeat]
  );

  // Drag-and-drop reorder in descending visual stack order (top of list = highest z_index)
  const reorderLayerBefore = useCallback(
    (beatIdx: number, draggedId: string, targetId: string) => {
      const beat = draft?.beats[beatIdx];
      if (!beat?.layers || draggedId === targetId) return;
      const desc = [...beat.layers].sort((a, b) => (b.z_index ?? 0) - (a.z_index ?? 0));
      const fromIdx = desc.findIndex((l) => l.id === draggedId);
      const toIdx = desc.findIndex((l) => l.id === targetId);
      if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return;
      const [moved] = desc.splice(fromIdx, 1);
      desc.splice(toIdx, 0, moved);
      const total = desc.length;
      const reindexed = desc.map((l, i) => ({ ...l, z_index: total - i }));
      updateBeat(beatIdx, { layers: reindexed });
    },
    [draft?.beats, updateBeat]
  );

  const addBubble = useCallback(() => {
    const beat = draft?.beats[selectedBeatIdx];
    if (!beat) return;
    const existing = beat.bubbles || [];
    const maxZ = existing.reduce((m, b) => Math.max(m, b.z_index ?? 0), 0);
    const offset = (existing.length % 3) * 8;
    const bx = Math.min(78, 36 + offset);
    const by = Math.min(48, 22 + offset);
    const newBubble: CutsceneSpeechBubble = {
      id: createStudioItemId('bbl'),
      text: 'Incoming transmission...',
      speaker_label: '',
      x: bx,
      y: by,
      max_width: 28,
      z_index: existing.length === 0 ? 1 : maxZ + 1,
      style: 'standard',
      tail: {
        enabled: true,
        tip_x: bx,
        tip_y: Math.min(86, by + 22),
      },
    };
    updateBeat(selectedBeatIdx, { bubbles: [...existing, newBubble] });
    setSelectedStageItem({ kind: 'bubble', id: newBubble.id });
  }, [draft?.beats, selectedBeatIdx, updateBeat]);

  const updateBubble = useCallback(
    (beatIdx: number, bubbleId: string, patch: Partial<CutsceneSpeechBubble>) => {
      updateDraft((prev) => {
        const beat = prev.beats[beatIdx];
        if (!beat || !beat.bubbles) return prev;
        return {
          ...prev,
          beats: prev.beats.map((b, i) =>
            i === beatIdx
              ? {
                  ...b,
                  bubbles: (b.bubbles || []).map((bb) =>
                    bb.id === bubbleId ? { ...bb, ...patch } : bb
                  ),
                }
              : b
          ),
        };
      });
    },
    [updateDraft]
  );

  const duplicateBubble = useCallback(
    (beatIdx: number, bubbleId: string) => {
      const beat = draft?.beats[beatIdx];
      const src = beat?.bubbles?.find((b) => b.id === bubbleId);
      if (!beat || !src) return;
      const existing = beat.bubbles || [];
      const maxZ = existing.reduce((m, b) => Math.max(m, b.z_index ?? 0), 0);
      const dx = 4;
      const dy = 4;
      const copy: CutsceneSpeechBubble = {
        ...JSON.parse(JSON.stringify(src)),
        id: createStudioItemId('bbl'),
        x: Math.min(92, src.x + dx),
        y: Math.min(90, src.y + dy),
        z_index: maxZ + 1,
        tail: src.tail
          ? {
              ...src.tail,
              tip_x: Math.min(96, src.tail.tip_x + dx),
              tip_y: Math.min(96, src.tail.tip_y + dy),
            }
          : { enabled: false, tip_x: src.x, tip_y: src.y + 18 },
      };
      updateBeat(beatIdx, { bubbles: [...existing, copy] });
      setSelectedStageItem({ kind: 'bubble', id: copy.id });
    },
    [draft?.beats, updateBeat]
  );

  const deleteBubble = useCallback(
    (beatIdx: number, bubbleId: string) => {
      const beat = draft?.beats[beatIdx];
      if (!beat?.bubbles) return;
      const next = beat.bubbles.filter((bb) => bb.id !== bubbleId);
      updateBeat(beatIdx, { bubbles: next });
      setSelectedStageItem((cur) =>
        cur?.kind === 'bubble' && cur.id === bubbleId ? null : cur
      );
    },
    [draft?.beats, updateBeat]
  );

  const moveBubbleZ = useCallback(
    (beatIdx: number, bubbleId: string, delta: -1 | 1) => {
      const beat = draft?.beats[beatIdx];
      if (!beat?.bubbles) return;
      const sorted = [...beat.bubbles].sort((a, b) => (a.z_index ?? 0) - (b.z_index ?? 0));
      const idx = sorted.findIndex((b) => b.id === bubbleId);
      const target = idx + delta;
      if (idx < 0 || target < 0 || target >= sorted.length) return;
      const tmp = sorted[idx];
      sorted[idx] = sorted[target];
      sorted[target] = tmp;
      const reindexed = sorted.map((b, i) => ({ ...b, z_index: i + 1 }));
      updateBeat(beatIdx, { bubbles: reindexed });
    },
    [draft?.beats, updateBeat]
  );

  const updateBottomDeck = useCallback(
    (beatIdx: number, deck: CutsceneBottomDeck) => {
      updateDraft((prev) => ({
        ...prev,
        beats: prev.beats.map((b, i) =>
          i === beatIdx ? { ...b, bottom_deck: deck } : b
        ),
      }));
    },
    [updateDraft]
  );

  const moveBeat = useCallback(
    (idx: number, dir: -1 | 1) => {
      if (!draft) return;
      const target = idx + dir;
      if (target < 0 || target >= draft.beats.length) return;
      updateDraft((prev) => {
        const next = [...prev.beats];
        const tmp = next[idx];
        next[idx] = next[target];
        next[target] = tmp;
        return { ...prev, beats: next.map((b, i) => ({ ...b, beatOrder: i + 1 })) };
      });
      setSelectedBeatIdx(target);
      setInvalidCueMap((prev) => {
        const next = { ...prev };
        const a = Boolean(prev[idx]);
        const b = Boolean(prev[target]);
        next[idx] = b;
        next[target] = a;
        return next;
      });
    },
    [draft, updateDraft]
  );

  const removeBeat = useCallback(
    (idx: number) => {
      updateDraft((prev) => ({
        ...prev,
        beats: prev.beats
          .filter((_, i) => i !== idx)
          .map((b, i) => ({ ...b, beatOrder: i + 1 })),
      }));
      setSelectedBeatIdx((cur) => {
        if (idx < cur) return cur - 1;
        return Math.max(0, Math.min(cur, (draft?.beats.length ?? 1) - 2));
      });
      setInvalidCueMap((prev) => {
        const next: Record<number, boolean> = {};
        for (const [k, v] of Object.entries(prev)) {
          const n = Number(k);
          if (n < idx) next[n] = v;
          else if (n > idx) next[n - 1] = v;
        }
        return next;
      });
    },
    [draft?.beats.length, updateDraft]
  );

  const nudgeSelectedStageItem = useCallback(
    (dx: number, dy: number) => {
      const beat = draft?.beats[selectedBeatIdx];
      if (!beat || !selectedStageItem) return;
      if (selectedStageItem.kind === 'layer') {
        const lyr = beat.layers?.find((l) => l.id === selectedStageItem.id);
        if (!lyr || lyr.locked) return;
        updateLayer(selectedBeatIdx, lyr.id, {
          x: Number((lyr.x + dx).toFixed(2)),
          y: Number((lyr.y + dy).toFixed(2)),
        });
      } else {
        const bbl = beat.bubbles?.find((b) => b.id === selectedStageItem.id);
        if (!bbl) return;
        const nextX = Math.max(4, Math.min(96, Number((bbl.x + dx).toFixed(2))));
        const nextY = Math.max(4, Math.min(96, Number((bbl.y + dy).toFixed(2))));
        const appliedDx = nextX - bbl.x;
        const appliedDy = nextY - bbl.y;
        updateBubble(selectedBeatIdx, bbl.id, {
          x: nextX,
          y: nextY,
          tail: bbl.tail
            ? {
                ...bbl.tail,
                tip_x: Math.max(2, Math.min(98, Number((bbl.tail.tip_x + appliedDx).toFixed(2)))),
                tip_y: Math.max(2, Math.min(98, Number((bbl.tail.tip_y + appliedDy).toFixed(2)))),
              }
            : { enabled: false, tip_x: nextX, tip_y: nextY + 18 },
        });
      }
    },
    [draft?.beats, selectedBeatIdx, selectedStageItem, updateLayer, updateBubble]
  );

  // Hotkeys gated whenever any modal/dialog or inline preview is active
  const hotkeysEnabled =
    Boolean(draft) &&
    !pasteDialogOpen &&
    !deleteDialogOpen &&
    pendingSelect === null &&
    !isPlayingPreview;

  useHotkeys(
    'space, enter',
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      handlePreviewAdvance();
    },
    {
      enabled: isPlayingPreview && !pasteDialogOpen && !deleteDialogOpen && pendingSelect === null,
      ignoreEventWhen: (e) =>
        e.repeat ||
        (e.target instanceof HTMLElement &&
          e.target.closest('button, a, input, textarea, select, [role="button"], [role="slider"]') !==
            null),
    },
    [handlePreviewAdvance, isPlayingPreview, pasteDialogOpen, deleteDialogOpen, pendingSelect]
  );

  useHotkeys(
    'escape',
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (isPlayingPreview) {
        stopInlinePreview();
      } else if (selectedStageItem) {
        setSelectedStageItem(null);
      }
    },
    {
      enabled: (isPlayingPreview || Boolean(selectedStageItem)) && !pasteDialogOpen && !deleteDialogOpen && pendingSelect === null,
      enableOnFormTags: isPlayingPreview,
    },
    [stopInlinePreview, isPlayingPreview, selectedStageItem, pasteDialogOpen, deleteDialogOpen, pendingSelect]
  );

  useHotkeys(
    'mod+enter',
    (e) => {
      e.preventDefault();
      addBeat();
    },
    { enabled: hotkeysEnabled, enableOnFormTags: ['INPUT', 'TEXTAREA'] },
    [addBeat, hotkeysEnabled]
  );

  useHotkeys(
    'mod+d',
    (e) => {
      e.preventDefault();
      if (selectedStageItem?.kind === 'layer') {
        duplicateLayer(selectedBeatIdx, selectedStageItem.id);
      } else if (selectedStageItem?.kind === 'bubble') {
        duplicateBubble(selectedBeatIdx, selectedStageItem.id);
      } else {
        duplicateBeat(selectedBeatIdx);
      }
    },
    { enabled: hotkeysEnabled },
    [duplicateLayer, duplicateBubble, duplicateBeat, selectedBeatIdx, selectedStageItem, hotkeysEnabled]
  );

  useHotkeys(
    'delete, backspace',
    (e) => {
      if (!selectedStageItem || isFormTarget(e.target)) return;
      e.preventDefault();
      if (selectedStageItem.kind === 'layer') {
        deleteLayer(selectedBeatIdx, selectedStageItem.id);
      } else {
        deleteBubble(selectedBeatIdx, selectedStageItem.id);
      }
    },
    { enabled: hotkeysEnabled && Boolean(selectedStageItem) },
    [deleteLayer, deleteBubble, selectedBeatIdx, selectedStageItem, hotkeysEnabled]
  );

  useHotkeys(
    'up, down, left, right, shift+up, shift+down, shift+left, shift+right',
    (e) => {
      if (!selectedStageItem || isFormTarget(e.target)) return;
      e.preventDefault();
      const step = e.shiftKey ? 5 : 1;
      if (e.key === 'ArrowUp') nudgeSelectedStageItem(0, -step);
      else if (e.key === 'ArrowDown') nudgeSelectedStageItem(0, step);
      else if (e.key === 'ArrowLeft') nudgeSelectedStageItem(-step, 0);
      else if (e.key === 'ArrowRight') nudgeSelectedStageItem(step, 0);
    },
    { enabled: hotkeysEnabled && Boolean(selectedStageItem) },
    [nudgeSelectedStageItem, selectedStageItem, hotkeysEnabled]
  );

  useHotkeys(
    'alt+up',
    (e) => {
      e.preventDefault();
      moveBeat(selectedBeatIdx, -1);
    },
    { enabled: hotkeysEnabled },
    [moveBeat, selectedBeatIdx, hotkeysEnabled]
  );

  useHotkeys(
    'alt+down',
    (e) => {
      e.preventDefault();
      moveBeat(selectedBeatIdx, 1);
    },
    { enabled: hotkeysEnabled },
    [moveBeat, selectedBeatIdx, hotkeysEnabled]
  );

  const openVoicePickerForBeat = useCallback(
    (idx: number) => {
      const beat = draft?.beats[idx];
      useMediaLibraryStore.getState().open({
        category: 'voice',
        lockCategory: false,
        mode: 'browse',
        title: `Choose Voice Clip (Beat #${idx + 1})`,
        currentValue: beat?.audioPath || '',
        autoSelectOnUpload: true,
        onSelect: (asset) => {
          updateBeat(idx, { audioPath: asset.filePath });
          onMediaRefresh?.();
        },
        onUploaded: () => {
          onMediaRefresh?.();
        },
      });
    },
    [draft?.beats, updateBeat, onMediaRefresh]
  );

  const openDialogueWriterFocused = useCallback(() => {
    setWriterOpen(true);
    setFocusedWindow('writer');
    setWriterWindowState((prev) => ({ ...prev, collapsed: false }));
    setWriterFocusNonce((n) => n + 1);
  }, []);

  // Generate modern layer + speech-bubble beats from pasted script lines
  const applyPastedScript = (
    parsedScriptLines: ParsedScriptLine[],
    mode: 'append' | 'replace'
  ) => {
    if (!draft || parsedScriptLines.length === 0) return;

    const generated: CutsceneBeat[] = parsedScriptLines.map((line, i) => {
      const beat = createBlankBeat(draft.id, i + 1);
      const isRightSide = i % 2 === 1;
      const charX = isRightSide ? 72 : 28;
      const bubbleX = isRightSide ? 54 : 46;

      if (line.matchedChar) {
        const ch = line.matchedChar;
        const matchedExpr = (ch.expressions || []).find(
          (ex) => ex.expressionTag.toLowerCase() === line.expression
        );
        const spriteUrl =
          matchedExpr?.spritePath ||
          ch.expressions?.[0]?.spritePath ||
          ch.portraitBasePath ||
          '';
        beat.layers = [
          {
            id: createStudioItemId('lyr'),
            kind: 'character',
            pilot_id: String(ch.id),
            emote: matchedExpr?.expressionTag || line.expression || 'neutral',
            asset_url: spriteUrl,
            x: charX,
            y: 64,
            scale: 1,
            rotation: 0,
            flip_x: isRightSide,
            opacity: 1,
            z_index: 1,
            blend_mode: 'normal',
          },
        ];
      }

      beat.bubbles = [
        {
          id: createStudioItemId('bbl'),
          text: line.dialogueText,
          speaker_label: line.matchedChar?.name || line.speakerRaw,
          x: bubbleX,
          y: 26,
          max_width: 34,
          z_index: 1,
          style: 'standard',
          tail: {
            enabled: Boolean(line.matchedChar),
            tip_x: charX,
            tip_y: 48,
          },
        },
      ];

      return beat;
    });

    const prevCount = mode === 'append' ? draft.beats.length : 0;
    updateDraft((prev) => {
      const combined = mode === 'append' ? [...prev.beats, ...generated] : generated;
      return {
        ...prev,
        beats: combined.map((b, i) => ({ ...b, beatOrder: i + 1 })),
      };
    });
    setSelectedBeatIdx(prevCount);
    setSelectedStageItem(null);
    setPasteDialogOpen(false);
    setMsg(
      `${mode === 'append' ? 'Appended' : 'Replaced with'} ${generated.length} beat${
        generated.length === 1 ? '' : 's'
      } from script.`
    );
  };

  const isReadOnlyLive = Boolean(!isAdmin && draft && draft.id > 0 && draft.isPublished !== false);

  const handleSave = async (): Promise<boolean> => {
    if (!draft || hasInvalidJson || isReadOnlyLive) return false;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const preparedBeats = draft.beats.map((b, i) => ({
        ...b,
        beatOrder: i + 1,
        leftCharacterId: null,
        rightCharacterId: null,
        stageCueJson: b.stageCueJson || {},
      }));
      const res = await adminSaveCutscene(
        {
          ...draft,
          id: draft.id > 0 ? draft.id : undefined,
          isPublished: draft.id > 0 ? draft.isPublished : isAdmin && laneScope === 'live',
          beats: preparedBeats,
        },
        scopeQuery
      );
      onSnapshotUpdated(res.snapshot);
      setSelectedId(res.id);
      setMsg(`Saved cutscene "${draft.title}" (${preparedBeats.length} beats).`);
      return true;
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to save cutscene');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!draft || draft.id <= 0 || isReadOnlyLive) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await adminDeleteCutscene(draft.id, scopeQuery);
      setDeleteDialogOpen(false);
      onSnapshotUpdated(res.snapshot);
      const nextCs = res.snapshot.cutscenes[0] ?? null;
      setSelectedId(nextCs?.id || 0);
      draftStack.reset(nextCs ? cloneCutscene(nextCs) : null);
      setSelectedBeatIdx(0);
      setMsg('Deleted cutscene.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to delete cutscene');
    } finally {
      setBusy(false);
    }
  };

  const handleCloneCutsceneToDraft = async () => {
    if (!draft || draft.id <= 0) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await adminCloneCutsceneToDraft(draft.id, { scope: 'drafts' });
      onLaneScopeChange?.('drafts');
      onSnapshotUpdated(res.snapshot);
      setSelectedId(res.id);
      setMsg('Cloned cutscene into My Drafts.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to clone cutscene');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleCutsceneSandbox = async (next: boolean) => {
    if (!draft || draft.id <= 0) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await adminSetCutsceneSandboxActive(draft.id, next, scopeQuery);
      onSnapshotUpdated(res.snapshot);
      setMsg(next ? 'Cutscene enabled in Sandbox.' : 'Cutscene disabled in Sandbox.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to update sandbox flag');
    } finally {
      setBusy(false);
    }
  };

  const handlePublishCutscene = async () => {
    if (!draft || draft.id <= 0) return;
    setBusy(true);
    setErr(null);
    try {
      await adminPublishCutscene(draft.id);
      await onRefreshAll?.();
      setMsg('Published cutscene to Live.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to publish cutscene');
    } finally {
      setBusy(false);
    }
  };

  const handleDeactivateCutscene = async () => {
    if (!draft || draft.id <= 0) return;
    setBusy(true);
    setErr(null);
    try {
      await adminDeactivateCutscene(draft.id);
      await onRefreshAll?.();
      setMsg('Deactivated cutscene to Drafts.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to deactivate cutscene');
    } finally {
      setBusy(false);
    }
  };

  const handleDiscard = () => {
    setMsg(null);
    setErr(null);
    setInvalidCueMap({});
    if (savedCutscene) {
      draftStack.reset(cloneCutscene(savedCutscene));
      setSelectedBeatIdx(0);
    } else if (snapshot.cutscenes[0]) {
      setSelectedId(snapshot.cutscenes[0].id);
      draftStack.reset(cloneCutscene(snapshot.cutscenes[0]));
      setSelectedBeatIdx(0);
    }
  };

  const selectedBeat = draft?.beats[selectedBeatIdx] ?? null;
  const selectedBubble =
    selectedBeat?.bubbles && selectedStageItem?.kind === 'bubble'
      ? selectedBeat.bubbles.find((b) => b.id === selectedStageItem.id) ?? null
      : null;

  return (
    <div
      ref={workspaceBoundsRef}
      className="relative flex-1 min-h-0 overflow-hidden flex gap-3"
    >
      {/* Collapsible Left Cutscenes & Cast Roster Rail */}
      {cutscenesRailOpen && (
        <CutsceneRosterRail
          cutscenes={snapshot.cutscenes}
          characters={snapshot.characters}
          selectedId={selectedId}
          onSelect={(id) => requestSelect({ kind: 'id', id })}
          onNew={() => {
            if (!isAdmin && laneScope === 'live') onLaneScopeChange?.('drafts');
            requestSelect({ kind: 'new' });
          }}
          onSpawnCharacterLayer={spawnCharacterLayerCentered}
          headerExtra={
            onLaneScopeChange && onAuthorFilterChange && onSortChange ? (
              <LaneScopeBar
                compact
                scope={laneScope}
                onScopeChange={onLaneScopeChange}
                authorFilter={authorFilter}
                onAuthorFilterChange={onAuthorFilterChange}
                sortBy={sortBy}
                onSortChange={onSortChange}
                devAuthors={devAuthors}
                isAdmin={isAdmin}
              />
            ) : undefined
          }
        />
      )}

      {/* Full-Bleed Cutscene Canvas Studio */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden border-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)]">
        {draft ? (
          <>
            {draft.id > 0 && (
              <DraftActionBar
                item={draft}
                isAdmin={isAdmin}
                busy={busy}
                onCloneToDraft={() => void handleCloneCutsceneToDraft()}
                onToggleSandbox={(next) => void handleToggleCutsceneSandbox(next)}
                onPublish={isAdmin ? () => void handlePublishCutscene() : undefined}
                onDeactivate={isAdmin ? () => void handleDeactivateCutscene() : undefined}
                className="shrink-0 border-x-0 border-t-0"
              />
            )}

            <CutsceneMetadataHeader
              draft={draft}
              cutscenesRailOpen={cutscenesRailOpen}
              onToggleRail={() => setCutscenesRailOpen((v) => !v)}
              onUpdateDraft={updateDraft}
              onMediaRefresh={onMediaRefresh}
              onOpenPasteScript={() => setPasteDialogOpen(true)}
              beatStudioOpen={beatStudioOpen && !beatStudioState.collapsed}
              onToggleBeatStudio={() => {
                if (beatStudioOpen && !beatStudioState.collapsed) {
                  setBeatStudioOpen(false);
                } else {
                  setBeatStudioOpen(true);
                  setBeatStudioState((prev) => ({ ...prev, collapsed: false }));
                  setFocusedWindow('studio');
                }
              }}
              writerOpen={writerOpen && !writerWindowState.collapsed}
              onToggleWriter={() => {
                if (writerOpen && !writerWindowState.collapsed) {
                  setWriterOpen(false);
                } else {
                  openDialogueWriterFocused();
                }
              }}
              isPlayingPreview={isPlayingPreview}
              onTogglePreview={() => {
                if (isPlayingPreview) {
                  stopInlinePreview();
                } else {
                  startInlinePreview();
                }
              }}
              busy={busy || isReadOnlyLive}
              onRequestDelete={() => {
                if (!isReadOnlyLive) setDeleteDialogOpen(true);
              }}
            />

            {/* Full-Width Zoomable 16:9 Stage Canvas (Beats + Beat Studio now float!) */}
            <div className="flex-1 min-h-0 overflow-hidden flex">
              <CutsceneStageZone
                draft={draft}
                selectedBeat={selectedBeat}
                selectedBeatIdx={selectedBeatIdx}
                characters={snapshot.characters}
                isPlayingPreview={isPlayingPreview}
                revealedCount={revealedCount}
                previewTypingDone={previewTypingDone}
                previewShaking={previewShaking}
                selectedStageItem={selectedStageItem}
                onSelectStageItem={setSelectedStageItem}
                onPreviewAdvance={handlePreviewAdvance}
                onStopPreview={stopInlinePreview}
                onOpenDialogueWriter={openDialogueWriterFocused}
                onAddBeat={addBeat}
                onSpawnAssetLayer={spawnAssetLayer}
                onOpenMediaPickerForStage={openMediaPickerForStage}
                onAddBubble={addBubble}
                onUpdateLayer={updateLayer}
                onDuplicateLayer={duplicateLayer}
                onDeleteLayer={deleteLayer}
                onMoveLayerZ={moveLayerZ}
                onUpdateBubble={updateBubble}
                onDeleteBubble={deleteBubble}
              />
            </div>

            {/* Docked Commit Bar */}
            <WorkbenchCommitBar
              dirtyCount={dirtyCount}
              saving={busy}
              hasInvalidJson={hasInvalidJson || !draft.slug.trim() || !draft.title.trim()}
              invalidReason={
                isReadOnlyLive
                  ? 'Live cutscenes are read-only — clone to My Drafts to edit'
                  : hasInvalidJson
                  ? 'Fix invalid Stage Cue JSON before saving'
                  : !draft.slug.trim() || !draft.title.trim()
                  ? 'Slug and Title are required'
                  : null
              }
              commitLabel={isReadOnlyLive ? 'Read-Only' : 'Save Cutscene'}
              commitDisabled={
                busy || isReadOnlyLive || hasInvalidJson || !draft.slug.trim() || !draft.title.trim()
              }
              canUndo={draftStack.canUndo}
              onUndo={draftStack.undo}
              onDiscard={handleDiscard}
              onCommit={() => void handleSave()}
              statusMessage={msg}
              errorMessage={err}
              onDismissToast={() => {
                setMsg(null);
                setErr(null);
              }}
              alwaysVisible
              hotkeysDisabled={!hotkeysEnabled}
            />
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-xs font-mono text-[var(--spa-text-secondary)]">
            Select or create a cutscene to start composing.
          </div>
        )}
      </div>

      {/* Combined Draggable / Resizable / Scrollable Floating Beat Studio Window */}
      {draft && (
        <FloatingBeatStudioWindow
          isOpen={beatStudioOpen}
          onClose={() => setBeatStudioOpen(false)}
          boundsRef={workspaceBoundsRef}
          zIndex={focusedWindow === 'studio' ? 46 : 44}
          onFocus={() => setFocusedWindow('studio')}
          windowState={beatStudioState}
          onWindowStateChange={(patch) =>
            setBeatStudioState((prev) => ({ ...prev, ...patch }))
          }
          selectedId={selectedId}
          beats={draft.beats}
          selectedBeatIdx={selectedBeatIdx}
          characters={snapshot.characters}
          selectedStageItem={selectedStageItem}
          onSelectStageItem={setSelectedStageItem}
          onSelectBeat={setSelectedBeatIdx}
          onAddBeat={addBeat}
          onMoveBeat={moveBeat}
          onDuplicateBeat={duplicateBeat}
          onRemoveBeat={removeBeat}
          onUpdateBeat={updateBeat}
          onPatchBeatStageCue={patchBeatStageCue}
          onSpawnCharacterLayer={spawnCharacterLayerCentered}
          onOpenMediaPickerForStage={openMediaPickerForStage}
          onAddBubble={addBubble}
          onUpdateLayer={updateLayer}
          onDuplicateLayer={duplicateLayer}
          onDeleteLayer={deleteLayer}
          onMoveLayerZ={moveLayerZ}
          onMoveLayerEdgeZ={moveLayerEdgeZ}
          onReorderLayerBefore={reorderLayerBefore}
          onUpdateBubble={updateBubble}
          onDuplicateBubble={duplicateBubble}
          onDeleteBubble={deleteBubble}
          onMoveBubbleZ={moveBubbleZ}
          onUpdateBottomDeck={updateBottomDeck}
          onOpenVoicePicker={openVoicePickerForBeat}
          onCueValidityChange={(idx, valid) =>
            setInvalidCueMap((prev) => ({ ...prev, [idx]: !valid }))
          }
          onMediaRefresh={onMediaRefresh}
        />
      )}

      {/* Floating Dialogue Writer */}
      {draft && (
        <FloatingDialogueWriter
          isOpen={writerOpen}
          onClose={() => setWriterOpen(false)}
          boundsRef={workspaceBoundsRef}
          zIndex={focusedWindow === 'writer' ? 46 : 44}
          onFocus={() => setFocusedWindow('writer')}
          windowState={writerWindowState}
          onWindowStateChange={(patch) =>
            setWriterWindowState((prev) => ({ ...prev, ...patch }))
          }
          beats={draft.beats}
          selectedBeatIdx={selectedBeatIdx}
          selectedBubble={selectedBubble}
          onSelectBeat={setSelectedBeatIdx}
          onUpdateBeat={updateBeat}
          onUpdateBubble={updateBubble}
          onUpdateBottomDeck={updateBottomDeck}
          onAddNextBeat={addBeat}
          onPickVoiceClip={openVoicePickerForBeat}
          focusNonce={writerFocusNonce}
        />
      )}

      {/* Quick Script Paste Bulk Beat Generator Dialog */}
      <QuickScriptPasteDialog
        open={pasteDialogOpen}
        onOpenChange={setPasteDialogOpen}
        characters={snapshot.characters}
        onApply={applyPastedScript}
      />

      <UnsavedChangesGuardDialog
        open={pendingSelect !== null}
        title="Unsaved Cutscene Changes"
        description="You have uncommitted edits in the active cutscene. Save before switching or discard your draft?"
        saving={busy}
        onCancel={() => setPendingSelect(null)}
        onDiscardAndContinue={() => {
          const next = pendingSelect;
          setPendingSelect(null);
          if (next) executeSelect(next);
        }}
        onSaveAndContinue={
          !hasInvalidJson && draft && draft.slug.trim() && draft.title.trim()
            ? async () => {
                const ok = await handleSave();
                if (ok) {
                  const next = pendingSelect;
                  setPendingSelect(null);
                  if (next) executeSelect(next);
                }
              }
            : undefined
        }
      />

      <AdminConfirmDialog
        open={deleteDialogOpen && Boolean(draft)}
        accent="danger"
        title="Delete Cutscene"
        description="Permanently delete this cutscene and all of its ordered beats from PostgreSQL."
        impactItems={
          draft
            ? [
                { label: 'Cutscene', value: draft.title, tone: 'danger' },
                { label: 'Slug', value: draft.slug },
                { label: 'Beats Removed', value: String(draft.beats.length), tone: 'amber' },
              ]
            : undefined
        }
        confirmLabel="Delete Cutscene"
        busy={busy}
        onCancel={() => setDeleteDialogOpen(false)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
};
