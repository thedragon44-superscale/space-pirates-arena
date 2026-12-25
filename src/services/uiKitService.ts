// src/services/uiKitService.ts
// Public hydration, Admin CRUD API client, Zustand store, and CSS custom-property applicator
// for the Modular UI Kit System (6 core slots shared across Player Cockpit and Admin Workbench).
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
}

export interface CreateUiKitPayload {
  name: string;
  slug?: string;
  sourceKitId?: number;
}

export interface SaveUiKitPayload {
  name: string;
  slots: Partial<Record<UiKitSlotKey, UiKitSlotConfig>>;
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
  };
}

/**
 * Applies the active UI kit's CSS variables to document.documentElement.
 * Resets any unset slots cleanly to `none` so existing CSS UI renders identically.
 */
export function applyUiKitCssVars(kit: UiKitConfig | null): void {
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
  setActiveKit: (kit: UiKitConfig | null) => void;
  hydrateActiveUiKit: () => Promise<UiKitConfig | null>;
}

let activeHydrateAbort: AbortController | null = null;

export const useUiKitStore = create<UiKitStoreState>((set) => ({
  activeKit: null,
  setActiveKit: (kit) => {
    applyUiKitCssVars(kit);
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
      applyUiKitCssVars(kit);
      set({ activeKit: kit });
    }
    return kit;
  },
}));
