# CLI Handoff: Space Pirates Arena — Lobby Performance & Network Audit

## 1. Telemetry Baseline (`2026-12-07T06:02:23Z`)
- **API Host:** `https://spa.streetcode101.com` (`streetcode101`, Linux ARM64, Go 1.26)
- **Room / State:** `pve-wrjv` | `phase: "lobby"` | `units: 0` | `projectiles: 0`
- **Client Settings:** `rendererMode: "webgl2"`, `resolutionScale: "native"`, `renderDelay: 35`

### Verdict
The Go backend is idle and healthy (`load1: 0`, `51.25 °C`, `16.25 MB` RSS, `0.01 ms` avg tick, `0` overruns, `0` dropped WS frames, `0.4–2.8 ms` HTTP).  
The bottleneck is **severe client main-thread blocking during `phase: "lobby"`**, which also inflates client-side WebSocket arrival gaps, frame coalescing, and ping/jitter readings.

### Key Metrics
| Area | Observed Metric | Notes |
| :--- | :--- | :--- |
| **Main Thread** | `15.27 FPS` (`65.5 ms` avg / `225 ms` p95 / `310 ms` max) | `menuBackdropMounted: false`, `arenaViewportMounted: false` (`0 ms` measured draw/render) |
| **Input & Loop** | `pointerToPaintMs`: `267 ms` p95 (`299 ms` max, 60 samples) | Active tab (not background-throttled) |
| **Event Loop** | `eventLoopLagMs`: `97.59 ms` avg / `460 ms` p95 / `573 ms` max | `longTaskSupported: false`, `jsHeapUsedMb: null` (WebKitGTK / Safari / Firefox) |
| **WebSocket** | `133 / 214` coalesced (62%), gap `283 ms` p95 / `545 ms` max | Server broadcasts clean `10 Hz` (~`3 KB` frames); stalls cause burst draining |
| **Ping** | `rttMs`: `126 ms` last / `237.82 ms` avg / `595 ms` max | `lastServerMs: 0.05 ms`; `491 ms` p95 jitter mirrors main-thread stalls |
| **HTTP** | `POST /api/arena/sp/rooms/create`: `491.5 ms` avg (`1.62 ms` server) | Uncached CORS `OPTIONS` preflights + duplicate boot/lobby fetches |

---

## 2. Prioritized Investigation Targets

### P0: Unattributed Main-Thread Stalls in Lobby
Neither instrumented canvas (`menuBackdrop`, `arenaViewport`) is mounted, yet the main thread stalls for `225–573 ms`. Audit in this order:
1. **10 Hz WebSocket / Store Re-Render Fan-Out**
   - Inspect how incoming `10 Hz` FlatBuffers snapshots and telemetry updates mutate Zustand stores or React state while `phase === "lobby"`.
   - Check if lobby views (`SpacePiratesArenaView.tsx`, `ArenaLobbyView.tsx`, `ArenaDockingCard.tsx`, `ArenaMapModeCard.tsx`, `ArenaSeatRosterCard.tsx`, `ArenaCommandCard.tsx`) subscribe to broad store slices or re-render full DOM trees on every tick/telemetry sample.
2. **Heavy CSS Compositing (Especially on WebKitGTK / Tauri Linux)**
   - Audit lobby stylesheets and Tailwind classes for `backdrop-filter` / `backdrop-blur-*`, large `box-shadow` stacks, SVG filters, or continuous CSS animations rendered at `resolutionScale: "native"`.
   - On WebKitGTK (Linux Tauri), stacked `backdrop-filter` layers and large shadows can drop frame rates into the teens even with zero JS canvas work.
3. **Uninstrumented Loops or Lingering WebGL2 Contexts**
   - Search for any `requestAnimationFrame` loops, `setInterval` timers, telemetry collectors, or hidden WebGL2/2D canvases still ticking while `menuBackdropMounted` and `arenaViewportMounted` report `false`.

### P1: Uncached CORS Preflights (`OPTIONS`)
- Backend logged `OPTIONS` preflights for `/api/me`, `/api/arena/sp/loadouts`, and `/api/arena/sp/rooms/create`.
- At ~`126–180 ms` baseline RTT, each uncached preflight adds a full round-trip (pushing `rooms/create` to `462–521 ms`).
- **Fix:** Ensure Go CORS middleware returns `Access-Control-Max-Age` (e.g., `7200` or `86400`; browsers clamp to their engine cap instead of the `5s` default).

### P2: Duplicate Boot & Lobby API Fetches
- `GET /api/templates` (`42.8 KB`) fired twice within ~1 second (`...310679` and `...311738`).
- Full lobby bundle (`config`, `maps`, `lore-ai`, `loadouts`, `rooms/create` — ~`100 KB` total) fired twice ~21 seconds apart.
- **Fix:** Check `useEffect` dependencies, duplicate mount paths, or unguarded fetches; deduplicate in-flight requests and cache static/semi-static payloads (`/api/templates`, `/api/maps`, `/api/arena/sp/config`, `/api/arena/sp/lore-ai`) in memory or via `ETag` / `Cache-Control`.

### P3: Telemetry Accuracy (Optional Follow-Up)
- Client-side `ping.rttMs` and `websocket.arrivalGapMs` are currently distorted by main-thread event-loop stalls.
- Consider flagging samples recorded during high `eventLoopLagMs` or isolating ping probes so real network jitter is distinguishable from UI blocking.

---

## 3. CLI Execution Workflow (Audit First — Step-by-Step)
Do **not** rewrite files blindly. Follow this sequence:
1. **Audit P0 (State & Loops):** Locate the WS message handler, telemetry collector, and lobby store selectors. Report which components re-render on `10 Hz` WS frames or telemetry ticks in `phase: "lobby"`.
2. **Audit P0 (CSS / Compositing):** Grep lobby components and shared UI primitives for `backdrop-blur`, `backdrop-filter`, `animate-`, and heavy shadows. List hits by file.
3. **Audit P1 & P2 (Network):** Inspect the Go CORS middleware for `Access-Control-Max-Age` and trace why `/api/templates` fires twice on boot.
4. **Propose Plan:** Present a minimal, one-file-at-a-time fix plan before editing code.

---

## 4. Verification Criteria
After fixes, recapture the same lobby telemetry snapshot and verify:
- `mainThread.fps` >= `55` (up from `15.27`)
- `mainThread.eventLoopLagMs.p95` < `20 ms` (down from `460 ms`)
- `mainThread.pointerToPaintMs.p95` < `32 ms` (down from `267 ms`)
- `websocket.coalescedFrames` near `0%` (down from `62%`) and `arrivalGapMs.p95` ~`100–130 ms`
- `GET /api/templates` executes once per boot; repeated lobby requests skip redundant `OPTIONS` preflights
