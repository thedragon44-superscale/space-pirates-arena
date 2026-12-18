# Space Pirate's Arena — Admin Configuration Reference

> **Purpose:** Universal help-modal dictionary for all configurable variables in the Arena Admin Workbench. Each entry maps the exact frontend/DB field key (`key`), the displayed UI label, valid range/options, and how it affects live gameplay.
>
> **Propagation Note:** Changes saved in the Admin Workbench write to PostgreSQL and apply to **new rooms** and (when enabled) the **next rematch**.

---

## Tab 1: Rulesets & Tuning (`SPAAdminDashboard`)

### 1.0 Profile Management
| Field Key | UI Label | Type / Range | Gameplay Impact |
| :--- | :--- | :--- | :--- |
| `rulesetId` | Ruleset Profile | Selector | Switches which saved `spa_rulesets` profile you are editing. |
| `name` | Profile Name | Text (max 96 chars) | Display name for the ruleset shown in the Admin header and Field Manual. |
| `isActive` | Set Active / Live Active Profile | Boolean | Marks which ruleset profile is loaded by the server for new Arena matches. Only inactive profiles can be deleted. |

### 1.1 Economy, Pacing, Victory Conditions & Corner Base
| Field Key | UI Label | Type / Range | Gameplay Impact |
| :--- | :--- | :--- | :--- |
| `startingResource` | Start Capital ($) | Integer (`≥ 50`, step 50) | Initial dollar capital each commander begins the match with for deploying opening harvesters or combat squads. |
| `maxResourceMeter` | Victory Goal ($) | Integer (`≥ 500`, step 100) | Dollar capital threshold required to win via Capital Goal Victory. |
| `passiveCapitalPerSec` | Passive $/sec | Integer (`≥ 0`) | Automatic dollar income dripped to every commander each second regardless of harvesting. Prevents full economic lockouts when set `> 0`. |
| `maxActiveUnitsPerSeat` | Max Ships / Seat | Integer (`1–120`) | Hard population cap on simultaneous active ships per commander. Blocks new deployments once reached. |
| `squadCostMultiplier` | Squad Cost Mult | Float (`0.25–3.00`, step 0.05) | Multiplier applied to the combined ship cost when deploying a pre-configured squad (`< 1.0` discounts squads; `> 1.0` taxes them). |
| `battalionCostMultiplier` | Battalion Mult | Float (`0.25–3.00`, step 0.05) | Multiplier applied to the total cost when deploying a full battalion wave. |
| `deployCooldownTicks` | Deploy CD (ticks) | Integer (`0–120`) | Minimum simulation ticks a commander must wait between consecutive unit/squad deployments. |
| `countdownSec` | Start Countdown (s) | Integer (`0–30`) | Pre-match countdown timer before ships can launch and combat begins. |
| `matchTimeLimitSec` | Time Limit (s, 0=∞) | Integer (`≥ 0`, step 30) | Maximum match duration in seconds. Set `0` for unlimited time; when exceeded, `tiebreakerMode` decides the winner. |
| `tiebreakerMode` | Tiebreaker | `highest_capital` \| `highest_base_hp` \| `sudden_death` | Determines how a match resolves when `matchTimeLimitSec` expires: richest commander wins, healthiest base wins, or sudden death begins. |
| `minPlayersToStart` | Min Players | Integer (`1–4`) | Minimum number of seated players/bots required before a lobby can launch a match. |
| `targetClusterCount` | Fallback Clusters | Integer (`1–25`) | Target number of drifting resource/celestial clusters spawned when a map does not define a custom floating spawn pool. |
| `cargoDropPct` | Cargo Drop % (0–1) | Float (`0.00–1.00`, step 0.05) | Fraction of a destroyed harvester's carried cargo value that spills into space as stealable floating cargo pods. |
| `cargoDropTtlSec` | Cargo TTL (s) | Number (`≥ 5`, step 5) | Time-to-live in seconds before uncollected dropped cargo pods despawn. |
| `fullCargoOffloadBonusPct` | Full Load Bonus | Float (`0.00–2.00`, step 0.05) | Bonus payout multiplier awarded when a harvester returns to base with 100% full cargo (e.g., `0.15` = +15% bonus dollars). |
| `baseOffloadRadius` | Offload Rad (px) | Number (`≥ 40`, step 5) | Distance in pixels from a commander's base within which harvesters automatically deposit cargo into capital. |
| `baseSafeZoneRadius` | Safe Zone (px) | Number (`≥ 0`, step 15) | Protective perimeter around each base where spawning/returning ships receive safe-zone protection (set `0` to disable). |
| `baseShieldRegenPerSec` | Base Regen/s | Number (`≥ 0`, step 5) | Shield points regenerated per second by a Command Base once out of combat. |
| `baseRegenDelaySec` | Regen Delay (s) | Number (`≥ 0`, step 0.5) | Seconds a Command Base must avoid taking damage before `baseShieldRegenPerSec` kicks in. |
| `enableCapitalVictory` | Capital Goal Victory | Boolean | Enables winning the match immediately upon reaching `maxResourceMeter` ($). |
| `enableBaseDestructionVictory` | Base Destruction Elim | Boolean | Eliminates any commander whose Command Base is destroyed; last surviving base wins. |
| `enableBankruptcyElimination` | Bankruptcy Elim | Boolean | Eliminates commanders who run out of both active ships and sufficient capital to recover. |
| `basePointDefenseEnabled` | Base Point-Defense | Boolean | Allows Command Bases to fire their configured point-defense weapons at nearby hostile ships. |

### 1.2 Rematch Loop & Lobby Defaults
| Field Key | UI Label | Type / Range | Gameplay Impact |
| :--- | :--- | :--- | :--- |
| `defaultArenaMapId` | Default Arena Map | Map Selector (`0` = Manual) | Pre-selected Arena map when a new lobby opens. `0` leaves map selection manual in the lobby. |
| `rematchMapMode` | Rematch Map Behavior | `same` \| `rotate_arena` \| `random_arena` | Controls map selection on rematch: keep the current map, cycle through Arena maps in order, or pick a random Arena map. |
| `rematchCountdownSec` | Rematch Countdown (s) | Integer (`0–15`) | Delay in seconds before an accepted rematch launches. |
| `allowInstantRematch` | Allow Instant Rematch | Boolean | Enables players to immediately rematch from the post-game screen without returning to the lobby. |
| `reloadConfigOnRematch` | Reload Live DB Config on Rematch | Boolean | Re-fetches the active PostgreSQL ruleset, unit stats, and resources when starting a rematch so live admin tweaks take effect without recreating the room. |
| `bgmTrack` | Default Arena Match BGM | `pit` \| `boss` \| `none` \| `bundled:<file>.mp3` | Default background music assigned to newly created Arena rooms during active matches. Hosts can override it per room in the Arena Lobby. |

### 1.3 Simulation, Support, Cryo & AI Scaling Tuning (`tuning` JSONB)
| Field Key | UI Label | Type / Range | Gameplay Impact |
| :--- | :--- | :--- | :--- |
| `nonSpecialtyHarvestMult` | Off-Spec Harv Mult *(Locked)* | Locked at `0` | Deprecated/locked to `0` by server normalization. Harvesters strictly mine only nodes matching their `harvesterUnitClass`. |
| `cargoPickupRadius` | Cargo Pickup Rad | Number (`15–200`, step 2) | Distance in pixels at which a ship scoops up floating dropped cargo pods. |
| `cargoSeekRange` | Cargo Seek Range | Number (`100–4000`, step 50) | Detection radius in pixels within which seeking/idle harvesters divert to grab dropped cargo pods (does not interrupt active mining). |
| `harvesterRetreatShieldPct` | Harv Retreat Shld% *(Locked)* | Locked at `0` | Deprecated/locked to `0` by server normalization. Harvesters fill to 100% `cargoCapacity` before detaching from a node. |
| `rallyAuraRegenPerSec` | Ship Rally Shld/s | Number (`0–200`) | Bonus shield regeneration per second granted to friendly ships inside a Command Ship's `rallyAuraRadius`. |
| `baseRallyRegenPerSec` | Base Rally Shld/s | Number (`0–200`) | Bonus shield regeneration per second granted to friendly ships inside their Command Base's `rallyAuraRadius`. |
| `repairSupplyMax` | Repair Supply Max | Number (`50–5000`, step 50) | Total healing pool carried by an Aegis Repair ship before it must return to base to resupply. |
| `healingRebindRange` | Heal Rebind (px) | Number (`100–3000`, step 50) | *(Admin-only)* Distance threshold in pixels for `healing_loop` squads to immediately snap back to their assigned dock's newly deployed squad. |
| `cryoDamageMult` | Cryo Cloud Dmg× | Float (`0.1–5.0`, step 0.1) | Damage multiplier applied to ships caught inside a Cryo AoE cloud. |
| `cryoBaseDamageMult` | Cryo vs Base Dmg× | Float (`0.00–2.00`, step 0.05) | Multiplier scaling Cryo AoE damage specifically against Command Bases (set `0` to make bases immune to Cryo cloud damage). |
| `cryoMinSpeedFloor` | Cryo Min Speed | Float (`0.05–0.95`, step 0.05) | Lowest fraction of normal movement speed a ship can be slowed down to by stacking Cryo effects (prevents total immobilization). |
| `squadLeashRadius` | Squad Leash (px) | Number (`60–800`, step 10) | Maximum distance in pixels squad wingmen can stray from their squad leader before steering back into formation. |
| `cornerBaseMargin` | Cardinal Base Inset | Number (`80–420`, step 5) | Distance in pixels that cardinal/corner Command Bases are inset from the arena boundary walls. |
| `openingWindowSec` | AI Opening (s) | Integer (`0–300`, step 5) | Default duration (seconds) of the early-game opening phase for AI commanders whose profile sets `openingWindowSec = 0`. |
| `multiplayerReadyTimerSec` | MP Ready Timer (s) | Integer (`5–300`, step 5) | *(Admin-only)* Countdown duration (seconds) for multiplayer (2+ human) lobby ready-up after the host clicks Ready Up!. |
| `baseRaidDamagePerDrop` | Base Raid Dmg/Drop | Number (`100–50000`, step 100) | *(Admin-only)* Damage an enemy stationary Base (whose health is its held resource) must absorb to eject one cargo box. |
| `baseRaidCargoValue` | Base Raid Cargo $ | Integer (`10–50000`, step 25) | *(Admin-only)* Resource value deducted from a raided Base per ejected cargo box; base is destroyed when funds reach `$0`. |
| `cargoBoxColorHex` | Cargo Box Color | Hex `#RRGGBB` (`#22c55e`) | *(Admin-only)* Default tint color for all 3D vector cargo boxes (base-raid and destroyed/scuttled harvester drops are all universal currency). |
| `capitalClinchHoldPct` | AI Clinch Hold % | Float (`0.50–1.00`, step 0.05) | Default fraction of `maxResourceMeter` at which AI commanders stop spending capital and hold to clinch a Capital Goal Victory. |
| `recruitIntervalMult` | Recruit Pace× | Float (`0.30–3.00`, step 0.05) | Global decision-interval multiplier for Recruit-tier AI (`> 1.0` slows decisions; `< 1.0` speeds them up). |
| `tacticianIntervalMult` | Tactician Pace× | Float (`0.30–3.00`, step 0.05) | Global decision-interval multiplier for Tactician-tier AI (`1.0` = baseline commander cadence). |
| `corsairIntervalMult` | Corsair Pace× | Float (`0.30–3.00`, step 0.05) | Global decision-interval multiplier for Corsair-tier AI (`< 1.0` makes bots react and deploy faster). |

---

## Tab 2: Resources (`SPAAdminDashboard`)

Configures the 5-tier dollar resource hierarchy mined from drifting celestial objects.

| Field Key | UI Label | Type / Range | Gameplay Impact |
| :--- | :--- | :--- | :--- |
| `colorHex` | Color | Hex Color | Visual tint and glow color used for this resource's nodes, indicators, and Field Manual badge. |
| `displayName` | Display Name | Text | Player-facing name of the resource tier. |
| `tier` | Rarity Tier | `common` \| `mid` \| `rare` | Rarity classification shown in UI badges and used to group resource value tiers. |
| `tierRank` | Rank (1–5) | Integer (`1–5`) | Numeric hierarchy rank determining sort order and relative economic tier (1 = lowest, 5 = highest). |
| `dollarValuePerUnit` | $/Unit | Integer (`≥ 1`) | Dollar value earned for each unit of this resource harvested and offloaded. |
| `yieldPerSec` | Yield/s | Integer (`≥ 1`) | Base extraction rate in units per second before harvester and specialty multipliers are applied. |
| `maxCargoValue` | Max Cargo ($) | Integer (`≥ 10`, step 10) | Maximum dollar value of this resource that can be extracted/packed per full cargo load. |
| `spawnWeight` | Spawn Wt | Integer (`1–500`) | Relative probability weight when the arena rolls which resource type spawns on an eligible celestial object. |
| `harvesterUnitClass` | Required Harvester | Harvester Unit Selector | Designates the only harvester hull allowed to mine this resource node; all other harvester classes ignore it. |
| `allowedObjectTypes` | Allowed Celestial Archetypes | Multi-toggle (`EnvObjectType[]`) | Restricts which celestial object types (asteroids, nebulae, etc.) are allowed to host this resource tier. |

---

## Tab 3: Units Roster (`SpacePiratesArenaUnitsEditor`)

Configures isolated `spa_unit_configs` hulls for both player and AI fleets.

### 3.1 Identity, Availability & Role Flags
| Field Key | UI Label | Type / Range | Gameplay Impact |
| :--- | :--- | :--- | :--- |
| `isEnabled` | Available Toggle | Boolean | Controls whether this hull can be drafted and deployed in new Arena rooms (disabled for Bases). |
| `displayName` | Display Name | Text (max 64 chars) | Name displayed in the Docking Bay, HUD, and Field Manual. |
| `roleTag` | Role Tag | Text (max 48 chars) | Short tactical role label (e.g., `Harvester`, `Field Support`, `Combat`) shown in unit info cards. |
| `isHarvester` | Harvester | Boolean | Flags the unit as an economic harvester, enabling cargo capacity, mining loops, and harvester-targeting AI interactions. |
| `isCommandShip` | Command Ship | Boolean | Flags the unit as a command vessel capable of projecting fleet rally/support auras and leading formations. |
| `unifiedVitals` | Unified Vitals | Boolean | Combines shield and hull behavior into a unified citadel/flagship vital pool rather than standard directional ship vitals. |

### 3.2 Economy, Role & Autonomous AI
| Field Key | UI Label | Type / Range | Gameplay Impact |
| :--- | :--- | :--- | :--- |
| `resourceCost` | Cost ($) | Integer (`≥ 0`, step 5) | Dollar capital required to deploy one instance of this ship (hidden for Command Bases). |
| `weightClass` | Weight | Integer (`1–10`) | Hull size/power tier (`1W–10W`). Influences roster sorting, collision/mass feel, and AI fleet power ratio calculations. |
| `unitSizePx` | Size (px) | Pixels (`16–320 px`) | Authoritative world-pixel diameter on the Arena map (sprite size + 1:1 backend hitbox radius). |
| `aiBehavior` | AI Behavior | `SPA_AI_BEHAVIORS` Selector | Autonomous tactical protocol executed when this ship is deployed individually (e.g., `harvester_gather_return`, `aegis_repair`, `cryo_support`, `skirmish_seek`). |
| `rallyAuraRadius` | Aura / Heal Rad | Number (`0–600`, step 10) | Radius in pixels for this unit's support effect: acts as **Repair Beam range** for `aegis_repair` units, or **Shield Rally Aura radius** for Command Ships and Bases. |
| `maxAmmo` | Max Ammo | Integer (`≥ -1`) | Total shots a ship can fire before running dry (`-1` = unlimited ammunition). |

### 3.3 Vitals, Movement & Harvester Logistics
| Field Key | UI Label | Type / Range | Gameplay Impact |
| :--- | :--- | :--- | :--- |
| `shieldBase` | Shield | Number (`≥ 0`, step 10) | Maximum starting shield hit points (absorbs incoming damage before hull). |
| `hullBase` | Hull | Number (`≥ 1`, step 10) | Maximum structural hit points. Reaching `0` destroys the ship (or eliminates the seat if it is a Command Base). |
| `shieldRegenRate` | Shield Regen/s | Number (`≥ 0`, step 1) | Per-unit passive shield regeneration in HP/sec once out of combat for `shieldRegenDelaySec` (separate per-unit value for Corner Base, Flagship, and mobile ships; `0` disables). |
| `shieldRegenDelaySec` | Regen Delay (s) | Float (`≥ 0`, step 0.5) | Out-of-combat delay in seconds before `shieldRegenRate` starts regenerating shields. |
| `healRatePerSec` | Heal Rate/s | Number (`≥ 0`, step 5) | Active beam healing rate (HP/sec) for Aegis Repair (hull first then shields; never heals Flagships/Bases) or friendly hull+shield aura heal rate for Flagships/Command Ships inside `rallyAuraRadius`. |
| `maxHealSupply` | Max Heal Supply | Number (`-1` = Unlimited, `0` = None, `> 0` = Cap) | Maximum healing pool before depletion/resupply (`-1` = unlimited for Aegis Repair & Flagship; positive values cap supply and trigger base resupply on Aegis Repair). |
| `speed` | Speed | Float (`0–12`, step 0.1) | Maximum forward thrust speed of the ship (hidden for stationary Command Bases). |
| `turnRate` | Turn | Float (`0.01–0.80`, step 0.01) | Angular turning agility in radians per tick; higher values let ships pivot and track targets faster. |
| `cargoCapacity` | Cargo Cap | Integer (`≥ 0`, step 10) | *(Harvesters only)* Maximum dollar/cargo value this harvester can carry before returning to base to offload. |
| `harvestRatePerSec` | Harvest/s | Integer (`≥ 0`, step 2) | *(Harvesters only)* Extraction rate per second when mining an active resource node. |

### 3.4 Weapons, Ballistics & Cryo AoE
| Field Key | UI Label | Type / Range | Gameplay Impact |
| :--- | :--- | :--- | :--- |
| `canFire` | Can Fire | Boolean | Enables or disables the ship's weapon systems. Turning off automatically sets `projType` to `none`. |
| `projType` | Projectile | `laser` \| `rotary` \| `ion` \| `railgun` \| `torpedo` \| `cryo` \| `none` | Weapon archetype determining projectile visuals, flight characteristics, and special effects (such as Cryo AoE clouds). |
| `damagePerShot` | Dmg/Shot | Number (`≥ 0`) | Base damage dealt by each projectile hit. |
| `maxCooldown` | Cooldown | Integer (`≥ 1`) | Reload delay in simulation ticks between shots. Lower values increase rate of fire and DPS. |
| `projectileSpeed` | Proj Spd | Number (`1–100`) | Travel speed of fired projectiles; faster shots are harder for agile ships to evade. |
| `projectileRange` | Range | Number (`100–2000`, step 20) | Maximum distance in pixels a projectile travels before expiring and the weapon's outer firing range. |
| `optimalRange` | Opt Rng | Number (`50–2000`, step 20) | Preferred engagement distance in pixels that combat AI tries to maintain while kiting or orbiting a target. |
| `cryoRadius` | Cryo Rad | Number (`10–400`, step 5) | *(Cryo weapons only)* Blast/cloud radius in pixels of the Cryo slowing field. |
| `cryoDurationSeconds` | Dur (s) | Float (`0.5–30.0`, step 0.5) | *(Cryo weapons only)* How long the Cryo cloud lingers in space applying slow and damage. |
| `cryoSlowFactor` | Slow | Float (`0.10–0.95`, step 0.05) | *(Cryo weapons only)* Speed reduction factor applied to enemy ships inside the cloud (clamped by `cryoMinSpeedFloor`). |

### 3.5 Extended Armor & Quadrant Vitals (`extendedStats`)
| Field Key | UI Label | Type / Range | Gameplay Impact |
| :--- | :--- | :--- | :--- |
| `extendedStats.armorMitigation` | Armor Mitigation | Float (`0.00–0.95`, step 0.05) | Fractional damage reduction applied to incoming hull damage (live in 60Hz combat). |
| `extendedStats.armorHardnessRating` | Armor Hardness | Number (`≥ 0`, step 0.5) | Structural armor hardness tier resisting low-penetration fire. |
| `extendedStats.ablativePlatingDurability` | Ablative Plating | Number (`≥ 0`, step 10) | Sacrificial outer armor durability pool before core hull damage. |
| `extendedStats.directionalShieldArc` | Dir Shield Arc (°) | Number (`0–360`, step 15) | Angular arc in degrees covered by directional shield emitters. |
| `extendedStats.quadrantShieldingEnabled` | Quadrant Shielding | Boolean | Enables directional quadrant shield facing rules. |
| `extendedStats.quadrantShieldPoolsEnabled` | Quadrant Shield Pools | Boolean | Splits shields into independent Front/Rear/Port/Starboard pools. |
| `extendedStats.quadrantHullPoolsEnabled` | Quadrant Hull Pools | Boolean | Splits hull integrity into independent directional quadrant pools. |
| `extendedStats.asymmetricVulnerabilityEnabled` | Asymmetric Vuln | Boolean | Enables asymmetric directional damage modifiers across arcs. |
| `extendedStats.rearHullBoostScalingEnabled` | Rear Hull Boost Scale | Boolean | Scales boost output with remaining rear hull integrity. |
| `extendedStats.subsystemVulnerabilityMask` | Subsystem Vuln Mask | JSON Object | Maps hull quadrants/subsystems to damage vulnerability hooks. |

### 3.6 Extended Flight & Propulsion Physics (`extendedStats`)
| Field Key | UI Label | Type / Range | Gameplay Impact |
| :--- | :--- | :--- | :--- |
| `extendedStats.strafingSpeed` | Strafe Spd | Float (`≥ 0`, step 0.05) | Lateral strafing velocity during combat orbiting and evasion. |
| `extendedStats.angularVelocity` | Angular Vel | Float (`≥ 0`, step 0.5) | Peak rotational angular velocity rating. |
| `extendedStats.lateralThrustPower` | Lat Thrust | Float (`≥ 0`, step 0.05) | Lateral RCS thruster output. |
| `extendedStats.reverseThrustPower` | Rev Thrust | Float (`≥ 0`, step 0.05) | Retrograde thruster output when backing off. |
| `extendedStats.driftCoefficient` | Drift Coeff | Float (`0.00–1.00`, step 0.05) | Momentum preservation during turns. |
| `extendedStats.accelerationCurve` | Accel Curve | Float (`≥ 0`, step 0.05) | Thrust ramp-up multiplier to top speed. |
| `extendedStats.brakingThrustPower` | Brake Thrust | Float (`≥ 0`, step 0.1) | Deceleration thruster power when halting. |
| `extendedStats.inertialDamping` | Inertial Damp | Float (`≥ 0`, step 0.05) | Velocity damping factor counteracting drift and knockback. |
| `extendedStats.aftQuadrantPropulsionPenalty` | Aft Propulsion Penalty | Boolean | Penalizes thrust output when the aft quadrant sustains heavy damage. |

### 3.7 Extended Weapons, Ballistics & Thermal (`extendedStats`)
| Field Key | UI Label | Type / Range | Gameplay Impact |
| :--- | :--- | :--- | :--- |
| `extendedStats.maxRange` | Max Range | Number (`≥ 0`, step 20) | Absolute ballistic maximum range envelope (px). |
| `extendedStats.engagementRangeCap` | Engage Cap | Number (`≥ 0`, step 20) | Maximum distance at which AI initiates weapon fire. |
| `extendedStats.initialOrdnanceCapacity` | Init Ordnance | Integer (`≥ -1`) | Initial ordnance load at deployment (`-1` = unlimited). |
| `extendedStats.turretTraverseSpeed` | Turret Trav | Float (`≥ 0`, step 0.5) | Turret tracking slewing speed. |
| `extendedStats.weaponDispersionBloom` | Dispersion | Float (`≥ 0`, step 0.05) | Angular shot spread bloom under rapid firing. |
| `extendedStats.projectileTrackingCapability` | Proj Tracking | Float (`≥ 0`, step 0.05) | Homing/guidance authority of fired projectiles. |
| `extendedStats.shieldPenetrationFactor` | Shield Pen | Float (`0.00–1.00`, step 0.05) | Fraction of projectile damage bypassing enemy shields onto hull (live in 60Hz combat). |
| `extendedStats.sustainedFireLimitSeconds` | Sustained Fire (s) | Float (`≥ 0`, step 0.5) | Max continuous firing duration before barrel overheat. |
| `extendedStats.barrelCoolingDurationSeconds` | Barrel Cool (s) | Float (`≥ 0`, step 0.5) | Forced cooling duration after overheating. |
| `extendedStats.burstSalvoCooldown` | Burst CD | Float (`≥ 0`, step 1) | Cooldown interval between multi-shot burst salvos. |
| `extendedStats.beamRaycastDuration` | Beam Dur (s) | Float (`≥ 0`, step 0.1) | Active emission duration for raycast beam weapons. |
| `extendedStats.maxThermalCapacity` | Max Thermal | Number (`≥ 0`, step 10) | Maximum heat sink capacity before thermal throttling. |
| `extendedStats.thermalDissipationRate` | Thermal Diss/s | Number (`≥ 0`, step 1) | Heat dissipated per second by radiators. |
| `extendedStats.powerGridAllocationWeight` | Power Grid Wt | Float (`≥ 0`, step 0.05) | Reactor power-grid allocation weight. |
| `extendedStats.frontQuadrantWeaponInterlock` | Front Weapon Interlock | Boolean | Locks main weapons offline if front hull is compromised. |
| `extendedStats.weaponPayloadType` | Weapon Payload | Enum Selector | Detailed hardware payload archetype (`kinetic_laser`, `ion_pulse`, `repair_nanite_beam`, etc.). |
| `extendedStats.payloadConfig` | Payload Config | JSON Object | Structured payload tuning parameters. |

### 3.8 Extended Sensors, Stealth & AI Control (`extendedStats`)
| Field Key | UI Label | Type / Range | Gameplay Impact |
| :--- | :--- | :--- | :--- |
| `extendedStats.visionRange` | Vision Rng | Integer (`≥ 0`, step 25) | Visual line-of-sight detection radius (px). |
| `extendedStats.sensorRange` | Sensor Rng | Number (`≥ 0`, step 25) | Long-range active radar sweep radius (px). |
| `extendedStats.aggroRange` | Aggro Rng | Number (`≥ 0`, step 25) | Autonomous combat engagement range (px). |
| `extendedStats.aggroThreatWeight` | Threat Wt | Float (`≥ 0`, step 0.1) | Target priority weight enemies assign to this ship. |
| `extendedStats.retreatMoraleThreshold` | Retreat Thresh | Float (`0.00–1.00`, step 0.05) | Vitals ratio triggering AI disengagement. |
| `extendedStats.squadCohesionLeashRange` | Cohesion Leash | Number (`≥ 0`, step 25) | Per-unit max tether distance from squad leader. |
| `extendedStats.radarCrossSection` | Radar RCS | Float (`≥ 0`, step 0.1) | Radar signature size multiplier. |
| `extendedStats.sensorResolutionTier` | Sensor Tier | Integer (`0–5`) | Sensor fidelity tier for resolving stealth/jamming. |
| `extendedStats.jammingSusceptibility` | Jamming Susc | Float (`0.00–1.00`, step 0.05) | Sensitivity to electronic warfare disruption. |
| `extendedStats.targetLockTime` | Lock Time (s) | Float (`≥ 0`, step 0.1) | Seconds to establish a fire-control target lock. |
| `extendedStats.shieldGatedStealthThreshold` | Stealth Shld% | Float (`0.00–1.00`, step 0.05) | Minimum shield fraction required for active stealth. |
| `extendedStats.stealthRecoveryDelaySeconds` | Recloak Delay (s) | Float (`≥ 0`, step 0.5) | Delay after action/damage before recloaking. |
| `extendedStats.radarImmunityActive` | Radar Immunity | Boolean | Grants immunity to standard long-range radar. |
| `extendedStats.decloakOnActionFlag` | Decloak On Action | Boolean | Breaks stealth when firing or activating abilities. |

### 3.9 Extended Logistics & Special Systems (`extendedStats`)
| Field Key | UI Label | Type / Range | Gameplay Impact |
| :--- | :--- | :--- | :--- |
| `extendedStats.resourceHarvestingType` | Harvest Type ID | Integer (`≥ 0`) | Resource class affinity code from `unit_templates`. |
| `extendedStats.gravitonVortexDuration` | Graviton Dur (s) | Float (`≥ 0`, step 0.5) | Duration of deployed graviton vortex anomalies. |
| `extendedStats.warpCanisterCapacity` | Warp Canisters | Integer (`≥ 0`) | Number of warp jump canisters carried. |
| `extendedStats.requiresReconTelemetry` | Req Recon Telemetry | Boolean | Requires allied recon telemetry for precision systems. |
| `extendedStats.requiresAnchorDrone` | Req Anchor Drone | Boolean | Depends on an active anchor drone. |
| `extendedStats.requiresReconAnchor` | Req Recon Anchor | Boolean | Requires a forward recon anchor. |
| `extendedStats.isStationaryAfterDeployment` | Stationary Post-Deploy | Boolean | Locks hull position once deployed. |
| `extendedStats.isStationaryLandmarkBound` | Landmark Bound | Boolean | Binds stationary placement to celestial landmarks. |
| `extendedStats.salvageableUponDestruction` | Salvageable | Boolean | Leaves salvageable wreckage upon destruction. |
| `extendedStats.portDockingBayStatus` | Port Docking Bay | Boolean | Operational status of the port docking bay. |
| `extendedStats.starboardDeploymentBayStatus` | Stbd Deploy Bay | Boolean | Operational status of the starboard deployment bay. |
| `extendedStats.emergencyWarpEvacuationTarget` | Emergency Warp Evac | Boolean | Eligible for emergency warp evacuation. |
| `extendedStats.repairResourceRequirementMask` | Repair Resource Mask | JSON Object | Structured repair resource cost definitions. |
| `extendedStats.wreckageProfile` | Wreckage Profile | JSON Object | Structured wreckage yield & volatile blast parameters. |

---

## Tab 4: Map Spawn Pools (`SpacePiratesArenaMapPoolPanel`)

Controls dynamic drifting celestial objects and hazards on a per-map basis.

### 4.1 Map-Level Floating Settings
| Field Key | UI Label | Type / Range | Gameplay Impact |
| :--- | :--- | :--- | :--- |
| `maxFloatingObjects` | Max Floaters | Integer (`0–30`) | Maximum number of drifting environmental objects allowed on this Arena map simultaneously (`0` = static landmarks only). |
| `floatSpawnIntervalSec` | Spawn Interval (s) | Integer (`1–300`) | Seconds between server attempts to spawn a new floating object when below `maxFloatingObjects`. |

### 4.2 Per-Blueprint Pool Entry Settings
| Field Key | UI Label | Type / Range | Gameplay Impact |
| :--- | :--- | :--- | :--- |
| `blueprintId` | Blueprint | Env Blueprint Selector | The environmental object blueprint (asteroid, nebula, rift, etc.) eligible to drift across this map. |
| `spawnWeight` | Wt | Integer (`1–500`) | Relative weighted chance this blueprint is chosen when the map spawns a new floater. |
| `maxConcurrent` | Max | Integer (`1–20`) | Cap on how many simultaneous copies of this specific blueprint can exist on the map at once. |
| `scaleOverride` | Scale | Float (`0.20–3.00` or blank) | Overrides the blueprint's default physical size/collision scale for this map. Leave blank (`auto`) to use the blueprint default. |
| `speedMin` | SpdMin | Float (`0–20` or blank) | Overrides the minimum drift velocity for spawned instances. Leave blank (`auto`) for blueprint default. |
| `speedMax` | SpdMax | Float (`0–20` or blank) | Overrides the maximum drift velocity for spawned instances. Leave blank (`auto`) for blueprint default. |
| `minWraps` / `maxWraps` | Wraps (`min` – `max`) | Integer (`0–20` or blank) | Minimum and maximum number of times a drifting object wraps across arena edges before despawning. |
| `isEnabled` | On | Boolean | Temporarily enables or disables this blueprint in the map's spawn pool without deleting its tuning row. |

---

## Tab 5: Lore & AI Commanders (`SpacePiratesArenaLoreAIEditor`)

### 5.1 AI Commander Identity & Lore
| Field Key | UI Label | Type / Range | Gameplay Impact |
| :--- | :--- | :--- | :--- |
| `isEnabled` | Enabled | Boolean | Determines whether this AI commander appears as a selectable bot opponent in Arena lobbies. |
| `name` | Commander Name | Text | In-game display name of the AI naval commander. |
| `callsign` | Callsign | Text | Tactical callsign shown alongside the commander's profile and comms identity. |
| `navyId` | Navy | Navy Selector | Assigns the commander to a canon Navy, inheriting its accent color and faction identity. |
| `rankId` | Naval Rank | Rank Selector | Assigns the commander's rank title and abbreviation prefix (e.g., `Adm.`). |
| `bio` | Lore Bio / Tactical Notes | Text | Short flavor biography or doctrine summary shown in character selection cards. |

### 5.2 AI Strategic Deploy Profile (`deployProfile`)
Controls the AI commander's macro economy and squad-deployment brain.

| Field Key | UI Label | Type / Range | Gameplay Impact |
| :--- | :--- | :--- | :--- |
| `deployTempo` | Deploy Tempo | `adaptive` \| `swarm_stream` \| `wave_hoarder` | Governs spending cadence: `adaptive` reacts dynamically, `swarm_stream` spends continuously as soon as squads are affordable, and `wave_hoarder` saves up to `waveTargetDollars` before burst-deploying. |
| `openingDoctrine` | Opening Style | `balanced` \| `eco_boom` \| `early_raider` | Shapes early-game priorities during the opening window: balanced mix, heavy harvester scaling, or immediate combat pressure. |
| `squadRotation` | Squad Rotation | `situational` \| `sequential` \| `weighted_random` | How the bot chooses its next combat squad: react to battlefield threats, cycle through squads in order, or roll probabilistically using `squadWeights`. |
| `decisionIntervalSec` | Cadence (s) | Float (`0.25–15.00`, step 0.25) | Base seconds between AI macro evaluations (further scaled by ruleset difficulty pace multipliers). |
| `openingWindowSec` | Open Win (s) | Integer (`0–180`, step 5) | Overrides how long this commander stays in its opening phase (`0` falls back to the ruleset's `openingWindowSec`). |
| `minHarvesters` | Min Harv | Integer (`0–8`) | Minimum active harvesters the AI tries to maintain before prioritizing combat spending. |
| `maxHarvesters` | Max Harv | Integer (`0–12`, `≥ minHarvesters`) | Upper cap on active harvesters this AI will field so it does not over-invest in economy. |
| `emergencyReserveDollars` | Reserve ($) | Integer (`≥ 0`, step 25) | Dollar buffer held back from routine combat purchases to guarantee emergency harvester or defense recovery. |
| `waveTargetDollars` | Wave Goal ($) | Integer (`≥ 0`, step 50) | For `wave_hoarder` tempo: war chest target ($) the AI saves before launching a multi-squad burst (`0` = auto). |
| `fleetCapTargetPct` | Fleet Cap (%) | Integer (`25–100`, step 5) | Percentage of `maxActiveUnitsPerSeat` at which the AI stops routine recruitment to bank capital toward victory. |
| `capitalClinchHoldPct` | Clinch Hold (%) | Integer (`0–100`, step 5) | Percentage of `maxResourceMeter` at which this bot stops spending to clinch Capital Victory (`0` = ruleset default, `100` = never hold). |
| `baseDefenseTriggerPct` | Base Def (%) | Integer (`0–100`) | Command Base HP percentage below which the bot overrides its normal queue to deploy `defenseSquadId`. |
| `leaderSuppressionPct` | Leader Supp (%) | Integer (`0–100`) | Rival victory-meter percentage that triggers the bot to focus `raidSquadId` or `siegeSquadId` against the match leader. |
| `economySquadId` | Economy / Harvester Squad | Squad `1–8` or `0` (Auto) | Pins a specific docked squad to deploy when the AI needs more harvesters (`0` auto-picks by unit roles). |
| `defenseSquadId` | Emergency Defense Squad | Squad `1–8` or `0` (Auto) | Pins a specific squad to deploy when the AI's base drops below `baseDefenseTriggerPct`. |
| `raidSquadId` | Leader-Raid Squad | Squad `1–8` or `0` (Auto) | Pins a specific squad for harassing enemy harvesters or suppressing the match leader. |
| `siegeSquadId` | Heavy Push / Siege Squad | Squad `1–8` or `0` (Auto) | Pins a specific heavy assault squad for pushing enemy bases or flagships. |
| `openingSequence` | Opening Build Sequence | Ordered list of up to 6 Squad IDs | Optional scripted build order executed verbatim at match start before reactive mid-game AI logic takes over. |

### 5.3 Flagship Battle · Nav Telemetry Triggers (`flagshipNavConfig`)
Controls autonomous Flagship stance switching in Flagship Battle mode. Evaluated in strict priority order: **EVADE → SUPPORT → ADVANCE → HOLD Guard → Default Stance**.

| Field Key | UI Label | Type / Range | Gameplay Impact |
| :--- | :--- | :--- | :--- |
| `defaultStance` | Default Stance | `hold` \| `advance` \| `support` \| `evade` | Fallback Flagship navigation protocol used when no higher-priority telemetry trigger is active. |
| `evalIntervalSec` | Nav Eval Cadence (s) | Float (`0.25–10.00`, step 0.05) | How often (in seconds) the AI re-evaluates Flagship telemetry. Emergency EVADE can interrupt immediately. |
| `minHoldSec` | Min Hold Cooldown (s) | Float (`0.5–15.0`, step 0.5) | Hysteresis cooldown in seconds a Flagship must remain in a stance before switching (prevents rapid flapping; emergency EVADE bypasses). |
| `holdWhenEnemyInRange` | HOLD When Enemy In Range | Boolean | Locks the Flagship into `HOLD` stance to maximize steady fire whenever an enemy target is already within weapon range. |
| `evadeShieldPct` | Shield ≤ % | Integer (`0–95`) | *(EVADE Trigger)* Switches Flagship into `EVADE` (seek cover / regen) when its shield percentage drops to or below this value (`0` = off). |
| `evadeHullPct` | Hull ≤ % | Integer (`0–95`) | *(EVADE Trigger)* Switches Flagship into `EVADE` when its hull percentage drops to or below this value (`0` = off). |
| `reengageShieldPct` | Re-engage SH ≥ % | Integer (`10–100`) | *(EVADE Exit)* Keeps the Flagship in `EVADE` until shields regenerate back up to at least this percentage. |
| `supportHarvesterUnderFire` | Harvester Under Fire | Boolean | *(SUPPORT Trigger)* Moves Flagship into `SUPPORT` stance to shield/assist friendly harvesters taking enemy fire. |
| `supportMinFriendlyEscorts` | Nearby Escorts < N (0=off) | Integer (`0–10`) | *(SUPPORT Trigger)* Switches to `SUPPORT` when fewer than `N` friendly combat escorts are near the Flagship (`0` = disabled). |
| `advanceFleetPowerRatio` | Fleet Power Ratio ≥ (0=off) | Float (`0.00–3.00`, step 0.05) | *(ADVANCE Trigger)* Pushes Flagship into `ADVANCE` when friendly-to-enemy combat fleet weight ratio meets or exceeds this value (`0` = off). |
| `advanceEnemyFlagshipHullPct` | Enemy Flagship Hull ≤ % (0=off) | Integer (`0–100`) | *(ADVANCE Trigger)* Pushes Flagship aggressively to finish the match when the rival Flagship's hull drops to or below this percentage (`0` = off). |
| `advanceAfterMatchSec` | Match Elapsed ≥ Sec (0=off) | Integer (`0–600`, step 15) | *(ADVANCE Trigger)* Forces an offensive `ADVANCE` push once match duration reaches this many seconds (`0` = off). |

### 5.4 AI Commander Fleet Docking Bays (Battalions I & II · Squads 1–8)
| Field Key | UI Label | Type / Range | Gameplay Impact |
| :--- | :--- | :--- | :--- |
| `squads[].name` | Squad Name | Text (max 32 chars) | Custom label for each of the commander's 8 squad bays. |
| `squads[].formation` | Formation | `wedge` \| `line` \| `flank` \| `guard` \| `column` \| `diamond` \| `echelon_left` \| `echelon_right` \| `phalanx` \| `crescent` | Geometric flight formation wingmen maintain relative to the squad leader (`wedge` spearhead, `line` broadside, `flank` spread, `guard` ring, `column` single-file, `diamond` 4-point perimeter, `echelon_left`/`echelon_right` oblique stair-step, `phalanx` double-rank shield wall, `crescent` concave forward arc). |
| `squads[].doctrine` | Doctrine | `resource_hunter` \| `cargo_hunter` \| `harvesting_loop` \| `flagship` \| `structure_hunter` \| `nearest_threat` \| `harvester_escort` \| `healing_loop` | Map-destination-driven doctrine paired with optional `doctrineTargetRef` (resource key, `ally`/`enemy`, map object class, harvester blueprint, or dock `"1"`–`"8"`). Missing targets fall back to `PrimaryAnchor`. |
| `squadWeights[i]` | WT | Integer (`0–100`, step 5) | Relative selection weight during `weighted_random` rotation. Set `0` to restrict a squad to only `openingSequence` or explicit Role Bindings. |
| `squadCooldownsSec[i]` | CD (s) | Integer (`0–60`) | Optional per-squad cooldown in seconds preventing the AI from spamming the same squad back-to-back. |
| `squads[].units` | Docked Ships (`1–5`) | Unit Class Array | The 1 to 5 ships spawned together when this squad deploys; total cost equals the sum of ship costs × `squadCostMultiplier`. |
| `squads[].leaderSlot` | LDR / SET | Slot Index (`0–4`) | Designates which ship acts as the formation anchor that wingmen leash to (`squadLeashRadius`). |

### 5.5 Canon Lore Hierarchy
| Entity | Field Keys | Gameplay / UI Impact |
| :--- | :--- | :--- |
| **Planets** | `name`, `accentColor`, `description` | Top-level world-building tier; groups Nations and provides UI color theming. |
| **Nations** | `planetId`, `name`, `accentColor`, `description` | Mid-level political factions belonging to a Planet; groups Navies. |
| **Navies** | `nationId`, `name`, `accentColor`, `doctrineSummary` | Military branches assigned to AI Commanders; supplies commander badge color, fleet label, and doctrine flavor text. |
| **Naval Ranks** | `rankOrder`, `title`, `abbreviation` | Hierarchy of officer ranks; `rankOrder` sorts seniority and `abbreviation` prefixes the commander's name in lobbies and battle HUDs. |
