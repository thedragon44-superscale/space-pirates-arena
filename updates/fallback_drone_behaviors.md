# Fallback Drone Behaviors

> **Sources of Truth:**
> - DB fallback doctrines: `public.spa_catalog_doctrines` (`is_ensign_default = TRUE`) in `backend/migrations/030_spa_pilot_system.sql`
> - Brain hydration & succession: `backend/internal/game/spacePiratesArena/spa_pilot_brain.go`
> - 60Hz execution & anchor fallbacks: `backend/internal/game/spacePiratesArena/spa_ai.go` & `spa_room.go`
> - Fleet Docker UI labels: `src/utils/pilotFleetValidation.ts` & `src/components/common/FleetDockCard.tsx`
>
> **Core Principle:** Zero hardcoded Go AI fallbacks. Every unpiloted drone and every missing/killed officer brain layer hydrates strictly from PostgreSQL's `EnsignDefaultsByLayer` (one unique `is_ensign_default = TRUE` row per brain layer, enforced at `min_rank_order = 1`).

---

## 1. When Fallback Drone Behavior Applies

A ship runs fallback drone behavior in four situations:

1. **Unpiloted Ship in a Piloted Squad (Mixed Squad):**
   - `PilotID == 0` in a squad that contains one or more living pilots.
   - **Personal `base_loop`:** Falls back to `ensign_default_base_loop` (*Standard Combat Loop*).
   - **Officer layers (`formation`, `targeting`, `tactical`, `macro`):** Inherits the living squad officers' active doctrines. Any layer with no living officer degrades to its DB default below.
   - **Buffs & Restrictions:** Still receives living officers' **Squad Auras** (`scope_type = 'squad'`) and **Chain of Command** perks (if all 5 rank tiers are alive). Has **no personal skills**, **no class affinity**, **no leadership eligibility** over any living pilot, and **cannot pilot a Command Ship** (`Admiral` required).
2. **Unled All-Drone Squad (`PilotID == 0` across all slots):**
   - `HydrateSquadBrain` hydrates all 5 layers from `EnsignDefaultsByLayer` and marks all 4 officer layers `*Degraded = true`.
   - Displayed in the Fleet Docker UI as **`Base drone protocol`** (`drone_protocol`) with **`(Drone fallback)`** on each unstaffed layer.
3. **Solo / Individual Deployment or Admiral Persistent Auxiliary:**
   - `HydrateSoloEnsignBrain` hydrates all 5 layers from `EnsignDefaultsByLayer` with all 4 officer layers marked `*Degraded = true`.
   - Admiral Auxiliaries additionally receive the owning Admiral's `AuxHPMult` bonus (`hullBase` & `shieldBase` %) and persist after Command Ship destruction.
4. **In-Match Officer Death (Surgical Degradation):**
   - `HandlePilotDeathAndSuccession` re-hydrates the squad whenever a pilot dies. **Only** the fallen officer's brain layer degrades to `EnsignDefaultsByLayer[layer]`; surviving officers keep their active layers intact.

---

## 2. The 5 PostgreSQL Fallback Drone Doctrines (`EnsignDefaultsByLayer`)

Each brain layer has exactly one unique `is_ensign_default = TRUE` row (`uq_spa_catalog_doctrines_ensign_default_per_layer`):

| Brain Layer | Slug | Display Name | Trigger Condition | Primary Behavior Field | Aggr | Caut | Coh | Diseng HP | Range Mult | Flank° | Spacing | Placement |
| :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`base_loop`** | `ensign_default_base_loop` | Standard Combat Loop | Unpiloted drone ship (`PilotID == 0`) or pilot lacking a `base_loop` doctrine | Personal survival/combat loop (`nearest_threat`, `hold_engage`, `balanced_skirmish`) | 0.55 | 0.35 | 0.45 | 0.15 | 1.00 | 0° | 72px | `center` |
| **`formation`** | `ensign_default_formation` | Loose Scatter (Degraded Formation) | No living **Lieutenant** in squad (or solo drone) | `formation_shape = none` | 0.50 | 0.40 | 0.25 | 0.15 | 1.00 | 0° | 84px | `center` |
| **`targeting`** | `ensign_default_targeting` | Opportunistic Target (Degraded Targeting) | No living **Commander** in squad (or solo drone) | `target_priority = nearest_threat` | 0.50 | 0.40 | 0.35 | 0.15 | 1.00 | 0° | 72px | `center` |
| **`tactical`** | `ensign_default_tactical` | Direct Approach (Degraded Tactical) | No living **Captain** in squad (or solo drone) | `tactical_maneuver = hold_engage` | 0.55 | 0.35 | 0.35 | 0.15 | 1.00 | 0° | 72px | `center` |
| **`macro`** | `ensign_default_macro` | Local Skirmish (Degraded Macro) | No living **Admiral / Grand Admiral** in squad (or solo drone) | `macro_objective = balanced_skirmish` | 0.50 | 0.40 | 0.35 | 0.15 | 1.00 | 0° | 72px | `center` |

---

## 3. 60Hz Simulation Execution of Fallback Behaviors

### A. Hull-Role Projection (`projectBrainToDoctrineKey`)
Even on full drone fallback, a hull's intrinsic role determines its top-level runtime loop:
- **Harvester Drone (`is_harvester = true`):** Projects to **`harvesting_loop`** — gathers resources and delivers cargo back to `PrimaryAnchor`.
- **Repair Drone (`isRepairUnit = true`, e.g., `aegis_repair`):** Projects to **`healing_loop`** — trails its bound dock (`1..8`) → falls back to the nearest active friendly squad (`HealFallbackSquadID`) → snaps back if the bound dock redeploys within `healingRebindRange` (650px default) → holds at `PrimaryAnchor` if no friendly squads are active.
- **Combat Drone (default `nearest_threat` + `balanced_skirmish`):** Projects to **`nearest_threat`** — scans for the closest hostile unit/squad and engages opportunistically.

### B. Formation Geometry (`formation_shape = "none"`, `spacing_px = 84`)
- Executes **Loose Degraded Ensign Scatter** (`spa_ai.go`):
  - `step = max(64.0, spacing * 1.15)` using `84px` spacing (`~96.6px` step).
  - Trailing staggered wing offsets: `localX = -rank * step * 0.70`, `localY = side * rank * step`.
  - Default `center` placement preference adds `+spacing * 0.45` along the leader's forward axis.

### C. Tactical Engagement (`tactical_maneuver = "hold_engage"`, `flank_angle_deg = 0°`)
- **Effective Range Multiplier:** Because `TacticalDegraded = true`, `EffectiveRangeMult()` falls back to `BaseLoopRangeMult` (`1.00x` of `optimal_range`, capped at `fireRange`).
- **Approach:** Direct obstacle-avoiding course toward target (no flanking offset since `flank_angle_deg = 0°`).
- **Kite / Orbit:** Uses default `kiteFrac = 0.48`:
  - If `dist > optRange`: closes at `100%` effective speed.
  - If `dist < optRange * 0.48` (against non-base targets): enters `KITE` and peels away at `85%` speed.
  - Otherwise: enters `FIRE` and strafe-orbits at `65%` speed.

### D. Disengagement / Retreat (`disengage_hp_pct = 0.15`)
- Because `TacticalDegraded = true`, `EffectiveDisengageHPPct()` falls back to `BaseLoopDisengageHPPct` (`0.15`, or the chassis `RetreatMoraleThreshold` if higher).
- For non-base, non-harvester ships: when average hull drops to **`≤ 15%`** and distance to own base/anchor is `> 160px`, the unit enters **`RETREAT`**, fires opportunistically at in-range threats, and withdraws toward own base/anchor at `1.05x` speed.

### E. Empty-Target & Anchor Fallbacks (`PrimaryAnchor`)
Whenever a drone's active objective does not exist, is depleted, or is destroyed (no enemies, no matching resource/cargo/structure, no friendly harvesters to escort, or no friendly squads to heal):
1. Orbits the seat's **`PrimaryAnchor`**:
   - **Priority 1:** Living **Command Flagship** (if present)
   - **Priority 2:** Living **Command Base** (`corner_base`)
   - **Priority 3:** Seat **`homeSpawn`** coordinates (if both Flagship and Base are destroyed)
2. Holds a defensive peel radius around the anchor (`520–580px` depending on doctrine) and intercepts threats entering that perimeter.

---

## 4. Admin Tuning Note
Because all 5 fallback drone doctrines live in PostgreSQL (`spa_catalog_doctrines` where `is_ensign_default = TRUE`), editing those 5 rows in the Admin Pilot Catalog immediately updates unpiloted drone and degraded-officer behavior across matches without any Go code changes.
