// src/components/common/TacticalIcons.tsx
// Crisp, uniform geometric SVG icons replacing raw OS emojis across menus and HUD chrome.
import React from 'react';

export interface IconProps {
  size?: number;
  className?: string;
}

const baseProps = (size: number, className: string) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  className,
  'aria-hidden': true as const,
});

export const IconCasino: React.FC<IconProps> = ({ size = 18, className = '' }) => (
  <svg {...baseProps(size, className)}>
    <polygon points="12 2 15.2 8.5 22 9.4 17 14.2 18.2 21 12 17.7 5.8 21 7 14.2 2 9.4 8.8 8.5 12 2" />
    <circle cx="12" cy="12" r="2.2" />
  </svg>
);

export const IconCrosshair: React.FC<IconProps> = ({ size = 18, className = '' }) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="12" r="8" />
    <circle cx="12" cy="12" r="2.5" />
    <line x1="12" y1="2" x2="12" y2="6" />
    <line x1="12" y1="18" x2="12" y2="22" />
    <line x1="2" y1="12" x2="6" y2="12" />
    <line x1="18" y1="12" x2="22" y2="12" />
  </svg>
);

export const IconFlask: React.FC<IconProps> = ({ size = 18, className = '' }) => (
  <svg {...baseProps(size, className)}>
    <path d="M9 3h6" />
    <path d="M10 3v5.4L4.7 18.2A2 2 0 0 0 6.4 21h11.2a2 2 0 0 0 1.7-2.8L14 8.4V3" />
    <path d="M7.5 15h9" />
  </svg>
);

export const IconOrbit: React.FC<IconProps> = ({ size = 18, className = '' }) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="12" r="3.5" />
    <ellipse cx="12" cy="12" rx="10" ry="4.2" transform="rotate(-28 12 12)" />
    <circle cx="18.6" cy="8.4" r="1.4" fill="currentColor" stroke="none" />
  </svg>
);

export const IconHangar: React.FC<IconProps> = ({ size = 18, className = '' }) => (
  <svg {...baseProps(size, className)}>
    <path d="M3 10.5 12 4l9 6.5V20H3z" />
    <path d="M7.5 20v-6.5h9V20" />
    <path d="M10 13.5v6.5" />
    <path d="M14 13.5v6.5" />
  </svg>
);

export const IconSliders: React.FC<IconProps> = ({ size = 18, className = '' }) => (
  <svg {...baseProps(size, className)}>
    <line x1="4" y1="6" x2="20" y2="6" />
    <circle cx="9" cy="6" r="2" fill="#050811" />
    <line x1="4" y1="12" x2="20" y2="12" />
    <circle cx="15" cy="12" r="2" fill="#050811" />
    <line x1="4" y1="18" x2="20" y2="18" />
    <circle cx="10" cy="18" r="2" fill="#050811" />
  </svg>
);

export const IconWallet: React.FC<IconProps> = ({ size = 16, className = '' }) => (
  <svg {...baseProps(size, className)}>
    <rect x="2.5" y="5.5" width="19" height="13" rx="2.5" />
    <path d="M16 10h5.5v4H16a2 2 0 0 1 0-4z" />
    <circle cx="16.5" cy="12" r="0.7" fill="currentColor" stroke="none" />
  </svg>
);

export const IconCrown: React.FC<IconProps> = ({ size = 16, className = '' }) => (
  <svg {...baseProps(size, className)}>
    <path d="M3 18h18l-1.5-10-4.5 4-3-6-3 6-4.5-4z" />
    <line x1="4" y1="21" x2="20" y2="21" />
  </svg>
);

export const IconShield: React.FC<IconProps> = ({ size = 16, className = '' }) => (
  <svg {...baseProps(size, className)}>
    <path d="M12 3 4.5 6.2v5.4c0 4.6 3.2 8.2 7.5 9.4 4.3-1.2 7.5-4.8 7.5-9.4V6.2z" />
  </svg>
);

export const IconCpu: React.FC<IconProps> = ({ size = 15, className = '' }) => (
  <svg {...baseProps(size, className)}>
    <rect x="7" y="7" width="10" height="10" rx="1.5" />
    <path d="M9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4" />
  </svg>
);

export const IconArrowLeft: React.FC<IconProps> = ({ size = 15, className = '' }) => (
  <svg {...baseProps(size, className)}>
    <path d="M19 12H5" />
    <path d="m11 6-6 6 6 6" />
  </svg>
);

export const IconArrowRight: React.FC<IconProps> = ({ size = 15, className = '' }) => (
  <svg {...baseProps(size, className)}>
    <path d="M5 12h14" />
    <path d="m13 6 6 6-6 6" />
  </svg>
);

export const IconRefresh: React.FC<IconProps> = ({ size = 14, className = '' }) => (
  <svg {...baseProps(size, className)}>
    <path d="M21 12a9 9 0 1 1-2.64-6.36" />
    <path d="M21 3v6h-6" />
  </svg>
);

export const IconLogout: React.FC<IconProps> = ({ size = 15, className = '' }) => (
  <svg {...baseProps(size, className)}>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <polyline points="16 17 21 12 16 7" />
    <line x1="21" y1="12" x2="9" y2="12" />
  </svg>
);

export const IconPlus: React.FC<IconProps> = ({ size = 14, className = '' }) => (
  <svg {...baseProps(size, className)}>
    <line x1="12" y1="5" x2="12" y2="19" />
    <line x1="5" y1="12" x2="19" y2="12" />
  </svg>
);

export const IconClose: React.FC<IconProps> = ({ size = 14, className = '' }) => (
  <svg {...baseProps(size, className)}>
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
);

export const IconTrash: React.FC<IconProps> = ({ size = 14, className = '' }) => (
  <svg {...baseProps(size, className)}>
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6l-1 14H6L5 6" />
    <path d="M10 11v6M14 11v6M9 6V4h6v2" />
  </svg>
);

export const IconCheck: React.FC<IconProps> = ({ size = 14, className = '' }) => (
  <svg {...baseProps(size, className)}>
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

export const IconMap: React.FC<IconProps> = ({ size = 16, className = '' }) => (
  <svg {...baseProps(size, className)}>
    <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21 3 6" />
    <line x1="9" y1="3" x2="9" y2="18" />
    <line x1="15" y1="6" x2="15" y2="21" />
  </svg>
);

export const IconLayers: React.FC<IconProps> = ({ size = 16, className = '' }) => (
  <svg {...baseProps(size, className)}>
    <polygon points="12 2 2 7 12 12 22 7 12 2" />
    <polyline points="2 12 12 17 22 12" />
    <polyline points="2 17 12 22 22 17" />
  </svg>
);

export const IconChevronDown: React.FC<IconProps> = ({ size = 14, className = '' }) => (
  <svg {...baseProps(size, className)}>
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

export const IconBook: React.FC<IconProps> = ({ size = 15, className = '' }) => (
  <svg {...baseProps(size, className)}>
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
    <line x1="8" y1="7" x2="16" y2="7" />
    <line x1="8" y1="11" x2="14" y2="11" />
  </svg>
);

export const IconVolume: React.FC<IconProps> = ({ size = 15, className = '' }) => (
  <svg {...baseProps(size, className)}>
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7" />
    <path d="M18.8 5.2a9.5 9.5 0 0 1 0 13.6" />
  </svg>
);

export const IconVolumeOff: React.FC<IconProps> = ({ size = 15, className = '' }) => (
  <svg {...baseProps(size, className)}>
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    <line x1="22" y1="9" x2="16" y2="15" />
    <line x1="16" y1="9" x2="22" y2="15" />
  </svg>
);
