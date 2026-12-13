// src/components/spacePiratesArena/ArenaMapModeCard.tsx
// Unified Skirmish Mode selector & Scale-Model Arena Map Banner card for ArenaLobbyView.
import React from 'react';
import { AlertTriangle, Info, Map as MapIcon } from 'lucide-react';
import { SkirmishMode } from '../../parsers/spacePiratesArenaCodec';
import type { MapDefinition } from '../../services/mapService';
import { cn } from '@/lib/utils';
import { ChamferButton, TacticalFrame } from '@/components/ui/tactical';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  MapPreviewCanvas,
  MapResourceProfileStrip,
} from '../common/MapPreviewCanvas';

export interface SkirmishModeOption {
  value: SkirmishMode;
  label: string;
  dotColor: string;
  description: string;
}

export const SKIRMISH_MODE_OPTIONS: readonly SkirmishModeOption[] = [
  {
    value: SkirmishMode.BaseDefense,
    label: 'Base Defense',
    dotColor: '#00e5ff',
    description:
      'Stationary Command Bases at each map anchor. Requires a map with Base Anchors.',
  },
  {
    value: SkirmishMode.FlagshipBattle,
    label: 'Flagship Battle',
    dotColor: '#ff9d00',
    description: 'Mobile Flagships at each map anchor.',
  },
];

export interface MapModeCompatibility {
  compatible: boolean;
  reason: string | null;
}

export function getMapModeCompatibility(
  map: MapDefinition | null,
  mode: SkirmishMode
): MapModeCompatibility {
  if (!map) {
    return { compatible: false, reason: 'Choose an Arena map' };
  }
  if (mode === SkirmishMode.BaseDefense && (map.baseCount ?? 0) <= 0) {
    return {
      compatible: false,
      reason: 'Selected map has no Base Anchors for Base Defense',
    };
  }
  return { compatible: true, reason: null };
}

export interface ArenaMapModeCardProps {
  selectedMap: MapDefinition | null;
  skirmishMode: SkirmishMode;
  mapSeatCount: number;
  canManageSeats: boolean;
  onSetSkirmishMode?: (mode: SkirmishMode) => void;
  onOpenMapPicker?: () => void;
}

export const ArenaMapModeCard: React.FC<ArenaMapModeCardProps> = React.memo(({
  selectedMap,
  skirmishMode,
  mapSeatCount,
  canManageSeats,
  onSetSkirmishMode,
  onOpenMapPicker,
}) => {
  const activeModeOpt =
    SKIRMISH_MODE_OPTIONS.find((o) => o.value === skirmishMode) ||
    SKIRMISH_MODE_OPTIONS[0];
  const compat = getMapModeCompatibility(selectedMap, skirmishMode);
  const isIncompatibleMap = Boolean(selectedMap && !compat.compatible);

  const seatCount =
    mapSeatCount > 0
      ? mapSeatCount
      : selectedMap?.seatAnchors?.length ?? selectedMap?.baseCount ?? 0;
  const staticCount = selectedMap?.placementCount ?? 0;
  const floatCount = selectedMap?.maxFloatingObjects ?? 0;
  const hasResourceDots = Boolean(
    selectedMap?.resourceProfile?.some((r) => r.spawnPercent > 0)
  );
  const modeDisabled = !canManageSeats || !onSetSkirmishMode;

  return (
    <TacticalFrame
      variant="telemetry"
      chamfer="md"
      accent={isIncompatibleMap ? 'magenta' : 'cyan'}
      contentClassName="p-3 gap-2.5"
    >
      {/* Top Control Strip: Mechanical Interlocking Skirmish Mode Toggles */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-text-secondary)] whitespace-nowrap">
            Skirmish Mode
          </span>
          <Tooltip>
            <TooltipTrigger
              render={
                <span
                  tabIndex={0}
                  aria-label={`${activeModeOpt.label} mode rules`}
                  className="inline-flex items-center justify-center text-[var(--spa-text-muted)] hover:text-[var(--spa-cyan)] spa-snap cursor-help"
                />
              }
            >
              <Info className="size-3.5" />
            </TooltipTrigger>
            <TooltipContent side="top" className="max-w-64 font-mono text-[10px] leading-relaxed">
              <div className="font-display text-xs font-bold uppercase text-white mb-0.5">
                {activeModeOpt.label}
              </div>
              <p className="font-sans text-[11px] text-slate-300">
                {activeModeOpt.description}
              </p>
            </TooltipContent>
          </Tooltip>
        </div>

        <div
          role="radiogroup"
          aria-label="Skirmish Mode"
          className="inline-flex items-center gap-1 p-0.5 spa-surface-well spa-chamfer-sm"
        >
          {SKIRMISH_MODE_OPTIONS.map((opt) => {
            const isActive = activeModeOpt.value === opt.value;
            const isAmber = opt.value === SkirmishMode.FlagshipBattle;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={isActive}
                disabled={modeDisabled}
                onClick={() => onSetSkirmishMode?.(opt.value)}
                className={cn(
                  'relative h-6 px-2.5 inline-flex items-center gap-1.5 spa-chamfer-sm font-display text-[10px] font-bold uppercase tracking-[0.09em] border spa-snap',
                  modeDisabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer',
                  isActive
                    ? isAmber
                      ? 'bg-[var(--spa-amber-dim)] border-[var(--spa-amber)] text-[var(--spa-amber-hot)]'
                      : 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] text-[var(--spa-cyan)]'
                    : 'bg-transparent border-transparent text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] hover:bg-[rgba(16,23,38,0.8)]'
                )}
              >
                <span
                  className="size-1.5 shrink-0"
                  style={{ backgroundColor: opt.dotColor }}
                />
                <span className="whitespace-nowrap">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Map Scale-Model Banner (Locked h-32 Geometry) */}
      {selectedMap ? (
        <div
          className={`relative h-32 w-full spa-chamfer-sm overflow-hidden border spa-snap ${
            isIncompatibleMap
              ? 'border-[var(--spa-danger)]'
              : 'border-[var(--spa-border-cyan)]'
          }`}
        >
          {/* Scale-Model Static Canvas Background */}
          <MapPreviewCanvas
            map={selectedMap}
            className="absolute inset-0"
            paddingPx={10}
          />

          {/* Readability Scrim */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#04070d]/80 via-[#04070d]/18 to-[#04070d]/92" />

          {/* Left Edge: Vertical Resource Profile Strip */}
          <MapResourceProfileStrip profile={selectedMap.resourceProfile} compact />

          {/* Top-Right Overlay: Incompatibility Pill & Faction Seats Badge */}
          {(isIncompatibleMap || seatCount > 0) && (
            <div className="pointer-events-none absolute top-2 right-2.5 z-10 flex items-center gap-1">
              {isIncompatibleMap && compat.reason && (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <span
                        tabIndex={0}
                        aria-label={compat.reason}
                        className="pointer-events-auto h-5 px-1.5 inline-flex items-center gap-1 spa-chamfer-sm bg-[#1d080c]/95 border border-[var(--spa-danger)] text-[#ffb4c2] text-[9px] font-mono font-bold uppercase cursor-help"
                      />
                    }
                  >
                    <AlertTriangle className="size-2.5 text-[var(--spa-danger)] shrink-0" />
                    <span>Incompatible</span>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" className="max-w-64 font-mono text-[10px]">
                    {compat.reason}
                  </TooltipContent>
                </Tooltip>
              )}

              {seatCount > 0 && (
                <span className="h-5 px-1.5 inline-flex items-center spa-chamfer-sm bg-[#04070d]/92 border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] text-[9px] font-mono font-bold spa-tabular">
                  {seatCount}P
                </span>
              )}
            </div>
          )}

          {/* Bottom Overlay: Map Name + Static/Float Split (Left) & Change Map CTA (Right) */}
          <div
            className={`pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-end justify-between gap-2 px-2.5 pb-2 pt-4 ${
              hasResourceDots ? 'pl-9' : ''
            }`}
          >
            <div className="min-w-0">
              <div className="font-display text-base font-bold uppercase tracking-wide text-[var(--spa-text-primary)] truncate leading-tight">
                {selectedMap.name}
              </div>
              <div className="text-[10px] font-mono text-[var(--spa-text-secondary)] spa-tabular mt-0.5">
                <strong className="text-[var(--spa-cyan)]">{staticCount}</strong> Static ·{' '}
                <strong className="text-[var(--spa-amber-hot)]">{floatCount}</strong> Float
              </div>
            </div>

            {canManageSeats && onOpenMapPicker && (
              <ChamferButton
                type="button"
                variant="telemetry"
                size="xs"
                onClick={onOpenMapPicker}
                className="pointer-events-auto shrink-0"
              >
                Change Map
              </ChamferButton>
            )}
          </div>
        </div>
      ) : (
        /* Empty State: No Map Selected */
        <div className="h-32 w-full spa-chamfer-sm border border-dashed border-[var(--spa-border-amber)] bg-[rgba(4,7,13,0.88)] px-4 flex flex-col items-center justify-center gap-2 text-center">
          <div className="flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider text-[var(--spa-amber-hot)]">
            <MapIcon className="size-3.5 shrink-0" />
            <span>No Arena Map Selected</span>
          </div>
          {canManageSeats && onOpenMapPicker && (
            <ChamferButton
              type="button"
              variant="primary"
              size="xs"
              onClick={onOpenMapPicker}
            >
              Choose Map
            </ChamferButton>
          )}
        </div>
      )}
    </TacticalFrame>
  );
});
ArenaMapModeCard.displayName = 'ArenaMapModeCard';
