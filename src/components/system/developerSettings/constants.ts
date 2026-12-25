// src/components/system/developerSettings/constants.ts
import type { SelectablePlayerDisplayPreset } from '../../../config/displayConfigResolver';
import type { SeatColorPalette, SelectableVideoPreset } from '../../../config/settingsStore';
import type { UnitSpriteSpec } from '@/components/ui/tactical';

export const VIDEO_PRESET_ORDER: readonly SelectableVideoPreset[] = [
  'esports',
  'balanced',
  'ultra',
];

export const PLAYER_DISPLAY_PRESET_ORDER: readonly SelectablePlayerDisplayPreset[] = [
  'crisp_low_gpu',
  'balanced',
  'native_showcase',
];

export const PLAYER_FPS_CAP_OPTIONS = [0, 30, 45, 60, 120] as const;

export const SEAT_PALETTE_ORDER: readonly SeatColorPalette[] = [
  'default',
  'okabe_ito',
  'deuteranopia',
  'tritanopia',
  'high_contrast',
];

export const GRAPHICS_UNITS: readonly UnitSpriteSpec[] = [
  { unitType: 'ion_interceptor', facingDeg: -26, sizeClassName: 'w-9 h-9' },
];

export const SIM_UNITS: readonly UnitSpriteSpec[] = [
  { unitType: 'vortex_minelayer', facingDeg: -26, sizeClassName: 'w-9 h-9' },
];
