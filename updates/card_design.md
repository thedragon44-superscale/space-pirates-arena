# Space Pirates Arena — Pilot CCG Card Design Handoff

## 1. Core Design Philosophy (Non-Negotiable Rules)
* **Chassis vs. Brain Split:** Pilot cards do **NOT** have base hull HP, shields, speed, or weapons — those belong strictly to ship chassis (`unit_class`). Pilot cards govern **100% of unit & squad AI behavior**, active combat skills, passive stat modifiers, officer auras, and Command Ship auxiliary deployments.
* **Free Slotting + Preferred Hull Affinity:** Any rank can pilot any standard ship hull, **except** Command Ships (`battalion_command_ship`), which are strictly restricted to **Admiral** and **Grand Admiral** cards. Slotting a pilot into their `preferred_unit_class` activates their `class_affinity` perks; mismatched hulls forfeit those affinity perks.
* **Unique Card IDs & Deck Rules:** A full player fleet is **40 cards** (2 Battalions × 4 Squads × 5 Ships). **Zero duplicate `pilot_id`s** are allowed in a 40-card fleet. Different promotion tiers of the same lore character share a `lore_character_group` string but have distinct `pilot_id`s (meaning an Ensign version and a Captain version of the same character are distinct cards).
* **5-Layer Squad Brain + Surgical Degradation:** Each officer rank controls one brain layer for their 5-ship squad. When an officer dies in battle, **only** their brain layer degrades to generic Ensign protocol, the next highest living rank takes squad command (and shifts formation placement to their `formation_placement_pref`), and any **Full Chain of Command** buff strips immediately.
* **Zero In-Match Visual Rank Tells:** Rank badges, rarity borders, and kit icons are showcased on **Barracks / Collection / Pack / Evolution CCG cards**, never rendered on enemy ships during live 60Hz combat.

---

## 2. Rank Tiers, Rarity & Deck Caps (`spa_pilot_ranks`)

| Rank (`rank_slug`) | Abbr | `rank_order` | CCG Tier / Color | Squad Cap | Battalion Cap | Fleet Cap | Brain Layer Controlled | Command Ship? | Evolvable Into? |
| :--- | :---: | :---: | :--- | :---: | :---: | :---: | :--- | :---: | :---: |
| `ensign` | `ENS` | `1` | **D · Common** *(Slate)* | `5` | Unlimited | Unlimited *(min 14)* | `base_loop` (Personal combat/harvest/survival) | No | Yes |
| `lieutenant` | `LT` | `2` | **C · Uncommon** *(Emerald)* | `1` | `4` | `8` | `formation` (Squad formation shape & spacing) | No | Yes |
| `commander` | `CDR` | `3` | **B · Rare** *(Sky Blue)* | `1` | `4` | `8` | `targeting` (Target priority & focus-fire) | No | Yes |
| `captain` | `CAPT` | `4` | **A · Epic** *(Purple)* | `1` | `4` | `8` | `tactical` (Flank/kite/dive/disengage maneuvers) | No | Yes |
| `admiral` | `ADM` | `5` | **S · Legendary** *(Amber/Gold)* | `1`* | `1`* | `2`* | `macro` (Macro objective + Command Ship Auxiliaries) | **Yes** | Yes |
| `grand_admiral` | `GADM` | `6` | **SS · Apex** *(Rose/Prismatic)* | `1`* | `1`* | `1` | `macro` (+ Future Full-Fleet Perks) | **Yes** | **NO (Pack/Special Only)** |

*\*Admiral & Grand Admiral share the Admiral slot (`is_admiral_tier = true`): max 1 Admiral-tier card per squad/battalion, max 2 per fleet (at most 1 Grand Admiral).*  
***Full Chain of Command (5/5):** Active when a squad has 1 living pilot from each of the 5 `chain_tier_group` tiers: `ensign` + `lieutenant` + `commander` + `captain` + `admiral` (satisfied by either `admiral` or `grand_admiral`).*

---

## 3. Pilot Card Identity Fields (`spa_pilots`)

Every pilot card exposes these configurable fields:

| Variable | Type / Values | Card Design Role |
| :--- | :--- | :--- |
| `pilot_id` | Integer PK (unique per card/tier) | Unique deckbuilding identity |
| `slug` | Unique string (`kestrel_captain`) | Internal ID |
| `lore_character_group` | String (`vance_kestrel`) | Groups alternate/evolved cards of the same character |
| `name` | String (max 120) | Card title |
| `callsign` | String (max 64) | Subtitle / flavor banner |
| `bio` | Text | Flavor text on card inspection |
| `faction_slug` | `iun`, `voss_syndicates`, `cloud_leagues`, `vesper_monarchy`, `independent` | Faction crest & accent palette |
| `rank_slug` | One of the 6 `spa_pilot_ranks` | Rarity frame, brain layer, deck cap & kit tier gate |
| `preferred_unit_class` | Any non-base `unit_class` or `null` (Universal) | Activates `requires_preferred_class` affinity perks |
| `formation_placement_pref` | `vanguard`, `center`, `rear`, `flank_left`, `flank_right`, `anchor` | Where the squad positions around this pilot when they are highest-ranking alive |
| `command_ship_aux_cap` | `0..12` *(Admiral-tier only)* | Max persistent auxiliary ships deployed by this Admiral's Command Ship |
| `command_ship_aux_unit_class` | Non-base `unit_class` *(required if `aux_cap > 0`)* | Ship hull spawned as persistent auxiliaries (survive Command Ship death & hold cap across respawns) |
| `portrait_asset_key` | Asset path | Card artwork portrait |
| `comms_pack_key` | Asset key | Audio/comms flavor tag |
| `is_starter` | Boolean | Included in starter pool |

### Reference Factions (`lore_nations`)
* `iun` — **Interplanetary United Nations** (`#38bdf8`) — Balanced escorts, methodical containment
* `voss_syndicates` — **Voss-Born Syndicates** (`#f97316`) — Heavy armor attrition, fortified mining
* `cloud_leagues` — **Aethelgard Cloud Leagues** (`#a855f7`) — High-speed raiding, volatile gas harvesting
* `vesper_monarchy` — **Monarchy of Vesper-Crown** (`#fbbf24`) — Coordinated strike waves, capital sieges
* `independent` — **Independent / Corsair** — Freelance raiders & mercenaries

### Reference Deployable Ship Hulls (`spa_unit_configs`)
* **Light Strikers (1W):** `viper_interceptor`, `ion_interceptor`
* **Harvesters (2W):** `mining_barge` (Metal/Ore), `plasma_skimmer` (Isotope/Gas), `grav_extractor` (Graviton)
* **Medium Combat / Support (3W):** `assault_gunship`, `command_escort`, `aegis_repair` (Field Support)
* **Heavy Specialists (4W):** `cryo_flak` (Area Denial), `lancer_corvette` (Railgun Sniper)
* **Capital / Siege (5W):** `aegis_wall` (Heavy Bulwark), `torpedo_bomber` (Base Siege)
* **Command Ship (5W, Admiral/Grand Admiral Exclusive):** `battalion_command_ship`

---

## 4. Tier-Gated Kit Variables (What Goes on the Card)

A pilot may **only** equip Doctrines, Skills, and Perks where **`min_rank_order <= pilot.rank_order`**.

### A. Doctrines (`spa_catalog_doctrines`) — AI Behavior Rules
* `brain_layer`: `base_loop` (R1) | `formation` (R2) | `targeting` (R3) | `tactical` (R4) | `macro` (R5–R6)
* `min_rank_order`: `1..6`
* **Behavioral Tuning Floats:**
  * `aggression`: `0.00..1.00`
  * `caution`: `0.00..1.00`
  * `cohesion_weight`: `0.00..1.00`
  * `disengage_hp_pct`: `0.00..1.00` (hull % threshold to pull back)
  * `engagement_range_mult`: `>0.00..3.00` (scales weapon optimal range)
  * `flank_angle_deg`: `0..180` (approach angle offset for flank maneuvers)
  * `spacing_px`: `0..500` (formation ship spacing)
* **Behavioral Enums:**
  * `target_priority`: `nearest_threat`, `lowest_hp`, `highest_dps`, `harvesters`, `cargo_carriers`, `flagship`, `enemy_base`, `ally_base_defense`, `ally_harvester_escort`, `healers`, `focus_leader_target`
  * `tactical_maneuver`: `hold_engage`, `flank_left`, `flank_right`, `pincer_flank`, `kite_standoff`, `brawl_dive`, `disengage_regroup`, `screen_intercept`
  * `macro_objective`: `balanced_skirmish`, `economic_harvest`, `cargo_raid`, `base_siege`, `home_defense`, `escort_convoy`, `flagship_spearhead`, `map_control`
  * `formation_shape`: `none`, `wedge`, `line`, `column`, `echelon`, `guard_ring`, `phalanx`, `skirmish_spread`, `diamond`
  * `formation_placement`: `vanguard`, `center`, `rear`, `flank_left`, `flank_right`, `anchor`

### B. Active / Triggered Combat Skills (`spa_catalog_skills` — max 4 active per pilot)
* `min_rank_order`: `1..6`
* `trigger_type`: `on_cooldown`, `on_low_shield`, `on_low_hull`, `on_enemy_in_range`, `on_ally_low_hp`, `on_kill`, `on_cargo_full`, `on_squad_engaged`, `on_spawn`, `on_flagship_threatened`
* `scope_type`: `self`, `squad`, `radius_allies`, `radius_enemies`, `single_target`, `command_auxiliaries`, `battalion`
* `effect_type`: `speed_boost`, `damage_boost`, `fire_rate_boost`, `shield_burst`, `hull_repair`, `shield_regen_aura`, `evasion_dodge`, `cryo_pulse`, `emp_disrupt`, `taunt_aggro`, `harvest_overdrive`, `deploy_auxiliary`, `focus_mark`, `damage_reduction`
* **Numeric Parameters:**
  * `threshold_pct`: `0.00..1.00` (trigger HP/shield ratio when applicable)
  * `radius`: `>= 0` (px, AoE or aura reach)
  * `magnitude`: float (e.g., `0.25` = +25% boost or shield %; flat regen/sec for auras; `1.0` for `deploy_auxiliary`)
  * `duration_sec`: `>= 0` (`0` = instant effect such as `shield_burst` or `deploy_auxiliary`)
  * `cooldown_sec`: `>= 0` (seconds between triggers)

### C. Always-On Passives & Perks (`spa_catalog_perks`)
* `min_rank_order`: `1..6`
* `perk_category`:
  * `class_affinity` *(Personal bonus when piloting `preferred_unit_class`)*
  * `personal_passive` *(Always-on self bonus)*
  * `squad_aura` *(Applies to entire squad while this officer is alive)*
  * `chain_of_command` *(Activates ONLY when all 5 distinct rank tiers are alive in the squad)*
  * `fleet_perk` *(Grand Admiral R6 only — stored on card, reserved for post-Phase 5 full-fleet activation)*
* **Condition Flags:** `requires_preferred_class` (bool), `requires_full_chain` (bool)
* `scope_type`: `self`, `squad`, `battalion`, `fleet`, `command_auxiliaries`
* `stat_key` (16 supported modifiers):
  * Mobility: `speed_mult`, `turn_rate_mult`
  * Offense: `damage_mult`, `fire_rate_mult`, `range_mult`
  * Defense: `shield_max_mult`, `hull_max_mult`, `shield_regen_add`, `hull_regen_add`, `damage_taken_mult` *(negative reduces incoming damage, e.g. `-0.10`)*
  * Economy / Support: `harvest_rate_mult`, `cargo_cap_mult`, `heal_rate_mult`
  * Utility / Command: `cooldown_reduction_pct`, `aux_cap_add`, `aux_hp_mult`
* `modifier_value`: float (additive multiplier or flat add depending on `stat_key`)

---

## 5. Linear Evolution & CCG Economy Variables

* **Linear Evolution Trees (`spa_pilot_evo_trees`):**
  * Strictly linear upward chains: `Ensign → Lieutenant → Commander → Captain → Admiral` (no branching, no cycles, and **strictly prohibited into `grand_admiral`**).
  * Per-edge costs: `dupe_cost` (copies of `source_pilot_id` consumed) + `resource_costs` (`{ "tier1": int, "tier2": int, "tier3": int }`).
  * Permanent evolution mints `+1` of `target_pilot_id` while leaving any remaining copies of `source_pilot_id` playable.
* **Dismantle Yields (`spa_pilot_dismantle_yields`):** Excess duplicates (retaining ≥1 playable copy) dismantle into Tier 1–3 crafting materials scaled by rank (`ensign`: 15/0/0 → `admiral`: 60/45/16 → `grand_admiral`: 90/75/35).
* **Pack Types (`spa_pilot_pack_configs`):** `standard_recruit_pack` (3 cards, Ensign-heavy), `officer_commission_pack` (3 cards, LT–CAPT weighted), `command_requisition_pack` (5 cards, high officer + rare Admiral/Grand Admiral odds).

---

## 6. Recommended Card Face Hierarchy (For Visual/Game Design)
When designing CCG card layouts or card sets, surface these elements clearly on the card face:
1. **Top Bar:** Rank Badge (`ENS`..`GADM`) + Rarity Frame + Brain Layer Tag (`Formation`, `Targeting`, `Tactical`, `Macro`) + Owned Count (`xN`).
2. **Portrait & Identity:** Character Portrait, Faction Crest, Name, Callsign, and Placement Icon (`Vanguard / Center / Rear / Flank / Anchor`).
3. **Preferred Hull Strip:** Preferred `unit_class` icon/name + Admiral Aux Badge (`+N <Aux Hull>` if Admiral-tier).
4. **Rule Box (3 Compact Sections):**
   * **Doctrine Rule:** Primary layer behavior (e.g., *Phalanx Formation 62px* / *Pincer Flank 65°* / *Hunt Harvesters*).
   * **Active Skill(s):** Trigger → Effect + Cooldown (e.g., *On Low Shield (25%): +30% Shield Burst · 22s CD*).
   * **Passive / Aura / CoC Perks:** Clearly tagged `[Affinity]`, `[Squad Aura]`, or `[5/5 Chain]`.
5. **Footer / Inspection Back:** Linear Evo Path pips (`ENS → LT → CDR → CAPT → ADM`) + Evo Cost (`dupes + T1/T2/T3`).

---

## 7. Example JSON Card Spec (Matches Admin API Schema)
```json
{
  "slug": "vance_kestrel_captain",
  "loreCharacterGroup": "vance_kestrel",
  "name": "Capt. Vance Kestrel",
  "callsign": "IRON HAWK",
  "bio": "Veteran corridor raider who splits formations into pincer arcs before closing.",
  "factionSlug": "iun",
  "rankSlug": "captain",
  "preferredUnitClass": "assault_gunship",
  "formationPlacementPref": "flank_left",
  "commandShipAuxCap": 0,
  "commandShipAuxUnitClass": "",
  "doctrines": ["capt_tactical_pincer"],
  "skills": ["capt_evasive_maneuver"],
  "perks": ["aff_gunship_ordnance", "aura_capt_flank_tempo"],
  "evolvesTo": {
    "targetSlug": "vance_kestrel_admiral",
    "dupeCost": 4,
    "resourceCosts": { "tier1": 150, "tier2": 60, "tier3": 10 }
  }
}
```
