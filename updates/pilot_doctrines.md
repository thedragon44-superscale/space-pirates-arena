# Pilot Behavior Doctrines (Ordered by Rank)

> **Source of Truth:** `public.spa_catalog_doctrines` & `public.spa_pilot_ranks` in `backend/migrations/030_spa_pilot_system.sql`.  
> **Rule:** A pilot may only equip doctrines where `min_rank_order <= pilot.rank_order`.  
> **Note:** This lists the **29 seeded doctrines** defined in migrations. Additional custom doctrines may exist at runtime in PostgreSQL if added via the Admin Dashboard.

---

## Rank & Brain Layer Overview

| Rank Order | Rank | Abbr | Brain Layer | Squad / Battalion / Fleet Cap | Seeded Doctrines |
| :---: | :--- | :---: | :--- | :---: | :---: |
| `1` | Ensign | `ENS` | `base_loop` | 5 / ∞ / ∞ | 4 personal + 4 degraded defaults |
| `2` | Lieutenant | `LT` | `formation` | 1 / 4 / 8 | 5 |
| `3` | Commander | `CDR` | `targeting` | 1 / 4 / 8 | 6 |
| `4` | Captain | `CAPT` | `tactical` | 1 / 4 / 8 | 5 |
| `5` | Admiral | `ADM` | `macro` | 1* / 1* / 2* | 4 |
| `6` | Grand Admiral | `GADM` | `macro` | 1* / 1* / 1 | 1 |

*\*Shared Admiral-tier cap (`is_admiral_tier = TRUE`): max 1 Admiral-tier pilot per squad/battalion, max 2 per fleet (at most 1 Grand Admiral).*

---

## Rank 1 — Ensign (`ENS`) · `base_loop`

### Personal Base-Loop Doctrines (4)

| Doctrine | Slug | Default | Description | Target Priority | Tactical Maneuver | Macro Objective | Formation / Placement | Aggr | Caut | Coh | Diseng HP | Range Mult | Flank° | Spacing |
| :--- | :--- | :---: | :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Standard Combat Loop** | `ensign_default_base_loop` | Yes | Default Ensign personal combat/harvest/survival protocol. | `nearest_threat` | `hold_engage` | `balanced_skirmish` | `none` / `center` | 0.55 | 0.35 | 0.45 | 0.15 | 1.00 | 0° | 72px |
| **Autonomous Harvest Loop** | `ensign_harvester_protocol` | No | Prioritizes resource extraction and cargo return while evading threats. | `ally_harvester_escort` | `disengage_regroup` | `economic_harvest` | `none` / `rear` | 0.20 | 0.75 | 0.35 | 0.30 | 0.90 | 0° | 80px |
| **Aggressive Intercept Loop** | `ensign_berserker_loop` | No | High-aggression close-quarters engagement with minimal retreat instinct. | `nearest_threat` | `brawl_dive` | `balanced_skirmish` | `none` / `vanguard` | 0.85 | 0.15 | 0.40 | 0.05 | 0.90 | 0° | 64px |
| **Field Triage Loop** | `ensign_support_protocol` | No | Maintains safe stand-off behind damaged allies for sustained repair. | `ally_harvester_escort` | `kite_standoff` | `escort_convoy` | `none` / `rear` | 0.25 | 0.70 | 0.75 | 0.25 | 1.05 | 0° | 76px |

### Degraded Officer-Layer Defaults (`min_rank_order = 1`, `is_ensign_default = TRUE`) (4)

Hydrated automatically when the squad has no living officer covering a higher brain layer.

| Doctrine | Slug | Brain Layer | Description | Target Priority | Tactical Maneuver | Macro Objective | Formation / Placement | Aggr | Caut | Coh | Diseng HP | Range Mult | Flank° | Spacing |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Loose Scatter (Degraded Formation)** | `ensign_default_formation` | `formation` | Fallback formation protocol when no Lieutenant is alive in the squad. | `nearest_threat` | `hold_engage` | `balanced_skirmish` | `none` / `center` | 0.50 | 0.40 | 0.25 | 0.15 | 1.00 | 0° | 84px |
| **Opportunistic Target (Degraded Targeting)** | `ensign_default_targeting` | `targeting` | Fallback targeting protocol when no Commander is alive in the squad. | `nearest_threat` | `hold_engage` | `balanced_skirmish` | `none` / `center` | 0.50 | 0.40 | 0.35 | 0.15 | 1.00 | 0° | 72px |
| **Direct Approach (Degraded Tactical)** | `ensign_default_tactical` | `tactical` | Fallback tactical protocol when no Captain is alive in the squad. | `nearest_threat` | `hold_engage` | `balanced_skirmish` | `none` / `center` | 0.55 | 0.35 | 0.35 | 0.15 | 1.00 | 0° | 72px |
| **Local Skirmish (Degraded Macro)** | `ensign_default_macro` | `macro` | Fallback macro protocol when no Admiral is alive in the squad. | `nearest_threat` | `hold_engage` | `balanced_skirmish` | `none` / `center` | 0.50 | 0.40 | 0.35 | 0.15 | 1.00 | 0° | 72px |

---

## Rank 2 — Lieutenant (`LT`) · `formation` (5)

| Doctrine | Slug | Description | Formation Shape | Placement | Target Priority | Tactical Maneuver | Macro Objective | Aggr | Caut | Coh | Diseng HP | Range Mult | Flank° | Spacing |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Spearhead Wedge** | `lt_formation_wedge` | Tight assault wedge concentrating forward firepower. | `wedge` | `vanguard` | `nearest_threat` | `hold_engage` | `balanced_skirmish` | 0.70 | 0.30 | 0.80 | 0.15 | 1.00 | 0° | 68px |
| **Broadside Line** | `lt_formation_line` | Wide firing line maximizing overlapping weapon arcs. | `line` | `center` | `nearest_threat` | `hold_engage` | `balanced_skirmish` | 0.60 | 0.40 | 0.85 | 0.20 | 1.10 | 0° | 78px |
| **Aegis Guard Ring** | `lt_formation_guard_ring` | Protective perimeter orbiting the squad anchor or convoy. | `guard_ring` | `anchor` | `ally_harvester_escort` | `screen_intercept` | `escort_convoy` | 0.45 | 0.65 | 0.90 | 0.25 | 0.95 | 0° | 74px |
| **Iron Phalanx** | `lt_formation_phalanx` | Dense armored wall shielding rear-line snipers and healers. | `phalanx` | `vanguard` | `nearest_threat` | `hold_engage` | `home_defense` | 0.55 | 0.60 | 0.95 | 0.20 | 0.95 | 0° | 62px |
| **Flanking Echelon** | `lt_formation_echelon` | Diagonal staggered wings built for sweeping flanking passes. | `echelon` | `flank_right` | `nearest_threat` | `flank_right` | `cargo_raid` | 0.75 | 0.35 | 0.75 | 0.20 | 1.05 | 35° | 82px |

---

## Rank 3 — Commander (`CDR`) · `targeting` (6)

| Doctrine | Slug | Description | Target Priority | Tactical Maneuver | Macro Objective | Formation / Placement | Aggr | Caut | Coh | Diseng HP | Range Mult | Flank° | Spacing |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Execution Focus-Fire** | `cdr_target_lowest_hp` | Coordinates squad volleys onto the weakest enemy hull in range. | `lowest_hp` | `hold_engage` | `balanced_skirmish` | `none` / `center` | 0.70 | 0.35 | 0.70 | 0.15 | 1.05 | 0° | 72px |
| **Economic Strangle** | `cdr_target_harvesters` | Prioritizes hostile harvesters to starve enemy resource flow. | `harvesters` | `hold_engage` | `cargo_raid` | `none` / `vanguard` | 0.80 | 0.25 | 0.65 | 0.20 | 1.05 | 0° | 72px |
| **Corsair Cargo Interdiction** | `cdr_target_cargo` | Hunts cargo-laden ships and contested drops across the arena. | `cargo_carriers` | `hold_engage` | `cargo_raid` | `none` / `vanguard` | 0.80 | 0.30 | 0.65 | 0.20 | 1.05 | 0° | 72px |
| **Decapitation Strike** | `cdr_target_flagship` | Locks onto enemy Command Ships and squad leads. | `flagship` | `hold_engage` | `flagship_spearhead` | `none` / `center` | 0.75 | 0.30 | 0.75 | 0.15 | 1.10 | 0° | 72px |
| **Citadel Siege Calibration** | `cdr_target_enemy_base` | Directs ordnance onto hostile Command Bases while screening threats. | `enemy_base` | `hold_engage` | `base_siege` | `none` / `center` | 0.75 | 0.25 | 0.75 | 0.10 | 1.10 | 0° | 72px |
| **Suppress Field Support** | `cdr_target_healers` | Eliminates hostile repair hulls before engaging frontline armor. | `healers` | `hold_engage` | `balanced_skirmish` | `none` / `center` | 0.70 | 0.35 | 0.70 | 0.20 | 1.05 | 0° | 72px |

---

## Rank 4 — Captain (`CAPT`) · `tactical` (5)

| Doctrine | Slug | Description | Tactical Maneuver | Target Priority | Macro Objective | Formation / Placement | Aggr | Caut | Coh | Diseng HP | Range Mult | Flank° | Spacing |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Pincer Flank Maneuver** | `capt_tactical_pincer` | Splits vector approaches around enemy arcs before closing. | `pincer_flank` | `nearest_threat` | `balanced_skirmish` | `none` / `flank_left` | 0.80 | 0.35 | 0.75 | 0.20 | 1.00 | 65° | 78px |
| **Standoff Kite Doctrine** | `capt_tactical_kite` | Maintains maximum weapon envelope and peels back from brawlers. | `kite_standoff` | `highest_dps` | `balanced_skirmish` | `none` / `rear` | 0.55 | 0.70 | 0.80 | 0.30 | 1.25 | 25° | 88px |
| **Shock Brawl Dive** | `capt_tactical_brawl` | Commits hard into point-blank engagement to shatter standoff lines. | `brawl_dive` | `lowest_hp` | `flagship_spearhead` | `none` / `vanguard` | 0.92 | 0.15 | 0.70 | 0.10 | 0.80 | 15° | 60px |
| **Hit-and-Fade Regroup** | `capt_tactical_disengage` | Executes disciplined tactical withdrawals to regenerate shields. | `disengage_regroup` | `cargo_carriers` | `cargo_raid` | `none` / `center` | 0.60 | 0.75 | 0.85 | 0.40 | 1.10 | 45° | 80px |
| **Intercept Screen** | `capt_tactical_screen` | Positions between hostile raiders and friendly harvesters/bases. | `screen_intercept` | `ally_harvester_escort` | `escort_convoy` | `none` / `vanguard` | 0.60 | 0.55 | 0.90 | 0.20 | 1.00 | 0° | 72px |

---

## Rank 5 — Admiral (`ADM`) · `macro` (4)

| Doctrine | Slug | Description | Macro Objective | Target Priority | Tactical Maneuver | Formation / Placement | Aggr | Caut | Coh | Diseng HP | Range Mult | Flank° | Spacing |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Flagship Spearhead** | `adm_macro_spearhead` | Drives decisive center-lane pushes anchored around the Command Ship. | `flagship_spearhead` | `flagship` | `brawl_dive` | `none` / `anchor` | 0.80 | 0.35 | 0.85 | 0.15 | 1.05 | 0° | 74px |
| **Armored Extraction Grid** | `adm_macro_economic` | Optimizes convoy security and resource field dominance. | `economic_harvest` | `ally_harvester_escort` | `screen_intercept` | `none` / `rear` | 0.45 | 0.65 | 0.85 | 0.25 | 1.00 | 0° | 78px |
| **Grand Citadel Siege** | `adm_macro_siege` | Coordinates sustained pressure against the opposing Command Base. | `base_siege` | `enemy_base` | `hold_engage` | `none` / `anchor` | 0.85 | 0.25 | 0.85 | 0.10 | 1.10 | 0° | 72px |
| **Corsair Commerce Raid** | `adm_macro_cargo_raid` | Hunts enemy economy lanes to capture dropped cargo. | `cargo_raid` | `cargo_carriers` | `pincer_flank` | `none` / `vanguard` | 0.85 | 0.35 | 0.75 | 0.25 | 1.05 | 45° | 80px |

---

## Rank 6 — Grand Admiral (`GADM`) · `macro` (1)

| Doctrine | Slug | Description | Macro Objective | Target Priority | Tactical Maneuver | Formation / Placement | Aggr | Caut | Coh | Diseng HP | Range Mult | Flank° | Spacing |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Sovereign Sector Control** | `gadm_macro_sovereign` | Grand Admiral supreme theater doctrine balancing economy, denial, and siege. | `map_control` | `focus_leader_target` | `pincer_flank` | `none` / `anchor` | 0.78 | 0.50 | 0.92 | 0.20 | 1.12 | 30° | 76px |

---

## Schema-Allowed Enum Values (Admin Doctrine Creator)

- **`brain_layer`:** `base_loop`, `formation`, `targeting`, `tactical`, `macro`
- **`formation_shape`:** `none`, `wedge`, `line`, `column`, `echelon`, `guard_ring`, `phalanx`, `skirmish_spread`, `diamond`
- **`formation_placement`:** `vanguard`, `center`, `rear`, `flank_left`, `flank_right`, `anchor`
- **`target_priority`:** `nearest_threat`, `lowest_hp`, `highest_dps`, `harvesters`, `cargo_carriers`, `flagship`, `enemy_base`, `ally_base_defense`, `ally_harvester_escort`, `healers`, `focus_leader_target`
- **`tactical_maneuver`:** `hold_engage`, `flank_left`, `flank_right`, `pincer_flank`, `kite_standoff`, `brawl_dive`, `disengage_regroup`, `screen_intercept`
- **`macro_objective`:** `balanced_skirmish`, `economic_harvest`, `cargo_raid`, `base_siege`, `home_defense`, `escort_convoy`, `flagship_spearhead`, `map_control`
- **Numeric bounds:** `aggression` (`0.0–1.0`), `caution` (`0.0–1.0`), `cohesion_weight` (`0.0–1.0`), `disengage_hp_pct` (`0.0–1.0`), `engagement_range_mult` (`>0.0–3.0`), `flank_angle_deg` (`0.0–180.0`), `spacing_px` (`0.0–500.0`)
