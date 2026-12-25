# CLI Handoff: Space Pirates Arena Cosmetic Kit v2 + Textile/Print & Esports Crest Overhaul

**Repos:** `~/Documents/space_pirates_arena/src` (frontend) and `~/Documents/space_pirates_arena/backend` (Go + PostgreSQL)  
**Architecture Rules:** Data-driven, non-breaking, 60Hz-safe (`uint16 wireId` on FlatBuffers; zero SQL on the tick loop; resting shield colors remain faction-IFF safe; keep fragment ALU lean for integrated/mobile GPUs).

---

## Scope Summary

1. **Backend / DB (Migration `046` + Go models/DB/API):** Expand `sp_cosmetic_kits` with `team_faction_key`, `extended_fx JSONB`, and `pattern_key` / expanded `pattern_type` validation so all textile/print families persist cleanly.
2. **GPU Core & Atlas:** Upgrade `cosmeticKitLut.ts` (9-texel `RGBA16F` LUT + shared `COSMETIC_KIT_LIVERY_GLSL`), add `crestAtlas.ts` (`TEXTURE_2D_ARRAY` for `LoreNation` & custom crests), add a `patternAtlas` (`TEXTURE_2D_ARRAY` for ornate weaves/motifs), and wire `meshPass.ts` + `shipThumbnailBaker.ts`.
3. **Shield, Trail & Combat VFX Shaders:** Upgrade `shieldShaders.ts` (10 patterns + holographic team crest projection modes 0–4 & color modes 0–2), `ribbonTrails.ts` (10 trail styles + flicker/core ratio), `vfxBatcher.ts` (plume parity + weapon/muzzle overrides), and `vfxEngine.ts` (capital kill `kitId`/`explosionHex` fix + 6 death FX).
4. **Studio, Previews & Collector Cards:** Update `UnitWebGLInspect.tsx` (`activeKit` fallback + crest preview + test explosion), `PilotCollectorCard.tsx` / `PilotCcgCard.tsx` (12 backdrops, 10 overlays, 8 frames, crest watermark, sponsor tag), and `PilotCosmeticKitStudio.tsx` (grouped textile/print picker, presets, harmony auto-fill, duplicate, JSON import/export).

---

## Backend & Schema Tasks

- Add `backend/migrations/046_spa_cosmetic_kit_v2.sql` (non-destructive `CHECK` updates for expanded enums, `team_faction_key`, `extended_fx JSONB`, optional `pattern_key TEXT NOT NULL DEFAULT ''`).
- Update `backend/internal/models/spa.go`:
  - Add `SPACosmeticKitExtendedFX`, `DefaultSPACosmeticKitExtendedFX()`, `NormalizeSPACosmeticKitExtendedFX()`.
  - Add `TeamFactionKey` and `ExtendedFX` to `SPACosmeticKit`; widen `NormalizeSPACosmeticKit` bounds.
- Update `backend/internal/db/spa_db.go` (`spCosmeticKitSelectCols`, `scanSPACosmeticKitRow`, `CreateSPACosmeticKitTx`, `UpdateSPACosmeticKitTx`) and `backend/internal/api/spa_handlers.go` (seed `ExtendedFX` defaults in `POST`/`PATCH`/`PUT`).

---

## Textile & Print Catalog (Hybrid GPU Strategy)

- **Procedural GLSL in `COSMETIC_KIT_LIVERY_GLSL`:**
  - Checks/grids/stripes: `gingham`, `windowpane`, `houndstooth`, `stripes_linear` (hairline, candy, awning, broken).
  - Geometrics/waves/lattices: `chevron`, `herringbone`, `bargello_flame`, `greek_key`, `honeycomb_hex`, `trellis_lattice`, `polka_dot`.
  - Weaves/specialty: `ombre`, `moire`, `camouflage`, `animal_print` (spots/stripes/scales).
- **Atlas-backed `TEXTURE_2D_ARRAY` (`src/renderer/webgl2/patternAtlas.ts`, `256x256` or `512x512` layers):**
  - Checks/tartans: `tartan_plaid`, `glen_plaid`, `argyle`, `harlequin`.
  - Geometrics: `ogee`, `quatrefoil`.
  - Florals/motifs: `paisley`, `ditsy_floral`, `jacobean`, `toile`, `chinoiserie`, `chintz`, `medallion`, `fleur_de_lis`.
  - Cultural/woven: `damask`, `brocade`, `matelasse`, `basketweave`, `ikat`, `batik`, `kente`, `kilim`, `mudcloth`.
  - Pictorial: `nautical`, `celestial`.
- Map `primaryHex` (ground), `secondaryHex` (motif/weave), and `extendedFx.tertiaryHex` (trim/piping).

---

## Frontend GPU & UI Tasks

1. **`src/renderer/webgl2/cosmeticKitLut.ts` & `crestAtlas.ts`**
   - Widen `COSMETIC_LUT_WIDTH` to `9`; keep `hydrateFactionCrestMap` fed from `fetchSPALoreAI`.
   - Implement `CrestAtlas2DArray` (`256x256 x 64`, lazy `texSubImage3D` + mipmaps) and `patternAtlas` lookup.
2. **`src/renderer/webgl2/meshPass.ts`, `shipThumbnailBaker.ts`, `shaders.ts`**
   - Bind `u_cosmeticLut` + `u_time` in `MeshPass3D`; apply `alphaMult` across 2.5D, 3D, and thumbnail bakers.
3. **`src/renderer/webgl2/webgl2Renderer.ts`, `shieldShaders.ts`, `ribbonTrails.ts`, `vfxBatcher.ts`, `vfxEngine.ts`**
   - Wire `CrestAtlas2DArray` into `ShieldBatcher` (1 draw call).
   - Fix `VfxBatcher.renderPlumes()` to honor kit plume colors/scales.
   - Fix `VfxEngine.queueCapitalDestruction()` / `triggerCapitalFinalDetonation()` to pass `kitId` and `explosionHex`.
4. **`src/components/UnitWebGLInspect.tsx`, `PilotCollectorCard.tsx`, `PilotCcgCard.tsx`, `PilotCosmeticKitStudio.tsx`**
   - Use `activeKit` for FX previews; add crest preview + **Test Explosion**.
   - Add 5-category textile/print selector, `teamFactionKey` binding, starter presets, color harmony auto-fill, duplicate, and JSON import/export.

---

## Verification Commands

```bash
psql "$DATABASE_URL" -f backend/migrations/046_spa_cosmetic_kit_v2.sql
cd backend && go test ./...
cd ../src && npx tsc --noEmit && npm run build
