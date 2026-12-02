// src/components/common/GlassSelect.tsx
// Modern, compact, portal-mounted frosted-glass dropdown that replaces jarring OS <select> popups.
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface GlassSelectOption {
  value: string;
  label: string;
  sublabel?: string;
  badge?: string;
  badgeColor?: string;
  dotColor?: string;
  meta?: string;
  disabled?: boolean;
}

export interface GlassSelectProps {
  value: string;
  options: GlassSelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  emptyText?: string;
  disabled?: boolean;
  accent?: 'amber' | 'cyan' | 'sky' | 'emerald';
  size?: 'xs' | 'sm';
  className?: string;
  menuClassName?: string;
  title?: string;
  align?: 'left' | 'right';
}

const ACCENT_MAP = {
  amber: {
    openBorder: 'border-amber-400/55 shadow-[0_0_0_1px_rgba(251,191,36,0.22)]',
    hoverBorder: 'hover:border-amber-400/35',
    selectedRow: 'bg-amber-500/14 text-amber-200',
    checkColor: 'text-amber-300',
    hairline: 'from-amber-400/50 via-orange-300/20 to-transparent',
  },
  cyan: {
    openBorder: 'border-cyan-400/55 shadow-[0_0_0_1px_rgba(34,211,238,0.22)]',
    hoverBorder: 'hover:border-cyan-400/35',
    selectedRow: 'bg-cyan-500/14 text-cyan-200',
    checkColor: 'text-cyan-300',
    hairline: 'from-cyan-400/50 via-sky-300/20 to-transparent',
  },
  sky: {
    openBorder: 'border-sky-400/55 shadow-[0_0_0_1px_rgba(56,189,248,0.22)]',
    hoverBorder: 'hover:border-sky-400/35',
    selectedRow: 'bg-sky-500/14 text-sky-200',
    checkColor: 'text-sky-300',
    hairline: 'from-sky-400/50 via-indigo-300/20 to-transparent',
  },
  emerald: {
    openBorder: 'border-emerald-400/55 shadow-[0_0_0_1px_rgba(52,211,153,0.22)]',
    hoverBorder: 'hover:border-emerald-400/35',
    selectedRow: 'bg-emerald-500/14 text-emerald-200',
    checkColor: 'text-emerald-300',
    hairline: 'from-emerald-400/50 via-teal-300/20 to-transparent',
  },
};

interface PopoverCoords {
  top?: number;
  bottom?: number;
  left: number;
  minWidth: number;
  maxWidth: number;
  maxHeight: number;
}

export const GlassSelect: React.FC<GlassSelectProps> = ({
  value,
  options,
  onChange,
  placeholder = 'Select...',
  emptyText = 'No options',
  disabled = false,
  accent = 'amber',
  size = 'sm',
  className = '',
  menuClassName = '',
  title,
  align = 'left',
}) => {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [coords, setCoords] = useState<PopoverCoords | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;
  const styles = ACCENT_MAP[accent];

  const computeCoords = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const margin = 8;
    const spaceBelow = window.innerHeight - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const flipUp = spaceBelow < 168 && spaceAbove > spaceBelow;

    const minWidth = Math.min(Math.max(rect.width, 164), window.innerWidth - margin * 2);
    const maxWidth = Math.min(Math.max(rect.width + 72, 260), window.innerWidth - margin * 2);

    let left = align === 'right' ? rect.right - minWidth : rect.left;
    if (left + minWidth > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - margin - minWidth);
    }
    if (left < margin) left = margin;

    const maxHeight = Math.max(96, Math.min(224, flipUp ? spaceAbove - 4 : spaceBelow - 4));

    setCoords({
      top: flipUp ? undefined : rect.bottom + 4,
      bottom: flipUp ? window.innerHeight - rect.top + 4 : undefined,
      left,
      minWidth,
      maxWidth,
      maxHeight,
    });
  }, [align]);

  useLayoutEffect(() => {
    if (!open) return;
    computeCoords();
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : options.findIndex((o) => !o.disabled));
  }, [open, computeCoords, selectedIndex, options]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (options.length === 0) return;

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const dir = e.key === 'ArrowDown' ? 1 : -1;
        setActiveIndex((prev) => {
          let next = prev;
          for (let i = 0; i < options.length; i++) {
            next = (next + dir + options.length) % options.length;
            if (!options[next].disabled) return next;
          }
          return prev;
        });
      } else if (e.key === 'Enter' || e.key === ' ') {
        if (activeIndex >= 0 && options[activeIndex] && !options[activeIndex].disabled) {
          e.preventDefault();
          onChange(options[activeIndex].value);
          setOpen(false);
          triggerRef.current?.focus();
        }
      }
    };

    const handleScrollOrResize = (e: Event) => {
      if (e.type === 'scroll' && menuRef.current && menuRef.current.contains(e.target as Node)) {
        return;
      }
      setOpen(false);
    };

    document.addEventListener('mousedown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [open, options, activeIndex, onChange]);

  const sizeClasses =
    size === 'xs'
      ? 'h-6 px-2 text-[10px] rounded-md gap-1.5'
      : 'h-7 px-2.5 text-[11px] rounded-lg gap-2';

  return (
    <div className={`relative inline-flex min-w-0 ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        title={title ?? selected?.label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between border transition-all font-medium ${sizeClasses} ${
          disabled
            ? 'bg-[#040814]/55 border-white/[0.06] text-slate-500 cursor-not-allowed'
            : open
            ? `bg-[#060b18] text-slate-100 ${styles.openBorder} cursor-pointer`
            : `bg-[#050914]/90 border-white/[0.11] text-slate-200 ${styles.hoverBorder} hover:bg-[#080f20] cursor-pointer`
        }`}
      >
        <span className="flex items-center gap-1.5 min-w-0 flex-1 text-left">
          {selected?.dotColor && (
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{
                backgroundColor: selected.dotColor,
                boxShadow: `0 0 6px ${selected.dotColor}80`,
              }}
            />
          )}
          <span className="truncate font-mono">
            {selected ? selected.label : placeholder}
          </span>
        </span>

        <span className="flex items-center gap-1.5 shrink-0">
          {selected?.badge && (
            <span
              className="px-1.5 py-0.25 rounded bg-white/[0.05] border border-white/[0.08] text-[9px] font-mono font-bold uppercase leading-tight"
              style={selected.badgeColor ? { color: selected.badgeColor } : undefined}
            >
              {selected.badge}
            </span>
          )}
          <svg
            className={`w-3 h-3 text-slate-400 transition-transform duration-150 ${
              open ? 'rotate-180 text-slate-200' : ''
            }`}
            viewBox="0 0 12 12"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            aria-hidden="true"
          >
            <path d="M3 4.5L6 7.5L9 4.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: coords.top,
              bottom: coords.bottom,
              left: coords.left,
              minWidth: coords.minWidth,
              maxWidth: coords.maxWidth,
              zIndex: 9999,
            }}
            className={`ui-interactive relative overflow-hidden rounded-xl bg-[#080d1a]/96 backdrop-blur-xl border border-white/[0.13] shadow-[0_18px_42px_rgba(0,0,0,0.82)] animate-popover-in select-none ${menuClassName}`}
          >
            <div
              className={`pointer-events-none absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r ${styles.hairline}`}
            />
            <div
              style={{ maxHeight: coords.maxHeight }}
              className="overflow-y-auto casino-scroll casino-scroll-panel p-1 flex flex-col gap-0.5"
            >
              {options.length === 0 ? (
                <div className="px-2.5 py-2 text-[11px] font-mono text-slate-500 text-center">
                  {emptyText}
                </div>
              ) : (
                options.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={opt.disabled}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        if (opt.disabled) return;
                        onChange(opt.value);
                        setOpen(false);
                        triggerRef.current?.focus();
                      }}
                      className={`w-full px-2 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 transition-colors ${
                        opt.disabled
                          ? 'opacity-40 cursor-not-allowed text-slate-500'
                          : isSelected
                          ? `${styles.selectedRow} cursor-pointer`
                          : isActive
                          ? 'bg-white/[0.07] text-slate-100 cursor-pointer'
                          : 'text-slate-200 hover:bg-white/[0.06] cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        {opt.dotColor && (
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: opt.dotColor }}
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-mono font-medium truncate leading-tight">
                            {opt.label}
                          </div>
                          {opt.sublabel && (
                            <div className="text-[9px] text-slate-400 truncate leading-tight mt-0.5">
                              {opt.sublabel}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {opt.meta && (
                          <span className="text-[9px] font-mono text-slate-500">{opt.meta}</span>
                        )}
                        {opt.badge && (
                          <span
                            className="px-1.5 py-0.25 rounded bg-[#040814]/90 border border-white/[0.08] text-[9px] font-mono font-bold uppercase leading-tight"
                            style={opt.badgeColor ? { color: opt.badgeColor } : undefined}
                          >
                            {opt.badge}
                          </span>
                        )}
                        {isSelected && (
                          <svg
                            className={`w-3 h-3 shrink-0 ${styles.checkColor}`}
                            viewBox="0 0 12 12"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            aria-hidden="true"
                          >
                            <path
                              d="M2.5 6.3L4.9 8.7L9.5 3.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
