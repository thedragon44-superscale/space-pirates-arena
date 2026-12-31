// src/components/ui/tactical/TacticalKeycap.tsx
import React from 'react';
import { cn } from '@/lib/utils';
import { SkinChrome } from './SkinChrome';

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
  const activeText =
    tone === 'amber'
      ? 'text-[var(--spa-amber-hot)]'
      : 'text-[var(--spa-cyan-hot)]';

  return (
    <span
      className={cn(
        'relative isolate inline-flex items-center justify-center spa-tabular font-bold uppercase leading-none select-none spa-snap bg-transparent border-0',
        active ? activeText : 'text-[var(--spa-text-primary)]',
        SIZE_MAP[size],
        className
      )}
      {...rest}
    >
      <SkinChrome slot="keycap" tone={active ? tone : 'none'} size={size} underlay />
      <span className="relative z-10">{hotkey}</span>
    </span>
  );
};
