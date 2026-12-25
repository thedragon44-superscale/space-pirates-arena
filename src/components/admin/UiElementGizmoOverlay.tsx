// src/components/admin/UiElementGizmoOverlay.tsx
// Shell-level Pick Mode highlight overlay + Desktop-window-style 8-handle transform gizmo
// portaled to document.body at z-[115] (above Base UI Dialogs at z-[100], below Live UI Editor at z-[120]).
// Auto-suspends during active 60Hz matches (hideNavCount > 0) so zero window listeners run in combat.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { GripHorizontal } from 'lucide-react';
import { useShellStore } from '../../config/shellStore';
import {
  type UiElementOverride,
  useUiKitStore,
} from '../../services/uiKitService';
import { isHouseAdminRole, type PlayerSession } from '../../services/walletService';

export interface UiElementGizmoOverlayProps {
  player: PlayerSession;
}

type HandleMode = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se' | 'move';

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface DragState {
  mode: HandleMode;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startWidth: number;
  startHeight: number;
  startOffsetX: number;
  startOffsetY: number;
  hadHeightPx: boolean;
  aspect: number;
}

function snapValue(val: number, fine: boolean): number {
  const step = fine ? 1 : 4;
  return Math.round(val / step) * step;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function isInsideTunerChrome(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('[data-ui-tuner-chrome="true"]'));
}

function queryElementByUiId(uiId: string): HTMLElement | null {
  if (typeof document === 'undefined' || !uiId) return null;
  const escaped =
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(uiId)
      : uiId.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return document.querySelector<HTMLElement>(`[data-ui-id="${escaped}"]`);
}

function readRect(el: HTMLElement | null): RectBox | null {
  if (!el || !el.isConnected) return null;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 && r.height <= 0) return null;
  return {
    top: r.top,
    left: r.left,
    width: r.width,
    height: r.height,
  };
}

export const UiElementGizmoOverlay: React.FC<UiElementGizmoOverlayProps> = ({ player }) => {
  const hideNavCount = useShellStore((s) => s.hideNavCount);
  const activeKit = useUiKitStore((s) => s.activeKit);
  const liveTunerOpen = useUiKitStore((s) => s.liveTunerOpen);
  const pickMode = useUiKitStore((s) => s.pickMode);
  const selectedElementId = useUiKitStore((s) => s.selectedElementId);
  const peekOriginal = useUiKitStore((s) => s.peekOriginal);
  const draftElementOverrides = useUiKitStore((s) => s.draftElementOverrides);
  const draftLayoutOverrides = useUiKitStore((s) => s.draftLayoutOverrides);
  const draftThemeTokens = useUiKitStore((s) => s.draftThemeTokens);
  const setPickMode = useUiKitStore((s) => s.setPickMode);
  const selectElement = useUiKitStore((s) => s.selectElement);
  const patchDraftElement = useUiKitStore((s) => s.patchDraftElement);

  const [hoverBox, setHoverBox] = useState<{ uiId: string; rect: RectBox } | null>(null);
  const [selectedRect, setSelectedRect] = useState<RectBox | null>(null);
  const [dragHud, setDragHud] = useState<{ x: number; y: number; text: string } | null>(null);

  const dragRef = useRef<DragState | null>(null);

  const allowed =
    __ENABLE_ADMIN_TOOLS__ && isHouseAdminRole(player.role) && hideNavCount === 0;

  // Auto-cancel Pick Mode if entering an active 60Hz match
  useEffect(() => {
    if (hideNavCount > 0 && pickMode) {
      setPickMode(false);
    }
  }, [hideNavCount, pickMode, setPickMode]);

  // 1. Capture-phase Pick Mode listeners
  useEffect(() => {
    if (!allowed || !pickMode) {
      setHoverBox(null);
      return;
    }

    const onPointerMove = (e: PointerEvent) => {
      if (isInsideTunerChrome(e.target)) {
        setHoverBox(null);
        return;
      }
      const el =
        e.target instanceof Element
          ? (e.target.closest('[data-ui-id]') as HTMLElement | null)
          : null;
      if (!el) {
        setHoverBox(null);
        return;
      }
      const uiId = el.getAttribute('data-ui-id');
      const rect = readRect(el);
      if (uiId && rect) {
        setHoverBox({ uiId, rect });
      } else {
        setHoverBox(null);
      }
    };

    const onClick = (e: MouseEvent) => {
      if (isInsideTunerChrome(e.target)) return;
      const el =
        e.target instanceof Element
          ? (e.target.closest('[data-ui-id]') as HTMLElement | null)
          : null;
      e.preventDefault();
      e.stopPropagation();
      if (el) {
        const uiId = el.getAttribute('data-ui-id');
        if (uiId) {
          selectElement(uiId);
        }
      }
      setPickMode(false);
      setHoverBox(null);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setPickMode(false);
        setHoverBox(null);
      }
    };

    window.addEventListener('pointermove', onPointerMove, true);
    window.addEventListener('click', onClick, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointermove', onPointerMove, true);
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [allowed, pickMode, selectElement, setPickMode]);

  // 2. Track selected element bounding rect live
  const refreshSelectedRect = useCallback(() => {
    if (!allowed || !liveTunerOpen || !selectedElementId || peekOriginal) {
      setSelectedRect(null);
      return;
    }
    const el = queryElementByUiId(selectedElementId);
    setSelectedRect(readRect(el));
  }, [allowed, liveTunerOpen, selectedElementId, peekOriginal]);

  useEffect(() => {
    if (!allowed || !liveTunerOpen || !selectedElementId || peekOriginal) {
      setSelectedRect(null);
      return;
    }

    refreshSelectedRect();
    const el = queryElementByUiId(selectedElementId);
    let ro: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => refreshSelectedRect());
      ro.observe(el);
    }

    const onScrollOrResize = () => refreshSelectedRect();
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    // Lightweight periodic fallback in case route view switches or layout shifts settle asynchronously
    const timer = window.setInterval(refreshSelectedRect, 250);

    return () => {
      ro?.disconnect();
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
      window.clearInterval(timer);
    };
  }, [
    allowed,
    liveTunerOpen,
    selectedElementId,
    peekOriginal,
    refreshSelectedRect,
    draftElementOverrides,
    draftLayoutOverrides,
    draftThemeTokens,
  ]);

  const startHandleDrag = (mode: HandleMode) => (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !selectedElementId) return;
    const el = queryElementByUiId(selectedElementId);
    const rect = readRect(el);
    if (!rect) return;

    e.preventDefault();
    e.stopPropagation();

    const effective =
      (draftElementOverrides ?? activeKit?.elementOverrides ?? {})[selectedElementId] ?? {};

    dragRef.current = {
      mode,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startWidth: effective.widthPx ?? Math.round(rect.width),
      startHeight:
        effective.heightPx ?? effective.minHeightPx ?? Math.round(rect.height),
      startOffsetX: effective.offsetXPx ?? 0,
      startOffsetY: effective.offsetYPx ?? 0,
      hadHeightPx: effective.heightPx !== undefined,
      aspect: rect.height > 0 ? rect.width / rect.height : 1,
    };

    e.currentTarget.setPointerCapture(e.pointerId);
    setDragHud({
      x: e.clientX,
      y: e.clientY,
      text:
        mode === 'move'
          ? `Δ ${effective.offsetXPx ?? 0}, ${effective.offsetYPx ?? 0} px`
          : `${Math.round(rect.width)} × ${Math.round(rect.height)} px`,
    });
  };

  const onHandlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId || !selectedElementId) return;

    e.preventDefault();
    e.stopPropagation();

    const fine = e.ctrlKey || e.metaKey;
    const lockAspect = e.shiftKey;
    const dx = e.clientX - st.startClientX;
    const dy = e.clientY - st.startClientY;

    if (st.mode === 'move') {
      const nextX = clamp(snapValue(st.startOffsetX + dx, fine), -400, 400);
      const nextY = clamp(snapValue(st.startOffsetY + dy, fine), -400, 400);
      patchDraftElement(selectedElementId, { offsetXPx: nextX, offsetYPx: nextY });
      setDragHud({ x: e.clientX, y: e.clientY, text: `Δ ${nextX}, ${nextY} px` });
      refreshSelectedRect();
      return;
    }

    const patch: Partial<UiElementOverride> = {};
    const touchesE = st.mode.includes('e');
    const touchesW = st.mode.includes('w');
    const touchesS = st.mode.includes('s');
    const touchesN = st.mode.includes('n');
    const isCorner = (touchesE || touchesW) && (touchesN || touchesS);

    let nextW = st.startWidth;
    let nextH = st.startHeight;

    if (touchesE) nextW = clamp(snapValue(st.startWidth + dx, fine), 40, 2400);
    if (touchesW) nextW = clamp(snapValue(st.startWidth - dx, fine), 40, 2400);
    if (touchesS) nextH = clamp(snapValue(st.startHeight + dy, fine), 24, 1600);
    if (touchesN) nextH = clamp(snapValue(st.startHeight - dy, fine), 24, 1600);

    if (isCorner && lockAspect && st.aspect > 0) {
      if (Math.abs(dx) >= Math.abs(dy)) {
        nextH = clamp(snapValue(nextW / st.aspect, fine), 24, 1600);
      } else {
        nextW = clamp(snapValue(nextH * st.aspect, fine), 40, 2400);
      }
    }

    if (touchesE || touchesW) {
      patch.widthPx = nextW;
      patch.maxWidthPx = nextW;
    }
    if (touchesS || touchesN) {
      patch.minHeightPx = nextH;
      if (st.hadHeightPx) {
        patch.heightPx = nextH;
      }
    }

    patchDraftElement(selectedElementId, patch);
    setDragHud({ x: e.clientX, y: e.clientY, text: `${nextW} × ${nextH} px` });
    refreshSelectedRect();
  };

  const onHandlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setDragHud(null);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    refreshSelectedRect();
  };

  if (!allowed || typeof document === 'undefined') return null;

  const showGizmo = liveTunerOpen && Boolean(selectedElementId) && !peekOriginal && selectedRect;

  if (!pickMode && !showGizmo) return null;

  return createPortal(
    <div
      data-ui-tuner-chrome="true"
      className="fixed inset-0 z-[115] pointer-events-none select-none"
    >
      {/* Pick Mode Banner + Hover Highlight */}
      {pickMode && (
        <>
          <div className="fixed top-2 left-1/2 -translate-x-1/2 px-3 py-1 bg-[rgba(6,7,10,0.94)] border-2 border-[var(--spa-amber)] text-[var(--spa-amber-hot)] font-mono text-[10px] font-bold uppercase tracking-[0.14em] shadow-[3px_3px_0px_#000000]">
            PICK ELEMENT MODE · Click any highlighted panel · ESC to cancel
          </div>

          {hoverBox && (
            <div
              style={{
                top: hoverBox.rect.top,
                left: hoverBox.rect.left,
                width: hoverBox.rect.width,
                height: hoverBox.rect.height,
              }}
              className="fixed border-2 border-dashed border-[var(--spa-amber)] bg-[rgba(255,176,0,0.09)]"
            >
              <div className="absolute -top-5 left-0 px-1.5 py-0.5 bg-[var(--spa-amber)] text-[#06070a] font-mono text-[9px] font-bold whitespace-nowrap shadow-[2px_2px_0px_#000000] spa-tabular">
                {hoverBox.uiId} · {Math.round(hoverBox.rect.width)}×
                {Math.round(hoverBox.rect.height)}
              </div>
            </div>
          )}
        </>
      )}

      {/* Active Window-Frame 8-Handle Transform Gizmo */}
      {showGizmo && selectedRect && selectedElementId && (
        <div
          style={{
            top: selectedRect.top,
            left: selectedRect.left,
            width: selectedRect.width,
            height: selectedRect.height,
          }}
          className="fixed border border-[var(--spa-amber)] shadow-[0_0_0_1px_rgba(0,0,0,0.85)] pointer-events-none"
        >
          {/* Floating ID Tag */}
          <div className="absolute -top-5 left-0 px-1.5 py-0.5 bg-[#06070a] border border-[var(--spa-amber)] text-[var(--spa-amber-hot)] font-mono text-[9px] font-bold whitespace-nowrap spa-tabular">
            {selectedElementId} · {Math.round(selectedRect.width)}×
            {Math.round(selectedRect.height)}
          </div>

          {/* Top Center Offset Move Grip */}
          <div
            onPointerDown={startHandleDrag('move')}
            onPointerMove={onHandlePointerMove}
            onPointerUp={onHandlePointerUp}
            onPointerCancel={onHandlePointerUp}
            title="Drag to nudge X/Y offset (Ctrl for 1px precision)"
            className="pointer-events-auto absolute -top-3 left-1/2 -translate-x-1/2 h-4 px-2 bg-[var(--spa-amber)] text-[#06070a] border border-black flex items-center justify-center cursor-grab active:cursor-grabbing shadow-[2px_2px_0px_#000000]"
          >
            <GripHorizontal className="size-3" />
          </div>

          {/* 4 Edge Hit Strips (8px thick) */}
          <div
            onPointerDown={startHandleDrag('n')}
            onPointerMove={onHandlePointerMove}
            onPointerUp={onHandlePointerUp}
            onPointerCancel={onHandlePointerUp}
            className="pointer-events-auto absolute -top-1 left-2 right-2 h-2 cursor-ns-resize"
          />
          <div
            onPointerDown={startHandleDrag('s')}
            onPointerMove={onHandlePointerMove}
            onPointerUp={onHandlePointerUp}
            onPointerCancel={onHandlePointerUp}
            className="pointer-events-auto absolute -bottom-1 left-2 right-2 h-2 cursor-ns-resize"
          />
          <div
            onPointerDown={startHandleDrag('e')}
            onPointerMove={onHandlePointerMove}
            onPointerUp={onHandlePointerUp}
            onPointerCancel={onHandlePointerUp}
            className="pointer-events-auto absolute top-2 bottom-2 -right-1 w-2 cursor-ew-resize"
          />
          <div
            onPointerDown={startHandleDrag('w')}
            onPointerMove={onHandlePointerMove}
            onPointerUp={onHandlePointerUp}
            onPointerCancel={onHandlePointerUp}
            className="pointer-events-auto absolute top-2 bottom-2 -left-1 w-2 cursor-ew-resize"
          />

          {/* 4 Corner Handles (8px amber squares) */}
          <div
            onPointerDown={startHandleDrag('nw')}
            onPointerMove={onHandlePointerMove}
            onPointerUp={onHandlePointerUp}
            onPointerCancel={onHandlePointerUp}
            className="pointer-events-auto absolute -top-1 -left-1 size-2 bg-[var(--spa-amber)] border border-black cursor-nwse-resize"
          />
          <div
            onPointerDown={startHandleDrag('ne')}
            onPointerMove={onHandlePointerMove}
            onPointerUp={onHandlePointerUp}
            onPointerCancel={onHandlePointerUp}
            className="pointer-events-auto absolute -top-1 -right-1 size-2 bg-[var(--spa-amber)] border border-black cursor-nesw-resize"
          />
          <div
            onPointerDown={startHandleDrag('sw')}
            onPointerMove={onHandlePointerMove}
            onPointerUp={onHandlePointerUp}
            onPointerCancel={onHandlePointerUp}
            className="pointer-events-auto absolute -bottom-1 -left-1 size-2 bg-[var(--spa-amber)] border border-black cursor-nesw-resize"
          />
          <div
            onPointerDown={startHandleDrag('se')}
            onPointerMove={onHandlePointerMove}
            onPointerUp={onHandlePointerUp}
            onPointerCancel={onHandlePointerUp}
            className="pointer-events-auto absolute -bottom-1 -right-1 size-2 bg-[var(--spa-amber)] border border-black cursor-nwse-resize"
          />
        </div>
      )}

      {/* Live Drag Readout Pill */}
      {dragHud && (
        <div
          style={{
            top: Math.max(8, dragHud.y - 34),
            left: Math.min(window.innerWidth - 150, dragHud.x + 14),
          }}
          className="fixed px-2 py-0.5 bg-[#06070a] border border-[var(--spa-amber)] text-[var(--spa-amber-hot)] font-mono text-[10px] font-bold whitespace-nowrap shadow-[2px_2px_0px_#000000] spa-tabular"
        >
          {dragHud.text}
        </div>
      )}
    </div>,
    document.body
  );
};
