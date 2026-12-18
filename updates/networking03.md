# GEMINI CLI HANDOFF: SPA Telemetry Remediation (GPU Fill-Rate, Adaptive Interpolation & Backend Metrics)

## 1. Context & Target Architecture
- **Project:** Space Pirates Arena (`spa.streetcode101.com`)
- **Stack:** Go 1.26 + FlatBuffers binary WebSockets + PostgreSQL (hosted on `streetcode101` ARM64) | React + TypeScript + Vite + direct WebGL2/Canvas2D in Chrome
- **Reference Capture:** `2026-12-18T01:25:02.228Z` | Room: `pve-hahb` | Settings: `rendererMode: "webgl2"`, `resolutionScale: "1.5x"`, `renderDelay: 75`

### Diagnosed Bottlenecks
1. **GPU / Compositor Bottleneck (~22 FPS):** JS main thread is healthy (`arenaViewportRenderMs` avg `2.55 ms`, max `4 ms`, `longTaskCount: 0`, heap `16.28 MB`), yet `frameMs` is pinned at `45.56 ms` avg (`50.1 ms` p95). Rendering at `1.5x` (`2.25x` pixel count) is saturating GPU fill-rate or running on a software WebGL fallback.
2. **Network Jitter & TCP Stalls Starving `renderDelay: 75`:** Server ping execution is instant (`lastServerMs: 0.05 ms`) and bandwidth is minimal (`3.03 kbps`, max `2.5 KB` frames), but `rttMs` averages `379.47 ms` (p95 `1,734.5 ms`), `jitterMs` averages `219.6 ms`, `arrivalGapMs` hit `3,288.8 ms` max (`86.22 ms` avg), and `36 / 340` frames (`10.6%`) coalesced. A static `75 ms` interpolation buffer constantly starves under an `86.22 ms` average arrival gap.
3. **Missing Server Visibility (`"backend": null`):** The capture lacks live Go tick-loop and outbound WebSocket queue metrics, leaving server-side GC or tick stalls unverified.

---

## 2. Scope & Guardrails
- **Inspect First:** Locate the exact telemetry collector, WebGL2 viewport/canvas sizing logic, WebSocket/FlatBuffers snapshot buffer, and Go backend telemetry endpoint before modifying files.
- **No Unrelated Refactors:** Do not alter gameplay mechanics, HUD layout, or FlatBuffers schema fields unless strictly required for telemetry reporting.
- **Data-Driven & Non-Destructive:** Keep existing telemetry JSON keys intact; only add new diagnostic fields so existing capture tooling remains backward-compatible.

---

## 3. Task Breakdown

### Task A: WebGL2 Renderer Diagnostics & Resolution Scaling Audit (Frontend)
1. **Capture GPU Identity in Telemetry:**
   - Query `WEBGL_debug_renderer_info` on the active WebGL2 context and record `renderer` (`UNMASKED_RENDERER_WEBGL`), `vendor` (`UNMASKED_VENDOR_WEBGL`), `devicePixelRatio`, and actual backing buffer dimensions (`canvas.width`, `canvas.height`) inside the client telemetry snapshot.
   - Add a derived boolean `isSoftwareRenderer` matching common software fallbacks (`SwiftShader`, `llvmpipe`, `Software`, `Basic Render Driver`).
2. **Audit `resolutionScale` vs. `devicePixelRatio`:**
   - Inspect how `resolutionScale` (`1.5x`) is applied to the WebGL2 canvas. Verify it is not multiplying on top of `window.devicePixelRatio` unexpectedly.
   - Ensure `1.0x` is cleanly selectable and consider defaulting to `1.0x` (or auto-capping) when `isSoftwareRenderer` is true or when `frameMs.avg` exceeds `33 ms` while `arenaViewportRenderMs.avg` remains under `8 ms`.
3. **Check for Implicit GPU Stalls:**
   - Scan the WebGL2 render loop for synchronous pipeline flushes (`gl.finish()`, `gl.readPixels()`, unnecessary texture reallocations per frame) and report any findings.

### Task B: Adaptive `renderDelay` & Buffer Starvation Telemetry (Frontend)
1. **Implement Adaptive `renderDelay` Mode:**
   - Keep manual/fixed `renderDelay` support for testing, and add an adaptive mode (defaulting to enabled or toggleable in client settings) that computes a smoothed target delay from live WebSocket `arrivalGapMs` and `jitterMs` (e.g., `clamp(baseTickMs + 1.5 * ewmaJitterMs, 75, 250)`).
   - Slew `effectiveRenderDelayMs` gradually per frame (e.g., max `±1–2 ms` per frame) so changes never cause visible rubber-banding or timestamp snaps.
2. **Add Buffer Health Counters to Telemetry:**
   - Track and emit in `client.websocket` (or `client.interpolation`):
     - `effectiveRenderDelayMs` (current live value)
     - `bufferStarvationCount` (number of frames where render timestamp ran past the latest buffered snapshot)
     - `maxExtrapolationMs` (worst-case overshoot when starved)
3. **Audit Frame Coalescing:**
   - Verify that when bursty TCP deliveries arrive (`arrivalGapMs: 0.1 ms`, `coalescedFrames` incrementing), intermediate FlatBuffers snapshots are cleanly folded into the ring buffer without triggering redundant state rebuilds or allocations.

### Task C: Populate `backend` Telemetry Object (Backend — Go 1.26 & Frontend Wiring)
1. **Diagnose `"backend": null`:**
   - Trace why the telemetry export produced `"backend": null` (e.g., unauthenticated/failed fetch, missing route wiring, or timeout under high RTT) and record any fetch error in the capture instead of silently writing `null`.
2. **Expose Live Go Room & Runtime Metrics:**
   - Ensure the backend telemetry payload for the active `roomId` reports:
     - Room tick duration (`avgMs`, `p95Ms`, `maxMs`, configured tick Hz)
     - Outbound WebSocket send queue depth / write duration / slow-client drops
     - Go runtime stats (`numGoroutine`, `heapAllocMb`, recent GC pause count and max pause ms)
     - Active entity/projectile counts for the room

---

## 4. Execution & Verification Checklist
1. **Audit Phase:** List all files that will be touched for Tasks A, B, and C, plus any GPU stall or `resolutionScale` bugs found during inspection.
2. **Implementation Phase:** Apply scoped edits for Tasks A, B, and C.
3. **Verification:**
   - Run a capture at `resolutionScale: "1.0x"` vs `"1.5x"` and confirm `webglRenderer`, `canvasWidth/Height`, and `isSoftwareRenderer` appear in the JSON.
   - Verify `fps` and `frameMs` delta between `1.0x` and `1.5x` to confirm whether fill-rate or software fallback caused the `21.95 fps` cap.
   - Simulate network jitter/bursts (Chrome DevTools Network throttling or local delay) and confirm `effectiveRenderDelayMs` smoothly expands above `75 ms` and `bufferStarvationCount` drops.
   - Confirm the exported telemetry JSON populates the `backend` object with live Go tick and GC stats (or logs an explicit error if unreachable).
