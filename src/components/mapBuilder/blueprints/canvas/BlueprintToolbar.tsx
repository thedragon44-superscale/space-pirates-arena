// src/components/mapBuilder/blueprints/canvas/BlueprintToolbar.tsx
import React from 'react';
import {
  Crosshair,
  Grid2x2,
  Layers,
  Maximize2,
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
import { ENV_OBJECT_TYPE_META, type EnvBlueprint } from '../../../../services/envService';
import { cn } from '@/lib/utils';
import { SkinChrome } from '@/components/ui/tactical/SkinChrome';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { ChamferButton } from '@/components/ui/tactical';
import type { CanvasToolMode } from '../../shared/editorHotkeys';
import { MAX_ZOOM, MIN_ZOOM } from './blueprintGeometry';

export interface BlueprintToolbarProps {
  blueprint: EnvBlueprint | null;
  editableBlueprintCount: number;
  nodeCount: number;
  boundingRadius: number;
  canAttachMoons: boolean;
  placementLabel: string;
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
  componentsModalOpen: boolean;
  moonsModalOpen: boolean;
  zoom: number;
  onZoomChange: React.Dispatch<React.SetStateAction<number>>;
  onResetView: () => void;
  onFitView: () => void;
  showShipGhost: boolean;
  onToggleShipGhost: () => void;
  showCorridorOverlay: boolean;
  onToggleCorridorOverlay: () => void;
  testShotMode: boolean;
  onToggleTestShot: () => void;
  previewMotion: boolean;
  onTogglePreviewMotion: () => void;
  onOpenNewModal: () => void;
  onOpenLibraryModal: () => void;
  onAddComponent: () => void;
  onToggleProperties: () => void;
  onToggleComponentsModal: () => void;
  onToggleMoonsModal: () => void;
  onSave: () => void;
}

export const BlueprintToolbar: React.FC<BlueprintToolbarProps> = ({
  blueprint,
  editableBlueprintCount,
  nodeCount,
  boundingRadius,
  canAttachMoons,
  placementLabel,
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
  componentsModalOpen,
  moonsModalOpen,
  zoom,
  onZoomChange,
  onResetView,
  onFitView,
  showShipGhost,
  onToggleShipGhost,
  showCorridorOverlay,
  onToggleCorridorOverlay,
  testShotMode,
  onToggleTestShot,
  previewMotion,
  onTogglePreviewMotion,
  onOpenNewModal,
  onOpenLibraryModal,
  onAddComponent,
  onToggleProperties,
  onToggleComponentsModal,
  onToggleMoonsModal,
  onSave,
}) => {
  const meta = blueprint ? ENV_OBJECT_TYPE_META[blueprint.objectType] : null;

  return (
    <div className="relative shrink-0 flex flex-wrap items-center justify-between gap-2 px-5 sm:px-7 py-2 bg-[var(--spa-bg-obsidian)] text-xs text-[var(--spa-text-secondary)] z-20 overflow-hidden">
      <span aria-hidden="true" className="spa-rail-top-bg" />
      {/* Left: Primary Blueprint Actions & Active Object Identity */}
      <div className="relative z-10 flex flex-wrap items-center gap-2 min-w-0">
        <ChamferButton
          type="button"
          size="xs"
          variant="primary"
          onClick={onOpenNewModal}
          className="shrink-0"
        >
          <Plus className="size-3.5" />
          <span>New Celestial Blueprint</span>
        </ChamferButton>

        <ChamferButton
          type="button"
          size="xs"
          variant="telemetry"
          onClick={onOpenLibraryModal}
          className="shrink-0"
        >
          <Layers className="size-3.5" />
          <span>Load ({editableBlueprintCount})</span>
        </ChamferButton>

        {blueprint && meta && (
          <>
            <div className="h-4 w-px bg-[var(--spa-border-dim)] mx-0.5 hidden sm:block" />

            <div className="flex items-center gap-2 min-w-0">
              <span
                className="size-2 rounded-none shrink-0"
                style={{ backgroundColor: meta.color }}
              />
              <span className="font-display text-sm font-bold text-[var(--spa-text-primary)] truncate max-w-[200px]">
                {blueprint.name || 'Untitled Blueprint'}
              </span>
              <Badge
                variant="outline"
                className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono font-bold uppercase bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] shrink-0"
                style={{ color: meta.color }}
              >
                {meta.short}
              </Badge>
              <span className="text-[10px] text-[var(--spa-text-secondary)] hidden lg:inline shrink-0 tabular-nums">
                {blueprint.components.length} parts
                {nodeCount > 0 ? ` · ${nodeCount} nodes` : ''} · R:{boundingRadius}px
              </span>
            </div>

            <ChamferButton
              type="button"
              size="xs"
              variant={dirty ? 'primary' : 'telemetry'}
              disabled={saving || !blueprint.name.trim() || blueprint.components.length === 0}
              onClick={onSave}
              className="shrink-0"
            >
              <Save className="size-3" />
              <span>{saving ? 'Saving...' : dirty ? 'Save*' : 'Save'}</span>
            </ChamferButton>
          </>
        )}
      </div>

      {/* Right: Building Controls, Floating Modal Toggles & Viewport Tools */}
      {blueprint && (
        <div className="relative z-10 flex flex-wrap items-center gap-1.5">
          {/* Explicit Select / Place Tool Toggle */}
          <div
            role="radiogroup"
            aria-label="Canvas Tool Mode"
            className="relative isolate inline-flex items-center gap-0.5 p-1 bg-[var(--spa-surface-well)]"
          >
            <SkinChrome slot="segment-tray" className="z-20" />
            <button
              type="button"
              role="radio"
              aria-checked={toolMode === 'select'}
              disabled={previewMotion}
              onClick={() => onChangeToolMode('select')}
              title="Select, move & resize components (V)"
              className={cn(
                'relative z-10 h-6 px-2 inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider transition-colors duration-75 ease-linear cursor-pointer',
                toolMode === 'select'
                  ? 'text-[var(--spa-cyan)]'
                  : 'text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)]'
              )}
            >
              {toolMode === 'select' && (
                <SkinChrome slot="segment-active" tone="cyan" size="xs" underlay />
              )}
              <span className="relative z-10 size-3.5 shrink-0 inline-flex items-center justify-center">
                <SkinChrome slot="radio" tone={toolMode === 'select' ? 'cyan' : 'none'} />
                {toolMode === 'select' && (
                  <span className="size-1.5 rounded-full bg-[var(--spa-cyan)]" />
                )}
              </span>
              <MousePointer2 className="relative z-10 size-3" />
              <span className="relative z-10">Select (V)</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={toolMode === 'place'}
              disabled={previewMotion}
              onClick={() => onChangeToolMode('place')}
              title={`Click anywhere on canvas to place ${placementLabel} (P)`}
              className={cn(
                'relative z-10 h-6 px-2 inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider transition-colors duration-75 ease-linear cursor-pointer',
                toolMode === 'place'
                  ? 'text-[var(--spa-amber-hot)]'
                  : 'text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)]'
              )}
            >
              {toolMode === 'place' && (
                <SkinChrome slot="segment-active" tone="amber" size="xs" underlay />
              )}
              <span className="relative z-10 size-3.5 shrink-0 inline-flex items-center justify-center">
                <SkinChrome slot="radio" tone={toolMode === 'place' ? 'amber' : 'none'} />
                {toolMode === 'place' && (
                  <span className="size-1.5 rounded-full bg-[var(--spa-amber)]" />
                )}
              </span>
              <PlusCircle className="relative z-10 size-3" />
              <span className="relative z-10">Place (P)</span>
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
            title="Cycle placement & drag snap grid (Off / 10px / 25px)"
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
            disabled={previewMotion}
            onClick={onAddComponent}
            title={`Add ${placementLabel} to this map object (unlimited)`}
          >
            <Plus className="size-3" />
            <span>Add Component</span>
          </ChamferButton>

          <div className="h-4 w-px bg-[var(--spa-border-dim)] mx-0.5" />

          {/* Floating Modal Toggles */}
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
            title="Toggle Map Object Properties window"
          >
            <SlidersHorizontal className="size-3" />
            <span>Properties</span>
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onToggleComponentsModal}
            className={cn(
              'h-7 rounded-none px-2.5 font-mono text-[11px] font-semibold transition-colors duration-75 ease-linear cursor-pointer',
              componentsModalOpen
                ? 'bg-[var(--spa-amber)]/18 border-[var(--spa-amber)]/65 text-[var(--spa-amber)] hover:bg-[var(--spa-amber)]/28'
                : 'bg-[var(--spa-surface-well)] hover:bg-[var(--spa-surface-smoked-hover)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)]'
            )}
            title="Toggle Components window"
          >
            <span>Components</span>
          </Button>

          {canAttachMoons && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onToggleMoonsModal}
              className={cn(
                'h-7 rounded-none px-2.5 font-mono text-[11px] font-semibold transition-colors duration-75 ease-linear cursor-pointer',
                moonsModalOpen
                  ? 'bg-[var(--spa-amber)]/18 border-[var(--spa-amber)]/65 text-[var(--spa-amber)] hover:bg-[var(--spa-amber)]/28'
                  : 'bg-[var(--spa-surface-well)] hover:bg-[var(--spa-surface-smoked-hover)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)]'
              )}
            >
              Moons ({blueprint.orbitingChildren.length})
            </Button>
          )}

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
                      onZoomChange((z) => Math.max(MIN_ZOOM, Number((z - 0.15).toFixed(2))))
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
                {Math.round(zoom * 100)}%
              </TooltipTrigger>
              <TooltipContent side="bottom" className="font-mono text-[10px]">
                Reset Zoom &amp; Pan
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
                      onZoomChange((z) => Math.min(MAX_ZOOM, Number((z + 0.15).toFixed(2))))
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

            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={onFitView}
                    className="h-7 rounded-none px-2 -ml-px bg-[var(--spa-surface-well)] hover:bg-[var(--spa-surface-smoked-hover)] border-[var(--spa-border-dim)] text-[var(--spa-text-primary)] font-mono text-[11px] transition-colors duration-75 ease-linear cursor-pointer"
                  />
                }
              >
                <Maximize2 className="size-3" />
                <span>Fit</span>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="font-mono text-[10px]">
                Fit Blueprint to Viewport
              </TooltipContent>
            </Tooltip>
          </div>

          {/* Visual Helpers & Simulation Toggles */}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onToggleShipGhost}
            className={cn(
              'h-7 rounded-none px-2 font-mono text-[11px] transition-colors duration-75 ease-linear cursor-pointer',
              showShipGhost
                ? 'bg-[var(--spa-cyan)]/18 border-[var(--spa-cyan)]/60 text-[var(--spa-cyan)] hover:bg-[var(--spa-cyan)]/28'
                : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)]'
            )}
          >
            Scale Ghost
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onToggleCorridorOverlay}
            className={cn(
              'h-7 rounded-none px-2 font-mono text-[11px] transition-colors duration-75 ease-linear cursor-pointer',
              showCorridorOverlay
                ? 'bg-[var(--spa-emerald)]/18 border-[var(--spa-emerald)]/60 text-[var(--spa-emerald)] hover:bg-[var(--spa-emerald)]/28'
                : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)]'
            )}
          >
            1W/2W Gaps
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onToggleTestShot}
            className={cn(
              'h-7 rounded-none px-2.5 font-mono font-bold text-[11px] transition-colors duration-75 ease-linear cursor-pointer',
              testShotMode
                ? 'bg-[var(--spa-danger)]/18 border-[var(--spa-danger)] text-[var(--spa-danger)] hover:bg-[var(--spa-danger)]/28'
                : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-primary)] hover:bg-[var(--spa-surface-smoked-hover)]'
            )}
          >
            <Crosshair className="size-3" />
            <span>{testShotMode ? 'Exit Shot' : 'Test Shot'}</span>
          </Button>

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
            <span>{previewMotion ? 'Stop Motion' : 'Preview'}</span>
          </Button>
        </div>
      )}
    </div>
  );
};

export interface BlueprintHintBarProps {
  testShotMode: boolean;
  previewMotion: boolean;
  toolMode: CanvasToolMode;
  placementLabel: string;
}

export const BlueprintHintBar: React.FC<BlueprintHintBarProps> = ({
  testShotMode,
  previewMotion,
  toolMode,
  placementLabel,
}) => {
  return (
    <div className="pointer-events-none absolute bottom-3 left-3 px-2.5 py-1.5 rounded-none bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] text-[11px] text-[var(--spa-text-secondary)] z-10">
      {testShotMode
        ? 'Test Shot Mode: Click & drag from outside the object to trace cover blocking or Rift refraction · Esc to exit'
        : previewMotion
        ? 'Live rigid drift, spin & orbiting moon preview'
        : toolMode === 'place'
        ? `Place Mode (P): Click anywhere to place ${placementLabel} · Scroll to zoom · Space/Middle-drag to pan · V or Esc for Select`
        : 'Select Mode (V): Drag to move · Drag edge handle or Shift+Scroll to resize · Scroll to zoom · Arrows nudge · Ctrl+D duplicate · Del/Right-click remove'}
    </div>
  );
};
