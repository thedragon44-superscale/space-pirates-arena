// src/components/common/MenuHeader.tsx
// Unified frosted-glass command header bar shared across menu and studio screens.
import React from 'react';
import { IconArrowLeft } from './TacticalIcons';

export type MenuHeaderAccent = 'cyan' | 'amber' | 'sky' | 'emerald';

export interface MenuHeaderProps {
  title: string;
  subtitle?: string;
  accent?: MenuHeaderAccent;
  icon?: React.ReactNode;
  backLabel?: string;
  onBack?: () => void;
  centerSlot?: React.ReactNode;
  rightSlot?: React.ReactNode;
  compact?: boolean;
}

const ACCENT_STYLES: Record<
  MenuHeaderAccent,
  { badge: string; title: string; glow: string }
> = {
  cyan: {
    badge: 'bg-cyan-500/12 border-cyan-400/35 text-cyan-300 shadow-[0_0_18px_rgba(34,211,238,0.16)]',
    title: 'text-white',
    glow: 'from-cyan-400/50 via-sky-400/20 to-transparent',
  },
  amber: {
    badge: 'bg-amber-500/12 border-amber-400/35 text-amber-300 shadow-[0_0_18px_rgba(251,191,36,0.16)]',
    title: 'text-white',
    glow: 'from-amber-400/55 via-orange-400/20 to-transparent',
  },
  sky: {
    badge: 'bg-sky-500/12 border-sky-400/35 text-sky-300 shadow-[0_0_18px_rgba(56,189,248,0.16)]',
    title: 'text-white',
    glow: 'from-sky-400/50 via-indigo-400/20 to-transparent',
  },
  emerald: {
    badge: 'bg-emerald-500/12 border-emerald-400/35 text-emerald-300 shadow-[0_0_18px_rgba(52,211,153,0.16)]',
    title: 'text-white',
    glow: 'from-emerald-400/50 via-cyan-400/20 to-transparent',
  },
};

export const MenuHeader: React.FC<MenuHeaderProps> = ({
  title,
  subtitle,
  accent = 'cyan',
  icon,
  backLabel = 'Command Bridge',
  onBack,
  centerSlot,
  rightSlot,
  compact = false,
}) => {
  const style = ACCENT_STYLES[accent];

  return (
    <header
      className={`relative z-20 shrink-0 bg-[#070b15]/78 backdrop-blur-xl border-b border-white/[0.08] shadow-[0_8px_30px_rgba(0,0,0,0.4)] ${
        compact ? 'px-4 py-2.5' : 'px-6 py-3.5'
      }`}
    >
      {/* Subtle top-edge accent shimmer line */}
      <div
        className={`pointer-events-none absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r ${style.glow}`}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Left: Back Navigation + Emblem + Title */}
        <div className="flex items-center gap-3.5 min-w-0">
          {onBack && (
            <>
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.1] hover:border-white/25 text-slate-200 hover:text-white text-xs font-semibold tracking-wide transition-all cursor-pointer shrink-0"
              >
                <IconArrowLeft size={14} className="text-slate-400" />
                <span>{backLabel}</span>
              </button>
              <div className="h-6 w-[1px] bg-white/[0.09] shrink-0 hidden sm:block" />
            </>
          )}

          {icon && (
            <div
              className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${style.badge}`}
            >
              {icon}
            </div>
          )}

          <div className="min-w-0">
            <h1
              className={`font-display ${
                compact ? 'text-base' : 'text-lg sm:text-xl'
              } font-bold uppercase tracking-[0.1em] leading-none truncate ${style.title}`}
            >
              {title}
            </h1>
            {subtitle && (
              <p className="text-[11px] font-mono text-slate-400 tracking-wide mt-1 truncate">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        {/* Center Optional Slot */}
        {centerSlot && <div className="flex items-center gap-2 shrink-0">{centerSlot}</div>}

        {/* Right Actions Slot */}
        {rightSlot && <div className="flex items-center gap-2.5 shrink-0">{rightSlot}</div>}
      </div>
    </header>
  );
};
