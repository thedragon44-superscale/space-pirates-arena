// src/components/common/FloatingWindow.tsx
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronUp, GripVertical, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { SkinChrome } from '@/components/ui/tactical/SkinChrome';

export type FloatingWindowAnchor = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';

export interface FloatingWindowProps {
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  headerActions?: React.ReactNode;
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
  collapsible?: boolean;
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  resizable?: boolean;
  minWidth?: number;
  minHeight?: number;
  maxWidth?: number;
  maxHeight?: number;
  position?: { x: number; y: number } | null;
  onPositionChange?: (pos: { x: number; y: number }) => void;
  size?: { width: number; height: number } | null;
  onSizeChange?: (size: { width: number; height: number }) => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

const PAD = 8;
const MIN_HEADER_VISIBLE = 44;

export const FloatingWindow: React.FC<FloatingWindowProps> = ({
  title,
  subtitle,
  badge,
  headerActions,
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
  collapsible = false,
  collapsed: controlledCollapsed,
  onCollapsedChange,
  resizable = false,
  minWidth = 320,
  minHeight = 220,
  maxWidth = 960,
  maxHeight = 820,
  position: controlledPos,
  onPositionChange,
  size: controlledSize,
  onSizeChange,
  footer,
  children,
}) => {
  const winRef = useRef<HTMLDivElement | null>(null);
  const [internalPos, setInternalPos] = useState<{ x: number; y: number } | null>(
    controlledPos ?? null
  );
  const [internalSize, setInternalSize] = useState<{ width: number; height: number } | null>(
    controlledSize ?? null
  );
  const [internalCollapsed, setInternalCollapsed] = useState<boolean>(false);

  const isCollapsed = controlledCollapsed ?? internalCollapsed;
  const pos = controlledPos !== undefined ? controlledPos : internalPos;
  const size = controlledSize !== undefined ? controlledSize : internalSize;

  const setPos = useCallback(
    (updater: (prev: { x: number; y: number } | null) => { x: number; y: number } | null) => {
      if (controlledPos !== undefined) {
        const next = updater(controlledPos);
        if (next && (!controlledPos || controlledPos.x !== next.x || controlledPos.y !== next.y)) {
          onPositionChange?.(next);
        }
      } else {
        setInternalPos((prev) => {
          const next = updater(prev);
          if (next && (!prev || prev.x !== next.x || prev.y !== next.y)) {
            onPositionChange?.(next);
          }
          return next;
        });
      }
    },
    [controlledPos, onPositionChange]
  );

  const setSize = useCallback(
    (next: { width: number; height: number }) => {
      if (controlledSize === undefined) {
        setInternalSize(next);
      }
      onSizeChange?.(next);
    },
    [controlledSize, onSizeChange]
  );

  const toggleCollapsed = () => {
    const next = !isCollapsed;
    if (controlledCollapsed === undefined) {
      setInternalCollapsed(next);
    }
    onCollapsedChange?.(next);
  };

  const hasDraggedRef = useRef<boolean>(Boolean(controlledPos));
  const dragStateRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const resizeStateRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originW: number;
    originH: number;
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
    setPos(() => clampPosition(st.originX + dx, st.originY + dy));
  };

  const handleHeaderPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !resizable) return;
    e.stopPropagation();
    onFocus?.();
    const win = winRef.current;
    const originW = size?.width ?? win?.offsetWidth ?? minWidth;
    const originH = size?.height ?? win?.offsetHeight ?? minHeight;
    hasDraggedRef.current = true;
    resizeStateRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originW,
      originH,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleResizePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = resizeStateRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const bounds = resolveBounds();
    const bw = bounds ? Math.max(minWidth, bounds.clientWidth - PAD * 2) : maxWidth;
    const bh = bounds ? Math.max(minHeight, bounds.clientHeight - PAD * 2) : maxHeight;
    const nextW = Math.round(
      Math.max(minWidth, Math.min(Math.min(maxWidth, bw), st.originW + (e.clientX - st.startClientX)))
    );
    const nextH = Math.round(
      Math.max(minHeight, Math.min(Math.min(maxHeight, bh), st.originH + (e.clientY - st.startClientY)))
    );
    setSize({ width: nextW, height: nextH });
  };

  const handleResizePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = resizeStateRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    resizeStateRef.current = null;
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
        width: size ? `${size.width}px` : undefined,
        height: size && !isCollapsed ? `${size.height}px` : undefined,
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
        !size && widthClass,
        !size && !isCollapsed && maxHeightClass
      )}
    >
      <div className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden spa-surface-bulkhead-fill">
        {/* Draggable Header Bar */}
        <div
          onPointerDown={handleHeaderPointerDown}
          onPointerMove={handleHeaderPointerMove}
          onPointerUp={handleHeaderPointerUp}
          onPointerCancel={handleHeaderPointerUp}
          className={cn(
            'relative isolate shrink-0 px-3 py-2 bg-[rgba(8,12,22,0.96)] flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing overflow-hidden',
            !isCollapsed && 'border-b border-[var(--spa-border-dim)]'
          )}
          style={{ borderTop: `2px solid ${accentColor}` }}
          title="Drag to move window"
        >
          <SkinChrome slot="section-header" size="sm" underlay />
          <div className="relative z-10 flex items-center gap-1.5 min-w-0">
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
              {subtitle && !isCollapsed && (
                <p className="text-[10px] font-mono text-[var(--spa-text-secondary)] mt-0.5 truncate">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="relative z-10 flex items-center gap-1 shrink-0">
            {headerActions}

            {collapsible && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      onClick={toggleCollapsed}
                      aria-label={isCollapsed ? `Expand ${title}` : `Collapse ${title}`}
                      className="size-6 spa-icon-bezel-btn text-[var(--spa-text-secondary)] hover:text-[var(--spa-cyan)] cursor-pointer shrink-0"
                    />
                  }
                >
                  {isCollapsed ? (
                    <ChevronDown className="size-3.5" />
                  ) : (
                    <ChevronUp className="size-3.5" />
                  )}
                </TooltipTrigger>
                <TooltipContent side="bottom" className="font-mono text-[10px]">
                  {isCollapsed ? 'Expand window' : 'Collapse to title bar'}
                </TooltipContent>
              </Tooltip>
            )}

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
        </div>

        {/* Scrollable Body (hidden when collapsed) */}
        {!isCollapsed && (
          <div className="flex-1 min-h-0 overflow-y-auto menu-scroll">{children}</div>
        )}

        {/* Optional Pinned Footer (hidden when collapsed) */}
        {!isCollapsed && footer && (
          <div className="shrink-0 px-3 py-2 border-t border-[var(--spa-border-dim)] bg-[rgba(8,12,22,0.96)]">
            {footer}
          </div>
        )}

        {/* Bottom-Right Resize Grip */}
        {resizable && !isCollapsed && (
          <div
            onPointerDown={handleResizePointerDown}
            onPointerMove={handleResizePointerMove}
            onPointerUp={handleResizePointerUp}
            onPointerCancel={handleResizePointerUp}
            title="Drag to resize"
            aria-label="Resize window"
            className="absolute right-0 bottom-0 z-20 size-4 cursor-nwse-resize flex items-end justify-end p-0.5 text-[var(--spa-text-muted)] hover:text-[var(--spa-cyan)]"
          >
            <svg viewBox="0 0 10 10" className="size-2.5" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M2 9 L9 2 M6 9 L9 6" />
            </svg>
          </div>
        )}
      </div>

      {/* 9-slice armored floating window frame overlay */}
      <SkinChrome slot="floating-window" className="z-20" />
    </div>
  );

  if (portalToBody && typeof document !== 'undefined') {
    return createPortal(windowNode, document.body);
  }
  return windowNode;
};
