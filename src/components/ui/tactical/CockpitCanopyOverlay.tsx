// src/components/ui/tactical/CockpitCanopyOverlay.tsx
// Unified inside-the-cockpit 360-degree viewport canopy frame built from the armored
// 9-slice metal bezel chrome (src/assets/frames/menu_card_frame_9slice.webp):
//   - Seamless 9-slice perimeter rails and chamfered armored corners (zero seam breaks)
//   - Mode-reactive accent filter tone + 1px etched HUD glass inner hairlines & reticle ticks
//   - Optional downward bottom cowling ambient depth vignette
// Zero backdrop-filter; auto-hides in combat/cutscenes when hideNavCount > 0.
import React from 'react';
import { cn } from '@/lib/utils';
import { useShellStore } from '../../../config/shellStore';

export type CockpitCanopyAccent = 'cyan' | 'amber' | 'emerald' | 'magenta' | 'danger';

export interface CockpitCanopyOverlayProps {
  accent?: CockpitCanopyAccent;
  /** Force-hide the overlay (e.g., on non-cockpit full-bleed views). */
  hidden?: boolean;
  /** Render the bottom instrument cowling gradient silhouette. */
  showBottomCowling?: boolean;
  /** Render the bottom-left & bottom-right armored bezel rail and corners. */
  showBottomCorners?: boolean;
  /** Optional positioning overrides (e.g., "top-10 bottom-[56px]" for views with sub-bars/footers). */
  className?: string;
}

const ACCENT_HEX: Record<CockpitCanopyAccent, string> = {
  cyan: '#00e5ff',
  amber: '#ff9d00',
  emerald: '#10e898',
  magenta: '#ff2a85',
  danger: '#ff3b5c',
};

const CANOPY_TONE_CLASS: Record<CockpitCanopyAccent, string> = {
  cyan: 'spa-canopy-tone-cyan',
  amber: 'spa-canopy-tone-amber',
  emerald: 'spa-canopy-tone-emerald',
  magenta: 'spa-canopy-tone-magenta',
  danger: 'spa-canopy-tone-danger',
};

export const CockpitCanopyOverlay: React.FC<CockpitCanopyOverlayProps> = ({
  accent = 'cyan',
  hidden = false,
  showBottomCowling = true,
  showBottomCorners = true,
  className,
}) => {
  const hideNavCount = useShellStore((s) => s.hideNavCount);
  if (hidden || hideNavCount > 0) return null;

  const accentHex = ACCENT_HEX[accent];

  return (
    <div
      aria-hidden="true"
      style={
        {
          '--canopy-rail': 'calc(clamp(46px, 4.4vw, 68px) * 0.33)',
        } as React.CSSProperties
      }
      className={cn(
        'absolute inset-0 z-[5] pointer-events-none select-none overflow-hidden',
        className
      )}
    >
      {/* ================================================================ */}
      {/* LAYER 1: SUBTLE PERIMETER DEPTH VIGNETTE UNDER ARMORED RAILS     */}
      {/* ================================================================ */}
      <div
        className="absolute inset-0"
        style={{
          boxShadow: 'inset 0 0 28px rgba(4, 6, 11, 0.78)',
        }}
      />

      {/* ================================================================ */}
      {/* LAYER 2: BOTTOM INSTRUMENT DECK COWLING AMBIENT DEPTH            */}
      {/* ================================================================ */}
      {showBottomCowling && (
        <div
          className="absolute inset-x-0 bottom-0 h-[56px]"
          style={{
            background:
              'linear-gradient(180deg, rgba(5,7,13,0) 0%, rgba(5,7,13,0.48) 46%, rgba(4,6,11,0.84) 100%)',
          }}
        />
      )}

      {/* ================================================================ */}
      {/* LAYER 3: 9-SLICE ARMORED METAL CANOPY BEZEL                      */}
      {/* ================================================================ */}
      <span
        className={cn(
          'spa-canopy-bezel',
          CANOPY_TONE_CLASS[accent],
          !showBottomCorners && 'spa-canopy-bezel-open-bottom'
        )}
      />

      {/* ================================================================ */}
      {/* LAYER 4: MODE-REACTIVE INNER HUD HAIRLINES & CORNER RETICLES     */}
      {/* ================================================================ */}
      <div
        className="absolute inset-x-[18%] h-[1px] opacity-35"
        style={{
          top: 'var(--canopy-rail)',
          background: `linear-gradient(90deg, transparent 0%, ${accentHex} 24%, rgba(255,255,255,0.28) 50%, ${accentHex} 76%, transparent 100%)`,
        }}
      />
      {showBottomCorners && (
        <div
          className="absolute inset-x-[18%] h-[1px] opacity-30"
          style={{
            bottom: 'var(--canopy-rail)',
            background: `linear-gradient(90deg, transparent 0%, ${accentHex} 24%, rgba(255,255,255,0.2) 50%, ${accentHex} 76%, transparent 100%)`,
          }}
        />
      )}

      <div
        className="hidden md:block absolute w-3.5 h-3.5 border-t border-l opacity-45"
        style={{
          left: 'calc(var(--canopy-rail) + 12px)',
          top: 'calc(var(--canopy-rail) + 12px)',
          borderColor: accentHex,
        }}
      />
      <div
        className="hidden md:block absolute w-3.5 h-3.5 border-t border-r opacity-45"
        style={{
          right: 'calc(var(--canopy-rail) + 12px)',
          top: 'calc(var(--canopy-rail) + 12px)',
          borderColor: accentHex,
        }}
      />
      {showBottomCorners && (
        <>
          <div
            className="hidden md:block absolute w-3.5 h-3.5 border-b border-l opacity-40"
            style={{
              left: 'calc(var(--canopy-rail) + 12px)',
              bottom: 'calc(var(--canopy-rail) + 12px)',
              borderColor: accentHex,
            }}
          />
          <div
            className="hidden md:block absolute w-3.5 h-3.5 border-b border-r opacity-40"
            style={{
              right: 'calc(var(--canopy-rail) + 12px)',
              bottom: 'calc(var(--canopy-rail) + 12px)',
              borderColor: accentHex,
            }}
          />
        </>
      )}
    </div>
  );
};
