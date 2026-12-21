// src/components/common/MapPreviewCanvas.tsx
// Static one-shot 2D scale-model map thumbnail renderer shared across MapPickerModal
// and ArenaMapModeCard. Redraws only when map geometry or container size changes (no 60Hz loop).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ARENA_SEAT_COLORS } from '../../config/arenaSeats';
import type { MapDefinition, MapResourceShare } from '../../services/mapService';
import {
  DEFAULT_RESOURCE_COLORS,
  RenderableEnvObject,
  blueprintToRenderableEnvObject,
  drawEnvLayer,
} from '../../utils/envRenderer';
import { resolveNarrativeMediaUrl } from '../../utils/mediaUrl';
import { cn } from '@/lib/utils';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

const RESOURCE_LABELS: Record<string, string> = {
  metal: 'Metal',
  ore: 'Ore',
  isotope: 'Isotope',
  plasma_gas: 'Plasma Gas',
  graviton_core: 'Graviton Core',
};

const RESOURCE_KEY_TO_DEFAULT_COLOR: Record<string, string> = {
  metal: DEFAULT_RESOURCE_COLORS[1],
  ore: DEFAULT_RESOURCE_COLORS[2],
  isotope: DEFAULT_RESOURCE_COLORS[3],
  plasma_gas: DEFAULT_RESOURCE_COLORS[4],
  graviton_core: DEFAULT_RESOURCE_COLORS[5],
};

export function formatResourceName(resourceKey: string, displayName?: string): string {
  if (displayName && displayName.trim()) return displayName.trim();
  const known = RESOURCE_LABELS[resourceKey];
  if (known) return known;
  return resourceKey
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function getResourceDotColor(share: MapResourceShare): string {
  if (share.colorHex && share.colorHex.trim()) return share.colorHex;
  return RESOURCE_KEY_TO_DEFAULT_COLOR[share.resourceKey] || '#94a3b8';
}

function getContrastTextClass(hex: string): string {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (full.length !== 6) return 'text-slate-950';
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return 'text-slate-950';
  // Relative perceived brightness (YIQ)
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;
  return brightness >= 145 ? 'text-slate-950' : 'text-white';
}

export interface MapResourceProfileStripProps {
  profile?: MapResourceShare[];
  className?: string;
  compact?: boolean;
}

export const MapResourceProfileStrip: React.FC<MapResourceProfileStripProps> = ({
  profile,
  className,
  compact = false,
}) => {
  const active = useMemo(
    () => (profile || []).filter((s) => s.spawnPercent > 0),
    [profile]
  );

  if (active.length === 0) return null;

  return (
    <div
      className={cn(
        'absolute left-2 top-1/2 -translate-y-1/2 z-10 flex flex-col gap-1',
        className
      )}
    >
      {active.map((share) => {
        const bg = getResourceDotColor(share);
        const textCls = getContrastTextClass(bg);
        const label = formatResourceName(share.resourceKey, share.displayName);
        const iconUrl = resolveNarrativeMediaUrl(share.imageAssetKey);
        return (
          <Tooltip key={share.resourceKey}>
            <TooltipTrigger
              render={
                <span
                  className={cn(
                    'rounded-full inline-flex items-center justify-center font-mono font-black leading-none border border-black/55 shadow-[0_2px_6px_rgba(0,0,0,0.75)] tabular-nums select-none',
                    compact ? 'size-5 text-[7px]' : 'size-6 text-[8px]',
                    textCls
                  )}
                  style={{ backgroundColor: bg }}
                />
              }
            >
              {Math.round(share.spawnPercent)}
            </TooltipTrigger>
            <TooltipContent side="right" className="font-mono text-[10px]">
              <span className="inline-flex items-center gap-1.5">
                {iconUrl ? (
                  <img
                    src={iconUrl}
                    alt={label}
                    className="size-4 object-contain shrink-0"
                  />
                ) : (
                  <span
                    className="size-2 rounded-full inline-block shrink-0"
                    style={{ backgroundColor: bg }}
                  />
                )}
                <span className="font-semibold text-white">{label}</span>
                <span className="text-slate-300 tabular-nums">{share.spawnPercent}%</span>
              </span>
            </TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
};

export interface MapPreviewCanvasProps {
  map: MapDefinition | null;
  className?: string;
  paddingPx?: number;
}

export const MapPreviewCanvas: React.FC<MapPreviewCanvasProps> = ({
  map,
  className,
  paddingPx = 10,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const measure = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(0, Math.round(rect.width));
      const h = Math.max(0, Math.round(rect.height));
      setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };

    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const resourceEnumByKey = useMemo<Record<string, number>>(() => {
    const enumMap: Record<string, number> = {
      metal: 1,
      ore: 2,
      isotope: 3,
      plasma_gas: 4,
      graviton_core: 5,
    };
    for (const share of map?.resourceProfile || []) {
      if (share.enumCode && share.enumCode > 0) {
        enumMap[share.resourceKey] = share.enumCode;
      }
    }
    return enumMap;
  }, [map?.resourceProfile]);

  const renderables = useMemo<RenderableEnvObject[]>(() => {
    if (!map?.placements || map.placements.length === 0) return [];
    const out: RenderableEnvObject[] = [];
    for (let i = 0; i < map.placements.length; i++) {
      const p = map.placements[i];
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
          resourceEnumByKey,
        })
      );
    }
    return out;
  }, [map?.placements, resourceEnumByKey]);

  const colorByResourceEnum = useMemo<Record<number, string>>(() => {
    const merged: Record<number, string> = { ...DEFAULT_RESOURCE_COLORS };
    for (const share of map?.resourceProfile || []) {
      const code = share.enumCode || resourceEnumByKey[share.resourceKey];
      if (code && share.colorHex) {
        merged[code] = share.colorHex;
      }
    }
    return merged;
  }, [map?.resourceProfile, resourceEnumByKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || size.w <= 0 || size.h <= 0) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(size.w * dpr));
    canvas.height = Math.max(1, Math.floor(size.h * dpr));

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Deep space background
    ctx.fillStyle = '#03060f';
    ctx.fillRect(0, 0, size.w, size.h);

    // Faint backdrop grid
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
    ctx.lineWidth = 1;
    const gridStep = 20;
    for (let gx = gridStep; gx < size.w; gx += gridStep) {
      ctx.beginPath();
      ctx.moveTo(gx + 0.5, 0);
      ctx.lineTo(gx + 0.5, size.h);
      ctx.stroke();
    }
    for (let gy = gridStep; gy < size.h; gy += gridStep) {
      ctx.beginPath();
      ctx.moveTo(0, gy + 0.5);
      ctx.lineTo(size.w, gy + 0.5);
      ctx.stroke();
    }
    ctx.restore();

    if (!map) return;

    const arenaW = Math.max(200, map.width || 3200);
    const arenaH = Math.max(200, map.height || 1800);
    const pad = Math.min(paddingPx, Math.floor(Math.min(size.w, size.h) * 0.15));
    const availW = Math.max(1, size.w - pad * 2);
    const availH = Math.max(1, size.h - pad * 2);
    const scale = Math.min(availW / arenaW, availH / arenaH);
    const drawW = arenaW * scale;
    const drawH = arenaH * scale;
    const offsetX = (size.w - drawW) * 0.5;
    const offsetY = (size.h - drawH) * 0.5;

    // Subtle arena footprint frame
    ctx.save();
    ctx.fillStyle = 'rgba(8, 15, 32, 0.55)';
    ctx.fillRect(offsetX, offsetY, drawW, drawH);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.lineWidth = 1;
    ctx.strokeRect(offsetX + 0.5, offsetY + 0.5, drawW - 1, drawH - 1);
    ctx.restore();

    // Scale-model celestial environment layers (soft -> solid)
    ctx.save();
    ctx.beginPath();
    ctx.rect(offsetX, offsetY, drawW, drawH);
    ctx.clip();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    drawEnvLayer(ctx, renderables, 'soft', 0, arenaW, arenaH, colorByResourceEnum);
    drawEnvLayer(ctx, renderables, 'solid', 0, arenaW, arenaH, colorByResourceEnum);

    // Seat anchors (base / flagship spawn points)
    const anchors = map.seatAnchors || [];
    const outerR = Math.max(48, 7.5 / scale);
    const innerR = Math.max(22, 3.2 / scale);
    const strokeW = Math.max(8, 1.5 / scale);

    for (const anchor of anchors) {
      const color = ARENA_SEAT_COLORS[anchor.seatIndex] || '#22d3ee';
      ctx.save();
      ctx.translate(anchor.posX, anchor.posY);

      // Translucent halo (globalAlpha works with any valid CSS color format)
      ctx.save();
      ctx.globalAlpha = 0.17;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(0, 0, outerR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Crisp anchor ring
      ctx.strokeStyle = color;
      ctx.lineWidth = strokeW;
      ctx.beginPath();
      ctx.arc(0, 0, outerR, 0, Math.PI * 2);
      ctx.stroke();

      // Bright center core
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, innerR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }, [map, renderables, colorByResourceEnum, size.w, size.h, paddingPx]);

  return (
    <div ref={containerRef} className={cn('relative w-full h-full overflow-hidden', className)}>
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
};
