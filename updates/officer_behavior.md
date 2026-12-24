# CLI Handoff Spec: Officer & Pilot Doctrine Expansion + Admin Console Wiring

> **Scope:** Expand `public.spa_catalog_doctrines` across Ranks 1–6 (**22 new pilot/officer doctrines**, activating all 13 previously unused schema enums), wire live hydration and execution handlers in `spa_pilot_brain.go` / `spa_ai.go`, and ensure full integration in the **Rank & Catalog** section of `SPAPilotCreatorPanel.tsx`.  
> **Prerequisite:** `backend/migrations/039_spa_drone_fallback_behaviors.sql` (class-locked drone fallbacks).

---

## 1. Database Migration: `backend/migrations/040_spa_officer_doctrine_expansion.sql`

Insert all 22 doctrines into `public.spa_catalog_doctrines` using `ON CONFLICT (slug) DO NOTHING` (idempotent, preserving Admin Console edits), with `is_ensign_default = FALSE`, `is_drone_fallback = FALSE`, `is_enabled = TRUE`, explicit `description` text, and `formation_shape = 'none'` on all non-`formation` layers.

### Rank 1 — Ensign (`ENS`, `min_rank_order = 1`, `brain_layer = 'base_loop'`) — 7 New Doctrines

| Slug | Display Name | Target Priority | Tactical Maneuver | Macro Objective | Placement | Aggr | Caut | Coh | Diseng HP | Range Mult | Flank° | Spacing |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `ensign_harvester_escort_loop` | Harvester Escort Loop | `ally_harvester_escort` | `screen_intercept` | `escort_convoy` | `vanguard` | 0.60 | 0.55 | 0.70 | 0.25 | 1.00 | 0° | 74px |
| `ensign_flagship_escort_loop` | Flagship Escort Loop | `ally_base_defense` | `screen_intercept` | `escort_convoy` | `anchor` | 0.60 | 0.50 | 0.75 | 0.20 | 1.00 | 0° | 72px |
| `ensign_base_defense_loop` | Base Defense Loop | `ally_base_defense` | `hold_engage` | `home_defense` | `anchor` | 0.55 | 0.50 | 0.75 | 0.15 | 1.05 | 0° | 72px |
| `ensign_cargo_hunter_loop` | Cargo Hunter Loop | `cargo_carriers` | `disengage_regroup` | `cargo_raid` | `vanguard` | 0.75 | 0.45 | 0.50 | 0.35 | 1.00 | 25° | 78px |
| `ensign_siege_hunter_loop` | Structure Hunter Loop | `enemy_base` | `hold_engage` | `base_siege` | `center` | 0.75 | 0.25 | 0.60 | 0.10 | 1.10 | 0° | 72px |
| `ensign_artillery_loop` | Artillery Standoff Loop | `highest_dps` | `kite_standoff` | `balanced_skirmish` | `rear` | 0.55 | 0.65 | 0.55 | 0.25 | 1.20 | 0° | 86px |
| `ensign_skirmisher_loop` | Recon Skirmisher Loop | `nearest_threat` | `flank_right` | `balanced_skirmish` | `flank_right` | 0.70 | 0.45 | 0.45 | 0.35 | 1.05 | 30° | 92px |

### Rank 2 — Lieutenant (`LT`, `min_rank_order = 2`, `brain_layer = 'formation'`) — 3 New Doctrines

| Slug | Display Name | Formation Shape | Placement | Target Priority | Tactical Maneuver | Macro Objective | Aggr | Caut | Coh | Diseng HP | Range Mult | Flank° | Spacing |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `lt_formation_column` | Breakthrough Column | `column` | `vanguard` | `nearest_threat` | `hold_engage` | `flagship_spearhead` | 0.70 | 0.35 | 0.85 | 0.15 | 1.00 | 0° | 58px |
| `lt_formation_skirmish_spread` | Flak Anti-AoE Spread | `skirmish_spread` | `center` | `nearest_threat` | `kite_standoff` | `balanced_skirmish` | 0.55 | 0.55 | 0.65 | 0.25 | 1.10 | 15° | 110px |
| `lt_formation_diamond` | 360° Diamond Escort | `diamond` | `anchor` | `ally_harvester_escort` | `screen_intercept` | `escort_convoy` | 0.55 | 0.55 | 0.90 | 0.20 | 1.00 | 0° | 72px |

### Rank 3 — Commander (`CDR`, `min_rank_order = 3`, `brain_layer = 'targeting'`) — 4 New Doctrines

| Slug | Display Name | Target Priority | Tactical Maneuver | Macro Objective | Placement | Aggr | Caut | Coh | Diseng HP | Range Mult | Flank° | Spacing |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `cdr_target_highest_dps` | Counter-Battery Suppression | `highest_dps` | `hold_engage` | `balanced_skirmish` | `center` | 0.70 | 0.40 | 0.70 | 0.20 | 1.10 | 0° | 74px |
| `cdr_target_base_defense` | Citadel Defense Interception | `ally_base_defense` | `screen_intercept` | `home_defense` | `anchor` | 0.65 | 0.45 | 0.80 | 0.15 | 1.05 | 0° | 72px |
| `cdr_target_harvester_escort` | Convoy Guardian | `ally_harvester_escort` | `screen_intercept` | `escort_convoy` | `vanguard` | 0.65 | 0.50 | 0.80 | 0.20 | 1.00 | 0° | 74px |
| `cdr_target_focus_leader` | Alpha-Strike Synchronizer | `focus_leader_target` | `hold_engage` | `flagship_spearhead` | `center` | 0.78 | 0.30 | 0.82 | 0.15 | 1.05 | 0° | 70px |

### Rank 4 — Captain (`CAPT`, `min_rank_order = 4`, `brain_layer = 'tactical'`) — 3 New Doctrines

| Slug | Display Name | Tactical Maneuver | Target Priority | Macro Objective | Placement | Aggr | Caut | Coh | Diseng HP | Range Mult | Flank° | Spacing |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `capt_tactical_hold_line` | Anchored Fire-Line | `hold_engage` | `nearest_threat` | `home_defense` | `center` | 0.55 | 0.55 | 0.92 | 0.15 | 1.10 | 0° | 74px |
| `capt_tactical_flank_left` | Port Envelopment | `flank_left` | `nearest_threat` | `balanced_skirmish` | `flank_left` | 0.78 | 0.35 | 0.75 | 0.20 | 1.00 | 55° | 78px |
| `capt_tactical_flank_right` | Starboard Envelopment | `flank_right` | `nearest_threat` | `balanced_skirmish` | `flank_right` | 0.78 | 0.35 | 0.75 | 0.20 | 1.00 | 55° | 78px |

### Rank 5 — Admiral (`ADM`, `min_rank_order = 5`, `brain_layer = 'macro'`) — 3 New Doctrines

| Slug | Display Name | Macro Objective | Target Priority | Tactical Maneuver | Placement | Aggr | Caut | Coh | Diseng HP | Range Mult | Flank° | Spacing |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `adm_macro_home_defense` | Iron Bastion Defense | `home_defense` | `ally_base_defense` | `screen_intercept` | `anchor` | 0.55 | 0.60 | 0.90 | 0.15 | 1.05 | 0° | 72px |
| `adm_macro_escort` | Armed Convoy Escort | `escort_convoy` | `ally_harvester_escort` | `screen_intercept` | `vanguard` | 0.55 | 0.60 | 0.88 | 0.25 | 1.00 | 0° | 76px |
| `adm_macro_balanced` | Theater Reserve Response | `balanced_skirmish` | `lowest_hp` | `hold_engage` | `center` | 0.68 | 0.45 | 0.82 | 0.25 | 1.05 | 15° | 76px |

### Rank 6 — Grand Admiral (`GADM`, `min_rank_order = 6`, `brain_layer = 'macro'`) — 2 New Doctrines

| Slug | Display Name | Macro Objective | Target Priority | Tactical Maneuver | Placement | Aggr | Caut | Coh | Diseng HP | Range Mult | Flank° | Spacing |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `gadm_macro_blitz` | Total Annihilation Blitz | `flagship_spearhead` | `focus_leader_target` | `brawl_dive` | `vanguard` | 0.90 | 0.20 | 0.95 | 0.10 | 0.95 | 15° | 68px |
| `gadm_macro_denial` | Iron Curtain Denial | `home_defense` | `highest_dps` | `kite_standoff` | `anchor` | 0.60 | 0.70 | 0.92 | 0.25 | 1.20 | 20° | 84px |

---

## 2. 60Hz Hydration & AI Execution Verification (`spa_pilot_brain.go`, `pilot.go`, `spa_ai.go`)

1. **Pilot Brain Hydration (`backend/internal/game/spacePiratesArena/spa_pilot_brain.go` & `backend/internal/models/pilot.go`):**
   - Propagate a piloted unit's equipped `base_loop` doctrine fields (`TargetPriority`, `TacticalManeuver`, `MacroObjective`, `FlankAngleDeg`, `SpacingPx`, `FormationPlacement`) into any degraded higher officer layers (`formDegraded`, `targDegraded`, `tactDegraded`, `macroDegraded`) — not only when `usedDroneFallback == true` (`PilotID == 0`). Without this, all 7 Rank-1 `base_loop` doctrines collapse to generic `ensign_default_*` defaults whenever no higher officer is alive.
   - Ensure `ClonePilotCatalogSnapshot` in `backend/internal/models/pilot.go` copies `DoctrinesBySlug` alongside `DoctrinesByID`.

2. **Formations (`formation_shape` in `computeFormationSlot`, `spa_ai.go`):**
   - `column`: Tight nose-to-tail file (`localX = -slotIdx * step`, `localY = 0`) — already implemented; verify spacing behavior.
   - `diamond`: 4-point symmetric diamond around the squad leader/anchor (flanks, front, rear) — already implemented.
   - `skirmish_spread`: Split out from degraded `"none"` into a distinct wide staggered grid/arc using `spacing_px` (`110px`) to minimize splash/cryo overlap.

3. **Targeting (`target_priority` in `selectHostileTargetWithCtx`, `spa_ai.go`):**
   - `highest_dps`: Score hostile targets in range by effective DPS (`DamagePerShot * TickRateHz / MaxCooldown`) — already implemented; verify weight.
   - `lowest_hp`: Score hostiles by lowest remaining hull+shield ratio so `cdr_target_lowest_hp`, `capt_tactical_brawl`, `adm_macro_balanced`, and `focus_leader_target` fallback execute distinctly.
   - `healers`: Prioritize hostile repair ships (`isRepairUnit(other)`).
   - `focus_leader_target`: Strongly lock onto the squad leader's current `CachedTargetID` if alive and in range; fall back to `lowest_hp`.
   - `ally_base_defense`: Prioritize hostiles actively damaging (`anchor.LastAttackerID == other.ID`) or within threat radius of the defended anchor. Disambiguate `ensign_flagship_escort_loop` (`macro_objective = 'escort_convoy'` → `PrimaryAnchor`: Flagship → `corner_base`) from `ensign_base_defense_loop` (`macro_objective = 'home_defense'` → stationary `corner_base` → `PrimaryAnchor` fallback).

4. **Tactical Maneuvers (`tactical_maneuver` in `engageTargetWithLOS`, `spa_ai.go`):**
   - `flank_left` / `flank_right`: Offset closing approach vector by `-flank_angle_deg` / `+flank_angle_deg` AND enforce consistent port/starboard in-range orbit direction (`FlankSide`).
   - Allow Rank-1 `base_loop` tactical maneuvers (`kite_standoff`, `brawl_dive`, `disengage_regroup`, `flank_left`, `flank_right`) to execute even when `TacticalDegraded` is true (using the hydrated `TacticalManeuver` and `FlankAngleDeg` from `baseDoc`).

5. **Utility `base_loop` Anchor Lock:**
   - `ensign_harvester_escort_loop`, `ensign_flagship_escort_loop`, and `ensign_base_defense_loop` must tether to their respective anchors (friendly harvesters, `PrimaryAnchor`, or home base) when no higher officer overrides them, and never drift into unanchored map-wide chasing.

---

## 3. Admin Console Wiring (`src/components/admin/SPAPilotCreatorPanel.tsx` & `backend/internal/db/pilot_db.go`)

Wire the expanded doctrine catalog cleanly into the existing **Ranks & Catalog** sub-tab (`subTab === 'catalog'`, split-pane `ranks` / `doctrines` views) so zero values are hardcoded in React/TypeScript:

1. **Rank Cards Overview (`catalogView === 'ranks'`, `spa_pilot_ranks` + `spa_catalog_doctrines`):**
   - Compute per-rank doctrine counts dynamically from the backend response (`minRankOrder`), matching `isDoctrineEligibleForRank`:
     - **Pilot/Officer Doctrines** (`!isDroneFallback && !(isEnsignDefault && brainLayer !== 'base_loop')` — includes `ensign_default_base_loop` as Rank 1 personal default)
     - **Degraded Defaults** (`isEnsignDefault && brainLayer !== 'base_loop'` — 4 officer-layer fallbacks)
     - **Drone Fallbacks** (`isDroneFallback` — 8 class-locked drone base loops)
   - Keep clicking a rank card editing that rank, and add a clickable doctrine-count pill/button on each rank card that jumps to `catalogView === 'doctrines'` pre-filtered to that `minRankOrder` / `brainLayer`.

2. **Doctrine Catalog Filter & Badges (`catalogView === 'doctrines'`):**
   - Add quick filter pills for **All**, **ENS (`base_loop`)**, **LT (`formation`)**, **CDR (`targeting`)**, **CAPT (`tactical`)**, **ADM (`macro`)**, **GADM (`macro`)**, **Degraded Defaults**, and **Drone Fallbacks**.
   - Display badges on `ensign_default_base_loop` (`Default Base Loop`), higher-layer `isEnsignDefault` (`Degraded Default`), and `isDroneFallback` (`Drone Fallback`) rows so admins can distinguish them at a glance.

3. **Inline Doctrine Creator / Editor Form (`catalogView === 'doctrines'`):**
   - Populate all `<TacticalSelect>` dropdowns strictly from the full schema-allowed enum lists (already defined in `SPAPilotCreatorPanel.tsx`):
     - `brainLayer`: `base_loop`, `formation`, `targeting`, `tactical`, `macro`
     - `formationShape`: `none`, `wedge`, `line`, `column`, `echelon`, `guard_ring`, `phalanx`, `skirmish_spread`, `diamond`
     - `formationPlacement`: `vanguard`, `center`, `rear`, `flank_left`, `flank_right`, `anchor`
     - `targetPriority`: `nearest_threat`, `lowest_hp`, `highest_dps`, `harvesters`, `cargo_carriers`, `flagship`, `enemy_base`, `ally_base_defense`, `ally_harvester_escort`, `healers`, `focus_leader_target`
     - `tacticalManeuver`: `hold_engage`, `flank_left`, `flank_right`, `pincer_flank`, `kite_standoff`, `brawl_dive`, `disengage_regroup`, `screen_intercept`
     - `macroObjective`: `balanced_skirmish`, `economic_harvest`, `cargo_raid`, `base_siege`, `home_defense`, `escort_convoy`, `flagship_spearhead`, `map_control`
   - Expose all previously missing schema fields in the editor form: `description`, `formationPlacement`, `aggression`, `caution`, `cohesionWeight`, `engagementRangeMult`, `flankAngleDeg`, and `isEnabled`.
   - Enforce schema numeric bounds in form validation before save:
     - `aggression`, `caution`, `cohesionWeight`, `disengageHpPct`: `0.0` – `1.0`
     - `engagementRangeMult`: `> 0.0` – `3.0`
     - `flankAngleDeg`: `0.0` – `180.0`
     - `spacingPx`: `0.0` – `500.0`
   - Expose guarded toggles for `isEnsignDefault` and `isDroneFallback` (preventing admins from deleting system fallbacks or duplicating the unique `is_ensign_default` per layer; also guard `is_drone_fallback` in `DeleteCatalogDoctrine` or surface safe confirmation).

---

## 4. Verification Checklist

- [ ] `040_spa_officer_doctrine_expansion.sql` applies cleanly to `spacetactics` (total seeded rows in `spa_catalog_doctrines`: 29 original from `030` + 8 drone fallbacks from `039` + 22 new = **59 rows**).
- [ ] Admin Console Rank Overview dynamically displays updated per-rank counts (ENS: 11 personal + 4 degraded, LT: 8, CDR: 10, CAPT: 8, ADM: 7, GADM: 3, plus 8 Drone Fallbacks).
- [ ] Admin Doctrine Creator/Editor renders, validates, and saves all fields and all 13 newly activated enum values without validation errors.
- [ ] Admin Pilot Kit Builder (`isDoctrineEligibleForRank`) exposes all 22 new doctrines gated by `minRankOrder <= rank.rankOrder` and `(brainLayer === 'base_loop' || brainLayer === rank.brainLayer)` while excluding `isDroneFallback` and higher-layer `isEnsignDefault`; player catalog (`GET /api/arena/sp/pilots/catalog`) excludes `is_drone_fallback = TRUE` and Barracks/Inspect views render assigned doctrines cleanly.
- [ ] `column`, `skirmish_spread`, `diamond`, `flank_left`, `flank_right`, `highest_dps`, `lowest_hp`, `healers`, `ally_base_defense`, `focus_leader_target`, and piloted Rank-1 `base_loop` anchor locks pass Go unit tests (`spa_pilot_brain_test.go`) and execute distinct behaviors in 60Hz Arena matches.
