// src/components/spacePiratesArena/ArenaMapModeCard.tsx
// Unified Skirmish Mode selector & Scale-Model Arena Map Banner card for ArenaLobbyView.
import React from 'react';
import { AlertTriangle, ChevronDown, Info, Map as MapIcon } from 'lucide-react';
import { SkirmishMode } from '../../parsers/spacePiratesArenaCodec';
import type { MapDefinition } from '../../services/mapService';
import type { SPAGameMode } from '../../services/spaService';
import { isMapCompatibleWithGameMode } from './ArenaModePickerModal';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { ChamferButton, SkinChrome, TacticalFrame } from '@/components/ui/tactical';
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
      'Command Base (health = held resource) + mobile Flagship. Harvesters deliver to Base; losing your Flagship locks deploys and rallies survivors to defend.',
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
  mode: SkirmishMode,
  activeGameMode?: SPAGameMode | null
): MapModeCompatibility {
  if (activeGameMode) {
    return isMapCompatibleWithGameMode(map, activeGameMode);
  }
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
  activeGameMode?: SPAGameMode | null;
  mapSeatCount: number;
  canManageSeats: boolean;
  onSetSkirmishMode?: (mode: SkirmishMode) => void;
  onOpenModePicker?: () => void;
  onOpenMapPicker?: () => void;
}

export const ArenaMapModeCard: React.FC<ArenaMapModeCardProps> = React.memo(({
  selectedMap,
  skirmishMode,
  activeGameMode,
  mapSeatCount,
  canManageSeats,
  onSetSkirmishMode,
  onOpenModePicker,
  onOpenMapPicker,
}) => {
  const activeModeOpt =
    SKIRMISH_MODE_OPTIONS.find((o) => o.value === skirmishMode) ||
    SKIRMISH_MODE_OPTIONS[0];
  const modeLabel = activeGameMode?.displayName || activeModeOpt.label;
  const modeDesc = activeGameMode?.description || activeModeOpt.description;
  const modeColor = activeGameMode?.accentColor || activeModeOpt.dotColor;
  const compat = getMapModeCompatibility(selectedMap, skirmishMode, activeGameMode);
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
  const modeDisabled = !canManageSeats || (!onOpenModePicker && !onSetSkirmishMode);

  return (
    <TacticalFrame
      variant="telemetry"
      chamfer="md"
      accent={isIncompatibleMap ? 'magenta' : 'cyan'}
      contentClassName="p-3 gap-2.5"
    >
      {/* Top Control Strip: Clickable "Arena Mode" Card opening Mode Picker Modal */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-text-secondary)] whitespace-nowrap">
            Arena Mode
          </span>
          <Tooltip>
            <TooltipTrigger
              render={
                <span
                  tabIndex={0}
                  aria-label={`${modeLabel} mode rules`}
                  className="inline-flex items-center justify-center text-[var(--spa-text-muted)] hover:text-[var(--spa-cyan)] spa-snap cursor-help"
                />
              }
            >
              <Info className="size-3.5" />
            </TooltipTrigger>
            <TooltipContent side="top" className="max-w-64 font-mono text-[10px] leading-relaxed">
              <div className="font-display text-xs font-bold uppercase text-white mb-0.5">
                {modeLabel}
              </div>
              <p className="font-sans text-[11px] text-slate-300">
                {modeDesc}
              </p>
            </TooltipContent>
          </Tooltip>
        </div>

        <button
          type="button"
          aria-label={`Arena Mode: ${modeLabel}`}
          disabled={modeDisabled}
          onClick={() => {
            if (onOpenModePicker) {
              onOpenModePicker();
            } else if (onSetSkirmishMode) {
              onSetSkirmishMode(
                skirmishMode === SkirmishMode.BaseDefense
                  ? SkirmishMode.FlagshipBattle
                  : SkirmishMode.BaseDefense
              );
            }
          }}
          className={cn(
            'spa-select-trigger-skin relative isolate h-7 pl-6 pr-5 inline-flex items-center justify-between gap-1.5 rounded-none border-0 bg-transparent font-display text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--spa-ink-dark)] [text-shadow:none] spa-snap min-w-0 outline-none select-none',
            modeDisabled
              ? 'opacity-50 cursor-not-allowed'
              : 'cursor-pointer focus-visible:brightness-105'
          )}
        >
          <SkinChrome slot="select-trigger" size="sm" underlay />
          <span className="relative z-10 inline-flex items-center gap-1.5 min-w-0">
            <span
              className="size-2 shrink-0 shadow-[0_0_0_1px_rgba(6,7,10,0.45)]"
              style={{ backgroundColor: modeColor }}
            />
            <span className="truncate max-w-[138px] text-[var(--spa-ink-dark)] font-bold [text-shadow:none]">
              {modeLabel}
            </span>
            {activeGameMode && (
              <span className="hidden sm:inline font-mono text-[9px] font-bold text-[var(--spa-ink-dark-muted)] [text-shadow:none] spa-tabular shrink-0">
                {activeGameMode.minSeats}–{activeGameMode.maxSeats}P
              </span>
            )}
          </span>
          {!modeDisabled && (
            <ChevronDown className="relative z-10 size-3.5 shrink-0 text-[var(--spa-ink-dark)]" />
          )}
        </button>
      </div>

      {/* Active Map Scale-Model Banner (Locked h-32 Geometry inside Slim Tier-3 panel_inlet) */}
      {selectedMap ? (
        <div className="relative h-32 w-full p-[5px] bg-transparent">
          <div className="relative z-10 h-full w-full overflow-hidden bg-[#04070d]">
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
              <div className="pointer-events-none absolute top-1.5 right-2 z-10 flex items-center gap-1">
                {isIncompatibleMap && compat.reason && (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Badge
                          size="xs"
                          variant="danger"
                          tabIndex={0}
                          aria-label={compat.reason}
                          className="pointer-events-auto cursor-help"
                        />
                      }
                    >
                      <AlertTriangle className="size-2.5 shrink-0" />
                      <span>Incompatible</span>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="max-w-64 font-mono text-[10px]">
                      {compat.reason}
                    </TooltipContent>
                  </Tooltip>
                )}

                {seatCount > 0 && (
                  <Badge size="xs" variant="cyan" className="spa-tabular">
                    {seatCount}P
                  </Badge>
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

          <SkinChrome
            slot="panel-inlet"
            tone={isIncompatibleMap ? 'danger' : 'none'}
            className="spa-inlet-slim z-20"
          />
        </div>
      ) : (
        /* Empty State: No Map Selected */
        <div className="relative h-32 w-full p-[5px] bg-transparent">
          <div className="relative z-10 h-full w-full bg-[rgba(4,7,13,0.88)] px-4 flex flex-col items-center justify-center gap-2 text-center">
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
          <SkinChrome slot="panel-inlet" tone="amber" className="spa-inlet-slim z-20" />
        </div>
      )}
    </TacticalFrame>
  );
});
ArenaMapModeCard.displayName = 'ArenaMapModeCard';
