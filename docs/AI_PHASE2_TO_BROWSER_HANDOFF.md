# Phase 2 -> Phase 3 Browser Model Handoff: Allied Support Weapons & Data-Driven AI Tuning

This document captures the exact backend JSON, enum, clamping, and PostgreSQL contracts implemented and verified across **Phase 1** and **Phase 2**, ready for Phase 3 (Admin UI controls & Variable Docs).

---

## 1. Final JSON & Enum Contracts (Copy-Paste Ready)

### 1.1 `spa_unit_configs.extended_stats.payloadConfig` (Allied Support & Healing Weapons)
All fields are optional in `extendedStats.payloadConfig` (snake_case aliases are also accepted by the compiler, but Admin UI should write camelCase):

| JSON Key | TS Type | Allowed Values / Bounds | Default & Auto-Migration Behavior |
|---|---|---|---|
| `targetTeam` | `'hostile' \| 'allied' \| 'both'` | `"hostile"`, `"allied"`, `"both"` | `"hostile"`. Auto-migrates to `"allied"` when `weaponPayloadType === "nanite_cloud"` or `projType === "nanite_pod"` and `targetTeam` is unset. |
| `healMode` | `'none' \| 'projectile' \| 'beam' \| 'field' \| 'aura'` | `"none"`, `"projectile"`, `"beam"`, `"field"`, `"aura"` | `"none"`. Auto-migrates for `targetTeam === "allied"` + `canFire`: `"field"` (`deployable_field`), `"beam"` (`raycast_beam`), else `"projectile"`. If `healRatePerSec > 0 && !canFire` and unset -> `"aura"`. |
| `healPerHit` | `number` | `>= 0` (clamped non-negative) | `0` for hostile weapons; defaults to `unit.damagePerShot` when `targetTeam === "allied"` (or `targetTeam === "both"` with `healMode !== "none"`) and unset. |
| `supplyCostPerShot` | `number` | `>= 0` (clamped non-negative) | `0` (gated & deducted only when `unit.maxHealSupply > 0`, i.e., finite repair supply). |
| `passThroughEnemies` | `boolean` | `true \| false` | `true` when `targetTeam === "allied"` (otherwise `false`). When `false` on `targetTeam === "allied"`, projectile fizzles silently on enemy contact (0 heal, 0 damage). |
| `canHealFlagships` | `boolean` | `true \| false` | `false` (mobile Flagships with `isBase && speed > 0` are skipped unless `true`). |
| `canHealBases` | `boolean` | `true \| false` | `false` (stationary bases are skipped unless `true`; `IsResourceHealth` bases are never healed). |

```ts
export type SPAWeaponTargetTeam = 'hostile' | 'allied' | 'both';
export type SPAWeaponHealMode = 'none' | 'projectile' | 'beam' | 'field' | 'aura';

export interface SPAPayloadAlliedConfig {
  targetTeam?: SPAWeaponTargetTeam;
  healMode?: SPAWeaponHealMode;
  healPerHit?: number;
  supplyCostPerShot?: number;
  passThroughEnemies?: boolean;
  canHealFlagships?: boolean;
  canHealBases?: boolean;
}
```

---

### 1.2 `spa_rulesets.tuning` — 5 Nested AI Tuning Blocks (`SPATuningConfig`)
Legacy JSONB rows missing any nested block normalize cleanly to these exact baseline defaults:

```ts
export interface SPAAITargetingTuning {
  leaderFocusBonus: number;           // default -280.0 (negative = higher priority; 0 normalizes to default)
  squadSaturationPenalty: number;     // default 240.0  (> 0)
  harvesterSaturationPenalty: number; // default 420.0  (> 0)
  losBlockedPenalty: number;          // default 95.0   (> 0)
  stealthUnacquiredPenalty: number;   // default 170.0  (> 0)
  rivalNearGoalPct: number;           // default 0.72   ((0, 1.0])
  rivalNearGoalBonus: number;         // default -220.0 (negative = higher priority; 0 normalizes to default)
  baseDefenseRadius: number;          // default 420.0  (> 0, px)
  baseDefenseBonus: number;           // default -360.0 (negative = higher priority; 0 normalizes to default)
  retaliationWindowSec: number;       // default 4.0    ((0, 30.0], sec)
  retaliationRangeMult: number;       // default 1.35   ((0, 5.0])
}

export interface SPAAIManeuverTuning {
  kiteFracDefault: number;            // default 0.48   ([0.05, 0.95])
  kiteFracStandoff: number;           // default 0.74   ([0.05, 0.95])
  kiteFracBrawl: number;              // default 0.22   ([0.05, 0.95])
  kiteFracDisengage: number;          // default 0.62   ([0.05, 0.95])
  kiteFracScreen: number;             // default 0.36   ([0.05, 0.95])
  aggressionKiteScale: number;        // default 0.16   ((0, 1.0])
  cautionKiteScale: number;           // default 0.22   ((0, 1.0])
  escortPeelBase: number;             // default 460.0  (> 0, px)
  escortPeelAnchor: number;           // default 580.0  (> 0, px)
  leashMinScale: number;              // default 0.65   (>= 0.20)
  leashMaxScale: number;              // default 1.55   ([leashMinScale, 4.0])
  disengageHullHysteresis: number;    // default 0.15   ((0, 0.60])
  disengageShieldRecoveryPct: number; // default 0.75   ((0, 1.0])
}

export interface SPAAIRepairTuning {
  dmgRatioWeight: number;       // default 1200.0 (> 0)
  missingHullWeight: number;    // default 2.5    (> 0)
  distancePenalty: number;      // default 0.45   (> 0)
  loadedHarvesterBonus: number; // default 220.0  (> 0)
  ownSeatBonus: number;         // default 80.0   (> 0)
  proactiveResupplyPct: number; // default 0.50   ((0, 0.95])
  resupplyRefillSec: number;    // default 2.0    ([0.25, 30.0], sec)
}

export interface SPAAIHarvesterTuning {
  homeDistWeight: number;         // default 0.35   (> 0)
  sameSeatNodePenalty: number;    // default 980.0  (> 0)
  sameSeatClusterPenalty: number; // default 340.0  (> 0)
  enemyHarvNodePenalty: number;   // default 180.0  (> 0)
  enemyThreatRadius: number;      // default 420.0  (> 0, px)
  allyCoverRadius: number;        // default 380.0  (> 0, px)
  allyCoverBonus: number;         // default 110.0  (> 0)
  allyCoverCap: number;           // default 240.0  (> 0)
  nodeStickinessBonus: number;    // default -220.0 (negative = stickier; 0 normalizes to default)
  reevalIntervalTicks: number;    // default 55     ([10, 300], 60Hz ticks)
}

export interface SPAAIFlagshipTuning {
  holdEnterMult: number;             // default 0.94   ([0.30, 1.50])
  holdExitMult: number;              // default 1.12   ([holdEnterMult + 0.05, 2.00])
  coverMaxDist: number;              // default 1250.0 (> 0, px)
  supportHarvUnderFireBonus: number; // default -800.0 (negative = higher priority; 0 normalizes to default)
  supportHarvCargoBonus: number;     // default -220.0 (negative = higher priority; 0 normalizes to default)
  supportHarvStickyBonus: number;    // default -260.0 (negative = stickier; 0 normalizes to default)
}

// Nested keys on SPATuningConfig:
// aiTargeting?: SPAAITargetingTuning;
// aiManeuver?: SPAAIManeuverTuning;
// aiRepair?: SPAAIRepairTuning;
// aiHarvester?: SPAAIHarvesterTuning;
// aiFlagship?: SPAAIFlagshipTuning;
```

---

### 1.3 `CatalogDoctrine` Macro Compatibility & `extraParams` Overrides
* **SQL column**: `public.spa_catalog_doctrines.compatible_macros TEXT[] NOT NULL DEFAULT '{}'`
* **JSON field on `CatalogDoctrine`**: `compatibleMacros: string[]`
  * Allowed strings (validated on upsert against `models.ValidMacroObjectives`):
    * `"defend_ally_base"`, `"defend_ally_flagship"`, `"defend_ally_harvesters"`, `"attack_enemy_base"`, `"attack_enemy_flagship"`, `"attack_enemy_harvesters"`, `"gatekeep_resource_node"`, `"combat_skirmish"`
  * Empty array `[]` means **use canonical built-in Go Macro Sovereignty rules** (`IsTargetPriorityCompatibleWithMacro` / `IsTacticalManeuverCompatibleWithMacro`).
  * Non-empty array means **only listed macro objectives are compatible** with this Targeting or Tactical doctrine (both permitting custom overrides and restricting otherwise-universal doctrines).
* **Optional numeric overrides inside `CatalogDoctrine.extraParams`** (parsed once at squad hydration; snake_case also accepted):
  * `kiteFrac` (`number`, clamped `[0.05, 0.95]`): overrides computed `kiteFrac` in `engageTargetWithLOSTuning`.
  * `escortPeelRange` (`number`, clamped `[50, 2000]`, px): overrides `escortPeelRange` in `stepCombatUnitAIWithSquad`.
  * `escortOrbitRadius` (`number`, clamped `[40, 800]`, px, floored at safe hull clearance `radVIP + radUnit + 24`): overrides `escortOrbitR` in `stepCombatUnitAIWithSquad`.

---

## 2. Migration & Modified Files

### Migration
* `backend/migrations/065_ai_doctrine_compatible_macros.sql` *(numbered `065` because `064_dev_draft_pipeline.sql` already existed)*

### Modified Backend Files
**Phase 1:**
* `backend/internal/models/spa_units.go`
* `backend/internal/game/spacePiratesArena/spa_room_weapons.go`
* `backend/internal/game/spacePiratesArena/spa_room_projectiles.go`
* `backend/internal/game/spacePiratesArena/spa_ai.go`
* `backend/internal/game/spacePiratesArena/spa_ai_repair.go`
* `backend/internal/game/spacePiratesArena/spa_weapon_payloads_test.go`

**Phase 2:**
* `backend/migrations/065_ai_doctrine_compatible_macros.sql` *(new)*
* `backend/internal/models/spa_rulesets.go`
* `backend/internal/models/pilot.go`
* `backend/internal/db/pilot_catalog_db.go`
* `backend/internal/game/spacePiratesArena/spa_pilot_brain.go`
* `backend/internal/game/spacePiratesArena/spa_pilot_brain_squad.go`
* `backend/internal/game/spacePiratesArena/spa_ai_targeting.go`
* `backend/internal/game/spacePiratesArena/spa_ai_combat.go`
* `backend/internal/game/spacePiratesArena/spa_ai_maneuvers.go`
* `backend/internal/game/spacePiratesArena/spa_ai_repair.go`
* `backend/internal/game/spacePiratesArena/spa_ai_harvester.go`
* `backend/internal/game/spacePiratesArena/spa_ai_flagship.go`
* `backend/internal/game/spacePiratesArena/spa_weapon_payloads_test.go`

---

## 3. Deviations & Implementation Notes
1. **Migration Numbering (`065` vs `064`):** `064_dev_draft_pipeline.sql` was already present, so the new idempotent migration was created as `backend/migrations/065_ai_doctrine_compatible_macros.sql`.
2. **Allied-Weapon Healer Detection:** `isRepairUnit` in `spa_ai.go` was extended so mobile ships with `CanFire && (TargetTeam == TargetAllied || HealMode in {HealProjectile, HealBeam, HealField})` enter the repair AI even if `HealRatePerSec == 0`.
3. **Resource-Health Base Protection:** `CanHealBases` explicitly skips `t.IsResourceHealth` bases so allied healing cannot print currency on resource-health Command Bases.
4. **Runtime DB Macro Sovereignty Flags:** Added `TargetingMacroOverrideAllowed` and `TacticalMacroOverrideAllowed` booleans on `PilotBrainRuntime` so when a doctrine's `compatible_macros` DB list explicitly allows a macro pairing, runtime checks in `spa_ai_targeting.go`, `spa_ai_combat.go`, and `projectBrainToDoctrineKey` never re-reject it via the built-in Go fallback.
5. **Continuous Raycast Beam Supply Deduction:** For `DeliveryRaycastBeam`, finite `SupplyCostPerShot` is gated on activation/continuation and deducted on each 10Hz (`BeamActiveTicks % 6 == 1`) beam tick (avoiding double-charging tick 1).
6. **Zero-Value Tuning Parity Guard:** All AI entry points normalize zero-value nested `SPATuningConfig` structs automatically so legacy DB rows and direct unit-test callers retain 100% baseline parity.
7. **Backward-Compatible Signatures:** Preserved existing 8-arg `selectHostileTargetWithCtx`, 5-arg `engageTargetWithLOS`, and 3-arg `findProjectileBlockingCoverPoint` wrappers delegating to the tuning-aware implementations so existing tests require zero churn.

---

## 4. Verification Status
* `cd backend && go test -count=1 ./...` — **PASS** across all packages (`api`, `auth`, `db`, `envphysics`, `spacePiratesArena`, `spacePiratesArena/practice`, `models`) with zero regressions in AI, weapon, or avoidance tests.
* `cd backend && go build ./cmd/server` — **PASS**
* `BenchmarkStepProjectilesLocked` — **PASS** (`0 B/op`, `0 allocs/op`)

---

## 5. Phase 3 Upload Checklist for User
Upload this file (`docs/AI_PHASE2_TO_BROWSER_HANDOFF.md`) alongside the following 7 frontend files to begin Phase 3 (Admin UI & Variable Docs):
* `src/services/spa/spaTypes.ts`
* `src/services/pilotAdminService.ts`
* `src/components/admin/unitsEditor/tabs/UnitWeaponsTab.tsx`
* `src/components/admin/spaAdmin/rulesets/RulesetTuningSection.tsx`
* `src/components/admin/pilotCreator/catalog/DoctrinesCatalogEditor.tsx`
* `src/constants/variableDocs/unitsDocs.ts`
* `src/constants/variableDocs/rulesetsDocs.ts`
