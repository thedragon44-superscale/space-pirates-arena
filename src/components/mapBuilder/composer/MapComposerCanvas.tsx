// src/components/mapBuilder/composer/MapComposerCanvas.tsx
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Layers,
  Map as MapIcon,
  Play,
  Plus,
  Save,
  SlidersHorizontal,
  Square,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useHotkeys } from 'react-hotkeys-hook';
import { ARENA_SEAT_COLORS, getDefaultCornerAnchors } from '../../../config/arenaSeats';
import { drawCommandBasePreset } from '../../../renderer/commandBasePresets';
import { EnvBlueprint } from '../../../services/envService';
import { MapType } from '../../../services/mapService';
import { SPAResource } from '../../../services/spaService';
import {
  RenderableEnvObject,
  blueprintToRenderableEnvObject,
  buildResourceColorMap,
  drawEnvLayer,
} from '../../../utils/envRenderer';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { EditorPlacement, MAP_TYPE_META } from './composerTypes';

export interface MapComposerCanvasProps {
  hasActiveMap: boolean;
  editingMapId: number | null;
  mapType: MapType;
  mapName: string;
  arenaW: number;
  arenaH: number;
  baseUnitRadiusPx: number;
  baseOffloadRadiusPx: number;
  savedMapCount: number;
  placements: EditorPlacement[];
  bpById: Map<number, EnvBlueprint>;
  resources?: Record<string, SPAResource>;
  brushBlueprintId: number | null;
  selectedIdx: number | null;
  saving: boolean;
  dirty: boolean;
  propertiesOpen: boolean;
  objectsModalOpen: boolean;
  hotkeysDisabled?: boolean;
  boundsRef: React.RefObject<HTMLDivElement | null>;
  onSelectIdx: (idx: number | null) => void;
  onPlaceAt: (posX: number, posY: number) => number | null;
  onAddObject: () => void;
  onPatchPlacement: (idx: number, patch: Partial<EditorPlacement>) => void;
  onRemovePlacement: (idx: number) => void;
  onOpenNewModal: () => void;
  onOpenLibraryModal: () => void;
  onToggleProperties: () => void;
  onToggleObjectsModal: () => void;
  onSaveMap: () => void;
  children?: React.ReactNode;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 6.0;

function resolvePlacementPositions(
  placements: EditorPlacement[],
  tick: number,
  previewMotion: boolean,
  arenaW: number,
  arenaH: number
): Map<string, { x: number; y: number }> {
  const posByKey = new Map<string, { x: number; y: number }>();
  for (const p of placements) {
    if (!p.parentKey) {
      let x = p.posX + p.velX * tick;
      let y = p.posY + p.velY * tick;
      if (previewMotion) {
        x = ((x % arenaW) + arenaW) % arenaW;
        y = ((y % arenaH) + arenaH) % arenaH;
      }
      posByKey.set(p.localKey, { x, y });
    }
  }
  for (const p of placements) {
    if (p.parentKey) {
      const parentPos = posByKey.get(p.parentKey);
      if (parentPos && p.orbitRadius > 0) {
        const ang = p.angle + tick * (p.orbitSpeed || 0.005);
        posByKey.set(p.localKey, {
          x: parentPos.x + Math.cos(ang) * p.orbitRadius,
          y: parentPos.y + Math.sin(ang) * p.orbitRadius,
        });
      } else {
        posByKey.set(p.localKey, { x: p.posX, y: p.posY });
      }
    }
  }
  return posByKey;
}

function isInteractiveControlTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(
    target.closest(
      'button, a, input, textarea, select, [role="button"], [role="switch"], [role="combobox"], [role="dialog"]'
    )
  );
}

export const MapComposerCanvas: React.FC<MapComposerCanvasProps> = ({
  hasActiveMap,
  editingMapId,
  mapType,
  mapName,
  arenaW,
  arenaH,
  baseUnitRadiusPx,
  baseOffloadRadiusPx,
  savedMapCount,
  placements,
  bpById,
  resources,
  brushBlueprintId,
  selectedIdx,
  saving,
  dirty,
  propertiesOpen,
  objectsModalOpen,
  hotkeysDisabled = false,
  boundsRef,
  onSelectIdx,
  onPlaceAt,
  onAddObject,
  onPatchPlacement,
  onRemovePlacement,
  onOpenNewModal,
  onOpenLibraryModal,
  onToggleProperties,
  onToggleObjectsModal,
  onSaveMap,
  children,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [canvasSize, setCanvasSize] = useState({ width: 1024, height: 640 });
  const [zoom, setZoom] = useState<number>(1.0);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [spaceDown, setSpaceDown] = useState<boolean>(false);
  const [previewMotion, setPreviewMotion] = useState<boolean>(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const draggingIdxRef = useRef<number | null>(null);
  const dragOffsetRef = useRef({ x: 0, y: 0 });
  const panningRef = useRef<{
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const previewTickRef = useRef<number>(0);

  // Sync canvas dimensions to full workspace bounds
  useEffect(() => {
    const el = boundsRef.current;
    if (!el) return;
    const sync = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setCanvasSize({ width: Math.floor(r.width), height: Math.floor(r.height) });
      }
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [boundsRef]);

  // Reset camera & motion preview when switching maps or dimensions dramatically
  useEffect(() => {
    setPreviewMotion(false);
    setZoom(1.0);
    setPan({ x: 0, y: 0 });
  }, [editingMapId, hasActiveMap]);

  // Release pan state on window blur or when a modal disables canvas hotkeys
  useEffect(() => {
    if (hotkeysDisabled) setSpaceDown(false);
  }, [hotkeysDisabled]);

  useEffect(() => {
    const handleBlur = () => setSpaceDown(false);
    window.addEventListener('blur', handleBlur);
    return () => window.removeEventListener('blur', handleBlur);
  }, []);

  // Keyboard shortcuts: Space hold-to-pan (split keydown/keyup hooks) + Delete/Backspace selected placement
  useHotkeys(
    'space',
    (e) => {
      if (!e.repeat) setSpaceDown(true);
    },
    {
      enabled: !hotkeysDisabled,
      preventDefault: true,
      keydown: true,
      keyup: false,
      ignoreEventWhen: (e) => isInteractiveControlTarget(e.target),
    }
  );

  useHotkeys(
    'space',
    () => setSpaceDown(false),
    {
      enabled: !hotkeysDisabled,
      keydown: false,
      keyup: true,
      enableOnFormTags: true,
    }
  );

  const canDeleteSelectedPlacement = Boolean(
    !hotkeysDisabled && hasActiveMap && !previewMotion && selectedIdx !== null
  );
  useHotkeys(
    'delete, backspace',
    () => {
      if (selectedIdx === null) return;
      onRemovePlacement(selectedIdx);
    },
    {
      enabled: canDeleteSelectedPlacement,
      preventDefault: true,
      ignoreEventWhen: (e) => e.repeat || isInteractiveControlTarget(e.target),
    }
  );

  const getTransform = useCallback(() => {
    const pad = 32;
    const safeW = Math.max(400, arenaW);
    const safeH = Math.max(400, arenaH);
    const fitScale = Math.max(
      0.01,
      Math.min(
        Math.max(1, canvasSize.width - pad * 2) / safeW,
        Math.max(1, canvasSize.height - pad * 2) / safeH
      )
    );
    const scale = fitScale * zoom;
    const ox = (canvasSize.width - safeW * scale) / 2 + pan.x;
    const oy = (canvasSize.height - safeH * scale) / 2 + pan.y;
    return { scale, ox, oy };
  }, [canvasSize.width, canvasSize.height, arenaW, arenaH, zoom, pan.x, pan.y]);

  const screenToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
      const { scale, ox, oy } = getTransform();
      return {
        x: (clientX - rect.left - ox) / scale,
        y: (clientY - rect.top - oy) / scale,
      };
    },
    [getTransform]
  );

  const getPlacementRadius = useCallback(
    (p: EditorPlacement, bp?: EnvBlueprint): number => {
      const baseR =
        bp?.objectType === 'command_base' ? baseUnitRadiusPx : bp?.boundingRadius || 80;
      return baseR * (p.scale || 1);
    },
    [baseUnitRadiusPx]
  );

  const hitTestPlacement = useCallback(
    (wx: number, wy: number): number | null => {
      const { scale } = getTransform();
      const minScreenHitWorld = 16 / Math.max(0.001, scale);
      const posByKey = resolvePlacementPositions(placements, 0, false, arenaW, arenaH);
      for (let i = placements.length - 1; i >= 0; i--) {
        const p = placements[i];
        const bp = bpById.get(p.blueprintId);
        const pos = posByKey.get(p.localKey) || { x: p.posX, y: p.posY };
        const r = Math.max(minScreenHitWorld, getPlacementRadius(p, bp) * 0.85);
        if (Math.hypot(wx - pos.x, wy - pos.y) <= r) return i;
      }
      return null;
    },
    [placements, bpById, arenaW, arenaH, getTransform, getPlacementRadius]
  );

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    // Middle-click or Space+left-click pans the viewport
    if (e.button === 1 || (e.button === 0 && spaceDown)) {
      e.preventDefault();
      panningRef.current = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        originX: pan.x,
        originY: pan.y,
      };
      return;
    }

    if (!hasActiveMap || previewMotion) return;
    const w = screenToWorld(e.clientX, e.clientY);

    if (e.button === 2) {
      const hit = hitTestPlacement(w.x, w.y);
      if (hit !== null) {
        onRemovePlacement(hit);
      }
      return;
    }
    if (e.button !== 0) return;

    const hit = hitTestPlacement(w.x, w.y);
    if (hit !== null) {
      const hitP = placements[hit];
      const posByKey = resolvePlacementPositions(placements, 0, false, arenaW, arenaH);
      const visualPos = posByKey.get(hitP.localKey) || { x: hitP.posX, y: hitP.posY };
      draggingIdxRef.current = hit;
      dragOffsetRef.current = { x: w.x - visualPos.x, y: w.y - visualPos.y };
      onSelectIdx(hit);
    } else if (
      brushBlueprintId !== null &&
      w.x >= 0 &&
      w.x <= arenaW &&
      w.y >= 0 &&
      w.y <= arenaH
    ) {
      const clampedX = Math.max(40, Math.min(arenaW - 40, Math.round(w.x)));
      const clampedY = Math.max(40, Math.min(arenaH - 40, Math.round(w.y)));
      const newIdx = onPlaceAt(clampedX, clampedY);
      if (newIdx !== null) {
        draggingIdxRef.current = newIdx;
        dragOffsetRef.current = { x: 0, y: 0 };
      }
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (panningRef.current) {
      const st = panningRef.current;
      setPan({
        x: Math.round(st.originX + (e.clientX - st.startClientX)),
        y: Math.round(st.originY + (e.clientY - st.startClientY)),
      });
      return;
    }

    if (!hasActiveMap || previewMotion) return;
    const w = screenToWorld(e.clientX, e.clientY);

    if (draggingIdxRef.current !== null) {
      const idx = draggingIdxRef.current;
      const dragged = placements[idx];
      if (dragged?.parentKey && dragged.orbitRadius > 0) {
        const posByKey = resolvePlacementPositions(placements, 0, false, arenaW, arenaH);
        const parentPos = posByKey.get(dragged.parentKey);
        if (parentPos) {
          const targetX = w.x - dragOffsetRef.current.x;
          const targetY = w.y - dragOffsetRef.current.y;
          const dx = targetX - parentPos.x;
          const dy = targetY - parentPos.y;
          onPatchPlacement(idx, {
            orbitRadius: Math.max(20, Math.round(Math.hypot(dx, dy))),
            angle: Number(Math.atan2(dy, dx).toFixed(3)),
          });
          return;
        }
      }
      onPatchPlacement(idx, {
        posX: Math.max(20, Math.min(arenaW - 20, Math.round(w.x - dragOffsetRef.current.x))),
        posY: Math.max(20, Math.min(arenaH - 20, Math.round(w.y - dragOffsetRef.current.y))),
      });
      return;
    }

    setHoveredIdx(hitTestPlacement(w.x, w.y));
  };

  const handleMouseUp = () => {
    panningRef.current = null;
    draggingIdxRef.current = null;
  };

  const handleWheelRef = useRef<(e: WheelEvent) => void>(() => {});
  handleWheelRef.current = (e: WheelEvent) => {
    e.preventDefault();
    if (!hasActiveMap || previewMotion) return;
    const w = screenToWorld(e.clientX, e.clientY);
    const targetIdx = draggingIdxRef.current ?? hitTestPlacement(w.x, w.y);
    if (targetIdx !== null && placements[targetIdx]) {
      const delta = e.deltaY < 0 ? 0.08 : -0.08;
      const nextScale = Math.max(
        0.2,
        Math.min(4.0, Number((placements[targetIdx].scale + delta).toFixed(2)))
      );
      onPatchPlacement(targetIdx, { scale: nextScale });
      if (selectedIdx !== targetIdx) onSelectIdx(targetIdx);
    } else {
      setZoom((z) =>
        Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number((z * (e.deltaY < 0 ? 1.15 : 0.87)).toFixed(2))))
      );
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => handleWheelRef.current(e);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);

  // Render Arena Canvas using shared envRenderer.ts
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;

    const render = (now: number) => {
      const dpr = window.devicePixelRatio || 1;
      const targetW = Math.round(canvasSize.width * dpr);
      const targetH = Math.round(canvasSize.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      if (previewMotion) previewTickRef.current++;
      else previewTickRef.current = 0;
      const tick = previewTickRef.current;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = '#03060c';
      ctx.fillRect(0, 0, canvasSize.width, canvasSize.height);

      if (hasActiveMap) {
        const { scale, ox, oy } = getTransform();

        ctx.save();
        ctx.translate(ox, oy);
        ctx.scale(scale, scale);

        ctx.fillStyle = '#070d1a';
        ctx.fillRect(0, 0, arenaW, arenaH);

        // Arena Grid
        const step = arenaW > 5000 ? 1000 : 200;
        ctx.strokeStyle = 'rgba(56,189,248,0.08)';
        ctx.lineWidth = 1 / scale;
        for (let gx = step; gx < arenaW; gx += step) {
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, arenaH);
          ctx.stroke();
        }
        for (let gy = step; gy < arenaH; gy += step) {
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(arenaW, gy);
          ctx.stroke();
        }

        // Center Crosshair
        ctx.strokeStyle = 'rgba(56,189,248,0.18)';
        ctx.beginPath();
        ctx.moveTo(arenaW / 2, 0);
        ctx.lineTo(arenaW / 2, arenaH);
        ctx.moveTo(0, arenaH / 2);
        ctx.lineTo(arenaW, arenaH / 2);
        ctx.stroke();

        // Arena Boundary
        ctx.strokeStyle =
          mapType === 'arena' ? 'rgba(251,191,36,0.55)' : 'rgba(56,189,248,0.48)';
        ctx.lineWidth = 2 / scale;
        ctx.strokeRect(0, 0, arenaW, arenaH);

        const hasPlacedCommandBases = placements.some(
          (p) => bpById.get(p.blueprintId)?.objectType === 'command_base'
        );

        // Fallback 4-Corner Anchor Guides ONLY when no Command Bases are placed yet
        if (mapType === 'arena' && !hasPlacedCommandBases) {
          const inset = Math.min(175, arenaW * 0.14, arenaH * 0.18);
          const safeR = baseOffloadRadiusPx;
          const cornerGuides = getDefaultCornerAnchors(arenaW, arenaH, inset);
          for (let gIdx = 0; gIdx < cornerGuides.length; gIdx++) {
            const g = cornerGuides[gIdx];
            ctx.save();
            ctx.fillStyle = `${g.seat.color}0d`;
            ctx.strokeStyle = `${g.seat.color}44`;
            ctx.lineWidth = 1.5 / scale;
            ctx.setLineDash([6 / scale, 5 / scale]);
            ctx.beginPath();
            ctx.arc(g.x, g.y, safeR, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.fillStyle = `${g.seat.color}aa`;
            ctx.font = `700 ${11 / scale}px ui-monospace, monospace`;
            ctx.textAlign = 'center';
            ctx.fillText(`DEFAULT S${gIdx + 1}`, g.x, g.y + 4 / scale);
            ctx.restore();
          }
        }

        // Resolve preview world coordinates (including parent-child orbital moons)
        const keyToId = new Map<string, number>();
        placements.forEach((p, idx) => keyToId.set(p.localKey, idx + 1));

        const posByKey = resolvePlacementPositions(placements, tick, previewMotion, arenaW, arenaH);

        // Build shared RenderableEnvObjects (skip command_base — drawn with procedural base presets)
        const colorByResourceEnum = buildResourceColorMap(resources);
        const renderables: RenderableEnvObject[] = [];
        placements.forEach((p, idx) => {
          const bp = bpById.get(p.blueprintId);
          if (!bp || bp.objectType === 'command_base') return;
          const pos = posByKey.get(p.localKey) || { x: p.posX, y: p.posY };
          const spin = previewMotion ? bp.motionProfile.spin_rate * tick : 0;
          const parentObjId = p.parentKey ? keyToId.get(p.parentKey) ?? 0 : 0;
          renderables.push(
            blueprintToRenderableEnvObject({
              id: idx + 1,
              blueprint: bp,
              posX: pos.x,
              posY: pos.y,
              scale: p.scale,
              angle: p.angle + spin,
              velX: p.velX,
              velY: p.velY,
              parentObjectId: parentObjId,
              orbitRadius: p.orbitRadius,
              resources,
            })
          );
        });

        // Draw identical soft + solid celestial layers via shared envRenderer.ts
        drawEnvLayer(ctx, renderables, 'soft', now, arenaW, arenaH, colorByResourceEnum);
        drawEnvLayer(ctx, renderables, 'solid', now, arenaW, arenaH, colorByResourceEnum);

        // Draw placed Command Base aesthetic presets + seat-colored offload safe-zone rings
        placements.forEach((p) => {
          const bp = bpById.get(p.blueprintId);
          if (!bp || bp.objectType !== 'command_base') return;
          const pos = posByKey.get(p.localKey) || { x: p.posX, y: p.posY };
          const seatIdx = p.seatIndex ?? 0;
          const seatColor = ARENA_SEAT_COLORS[seatIdx] ?? '#22d3ee';
          const placementScale = p.scale || 1;
          const baseDrawR = baseUnitRadiusPx * placementScale;
          const offloadR = baseOffloadRadiusPx * placementScale;
          const spin = previewMotion ? bp.motionProfile.spin_rate * tick : 0;

          ctx.save();
          ctx.fillStyle = `${seatColor}10`;
          ctx.strokeStyle = `${seatColor}66`;
          ctx.lineWidth = 1.5 / scale;
          ctx.setLineDash([6 / scale, 5 / scale]);
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, offloadR, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();

          drawCommandBasePreset(
            ctx,
            bp.visualPreset || 'dread_sphere',
            pos.x,
            pos.y,
            baseDrawR,
            seatColor,
            now,
            1,
            p.angle + spin
          );

          ctx.save();
          ctx.fillStyle = seatColor;
          ctx.font = `700 ${11 / scale}px ui-monospace, monospace`;
          ctx.textAlign = 'center';
          ctx.fillText(
            `S${seatIdx + 1} · ${bp.name.toUpperCase()}`,
            pos.x,
            pos.y - baseDrawR - 14 / scale
          );
          ctx.restore();
        });

        // Draw orbital guide rings, selection highlight halos & #N labels
        placements.forEach((p, idx) => {
          const bp = bpById.get(p.blueprintId);
          const pos = posByKey.get(p.localKey) || { x: p.posX, y: p.posY };
          const isSel = idx === selectedIdx;
          const isHov = idx === hoveredIdx;
          const br = getPlacementRadius(p, bp);

          if (p.parentKey && p.orbitRadius > 0) {
            const parentPos = posByKey.get(p.parentKey);
            if (parentPos) {
              ctx.save();
              ctx.strokeStyle = isSel ? 'rgba(251, 191, 36, 0.65)' : 'rgba(251, 191, 36, 0.28)';
              ctx.lineWidth = (isSel ? 1.8 : 1.1) / scale;
              ctx.setLineDash([6 / scale, 5 / scale]);
              ctx.beginPath();
              ctx.arc(parentPos.x, parentPos.y, p.orbitRadius, 0, Math.PI * 2);
              ctx.stroke();
              ctx.setLineDash([]);
              ctx.restore();
            }
          }

          if (isSel || isHov) {
            ctx.save();
            ctx.strokeStyle = isSel ? '#38bdf8' : 'rgba(226, 232, 240, 0.45)';
            ctx.lineWidth = (isSel ? 2.5 : 1.5) / scale;
            ctx.setLineDash([7 / scale, 4 / scale]);
            ctx.beginPath();
            ctx.arc(pos.x, pos.y, br + (isSel ? 8 / scale : 4 / scale), 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();
          }

          ctx.fillStyle = isSel ? '#7dd3fc' : '#cbd5e1';
          ctx.font = `${isSel ? 800 : 700} ${11 / scale}px ui-monospace, monospace`;
          ctx.textAlign = 'center';
          ctx.fillText(
            `#${idx + 1} ${bp?.name || `BP #${p.blueprintId}`}`,
            pos.x,
            pos.y + br + 16 / scale
          );
        });

        ctx.restore();
      } else {
        // Subtle background grid when no map is open
        ctx.strokeStyle = 'rgba(148,163,184,0.05)';
        ctx.lineWidth = 1;
        for (let gx = 0; gx < canvasSize.width; gx += 48) {
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, canvasSize.height);
          ctx.stroke();
        }
        for (let gy = 0; gy < canvasSize.height; gy += 48) {
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(canvasSize.width, gy);
          ctx.stroke();
        }
      }

      ctx.restore();

      if (previewMotion && hasActiveMap) {
        rafId = requestAnimationFrame(render);
      }
    };

    render(performance.now());
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [
    hasActiveMap,
    mapType,
    canvasSize,
    arenaW,
    arenaH,
    baseUnitRadiusPx,
    baseOffloadRadiusPx,
    placements,
    bpById,
    resources,
    selectedIdx,
    hoveredIdx,
    previewMotion,
    getTransform,
    getPlacementRadius,
  ]);

  const brushBp = brushBlueprintId !== null ? bpById.get(brushBlueprintId) ?? null : null;

  return (
    <div className="relative flex flex-col flex-1 min-h-0 w-full bg-[var(--spa-bg-void)] select-none overflow-hidden font-mono">
      {/* Unified Canvas-First Top Toolbar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-[var(--spa-bg-surface)] border-b border-[var(--spa-border-subtle)] text-xs text-[var(--spa-text-secondary)] z-20">
        {/* Left: New Map, Load Map, Active Map Identity & Save */}
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <Button
            type="button"
            size="sm"
            onClick={onOpenNewModal}
            className="h-7 rounded-none px-3 bg-[var(--spa-cyan)] hover:bg-[var(--spa-cyan-hi)] text-slate-950 font-display text-xs font-bold uppercase tracking-[0.1em] transition-colors duration-75 ease-linear cursor-pointer shrink-0"
          >
            <Plus className="size-3.5" />
            <span>New Map</span>
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onOpenLibraryModal}
            className="h-7 rounded-none px-2.5 bg-[var(--spa-bg-well)] hover:bg-[var(--spa-bg-elevated)] border-[var(--spa-border-subtle)] text-[var(--spa-text-primary)] font-mono text-[11px] font-semibold transition-colors duration-75 ease-linear cursor-pointer shrink-0"
          >
            <MapIcon className="size-3.5" />
            <span>Load ({savedMapCount})</span>
          </Button>

          {hasActiveMap && (
            <>
              <div className="h-4 w-px bg-[var(--spa-border-subtle)] mx-0.5 hidden sm:block" />

              <div className="flex items-center gap-2 min-w-0">
                <span className="font-display text-sm font-bold text-[var(--spa-text-primary)] truncate max-w-[200px]">
                  {mapName || 'Untitled Sector'}
                </span>
                <Badge
                  variant="outline"
                  className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono font-bold uppercase bg-[var(--spa-bg-well)] border-[var(--spa-border-subtle)] shrink-0"
                  style={{ color: MAP_TYPE_META[mapType].accent }}
                >
                  {MAP_TYPE_META[mapType].short}
                </Badge>
                <Badge
                  variant="outline"
                  className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono font-bold bg-[var(--spa-bg-well)] border-[var(--spa-border-subtle)] text-[var(--spa-cyan)] shrink-0 tabular-nums"
                >
                  {editingMapId ? `#${editingMapId}` : 'DRAFT'}
                </Badge>
                <span className="text-[10px] text-[var(--spa-text-secondary)] hidden lg:inline shrink-0 tabular-nums">
                  {arenaW}×{arenaH} · {placements.length} placed
                </span>
              </div>

              <Button
                type="button"
                size="sm"
                variant={dirty ? 'default' : 'outline'}
                disabled={saving || !mapName.trim()}
                onClick={onSaveMap}
                className={cn(
                  'h-7 rounded-none px-2.5 font-display text-xs font-bold uppercase tracking-[0.1em] transition-colors duration-75 ease-linear cursor-pointer shrink-0',
                  dirty
                    ? 'bg-[var(--spa-cyan)] hover:bg-[var(--spa-cyan-hi)] text-slate-950'
                    : 'bg-[var(--spa-bg-well)] hover:bg-[var(--spa-bg-elevated)] border-[var(--spa-border-subtle)] text-[var(--spa-text-primary)]'
                )}
              >
                <Save className="size-3" />
                <span>{saving ? 'Saving...' : dirty ? 'Save*' : 'Save'}</span>
              </Button>
            </>
          )}
        </div>

        {/* Right: Object Placement, Floating Modal Toggles, Zoom & Preview */}
        {hasActiveMap && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={previewMotion || brushBlueprintId === null}
              onClick={onAddObject}
              className="h-7 rounded-none px-2.5 bg-[var(--spa-cyan)]/14 hover:bg-[var(--spa-cyan)]/26 border-[var(--spa-cyan)]/45 text-[var(--spa-cyan)] font-mono font-semibold text-[11px] transition-colors duration-75 ease-linear cursor-pointer"
              title={brushBp ? `Place ${brushBp.name} on the arena` : 'Select a blueprint first'}
            >
              <Plus className="size-3" />
              <span>Add Object</span>
            </Button>

            <div className="h-4 w-px bg-[var(--spa-border-subtle)] mx-0.5" />

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onToggleProperties}
              className={cn(
                'h-7 rounded-none px-2.5 font-mono text-[11px] font-semibold transition-colors duration-75 ease-linear cursor-pointer',
                propertiesOpen
                  ? 'bg-[var(--spa-cyan)]/18 border-[var(--spa-cyan)]/65 text-[var(--spa-cyan)] hover:bg-[var(--spa-cyan)]/28'
                  : 'bg-[var(--spa-bg-well)] hover:bg-[var(--spa-bg-elevated)] border-[var(--spa-border-subtle)] text-[var(--spa-text-secondary)]'
              )}
              title="Toggle Map Properties window"
            >
              <SlidersHorizontal className="size-3" />
              <span>Map Properties</span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onToggleObjectsModal}
              className={cn(
                'h-7 rounded-none px-2.5 font-mono text-[11px] font-semibold transition-colors duration-75 ease-linear cursor-pointer',
                objectsModalOpen
                  ? 'bg-[var(--spa-amber)]/18 border-[var(--spa-amber)]/65 text-[var(--spa-amber)] hover:bg-[var(--spa-amber)]/28'
                  : 'bg-[var(--spa-bg-well)] hover:bg-[var(--spa-bg-elevated)] border-[var(--spa-border-subtle)] text-[var(--spa-text-secondary)]'
              )}
              title="Toggle Map Objects window"
            >
              <Layers className="size-3" />
              <span>Map Objects</span>
            </Button>

            <div className="h-4 w-px bg-[var(--spa-border-subtle)] mx-0.5 hidden md:block" />

            {/* Zoom Controls */}
            <div className="inline-flex items-center">
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="outline"
                      onClick={() =>
                        setZoom((z) => Math.max(MIN_ZOOM, Number((z - 0.25).toFixed(2))))
                      }
                      aria-label="Zoom out"
                      className="h-7 w-7 rounded-none bg-[var(--spa-bg-well)] hover:bg-[var(--spa-bg-elevated)] border-[var(--spa-border-subtle)] text-[var(--spa-text-primary)] transition-colors duration-75 ease-linear cursor-pointer"
                    />
                  }
                >
                  <ZoomOut className="size-3.5" />
                </TooltipTrigger>
                <TooltipContent side="bottom" className="font-mono text-[10px]">
                  Zoom Out
                </TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setZoom(1.0);
                        setPan({ x: 0, y: 0 });
                      }}
                      className="h-7 rounded-none px-2 -mx-px bg-[var(--spa-bg-well)] hover:bg-[var(--spa-bg-elevated)] border-[var(--spa-border-subtle)] text-[var(--spa-text-primary)] font-mono text-[11px] tabular-nums transition-colors duration-75 ease-linear cursor-pointer"
                    />
                  }
                >
                  {zoom === 1 && pan.x === 0 && pan.y === 0 ? 'Fit' : `${Math.round(zoom * 100)}%`}
                </TooltipTrigger>
                <TooltipContent side="bottom" className="font-mono text-[10px]">
                  Reset Zoom &amp; Center Arena
                </TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="outline"
                      onClick={() =>
                        setZoom((z) => Math.min(MAX_ZOOM, Number((z + 0.25).toFixed(2))))
                      }
                      aria-label="Zoom in"
                      className="h-7 w-7 rounded-none bg-[var(--spa-bg-well)] hover:bg-[var(--spa-bg-elevated)] border-[var(--spa-border-subtle)] text-[var(--spa-text-primary)] transition-colors duration-75 ease-linear cursor-pointer"
                    />
                  }
                >
                  <ZoomIn className="size-3.5" />
                </TooltipTrigger>
                <TooltipContent side="bottom" className="font-mono text-[10px]">
                  Zoom In
                </TooltipContent>
              </Tooltip>
            </div>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setPreviewMotion((v) => !v)}
              className={cn(
                'h-7 rounded-none px-2.5 font-mono font-bold text-[11px] transition-colors duration-75 ease-linear cursor-pointer',
                previewMotion
                  ? 'bg-[var(--spa-emerald)]/18 border-[var(--spa-emerald)] text-[var(--spa-emerald)] hover:bg-[var(--spa-emerald)]/28'
                  : 'bg-[var(--spa-bg-well)] border-[var(--spa-border-subtle)] text-[var(--spa-text-primary)] hover:bg-[var(--spa-bg-elevated)]'
              )}
            >
              {previewMotion ? <Square className="size-3" /> : <Play className="size-3" />}
              <span>{previewMotion ? 'Stop Motion' : 'Preview Orbits & Drift'}</span>
            </Button>
          </div>
        )}
      </div>

      {/* Full-Bleed Arena Canvas & Floating Modal Bounds */}
      <div ref={boundsRef} className="relative flex-1 min-h-0 w-full overflow-hidden">
        <canvas
          ref={canvasRef}
          style={{ width: canvasSize.width, height: canvasSize.height }}
          className={`block ${
            spaceDown
              ? 'cursor-grab active:cursor-grabbing'
              : !hasActiveMap || previewMotion
              ? 'cursor-default'
              : hoveredIdx !== null
              ? 'cursor-grab'
              : 'cursor-crosshair'
          }`}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onContextMenu={(e) => e.preventDefault()}
        />

        {/* Empty Canvas Prompt when no map is currently loaded */}
        {!hasActiveMap && (
          <div className="absolute inset-0 flex items-center justify-center p-6 pointer-events-none">
            <div className="pointer-events-auto max-w-md w-full bg-[var(--spa-bg-surface)] border border-[var(--spa-cyan)]/45 rounded-none p-6 text-center flex flex-col items-center gap-3.5 shadow-2xl">
              <div className="size-12 rounded-none bg-[var(--spa-cyan)]/15 border border-[var(--spa-cyan)]/45 text-[var(--spa-cyan)] flex items-center justify-center">
                <MapIcon className="size-6" />
              </div>
              <div>
                <h3 className="font-display text-xl font-bold uppercase tracking-[0.1em] text-[var(--spa-text-primary)]">
                  Sector Map Canvas
                </h3>
                <p className="text-xs font-sans text-[var(--spa-text-secondary)] mt-1">
                  Pick a new map preset or load an existing saved sector from PostgreSQL to start
                  placing celestial objects.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1 w-full">
                <Button
                  type="button"
                  size="sm"
                  onClick={onOpenNewModal}
                  className="h-8 rounded-none px-4 bg-[var(--spa-cyan)] hover:bg-[var(--spa-cyan-hi)] text-slate-950 font-display text-xs font-bold uppercase tracking-[0.1em] transition-colors duration-75 ease-linear cursor-pointer"
                >
                  <Plus className="size-3.5" />
                  <span>New Map Preset</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={onOpenLibraryModal}
                  className="h-8 rounded-none px-3.5 bg-[var(--spa-bg-well)] hover:bg-[var(--spa-bg-elevated)] border-[var(--spa-border-subtle)] text-[var(--spa-text-primary)] font-mono text-xs font-semibold transition-colors duration-75 ease-linear cursor-pointer"
                >
                  <MapIcon className="size-3.5" />
                  <span>Load Saved ({savedMapCount})</span>
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Draggable Map Properties & Map Objects Modals */}
        {children}

        {/* Hint bar */}
        {hasActiveMap && (
          <div className="pointer-events-none absolute bottom-3 left-3 px-2.5 py-1.5 rounded-none bg-[var(--spa-bg-well)] border border-[var(--spa-border-subtle)] text-[11px] text-[var(--spa-text-secondary)] z-10">
            {previewMotion
              ? 'Live arena preview: orbital moons, spin & drift trajectories'
              : brushBp
              ? `Click arena to place "${brushBp.name}" · Drag to move · Scroll object to scale or empty space to zoom · Space/Middle-drag to pan · Right-click or Del to remove`
              : 'Create an object blueprint in Tab 1 first to place objects on this map'}
          </div>
        )}
      </div>
    </div>
  );
};
