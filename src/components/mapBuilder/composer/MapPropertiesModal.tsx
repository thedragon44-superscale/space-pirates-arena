// src/components/mapBuilder/composer/MapPropertiesModal.tsx
import React from 'react';
import { MapType } from '../../../services/mapService';
import { FloatingWindow } from '../../common/FloatingWindow';
import { MAP_TYPE_META, THEATRE_PRESETS } from './composerTypes';

export interface MapPropertiesModalProps {
  isOpen: boolean;
  onClose: () => void;
  boundsRef: React.RefObject<HTMLElement | null>;
  zIndex: number;
  onFocus: () => void;
  editingMapId: number | null;
  mapType: MapType;
  mapName: string;
  mapDescription: string;
  arenaW: number;
  arenaH: number;
  placementCount: number;
  saving: boolean;
  dirty: boolean;
  statusMsg: string | null;
  errorMsg: string | null;
  onChangeName: (name: string) => void;
  onChangeDescription: (desc: string) => void;
  onChangeArenaSize: (w: number, h: number) => void;
  onSave: () => void;
  onDelete: () => void;
}

export const MapPropertiesModal: React.FC<MapPropertiesModalProps> = ({
  isOpen,
  onClose,
  boundsRef,
  zIndex,
  onFocus,
  editingMapId,
  mapType,
  mapName,
  mapDescription,
  arenaW,
  arenaH,
  placementCount,
  saving,
  dirty,
  statusMsg,
  errorMsg,
  onChangeName,
  onChangeDescription,
  onChangeArenaSize,
  onSave,
  onDelete,
}) => {
  const isArena = mapType === 'arena';
  const typeMeta = MAP_TYPE_META[mapType];

  const inputClass =
    'w-full px-2.5 py-1.5 rounded-lg bg-[#040814]/85 border border-white/10 focus:border-cyan-400/60 focus:outline-none text-slate-100 text-xs transition';

  return (
    <FloatingWindow
      title="Map Properties"
      subtitle={`${editingMapId ? `Map #${editingMapId}` : 'Unsaved Map'} · ${arenaW}×${arenaH} · ${placementCount} placed`}
      badge={
        <div className="flex items-center gap-1 shrink-0">
          <span
            className="px-1.5 py-0.5 rounded bg-[#040814]/90 border border-white/10 text-[9px] font-mono font-bold uppercase"
            style={{ color: typeMeta.accent }}
          >
            {typeMeta.short}
          </span>
          {dirty && (
            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[9px] font-mono font-bold uppercase">
              Unsaved
            </span>
          )}
        </div>
      }
      accentColor={typeMeta.accent}
      isOpen={isOpen}
      onClose={onClose}
      defaultAnchor="top-right"
      defaultOffset={{ x: 16, y: 16 }}
      boundsRef={boundsRef}
      zIndex={zIndex}
      onFocus={onFocus}
      widthClass="w-[330px]"
      maxHeightClass="max-h-[calc(100%-32px)]"
      footer={
        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={saving || !mapName.trim()}
            onClick={onSave}
            className={`w-full py-2 rounded-lg font-display font-bold text-xs uppercase tracking-[0.12em] disabled:opacity-40 text-slate-950 transition cursor-pointer shadow-md ${
              isArena
                ? 'bg-gradient-to-r from-amber-400 to-orange-400 hover:from-amber-300 hover:to-orange-300'
                : 'bg-gradient-to-r from-cyan-400 to-sky-400 hover:from-cyan-300 hover:to-sky-300'
            }`}
          >
            {saving ? 'Saving to PostgreSQL...' : editingMapId ? 'Save Map' : 'Create & Save Map'}
          </button>

          {editingMapId !== null && (
            <button
              type="button"
              disabled={saving}
              onClick={onDelete}
              className="w-full py-1.5 rounded-lg font-mono font-bold text-[11px] uppercase tracking-wider bg-rose-500/10 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 transition cursor-pointer"
            >
              Delete Map
            </button>
          )}
        </div>
      }
    >
      <div className="p-3.5 flex flex-col gap-3.5 text-xs font-mono">
        {/* Map Type Readout */}
        <div className="p-2.5 rounded-lg glass-recessed flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
              Map Type
            </div>
            <div className="text-[11px] text-slate-200 font-sans truncate mt-0.5">
              {typeMeta.modesLabel}
            </div>
          </div>
          <span
            className="px-2 py-0.5 rounded bg-[#040814]/90 border border-white/10 text-[10px] font-bold uppercase shrink-0"
            style={{ color: typeMeta.accent }}
          >
            {typeMeta.short}
          </span>
        </div>

        {/* Sector Identity */}
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
              {isArena ? 'Arena Name' : 'Theatre Name'}
            </span>
            <input
              type="text"
              value={mapName}
              onChange={(e) => onChangeName(e.target.value)}
              placeholder={isArena ? 'Enter arena name...' : 'Enter theatre name...'}
              className={`${inputClass} font-bold`}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
              Tactical Description
            </span>
            <textarea
              rows={2}
              value={mapDescription}
              onChange={(e) => onChangeDescription(e.target.value)}
              placeholder="Short tactical notes for players..."
              className={`${inputClass} resize-none font-sans text-slate-300`}
            />
          </label>
        </div>

        {/* Dimensions: Locked SPA Viewport (Arena) vs Editable Presets & Custom (Theatre) */}
        <div className="flex flex-col gap-2 pt-3 border-t border-white/[0.08]">
          <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
            {isArena ? 'Fixed SPA Viewport' : 'Theatre Dimensions'}
          </span>

          {isArena ? (
            <div className="p-3 rounded-lg bg-amber-500/[0.07] border border-amber-400/25 flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-amber-300">
                  {arenaW} × {arenaH} px
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#040814]/90 border border-amber-400/35 text-[9px] font-bold uppercase text-amber-200">
                  Locked
                </span>
              </div>
              <p className="text-[11px] font-sans text-slate-400 leading-snug">
                Locked to the authoritative Space Pirate&apos;s Arena ruleset viewport.
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] text-slate-500">Width (px)</span>
                  <input
                    type="number"
                    min="800"
                    max="30000"
                    step="200"
                    value={arenaW}
                    onChange={(e) =>
                      onChangeArenaSize(Math.max(800, Number(e.target.value) || 2400), arenaH)
                    }
                    className={inputClass}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] text-slate-500">Height (px)</span>
                  <input
                    type="number"
                    min="800"
                    max="30000"
                    step="200"
                    value={arenaH}
                    onChange={(e) =>
                      onChangeArenaSize(arenaW, Math.max(800, Number(e.target.value) || 1600))
                    }
                    className={inputClass}
                  />
                </label>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {THEATRE_PRESETS.map((pr) => {
                  const isCurrent = arenaW === pr.w && arenaH === pr.h;
                  return (
                    <button
                      key={pr.key}
                      type="button"
                      onClick={() => onChangeArenaSize(pr.w, pr.h)}
                      className={`px-2 py-1 rounded-md text-[10px] border cursor-pointer transition ${
                        isCurrent
                          ? 'bg-cyan-500/20 border-cyan-400/65 text-cyan-200 font-bold'
                          : 'bg-[#040814]/80 hover:bg-white/[0.08] border-white/10 text-slate-300'
                      }`}
                    >
                      {pr.badge}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {errorMsg && (
          <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/50 text-rose-300 text-[11px]">
            {errorMsg}
          </div>
        )}
        {statusMsg && (
          <div className="p-2.5 rounded-lg bg-emerald-500/15 border border-emerald-500/50 text-emerald-300 text-[11px]">
            {statusMsg}
          </div>
        )}
      </div>
    </FloatingWindow>
  );
};
