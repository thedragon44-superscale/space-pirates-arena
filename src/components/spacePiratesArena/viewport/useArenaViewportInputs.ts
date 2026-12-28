// src/components/spacePiratesArena/viewport/useArenaViewportInputs.ts
import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { SPAServerStateSnapshot } from '../../../parsers/spacePiratesArenaCodec';
import { screenToWorld } from '../../../renderer/viewportCamera';
import type { CanvasRect } from './framePacingController';

export interface UseArenaViewportInputsParams {
  containerRef: React.RefObject<HTMLDivElement | null>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  pillRef: React.RefObject<HTMLDivElement | null>;
  canvasRectRef: React.MutableRefObject<CanvasRect | null>;
  latestStateRef: React.MutableRefObject<SPAServerStateSnapshot | null>;
  manualControlEnabled: boolean;
  onFlagshipAimChange?: (
    aimX: number,
    aimY: number,
    isFiring: boolean,
    immediate?: boolean
  ) => void;
  deployControlsEnabled: boolean;
  onScrollSquad?: (delta: 1 | -1) => void;
  onToggleBattalion?: () => void;
  onRightClickDeploy?: () => void;
  selectedSquadSlot: number;
  selectedSquadName: string;
  selectedSquadCost: number;
  selectedSquadAffordable: boolean;
  selectedSquadCapBlocked: boolean;
  selectedSquadLocked: boolean;
  activeBattalion: 1 | 2;
}

export function useArenaViewportInputs({
  containerRef,
  canvasRef,
  pillRef,
  canvasRectRef,
  latestStateRef,
  manualControlEnabled,
  onFlagshipAimChange,
  deployControlsEnabled,
  onScrollSquad,
  onToggleBattalion,
  onRightClickDeploy,
  selectedSquadSlot,
  selectedSquadName,
  selectedSquadCost,
  selectedSquadAffordable,
  selectedSquadCapBlocked,
  selectedSquadLocked,
  activeBattalion,
}: UseArenaViewportInputsParams) {
  const pointerLocalRef = useRef<{ x: number; y: number; inside: boolean }>({
    x: 0,
    y: 0,
    inside: false,
  });
  const isFiringRef = useRef<boolean>(false);
  const lastAimRef = useRef<{ x: number; y: number; valid: boolean }>({
    x: 0,
    y: 0,
    valid: false,
  });
  const manualControlRef = useRef<boolean>(manualControlEnabled);
  manualControlRef.current = manualControlEnabled;
  const onAimChangeRef = useRef(onFlagshipAimChange);
  onAimChangeRef.current = onFlagshipAimChange;
  const deployControlsRef = useRef<boolean>(deployControlsEnabled);
  deployControlsRef.current = deployControlsEnabled;
  const onScrollSquadRef = useRef(onScrollSquad);
  onScrollSquadRef.current = onScrollSquad;
  const onToggleBattalionRef = useRef(onToggleBattalion);
  onToggleBattalionRef.current = onToggleBattalion;
  const onRightClickDeployRef = useRef(onRightClickDeploy);
  onRightClickDeployRef.current = onRightClickDeploy;
  const lastWheelStepMsRef = useRef<number>(0);
  const releaseFireRef = useRef<() => void>(() => {});
  const rightButtonDownRef = useRef<boolean>(false);
  const middleButtonDownRef = useRef<boolean>(false);
  const pillSizeRef = useRef<{ width: number; height: number }>({ width: 96, height: 20 });

  const triggerRightClickDeploy = () => {
    if (!deployControlsRef.current || rightButtonDownRef.current) return;
    rightButtonDownRef.current = true;
    onRightClickDeployRef.current?.();
  };

  const triggerMiddleClickToggle = () => {
    if (!deployControlsRef.current || middleButtonDownRef.current) return;
    middleButtonDownRef.current = true;
    onToggleBattalionRef.current?.();
  };

  useEffect(() => {
    const releaseFire = () => {
      if (!isFiringRef.current) return;
      isFiringRef.current = false;
      if (lastAimRef.current.valid) {
        onAimChangeRef.current?.(lastAimRef.current.x, lastAimRef.current.y, false, true);
      }
    };
    const resetAllButtons = () => {
      rightButtonDownRef.current = false;
      middleButtonDownRef.current = false;
      releaseFire();
    };
    releaseFireRef.current = releaseFire;
    const handlePointerUp = (e: PointerEvent) => {
      if (e.button === 2 || (e.buttons & 2) === 0) {
        rightButtonDownRef.current = false;
      }
      if (e.button === 1 || (e.buttons & 4) === 0) {
        middleButtonDownRef.current = false;
      }
      if (e.button === 0 || (e.buttons & 1) === 0) {
        releaseFire();
      }
    };
    const handleMouseUp = (e: MouseEvent) => {
      if (e.button === 2) {
        rightButtonDownRef.current = false;
      } else if (e.button === 1) {
        middleButtonDownRef.current = false;
      } else if (e.button === 0) {
        releaseFire();
      }
    };
    const handleWindowContextMenu = (e: MouseEvent) => {
      if (isFiringRef.current && deployControlsRef.current) {
        e.preventDefault();
      }
    };
    const handleVisibility = () => {
      if (document.hidden) resetAllButtons();
    };
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('contextmenu', handleWindowContextMenu);
    window.addEventListener('pointercancel', resetAllButtons);
    window.addEventListener('blur', resetAllButtons);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('contextmenu', handleWindowContextMenu);
      window.removeEventListener('pointercancel', resetAllButtons);
      window.removeEventListener('blur', resetAllButtons);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const clientToWorldPoint = (clientX: number, clientY: number, requireInside = false) => {
    let rect = canvasRectRef.current;
    if (!rect) {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const domRect = canvas.getBoundingClientRect();
      if (domRect.width <= 0 || domRect.height <= 0) return null;
      rect = {
        left: domRect.left,
        top: domRect.top,
        width: domRect.width,
        height: domRect.height,
      };
      canvasRectRef.current = rect;
    }
    if (rect.width <= 0 || rect.height <= 0) return null;
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    if (
      requireInside &&
      (localX < 0 || localX > rect.width || localY < 0 || localY > rect.height)
    ) {
      return null;
    }
    const snap = latestStateRef.current;
    const arenaW = snap && snap.arenaWidth > 0 ? snap.arenaWidth : 3200;
    const arenaH = snap && snap.arenaHeight > 0 ? snap.arenaHeight : 1800;
    return screenToWorld(
      localX,
      localY,
      {
        mode: 'fit',
        arenaWidth: arenaW,
        arenaHeight: arenaH,
        padding: { top: 0, right: 0, bottom: 0, left: 0 },
      },
      rect.width,
      rect.height
    );
  };

  useEffect(() => {
    if (!manualControlEnabled) {
      if (isFiringRef.current) {
        isFiringRef.current = false;
        if (lastAimRef.current.valid) {
          onAimChangeRef.current?.(lastAimRef.current.x, lastAimRef.current.y, false, true);
        }
      }
      lastAimRef.current.valid = false;
      return;
    }

    const handleWindowPointerMove = (e: PointerEvent) => {
      if (!manualControlRef.current) return;
      // Self-heal if LMB was released outside the window without delivering pointerup.
      let fireReleased = false;
      if (isFiringRef.current && (e.buttons & 1) === 0) {
        isFiringRef.current = false;
        fireReleased = true;
      }
      const pt = clientToWorldPoint(e.clientX, e.clientY, !isFiringRef.current && !fireReleased);
      if (!pt) {
        if (fireReleased && lastAimRef.current.valid) {
          onAimChangeRef.current?.(lastAimRef.current.x, lastAimRef.current.y, false, true);
        }
        return;
      }
      lastAimRef.current = { x: pt.x, y: pt.y, valid: true };
      onAimChangeRef.current?.(pt.x, pt.y, isFiringRef.current, fireReleased);
    };

    window.addEventListener('pointermove', handleWindowPointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
    };
  }, [manualControlEnabled]);

  // Native non-passive wheel listener on container so scroll-wheel squad selection prevents default scrolling cleanly.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleWheel = (e: WheelEvent) => {
      if (!deployControlsRef.current) return;
      e.preventDefault();
      if (Math.abs(e.deltaY) < 1) return;
      const nowMs = performance.now();
      if (nowMs - lastWheelStepMsRef.current < 45) return;
      lastWheelStepMsRef.current = nowMs;
      onScrollSquadRef.current?.(e.deltaY > 0 ? 1 : -1);
    };

    container.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      container.removeEventListener('wheel', handleWheel);
    };
  }, []);

  // Position the GPU-composited squad-name pill directly via style.transform (zero React re-renders,
  // zero forced layout reflows on pointermove by using cached pill dimensions).
  const syncReticlePillPosition = () => {
    const pill = pillRef.current;
    if (!pill) return;
    const ptr = pointerLocalRef.current;
    const rect = canvasRectRef.current;
    if (!deployControlsRef.current || !ptr.inside || !rect) {
      pill.style.opacity = '0';
      return;
    }
    const pillW = pillSizeRef.current.width || 96;
    const pillH = pillSizeRef.current.height || 20;
    const margin = 8;
    const x = Math.max(margin, Math.min(rect.width - pillW - margin, ptr.x - pillW * 0.5));
    const flipAbove = ptr.y + 14 + pillH + margin > rect.height;
    const y = flipAbove
      ? Math.max(margin, ptr.y - 14 - pillH)
      : Math.max(margin, ptr.y + 14);
    pill.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
    pill.style.opacity = '1';
  };

  // Measure and re-center pill synchronously before paint ONLY when squad label/state changes
  // (never inside high-frequency pointermove handlers).
  useLayoutEffect(() => {
    const pill = pillRef.current;
    if (!deployControlsEnabled || !selectedSquadName) {
      if (pill) pill.style.opacity = '0';
      return;
    }
    if (pill) {
      const w = pill.offsetWidth;
      const h = pill.offsetHeight;
      if (w > 0 && h > 0) {
        pillSizeRef.current = { width: w, height: h };
      }
    }
    syncReticlePillPosition();
  }, [
    deployControlsEnabled,
    selectedSquadSlot,
    selectedSquadName,
    selectedSquadCost,
    selectedSquadAffordable,
    selectedSquadCapBlocked,
    selectedSquadLocked,
    activeBattalion,
  ]);

  // Track pointer position inside canvas container for the reticle pill (zero React re-renders).
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateFromPointer = (e: PointerEvent) => {
      // Handle chorded RMB/MMB presses & releases while LMB is held (W3C Pointer Events
      // dispatches chorded button changes as pointermove rather than a second pointerdown).
      if ((e.buttons & 2) === 0) {
        rightButtonDownRef.current = false;
      } else if (e.button === 2 || isFiringRef.current) {
        triggerRightClickDeploy();
      }
      if ((e.buttons & 4) === 0) {
        middleButtonDownRef.current = false;
      } else if (e.button === 1 || isFiringRef.current) {
        triggerMiddleClickToggle();
      }

      if (!deployControlsRef.current) {
        pointerLocalRef.current.inside = false;
        if (pillRef.current) pillRef.current.style.opacity = '0';
        return;
      }
      let rect = canvasRectRef.current;
      if (!rect) {
        const domRect = container.getBoundingClientRect();
        if (domRect.width <= 0 || domRect.height <= 0) return;
        rect = {
          left: domRect.left,
          top: domRect.top,
          width: domRect.width,
          height: domRect.height,
        };
        canvasRectRef.current = rect;
      }
      const lx = e.clientX - rect.left;
      const ly = e.clientY - rect.top;
      const inside = lx >= 0 && lx <= rect.width && ly >= 0 && ly <= rect.height;
      pointerLocalRef.current = { x: lx, y: ly, inside };
      syncReticlePillPosition();
    };

    const hidePill = () => {
      pointerLocalRef.current.inside = false;
      if (pillRef.current) pillRef.current.style.opacity = '0';
    };

    const handleVisibility = () => {
      if (document.hidden) hidePill();
    };

    container.addEventListener('pointermove', updateFromPointer, { passive: true });
    container.addEventListener('pointerenter', updateFromPointer, { passive: true });
    container.addEventListener('pointerleave', hidePill);
    window.addEventListener('blur', hidePill);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      container.removeEventListener('pointermove', updateFromPointer);
      container.removeEventListener('pointerenter', updateFromPointer);
      container.removeEventListener('pointerleave', hidePill);
      window.removeEventListener('blur', hidePill);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    // Handle chorded RMB/MMB presses while LMB is held (fallback for browsers that omit
    // chorded pointermove) and block browser middle-click autoscroll indicator.
    if (!deployControlsRef.current) return;
    if (e.button === 1) {
      e.preventDefault();
      triggerMiddleClickToggle();
    } else if (e.button === 2) {
      e.preventDefault();
      triggerRightClickDeploy();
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
      triggerMiddleClickToggle();
      return;
    }
    if (e.button === 2) {
      if (!deployControlsRef.current) return;
      e.preventDefault();
      triggerRightClickDeploy();
      return;
    }
    if (!manualControlRef.current || e.button !== 0) return;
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
    const pt = clientToWorldPoint(e.clientX, e.clientY, false);
    if (pt) {
      lastAimRef.current = { x: pt.x, y: pt.y, valid: true };
    }
    isFiringRef.current = true;
    if (lastAimRef.current.valid) {
      onAimChangeRef.current?.(lastAimRef.current.x, lastAimRef.current.y, true, true);
    }
  };

  return {
    manualControlRef,
    handleContextMenu,
    handleCanvasMouseDown,
    handleCanvasAuxClick,
    handleCanvasLostPointerCapture,
    handleCanvasPointerDown,
  };
}
