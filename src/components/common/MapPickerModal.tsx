// src/components/common/MapPickerModal.tsx
import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Map as MapIcon, Orbit, RefreshCw } from 'lucide-react';
import { MapDefinition, fetchMaps } from '../../services/mapService';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { TooltipProvider } from '@/components/ui/tooltip';
import {
  MapPreviewCanvas,
  MapResourceProfileStrip,
  formatResourceName,
  getResourceDotColor,
} from './MapPreviewCanvas';
import { MenuSpaceBackdrop } from './MenuSpaceBackdrop';

export interface MapPickerModalProps {
  mode: 'sandbox' | 'tdm' | 'arena';
  initialMapId?: number;
  subtitle?: string;
  backLabel?: string;
  onBack: () => void;
  onLaunch: (mapId: number) => void;
  onOpenMapBuilder: () => void;
}

export const MapPickerModal: React.FC<MapPickerModalProps> = ({
  mode,
  initialMapId,
  subtitle,
  backLabel,
  onBack,
  onLaunch,
  onOpenMapBuilder,
}) => {
  const [maps, setMaps] = useState<MapDefinition[]>([]);
  const [selectedMapId, setSelectedMapId] = useState<number | null>(
    initialMapId && initialMapId > 0 ? initialMapId : null
  );
  const [loading, setLoading] = useState<boolean>(true);

  const isArena = mode === 'arena';
  const isTdm = mode === 'tdm';
  const isCyanAccent = isTdm || isArena;
  const mapKindLabel = isArena ? 'Arena' : 'Theatre';

  const loadMaps = () => {
    setLoading(true);
    fetchMaps(isArena ? 'arena' : 'theatre', true)
      .then((data) => {
        setMaps(data);
        if (data.length > 0) {
          setSelectedMapId((prev) => {
            if (prev && data.some((m) => m.id === prev)) return prev;
            if (initialMapId && data.some((m) => m.id === initialMapId)) return initialMapId;
            return data[0].id;
          });
        } else {
          setSelectedMapId(null);
        }
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadMaps();
  }, [isArena]);

  const selectedMap = maps.find((m) => m.id === selectedMapId) || null;
  const selectedSeatCount = selectedMap
    ? selectedMap.seatAnchors?.length ?? selectedMap.baseCount ?? 0
    : 0;
  const selectedSupportsBaseDef = Boolean(selectedMap && (selectedMap.baseCount ?? 0) > 0);
  const selectedResources = (selectedMap?.resourceProfile || []).filter((r) => r.spawnPercent > 0);

  return (
    <TooltipProvider delay={150}>
      <div className="fixed inset-0 z-40 w-screen h-screen bg-[#050811] text-slate-100 flex flex-col overflow-hidden select-none">
        <MenuSpaceBackdrop accentTint={isCyanAccent ? 'cyan' : 'amber'} />

        {/* Inline Modal Header */}
        <header className="relative z-20 shrink-0 px-5 py-3 bg-[#070b15]/96 border-b border-white/[0.1] shadow-[0_8px_24px_rgba(0,0,0,0.45)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onBack}
              className="bg-white/[0.04] hover:bg-white/[0.1] border-white/[0.12] hover:border-white/25 text-slate-200 hover:text-white text-xs font-semibold tracking-wide cursor-pointer shrink-0"
            >
              <ArrowLeft className="size-3.5 text-slate-400" />
              <span>
                {backLabel || (isArena ? 'Arena Lobby' : isTdm ? 'Unit Selection' : 'Command Bridge')}
              </span>
            </Button>
            <div className="h-6 w-[1px] bg-white/[0.09] shrink-0 hidden sm:block" />
            <div
              className={`size-8 rounded-none border flex items-center justify-center shrink-0 ${
                isCyanAccent
                  ? 'bg-cyan-500/12 border-cyan-400/35 text-cyan-300'
                  : 'bg-amber-500/12 border-amber-400/35 text-amber-300'
              }`}
            >
              <MapIcon className="size-4" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-bold uppercase tracking-[0.1em] text-white leading-none truncate">
                {isArena
                  ? "Space Pirate's Arena"
                  : isTdm
                  ? '20v20 Team Deathmatch'
                  : 'Unit Testing Sandbox'}
              </h1>
              <p className="text-[11px] font-mono text-slate-400 tracking-wide mt-1 truncate">
                {subtitle ||
                  (isArena
                    ? 'Select Arena Map · Permanent Landmarks & Per-Map Floating Pools'
                    : isTdm
                    ? 'Select Theatre Map · PostgreSQL Universal Maps'
                    : 'Select Theatre Map · 60Hz Tactical Laboratory')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={loadMaps}
              className="bg-white/[0.04] hover:bg-white/[0.1] border-white/[0.12] text-slate-300 hover:text-white text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onOpenMapBuilder}
              className="bg-sky-500/14 hover:bg-sky-500/24 border-sky-400/40 text-sky-300 hover:text-sky-200 text-xs font-semibold cursor-pointer"
            >
              <Orbit className="size-3.5" />
              <span>Open Map Builder</span>
            </Button>
          </div>
        </header>

        {/* Locked-Geometry Modal Frame */}
        <div className="relative z-10 flex-1 min-h-0 flex items-center justify-center p-4 sm:p-6 overflow-hidden">
          <div className="w-[min(1040px,92vw)] h-[min(720px,84vh)] bg-[#070c18]/96 border border-white/15 rounded-none shadow-[0_24px_64px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden animate-menu-in">
            {/* Pinned Card Area Header */}
            <div className="shrink-0 px-6 pt-5 pb-4 border-b border-white/[0.08] flex flex-wrap items-end justify-between gap-2">
              <div>
                <div
                  className={`text-[10px] font-mono uppercase tracking-[0.18em] mb-1 ${
                    isCyanAccent ? 'text-cyan-300' : 'text-amber-300'
                  }`}
                >
                  Operational {mapKindLabel} Selection
                </div>
                <h2 className="font-display text-2xl font-bold uppercase tracking-[0.08em] text-white leading-none">
                  Choose {mapKindLabel} Sector
                </h2>
              </div>
              <Badge
                variant="outline"
                className="h-6 px-2.5 bg-[#040814]/90 border-white/12 text-[11px] font-mono text-slate-300 normal-case"
              >
                {maps.length} {mapKindLabel}
                {maps.length === 1 ? '' : 's'} Available
              </Badge>
            </div>

            {/* Internal Scrolling Map Grid Body */}
            <ScrollArea className="flex-1 min-h-0">
              <div className="p-5 pr-4">
                {loading ? (
                  <div className="h-[420px] flex items-center justify-center text-xs font-mono text-slate-400">
                    Loading saved {mapKindLabel} maps &amp; scale previews from PostgreSQL...
                  </div>
                ) : maps.length === 0 ? (
                  <div className="h-[420px] px-6 rounded-none bg-[#040814]/85 border border-dashed border-white/15 text-center flex flex-col items-center justify-center gap-3">
                    <div className="size-12 rounded-none bg-amber-500/12 border border-amber-400/35 text-amber-300 flex items-center justify-center">
                      <Orbit className="size-5" />
                    </div>
                    <div className="font-display text-lg font-bold uppercase tracking-wider text-amber-300">
                      No Saved {mapKindLabel} Maps Available
                    </div>
                    <p className="text-xs text-slate-400 max-w-md leading-relaxed">
                      Maps are 100% data-driven — create and save at least one{' '}
                      <span className="text-cyan-300 font-semibold">{mapKindLabel}</span> map in the{' '}
                      <span className="text-sky-300 font-semibold">Universal Map Builder</span> before
                      launching{' '}
                      {isArena
                        ? "Space Pirate's Arena"
                        : isTdm
                        ? '20v20 Team Deathmatch'
                        : 'Unit Testing Sandbox'}
                      .
                    </p>
                    <Button
                      type="button"
                      size="lg"
                      onClick={onOpenMapBuilder}
                      className="mt-2 h-10 px-5 bg-gradient-to-r from-sky-400 to-cyan-400 hover:brightness-110 text-slate-950 font-display text-sm font-bold uppercase tracking-[0.12em] cursor-pointer shadow-lg"
                    >
                      <span>Open Universal Map Builder</span>
                      <ArrowRight className="size-4" />
                    </Button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 pr-2">
                    {maps.map((m) => {
                      const isSelected = selectedMapId === m.id;
                      const staticCount = m.placementCount ?? 0;
                      const floatCount = m.maxFloatingObjects ?? 0;
                      const seatCount = m.seatAnchors?.length ?? m.baseCount ?? 0;
                      const supportsBaseDefense = (m.baseCount ?? 0) > 0;

                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setSelectedMapId(m.id)}
                          className={`group relative h-48 w-full text-left rounded-none overflow-hidden border cursor-pointer transition-all ${
                            isSelected
                              ? isCyanAccent
                                ? 'border-cyan-400/90 ring-1 ring-cyan-400/45 shadow-[0_0_24px_rgba(34,211,238,0.22)]'
                                : 'border-amber-400/90 ring-1 ring-amber-400/45 shadow-[0_0_24px_rgba(251,191,36,0.22)]'
                              : 'border-white/[0.12] hover:border-white/30'
                          }`}
                        >
                          {/* Scale-Model Static Canvas Background */}
                          <MapPreviewCanvas map={m} className="absolute inset-0" paddingPx={12} />

                          {/* Readability Scrim */}
                          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#040814]/80 via-[#040814]/20 to-[#040814]/92" />

                          {/* Left-Edge Vertical Resource Profile Strip */}
                          <MapResourceProfileStrip profile={m.resourceProfile} />

                          {/* Top Overlay Strip: Mode Compatibility & Faction Seats */}
                          <div className="relative z-10 flex items-center justify-between gap-1.5 px-2.5 pt-2">
                            <Badge
                              variant="outline"
                              className={
                                supportsBaseDefense
                                  ? 'h-4.5 px-1.5 bg-[#040814]/85 border-cyan-400/40 text-cyan-200 text-[9px] font-mono font-bold uppercase'
                                  : 'h-4.5 px-1.5 bg-[#040814]/85 border-amber-400/40 text-amber-200 text-[9px] font-mono font-bold uppercase'
                              }
                            >
                              {supportsBaseDefense ? 'Flagship · Base Def' : 'Flagship'}
                            </Badge>

                            <div className="flex items-center gap-1 shrink-0">
                              {seatCount > 0 && (
                                <Badge
                                  variant="outline"
                                  className="h-4.5 px-1.5 bg-[#040814]/85 border-white/20 text-slate-100 text-[9px] font-mono font-bold tabular-nums"
                                >
                                  {seatCount}P
                                </Badge>
                              )}
                              {isSelected && (
                                <span
                                  className={`size-4.5 inline-flex items-center justify-center ${
                                    isCyanAccent
                                      ? 'bg-cyan-400 text-slate-950'
                                      : 'bg-amber-400 text-slate-950'
                                  }`}
                                >
                                  <Check className="size-3 stroke-[3]" />
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Bottom Overlay Strip: Map Name + Static vs. Floating Split */}
                          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 px-2.5 pb-2 pt-4 pl-10">
                            <div className="font-display text-base font-bold uppercase tracking-wide text-white truncate leading-tight">
                              {m.name}
                            </div>
                            <div className="mt-0.5 text-[10px] font-mono text-slate-300/90 tabular-nums">
                              <strong className="text-cyan-300">{staticCount}</strong> Static ·{' '}
                              <strong className="text-amber-300">{floatCount}</strong> Float
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </ScrollArea>

            {/* Pinned Selected Map Telemetry Footer */}
            <div className="shrink-0 px-6 py-3.5 bg-[#040814]/95 border-t border-white/[0.1] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0 flex-1 flex flex-col gap-1">
                {selectedMap ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="size-2 rounded-none bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)] shrink-0" />
                      <span className="font-display text-sm font-bold uppercase tracking-wider text-white truncate">
                        {selectedMap.name}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">
                        #{selectedMap.id}
                      </span>
                      <span className="text-slate-600 font-mono text-[10px]">·</span>
                      <span className="text-[10px] font-mono text-cyan-300 uppercase">
                        {selectedSupportsBaseDef ? 'Flagship & Base Defense' : 'Flagship Only'}
                      </span>
                      {selectedSeatCount > 0 && (
                        <>
                          <span className="text-slate-600 font-mono text-[10px]">·</span>
                          <span className="text-[10px] font-mono text-slate-300 tabular-nums">
                            {selectedSeatCount} Seats
                          </span>
                        </>
                      )}
                    </div>

                    <p className="text-xs text-slate-400 leading-snug line-clamp-2">
                      {selectedMap.description ||
                        'Universal blueprint battle sector hydrated from PostgreSQL.'}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono text-slate-400 tabular-nums">
                      <span>
                        <strong className="text-cyan-300">{selectedMap.placementCount ?? 0}</strong>{' '}
                        Static ·{' '}
                        <strong className="text-amber-300">
                          {selectedMap.maxFloatingObjects ?? 0}
                        </strong>{' '}
                        Float
                        {(selectedMap.floatSpawnIntervalSec ?? 0) > 0 && (
                          <span className="text-slate-500">
                            {' '}
                            (every {selectedMap.floatSpawnIntervalSec}s)
                          </span>
                        )}
                      </span>

                      {selectedResources.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-slate-600">|</span>
                          {selectedResources.map((r) => (
                            <span
                              key={r.resourceKey}
                              className="inline-flex items-center gap-1 text-slate-300"
                            >
                              <span
                                className="size-2 rounded-full inline-block shrink-0"
                                style={{ backgroundColor: getResourceDotColor(r) }}
                              />
                              <span>{formatResourceName(r.resourceKey)}</span>
                              <strong className="text-white">{r.spawnPercent}%</strong>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="flex items-center gap-2 text-xs font-mono text-amber-300 font-semibold">
                    <span className="size-2 rounded-none bg-amber-400" />
                    <span>CREATE AN {mapKindLabel.toUpperCase()} MAP TO CONTINUE</span>
                  </div>
                )}
              </div>

              <Button
                type="button"
                size="lg"
                disabled={selectedMapId === null}
                onClick={() => {
                  if (selectedMapId !== null) onLaunch(selectedMapId);
                }}
                className={`h-10 px-7 font-display text-sm font-bold uppercase tracking-[0.14em] shadow-lg cursor-pointer shrink-0 disabled:opacity-35 disabled:cursor-not-allowed ${
                  isCyanAccent
                    ? 'bg-gradient-to-r from-cyan-400 to-sky-500 hover:brightness-110 text-slate-950 shadow-cyan-500/20'
                    : 'bg-gradient-to-r from-amber-400 to-orange-500 hover:brightness-110 text-slate-950 shadow-amber-500/20'
                }`}
              >
                <span>{isArena ? 'Select Map' : `Launch ${mapKindLabel}`}</span>
                <ArrowRight className="size-4" />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
};
