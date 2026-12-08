# CLI Handoff: Eliminate In-Match Input/Deploy Delay & Trim WS Snapshot Bloat

## Problem Summary (Verified via Production DevTools WS Trace)
- **Live Stack:** `spa.streetcode101.com` -> Cloudflare Tunnel -> Nginx (`dist/` + `/api/` + `/ws/`) -> Go backend (`:8080`) on Raspberry Pi 5.
- **What's Working:** Initial page load and lobby UI are snappy (Nginx Gzip + immutable asset caching active; `/api/templates` responds in ~3.2 ms).
- **What's Lagging:** Noticeable input/deploy delay during active matches.
- **Observed WebSocket Telemetry:**
  - Outgoing deploy commands fire over `/ws/` as `20 B` binary FlatBuffers frames.
  - Incoming server snapshots are **`16.0–16.7 kB` per frame at ~30 Hz** (~490 kB/s / ~4 Mbps per player).
  - Immediately after a `20 B` outgoing command, incoming frames stall for **~200 ms** and then dump in a burst of 3x `16.4 kB` frames (upload/tunnel bufferbloat + heavy per-tick serialization/decode pressure).

---

## Hard Constraints
- **Audit first, edit second:** Complete Phase 1 and report findings + proposed schema/code changes before modifying any files.
- **Binary FlatBuffers only:** Keep all `/ws/` traffic strictly binary FlatBuffers (no JSON over WebSockets).
- **Zero hardcoding / data-driven:** Do not hardcode unit stats, map objects, or config values.
- **Single-concern incremental edits:** Keep diffs scoped; preserve existing `React.memo`, WebGL2 render loop, and Zustand telemetry boundaries.

---

## Phase 1: Read-Only Audit (Do This First — Do Not Edit Yet)
1. **Locate & measure the Go tick serializer and broadcast loop:**
   - Find where the `~30 Hz` FlatBuffers snapshot is built and broadcast to room clients.
   - Break down **what is consuming `16.4 kB` per frame** during a PvE match (e.g., static `env_objects`, repeated string fields like names/IDs/textures, unchanged player/lobby metadata, full squad definitions, projectile/unit arrays).
2. **Audit the incoming `20 B` deploy opcode path on the Go server:**
   - Trace the WebSocket read handler for squad deploy (`1–8`) and flagship nav (`Q/W/E/R`).
   - Check for any **synchronous PostgreSQL queries**, heavy allocations, or **room mutex contention** delaying command processing or broadcast pickup.
3. **Audit the frontend WS decode & React/Zustand update path:**
   - Check how incoming `16 kB` frames are decoded and pushed to WebGL2 vs. React HUD state.
   - Verify whether every 30 Hz frame triggers React/Zustand re-renders or main-thread work that delays keypress/click handlers.

**Phase 1 Output Required:**
- Exact file paths and function names involved.
- Estimated byte-size breakdown of the `16.4 kB` snapshot (static vs. dynamic fields).
- Confirmation of whether the deploy handler touches Postgres or blocks on a lock.
- Proposed plan for Phase 2 & Phase 3 (wait for my approval before editing).

---

## Phase 2: Backend Payload Trim & Broadcast Decoupling (After Approval)
1. **Separate static room/map state from per-tick dynamic state:**
   - Send static `env_objects`, map geometry, and immutable unit/player metadata **once on room join** (or only on mutation/event), not inside every tick snapshot.
   - Replace repeated strings in hot tick arrays with compact numeric IDs/enums where applicable in the FlatBuffers schema.
2. **Decouple simulation tick from network broadcast rate:**
   - Keep authoritative Go physics/AI simulation at its current tick rate (e.g., 30 Hz), but broadcast network snapshots at **15–20 Hz** (every `50–66 ms`)—configurable, not hardcoded.
   - Ensure critical player commands (deploy spawn, flagship nav change) are picked up on the very next simulation tick with zero DB I/O on the hot path.

---

## Phase 3: Frontend Sync & Perceived Latency Polish (After Approval)
1. Regenerate TypeScript FlatBuffers bindings if the schema changed and update the WS parser to merge static join state with lean dynamic ticks.
2. Ensure the WebGL2 renderer smoothly interpolates at 60 FPS from the 15–20 Hz snapshots while keeping React HUD updates throttled (no 30 Hz React re-renders).
3. Add immediate local feedback on deploy keypress (button press state / SFX / optional warp-in indicator) so input feels instant while waiting for authoritative spawn confirmation.

---

## Verification & Acceptance Criteria
- **Snapshot Size:** Combat ticks in DevTools `WS -> Messages` drop from `~16.4 kB` to **`<= 2–4 kB`**.
- **Bandwidth:** Per-player WS stream drops from `~490 kB/s` to **`<= 60–80 kB/s`**.
- **Frame Pacing:** No `~200 ms` burst stalls after sending a `20 B` deploy frame.
- **Build & Deploy Checks:**
  - `go test ./...` / Go backend builds cleanly via `space-pirates-arena.service`.
  - `npm run build` succeeds with zero TypeScript errors.
