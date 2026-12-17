# CLI Handoff: Map-Driven Squad Doctrines, Conflict Validation, Lobby Ready-Up & AI Gating

## Scope & Boundaries
* **In Scope:** Replacing recon-drone/legacy squad doctrines with 8 map-destination-driven squad doctrines, unified `PrimaryAnchor` fallback behavior in the 60Hz Go simulation, reactive map-scoped Fleet Docker UI with non-destructive red-glow conflict validation, multiplayer Lobby Ready-Up + countdown timer, and deploy-time AI commander gating.
* **Out of Scope (Deferred):** Updating Base Defense game mode to spawn flagships. Build the `PrimaryAnchor` abstraction now so unit behavior is ready when that mode update lands.
* **Execution Style:** Work section-by-section. Preserve all existing data-driven PostgreSQL/FlatBuffers conventions and fixed card layouts in `ArenaDockingCard.tsx`, `ArenaMapModeCard.tsx`, and `ArenaSeatRosterCard.tsx`.

---

## 1. Database Schema & Admin Config (PostgreSQL)

### 1.1 Squad Doctrine Fields (Battalion Docks 1–8)
Each dock stores `doctrine_type` and a nullable `doctrine_target_ref`:

| `doctrine_type` | `doctrine_target_ref` | Target Scope |
| :--- | :--- | :--- |
| `resource_hunter` | Resource type ID/enum | Active map's spawned resources |
| `cargo_hunter` | `null` | Any available cargo on map |
| `harvesting_loop` | `null` | Harvester's native gather/return loop |
| `flagship` | `"ally"` or `"enemy"` | Ally flagship or nearest enemy flagship |
| `structure_hunter` | Map object class/type | Active map's placed object classes |
| `nearest_threat` | `null` | Closest enemy unit/squad |
| `harvester_escort` | Harvester unit blueprint ID | Active friendly harvesters of that type |
| `healing_loop` | Target dock index (`"1"`–`"8"`) | Bound friendly squad dock |

### 1.2 Unit Blueprint Compatibility
* Add/expose `compatible_doctrines` (array or role mapping) on unit blueprints in PostgreSQL so Rapid Docker filtering and conflict checks remain 100% data-driven.

### 1.3 Admin-Only Config Parameters
Add the following parameters to admin config only (never expose in player-facing match settings):
* `healing_rebind_range`: Distance threshold for `healing_loop` squads to snap back to their assigned dock's newly deployed squad.
* `multiplayer_ready_timer_sec`: Countdown duration (seconds) for multiplayer lobby ready-up.

### 1.4 Saved vs. Unsaved Loadout Separation
* Persist each player's last explicitly **saved** loadout independently from in-progress/unsaved lobby edits so a ready-timer expiry can cleanly launch the player with their last saved loadout.

---

## 2. 60Hz Go Simulation & Unit Behavior

### 2.1 Unified Faction Anchor (`PrimaryAnchor`)
* Expose a dynamic `PrimaryAnchor` per faction in the simulation loop:
  * Points to the faction's **Flagship** while alive.
  * If the Flagship is destroyed during a Base Defense match (with a Base present), automatically flips to the faction's **Base**.
* **Empty-Target Fallback:** Any squad whose doctrine target does not exist or is destroyed/depleted holds at `PrimaryAnchor`.
* **Economy Loop Continuity:** `harvesting_loop` units deliver to `PrimaryAnchor` so they seamlessly continue their economy loop with the Base if the Flagship is lost.

### 2.2 Doctrine Execution Rules
* **`resource_hunter`:** Pathfind to and patrol around the specified resource type; fallback to `PrimaryAnchor` if none exist.
* **`cargo_hunter`:** Pathfind to and target any available cargo; fallback to `PrimaryAnchor` if none exist.
* **`harvesting_loop`:** Execute native harvest -> deliver to `PrimaryAnchor` loop.
* **`flagship`:**
  * `ally`: Escort friendly flagship (`PrimaryAnchor`).
  * `enemy`: Hunt **nearest** enemy flagship (handles >2 player matches cleanly).
* **`structure_hunter`:** Pathfind to and engage the specified map object class/type; fallback to `PrimaryAnchor` if none exist.
* **`nearest_threat`:** Dynamic combat scan for closest enemy unit/squad; fallback to `PrimaryAnchor`.
* **`harvester_escort`:** Escort active friendly harvesters matching `doctrine_target_ref`; fallback to `PrimaryAnchor` if none are active.
* **`healing_loop`:**
  * Bound to assigned squad dock (`1–8`).
  * If the assigned squad is wiped, attach to the **nearest active friendly squad** (or hold at `PrimaryAnchor` if no friendly squads exist).
  * When the assigned dock deploys a fresh squad, check distance:
    * If `distance <= healing_rebind_range`: immediately snap back to the assigned squad.
    * Otherwise: stay on the fallback squad until it is wiped or the assigned squad enters `healing_rebind_range`.

---

## 3. AI Commander Gating (`spa_ai_commanders`)

* **Immutable Admin Config:** AI commanders **cannot** edit or rewrite their squad configurations; they stay locked to whatever is configured in Admin.
* **Deploy-Time Compatibility Gate:** Before queuing/deploying a dock, the AI commander verifies:
  1. All units in the dock are compatible with that dock's `doctrine_type`.
  2. The dock's doctrine and `doctrine_target_ref` are valid for the active map and current live game-state conditions (e.g., skip `structure_hunter` if that object class is not on the map; skip `resource_hunter` if that resource does not spawn on the map; skip `harvester_escort` if no matching harvester is deployed; skip `healing_loop` if no friendly squads are active).
* **In-Match Fallback:** Active AI squads use the exact same `PrimaryAnchor` fallback as human squads if targets vanish or their Flagship is destroyed.

---

## 4. Frontend: Fleet Docker, Map Intel & Conflict Glow

### 4.1 Reactive Active Map Manifest
* Whenever the host selects or changes a map in `ArenaMapModeCard.tsx`, sync a deduplicated manifest of the active map's present **Map Object classes/types** and **Resource types** to lobby state.

### 4.2 Global/Native Map Objects Dropdown
* Add a compact, collapsed-by-default **"Map Objects"** dropdown native to the Fleet Docker module header (`ArenaDockingCard.tsx`).
* Lists all map object classes/types present on the host's currently selected map and updates live when the host changes maps.

### 4.3 Doctrine Sub-Menus & Rapid Docker Gating
* Populate `structure_hunter` sub-menu strictly from the active map's present object types.
* Populate `resource_hunter` sub-menu strictly from the active map's present resource types.
* Populate `flagship` (`Ally` / `Enemy`), `harvester_escort` (harvester blueprints), and `healing_loop` (Docks `1–8`).
* **Rapid Docker Modal:** Filter selectable units strictly by `compatible_doctrines` matching the dock's currently selected doctrine.

### 4.4 Non-Destructive Conflict Validation (Bright Red Glow — No Auto-Clear)
* **Do NOT auto-clear** unit slots when switching doctrines or when the host changes maps.
* **Slot-Level Conflict (Unit vs. Doctrine):** If a slotted unit's `compatible_doctrines` does not match the dock's selected doctrine, apply a **bright red glowing background** to that specific unit sprite card.
* **Squad-Level Conflict (Map vs. Doctrine Target):** If the host switches to a map that lacks a dock's selected `structure_hunter` object class OR `resource_hunter` resource type, apply a **bright red glowing background** to **all** unit sprite cards in that affected squad. Switching back to a compatible map clears the glow automatically.
* **Required Code Comment:** Place this exact comment directly above the conflict glow color/style definition:
  `// TODO: Conflict bright-red glow color will later be moved to data-driven config.`

---

## 5. Lobby Ready-Up Logic & Multiplayer Timer

### 5.1 Player Ready Gate (`ArenaSeatRosterCard.tsx`, `ArenaMapModeCard.tsx`)
* **All-Human Ready:** Every occupied human seat must select **Ready** before the match starts. AI seats auto-report as Ready.
* **Conflict Block:** Players cannot toggle **Ready** if any dock has a bright-red glowing unit card (unit–doctrine mismatch or map–doctrine mix-up). Surface the blocking reason in `statusMsg`.
* **Map/Mode Change Reset:** Whenever the host changes the map or skirmish mode, immediately reset all human seats to **Unready** (and reset any active ready timer).

### 5.2 Ready Timer Rules
* **PvE & Single-Player Lobbies:** No ready timer.
* **Multiplayer Lobbies (2+ Human Seats):**
  * Server-authoritative countdown (`multiplayer_ready_timer_sec`) starts when the host clicks **"Ready Up!"**.
  * If all human players ready up before `0`, proceed to match start immediately.
  * **Timer Expiry Behavior:** If the timer hits `0` with one or more players still Unready, start the match anyway—throw Unready players into the match with their **last saved loadout** (discarding any unsaved/in-progress squad edits). Any saved-loadout target missing on the active map falls back cleanly to `PrimaryAnchor` on the server.

---

## 6. Verification Checklist
1. **Backend Build & Tests:** Run `go test ./...` and `go build ./cmd/server` with zero errors.
2. **Frontend Build:** Run `npm run build` with zero TypeScript or Vite bundling errors.
3. **Functional Checks:**
   * Switching maps updates the Fleet Docker "Map Objects" dropdown, `structure_hunter` sub-menu, and `resource_hunter` sub-menu live.
   * Incompatible units or map-mismatched `structure_hunter`/`resource_hunter` docks glow bright red without clearing slots, and block Ready.
   * PvE/Single-Player lobbies show no timer; Multiplayer lobbies start the countdown on host **"Ready Up!"** and launch Unready players with their last saved loadout on expiry.
   * `healing_loop` snaps back to its assigned dock only within `healing_rebind_range`, and falls back to nearest friendly squad / `PrimaryAnchor` otherwise.
   * AI commanders never alter admin configs and only deploy docks valid for the active map and live game state.
