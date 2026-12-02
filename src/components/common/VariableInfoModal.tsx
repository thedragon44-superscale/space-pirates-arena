import React from 'react';
import { VariableDoc } from '../../constants/variableDocs';
import { IconClose } from './TacticalIcons';

interface VariableInfoModalProps {
  doc: VariableDoc | null;
  onClose: () => void;
}

export const VariableInfoModal: React.FC<VariableInfoModalProps> = ({ doc, onClose }) => {
  if (!doc) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-[#03060d]/80 backdrop-blur-md z-50 flex justify-center items-center p-4 select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md glass-panel-elevated tactical-corners rounded-2xl p-6 flex flex-col gap-4 relative animate-menu-in"
      >
        <div className="flex justify-between items-start border-b border-white/[0.08] pb-3">
          <div>
            <span className="text-[10px] font-mono font-bold text-amber-300 uppercase tracking-[0.16em] block">
              {doc.category}
            </span>
            <h2 className="font-display text-xl font-bold text-white uppercase tracking-wide mt-0.5">
              {doc.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-rose-500/25 border border-white/10 hover:border-rose-400/40 text-slate-300 hover:text-rose-200 transition cursor-pointer"
          >
            <IconClose size={14} />
          </button>
        </div>

        <div className="flex flex-col gap-3">
          <div className="glass-recessed rounded-xl p-3.5">
            <span className="text-[10px] font-mono font-bold text-cyan-300 uppercase tracking-wider block mb-1">
              Functional Effect
            </span>
            <p className="text-xs text-slate-300 leading-relaxed">{doc.effect}</p>
          </div>

          <div className="glass-recessed rounded-xl p-3.5">
            <span className="text-[10px] font-mono font-bold text-amber-300 uppercase tracking-wider block mb-1">
              In-Game Manifestation
            </span>
            <p className="text-xs text-slate-300 leading-relaxed">{doc.manifestation}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full bg-gradient-to-r from-cyan-400 to-sky-400 hover:from-cyan-300 hover:to-sky-300 text-slate-950 font-display text-sm font-bold py-2.5 rounded-xl uppercase tracking-[0.14em] transition-all shadow-lg mt-1 cursor-pointer"
        >
          Got It
        </button>
      </div>
    </div>
  );
};
