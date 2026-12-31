// src/components/ui/tactical/TacticalSelectableTile.tsx
// Skinned selectable tile primitive backed by compact panel_inlet.webp chrome.
// Zero flat CSS borders or rectangular focus rings; uses brightness/drop-shadow feedback.
import React from 'react';
import { cn } from '@/lib/utils';
import { SkinChrome, type SkinChromeTone } from './SkinChrome';

export type TacticalTileAccent = Exclude<SkinChromeTone, never>;

export interface TacticalSelectableTileProps
  extends Omit<React.HTMLAttributes<HTMLElement>, 'onClick'> {
  selected?: boolean;
  accent?: TacticalTileAccent;
  /** Optional custom accent color (e.g. faction hex color) for a subtle inner selected wash. */
  customAccentColor?: string;
  /** Use 'div' (with role="button" + keyboard Enter/Space) when children contain nested buttons. */
  as?: 'button' | 'div';
  disabled?: boolean;
  onClick?: React.MouseEventHandler<HTMLElement>;
  /** Classes applied directly to the inner dark well container. */
  contentClassName?: string;
  children: React.ReactNode;
}

const SELECTED_WELL_TINT: Record<TacticalTileAccent, string> = {
  none: 'bg-[var(--spa-cyan-dim)]',
  cyan: 'bg-[var(--spa-cyan-dim)]',
  amber: 'bg-[var(--spa-amber-dim)]',
  emerald: 'bg-[var(--spa-emerald-dim)]',
  magenta: 'bg-[var(--spa-magenta-dim)]',
  danger: 'bg-[var(--spa-danger-dim)]',
};

export const TacticalSelectableTile: React.FC<TacticalSelectableTileProps> = ({
  selected = false,
  accent = 'cyan',
  customAccentColor,
  as = 'button',
  disabled = false,
  onClick,
  onKeyDown,
  className,
  contentClassName,
  children,
  role,
  tabIndex,
  ...rest
}) => {
  const wellStyle: React.CSSProperties | undefined =
    selected && customAccentColor
      ? {
          backgroundColor: `${customAccentColor}1f`,
          boxShadow: `inset 0 0 16px ${customAccentColor}26`,
        }
      : undefined;

  const outerClass = cn(
    'spa-selectable-tile group relative flex flex-col p-[5px] bg-transparent border-0 outline-none text-left spa-snap',
    disabled ? 'opacity-50 pointer-events-none cursor-default' : 'cursor-pointer',
    className
  );

  const innerContent = (
    <>
      <div
        style={wellStyle}
        className={cn(
          'relative z-10 flex-1 min-h-0 w-full h-full spa-surface-well-fill overflow-hidden',
          selected && !customAccentColor && SELECTED_WELL_TINT[accent],
          contentClassName
        )}
      >
        {children}
      </div>
      <SkinChrome
        slot="panel-inlet"
        tone={selected ? accent : 'none'}
        className="spa-selectable-tile-chrome z-20"
      />
    </>
  );

  if (as === 'div') {
    return (
      <div
        role={role ?? 'button'}
        tabIndex={disabled ? -1 : (tabIndex ?? 0)}
        aria-disabled={disabled || undefined}
        data-selected={selected ? 'true' : undefined}
        data-accent={accent}
        onClick={(e) => {
          if (disabled) return;
          onClick?.(e);
        }}
        onKeyDown={(e) => {
          onKeyDown?.(e);
          if (disabled || e.defaultPrevented) return;
          if (e.target !== e.currentTarget) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick?.(e as unknown as React.MouseEvent<HTMLElement>);
          }
        }}
        className={outerClass}
        {...rest}
      >
        {innerContent}
      </div>
    );
  }

  return (
    <button
      type="button"
      role={role}
      tabIndex={tabIndex}
      disabled={disabled}
      data-selected={selected ? 'true' : undefined}
      data-accent={accent}
      onClick={onClick}
      onKeyDown={onKeyDown}
      className={outerClass}
      {...rest}
    >
      {innerContent}
    </button>
  );
};
