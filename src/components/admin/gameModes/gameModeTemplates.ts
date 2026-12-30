// src/components/admin/gameModes/gameModeTemplates.ts
// Blueprint templates, hydration defaults, and segmented-control option arrays for Game Modes.
import type {
  SPAGameMode,
  SPAGameModeBaseSpawnMode,
  SPAGameModeDeployOrigin,
  SPAGameModeFlagshipSpawnMode,
  SPAGameModeMatchFormat,
  SPAGameModePlayerLoadoutMode,
  SPAGameModeRespawnGranularity,
  SPAGameModeSeatAvailabilityMode,
  SPAGameModeShowcaseScene,
  SPAGameModeTeamFormat,
} from '../../../services/spaService';

export type ModeTemplateId =
  | 'flagship_skirmish'
  | 'classic_base_siege'
  | 'resource_raid'
  | 'deathmatch_blitz'
  | 'juggernaut_coop'
  | 'ace_duel_1v1'
  | 'squad_skirmish'
  | 'full_fleet_showdown'
  | 'attrition_reserve';

export interface ModeBlueprintTemplate {
  id: ModeTemplateId;
  label: string;
  tagline: string;
  accent: string;
  build: (nextOrder: number) => SPAGameMode;
}

export function defaultRulesForMode(spawnBase: boolean): SPAGameMode['rules'] {
  return {
    spawnBase,
    spawnFlagship: true,
    resourceHolder: spawnBase ? 'base' : 'flagship',
    harvesterDeliveryTarget: spawnBase ? 'base' : 'flagship',
    baseHealthIsResource: spawnBase,
    flagshipLossLocksDeploy: true,
    flagshipLossDefersToBase: spawnBase,
    keepDerelictBaseOnElim: spawnBase,
    basePointDefenseEnabled: spawnBase,
    baseSafeZoneRadius: 0,
    baseRaidDamagePerDrop: spawnBase ? 1500 : 0,
    baseRaidCargoValue: spawnBase ? 250 : 0,
    cargoBoxColorHex: '#22c55e',
    startingResource: 1000,
    maxResourceMeter: 5000,
    passiveCapitalPerSec: 0,
    maxActiveUnitsPerSeat: 40,
    matchTimeLimitSec: 0,
    tiebreakerMode: 'highest_capital',
    flagshipSpawnMode: spawnBase ? 'near_base' : 'symmetric_random',
    baseSpawnMode: 'map_anchor',
    minSpawnSeparationPx: 900,
    spawnEdgeMarginPx: 220,
    spawnObstacleClearancePx: 120,
    seatAvailabilityMode: spawnBase ? 'map_anchors' : 'mode_seat_cap',
    deployOrigin: spawnBase ? 'flagship_or_base' : 'flagship_only',
    flagshipRespawnSec: 0,
    allowTeams: true,
    teamFormat: 'any',
    sharedTeamCapitalVictory: false,
    sharedAlliedHealing: true,
    friendlyFireEnabled: false,
    startingEscortUnits: [],
    enableHarvesters: true,
    allowedUnitClasses: [],
    bannedUnitClasses: [],
    unitCostMult: 1,
    harvestYieldMult: 1,
    deployCooldownMult: 1,
    damageMult: 1,
    speedMult: 1,
    flagshipHpMult: 1,
    baseHpMult: 1,
    cargoDropPctOverride: -1,
    matchFormat: 'standard',
    playerLoadoutMode: 'barracks_fleet',
    duelMaxSquadSize: 5,
    allowPlayerPilots: true,
    pveEnemySlots: [],
    preconfiguredPlayerSlots: [],
    deployFullFleetOnStart: false,
    fullFleetRespectUnitCap: false,
    disableMidMatchDeploy: false,
    freeDeployEnabled: false,
    maxTotalUnitsDeployedPerSeat: 0,
    maxTotalSquadsDeployedPerSeat: 0,
    freeUnitRespawnSec: 0,
    freeRespawnMaxLives: 0,
    freeRespawnGranularity: 'individual',
    respawnPreservesPilots: true,
  };
}

export function hydrateMode(m: SPAGameMode): SPAGameMode {
  const spawnBase = Boolean(m.rules?.spawnBase);
  const baseDefaults = defaultRulesForMode(spawnBase);
  return {
    ...m,
    compatibleMapIds: [...(m.compatibleMapIds ?? [])],
    rules: {
      ...baseDefaults,
      ...m.rules,
      baseHealthIsResource: Boolean(m.rules?.baseHealthIsResource),
      basePointDefenseEnabled: Boolean(m.rules?.basePointDefenseEnabled),
      keepDerelictBaseOnElim:
        m.rules?.keepDerelictBaseOnElim ?? (spawnBase && Boolean(m.rules?.baseHealthIsResource)),
      baseSafeZoneRadius: m.rules?.baseSafeZoneRadius ?? 0,
      passiveCapitalPerSec: m.rules?.passiveCapitalPerSec ?? 0,
      matchTimeLimitSec: Math.max(0, m.rules?.matchTimeLimitSec ?? 0),
      tiebreakerMode: m.rules?.tiebreakerMode || 'highest_capital',
      flagshipSpawnMode:
        m.rules?.flagshipSpawnMode || (spawnBase ? 'near_base' : 'symmetric_random'),
      baseSpawnMode: m.rules?.baseSpawnMode || 'map_anchor',
      minSpawnSeparationPx: m.rules?.minSpawnSeparationPx ?? 900,
      spawnEdgeMarginPx: m.rules?.spawnEdgeMarginPx ?? 220,
      spawnObstacleClearancePx: m.rules?.spawnObstacleClearancePx ?? 120,
      seatAvailabilityMode: spawnBase
        ? 'map_anchors'
        : m.rules?.seatAvailabilityMode || 'mode_seat_cap',
      deployOrigin:
        m.rules?.deployOrigin || (spawnBase ? 'flagship_or_base' : 'flagship_only'),
      flagshipRespawnSec: m.rules?.flagshipRespawnSec ?? 0,
      allowTeams: m.rules?.allowTeams ?? true,
      teamFormat: m.rules?.teamFormat || 'any',
      sharedTeamCapitalVictory: Boolean(m.rules?.sharedTeamCapitalVictory),
      sharedAlliedHealing: m.rules?.sharedAlliedHealing ?? true,
      friendlyFireEnabled: Boolean(m.rules?.friendlyFireEnabled),
      startingEscortUnits: [...(m.rules?.startingEscortUnits ?? [])],
      enableHarvesters: m.rules?.enableHarvesters ?? true,
      allowedUnitClasses: [...(m.rules?.allowedUnitClasses ?? [])],
      bannedUnitClasses: [...(m.rules?.bannedUnitClasses ?? [])],
      unitCostMult: m.rules?.unitCostMult ?? 1,
      harvestYieldMult: m.rules?.harvestYieldMult ?? 1,
      deployCooldownMult: m.rules?.deployCooldownMult ?? 1,
      damageMult: m.rules?.damageMult ?? 1,
      speedMult: m.rules?.speedMult ?? 1,
      flagshipHpMult: m.rules?.flagshipHpMult ?? 1,
      baseHpMult: m.rules?.baseHpMult ?? 1,
      cargoDropPctOverride: m.rules?.cargoDropPctOverride ?? -1,
      matchFormat: m.rules?.matchFormat || 'standard',
      playerLoadoutMode: m.rules?.playerLoadoutMode || 'barracks_fleet',
      duelMaxSquadSize:
        m.rules?.duelMaxSquadSize ?? (m.rules?.matchFormat === 'solo_duel' ? 1 : 5),
      allowPlayerPilots: m.rules?.allowPlayerPilots ?? true,
      pveEnemySlots: (m.rules?.pveEnemySlots ?? []).map((s) => ({
        unitClass: s.unitClass,
        pilotId: s.pilotId ?? 0,
      })),
      preconfiguredPlayerSlots: (m.rules?.preconfiguredPlayerSlots ?? []).map((s) => ({
        unitClass: s.unitClass,
        pilotId: s.pilotId ?? 0,
      })),
      deployFullFleetOnStart: Boolean(m.rules?.deployFullFleetOnStart),
      fullFleetRespectUnitCap: Boolean(m.rules?.fullFleetRespectUnitCap),
      disableMidMatchDeploy: Boolean(m.rules?.disableMidMatchDeploy),
      freeDeployEnabled: Boolean(m.rules?.freeDeployEnabled),
      maxTotalUnitsDeployedPerSeat: m.rules?.maxTotalUnitsDeployedPerSeat ?? 0,
      maxTotalSquadsDeployedPerSeat: m.rules?.maxTotalSquadsDeployedPerSeat ?? 0,
      freeUnitRespawnSec: m.rules?.freeUnitRespawnSec ?? 0,
      freeRespawnMaxLives: m.rules?.freeRespawnMaxLives ?? 0,
      freeRespawnGranularity: m.rules?.freeRespawnGranularity || 'individual',
      respawnPreservesPilots: m.rules?.respawnPreservesPilots ?? true,
    },
    winConditions: {
      enableBaseDestructionVictory: Boolean(m.winConditions?.enableBaseDestructionVictory),
      enableFlagshipEliminationVictory: Boolean(
        m.winConditions?.enableFlagshipEliminationVictory
      ),
      enableCapitalVictory: Boolean(m.winConditions?.enableCapitalVictory),
      enableBankruptcyElimination: Boolean(m.winConditions?.enableBankruptcyElimination),
      killScoreVictoryTarget: m.winConditions?.killScoreVictoryTarget ?? 0,
    },
    showcaseUnits: [...(m.showcaseUnits ?? [])],
  };
}

export const MODE_BLUEPRINT_TEMPLATES: readonly ModeBlueprintTemplate[] = [
  {
    id: 'flagship_skirmish',
    label: 'Flagship Skirmish',
    tagline: 'No bases · Symmetric Random spawns · 1v1 / 2v2 / 1v3 / FFA',
    accent: '#ff9d00',
    build: (nextOrder) =>
      hydrateMode({
        modeKey: `flagship_skirmish_${Date.now().toString(36).slice(-4)}`,
        displayName: 'Flagship Skirmish',
        description:
          'No bases. Mobile Flagships spawn at symmetric random map positions every match. Supports FFA and Co-op teams.',
        accentColor: '#ff9d00',
        isBuiltin: false,
        isEnabled: true,
        displayOrder: nextOrder,
        requiresBaseAnchors: false,
        compatibleMapIds: [],
        minSeats: 2,
        maxSeats: 4,
        rules: defaultRulesForMode(false),
        winConditions: {
          enableBaseDestructionVictory: false,
          enableFlagshipEliminationVictory: true,
          enableCapitalVictory: true,
          enableBankruptcyElimination: true,
          killScoreVictoryTarget: 0,
        },
        showcaseScene: 'battle',
        showcaseUnits: ['viper_interceptor', 'assault_gunship', 'lancer_corvette', 'cryo_flak'],
      }),
  },
  {
    id: 'classic_base_siege',
    label: 'Base Siege (Shield+Hull)',
    tagline: 'Shield+Hull Bases · Respawning Flagships · Heavy Siege',
    accent: '#ef4444',
    build: (nextOrder) =>
      hydrateMode({
        modeKey: `base_siege_${Date.now().toString(36).slice(-4)}`,
        displayName: 'Base Siege',
        description:
          'Fortified Shield+Hull Command Bases paired with respawning Flagships. Destroy rival Command Bases to claim victory.',
        accentColor: '#ef4444',
        isBuiltin: false,
        isEnabled: true,
        displayOrder: nextOrder,
        requiresBaseAnchors: true,
        compatibleMapIds: [],
        minSeats: 2,
        maxSeats: 4,
        rules: {
          ...defaultRulesForMode(true),
          baseHealthIsResource: false,
          keepDerelictBaseOnElim: false,
          flagshipLossLocksDeploy: false,
          flagshipRespawnSec: 25,
          baseHpMult: 1.5,
        },
        winConditions: {
          enableBaseDestructionVictory: true,
          enableFlagshipEliminationVictory: false,
          enableCapitalVictory: false,
          enableBankruptcyElimination: false,
          killScoreVictoryTarget: 0,
        },
        showcaseScene: 'siege',
        showcaseUnits: ['torpedo_bomber', 'lancer_corvette', 'aegis_wall', 'aegis_repair'],
      }),
  },
  {
    id: 'resource_raid',
    label: 'Resource Raid',
    tagline: 'Bank-Health Bases · 1.5× Harvest Yield · High-Stakes Heist',
    accent: '#00e5ff',
    build: (nextOrder) =>
      hydrateMode({
        modeKey: `resource_raid_${Date.now().toString(36).slice(-4)}`,
        displayName: 'Resource Raid',
        description:
          'Bank-health bases spill $250 cargo crates under fire. Accelerated harvesting with shared team capital race.',
        accentColor: '#00e5ff',
        isBuiltin: false,
        isEnabled: true,
        displayOrder: nextOrder,
        requiresBaseAnchors: true,
        compatibleMapIds: [],
        minSeats: 2,
        maxSeats: 4,
        rules: {
          ...defaultRulesForMode(true),
          harvestYieldMult: 1.5,
          sharedTeamCapitalVictory: true,
          startingEscortUnits: ['mining_barge'],
        },
        winConditions: {
          enableBaseDestructionVictory: true,
          enableFlagshipEliminationVictory: false,
          enableCapitalVictory: true,
          enableBankruptcyElimination: true,
          killScoreVictoryTarget: 0,
        },
        showcaseScene: 'logistics',
        showcaseUnits: ['mining_barge', 'command_escort', 'viper_interceptor', 'aegis_repair'],
      }),
  },
  {
    id: 'deathmatch_blitz',
    label: 'Deathmatch Blitz',
    tagline: 'No Bases · No Harvesters · Passive $45/s · First to 25 Kills',
    accent: '#d946ef',
    build: (nextOrder) =>
      hydrateMode({
        modeKey: `deathmatch_blitz_${Date.now().toString(36).slice(-4)}`,
        displayName: 'Deathmatch Blitz',
        description:
          'Pure fleet combat! Symmetric random Flagships with respawns, no harvesters, rapid passive income, and first side to 25 kills wins.',
        accentColor: '#d946ef',
        isBuiltin: false,
        isEnabled: true,
        displayOrder: nextOrder,
        requiresBaseAnchors: false,
        compatibleMapIds: [],
        minSeats: 2,
        maxSeats: 4,
        rules: {
          ...defaultRulesForMode(false),
          startingResource: 1600,
          maxResourceMeter: 4000,
          passiveCapitalPerSec: 45,
          enableHarvesters: false,
          flagshipRespawnSec: 15,
          flagshipLossLocksDeploy: false,
          deployCooldownMult: 0.5,
          damageMult: 1.25,
          speedMult: 1.15,
          tiebreakerMode: 'highest_kills',
          matchTimeLimitSec: 420,
        },
        winConditions: {
          enableBaseDestructionVictory: false,
          enableFlagshipEliminationVictory: false,
          enableCapitalVictory: false,
          enableBankruptcyElimination: false,
          killScoreVictoryTarget: 25,
        },
        showcaseScene: 'battle',
        showcaseUnits: ['viper_interceptor', 'assault_gunship', 'ion_interceptor', 'lancer_corvette'],
      }),
  },
  {
    id: 'juggernaut_coop',
    label: 'Co-op Juggernaut',
    tagline: 'Teams Only · 2.5× Flagship HP · Starting Escorts · 1v2 / 1v3 / 2v2',
    accent: '#10e898',
    build: (nextOrder) =>
      hydrateMode({
        modeKey: `juggernaut_coop_${Date.now().toString(36).slice(-4)}`,
        displayName: 'Co-op Juggernaut',
        description:
          'Team & Co-op showdown (1v2, 1v3, 2v2). Armored 2.5× HP Flagships spawn symmetrically with free escort wings and allied healing.',
        accentColor: '#10e898',
        isBuiltin: false,
        isEnabled: true,
        displayOrder: nextOrder,
        requiresBaseAnchors: false,
        compatibleMapIds: [],
        minSeats: 2,
        maxSeats: 4,
        rules: {
          ...defaultRulesForMode(false),
          teamFormat: 'teams_only',
          sharedTeamCapitalVictory: true,
          sharedAlliedHealing: true,
          flagshipHpMult: 2.5,
          startingResource: 1400,
          passiveCapitalPerSec: 15,
          startingEscortUnits: ['viper_interceptor', 'viper_interceptor'],
        },
        winConditions: {
          enableBaseDestructionVictory: false,
          enableFlagshipEliminationVictory: true,
          enableCapitalVictory: true,
          enableBankruptcyElimination: true,
          killScoreVictoryTarget: 0,
        },
        showcaseScene: 'battle',
        showcaseUnits: ['battalion_command_ship', 'aegis_repair', 'assault_gunship', 'lancer_corvette'],
      }),
  },
  {
    id: 'ace_duel_1v1',
    label: '1v1 Ace Duel',
    tagline: 'Solo Duel · Lobby Unit+Pilot Picker · 3 Stock Lives · 3s Respawn',
    accent: '#38bdf8',
    build: (nextOrder) =>
      hydrateMode({
        modeKey: `ace_duel_1v1_${Date.now().toString(36).slice(-4)}`,
        displayName: '1v1 Ace Duel',
        description:
          'Direct-control 1v1 dogfight. Pick your ship and pilot in the lobby; first commander to drain all 3 enemy stock lives wins.',
        accentColor: '#38bdf8',
        isBuiltin: false,
        isEnabled: true,
        displayOrder: nextOrder,
        requiresBaseAnchors: false,
        compatibleMapIds: [],
        minSeats: 2,
        maxSeats: 2,
        rules: {
          ...defaultRulesForMode(false),
          matchFormat: 'solo_duel',
          playerLoadoutMode: 'lobby_duel_picker',
          duelMaxSquadSize: 1,
          allowPlayerPilots: true,
          spawnBase: false,
          spawnFlagship: false,
          disableMidMatchDeploy: true,
          enableHarvesters: false,
          freeUnitRespawnSec: 3,
          freeRespawnMaxLives: 3,
          freeRespawnGranularity: 'individual',
          respawnPreservesPilots: true,
        },
        winConditions: {
          enableBaseDestructionVictory: false,
          enableFlagshipEliminationVictory: false,
          enableCapitalVictory: false,
          enableBankruptcyElimination: false,
          killScoreVictoryTarget: 0,
        },
        showcaseScene: 'battle',
        showcaseUnits: ['viper_interceptor', 'ion_interceptor', 'assault_gunship'],
      }),
  },
  {
    id: 'squad_skirmish',
    label: 'Squad Skirmish',
    tagline: '3-Ship Squad Duel · Whole-Squad 5s Respawn · First to 15 Kills',
    accent: '#a855f7',
    build: (nextOrder) =>
      hydrateMode({
        modeKey: `squad_skirmish_${Date.now().toString(36).slice(-4)}`,
        displayName: 'Squad Skirmish',
        description:
          'Build a 3-ship strike squad with pilots in the lobby. Whole-squad respawns on wipe; first side to 15 kills wins.',
        accentColor: '#a855f7',
        isBuiltin: false,
        isEnabled: true,
        displayOrder: nextOrder,
        requiresBaseAnchors: false,
        compatibleMapIds: [],
        minSeats: 2,
        maxSeats: 4,
        rules: {
          ...defaultRulesForMode(false),
          matchFormat: 'squad_duel',
          playerLoadoutMode: 'lobby_duel_picker',
          duelMaxSquadSize: 3,
          allowPlayerPilots: true,
          spawnBase: false,
          spawnFlagship: false,
          disableMidMatchDeploy: true,
          enableHarvesters: false,
          freeUnitRespawnSec: 5,
          freeRespawnMaxLives: 0,
          freeRespawnGranularity: 'whole_squad',
          respawnPreservesPilots: true,
          tiebreakerMode: 'highest_kills',
        },
        winConditions: {
          enableBaseDestructionVictory: false,
          enableFlagshipEliminationVictory: false,
          enableCapitalVictory: false,
          enableBankruptcyElimination: false,
          killScoreVictoryTarget: 15,
        },
        showcaseScene: 'battle',
        showcaseUnits: ['viper_interceptor', 'assault_gunship', 'lancer_corvette', 'aegis_repair'],
      }),
  },
  {
    id: 'full_fleet_showdown',
    label: 'Full Fleet Showdown',
    tagline: 'All Loadout Squads on Tick 1 · Mid-Match Deploy Locked · Flagship',
    accent: '#f97316',
    build: (nextOrder) =>
      hydrateMode({
        modeKey: `full_fleet_showdown_${Date.now().toString(36).slice(-4)}`,
        displayName: 'Full Fleet Showdown',
        description:
          'Every populated squad in your fleet launches simultaneously on tick 1 alongside your Flagship. No reinforcements — last fleet standing wins.',
        accentColor: '#f97316',
        isBuiltin: false,
        isEnabled: true,
        displayOrder: nextOrder,
        requiresBaseAnchors: false,
        compatibleMapIds: [],
        minSeats: 2,
        maxSeats: 4,
        rules: {
          ...defaultRulesForMode(false),
          matchFormat: 'full_fleet_elimination',
          playerLoadoutMode: 'barracks_fleet',
          deployFullFleetOnStart: true,
          fullFleetRespectUnitCap: false,
          disableMidMatchDeploy: true,
          enableHarvesters: false,
          spawnBase: false,
          spawnFlagship: true,
        },
        winConditions: {
          enableBaseDestructionVictory: false,
          enableFlagshipEliminationVictory: false,
          enableCapitalVictory: false,
          enableBankruptcyElimination: false,
          killScoreVictoryTarget: 0,
        },
        showcaseScene: 'battle',
        showcaseUnits: ['battalion_command_ship', 'lancer_corvette', 'torpedo_bomber', 'aegis_wall'],
      }),
  },
  {
    id: 'attrition_reserve',
    label: 'Attrition Reserve',
    tagline: 'Free $0 Deploys · Cap 20 Ships / 6 Squads · No Harvesters',
    accent: '#eab308',
    build: (nextOrder) =>
      hydrateMode({
        modeKey: `attrition_reserve_${Date.now().toString(36).slice(-4)}`,
        displayName: 'Attrition Reserve',
        description:
          'Deploy squads for $0 from a fixed 20-ship / 6-squad reserve pool. Outlast rival reserves and eliminate their final ships.',
        accentColor: '#eab308',
        isBuiltin: false,
        isEnabled: true,
        displayOrder: nextOrder,
        requiresBaseAnchors: false,
        compatibleMapIds: [],
        minSeats: 2,
        maxSeats: 4,
        rules: {
          ...defaultRulesForMode(false),
          matchFormat: 'standard',
          playerLoadoutMode: 'barracks_fleet',
          freeDeployEnabled: true,
          maxTotalUnitsDeployedPerSeat: 20,
          maxTotalSquadsDeployedPerSeat: 6,
          enableHarvesters: false,
          spawnBase: false,
          spawnFlagship: true,
        },
        winConditions: {
          enableBaseDestructionVictory: false,
          enableFlagshipEliminationVictory: false,
          enableCapitalVictory: false,
          enableBankruptcyElimination: false,
          killScoreVictoryTarget: 0,
        },
        showcaseScene: 'siege',
        showcaseUnits: ['assault_gunship', 'cryo_flak', 'lancer_corvette', 'aegis_repair'],
      }),
  },
];

export const HOLDER_OPTIONS = [
  { value: 'base', label: 'Base' },
  { value: 'flagship', label: 'Flagship' },
] as const;

export const FLAGSHIP_SPAWN_OPTIONS: ReadonlyArray<{
  value: SPAGameModeFlagshipSpawnMode;
  label: string;
}> = [
  { value: 'symmetric_random', label: 'Symmetric Rand' },
  { value: 'random_safe', label: 'Random Safe' },
  { value: 'random_perimeter', label: 'Perimeter Rand' },
  { value: 'near_base', label: 'Near Base' },
  { value: 'map_anchor', label: 'Map Anchor' },
];

export const BASE_SPAWN_OPTIONS: ReadonlyArray<{
  value: SPAGameModeBaseSpawnMode;
  label: string;
}> = [
  { value: 'map_anchor', label: 'Placed Bases' },
  { value: 'corners', label: 'Corner Fallback' },
];

export const SEAT_AVAIL_OPTIONS: ReadonlyArray<{
  value: SPAGameModeSeatAvailabilityMode;
  label: string;
}> = [
  { value: 'mode_seat_cap', label: 'Mode Cap (Up to 4P)' },
  { value: 'map_anchors', label: 'Map Placed Only' },
];

export const DEPLOY_ORIGIN_OPTIONS: ReadonlyArray<{
  value: SPAGameModeDeployOrigin;
  label: string;
}> = [
  { value: 'flagship_or_base', label: 'Flagship / Base' },
  { value: 'flagship_only', label: 'Flagship Only' },
  { value: 'base_only', label: 'Base Only' },
];

export const TEAM_FORMAT_OPTIONS: ReadonlyArray<{
  value: SPAGameModeTeamFormat;
  label: string;
}> = [
  { value: 'any', label: 'Any (FFA + Co-op)' },
  { value: 'teams_only', label: 'Teams Only' },
  { value: 'ffa_only', label: 'FFA Only' },
  { value: 'coop_vs_ai', label: 'Co-op vs AI' },
];

export const TIEBREAKER_OPTIONS = [
  { value: 'highest_capital', label: 'Capital $' },
  { value: 'highest_base_hp', label: 'Base HP' },
  { value: 'highest_kills', label: 'Kills' },
  { value: 'sudden_death', label: 'Sudden Death' },
] as const;

export const SHOWCASE_SCENE_OPTIONS: ReadonlyArray<{
  value: SPAGameModeShowcaseScene;
  label: string;
}> = [
  { value: 'battle', label: 'Battle' },
  { value: 'logistics', label: 'Logistics' },
  { value: 'siege', label: 'Siege' },
];

export const MATCH_FORMAT_OPTIONS: ReadonlyArray<{
  value: SPAGameModeMatchFormat;
  label: string;
}> = [
  { value: 'standard', label: 'Standard' },
  { value: 'solo_duel', label: 'Solo Duel' },
  { value: 'squad_duel', label: 'Squad Duel' },
  { value: 'full_fleet_elimination', label: 'Full Fleet' },
];

export const PLAYER_LOADOUT_MODE_OPTIONS: ReadonlyArray<{
  value: SPAGameModePlayerLoadoutMode;
  label: string;
}> = [
  { value: 'barracks_fleet', label: 'Barracks Fleet' },
  { value: 'lobby_duel_picker', label: 'Lobby Duel Picker' },
  { value: 'mode_preconfigured', label: 'Mode Preconfigured' },
];

export const RESPAWN_GRANULARITY_OPTIONS: ReadonlyArray<{
  value: SPAGameModeRespawnGranularity;
  label: string;
}> = [
  { value: 'individual', label: 'Individual Ship' },
  { value: 'whole_squad', label: 'Whole Squad' },
];
