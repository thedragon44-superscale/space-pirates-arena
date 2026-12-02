// src/components/mapBuilder/composer/NewMapModal.tsx
import React, { useState } from 'react';
import { MapType } from '../../../services/mapService';
import { IconClose, IconMap, IconPlus } from '../../common/TacticalIcons';
import { MAP_TYPE_META, THEATRE_PRESETS } from './composerTypes';

export interface NewMapModalProps {
  isOpen: boolean;
  savedCount: number;
  spaArenaWidth: number;
  spaArenaHeight: number;
  onCreateMap: (mapType: MapType, width: number, height: number, defaultName?: string) => void;
  onOpenLibrary: () => void;
  onClose: () => void;
}

export const NewMapModal: React.FC<NewMapModalProps> = ({
  isOpen,
  savedCount,
  spaArenaWidth,
  spaArenaHeight,
  onCreateMap,
  onOpenLibrary,
  onClose,
}) => {
  const [selectedType, setSelectedType] = useState<MapType>('arena');
  const [customW, setCustomW] = useState<number>(8000);
  const [customH, setCustomH] = useState<number>(8000);

  if (!isOpen) return null;

  const isArena = selectedType === 'arena';
  const safeSpaW = Math.max(800, Math.round(spaArenaWidth || 2400));
  const safeSpaH = Math.max(600, Math.round(spaArenaHeight || 1350));

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[#03060d]/75 backdrop-blur-md flex items-center justify-center p-4 select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl glass-panel-elevated tactical-corners rounded-2xl p-5 sm:p-6 flex flex-col gap-4 animate-menu-in max-h-[90vh] overflow-y-auto menu-scroll"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] pb-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                isArena
                  ? 'bg-amber-500/14 border-amber-400/35 text-amber-300'
                  : 'bg-cyan-500/14 border-cyan-400/35 text-cyan-300'
              }`}
            >
              <IconMap size={18} />
            </div>
            <div className="min-w-0">
              <span
                className={`text-[10px] font-mono font-bold uppercase tracking-[0.16em] block ${
                  isArena ? 'text-amber-300' : 'text-cyan-300'
                }`}
              >
                Universal Map Composer
              </span>
              <h2 className="font-display text-xl font-bold uppercase tracking-[0.08em] text-white leading-tight">
                Create New Map
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Choose between a fixed-viewport Arena map or a customizable Theatre sector.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close New Map modal"
            className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-rose-500/25 border border-white/10 hover:border-rose-400/40 text-slate-300 hover:text-rose-200 transition cursor-pointer shrink-0"
          >
            <IconClose size={14} />
          </button>
        </div>

        {/* Map Type Selector: Arena vs Theatre */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(['arena', 'theatre'] as MapType[]).map((type) => {
            const meta = MAP_TYPE_META[type];
            const active = selectedType === type;
            return (
              <button
                key={type}
                type="button"
                onClick={() => setSelectedType(type)}
                className={`text-left p-3.5 rounded-xl border transition cursor-pointer flex flex-col gap-1 ${
                  active
                    ? type === 'arena'
                      ? 'bg-amber-500/12 border-amber-400/75 shadow-[0_0_20px_rgba(251,191,36,0.14)]'
                      : 'bg-cyan-500/12 border-cyan-400/75 shadow-[0_0_20px_rgba(34,211,238,0.14)]'
                    : 'bg-white/[0.025] hover:bg-white/[0.06] border-white/[0.08]'
                }`}
                style={{ borderLeftColor: meta.accent, borderLeftWidth: 3 }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-base font-bold uppercase tracking-[0.07em] text-white">
                    {meta.label}
                  </span>
                  <span
                    className="px-1.5 py-0.5 rounded bg-[#040814]/90 border border-white/10 text-[9px] font-mono font-bold uppercase"
                    style={{ color: meta.accent }}
                  >
                    {meta.short}
                  </span>
                </div>
                <span className="text-[10px] font-mono text-slate-300">{meta.modesLabel}</span>
                <p className="text-[11px] text-slate-400 leading-snug mt-0.5">{meta.description}</p>
              </button>
            );
          })}
        </div>

        {/* Conditional Body: Arena (Locked SPA Viewport) vs Theatre (Presets + Custom) */}
        {isArena ? (
          <div className="p-4 sm:p-5 rounded-xl glass-recessed border border-amber-400/25 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <span className="font-display text-base font-bold uppercase tracking-[0.07em] text-white">
                  Fixed SPA Viewport
                </span>
                <span className="px-2 py-0.5 rounded bg-[#040814]/90 border border-amber-400/35 text-[10px] font-mono font-bold text-amber-300">
                  {safeSpaW}×{safeSpaH} px · LOCKED
                </span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed max-w-md">
                Arena maps automatically match the authoritative Space Pirate&apos;s Arena ruleset
                dimensions with 4 cardinal (N / S / E / W) base safe-zone guides. Custom dimensions are disabled.
              </p>
            </div>

            <button
              type="button"
              onClick={() => onCreateMap('arena', safeSpaW, safeSpaH, 'New Arena')}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 hover:from-amber-300 hover:to-orange-300 text-slate-950 font-display text-xs font-bold uppercase tracking-[0.1em] cursor-pointer transition shadow-md shrink-0"
            >
              <IconPlus size={14} />
              <span>Create Arena Map</span>
            </button>
          </div>
        ) : (
          <>
            {/* 3 Theatre Preset Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {THEATRE_PRESETS.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => onCreateMap('theatre', preset.w, preset.h, `New ${preset.label}`)}
                  className="group text-left p-4 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.08] hover:border-white/25 transition cursor-pointer flex flex-col justify-between gap-2.5"
                  style={{ borderLeftColor: preset.accent, borderLeftWidth: 3 }}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-base font-bold uppercase tracking-[0.06em] text-slate-100 group-hover:text-white transition">
                        {preset.label}
                      </span>
                    </div>
                    <span
                      className="inline-block mt-1 px-1.5 py-0.5 rounded bg-[#040814]/90 border border-white/10 text-[10px] font-mono font-bold"
                      style={{ color: preset.accent }}
                    >
                      {preset.badge}
                    </span>
                    <p className="text-[11px] text-slate-400 group-hover:text-slate-300 leading-snug mt-2">
                      {preset.description}
                    </p>
                  </div>
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-cyan-300 opacity-80 group-hover:opacity-100">
                    Start Composing &rarr;
                  </span>
                </button>
              ))}
            </div>

            {/* Custom Size Strip (Theatre Only) */}
            <div className="p-3.5 rounded-xl glass-recessed flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap items-end gap-2.5">
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-mono uppercase text-slate-400">Custom Width</span>
                  <input
                    type="number"
                    min="800"
                    max="30000"
                    step="200"
                    value={customW}
                    onChange={(e) =>
                      setCustomW(Math.max(800, Math.min(30000, Number(e.target.value) || 2400)))
                    }
                    className="w-28 px-2.5 py-1.5 rounded-lg bg-[#040814]/90 border border-white/10 focus:border-cyan-400/60 focus:outline-none font-mono text-xs text-slate-100"
                  />
                </label>
                <span className="pb-2 text-xs font-mono text-slate-500">×</span>
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-mono uppercase text-slate-400">Custom Height</span>
                  <input
                    type="number"
                    min="800"
                    max="30000"
                    step="200"
                    value={customH}
                    onChange={(e) =>
                      setCustomH(Math.max(800, Math.min(30000, Number(e.target.value) || 1600)))
                    }
                    className="w-28 px-2.5 py-1.5 rounded-lg bg-[#040814]/90 border border-white/10 focus:border-cyan-400/60 focus:outline-none font-mono text-xs text-slate-100"
                  />
                </label>
              </div>

              <button
                type="button"
                onClick={() => onCreateMap('theatre', customW, customH, 'New Custom Theatre')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-cyan-500/18 hover:bg-cyan-500/30 border border-cyan-400/45 text-cyan-200 font-display text-xs font-bold uppercase tracking-[0.09em] cursor-pointer transition"
              >
                <IconPlus size={13} />
                <span>Create Custom ({customW}×{customH})</span>
              </button>
            </div>
          </>
        )}

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-white/[0.08]">
          <span className="text-[11px] font-mono text-slate-500">
            {isArena
              ? 'Arena dimensions stay locked to the Space Pirate’s Arena viewport.'
              : 'Theatre dimensions can be adjusted anytime inside Map Properties.'}
          </span>

          <button
            type="button"
            onClick={onOpenLibrary}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.11] border border-white/10 text-slate-200 text-xs font-semibold cursor-pointer transition"
          >
            <IconMap size={13} />
            <span>Load Saved Map ({savedCount})</span>
          </button>
        </div>
      </div>
    </div>
  );
};
