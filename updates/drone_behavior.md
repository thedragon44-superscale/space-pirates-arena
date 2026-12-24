# CLI Handoff Spec: Class-Locked Fallback Drone Behaviors (Active Units)

> **Scope:** Database-driven, set-and-forget fallback drone `base_loop` behaviors for the **15 active `spa_unit_configs` unit classes**, plus targeted 60Hz AI and Fleet Docker UI updates.  
> **Out of Scope:** Rank 1–6 pilot/officer doctrine expansion (will be delivered in a separate handoff).

---

## 1. Database Migration: `backend/migrations/031_spa_drone_fallback_behaviors.sql`

### Schema Updates
1. Keep `uq_spa_catalog_doctrines_ensign_default_per_layer` and all 5 existing `is_ensign_default = TRUE` rows untouched (they remain the global degraded-officer and ultimate fallback defaults).
2. Add a visibility flag to `public.spa_catalog_doctrines` so drone-only fallbacks stay hidden from player pilot loadout dropdowns while remaining editable in the Admin Pilot Catalog:
   ```sql
   ALTER TABLE public.spa_catalog_doctrines
     ADD COLUMN IF NOT EXISTS is_drone_fallback BOOLEAN NOT NULL DEFAULT FALSE;
   ```
3. Add a nullable foreign key to `public.spa_unit_configs`:
   ```sql
   ALTER TABLE public.spa_unit_configs
     ADD COLUMN IF NOT EXISTS default_base_loop_slug TEXT NULL
     REFERENCES public.spa_catalog_doctrines(slug) ON DELETE SET NULL;
   ```

### Seed 8 Class-Locked Drone Fallback Doctrines
Insert into `public.spa_catalog_doctrines` (`ON CONFLICT (slug) DO UPDATE`) with `brain_layer = 'base_loop'`, `min_rank_order = 1`, `is_ensign_default = FALSE`, `is_drone_fallback = TRUE`, `formation_shape = 'none'`:

| Slug | Display Name | Target Priority | Tactical Maneuver | Macro Objective | Placement | Aggr | Caut | Coh | Diseng HP | Range Mult | Flank° | Spacing |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `drone_fallback_harvester` | Drone: Autonomous Harvest | `ally_harvester_escort` | `disengage_regroup` | `economic_harvest` | `rear` | 0.15 | 0.80 | 0.35 | 0.30 | 0.90 | 0° | 80px |
| `drone_fallback_triage` | Drone: Field Triage | `ally_harvester_escort` | `kite_standoff` | `escort_convoy` | `rear` | 0.10 | 0.80 | 0.75 | 0.30 | 1.05 | 0° | 76px |
| `drone_fallback_bulwark` | Drone: Bulwark Screen | `nearest_threat` | `screen_intercept` | `home_defense` | `vanguard` | 0.40 | 0.50 | 0.85 | 0.15 | 0.85 | 0° | 62px |
| `drone_fallback_skirmish` | Drone: Aggressive Skirmish | `nearest_threat` | `brawl_dive` | `balanced_skirmish` | `vanguard` | 0.80 | 0.25 | 0.45 | 0.15 | 0.95 | 0° | 68px |
| `drone_fallback_escort` | Drone: Convoy Escort | `ally_harvester_escort` | `screen_intercept` | `escort_convoy` | `vanguard` | 0.60 | 0.55 | 0.80 | 0.20 | 1.00 | 0° | 74px |
| `drone_fallback_sniper` | Drone: Sniper Standoff | `highest_dps` | `kite_standoff` | `balanced_skirmish` | `rear` | 0.60 | 0.70 | 0.65 | 0.30 | 1.20 | 0° | 88px |
| `drone_fallback_siege` | Drone: Citadel Siege | `enemy_base` | `hold_engage` | `base_siege` | `center` | 0.75 | 0.30 | 0.70 | 0.15 | 1.10 | 0° | 72px |
| `drone_fallback_anchor` | Drone: Command Anchor | `ally_base_defense` | `hold_engage` | `home_defense` | `anchor` | 0.50 | 0.40 | 0.90 | 0.00 | 1.00 | 0° | 74px |

### Wire All 15 Active `spa_unit_configs` Classes
```sql
UPDATE public.spa_unit_configs SET default_base_loop_slug = 'drone_fallback_harvester'
  WHERE unit_class IN ('mining_barge', 'plasma_skimmer', 'grav_extractor');

UPDATE public.spa_unit_configs SET default_base_loop_slug = 'drone_fallback_triage'
  WHERE unit_class = 'aegis_repair';

UPDATE public.spa_unit_configs SET default_base_loop_slug = 'drone_fallback_bulwark'
  WHERE unit_class = 'aegis_wall';

UPDATE public.spa_unit_configs SET default_base_loop_slug = 'drone_fallback_skirmish'
  WHERE unit_class IN ('ion_interceptor', 'viper_interceptor', 'assault_gunship');

UPDATE public.spa_unit_configs SET default_base_loop_slug = 'drone_fallback_escort'
  WHERE unit_class IN ('command_escort', 'cryo_flak');

UPDATE public.spa_unit_configs SET default_base_loop_slug = 'drone_fallback_sniper'
  WHERE unit_class = 'lancer_corvette';

UPDATE public.spa_unit_configs SET default_base_loop_slug = 'drone_fallback_siege'
  WHERE unit_class = 'torpedo_bomber';

UPDATE public.spa_unit_configs SET default_base_loop_slug = 'drone_fallback_anchor'
  WHERE unit_class IN ('battalion_command_ship', 'flagship', 'corner_base');
```

---

## 2. Backend Catalog & Brain Hydration (`spa_pilot_brain.go` + Catalog Loaders)

1. **Struct & Query Plumbing:**
   - Add `IsDroneFallback bool` to the Go doctrine catalog struct and scan `is_drone_fallback` from `spa_catalog_doctrines`.
   - Add `DefaultBaseLoopSlug string` to the Go unit config struct and scan `COALESCE(default_base_loop_slug, '')` from `spa_unit_configs`.
2. **Pilot vs. Admin Catalog Filtering:**
   - Player-facing doctrine list endpoints: filter out rows where `is_drone_fallback = TRUE`.
   - Admin Pilot Catalog endpoints: return all rows (including `is_drone_fallback = TRUE`) so drone fallbacks remain live-tunable.
3. **Hydration Resolution (`HydrateSquadBrain` & `HydrateSoloEnsignBrain`):**
   - For any unit where `PilotID == 0` (mixed-squad drone, all-drone squad, solo drone, or Admiral Persistent Auxiliary):
     1. Look up `unitConfig.DefaultBaseLoopSlug` in the loaded doctrine catalog.
     2. If present and valid, hydrate the unit's `base_loop` layer from that doctrine.
     3. Otherwise, fall back to `EnsignDefaultsByLayer["base_loop"]` (`ensign_default_base_loop`).
   - Do **not** alter mixed-squad officer inheritance, Squad Auras, Chain of Command perks, or Admiral Auxiliary `AuxHPMult` bonuses.

---

## 3. 60Hz Simulation Updates (`backend/internal/game/spacePiratesArena/spa_ai.go`)

1. **Dynamic `kiteFrac` When `TacticalDegraded == true`:**
   - Replace the hardcoded `kiteFrac = 0.48` fallback with a value derived from the unit's `BaseLoopRangeMult` / `BaseLoopCaution`:
     ```go
     // 0.48 baseline; scales up for standoff/sniper fallbacks (e.g. 1.20 range mult -> ~0.68-0.72),
     // scales down for brawl/bulwark fallbacks. Clamp to [0.35, 0.75].
     kiteFrac := clamp(0.48 + (brain.EffectiveRangeMult()-1.0)*1.0 + (brain.BaseLoopCaution-0.35)*0.25, 0.35, 0.75)
     ```
   - Ensures unpiloted `lancer_corvette` (`RangeMult = 1.20`, `Caution = 0.70`) peels at standoff range instead of waiting until enemies close to `48%` of `optimal_range`.
2. **`can_fire == false` Bulwark Screen Branch (`aegis_wall`):**
   - When `!unit.CanFire && !unit.IsHarvester && !unit.IsRepairUnit && !unit.IsBase`:
     - Skip the `FIRE` strafe-orbit state.
     - Compute a screen anchor point `spacing_px` ahead of `PrimaryAnchor` (or the nearest active friendly squad centroid if in a squad) along the normalized vector toward the closest hostile threat.
     - Move to and hold that intercept point to physically absorb incoming fire.
3. **Utility-Loop Protection (`projectBrainToDoctrineKey`):**
   - Preserve existing `is_harvester` (`harvesting_loop`) and `isRepairUnit` (`healing_loop`) locks so higher officer macro doctrines cannot override harvester extraction or `aegis_repair` triage loops.

---

## 4. Frontend Fleet Docker UI

- **Files:** `src/utils/pilotFleetValidation.ts`, `src/components/common/FleetDockCard.tsx`
- **No new player controls:** Do not add any drone doctrine dropdowns or configuration inputs.
- **Label Enhancement:** When `PilotID == 0`, resolve the hull's `default_base_loop_slug` display name (if available from unit config / doctrine catalog metadata) and render it in place of the generic `Base drone protocol` label (e.g., `Drone fallback: Sniper Standoff`, `Drone fallback: Bulwark Screen`), falling back to `Base drone protocol` if unset.
- **Loadout Picker Guard:** Ensure pilot doctrine selection dropdowns exclude any doctrine with `is_drone_fallback === true`.

---

## 5. Verification Checklist

- [ ] `031_spa_drone_fallback_behaviors.sql` applies cleanly to `spacetactics` without violating `uq_spa_catalog_doctrines_ensign_default_per_layer`.
- [ ] All 15 active rows in `spa_unit_configs` have a non-null `default_base_loop_slug`.
- [ ] Unpiloted `aegis_wall` holds a forward screen vector instead of strafe-orbiting.
- [ ] Unpiloted `lancer_corvette` kites at standoff (`~70%` of `optimal_range`).
- [ ] Unpiloted `torpedo_bomber` prioritizes enemy structures instead of chasing interceptors.
- [ ] Unpiloted ships inside a piloted squad receive their class-locked `base_loop` while still inheriting living officers' `formation`, `targeting`, `tactical`, and `macro` layers.
- [ ] `drone_fallback_*` rows are hidden from player pilot loadout pickers and visible/editable in the Admin Pilot Catalog.
