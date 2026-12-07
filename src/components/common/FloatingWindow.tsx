// src/components/common/FloatingWindow.tsx
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { GripVertical, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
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

  const clampPosition = useCallback(
    (x: number, y: number): { x: number; y: number } => {
      const bounds = boundsRef.current;
      const win = winRef.current;
      if (!bounds || !win) return { x: Math.max(PAD, x), y: Math.max(PAD, y) };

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
    [boundsRef]
  );

  const computeAnchoredPosition = useCallback((): { x: number; y: number } => {
    const bounds = boundsRef.current;
    const win = winRef.current;
    if (!bounds || !win) return { x: defaultOffset.x, y: defaultOffset.y };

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
  }, [boundsRef, clampPosition, defaultAnchor, defaultOffset.x, defaultOffset.y]);

  // Compute initial anchored position when first opened (or before user drags)
  useLayoutEffect(() => {
    if (!isOpen) return;
    if (!hasDraggedRef.current || pos === null) {
      setPos(computeAnchoredPosition());
    } else {
      setPos((prev) => (prev ? clampPosition(prev.x, prev.y) : computeAnchoredPosition()));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Keep inside viewport bounds when workspace resizes
  useEffect(() => {
    const bounds = boundsRef.current;
    if (!bounds || !isOpen) return;

    const ro = new ResizeObserver(() => {
      setPos((prev) => {
        if (!prev || !hasDraggedRef.current) return computeAnchoredPosition();
        return clampPosition(prev.x, prev.y);
      });
    });
    ro.observe(bounds);
    return () => ro.disconnect();
  }, [boundsRef, isOpen, clampPosition, computeAnchoredPosition]);

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement | null)?.closest('button, input, select, textarea, a, label')) {
      return;
    }
    e.stopPropagation();
    onFocus?.();

    const current = pos ?? computeAnchoredPosition();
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

  return (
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
        'absolute flex flex-col rounded-none bg-[#070c18] border border-white/15 shadow-lg text-slate-200 overflow-hidden select-none',
        widthClass,
        maxHeightClass
      )}
    >
      {/* Draggable Header Bar */}
      <div
        onPointerDown={handleHeaderPointerDown}
        onPointerMove={handleHeaderPointerMove}
        onPointerUp={handleHeaderPointerUp}
        onPointerCancel={handleHeaderPointerUp}
        className="shrink-0 px-3 py-2 bg-[#040814] border-b border-white/[0.08] flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing"
        style={{ borderTop: `2px solid ${accentColor}` }}
        title="Drag to move window"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <GripVertical className="size-3.5 text-slate-500 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <h3 className="font-display text-sm font-bold uppercase tracking-[0.09em] text-white leading-none truncate">
                {title}
              </h3>
              {badge}
            </div>
            {subtitle && (
              <p className="text-[10px] font-mono text-slate-400 mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
        </div>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="icon-xs"
                onClick={onClose}
                aria-label={`Close ${title}`}
                className="bg-white/[0.04] hover:bg-rose-500/25 border-white/12 hover:border-rose-400/45 text-slate-300 hover:text-rose-200 cursor-pointer shrink-0"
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
        <div className="shrink-0 px-3.5 py-2.5 border-t border-white/[0.08] bg-[#040814]">
          {footer}
        </div>
      )}
    </div>
  );
};
