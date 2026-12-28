// src/components/spacePiratesArena/viewport/useArenaViewportInputs.ts
import React, { useEffect, useRef, useState } from 'react';
import { SPAServerStateSnapshot } from '../../../parsers/spacePiratesArenaCodec';
import { screenToWorld, worldToScreen } from '../../../renderer/viewportCamera';
import {
  RADIAL_DEADZONE_PX,
  RADIAL_WHEEL_OUTER_RADIUS_PX,
  type RadialQuadrant,
  type RadialSquadSlotViewModel,
} from './ArenaRadialDeployWheel';
import type { FlagshipWorldPose } from './buildArenaFrame';
import type { CanvasRect } from './framePacingController';

const JOYSTICK_MAX_RADIUS_PX = 28;
const JOYSTICK_DEADZONE_PX = 5;
const RADIAL_STICK_MAX_RADIUS_PX = 48;
const MAX_SINGLE_DELTA_PX = 400;
const WHEEL_TOGGLE_DEBOUNCE_MS = 140;
const WHEEL_MIN_DELTA_Y = 4;
const RADIAL_EDGE_MARGIN_X = 8;
const RADIAL_TOP_CLEARANCE_PX = 42;
const RADIAL_BOTTOM_CLEARANCE_PX = 44;

function clampRadialAnchor(
  localX: number,
  localY: number,
  rect: CanvasRect
): { x: number; y: number } {
  const minX = RADIAL_WHEEL_OUTER_RADIUS_PX + RADIAL_EDGE_MARGIN_X;
  const maxX = rect.width - RADIAL_WHEEL_OUTER_RADIUS_PX - RADIAL_EDGE_MARGIN_X;
  const x = minX <= maxX ? Math.max(minX, Math.min(maxX, localX)) : rect.width * 0.5;

  const minY = RADIAL_WHEEL_OUTER_RADIUS_PX + RADIAL_TOP_CLEARANCE_PX;
  const maxY = rect.height - RADIAL_WHEEL_OUTER_RADIUS_PX - RADIAL_BOTTOM_CLEARANCE_PX;
  let y: number;
  if (minY <= maxY) {
    y = Math.max(minY, Math.min(maxY, localY));
  } else {
    const tightMinY = RADIAL_WHEEL_OUTER_RADIUS_PX + 8;
    const tightMaxY = rect.height - RADIAL_WHEEL_OUTER_RADIUS_PX - 8;
    y = tightMinY <= tightMaxY ? Math.max(tightMinY, Math.min(tightMaxY, localY)) : rect.height * 0.5;
  }

  return { x, y };
}

function resolveQuadrantFromDelta(dx: number, dy: number): RadialQuadrant {
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? 1 : 3; // Right : Left
  }
  return dy < 0 ? 0 : 2; // Top : Bottom
}

export interface UseArenaViewportInputsParams {
  containerRef: React.RefObject<HTMLDivElement | null>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  canvasRectRef: React.MutableRefObject<CanvasRect | null>;
  latestStateRef: React.MutableRefObject<SPAServerStateSnapshot | null>;
  flagshipPoseRef?: React.MutableRefObject<FlagshipWorldPose>;
  mySeatIndex: number;
  manualControlEnabled: boolean;
  onFlagshipAimChange?: (
    aimX: number,
    aimY: number,
    isFiring: boolean,
    immediate?: boolean
  ) => void;
  deployControlsEnabled: boolean;
  radialSlots: readonly RadialSquadSlotViewModel[];
  onToggleBattalion?: () => void;
  onSelectSquadSlot?: (slotId: number) => void;
  onDeploySquad?: (slotId: number) => void;
  onClickWorldPoint?: (worldX: number, worldY: number) => void;
}

export function useArenaViewportInputs({
  containerRef,
  canvasRef,
  canvasRectRef,
  latestStateRef,
  flagshipPoseRef,
  mySeatIndex,
  manualControlEnabled,
  onFlagshipAimChange,
  deployControlsEnabled,
  radialSlots,
  onToggleBattalion,
  onSelectSquadSlot,
  onDeploySquad,
  onClickWorldPoint,
}: UseArenaViewportInputsParams) {
  const [isRadialOpen, setIsRadialOpen] = useState(false);
  const [isPointerLocked, setIsPointerLocked] = useState(false);
  const [radialAnchor, setRadialAnchor] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [hoveredQuadrant, setHoveredQuadrant] = useState<RadialQuadrant | null>(null);

  // Virtual joystick vector stuck to the Flagship (clamped to JOYSTICK_MAX_RADIUS_PX)
  const joyStickRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const joyAngleRef = useRef<number>(0);
  const joyHasAngleRef = useRef<boolean>(false);
  const lastControlledUnitIdRef = useRef<string>('');
  const lastProjOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const aimDirtyRef = useRef<boolean>(false);
  const aimRafIdRef = useRef<number>(0);

  // Dedicated virtual stick while RMB radial selector hijacks mouse input
  const radialStickRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lastClientRef = useRef<{ x: number; y: number } | null>(null);

  const isFiringRef = useRef<boolean>(false);
  const lastAimRef = useRef<{ x: number; y: number; valid: boolean }>({
    x: 0,
    y: 0,
    valid: false,
  });

  const mySeatIndexRef = useRef<number>(mySeatIndex);
  mySeatIndexRef.current = mySeatIndex;
  const manualControlRef = useRef<boolean>(manualControlEnabled);
  manualControlRef.current = manualControlEnabled;
  const onAimChangeRef = useRef(onFlagshipAimChange);
  onAimChangeRef.current = onFlagshipAimChange;
  const deployControlsRef = useRef<boolean>(deployControlsEnabled);
  deployControlsRef.current = deployControlsEnabled;
  const radialSlotsRef = useRef(radialSlots);
  radialSlotsRef.current = radialSlots;
  const onToggleBattalionRef = useRef(onToggleBattalion);
  onToggleBattalionRef.current = onToggleBattalion;
  const onClickWorldPointRef = useRef(onClickWorldPoint);
  onClickWorldPointRef.current = onClickWorldPoint;
  const onSelectSquadSlotRef = useRef(onSelectSquadSlot);
  onSelectSquadSlotRef.current = onSelectSquadSlot;
  const onDeploySquadRef = useRef(onDeploySquad);
  onDeploySquadRef.current = onDeploySquad;

  const lastWheelStepMsRef = useRef<number>(0);
  const releaseFireRef = useRef<() => void>(() => {});
  const rightButtonDownRef = useRef<boolean>(false);
  const radialSuppressedUntilRmbUpRef = useRef<boolean>(false);
  const isRadialOpenRef = useRef<boolean>(false);
  const hoveredQuadrantRef = useRef<RadialQuadrant | null>(null);
  const capturedPointerIdRef = useRef<number | null>(null);

  const ensureCanvasRect = (): CanvasRect | null => {
    let rect = canvasRectRef.current;
    if (!rect) {
      const target = canvasRef.current ?? containerRef.current;
      if (!target) return null;
      const domRect = target.getBoundingClientRect();
      if (domRect.width <= 0 || domRect.height <= 0) return null;
      rect = {
        left: domRect.left,
        top: domRect.top,
        width: domRect.width,
        height: domRect.height,
      };
      canvasRectRef.current = rect;
    }
    return rect.width > 0 && rect.height > 0 ? rect : null;
  };

  const getPlayerFlagshipUnit = () => {
    const snap = latestStateRef.current;
    const seatIdx = mySeatIndexRef.current;
    if (!snap || seatIdx < 0) return null;
    // Prioritize explicitly piloted ships first (Practice SOLO/SQUAD & click-to-pilot FULL_FLEET)
    return (
      snap.units.find((u) => u.seatIndex === seatIdx && Boolean(u.manualControl)) ??
      snap.units.find(
        (u) =>
          u.seatIndex === seatIdx &&
          (u.unitType === 'flagship' ||
            u.unitType === 'battalion_command_ship' ||
            u.isCommandShip)
      ) ??
      snap.units.find((u) => u.seatIndex === seatIdx && u.isBase) ??
      null
    );
  };

  const resolveFlagshipWorldOrigin = (): {
    x: number;
    y: number;
    arenaW: number;
    arenaH: number;
    unitId: string;
    found: boolean;
  } => {
    const pose = flagshipPoseRef?.current;
    if (pose && pose.valid) {
      return {
        x: pose.x,
        y: pose.y,
        arenaW: pose.arenaWidth > 0 ? pose.arenaWidth : 3200,
        arenaH: pose.arenaHeight > 0 ? pose.arenaHeight : 1800,
        unitId: pose.unitId ?? '',
        found: true,
      };
    }
    const snap = latestStateRef.current;
    const arenaW = snap && snap.arenaWidth > 0 ? snap.arenaWidth : 3200;
    const arenaH = snap && snap.arenaHeight > 0 ? snap.arenaHeight : 1800;
    const ship = getPlayerFlagshipUnit();
    if (ship) {
      return { x: ship.pos.x, y: ship.pos.y, arenaW, arenaH, unitId: ship.id, found: true };
    }
    return { x: arenaW * 0.5, y: arenaH * 0.5, arenaW, arenaH, unitId: '', found: false };
  };

  const syncControlledUnitIdentity = (originUnitId: string): boolean => {
    if (!originUnitId || originUnitId === lastControlledUnitIdRef.current) return false;
    lastControlledUnitIdRef.current = originUnitId;
    joyHasAngleRef.current = false;
    joyStickRef.current = { x: 0, y: 0 };
    lastAimRef.current.valid = false;
    return true;
  };

  const projectHeadingToWorldTarget = (angleRad: number): { x: number; y: number } => {
    const { x: originX, y: originY, arenaW, arenaH, unitId } = resolveFlagshipWorldOrigin();
    if (unitId) {
      lastControlledUnitIdRef.current = unitId;
    }
    lastProjOriginRef.current = { x: originX, y: originY };
    // Stay strictly inside backend [-ArenaWidth, 2*ArenaWidth] x [-ArenaHeight, 2*ArenaHeight]
    // so diagonal headings never distort against server aim bounds.
    const projDist = Math.min(arenaW, arenaH) * 0.9;
    return {
      x: originX + Math.cos(angleRad) * projDist,
      y: originY + Math.sin(angleRad) * projDist,
    };
  };

  const emitCurrentJoystickAim = (isFiring: boolean, immediate: boolean) => {
    const origin = resolveFlagshipWorldOrigin();
    syncControlledUnitIdentity(origin.unitId);
    if (!joyHasAngleRef.current) {
      const ship = getPlayerFlagshipUnit();
      if (!ship) return;
      joyAngleRef.current = ship.angle;
      joyHasAngleRef.current = true;
    }
    const pt = projectHeadingToWorldTarget(joyAngleRef.current);
    lastAimRef.current = { x: pt.x, y: pt.y, valid: true };
    onAimChangeRef.current?.(pt.x, pt.y, isFiring, immediate);
  };

  const scheduleCoalescedAimFlush = () => {
    aimDirtyRef.current = true;
    if (aimRafIdRef.current !== 0) return;
    aimRafIdRef.current = requestAnimationFrame(() => {
      aimRafIdRef.current = 0;
      if (!aimDirtyRef.current || !manualControlRef.current) return;
      aimDirtyRef.current = false;
      emitCurrentJoystickAim(isFiringRef.current, false);
    });
  };

  const cancelPendingAimFlush = () => {
    aimDirtyRef.current = false;
    if (aimRafIdRef.current !== 0) {
      cancelAnimationFrame(aimRafIdRef.current);
      aimRafIdRef.current = 0;
    }
  };

  const requestCanvasPointerLock = (allowWithoutManualControl = false) => {
    if (allowWithoutManualControl) {
      if (!deployControlsRef.current) return;
    } else if (!manualControlRef.current) {
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas || typeof canvas.requestPointerLock !== 'function') return;
    if (document.pointerLockElement === canvas) return;
    try {
      const maybePromise = canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {});
      }
    } catch {
      // ignore pointer lock rejections in unsupported webviews
    }
  };

  const exitCanvasPointerLock = () => {
    const canvas = canvasRef.current;
    if (!canvas || typeof document.exitPointerLock !== 'function') return;
    if (document.pointerLockElement === canvas) {
      try {
        document.exitPointerLock();
      } catch {
        // ignore
      }
    }
  };

  const releasePointerCaptureIfIdle = () => {
    if (isFiringRef.current || rightButtonDownRef.current) return;
    const pointerId = capturedPointerIdRef.current;
    capturedPointerIdRef.current = null;
    const canvas = canvasRef.current;
    if (pointerId !== null && canvas) {
      try {
        if (canvas.hasPointerCapture(pointerId)) {
          canvas.releasePointerCapture(pointerId);
        }
      } catch {
        // ignore
      }
    }
  };

  const extractMouseDelta = (e: PointerEvent): { dx: number; dy: number } | null => {
    const isLocked =
      canvasRef.current !== null && document.pointerLockElement === canvasRef.current;
    if (isLocked) {
      const dx = e.movementX || 0;
      const dy = e.movementY || 0;
      if (Math.abs(dx) > MAX_SINGLE_DELTA_PX || Math.abs(dy) > MAX_SINGLE_DELTA_PX) {
        return null;
      }
      return { dx, dy };
    }

    const prev = lastClientRef.current;
    lastClientRef.current = { x: e.clientX, y: e.clientY };
    if (!prev) {
      if (e.movementX || e.movementY) {
        const dx = e.movementX || 0;
        const dy = e.movementY || 0;
        if (Math.abs(dx) <= MAX_SINGLE_DELTA_PX && Math.abs(dy) <= MAX_SINGLE_DELTA_PX) {
          return { dx, dy };
        }
      }
      return null;
    }
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    if (Math.abs(dx) > MAX_SINGLE_DELTA_PX || Math.abs(dy) > MAX_SINGLE_DELTA_PX) {
      return null;
    }
    return { dx, dy };
  };

  const resolveRadialOpenAnchor = (clientX: number, clientY: number, rect: CanvasRect) => {
    if (manualControlRef.current) {
      const origin = resolveFlagshipWorldOrigin();
      if (origin.found) {
        const screen = worldToScreen(
          origin.x,
          origin.y,
          {
            mode: 'fit',
            arenaWidth: origin.arenaW,
            arenaHeight: origin.arenaH,
            padding: { top: 0, right: 0, bottom: 0, left: 0 },
          },
          rect.width,
          rect.height
        );
        return clampRadialAnchor(screen.x, screen.y, rect);
      }
      return clampRadialAnchor(rect.width * 0.5, rect.height * 0.5, rect);
    }

    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    return clampRadialAnchor(localX, localY, rect);
  };

  const openRadialAtClientPoint = (clientX: number, clientY: number) => {
    if (
      !deployControlsRef.current ||
      rightButtonDownRef.current ||
      radialSuppressedUntilRmbUpRef.current
    ) {
      return;
    }
    const rect = ensureCanvasRect();
    if (!rect) return;
    const clamped = resolveRadialOpenAnchor(clientX, clientY, rect);

    rightButtonDownRef.current = true;
    isRadialOpenRef.current = true;
    radialStickRef.current = { x: 0, y: 0 };
    hoveredQuadrantRef.current = null;
    lastClientRef.current = { x: clientX, y: clientY };

    setRadialAnchor(clamped);
    setHoveredQuadrant(null);
    setIsRadialOpen(true);
  };

  const stepRadialStick = (dx: number, dy: number) => {
    if (!isRadialOpenRef.current) return;
    let rx = radialStickRef.current.x + dx;
    let ry = radialStickRef.current.y + dy;
    const mag = Math.hypot(rx, ry);
    if (mag > RADIAL_STICK_MAX_RADIUS_PX) {
      const scale = RADIAL_STICK_MAX_RADIUS_PX / mag;
      rx *= scale;
      ry *= scale;
    }
    radialStickRef.current = { x: rx, y: ry };

    const nextQuadrant: RadialQuadrant | null =
      mag > RADIAL_DEADZONE_PX ? resolveQuadrantFromDelta(rx, ry) : null;

    if (nextQuadrant !== hoveredQuadrantRef.current) {
      hoveredQuadrantRef.current = nextQuadrant;
      setHoveredQuadrant(nextQuadrant);
    }
  };

  const stepFlagshipJoystick = (dx: number, dy: number, fireReleased: boolean) => {
    if (!manualControlRef.current) return;
    let jx = joyStickRef.current.x + dx;
    let jy = joyStickRef.current.y + dy;
    const mag = Math.hypot(jx, jy);
    if (mag > JOYSTICK_MAX_RADIUS_PX) {
      const scale = JOYSTICK_MAX_RADIUS_PX / mag;
      jx *= scale;
      jy *= scale;
    }
    joyStickRef.current = { x: jx, y: jy };

    if (mag >= JOYSTICK_DEADZONE_PX) {
      joyAngleRef.current = Math.atan2(jy, jx);
      joyHasAngleRef.current = true;
      if (fireReleased) {
        cancelPendingAimFlush();
        emitCurrentJoystickAim(false, true);
      } else {
        scheduleCoalescedAimFlush();
      }
    } else if (fireReleased && lastAimRef.current.valid) {
      cancelPendingAimFlush();
      onAimChangeRef.current?.(lastAimRef.current.x, lastAimRef.current.y, false, true);
    }
  };

  const cancelRadialWheel = (suppressUntilRmbUp = false) => {
    if (suppressUntilRmbUp && (rightButtonDownRef.current || isRadialOpenRef.current)) {
      radialSuppressedUntilRmbUpRef.current = true;
    }
    rightButtonDownRef.current = false;
    radialStickRef.current = { x: 0, y: 0 };
    if (!manualControlRef.current) {
      exitCanvasPointerLock();
    }
    releasePointerCaptureIfIdle();
    if (!isRadialOpenRef.current) return;
    isRadialOpenRef.current = false;
    hoveredQuadrantRef.current = null;
    setHoveredQuadrant(null);
    setIsRadialOpen(false);
  };

  const commitAndCloseRadialWheel = () => {
    radialSuppressedUntilRmbUpRef.current = false;
    if (!rightButtonDownRef.current && !isRadialOpenRef.current) return;
    const chosenQuadrant = hoveredQuadrantRef.current;
    rightButtonDownRef.current = false;
    isRadialOpenRef.current = false;
    radialStickRef.current = { x: 0, y: 0 };
    hoveredQuadrantRef.current = null;
    setHoveredQuadrant(null);
    setIsRadialOpen(false);
    if (!manualControlRef.current) {
      exitCanvasPointerLock();
    }
    releasePointerCaptureIfIdle();

    if (chosenQuadrant === null || !deployControlsRef.current) return;
    const slot = radialSlotsRef.current[chosenQuadrant];
    if (!slot || slot.isEmpty) return;
    onSelectSquadSlotRef.current?.(slot.slotId);
    onDeploySquadRef.current?.(slot.slotId);
  };

  // Auto-close radial wheel & release Pointer Lock whenever menu/Shift/modal disables live controls
  useEffect(() => {
    if (!deployControlsEnabled) {
      cancelRadialWheel(true);
      if (!manualControlRef.current) {
        exitCanvasPointerLock();
      }
    }
  }, [deployControlsEnabled]);

  // Reset joystick & release Pointer Lock when leaving manual Flagship piloting
  useEffect(() => {
    if (!manualControlEnabled) {
      cancelPendingAimFlush();
      exitCanvasPointerLock();
      if (isFiringRef.current) {
        isFiringRef.current = false;
        if (lastAimRef.current.valid) {
          onAimChangeRef.current?.(lastAimRef.current.x, lastAimRef.current.y, false, true);
        }
      }
      releasePointerCaptureIfIdle();
      lastAimRef.current.valid = false;
      joyHasAngleRef.current = false;
      joyStickRef.current = { x: 0, y: 0 };
      lastControlledUnitIdRef.current = '';
      return;
    }

    // Periodically refresh projected world aim point as the Flagship flies so heading never drifts
    // (continues running while radial is open so ship holds course while selecting a squad).
    const refreshId = window.setInterval(() => {
      if (!manualControlRef.current) return;
      const origin = resolveFlagshipWorldOrigin();
      if (!origin.found) return;
      if (syncControlledUnitIdentity(origin.unitId)) {
        // Switched piloted ship (e.g. Practice 1-5 hot-swap): hold new ship's heading until mouse moves.
        lastProjOriginRef.current = { x: origin.x, y: origin.y };
        return;
      }
      if (!joyHasAngleRef.current) return;
      const moved = Math.hypot(
        origin.x - lastProjOriginRef.current.x,
        origin.y - lastProjOriginRef.current.y
      );
      if (moved >= 36) {
        emitCurrentJoystickAim(isFiringRef.current, false);
      }
    }, 120);

    return () => {
      window.clearInterval(refreshId);
      cancelPendingAimFlush();
    };
  }, [manualControlEnabled]);

  useEffect(() => {
    const releaseFire = () => {
      if (!isFiringRef.current) return;
      isFiringRef.current = false;
      cancelPendingAimFlush();
      if (lastAimRef.current.valid) {
        onAimChangeRef.current?.(lastAimRef.current.x, lastAimRef.current.y, false, true);
      }
      releasePointerCaptureIfIdle();
    };
    const resetAllButtons = () => {
      lastClientRef.current = null;
      radialSuppressedUntilRmbUpRef.current = false;
      cancelPendingAimFlush();
      cancelRadialWheel(false);
      releaseFire();
    };
    releaseFireRef.current = releaseFire;

    const handleWindowPointerMove = (e: PointerEvent) => {
      // Self-heal chorded LMB release outside window
      let fireReleased = false;
      if (isFiringRef.current && (e.buttons & 1) === 0) {
        isFiringRef.current = false;
        fireReleased = true;
        releasePointerCaptureIfIdle();
      }

      // Self-heal chorded RMB press/release while LMB is held
      if ((e.buttons & 2) === 0) {
        radialSuppressedUntilRmbUpRef.current = false;
        if (rightButtonDownRef.current || isRadialOpenRef.current) {
          commitAndCloseRadialWheel();
        }
      } else if (
        !rightButtonDownRef.current &&
        !radialSuppressedUntilRmbUpRef.current &&
        deployControlsRef.current &&
        isFiringRef.current &&
        e.button === 2
      ) {
        requestCanvasPointerLock(true);
        openRadialAtClientPoint(e.clientX, e.clientY);
        return;
      }

      const delta = extractMouseDelta(e);

      // When radial selector is open, it hijacks ALL mouse motion (superseding flagship navigation)
      if (isRadialOpenRef.current) {
        if (delta && (delta.dx !== 0 || delta.dy !== 0)) {
          stepRadialStick(delta.dx, delta.dy);
        }
        if (fireReleased && lastAimRef.current.valid) {
          cancelPendingAimFlush();
          onAimChangeRef.current?.(lastAimRef.current.x, lastAimRef.current.y, false, true);
        }
        return;
      }

      if (!manualControlRef.current) return;

      // Ignore unlocked pointer moves outside the canvas unless actively firing
      const isLocked =
        canvasRef.current !== null && document.pointerLockElement === canvasRef.current;
      if (!isLocked && !isFiringRef.current && !fireReleased) {
        const rect = ensureCanvasRect();
        if (
          !rect ||
          e.clientX < rect.left ||
          e.clientX > rect.left + rect.width ||
          e.clientY < rect.top ||
          e.clientY > rect.top + rect.height
        ) {
          lastClientRef.current = null;
          return;
        }
      }

      if (delta && (delta.dx !== 0 || delta.dy !== 0)) {
        stepFlagshipJoystick(delta.dx, delta.dy, fireReleased);
      } else if (fireReleased && lastAimRef.current.valid) {
        cancelPendingAimFlush();
        onAimChangeRef.current?.(lastAimRef.current.x, lastAimRef.current.y, false, true);
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (e.button === 2 || (e.buttons & 2) === 0) {
        radialSuppressedUntilRmbUpRef.current = false;
        if (rightButtonDownRef.current || isRadialOpenRef.current) {
          commitAndCloseRadialWheel();
        }
      }
      if (e.button === 0 || (e.buttons & 1) === 0) {
        releaseFire();
      }
    };
    const handleMouseUp = (e: MouseEvent) => {
      if (e.button === 2) {
        radialSuppressedUntilRmbUpRef.current = false;
        if (rightButtonDownRef.current || isRadialOpenRef.current) {
          commitAndCloseRadialWheel();
        }
      } else if (e.button === 0) {
        releaseFire();
      }
    };
    const handleWindowContextMenu = (e: MouseEvent) => {
      if ((isRadialOpenRef.current || isFiringRef.current) && deployControlsRef.current) {
        e.preventDefault();
      }
    };
    const handlePointerLockChange = () => {
      const locked =
        canvasRef.current !== null && document.pointerLockElement === canvasRef.current;
      setIsPointerLocked(locked);
      lastClientRef.current = null;
    };
    const handleVisibility = () => {
      if (document.hidden) {
        exitCanvasPointerLock();
        resetAllButtons();
      }
    };

    window.addEventListener('pointermove', handleWindowPointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('contextmenu', handleWindowContextMenu);
    window.addEventListener('pointercancel', resetAllButtons);
    window.addEventListener('blur', resetAllButtons);
    document.addEventListener('pointerlockchange', handlePointerLockChange);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('contextmenu', handleWindowContextMenu);
      window.removeEventListener('pointercancel', resetAllButtons);
      window.removeEventListener('blur', resetAllButtons);
      document.removeEventListener('pointerlockchange', handlePointerLockChange);
      document.removeEventListener('visibilitychange', handleVisibility);
      cancelPendingAimFlush();
      exitCanvasPointerLock();
    };
  }, []);

  // Native non-passive wheel listener on container: mouse scroll ALWAYS toggles activeBattalion (1 <-> 2),
  // whether the radial selector is open or closed.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleWheel = (e: WheelEvent) => {
      if (!deployControlsRef.current) return;
      e.preventDefault();
      if (Math.abs(e.deltaY) < WHEEL_MIN_DELTA_Y) return;
      const nowMs = performance.now();
      if (nowMs - lastWheelStepMsRef.current < WHEEL_TOGGLE_DEBOUNCE_MS) return;
      lastWheelStepMsRef.current = nowMs;
      onToggleBattalionRef.current?.();
    };

    const handlePointerLeave = () => {
      if (!isRadialOpenRef.current && !isFiringRef.current) {
        lastClientRef.current = null;
      }
    };

    container.addEventListener('wheel', handleWheel, { passive: false });
    container.addEventListener('pointerleave', handlePointerLeave);
    return () => {
      container.removeEventListener('wheel', handleWheel);
      container.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, []);

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
  };

  // Prevent browser auto-scroll / default RMB focus; pointerdown owns lock, capture & radial open
  // so requestPointerLock is never double-invoked on a single right-click.
  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!deployControlsRef.current) return;
    if (e.button === 1 || e.button === 2) {
      e.preventDefault();
    }
  };

  const handleCanvasAuxClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if ((e.button === 1 || e.button === 2) && deployControlsRef.current) {
      e.preventDefault();
    }
  };

  const handleCanvasLostPointerCapture = () => {
    capturedPointerIdRef.current = null;
    if (!rightButtonDownRef.current) {
      releaseFireRef.current();
    }
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button === 1) {
      if (!deployControlsRef.current) return;
      e.preventDefault();
      return;
    }
    if (e.button === 2) {
      if (!deployControlsRef.current) return;
      e.preventDefault();
      radialSuppressedUntilRmbUpRef.current = false;
      requestCanvasPointerLock(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
        capturedPointerIdRef.current = e.pointerId;
      } catch {
        // ignore pointer capture failures on synthetic/unsupported events
      }
      openRadialAtClientPoint(e.clientX, e.clientY);
      return;
    }
    if (e.button !== 0) return;

    // LMB while radial selector is open cancels the radial wheel cleanly without firing or deploying
    if (isRadialOpenRef.current) {
      e.preventDefault();
      cancelRadialWheel(true);
      return;
    }

    if (!manualControlRef.current) {
      if (onClickWorldPointRef.current) {
        const rect = ensureCanvasRect();
        const snap = latestStateRef.current;
        if (rect && snap) {
          const world = screenToWorld(
            e.clientX - rect.left,
            e.clientY - rect.top,
            {
              mode: 'fit',
              arenaWidth: snap.arenaWidth || 3200,
              arenaHeight: snap.arenaHeight || 1800,
            },
            rect.width,
            rect.height
          );
          onClickWorldPointRef.current(world.x, world.y);
        }
      }
      return;
    }

    requestCanvasPointerLock(false);
    lastClientRef.current = { x: e.clientX, y: e.clientY };

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
      capturedPointerIdRef.current = e.pointerId;
    } catch {
      // ignore pointer capture failures on synthetic/unsupported events
    }

    isFiringRef.current = true;
    cancelPendingAimFlush();
    emitCurrentJoystickAim(true, true);
  };

  return {
    manualControlRef,
    isRadialOpen,
    isPointerLocked,
    radialAnchor,
    hoveredQuadrant,
    handleContextMenu,
    handleCanvasMouseDown,
    handleCanvasAuxClick,
    handleCanvasLostPointerCapture,
    handleCanvasPointerDown,
  };
}
