# CLI Handoff Spec: Officer & Pilot Doctrine Expansion + Admin Console Wiring

> **Scope:** Expand `public.spa_catalog_doctrines` across Ranks 1–6 (**22 new pilot/officer doctrines**, activating all 13 previously unused schema enums), wire live execution handlers in `spa_ai.go`, and ensure full integration in the **Rank & Catalog** section of the Admin Console.  
> **Prerequisite:** `backend/migrations/031_spa_drone_fallback_behaviors.sql` (class-locked drone fallbacks).

---

## 1. Database Migration: `backend/migrations/032_spa_officer_doctrine_expansion.sql`

Insert all 22 doctrines into `public.spa_catalog_doctrines` using `ON CONFLICT (slug) DO UPDATE`, with `is_ensign_default = FALSE` and `is_drone_fallback = FALSE`.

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

## 2. 60Hz AI Execution Verification (`backend/internal/game/spacePiratesArena/spa_ai.go`)

Audit and ensure every newly activated enum value executes distinct behavior rather than falling through to `default`:

1. **Formations (`formation_shape`):**
   - `column`: Tight nose-to-tail file (`localX = -rank * spacing`, `localY = 0`).
   - `skirmish_spread`: Wide staggered grid/arc using `spacing_px` (`110px`) to minimize splash/cryo overlap.
   - `diamond`: 4-point symmetric diamond around the squad leader/anchor (front, left, right, rear).
2. **Targeting (`target_priority`):**
   - `highest_dps`: Score hostile targets in range by effective DPS (`damage / cooldown`).
   - `ally_base_defense`: Prioritize hostiles actively damaging or within threat radius of `PrimaryAnchor` (Flagship $\rightarrow$ `corner_base`).
   - `focus_leader_target`: Lock onto the squad leader's current `TargetEntityID` if alive and in range; fall back to `lowest_hp`.
3. **Tactical Maneuvers (`tactical_maneuver`):**
   - `flank_left` / `flank_right`: Offset approach vector by `-flank_angle_deg` / `+flank_angle_deg` relative to the target's facing/axis.
4. **Utility `base_loop` Anchor Lock:**
   - `ensign_harvester_escort_loop`, `ensign_flagship_escort_loop`, and `ensign_base_defense_loop` must tether to their respective anchors (friendly harvesters, `PrimaryAnchor`, or home base) when no higher officer overrides them, and never drift into unanchored map-wide chasing.

---

## 3. Admin Console Wiring (Rank & Catalog Section)

Wire the expanded doctrine catalog cleanly into the SPA Admin Dashboard so zero values are hardcoded in React/TypeScript:

1. **Rank Overview Table (`spa_pilot_ranks` + `spa_catalog_doctrines`):**
   - Compute per-rank doctrine counts dynamically from the backend response (`min_rank_order`), separating:
     - **Pilot/Officer Doctrines** (`is_ensign_default = FALSE && is_drone_fallback = FALSE`)
     - **Degraded Defaults** (`is_ensign_default = TRUE`)
     - **Drone Fallbacks** (`is_drone_fallback = TRUE`)
   - Clicking a rank row filters the Doctrine Catalog table below to that `min_rank_order` / `brain_layer`.
2. **Doctrine Catalog Filter & Grouping:**
   - Add quick filter pills for **All**, **ENS (`base_loop`)**, **LT (`formation`)**, **CDR (`targeting`)**, **CAPT (`tactical`)**, **ADM (`macro`)**, **GADM (`macro`)**, **Degraded Defaults**, and **Drone Fallbacks**.
   - Display a badge on `is_ensign_default` (`Degraded Default`) and `is_drone_fallback` (`Drone Fallback`) rows so admins can distinguish them at a glance.
3. **Admin Doctrine Creator / Editor Modal:**
   - Populate all `<select>` dropdowns strictly from the full schema-allowed enum lists:
     - `brain_layer`: `base_loop`, `formation`, `targeting`, `tactical`, `macro`
     - `formation_shape`: `none`, `wedge`, `line`, `column`, `echelon`, `guard_ring`, `phalanx`, `skirmish_spread`, `diamond`
     - `formation_placement`: `vanguard`, `center`, `rear`, `flank_left`, `flank_right`, `anchor`
     - `target_priority`: `nearest_threat`, `lowest_hp`, `highest_dps`, `harvesters`, `cargo_carriers`, `flagship`, `enemy_base`, `ally_base_defense`, `ally_harvester_escort`, `healers`, `focus_leader_target`
     - `tactical_maneuver`: `hold_engage`, `flank_left`, `flank_right`, `pincer_flank`, `kite_standoff`, `brawl_dive`, `disengage_regroup`, `screen_intercept`
     - `macro_objective`: `balanced_skirmish`, `economic_harvest`, `cargo_raid`, `base_siege`, `home_defense`, `escort_convoy`, `flagship_spearhead`, `map_control`
   - Enforce schema numeric bounds in form validation:
     - `aggression`, `caution`, `cohesion_weight`, `disengage_hp_pct`: `0.0` – `1.0`
     - `engagement_range_mult`: `> 0.0` – `3.0`
     - `flank_angle_deg`: `0.0` – `180.0`
     - `spacing_px`: `0.0` – `500.0`
   - Expose read-only or guarded toggles for `is_ensign_default` and `is_drone_fallback` (preventing admins from accidentally deleting or duplicating the unique `is_ensign_default` per layer).

---

## 4. Verification Checklist

- [ ] `032_spa_officer_doctrine_expansion.sql` applies cleanly to `spacetactics` (total seeded rows in `spa_catalog_doctrines`: 29 original + 8 drone fallbacks from `031` + 22 new = **59 rows**).
- [ ] Admin Console Rank Overview dynamically displays updated per-rank counts (ENS: 11 personal + 4 degraded, LT: 8, CDR: 10, CAPT: 8, ADM: 7, GADM: 3, plus 8 Drone Fallbacks).
- [ ] Admin Doctrine Creator/Editor renders and saves all 13 newly activated enum values without validation errors.
- [ ] Player-facing pilot loadout pickers show all 22 new doctrines gated by `min_rank_order <= pilot.rank_order` and still exclude `is_drone_fallback = TRUE`.
- [ ] `column`, `skirmish_spread`, `diamond`, `flank_left`, `flank_right`, `highest_dps`, `ally_base_defense`, and `focus_leader_target` execute distinct behaviors in 60Hz Arena matches.
