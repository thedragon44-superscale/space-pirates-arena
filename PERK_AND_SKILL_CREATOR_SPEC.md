# Fleet's Mercy — Pilot Skill & Perk Creator Specification

> **Purpose:** Complete, server-authoritative reference of every field, enum, rule, and live unit stat modifier variable in the **Pilot Skills** and **Pilot Perks** creators. Feed this file to an LLM so it can design valid, balanced, ready-to-import lists of Skills and Perks with zero invalid keys or broken configurations.

---

## 1. Core Echelon & Rank Rules

### Rank Hierarchy (`minRankOrder`)

| `rankOrder` | `rankSlug` | Display Name | Command Scope | Skills Allowed? | Perks Allowed? |
|---:|---|---|---|---|---|
| `1` | `ensign` | Ensign | `self` | Yes (max 4) | `self` / `squad` (`class_affinity`, `personal_passive`, `squad_aura`) |
| `2` | `lieutenant` | Lieutenant | `squad_fallback` | Yes (max 4) | `self` / `squad` (`class_affinity`, `personal_passive`, `squad_aura`) |
| `3` | `commander` | Commander | `squad` | Yes (max 4) | `self` / `squad` (`class_affinity`, `personal_passive`, `squad_aura`) |
| `4` | `captain` | Captain | `battalion` | Yes (max 4) | Above + `battalion` scope & `chain_of_command` category |
| `5` | `admiral` | Admiral | `fleet` | Yes (max 4; can use `command_auxiliaries` if Command Ship eligible) | Above + `fleet` scope, `fleet_perk`, `chain_of_command`, `command_auxiliaries` |
| `6` | `grand_admiral` | Grand Admiral | `flagship` | **No** (player-controlled Flagship cannot equip AI skills) | **`self` scope only** (max **3** Flagship-only passive perks; never AI auras) |

### Non-Negotiable Runtime Laws
1. **Preferred Hull Gate (Skills & Perks):**
   - **Skills** activate **only** when the pilot is flying their `preferredUnitClass`.
   - **Perks** are **always** Preferred-Hull gated (`requiresPreferredClass: true`, locked ON in UI). For aura perks (`squad`, `battalion`, `fleet`), the *emitting* pilot must fly their `preferredUnitClass`.
2. **Drone Immunity:** Unpiloted drones (`pilotId === 0`) **never** receive any Perk bonuses (Fleet, Battalion, Squad Aura, or Chain of Command).
3. **Full Chain of Command (`requiresFullChain`):** True fleet-wide only when the seat has a **living AI Admiral** AND **at least 1 living Battalion Captain** deployed (Grand Admiral / player Flagship does **not** count).
4. **Fleet Perk Link:** Admiral `fleet` / `fleet_perk` bonuses propagate only to deployed friendly squads that have a **living Commander** (plus the Admiral's own squad).
5. **Battalion Perk Exclusion:** Captain `battalion` perks apply to piloted units in the Captain's battalion, **excluding** the Admiral's detached flagship squad and unpiloted drones.
6. **Loadout Caps:** Max **4** skills per AI pilot; max **3** perks on a `grand_admiral` (Flagship-only).
7. **Simulation Rate:** The arena runs at **60 Hz** (`60 ticks = 1 second`).

---

## 2. Skill Creator Schema (`CatalogSkill`)

Skills are **trigger-dependent active abilities** (`effectType` is always normalized to `"unit_modifiers"`).

### Fields & Validation Bounds

| Field (JSON) | UI Label | Type | Required / Bounds | Notes |
|---|---|---|---|---|
| `slug` | Slug | `string` | Required, unique `snake_case` | e.g. `overclock_thrusters` |
| `displayName` | Display Name | `string` | Required | Shown on pilot cards & UI |
| `description` | Description | `string` | Recommended | Short tactical summary for pilot cards |
| `minRankOrder` | Min Rank Order | `integer` | `1..5` (UI max `5`; backend accepts `1..6`, but Rank 6 cannot equip skills) | Minimum pilot rank to equip |
| `triggerType` | Trigger Type | `enum` | Required — one of **19** exact values below | Server-authoritative trigger |
| `scopeType` | Scope Type | `enum` | Required — one of **7** exact values below | Who receives the skill's modifiers |
| `cooldownSec` | Cooldown (sec) | `number` | `>= 0` (UI step `0.5`) | Minimum time between activations (affected by `special.skillCdrPct`) |
| `durationSec` | Duration (sec) | `number` | `>= 0` (UI step `0.5`) | **Must be `> 0`** for stat buffs/debuffs; `0` is valid only for instant effects (`special.shieldBurstPct`, `special.hullRepairPct`, `special.deployAuxiliary`, or instant `maxAmmo`) |
| `radius` | Effect Radius (px) | `number` | `>= 0` (UI step `10`) | Shown in UI only when `scopeType` is `radius_allies`, `radius_enemies`, or `battalion` (also optionally caps `single_target` if `> 0`). Set `0` otherwise. |
| `thresholdPct` | Trigger Threshold (0..1) | `number` | `0.0..1.0` (UI step `0.05`) | Shown in UI only for `on_low_shield`, `on_low_hull`, `on_ally_low_hp` (default `0.35`). Set `0` for all other triggers. |
| `isEnabled` | Enabled In Game | `boolean` | Default `true` | Must be `true` to appear in pilot pickers and simulate |
| `modifiers` | Unit Tuning Variable Modifiers | `UnitStatModifier[]` | **1..16** items, unique `varKey` | Any of the **59** skill-eligible variables (cannot use `perkOnly` keys) |

### All 19 Server-Authoritative Skill Triggers (`triggerType`)

#### Group 1 — Unit / Squad State Triggers (9)
| `triggerType` | Uses `thresholdPct`? | Exact Server Condition |
|---|---|---|
| `on_cooldown` | No | Fires automatically whenever cooldown reaches 0. *(If skill uses `special.deployAuxiliary`, waits until living auxiliaries < effective aux cap on an Admiral Command Ship.)* |
| `on_spawn` | No | Fires once when the unit deploys. |
| `on_low_shield` | **Yes** (`0..1`) | Unit average shield ratio `<= thresholdPct` (requires `shieldBase > 0`). |
| `on_low_hull` | **Yes** (`0..1`) | Unit `min(avgHullRatio, lowestQuadrantHullRatio) <= thresholdPct`. |
| `on_ally_low_hp` | **Yes** (`0..1`) | Any living friendly squadmate `min(avgHullRatio, lowestQuadrantHullRatio) <= thresholdPct`. |
| `on_enemy_in_range` | No | Unit is firing, has a cached target, or a non-stealthed enemy is within `max(projectileRange, sensorRange)` (fallback `360px`). |
| `on_squad_engaged` | No | Unit or any living squadmate is actively firing or has a cached target. |
| `on_kill` | No | Unit scored a kill within the last **15 ticks** (`0.25s`). |
| `on_cargo_full` | No | Harvester unit's `cargoHeld >= cargoCapacity`. |

#### Group 2 — Arena Telemetry Event Triggers (10)
*(All telemetry triggers match within a 15-tick / 0.25s server window and fire at most once per event.)*
| `triggerType` | Uses `thresholdPct`? | Exact Server Condition |
|---|---|---|
| `on_quadrant_shield_broken` | No | Any directional shield quadrant breaks (`> 0` → `0`) on this unit or a living squadmate. |
| `on_base_under_attack` | No | Friendly base takes damage or friendly flagship is lost while base survives. |
| `on_flagship_hull_critical` | No* | Friendly flagship or command ship drops to `<= 35%` hull. *(Standalone fallback checks `thresholdPct` or `0.35`.)* |
| `on_docking_under_fire` | No | Friendly harvester is attacked while offloading or returning near base. |
| `on_harvester_wiped` | No | Friendly harvester is destroyed. |
| `on_cargo_delivered` | No | Friendly normal cargo offload completes at base/flagship. |
| `on_cargo_stolen` | No | Stolen enemy cargo pod is offloaded at friendly base. |
| `on_cargo_dropped` | No | Base raid cargo ejection or harvester cargo spill occurs. |
| `on_first_5w_deployed` | No | First `weightClass >= 5` capital hull deploys in the match. |
| `on_resource_milestone` | No | Friendly seat reaches 75% or 90% of the capital victory threshold. |

### All 7 Skill Scopes (`scopeType`)

| `scopeType` | Uses `radius`? | Targets Affected | Rank Restrictions |
|---|---|---|---|
| `self` | No | Only the casting unit. | Any AI rank (`1..5`) |
| `squad` | No | All living non-base friendly units in the caster's squad. | Any AI rank (`1..5`) |
| `radius_allies` | **Yes** (`px`; `0` = all seat allies) | Living non-base friendly units within `radius` px of caster. | Any AI rank (`1..5`) |
| `radius_enemies` | **Yes** (`px`; `0` defaults to `240px`) | Living non-resource-base hostile units within `radius` px of caster. | Any AI rank (`1..5`) |
| `single_target` | Optional (`> 0` acts as max range) | Caster's current `cachedTargetId` enemy unit (non-resource-base). | Any AI rank (`1..5`) |
| `command_auxiliaries` | No | Living persistent auxiliary ships spawned/owned by this Admiral pilot. | **Requires `canPilotCommandShip`** (Admiral tier) |
| `battalion` | **Yes** (`px`; `0` = whole battalion) | Living non-base friendly units in caster's battalion (within `radius` if `> 0`). | Any AI rank (`1..5`) |

---

## 3. Perk Creator Schema (`CatalogPerk`)

Perks are **always-on passive bonuses** baked onto units at spawn and recomputed cleanly on officer death/succession (`statKey` is always normalized to `"unit_modifiers"`).

### Fields & Validation Bounds

| Field (JSON) | UI Label | Type | Required / Bounds | Notes |
|---|---|---|---|---|
| `slug` | Slug | `string` | Required, unique `snake_case` | e.g. `interceptor_overdrive_chassis` |
| `displayName` | Display Name | `string` | Required | Shown on pilot cards & UI |
| `description` | Description | `string` | Recommended | Short passive summary for pilot cards |
| `perkCategory` | Category | `enum` | Required — one of **5** exact values below | Governs UI grouping & rank eligibility |
| `minRankOrder` | Min Rank Order | `integer` | `1..6` | Minimum pilot rank to equip (`6` = Grand Admiral Flagship-only) |
| `scopeType` | Scope Type | `enum` | Required — one of **5** exact values below | Who receives the passive modifiers |
| `requiresPreferredClass` | Preferred Hull Gate | `boolean` | **Always `true`** (locked in UI) | Emitting/owning pilot must fly `preferredUnitClass` |
| `requiresFullChain` | Requires Fleet Chain of Command | `boolean` | Default `false` | When `true`, perk activates only while seat has living AI Admiral + `>= 1` living Captain |
| `isEnabled` | Enabled In Game | `boolean` | Default `true` | Must be `true` to appear in pickers and simulate |
| `modifiers` | Unit Tuning Variable Modifiers | `UnitStatModifier[]` | **1..16** items, unique `varKey` | Any of the **60** perk-eligible variables (cannot use `skillOnly` keys) |

### All 5 Perk Categories (`perkCategory`)

| `perkCategory` | Intended Use | Rank Eligibility (`isPerkEligibleForRank`) |
|---|---|---|
| `class_affinity` | Hull-specialist passive for a pilot's preferred ship class. | All ranks `>= minRankOrder` (Grand Admiral only if `scopeType: "self"`). |
| `personal_passive` | General individual passive buff (including Grand Admiral Flagship passives). | All ranks `>= minRankOrder` (Grand Admiral only if `scopeType: "self"`). |
| `squad_aura` | Passive aura radiating to piloted squadmates. | AI ranks `>= minRankOrder` (never Grand Admiral if `scopeType != "self"`). |
| `chain_of_command` | Synergy bonus rewarding intact command hierarchy (typically paired with `requiresFullChain: true`). | **Captain (`battalion`) or Admiral (`fleet`) ranks only** (never Ensign/LT/Commander/Grand Admiral). |
| `fleet_perk` | Fleet-wide Admiral passive projected to all Commander-led squads. | **AI Admiral (`fleet`) rank only**. |

### All 5 Perk Scopes (`scopeType`)

| `scopeType` | Targets Affected | Rank Eligibility |
|---|---|---|
| `self` | Only the owning pilot (and Grand Admiral Flagship-only perks, max 3). | Any rank `>= minRankOrder` (only scope Grand Admiral can equip). |
| `squad` | All piloted living members of the emitter's squad (drones immune). | AI ranks `>= minRankOrder`. |
| `battalion` | All piloted living units in the Captain's battalion (excludes Admiral's own squad & drones). | **Captain (`battalion`) rank only**. |
| `fleet` | All deployed friendly squads with a living Commander + Admiral's own squad (drones immune). | **AI Admiral (`fleet`) rank only**. |
| `command_auxiliaries` | Admiral's Command Ship auxiliary cap (`special.auxCapAdd`) and auxiliary HP (`special.auxHpMult`). | **Requires `canPilotCommandShip`** (AI Admiral). |

---

## 4. Composable Unit Stat Modifiers (`UnitStatModifier`)

Both Skills and Perks express their gameplay effects as an array of **1 to 16** `UnitStatModifier` objects with **no duplicate `varKey`** in the same skill/perk.

### Modifier Object Structure

```json
{
  "varKey": "damagePerShot",
  "op": "percent",
  "value": 0.15
}
```
- For **numeric** variables (`valueType: "number"`): set `op` to `"percent"`, `"flat"`, or `"set"`, and provide numeric `value`.
  - **`percent` convention:** Stored in JSON/backend as a **decimal ratio** (`0.15` = `+15%`, `-0.20` = `-20%`), computed as `cur += base * value`. In the Admin UI number box, percent is displayed/typed as `15` or `-20` (auto-divided by 100).
  - **`flat` convention:** Additive delta (`cur += value`). For `unit: "ratio"` fields (like `special.damageTakenMult`, `special.shieldBurstPct`, `special.skillCdrPct`), `0.20` means `+20%` / `20%`.
  - **`set` convention:** Direct numeric override (`cur = value`).
  - **Locked `op` on `special.*`:** In the Admin UI, all `special.*` variables lock their `op` to their `defaultOp` (`flat` for all except `special.auxHpMult`, which is `percent`).
- For **boolean** variables (`valueType: "boolean"`): set `"op": "bool"` and `"boolValue": true | false`.
- For **enum** variables (`valueType: "enum"`): set `"op": "enum"` and `"stringValue": "<valid option>"`.

### Evaluation Order & Clamping
- **Perks** apply in deterministic 5-pass order from immutable `ChassisBase` → `BakedBase`: `percent` → `flat` → `set` → `bool` → `enum`. Multiple percentage bonuses add linearly against base (zero drift).
- **Skills** apply temporarily each tick on top of `BakedBase` in deterministic `SeqID` order and revert cleanly when `durationSec` expires.
- **Clamping:** Most numeric stats clamp to `>= 0`; `hullBase >= 1`; `maxCooldown >= 1` (if base > 0); `ext.armorMitigation` clamps `[0, 0.95]`; ratios (`cryoSlowFactor`, `ext.shieldPenetrationFactor`, `ext.driftCoefficient`, `ext.retreatMoraleThreshold`, `ext.shieldGatedStealthThreshold`) clamp `[0, 1.0]`.

---

## 5. Complete Registry of All 63 Live Tunable Variables

Summary: **63 total** = **59 eligible for Skills** (all except 4 `perkOnly`) | **60 eligible for Perks** (all except 3 `skillOnly`).

### 5.1 Vitals & Armor (`vitals` — 10 variables)

| `varKey` | Label | Type | Default Op | Unit / Clamp | Polarity | Availability | Class Scope & Gameplay Impact |
|---|---|---|---|---|---|---|---|
| `shieldBase` | Max Shields | `number` | `percent` | `HP` (`>= 0`) | Higher = Buff | Both | Max shield capacity per quadrant (or unified shield pool). |
| `hullBase` | Max Hull | `number` | `percent` | `HP` (`>= 1`) | Higher = Buff | Both | Max structural hull HP per quadrant (or unified hull pool). |
| `shieldRegenRate` | Shield Regen Rate | `number` | `flat` | `HP/s` (`>= 0`) | Higher = Buff | Both | Shield HP regenerated per second. **Skill bonus:** positive `shieldRegenRate` buffs from active Skills automatically bypass `shieldRegenDelaySec` while active (regenerating shields mid-combat). |
| `shieldRegenDelaySec` | Shield Regen Delay | `number` | `percent` | `sec` (`>= 0`) | **Lower = Buff** | Both | Out-of-combat wait time before shield regen begins. Use negative values (e.g. `-0.25`) to buff. |
| `healRatePerSec` | Repair Output / Sec | `number` | `percent` | `HP/s` (`>= 0`) | Higher = Buff | Both | **Repair / Command Ships:** HP/s restored by Aegis repair beam or Flagship/Command Ship healing aura. |
| `maxHealSupply` | Max Repair Supply | `number` | `percent` | `HP` (`>= 0`) | Higher = Buff | Both | **Repair / Command Ships:** Finite healing pool capacity before resupply (only applies when unit has finite supply `> 0`). |
| `ext.armorMitigation` | Armor Mitigation | `number` | `flat` | `0..0.95` | Higher = Buff | Both | Fractional hull damage reduction (e.g. `+0.15` reduces incoming hull damage by 15 percentage points; max `0.95`). |
| `ext.armorHardnessRating` | Armor Hardness Rating | `number` | `flat` | `pts` (`>= 0`) | Higher = Buff | Both | Structural hardness resisting low-penetration kinetic fire. |
| `ext.ablativePlatingDurability` | Ablative Plating Durability | `number` | `flat` | `HP` (`>= 0`) | Higher = Buff | **Perk Only** | Sacrificial outer armor pool absorbed before core hull takes damage (initialized at spawn). |
| `ext.rearHullBoostScalingEnabled` | Rear Hull Boost Scaling | `boolean` | `bool` | `true/false` | Neutral | Both | Scales engine boost output proportionally with remaining rear hull integrity. |

### 5.2 Weapons & Thermal (`weapons` — 19 variables)

| `varKey` | Label | Type | Default Op | Unit / Clamp | Polarity | Availability | Class Scope & Gameplay Impact |
|---|---|---|---|---|---|---|---|
| `projType` | Projectile Type | `enum` | `enum` | `laser \| rotary \| ion \| railgun \| torpedo \| cryo \| none` | Neutral | Both | **Armed ships:** Overrides weapon projectile archetype. |
| `damagePerShot` | Damage Per Shot | `number` | `percent` | `dmg` (`>= 0`) | Higher = Buff | Both | **Armed ships:** Base damage per projectile hit. |
| `maxCooldown` | Weapon Cooldown (Ticks) | `number` | `percent` | `ticks` (`>= 1`) | **Lower = Buff** | Both | **Armed ships:** Reload ticks between shots (60 ticks = 1s). Negative percent increases fire rate (e.g. `-0.20` = 25% faster RoF). |
| `projectileSpeed` | Projectile Speed | `number` | `percent` | `px/t` (`>= 0`) | Higher = Buff | Both | **Armed ships:** Projectile travel velocity (harder to dodge). |
| `projectileRange` | Projectile Range | `number` | `percent` | `px` (`>= 0`) | Higher = Buff | Both | **Armed ships:** Max projectile travel distance and outer firing range. |
| `optimalRange` | Optimal Range | `number` | `percent` | `px` (`>= 0`) | Higher = Buff | Both | **Armed ships:** Preferred AI kiting/orbiting standoff distance. |
| `maxAmmo` | Max Ammo (`-1` = Infinite) | `number` | `flat` | `rds` (`>= 0` on finite) | Higher = Buff | Both* | **Finite-ammo ships only** (ignored if `ammoRemaining < 0`). **Skill quirk:** only applies on **instant** skills (`durationSec === 0`), never per-tick on duration skills. |
| `cryoRadius` | Cryo Cloud Radius | `number` | `percent` | `px` (`>= 0`) | Higher = Buff | Both | **Cryo weapons only:** Radius of the slowing/damaging Cryo AoE cloud. |
| `cryoDurationSeconds` | Cryo Cloud Duration | `number` | `percent` | `sec` (`>= 0`) | Higher = Buff | Both | **Cryo weapons only:** How long Cryo clouds linger in space. |
| `cryoSlowFactor` | Cryo Slow Factor | `number` | `flat` | `0..1` | Higher = Buff | Both | **Cryo weapons only:** Speed slow strength applied inside Cryo clouds (clamped by ruleset `cryoMinSpeedFloor`). |
| `canFire` | Weapons Enabled | `boolean` | `bool` | `true/false` | Neutral | Both | Enables or disables firing (`false` acts as a weapon silence/EMP disarm when used on enemy-scoped skills). |
| `ext.shieldPenetrationFactor` | Shield Penetration | `number` | `flat` | `0..1` | Higher = Buff | Both | **Armed ships:** Fraction of damage that pierces shields directly onto hull. |
| `ext.maxRange` | Max Firing Range | `number` | `percent` | `px` (`>= 0`) | Higher = Buff | Both | **Armed ships:** Extended ballistic maximum range envelope. |
| `ext.engagementRangeCap` | Engagement Range Cap | `number` | `percent` | `px` (`>= 0`) | Higher = Buff | Both | **Armed ships:** Hard max distance at which AI initiates weapon fire. |
| `ext.weaponDispersionBloom` | Weapon Dispersion Bloom | `number` | `percent` | `deg` (`>= 0`) | **Lower = Buff** | Both | **Armed ships:** Angular shot spread under rapid fire. Negative value tightens accuracy; positive value disrupts enemy aim. |
| `ext.projectileTrackingCapability` | Projectile Tracking | `number` | `flat` | `pts` (`>= 0`) | Higher = Buff | Both | **Armed ships:** Homing/guidance authority of projectiles against agile targets. |
| `ext.sustainedFireLimitSeconds` | Sustained Fire Limit | `number` | `percent` | `sec` (`>= 0`) | Higher = Buff | Both | **Armed ships:** Continuous firing time before barrels overheat. |
| `ext.barrelCoolingDurationSeconds` | Barrel Cooling Duration | `number` | `percent` | `sec` (`>= 0`) | **Lower = Buff** | Both | **Armed ships:** Forced overheat recovery time. Negative value cools faster. |
| `ext.frontQuadrantWeaponInterlock` | Front Quadrant Weapon Interlock | `boolean` | `bool` | `true/false` | Neutral | Both | **Armed ships:** When `true`, locks main weapons offline if front hull quadrant is compromised (`false` removes penalty). |

### 5.3 Flight & Handling (`flight` — 10 variables)

| `varKey` | Label | Type | Default Op | Unit / Clamp | Polarity | Availability | Class Scope & Gameplay Impact |
|---|---|---|---|---|---|---|---|
| `speed` | Max Speed | `number` | `percent` | `px/t` (`>= 0`) | Higher = Buff | Both | **Mobile ships:** Max forward thrust speed (negative value slows enemies). |
| `turnRate` | Turn Rate | `number` | `percent` | `rad/t` (`>= 0`) | Higher = Buff | Both | Angular turning agility for pivoting and target tracking. |
| `ext.strafingSpeed` | Strafing Speed | `number` | `percent` | `mult` (`>= 0`) | Higher = Buff | Both | Lateral strafing speed during combat orbiting/evasion. |
| `ext.accelerationCurve` | Acceleration Curve | `number` | `percent` | `mult` (`>= 0`) | Higher = Buff | Both | Thrust ramp-up rate to reach top speed. |
| `ext.lateralThrustPower` | Lateral Thrust Power | `number` | `percent` | `mult` (`>= 0`) | Higher = Buff | Both | Sideways RCS thruster acceleration. |
| `ext.reverseThrustPower` | Reverse Thrust Power | `number` | `percent` | `mult` (`>= 0`) | Higher = Buff | Both | Retrograde thruster output while backing off with bow on target. |
| `ext.brakingThrustPower` | Braking Thrust Power | `number` | `percent` | `mult` (`>= 0`) | Higher = Buff | Both | Deceleration thruster power for halting or holding station. |
| `ext.driftCoefficient` | Drift Coefficient | `number` | `flat` | `0..1` | Neutral* | Both | Momentum preservation during turns (`0` = tight grip, higher = heavier slide/drift). |
| `ext.inertialDamping` | Inertial Damping | `number` | `percent` | `mult` (`>= 0`) | Higher = Buff | Both | Counteracts unpowered drift and environmental knockback. |
| `ext.aftQuadrantPropulsionPenalty` | Aft Quadrant Propulsion Penalty | `boolean` | `bool` | `true/false` | Neutral | Both | When `true`, damaged rear hull penalizes thrust (`false` grants immunity to rear-engine degradation). |

### 5.4 Sensors & Stealth (`sensors` — 12 variables)

| `varKey` | Label | Type | Default Op | Unit / Clamp | Polarity | Availability | Class Scope & Gameplay Impact |
|---|---|---|---|---|---|---|---|
| `ext.visionRange` | Vision Range | `number` | `percent` | `px` (`int >= 0`) | Higher = Buff | Both | Visual line-of-sight detection radius. |
| `ext.sensorRange` | Sensor Range | `number` | `percent` | `px` (`>= 0`) | Higher = Buff | Both | Active long-range radar/sensor sweep radius. |
| `ext.aggroRange` | Aggro Range | `number` | `percent` | `px` (`>= 0`) | Higher = Buff | Both | Distance at which autonomous AI breaks patrol to engage hostiles. |
| `ext.squadCohesionLeashRange` | Squad Cohesion Leash | `number` | `percent` | `px` (`>= 0`) | Higher = Buff | Both | Max distance wingmen may stray from squad leader before snapping back. |
| `ext.aggroThreatWeight` | Aggro Threat Weight | `number` | `percent` | `wt` (`>= 0`) | Higher = Taunt | Both | Target priority weight enemies assign to this unit (high = taunt/tank; negative = low-profile/de-aggro). |
| `ext.retreatMoraleThreshold` | Retreat Morale Threshold | `number` | `flat` | `0..1` | Contextual | Both | Vitals ratio below which AI tries to disengage (lower = fights longer; higher = retreats earlier). |
| `ext.radarCrossSection` | Radar Cross Section | `number` | `percent` | `mult` (`>= 0`) | **Lower = Buff** | Both | Radar signature size multiplier (negative percent makes ship stealthier/harder to resolve). |
| `ext.sensorResolutionTier` | Sensor Resolution Tier | `number` | `flat` | `tier` (`int >= 0`) | Higher = Buff | Both | Sensor fidelity tier for piercing stealth/low-RCS profiles and jamming. |
| `ext.shieldGatedStealthThreshold` | Shield-Gated Stealth Threshold | `number` | `flat` | `0..1` | Lower = Easier Cloak | Both | Minimum shield ratio required to maintain cloaking/stealth. |
| `ext.stealthRecoveryDelaySeconds` | Stealth Recovery Delay | `number` | `percent` | `sec` (`>= 0`) | **Lower = Buff** | Both | Wait time after firing or taking damage before stealth can re-engage. |
| `ext.radarImmunityActive` | Radar Immunity Active | `boolean` | `bool` | `true/false` | Neutral | Both | Grants immunity to standard long-range radar detection when `true`. |
| `ext.decloakOnActionFlag` | Decloak On Action | `boolean` | `bool` | `true/false` | Neutral | Both | When `false`, ship stays cloaked even while firing or acting! |

### 5.5 Logistics & Bays (`logistics` — 4 variables)

| `varKey` | Label | Type | Default Op | Unit / Clamp | Polarity | Availability | Class Scope & Gameplay Impact |
|---|---|---|---|---|---|---|---|
| `cargoCapacity` | Cargo Capacity | `number` | `percent` | `units` (`int32 >= 0`) | Higher = Buff | Both | **Harvesters only:** Max cargo value carried per mining trip. |
| `harvestRatePerSec` | Harvest Rate / Sec | `number` | `percent` | `u/s` (`int32 >= 0`) | Higher = Buff | Both | **Harvesters only:** Resource extraction rate per second. |
| `rallyAuraRadius` | Rally Aura Radius | `number` | `percent` | `px` (`>= 0`) | Higher = Buff | Both | Radius of Command Ship/Flagship rally/healing aura OR Aegis Repair beam reach. |
| `ext.isStationaryAfterDeployment` | Stationary After Deployment | `boolean` | `bool` | `true/false` | Neutral | Both | Locks hull in place when `true` (e.g. siege/anchor mode or immobilizing snare). |

### 5.6 Special / Admiral Runtime Extras (`special` — 8 variables)

> **Important:** All `special.*` variables lock their `op` in the Admin UI to their `defaultOp` (`flat` for 7 of them, `percent` for `special.auxHpMult`).

| `varKey` | Label | Type | Locked Op | Unit | Polarity | Availability | Runtime Behavior |
|---|---|---|---|---|---|---|---|
| `special.damageTakenMult` | Incoming Damage Taken Ratio | `number` | `flat` | `ratio` | **Lower = Buff** | Both | Additive damage-taken modifier: **`-0.20`** = take **20% less** damage (damage reduction); **`+0.25`** on an enemy-scoped skill = **Focus Mark** (target takes **25% more** damage). |
| `special.hullRegenAdd` | Hull Regen / Sec | `number` | `flat` | `HP/s` | Higher = Buff | Both | Restores flat Hull HP per second uniformly across hull quadrants (or unified hull). |
| `special.shieldBurstPct` | Instant Shield Restore (% Max) | `number` | `flat` | `ratio` | Higher = Buff | **Skill Only** | Restores `value * shieldBase` shields (e.g. `0.30` = 30% max shields). If `durationSec === 0`, restores **instantly**; if `durationSec > 0`, restores evenly over the duration. |
| `special.hullRepairPct` | Hull Repair (% Max over Duration) | `number` | `flat` | `ratio` | Higher = Buff | **Skill Only** | Restores `value * hullBase` hull (e.g. `0.25` = 25% max hull). If `durationSec === 0`, restores **instantly**; if `durationSec > 0`, restores evenly over the duration. |
| `special.deployAuxiliary` | Deploy Admiral Auxiliary Wing | `number` | `flat` | `ships` | Higher = Buff | **Skill Only** | **Admiral Command Ship only** (`scopeType: "self"` or `"command_auxiliaries"`). Spawns 1 persistent auxiliary ship per trigger up to Admiral's `EffectiveAdmiralAuxCap` (`commandShipAuxCap + auxCapAdd`). Works with `durationSec === 0`. |
| `special.skillCdrPct` | Skill Cooldown Reduction | `number` | `flat` | `ratio` | Higher = Buff | **Perk Only** | Reduces skill cooldowns by `value` (e.g. `0.15` = 15% faster cooldowns). Total CDR scale is floored at `0.25` (**max 75% CDR**). |
| `special.auxCapAdd` | Admiral Auxiliary Cap Bonus | `number` | `flat` | `ships` | Higher = Buff | **Perk Only** | **Admiral Command Ship only** (`scopeType: "command_auxiliaries"` or `"self"`). Adds integer bonus slots to Admiral's max persistent auxiliaries. |
| `special.auxHpMult` | Admiral Auxiliary HP Bonus | `number` | `percent` | `ratio` | Higher = Buff | **Perk Only** | **Admiral Command Ship only** (`scopeType: "command_auxiliaries"` or `"self"`). Scales both `hullBase` and `shieldBase` of newly spawned Admiral auxiliaries by `value` (e.g. `0.25` = `+25%` HP & shields). |

---

## 6. Authoring Guardrails & Edge Cases

1. **Duration vs. Instant Skills:**
   - Any skill modifying standard unit stats (`speed`, `damagePerShot`, `ext.*`, `special.damageTakenMult`, `special.hullRegenAdd`, etc.) **MUST** set `durationSec > 0` or the buff/debuff will not stay active.
   - Only `special.shieldBurstPct`, `special.hullRepairPct`, `special.deployAuxiliary`, and `maxAmmo` work with `durationSec: 0`.
2. **Enemy Debuff Skills:**
   - Use `scopeType: "radius_enemies"` (with `radius > 0`, e.g. `220`) or `scopeType: "single_target"`.
   - Combine with debuff modifiers: negative `speed` (slow), positive `maxCooldown` (slower fire), positive `special.damageTakenMult` (vulnerability mark), negative `shieldRegenRate` (EMP), positive `ext.weaponDispersionBloom` (jamming), or `canFire: false` (brief disarm).
3. **Class-Specific Stat Pairing:**
   - Only use `cargoCapacity` / `harvestRatePerSec` for Harvester pilots.
   - Only use `healRatePerSec` / `maxHealSupply` for Repair or Command Ship pilots.
   - Only use `cryoRadius` / `cryoDurationSeconds` / `cryoSlowFactor` for Cryo-armed hulls.
   - Only use `special.deployAuxiliary`, `special.auxCapAdd`, `special.auxHpMult` for Admiral Command Ship pilots (`minRankOrder: 5`).
4. **Grand Admiral (`rankOrder: 6`) Perks:**
   - Must have `scopeType: "self"`, `perkCategory: "personal_passive"` or `"class_affinity"`, and `requiresFullChain: false`.
   - Do **not** assign skills with `minRankOrder: 6` (Grand Admiral cannot equip skills).
5. **No Duplicate `varKey`:** Never put the same `varKey` twice in one skill or perk's `modifiers` array.
6. **Balanced Tuning Ranges (Guidelines):**
   - Rank 1–2 Perks: `~5%–12%` single-stat or small trade-off (`+15%` / `-10%`).
   - Rank 3–4 Squad/Battalion Perks: `~6%–15%` across squad/battalion.
   - Rank 5 Admiral Fleet Perks: `~8%–18%` (higher if `requiresFullChain: true`).
   - Rank 6 Grand Admiral Flagship Perks: `~12%–25%` personal Flagship impact.
   - Active Skills: `15%–50%` burst for `3–8s` on `12–45s` cooldowns; reactive telemetry triggers can be punchier with longer cooldowns (`20–60s`).

---

## 7. JSON Output Templates (For Browser LLM Generation)

### Valid Skill Example (JSON Payload)
```json
{
  "slug": "aegis_emergency_overcharge",
  "displayName": "Aegis Emergency Overcharge",
  "description": "When a quadrant shield breaks, surges shield regen and hardens armor across the squad for 5s.",
  "minRankOrder": 2,
  "triggerType": "on_quadrant_shield_broken",
  "scopeType": "squad",
  "cooldownSec": 24,
  "durationSec": 5,
  "radius": 0,
  "thresholdPct": 0,
  "isEnabled": true,
  "modifiers": [
    { "varKey": "shieldRegenRate", "op": "flat", "value": 18 },
    { "varKey": "ext.armorMitigation", "op": "flat", "value": 0.15 }
  ]
}
```

### Valid Enemy-Debuff Skill Example (JSON Payload)
```json
{
  "slug": "target_painter_volley",
  "displayName": "Target Painter Lock",
  "description": "Marks the current target when engaged, increasing incoming damage by 20% and disrupting accuracy for 6s.",
  "minRankOrder": 3,
  "triggerType": "on_squad_engaged",
  "scopeType": "single_target",
  "cooldownSec": 20,
  "durationSec": 6,
  "radius": 450,
  "thresholdPct": 0,
  "isEnabled": true,
  "modifiers": [
    { "varKey": "special.damageTakenMult", "op": "flat", "value": 0.2 },
    { "varKey": "ext.weaponDispersionBloom", "op": "percent", "value": 0.3 }
  ]
}
```

### Valid Perk Example (JSON Payload)
```json
{
  "slug": "iron_echelon_discipline",
  "displayName": "Iron Echelon Discipline",
  "description": "While full Chain of Command holds, improves battalion weapon accuracy and cuts skill cooldowns by 12%.",
  "minRankOrder": 4,
  "perkCategory": "chain_of_command",
  "scopeType": "battalion",
  "requiresPreferredClass": true,
  "requiresFullChain": true,
  "isEnabled": true,
  "modifiers": [
    { "varKey": "ext.weaponDispersionBloom", "op": "percent", "value": -0.2 },
    { "varKey": "special.skillCdrPct", "op": "flat", "value": 0.12 }
  ]
}
```
