# Unit Livery & Cosmetics System — Comprehensive Architecture & Upgrade Handoff

> **Purpose:** Standalone end-to-end technical breakdown of the **Unit Livery & Cosmetics** system in **Fleet's Mercy / Space Pirate's Arena** (PostgreSQL → Go `SPACache` & REST API → 60Hz FlatBuffers binary stream → Offline PBR ORM mask pipeline → WebGL2 instanced shaders, ribbon trails, hex shields, 3D mesh pass & Hangar turntable).
> Designed for a browser-based AI model with no direct repo access to audit, analyze, and architect upgrades without violating hard engine constraints.

---

## 1. Hard Architectural Guardrails (Must Be Preserved in Any Upgrade)

Any upgrade plan proposed for this system **must** respect these non-negotiable rules:
1. **Zero Mock Data / Zero Hardcoding:** All cosmetic items, palettes, material overrides, prices, and unlocks live in PostgreSQL and load into thread-safe in-memory `db.SPACache`. Never hardcode skins/liveries or fake entitlements in Go or TypeScript.
2. **Pure FlatBuffers on the 60Hz Hot Path:** Never send JSON or strings per tick over `/ws/arena/space-pirates`. Keep per-unit cosmetic payloads compact (`uint16` wire IDs or bit-packed integer fields inside `schemas/space_pirates_arena.fbs`).
3. **Protect the 60Hz Tick (16ms budget):** Never execute synchronous PostgreSQL queries inside the arena tick loop. All entitlement/loadout queries happen off-tick (HTTP handlers, `JoinSeat` goroutine) and cache in `db.SPACache`.
4. **Integer Cents Only (`BIGINT` / `int64`):** All cosmetic prices, purchase ledger records, and Space Bucks balances must be integer cents. Never use floats for currency.
5. **Idempotent Migrations:** All schema updates belong in numbered SQL files in `backend/migrations/` using `IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, and `ON CONFLICT DO NOTHING`.
6. **Frontend Rendering & UI Boundaries:**
   - Preserve single-draw-call GPU instancing in `ShipBatcher` (`TEXTURE_2D_ARRAY`, 512 instances max) and zero per-frame string parsing / GC allocations in `render()`.
   - Keep `z-index` layering clean so Base UI / `shadcn/ui` Portals render above the WebGL `<canvas>`.
   - Gate `react-hotkeys-hook` match shortcuts whenever a `<Dialog>` is open.

---

## 2. System Overview & End-to-End Data Flow

The livery system is part of a 4-slot cosmetics framework (`skin`, `livery`, `trail`, `shield`) built around **numeric `uint16` wire IDs** (`0` = default/unequipped, `1..32767` = active catalog item).

```mermaid
flowchart TD
    PG[("PostgreSQL\nsp_cosmetic_items\nsp_player_cosmetic_entitlements\nsp_player_cosmetic_loadouts")]
    CACHE["Go db.SPACache (sync.RWMutex)\nCosmeticsByWireID / PlayerCosmetics"]
    REST["REST API (/api/arena/sp/cosmetics/*)\ncatalog, me, equip, grant"]
    ROOM["ArenaRoom.handleAction(JoinSeat)\nOff-tick WarmPlayerCosmeticsCache()"]
    CODEC["60Hz FlatBuffers Encoder (spa_codec.go)\nResolvePlayerCosmeticLoadout() -> uint16 x 4"]
    WS["Binary WebSocket (60Hz)\nSPACompactUnit / SPAUnit / SPASeatState"]
    FE_SVC["Frontend spaService.ts\nhydrateCosmeticWireTable() (off-tick hex -> RGB)"]
    GPU_MAP["shipBatcher.ts Map<uint16, CosmeticGpuOverride>\nZero-string O(1) numeric RGB lookup"]
    ORM["Offline Python Pipeline (build_ship_materials.py)\n19 ships -> 512x512 Diffuse + Normal + ORM (.webp)"]
    RENDER["Live WebGL2 Passes\n1. ShipBatcher (INSTANCED_SHIP_FS)\n2. RibbonTrails (resolveCosmeticTrailRgb)\n3. ShieldShaders (resolveCosmeticShieldRgb)"]
    HANGAR["Barracks FLEET -> Hangar Tab\nArenaHangarWorkspace + UnitWebGLInspect\n(Isolated WebGL2 GGX Turntable + optional .glb)"]

    PG -->|Startup & Reload| CACHE
    PG -->|Off-tick JoinSeat| ROOM --> CACHE
    PG <-->|Read/Write + Re-warm| REST <--> CACHE
    CACHE -->|Zero-SQL RLock| CODEC --> WS
    REST -->|GET catalog/me| FE_SVC --> GPU_MAP
    ORM -->|TEXTURE_2D_ARRAY| RENDER
    WS -->|Decoded uint16 IDs| RENDER
    GPU_MAP -->|O(1) RGB tuples| RENDER
    REST <-->|Fetch/Equip/Grant| HANGAR
```

### Complete File Inventory

| Layer | File Path | Responsibility |
| --- | --- | --- |
| **DB Migration** | `backend/migrations/027_spa_cosmetics.sql` | Creates catalog, entitlements, loadouts tables + 11 starter seed rows. |
| **Storefront Ref** | `backend/migrations/037_wallet_and_storefront.sql` | Space Bucks wallet & storefront (currently `pilot_pack`/`pilot` only — not wired to cosmetics yet). |
| **Go Models** | `backend/internal/models/spa.go` (L1095–1134) | `SPACosmeticItem`, `SPACosmeticLoadout`, `SPAPlayerCosmeticsSnapshot`. |
| **Go DB / Cache** | `backend/internal/db/spa_db.go` (L36–56, L360–394, L1868–2203) | `SPACache` maps, catalog reload, `WarmPlayerCosmeticsCache`, `ResolvePlayerCosmeticLoadout`, grant & upsert. |
| **Go HTTP Routes** | `backend/cmd/server/main.go` (L62–65) | Registers 4 `/api/arena/sp/cosmetics/*` endpoints. |
| **Go Handlers** | `backend/internal/api/spa_handlers.go` (L570–732) | `catalog`, `me`, `equip`, `grant` HTTP handlers. |
| **Go Match Room** | `backend/internal/game/spacePiratesArena/spa_room.go` (L1408–1409) | Warms player cosmetics off-tick on `ClientActionTypeJoinSeat`. |
| **Go FB Encoder** | `backend/internal/game/spacePiratesArena/spa_codec.go` (L483–509, L773–789, L897–912) | Packs 4 `uint16` wire IDs into `SPACompactUnit`, `SPAUnit`, and `SPASeatState`. |
| **FB Schema** | `schemas/space_pirates_arena.fbs` (L172–191, L242–279, L324–367) | Wire layout for unit/seat cosmetic slots. |
| **TS FB Decoder** | `src/parsers/spacePiratesArenaCodec.ts` (L101–104, L200–203, L636–639, L728–731, L907–910, L977–980) | Decodes wire IDs onto frontend `DecodedSPAUnit` & `DecodedSPASeat`. |
| **TS API Service** | `src/services/spaService.ts` (L1775–1910) | Cached catalog fetch, player cosmetics fetch, equip, grant, auto-hydrates GPU wire map. |
| **Arena Init** | `src/components/spacePiratesArena/SpacePiratesArenaView.tsx` (L355–357) | Hydrates `fetchSPACosmeticsCatalog()` on Arena mount. |
| **Arena Frame Map** | `src/components/spacePiratesArena/ArenaViewport.tsx` (L975–978) | Maps `u.cosmetic*Id || unitSeat?.cosmetic*Id || 0` onto `RenderUnit`. |
| **Render Interface** | `src/renderer/viewportRenderer.ts` (L241–245) | `RenderUnit` optional `cosmeticSkinId/LiveryId/TrailId/ShieldId` fields. |
| **Asset Pipeline** | `scripts/build_ship_materials.py` (L1–360) | Offline Python generator for normal maps (`_n`) and packed RGBA ORM maps (`_orm`). |
| **Sprite Manifest** | `src/renderer/spriteRegistry.ts` (L1–160) | Fixed 19-layer `TEXTURE_2D_ARRAY` manifest (`.webp` diffuse, normal, ORM). |
| **GPU Ship Batcher** | `src/renderer/webgl2/shipBatcher.ts` (L33–145, L456–492, L623–674) | `cosmeticOverrideByWireId` lookup table, 4 resolvers, 16-float instance packing. |
| **GPU Ship Shader** | `src/renderer/webgl2/shaders.ts` (L414–715) | `INSTANCED_SHIP_VS` + `INSTANCED_SHIP_FS` Cook-Torrance GGX + livery paint + HDR emissive. |
| **GPU Trails** | `src/renderer/webgl2/ribbonTrails.ts` (L306–322) | Applies `resolveCosmeticTrailRgb()` to engine exhaust ribbons. |
| **GPU Shields** | `src/renderer/webgl2/shieldShaders.ts` (L316–348) | Applies `resolveCosmeticShieldRgb()` to hexagonal Fresnel shield shells. |
| **GPU 3D Meshes** | `src/renderer/webgl2/meshPass.ts` (L201–260, L592–615) | Instanced `.glb` 3D pass — **currently ignores cosmetics**. |
| **2D Fallback** | `src/renderer/canvas2dRenderer.ts` | Canvas2D renderer — **currently ignores cosmetics**. |
| **Hangar UI** | `src/components/spacePiratesArena/ArenaHangarModal.tsx` (L1–454) | `ArenaHangarWorkspace` (embedded in Barracks) + `ArenaHangarModal` (dialog wrapper). |
| **Barracks Host** | `src/components/barracks/BarracksView.tsx` (L64, L996–999) | Hosts `<ArenaHangarWorkspace embedded />` inside FLEET → Hangar sub-tab. |
| **WebGL2 Inspector** | `src/components/UnitWebGLInspect.tsx` (L1–1260) | Isolated WebGL2 orbit/zoom turntable for 2.5D PBR hulls + optional `.glb` meshes + FX preview. |

---

## 3. PostgreSQL Schema & Seed Catalog

Defined in `backend/migrations/027_spa_cosmetics.sql`.

### Entity Relationships

```mermaid
erDiagram
    players ||--o{ sp_player_cosmetic_entitlements : "owns"
    sp_cosmetic_items ||--o{ sp_player_cosmetic_entitlements : "unlocked item"
    players ||--o{ sp_player_cosmetic_loadouts : "equips per unit_type or __global__"
```

### Table Definitions

1. **`public.sp_cosmetic_items`**
   - `id SERIAL PRIMARY KEY`
   - `slug TEXT NOT NULL UNIQUE`
   - `wire_id SMALLINT NOT NULL UNIQUE CHECK (wire_id > 0)` — positive `SMALLINT` (`1..32767`) mapped 1:1 to FlatBuffers `uint16`; `0` is reserved for default/unequipped.
   - `category TEXT NOT NULL CHECK (category IN ('skin', 'livery', 'trail', 'shield'))`
   - `display_name TEXT NOT NULL`, `description TEXT NOT NULL DEFAULT ''`
   - `rarity TEXT NOT NULL DEFAULT 'common' CHECK (rarity IN ('common', 'rare', 'epic', 'legendary'))`
   - `unit_type TEXT NOT NULL DEFAULT ''` — empty string `''` means universal across all hull classes.
   - `price_cents BIGINT NOT NULL DEFAULT 0 CHECK (price_cents >= 0)`
   - Color/asset columns: `primary_hex`, `secondary_hex`, `emissive_hex`, `trail_hex`, `shield_hex`, `glb_asset_url` (all `TEXT NOT NULL DEFAULT ''`)
   - `is_active BOOLEAN NOT NULL DEFAULT TRUE`, `sort_order INTEGER NOT NULL DEFAULT 0`, `created_at`, `updated_at`

2. **`public.sp_player_cosmetic_entitlements`**
   - `PRIMARY KEY (player_id, cosmetic_id)` (FKs to `players(id)` and `sp_cosmetic_items(id)` with `ON DELETE CASCADE`)
   - `purchase_price_cents BIGINT NOT NULL DEFAULT 0 CHECK (purchase_price_cents >= 0)`
   - `source TEXT NOT NULL DEFAULT 'store'` (e.g., `'free_claim'`, `'admin_grant'`, `'store'`)
   - `acquired_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

3. **`public.sp_player_cosmetic_loadouts`**
   - `PRIMARY KEY (player_id, unit_type)` — `unit_type` defaults to `'__global__'` for fleet-wide fallback, or holds a specific hull class (e.g., `'flagship'`, `'viper'`).
   - `skin_wire_id`, `livery_wire_id`, `trail_wire_id`, `shield_wire_id` (`SMALLINT NOT NULL DEFAULT 0 CHECK (>= 0)`)
   - `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

### Seeded Starter Catalog (11 Items)

| `wire_id` | `slug` | `category` | `rarity` | `unit_type` | `price_cents` | `primary_hex` | `secondary_hex` | `emissive_hex` | `trail_hex` | `shield_hex` |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `101` | `livery_corsair_crimson` | `livery` | `rare` | `''` | `49900` | `#ef4444` | `#7f1d1d` | `#fb923c` | `''` | `''` |
| `102` | `livery_gilded_armada` | `livery` | `epic` | `''` | `99900` | `#facc15` | `#1e293b` | `#fef08a` | `''` | `''` |
| `103` | `livery_void_cobalt` | `livery` | `rare` | `''` | `49900` | `#38bdf8` | `#0f172a` | `#22d3ee` | `''` | `''` |
| `104` | `livery_emerald_syndicate` | `livery` | `epic` | `''` | `79900` | `#10b981` | `#064e3b` | `#6ee7b7` | `''` | `''` |
| `201` | `trail_solar_flare` | `trail` | `rare` | `''` | `39900` | `''` | `''` | `#fbbf24` | `#f59e0b` | `''` |
| `202` | `trail_singularity_violet` | `trail` | `epic` | `''` | `69900` | `''` | `''` | `#c084fc` | `#a855f7` | `''` |
| `203` | `trail_cryo_nova` | `trail` | `common` | `''` | `24900` | `''` | `''` | `#67e8f9` | `#38bdf8` | `''` |
| `301` | `shield_aegis_gold` | `shield` | `epic` | `''` | `79900` | `''` | `''` | `''` | `''` | `#facc15` |
| `302` | `shield_crimson_pulse` | `shield` | `rare` | `''` | `49900` | `''` | `''` | `''` | `''` | `#fb7185` |
| `303` | `shield_prism_violet` | `shield` | `legendary` | `''` | `129900` | `''` | `''` | `''` | `''` | `#c084fc` |
| `401` | `skin_flagship_dreadnought` | `skin` | `legendary` | `'flagship'` | `149900` | `#f59e0b` | `#0f172a` | `#fde047` | `#f59e0b` | `#facc15` |

> Note: Notice `price_cents` values like `49900` ($499.00) vs `499` ($4.99) — worth checking intended pricing scale if migrating to Space Bucks (`1:1` with USD cents in Migration 037).

---

## 4. Backend Cache, Loadout Resolution & REST API

### In-Memory Cache (`backend/internal/db/spa_db.go`)
- `SPACache` (protected by `sync.RWMutex`) stores:
  - `Cosmetics []models.SPACosmeticItem`
  - `CosmeticsByWireID map[uint16]models.SPACosmeticItem`
  - `CosmeticsBySlug map[string]models.SPACosmeticItem`
  - `PlayerCosmetics map[int]*models.SPAPlayerCosmeticsSnapshot`
- **Cache Warming (`WarmPlayerCosmeticsCache(playerID)`):**
  1. Queries `sp_player_cosmetic_entitlements INNER JOIN sp_cosmetic_items WHERE is_active = TRUE` to build `OwnedWireIDs map[uint16]bool`.
  2. Queries `sp_player_cosmetic_loadouts` and filters every slot against `OwnedWireIDs` (revoked or deactivated items automatically sanitize to `0`).
  3. Writes snapshot into `SPACache.PlayerCosmetics[playerID]`.
  - Called off-tick in `ArenaRoom.handleAction(JoinSeat)` (`spa_room.go:1409`) and in HTTP handlers (`me`, `equip`, `grant`).
- **60Hz Loadout Resolution (`ResolvePlayerCosmeticLoadout(playerID, unitType)`):**
  - Strictly read-locked (`SPACache.Mu.RLock()`), zero SQL, zero allocations.
  - Starts with `resolved := snap.LoadoutsByUnit["__global__"]`.
  - If `unitType` has a per-unit entry, any **non-zero** slot in `perUnit` overrides `resolved`.

### REST Endpoints (`backend/internal/api/spa_handlers.go`)

| Method & Path | Auth | Behavior |
| --- | --- | --- |
| `GET /api/arena/sp/cosmetics/catalog` | Public | Serves `SPACache.Cosmetics` via ETag JSON (`{ items: [...] }`). |
| `GET /api/arena/sp/cosmetics/me` | JWT Required | Warms `PlayerCosmetics`, returns `{ items, ownedWireIds, loadoutsByUnit }` (`Cache-Control: no-store`). |
| `POST /api/arena/sp/cosmetics/equip` | JWT Required | Body: `{ unitType, skinWireId, liveryWireId, trailWireId, shieldWireId }`. Validates ownership, category match, and `unitType` restriction, upserts DB, invalidates + immediately re-warms `SPACache`. |
| `POST /api/arena/sp/cosmetics/grant` | JWT Required | Body: `{ wireId }`. Free items (`priceCents == 0`) self-claim with `source="free_claim"`. Paid items (`priceCents > 0`) require `db.VerifyDevTesterOrAdmin()` else `403 Forbidden`. |

---

## 5. 60Hz FlatBuffers Wire Protocol

Defined in `schemas/space_pirates_arena.fbs` and encoded in `backend/internal/game/spacePiratesArena/spa_codec.go`.

### Wire Footprint
Four `ushort` (`uint16`) fields = **8 bytes per unit** in inline compact delta structs (zero strings, zero vtables):
- **`struct SPACompactUnit`** (60Hz delta snapshots): `cosmetic_skin_id`, `cosmetic_livery_id`, `cosmetic_trail_id`, `cosmetic_shield_id`.
- **`table SPAUnit`** (full snapshots): same 4 fields (`default = 0`, omitted from vtable when 0).
- **`table SPASeatState`** (seat-level global fallback): same 4 fields resolved via `db.ResolvePlayerCosmeticLoadout(s.PlayerID, "__global__")`.

### Precedence Chain (Server → Client → GPU)
1. **Server (`spa_codec.go`):** For each unit with `seat.Occupied && seat.PlayerID > 0`, calls `db.ResolvePlayerCosmeticLoadout(seat.PlayerID, u.UnitType)` (per-unit overrides `__global__`).
2. **Client Arena Mapping (`ArenaViewport.tsx:975-978`):**
   ```ts
   cosmeticSkinId: u.cosmeticSkinId || unitSeat?.cosmeticSkinId || 0,
   cosmeticLiveryId: u.cosmeticLiveryId || unitSeat?.cosmeticLiveryId || 0,
   cosmeticTrailId: u.cosmeticTrailId || unitSeat?.cosmeticTrailId || 0,
   cosmeticShieldId: u.cosmeticShieldId || unitSeat?.cosmeticShieldId || 0,
   ```
3. **GPU Resolver Precedence (`shipBatcher.ts:84-142`):**
   - `resolveCosmeticLiveryRgb(skinWireId, liveryWireId)` → **`livery.primaryRgb` beats `skin.primaryRgb`**.
   - `resolveCosmeticEmissiveRgb(skinWireId, liveryWireId)` → **`livery.emissiveRgb` beats `skin.emissiveRgb`**.
   - `resolveCosmeticTrailRgb(skinWireId, trailWireId)` → **`trail.trailRgb` beats `skin.trailRgb`**.
   - `resolveCosmeticShieldRgb(skinWireId, shieldWireId)` → **`shield.shieldRgb` beats `skin.shieldRgb`**.
   - Note: `hydrateCosmeticWireTable()` parses hex strings to normalized `[0..1]` RGB tuples **once** when `fetchSPACosmeticsCatalog()` or `fetchMySPACosmetics()` resolves; the 60Hz render loop only does `Map.get(uint16)`.

---

## 6. Offline PBR Material & Paint Mask Pipeline

Defined in `scripts/build_ship_materials.py` and loaded via `src/renderer/spriteRegistry.ts`.

### Channel Packing (`512×512` uniform `TEXTURE_2D_ARRAY`, 19 fixed ship layers `0..18`)
For each of the 19 hulls (`aegis`, `assault`, `cryo`, `flagship`, `grav`, `ion`, `lancer`, `mining`, `phantom`, `plasma`, `recon`, `specter`, `supply`, `torpedo`, `turret`, `viper`, `vortex`, `wall`, `warp`), three parallel `TEXTURE_2D_ARRAY`s are uploaded to WebGL2:
1. **`u_diffuseArr`** — cleaned RGBA albedo (`src/assets/<ship>.webp`).
2. **`u_normalArr`** — Reoriented Normal Map (RNM) blending a multi-radius blurred macro hull-dome heightfield with Sobel micro-panel derivatives (`src/assets/normals/<ship>_n.webp`).
3. **`u_ormArr`** — packed RGBA material texture (`src/assets/materials/<ship>_orm.webp`):
   - **`R` = Roughness** `[0.18..0.90]` (dark seams rougher, bright steel smoother, emissives `0.22`).
   - **`G` = Metallic** `[0.08..0.88]` (suppressed on seams, saturated painted accents, bright white paint, and emissives).
   - **`B` = Emissive Mask** `[0..1]` (isolates HSV cyan/blue `170°..238°` reactor vents + adjacent white-hot cores).
   - **`A` = Team / Livery Paint Mask** `[0..1]`:
     ```python
     panel_body = np.clip((luma - 0.16) / 0.24, 0.0, 1.0) * (1.0 - emissive)
     interior_weight = np.clip((macro_h - 0.15) / 0.35, 0.0, 1.0)
     team_paint = np.where(
         inside & (~fringe),
         np.clip(panel_body * (0.45 + 0.55 * interior_weight) * (1.0 - seam_mask * 0.85), 0.0, 1.0),
         0.0,
     )
     ```
     This preserves dark panel seams, glowing reactor vents, and outer silhouette edges while masking mid-to-bright interior armor plates for runtime tinting.

---

## 7. Live WebGL2 & Hangar Rendering Pipelines

### 7.1 Live Arena Instanced Ship Pass (`shipBatcher.ts` + `shaders.ts`)
- **Instance Buffer Stride:** `16 floats / instance` (`MAX_SHIP_INSTANCES = 512`), 1 `drawArraysInstanced` call (+1 shadow pass):
  - `location 2` (`a_posSize`): `xy = worldPos`, `z = size`, `w = layer + orientIdx * 256`
  - `location 3` (`a_rotBankFlashDamage`): `x = cosR`, `y = sinR`, `z = bankRad`, `w = round(hullDamage*15) + hitFlash*0.99`
  - `location 4` (`a_factionPrimary`): **`rgb = cosmeticLivery ?? factionColor`**, `a = alpha`
  - `location 5` (`a_emissiveOverride`): **`rgb = cosmeticEmissive ?? (0,0,0)`**, `a = cloakAmount` *(currently always `0`, unused in FS!)*
- **Live Livery Math (`INSTANCED_SHIP_FS`, `shaders.ts:575-674`):**
  ```glsl
  // Only sampled when uPbrQuality >= 2!
  vec4 orm = texture(u_ormArr, uvw);
  float roughness = clamp(orm.r, 0.16, 0.92);
  float metallic = clamp(orm.g, 0.0, 0.95);
  float emissiveMask = orm.b;
  float teamPaintMask = orm.a;

  // Livery / faction paint application
  float baseLuma = dot(baseAlbedo, vec3(0.2126, 0.7152, 0.0722));
  vec3 paintedPanel = factionLin * (0.35 + 1.35 * baseLuma);
  vec3 albedo = mix(baseAlbedo, paintedPanel, teamPaintMask * 0.42);

  // Fresnel rim uses the SAME factionLin (which was overwritten by livery!)
  float fresnel = pow(1.0 - clamp(worldN.z, 0.0, 1.0), 2.4);
  vec3 rim = factionLin * fresnel * 0.42;

  // HDR emissive override (feeds FP16 Karis/Kawase Bloom)
  vec3 emOverride = v_emissiveOverride.rgb;
  float hasOverride = step(0.001, dot(emOverride, emOverride));
  vec3 emColor = mix(baseAlbedo, pow(max(emOverride, vec3(0.0)), vec3(2.2)), hasOverride);
  float emGain = u_linearMode > 0.5 ? 3.0 : 1.35;
  vec3 emissive = emColor * (emissiveMask * emGain);
  ```

### 7.2 Live Trails & Shields
- **`ribbonTrails.ts` (L306–322):** Resolves `cosmeticTrail = resolveCosmeticTrailRgb(u.cosmeticSkinId, u.cosmeticTrailId)`, overriding `u.plumeColor` / `u.factionColor` on GPU ribbon exhaust vertices.
- **`shieldShaders.ts` (L316–348):** Resolves `cosShield = resolveCosmeticShieldRgb(u.cosmeticSkinId, u.cosmeticShieldId)`, overriding hex-Fresnel quadrant arcs and unified shield rings.

### 7.3 Isolated Hangar Inspector (`UnitWebGLInspect.tsx` + `ArenaHangarModal.tsx`)
- Mounted inside Barracks → FLEET → Hangar sub-tab (`BarracksView.tsx:999`).
- Spins up an isolated WebGL2 context with pointer orbit, wheel zoom, turntable toggle, trail/shield FX toggle, and full cleanup on unmount.
- Supports loading a binary `.glb` mesh if `activeLiveryOpt.glbAssetUrl` is non-empty (`HANGAR_GLB_FS`), falling back gracefully to 2.5D PBR (`HANGAR_SHIP_FS`).
- **Hangar Livery Math (`UnitWebGLInspect.tsx:221-222`):**
  ```glsl
  vec3 liveryLin = pow(max(u_liveryRgb, vec3(0.0)), vec3(2.2));
  albedo = mix(albedo, mix(albedo * liveryLin * 1.65, liveryLin, 0.35), clamp(teamPaintMask * 0.92, 0.0, 0.92));
  ```

---

## 8. Verified Bugs, Architectural Gaps & Limitations (Analysis Targets)

These issues are directly verified in the current codebase and represent high-value upgrade targets for the browser model:

### A. Visual & Shader Deficiencies
1. **`secondary_hex` is Completely Dead Data:**
   - Stored in `sp_cosmetic_items`, returned in JSON, and passed into `CosmeticInspectOption`, yet **never parsed** in `hydrateCosmeticWireTable()`, never stored in `CosmeticGpuOverride`, and never read in `INSTANCED_SHIP_FS`, `HANGAR_SHIP_FS`, or `HANGAR_GLB_FS`. Every livery is strictly monochrome primary + emissive.
2. **Severe Hangar vs. Live Arena Shader Divergence:**
   - `HANGAR_SHIP_FS` applies livery at up to **`92%` mask strength** (`mix(albedo * liveryLin * 1.65, liveryLin, 0.35)`).
   - `INSTANCED_SHIP_FS` applies livery at only **`42%` mask strength** (`factionLin * (0.35 + 1.35 * baseLuma)`).
   - Players see bold, vibrant liveries in the Hangar and noticeably muted/washed-out hulls in live matches.
3. **`uPbrQuality <= 1` Breaks Liveries & Emissives Completely:**
   - In `INSTANCED_SHIP_FS` (`shaders.ts:560-585`), `u_ormArr` is only sampled when `uPbrQuality >= 2`.
   - At `uPbrQuality == 1` (Medium: albedo + normal), `teamPaintMask = 0.0` and `emissiveMask = 0.0` — equipped liveries and emissive conduits completely vanish on hull plates!
   - At `uPbrQuality == 0` (Low), only a flat `+ factionLin * 0.08` tint wash is added.
4. **Competitive IFF (Team Readability) Conflict:**
   - `shipBatcher.ts:635` overwrites `a_factionPrimary` with `cosmeticLivery`, replacing the player's seat/team color. Because `INSTANCED_SHIP_FS` uses `factionLin` for both hull paint **and** the Fresnel silhouette rim (`rim = factionLin * fresnel * 0.42`), two opposing players equipping the same livery (e.g., *Corsair Crimson*) have identical hull and rim colors.
5. **No Material Finish / Pattern / Surface Customization:**
   - Liveries cannot alter `roughness` or `metallic` (e.g., matte stealth carbon vs. anodized gold vs. brushed chrome vs. pearlescent), cannot apply procedural patterns (racing stripes, hex camo, hazard chevrons, digital splinter, faction decals), and have no animated/exotic shader modes (e.g., iridescent/holo shift, animated energy veins for legendary tier).
   - Note: `a_emissiveOverride.a` (`d[o + 15]`) is already allocated in `ShipBatcher`'s 16-float VBO stride and currently unused (`cloak = 0`) — prime real estate for bit-packing finish/pattern/secondary parameters without expanding vertex bandwidth!
6. **3D Mesh Pass & Canvas2D Renderer Ignore Cosmetics:**
   - `meshPass.ts:592-615` uses only `u.factionColor` (never calls `resolveCosmeticLiveryRgb`, never passes emissive overrides, and never swaps `.glb` meshes using `glb_asset_url` from `skin` cosmetics).
   - `canvas2dRenderer.ts` never reads `cosmetic*Id` at all.
7. **Asset Pipeline Extension Drift (`png` vs. `webp`):**
   - `scripts/build_ship_materials.py` reads/writes `.png` files (`src/assets/<ship>.png`, `_n.png`, `_orm.png`), whereas `src/renderer/spriteRegistry.ts` imports `.webp` files (`<ship>.webp`, `_n.webp`, `_orm.webp`). Regenerating ORM/paint masks currently requires an undocumented PNG→WebP conversion step.

### B. Loadout, Gameplay & Backend Edge Cases
8. **Hangar UI Conflates `skin` and `livery` into a Single Slot:**
   - `ArenaHangarModal.tsx:161` merges `category === 'livery' || category === 'skin'` into `liveryOptions`, and `handleEquip` (`L217-219`) zeroes out `liveryWireId` when a `skin` is chosen (and vice versa). Even though DB, FlatBuffers, and GPU resolvers support equipping **both** a hull skin and a livery override independently, the UI prevents it.
9. **`__global__` Unit-Type Restriction Bypass Bug:**
   - `UpsertPlayerCosmeticLoadout` (`spa_db.go:2179`) checks:
     `if item.UnitType != "" && targetUnit != DefaultCosmeticLoadoutUnitKey && item.UnitType != targetUnit`
   - Because `targetUnit != "__global__"` skips the check, a player can equip a `flagship`-only skin (`wire_id = 401`) onto `__global__`, which `ResolvePlayerCosmeticLoadout` then broadcasts on **every** unit class!
10. **Cannot Explicitly Clear a Per-Unit Override Back to "Standard":**
    - Because `0` means both "Standard (no cosmetic)" and "inherit from `__global__`" in `ResolvePlayerCosmeticLoadout` (`spa_db.go:2092-2104`), if a player sets a global livery they cannot leave one specific hull unpainted.
11. **AI Commanders & Campaign Bosses Cannot Display Liveries:**
    - `spa_codec.go` (`L486, L774, L897`) only resolves cosmetics when `seat.PlayerID > 0`. AI seats (`player_id == 0`) have no livery assignment path (e.g., per `ai_commander_id` or faction preset).
12. **Live Match Equip Propagation:**
    - While `EquipSPACosmeticLoadoutHandler` re-warms `SPACache` immediately (so compact delta ticks pick up changes automatically), `SPASeatState` (sent in full/static frames) is only re-broadcast when `markStaticDirtyLocked()` fires — meaning seat-level fallback cosmetics do not refresh mid-lobby unless a lobby event triggers a static snapshot.

### C. Monetization, Discovery & Admin Operations Gaps
13. **Disconnected from Space Bucks Storefront (Migration 037):**
    - `store_listings` (`037_wallet_and_storefront.sql`) enforces `item_type IN ('pilot_pack', 'pilot')`. Paid cosmetics (`price_cents > 0`) cannot be bought with Space Bucks by regular players; `POST /api/arena/sp/cosmetics/grant` returns `403 Forbidden` unless the user is `dev_tester`/admin.
    - Starter seed prices (`49900`–`149900` cents = `$499`–`$1,499`) appear misaligned with Space Bucks bundles (`500`–`5000` cents = `$5`–`$50`).
14. **No Admin CRUD / Live Authoring Tooling:**
    - Zero admin endpoints or admin modal tabs exist to create, edit, deactivate, price, or preview `sp_cosmetic_items`, or call `ReloadSPACosmeticsCache()`.
15. **Limited UI Entry Points & Missing Loadout Clarity:**
    - `ArenaHangarModal` is implemented and exported, but never mounted in the Arena Lobby or Match HUD — cosmetics are only reachable under Barracks → FLEET → Hangar.
    - No visual indicator on the left hull roster in `ArenaHangarWorkspace` showing which hulls have custom per-unit overrides vs. inheriting `__global__`, and no "Reset unit to fleet default" button.

---

## 9. Recommended Upgrade Tracks for Browser Model Analysis

When analyzing and designing upgrades, consider organizing the roadmap into cohesive, incremental phases:

1. **Phase 1 — Visual Parity & Multi-Tone PBR Liveries (High Visual Impact, Low Risk):**
   - Bring **dual-tone (`primary_hex` + `secondary_hex`)** support into `CosmeticGpuOverride`, `build_ship_materials.py` (or procedural secondary panel segmentation / luminance/trim split), `INSTANCED_SHIP_FS`, and `HANGAR_SHIP_FS`.
   - Unify Hangar and Live Arena livery blend curves so "what you see in Hangar is what you see in Match".
   - Decouple **Team IFF Fresnel Rim / tactical indicator** from hull livery paint (keep rim or subtle IFF beacon tinted by `u.factionColor` while hull plates take the livery).
   - Ensure `uPbrQuality == 1` (and optionally `0`) still applies liveries cleanly without requiring full 32-light PBR.
   - Add **per-livery PBR material modifiers** (e.g., `metallic_bias`, `roughness_bias`, `pattern_type`, `pattern_scale`, `finish_preset` like Matte / Satin / Anodized / Chrome / Holo) stored in `sp_cosmetic_items` and packed into GPU lookup tables + unused instance float `a_emissiveOverride.a` or a small uniform/texture LUT indexed by `liveryWireId`!
2. **Phase 2 — Architectural Bug Fixes & Slot/AI Completeness:**
   - Fix `__global__` unit-restriction bypass in `UpsertPlayerCosmeticLoadout`.
   - Separate `Skin` and `Livery` rows cleanly in `ArenaHangarWorkspace` / `UnitWebGLInspect`.
   - Support explicit "None / Standard" per-unit override (e.g., sentinel or nullable/explicit clear flag) vs. "Inherit Global".
   - Wire cosmetics into `meshPass.ts` (3D `.glb` tinting, emissive override, and `glb_asset_url` skin mesh swapping) and lightweight tinting in `canvas2dRenderer.ts`.
   - Allow AI commanders / campaign factions (`spa_ai_commanders` / presets) to carry default cosmetic wire IDs so PvE fleets have signature visual identities.
   - Update `build_ship_materials.py` to support `.webp` output directly (matching `spriteRegistry.ts`).
3. **Phase 3 — Economy, Storefront & Admin Workbench:**
   - Extend `store_listings` & `store_order_items` (new idempotent migration) to support `item_type = 'cosmetic'` (`cosmetic_id` FK), enabling atomic Space Bucks checkout + immediate entitlement grant + cache re-warm.
   - Reconcile `price_cents` scale with Space Bucks bundles.
   - Add Admin CRUD endpoints (`POST/PATCH/DELETE /api/admin/arena/sp/cosmetics`) + live `UnitWebGLInspect` preview inside the Admin panel so designers can author/tune liveries (colors, finish, pattern, pricing, rarity) and hot-reload `SPACache` without SQL or restarts.
   - Wire `ArenaHangarModal` trigger into the Arena Lobby and show per-hull override badges in the Hangar hull list.

---

## 10. Suggested Questions for the Browser Model to Answer

Use this handoff to design a concrete upgrade specification addressing:
1. **Shader & Mask Architecture:** Should secondary colors, trim, and patterns (stripes, hex camo, splinter, decals) be driven by (a) a procedural UV/luma split + shader pattern library using a GPU LUT texture indexed by `wire_id`, (b) a dedicated 2nd mask texture array (e.g. `R=Primary, G=Secondary, B=Accent/Trim, A=DecalZone`), or (c) a hybrid? Compare VRAM, draw-call cost, and artistic control.
2. **Zero-Bandwidth Material Finishes:** Since `wire_id` (`uint16`) is already streamed at 60Hz, can we upload a tiny `DataTexture` (e.g., `RGBA32F` / `RGBA16F` cosmetic palette LUT indexed by `liveryIndex`) so the fragment shader reads `primary`, `secondary`, `emissive`, `roughness/metallic/pattern/holo` directly on GPU while keeping `ShipBatcher` at **16 floats/instance**?
3. **IFF Readability Spec:** What exact combination of hull livery saturation caps, team-colored Fresnel rims, engine/under-glow accents, or HUD/bracket indicators preserves instant friend-vs-foe readability in 4-player FFA & 2v2 matches?
4. **Database & Storefront Migration Spec:** Exact idempotent SQL migration DDL for new livery material/pattern columns, AI commander default liveries, and `store_listings` cosmetic support.
5. **UX & Authoring Spec:** How to upgrade `ArenaHangarWorkspace` + `UnitWebGLInspect` (live lighting rig controls, before/after toggle, dual-tone swatch chips, rarity framing, separate Skin vs. Livery slots, per-unit override badges, and Space Bucks direct-buy button).
