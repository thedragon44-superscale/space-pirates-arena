// src/components/spacePiratesArena/viewport/ArenaReticleOverlay.tsx
import React from 'react';
import { ARENA_KEYCAP } from '../../../config/arenaControls';
import { useSettingsStore } from '../../../config/settingsStore';

export interface ArenaReticleOverlayProps {
  deployControlsEnabled: boolean;
  manualControlEnabled?: boolean;
  selectedSquadLocked: boolean;
  hideControlsRibbon?: boolean;
}

export const ArenaReticleOverlay: React.FC<ArenaReticleOverlayProps> = ({
  deployControlsEnabled,
  manualControlEnabled = false,
  selectedSquadLocked,
  hideControlsRibbon = false,
}) => {
  const showMatchControlsRibbon = useSettingsStore((s) => s.showMatchControlsRibbon);
  const setSetting = useSettingsStore((s) => s.setSetting);

  return (
    <>
      {/* Prominent On-Canvas Alert when Flagship Destruction Locks Squad Deployments */}
      {selectedSquadLocked && (
        <div className="pointer-events-none absolute bottom-12 inset-x-0 z-10 flex justify-center px-3">
          <div className="bg-[#08090e]/95 spa-hazard-hatch-danger border-2 border-[#ff3b5c] px-3 py-1 shadow-[3px_3px_0px_#000000] font-mono text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#ff3b5c]">
            FLAGSHIP DESTROYED — SQUAD DEPLOYMENTS LOCKED
          </div>
        </div>
      )}

      {/* Dismissible Bottom-Center Controls Ribbon */}
      {!hideControlsRibbon && showMatchControlsRibbon && deployControlsEnabled && (
        <div className="pointer-events-none absolute bottom-2.5 inset-x-0 z-10 flex justify-center px-3">
          <div className="inline-flex items-center gap-2 bg-[#0c0e14] border-2 border-[#2b3040] px-2.5 py-1 shadow-[3px_3px_0px_#000000] font-mono text-[10px] text-[#9aa3b5] uppercase tracking-wide">
            <span className="truncate">
              {manualControlEnabled && (
                <>
                  <strong className="text-[#00e5ff]">
                    [{ARENA_KEYCAP.WASD} + {ARENA_KEYCAP.MOUSE}]
                  </strong>{' '}
                  PILOT ·{' '}
                  <strong className="text-[#00e5ff]">[{ARENA_KEYCAP.LMB}]</strong> FIRE ·{' '}
                </>
              )}
              <strong className="text-[#00e5ff]">
                [{ARENA_KEYCAP.HOLD_RMB} / {ARENA_KEYCAP.DIGITS_ALL_SQUADS}]
              </strong>{' '}
              DEPLOY ·{' '}
              <strong className="text-[#00e5ff]">
                [{ARENA_KEYCAP.SCROLL} / {ARENA_KEYCAP.SPACE}]
              </strong>{' '}
              BAT I/II ·{' '}
              <strong className="text-[#00e5ff]">[{ARENA_KEYCAP.SHIFT}]</strong> HUD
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
