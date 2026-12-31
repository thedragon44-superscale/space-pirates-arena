// src/components/admin/campaign/cutsceneSequencer/CutsceneBeatInspector.tsx
// 264px right inspector: promoted Layer/Bubble Stack, Selected Item Inspector, Bottom Deck controls,
// collapsible legacy L/R slots, cues, voice clip, backdrop override, and JSON drawer.
import React, { useMemo } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  Lock,
  MessageSquare,
  MessageSquarePlus,
  Radio,
  RotateCcw,
  Sparkles,
  Trash2,
  Unlock,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import {
  CutsceneBeat,
  CutsceneBottomDeck,
  CutsceneBottomDeckMode,
  CutsceneBubbleStyle,
  CutsceneLayerBlendMode,
  CutsceneSpeechBubble,
  CutsceneStageCue,
  CutsceneStageLayer,
  NarrativeCharacter,
  SpriteAuraStyle,
  SpriteFraming,
} from '../../../../services/campaignService';
import { resolveNarrativeMediaUrl } from '../../../../utils/mediaUrl';
import { cn } from '@/lib/utils';
import { defaultSpriteFraming, getFactionTheme } from '@/utils/factionStyles';
import { ColorSwatchPicker } from '../../../common/color/ColorSwatchPicker';
import { ConfigHelpTrigger } from '../../../common/VariableInfoModal';
import {
  DeckButton,
  DeckIconButton,
  TacticalAudioStrip,
  TacticalSegmentedControl,
  TacticalSelect,
  TacticalSliderField,
  ValidatedJsonDrawer,
} from '../../ui';
import { useMediaLibraryStore } from '@/stores/useMediaLibraryStore';
import {
  ACTIVE_SIDE_OPTIONS,
  AURA_MODE_OPTIONS,
  BACKDROP_PRESETS,
  BLEND_MODE_OPTIONS,
  BOTTOM_DECK_MODE_OPTIONS,
  BUBBLE_STYLE_OPTIONS,
  INSPECTOR_SIDE_OPTIONS,
  NO_CHAR_SENTINEL,
  SelectedStageItem,
  getAuraStyle,
} from './sequencerUtils';

export interface CutsceneBeatInspectorProps {
  selectedId: number;
  selectedBeat: CutsceneBeat | null;
  selectedBeatIdx: number;
  characters: NarrativeCharacter[];
  leftChar: NarrativeCharacter | null;
  rightChar: NarrativeCharacter | null;
  auraEditSide: 'left' | 'right';
  selectedStageItem: SelectedStageItem;
  onSelectStageItem: (item: SelectedStageItem) => void;
  onChangeAuraEditSide: (side: 'left' | 'right') => void;
  getEffectiveFraming: (beat: CutsceneBeat, side: 'left' | 'right') => SpriteFraming;
  onUpdateBeat: (idx: number, patch: Partial<CutsceneBeat>) => void;
  onPatchBeatStageCue: (idx: number, cuePatch: Partial<CutsceneStageCue>) => void;
  onUpdateBeatAura: (
    beatIdx: number,
    side: 'left' | 'right',
    auraPatch: Partial<SpriteAuraStyle>
  ) => void;
  onUpdateBeatFraming: (beatIdx: number, side: 'left' | 'right', framing: SpriteFraming) => void;
  onAddBubble: () => void;
  onOpenMediaPickerForStage: () => void;
  onUpdateLayer: (
    beatIdx: number,
    layerId: string,
    patch: Partial<CutsceneStageLayer>
  ) => void;
  onDeleteLayer: (beatIdx: number, layerId: string) => void;
  onMoveLayerZ: (beatIdx: number, layerId: string, delta: -1 | 1) => void;
  onUpdateBubble: (
    beatIdx: number,
    bubbleId: string,
    patch: Partial<CutsceneSpeechBubble>
  ) => void;
  onDeleteBubble: (beatIdx: number, bubbleId: string) => void;
  onMoveBubbleZ: (beatIdx: number, bubbleId: string, delta: -1 | 1) => void;
  onUpdateBottomDeck: (beatIdx: number, deck: CutsceneBottomDeck | undefined) => void;
  onOpenVoicePicker: (idx: number) => void;
  onCueValidityChange: (beatIdx: number, valid: boolean) => void;
  onMediaRefresh?: () => void;
}

export const CutsceneBeatInspector: React.FC<CutsceneBeatInspectorProps> = ({
  selectedId,
  selectedBeat,
  selectedBeatIdx,
  characters,
  leftChar,
  rightChar,
  auraEditSide,
  selectedStageItem,
  onSelectStageItem,
  onChangeAuraEditSide,
  getEffectiveFraming,
  onUpdateBeat,
  onPatchBeatStageCue,
  onUpdateBeatAura,
  onUpdateBeatFraming,
  onAddBubble,
  onOpenMediaPickerForStage,
  onUpdateLayer,
  onDeleteLayer,
  onMoveLayerZ,
  onUpdateBubble,
  onDeleteBubble,
  onMoveBubbleZ,
  onUpdateBottomDeck,
  onOpenVoicePicker,
  onCueValidityChange,
  onMediaRefresh,
}) => {
  const charOptions = useMemo(() => {
    return [
      { value: NO_CHAR_SENTINEL, label: '(None)', colorDot: '#7b8799' },
      ...characters.map((c) => ({
        value: String(c.id),
        label: c.name,
        colorDot: getFactionTheme(c.frameStyle).accentHex,
      })),
    ];
  }, [characters]);

  const charByKey = useMemo(() => {
    const map = new Map<string, NarrativeCharacter>();
    for (const c of characters) {
      map.set(String(c.id), c);
      if (c.slug) map.set(c.slug.toLowerCase(), c);
    }
    return map;
  }, [characters]);

  const selectedCue = (selectedBeat?.stageCueJson || {}) as CutsceneStageCue;
  const auraSideChar = auraEditSide === 'left' ? leftChar : rightChar;
  const auraSideTheme = getFactionTheme(auraSideChar?.frameStyle);
  const activeSideAura = getAuraStyle(selectedCue, auraEditSide);
  const activeSideFraming = selectedBeat ? getEffectiveFraming(selectedBeat, auraEditSide) : null;

  const sortedLayersDesc = useMemo(() => {
    if (!selectedBeat?.layers) return [];
    return [...selectedBeat.layers].sort((a, b) => (b.z_index ?? 0) - (a.z_index ?? 0));
  }, [selectedBeat?.layers]);

  const sortedBubblesDesc = useMemo(() => {
    if (!selectedBeat?.bubbles) return [];
    return [...selectedBeat.bubbles].sort((a, b) => (b.z_index ?? 0) - (a.z_index ?? 0));
  }, [selectedBeat?.bubbles]);

  const selectedLayer = useMemo<CutsceneStageLayer | null>(() => {
    if (!selectedBeat?.layers || selectedStageItem?.kind !== 'layer') return null;
    return selectedBeat.layers.find((l) => l.id === selectedStageItem.id) ?? null;
  }, [selectedBeat?.layers, selectedStageItem]);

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

  const hasStudioLayers = sortedLayersDesc.length > 0;
  const currentDeck = selectedBeat?.bottom_deck;
  const effectiveDeckMode: CutsceneBottomDeckMode = currentDeck?.mode ?? 'monologue';

  const handleSelectDeckMode = (mode: CutsceneBottomDeckMode) => {
    if (!selectedBeat) return;
    onUpdateBottomDeck(selectedBeatIdx, {
      mode,
      header: currentDeck?.header ?? (mode === 'datadoc' ? 'INTERCEPT // LOG 01' : ''),
      body: currentDeck?.body ?? selectedBeat.dialogueText ?? '',
    });
  };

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
            ex.expressionTag.toLowerCase().trim() ===
            (currentExpr || 'neutral').toLowerCase().trim();
          const thumbUrl = resolveNarrativeMediaUrl(ex.spritePath);
          return (
            <button
              key={ex.id || ex.expressionTag}
              type="button"
              onClick={() =>
                onUpdateBeat(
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

  const getLayerLabel = (layer: CutsceneStageLayer): string => {
    if (layer.kind === 'character' && layer.pilot_id) {
      const ch =
        charByKey.get(layer.pilot_id) || charByKey.get(layer.pilot_id.toLowerCase());
      if (ch) return `${ch.name}${layer.emote ? ` [${layer.emote}]` : ''}`;
    }
    const tail = (layer.asset_url || '').split('/').pop()?.replace(/\.[^.]+$/, '');
    return tail || layer.kind.toUpperCase();
  };

  return (
    <aside className="w-[264px] shrink-0 min-h-0 border-l-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] flex flex-col overflow-hidden">
      <div className="shrink-0 px-2.5 py-1.5 border-b border-[var(--spa-border-dim)] flex items-center justify-between gap-1.5">
        <div className="inline-flex items-center gap-1 min-w-0">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--spa-cyan)] spa-tabular truncate">
            {selectedBeat ? `Beat #${selectedBeatIdx + 1} Studio` : 'Beat Inspector'}
          </span>
          <ConfigHelpTrigger fieldKey="campaign.beat.activeSide" />
        </div>
        {selectedBeat && (
          <span className="font-mono text-[9px] text-[var(--spa-text-muted)] spa-tabular shrink-0">
            {sortedLayersDesc.length}L · {sortedBubblesDesc.length}B
          </span>
        )}
      </div>

      {selectedBeat ? (
        <div className="flex-1 min-h-0 overflow-y-auto p-2.5 flex flex-col gap-2.5 menu-scroll">
          {/* 1. PROMOTED: Stage Stack (Layers & Speech Bubbles) */}
          <div className="flex flex-col gap-1.5 pb-2.5 border-b border-[var(--spa-border-dim)]">
            <div className="flex items-center justify-between gap-1">
              <span className="inline-flex items-center gap-1 font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-cyan)]">
                <Layers className="size-3" />
                <span>Stage Stack</span>
              </span>
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={onOpenMediaPickerForStage}
                  title="Add Prop or VFX layer from Media Library"
                  className="h-5 px-1.5 inline-flex items-center gap-0.5 border border-[var(--spa-border-cyan)] bg-[var(--spa-cyan-dim)] hover:brightness-125 text-[var(--spa-cyan)] font-mono text-[9px] font-bold uppercase cursor-pointer"
                >
                  <ImagePlus className="size-2.5" />
                  <span>Layer</span>
                </button>
                <button
                  type="button"
                  onClick={onAddBubble}
                  title="Add speech bubble"
                  className="h-5 px-1.5 inline-flex items-center gap-0.5 border border-amber-400/60 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 font-mono text-[9px] font-bold uppercase cursor-pointer"
                >
                  <MessageSquarePlus className="size-2.5" />
                  <span>Bubble</span>
                </button>
              </div>
            </div>

            {sortedBubblesDesc.length === 0 && sortedLayersDesc.length === 0 ? (
              <div className="p-2 border border-dashed border-[var(--spa-border-dim)] bg-[#060912]/60 font-mono text-[9px] text-[var(--spa-text-muted)] text-center">
                No freeform layers or bubbles yet. Drag from Cast/Media or click + Bubble.
              </div>
            ) : (
              <div className="flex flex-col gap-1 max-h-[168px] overflow-y-auto pr-0.5 menu-scroll">
                {/* Speech Bubbles (top of visual stack) */}
                {sortedBubblesDesc.map((b, idx) => {
                  const active =
                    selectedStageItem?.kind === 'bubble' && selectedStageItem.id === b.id;
                  return (
                    <div
                      key={b.id}
                      onClick={() => onSelectStageItem({ kind: 'bubble', id: b.id })}
                      className={cn(
                        'px-1.5 py-1 border flex items-center justify-between gap-1 cursor-pointer spa-snap',
                        active
                          ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                          : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-amber-400/60 text-[var(--spa-text-primary)]'
                      )}
                    >
                      <div className="flex items-center gap-1 min-w-0 flex-1">
                        <MessageSquare className="size-3 text-amber-300 shrink-0" />
                        <span className="font-mono text-[9px] truncate">
                          {b.speaker_label
                            ? `${b.speaker_label}: ${b.text || '...'}`
                            : b.text || `Bubble (${b.style})`}
                        </span>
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
                          className="p-0.5 text-[var(--spa-text-secondary)] hover:text-white disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="size-2.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === sortedBubblesDesc.length - 1}
                          onClick={() => onMoveBubbleZ(selectedBeatIdx, b.id, -1)}
                          title="Send bubble back"
                          className="p-0.5 text-[var(--spa-text-secondary)] hover:text-white disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="size-2.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteBubble(selectedBeatIdx, b.id)}
                          title="Delete bubble"
                          className="p-0.5 text-rose-300/80 hover:text-rose-200 cursor-pointer"
                        >
                          <Trash2 className="size-2.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}

                {/* Positioned Layers (characters, props, VFX) */}
                {sortedLayersDesc.map((l, idx) => {
                  const active =
                    selectedStageItem?.kind === 'layer' && selectedStageItem.id === l.id;
                  return (
                    <div
                      key={l.id}
                      onClick={() => onSelectStageItem({ kind: 'layer', id: l.id })}
                      className={cn(
                        'px-1.5 py-1 border flex items-center justify-between gap-1 cursor-pointer spa-snap',
                        active
                          ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] text-white'
                          : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)] text-[var(--spa-text-primary)]',
                        l.hidden && 'opacity-50'
                      )}
                    >
                      <div className="flex items-center gap-1 min-w-0 flex-1">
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
                          {l.kind === 'character' ? 'CHR' : l.kind === 'vfx' ? 'VFX' : 'PRP'}
                        </span>
                        <span className="font-mono text-[9px] truncate">
                          {getLayerLabel(l)}
                        </span>
                      </div>
                      <div
                        className="inline-flex items-center gap-0.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => onMoveLayerZ(selectedBeatIdx, l.id, 1)}
                          title="Bring layer forward"
                          className="p-0.5 text-[var(--spa-text-secondary)] hover:text-white disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="size-2.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === sortedLayersDesc.length - 1}
                          onClick={() => onMoveLayerZ(selectedBeatIdx, l.id, -1)}
                          title="Send layer back"
                          className="p-0.5 text-[var(--spa-text-secondary)] hover:text-white disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="size-2.5" />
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
                            <EyeOff className="size-2.5 text-amber-300" />
                          ) : (
                            <Eye className="size-2.5" />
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
                            <Lock className="size-2.5 text-amber-300" />
                          ) : (
                            <Unlock className="size-2.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteLayer(selectedBeatIdx, l.id)}
                          title="Delete layer"
                          className="p-0.5 text-rose-300/80 hover:text-rose-200 cursor-pointer"
                        >
                          <Trash2 className="size-2.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 2. PROMOTED: Selected Layer Inspector */}
          {selectedLayer && (
            <div className="flex flex-col gap-2 pb-2.5 border-b border-[var(--spa-border-dim)] bg-[#060b16]/70 p-2 border border-cyan-500/35">
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-cyan)] truncate">
                  Layer: {getLayerLabel(selectedLayer)}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                      flip_x: !selectedLayer.flip_x,
                    })
                  }
                  className={cn(
                    'h-5 px-1.5 inline-flex items-center gap-0.5 font-mono text-[9px] font-bold uppercase border cursor-pointer',
                    selectedLayer.flip_x
                      ? 'bg-[var(--spa-cyan)] text-[#06070a] border-[var(--spa-cyan)]'
                      : 'bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] border-[var(--spa-border-dim)]'
                  )}
                >
                  <FlipHorizontal2 className="size-2.5" />
                  <span>Flip</span>
                </button>
              </div>

              {/* Character Emote Switcher */}
              {selectedLayer.kind === 'character' &&
                selectedLayerChar &&
                (selectedLayerChar.expressions || []).length > 0 && (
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
                            'shrink-0 w-[46px] p-0.5 border flex flex-col items-center gap-0.5 cursor-pointer',
                            active
                              ? 'border-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)]'
                              : 'border-[var(--spa-border-dim)] bg-[#050811] hover:border-[var(--spa-border-bright)]'
                          )}
                        >
                          <div className="w-full h-8 overflow-hidden flex items-end justify-center">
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

              {/* Prop / VFX Kind Toggle */}
              {selectedLayer.kind !== 'character' && (
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[9px] uppercase text-[var(--spa-text-secondary)]">
                    Kind
                  </span>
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
                </div>
              )}

              {/* Blend Mode */}
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[9px] uppercase text-[var(--spa-text-secondary)]">
                  Blend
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

              {/* Opacity Slider */}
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

              {/* Numeric X / Y / Scale / Rotation */}
              <div className="grid grid-cols-2 gap-1.5">
                <label className="flex items-center justify-between gap-1 px-1.5 py-0.5 bg-[#050810] border border-[var(--spa-border-dim)] font-mono text-[9px]">
                  <span className="text-[var(--spa-text-muted)]">X%</span>
                  <input
                    type="number"
                    step={1}
                    value={Number(selectedLayer.x.toFixed(1))}
                    onChange={(e) =>
                      onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                        x: Number(e.target.value) || 0,
                      })
                    }
                    className="w-12 bg-transparent text-right text-[var(--spa-text-primary)] outline-none spa-tabular"
                  />
                </label>
                <label className="flex items-center justify-between gap-1 px-1.5 py-0.5 bg-[#050810] border border-[var(--spa-border-dim)] font-mono text-[9px]">
                  <span className="text-[var(--spa-text-muted)]">Y%</span>
                  <input
                    type="number"
                    step={1}
                    value={Number(selectedLayer.y.toFixed(1))}
                    onChange={(e) =>
                      onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                        y: Number(e.target.value) || 0,
                      })
                    }
                    className="w-12 bg-transparent text-right text-[var(--spa-text-primary)] outline-none spa-tabular"
                  />
                </label>
                <label className="flex items-center justify-between gap-1 px-1.5 py-0.5 bg-[#050810] border border-[var(--spa-border-dim)] font-mono text-[9px]">
                  <span className="text-[var(--spa-text-muted)]">Scale</span>
                  <input
                    type="number"
                    step={0.05}
                    min={0.2}
                    max={4}
                    value={Number((selectedLayer.scale ?? 1).toFixed(2))}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (!Number.isNaN(v)) {
                        onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                          scale: Math.max(0.2, Math.min(4, v)),
                        });
                      }
                    }}
                    className="w-12 bg-transparent text-right text-[var(--spa-text-primary)] outline-none spa-tabular"
                  />
                </label>
                <label className="flex items-center justify-between gap-1 px-1.5 py-0.5 bg-[#050810] border border-[var(--spa-border-dim)] font-mono text-[9px]">
                  <span className="text-[var(--spa-text-muted)]">Rot°</span>
                  <input
                    type="number"
                    step={5}
                    min={-180}
                    max={180}
                    value={Math.round(selectedLayer.rotation ?? 0)}
                    onChange={(e) =>
                      onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                        rotation: Math.max(-180, Math.min(180, Number(e.target.value) || 0)),
                      })
                    }
                    className="w-12 bg-transparent text-right text-[var(--spa-text-primary)] outline-none spa-tabular"
                  />
                </label>
              </div>

              {/* Layer Outline / Aura */}
              <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-white/10">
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
                  className="w-fit"
                  ariaLabel="Layer Aura Mode"
                />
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
            </div>
          )}

          {/* 2B. PROMOTED: Selected Speech Bubble Inspector */}
          {selectedBubble && (
            <div className="flex flex-col gap-2 pb-2.5 border-b border-[var(--spa-border-dim)] bg-[#140e06]/70 p-2 border border-amber-400/45">
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-amber-300">
                  Selected Bubble
                </span>
                <label className="inline-flex items-center gap-1 font-mono text-[9px] text-amber-200 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={selectedBubble.style === 'narration_tag'}
                    checked={
                      Boolean(selectedBubble.tail?.enabled) &&
                      selectedBubble.style !== 'narration_tag'
                    }
                    onChange={(e) =>
                      onUpdateBubble(selectedBeatIdx, selectedBubble.id, {
                        tail: {
                          enabled: e.target.checked,
                          tip_x: selectedBubble.tail?.tip_x ?? selectedBubble.x,
                          tip_y:
                            selectedBubble.tail?.tip_y ?? Math.min(92, selectedBubble.y + 18),
                        },
                      })
                    }
                    className="accent-amber-400 cursor-pointer"
                  />
                  <span>Tail</span>
                </label>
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
                className="spa-input-deck h-6 px-2 font-mono text-[10px]"
              />

              <textarea
                rows={3}
                value={selectedBubble.text}
                onChange={(e) =>
                  onUpdateBubble(selectedBeatIdx, selectedBubble.id, { text: e.target.value })
                }
                placeholder="Speech bubble text..."
                aria-label="Bubble Text"
                className="w-full p-1.5 bg-[#050810] border border-[var(--spa-border-dim)] focus:border-amber-400 outline-none text-[11px] leading-snug text-[var(--spa-text-primary)] resize-y"
              />

              <TacticalSliderField
                label="Max Width"
                min={12}
                max={65}
                step={1}
                integer
                unit="%"
                accent="amber"
                value={Math.round(selectedBubble.max_width || 28)}
                onChange={(v) =>
                  onUpdateBubble(selectedBeatIdx, selectedBubble.id, { max_width: v })
                }
              />

              {selectedBubble.tail?.enabled && selectedBubble.style !== 'narration_tag' && (
                <div className="font-mono text-[9px] text-amber-200/80 spa-tabular">
                  Tail Tip: X {selectedBubble.tail.tip_x.toFixed(1)}% · Y{' '}
                  {selectedBubble.tail.tip_y.toFixed(1)}% (drag amber dot on stage)
                </div>
              )}
            </div>
          )}

          {/* 3. PROMOTED: Bottom Deck Controls (Monologue | Datadoc | Hidden) */}
          <div className="flex flex-col gap-1.5 pb-2.5 border-b border-[var(--spa-border-dim)]">
            <div className="flex items-center justify-between gap-1">
              <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-emerald)]">
                Bottom Deck
              </span>
              {currentDeck && (
                <button
                  type="button"
                  onClick={() => onUpdateBottomDeck(selectedBeatIdx, undefined)}
                  title="Revert to legacy bulkhead dialogue bar"
                  className="font-mono text-[8px] uppercase text-[var(--spa-text-muted)] hover:text-cyan-300 cursor-pointer"
                >
                  Use Legacy
                </button>
              )}
            </div>

            <TacticalSegmentedControl
              value={effectiveDeckMode}
              onValueChange={handleSelectDeckMode}
              options={BOTTOM_DECK_MODE_OPTIONS}
              accent={
                effectiveDeckMode === 'datadoc'
                  ? 'emerald'
                  : effectiveDeckMode === 'hidden'
                  ? 'amber'
                  : 'cyan'
              }
              size="sm"
              ariaLabel="Bottom Deck Mode"
            />

            {currentDeck && currentDeck.mode !== 'hidden' && (
              <div className="flex flex-col gap-1.5 mt-0.5">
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
                  className="spa-input-deck h-6 px-2 font-mono text-[10px]"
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
                  className="w-full p-1.5 bg-[#050810] border border-[var(--spa-border-dim)] focus:border-[var(--spa-emerald)] outline-none font-sans text-[11px] leading-snug text-[var(--spa-text-primary)] resize-y"
                />
              </div>
            )}
          </div>

          {/* 4. COLLAPSIBLE LEGACY L/R SLOTS (kept intact for backward compatibility) */}
          <details
            key={`legacy-slots-${selectedId}-${selectedBeatIdx}-${hasStudioLayers ? 's' : 'l'}`}
            open={!hasStudioLayers}
            className="pb-2.5 border-b border-[var(--spa-border-dim)] group"
          >
            <summary className="list-none flex items-center justify-between gap-1 cursor-pointer select-none py-0.5">
              <span className="inline-flex items-center gap-1 font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-text-secondary)] group-hover:text-white">
                <ChevronRight className="size-3 transition-transform group-open:rotate-90" />
                <span>Legacy L / R Slots</span>
              </span>
              {hasStudioLayers && (
                <span className="font-mono text-[8px] uppercase text-[var(--spa-text-muted)]">
                  Overridden by Layers
                </span>
              )}
            </summary>

            <div className="mt-2 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-[9px] uppercase text-[var(--spa-text-muted)]">
                  Active Side
                </span>
                <TacticalSegmentedControl
                  value={selectedBeat.activeSide}
                  onValueChange={(next) => {
                    onUpdateBeat(selectedBeatIdx, { activeSide: next });
                    onChangeAuraEditSide(next);
                  }}
                  options={ACTIVE_SIDE_OPTIONS}
                  accent={selectedBeat.activeSide === 'left' ? 'emerald' : 'cyan'}
                  size="sm"
                  ariaLabel="Active Speaker Side"
                />
              </div>

              {/* Left Character + Visual Expression Strip */}
              <div className="flex flex-col gap-1.5">
                <div className="inline-flex items-center gap-1">
                  <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-emerald)]">
                    Left Speaker
                  </span>
                  <ConfigHelpTrigger fieldKey="campaign.beat.leftCharacter" />
                </div>
                <TacticalSelect
                  size="sm"
                  accent="emerald"
                  value={
                    selectedBeat.leftCharacterId
                      ? String(selectedBeat.leftCharacterId)
                      : NO_CHAR_SENTINEL
                  }
                  options={charOptions}
                  onValueChange={(val) =>
                    onUpdateBeat(selectedBeatIdx, {
                      leftCharacterId: val === NO_CHAR_SENTINEL ? null : Number(val),
                    })
                  }
                  ariaLabel="Left Character"
                />
                {renderExpressionStrip('left', leftChar, selectedBeat.leftExpression)}
              </div>

              {/* Right Character + Visual Expression Strip */}
              <div className="flex flex-col gap-1.5">
                <div className="inline-flex items-center gap-1">
                  <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-cyan)]">
                    Right Speaker
                  </span>
                  <ConfigHelpTrigger fieldKey="campaign.beat.rightCharacter" />
                </div>
                <TacticalSelect
                  size="sm"
                  accent="cyan"
                  value={
                    selectedBeat.rightCharacterId
                      ? String(selectedBeat.rightCharacterId)
                      : NO_CHAR_SENTINEL
                  }
                  options={charOptions}
                  onValueChange={(val) =>
                    onUpdateBeat(selectedBeatIdx, {
                      rightCharacterId: val === NO_CHAR_SENTINEL ? null : Number(val),
                    })
                  }
                  ariaLabel="Right Character"
                />
                {renderExpressionStrip('right', rightChar, selectedBeat.rightExpression)}
              </div>

              {/* Legacy Sprite Outline & Aura Controls */}
              <div className="flex flex-col gap-2 pt-1.5 border-t border-white/10">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-amber-hot)]">
                    <Sparkles className="size-3" />
                    <span>Outline &amp; Aura</span>
                    <ConfigHelpTrigger fieldKey="campaign.beat.auraMode" />
                  </span>
                  <TacticalSegmentedControl
                    value={auraEditSide}
                    onValueChange={onChangeAuraEditSide}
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
                      onUpdateBeatAura(selectedBeatIdx, auraEditSide, { mode: nextMode })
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
                      onUpdateBeatAura(selectedBeatIdx, auraEditSide, {
                        mode: activeSideAura.mode === 'none' ? 'outline' : activeSideAura.mode,
                        color: hex,
                      })
                    }
                    onReset={() =>
                      onUpdateBeatAura(selectedBeatIdx, auraEditSide, { color: undefined })
                    }
                    resetLabel="Faction Default"
                    title="Sprite Silhouette Color"
                  />
                </div>

                {(activeSideAura.mode === 'outline' || activeSideAura.mode === 'both') && (
                  <TacticalSliderField
                    label="Thickness"
                    helpKey="campaign.beat.outlineThickness"
                    min={1}
                    max={4}
                    step={1}
                    integer
                    unit="px"
                    accent="amber"
                    value={activeSideAura.thickness ?? 2}
                    onChange={(v) =>
                      onUpdateBeatAura(selectedBeatIdx, auraEditSide, { thickness: v })
                    }
                  />
                )}

                {(activeSideAura.mode === 'aura' || activeSideAura.mode === 'both') && (
                  <TacticalSliderField
                    label="Glow Radius"
                    helpKey="campaign.beat.glowRadius"
                    min={8}
                    max={32}
                    step={1}
                    integer
                    unit="px"
                    accent="cyan"
                    value={activeSideAura.glowRadius ?? 16}
                    onChange={(v) =>
                      onUpdateBeatAura(selectedBeatIdx, auraEditSide, { glowRadius: v })
                    }
                  />
                )}

                {activeSideFraming && (
                  <div className="flex items-center justify-between gap-2 pt-1 text-[10px] font-mono text-[var(--spa-text-secondary)]">
                    <span className="spa-tabular">
                      {activeSideFraming.scale.toFixed(2)}× · X{' '}
                      {Math.round(activeSideFraming.offsetX)}% · Y{' '}
                      {Math.round(activeSideFraming.offsetY)}%
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateBeatFraming(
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
            </div>
          </details>

          {/* 5. Quick Stage Cues + Voice Clip + Backdrop Override */}
          <div className="flex flex-col gap-2 pb-2.5 border-b border-[var(--spa-border-dim)]">
            <div className="flex items-center gap-1.5">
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
              <ConfigHelpTrigger fieldKey="campaign.beat.stageCues" />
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
                        onPatchBeatStageCue(selectedBeatIdx, { backdropOverride: undefined })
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
                !BACKDROP_PRESETS.some((p) => p.value === selectedCue.backdropOverride) && (
                  <span className="font-mono text-[9px] text-[var(--spa-cyan)] truncate">
                    Custom: {selectedCue.backdropOverride.split('/').pop()}
                  </span>
                )}
            </div>
          </div>

          {/* 6. Collapsed Advanced Stage Cue JSON */}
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
      ) : (
        <div className="p-4 text-xs font-mono text-[var(--spa-text-muted)]">
          Select or add a beat to inspect.
        </div>
      )}
    </aside>
  );
};
