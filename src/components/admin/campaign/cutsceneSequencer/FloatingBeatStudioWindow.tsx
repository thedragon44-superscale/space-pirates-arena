// src/components/admin/campaign/cutsceneSequencer/FloatingBeatStudioWindow.tsx
// Combined draggable, resizable, collapsible, scrollable Floating Window merging Beats list,
// upgraded Layer/Bubble Stack + Inspector, and Beat Deck/Cues/Audio controls (zero legacy L/R).
import React, { useMemo, useState } from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDown,
  ArrowUp,
  Camera,
  ChevronLeft,
  ChevronRight,
  ChevronsDown,
  ChevronsUp,
  Copy,
  Crosshair,
  Eye,
  EyeOff,
  FastForward,
  FilePlus2,
  Film,
  FlipHorizontal2,
  GripVertical,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  Lock,
  MessageSquare,
  MessageSquarePlus,
  Music,
  Plus,
  Radio,
  RotateCcw,
  Sliders,
  Sparkles,
  Trash2,
  Unlock,
  UserPlus,
  Volume2,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import {
  CutsceneBeat,
  CutsceneBottomDeck,
  CutsceneBottomDeckMode,
  CutsceneBubbleStyle,
  CutsceneCameraEasing,
  CutsceneLayerBlendMode,
  CutsceneLayerEnterPreset,
  CutsceneLayerIdlePreset,
  CutsceneSpeechBubble,
  CutsceneStageCue,
  CutsceneStageLayer,
  CutsceneTransitionType,
  NarrativeCharacter,
} from '../../../../services/campaignService';
import { resolveNarrativeMediaUrl } from '../../../../utils/mediaUrl';
import { cn } from '@/lib/utils';
import { getFactionTheme, resolvePortraitPath } from '@/utils/factionStyles';
import { useMediaLibraryStore } from '@/stores/useMediaLibraryStore';
import { ColorSwatchPicker } from '../../../common/color/ColorSwatchPicker';
import { FloatingWindow } from '../../../common/FloatingWindow';
import { ConfigHelpTrigger } from '../../../common/VariableInfoModal';
import {
  DeckButton,
  DeckIconButton,
  InlineConfirmArm,
  TacticalAudioStrip,
  TacticalSegmentedControl,
  TacticalSelect,
  TacticalSliderField,
  ValidatedJsonDrawer,
} from '../../ui';
import {
  DEFAULT_FREEFORM_DECK_RECT,
} from '../../../campaign/CutsceneStageCanvas';
import { LAYER_MAX_SCALE, LAYER_MIN_SCALE } from './CutsceneStageZone';
import {
  AURA_MODE_OPTIONS,
  BACKDROP_PRESETS,
  BLEND_MODE_OPTIONS,
  BOTTOM_DECK_MODE_OPTIONS,
  BUBBLE_STYLE_OPTIONS,
  SelectedStageItem,
} from './sequencerUtils';

export interface BeatStudioWindowState {
  x: number | null;
  y: number | null;
  width: number;
  height: number;
  collapsed: boolean;
}

export const DEFAULT_BEAT_STUDIO_WINDOW_STATE: BeatStudioWindowState = {
  x: null,
  y: null,
  width: 396,
  height: 580,
  collapsed: false,
};

type StudioTab = 'layers' | 'beats' | 'cues';
type StackFilter = 'all' | 'character' | 'asset' | 'bubble';

export interface FloatingBeatStudioWindowProps {
  isOpen: boolean;
  onClose: () => void;
  boundsRef: React.RefObject<HTMLElement | null>;
  zIndex: number;
  onFocus: () => void;
  windowState: BeatStudioWindowState;
  onWindowStateChange: (patch: Partial<BeatStudioWindowState>) => void;
  selectedId: number;
  beats: CutsceneBeat[];
  selectedBeatIdx: number;
  characters: NarrativeCharacter[];
  selectedStageItem: SelectedStageItem;
  onSelectStageItem: (item: SelectedStageItem) => void;
  onSelectBeat: (idx: number) => void;
  onAddBeat: () => void;
  onAddBlankBeat: () => void;
  onMoveBeat: (idx: number, dir: -1 | 1) => void;
  onDuplicateBeat: (idx: number) => void;
  onRemoveBeat: (idx: number) => void;
  onUpdateBeat: (idx: number, patch: Partial<CutsceneBeat>) => void;
  onPatchBeatStageCue: (idx: number, cuePatch: Partial<CutsceneStageCue>) => void;
  onSpawnCharacterLayer: (character: NarrativeCharacter) => void;
  onOpenMediaPickerForStage: () => void;
  onAddBubble: () => void;
  onUpdateLayer: (
    beatIdx: number,
    layerId: string,
    patch: Partial<CutsceneStageLayer>
  ) => void;
  onPropagateLayerTransformForward: (beatIdx: number, layerId: string) => void;
  onDuplicateLayer: (beatIdx: number, layerId: string) => void;
  onDeleteLayer: (beatIdx: number, layerId: string) => void;
  onMoveLayerZ: (beatIdx: number, layerId: string, delta: -1 | 1) => void;
  onMoveLayerEdgeZ: (beatIdx: number, layerId: string, edge: 'front' | 'back') => void;
  onReorderLayerBefore: (beatIdx: number, draggedId: string, targetId: string) => void;
  onUpdateBubble: (
    beatIdx: number,
    bubbleId: string,
    patch: Partial<CutsceneSpeechBubble>
  ) => void;
  onDuplicateBubble: (beatIdx: number, bubbleId: string) => void;
  onDeleteBubble: (beatIdx: number, bubbleId: string) => void;
  onMoveBubbleZ: (beatIdx: number, bubbleId: string, delta: -1 | 1) => void;
  onUpdateBottomDeck: (beatIdx: number, deck: CutsceneBottomDeck) => void;
  onOpenVoicePicker: (idx: number) => void;
  onCueValidityChange: (beatIdx: number, valid: boolean) => void;
  onMediaRefresh?: () => void;
}

const SCALE_PRESETS = [0.25, 0.5, 1, 2, 4] as const;

const LAYER_ENTER_OPTIONS: Array<{ value: CutsceneLayerEnterPreset; label: string }> = [
  { value: 'none', label: 'None' },
  { value: 'fade', label: 'Fade' },
  { value: 'slide_left', label: 'Slide L' },
  { value: 'slide_right', label: 'Slide R' },
  { value: 'zoom_punch', label: 'Zoom Punch' },
];

const LAYER_IDLE_OPTIONS: Array<{ value: CutsceneLayerIdlePreset; label: string }> = [
  { value: 'none', label: 'None' },
  { value: 'hover_float', label: 'Hover Float' },
  { value: 'hologram_flicker', label: 'Holo Flicker' },
  { value: 'pulse', label: 'Pulse' },
];

const TRANSITION_OPTIONS: Array<{ value: CutsceneTransitionType; label: string }> = [
  { value: 'cut', label: 'Cut' },
  { value: 'fade_black', label: 'Fade Black' },
  { value: 'flash_white', label: 'Flash White' },
  { value: 'scanline_wipe', label: 'Scanline Wipe' },
];

const CAMERA_EASING_OPTIONS: Array<{ value: CutsceneCameraEasing; label: string }> = [
  { value: 'ease-out', label: 'Ease Out' },
  { value: 'ease-in-out', label: 'Ease In-Out' },
  { value: 'linear', label: 'Linear' },
];

export const FloatingBeatStudioWindow: React.FC<FloatingBeatStudioWindowProps> = ({
  isOpen,
  onClose,
  boundsRef,
  zIndex,
  onFocus,
  windowState,
  onWindowStateChange,
  selectedId,
  beats,
  selectedBeatIdx,
  characters,
  selectedStageItem,
  onSelectStageItem,
  onSelectBeat,
  onAddBeat,
  onAddBlankBeat,
  onMoveBeat,
  onDuplicateBeat,
  onRemoveBeat,
  onUpdateBeat,
  onPatchBeatStageCue,
  onSpawnCharacterLayer,
  onOpenMediaPickerForStage,
  onAddBubble,
  onUpdateLayer,
  onPropagateLayerTransformForward,
  onDuplicateLayer,
  onDeleteLayer,
  onMoveLayerZ,
  onMoveLayerEdgeZ,
  onReorderLayerBefore,
  onUpdateBubble,
  onDuplicateBubble,
  onDeleteBubble,
  onMoveBubbleZ,
  onUpdateBottomDeck,
  onOpenVoicePicker,
  onCueValidityChange,
  onMediaRefresh,
}) => {
  const [activeTab, setActiveTab] = useState<StudioTab>('layers');
  const [stackFilter, setStackFilter] = useState<StackFilter>('all');
  const [charSpawnOpen, setCharSpawnOpen] = useState<boolean>(false);
  const [draggedLayerId, setDraggedLayerId] = useState<string | null>(null);
  const [dragOverLayerId, setDragOverLayerId] = useState<string | null>(null);

  const selectedBeat = beats[selectedBeatIdx] ?? null;

  const charByKey = useMemo(() => {
    const map = new Map<string, NarrativeCharacter>();
    for (const c of characters) {
      map.set(String(c.id), c);
      if (c.slug) map.set(c.slug.toLowerCase(), c);
    }
    return map;
  }, [characters]);

  const charSelectOptions = useMemo(
    () =>
      characters.map((c) => ({
        value: String(c.id),
        label: c.name,
        colorDot: getFactionTheme(c.frameStyle).accentHex,
      })),
    [characters]
  );

  const selectedCue = (selectedBeat?.stageCueJson || {}) as CutsceneStageCue;

  const sortedLayersDesc = useMemo(() => {
    if (!selectedBeat?.layers) return [];
    return [...selectedBeat.layers].sort((a, b) => (b.z_index ?? 0) - (a.z_index ?? 0));
  }, [selectedBeat?.layers]);

  const sortedBubblesDesc = useMemo(() => {
    if (!selectedBeat?.bubbles) return [];
    return [...selectedBeat.bubbles].sort((a, b) => (b.z_index ?? 0) - (a.z_index ?? 0));
  }, [selectedBeat?.bubbles]);

  const filteredLayers = useMemo(() => {
    if (stackFilter === 'bubble') return [];
    if (stackFilter === 'character') {
      return sortedLayersDesc.filter((l) => l.kind === 'character');
    }
    if (stackFilter === 'asset') {
      return sortedLayersDesc.filter((l) => l.kind !== 'character');
    }
    return sortedLayersDesc;
  }, [sortedLayersDesc, stackFilter]);

  const filteredBubbles = useMemo(() => {
    if (stackFilter === 'character' || stackFilter === 'asset') return [];
    return sortedBubblesDesc;
  }, [sortedBubblesDesc, stackFilter]);

  const selectedLayer = useMemo<CutsceneStageLayer | null>(() => {
    if (!selectedBeat?.layers || selectedStageItem?.kind !== 'layer') return null;
    return selectedBeat.layers.find((l) => l.id === selectedStageItem.id) ?? null;
  }, [selectedBeat?.layers, selectedStageItem]);

  const downstreamTrackMatchCount = useMemo(() => {
    if (!selectedLayer) return 0;
    const tid = selectedLayer.track_id || selectedLayer.id;
    let count = 0;
    for (let i = selectedBeatIdx + 1; i < beats.length; i++) {
      if (beats[i]?.layers?.some((l) => (l.track_id || l.id) === tid)) {
        count++;
      }
    }
    return count;
  }, [selectedLayer, selectedBeatIdx, beats]);

  const selectedBubble = useMemo<CutsceneSpeechBubble | null>(() => {
    if (!selectedBeat?.bubbles || selectedStageItem?.kind !== 'bubble') return null;
    return selectedBeat.bubbles.find((b) => b.id === selectedStageItem.id) ?? null;
  }, [selectedBeat?.bubbles, selectedStageItem]);

  const selectedLayerChar = useMemo<NarrativeCharacter | null>(() => {
    if (!selectedLayer || selectedLayer.kind !== 'character' || !selectedLayer.pilot_id) {
      return null;
    }
    return (
      charByKey.get(selectedLayer.pilot_id) ||
      charByKey.get(selectedLayer.pilot_id.toLowerCase()) ||
      null
    );
  }, [selectedLayer, charByKey]);

  const anyHidden = useMemo(
    () => sortedLayersDesc.some((l) => Boolean(l.hidden)),
    [sortedLayersDesc]
  );
  const anyLocked = useMemo(
    () => sortedLayersDesc.some((l) => Boolean(l.locked)),
    [sortedLayersDesc]
  );

  const resolveLayerThumb = (layer: CutsceneStageLayer): string => {
    if (layer.kind === 'character' && layer.pilot_id) {
      const ch =
        charByKey.get(layer.pilot_id) || charByKey.get(layer.pilot_id.toLowerCase()) || null;
      if (ch) {
        const p = resolvePortraitPath(ch, layer.emote);
        if (p) return p;
      }
    }
    return resolveNarrativeMediaUrl(layer.asset_url) || '';
  };

  const getLayerLabel = (layer: CutsceneStageLayer): string => {
    if (layer.kind === 'character' && layer.pilot_id) {
      const ch =
        charByKey.get(layer.pilot_id) || charByKey.get(layer.pilot_id.toLowerCase());
      if (ch) return `${ch.name}${layer.emote ? ` [${layer.emote}]` : ''}`;
    }
    const tail = (layer.asset_url || '').split('/').pop()?.replace(/\.[^.]+$/, '');
    return tail || layer.kind.toUpperCase();
  };

  const resolveBeatThumb = (beat: CutsceneBeat): { url: string; accent: string } => {
    const layers = [...(beat.layers || [])]
      .filter((l) => !l.hidden)
      .sort((a, b) => (b.z_index ?? 0) - (a.z_index ?? 0));
    const charLayer = layers.find((l) => l.kind === 'character');
    const primary = charLayer || layers[0];
    if (!primary) return { url: '', accent: '#334155' };
    let accent = '#38bdf8';
    if (primary.kind === 'character' && primary.pilot_id) {
      const ch =
        charByKey.get(primary.pilot_id) || charByKey.get(primary.pilot_id.toLowerCase());
      if (ch) accent = getFactionTheme(ch.frameStyle).accentHex;
    } else if (primary.kind === 'vfx') {
      accent = '#fbbf24';
    }
    return { url: resolveLayerThumb(primary), accent };
  };

  const handleBulkLayers = (patch: Partial<CutsceneStageLayer>) => {
    if (!selectedBeat?.layers) return;
    onUpdateBeat(selectedBeatIdx, {
      layers: selectedBeat.layers.map((l) => ({ ...l, ...patch })),
    });
  };

  const currentDeck: CutsceneBottomDeck = selectedBeat?.bottom_deck ?? {
    mode: 'hidden',
    header: '',
    body: '',
  };

  const handleSelectDeckMode = (mode: CutsceneBottomDeckMode) => {
    if (!selectedBeat) return;
    onUpdateBottomDeck(selectedBeatIdx, {
      mode,
      header:
        currentDeck.header || (mode === 'datadoc' ? 'INTERCEPT // LOG 01' : ''),
      body: currentDeck.body ?? '',
    });
  };

  const positionProp =
    windowState.x !== null && windowState.y !== null
      ? { x: windowState.x, y: windowState.y }
      : null;

  return (
    <FloatingWindow
      title="Beat Studio"
      badge={
        selectedBeat ? (
          <span className="px-1.5 py-0.5 bg-[var(--spa-cyan-dim)] border border-[var(--spa-cyan)] text-[var(--spa-cyan)] font-mono text-[9px] font-bold uppercase spa-tabular">
            #{selectedBeatIdx + 1}/{beats.length}
          </span>
        ) : undefined
      }
      accentColor="#22d3ee"
      isOpen={isOpen}
      onClose={onClose}
      boundsRef={boundsRef}
      defaultAnchor="top-right"
      defaultOffset={{ x: 14, y: 14 }}
      zIndex={zIndex}
      onFocus={onFocus}
      collapsible
      collapsed={windowState.collapsed}
      onCollapsedChange={(collapsed) => onWindowStateChange({ collapsed })}
      resizable
      minWidth={320}
      minHeight={280}
      maxWidth={920}
      maxHeight={920}
      position={positionProp}
      onPositionChange={(pos) => onWindowStateChange({ x: pos.x, y: pos.y })}
      size={{ width: windowState.width, height: windowState.height }}
      onSizeChange={(sz) => onWindowStateChange({ width: sz.width, height: sz.height })}
    >
      {/* Sticky Beat Quick-Pager + 3-Tab Switcher */}
      <div className="sticky top-0 z-10 bg-[#080d1a]/98 border-b border-[var(--spa-border-dim)] px-2.5 py-2 flex flex-col gap-1.5">
        {/* Compact Beat Quick-Nav Bar */}
        <div className="flex items-center justify-between gap-1.5">
          <div className="inline-flex items-center gap-1">
            <DeckIconButton
              type="button"
              size="sm"
              variant="secondary"
              disabled={selectedBeatIdx <= 0}
              ariaLabel="Previous beat"
              title="Previous Beat"
              onClick={() => onSelectBeat(Math.max(0, selectedBeatIdx - 1))}
            >
              <ChevronLeft className="size-3" />
            </DeckIconButton>
            <span className="min-w-[66px] text-center font-mono text-[10px] font-bold text-[var(--spa-amber-hot)] spa-tabular">
              {beats.length > 0 ? `Beat ${selectedBeatIdx + 1} / ${beats.length}` : '0 Beats'}
            </span>
            <DeckIconButton
              type="button"
              size="sm"
              variant="secondary"
              disabled={selectedBeatIdx >= beats.length - 1}
              ariaLabel="Next beat"
              title="Next Beat"
              onClick={() => onSelectBeat(Math.min(beats.length - 1, selectedBeatIdx + 1))}
            >
              <ChevronRight className="size-3" />
            </DeckIconButton>
          </div>

          <div className="inline-flex items-center gap-1">
            {selectedBeat && (
              <DeckIconButton
                type="button"
                size="sm"
                variant="secondary"
                ariaLabel="Clone current beat"
                title="Clone Beat (deep-copies layers, bubbles & deck)"
                onClick={() => onDuplicateBeat(selectedBeatIdx)}
              >
                <Copy className="size-3" />
              </DeckIconButton>
            )}
            <DeckButton
              type="button"
              size="sm"
              variant="secondary"
              onClick={onAddBlankBeat}
              title="Insert a fresh Blank Cut beat after current"
            >
              <FilePlus2 className="size-3" />
              <span>Blank</span>
            </DeckButton>
            <DeckButton
              type="button"
              size="sm"
              variant="emerald"
              onClick={onAddBeat}
              title="Continue Scene: carry layers & backdrop into next beat (Ctrl+Enter)"
            >
              <Plus className="size-3" />
              <span>Beat</span>
            </DeckButton>
          </div>
        </div>

        {/* Tab Bar */}
        <div
          role="tablist"
          aria-label="Beat Studio Tabs"
          className="grid grid-cols-3 gap-1 bg-[#050810] p-0.5 border border-[var(--spa-border-dim)]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'layers'}
            onClick={() => setActiveTab('layers')}
            className={cn(
              'py-1 inline-flex items-center justify-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider cursor-pointer transition-colors',
              activeTab === 'layers'
                ? 'bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)] border border-[var(--spa-cyan)]/70'
                : 'border border-transparent text-[var(--spa-text-secondary)] hover:text-white'
            )}
          >
            <Layers className="size-3 shrink-0" />
            <span>
              Layers ({sortedLayersDesc.length + sortedBubblesDesc.length})
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'beats'}
            onClick={() => setActiveTab('beats')}
            className={cn(
              'py-1 inline-flex items-center justify-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider cursor-pointer transition-colors',
              activeTab === 'beats'
                ? 'bg-amber-500/20 text-amber-200 border border-amber-400/70'
                : 'border border-transparent text-[var(--spa-text-secondary)] hover:text-white'
            )}
          >
            <Film className="size-3 shrink-0" />
            <span>Beats ({beats.length})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'cues'}
            onClick={() => setActiveTab('cues')}
            className={cn(
              'py-1 inline-flex items-center justify-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider cursor-pointer transition-colors',
              activeTab === 'cues'
                ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/70'
                : 'border border-transparent text-[var(--spa-text-secondary)] hover:text-white'
            )}
          >
            <Sliders className="size-3 shrink-0" />
            <span>Deck &amp; Cues</span>
          </button>
        </div>
      </div>

      {/* Scrollable Tab Body */}
      <div className="p-2.5 flex flex-col gap-3">
        {/* ================= TAB 1: LAYERS & INSPECTOR ================= */}
        {activeTab === 'layers' && (
          <>
            {!selectedBeat ? (
              <div className="p-4 border border-dashed border-[var(--spa-border-dim)] text-center font-mono text-[11px] text-[var(--spa-text-muted)]">
                Add a beat to start composing layers.
              </div>
            ) : (
              <>
                {/* Spawn Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex flex-wrap items-center gap-1">
                    {characters.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setCharSpawnOpen((v) => !v)}
                        title="Spawn character layer onto stage"
                        className={cn(
                          'h-6 px-2 inline-flex items-center gap-1 border font-mono text-[9px] font-bold uppercase cursor-pointer',
                          charSpawnOpen
                            ? 'border-emerald-400 bg-emerald-500/25 text-emerald-100'
                            : 'border-emerald-400/50 bg-emerald-500/12 hover:bg-emerald-500/22 text-emerald-200'
                        )}
                      >
                        <UserPlus className="size-3" />
                        <span>+ Char</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onOpenMediaPickerForStage}
                      title="Add Prop or VFX layer from Media Library"
                      className="h-6 px-2 inline-flex items-center gap-1 border border-[var(--spa-border-cyan)] bg-[var(--spa-cyan-dim)] hover:brightness-125 text-[var(--spa-cyan)] font-mono text-[9px] font-bold uppercase cursor-pointer"
                    >
                      <ImagePlus className="size-3" />
                      <span>+ Prop/VFX</span>
                    </button>
                    <button
                      type="button"
                      onClick={onAddBubble}
                      title="Add speech bubble"
                      className="h-6 px-2 inline-flex items-center gap-1 border border-amber-400/60 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 font-mono text-[9px] font-bold uppercase cursor-pointer"
                    >
                      <MessageSquarePlus className="size-3" />
                      <span>+ Bubble</span>
                    </button>
                  </div>

                  {/* Quick Bulk Visibility / Unlock */}
                  <div className="inline-flex items-center gap-1">
                    {anyHidden && (
                      <button
                        type="button"
                        onClick={() => handleBulkLayers({ hidden: false })}
                        title="Show all hidden layers"
                        className="h-6 px-1.5 border border-[var(--spa-border-dim)] hover:border-cyan-400 text-[9px] font-mono text-cyan-200 cursor-pointer"
                      >
                        Show All
                      </button>
                    )}
                    {anyLocked && (
                      <button
                        type="button"
                        onClick={() => handleBulkLayers({ locked: false })}
                        title="Unlock all locked layers"
                        className="h-6 px-1.5 border border-[var(--spa-border-dim)] hover:border-amber-400 text-[9px] font-mono text-amber-200 cursor-pointer"
                      >
                        Unlock All
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline Character Quick-Spawn Drawer */}
                {charSpawnOpen && characters.length > 0 && (
                  <div className="p-2 bg-[#050914] border border-emerald-400/45 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[9px] font-bold uppercase text-emerald-300">
                        Click Character to Add Layer
                      </span>
                      <button
                        type="button"
                        onClick={() => setCharSpawnOpen(false)}
                        className="text-[var(--spa-text-muted)] hover:text-white cursor-pointer"
                      >
                        <X className="size-3" />
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1 max-h-[116px] overflow-y-auto menu-scroll">
                      {characters.map((ch) => {
                        const thumb = resolvePortraitPath(
                          ch,
                          ch.expressions?.[0]?.expressionTag
                        );
                        const accent = getFactionTheme(ch.frameStyle).accentHex;
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => {
                              onSpawnCharacterLayer(ch);
                              setCharSpawnOpen(false);
                            }}
                            className="px-1.5 py-1 border border-[var(--spa-border-dim)] hover:border-emerald-400 bg-[var(--spa-surface-well)] inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <div
                              className="w-5 h-6 bg-[#04070e] border overflow-hidden flex items-end justify-center shrink-0"
                              style={{ borderColor: accent }}
                            >
                              {thumb ? (
                                <img
                                  src={thumb}
                                  alt={ch.name}
                                  className="w-full h-full object-contain object-bottom"
                                  draggable={false}
                                />
                              ) : null}
                            </div>
                            <span className="font-mono text-[9px] font-bold text-slate-100 max-w-[96px] truncate">
                              {ch.name}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Filter Pills */}
                {(sortedLayersDesc.length > 0 || sortedBubblesDesc.length > 0) && (
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: 'all', label: `All (${sortedLayersDesc.length + sortedBubblesDesc.length})` },
                        {
                          id: 'character',
                          label: `Char (${sortedLayersDesc.filter((l) => l.kind === 'character').length})`,
                        },
                        {
                          id: 'asset',
                          label: `Prop/VFX (${sortedLayersDesc.filter((l) => l.kind !== 'character').length})`,
                        },
                        { id: 'bubble', label: `Bubbles (${sortedBubblesDesc.length})` },
                      ] as const
                    ).map((pill) => (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => setStackFilter(pill.id)}
                        className={cn(
                          'px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase border cursor-pointer spa-tabular',
                          stackFilter === pill.id
                            ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] text-[var(--spa-cyan)]'
                            : 'bg-[#050811] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-white'
                        )}
                      >
                        {pill.label}
                      </button>
                    ))}
                  </div>
                )}

                {/* Stack Cards (Bubbles + Drag-Reorderable Layers) */}
                {filteredBubbles.length === 0 && filteredLayers.length === 0 ? (
                  <div className="p-3 border border-dashed border-[var(--spa-border-dim)] bg-[#060912]/70 font-mono text-[10px] text-[var(--spa-text-muted)] text-center">
                    {sortedLayersDesc.length === 0 && sortedBubblesDesc.length === 0
                      ? 'Blank canvas. Click + Char, + Prop/VFX, + Bubble, or drag from the Cast tab.'
                      : 'No items match this filter.'}
                  </div>
                ) : (
                  <div className="flex flex-col gap-1">
                    {/* Speech Bubbles */}
                    {filteredBubbles.map((b, idx) => {
                      const active =
                        selectedStageItem?.kind === 'bubble' && selectedStageItem.id === b.id;
                      return (
                        <div
                          key={b.id}
                          onClick={() => onSelectStageItem({ kind: 'bubble', id: b.id })}
                          className={cn(
                            'px-2 py-1.5 border flex items-center justify-between gap-1.5 cursor-pointer spa-snap',
                            active
                              ? 'bg-amber-500/20 border-amber-400 text-amber-50'
                              : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-amber-400/60 text-[var(--spa-text-primary)]'
                          )}
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <div className="size-8 shrink-0 bg-[#140e06] border border-amber-400/50 flex flex-col items-center justify-center">
                              <MessageSquare className="size-3.5 text-amber-300" />
                              <span className="font-mono text-[7px] font-bold text-amber-200/80 uppercase">
                                Z{b.z_index ?? 0}
                              </span>
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1">
                                <span className="px-1 font-mono text-[8px] font-bold uppercase bg-amber-500/25 text-amber-200">
                                  {b.style === 'narration_tag' ? 'NARR' : b.style}
                                </span>
                                <span className="font-mono text-[10px] font-semibold truncate">
                                  {b.speaker_label || 'Speech Bubble'}
                                </span>
                              </div>
                              <div className="text-[10px] text-[var(--spa-text-secondary)] truncate">
                                {b.text || '(empty)'}
                              </div>
                            </div>
                          </div>

                          <div
                            className="inline-flex items-center gap-0.5 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => onMoveBubbleZ(selectedBeatIdx, b.id, 1)}
                              title="Bring bubble forward"
                              className="p-1 text-[var(--spa-text-secondary)] hover:text-white disabled:opacity-25 cursor-pointer"
                            >
                              <ArrowUp className="size-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === filteredBubbles.length - 1}
                              onClick={() => onMoveBubbleZ(selectedBeatIdx, b.id, -1)}
                              title="Send bubble back"
                              className="p-1 text-[var(--spa-text-secondary)] hover:text-white disabled:opacity-25 cursor-pointer"
                            >
                              <ArrowDown className="size-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDuplicateBubble(selectedBeatIdx, b.id)}
                              title="Duplicate bubble"
                              className="p-1 text-[var(--spa-text-secondary)] hover:text-amber-200 cursor-pointer"
                            >
                              <Copy className="size-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteBubble(selectedBeatIdx, b.id)}
                              title="Delete bubble"
                              className="p-1 text-rose-300/80 hover:text-rose-200 cursor-pointer"
                            >
                              <Trash2 className="size-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {/* Stage Layers (with thumbnails & drag-and-drop Z-order reordering) */}
                    {filteredLayers.map((l, idx) => {
                      const active =
                        selectedStageItem?.kind === 'layer' && selectedStageItem.id === l.id;
                      const thumbUrl = resolveLayerThumb(l);
                      const isDragOver = dragOverLayerId === l.id && draggedLayerId !== l.id;

                      return (
                        <div
                          key={l.id}
                          draggable={stackFilter === 'all'}
                          onDragStart={(e) => {
                            setDraggedLayerId(l.id);
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', l.id);
                          }}
                          onDragOver={(e) => {
                            if (!draggedLayerId || draggedLayerId === l.id) return;
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                            if (dragOverLayerId !== l.id) setDragOverLayerId(l.id);
                          }}
                          onDragLeave={() => {
                            if (dragOverLayerId === l.id) setDragOverLayerId(null);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            if (draggedLayerId && draggedLayerId !== l.id) {
                              onReorderLayerBefore(selectedBeatIdx, draggedLayerId, l.id);
                            }
                            setDraggedLayerId(null);
                            setDragOverLayerId(null);
                          }}
                          onDragEnd={() => {
                            setDraggedLayerId(null);
                            setDragOverLayerId(null);
                          }}
                          onClick={() => onSelectStageItem({ kind: 'layer', id: l.id })}
                          className={cn(
                            'px-1.5 py-1.5 border flex items-center justify-between gap-1.5 cursor-pointer spa-snap',
                            active
                              ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] text-white'
                              : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)] text-[var(--spa-text-primary)]',
                            isDragOver && 'border-t-2 border-t-amber-400',
                            l.hidden && 'opacity-50'
                          )}
                        >
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            {stackFilter === 'all' && (
                              <GripVertical
                                className="size-3 text-[var(--spa-text-muted)] shrink-0 cursor-grab"
                                aria-hidden="true"
                              />
                            )}
                            <div className="size-8 shrink-0 bg-[#050811] border border-white/15 overflow-hidden flex items-center justify-center">
                              {thumbUrl ? (
                                <img
                                  src={thumbUrl}
                                  alt=""
                                  className="w-full h-full object-contain"
                                  draggable={false}
                                />
                              ) : (
                                <span className="font-mono text-[8px] text-[var(--spa-text-muted)] uppercase">
                                  {l.kind.slice(0, 3)}
                                </span>
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1">
                                <span
                                  className={cn(
                                    'px-1 font-mono text-[8px] font-bold uppercase shrink-0',
                                    l.kind === 'character'
                                      ? 'bg-emerald-500/25 text-emerald-200'
                                      : l.kind === 'vfx'
                                      ? 'bg-amber-500/25 text-amber-200'
                                      : 'bg-cyan-500/25 text-cyan-200'
                                  )}
                                >
                                  {l.kind === 'character'
                                    ? 'CHR'
                                    : l.kind === 'vfx'
                                    ? 'VFX'
                                    : 'PRP'}
                                </span>
                                <span className="font-mono text-[10px] font-semibold truncate">
                                  {getLayerLabel(l)}
                                </span>
                              </div>
                              <div className="font-mono text-[9px] text-[var(--spa-text-muted)] spa-tabular truncate">
                                Z{l.z_index ?? 0} · {Math.round(l.x)},{Math.round(l.y)} ·{' '}
                                {(l.scale ?? 1).toFixed(2)}×
                                {l.rotation ? ` · ${Math.round(l.rotation)}°` : ''}
                              </div>
                            </div>
                          </div>

                          <div
                            className="inline-flex items-center gap-0.5 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => onMoveLayerEdgeZ(selectedBeatIdx, l.id, 'front')}
                              title="Bring to Front"
                              className="p-0.5 text-[var(--spa-text-secondary)] hover:text-cyan-300 disabled:opacity-25 cursor-pointer"
                            >
                              <ChevronsUp className="size-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => onMoveLayerZ(selectedBeatIdx, l.id, 1)}
                              title="Bring Forward"
                              className="p-0.5 text-[var(--spa-text-secondary)] hover:text-white disabled:opacity-25 cursor-pointer"
                            >
                              <ArrowUp className="size-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === filteredLayers.length - 1}
                              onClick={() => onMoveLayerZ(selectedBeatIdx, l.id, -1)}
                              title="Send Backward"
                              className="p-0.5 text-[var(--spa-text-secondary)] hover:text-white disabled:opacity-25 cursor-pointer"
                            >
                              <ArrowDown className="size-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === filteredLayers.length - 1}
                              onClick={() => onMoveLayerEdgeZ(selectedBeatIdx, l.id, 'back')}
                              title="Send to Back"
                              className="p-0.5 text-[var(--spa-text-secondary)] hover:text-cyan-300 disabled:opacity-25 cursor-pointer"
                            >
                              <ChevronsDown className="size-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDuplicateLayer(selectedBeatIdx, l.id)}
                              title="Duplicate layer"
                              className="p-0.5 text-[var(--spa-text-secondary)] hover:text-cyan-200 cursor-pointer"
                            >
                              <Copy className="size-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateLayer(selectedBeatIdx, l.id, { hidden: !l.hidden })
                              }
                              title={l.hidden ? 'Show layer' : 'Hide layer'}
                              className="p-0.5 text-[var(--spa-text-secondary)] hover:text-cyan-300 cursor-pointer"
                            >
                              {l.hidden ? (
                                <EyeOff className="size-3 text-amber-300" />
                              ) : (
                                <Eye className="size-3" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateLayer(selectedBeatIdx, l.id, { locked: !l.locked })
                              }
                              title={l.locked ? 'Unlock layer' : 'Lock layer'}
                              className="p-0.5 text-[var(--spa-text-secondary)] hover:text-amber-300 cursor-pointer"
                            >
                              {l.locked ? (
                                <Lock className="size-3 text-amber-300" />
                              ) : (
                                <Unlock className="size-3" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteLayer(selectedBeatIdx, l.id)}
                              title="Delete layer"
                              className="p-0.5 text-rose-300/80 hover:text-rose-200 cursor-pointer"
                            >
                              <Trash2 className="size-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* ================= SELECTED LAYER INSPECTOR ================= */}
                {selectedLayer && (
                  <div className="flex flex-col gap-2.5 bg-[#060b16]/90 p-2.5 border-2 border-cyan-400/50">
                    <div className="flex items-center justify-between gap-1.5 border-b border-white/10 pb-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--spa-cyan)] truncate">
                          {getLayerLabel(selectedLayer)}
                        </span>
                        {selectedLayer.locked && (
                          <span className="px-1 bg-amber-500/20 border border-amber-400/50 font-mono text-[8px] font-bold text-amber-200 uppercase">
                            Locked
                          </span>
                        )}
                      </div>
                      <div className="inline-flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                              x: 50,
                              y: 50,
                            })
                          }
                          title="Center on stage (50%, 50%)"
                          className="h-5 px-1.5 inline-flex items-center gap-0.5 border border-[var(--spa-border-dim)] hover:border-cyan-400 bg-[#050811] text-[9px] font-mono text-slate-200 cursor-pointer"
                        >
                          <Crosshair className="size-2.5" />
                          <span>Center</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                              scale: 1,
                              rotation: 0,
                              flip_x: false,
                              opacity: 1,
                            })
                          }
                          title="Reset scale, rotation, flip & opacity"
                          className="h-5 px-1.5 inline-flex items-center gap-0.5 border border-[var(--spa-border-dim)] hover:border-amber-400 bg-[#050811] text-[9px] font-mono text-slate-200 cursor-pointer"
                        >
                          <RotateCcw className="size-2.5" />
                          <span>Reset</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectStageItem(null)}
                          title="Deselect layer"
                          className="size-5 inline-flex items-center justify-center border border-[var(--spa-border-dim)] hover:border-white/40 text-slate-300 cursor-pointer"
                        >
                          <X className="size-3" />
                        </button>
                      </div>
                    </div>

                    {/* Character Swap + Emote Strip */}
                    {selectedLayer.kind === 'character' && characters.length > 0 && (
                      <div className="flex flex-col gap-1.5">
                        <TacticalSelect
                          size="sm"
                          accent="emerald"
                          value={selectedLayerChar ? String(selectedLayerChar.id) : ''}
                          options={charSelectOptions}
                          onValueChange={(val) => {
                            const nextChar = charByKey.get(val);
                            if (!nextChar) return;
                            const nextEmote =
                              nextChar.expressions?.[0]?.expressionTag || 'neutral';
                            const nextSprite =
                              nextChar.expressions?.[0]?.spritePath ||
                              nextChar.portraitBasePath ||
                              '';
                            onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                              pilot_id: String(nextChar.id),
                              emote: nextEmote,
                              asset_url: nextSprite,
                            });
                          }}
                          ariaLabel="Layer Character"
                        />

                        {selectedLayerChar && (selectedLayerChar.expressions || []).length > 0 && (
                          <div className="flex items-center gap-1 overflow-x-auto pb-1 menu-scroll">
                            {selectedLayerChar.expressions.map((ex) => {
                              const active =
                                ex.expressionTag.toLowerCase().trim() ===
                                (selectedLayer.emote || 'neutral').toLowerCase().trim();
                              const thumbUrl = resolveNarrativeMediaUrl(ex.spritePath);
                              return (
                                <button
                                  key={ex.id || ex.expressionTag}
                                  type="button"
                                  onClick={() =>
                                    onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                                      emote: ex.expressionTag,
                                      asset_url: ex.spritePath || selectedLayer.asset_url,
                                    })
                                  }
                                  className={cn(
                                    'shrink-0 w-[48px] p-0.5 border flex flex-col items-center gap-0.5 cursor-pointer',
                                    active
                                      ? 'border-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)]'
                                      : 'border-[var(--spa-border-dim)] bg-[#050811] hover:border-[var(--spa-border-bright)]'
                                  )}
                                >
                                  <div className="w-full h-9 overflow-hidden flex items-end justify-center">
                                    {thumbUrl && (
                                      <img
                                        src={thumbUrl}
                                        alt={ex.expressionTag}
                                        className="w-full h-full object-contain object-bottom"
                                        draggable={false}
                                      />
                                    )}
                                  </div>
                                  <span className="w-full text-center font-mono text-[7px] font-bold uppercase truncate text-slate-200">
                                    {ex.expressionTag}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Prop / VFX Kind + Asset Swap */}
                    {selectedLayer.kind !== 'character' && (
                      <div className="flex items-center justify-between gap-2">
                        <TacticalSegmentedControl
                          value={selectedLayer.kind}
                          onValueChange={(nextKind) =>
                            onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                              kind: nextKind,
                              blend_mode:
                                nextKind === 'vfx' && selectedLayer.blend_mode === 'normal'
                                  ? 'screen'
                                  : selectedLayer.blend_mode,
                            })
                          }
                          options={[
                            { value: 'prop' as const, label: 'Prop' },
                            { value: 'vfx' as const, label: 'VFX' },
                          ]}
                          accent="amber"
                          size="sm"
                          className="w-fit"
                          ariaLabel="Layer Kind"
                        />
                        <DeckButton
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            useMediaLibraryStore.getState().open({
                              category: 'portrait',
                              lockCategory: false,
                              mode: 'browse',
                              title: 'Swap Layer Image Asset',
                              currentValue: selectedLayer.asset_url,
                              autoSelectOnUpload: true,
                              onSelect: (asset) => {
                                onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                                  asset_url: asset.filePath,
                                });
                                onMediaRefresh?.();
                              },
                              onUploaded: () => onMediaRefresh?.(),
                            })
                          }
                        >
                          <ImageIcon className="size-3 text-cyan-300" />
                          <span>Swap Asset</span>
                        </DeckButton>
                      </div>
                    )}

                    {/* Quick Alignment & Flip Bar */}
                    <div className="flex items-center justify-between gap-1 pt-0.5">
                      <div className="inline-flex items-center gap-0.5">
                        <button
                          type="button"
                          title="Align Left (18%)"
                          onClick={() => onUpdateLayer(selectedBeatIdx, selectedLayer.id, { x: 18 })}
                          className="size-6 inline-flex items-center justify-center border border-[var(--spa-border-dim)] bg-[#050811] hover:border-cyan-400 text-slate-300 cursor-pointer"
                        >
                          <AlignStartVertical className="size-3" />
                        </button>
                        <button
                          type="button"
                          title="Align Center X (50%)"
                          onClick={() => onUpdateLayer(selectedBeatIdx, selectedLayer.id, { x: 50 })}
                          className="size-6 inline-flex items-center justify-center border border-[var(--spa-border-dim)] bg-[#050811] hover:border-cyan-400 text-slate-300 cursor-pointer"
                        >
                          <AlignCenterVertical className="size-3" />
                        </button>
                        <button
                          type="button"
                          title="Align Right (82%)"
                          onClick={() => onUpdateLayer(selectedBeatIdx, selectedLayer.id, { x: 82 })}
                          className="size-6 inline-flex items-center justify-center border border-[var(--spa-border-dim)] bg-[#050811] hover:border-cyan-400 text-slate-300 cursor-pointer"
                        >
                          <AlignEndVertical className="size-3" />
                        </button>
                        <span className="w-1" />
                        <button
                          type="button"
                          title="Align Top (22%)"
                          onClick={() => onUpdateLayer(selectedBeatIdx, selectedLayer.id, { y: 22 })}
                          className="size-6 inline-flex items-center justify-center border border-[var(--spa-border-dim)] bg-[#050811] hover:border-cyan-400 text-slate-300 cursor-pointer"
                        >
                          <AlignStartHorizontal className="size-3" />
                        </button>
                        <button
                          type="button"
                          title="Align Middle Y (50%)"
                          onClick={() => onUpdateLayer(selectedBeatIdx, selectedLayer.id, { y: 50 })}
                          className="size-6 inline-flex items-center justify-center border border-[var(--spa-border-dim)] bg-[#050811] hover:border-cyan-400 text-slate-300 cursor-pointer"
                        >
                          <AlignCenterHorizontal className="size-3" />
                        </button>
                        <button
                          type="button"
                          title="Align Bottom (74%)"
                          onClick={() => onUpdateLayer(selectedBeatIdx, selectedLayer.id, { y: 74 })}
                          className="size-6 inline-flex items-center justify-center border border-[var(--spa-border-dim)] bg-[#050811] hover:border-cyan-400 text-slate-300 cursor-pointer"
                        >
                          <AlignEndHorizontal className="size-3" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                            flip_x: !selectedLayer.flip_x,
                          })
                        }
                        className={cn(
                          'h-6 px-2 inline-flex items-center gap-1 font-mono text-[9px] font-bold uppercase border cursor-pointer',
                          selectedLayer.flip_x
                            ? 'bg-[var(--spa-cyan)] text-[#06070a] border-[var(--spa-cyan)]'
                            : 'bg-[#050811] text-[var(--spa-text-secondary)] border-[var(--spa-border-dim)] hover:text-white'
                        )}
                      >
                        <FlipHorizontal2 className="size-3" />
                        <span>Flip X</span>
                      </button>
                    </div>

                    {/* Propagate Pos/Scale/Flip Forward across shared track_id */}
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
                      <DeckButton
                        type="button"
                        size="sm"
                        variant={downstreamTrackMatchCount > 0 ? 'primary' : 'secondary'}
                        disabled={downstreamTrackMatchCount === 0}
                        onClick={() =>
                          onPropagateLayerTransformForward(selectedBeatIdx, selectedLayer.id)
                        }
                        title={
                          downstreamTrackMatchCount > 0
                            ? `Apply X, Y, Scale & Flip X to ${downstreamTrackMatchCount} downstream beat(s) sharing this layer track`
                            : 'No later beats share this layer track_id (use Continue Scene / + Beat to link layers across beats)'
                        }
                        className="w-full justify-center"
                      >
                        <FastForward className="size-3" />
                        <span>
                          Apply Pos/Scale to Next Beats
                          {downstreamTrackMatchCount > 0
                            ? ` (${downstreamTrackMatchCount})`
                            : ''}
                        </span>
                      </DeckButton>
                    </div>

                    {/* Position X/Y + Scale + Rotation Numeric Grid */}
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="flex items-center justify-between gap-1 px-2 py-1 bg-[#050810] border border-[var(--spa-border-dim)] font-mono text-[10px]">
                        <span className="text-[var(--spa-text-muted)]">X%</span>
                        <input
                          type="number"
                          step={0.5}
                          value={Number(selectedLayer.x.toFixed(1))}
                          onChange={(e) =>
                            onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                              x: Number(e.target.value) || 0,
                            })
                          }
                          className="w-16 bg-transparent text-right text-[var(--spa-text-primary)] outline-none spa-tabular"
                        />
                      </label>
                      <label className="flex items-center justify-between gap-1 px-2 py-1 bg-[#050810] border border-[var(--spa-border-dim)] font-mono text-[10px]">
                        <span className="text-[var(--spa-text-muted)]">Y%</span>
                        <input
                          type="number"
                          step={0.5}
                          value={Number(selectedLayer.y.toFixed(1))}
                          onChange={(e) =>
                            onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                              y: Number(e.target.value) || 0,
                            })
                          }
                          className="w-16 bg-transparent text-right text-[var(--spa-text-primary)] outline-none spa-tabular"
                        />
                      </label>
                      <label className="flex items-center justify-between gap-1 px-2 py-1 bg-[#050810] border border-[var(--spa-border-dim)] font-mono text-[10px]">
                        <span className="text-[var(--spa-text-muted)]">Scale</span>
                        <input
                          type="number"
                          step={0.05}
                          min={LAYER_MIN_SCALE}
                          max={LAYER_MAX_SCALE}
                          value={Number((selectedLayer.scale ?? 1).toFixed(2))}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (!Number.isNaN(v)) {
                              onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                                scale: Math.max(LAYER_MIN_SCALE, Math.min(LAYER_MAX_SCALE, v)),
                              });
                            }
                          }}
                          className="w-16 bg-transparent text-right text-[var(--spa-text-primary)] outline-none spa-tabular"
                        />
                      </label>
                      <label className="flex items-center justify-between gap-1 px-2 py-1 bg-[#050810] border border-[var(--spa-border-dim)] font-mono text-[10px]">
                        <span className="text-[var(--spa-text-muted)]">Rot°</span>
                        <input
                          type="number"
                          step={1}
                          min={-180}
                          max={180}
                          value={Math.round(selectedLayer.rotation ?? 0)}
                          onChange={(e) =>
                            onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                              rotation: Math.max(
                                -180,
                                Math.min(180, Number(e.target.value) || 0)
                              ),
                            })
                          }
                          className="w-16 bg-transparent text-right text-[var(--spa-text-primary)] outline-none spa-tabular"
                        />
                      </label>
                    </div>

                    {/* Scale Slider + Presets */}
                    <div className="flex flex-col gap-1">
                      <TacticalSliderField
                        label="Scale"
                        min={5}
                        max={600}
                        step={5}
                        integer
                        unit="%"
                        accent="cyan"
                        value={Math.min(600, Math.round((selectedLayer.scale ?? 1) * 100))}
                        onChange={(pct) =>
                          onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                            scale: Number((pct / 100).toFixed(2)),
                          })
                        }
                      />
                      <div className="flex items-center gap-1">
                        {SCALE_PRESETS.map((sc) => (
                          <button
                            key={sc}
                            type="button"
                            onClick={() =>
                              onUpdateLayer(selectedBeatIdx, selectedLayer.id, { scale: sc })
                            }
                            className={cn(
                              'flex-1 py-0.5 font-mono text-[9px] font-bold border cursor-pointer spa-tabular',
                              Math.abs((selectedLayer.scale ?? 1) - sc) < 0.02
                                ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] text-[var(--spa-cyan)]'
                                : 'bg-[#050811] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-white'
                            )}
                          >
                            {sc}×
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Rotation & Opacity Sliders */}
                    <TacticalSliderField
                      label="Rotation"
                      min={-180}
                      max={180}
                      step={1}
                      integer
                      unit="°"
                      accent="amber"
                      value={Math.round(selectedLayer.rotation ?? 0)}
                      onChange={(deg) =>
                        onUpdateLayer(selectedBeatIdx, selectedLayer.id, { rotation: deg })
                      }
                    />

                    <TacticalSliderField
                      label="Opacity"
                      min={0}
                      max={100}
                      step={5}
                      integer
                      unit="%"
                      accent="cyan"
                      value={Math.round((selectedLayer.opacity ?? 1) * 100)}
                      onChange={(pct) =>
                        onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                          opacity: Number((pct / 100).toFixed(2)),
                        })
                      }
                    />

                    {/* Blend Mode */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[9px] uppercase text-[var(--spa-text-secondary)]">
                        Blend Mode
                      </span>
                      <TacticalSegmentedControl
                        value={(selectedLayer.blend_mode || 'normal') as CutsceneLayerBlendMode}
                        onValueChange={(mode) =>
                          onUpdateLayer(selectedBeatIdx, selectedLayer.id, { blend_mode: mode })
                        }
                        options={BLEND_MODE_OPTIONS}
                        accent="cyan"
                        size="sm"
                        className="w-fit"
                        ariaLabel="Layer Blend Mode"
                      />
                    </div>

                    {/* Full Outline & Aura Controls (Mode, Color, Thickness, Glow Radius) */}
                    <div className="flex flex-col gap-2 pt-2 border-t border-white/10">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="inline-flex items-center gap-1 font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-amber-hot)]">
                          <Sparkles className="size-3" />
                          <span>Outline &amp; Aura</span>
                        </span>
                        <ColorSwatchPicker
                          value={
                            selectedLayer.aura?.color ||
                            (selectedLayerChar
                              ? getFactionTheme(selectedLayerChar.frameStyle).accentHex
                              : '#38bdf8')
                          }
                          onChange={(hex) =>
                            onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                              aura: {
                                ...(selectedLayer.aura || {}),
                                mode:
                                  !selectedLayer.aura?.mode || selectedLayer.aura.mode === 'none'
                                    ? 'outline'
                                    : selectedLayer.aura.mode,
                                color: hex,
                              },
                            })
                          }
                          onReset={() =>
                            onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                              aura: selectedLayer.aura
                                ? { ...selectedLayer.aura, color: undefined }
                                : undefined,
                            })
                          }
                          resetLabel="Default"
                          title="Layer Aura Color"
                        />
                      </div>

                      <TacticalSegmentedControl
                        value={selectedLayer.aura?.mode ?? 'none'}
                        onValueChange={(nextMode) =>
                          onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                            aura:
                              nextMode === 'none'
                                ? undefined
                                : { ...(selectedLayer.aura || {}), mode: nextMode },
                          })
                        }
                        options={AURA_MODE_OPTIONS}
                        accent="amber"
                        size="sm"
                        ariaLabel="Layer Aura Mode"
                      />

                      {(selectedLayer.aura?.mode === 'outline' ||
                        selectedLayer.aura?.mode === 'both') && (
                        <TacticalSliderField
                          label="Outline Thickness"
                          min={1}
                          max={4}
                          step={1}
                          integer
                          unit="px"
                          accent="amber"
                          value={selectedLayer.aura?.thickness ?? 2}
                          onChange={(thickness) =>
                            onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                              aura: { ...(selectedLayer.aura || { mode: 'outline' }), thickness },
                            })
                          }
                        />
                      )}

                      {(selectedLayer.aura?.mode === 'aura' ||
                        selectedLayer.aura?.mode === 'both') && (
                        <TacticalSliderField
                          label="Aura Glow Radius"
                          min={8}
                          max={32}
                          step={1}
                          integer
                          unit="px"
                          accent="cyan"
                          value={selectedLayer.aura?.glowRadius ?? 16}
                          onChange={(glowRadius) =>
                            onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                              aura: { ...(selectedLayer.aura || { mode: 'aura' }), glowRadius },
                            })
                          }
                        />
                      )}
                    </div>

                    {/* Motion (Enter / Idle) & Visual Filters */}
                    <div className="flex flex-col gap-2 pt-2 border-t border-white/10">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="inline-flex items-center gap-1 font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-cyan)]">
                          <Wand2 className="size-3" />
                          <span>Motion &amp; Filter</span>
                        </span>
                        {(selectedLayer.filter?.brightness !== undefined ||
                          selectedLayer.filter?.blur ||
                          selectedLayer.filter?.tint) && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                                filter: undefined,
                              })
                            }
                            className="font-mono text-[8px] uppercase text-slate-400 hover:text-white cursor-pointer"
                          >
                            Reset Filter
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        <div className="flex flex-col gap-0.5">
                          <span className="font-mono text-[8px] uppercase text-[var(--spa-text-muted)]">
                            Enter Preset
                          </span>
                          <TacticalSelect
                            size="sm"
                            accent="cyan"
                            value={selectedLayer.enter || 'none'}
                            options={LAYER_ENTER_OPTIONS}
                            onValueChange={(val) =>
                              onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                                enter: val === 'none' ? undefined : (val as CutsceneLayerEnterPreset),
                              })
                            }
                            ariaLabel="Layer Enter Animation"
                          />
                        </div>
                        <div className="flex flex-col gap-0.5">
                          <span className="font-mono text-[8px] uppercase text-[var(--spa-text-muted)]">
                            Idle Motion
                          </span>
                          <TacticalSelect
                            size="sm"
                            accent="cyan"
                            value={selectedLayer.idle || 'none'}
                            options={LAYER_IDLE_OPTIONS}
                            onValueChange={(val) =>
                              onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                                idle: val === 'none' ? undefined : (val as CutsceneLayerIdlePreset),
                              })
                            }
                            ariaLabel="Layer Idle Animation"
                          />
                        </div>
                      </div>

                      {selectedLayer.enter && selectedLayer.enter !== 'none' && (
                        <TacticalSliderField
                          label="Enter Delay"
                          min={0}
                          max={1500}
                          step={50}
                          integer
                          unit="ms"
                          accent="cyan"
                          value={selectedLayer.enter_delay_ms ?? 0}
                          onChange={(ms) =>
                            onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                              enter_delay_ms: ms > 0 ? ms : undefined,
                            })
                          }
                        />
                      )}

                      <div className="grid grid-cols-2 gap-1.5">
                        <TacticalSliderField
                          label="Brightness"
                          min={0}
                          max={1.5}
                          step={0.05}
                          accent="amber"
                          value={Number((selectedLayer.filter?.brightness ?? 1).toFixed(2))}
                          onChange={(brightness) =>
                            onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                              filter: {
                                ...(selectedLayer.filter || {}),
                                brightness: Math.abs(brightness - 1) < 0.01 ? undefined : brightness,
                              },
                            })
                          }
                        />
                        <TacticalSliderField
                          label="Blur"
                          min={0}
                          max={16}
                          step={0.5}
                          unit="px"
                          accent="cyan"
                          value={Number((selectedLayer.filter?.blur ?? 0).toFixed(1))}
                          onChange={(blur) =>
                            onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                              filter: {
                                ...(selectedLayer.filter || {}),
                                blur: blur > 0 ? blur : undefined,
                              },
                            })
                          }
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[9px] uppercase text-[var(--spa-text-secondary)]">
                          Filter Tint Glow
                        </span>
                        <ColorSwatchPicker
                          value={selectedLayer.filter?.tint || '#22d3ee'}
                          onChange={(hex) =>
                            onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                              filter: { ...(selectedLayer.filter || {}), tint: hex },
                            })
                          }
                          onReset={() =>
                            onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                              filter: selectedLayer.filter
                                ? { ...selectedLayer.filter, tint: undefined }
                                : undefined,
                            })
                          }
                          resetLabel="None"
                          title="Layer Filter Tint"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* ================= SELECTED BUBBLE INSPECTOR ================= */}
                {selectedBubble && (
                  <div className="flex flex-col gap-2 bg-[#140e06]/85 p-2.5 border-2 border-amber-400/55">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300">
                        Selected Speech Bubble
                      </span>
                      <div className="inline-flex items-center gap-2">
                        <label className="inline-flex items-center gap-1 font-mono text-[9px] text-amber-200 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={selectedBubble.style === 'narration_tag'}
                            checked={
                              Boolean(selectedBubble.tail?.enabled) &&
                              selectedBubble.style !== 'narration_tag'
                            }
                            className="spa-checkbox-skin spa-checkbox-skin-amber"
                            onChange={(e) =>
                              onUpdateBubble(selectedBeatIdx, selectedBubble.id, {
                                tail: {
                                  enabled: e.target.checked,
                                  tip_x: selectedBubble.tail?.tip_x ?? selectedBubble.x,
                                  tip_y:
                                    selectedBubble.tail?.tip_y ??
                                    Math.min(92, selectedBubble.y + 18),
                                },
                              })
                            }
                          />
                          <span>Tail</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => onSelectStageItem(null)}
                          title="Deselect bubble"
                          className="size-5 inline-flex items-center justify-center border border-amber-400/40 text-amber-200 hover:text-white cursor-pointer"
                        >
                          <X className="size-3" />
                        </button>
                      </div>
                    </div>

                    <TacticalSelect
                      size="sm"
                      accent="amber"
                      value={selectedBubble.style || 'standard'}
                      options={BUBBLE_STYLE_OPTIONS}
                      onValueChange={(val) => {
                        const nextStyle = val as CutsceneBubbleStyle;
                        onUpdateBubble(selectedBeatIdx, selectedBubble.id, {
                          style: nextStyle,
                          tail:
                            nextStyle === 'narration_tag'
                              ? { ...selectedBubble.tail, enabled: false }
                              : selectedBubble.tail,
                        });
                      }}
                      ariaLabel="Bubble Style"
                    />

                    <input
                      type="text"
                      value={selectedBubble.speaker_label || ''}
                      onChange={(e) =>
                        onUpdateBubble(selectedBeatIdx, selectedBubble.id, {
                          speaker_label: e.target.value,
                        })
                      }
                      placeholder="Speaker label (optional)"
                      aria-label="Bubble Speaker Label"
                      className="spa-input-deck h-7 px-2 font-mono text-[10px]"
                    />

                    <textarea
                      rows={3}
                      value={selectedBubble.text}
                      onChange={(e) =>
                        onUpdateBubble(selectedBeatIdx, selectedBubble.id, {
                          text: e.target.value,
                        })
                      }
                      placeholder="Speech bubble text..."
                      aria-label="Bubble Text"
                      className="w-full p-2 bg-[#050810] border border-[var(--spa-border-dim)] focus:border-amber-400 outline-none text-[11px] leading-snug text-[var(--spa-text-primary)] select-text resize-y"
                    />

                    <TacticalSliderField
                      label="Max Width"
                      min={12}
                      max={80}
                      step={1}
                      integer
                      unit="%"
                      accent="amber"
                      value={Math.round(selectedBubble.max_width || 28)}
                      onChange={(v) =>
                        onUpdateBubble(selectedBeatIdx, selectedBubble.id, { max_width: v })
                      }
                    />

                    <div className="grid grid-cols-2 gap-1.5">
                      <TacticalSliderField
                        label="Font Scale"
                        min={0.6}
                        max={2.5}
                        step={0.05}
                        unit="×"
                        accent="amber"
                        value={Number((selectedBubble.font_scale ?? 1).toFixed(2))}
                        onChange={(v) =>
                          onUpdateBubble(selectedBeatIdx, selectedBubble.id, { font_scale: v })
                        }
                      />
                      <TacticalSliderField
                        label="Min Height"
                        min={0}
                        max={65}
                        step={1}
                        integer
                        unit="%"
                        accent="amber"
                        value={Math.round(selectedBubble.min_height ?? 0)}
                        onChange={(v) =>
                          onUpdateBubble(selectedBeatIdx, selectedBubble.id, {
                            min_height: v > 0 ? v : undefined,
                          })
                        }
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <TacticalSliderField
                        label="Rotation"
                        min={-45}
                        max={45}
                        step={1}
                        integer
                        unit="°"
                        accent="amber"
                        value={Math.round(selectedBubble.rotation ?? 0)}
                        onChange={(v) =>
                          onUpdateBubble(selectedBeatIdx, selectedBubble.id, {
                            rotation: v !== 0 ? v : undefined,
                          })
                        }
                      />
                      <TacticalSliderField
                        label="BG Opacity"
                        min={0.1}
                        max={1}
                        step={0.05}
                        accent="amber"
                        value={Number((selectedBubble.bg_opacity ?? 0.95).toFixed(2))}
                        onChange={(v) =>
                          onUpdateBubble(selectedBeatIdx, selectedBubble.id, { bg_opacity: v })
                        }
                      />
                    </div>

                    {selectedBubble.tail?.enabled &&
                      selectedBubble.style !== 'narration_tag' && (
                        <div className="flex items-center justify-between gap-2 font-mono text-[9px] text-amber-200/80 spa-tabular">
                          <span>
                            Tail: X {selectedBubble.tail.tip_x.toFixed(1)}% · Y{' '}
                            {selectedBubble.tail.tip_y.toFixed(1)}%
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateBubble(selectedBeatIdx, selectedBubble.id, {
                                tail: {
                                  enabled: true,
                                  tip_x: selectedBubble.x,
                                  tip_y: Math.min(92, selectedBubble.y + 18),
                                },
                              })
                            }
                            className="px-1.5 py-0.5 border border-amber-400/40 hover:border-amber-300 text-amber-200 cursor-pointer"
                          >
                            Reset Tail
                          </button>
                        </div>
                      )}

                    {/* Speaker Layer Binding (auto-highlight speaking character & dim non-speakers) */}
                    {sortedLayersDesc.some((l) => l.kind === 'character') && (
                      <div className="flex flex-col gap-1 pt-1.5 border-t border-amber-400/20">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono text-[9px] font-bold uppercase text-amber-200/90">
                            Speaker Layer (Auto-Highlight)
                          </span>
                          {selectedBubble.speaker_layer_id &&
                            selectedBubble.style !== 'narration_tag' && (
                              <button
                                type="button"
                                onClick={() => {
                                  const target = selectedBeat?.layers?.find(
                                    (l) =>
                                      l.id === selectedBubble.speaker_layer_id ||
                                      l.track_id === selectedBubble.speaker_layer_id
                                  );
                                  if (!target) return;
                                  onUpdateBubble(selectedBeatIdx, selectedBubble.id, {
                                    tail: {
                                      enabled: true,
                                      tip_x: target.x,
                                      tip_y: Math.max(8, target.y - 14),
                                    },
                                  });
                                }}
                                className="px-1.5 py-0.5 border border-cyan-400/50 text-cyan-200 hover:border-cyan-300 font-mono text-[8px] uppercase cursor-pointer"
                              >
                                Snap Tail
                              </button>
                            )}
                        </div>
                        <TacticalSelect
                          size="sm"
                          accent="amber"
                          value={selectedBubble.speaker_layer_id || ''}
                          options={[
                            { value: '', label: 'Unbound (No Auto-Dim)' },
                            ...sortedLayersDesc
                              .filter((l) => l.kind === 'character')
                              .map((l) => ({
                                value: l.id,
                                label: getLayerLabel(l),
                              })),
                          ]}
                          onValueChange={(val) =>
                            onUpdateBubble(selectedBeatIdx, selectedBubble.id, {
                              speaker_layer_id: val || undefined,
                            })
                          }
                          ariaLabel="Bound Speaker Layer"
                        />
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </>
        )}

        {/* ================= TAB 2: BEATS FILMSTRIP ================= */}
        {activeTab === 'beats' && (
          <div className="flex flex-col gap-2">
            {beats.length === 0 ? (
              <div className="p-4 border border-dashed border-[var(--spa-border-dim)] text-center font-mono text-[10px] text-[var(--spa-text-muted)]">
                No beats yet. Click + Beat or Paste Script.
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                {beats.map((b, idx) => {
                  const active = idx === selectedBeatIdx;
                  const thumb = resolveBeatThumb(b);
                  const layerCount = b.layers?.length ?? 0;
                  const bubbleCount = b.bubbles?.length ?? 0;
                  const deckBadge =
                    b.bottom_deck?.mode === 'datadoc'
                      ? 'DOC'
                      : b.bottom_deck?.mode === 'monologue'
                      ? 'MONO'
                      : null;
                  const previewSnippet =
                    (b.bottom_deck && b.bottom_deck.mode !== 'hidden'
                      ? b.bottom_deck.body?.trim()
                      : '') ||
                    b.bubbles?.[0]?.text?.trim() ||
                    '';

                  return (
                    <div
                      key={b.id > 0 ? `beat-${b.id}` : `beat-new-${idx}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectBeat(idx)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectBeat(idx);
                        }
                      }}
                      className={cn(
                        'w-full p-2 rounded-none border-2 text-left flex items-center gap-2 spa-snap cursor-pointer group',
                        active
                          ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] border-l-4'
                          : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)]'
                      )}
                    >
                      <div
                        className="w-9 h-9 shrink-0 bg-[#050811] border overflow-hidden flex items-center justify-center"
                        style={{ borderColor: thumb.accent }}
                      >
                        {thumb.url ? (
                          <img
                            src={thumb.url}
                            alt=""
                            className="w-full h-full object-contain"
                            draggable={false}
                          />
                        ) : (
                          <span className="font-mono text-[9px] text-[var(--spa-text-muted)]">
                            #{idx + 1}
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <div className="flex items-center gap-1 min-w-0">
                            <span className="font-mono text-[10px] font-bold text-[var(--spa-amber-hot)] spa-tabular">
                              #{idx + 1}
                            </span>
                            <span className="px-1 py-0 font-mono text-[8px] font-bold uppercase bg-cyan-500/20 text-cyan-200 border border-cyan-400/35 spa-tabular">
                              {layerCount}L·{bubbleCount}B
                            </span>
                            {deckBadge && (
                              <span className="px-1 py-0 font-mono text-[8px] font-bold uppercase bg-emerald-500/20 text-emerald-200">
                                {deckBadge}
                              </span>
                            )}
                          </div>

                          <div className="inline-flex items-center gap-0.5 shrink-0">
                            {b.audioPath && (
                              <Volume2 className="size-3 shrink-0 text-[var(--spa-magenta)]" />
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDuplicateBeat(idx);
                              }}
                              title="Clone Beat"
                              aria-label={`Clone beat ${idx + 1}`}
                              className="p-0.5 text-[var(--spa-text-muted)] hover:text-[var(--spa-cyan)] cursor-pointer"
                            >
                              <Copy className="size-3" />
                            </button>
                          </div>
                        </div>

                        <div className="text-[10px] text-[var(--spa-text-secondary)] truncate mt-0.5">
                          {previewSnippet || (
                            <span className="italic text-[var(--spa-text-muted)]">
                              {layerCount > 0
                                ? `${layerCount} stage layer${layerCount === 1 ? '' : 's'}`
                                : '(blank canvas)'}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Selected Beat Reorder / Duplicate / Delete Bar */}
            {selectedBeat && (
              <div className="pt-2 border-t border-[var(--spa-border-dim)] flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1">
                  <DeckIconButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={selectedBeatIdx === 0}
                    ariaLabel="Move beat up"
                    title="Move Beat Up (Alt+Up)"
                    onClick={() => onMoveBeat(selectedBeatIdx, -1)}
                  >
                    <ArrowUp className="size-3" />
                  </DeckIconButton>
                  <DeckIconButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={selectedBeatIdx >= beats.length - 1}
                    ariaLabel="Move beat down"
                    title="Move Beat Down (Alt+Down)"
                    onClick={() => onMoveBeat(selectedBeatIdx, 1)}
                  >
                    <ArrowDown className="size-3" />
                  </DeckIconButton>
                  <DeckButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => onDuplicateBeat(selectedBeatIdx)}
                    title="Duplicate Beat (Ctrl+D)"
                  >
                    <Copy className="size-3" />
                    <span>Clone</span>
                  </DeckButton>
                </div>

                <InlineConfirmArm
                  iconOnly
                  confirmPrompt="DEL?"
                  ariaLabel={`Delete beat ${selectedBeatIdx + 1}`}
                  onConfirm={() => onRemoveBeat(selectedBeatIdx)}
                />
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 3: BOTTOM DECK, CUES, AUDIO & BACKDROP ================= */}
        {activeTab === 'cues' && (
          <>
            {!selectedBeat ? (
              <div className="p-4 border border-dashed border-[var(--spa-border-dim)] text-center font-mono text-[11px] text-[var(--spa-text-muted)]">
                Select or add a beat to configure cues and audio.
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {/* Bottom Deck (Hidden | Monologue | Datadoc) */}
                <div className="flex flex-col gap-1.5 pb-3 border-b border-[var(--spa-border-dim)]">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--spa-emerald)]">
                    Bottom Deck
                  </span>

                  <TacticalSegmentedControl
                    value={currentDeck.mode}
                    onValueChange={handleSelectDeckMode}
                    options={BOTTOM_DECK_MODE_OPTIONS}
                    accent={
                      currentDeck.mode === 'datadoc'
                        ? 'emerald'
                        : currentDeck.mode === 'hidden'
                        ? 'amber'
                        : 'cyan'
                    }
                    size="sm"
                    ariaLabel="Bottom Deck Mode"
                  />

                  {currentDeck.mode !== 'hidden' && (
                    <div className="flex flex-col gap-1.5 mt-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <DeckButton
                          type="button"
                          size="sm"
                          variant={currentDeck.freeform ? 'amber' : 'secondary'}
                          onClick={() => {
                            const nextFreeform = !currentDeck.freeform;
                            onUpdateBottomDeck(selectedBeatIdx, {
                              ...currentDeck,
                              freeform: nextFreeform,
                              rect: nextFreeform
                                ? currentDeck.rect ?? { ...DEFAULT_FREEFORM_DECK_RECT }
                                : currentDeck.rect,
                            });
                            if (nextFreeform) {
                              onSelectStageItem({ kind: 'deck' });
                            }
                          }}
                          title="Unlock bottom deck into a draggable, resizable freeform box"
                        >
                          {currentDeck.freeform ? (
                            <Lock className="size-3" />
                          ) : (
                            <Unlock className="size-3" />
                          )}
                          <span>{currentDeck.freeform ? 'Dock Bottom' : 'Unlock / Freeform'}</span>
                        </DeckButton>
                        {currentDeck.freeform && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateBottomDeck(selectedBeatIdx, {
                                ...currentDeck,
                                rect: { ...DEFAULT_FREEFORM_DECK_RECT },
                                font_scale: 1,
                              })
                            }
                            title="Reset freeform deck position, size, and font scale"
                            className="h-6 px-1.5 inline-flex items-center gap-1 border border-[var(--spa-border-dim)] hover:border-cyan-400 text-[9px] font-mono uppercase text-slate-300 hover:text-white cursor-pointer"
                          >
                            <RotateCcw className="size-2.5" />
                            <span>Reset</span>
                          </button>
                        )}
                      </div>

                      <TacticalSliderField
                        label="Deck Font Scale"
                        min={0.6}
                        max={2.5}
                        step={0.05}
                        unit="×"
                        accent={currentDeck.mode === 'datadoc' ? 'emerald' : 'cyan'}
                        value={Number((currentDeck.font_scale ?? 1).toFixed(2))}
                        onChange={(v) =>
                          onUpdateBottomDeck(selectedBeatIdx, {
                            ...currentDeck,
                            font_scale: v,
                          })
                        }
                      />

                      <input
                        type="text"
                        value={currentDeck.header || ''}
                        onChange={(e) =>
                          onUpdateBottomDeck(selectedBeatIdx, {
                            ...currentDeck,
                            header: e.target.value,
                          })
                        }
                        placeholder={
                          currentDeck.mode === 'datadoc'
                            ? 'INTERCEPT // LOG 04'
                            : 'Narration header (optional)'
                        }
                        aria-label="Bottom Deck Header"
                        className="spa-input-deck h-7 px-2 font-mono text-[10px]"
                      />
                      <textarea
                        rows={3}
                        value={currentDeck.body ?? ''}
                        onChange={(e) =>
                          onUpdateBottomDeck(selectedBeatIdx, {
                            ...currentDeck,
                            body: e.target.value,
                          })
                        }
                        placeholder={
                          currentDeck.mode === 'datadoc'
                            ? 'Datadoc readout body...'
                            : 'Monologue narrative text...'
                        }
                        aria-label="Bottom Deck Body"
                        className="w-full p-2 bg-[#050810] border border-[var(--spa-border-dim)] focus:border-[var(--spa-emerald)] outline-none font-sans text-[11px] leading-snug text-[var(--spa-text-primary)] select-text resize-y"
                      />
                    </div>
                  )}
                </div>

                {/* Stage Cues (Radio / Shake / Transition / Letterbox) */}
                <div className="flex flex-col gap-2 pb-3 border-b border-[var(--spa-border-dim)]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <DeckButton
                      type="button"
                      size="sm"
                      variant={selectedCue.radioFilter ? 'amber' : 'secondary'}
                      onClick={() =>
                        onPatchBeatStageCue(selectedBeatIdx, {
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
                        onPatchBeatStageCue(selectedBeatIdx, {
                          screenShake: !selectedCue.screenShake,
                        })
                      }
                      title="Toggle screen shake on beat entry"
                    >
                      <Zap className="size-3" />
                      <span>Shake</span>
                    </DeckButton>
                    <DeckButton
                      type="button"
                      size="sm"
                      variant={selectedCue.letterbox ? 'primary' : 'secondary'}
                      onClick={() =>
                        onPatchBeatStageCue(selectedBeatIdx, {
                          letterbox: !selectedCue.letterbox,
                        })
                      }
                      title="Toggle 2.35:1 cinematic letterbox bars"
                    >
                      <Film className="size-3" />
                      <span>Letterbox</span>
                    </DeckButton>
                    <ConfigHelpTrigger fieldKey="campaign.beat.stageCues" />
                  </div>

                  {/* Beat Entry Transition */}
                  <div className="flex flex-col gap-1">
                    <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-amber-hot)]">
                      Entry Transition
                    </span>
                    <TacticalSelect
                      size="sm"
                      accent="amber"
                      value={selectedCue.transition || 'cut'}
                      options={TRANSITION_OPTIONS}
                      onValueChange={(val) =>
                        onPatchBeatStageCue(selectedBeatIdx, {
                          transition: val === 'cut' ? undefined : (val as CutsceneTransitionType),
                        })
                      }
                      ariaLabel="Beat Entry Transition"
                    />
                  </div>

                  {/* Virtual Camera (World Plane only) */}
                  <div className="flex flex-col gap-1.5 pt-2 border-t border-white/10">
                    <div className="flex items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1 font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-cyan)]">
                        <Camera className="size-3" />
                        <span>Virtual Camera (World Plane)</span>
                      </span>
                      {selectedCue.camera && (
                        <button
                          type="button"
                          onClick={() =>
                            onPatchBeatStageCue(selectedBeatIdx, { camera: undefined })
                          }
                          className="font-mono text-[8px] uppercase text-slate-400 hover:text-white cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <TacticalSliderField
                        label="Zoom"
                        min={0.8}
                        max={2.2}
                        step={0.05}
                        unit="×"
                        accent="cyan"
                        value={Number((selectedCue.camera?.zoom ?? 1).toFixed(2))}
                        onChange={(zoom) =>
                          onPatchBeatStageCue(selectedBeatIdx, {
                            camera: {
                              zoom,
                              panX: selectedCue.camera?.panX ?? 0,
                              panY: selectedCue.camera?.panY ?? 0,
                              durationMs: selectedCue.camera?.durationMs ?? 600,
                              easing: selectedCue.camera?.easing ?? 'ease-out',
                            },
                          })
                        }
                      />
                      <TacticalSliderField
                        label="Pan X"
                        min={-30}
                        max={30}
                        step={1}
                        integer
                        unit="%"
                        accent="cyan"
                        value={Math.round(selectedCue.camera?.panX ?? 0)}
                        onChange={(panX) =>
                          onPatchBeatStageCue(selectedBeatIdx, {
                            camera: {
                              zoom: selectedCue.camera?.zoom ?? 1,
                              panX,
                              panY: selectedCue.camera?.panY ?? 0,
                              durationMs: selectedCue.camera?.durationMs ?? 600,
                              easing: selectedCue.camera?.easing ?? 'ease-out',
                            },
                          })
                        }
                      />
                      <TacticalSliderField
                        label="Pan Y"
                        min={-30}
                        max={30}
                        step={1}
                        integer
                        unit="%"
                        accent="cyan"
                        value={Math.round(selectedCue.camera?.panY ?? 0)}
                        onChange={(panY) =>
                          onPatchBeatStageCue(selectedBeatIdx, {
                            camera: {
                              zoom: selectedCue.camera?.zoom ?? 1,
                              panX: selectedCue.camera?.panX ?? 0,
                              panY,
                              durationMs: selectedCue.camera?.durationMs ?? 600,
                              easing: selectedCue.camera?.easing ?? 'ease-out',
                            },
                          })
                        }
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 items-end">
                      <TacticalSliderField
                        label="Move Duration"
                        min={0}
                        max={2500}
                        step={50}
                        integer
                        unit="ms"
                        accent="cyan"
                        value={selectedCue.camera?.durationMs ?? 600}
                        onChange={(durationMs) =>
                          onPatchBeatStageCue(selectedBeatIdx, {
                            camera: {
                              zoom: selectedCue.camera?.zoom ?? 1,
                              panX: selectedCue.camera?.panX ?? 0,
                              panY: selectedCue.camera?.panY ?? 0,
                              durationMs,
                              easing: selectedCue.camera?.easing ?? 'ease-out',
                            },
                          })
                        }
                      />
                      <TacticalSelect
                        size="sm"
                        accent="cyan"
                        value={selectedCue.camera?.easing ?? 'ease-out'}
                        options={CAMERA_EASING_OPTIONS}
                        onValueChange={(val) =>
                          onPatchBeatStageCue(selectedBeatIdx, {
                            camera: {
                              zoom: selectedCue.camera?.zoom ?? 1,
                              panX: selectedCue.camera?.panX ?? 0,
                              panY: selectedCue.camera?.panY ?? 0,
                              durationMs: selectedCue.camera?.durationMs ?? 600,
                              easing: val as CutsceneCameraEasing,
                            },
                          })
                        }
                        ariaLabel="Camera Easing"
                      />
                    </div>
                  </div>

                  {/* Atmosphere Overlays (World Plane) */}
                  <div className="flex flex-col gap-1.5 pt-2 border-t border-white/10">
                    <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-emerald-300">
                      Atmosphere
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      {(
                        [
                          { key: 'vignette', label: 'Vignette' },
                          { key: 'scanlines', label: 'Scanlines' },
                          { key: 'alertPulse', label: 'Alert Pulse' },
                        ] as const
                      ).map((flag) => {
                        const on = Boolean(selectedCue.atmosphere?.[flag.key]);
                        return (
                          <button
                            key={flag.key}
                            type="button"
                            onClick={() =>
                              onPatchBeatStageCue(selectedBeatIdx, {
                                atmosphere: {
                                  ...(selectedCue.atmosphere || {}),
                                  [flag.key]: !on,
                                },
                              })
                            }
                            className={cn(
                              'h-6 px-2 border font-mono text-[9px] font-bold uppercase cursor-pointer',
                              on
                                ? flag.key === 'alertPulse'
                                  ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                                  : 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                                : 'bg-[#050811] border-[var(--spa-border-dim)] text-slate-300 hover:text-white'
                            )}
                          >
                            {flag.label}
                          </button>
                        );
                      })}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <TacticalSliderField
                        label="Backdrop Dim"
                        min={0}
                        max={85}
                        step={5}
                        integer
                        unit="%"
                        accent="emerald"
                        value={Math.round((selectedCue.atmosphere?.backdropDim ?? 0) * 100)}
                        onChange={(pct) =>
                          onPatchBeatStageCue(selectedBeatIdx, {
                            atmosphere: {
                              ...(selectedCue.atmosphere || {}),
                              backdropDim: pct > 0 ? Number((pct / 100).toFixed(2)) : undefined,
                            },
                          })
                        }
                      />
                      <TacticalSliderField
                        label="Backdrop Blur"
                        min={0}
                        max={16}
                        step={1}
                        integer
                        unit="px"
                        accent="emerald"
                        value={Math.round(selectedCue.atmosphere?.backdropBlur ?? 0)}
                        onChange={(px) =>
                          onPatchBeatStageCue(selectedBeatIdx, {
                            atmosphere: {
                              ...(selectedCue.atmosphere || {}),
                              backdropBlur: px > 0 ? px : undefined,
                            },
                          })
                        }
                      />
                    </div>
                  </div>

                  {/* Voice Clip */}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <div className="inline-flex items-center gap-1">
                        <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-magenta)]">
                          Voice Clip
                        </span>
                        <ConfigHelpTrigger fieldKey="campaign.beat.audioPath" />
                      </div>
                      <div className="inline-flex items-center gap-1">
                        <DeckButton
                          type="button"
                          size="sm"
                          variant="magenta"
                          onClick={() => onOpenVoicePicker(selectedBeatIdx)}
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
                            onClick={() => onUpdateBeat(selectedBeatIdx, { audioPath: '' })}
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

                  {/* Beat One-Shot SFX Picker + Preview Strip */}
                  <div className="flex flex-col gap-1.5 pt-2 border-t border-white/10">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-amber-hot)]">
                        Beat Entry SFX
                      </span>
                      <div className="inline-flex items-center gap-1">
                        <DeckButton
                          type="button"
                          size="sm"
                          variant="amber"
                          onClick={() =>
                            useMediaLibraryStore.getState().open({
                              category: 'sfx',
                              lockCategory: false,
                              mode: 'browse',
                              title: `Beat #${selectedBeatIdx + 1} One-Shot SFX`,
                              currentValue: selectedCue.sfxPath || '',
                              autoSelectOnUpload: true,
                              onSelect: (asset) => {
                                onPatchBeatStageCue(selectedBeatIdx, {
                                  sfxPath: asset.filePath,
                                });
                                onMediaRefresh?.();
                              },
                              onUploaded: () => onMediaRefresh?.(),
                            })
                          }
                        >
                          <Zap className="size-3" />
                          <span>{selectedCue.sfxPath ? 'Swap SFX' : 'Pick SFX'}</span>
                        </DeckButton>
                        {selectedCue.sfxPath && (
                          <DeckIconButton
                            type="button"
                            size="sm"
                            variant="danger"
                            ariaLabel="Clear beat SFX"
                            title="Clear beat SFX"
                            onClick={() =>
                              onPatchBeatStageCue(selectedBeatIdx, { sfxPath: undefined })
                            }
                          >
                            <X className="size-3" />
                          </DeckIconButton>
                        )}
                      </div>
                    </div>
                    {selectedCue.sfxPath && (
                      <TacticalAudioStrip
                        src={selectedCue.sfxPath}
                        compact
                        showRadioToggle={false}
                        showVolume={false}
                      />
                    )}
                  </div>

                  {/* Per-Beat BGM Override ('keep' | 'stop' | <track>) */}
                  <div className="flex flex-col gap-1.5 pt-2 border-t border-white/10">
                    <div className="flex items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1 font-mono text-[9px] font-bold uppercase tracking-wider text-purple-300">
                        <Music className="size-3" />
                        <span>BGM Override</span>
                      </span>
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            onPatchBeatStageCue(selectedBeatIdx, { musicOverride: undefined })
                          }
                          className={cn(
                            'h-5 px-1.5 border font-mono text-[8px] font-bold uppercase cursor-pointer',
                            !selectedCue.musicOverride || selectedCue.musicOverride === 'keep'
                              ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] text-[var(--spa-cyan)]'
                              : 'bg-[#050811] border-[var(--spa-border-dim)] text-slate-300 hover:text-white'
                          )}
                        >
                          Keep
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onPatchBeatStageCue(selectedBeatIdx, { musicOverride: 'stop' })
                          }
                          className={cn(
                            'h-5 px-1.5 border font-mono text-[8px] font-bold uppercase cursor-pointer',
                            selectedCue.musicOverride === 'stop'
                              ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                              : 'bg-[#050811] border-[var(--spa-border-dim)] text-slate-300 hover:text-white'
                          )}
                        >
                          Stop
                        </button>
                        <DeckButton
                          type="button"
                          size="sm"
                          variant={
                            selectedCue.musicOverride &&
                            selectedCue.musicOverride !== 'keep' &&
                            selectedCue.musicOverride !== 'stop'
                              ? 'magenta'
                              : 'secondary'
                          }
                          onClick={() =>
                            useMediaLibraryStore.getState().open({
                              category: 'music',
                              lockCategory: false,
                              mode: 'browse',
                              title: `Beat #${selectedBeatIdx + 1} Music Override`,
                              currentValue:
                                selectedCue.musicOverride &&
                                selectedCue.musicOverride !== 'keep' &&
                                selectedCue.musicOverride !== 'stop'
                                  ? selectedCue.musicOverride
                                  : '',
                              autoSelectOnUpload: true,
                              onSelect: (asset) => {
                                onPatchBeatStageCue(selectedBeatIdx, {
                                  musicOverride: asset.filePath,
                                });
                                onMediaRefresh?.();
                              },
                              onUploaded: () => onMediaRefresh?.(),
                            })
                          }
                        >
                          <Music className="size-3" />
                          <span>Track</span>
                        </DeckButton>
                      </div>
                    </div>
                    {selectedCue.musicOverride &&
                      selectedCue.musicOverride !== 'keep' &&
                      selectedCue.musicOverride !== 'stop' && (
                        <span className="font-mono text-[9px] text-purple-200 truncate">
                          Track: {selectedCue.musicOverride.split('/').pop()}
                        </span>
                      )}
                  </div>

                  {/* Backdrop Override */}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <div className="inline-flex items-center gap-1">
                        <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-cyan)]">
                          Backdrop Override
                        </span>
                        <ConfigHelpTrigger fieldKey="campaign.beat.backdropOverride" />
                      </div>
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
                                onPatchBeatStageCue(selectedBeatIdx, {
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
                              onPatchBeatStageCue(selectedBeatIdx, {
                                backdropOverride: undefined,
                              })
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
                        onPatchBeatStageCue(selectedBeatIdx, {
                          backdropOverride: val || undefined,
                        })
                      }
                      ariaLabel="Beat Backdrop Override Preset"
                    />
                    {selectedCue.backdropOverride &&
                      !BACKDROP_PRESETS.some(
                        (p) => p.value === selectedCue.backdropOverride
                      ) && (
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
                      onUpdateBeat(selectedBeatIdx, {
                        stageCueJson: parsed as CutsceneStageCue,
                      });
                    }
                  }}
                  onValidityChange={(valid) => onCueValidityChange(selectedBeatIdx, valid)}
                />
              </div>
            )}
          </>
        )}
      </div>
    </FloatingWindow>
  );
};
