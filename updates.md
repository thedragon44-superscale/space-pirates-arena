# CLI Handoff: Space Pirate's Arena — Viewport, Unified HUD, Skirmish Modes & Flagship AI

## STRICT CLI EXECUTION RULES (READ FIRST)
1. **One Section at a Time:** You MUST work on **only ONE section** per turn/cycle, strictly in the numbered order below (`1 → 2 → 3 → 4 → 5`). Do NOT begin, scaffold, or modify code for any subsequent section until the current section is verified, built, and explicitly approved by the user.
2. **UI Spec Questions First:** At the start of **every section**, before writing any code or migrations, ask concise, targeted questions to lock down exact UI specifications, layout measurements, styling, and edge cases for that section. Wait for the user's answers before implementing.
3. **Strict Token & Scope Discipline:** Only output tokens, analysis, file reads, and code changes that pertain **exclusively** to the single section currently in progress. Do not summarize future sections, do not pre-emptively refactor unrelated files, and do not output speculative code for later phases.
4. **Data-Driven Architecture:** Zero hardcoded gameplay/map/AI constants. All persistent configurations must flow cleanly between PostgreSQL (`spacetactics`), Go backend (`fleets-mercy`), FlatBuffers/WebSocket payloads, and React/TypeScript/WebGL frontend (`space-tactics-ui`).

---

## Update Roadmap (Execute Strictly in Order)

### Section 1: Viewport and Geometry
* **Goal:** Convert the playable arena from a boxed-in 1:1 square with side gutters into a **full-screen WebGL canvas (`100vw × 100vh`)**.
* **Key Requirements:**
  * Arena coordinate space and camera scaling fill the full widescreen viewport cleanly.
  * Remove hardcoded North/South base positioning; prepare map geometry to support arbitrary per-map base/anchor placements (e.g., corners or custom tactical layouts).
* **Gate:** Ask UI/viewport specification questions first → implement → verify build → wait for user approval before moving to Section 2.

---

### Section 2: Unified HUD
* **Goal:** Consolidate all in-match UI into a minimal, non-intrusive overlay over the full-screen canvas.
* **Key Requirements:**
  * **Top Seat Strip:** Compact versions of the existing seat cards lined up horizontally across the top edge. Only render cards for active seats on the current map. Pair with a slim match status & utility cluster (mission/mode, timer, `COMMS`, `SFX`, `MENU`).
  * **Bottom-Left Command Card:** Single ultra-compact floating card anchored at bottom-left containing:
    * **Left (`4 rows × 2 columns`):** Battalion Deploys (`1–8`).
    * **Right (`4 rows × 1 column`):** Flagship Navigation selector (4 rows matching the height of the battalion grid; hidden or adapted when not in Flagship Battle).
* **Gate:** Ask UI specification questions first → implement → verify build → wait for user approval before moving to Section 3.

---

### Section 3: Skirmish Modes
* **Goal:** Implement two distinct Arena Skirmish modes—**Base Defense** and **Flagship Battle**—with map-driven lobby seat counts.
* **Key Requirements:**
  * **Base Defense:** Stationary bases are created as configurable map objects inside the **Object Blueprint Creator** and placed anywhere in the Map Builder. Each placed base is assigned to a specific seat (`Seat 1..N`).
  * **Flagship Battle:** Uses mobile flagships spawned at each seat's map anchor instead of stationary bases.
  * **Map-Driven Player Count:** When selecting a map before a match, the number of bases/anchors placed on that map strictly determines the available player/commander seats (a match can only have as many players as there are bases on the map).
* **Gate:** Ask UI/lobby/Map Builder specification questions first → implement → verify build → wait for user approval before moving to Section 4.

---

### Section 4: Flagship Match Nav Options
* **Goal:** Implement the 4 mutually exclusive in-match navigational behaviors for mobile flagships and dynamic unit deployment from the flagship.
* **Key Requirements:**
  * **Zero Manual Flight Control:** Players steer their flagship strictly via 4 mutually exclusive nav states wired to the bottom-left `4×1` HUD selector:
    1. `HOLD` (anchor position, orient weapons toward threats)
    2. `ADVANCE` (push toward enemy objective/flagship to optimal engagement range)
    3. `ORBIT / KITE` (maintain optimal weapon range with lateral movement)
    4. `RETREAT` (withdraw toward friendly space/edge to regen shields and regroup)
  * **Flagship Unit Deployment:** In Flagship Battle, battalions (`1–8`) deploy directly from the flagship's live coordinates (with safe spawn offset).
  * Wire FlatBuffers/WebSocket command opcodes from frontend HUD to the Go simulation loop.
* **Gate:** Ask UI/interaction specification questions first → implement → verify build → wait for user approval before moving to Section 5.

---

### Section 5: Telemetry Triggers for AI Commander Flagship Nav Options
* **Goal:** Enable AI Commander bots (`spa_ai_commanders`) to dynamically switch between the exact same 4 flagship nav states (`HOLD`, `ADVANCE`, `ORBIT / KITE`, `RETREAT`) based on live match telemetry.
* **Key Requirements:**
  * **Database & Admin UI:** Add data-driven telemetry trigger configurations per AI Commander (e.g., `shield_pct`, `hull_pct`, `reengage_shield_pct`, `nearby_friendly_escorts`, `enemy_flagship_hull_pct`, `fleet_power_ratio`, `enemy_in_range`, `match_elapsed_sec`).
  * **Go Simulation Loop:** Evaluate each bot commander's configured telemetry triggers during the match tick to transition flagship nav states deterministically.
* **Gate:** Ask UI/Admin Config specification questions first → implement → verify build → complete handoff.

---

## Starting Instruction for CLI
Acknowledge these rules briefly and begin **Section 1: Viewport and Geometry** ONLY by asking your UI and viewport specification questions. Do not write code or discuss Sections 2–5 yet.

## psql -h 127.0.0.1 -U gameadmin -d space_pirates_arena -v ON_ERROR_STOP=1 -f backend/migrations/009_widescreen_arena_maps.sql

