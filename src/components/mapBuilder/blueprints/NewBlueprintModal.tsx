// src/components/mapBuilder/blueprints/NewBlueprintModal.tsx
import React from 'react';
import { ENV_OBJECT_TYPE_META, EnvObjectType } from '../../../services/envService';
import { IconClose, IconLayers, IconOrbit } from '../../common/TacticalIcons';

export interface NewBlueprintModalProps {
  isOpen: boolean;
  savedCount: number;
  onSelectArchetype: (objectType: EnvObjectType) => void;
  onOpenLibrary: () => void;
  onClose: () => void;
}

const ARCHETYPE_CARDS: { type: EnvObjectType; description: string }[] = [
  {
    type: 'asteroid_cluster',
    description: 'Multi-rock formation with cover geometry and unlimited rocks or resource nodes.',
  },
  {
    type: 'asteroid_belt',
    description: 'Dense navigable corridor of rocks tuned for light-ship flanking routes.',
  },
  {
    type: 'mineral_planetoid',
    description: 'Compact solid rocky body with surface craters and optional orbiting moons.',
  },
  {
    type: 'major_world',
    description: 'Large planetary core with cave mouths, gravity well, and orbiting satellites.',
  },
  {
    type: 'gas_giant',
    description: 'Layered atmospheric giant with outer drag, deep storm zone, and plasma nodes.',
  },
  {
    type: 'nebula_field',
    description: 'Radar-opaque stealth volume that breaks target locks and slows heavy hulls.',
  },
  {
    type: 'singularity_rift',
    description: 'Repulsion anomaly that refracts projectiles and shields rare core nodes.',
  },
  {
    type: 'moon',
    description: 'Standalone satellite blueprint attachable to worlds, planetoids, and giants.',
  },
  {
    type: 'comet',
    description: 'High-speed transient celestial hazard sweeping across the battle sector.',
  },
];

export const NewBlueprintModal: React.FC<NewBlueprintModalProps> = ({
  isOpen,
  savedCount,
  onSelectArchetype,
  onOpenLibrary,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[#03060d]/75 backdrop-blur-md flex items-center justify-center p-4 select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl glass-panel-elevated tactical-corners tactical-corners-amber rounded-2xl p-5 sm:p-6 flex flex-col gap-4 animate-menu-in max-h-[90vh]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] pb-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/14 border border-amber-400/35 text-amber-300 flex items-center justify-center shrink-0">
              <IconOrbit size={18} />
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-mono font-bold uppercase tracking-[0.16em] text-amber-300 block">
                Universal Map Builder
              </span>
              <h2 className="font-display text-xl font-bold uppercase tracking-[0.08em] text-white leading-tight">
                New Celestial Blueprint
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Choose the type of map object to create and begin shaping it directly on the canvas.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close New Celestial Blueprint modal"
            className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-rose-500/25 border border-white/10 hover:border-rose-400/40 text-slate-300 hover:text-rose-200 transition cursor-pointer shrink-0"
          >
            <IconClose size={14} />
          </button>
        </div>

        {/* 3x3 Archetype Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 overflow-y-auto menu-scroll pr-0.5">
          {ARCHETYPE_CARDS.map(({ type, description }) => {
            const meta = ENV_OBJECT_TYPE_META[type];
            return (
              <button
                key={type}
                type="button"
                onClick={() => onSelectArchetype(type)}
                className="group text-left p-3.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.08] hover:border-white/25 transition cursor-pointer flex flex-col gap-1.5"
                style={{ borderLeftColor: meta.color, borderLeftWidth: 3 }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-bold uppercase tracking-[0.06em] text-slate-100 group-hover:text-white transition">
                    {meta.label}
                  </span>
                  <span
                    className="px-1.5 py-0.5 rounded bg-[#040814]/90 border border-white/10 text-[9px] font-mono font-bold uppercase shrink-0"
                    style={{ color: meta.color }}
                  >
                    {meta.short}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 group-hover:text-slate-300 leading-snug">
                  {description}
                </p>
              </button>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-white/[0.08]">
          <span className="text-[11px] font-mono text-slate-500">
            Click any archetype to start building immediately.
          </span>

          <button
            type="button"
            onClick={onOpenLibrary}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.11] border border-white/10 text-slate-200 text-xs font-semibold cursor-pointer transition"
          >
            <IconLayers size={13} />
            <span>Load Saved Blueprint ({savedCount})</span>
          </button>
        </div>
      </div>
    </div>
  );
};
