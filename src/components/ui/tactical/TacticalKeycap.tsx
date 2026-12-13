// src/components/ui/tactical/TacticalKeycap.tsx
import React from 'react';
import { cn } from '@/lib/utils';

export interface TacticalKeycapProps extends React.HTMLAttributes<HTMLSpanElement> {
  hotkey: string;
  active?: boolean;
  tone?: 'cyan' | 'amber';
  size?: 'xs' | 'sm' | 'md';
}

const SIZE_MAP = {
  xs: 'min-w-[18px] h-[18px] px-1 text-[9px]',
  sm: 'min-w-[22px] h-[22px] px-1.5 text-[10px]',
  md: 'min-w-[28px] h-[26px] px-2 text-xs',
};

export const TacticalKeycap: React.FC<TacticalKeycapProps> = ({
  hotkey,
  active = false,
  tone = 'cyan',
  size = 'sm',
  className,
  ...rest
}) => {
  const activeStyle =
    tone === 'amber'
      ? 'bg-[var(--spa-amber)] text-[#05070d] border-[rgba(255,235,170,0.85)] border-b-[#9a5700]'
      : 'bg-[var(--spa-cyan)] text-[#05070d] border-[rgba(195,250,255,0.9)] border-b-[#007d91]';

  return (
    <span
      className={cn(
        'inline-flex items-center justify-center spa-tabular font-bold uppercase leading-none select-none spa-snap',
        'border border-t-[rgba(190,220,255,0.38)] border-x-[rgba(120,155,195,0.28)] border-b-2',
        active
          ? activeStyle
          : 'bg-[#1b2434] text-[var(--spa-text-primary)] border-b-[#060910] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]',
        SIZE_MAP[size],
        className
      )}
      {...rest}
    >
      {hotkey}
    </span>
  );
};
