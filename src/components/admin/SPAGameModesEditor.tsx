// src/components/admin/SPAGameModesEditor.tsx
// Toonami Broadcast Deck Game Mode Builder Studio inside SPAAdminDashboard Arena Config.
// Supports Mode Blueprint Templates, Duplicate Mode, Symmetric Random / Safe Spawning,
// Teams & Co-op configuration, Combat/Economy Multipliers, Starting Escort Fleet,
// Unit Allowlist/Banlist, Live Conflict Validation, and full Undo/Dirty Commit Bar.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Copy, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { useWorkspaceDirty } from '../../config/shellStore';
import { fetchMaps, type MapDefinition } from '../../services/mapService';
import {
  type SPAGameMode,
  type SPAGameModeBaseSpawnMode,
  type SPAGameModeDeployOrigin,
  type SPAGameModeFlagshipSpawnMode,
  type SPAGameModeMatchFormat,
  type SPAGameModePlayerLoadoutMode,
  type SPAGameModeRespawnGranularity,
  type SPAGameModeSeatAvailabilityMode,
  type SPAGameModeShowcaseScene,
  type SPAGameModeTeamFormat,
  type SPAModeUnitSlot,
  type SPAUnitConfig,
  adminDeleteSPAGameMode,
  adminSaveSPAGameMode,
} from '../../services/spaService';
import { fetchPlayerPilotCatalog } from '../../services/pilotFleetService';
import type { PilotProfile } from '../../services/pilotAdminService';
import { formatUnitClassName, getUnitSpriteUrl } from '../../utils/unitFormatting';
import { cn } from '@/lib/utils';
import { Textarea } from '@/components/ui/textarea';
import { ColorSwatchPicker } from '../common/color/ColorSwatchPicker';
import {
  AdminConfirmDialog,
  DeckButton,
  TacticalChipMatrix,
  type TacticalChipOption,
  TacticalField,
  TacticalNumberInput,
  TacticalSegmentedControl,
  TacticalSwitchRow,
  UnsavedChangesGuardDialog,
  WorkbenchCommitBar,
  useUndoStack,
} from './ui';

export interface SPAGameModesEditorProps {
  gameModes: SPAGameMode[];
  units: Record<string, SPAUnitConfig>;
  onModesChanged: () => Promise<void> | void;
}

type ModeTemplateId =
  | 'flagship_skirmish'
  | 'classic_base_siege'
  | 'resource_raid'
  | 'deathmatch_blitz'
  | 'juggernaut_coop'
  | 'ace_duel_1v1'
  | 'squad_skirmish'
  | 'full_fleet_showdown'
  | 'attrition_reserve';

interface ModeBlueprintTemplate {
  id: ModeTemplateId;
  label: string;
  tagline: string;
  accent: string;
  build: (nextOrder: number) => SPAGameMode;
}

function defaultRulesForMode(spawnBase: boolean): SPAGameMode['rules'] {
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

function hydrateMode(m: SPAGameMode): SPAGameMode {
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

const MODE_BLUEPRINT_TEMPLATES: readonly ModeBlueprintTemplate[] = [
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

const HOLDER_OPTIONS = [
  { value: 'base', label: 'Base' },
  { value: 'flagship', label: 'Flagship' },
] as const;

const FLAGSHIP_SPAWN_OPTIONS: ReadonlyArray<{
  value: SPAGameModeFlagshipSpawnMode;
  label: string;
}> = [
  { value: 'symmetric_random', label: 'Symmetric Rand' },
  { value: 'random_safe', label: 'Random Safe' },
  { value: 'random_perimeter', label: 'Perimeter Rand' },
  { value: 'near_base', label: 'Near Base' },
  { value: 'map_anchor', label: 'Map Anchor' },
];

const BASE_SPAWN_OPTIONS: ReadonlyArray<{
  value: SPAGameModeBaseSpawnMode;
  label: string;
}> = [
  { value: 'map_anchor', label: 'Placed Bases' },
  { value: 'corners', label: 'Corner Fallback' },
];

const SEAT_AVAIL_OPTIONS: ReadonlyArray<{
  value: SPAGameModeSeatAvailabilityMode;
  label: string;
}> = [
  { value: 'mode_seat_cap', label: 'Mode Cap (Up to 4P)' },
  { value: 'map_anchors', label: 'Map Placed Only' },
];

const DEPLOY_ORIGIN_OPTIONS: ReadonlyArray<{
  value: SPAGameModeDeployOrigin;
  label: string;
}> = [
  { value: 'flagship_or_base', label: 'Flagship / Base' },
  { value: 'flagship_only', label: 'Flagship Only' },
  { value: 'base_only', label: 'Base Only' },
];

const TEAM_FORMAT_OPTIONS: ReadonlyArray<{
  value: SPAGameModeTeamFormat;
  label: string;
}> = [
  { value: 'any', label: 'Any (FFA + Co-op)' },
  { value: 'teams_only', label: 'Teams Only' },
  { value: 'ffa_only', label: 'FFA Only' },
  { value: 'coop_vs_ai', label: 'Co-op vs AI' },
];

const TIEBREAKER_OPTIONS = [
  { value: 'highest_capital', label: 'Capital $' },
  { value: 'highest_base_hp', label: 'Base HP' },
  { value: 'highest_kills', label: 'Kills' },
  { value: 'sudden_death', label: 'Sudden Death' },
] as const;

const SHOWCASE_SCENE_OPTIONS: ReadonlyArray<{
  value: SPAGameModeShowcaseScene;
  label: string;
}> = [
  { value: 'battle', label: 'Battle' },
  { value: 'logistics', label: 'Logistics' },
  { value: 'siege', label: 'Siege' },
];

const MATCH_FORMAT_OPTIONS: ReadonlyArray<{
  value: SPAGameModeMatchFormat;
  label: string;
}> = [
  { value: 'standard', label: 'Standard' },
  { value: 'solo_duel', label: 'Solo Duel' },
  { value: 'squad_duel', label: 'Squad Duel' },
  { value: 'full_fleet_elimination', label: 'Full Fleet' },
];

const PLAYER_LOADOUT_MODE_OPTIONS: ReadonlyArray<{
  value: SPAGameModePlayerLoadoutMode;
  label: string;
}> = [
  { value: 'barracks_fleet', label: 'Barracks Fleet' },
  { value: 'lobby_duel_picker', label: 'Lobby Duel Picker' },
  { value: 'mode_preconfigured', label: 'Mode Preconfigured' },
];

const RESPAWN_GRANULARITY_OPTIONS: ReadonlyArray<{
  value: SPAGameModeRespawnGranularity;
  label: string;
}> = [
  { value: 'individual', label: 'Individual Ship' },
  { value: 'whole_squad', label: 'Whole Squad' },
];

type PendingNavAction =
  | { kind: 'select'; modeKey: string }
  | { kind: 'new'; templateId: ModeTemplateId }
  | { kind: 'duplicate' };

export const SPAGameModesEditor: React.FC<SPAGameModesEditorProps> = ({
  gameModes,
  units,
  onModesChanged,
}) => {
  const [selectedKey, setSelectedKey] = useState<string>(() => gameModes[0]?.modeKey ?? '');
  const draftStack = useUndoStack<SPAGameMode | null>(
    gameModes[0] ? hydrateMode(gameModes[0]) : null
  );
  const draft = draftStack.state;

  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [showTemplateTray, setShowTemplateTray] = useState(false);
  const [arenaMaps, setArenaMaps] = useState<MapDefinition[]>([]);
  const [pilotCatalog, setPilotCatalog] = useState<PilotProfile[]>([]);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [pendingNav, setPendingNav] = useState<PendingNavAction | null>(null);

  useEffect(() => {
    let active = true;
    const loadArenaMaps = (forceRefresh: boolean) => {
      fetchMaps('arena', false, forceRefresh, true)
        .then((list) => {
          if (active) setArenaMaps(list);
        })
        .catch(() => {
          if (active) setArenaMaps([]);
        });
    };
    loadArenaMaps(false);
    const onConfigUpdated = () => loadArenaMaps(true);
    window.addEventListener('spa:config-updated', onConfigUpdated);
    fetchPlayerPilotCatalog()
      .then((res) => {
        if (active) {
          setPilotCatalog(
            (res.pilots ?? [])
              .filter((p) => p.isEnabled)
              .sort((a, b) => a.name.localeCompare(b.name))
          );
        }
      })
      .catch(() => {
        if (active) setPilotCatalog([]);
      });
    return () => {
      active = false;
      window.removeEventListener('spa:config-updated', onConfigUpdated);
    };
  }, []);

  const pendingCreatedKeyRef = useRef<string | null>(null);
  const lastSyncedKeyRef = useRef<string>(gameModes[0]?.modeKey ?? '');
  const dirtyFieldCountRef = useRef<number>(0);

  useEffect(() => {
    if (isCreatingNew) return;
    const pendingKey = pendingCreatedKeyRef.current;
    if (pendingKey) {
      const pendingFound = gameModes.find((m) => m.modeKey === pendingKey);
      if (!pendingFound) return;
      pendingCreatedKeyRef.current = null;
      lastSyncedKeyRef.current = pendingFound.modeKey;
      setSelectedKey(pendingFound.modeKey);
      draftStack.reset(hydrateMode(pendingFound));
      return;
    }
    const exactMatch = gameModes.find((m) => m.modeKey === selectedKey) ?? null;
    const keyChanged = selectedKey !== lastSyncedKeyRef.current;
    if (exactMatch) {
      if (!keyChanged && (dirtyFieldCountRef.current > 0 || draftStack.canUndo)) {
        return;
      }
      lastSyncedKeyRef.current = exactMatch.modeKey;
      draftStack.reset(hydrateMode(exactMatch));
      return;
    }
    const fallback = gameModes[0] ?? null;
    if (fallback) {
      lastSyncedKeyRef.current = fallback.modeKey;
      setSelectedKey(fallback.modeKey);
      draftStack.reset(hydrateMode(fallback));
    } else {
      lastSyncedKeyRef.current = '';
      draftStack.reset(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameModes, selectedKey, isCreatingNew]);

  const savedSelected = useMemo(() => {
    if (isCreatingNew) return null;
    const raw = gameModes.find((m) => m.modeKey === selectedKey) ?? null;
    return raw ? hydrateMode(raw) : null;
  }, [gameModes, selectedKey, isCreatingNew]);

  const isRuleDirty = <K extends keyof SPAGameMode['rules']>(key: K): boolean =>
    Boolean(
      savedSelected &&
        draft &&
        JSON.stringify(draft.rules[key]) !== JSON.stringify(savedSelected.rules[key])
    );

  const isWinDirty = <K extends keyof SPAGameMode['winConditions']>(key: K): boolean =>
    Boolean(
      savedSelected && draft && draft.winConditions[key] !== savedSelected.winConditions[key]
    );

  const isTopDirty = <K extends keyof SPAGameMode>(key: K): boolean =>
    Boolean(savedSelected && draft && draft[key] !== savedSelected[key]);

  const fmtNumDelta = (savedVal: number | undefined, curVal: number | undefined): string => {
    const a = savedVal ?? 0;
    const b = curVal ?? 0;
    const diff = Number((b - a).toFixed(2));
    return `${a}→${b} (${diff > 0 ? `+${diff}` : diff})`;
  };

  const dirtyFieldCount = useMemo(() => {
    if (!draft) return 0;
    if (isCreatingNew) return 1;
    if (!savedSelected) return 0;
    let count = 0;
    if (draft.displayName !== savedSelected.displayName) count++;
    if (draft.description !== savedSelected.description) count++;
    if (draft.accentColor !== savedSelected.accentColor) count++;
    if (draft.displayOrder !== savedSelected.displayOrder) count++;
    if (draft.isEnabled !== savedSelected.isEnabled) count++;
    if (draft.requiresBaseAnchors !== savedSelected.requiresBaseAnchors) count++;
    if (draft.minSeats !== savedSelected.minSeats) count++;
    if (draft.maxSeats !== savedSelected.maxSeats) count++;
    if (draft.showcaseScene !== savedSelected.showcaseScene) count++;
    if (JSON.stringify(draft.compatibleMapIds) !== JSON.stringify(savedSelected.compatibleMapIds)) {
      count++;
    }
    if (JSON.stringify(draft.showcaseUnits) !== JSON.stringify(savedSelected.showcaseUnits)) {
      count++;
    }
    for (const k of Object.keys(draft.rules) as Array<keyof SPAGameMode['rules']>) {
      if (JSON.stringify(draft.rules[k]) !== JSON.stringify(savedSelected.rules[k])) count++;
    }
    for (const k of Object.keys(draft.winConditions) as Array<keyof SPAGameMode['winConditions']>) {
      if (draft.winConditions[k] !== savedSelected.winConditions[k]) count++;
    }
    return count;
  }, [isCreatingNew, savedSelected, draft]);

  dirtyFieldCountRef.current = dirtyFieldCount;
  useWorkspaceDirty('game-modes', dirtyFieldCount);

  const patchDraft = useCallback(
    (patch: Partial<SPAGameMode>) => {
      draftStack.push((prev) => (prev ? { ...prev, ...patch } : prev));
      setStatusMsg(null);
      setErrorMsg(null);
    },
    [draftStack]
  );

  const patchRules = useCallback(
    (patch: Partial<SPAGameMode['rules']>) => {
      draftStack.push((prev) => {
        if (!prev) return prev;
        const nextRules = { ...prev.rules, ...patch };
        let nextRequiresAnchors = prev.requiresBaseAnchors;
        // Maintain smart invariants when toggling Spawn Base
        if (patch.spawnBase === false) {
          nextRules.resourceHolder = 'flagship';
          nextRules.harvesterDeliveryTarget = 'flagship';
          nextRules.baseHealthIsResource = false;
          nextRules.basePointDefenseEnabled = false;
          nextRules.keepDerelictBaseOnElim = false;
          if (nextRules.flagshipSpawnMode === 'near_base') {
            nextRules.flagshipSpawnMode = 'symmetric_random';
          }
          if (nextRules.deployOrigin === 'base_only') {
            nextRules.deployOrigin = 'flagship_only';
          }
          nextRequiresAnchors = false;
        } else if (patch.spawnBase === true) {
          nextRules.seatAvailabilityMode = 'map_anchors';
          nextRequiresAnchors = true;
        }
        if (patch.allowTeams === false) {
          nextRules.teamFormat = 'ffa_only';
        }
        return {
          ...prev,
          requiresBaseAnchors: nextRequiresAnchors,
          rules: nextRules,
        };
      });
      setStatusMsg(null);
      setErrorMsg(null);
    },
    [draftStack]
  );

  const patchWin = useCallback(
    (patch: Partial<SPAGameMode['winConditions']>) => {
      draftStack.push((prev) =>
        prev ? { ...prev, winConditions: { ...prev.winConditions, ...patch } } : prev
      );
      setStatusMsg(null);
      setErrorMsg(null);
    },
    [draftStack]
  );

  const executeNav = (action: PendingNavAction) => {
    pendingCreatedKeyRef.current = null;
    setStatusMsg(null);
    setErrorMsg(null);
    setShowTemplateTray(false);
    if (action.kind === 'select') {
      const target = gameModes.find((m) => m.modeKey === action.modeKey) ?? null;
      setIsCreatingNew(false);
      setSelectedKey(action.modeKey);
      lastSyncedKeyRef.current = action.modeKey;
      draftStack.reset(target ? hydrateMode(target) : null);
    } else if (action.kind === 'duplicate' && draft) {
      const nextOrder =
        gameModes.reduce((max, m) => Math.max(max, m.displayOrder || 0), 0) + 10;
      const cloned = hydrateMode({
        ...draft,
        modeKey: `${draft.modeKey}_copy_${Date.now().toString(36).slice(-3)}`,
        displayName: `${draft.displayName} Copy`,
        isBuiltin: false,
        displayOrder: nextOrder,
      });
      setIsCreatingNew(true);
      setSelectedKey('');
      lastSyncedKeyRef.current = '';
      draftStack.reset(cloned);
    } else if (action.kind === 'new') {
      const nextOrder =
        gameModes.reduce((max, m) => Math.max(max, m.displayOrder || 0), 0) + 10;
      const tmpl =
        MODE_BLUEPRINT_TEMPLATES.find((t) => t.id === action.templateId) ||
        MODE_BLUEPRINT_TEMPLATES[0];
      setIsCreatingNew(true);
      setSelectedKey('');
      lastSyncedKeyRef.current = '';
      draftStack.reset(tmpl.build(nextOrder));
    }
  };

  const handleSelectMode = (modeKey: string) => {
    if (!isCreatingNew && modeKey === selectedKey) return;
    if (dirtyFieldCount > 0) {
      setPendingNav({ kind: 'select', modeKey });
      return;
    }
    executeNav({ kind: 'select', modeKey });
  };

  const handleCreateFromTemplate = (templateId: ModeTemplateId) => {
    if (dirtyFieldCount > 0) {
      setPendingNav({ kind: 'new', templateId });
      return;
    }
    executeNav({ kind: 'new', templateId });
  };

  const handleDuplicate = () => {
    if (!draft) return;
    if (dirtyFieldCount > 0) {
      setPendingNav({ kind: 'duplicate' });
      return;
    }
    executeNav({ kind: 'duplicate' });
  };

  const handleDiscard = () => {
    setStatusMsg(null);
    setErrorMsg(null);
    if (isCreatingNew) {
      const fallback = gameModes[0] ?? null;
      setIsCreatingNew(false);
      if (fallback) {
        setSelectedKey(fallback.modeKey);
        draftStack.reset(hydrateMode(fallback));
      } else {
        draftStack.reset(null);
      }
      return;
    }
    if (savedSelected) {
      draftStack.reset(hydrateMode(savedSelected));
    }
  };

  // Live conflict & design warnings to prevent contradictory custom modes
  const validationWarnings = useMemo<string[]>(() => {
    if (!draft) return [];
    const list: string[] = [];
    const matchFormat = draft.rules.matchFormat || 'standard';
    if (!draft.rules.spawnBase && !draft.rules.spawnFlagship && matchFormat === 'standard') {
      list.push('Both Spawn Base and Spawn Flagship are OFF — backend will force Spawn Flagship ON.');
    }
    if (!draft.rules.spawnBase && draft.winConditions.enableBaseDestructionVictory) {
      list.push(
        'Base Destruction Victory is ON while Spawn Base is OFF (will mirror Flagship elimination).'
      );
    }
    if (
      draft.rules.enableHarvesters === false &&
      (draft.rules.passiveCapitalPerSec ?? 0) <= 0 &&
      !draft.rules.freeDeployEnabled &&
      !draft.rules.disableMidMatchDeploy
    ) {
      list.push(
        'Harvesters are disabled with $0/s passive income — commanders cannot replenish funds after spending starting capital.'
      );
    }
    if (
      (draft.rules.flagshipRespawnSec ?? 0) > 0 &&
      draft.winConditions.enableFlagshipEliminationVictory
    ) {
      list.push(
        'Flagship Respawn Timer is set, but Flagship Kill Eliminates is ON — disable Flagship Elimination so destroyed Flagships can respawn.'
      );
    }
    const hasAutoFleetElimination =
      matchFormat !== 'standard' ||
      Boolean(draft.rules.disableMidMatchDeploy) ||
      (draft.rules.maxTotalUnitsDeployedPerSeat ?? 0) > 0 ||
      (draft.rules.maxTotalSquadsDeployedPerSeat ?? 0) > 0;
    const isEndlessRespawn =
      (draft.rules.freeUnitRespawnSec ?? 0) > 0 && (draft.rules.freeRespawnMaxLives ?? 0) === 0;
    if (
      !draft.winConditions.enableBaseDestructionVictory &&
      !draft.winConditions.enableFlagshipEliminationVictory &&
      !draft.winConditions.enableCapitalVictory &&
      !draft.winConditions.enableBankruptcyElimination &&
      (draft.winConditions.killScoreVictoryTarget ?? 0) <= 0 &&
      (draft.rules.matchTimeLimitSec ?? 0) <= 0 &&
      (!hasAutoFleetElimination || isEndlessRespawn)
    ) {
      list.push('No victory condition or time limit is enabled — matches will never end automatically.');
    }
    if (
      (draft.rules.allowedUnitClasses?.length ?? 0) > 0 &&
      (draft.rules.bannedUnitClasses?.length ?? 0) > 0
    ) {
      list.push('Both Allowed and Banned unit lists are set — Banned classes override Allowed.');
    }
    return list;
  }, [draft]);

  const handleSave = async (): Promise<boolean> => {
    if (!draft) return false;
    const trimmedKey = draft.modeKey.trim();
    const trimmedName = draft.displayName.trim();
    if (!trimmedKey || !trimmedName) {
      setErrorMsg('Mode Key and Display Name are required.');
      return false;
    }
    if (isCreatingNew && gameModes.some((m) => m.modeKey === trimmedKey)) {
      setErrorMsg(
        `Mode Key "${trimmedKey}" already exists. Choose a unique key instead of overwriting an existing mode.`
      );
      return false;
    }
    if (draft.rules.startingResource > draft.rules.maxResourceMeter) {
      setErrorMsg(
        `Starting Capital ($${draft.rules.startingResource}) cannot exceed Victory Goal ($${draft.rules.maxResourceMeter}).`
      );
      return false;
    }
    if (
      !draft.rules.spawnBase &&
      (draft.rules.resourceHolder === 'base' || draft.rules.harvesterDeliveryTarget === 'base')
    ) {
      setErrorMsg(
        'Spawn Base is disabled: Resource Holder and Harvester Delivery Target must be "Flagship".'
      );
      return false;
    }
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await adminSaveSPAGameMode({
        ...draft,
        modeKey: trimmedKey,
        displayName: trimmedName,
      });
      pendingCreatedKeyRef.current = res.mode.modeKey;
      setSelectedKey(res.mode.modeKey);
      draftStack.reset(hydrateMode(res.mode));
      await onModesChanged();
      setIsCreatingNew(false);
      setStatusMsg(`Saved game mode "${res.mode.displayName}".`);
      return true;
    } catch (err) {
      pendingCreatedKeyRef.current = null;
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save game mode');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!draft || draft.isBuiltin || isCreatingNew) return;
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await adminDeleteSPAGameMode(draft.modeKey);
      setDeleteDialogOpen(false);
      setSelectedKey('');
      await onModesChanged();
      setStatusMsg(`Deleted game mode "${draft.displayName}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete game mode');
    } finally {
      setBusy(false);
    }
  };

  const mapChipOptions = useMemo<TacticalChipOption[]>(
    () =>
      arenaMaps.map((m) => ({
        value: String(m.id),
        label: m.name,
        badge: `${m.baseCount ?? 0} BASES`,
        dotColor: (m.baseCount ?? 0) > 0 ? '#00e5ff' : '#ff9d00',
      })),
    [arenaMaps]
  );

  const deployableUnits = useMemo(
    () =>
      Object.values(units)
        .filter((u) => !u.isBase && u.isEnabled)
        .sort(
          (a, b) => a.weightClass - b.weightClass || a.displayName.localeCompare(b.displayName)
        ),
    [units]
  );

  const rosterUnitChipOptions = useMemo<TacticalChipOption[]>(
    () =>
      deployableUnits.map((u) => ({
        value: u.unitClass,
        label: u.displayName || formatUnitClassName(u.unitClass),
        badge: u.isHarvester ? 'HARV' : `W${u.weightClass}`,
        iconUrl: getUnitSpriteUrl(u.unitClass) || undefined,
      })),
    [deployableUnits]
  );

  const showcaseChipOptions = useMemo<TacticalChipOption[]>(
    () =>
      Object.values(units)
        .filter((u) => !u.isBase || u.unitClass === 'flagship')
        .sort(
          (a, b) => a.weightClass - b.weightClass || a.displayName.localeCompare(b.displayName)
        )
        .map((u) => ({
          value: u.unitClass,
          label: u.displayName || formatUnitClassName(u.unitClass),
          badge: `W${u.weightClass}`,
          iconUrl: getUnitSpriteUrl(u.unitClass) || undefined,
        })),
    [units]
  );

  const enabledModeCount = useMemo(
    () => gameModes.filter((m) => m.isEnabled).length,
    [gameModes]
  );
  const isLastEnabledMode = Boolean(
    !isCreatingNew && savedSelected?.isEnabled && enabledModeCount <= 1
  );

  const mapsDirty = Boolean(
    savedSelected &&
      draft &&
      JSON.stringify(draft.compatibleMapIds) !== JSON.stringify(savedSelected.compatibleMapIds)
  );
  const showcaseUnitsDirty = Boolean(
    savedSelected &&
      draft &&
      JSON.stringify(draft.showcaseUnits) !== JSON.stringify(savedSelected.showcaseUnits)
  );

  const addStartingEscort = (unitClass: string) => {
    if (!draft) return;
    const cur = draft.rules.startingEscortUnits ?? [];
    if (cur.length >= 10) return;
    patchRules({ startingEscortUnits: [...cur, unitClass] });
  };

  const removeStartingEscortAt = (index: number) => {
    if (!draft) return;
    const cur = [...(draft.rules.startingEscortUnits ?? [])];
    cur.splice(index, 1);
    patchRules({ startingEscortUnits: cur });
  };

  const addModeUnitSlot = (field: 'pveEnemySlots' | 'preconfiguredPlayerSlots') => {
    if (!draft) return;
    const cur = [...(draft.rules[field] ?? [])];
    if (cur.length >= 5) return;
    const defaultClass = deployableUnits[0]?.unitClass || 'viper_interceptor';
    cur.push({ unitClass: defaultClass, pilotId: 0 });
    patchRules({ [field]: cur });
  };

  const updateModeUnitSlot = (
    field: 'pveEnemySlots' | 'preconfiguredPlayerSlots',
    index: number,
    patch: Partial<SPAModeUnitSlot>
  ) => {
    if (!draft) return;
    const cur = [...(draft.rules[field] ?? [])];
    if (!cur[index]) return;
    cur[index] = { ...cur[index], ...patch };
    patchRules({ [field]: cur });
  };

  const removeModeUnitSlot = (
    field: 'pveEnemySlots' | 'preconfiguredPlayerSlots',
    index: number
  ) => {
    if (!draft) return;
    const cur = [...(draft.rules[field] ?? [])];
    cur.splice(index, 1);
    patchRules({ [field]: cur });
  };

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
      {/* Top Mode Tab Strip */}
      <div className="shrink-0 z-20 min-h-12 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {gameModes.map((m) => {
            const active = !isCreatingNew && selectedKey === m.modeKey;
            return (
              <button
                key={m.modeKey}
                type="button"
                onClick={() => handleSelectMode(m.modeKey)}
                className={cn(
                  'h-8 px-3 inline-flex items-center gap-2 rounded-none border-2 font-mono text-[11px] font-bold uppercase tracking-wide cursor-pointer spa-snap',
                  active
                    ? 'bg-[var(--spa-cyan)] border-[var(--spa-cyan)] text-[#06070a]'
                    : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] hover:text-[var(--spa-text-primary)]'
                )}
              >
                <span
                  className={cn('size-2.5 shrink-0', active && 'border border-[#06070a]')}
                  style={{ backgroundColor: m.accentColor }}
                />
                <span>{m.displayName}</span>
                {m.isBuiltin && (
                  <span
                    className={cn(
                      'px-1 py-0.5 text-[8px] font-bold uppercase',
                      active
                        ? 'bg-[#06070a]/20 text-[#06070a]'
                        : 'bg-[var(--spa-bg-deck)] border border-[var(--spa-border-dim)] text-[var(--spa-text-muted)]'
                    )}
                  >
                    CORE
                  </span>
                )}
                {!m.isEnabled && (
                  <span className="px-1 py-0.5 text-[8px] font-bold uppercase bg-[var(--spa-danger-dim)] border border-[var(--spa-danger)] text-[var(--spa-danger)]">
                    OFF
                  </span>
                )}
              </button>
            );
          })}

          {isCreatingNew && draft && (
            <div className="h-8 px-3 inline-flex items-center gap-2 rounded-none border-2 border-[var(--spa-amber)] bg-[var(--spa-amber)] text-[#06070a] font-mono text-[11px] font-bold uppercase">
              <span
                className="size-2.5 shrink-0 border border-[#06070a]"
                style={{ backgroundColor: draft.accentColor }}
              />
              <span>{draft.displayName || 'NEW MODE'} *</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {!isCreatingNew && draft && (
            <DeckButton
              type="button"
              variant="secondary"
              size="md"
              disabled={busy}
              onClick={handleDuplicate}
            >
              <Copy className="size-3.5" />
              <span>Duplicate</span>
            </DeckButton>
          )}
          {!isCreatingNew && draft && !draft.isBuiltin && (
            <DeckButton
              type="button"
              variant="danger"
              size="md"
              disabled={busy || isLastEnabledMode}
              onClick={() => setDeleteDialogOpen(true)}
            >
              <Trash2 className="size-3.5" />
              <span>Delete</span>
            </DeckButton>
          )}
          <DeckButton
            type="button"
            variant="primary"
            size="md"
            onClick={() => setShowTemplateTray((v) => !v)}
          >
            <Plus className="size-3.5" />
            <span>New Mode</span>
          </DeckButton>
        </div>
      </div>

      {/* Mode Blueprint Template Picker Tray */}
      {showTemplateTray && (
        <div className="shrink-0 border-b-2 border-[var(--spa-amber)] bg-[#080e1a] px-5 py-3">
          <div className="max-w-7xl mx-auto flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)]">
                <Sparkles className="size-3.5" />
                <span>Choose Mode Blueprint Template</span>
              </span>
              <button
                type="button"
                onClick={() => setShowTemplateTray(false)}
                className="text-[10px] font-mono uppercase text-[var(--spa-text-muted)] hover:text-white cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {MODE_BLUEPRINT_TEMPLATES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleCreateFromTemplate(t.id)}
                  className="text-left p-2.5 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-cyan)] hover:bg-[#0d192e] spa-snap cursor-pointer flex flex-col gap-1"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="size-2.5 shrink-0" style={{ backgroundColor: t.accent }} />
                    <span className="font-display text-xs font-bold uppercase text-[var(--spa-text-primary)]">
                      {t.label}
                    </span>
                  </div>
                  <p className="font-mono text-[10px] text-[var(--spa-text-secondary)] leading-snug">
                    {t.tagline}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Scrollable Editor Deck */}
      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
        <div className="max-w-7xl mx-auto w-full flex flex-col gap-4 pb-2">
          {!draft ? (
            <div className="py-16 text-center font-mono text-xs text-[var(--spa-text-muted)]">
              Select a Game Mode or create a new one from a Blueprint Template.
            </div>
          ) : (
            <>
              {/* Live Rule Validation Warnings */}
              {validationWarnings.length > 0 && (
                <div className="rounded-none border-2 border-[var(--spa-amber)] bg-[var(--spa-amber-dim)]/30 px-4 py-2.5 flex flex-col gap-1">
                  <div className="flex items-center gap-1.5 font-display text-[11px] font-bold uppercase tracking-wider text-[var(--spa-amber-hot)]">
                    <AlertTriangle className="size-3.5 shrink-0" />
                    <span>Rule Advisory ({validationWarnings.length})</span>
                  </div>
                  {validationWarnings.map((w, idx) => (
                    <p key={idx} className="font-mono text-[11px] text-amber-100/90">
                      • {w}
                    </p>
                  ))}
                </div>
              )}

              {/* 1. Identity & Metadata */}
              <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
                  <h3 className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)]">
                    {isCreatingNew
                      ? '1. Create New Game Mode'
                      : `1. Mode Identity · ${draft.displayName}`}
                  </h3>
                  <span className="font-mono text-[10px] font-bold uppercase text-[var(--spa-text-muted)]">
                    KEY: <span className="text-[var(--spa-text-primary)]">{draft.modeKey}</span>
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                  <TacticalField
                    label="Display Name"
                    className="md:col-span-4"
                    dirty={isTopDirty('displayName')}
                    delta="MOD"
                    onUndo={
                      savedSelected
                        ? () => patchDraft({ displayName: savedSelected.displayName })
                        : undefined
                    }
                  >
                    <input
                      type="text"
                      value={draft.displayName}
                      maxLength={64}
                      onChange={(e) => patchDraft({ displayName: e.target.value })}
                      className={cn(
                        'spa-input-deck h-8 w-full px-2.5 text-xs font-semibold',
                        isTopDirty('displayName') && 'border-l-4 border-l-[var(--spa-amber)]'
                      )}
                    />
                  </TacticalField>

                  <TacticalField
                    label="Mode Key (Slug)"
                    className="md:col-span-3"
                    locked={!isCreatingNew}
                    lockedReason="Mode key is immutable after creation"
                  >
                    <input
                      type="text"
                      value={draft.modeKey}
                      disabled={!isCreatingNew}
                      maxLength={48}
                      onChange={(e) =>
                        patchDraft({
                          modeKey: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '_'),
                        })
                      }
                      className="spa-input-deck h-8 w-full px-2.5 font-mono text-xs disabled:opacity-55"
                    />
                  </TacticalField>

                  <TacticalField
                    label="Accent Color"
                    className="md:col-span-2"
                    dirty={isTopDirty('accentColor')}
                    delta={
                      savedSelected
                        ? `${savedSelected.accentColor}→${draft.accentColor}`
                        : undefined
                    }
                    onUndo={
                      savedSelected
                        ? () => patchDraft({ accentColor: savedSelected.accentColor })
                        : undefined
                    }
                  >
                    <ColorSwatchPicker
                      value={draft.accentColor}
                      onChange={(hex) => patchDraft({ accentColor: hex })}
                      title="Game Mode Accent Color"
                      ariaLabel="Game Mode Accent Color"
                      showHexLabel
                      onReset={
                        savedSelected
                          ? () => patchDraft({ accentColor: savedSelected.accentColor })
                          : undefined
                      }
                      className="h-8 w-full rounded-none border-2"
                    />
                  </TacticalField>

                  <TacticalField
                    label="Sort Order"
                    className="md:col-span-1"
                    dirty={isTopDirty('displayOrder')}
                    delta={fmtNumDelta(savedSelected?.displayOrder, draft.displayOrder)}
                    onUndo={
                      savedSelected
                        ? () => patchDraft({ displayOrder: savedSelected.displayOrder })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      max={999}
                      step={5}
                      integer
                      size="md"
                      dirty={isTopDirty('displayOrder')}
                      value={draft.displayOrder}
                      onCommit={(v) => patchDraft({ displayOrder: v })}
                    />
                  </TacticalField>

                  <div className="md:col-span-2 pt-5">
                    <TacticalSwitchRow
                      label={isLastEnabledMode ? 'Enabled (Last)' : 'Enabled'}
                      size="sm"
                      accent="emerald"
                      disabled={isLastEnabledMode}
                      checked={draft.isEnabled}
                      dirty={isTopDirty('isEnabled')}
                      baselineChecked={savedSelected?.isEnabled}
                      onCheckedChange={(v) => patchDraft({ isEnabled: v })}
                      onUndo={
                        savedSelected
                          ? () => patchDraft({ isEnabled: savedSelected.isEnabled })
                          : undefined
                      }
                    />
                  </div>
                </div>

                <TacticalField
                  label="Lobby Description"
                  dirty={isTopDirty('description')}
                  delta="MOD"
                  onUndo={
                    savedSelected
                      ? () => patchDraft({ description: savedSelected.description })
                      : undefined
                  }
                >
                  <Textarea
                    rows={2}
                    value={draft.description}
                    onChange={(e) => patchDraft({ description: e.target.value })}
                    placeholder="Concise mode briefing shown on the Arena lobby card..."
                    className={cn(
                      'spa-input-deck min-h-[54px] w-full px-2.5 py-2 font-mono text-xs resize-y',
                      isTopDirty('description') && 'border-l-4 border-l-[var(--spa-amber)]'
                    )}
                  />
                </TacticalField>
              </section>

              {/* 2. Spawning, Placement & Command Vessels */}
              <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-1.5">
                  <h4 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-emerald)]">
                    2. Spawning, Placement &amp; Command Vessels
                  </h4>
                  <span className="font-mono text-[10px] text-[var(--spa-text-muted)]">
                    {draft.rules.spawnBase
                      ? 'Placed Bases Only · Maps never spawn unplaced bases'
                      : 'Base-Free Mode · Flagships spawn dynamically across the arena'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {(
                    [
                      ['spawnBase', 'Spawn Command Base', undefined, false],
                      ['spawnFlagship', 'Spawn Mobile Flagship', undefined, false],
                      ['baseHealthIsResource', 'Base Health = Held Capital', undefined, !draft.rules.spawnBase],
                      ['basePointDefenseEnabled', 'Base Point-Defense', 'basePointDefenseEnabled', !draft.rules.spawnBase],
                      ['flagshipLossLocksDeploy', 'Lock Deploy on Flagship Loss', undefined, !draft.rules.spawnFlagship],
                      ['flagshipLossDefersToBase', 'Defer Fleet to Base on Loss', undefined, !draft.rules.spawnBase],
                      ['keepDerelictBaseOnElim', 'Keep Derelict Base to Raid', undefined, !draft.rules.spawnBase || !draft.rules.baseHealthIsResource],
                    ] as const
                  ).map(([key, label, helpKey, disabled]) => (
                    <TacticalSwitchRow
                      key={key}
                      fieldId={helpKey}
                      helpKey={helpKey}
                      label={label}
                      size="sm"
                      accent="emerald"
                      disabled={disabled}
                      checked={Boolean(draft.rules[key])}
                      dirty={isRuleDirty(key)}
                      baselineChecked={savedSelected ? Boolean(savedSelected.rules[key]) : undefined}
                      onCheckedChange={(v) => patchRules({ [key]: v })}
                      onUndo={
                        savedSelected
                          ? () => patchRules({ [key]: savedSelected.rules[key] })
                          : undefined
                      }
                    />
                  ))}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-1">
                  <TacticalField
                    label="Flagship Spawn Pattern"
                    className="md:col-span-7"
                    dirty={isRuleDirty('flagshipSpawnMode')}
                    delta="MOD"
                    onUndo={
                      savedSelected
                        ? () =>
                            patchRules({
                              flagshipSpawnMode: savedSelected.rules.flagshipSpawnMode,
                            })
                        : undefined
                    }
                  >
                    <TacticalSegmentedControl
                      value={draft.rules.flagshipSpawnMode || 'symmetric_random'}
                      onValueChange={(next) => patchRules({ flagshipSpawnMode: next })}
                      options={
                        draft.rules.spawnBase
                          ? FLAGSHIP_SPAWN_OPTIONS
                          : FLAGSHIP_SPAWN_OPTIONS.filter((o) => o.value !== 'near_base')
                      }
                      accent="emerald"
                      size="sm"
                      fullWidth
                      ariaLabel="Flagship Spawn Pattern"
                    />
                  </TacticalField>

                  <TacticalField
                    label="Deploy Launch Origin"
                    className="md:col-span-5"
                    dirty={isRuleDirty('deployOrigin')}
                    delta="MOD"
                    onUndo={
                      savedSelected
                        ? () => patchRules({ deployOrigin: savedSelected.rules.deployOrigin })
                        : undefined
                    }
                  >
                    <TacticalSegmentedControl
                      value={draft.rules.deployOrigin || 'flagship_or_base'}
                      onValueChange={(next) => patchRules({ deployOrigin: next })}
                      options={DEPLOY_ORIGIN_OPTIONS}
                      accent="cyan"
                      size="sm"
                      fullWidth
                      ariaLabel="Deploy Launch Origin"
                    />
                  </TacticalField>

                  <TacticalField
                    label="Seat Availability"
                    className="md:col-span-4"
                    locked={draft.rules.spawnBase}
                    lockedReason="Modes with Command Bases strictly use placed map bases"
                    dirty={isRuleDirty('seatAvailabilityMode')}
                    delta="MOD"
                    onUndo={
                      savedSelected
                        ? () =>
                            patchRules({
                              seatAvailabilityMode: savedSelected.rules.seatAvailabilityMode,
                            })
                        : undefined
                    }
                  >
                    <TacticalSegmentedControl
                      value={
                        draft.rules.spawnBase
                          ? 'map_anchors'
                          : draft.rules.seatAvailabilityMode || 'mode_seat_cap'
                      }
                      onValueChange={(next) => patchRules({ seatAvailabilityMode: next })}
                      options={SEAT_AVAIL_OPTIONS}
                      accent="emerald"
                      size="sm"
                      fullWidth
                      disabled={draft.rules.spawnBase}
                      ariaLabel="Seat Availability"
                    />
                  </TacticalField>

                  <TacticalField
                    label="Resource Holder"
                    className="md:col-span-2"
                    dirty={isRuleDirty('resourceHolder')}
                    delta="MOD"
                    onUndo={
                      savedSelected
                        ? () => patchRules({ resourceHolder: savedSelected.rules.resourceHolder })
                        : undefined
                    }
                  >
                    <TacticalSegmentedControl
                      value={draft.rules.resourceHolder}
                      onValueChange={(next) => patchRules({ resourceHolder: next })}
                      options={HOLDER_OPTIONS}
                      accent="emerald"
                      size="sm"
                      fullWidth
                      disabled={!draft.rules.spawnBase}
                      ariaLabel="Resource Holder"
                    />
                  </TacticalField>

                  <TacticalField
                    label="Harvester Delivery"
                    className="md:col-span-2"
                    dirty={isRuleDirty('harvesterDeliveryTarget')}
                    delta="MOD"
                    onUndo={
                      savedSelected
                        ? () =>
                            patchRules({
                              harvesterDeliveryTarget: savedSelected.rules.harvesterDeliveryTarget,
                            })
                        : undefined
                    }
                  >
                    <TacticalSegmentedControl
                      value={draft.rules.harvesterDeliveryTarget}
                      onValueChange={(next) => patchRules({ harvesterDeliveryTarget: next })}
                      options={HOLDER_OPTIONS}
                      accent="emerald"
                      size="sm"
                      fullWidth
                      disabled={!draft.rules.spawnBase}
                      ariaLabel="Harvester Delivery Target"
                    />
                  </TacticalField>

                  <TacticalField
                    label="Base Spawn Mode"
                    className="md:col-span-4"
                    dirty={isRuleDirty('baseSpawnMode')}
                    delta="MOD"
                    onUndo={
                      savedSelected
                        ? () => patchRules({ baseSpawnMode: savedSelected.rules.baseSpawnMode })
                        : undefined
                    }
                  >
                    <TacticalSegmentedControl
                      value={draft.rules.baseSpawnMode || 'map_anchor'}
                      onValueChange={(next) => patchRules({ baseSpawnMode: next })}
                      options={BASE_SPAWN_OPTIONS}
                      accent="cyan"
                      size="sm"
                      fullWidth
                      disabled={!draft.rules.spawnBase}
                      ariaLabel="Base Spawn Mode"
                    />
                  </TacticalField>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                  <TacticalField
                    label="Min Spawn Separation"
                    dirty={isRuleDirty('minSpawnSeparationPx')}
                    delta={fmtNumDelta(
                      savedSelected?.rules.minSpawnSeparationPx,
                      draft.rules.minSpawnSeparationPx
                    )}
                    onUndo={
                      savedSelected
                        ? () =>
                            patchRules({
                              minSpawnSeparationPx: savedSelected.rules.minSpawnSeparationPx,
                            })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={250}
                      max={2400}
                      step={50}
                      integer
                      unit="px"
                      scrubbable
                      dirty={isRuleDirty('minSpawnSeparationPx')}
                      value={draft.rules.minSpawnSeparationPx ?? 900}
                      onCommit={(v) => patchRules({ minSpawnSeparationPx: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    label="Arena Edge Margin"
                    dirty={isRuleDirty('spawnEdgeMarginPx')}
                    delta={fmtNumDelta(
                      savedSelected?.rules.spawnEdgeMarginPx,
                      draft.rules.spawnEdgeMarginPx
                    )}
                    onUndo={
                      savedSelected
                        ? () =>
                            patchRules({
                              spawnEdgeMarginPx: savedSelected.rules.spawnEdgeMarginPx,
                            })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={100}
                      max={600}
                      step={20}
                      integer
                      unit="px"
                      scrubbable
                      dirty={isRuleDirty('spawnEdgeMarginPx')}
                      value={draft.rules.spawnEdgeMarginPx ?? 220}
                      onCommit={(v) => patchRules({ spawnEdgeMarginPx: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    label="Obstacle Clearance"
                    dirty={isRuleDirty('spawnObstacleClearancePx')}
                    delta={fmtNumDelta(
                      savedSelected?.rules.spawnObstacleClearancePx,
                      draft.rules.spawnObstacleClearancePx
                    )}
                    onUndo={
                      savedSelected
                        ? () =>
                            patchRules({
                              spawnObstacleClearancePx:
                                savedSelected.rules.spawnObstacleClearancePx,
                            })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={40}
                      max={400}
                      step={10}
                      integer
                      unit="px"
                      scrubbable
                      dirty={isRuleDirty('spawnObstacleClearancePx')}
                      value={draft.rules.spawnObstacleClearancePx ?? 120}
                      onCommit={(v) => patchRules({ spawnObstacleClearancePx: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    label="Flagship Respawn (0=Off)"
                    dirty={isRuleDirty('flagshipRespawnSec')}
                    delta={fmtNumDelta(
                      savedSelected?.rules.flagshipRespawnSec,
                      draft.rules.flagshipRespawnSec
                    )}
                    onUndo={
                      savedSelected
                        ? () =>
                            patchRules({
                              flagshipRespawnSec: savedSelected.rules.flagshipRespawnSec,
                            })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      max={300}
                      step={5}
                      integer
                      unit="s"
                      scrubbable
                      dirty={isRuleDirty('flagshipRespawnSec')}
                      value={draft.rules.flagshipRespawnSec ?? 0}
                      onCommit={(v) => patchRules({ flagshipRespawnSec: v })}
                    />
                  </TacticalField>
                </div>
              </section>

              {/* 2B. Match Format, Respawns & Deploy Limits */}
              <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-1.5">
                  <h4 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-cyan)]">
                    Match Format, Respawns &amp; Deploy Limits
                  </h4>
                  <span className="font-mono text-[10px] text-[var(--spa-text-muted)]">
                    Solo/Squad Duels · Free Unit Respawns · Dual Deploy Caps · Full-Fleet Start
                  </span>
                </div>

                {/* Match Format & Loadout Source */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <TacticalField
                    label="Match Format"
                    className="md:col-span-5"
                    dirty={isRuleDirty('matchFormat')}
                    delta="MOD"
                    onUndo={
                      savedSelected
                        ? () => patchRules({ matchFormat: savedSelected.rules.matchFormat })
                        : undefined
                    }
                  >
                    <TacticalSegmentedControl
                      value={draft.rules.matchFormat || 'standard'}
                      onValueChange={(next) =>
                        patchRules({
                          matchFormat: next,
                          ...(next === 'solo_duel' ? { duelMaxSquadSize: 1 } : {}),
                        })
                      }
                      options={MATCH_FORMAT_OPTIONS}
                      accent="cyan"
                      size="sm"
                      fullWidth
                      ariaLabel="Match Format"
                    />
                  </TacticalField>

                  <TacticalField
                    label="Player Loadout Source"
                    className="md:col-span-5"
                    dirty={isRuleDirty('playerLoadoutMode')}
                    delta="MOD"
                    onUndo={
                      savedSelected
                        ? () =>
                            patchRules({
                              playerLoadoutMode: savedSelected.rules.playerLoadoutMode,
                            })
                        : undefined
                    }
                  >
                    <TacticalSegmentedControl
                      value={draft.rules.playerLoadoutMode || 'barracks_fleet'}
                      onValueChange={(next) => patchRules({ playerLoadoutMode: next })}
                      options={PLAYER_LOADOUT_MODE_OPTIONS}
                      accent="cyan"
                      size="sm"
                      fullWidth
                      ariaLabel="Player Loadout Source"
                    />
                  </TacticalField>

                  <TacticalField
                    label="Duel Max Squad"
                    className="md:col-span-2"
                    dirty={isRuleDirty('duelMaxSquadSize')}
                    delta={fmtNumDelta(
                      savedSelected?.rules.duelMaxSquadSize,
                      draft.rules.duelMaxSquadSize
                    )}
                    onUndo={
                      savedSelected
                        ? () =>
                            patchRules({
                              duelMaxSquadSize: savedSelected.rules.duelMaxSquadSize,
                            })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={1}
                      max={5}
                      step={1}
                      integer
                      unit="ships"
                      dirty={isRuleDirty('duelMaxSquadSize')}
                      disabled={draft.rules.matchFormat === 'solo_duel'}
                      value={
                        draft.rules.matchFormat === 'solo_duel'
                          ? 1
                          : draft.rules.duelMaxSquadSize ?? 5
                      }
                      onCommit={(v) => patchRules({ duelMaxSquadSize: v })}
                    />
                  </TacticalField>
                </div>

                {/* Full-Fleet Start, Deploy Lock, Free Cost & Pilot Toggle */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                  {(
                    [
                      ['allowPlayerPilots', 'Allow Player Pilots (Duel Picker)', 'cyan', false],
                      ['deployFullFleetOnStart', 'Deploy Full Fleet on Start', 'emerald', false],
                      [
                        'fullFleetRespectUnitCap',
                        'Full Fleet Respects Unit Cap',
                        'emerald',
                        !draft.rules.deployFullFleetOnStart &&
                          draft.rules.matchFormat !== 'full_fleet_elimination',
                      ],
                      ['disableMidMatchDeploy', 'Disable Mid-Match Deploy', 'amber', false],
                      ['freeDeployEnabled', 'Free $0 Deploys', 'amber', false],
                    ] as const
                  ).map(([key, label, accent, disabled]) => (
                    <TacticalSwitchRow
                      key={key}
                      label={label}
                      size="sm"
                      accent={accent}
                      disabled={disabled}
                      checked={Boolean(draft.rules[key])}
                      dirty={isRuleDirty(key)}
                      baselineChecked={
                        savedSelected ? Boolean(savedSelected.rules[key]) : undefined
                      }
                      onCheckedChange={(v) => patchRules({ [key]: v })}
                      onUndo={
                        savedSelected
                          ? () => patchRules({ [key]: savedSelected.rules[key] })
                          : undefined
                      }
                    />
                  ))}
                </div>

                {/* Dual Deploy Caps + Free Unit Respawns */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-1 items-start">
                  <TacticalField
                    label="Max Total Ships (0=∞)"
                    dirty={isRuleDirty('maxTotalUnitsDeployedPerSeat')}
                    delta={fmtNumDelta(
                      savedSelected?.rules.maxTotalUnitsDeployedPerSeat,
                      draft.rules.maxTotalUnitsDeployedPerSeat
                    )}
                    onUndo={
                      savedSelected
                        ? () =>
                            patchRules({
                              maxTotalUnitsDeployedPerSeat:
                                savedSelected.rules.maxTotalUnitsDeployedPerSeat ?? 0,
                            })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      max={200}
                      step={5}
                      integer
                      unit="ships"
                      scrubbable
                      dirty={isRuleDirty('maxTotalUnitsDeployedPerSeat')}
                      value={draft.rules.maxTotalUnitsDeployedPerSeat ?? 0}
                      onCommit={(v) => patchRules({ maxTotalUnitsDeployedPerSeat: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    label="Max Total Squads (0=∞)"
                    dirty={isRuleDirty('maxTotalSquadsDeployedPerSeat')}
                    delta={fmtNumDelta(
                      savedSelected?.rules.maxTotalSquadsDeployedPerSeat,
                      draft.rules.maxTotalSquadsDeployedPerSeat
                    )}
                    onUndo={
                      savedSelected
                        ? () =>
                            patchRules({
                              maxTotalSquadsDeployedPerSeat:
                                savedSelected.rules.maxTotalSquadsDeployedPerSeat ?? 0,
                            })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      max={100}
                      step={1}
                      integer
                      unit="sqds"
                      scrubbable
                      dirty={isRuleDirty('maxTotalSquadsDeployedPerSeat')}
                      value={draft.rules.maxTotalSquadsDeployedPerSeat ?? 0}
                      onCommit={(v) => patchRules({ maxTotalSquadsDeployedPerSeat: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    label="Free Respawn (0=Off)"
                    dirty={isRuleDirty('freeUnitRespawnSec')}
                    delta={fmtNumDelta(
                      savedSelected?.rules.freeUnitRespawnSec,
                      draft.rules.freeUnitRespawnSec
                    )}
                    onUndo={
                      savedSelected
                        ? () =>
                            patchRules({
                              freeUnitRespawnSec: savedSelected.rules.freeUnitRespawnSec ?? 0,
                            })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      max={120}
                      step={1}
                      integer
                      unit="s"
                      scrubbable
                      dirty={isRuleDirty('freeUnitRespawnSec')}
                      value={draft.rules.freeUnitRespawnSec ?? 0}
                      onCommit={(v) => patchRules({ freeUnitRespawnSec: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    label="Stock Lives (0=∞)"
                    dirty={isRuleDirty('freeRespawnMaxLives')}
                    delta={fmtNumDelta(
                      savedSelected?.rules.freeRespawnMaxLives,
                      draft.rules.freeRespawnMaxLives
                    )}
                    onUndo={
                      savedSelected
                        ? () =>
                            patchRules({
                              freeRespawnMaxLives: savedSelected.rules.freeRespawnMaxLives ?? 0,
                            })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      max={99}
                      step={1}
                      integer
                      unit="lives"
                      scrubbable
                      dirty={isRuleDirty('freeRespawnMaxLives')}
                      disabled={(draft.rules.freeUnitRespawnSec ?? 0) <= 0}
                      value={draft.rules.freeRespawnMaxLives ?? 0}
                      onCommit={(v) => patchRules({ freeRespawnMaxLives: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    label="Respawn Granularity"
                    dirty={isRuleDirty('freeRespawnGranularity')}
                    delta="MOD"
                    onUndo={
                      savedSelected
                        ? () =>
                            patchRules({
                              freeRespawnGranularity:
                                savedSelected.rules.freeRespawnGranularity || 'individual',
                            })
                        : undefined
                    }
                  >
                    <TacticalSegmentedControl
                      value={draft.rules.freeRespawnGranularity || 'individual'}
                      onValueChange={(next) => patchRules({ freeRespawnGranularity: next })}
                      options={RESPAWN_GRANULARITY_OPTIONS}
                      accent="magenta"
                      size="sm"
                      fullWidth
                      disabled={(draft.rules.freeUnitRespawnSec ?? 0) <= 0}
                      ariaLabel="Respawn Granularity"
                    />
                  </TacticalField>

                  <div className="pt-5">
                    <TacticalSwitchRow
                      label="Preserve Pilots"
                      size="sm"
                      accent="magenta"
                      disabled={(draft.rules.freeUnitRespawnSec ?? 0) <= 0}
                      checked={draft.rules.respawnPreservesPilots ?? true}
                      dirty={isRuleDirty('respawnPreservesPilots')}
                      baselineChecked={savedSelected?.rules.respawnPreservesPilots ?? true}
                      onCheckedChange={(v) => patchRules({ respawnPreservesPilots: v })}
                      onUndo={
                        savedSelected
                          ? () =>
                              patchRules({
                                respawnPreservesPilots:
                                  savedSelected.rules.respawnPreservesPilots ?? true,
                              })
                          : undefined
                      }
                    />
                  </div>
                </div>

                {/* Admin-Configured PvE Enemy Unit/Pilot Slots & Optional Preconfigured Player Slots */}
                <div
                  className={cn(
                    'grid grid-cols-1 gap-3 pt-1',
                    draft.rules.playerLoadoutMode === 'mode_preconfigured' && 'lg:grid-cols-2'
                  )}
                >
                  {(
                    [
                      {
                        field: 'pveEnemySlots' as const,
                        title: `PvE Enemy Unit/Pilot Slots (${(draft.rules.pveEnemySlots ?? []).length}/5)`,
                        emptyText:
                          'Empty — PvE AI uses its commander loadout first squad in duel formats.',
                        visible: true,
                      },
                      {
                        field: 'preconfiguredPlayerSlots' as const,
                        title: `Preconfigured Player Slots (${(draft.rules.preconfiguredPlayerSlots ?? []).length}/5)`,
                        emptyText:
                          'Add 1–5 ships + optional pilots that every human player spawns with.',
                        visible: draft.rules.playerLoadoutMode === 'mode_preconfigured',
                      },
                    ] as const
                  )
                    .filter((cfg) => cfg.visible)
                    .map(({ field, title, emptyText }) => {
                      const list = draft.rules[field] ?? [];
                      return (
                        <TacticalField
                          key={field}
                          label={title}
                          dirty={isRuleDirty(field)}
                          delta="MOD"
                          onUndo={
                            savedSelected
                              ? () =>
                                  patchRules({
                                    [field]: [...(savedSelected.rules[field] ?? [])],
                                  })
                              : undefined
                          }
                        >
                          <div className="flex flex-col gap-2 p-2.5 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)]">
                            {list.length === 0 ? (
                              <div className="font-mono text-[10px] text-[var(--spa-text-muted)]">
                                {emptyText}
                              </div>
                            ) : (
                              <div className="flex flex-col gap-1.5">
                                {list.map((slot, idx) => (
                                  <div
                                    key={`${field}-${idx}`}
                                    className="flex flex-wrap sm:flex-nowrap items-center gap-2 bg-[#0b1526] border border-[var(--spa-border-dim)] px-2 py-1.5"
                                  >
                                    <span className="font-mono text-[10px] font-bold text-[var(--spa-cyan)] w-5 shrink-0">
                                      #{idx + 1}
                                    </span>
                                    <select
                                      value={slot.unitClass}
                                      onChange={(e) =>
                                        updateModeUnitSlot(field, idx, {
                                          unitClass: e.target.value,
                                        })
                                      }
                                      className="spa-input-deck h-7 flex-1 min-w-[140px] px-2 font-mono text-[11px]"
                                    >
                                      {deployableUnits.map((u) => (
                                        <option key={u.unitClass} value={u.unitClass}>
                                          {u.displayName || formatUnitClassName(u.unitClass)} (W
                                          {u.weightClass})
                                        </option>
                                      ))}
                                    </select>
                                    <select
                                      value={String(slot.pilotId ?? 0)}
                                      onChange={(e) =>
                                        updateModeUnitSlot(field, idx, {
                                          pilotId: Number(e.target.value) || 0,
                                        })
                                      }
                                      className="spa-input-deck h-7 flex-1 min-w-[140px] px-2 font-mono text-[11px]"
                                    >
                                      <option value="0">No Pilot (Default AI)</option>
                                      {pilotCatalog.map((p) => (
                                        <option key={p.pilotId} value={String(p.pilotId)}>
                                          {p.name} [{p.rankSlug}]
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      onClick={() => removeModeUnitSlot(field, idx)}
                                      className="text-[var(--spa-text-muted)] hover:text-[var(--spa-danger)] cursor-pointer p-1"
                                      aria-label={`Remove slot ${idx + 1}`}
                                    >
                                      <X className="size-3.5" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                            <div>
                              <button
                                type="button"
                                disabled={list.length >= 5 || deployableUnits.length === 0}
                                onClick={() => addModeUnitSlot(field)}
                                className="h-7 px-2.5 inline-flex items-center gap-1.5 bg-[#0e1b30] border border-[var(--spa-border-cyan)] text-[10px] font-mono font-bold uppercase text-[var(--spa-cyan)] hover:bg-[var(--spa-cyan)] hover:text-[#06070a] disabled:opacity-40 cursor-pointer spa-snap"
                              >
                                <Plus className="size-3" />
                                <span>Add Slot</span>
                              </button>
                            </div>
                          </div>
                        </TacticalField>
                      );
                    })}
                </div>
              </section>

              {/* 3. Teams/Co-op & Win Conditions */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
                  <h4 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-cyan)] border-b-2 border-[var(--spa-border-dim)] pb-1.5">
                    3. Teams &amp; Co-op Rules (1v1 · 1v2 · 2v2 · 1v3 · FFA)
                  </h4>

                  <TacticalField
                    label="Allowed Team Format"
                    dirty={isRuleDirty('teamFormat')}
                    delta="MOD"
                    onUndo={
                      savedSelected
                        ? () => patchRules({ teamFormat: savedSelected.rules.teamFormat })
                        : undefined
                    }
                  >
                    <TacticalSegmentedControl
                      value={draft.rules.teamFormat || 'any'}
                      onValueChange={(next) =>
                        patchRules({
                          teamFormat: next,
                          allowTeams: next !== 'ffa_only',
                        })
                      }
                      options={TEAM_FORMAT_OPTIONS}
                      accent="cyan"
                      size="sm"
                      fullWidth
                      ariaLabel="Allowed Team Format"
                    />
                  </TacticalField>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(
                      [
                        ['allowTeams', 'Enable Teams / Co-op'],
                        ['sharedTeamCapitalVictory', 'Shared Team Capital Goal'],
                        ['sharedAlliedHealing', 'Allied Repair & Rally Auras'],
                        ['friendlyFireEnabled', 'Friendly Fire (Hardcore)'],
                      ] as const
                    ).map(([key, label]) => (
                      <TacticalSwitchRow
                        key={key}
                        label={label}
                        size="sm"
                        accent={key === 'friendlyFireEnabled' ? 'amber' : 'cyan'}
                        checked={Boolean(draft.rules[key])}
                        dirty={isRuleDirty(key)}
                        baselineChecked={
                          savedSelected ? Boolean(savedSelected.rules[key]) : undefined
                        }
                        onCheckedChange={(v) => patchRules({ [key]: v })}
                        onUndo={
                          savedSelected
                            ? () => patchRules({ [key]: savedSelected.rules[key] })
                            : undefined
                        }
                      />
                    ))}
                  </div>
                </section>

                <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
                  <h4 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)] border-b-2 border-[var(--spa-border-dim)] pb-1.5">
                    4. Win Conditions, Kill Target &amp; Timer
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(
                      [
                        ['enableBaseDestructionVictory', 'Base Destruction Victory', 'enableBaseDestructionVictory'],
                        ['enableFlagshipEliminationVictory', 'Flagship Kill Eliminates', undefined],
                        ['enableCapitalVictory', 'Capital Goal Victory', 'enableCapitalVictory'],
                        ['enableBankruptcyElimination', 'Bankruptcy Elimination', 'enableBankruptcyElimination'],
                      ] as const
                    ).map(([key, label, helpKey]) => (
                      <TacticalSwitchRow
                        key={key}
                        fieldId={helpKey}
                        helpKey={helpKey}
                        label={label}
                        size="sm"
                        accent="amber"
                        checked={draft.winConditions[key]}
                        dirty={isWinDirty(key)}
                        baselineChecked={savedSelected?.winConditions[key]}
                        onCheckedChange={(v) => patchWin({ [key]: v })}
                        onUndo={
                          savedSelected
                            ? () => patchWin({ [key]: savedSelected.winConditions[key] })
                            : undefined
                        }
                      />
                    ))}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
                    <TacticalField
                      label="Kill Target (0 = Off)"
                      dirty={isWinDirty('killScoreVictoryTarget')}
                      delta={fmtNumDelta(
                        savedSelected?.winConditions.killScoreVictoryTarget,
                        draft.winConditions.killScoreVictoryTarget
                      )}
                      onUndo={
                        savedSelected
                          ? () =>
                              patchWin({
                                killScoreVictoryTarget:
                                  savedSelected.winConditions.killScoreVictoryTarget ?? 0,
                              })
                          : undefined
                      }
                    >
                      <TacticalNumberInput
                        min={0}
                        max={500}
                        step={5}
                        integer
                        unit="kills"
                        scrubbable
                        dirty={isWinDirty('killScoreVictoryTarget')}
                        value={draft.winConditions.killScoreVictoryTarget ?? 0}
                        onCommit={(v) => patchWin({ killScoreVictoryTarget: v })}
                      />
                    </TacticalField>

                    <TacticalField
                      fieldId="matchTimeLimitSec"
                      helpKey="matchTimeLimitSec"
                      label="Time Limit (0 = ∞)"
                      dirty={isRuleDirty('matchTimeLimitSec')}
                      delta={fmtNumDelta(
                        savedSelected?.rules.matchTimeLimitSec,
                        draft.rules.matchTimeLimitSec
                      )}
                      onUndo={
                        savedSelected
                          ? () =>
                              patchRules({
                                matchTimeLimitSec: Math.max(
                                  0,
                                  savedSelected.rules.matchTimeLimitSec ?? 0
                                ),
                              })
                          : undefined
                      }
                    >
                      <TacticalNumberInput
                        min={0}
                        step={30}
                        integer
                        unit="s"
                        scrubbable
                        dirty={isRuleDirty('matchTimeLimitSec')}
                        value={Math.max(0, draft.rules.matchTimeLimitSec ?? 0)}
                        onCommit={(v) => patchRules({ matchTimeLimitSec: v })}
                      />
                    </TacticalField>

                    <TacticalField
                      fieldId="tiebreakerMode"
                      helpKey="tiebreakerMode"
                      label="Tiebreaker"
                      className="col-span-2 sm:col-span-3"
                      dirty={isRuleDirty('tiebreakerMode')}
                      delta="MOD"
                      onUndo={
                        savedSelected
                          ? () =>
                              patchRules({
                                tiebreakerMode:
                                  savedSelected.rules.tiebreakerMode || 'highest_capital',
                              })
                          : undefined
                      }
                    >
                      <TacticalSegmentedControl
                        value={draft.rules.tiebreakerMode || 'highest_capital'}
                        onValueChange={(next) => patchRules({ tiebreakerMode: next })}
                        options={TIEBREAKER_OPTIONS}
                        accent="amber"
                        size="sm"
                        fullWidth
                        ariaLabel="Tiebreaker Mode"
                      />
                    </TacticalField>
                  </div>
                </section>
              </div>

              {/* 5. Economy, Combat & Pace Multipliers */}
              <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
                <h4 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-cyan)] border-b-2 border-[var(--spa-border-dim)] pb-1.5">
                  5. Economy, Combat Multipliers &amp; Base-Raid Tuning
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  <TacticalField
                    fieldId="startingResource"
                    helpKey="startingResource"
                    label="Starting Capital"
                    dirty={isRuleDirty('startingResource')}
                    delta={fmtNumDelta(
                      savedSelected?.rules.startingResource,
                      draft.rules.startingResource
                    )}
                    onUndo={
                      savedSelected
                        ? () => patchRules({ startingResource: savedSelected.rules.startingResource })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      step={50}
                      integer
                      unit="$"
                      scrubbable
                      dirty={isRuleDirty('startingResource')}
                      value={draft.rules.startingResource}
                      onCommit={(v) => patchRules({ startingResource: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="maxResourceMeter"
                    helpKey="maxResourceMeter"
                    label="Victory Goal"
                    dirty={isRuleDirty('maxResourceMeter')}
                    delta={fmtNumDelta(
                      savedSelected?.rules.maxResourceMeter,
                      draft.rules.maxResourceMeter
                    )}
                    onUndo={
                      savedSelected
                        ? () => patchRules({ maxResourceMeter: savedSelected.rules.maxResourceMeter })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={100}
                      step={100}
                      integer
                      unit="$"
                      scrubbable
                      dirty={isRuleDirty('maxResourceMeter')}
                      value={draft.rules.maxResourceMeter}
                      onCommit={(v) => patchRules({ maxResourceMeter: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="passiveCapitalPerSec"
                    helpKey="passiveCapitalPerSec"
                    label="Passive Income"
                    dirty={isRuleDirty('passiveCapitalPerSec')}
                    delta={fmtNumDelta(
                      savedSelected?.rules.passiveCapitalPerSec,
                      draft.rules.passiveCapitalPerSec
                    )}
                    onUndo={
                      savedSelected
                        ? () =>
                            patchRules({
                              passiveCapitalPerSec: savedSelected.rules.passiveCapitalPerSec ?? 0,
                            })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      step={5}
                      integer
                      unit="$/s"
                      scrubbable
                      dirty={isRuleDirty('passiveCapitalPerSec')}
                      value={draft.rules.passiveCapitalPerSec ?? 0}
                      onCommit={(v) => patchRules({ passiveCapitalPerSec: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="maxActiveUnitsPerSeat"
                    helpKey="maxActiveUnitsPerSeat"
                    label="Unit Cap / Seat"
                    dirty={isRuleDirty('maxActiveUnitsPerSeat')}
                    delta={fmtNumDelta(
                      savedSelected?.rules.maxActiveUnitsPerSeat,
                      draft.rules.maxActiveUnitsPerSeat
                    )}
                    onUndo={
                      savedSelected
                        ? () =>
                            patchRules({
                              maxActiveUnitsPerSeat: savedSelected.rules.maxActiveUnitsPerSeat,
                            })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={1}
                      max={120}
                      step={1}
                      integer
                      unit="cap"
                      scrubbable
                      dirty={isRuleDirty('maxActiveUnitsPerSeat')}
                      value={draft.rules.maxActiveUnitsPerSeat}
                      onCommit={(v) => patchRules({ maxActiveUnitsPerSeat: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    label="Unit Cost Mult"
                    dirty={isRuleDirty('unitCostMult')}
                    delta={fmtNumDelta(savedSelected?.rules.unitCostMult, draft.rules.unitCostMult)}
                    onUndo={
                      savedSelected
                        ? () => patchRules({ unitCostMult: savedSelected.rules.unitCostMult })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0.25}
                      max={4}
                      step={0.05}
                      unit="×"
                      scrubbable
                      dirty={isRuleDirty('unitCostMult')}
                      value={draft.rules.unitCostMult ?? 1}
                      onCommit={(v) => patchRules({ unitCostMult: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    label="Harvest Yield Mult"
                    dirty={isRuleDirty('harvestYieldMult')}
                    delta={fmtNumDelta(
                      savedSelected?.rules.harvestYieldMult,
                      draft.rules.harvestYieldMult
                    )}
                    onUndo={
                      savedSelected
                        ? () =>
                            patchRules({ harvestYieldMult: savedSelected.rules.harvestYieldMult })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0.25}
                      max={5}
                      step={0.1}
                      unit="×"
                      scrubbable
                      dirty={isRuleDirty('harvestYieldMult')}
                      value={draft.rules.harvestYieldMult ?? 1}
                      onCommit={(v) => patchRules({ harvestYieldMult: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    label="Weapon Dmg Mult"
                    dirty={isRuleDirty('damageMult')}
                    delta={fmtNumDelta(savedSelected?.rules.damageMult, draft.rules.damageMult)}
                    onUndo={
                      savedSelected
                        ? () => patchRules({ damageMult: savedSelected.rules.damageMult })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0.25}
                      max={4}
                      step={0.05}
                      unit="×"
                      scrubbable
                      dirty={isRuleDirty('damageMult')}
                      value={draft.rules.damageMult ?? 1}
                      onCommit={(v) => patchRules({ damageMult: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    label="Ship Speed Mult"
                    dirty={isRuleDirty('speedMult')}
                    delta={fmtNumDelta(savedSelected?.rules.speedMult, draft.rules.speedMult)}
                    onUndo={
                      savedSelected
                        ? () => patchRules({ speedMult: savedSelected.rules.speedMult })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0.4}
                      max={2.5}
                      step={0.05}
                      unit="×"
                      scrubbable
                      dirty={isRuleDirty('speedMult')}
                      value={draft.rules.speedMult ?? 1}
                      onCommit={(v) => patchRules({ speedMult: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    label="Flagship HP Mult"
                    dirty={isRuleDirty('flagshipHpMult')}
                    delta={fmtNumDelta(
                      savedSelected?.rules.flagshipHpMult,
                      draft.rules.flagshipHpMult
                    )}
                    onUndo={
                      savedSelected
                        ? () => patchRules({ flagshipHpMult: savedSelected.rules.flagshipHpMult })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0.25}
                      max={5}
                      step={0.1}
                      unit="×"
                      scrubbable
                      dirty={isRuleDirty('flagshipHpMult')}
                      value={draft.rules.flagshipHpMult ?? 1}
                      onCommit={(v) => patchRules({ flagshipHpMult: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    label="Base HP Mult"
                    dirty={isRuleDirty('baseHpMult')}
                    delta={fmtNumDelta(savedSelected?.rules.baseHpMult, draft.rules.baseHpMult)}
                    onUndo={
                      savedSelected
                        ? () => patchRules({ baseHpMult: savedSelected.rules.baseHpMult })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0.25}
                      max={5}
                      step={0.1}
                      unit="×"
                      scrubbable
                      dirty={isRuleDirty('baseHpMult')}
                      value={draft.rules.baseHpMult ?? 1}
                      onCommit={(v) => patchRules({ baseHpMult: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    label="Deploy CD Mult"
                    dirty={isRuleDirty('deployCooldownMult')}
                    delta={fmtNumDelta(
                      savedSelected?.rules.deployCooldownMult,
                      draft.rules.deployCooldownMult
                    )}
                    onUndo={
                      savedSelected
                        ? () =>
                            patchRules({
                              deployCooldownMult: savedSelected.rules.deployCooldownMult,
                            })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      max={4}
                      step={0.1}
                      unit="×"
                      scrubbable
                      dirty={isRuleDirty('deployCooldownMult')}
                      value={draft.rules.deployCooldownMult ?? 1}
                      onCommit={(v) => patchRules({ deployCooldownMult: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    label="Cargo Drop Override"
                    dirty={isRuleDirty('cargoDropPctOverride')}
                    delta={fmtNumDelta(
                      savedSelected?.rules.cargoDropPctOverride,
                      draft.rules.cargoDropPctOverride
                    )}
                    onUndo={
                      savedSelected
                        ? () =>
                            patchRules({
                              cargoDropPctOverride: savedSelected.rules.cargoDropPctOverride,
                            })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={-1}
                      max={1}
                      step={0.1}
                      unit="-1=def"
                      scrubbable
                      dirty={isRuleDirty('cargoDropPctOverride')}
                      value={draft.rules.cargoDropPctOverride ?? -1}
                      onCommit={(v) => patchRules({ cargoDropPctOverride: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="baseSafeZoneRadius"
                    helpKey="baseSafeZoneRadius"
                    label="Safe Zone Radius"
                    dirty={isRuleDirty('baseSafeZoneRadius')}
                    delta={fmtNumDelta(
                      savedSelected?.rules.baseSafeZoneRadius,
                      draft.rules.baseSafeZoneRadius
                    )}
                    onUndo={
                      savedSelected
                        ? () =>
                            patchRules({
                              baseSafeZoneRadius: savedSelected.rules.baseSafeZoneRadius ?? 0,
                            })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      step={15}
                      unit="px"
                      scrubbable
                      dirty={isRuleDirty('baseSafeZoneRadius')}
                      value={draft.rules.baseSafeZoneRadius ?? 0}
                      onCommit={(v) => patchRules({ baseSafeZoneRadius: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="baseRaidDamagePerDrop"
                    helpKey="baseRaidDamagePerDrop"
                    label="Raid Dmg / Drop"
                    dirty={isRuleDirty('baseRaidDamagePerDrop')}
                    delta={fmtNumDelta(
                      savedSelected?.rules.baseRaidDamagePerDrop,
                      draft.rules.baseRaidDamagePerDrop
                    )}
                    onUndo={
                      savedSelected
                        ? () =>
                            patchRules({
                              baseRaidDamagePerDrop: savedSelected.rules.baseRaidDamagePerDrop,
                            })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      step={100}
                      unit="dmg"
                      scrubbable
                      dirty={isRuleDirty('baseRaidDamagePerDrop')}
                      value={draft.rules.baseRaidDamagePerDrop}
                      onCommit={(v) => patchRules({ baseRaidDamagePerDrop: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="baseRaidCargoValue"
                    helpKey="baseRaidCargoValue"
                    label="Raid Cargo Value"
                    dirty={isRuleDirty('baseRaidCargoValue')}
                    delta={fmtNumDelta(
                      savedSelected?.rules.baseRaidCargoValue,
                      draft.rules.baseRaidCargoValue
                    )}
                    onUndo={
                      savedSelected
                        ? () =>
                            patchRules({
                              baseRaidCargoValue: savedSelected.rules.baseRaidCargoValue,
                            })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      step={25}
                      unit="$"
                      scrubbable
                      dirty={isRuleDirty('baseRaidCargoValue')}
                      value={draft.rules.baseRaidCargoValue}
                      onCommit={(v) => patchRules({ baseRaidCargoValue: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="cargoBoxColorHex"
                    helpKey="cargoBoxColorHex"
                    label="Cargo Box Color"
                    dirty={isRuleDirty('cargoBoxColorHex')}
                    delta={
                      savedSelected
                        ? `${savedSelected.rules.cargoBoxColorHex}→${draft.rules.cargoBoxColorHex}`
                        : undefined
                    }
                    onUndo={
                      savedSelected
                        ? () => patchRules({ cargoBoxColorHex: savedSelected.rules.cargoBoxColorHex })
                        : undefined
                    }
                  >
                    <ColorSwatchPicker
                      value={draft.rules.cargoBoxColorHex || '#22c55e'}
                      onChange={(hex) => patchRules({ cargoBoxColorHex: hex })}
                      title="Cargo Box Color"
                      ariaLabel="Cargo Box Color"
                      showHexLabel
                      onReset={
                        savedSelected
                          ? () =>
                              patchRules({ cargoBoxColorHex: savedSelected.rules.cargoBoxColorHex })
                          : undefined
                      }
                      className="h-7 w-full rounded-none border-2"
                    />
                  </TacticalField>
                </div>
              </section>

              {/* 6. Starting Escort Fleet & Unit Roster Rules */}
              <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[var(--spa-border-dim)] pb-2">
                  <h4 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)]">
                    6. Starting Escort Fleet &amp; Unit Roster Rules
                  </h4>
                  <TacticalSwitchRow
                    label="Allow Harvesters"
                    size="sm"
                    accent="emerald"
                    checked={draft.rules.enableHarvesters ?? true}
                    dirty={isRuleDirty('enableHarvesters')}
                    baselineChecked={savedSelected?.rules.enableHarvesters ?? true}
                    onCheckedChange={(v) => patchRules({ enableHarvesters: v })}
                    onUndo={
                      savedSelected
                        ? () =>
                            patchRules({
                              enableHarvesters: savedSelected.rules.enableHarvesters ?? true,
                            })
                        : undefined
                    }
                  />
                </div>

                {/* Starting Escort Fleet Builder */}
                <TacticalField
                  label={`Free Starting Escort Ships (${(draft.rules.startingEscortUnits ?? []).length}/10)`}
                  dirty={isRuleDirty('startingEscortUnits')}
                  delta="MOD"
                  onUndo={
                    savedSelected
                      ? () =>
                          patchRules({
                            startingEscortUnits: [...(savedSelected.rules.startingEscortUnits ?? [])],
                          })
                      : undefined
                  }
                >
                  <div className="flex flex-col gap-2">
                    {(draft.rules.startingEscortUnits ?? []).length > 0 ? (
                      <div className="flex flex-wrap gap-1.5 p-2 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)]">
                        {(draft.rules.startingEscortUnits ?? []).map((cls, idx) => {
                          const url = getUnitSpriteUrl(cls);
                          const name = units[cls]?.displayName || formatUnitClassName(cls);
                          return (
                            <span
                              key={`${cls}-${idx}`}
                              className="inline-flex items-center gap-1.5 px-2 py-1 bg-[#0b1526] border border-[var(--spa-border-cyan)] font-mono text-[10px] text-[var(--spa-text-primary)]"
                            >
                              {url && (
                                <img
                                  src={url}
                                  alt=""
                                  className="size-4 object-contain"
                                  draggable={false}
                                />
                              )}
                              <span>{name}</span>
                              <button
                                type="button"
                                onClick={() => removeStartingEscortAt(idx)}
                                className="text-[var(--spa-text-muted)] hover:text-[var(--spa-danger)] cursor-pointer"
                                aria-label={`Remove ${name}`}
                              >
                                <X className="size-3" />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="px-2.5 py-1.5 bg-[var(--spa-surface-well)] border border-dashed border-[var(--spa-border-dim)] font-mono text-[10px] text-[var(--spa-text-muted)]">
                        No free starting escorts — click any ship below to spawn it alongside every commander on round start.
                      </div>
                    )}

                    <div className="flex flex-wrap gap-1.5">
                      {deployableUnits.map((u) => {
                        const url = getUnitSpriteUrl(u.unitClass);
                        return (
                          <button
                            key={u.unitClass}
                            type="button"
                            disabled={(draft.rules.startingEscortUnits ?? []).length >= 10}
                            onClick={() => addStartingEscort(u.unitClass)}
                            className="h-7 px-2 inline-flex items-center gap-1.5 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] hover:border-[var(--spa-amber)] text-[10px] font-mono text-[var(--spa-text-secondary)] hover:text-white disabled:opacity-40 cursor-pointer spa-snap"
                          >
                            {url && (
                              <img
                                src={url}
                                alt=""
                                className="size-4 object-contain"
                                draggable={false}
                              />
                            )}
                            <span>+ {u.displayName || formatUnitClassName(u.unitClass)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </TacticalField>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-1">
                  <TacticalField
                    label={`Allowed Units Only (${(draft.rules.allowedUnitClasses ?? []).length === 0 ? 'All Enabled' : `${draft.rules.allowedUnitClasses?.length} Allowlisted`})`}
                    dirty={isRuleDirty('allowedUnitClasses')}
                    delta="MOD"
                    onUndo={
                      savedSelected
                        ? () =>
                            patchRules({
                              allowedUnitClasses: [...(savedSelected.rules.allowedUnitClasses ?? [])],
                            })
                        : undefined
                    }
                  >
                    <TacticalChipMatrix
                      label="UNIT ALLOWLIST (EMPTY = ALL)"
                      options={rosterUnitChipOptions}
                      selectedValues={draft.rules.allowedUnitClasses ?? []}
                      onChange={(next) => patchRules({ allowedUnitClasses: next })}
                      accent="emerald"
                      columnsClassName="grid-cols-2 sm:grid-cols-3"
                      emptyText="No deployable units."
                    />
                  </TacticalField>

                  <TacticalField
                    label={`Banned Units (${(draft.rules.bannedUnitClasses ?? []).length} Banned)`}
                    dirty={isRuleDirty('bannedUnitClasses')}
                    delta="MOD"
                    onUndo={
                      savedSelected
                        ? () =>
                            patchRules({
                              bannedUnitClasses: [...(savedSelected.rules.bannedUnitClasses ?? [])],
                            })
                        : undefined
                    }
                  >
                    <TacticalChipMatrix
                      label="UNIT BANLIST"
                      options={rosterUnitChipOptions}
                      selectedValues={draft.rules.bannedUnitClasses ?? []}
                      onChange={(next) => patchRules({ bannedUnitClasses: next })}
                      accent="amber"
                      columnsClassName="grid-cols-2 sm:grid-cols-3"
                      emptyText="No deployable units."
                    />
                  </TacticalField>
                </div>
              </section>

              {/* 7. Map Compatibility */}
              <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[var(--spa-border-dim)] pb-2">
                  <div className="flex items-center gap-2">
                    <h4 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-magenta)]">
                      7. Map Compatibility
                    </h4>
                    <span className="font-mono text-[10px] text-[var(--spa-text-secondary)]">
                      (
                      {draft.compatibleMapIds.length === 0
                        ? 'All Matching Maps'
                        : `${draft.compatibleMapIds.length} Allowlisted`}
                      )
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <TacticalSwitchRow
                      label="Requires Base Anchors"
                      size="sm"
                      accent="magenta"
                      checked={draft.requiresBaseAnchors}
                      dirty={isTopDirty('requiresBaseAnchors')}
                      baselineChecked={savedSelected?.requiresBaseAnchors}
                      onCheckedChange={(v) => patchDraft({ requiresBaseAnchors: v })}
                      onUndo={
                        savedSelected
                          ? () =>
                              patchDraft({ requiresBaseAnchors: savedSelected.requiresBaseAnchors })
                          : undefined
                      }
                    />

                    <div className="flex items-center gap-2">
                      <TacticalField
                        fieldId="minPlayersToStart"
                        helpKey="minPlayersToStart"
                        label="Min Seats"
                        className="w-24"
                        dirty={isTopDirty('minSeats')}
                        delta={fmtNumDelta(savedSelected?.minSeats, draft.minSeats)}
                        onUndo={
                          savedSelected
                            ? () => patchDraft({ minSeats: savedSelected.minSeats })
                            : undefined
                        }
                      >
                        <TacticalNumberInput
                          min={1}
                          max={4}
                          step={1}
                          integer
                          dirty={isTopDirty('minSeats')}
                          value={draft.minSeats}
                          onCommit={(v) =>
                            patchDraft({
                              minSeats: v,
                              maxSeats: Math.max(v, draft.maxSeats),
                            })
                          }
                        />
                      </TacticalField>

                      <TacticalField
                        label="Max Seats"
                        className="w-24"
                        dirty={isTopDirty('maxSeats')}
                        delta={fmtNumDelta(savedSelected?.maxSeats, draft.maxSeats)}
                        onUndo={
                          savedSelected
                            ? () => patchDraft({ maxSeats: savedSelected.maxSeats })
                            : undefined
                        }
                      >
                        <TacticalNumberInput
                          min={draft.minSeats}
                          max={4}
                          step={1}
                          integer
                          dirty={isTopDirty('maxSeats')}
                          value={draft.maxSeats}
                          onCommit={(v) => patchDraft({ maxSeats: v })}
                        />
                      </TacticalField>
                    </div>
                  </div>
                </div>

                <p className="font-mono text-[10px] text-[var(--spa-text-secondary)]">
                  Leave all maps unselected to allow every Arena map satisfying Base Anchor &amp;
                  seat bounds, or select specific maps to lock this mode to an allowlist.
                </p>

                <TacticalField
                  label="Arena Map Allowlist"
                  dirty={mapsDirty}
                  delta="MOD"
                  onUndo={
                    savedSelected
                      ? () => patchDraft({ compatibleMapIds: [...savedSelected.compatibleMapIds] })
                      : undefined
                  }
                >
                  <TacticalChipMatrix
                    label="COMPATIBLE MAPS"
                    options={mapChipOptions}
                    selectedValues={draft.compatibleMapIds.map(String)}
                    onChange={(next) =>
                      patchDraft({
                        compatibleMapIds: next
                          .map((s) => Number(s))
                          .filter((n) => Number.isFinite(n)),
                      })
                    }
                    accent="magenta"
                    columnsClassName="grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
                    emptyText="No Arena maps found."
                  />
                </TacticalField>
              </section>

              {/* 8. Lobby Mode Card Vignette */}
              <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[var(--spa-border-dim)] pb-2">
                  <h4 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-cyan)]">
                    8. Lobby Mode Card Vignette
                  </h4>
                  <TacticalField
                    label="Showcase Scene"
                    dirty={isTopDirty('showcaseScene')}
                    delta={
                      savedSelected
                        ? `${savedSelected.showcaseScene}→${draft.showcaseScene}`
                        : undefined
                    }
                    onUndo={
                      savedSelected
                        ? () => patchDraft({ showcaseScene: savedSelected.showcaseScene })
                        : undefined
                    }
                    className="min-w-[260px]"
                  >
                    <TacticalSegmentedControl
                      value={draft.showcaseScene}
                      onValueChange={(next) => patchDraft({ showcaseScene: next })}
                      options={SHOWCASE_SCENE_OPTIONS}
                      accent="cyan"
                      size="sm"
                      fullWidth
                      ariaLabel="Lobby Showcase Scene"
                    />
                  </TacticalField>
                </div>

                <TacticalField
                  label="Showcase Fleet Units"
                  dirty={showcaseUnitsDirty}
                  delta="MOD"
                  onUndo={
                    savedSelected
                      ? () => patchDraft({ showcaseUnits: [...savedSelected.showcaseUnits] })
                      : undefined
                  }
                >
                  <TacticalChipMatrix
                    label="VIGNETTE UNITS"
                    options={showcaseChipOptions}
                    selectedValues={draft.showcaseUnits}
                    onChange={(next) => patchDraft({ showcaseUnits: next })}
                    maxSelected={6}
                    accent="cyan"
                    columnsClassName="grid-cols-2 sm:grid-cols-3 lg:grid-cols-4"
                    emptyText="No eligible showcase units."
                  />
                </TacticalField>
              </section>
            </>
          )}
        </div>
      </div>

      {/* Docked Commit Bar */}
      <WorkbenchCommitBar
        alwaysVisible
        dirtyCount={dirtyFieldCount}
        saving={busy}
        statusMessage={statusMsg}
        errorMessage={errorMsg}
        onDismissToast={() => {
          setStatusMsg(null);
          setErrorMsg(null);
        }}
        canUndo={draftStack.canUndo}
        onUndo={() => draftStack.undo()}
        onDiscard={handleDiscard}
        onCommit={() => void handleSave()}
        commitLabel={isCreatingNew ? 'CREATE MODE' : 'COMMIT MODE'}
        hotkeysDisabled={deleteDialogOpen || pendingNav !== null}
      />

      <AdminConfirmDialog
        open={deleteDialogOpen && Boolean(draft)}
        accent="danger"
        title="Delete Custom Game Mode"
        description="Permanently delete this custom Game Mode from PostgreSQL. Existing lobbies using this mode will fall back to default."
        impactItems={
          draft
            ? [
                { label: 'Display Name', value: draft.displayName, tone: 'danger' },
                { label: 'Mode Key', value: draft.modeKey },
              ]
            : undefined
        }
        confirmLabel="Delete Mode"
        busy={busy}
        onCancel={() => setDeleteDialogOpen(false)}
        onConfirm={() => void handleDelete()}
      />

      <UnsavedChangesGuardDialog
        open={pendingNav !== null}
        title="Unsaved Game Mode Changes"
        description={`Game Mode "${draft?.displayName || 'Mode'}" has ${dirtyFieldCount} uncommitted ${dirtyFieldCount === 1 ? 'change' : 'changes'}. Save or discard before switching?`}
        saving={busy}
        onCancel={() => setPendingNav(null)}
        onDiscardAndContinue={() => {
          const act = pendingNav;
          setPendingNav(null);
          if (act) executeNav(act);
        }}
        onSaveAndContinue={async () => {
          const act = pendingNav;
          const ok = await handleSave();
          if (ok && act) {
            setPendingNav(null);
            executeNav(act);
          }
        }}
      />
    </div>
  );
};
