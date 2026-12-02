// src/components/common/LoadingIndicator.tsx
import React from 'react';
import dragonLogo from '../../assets/dragon_logo.png';

interface LoadingIndicatorProps {
  message?: string;
  fullScreen?: boolean;
}

export const LoadingIndicator: React.FC<LoadingIndicatorProps> = ({
  message = 'SYNCHRONIZING TELEMETRY...',
  fullScreen = true,
}) => {
  const containerStyle = fullScreen
    ? 'fixed inset-0 bg-[#050811]/90 backdrop-blur-xl z-[9999] flex flex-col items-center justify-center gap-4 select-none'
    : 'w-full py-12 flex flex-col items-center justify-center gap-4';

  return (
    <div className={containerStyle}>
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(34,211,238,0.12)_0%,rgba(5,8,17,0.85)_65%,rgba(5,8,17,0.98)_100%)]" />

      <div className="relative glass-panel-elevated tactical-corners rounded-2xl px-10 py-8 flex flex-col items-center justify-center text-center max-w-md mx-4">
        {/* Dual Orbital Targeting Rings */}
        <div className="relative w-20 h-20 flex items-center justify-center mb-5">
          <div className="absolute inset-0 rounded-full border-2 border-cyan-400/15 border-t-cyan-400 animate-spin" />
          <div className="absolute inset-2.5 rounded-full border border-amber-400/20 border-b-amber-400/80 animate-spin [animation-direction:reverse] [animation-duration:2.4s]" />
          <img
            src={dragonLogo}
            alt="Loading Emblem"
            className="w-9 h-9 object-contain animate-pulse drop-shadow-[0_0_14px_rgba(34,211,238,0.75)]"
          />
        </div>

        <h2 className="font-display text-base font-bold text-white tracking-[0.26em] uppercase mb-1.5">
          Tactical Command
        </h2>
        <span className="text-[11px] font-mono text-cyan-300/90 tracking-[0.14em] uppercase animate-pulse">
          {message}
        </span>
      </div>
    </div>
  );
};
