# Space Pirates Arena — Pilot-Bound Cosmetics, Full-Lever FX & Collector Card System (Phase 1 CLI Handoff)

> **Scope:** End-to-end Phase 1 implementation of **Pilot-Bound Signature Cosmetic Kits** (`sp_cosmetic_kits`) across PostgreSQL, Go `SPACache`, 60Hz FlatBuffers, unified `RGBA16F` GPU Palette LUT shaders, Fleet Docker offscreen thumbnail baking, 4-layer Pilot Collector Cards, and the Pilot Kit Creator authoring UI using the existing `ColorSwatchPicker` studio.

---

## 1. Hard Architectural Guardrails (Non-Negotiable)

1. **Zero Hardcoding / Zero Mock Data:** Every cosmetic kit, color, PBR parameter, FX preset, and collector card layer lives in PostgreSQL and loads into thread-safe `db.SPACache`.
2. **Pure FlatBuffers on 60Hz Hot Path:** Stream only `uint16` `cosmetic_kit_id` (`0` = default) in `SPACompactUnit` / `SPAUnit` / `SPASeatState`. Never send strings or JSON per tick.
3. **16ms Tick Protection:** Zero synchronous SQL queries in the arena tick loop. All kit/pilot resolutions read from `SPACache.Mu.RLock()`.
4. **Preserve 16-Float `ShipBatcher` Stride:** Do **not** expand `ShipBatcher` beyond 16 floats/instance. Pack `kitLutIndex` into the currently unused `a_emissiveOverride.a` (`d[o + 15]`) slot and read all material/pattern/color data from a GPU `RGBA16F` `DataTexture` LUT.
5. **Faction-Locked Shield IFF:** Shield resting/primary RGB **must remain locked to `u.factionColor`** for instant 2v2 and 4-player FFA readability. Kits customize shield *pattern*, *hex scale*, *pulse speed*, *fresnel power*, and *impact ripple flash tint* only.
6. **Idempotent SQL Migrations:** Use `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, and `ON CONFLICT DO NOTHING`.
7. **UI & Portal Hygiene:** Use the existing `ColorSwatchPicker` (`src/components/.../ColorSwatchPicker.tsx`, which portals `ColorStudioPopover` to `document.body` at `z-[120]`) for every color field. Gate `react-hotkeys-hook` whenever a `<Dialog>` is open.

---

## 2. Database Schema & Migration (`backend/migrations/038_spa_pilot_cosmetic_kits.sql`)

Create an idempotent migration that introduces `sp_cosmetic_kits` and binds it to pilots (locked signature identity) and AI commanders.

```sql
-- 038_spa_pilot_cosmetic_kits.sql

CREATE TABLE IF NOT EXISTS public.sp_cosmetic_kits (
    id SERIAL PRIMARY KEY,
    wire_id SMALLINT NOT NULL UNIQUE CHECK (wire_id > 0),
    slug TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    rarity TEXT NOT NULL DEFAULT 'common' CHECK (rarity IN ('common', 'rare', 'epic', 'legendary')),

    -- Hull & PBR Material Overrides
    primary_hex TEXT NOT NULL DEFAULT '',
    secondary_hex TEXT NOT NULL DEFAULT '',
    emissive_hex TEXT NOT NULL DEFAULT '',
    emissive_gain REAL NOT NULL DEFAULT 1.0,
    roughness_bias REAL NOT NULL DEFAULT 0.0,   -- [-0.50 .. +0.50]
    metallic_bias REAL NOT NULL DEFAULT 0.0,    -- [-0.50 .. +0.50]
    finish_mode SMALLINT NOT NULL DEFAULT 0,    -- 0=Satin, 1=Matte, 2=Anodized, 3=Chrome, 4=Iridescent
    pattern_type SMALLINT NOT NULL DEFAULT 0,   -- 0=None, 1=RacingStripe, 2=Chevrons, 3=SplinterCamo, 4=HexArmor, 5=NoseFade, 6=EnergyVeins, 7=HoloSheen
    pattern_scale REAL NOT NULL DEFAULT 1.0,
    anim_speed REAL NOT NULL DEFAULT 0.0,       -- 0 = static; >0 = animated exotic/heartbeat
    wear_amount REAL NOT NULL DEFAULT 0.0,      -- [0.0 .. 1.0] edge paint chipping
    glb_asset_url TEXT NOT NULL DEFAULT '',

    -- Shield FX (Primary RGB locked to Faction for IFF)
    shield_pattern SMALLINT NOT NULL DEFAULT 0, -- 0=HexGrid, 1=SmoothBubble, 2=VoronoiLattice, 3=TechRings
    shield_hex_scale REAL NOT NULL DEFAULT 1.0,
    shield_pulse_speed REAL NOT NULL DEFAULT 1.0,
    shield_fresnel_power REAL NOT NULL DEFAULT 2.4,
    shield_impact_hex TEXT NOT NULL DEFAULT '',

    -- Thruster Plume FX
    trail_core_hex TEXT NOT NULL DEFAULT '',
    trail_outer_hex TEXT NOT NULL DEFAULT '',
    trail_width_scale REAL NOT NULL DEFAULT 1.0,
    trail_length_scale REAL NOT NULL DEFAULT 1.0,
    trail_style SMALLINT NOT NULL DEFAULT 0,    -- 0=Ion, 1=Plasma, 2=SolarFlare, 3=VoidSmoke

    -- Projectiles, Tracers & Combat FX
    proj_core_hex TEXT NOT NULL DEFAULT '',
    proj_glow_hex TEXT NOT NULL DEFAULT '',
    tracer_hex TEXT NOT NULL DEFAULT '',
    muzzle_hex TEXT NOT NULL DEFAULT '',
    explosion_hex TEXT NOT NULL DEFAULT '',

    -- 4-Layer Pilot Collector Card Styling
    card_bg_preset TEXT NOT NULL DEFAULT 'nebula',        -- nebula, starfield, hex_grid, sunburst, vortex, alloy
    card_bg_hex_1 TEXT NOT NULL DEFAULT '',
    card_bg_hex_2 TEXT NOT NULL DEFAULT '',
    card_overlay_preset TEXT NOT NULL DEFAULT 'none',     -- none, holo_foil, scanlines, embers, crackle, scratched_glass
    card_frame_preset TEXT NOT NULL DEFAULT 'standard',   -- standard, rare_anodized, epic_gilded, legendary_animated
    card_foil_intensity REAL NOT NULL DEFAULT 0.35,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Bind locked signature kit to pilot definitions (adjust table name if pilots live in sp_pilots / spa_pilots)
ALTER TABLE public.sp_pilots
    ADD COLUMN IF NOT EXISTS cosmetic_kit_id INTEGER REFERENCES public.sp_cosmetic_kits(id) ON DELETE SET NULL;

-- Optional AI Commander signature kit binding
ALTER TABLE public.spa_ai_commanders
    ADD COLUMN IF NOT EXISTS cosmetic_kit_id INTEGER REFERENCES public.sp_cosmetic_kits(id) ON DELETE SET NULL;
```

---

## 3. Backend Go Models, `SPACache`, REST API & FlatBuffers

### 3.1 Go Models (`backend/internal/models/spa.go`)
- Add `SPACosmeticKit` struct mirroring all columns of `sp_cosmetic_kits` with camelCase JSON tags (`wireId`, `primaryHex`, `secondaryHex`, `finishMode`, `patternType`, etc.).
- Add `CosmeticKitWireID uint16` to pilot and AI commander response structs.

### 3.2 `SPACache` (`backend/internal/db/spa_db.go`)
- Add to `SPACache`:
  - `CosmeticKits []models.SPACosmeticKit`
  - `CosmeticKitsByWireID map[uint16]models.SPACosmeticKit`
  - `CosmeticKitsByID map[int]models.SPACosmeticKit`
  - `CosmeticCatalogVersion int64` (incremented on every reload/write for client thumbnail cache invalidation)
- Implement `ReloadSPACosmeticKitsCache()` and call it on server boot and after every Admin CRUD mutation.
- Implement `ResolveUnitCosmeticKitWireID(unit *UnitState, seat *SeatState) uint16`:
  1. If unit has a slotted `PilotID > 0`, resolve the pilot's `CosmeticKitWireID` from `SPACache` (O(1), `RLock`).
  2. Else if `seat.AICommanderID > 0`, resolve the AI commander's `CosmeticKitWireID`.
  3. Else return `0`.

### 3.3 Admin & Public REST Endpoints (`backend/internal/api/spa_handlers.go` & `main.go`)
- `GET /api/arena/sp/cosmetics/kits` (Public, ETag cached) — returns `{ version, kits: [...] }`.
- `POST /api/admin/arena/sp/cosmetics/kits` (Admin/DevTester JWT) — creates a new `sp_cosmetic_kits` row, auto-assigns next `wire_id` if omitted, calls `ReloadSPACosmeticKitsCache()`.
- `PATCH /api/admin/arena/sp/cosmetics/kits/:id` (Admin/DevTester JWT) — updates kit fields, calls `ReloadSPACosmeticKitsCache()`.
- `DELETE /api/admin/arena/sp/cosmetics/kits/:id` (Admin/DevTester JWT) — soft-deactivates (`is_active = FALSE`) or deletes kit, calls `ReloadSPACosmeticKitsCache()`.
- Update Pilot Kit Creator save/update endpoint to accept and persist `cosmeticKitId` (or inline upsert of the pilot's linked `sp_cosmetic_kits` row in one transaction).

### 3.4 FlatBuffers Wire Protocol (`schemas/space_pirates_arena.fbs` + `spa_codec.go` + `spacePiratesArenaCodec.ts`)
- Add `cosmetic_kit_id: ushort = 0;` to `SPACompactUnit`, `SPAUnit`, and `SPASeatState`.
- Regenerate Go & TypeScript FlatBuffers bindings (`flatc --go --ts`).
- In `spa_codec.go`, populate `cosmetic_kit_id` via `db.ResolveUnitCosmeticKitWireID(...)`.
- In `ArenaViewport.tsx`, map `cosmeticKitId: u.cosmeticKitId || unitSeat?.cosmeticKitId || 0` onto `RenderUnit`.

---

## 4. Unified GPU Palette LUT & Shader Overhaul

### 4.1 Client Kit Registry & `RGBA16F` `DataTexture` (`src/renderer/webgl2/cosmeticKitLut.ts`)
Create a shared module consumed by `ShipBatcher`, `UnitWebGLInspect`, and `shipThumbnailBaker`:
- `hydrateCosmeticKitTable(kits: SPACosmeticKit[], version: number)`:
  - Parses all hex strings **once off-tick** into normalized `[0..1]` linear/sRGB tuples.
  - Builds `Map<uint16, CosmeticKitGpuRecord>` for O(1) CPU lookups (trails, shields, projectiles, tracers, FX).
  - Assigns each active kit a dense `lutRowIndex` (`1..N`, `0` = default no-override).
  - Packs an `RGBA16F` (fallback `RGBA32F`) `DataTexture` of size `5 × (N + 1)` texels:
    - **Texel `(0, row)`:** `primary_r, primary_g, primary_b, roughness_bias`
    - **Texel `(1, row)`:** `secondary_r, secondary_g, secondary_b, metallic_bias`
    - **Texel `(2, row)`:** `emissive_r, emissive_g, emissive_b, emissive_gain`
    - **Texel `(3, row)`:** `finish_mode, pattern_type, pattern_scale, anim_speed`
    - **Texel `(4, row)`:** `wear_amount, 0.0, 0.0, 0.0`

### 4.2 Unified Hull Shader (`INSTANCED_SHIP_FS` in `shaders.ts` & `HANGAR_SHIP_FS` in `UnitWebGLInspect.tsx`)
Extract shared GLSL livery/PBR helper functions so **Live Arena, Hangar, and Fleet Docker Thumbnails render identically**:
1. **VBO Packing (`shipBatcher.ts`):**
   - Keep `a_factionPrimary.rgb` strictly as `u.factionColor` (preserving IFF rim!).
   - Pack `kitLutIndex` into `a_emissiveOverride.a` (`d[o + 15]`).
2. **ORM Sampling at `uPbrQuality >= 1`:**
   - Sample `u_ormArr` at `uPbrQuality >= 1` (not just `>= 2`) so Medium graphics settings retain full dual-tone liveries and emissives.
3. **Dual-Tone & Procedural Pattern Math:**
   - Fetch kit rows from `u_cosmeticLut` using `v_kitLutIndex`.
   - Compute secondary/pattern blend factor `patMask` from `v_uv`, `baseLuma`, and `pattern_type`:
     - `0`: Luminance/bevel split (`smoothstep(0.32, 0.58, baseLuma)`).
     - `1`: Twin/center racing stripes along `v_uv.x`.
     - `2`: Diagonal hazard chevrons.
     - `3`: Digital splinter camo (hash grid).
     - `4`: Hex/scale armor tiling.
     - `5`: Nose-to-tail linear gradient (`v_uv.y`).
     - `6`: Animated scrolling energy veins (feeds HDR emissive).
     - `7`: Animated holographic scanline sheen.
   - Mix `primaryLin` and `secondaryLin` by `patMask`, then apply unified blend curve (`clamp(teamPaintMask * 0.82, 0.0, 0.88)`) in both Arena and Hangar.
4. **PBR Finishes & Weathering:**
   - Apply `roughness_bias` and `metallic_bias` + `finish_mode` overrides (Matte, Anodized, Chrome, Iridescent view-angle `dot(worldN, viewDir)` shift between primary and secondary).
   - Apply `wear_amount`: high-frequency noise × normal curvature chips paint back toward raw steel along panel edges.
5. **HDR Emissive & IFF Rim:**
   - Apply `emissiveLin * emissive_gain` (pulsed by `u_time * anim_speed` when > 0) to `emissiveMask`.
   - Keep Fresnel silhouette rim tinted by `factionLin` (or subtle blend) so team IFF remains readable.

### 4.3 Shield, Thruster Plume, Projectile & Combat FX Passes
- **`shieldShaders.ts`:**
  - **Keep resting/primary shield RGB strictly locked to `u.factionColor`.**
  - Read `kit = resolveCosmeticKit(u.cosmeticKitId)` for `shieldPattern`, `shieldHexScale`, `shieldPulseSpeed`, `shieldFresnelPower`, and `shieldImpactRgb` (applied to hit-ripple flashes).
- **`ribbonTrails.ts`:**
  - Read `kit.trailCoreRgb`, `kit.trailOuterRgb`, `kit.trailWidthScale`, `kit.trailLengthScale`, and `kit.trailStyle` (Ion / Plasma / SolarFlare / VoidSmoke flicker modulation).
- **Projectiles, Tracers & Combat FX:**
  - Propagate `sourceCosmeticKitId` onto spawned projectile/beam/particle records.
  - Override bolt core/glow RGB (`projCoreRgb`, `projGlowRgb`), tracer ribbon RGB (`tracerRgb`), muzzle flash (`muzzleRgb`), and death/warp burst tint (`explosionRgb`) via O(1) `resolveCosmeticKit()` lookup.

---

## 5. Fleet Docker Live-Skinned Thumbnails (`src/renderer/webgl2/shipThumbnailBaker.ts`)

Avoid mounting per-card WebGL contexts in the Fleet Docker:
- Create a singleton `ShipThumbnailBaker` owning **one** offscreen `192×192` WebGL2 `<canvas>` sharing the unified hull shader + `u_cosmeticLut` + `spriteRegistry` textures.
- Expose `getSkinnedUnitThumbnail(unitType: string, kitWireId: number): Promise<string>`:
  - Cache key: `${unitType}:${kitWireId}:${catalogVersion}`.
  - On cache miss, render 1 frame with the unit's diffuse/normal/ORM and `kitWireId`, export via `canvas.toDataURL('image/webp', 0.9)`, store in an in-memory `Map`, and return.
  - Clear cache automatically when `catalogVersion` increments.
- **Fleet Docker Integration:** When a pilot is slotted onto a unit card in the Fleet Docker, pass `pilot.cosmeticKitWireId` to `getSkinnedUnitThumbnail(unit.unitType, kitWireId)` and render the resulting `.webp` data URL in the unit card's `<img>` slot.

---

## 6. 4-Layer Pilot Collector Card (`src/components/barracks/PilotCollectorCard.tsx`)

Render pilot cards as a composable 4-layer stack driven by `SPACosmeticKit` fields:
1. **Layer 1 — Procedural Backdrop (`cardBgPreset`):** CSS/SVG generator (`nebula`, `starfield`, `hex_grid`, `sunburst`, `vortex`, `alloy`) tinted by `cardBgHex1` / `cardBgHex2` (falling back to `primaryHex` / `secondaryHex`).
2. **Layer 2 — Character Portrait + Dynamic Rim:** Existing character sprite with `filter: drop-shadow(0 0 10px <emissiveHex>)` so portraits integrate cleanly into any backdrop.
3. **Layer 3 — Foreground FX Overlay (`cardOverlayPreset`):** Pointer-events-none blend-mode layer (`mix-blend-mode: screen` / `color-dodge`) for `holo_foil` (hover-reactive sheen), `scanlines`, `embers`, `crackle`, or `scratched_glass`, scaled by `cardFoilIntensity`.
4. **Layer 4 — Rarity/Faction Frame (`cardFramePreset`):** Border geometry and corner accents (`standard`, `rare_anodized`, `epic_gilded`, `legendary_animated`).

---

## 7. Pilot Kit Creator Authoring UI

Extend the existing **Pilot Kit Creator** with a collapsible **"Signature Cosmetics & Card"** studio panel:
- **Color Controls:** Wire `<ColorSwatchPicker showHexLabel />` (from `ColorSwatchPicker.tsx`) for every hex field—automatically providing OKLCH `PolarColorWheel`, Harmony spokes, 11-step Shade Ramp, and WCAG contrast against `#050811` Arena Space.
- **Live Split Preview:**
  - Left: Embedded `UnitWebGLInspect` driven by the unsaved draft kit (with toggles for **Hull**, **Thruster Plume**, **Shield Impact Ripple**, and **Projectile/Tracer Test**).
  - Right: Live `<PilotCollectorCard />` updating in real time as backdrop, overlay, frame, and colors change.
- **Sliders & Selectors:** Finish Mode, Pattern Type, Pattern Scale, Anim Speed, Wear Amount, Roughness/Metallic Bias, Emissive Gain, Shield Pattern/Scale/Pulse/Fresnel, Trail Width/Length/Style, and Card Presets.
- **Save Flow:** Saves the kit via `POST`/`PATCH /api/admin/arena/sp/cosmetics/kits`, binds `cosmetic_kit_id` to the pilot, refreshes `hydrateCosmeticKitTable()`, and invalidates `ShipThumbnailBaker` so Fleet Docker cards update immediately.

---

## 8. Verification Checklist

- [ ] Migration `038_spa_pilot_cosmetic_kits.sql` runs cleanly twice in a row (idempotent).
- [ ] `flatc` regenerates Go & TS bindings; `SPACompactUnit` streams `cosmetic_kit_id` with zero JSON/strings and <16ms tick time.
- [ ] `ShipBatcher` remains at 16 floats/instance; `RGBA16F` LUT renders identical dual-tone/finish/pattern/weathering hulls in Live Arena, Hangar, and Fleet Docker thumbnails.
- [ ] `uPbrQuality == 1` (Medium) displays full dual-tone liveries and emissives.
- [ ] Shield resting color remains locked to faction color while pattern & impact ripple reflect the pilot's kit.
- [ ] Slotting a pilot with a custom kit in the Fleet Docker immediately skins that unit's card thumbnail.
- [ ] Pilot Kit Creator edits all color fields via `ColorSwatchPicker` (`z-[120]` portal above modal & WebGL canvas) and hot-reloads `SPACache` without restarting Go.
