// src/components/admin/campaign/cutsceneSequencer/CutsceneStageZone.tsx
// Full-bleed 16:9 Cutscene Stage with deep viewport zoom (10%-800%), pan,
// DnD spawning, persistent layer/bubble selection gizmos, and inverse-scaled handles.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  FlipHorizontal2,
  Hand,
  ImagePlus,
  Maximize,
  Maximize2,
  MessageSquarePlus,
  Plus,
  RotateCw,
  Sparkles,
  Square,
  Trash2,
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
  CutsceneSpeechBubble,
  CutsceneStageLayer,
  NarrativeCharacter,
} from '../../../../services/campaignService';
import { cn } from '@/lib/utils';
import { CutsceneStageCanvas } from '../../../campaign/CutsceneStageCanvas';
import { DeckButton } from '../../ui';
import {
  AURA_CYCLE,
  BLEND_MODE_CYCLE,
  BUBBLE_STYLE_CYCLE,
  CUTSCENE_ASSET_DND_MIME,
  CutsceneAssetDragPayload,
  SelectedStageItem,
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
  revealedCount: number;
  previewTypingDone: boolean;
  previewShaking: boolean;
  selectedStageItem: SelectedStageItem;
  onSelectStageItem: (item: SelectedStageItem) => void;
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
}

const clampPct = (v: number, min = 2, max = 98) =>
  Number(Math.max(min, Math.min(max, v)).toFixed(1));

const clampZoom = (z: number) =>
  Number(Math.max(STAGE_MIN_ZOOM, Math.min(STAGE_MAX_ZOOM, z)).toFixed(3));

const clampLayerScale = (s: number) =>
  Number(Math.max(LAYER_MIN_SCALE, Math.min(LAYER_MAX_SCALE, s)).toFixed(2));

export const CutsceneStageZone: React.FC<CutsceneStageZoneProps> = ({
  draft,
  selectedBeat,
  selectedBeatIdx,
  characters,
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
  onSpawnAssetLayer,
  onOpenMediaPickerForStage,
  onAddBubble,
  onUpdateLayer,
  onDuplicateLayer,
  onDeleteLayer,
  onMoveLayerZ,
  onUpdateBubble,
  onDeleteBubble,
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

  // Direct Manipulation (Studio Layers): Drag to move; selection stays active on release
  const handleLayerPointerDown = useCallback(
    (layer: CutsceneStageLayer, e: React.PointerEvent<HTMLDivElement>) => {
      if (spaceHeld || e.button === 1) {
        startPanDrag(e);
        return;
      }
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
        if (
          !latestPatch &&
          Math.abs(ev.clientX - startClientX) < 2 &&
          Math.abs(ev.clientY - startClientY) < 2
        ) {
          return;
        }
        latestPatch = {
          x: clampPct(startX + dxPct, -50, 150),
          y: clampPct(startY + dyPct, -50, 150),
        };
        setLiveLayerPreview({ beatIdx: selectedBeatIdx, layerId: layer.id, patch: latestPatch });
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        setLiveLayerPreview(null);
        markInteracted();
        if (latestPatch) {
          onUpdateLayer(selectedBeatIdx, layer.id, latestPatch);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [spaceHeld, startPanDrag, selectedBeatIdx, onSelectStageItem, onUpdateLayer, markInteracted]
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

  // Direct Manipulation (Bubbles): Drag bubble body (+ tail delta unless Alt held)
  const handleBubblePointerDown = useCallback(
    (bubble: CutsceneSpeechBubble, e: React.PointerEvent<HTMLDivElement>) => {
      if (spaceHeld || e.button === 1) {
        startPanDrag(e);
        return;
      }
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
        if (
          !latestPatch &&
          Math.abs(ev.clientX - startClientX) < 2 &&
          Math.abs(ev.clientY - startClientY) < 2
        ) {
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
        markInteracted();
        if (latestPatch) {
          onUpdateBubble(selectedBeatIdx, bubble.id, latestPatch);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [spaceHeld, startPanDrag, selectedBeatIdx, onSelectStageItem, onUpdateBubble, markInteracted]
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

    return next;
  }, [selectedBeat, selectedBeatIdx, liveLayerPreview, liveBubblePreview]);

  const selectedLayer = useMemo<CutsceneStageLayer | null>(() => {
    if (!stageBeat?.layers || selectedStageItem?.kind !== 'layer') return null;
    return stageBeat.layers.find((l) => l.id === selectedStageItem.id) ?? null;
  }, [stageBeat?.layers, selectedStageItem]);

  const selectedBubble = useMemo<CutsceneSpeechBubble | null>(() => {
    if (!stageBeat?.bubbles || selectedStageItem?.kind !== 'bubble') return null;
    return stageBeat.bubbles.find((b) => b.id === selectedStageItem.id) ?? null;
  }, [stageBeat?.bubbles, selectedStageItem]);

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

    return (
      <div className="pointer-events-none absolute inset-0 z-[260] overflow-visible">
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

        {/* Selected Layer Gizmos (Persistent Blue Border, Rotate, Corner Scale, Floating Action Bar) */}
        {selectedLayer && !selectedLayer.hidden && (
          <>
            <div
              style={{
                left: `${selectedLayer.x}%`,
                top: `${selectedLayer.y}%`,
                width: `${layerBoxW}%`,
                height: `${layerBoxH}%`,
                transform: `translate(-50%, -50%) rotate(${selectedLayer.rotation ?? 0}deg)`,
                borderWidth: `${Math.max(1, 1.5 * invZoom)}px`,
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

                  {/* Bottom-Right Corner Scale Handle */}
                  <button
                    type="button"
                    onPointerDown={(e) => handleLayerScalePointerDown(selectedLayer, e)}
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      transform: `translate(50%, 50%) scale(${invZoom})`,
                    }}
                    title="Drag corner to scale layer (0.05× – 12.0×)"
                    className="pointer-events-auto absolute right-0 bottom-0 size-4 bg-cyan-400 border border-[#050811] text-[#050811] hover:bg-amber-300 flex items-center justify-center shadow cursor-nwse-resize touch-none"
                  >
                    <Maximize2 className="size-2.5" />
                  </button>
                </>
              )}
            </div>

            {/* Persistent Floating Layer Action Bar */}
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
              onClick={(e) => e.stopPropagation()}
              title={`Drag to adjust bubble max width (${selectedBubble.max_width || 28}%)`}
              style={{
                left: `${Math.min(97, selectedBubble.x + (selectedBubble.max_width || 28) / 2 + 1)}%`,
                top: `${selectedBubble.y}%`,
                transform: `translate(-50%, -50%) scale(${invZoom})`,
              }}
              className="pointer-events-auto absolute h-6 w-2 bg-amber-400 hover:bg-cyan-300 border border-[#050811] cursor-ew-resize shadow touch-none"
            />

            {/* Compact Floating Bubble Bar */}
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              style={{
                left: `${Math.max(12, Math.min(88, selectedBubble.x))}%`,
                top: `${Math.max(4, selectedBubble.y - 8)}%`,
                transform: `translate(-50%, -100%) scale(${invZoom})`,
                transformOrigin: 'bottom center',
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
                selectedBubbleId={
                  selectedStageItem?.kind === 'bubble' ? selectedStageItem.id : null
                }
                onStageClick={
                  isPlayingPreview
                    ? onPreviewAdvance
                    : () => {
                        if (justInteractedRef.current) return;
                        if (selectedStageItem) onSelectStageItem(null);
                      }
                }
                onDialogueClick={isPlayingPreview ? undefined : onOpenDialogueWriter}
                onLayerPointerDown={isPlayingPreview ? undefined : handleLayerPointerDown}
                onLayerWheel={isPlayingPreview ? undefined : handleLayerWheel}
                onBubblePointerDown={isPlayingPreview ? undefined : handleBubblePointerDown}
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
