// src/components/common/MapPickerModal.tsx
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Map as MapIcon,
  Orbit,
  RefreshCw,
  X,
} from 'lucide-react';
import { MapDefinition, fetchMaps } from '../../services/mapService';
import { resolveNarrativeMediaUrl } from '../../utils/mediaUrl';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  ChamferButton,
  TacticalFrame,
  TelemetryWell,
} from '@/components/ui/tactical';
import { TooltipProvider } from '@/components/ui/tooltip';
import {
  MapPreviewCanvas,
  MapResourceProfileStrip,
  formatResourceName,
  getResourceDotColor,
} from './MapPreviewCanvas';
import { MenuSpaceBackdrop } from './MenuSpaceBackdrop';

export interface MapPickerModalProps {
  /** Optional for backwards compatibility with callers; picker is Arena-only. */
  mode?: 'arena';
  initialMapId?: number;
  subtitle?: string;
  backLabel?: string;
  onBack: () => void;
  onLaunch: (mapId: number) => void;
  onOpenMapBuilder: () => void;
}

export const MapPickerModal: React.FC<MapPickerModalProps> = ({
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
  const [loadError, setLoadError] = useState<string | null>(null);

  const requestSeqRef = useRef<number>(0);
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  const loadMaps = useCallback(
    (forceRefresh = false) => {
      const seq = ++requestSeqRef.current;
      setLoading(true);
      setLoadError(null);

      fetchMaps('arena', true, forceRefresh)
      .then((data) => {
        if (requestSeqRef.current !== seq) return;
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
      .catch((err) => {
        if (requestSeqRef.current !== seq) return;
        setLoadError(err instanceof Error ? err.message : 'Failed to load Arena maps.');
      })
      .finally(() => {
        if (requestSeqRef.current === seq) {
          setLoading(false);
        }
      });
  }, [initialMapId]);

  useEffect(() => {
    loadMaps();
    return () => {
      requestSeqRef.current++;
    };
  }, [loadMaps]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onBackRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const selectedMap = maps.find((m) => m.id === selectedMapId) || null;
  const selectedSeatCount = selectedMap
    ? selectedMap.seatAnchors?.length ?? selectedMap.baseCount ?? 0
    : 0;
  const selectedSupportsBaseDef = Boolean(selectedMap && (selectedMap.baseCount ?? 0) > 0);
  const selectedResources = (selectedMap?.resourceProfile || []).filter((r) => r.spawnPercent > 0);

  return (
    <TooltipProvider delay={150}>
      <div className="fixed inset-0 z-40 w-screen h-screen bg-[#05070d] text-[var(--spa-text-primary)] flex flex-col overflow-hidden select-none">
        <MenuSpaceBackdrop accentTint="cyan" />

        {/* Solid dark scrim over backdrop (no heavy blur) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1] bg-[rgba(3,5,10,0.82)]"
        />

        {/* Top Bulkhead Header Bar */}
        <header className="relative z-20 shrink-0 px-5 py-3 spa-surface-bulkhead border-x-0 border-t-0 border-b border-[rgba(0,229,255,0.24)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <ChamferButton
              type="button"
              variant="ghost"
              size="sm"
              onClick={onBack}
              className="shrink-0 bg-[var(--spa-border-dim)]"
            >
              <ArrowLeft className="size-3.5 text-[var(--spa-text-secondary)]" />
              <span>{backLabel || 'Arena Lobby'}</span>
            </ChamferButton>
            <div className="h-6 w-[1px] bg-[var(--spa-border-dim)] shrink-0 hidden sm:block" />
            <div className="size-8 spa-surface-well spa-chamfer-sm text-[var(--spa-cyan)] flex items-center justify-center shrink-0">
              <MapIcon className="size-4" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-bold uppercase tracking-[0.1em] text-[var(--spa-text-primary)] leading-none truncate">
                Space Pirate&apos;s Arena
              </h1>
              <p className="text-[11px] font-mono text-[var(--spa-text-secondary)] tracking-wide mt-1 truncate">
                {subtitle || 'Select Arena Map · Permanent Landmarks & Per-Map Floating Pools'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <ChamferButton
              type="button"
              variant="ghost"
              size="sm"
              disabled={loading}
              onClick={() => loadMaps(true)}
              className="bg-[var(--spa-border-dim)]"
            >
              <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </ChamferButton>
            <ChamferButton
              type="button"
              variant="telemetry"
              size="sm"
              onClick={onOpenMapBuilder}
            >
              <Orbit className="size-3.5 text-[var(--spa-cyan)]" />
              <span>Open Map Builder</span>
            </ChamferButton>
          </div>
        </header>

        {/* Backdrop Click-to-Close Container */}
        <div
          onClick={onBack}
          className="relative z-10 flex-1 min-h-0 flex items-center justify-center p-4 sm:p-6 overflow-hidden cursor-pointer"
        >
          {/* Locked-Geometry Modal Frame */}
          <TacticalFrame
            uiId="map_picker.modal"
            data-layout-region="modals"
            variant="bulkhead"
            chamfer="lg"
            accent="cyan"
            role="dialog"
            aria-modal="true"
            aria-label="Choose Arena Sector"
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: 'min(var(--spa-layout-modal-max-w, 1040px), 92vw)',
              maxHeight: 'min(var(--spa-layout-modal-max-h, 720px), 84vh)',
              transform: 'scale(var(--spa-layout-modal-scale, 1))',
            }}
            className="w-[92vw] h-[84vh] shadow-[0_24px_64px_rgba(0,0,0,0.88)] cursor-default"
            contentClassName="flex flex-col overflow-hidden"
          >
            {/* Pinned Card Area Header */}
            <div className="shrink-0 px-6 pt-5 pb-4 bg-[rgba(8,12,22,0.92)] border-b border-[var(--spa-border-dim)] flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.18em] mb-1 text-[var(--spa-cyan)]">
                  Operational Arena Selection
                </div>
                <h2 className="font-display text-2xl font-bold uppercase tracking-[0.08em] text-[var(--spa-text-primary)] leading-none">
                  Choose Arena Sector
                </h2>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <TelemetryWell
                  compact
                  contentClassName="h-7 px-2.5 py-0 flex items-center text-[11px] text-[var(--spa-text-secondary)]"
                >
                  {maps.length} Arena{maps.length === 1 ? '' : 's'} Available
                </TelemetryWell>
                <button
                  type="button"
                  aria-label="Close Arena map picker"
                  onClick={onBack}
                  className="size-7 inline-flex items-center justify-center spa-chamfer-sm bg-[rgba(8,12,22,0.88)] border border-[var(--spa-border-dim)] hover:bg-[var(--spa-danger-dim)] hover:border-[var(--spa-border-danger)] text-[var(--spa-text-secondary)] hover:text-[#ff9bb0] spa-snap cursor-pointer"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>

            {/* Internal Scrolling Map Grid Body */}
            <ScrollArea className="flex-1 min-h-0">
              <div data-ui-id="map_picker.grid_body" className="p-[var(--spa-layout-modal-pad,20px)] pr-4">
                {loading ? (
                  <div className="h-[420px] flex items-center justify-center text-xs font-mono text-[var(--spa-text-secondary)]">
                    Loading saved Arena maps &amp; scale previews from PostgreSQL...
                  </div>
                ) : loadError ? (
                  <div className="h-[420px] px-6 spa-chamfer-md spa-surface-well border border-dashed border-[var(--spa-border-danger)] text-center flex flex-col items-center justify-center gap-3">
                    <div className="size-12 spa-chamfer-sm bg-[var(--spa-danger-dim)] border border-[var(--spa-border-danger)] text-[var(--spa-danger)] flex items-center justify-center">
                      <AlertTriangle className="size-5" />
                    </div>
                    <div className="font-display text-lg font-bold uppercase tracking-wider text-[#ff9bb0]">
                      Failed to Load Arena Maps
                    </div>
                    <p className="text-xs font-mono text-[var(--spa-text-secondary)] max-w-md leading-relaxed">
                      {loadError}
                    </p>
                    <ChamferButton
                      type="button"
                      variant="danger"
                      size="sm"
                      onClick={() => loadMaps(true)}
                      className="mt-1"
                    >
                      <RefreshCw className="size-3.5" />
                      <span>Retry</span>
                    </ChamferButton>
                  </div>
                ) : maps.length === 0 ? (
                  <div className="h-[420px] px-6 spa-chamfer-md spa-surface-well border border-dashed border-[var(--spa-border-dim)] text-center flex flex-col items-center justify-center gap-3">
                    <div className="size-12 spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] flex items-center justify-center">
                      <Orbit className="size-5" />
                    </div>
                    <div className="font-display text-lg font-bold uppercase tracking-wider text-[var(--spa-amber-hot)]">
                      No Saved Arena Maps Available
                    </div>
                    <p className="text-xs text-[var(--spa-text-secondary)] max-w-md leading-relaxed">
                      Maps are 100% data-driven — create and save at least one{' '}
                      <span className="text-[var(--spa-cyan)] font-semibold">Arena</span> map in the{' '}
                      <span className="text-[var(--spa-cyan)] font-semibold">
                        Universal Map Builder
                      </span>{' '}
                      before launching Space Pirate&apos;s Arena.
                    </p>
                    <ChamferButton
                      type="button"
                      variant="primary"
                      size="md"
                      onClick={onOpenMapBuilder}
                      className="mt-2"
                    >
                      <span>Open Universal Map Builder</span>
                      <ArrowRight className="size-4" />
                    </ChamferButton>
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
                          className={`group relative h-48 w-full text-left spa-chamfer-sm overflow-hidden border cursor-pointer spa-snap ${
                            isSelected
                              ? 'border-[var(--spa-cyan)] ring-1 ring-[var(--spa-cyan)]'
                              : 'border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)]'
                          }`}
                        >
                          {/* Scale-Model Static Canvas Background */}
                          <MapPreviewCanvas map={m} className="absolute inset-0" paddingPx={12} />

                          {/* Readability Scrim */}
                          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#04070d]/82 via-[#04070d]/18 to-[#04070d]/92" />

                          {/* Left-Edge Vertical Resource Profile Strip */}
                          <MapResourceProfileStrip profile={m.resourceProfile} />

                          {/* Top-Right Overlay: Mode Compatibility & Faction Seats */}
                          <div className="pointer-events-none absolute top-2 right-2.5 z-10 flex items-center justify-end gap-1">
                            <span
                              className={
                                supportsBaseDefense
                                  ? 'h-5 px-1.5 inline-flex items-center spa-chamfer-sm bg-[#04070d]/92 border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] text-[9px] font-mono font-bold uppercase'
                                  : 'h-5 px-1.5 inline-flex items-center spa-chamfer-sm bg-[#04070d]/92 border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] text-[9px] font-mono font-bold uppercase'
                              }
                            >
                              {supportsBaseDefense ? 'Flagship · Base Def' : 'Flagship'}
                            </span>

                            {seatCount > 0 && (
                              <span className="h-5 px-1.5 inline-flex items-center spa-chamfer-sm bg-[#04070d]/92 border border-[var(--spa-border-bright)] text-[var(--spa-text-primary)] text-[9px] font-mono font-bold spa-tabular">
                                {seatCount}P
                              </span>
                            )}
                          </div>

                          {/* Bottom-Right Overlay: Selected Check Indicator */}
                          {isSelected && (
                            <span className="pointer-events-none absolute right-2.5 bottom-2 z-10 size-5 inline-flex items-center justify-center spa-chamfer-sm bg-[var(--spa-cyan)] text-[#05070d]">
                              <Check className="size-3.5 stroke-[3]" />
                            </span>
                          )}

                          {/* Bottom-Left Overlay: Map Name + Static vs. Floating Split */}
                          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 pl-10 pr-10 pb-2 pt-4">
                            <div className="font-display text-base font-bold uppercase tracking-wide text-[var(--spa-text-primary)] truncate leading-tight">
                              {m.name}
                            </div>
                            <div className="mt-0.5 text-[10px] font-mono text-[var(--spa-text-secondary)] spa-tabular">
                              <strong className="text-[var(--spa-cyan)]">{staticCount}</strong>{' '}
                              Static ·{' '}
                              <strong className="text-[var(--spa-amber-hot)]">{floatCount}</strong>{' '}
                              Float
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
            <div className="shrink-0 px-6 py-3.5 bg-[rgba(8,12,22,0.96)] border-t border-[var(--spa-border-dim)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0 flex-1 flex flex-col gap-1">
                {selectedMap ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="size-2 bg-[var(--spa-emerald)] shrink-0" />
                      <span className="font-display text-sm font-bold uppercase tracking-wider text-[var(--spa-text-primary)] truncate">
                        {selectedMap.name}
                      </span>
                      <span className="text-[10px] font-mono text-[var(--spa-text-muted)]">
                        #{selectedMap.id}
                      </span>
                      <span className="text-[var(--spa-text-muted)] font-mono text-[10px]">·</span>
                      <span className="text-[10px] font-mono text-[var(--spa-cyan)] uppercase">
                        {selectedSupportsBaseDef ? 'Flagship & Base Defense' : 'Flagship Only'}
                      </span>
                      {selectedSeatCount > 0 && (
                        <>
                          <span className="text-[var(--spa-text-muted)] font-mono text-[10px]">
                            ·
                          </span>
                          <span className="text-[10px] font-mono text-[var(--spa-text-secondary)] spa-tabular">
                            {selectedSeatCount} Seats
                          </span>
                        </>
                      )}
                    </div>

                    <p className="text-xs text-[var(--spa-text-secondary)] leading-snug line-clamp-2">
                      {selectedMap.description ||
                        'Universal blueprint battle sector hydrated from PostgreSQL.'}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono text-[var(--spa-text-secondary)] spa-tabular">
                      <span>
                        <strong className="text-[var(--spa-cyan)]">
                          {selectedMap.placementCount ?? 0}
                        </strong>{' '}
                        Static ·{' '}
                        <strong className="text-[var(--spa-amber-hot)]">
                          {selectedMap.maxFloatingObjects ?? 0}
                        </strong>{' '}
                        Float
                        {(selectedMap.floatSpawnIntervalSec ?? 0) > 0 && (
                          <span className="text-[var(--spa-text-muted)]">
                            {' '}
                            (every {selectedMap.floatSpawnIntervalSec}s)
                          </span>
                        )}
                      </span>

                      {selectedResources.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[var(--spa-text-muted)]">|</span>
                          {selectedResources.map((r) => {
                            const label = formatResourceName(r.resourceKey, r.displayName);
                            const iconUrl = resolveNarrativeMediaUrl(r.imageAssetKey);
                            return (
                              <span
                                key={r.resourceKey}
                                className="inline-flex items-center gap-1 text-[var(--spa-text-secondary)]"
                              >
                                {iconUrl ? (
                                  <img
                                    src={iconUrl}
                                    alt={label}
                                    className="size-3.5 object-contain shrink-0"
                                  />
                                ) : (
                                  <span
                                    className="size-2 rounded-full inline-block shrink-0"
                                    style={{ backgroundColor: getResourceDotColor(r) }}
                                  />
                                )}
                                <span>{label}</span>
                                <strong className="text-[var(--spa-text-primary)]">
                                  {r.spawnPercent}%
                                </strong>
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="flex items-center gap-2 text-xs font-mono text-[var(--spa-amber-hot)] font-semibold">
                    <span className="size-2 bg-[var(--spa-amber)]" />
                    <span>CREATE AN ARENA MAP TO CONTINUE</span>
                  </div>
                )}
              </div>

              <ChamferButton
                type="button"
                variant="primary"
                size="md"
                disabled={selectedMapId === null}
                onClick={() => {
                  if (selectedMapId !== null) onLaunch(selectedMapId);
                }}
                className="shrink-0"
              >
                <span>Select Map</span>
                <ArrowRight className="size-4" />
              </ChamferButton>
            </div>
          </TacticalFrame>
        </div>
      </div>
    </TooltipProvider>
  );
};
