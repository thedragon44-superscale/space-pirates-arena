// src/services/uiKitService.ts
// Public hydration, Admin CRUD API client, Zustand store, and dynamic CSS style engine
// for the Modular UI Kit System (6 asset slots + 6 layout regions + Global Theme Tokens
// + Open Per-Element data-ui-id Overrides + Pop-Out Live UI Editor draft state).
import { create } from 'zustand';
import { getApiBaseUrl } from '../config';
import { getAuthHeaders } from './walletService';
import { resolveNarrativeMediaUrl } from '../utils/mediaUrl';

export type UiKitSlotKey =
  | 'canopy_corner_strut'
  | 'frame_corner_bracket'
  | 'panel_header_plate'
  | 'button_bezel_9slice'
  | 'well_bezel_9slice'
  | 'surface_micro_texture';

export type UiKitBlendMode = 'normal' | 'screen' | 'overlay' | 'multiply';

export type UiLayoutRegionKey =
  | 'canopy_frame'
  | 'play_hub_cards'
  | 'fleet_dock'
  | 'pilot_bay_card'
  | 'barracks_workspace'
  | 'modals';

export type UiLayoutFieldKey =
  | 'maxWidthPx'
  | 'heightPx'
  | 'sidePanelWidthPx'
  | 'secondaryWidthPx'
  | 'topSectionPct'
  | 'stickerSizePx'
  | 'railRatio'
  | 'paddingPx'
  | 'gapPx'
  | 'offsetXPx'
  | 'offsetYPx'
  | 'scale';

export interface UiLayoutRegionConfig {
  maxWidthPx?: number;
  heightPx?: number;
  sidePanelWidthPx?: number;
  secondaryWidthPx?: number;
  topSectionPct?: number;
  stickerSizePx?: number;
  railRatio?: number;
  paddingPx?: number;
  gapPx?: number;
  offsetXPx?: number;
  offsetYPx?: number;
  scale?: number;
}

export type UiLayoutOverrides = Partial<Record<UiLayoutRegionKey, UiLayoutRegionConfig>>;

export type UiThemeColorKey =
  | 'bgObsidian'
  | 'bgDeck'
  | 'surfaceBulkhead'
  | 'surfaceWell'
  | 'borderDim'
  | 'borderBright'
  | 'cyan'
  | 'amber'
  | 'magenta'
  | 'emerald'
  | 'danger'
  | 'textPrimary'
  | 'textSecondary'
  | 'textMuted';

export type UiThemeFontKey = 'fontDisplay' | 'fontUi' | 'fontMono';
export type UiThemeTokenKey = UiThemeColorKey | UiThemeFontKey;
export type UiThemeTokens = Partial<Record<UiThemeTokenKey, string>>;

export interface UiThemeColorTokenMeta {
  key: UiThemeColorKey;
  label: string;
  cssVar: string;
  defaultHex: string;
  group: 'surface' | 'border' | 'accent' | 'text';
}

export interface UiThemeFontTokenMeta {
  key: UiThemeFontKey;
  label: string;
  cssVar: string;
  defaultFont: string;
}

export const UI_BUNDLED_FONTS = [
  'Orbitron',
  'Chakra Petch',
  'Rajdhani',
  'Space Grotesk',
  'JetBrains Mono',
  'system-ui',
  'ui-monospace',
] as const;

export type UiBundledFont = (typeof UI_BUNDLED_FONTS)[number];

const BUNDLED_FONT_STACKS: Record<string, string> = {
  Orbitron: "'Orbitron', 'Chakra Petch', sans-serif",
  'Chakra Petch': "'Chakra Petch', 'Space Grotesk', system-ui, sans-serif",
  Rajdhani: "'Rajdhani', 'Chakra Petch', system-ui, sans-serif",
  'Space Grotesk': "'Space Grotesk', 'Chakra Petch', system-ui, sans-serif",
  'JetBrains Mono': "'JetBrains Mono', 'JetBrains Mono Variable', ui-monospace, monospace",
  'system-ui': 'system-ui, -apple-system, sans-serif',
  'ui-monospace': 'ui-monospace, SFMono-Regular, Menlo, monospace',
};

export const UI_THEME_COLOR_TOKENS: readonly UiThemeColorTokenMeta[] = [
  { key: 'bgObsidian', label: 'Obsidian BG', cssVar: '--spa-bg-obsidian', defaultHex: '#06070a', group: 'surface' },
  { key: 'bgDeck', label: 'Deck BG', cssVar: '--spa-bg-deck', defaultHex: '#0c0e14', group: 'surface' },
  { key: 'surfaceBulkhead', label: 'Bulkhead', cssVar: '--spa-surface-bulkhead', defaultHex: '#12141c', group: 'surface' },
  { key: 'surfaceWell', label: 'Recessed Well', cssVar: '--spa-surface-well', defaultHex: '#08090e', group: 'surface' },
  { key: 'borderDim', label: 'Border Dim', cssVar: '--spa-border-dim', defaultHex: '#2b3040', group: 'border' },
  { key: 'borderBright', label: 'Border Bright', cssVar: '--spa-border-bright', defaultHex: '#f4f5f0', group: 'border' },
  { key: 'cyan', label: 'Cyan Accent', cssVar: '--spa-cyan', defaultHex: '#00e5ff', group: 'accent' },
  { key: 'amber', label: 'Amber Accent', cssVar: '--spa-amber', defaultHex: '#ffb000', group: 'accent' },
  { key: 'magenta', label: 'Magenta Accent', cssVar: '--spa-magenta', defaultHex: '#ff2e7a', group: 'accent' },
  { key: 'emerald', label: 'Emerald Accent', cssVar: '--spa-emerald', defaultHex: '#22f59e', group: 'accent' },
  { key: 'danger', label: 'Danger Signal', cssVar: '--spa-danger', defaultHex: '#ff3b5c', group: 'accent' },
  { key: 'textPrimary', label: 'Text Primary', cssVar: '--spa-text-primary', defaultHex: '#f4f5f0', group: 'text' },
  { key: 'textSecondary', label: 'Text Secondary', cssVar: '--spa-text-secondary', defaultHex: '#9aa3b5', group: 'text' },
  { key: 'textMuted', label: 'Text Muted', cssVar: '--spa-text-muted', defaultHex: '#5c6475', group: 'text' },
] as const;

export const UI_THEME_FONT_TOKENS: readonly UiThemeFontTokenMeta[] = [
  { key: 'fontDisplay', label: 'Display Headings', cssVar: '--spa-font-display', defaultFont: 'Orbitron' },
  { key: 'fontUi', label: 'Interface Body', cssVar: '--spa-font-ui', defaultFont: 'Chakra Petch' },
  { key: 'fontMono', label: 'Telemetry Mono', cssVar: '--spa-font-mono', defaultFont: 'JetBrains Mono' },
] as const;

export type UiElementColSpan = 'auto' | '1' | '2' | '3' | '4' | 'full';
export type UiElementFontFamily = 'inherit' | 'display' | 'ui' | 'mono';

export interface UiElementOverride {
  widthPx?: number;
  maxWidthPx?: number;
  heightPx?: number;
  minHeightPx?: number;
  paddingPx?: number;
  gapPx?: number;
  marginTopPx?: number;
  marginBottomPx?: number;
  offsetXPx?: number;
  offsetYPx?: number;
  scale?: number;
  colSpan?: UiElementColSpan;
  order?: number;
  hidden?: boolean;
  fontFamily?: UiElementFontFamily;
  fontSizePx?: number;
  fontWeight?: number;
  letterSpacingEm?: number;
  backgroundColor?: string;
  borderColor?: string;
  textColor?: string;
}

export type UiElementOverrides = Record<string, UiElementOverride>;

export interface UiLayoutFieldMeta {
  key: UiLayoutFieldKey;
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
  cssUnit: 'px' | '%' | '';
  defaultValue: number;
  integer?: boolean;
  cssVar: string;
}

export interface UiLayoutRegionMeta {
  regionKey: UiLayoutRegionKey;
  label: string;
  description: string;
  targets: string[];
  fields: readonly UiLayoutFieldMeta[];
}

export const UI_LAYOUT_REGION_KEYS: readonly UiLayoutRegionKey[] = [
  'canopy_frame',
  'play_hub_cards',
  'fleet_dock',
  'pilot_bay_card',
  'barracks_workspace',
  'modals',
] as const;

export const UI_LAYOUT_REGION_META: Record<UiLayoutRegionKey, UiLayoutRegionMeta> = {
  canopy_frame: {
    regionKey: 'canopy_frame',
    label: 'Canopy Frame',
    description: 'Outer cockpit canopy corner strut maximum size and perimeter rail thickness ratio.',
    targets: ['CockpitCanopyOverlay'],
    fields: [
      {
        key: 'maxWidthPx',
        label: 'Strut Max Size',
        min: 120,
        max: 280,
        step: 2,
        unit: 'px',
        cssUnit: 'px',
        defaultValue: 208,
        integer: true,
        cssVar: '--spa-layout-canopy-strut-max',
      },
      {
        key: 'railRatio',
        label: 'Rail Thickness Ratio',
        min: 0.12,
        max: 0.28,
        step: 0.004,
        unit: '×',
        cssUnit: '',
        defaultValue: 0.192,
        integer: false,
        cssVar: '--spa-layout-canopy-rail-ratio',
      },
    ],
  },
  play_hub_cards: {
    regionKey: 'play_hub_cards',
    label: 'Play Hub Cards',
    description: 'Bottom Play Operations 4-tile deck max width, card height, gap, offset, and scale.',
    targets: ['MainMenu'],
    fields: [
      {
        key: 'maxWidthPx',
        label: 'Deck Max Width',
        min: 640,
        max: 1920,
        step: 8,
        unit: 'px',
        cssUnit: 'px',
        defaultValue: 1280,
        integer: true,
        cssVar: '--spa-layout-play-hub-max-w',
      },
      {
        key: 'heightPx',
        label: 'Card Min Height',
        min: 140,
        max: 420,
        step: 2,
        unit: 'px',
        cssUnit: 'px',
        defaultValue: 220,
        integer: true,
        cssVar: '--spa-layout-play-hub-h',
      },
      {
        key: 'gapPx',
        label: 'Tile Gap',
        min: 0,
        max: 48,
        step: 1,
        unit: 'px',
        cssUnit: 'px',
        defaultValue: 14,
        integer: true,
        cssVar: '--spa-layout-play-hub-gap',
      },
      {
        key: 'offsetXPx',
        label: 'Offset X',
        min: -80,
        max: 80,
        step: 2,
        unit: 'px',
        cssUnit: 'px',
        defaultValue: 0,
        integer: true,
        cssVar: '--spa-layout-play-hub-ox',
      },
      {
        key: 'offsetYPx',
        label: 'Offset Y',
        min: -80,
        max: 80,
        step: 2,
        unit: 'px',
        cssUnit: 'px',
        defaultValue: 0,
        integer: true,
        cssVar: '--spa-layout-play-hub-oy',
      },
      {
        key: 'scale',
        label: 'Deck Scale',
        min: 0.85,
        max: 1.2,
        step: 0.01,
        unit: '×',
        cssUnit: '',
        defaultValue: 1.0,
        integer: false,
        cssVar: '--spa-layout-play-hub-scale',
      },
    ],
  },
  fleet_dock: {
    regionKey: 'fleet_dock',
    label: 'Fleet Dock',
    description: 'Fleet Docking Card max width, emergence side panel width, inner padding, and squad gap.',
    targets: ['FleetDockCard'],
    fields: [
      {
        key: 'maxWidthPx',
        label: 'Dock Max Width',
        min: 480,
        max: 1280,
        step: 8,
        unit: 'px',
        cssUnit: 'px',
        defaultValue: 760,
        integer: true,
        cssVar: '--spa-layout-fleet-dock-max-w',
      },
      {
        key: 'sidePanelWidthPx',
        label: 'Side Panel Width',
        min: 160,
        max: 420,
        step: 4,
        unit: 'px',
        cssUnit: 'px',
        defaultValue: 220,
        integer: true,
        cssVar: '--spa-layout-fleet-dock-side-w',
      },
      {
        key: 'paddingPx',
        label: 'Inner Padding',
        min: 0,
        max: 36,
        step: 1,
        unit: 'px',
        cssUnit: 'px',
        defaultValue: 10,
        integer: true,
        cssVar: '--spa-layout-fleet-dock-pad',
      },
      {
        key: 'gapPx',
        label: 'Squad List Gap',
        min: 0,
        max: 32,
        step: 1,
        unit: 'px',
        cssUnit: 'px',
        defaultValue: 6,
        integer: true,
        cssVar: '--spa-layout-fleet-dock-gap',
      },
    ],
  },
  pilot_bay_card: {
    regionKey: 'pilot_bay_card',
    label: 'Pilot Bay Card',
    description: 'Pilot bay thumbnail card max width, rotated ship sticker size, and bay grid spacing.',
    targets: ['FleetDockCard', 'PilotKitLibraryWorkspace'],
    fields: [
      {
        key: 'maxWidthPx',
        label: 'Bay Card Width',
        min: 64,
        max: 180,
        step: 2,
        unit: 'px',
        cssUnit: 'px',
        defaultValue: 92,
        integer: true,
        cssVar: '--spa-layout-pilot-bay-max-w',
      },
      {
        key: 'stickerSizePx',
        label: 'Ship Sticker Size',
        min: 24,
        max: 80,
        step: 1,
        unit: 'px',
        cssUnit: 'px',
        defaultValue: 46,
        integer: true,
        cssVar: '--spa-layout-pilot-bay-sticker',
      },
      {
        key: 'gapPx',
        label: 'Bay Grid Gap',
        min: 0,
        max: 24,
        step: 1,
        unit: 'px',
        cssUnit: 'px',
        defaultValue: 6,
        integer: true,
        cssVar: '--spa-layout-pilot-bay-gap',
      },
    ],
  },
  barracks_workspace: {
    regionKey: 'barracks_workspace',
    label: 'Barracks Workspace',
    description: 'Barracks Pilots & Kits left roster rail, right pilot card column, top bay split, and gap.',
    targets: ['PilotKitLibraryWorkspace'],
    fields: [
      {
        key: 'sidePanelWidthPx',
        label: 'Left Roster Rail',
        min: 220,
        max: 480,
        step: 4,
        unit: 'px',
        cssUnit: 'px',
        defaultValue: 368,
        integer: true,
        cssVar: '--spa-layout-barracks-rail-w',
      },
      {
        key: 'secondaryWidthPx',
        label: 'Pilot Card Column',
        min: 180,
        max: 400,
        step: 4,
        unit: 'px',
        cssUnit: 'px',
        defaultValue: 256,
        integer: true,
        cssVar: '--spa-layout-barracks-card-w',
      },
      {
        key: 'topSectionPct',
        label: 'Top Bay Height',
        min: 30,
        max: 75,
        step: 1,
        unit: '%',
        cssUnit: '%',
        defaultValue: 52,
        integer: true,
        cssVar: '--spa-layout-barracks-top-h',
      },
      {
        key: 'gapPx',
        label: 'Workspace Gap',
        min: 0,
        max: 32,
        step: 1,
        unit: 'px',
        cssUnit: 'px',
        defaultValue: 10,
        integer: true,
        cssVar: '--spa-layout-barracks-gap',
      },
    ],
  },
  modals: {
    regionKey: 'modals',
    label: 'Modals',
    description: 'Shared max dimensions, body padding, and scale for Fleet Comms and Arena Map Picker.',
    targets: ['FleetCommsModal', 'MapPickerModal'],
    fields: [
      {
        key: 'maxWidthPx',
        label: 'Modal Max Width',
        min: 560,
        max: 1680,
        step: 10,
        unit: 'px',
        cssUnit: 'px',
        defaultValue: 1140,
        integer: true,
        cssVar: '--spa-layout-modal-max-w',
      },
      {
        key: 'heightPx',
        label: 'Modal Max Height',
        min: 420,
        max: 1080,
        step: 10,
        unit: 'px',
        cssUnit: 'px',
        defaultValue: 820,
        integer: true,
        cssVar: '--spa-layout-modal-max-h',
      },
      {
        key: 'paddingPx',
        label: 'Modal Body Padding',
        min: 0,
        max: 48,
        step: 2,
        unit: 'px',
        cssUnit: 'px',
        defaultValue: 20,
        integer: true,
        cssVar: '--spa-layout-modal-pad',
      },
      {
        key: 'scale',
        label: 'Modal Scale',
        min: 0.85,
        max: 1.2,
        step: 0.01,
        unit: '×',
        cssUnit: '',
        defaultValue: 1.0,
        integer: false,
        cssVar: '--spa-layout-modal-scale',
      },
    ],
  },
};

export interface UiKitSlotMeta {
  slotKey: UiKitSlotKey;
  label: string;
  description: string;
  targets: string[];
  uses9Slice: boolean;
  defaultOpacity: number;
  defaultSlicePx: number;
  defaultAspect: 'free' | 'square_1_1';
}

export const UI_KIT_SLOT_KEYS: readonly UiKitSlotKey[] = [
  'canopy_corner_strut',
  'frame_corner_bracket',
  'panel_header_plate',
  'button_bezel_9slice',
  'well_bezel_9slice',
  'surface_micro_texture',
] as const;

export const UI_KIT_SLOT_META: Record<UiKitSlotKey, UiKitSlotMeta> = {
  canopy_corner_strut: {
    slotKey: 'canopy_corner_strut',
    label: 'Canopy Corner Strut',
    description:
      '4-way mirrored outer cockpit canopy corner strut (falls back to bundled gunmetal strut when empty).',
    targets: ['CockpitCanopyOverlay'],
    uses9Slice: false,
    defaultOpacity: 0.95,
    defaultSlicePx: 16,
    defaultAspect: 'square_1_1',
  },
  frame_corner_bracket: {
    slotKey: 'frame_corner_bracket',
    label: 'Frame Corner Bracket',
    description:
      '4-way mirrored metallic corner hardware replacing 2px CSS corner ticks on tactical panels.',
    targets: ['TacticalFrame', 'FleetCommsModal'],
    uses9Slice: false,
    defaultOpacity: 0.95,
    defaultSlicePx: 16,
    defaultAspect: 'square_1_1',
  },
  panel_header_plate: {
    slotKey: 'panel_header_plate',
    label: 'Panel Header Plate',
    description:
      'Horizontal riveted or beveled header plate overlay for panel headers, global nav bar, and sticky admin bars.',
    targets: ['TacticalFrame', 'GlobalNavHeader', 'Admin Sticky Bars'],
    uses9Slice: false,
    defaultOpacity: 0.35,
    defaultSlicePx: 16,
    defaultAspect: 'free',
  },
  button_bezel_9slice: {
    slotKey: 'button_bezel_9slice',
    label: 'Button Bezel (9-Slice)',
    description:
      '9-slice border-image metallic frame overlay applied to ChamferButton and Admin deck buttons.',
    targets: ['ChamferButton', '.spa-btn-deck'],
    uses9Slice: true,
    defaultOpacity: 0.9,
    defaultSlicePx: 14,
    defaultAspect: 'free',
  },
  well_bezel_9slice: {
    slotKey: 'well_bezel_9slice',
    label: 'Well Bezel (9-Slice)',
    description:
      '9-slice border-image recessed rim overlay for TelemetryWell readouts and Admin recessed wells.',
    targets: ['TelemetryWell', '.spa-surface-well'],
    uses9Slice: true,
    defaultOpacity: 0.85,
    defaultSlicePx: 12,
    defaultAspect: 'free',
  },
  surface_micro_texture: {
    slotKey: 'surface_micro_texture',
    label: 'Surface Micro-Texture',
    description:
      'Seamless tileable brushed-gunmetal or hex micro-texture overlay across Player and Admin panels.',
    targets: ['.spa-surface-telemetry-fill', '.spa-surface-bulkhead'],
    uses9Slice: false,
    defaultOpacity: 0.18,
    defaultSlicePx: 16,
    defaultAspect: 'square_1_1',
  },
};

export interface UiKitSlotConfig {
  slotKey: UiKitSlotKey;
  assetUrl: string;
  sliceInsetPx: number;
  opacity: number;
  blendMode: string;
}

export interface UiKitConfig {
  id: number;
  slug: string;
  name: string;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
  slots: Partial<Record<UiKitSlotKey, UiKitSlotConfig>>;
  layoutOverrides: UiLayoutOverrides;
  themeTokens: UiThemeTokens;
  elementOverrides: UiElementOverrides;
}

export interface CreateUiKitPayload {
  name: string;
  slug?: string;
  sourceKitId?: number;
}

export interface SaveUiKitPayload {
  name: string;
  slots: Partial<Record<UiKitSlotKey, UiKitSlotConfig>>;
  layoutOverrides?: UiLayoutOverrides;
  themeTokens?: UiThemeTokens;
  elementOverrides?: UiElementOverrides;
}

export const UI_KIT_UPDATED_EVENT = 'spa:ui-kit-updated';
const ELEMENT_STYLE_TAG_ID = 'spa-ui-element-overrides';

const VALID_BLEND_MODES = new Set<string>(['normal', 'screen', 'overlay', 'multiply']);
const VALID_UI_ID_RE = /^[a-z0-9._:-]{1,96}$/;
const VALID_COLOR_HEX_RE = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/;
const VALID_COLOR_RGBA_RE = /^rgba?\([0-9.,\s%]+\)$/;

function clampNum(v: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, v));
}

function escapeCssUrl(url: string): string {
  return url.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function isSafeCssColor(val?: string | null): val is string {
  if (typeof val !== 'string') return false;
  const t = val.trim();
  return VALID_COLOR_HEX_RE.test(t) || VALID_COLOR_RGBA_RE.test(t);
}

export function cloneLayoutOverrides(
  src: UiLayoutOverrides | null | undefined
): UiLayoutOverrides {
  const out: UiLayoutOverrides = {};
  if (!src || typeof src !== 'object') return out;
  for (const regionKey of UI_LAYOUT_REGION_KEYS) {
    const rawReg = src[regionKey];
    if (!rawReg || typeof rawReg !== 'object') continue;
    const cleaned: UiLayoutRegionConfig = {};
    let hasAny = false;
    for (const field of UI_LAYOUT_REGION_META[regionKey].fields) {
      const val = rawReg[field.key];
      if (typeof val === 'number' && Number.isFinite(val)) {
        cleaned[field.key] = val;
        hasAny = true;
      }
    }
    if (hasAny) {
      out[regionKey] = cleaned;
    }
  }
  return out;
}

export function cloneThemeTokens(src: UiThemeTokens | null | undefined): UiThemeTokens {
  const out: UiThemeTokens = {};
  if (!src || typeof src !== 'object') return out;
  for (const meta of UI_THEME_COLOR_TOKENS) {
    const val = src[meta.key];
    if (isSafeCssColor(val)) {
      out[meta.key] = val.trim();
    }
  }
  for (const meta of UI_THEME_FONT_TOKENS) {
    const val = src[meta.key];
    if (typeof val === 'string' && val.trim() in BUNDLED_FONT_STACKS) {
      out[meta.key] = val.trim();
    }
  }
  return out;
}

function cleanElementOverride(raw: Partial<UiElementOverride> | null | undefined): UiElementOverride {
  const out: UiElementOverride = {};
  if (!raw || typeof raw !== 'object') return out;

  const setInt = (
    key:
      | 'widthPx'
      | 'maxWidthPx'
      | 'heightPx'
      | 'minHeightPx'
      | 'paddingPx'
      | 'gapPx'
      | 'marginTopPx'
      | 'marginBottomPx'
      | 'offsetXPx'
      | 'offsetYPx'
      | 'order'
      | 'fontSizePx'
      | 'fontWeight',
    min: number,
    max: number
  ) => {
    const v = raw[key];
    if (typeof v === 'number' && Number.isFinite(v)) {
      out[key] = Math.round(clampNum(v, min, max, min));
    }
  };

  setInt('widthPx', 40, 2400);
  setInt('maxWidthPx', 40, 2400);
  setInt('heightPx', 24, 1600);
  setInt('minHeightPx', 24, 1600);
  setInt('paddingPx', 0, 64);
  setInt('gapPx', 0, 48);
  setInt('marginTopPx', -48, 96);
  setInt('marginBottomPx', -48, 96);
  setInt('offsetXPx', -400, 400);
  setInt('offsetYPx', -400, 400);
  setInt('order', -20, 40);
  setInt('fontSizePx', 9, 48);
  setInt('fontWeight', 400, 900);

  if (typeof raw.scale === 'number' && Number.isFinite(raw.scale)) {
    out.scale = Math.round(clampNum(raw.scale, 0.6, 1.5, 1) * 100) / 100;
  }
  if (typeof raw.letterSpacingEm === 'number' && Number.isFinite(raw.letterSpacingEm)) {
    out.letterSpacingEm =
      Math.round(clampNum(raw.letterSpacingEm, -0.05, 0.35, 0) * 1000) / 1000;
  }
  if (raw.hidden === true) {
    out.hidden = true;
  }
  if (
    raw.colSpan === '1' ||
    raw.colSpan === '2' ||
    raw.colSpan === '3' ||
    raw.colSpan === '4' ||
    raw.colSpan === 'full'
  ) {
    out.colSpan = raw.colSpan;
  }
  if (raw.fontFamily === 'display' || raw.fontFamily === 'ui' || raw.fontFamily === 'mono') {
    out.fontFamily = raw.fontFamily;
  }
  if (isSafeCssColor(raw.backgroundColor)) {
    out.backgroundColor = raw.backgroundColor.trim();
  }
  if (isSafeCssColor(raw.borderColor)) {
    out.borderColor = raw.borderColor.trim();
  }
  if (isSafeCssColor(raw.textColor)) {
    out.textColor = raw.textColor.trim();
  }
  return out;
}

export function cloneElementOverrides(
  src: UiElementOverrides | null | undefined
): UiElementOverrides {
  const out: UiElementOverrides = {};
  if (!src || typeof src !== 'object') return out;
  for (const [uiId, rawOv] of Object.entries(src)) {
    if (!VALID_UI_ID_RE.test(uiId)) continue;
    const cleaned = cleanElementOverride(rawOv);
    if (Object.keys(cleaned).length > 0) {
      out[uiId] = cleaned;
    }
  }
  return out;
}

export function countLayoutOverrideDiffs(
  a: UiLayoutOverrides | null | undefined,
  b: UiLayoutOverrides | null | undefined
): number {
  let diffs = 0;
  for (const regionKey of UI_LAYOUT_REGION_KEYS) {
    const regA = a?.[regionKey];
    const regB = b?.[regionKey];
    for (const field of UI_LAYOUT_REGION_META[regionKey].fields) {
      const va = regA?.[field.key];
      const vb = regB?.[field.key];
      const aSet = typeof va === 'number' && Number.isFinite(va);
      const bSet = typeof vb === 'number' && Number.isFinite(vb);
      if (aSet !== bSet) {
        diffs += 1;
      } else if (aSet && bSet && Math.abs((va as number) - (vb as number)) > 0.0005) {
        diffs += 1;
      }
    }
  }
  return diffs;
}

export function countThemeTokenDiffs(
  a: UiThemeTokens | null | undefined,
  b: UiThemeTokens | null | undefined
): number {
  let diffs = 0;
  for (const meta of UI_THEME_COLOR_TOKENS) {
    if ((a?.[meta.key] ?? '') !== (b?.[meta.key] ?? '')) diffs += 1;
  }
  for (const meta of UI_THEME_FONT_TOKENS) {
    if ((a?.[meta.key] ?? '') !== (b?.[meta.key] ?? '')) diffs += 1;
  }
  return diffs;
}

export function countElementOverrideDiffs(
  a: UiElementOverrides | null | undefined,
  b: UiElementOverrides | null | undefined
): number {
  const allIds = new Set<string>([
    ...Object.keys(a ?? {}),
    ...Object.keys(b ?? {}),
  ]);
  let diffs = 0;
  for (const id of allIds) {
    const oa = cleanElementOverride(a?.[id]);
    const ob = cleanElementOverride(b?.[id]);
    const keys = new Set<string>([...Object.keys(oa), ...Object.keys(ob)]);
    for (const k of keys) {
      const va = (oa as Record<string, unknown>)[k];
      const vb = (ob as Record<string, unknown>)[k];
      if (typeof va === 'number' && typeof vb === 'number') {
        if (Math.abs(va - vb) > 0.0005) diffs += 1;
      } else if (va !== vb) {
        diffs += 1;
      }
    }
  }
  return diffs;
}

export function countAllUiKitDraftDiffs(
  activeKit: UiKitConfig | null,
  draftLayout: UiLayoutOverrides | null,
  draftTheme: UiThemeTokens | null,
  draftElements: UiElementOverrides | null
): number {
  let total = 0;
  if (draftLayout) {
    total += countLayoutOverrideDiffs(draftLayout, activeKit?.layoutOverrides);
  }
  if (draftTheme) {
    total += countThemeTokenDiffs(draftTheme, activeKit?.themeTokens);
  }
  if (draftElements) {
    total += countElementOverrideDiffs(draftElements, activeKit?.elementOverrides);
  }
  return total;
}

function normalizeSlot(
  key: UiKitSlotKey,
  raw: Partial<UiKitSlotConfig> | null | undefined
): UiKitSlotConfig {
  const meta = UI_KIT_SLOT_META[key];
  const blend =
    typeof raw?.blendMode === 'string' && VALID_BLEND_MODES.has(raw.blendMode.trim().toLowerCase())
      ? raw.blendMode.trim().toLowerCase()
      : 'normal';

  return {
    slotKey: key,
    assetUrl: typeof raw?.assetUrl === 'string' ? raw.assetUrl.trim() : '',
    sliceInsetPx: Math.round(
      clampNum(
        typeof raw?.sliceInsetPx === 'number' ? raw.sliceInsetPx : meta.defaultSlicePx,
        0,
        128,
        meta.defaultSlicePx
      )
    ),
    opacity: clampNum(
      typeof raw?.opacity === 'number' ? raw.opacity : meta.defaultOpacity,
      0,
      1,
      meta.defaultOpacity
    ),
    blendMode: blend,
  };
}

function normalizeUiKit(raw: Partial<UiKitConfig> | null | undefined): UiKitConfig {
  const slotsOut: Partial<Record<UiKitSlotKey, UiKitSlotConfig>> = {};
  const rawSlots = raw?.slots && typeof raw.slots === 'object' ? raw.slots : {};

  for (const key of UI_KIT_SLOT_KEYS) {
    const candidate = (rawSlots as Record<string, Partial<UiKitSlotConfig> | undefined>)[key];
    if (candidate) {
      slotsOut[key] = normalizeSlot(key, candidate);
    }
  }

  return {
    id: typeof raw?.id === 'number' ? raw.id : 0,
    slug: typeof raw?.slug === 'string' && raw.slug.trim() ? raw.slug.trim() : 'industrial-default',
    name:
      typeof raw?.name === 'string' && raw.name.trim()
        ? raw.name.trim()
        : 'Industrial Gunmetal (Default)',
    isActive: Boolean(raw?.isActive),
    createdAt: typeof raw?.createdAt === 'string' ? raw.createdAt : undefined,
    updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : undefined,
    slots: slotsOut,
    layoutOverrides: cloneLayoutOverrides(raw?.layoutOverrides),
    themeTokens: cloneThemeTokens(raw?.themeTokens),
    elementOverrides: cloneElementOverrides(raw?.elementOverrides),
  };
}

function applyLayoutHighlightAttr(region: UiLayoutRegionKey | null): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (region) {
    root.dataset.spaLayoutHighlight = region;
  } else {
    delete root.dataset.spaLayoutHighlight;
  }
}

function buildElementOverridesCss(overrides: UiElementOverrides): string {
  const chunks: string[] = [];

  for (const [uiId, rawOv] of Object.entries(overrides)) {
    if (!VALID_UI_ID_RE.test(uiId)) continue;
    const ov = cleanElementOverride(rawOv);
    if (Object.keys(ov).length === 0) continue;

    const sel = `[data-ui-id="${uiId}"]`;
    const outerDecls: string[] = [];
    const plainOnlyDecls: string[] = [];
    const chamferBorderDecls: string[] = [];
    const chamferSurfaceDecls: string[] = [];
    const chamferBodyDecls: string[] = [];

    if (ov.widthPx !== undefined) {
      outerDecls.push(`width: ${ov.widthPx}px !important; flex-shrink: 0;`);
    }
    if (ov.maxWidthPx !== undefined) {
      outerDecls.push(`max-width: ${ov.maxWidthPx}px !important;`);
    }
    if (ov.heightPx !== undefined) {
      outerDecls.push(`height: ${ov.heightPx}px !important;`);
    }
    if (ov.minHeightPx !== undefined) {
      outerDecls.push(`min-height: ${ov.minHeightPx}px !important;`);
    }
    if (ov.marginTopPx !== undefined) {
      outerDecls.push(`margin-top: ${ov.marginTopPx}px !important;`);
    }
    if (ov.marginBottomPx !== undefined) {
      outerDecls.push(`margin-bottom: ${ov.marginBottomPx}px !important;`);
    }
    if (ov.colSpan === 'full') {
      outerDecls.push('grid-column: 1 / -1 !important;');
    } else if (ov.colSpan && ov.colSpan !== 'auto') {
      outerDecls.push(`grid-column: span ${ov.colSpan} / span ${ov.colSpan} !important;`);
    }
    if (ov.order !== undefined) {
      outerDecls.push(`order: ${ov.order} !important;`);
    }
    if (
      ov.offsetXPx !== undefined ||
      ov.offsetYPx !== undefined ||
      ov.scale !== undefined
    ) {
      const ox = ov.offsetXPx ?? 0;
      const oy = ov.offsetYPx ?? 0;
      const sc = ov.scale ?? 1;
      outerDecls.push(`transform: translate(${ox}px, ${oy}px) scale(${sc}) !important;`);
    }
    if (ov.hidden === true) {
      outerDecls.push('display: none !important;');
    }
    if (ov.fontFamily === 'display') {
      outerDecls.push('font-family: var(--spa-font-display) !important;');
    } else if (ov.fontFamily === 'ui') {
      outerDecls.push('font-family: var(--spa-font-ui) !important;');
    } else if (ov.fontFamily === 'mono') {
      outerDecls.push('font-family: var(--spa-font-mono) !important;');
    }
    if (ov.fontSizePx !== undefined) {
      outerDecls.push(`font-size: ${ov.fontSizePx}px !important;`);
    }
    if (ov.fontWeight !== undefined) {
      outerDecls.push(`font-weight: ${ov.fontWeight} !important;`);
    }
    if (ov.letterSpacingEm !== undefined) {
      outerDecls.push(`letter-spacing: ${ov.letterSpacingEm}em !important;`);
    }
    if (ov.textColor) {
      outerDecls.push(`color: ${ov.textColor} !important;`);
    }

    // Chamfer-shell-safe padding, gap, backgroundColor, and borderColor routing
    if (ov.paddingPx !== undefined) {
      plainOnlyDecls.push(`padding: ${ov.paddingPx}px !important;`);
      chamferBodyDecls.push(`padding: ${ov.paddingPx}px !important;`);
    }
    if (ov.gapPx !== undefined) {
      plainOnlyDecls.push(`gap: ${ov.gapPx}px !important;`);
      chamferBodyDecls.push(`gap: ${ov.gapPx}px !important;`);
    }
    if (ov.backgroundColor) {
      plainOnlyDecls.push(`background-color: ${ov.backgroundColor} !important;`);
      chamferSurfaceDecls.push(`background: ${ov.backgroundColor} !important;`);
    }
    if (ov.borderColor) {
      plainOnlyDecls.push(`border-color: ${ov.borderColor} !important;`);
      chamferBorderDecls.push(`background-color: ${ov.borderColor} !important;`);
    }

    if (outerDecls.length > 0) {
      chunks.push(`${sel} { ${outerDecls.join(' ')} }`);
    }
    if (plainOnlyDecls.length > 0) {
      chunks.push(`${sel}:not([data-ui-kind="chamfer-shell"]) { ${plainOnlyDecls.join(' ')} }`);
    }
    if (chamferBorderDecls.length > 0) {
      chunks.push(`${sel}[data-ui-kind="chamfer-shell"] { ${chamferBorderDecls.join(' ')} }`);
    }
    if (chamferSurfaceDecls.length > 0) {
      chunks.push(
        `${sel}[data-ui-kind="chamfer-shell"] > [data-ui-surface="true"] { ${chamferSurfaceDecls.join(' ')} }`
      );
    }
    if (chamferBodyDecls.length > 0) {
      chunks.push(
        `${sel}[data-ui-kind="chamfer-shell"] > [data-ui-surface="true"] > [data-ui-body="true"], ${sel}[data-ui-kind="chamfer-shell"] > [data-ui-body="true"] { ${chamferBodyDecls.join(' ')} }`
      );
    }
  }

  return chunks.join('\n');
}

function syncElementOverrideStyleTag(cssText: string): void {
  if (typeof document === 'undefined') return;
  let el = document.getElementById(ELEMENT_STYLE_TAG_ID) as HTMLStyleElement | null;
  if (!cssText) {
    if (el) el.textContent = '';
    return;
  }
  if (!el) {
    el = document.createElement('style');
    el.id = ELEMENT_STYLE_TAG_ID;
    document.head.appendChild(el);
  }
  if (el.textContent !== cssText) {
    el.textContent = cssText;
  }
}

/**
 * Applies the active UI kit's modular asset CSS vars, global theme tokens, bounded layout
 * override CSS vars, and dynamic per-element `<style>` overrides.
 * When `peekOriginal` is true, temporarily clears theme, layout, and element overrides so
 * the admin can inspect the raw baseline UI.
 */
export function applyUiKitCssVars(
  kit: UiKitConfig | null,
  draftLayoutOverrides?: UiLayoutOverrides | null,
  draftThemeTokens?: UiThemeTokens | null,
  draftElementOverrides?: UiElementOverrides | null,
  peekOriginal = false
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const style = root.style;

  // 1. Modular Asset Slot CSS variables
  const surfaceSlot = kit?.slots?.surface_micro_texture;
  const surfaceUrl = resolveNarrativeMediaUrl(surfaceSlot?.assetUrl);
  style.setProperty(
    '--spa-kit-surface-texture',
    surfaceUrl ? `url("${escapeCssUrl(surfaceUrl)}")` : 'none'
  );
  style.setProperty(
    '--spa-kit-surface-texture-opacity',
    String(
      surfaceSlot
        ? clampNum(surfaceSlot.opacity, 0, 1, UI_KIT_SLOT_META.surface_micro_texture.defaultOpacity)
        : UI_KIT_SLOT_META.surface_micro_texture.defaultOpacity
    )
  );
  style.setProperty(
    '--spa-kit-surface-texture-blend',
    surfaceSlot?.blendMode && VALID_BLEND_MODES.has(surfaceSlot.blendMode)
      ? surfaceSlot.blendMode
      : 'normal'
  );

  const headerSlot = kit?.slots?.panel_header_plate;
  const headerUrl = resolveNarrativeMediaUrl(headerSlot?.assetUrl);
  style.setProperty(
    '--spa-kit-header-plate',
    headerUrl ? `url("${escapeCssUrl(headerUrl)}")` : 'none'
  );
  style.setProperty(
    '--spa-kit-header-plate-opacity',
    String(
      headerSlot
        ? clampNum(headerSlot.opacity, 0, 1, UI_KIT_SLOT_META.panel_header_plate.defaultOpacity)
        : UI_KIT_SLOT_META.panel_header_plate.defaultOpacity
    )
  );

  const buttonSlot = kit?.slots?.button_bezel_9slice;
  const buttonUrl = resolveNarrativeMediaUrl(buttonSlot?.assetUrl);
  style.setProperty(
    '--spa-kit-button-bezel',
    buttonUrl ? `url("${escapeCssUrl(buttonUrl)}")` : 'none'
  );
  style.setProperty(
    '--spa-kit-button-slice',
    String(
      buttonSlot
        ? Math.round(
            clampNum(
              buttonSlot.sliceInsetPx,
              0,
              128,
              UI_KIT_SLOT_META.button_bezel_9slice.defaultSlicePx
            )
          )
        : UI_KIT_SLOT_META.button_bezel_9slice.defaultSlicePx
    )
  );
  style.setProperty(
    '--spa-kit-button-bezel-opacity',
    String(
      buttonSlot
        ? clampNum(buttonSlot.opacity, 0, 1, UI_KIT_SLOT_META.button_bezel_9slice.defaultOpacity)
        : UI_KIT_SLOT_META.button_bezel_9slice.defaultOpacity
    )
  );

  const wellSlot = kit?.slots?.well_bezel_9slice;
  const wellUrl = resolveNarrativeMediaUrl(wellSlot?.assetUrl);
  style.setProperty('--spa-kit-well-bezel', wellUrl ? `url("${escapeCssUrl(wellUrl)}")` : 'none');
  style.setProperty(
    '--spa-kit-well-slice',
    String(
      wellSlot
        ? Math.round(
            clampNum(
              wellSlot.sliceInsetPx,
              0,
              128,
              UI_KIT_SLOT_META.well_bezel_9slice.defaultSlicePx
            )
          )
        : UI_KIT_SLOT_META.well_bezel_9slice.defaultSlicePx
    )
  );
  style.setProperty(
    '--spa-kit-well-bezel-opacity',
    String(
      wellSlot
        ? clampNum(wellSlot.opacity, 0, 1, UI_KIT_SLOT_META.well_bezel_9slice.defaultOpacity)
        : UI_KIT_SLOT_META.well_bezel_9slice.defaultOpacity
    )
  );

  if (buttonUrl) root.dataset.spaKitButtonBezel = '1';
  else delete root.dataset.spaKitButtonBezel;

  if (wellUrl) root.dataset.spaKitWellBezel = '1';
  else delete root.dataset.spaKitWellBezel;

  if (headerUrl) root.dataset.spaKitHeaderPlate = '1';
  else delete root.dataset.spaKitHeaderPlate;

  if (surfaceUrl) root.dataset.spaKitSurfaceTexture = '1';
  else delete root.dataset.spaKitSurfaceTexture;

  // 2. Global Theme Tokens (--spa-* colors + bundled @fontsource font stacks)
  const effectiveTheme: UiThemeTokens = peekOriginal
    ? {}
    : draftThemeTokens ?? kit?.themeTokens ?? {};

  for (const meta of UI_THEME_COLOR_TOKENS) {
    const val = effectiveTheme[meta.key];
    if (isSafeCssColor(val)) {
      style.setProperty(meta.cssVar, val.trim());
    } else {
      style.removeProperty(meta.cssVar);
    }
  }
  if (isSafeCssColor(effectiveTheme.surfaceBulkhead)) {
    root.dataset.spaThemeBulkhead = '1';
  } else {
    delete root.dataset.spaThemeBulkhead;
  }

  for (const meta of UI_THEME_FONT_TOKENS) {
    const val = effectiveTheme[meta.key];
    if (typeof val === 'string' && val.trim() in BUNDLED_FONT_STACKS) {
      style.setProperty(meta.cssVar, BUNDLED_FONT_STACKS[val.trim()]);
    } else {
      style.removeProperty(meta.cssVar);
    }
  }

  // 3. Legacy 6-Region Layout Overrides
  const effectiveLayout: UiLayoutOverrides = peekOriginal
    ? {}
    : draftLayoutOverrides ?? kit?.layoutOverrides ?? {};

  for (const regionKey of UI_LAYOUT_REGION_KEYS) {
    const reg = effectiveLayout[regionKey];
    for (const field of UI_LAYOUT_REGION_META[regionKey].fields) {
      const rawVal = reg?.[field.key];
      if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
        const clamped = clampNum(rawVal, field.min, field.max, field.defaultValue);
        const formattedVal = field.integer
          ? String(Math.round(clamped))
          : String(Math.round(clamped * 1000) / 1000);
        style.setProperty(field.cssVar, `${formattedVal}${field.cssUnit}`);
      } else {
        style.removeProperty(field.cssVar);
      }
    }
  }

  // 4. Open Per-Element Overrides (<style id="spa-ui-element-overrides">)
  const effectiveElements: UiElementOverrides = peekOriginal
    ? {}
    : draftElementOverrides ?? kit?.elementOverrides ?? {};
  syncElementOverrideStyleTag(buildElementOverridesCss(effectiveElements));
}

/**
 * Fetches the active public UI kit silently; returns null on offline/error so existing CSS
 * fallbacks render with zero console noise.
 */
export async function fetchPublicActiveUiKit(
  apiBaseUrl: string,
  signal?: AbortSignal
): Promise<UiKitConfig | null> {
  const base = apiBaseUrl.replace(/\/+$/, '');
  try {
    const res = await fetch(`${base}/api/public/ui-kit/active`, {
      method: 'GET',
      signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<UiKitConfig>;
    return normalizeUiKit(data);
  } catch {
    return null;
  }
}

async function readApiError(res: Response, fallback: string): Promise<string> {
  try {
    const text = await res.text();
    return text.trim() || `${fallback} (HTTP ${res.status})`;
  } catch {
    return `${fallback} (HTTP ${res.status})`;
  }
}

export async function adminFetchUiKits(): Promise<UiKitConfig[]> {
  const base = getApiBaseUrl();
  const res = await fetch(`${base}/api/admin/ui-kits`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await readApiError(res, 'Failed to load UI kits'));
  }
  const data = (await res.json()) as Partial<UiKitConfig>[];
  return Array.isArray(data) ? data.map((k) => normalizeUiKit(k)) : [];
}

export async function adminCreateUiKit(payload: CreateUiKitPayload): Promise<UiKitConfig> {
  const base = getApiBaseUrl();
  const res = await fetch(`${base}/api/admin/ui-kits`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await readApiError(res, 'Failed to create UI kit'));
  }
  const data = (await res.json()) as Partial<UiKitConfig>;
  return normalizeUiKit(data);
}

export async function adminSaveUiKit(id: number, payload: SaveUiKitPayload): Promise<UiKitConfig> {
  const base = getApiBaseUrl();
  const res = await fetch(`${base}/api/admin/ui-kits/${id}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await readApiError(res, 'Failed to save UI kit'));
  }
  const data = (await res.json()) as Partial<UiKitConfig>;
  return normalizeUiKit(data);
}

export async function adminActivateUiKit(id: number): Promise<UiKitConfig> {
  const base = getApiBaseUrl();
  const res = await fetch(`${base}/api/admin/ui-kits/${id}/activate`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await readApiError(res, 'Failed to activate UI kit'));
  }
  const data = (await res.json()) as Partial<UiKitConfig>;
  return normalizeUiKit(data);
}

export async function adminDeleteUiKit(id: number): Promise<void> {
  const base = getApiBaseUrl();
  const res = await fetch(`${base}/api/admin/ui-kits/${id}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await readApiError(res, 'Failed to delete UI kit'));
  }
}

export interface UiKitStoreState {
  activeKit: UiKitConfig | null;
  liveTunerOpen: boolean;
  highlightedRegion: UiLayoutRegionKey | null;
  pickMode: boolean;
  selectedElementId: string | null;
  peekOriginal: boolean;
  draftLayoutOverrides: UiLayoutOverrides | null;
  draftThemeTokens: UiThemeTokens | null;
  draftElementOverrides: UiElementOverrides | null;

  setActiveKit: (kit: UiKitConfig | null) => void;
  hydrateActiveUiKit: () => Promise<UiKitConfig | null>;

  toggleLiveTuner: () => void;
  setLiveTunerOpen: (open: boolean) => void;
  setHighlightedRegion: (region: UiLayoutRegionKey | null) => void;
  setPickMode: (active: boolean) => void;
  selectElement: (uiId: string | null) => void;
  setPeekOriginal: (peeking: boolean) => void;

  patchDraftLayoutRegion: (
    region: UiLayoutRegionKey,
    patch: Partial<UiLayoutRegionConfig>
  ) => void;
  resetDraftLayoutRegion: (region: UiLayoutRegionKey) => void;

  patchDraftThemeToken: (key: UiThemeTokenKey, value: string | undefined) => void;
  resetDraftThemeTokens: () => void;

  patchDraftElement: (uiId: string, patch: Partial<UiElementOverride>) => void;
  resetDraftElement: (uiId: string) => void;

  discardAllDrafts: () => void;
  discardDraftLayout: () => void;
  commitAllDrafts: () => Promise<UiKitConfig>;
  commitDraftLayout: () => Promise<UiKitConfig>;
}

let activeHydrateAbort: AbortController | null = null;

function applyCurrentStoreState(s: UiKitStoreState): void {
  applyUiKitCssVars(
    s.activeKit,
    s.draftLayoutOverrides,
    s.draftThemeTokens,
    s.draftElementOverrides,
    s.peekOriginal
  );
}

export const useUiKitStore = create<UiKitStoreState>((set, get) => ({
  activeKit: null,
  liveTunerOpen: false,
  highlightedRegion: null,
  pickMode: false,
  selectedElementId: null,
  peekOriginal: false,
  draftLayoutOverrides: null,
  draftThemeTokens: null,
  draftElementOverrides: null,

  setActiveKit: (kit) => {
    set({ activeKit: kit });
    applyCurrentStoreState(get());
  },

  hydrateActiveUiKit: async () => {
    if (activeHydrateAbort) {
      activeHydrateAbort.abort();
    }
    const controller = new AbortController();
    activeHydrateAbort = controller;
    const kit = await fetchPublicActiveUiKit(getApiBaseUrl(), controller.signal);
    if (controller.signal.aborted) {
      return null;
    }
    if (kit) {
      set({ activeKit: kit });
      applyCurrentStoreState(get());
    }
    return kit;
  },

  toggleLiveTuner: () => {
    const nextOpen = !get().liveTunerOpen;
    if (!nextOpen) {
      applyLayoutHighlightAttr(null);
      set({ liveTunerOpen: false, highlightedRegion: null, pickMode: false, peekOriginal: false });
      applyCurrentStoreState(get());
    } else {
      set({ liveTunerOpen: true });
    }
  },

  setLiveTunerOpen: (open) => {
    if (!open) {
      applyLayoutHighlightAttr(null);
      set({ liveTunerOpen: false, highlightedRegion: null, pickMode: false, peekOriginal: false });
      applyCurrentStoreState(get());
    } else {
      set({ liveTunerOpen: true });
    }
  },

  setHighlightedRegion: (region) => {
    applyLayoutHighlightAttr(region);
    set({ highlightedRegion: region });
  },

  setPickMode: (active) => {
    set({ pickMode: active });
  },

  selectElement: (uiId) => {
    set({ selectedElementId: uiId });
  },

  setPeekOriginal: (peeking) => {
    if (get().peekOriginal === peeking) return;
    set({ peekOriginal: peeking });
    applyCurrentStoreState(get());
  },

  patchDraftLayoutRegion: (region, patch) => {
    const st = get();
    const base = cloneLayoutOverrides(st.draftLayoutOverrides ?? st.activeKit?.layoutOverrides);
    const mergedRegion: UiLayoutRegionConfig = {
      ...(base[region] ?? {}),
      ...patch,
    };

    const cleanedRegion: UiLayoutRegionConfig = {};
    let hasAny = false;
    for (const field of UI_LAYOUT_REGION_META[region].fields) {
      const v = mergedRegion[field.key];
      if (typeof v === 'number' && Number.isFinite(v)) {
        cleanedRegion[field.key] = v;
        hasAny = true;
      }
    }

    if (hasAny) {
      base[region] = cleanedRegion;
    } else {
      delete base[region];
    }

    set({ draftLayoutOverrides: base });
    applyCurrentStoreState(get());
  },

  resetDraftLayoutRegion: (region) => {
    const st = get();
    const nextDraft = cloneLayoutOverrides(st.draftLayoutOverrides ?? st.activeKit?.layoutOverrides);
    delete nextDraft[region];
    set({ draftLayoutOverrides: nextDraft });
    applyCurrentStoreState(get());
  },

  patchDraftThemeToken: (key, value) => {
    const st = get();
    const nextTheme = cloneThemeTokens(st.draftThemeTokens ?? st.activeKit?.themeTokens);
    if (!value || !value.trim()) {
      delete nextTheme[key];
    } else {
      nextTheme[key] = value.trim();
    }
    set({ draftThemeTokens: nextTheme });
    applyCurrentStoreState(get());
  },

  resetDraftThemeTokens: () => {
    set({ draftThemeTokens: {} });
    applyCurrentStoreState(get());
  },

  patchDraftElement: (uiId, patch) => {
    if (!VALID_UI_ID_RE.test(uiId)) return;
    const st = get();
    const nextElements = cloneElementOverrides(
      st.draftElementOverrides ?? st.activeKit?.elementOverrides
    );
    const merged: Partial<UiElementOverride> = {
      ...(nextElements[uiId] ?? {}),
      ...patch,
    };
    const cleaned = cleanElementOverride(merged);
    if (Object.keys(cleaned).length > 0) {
      nextElements[uiId] = cleaned;
    } else {
      delete nextElements[uiId];
    }
    set({ draftElementOverrides: nextElements });
    applyCurrentStoreState(get());
  },

  resetDraftElement: (uiId) => {
    const st = get();
    const nextElements = cloneElementOverrides(
      st.draftElementOverrides ?? st.activeKit?.elementOverrides
    );
    delete nextElements[uiId];
    set({ draftElementOverrides: nextElements });
    applyCurrentStoreState(get());
  },

  discardAllDrafts: () => {
    set({
      draftLayoutOverrides: null,
      draftThemeTokens: null,
      draftElementOverrides: null,
      peekOriginal: false,
    });
    applyCurrentStoreState(get());
  },

  discardDraftLayout: () => {
    get().discardAllDrafts();
  },

  commitAllDrafts: async () => {
    const st = get();
    if (!st.activeKit || st.activeKit.id <= 0) {
      throw new Error(
        'No persisted active UI kit found in PostgreSQL. Apply migrations 050-052 and reload.'
      );
    }
    const mergedLayout = cloneLayoutOverrides(
      st.draftLayoutOverrides ?? st.activeKit.layoutOverrides
    );
    const mergedTheme = cloneThemeTokens(st.draftThemeTokens ?? st.activeKit.themeTokens);
    const mergedElements = cloneElementOverrides(
      st.draftElementOverrides ?? st.activeKit.elementOverrides
    );

    const saved = await adminSaveUiKit(st.activeKit.id, {
      name: st.activeKit.name,
      slots: st.activeKit.slots,
      layoutOverrides: mergedLayout,
      themeTokens: mergedTheme,
      elementOverrides: mergedElements,
    });
    set({
      activeKit: saved,
      draftLayoutOverrides: null,
      draftThemeTokens: null,
      draftElementOverrides: null,
      peekOriginal: false,
    });
    applyCurrentStoreState(get());
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(UI_KIT_UPDATED_EVENT));
    }
    return saved;
  },

  commitDraftLayout: async () => {
    return get().commitAllDrafts();
  },
}));
