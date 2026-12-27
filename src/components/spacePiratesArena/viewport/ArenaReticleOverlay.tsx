// src/components/spacePiratesArena/viewport/ArenaReticleOverlay.tsx
import React from 'react';
import { useSettingsStore } from '../../../config/settingsStore';
import { SQUAD_COLORS } from '../../../utils/groupingColors';

const aimDotCursorCache = new Map<string, string>();

/**
 * Generates a crisp 16x16 hardware-cursor aiming dot centered at hotspot (8, 8)
 * colored to match the currently highlighted squad, keeping 0ms aiming precision
 * while the GPU-composited squad pill floats cleanly beneath it.
 */
export function getAimDotCursor(squadSlot: number, battalion: 1 | 2): string {
  const spec = SQUAD_COLORS[squadSlot] || SQUAD_COLORS[battalion === 2 ? 5 : 1];
  const hex = spec.hex;
  const key = `${battalion}:${hex}`;
  const cached = aimDotCursorCache.get(key);
  if (cached) return cached;

  const ringStroke = battalion === 2 ? '#000000' : 'rgba(2,6,23,0.85)';
  const outerRim =
    battalion === 2
      ? `<circle cx="8" cy="8" r="5.6" fill="none" stroke="rgba(255,255,255,0.6)" stroke-width="1"/>`
      : '';
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">` +
    outerRim +
    `<circle cx="8" cy="8" r="4.4" fill="${ringStroke}"/>` +
    `<circle cx="8" cy="8" r="3.0" fill="${hex}"/>` +
    `<circle cx="8" cy="8" r="1.2" fill="#ffffff"/>` +
    `</svg>`;

  const cursorUrl = `url("data:image/svg+xml,${encodeURIComponent(svg)}") 8 8, crosshair`;
  aimDotCursorCache.set(key, cursorUrl);
  return cursorUrl;
}

export interface ArenaReticleOverlayProps {
  pillRef: React.RefObject<HTMLDivElement | null>;
  deployControlsEnabled: boolean;
  selectedSquadSlot: number;
  selectedSquadName: string;
  selectedSquadCost: number;
  selectedSquadAffordable: boolean;
  selectedSquadCapBlocked: boolean;
  selectedSquadLocked: boolean;
  activeBattalion: 1 | 2;
}

export const ArenaReticleOverlay: React.FC<ArenaReticleOverlayProps> = ({
  pillRef,
  deployControlsEnabled,
  selectedSquadSlot,
  selectedSquadName,
  selectedSquadCost,
  selectedSquadAffordable,
  selectedSquadCapBlocked,
  selectedSquadLocked,
  activeBattalion,
}) => {
  const showMatchControlsRibbon = useSettingsStore((s) => s.showMatchControlsRibbon);
  const setSetting = useSettingsStore((s) => s.setSetting);

  const squadColorSpec =
    SQUAD_COLORS[selectedSquadSlot] || SQUAD_COLORS[activeBattalion === 2 ? 5 : 1];
  const squadHex = squadColorSpec.hex;
  const showReticlePill = deployControlsEnabled && Boolean(selectedSquadName);

  return (
    <>
      {/* GPU-composited Toonami Squad Reticle Pill (tracks aim dot with zero React re-renders) */}
      {showReticlePill && (
        <div
          ref={pillRef}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 z-10 opacity-0 inline-flex items-center gap-1.5 rounded-none px-2 py-0.5 leading-none whitespace-nowrap will-change-transform"
          style={{
            backgroundColor: selectedSquadAffordable ? '#06070a' : '#08090e',
            borderWidth: 2,
            borderStyle: 'solid',
            borderColor:
              activeBattalion === 2
                ? '#06070a'
                : selectedSquadAffordable
                ? squadHex
                : '#2b3040',
            boxShadow:
              activeBattalion === 2
                ? `inset 0 0 0 1px ${selectedSquadAffordable ? squadHex : '#2b3040'}, 2px 2px 0px #000000`
                : '2px 2px 0px #000000',
          }}
        >
          <span
            className="size-2 rounded-none shrink-0"
            style={{ backgroundColor: squadHex, opacity: selectedSquadAffordable ? 1 : 0.5 }}
          />
          <span
            className={`font-mono text-[10px] font-bold uppercase tracking-wide max-w-[132px] truncate ${
              selectedSquadAffordable ? 'text-[#f4f5f0]' : 'text-[#9aa3b5]'
            }`}
          >
            {selectedSquadName}
          </span>
          {selectedSquadCost > 0 && (
            <span
              className={`font-mono text-[10px] font-bold spa-tabular shrink-0 ${
                selectedSquadAffordable ? 'text-[#ffb000]' : 'text-[#5c6475]'
              }`}
            >
              ${selectedSquadCost}
            </span>
          )}
          {selectedSquadLocked ? (
            <span className="px-1 py-0.5 bg-[#ff3b5c] text-[#06070a] font-mono text-[8px] font-extrabold leading-none shrink-0">
              [LOCK]
            </span>
          ) : selectedSquadCapBlocked ? (
            <span className="px-1 py-0.5 bg-[#ffb000] text-[#06070a] font-mono text-[8px] font-extrabold leading-none shrink-0">
              [CAP]
            </span>
          ) : null}
        </div>
      )}

      {/* Dismissible Bottom-Center Controls Ribbon */}
      {showMatchControlsRibbon && deployControlsEnabled && (
        <div className="pointer-events-none absolute bottom-2.5 inset-x-0 z-10 flex justify-center px-3">
          <div className="inline-flex items-center gap-2 bg-[#0c0e14] border-2 border-[#2b3040] px-2.5 py-1 shadow-[3px_3px_0px_#000000] font-mono text-[10px] text-[#9aa3b5] uppercase tracking-wide">
            <span className="truncate">
              <strong className="text-[#00e5ff]">[WASD]</strong> PILOT ·{' '}
              <strong className="text-[#00e5ff]">[LMB]</strong> FIRE ·{' '}
              <strong className="text-[#00e5ff]">[SCROLL]</strong> SQUAD ·{' '}
              <strong className="text-[#00e5ff]">[RMB]</strong> DEPLOY ·{' '}
              <strong className="text-[#00e5ff]">[SHIFT]</strong> BAT I/II
            </span>
            <button
              type="button"
              aria-label="Dismiss Controls Ribbon"
              onClick={(e) => {
                e.currentTarget.blur();
                setSetting('showMatchControlsRibbon', false);
              }}
              className="pointer-events-auto ml-1 px-1 py-0.5 border border-[#2b3040] bg-[#08090e] text-[#f4f5f0] hover:border-[#00e5ff] hover:text-[#00e5ff] leading-none spa-snap cursor-pointer shrink-0"
            >
              ×
            </button>
          </div>
        </div>
      )}
    </>
  );
};
