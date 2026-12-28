// src/components/admin/campaign/CutsceneSequencerPanel.tsx
// Panel 2 of Admin Campaign Builder: Toonami Broadcast Deck Cutscene Sequencer.
// StageCueBuilder + collapsible ValidatedJsonDrawer, TacticalCombobox (zero <datalist>),
// TacticalAudioStrip beat audition, dirty/undo + WorkbenchCommitBar, and Tier 1/2 confirmations.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  FlipHorizontal2,
  Image as ImageIcon,
  Music,
  Play,
  Plus,
  SlidersHorizontal,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  CampaignAdminSnapshot,
  NarrativeAsset,
  StudioMediaListing,
  adminDeleteCutscene,
  adminListNarrativeAssets,
  adminSaveCutscene,
} from '../../../services/campaignAdminService';
import {
  Cutscene,
  CutsceneBeat,
  CutsceneStageCue,
  SpriteFraming,
} from '../../../services/campaignService';
import { cn } from '@/lib/utils';
import { Textarea } from '@/components/ui/textarea';
import { FullStageCutsceneOverlay } from '../../campaign/FullStageCutsceneOverlay';
import {
  getFactionTheme,
  mergeSpriteFraming,
  resolveExpressionFraming,
} from '../../campaign/factionStyles';
import {
  AdminConfirmDialog,
  DeckButton,
  DeckIconButton,
  InlineConfirmArm,
  StageCueBuilder,
  TacticalAudioStrip,
  TacticalCombobox,
  type TacticalComboboxOption,
  TacticalField,
  TacticalSegmentedControl,
  TacticalSelect,
  UnsavedChangesGuardDialog,
  ValidatedJsonDrawer,
  WorkbenchCommitBar,
  useUndoStack,
} from '../ui';
import { useMediaLibraryStore } from '@/stores/useMediaLibraryStore';

export interface CutsceneSequencerPanelProps {
  snapshot: CampaignAdminSnapshot;
  media: StudioMediaListing;
  refreshNonce?: number;
  onSnapshotUpdated: (next: CampaignAdminSnapshot) => void;
  onMediaRefresh?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

const BACKDROP_PRESETS = [
  'nebula_cyan',
  'nebula_amber',
  'nebula_violet',
  'nebula_gold',
  'nebula_crimson',
];

const NO_CHAR_SENTINEL = '__none__';

const ACTIVE_SIDE_OPTIONS = [
  { value: 'left' as const, label: 'Left Speaks' },
  { value: 'right' as const, label: 'Right Speaks' },
];

function cloneCutscene(c: Cutscene): Cutscene {
  return {
    ...c,
    beats: [...c.beats]
      .sort((a, b) => a.beatOrder - b.beatOrder)
      .map((b) => ({
        ...b,
        stageCueJson: b.stageCueJson ? { ...b.stageCueJson } : {},
      })),
  };
}

export const CutsceneSequencerPanel: React.FC<CutsceneSequencerPanelProps> = ({
  snapshot,
  media,
  refreshNonce = 0,
  onSnapshotUpdated,
  onMediaRefresh,
  onDirtyChange,
}) => {
  const [selectedId, setSelectedId] = useState<number>(snapshot.cutscenes[0]?.id || 0);
  const draftStack = useUndoStack<Cutscene | null>(
    snapshot.cutscenes[0] ? cloneCutscene(snapshot.cutscenes[0]) : null
  );
  const draft = draftStack.state;

  const [invalidCueMap, setInvalidCueMap] = useState<Record<number, boolean>>({});
  const [previewOpen, setPreviewOpen] = useState<boolean>(false);
  const [previewStartBeatIdx, setPreviewStartBeatIdx] = useState<number>(0);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState<boolean>(false);
  const [pendingSelect, setPendingSelect] = useState<{ kind: 'id'; id: number } | { kind: 'new' } | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [voiceAssets, setVoiceAssets] = useState<NarrativeAsset[]>([]);
  const [musicAssets, setMusicAssets] = useState<NarrativeAsset[]>([]);
  const [backdropAssets, setBackdropAssets] = useState<NarrativeAsset[]>([]);

  const loadRegistryMedia = useCallback(async () => {
    try {
      const [voices, tracks, backdrops] = await Promise.all([
        adminListNarrativeAssets('voice'),
        adminListNarrativeAssets('music'),
        adminListNarrativeAssets('backdrop'),
      ]);
      setVoiceAssets(voices);
      setMusicAssets(tracks);
      setBackdropAssets(backdrops);
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    void loadRegistryMedia();
  }, [loadRegistryMedia]);

  const savedCutscene = useMemo(
    () => (selectedId > 0 ? snapshot.cutscenes.find((c) => c.id === selectedId) ?? null : null),
    [selectedId, snapshot.cutscenes]
  );

  useEffect(() => {
    if (selectedId === 0) return;
    if (savedCutscene) {
      draftStack.reset(cloneCutscene(savedCutscene));
      setInvalidCueMap({});
    } else {
      const fallback = snapshot.cutscenes[0] ?? null;
      setSelectedId(fallback?.id || 0);
      draftStack.reset(fallback ? cloneCutscene(fallback) : null);
      setInvalidCueMap({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, savedCutscene, refreshNonce]);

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

  const updateDraft = (updater: (prev: Cutscene) => Cutscene) => {
    draftStack.push((prev) => (prev ? updater(prev) : prev));
    setMsg(null);
  };

  const executeSelect = (target: { kind: 'id'; id: number } | { kind: 'new' }) => {
    setMsg(null);
    setErr(null);
    setInvalidCueMap({});
    if (target.kind === 'id') {
      setSelectedId(target.id);
    } else {
      setSelectedId(0);
      draftStack.reset({
        id: 0,
        slug: `cutscene_${Date.now().toString(36)}`,
        title: 'New Tactical Cutscene',
        defaultBackdropPath: 'nebula_cyan',
        musicTrack: '',
        beats: [
          {
            id: 0,
            cutsceneId: 0,
            beatOrder: 1,
            leftCharacterId: snapshot.characters[0]?.id || null,
            leftExpression: 'neutral',
            rightCharacterId: snapshot.characters[1]?.id || null,
            rightExpression: 'neutral',
            activeSide: 'left',
            dialogueText: 'Commander, stand by for sector briefing.',
            audioPath: '',
            stageCueJson: {},
          },
        ],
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

  const updateBeat = (idx: number, patch: Partial<CutsceneBeat>) => {
    updateDraft((prev) => ({
      ...prev,
      beats: prev.beats.map((b, i) => (i === idx ? { ...b, ...patch } : b)),
    }));
  };

  const updateBeatFraming = (beatIdx: number, side: 'left' | 'right', framing: SpriteFraming) => {
    const key = side === 'left' ? 'leftFraming' : 'rightFraming';
    updateDraft((prev) => {
      const beat = prev.beats[beatIdx];
      if (!beat) return prev;
      const nextCue: CutsceneStageCue = {
        ...((beat.stageCueJson || {}) as CutsceneStageCue),
        [key]: {
          scale: Number(framing.scale.toFixed(2)),
          offsetX: Math.round(framing.offsetX),
          offsetY: Math.round(framing.offsetY),
          flipX: Boolean(framing.flipX),
        },
      };
      return {
        ...prev,
        beats: prev.beats.map((b, i) => (i === beatIdx ? { ...b, stageCueJson: nextCue } : b)),
      };
    });
  };

  const toggleBeatFlip = (beatIdx: number, side: 'left' | 'right') => {
    if (!draft) return;
    const beat = draft.beats[beatIdx];
    if (!beat) return;
    const charId = side === 'left' ? beat.leftCharacterId : beat.rightCharacterId;
    const exprTag = side === 'left' ? beat.leftExpression : beat.rightExpression;
    const ch = snapshot.characters.find((c) => c.id === charId) || null;
    const cue = (beat.stageCueJson || {}) as CutsceneStageCue;
    const current = mergeSpriteFraming(
      resolveExpressionFraming(ch, exprTag, 'stage', side === 'right'),
      side === 'left' ? cue.leftFraming : cue.rightFraming
    );
    updateBeatFraming(beatIdx, side, { ...current, flipX: !current.flipX });
  };

  const formatFramingSummary = (cue: CutsceneStageCue): string | null => {
    const parts: string[] = [];
    if (cue.leftFraming) {
      const f = cue.leftFraming;
      parts.push(`L ${f.scale ?? 1}x${f.flipX ? ' ⇄' : ''}`);
    }
    if (cue.rightFraming) {
      const f = cue.rightFraming;
      parts.push(`R ${f.scale ?? 1}x${f.flipX ? ' ⇄' : ''}`);
    }
    return parts.length > 0 ? parts.join(' · ') : null;
  };

  const moveBeat = (idx: number, dir: -1 | 1) => {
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
    setInvalidCueMap((prev) => {
      const next = { ...prev };
      const a = Boolean(prev[idx]);
      const b = Boolean(prev[target]);
      next[idx] = b;
      next[target] = a;
      return next;
    });
  };

  const addBeat = () => {
    if (!draft) return;
    updateDraft((prev) => {
      const last = prev.beats[prev.beats.length - 1];
      const newBeat: CutsceneBeat = {
        id: 0,
        cutsceneId: prev.id,
        beatOrder: prev.beats.length + 1,
        leftCharacterId: last?.leftCharacterId ?? snapshot.characters[0]?.id ?? null,
        leftExpression: last?.leftExpression || 'neutral',
        rightCharacterId: last?.rightCharacterId ?? snapshot.characters[1]?.id ?? null,
        rightExpression: last?.rightExpression || 'neutral',
        activeSide: last?.activeSide === 'left' ? 'right' : 'left',
        dialogueText: '',
        audioPath: '',
        stageCueJson: {},
      };
      return { ...prev, beats: [...prev.beats, newBeat] };
    });
  };

  const removeBeat = (idx: number) => {
    updateDraft((prev) => ({
      ...prev,
      beats: prev.beats
        .filter((_, i) => i !== idx)
        .map((b, i) => ({ ...b, beatOrder: i + 1 })),
    }));
    setInvalidCueMap((prev) => {
      const next: Record<number, boolean> = {};
      for (const [k, v] of Object.entries(prev)) {
        const n = Number(k);
        if (n < idx) next[n] = v;
        else if (n > idx) next[n - 1] = v;
      }
      return next;
    });
  };

  const handleSave = async (): Promise<boolean> => {
    if (!draft || hasInvalidJson) return false;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const preparedBeats = draft.beats.map((b, i) => ({
        ...b,
        beatOrder: i + 1,
        stageCueJson: b.stageCueJson || {},
      }));
      const res = await adminSaveCutscene({
        ...draft,
        id: draft.id > 0 ? draft.id : undefined,
        beats: preparedBeats,
      });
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
    if (!draft || draft.id <= 0) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await adminDeleteCutscene(draft.id);
      setDeleteDialogOpen(false);
      onSnapshotUpdated(res.snapshot);
      const nextCs = res.snapshot.cutscenes[0] ?? null;
      setSelectedId(nextCs?.id || 0);
      draftStack.reset(nextCs ? cloneCutscene(nextCs) : null);
      setMsg('Deleted cutscene.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to delete cutscene');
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
    } else if (snapshot.cutscenes[0]) {
      setSelectedId(snapshot.cutscenes[0].id);
      draftStack.reset(cloneCutscene(snapshot.cutscenes[0]));
    }
  };

  const leftCharOptions = useMemo(() => {
    return [
      { value: NO_CHAR_SENTINEL, label: 'Left: (None)', colorDot: '#7b8799' },
      ...snapshot.characters.map((c) => ({
        value: String(c.id),
        label: `L: ${c.name}`,
        colorDot: getFactionTheme(c.frameStyle).accentHex,
      })),
    ];
  }, [snapshot.characters]);

  const rightCharOptions = useMemo(() => {
    return [
      { value: NO_CHAR_SENTINEL, label: 'Right: (None)', colorDot: '#7b8799' },
      ...snapshot.characters.map((c) => ({
        value: String(c.id),
        label: `R: ${c.name}`,
        colorDot: getFactionTheme(c.frameStyle).accentHex,
      })),
    ];
  }, [snapshot.characters]);

  const backdropComboboxOptions = useMemo<TacticalComboboxOption[]>(() => {
    const uploaded: TacticalComboboxOption[] = backdropAssets.map((b) => ({
      value: b.filePath,
      label: b.label || b.filePath.split('/').pop() || b.filePath,
      group: 'UPLOADED BACKDROPS',
      meta: b.filePath,
      thumbnailPath: b.thumbnailPath || b.filePath,
    }));
    const presets: TacticalComboboxOption[] = BACKDROP_PRESETS.map((b) => ({
      value: b,
      label: b.replace(/_/g, ' ').toUpperCase(),
      group: 'NEBULA PRESETS',
      dotColor: '#00e5ff',
    }));
    return [...uploaded, ...presets];
  }, [backdropAssets]);

  const getExpressionOptionsForChar = useCallback(
    (charId: number | null): TacticalComboboxOption[] => {
      const tags = new Set<string>(['neutral', 'alert', 'smirk', 'damaged', 'victory']);
      const ch = charId ? snapshot.characters.find((c) => c.id === charId) : null;
      const charTags = new Set<string>();
      for (const ex of ch?.expressions || []) {
        if (ex.expressionTag) {
          tags.add(ex.expressionTag);
          charTags.add(ex.expressionTag);
        }
      }
      return Array.from(tags).map((t) => ({
        value: t,
        label: t.toUpperCase(),
        group: charTags.has(t) ? 'CHARACTER SPRITES' : 'STANDARD TAGS',
        dotColor: charTags.has(t) ? '#00ff88' : '#7b8799',
      }));
    },
    [snapshot.characters]
  );

  const musicComboboxOptions = useMemo<TacticalComboboxOption[]>(() => {
    const uploaded: TacticalComboboxOption[] = musicAssets.map((m) => ({
      value: m.filePath,
      label: m.label || m.filePath.split('/').pop() || m.filePath,
      group: 'UPLOADED MUSIC',
      meta: m.filePath,
      audioPath: m.filePath,
      dotColor: '#ff2e97',
    }));
    return [
      { value: 'none', label: 'NONE (Silent)', group: 'PRESETS', dotColor: '#7b8799' },
      ...uploaded,
    ];
  }, [musicAssets]);

  const voiceComboboxOptions = useMemo<TacticalComboboxOption[]>(() => {
    const seen = new Set<string>();
    const opts: TacticalComboboxOption[] = [];
    for (const a of voiceAssets) {
      if (seen.has(a.filePath)) continue;
      seen.add(a.filePath);
      opts.push({
        value: a.filePath,
        label: a.label || a.filePath.split('/').pop() || a.filePath,
        group: 'UPLOADED VOICE',
        meta: a.filePath,
        audioPath: a.filePath,
        dotColor: '#00ff88',
      });
    }
    for (const f of media.audioFiles) {
      if (seen.has(f)) continue;
      seen.add(f);
      opts.push({
        value: f,
        label: f.split('/').pop() || f,
        group: 'BUNDLED VOICE',
        meta: f,
        audioPath: f,
        dotColor: '#00e5ff',
      });
    }
    return opts;
  }, [voiceAssets, media.audioFiles]);

  return (
    <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left: Cutscene List (Independent Scroll) */}
      <div className="lg:col-span-3 min-h-0 bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] p-4 flex flex-col gap-3 overflow-hidden">
        <div className="shrink-0 flex items-center justify-between border-b-2 border-[var(--spa-border-dim)] pb-2">
          <h3 className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-amber-hot)]">
            Cutscenes ({snapshot.cutscenes.length})
          </h3>
          <DeckButton
            type="button"
            size="sm"
            variant="emerald"
            onClick={() => requestSelect({ kind: 'new' })}
          >
            <Plus className="size-3" />
            <span>New</span>
          </DeckButton>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto pr-1 flex flex-col gap-1.5">
          {snapshot.cutscenes.map((cs) => (
            <button
              key={cs.id}
              type="button"
              onClick={() => requestSelect({ kind: 'id', id: cs.id })}
              className={cn(
                'p-2.5 rounded-none border-2 text-left spa-snap cursor-pointer',
                cs.id === selectedId
                  ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] border-l-4'
                  : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)]'
              )}
            >
              <div className="font-display text-xs font-bold uppercase text-[var(--spa-text-primary)] truncate">
                {cs.title}
              </div>
              <div className="text-[10px] font-mono text-[var(--spa-text-secondary)] truncate mt-0.5 spa-tabular">
                {cs.slug} · {cs.beats.length} beats
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Right: Viewport-Locked Sequencer Editor + Docked WorkbenchCommitBar */}
      <div className="lg:col-span-9 min-h-0 flex flex-col overflow-hidden border-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)]">
        {draft ? (
          <>
            <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-4">
              {/* Metadata Card */}
              <section className="bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
                  <h3 className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)]">
                    Cutscene Metadata &amp; Live Stage Preview
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <DeckButton
                      type="button"
                      size="md"
                      variant="emerald"
                      onClick={() => {
                        setPreviewStartBeatIdx(0);
                        setPreviewOpen(true);
                      }}
                    >
                      <Play className="size-3.5" />
                      <span>Live Preview</span>
                    </DeckButton>
                    {draft.id > 0 && (
                      <DeckIconButton
                        type="button"
                        size="md"
                        variant="danger"
                        disabled={busy}
                        ariaLabel="Delete cutscene"
                        title="Delete Cutscene"
                        onClick={() => setDeleteDialogOpen(true)}
                      >
                        <Trash2 className="size-3.5" />
                      </DeckIconButton>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <TacticalField label="Slug">
                    <input
                      type="text"
                      value={draft.slug}
                      onChange={(e) => updateDraft((p) => ({ ...p, slug: e.target.value }))}
                      className="spa-input-deck h-8 w-full px-2.5 font-mono text-xs"
                    />
                  </TacticalField>

                  <TacticalField label="Title" className="sm:col-span-3">
                    <input
                      type="text"
                      value={draft.title}
                      onChange={(e) => updateDraft((p) => ({ ...p, title: e.target.value }))}
                      className="spa-input-deck h-8 w-full px-2.5 text-xs font-semibold"
                    />
                  </TacticalField>

                  <TacticalField label="Default Backdrop" className="sm:col-span-2">
                    <div className="flex gap-1.5">
                      <div className="flex-1 min-w-0">
                        <TacticalCombobox
                          value={draft.defaultBackdropPath}
                          onChange={(val) =>
                            updateDraft((p) => ({ ...p, defaultBackdropPath: val }))
                          }
                          options={backdropComboboxOptions}
                          creatable
                          createLabelPrefix="PATH"
                          size="sm"
                          placeholder="nebula_cyan or /assets/..."
                          ariaLabel="Default Backdrop"
                        />
                      </div>
                      <DeckButton
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          useMediaLibraryStore.getState().open({
                            category: 'backdrop',
                            lockCategory: false,
                            mode: 'browse',
                            title: 'Choose Cutscene Backdrop',
                            currentValue: draft.defaultBackdropPath,
                            autoSelectOnUpload: true,
                            onSelect: (asset) => {
                              updateDraft((p) => ({ ...p, defaultBackdropPath: asset.filePath }));
                              void loadRegistryMedia();
                              onMediaRefresh?.();
                            },
                            onUploaded: () => {
                              void loadRegistryMedia();
                              onMediaRefresh?.();
                            },
                          })
                        }
                      >
                        <ImageIcon className="size-3" />
                        <span>Library</span>
                      </DeckButton>
                    </div>
                  </TacticalField>

                  <TacticalField label="Cutscene Music Track" className="sm:col-span-2">
                    <div className="flex gap-1.5">
                      <div className="flex-1 min-w-0">
                        <TacticalCombobox
                          value={draft.musicTrack}
                          onChange={(val) => updateDraft((p) => ({ ...p, musicTrack: val }))}
                          options={musicComboboxOptions}
                          creatable
                          createLabelPrefix="TRACK"
                          size="sm"
                          placeholder="none or /assets/narrative/music/..."
                          ariaLabel="Cutscene Music Track"
                        />
                      </div>
                      <DeckButton
                        type="button"
                        size="sm"
                        variant="magenta"
                        onClick={() =>
                          useMediaLibraryStore.getState().open({
                            category: 'music',
                            lockCategory: false,
                            mode: 'browse',
                            title: 'Choose Cutscene Music Track',
                            currentValue: draft.musicTrack,
                            autoSelectOnUpload: true,
                            onSelect: (asset) => {
                              updateDraft((p) => ({ ...p, musicTrack: asset.filePath }));
                              void loadRegistryMedia();
                              onMediaRefresh?.();
                            },
                            onUploaded: () => {
                              void loadRegistryMedia();
                              onMediaRefresh?.();
                            },
                          })
                        }
                      >
                        <Music className="size-3" />
                        <span>Music</span>
                      </DeckButton>
                    </div>
                  </TacticalField>
                </div>
              </section>

              {/* Ordered Beats */}
              <section className="bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between border-b-2 border-[var(--spa-border-dim)] pb-2">
                  <h3 className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-amber-hot)]">
                    Ordered Dialogue Beats ({draft.beats.length})
                  </h3>
                  <DeckButton type="button" size="sm" variant="primary" onClick={addBeat}>
                    <Plus className="size-3" />
                    <span>Add Beat</span>
                  </DeckButton>
                </div>

                <div className="flex flex-col gap-3">
                  {draft.beats.map((beat, idx) => {
                    const cueObj = (beat.stageCueJson || {}) as CutsceneStageCue;
                    const summary = formatFramingSummary(cueObj);
                    const leftChar = beat.leftCharacterId
                      ? snapshot.characters.find((c) => c.id === beat.leftCharacterId) || null
                      : null;
                    const rightChar = beat.rightCharacterId
                      ? snapshot.characters.find((c) => c.id === beat.rightCharacterId) || null
                      : null;
                    const effectiveLeftFlip = mergeSpriteFraming(
                      resolveExpressionFraming(leftChar, beat.leftExpression, 'stage', false),
                      cueObj.leftFraming
                    ).flipX;
                    const effectiveRightFlip = mergeSpriteFraming(
                      resolveExpressionFraming(rightChar, beat.rightExpression, 'stage', true),
                      cueObj.rightFraming
                    ).flipX;
                    return (
                      <div
                        key={beat.id > 0 ? `beat-${beat.id}` : `new-${idx}`}
                        className="p-3.5 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-border-dim)] flex flex-col gap-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 bg-[var(--spa-amber)] text-[#06070a] font-mono text-[10px] font-bold uppercase spa-tabular">
                              BEAT #{idx + 1}
                            </span>

                            <TacticalSegmentedControl
                              value={beat.activeSide}
                              onValueChange={(next) => updateBeat(idx, { activeSide: next })}
                              options={ACTIVE_SIDE_OPTIONS}
                              accent={beat.activeSide === 'left' ? 'emerald' : 'cyan'}
                              size="sm"
                              ariaLabel={`Beat ${idx + 1} Active Speaker`}
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {summary && (
                              <span className="px-1.5 py-0.5 bg-[var(--spa-cyan-dim)] border border-[var(--spa-cyan)] text-[var(--spa-cyan)] text-[9px] font-mono font-bold">
                                {summary}
                              </span>
                            )}
                            {beat.leftCharacterId && (
                              <DeckButton
                                type="button"
                                size="sm"
                                variant={effectiveLeftFlip ? 'emerald' : 'secondary'}
                                onClick={() => toggleBeatFlip(idx, 'left')}
                                title="Flip Left Sprite Horizontally"
                              >
                                <span>L</span>
                                <FlipHorizontal2 className="size-2.5" />
                              </DeckButton>
                            )}
                            {beat.rightCharacterId && (
                              <DeckButton
                                type="button"
                                size="sm"
                                variant={!effectiveRightFlip ? 'cyan' : 'secondary'}
                                onClick={() => toggleBeatFlip(idx, 'right')}
                                title="Flip Right Sprite Horizontally"
                              >
                                <span>R</span>
                                <FlipHorizontal2 className="size-2.5" />
                              </DeckButton>
                            )}
                            <DeckButton
                              type="button"
                              size="sm"
                              variant="amber"
                              onClick={() => {
                                setPreviewStartBeatIdx(idx);
                                setPreviewOpen(true);
                              }}
                              title="Open Live Preview at this beat with framing sliders"
                            >
                              <SlidersHorizontal className="size-2.5" />
                              <span>Frame</span>
                            </DeckButton>
                            <DeckIconButton
                              type="button"
                              size="sm"
                              variant="secondary"
                              disabled={idx === 0}
                              ariaLabel={`Move beat ${idx + 1} up`}
                              onClick={() => moveBeat(idx, -1)}
                            >
                              <ArrowUp className="size-3" />
                            </DeckIconButton>
                            <DeckIconButton
                              type="button"
                              size="sm"
                              variant="secondary"
                              disabled={idx === draft.beats.length - 1}
                              ariaLabel={`Move beat ${idx + 1} down`}
                              onClick={() => moveBeat(idx, 1)}
                            >
                              <ArrowDown className="size-3" />
                            </DeckIconButton>
                            <InlineConfirmArm
                              iconOnly
                              confirmPrompt="DEL?"
                              ariaLabel={`Remove beat ${idx + 1}`}
                              onConfirm={() => removeBeat(idx)}
                            />
                          </div>
                        </div>

                        {/* Speakers & Expressions */}
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-center">
                          <TacticalSelect
                            size="sm"
                            accent="emerald"
                            value={
                              beat.leftCharacterId ? String(beat.leftCharacterId) : NO_CHAR_SENTINEL
                            }
                            options={leftCharOptions}
                            onValueChange={(val) =>
                              updateBeat(idx, {
                                leftCharacterId: val === NO_CHAR_SENTINEL ? null : Number(val),
                              })
                            }
                            ariaLabel={`Beat ${idx + 1} Left Character`}
                          />
                          <TacticalCombobox
                            value={beat.leftExpression}
                            onChange={(val) => updateBeat(idx, { leftExpression: val || 'neutral' })}
                            options={getExpressionOptionsForChar(beat.leftCharacterId)}
                            creatable
                            createLabelPrefix="EXPR"
                            allowClear={false}
                            size="sm"
                            placeholder="Left expr (neutral)"
                            ariaLabel={`Beat ${idx + 1} Left Expression`}
                          />
                          <TacticalSelect
                            size="sm"
                            accent="cyan"
                            value={
                              beat.rightCharacterId
                                ? String(beat.rightCharacterId)
                                : NO_CHAR_SENTINEL
                            }
                            options={rightCharOptions}
                            onValueChange={(val) =>
                              updateBeat(idx, {
                                rightCharacterId: val === NO_CHAR_SENTINEL ? null : Number(val),
                              })
                            }
                            ariaLabel={`Beat ${idx + 1} Right Character`}
                          />
                          <TacticalCombobox
                            value={beat.rightExpression}
                            onChange={(val) => updateBeat(idx, { rightExpression: val || 'neutral' })}
                            options={getExpressionOptionsForChar(beat.rightCharacterId)}
                            creatable
                            createLabelPrefix="EXPR"
                            allowClear={false}
                            size="sm"
                            placeholder="Right expr (neutral)"
                            ariaLabel={`Beat ${idx + 1} Right Expression`}
                          />
                        </div>

                        <Textarea
                          rows={2}
                          value={beat.dialogueText}
                          onChange={(e) => updateBeat(idx, { dialogueText: e.target.value })}
                          placeholder="Dialogue text..."
                          className="spa-input-deck min-h-[54px] p-2.5 text-xs resize-y"
                        />

                        {/* Beat Voice Audio Combobox + Strip */}
                        <div className="flex flex-col gap-2">
                          <div className="flex items-center gap-1.5">
                            <div className="flex-1 min-w-0">
                              <TacticalCombobox
                                value={beat.audioPath}
                                onChange={(val) => updateBeat(idx, { audioPath: val })}
                                options={voiceComboboxOptions}
                                creatable
                                createLabelPrefix="CLIP"
                                size="sm"
                                placeholder="Optional voice clip (/assets/narrative/voice/...)"
                                ariaLabel={`Beat ${idx + 1} Voice Clip`}
                              />
                            </div>
                            <DeckButton
                              type="button"
                              size="sm"
                              variant="magenta"
                              onClick={() =>
                                useMediaLibraryStore.getState().open({
                                  category: 'voice',
                                  lockCategory: false,
                                  mode: 'browse',
                                  title: `Assign Voice Clip to Beat #${idx + 1}`,
                                  currentValue: beat.audioPath,
                                  autoSelectOnUpload: true,
                                  onSelect: (asset) => {
                                    updateBeat(idx, { audioPath: asset.filePath });
                                    void loadRegistryMedia();
                                    onMediaRefresh?.();
                                  },
                                  onUploaded: () => {
                                    void loadRegistryMedia();
                                    onMediaRefresh?.();
                                  },
                                })
                              }
                            >
                              <Volume2 className="size-3" />
                              <span>Voice</span>
                            </DeckButton>
                            <DeckButton
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                useMediaLibraryStore.getState().open({
                                  category: 'backdrop',
                                  lockCategory: false,
                                  mode: 'browse',
                                  title: `Choose Backdrop Override for Beat #${idx + 1}`,
                                  currentValue: ((beat.stageCueJson || {}) as CutsceneStageCue)
                                    .backdropOverride,
                                  autoSelectOnUpload: true,
                                  onSelect: (asset) => {
                                    const prevCue = (beat.stageCueJson || {}) as Record<
                                      string,
                                      unknown
                                    >;
                                    updateBeat(idx, {
                                      stageCueJson: { ...prevCue, backdropOverride: asset.filePath },
                                    });
                                    void loadRegistryMedia();
                                    onMediaRefresh?.();
                                  },
                                  onUploaded: () => {
                                    void loadRegistryMedia();
                                    onMediaRefresh?.();
                                  },
                                })
                              }
                              title="Pick backdropOverride from Media Library"
                            >
                              <ImageIcon className="size-3" />
                              <span>Backdrop</span>
                            </DeckButton>
                          </div>

                          {beat.audioPath && (
                            <TacticalAudioStrip
                              src={beat.audioPath}
                              compact
                              defaultRadioFilter={Boolean(cueObj.radioFilter)}
                              showVolume={false}
                            />
                          )}
                        </div>

                        {/* Structured Stage Cue Builder + Raw JSON Inspector */}
                        <div className="pt-2 border-t border-[var(--spa-border-dim)] flex flex-col gap-2">
                          <StageCueBuilder
                            cue={cueObj}
                            backdropOptions={backdropComboboxOptions}
                            onChange={(nextCue) =>
                              updateBeat(idx, { stageCueJson: nextCue as Record<string, unknown> })
                            }
                          />
                          <ValidatedJsonDrawer
                            label={`Beat #${idx + 1} Stage Cue JSON`}
                            value={cueObj as Record<string, unknown>}
                            onChangeValid={(parsed) => {
                              if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                                updateBeat(idx, {
                                  stageCueJson: parsed as Record<string, unknown>,
                                });
                              }
                            }}
                            onValidityChange={(isValid) =>
                              setInvalidCueMap((prev) =>
                                prev[idx] === !isValid ? prev : { ...prev, [idx]: !isValid }
                              )
                            }
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>

            <WorkbenchCommitBar
              alwaysVisible
              dirtyCount={dirtyCount}
              saving={busy}
              hasInvalidJson={hasInvalidJson}
              statusMessage={msg}
              errorMessage={err}
              onDismissToast={() => {
                setMsg(null);
                setErr(null);
              }}
              canUndo={draftStack.canUndo}
              onUndo={() => draftStack.undo()}
              onDiscard={handleDiscard}
              onCommit={() => void handleSave()}
              commitLabel={draft.id > 0 ? 'COMMIT CUTSCENE' : 'CREATE CUTSCENE'}
              hotkeysDisabled={
                previewOpen ||
                deleteDialogOpen ||
                pendingSelect !== null
              }
            />
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-xs font-mono text-[var(--spa-text-muted)]">
            Select a cutscene or click + New to start sequencing.
          </div>
        )}
      </div>

      {/* Live Preview using the REAL FullStageCutsceneOverlay */}
      {previewOpen && draft && (
        <FullStageCutsceneOverlay
          cutscene={draft}
          characters={snapshot.characters}
          previewBadge="LIVE STUDIO PREVIEW"
          initialBeatIdx={previewStartBeatIdx}
          onUpdateBeatFraming={updateBeatFraming}
          onComplete={() => setPreviewOpen(false)}
        />
      )}

      <AdminConfirmDialog
        open={deleteDialogOpen && Boolean(draft)}
        accent="danger"
        title="Delete Cutscene"
        description="Permanently delete this cutscene and all its dialogue beats from PostgreSQL."
        impactItems={
          draft
            ? [
                { label: 'Cutscene', value: draft.title, tone: 'danger' },
                { label: 'Slug', value: draft.slug },
                { label: 'Beats', value: String(draft.beats.length) },
              ]
            : undefined
        }
        confirmLabel="Delete Cutscene"
        busy={busy}
        onCancel={() => setDeleteDialogOpen(false)}
        onConfirm={() => void handleConfirmDelete()}
      />

      <UnsavedChangesGuardDialog
        open={pendingSelect !== null}
        title="Unsaved Cutscene Changes"
        description={`Cutscene "${draft?.title || 'Draft'}" has ${dirtyCount} uncommitted ${dirtyCount === 1 ? 'change' : 'changes'}. Save or discard before switching?`}
        saving={busy}
        canSave={!hasInvalidJson}
        onCancel={() => setPendingSelect(null)}
        onDiscardAndContinue={() => {
          const target = pendingSelect;
          setPendingSelect(null);
          if (target) executeSelect(target);
        }}
        onSaveAndContinue={async () => {
          const target = pendingSelect;
          const ok = await handleSave();
          if (ok && target) {
            setPendingSelect(null);
            executeSelect(target);
          }
        }}
      />
    </div>
  );
};
