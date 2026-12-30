// src/components/admin/campaign/CutsceneSequencerPanel.tsx
// Panel 2 of Admin Campaign Builder: Visual-Novel-Grade WYSIWYG Cutscene Workstation.
// Viewport-locked 3-zone studio: Compact Metadata Bar, Beat Filmstrip, 16:9 Live Stage with
// direct drag/wheel sprite manipulation & Flip/Aura micro-pills, Selected Beat Inspector,
// FloatingDialogueWriter, and Quick Script Paste bulk beat generator.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ClipboardPaste,
  Copy,
  FlipHorizontal2,
  Image as ImageIcon,
  MessageSquareText,
  Music,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { useHotkeys } from 'react-hotkeys-hook';
import { BGM_TRACK_NONE, isLegacyRemovedBgmKey } from '../../../audio/bgmCatalog';
import { narrativeAudio } from '../../../audio/narrativeAudio';
import { spAudio } from '../../../audio/spacePiratesAudio';
import { useSettingsStore } from '../../../config/settingsStore';
import {
  CampaignAdminSnapshot,
  StudioMediaListing,
  adminDeleteCutscene,
  adminSaveCutscene,
} from '../../../services/campaignAdminService';
import {
  Cutscene,
  CutsceneBeat,
  CutsceneStageCue,
  NarrativeCharacter,
  SpriteAuraStyle,
  SpriteFraming,
} from '../../../services/campaignService';
import { resolveNarrativeMediaUrl } from '../../../utils/mediaUrl';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { CutsceneStageCanvas } from '../../campaign/FullStageCutsceneOverlay';
import {
  defaultSpriteFraming,
  getFactionTheme,
  mergeSpriteFraming,
  resolveExpressionFraming,
  resolvePortraitPath,
} from '../../campaign/factionStyles';
import { ColorSwatchPicker } from '../../common/color/ColorSwatchPicker';
import {
  AdminConfirmDialog,
  DeckButton,
  DeckIconButton,
  InlineConfirmArm,
  TacticalAudioStrip,
  TacticalSegmentedControl,
  TacticalSelect,
  TacticalSliderField,
  UnsavedChangesGuardDialog,
  ValidatedJsonDrawer,
  WorkbenchCommitBar,
  useUndoStack,
} from '../ui';
import { useMediaLibraryStore } from '@/stores/useMediaLibraryStore';
import {
  DEFAULT_DIALOGUE_WRITER_STATE,
  DialogueWriterWindowState,
  FloatingDialogueWriter,
} from './FloatingDialogueWriter';

export interface CutsceneSequencerPanelProps {
  snapshot: CampaignAdminSnapshot;
  media: StudioMediaListing;
  refreshNonce?: number;
  onSnapshotUpdated: (next: CampaignAdminSnapshot) => void;
  onMediaRefresh?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

const NO_CHAR_SENTINEL = '__none__';
const PREVIEW_TYPEWRITER_CHARS_PER_SEC = 58;

const BACKDROP_PRESETS = [
  { value: '', label: 'Use Cutscene Default' },
  { value: 'nebula_cyan', label: 'Nebula Cyan' },
  { value: 'nebula_amber', label: 'Nebula Amber' },
  { value: 'nebula_violet', label: 'Nebula Violet' },
  { value: 'nebula_gold', label: 'Nebula Gold' },
  { value: 'nebula_crimson', label: 'Nebula Crimson' },
];

const AURA_MODE_OPTIONS: Array<{ value: SpriteAuraStyle['mode']; label: string }> = [
  { value: 'none', label: 'None' },
  { value: 'outline', label: 'Outline' },
  { value: 'aura', label: 'Aura' },
  { value: 'both', label: 'Both' },
];

const AURA_CYCLE: SpriteAuraStyle['mode'][] = ['none', 'outline', 'aura', 'both'];

const INSPECTOR_SIDE_OPTIONS = [
  { value: 'left' as const, label: 'Left' },
  { value: 'right' as const, label: 'Right' },
];

const ACTIVE_SIDE_OPTIONS = [
  { value: 'left' as const, label: 'L Speaks' },
  { value: 'right' as const, label: 'R Speaks' },
];

function cloneCutscene(c: Cutscene): Cutscene {
  return {
    ...c,
    beats: [...c.beats]
      .sort((a, b) => a.beatOrder - b.beatOrder)
      .map((b) => ({
        ...b,
        stageCueJson: b.stageCueJson ? JSON.parse(JSON.stringify(b.stageCueJson)) : {},
      })),
  };
}

function getAuraStyle(cue: CutsceneStageCue, side: 'left' | 'right'): SpriteAuraStyle {
  const raw = side === 'left' ? cue.leftAura : cue.rightAura;
  return {
    mode: raw?.mode ?? 'none',
    color: raw?.color,
    thickness: typeof raw?.thickness === 'number' ? raw.thickness : 2,
    glowRadius: typeof raw?.glowRadius === 'number' ? raw.glowRadius : 16,
  };
}

function matchCharacterBySpeakerToken(
  token: string,
  characters: NarrativeCharacter[]
): NarrativeCharacter | null {
  const clean = token.trim().toLowerCase();
  if (!clean) return null;
  // 1. Exact slug or display name
  const exact = characters.find(
    (c) => c.slug.toLowerCase() === clean || c.name.toLowerCase() === clean
  );
  if (exact) return exact;
  // 2. Word match on name or slug parts
  const wordMatch = characters.find((c) => {
    const words = [
      ...c.name.toLowerCase().split(/[\s._-]+/),
      ...c.slug.toLowerCase().split(/[\s._-]+/),
    ].filter(Boolean);
    return words.includes(clean);
  });
  if (wordMatch) return wordMatch;
  // 3. Substring inclusion
  return (
    characters.find(
      (c) => c.name.toLowerCase().includes(clean) || c.slug.toLowerCase().includes(clean)
    ) ?? null
  );
}

interface ParsedScriptLine {
  speakerRaw: string;
  matchedChar: NarrativeCharacter | null;
  expression: string;
  dialogueText: string;
}

function parseQuickScript(
  rawScript: string,
  characters: NarrativeCharacter[]
): ParsedScriptLine[] {
  const lines = rawScript.split(/\r?\n/);
  const result: ParsedScriptLine[] = [];
  const lineRe = /^([^:\[\]]+?)(?:\s*\[([^\]]+)\])?\s*:\s*(.+)$/;
  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const match = lineRe.exec(trimmed);
    if (!match) continue;
    const speakerRaw = match[1].trim();
    const expression = (match[2] || 'neutral').trim().toLowerCase() || 'neutral';
    const dialogueText = match[3].trim();
    if (!dialogueText) continue;
    result.push({
      speakerRaw,
      matchedChar: matchCharacterBySpeakerToken(speakerRaw, characters),
      expression,
      dialogueText,
    });
  }
  return result;
}

export const CutsceneSequencerPanel: React.FC<CutsceneSequencerPanelProps> = ({
  snapshot,
  refreshNonce = 0,
  onSnapshotUpdated,
  onMediaRefresh,
  onDirtyChange,
}) => {
  const workspaceBoundsRef = useRef<HTMLDivElement | null>(null);
  const stageBoxRef = useRef<HTMLDivElement | null>(null);

  const [selectedId, setSelectedId] = useState<number>(snapshot.cutscenes[0]?.id || 0);
  const [cutscenesRailOpen, setCutscenesRailOpen] = useState<boolean>(true);
  const draftStack = useUndoStack<Cutscene | null>(
    snapshot.cutscenes[0] ? cloneCutscene(snapshot.cutscenes[0]) : null
  );
  const draft = draftStack.state;

  const [selectedBeatIdx, setSelectedBeatIdx] = useState<number>(0);
  const [auraEditSide, setAuraEditSide] = useState<'left' | 'right'>('left');
  const [invalidCueMap, setInvalidCueMap] = useState<Record<number, boolean>>({});
  const [isPlayingPreview, setIsPlayingPreview] = useState<boolean>(false);
  const [revealedCount, setRevealedCount] = useState<number>(0);
  const [previewShaking, setPreviewShaking] = useState<boolean>(false);
  const playbackCancelRef = useRef<(() => void) | null>(null);
  const typewriterRafRef = useRef<number>(0);
  const typewriterSkippedRef = useRef<boolean>(false);
  const audioMuted = useSettingsStore((s) => s.audioMuted);
  const setSetting = useSettingsStore((s) => s.setSetting);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState<boolean>(false);
  const [pendingSelect, setPendingSelect] = useState<
    { kind: 'id'; id: number } | { kind: 'new' } | null
  >(null);

  // Floating Dialogue Writer state (persisted across beat switches while in panel)
  const [writerOpen, setWriterOpen] = useState<boolean>(false);
  const [writerWindowState, setWriterWindowState] = useState<DialogueWriterWindowState>(
    DEFAULT_DIALOGUE_WRITER_STATE
  );
  const [writerFocusNonce, setWriterFocusNonce] = useState<number>(0);

  // Quick Script Paste dialog state
  const [pasteDialogOpen, setPasteDialogOpen] = useState<boolean>(false);
  const [pasteScriptText, setPasteScriptText] = useState<string>('');

  // Smooth live drag preview without flooding undo stack
  const [dragFramingPreview, setDragFramingPreview] = useState<{
    beatIdx: number;
    side: 'left' | 'right';
    framing: SpriteFraming;
  } | null>(null);

  const [busy, setBusy] = useState<boolean>(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const charById = useMemo(() => {
    const map = new Map<number, NarrativeCharacter>();
    for (const c of snapshot.characters) map.set(c.id, c);
    return map;
  }, [snapshot.characters]);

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

  // Clamp selectedBeatIdx when beats length changes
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

  const executeSelect = (target: { kind: 'id'; id: number } | { kind: 'new' }) => {
    setIsPlayingPreview(false);
    narrativeAudio.stop();
    setMsg(null);
    setErr(null);
    setInvalidCueMap({});
    setSelectedBeatIdx(0);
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

  const updateBeatFraming = useCallback(
    (beatIdx: number, side: 'left' | 'right', framing: SpriteFraming) => {
      const key = side === 'left' ? 'leftFraming' : 'rightFraming';
      patchBeatStageCue(beatIdx, {
        [key]: {
          scale: Number(Math.max(0.5, Math.min(3.0, framing.scale)).toFixed(2)),
          offsetX: Math.round(Math.max(-100, Math.min(100, framing.offsetX))),
          offsetY: Math.round(Math.max(-100, Math.min(100, framing.offsetY))),
          flipX: Boolean(framing.flipX),
        },
      });
    },
    [patchBeatStageCue]
  );

  const updateBeatAura = useCallback(
    (beatIdx: number, side: 'left' | 'right', auraPatch: Partial<SpriteAuraStyle>) => {
      const key = side === 'left' ? 'leftAura' : 'rightAura';
      updateDraft((prev) => {
        const beat = prev.beats[beatIdx];
        if (!beat) return prev;
        const existingCue = (beat.stageCueJson || {}) as CutsceneStageCue;
        const curAura = getAuraStyle(existingCue, side);
        const nextAura: SpriteAuraStyle = {
          ...curAura,
          ...auraPatch,
        };
        const nextCue: CutsceneStageCue = { ...existingCue };
        if (nextAura.mode === 'none') {
          delete nextCue[key];
        } else {
          nextCue[key] = nextAura;
        }
        return {
          ...prev,
          beats: prev.beats.map((b, i) => (i === beatIdx ? { ...b, stageCueJson: nextCue } : b)),
        };
      });
    },
    [updateDraft]
  );

  const cycleBeatAura = useCallback(
    (beatIdx: number, side: 'left' | 'right') => {
      if (!draft) return;
      const beat = draft.beats[beatIdx];
      if (!beat) return;
      const cue = (beat.stageCueJson || {}) as CutsceneStageCue;
      const curMode = getAuraStyle(cue, side).mode;
      const nextMode = AURA_CYCLE[(AURA_CYCLE.indexOf(curMode) + 1) % AURA_CYCLE.length];
      updateBeatAura(beatIdx, side, { mode: nextMode });
    },
    [draft, updateBeatAura]
  );

  const getEffectiveFraming = useCallback(
    (beat: CutsceneBeat, side: 'left' | 'right'): SpriteFraming => {
      const charId = side === 'left' ? beat.leftCharacterId : beat.rightCharacterId;
      const exprTag = side === 'left' ? beat.leftExpression : beat.rightExpression;
      const ch = charId ? charById.get(charId) ?? null : null;
      const cue = (beat.stageCueJson || {}) as CutsceneStageCue;
      return mergeSpriteFraming(
        resolveExpressionFraming(ch, exprTag, 'stage', side === 'right'),
        side === 'left' ? cue.leftFraming : cue.rightFraming
      );
    },
    [charById]
  );

  const toggleBeatFlip = useCallback(
    (beatIdx: number, side: 'left' | 'right') => {
      if (!draft) return;
      const beat = draft.beats[beatIdx];
      if (!beat) return;
      const current = getEffectiveFraming(beat, side);
      updateBeatFraming(beatIdx, side, { ...current, flipX: !current.flipX });
    },
    [draft, getEffectiveFraming, updateBeatFraming]
  );

  const addBeat = useCallback(() => {
    if (!draft) return;
    const insertAfter = draft.beats.length > 0 ? Math.min(selectedBeatIdx, draft.beats.length - 1) : -1;
    const refBeat = insertAfter >= 0 ? draft.beats[insertAfter] : null;
    const refCue = (refBeat?.stageCueJson || {}) as CutsceneStageCue;
    const carriedCue: CutsceneStageCue = {};
    if (refCue.leftAura) carriedCue.leftAura = { ...refCue.leftAura };
    if (refCue.rightAura) carriedCue.rightAura = { ...refCue.rightAura };
    if (refCue.leftFraming) carriedCue.leftFraming = { ...refCue.leftFraming };
    if (refCue.rightFraming) carriedCue.rightFraming = { ...refCue.rightFraming };
    if (refCue.backdropOverride) carriedCue.backdropOverride = refCue.backdropOverride;

    const newBeat: CutsceneBeat = {
      id: 0,
      cutsceneId: draft.id,
      beatOrder: insertAfter + 2,
      leftCharacterId: refBeat?.leftCharacterId ?? snapshot.characters[0]?.id ?? null,
      leftExpression: refBeat?.leftExpression || 'neutral',
      rightCharacterId: refBeat?.rightCharacterId ?? snapshot.characters[1]?.id ?? null,
      rightExpression: refBeat?.rightExpression || 'neutral',
      activeSide: refBeat?.activeSide === 'left' ? 'right' : 'left',
      dialogueText: '',
      audioPath: '',
      stageCueJson: carriedCue,
    };

    const nextIdx = insertAfter + 1;
    updateDraft((prev) => {
      const next = [...prev.beats];
      next.splice(nextIdx, 0, newBeat);
      return { ...prev, beats: next.map((b, i) => ({ ...b, beatOrder: i + 1 })) };
    });
    setSelectedBeatIdx(nextIdx);
    setAuraEditSide(newBeat.activeSide);
    setWriterFocusNonce((n) => n + 1);
  }, [draft, selectedBeatIdx, snapshot.characters, updateDraft]);

  const duplicateBeat = useCallback(
    (idx: number) => {
      if (!draft || !draft.beats[idx]) return;
      const src = draft.beats[idx];
      const copy: CutsceneBeat = {
        ...src,
        id: 0,
        stageCueJson: src.stageCueJson ? JSON.parse(JSON.stringify(src.stageCueJson)) : {},
      };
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

  // Inline In-Canvas Preview playback engine (typewriter, screen shake, voice, BGM)
  const previewBeat = draft?.beats[selectedBeatIdx] ?? null;
  const previewFullText = previewBeat?.dialogueText || '';
  const previewCue = (previewBeat?.stageCueJson || {}) as CutsceneStageCue;
  const previewBeatAudioPath = previewBeat?.audioPath || '';
  const previewHasShake = Boolean(previewCue.screenShake);
  const previewHasRadio = Boolean(previewCue.radioFilter);
  const previewTypingDone = revealedCount >= previewFullText.length;

  const stopInlinePreview = useCallback(() => {
    setIsPlayingPreview(false);
    setPreviewShaking(false);
    if (typewriterRafRef.current) {
      window.cancelAnimationFrame(typewriterRafRef.current);
      typewriterRafRef.current = 0;
    }
    playbackCancelRef.current?.();
    playbackCancelRef.current = null;
    narrativeAudio.stop();
  }, []);

  const startInlinePreview = useCallback(() => {
    if (!draft || draft.beats.length === 0) return;
    setIsPlayingPreview(true);
  }, [draft]);

  const handlePreviewAdvance = useCallback(() => {
    if (!isPlayingPreview || !draft) return;
    if (!previewBeat) {
      stopInlinePreview();
      return;
    }
    if (!previewTypingDone) {
      typewriterSkippedRef.current = true;
      if (typewriterRafRef.current) {
        window.cancelAnimationFrame(typewriterRafRef.current);
        typewriterRafRef.current = 0;
      }
      setRevealedCount(previewFullText.length);
      return;
    }
    if (selectedBeatIdx + 1 < draft.beats.length) {
      setSelectedBeatIdx((prev) => prev + 1);
    } else {
      stopInlinePreview();
    }
  }, [
    isPlayingPreview,
    draft,
    previewBeat,
    previewTypingDone,
    previewFullText.length,
    selectedBeatIdx,
    stopInlinePreview,
  ]);

  // Typewriter reveal during inline preview
  useEffect(() => {
    if (!isPlayingPreview || !previewBeat) return;
    typewriterSkippedRef.current = false;
    setRevealedCount(0);
    const total = previewFullText.length;
    if (total === 0) return;

    const startMs = performance.now();
    const step = (now: number) => {
      if (typewriterSkippedRef.current) return;
      const elapsedSec = (now - startMs) / 1000;
      const chars = Math.min(total, Math.floor(elapsedSec * PREVIEW_TYPEWRITER_CHARS_PER_SEC));
      setRevealedCount(chars);
      if (chars < total) {
        typewriterRafRef.current = window.requestAnimationFrame(step);
      } else {
        typewriterRafRef.current = 0;
      }
    };
    typewriterRafRef.current = window.requestAnimationFrame(step);
    return () => {
      if (typewriterRafRef.current) {
        window.cancelAnimationFrame(typewriterRafRef.current);
        typewriterRafRef.current = 0;
      }
    };
  }, [isPlayingPreview, selectedBeatIdx, previewFullText, previewBeat]);

  // Screen shake cue during inline preview
  useEffect(() => {
    if (!isPlayingPreview) {
      setPreviewShaking(false);
      return undefined;
    }
    if (previewHasShake) {
      setPreviewShaking(true);
      const t = window.setTimeout(() => setPreviewShaking(false), 420);
      return () => window.clearTimeout(t);
    }
    setPreviewShaking(false);
    return undefined;
  }, [isPlayingPreview, selectedBeatIdx, previewHasShake]);

  // Voice line playback during inline preview
  useEffect(() => {
    if (!isPlayingPreview || (!previewFullText && !previewBeatAudioPath)) return undefined;
    playbackCancelRef.current?.();
    const handle = narrativeAudio.playVoiceLine({
      audioPath: previewBeatAudioPath,
      dialogueText: previewFullText,
      radioFilter: previewHasRadio,
    });
    playbackCancelRef.current = handle.cancel;
    return () => {
      handle.cancel();
    };
  }, [isPlayingPreview, selectedBeatIdx, previewBeatAudioPath, previewFullText, previewHasRadio]);

  // Cutscene BGM during inline preview
  useEffect(() => {
    if (!isPlayingPreview) return undefined;
    const track = (draft?.musicTrack || '').trim();
    if (!track || track === BGM_TRACK_NONE || isLegacyRemovedBgmKey(track)) return undefined;
    spAudio.unlock();
    const sessionId = spAudio.startBGM(track);
    return () => {
      if (sessionId) spAudio.stopBGM(sessionId);
    };
  }, [isPlayingPreview, draft?.musicTrack]);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      playbackCancelRef.current?.();
      narrativeAudio.stop();
    };
  }, []);

  // Hotkeys gated when any modal/dialog or inline preview is active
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
      stopInlinePreview();
    },
    {
      enabled: isPlayingPreview,
      enableOnFormTags: true,
    },
    [stopInlinePreview, isPlayingPreview]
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
      duplicateBeat(selectedBeatIdx);
    },
    { enabled: hotkeysEnabled },
    [duplicateBeat, selectedBeatIdx, hotkeysEnabled]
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

  // Direct Manipulation: Drag sprite on 16:9 stage to update offsetX / offsetY
  const handleStageSpritePointerDown = useCallback(
    (side: 'left' | 'right', e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || !draft) return;
      const beat = draft.beats[selectedBeatIdx];
      if (!beat) return;
      e.preventDefault();
      e.stopPropagation();

      setAuraEditSide(side);
      const startFraming = getEffectiveFraming(beat, side);
      const startX = e.clientX;
      const startY = e.clientY;
      const slotRect = e.currentTarget.getBoundingClientRect();
      const refW = Math.max(80, slotRect.width);
      const refH = Math.max(80, slotRect.height);

      let latestFraming: SpriteFraming = startFraming;
      let moved = false;

      const onMove = (ev: PointerEvent) => {
        const dxPct = ((ev.clientX - startX) / refW) * 100;
        const dyPct = ((ev.clientY - startY) / refH) * 100;
        if (Math.abs(ev.clientX - startX) > 2 || Math.abs(ev.clientY - startY) > 2) {
          moved = true;
        }
        latestFraming = {
          ...startFraming,
          offsetX: Math.round(Math.max(-100, Math.min(100, startFraming.offsetX + dxPct))),
          offsetY: Math.round(Math.max(-100, Math.min(100, startFraming.offsetY + dyPct))),
        };
        setDragFramingPreview({
          beatIdx: selectedBeatIdx,
          side,
          framing: latestFraming,
        });
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        setDragFramingPreview(null);
        if (moved) {
          updateBeatFraming(selectedBeatIdx, side, latestFraming);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [draft, selectedBeatIdx, getEffectiveFraming, updateBeatFraming]
  );

  // Direct Manipulation: Mouse-wheel over sprite adjusts scale (0.5 - 3.0)
  const handleStageSpriteWheel = useCallback(
    (side: 'left' | 'right', e: React.WheelEvent<HTMLDivElement>) => {
      if (!draft) return;
      const beat = draft.beats[selectedBeatIdx];
      if (!beat) return;
      e.preventDefault();
      e.stopPropagation();
      const current = getEffectiveFraming(beat, side);
      const delta = e.deltaY < 0 ? 0.05 : -0.05;
      const nextScale = Number(Math.max(0.5, Math.min(3.0, current.scale + delta)).toFixed(2));
      if (nextScale !== current.scale) {
        updateBeatFraming(selectedBeatIdx, side, { ...current, scale: nextScale });
      }
    },
    [draft, selectedBeatIdx, getEffectiveFraming, updateBeatFraming]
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
    setWriterWindowState((prev) => ({ ...prev, collapsed: false }));
    setWriterFocusNonce((n) => n + 1);
  }, []);

  // Quick Script Paste parsing + apply
  const parsedScriptLines = useMemo(
    () => parseQuickScript(pasteScriptText, snapshot.characters),
    [pasteScriptText, snapshot.characters]
  );

  const applyPastedScript = (mode: 'append' | 'replace') => {
    if (!draft || parsedScriptLines.length === 0) return;

    const existingLast = mode === 'append' ? draft.beats[draft.beats.length - 1] ?? null : null;
    let curLeftId: number | null =
      existingLast?.leftCharacterId ?? snapshot.characters[0]?.id ?? null;
    let curRightId: number | null =
      existingLast?.rightCharacterId ?? snapshot.characters[1]?.id ?? null;
    let curLeftExpr = existingLast?.leftExpression || 'neutral';
    let curRightExpr = existingLast?.rightExpression || 'neutral';
    let lastSide: 'left' | 'right' = existingLast?.activeSide ?? 'right';

    // If replacing and we can detect the first 2 distinct matched characters, seed L and R cleanly
    if (mode === 'replace') {
      const distinctIds: number[] = [];
      for (const item of parsedScriptLines) {
        if (item.matchedChar && !distinctIds.includes(item.matchedChar.id)) {
          distinctIds.push(item.matchedChar.id);
          if (distinctIds.length === 2) break;
        }
      }
      if (distinctIds[0]) curLeftId = distinctIds[0];
      if (distinctIds[1]) curRightId = distinctIds[1];
    }

    const generated: CutsceneBeat[] = parsedScriptLines.map((line) => {
      let side: 'left' | 'right';
      if (line.matchedChar) {
        const cid = line.matchedChar.id;
        if (cid === curLeftId) {
          side = 'left';
          curLeftExpr = line.expression;
        } else if (cid === curRightId) {
          side = 'right';
          curRightExpr = line.expression;
        } else if (!curLeftId) {
          curLeftId = cid;
          side = 'left';
          curLeftExpr = line.expression;
        } else if (!curRightId) {
          curRightId = cid;
          side = 'right';
          curRightExpr = line.expression;
        } else {
          // 3rd speaker enters on the non-speaking side
          side = lastSide === 'left' ? 'right' : 'left';
          if (side === 'left') {
            curLeftId = cid;
            curLeftExpr = line.expression;
          } else {
            curRightId = cid;
            curRightExpr = line.expression;
          }
        }
      } else {
        side = lastSide === 'left' ? 'right' : 'left';
        if (side === 'left') curLeftExpr = line.expression;
        else curRightExpr = line.expression;
      }
      lastSide = side;
      return {
        id: 0,
        cutsceneId: draft.id,
        beatOrder: 0,
        leftCharacterId: curLeftId,
        leftExpression: curLeftExpr,
        rightCharacterId: curRightId,
        rightExpression: curRightExpr,
        activeSide: side,
        dialogueText: line.dialogueText,
        audioPath: '',
        stageCueJson: {},
      };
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
    setPasteDialogOpen(false);
    setPasteScriptText('');
    setMsg(
      `${mode === 'append' ? 'Appended' : 'Replaced with'} ${generated.length} beat${
        generated.length === 1 ? '' : 's'
      } from script.`
    );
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
      setSelectedBeatIdx(0);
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
      setSelectedBeatIdx(0);
    } else if (snapshot.cutscenes[0]) {
      setSelectedId(snapshot.cutscenes[0].id);
      draftStack.reset(cloneCutscene(snapshot.cutscenes[0]));
      setSelectedBeatIdx(0);
    }
  };

  const leftCharOptions = useMemo(() => {
    return [
      { value: NO_CHAR_SENTINEL, label: '(None)', colorDot: '#7b8799' },
      ...snapshot.characters.map((c) => ({
        value: String(c.id),
        label: c.name,
        colorDot: getFactionTheme(c.frameStyle).accentHex,
      })),
    ];
  }, [snapshot.characters]);

  const rightCharOptions = useMemo(() => {
    return [
      { value: NO_CHAR_SENTINEL, label: '(None)', colorDot: '#7b8799' },
      ...snapshot.characters.map((c) => ({
        value: String(c.id),
        label: c.name,
        colorDot: getFactionTheme(c.frameStyle).accentHex,
      })),
    ];
  }, [snapshot.characters]);

  const selectedBeat = draft?.beats[selectedBeatIdx] ?? null;

  // Apply live drag preview framing to the rendered stage beat
  const stageBeat = useMemo<CutsceneBeat | null>(() => {
    if (!selectedBeat) return null;
    if (!dragFramingPreview || dragFramingPreview.beatIdx !== selectedBeatIdx) {
      return selectedBeat;
    }
    const cue = (selectedBeat.stageCueJson || {}) as CutsceneStageCue;
    const key = dragFramingPreview.side === 'left' ? 'leftFraming' : 'rightFraming';
    return {
      ...selectedBeat,
      stageCueJson: {
        ...cue,
        [key]: dragFramingPreview.framing,
      },
    };
  }, [selectedBeat, selectedBeatIdx, dragFramingPreview]);

  const selectedCue = (selectedBeat?.stageCueJson || {}) as CutsceneStageCue;
  const leftChar = selectedBeat?.leftCharacterId
    ? charById.get(selectedBeat.leftCharacterId) ?? null
    : null;
  const rightChar = selectedBeat?.rightCharacterId
    ? charById.get(selectedBeat.rightCharacterId) ?? null
    : null;

  const auraSideChar = auraEditSide === 'left' ? leftChar : rightChar;
  const auraSideTheme = getFactionTheme(auraSideChar?.frameStyle);
  const activeSideAura = getAuraStyle(selectedCue, auraEditSide);
  const activeSideFraming = selectedBeat ? getEffectiveFraming(selectedBeat, auraEditSide) : null;

  const renderExpressionStrip = (
    side: 'left' | 'right',
    ch: NarrativeCharacter | null,
    currentExpr: string
  ) => {
    if (!ch) return null;
    const exprs = Array.isArray(ch.expressions) ? ch.expressions : [];
    if (exprs.length === 0) {
      return (
        <div className="text-[10px] font-mono text-[var(--spa-text-muted)] italic">
          No expressions uploaded for {ch.name}
        </div>
      );
    }
    return (
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 menu-scroll">
        {exprs.map((ex) => {
          const active =
            ex.expressionTag.toLowerCase().trim() === (currentExpr || 'neutral').toLowerCase().trim();
          const thumbUrl = resolveNarrativeMediaUrl(ex.spritePath);
          return (
            <button
              key={ex.id || ex.expressionTag}
              type="button"
              onClick={() =>
                updateBeat(
                  selectedBeatIdx,
                  side === 'left'
                    ? { leftExpression: ex.expressionTag }
                    : { rightExpression: ex.expressionTag }
                )
              }
              title={`${ch.name} · ${ex.expressionTag}`}
              className={cn(
                'shrink-0 w-[52px] p-1 rounded-none border-2 flex flex-col items-center gap-0.5 spa-snap cursor-pointer',
                active
                  ? side === 'left'
                    ? 'border-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)]'
                    : 'border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)]'
                  : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-bright)]'
              )}
            >
              <div className="w-full h-10 bg-[#06070a]/70 overflow-hidden flex items-end justify-center">
                {thumbUrl ? (
                  <img
                    src={thumbUrl}
                    alt={ex.expressionTag}
                    className="w-full h-full object-contain object-bottom"
                    draggable={false}
                  />
                ) : null}
              </div>
              <span className="w-full text-center font-mono text-[8px] font-bold uppercase tracking-tight text-[var(--spa-text-primary)] truncate">
                {ex.expressionTag}
              </span>
            </button>
          );
        })}
      </div>
    );
  };

  const renderStageSpriteOverlay = (side: 'left' | 'right') => {
    if (!selectedBeat) return null;
    const ch = side === 'left' ? leftChar : rightChar;
    if (!ch) return null;
    const theme = getFactionTheme(ch.frameStyle);
    const framing = getEffectiveFraming(selectedBeat, side);
    const aura = getAuraStyle(selectedCue, side);
    const auraColor = aura.color || theme.accentHex;
    return (
      <div className="inline-flex items-center gap-1 px-1 py-0.5 bg-[#060912]/88 border border-white/15 backdrop-blur-xs shadow-md">
        <button
          type="button"
          onClick={() => toggleBeatFlip(selectedBeatIdx, side)}
          title={`Flip ${side} sprite horizontally`}
          className={cn(
            'inline-flex items-center gap-0.5 h-5 px-1.5 font-mono text-[9px] font-bold uppercase cursor-pointer spa-snap',
            framing.flipX
              ? 'bg-[var(--spa-cyan)] text-[#06070a]'
              : 'bg-white/[0.06] text-slate-200 hover:bg-white/[0.14]'
          )}
        >
          <FlipHorizontal2 className="size-2.5" />
          <span>Flip</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setAuraEditSide(side);
            cycleBeatAura(selectedBeatIdx, side);
          }}
          title="Cycle Silhouette Outline / Aura mode"
          className={cn(
            'inline-flex items-center gap-1 h-5 px-1.5 font-mono text-[9px] font-bold uppercase cursor-pointer spa-snap',
            aura.mode !== 'none'
              ? 'bg-[var(--spa-amber)] text-[#06070a]'
              : 'bg-white/[0.06] text-slate-200 hover:bg-white/[0.14]'
          )}
        >
          <span
            className="size-2 shrink-0 border border-black/40"
            style={{ backgroundColor: auraColor }}
          />
          <span>{aura.mode === 'none' ? 'Aura: Off' : aura.mode}</span>
        </button>
      </div>
    );
  };

  return (
    <div
      ref={workspaceBoundsRef}
      className="relative flex-1 min-h-0 overflow-hidden flex gap-3"
    >
      {/* Collapsible Left Cutscenes Roster Rail */}
      {cutscenesRailOpen && (
        <aside className="w-[190px] shrink-0 min-h-0 bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] p-2.5 flex flex-col gap-2 overflow-hidden">
          <div className="shrink-0 flex items-center justify-between gap-1 border-b-2 border-[var(--spa-border-dim)] pb-2">
            <h3 className="font-display text-xs font-bold uppercase tracking-[0.1em] text-[var(--spa-amber-hot)] truncate">
              Cutscenes ({snapshot.cutscenes.length})
            </h3>
            <DeckButton
              type="button"
              size="sm"
              variant="emerald"
              onClick={() => requestSelect({ kind: 'new' })}
              title="Create new cutscene"
            >
              <Plus className="size-3" />
              <span>New</span>
            </DeckButton>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 flex flex-col gap-1.5 menu-scroll">
            {snapshot.cutscenes.map((cs) => (
              <button
                key={cs.id}
                type="button"
                onClick={() => requestSelect({ kind: 'id', id: cs.id })}
                className={cn(
                  'p-2 rounded-none border-2 text-left spa-snap cursor-pointer',
                  cs.id === selectedId
                    ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] border-l-4'
                    : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)]'
                )}
              >
                <div className="font-display text-[11px] font-bold uppercase text-[var(--spa-text-primary)] truncate">
                  {cs.title}
                </div>
                <div className="text-[9px] font-mono text-[var(--spa-text-secondary)] truncate mt-0.5 spa-tabular">
                  {cs.slug} · {cs.beats.length}b
                </div>
              </button>
            ))}
          </div>
        </aside>
      )}

      {/* Right-Hand 3-Zone WYSIWYG Cutscene Studio */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden border-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)]">
        {draft ? (
          <>
            {/* Zone 1: Top Bar (Compact Metadata Strip) */}
            <header className="shrink-0 px-3 py-2 bg-[var(--spa-surface-bulkhead)] border-b-2 border-[var(--spa-border-dim)] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                <DeckIconButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  ariaLabel={cutscenesRailOpen ? 'Hide cutscenes list' : 'Show cutscenes list'}
                  title={cutscenesRailOpen ? 'Hide cutscenes list' : 'Show cutscenes list'}
                  onClick={() => setCutscenesRailOpen((v) => !v)}
                >
                  {cutscenesRailOpen ? (
                    <PanelLeftClose className="size-3.5" />
                  ) : (
                    <PanelLeftOpen className="size-3.5" />
                  )}
                </DeckIconButton>

                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) => updateDraft((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Cutscene Title"
                  aria-label="Cutscene Title"
                  className="spa-input-deck h-7 w-44 sm:w-52 px-2 text-xs font-semibold"
                />

                <input
                  type="text"
                  value={draft.slug}
                  onChange={(e) => updateDraft((p) => ({ ...p, slug: e.target.value }))}
                  placeholder="cutscene_slug"
                  aria-label="Cutscene Slug"
                  className="spa-input-deck h-7 w-32 sm:w-40 px-2 font-mono text-[11px]"
                />

                <DeckButton
                  type="button"
                  size="sm"
                  variant={draft.defaultBackdropPath ? 'secondary' : 'outline'}
                  title={`Default Backdrop: ${draft.defaultBackdropPath || 'nebula_cyan'}`}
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
                        onMediaRefresh?.();
                      },
                      onUploaded: () => onMediaRefresh?.(),
                    })
                  }
                >
                  <ImageIcon className="size-3 text-[var(--spa-cyan)]" />
                  <span>Backdrop</span>
                </DeckButton>

                <DeckButton
                  type="button"
                  size="sm"
                  variant={draft.musicTrack && draft.musicTrack !== 'none' ? 'magenta' : 'secondary'}
                  title={`Music Track: ${draft.musicTrack || 'none'}`}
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
                        onMediaRefresh?.();
                      },
                      onUploaded: () => onMediaRefresh?.(),
                    })
                  }
                >
                  <Music className="size-3" />
                  <span>Music</span>
                </DeckButton>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <DeckButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setPasteDialogOpen(true)}
                  title="Bulk-generate beats from pasted script lines"
                >
                  <ClipboardPaste className="size-3 text-[var(--spa-amber)]" />
                  <span>Paste Script</span>
                </DeckButton>

                <DeckButton
                  type="button"
                  size="sm"
                  variant={writerOpen ? 'primary' : 'amber'}
                  onClick={() => {
                    if (writerOpen && !writerWindowState.collapsed) {
                      setWriterOpen(false);
                    } else {
                      openDialogueWriterFocused();
                    }
                  }}
                  title="Toggle Floating Dialogue Writer"
                >
                  <MessageSquareText className="size-3" />
                  <span>Dialogue Writer</span>
                </DeckButton>

                <DeckButton
                  type="button"
                  size="sm"
                  variant={isPlayingPreview ? 'danger' : 'emerald'}
                  disabled={!isPlayingPreview && draft.beats.length === 0}
                  onClick={() => {
                    if (isPlayingPreview) {
                      stopInlinePreview();
                    } else {
                      startInlinePreview();
                    }
                  }}
                  title={
                    isPlayingPreview
                      ? 'Stop inline stage preview (ESC)'
                      : 'Play live preview right inside the 16:9 stage canvas'
                  }
                >
                  {isPlayingPreview ? (
                    <>
                      <Square className="size-3" />
                      <span>Stop Preview</span>
                    </>
                  ) : (
                    <>
                      <Play className="size-3" />
                      <span>Preview</span>
                    </>
                  )}
                </DeckButton>

                {draft.id > 0 && (
                  <DeckIconButton
                    type="button"
                    size="sm"
                    variant="danger"
                    disabled={busy}
                    ariaLabel="Delete cutscene"
                    title="Delete Cutscene"
                    onClick={() => setDeleteDialogOpen(true)}
                  >
                    <Trash2 className="size-3" />
                  </DeckIconButton>
                )}
              </div>
            </header>

            {/* Main 3-Zone Studio Body: Filmstrip | 16:9 Live Stage | Inspector */}
            <div className="flex-1 min-h-0 overflow-hidden flex">
              {/* Left Sub-Rail: Compact Beat Filmstrip (w-[220px]) */}
              <section className="w-[220px] shrink-0 min-h-0 border-r-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] flex flex-col overflow-hidden">
                <div className="shrink-0 px-2.5 py-2 border-b border-[var(--spa-border-dim)] flex items-center justify-between gap-1">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--spa-amber-hot)] spa-tabular">
                    Beats ({draft.beats.length})
                  </span>
                  <DeckButton
                    type="button"
                    size="sm"
                    variant="emerald"
                    onClick={addBeat}
                    title="Add beat after selected (Ctrl+Enter)"
                  >
                    <Plus className="size-3" />
                    <span>Beat</span>
                  </DeckButton>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto p-2 flex flex-col gap-1.5 menu-scroll">
                  {draft.beats.length === 0 ? (
                    <div className="p-3 border border-dashed border-[var(--spa-border-dim)] text-center font-mono text-[10px] text-[var(--spa-text-muted)]">
                      No beats yet. Click + Beat or Paste Script.
                    </div>
                  ) : (
                    draft.beats.map((b, idx) => {
                      const active = idx === selectedBeatIdx;
                      const side: 'left' | 'right' = b.activeSide === 'right' ? 'right' : 'left';
                      const lChar = b.leftCharacterId ? charById.get(b.leftCharacterId) ?? null : null;
                      const rChar = b.rightCharacterId ? charById.get(b.rightCharacterId) ?? null : null;
                      const speaker = side === 'right' ? rChar || lChar : lChar || rChar;
                      const speakerExpr = side === 'right' ? b.rightExpression : b.leftExpression;
                      const avatar = resolvePortraitPath(speaker, speakerExpr);
                      const theme = getFactionTheme(speaker?.frameStyle);

                      return (
                        <button
                          key={b.id > 0 ? `film-${b.id}` : `film-new-${idx}`}
                          type="button"
                          onClick={() => {
                            setSelectedBeatIdx(idx);
                            setAuraEditSide(side);
                          }}
                          className={cn(
                            'w-full p-1.5 rounded-none border-2 text-left flex items-center gap-2 spa-snap cursor-pointer',
                            active
                              ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] border-l-4'
                              : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)]'
                          )}
                        >
                          <div
                            className="w-7 h-8 shrink-0 bg-[#06070a] border overflow-hidden flex items-end justify-center"
                            style={{ borderColor: theme.accentHex }}
                          >
                            {avatar ? (
                              <img
                                src={avatar}
                                alt={speaker?.name || ''}
                                className="w-full h-full object-contain object-bottom"
                                draggable={false}
                              />
                            ) : (
                              <span className="font-mono text-[9px] text-[var(--spa-text-muted)] self-center">
                                {(speaker?.name || '?').slice(0, 2).toUpperCase()}
                              </span>
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <div className="flex items-center gap-1 min-w-0">
                                <span className="font-mono text-[9px] font-bold text-[var(--spa-amber-hot)] spa-tabular">
                                  #{idx + 1}
                                </span>
                                <span
                                  className={cn(
                                    'px-1 py-0 font-mono text-[8px] font-bold uppercase',
                                    side === 'left'
                                      ? 'bg-[var(--spa-emerald)] text-[#06070a]'
                                      : 'bg-[var(--spa-cyan)] text-[#06070a]'
                                  )}
                                >
                                  {side === 'left' ? 'L' : 'R'}
                                </span>
                                <span className="font-mono text-[9px] text-[var(--spa-text-primary)] truncate">
                                  {speaker?.name || 'None'}
                                </span>
                              </div>
                              {b.audioPath && (
                                <Volume2 className="size-2.5 shrink-0 text-[var(--spa-magenta)]" />
                              )}
                            </div>
                            <div className="text-[10px] text-[var(--spa-text-secondary)] truncate mt-0.5">
                              {b.dialogueText.trim() || (
                                <span className="italic text-[var(--spa-text-muted)]">(empty)</span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>

                {/* Selected Beat Quick Actions Footer */}
                {selectedBeat && (
                  <div className="shrink-0 p-2 border-t border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] flex items-center justify-between gap-1">
                    <div className="inline-flex items-center gap-1">
                      <DeckIconButton
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={selectedBeatIdx === 0}
                        ariaLabel="Move beat up"
                        title="Move Beat Up (Alt+Up)"
                        onClick={() => moveBeat(selectedBeatIdx, -1)}
                      >
                        <ArrowUp className="size-3" />
                      </DeckIconButton>
                      <DeckIconButton
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={selectedBeatIdx >= draft.beats.length - 1}
                        ariaLabel="Move beat down"
                        title="Move Beat Down (Alt+Down)"
                        onClick={() => moveBeat(selectedBeatIdx, 1)}
                      >
                        <ArrowDown className="size-3" />
                      </DeckIconButton>
                      <DeckIconButton
                        type="button"
                        size="sm"
                        variant="secondary"
                        ariaLabel="Duplicate beat"
                        title="Duplicate Beat (Ctrl+D)"
                        onClick={() => duplicateBeat(selectedBeatIdx)}
                      >
                        <Copy className="size-3" />
                      </DeckIconButton>
                    </div>
                    <InlineConfirmArm
                      iconOnly
                      confirmPrompt="DEL?"
                      ariaLabel={`Delete beat ${selectedBeatIdx + 1}`}
                      onConfirm={() => removeBeat(selectedBeatIdx)}
                    />
                  </div>
                )}
              </section>

              {/* Center: Always-Visible 16:9 Live Stage */}
              <section className="flex-1 min-w-0 min-h-0 flex flex-col items-center justify-center p-3 bg-[#04060c] overflow-hidden gap-2">
                <div
                  ref={stageBoxRef}
                  className={cn(
                    'w-full max-w-[880px] aspect-video max-h-[calc(100%-26px)] border-2 shadow-[0_20px_50px_rgba(0,0,0,0.85)] overflow-hidden bg-[#050811]',
                    isPlayingPreview
                      ? 'border-[var(--spa-emerald)]'
                      : 'border-[var(--spa-border-bright)]'
                  )}
                >
                  {stageBeat ? (
                    <CutsceneStageCanvas
                      cutscene={draft}
                      beat={stageBeat}
                      beatIdx={selectedBeatIdx}
                      totalBeats={draft.beats.length}
                      characters={snapshot.characters}
                      embedded
                      previewPlaying={isPlayingPreview}
                      revealedCount={isPlayingPreview ? revealedCount : undefined}
                      isTypingDone={isPlayingPreview ? previewTypingDone : true}
                      shaking={isPlayingPreview ? previewShaking : false}
                      audioMuted={audioMuted}
                      onStageClick={isPlayingPreview ? handlePreviewAdvance : undefined}
                      onDialogueClick={isPlayingPreview ? undefined : openDialogueWriterFocused}
                      onSpritePointerDown={
                        isPlayingPreview ? undefined : handleStageSpritePointerDown
                      }
                      onSpriteWheel={isPlayingPreview ? undefined : handleStageSpriteWheel}
                      renderSpriteOverlay={isPlayingPreview ? undefined : renderStageSpriteOverlay}
                      headerSlot={
                        isPlayingPreview ? (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="relative z-30 px-3 py-1.5 flex items-center justify-between gap-2 bg-gradient-to-b from-[#03060f]/90 to-transparent"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="px-1.5 py-0.5 bg-[var(--spa-emerald)] text-[#06070a] font-mono text-[9px] font-bold uppercase tracking-wider shrink-0">
                                LIVE PREVIEW
                              </span>
                              <span className="font-mono text-[10px] uppercase tracking-wider text-cyan-200/90 spa-tabular truncate">
                                Beat {selectedBeatIdx + 1} / {draft.beats.length}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  const nextMuted = !audioMuted;
                                  setSetting('audioMuted', nextMuted);
                                  if (nextMuted) narrativeAudio.stop();
                                }}
                                title={audioMuted ? 'Unmute preview audio' : 'Mute preview audio'}
                                aria-label={audioMuted ? 'Unmute preview audio' : 'Mute preview audio'}
                                className={cn(
                                  'h-6 w-6 inline-flex items-center justify-center border cursor-pointer spa-snap',
                                  audioMuted
                                    ? 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                                    : 'bg-black/50 border-white/20 text-slate-200 hover:border-cyan-400'
                                )}
                              >
                                {audioMuted ? (
                                  <VolumeX className="size-3" />
                                ) : (
                                  <Volume2 className="size-3" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={stopInlinePreview}
                                className="h-6 px-2 inline-flex items-center gap-1 border border-rose-400/60 bg-rose-500/20 hover:bg-rose-500/35 text-rose-100 font-mono text-[9px] font-bold uppercase cursor-pointer spa-snap"
                              >
                                <Square className="size-2.5" />
                                <span>Stop (ESC)</span>
                              </button>
                            </div>
                          </div>
                        ) : undefined
                      }
                      className="w-full h-full"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-xs font-mono text-[var(--spa-text-secondary)]">
                      <span>No beat selected.</span>
                      <DeckButton type="button" size="sm" variant="emerald" onClick={addBeat}>
                        <Plus className="size-3" />
                        <span>Add First Beat</span>
                      </DeckButton>
                    </div>
                  )}
                </div>

                <div className="shrink-0 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10px] font-mono text-[var(--spa-text-muted)]">
                  {isPlayingPreview ? (
                    <>
                      <span>Click stage or SPACE: advance</span>
                      <span>·</span>
                      <span>Click beat in filmstrip: jump</span>
                      <span>·</span>
                      <span>ESC: stop preview</span>
                    </>
                  ) : (
                    <>
                      <span>Drag sprite: offset</span>
                      <span>·</span>
                      <span>Wheel on sprite: zoom</span>
                      <span>·</span>
                      <span>Click dialogue: open writer</span>
                      <span>·</span>
                      <span>Ctrl+Enter: next beat</span>
                    </>
                  )}
                </div>
              </section>

              {/* Right Sub-Pane: Selected Beat Inspector (w-[290px]) */}
              <aside className="w-[290px] shrink-0 min-h-0 border-l-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] flex flex-col overflow-hidden">
                <div className="shrink-0 px-3 py-2 border-b border-[var(--spa-border-dim)] flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--spa-cyan)] spa-tabular">
                    {selectedBeat ? `Beat #${selectedBeatIdx + 1} Inspector` : 'Beat Inspector'}
                  </span>
                  {selectedBeat && (
                    <TacticalSegmentedControl
                      value={selectedBeat.activeSide}
                      onValueChange={(next) => {
                        updateBeat(selectedBeatIdx, { activeSide: next });
                        setAuraEditSide(next);
                      }}
                      options={ACTIVE_SIDE_OPTIONS}
                      accent={selectedBeat.activeSide === 'left' ? 'emerald' : 'cyan'}
                      size="sm"
                      ariaLabel="Active Speaker Side"
                    />
                  )}
                </div>

                {selectedBeat ? (
                  <div className="flex-1 min-h-0 overflow-y-auto p-3 flex flex-col gap-3 menu-scroll">
                    {/* Left Character + Visual Expression Strip */}
                    <div className="flex flex-col gap-1.5 pb-2.5 border-b border-[var(--spa-border-dim)]">
                      <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-emerald)]">
                        Left Speaker
                      </span>
                      <TacticalSelect
                        size="sm"
                        accent="emerald"
                        value={
                          selectedBeat.leftCharacterId
                            ? String(selectedBeat.leftCharacterId)
                            : NO_CHAR_SENTINEL
                        }
                        options={leftCharOptions}
                        onValueChange={(val) =>
                          updateBeat(selectedBeatIdx, {
                            leftCharacterId: val === NO_CHAR_SENTINEL ? null : Number(val),
                          })
                        }
                        ariaLabel="Left Character"
                      />
                      {renderExpressionStrip('left', leftChar, selectedBeat.leftExpression)}
                    </div>

                    {/* Right Character + Visual Expression Strip */}
                    <div className="flex flex-col gap-1.5 pb-2.5 border-b border-[var(--spa-border-dim)]">
                      <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-cyan)]">
                        Right Speaker
                      </span>
                      <TacticalSelect
                        size="sm"
                        accent="cyan"
                        value={
                          selectedBeat.rightCharacterId
                            ? String(selectedBeat.rightCharacterId)
                            : NO_CHAR_SENTINEL
                        }
                        options={rightCharOptions}
                        onValueChange={(val) =>
                          updateBeat(selectedBeatIdx, {
                            rightCharacterId: val === NO_CHAR_SENTINEL ? null : Number(val),
                          })
                        }
                        ariaLabel="Right Character"
                      />
                      {renderExpressionStrip('right', rightChar, selectedBeat.rightExpression)}
                    </div>

                    {/* Sprite Outline & Aura Controls */}
                    <div className="flex flex-col gap-2 pb-2.5 border-b border-[var(--spa-border-dim)]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-amber-hot)]">
                          <Sparkles className="size-3" />
                          <span>Outline &amp; Aura</span>
                        </span>
                        <TacticalSegmentedControl
                          value={auraEditSide}
                          onValueChange={setAuraEditSide}
                          options={INSPECTOR_SIDE_OPTIONS}
                          accent={auraEditSide === 'left' ? 'emerald' : 'cyan'}
                          size="sm"
                          className="w-fit"
                          ariaLabel="Sprite Aura Target Side"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <TacticalSegmentedControl
                          value={activeSideAura.mode}
                          onValueChange={(nextMode) =>
                            updateBeatAura(selectedBeatIdx, auraEditSide, { mode: nextMode })
                          }
                          options={AURA_MODE_OPTIONS}
                          accent="amber"
                          size="sm"
                          className="w-fit"
                          ariaLabel="Sprite Aura Mode"
                        />
                        <ColorSwatchPicker
                          value={activeSideAura.color || auraSideTheme.accentHex}
                          onChange={(hex) =>
                            updateBeatAura(selectedBeatIdx, auraEditSide, {
                              mode: activeSideAura.mode === 'none' ? 'outline' : activeSideAura.mode,
                              color: hex,
                            })
                          }
                          onReset={() =>
                            updateBeatAura(selectedBeatIdx, auraEditSide, { color: undefined })
                          }
                          resetLabel="Faction Default"
                          title="Sprite Silhouette Color"
                        />
                      </div>

                      {(activeSideAura.mode === 'outline' || activeSideAura.mode === 'both') && (
                        <TacticalSliderField
                          label="Thickness"
                          min={1}
                          max={4}
                          step={1}
                          integer
                          unit="px"
                          accent="amber"
                          value={activeSideAura.thickness ?? 2}
                          onChange={(v) =>
                            updateBeatAura(selectedBeatIdx, auraEditSide, { thickness: v })
                          }
                        />
                      )}

                      {(activeSideAura.mode === 'aura' || activeSideAura.mode === 'both') && (
                        <TacticalSliderField
                          label="Glow Radius"
                          min={8}
                          max={32}
                          step={1}
                          integer
                          unit="px"
                          accent="cyan"
                          value={activeSideAura.glowRadius ?? 16}
                          onChange={(v) =>
                            updateBeatAura(selectedBeatIdx, auraEditSide, { glowRadius: v })
                          }
                        />
                      )}

                      {/* Compact Framing Readout & Reset */}
                      {activeSideFraming && (
                        <div className="flex items-center justify-between gap-2 pt-1 text-[10px] font-mono text-[var(--spa-text-secondary)]">
                          <span className="spa-tabular">
                            {activeSideFraming.scale.toFixed(2)}× · X {Math.round(activeSideFraming.offsetX)}% · Y {Math.round(activeSideFraming.offsetY)}%
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateBeatFraming(
                                selectedBeatIdx,
                                auraEditSide,
                                defaultSpriteFraming(auraEditSide === 'right')
                              )
                            }
                            title="Reset sprite framing to default"
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 border border-[var(--spa-border-dim)] hover:border-[var(--spa-cyan)] text-[9px] text-[var(--spa-text-secondary)] hover:text-[var(--spa-cyan)] cursor-pointer"
                          >
                            <RotateCcw className="size-2.5" />
                            <span>Reset</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Quick Stage Cues + Voice Clip + Backdrop Override */}
                    <div className="flex flex-col gap-2 pb-2.5 border-b border-[var(--spa-border-dim)]">
                      <div className="flex items-center gap-1.5">
                        <DeckButton
                          type="button"
                          size="sm"
                          variant={selectedCue.radioFilter ? 'amber' : 'secondary'}
                          onClick={() =>
                            patchBeatStageCue(selectedBeatIdx, {
                              radioFilter: !selectedCue.radioFilter,
                            })
                          }
                          title="Toggle subspace radio filter"
                        >
                          <Radio className="size-3" />
                          <span>Radio</span>
                        </DeckButton>
                        <DeckButton
                          type="button"
                          size="sm"
                          variant={selectedCue.screenShake ? 'danger' : 'secondary'}
                          onClick={() =>
                            patchBeatStageCue(selectedBeatIdx, {
                              screenShake: !selectedCue.screenShake,
                            })
                          }
                          title="Toggle screen shake on beat entry"
                        >
                          <Zap className="size-3" />
                          <span>Shake</span>
                        </DeckButton>
                      </div>

                      {/* Voice Clip */}
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-magenta)]">
                            Voice Clip
                          </span>
                          <div className="inline-flex items-center gap-1">
                            <DeckButton
                              type="button"
                              size="sm"
                              variant="magenta"
                              onClick={() => openVoicePickerForBeat(selectedBeatIdx)}
                            >
                              <Volume2 className="size-3" />
                              <span>{selectedBeat.audioPath ? 'Swap' : 'Pick Voice'}</span>
                            </DeckButton>
                            {selectedBeat.audioPath && (
                              <DeckIconButton
                                type="button"
                                size="sm"
                                variant="danger"
                                ariaLabel="Clear voice clip"
                                title="Clear voice clip"
                                onClick={() => updateBeat(selectedBeatIdx, { audioPath: '' })}
                              >
                                <X className="size-3" />
                              </DeckIconButton>
                            )}
                          </div>
                        </div>
                        {selectedBeat.audioPath && (
                          <TacticalAudioStrip
                            src={selectedBeat.audioPath}
                            compact
                            showRadioToggle
                            showVolume={false}
                            defaultRadioFilter={Boolean(selectedCue.radioFilter)}
                          />
                        )}
                      </div>

                      {/* Backdrop Override */}
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-cyan)]">
                            Backdrop Override
                          </span>
                          <div className="inline-flex items-center gap-1">
                            <DeckButton
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                useMediaLibraryStore.getState().open({
                                  category: 'backdrop',
                                  lockCategory: false,
                                  mode: 'browse',
                                  title: `Beat #${selectedBeatIdx + 1} Backdrop Override`,
                                  currentValue: selectedCue.backdropOverride || '',
                                  autoSelectOnUpload: true,
                                  onSelect: (asset) => {
                                    patchBeatStageCue(selectedBeatIdx, {
                                      backdropOverride: asset.filePath,
                                    });
                                    onMediaRefresh?.();
                                  },
                                  onUploaded: () => onMediaRefresh?.(),
                                })
                              }
                            >
                              <ImageIcon className="size-3" />
                              <span>Library</span>
                            </DeckButton>
                            {selectedCue.backdropOverride && (
                              <DeckIconButton
                                type="button"
                                size="sm"
                                variant="danger"
                                ariaLabel="Clear backdrop override"
                                title="Reset to cutscene default backdrop"
                                onClick={() =>
                                  patchBeatStageCue(selectedBeatIdx, { backdropOverride: undefined })
                                }
                              >
                                <X className="size-3" />
                              </DeckIconButton>
                            )}
                          </div>
                        </div>
                        <TacticalSelect
                          size="sm"
                          accent="cyan"
                          value={
                            BACKDROP_PRESETS.some(
                              (p) => p.value === (selectedCue.backdropOverride || '')
                            )
                              ? selectedCue.backdropOverride || ''
                              : ''
                          }
                          options={BACKDROP_PRESETS}
                          onValueChange={(val) =>
                            patchBeatStageCue(selectedBeatIdx, {
                              backdropOverride: val || undefined,
                            })
                          }
                          ariaLabel="Beat Backdrop Override Preset"
                        />
                        {selectedCue.backdropOverride &&
                          !BACKDROP_PRESETS.some((p) => p.value === selectedCue.backdropOverride) && (
                            <span className="font-mono text-[9px] text-[var(--spa-cyan)] truncate">
                              Custom: {selectedCue.backdropOverride.split('/').pop()}
                            </span>
                          )}
                      </div>
                    </div>

                    {/* Collapsed Advanced Stage Cue JSON */}
                    <ValidatedJsonDrawer
                      key={`cue-json-${selectedId}-${selectedBeatIdx}`}
                      label="Advanced Stage Cue JSON"
                      value={selectedBeat.stageCueJson || {}}
                      defaultOpen={false}
                      rows={5}
                      onChangeValid={(parsed) => {
                        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                          updateBeat(selectedBeatIdx, {
                            stageCueJson: parsed as CutsceneStageCue,
                          });
                        }
                      }}
                      onValidityChange={(valid) =>
                        setInvalidCueMap((prev) => ({ ...prev, [selectedBeatIdx]: !valid }))
                      }
                    />
                  </div>
                ) : (
                  <div className="p-4 text-xs font-mono text-[var(--spa-text-muted)]">
                    Select or add a beat to inspect.
                  </div>
                )}
              </aside>
            </div>

            {/* Docked Commit Bar */}
            <WorkbenchCommitBar
              dirtyCount={dirtyCount}
              saving={busy}
              hasInvalidJson={hasInvalidJson || !draft.slug.trim() || !draft.title.trim()}
              invalidReason={
                hasInvalidJson
                  ? 'Fix invalid Stage Cue JSON before saving'
                  : !draft.slug.trim() || !draft.title.trim()
                  ? 'Slug and Title are required'
                  : null
              }
              commitLabel="Save Cutscene"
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
            Select or create a cutscene to start sequencing.
          </div>
        )}
      </div>

      {/* Native Floating Dialogue Writer */}
      {draft && (
        <FloatingDialogueWriter
          isOpen={writerOpen}
          onClose={() => setWriterOpen(false)}
          boundsRef={workspaceBoundsRef}
          windowState={writerWindowState}
          onWindowStateChange={(patch) =>
            setWriterWindowState((prev) => ({ ...prev, ...patch }))
          }
          beats={draft.beats}
          selectedBeatIdx={selectedBeatIdx}
          onSelectBeat={(idx) => {
            setSelectedBeatIdx(idx);
            const targetBeat = draft.beats[idx];
            if (targetBeat) setAuraEditSide(targetBeat.activeSide);
          }}
          characters={snapshot.characters}
          onUpdateBeat={updateBeat}
          onAddNextBeat={addBeat}
          onPickVoiceClip={openVoicePickerForBeat}
          focusNonce={writerFocusNonce}
        />
      )}

      {/* Quick Script Paste Bulk Beat Generator Dialog */}
      <Dialog open={pasteDialogOpen} onOpenChange={setPasteDialogOpen}>
        <DialogContent className="sm:max-w-lg border-2 border-[var(--spa-amber)] bg-[#0b101b]">
          <DialogHeader>
            <DialogTitle className="text-[var(--spa-amber-hot)]">
              Quick Script Paste
            </DialogTitle>
            <DialogDescription className="font-mono text-[11px] text-[var(--spa-text-secondary)]">
              Paste lines as <code className="text-[var(--spa-cyan)]">NAME [expression]: Dialogue text</code>.
              Speakers auto-match cast names/slugs and assign Left/Right slots.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2">
            <Textarea
              rows={8}
              value={pasteScriptText}
              onChange={(e) => setPasteScriptText(e.target.value)}
              placeholder={`VANCE [smirk]: We're in.\nKORA [alert]: Incoming contacts on bearing 040.\nVANCE [neutral]: All squads, weapons free.`}
              className="rounded-none border-2 border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-amber)] bg-[var(--spa-bg-obsidian)] font-mono text-xs leading-relaxed text-[var(--spa-text-primary)] select-text"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
              <span className="text-[var(--spa-cyan)] font-bold spa-tabular">
                Detected {parsedScriptLines.length} beat
                {parsedScriptLines.length === 1 ? '' : 's'}
              </span>
              {parsedScriptLines.length > 0 && (
                <span className="text-[var(--spa-text-secondary)]">
                  Matched:{' '}
                  <strong className="text-[var(--spa-emerald)]">
                    {parsedScriptLines.filter((l) => l.matchedChar !== null).length}
                  </strong>{' '}
                  / {parsedScriptLines.length}
                </span>
              )}
            </div>

            {parsedScriptLines.some((l) => !l.matchedChar) && (
              <div className="px-2 py-1 border border-[var(--spa-amber)]/50 bg-[var(--spa-amber-dim)] font-mono text-[10px] text-[var(--spa-amber-hot)]">
                Unmatched speaker(s):{' '}
                {Array.from(
                  new Set(
                    parsedScriptLines
                      .filter((l) => !l.matchedChar)
                      .map((l) => l.speakerRaw)
                  )
                ).join(', ')}{' '}
                (will keep current slot speaker)
              </div>
            )}
          </div>

          <DialogFooter>
            <DeckButton
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setPasteDialogOpen(false)}
            >
              Cancel
            </DeckButton>
            <DeckButton
              type="button"
              size="sm"
              variant="amber"
              disabled={parsedScriptLines.length === 0}
              onClick={() => applyPastedScript('replace')}
            >
              Replace Beats ({parsedScriptLines.length})
            </DeckButton>
            <DeckButton
              type="button"
              size="sm"
              variant="emerald"
              disabled={parsedScriptLines.length === 0}
              onClick={() => applyPastedScript('append')}
            >
              Append Beats ({parsedScriptLines.length})
            </DeckButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
