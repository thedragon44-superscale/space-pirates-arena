// src/components/common/LoadingIndicator.tsx
import React from 'react';
import spaIcon from '../../assets/spa_icon_128.png';
import { TacticalFrame } from '../ui/tactical';

interface LoadingIndicatorProps {
  message?: string;
  fullScreen?: boolean;
}

export const LoadingIndicator: React.FC<LoadingIndicatorProps> = ({
  message = 'SYNCHRONIZING TELEMETRY...',
  fullScreen = true,
}) => {
  const containerStyle = fullScreen
    ? 'fixed inset-0 bg-[var(--spa-bg-obsidian)]/95 z-[9999] flex flex-col items-center justify-center gap-4 select-none'
    : 'relative overflow-hidden w-full py-12 flex flex-col items-center justify-center gap-4';

  return (
    <div className={containerStyle}>
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(34,211,238,0.1)_0%,rgba(5,8,17,0.85)_65%,rgba(5,8,17,0.98)_100%)]" />

      <TacticalFrame
        variant="bulkhead"
        chamfer="lg"
        accent="cyan"
        className="relative max-w-md mx-4"
        contentClassName="px-10 py-8 flex flex-col items-center justify-center text-center"
      >
        {/* Dual Orbital Targeting Rings */}
        <div className="relative w-20 h-20 flex items-center justify-center mb-5">
          <div className="absolute inset-0 rounded-full border-2 border-[var(--spa-cyan)]/15 border-t-[var(--spa-cyan)] animate-spin" />
          <div className="absolute inset-2.5 rounded-full border border-[var(--spa-amber)]/20 border-b-[var(--spa-amber)]/80 animate-spin [animation-direction:reverse] [animation-duration:2.4s]" />
          <img
            src={spaIcon}
            alt="Space Pirate's Arena"
            className="w-10 h-10 object-contain drop-shadow-[0_0_14px_rgba(34,211,238,0.65)]"
            draggable={false}
          />
        </div>

        <h2 className="font-display text-base font-bold text-[var(--spa-text-primary)] tracking-[0.26em] uppercase mb-1.5">
          Tactical Command
        </h2>
        <span className="text-[11px] font-mono text-[var(--spa-cyan)] tracking-[0.14em] uppercase">
          {message}
        </span>
      </TacticalFrame>
    </div>
  );
};
