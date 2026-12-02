# CLI Handoff: Lag Triage, Match Dialogue Toggle, HUD Clearance & N/S/E/W Seats

## Context
- **Project:** `fleets-mercy` (*Space Pirate's Arena* / *Space Tactics*, DB `spacetactics`)
- **Stack:** Go backend + PostgreSQL + FlatBuffers binary WebSockets + React/TypeScript + Direct WebGL + Tauri
- **Observed Issues (from `video_1.mov` & recent updates):**
  1. Severe frame lag during active SPA battles.
  2. No quick toggle to turn match dialogue on/off.
  3. Mid-battle comms popups overlap player/fleet game-state readouts.
  4. Arena seats are still corner-based instead of **North, South, East, and West (`N / S / E / W`)**.

## 1. Lag & Performance Audit
- Profile recent changes in `spa_ai.go`, `spa_world.go`, `spa_env_physics.go`, FlatBuffers WebSocket broadcast frequency, and WebGL/React render loops.
- Eliminate per-frame React re-renders driven by high-frequency entity/projectile/telemetry updates; keep heavy rendering inside WebGL buffers/batches.
- Verify hardware/driver/thermal state on the test machine (`nvidia-smi`, CPU frequency/temps) during full-fleet combat.

## 2. Match Dialogue Toggle (`On / Off`)
- Add a persisted `match_dialogue_enabled` (boolean, default `true`) setting accessible from HUD/match controls.
- When disabled, suppress Comms-HUD popup rendering, voice/chirp playback, and audio ducking immediately without blocking WebGL gameplay.

## 3. Arena HUD Clearance & Cardinal (`N / S / E / W`) Seat Layout
- **Comms-HUD Placement:** Move mid-battle dialogue popups out of overlapping corner/state zones (such as top-center or a dedicated non-overlapping banner/card slot) with explicit margins clear of commander/fleet status panels and the 4x5 squad dock.
- **Cardinal Seats (`north`, `south`, `east`, `west`):** Refactor seat enums/labels, lobby/room seat assignment, AI commander slots, and arena spawn/deployment coordinates from corner seats to **North, South, East, and West**.
- Keep all seat and layout configuration dynamic/data-driven where applicable rather than hardcoded per-match hacks.

## 4. Verification Checklist
1. Active SPA match with multiple AI commanders, harvesters, and projectiles runs smoothly without severe frame drops.
2. Toggling match dialogue off immediately stops comms popups and voice clips while combat continues.
3. Mid-battle comms never overlap player/fleet stats or the 4x5 squad bar.
4. Lobby, AI slots, and arena spawns use `north`, `south`, `east`, and `west` seats cleanly.

## 5. Lobby Commander Selection & All-Bot Lobbies
- **No Lobby Difficulty Setting:** Remove the lobby difficulty selector completely. Bot skill, aggression, economy/deploy behavior, and tactical patterns are governed directly by each character's configured deploy/commander tuning rather than a global difficulty override.
- **All-Bot Lobbies Enabled:** Remove restrictions requiring at least one human player so all cardinal seats (`north`, `south`, `east`, `west`) can be assigned to AI commanders (for AI-vs-AI testing, showcases, and observation).
- **One-Click Card Character Picker:** Clicking any seat card opens a direct character selector from the character roster for both AI and human-controlled seats—eliminating multi-step setup clicks.
- **Human Seat Character Identity:** When a human controls a seat, assign their chosen character from the roster so match dialogue and comms triggers recognize the player's character when `match_dialogue_enabled` is `true`.
