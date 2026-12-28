// src/components/common/FloatingWindow.tsx
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { GripVertical, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

export type FloatingWindowAnchor = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';

export interface FloatingWindowProps {
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  accentColor?: string;
  isOpen: boolean;
  onClose: () => void;
  defaultAnchor?: FloatingWindowAnchor;
  defaultOffset?: { x: number; y: number };
  boundsRef: React.RefObject<HTMLElement | null>;
  zIndex?: number;
  onFocus?: () => void;
  widthClass?: string;
  maxHeightClass?: string;
  portalToBody?: boolean;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

const PAD = 8;
const MIN_HEADER_VISIBLE = 44;

export const FloatingWindow: React.FC<FloatingWindowProps> = ({
  title,
  subtitle,
  badge,
  accentColor = '#38bdf8',
  isOpen,
  onClose,
  defaultAnchor = 'top-right',
  defaultOffset = { x: 16, y: 16 },
  boundsRef,
  zIndex = 30,
  onFocus,
  widthClass = 'w-80',
  maxHeightClass = 'max-h-[calc(100%-32px)]',
  portalToBody = false,
  footer,
  children,
}) => {
  const winRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const hasDraggedRef = useRef<boolean>(false);
  const dragStateRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const resolveBounds = useCallback((): HTMLElement | null => {
    if (boundsRef.current) return boundsRef.current;
    if (!portalToBody && winRef.current?.offsetParent instanceof HTMLElement) {
      return winRef.current.offsetParent;
    }
    return null;
  }, [boundsRef, portalToBody]);

  const clampPosition = useCallback(
    (x: number, y: number): { x: number; y: number } => {
      const bounds = resolveBounds();
      const win = winRef.current;
      if (!bounds || !win || bounds.clientWidth <= 0 || win.offsetWidth <= 0) {
        return { x: Math.max(PAD, x), y: Math.max(PAD, y) };
      }

      const bw = bounds.clientWidth;
      const bh = bounds.clientHeight;
      const ww = win.offsetWidth;
      const maxX = Math.max(PAD, bw - ww - PAD);
      const maxY = Math.max(PAD, bh - MIN_HEADER_VISIBLE - PAD);

      return {
        x: Math.round(Math.max(PAD, Math.min(maxX, x))),
        y: Math.round(Math.max(PAD, Math.min(maxY, y))),
      };
    },
    [resolveBounds]
  );

  const computeAnchoredPosition = useCallback((): { x: number; y: number } | null => {
    const bounds = resolveBounds();
    const win = winRef.current;
    if (!bounds || !win || bounds.clientWidth <= 0 || win.offsetWidth <= 0) {
      return null;
    }

    const bw = bounds.clientWidth;
    const bh = bounds.clientHeight;
    const ww = win.offsetWidth;
    const wh = win.offsetHeight;

    let x = defaultOffset.x;
    let y = defaultOffset.y;

    if (defaultAnchor === 'top-right' || defaultAnchor === 'bottom-right') {
      x = bw - ww - defaultOffset.x;
    }
    if (defaultAnchor === 'bottom-left' || defaultAnchor === 'bottom-right') {
      y = bh - wh - defaultOffset.y;
    }

    return clampPosition(x, y);
  }, [resolveBounds, clampPosition, defaultAnchor, defaultOffset.x, defaultOffset.y]);

  // Compute initial anchored position synchronously before first paint (never reveal at fallback 0,0)
  useLayoutEffect(() => {
    if (!isOpen) return;
    setPos((prev) => {
      const next =
        !hasDraggedRef.current || prev === null
          ? computeAnchoredPosition()
          : clampPosition(prev.x, prev.y);
      if (!next) return prev;
      if (prev && prev.x === next.x && prev.y === next.y) return prev;
      return next;
    });
  }, [isOpen, widthClass, maxHeightClass, clampPosition, computeAnchoredPosition]);

  // Keep inside viewport bounds when workspace OR window dimensions change
  useEffect(() => {
    if (!isOpen) return;
    const bounds = resolveBounds();
    const win = winRef.current;
    if (!bounds) return;

    const syncPos = () => {
      setPos((prev) => {
        const next =
          !prev || !hasDraggedRef.current
            ? computeAnchoredPosition()
            : clampPosition(prev.x, prev.y);
        if (!next) return prev;
        if (prev && prev.x === next.x && prev.y === next.y) return prev;
        return next;
      });
    };

    syncPos();
    const ro = new ResizeObserver(syncPos);
    ro.observe(bounds);
    if (win) ro.observe(win);
    return () => ro.disconnect();
  }, [resolveBounds, isOpen, clampPosition, computeAnchoredPosition]);

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement | null)?.closest('button, input, select, textarea, a, label')) {
      return;
    }
    e.stopPropagation();
    onFocus?.();

    const current = pos ?? computeAnchoredPosition() ?? { x: defaultOffset.x, y: defaultOffset.y };
    hasDraggedRef.current = true;
    dragStateRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: current.x,
      originY: current.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleHeaderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const dx = e.clientX - st.startClientX;
    const dy = e.clientY - st.startClientY;
    setPos(clampPosition(st.originX + dx, st.originY + dy));
  };

  const handleHeaderPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  if (!isOpen) return null;

  const windowNode = (
    <div
      ref={winRef}
      style={{
        left: pos ? `${pos.x}px` : undefined,
        top: pos ? `${pos.y}px` : undefined,
        zIndex,
        visibility: pos ? 'visible' : 'hidden',
        contain: 'layout paint style',
      }}
      onMouseDown={(e) => {
        e.stopPropagation();
        onFocus?.();
      }}
      onWheel={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
      className={cn(
        'pointer-events-auto flex flex-col p-[12px] shadow-[0_24px_64px_rgba(0,0,0,0.88)] text-[var(--spa-text-primary)] select-none',
        portalToBody ? 'fixed' : 'absolute',
        widthClass,
        maxHeightClass
      )}
    >
      <div className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden spa-surface-bulkhead-fill">
        {/* Draggable Header Bar */}
        <div
          onPointerDown={handleHeaderPointerDown}
          onPointerMove={handleHeaderPointerMove}
          onPointerUp={handleHeaderPointerUp}
          onPointerCancel={handleHeaderPointerUp}
          className="shrink-0 px-3 py-2 bg-[rgba(8,12,22,0.96)] border-b border-[var(--spa-border-dim)] flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing"
          style={{ borderTop: `2px solid ${accentColor}` }}
          title="Drag to move window"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <GripVertical
              className="size-3.5 text-[var(--spa-text-muted)] shrink-0"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <h3 className="font-display text-sm font-bold uppercase tracking-[0.09em] text-[var(--spa-text-primary)] leading-none truncate">
                  {title}
                </h3>
                {badge}
              </div>
              {subtitle && (
                <p className="text-[10px] font-mono text-[var(--spa-text-secondary)] mt-0.5 truncate">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={`Close ${title}`}
                  className="size-6 spa-icon-bezel-btn spa-icon-bezel-hover-danger text-[var(--spa-text-secondary)] hover:text-[#ff9bb0] cursor-pointer shrink-0"
                />
              }
            >
              <X className="size-3" />
            </TooltipTrigger>
            <TooltipContent side="left" className="font-mono text-[10px]">
              Close {title}
            </TooltipContent>
          </Tooltip>
        </div>

        {/* Scrollable Body (native overflow-y-auto preserves accurate offsetHeight for anchored auto-sizing) */}
        <div className="flex-1 min-h-0 overflow-y-auto menu-scroll">{children}</div>

        {/* Optional Pinned Footer */}
        {footer && (
          <div className="shrink-0 px-3.5 py-2.5 border-t border-[var(--spa-border-dim)] bg-[rgba(8,12,22,0.96)]">
            {footer}
          </div>
        )}
      </div>

      {/* 9-slice armored metal bezel overlay */}
      <span aria-hidden="true" className="spa-bezel-chrome spa-bezel-chrome-sm" />
    </div>
  );

  if (portalToBody && typeof document !== 'undefined') {
    return createPortal(windowNode, document.body);
  }
  return windowNode;
};
