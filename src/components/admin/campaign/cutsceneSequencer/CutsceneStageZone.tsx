// src/components/admin/campaign/cutsceneSequencer/CutsceneStageZone.tsx
// 16:9 Live Stage zone: CutsceneStageCanvas + interactive authoring overlay (DnD spawning,
// layer drag/scale/rotate/toolbar, bubble drag/resize/draggable tail handle, and legacy L/R fallback).
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  FlipHorizontal2,
  ImagePlus,
  Layers,
  Maximize2,
  MessageSquarePlus,
  Plus,
  RotateCw,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { narrativeAudio } from '../../../../audio/narrativeAudio';
import { useSettingsStore } from '../../../../config/settingsStore';
import {
  Cutscene,
  CutsceneBeat,
  CutsceneSpeechBubble,
  CutsceneStageCue,
  CutsceneStageLayer,
  NarrativeCharacter,
  SpriteFraming,
} from '../../../../services/campaignService';
import { cn } from '@/lib/utils';
import { CutsceneStageCanvas } from '../../../campaign/CutsceneStageCanvas';
import { getFactionTheme } from '@/utils/factionStyles';
import { DeckButton } from '../../ui';
import {
  AURA_CYCLE,
  BLEND_MODE_CYCLE,
  BUBBLE_STYLE_CYCLE,
  CUTSCENE_ASSET_DND_MIME,
  CutsceneAssetDragPayload,
  SelectedStageItem,
  getAuraStyle,
  parseCutsceneAssetDragPayload,
} from './sequencerUtils';

export interface CutsceneStageZoneProps {
  draft: Cutscene;
  selectedBeat: CutsceneBeat | null;
  selectedBeatIdx: number;
  characters: NarrativeCharacter[];
  leftChar: NarrativeCharacter | null;
  rightChar: NarrativeCharacter | null;
  isPlayingPreview: boolean;
  revealedCount: number;
  previewTypingDone: boolean;
  previewShaking: boolean;
  selectedStageItem: SelectedStageItem;
  onSelectStageItem: (item: SelectedStageItem) => void;
  onPreviewAdvance: () => void;
  onStopPreview: () => void;
  onOpenDialogueWriter: () => void;
  onAddBeat: () => void;
  onSelectAuraSide: (side: 'left' | 'right') => void;
  getEffectiveFraming: (beat: CutsceneBeat, side: 'left' | 'right') => SpriteFraming;
  onUpdateBeatFraming: (beatIdx: number, side: 'left' | 'right', framing: SpriteFraming) => void;
  onToggleBeatFlip: (beatIdx: number, side: 'left' | 'right') => void;
  onCycleBeatAura: (beatIdx: number, side: 'left' | 'right') => void;
  onSpawnAssetLayer: (payload: CutsceneAssetDragPayload, xPct: number, yPct: number) => void;
  onOpenMediaPickerForStage: () => void;
  onAddBubble: () => void;
  onPromoteLegacyToLayers: () => void;
  onUpdateLayer: (
    beatIdx: number,
    layerId: string,
    patch: Partial<CutsceneStageLayer>
  ) => void;
  onDuplicateLayer: (beatIdx: number, layerId: string) => void;
  onDeleteLayer: (beatIdx: number, layerId: string) => void;
  onMoveLayerZ: (beatIdx: number, layerId: string, delta: -1 | 1) => void;
  onUpdateBubble: (
    beatIdx: number,
    bubbleId: string,
    patch: Partial<CutsceneSpeechBubble>
  ) => void;
  onDeleteBubble: (beatIdx: number, bubbleId: string) => void;
}

const clampPct = (v: number, min = 2, max = 98) =>
  Number(Math.max(min, Math.min(max, v)).toFixed(1));

export const CutsceneStageZone: React.FC<CutsceneStageZoneProps> = ({
  draft,
  selectedBeat,
  selectedBeatIdx,
  characters,
  leftChar,
  rightChar,
  isPlayingPreview,
  revealedCount,
  previewTypingDone,
  previewShaking,
  selectedStageItem,
  onSelectStageItem,
  onPreviewAdvance,
  onStopPreview,
  onOpenDialogueWriter,
  onAddBeat,
  onSelectAuraSide,
  getEffectiveFraming,
  onUpdateBeatFraming,
  onToggleBeatFlip,
  onCycleBeatAura,
  onSpawnAssetLayer,
  onOpenMediaPickerForStage,
  onAddBubble,
  onPromoteLegacyToLayers,
  onUpdateLayer,
  onDuplicateLayer,
  onDeleteLayer,
  onMoveLayerZ,
  onUpdateBubble,
  onDeleteBubble,
}) => {
  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const audioMuted = useSettingsStore((s) => s.audioMuted);
  const setSetting = useSettingsStore((s) => s.setSetting);
  const [dragOverStage, setDragOverStage] = useState<boolean>(false);

  // Smooth live drag preview without flooding undo stack
  const [dragFramingPreview, setDragFramingPreview] = useState<{
    beatIdx: number;
    side: 'left' | 'right';
    framing: SpriteFraming;
  } | null>(null);

  const [liveLayerPreview, setLiveLayerPreview] = useState<{
    beatIdx: number;
    layerId: string;
    patch: Partial<CutsceneStageLayer>;
  } | null>(null);

  const [liveBubblePreview, setLiveBubblePreview] = useState<{
    beatIdx: number;
    bubbleId: string;
    patch: Partial<CutsceneSpeechBubble>;
    aimingTail?: boolean;
  } | null>(null);

  // Direct Manipulation (Legacy): Drag sprite on 16:9 stage to update offsetX / offsetY
  const handleStageSpritePointerDown = useCallback(
    (side: 'left' | 'right', e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || !selectedBeat) return;
      e.preventDefault();
      e.stopPropagation();

      onSelectAuraSide(side);
      const startFraming = getEffectiveFraming(selectedBeat, side);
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
          onUpdateBeatFraming(selectedBeatIdx, side, latestFraming);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [selectedBeat, selectedBeatIdx, onSelectAuraSide, getEffectiveFraming, onUpdateBeatFraming]
  );

  // Direct Manipulation (Legacy): Mouse-wheel over sprite adjusts scale (0.5 - 3.0)
  const handleStageSpriteWheel = useCallback(
    (side: 'left' | 'right', e: React.WheelEvent<HTMLDivElement>) => {
      if (!selectedBeat) return;
      e.preventDefault();
      e.stopPropagation();
      const current = getEffectiveFraming(selectedBeat, side);
      const delta = e.deltaY < 0 ? 0.05 : -0.05;
      const nextScale = Number(Math.max(0.5, Math.min(3.0, current.scale + delta)).toFixed(2));
      if (nextScale !== current.scale) {
        onUpdateBeatFraming(selectedBeatIdx, side, { ...current, scale: nextScale });
      }
    },
    [selectedBeat, selectedBeatIdx, getEffectiveFraming, onUpdateBeatFraming]
  );

  // Direct Manipulation (Studio Layers): Drag to move
  const handleLayerPointerDown = useCallback(
    (layer: CutsceneStageLayer, e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || layer.locked || !stageBoxRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      onSelectStageItem({ kind: 'layer', id: layer.id });

      const rect = stageBoxRef.current.getBoundingClientRect();
      const startClientX = e.clientX;
      const startClientY = e.clientY;
      const startX = layer.x;
      const startY = layer.y;
      let latestPatch: Partial<CutsceneStageLayer> | null = null;

      const onMove = (ev: PointerEvent) => {
        const dxPct = ((ev.clientX - startClientX) / Math.max(1, rect.width)) * 100;
        const dyPct = ((ev.clientY - startClientY) / Math.max(1, rect.height)) * 100;
        if (!latestPatch && Math.abs(ev.clientX - startClientX) < 2 && Math.abs(ev.clientY - startClientY) < 2) {
          return;
        }
        latestPatch = {
          x: clampPct(startX + dxPct, -20, 120),
          y: clampPct(startY + dyPct, -20, 120),
        };
        setLiveLayerPreview({ beatIdx: selectedBeatIdx, layerId: layer.id, patch: latestPatch });
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        setLiveLayerPreview(null);
        if (latestPatch) {
          onUpdateLayer(selectedBeatIdx, layer.id, latestPatch);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [selectedBeatIdx, onSelectStageItem, onUpdateLayer]
  );

  // Direct Manipulation (Studio Layers): Wheel to scale
  const handleLayerWheel = useCallback(
    (layer: CutsceneStageLayer, e: React.WheelEvent<HTMLDivElement>) => {
      if (layer.locked) return;
      e.preventDefault();
      e.stopPropagation();
      const delta = e.deltaY < 0 ? 0.06 : -0.06;
      const nextScale = Number(Math.max(0.2, Math.min(4.0, (layer.scale ?? 1) + delta)).toFixed(2));
      if (nextScale !== layer.scale) {
        onUpdateLayer(selectedBeatIdx, layer.id, { scale: nextScale });
      }
    },
    [selectedBeatIdx, onUpdateLayer]
  );

  // Corner handle: Scale selected layer
  const handleLayerScalePointerDown = useCallback(
    (layer: CutsceneStageLayer, e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0 || !stageBoxRef.current) return;
      e.preventDefault();
      e.stopPropagation();

      const rect = stageBoxRef.current.getBoundingClientRect();
      const centerX = rect.left + (layer.x / 100) * rect.width;
      const centerY = rect.top + (layer.y / 100) * rect.height;
      const startDist = Math.max(16, Math.hypot(e.clientX - centerX, e.clientY - centerY));
      const startScale = layer.scale ?? 1;
      let latestScale = startScale;
      let moved = false;

      const onMove = (ev: PointerEvent) => {
        const curDist = Math.max(8, Math.hypot(ev.clientX - centerX, ev.clientY - centerY));
        latestScale = Number(
          Math.max(0.2, Math.min(4.0, startScale * (curDist / startDist))).toFixed(2)
        );
        moved = true;
        setLiveLayerPreview({
          beatIdx: selectedBeatIdx,
          layerId: layer.id,
          patch: { scale: latestScale },
        });
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        setLiveLayerPreview(null);
        if (moved) {
          onUpdateLayer(selectedBeatIdx, layer.id, { scale: latestScale });
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [selectedBeatIdx, onUpdateLayer]
  );

  // Top handle: Rotate selected layer
  const handleLayerRotatePointerDown = useCallback(
    (layer: CutsceneStageLayer, e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0 || !stageBoxRef.current) return;
      e.preventDefault();
      e.stopPropagation();

      const rect = stageBoxRef.current.getBoundingClientRect();
      const centerX = rect.left + (layer.x / 100) * rect.width;
      const centerY = rect.top + (layer.y / 100) * rect.height;
      let latestRot = layer.rotation ?? 0;
      let moved = false;

      const onMove = (ev: PointerEvent) => {
        let deg = (Math.atan2(ev.clientY - centerY, ev.clientX - centerX) * 180) / Math.PI + 90;
        while (deg > 180) deg -= 360;
        while (deg < -180) deg += 360;
        if (ev.shiftKey) {
          deg = Math.round(deg / 15) * 15;
        } else {
          deg = Math.round(deg);
        }
        latestRot = deg;
        moved = true;
        setLiveLayerPreview({
          beatIdx: selectedBeatIdx,
          layerId: layer.id,
          patch: { rotation: latestRot },
        });
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        setLiveLayerPreview(null);
        if (moved) {
          onUpdateLayer(selectedBeatIdx, layer.id, { rotation: latestRot });
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [selectedBeatIdx, onUpdateLayer]
  );

  // Direct Manipulation (Bubbles): Drag bubble body (+ tail delta unless Alt held)
  const handleBubblePointerDown = useCallback(
    (bubble: CutsceneSpeechBubble, e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || !stageBoxRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      onSelectStageItem({ kind: 'bubble', id: bubble.id });

      const rect = stageBoxRef.current.getBoundingClientRect();
      const startClientX = e.clientX;
      const startClientY = e.clientY;
      const startX = bubble.x;
      const startY = bubble.y;
      const startTipX = bubble.tail?.tip_x ?? bubble.x;
      const startTipY = bubble.tail?.tip_y ?? Math.min(95, bubble.y + 16);
      let latestPatch: Partial<CutsceneSpeechBubble> | null = null;

      const onMove = (ev: PointerEvent) => {
        const dxPct = ((ev.clientX - startClientX) / Math.max(1, rect.width)) * 100;
        const dyPct = ((ev.clientY - startClientY) / Math.max(1, rect.height)) * 100;
        if (!latestPatch && Math.abs(ev.clientX - startClientX) < 2 && Math.abs(ev.clientY - startClientY) < 2) {
          return;
        }
        const nextX = clampPct(startX + dxPct, 4, 96);
        const nextY = clampPct(startY + dyPct, 4, 96);
        const appliedDx = nextX - startX;
        const appliedDy = nextY - startY;
        const pinTail = ev.altKey;
        latestPatch = {
          x: nextX,
          y: nextY,
          tail: {
            enabled: Boolean(bubble.tail?.enabled),
            tip_x: pinTail ? startTipX : clampPct(startTipX + appliedDx, 2, 98),
            tip_y: pinTail ? startTipY : clampPct(startTipY + appliedDy, 2, 98),
          },
        };
        setLiveBubblePreview({ beatIdx: selectedBeatIdx, bubbleId: bubble.id, patch: latestPatch });
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        setLiveBubblePreview(null);
        if (latestPatch) {
          onUpdateBubble(selectedBeatIdx, bubble.id, latestPatch);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [selectedBeatIdx, onSelectStageItem, onUpdateBubble]
  );

  // Bubble edge handle: Resize max_width
  const handleBubbleWidthPointerDown = useCallback(
    (bubble: CutsceneSpeechBubble, e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0 || !stageBoxRef.current) return;
      e.preventDefault();
      e.stopPropagation();

      const rect = stageBoxRef.current.getBoundingClientRect();
      const centerX = rect.left + (bubble.x / 100) * rect.width;
      let latestWidth = bubble.max_width || 28;
      let moved = false;

      const onMove = (ev: PointerEvent) => {
        const halfPct = (Math.abs(ev.clientX - centerX) / Math.max(1, rect.width)) * 100;
        latestWidth = Math.round(Math.max(12, Math.min(65, halfPct * 2)));
        moved = true;
        setLiveBubblePreview({
          beatIdx: selectedBeatIdx,
          bubbleId: bubble.id,
          patch: { max_width: latestWidth },
        });
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        setLiveBubblePreview(null);
        if (moved) {
          onUpdateBubble(selectedBeatIdx, bubble.id, { max_width: latestWidth });
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [selectedBeatIdx, onUpdateBubble]
  );

  // Draggable Tail Tip Handle: Aim speech tail at any stage coordinate
  const handleBubbleTailPointerDown = useCallback(
    (bubble: CutsceneSpeechBubble, e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0 || !stageBoxRef.current) return;
      e.preventDefault();
      e.stopPropagation();

      const rect = stageBoxRef.current.getBoundingClientRect();
      let latestTail = {
        enabled: true,
        tip_x: bubble.tail?.tip_x ?? bubble.x,
        tip_y: bubble.tail?.tip_y ?? Math.min(95, bubble.y + 16),
      };
      let moved = false;

      const onMove = (ev: PointerEvent) => {
        const tx = clampPct(((ev.clientX - rect.left) / Math.max(1, rect.width)) * 100, 2, 98);
        const ty = clampPct(((ev.clientY - rect.top) / Math.max(1, rect.height)) * 100, 2, 98);
        latestTail = { enabled: true, tip_x: tx, tip_y: ty };
        moved = true;
        setLiveBubblePreview({
          beatIdx: selectedBeatIdx,
          bubbleId: bubble.id,
          patch: { tail: latestTail },
          aimingTail: true,
        });
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        setLiveBubblePreview(null);
        if (moved) {
          onUpdateBubble(selectedBeatIdx, bubble.id, { tail: latestTail });
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [selectedBeatIdx, onUpdateBubble]
  );

  // HTML5 Drag & Drop Spawning from CutsceneRosterRail and UnifiedMediaLibraryWindow
  const handleStageDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (isPlayingPreview || !selectedBeat) return;
    if (e.dataTransfer.types.includes(CUTSCENE_ASSET_DND_MIME)) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (!dragOverStage) setDragOverStage(true);
    }
  };

  const handleStageDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setDragOverStage(false);
    }
  };

  const handleStageDrop = (e: React.DragEvent<HTMLDivElement>) => {
    setDragOverStage(false);
    if (isPlayingPreview || !selectedBeat || !stageBoxRef.current) return;
    const payload = parseCutsceneAssetDragPayload(
      e.dataTransfer.getData(CUTSCENE_ASSET_DND_MIME)
    );
    if (!payload) return;
    e.preventDefault();
    const rect = stageBoxRef.current.getBoundingClientRect();
    const xPct = clampPct(((e.clientX - rect.left) / Math.max(1, rect.width)) * 100, 6, 94);
    const yPct = clampPct(((e.clientY - rect.top) / Math.max(1, rect.height)) * 100, 8, 92);
    onSpawnAssetLayer(payload, xPct, yPct);
  };

  // Apply live drag preview framing / layers / bubbles to rendered stage beat
  const stageBeat = useMemo<CutsceneBeat | null>(() => {
    if (!selectedBeat) return null;
    let next: CutsceneBeat = selectedBeat;

    if (dragFramingPreview && dragFramingPreview.beatIdx === selectedBeatIdx) {
      const cue = (next.stageCueJson || {}) as CutsceneStageCue;
      const key = dragFramingPreview.side === 'left' ? 'leftFraming' : 'rightFraming';
      next = {
        ...next,
        stageCueJson: { ...cue, [key]: dragFramingPreview.framing },
      };
    }

    if (liveLayerPreview && liveLayerPreview.beatIdx === selectedBeatIdx && next.layers) {
      next = {
        ...next,
        layers: next.layers.map((l) =>
          l.id === liveLayerPreview.layerId ? { ...l, ...liveLayerPreview.patch } : l
        ),
      };
    }

    if (liveBubblePreview && liveBubblePreview.beatIdx === selectedBeatIdx && next.bubbles) {
      next = {
        ...next,
        bubbles: next.bubbles.map((b) =>
          b.id === liveBubblePreview.bubbleId ? { ...b, ...liveBubblePreview.patch } : b
        ),
      };
    }

    return next;
  }, [selectedBeat, selectedBeatIdx, dragFramingPreview, liveLayerPreview, liveBubblePreview]);

  const selectedCue = (selectedBeat?.stageCueJson || {}) as CutsceneStageCue;
  const hasStudioLayers = Boolean(stageBeat?.layers && stageBeat.layers.length > 0);

  const selectedLayer = useMemo<CutsceneStageLayer | null>(() => {
    if (!stageBeat?.layers || selectedStageItem?.kind !== 'layer') return null;
    return stageBeat.layers.find((l) => l.id === selectedStageItem.id) ?? null;
  }, [stageBeat?.layers, selectedStageItem]);

  const selectedBubble = useMemo<CutsceneSpeechBubble | null>(() => {
    if (!stageBeat?.bubbles || selectedStageItem?.kind !== 'bubble') return null;
    return stageBeat.bubbles.find((b) => b.id === selectedStageItem.id) ?? null;
  }, [stageBeat?.bubbles, selectedStageItem]);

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
          onClick={() => onToggleBeatFlip(selectedBeatIdx, side)}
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
            onSelectAuraSide(side);
            onCycleBeatAura(selectedBeatIdx, side);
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

  const renderAuthoringOverlay = () => {
    if (isPlayingPreview || !stageBeat) return null;

    const layerBoxW = selectedLayer
      ? Math.max(8, Math.min(44, (selectedLayer.kind === 'character' ? 18 : 16) * (selectedLayer.scale ?? 1)))
      : 0;
    const layerBoxH = selectedLayer
      ? Math.max(12, Math.min(68, (selectedLayer.kind === 'character' ? 42 : 26) * (selectedLayer.scale ?? 1)))
      : 0;

    return (
      <div className="pointer-events-none absolute inset-0 z-[260] overflow-visible">
        {/* Drop Target Visual Feedback */}
        {dragOverStage && (
          <div className="absolute inset-2 border-2 border-dashed border-[var(--spa-cyan)] bg-cyan-500/10 flex items-center justify-center">
            <span className="px-3 py-1 bg-[#050812]/92 border border-[var(--spa-cyan)] font-mono text-xs font-bold uppercase tracking-wider text-[var(--spa-cyan)]">
              Drop to Spawn Layer Here
            </span>
          </div>
        )}

        {/* Selected Layer Gizmos (Rotate, Corner Scale, Floating Action Bar) */}
        {selectedLayer && !selectedLayer.hidden && !selectedLayer.locked && (
          <>
            {/* Rotated Bounds Box + Top Rotate Handle + Bottom-Right Scale Handle */}
            <div
              style={{
                left: `${selectedLayer.x}%`,
                top: `${selectedLayer.y}%`,
                width: `${layerBoxW}%`,
                height: `${layerBoxH}%`,
                transform: `translate(-50%, -50%) rotate(${selectedLayer.rotation ?? 0}deg)`,
              }}
              className="absolute border border-dashed border-cyan-400/80 pointer-events-none"
            >
              {/* Top Rotation Stem + Handle */}
              <div className="absolute -top-6 left-1/2 -translate-x-1/2 flex flex-col items-center pointer-events-auto">
                <button
                  type="button"
                  onPointerDown={(e) => handleLayerRotatePointerDown(selectedLayer, e)}
                  title="Drag to rotate (Shift snaps 15°)"
                  className="size-5 rounded-full bg-[#060a14] border-2 border-cyan-400 text-cyan-300 hover:bg-cyan-400 hover:text-[#06070a] flex items-center justify-center shadow cursor-grab active:cursor-grabbing touch-none"
                >
                  <RotateCw className="size-2.5" />
                </button>
                <div className="w-px h-1.5 bg-cyan-400/80" />
              </div>

              {/* Bottom-Right Corner Scale Handle */}
              <button
                type="button"
                onPointerDown={(e) => handleLayerScalePointerDown(selectedLayer, e)}
                title="Drag corner to scale layer"
                className="pointer-events-auto absolute -right-2 -bottom-2 size-4 bg-cyan-400 border border-[#050811] text-[#050811] hover:bg-amber-300 flex items-center justify-center shadow cursor-nwse-resize touch-none"
              >
                <Maximize2 className="size-2.5" />
              </button>
            </div>

            {/* Compact Floating Layer Action Bar */}
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              style={{
                left: `${Math.max(18, Math.min(82, selectedLayer.x))}%`,
                top: `${Math.max(6, Math.min(86, selectedLayer.y - layerBoxH / 2 - 8))}%`,
                transform: 'translate(-50%, -100%)',
              }}
              className="pointer-events-auto absolute inline-flex items-center gap-0.5 px-1 py-0.5 bg-[#050914]/94 border border-cyan-400/75 shadow-lg whitespace-nowrap"
            >
              <button
                type="button"
                onClick={() =>
                  onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                    flip_x: !selectedLayer.flip_x,
                  })
                }
                title="Flip X"
                className={cn(
                  'h-5 px-1.5 inline-flex items-center gap-0.5 font-mono text-[9px] font-bold uppercase cursor-pointer',
                  selectedLayer.flip_x
                    ? 'bg-cyan-400 text-[#06070a]'
                    : 'bg-white/[0.06] text-slate-200 hover:bg-white/[0.15]'
                )}
              >
                <FlipHorizontal2 className="size-2.5" />
                <span>Flip</span>
              </button>
              <button
                type="button"
                onClick={() => onMoveLayerZ(selectedBeatIdx, selectedLayer.id, -1)}
                title="Send Back (Z-)"
                className="h-5 px-1 inline-flex items-center bg-white/[0.06] hover:bg-white/[0.15] text-slate-200 font-mono text-[9px] cursor-pointer"
              >
                <ArrowDown className="size-2.5" />
              </button>
              <button
                type="button"
                onClick={() => onMoveLayerZ(selectedBeatIdx, selectedLayer.id, 1)}
                title="Bring Forward (Z+)"
                className="h-5 px-1 inline-flex items-center bg-white/[0.06] hover:bg-white/[0.15] text-slate-200 font-mono text-[9px] cursor-pointer"
              >
                <ArrowUp className="size-2.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const cur = selectedLayer.blend_mode || 'normal';
                  const next =
                    BLEND_MODE_CYCLE[(BLEND_MODE_CYCLE.indexOf(cur) + 1) % BLEND_MODE_CYCLE.length];
                  onUpdateLayer(selectedBeatIdx, selectedLayer.id, { blend_mode: next });
                }}
                title="Cycle Blend Mode (Normal / Screen / Add)"
                className={cn(
                  'h-5 px-1.5 font-mono text-[9px] font-bold uppercase cursor-pointer',
                  selectedLayer.blend_mode && selectedLayer.blend_mode !== 'normal'
                    ? 'bg-amber-400 text-[#06070a]'
                    : 'bg-white/[0.06] text-slate-200 hover:bg-white/[0.15]'
                )}
              >
                {selectedLayer.blend_mode === 'screen'
                  ? 'SCR'
                  : selectedLayer.blend_mode === 'add'
                  ? 'ADD'
                  : 'NRM'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const curMode = selectedLayer.aura?.mode ?? 'none';
                  const nextMode =
                    AURA_CYCLE[(AURA_CYCLE.indexOf(curMode) + 1) % AURA_CYCLE.length];
                  onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                    aura:
                      nextMode === 'none'
                        ? undefined
                        : { ...(selectedLayer.aura || {}), mode: nextMode },
                  });
                }}
                title="Cycle Outline / Aura"
                className={cn(
                  'h-5 px-1 inline-flex items-center gap-0.5 font-mono text-[9px] font-bold uppercase cursor-pointer',
                  selectedLayer.aura?.mode && selectedLayer.aura.mode !== 'none'
                    ? 'bg-emerald-400 text-[#06070a]'
                    : 'bg-white/[0.06] text-slate-200 hover:bg-white/[0.15]'
                )}
              >
                <Sparkles className="size-2.5" />
              </button>
              <button
                type="button"
                onClick={() => onDuplicateLayer(selectedBeatIdx, selectedLayer.id)}
                title="Duplicate Layer"
                className="h-5 px-1 inline-flex items-center bg-white/[0.06] hover:bg-white/[0.15] text-slate-200 cursor-pointer"
              >
                <Copy className="size-2.5" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteLayer(selectedBeatIdx, selectedLayer.id)}
                title="Delete Layer"
                className="h-5 px-1 inline-flex items-center bg-rose-500/20 hover:bg-rose-500/40 text-rose-200 cursor-pointer"
              >
                <Trash2 className="size-2.5" />
              </button>
            </div>
          </>
        )}

        {/* Selected Bubble Gizmos (Width Handle, Draggable Tail Tip Handle, Mini Bar) */}
        {selectedBubble && (
          <>
            {/* Aiming guide line while dragging tail */}
            {liveBubblePreview?.aimingTail &&
              liveBubblePreview.bubbleId === selectedBubble.id && (
                <svg
                  viewBox="0 0 1600 900"
                  preserveAspectRatio="none"
                  className="absolute inset-0 w-full h-full pointer-events-none"
                >
                  <line
                    x1={selectedBubble.x * 16}
                    y1={selectedBubble.y * 9}
                    x2={(selectedBubble.tail?.tip_x ?? selectedBubble.x) * 16}
                    y2={(selectedBubble.tail?.tip_y ?? selectedBubble.y + 16) * 9}
                    stroke="#fbbf24"
                    strokeWidth={2}
                    strokeDasharray="8 6"
                  />
                </svg>
              )}

            {/* Right-edge max_width resize pill */}
            <button
              type="button"
              onPointerDown={(e) => handleBubbleWidthPointerDown(selectedBubble, e)}
              title={`Drag to adjust bubble max width (${selectedBubble.max_width || 28}%)`}
              style={{
                left: `${Math.min(97, selectedBubble.x + (selectedBubble.max_width || 28) / 2 + 1)}%`,
                top: `${selectedBubble.y}%`,
                transform: 'translate(-50%, -50%)',
              }}
              className="pointer-events-auto absolute h-6 w-2 bg-amber-400 hover:bg-cyan-300 border border-[#050811] cursor-ew-resize shadow touch-none"
            />

            {/* Compact Floating Bubble Bar */}
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              style={{
                left: `${Math.max(16, Math.min(84, selectedBubble.x))}%`,
                top: `${Math.max(6, selectedBubble.y - 10)}%`,
                transform: 'translate(-50%, -100%)',
              }}
              className="pointer-events-auto absolute inline-flex items-center gap-0.5 px-1 py-0.5 bg-[#050914]/94 border border-amber-400/80 shadow-lg whitespace-nowrap"
            >
              <button
                type="button"
                onClick={() => {
                  const cur = selectedBubble.style || 'standard';
                  const next =
                    BUBBLE_STYLE_CYCLE[
                      (BUBBLE_STYLE_CYCLE.indexOf(cur) + 1) % BUBBLE_STYLE_CYCLE.length
                    ];
                  onUpdateBubble(selectedBeatIdx, selectedBubble.id, {
                    style: next,
                    tail:
                      next === 'narration_tag'
                        ? { ...selectedBubble.tail, enabled: false }
                        : selectedBubble.tail,
                  });
                }}
                title="Cycle bubble style"
                className="h-5 px-1.5 bg-white/[0.08] hover:bg-white/[0.18] text-amber-200 font-mono text-[9px] font-bold uppercase cursor-pointer"
              >
                {selectedBubble.style === 'narration_tag' ? 'NARR' : selectedBubble.style}
              </button>
              {selectedBubble.style !== 'narration_tag' && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateBubble(selectedBeatIdx, selectedBubble.id, {
                      tail: {
                        enabled: !selectedBubble.tail?.enabled,
                        tip_x: selectedBubble.tail?.tip_x ?? selectedBubble.x,
                        tip_y:
                          selectedBubble.tail?.tip_y ?? Math.min(92, selectedBubble.y + 18),
                      },
                    })
                  }
                  title="Toggle speech tail"
                  className={cn(
                    'h-5 px-1.5 font-mono text-[9px] font-bold uppercase cursor-pointer',
                    selectedBubble.tail?.enabled
                      ? 'bg-amber-400 text-[#06070a]'
                      : 'bg-white/[0.06] text-slate-300 hover:bg-white/[0.16]'
                  )}
                >
                  Tail
                </button>
              )}
              <button
                type="button"
                onClick={() => onDeleteBubble(selectedBeatIdx, selectedBubble.id)}
                title="Delete Bubble"
                className="h-5 px-1 inline-flex items-center bg-rose-500/20 hover:bg-rose-500/40 text-rose-200 cursor-pointer"
              >
                <Trash2 className="size-2.5" />
              </button>
            </div>

            {/* Draggable Tail Tip Handle */}
            {selectedBubble.tail?.enabled && selectedBubble.style !== 'narration_tag' && (
              <button
                type="button"
                onPointerDown={(e) => handleBubbleTailPointerDown(selectedBubble, e)}
                title="Drag tail tip to aim at speaker or ship"
                style={{
                  left: `${selectedBubble.tail.tip_x}%`,
                  top: `${selectedBubble.tail.tip_y}%`,
                  transform: 'translate(-50%, -50%)',
                }}
                className="pointer-events-auto absolute size-4 rounded-full bg-amber-400 border-2 border-[#050811] ring-2 ring-cyan-300/90 hover:scale-125 transition-transform cursor-move shadow-[0_0_12px_rgba(251,191,36,0.9)] touch-none"
              />
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <section className="flex-1 min-w-0 min-h-0 flex flex-col items-center justify-center p-2 bg-[#04060c] overflow-hidden gap-1.5">
      {/* Compact Studio Stage Toolbar (hidden during live preview) */}
      {!isPlayingPreview && selectedBeat && (
        <div className="w-full max-w-[1200px] shrink-0 flex flex-wrap items-center justify-between gap-1.5 px-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <DeckButton
              type="button"
              size="sm"
              variant="amber"
              onClick={onAddBubble}
              title="Spawn a freeform speech bubble on stage"
            >
              <MessageSquarePlus className="size-3" />
              <span>+ Bubble</span>
            </DeckButton>
            <DeckButton
              type="button"
              size="sm"
              variant="secondary"
              onClick={onOpenMediaPickerForStage}
              title="Open Media Library to pick or drag Prop/VFX layers onto stage"
            >
              <ImagePlus className="size-3 text-[var(--spa-cyan)]" />
              <span>+ Prop / VFX</span>
            </DeckButton>
            {!hasStudioLayers && (leftChar || rightChar) && (
              <DeckButton
                type="button"
                size="sm"
                variant="emerald"
                onClick={onPromoteLegacyToLayers}
                title="Convert legacy Left/Right speakers into freeform positioned layers"
              >
                <Layers className="size-3" />
                <span>Convert L/R → Layers</span>
              </DeckButton>
            )}
          </div>
          <span className="font-mono text-[10px] text-[var(--spa-text-muted)] hidden sm:inline">
            Drag from Cast tab or Media Library onto stage
          </span>
        </div>
      )}

      <div
        ref={stageBoxRef}
        onDragOver={handleStageDragOver}
        onDragLeave={handleStageDragLeave}
        onDrop={handleStageDrop}
        className={cn(
          'w-full max-w-[1200px] aspect-video max-h-[calc(100%-52px)] border-2 shadow-[0_20px_50px_rgba(0,0,0,0.85)] overflow-hidden bg-[#050811] transition-colors',
          dragOverStage
            ? 'border-[var(--spa-cyan)] ring-2 ring-cyan-400/50'
            : isPlayingPreview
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
            characters={characters}
            interactive={!isPlayingPreview}
            embedded
            previewPlaying={isPlayingPreview}
            revealedCount={isPlayingPreview ? revealedCount : undefined}
            isTypingDone={isPlayingPreview ? previewTypingDone : true}
            shaking={isPlayingPreview ? previewShaking : false}
            audioMuted={audioMuted}
            selectedLayerId={
              selectedStageItem?.kind === 'layer' ? selectedStageItem.id : null
            }
            selectedBubbleId={
              selectedStageItem?.kind === 'bubble' ? selectedStageItem.id : null
            }
            onStageClick={
              isPlayingPreview
                ? onPreviewAdvance
                : () => {
                    if (selectedStageItem) onSelectStageItem(null);
                  }
            }
            onDialogueClick={isPlayingPreview ? undefined : onOpenDialogueWriter}
            onSpritePointerDown={isPlayingPreview ? undefined : handleStageSpritePointerDown}
            onSpriteWheel={isPlayingPreview ? undefined : handleStageSpriteWheel}
            renderSpriteOverlay={isPlayingPreview ? undefined : renderStageSpriteOverlay}
            onLayerPointerDown={isPlayingPreview ? undefined : handleLayerPointerDown}
            onLayerWheel={isPlayingPreview ? undefined : handleLayerWheel}
            onBubblePointerDown={isPlayingPreview ? undefined : handleBubblePointerDown}
            overlaySlot={renderAuthoringOverlay()}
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
                      onClick={onStopPreview}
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
            <DeckButton type="button" size="sm" variant="emerald" onClick={onAddBeat}>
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
            <span>Drag layer/bubble: move (Alt pins tail)</span>
            <span>·</span>
            <span>Wheel / Corner: scale</span>
            <span>·</span>
            <span>Top handle: rotate</span>
            <span>·</span>
            <span>Ctrl+Enter: next beat</span>
          </>
        )}
      </div>
    </section>
  );
};
