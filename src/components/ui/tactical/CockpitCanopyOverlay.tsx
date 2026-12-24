// src/components/ui/tactical/CockpitCanopyOverlay.tsx
// Hybrid 4-layer inside-the-cockpit canopy frame (mirrored corner struts, etched HUD rails,
// and bottom instrument cowling silhouette). Zero backdrop-filter; auto-hides in combat/cutscenes.
import React from 'react';
import { cn } from '@/lib/utils';
import { useShellStore } from '../../../config/shellStore';

export type CockpitCanopyAccent = 'cyan' | 'amber' | 'emerald' | 'magenta' | 'danger';

export interface CockpitCanopyOverlayProps {
  accent?: CockpitCanopyAccent;
  /** Force-hide the overlay (e.g., on non-cockpit full-bleed views). */
  hidden?: boolean;
  /** Hide bottom instrument cowling silhouette when a view fills 100% height. */
  showBottomCowling?: boolean;
  className?: string;
}

const ACCENT_HEX: Record<CockpitCanopyAccent, string> = {
  cyan: '#00e5ff',
  amber: '#ff9d00',
  emerald: '#10e898',
  magenta: '#ff2a85',
  danger: '#ff3b5c',
};

export const CockpitCanopyOverlay: React.FC<CockpitCanopyOverlayProps> = ({
  accent = 'cyan',
  hidden = false,
  showBottomCowling = true,
  className,
}) => {
  const hideNavCount = useShellStore((s) => s.hideNavCount);
  if (hidden || hideNavCount > 0) return null;

  const accentHex = ACCENT_HEX[accent];

  return (
    <div
      aria-hidden="true"
      className={cn(
        'fixed inset-0 z-[5] pointer-events-none select-none overflow-hidden',
        className
      )}
    >
      {/* Layer 1: Upper-Left Weathered Gunmetal Canopy Strut */}
      <img
        src="/assets/ui/cockpit_canopy_corner_strut.webp"
        alt=""
        draggable={false}
        className="absolute top-0 left-0 w-[260px] lg:w-[340px] xl:w-[400px] h-auto object-contain opacity-90"
      />

      {/* Layer 2: Upper-Right Mirrored Canopy Strut */}
      <img
        src="/assets/ui/cockpit_canopy_corner_strut.webp"
        alt=""
        draggable={false}
        className="absolute top-0 right-0 w-[260px] lg:w-[340px] xl:w-[400px] h-auto object-contain opacity-90 scale-x-[-1]"
      />

      {/* Layer 3: Etched CSS Glass HUD Rails & Telemetry Ticks */}
      <div
        className="absolute inset-x-10 top-[54px] h-[1px] opacity-30"
        style={{
          background: `linear-gradient(90deg, transparent 0%, ${accentHex} 22%, rgba(255,255,255,0.22) 50%, ${accentHex} 78%, transparent 100%)`,
        }}
      />

      {/* Left / Right Subtle Side Canopy Framing Hairlines */}
      <div
        className="hidden lg:block absolute left-3 top-28 bottom-20 w-[1px] opacity-25"
        style={{
          background: `linear-gradient(180deg, ${accentHex} 0%, rgba(165,210,255,0.12) 45%, ${accentHex} 100%)`,
        }}
      />
      <div
        className="hidden lg:block absolute right-3 top-28 bottom-20 w-[1px] opacity-25"
        style={{
          background: `linear-gradient(180deg, ${accentHex} 0%, rgba(165,210,255,0.12) 45%, ${accentHex} 100%)`,
        }}
      />

      {/* Corner Specular Reticle Ticks */}
      <div
        className="hidden md:block absolute left-5 top-[64px] w-4 h-4 border-t border-l opacity-45"
        style={{ borderColor: accentHex }}
      />
      <div
        className="hidden md:block absolute right-5 top-[64px] w-4 h-4 border-t border-r opacity-45"
        style={{ borderColor: accentHex }}
      />
      <div
        className="hidden md:block absolute left-5 bottom-4 w-4 h-4 border-b border-l opacity-40"
        style={{ borderColor: accentHex }}
      />
      <div
        className="hidden md:block absolute right-5 bottom-4 w-4 h-4 border-b border-r opacity-40"
        style={{ borderColor: accentHex }}
      />

      {/* Layer 4: Bottom Instrument Deck Cowling Silhouette */}
      {showBottomCowling && (
        <div
          className="absolute inset-x-0 bottom-0 h-[56px]"
          style={{
            background:
              'linear-gradient(180deg, rgba(5,7,13,0) 0%, rgba(5,7,13,0.58) 46%, rgba(4,6,11,0.92) 100%)',
          }}
        >
          <div
            className="absolute inset-x-12 bottom-[55px] h-[1px] opacity-25"
            style={{
              background: `linear-gradient(90deg, transparent 0%, ${accentHex} 24%, rgba(255,255,255,0.16) 50%, ${accentHex} 76%, transparent 100%)`,
            }}
          />
        </div>
      )}
    </div>
  );
};
