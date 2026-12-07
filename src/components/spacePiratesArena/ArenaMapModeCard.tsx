// src/components/spacePiratesArena/ArenaMapModeCard.tsx
// Unified Skirmish Mode selector & Scale-Model Arena Map Banner card for ArenaLobbyView.
import React from 'react';
import { AlertTriangle, Info, Map as MapIcon } from 'lucide-react';
import { SkirmishMode } from '../../parsers/spacePiratesArenaCodec';
import type { MapDefinition } from '../../services/mapService';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select';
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
    dotColor: '#22d3ee',
    description:
      'Stationary Command Bases at each map anchor. Requires a map with Base Anchors.',
  },
  {
    value: SkirmishMode.FlagshipBattle,
    label: 'Flagship Battle',
    dotColor: '#fbbf24',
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

  return (
    <section
      className={`p-3 rounded-none bg-[#070c18]/92 border flex flex-col gap-2.5 transition-colors ${
        isIncompatibleMap
          ? 'border-rose-400/70 shadow-[0_0_20px_rgba(251,113,133,0.14)]'
          : 'border-white/[0.1]'
      }`}
    >
      {/* Top Control Strip: Skirmish Mode Selector */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[10px] font-mono uppercase tracking-[0.16em] text-slate-400 whitespace-nowrap">
            Skirmish Mode
          </span>
          <Tooltip>
            <TooltipTrigger
              render={
                <span
                  tabIndex={0}
                  aria-label={`${activeModeOpt.label} mode rules`}
                  className="inline-flex items-center justify-center text-slate-500 hover:text-cyan-300 transition-colors cursor-help"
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

        <Select
          value={String(activeModeOpt.value)}
          disabled={!canManageSeats || !onSetSkirmishMode}
          onValueChange={(val) => {
            if (val === null || val === undefined) return;
            const next = Number(val) as SkirmishMode;
            if (!Number.isNaN(next)) {
              onSetSkirmishMode?.(next);
            }
          }}
        >
          <SelectTrigger
            size="sm"
            aria-label="Skirmish Mode"
            className="h-7 w-40 px-2 text-[11px] font-mono font-bold uppercase bg-[#040814]/95 border-white/15 text-slate-100 hover:border-cyan-400/55 disabled:opacity-65 cursor-pointer disabled:cursor-not-allowed"
          >
            <span className="flex items-center gap-1.5 min-w-0 truncate">
              <span
                className="size-2 rounded-full shrink-0"
                style={{ backgroundColor: activeModeOpt.dotColor }}
              />
              <span className="truncate">{activeModeOpt.label}</span>
            </span>
          </SelectTrigger>
          <SelectContent align="end">
            {SKIRMISH_MODE_OPTIONS.map((opt) => (
              <SelectItem
                key={opt.value}
                value={String(opt.value)}
                className="font-mono text-[11px] uppercase"
              >
                <span
                  className="size-2 rounded-full shrink-0"
                  style={{ backgroundColor: opt.dotColor }}
                />
                <span>{opt.label}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Active Map Scale-Model Banner */}
      {selectedMap ? (
        <div
          className={`relative h-32 w-full rounded-none overflow-hidden border transition-colors ${
            isIncompatibleMap ? 'border-rose-400/70' : 'border-cyan-400/35'
          }`}
        >
          {/* Scale-Model Static Canvas Background */}
          <MapPreviewCanvas
            map={selectedMap}
            className="absolute inset-0"
            paddingPx={10}
          />

          {/* Readability Scrim */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#040814]/80 via-[#040814]/20 to-[#040814]/92" />

          {/* Left Edge: Vertical Resource Profile Strip */}
          <MapResourceProfileStrip profile={selectedMap.resourceProfile} compact />

          {/* Top-Right Overlay: Incompatibility Pill & Faction Seats Badge (Top-Left kept clear for Resource Strip) */}
          {(isIncompatibleMap || seatCount > 0) && (
            <div className="pointer-events-none absolute top-2 right-2.5 z-10 flex items-center gap-1">
              {isIncompatibleMap && compat.reason && (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <span
                        tabIndex={0}
                        aria-label={compat.reason}
                        className="pointer-events-auto h-4.5 px-1.5 inline-flex items-center gap-1 bg-[#1d080c]/92 border border-rose-400/65 text-rose-200 text-[9px] font-mono font-bold uppercase cursor-help"
                      />
                    }
                  >
                    <AlertTriangle className="size-2.5 text-rose-300 shrink-0" />
                    <span>Incompatible</span>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" className="max-w-64 font-mono text-[10px]">
                    {compat.reason}
                  </TooltipContent>
                </Tooltip>
              )}

              {seatCount > 0 && (
                <Badge
                  variant="outline"
                  className="h-4.5 px-1.5 bg-[#040814]/88 border-cyan-400/40 text-cyan-200 text-[9px] font-mono font-bold tabular-nums"
                >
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
              <div className="font-display text-base font-bold uppercase tracking-wide text-white truncate leading-tight">
                {selectedMap.name}
              </div>
              <div className="text-[10px] font-mono text-slate-300/90 tabular-nums mt-0.5">
                <strong className="text-cyan-300">{staticCount}</strong> Static ·{' '}
                <strong className="text-amber-300">{floatCount}</strong> Float
              </div>
            </div>

            {canManageSeats && onOpenMapPicker && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={onOpenMapPicker}
                className="pointer-events-auto h-6 px-2.5 bg-[#040814]/90 hover:bg-cyan-500/25 border-cyan-400/50 text-cyan-200 hover:text-cyan-100 font-display text-[11px] font-bold uppercase tracking-wider cursor-pointer shrink-0"
              >
                Change Map
              </Button>
            )}
          </div>
        </div>
      ) : (
        /* Empty State: No Map Selected */
        <div className="h-32 w-full rounded-none border border-dashed border-amber-400/55 bg-[#040814]/85 px-4 flex flex-col items-center justify-center gap-2 text-center">
          <div className="flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider text-amber-300">
            <MapIcon className="size-3.5 shrink-0" />
            <span>No Arena Map Selected</span>
          </div>
          {canManageSeats && onOpenMapPicker && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={onOpenMapPicker}
              className="h-7 px-3 bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/50 text-amber-200 hover:text-amber-100 font-display text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              Choose Map
            </Button>
          )}
        </div>
      )}
    </section>
  );
});
ArenaMapModeCard.displayName = 'ArenaMapModeCard';
