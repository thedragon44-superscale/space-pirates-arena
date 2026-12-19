# CLI Handoff — Milestones 5, 6 & 7 (Space Pirates Arena / Fleet's Mercy)

> **Scope:** Combined CLI handoff covering the remainder of the 7-milestone graphics & hangar roadmap: **Milestone 5 (Esports Clarity & HUD)**, **Milestone 6 (Native WebGL2 3D Path)**, and **Milestone 7 (Cosmetics & Live Hangar)**[cite: p13n-topic-1].
> **Assumed Baseline:** Milestones 1–3A completed; Milestone 3B (`shieldShaders.ts`, `ribbonTrails.ts`, shield-break VFX) and Milestone 4 (`commandBaseGpu.ts`, `celestialShaders.ts`, `1024×1024` per-biome nebula, parallax dust) implemented or sequenced ahead of these steps.

---

## 1. Non-Negotiable Constraints
1. **Separate Design & Code Output:** Keep architectural edits surgical; follow exact schema/wire rules (`BIGINT` cents for money, compact `uint16` IDs in FlatBuffers).
2. **Fallback & Hardware Parity:** Preserve `Canvas2DRenderer` fallback and Intel integrated graphics headroom (auto-downgrade 3D shadows/depth pass on low-tier/integrated profiles).
3. **Zero Per-Frame GC:** Reuse typed arrays, VBOs, and cached materials inside `render()` loops.
4. **Explicit Memory Rule:** Because the user requested Markdown output, wrap the entire handoff inside a single copyable code block.
5. **Verification Gate:** Run `npx tsc --noEmit && npm run build` after M5/M7 TS changes, plus Go/SQL checks where M7 touches backend/DB.

---

## 2. Milestone 5 — Esports Clarity & HUD

### File Plan
| Order | File | Action | Purpose |
| :--- | :--- | :--- | :--- |
| 1 | `src/renderer/webgl2/webgl2TacticalOverlay.ts` | **Edit** | Chamfered segmented HP bars with ghost-HP trail, bundled font labels (`Chakra Petch`, `Rajdhani`, `JetBrains Mono`), `frame.beacons`, grounding drop-shadows |
| 2 | `src/config/settingsStore.ts` | **Edit** | Add video presets (`Esports Competitive`, `Balanced`, `Ultra Cinematic`), colorblind-safe seat palettes, enemy/ally VFX opacity |
| 3 | `src/components/DeveloperSettingsDashboard.tsx` | **Edit** | Expose preset selector, palette switcher, and VFX opacity slider wired to `settingsStore` |
| 4 | `src/renderer/webgl2/vfxBatcher.ts` | **Edit** | Apply faction/ally/enemy VFX opacity multipliers in instanced VFX packing |

### Key Specs
- **Segmented Ghost-HP Bars:** Track per-unit smoothed `ghostHpRatio` with a short decay delay (~350ms) so damage spikes read immediately; chamfer corners with crisp `1px` borders.
- **Typography:** Load/reference `Chakra Petch`, `Rajdhani`, and `JetBrains Mono` with deterministic fallback metrics so labels stay razor-sharp at `1x` DPR.
- **Beacons & Grounding Shadows:** Render `frame.beacons` (capture rings, occupancy state, labels) and soft offset hull drop-shadows beneath ships/bases without cluttering sightlines.
- **Presets & Accessibility:**
  - `Esports Competitive`: max clarity, reduced bloom/distortion, crisp outlines, high-contrast seat colors.
  - `Balanced`: default Intel iGPU-friendly HDR + selective VFX.
  - `Ultra Cinematic`: full bloom, distortion, shadows, higher DPR ceiling.

---

## 3. Milestone 6 — Native WebGL2 3D Path

### File Plan
| Order | File | Action | Purpose |
| :--- | :--- | :--- | :--- |
| 1 | `src/renderer/webgl2/gltfLoader.ts` | **Create** | Lightweight binary `.glb` (glTF 2.0) parser extracting positions, normals, UVs, indices, and PBR base/ORM textures |
| 2 | `src/renderer/webgl2/meshPass.ts` | **Create** | Instanced 3D mesh pass with `DEPTH_COMPONENT24` FBO, pixel-aligned tilted camera, and `LightsBlock` UBO integration |
| 3 | `src/renderer/webgl2/shadowPass.ts` | **Create** | `1024×1024` directional sun depth shadow map pass (gated off on software/constrained iGPU tiers) |
| 4 | `src/renderer/webgl2/webgl2Renderer.ts` | **Edit** | Add opt-in 3D hybrid routing per unit/preset with automatic fallback to 2.5D `ShipBatcher` when no `.glb` is loaded |

### Key Specs
- **Incremental Rollout:** Support per-hull `.glb` registration so capital ships/flagships can upgrade first while remaining hulls stay on `TEXTURE_2D_ARRAY` instancing.
- **Camera & Depth:** Use a shallow tactical tilt with pixel-snapped projection math so 2D tactical overlays (`webgl2TacticalOverlay.ts`) stay aligned.
- **Shadow Budget:** Single directional sun frustum at `1024×1024` PCF; disable automatically under `autoQualityTier >= 2` or software renderers.

---

## 4. Milestone 7 — Cosmetics & Live Hangar

### File Plan
| Order | File | Action | Purpose |
| :--- | :--- | :--- | :--- |
| 1 | `migrations/027_spa_cosmetics.sql` | **Create** | PostgreSQL catalog tables for skins, livery palettes, trails, and shield hex presets (`BIGINT` cents pricing) |
| 2 | `backend/.../spcache` (Go) | **Edit** | Add `db.SPCache` loader/invalidator for cosmetic definitions and entitlement lookups |
| 3 | `schemas/space_pirates_arena.fbs` | **Edit** | Add compact `uint16` cosmetic loadout IDs on unit/seat state; regenerate Go/TS FlatBuffers bindings |
| 4 | `src/renderer/webgl2/shipBatcher.ts` | **Edit** | Map `uint16` loadout IDs to livery/emissive/trail/shield overrides (zero string lookups in hot path) |
| 5 | `src/components/UnitWebGLInspect.tsx` | **Create** | Interactive WebGL2 lit Hangar/Store preview (orbit/zoom, live GGX sun + emissives, livery & trail switching) |

### Key Specs
- **Money & IDs:** Store all prices/balances as `BIGINT` minor units (cents); keep wire payloads compact with `uint16` cosmetic IDs (`0` = default/none).
- **Hangar Lifecycle:** `UnitWebGLInspect.tsx` must own and dispose its WebGL2 context/buffers cleanly on unmount and never leak into the active arena `LightsBlock` binding.

---

## 5. Verification Commands
```bash
# Frontend typecheck & production bundle (after M5, M6, M7 TS edits)
npx tsc --noEmit && npm run build

# Backend & schema checks (M7)
flatc --go --ts -o <generated_dir> schemas/space_pirates_arena.fbs
go test ./...
```

## 6. Acceptance Checklist
- [ ] M5: Ghost-HP bars, bundled fonts, beacon rendering, drop-shadows, presets, colorblind palettes, and VFX opacity sliders all work with zero double-draws.
- [ ] M6: `.glb` loader + `DEPTH_COMPONENT24` pass + `1024×1024` sun shadow map render cleanly with instant fallback to 2.5D instanced ships.
- [ ] M7: `027_spa_cosmetics.sql` uses `BIGINT` cents, `db.SPCache` serves entitlements, FlatBuffers carries `uint16` IDs, and `UnitWebGLInspect.tsx` previews live materials without context leaks.
