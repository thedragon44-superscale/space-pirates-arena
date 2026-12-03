// src/components/mapBuilder/composer/MapLibraryModal.tsx
import React, { useMemo, useState } from 'react';
import { MapDefinition } from '../../../services/mapService';
import { IconClose, IconMap, IconPlus, IconTrash } from '../../common/TacticalIcons';
import { MAP_TYPE_META } from './composerTypes';

export interface MapLibraryModalProps {
  isOpen: boolean;
  maps: MapDefinition[];
  activeMapId: number | null;
  loading: boolean;
  onSelectMap: (mapId: number) => void;
  onDeleteMap: (mapId: number) => void;
  onOpenNewModal: () => void;
  onClose: () => void;
}

export const MapLibraryModal: React.FC<MapLibraryModalProps> = ({
  isOpen,
  maps,
  activeMapId,
  loading,
  onSelectMap,
  onDeleteMap,
  onOpenNewModal,
  onClose,
}) => {
  const [query, setQuery] = useState<string>('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return maps.filter((m) => {
      if (
        q &&
        !m.name.toLowerCase().includes(q) &&
        !(m.description || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [maps, query]);

  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[#03060d]/75 backdrop-blur-md flex items-center justify-center p-4 select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl h-[76vh] glass-panel-elevated tactical-corners rounded-2xl flex flex-col overflow-hidden animate-menu-in"
      >
        {/* Header */}
        <div className="shrink-0 px-5 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/14 border border-cyan-400/35 text-cyan-300 flex items-center justify-center shrink-0">
              <IconMap size={17} />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-white leading-none">
                Saved Arena Maps
              </h2>
              <p className="text-[11px] font-mono text-slate-400 mt-1">
                {maps.length} arena map{maps.length === 1 ? '' : 's'} in PostgreSQL
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search maps..."
              className="w-48 px-3 py-1.5 rounded-lg bg-[#040814]/85 border border-white/10 focus:border-cyan-400/60 focus:outline-none text-xs text-slate-100 placeholder:text-slate-500"
            />
            <button
              type="button"
              onClick={onOpenNewModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-cyan-400 to-sky-400 hover:from-cyan-300 hover:to-sky-300 text-slate-950 font-display text-xs font-bold uppercase tracking-[0.09em] cursor-pointer transition"
            >
              <IconPlus size={13} />
              <span>New Map</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Saved Maps modal"
              className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-rose-500/25 border border-white/10 hover:border-rose-400/40 text-slate-300 hover:text-rose-200 transition cursor-pointer"
            >
              <IconClose size={14} />
            </button>
          </div>
        </div>

        {/* Map Cards Grid */}
        <div className="flex-1 min-h-0 overflow-y-auto menu-scroll p-5">
          {loading ? (
            <div className="h-full flex items-center justify-center text-xs font-mono text-slate-500">
              Loading saved maps...
            </div>
          ) : filtered.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center gap-3 text-center text-xs font-mono text-slate-500">
              <span>No saved maps match this filter.</span>
              <button
                type="button"
                onClick={onOpenNewModal}
                className="px-3.5 py-2 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-300 font-semibold cursor-pointer transition"
              >
                + Create New Map
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filtered.map((m) => {
                const isSelected = activeMapId !== null && m.id === activeMapId;
                const meta = MAP_TYPE_META.arena;

                return (
                  <div
                    key={m.id}
                    onClick={() => onSelectMap(m.id)}
                    className={`p-3.5 rounded-xl border cursor-pointer transition flex flex-col justify-between gap-2.5 ${
                      isSelected
                        ? 'bg-amber-500/14 border-amber-400/75 shadow-[0_0_18px_rgba(251,191,36,0.16)]'
                        : 'bg-white/[0.025] border-white/[0.08] hover:border-white/25 hover:bg-white/[0.055]'
                    }`}
                    style={{ borderLeftColor: meta.accent, borderLeftWidth: 3 }}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-semibold text-sm text-slate-100 leading-tight truncate">
                          {m.name}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className="px-1.5 py-0.5 rounded bg-[#040814]/90 border border-white/10 text-[9px] font-mono font-bold uppercase"
                            style={{ color: meta.accent }}
                          >
                            {m.baseCount && m.baseCount > 0 ? `${m.baseCount} BASES` : meta.short}
                          </span>
                          <span className="text-[10px] font-mono text-slate-500">#{m.id}</span>
                        </div>
                      </div>
                      <div
                        className="text-[10px] font-mono mt-1 flex flex-wrap gap-x-2"
                        style={{ color: meta.accent }}
                      >
                        <span>
                          {Math.round(m.width)}×{Math.round(m.height)}
                        </span>
                        <span className="text-slate-400">
                          · {m.placementCount ?? 0} object{(m.placementCount ?? 0) === 1 ? '' : 's'}
                        </span>
                      </div>
                      {m.description && (
                        <p className="text-[11px] text-slate-400 mt-1.5 line-clamp-2 leading-snug">
                          {m.description}
                        </p>
                      )}
                    </div>

                    <div
                      className="flex items-center gap-1.5 pt-2 border-t border-white/[0.07]"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectMap(m.id)}
                        className="flex-1 py-1 rounded-lg border text-[10px] font-semibold cursor-pointer transition bg-amber-500/15 hover:bg-amber-500/28 border-amber-400/35 text-amber-200"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteMap(m.id)}
                        title="Delete map"
                        aria-label={`Delete ${m.name}`}
                        className="p-1.5 rounded-lg bg-rose-500/12 hover:bg-rose-500/28 text-rose-300 cursor-pointer transition"
                      >
                        <IconTrash size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
