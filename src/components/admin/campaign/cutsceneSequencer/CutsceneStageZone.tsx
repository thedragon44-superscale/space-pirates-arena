// src/components/admin/campaign/cutsceneSequencer/CutsceneStageZone.tsx
// Full-bleed 16:9 Cutscene Stage with deep viewport zoom (10%-800%), pan,
// DnD spawning, persistent layer/bubble selection gizmos, and inverse-scaled handles.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  FileText,
  FlipHorizontal2,
  Frame,
  Grid3X3,
  Hand,
  ImagePlus,
  Lock,
  Maximize,
  Maximize2,
  MessageSquarePlus,
  Pencil,
  Play,
  Plus,
  RotateCw,
  Sparkles,
  Square,
  Trash2,
  Unlock,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { narrativeAudio } from '../../../../audio/narrativeAudio';
import { useSettingsStore } from '../../../../config/settingsStore';
import {
  Cutscene,
  CutsceneBeat,
  CutsceneBottomDeck,
  CutsceneBottomDeckRect,
  CutsceneSpeechBubble,
  CutsceneStageLayer,
  NarrativeCharacter,
} from '../../../../services/campaignService';
import { cn } from '@/lib/utils';
import {
  CutsceneStageCanvas,
  DEFAULT_FREEFORM_DECK_RECT,
} from '../../../campaign/CutsceneStageCanvas';
import { DeckButton } from '../../ui';
import {
  AURA_CYCLE,
  BLEND_MODE_CYCLE,
  BUBBLE_STYLE_CYCLE,
  CUTSCENE_ASSET_DND_MIME,
  CutsceneAssetDragPayload,
  SelectedStageItem,
  StageSelectionEntry,
  parseCutsceneAssetDragPayload,
} from './sequencerUtils';

export const STAGE_MIN_ZOOM = 0.1;
export const STAGE_MAX_ZOOM = 8.0;
export const LAYER_MIN_SCALE = 0.05;
export const LAYER_MAX_SCALE = 12.0;

const ZOOM_PRESETS = [0.25, 0.5, 1, 2, 4, 8] as const;

export interface CutsceneStageZoneProps {
  draft: Cutscene;
  selectedBeat: CutsceneBeat | null;
  selectedBeatIdx: number;
  characters: NarrativeCharacter[];
  isPlayingPreview: boolean;
  autoPlay: boolean;
  onToggleAutoPlay: () => void;
  revealedCount: number;
  previewTypingDone: boolean;
  previewShaking: boolean;
  selectedStageItem: SelectedStageItem;
  multiSelectedItems: StageSelectionEntry[];
  onSelectStageItem: (item: SelectedStageItem) => void;
  onToggleMultiSelect: (entry: StageSelectionEntry) => void;
  onMoveSelectedItems: (
    beatIdx: number,
    entries: StageSelectionEntry[],
    dxPct: number,
    dyPct: number,
    pinTail?: boolean
  ) => void;
  onPreviewAdvance: () => void;
  onStopPreview: () => void;
  onOpenDialogueWriter: () => void;
  onAddBeat: () => void;
  onSpawnAssetLayer: (payload: CutsceneAssetDragPayload, xPct: number, yPct: number) => void;
  onOpenMediaPickerForStage: () => void;
  onAddBubble: () => void;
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
  onUpdateBottomDeck: (beatIdx: number, deck: CutsceneBottomDeck) => void;
}

const clampPct = (v: number, min = 2, max = 98) =>
  Number(Math.max(min, Math.min(max, v)).toFixed(1));

const clampZoom = (z: number) =>
  Number(Math.max(STAGE_MIN_ZOOM, Math.min(STAGE_MAX_ZOOM, z)).toFixed(3));

const clampLayerScale = (s: number) =>
  Number(Math.max(LAYER_MIN_SCALE, Math.min(LAYER_MAX_SCALE, s)).toFixed(2));

const clampFontScale = (s: number) =>
  Number(Math.max(0.6, Math.min(2.5, s)).toFixed(2));

const SNAP_THRESHOLD_PCT = 1.2;
const STAGE_SNAP_ANCHORS = [33.3, 50, 66.7] as const;

type CornerKey = 'tl' | 'tr' | 'bl' | 'br';
type RectEdgeKey = 'left' | 'right' | 'top' | 'bottom';

interface SnapGuides {
  x: number | null;
  y: number | null;
}

function snapCoordinate(
  raw: number,
  targets: number[],
  bypass: boolean
): { value: number; guide: number | null } {
  if (bypass) return { value: raw, guide: null };
  let bestTarget: number | null = null;
  let bestDist = SNAP_THRESHOLD_PCT;
  for (const t of targets) {
    const d = Math.abs(raw - t);
    if (d <= bestDist) {
      bestDist = d;
      bestTarget = t;
    }
  }
  if (bestTarget === null) return { value: raw, guide: null };
  return { value: Number(bestTarget.toFixed(1)), guide: bestTarget };
}

function estimateLayerHalfSize(layer: CutsceneStageLayer): { hw: number; hh: number } {
  const w = Math.max(4, (layer.kind === 'character' ? 18 : 16) * (layer.scale ?? 1));
  const h = Math.max(6, (layer.kind === 'character' ? 48 : 30) * (layer.scale ?? 1));
  return { hw: w / 2, hh: h / 2 };
}

export const CutsceneStageZone: React.FC<CutsceneStageZoneProps> = ({
  draft,
  selectedBeat,
  selectedBeatIdx,
  characters,
  isPlayingPreview,
  autoPlay,
  onToggleAutoPlay,
  revealedCount,
  previewTypingDone,
  previewShaking,
  selectedStageItem,
  multiSelectedItems,
  onSelectStageItem,
  onToggleMultiSelect,
  onMoveSelectedItems,
  onPreviewAdvance,
  onStopPreview,
  onOpenDialogueWriter,
  onAddBeat,
  onSpawnAssetLayer,
  onOpenMediaPickerForStage,
  onAddBubble,
  onUpdateLayer,
  onDuplicateLayer,
  onDeleteLayer,
  onMoveLayerZ,
  onUpdateBubble,
  onDeleteBubble,
  onUpdateBottomDeck,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const justInteractedRef = useRef<boolean>(false);

  const audioMuted = useSettingsStore((s) => s.audioMuted);
  const setSetting = useSettingsStore((s) => s.setSetting);

  const [dragOverStage, setDragOverStage] = useState<boolean>(false);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: 960, h: 540 });
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [spaceHeld, setSpaceHeld] = useState<boolean>(false);
  const [isPanning, setIsPanning] = useState<boolean>(false);

  // Framing overlays & live snap guides
  const [showRuleOfThirds, setShowRuleOfThirds] = useState<boolean>(false);
  const [showSafeMargins, setShowSafeMargins] = useState<boolean>(false);
  const [activeSnapGuides, setActiveSnapGuides] = useState<SnapGuides>({ x: null, y: null });

  // Deck hover state so the docked/freeform bar surfaces smoothly on hover too
  const [deckHovered, setDeckHovered] = useState<boolean>(false);

  // Inline double-click text editing state
  const [inlineEdit, setInlineEdit] = useState<
    | { kind: 'bubble'; id: string; value: string }
    | { kind: 'deck'; value: string }
    | null
  >(null);

  // Measured rendered box (%) of the currently selected bubble so handles hug real dimensions
  const [measuredBubbleBox, setMeasuredBubbleBox] = useState<{
    id: string;
    wPct: number;
    hPct: number;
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

  const [liveDeckPreview, setLiveDeckPreview] = useState<{
    beatIdx: number;
    deck: CutsceneBottomDeck;
  } | null>(null);

  const [liveMultiDelta, setLiveMultiDelta] = useState<{
    beatIdx: number;
    entries: StageSelectionEntry[];
    dx: number;
    dy: number;
    pinTail: boolean;
  } | null>(null);

  const charByKey = useMemo(() => {
    const map = new Map<string, NarrativeCharacter>();
    for (const c of characters) {
      map.set(String(c.id), c);
      if (c.slug) map.set(c.slug.toLowerCase(), c);
    }
    return map;
  }, [characters]);

  // Cancel inline editing when beat changes or preview starts
  useEffect(() => {
    setInlineEdit(null);
  }, [selectedBeatIdx, isPlayingPreview]);

  // Collect snap candidate lines from stage anchors + sibling layers/bubbles
  const getSnapTargets = useCallback(
    (excludeKind: 'layer' | 'bubble' | 'deck', excludeId?: string) => {
      const xTargets: number[] = [...STAGE_SNAP_ANCHORS];
      const yTargets: number[] = [...STAGE_SNAP_ANCHORS];
      if (showSafeMargins || excludeKind === 'deck') {
        xTargets.push(5, 95);
        yTargets.push(5, 95);
      }
      if (selectedBeat?.layers) {
        for (const l of selectedBeat.layers) {
          if (l.hidden) continue;
          if (excludeKind === 'layer' && l.id === excludeId) continue;
          const { hw, hh } = estimateLayerHalfSize(l);
          xTargets.push(l.x, l.x - hw, l.x + hw);
          yTargets.push(l.y, l.y - hh, l.y + hh);
        }
      }
      if (selectedBeat?.bubbles) {
        for (const b of selectedBeat.bubbles) {
          if (excludeKind === 'bubble' && b.id === excludeId) continue;
          xTargets.push(b.x);
          yTargets.push(b.y);
        }
      }
      return { xTargets, yTargets };
    },
    [selectedBeat?.layers, selectedBeat?.bubbles, showSafeMargins]
  );

  const commitInlineEdit = useCallback(
    (override?: typeof inlineEdit) => {
      const current = override ?? inlineEdit;
      if (!current || !selectedBeat) {
        setInlineEdit(null);
        return;
      }
      if (current.kind === 'bubble') {
        const existing = selectedBeat.bubbles?.find((b) => b.id === current.id);
        if (existing && existing.text !== current.value) {
          onUpdateBubble(selectedBeatIdx, current.id, { text: current.value });
        }
      } else if (current.kind === 'deck') {
        const deck = selectedBeat.bottom_deck;
        if (deck && deck.mode !== 'hidden' && (deck.body ?? '') !== current.value) {
          onUpdateBottomDeck(selectedBeatIdx, { ...deck, body: current.value });
        }
      }
      setInlineEdit(null);
    },
    [inlineEdit, selectedBeat, selectedBeatIdx, onUpdateBubble, onUpdateBottomDeck]
  );

  const markInteracted = useCallback(() => {
    justInteractedRef.current = true;
    window.requestAnimationFrame(() => {
      justInteractedRef.current = false;
    });
  }, []);

  // Measure available canvas viewport so 100% zoom cleanly fills the workspace at 16:9
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const sync = () => {
      setViewportSize({
        w: Math.max(320, el.clientWidth),
        h: Math.max(180, el.clientHeight),
      });
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Reset zoom & pan to crisp Fit during live playback preview
  useEffect(() => {
    if (isPlayingPreview) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    }
  }, [isPlayingPreview]);

  // Track Spacebar for Space+Drag canvas panning (only outside form inputs)
  useEffect(() => {
    if (isPlayingPreview) {
      setSpaceHeld(false);
      return;
    }
    const isTypingTarget = (target: EventTarget | null) =>
      target instanceof HTMLElement &&
      target.closest('input, textarea, select, [contenteditable="true"]') !== null;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat && !isTypingTarget(e.target)) {
        setSpaceHeld(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceHeld(false);
    };
    const onBlur = () => setSpaceHeld(false);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [isPlayingPreview]);

  // Compute natural fit 16:9 dimensions inside viewport
  const fitDims = useMemo(() => {
    const padX = isPlayingPreview ? 8 : 28;
    const padY = isPlayingPreview ? 8 : 28;
    const availW = Math.max(240, viewportSize.w - padX);
    const availH = Math.max(135, viewportSize.h - padY);
    if (availW / availH >= 16 / 9) {
      const h = availH;
      return { w: Math.round((h * 16) / 9), h: Math.round(h) };
    }
    const w = availW;
    return { w: Math.round(w), h: Math.round((w * 9) / 16) };
  }, [viewportSize.w, viewportSize.h, isPlayingPreview]);

  const resetView = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const zoomAtPoint = useCallback(
    (nextZoomRaw: number, clientX?: number, clientY?: number) => {
      const nextZoom = clampZoom(nextZoomRaw);
      const vp = viewportRef.current;
      if (!vp || clientX === undefined || clientY === undefined) {
        setZoom((prevZoom) => {
          const ratio = nextZoom / prevZoom;
          setPan((p) => ({ x: p.x * ratio, y: p.y * ratio }));
          return nextZoom;
        });
        return;
      }

      const rect = vp.getBoundingClientRect();
      const cx = clientX - (rect.left + rect.width / 2);
      const cy = clientY - (rect.top + rect.height / 2);

      setZoom((prevZoom) => {
        if (Math.abs(nextZoom - prevZoom) < 0.0005) return prevZoom;
        const ratio = nextZoom / prevZoom;
        setPan((prevPan) => ({
          x: cx - (cx - prevPan.x) * ratio,
          y: cy - (cy - prevPan.y) * ratio,
        }));
        return nextZoom;
      });
    },
    []
  );

  // Viewport wheel: zoom-to-cursor (10% - 800%)
  const handleViewportWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (isPlayingPreview) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      zoomAtPoint(zoom * factor, e.clientX, e.clientY);
    },
    [isPlayingPreview, zoom, zoomAtPoint]
  );

  // Start canvas pan (middle click, Space+left click, or left click on outer matte)
  const startPanDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      const startX = e.clientX;
      const startY = e.clientY;
      const originPanX = pan.x;
      const originPanY = pan.y;
      let moved = false;
      setIsPanning(true);

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!moved && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) {
          moved = true;
        }
        setPan({ x: originPanX + dx, y: originPanY + dy });
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        setIsPanning(false);
        if (moved) markInteracted();
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [pan.x, pan.y, markInteracted]
  );

  const handleViewportPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (isPlayingPreview) return;
      // Middle-mouse drag OR Space+Left drag anywhere in viewport
      if (e.button === 1 || (e.button === 0 && spaceHeld)) {
        startPanDrag(e);
        return;
      }
      // Left-drag on empty outer canvas matte outside the 16:9 stage
      if (e.button === 0 && e.target === e.currentTarget) {
        startPanDrag(e);
      }
    },
    [isPlayingPreview, spaceHeld, startPanDrag]
  );

  // Start synchronized multi-item group drag when dragging an item in a >1 multi-selection
  const startMultiDrag = useCallback(
    (entries: StageSelectionEntry[], e: React.PointerEvent<HTMLDivElement>) => {
      if (!stageBoxRef.current) return;
      const rect = stageBoxRef.current.getBoundingClientRect();
      const startClientX = e.clientX;
      const startClientY = e.clientY;
      let latestDx = 0;
      let latestDy = 0;
      let latestPinTail = false;
      let moved = false;

      const onMove = (ev: PointerEvent) => {
        const dxPct = Number(
          (((ev.clientX - startClientX) / Math.max(1, rect.width)) * 100).toFixed(1)
        );
        const dyPct = Number(
          (((ev.clientY - startClientY) / Math.max(1, rect.height)) * 100).toFixed(1)
        );
        if (
          !moved &&
          Math.abs(ev.clientX - startClientX) < 2 &&
          Math.abs(ev.clientY - startClientY) < 2
        ) {
          return;
        }
        moved = true;
        latestDx = dxPct;
        latestDy = dyPct;
        latestPinTail = ev.altKey;
        setLiveMultiDelta({
          beatIdx: selectedBeatIdx,
          entries,
          dx: dxPct,
          dy: dyPct,
          pinTail: ev.altKey,
        });
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        setLiveMultiDelta(null);
        markInteracted();
        if (moved && (latestDx !== 0 || latestDy !== 0)) {
          onMoveSelectedItems(selectedBeatIdx, entries, latestDx, latestDy, latestPinTail);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [selectedBeatIdx, markInteracted, onMoveSelectedItems]
  );

  // Direct Manipulation (Studio Layers): Drag to move; Shift+Click toggles multi-select
  const handleLayerPointerDown = useCallback(
    (layer: CutsceneStageLayer, e: React.PointerEvent<HTMLDivElement>) => {
      if (spaceHeld || e.button === 1) {
        startPanDrag(e);
        return;
      }
      if (e.button !== 0 || layer.locked || !stageBoxRef.current) return;
      e.preventDefault();
      e.stopPropagation();

      if (e.shiftKey) {
        onToggleMultiSelect({ kind: 'layer', id: layer.id });
        markInteracted();
        return;
      }

      const inMulti =
        multiSelectedItems.length > 1 &&
        multiSelectedItems.some((m) => m.kind === 'layer' && m.id === layer.id);
      if (inMulti) {
        startMultiDrag(multiSelectedItems, e);
        return;
      }

      onSelectStageItem({ kind: 'layer', id: layer.id });

      const rect = stageBoxRef.current.getBoundingClientRect();
      const startClientX = e.clientX;
      const startClientY = e.clientY;
      const startX = layer.x;
      const startY = layer.y;
      const { xTargets, yTargets } = getSnapTargets('layer', layer.id);
      let latestPatch: Partial<CutsceneStageLayer> | null = null;

      const onMove = (ev: PointerEvent) => {
        const dxPct = ((ev.clientX - startClientX) / Math.max(1, rect.width)) * 100;
        const dyPct = ((ev.clientY - startClientY) / Math.max(1, rect.height)) * 100;
        if (
          !latestPatch &&
          Math.abs(ev.clientX - startClientX) < 2 &&
          Math.abs(ev.clientY - startClientY) < 2
        ) {
          return;
        }
        const rawX = clampPct(startX + dxPct, -50, 150);
        const rawY = clampPct(startY + dyPct, -50, 150);
        const sx = snapCoordinate(rawX, xTargets, ev.altKey);
        const sy = snapCoordinate(rawY, yTargets, ev.altKey);
        setActiveSnapGuides({ x: sx.guide, y: sy.guide });
        latestPatch = {
          x: sx.value,
          y: sy.value,
        };
        setLiveLayerPreview({ beatIdx: selectedBeatIdx, layerId: layer.id, patch: latestPatch });
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        setLiveLayerPreview(null);
        setActiveSnapGuides({ x: null, y: null });
        markInteracted();
        if (latestPatch) {
          onUpdateLayer(selectedBeatIdx, layer.id, latestPatch);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [
      spaceHeld,
      startPanDrag,
      selectedBeatIdx,
      onSelectStageItem,
      onUpdateLayer,
      markInteracted,
      getSnapTargets,
      multiSelectedItems,
      onToggleMultiSelect,
      startMultiDrag,
    ]
  );

  // Direct Manipulation (Studio Layers): Wheel scales layer; Ctrl/Cmd+Wheel zooms canvas
  const handleLayerWheel = useCallback(
    (layer: CutsceneStageLayer, e: React.WheelEvent<HTMLDivElement>) => {
      if (e.ctrlKey || e.metaKey) {
        // Allow Ctrl/Cmd+Wheel to bubble to viewport zoom
        return;
      }
      if (layer.locked) return;
      e.preventDefault();
      e.stopPropagation();
      const factor = e.deltaY < 0 ? 1.07 : 1 / 1.07;
      const nextScale = clampLayerScale((layer.scale ?? 1) * factor);
      if (nextScale !== layer.scale) {
        onUpdateLayer(selectedBeatIdx, layer.id, { scale: nextScale });
      }
    },
    [selectedBeatIdx, onUpdateLayer]
  );

  // Corner handle: Scale selected layer (0.05x - 12.0x)
  const handleLayerScalePointerDown = useCallback(
    (layer: CutsceneStageLayer, e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0 || !stageBoxRef.current) return;
      e.preventDefault();
      e.stopPropagation();

      const rect = stageBoxRef.current.getBoundingClientRect();
      const centerX = rect.left + (layer.x / 100) * rect.width;
      const centerY = rect.top + (layer.y / 100) * rect.height;
      const startDist = Math.max(12, Math.hypot(e.clientX - centerX, e.clientY - centerY));
      const startScale = layer.scale ?? 1;
      let latestScale = startScale;
      let moved = false;

      const onMove = (ev: PointerEvent) => {
        const curDist = Math.max(6, Math.hypot(ev.clientX - centerX, ev.clientY - centerY));
        latestScale = clampLayerScale(startScale * (curDist / startDist));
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
        markInteracted();
        if (moved) {
          onUpdateLayer(selectedBeatIdx, layer.id, { scale: latestScale });
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [selectedBeatIdx, onUpdateLayer, markInteracted]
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
        deg = ev.shiftKey ? Math.round(deg / 15) * 15 : Math.round(deg);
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
        markInteracted();
        if (moved) {
          onUpdateLayer(selectedBeatIdx, layer.id, { rotation: latestRot });
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [selectedBeatIdx, onUpdateLayer, markInteracted]
  );

  // Direct Manipulation (Bubbles): Drag bubble body (+ tail delta unless Alt held); Shift+Click multi-selects
  const handleBubblePointerDown = useCallback(
    (bubble: CutsceneSpeechBubble, e: React.PointerEvent<HTMLDivElement>) => {
      if (spaceHeld || e.button === 1) {
        startPanDrag(e);
        return;
      }
      if (e.button !== 0 || !stageBoxRef.current) return;
      e.preventDefault();
      e.stopPropagation();

      if (e.shiftKey) {
        onToggleMultiSelect({ kind: 'bubble', id: bubble.id });
        markInteracted();
        return;
      }

      const inMulti =
        multiSelectedItems.length > 1 &&
        multiSelectedItems.some((m) => m.kind === 'bubble' && m.id === bubble.id);
      if (inMulti) {
        startMultiDrag(multiSelectedItems, e);
        return;
      }

      onSelectStageItem({ kind: 'bubble', id: bubble.id });

      const rect = stageBoxRef.current.getBoundingClientRect();
      const startClientX = e.clientX;
      const startClientY = e.clientY;
      const startX = bubble.x;
      const startY = bubble.y;
      const startTipX = bubble.tail?.tip_x ?? bubble.x;
      const startTipY = bubble.tail?.tip_y ?? Math.min(95, bubble.y + 16);
      const { xTargets, yTargets } = getSnapTargets('bubble', bubble.id);
      let latestPatch: Partial<CutsceneSpeechBubble> | null = null;

      const onMove = (ev: PointerEvent) => {
        const dxPct = ((ev.clientX - startClientX) / Math.max(1, rect.width)) * 100;
        const dyPct = ((ev.clientY - startClientY) / Math.max(1, rect.height)) * 100;
        if (
          !latestPatch &&
          Math.abs(ev.clientX - startClientX) < 2 &&
          Math.abs(ev.clientY - startClientY) < 2
        ) {
          return;
        }
        const rawX = clampPct(startX + dxPct, 4, 96);
        const rawY = clampPct(startY + dyPct, 4, 96);
        const sx = snapCoordinate(rawX, xTargets, ev.altKey);
        const sy = snapCoordinate(rawY, yTargets, ev.altKey);
        setActiveSnapGuides({ x: sx.guide, y: sy.guide });
        const nextX = sx.value;
        const nextY = sy.value;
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
        setActiveSnapGuides({ x: null, y: null });
        markInteracted();
        if (latestPatch) {
          onUpdateBubble(selectedBeatIdx, bubble.id, latestPatch);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [
      spaceHeld,
      startPanDrag,
      selectedBeatIdx,
      onSelectStageItem,
      onUpdateBubble,
      markInteracted,
      getSnapTargets,
      multiSelectedItems,
      onToggleMultiSelect,
      startMultiDrag,
    ]
  );

  // Bubble left/right edge handle: Resize max_width (wraps text without scaling font_scale)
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
        latestWidth = Math.round(Math.max(12, Math.min(80, halfPct * 2)));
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
        markInteracted();
        if (moved) {
          onUpdateBubble(selectedBeatIdx, bubble.id, { max_width: latestWidth });
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [selectedBeatIdx, onUpdateBubble, markInteracted]
  );

  // Bubble bottom edge handle: Resize min_height (adjusts box height without scaling font_scale)
  const handleBubbleHeightPointerDown = useCallback(
    (bubble: CutsceneSpeechBubble, e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0 || !stageBoxRef.current) return;
      e.preventDefault();
      e.stopPropagation();

      const rect = stageBoxRef.current.getBoundingClientRect();
      const centerY = rect.top + (bubble.y / 100) * rect.height;
      let latestMinH = bubble.min_height ?? 0;
      let moved = false;

      const onMove = (ev: PointerEvent) => {
        const halfPct = Math.max(0, ((ev.clientY - centerY) / Math.max(1, rect.height)) * 100);
        latestMinH = Math.round(Math.max(0, Math.min(65, halfPct * 2)));
        moved = true;
        setLiveBubblePreview({
          beatIdx: selectedBeatIdx,
          bubbleId: bubble.id,
          patch: { min_height: latestMinH > 0 ? latestMinH : undefined },
        });
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        setLiveBubblePreview(null);
        markInteracted();
        if (moved) {
          onUpdateBubble(selectedBeatIdx, bubble.id, {
            min_height: latestMinH > 0 ? latestMinH : undefined,
          });
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [selectedBeatIdx, onUpdateBubble, markInteracted]
  );

  // Bubble 4-corner handles: Proportionally scale font_scale + box dimensions
  const handleBubbleCornerScalePointerDown = useCallback(
    (bubble: CutsceneSpeechBubble, e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0 || !stageBoxRef.current) return;
      e.preventDefault();
      e.stopPropagation();

      const rect = stageBoxRef.current.getBoundingClientRect();
      const centerX = rect.left + (bubble.x / 100) * rect.width;
      const centerY = rect.top + (bubble.y / 100) * rect.height;
      const startDist = Math.max(12, Math.hypot(e.clientX - centerX, e.clientY - centerY));
      const startFontScale = bubble.font_scale ?? 1;
      const startMaxW = bubble.max_width || 28;
      const startMinH = bubble.min_height ?? 0;
      let latestPatch: Partial<CutsceneSpeechBubble> | null = null;

      const onMove = (ev: PointerEvent) => {
        const curDist = Math.max(6, Math.hypot(ev.clientX - centerX, ev.clientY - centerY));
        const ratio = curDist / startDist;
        const nextFontScale = clampFontScale(startFontScale * ratio);
        const appliedRatio = nextFontScale / startFontScale;
        const nextMaxW = Math.round(Math.max(12, Math.min(80, startMaxW * appliedRatio)));
        const nextMinH =
          startMinH > 0 ? Math.round(Math.max(4, Math.min(65, startMinH * appliedRatio))) : undefined;
        latestPatch = {
          font_scale: nextFontScale,
          max_width: nextMaxW,
          ...(startMinH > 0 ? { min_height: nextMinH } : {}),
        };
        setLiveBubblePreview({
          beatIdx: selectedBeatIdx,
          bubbleId: bubble.id,
          patch: latestPatch,
        });
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        setLiveBubblePreview(null);
        markInteracted();
        if (latestPatch) {
          onUpdateBubble(selectedBeatIdx, bubble.id, latestPatch);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [selectedBeatIdx, onUpdateBubble, markInteracted]
  );

  // Freeform Bottom Deck: Drag rect position with Smart Snap Guides
  const handleDeckPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (spaceHeld || e.button === 1) {
        startPanDrag(e);
        return;
      }
      if (e.button !== 0 || !stageBoxRef.current || !selectedBeat?.bottom_deck) return;
      const deck = selectedBeat.bottom_deck;
      if (deck.mode === 'hidden') return;
      e.preventDefault();
      e.stopPropagation();
      onSelectStageItem({ kind: 'deck' });
      if (!deck.freeform) return;

      const stageRect = stageBoxRef.current.getBoundingClientRect();
      const startRect: CutsceneBottomDeckRect = deck.rect ?? { ...DEFAULT_FREEFORM_DECK_RECT };
      const startClientX = e.clientX;
      const startClientY = e.clientY;
      const { xTargets, yTargets } = getSnapTargets('deck');
      let latestDeck: CutsceneBottomDeck | null = null;

      const onMove = (ev: PointerEvent) => {
        const dxPct = ((ev.clientX - startClientX) / Math.max(1, stageRect.width)) * 100;
        const dyPct = ((ev.clientY - startClientY) / Math.max(1, stageRect.height)) * 100;
        if (
          !latestDeck &&
          Math.abs(ev.clientX - startClientX) < 2 &&
          Math.abs(ev.clientY - startClientY) < 2
        ) {
          return;
        }
        const rawX = clampPct(startRect.x + dxPct, -10, 96);
        const rawY = clampPct(startRect.y + dyPct, -10, 96);
        const centerXSnap = snapCoordinate(rawX + startRect.width / 2, xTargets, ev.altKey);
        const leftSnap = snapCoordinate(rawX, xTargets, ev.altKey);
        const rightSnap = snapCoordinate(rawX + startRect.width, xTargets, ev.altKey);
        let finalX = rawX;
        let guideX: number | null = null;
        if (centerXSnap.guide !== null) {
          finalX = Number((centerXSnap.value - startRect.width / 2).toFixed(1));
          guideX = centerXSnap.guide;
        } else if (leftSnap.guide !== null) {
          finalX = leftSnap.value;
          guideX = leftSnap.guide;
        } else if (rightSnap.guide !== null) {
          finalX = Number((rightSnap.value - startRect.width).toFixed(1));
          guideX = rightSnap.guide;
        }

        const centerYSnap = snapCoordinate(rawY + startRect.height / 2, yTargets, ev.altKey);
        const topSnap = snapCoordinate(rawY, yTargets, ev.altKey);
        const bottomSnap = snapCoordinate(rawY + startRect.height, yTargets, ev.altKey);
        let finalY = rawY;
        let guideY: number | null = null;
        if (centerYSnap.guide !== null) {
          finalY = Number((centerYSnap.value - startRect.height / 2).toFixed(1));
          guideY = centerYSnap.guide;
        } else if (topSnap.guide !== null) {
          finalY = topSnap.value;
          guideY = topSnap.guide;
        } else if (bottomSnap.guide !== null) {
          finalY = Number((bottomSnap.value - startRect.height).toFixed(1));
          guideY = bottomSnap.guide;
        }

        setActiveSnapGuides({ x: guideX, y: guideY });
        latestDeck = {
          ...deck,
          freeform: true,
          rect: { ...startRect, x: finalX, y: finalY },
        };
        setLiveDeckPreview({ beatIdx: selectedBeatIdx, deck: latestDeck });
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        setLiveDeckPreview(null);
        setActiveSnapGuides({ x: null, y: null });
        markInteracted();
        if (latestDeck) {
          onUpdateBottomDeck(selectedBeatIdx, latestDeck);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [
      spaceHeld,
      startPanDrag,
      selectedBeat?.bottom_deck,
      selectedBeatIdx,
      onSelectStageItem,
      onUpdateBottomDeck,
      markInteracted,
      getSnapTargets,
    ]
  );

  // Freeform Bottom Deck edge handles: resize rect bounds without scaling font_scale
  const handleDeckEdgePointerDown = useCallback(
    (
      deck: CutsceneBottomDeck,
      edge: RectEdgeKey,
      e: React.PointerEvent<HTMLButtonElement>
    ) => {
      if (e.button !== 0 || !stageBoxRef.current) return;
      e.preventDefault();
      e.stopPropagation();

      const stageRect = stageBoxRef.current.getBoundingClientRect();
      const startRect: CutsceneBottomDeckRect = deck.rect ?? { ...DEFAULT_FREEFORM_DECK_RECT };
      const startClientX = e.clientX;
      const startClientY = e.clientY;
      let latestDeck: CutsceneBottomDeck | null = null;

      const onMove = (ev: PointerEvent) => {
        const dxPct = ((ev.clientX - startClientX) / Math.max(1, stageRect.width)) * 100;
        const dyPct = ((ev.clientY - startClientY) / Math.max(1, stageRect.height)) * 100;
        let { x, y, width, height } = startRect;
        if (edge === 'right') {
          width = clampPct(startRect.width + dxPct, 16, 98);
        } else if (edge === 'left') {
          const rightEdge = startRect.x + startRect.width;
          x = clampPct(startRect.x + dxPct, -10, rightEdge - 16);
          width = Number((rightEdge - x).toFixed(1));
        } else if (edge === 'bottom') {
          height = clampPct(startRect.height + dyPct, 8, 85);
        } else if (edge === 'top') {
          const bottomEdge = startRect.y + startRect.height;
          y = clampPct(startRect.y + dyPct, -10, bottomEdge - 8);
          height = Number((bottomEdge - y).toFixed(1));
        }
        latestDeck = { ...deck, freeform: true, rect: { x, y, width, height } };
        setLiveDeckPreview({ beatIdx: selectedBeatIdx, deck: latestDeck });
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        setLiveDeckPreview(null);
        markInteracted();
        if (latestDeck) {
          onUpdateBottomDeck(selectedBeatIdx, latestDeck);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [selectedBeatIdx, onUpdateBottomDeck, markInteracted]
  );

  // Freeform Bottom Deck 4-corner handles: proportionally scale font_scale + rect dimensions
  const handleDeckCornerScalePointerDown = useCallback(
    (
      deck: CutsceneBottomDeck,
      corner: CornerKey,
      e: React.PointerEvent<HTMLButtonElement>
    ) => {
      if (e.button !== 0 || !stageBoxRef.current) return;
      e.preventDefault();
      e.stopPropagation();

      const stageRect = stageBoxRef.current.getBoundingClientRect();
      const startRect: CutsceneBottomDeckRect = deck.rect ?? { ...DEFAULT_FREEFORM_DECK_RECT };
      const startFontScale = deck.font_scale ?? 1;

      const anchorXPct =
        corner === 'tl' || corner === 'bl' ? startRect.x + startRect.width : startRect.x;
      const anchorYPct =
        corner === 'tl' || corner === 'tr' ? startRect.y + startRect.height : startRect.y;
      const anchorPxX = stageRect.left + (anchorXPct / 100) * stageRect.width;
      const anchorPxY = stageRect.top + (anchorYPct / 100) * stageRect.height;
      const startDist = Math.max(16, Math.hypot(e.clientX - anchorPxX, e.clientY - anchorPxY));
      let latestDeck: CutsceneBottomDeck | null = null;

      const onMove = (ev: PointerEvent) => {
        const curDist = Math.max(10, Math.hypot(ev.clientX - anchorPxX, ev.clientY - anchorPxY));
        const rawRatio = curDist / startDist;
        const nextFontScale = clampFontScale(startFontScale * rawRatio);
        const appliedRatio = nextFontScale / startFontScale;
        const nextW = clampPct(startRect.width * appliedRatio, 16, 98);
        const nextH = clampPct(startRect.height * appliedRatio, 8, 85);
        const nextX =
          corner === 'tl' || corner === 'bl'
            ? Number((anchorXPct - nextW).toFixed(1))
            : startRect.x;
        const nextY =
          corner === 'tl' || corner === 'tr'
            ? Number((anchorYPct - nextH).toFixed(1))
            : startRect.y;

        latestDeck = {
          ...deck,
          freeform: true,
          font_scale: nextFontScale,
          rect: { x: nextX, y: nextY, width: nextW, height: nextH },
        };
        setLiveDeckPreview({ beatIdx: selectedBeatIdx, deck: latestDeck });
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        setLiveDeckPreview(null);
        markInteracted();
        if (latestDeck) {
          onUpdateBottomDeck(selectedBeatIdx, latestDeck);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [selectedBeatIdx, onUpdateBottomDeck, markInteracted]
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
        markInteracted();
        if (moved) {
          onUpdateBubble(selectedBeatIdx, bubble.id, { tail: latestTail });
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [selectedBeatIdx, onUpdateBubble, markInteracted]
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
    const xPct = clampPct(((e.clientX - rect.left) / Math.max(1, rect.width)) * 100, 4, 96);
    const yPct = clampPct(((e.clientY - rect.top) / Math.max(1, rect.height)) * 100, 4, 96);
    onSpawnAssetLayer(payload, xPct, yPct);
  };

  // Apply live drag preview layers / bubbles to rendered stage beat
  const stageBeat = useMemo<CutsceneBeat | null>(() => {
    if (!selectedBeat) return null;
    let next: CutsceneBeat = selectedBeat;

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

    if (liveDeckPreview && liveDeckPreview.beatIdx === selectedBeatIdx) {
      next = {
        ...next,
        bottom_deck: liveDeckPreview.deck,
      };
    }

    if (liveMultiDelta && liveMultiDelta.beatIdx === selectedBeatIdx) {
      const layerIds = new Set(
        liveMultiDelta.entries.filter((e) => e.kind === 'layer').map((e) => e.id)
      );
      const bubbleIds = new Set(
        liveMultiDelta.entries.filter((e) => e.kind === 'bubble').map((e) => e.id)
      );
      next = {
        ...next,
        layers: next.layers?.map((l) =>
          layerIds.has(l.id) && !l.locked
            ? {
                ...l,
                x: clampPct(l.x + liveMultiDelta.dx, -50, 150),
                y: clampPct(l.y + liveMultiDelta.dy, -50, 150),
              }
            : l
        ),
        bubbles: next.bubbles?.map((b) => {
          if (!bubbleIds.has(b.id)) return b;
          const nx = clampPct(b.x + liveMultiDelta.dx, 4, 96);
          const ny = clampPct(b.y + liveMultiDelta.dy, 4, 96);
          const adx = nx - b.x;
          const ady = ny - b.y;
          return {
            ...b,
            x: nx,
            y: ny,
            tail: b.tail
              ? {
                  ...b.tail,
                  tip_x: liveMultiDelta.pinTail
                    ? b.tail.tip_x
                    : clampPct(b.tail.tip_x + adx, 2, 98),
                  tip_y: liveMultiDelta.pinTail
                    ? b.tail.tip_y
                    : clampPct(b.tail.tip_y + ady, 2, 98),
                }
              : b.tail,
          };
        }),
      };
    }

    return next;
  }, [
    selectedBeat,
    selectedBeatIdx,
    liveLayerPreview,
    liveBubblePreview,
    liveDeckPreview,
    liveMultiDelta,
  ]);

  const selectedLayer = useMemo<CutsceneStageLayer | null>(() => {
    if (!stageBeat?.layers || selectedStageItem?.kind !== 'layer') return null;
    return stageBeat.layers.find((l) => l.id === selectedStageItem.id) ?? null;
  }, [stageBeat?.layers, selectedStageItem]);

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

  const selectedBubble = useMemo<CutsceneSpeechBubble | null>(() => {
    if (!stageBeat?.bubbles || selectedStageItem?.kind !== 'bubble') return null;
    return stageBeat.bubbles.find((b) => b.id === selectedStageItem.id) ?? null;
  }, [stageBeat?.bubbles, selectedStageItem]);

  // Measure the selected bubble's exact unscaled % bounding box so 4-corner & edge handles stay tight
  useLayoutEffect(() => {
    if (!selectedBubble || !stageBoxRef.current || isPlayingPreview) {
      setMeasuredBubbleBox(null);
      return;
    }
    const stageEl = stageBoxRef.current;
    const bubbleEl = stageEl.querySelector<HTMLElement>(
      `[data-bubble-id="${CSS.escape(selectedBubble.id)}"]`
    );
    if (!bubbleEl || stageEl.offsetWidth <= 0 || stageEl.offsetHeight <= 0) {
      setMeasuredBubbleBox(null);
      return;
    }
    const wPct = Math.max(8, (bubbleEl.offsetWidth / stageEl.offsetWidth) * 100);
    const hPct = Math.max(6, (bubbleEl.offsetHeight / stageEl.offsetHeight) * 100);
    setMeasuredBubbleBox({ id: selectedBubble.id, wPct, hPct });
  }, [
    selectedBubble?.id,
    selectedBubble?.text,
    selectedBubble?.speaker_label,
    selectedBubble?.max_width,
    selectedBubble?.min_height,
    selectedBubble?.font_scale,
    selectedBubble?.style,
    fitDims.w,
    fitDims.h,
    isPlayingPreview,
  ]);

  const handleBubbleDoubleClick = useCallback(
    (bubble: CutsceneSpeechBubble) => {
      if (isPlayingPreview) return;
      onSelectStageItem({ kind: 'bubble', id: bubble.id });
      setInlineEdit({ kind: 'bubble', id: bubble.id, value: bubble.text });
    },
    [isPlayingPreview, onSelectStageItem]
  );

  const handleDeckDoubleClick = useCallback(() => {
    if (isPlayingPreview || !selectedBeat?.bottom_deck) return;
    if (selectedBeat.bottom_deck.mode === 'hidden') return;
    onSelectStageItem({ kind: 'deck' });
    setInlineEdit({ kind: 'deck', value: selectedBeat.bottom_deck.body ?? '' });
  }, [isPlayingPreview, selectedBeat?.bottom_deck, onSelectStageItem]);

  // Inverse scale so handles & floating toolbars keep a crisp constant screen size across 10%-800% zoom
  const invZoom = 1 / Math.max(0.1, zoom);

  const renderAuthoringOverlay = () => {
    if (isPlayingPreview || !stageBeat) return null;

    const layerBoxW = selectedLayer
      ? Math.max(4, (selectedLayer.kind === 'character' ? 18 : 16) * (selectedLayer.scale ?? 1))
      : 0;
    const layerBoxH = selectedLayer
      ? Math.max(6, (selectedLayer.kind === 'character' ? 48 : 30) * (selectedLayer.scale ?? 1))
      : 0;

    const bubbleBoxW =
      selectedBubble && measuredBubbleBox?.id === selectedBubble.id
        ? measuredBubbleBox.wPct
        : selectedBubble?.max_width || 28;
    const bubbleBoxH =
      selectedBubble && measuredBubbleBox?.id === selectedBubble.id
        ? measuredBubbleBox.hPct
        : Math.max(10, selectedBubble?.min_height || 12);

    const activeDeck =
      stageBeat.bottom_deck && stageBeat.bottom_deck.mode !== 'hidden'
        ? stageBeat.bottom_deck
        : null;
    const isDeckSelected = selectedStageItem?.kind === 'deck' && Boolean(activeDeck);
    const activeDeckRect: CutsceneBottomDeckRect = activeDeck?.freeform
      ? activeDeck.rect ?? DEFAULT_FREEFORM_DECK_RECT
      : { x: 4, y: 74, width: 92, height: 22 };

    const editingBubbleObj =
      inlineEdit?.kind === 'bubble'
        ? stageBeat.bubbles?.find((b) => b.id === inlineEdit.id) ?? null
        : null;

    const handleLineWidth = Math.max(1, 1.5 * invZoom);

    return (
      <div className="pointer-events-none absolute inset-0 z-[260] overflow-visible">
        {/* Framing Overlays: Rule of Thirds & 5% Title-Safe Margins */}
        {showRuleOfThirds && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <div
              style={{ left: '33.333%', width: `${Math.max(1, invZoom)}px` }}
              className="absolute inset-y-0 bg-cyan-300/35"
            />
            <div
              style={{ left: '66.667%', width: `${Math.max(1, invZoom)}px` }}
              className="absolute inset-y-0 bg-cyan-300/35"
            />
            <div
              style={{ top: '33.333%', height: `${Math.max(1, invZoom)}px` }}
              className="absolute inset-x-0 bg-cyan-300/35"
            />
            <div
              style={{ top: '66.667%', height: `${Math.max(1, invZoom)}px` }}
              className="absolute inset-x-0 bg-cyan-300/35"
            />
          </div>
        )}

        {showSafeMargins && (
          <div
            style={{
              left: '5%',
              right: '5%',
              top: '5%',
              bottom: '5%',
              borderWidth: `${Math.max(1, invZoom)}px`,
            }}
            className="pointer-events-none absolute border-dashed border-amber-300/45"
          >
            <span
              style={{
                transform: `scale(${invZoom})`,
                transformOrigin: 'top left',
              }}
              className="absolute top-1 left-1 px-1 bg-[#050811]/80 font-mono text-[8px] uppercase text-amber-300/80"
            >
              5% Title Safe
            </span>
          </div>
        )}

        {/* Smart Snap Guides (Active while dragging unless Alt held) */}
        {activeSnapGuides.x !== null && (
          <div
            style={{
              left: `${activeSnapGuides.x}%`,
              width: `${Math.max(1, 1.5 * invZoom)}px`,
            }}
            className="pointer-events-none absolute inset-y-0 bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.9)]"
          />
        )}
        {activeSnapGuides.y !== null && (
          <div
            style={{
              top: `${activeSnapGuides.y}%`,
              height: `${Math.max(1, 1.5 * invZoom)}px`,
            }}
            className="pointer-events-none absolute inset-x-0 bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.9)]"
          />
        )}

        {/* Drop Target Visual Feedback */}
        {dragOverStage && (
          <div className="absolute inset-1 border-2 border-dashed border-[var(--spa-cyan)] bg-cyan-500/10 flex items-center justify-center">
            <span
              style={{ transform: `scale(${invZoom})` }}
              className="px-3 py-1 bg-[#050812]/92 border border-[var(--spa-cyan)] font-mono text-xs font-bold uppercase tracking-wider text-[var(--spa-cyan)]"
            >
              Drop to Spawn Layer Here
            </span>
          </div>
        )}

        {/* Selected Layer Gizmos (Persistent Blue Border, Rotate, 4-Corner Scale, Floating Action Bar) */}
        {selectedLayer && !selectedLayer.hidden && (
          <>
            <div
              style={{
                left: `${selectedLayer.x}%`,
                top: `${selectedLayer.y}%`,
                width: `${layerBoxW}%`,
                height: `${layerBoxH}%`,
                transform: `translate(-50%, -50%) rotate(${selectedLayer.rotation ?? 0}deg)`,
                borderWidth: `${handleLineWidth}px`,
              }}
              className={cn(
                'absolute border-dashed pointer-events-none',
                selectedLayer.locked ? 'border-amber-400/80' : 'border-cyan-400/90'
              )}
            >
              {!selectedLayer.locked && (
                <>
                  {/* Top Rotation Stem + Handle */}
                  <div
                    style={{
                      transform: `translate(-50%, -100%) scale(${invZoom})`,
                      transformOrigin: 'bottom center',
                    }}
                    className="absolute top-0 left-1/2 flex flex-col items-center pointer-events-auto pb-1"
                  >
                    <button
                      type="button"
                      onPointerDown={(e) => handleLayerRotatePointerDown(selectedLayer, e)}
                      onClick={(e) => e.stopPropagation()}
                      title="Drag to rotate (Shift snaps 15°)"
                      className="size-5 rounded-full bg-[#060a14] border-2 border-cyan-400 text-cyan-300 hover:bg-cyan-400 hover:text-[#06070a] flex items-center justify-center shadow cursor-grab active:cursor-grabbing touch-none"
                    >
                      <RotateCw className="size-2.5" />
                    </button>
                    <div className="w-px h-2 bg-cyan-400/85" />
                  </div>

                  {/* 4-Corner Layer Scale Handles (TL, TR, BL, BR) */}
                  {(
                    [
                      { key: 'tl', pos: 'left-0 top-0', xlate: '-50%, -50%', cursor: 'cursor-nwse-resize' },
                      { key: 'tr', pos: 'right-0 top-0', xlate: '50%, -50%', cursor: 'cursor-nesw-resize' },
                      { key: 'bl', pos: 'left-0 bottom-0', xlate: '-50%, 50%', cursor: 'cursor-nesw-resize' },
                      { key: 'br', pos: 'right-0 bottom-0', xlate: '50%, 50%', cursor: 'cursor-nwse-resize' },
                    ] as const
                  ).map((c) => (
                    <button
                      key={c.key}
                      type="button"
                      onPointerDown={(e) => handleLayerScalePointerDown(selectedLayer, e)}
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        transform: `translate(${c.xlate}) scale(${invZoom})`,
                      }}
                      title="Drag corner to scale layer (0.05× – 12.0×)"
                      className={cn(
                        'pointer-events-auto absolute size-3.5 bg-cyan-400 border border-[#050811] text-[#050811] hover:bg-amber-300 flex items-center justify-center shadow touch-none',
                        c.pos,
                        c.cursor
                      )}
                    >
                      <Maximize2 className="size-2" />
                    </button>
                  ))}
                </>
              )}
            </div>

            {/* Persistent Floating Layer Action Bar (with On-Canvas Character Emote Picker) */}
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              style={{
                left: `${Math.max(4, Math.min(96, selectedLayer.x))}%`,
                top: `${Math.max(2, Math.min(94, selectedLayer.y - Math.min(48, layerBoxH / 2)))}%`,
                transform: `translate(-50%, calc(-100% - ${10 * invZoom}px)) scale(${invZoom})`,
                transformOrigin: 'bottom center',
              }}
              className="pointer-events-auto absolute inline-flex items-center gap-0.5 px-1 py-0.5 bg-[#050914]/95 border border-cyan-400/85 shadow-xl whitespace-nowrap"
            >
              {selectedLayerChar && selectedLayerChar.expressions.length > 0 && (
                <select
                  aria-label="Character Emote"
                  title="Switch character expression"
                  value={
                    selectedLayer.emote ||
                    selectedLayerChar.expressions[0]?.expressionTag ||
                    ''
                  }
                  onChange={(e) => {
                    const nextTag = e.target.value;
                    const expr = selectedLayerChar.expressions.find(
                      (ex) => ex.expressionTag === nextTag
                    );
                    onUpdateLayer(selectedBeatIdx, selectedLayer.id, {
                      emote: nextTag,
                      ...(expr?.spritePath ? { asset_url: expr.spritePath } : {}),
                    });
                  }}
                  className="h-5 max-w-[104px] px-1 bg-[#0a1324] border border-emerald-400/60 text-emerald-200 font-mono text-[9px] font-bold uppercase outline-none cursor-pointer"
                >
                  {selectedLayerChar.expressions.map((ex) => (
                    <option key={ex.id || ex.expressionTag} value={ex.expressionTag}>
                      {ex.expressionTag}
                    </option>
                  ))}
                </select>
              )}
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

        {/* Selected Bubble Gizmos (4-Corner Font+Box Scale, L/R/Bottom Wrap Edges, Tail Tip, Mini Bar) */}
        {selectedBubble && (
          <>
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

            {/* Bounding box + Edge & 4-Corner Handles hugging measured bubble box */}
            <div
              style={{
                left: `${selectedBubble.x}%`,
                top: `${selectedBubble.y}%`,
                width: `${bubbleBoxW}%`,
                height: `${bubbleBoxH}%`,
                transform: `translate(-50%, -50%)${
                  selectedBubble.rotation ? ` rotate(${selectedBubble.rotation}deg)` : ''
                }`,
                borderWidth: `${handleLineWidth}px`,
              }}
              className="pointer-events-none absolute border-dashed border-amber-400/85"
            >
              {/* Left & Right Edge Handles (adjust max_width without scaling font) */}
              <button
                type="button"
                onPointerDown={(e) => handleBubbleWidthPointerDown(selectedBubble, e)}
                onClick={(e) => e.stopPropagation()}
                title={`Drag edge to adjust text wrap width (${selectedBubble.max_width || 28}%)`}
                style={{ transform: `translate(-50%, -50%) scale(${invZoom})` }}
                className="pointer-events-auto absolute left-0 top-1/2 h-5 w-2 bg-amber-400 hover:bg-cyan-300 border border-[#050811] cursor-ew-resize shadow touch-none"
              />
              <button
                type="button"
                onPointerDown={(e) => handleBubbleWidthPointerDown(selectedBubble, e)}
                onClick={(e) => e.stopPropagation()}
                title={`Drag edge to adjust text wrap width (${selectedBubble.max_width || 28}%)`}
                style={{ transform: `translate(50%, -50%) scale(${invZoom})` }}
                className="pointer-events-auto absolute right-0 top-1/2 h-5 w-2 bg-amber-400 hover:bg-cyan-300 border border-[#050811] cursor-ew-resize shadow touch-none"
              />

              {/* Bottom Edge Handle (adjust min_height without scaling font) */}
              <button
                type="button"
                onPointerDown={(e) => handleBubbleHeightPointerDown(selectedBubble, e)}
                onClick={(e) => e.stopPropagation()}
                title={`Drag edge to adjust min height (${selectedBubble.min_height ?? 0}%)`}
                style={{ transform: `translate(-50%, 50%) scale(${invZoom})` }}
                className="pointer-events-auto absolute left-1/2 bottom-0 w-6 h-2 bg-amber-400 hover:bg-cyan-300 border border-[#050811] cursor-ns-resize shadow touch-none"
              />

              {/* 4-Corner Handles (scale font_scale + box dimensions proportionally) */}
              {(
                [
                  { key: 'tl', pos: 'left-0 top-0', xlate: '-50%, -50%', cursor: 'cursor-nwse-resize' },
                  { key: 'tr', pos: 'right-0 top-0', xlate: '50%, -50%', cursor: 'cursor-nesw-resize' },
                  { key: 'bl', pos: 'left-0 bottom-0', xlate: '-50%, 50%', cursor: 'cursor-nesw-resize' },
                  { key: 'br', pos: 'right-0 bottom-0', xlate: '50%, 50%', cursor: 'cursor-nwse-resize' },
                ] as const
              ).map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onPointerDown={(e) => handleBubbleCornerScalePointerDown(selectedBubble, e)}
                  onClick={(e) => e.stopPropagation()}
                  style={{ transform: `translate(${c.xlate}) scale(${invZoom})` }}
                  title={`Drag corner to scale font (${(selectedBubble.font_scale ?? 1).toFixed(2)}×) + box`}
                  className={cn(
                    'pointer-events-auto absolute size-3 bg-amber-400 hover:bg-cyan-300 border border-[#050811] shadow touch-none',
                    c.pos,
                    c.cursor
                  )}
                />
              ))}
            </div>

            {/* Compact Floating Bubble Bar */}
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              style={{
                left: `${Math.max(12, Math.min(88, selectedBubble.x))}%`,
                top: `${Math.max(4, selectedBubble.y - bubbleBoxH / 2)}%`,
                transform: `translate(-50%, calc(-100% - ${8 * invZoom}px)) scale(${invZoom})`,
                transformOrigin: 'bottom center',
              }}
              className="pointer-events-auto absolute inline-flex items-center gap-0.5 px-1 py-0.5 bg-[#050914]/94 border border-amber-400/80 shadow-lg whitespace-nowrap"
            >
              <button
                type="button"
                onClick={() => handleBubbleDoubleClick(selectedBubble)}
                title="Edit bubble text inline (or double-click bubble)"
                className="h-5 px-1 inline-flex items-center bg-white/[0.06] hover:bg-white/[0.16] text-amber-200 cursor-pointer"
              >
                <Pencil className="size-2.5" />
              </button>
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
              <span className="px-1 font-mono text-[9px] text-amber-200/85 spa-tabular">
                {(selectedBubble.font_scale ?? 1).toFixed(1)}×
              </span>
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
                onClick={(e) => e.stopPropagation()}
                title="Drag tail tip to aim at speaker or ship"
                style={{
                  left: `${selectedBubble.tail.tip_x}%`,
                  top: `${selectedBubble.tail.tip_y}%`,
                  transform: `translate(-50%, -50%) scale(${invZoom})`,
                }}
                className="pointer-events-auto absolute size-4 rounded-full bg-amber-400 border-2 border-[#050811] ring-2 ring-cyan-300/90 hover:scale-125 transition-transform cursor-move shadow-[0_0_12px_rgba(251,191,36,0.9)] touch-none"
              />
            )}
          </>
        )}

        {/* Bottom Deck Hover / Selection Bar + Freeform Resize Gizmos */}
        {activeDeck && (
          <>
            {/* Invisible hover sensor along the top edge of the deck so hovering reveals the Unlock bar */}
            <div
              onPointerEnter={() => setDeckHovered(true)}
              onPointerLeave={() => setDeckHovered(false)}
              style={{
                left: `${activeDeckRect.x}%`,
                top: `${Math.max(0, activeDeckRect.y - 3)}%`,
                width: `${activeDeckRect.width}%`,
                height: '6%',
              }}
              className="pointer-events-auto absolute"
            />

            {(isDeckSelected || deckHovered) && (
              <div
                onPointerEnter={() => setDeckHovered(true)}
                onPointerLeave={() => setDeckHovered(false)}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                style={{
                  left: `${Math.max(8, Math.min(92, activeDeckRect.x + activeDeckRect.width / 2))}%`,
                  top: `${Math.max(3, activeDeckRect.y)}%`,
                  transform: `translate(-50%, calc(-100% - ${6 * invZoom}px)) scale(${invZoom})`,
                  transformOrigin: 'bottom center',
                }}
                className="pointer-events-auto absolute inline-flex items-center gap-0.5 px-1 py-0.5 bg-[#050914]/95 border border-emerald-400/80 shadow-xl whitespace-nowrap"
              >
                <button
                  type="button"
                  onClick={() => {
                    const nextFreeform = !activeDeck.freeform;
                    onUpdateBottomDeck(selectedBeatIdx, {
                      ...activeDeck,
                      freeform: nextFreeform,
                      rect: nextFreeform
                        ? activeDeck.rect ?? { ...DEFAULT_FREEFORM_DECK_RECT }
                        : activeDeck.rect,
                    });
                    onSelectStageItem({ kind: 'deck' });
                  }}
                  title={
                    activeDeck.freeform
                      ? 'Dock bottom deck back to lower edge'
                      : 'Unlock bottom deck to drag & resize freely'
                  }
                  className={cn(
                    'h-5 px-1.5 inline-flex items-center gap-1 font-mono text-[9px] font-bold uppercase cursor-pointer',
                    activeDeck.freeform
                      ? 'bg-amber-400 text-[#06070a]'
                      : 'bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-200'
                  )}
                >
                  {activeDeck.freeform ? (
                    <Lock className="size-2.5" />
                  ) : (
                    <Unlock className="size-2.5" />
                  )}
                  <span>{activeDeck.freeform ? 'Dock Bottom' : 'Unlock / Freeform'}</span>
                </button>
                <span className="px-1 font-mono text-[9px] text-emerald-200/85 spa-tabular">
                  {(activeDeck.font_scale ?? 1).toFixed(1)}×
                </span>
                <button
                  type="button"
                  onClick={handleDeckDoubleClick}
                  title="Edit deck body text inline (or double-click deck)"
                  className="h-5 px-1 inline-flex items-center bg-white/[0.06] hover:bg-white/[0.16] text-emerald-200 cursor-pointer"
                >
                  <Pencil className="size-2.5" />
                </button>
                <button
                  type="button"
                  onClick={onOpenDialogueWriter}
                  title="Open Dialogue Writer"
                  className="h-5 px-1 inline-flex items-center bg-white/[0.06] hover:bg-white/[0.16] text-cyan-200 cursor-pointer"
                >
                  <FileText className="size-2.5" />
                </button>
              </div>
            )}

            {/* Freeform Bottom Deck Edge + 4-Corner Handles when Selected */}
            {activeDeck.freeform && isDeckSelected && (
              <div
                style={{
                  left: `${activeDeckRect.x}%`,
                  top: `${activeDeckRect.y}%`,
                  width: `${activeDeckRect.width}%`,
                  height: `${activeDeckRect.height}%`,
                  borderWidth: `${handleLineWidth}px`,
                }}
                className="pointer-events-none absolute border-dashed border-emerald-400/90"
              >
                {/* Edge handles (resize box bounds without scaling font) */}
                <button
                  type="button"
                  onPointerDown={(e) => handleDeckEdgePointerDown(activeDeck, 'left', e)}
                  onClick={(e) => e.stopPropagation()}
                  title="Drag left edge to resize width"
                  style={{ transform: `translate(-50%, -50%) scale(${invZoom})` }}
                  className="pointer-events-auto absolute left-0 top-1/2 h-6 w-2 bg-emerald-400 hover:bg-amber-300 border border-[#050811] cursor-ew-resize shadow touch-none"
                />
                <button
                  type="button"
                  onPointerDown={(e) => handleDeckEdgePointerDown(activeDeck, 'right', e)}
                  onClick={(e) => e.stopPropagation()}
                  title="Drag right edge to resize width"
                  style={{ transform: `translate(50%, -50%) scale(${invZoom})` }}
                  className="pointer-events-auto absolute right-0 top-1/2 h-6 w-2 bg-emerald-400 hover:bg-amber-300 border border-[#050811] cursor-ew-resize shadow touch-none"
                />
                <button
                  type="button"
                  onPointerDown={(e) => handleDeckEdgePointerDown(activeDeck, 'top', e)}
                  onClick={(e) => e.stopPropagation()}
                  title="Drag top edge to resize height"
                  style={{ transform: `translate(-50%, -50%) scale(${invZoom})` }}
                  className="pointer-events-auto absolute left-1/2 top-0 w-7 h-2 bg-emerald-400 hover:bg-amber-300 border border-[#050811] cursor-ns-resize shadow touch-none"
                />
                <button
                  type="button"
                  onPointerDown={(e) => handleDeckEdgePointerDown(activeDeck, 'bottom', e)}
                  onClick={(e) => e.stopPropagation()}
                  title="Drag bottom edge to resize height"
                  style={{ transform: `translate(-50%, 50%) scale(${invZoom})` }}
                  className="pointer-events-auto absolute left-1/2 bottom-0 w-7 h-2 bg-emerald-400 hover:bg-amber-300 border border-[#050811] cursor-ns-resize shadow touch-none"
                />

                {/* 4-Corner Handles (scale font_scale + rect proportionally) */}
                {(
                  [
                    { key: 'tl', pos: 'left-0 top-0', xlate: '-50%, -50%', cursor: 'cursor-nwse-resize' },
                    { key: 'tr', pos: 'right-0 top-0', xlate: '50%, -50%', cursor: 'cursor-nesw-resize' },
                    { key: 'bl', pos: 'left-0 bottom-0', xlate: '-50%, 50%', cursor: 'cursor-nesw-resize' },
                    { key: 'br', pos: 'right-0 bottom-0', xlate: '50%, 50%', cursor: 'cursor-nwse-resize' },
                  ] as const
                ).map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    onPointerDown={(e) => handleDeckCornerScalePointerDown(activeDeck, c.key, e)}
                    onClick={(e) => e.stopPropagation()}
                    style={{ transform: `translate(${c.xlate}) scale(${invZoom})` }}
                    title={`Drag corner to scale deck font (${(activeDeck.font_scale ?? 1).toFixed(2)}×) + box`}
                    className={cn(
                      'pointer-events-auto absolute size-3.5 bg-emerald-400 hover:bg-amber-300 border border-[#050811] shadow touch-none',
                      c.pos,
                      c.cursor
                    )}
                  />
                ))}
              </div>
            )}
          </>
        )}

        {/* Double-Click Inline <textarea> Editor for Speech Bubble */}
        {inlineEdit?.kind === 'bubble' && editingBubbleObj && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            style={{
              left: `${editingBubbleObj.x}%`,
              top: `${editingBubbleObj.y}%`,
              width: `${Math.max(bubbleBoxW, editingBubbleObj.max_width || 24)}%`,
              minHeight: `${Math.max(bubbleBoxH, editingBubbleObj.min_height || 10)}%`,
              transform: `translate(-50%, -50%)${
                editingBubbleObj.rotation ? ` rotate(${editingBubbleObj.rotation}deg)` : ''
              }`,
            }}
            className="pointer-events-auto absolute z-[290] bg-[#071020]/96 border-2 border-amber-400 shadow-2xl p-1.5 flex flex-col"
          >
            <textarea
              autoFocus
              rows={3}
              value={inlineEdit.value}
              onChange={(e) =>
                setInlineEdit((cur) =>
                  cur && cur.kind === 'bubble' ? { ...cur, value: e.target.value } : cur
                )
              }
              onBlur={() => commitInlineEdit()}
              onKeyDown={(e) => {
                if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
                  e.preventDefault();
                  e.stopPropagation();
                  commitInlineEdit();
                }
              }}
              style={{
                fontSize: `${Math.max(10, fitDims.h * 0.021 * (editingBubbleObj.font_scale ?? 1))}px`,
              }}
              className="w-full h-full flex-1 bg-transparent text-slate-100 leading-[1.32] outline-none resize-none select-text"
              placeholder="Type bubble dialogue... (Esc or blur to commit)"
            />
          </div>
        )}

        {/* Double-Click Inline <textarea> Editor for Bottom Deck */}
        {inlineEdit?.kind === 'deck' && activeDeck && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            style={{
              left: `${activeDeckRect.x}%`,
              top: `${activeDeckRect.y}%`,
              width: `${activeDeckRect.width}%`,
              height: `${activeDeckRect.height}%`,
            }}
            className="pointer-events-auto absolute z-[290] bg-[#040c16]/96 border-2 border-cyan-400 shadow-2xl p-2 flex flex-col"
          >
            <textarea
              autoFocus
              value={inlineEdit.value}
              onChange={(e) =>
                setInlineEdit((cur) =>
                  cur && cur.kind === 'deck' ? { ...cur, value: e.target.value } : cur
                )
              }
              onBlur={() => commitInlineEdit()}
              onKeyDown={(e) => {
                if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
                  e.preventDefault();
                  e.stopPropagation();
                  commitInlineEdit();
                }
              }}
              style={{
                fontSize: `${Math.max(10, fitDims.h * 0.0215 * (activeDeck.font_scale ?? 1))}px`,
              }}
              className={cn(
                'w-full h-full flex-1 bg-transparent leading-[1.38] outline-none resize-none select-text',
                activeDeck.mode === 'datadoc'
                  ? 'font-mono text-emerald-100'
                  : 'font-sans text-slate-100'
              )}
              placeholder="Type deck text... (Esc or blur to commit)"
            />
          </div>
        )}
      </div>
    );
  };

  const isViewTransformed = Math.abs(zoom - 1) > 0.005 || Math.abs(pan.x) > 1 || Math.abs(pan.y) > 1;

  return (
    <section className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#04060c] overflow-hidden">
      {/* Compact Studio Stage Toolbar (hidden during live preview) */}
      {!isPlayingPreview && selectedBeat && (
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 border-b border-[var(--spa-border-dim)] bg-[#060912]">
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
            <div className="h-4 w-px bg-[var(--spa-border-dim)] mx-0.5" />
            <button
              type="button"
              onClick={() => setShowRuleOfThirds((v) => !v)}
              title="Toggle Rule of Thirds framing grid"
              className={cn(
                'h-6 px-1.5 inline-flex items-center gap-1 border font-mono text-[9px] font-bold uppercase cursor-pointer',
                showRuleOfThirds
                  ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] text-[var(--spa-cyan)]'
                  : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-white'
              )}
            >
              <Grid3X3 className="size-3" />
              <span>Thirds</span>
            </button>
            <button
              type="button"
              onClick={() => setShowSafeMargins((v) => !v)}
              title="Toggle 5% Title-Safe margin overlay"
              className={cn(
                'h-6 px-1.5 inline-flex items-center gap-1 border font-mono text-[9px] font-bold uppercase cursor-pointer',
                showSafeMargins
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                  : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-white'
              )}
            >
              <Frame className="size-3" />
              <span>Safe 5%</span>
            </button>
          </div>

          {/* Deep Viewport Zoom & Pan Controls (10% - 800%) */}
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => zoomAtPoint(zoom / 1.25)}
              title="Zoom Out (Canvas)"
              aria-label="Zoom out"
              className="h-6 w-6 inline-flex items-center justify-center border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-cyan)] text-slate-200 cursor-pointer"
            >
              <ZoomOut className="size-3" />
            </button>

            <span className="min-w-[48px] text-center font-mono text-[10px] font-bold text-[var(--spa-cyan)] spa-tabular">
              {Math.round(zoom * 100)}%
            </span>

            <button
              type="button"
              onClick={() => zoomAtPoint(zoom * 1.25)}
              title="Zoom In (Canvas)"
              aria-label="Zoom in"
              className="h-6 w-6 inline-flex items-center justify-center border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-cyan)] text-slate-200 cursor-pointer"
            >
              <ZoomIn className="size-3" />
            </button>

            <div className="hidden md:inline-flex items-center gap-0.5 ml-1">
              {ZOOM_PRESETS.map((preset) => {
                const active = Math.abs(zoom - preset) < 0.02;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      if (preset === 1) {
                        resetView();
                      } else {
                        zoomAtPoint(preset);
                      }
                    }}
                    className={cn(
                      'h-6 px-1.5 font-mono text-[9px] font-bold uppercase border cursor-pointer spa-tabular',
                      active
                        ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] text-[var(--spa-cyan)]'
                        : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-white'
                    )}
                  >
                    {Math.round(preset * 100)}%
                  </button>
                );
              })}
            </div>

            {isViewTransformed && (
              <button
                type="button"
                onClick={resetView}
                title="Reset Zoom & Pan to Fit"
                className="h-6 px-1.5 ml-0.5 inline-flex items-center gap-1 border border-amber-400/60 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 font-mono text-[9px] font-bold uppercase cursor-pointer"
              >
                <Maximize className="size-2.5" />
                <span>Fit</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Interactive Zoomable / Pannable Infinite Canvas Matte */}
      <div
        ref={viewportRef}
        onWheel={handleViewportWheel}
        onPointerDown={handleViewportPointerDown}
        onClick={(e) => {
          if (isPlayingPreview || justInteractedRef.current) return;
          if (e.target === e.currentTarget && selectedStageItem) {
            onSelectStageItem(null);
          }
        }}
        className={cn(
          'relative flex-1 min-w-0 min-h-0 flex items-center justify-center overflow-hidden select-none',
          isPanning ? 'cursor-grabbing' : spaceHeld ? 'cursor-grab' : 'cursor-default'
        )}
        style={{
          backgroundImage:
            'radial-gradient(circle at 1px 1px, rgba(148,163,184,0.12) 1px, transparent 0)',
          backgroundSize: '20px 20px',
        }}
      >
        <div
          ref={stageBoxRef}
          onDragOver={handleStageDragOver}
          onDragLeave={handleStageDragLeave}
          onDrop={handleStageDrop}
          style={{
            width: `${fitDims.w}px`,
            height: `${fitDims.h}px`,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'center center',
          }}
          className={cn(
            'relative shrink-0 border-2 shadow-[0_24px_64px_rgba(0,0,0,0.88)] bg-[#050811] transition-colors',
            dragOverStage
              ? 'border-[var(--spa-cyan)] ring-2 ring-cyan-400/50'
              : isPlayingPreview
              ? 'border-[var(--spa-emerald)]'
              : 'border-[var(--spa-border-bright)]'
          )}
        >
          {stageBeat ? (
            <>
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
                selectedLayerIds={multiSelectedItems
                  .filter((m) => m.kind === 'layer')
                  .map((m) => m.id)}
                selectedBubbleId={
                  selectedStageItem?.kind === 'bubble' ? selectedStageItem.id : null
                }
                selectedBubbleIds={multiSelectedItems
                  .filter((m) => m.kind === 'bubble')
                  .map((m) => m.id)}
                selectedDeck={selectedStageItem?.kind === 'deck'}
                editingBubbleId={inlineEdit?.kind === 'bubble' ? inlineEdit.id : null}
                editingDeck={inlineEdit?.kind === 'deck'}
                onStageClick={
                  isPlayingPreview
                    ? onPreviewAdvance
                    : () => {
                        if (justInteractedRef.current) return;
                        if (inlineEdit) commitInlineEdit();
                        if (selectedStageItem) onSelectStageItem(null);
                      }
                }
                onDialogueClick={
                  isPlayingPreview
                    ? undefined
                    : () => {
                        if (justInteractedRef.current) return;
                        onSelectStageItem({ kind: 'deck' });
                      }
                }
                onLayerPointerDown={isPlayingPreview ? undefined : handleLayerPointerDown}
                onLayerWheel={isPlayingPreview ? undefined : handleLayerWheel}
                onBubblePointerDown={isPlayingPreview ? undefined : handleBubblePointerDown}
                onBubbleDoubleClick={isPlayingPreview ? undefined : handleBubbleDoubleClick}
                onDeckPointerDown={isPlayingPreview ? undefined : handleDeckPointerDown}
                onDeckDoubleClick={isPlayingPreview ? undefined : handleDeckDoubleClick}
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
                          onClick={onToggleAutoPlay}
                          title={
                            autoPlay
                              ? 'Auto-Play ON: advances on voice end or 1.2s after text'
                              : 'Enable hands-free Auto-Play'
                          }
                          className={cn(
                            'h-6 px-2 inline-flex items-center gap-1 border font-mono text-[9px] font-bold uppercase cursor-pointer spa-snap',
                            autoPlay
                              ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                              : 'bg-black/50 border-white/20 text-slate-200 hover:border-cyan-400'
                          )}
                        >
                          <Play className="size-2.5" />
                          <span>Auto-Play</span>
                        </button>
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
              {/* Unclipped Interactive Authoring Overlay (gizmos & toolbars float cleanly outside 16:9 edges too) */}
              {renderAuthoringOverlay()}
            </>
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

        {/* Pan Mode Indicator Badge */}
        {!isPlayingPreview && spaceHeld && (
          <div className="pointer-events-none absolute bottom-2 left-2 px-2 py-0.5 bg-[#060a14]/90 border border-cyan-400/60 font-mono text-[10px] text-cyan-200 inline-flex items-center gap-1">
            <Hand className="size-3" />
            <span>Pan Canvas (Drag)</span>
          </div>
        )}
      </div>

      {/* Slim Bottom Hint Bar */}
      <div className="shrink-0 px-2.5 py-1 border-t border-[var(--spa-border-dim)] bg-[#060912] flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 text-[10px] font-mono text-[var(--spa-text-muted)]">
        {isPlayingPreview ? (
          <>
            <span>Click stage or SPACE: advance</span>
            <span>·</span>
            <span>ESC: stop preview</span>
          </>
        ) : (
          <>
            <span>Wheel / Ctrl+Wheel: zoom canvas (10%–800%)</span>
            <span>·</span>
            <span>Space+Drag / Middle-Drag: pan</span>
            <span>·</span>
            <span>Wheel on layer: scale (0.05×–12×)</span>
            <span>·</span>
            <span>Arrows: nudge · Del: remove</span>
          </>
        )}
      </div>
    </section>
  );
};
