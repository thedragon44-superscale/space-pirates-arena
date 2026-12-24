# CLI Handoff: Settings Architecture (Universal Client Settings vs. Dev Tuning)

## Architectural Rule
Strictly separate **hardware/connection-specific preferences** from **global game rules**:
- **Universal Client Settings** live per-device in `localStorage` so constrained GPUs (e.g., 940MX, Intel iGPU) can scale down without downgrading high-end clients.
- **Dev Tuning** lives globally in PostgreSQL (Admin Suite) so simulation rules, balance, and anti-abuse network bounds stay identical across all players in a match.

---

## 1. Universal Client Settings (Per-Device / `localStorage`)
- **Storage:** `localStorage` (`spa_graphics_config_v1`)
- **UI Location:** Right-side Account / Settings Sidebar (accessible to all players)
- **Settings to Keep Here:**
  - `preset` (`auto` | `low` | `medium` | `high` | `custom`)
  - `renderScale` (`0.5` | `0.65` | `0.75` | `0.85` | `1.0`) — scales WebGL2 backing buffer only; React DOM HUD stays at native `devicePixelRatio`
  - `pbrQuality` (`low` | `medium` | `high`) — controls `uPbrQuality` shader uniform
  - `particleBudget` (`0.25` | `0.6` | `1.0`) — scales client-side thruster/explosion particle pools
  - `frameCap` (`vsync` | `60` | `30`) — client `requestAnimationFrame` pacing cap
  - `dynamicResolution` (`boolean`) — auto-steps `renderScale` to hold target `frameMs`
  - `antialias` (`boolean`) — WebGL2 MSAA context flag (applies on reload)
  - `netSmoothing` (`tight` | `balanced` | `high_jitter` | `adaptive`) — player's local interpolation preference
  - `renderDelayMs` (`number`) — local target delay, always clamped to global Dev Tuning min/max bounds
  - `showPerfHud` (`boolean`) — lightweight overlay toggle showing live FPS, `frameMs`, active `renderScale`, and WebSocket `arrivalGapMs` (can optionally be gated behind an admin flag)

---

## 2. Dev Tuning (Global / Admin Suite / PostgreSQL)
- **Storage:** PostgreSQL (global config / admin tuning tables)
- **UI Location:** Admin Console / Dev Tuning tabs (admin-only)
- **Settings to Keep Here:**
  - Server snapshot broadcast rate (Hz)
  - Hard network interpolation safety bounds (`minRenderDelayMs`, `maxRenderDelayMs` — e.g., `65ms` to `200ms`) so clients cannot abuse interpolation timing
  - Gameplay-affecting visibility, fog-of-war, or entity culling limits
  - All global simulation and balance parameters (ship physics, weapon stats, sensor ranges, AI/pilot doctrines, match timers)

---

## 3. Implementation Guardrails
1. **Never persist graphics/pacing knobs to PostgreSQL.** `renderScale`, `frameCap`, `pbrQuality`, `particleBudget`, and `antialias` must remain strictly client-side.
2. **Clamp client network delay against Dev Tuning bounds.** When applying `renderDelayMs` (fixed or adaptive), enforce `Math.min(devConfig.maxRenderDelayMs, Math.max(devConfig.minRenderDelayMs, clientDelayMs))`.
3. **Keep React HUD decoupled.** Client settings must never scale down DOM/CSS UI elements—only the WebGL2 `<canvas>` backing buffer and shader/particle budgets.
