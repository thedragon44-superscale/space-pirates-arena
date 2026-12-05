// src/components/mapBuilder/blueprints/componentMeta.ts
import {
  EnvComponentKind,
  EnvComponentSpec,
  EnvObjectType,
} from '../../../services/envService';
export interface MapBuilderSelectOption {
  value: string;
  label: string;
  dotColor?: string;
  badge?: string;
  meta?: string;
}

export interface ComponentKindMeta {
  label: string;
  short: string;
  defaultRadius: number;
  defaultInnerRadius: number;
  defaultColor: string;
  isLegacy?: boolean;
}

export const COMPONENT_KIND_META: Record<EnvComponentKind, ComponentKindMeta> = {
  solid_rock: {
    label: 'Solid Rock',
    short: 'Rock',
    defaultRadius: 34,
    defaultInnerRadius: 0,
    defaultColor: '#64748b',
  },
  solid_core: {
    label: 'Solid Core',
    short: 'Core',
    defaultRadius: 74,
    defaultInnerRadius: 0,
    defaultColor: '#3b82f6',
  },
  cave_mouth: {
    label: 'Cave Mouth',
    short: 'Cave',
    defaultRadius: 24,
    defaultInnerRadius: 0,
    defaultColor: '#d97706',
  },
  crater_node: {
    label: 'Crater',
    short: 'Crater',
    defaultRadius: 20,
    defaultInnerRadius: 0,
    defaultColor: '#d97706',
  },
  gas_outer: {
    label: 'Gas Outer Layer',
    short: 'Gas Out',
    defaultRadius: 220,
    defaultInnerRadius: 187,
    defaultColor: '#c084fc',
  },
  gas_deep: {
    label: 'Gas Deep Layer',
    short: 'Gas Deep',
    defaultRadius: 187,
    defaultInnerRadius: 132,
    defaultColor: '#7e22ce',
  },
  gas_core: {
    label: 'Gas Core',
    short: 'Gas Core',
    defaultRadius: 132,
    defaultInnerRadius: 0,
    defaultColor: '#4c1d95',
  },
  nebula_blob: {
    label: 'Nebula Cloud',
    short: 'Nebula',
    defaultRadius: 82,
    defaultInnerRadius: 0,
    defaultColor: '#7c3aed',
  },
  rift_field: {
    label: 'Rift Field',
    short: 'Rift Fld',
    defaultRadius: 165,
    defaultInnerRadius: 42,
    defaultColor: '#38bdf8',
  },
  rift_core: {
    label: 'Rift Core',
    short: 'Rift Core',
    defaultRadius: 42,
    defaultInnerRadius: 0,
    defaultColor: '#0ea5e9',
  },
  comet_core: {
    label: 'Comet Core',
    short: 'Comet',
    defaultRadius: 22,
    defaultInnerRadius: 0,
    defaultColor: '#e0f2fe',
  },
  resource_node: {
    label: 'Legacy Resource Node',
    short: 'Legacy',
    defaultRadius: 30,
    defaultInnerRadius: 0,
    defaultColor: '#facc15',
    isLegacy: true,
  },
};

export const PLACEMENT_COMPONENT_KINDS: EnvComponentKind[] = [
  'solid_rock',
  'solid_core',
  'cave_mouth',
  'crater_node',
  'gas_outer',
  'gas_deep',
  'gas_core',
  'nebula_blob',
  'rift_field',
  'rift_core',
  'comet_core',
];

export const PLACEMENT_COMPONENT_OPTIONS: MapBuilderSelectOption[] = PLACEMENT_COMPONENT_KINDS.map(
  (kind) => {
    const meta = COMPONENT_KIND_META[kind];
    return {
      value: kind,
      label: meta.label,
      dotColor: meta.defaultColor,
      meta: `R${meta.defaultRadius}`,
    };
  }
);

export function defaultPlacementKindForArchetype(objectType: EnvObjectType): EnvComponentKind {
  switch (objectType) {
    case 'nebula_field':
      return 'nebula_blob';
    case 'major_world':
      return 'cave_mouth';
    case 'mineral_planetoid':
    case 'moon':
      return 'crater_node';
    case 'gas_giant':
      return 'gas_outer';
    case 'singularity_rift':
      return 'rift_core';
    case 'comet':
      return 'comet_core';
    default:
      return 'solid_rock';
  }
}

export function createComponentByKind(
  kind: EnvComponentKind,
  dx: number,
  dy: number,
  idx: number
): EnvComponentSpec {
  const meta = COMPONENT_KIND_META[kind] || COMPONENT_KIND_META.solid_rock;
  const isLegacyNode = kind === 'resource_node';
  return {
    id: `c${Date.now().toString(36)}_${idx}`,
    kind,
    dx,
    dy,
    radius: meta.defaultRadius,
    inner_radius: meta.defaultInnerRadius,
    is_node: isLegacyNode,
    slot_tier: isLegacyNode ? 'common' : null,
    pinned_resource: null,
    color_hex: meta.defaultColor,
    is_destructible: false,
  };
}

/** Finds a clean, non-overlapping coordinate along an expanding golden-angle spiral. */
export function findNextSpawnOffset(
  existing: EnvComponentSpec[],
  newRadius: number,
  maxOffset = 2400
): { dx: number; dy: number } {
  if (existing.length === 0) return { dx: 0, dy: 0 };
  const goldenAngle = 2.399963229728653; // ~137.5 deg
  const margin = 10;

  for (let step = 1; step <= 400; step++) {
    const dist = 58 + Math.sqrt(step) * 44;
    const angle = step * goldenAngle;
    const dx = Math.round(Math.cos(angle) * dist);
    const dy = Math.round(Math.sin(angle) * dist);
    if (Math.abs(dx) > maxOffset - 60 || Math.abs(dy) > maxOffset - 60) continue;

    const overlaps = existing.some(
      (c) => Math.hypot(c.dx - dx, c.dy - dy) < c.radius + newRadius + margin
    );
    if (!overlaps) return { dx, dy };
  }

  return {
    dx: Math.round(((existing.length * 47) % 400) - 200),
    dy: Math.round(((existing.length * 61) % 400) - 200),
  };
}
