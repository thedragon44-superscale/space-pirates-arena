// src/constants/variableDocs.ts
// Authoritative SPA Admin Configuration Reference Dictionary (synced 1:1 with src/context_docs/config_reference.md).
// Powers inline `?` tooltips, the universal VariableInfoModal, and the Admin Console Search Engine.

export type AdminConfigTab =
  | 'rulesets'
  | 'game-modes'
  | 'resources'
  | 'units'
  | 'spawn-pools'
  | 'lore-ai';

export interface VariableDoc {
  /** Unique lookup ID (prefixed when a DB key appears in multiple tabs) */
  id: string;
  /** Exact frontend / PostgreSQL field key */
  key: string;
  /** Displayed UI label */
  label: string;
  /** Parent SPA Admin tab */
  tab: AdminConfigTab;
  /** Human-readable tab display name */
  tabLabel: string;
  /** Section heading within the tab */
  section: string;
  /** Valid type, range, step, or enum options */
  range: string;
  /** Live gameplay impact description */
  impact: string;
  /** Optional extra search aliases */
  keywords?: string[];
}

export const ADMIN_CONFIG_TAB_LABELS: Record<AdminConfigTab, string> = {
  rulesets: 'Rulesets & Tuning',
  'game-modes': 'Game Modes',
  resources: 'Resources',
  units: 'Units Roster',
  'spawn-pools': 'Map Spawn Pools',
  'lore-ai': 'Lore & AI Commanders',
};

export const SPA_CONFIG_DOCS: readonly VariableDoc[] = [
  // =========================================================================
  // TAB 1: RULESETS & TUNING (SPAAdminDashboard)
  // =========================================================================
  // 1.0 Profile Management
  {
    id: 'rulesetId',
    key: 'rulesetId',
    label: 'Ruleset Profile',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.0 Profile Management',
    range: 'Selector (spa_rulesets)',
    impact: 'Switches which saved spa_rulesets profile you are editing.',
    keywords: ['profile', 'preset', 'switch'],
  },
  {
    id: 'name',
    key: 'name',
    label: 'Profile Name',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.0 Profile Management',
    range: 'Text (max 96 chars)',
    impact: 'Display name for the ruleset shown in the Admin header and Field Manual.',
  },
  {
    id: 'isActive',
    key: 'isActive',
    label: 'Set Active / Live Active Profile',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.0 Profile Management',
    range: 'Boolean',
    impact:
      'Marks which ruleset profile is loaded by the server for new Arena matches. Only inactive profiles can be deleted.',
  },

  // 1.1 Core Deployment, Pacing & Cargo Laws (+ Game Modes per-mode entries)
  {
    id: 'startingResource',
    key: 'startingResource',
    label: 'Start Capital ($)',
    tab: 'game-modes',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['game-modes'],
    section: 'Game Modes (Per-Mode)',
    range: 'Integer (>= 50, step 50)',
    impact:
      'Configured per mode in the Game Modes tab. Initial dollar capital each commander begins the match with for deploying opening harvesters or combat squads.',
    keywords: ['money', 'credits', 'opening', 'economy', 'mode'],
  },
  {
    id: 'maxResourceMeter',
    key: 'maxResourceMeter',
    label: 'Victory Goal ($)',
    tab: 'game-modes',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['game-modes'],
    section: 'Game Modes (Per-Mode)',
    range: 'Integer (>= 100, step 100)',
    impact:
      'Configured per mode in the Game Modes tab. Dollar capital threshold required to win via Capital Goal Victory.',
    keywords: ['win', 'goal', 'capital', 'target', 'mode'],
  },
  {
    id: 'passiveCapitalPerSec',
    key: 'passiveCapitalPerSec',
    label: 'Passive $/sec',
    tab: 'game-modes',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['game-modes'],
    section: 'Game Modes (Per-Mode)',
    range: 'Integer (>= 0)',
    impact:
      'Configured per mode in the Game Modes tab. Automatic dollar income dripped to every commander each second regardless of harvesting.',
    keywords: ['income', 'drip', 'passive', 'economy', 'mode'],
  },
  {
    id: 'maxActiveUnitsPerSeat',
    key: 'maxActiveUnitsPerSeat',
    label: 'Max Ships / Seat',
    tab: 'game-modes',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['game-modes'],
    section: 'Game Modes (Per-Mode)',
    range: 'Integer (1–120)',
    impact:
      'Configured per mode in the Game Modes tab. Hard population cap on simultaneous active ships per commander.',
    keywords: ['pop cap', 'fleet cap', 'limit', 'mode'],
  },
  {
    id: 'squadCostMultiplier',
    key: 'squadCostMultiplier',
    label: 'Squad Cost Mult',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.1 Core Deployment, Pacing & Cargo Laws',
    range: 'Float (0.25–3.00, step 0.05)',
    impact:
      'Multiplier applied to the combined ship cost when deploying a pre-configured squad (< 1.0 discounts squads; > 1.0 taxes them).',
  },
  {
    id: 'battalionCostMultiplier',
    key: 'battalionCostMultiplier',
    label: 'Battalion Mult',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.1 Core Deployment, Pacing & Cargo Laws',
    range: 'Float (0.25–3.00, step 0.05)',
    impact: 'Multiplier applied to the total cost when deploying a full battalion wave.',
  },
  {
    id: 'deployCooldownTicks',
    key: 'deployCooldownTicks',
    label: 'Deploy CD (ticks)',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.1 Core Deployment, Pacing & Cargo Laws',
    range: 'Integer (0–120)',
    impact:
      'Minimum simulation ticks (60 ticks = 1s) a commander must wait between consecutive unit/squad deployments.',
    keywords: ['cooldown', 'spawn rate'],
  },
  {
    id: 'countdownSec',
    key: 'countdownSec',
    label: 'Start Countdown (s)',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.1 Core Deployment, Pacing & Cargo Laws',
    range: 'Integer (0–30)',
    impact: 'Pre-match countdown timer before ships can launch and combat begins.',
  },
  {
    id: 'matchTimeLimitSec',
    key: 'matchTimeLimitSec',
    label: 'Time Limit (s, 0=∞)',
    tab: 'game-modes',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['game-modes'],
    section: 'Game Modes (Per-Mode)',
    range: 'Integer (>= 0, step 30)',
    impact:
      'Configured per mode in the Game Modes tab. Maximum match duration in seconds. Set 0 for unlimited time; when exceeded, tiebreakerMode decides the winner.',
    keywords: ['timer', 'duration', 'clock', 'mode'],
  },
  {
    id: 'tiebreakerMode',
    key: 'tiebreakerMode',
    label: 'Tiebreaker',
    tab: 'game-modes',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['game-modes'],
    section: 'Game Modes (Per-Mode)',
    range: 'highest_capital | highest_base_hp | sudden_death',
    impact:
      'Configured per mode in the Game Modes tab. Determines how a match resolves when matchTimeLimitSec expires.',
    keywords: ['tiebreaker', 'overtime', 'mode'],
  },
  {
    id: 'minPlayersToStart',
    key: 'minSeats',
    label: 'Min Seats / Players',
    tab: 'game-modes',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['game-modes'],
    section: 'Game Modes (Per-Mode)',
    range: 'Integer (1–4)',
    impact:
      'Configured per mode as Seats (min–max) in the Game Modes tab. Minimum number of seated players required before a lobby can launch a match.',
    keywords: ['min players', 'seats', 'mode'],
  },
  {
    id: 'targetClusterCount',
    key: 'targetClusterCount',
    label: 'Fallback Clusters',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.1 Core Deployment, Pacing & Cargo Laws',
    range: 'Integer (1–25)',
    impact:
      'Target number of drifting resource/celestial clusters spawned when a map does not define a custom floating spawn pool.',
  },
  {
    id: 'cargoDropPct',
    key: 'cargoDropPct',
    label: 'Cargo Drop % (0–1)',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.1 Core Deployment, Pacing & Cargo Laws',
    range: 'Float (0.00–1.00, step 0.05)',
    impact:
      "Fraction of a destroyed harvester's carried cargo value that spills into space as stealable floating cargo pods.",
    keywords: ['loot', 'steal', 'pod'],
  },
  {
    id: 'cargoDropTtlSec',
    key: 'cargoDropTtlSec',
    label: 'Cargo TTL (s)',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.1 Core Deployment, Pacing & Cargo Laws',
    range: 'Number (>= 5, step 5)',
    impact: 'Time-to-live in seconds before uncollected dropped cargo pods despawn.',
  },
  {
    id: 'fullCargoOffloadBonusPct',
    key: 'fullCargoOffloadBonusPct',
    label: 'Full Load Bonus',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.1 Core Deployment, Pacing & Cargo Laws',
    range: 'Float (0.00–2.00, step 0.05)',
    impact:
      'Bonus payout multiplier awarded when a harvester returns with 100% full cargo (e.g., 0.15 = +15% bonus dollars).',
  },
  {
    id: 'baseOffloadRadius',
    key: 'baseOffloadRadius',
    label: 'Offload Rad (px)',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.1 Core Deployment, Pacing & Cargo Laws',
    range: 'Number (>= 40, step 5)',
    impact:
      "Distance in pixels from a commander's delivery target (Base or Flagship) within which harvesters automatically deposit cargo into capital.",
  },
  {
    id: 'baseSafeZoneRadius',
    key: 'baseSafeZoneRadius',
    label: 'Safe Zone (px)',
    tab: 'game-modes',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['game-modes'],
    section: 'Game Modes (Per-Mode)',
    range: 'Number (>= 0, step 15)',
    impact:
      'Configured per mode in the Game Modes tab. Protective point-defense perimeter around each stationary Command Base (set 0 to use weapon range only).',
    keywords: ['safe zone', 'base', 'defense', 'mode'],
  },
  {
    id: 'enableCapitalVictory',
    key: 'enableCapitalVictory',
    label: 'Capital Goal Victory',
    tab: 'game-modes',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['game-modes'],
    section: 'Game Modes (Per-Mode)',
    range: 'Boolean',
    impact:
      'Configured per mode in the Game Modes tab. Enables winning the match immediately upon reaching maxResourceMeter ($).',
    keywords: ['victory', 'win', 'capital', 'mode'],
  },
  {
    id: 'enableBaseDestructionVictory',
    key: 'enableBaseDestructionVictory',
    label: 'Base Destruction Elim',
    tab: 'game-modes',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['game-modes'],
    section: 'Game Modes (Per-Mode)',
    range: 'Boolean',
    impact:
      'Configured per mode in the Game Modes tab. Eliminates any commander whose Command Base is destroyed.',
    keywords: ['victory', 'win', 'base', 'mode'],
  },
  {
    id: 'enableBankruptcyElimination',
    key: 'enableBankruptcyElimination',
    label: 'Bankruptcy Elim',
    tab: 'game-modes',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['game-modes'],
    section: 'Game Modes (Per-Mode)',
    range: 'Boolean',
    impact:
      'Configured per mode in the Game Modes tab. Eliminates commanders who run out of both active ships and sufficient capital to recover.',
    keywords: ['bankruptcy', 'elimination', 'mode'],
  },
  {
    id: 'basePointDefenseEnabled',
    key: 'basePointDefenseEnabled',
    label: 'Base Point-Defense',
    tab: 'game-modes',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['game-modes'],
    section: 'Game Modes (Per-Mode)',
    range: 'Boolean',
    impact:
      'Configured per mode in the Game Modes tab. Allows stationary Command Bases to fire point-defense weapons at nearby hostile ships.',
    keywords: ['point defense', 'turret', 'base', 'mode'],
  },

  // 1.2 Rematch Loop & Lobby Defaults
  {
    id: 'defaultArenaMapId',
    key: 'defaultArenaMapId',
    label: 'Default Arena Map',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.2 Rematch Loop & Lobby Defaults',
    range: 'Map Selector (0 = Manual)',
    impact:
      'Pre-selected Arena map when a new lobby opens. 0 leaves map selection manual in the lobby.',
  },
  {
    id: 'rematchMapMode',
    key: 'rematchMapMode',
    label: 'Rematch Map Behavior',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.2 Rematch Loop & Lobby Defaults',
    range: 'same | rotate_arena | random_arena',
    impact:
      'Controls map selection on rematch: keep the current map, cycle through Arena maps in order, or pick a random Arena map.',
  },
  {
    id: 'rematchCountdownSec',
    key: 'rematchCountdownSec',
    label: 'Rematch Countdown (s)',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.2 Rematch Loop & Lobby Defaults',
    range: 'Integer (0–15)',
    impact: 'Delay in seconds before an accepted rematch launches.',
  },
  {
    id: 'allowInstantRematch',
    key: 'allowInstantRematch',
    label: 'Allow Instant Rematch',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.2 Rematch Loop & Lobby Defaults',
    range: 'Boolean',
    impact:
      'Enables players to immediately rematch from the post-game screen without returning to the lobby.',
  },
  {
    id: 'reloadConfigOnRematch',
    key: 'reloadConfigOnRematch',
    label: 'Reload Live DB Config on Rematch',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.2 Rematch Loop & Lobby Defaults',
    range: 'Boolean',
    impact:
      'Re-fetches the active PostgreSQL ruleset, unit stats, and resources when starting a rematch so live admin tweaks take effect without recreating the room.',
  },
  {
    id: 'bgmTrack',
    key: 'bgmTrack',
    label: 'Default Arena Match BGM',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.2 Rematch Loop & Lobby Defaults',
    range: 'Track Selector (pit | boss | none | bundled:<file>.mp3)',
    impact:
      'Default background music assigned to newly created Arena rooms during active matches. Hosts can override it per room from the Arena Lobby BGM modal.',
    keywords: ['audio', 'music', 'bgm', 'soundtrack', 'arena', 'match', 'mp3'],
  },

  // 1.3 Simulation, Support, Cryo & AI Scaling Tuning (tuning JSONB)
  {
    id: 'nonSpecialtyHarvestMult',
    key: 'nonSpecialtyHarvestMult',
    label: 'Off-Spec Harv Mult (Locked)',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.3 Simulation, Support, Cryo & AI Tuning',
    range: 'Locked at 0 (global rule)',
    impact:
      'Deprecated/locked to 0. Harvesters globally mine only resource nodes matching their assigned harvesterUnitClass.',
    keywords: ['mining', 'harvester', 'specialty'],
  },
  {
    id: 'cargoPickupRadius',
    key: 'cargoPickupRadius',
    label: 'Cargo Pickup Rad',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.3 Simulation, Support, Cryo & AI Tuning',
    range: 'Number (15–200, step 2)',
    impact: 'Distance in pixels at which a ship scoops up floating dropped cargo pods.',
  },
  {
    id: 'cargoSeekRange',
    key: 'cargoSeekRange',
    label: 'Cargo Seek Range',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.3 Simulation, Support, Cryo & AI Tuning',
    range: 'Number (100–4000, step 50)',
    impact:
      'Detection radius in pixels within which seeking/idle harvesters divert to grab dropped cargo pods (never interrupts an active node harvest).',
  },
  {
    id: 'harvesterRetreatShieldPct',
    key: 'harvesterRetreatShieldPct',
    label: 'Harv Retreat Shld% (Locked)',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.3 Simulation, Support, Cryo & AI Tuning',
    range: 'Locked at 0 (global rule)',
    impact:
      'Deprecated/locked to 0. Harvesters globally commit to filling 100% of cargoCapacity before detaching from an active resource node.',
  },
  {
    id: 'rallyAuraRegenPerSec',
    key: 'rallyAuraRegenPerSec',
    label: 'Ship Rally Shld/s',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.3 Simulation, Support, Cryo & AI Tuning',
    range: 'Number (0–200)',
    impact:
      "Bonus shield regeneration per second granted to friendly ships inside a Command Ship's rallyAuraRadius.",
  },
  {
    id: 'baseRallyRegenPerSec',
    key: 'baseRallyRegenPerSec',
    label: 'Base Rally Shld/s',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.3 Simulation, Support, Cryo & AI Tuning',
    range: 'Number (0–200)',
    impact:
      "Bonus shield regeneration per second granted to friendly ships inside their Command Base's rallyAuraRadius.",
  },
  {
    id: 'repairSupplyMax',
    key: 'repairSupplyMax',
    label: 'Repair Supply Max',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.3 Simulation, Support, Cryo & AI Tuning',
    range: 'Number (50–5000, step 50)',
    impact:
      'Total healing pool carried by an Aegis Repair ship before it must return to base to resupply.',
    keywords: ['aegis', 'heal', 'support'],
  },
  {
    id: 'healingRebindRange',
    key: 'healingRebindRange',
    label: 'Heal Rebind (px)',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.3 Simulation, Support, Cryo & AI Tuning',
    range: 'Number (100–3000, step 50)',
    impact:
      'Admin-only distance threshold (px) within which healing_loop squads immediately snap back to their assigned dock when it deploys a fresh squad.',
    keywords: ['heal', 'rebind', 'doctrine', 'dock'],
  },
  {
    id: 'cryoDamageMult',
    key: 'cryoDamageMult',
    label: 'Cryo Cloud Dmg×',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.3 Simulation, Support, Cryo & AI Tuning',
    range: 'Float (0.1–5.0, step 0.1)',
    impact: 'Damage multiplier applied to ships caught inside a Cryo AoE cloud.',
  },
  {
    id: 'cryoBaseDamageMult',
    key: 'cryoBaseDamageMult',
    label: 'Cryo vs Base Dmg×',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.3 Simulation, Support, Cryo & AI Tuning',
    range: 'Float (0.00–2.00, step 0.05)',
    impact:
      'Multiplier scaling Cryo AoE damage specifically against Command Bases (set 0 to make bases immune to Cryo cloud damage).',
  },
  {
    id: 'cryoMinSpeedFloor',
    key: 'cryoMinSpeedFloor',
    label: 'Cryo Min Speed',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.3 Simulation, Support, Cryo & AI Tuning',
    range: 'Float (0.05–0.95, step 0.05)',
    impact:
      'Lowest fraction of normal movement speed a ship can be slowed down to by stacking Cryo effects (prevents total immobilization).',
  },
  {
    id: 'squadLeashRadius',
    key: 'squadLeashRadius',
    label: 'Squad Leash (px)',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.3 Simulation, Support, Cryo & AI Tuning',
    range: 'Number (60–800, step 10)',
    impact:
      'Maximum distance in pixels squad wingmen can stray from their squad leader before steering back into formation.',
  },
  {
    id: 'cornerBaseMargin',
    key: 'cornerBaseMargin',
    label: 'Base Anchor Inset',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.3 Simulation, Support, Cryo & AI Tuning',
    range: 'Number (80–420, step 5)',
    impact:
      'Distance in pixels that fallback corner Command Bases are inset from the arena boundary walls.',
  },
  {
    id: 'openingWindowSec',
    key: 'openingWindowSec',
    label: 'AI Opening (s)',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.3 Simulation, Support, Cryo & AI Tuning',
    range: 'Integer (0–300, step 5)',
    impact:
      'Default duration (seconds) of the early-game opening phase for AI commanders whose profile sets openingWindowSec = 0.',
  },
  {
    id: 'multiplayerReadyTimerSec',
    key: 'multiplayerReadyTimerSec',
    label: 'MP Ready Timer (s)',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.3 Simulation, Support, Cryo & AI Tuning',
    range: 'Integer (5–300, step 5)',
    impact:
      'Admin-only server-authoritative countdown (seconds) in multiplayer lobbies (2+ humans) once the host clicks Ready Up!. On expiry, unready players launch with their last saved loadout.',
    keywords: ['lobby', 'ready', 'timer', 'multiplayer'],
  },
  {
    id: 'baseRaidDamagePerDrop',
    key: 'baseRaidDamagePerDrop',
    label: 'Base Raid Dmg/Drop',
    tab: 'game-modes',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['game-modes'],
    section: 'Game Modes (Per-Mode)',
    range: 'Number (>= 0, step 100)',
    impact:
      'Configured per mode in the Game Modes tab. Damage an enemy stationary Base (resource-health) must take to eject one raidable cargo box.',
    keywords: ['base', 'raid', 'cargo', 'damage', 'mode'],
  },
  {
    id: 'baseRaidCargoValue',
    key: 'baseRaidCargoValue',
    label: 'Base Raid Cargo $',
    tab: 'game-modes',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['game-modes'],
    section: 'Game Modes (Per-Mode)',
    range: 'Integer (>= 0, step 25)',
    impact:
      'Configured per mode in the Game Modes tab. Resource/dollar value deducted from a raided Base and dropped inside each ejected cargo box.',
    keywords: ['base', 'raid', 'cargo', 'value', 'mode'],
  },
  {
    id: 'cargoBoxColorHex',
    key: 'cargoBoxColorHex',
    label: 'Cargo Box Color',
    tab: 'game-modes',
    tabLabel: ADMIN_CONFIG_TAB_LABELS['game-modes'],
    section: 'Game Modes (Per-Mode)',
    range: 'Hex #RRGGBB (default #22c55e)',
    impact:
      'Configured per mode in the Game Modes tab. Tint color for all 3D vector cargo boxes (base-raid and destroyed/scuttled harvester drops).',
    keywords: ['cargo', 'box', 'color', '3d', 'mode'],
  },
  {
    id: 'capitalClinchHoldPct',
    key: 'capitalClinchHoldPct',
    label: 'AI Clinch Hold %',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.3 Simulation, Support, Cryo & AI Tuning',
    range: 'Float (0.50–1.00, step 0.05)',
    impact:
      'Default fraction of maxResourceMeter at which AI commanders stop spending capital and hold to clinch a Capital Goal Victory.',
  },
  {
    id: 'recruitIntervalMult',
    key: 'recruitIntervalMult',
    label: 'Recruit Pace×',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.3 Simulation, Support, Cryo & AI Tuning',
    range: 'Float (0.30–3.00, step 0.05)',
    impact:
      'Global decision-interval multiplier for Recruit-tier AI (> 1.0 slows decisions; < 1.0 speeds them up).',
  },
  {
    id: 'tacticianIntervalMult',
    key: 'tacticianIntervalMult',
    label: 'Tactician Pace×',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.3 Simulation, Support, Cryo & AI Tuning',
    range: 'Float (0.30–3.00, step 0.05)',
    impact:
      'Global decision-interval multiplier for Tactician-tier AI (1.0 = baseline commander cadence).',
  },
  {
    id: 'corsairIntervalMult',
    key: 'corsairIntervalMult',
    label: 'Corsair Pace×',
    tab: 'rulesets',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.rulesets,
    section: '1.3 Simulation, Support, Cryo & AI Tuning',
    range: 'Float (0.30–3.00, step 0.05)',
    impact:
      'Global decision-interval multiplier for Corsair-tier AI (< 1.0 makes commanders react and deploy faster).',
  },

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

  // =========================================================================
  // TAB 3: UNITS ROSTER (SpacePiratesArenaUnitsEditor)
  // =========================================================================
  // 3.1 Identity, Availability & Role Flags
  {
    id: 'units.isEnabled',
    key: 'isEnabled',
    label: 'Available Toggle',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Roster Sidebar',
    range: 'Boolean',
    impact:
      'Controls whether this hull can be drafted and deployed in new Arena rooms (disabled for Bases).',
  },
  {
    id: 'units.displayName',
    key: 'displayName',
    label: 'Display Name',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Identity & AI',
    range: 'Text (max 64 chars)',
    impact: 'Name displayed in the Docking Bay, HUD, and Field Manual.',
  },
  {
    id: 'units.roleTag',
    key: 'roleTag',
    label: 'Role Tag',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Identity & AI',
    range: 'Text (max 48 chars)',
    impact: 'Short tactical role label (e.g., Harvester, Field Support, Combat) shown in unit cards.',
  },
  {
    id: 'units.isHarvester',
    key: 'isHarvester',
    label: 'Harvester',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Identity & AI',
    range: 'Boolean',
    impact:
      'Flags the unit as an economic harvester, enabling cargo capacity, mining loops, and harvester-targeting AI interactions.',
  },
  {
    id: 'units.isCommandShip',
    key: 'isCommandShip',
    label: 'Command Ship',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Identity & AI',
    range: 'Boolean',
    impact:
      'Flags the unit as a command vessel capable of projecting fleet rally/support auras and leading formations.',
  },
  {
    id: 'units.unifiedVitals',
    key: 'unifiedVitals',
    label: 'Unified Vitals',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Identity & AI',
    range: 'Boolean',
    impact:
      'Combines shield and hull behavior into a unified citadel/flagship vital pool rather than standard directional ship vitals.',
  },

  // 3.2 Economy, Role & Autonomous AI
  {
    id: 'units.resourceCost',
    key: 'resourceCost',
    label: 'Cost ($)',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Identity & AI',
    range: 'Integer (>= 0, step 5)',
    impact: 'Dollar capital required to deploy one instance of this ship (hidden for Command Bases).',
  },
  {
    id: 'units.weightClass',
    key: 'weightClass',
    label: 'Weight',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Identity & AI',
    range: 'Integer (1–10)',
    impact:
      'Hull size/power tier (1W–10W). Influences roster sorting, collision/mass feel, and AI fleet power ratio calculations.',
  },
  {
    id: 'units.unitSizePx',
    key: 'unitSizePx',
    label: 'Size (px)',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Identity & AI',
    range: 'Pixels (16–320 px)',
    impact:
      'Authoritative world-pixel diameter on the Arena map. Drives both rendered sprite/overlay size and 1:1 backend collision hitbox radius (0.39× for ships, 0.475× for procedural Command Bases). Click to preview and size live against a ratio-scaled Arena map.',
  },
  {
    id: 'units.aiBehavior',
    key: 'aiBehavior',
    label: 'AI Behavior',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Identity & AI',
    range: 'SPA_AI_BEHAVIORS Selector',
    impact:
      'Autonomous tactical protocol executed when this ship is deployed individually (e.g., harvester_gather_return, aegis_repair, cryo_support, skirmish_seek).',
  },
  {
    id: 'units.compatibleDoctrines',
    key: 'compatibleDoctrines',
    label: 'Compatible Squad Doctrines',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Identity & AI',
    range: 'Array of 8 SPASquadDoctrine keys',
    impact:
      'Data-driven list of squad doctrines this blueprint can execute. Drives Rapid Docker filtering, non-destructive red-glow conflict indicators, and AI deploy-time gating.',
  },
  {
    id: 'units.rallyAuraRadius',
    key: 'rallyAuraRadius',
    label: 'Aura / Heal Rad',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Logistics & Bays',
    range: 'Number (0–600, step 10)',
    impact:
      'Radius in pixels for this unit’s support effect: acts as Repair Beam range for aegis_repair units, or Shield Rally Aura radius for Command Ships and Bases.',
  },
  {
    id: 'units.maxAmmo',
    key: 'maxAmmo',
    label: 'Max Ammo',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'Integer (>= -1)',
    impact: 'Total shots a ship can fire before running dry (-1 = unlimited ammunition).',
  },

  // 3.3 Vitals, Movement & Harvester Logistics
  {
    id: 'units.shieldBase',
    key: 'shieldBase',
    label: 'Shield',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Vitals & Armor',
    range: 'Number (>= 0, step 10)',
    impact: 'Maximum starting shield hit points (absorbs incoming damage before hull).',
  },
  {
    id: 'units.hullBase',
    key: 'hullBase',
    label: 'Hull',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Vitals & Armor',
    range: 'Number (>= 1, step 10)',
    impact:
      'Maximum structural hit points. Reaching 0 destroys the ship (or eliminates the seat if it is a Command Base).',
  },
  {
    id: 'units.shieldRegenRate',
    key: 'shieldRegenRate',
    label: 'Shield Regen/s',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Vitals & Armor',
    range: 'Number (>= 0, step 1)',
    impact:
      'Per-unit passive shield regeneration in HP per second once out of combat for shieldRegenDelaySec. Separate per-unit setting for Corner Base, Flagship, and every mobile ship (0 disables passive self-regen).',
    keywords: ['shield', 'regen', 'recharge', 'recovery'],
  },
  {
    id: 'units.shieldRegenDelaySec',
    key: 'shieldRegenDelaySec',
    label: 'Regen Delay (s)',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Vitals & Armor',
    range: 'Float (>= 0, step 0.5)',
    impact:
      'Seconds this unit must avoid taking damage before its shieldRegenRate begins regenerating shields.',
    keywords: ['shield', 'delay', 'recharge', 'cooldown'],
  },
  {
    id: 'units.healRatePerSec',
    key: 'healRatePerSec',
    label: 'Heal Rate/s',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Vitals & Armor',
    range: 'Number (>= 0, step 5)',
    impact:
      'HP per second restored by this unit: drives active hull+shield beam healing for Aegis Repair (never heals Flagships/Bases) and hull+shield aura healing for Flagships/Command Ships inside rallyAuraRadius (0 falls back to legacy shield rally aura).',
    keywords: ['heal', 'repair', 'aegis', 'flagship', 'rate'],
  },
  {
    id: 'units.maxHealSupply',
    key: 'maxHealSupply',
    label: 'Max Heal Supply',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Vitals & Armor',
    range: 'Number (-1 = Unlimited, 0 = None, > 0 = Finite Cap)',
    impact:
      'Maximum healing HP pool before depletion/resupply. Set -1 for unlimited healing (default for Aegis Repair and Flagship), or a positive number to enforce a finite cap (Aegis Repair returns to base to refill; Flagship/aura healers stop when depleted).',
    keywords: ['heal', 'supply', 'unlimited', 'max healing', 'aegis', 'flagship'],
  },
  {
    id: 'units.speed',
    key: 'speed',
    label: 'Speed',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Flight & Handling',
    range: 'Float (0–12, step 0.1)',
    impact: 'Maximum forward thrust speed of the ship (hidden for stationary Command Bases).',
  },
  {
    id: 'units.turnRate',
    key: 'turnRate',
    label: 'Turn',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Flight & Handling',
    range: 'Float (0.01–0.80, step 0.01)',
    impact:
      'Angular turning agility in radians per tick; higher values let ships pivot and track targets faster.',
  },
  {
    id: 'units.cargoCapacity',
    key: 'cargoCapacity',
    label: 'Cargo Cap',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Logistics & Bays',
    range: 'Integer (>= 0, step 10)',
    impact:
      '(Harvesters only) Maximum dollar/cargo value this harvester can carry before returning to base to offload.',
  },
  {
    id: 'units.harvestRatePerSec',
    key: 'harvestRatePerSec',
    label: 'Harvest/s',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Logistics & Bays',
    range: 'Integer (>= 0, step 2)',
    impact: '(Harvesters only) Extraction rate per second when mining an active resource node.',
  },

  // 3.4 Weapons, Ballistics & Cryo AoE
  {
    id: 'units.canFire',
    key: 'canFire',
    label: 'Can Fire',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'Boolean',
    impact:
      "Enables or disables the ship's weapon systems. Turning off automatically sets projType to none.",
  },
  {
    id: 'units.projType',
    key: 'projType',
    label: 'Projectile',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'laser | rotary | ion | railgun | torpedo | cryo | none',
    impact:
      'Weapon archetype determining projectile visuals, flight characteristics, and special effects (such as Cryo AoE clouds).',
  },
  {
    id: 'units.damagePerShot',
    key: 'damagePerShot',
    label: 'Dmg/Shot',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'Number (>= 0)',
    impact: 'Base damage dealt by each projectile hit.',
  },
  {
    id: 'units.maxCooldown',
    key: 'maxCooldown',
    label: 'Cooldown',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'Integer (>= 1)',
    impact:
      'Reload delay in simulation ticks between shots (60Hz). Lower values increase rate of fire and DPS.',
  },
  {
    id: 'units.projectileSpeed',
    key: 'projectileSpeed',
    label: 'Proj Spd',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'Number (1–100)',
    impact: 'Travel speed of fired projectiles; faster shots are harder for agile ships to evade.',
  },
  {
    id: 'units.projectileRange',
    key: 'projectileRange',
    label: 'Range',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'Number (100–2000, step 20)',
    impact:
      "Maximum distance in pixels a projectile travels before expiring and the weapon's outer firing range.",
  },
  {
    id: 'units.optimalRange',
    key: 'optimalRange',
    label: 'Opt Rng',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'Number (50–2000, step 20)',
    impact:
      'Preferred engagement distance in pixels that combat AI tries to maintain while kiting or orbiting a target.',
  },
  {
    id: 'units.cryoRadius',
    key: 'cryoRadius',
    label: 'Cryo Rad',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'Number (10–400, step 5)',
    impact: '(Cryo weapons only) Blast/cloud radius in pixels of the Cryo slowing field.',
  },
  {
    id: 'units.cryoDurationSeconds',
    key: 'cryoDurationSeconds',
    label: 'Dur (s)',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'Float (0.5–30.0, step 0.5)',
    impact:
      '(Cryo weapons only) How long the Cryo cloud lingers in space applying slow and damage.',
  },
  {
    id: 'units.cryoSlowFactor',
    key: 'cryoSlowFactor',
    label: 'Slow',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'Float (0.10–0.95, step 0.05)',
    impact:
      'Speed reduction factor applied to enemy ships inside the Cryo cloud (clamped by cryoMinSpeedFloor).',
  },

  // 3.5 Extended Armor & Quadrant Vitals (extendedStats)
  {
    id: 'units.ext.armorMitigation',
    key: 'extendedStats.armorMitigation',
    label: 'Armor Mitigation',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Vitals & Armor',
    range: 'Float (0.00–0.95, step 0.05)',
    impact: 'Fractional damage reduction applied to incoming hull damage (e.g., 0.25 reduces hull damage by 25%).',
    keywords: ['armor', 'mitigation', 'damage reduction'],
  },
  {
    id: 'units.ext.armorHardnessRating',
    key: 'extendedStats.armorHardnessRating',
    label: 'Armor Hardness',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Vitals & Armor',
    range: 'Number (>= 0, step 0.5)',
    impact: 'Structural armor hardness tier used to resist low-penetration kinetic fire.',
  },
  {
    id: 'units.ext.ablativePlatingDurability',
    key: 'extendedStats.ablativePlatingDurability',
    label: 'Ablative Plating',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Vitals & Armor',
    range: 'Number (>= 0, step 10)',
    impact: 'Sacrificial outer armor durability pool before core hull plating takes damage.',
  },
  {
    id: 'units.ext.directionalShieldArc',
    key: 'extendedStats.directionalShieldArc',
    label: 'Dir Shield Arc (°)',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Vitals & Armor',
    range: 'Number (0–360, step 15)',
    impact: 'Angular arc in degrees covered by directional shield emitters.',
  },
  {
    id: 'units.ext.quadrantShieldingEnabled',
    key: 'extendedStats.quadrantShieldingEnabled',
    label: 'Quadrant Shielding',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Vitals & Armor',
    range: 'Boolean',
    impact: 'Enables directional quadrant shield facing rules for this hull.',
  },
  {
    id: 'units.ext.quadrantShieldPoolsEnabled',
    key: 'extendedStats.quadrantShieldPoolsEnabled',
    label: 'Quadrant Shield Pools',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Vitals & Armor',
    range: 'Boolean',
    impact: 'Splits shield capacity into independent Front/Rear/Port/Starboard pools.',
  },
  {
    id: 'units.ext.quadrantHullPoolsEnabled',
    key: 'extendedStats.quadrantHullPoolsEnabled',
    label: 'Quadrant Hull Pools',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Vitals & Armor',
    range: 'Boolean',
    impact: 'Splits structural hull integrity into independent directional quadrant pools.',
  },
  {
    id: 'units.ext.asymmetricVulnerabilityEnabled',
    key: 'extendedStats.asymmetricVulnerabilityEnabled',
    label: 'Asymmetric Vuln',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Vitals & Armor',
    range: 'Boolean',
    impact: 'Enables asymmetric directional damage modifiers across hull arcs.',
  },
  {
    id: 'units.ext.rearHullBoostScalingEnabled',
    key: 'extendedStats.rearHullBoostScalingEnabled',
    label: 'Rear Hull Boost Scale',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Vitals & Armor',
    range: 'Boolean',
    impact: 'Scales engine boost output proportionally with remaining rear hull integrity.',
  },
  {
    id: 'units.ext.subsystemVulnerabilityMask',
    key: 'extendedStats.subsystemVulnerabilityMask',
    label: 'Subsystem Vuln Mask (JSON)',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Vitals & Armor',
    range: 'JSON Object',
    impact: 'Maps hull quadrants/subsystems to specific damage vulnerabilities or failure hooks.',
  },

  // 3.6 Extended Flight & Propulsion Physics (extendedStats)
  {
    id: 'units.ext.strafingSpeed',
    key: 'extendedStats.strafingSpeed',
    label: 'Strafe Spd',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Flight & Handling',
    range: 'Float (>= 0, step 0.05)',
    impact: 'Lateral strafing velocity capability during combat orbiting and evasion.',
  },
  {
    id: 'units.ext.angularVelocity',
    key: 'extendedStats.angularVelocity',
    label: 'Angular Vel',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Flight & Handling',
    range: 'Float (>= 0, step 0.5)',
    impact: 'Peak rotational angular velocity rating for hull turning physics.',
  },
  {
    id: 'units.ext.lateralThrustPower',
    key: 'extendedStats.lateralThrustPower',
    label: 'Lat Thrust',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Flight & Handling',
    range: 'Float (>= 0, step 0.05)',
    impact: 'RCS lateral thruster output for sideways acceleration.',
  },
  {
    id: 'units.ext.reverseThrustPower',
    key: 'extendedStats.reverseThrustPower',
    label: 'Rev Thrust',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Flight & Handling',
    range: 'Float (>= 0, step 0.05)',
    impact: 'Retrograde thruster output for backing off while keeping bow weapons on target.',
  },
  {
    id: 'units.ext.driftCoefficient',
    key: 'extendedStats.driftCoefficient',
    label: 'Drift Coeff',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Flight & Handling',
    range: 'Float (0.00–1.00, step 0.05)',
    impact: 'Momentum preservation during turns (0 = tight arcade grip, higher = heavier drift).',
  },
  {
    id: 'units.ext.accelerationCurve',
    key: 'extendedStats.accelerationCurve',
    label: 'Accel Curve',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Flight & Handling',
    range: 'Float (>= 0, step 0.05)',
    impact: 'Thrust ramp-up multiplier governing how quickly the hull reaches top speed.',
  },
  {
    id: 'units.ext.brakingThrustPower',
    key: 'extendedStats.brakingThrustPower',
    label: 'Brake Thrust',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Flight & Handling',
    range: 'Float (>= 0, step 0.1)',
    impact: 'Deceleration thruster power when halting or holding station.',
  },
  {
    id: 'units.ext.inertialDamping',
    key: 'extendedStats.inertialDamping',
    label: 'Inertial Damp',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Flight & Handling',
    range: 'Float (>= 0, step 0.05)',
    impact: 'Velocity damping factor counteracting unpowered drift and environmental knockback.',
  },
  {
    id: 'units.ext.aftQuadrantPropulsionPenalty',
    key: 'extendedStats.aftQuadrantPropulsionPenalty',
    label: 'Aft Propulsion Penalty',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Flight & Handling',
    range: 'Boolean',
    impact: 'Penalizes thrust output when the rear/aft hull quadrant sustains heavy damage.',
  },

  // 3.7 Extended Weapons, Ballistics, Thermal & Power (extendedStats)
  {
    id: 'units.ext.maxRange',
    key: 'extendedStats.maxRange',
    label: 'Max Range',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'Number (>= 0, step 20)',
    impact: 'Absolute ballistic maximum range envelope in pixels.',
  },
  {
    id: 'units.ext.engagementRangeCap',
    key: 'extendedStats.engagementRangeCap',
    label: 'Engage Cap',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'Number (>= 0, step 20)',
    impact: 'Hard maximum distance at which AI will initiate weapon fire.',
  },
  {
    id: 'units.ext.initialOrdnanceCapacity',
    key: 'extendedStats.initialOrdnanceCapacity',
    label: 'Init Ordnance',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'Integer (>= -1)',
    impact: 'Initial ordnance magazine load at deployment (-1 = unlimited).',
  },
  {
    id: 'units.ext.turretTraverseSpeed',
    key: 'extendedStats.turretTraverseSpeed',
    label: 'Turret Trav',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'Float (>= 0, step 0.5)',
    impact: 'Turret tracking slewing speed for weapon mounts.',
  },
  {
    id: 'units.ext.weaponDispersionBloom',
    key: 'extendedStats.weaponDispersionBloom',
    label: 'Dispersion',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'Float (>= 0, step 0.05)',
    impact: 'Angular shot spread / dispersion bloom under rapid firing.',
  },
  {
    id: 'units.ext.projectileTrackingCapability',
    key: 'extendedStats.projectileTrackingCapability',
    label: 'Proj Tracking',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'Float (>= 0, step 0.05)',
    impact: 'Homing/guidance authority of fired projectiles against agile targets.',
  },
  {
    id: 'units.ext.shieldPenetrationFactor',
    key: 'extendedStats.shieldPenetrationFactor',
    label: 'Shield Pen',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'Float (0.00–1.00, step 0.05)',
    impact: 'Fraction of projectile damage that bypasses enemy shields directly onto hull (live in 60Hz combat).',
    keywords: ['penetration', 'bypass', 'shield', 'pierce'],
  },
  {
    id: 'units.ext.sustainedFireLimitSeconds',
    key: 'extendedStats.sustainedFireLimitSeconds',
    label: 'Sustained Fire (s)',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'Float (>= 0, step 0.5)',
    impact: 'Maximum continuous firing duration in seconds before weapon barrels overheat.',
  },
  {
    id: 'units.ext.barrelCoolingDurationSeconds',
    key: 'extendedStats.barrelCoolingDurationSeconds',
    label: 'Barrel Cool (s)',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'Float (>= 0, step 0.5)',
    impact: 'Forced cooling duration in seconds after hitting sustainedFireLimitSeconds.',
  },
  {
    id: 'units.ext.burstSalvoCooldown',
    key: 'extendedStats.burstSalvoCooldown',
    label: 'Burst CD',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'Float (>= 0, step 1)',
    impact: 'Cooldown interval between multi-shot burst salvos.',
  },
  {
    id: 'units.ext.beamRaycastDuration',
    key: 'extendedStats.beamRaycastDuration',
    label: 'Beam Dur (s)',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'Float (>= 0, step 0.1)',
    impact: 'Active emission duration for continuous raycast beam weapons.',
  },
  {
    id: 'units.ext.maxThermalCapacity',
    key: 'extendedStats.maxThermalCapacity',
    label: 'Max Thermal',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'Number (>= 0, step 10)',
    impact: 'Maximum heat sink capacity before thermal throttling or shutdown.',
  },
  {
    id: 'units.ext.thermalDissipationRate',
    key: 'extendedStats.thermalDissipationRate',
    label: 'Thermal Diss/s',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'Number (>= 0, step 1)',
    impact: 'Heat dissipated per second by the ship radiator array.',
  },
  {
    id: 'units.ext.powerGridAllocationWeight',
    key: 'extendedStats.powerGridAllocationWeight',
    label: 'Power Grid Wt',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'Float (>= 0, step 0.05)',
    impact: 'Reactor power-grid allocation weight across weapons, shields, and engines.',
  },
  {
    id: 'units.ext.frontQuadrantWeaponInterlock',
    key: 'extendedStats.frontQuadrantWeaponInterlock',
    label: 'Front Weapon Interlock',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'Boolean',
    impact: 'Locks main weapons offline if the front quadrant hull is compromised.',
  },
  {
    id: 'units.ext.weaponPayloadType',
    key: 'extendedStats.weaponPayloadType',
    label: 'Weapon Payload',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'SPA_WEAPON_PAYLOAD_TYPES Selector',
    impact: 'Detailed hardware payload archetype (kinetic_laser, ion_pulse, cryo_flak_shell, repair_nanite_beam, etc.).',
  },
  {
    id: 'units.ext.payloadConfig',
    key: 'extendedStats.payloadConfig',
    label: 'Payload Config (JSON)',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Weapons & Thermal',
    range: 'JSON Object',
    impact: 'Structured payload tuning parameters (multipliers, burst counts, tether ranges, etc.).',
  },

  // 3.8 Extended Sensors, Radar, Stealth & AI Control (extendedStats)
  {
    id: 'units.ext.visionRange',
    key: 'extendedStats.visionRange',
    label: 'Vision Rng',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Sensors & Stealth',
    range: 'Integer (>= 0, step 25)',
    impact: 'Visual line-of-sight detection radius in pixels.',
  },
  {
    id: 'units.ext.sensorRange',
    key: 'extendedStats.sensorRange',
    label: 'Sensor Rng',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Sensors & Stealth',
    range: 'Number (>= 0, step 25)',
    impact: 'Long-range active radar/sensor sweep radius in pixels.',
  },
  {
    id: 'units.ext.aggroRange',
    key: 'extendedStats.aggroRange',
    label: 'Aggro Rng',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Sensors & Stealth',
    range: 'Number (>= 0, step 25)',
    impact: 'Distance at which autonomous AI breaks patrol to engage nearby hostiles.',
  },
  {
    id: 'units.ext.aggroThreatWeight',
    key: 'extendedStats.aggroThreatWeight',
    label: 'Threat Wt',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Sensors & Stealth',
    range: 'Float (>= 0, step 0.1)',
    impact: 'Target priority weight enemies assign to this ship when choosing who to shoot.',
  },
  {
    id: 'units.ext.retreatMoraleThreshold',
    key: 'extendedStats.retreatMoraleThreshold',
    label: 'Retreat Thresh',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Sensors & Stealth',
    range: 'Float (0.00–1.00, step 0.05)',
    impact: 'Vitals ratio below which AI attempts to disengage and fall back.',
  },
  {
    id: 'units.ext.squadCohesionLeashRange',
    key: 'extendedStats.squadCohesionLeashRange',
    label: 'Cohesion Leash',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Sensors & Stealth',
    range: 'Number (>= 0, step 25)',
    impact: 'Per-unit maximum tether distance from squad leader before pulling back into formation.',
  },
  {
    id: 'units.ext.radarCrossSection',
    key: 'extendedStats.radarCrossSection',
    label: 'Radar RCS',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Sensors & Stealth',
    range: 'Float (>= 0, step 0.1)',
    impact: 'Radar signature size multiplier; lower values are harder for enemy sensors to resolve.',
  },
  {
    id: 'units.ext.sensorResolutionTier',
    key: 'extendedStats.sensorResolutionTier',
    label: 'Sensor Tier',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Sensors & Stealth',
    range: 'Integer (0–5)',
    impact: 'Sensor fidelity tier capable of piercing jamming or low-RCS stealth profiles.',
  },
  {
    id: 'units.ext.jammingSusceptibility',
    key: 'extendedStats.jammingSusceptibility',
    label: 'Jamming Susc',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Sensors & Stealth',
    range: 'Float (0.00–1.00, step 0.05)',
    impact: 'Sensitivity to electronic warfare / Specter Jammer disruption.',
  },
  {
    id: 'units.ext.targetLockTime',
    key: 'extendedStats.targetLockTime',
    label: 'Lock Time (s)',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Sensors & Stealth',
    range: 'Float (>= 0, step 0.1)',
    impact: 'Seconds required to establish a full fire-control lock on a target.',
  },
  {
    id: 'units.ext.shieldGatedStealthThreshold',
    key: 'extendedStats.shieldGatedStealthThreshold',
    label: 'Stealth Shld%',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Sensors & Stealth',
    range: 'Float (0.00–1.00, step 0.05)',
    impact: 'Minimum shield fraction required to maintain active cloaking/stealth.',
  },
  {
    id: 'units.ext.stealthRecoveryDelaySeconds',
    key: 'extendedStats.stealthRecoveryDelaySeconds',
    label: 'Recloak Delay (s)',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Sensors & Stealth',
    range: 'Float (>= 0, step 0.5)',
    impact: 'Seconds after firing or taking damage before stealth can re-engage.',
  },
  {
    id: 'units.ext.radarImmunityActive',
    key: 'extendedStats.radarImmunityActive',
    label: 'Radar Immunity',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Sensors & Stealth',
    range: 'Boolean',
    impact: 'Grants immunity to standard long-range radar detection.',
  },
  {
    id: 'units.ext.decloakOnActionFlag',
    key: 'extendedStats.decloakOnActionFlag',
    label: 'Decloak On Action',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Sensors & Stealth',
    range: 'Boolean',
    impact: 'Automatically breaks stealth when firing weapons or activating abilities.',
  },

  // 3.9 Extended Logistics, Bays & Special Systems (extendedStats)
  {
    id: 'units.ext.resourceHarvestingType',
    key: 'extendedStats.resourceHarvestingType',
    label: 'Harvest Type ID',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Logistics & Bays',
    range: 'Integer (>= 0)',
    impact: 'Numeric resource class affinity code inherited from unit_templates.',
  },
  {
    id: 'units.ext.gravitonVortexDuration',
    key: 'extendedStats.gravitonVortexDuration',
    label: 'Graviton Dur (s)',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Logistics & Bays',
    range: 'Float (>= 0, step 0.5)',
    impact: 'Duration in seconds of deployed graviton vortex mines or anomalies.',
  },
  {
    id: 'units.ext.warpCanisterCapacity',
    key: 'extendedStats.warpCanisterCapacity',
    label: 'Warp Canisters',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Logistics & Bays',
    range: 'Integer (>= 0)',
    impact: 'Number of warp jump charges/canisters carried by this hull.',
  },
  {
    id: 'units.ext.requiresReconTelemetry',
    key: 'extendedStats.requiresReconTelemetry',
    label: 'Req Recon Telemetry',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Logistics & Bays',
    range: 'Boolean',
    impact: 'Marks whether long-range targeting/harvesting requires allied recon telemetry.',
  },
  {
    id: 'units.ext.requiresAnchorDrone',
    key: 'extendedStats.requiresAnchorDrone',
    label: 'Req Anchor Drone',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Logistics & Bays',
    range: 'Boolean',
    impact: 'Marks whether deployment or special systems depend on an active anchor drone.',
  },
  {
    id: 'units.ext.requiresReconAnchor',
    key: 'extendedStats.requiresReconAnchor',
    label: 'Req Recon Anchor',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Logistics & Bays',
    range: 'Boolean',
    impact: 'Marks whether warp/precision systems require a forward recon anchor.',
  },
  {
    id: 'units.ext.isStationaryAfterDeployment',
    key: 'extendedStats.isStationaryAfterDeployment',
    label: 'Stationary Post-Deploy',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Logistics & Bays',
    range: 'Boolean',
    impact: 'Locks hull position once deployed (e.g., gun emplacements).',
  },
  {
    id: 'units.ext.isStationaryLandmarkBound',
    key: 'extendedStats.isStationaryLandmarkBound',
    label: 'Landmark Bound',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Logistics & Bays',
    range: 'Boolean',
    impact: 'Binds stationary emplacement placement to celestial landmarks.',
  },
  {
    id: 'units.ext.salvageableUponDestruction',
    key: 'extendedStats.salvageableUponDestruction',
    label: 'Salvageable',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Logistics & Bays',
    range: 'Boolean',
    impact: 'Determines whether this hull leaves salvageable wreckage upon destruction.',
  },
  {
    id: 'units.ext.portDockingBayStatus',
    key: 'extendedStats.portDockingBayStatus',
    label: 'Port Docking Bay',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Logistics & Bays',
    range: 'Boolean',
    impact: 'Indicates operational status of the port-side docking/resupply bay.',
  },
  {
    id: 'units.ext.starboardDeploymentBayStatus',
    key: 'extendedStats.starboardDeploymentBayStatus',
    label: 'Stbd Deploy Bay',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Logistics & Bays',
    range: 'Boolean',
    impact: 'Indicates operational status of the starboard-side launch/deployment bay.',
  },
  {
    id: 'units.ext.emergencyWarpEvacuationTarget',
    key: 'extendedStats.emergencyWarpEvacuationTarget',
    label: 'Emergency Warp Evac',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Logistics & Bays',
    range: 'Boolean',
    impact: 'Marks hull as eligible for emergency warp evacuation.',
  },
  {
    id: 'units.ext.repairResourceRequirementMask',
    key: 'extendedStats.repairResourceRequirementMask',
    label: 'Repair Resource Mask (JSON)',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Logistics & Bays',
    range: 'JSON Object',
    impact: 'Structured repair resource cost definitions for logistics/upkeep.',
  },
  {
    id: 'units.ext.wreckageProfile',
    key: 'extendedStats.wreckageProfile',
    label: 'Wreckage Profile (JSON)',
    tab: 'units',
    tabLabel: ADMIN_CONFIG_TAB_LABELS.units,
    section: 'Logistics & Bays',
    range: 'JSON Object',
    impact: 'Structured wreckage yield and volatile blast parameters upon destruction.',
  },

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

  // =========================================================================
  // TAB 5: LORE & AI COMMANDERS (SpacePiratesArenaLoreAIEditor)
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
      'Base seconds between AI macro evaluations (further scaled by ruleset difficulty pace multipliers).',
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

export const VARIABLE_DOCS: Record<string, VariableDoc> = Object.fromEntries(
  SPA_CONFIG_DOCS.map((doc) => [doc.id, doc])
);

export function getVariableDoc(idOrKey: string): VariableDoc | null {
  if (VARIABLE_DOCS[idOrKey]) return VARIABLE_DOCS[idOrKey];
  return SPA_CONFIG_DOCS.find((d) => d.key === idOrKey) || null;
}

/**
 * Instant ranked search engine across all SPA Admin configuration variables.
 * Scores exact key/label hits highest, followed by prefix, substring, and impact matches.
 */
export function searchVariableDocs(
  query: string,
  tabFilter: AdminConfigTab | 'all' = 'all'
): VariableDoc[] {
  const pool =
    tabFilter === 'all'
      ? SPA_CONFIG_DOCS
      : SPA_CONFIG_DOCS.filter((doc) => doc.tab === tabFilter);

  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return [...pool];

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const scored: Array<{ doc: VariableDoc; score: number }> = [];

  for (const doc of pool) {
    const keyLow = doc.key.toLowerCase();
    const labelLow = doc.label.toLowerCase();
    const sectionLow = doc.section.toLowerCase();
    const tabLow = doc.tabLabel.toLowerCase();
    const rangeLow = doc.range.toLowerCase();
    const impactLow = doc.impact.toLowerCase();
    const keywordsLow = (doc.keywords || []).join(' ').toLowerCase();
    const combined = `${keyLow} ${labelLow} ${sectionLow} ${tabLow} ${rangeLow} ${impactLow} ${keywordsLow}`;

    // Every whitespace token must appear somewhere in the variable's metadata
    let allMatch = true;
    let score = 0;

    for (const tok of tokens) {
      if (!combined.includes(tok)) {
        allMatch = false;
        break;
      }
      if (keyLow === tok || labelLow === tok) score += 100;
      else if (keyLow.startsWith(tok) || labelLow.startsWith(tok)) score += 60;
      else if (labelLow.includes(tok)) score += 40;
      else if (keyLow.includes(tok)) score += 35;
      else if (keywordsLow.includes(tok)) score += 25;
      else if (sectionLow.includes(tok) || tabLow.includes(tok)) score += 15;
      else if (rangeLow.includes(tok)) score += 10;
      else score += 5;
    }

    if (allMatch) {
      scored.push({ doc, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.doc.label.localeCompare(b.doc.label));
  return scored.map((s) => s.doc);
}
