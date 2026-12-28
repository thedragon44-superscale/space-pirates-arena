// src/components/spacePiratesArena/viewport/useArenaViewportInputs.ts
import React, { useEffect, useRef, useState } from 'react';
import { SPAServerStateSnapshot } from '../../../parsers/spacePiratesArenaCodec';
import { worldToScreen } from '../../../renderer/viewportCamera';
import {
  RADIAL_DEADZONE_PX,
  RADIAL_WHEEL_OUTER_RADIUS_PX,
  type RadialQuadrant,
  type RadialSquadSlotViewModel,
} from './ArenaRadialDeployWheel';
import type { CanvasRect } from './framePacingController';

const JOYSTICK_MAX_RADIUS_PX = 56;
const JOYSTICK_DEADZONE_PX = 6;
const RADIAL_STICK_MAX_RADIUS_PX = 96;
const MAX_SINGLE_DELTA_PX = 400;
const WHEEL_TOGGLE_DEBOUNCE_MS = 75;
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
}

export function useArenaViewportInputs({
  containerRef,
  canvasRef,
  canvasRectRef,
  latestStateRef,
  mySeatIndex,
  manualControlEnabled,
  onFlagshipAimChange,
  deployControlsEnabled,
  radialSlots,
  onToggleBattalion,
  onSelectSquadSlot,
  onDeploySquad,
}: UseArenaViewportInputsParams) {
  const [isRadialOpen, setIsRadialOpen] = useState(false);
  const [radialAnchor, setRadialAnchor] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [hoveredQuadrant, setHoveredQuadrant] = useState<RadialQuadrant | null>(null);

  // Virtual joystick vector stuck to the Flagship (clamped to JOYSTICK_MAX_RADIUS_PX)
  const joyStickRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const joyAngleRef = useRef<number>(0);
  const joyHasAngleRef = useRef<boolean>(false);
  const lastProjOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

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
  const onSelectSquadSlotRef = useRef(onSelectSquadSlot);
  onSelectSquadSlotRef.current = onSelectSquadSlot;
  const onDeploySquadRef = useRef(onDeploySquad);
  onDeploySquadRef.current = onDeploySquad;

  const lastWheelStepMsRef = useRef<number>(0);
  const releaseFireRef = useRef<() => void>(() => {});
  const rightButtonDownRef = useRef<boolean>(false);
  const isRadialOpenRef = useRef<boolean>(false);
  const hoveredQuadrantRef = useRef<RadialQuadrant | null>(null);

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
    return (
      snap.units.find(
        (u) =>
          u.seatIndex === seatIdx &&
          (u.unitType === 'flagship' ||
            u.unitType === 'battalion_command_ship' ||
            u.isCommandShip)
      ) ?? snap.units.find((u) => u.seatIndex === seatIdx && u.isBase) ?? null
    );
  };

  const projectHeadingToWorldTarget = (angleRad: number): { x: number; y: number } => {
    const snap = latestStateRef.current;
    const arenaW = snap && snap.arenaWidth > 0 ? snap.arenaWidth : 3200;
    const arenaH = snap && snap.arenaHeight > 0 ? snap.arenaHeight : 1800;
    const ship = getPlayerFlagshipUnit();
    const originX = ship ? ship.pos.x : arenaW * 0.5;
    const originY = ship ? ship.pos.y : arenaH * 0.5;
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

  const requestCanvasPointerLock = () => {
    if (!manualControlRef.current || !deployControlsRef.current) return;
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
      const snap = latestStateRef.current;
      const ship = getPlayerFlagshipUnit();
      if (snap && ship) {
        const arenaW = snap.arenaWidth > 0 ? snap.arenaWidth : 3200;
        const arenaH = snap.arenaHeight > 0 ? snap.arenaHeight : 1800;
        const screen = worldToScreen(
          ship.pos.x,
          ship.pos.y,
          {
            mode: 'fit',
            arenaWidth: arenaW,
            arenaHeight: arenaH,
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
    if (!deployControlsRef.current || rightButtonDownRef.current) return;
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
      emitCurrentJoystickAim(isFiringRef.current, fireReleased);
    } else if (fireReleased && lastAimRef.current.valid) {
      onAimChangeRef.current?.(lastAimRef.current.x, lastAimRef.current.y, false, true);
    }
  };

  const cancelRadialWheel = () => {
    rightButtonDownRef.current = false;
    radialStickRef.current = { x: 0, y: 0 };
    if (!isRadialOpenRef.current) return;
    isRadialOpenRef.current = false;
    hoveredQuadrantRef.current = null;
    setHoveredQuadrant(null);
    setIsRadialOpen(false);
  };

  const commitAndCloseRadialWheel = () => {
    if (!rightButtonDownRef.current && !isRadialOpenRef.current) return;
    const chosenQuadrant = hoveredQuadrantRef.current;
    rightButtonDownRef.current = false;
    isRadialOpenRef.current = false;
    radialStickRef.current = { x: 0, y: 0 };
    hoveredQuadrantRef.current = null;
    setHoveredQuadrant(null);
    setIsRadialOpen(false);

    if (chosenQuadrant === null || !deployControlsRef.current) return;
    const slot = radialSlotsRef.current[chosenQuadrant];
    if (!slot || slot.isEmpty) return;
    onSelectSquadSlotRef.current?.(slot.slotId);
    onDeploySquadRef.current?.(slot.slotId);
  };

  // Auto-close radial wheel & release Pointer Lock whenever menu/Shift/modal disables live controls
  useEffect(() => {
    if (!deployControlsEnabled) {
      cancelRadialWheel();
      exitCanvasPointerLock();
    }
  }, [deployControlsEnabled]);

  // Reset joystick & release Pointer Lock when leaving manual Flagship piloting
  useEffect(() => {
    if (!manualControlEnabled) {
      exitCanvasPointerLock();
      if (isFiringRef.current) {
        isFiringRef.current = false;
        if (lastAimRef.current.valid) {
          onAimChangeRef.current?.(lastAimRef.current.x, lastAimRef.current.y, false, true);
        }
      }
      lastAimRef.current.valid = false;
      joyHasAngleRef.current = false;
      joyStickRef.current = { x: 0, y: 0 };
      return;
    }

    // Periodically refresh projected world aim point as the Flagship flies so heading never drifts
    const refreshId = window.setInterval(() => {
      if (!manualControlRef.current || isRadialOpenRef.current || !joyHasAngleRef.current) return;
      const ship = getPlayerFlagshipUnit();
      if (!ship) return;
      const moved = Math.hypot(
        ship.pos.x - lastProjOriginRef.current.x,
        ship.pos.y - lastProjOriginRef.current.y
      );
      if (moved >= 36) {
        emitCurrentJoystickAim(isFiringRef.current, false);
      }
    }, 120);

    return () => {
      window.clearInterval(refreshId);
    };
  }, [manualControlEnabled]);

  useEffect(() => {
    const releaseFire = () => {
      if (!isFiringRef.current) return;
      isFiringRef.current = false;
      if (lastAimRef.current.valid) {
        onAimChangeRef.current?.(lastAimRef.current.x, lastAimRef.current.y, false, true);
      }
    };
    const resetAllButtons = () => {
      lastClientRef.current = null;
      cancelRadialWheel();
      releaseFire();
    };
    releaseFireRef.current = releaseFire;

    const handleWindowPointerMove = (e: PointerEvent) => {
      // Self-heal chorded LMB release outside window
      let fireReleased = false;
      if (isFiringRef.current && (e.buttons & 1) === 0) {
        isFiringRef.current = false;
        fireReleased = true;
      }

      // Self-heal chorded RMB press/release while LMB is held
      if ((e.buttons & 2) === 0) {
        if (rightButtonDownRef.current || isRadialOpenRef.current) {
          commitAndCloseRadialWheel();
        }
      } else if (
        !rightButtonDownRef.current &&
        deployControlsRef.current &&
        (e.button === 2 || isFiringRef.current)
      ) {
        openRadialAtClientPoint(e.clientX, e.clientY);
        return;
      }

      const delta = extractMouseDelta(e);

      // When radial selector is open, it hijacks ALL mouse motion (superceding flagship navigation)
      if (isRadialOpenRef.current) {
        if (delta && (delta.dx !== 0 || delta.dy !== 0)) {
          stepRadialStick(delta.dx, delta.dy);
        }
        if (fireReleased && lastAimRef.current.valid) {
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
        onAimChangeRef.current?.(lastAimRef.current.x, lastAimRef.current.y, false, true);
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (e.button === 2 || (rightButtonDownRef.current && (e.buttons & 2) === 0)) {
        commitAndCloseRadialWheel();
      }
      if (e.button === 0 || (e.buttons & 1) === 0) {
        releaseFire();
      }
    };
    const handleMouseUp = (e: MouseEvent) => {
      if (e.button === 2) {
        commitAndCloseRadialWheel();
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
      if (Math.abs(e.deltaY) < 1) return;
      const nowMs = performance.now();
      if (nowMs - lastWheelStepMsRef.current < WHEEL_TOGGLE_DEBOUNCE_MS) return;
      lastWheelStepMsRef.current = nowMs;
      onToggleBattalionRef.current?.();
    };

    const handlePointerLeave = () => {
      lastClientRef.current = null;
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

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!deployControlsRef.current) return;
    if (e.button === 1) {
      e.preventDefault();
    } else if (e.button === 2) {
      e.preventDefault();
      requestCanvasPointerLock();
      openRadialAtClientPoint(e.clientX, e.clientY);
    }
  };

  const handleCanvasAuxClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if ((e.button === 1 || e.button === 2) && deployControlsRef.current) {
      e.preventDefault();
    }
  };

  const handleCanvasLostPointerCapture = () => {
    releaseFireRef.current();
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
      requestCanvasPointerLock();
      openRadialAtClientPoint(e.clientX, e.clientY);
      return;
    }
    if (!manualControlRef.current || e.button !== 0) return;

    requestCanvasPointerLock();
    lastClientRef.current = { x: e.clientX, y: e.clientY };

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore pointer capture failures on synthetic/unsupported events
    }

    const canvas = canvasRef.current;
    if (canvas) {
      const domRect = canvas.getBoundingClientRect();
      if (domRect.width > 0 && domRect.height > 0) {
        canvasRectRef.current = {
          left: domRect.left,
          top: domRect.top,
          width: domRect.width,
          height: domRect.height,
        };
      }
    }

    isFiringRef.current = true;
    emitCurrentJoystickAim(true, true);
  };

  return {
    manualControlRef,
    isRadialOpen,
    radialAnchor,
    hoveredQuadrant,
    handleContextMenu,
    handleCanvasMouseDown,
    handleCanvasAuxClick,
    handleCanvasLostPointerCapture,
    handleCanvasPointerDown,
  };
}
