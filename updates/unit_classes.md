# Unit Classes Reference

> **Sources of Truth:**
> - Active Arena units: `public.spa_unit_configs` (`backend/migrations/002_spa_seed_merged.sql`, `011_skirmish_modes_and_command_bases.sql`, `013_spa_unit_size_px.sql`, `014_spa_unit_regen_and_healing.sql`, `021_spa_map_driven_doctrines.sql`)
> - Master templates: `public.unit_templates` (`backend/migrations/002_spa_seed_merged.sql`)
>
> **Summary:** **15** active seeded Arena `unit_class` entries in `spa_unit_configs`, plus **7** template-only `unit_class` entries in `unit_templates` (**22** distinct `unit_class` identifiers total).  
> **Note:** Custom unit classes added or tuned live in PostgreSQL via the Admin Units Workbench are not stored in git migrations.

---

## 1. Active Arena Unit Classes (`spa_unit_configs` — 15)

### Harvesters (3)

Default `compatible_doctrines`: `["harvesting_loop"]`

| `unit_class` | Display Name | Role Tag | Weight | Cost | Size | Shield / Hull | Speed / Turn | Cargo / Harvest Rate | Specialty Resources | Default AI / Proj |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :--- |
| `mining_barge` | Mining Barge | Ore/Metal Harvester | 2 | 40 | 62px | 300 / 200 | 2.15 / 0.085 | 250 / 20/s | `metal`, `ore` | `harvester_gather_return` / `ion` |
| `plasma_skimmer` | Plasma Skimmer | Isotope/Gas Harvester | 2 | 45 | 62px | 180 / 190 | 2.35 / 0.095 | 230 / 28/s | `isotope`, `plasma_gas` | `harvester_gather_return` / `ion` |
| `grav_extractor` | Grav-Extractor | Graviton Harvester | 2 | 50 | 72px | 215 / 240 | 1.95 / 0.075 | 400 / 56/s | `graviton_core` | `harvester_gather_return` / `ion` |

### Combat & Support Ships (9)

- **Standard combat `compatible_doctrines`:** `["resource_hunter", "cargo_hunter", "flagship", "structure_hunter", "nearest_threat", "harvester_escort"]`
- **Field support (`aegis_repair`) `compatible_doctrines`:** `["healing_loop", "flagship", "harvester_escort"]`

| `unit_class` | Display Name | Role Tag | Weight | Cost | Size | Shield / Hull | Speed / Turn | Weapon / Damage / CD | Range (Opt) | Special / Utility |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- | :---: | :--- |
| `ion_interceptor` | Ion Disabler | Shield Breaker | 1 | 20 | 46px | 130 / 171 | 3.00 / 0.130 | `ion` · 20 · cd 12 | 380 (250) | Shield-disrupting skirmisher |
| `viper_interceptor` | Viper Interceptor | Fast Striker | 1 | 20 | 46px | 100 / 100 | 3.85 / 0.140 | `laser` · 20 · cd 10 | 440 (230) | High-speed striker |
| `assault_gunship` | Assault Gunship | Frontline Brawler | 3 | 60 | 56px | 190 / 210 | 2.75 / 0.100 | `rotary` · 26 · cd 11 | 420 (280) | Frontline rotary brawler |
| `command_escort` | Command Escort | Convoy Bodyguard | 3 | 60 | 62px | 230 / 220 | 2.65 / 0.105 | `railgun` · 45 · cd 20 | 450 (310) | Escort guard |
| `aegis_repair` | Aegis Repair | Field Support | 3 | 75 | 58px | 240 / 230 | 2.35 / 0.090 | `ion` · 0 · cd 16 | 390 (260) | Heal 90 HP/s (unlimited), rally aura 210px |
| `cryo_flak` | Cryo-Flak Frigate | Area Denial | 4 | 75 | 62px | 290 / 310 | 2.05 / 0.075 | `cryo` · 42 · cd 44 | 470 (350) | Cryo r=90px, 5.5s duration, 0.45x slow |
| `lancer_corvette` | Lancer Corvette | Railgun Sniper | 4 | 75 | 56px | 260 / 290 | 2.15 / 0.075 | `railgun` · 92 · cd 33 | 720 (540) | Long-range standoff sniper |
| `aegis_wall` | Aegis Wall | Heavy Bulwark | 5 | 100 | 74px | 570 / 540 | 2.50 / 0.055 | `none` (`can_fire = FALSE`) | 440 (310) | Heavy defensive bulwark |
| `torpedo_bomber` | Torpedo Bomber | Base Siege | 5 | 100 | 72px | 360 / 420 | 1.75 / 0.060 | `torpedo` · 165 · cd 52 | 560 (430) | Heavy anti-base siege ordnance |

### Command Ships & Bases (3)

- `battalion_command_ship` uses standard combat `compatible_doctrines`; bases (`flagship`, `corner_base`) have `compatible_doctrines = []`.

| `unit_class` | Display Name | Role Tag | Weight | Cost | Size | Flags | Shield / Hull | Regen / Heal | Speed / Turn | Weapon / Damage / CD | Range (Opt) | Rally Aura |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- | :---: | :--- | :---: | :--- | :---: | :---: |
| `battalion_command_ship` | Battalion Command | Fleet Anchor | 5 | 100 | 90px | `is_command_ship` | 740 / 561 | 0 / 0 | 1.90 / 0.050 | `railgun` · 105 · cd 32 | 610 (470) | 310px |
| `flagship` | Command Flagship | Mobile Flagship | 9 | 0 | 90px | `is_base`, `unified_vitals`, `is_command_ship` | 10000 / 14000 | 65/s shield (6s delay), 27/s heal (∞) | 1.65 / 0.045 | `laser` · 55 · cd 16 | 460 (360) | 320px |
| `corner_base` | Command Base | Corner Citadel | 10 | 0 | 118px | `is_base`, `unified_vitals`, `is_command_ship` | 12000 / 18000 | 65/s shield (6s delay) | 0.00 / 0.060 | `none` (`can_fire = FALSE`; PD cfg 36) | 360 (340) | 300px |

---

## 2. Template-Only Unit Classes (`unit_templates` — 7)

Seeded in `public.unit_templates` (and given fallback pixel sizes in migration `013_spa_unit_size_px.sql`), but **not** seeded into `public.spa_unit_configs` by default.

| `unit_class` | Weight | Baseline Size (`013`) | Template AI State | Template Shield / Hull | Template Speed | Template Vision | Template Weapon / Ability |
| :--- | :---: | :---: | :--- | :---: | :---: | :---: | :--- |
| `recon_probe` | 1 | 42px | `SCOUT` | 100 / 100 | 2.40 | 2500 | `none` (long-range scout) |
| `phantom_transport` | 1 | 46px | `GUARD` | 1500 / 2000 | 1.60 | 600 | `sabotage_pulse` (stealth, decloaks on fire) |
| `supply_tender` | 2 | 54px | `GUARD` | 300 / 2000 | 1.15 | 600 | `resupply_tether` (tether 220px, salvage 160px) |
| `specter_jammer` | 3 | 64px | `SEEK` | 4000 / 500 | 1.30 | 600 | `none` (cloak field r=260px, ≥75% shield) |
| `vortex_minelayer` | 3 | 58px | `GUARD` | 1500 / 2000 | 1.20 | 600 | `graviton_mine` (vortex r=165px, strips stealth) |
| `gun_emplacement` | 4 | 68px | `GUARD` | 0 / 6000 | 0.00 | 1000 | `heavy_artillery` (stationary turret) |
| `warp_frigate` | 5 | 74px | `GUARD` | 10000 / 2000 | 1.15 | 1500 | `none` (wormhole r=140px, collapse blast 400 dmg) |

---

## 3. Quick Flat Slug List (All 22)

**Active (`spa_unit_configs`, 15):**
`aegis_repair`, `aegis_wall`, `assault_gunship`, `battalion_command_ship`, `command_escort`, `corner_base`, `cryo_flak`, `flagship`, `grav_extractor`, `ion_interceptor`, `lancer_corvette`, `mining_barge`, `plasma_skimmer`, `torpedo_bomber`, `viper_interceptor`

**Template-Only (`unit_templates`, 7):**
`gun_emplacement`, `phantom_transport`, `recon_probe`, `specter_jammer`, `supply_tender`, `vortex_minelayer`, `warp_frigate`
