// src/components/spacePiratesArena/viewport/FlagshipBattalionPopup.tsx
import React, { useEffect, useRef, useState } from 'react';
import { SPAServerStateSnapshot } from '../../../parsers/spacePiratesArenaCodec';
import { worldToScreen } from '../../../renderer/viewportCamera';
import type { FlagshipWorldPose } from './buildArenaFrame';
import type { CanvasRect } from './framePacingController';

export interface FlagshipBattalionPopupProps {
  activeBattalion: 1 | 2;
  deployControlsEnabled: boolean;
  latestStateRef: React.MutableRefObject<SPAServerStateSnapshot | null>;
  flagshipPoseRef?: React.MutableRefObject<FlagshipWorldPose>;
  canvasRectRef: React.MutableRefObject<CanvasRect | null>;
  mySeatIndex: number;
}

const POPUP_DURATION_MS = 850;
const POPUP_OFFSET_X = 34;
const POPUP_OFFSET_Y = -40;
const POPUP_MARGIN_PX = 24;

/**
 * Lightweight inline SVG Roman numeral ("I" / "II") projected slightly above-right of
 * the player's live Flagship whenever `activeBattalion` toggles (via Mouse Scroll Wheel
 * or any non-conflicting battalion hotkey). Zero idle loops: rAF runs strictly during the
 * ~850ms visible window and unmounts cleanly afterward.
 */
export const FlagshipBattalionPopup: React.FC<FlagshipBattalionPopupProps> = React.memo(
  ({
    activeBattalion,
    deployControlsEnabled,
    latestStateRef,
    flagshipPoseRef,
    canvasRectRef,
    mySeatIndex,
  }) => {
    const prevBattalionRef = useRef<1 | 2>(activeBattalion);
    const [popup, setPopup] = useState<{ battalion: 1 | 2; seq: number } | null>(null);
    const popupElRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
      if (prevBattalionRef.current === activeBattalion) return;
      prevBattalionRef.current = activeBattalion;
      if (!deployControlsEnabled) return;

      setPopup((prev) => ({
        battalion: activeBattalion,
        seq: (prev?.seq ?? 0) + 1,
      }));
    }, [activeBattalion, deployControlsEnabled]);

    useEffect(() => {
      if (!deployControlsEnabled && popup !== null) {
        setPopup(null);
      }
    }, [deployControlsEnabled, popup]);

    useEffect(() => {
      if (!popup) return;
      const timerId = window.setTimeout(() => {
        setPopup(null);
      }, POPUP_DURATION_MS);

      let rafId = 0;
      const syncPosition = () => {
        const el = popupElRef.current;
        const rect = canvasRectRef.current;
        if (el && rect && rect.width > 0 && rect.height > 0) {
          const interpPose = flagshipPoseRef?.current;
          let arenaW = 3200;
          let arenaH = 1800;
          let worldX = arenaW * 0.5;
          let worldY = arenaH * 0.5;

          if (interpPose && interpPose.valid) {
            arenaW = interpPose.arenaWidth > 0 ? interpPose.arenaWidth : 3200;
            arenaH = interpPose.arenaHeight > 0 ? interpPose.arenaHeight : 1800;
            worldX = interpPose.x;
            worldY = interpPose.y;
          } else {
            const snap = latestStateRef.current;
            arenaW = snap && snap.arenaWidth > 0 ? snap.arenaWidth : 3200;
            arenaH = snap && snap.arenaHeight > 0 ? snap.arenaHeight : 1800;
            worldX = arenaW * 0.5;
            worldY = arenaH * 0.5;

            if (snap && mySeatIndex >= 0) {
              const flagship = snap.units.find(
                (u) =>
                  u.seatIndex === mySeatIndex &&
                  (u.unitType === 'flagship' ||
                    u.unitType === 'battalion_command_ship' ||
                    u.isCommandShip)
              );
              const fallbackBase =
                flagship ??
                snap.units.find((u) => u.seatIndex === mySeatIndex && u.isBase);
              if (fallbackBase) {
                worldX = fallbackBase.pos.x;
                worldY = fallbackBase.pos.y;
              }
            }
          }

          const screen = worldToScreen(
            worldX,
            worldY,
            {
              mode: 'fit',
              arenaWidth: arenaW,
              arenaHeight: arenaH,
              padding: { top: 0, right: 0, bottom: 0, left: 0 },
            },
            rect.width,
            rect.height
          );

          const clampedX = Math.max(
            POPUP_MARGIN_PX,
            Math.min(rect.width - POPUP_MARGIN_PX, screen.x + POPUP_OFFSET_X)
          );
          const clampedY = Math.max(
            POPUP_MARGIN_PX,
            Math.min(rect.height - POPUP_MARGIN_PX, screen.y + POPUP_OFFSET_Y)
          );
          el.style.transform = `translate3d(${Math.round(clampedX)}px, ${Math.round(clampedY)}px, 0)`;
        }
        rafId = requestAnimationFrame(syncPosition);
      };

      syncPosition();
      return () => {
        window.clearTimeout(timerId);
        cancelAnimationFrame(rafId);
      };
    }, [popup, latestStateRef, flagshipPoseRef, canvasRectRef, mySeatIndex]);

    if (!popup) return null;

    const isBat2 = popup.battalion === 2;

    return (
      <div
        ref={popupElRef}
        key={popup.seq}
        aria-hidden="true"
        className="spa-battalion-popup pointer-events-none absolute top-0 left-0 z-[15] select-none will-change-transform"
        style={{
          marginLeft: -22,
          marginTop: -22,
        }}
      >
        {isBat2 ? (
          <svg
            width={44}
            height={40}
            viewBox="0 0 44 40"
            className="overflow-visible"
            style={{ filter: 'drop-shadow(2px 2px 0px #000000)' }}
          >
            {/* Dark backing stroke for crisp Battalion II silhouette */}
            <path
              d="M6 5 H38 V10 H32 V30 H38 V35 H6 V30 H12 V10 H6 Z M20 10 H24 V30 H20 Z"
              fill="#06070a"
              stroke="#06070a"
              strokeWidth={4}
              strokeLinejoin="miter"
              fillRule="evenodd"
            />
            {/* Battalion II Roman Numeral (Cyan #00e5ff) */}
            <path
              d="M8 6 H20 V10 H16.5 V30 H20 V34 H8 V30 H11.5 V10 H8 Z M24 6 H36 V10 H32.5 V30 H36 V34 H24 V30 H27.5 V10 H24 Z"
              fill="#00e5ff"
              stroke="#06070a"
              strokeWidth={1.5}
              strokeLinejoin="miter"
            />
          </svg>
        ) : (
          <svg
            width={32}
            height={40}
            viewBox="0 0 32 40"
            className="overflow-visible"
            style={{ filter: 'drop-shadow(2px 2px 0px #000000)' }}
          >
            {/* Battalion I Roman Numeral (Amber #ffb000 + Bright #f4f5f0 highlight) */}
            <path
              d="M7 6 H25 V10.5 H19 V29.5 H25 V34 H7 V29.5 H13 V10.5 H7 Z"
              fill="#ffb000"
              stroke="#06070a"
              strokeWidth={2.5}
              strokeLinejoin="miter"
            />
            <path
              d="M9 8 H23 V9.5 H17.5 V30.5 H14.5 V9.5 H9 Z"
              fill="#f4f5f0"
              opacity={0.72}
            />
          </svg>
        )}
      </div>
    );
  }
);
FlagshipBattalionPopup.displayName = 'FlagshipBattalionPopup';
