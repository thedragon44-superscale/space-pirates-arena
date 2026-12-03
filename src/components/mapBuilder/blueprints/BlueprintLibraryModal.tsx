// src/components/mapBuilder/blueprints/BlueprintLibraryModal.tsx
import React, { useMemo, useState } from 'react';
import {
  ENV_OBJECT_TYPE_META,
  EnvBlueprint,
  EnvObjectType,
} from '../../../services/envService';
import { IconClose, IconLayers, IconPlus, IconTrash } from '../../common/TacticalIcons';

export interface BlueprintLibraryModalProps {
  isOpen: boolean;
  blueprints: EnvBlueprint[];
  activeBlueprintId: number | null;
  loading: boolean;
  onSelect: (bp: EnvBlueprint) => void;
  onDuplicate: (bp: EnvBlueprint) => void;
  onDelete: (bp: EnvBlueprint) => void;
  onOpenNewPicker: () => void;
  onClose: () => void;
}

const ALL_TYPES: EnvObjectType[] = [
  'asteroid_cluster',
  'asteroid_belt',
  'nebula_field',
  'singularity_rift',
  'mineral_planetoid',
  'major_world',
  'gas_giant',
  'moon',
  'comet',
];

export const BlueprintLibraryModal: React.FC<BlueprintLibraryModalProps> = ({
  isOpen,
  blueprints,
  activeBlueprintId,
  loading,
  onSelect,
  onDuplicate,
  onDelete,
  onOpenNewPicker,
  onClose,
}) => {
  const [filterType, setFilterType] = useState<'all' | EnvObjectType>('all');
  const [query, setQuery] = useState<string>('');

  const editableBlueprints = useMemo(
    () => blueprints.filter((b) => b.objectType !== 'command_base'),
    [blueprints]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return editableBlueprints.filter((b) => {
      if (filterType !== 'all' && b.objectType !== filterType) return false;
      if (q && !b.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [editableBlueprints, filterType, query]);

  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[#03060d]/75 backdrop-blur-md flex items-center justify-center p-4 select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl h-[78vh] glass-panel-elevated tactical-corners rounded-2xl flex flex-col overflow-hidden animate-menu-in"
      >
        {/* Header */}
        <div className="shrink-0 px-5 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-sky-500/14 border border-sky-400/35 text-sky-300 flex items-center justify-center shrink-0">
              <IconLayers size={17} />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-white leading-none">
                Saved Object Blueprints
              </h2>
              <p className="text-[11px] font-mono text-slate-400 mt-1">
                {blueprints.length} blueprint{blueprints.length === 1 ? '' : 's'} in PostgreSQL
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search blueprints..."
              className="w-48 px-3 py-1.5 rounded-lg bg-[#040814]/85 border border-white/10 focus:border-sky-400/60 focus:outline-none text-xs text-slate-100 placeholder:text-slate-500"
            />
            <button
              type="button"
              onClick={onOpenNewPicker}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-amber-400 to-orange-400 hover:from-amber-300 hover:to-orange-300 text-slate-950 font-display text-xs font-bold uppercase tracking-[0.09em] cursor-pointer transition"
            >
              <IconPlus size={13} />
              <span>New Blueprint</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Saved Blueprints modal"
              className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-rose-500/25 border border-white/10 hover:border-rose-400/40 text-slate-300 hover:text-rose-200 transition cursor-pointer"
            >
              <IconClose size={14} />
            </button>
          </div>
        </div>

        {/* Archetype Filter Bar */}
        <div className="shrink-0 px-5 py-2.5 border-b border-white/[0.07] bg-[#040814]/45 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setFilterType('all')}
            className={`px-2.5 py-1 rounded-md text-[10px] font-mono font-bold uppercase cursor-pointer transition ${
              filterType === 'all'
                ? 'bg-sky-400 text-slate-950'
                : 'bg-white/[0.04] text-slate-400 hover:text-slate-100'
            }`}
          >
            All ({blueprints.length})
          </button>
          {ALL_TYPES.map((t) => {
            const meta = ENV_OBJECT_TYPE_META[t];
            const count = blueprints.filter((b) => b.objectType === t).length;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setFilterType(t)}
                className={`px-2.5 py-1 rounded-md text-[10px] font-mono font-bold cursor-pointer transition ${
                  filterType === t
                    ? 'bg-sky-400 text-slate-950'
                    : 'bg-white/[0.04] text-slate-400 hover:text-slate-100'
                }`}
              >
                {meta.short}
                {count > 0 ? ` (${count})` : ''}
              </button>
            );
          })}
        </div>

        {/* Blueprint Cards Grid */}
        <div className="flex-1 min-h-0 overflow-y-auto menu-scroll p-5">
          {loading ? (
            <div className="h-full flex items-center justify-center text-xs font-mono text-slate-500">
              Loading saved blueprints...
            </div>
          ) : filtered.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center gap-3 text-center text-xs font-mono text-slate-500">
              <span>No saved blueprints match this filter.</span>
              <button
                type="button"
                onClick={onOpenNewPicker}
                className="px-3.5 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-300 font-semibold cursor-pointer transition"
              >
                + Create New Celestial Blueprint
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filtered.map((bp) => {
                const isSelected = activeBlueprintId !== null && bp.blueprintId === activeBlueprintId;
                const meta = ENV_OBJECT_TYPE_META[bp.objectType];
                const nodeCount = bp.components.filter((c) => c.is_node).length;

                return (
                  <div
                    key={bp.blueprintId}
                    onClick={() => onSelect(bp)}
                    className={`p-3.5 rounded-xl border cursor-pointer transition flex flex-col justify-between gap-2.5 ${
                      isSelected
                        ? 'bg-sky-500/14 border-sky-400/75 shadow-[0_0_18px_rgba(56,189,248,0.16)]'
                        : 'bg-white/[0.025] border-white/[0.08] hover:border-white/25 hover:bg-white/[0.055]'
                    }`}
                    style={{ borderLeftColor: meta.color, borderLeftWidth: 3 }}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-semibold text-sm text-slate-100 leading-tight truncate">
                          {bp.name}
                        </div>
                        <span className="text-[10px] font-mono text-slate-500 shrink-0">
                          #{bp.blueprintId}
                        </span>
                      </div>
                      <span
                        className="inline-block mt-0.5 text-[10px] font-mono font-bold uppercase tracking-wide"
                        style={{ color: meta.color }}
                      >
                        {meta.label}
                      </span>

                      <div className="text-[10px] font-mono text-slate-400 flex flex-wrap gap-x-2 gap-y-0.5 mt-2">
                        <span>{bp.components.length} parts</span>
                        {nodeCount > 0 && <span className="text-sky-300">· {nodeCount} nodes</span>}
                        {bp.orbitingChildren.length > 0 && (
                          <span className="text-amber-300">
                            · {bp.orbitingChildren.length} moon
                            {bp.orbitingChildren.length === 1 ? '' : 's'}
                          </span>
                        )}
                        <span>· R:{Math.round(bp.boundingRadius)}</span>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-1.5 pt-2 border-t border-white/[0.07]"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onSelect(bp)}
                        className="flex-1 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/28 border border-sky-400/35 text-[10px] text-sky-200 font-semibold cursor-pointer transition"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => onDuplicate(bp)}
                        className="flex-1 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.11] text-[10px] text-slate-300 font-semibold cursor-pointer transition"
                      >
                        Copy
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(bp)}
                        title="Delete blueprint"
                        aria-label={`Delete ${bp.name}`}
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
