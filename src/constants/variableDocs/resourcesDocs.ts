// src/constants/variableDocs/resourcesDocs.ts
// TAB 2: RESOURCES (SPAAdminDashboard)
import { ADMIN_CONFIG_TAB_LABELS, type VariableDoc } from './types';

export const RESOURCES_DOCS: readonly VariableDoc[] = [
  // =========================================================================
  // TAB 2: RESOURCES (SPAAdminDashboard)
  // =========================================================================
  {
    id: 'res.colorHex',
    key: 'colorHex',
    label: 'Color',
    tab: 'resources',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.resources,
    section: '2.0 Dollar Resource Tiers',
    range: 'Hex Color',
    impact:
      "Visual tint and glow color used for this resource's nodes, indicators, and Field Manual badge.",
  },
  {
    id: 'res.displayName',
    key: 'displayName',
    label: 'Display Name',
    tab: 'resources',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.resources,
    section: '2.0 Dollar Resource Tiers',
    range: 'Text',
    impact: 'Player-facing name of the resource tier.',
  },
  {
    id: 'res.tier',
    key: 'tier',
    label: 'Rarity Tier',
    tab: 'resources',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.resources,
    section: '2.0 Dollar Resource Tiers',
    range: 'common | mid | rare',
    impact: 'Rarity classification shown in UI badges and used to group resource value tiers.',
  },
  {
    id: 'res.tierRank',
    key: 'tierRank',
    label: 'Rank (1–99)',
    tab: 'resources',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.resources,
    section: '2.0 Dollar Resource Tiers',
    range: 'Integer (1–99)',
    impact:
      'Numeric hierarchy rank determining sort order and relative economic tier (1 = lowest).',
  },
  {
    id: 'res.dollarValuePerUnit',
    key: 'dollarValuePerUnit',
    label: '$/Unit',
    tab: 'resources',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.resources,
    section: '2.0 Dollar Resource Tiers',
    range: 'Integer (>= 1)',
    impact: 'Dollar value earned for each unit of this resource harvested and offloaded.',
  },
  {
    id: 'res.yieldPerSec',
    key: 'yieldPerSec',
    label: 'Yield/s',
    tab: 'resources',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.resources,
    section: '2.0 Dollar Resource Tiers',
    range: 'Integer (>= 1)',
    impact:
      'Base extraction rate in units per second before harvester and specialty multipliers are applied.',
  },
  {
    id: 'res.maxCargoValue',
    key: 'maxCargoValue',
    label: 'Max Cargo ($)',
    tab: 'resources',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.resources,
    section: '2.0 Dollar Resource Tiers',
    range: 'Integer (>= 10, step 10)',
    impact:
      'Maximum dollar value of this resource that can be extracted/packed per full cargo load.',
  },
  {
    id: 'res.spawnWeight',
    key: 'spawnWeight',
    label: 'Spawn Wt',
    tab: 'resources',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.resources,
    section: '2.0 Dollar Resource Tiers',
    range: 'Integer (1–500)',
    impact:
      'Relative probability weight when the arena rolls which resource type spawns on an eligible celestial object.',
  },
  {
    id: 'res.harvesterUnitClass',
    key: 'harvesterUnitClass',
    label: 'Required Harvester',
    tab: 'resources',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.resources,
    section: '2.0 Dollar Resource Tiers',
    range: 'Harvester Unit Selector',
    impact:
      'Designates the ONLY harvester hull allowed to mine this resource node. Other harvester classes strictly ignore it.',
  },
  {
    id: 'res.allowedObjectTypes',
    key: 'allowedObjectTypes',
    label: 'Allowed Celestial Archetypes',
    tab: 'resources',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.resources,
    section: '2.0 Dollar Resource Tiers',
    range: 'Multi-toggle (EnvObjectType[])',
    impact:
      'Restricts which celestial object types (asteroids, nebulae, etc.) are allowed to host this resource tier.',
  },
  {
    id: 'res.imageAssetKey',
    key: 'imageAssetKey',
    label: 'Resource Image (MinIO)',
    tab: 'resources',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.resources,
    section: '2.0 Dollar Resource Tiers',
    range: 'MinIO Asset Path (PNG/WebP)',
    impact:
      'Optional resource icon uploaded via the shared MinIO image pipeline (auto WebP + thumbnail) and displayed across the Field Manual, Map Builder, and Map Picker.',
  },
];
