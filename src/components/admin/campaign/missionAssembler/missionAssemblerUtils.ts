// src/components/admin/campaign/missionAssembler/missionAssemblerUtils.ts
import type { CampaignAdminSnapshot } from '@/services/campaignAdminService';
import type { CampaignMission, Cutscene } from '@/services/campaignService';
import type { MapDefinition } from '@/services/mapService';
import type { PilotProfile, PilotRank } from '@/services/pilotAdminService';
import type { PilotPackConfig } from '@/services/pilotFleetService';
import type { SPARuleset, SPAUnitConfig } from '@/services/spaService';
import type {
  ContentScopeQuery,
  DevAuthorOption,
  LaneScope,
  LaneSortBy,
  MissionOverrideFieldDef,
} from '../../ui';

export interface MissionAssemblerPanelProps {
  snapshot: CampaignAdminSnapshot;
  maps: MapDefinition[];
  rulesets: SPARuleset[];
  units: Record<string, SPAUnitConfig>;
  fleetCommanders: PilotProfile[];
  ranks?: PilotRank[];
  packConfigs?: PilotPackConfig[];
  pickerCutscenes?: Cutscene[];
  refreshNonce?: number;
  onSnapshotUpdated: (next: CampaignAdminSnapshot) => void;
  onMediaRefresh?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  onLaunchTestMission: (missionId: number) => void;
  isAdmin?: boolean;
  laneScope?: LaneScope;
  onLaneScopeChange?: (next: LaneScope) => void;
  authorFilter?: number | null;
  onAuthorFilterChange?: (next: number | null) => void;
  sortBy?: LaneSortBy;
  onSortChange?: (next: LaneSortBy) => void;
  devAuthors?: DevAuthorOption[];
  scopeQuery?: ContentScopeQuery;
  onRefreshAll?: () => Promise<void>;
}

export const DEFAULT_SENTINEL = '__default__';

export function buildMissionOverrideFields(
  ruleset?: SPARuleset | null
): MissionOverrideFieldDef[] {
  return [
    {
      key: 'startingResource',
      label: 'Starting Capital',
      type: 'number',
      min: 50,
      max: 50000,
      step: 50,
      integer: true,
      unit: '$',
      defaultValue: ruleset?.startingResource ?? 1000,
      helpKey: 'startingResource',
    },
    {
      key: 'maxResourceMeter',
      label: 'Victory Capital Goal',
      type: 'number',
      min: 100,
      max: 100000,
      step: 100,
      integer: true,
      unit: '$',
      defaultValue: ruleset?.maxResourceMeter ?? 5000,
      helpKey: 'maxResourceMeter',
    },
    {
      key: 'matchTimeLimitSec',
      label: 'Time Limit (0=∞)',
      type: 'number',
      min: 0,
      max: 3600,
      step: 30,
      integer: true,
      unit: 's',
      defaultValue: ruleset?.matchTimeLimitSec ?? 0,
      helpKey: 'matchTimeLimitSec',
    },
    {
      key: 'enableCapitalVictory',
      label: 'Capital Goal Victory',
      type: 'boolean',
      defaultValue: ruleset?.enableCapitalVictory ?? true,
      helpKey: 'enableCapitalVictory',
    },
    {
      key: 'enableBaseDestructionVictory',
      label: 'Base Destruction Victory',
      type: 'boolean',
      defaultValue: ruleset?.enableBaseDestructionVictory ?? true,
    },
    {
      key: 'passiveCapitalPerSec',
      label: 'Passive Capital / sec',
      type: 'number',
      min: 0,
      max: 500,
      step: 5,
      integer: true,
      unit: '$/s',
      defaultValue: ruleset?.passiveCapitalPerSec ?? 0,
    },
  ];
}

export function cloneMission(m: CampaignMission): CampaignMission {
  return {
    ...m,
    allowedUnitClassIds: [...(m.allowedUnitClassIds || [])],
    rewardUnitClassIds: [...(m.rewardUnitClassIds || [])],
    rewardPackSlug: m.rewardPackSlug || '',
    rewardPackCount: m.rewardPackCount ?? 0,
    rewardCraftingResources: {
      tier1: m.rewardCraftingResources?.tier1 ?? 0,
      tier2: m.rewardCraftingResources?.tier2 ?? 0,
      tier3: m.rewardCraftingResources?.tier3 ?? 0,
    },
    missionOverridesJson: m.missionOverridesJson ? { ...m.missionOverridesJson } : {},
  };
}
