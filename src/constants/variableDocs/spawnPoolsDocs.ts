// src/constants/variableDocs/spawnPoolsDocs.ts
// TAB 4: MAP SPAWN POOLS (SpacePiratesArenaMapPoolPanel)
import { ADMIN_CONFIG_TAB_LABELS, type VariableDoc } from './types';

export const SPAWN_POOLS_DOCS: readonly VariableDoc[] = [
  // =========================================================================
  // TAB 4: MAP SPAWN POOLS (SpacePiratesArenaMapPoolPanel)
  // =========================================================================
  {
    id: 'pool.maxFloatingObjects',
    key: 'maxFloatingObjects',
    label: 'Max Floaters',
    tab: 'spawn-pools',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['spawn-pools'],
    section: '4.1 Map-Level Floating Settings',
    range: 'Integer (0–30)',
    impact:
      'Maximum number of drifting environmental objects allowed on this Arena map simultaneously (0 = static landmarks only).',
  },
  {
    id: 'pool.floatSpawnIntervalSec',
    key: 'floatSpawnIntervalSec',
    label: 'Spawn Interval (s)',
    tab: 'spawn-pools',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['spawn-pools'],
    section: '4.1 Map-Level Floating Settings',
    range: 'Integer (1–300)',
    impact:
      'Seconds between server attempts to spawn a new floating object when below maxFloatingObjects.',
  },
  {
    id: 'pool.blueprintId',
    key: 'blueprintId',
    label: 'Blueprint',
    tab: 'spawn-pools',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['spawn-pools'],
    section: '4.2 Per-Blueprint Pool Entry Settings',
    range: 'Env Blueprint Selector',
    impact:
      'The environmental object blueprint (asteroid, nebula, rift, etc.) eligible to drift across this map.',
  },
  {
    id: 'pool.spawnWeight',
    key: 'spawnWeight',
    label: 'Wt',
    tab: 'spawn-pools',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['spawn-pools'],
    section: '4.2 Per-Blueprint Pool Entry Settings',
    range: 'Integer (1–500)',
    impact:
      'Relative weighted chance this blueprint is chosen when the map spawns a new floater.',
  },
  {
    id: 'pool.maxConcurrent',
    key: 'maxConcurrent',
    label: 'Max',
    tab: 'spawn-pools',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['spawn-pools'],
    section: '4.2 Per-Blueprint Pool Entry Settings',
    range: 'Integer (1–20)',
    impact:
      'Cap on how many simultaneous copies of this specific blueprint can exist on the map at once.',
  },
  {
    id: 'pool.scaleOverride',
    key: 'scaleOverride',
    label: 'Scale',
    tab: 'spawn-pools',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['spawn-pools'],
    section: '4.2 Per-Blueprint Pool Entry Settings',
    range: 'Float (0.20–3.00 or blank)',
    impact:
      "Overrides the blueprint's default physical size/collision scale for this map. Leave blank (auto) to use blueprint default.",
  },
  {
    id: 'pool.speedMin',
    key: 'speedMin',
    label: 'SpdMin',
    tab: 'spawn-pools',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['spawn-pools'],
    section: '4.2 Per-Blueprint Pool Entry Settings',
    range: 'Float (0–20 or blank)',
    impact:
      'Overrides the minimum drift velocity for spawned instances. Leave blank (auto) for blueprint default.',
  },
  {
    id: 'pool.speedMax',
    key: 'speedMax',
    label: 'SpdMax',
    tab: 'spawn-pools',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['spawn-pools'],
    section: '4.2 Per-Blueprint Pool Entry Settings',
    range: 'Float (0–20 or blank)',
    impact:
      'Overrides the maximum drift velocity for spawned instances. Leave blank (auto) for blueprint default.',
  },
  {
    id: 'pool.wraps',
    key: 'minWraps / maxWraps',
    label: 'Wraps (min – max)',
    tab: 'spawn-pools',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['spawn-pools'],
    section: '4.2 Per-Blueprint Pool Entry Settings',
    range: 'Integer (0–20 or blank)',
    impact:
      'Minimum and maximum number of times a drifting object wraps across arena edges before despawning.',
  },
  {
    id: 'pool.isEnabled',
    key: 'isEnabled',
    label: 'On',
    tab: 'spawn-pools',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['spawn-pools'],
    section: '4.2 Per-Blueprint Pool Entry Settings',
    range: 'Boolean',
    impact:
      "Temporarily enables or disables this blueprint in the map's spawn pool without deleting its tuning row.",
  },
];
