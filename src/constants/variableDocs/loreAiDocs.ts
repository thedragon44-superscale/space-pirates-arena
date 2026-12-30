// src/constants/variableDocs/loreAiDocs.ts
// TAB 5: LORE, PILOTS & FLEET COMMANDERS (FleetCommanderStudioWindow & LoreHierarchyPanel)
import { ADMIN_CONFIG_TAB_LABELS, type VariableDoc } from './types';

export const LORE_AI_DOCS: readonly VariableDoc[] = [
  // =========================================================================
  // TAB 5: LORE, PILOTS & FLEET COMMANDERS (FleetCommanderStudioWindow & LoreHierarchyPanel)
  // =========================================================================
  // 5.1 AI Commander Identity & Lore
  {
    id: 'lore.isEnabled',
    key: 'isEnabled',
    label: 'Enabled',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.1 AI Commander Identity & Lore',
    range: 'Boolean',
    impact:
      'Determines whether this Soldier / Commander appears as a selectable opponent in Arena lobbies.',
  },
  {
    id: 'lore.name',
    key: 'name',
    label: 'Commander Name',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.1 AI Commander Identity & Lore',
    range: 'Text',
    impact: 'In-game display name of the naval commander.',
  },
  {
    id: 'lore.callsign',
    key: 'callsign',
    label: 'Callsign',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.1 AI Commander Identity & Lore',
    range: 'Text',
    impact: "Tactical callsign shown alongside the commander's profile and comms identity.",
  },
  {
    id: 'lore.navyId',
    key: 'navyId',
    label: 'Navy',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.1 AI Commander Identity & Lore',
    range: 'Navy Selector',
    impact:
      'Assigns the commander to a canon Navy, inheriting its accent color and faction identity.',
  },
  {
    id: 'lore.rankId',
    key: 'rankId',
    label: 'Naval Rank',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.1 AI Commander Identity & Lore',
    range: 'Rank Selector',
    impact:
      "Assigns the commander's rank title and abbreviation prefix (e.g., Adm.) shown in lobbies and matches.",
  },
  {
    id: 'lore.bio',
    key: 'bio',
    label: 'Lore Bio / Tactical Notes',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.1 AI Commander Identity & Lore',
    range: 'Text',
    impact: 'Short flavor biography or doctrine summary shown in Soldier selection tooltips.',
  },
  {
    id: 'lore.portraitPath',
    key: 'portraitPath',
    label: 'Commander Portrait',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.1 AI Commander Identity & Lore',
    range: 'Image Path (/assets/narrative/portraits/...)',
    impact:
      'Custom portrait uploaded or chosen for this AI Naval Commander. Takes priority over Campaign character portraits in Arena Lobby rosters and live comms.',
  },

  // 5.2 AI Strategic Deploy Profile (deployProfile)
  {
    id: 'lore.deployTempo',
    key: 'deployTempo',
    label: 'Deploy Tempo',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.2 AI Strategic Deploy Profile',
    range: 'adaptive | swarm_stream | wave_hoarder',
    impact:
      'Governs spending cadence: adaptive reacts dynamically, swarm_stream spends continuously as soon as squads are affordable, and wave_hoarder saves up to waveTargetDollars before burst-deploying.',
  },
  {
    id: 'lore.openingDoctrine',
    key: 'openingDoctrine',
    label: 'Opening Style',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.2 AI Strategic Deploy Profile',
    range: 'balanced | eco_boom | early_raider',
    impact:
      'Shapes early-game priorities during the opening window: balanced mix, heavy harvester scaling, or immediate combat pressure.',
  },
  {
    id: 'lore.squadRotation',
    key: 'squadRotation',
    label: 'Squad Rotation',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.2 AI Strategic Deploy Profile',
    range: 'situational | sequential | weighted_random',
    impact:
      'How the commander chooses its next combat squad: react to battlefield threats, cycle through squads in order, or roll probabilistically using squadWeights.',
  },
  {
    id: 'lore.decisionIntervalSec',
    key: 'decisionIntervalSec',
    label: 'Cadence (s)',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.2 AI Strategic Deploy Profile',
    range: 'Float (0.25–15.00, step 0.25)',
    impact:
      "Base seconds between AI macro evaluations, governed directly by this commander's Deploy Profile and tactical doctrines.",
  },
  {
    id: 'lore.openingWindowSec',
    key: 'openingWindowSec',
    label: 'Open Win (s)',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.2 AI Strategic Deploy Profile',
    range: 'Integer (0–180, step 5)',
    impact:
      "Overrides how long this commander stays in its opening phase (0 falls back to the ruleset's openingWindowSec).",
  },
  {
    id: 'lore.minHarvesters',
    key: 'minHarvesters',
    label: 'Min Harv',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.2 AI Strategic Deploy Profile',
    range: 'Integer (0–8)',
    impact: 'Minimum active harvesters the AI tries to maintain before prioritizing combat spending.',
  },
  {
    id: 'lore.maxHarvesters',
    key: 'maxHarvesters',
    label: 'Max Harv',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.2 AI Strategic Deploy Profile',
    range: 'Integer (0–12, >= minHarvesters)',
    impact:
      'Upper cap on active harvesters this AI will field so it does not over-invest in economy.',
  },
  {
    id: 'lore.emergencyReserveDollars',
    key: 'emergencyReserveDollars',
    label: 'Reserve ($)',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.2 AI Strategic Deploy Profile',
    range: 'Integer (>= 0, step 25)',
    impact:
      'Dollar buffer held back from routine combat purchases to guarantee emergency harvester or defense recovery.',
  },
  {
    id: 'lore.waveTargetDollars',
    key: 'waveTargetDollars',
    label: 'Wave Goal ($)',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.2 AI Strategic Deploy Profile',
    range: 'Integer (>= 0, step 50)',
    impact:
      'For wave_hoarder tempo: war chest target ($) the AI saves before launching a multi-squad burst (0 = auto).',
  },
  {
    id: 'lore.fleetCapTargetPct',
    key: 'fleetCapTargetPct',
    label: 'Fleet Cap (%)',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.2 AI Strategic Deploy Profile',
    range: 'Integer (25–100, step 5)',
    impact:
      'Percentage of maxActiveUnitsPerSeat at which the AI stops routine recruitment to bank capital toward victory.',
  },
  {
    id: 'lore.capitalClinchHoldPct',
    key: 'capitalClinchHoldPct',
    label: 'Clinch Hold (%)',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.2 AI Strategic Deploy Profile',
    range: 'Integer (0–100, step 5)',
    impact:
      'Percentage of maxResourceMeter at which this commander stops spending to clinch Capital Victory (0 = ruleset default, 100 = never hold).',
  },
  {
    id: 'lore.baseDefenseTriggerPct',
    key: 'baseDefenseTriggerPct',
    label: 'Base Def (%)',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.2 AI Strategic Deploy Profile',
    range: 'Integer (0–100)',
    impact:
      'Command Base HP percentage below which the commander overrides its normal queue to deploy defenseSquadId.',
  },
  {
    id: 'lore.leaderSuppressionPct',
    key: 'leaderSuppressionPct',
    label: 'Leader Supp (%)',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.2 AI Strategic Deploy Profile',
    range: 'Integer (0–100)',
    impact:
      'Rival victory-meter percentage that triggers the commander to focus raidSquadId or siegeSquadId against the match leader.',
  },
  {
    id: 'lore.economySquadId',
    key: 'economySquadId',
    label: 'Economy / Harvester Squad',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.2 AI Strategic Deploy Profile',
    range: 'Squad 1–8 or 0 (Auto)',
    impact:
      'Pins a specific docked squad to deploy when the commander needs more harvesters (0 auto-picks by unit roles).',
  },
  {
    id: 'lore.defenseSquadId',
    key: 'defenseSquadId',
    label: 'Emergency Defense Squad',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.2 AI Strategic Deploy Profile',
    range: 'Squad 1–8 or 0 (Auto)',
    impact:
      "Pins a specific squad to deploy when the commander's base drops below baseDefenseTriggerPct.",
  },
  {
    id: 'lore.raidSquadId',
    key: 'raidSquadId',
    label: 'Leader-Raid Squad',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.2 AI Strategic Deploy Profile',
    range: 'Squad 1–8 or 0 (Auto)',
    impact:
      'Pins a specific squad for harassing enemy harvesters or suppressing the match leader.',
  },
  {
    id: 'lore.siegeSquadId',
    key: 'siegeSquadId',
    label: 'Heavy Push / Siege Squad',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.2 AI Strategic Deploy Profile',
    range: 'Squad 1–8 or 0 (Auto)',
    impact:
      'Pins a specific heavy assault squad for pushing enemy bases or flagships.',
  },
  {
    id: 'lore.openingSequence',
    key: 'openingSequence',
    label: 'Opening Build Sequence',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.2 AI Strategic Deploy Profile',
    range: 'Ordered list of up to 6 Squad IDs',
    impact:
      'Optional scripted build order executed verbatim at match start before reactive mid-game AI logic takes over.',
  },

  // 5.3 Flagship Battle · Nav Telemetry Triggers (flagshipNavConfig)
  {
    id: 'nav.defaultStance',
    key: 'defaultStance',
    label: 'Default Stance',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.3 Flagship Nav Telemetry Triggers',
    range: 'hold | advance | support | evade',
    impact:
      'Fallback Flagship navigation protocol used when no higher-priority telemetry trigger is active (Priority: EVADE -> SUPPORT -> ADVANCE -> HOLD Guard -> Default).',
  },
  {
    id: 'nav.evalIntervalSec',
    key: 'evalIntervalSec',
    label: 'Nav Eval Cadence (s)',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.3 Flagship Nav Telemetry Triggers',
    range: 'Float (0.25–10.00, step 0.05)',
    impact:
      'How often (in seconds) the AI re-evaluates Flagship telemetry. Emergency EVADE can interrupt immediately.',
  },
  {
    id: 'nav.minHoldSec',
    key: 'minHoldSec',
    label: 'Min Hold Cooldown (s)',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.3 Flagship Nav Telemetry Triggers',
    range: 'Float (0.5–15.0, step 0.5)',
    impact:
      'Hysteresis cooldown in seconds a Flagship must remain in a stance before switching (prevents rapid flapping; emergency EVADE bypasses).',
  },
  {
    id: 'nav.holdWhenEnemyInRange',
    key: 'holdWhenEnemyInRange',
    label: 'HOLD When Enemy In Range',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.3 Flagship Nav Telemetry Triggers',
    range: 'Boolean',
    impact:
      'Locks the Flagship into HOLD stance to maximize steady fire whenever an enemy target is already within weapon range.',
  },
  {
    id: 'nav.evadeShieldPct',
    key: 'evadeShieldPct',
    label: 'Shield <= %',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.3 Flagship Nav Telemetry Triggers',
    range: 'Integer (0–95)',
    impact:
      '(EVADE Trigger) Switches Flagship into EVADE (seek cover / regen) when its shield percentage drops to or below this value (0 = off).',
  },
  {
    id: 'nav.evadeHullPct',
    key: 'evadeHullPct',
    label: 'Hull <= %',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.3 Flagship Nav Telemetry Triggers',
    range: 'Integer (0–95)',
    impact:
      '(EVADE Trigger) Switches Flagship into EVADE when its hull percentage drops to or below this value (0 = off).',
  },
  {
    id: 'nav.reengageShieldPct',
    key: 'reengageShieldPct',
    label: 'Re-engage SH >= %',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.3 Flagship Nav Telemetry Triggers',
    range: 'Integer (10–100)',
    impact:
      '(EVADE Exit) Keeps the Flagship in EVADE until shields regenerate back up to at least this percentage.',
  },
  {
    id: 'nav.supportHarvesterUnderFire',
    key: 'supportHarvesterUnderFire',
    label: 'Harvester Under Fire',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.3 Flagship Nav Telemetry Triggers',
    range: 'Boolean',
    impact:
      '(SUPPORT Trigger) Moves Flagship into SUPPORT stance to shield/assist friendly harvesters taking enemy fire.',
  },
  {
    id: 'nav.supportMinFriendlyEscorts',
    key: 'supportMinFriendlyEscorts',
    label: 'Nearby Escorts < N (0=off)',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.3 Flagship Nav Telemetry Triggers',
    range: 'Integer (0–10)',
    impact:
      '(SUPPORT Trigger) Switches to SUPPORT when fewer than N friendly combat escorts are near the Flagship (0 = disabled).',
  },
  {
    id: 'nav.advanceFleetPowerRatio',
    key: 'advanceFleetPowerRatio',
    label: 'Fleet Power Ratio >= (0=off)',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.3 Flagship Nav Telemetry Triggers',
    range: 'Float (0.00–3.00, step 0.05)',
    impact:
      '(ADVANCE Trigger) Pushes Flagship into ADVANCE when friendly-to-enemy combat fleet weight ratio meets or exceeds this value (0 = off).',
  },
  {
    id: 'nav.advanceEnemyFlagshipHullPct',
    key: 'advanceEnemyFlagshipHullPct',
    label: 'Enemy Flagship Hull <= % (0=off)',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.3 Flagship Nav Telemetry Triggers',
    range: 'Integer (0–100)',
    impact:
      "(ADVANCE Trigger) Pushes Flagship aggressively to finish the match when the rival Flagship's hull drops to or below this percentage (0 = off).",
  },
  {
    id: 'nav.advanceAfterMatchSec',
    key: 'advanceAfterMatchSec',
    label: 'Match Elapsed >= Sec (0=off)',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.3 Flagship Nav Telemetry Triggers',
    range: 'Integer (0–600, step 15)',
    impact:
      '(ADVANCE Trigger) Forces an offensive ADVANCE push once match duration reaches this many seconds (0 = off).',
  },

  // 5.4 AI Commander Fleet Docking Bays (Battalions I & II · Squads 1–8)
  {
    id: 'lore.squads.name',
    key: 'squads[].name',
    label: 'Squad Name',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.4 AI Fleet Docking Bays',
    range: 'Text (max 32 chars)',
    impact: "Custom label for each of the commander's 8 squad bays.",
  },
  {
    id: 'lore.squads.formation',
    key: 'squads[].formation',
    label: 'Formation',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.4 AI Fleet Docking Bays',
    range:
      'wedge | line | flank | guard | column | diamond | echelon_left | echelon_right | phalanx | crescent',
    impact:
      'Geometric flight formation wingmen maintain relative to the squad leader (wedge spearhead, line broadside, flank spread, guard ring, column single-file, diamond 4-point perimeter, echelon left/right stair-step, phalanx staggered double-rank, crescent concave forward arc).',
  },
  {
    id: 'lore.squads.doctrine',
    key: 'squads[].doctrine',
    label: 'Doctrine',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.4 AI Fleet Docking Bays',
    range:
      'resource_hunter | cargo_hunter | harvesting_loop | flagship | base | structure_hunter | nearest_threat | harvester_escort | healing_loop',
    impact:
      'Map-destination-driven tactical doctrine paired with optional doctrineTargetRef (resource key, ally/enemy, map object class, harvester blueprint, or dock index "1"–"8"). Missing targets fall back to PrimaryAnchor.',
  },
  {
    id: 'lore.squadWeights',
    key: 'squadWeights[i]',
    label: 'WT',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.4 AI Fleet Docking Bays',
    range: 'Integer (0–100, step 5)',
    impact:
      'Relative selection weight during weighted_random rotation. Set 0 to restrict a squad to only openingSequence or explicit Role Bindings.',
  },
  {
    id: 'lore.squadCooldownsSec',
    key: 'squadCooldownsSec[i]',
    label: 'CD (s)',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.4 AI Fleet Docking Bays',
    range: 'Integer (0–60)',
    impact:
      'Optional per-squad cooldown in seconds preventing the commander from spamming the same squad back-to-back.',
  },
  {
    id: 'lore.squads.units',
    key: 'squads[].units',
    label: 'Docked Ships (1–5)',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.4 AI Fleet Docking Bays',
    range: 'Unit Class Array (1–5)',
    impact:
      'The 1 to 5 ships spawned together when this squad deploys; total cost equals the sum of ship costs × squadCostMultiplier.',
  },
  {
    id: 'lore.squads.leaderSlot',
    key: 'squads[].leaderSlot',
    label: 'LDR / SET',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.4 AI Fleet Docking Bays',
    range: 'Slot Index (0–4)',
    impact:
      'Designates which ship acts as the formation anchor that wingmen leash to (squadLeashRadius).',
  },

  // 5.5 Canon Lore Hierarchy
  {
    id: 'lore.planets',
    key: 'planets (name, accentColor, description)',
    label: 'Planets',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.5 Canon Lore Hierarchy',
    range: 'Entity Table',
    impact: 'Top-level world-building tier; groups Nations and provides UI color theming.',
  },
  {
    id: 'lore.nations',
    key: 'nations (planetId, name, accentColor, description)',
    label: 'Nations',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.5 Canon Lore Hierarchy',
    range: 'Entity Table',
    impact: 'Mid-level political factions belonging to a Planet; groups Navies.',
  },
  {
    id: 'lore.navies',
    key: 'navies (nationId, name, accentColor, doctrineSummary)',
    label: 'Navies',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.5 Canon Lore Hierarchy',
    range: 'Entity Table',
    impact:
      'Military branches assigned to Commanders; supplies badge color, fleet label, and doctrine flavor text.',
  },
  {
    id: 'lore.ranks',
    key: 'ranks (rankOrder, title, abbreviation)',
    label: 'Naval Ranks',
    tab: 'lore-ai',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['lore-ai'],
    section: '5.5 Canon Lore Hierarchy',
    range: 'Entity Table',
    impact:
      "Hierarchy of officer ranks; rankOrder sorts seniority and abbreviation prefixes the commander's name in lobbies and battle HUDs.",
  },
];
