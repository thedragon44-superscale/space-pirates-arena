// src/components/admin/cosmeticKitStudio/cosmeticStudioUtils.ts
// Shared types, select/segmented options, CSS constants, and draft factory for PilotCosmeticKitStudio.

import type { PilotProfile } from '../../../services/pilotAdminService';
import type { SPACosmeticKit } from '../../../services/spaService';
import {
  type SPACosmeticKitExtendedFX,
  defaultSPACosmeticKitExtendedFX,
} from '../../../renderer/webgl2/cosmeticKitLut';
import type { TacticalSelectOption } from '@/components/admin/ui';
import {
  CARD_BG_PRESETS,
  CARD_FRAME_PRESETS,
  CARD_OVERLAY_PRESETS,
  DEATH_FX_STYLES,
  DECAL_TYPES,
  FINISH_MODES,
  MUZZLE_STYLES,
  PROJ_STYLES,
  RARITIES,
  SHIELD_CREST_COLOR_MODES,
  SHIELD_CREST_MODES,
  SHIELD_CREST_SOURCES,
  SHIELD_IMPACT_STYLES,
  SHIELD_PATTERNS,
  TRAIL_STYLES,
  WEAR_TINT_MODES,
} from '@/constants/cosmeticKitPresets';

export function createDefaultCosmeticKitDraft(
  pilot: Partial<PilotProfile>
): SPACosmeticKit {
  const baseSlug = (pilot.slug || pilot.name || 'pilot')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return {
    id: 0,
    wireId: 0,
    slug: `${baseSlug || 'pilot'}_kit`,
    displayName: pilot.name ? `${pilot.name} Signature Kit` : 'Signature Cosmetic Kit',
    rarity: 'rare',
    teamFactionKey: '',
    primaryHex: '#22d3ee',
    secondaryHex: '#0f172a',
    emissiveHex: '#38bdf8',
    emissiveGain: 1.25,
    roughnessBias: 0.0,
    metallicBias: 0.0,
    finishMode: 0,
    patternType: 0,
    patternKey: 'luma_split',
    patternScale: 1.0,
    animSpeed: 0.0,
    wearAmount: 0.0,
    glbAssetUrl: '',
    shieldPattern: 0,
    shieldHexScale: 1.0,
    shieldPulseSpeed: 1.0,
    shieldFresnelPower: 2.4,
    shieldImpactHex: '#f8fafc',
    trailCoreHex: '#e0f2fe',
    trailOuterHex: '#22d3ee',
    trailWidthScale: 1.0,
    trailLengthScale: 1.0,
    trailStyle: 0,
    projCoreHex: '#ffffff',
    projGlowHex: '#38bdf8',
    tracerHex: '#38bdf8',
    muzzleHex: '#fbbf24',
    explosionHex: '#fb923c',
    cardBgPreset: 'nebula',
    cardBgHex1: '#0ea5e9',
    cardBgHex2: '#0f172a',
    cardOverlayPreset: 'holo_foil',
    cardFramePreset: 'rare_anodized',
    cardFoilIntensity: 0.35,
    extendedFx: defaultSPACosmeticKitExtendedFX(),
    isActive: true,
  };
}

export type StudioTab = 'kit' | 'hull' | 'shield' | 'trail' | 'combat' | 'card';

export interface KitTabUpdateProps {
  draftKit: SPACosmeticKit;
  fx: SPACosmeticKitExtendedFX;
  updateField: <K extends keyof SPACosmeticKit>(key: K, val: SPACosmeticKit[K]) => void;
  updateFx: <K extends keyof SPACosmeticKitExtendedFX>(
    key: K,
    val: SPACosmeticKitExtendedFX[K]
  ) => void;
}

export const STUDIO_TAB_OPTIONS: ReadonlyArray<{ value: StudioTab; label: string }> = [
  { value: 'kit', label: 'KIT' },
  { value: 'hull', label: 'HULL' },
  { value: 'shield', label: 'SHIELD' },
  { value: 'trail', label: 'TRAIL' },
  { value: 'combat', label: 'FX' },
  { value: 'card', label: 'CARD' },
];

export const RARITY_SEGMENT_OPTIONS = RARITIES.map((r) => ({
  value: r,
  label: r.slice(0, 4).toUpperCase(),
  title: r.toUpperCase(),
}));

export const CREST_SOURCE_SEGMENT_OPTIONS = SHIELD_CREST_SOURCES.map((s) => ({
  value: s.value,
  label: s.value === 'none' ? 'OFF' : s.value === 'faction' ? 'TEAM' : 'CUSTOM',
  title: s.label,
}));

export const toNumericSelectOpts = (
  items: ReadonlyArray<{ readonly value: number; readonly label: string }>
): TacticalSelectOption[] => items.map((i) => ({ value: String(i.value), label: i.label }));

export const toStringSelectOpts = (
  items: ReadonlyArray<{ readonly value: string; readonly label: string }>
): TacticalSelectOption[] => items.map((i) => ({ value: i.value, label: i.label }));

export const FINISH_OPTS = toNumericSelectOpts(FINISH_MODES);
export const DECAL_OPTS = toNumericSelectOpts(DECAL_TYPES);
export const WEAR_TINT_OPTS = toNumericSelectOpts(WEAR_TINT_MODES);
export const SHIELD_PATTERN_OPTS = toNumericSelectOpts(SHIELD_PATTERNS);
export const SHIELD_IMPACT_OPTS = toNumericSelectOpts(SHIELD_IMPACT_STYLES);
export const SHIELD_CREST_MODE_OPTS = toNumericSelectOpts(SHIELD_CREST_MODES);
export const SHIELD_CREST_COLOR_OPTS = toNumericSelectOpts(SHIELD_CREST_COLOR_MODES);
export const TRAIL_STYLE_OPTS = toNumericSelectOpts(TRAIL_STYLES);
export const PROJ_STYLE_OPTS = toNumericSelectOpts(PROJ_STYLES);
export const MUZZLE_STYLE_OPTS = toNumericSelectOpts(MUZZLE_STYLES);
export const DEATH_FX_OPTS = toNumericSelectOpts(DEATH_FX_STYLES);
export const CARD_BG_OPTS = toStringSelectOpts(CARD_BG_PRESETS);
export const CARD_OVERLAY_OPTS = toStringSelectOpts(CARD_OVERLAY_PRESETS);
export const CARD_FRAME_OPTS = toStringSelectOpts(CARD_FRAME_PRESETS);

export const DECK_INPUT_CLS =
  'w-full h-7 px-2 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-obsidian)] font-mono text-[11px] text-[var(--spa-text-primary)] focus:outline-none focus:border-[var(--spa-cyan)] spa-snap';
