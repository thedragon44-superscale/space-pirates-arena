# Telemetry Events Reference — Space Pirate's Arena

Complete inventory of all gameplay telemetry events in the codebase, grouped by subsystem:

1. [Semantic Combat Telemetry Hooks (`SPACommsEvent` / `telemetry_barks`)](#1-semantic-combat-telemetry-hooks-spacommsevent--telemetry_barks) — **6 server-side triggers** driving mid-match radio barks
2. [Authoritative FlatBuffers Arena Events (`SPAArenaEvent` / `ArenaEventKind`)](#2-authoritative-flatbuffers-arena-events-spaarenaevent--arenaeventkind) — **6 wire event kinds** (plus `None = 0`)
3. [Frontend Match Telemetry Stream (`useMatchTelemetryStream`)](#3-frontend-match-telemetry-stream-usematchtelemetrystream) — **13 tactical HUD feed tags** (6 server-backed, 6 snapshot-diffed, 1 local UI echo)
4. [Note: System & Performance Diagnostics Telemetry](#4-note-system--performance-diagnostics-telemetry) — periodic metrics snapshots (not discrete gameplay events)

---

## 1. Semantic Combat Telemetry Hooks (`SPACommsEvent` / `telemetry_barks`)

Authoritative 60Hz simulation hooks evaluated in memory by `BarkArbiter` against PostgreSQL-backed rows from `public.telemetry_barks`. When a hook selects an eligible bark, the server emits an `SPACommsEvent` in `SPAServerState.comms_events`.

**Source of truth:**
- Go constants: `backend/internal/models/campaign.go` (`AllSemanticTriggers`)
- Emission logic: `backend/internal/game/spacePiratesArena/spa_room.go` (`emitSemanticTelemetryLocked`)
- Arbiter & cooldowns: `backend/internal/game/spacePiratesArena/spa_comms.go` (`BarkArbiter`)
- FlatBuffers table: `schemas/space_pirates_arena.fbs` (`table SPACommsEvent`)
- Frontend metadata & admin matrix: `src/services/campaignService.ts` (`SEMANTIC_TRIGGER_META`), `src/components/admin/campaign/TelemetryTriggerMatrixPanel.tsx`, `src/components/admin/CommanderNarrativeSection.tsx`
- Live HUD consumer: `src/components/campaign/CommsHudOverlay.tsx`

| Trigger Key (`trigger_key`) | Go Constant | Firing Condition | Emission Site (`spa_room.go`) | Ally Preference (`preferAlly`) |
| :--- | :--- | :--- | :--- | :--- |
| `first_5w_deployed` | `TriggerFirst5WDeployed` | Fires once per match (`!r.first5WDeployed`) when an active match spawns a non-base unit with `WeightClass >= 5`. | Unit spawn (`~L3307–3310`) | `true` if spawning seat is `SeatKindHuman`, else `false` |
| `harvester_wiped` | `TriggerHarvesterWiped` | Fires whenever a unit with `IsHarvester == true` is destroyed and cleaned up. | `cleanupDestroyedLocked` (`~L4403–4405`) | `true` if destroyed harvester's seat is `SeatKindHuman`, else `false` |
| `flagship_hull_critical` | `TriggerFlagshipHullCritical` | Fires at most once per seat per round (`!r.flagshipCritSent[seat]`) when a base or command ship (`IsBase \|\| IsCommandShip`) drops to `<= 35%` hull (unified hull ratio, or minimum quadrant hull ratio). | `checkFlagshipCriticalTelemetryLocked` (`~L4743–4762`), invoked on projectile hit (`~L4204`) | `true` if damaged seat is `SeatKindHuman`, else `false` |
| `quadrant_shield_broken` | `TriggerQuadrantShieldBroken` | Fires when a projectile hit breaks a directional shield quadrant (`> 0` → `0`) on a non-base unit. | Projectile hit resolution (`~L4201–4203`) | `true` if attacker is a `SeatKindHuman` hitting a different seat, else `false` |
| `docking_under_fire` | `TriggerDockingUnderFire` | Two paths:<br>1. **On cargo offload:** any live harvester of that seat was attacked within the last `4s` (`4 * TickRateHz`) and is within `1.5× BaseOffloadRadius` of the offload point.<br>2. **Periodic check (every 30 ticks / `0.5s`):** any live harvester in `AIState == "RETURN"` was attacked within the last `3s` (`3 * TickRateHz`) and is within `1.8× BaseOffloadRadius` (default `135.0`) of its seat anchor. | 1. Cargo offload (`~L3606–3613`)<br>2. `checkDockingUnderFireTelemetryLocked` (`~L4764–4791`) | `true` if harvester's seat is `SeatKindHuman`, else `false` |
| `match_timer_milestone` | `TriggerMatchTimerMilestone` | Fires at match elapsed pacing checkpoints: `60s` (`1:00`), `150s` (`2:30`), and `240s` (`4:00`). | `checkMatchTimerMilestoneTelemetryLocked` (`~L4793–4805`) | Alternates by checkpoint index: `true` at `1:00`, `false` at `2:30`, `true` at `4:00` (`subjectSeat = -1`) |

### Arbiter, Wire TTL & HUD Delivery Rules
- **Specificity & Priority:** `BarkArbiter.EvaluateForIdentity` selects the highest `(priority, specificity)` candidate (`3` = exact commander/character match or generic ally XO with no explicit character, `2` = faction match, `1` = generic fallback); ties are broken randomly.
- **Fallback:** If `preferAlly` produces no eligible bark, `emitSemanticTelemetryLocked` falls back to the primary enemy AI commander (`preferAlly = false`).
- **Cooldowns:**
  - Global comms cooldown: `6s` (`defaultGlobalCommsCD`), preemptable if `priority >= lastGlobalPriority + 15`.
  - Per-commander / channel cooldown: `8s` (`defaultCommanderCommsCD`), preemptable if `priority >= lastGlobalPriority + 20`.
  - Per-bark `cooldown_sec` and `once_per_match` flags from `public.telemetry_barks`.
- **Wire TTL:** `commsEventTTLTicks = 30` (`~500ms` at 60Hz); clients deduplicate via `event_id`.
- **HUD Preemption:** `CommsHudOverlay` suppresses display & voice playback when `matchDialogueEnabled` is disabled (still marking `eventId` seen to prevent stale replays), and allows incoming barks with `priority >= activePriority` to preempt lower-priority chatter.

---

## 2. Authoritative FlatBuffers Arena Events (`SPAArenaEvent` / `ArenaEventKind`)

Discrete combat, economy, and elimination events serialized on the 60Hz FlatBuffers stream in `SPAServerState.events`.

**Source of truth:**
- Schema: `schemas/space_pirates_arena.fbs` (`enum ArenaEventKind`, `table SPAArenaEvent`)
- Emission & pruning: `backend/internal/game/spacePiratesArena/spa_room.go` (`pushEventLocked`, `pruneEventsLocked`), `spa_types.go` (`eventTTLTicks = 15`, `~250ms` at 60Hz)
- FlatBuffers encoder/decoder: `backend/internal/game/spacePiratesArena/spa_codec.go`, `src/parsers/spacePiratesArenaCodec.ts`
- Frontend consumers:
  - `src/hooks/useMatchTelemetryStream.ts` (bottom-bar tactical feed)
  - `src/components/spacePiratesArena/ArenaViewport.tsx` (world-space floating popups)
  - `src/audio/combatAudioBridge.ts` (discrete combat & economy SFX)

| Enum Value | `ArenaEventKind` | Emission Conditions & Labels | `seat_index` / `target_seat_index` | `amount` | Frontend Consumers |
| :---: | :--- | :--- | :--- | :--- | :--- |
| `0` | `None` | Sentinel / unused on wire. | — | `0` | Ignored |
| `1` | `CargoDelivered` | Normal (non-stolen) harvester cargo offload at base (`spa_room.go:3598–3605`).<br>Label: `+$<amount>` | `seat`: offloading seat<br>`target`: `-1` | Delivered resource amount | **Viewport:** seat-colored floating text (`1300ms`)<br>**Audio:** payout SFX for own seat<br>**HUD Stream:** *not read from `snap.events`* (represented by `HAUL` diff) |
| `2` | `CargoStolen` | Stolen cargo offload at base (`spa_room.go:3601–3605`).<br>Label: `STOLEN +$<amount>` | `seat`: thief seat<br>`target`: `-1` | Stolen resource amount | **HUD Stream:** `HEIST` (thief) or `STOLEN` (victim/observer)<br>**Viewport:** large yellow `#fde047` popup (`2000ms`)<br>**Audio:** high-multiplier (`10×`) payout SFX |
| `3` | `CargoDropped` | Two sites:<br>1. **Base raid ejection** (`spa_room.go:4319`): `BASE RAIDED $<amt>`<br>2. **Destroyed harvester spill** (`spa_room.go:4399`): `CARGO DROPPED $<dropAmt>` | `seat`: victim seat (base or harvester owner)<br>`target`: attacker seat | Dropped cargo amount | **HUD Stream:** `CARGO`<br>**Viewport:** orange `#fb923c` popup (`1300ms`) |
| `4` | `SeatEliminated` | Seat eliminated (`spa_room.go:4551–4561`).<br>Labels by `EliminationReason`:<br>• `BaseDestroyed` → `BASE DESTROYED`<br>• `BankruptNoUnits` → `FLEET WIPED`<br>• `Forfeit` → `FORFEIT`<br>• default → `ELIMINATED` | `seat`: eliminated seat<br>`target`: `-1` | `0` | **HUD Stream:** `ELIM`<br>**Viewport:** large rose `#fb7185` popup (`2000ms`)<br>**Audio:** capital ship explosion SFX |
| `5` | `BaseUnderAttack` | Two sites:<br>1. **Base hit by projectile** (`spa_room.go:4190–4193`), throttled to `> 3s` (`3 * TickRateHz`) since `LastDamagedTick`: `BASE UNDER ATTACK`<br>2. **Flagship destroyed while corner base survives** with `FlagshipLossDefersToBase` (`spa_room.go:4424–4428`): `FLAGSHIP LOST — DEFEND BASE` | `seat`: attacker seat<br>`target`: victim seat | `0` | **HUD Stream:** `ALERT` (coalesced `5000ms`)<br>**Viewport:** rose `#fb7185` popup (`1300ms`) |
| `6` | `ResourceMilestone` | Capital victory enabled (`EnableCapitalVictory && ResourceMax > 0`, `spa_room.go:3615–3623`), once per seat per threshold:<br>• `>= 75%` → `75% TO VICTORY`<br>• `>= 90%` → `90% TO VICTORY` | `seat`: milestone seat<br>`target`: `-1` | Current seat resource total | **HUD Stream:** `GOAL`<br>**Viewport:** large seat-colored popup (`2000ms`)<br>**Audio:** payout SFX for own seat |

---

## 3. Frontend Match Telemetry Stream (`useMatchTelemetryStream`)

The live tactical ticker rendered in `ArenaBottomBar.tsx` (used in both Arena and Campaign matches). Combines authoritative `SPAArenaEvent` messages, client-side snapshot diffs, and local UI deploy echoes into a capped FIFO list (`MAX_STREAM_ITEMS = 14`, `MAX_SEEN_EVENT_IDS = 512`).

**Source of truth:** `src/hooks/useMatchTelemetryStream.ts`

### 3a. From Authoritative `SPAArenaEvent` (6 tags)

| Tag | Tone | ID Prefix | Source `ArenaEventKind` | Message Format | Coalescing / Filtering |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `ALERT` | `danger` | `alert-` | `BaseUnderAttack` | `BASE UNDER ATTACK · SHD <pct>%` | Coalesced per victim seat within `5000ms` (increments `repeatCount`); own seat only (or all seats for observer). |
| `HEIST` | `emerald` | `heist-` | `CargoStolen` | `CARGO STOLEN · +$<amount>` | Emitted when local active player gained `totalStolen` or is `ev.seatIndex` (and not `ev.targetSeatIndex`). |
| `STOLEN` | `amber` | `stolen-` | `CargoStolen` | `CARGO STOLEN · $<amount>` | Emitted for observer or when local player is the victim of `CargoStolen`. |
| `CARGO` | `amber` | `cargo-` | `CargoDropped` | `CARGO DROPPED · $<amount>` | Shown if observer or local seat matches `seatIndex` or `targetSeatIndex`. |
| `GOAL` | `emerald` | `goal-` | `ResourceMilestone` | `<ev.label>` (fallback: `CAPITAL MILESTONE`) | Shown for own seat (or all seats for observer). |
| `ELIM` | `danger` | `elim-` | `SeatEliminated` | `<ev.label>` (fallback: `SEAT ELIMINATED`) | Shown if observer or local seat matches `seatIndex` or `targetSeatIndex`. |

### 3b. From Client-Side Snapshot Diffing (6 tags)

Evaluated per tracked seat (own seat for active players; all occupied seats for observers) after seeding an initial baseline on the first `Active` tick.

| Tag | Tone | ID Prefix | Trigger Condition | Message Format | Coalescing |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `WIPE` | `danger` | `wipe-` | One or more non-base, non-command-ship units present in the previous snapshot vanish from `snap.units`. | `<N> UNIT(S) LOST · <TOP 3 UNIT LABELS (+remainder)>` | Coalesced per seat within `1200ms` (`WIPE_COALESCE_MS`), accumulating counts per unit type. |
| `HARV` | `amber` | `harv-` | `currSeat.activeHarvesterCount < prevSeat.activeHarvesterCount`. | `HARVESTER LOST (<N> LEFT)` | None |
| `STALL` | `amber` | `stall-` | Immediately accompanies `HARV` when `currSeat.activeHarvesterCount === 0 && !currSeat.eliminated`. | `0 HARVESTERS ACTIVE` | None |
| `SHIELD` | `danger` | `shield-` | `prevSeat.baseShield > 0 && currSeat.baseShield <= 0` while `(baseAlive \|\| flagshipAlive) && !eliminated`. | `SHIELD DEPLETED` | None |
| `LOCK` | `danger` | `lock-` | `prevSeat.flagshipAlive && !currSeat.flagshipAlive`. | `FLAGSHIP LOST — DEPLOY LOCKED` (if `flagshipLossLocksDeploy`) or `FLAGSHIP DESTROYED` | None |
| `HAUL` | `emerald` | `haul-` | `currSeat.totalHarvested > prevSeat.totalHarvested`. | `DELIVERED +$<delta>` | Coalesced per seat within `1500ms` (`HAUL_COALESCE_MS`), summing `totalDelta` and incrementing `repeatCount`. |

### 3c. Local UI Echo (1 tag)

| Tag | Tone | ID Prefix | Trigger Condition | Message Format | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `DEPLOY` | `cyan` | `deploy-` | `pushDeployEcho(squadName, cost)` invoked during `MatchPhase.Active`. | `<SQUAD NAME> · -$<cost>` | Currently wired in `SpacePiratesArenaView.tsx` on squad deploy; not wired in `CampaignLiveMatch.tsx`. |

### Stream Lifecycle & Reset Behavior
- Resets state and clears entries whenever `roomId` or `roundNumber` changes, when entering `MatchPhase.Lobby` or `MatchPhase.Countdown`, or when `mySeatIndex` changes (seat swap or observer toggle).

---

## 4. Note: System & Performance Diagnostics Telemetry

Separate from the discrete gameplay events above, the codebase also uses the term **telemetry** for periodic performance and infrastructure **metrics snapshots** exposed in the Diagnostics Telemetry modal (`src/components/system/DiagnosticsTelemetryPanel.tsx`):

- **Backend snapshot (`GET /api/diagnostics/telemetry`):** `backend/internal/diagnostics/diagnostics.go` (`TelemetrySnapshot`) — host CPU/temp/memory, Go runtime/GC, PostgreSQL pool/ping, per-room 60Hz tick/sim/encode/WS queue metrics, and HTTP route latency histograms.
- **Client collector:** `src/services/diagnosticsCollector.ts` (`ClientDiagnosticsSnapshot`) — WebGL2/Canvas2D renderer info, rAF FPS, pointer-to-paint latency, event-loop lag, Long Task count, ping RTT/jitter, WebSocket arrival gap/throughput/interpolation starvation, and client HTTP waterfall timings.
