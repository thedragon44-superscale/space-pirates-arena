# CLI HANDOFF ADDENDUM — Grand Admiral Flagship Slot, Fleet Cosmetics Cascade & Flagship Speed Fix

**Applies on top of:** `MASTER CLI HANDOFF — Pilot & Echelon Command System Overhaul`  
**Scope:** Decouples `grand_admiral` into a dedicated player-controlled Flagship slot (up to 3 Flagship-only perks + fleet-wide cosmetic kit override with per-pilot fallback) and exposes Flagship `speed` in the Admin Units Editor.

---

## 1. Grand Admiral Role & Roster Separation

- **Dedicated Flagship Slot (`40 Fleet Slots + 1 Flagship Slot`):**
  - Remove `grand_admiral` from the 40-slot AI fleet's shared `is_admiral_tier` cap. The 40-slot fleet cap for `admiral` remains strictly `1 / Fleet`.
  - Add a dedicated **Flagship Pilot Slot** (restricted strictly to `grand_admiral` rank pilots; `can_evolve_into = FALSE`).
  - `grand_admiral` pilots **cannot** be slotted into standard battalion squads or AI Command Ships; non-`grand_admiral` pilots **cannot** be slotted into the Flagship slot.
  - Because the Flagship is player-controlled, `grand_admiral` requires **no AI doctrines** (`allowed_doctrine_layers = []`).
- **Zero Impact on Chain of Command:**
  - `FullChainOfCommand` remains governed exclusively by the AI echelon (**Admiral + ≥1 Captain** simultaneously alive on the battlefield). Slotting or losing the Grand Admiral / Flagship does not trigger, count toward, or break `FullChainOfCommand`.

---

## 2. Grand Admiral Perks (Up to 3, Flagship-Only)

- **Perk Cap & Scope:**
  - `grand_admiral` pilots can equip up to **3 passive perks** in `PilotInspectorPane.tsx` and backend kit validation.
  - All Grand Admiral perks apply **strictly to the player-controlled Flagship** (`self` / Flagship hull only)—never projected to AI squads or drones.
  - Applied cleanly from `ChassisBase` into `BakedBase` on Flagship spawn (preserving 60Hz zero-drift invariants).

---

## 3. Fleet-Wide Cosmetic Kit Override & Fallback Cascade

Resolve unit cosmetic kits across both **live 60Hz matches** and **Fleet Dock unit previews** in this exact priority order:

1. **Priority 1 — Grand Admiral Override:** If a `grand_admiral` with a bound `cosmetic_kit_id` is slotted in the Flagship slot, that cosmetic kit overrides the unit cosmetics (livery, patterns, crests, thruster plumes, shields, FX) for the **entire fleet** (Flagship + all deployed ships).
2. **Priority 2 — Individual Pilot Fallback:** If **no** Grand Admiral is slotted (or the slotted Grand Admiral has no bound `cosmetic_kit_id`), each ship falls back to its own **slotted pilot's** bound `cosmetic_kit_id`.
3. **Priority 3 — Default Faction Visuals:** Unpiloted drones (or piloted ships whose pilot also has no cosmetic kit) fall back to standard faction visuals when no Grand Admiral override is active.

---

## 4. Admin Unit Config Fix — Configurable Flagship `speed`

- **Frontend (`src/components/admin/unitsEditor/tabs/UnitFlightTab.tsx`, `unitsEditorUtils.ts`):**
  - Currently, `speed` is hidden for units with `isBase === true`. Update the visibility guard to check for **stationary bases only** (`isBase && unitClass !== 'flagship'`), matching the existing vitals/armor exception for the mobile `flagship` hull so `speed` is editable and persisted for `flagship`.
- **Backend (`backend/internal/db/spa_db.go` — `NormalizeSPAUnitConfig`):**
  - Verify `NormalizeSPAUnitConfig` preserves positive configured `speed` values for `unitClass == "flagship"` rather than zeroing or skipping them under a generic `isBase` check.

---

## 5. File-Level Integration Checklist

- **Migration (`backend/migrations/054_echelon_command_overhaul.sql`):**
  - Update `spa_pilot_ranks` for `grand_admiral`: set `command_scope = 'flagship'`, `allowed_doctrine_layers = []`, `is_admiral_tier = FALSE` (or add an explicit `is_flagship_only = TRUE` flag so it does not collide with AI `admiral` caps), and `max_per_fleet = 1`.
  - Support persisting the dedicated Flagship pilot assignment on `spa_player_fleet_pilots` (e.g., sentinel slot `battalion = 0, squad = 0, ship_index = 0` or a dedicated player flagship pilot column/row constraint) and kick any `grand_admiral` previously slotted in battalions `1..2` during the cleanup pass.
- **Backend (`backend/internal/models/pilot.go`, `backend/internal/db/pilot_db.go`, `backend/internal/game/spacePiratesArena/spa_pilot_brain.go`, `spa_room.go`):**
  - Validate the Flagship slot (`grand_admiral` only, no duplicate `pilot_id` across all 41 slots, up to 3 perks).
  - Hydrate the Flagship's `BakedBase` with the slotted Grand Admiral's 3 perks at spawn without touching `FullChainOfCommand`.
  - Resolve effective unit `cosmetic_kit_id` using the 3-tier cascade (Grand Admiral → Pilot → Default) when spawning/serializing units.
- **Frontend (`src/utils/pilotFleetValidation.ts`, `src/components/spacePiratesArena/PilotFleetDockPanel.tsx`, `src/components/common/fleetDock/PilotBayCard.tsx`, `src/components/admin/pilotCreator/studio/PilotInspectorPane.tsx`, `src/components/admin/unitsEditor/tabs/UnitFlightTab.tsx`):**
  - Add the Flagship Pilot Bay to `PilotFleetDockPanel` with the same glowing red portrait validation if an invalid pilot is ever assigned, and display an indicator when the Grand Admiral's cosmetic kit is actively overriding fleet visuals.
  - Allow up to 3 perks and hide doctrine pickers for `grand_admiral` in `PilotInspectorPane`.
  - Expose `speed` for `flagship` in `UnitFlightTab.tsx`.
- **Docs:** Update `PILOT_AI_SYSTEM.md`, `UNIT_CONFIG_VARIABLES.md` (note `speed` is editable for `flagship` and hidden only for stationary bases), and `REPO_MAP.md`.
```[cite: 1, 2, 4]
