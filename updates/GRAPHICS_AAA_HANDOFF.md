# Fleet's Mercy — AAA Native WebGL2 Graphics & 3D Upgrade Handoff (For Browser Gemini)

> **Purpose:** Complete technical context, file upload checklist, and showcase-prioritized execution roadmap to upgrade Fleet's Mercy's custom native **WebGL2** rendering pipeline to paid AAA competitive polish, microtransaction readiness, and an incremental **native WebGL2 3D mesh upgrade path** — with zero added input/render latency.

---

## 1. Non-Negotiable Architecture Rules (Enforce Every Turn)
1. **Stay Native WebGL2:** Do **not** pull in Three.js, Babylon, or PixiJS. Keep the custom zero-GC WebGL2 engine behind `ViewportRenderer` so Tauri (`WebKitGTK` / `WebView2` / `WKWebView`) stays fast, small, and deterministic.
2. **Protect Latency & Frame Pacing:**
   - Zero per-frame heap allocations inside `render()` or `VfxEngine.update()`. Reuse `Float32Array` scratch buffers and pools.
   - Never add extra frame buffering/delay to `interpolation.ts` or block the 60Hz server tick.
   - Preserve the `Canvas2DRenderer` fallback and `RGBA8` hardware fallback for older/software GPUs.
3. **Zero Hardcoding / Zero Mock Data:** Any sellable cosmetics, liveries, or base skins (Milestone 7) must live in PostgreSQL (`backend/migrations/` idempotent SQL + `db.SPCache`), using `int64` / `BIGINT` cents only for currency.
4. **UI & Z-Index Boundaries:** All graphics live inside the `<canvas>` stack beneath `shadcn/ui` / Base UI Portals (`Dialog`, `Tooltip`, `Select`, `Popover`). Do not break Zustand telemetry subscriptions or FlatBuffers decoding.
5. **Surgical Execution:** Execute **one micro-step per turn**, state affected files + trade-offs first, and keep `npx tsc --noEmit` + `npm run build` green after every step.

---

## 2. Manual File Upload Checklist (For Browser Gemini Context)

Upload these files into your Browser Gemini session in batches matching the active milestone so you don't blow out context unnecessarily.

### Batch A — Core Graphics Pipeline (UPLOAD FIRST — Required for Milestones 1–4)
1. `GEMINI.md` *(project rules & constraints)*
2. `GRAPHICS_AAA_HANDOFF.md` *(this handoff document)*
3. `src/renderer/viewportRenderer.ts` *(shared renderer contract & `ViewportFrameState`)*
4. `src/renderer/viewportCamera.ts` *(camera transforms, world/screen projection, frustum bounds)*
5. `src/renderer/createRenderer.ts` *(WebGL2 probe + Canvas2D fallback factory)*
6. `src/renderer/webgl2/glUtils.ts` *(WebGL2 probe, shader compiler, texture upload, aniso)*
7. `src/renderer/webgl2/shaders.ts` *(all 10 GLSL ES 3.00 shaders: backdrop, stars, unlit, lit, additive, 11-mode instanced VFX, Dual-Kawase bloom, composite/distortion)*
8. `src/renderer/webgl2/postProcess.ts` *(FBO pipeline — currently `RGBA8` Dual-Kawase + distortion)*
9. `src/renderer/webgl2/webgl2Renderer.ts` *(full 6-pass WebGL2 renderer + 2D tactical overlay)*
10. `src/renderer/spriteRegistry.ts` *(19 ship diffuse/normal manifests, rotation offsets, mipmaps, hull outline baker)*
11. `src/renderer/vfxEngine.ts` *(zero-GC particle, ring, shield-arc, camera shake, light & distortion pools)*
12. `src/renderer/vfxSprites.ts` *(pre-baked glow & thruster plume canvases)*
13. `src/config/settingsStore.ts` *(renderer, DPR, bloom, lighting, distortion, auto-scale settings)*

### Batch B — Environment, Bases, Viewport & HUD (UPLOAD FOR MILESTONES 4–5)
14. `src/components/spacePiratesArena/ArenaViewport.tsx` *(only live gameplay consumer of `ViewportRenderer`; builds `ViewportFrameState` at 60Hz)*
15. `src/renderer/spaceBackdrop.ts` *(current 512px Canvas2D nebula tile + 3-layer starfield)*
16. `src/renderer/commandBasePresets.ts` *(10 procedural Canvas2D command bases to migrate to GPU-lit shaders)*
17. `src/renderer/cargoBoxVector.ts` *(3D isometric Canvas2D cargo crates to migrate to GPU-lit pass)*
18. `src/utils/envRenderer.ts` *(9 celestial archetypes: MajorWorld, MineralPlanetoid, GasGiant, NebulaField, SingularityRift, Moon, AsteroidBelt, AsteroidCluster, Comet)*
19. `src/renderer/canvas2dRenderer.ts` *(contains shared `bakeEnvObjectOffscreen` + Canvas2D fallback)*
20. `src/config/arenaSeats.ts` *(4-seat cardinal color palette & anchor helpers — needed for colorblind palettes)*
21. `src/components/system/DeveloperSettingsDashboard.tsx` *(existing graphics controls — to split player Video Settings / Presets)*
22. `src/services/diagnosticsCollector.ts` *(GPU frame-time stats used by `autoQualityTier` hysteresis)*

### Batch C — Showcase, Sample Art & Monetization/3D Schema (UPLOAD FOR MILESTONES 2, 6, 7)
23. `package.json` *(confirms installed fonts: `@fontsource/rajdhani`, `@fontsource/chakra-petch`, `@fontsource/jetbrains-mono`, `@fontsource/orbitron` + Vite/Tauri setup)*
24. `src/components/ui/tactical/UnitSpriteShowcase.tsx` *(static `<img>` showcase to upgrade into live WebGL2 lit Hangar inspect turntable)*
25. `src/components/common/MenuSpaceBackdrop.tsx` *(menu backdrop alignment)*
26. `schemas/space_pirates_arena.fbs` *(FlatBuffers schema — only touched in Milestone 7 for compact cosmetic IDs)*
27. **2 Sample Assets for visual calibration:**
    - `src/assets/flagship.png` (1024×1024 RGBA)
    - `src/assets/normals/flagship_n.png` (512×512 RGB)

### New Files Expected To Be Created Across the Roadmap
- `scripts/build_ship_materials.py` *(Milestone 2: offline auto-script generating clean albedo, macro+micro volume normals, and RGBA ORM/Emissive/Paint masks for all 19 ship PNGs)*
- `src/assets/materials/*_orm.png` + upgraded `src/assets/normals/*_n.png` *(Milestone 2 outputs)*
- `src/renderer/webgl2/shieldShaders.ts` & `src/renderer/webgl2/ribbonTrails.ts` *(Milestone 3: GPU hex-Fresnel shields & tapered thruster ribbon strips)*
- `src/renderer/webgl2/celestialShaders.ts` & `src/renderer/webgl2/commandBaseGpu.ts` *(Milestone 4: GPU lit planets/nebulae/bases/cargo)*
- `src/renderer/webgl2/gltfLoader.ts` & `src/renderer/webgl2/meshPass.ts` *(Milestone 6: lightweight native WebGL2 binary `.glb` 3D PBR mesh pipeline)*
- `src/components/ui/tactical/UnitWebGLInspect.tsx` *(Milestone 7: live WebGL2 lit cosmetic inspect turntable)*
- `backend/migrations/027_spa_cosmetics.sql` *(Milestone 7: DB-backed cosmetic catalog & player loadout tables)*

---

## 3. Current Engine Baseline & Root-Cause Audit

### What Already Works Well
- `WebGL2Renderer` runs a 6-pass pipeline: Backdrop (Pass 1) → 260-star GPU point sprites (Pass 1b) → Soft/Solid EnvObjects (Pass 2) → Additive Plumes (Pass 3) → Normal-Mapped Ships (Pass 4) → Single-Draw-Call 11-Mode Instanced VFX (Pass 5) → Dual-Kawase Bloom + Gravitational Lensing/Shockwave Distortion (Pass 5b) → 2D Tactical Overlay Canvas (Pass 6).
- `VfxEngine` uses pre-allocated typed arrays (1,200 particles, 64 rings, 48 shield arcs).
- `ArenaViewport.tsx` uses `ServerClockJitterTracker` + adaptive interpolation (`interpolation.ts`).

### Critical Bottlenecks Blocking AAA Polish & MTX
1. **False HDR (`RGBA8` Clamping):** `postProcess.ts` allocates `sceneTarget` and the bloom pyramid as `gl.RGBA8`. All additive bolts, beams, and explosions clip hard to `1.0` *before* bloom prefilter and `softFilmicToneMap` run, causing washed-out flat glow blobs instead of crisp HDR plasma cores.
2. **Non-Linear Lighting & No Anti-Aliasing:** `LIT_SPRITE_FS` blends sRGB textures directly in gamma space without sRGB↔Linear conversion, uses basic Blinn-Phong with luminance-guessed specular (`smoothstep(0.14, 0.78, lum)`), and `WebGL2Renderer` has `antialias: false` with no FXAA in `COMPOSITE_FS`.
3. **Art/Material Bottleneck (Blocks Skins & Emissive Bloom):** Ship PNGs (`512×512` and `1024×1024`) bake cyan glows + magenta rim fringes directly into albedo, and `normals/*_n.png` are flat Sobel panel-only normals with no 3D hull curvature and no ORM/Emissive/Team-Paint mask. Every faction's ships look ~90% identical steel-blue.
4. **Per-Ship Draw Calls:** Pass 3 (`drawUnitPlumesGL`) and Pass 4 (`drawUnitsGL`) still make 1–3 draw calls + 5+ uniform updates **per ship** instead of using `TEXTURE_2D_ARRAY` + `drawArraysInstanced`.
5. **Unlit 2D-Overlay Structures & Flat Celestials:** All 10 `commandBasePresets` and `cargoBoxVector` render in Pass 6 (2D Canvas **after** post-processing) with zero lighting/bloom/lensing. Planets & asteroids are Canvas2D radial-gradient bakes rendered with flat `neutralNormalTex`.
6. **Zero 2.5D Weight & Plain Tactical HUD:** Ships rotate rigidly with no turn banking, recoil, hit-flash, or ribbon trails. Shield rings are plain `ctx.arc` strokes; HP bars are unsegmented rectangles using raw `monospace` font; `frame.beacons` is populated in `ArenaViewport.tsx` but never drawn by `WebGL2Renderer`.
7. **One-Way Auto-Downgrade Trap:** `autoQualityTier` in `webgl2Renderer.ts` steps *down* on frame spikes (`0 → 1 → 2 → 3`) but can never recover back *up* once a transient spike passes.

---

## 4. Showcase-First Prioritized Roadmap (Most Critical → Least Critical)

Ordered strictly for **maximum visual leap + zero latency penalty** at every milestone:

---

### Milestone 1 — True FP16 HDR, Linear-Space PBR, AgX Tone Mapping & FXAA *(MOST CRITICAL — Instant Visual Leap, ~0ms Latency Cost)*
**Goal:** Make every existing ship, laser, beam, explosion, and nebula immediately look 2× sharper, richer, and truly HDR without touching a single art asset.
- **1.1 FP16 HDR Targets (`glUtils.ts`, `postProcess.ts`):**
  - Probe `EXT_color_buffer_float` + `OES_texture_float_linear` (prefer `gl.RGBA16F` or `gl.R11F_G11F_B10F`, clean fallback to `gl.RGBA8`).
  - Upgrade `sceneTarget` + Dual-Kawase pyramid (`halfDown`, `quarterDown`, `eighthDown`, `quarterUp`, `halfUp`) to FP16 when supported.
  - Add 13-tap Karis-average firefly suppression on `BLOOM_PREFILTER_FS` so tiny bright pixels don't strobe/flicker at 60Hz.
- **1.2 Linear Lighting & GGX Specular (`shaders.ts`):**
  - Decode diffuse `pow(rgb, vec3(2.2))` in `LIT_SPRITE_FS` and `UNLIT_SPRITE_FS`.
  - Upgrade Blinn-Phong to energy-conserving **Cook-Torrance GGX** specular + hemisphere ambient + Fresnel rim.
  - Raise additive VFX output radiance in `INSTANCED_VFX_FS` (cores `1.8–3.5`, outer halos `0.6–1.0`) so only true plasma/beam cores cross the HDR bloom knee (`threshold ~1.05`).
- **1.3 AgX Filmic Composite, Dithering & FXAA (`shaders.ts`, `postProcess.ts`):**
  - Replace `softFilmicToneMap` with **AgX** (preserves hue saturation in bright cyan/amber/rose plasma instead of clipping to muddy yellow/pink), encode Linear → sRGB (`pow(c, 1/2.2)`), add triangular blue-noise dithering (kills dark-space gradient banding), and add optional single-pass **FXAA 3.11** (controlled by quality preset).
- **1.4 Auto-Quality Hysteresis (`webgl2Renderer.ts`):**
  - Allow `autoQualityTier` to smoothly step back up after 6+ seconds of sustained `< 12ms` frame times so transient load spikes never lock players into downgraded visuals.

---

### Milestone 2 — Auto-Generated PBR Material Maps + Single-Draw Instanced Ships *(CRITICAL — Eliminates CPU Draw-Call Latency + Unlocks Skins)*
**Goal:** Turn flat normal-mapped sprites into true metallic/emissive 3D-feeling PBR hulls, cut 60–120 ship draw calls down to **1**, and make every ship skinnable for MTX.
- **2.1 Offline Asset Auto-Script (`scripts/build_ship_materials.py`):**
  - Process all 19 ship PNGs in `src/assets/` automatically:
    - **Clean Albedo:** Suppress magenta/cyan outer alpha fringe via premultiplied edge-bleed dilation.
    - **Composite 3D Volume Normal Map (`src/assets/normals/*_n.png`):** Compute a smooth distance-transform / Gaussian **macro hull-dome heightfield** (so the center spine curves up toward the camera and wingtips slope down), then blend with Sobel micro-panel details via Reoriented Normal Mapping (RNM).
    - **Packed ORM + Emissive + Team-Paint Mask (`src/assets/materials/*_orm.png`):**
      - `R` = Roughness (derived from local contrast/panel value: matte armor plates `0.65`, shiny cockpit/trim `0.22`)
      - `G` = Metallic (`0.75` bare hull metal, `0.15` painted composite)
      - `B` = **Emissive Mask** (isolates high-saturation cyan/bright reactor vents & thruster housings → shader outputs HDR `3.0×` emissive directly into Bloom!)
      - `A` = **Team / Livery Paint Mask** (identifies primary hull accent panels so seat colors or purchased skins tint the actual ship armor cleanly!)
- **2.2 `TEXTURE_2D_ARRAY` + 1-Draw-Call Instanced Ship Pass (`glUtils.ts`, `spriteRegistry.ts`, `shaders.ts`, `webgl2Renderer.ts`):**
  - Pack all 19 unit diffuse, normal, and ORM maps (standardized to `512×512` mipmapped layers) into 3 `gl.TEXTURE_2D_ARRAY` objects (only 3 texture binds for the entire fleet!).
  - Replace the per-unit loop in `drawUnitsGL` with a single `drawArraysInstanced` pass carrying per-instance attributes:
    - `vec4 posSize` (`x, y, size, layerIndex`)
    - `vec4 rotBankFlashDamage` (`cosR, sinR, bankRad, hitFlash_and_char`)
    - `vec4 factionPrimary` (`rgb, alpha`)
    - `vec4 emissiveOverride` (`rgb, cloakAmount`)
  - Pack up to **32 dynamic point lights** into a WebGL2 `UBO` (Uniform Buffer Object) uploaded once per frame.

---

### Milestone 3 — 2.5D Ship Weight, GPU Hex-Fresnel Shields & Ribbon Trails *(HIGH — Immediate "AAA Game Feel" in Combat Clips)*
**Goal:** Eliminate "cardboard cutout" feel and deliver unmistakable, zero-latency tactile combat feedback.
- **3.1 Procedural 2.5D Banking & Weapon Recoil (`webgl2Renderer.ts`, `shaders.ts`):**
  - Track smoothed `angularVelocity` per unit ID in a scratch map; compute `bankRad = clamp(angVel * k, -0.45, 0.45)`.
  - In the instanced ship vertex/fragment shader, foreshorten local `Y` by `cos(bankRad)` and tilt the sampled tangent-space normal around the ship's forward axis by `bankRad` — sunlight visibly rolls across wings as fighters turn!
  - Apply subtle 2–4px aft recoil impulse when `isFiring` edges high on capital/railgun/artillery units.
- **3.2 Hit-Flash & Progressive Hull Damage (`vfxEngine.ts`, `shaders.ts`):**
  - Detect hull/shield drops to trigger a crisp 45ms emissive hit-flash, scorched metallic darkening at `< 40%` HP, and sparking breach vents at `< 25%` HP.
- **3.3 GPU Instanced Hex-Fresnel Energy Shields (`shieldShaders.ts`, `webgl2Renderer.ts`):**
  - Replace plain 2D `ctx.arc` shield rings with an additive HDR instanced GPU pass:
    - Procedural hexagonal lattice + crisp Fresnel edge rim.
    - Exact 4-quadrant mask (`front`, `starboard`, `rear`, `port`) with smooth angular feathering.
    - Localized impact ripple wave expanding from the hit angle + glass-shatter particle burst on shield break.
- **3.4 GPU Tapered Thruster Ribbon Trails (`ribbonTrails.ts`, `webgl2Renderer.ts`):**
  - Maintain a fixed ring-buffer of recent aft-nozzle positions per moving ship (zero GC) rendered as 1 batched GPU triangle-strip pass with velocity-scaled HDR glow + soft alpha fade.
- **3.5 Multi-Stage Capital Destruction (`vfxEngine.ts`):**
  - Capital/Flagship/Base kills trigger 2–3 staggered internal flashes (120ms) → expanding lensing shockwave + bright dynamic point light → 4–8 rotating, lit hull debris fragments that fade out.

---

### Milestone 4 — GPU-Lit Command Bases, Procedural Celestials & Per-Biome Deep Space *(HIGH — Trailer & Screenshot Showcase Polish)*
**Goal:** Eliminate the visual split between flat Canvas2D map art/bases and lit WebGL2 ships.
- **4.1 GPU-Lit Command Bases & Cargo Crates (`commandBaseGpu.ts`, `commandBasePresets.ts`, `cargoBoxVector.ts`, `webgl2Renderer.ts`):**
  - Move all 10 Command Base presets and 3D Cargo Crates **out of Pass 6 (2D overlay)** and into Pass 4 (before HDR Bloom & Distortion):
    - Bake/render multi-part rotating base layers (hull diffuse + normal + emissive mask) or dedicated procedural PBR base shaders so Dread-Sphere dishes, Singularity Gates, and Drydock runway lights emit real HDR Bloom, cast dynamic point lights, and get illuminated by nearby explosions.
- **4.2 GPU Procedural Planets, Gas Giants & Normal-Mapped Asteroids (`celestialShaders.ts`, `envRenderer.ts`, `canvas2dRenderer.ts`):**
  - Render `MajorWorld`, `Moon`, and `GasGiant` via a dedicated **GPU Sphere-Projection PBR Shader**: rotating atmospheric bands/clouds, **accurate day/night terminator aligned to the Sector Sun**, Fresnel atmospheric scattering rim, and subtle night-side city/magma emissives.
  - Upgrade `bakeEnvObjectOffscreen` to also generate a companion **crater/ridge normal map + emissive resource-vein map** for `AsteroidCluster`, `AsteroidBelt`, and `MineralPlanetoid` so rocks catch weapon-fire light and ore veins glow into HDR Bloom.
- **4.3 Multi-Octave Per-Biome Deep Space Backdrop (`shaders.ts`, `spaceBackdrop.ts`):**
  - Bake a high-res (`1024×1024` seamless) multi-octave GPU FBM nebula texture on map load tinted by map biome (Deep Azure, Crimson Forge, Violet Rift, Gold Nebula) + add a subtle mid-depth parallax space-dust layer.

---

### Milestone 5 — Competitive Esports Clarity & Pro Tactical HUD *(HIGH — Competitive Player Retention)*
**Goal:** Make 4-player late-game chaos 100% readable at a glance at 144+ FPS.
- **5.1 Pro World-Space Tactical Overlay (Pass 6 in `webgl2Renderer.ts`, `ArenaViewport.tsx`):**
  - Replace raw `ctx.fillRect` bars with chamfered tactical frames featuring **segmented HP notches** (e.g., per-250/500 HP ticks), a **delayed white damage-drain ("ghost HP") trail**, and subtle critical-HP pulse.
  - Replace raw `monospace` labels with bundled `'Chakra Petch'` / `'Rajdhani'` / `'JetBrains Mono'` typography + crisp dark halo backing.
  - Actually render `frame.beacons` (subtle pulsing sector anchor telemetry rings) and draw soft grounding drop-shadows beneath ships flying over bright nebulae/planets.
- **5.2 Player-Facing Video Presets & Accessibility (`settingsStore.ts`, `DeveloperSettingsDashboard.tsx`, `arenaSeats.ts`):**
  - Add 1-click **Graphics Presets**:
    - `Esports Competitive`: Max silhouette contrast, subdued nebula/bloom (`0.25`), camera shake off, FXAA on, reduced allied clutter, locked high FPS.
    - `Balanced`: Default crisp PBR + Bloom (`0.65`) + Distortion.
    - `Ultra Cinematic`: Full FP16 HDR, 32 lights, full ribbon trails, max particles, full volumetric planets.
  - Add **Colorblind-Safe Seat Palettes** (Default / Deuteranopia / Protanopia / Tritanopia) and an **Enemy/Ally VFX Opacity Slider**.

---

### Milestone 6 — Native WebGL2 True 3D Mesh Upgrade Path *(STRATEGIC — Real 3D Ships & Stations Without Switching Engines)*
**Goal:** Evolve seamlessly from 2.5D PBR sprites to **real 3D `.glb` models** inside the exact same `WebGL2Renderer` — incrementally (Flagships & Command Bases first, then hull classes) with zero engine rewrite.
- **6.1 Lightweight Binary glTF 2.0 Loader (`src/renderer/webgl2/gltfLoader.ts`, ~400 LOC):**
  - Parse standard `.glb` binary chunks (`JSON` + `BIN`) directly into WebGL2 `VAO`s + PBR textures (albedo, normal, metallicRoughness, emissive). Zero third-party 3D engine overhead.
- **6.2 3D Camera & Depth-Buffered Pass (`viewportCamera.ts`, `webgl2Renderer.ts`, `meshPass.ts`):**
  - Attach a `DEPTH_COMPONENT24` renderbuffer to `sceneTarget` FBO (`postProcess.ts`).
  - Support a **tilted orthographic or tight-FOV perspective camera** (`20°–25°` FOV matching the exact 2D world coordinate mapping at `z = 0` so click hit-testing, FlatBuffers 2D positions, and Pass 6 HUD overlays remain **100% pixel-aligned**!).
  - Render 3D `.glb` ships/bases in Pass 4a (depth-tested, instanced per mesh archetype, full 3D pitch/roll/yaw banking, real 3D turret rotation, same 32-light UBO + AgX HDR pipeline!).
  - **Hybrid Fallback:** Any unit type without a `.glb` asset automatically renders through the Milestone 2 2.5D PBR sprite pass — allowing staged asset production ship-by-ship!
- **6.3 Real-Time Planar Drop Shadows & Self-Shadowing:**
  - Single lightweight shadow depth map (`1024×1024`) from the Sector Sun projecting soft directional shadows across capital ship superstructures and onto nearby planetary surfaces.

---

### Milestone 7 — Data-Driven Cosmetics & Live Lit Hangar *(MONETIZATION — Microtransaction Engine)*
**Goal:** Turn the upgraded PBR/3D pipeline into a clean, non-P2W cosmetic revenue engine.
- **7.1 PostgreSQL + `db.SPCache` Cosmetic Catalog (`backend/migrations/027_spa_cosmetics.sql`):**
  - Tables: `sp_cosmetics` (`id`, `slug`, `category`, `price_cents BIGINT`, `visual_config JSONB`), `sp_user_cosmetics`, `sp_user_loadout`.
  - Categories: `ship_livery`, `command_base_skin`, `weapon_tracer`, `engine_trail`, `kill_finisher`, `shield_theme`.
- **7.2 Compact Wire Sync (`schemas/space_pirates_arena.fbs`):**
  - Carry compact `uint16` cosmetic loadout IDs on seat state (zero bandwidth bloat at 60Hz). Client resolves exact shader parameters from cached catalog.
- **7.3 Live WebGL2 Interactive Hangar / Store Preview (`UnitWebGLInspect.tsx`, `UnitSpriteShowcase.tsx`):**
  - Replace flat `<img>` showcases with a shared-context or lightweight WebGL2 lit preview canvas using the exact in-game PBR/3D shader, mouse-tracked key light, banking preview, and a **"Test Fire" button** so players see skins, trails, and tracers live before buying.

---

## 5. Affected Files Matrix

| Milestone | Existing Files Modified | New Files Created |
| :--- | :--- | :--- |
| **M1: HDR, Linear PBR, AgX, FXAA** | `glUtils.ts`, `postProcess.ts`, `shaders.ts`, `webgl2Renderer.ts`, `settingsStore.ts` | *(none)* |
| **M2: PBR Maps & Instanced Ships** | `spriteRegistry.ts`, `glUtils.ts`, `shaders.ts`, `webgl2Renderer.ts` | `scripts/build_ship_materials.py`, `src/assets/materials/*_orm.png` |
| **M3: 2.5D Feel, Shields & Trails** | `vfxEngine.ts`, `webgl2Renderer.ts`, `shaders.ts`, `viewportRenderer.ts` | `src/renderer/webgl2/shieldShaders.ts`, `src/renderer/webgl2/ribbonTrails.ts` |
| **M4: GPU Bases, Celestials & Space** | `webgl2Renderer.ts`, `shaders.ts`, `canvas2dRenderer.ts`, `envRenderer.ts`, `commandBasePresets.ts`, `cargoBoxVector.ts`, `spaceBackdrop.ts` | `src/renderer/webgl2/celestialShaders.ts`, `src/renderer/webgl2/commandBaseGpu.ts` |
| **M5: Competitive HUD & Presets** | `webgl2Renderer.ts`, `ArenaViewport.tsx`, `settingsStore.ts`, `arenaSeats.ts`, `DeveloperSettingsDashboard.tsx`, `diagnosticsCollector.ts` | *(none)* |
| **M6: Native WebGL2 3D Upgrade** | `postProcess.ts`, `viewportCamera.ts`, `webgl2Renderer.ts`, `spriteRegistry.ts` | `src/renderer/webgl2/gltfLoader.ts`, `src/renderer/webgl2/meshPass.ts`, `src/assets/models/*.glb` |
| **M7: MTX Cosmetics & Live Hangar** | `UnitSpriteShowcase.tsx`, `ArenaViewport.tsx`, `schemas/space_pirates_arena.fbs`, backend catalog/cache | `src/components/ui/tactical/UnitWebGLInspect.tsx`, `backend/migrations/027_spa_cosmetics.sql` |

---

## 6. Copy-Paste Starter Prompt for Browser Gemini

> Paste this into your Browser Gemini session right after uploading **Batch A** files:
>
> ```text
> I am upgrading the custom native WebGL2 rendering pipeline for Fleet's Mercy (a competitive 60Hz space arena game built with React/TS/Tauri + Go/FlatBuffers/PostgreSQL).
>
> Read GEMINI.md and GRAPHICS_AAA_HANDOFF.md first and follow all hard architectural rules strictly (native WebGL2 only, zero GC in 60Hz loops, zero hardcoding, one micro-step per turn, surgical diffs).
>
> We are starting with Milestone 1 — Micro-Step 1.1:
> Upgrade glUtils.ts, postProcess.ts, and shaders.ts for True FP16 HDR Framebuffers (RGBA16F with safe RGBA8 fallback), Linear-Space PBR lighting + Cook-Torrance GGX specular, AgX filmic tone mapping with blue-noise dithering, and optional single-pass FXAA 3.11 in COMPOSITE_FS.
>
> First review the uploaded Batch A files, state the exact surgical edits and edge cases (including Tauri/WebKitGTK compatibility and bloom re-calibration), and wait for my confirmation before outputting code.
> ```
