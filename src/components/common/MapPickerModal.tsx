// src/components/common/MapPickerModal.tsx
import React, { useEffect, useState } from 'react';
import { MapDefinition, fetchMaps } from '../../services/mapService';
import { MenuHeader } from './MenuHeader';
import { MenuSpaceBackdrop } from './MenuSpaceBackdrop';
import {
  IconArrowRight,
  IconCheck,
  IconMap,
  IconOrbit,
  IconRefresh,
} from './TacticalIcons';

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
    fetchMaps(isArena ? 'arena' : 'theatre')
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

  return (
    <div className="fixed inset-0 w-screen h-screen bg-[#050811] text-slate-100 flex flex-col overflow-hidden select-none">
      <MenuSpaceBackdrop accentTint={isCyanAccent ? 'cyan' : 'amber'} />

      <MenuHeader
        title={
          isArena
            ? "Space Pirate's Arena"
            : isTdm
            ? '20v20 Team Deathmatch'
            : 'Unit Testing Sandbox'
        }
        subtitle={
          subtitle ||
          (isArena
            ? 'Select Arena Map · Permanent Landmarks & Per-Map Floating Pools'
            : isTdm
            ? 'Select Theatre Map · PostgreSQL Universal Maps'
            : 'Select Theatre Map · 60Hz Tactical Laboratory')
        }
        accent={isCyanAccent ? 'cyan' : 'amber'}
        icon={<IconMap size={18} />}
        backLabel={
          backLabel || (isArena ? 'Arena Lobby' : isTdm ? 'Unit Selection' : 'Command Bridge')
        }
        onBack={onBack}
        rightSlot={
          <>
            <button
              type="button"
              onClick={loadMaps}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.1] text-slate-300 hover:text-white text-xs font-semibold cursor-pointer transition"
            >
              <IconRefresh size={13} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={onOpenMapBuilder}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-sky-500/14 hover:bg-sky-500/24 border border-sky-400/40 text-sky-300 text-xs font-semibold cursor-pointer transition"
            >
              <IconOrbit size={14} />
              <span>Open Map Builder</span>
            </button>
          </>
        }
      />

      {/* Body */}
      <div className="relative z-10 flex-1 flex items-center justify-center p-6 overflow-hidden">
        <div
          className={`w-full max-w-5xl glass-panel-elevated tactical-corners ${
            isCyanAccent ? '' : 'tactical-corners-amber'
          } rounded-2xl p-6 sm:p-7 flex flex-col justify-between max-h-[84vh] animate-menu-in`}
        >
          <div className="min-h-0 flex flex-col">
            <div className="flex flex-wrap items-end justify-between gap-2 mb-5">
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
                <p className="text-xs text-slate-400 mt-1.5">
                  Select a saved {mapKindLabel} map from PostgreSQL to hydrate the live 60Hz environment.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg glass-recessed text-[11px] font-mono text-slate-300">
                {maps.length} {mapKindLabel}
                {maps.length === 1 ? '' : 's'} Available
              </span>
            </div>

            {loading ? (
              <div className="py-16 text-center text-xs font-mono text-slate-400">
                Loading saved {mapKindLabel} maps from PostgreSQL...
              </div>
            ) : maps.length === 0 ? (
              <div className="py-12 px-6 rounded-xl glass-recessed border border-dashed border-white/15 text-center flex flex-col items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-amber-500/12 border border-amber-400/35 text-amber-300 flex items-center justify-center">
                  <IconOrbit size={22} />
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
                <button
                  type="button"
                  onClick={onOpenMapBuilder}
                  className="mt-2 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-sky-400 to-cyan-400 hover:from-sky-300 hover:to-cyan-300 text-slate-950 font-display text-sm font-bold uppercase tracking-[0.12em] cursor-pointer transition shadow-lg"
                >
                  <span>Open Universal Map Builder</span>
                  <IconArrowRight size={15} />
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 overflow-y-auto menu-scroll pr-1 pb-2 max-h-[50vh]">
                {maps.map((m) => {
                  const isSelected = selectedMapId === m.id;
                  const dims = `${Math.round(m.width)} × ${Math.round(m.height)}`;
                  const objCount = m.placementCount ?? 0;
                  const ratio = m.height > 0 ? Math.max(0.65, Math.min(1.8, m.width / m.height)) : 1;

                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedMapId(m.id)}
                      className={`group text-left p-4 rounded-xl border cursor-pointer transition-all flex flex-col justify-between min-h-[168px] ${
                        isSelected
                          ? isCyanAccent
                            ? 'bg-cyan-500/[0.11] border-cyan-400/80 shadow-[0_0_28px_rgba(34,211,238,0.18)]'
                            : 'bg-amber-500/[0.11] border-amber-400/80 shadow-[0_0_28px_rgba(251,191,36,0.18)]'
                          : 'bg-[#080d1a]/75 border-white/[0.08] hover:border-white/25 hover:bg-[#0c1427]/85'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between text-[10px] font-mono mb-2.5">
                          <span
                            className={`px-2 py-0.5 rounded font-bold ${
                              isCyanAccent
                                ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-400/30'
                                : 'bg-amber-500/15 text-amber-300 border border-amber-400/30'
                            }`}
                          >
                            {isArena ? 'ARENA' : 'THEATRE'} #{m.id}
                          </span>
                          <span className="text-slate-400">{dims}</span>
                        </div>

                        {/* Subtle Aspect-Ratio Tactical Sector Preview */}
                        <div className="h-14 mb-3 rounded-lg glass-recessed flex items-center justify-center overflow-hidden relative">
                          <div
                            className="absolute inset-0 opacity-20"
                            style={{
                              backgroundImage:
                                'linear-gradient(to right, rgba(148,163,184,0.4) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.4) 1px, transparent 1px)',
                              backgroundSize: '14px 14px',
                            }}
                          />
                          <div
                            className={`relative rounded border ${
                              isSelected
                                ? isCyanAccent
                                  ? 'border-cyan-400/75 bg-cyan-400/10'
                                  : 'border-amber-400/75 bg-amber-400/10'
                                : 'border-white/20 bg-white/[0.03]'
                            }`}
                            style={{
                              height: 30,
                              width: Math.round(30 * ratio),
                            }}
                          />
                        </div>

                        <div className="font-display text-lg font-bold uppercase tracking-wide text-white truncate">
                          {m.name}
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5 line-clamp-2 leading-relaxed">
                          {m.description || 'Universal blueprint theatre sector'}
                        </p>
                      </div>

                      <div className="mt-3 pt-2.5 border-t border-white/[0.07] flex items-center justify-between text-[11px] font-mono text-slate-400">
                        <span>
                          {objCount} object{objCount === 1 ? '' : 's'}
                        </span>
                        {isSelected && (
                          <span
                            className={`inline-flex items-center gap-1 font-bold ${
                              isCyanAccent ? 'text-cyan-300' : 'text-amber-300'
                            }`}
                          >
                            <IconCheck size={12} />
                            SELECTED
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Footer Action */}
          <div className="pt-4 mt-5 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-mono text-slate-400 flex items-center gap-2">
              <span
                className={`w-2 h-2 rounded-full ${
                  selectedMap ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]' : 'bg-amber-400'
                }`}
              />
              {selectedMap ? (
                <span>
                  READY:{' '}
                  <strong className="text-emerald-300">
                    {selectedMap.name} (#{selectedMap.id})
                  </strong>
                </span>
              ) : (
                <span className="text-amber-300 font-semibold">
                  CREATE AN {mapKindLabel.toUpperCase()} MAP TO CONTINUE
                </span>
              )}
            </div>

            <button
              type="button"
              disabled={selectedMapId === null}
              onClick={() => {
                if (selectedMapId !== null) onLaunch(selectedMapId);
              }}
              className={`inline-flex items-center gap-2 px-7 py-3 rounded-xl font-display text-sm font-bold uppercase tracking-[0.14em] transition-all shadow-lg cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed active:scale-[0.99] ${
                isCyanAccent
                  ? 'bg-gradient-to-r from-emerald-400 to-cyan-400 hover:from-emerald-300 hover:to-cyan-300 text-slate-950 shadow-cyan-500/25'
                  : 'bg-gradient-to-r from-amber-400 to-orange-400 hover:from-amber-300 hover:to-orange-300 text-slate-950 shadow-amber-500/25'
              }`}
            >
              <span>
                {isArena
                  ? 'Select Arena Map'
                  : isTdm
                  ? 'Deploy 20v20 Skirmish Match'
                  : 'Launch Unit Testing Sandbox'}
              </span>
              <IconArrowRight size={15} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
