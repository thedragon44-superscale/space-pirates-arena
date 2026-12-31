// src/components/admin/unitsEditor/UnitSizeScaleModal.tsx
// Interactive full-map ratio preview modal for adjusting a unit's authoritative world-pixel diameter (unitSizePx).
// Matches Map Builder's object-sizing UX: drag the unit across any Arena map to test clearance,
// drag the edge handle or scroll wheel on the unit to resize in real time, and compare against bases/other hulls.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Maximize2,
  RotateCcw,
  Save,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ARENA_SEAT_COLORS } from '../../../config/arenaSeats';
import { drawCommandBasePreset } from '../../../renderer/commandBasePresets';
import {
  getUnitRotationOffset,
  getUnitSpriteImage,
  preloadUnitSprites,
} from '../../../renderer/spriteRegistry';
import { MapDefinition, fetchMaps } from '../../../services/mapService';
import {
  MAX_SPA_UNIT_SIZE_PX,
  MIN_SPA_UNIT_SIZE_PX,
  SPAResource,
  SPAUnitConfig,
  clampArenaUnitSizePx,
  computeArenaUnitHitboxRadius,
  getDefaultArenaUnitSizePx,
  resolveArenaUnitSizePx,
} from '../../../services/spaService';
import {
  DEFAULT_RESOURCE_COLORS,
  RenderableEnvObject,
  blueprintToRenderableEnvObject,
  drawEnvLayer,
} from '../../../utils/envRenderer';
import { formatUnitClassName, getUnitSpriteUrl } from '../../../utils/unitFormatting';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Slider as SliderPrimitive } from '@base-ui/react/slider';
import { SkinChrome, TacticalFrame } from '@/components/ui/tactical';
import {
  DeckButton,
  DeckIconButton,
  TacticalNumberInput,
  TacticalSelect,
  TacticalSwitch,
} from '@/components/admin/ui';

const NO_COMPARE_VALUE = '__none__';
const MIN_ZOOM = 1.0;
const MAX_ZOOM = 3.5;

export interface UnitSizeScaleModalProps {
  open: boolean;
  unit: SPAUnitConfig | null;
  allUnits: Record<string, SPAUnitConfig>;
  resources?: Record<string, SPAResource>;
  defaultArenaMapId?: number;
  saving?: boolean;
  onClose: () => void;
  onApply: (nextSizePx: number) => void;
  onApplyAndSave?: (nextSizePx: number) => Promise<boolean | void> | boolean | void;
}

type DragMode = 'move' | 'resize' | 'pan' | null;

export const UnitSizeScaleModal: React.FC<UnitSizeScaleModalProps> = ({
  open,
  unit,
  allUnits,
  resources,
  defaultArenaMapId = 0,
  saving = false,
  onClose,
  onApply,
  onApplyAndSave,
}) => {
  const [containerEl, setContainerEl] = useState<HTMLDivElement | null>(null);
  const [canvasEl, setCanvasEl] = useState<HTMLCanvasElement | null>(null);

  const [maps, setMaps] = useState<MapDefinition[]>([]);
  const [loadingMaps, setLoadingMaps] = useState<boolean>(false);
  const [selectedMapId, setSelectedMapId] = useState<number>(0);
  const [initialUnitPx, setInitialUnitPx] = useState<number>(56);
  const [draftPx, setDraftPx] = useState<number>(56);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [compareUnitClass, setCompareUnitClass] = useState<string>(NO_COMPARE_VALUE);
  const [showHitbox, setShowHitbox] = useState<boolean>(true);
  const [spritesReadyTick, setSpritesReadyTick] = useState<number>(0);
  const [canvasDim, setCanvasDim] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [unitPos, setUnitPos] = useState<{ x: number; y: number }>({ x: 1600, y: 900 });
  const [zoom, setZoom] = useState<number>(1.0);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [hoverZone, setHoverZone] = useState<'none' | 'unit' | 'handle'>('none');

  const dragModeRef = useRef<DragMode>(null);
  const dragOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const panOriginRef = useRef<{ cx: number; cy: number; px: number; py: number }>({
    cx: 0,
    cy: 0,
    px: 0,
    py: 0,
  });

  // Preload unit PNG sprites & Arena maps (with full placements/anchors) when modal opens
  useEffect(() => {
    if (!open) return;
    let active = true;

    preloadUnitSprites().then(() => {
      if (active) setSpritesReadyTick((t) => t + 1);
    });

    setLoadingMaps(true);
    fetchMaps('arena', true)
      .then((list) => {
        if (!active) return;
        setMaps(list);
        setSelectedMapId((prev) => {
          if (prev > 0 && list.some((m) => m.id === prev)) return prev;
          if (defaultArenaMapId > 0 && list.some((m) => m.id === defaultArenaMapId)) {
            return defaultArenaMapId;
          }
          return list[0]?.id ?? 0;
        });
      })
      .catch(() => {
        if (active) setMaps([]);
      })
      .finally(() => {
        if (active) setLoadingMaps(false);
      });

    return () => {
      active = false;
    };
  }, [open, defaultArenaMapId]);

  const selectedMap = useMemo<MapDefinition | null>(() => {
    if (maps.length === 0) return null;
    return maps.find((m) => m.id === selectedMapId) || maps[0] || null;
  }, [maps, selectedMapId]);

  const arenaW = Math.max(400, selectedMap?.width || 3200);
  const arenaH = Math.max(400, selectedMap?.height || 1800);

  // Sync modal state whenever a different unit is opened
  useEffect(() => {
    if (!open || !unit) return;
    const initialPx = resolveArenaUnitSizePx(
      unit.unitClass,
      unit.unitSizePx,
      unit.isBase,
      unit.weightClass
    );
    setInitialUnitPx(initialPx);
    setDraftPx(initialPx);
    setSaveError(null);
    setZoom(1.0);
    setPan({ x: 0, y: 0 });
    setUnitPos({ x: arenaW * 0.5, y: arenaH * 0.5 });

    // Pick a helpful default reference unit for side-by-side comparison
    const defaultRef =
      unit.unitClass === 'corner_base'
        ? allUnits['viper_interceptor']
          ? 'viper_interceptor'
          : NO_COMPARE_VALUE
        : allUnits['corner_base']
        ? 'corner_base'
        : NO_COMPARE_VALUE;
    setCompareUnitClass(defaultRef);
  }, [open, unit?.unitClass]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep preview unit inside map bounds when switching to a differently sized map
  useEffect(() => {
    setUnitPos((prev) => ({
      x: Math.max(80, Math.min(arenaW - 80, prev.x || arenaW * 0.5)),
      y: Math.max(80, Math.min(arenaH - 80, prev.y || arenaH * 0.5)),
    }));
  }, [arenaW, arenaH]);

  // Measure the ratio-locked canvas container (callback-ref state handles async DialogPortal mounts)
  useEffect(() => {
    if (!open || !containerEl) return;
    const measure = () => {
      const r = containerEl.getBoundingClientRect();
      const w = Math.max(0, Math.floor(containerEl.clientWidth || r.width));
      const h = Math.max(0, Math.floor(containerEl.clientHeight || r.height));
      if (w > 0 && h > 0) {
        setCanvasDim((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      }
    };
    measure();
    const rafId = window.requestAnimationFrame(measure);
    const ro = new ResizeObserver(measure);
    ro.observe(containerEl);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [open, containerEl, arenaW, arenaH]);

  const renderables = useMemo<RenderableEnvObject[]>(() => {
    if (!selectedMap?.placements || selectedMap.placements.length === 0) return [];
    const out: RenderableEnvObject[] = [];
    for (let i = 0; i < selectedMap.placements.length; i++) {
      const p = selectedMap.placements[i];
      if (!p.blueprint || p.blueprint.objectType === 'command_base') continue;
      out.push(
        blueprintToRenderableEnvObject({
          id: p.placementId || i + 1,
          blueprint: p.blueprint,
          posX: p.posX,
          posY: p.posY,
          scale: p.scale > 0 ? p.scale : 1,
          angle: p.angle || 0,
          velX: p.velX || 0,
          velY: p.velY || 0,
          parentObjectId: p.parentPlacementId ?? 0,
          orbitRadius: p.orbitRadius || 0,
        })
      );
    }
    return out;
  }, [selectedMap?.placements]);

  const colorByResourceEnum = useMemo<Record<number, string>>(() => {
    const map: Record<number, string> = { ...DEFAULT_RESOURCE_COLORS };
    if (resources) {
      for (const r of Object.values(resources)) {
        map[r.enumCode] = r.colorHex;
      }
    }
    return map;
  }, [resources]);

  const getTransform = useCallback(() => {
    const pad = 10;
    const availW = Math.max(1, canvasDim.w - pad * 2);
    const availH = Math.max(1, canvasDim.h - pad * 2);
    const fitScale = Math.min(availW / arenaW, availH / arenaH);
    const scale = fitScale * zoom;
    const ox = (canvasDim.w - arenaW * scale) * 0.5 + pan.x;
    const oy = (canvasDim.h - arenaH * scale) * 0.5 + pan.y;
    return { scale, fitScale, ox, oy };
  }, [canvasDim.w, canvasDim.h, arenaW, arenaH, zoom, pan.x, pan.y]);

  const screenToWorld = useCallback(
    (clientX: number, clientY: number) => {
      if (!canvasEl) return { x: arenaW * 0.5, y: arenaH * 0.5 };
      const rect = canvasEl.getBoundingClientRect();
      const { scale, ox, oy } = getTransform();
      const scaleX = rect.width > 0 && canvasDim.w > 0 ? canvasDim.w / rect.width : 1;
      const scaleY = rect.height > 0 && canvasDim.h > 0 ? canvasDim.h / rect.height : 1;
      const localX = (clientX - rect.left) * scaleX;
      const localY = (clientY - rect.top) * scaleY;
      return {
        x: (localX - ox) / scale,
        y: (localY - oy) / scale,
      };
    },
    [canvasEl, canvasDim.w, canvasDim.h, getTransform, arenaW, arenaH]
  );

  const compareUnit =
    compareUnitClass !== NO_COMPARE_VALUE ? allUnits[compareUnitClass] ?? null : null;

  const compareUnitPx = compareUnit
    ? resolveArenaUnitSizePx(
        compareUnit.unitClass,
        compareUnit.unitSizePx,
        compareUnit.isBase,
        compareUnit.weightClass
      )
    : 0;

  const baseDefaultPx = unit
    ? getDefaultArenaUnitSizePx(unit.unitClass, unit.isBase, unit.weightClass)
    : 56;
  const hitboxRadius = unit
    ? computeArenaUnitHitboxRadius(unit.unitClass, draftPx, unit.isBase)
    : 22;

  const drawSingleUnit = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      u: SPAUnitConfig,
      x: number,
      y: number,
      sizePx: number,
      accentColor: string,
      isPrimary: boolean,
      scale: number
    ) => {
      const halfR = sizePx * 0.48;
      const isProceduralBase = u.isBase && u.unitClass !== 'flagship';

      ctx.save();
      if (isProceduralBase) {
        drawCommandBasePreset(ctx, 'dread_sphere', x, y, halfR, accentColor, 0, 1, 0);
      } else {
        const spriteKey = u.isBase ? 'flagship' : u.unitClass;
        const img = getUnitSpriteImage(spriteKey);
        const rot = getUnitRotationOffset(spriteKey);
        ctx.save();
        ctx.translate(x, y);
        if (rot !== 0) ctx.rotate(rot);
        if (img) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, -sizePx * 0.5, -sizePx * 0.5, sizePx, sizePx);
        } else {
          ctx.fillStyle = accentColor;
          ctx.beginPath();
          ctx.arc(0, 0, halfR, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Selection / faction ring mirroring ArenaViewport
      const ringR = halfR + (u.isBase ? 12 : 4);
      ctx.strokeStyle = accentColor;
      ctx.globalAlpha = isPrimary ? 0.9 : 0.5;
      ctx.lineWidth = Math.max(1.5 / scale, u.isBase ? 3 : 1.8);
      ctx.beginPath();
      ctx.arc(x, y, ringR, 0, Math.PI * 2);
      ctx.stroke();

      // Authoritative hitbox radius preview
      if (showHitbox) {
        const hitR = computeArenaUnitHitboxRadius(u.unitClass, sizePx, u.isBase);
        ctx.save();
        ctx.strokeStyle = isPrimary ? '#fbbf24' : '#94a3b8';
        ctx.globalAlpha = isPrimary ? 0.85 : 0.45;
        ctx.lineWidth = Math.max(1.2 / scale, 1.5);
        ctx.setLineDash([5 / scale, 4 / scale]);
        ctx.beginPath();
        ctx.arc(x, y, hitR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Interactive drag-to-resize handle on the right edge of the primary unit
      if (isPrimary) {
        const hx = x + sizePx * 0.5;
        const hy = y;
        const handleScreenPx = 6 / scale;
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.fillStyle = hoverZone === 'handle' ? '#fde047' : '#22d3ee';
        ctx.strokeStyle = '#03060f';
        ctx.lineWidth = 1.5 / scale;
        ctx.fillRect(
          hx - handleScreenPx,
          hy - handleScreenPx,
          handleScreenPx * 2,
          handleScreenPx * 2
        );
        ctx.strokeRect(
          hx - handleScreenPx,
          hy - handleScreenPx,
          handleScreenPx * 2,
          handleScreenPx * 2
        );
        ctx.restore();
      }

      // Label above unit
      const fontSize = Math.max(10 / scale, 11);
      ctx.globalAlpha = isPrimary ? 0.95 : 0.72;
      ctx.font = `700 ${fontSize}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = isPrimary ? '#e0f2fe' : '#cbd5e1';
      const tag = `${u.displayName || formatUnitClassName(u.unitClass)} (${Math.round(sizePx)}px)`;
      ctx.fillText(tag, x, y - ringR - 6 / scale);

      ctx.restore();
    },
    [showHitbox, hoverZone]
  );

  // Render full-map ratio preview canvas
  useEffect(() => {
    const canvas = canvasEl;
    if (!open || !unit || !canvas || canvasDim.w <= 0 || canvasDim.h <= 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(canvasDim.w * dpr));
    canvas.height = Math.max(1, Math.floor(canvasDim.h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Outer letterbox backdrop
    ctx.fillStyle = '#03060f';
    ctx.fillRect(0, 0, canvasDim.w, canvasDim.h);

    const { scale, ox, oy } = getTransform();
    const drawW = arenaW * scale;
    const drawH = arenaH * scale;

    ctx.save();
    ctx.fillStyle = '#060c1b';
    ctx.fillRect(ox, oy, drawW, drawH);

    // Clip to exact arena bounds
    ctx.beginPath();
    ctx.rect(ox, oy, drawW, drawH);
    ctx.clip();

    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    // 250px world tactical grid (matching ArenaViewport)
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 243, 255, 0.065)';
    ctx.lineWidth = 1 / scale;
    ctx.beginPath();
    for (let gx = 250; gx < arenaW; gx += 250) {
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, arenaH);
    }
    for (let gy = 250; gy < arenaH; gy += 250) {
      ctx.moveTo(0, gy);
      ctx.lineTo(arenaW, gy);
    }
    ctx.stroke();
    ctx.restore();

    // Real map celestial layers
    drawEnvLayer(ctx, renderables, 'soft', 0, arenaW, arenaH, colorByResourceEnum);
    drawEnvLayer(ctx, renderables, 'solid', 0, arenaW, arenaH, colorByResourceEnum);

    // Seat anchors (rendered at real corner_base footprint so scale against bases is immediately clear)
    const anchors = selectedMap?.seatAnchors || [];
    const baseCfg = allUnits['corner_base'];
    const baseSizePx =
      unit.unitClass === 'corner_base'
        ? draftPx
        : resolveArenaUnitSizePx('corner_base', baseCfg?.unitSizePx, true, 5);
    for (const anchor of anchors) {
      const seatColor = ARENA_SEAT_COLORS[anchor.seatIndex] || '#38bdf8';
      ctx.save();
      ctx.globalAlpha = 0.55;
      drawCommandBasePreset(
        ctx,
        anchor.baseVisualPreset || 'dread_sphere',
        anchor.posX,
        anchor.posY,
        baseSizePx * 0.48,
        seatColor,
        0,
        1,
        0
      );
      ctx.restore();
    }

    // Optional side-by-side comparison unit
    if (compareUnit && compareUnit.unitClass !== unit.unitClass) {
      const gap = (draftPx + compareUnitPx) * 0.5 + 36;
      const cx =
        unitPos.x + gap + compareUnitPx * 0.5 <= arenaW - 24 ? unitPos.x + gap : unitPos.x - gap;
      drawSingleUnit(
        ctx,
        compareUnit,
        cx,
        unitPos.y,
        compareUnitPx,
        '#a78bfa',
        false,
        scale
      );
    }

    // Active edited unit
    drawSingleUnit(ctx, unit, unitPos.x, unitPos.y, draftPx, '#22d3ee', true, scale);

    ctx.restore();

    // Crisp arena border
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(ox + 0.5, oy + 0.5, drawW - 1, drawH - 1);
    ctx.restore();
  }, [
    open,
    unit,
    canvasEl,
    canvasDim.w,
    canvasDim.h,
    getTransform,
    arenaW,
    arenaH,
    renderables,
    colorByResourceEnum,
    selectedMap?.seatAnchors,
    allUnits,
    draftPx,
    compareUnit,
    compareUnitPx,
    unitPos.x,
    unitPos.y,
    drawSingleUnit,
    spritesReadyTick,
  ]);

  const hitTestUnit = useCallback(
    (wx: number, wy: number): 'handle' | 'unit' | 'none' => {
      const { scale } = getTransform();
      const handleWorldTol = 12 / Math.max(0.001, scale);
      const hx = unitPos.x + draftPx * 0.5;
      const hy = unitPos.y;
      if (Math.hypot(wx - hx, wy - hy) <= handleWorldTol) {
        return 'handle';
      }
      const unitHitR = Math.max(draftPx * 0.5 + 8 / scale, 18 / scale);
      if (Math.hypot(wx - unitPos.x, wy - unitPos.y) <= unitHitR) {
        return 'unit';
      }
      return 'none';
    },
    [getTransform, unitPos.x, unitPos.y, draftPx]
  );

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button === 1) {
      e.preventDefault();
      dragModeRef.current = 'pan';
      panOriginRef.current = { cx: e.clientX, cy: e.clientY, px: pan.x, py: pan.y };
      return;
    }
    if (e.button !== 0) return;
    const w = screenToWorld(e.clientX, e.clientY);
    const zone = hitTestUnit(w.x, w.y);
    if (zone === 'handle') {
      dragModeRef.current = 'resize';
    } else if (zone === 'unit') {
      dragModeRef.current = 'move';
      dragOffsetRef.current = { x: w.x - unitPos.x, y: w.y - unitPos.y };
    } else if (zoom > 1.01) {
      dragModeRef.current = 'pan';
      panOriginRef.current = { cx: e.clientX, cy: e.clientY, px: pan.x, py: pan.y };
    } else {
      // Clicking anywhere on the map moves the preview unit there for fast lane/gap checks
      setUnitPos({
        x: Math.max(24, Math.min(arenaW - 24, Math.round(w.x))),
        y: Math.max(24, Math.min(arenaH - 24, Math.round(w.y))),
      });
      dragModeRef.current = 'move';
      dragOffsetRef.current = { x: 0, y: 0 };
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const mode = dragModeRef.current;
    if (mode === 'pan') {
      const o = panOriginRef.current;
      setPan({
        x: Math.round(o.px + (e.clientX - o.cx)),
        y: Math.round(o.py + (e.clientY - o.cy)),
      });
      return;
    }

    const w = screenToWorld(e.clientX, e.clientY);
    if (mode === 'resize') {
      const dist = Math.hypot(w.x - unitPos.x, w.y - unitPos.y);
      setDraftPx(clampArenaUnitSizePx(dist * 2));
      return;
    }
    if (mode === 'move') {
      setUnitPos({
        x: Math.max(24, Math.min(arenaW - 24, Math.round(w.x - dragOffsetRef.current.x))),
        y: Math.max(24, Math.min(arenaH - 24, Math.round(w.y - dragOffsetRef.current.y))),
      });
      return;
    }

    setHoverZone(hitTestUnit(w.x, w.y));
  };

  const handleMouseUp = () => {
    dragModeRef.current = null;
  };

  // Non-passive cursor-centered wheel zoom (Shift+Wheel resizes unit directly)
  const wheelHandlerRef = useRef<(e: WheelEvent) => void>(() => {});
  wheelHandlerRef.current = (e: WheelEvent) => {
    e.preventDefault();
    if (!canvasEl) return;
    if (e.shiftKey) {
      const delta = e.deltaY < 0 ? 4 : -4;
      setDraftPx((prev) => clampArenaUnitSizePx(prev + delta));
      return;
    }

    const rect = canvasEl.getBoundingClientRect();
    const scaleX = rect.width > 0 && canvasDim.w > 0 ? canvasDim.w / rect.width : 1;
    const scaleY = rect.height > 0 && canvasDim.h > 0 ? canvasDim.h / rect.height : 1;
    const localX = (e.clientX - rect.left) * scaleX;
    const localY = (e.clientY - rect.top) * scaleY;
    const { scale, fitScale, ox, oy } = getTransform();

    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number((zoom * factor).toFixed(3))));
    if (nextZoom === zoom) return;

    if (nextZoom <= 1.01) {
      setZoom(1.0);
      setPan({ x: 0, y: 0 });
      return;
    }

    const worldX = (localX - ox) / scale;
    const worldY = (localY - oy) / scale;
    const nextScale = fitScale * nextZoom;
    setZoom(nextZoom);
    setPan({
      x: Math.round(localX - worldX * nextScale - (canvasDim.w - arenaW * nextScale) * 0.5),
      y: Math.round(localY - worldY * nextScale - (canvasDim.h - arenaH * nextScale) * 0.5),
    });
  };

  useEffect(() => {
    if (!open || !canvasEl) return;
    const onWheel = (e: WheelEvent) => wheelHandlerRef.current(e);
    canvasEl.addEventListener('wheel', onWheel, { passive: false });
    return () => canvasEl.removeEventListener('wheel', onWheel);
  }, [open, canvasEl]);

  const compareOptions = useMemo(() => {
    return Object.values(allUnits)
      .filter((u) => !unit || u.unitClass !== unit.unitClass)
      .map((u) => ({
        unit: u,
        resolvedPx: resolveArenaUnitSizePx(u.unitClass, u.unitSizePx, u.isBase, u.weightClass),
      }))
      .sort((a, b) => {
        if (a.unit.isBase !== b.unit.isBase) return a.unit.isBase ? -1 : 1;
        return b.resolvedPx - a.resolvedPx || a.unit.unitClass.localeCompare(b.unit.unitClass);
      });
  }, [allUnits, unit]);

  const mapSelectOptions = useMemo(
    () =>
      maps.map((m) => ({
        value: String(m.id),
        label: m.name,
        metaRight: `${m.width}×${m.height}`,
      })),
    [maps]
  );

  const compareSelectOptions = useMemo(
    () => [
      { value: NO_COMPARE_VALUE, label: 'None' },
      ...compareOptions.map(({ unit: opt, resolvedPx }) => ({
        value: opt.unitClass,
        label: opt.displayName || formatUnitClassName(opt.unitClass),
        badge: opt.isBase ? 'BASE' : `${opt.weightClass}W`,
        metaRight: `${Math.round(resolvedPx)}px`,
      })),
    ],
    [compareOptions]
  );

  const deltaPx = draftPx - initialUnitPx;
  const widthPct = ((draftPx / arenaW) * 100).toFixed(2);
  const heightPct = ((draftPx / arenaH) * 100).toFixed(2);
  const spriteThumb = unit ? getUnitSpriteUrl(unit.unitClass) : null;

  const cursorClass =
    hoverZone === 'handle'
      ? 'cursor-ew-resize'
      : hoverZone === 'unit'
      ? 'cursor-grab active:cursor-grabbing'
      : zoom > 1.01
      ? 'cursor-move'
      : 'cursor-crosshair';

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !saving) onClose();
      }}
    >
      <DialogContent
        showCloseButton={!saving}
        className="sm:max-w-[840px] max-h-[92vh] border-0 bg-transparent p-0 shadow-none"
      >
        <TacticalFrame
          variant="bulkhead"
          chamfer="md"
          accent="cyan"
          className="max-h-[92vh] shadow-[4px_4px_0px_#000000]"
          contentClassName="flex flex-col max-h-[92vh] overflow-y-auto p-4 gap-3 bg-[var(--spa-surface-bulkhead)] text-[var(--spa-text-primary)]"
        >
          <DialogHeader className="pr-8 border-b-2 border-[var(--spa-border-dim)] pb-2.5">
            <div className="flex items-center gap-2">
              {spriteThumb && (
                <img src={spriteThumb} alt="" className="size-6 object-contain shrink-0" />
              )}
              <DialogTitle className="text-sm text-[var(--spa-cyan)] flex items-center gap-2">
                <span>[UNIT MAP SCALE]</span>
                {unit && (
                  <span className="text-[var(--spa-text-primary)] font-semibold normal-case tracking-normal">
                    · {unit.displayName || formatUnitClassName(unit.unitClass)}
                  </span>
                )}
              </DialogTitle>
              {unit && (
                <span className="px-1.5 py-0.5 rounded-none border border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] font-mono text-[9px] font-bold uppercase text-[var(--spa-text-secondary)]">
                  [{unit.weightClass}W]
                </span>
              )}
              {deltaPx !== 0 && (
                <span
                  className={cn(
                    'px-1.5 py-0.5 rounded-none font-mono text-[9px] font-bold uppercase spa-tabular',
                    deltaPx > 0
                      ? 'bg-[var(--spa-emerald)] text-[#06070a]'
                      : 'bg-[var(--spa-danger)] text-[#06070a]'
                  )}
                >
                  [{deltaPx > 0 ? `+${deltaPx}` : deltaPx}px]
                </span>
              )}
            </div>
            <DialogDescription className="font-mono text-[10px] text-[var(--spa-text-secondary)]">
              Scaled 1:1 to Arena map aspect ratio ({arenaW}×{arenaH} world px). Drag hull to test
              lanes, drag edge handle or Shift+Scroll to resize, Scroll to zoom toward cursor.
            </DialogDescription>
          </DialogHeader>

          {/* Top Map & Comparison Toolbar */}
          <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] uppercase font-bold text-[var(--spa-text-muted)]">
                [MAP]
              </span>
              <div className="w-52">
                <TacticalSelect
                  compact
                  searchable
                  accent="cyan"
                  ariaLabel="Select Reference Arena Map"
                  disabled={loadingMaps || maps.length === 0}
                  value={selectedMap ? String(selectedMap.id) : ''}
                  placeholder={loadingMaps ? 'Loading maps...' : 'Default 3200×1800'}
                  options={mapSelectOptions}
                  onValueChange={(val) => {
                    const id = Number(val);
                    if (Number.isInteger(id) && id > 0) setSelectedMapId(id);
                  }}
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[10px] uppercase font-bold text-[var(--spa-text-muted)]">
                [COMPARE]
              </span>
              <div className="w-48">
                <TacticalSelect
                  compact
                  searchable
                  accent="magenta"
                  ariaLabel="Select Comparison Unit"
                  value={compareUnitClass}
                  options={compareSelectOptions}
                  onValueChange={setCompareUnitClass}
                />
              </div>
            </div>

            <div className="inline-flex items-center gap-1.5 h-7 px-2 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-border-dim)]">
              <span className="text-[10px] font-mono font-bold uppercase text-[var(--spa-amber)]">
                [HITBOX]
              </span>
              <TacticalSwitch
                size="sm"
                accent="amber"
                checked={showHitbox}
                onCheckedChange={setShowHitbox}
                ariaLabel="Toggle hitbox preview"
              />
            </div>

            <div className="flex items-center gap-1 ml-auto">
              <DeckIconButton
                size="sm"
                variant="outline"
                onClick={() =>
                  setZoom((z) => {
                    const n = Math.max(MIN_ZOOM, Number((z / 1.25).toFixed(2)));
                    if (n <= 1.01) setPan({ x: 0, y: 0 });
                    return n;
                  })
                }
                aria-label="Zoom out map"
              >
                <ZoomOut className="size-3.5" />
              </DeckIconButton>
              <DeckButton
                size="sm"
                variant="outline"
                onClick={() => {
                  setZoom(1.0);
                  setPan({ x: 0, y: 0 });
                }}
              >
                <Maximize2 className="size-3" />
                <span className="spa-tabular">{Math.round(zoom * 100)}%</span>
              </DeckButton>
              <DeckIconButton
                size="sm"
                variant="outline"
                onClick={() =>
                  setZoom((z) => Math.min(MAX_ZOOM, Number((z * 1.25).toFixed(2))))
                }
                aria-label="Zoom in map"
              >
                <ZoomIn className="size-3.5" />
              </DeckIconButton>
            </div>
          </div>

          {/* Full-Map Aspect-Ratio Scaled Preview Canvas */}
          <div className="w-full bg-[var(--spa-bg-obsidian)] border-2 border-[var(--spa-border-dim)] p-1.5">
            <div
              ref={setContainerEl}
              className="relative w-full h-[360px] sm:h-[410px] max-h-[48vh] min-h-[240px] overflow-hidden"
            >
              <canvas
                ref={setCanvasEl}
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUp}
                onMouseLeave={handleMouseUp}
                className={cn('block w-full h-full select-none', cursorClass)}
              />

              <div className="pointer-events-none absolute bottom-1.5 left-2 px-2 py-0.5 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] text-[9px] font-mono text-[var(--spa-text-secondary)]">
                Drag hull to test gaps · Drag edge handle or Shift+Scroll to resize · Scroll to zoom
              </div>

              <button
                type="button"
                onClick={() => setUnitPos({ x: arenaW * 0.5, y: arenaH * 0.5 })}
                title="Center unit on map"
                className="absolute bottom-1.5 right-2 inline-flex items-center gap-1 px-2 py-0.5 bg-[var(--spa-surface-well)] hover:bg-[var(--spa-cyan)] hover:text-[#06070a] border border-[var(--spa-border-dim)] text-[9px] font-mono font-bold uppercase text-[var(--spa-text-secondary)] spa-snap cursor-pointer"
              >
                <Crosshair className="size-2.5" />
                <span>Center</span>
              </button>
            </div>
          </div>

          {/* Size Slider + Direct Pixel Controls + Revert / Default + Ratio Readout */}
          <div className="flex flex-col gap-2.5 p-3 bg-[var(--spa-surface-well)] border-2 border-[var(--spa-border-dim)]">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="w-36 shrink-0">
                <TacticalNumberInput
                  value={draftPx}
                  min={MIN_SPA_UNIT_SIZE_PX}
                  max={MAX_SPA_UNIT_SIZE_PX}
                  step={2}
                  integer
                  unit="PX"
                  size="sm"
                  showSteppers
                  dirty={deltaPx !== 0}
                  ariaLabel="Unit size in pixels"
                  onCommit={(next) => setDraftPx(clampArenaUnitSizePx(next))}
                />
              </div>

              <div className="flex-1 min-w-[160px] px-1">
                <SliderPrimitive.Root
                  value={draftPx}
                  min={MIN_SPA_UNIT_SIZE_PX}
                  max={MAX_SPA_UNIT_SIZE_PX}
                  step={2}
                  onValueChange={(val) => {
                    const next = Array.isArray(val) ? Number(val[0]) : Number(val);
                    if (Number.isFinite(next)) setDraftPx(clampArenaUnitSizePx(next));
                  }}
                  className="w-full"
                >
                  <SliderPrimitive.Control className="relative flex w-full touch-none items-center select-none">
                    <SliderPrimitive.Track className="relative h-3 grow overflow-hidden rounded-none bg-[var(--spa-surface-well)] w-full">
                      <SliderPrimitive.Indicator className="relative h-full overflow-hidden">
                        <SkinChrome slot="progress-fill" tone="cyan" className="inset-y-[2px]" />
                      </SliderPrimitive.Indicator>
                      <SkinChrome slot="slider-track" tone="cyan" className="z-10" />
                    </SliderPrimitive.Track>
                    <SliderPrimitive.Thumb
                      aria-label="Unit diameter in pixels"
                      className="relative flex items-center justify-center w-3.5 h-5 shrink-0 cursor-pointer rounded-none border-0 bg-transparent outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/75"
                    >
                      <SkinChrome slot="slider-thumb" tone="cyan" />
                    </SliderPrimitive.Thumb>
                  </SliderPrimitive.Control>
                </SliderPrimitive.Root>
              </div>

              {deltaPx !== 0 && (
                <DeckButton
                  size="sm"
                  variant="amber"
                  onClick={() => setDraftPx(initialUnitPx)}
                >
                  <RotateCcw className="size-3" />
                  <span>Revert ({initialUnitPx}px)</span>
                </DeckButton>
              )}

              <DeckButton
                size="sm"
                variant="outline"
                onClick={() => setDraftPx(baseDefaultPx)}
              >
                <RotateCcw className="size-3" />
                <span>Default ({baseDefaultPx}px)</span>
              </DeckButton>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-[var(--spa-text-secondary)] pt-1.5 border-t border-[var(--spa-border-dim)] spa-tabular">
              <div className="flex flex-wrap items-center gap-3">
                <span>
                  DIAMETER: <strong className="text-[var(--spa-cyan)]">{draftPx} px</strong>
                </span>
                <span>
                  HITBOX RADIUS: <strong className="text-[var(--spa-amber)]">{hitboxRadius} px</strong>
                </span>
                <span>
                  MAP RATIO:{' '}
                  <strong className="text-[var(--spa-text-primary)]">
                    {widthPct}% W · {heightPct}% H
                  </strong>
                </span>
              </div>
              <span className="text-[var(--spa-text-muted)]">
                RANGE: {MIN_SPA_UNIT_SIZE_PX}–{MAX_SPA_UNIT_SIZE_PX} PX
              </span>
            </div>
          </div>

          {saveError && (
            <div className="px-3 py-2 rounded-none border-2 border-[var(--spa-danger)] bg-[var(--spa-danger-dim)] font-mono text-[11px] font-semibold text-[var(--spa-danger)]">
              {saveError}
            </div>
          )}

          <DialogFooter className="gap-2 pt-1">
            <DeckButton size="md" variant="outline" disabled={saving} onClick={onClose}>
              Cancel
            </DeckButton>
            <DeckButton
              size="md"
              variant="cyan"
              disabled={saving}
              onClick={() => {
                onApply(draftPx);
                onClose();
              }}
            >
              Apply to Draft
            </DeckButton>
            {onApplyAndSave && (
              <DeckButton
                size="md"
                variant="primary"
                disabled={saving}
                onClick={async () => {
                  setSaveError(null);
                  try {
                    const res = await onApplyAndSave(draftPx);
                    if (res !== false) {
                      onClose();
                    } else {
                      setSaveError('Save failed — review error details and try again.');
                    }
                  } catch (err) {
                    setSaveError(
                      err instanceof Error ? err.message : 'Failed to save unit scale'
                    );
                  }
                }}
              >
                <Save className="size-3.5" />
                <span>{saving ? 'SAVING...' : 'Apply & Save'}</span>
              </DeckButton>
            )}
          </DialogFooter>
        </TacticalFrame>
      </DialogContent>
    </Dialog>
  );
};
