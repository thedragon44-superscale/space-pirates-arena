# CLI Handoff: Unified Allied-Targeted Support Weapons & Data-Driven AI Tuning

## Execution Protocol & Checkpoints
Execute this handoff in **two strict phases**. Do **not** proceed to Phase 2 until Checkpoint 1 is verified and the user confirms they are ready to continue.
* Zero per-tick heap allocations in the 60Hz loop (`stepAIWithMode`, `stepWeaponsLocked`, `stepProjectilesLocked`).
* All new DB/JSONB fields must normalize cleanly to current hardcoded values so existing configs/matches behave identically until tuned.
* Never hand-edit `backend/internal/generated/` or `src/generated/`.

---

## Phase 1: Allied-Targeted Weapons, Nanite-Blast Healing & Repair Pilot Brain

### 1.1 Extend `CompiledPayloadSpec` (`backend/internal/models/spa_units.go`)
Add flat, zero-alloc targeting & healing fields to `CompiledPayloadSpec` and compile them inside `CompilePayloadSpec(u SPAUnitConfig)` from `u.ExtendedStats.PayloadConfig`:
* **Constants**:
  * `TargetHostile uint8 = 0` (default), `TargetAllied uint8 = 1`, `TargetBoth uint8 = 2`
  * `HealNone uint8 = 0`, `HealProjectile uint8 = 1`, `HealBeam uint8 = 2`, `HealField uint8 = 3`, `HealAura uint8 = 4`
* **Fields on `CompiledPayloadSpec`**:
  * `TargetTeam uint8` (`targetTeam` / `target_team`: `"hostile"`, `"allied"`, `"both"`)
  * `HealMode uint8` (`healMode` / `heal_mode`: `"none"`, `"projectile"`, `"beam"`, `"field"`, `"aura"`)
  * `HealPerHit float64` (`healPerHit` / `heal_per_hit`; if `TargetTeam == TargetAllied` and unset, default to `u.DamagePerShot`)
  * `SupplyCostPerShot float64` (`supplyCostPerShot` / `supply_cost_per_shot`; default `0`)
  * `PassThroughEnemies bool` (`passThroughEnemies` / `pass_through_enemies`; default `true` when `TargetTeam == TargetAllied`)
  * `CanHealFlagships bool` (`canHealFlagships` / `can_heal_flagships`; default `false`)
  * `CanHealBases bool` (`canHealBases` / `can_heal_bases`; default `false`)
* **Auto-migration fallback**: If `spec.Kind == PayloadNaniteCloud` or `u.ProjType == "nanite_pod"` and `targetTeam` is unset, default `TargetTeam = TargetAllied` and `HealMode = HealProjectile` (or `HealField` if `DeliveryKind == DeliveryDeployableField`). If `u.HealRatePerSec > 0` and `!u.CanFire`, default `HealMode = HealAura`.

### 1.2 Weapon Firing & Supply Gating (`backend/internal/game/spacePiratesArena/spa_room_weapons.go`)
* **Allied Homing**: In `stepWeaponsLocked`, when `u.ExtendedStats.ProjectileTrackingCapability > 0`:
  * If `u.CompiledPayload.TargetTeam == models.TargetAllied`, bind `targetID = u.RepairTargetID` instead of `u.CachedTargetID`.
* **Repair Supply Consumption**: Before firing a weapon with `spec.SupplyCostPerShot > 0` on a finite-supply unit (`u.RepairSupplyMax > 0`):
  * Gate firing on `u.RepairSupply >= spec.SupplyCostPerShot`. If insufficient, set `u.IsFiring = false` and skip firing.
  * Deduct `u.RepairSupply = math.Max(0, u.RepairSupply - spec.SupplyCostPerShot)` on fire.
* **Hitscan Lance & Raycast Beam Seat Filtering**:
  * Update `fireHitscanLanceLocked` and `stepRaycastBeamLocked` to respect `spec.TargetTeam`:
    * `TargetAllied`: Scan own seat + allied seats (if `modeRules.SharedAlliedHealing`), skip `t.ID == u.ID`, and skip `t.IsBase` unless permitted by `CanHealBases` / `CanHealFlagships`. Apply `applyUnitHeal` instead of damage; **never** heal enemies.

### 1.3 Projectile Collision & Allied Impact (`backend/internal/game/spacePiratesArena/spa_room_projectiles.go`)
* Add a helper `canProjectileHitUnit(p *Projectile, t *Unit, seats *[MaxSeats]Seat, friendlyFire, sharedAlliedHealing bool) (isHealHit bool, canHit bool)`:
  * `TargetAllied`:
    * If `t.ID == p.ShooterUnitID`: return `false, false`.
    * If `t.SeatIndex == p.SeatIndex || (sharedAlliedHealing && AreSeatsAllied(seats, p.SeatIndex, t.SeatIndex))`:
      * Skip `t.IsBase` unless `(isMobileFlagship(t) && p.Payload.CanHealFlagships) || (!isMobileFlagship(t) && p.Payload.CanHealBases)`.
      * Return `true, true`.
    * Enemy unit: **never heal**. If `p.Payload.PassThroughEnemies`, return `false, false`. Otherwise return `false, true` (fizzle on contact with 0 heal / 0 damage).
  * `TargetHostile`: Preserve existing hostile-only + `friendlyFire` logic.
* Update tracking in `stepProjectilesLocked` so `TargetAllied` homing projectiles track living allied `TargetUnitID`s.
* On `isHealHit == true`:
  * Call `applyUnitHeal(t, healAmt, math.Inf(1))` where `healAmt = p.Payload.HealPerHit` (fallback `p.Damage`).
  * If `p.Payload.Kind == models.PayloadNaniteCloud`, also call `deployTacticalFieldFromSpecLocked(...)` at `t.Pos`.
  * Emit combat FX and consume the projectile (do **not** set `t.LastAttackerID` or `t.LastDamagedTick`).
* On `TargetAllied` enemy contact (`isHealHit == false && canHit == true`): consume projectile silently with 0 damage and 0 heal.

### 1.4 Repair AI & 5-Layer Pilot Brain (`backend/internal/game/spacePiratesArena/spa_ai_repair.go`)
* **Weapon-Driven Healing**:
  * Check `usesWeaponHeal := u.CanFire && (u.CompiledPayload.HealMode == models.HealProjectile || u.CompiledPayload.HealMode == models.HealBeam || u.CompiledPayload.HealMode == models.HealField)`.
  * When `usesWeaponHeal` is true:
    * Use `healRange := unitEffectiveFireRange(u)` scaled by `u.Brain.EffectiveRangeMult()` (instead of `RallyAuraRadius`).
    * In `REPAIR` and `SEEK_ALLY`, **do not** call `applyUnitHeal` directly. Instead, call `aimNoseAndFire(u, patient, world)` so the repair ship leads `patient`, checks LOS, and fires nanite blasts at `patient`.
    * Only aim at `nearbyHostile` if `u.CompiledPayload.TargetTeam != models.TargetAllied`.
  * Preserve direct proximity `applyUnitHeal` only when `!usesWeaponHeal` (`HealMode == HealAura`).
* **Pilot Brain Integration for Repair-Preferred Pilots**:
  * **Triage Bias**: In `findMostDamagedAlliedUnit`, when `u.Brain.Hydrated`:
    * `MacroObjective == "defend_ally_harvesters"` or `TargetPriority == "ally_harvester_escort"`: add `+450.0` triage bonus to friendly harvesters.
    * `MacroObjective == "defend_ally_flagship"` or `TargetPriority == "ally_base_defense"`: allow targeting mobile Flagship if `CanHealFlagships` and add `+300.0` bonus to allies within `580px` of `homeBase`.
    * `TargetPriority == "lowest_hp"`: boost `dmgRatio` weight by `1.5x`.
  * **Standoff Maneuver**: Scale repair hold distance from `healRange` based on `u.Brain.TacticalManeuver` (`kite_standoff` -> `0.85 * healRange`, `brawl_dive` -> `0.40 * healRange`, default -> `0.62 * healRange`).

### 1.5 Phase 1 Unit Tests (`backend/internal/game/spacePiratesArena/spa_weapon_payloads_test.go`)
Add tests verifying:
1. Allied nanite projectile hits damaged friendly ship -> restores hull/shields (and spawns `FieldKindNaniteCloud` if configured), does not trigger `LastAttackedTick`.
2. Allied nanite projectile crossing an enemy ship -> passes through (`PassThroughEnemies: true`) or fizzles (`PassThroughEnemies: false`), and **never** heals or damages the enemy.
3. Repair AI unit with `HealMode == HealProjectile` aims at damaged ally and sets `IsFiring = true` instead of firing at a nearby hostile.

### 🛑 CHECKPOINT 1 — STOP & PROMPT USER
After completing Phase 1:
1. Run `go test ./internal/game/spacePiratesArena/... ./internal/models/...` and confirm all tests pass.
2. **STOP and prompt the user** to:
   * Review `git diff` and commit/push Phase 1.
   * Build/deploy to the Pi (`deploy_pi_release.sh` or local build) and test nanite-blast healing + repair-preferred pilots in Practice Mode.
   * Reply **"continue to Phase 2"** once verified.

---

## Phase 2: Compiled Data-Driven AI Tuning & Doctrine Overrides

### 2.1 Database Migration (`backend/migrations/064_ai_doctrine_compatible_macros.sql`)
Run SQL:
    ALTER TABLE public.spa_catalog_doctrines
    ADD COLUMN IF NOT EXISTS compatible_macros TEXT[] NOT NULL DEFAULT '{}';

### 2.2 Compiled AI Tuning Structs (`backend/internal/models/spa_rulesets.go`)
Add five nested structs to `SPATuningConfig` (serialized inside `spa_rulesets.tuning` JSONB) and populate their defaults in `DefaultSPATuningConfig()` + `NormalizeSPATuningConfig()`:
* **`AITargetingTuning` (`json:"aiTargeting"`)**:
  * `LeaderFocusBonus` (-280.0), `SquadSaturationPenalty` (240.0), `HarvesterSaturationPenalty` (420.0), `LosBlockedPenalty` (95.0), `StealthUnacquiredPenalty` (170.0), `RivalNearGoalPct` (0.72), `RivalNearGoalBonus` (-220.0), `BaseDefenseRadius` (420.0), `BaseDefenseBonus` (-360.0), `RetaliationWindowSec` (4.0), `RetaliationRangeMult` (1.35).
* **`AIManeuverTuning` (`json:"aiManeuver"`)**:
  * `KiteFracDefault` (0.48), `KiteFracStandoff` (0.74), `KiteFracBrawl` (0.22), `KiteFracDisengage` (0.62), `KiteFracScreen` (0.36), `AggressionKiteScale` (0.16), `CautionKiteScale` (0.22), `EscortPeelBase` (460.0), `EscortPeelAnchor` (580.0), `LeashMinScale` (0.65), `LeashMaxScale` (1.55), `DisengageHullHysteresis` (0.15), `DisengageShieldRecoveryPct` (0.75).
* **`AIRepairTuning` (`json:"aiRepair"`)**:
  * `DmgRatioWeight` (1200.0), `MissingHullWeight` (2.5), `DistancePenalty` (0.45), `LoadedHarvesterBonus` (220.0), `OwnSeatBonus` (80.0), `ProactiveResupplyPct` (0.50), `ResupplyRefillSec` (2.0).
* **`AIHarvesterTuning` (`json:"aiHarvester"`)**:
  * `HomeDistWeight` (0.35), `SameSeatNodePenalty` (980.0), `SameSeatClusterPenalty` (340.0), `EnemyHarvNodePenalty` (180.0), `EnemyThreatRadius` (420.0), `AllyCoverRadius` (380.0), `AllyCoverBonus` (110.0), `AllyCoverCap` (240.0), `NodeStickinessBonus` (-220.0), `ReevalIntervalTicks` (55).
* **`AIFlagshipTuning` (`json:"aiFlagship"`)**:
  * `HoldEnterMult` (0.94), `HoldExitMult` (1.12), `CoverMaxDist` (1250.0), `SupportHarvUnderFireBonus` (-800.0), `SupportHarvCargoBonus` (-220.0), `SupportHarvStickyBonus` (-260.0).

### 2.3 Doctrine Overrides & DB Macro Compatibility (`backend/internal/models/pilot.go`, `backend/internal/db/pilot_catalog_db.go`, `backend/internal/game/spacePiratesArena/spa_pilot_brain.go`, `spa_pilot_brain_squad.go`)
* Add `CompatibleMacros []string` (`json:"compatibleMacros"`) to `CatalogDoctrine` and scan/persist `compatible_macros` in `pilot_catalog_db.go` (plus `cloneCatalogDoctrine`).
* Add optional flat override fields to `PilotBrainRuntime`: `KiteFracOverride`, `EscortPeelRangeOverride`, `EscortOrbitRadiusOverride` (parsed once from `CatalogDoctrine.ExtraParams` during `HydrateSquadBrainWithEchelon`).
* In `HydrateSquadBrainWithEchelon`, when checking Macro Sovereignty for `targDoc` and `tactDoc`:
  * If `len(doc.CompatibleMacros) > 0`, check whether `NormalizeMacroObjective(macroDoc.MacroObjective)` is in `doc.CompatibleMacros`.
  * Otherwise, fall back to `models.IsTargetPriorityCompatibleWithMacro` / `models.IsTacticalManeuverCompatibleWithMacro`.

### 2.4 Wire `tuning.*` Into AI Files
Replace hardcoded constants with the normalized `tuning` fields (passing `tuning` where not already threaded):
* `spa_ai_targeting.go` -> `tuning.AITargeting`
* `spa_ai_combat.go` & `spa_ai_maneuvers.go` -> `tuning.AIManeuver` & `tuning.AITargeting` (honoring `PilotBrainRuntime` doctrine overrides when `> 0`)
* `spa_ai_repair.go` -> `tuning.AIRepair`
* `spa_ai_harvester.go` -> `tuning.AIHarvester`
* `spa_ai_flagship.go` -> `tuning.AIFlagship`

### 🛑 CHECKPOINT 2 — FINAL STOP & PROMPT USER
After completing Phase 2:
1. Run full backend test suite: `go test ./...`.
2. Verify zero regressions in existing AI/weapon/avoidance tests.
3. **STOP and prompt the user** to:
   * Apply migration `064_ai_doctrine_compatible_macros.sql` to PostgreSQL.
   * Commit and push changes.
   * Run `deploy_pi_release.sh` and restart the backend service on `streetcode101`.
   * Run a quick Practice Mode smoke test to confirm baseline AI parity before exposing the new tuning knobs in the Admin UI.

### 2.5 Generate Browser Model Handoff (Required Before Stopping at Checkpoint 2)
Once Phase 2 passes `go test ./...`, write a concise Markdown handoff file at `docs/AI_PHASE2_TO_BROWSER_HANDOFF.md` (and print its path) so the browser model has the exact backend contract to draft Phase 3 (Admin UI & Variable Docs) with zero guesswork.

Include the following sections in `docs/AI_PHASE2_TO_BROWSER_HANDOFF.md`:
1. **Final JSON & Enum Contracts (Copy-Paste Ready)**:
   * Exact JSON keys, types, allowed enum strings, and default values for the new `extended_stats.payloadConfig` fields (`targetTeam`, `healMode`, `healPerHit`, `supplyCostPerShot`, `passThroughEnemies`, `canHealFlagships`, `canHealBases`).
   * Exact JSON keys, types, and normalized defaults for all 5 nested `SPATuningConfig` blocks (`aiTargeting`, `aiManeuver`, `aiRepair`, `aiHarvester`, `aiFlagship`).
   * Exact JSON key and SQL column for `CatalogDoctrine.compatibleMacros` (`compatible_macros`), plus the exact `extraParams` override keys (`kiteFrac`, `escortPeelRange`, `escortOrbitRadius`).
2. **Migration & Modified Files**:
   * Confirm the exact migration filename (`backend/migrations/064_ai_doctrine_compatible_macros.sql`) and list all modified backend files.
3. **Deviations & Implementation Notes**:
   * Note any field renames, clamping bounds, auto-migration fallbacks, or edge-case fixes made during Phase 1 or Phase 2.
4. **Verification Status**:
   * Summarize `go test ./...` results and confirm zero regressions in AI/weapon/avoidance tests.
5. **Phase 3 Upload Checklist for User**:
   * List the exact frontend files the user should upload alongside `docs/AI_PHASE2_TO_BROWSER_HANDOFF.md` to start Phase 3:
     * `src/services/spa/spaTypes.ts`
     * `src/services/pilotAdminService.ts`
     * `src/components/admin/unitsEditor/tabs/UnitWeaponsTab.tsx`
     * `src/components/admin/spaAdmin/rulesets/RulesetTuningSection.tsx`
     * `src/components/admin/pilotCreator/catalog/DoctrinesCatalogEditor.tsx`
     * `src/constants/variableDocs/unitsDocs.ts`
     * `src/constants/variableDocs/rulesetsDocs.ts`
