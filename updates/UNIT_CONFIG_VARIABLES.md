# Unit Class Configuration Variables Reference — Space Pirate's Arena

Complete inventory of all unit class configuration variables persisted in PostgreSQL (`public.spa_unit_configs`), loaded into `db.SPACache`, edited in the Admin Units Roster (`SpacePiratesArenaUnitsEditor`), and evaluated by the 60Hz simulation.

**Summary counts:**
- **36** Core `spa_unit_configs` columns (plus the `extended_stats` JSONB container and `updated_at` timestamp)
- **64** `extendedStats` JSONB fields (**34** actively read in the 60Hz simulation; **30** persisted/template-reserved)
- **8** Runtime-only `special.*` Pilot Skill/Perk modifier variables (not persisted on `spa_unit_configs`)

**Sources of truth:**
- Go structs & normalization: `backend/internal/models/spa.go`, `backend/internal/db/spa_db.go` (`NormalizeSPAUnitConfig`)
- Pilot Skill/Perk modifier registry: `backend/internal/models/unit_stat_modifiers.go`
- Frontend types, defaults & editor tabs: `src/services/spa/spaTypes.ts`, `src/components/admin/unitsEditor/unitsEditorUtils.ts`, `src/constants/variableDocs.ts`

---

## 1. Core `spa_unit_configs` Variables (36 Columns)

> **Chassis vs. Brain Split:** `unit_class` governs physical hull stats, vitals, movement, collision, harvesting/repair hardware, and weapons. Live combat AI behavior is governed by **Pilots**, with `defaultBaseLoopSlug` acting as the fallback loop for unpiloted drones.

### 1.1 Identity, Role Flags & AI Compatibility (14 Columns)

| JSON Key | DB Column (`spa_unit_configs`) | Type | Default / Normalization | Pilot Modifiable | Gameplay Impact & Notes |
| :--- | :--- | :--- | :--- | :---: | :--- |
| `unitClass` | `unit_class` | `string` (PK) | Trimmed; required | No | Canonical blueprint slug (e.g., `viper_interceptor`, `mining_barge`, `flagship`, `corner_base`). |
| `displayName` | `display_name` | `string` (≤64) | Falls back to `unitClass` | No | Human-readable ship name shown in Docking Bay, HUD, and Field Manual. |
| `roleTag` | `role_tag` | `string` (≤48) | `"Combat"` | No | Short tactical role badge (e.g., `Harvester`, `Field Support`, `Combat`). |
| `weightClass` | `weight_class` | `int` | `1..10` (falls back to template or `1`) | No | Hull tier (`1W–10W`). Influences sorting, collision/mass feel, AI fleet power ratios, and `first_5w_deployed` telemetry (`>= 5`). |
| `unitSizePx` | `unit_size_px` | `float64` | Clamped `16..320` px; rounded; per-class default or `38 + weightClass*8` (`118` for bases) | No | Authoritative world-pixel diameter. Drives rendered sprite scale and backend collision hitbox radius (`0.48× + pad`). |
| `resourceCost` | `resource_cost` | `int32` | `>= 0` | No | Dollar capital required to deploy one hull (hidden in editor for bases). |
| `isBase` | `is_base` | `bool` | `false` | No | Marks hull as a Command Base or Flagship. Stationary bases (`isBase && unitClass !== 'flagship'`) hide vitals/armor in the editor because hull tracks held capital (`isResourceHealthBase`). |
| `unifiedVitals` | `unified_vitals` | `bool` | `false` | No | Uses a single unified shield & hull pool instead of directional 4-quadrant (Front/Rear/Port/Starboard) pools. |
| `isHarvester` | `is_harvester` | `bool` | `false` | No | Flags economic harvester; enables `cargoCapacity`, `harvestRatePerSec`, mining loops, and harvester AI/telemetry hooks. |
| `isCommandShip` | `is_command_ship` | `bool` | `false` | No | Flags command vessel capable of projecting fleet rally/healing auras and triggering `flagship_hull_critical` telemetry. |
| `isEnabled` | `is_enabled` | `bool` | `true` | No | Controls whether this hull appears in the enabled roster (`SPACache.Units`) for drafting/deploying (hidden for bases). |
| `defaultBaseLoopSlug` | `default_base_loop_slug` | `string` (nullable) | `""` (stored as `NULL`) | No | Unpiloted drone fallback AI base-loop slug when a ship spawns without a pilot brain. |
| `compatibleDoctrines` | `compatible_doctrines` | `string[]` (JSONB) | `[]` (bases), `["harvesting_loop"]` (harvesters), healer set if `healRatePerSec > 0`, else combat set | No | Whitelist of valid squad doctrines: `resource_hunter`, `cargo_hunter`, `harvesting_loop`, `flagship`, `base`, `structure_hunter`, `nearest_threat`, `harvester_escort`, `healing_loop`. |
| `aiBehavior` | `ai_behavior` | `string` | `"base_point_defense"` (base), `"harvester_gather_return"` (harvester), else `"skirmish_seek"` | No | Legacy/persisted autonomous behavior hint (retained in DB/cache; modern combat AI is pilot-driven). |

### 1.2 Vitals, Regeneration & Support Healing (6 Columns)

| JSON Key | DB Column (`spa_unit_configs`) | Type | Default / Normalization | Pilot Modifiable | Gameplay Impact & Notes |
| :--- | :--- | :--- | :--- | :---: | :--- |
| `shieldBase` | `shield_base` | `float64` | `>= 0` | Yes (`percent`) | Maximum starting shield HP (absorbs incoming damage before hull, subject to `shieldPenetrationFactor`). |
| `hullBase` | `hull_base` | `float64` | `> 0` (falls back to template or `100.0`) | Yes (`percent`) | Maximum structural hull HP. Reaching `0` destroys the unit (or eliminates the seat for a Command Base). |
| `shieldRegenRate` | `shield_regen_rate` | `float64` | `>= 0` | Yes (`flat`) | Passive per-unit shield regeneration in HP/sec once out of combat for `shieldRegenDelaySec` (`0` disables self-regen). |
| `shieldRegenDelaySec` | `shield_regen_delay_sec` | `float64` | `>= 0` | Yes (`percent`, lower is better) | Seconds without taking damage before `shieldRegenRate` begins recharging shields. |
| `healRatePerSec` | `heal_rate_per_sec` | `float64` | `>= 0` | Yes (`percent`) | HP/sec restored: drives active hull+shield repair beam for `aegis_repair` (never heals Flagships/Bases) and aura healing for Flagships/Command Ships within `rallyAuraRadius` (`0` falls back to legacy shield rally aura). |
| `maxHealSupply` | `max_heal_supply` | `float64` | `< 0` → `-1` (unlimited); `0` = none; `> 0` = finite cap | Yes (`percent`) | Total healing HP pool before resupply/depletion (`-1` = unlimited; finite `aegis_repair` returns to base to refill). |

### 1.3 Weapons, Ballistics & Cryo AoE (11 Columns)

| JSON Key | DB Column (`spa_unit_configs`) | Type | Default / Normalization | Pilot Modifiable | Gameplay Impact & Notes |
| :--- | :--- | :--- | :--- | :---: | :--- |
| `canFire` | `can_fire` | `bool` | `true` (combat), `false` (harvesters) | Yes (`bool`) | Enables/disables weapon firing. Disabling sets `projType` to `"none"` in the editor. |
| `projType` | `proj_type` | `string` (enum) | `"laser"` if `canFire`, else `"none"` | Yes (`enum`) | Weapon projectile archetype: `laser`, `rotary`, `ion`, `railgun`, `torpedo`, `cryo`, `none`. |
| `damagePerShot` | `damage_per_shot` | `float64` | `>= 0` | Yes (`percent`) | Base damage dealt per projectile hit. |
| `maxCooldown` | `max_cooldown` | `int` | `>= 1` (fallback `15`) | Yes (`percent`, lower is better) | Reload interval in simulation ticks (`60 ticks = 1s`). Burst DPS = `(damagePerShot * 60) / maxCooldown`. |
| `projectileSpeed` | `projectile_speed` | `float64` | `18.0` if `canFire && <= 0` | Yes (`percent`) | Projectile flight speed in world px/tick. |
| `projectileRange` | `projectile_range` | `float64` | `420.0` if `canFire && <= 0` | Yes (`percent`) | Outer projectile travel & firing range in pixels. |
| `optimalRange` | `optimal_range` | `float64` | `round(projectileRange * 0.7)` if `canFire && <= 0` | Yes (`percent`) | Preferred combat engagement / kiting distance in pixels. |
| `maxAmmo` | `max_ammo` | `int` | `0` → `-1` (unlimited); `> 0` = finite rounds | Yes (`flat`) | Total ammunition capacity (`-1` = infinite). |
| `cryoRadius` | `cryo_radius` | `float64` | `>= 0` (Cryo weapons only) | Yes (`percent`) | Blast/cloud radius in pixels of spawned Cryo slowing clouds. |
| `cryoDurationSeconds` | `cryo_duration_seconds` | `float64` | `>= 0` (Cryo weapons only) | Yes (`percent`) | Lifetime in seconds of spawned Cryo clouds. |
| `cryoSlowFactor` | `cryo_slow_factor` | `float64` | `0.10–0.95` (Cryo weapons only) | Yes (`flat`) | Speed reduction factor inside Cryo clouds (clamped by ruleset `cryoMinSpeedFloor`). |

### 1.4 Flight & Handling (2 Columns)

| JSON Key | DB Column (`spa_unit_configs`) | Type | Default / Normalization | Pilot Modifiable | Gameplay Impact & Notes |
| :--- | :--- | :--- | :--- | :---: | :--- |
| `speed` | `speed` | `float64` | `>= 0`; non-base `0` falls back to template (`clamp(tmpl*1.8, 0.8..4.5)`) or `2.0` | Yes (`percent`) | Maximum forward thrust speed in world px/tick (hidden for stationary bases). |
| `turnRate` | `turn_rate` | `float64` | Fallback `0.1`; if `> 0.8`, auto-divided by `60.0` | Yes (`percent`) | Angular turning rate in radians/tick (legacy rad/s values `> 0.8` auto-convert on load/save). |

### 1.5 Logistics & Support Aura (3 Columns)

| JSON Key | DB Column (`spa_unit_configs`) | Type | Default / Normalization | Pilot Modifiable | Gameplay Impact & Notes |
| :--- | :--- | :--- | :--- | :---: | :--- |
| `cargoCapacity` | `cargo_capacity` | `int32` | `100` if `isHarvester && <= 0` | Yes (`percent`) | *(Harvesters only)* Max cargo/dollar capacity carried before returning to base to offload. |
| `harvestRatePerSec` | `harvest_rate_per_sec` | `int32` | `10` if `isHarvester && <= 0` | Yes (`percent`) | *(Harvesters only)* Resource extraction rate per second at an active matching node. |
| `rallyAuraRadius` | `rally_aura_radius` | `float64` | `>= 0` (editor `0–600`) | Yes (`percent`) | Support radius in pixels: Repair Beam range for `aegis_repair`, or Rally/Healing Aura radius for Command Ships and Bases. |

---

## 2. Extended Stats (`extended_stats` JSONB — 64 Fields)

Persisted in `spa_unit_configs.extended_stats` (`SPAUnitExtendedStats`). All keys below live under `extendedStats.<key>` in JSON and `ext.<key>` in Pilot Skill/Perk modifiers.

**Status legend:**
- **Live (60Hz Sim):** Actively read by `spa_room.go`, `spa_ai.go`, or `spa_env_physics.go` during match ticks.
- **Persisted / Reserved:** Stored in PostgreSQL, validated/clamped, and editable in the Admin Units Roster, but not currently consumed directly in the 60Hz tick loop.

### 2.1 Armor & Quadrant Vitals (10 Fields)

| Key (`extendedStats.*`) | Type | Default | Clamp / Range | 60Hz Sim | Pilot Modifiable | Gameplay Impact |
| :--- | :--- | :--- | :--- | :---: | :---: | :--- |
| `armorMitigation` | `float64` | `0` | `0.00–0.95` | **Live** | Yes (`flat`) | Fractional hull damage reduction (e.g., `0.25` = 25% hull DR). |
| `armorHardnessRating` | `float64` | `0` | `>= 0` | **Live** | Yes (`flat`) | Flat armor hardness tier resisting low-penetration fire. |
| `ablativePlatingDurability` | `float64` | `0` | `>= 0` | **Live** | Yes (`flat`, **Perk only**) | Sacrificial outer armor pool absorbed before core hull takes damage. |
| `rearHullBoostScalingEnabled` | `bool` | `false` | Boolean | **Live** | Yes (`bool`) | Scales engine boost output proportionally with remaining rear hull integrity. |
| `quadrantShieldingEnabled` | `bool` | `false` | Boolean | Reserved | No | Enables directional quadrant shield facing rules. |
| `quadrantShieldPoolsEnabled` | `bool` | `false` | Boolean | Reserved | No | Splits shields into independent Front/Rear/Port/Starboard pools. |
| `quadrantHullPoolsEnabled` | `bool` | `false` | Boolean | Reserved | No | Splits hull integrity into independent directional quadrant pools. |
| `directionalShieldArc` | `float64` | `0` | `0–360`° | Reserved | No | Angular arc in degrees covered by directional shield emitters. |
| `asymmetricVulnerabilityEnabled` | `bool` | `false` | Boolean | Reserved | No | Enables asymmetric directional damage multipliers across hull arcs. |
| `subsystemVulnerabilityMask` | `object` | `{}` | JSON Object | Reserved | No | Maps hull quadrants/subsystems to vulnerability or failure hooks. |

### 2.2 Flight & Propulsion Physics (9 Fields)

| Key (`extendedStats.*`) | Type | Default | Clamp / Range | 60Hz Sim | Pilot Modifiable | Gameplay Impact |
| :--- | :--- | :--- | :--- | :---: | :---: | :--- |
| `strafingSpeed` | `float64` | `1.0` | `>= 0` | **Live** | Yes (`percent`) | Lateral strafing velocity multiplier during orbiting and evasion. |
| `lateralThrustPower` | `float64` | `1.0` | `>= 0` | **Live** | Yes (`percent`) | RCS lateral thruster output for sideways acceleration. |
| `reverseThrustPower` | `float64` | `1.0` | `>= 0` | **Live** | Yes (`percent`) | Retrograde thruster multiplier when backing off while facing a target. |
| `driftCoefficient` | `float64` | `0` | `0.00–1.00` | **Live** | Yes (`flat`) | Momentum preservation in turns (`0` = tight grip, higher = heavier drift). |
| `accelerationCurve` | `float64` | `1.0` | `>= 0` | **Live** | Yes (`percent`) | Thrust ramp-up multiplier controlling acceleration to top speed. |
| `brakingThrustPower` | `float64` | `2.0` | `>= 0` | **Live** | Yes (`percent`) | Deceleration thruster power when braking or holding station. |
| `inertialDamping` | `float64` | `1.0` | `>= 0` | **Live** | Yes (`percent`) | Velocity damping factor counteracting unpowered drift and knockback. |
| `aftQuadrantPropulsionPenalty` | `bool` | `false` | Boolean | **Live** | Yes (`bool`) | Penalizes thrust output when rear/aft hull ratio drops below `60%`. |
| `angularVelocity` | `float64` | `30.0` | `>= 0` | Reserved | No | Peak rotational angular velocity rating (active turn physics uses core `turnRate`). |

### 2.3 Weapons, Ballistics, Thermal & Power (17 Fields)

| Key (`extendedStats.*`) | Type | Default | Clamp / Range | 60Hz Sim | Pilot Modifiable | Gameplay Impact |
| :--- | :--- | :--- | :--- | :---: | :---: | :--- |
| `maxRange` | `float64` | `600.0` | `>= 0` | **Live** | Yes (`percent`) | Absolute ballistic range cap in pixels (clamps `projectileRange` when smaller). |
| `engagementRangeCap` | `float64` | `600.0` | `>= 0` | **Live** | Yes (`percent`) | Hard maximum distance in pixels at which AI initiates weapon fire. |
| `initialOrdnanceCapacity` | `int` | `-1` | `>= -1` | **Live** | No | Starting ordnance magazine load at deployment (`-1` = unlimited; overrides when `> 0`). |
| `weaponDispersionBloom` | `float64` | `0` | `>= 0` | **Live** | Yes (`percent`, lower is better) | Angular shot spread/dispersion bloom under rapid fire (`clamp(val*0.05, 0..0.35)` rad). |
| `projectileTrackingCapability` | `float64` | `0` | `>= 0` | **Live** | Yes (`flat`) | Homing/guidance turn authority for fired projectiles (`clamp(val*0.03, 0..0.12)`). |
| `shieldPenetrationFactor` | `float64` | `0` | `0.00–1.00` | **Live** | Yes (`flat`) | Fraction of projectile damage that bypasses enemy shields directly onto hull. |
| `frontQuadrantWeaponInterlock` | `bool` | `false` | Boolean | **Live** | Yes (`bool`) | Disables main weapons when front quadrant hull is compromised. |
| `sustainedFireLimitSeconds` | `float64` | `0` | `>= 0` | **Live** | Yes (`percent`) | Continuous firing duration in seconds before weapon overheat (`0` = no overheat). |
| `barrelCoolingDurationSeconds` | `float64` | `0` | `>= 0` | **Live** | Yes (`percent`, lower is better) | Forced cooling lockout duration in seconds after hitting `sustainedFireLimitSeconds`. |
| `turretTraverseSpeed` | `float64` | `15.0` | `>= 0` | Reserved | No | Turret slewing speed for weapon mounts. |
| `burstSalvoCooldown` | `float64` | `0` | `>= 0` | Reserved | No | Cooldown interval between multi-shot burst salvos. |
| `beamRaycastDuration` | `float64` | `0` | `>= 0` | Reserved | No | Active emission duration (seconds) for continuous raycast beam weapons. |
| `maxThermalCapacity` | `float64` | `100.0` | `>= 0` | Reserved | No | Maximum heat sink capacity before thermal throttling. |
| `thermalDissipationRate` | `float64` | `10.0` | `>= 0` | Reserved | No | Heat dissipated per second by the radiator array. |
| `powerGridAllocationWeight` | `float64` | `1.0` | `>= 0` | Reserved | No | Reactor power-grid allocation weight across subsystems. |
| `weaponPayloadType` | `string` | `"kinetic_laser"` | Enum (15 values; see below) | Reserved | No | Hardware payload archetype metadata (`SPA_WEAPON_PAYLOAD_TYPES`). |
| `payloadConfig` | `object` | `{}` | JSON Object | Reserved | No | Structured payload tuning parameters (multipliers, burst counts, tether ranges). |

**Valid `weaponPayloadType` values (`SPA_WEAPON_PAYLOAD_TYPES`):**
`none`, `kinetic_laser`, `kinetic_rotary`, `ion_pulse`, `railgun_slug`, `torpedo_explosive`, `cryo_flak_shell`, `graviton_mine`, `heavy_artillery`, `beam_raycast`, `sabotage_pulse`, `repair_nanite_beam`, `umbrella_shield_emitter`, `extraction_beam`, `resupply_tether`.

### 2.4 Sensors, Radar, Stealth & AI Control (14 Fields)

| Key (`extendedStats.*`) | Type | Default | Clamp / Range | 60Hz Sim | Pilot Modifiable | Gameplay Impact |
| :--- | :--- | :--- | :--- | :---: | :---: | :--- |
| `visionRange` | `int` | `600` | `>= 0` | **Live** | Yes (`percent`) | Visual line-of-sight detection radius in pixels (used against `radarImmunityActive` targets). |
| `sensorRange` | `float64` | `500.0` | `>= 0` | **Live** | Yes (`percent`) | Active radar/sensor sweep radius in pixels. |
| `aggroRange` | `float64` | `600.0` | `>= 0` | **Live** | Yes (`percent`) | Radius within which AI prioritizes engaging nearby hostiles. |
| `aggroThreatWeight` | `float64` | `1.0` | `>= 0` | **Live** | Yes (`percent`) | Target priority multiplier assigned by enemy targeting AI (`(weight - 1.0) * 180` score bias). |
| `retreatMoraleThreshold` | `float64` | `0` | `0.00–1.00` | **Live** | Yes (`flat`) | Vitals ratio below which AI attempts to disengage and retreat. |
| `squadCohesionLeashRange` | `float64` | `500.0` | `>= 0` | **Live** | Yes (`percent`) | Per-unit max tether distance from squad leader (tightens global leash when smaller). |
| `radarCrossSection` | `float64` | `1.0` | `>= 0` | **Live** | Yes (`percent`, lower is better) | Radar signature multiplier; lower values reduce enemy detection distance. |
| `sensorResolutionTier` | `int` | `1` | `>= 0` (editor `0–5`) | **Live** | Yes (`flat`) | Sensor fidelity tier (`+12%` detection bonus per tier above `1`). |
| `radarImmunityActive` | `bool` | `false` | Boolean | **Live** | Yes (`bool`) | Immune to long-range radar; enemies must detect via `visionRange`. |
| `shieldGatedStealthThreshold` | `float64` | `0` | `0.00–1.00` | **Live** | Yes (`flat`) | Minimum average shield ratio required to engage/maintain active stealth (`0` = disabled). |
| `decloakOnActionFlag` | `bool` | `true` | Boolean | **Live** | Yes (`bool`) | Breaks active stealth when firing weapons or taking combat action. |
| `stealthRecoveryDelaySeconds` | `float64` | `5.0` | `>= 0` | **Live** | Yes (`percent`, lower is better) | Seconds after decloaking or taking damage before stealth can re-engage. |
| `jammingSusceptibility` | `float64` | `0` | `0.00–1.00` | Reserved | No | Sensitivity to electronic warfare / jammer disruption. |
| `targetLockTime` | `float64` | `0` | `>= 0` | Reserved | No | Seconds required to establish fire-control target lock. |

### 2.5 Logistics, Bays & Special Systems (14 Fields)

| Key (`extendedStats.*`) | Type | Default | Clamp / Range | 60Hz Sim | Pilot Modifiable | Gameplay Impact |
| :--- | :--- | :--- | :--- | :---: | :---: | :--- |
| `isStationaryAfterDeployment` | `bool` | `false` | Boolean | **Live** | Yes (`bool`) | Locks hull position once deployed (immovable turret/emplacement; overridden `false` for mobile flagships). |
| `resourceHarvestingType` | `int` | `0` | `>= 0` | Reserved | No | Numeric resource class affinity code inherited from legacy `unit_templates`. |
| `requiresReconTelemetry` | `bool` | `false` | Boolean | Reserved | No | Marks whether long-range targeting/harvesting requires allied recon telemetry. |
| `requiresAnchorDrone` | `bool` | `false` | Boolean | Reserved | No | Marks whether deployment/systems require an active anchor drone. |
| `requiresReconAnchor` | `bool` | `false` | Boolean | Reserved | No | Marks whether warp/precision systems require a forward recon anchor. |
| `isStationaryLandmarkBound` | `bool` | `false` | Boolean | Reserved | No | Binds stationary emplacement placement to celestial landmarks. |
| `salvageableUponDestruction` | `bool` | `true` | Boolean | Reserved | No | Marks whether hull leaves salvageable wreckage upon destruction. |
| `portDockingBayStatus` | `bool` | `true` | Boolean | Reserved | No | Operational status of the port-side docking/resupply bay. |
| `starboardDeploymentBayStatus` | `bool` | `true` | Boolean | Reserved | No | Operational status of the starboard-side launch/deployment bay. |
| `gravitonVortexDuration` | `float64` | `0` | `>= 0` | Reserved | No | Duration in seconds of deployed graviton vortex mines/anomalies. |
| `warpCanisterCapacity` | `int` | `0` | `>= 0` | Reserved | No | Number of warp jump charges/canisters carried. |
| `emergencyWarpEvacuationTarget` | `bool` | `false` | Boolean | Reserved | No | Marks hull as eligible for emergency warp evacuation. |
| `repairResourceRequirementMask` | `object` | `{}` | JSON Object | Reserved | No | Structured repair resource cost definitions for upkeep/logistics. |
| `wreckageProfile` | `object` | `{}` | JSON Object | Reserved | No | Structured wreckage yield and volatile blast parameters on destruction. |

---

## 3. Runtime-Only Pilot Modifier Variables (`special.*` — 8 Fields)

These variables are **not** stored on `spa_unit_configs`, but are part of the composable unit variable modifier registry (`backend/internal/models/unit_stat_modifiers.go`) used by Pilot Skills and Perks to extend a unit's runtime stats in combat.

| `varKey` | Label | Type | Default Op | Scope Restriction | Unit / Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `special.damageTakenMult` | Incoming Damage Taken Ratio | `number` | `flat` | Skill & Perk | Ratio delta (lower is better; e.g., `-0.2` = 20% damage reduction, `+0.25` = focus mark). |
| `special.hullRegenAdd` | Hull Regen / Sec | `number` | `flat` | Skill & Perk | Additive passive hull regeneration (`HP/s`). |
| `special.shieldBurstPct` | Instant Shield Restore (% Max) | `number` | `flat` | **Skill only** | Instant shield restore fraction of max shields (`ratio`). |
| `special.hullRepairPct` | Hull Repair (% Max over Duration) | `number` | `flat` | **Skill only** | Hull repair fraction of max hull over skill duration (`ratio`). |
| `special.deployAuxiliary` | Deploy Admiral Auxiliary Wing | `number` | `flat` | **Skill only** | Number of auxiliary ships spawned (`ships`). |
| `special.skillCdrPct` | Skill Cooldown Reduction | `number` | `flat` | **Perk only** | Fractional pilot skill cooldown reduction (`ratio`). |
| `special.auxCapAdd` | Admiral Auxiliary Cap Bonus | `number` | `flat` | **Perk only** | Additional simultaneous auxiliary ships permitted (`ships`). |
| `special.auxHpMult` | Admiral Auxiliary HP Bonus | `number` | `percent` | **Perk only** | Multiplicative HP scaling for spawned admiral auxiliary ships (`ratio`). |
