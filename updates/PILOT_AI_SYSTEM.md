# Pilot & Pilot Rank AI Behavior System

End-to-end architecture reference for Fleet's Mercy's data-driven **Pilot & 5-Layer Rank AI System** across PostgreSQL, Go backend services, the 60Hz Arena simulation loop, and the React/WebGL2 frontend.

---

## 1. Core Architectural Principles

1. **Strict Chassis-vs-Brain Split:**
   - **Ship Chassis (`spa_unit_configs`)** owns physical stats (HP, shields, speed, weapons, fleet cap, cargo, extended flight/sensor/thermal stats).
   - **Pilots (`spa_pilots`)** own **AI behavior (doctrines), active combat skills, passive/aura/chain perks, Command Ship auxiliary capacity, identity/artwork, and signature cosmetic kits**. Pilot CCG cards never display ship chassis stats.
2. **100% Database-Driven (Zero Hardcoding):**
   - Ranks, roster caps, doctrines, skills, perks, evolution trees, packs, and dismantle yields live in PostgreSQL and load into a thread-safe in-memory snapshot (`db.SPACache.PilotCatalog`).
   - Zero hardcoded fallback AI presets exist in Go—unpiloted ships and degraded officer layers fall back strictly to DB-configured `is_drone_fallback` or `is_ensign_default` rows.
3. **Protect the 60Hz Loop:**
   - The 16ms simulation tick never queries PostgreSQL and never parses JSONB. All pilot rules are resolved once at squad spawn (and surgically on officer death) into flat, allocation-free structs (`PilotBrainRuntime`, `PilotSkillRuntime`).
4. **Anti-Sniping Wire Secrecy:**
   - `RankSlug` and `RankOrder` are **strictly server-only** in `PilotBrainRuntime` and are never serialized into 60Hz FlatBuffers snapshots so opponents cannot trivially inspect and snipe specific officers from packet data.

---

## 2. System Data Flow

```mermaid
flowchart LR
    DB[(PostgreSQL\nspa_pilot_* tables)] -->|Startup / Admin Mutation| Cache[db.SPACache.PilotCatalog\nImmutable Snapshot]
    Cache -->|GET /api/arena/sp/pilots/catalog\nETag JSON| Client[React Frontend\nBarracks / Fleet Dock / Admin Studio]
    Client -->|PUT /api/arena/sp/fleet/pilots\n40-slot validated TX| DB
    Cache -->|Room Snapshot at Match Start| Spawn[HydrateSquadBrain\nSpawn & Officer Death]
    Spawn --> Brain[Unit.Brain + Unit.Skills\nFlat 60Hz Structs]
    Brain -->|60Hz Tick| Skills[StepPilotSkills\nTriggers / Buffs / Aux Spawns]
    Brain -->|60Hz Tick| AI[StepAI\nFormations / Targeting / Maneuvers / Macro]
    AI -->|Pure FlatBuffers WS\nRank fields omitted| Client
```

---

## 3. Ranks & the 5-Layer Hierarchical Brain

A pilot's **Rank** (`spa_pilot_ranks`) determines:
- Which single **AI Brain Layer** that pilot governs (`brain_layer`),
- Their **Chain of Command** tier bucket (`chain_tier_group`),
- Fleet composition caps (`max_per_squad`, `max_per_battalion`, `max_per_fleet`),
- Command Ship authority (`can_pilot_command_ship`, `is_admiral_tier`), and
- Whether pilots can evolve into that rank (`can_evolve_into` — strictly blocked for `grand_admiral` in both UI and DB).

### The 6 Ranks & 5 Brain Layers

| Order | Rank | `chain_tier_group` | Owned `brain_layer` | Dictated AI Controls | Special Authority |
|---:|---|---|---|---|---|
| 1 | **Ensign** | `ensign` | `base_loop` | Personal `disengageHpPct`, `engagementRangeMult`, base `aggression`/`caution`/`cohesionWeight` | Personal loop only; no squad-wide layer authority |
| 2 | **Lieutenant** | `lieutenant` | `formation` | `formationShape`, `formationPlacement`, `spacingPx` (+ shared blend weights) | Governs squad formation geometry |
| 3 | **Commander** | `commander` | `targeting` | `targetPriority` (+ shared blend weights) | Governs squad target selection |
| 4 | **Captain** | `captain` | `tactical` | `tacticalManeuver`, `flankAngleDeg`, `disengageHpPct`, `engagementRangeMult` (+ shared blend weights) | Governs squad combat maneuvers & retreat/range posture |
| 5 | **Admiral** | `admiral` | `macro` | `macroObjective` (+ shared blend weights) | `is_admiral_tier`, `can_pilot_command_ship`, deploys persistent Command Ship auxiliaries |
| 6 | **Grand Admiral** | `admiral` | `macro` | `macroObjective` (+ shared blend weights) | Apex Admiral tier; `can_evolve_into = FALSE` (pack/grant-exclusive) |

### Single-Layer Rule & Shared Behavioral Blending
- **Each pilot doctrine dictates only its own `brain_layer`:** An officer pilot equips doctrines matching `base_loop` or their rank's own `brain_layer` (never another officer's layer).
- **Shared behavioral weights:** `aggression`, `caution`, and `cohesionWeight` are blended evenly across the ship's personal `base_loop` doctrine plus all active (non-degraded) officer layer doctrines (`EffectiveAggression`, `EffectiveCaution`, `EffectiveCohesion`).
- **Degraded Officer Defaults (`is_ensign_default = TRUE`):** PostgreSQL stores one default fallback doctrine per brain layer (`EnsignDefaultsByLayer[layer]`). Whenever a squad lacks a living officer for a layer—or that officer is destroyed mid-match—that layer uses its DB default (`*Degraded = true`).
- **Drone Fallbacks (`is_drone_fallback = TRUE`):** Unpiloted ships (`PilotID == 0`) or solo Admiral auxiliaries resolve their hull's `defaultBaseLoopSlug` from `spa_catalog_doctrines` (falling back to `EnsignDefaultsByLayer["base_loop"]`). Drone fallbacks are excluded from player/admin pilot loadout pickers.

---

## 4. Backend Architecture (`backend/`)

### Database Schema (`backend/internal/db/pilot_db.go` & `pilot_ccg_db.go`)
- **`spa_pilot_ranks`:** Rank definitions, brain layer mapping, caps, metallic colors, SVG symbol keys.
- **`spa_catalog_doctrines`:** Tier-gated AI doctrines (`brain_layer`, `min_rank_order`, `is_ensign_default`, `is_drone_fallback`, behavioral sliders, layer-specific enums).
- **`spa_catalog_skills`:** Tier-gated active skills (`trigger_type`, `scope_type`, `threshold_pct`, `radius`, `duration_sec`, `cooldown_sec`, `modifiers` JSONB).
- **`spa_catalog_perks`:** Tier-gated passives (`perk_category`: `class_affinity`, `personal_passive`, `squad_aura`, `chain_of_command`, `fleet_perk`; `requires_preferred_class`, `requires_full_chain`, `scope_type`, `modifiers` JSONB).
- **`spa_pilots` + join tables (`spa_pilot_kit_doctrines`, `spa_pilot_kit_skills`, `spa_pilot_kit_perks`):** Pilot identity, faction, rank, preferred hull, placement preference, Command Ship aux cap/class, MinIO artwork keys, framing JSON, color overrides, bound `cosmetic_kit_id`, and ordered kit bindings (`slot_order`).
- **`spa_pilot_evo_trees`:** Linear upward promotion edges (`source_pilot_id → target_pilot_id`, `dupe_cost`, `resource_costs` JSONB). DB triggers enforce upward rank jumps and prohibit evolving into `grand_admiral`.
- **`spa_player_fleet_pilots`:** Player's 40-slot fleet assignments (`2 battalions × 4 squads × 5 ships`).

### Thread-Safe In-Memory Cache
- `queryPilotCatalogSnapshot()` loads all 7 catalog domains from PostgreSQL into `SPACache.PilotCatalog`.
- `SnapshotPilotCatalog()` returns a deep copy (`models.ClonePilotCatalogSnapshot`) under `SPACache.Mu.RLock()` for handlers and room initialization.
- Every admin CRUD mutation (`UpsertPilotWithKit`, `UpsertPilotWithKitAndCosmetic`, `SavePilotBatchTx`, `UpsertCatalogDoctrine/Skill/Perk`, `UpsertPilotRank`, `UpsertPilotEvoEdge`, deletes) calls `ReloadPilotCatalogCache()` after commit.

### HTTP API Surface
- **Admin (`backend/internal/api/pilot_admin_handlers.go` — House Admin gated):**
  - `GET /api/admin/arena/sp/pilots/catalog`
  - `GET/POST/PUT/DELETE /api/admin/arena/sp/pilots` (supports atomic inline `cosmeticKit` upsert via `UpsertPilotWithKitAndCosmetic`)
  - `POST/PUT /api/admin/arena/sp/pilots/batch` (single-TX 5-rank squad + linear evo tree creation)
  - `PUT /api/admin/arena/sp/pilots/ranks`, `POST/PUT/DELETE .../doctrines`, `.../skills`, `.../perks`, `.../evo`, `.../packs`, `PUT .../dismantle-yields`, `GET/POST .../inventory`
- **Player (`pilot_player_handlers.go` & `pilot_ccg_handlers.go`):**
  - `GET /api/arena/sp/pilots/catalog` (weak-ETag cached, enabled records only, separates `droneFallbacksBySlug` and `ensignDefaultsByLayer`)
  - `GET/POST/PUT /api/arena/sp/fleet/pilots` — validates and atomically replaces the 40-slot roster via `SavePlayerFleetPilotsTx`
  - `GET /api/arena/sp/pilots/inventory`, `POST .../packs/open`, `POST .../dismantle`, `POST .../evolve`

### Fleet Roster Validation (`ValidatePlayerFleetPilots`)
Enforced identically on both backend (`pilot_db.go`) and frontend (`pilotFleetValidation.ts`):
- Maximum 40 slots (`battalion 1..2`, `squad 1..4`, `ship 0..4`).
- **Zero duplicate `pilot_id`** across the entire 40-slot fleet (each unique pilot can only fly one ship).
- Per-squad, per-battalion, and per-fleet caps read dynamically from `spa_pilot_ranks`.
- **Shared Admiral-tier caps** computed dynamically across all ranks with `is_admiral_tier = true` (e.g., max 1 Admiral-tier per squad/battalion, max 2 per fleet, max 1 Grand Admiral per fleet).
- **Command Ship lock:** hulls with `is_command_ship = true` require a pilot whose rank has `can_pilot_command_ship = true`.
- Base hulls and disabled/unknown/unowned pilots are rejected.

---

## 5. 60Hz Gameplay Simulation (`backend/internal/game/spacePiratesArena/`)

### A. Spawn Hydration (`HydrateSquadBrain` in `spa_pilot_brain.go`)
When a squad spawns into an `ArenaRoom`:
1. **Immutable Baseline Capture (`CaptureChassisBase`):** Each ship snapshots its raw `spa_unit_configs` stats into `u.ChassisBase` so passive perks, officer-death re-hydration, and temporary skill buffs never suffer floating-point drift.
2. **Officer Layer Ownership & Squad Leadership:**
   - Scans all living non-base members of the squad.
   - Assigns each officer brain layer (`formation`, `targeting`, `tactical`, `macro`) to the highest-`RankOrder` living pilot whose `rank.BrainLayer` matches that layer.
   - Selects the **Squad Leader** deterministically: highest `RankOrder` → combat ship over harvester/repair → highest `WeightClass` → lowest `SlotOffset` → lowest `SeqID`. Compacts wingmen `SlotOffset`s (`1..N`).
   - Computes **`FullChainOfCommand`** = `true` when all 5 distinct `chain_tier_group` values (`ensign`, `lieutenant`, `commander`, `captain`, `admiral`) are simultaneously alive in the squad.
3. **Doctrine Resolution & Weight Blending:**
   - Each officer layer resolves its owner's first enabled doctrine for that layer (`resolveLayerDoctrine`), or falls back to `EnsignDefaultsByLayer[layer]` (`*Degraded = true`).
   - Each individual ship resolves its own `base_loop` doctrine (or `resolveDroneBaseLoopDoctrine` if unpiloted).
   - Computes `EffectiveAggression`, `EffectiveCaution`, `EffectiveCohesion` across personal `base_loop` + non-degraded officer layers.
   - Sets `u.Formation` and `u.Doctrine` (`projectBrainToDoctrineKey`) for movement and targeting subsystems.
4. **Passive Perks & Generic Unit Stat Modifier Engine (`applyPassiveModifiersToUnit`):**
   - Collects all active `squad`-scoped perks (squad auras & `chain_of_command` perks) across living squadmates plus each ship's own `self` and `command_auxiliaries` perks.
   - Gates perks by `RequiresPreferredClass` (`u.UnitType == pilot.PreferredUnitClass`) and `RequiresFullChain` (`fullChain`). *(Note: `fleet_perk` / `scope_type = fleet` is intentionally skipped during current squad-scoped phases.)*
   - Resets stats to `ChassisBase` and applies modifiers deterministically in **3 passes** (`percent` → `flat` → `set` / `bool` / `enum`) across core vitals, weapons, flight, sensors/stealth, logistics, and special accumulators (`HullRegenAdd`, `DamageTakenMult`, `CooldownReductionPct`, `AuxCapAdd`, `AuxHPMult`).
   - Clamps tuning bounds, syncs vitals, and saves the post-perk snapshot into **`u.BakedBase`**.
5. **Skill Hydration (`hydrateUnitSkills`):**
   - Copies up to **`MaxPilotRuntimeSkills = 4`** enabled skills (up to `16` modifiers each) into the ship's inline fixed-size `PilotSkillRuntime` array.
   - Converts `CooldownSec` and `DurationSec` into exact 60Hz ticks, applying `CooldownReductionPct` (clamped at 75% max reduction / `0.25` minimum scale).

### B. Surgical Officer Death Degradation & Succession (`HandlePilotDeathAndSuccession`)
When a squad member is destroyed:
- Calls `HydrateSquadBrain` on the remaining living squad members.
- **Surgical degradation:** Only the dead officer's brain layer degrades to `EnsignDefaultsByLayer[layer]` (`*Degraded = true`). Every surviving officer's layer remains intact.
- **Succession:** Leadership automatically transfers to the next highest-ranking living officer (re-compacting wingman formation slots).
- **Perk & Chain Recalculation:** If the dead pilot broke `FullChainOfCommand` or carried a `squad_aura` perk, surviving ships cleanly recompute `BakedBase` from `ChassisBase` without altering current HP percentages (only clamping if max HP dropped).
- **Cooldown Preservation:** Because `wasHydrated == true`, `updateSkillCooldownCaps` adjusts cooldown caps for any CDR changes without resetting currently ticking skill cooldowns.

### C. 60Hz Active Skill Execution (`StepPilotSkills`)
Runs every simulation tick:
1. **Restore & Tick Regen:** Any unit with `ActiveSkillModDirty == true` restores its live stats from `u.BakedBase` before re-applying active buffs (guaranteeing zero compounding drift). Resets `TempDamageTakenMult` and `BypassShieldRegenDelay`, and ticks passive `HullRegenAdd / 60`.
2. **Deterministic Emitter Order:** Collects all living units with `u.Skills.Count > 0` and sorts by `SeqID` so `set`/`bool` modifiers resolve identically regardless of Go map iteration order.
3. **Cooldown, Duration & Trigger Evaluation:**
   - **10 Trigger Types:** `on_cooldown`, `on_low_shield`, `on_low_hull`, `on_enemy_in_range`, `on_squad_engaged`, `on_ally_low_hp`, `on_kill` (within 15 ticks), `on_cargo_full`, `on_flagship_threatened`, `on_spawn`.
   - **7 Target Scopes:** `self`, `squad`, `radius_allies`, `battalion`, `command_auxiliaries` (matching `OwnerAdmiralPilotID`), `radius_enemies`, `single_target` (`CachedTargetID`).
   - **Duration Skills (`DurationTicks > 0`):** Apply temporary stat modifiers each active tick (setting `ActiveSkillModDirty = true`), distribute `shieldBurstPct`/`hullRepairPct` smoothly over `DurationTicks`, and set `BypassShieldRegenDelay = true` for positive `shieldRegenRate` buffs so shields regenerate during combat.
   - **Instant Skills (`DurationTicks == 0`):** Immediately apply `shieldBurstPct`, `hullRepairPct`, or `maxAmmo` replenishment.
   - **Auxiliary Deployment (`special.deployAuxiliary`):** Queued safely outside the `r.units` map loop and executed via `DeployAdmiralAuxiliaryLocked`.

### D. Persistent Admiral Command Ship Auxiliaries (`DeployAdmiralAuxiliaryLocked`)
- Requires a living Admiral-tier pilot (`IsAdmiralTier`) flying a Command Ship (`IsCommandShip`) with `CommandShipAuxUnitClass` and `EffectiveAdmiralAuxCap = CommandShipAuxCap + round(AuxCapAdd) > 0`.
- Spawns with `SquadID = 0` and `OwnerAdmiralPilotID = admiral.Brain.PilotID` so auxiliaries **persist independently if the Command Ship is destroyed** and count toward the Admiral's cap across Command Ship respawns.
- Hydrated via `HydrateSoloEnsignBrain` using DB fallback doctrines plus any Admiral `AuxHPMult` bonus.

### E. AI Steering, Targeting, Formations & Posture (`spa_ai.go`)
- **`StepAI`** consumes each ship's hydrated `u.Brain` every tick:
  - **Formation (`formation` layer):** `u.Formation` (`FormationShape`), `FormationSpacingPx`, and `LeaderPlacementPref` govern wingman slot geometry, leader cruise pacing, and squad leash behavior (`SquadLeashRadius`).
  - **Targeting (`targeting` layer):** `TargetPriority` + `u.Doctrine` (`projectBrainToDoctrineKey`) weight hostile target scoring (`nearest_threat`, `lowest_hp`, `highest_dps`, `harvesters`, `cargo_carriers`, `flagship`, `enemy_base`, `ally_base_defense`, `ally_harvester_escort`, `healers`, `focus_leader_target`).
  - **Tactical (`tactical` layer):** `TacticalManeuver` (`hold_engage`, `flank_left`, `flank_right`, `pincer_flank`, `kite_standoff`, `brawl_dive`, `disengage_regroup`, `screen_intercept`), `FlankAngleDeg`, `EffectiveDisengageHPPct()`, and `EffectiveRangeMult()` steer combat positioning and retreat thresholds.
  - **Macro (`macro` layer):** `MacroObjective` (`balanced_skirmish`, `economic_harvest`, `cargo_raid`, `base_siege`, `home_defense`, `escort_convoy`, `flagship_spearhead`, `map_control`) sets high-level strategic posture.
  - **Orphaned Leader Recovery:** `promoteOrphanedSquadLeaders` ensures every living squad retains a single leader ranked by `Brain.RankOrder` first.

---

## 6. Frontend Architecture (`src/`)

### A. Admin Pilot Creator & Catalog Workbench (`src/components/admin/pilotCreator/`)
- **Orchestrator (`SPAPilotCreatorPanel.tsx`):** Loads `/api/admin/arena/sp/pilots/catalog` and cosmetic kits, tracks dirty state & navigation guards (`useWorkspaceDirty`, `useNavigationGuard`), enforces rank-scoped kit filtering on rank changes, caps active equipped skills at 4, and handles atomic Pilot + Cosmetic Kit saves.
- **3-Column Studio (`studio/`):**
  - `PilotLibraryRail.tsx`: Search/faction/rank-filtered 2:3 card roster + single-TX 5-Rank Squad & Linear Evo Tree generator.
  - `PilotPreviewColumn.tsx`: Live CCG / Collector Art 2:3 card switcher, MinIO sprite & backdrop `TacticalMediaSlot`s (with AI alpha cutout), and frame/rail color overrides.
  - `PilotInspectorPane.tsx`: Tabbed inspector (`Identity`, `Framing`, `Cosmetics & Card` via `PilotCosmeticKitStudio`, `Combat Role` with Admiral-only aux config, `Comms`, and rank-gated `Doctrines`, `Skills`, `Perks`).
- **Linear Evolution Tree (`PilotEvoTreeTab.tsx`):** Visualizes promotion chains, enforces upward-only rank jumps and the `grand_admiral` cap, and edits duplicate/resource promotion costs.
- **Ranks & Master Catalogs (`catalog/`):**
  - `RanksCatalogEditor.tsx`: DB-driven rank caps, SVG insignia, metallic dual-tone colors, `canPilotCommandShip`, `canEvolveInto`.
  - `DoctrinesCatalogEditor.tsx`: Single-layer filtered controls (only exposes parameters belonging to the selected `brainLayer`, sanitizing cross-layer fields on switch/save), plus guarded `Ensign Default` and `Drone Fallback` flags.
  - `SkillsCatalogEditor.tsx` & `PerksCatalogEditor.tsx`: DB-driven `UnitStatModifiersEditor` (reads `unitModifierRegistry` from server) with client-side range and non-empty modifier validation.

### B. Player Barracks, Collection & Fleet Docking
- **Cards (`PilotCcgCard.tsx`, `PilotCollectorCard.tsx`):** Render 4-zone 2:3 tactical cards and 4-layer collector art using DB-driven rank medallions, faction crests, portraits, framing transforms, and signature cosmetic kits—never exposing hull stats.
- **Barracks (`src/components/barracks/BarracksView.tsx` & `pilotLibrary/`):** Collection browsing, pack opening, duplicate dismantling, linear promotion (`PilotInspectEvoModal.tsx`), and cosmetic kit inspection.
- **Fleet Docking & Pre-Match Emergence (`PilotFleetDockPanel.tsx`, `FleetDockCard.tsx`, `SquadEmergencePanel.tsx`, `src/utils/pilotFleetValidation.ts`):**
  - Lets players slot owned pilots into their 2×4×5 (40-ship) fleet via `PilotEnlistmentModal.tsx`.
  - Runs `validateFleetPilots` live against `spa_pilot_ranks` caps and Command Ship locks before saving to `/api/arena/sp/fleet/pilots`.
  - Computes `SquadSynergySummary` in real time so players see all 5 active vs. degraded brain layers, squad leader, `5/5 Full Chain of Command` status, preferred-hull affinities, active skills, and Admiral auxiliaries before launching into a 60Hz Arena or Campaign match.
