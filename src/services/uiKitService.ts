// src/services/uiKitService.ts
// Public hydration, Admin CRUD API client, Zustand store, and CSS custom-property applicator
// for the Modular UI Kit System (6 core asset slots + 6 bounded layout override regions
// + Pop-Out Live Layout Tuner draft preview state).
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
}

export const UI_KIT_UPDATED_EVENT = 'spa:ui-kit-updated';

const VALID_BLEND_MODES = new Set<string>(['normal', 'screen', 'overlay', 'multiply']);

function clampNum(v: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, v));
}

function escapeCssUrl(url: string): string {
  return url.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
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

/**
 * Applies the active UI kit's asset CSS variables AND bounded layout override CSS variables
 * to document.documentElement. Unset layout values call removeProperty() so native CSS/Tailwind
 * defaults remain 100% pixel-identical.
 */
export function applyUiKitCssVars(
  kit: UiKitConfig | null,
  draftLayoutOverrides?: UiLayoutOverrides | null
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const style = root.style;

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

  // Attribute markers allow CSS-only targets (.spa-btn-deck, .spa-surface-well, sticky bars)
  // to stay 100% untouched when no asset is assigned to a slot.
  if (buttonUrl) {
    root.dataset.spaKitButtonBezel = '1';
  } else {
    delete root.dataset.spaKitButtonBezel;
  }
  if (wellUrl) {
    root.dataset.spaKitWellBezel = '1';
  } else {
    delete root.dataset.spaKitWellBezel;
  }
  if (headerUrl) {
    root.dataset.spaKitHeaderPlate = '1';
  } else {
    delete root.dataset.spaKitHeaderPlate;
  }
  if (surfaceUrl) {
    root.dataset.spaKitSurfaceTexture = '1';
  } else {
    delete root.dataset.spaKitSurfaceTexture;
  }

  // Layout & dimension overrides (draft overrides live kit while scrubbing in the pop-out tuner)
  const effectiveLayout: UiLayoutOverrides = draftLayoutOverrides ?? kit?.layoutOverrides ?? {};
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
  draftLayoutOverrides: UiLayoutOverrides | null;
  setActiveKit: (kit: UiKitConfig | null) => void;
  hydrateActiveUiKit: () => Promise<UiKitConfig | null>;
  toggleLiveTuner: () => void;
  setLiveTunerOpen: (open: boolean) => void;
  setHighlightedRegion: (region: UiLayoutRegionKey | null) => void;
  patchDraftLayoutRegion: (
    region: UiLayoutRegionKey,
    patch: Partial<UiLayoutRegionConfig>
  ) => void;
  resetDraftLayoutRegion: (region: UiLayoutRegionKey) => void;
  discardDraftLayout: () => void;
  commitDraftLayout: () => Promise<UiKitConfig>;
}

let activeHydrateAbort: AbortController | null = null;

export const useUiKitStore = create<UiKitStoreState>((set, get) => ({
  activeKit: null,
  liveTunerOpen: false,
  highlightedRegion: null,
  draftLayoutOverrides: null,

  setActiveKit: (kit) => {
    const draft = get().draftLayoutOverrides;
    applyUiKitCssVars(kit, draft);
    set({ activeKit: kit });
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
      const draft = get().draftLayoutOverrides;
      applyUiKitCssVars(kit, draft);
      set({ activeKit: kit });
    }
    return kit;
  },

  toggleLiveTuner: () => {
    const nextOpen = !get().liveTunerOpen;
    if (!nextOpen) {
      applyLayoutHighlightAttr(null);
      set({ liveTunerOpen: false, highlightedRegion: null });
    } else {
      set({ liveTunerOpen: true });
    }
  },

  setLiveTunerOpen: (open) => {
    if (!open) {
      applyLayoutHighlightAttr(null);
      set({ liveTunerOpen: false, highlightedRegion: null });
    } else {
      set({ liveTunerOpen: true });
    }
  },

  setHighlightedRegion: (region) => {
    applyLayoutHighlightAttr(region);
    set({ highlightedRegion: region });
  },

  patchDraftLayoutRegion: (region, patch) => {
    const { activeKit, draftLayoutOverrides } = get();
    const base = cloneLayoutOverrides(draftLayoutOverrides ?? activeKit?.layoutOverrides);
    const mergedRegion: UiLayoutRegionConfig = {
      ...(base[region] ?? {}),
      ...patch,
    };

    // Strip undefined keys so unset fields fall back cleanly to CSS defaults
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

    applyUiKitCssVars(activeKit, base);
    set({ draftLayoutOverrides: base });
  },

  resetDraftLayoutRegion: (region) => {
    const { activeKit, draftLayoutOverrides } = get();
    const nextDraft = cloneLayoutOverrides(draftLayoutOverrides ?? activeKit?.layoutOverrides);
    delete nextDraft[region];
    applyUiKitCssVars(activeKit, nextDraft);
    set({ draftLayoutOverrides: nextDraft });
  },

  discardDraftLayout: () => {
    const { activeKit } = get();
    applyUiKitCssVars(activeKit, null);
    set({ draftLayoutOverrides: null });
  },

  commitDraftLayout: async () => {
    const { activeKit, draftLayoutOverrides } = get();
    if (!activeKit || activeKit.id <= 0) {
      throw new Error(
        'No persisted active UI kit found in PostgreSQL. Apply migration 050/051 and reload.'
      );
    }
    const merged = cloneLayoutOverrides(draftLayoutOverrides ?? activeKit.layoutOverrides);
    const saved = await adminSaveUiKit(activeKit.id, {
      name: activeKit.name,
      slots: activeKit.slots,
      layoutOverrides: merged,
    });
    applyUiKitCssVars(saved, null);
    set({ activeKit: saved, draftLayoutOverrides: null });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(UI_KIT_UPDATED_EVENT));
    }
    return saved;
  },
}));
