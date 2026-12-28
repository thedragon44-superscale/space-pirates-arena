# CLI Handoff: Space Pirates Arena — Decoupled Weapon, Payload & Procedural VFX System

## 0. Hard Constraints (Do Not Violate)
- **Zero Hardcoding:** All weapon/payload stats live in PostgreSQL (`spa_unit_configs` + `extended_stats` JSONB) and compile into `db.SPCache` on load. Zero per-unit-class weapon branching in `spa_room_sim.go`.
- **60Hz Sim Budget (`16.6ms`):** Zero synchronous DB calls and zero per-tick heap allocations in `stepWeaponsLocked` / `stepProjectilesLocked`. Pre-allocate fixed-size slices on `SPARoom` and reset via `s = s[:0]`.
- **Pure FlatBuffers Over WebSockets:** Fixed-size inline structs only (no vtables, no strings in hot path). Keep 30Hz delta frames within ~1–4 KB.
- **Single-Draw-Call WebGL2 VFX:** All combat VFX render via `VfxBatcher` (`MAX_VFX_INSTANCES = 3072`, 16 floats/instance) and `INSTANCED_VFX_FS`. Zero-GC typed-array pools in `VfxEngine`.
- **Competitive IFF:** Cosmetic Kits may override projectile core/glow color, bolt style (`11..15`), muzzle (`16..18`), and death FX, but **never** override persistent field IFF perimeter rings or payload silhouettes.

---

## Slice 1: Config Cache Compilation & FlatBuffers Schema
**Goal:** Add compiled payload specs in Go + expand FlatBuffers schema with zero gameplay regression.

### 1.1 FlatBuffers (`schemas/space_pirates_arena.fbs`)
- Expand `ProjKind : ubyte`: add `Plasma = 6, Flak = 7, VortexMine = 8, PhaseDart = 9, NanitePod = 10`.
- Add enums:
  - `PayloadKind : ubyte` (`None = 0, KineticShred = 1, ThermalBurn = 2, EmpDrain = 3, OverpenPierce = 4, ConcussionSplash = 5, CryoField = 6, CorrosivePool = 7, RampThermalBeam = 8, GravitonWell = 9, SensorDecloak = 10, ShrapnelBurst = 11, NaniteCloud = 12`).
  - `FieldKind : ubyte` (`Cryo = 0, Graviton = 1, PlasmaBurn = 2, EmpStatic = 3, NaniteCloud = 4, ProximityMine = 5`).
  - `CombatFxKind : ubyte` (`KineticHit = 0, ThermalHit = 1, EmpHit = 2, RailgunPierce = 3, TorpedoDetonate = 4, FlakBurst = 5, ChainArc = 6, FieldDeploy = 7, ShieldBreak = 8`).
- Update `SPACompactProjectile` (24 bytes inline, 4-byte aligned): append `payload_kind: PayloadKind; flags: ubyte; reserved: ushort;`.
- Add inline structs:
  - `SPACompactBeam` (24B): `{ seat_index: byte; payload_kind: PayloadKind; cosmetic_kit_id: ushort; start: Vec2; end: Vec2; intensity_q8: ubyte; flags: ubyte; reserved: ushort; }`
  - `SPACompactField` (24B): `{ id: uint32; seat_index: byte; field_kind: FieldKind; flags: ubyte; reserved: ubyte; pos: Vec2; radius: float32; life_ratio_q16: ushort; reserved2: ushort; }`
  - `SPACombatFxEvent` (20B): `{ fx_kind: CombatFxKind; seat_index: byte; cosmetic_kit_id: ushort; pos: Vec2; aux: Vec2; }`
- Add `beams: [SPACompactBeam]`, `fields: [SPACompactField]`, `fx_events: [SPACombatFxEvent]` to `SPAServerState`. Keep `cryo_clouds` temporarily for backward compatibility.
- Regenerate Go and TypeScript FlatBuffers bindings.

### 1.2 Go Config & Cache (`db/` / `SPCache`)
- Add `weaponDeliveryType` (`single`, `burst_salvo`, `spread_fan`, `raycast_beam`, `deployable_field`, `hitscan_lance`) to `SPAUnitExtendedStats`.
- Define flat value struct `CompiledPayloadSpec` on `SPAUnitConfig` (fields: `Kind uint8`, `DeliveryKind uint8`, `SplashRadius`, `SplashFalloff`, `PierceCount`, `PierceDamageDecay`, `ArmorHardnessBypass`, `ArmorShredPct`, `ArmorShredSec`, `EmpDisableSec`, `ShieldDrainMult`, `DotDps`, `DotDurationSec`, `FieldKind`, `FieldRadius`, `FieldDurationSec`, `FieldStrength`, `ProxTriggerRadius`, `DecloakSec`, `SalvoCount`, `BeamRampMaxMult`).
- In `SPCache` load/reload: parse `weaponPayloadType` + `payloadConfig` into `CompiledPayloadSpec` once.
- **Cryo Migration:** If `projType == "cryo"` and `weaponPayloadType == ""`, auto-compile `Kind = PayloadCryoField`, `FieldKind = FieldCryo`, and copy `cryoRadius`, `cryoDurationSeconds`, `cryoSlowFactor`.

### 1.3 Verify Slice 1
- Run `go test ./...` and `npm run build` (or TS typecheck).
- Boot server against existing PostgreSQL DB; confirm live Practice Mode renders with zero regressions.

---

## Slice 2: Core Sim Delivery Patterns & Base 6 Payloads
**Goal:** Wire delivery patterns and make `rotary`, `laser`, `ion`, `railgun`, `torpedo`, and `cryo` mechanically distinct.

### 2.1 Backend Simulation (`spa_room_sim.go`, `spa_world.go`)
- Pre-allocate on `SPARoom`:
  - `fxEvents []CombatFxEvent` (cap 32; drop lowest-priority `KineticHit` if full; drain on 30Hz broadcast).
  - Hard broadcast caps: `projectiles <= 128`, `beams <= 16`, `fields <= 32`, `fxEvents <= 32`.
- **`stepWeaponsLocked`:**
  - Support `burst_salvo` (track `salvoRemaining` + `salvoCooldownTicks` on unit using `burstSalvoCooldown`), `spread_fan` (spawn `salvoCount` across `weaponDispersionBloom`), and `hitscan_lance` (immediate swept raycast + emit `RailgunPierce` FX event).
  - Apply Pilot Brain scalar multipliers at fire time (no map lookups).
- **`stepProjectilesLocked` & Damage Resolution:**
  - `KineticShred` (Rotary): apply non-stacking `armorShredPct` debuff (cap `0.50`) for `armorShredSec` before `ArmorMitigation`. Emit `KineticHit`.
  - `ThermalBurn` (Laser): apply hull DoT (`dotDps`, `dotDurationSec`). Emit `ThermalHit`.
  - `EmpDrain` (Ion): apply `shieldDrainMult` vs shields; on shield break or direct hit apply `empDisableSec` weapon/regen stall. Emit `EmpHit` / `ShieldBreak`.
  - `OverpenPierce` (Railgun): track pierced target IDs (fixed small array `[4]uint32` on projectile, zero heap alloc); pierce up to `pierceCount` with `pierceDamageDecay`; bypass `armorHardnessBypass` fraction of `ArmorHardnessRating`. Emit `RailgunPierce`.
  - `ConcussionSplash` (Torpedo): proximity fuse (`proxTriggerRadius`) or hit triggers radial AoE (`splashRadius`, `splashFalloff`) resolving quadrant from detonation-to-target vector + knockback impulse. Emit `TorpedoDetonate`.

### 2.2 Verify Slice 2
- Test all 6 base weapon types in Practice Mode.
- Confirm 60Hz tick remains `< 1ms` avg and `go test -bench` shows 0 allocs/op in projectile step.

---

## Slice 3: Unified Tactical Fields, Raycast Beams & Frontend Impact VFX
**Goal:** Unify all persistent AoE fields into `SPACompactField`, add `raycast_beam`, and wire `SPACombatFxEvent` into `VfxEngine`.

### 3.1 Backend Fields & Beams (`spa_room_sim.go`, `spa_env_physics.go`)
- Replace `CryoCloud` array with unified `TacticalField` pool (cap 32) supporting `Cryo`, `Graviton` (inward pull force + core DoT), `PlasmaBurn` (ablative melt + DoT), `EmpStatic` (periodic shield drain/jam), `NaniteCloud` (allied hull/ablative heal), and `ProximityMine` (arms after 1s, triggers on hostile entry).
- Implement `raycast_beam` (`beamRaycastDuration`): swept LoS check against asteroids/hostiles, ticks damage every 6 sim ticks (10Hz), ramps damage up to `beamRampMaxMult`, populates `SPACompactBeam`.
- Serialize `fields`, `beams`, and `fx_events` in FlatBuffers delta encoder; stop populating deprecated `cryo_clouds`.

### 3.2 Frontend VFX & Renderer (`src/renderer/vfxEngine.ts`, `src/renderer/webgl2/vfxBatcher.ts`)
- Add `VfxEngine.spawnCombatFx(evt: SPACombatFxEvent)` writing directly into existing pre-allocated `Float32Array` particle/ring pools (zero `new` allocations):
  - `KineticHit`: 4–6 reflected streak embers.
  - `ThermalHit`: glow orb + 3 sparks.
  - `EmpHit`: electric ring (`mode 1`) + 2 arc segments (`mode 20`).
  - `TorpedoDetonate`: shockwave (`mode 1`) + fireball (`mode 2`) + 12–16 radial embers + distortion ripple (`COMPOSITE_FS` mode 1) + proximity-scaled `shakeTrauma`.
  - `FlakBurst`: `mode 19` burst + 6 outward streaks.
  - `RailgunPierce`: entry/exit spark cones + 120ms fading lance.
- Replace Cryo-only field rendering with `renderTacticalFields(fields)` mapping `FieldKind` to shader modes (`Cryo=9`, `Graviton=10`, `PlasmaBurn=21`, `EmpStatic=22`, `NaniteCloud=23`, `ProximityMine=24`).
- Render `SPACompactBeam` using existing `mode 8` (dual-helix beam).
- Emit 1 pooled ember particle every 3rd frame for in-flight `Torpedo` projectiles.

### 3.3 Verify Slice 3
- Confirm Cryo fields render identically via `SPACompactField`.
- Verify zero GC spikes in Chrome DevTools during heavy Practice Mode wave combat.

---

## Slice 4: Analytic GLSL Shaders (Modes 19..24), Lighting & IFF Layering
**Goal:** Add new procedural shader modes, enforce GPU light/distortion budgets, and lock competitive IFF readability.

### 4.1 Shaders (`src/renderer/webgl2/shaders.ts` — `INSTANCED_VFX_FS`)
- Add analytic procedural modes (keeping single `drawArraysInstanced` call):
  - `19`: Flak 8-spike radial airburst flash (`param` = age).
  - `20`: Jagged 1D-noise EMP/chain lightning filament (`phase` = time seed).
  - `21`: Plasma/corrosive dual-frequency scrolling caustic pool.
  - `22`: EMP static interference disc with concentric scan rings.
  - `23`: Nanite repair cloud with rising procedural micro-crosses/hexes.
  - `24`: Proximity mine core + rotating segmented trigger-radius ring.
- **IFF Perimeter Lock:** Every `SPACompactField` renders a crisp 2px outer ring strictly in IFF color (Ally = Cyan/Teal, Enemy = Crimson/Amber, Neutral = White), bypassing Cosmetic Kit colors.

### 4.2 Lighting & Distortion Budgets (`SceneLightingCollector`, `COMPOSITE_FS`)
- **`LightsBlock` (32 lights max):**
  - Tier 1 (always): Capital kills, Torpedo detonations, Active Beams, Graviton/Plasma fields.
  - Tier 2 (remaining): Muzzle flashes, EMP hits.
  - Tier 3 (strided fill): In-flight projectiles.
- **`COMPOSITE_FS` (8 distortion wells max):** Reserve strictly for Graviton/Wormhole (mode 0) and Torpedo/Capital detonations (mode 1).

### 4.3 Verify Slice 4
- 4-player fleet stress test in Practice Mode on Intel iGPU / 940MX: confirm `VfxBatcher` count `< 3072`, stable frame pacing, and clear ally/enemy field readability with Cosmetic Kits equipped.

---

## Slice 5: Admin `UnitWeaponsTab`, `CombatAudioBridge` & Roster Rollout
**Goal:** Expose full 3-axis weapon editing in Admin UI, wire event-driven audio, and configure remaining ship roles in DB.

### 5.1 Admin UI (`UnitWeaponsTab.tsx`)
- Replace legacy `projType` + Cryo-only conditional block with:
  1. **3-Column Selector:** `Delivery Pattern` (`weaponDeliveryType`), `Projectile Archetype` (`projType`), `Payload Effect` (`weaponPayloadType`).
  2. **Dynamic Parameter Card:** Driven by declarative `PAYLOAD_UI_SCHEMAS[weaponPayloadType]` registry (`key`, `label`, `min`, `max`, `step`, `unit`, `default`) + delivery-specific fields (`burstSalvoCooldown`, `beamRaycastDuration`, `warpCanisterCapacity`).
  3. **Live Telemetry Strip:** Read-only computed Burst Damage, Sustained DPS (with cooldown/overheat), Shield DPS, and Effective Range.

### 5.2 Audio (`CombatAudioBridge`)
- Subscribe directly to `SPACombatFxEvent`, `SPACompactBeam`, and `SPACompactField`.
- Add per-category throttle gates (`KineticHit`: 50ms, `EmpHit`: 80ms, `TorpedoDetonate`: 120ms), max 12 concurrent combat voices, and camera-distance attenuation.
- Start/stop looping hums for active beams/fields with 100ms gain ramps.

### 5.3 DB Roster & Cleanup
- Remove deprecated `cryo_clouds` field from `space_pirates_arena.fbs` and regenerate bindings.
- Seed/update `spa_unit_configs` in PostgreSQL for `vortex_minelayer`, `specter_jammer`, `aegis_repair`, `plasma_skimmer`, `cryo_flak`, `lancer_corvette`, `torpedo_bomber`, `battalion_command_ship`, and `flagship`.

### 5.4 Verify Slice 5
- Edit a unit's delivery/payload in Admin Console -> Save -> immediately test in Practice Mode without restarting Go server.
