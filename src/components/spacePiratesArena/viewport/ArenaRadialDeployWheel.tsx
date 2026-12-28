// src/components/spacePiratesArena/viewport/ArenaRadialDeployWheel.tsx
import React, { useEffect, useRef, useState } from 'react';
import utilityIconBezelImg from '../../../assets/frames/utility_icon_bezel.webp';
import {
  MatchPhase,
  SPASeatSnapshot,
  SPAServerStateSnapshot,
} from '../../../parsers/spacePiratesArenaCodec';
import { getUnitRotationOffset } from '../../../renderer/spriteRegistry';
import { worldToScreen } from '../../../renderer/viewportCamera';
import {
  SPAConfigSnapshot,
  SPAPlayerLoadout,
  computeSPASquadCost,
} from '../../../services/spaService';
import { SQUAD_COLORS } from '../../../utils/groupingColors';
import { getUnitSpriteUrl } from '../../../utils/unitFormatting';
import type { CanvasRect } from './framePacingController';

export type RadialQuadrant = 0 | 1 | 2 | 3;

export const RADIAL_DEADZONE_PX = 32;
export const RADIAL_POD_SIZE_PX = 112;
export const RADIAL_POD_OFFSET_PX = 92;
export const RADIAL_PIP_OFFSET_PX = 44;
/** Outer half-span of the single directional pod + margin for viewport clamping */
export const RADIAL_WHEEL_OUTER_RADIUS_PX = RADIAL_POD_OFFSET_PX + RADIAL_POD_SIZE_PX / 2 + 10;

const QUADRANT_VECTORS: readonly {
  quadrant: RadialQuadrant;
  podX: number;
  podY: number;
  pipX: number;
  pipY: number;
}[] = [
  { quadrant: 0, podX: 0, podY: -RADIAL_POD_OFFSET_PX, pipX: 0, pipY: -RADIAL_PIP_OFFSET_PX },
  { quadrant: 1, podX: RADIAL_POD_OFFSET_PX, podY: 0, pipX: RADIAL_PIP_OFFSET_PX, pipY: 0 },
  { quadrant: 2, podX: 0, podY: RADIAL_POD_OFFSET_PX, pipX: 0, pipY: RADIAL_PIP_OFFSET_PX },
  { quadrant: 3, podX: -RADIAL_POD_OFFSET_PX, podY: 0, pipX: -RADIAL_PIP_OFFSET_PX, pipY: 0 },
];

export interface RadialSquadSlotViewModel {
  slotId: number;
  quadrant: RadialQuadrant;
  hotkeyLabel: string;
  squadName: string;
  leadUnitType: string | null;
  unitCount: number;
  cost: number;
  squadHex: string;
  isBattalion2: boolean;
  isEmpty: boolean;
  isAffordable: boolean;
  isUnaffordable: boolean;
  isIncomingCovered: boolean;
  isCapBlocked: boolean;
  isLocked: boolean;
  canDeploy: boolean;
}

export interface BuildRadialSquadSlotsParams {
  activeBattalion: 1 | 2;
  activeLoadout: SPAPlayerLoadout | null;
  mySeat: SPASeatSnapshot | null;
  config: SPAConfigSnapshot | null;
  phase: MatchPhase;
  maxActiveUnitsPerSeat: number;
  effectiveSquadCostMult: number;
  deployLocksOnFlagshipLoss: boolean;
}

export function buildRadialSquadSlots({
  activeBattalion,
  activeLoadout,
  mySeat,
  config,
  phase,
  maxActiveUnitsPerSeat,
  effectiveSquadCostMult,
  deployLocksOnFlagshipLoss,
}: BuildRadialSquadSlotsParams): RadialSquadSlotViewModel[] {
  const baseSlotId = activeBattalion === 2 ? 5 : 1;
  const resCurrent = mySeat?.resourceCurrent ?? 0;
  const inTransitCargo = mySeat?.inTransitCargo ?? 0;
  const shipCount = mySeat?.activeUnitCount ?? 0;
  const shipCap = maxActiveUnitsPerSeat > 0 ? maxActiveUnitsPerSeat : 40;
  const flagshipLocked = Boolean(
    mySeat &&
      phase === MatchPhase.Active &&
      deployLocksOnFlagshipLoss &&
      !mySeat.flagshipAlive
  );
  const seatOperational = Boolean(
    mySeat && !mySeat.eliminated && mySeat.baseAlive && !flagshipLocked
  );

  const result: RadialSquadSlotViewModel[] = [];
  for (let q = 0; q < 4; q++) {
    const quadrant = q as RadialQuadrant;
    const slotId = baseSlotId + q;
    const colorSpec = SQUAD_COLORS[slotId] || SQUAD_COLORS[1];
    const sq = activeLoadout?.squads.find((s) => s.id === slotId);
    const isEmpty = !sq || sq.units.length === 0;

    if (isEmpty) {
      result.push({
        slotId,
        quadrant,
        hotkeyLabel: String(slotId),
        squadName: 'EMPTY',
        leadUnitType: null,
        unitCount: 0,
        cost: 0,
        squadHex: colorSpec.hex,
        isBattalion2: activeBattalion === 2,
        isEmpty: true,
        isAffordable: false,
        isUnaffordable: false,
        isIncomingCovered: false,
        isCapBlocked: false,
        isLocked: flagshipLocked,
        canDeploy: false,
      });
      continue;
    }

    const cost = config ? computeSPASquadCost(sq, config.units, effectiveSquadCostMult) : 0;
    const capBlocked = Boolean(mySeat && shipCount + sq.units.length > shipCap);
    const unaffordable = !capBlocked && !flagshipLocked && cost > 0 && resCurrent < cost;
    const incomingCovered = unaffordable && resCurrent + inTransitCargo >= cost;
    const affordable = Boolean(
      seatOperational && cost > 0 && resCurrent >= cost && !capBlocked
    );
    const canDeploy = Boolean(affordable && phase === MatchPhase.Active);
    const leaderIdx =
      sq.leaderSlot >= 0 && sq.leaderSlot < sq.units.length ? sq.leaderSlot : 0;
    const leadUnitType = sq.units[leaderIdx] ?? sq.units[0] ?? null;

    result.push({
      slotId,
      quadrant,
      hotkeyLabel: String(slotId),
      squadName: sq.name?.trim() || `Squad ${slotId}`,
      leadUnitType,
      unitCount: sq.units.length,
      cost,
      squadHex: colorSpec.hex,
      isBattalion2: activeBattalion === 2,
      isEmpty: false,
      isAffordable: affordable,
      isUnaffordable: unaffordable,
      isIncomingCovered: incomingCovered,
      isCapBlocked: capBlocked,
      isLocked: flagshipLocked,
      canDeploy,
    });
  }

  return result;
}

export interface ArenaRadialDeployWheelProps {
  isOpen: boolean;
  anchorPoint: { x: number; y: number };
  followFlagship: boolean;
  latestStateRef: React.MutableRefObject<SPAServerStateSnapshot | null>;
  canvasRectRef: React.MutableRefObject<CanvasRect | null>;
  mySeatIndex: number;
  activeBattalion: 1 | 2;
  slots: readonly RadialSquadSlotViewModel[];
  hoveredQuadrant: RadialQuadrant | null;
  deployCooldown: { endMs: number; durationMs: number };
  deployErrorFlashNonce: number;
  recentDeploySlot?: number | null;
}

function clampAnchorToRect(
  x: number,
  y: number,
  rect: CanvasRect | null
): { x: number; y: number } {
  if (!rect || rect.width <= 0 || rect.height <= 0) return { x, y };
  const padX = RADIAL_WHEEL_OUTER_RADIUS_PX + 8;
  const minX = padX;
  const maxX = rect.width - padX;
  const clampedX = minX <= maxX ? Math.max(minX, Math.min(maxX, x)) : rect.width * 0.5;

  const minY = RADIAL_WHEEL_OUTER_RADIUS_PX + 42;
  const maxY = rect.height - RADIAL_WHEEL_OUTER_RADIUS_PX - 44;
  let clampedY: number;
  if (minY <= maxY) {
    clampedY = Math.max(minY, Math.min(maxY, y));
  } else {
    const tightMin = RADIAL_WHEEL_OUTER_RADIUS_PX + 8;
    const tightMax = rect.height - RADIAL_WHEEL_OUTER_RADIUS_PX - 8;
    clampedY = tightMin <= tightMax ? Math.max(tightMin, Math.min(tightMax, y)) : rect.height * 0.5;
  }
  return { x: clampedX, y: clampedY };
}

export const ArenaRadialDeployWheel: React.FC<ArenaRadialDeployWheelProps> = React.memo(
  ({
    isOpen,
    anchorPoint,
    followFlagship,
    latestStateRef,
    canvasRectRef,
    mySeatIndex,
    activeBattalion,
    slots,
    hoveredQuadrant,
    deployCooldown,
    deployErrorFlashNonce,
    recentDeploySlot = null,
  }) => {
    const rootRef = useRef<HTMLDivElement | null>(null);
    const [errorFlashing, setErrorFlashing] = useState(false);
    const [closingFlash, setClosingFlash] = useState<{
      quadrant: RadialQuadrant;
      slotId: number;
      anchor: { x: number; y: number };
      isError: boolean;
    } | null>(null);
    const lastAnchorRef = useRef(anchorPoint);
    const lastHoveredRef = useRef<RadialQuadrant | null>(hoveredQuadrant);
    const wasOpenRef = useRef(isOpen);

    if (isOpen) {
      if (!followFlagship) {
        lastAnchorRef.current = anchorPoint;
      }
      if (hoveredQuadrant !== null) {
        lastHoveredRef.current = hoveredQuadrant;
      }
    }

    // Track live Flagship position while open (zero idle loops when closed)
    useEffect(() => {
      if (!isOpen || !followFlagship) return;
      let rafId = 0;
      const syncToFlagship = () => {
        const el = rootRef.current;
        const rect = canvasRectRef.current;
        const snap = latestStateRef.current;
        if (el && rect && rect.width > 0 && rect.height > 0 && snap && mySeatIndex >= 0) {
          const flagship =
            snap.units.find(
              (u) =>
                u.seatIndex === mySeatIndex &&
                (u.unitType === 'flagship' ||
                  u.unitType === 'battalion_command_ship' ||
                  u.isCommandShip)
            ) ?? snap.units.find((u) => u.seatIndex === mySeatIndex && u.isBase);
          if (flagship) {
            const arenaW = snap.arenaWidth > 0 ? snap.arenaWidth : 3200;
            const arenaH = snap.arenaHeight > 0 ? snap.arenaHeight : 1800;
            const screen = worldToScreen(
              flagship.pos.x,
              flagship.pos.y,
              {
                mode: 'fit',
                arenaWidth: arenaW,
                arenaHeight: arenaH,
                padding: { top: 0, right: 0, bottom: 0, left: 0 },
              },
              rect.width,
              rect.height
            );
            const clamped = clampAnchorToRect(screen.x, screen.y, rect);
            lastAnchorRef.current = clamped;
            el.style.transform = `translate3d(${Math.round(clamped.x)}px, ${Math.round(clamped.y)}px, 0)`;
          }
        }
        rafId = requestAnimationFrame(syncToFlagship);
      };
      syncToFlagship();
      return () => cancelAnimationFrame(rafId);
    }, [isOpen, followFlagship, latestStateRef, canvasRectRef, mySeatIndex]);

    // Trigger 240ms red flash on blocked deploy attempts
    useEffect(() => {
      if (deployErrorFlashNonce <= 0) return;
      setErrorFlashing(true);
      if (!isOpen && wasOpenRef.current && lastHoveredRef.current !== null) {
        const q = lastHoveredRef.current;
        const slot = slots[q];
        if (slot) {
          setClosingFlash({
            quadrant: q,
            slotId: slot.slotId,
            anchor: lastAnchorRef.current,
            isError: true,
          });
        }
      }
      const id = window.setTimeout(() => {
        setErrorFlashing(false);
        setClosingFlash((prev) => (prev?.isError ? null : prev));
      }, 240);
      return () => window.clearTimeout(id);
    }, [deployErrorFlashNonce]);

    // Trigger 220ms cyan confirm flash when deploying on RMB release
    useEffect(() => {
      if (recentDeploySlot === null) return;
      if (!isOpen && wasOpenRef.current) {
        const q = ((recentDeploySlot - 1) % 4) as RadialQuadrant;
        setClosingFlash({
          quadrant: q,
          slotId: recentDeploySlot,
          anchor: lastAnchorRef.current,
          isError: false,
        });
      }
      const id = window.setTimeout(() => {
        setClosingFlash((prev) => (prev && !prev.isError ? null : prev));
      }, 220);
      return () => window.clearTimeout(id);
    }, [recentDeploySlot, isOpen]);

    useEffect(() => {
      wasOpenRef.current = isOpen;
      if (isOpen) {
        setClosingFlash(null);
      }
    }, [isOpen]);

    const visible = isOpen || closingFlash !== null;
    if (!visible) return null;

    const initialAnchor = clampAnchorToRect(
      isOpen ? anchorPoint.x : closingFlash?.anchor.x ?? anchorPoint.x,
      isOpen ? anchorPoint.y : closingFlash?.anchor.y ?? anchorPoint.y,
      canvasRectRef.current
    );

    const activeQuadrant: RadialQuadrant | null = isOpen
      ? hoveredQuadrant
      : closingFlash?.quadrant ?? null;
    const activeSlot = activeQuadrant !== null ? slots[activeQuadrant] ?? null : null;
    const activeVec = activeQuadrant !== null ? QUADRANT_VECTORS[activeQuadrant] : null;

    const nowMs = performance.now();
    const remainingCooldownMs =
      deployCooldown.durationMs > 0 ? Math.max(0, deployCooldown.endMs - nowMs) : 0;
    const showCooldownBar = remainingCooldownMs > 15 && deployCooldown.durationMs > 0;

    return (
      <div
        ref={rootRef}
        aria-label="Directional Squad Deployment Selector"
        aria-hidden={!isOpen}
        className="pointer-events-none absolute top-0 left-0 z-[15] select-none will-change-transform"
        style={{
          transform: `translate3d(${Math.round(initialAnchor.x)}px, ${Math.round(initialAnchor.y)}px, 0)`,
          opacity: isOpen ? 1 : 0.9,
        }}
      >
        {/* Subtle 4-Direction Cardinal Color Pips (Shown while RMB is held in deadzone or aiming) */}
        {isOpen &&
          QUADRANT_VECTORS.map(({ quadrant, pipX, pipY }) => {
            const slot = slots[quadrant];
            if (!slot) return null;
            const isActiveDir = activeQuadrant === quadrant;
            return (
              <div
                key={`pip-${activeBattalion}-${slot.slotId}`}
                aria-hidden="true"
                className="spa-radial-pod absolute"
                style={{
                  width: isActiveDir ? 8 : 6,
                  height: isActiveDir ? 8 : 6,
                  left: isActiveDir ? -4 : -3,
                  top: isActiveDir ? -4 : -3,
                  transform: `translate3d(${pipX}px, ${pipY}px, 0)`,
                  backgroundColor: slot.isEmpty ? '#2b3040' : slot.squadHex,
                  border: slot.isBattalion2
                    ? '2px solid #06070a'
                    : '1px solid #06070a',
                  boxShadow: isActiveDir
                    ? `0 0 6px ${slot.squadHex}, 1px 1px 0px #000000`
                    : '1px 1px 0px #000000',
                  opacity: slot.isEmpty ? 0.3 : isActiveDir ? 1 : 0.72,
                }}
              />
            );
          })}

        {/* Single Directional Utility-Bezel Pod (Appears Only in the Pushed Joystick Direction) */}
        {activeSlot && activeVec && (() => {
          const isFlashingConfirm =
            (!closingFlash?.isError && closingFlash?.slotId === activeSlot.slotId) ||
            recentDeploySlot === activeSlot.slotId;
          const isFlashingError =
            errorFlashing && (isOpen || closingFlash?.isError);
          const spriteUrl = activeSlot.leadUnitType
            ? getUnitSpriteUrl(activeSlot.leadUnitType)
            : null;
          const spriteRotDeg = activeSlot.leadUnitType
            ? (getUnitRotationOffset(activeSlot.leadUnitType) * 180) / Math.PI - 90
            : 0;

          const podOpacity = activeSlot.isEmpty
            ? 0.45
            : isFlashingConfirm || isFlashingError
            ? 1
            : activeSlot.isLocked
            ? 0.85
            : activeSlot.isUnaffordable
            ? activeSlot.isIncomingCovered
              ? 0.82
              : 0.68
            : 1;

          const railColor = isFlashingError
            ? '#ff3b5c'
            : isFlashingConfirm
            ? '#00e5ff'
            : activeSlot.isEmpty
            ? '#2b3040'
            : activeSlot.isLocked
            ? '#ff3b5c'
            : activeSlot.squadHex;

          const wellBg = isFlashingError
            ? '#2a0812'
            : isFlashingConfirm
            ? '#082530'
            : activeSlot.isEmpty
            ? '#08090e'
            : activeSlot.isAffordable
            ? '#12141c'
            : '#08090e';

          const podFilter = isFlashingError
            ? 'brightness(1.2) drop-shadow(0 0 10px #ff3b5c)'
            : isFlashingConfirm
            ? 'brightness(1.3) saturate(1.2) drop-shadow(0 0 10px #00e5ff)'
            : activeSlot.isEmpty
            ? 'drop-shadow(0 4px 10px rgba(0,0,0,0.75))'
            : `brightness(1.16) saturate(1.15) drop-shadow(0 0 8px ${activeSlot.squadHex})`;

          const wellBorderStyle: React.CSSProperties = activeSlot.isBattalion2
            ? {
                border: '3px solid #06070a',
                boxShadow: `inset 0 0 0 2px ${railColor}, 0 0 0 1px rgba(244,245,240,0.22)`,
              }
            : {
                border: `2px solid ${railColor}`,
                boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.85)',
              };

          return (
            <div
              key={`${activeBattalion}-${activeSlot.slotId}`}
              className="spa-radial-pod absolute"
              style={{
                width: RADIAL_POD_SIZE_PX,
                height: RADIAL_POD_SIZE_PX,
                left: -RADIAL_POD_SIZE_PX / 2,
                top: -RADIAL_POD_SIZE_PX / 2,
                transform: `translate3d(${activeVec.podX}px, ${activeVec.podY}px, 0)`,
                opacity: podOpacity,
                filter: podFilter,
              }}
            >
              {/* Recessed Opaque Squad Well Behind Utility Bezel */}
              <div
                className={`absolute inset-[7%] overflow-hidden ${
                  activeSlot.isLocked && !activeSlot.isEmpty ? 'spa-hazard-hatch-danger' : ''
                }`}
                style={{
                  backgroundColor: wellBg,
                  ...wellBorderStyle,
                }}
              >
                {/* Incoming Cargo Covered Emerald Bottom Bar */}
                {activeSlot.isIncomingCovered && !activeSlot.isEmpty && !activeSlot.isLocked && (
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[4px] bg-[#22f59e]"
                  />
                )}

                {/* Linear Cyan Cooldown Sweep Track */}
                {showCooldownBar && (
                  <div className="absolute inset-x-0 bottom-0 h-[3px] bg-[#1a1f2c]">
                    <div
                      key={deployCooldown.endMs}
                      className="h-full w-full bg-[#00e5ff] spa-cooldown-bar"
                      style={{
                        animationDuration: `${Math.max(40, Math.round(remainingCooldownMs))}ms`,
                      }}
                    />
                  </div>
                )}
              </div>

              {/* Symmetrical Utility Icon Bezel Frame */}
              <img
                src={utilityIconBezelImg}
                alt=""
                draggable={false}
                className="pointer-events-none absolute inset-0 w-full h-full object-contain"
              />

              {/* Un-Rotated Squad Telemetry Overlay */}
              <div className="absolute inset-[13%] flex flex-col items-center justify-between py-1 px-1 text-center leading-none">
                {activeSlot.isEmpty ? (
                  <>
                    <div className="w-full flex items-center justify-between">
                      <span className="px-1 py-[1px] bg-[#06070a] border border-[#2b3040] font-mono text-[8px] font-bold text-[#5c6475] spa-tabular">
                        {activeSlot.hotkeyLabel}
                      </span>
                      <span className="font-mono text-[8px] text-[#5c6475]">—</span>
                    </div>
                    <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[#5c6475]">
                      EMPTY
                    </span>
                    <span className="font-mono text-[9px] text-[#5c6475]">—</span>
                  </>
                ) : (
                  <>
                    {/* Top Row: Hotkey Chip + Squad Count */}
                    <div className="w-full flex items-center justify-between gap-1">
                      <span
                        className="px-1 py-[1px] font-mono text-[8px] font-extrabold leading-none spa-tabular"
                        style={{
                          backgroundColor: railColor,
                          color: '#06070a',
                          border: activeSlot.isBattalion2
                            ? '1px solid #06070a'
                            : `1px solid ${railColor}`,
                          boxShadow: activeSlot.isBattalion2
                            ? `0 0 0 1px ${railColor}`
                            : undefined,
                        }}
                      >
                        {activeSlot.hotkeyLabel}
                      </span>
                      <span className="font-mono text-[8px] font-bold text-[#9aa3b5] spa-tabular">
                        ×{activeSlot.unitCount}
                      </span>
                    </div>

                    {/* Center: Lead Ship Silhouette + Squad Name */}
                    <div className="flex flex-col items-center justify-center gap-0.5 min-w-0 w-full">
                      {spriteUrl ? (
                        <img
                          src={spriteUrl}
                          alt=""
                          draggable={false}
                          className="w-8 h-8 object-contain shrink-0"
                          style={{
                            transform: `rotate(${spriteRotDeg}deg)`,
                            filter: activeSlot.isLocked
                              ? 'grayscale(0.85) brightness(0.75)'
                              : activeSlot.isAffordable
                              ? 'drop-shadow(0 1px 2px rgba(0,0,0,0.95))'
                              : 'brightness(0.75) drop-shadow(0 1px 2px rgba(0,0,0,0.95))',
                          }}
                        />
                      ) : (
                        <div className="w-8 h-8" />
                      )}
                      <span className="w-full truncate font-mono text-[9px] font-bold uppercase tracking-tight text-[#f4f5f0] [text-shadow:0_1px_2px_#000]">
                        {activeSlot.squadName}
                      </span>
                    </div>

                    {/* Bottom Row: Cost / Cap / Lock Status */}
                    <div className="w-full flex items-center justify-center">
                      {activeSlot.isLocked ? (
                        <span className="px-1 py-[1px] bg-[#ff3b5c] text-[#06070a] font-mono text-[8px] font-extrabold leading-none tracking-wider">
                          [LOCK]
                        </span>
                      ) : activeSlot.isCapBlocked ? (
                        <span className="px-1 py-[1px] bg-[#ffb000] text-[#06070a] font-mono text-[8px] font-extrabold leading-none tracking-wider">
                          [CAP]
                        </span>
                      ) : (
                        <span
                          className={`font-mono text-[10px] font-extrabold spa-tabular [text-shadow:0_1px_2px_#000] ${
                            isFlashingError
                              ? 'text-[#ff3b5c]'
                              : isFlashingConfirm
                              ? 'text-[#00e5ff]'
                              : activeSlot.isUnaffordable
                              ? 'text-[#ff3b5c]'
                              : 'text-[#ffb000]'
                          }`}
                        >
                          ${activeSlot.cost}
                        </span>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          );
        })()}
      </div>
    );
  }
);
ArenaRadialDeployWheel.displayName = 'ArenaRadialDeployWheel';
