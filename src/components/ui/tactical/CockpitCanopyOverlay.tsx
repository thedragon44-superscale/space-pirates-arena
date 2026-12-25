// src/components/ui/tactical/CockpitCanopyOverlay.tsx
// Hybrid inside-the-cockpit 360-degree canopy frame:
//   - All 4 mirrored corners of /assets/ui/cockpit_canopy_corner_strut.webp (2048x2048 RGBA)
//   - Soft feathered mask-image on the open beam ends of each corner tile
//   - Color-matched weathered gunmetal perimeter bridge rails (exact 19.5% beam ratio)
//   - Mode-reactive 1px etched HUD glass hairlines, corner reticle ticks, & cowling depth
// Zero backdrop-filter; auto-hides in combat/cutscenes when hideNavCount > 0.
import React from 'react';
import { cn } from '@/lib/utils';
import { useShellStore } from '../../../config/shellStore';
import { useUiKitStore } from '../../../services/uiKitService';
import { resolveNarrativeMediaUrl } from '../../../utils/mediaUrl';

export type CockpitCanopyAccent = 'cyan' | 'amber' | 'emerald' | 'magenta' | 'danger';

export interface CockpitCanopyOverlayProps {
  accent?: CockpitCanopyAccent;
  /** Force-hide the overlay (e.g., on non-cockpit full-bleed views). */
  hidden?: boolean;
  /** Render the bottom instrument cowling gradient silhouette. */
  showBottomCowling?: boolean;
  /** Render the bottom-left & bottom-right mirrored corner struts. */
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

// Soft dual-axis feather mask applied to the open right & bottom beam ends of the base
// top-left corner sprite before CSS scale-x / scale-y mirroring flips it to the other 3 corners.
const CORNER_FEATHER_MASK_STYLE: React.CSSProperties = {
  maskImage:
    'linear-gradient(to right, #000 0%, #000 84%, transparent 100%), linear-gradient(to bottom, #000 0%, #000 84%, transparent 100%)',
  WebkitMaskImage:
    'linear-gradient(to right, #000 0%, #000 84%, transparent 100%), linear-gradient(to bottom, #000 0%, #000 84%, transparent 100%)',
  maskComposite: 'intersect',
  WebkitMaskComposite: 'source-in',
};

export const CockpitCanopyOverlay: React.FC<CockpitCanopyOverlayProps> = ({
  accent = 'cyan',
  hidden = false,
  showBottomCowling = true,
  showBottomCorners = true,
  className,
}) => {
  const hideNavCount = useShellStore((s) => s.hideNavCount);
  const strutSlot = useUiKitStore((s) => s.activeKit?.slots?.canopy_corner_strut);
  if (hidden || hideNavCount > 0) return null;

  const accentHex = ACCENT_HEX[accent];
  const resolvedCustomStrut = resolveNarrativeMediaUrl(strutSlot?.assetUrl);
  const strutSrc = resolvedCustomStrut || '/assets/ui/cockpit_canopy_corner_strut.webp';
  const topStrutOpacity = resolvedCustomStrut ? (strutSlot?.opacity ?? 0.95) : undefined;
  const bottomStrutOpacity = resolvedCustomStrut
    ? Math.max(0, (strutSlot?.opacity ?? 0.95) * 0.95)
    : undefined;
  const strutBlendMode = resolvedCustomStrut
    ? ((strutSlot?.blendMode as React.CSSProperties['mixBlendMode']) || 'normal')
    : undefined;

  return (
    <div
      aria-hidden="true"
      data-layout-region="canopy_frame"
      style={
        {
          '--strut-size': 'clamp(124px, 12.2vw, var(--spa-layout-canopy-strut-max, 208px))',
          '--rail-thick': 'calc(var(--strut-size) * var(--spa-layout-canopy-rail-ratio, 0.192))',
          '--rail-inset': 'calc(var(--strut-size) * 0.78)',
        } as React.CSSProperties
      }
      className={cn(
        'absolute inset-0 z-[5] pointer-events-none select-none overflow-hidden',
        className
      )}
    >
      {/* ================================================================ */}
      {/* LAYER 1: SEAMLESS WEATHERED GUNMETAL PERIMETER BRIDGE RAILS      */}
      {/* Color-matched to the 20% beam profile of cockpit_canopy_corner   */}
      {/* ================================================================ */}

      {/* Top Bridge Rail */}
      <div
        className="absolute top-0"
        style={{
          left: 'var(--rail-inset)',
          right: 'var(--rail-inset)',
          height: 'var(--rail-thick)',
          background:
            'linear-gradient(180deg, #0c1014 0%, #15191d 26%, #212428 60%, #313438 82%, #4a4740 93%, #11151a 100%)',
          boxShadow:
            '0 6px 18px rgba(0, 0, 0, 0.78), inset 0 -1px 0 rgba(255, 255, 255, 0.10)',
        }}
      >
        <div
          className="absolute inset-x-0 bottom-0 h-[1px] opacity-40"
          style={{
            background: `linear-gradient(90deg, transparent 0%, ${accentHex} 24%, rgba(255,255,255,0.28) 50%, ${accentHex} 76%, transparent 100%)`,
          }}
        />
      </div>

      {/* Bottom Bridge Rail (slightly darker downward cowling lighting) */}
      {showBottomCorners && (
        <div
          className="absolute bottom-0"
          style={{
            left: 'var(--rail-inset)',
            right: 'var(--rail-inset)',
            height: 'var(--rail-thick)',
            background:
              'linear-gradient(0deg, #090c10 0%, #111519 28%, #1a1d21 62%, #282b30 84%, #3c3a35 94%, #0d1015 100%)',
            boxShadow:
              '0 -6px 18px rgba(0, 0, 0, 0.8), inset 0 1px 0 rgba(255, 255, 255, 0.08)',
          }}
        >
          <div
            className="absolute inset-x-0 top-0 h-[1px] opacity-35"
            style={{
              background: `linear-gradient(90deg, transparent 0%, ${accentHex} 24%, rgba(255,255,255,0.2) 50%, ${accentHex} 76%, transparent 100%)`,
            }}
          />
        </div>
      )}

      {/* Left Vertical Bridge Pillar */}
      <div
        className="hidden sm:block absolute left-0"
        style={{
          top: 'var(--rail-inset)',
          bottom: showBottomCorners ? 'var(--rail-inset)' : '0px',
          width: 'var(--rail-thick)',
          background:
            'linear-gradient(90deg, #0c1014 0%, #15191d 26%, #202327 60%, #2e3136 82%, #47443d 93%, #101419 100%)',
          boxShadow:
            '6px 0 18px rgba(0, 0, 0, 0.72), inset -1px 0 0 rgba(255, 255, 255, 0.08)',
        }}
      >
        <div
          className="absolute inset-y-0 right-0 w-[1px] opacity-30"
          style={{
            background: `linear-gradient(180deg, ${accentHex} 0%, rgba(165,210,255,0.14) 50%, ${accentHex} 100%)`,
          }}
        />
      </div>

      {/* Right Vertical Bridge Pillar */}
      <div
        className="hidden sm:block absolute right-0"
        style={{
          top: 'var(--rail-inset)',
          bottom: showBottomCorners ? 'var(--rail-inset)' : '0px',
          width: 'var(--rail-thick)',
          background:
            'linear-gradient(270deg, #0c1014 0%, #15191d 26%, #202327 60%, #2e3136 82%, #47443d 93%, #101419 100%)',
          boxShadow:
            '-6px 0 18px rgba(0, 0, 0, 0.72), inset 1px 0 0 rgba(255, 255, 255, 0.08)',
        }}
      >
        <div
          className="absolute inset-y-0 left-0 w-[1px] opacity-30"
          style={{
            background: `linear-gradient(180deg, ${accentHex} 0%, rgba(165,210,255,0.14) 50%, ${accentHex} 100%)`,
          }}
        />
      </div>

      {/* ================================================================ */}
      {/* LAYER 2: ALL 4 MIRRORED WEATHERED GUNMETAL CANOPY CORNER STRUTS  */}
      {/* ================================================================ */}

      {/* Upper-Left Corner Strut (Natural) */}
      <img
        src={strutSrc}
        alt=""
        draggable={false}
        style={{
          width: 'var(--strut-size)',
          height: 'var(--strut-size)',
          opacity: topStrutOpacity,
          mixBlendMode: strutBlendMode,
          ...CORNER_FEATHER_MASK_STYLE,
        }}
        className="absolute top-0 left-0 object-contain opacity-95 drop-shadow-[0_6px_18px_rgba(0,0,0,0.85)]"
      />

      {/* Upper-Right Corner Strut (Mirrored X) */}
      <img
        src={strutSrc}
        alt=""
        draggable={false}
        style={{
          width: 'var(--strut-size)',
          height: 'var(--strut-size)',
          opacity: topStrutOpacity,
          mixBlendMode: strutBlendMode,
          ...CORNER_FEATHER_MASK_STYLE,
        }}
        className="absolute top-0 right-0 object-contain opacity-95 scale-x-[-1] drop-shadow-[0_6px_18px_rgba(0,0,0,0.85)]"
      />

      {/* Lower-Left Corner Strut (Mirrored Y, subtle cowling shade) */}
      {showBottomCorners && (
        <img
          src={strutSrc}
          alt=""
          draggable={false}
          style={{
            width: 'var(--strut-size)',
            height: 'var(--strut-size)',
            opacity: bottomStrutOpacity,
            mixBlendMode: strutBlendMode,
            ...CORNER_FEATHER_MASK_STYLE,
          }}
          className="absolute bottom-0 left-0 object-contain opacity-90 brightness-[0.84] scale-y-[-1] drop-shadow-[0_-6px_18px_rgba(0,0,0,0.85)]"
        />
      )}

      {/* Lower-Right Corner Strut (Mirrored X + Y, subtle cowling shade) */}
      {showBottomCorners && (
        <img
          src={strutSrc}
          alt=""
          draggable={false}
          style={{
            width: 'var(--strut-size)',
            height: 'var(--strut-size)',
            opacity: bottomStrutOpacity,
            mixBlendMode: strutBlendMode,
            ...CORNER_FEATHER_MASK_STYLE,
          }}
          className="absolute bottom-0 right-0 object-contain opacity-90 brightness-[0.84] scale-x-[-1] scale-y-[-1] drop-shadow-[0_-6px_18px_rgba(0,0,0,0.85)]"
        />
      )}

      {/* ================================================================ */}
      {/* LAYER 3: ETCHED GLASS HUD SPECULAR RETICLE TICKS                 */}
      {/* ================================================================ */}
      <div
        className="hidden md:block absolute w-3.5 h-3.5 border-t border-l opacity-45"
        style={{
          left: 'calc(var(--rail-thick) + 12px)',
          top: 'calc(var(--rail-thick) + 12px)',
          borderColor: accentHex,
        }}
      />
      <div
        className="hidden md:block absolute w-3.5 h-3.5 border-t border-r opacity-45"
        style={{
          right: 'calc(var(--rail-thick) + 12px)',
          top: 'calc(var(--rail-thick) + 12px)',
          borderColor: accentHex,
        }}
      />
      <div
        className="hidden md:block absolute w-3.5 h-3.5 border-b border-l opacity-40"
        style={{
          left: 'calc(var(--rail-thick) + 12px)',
          bottom: 'calc(var(--rail-thick) + 12px)',
          borderColor: accentHex,
        }}
      />
      <div
        className="hidden md:block absolute w-3.5 h-3.5 border-b border-r opacity-40"
        style={{
          right: 'calc(var(--rail-thick) + 12px)',
          bottom: 'calc(var(--rail-thick) + 12px)',
          borderColor: accentHex,
        }}
      />

      {/* ================================================================ */}
      {/* LAYER 4: BOTTOM INSTRUMENT DECK COWLING AMBIENT DEPTH            */}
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
    </div>
  );
};
