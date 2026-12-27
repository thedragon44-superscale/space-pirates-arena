# MASTER CLI HANDOFF — Pilot & Echelon Command System Overhaul

**Project:** Space Pirates Arena (`Fleet's Mercy`)  
**Target:** End-to-end overhaul of the Pilot Rank Hierarchy, Echelon Brain Resolution, Unified Macro Catalog, Telemetry Skill Triggers, Preferred-Unit Gating, and Fleet Dock Validation across PostgreSQL, Go 60Hz Arena Simulation, and React/TypeScript Frontend.  
**Reference Docs:** `PILOT_AI_SYSTEM.md`, `REPO_MAP.md`, `TELEMETRY_EVENTS.md`, `UNIT_CONFIG_VARIABLES.md`

---

## 1. Architectural Invariants (Must Preserve)

1. **Strict Chassis-vs-Brain Split:** `spa_unit_configs` owns physical hull stats; `spa_pilots` owns AI doctrines, active skills, passive perks, Command Ship aux capacity, and cosmetics.
2. **100% Database-Driven (Zero Hardcoding):** Rank caps, command scopes, doctrine layers, unified macros, base loops, telemetry triggers, skills, and perks live in PostgreSQL and load into `db.SPACache.PilotCatalog`. Zero hardcoded AI presets in Go.
3. **60Hz Loop Safety:** Zero DB queries and zero JSONB parsing inside the 16ms tick. All echelon resolution happens at squad spawn and surgically on officer spawn/death into flat, allocation-free structs (`PilotBrainRuntime`, `PilotSkillRuntime`). Preserve ticking skill cooldowns on re-hydration (`wasHydrated == true`) and always recompute `BakedBase` from `ChassisBase` to prevent floating-point drift.
4. **Anti-Sniping Wire Secrecy:** `RankSlug` and `RankOrder` remain strictly server-only in `PilotBrainRuntime` and are never serialized into FlatBuffers snapshots.
5. **Fleet & Deployment Bounds:** 40-slot fleet (`2 battalions × 4 squads × 5 ships`); max **15 units deployed** simultaneously per faction (ships must be destroyed before more can deploy).

---

## 2. Echelon Command Matrix & Roster Caps

Replace the old single-squad 5-layer cap structure with fleet-wide echelon distribution:

| Rank | Roster Caps (`Sq / Bn / Fleet`) | Command Scope | Equipable Doctrine Layers | Battlefield Authority & Behavior |
|---|---|---|---|---|
| **Grand Admiral** *(pack/grant-only; `can_evolve_into = FALSE`)* | `1 / 1 / 1` *(shared Admiral-tier cap)* | `fleet` + Own Squad | `macro` (Unified) + `base_loop` | Same echelon authority as Admiral. |
| **Admiral** | `1 / 1 / 1` *(shared Admiral-tier cap)* | `fleet` + Own Squad | `macro` (Unified) + `base_loop` | Detached flagship squad running its own `macro` (does **not** benefit from a Captain). Projects `fleet_perk`s to all deployed friendly squads with a living **Commander** (including its own). Needs a Commander in its own squad for `formation`/`targeting`/`tactical`. Pilots Command Ship & deploys persistent auxiliaries (`SquadID = 0`, `OwnerAdmiralPilotID`). |
| **Captain** | `1 / 1 / 2` | `battalion` | Fallback `formation`, `targeting`, `tactical` + `base_loop` *(NO `macro`)* | Dispenses **battalion perks** (`scope_type = battalion`) to all piloted units in their battalion (excluding drones). Supplies fallback `formation`/`targeting`/`tactical` if their own squad lacks a Commander; `macro` falls back to the 3 unit-dependent base loops. |
| **Commander** | `1 / 4 / 8` | `squad` | `macro` (Unified) + `formation` + `targeting` + `tactical` + `base_loop` | Only rank that handles both squad `macro` and all tactical layers without falling back. Drives squad-local behavioral weights (`aggression`, `caution`, `cohesionWeight`). Required command link enabling their squad to receive Admiral `fleet_perk`s. |
| **Lieutenant** | Unlimited (`0`) / Unlimited / Unlimited | `squad_fallback` | Fallback `formation`, `targeting`, `tactical` + `base_loop` *(NO `macro`)* | Dormant tactical fallback. If squad has no Commander (and no Captain), a **randomly selected** living Lieutenant supplies `formation`, `targeting`, and `tactical`. For `macro`, squad falls back to the 3 unit-dependent base loops. |
| **Ensign** | Unlimited (`0`) / Unlimited / Unlimited | `self` | `base_loop` only | Personal flight/combat loop. In officer-less squads, falls back to the 3 unit-dependent base loops. Unlike drones, Ensigns carry active skills and **receive Battalion & Fleet perks**. |
| **Drone (Unpiloted)** | N/A (`PilotID == 0`) | `none` | DB `drone_fallback` | Runs the 3 unit-dependent base loops. **Immune to all perks** (never receives Battalion, Fleet, Squad Aura, or Chain of Command perks). |

---

## 3. 60Hz Brain Resolution Cascade & Echelon Rules

### A. Macro Layer Resolution (`MacroObjective`)
1. **Admiral's Own Squad:** Always runs the Admiral's equipped `macro` (detached; unaffected by any Battalion Captain).
2. **All Other Squads:** Run their own living **Commander's** equipped `macro`.
3. **Fallback (No Admiral in flagship squad; No Commander in regular squad):** Even if a Captain or Lieutenant is present, `macro` degrades strictly to the **Squad-Cohesive Base Loop** (Section 4B).

### B. Tactical Layers Resolution (`formation`, `targeting`, `tactical`)
1. **Living Commander in Squad:** Commander supplies `formation`, `targeting`, and `tactical`.
2. **No Commander, Living Captain in Squad:** Captain supplies fallback `formation`, `targeting`, and `tactical`.
3. **No Commander, No Captain, Living Lieutenant(s) in Squad:** Select **one living Lieutenant at random** from the squad to supply fallback `formation`, `targeting`, and `tactical` (persist that chosen Lieutenant until they die or a Commander spawns).
4. **No Commander, Captain, or Lieutenant (including Admiral + Ensigns only):** Tactical layers degrade to the **Squad-Cohesive Base Loop**.

### C. Physical Squad Leader & Behavioral Weights
- **Physical Leader Anchoring:** Highest `RankOrder` remains physical Squad Leader for formation anchoring (e.g., an Admiral or Captain sharing a squad with a Commander is the formation anchor while the Commander dictates formation shape, targeting, and tactics).
- **Behavioral Weights (`aggression`, `caution`, `cohesionWeight`):** Strictly **squad-local**, driven by the squad's living **Commander**. Fall back to DB baseline defaults whenever no Commander is present.

### D. Chain of Command & Cross-Squad Re-Hydration
- **`FullChainOfCommand`:** Evaluates **fleet-wide** (replaces old per-squad 5/5 check). Active for the entire fleet whenever the **Admiral** AND at least **one Captain** are simultaneously alive on the battlefield.
- **Perk Gating:**
  - **Admiral `fleet_perk`s:** Active for every deployed friendly squad that has a living **Commander** (including the Admiral's own squad). If a squad's Commander dies, that squad immediately loses `fleet_perk`s even if a Lieutenant takes over tactics.
  - **Captain `battalion` perks:** Apply strictly to piloted units belonging to that Captain's battalion (never drones).
- **Cross-Squad Cascade Triggers:**
  - **Admiral spawns / dies:** Re-hydrate all living friendly squads (update `fleet_perk`s on Commander-led squads and `FullChainOfCommand`).
  - **Captain spawns / dies:** Re-hydrate all living squads in that Battalion + re-evaluate fleet `FullChainOfCommand`.
  - **Commander dies:** Re-hydrate that squad (tactical fallback to Captain → random living Lieutenant → Base Loop; `macro` to Base Loop unless Admiral's squad; drop Admiral `fleet_perk`s; reset behavioral weights to baseline).
  - **Acting XO Lieutenant dies:** Re-hydrate that squad (pick a new random living Lieutenant or degrade to Base Loop).

---

## 4. Unified Macro Pool & Squad-Cohesive Base Loops

### A. Unified Finite Macro Catalog (8 Objectives)
Overhaul `macro` rows in `spa_catalog_doctrines` into a single finite pool of 8 objectives selectable by **Admirals** (for their own squad) and **Commanders** (for their squad):
1. `defend_ally_base` — Defend friendly Command Base.
2. `defend_ally_flagship` — Escort/defend friendly Flagship (fall back to Ally Base if Flagship is destroyed).
3. `defend_ally_harvesters` — Patrol and escort friendly Harvesters/Cargo Carriers.
4. `attack_enemy_base` — Siege enemy Command Base.
5. `attack_enemy_flagship` — Hunt and pressure enemy Flagship.
6. `attack_enemy_harvesters` — Raid enemy Harvesters and Cargo Carriers.
7. `gatekeep_resource_node` — Contest/hold a Resource Node filtered by **Resource Tier** (add a nullable/optional `macro_resource_tier` parameter: e.g., Tier `1`, `2`, `3`, or `0` = any).
8. `combat_skirmish` — Actively intercept nearest enemy combat squads.

### B. Squad-Cohesive Base Loop Fallbacks (3 Loops — Strict Priority Order)
When a squad lacks a governing officer for `macro` or tactical layers, resolve strictly from living squad composition:
1. **Harvester Loop** *(Priority 1)* — If the squad contains any harvester (`IsHarvester == true`). **Mixed Harvester + Repair Rule:** Any repair unit in a Harvester squad stays in Harvester Loop and prioritizes repairing the squad's harvester(s).
2. **Repair Loop** *(Priority 2)* — If no harvester is present, but the squad contains a repair unit (`HealRatePerSec > 0 && !IsCommandShip && !IsBase`).
3. **Skirmish Nearest Enemy** *(Priority 3)* — All-combat squads.

---

## 5. Skills vs. Perks, Preferred-Unit Gate & Telemetry Trigger Catalog

### A. Strict Split & Preferred-Unit-Class Gate
- **Perks:** Strictly **passive** stat/aura modifiers. Never affect unpiloted drones.
- **Skills:** Strictly **trigger-dependent** active abilities (max 4 per pilot). Every skill must specify a valid `trigger_type` from the 19-trigger catalog below.
- **`PreferredUnitClass` Activation Rule:**
  - Pilots may be slotted into any hull (respecting `can_pilot_command_ship` locks).
  - **All Pilot Skills and Perks activate ONLY when the pilot is flying their `PreferredUnitClass`.**
  - For aura emitters (Captain Battalion Perks, Admiral Fleet Perks, Squad Auras), the `PreferredUnitClass` check applies to the **emitting officer**; once active, the aura buffs all eligible piloted recipients regardless of the recipients' hull classes (drones remain excluded).
  - **Doctrines and Chain of Command authority persist regardless of non-preferred unit class.**

### B. Finite 19-Trigger Telemetry Catalog (Server-Authoritative Only)
Wire into `StepPilotSkills` (`spa_pilot_brain.go`) and existing emission sites in `spa_room.go` using short server tick windows (like `on_kill`'s 15-tick window). Do **not** use client-side snapshot diffs or diagnostics telemetry.

**Group 1 — Unit & Squad State Triggers (9):**
1. `on_cooldown` — Fires automatically when cooldown reaches 0.
2. `on_spawn` — Fires once when unit deploys.
3. `on_low_shield` — Unit shield ratio drops below `threshold_pct`.
4. `on_low_hull` — Unit hull ratio drops below `threshold_pct`.
5. `on_ally_low_hp` — Squadmate hull drops below `threshold_pct`.
6. `on_enemy_in_range` — Hostile enters weapon/sensor range.
7. `on_squad_engaged` — Any squad member is actively in combat.
8. `on_kill` — Unit scores a kill (15-tick window).
9. `on_cargo_full` — Harvester cargo reaches capacity.

**Group 2 — Authoritative `spa_room.go` Telemetry Event Triggers (10):**
10. `on_quadrant_shield_broken` — Hook `TriggerQuadrantShieldBroken` (directional shield breaks `> 0` → `0` on unit/squad).
11. `on_base_under_attack` — Hook `ArenaEventKind.BaseUnderAttack` (base projectile hit or flagship lost while base survives).
12. `on_flagship_hull_critical` — Hook `TriggerFlagshipHullCritical` (friendly base/command ship drops `<= 35%` hull; replaces generic `on_flagship_threatened`).
13. `on_docking_under_fire` — Hook `TriggerDockingUnderFire` (friendly harvester attacked within `3–4s` during offload or `RETURN` near base).
14. `on_harvester_wiped` — Hook `TriggerHarvesterWiped` (friendly harvester destroyed).
15. `on_cargo_delivered` — Hook `ArenaEventKind.CargoDelivered` (friendly normal cargo offload).
16. `on_cargo_stolen` — Hook `ArenaEventKind.CargoStolen` (stolen cargo offload).
17. `on_cargo_dropped` — Hook `ArenaEventKind.CargoDropped` (base raid ejection or harvester spill).
18. `on_first_5w_deployed` — Hook `TriggerFirst5WDeployed` (first `WeightClass >= 5` hull deploys).
19. `on_resource_milestone` — Hook `ArenaEventKind.ResourceMilestone` (seat reaches `75%` or `90%` capital victory threshold).

---

## 6. Unit Stat Modifier Pool (63 Live Variables) & Class-Aware Admin Filtering

- Preserve the **63 live modifiable variables** in `backend/internal/models/unit_stat_modifiers.go`:
  - **22 Core Hull Stats** (vitals/healing, weapons/cryo, flight, logistics/aura).
  - **33 Live `ext.*` Stats** (armor, propulsion, ballistics/thermal, sensors/stealth, deployment).
  - **8 Runtime `special.*` Variables** (`damageTakenMult`, `hullRegenAdd` for both; `shieldBurstPct`, `hullRepairPct`, `deployAuxiliary` for Skills only; `skillCdrPct`, `auxCapAdd`, `auxHpMult` + `ext.ablativePlatingDurability` for Perks only).
- Keep the **44 identity/flag/reserved fields** non-modifiable.
- **Class-Aware Filtering (`UnitStatModifiersEditor.tsx`):** When editing a pilot's skills or perks (or filtering by a target unit class), default the modifier picker to stats applicable to that pilot's `PreferredUnitClass` (e.g., `cargoCapacity`/`harvestRatePerSec` for Harvesters; `healRatePerSec`/`maxHealSupply` for Repair/Command; `cryo*` for Cryo weapons; `special.aux*` for Command Ships), with an optional **"Show All 63 Live Stats"** toggle.

---

## 7. Database & Backend Implementation Plan

1. **Migration (`backend/migrations/054_echelon_command_overhaul.sql`):**
   - Update `spa_pilot_ranks`:
     - Set caps: `grand_admiral` & `admiral` (`1/1/1`, shared Admiral-tier fleet cap = `1`), `captain` (`1/1/2`), `commander` (`1/4/8`), `lieutenant` & `ensign` (unlimited / `0`).
     - Add `command_scope` (`fleet`, `battalion`, `squad`, `squad_fallback`, `self`) and `allowed_doctrine_layers` (`text[]` or JSONB) to support multi-layer slotting for Commanders (`macro`, `formation`, `targeting`, `tactical`, `base_loop`), Captains & Lieutenants (`formation`, `targeting`, `tactical`, `base_loop`), Admirals (`macro`, `base_loop`), and Ensigns (`base_loop`).
   - Update `spa_catalog_doctrines`:
     - Add `macro_resource_tier` (nullable/smallint) for `gatekeep_resource_node`.
     - Seed/normalize the 8 unified `macro` objectives and the 3 unit-dependent base loops (`harvester_loop`, `repair_loop`, `skirmish_nearest`).
   - Update `spa_catalog_skills`:
     - Update `trigger_type` check constraint/enum to the 19-trigger catalog (migrating any legacy `on_flagship_threatened` rows to `on_flagship_hull_critical`).
   - **Existing Fleet Cleanup Pass:** Run a deterministic SQL cleanup on `spa_player_fleet_pilots` to unslot (delete) excess conflicting officers that violate the new rank caps (preserving the earliest valid slot by rank priority, battalion, squad, ship index so primary officers remain docked and duplicates return to Barracks).
2. **Models & DB Layer (`backend/internal/models/pilot.go`, `backend/internal/db/pilot_db.go`):**
   - Add `CommandScope`, `AllowedDoctrineLayers`, and `MacroResourceTier` to catalog models and `SPACache.PilotCatalog` snapshot cloning.
   - Update `ValidatePlayerFleetPilots` to enforce the new dynamic caps, validate multi-layer kit doctrine bindings per rank, and return **per-slot validation errors** (`battalion`, `squad`, `shipIndex`, `reason`) in addition to fleet-level errors.
3. **60Hz Simulation (`backend/internal/game/spacePiratesArena/spa_pilot_brain.go`, `spa_ai.go`, `spa_room.go`):**
   - Refactor `HydrateSquadBrain` + add `HydrateFactionEchelons` / `HydrateBattalionEchelons` to resolve echelon presence, `FullChainOfCommand`, Admiral `fleet_perk` gating (living Commander required), Captain `battalion` perks, random Lieutenant XO selection, squad-local Commander behavioral weights, and the 3-tier Squad-Cohesive Base Loop fallback (including mixed Harvester+Repair priority).
   - Enforce `PreferredUnitClass` gating on all Skills and Perks (emitter-side check for auras) while keeping doctrines and Chain of Command active on non-preferred hulls; strictly skip all perks on unpiloted drones (`PilotID == 0`).
   - Wire the 10 authoritative `spa_room.go` telemetry hooks into room-level/seat-level short tick-window flags consumed allocation-free inside `StepPilotSkills`.
   - Implement `gatekeep_resource_node` (by `MacroResourceTier`) and all 8 unified macros in `spa_ai.go`.

---

## 8. Frontend & Admin Studio Implementation Plan

1. **Fleet Validation (`src/utils/pilotFleetValidation.ts`):**
   - Mirror the updated `spa_pilot_ranks` caps (including shared 1 Admiral-tier / Fleet cap) and emit **per-slot error maps** keyed by `(battalion, squad, shipIndex)`.
2. **Fleet Dock Red-Glow Ineligibility UI (`src/components/common/fleetDock/PilotBayCard.tsx`, `src/components/spacePiratesArena/PilotFleetDockPanel.tsx`):**
   - Any bay slot flagged as invalid/ineligible renders a **glowing red portrait background** with a clear tooltip reason and **disables/locks Save Loadout** until the conflict is resolved.
3. **Echelon Readiness UI (`src/components/common/fleetDock/SquadEmergencePanel.tsx`):**
   - Replace the old single-squad 5/5 checklist with an **Echelon Readiness View** showing:
     - Active Squad `macro` source (Admiral / Commander / Base Loop).
     - Active Tactical layers source (Commander / Captain / Random LT fallback / Base Loop).
     - Linked Battalion Captain perk status & Fleet Admiral `fleet_perk` link status (highlighting whether a Commander is slotted to receive it).
     - Fleet `FullChainOfCommand` readiness (Admiral + ≥1 Captain).
     - Visual indicator when a pilot is slotted in a non-preferred hull (Skills/Perks inactive; Doctrines/Rank active).
4. **Admin Studio (`src/components/admin/pilotCreator/` & `src/components/admin/UnitStatModifiersEditor.tsx`):**
   - `RanksCatalogEditor.tsx`: Edit `command_scope`, `allowed_doctrine_layers`, and updated caps.
   - `PilotInspectorPane.tsx`: Allow multi-layer doctrine slotting according to rank `allowed_doctrine_layers` (Commander: 4+base; Captain/LT: 3+base; Admiral: macro+base; Ensign: base).
   - `DoctrinesCatalogEditor.tsx`: Support the finite 8-objective unified `macro` list + `macroResourceTier` selector for `gatekeep_resource_node`.
   - `SkillsCatalogEditor.tsx` & `PerksCatalogEditor.tsx`: Expose the 19-trigger dropdown for Skills and integrate class-aware `UnitStatModifiersEditor` filtering (defaulting to `PreferredUnitClass` stats with a **"Show All 63 Live Stats"** toggle).

---

## 9. Verification & Documentation Checklist

- [ ] Migration `054_echelon_command_overhaul.sql` applies cleanly and deterministically kicks conflicting duplicate officers from `spa_player_fleet_pilots`.
- [ ] Backend unit tests verify: (a) 1 Admiral/Fleet, 1 Captain/Bn, 1 Commander/Sq caps; (b) Admiral's own squad requires Commander for `fleet_perk`s; (c) Captain has no `macro` and projects battalion perks to piloted units only; (d) random Lieutenant fallback + 3-tier base loop priority (Harvester > Repair > Skirmish); (e) drones receive zero perks; (f) Skills/Perks gate on `PreferredUnitClass` while doctrines/rank persist; (g) all 19 skill triggers fire cleanly with zero 60Hz allocations.
- [ ] Frontend build (`npm run build` / TypeScript check) passes with glowing red portrait validation and locked Save Loadout on invalid slots.
- [ ] Update `REPO_MAP.md` (adding `054_echelon_command_overhaul.sql` and any new modules) and update `PILOT_AI_SYSTEM.md` to reflect the finalized Echelon Command architecture.
