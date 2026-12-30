// src/components/system/MainMenu.tsx
// Unobstructed inside-the-cockpit space viewport.
// Mode selection lives in PlayModeModal (opened from GlobalNavHeader -> PLAY).
import React from 'react';
import type { AppView, MapBuilderTab } from '../../App';
import type { PlayerSession } from '../../services/walletService';
import { CockpitCanopyOverlay } from '@/components/ui/tactical';
import { MenuSpaceBackdrop } from '../common/MenuSpaceBackdrop';

export interface MainMenuProps {
  player?: PlayerSession;
  onNavigate?: (view: AppView) => void;
  onOpenArenaBrowser?: () => void;
  onOpenMapBuilder?: (tab?: MapBuilderTab) => void;
  onLogout?: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = () => {
  return (
    <div className="relative h-full w-full overflow-hidden text-[var(--spa-text-primary)] flex flex-col select-none">
      {/* Layer z-0: Live Space Windshield Backdrop */}
      <MenuSpaceBackdrop accentTint="cyan" />

      {/* Subtle combat-flash vignette & micro scanline texture */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1]"
        style={{
          backgroundImage: [
            'radial-gradient(circle at 18% 22%, rgba(0, 229, 255, 0.12) 0%, transparent 44%)',
            'radial-gradient(circle at 82% 24%, rgba(255, 42, 133, 0.10) 0%, transparent 44%)',
            'radial-gradient(circle at 50% 85%, rgba(255, 157, 0, 0.08) 0%, transparent 48%)',
            'repeating-linear-gradient(0deg, rgba(255,255,255,0.014) 0px, rgba(255,255,255,0.014) 1px, transparent 1px, transparent 3px)',
          ].join(', '),
        }}
      />

      {/* Layer z-[5]: Hybrid Cockpit Canopy Corner Struts, Etched HUD Rails & Bottom Cowling */}
      <CockpitCanopyOverlay accent="cyan" />
    </div>
  );
};
