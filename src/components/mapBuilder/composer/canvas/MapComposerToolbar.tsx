// src/components/mapBuilder/composer/canvas/MapComposerToolbar.tsx
import React from 'react';
import {
  Grid2x2,
  Layers,
  Map as MapIcon,
  MousePointer2,
  Play,
  Plus,
  PlusCircle,
  Redo2,
  Save,
  SlidersHorizontal,
  Square,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { EnvBlueprint } from '../../../../services/envService';
import type { MapType } from '../../../../services/mapService';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { ChamferButton } from '@/components/ui/tactical';
import type { CanvasToolMode } from '../../shared/editorHotkeys';
import { MAP_TYPE_META } from '../composerTypes';
import { MAX_ZOOM, MIN_ZOOM } from './canvasGeometry';

export interface MapComposerToolbarProps {
  hasActiveMap: boolean;
  editingMapId: number | null;
  mapType: MapType;
  mapName: string;
  arenaW: number;
  arenaH: number;
  placementCount: number;
  savedMapCount: number;
  brushBlueprintId: number | null;
  brushBp: EnvBlueprint | null;
  toolMode: CanvasToolMode;
  onChangeToolMode: (mode: CanvasToolMode) => void;
  snapGrid: number;
  onCycleSnapGrid: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  saving: boolean;
  dirty: boolean;
  propertiesOpen: boolean;
  objectsModalOpen: boolean;
  zoom: number;
  pan: { x: number; y: number };
  onZoomChange: React.Dispatch<React.SetStateAction<number>>;
  onResetView: () => void;
  previewMotion: boolean;
  onTogglePreviewMotion: () => void;
  onOpenNewModal: () => void;
  onOpenLibraryModal: () => void;
  onSaveMap: () => void;
  onAddObject: () => void;
  onToggleProperties: () => void;
  onToggleObjectsModal: () => void;
}

export const MapComposerToolbar: React.FC<MapComposerToolbarProps> = ({
  hasActiveMap,
  editingMapId,
  mapType,
  mapName,
  arenaW,
  arenaH,
  placementCount,
  savedMapCount,
  brushBlueprintId,
  brushBp,
  toolMode,
  onChangeToolMode,
  snapGrid,
  onCycleSnapGrid,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  saving,
  dirty,
  propertiesOpen,
  objectsModalOpen,
  zoom,
  pan,
  onZoomChange,
  onResetView,
  previewMotion,
  onTogglePreviewMotion,
  onOpenNewModal,
  onOpenLibraryModal,
  onSaveMap,
  onAddObject,
  onToggleProperties,
  onToggleObjectsModal,
}) => {
  return (
    <div className="relative shrink-0 flex flex-wrap items-center justify-between gap-2 px-5 sm:px-7 py-2 bg-[var(--spa-bg-obsidian)] text-xs text-[var(--spa-text-secondary)] z-20 overflow-hidden">
      <span aria-hidden="true" className="spa-rail-top-bg" />
      {/* Left: New Map, Load Map, Active Map Identity & Save */}
      <div className="relative z-10 flex flex-wrap items-center gap-2 min-w-0">
        <ChamferButton
          type="button"
          size="xs"
          variant="primary"
          onClick={onOpenNewModal}
          className="shrink-0"
        >
          <Plus className="size-3.5" />
          <span>New Map</span>
        </ChamferButton>

        <ChamferButton
          type="button"
          size="xs"
          variant="telemetry"
          onClick={onOpenLibraryModal}
          className="shrink-0"
        >
          <MapIcon className="size-3.5" />
          <span>Load ({savedMapCount})</span>
        </ChamferButton>

        {hasActiveMap && (
          <>
            <div className="h-4 w-px bg-[var(--spa-border-dim)] mx-0.5 hidden sm:block" />

            <div className="flex items-center gap-2 min-w-0">
              <span className="font-display text-sm font-bold text-[var(--spa-text-primary)] truncate max-w-[200px]">
                {mapName || 'Untitled Sector'}
              </span>
              <Badge
                variant="outline"
                className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono font-bold uppercase bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] shrink-0"
                style={{ color: MAP_TYPE_META[mapType].accent }}
              >
                {MAP_TYPE_META[mapType].short}
              </Badge>
              <Badge
                variant="outline"
                className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono font-bold bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-cyan)] shrink-0 tabular-nums"
              >
                {editingMapId ? `#${editingMapId}` : 'DRAFT'}
              </Badge>
              <span className="text-[10px] text-[var(--spa-text-secondary)] hidden lg:inline shrink-0 tabular-nums">
                {arenaW}×{arenaH} · {placementCount} placed
              </span>
            </div>

            <ChamferButton
              type="button"
              size="xs"
              variant={dirty ? 'primary' : 'telemetry'}
              disabled={saving || !mapName.trim()}
              onClick={onSaveMap}
              className="shrink-0"
            >
              <Save className="size-3" />
              <span>{saving ? 'Saving...' : dirty ? 'Save*' : 'Save'}</span>
            </ChamferButton>
          </>
        )}
      </div>

      {/* Right: Object Placement, Floating Modal Toggles, Zoom & Preview */}
      {hasActiveMap && (
        <div className="relative z-10 flex flex-wrap items-center gap-1.5">
          {/* Explicit Select / Place Tool Toggle */}
          <div
            role="radiogroup"
            aria-label="Arena Canvas Tool Mode"
            className="inline-flex items-center p-0.5 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)]"
          >
            <button
              type="button"
              role="radio"
              aria-checked={toolMode === 'select'}
              disabled={previewMotion}
              onClick={() => onChangeToolMode('select')}
              title="Select, drag & scale placed objects (V)"
              className={cn(
                'h-6 px-2 inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider transition-colors duration-75 ease-linear cursor-pointer',
                toolMode === 'select'
                  ? 'bg-[var(--spa-cyan)]/22 text-[var(--spa-cyan)] border border-[var(--spa-cyan)]/55'
                  : 'text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] border border-transparent'
              )}
            >
              <MousePointer2 className="size-3" />
              <span>Select (V)</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={toolMode === 'place'}
              disabled={previewMotion}
              onClick={() => onChangeToolMode('place')}
              title={
                brushBp
                  ? `Click anywhere inside arena to place ${brushBp.name} (P)`
                  : 'Place mode (P)'
              }
              className={cn(
                'h-6 px-2 inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider transition-colors duration-75 ease-linear cursor-pointer',
                toolMode === 'place'
                  ? 'bg-[var(--spa-amber)]/22 text-[var(--spa-amber)] border border-[var(--spa-amber)]/55'
                  : 'text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] border border-transparent'
              )}
            >
              <PlusCircle className="size-3" />
              <span>Place (P)</span>
            </button>
          </div>

          {/* Undo / Redo */}
          <div className="inline-flex items-center">
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="outline"
                    disabled={!canUndo || previewMotion}
                    onClick={onUndo}
                    aria-label="Undo"
                    className="h-7 w-7 rounded-none bg-[var(--spa-surface-well)] hover:bg-[var(--spa-surface-smoked-hover)] border-[var(--spa-border-dim)] text-[var(--spa-text-primary)] transition-colors duration-75 ease-linear cursor-pointer"
                  />
                }
              >
                <Undo2 className="size-3.5" />
              </TooltipTrigger>
              <TooltipContent side="bottom" className="font-mono text-[10px]">
                Undo (Ctrl+Z)
              </TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="outline"
                    disabled={!canRedo || previewMotion}
                    onClick={onRedo}
                    aria-label="Redo"
                    className="h-7 w-7 rounded-none -ml-px bg-[var(--spa-surface-well)] hover:bg-[var(--spa-surface-smoked-hover)] border-[var(--spa-border-dim)] text-[var(--spa-text-primary)] transition-colors duration-75 ease-linear cursor-pointer"
                  />
                }
              >
                <Redo2 className="size-3.5" />
              </TooltipTrigger>
              <TooltipContent side="bottom" className="font-mono text-[10px]">
                Redo (Ctrl+Shift+Z)
              </TooltipContent>
            </Tooltip>
          </div>

          {/* Snap Grid Cycle */}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onCycleSnapGrid}
            title="Cycle placement & drag snap grid (Off / 50px / 100px)"
            className={cn(
              'h-7 rounded-none px-2 font-mono text-[11px] tabular-nums transition-colors duration-75 ease-linear cursor-pointer',
              snapGrid > 0
                ? 'bg-[var(--spa-cyan)]/18 border-[var(--spa-cyan)]/60 text-[var(--spa-cyan)] hover:bg-[var(--spa-cyan)]/28'
                : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)]'
            )}
          >
            <Grid2x2 className="size-3" />
            <span>{snapGrid > 0 ? `Snap ${snapGrid}px` : 'Snap Off'}</span>
          </Button>

          <ChamferButton
            type="button"
            size="xs"
            variant="telemetry"
            disabled={previewMotion || brushBlueprintId === null}
            onClick={onAddObject}
            title={brushBp ? `Place ${brushBp.name} on the arena` : 'Select a blueprint first'}
          >
            <Plus className="size-3" />
            <span>Add Object</span>
          </ChamferButton>

          <div className="h-4 w-px bg-[var(--spa-border-dim)] mx-0.5" />

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onToggleProperties}
            className={cn(
              'h-7 rounded-none px-2.5 font-mono text-[11px] font-semibold transition-colors duration-75 ease-linear cursor-pointer',
              propertiesOpen
                ? 'bg-[var(--spa-cyan)]/18 border-[var(--spa-cyan)]/65 text-[var(--spa-cyan)] hover:bg-[var(--spa-cyan)]/28'
                : 'bg-[var(--spa-surface-well)] hover:bg-[var(--spa-surface-smoked-hover)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)]'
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
                : 'bg-[var(--spa-surface-well)] hover:bg-[var(--spa-surface-smoked-hover)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)]'
            )}
            title="Toggle Map Objects window"
          >
            <Layers className="size-3" />
            <span>Map Objects</span>
          </Button>

          <div className="h-4 w-px bg-[var(--spa-border-dim)] mx-0.5 hidden md:block" />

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
                      onZoomChange((z) => Math.max(MIN_ZOOM, Number((z - 0.25).toFixed(2))))
                    }
                    aria-label="Zoom out"
                    className="h-7 w-7 rounded-none bg-[var(--spa-surface-well)] hover:bg-[var(--spa-surface-smoked-hover)] border-[var(--spa-border-dim)] text-[var(--spa-text-primary)] transition-colors duration-75 ease-linear cursor-pointer"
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
                    onClick={onResetView}
                    className="h-7 rounded-none px-2 -mx-px bg-[var(--spa-surface-well)] hover:bg-[var(--spa-surface-smoked-hover)] border-[var(--spa-border-dim)] text-[var(--spa-text-primary)] font-mono text-[11px] tabular-nums transition-colors duration-75 ease-linear cursor-pointer"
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
                      onZoomChange((z) => Math.min(MAX_ZOOM, Number((z + 0.25).toFixed(2))))
                    }
                    aria-label="Zoom in"
                    className="h-7 w-7 rounded-none bg-[var(--spa-surface-well)] hover:bg-[var(--spa-surface-smoked-hover)] border-[var(--spa-border-dim)] text-[var(--spa-text-primary)] transition-colors duration-75 ease-linear cursor-pointer"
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
            onClick={onTogglePreviewMotion}
            className={cn(
              'h-7 rounded-none px-2.5 font-mono font-bold text-[11px] transition-colors duration-75 ease-linear cursor-pointer',
              previewMotion
                ? 'bg-[var(--spa-emerald)]/18 border-[var(--spa-emerald)] text-[var(--spa-emerald)] hover:bg-[var(--spa-emerald)]/28'
                : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-primary)] hover:bg-[var(--spa-surface-smoked-hover)]'
            )}
          >
            {previewMotion ? <Square className="size-3" /> : <Play className="size-3" />}
            <span>{previewMotion ? 'Stop Motion' : 'Preview Orbits & Drift'}</span>
          </Button>
        </div>
      )}
    </div>
  );
};

export interface EmptyCanvasOverlayProps {
  savedMapCount: number;
  onOpenNewModal: () => void;
  onOpenLibraryModal: () => void;
}

export const EmptyCanvasOverlay: React.FC<EmptyCanvasOverlayProps> = ({
  savedMapCount,
  onOpenNewModal,
  onOpenLibraryModal,
}) => {
  return (
    <div className="absolute inset-0 flex items-center justify-center p-6 pointer-events-none">
      <div className="pointer-events-auto max-w-md w-full bg-[var(--spa-surface-bulkhead)] border border-[var(--spa-cyan)]/45 rounded-none p-6 text-center flex flex-col items-center gap-3.5 shadow-2xl">
        <div className="size-12 rounded-none bg-[var(--spa-cyan)]/15 border border-[var(--spa-cyan)]/45 text-[var(--spa-cyan)] flex items-center justify-center">
          <MapIcon className="size-6" />
        </div>
        <div>
          <h3 className="font-display text-xl font-bold uppercase tracking-[0.1em] text-[var(--spa-text-primary)]">
            Sector Map Canvas
          </h3>
          <p className="text-xs font-sans text-[var(--spa-text-secondary)] mt-1">
            Pick a new map preset or load an existing saved sector from PostgreSQL to start placing
            celestial objects.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1 w-full">
          <Button
            type="button"
            size="sm"
            onClick={onOpenNewModal}
            className="h-8 rounded-none px-4 bg-[var(--spa-cyan)] hover:bg-[var(--spa-cyan-hot)] text-slate-950 font-display text-xs font-bold uppercase tracking-[0.1em] transition-colors duration-75 ease-linear cursor-pointer"
          >
            <Plus className="size-3.5" />
            <span>New Map Preset</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onOpenLibraryModal}
            className="h-8 rounded-none px-3.5 bg-[var(--spa-surface-well)] hover:bg-[var(--spa-surface-smoked-hover)] border-[var(--spa-border-dim)] text-[var(--spa-text-primary)] font-mono text-xs font-semibold transition-colors duration-75 ease-linear cursor-pointer"
          >
            <MapIcon className="size-3.5" />
            <span>Load Saved ({savedMapCount})</span>
          </Button>
        </div>
      </div>
    </div>
  );
};

export interface CanvasHintBarProps {
  previewMotion: boolean;
  brushBp: EnvBlueprint | null;
  toolMode: CanvasToolMode;
}

export const CanvasHintBar: React.FC<CanvasHintBarProps> = ({
  previewMotion,
  brushBp,
  toolMode,
}) => {
  return (
    <div className="pointer-events-none absolute bottom-3 left-3 px-2.5 py-1.5 rounded-none bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] text-[11px] text-[var(--spa-text-secondary)] z-10">
      {previewMotion
        ? 'Live arena preview: orbital moons, spin & drift trajectories'
        : !brushBp
        ? 'Create an object blueprint in Tab 1 first to place objects on this map'
        : toolMode === 'place'
        ? `Place Mode (P): Click arena to place "${brushBp.name}" · Scroll to zoom · Space/Middle-drag to pan · V or Esc for Select`
        : 'Select Mode (V): Drag to move · Drag edge handle or Shift+Scroll to scale · Scroll to zoom · Arrows nudge · Ctrl+D duplicate · Del/Right-click remove'}
    </div>
  );
};
