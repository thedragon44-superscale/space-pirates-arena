// src/components/common/RankSymbolIcon.tsx
// Global scalable metallic Rank Symbol SVG system (viewBox="0 0 64 64").
// Crisp at both 16px (tables/badges) and 48px+ (Pilot CCG Card medallions).
import React, { useId } from 'react';
import { cn } from '@/lib/utils';

export type RankSymbolKey =
  | 'rank_bar_v1'
  | 'rank_bar_v2'
  | 'rank_bar_h2'
  | 'rank_bar_h3'
  | 'rank_star_5'
  | 'rank_star_5_ornate';

export interface RankSymbolOption {
  key: RankSymbolKey;
  label: string;
  description: string;
}

export const RANK_SYMBOL_OPTIONS: readonly RankSymbolOption[] = [
  { key: 'rank_bar_v1', label: '1 Vertical Bar', description: 'Ensign — single vertical beveled bar' },
  { key: 'rank_bar_v2', label: '2 Vertical Bars', description: 'Lieutenant — dual vertical beveled bars' },
  { key: 'rank_bar_h2', label: '2 Horizontal Bars', description: 'Commander — dual stacked horizontal bars' },
  { key: 'rank_bar_h3', label: '3 Horizontal Bars', description: 'Captain — triple stacked horizontal bars' },
  { key: 'rank_star_5', label: '5-Pointed Star', description: 'Admiral — faceted 5-pointed naval star' },
  {
    key: 'rank_star_5_ornate',
    label: 'Ornamented 5-Star',
    description: 'Grand Admiral — 5-pointed star in metallic wreath',
  },
];

export function resolveRankSymbolKey(
  symbolKey?: string | null,
  rankSlug?: string | null
): RankSymbolKey | '' {
  const trimmed = (symbolKey || '').trim().toLowerCase();
  if (
    trimmed === 'rank_bar_v1' ||
    trimmed === 'rank_bar_v2' ||
    trimmed === 'rank_bar_h2' ||
    trimmed === 'rank_bar_h3' ||
    trimmed === 'rank_star_5' ||
    trimmed === 'rank_star_5_ornate'
  ) {
    return trimmed;
  }
  switch ((rankSlug || '').trim().toLowerCase()) {
    case 'ensign':
      return 'rank_bar_v1';
    case 'lieutenant':
      return 'rank_bar_v2';
    case 'commander':
      return 'rank_bar_h2';
    case 'captain':
      return 'rank_bar_h3';
    case 'admiral':
      return 'rank_star_5';
    case 'grand_admiral':
      return 'rank_star_5_ornate';
    default:
      return '';
  }
}

export interface RankSymbolIconProps {
  symbolKey?: string | null;
  rankSlug?: string | null;
  primaryColor?: string;
  secondaryColor?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | number;
  variant?: 'medallion' | 'inline';
  className?: string;
  title?: string;
}

const SIZE_MAP: Record<'xs' | 'sm' | 'md' | 'lg', number> = {
  xs: 14,
  sm: 16,
  md: 24,
  lg: 42,
};

export const RankSymbolIcon: React.FC<RankSymbolIconProps> = ({
  symbolKey,
  rankSlug,
  primaryColor,
  secondaryColor,
  size = 'md',
  variant = 'inline',
  className,
  title,
}) => {
  const uid = useId().replace(/:/g, '');
  const resolved = resolveRankSymbolKey(symbolKey, rankSlug);
  const px = typeof size === 'number' ? size : SIZE_MAP[size];

  const fillLight = primaryColor || 'var(--rank-fill-light, currentColor)';
  const fillDark = secondaryColor || primaryColor || 'var(--rank-fill-dark, currentColor)';
  const strokeCol = 'var(--rank-stroke, rgba(10, 14, 22, 0.72))';
  const gradId = `rk-grad-${uid}`;
  const bevelId = `rk-bevel-${uid}`;

  const renderShape = () => {
    switch (resolved) {
      case 'rank_bar_v1':
        return (
          <g>
            <rect
              x="24"
              y="10"
              width="16"
              height="44"
              rx="2.5"
              fill={`url(#${gradId})`}
              stroke={strokeCol}
              strokeWidth="2.2"
            />
            <rect
              x="27"
              y="13"
              width="4.5"
              height="38"
              rx="1"
              fill={`url(#${bevelId})`}
              opacity="0.65"
            />
          </g>
        );

      case 'rank_bar_v2':
        return (
          <g>
            <rect
              x="13"
              y="11"
              width="14.5"
              height="42"
              rx="2.2"
              fill={`url(#${gradId})`}
              stroke={strokeCol}
              strokeWidth="2.2"
            />
            <rect x="15.8" y="14" width="3.8" height="36" rx="0.8" fill={`url(#${bevelId})`} opacity="0.6" />
            <rect
              x="36.5"
              y="11"
              width="14.5"
              height="42"
              rx="2.2"
              fill={`url(#${gradId})`}
              stroke={strokeCol}
              strokeWidth="2.2"
            />
            <rect x="39.3" y="14" width="3.8" height="36" rx="0.8" fill={`url(#${bevelId})`} opacity="0.6" />
          </g>
        );

      case 'rank_bar_h2':
        return (
          <g>
            <rect
              x="10"
              y="15"
              width="44"
              height="13.5"
              rx="2.2"
              fill={`url(#${gradId})`}
              stroke={strokeCol}
              strokeWidth="2.2"
            />
            <rect x="13" y="17.5" width="38" height="3.5" rx="0.8" fill={`url(#${bevelId})`} opacity="0.6" />
            <rect
              x="10"
              y="35.5"
              width="44"
              height="13.5"
              rx="2.2"
              fill={`url(#${gradId})`}
              stroke={strokeCol}
              strokeWidth="2.2"
            />
            <rect x="13" y="38" width="38" height="3.5" rx="0.8" fill={`url(#${bevelId})`} opacity="0.6" />
          </g>
        );

      case 'rank_bar_h3':
        return (
          <g>
            {[10, 26.5, 43].map((y) => (
              <g key={y}>
                <rect
                  x="10"
                  y={y}
                  width="44"
                  height="11"
                  rx="2"
                  fill={`url(#${gradId})`}
                  stroke={strokeCol}
                  strokeWidth="2.1"
                />
                <rect x="13" y={y + 2} width="38" height="2.8" rx="0.7" fill={`url(#${bevelId})`} opacity="0.58" />
              </g>
            ))}
          </g>
        );

      case 'rank_star_5':
        return (
          <g>
            <polygon
              points="32,7 39.2,22.2 56,24.4 43.6,36 46.8,52.6 32,44.4 17.2,52.6 20.4,36 8,24.4 24.8,22.2"
              fill={`url(#${gradId})`}
              stroke={strokeCol}
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            {/* Facet specular highlight */}
            <polygon
              points="32,7 39.2,22.2 32,32.5 24.8,22.2"
              fill={`url(#${bevelId})`}
              opacity="0.55"
            />
            <polygon
              points="32,32.5 56,24.4 43.6,36"
              fill="#000000"
              opacity="0.18"
            />
            <polygon
              points="32,32.5 46.8,52.6 32,44.4"
              fill="#000000"
              opacity="0.22"
            />
          </g>
        );

      case 'rank_star_5_ornate':
        return (
          <g>
            {/* Outer segmented metallic laurel/halo ring */}
            <circle
              cx="32"
              cy="32"
              r="26.5"
              fill="none"
              stroke={`url(#${gradId})`}
              strokeWidth="2.4"
              strokeDasharray="8 3.5"
            />
            {/* Geometric wreath chevrons (left & right arcs) */}
            <path
              d="M11 45 C6 36 6 24 14 14 M53 45 C58 36 58 24 50 14"
              fill="none"
              stroke={`url(#${gradId})`}
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            {/* Top & bottom crown diamonds */}
            <polygon points="32,3 35.5,7.5 32,11 28.5,7.5" fill={`url(#${gradId})`} />
            <polygon points="32,53 36,57.5 32,61.5 28,57.5" fill={`url(#${gradId})`} />
            {/* Center faceted 5-pointed star */}
            <polygon
              points="32,13 37.4,24.4 50,26 40.7,34.8 43.1,47.2 32,41.1 20.9,47.2 23.3,34.8 14,26 26.6,24.4"
              fill={`url(#${gradId})`}
              stroke={strokeCol}
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <polygon
              points="32,13 37.4,24.4 32,32 26.6,24.4"
              fill={`url(#${bevelId})`}
              opacity="0.65"
            />
          </g>
        );

      default:
        // Safe geometric diamond fallback for custom ranks without symbol_key
        return (
          <g>
            <polygon
              points="32,10 52,32 32,54 12,32"
              fill={`url(#${gradId})`}
              stroke={strokeCol}
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <polygon points="32,18 44,32 32,46 20,32" fill={`url(#${bevelId})`} opacity="0.45" />
          </g>
        );
    }
  };

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={title || resolved || 'Rank insignia'}
      className={cn(
        'shrink-0 select-none',
        variant === 'medallion' && 'drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]',
        className
      )}
    >
      {title && <title>{title}</title>}
      <defs>
        <linearGradient id={gradId} x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={fillLight} />
          <stop offset="100%" stopColor={fillDark} />
        </linearGradient>
        <linearGradient id={bevelId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.05" />
        </linearGradient>
      </defs>
      {renderShape()}
    </svg>
  );
};
