# Master CLI Handoff: Frontend Modularization Plan (9-Phase Orchestration)

## Orchestration Rules & Execution Order
Execute the 9 phases below **strictly in order**. Do not batch all file moves before typechecking—run `npx tsc --noEmit` after **every phase** to catch relative-path or export mismatches immediately.

- **Backward-Compatibility Strategy**:
  - **Shimmed Packages (Phases 1–7)**: Keep a thin re-export shim at the original file path so all external callers require zero import changes.
  - **Flat Sibling Extractions (Phases 8–9)**: Keep the orchestrator in place and place extracted modules as flat siblings at the exact same directory depth so relative import paths do not change.
- **Zero Behavioral Regressions**: Preserve 100% of existing UI layouts, `uiId` / `data-ui-id` / `data-layout-region` / `data-config-field` hooks, `--spa-layout-*` CSS custom properties, `React.memo` boundaries, Zustand/GPU lookup table hydration, WebSocket lifecycles, and keyboard shortcuts.

### Dependency Order Summary
1. **Phase 1**: `src/services/spaService.ts` -> `src/services/spa/` *(foundation service layer imported by Phases 3–9)*
2. **Phase 2**: `src/components/system/DiagnosticsTelemetryPanel.tsx` -> `diagnosticsTelemetry/` *(imported by Phase 3's `TelemetryCard.tsx`)*
3. **Phase 3**: `src/components/system/DeveloperSettingsDashboard.tsx` -> `developerSettings/`
4. **Phase 4**: `src/components/mapBuilder/composer/MapComposerCanvas.tsx` -> `composer/canvas/`
5. **Phase 5**: `src/components/mapBuilder/blueprints/BlueprintCanvas.tsx` -> `blueprints/OrbitingMoonsWindow.tsx` + `blueprints/canvas/`
6. **Phase 6**: `src/components/common/FleetDockCard.tsx` -> `src/components/common/fleetDock/` *(imported by Phases 7 and 8)*
7. **Phase 7**: `src/components/barracks/PilotKitLibraryWorkspace.tsx` -> `pilotLibrary/`
8. **Phase 8**: `src/components/campaign/CampaignModeView.tsx` -> flat stage siblings
9. **Phase 9**: `src/components/comms/E2EECommsView.tsx` -> flat comms siblings

---

## Phase 1: Decouple `spaService.ts` into `src/services/spa/`

### Target Structure
    src/services/
    ├── spaService.ts           # Thin re-export shim: export * from './spa';
    └── spa/
        ├── index.ts            # Public barrel re-exporting all 6 modules
        ├── httpUtils.ts        # DEFAULT_MUTATION_TIMEOUT_MS, SPA_CACHE_TTL_MS, fetchWithTimeout, readHttpError
        ├── spaTypes.ts         # Core arena types, doctrines, tuning, unit sizing/hitbox math, cost & hydration helpers
        ├── spaCoreApi.ts       # fetchSPAConfig (+ cache/store sync), loadouts, rooms (fetch/create/close)
        ├── spaAdminApi.ts      # SPA_AI_BEHAVIORS, adminFetchSPAConfig, adminPatchSPADevTuning, ruleset/preset/resource/mode/unit CRUD
        ├── spaLoreApi.ts       # Lore & AI Commander types, normalizers, archetypes, fetchSPALoreAI (+ cache), admin CRUD
        └── spaCosmeticsApi.ts  # Cosmetics catalog/entitlements (Mig 027) + Pilot Cosmetic Kits (Mig 044) + caches & admin CRUD

### Relative Import Depths (`src/services/spa/*.ts`, 1 level deeper)
- `src/config.ts` -> `../../config`
- `src/config/*` -> `../../config/displayConfigResolver`, `../../config/graphicsConfig`
- `src/renderer/*` -> `../../renderer/webgl2/shipBatcher`, `../../renderer/webgl2/cosmeticKitLut`
- `src/services/*` -> `../campaignService`, `../walletService`
- Siblings -> `./httpUtils`, `./spaTypes`, `./spaCoreApi`

### Implementation Spec
1. **`spa/httpUtils.ts`**: Move `DEFAULT_MUTATION_TIMEOUT_MS = 15_000`, `SPA_CACHE_TTL_MS = 5 * 60 * 1000`, `fetchWithTimeout`, `readHttpError` verbatim.
2. **`spa/spaTypes.ts`**: Move all core arena types (`SPUnitTemplateSummary`, `SPASquadFormation`, `SPASquadDoctrine`, `SPASquadDoctrineMeta`, `SPABattalionStance`, `SPATiebreakerMode`, `SPARematchMapMode`, `SPATuningConfig`, `SPARuleset`, `SPAResource`, `SPAUnitExtendedStats`, `SPAUnitConfig`, `SPASquadComp`, `SPABattalionComp`, `SPAPlayerLoadout`, `SPAAIPreset`, `SPAGameModeRules`, `SPAGameModeWinConditions`, `SPAGameModeShowcaseScene`, `SPAGameMode`, `SPAConfigSnapshot`, `SaveSPALoadoutRequest`, `SPARoomSummary`, `SPALoadoutsResponse`), sizing/hitbox/payload constants (`SPA_SQUAD_DOCTRINES`, `MIN_SPA_UNIT_SIZE_PX`, `MAX_SPA_UNIT_SIZE_PX`, `FACTION_RING_HALF_FACTOR`, `BASE_FACTION_RING_PAD_PX`, `LEADER_FACTION_RING_PAD_PX`, `SHIP_FACTION_RING_PAD_PX`, `SHIP_HITBOX_RADIUS_FACTOR`, `BASE_HITBOX_RADIUS_FACTOR`, `SPA_WEAPON_PAYLOAD_TYPES`), and pure helpers (`defaultSPACompatibleDoctrines`, `isUnitCompatibleWithDoctrine`, `defaultSPATuningConfig`, `getDefaultArenaUnitSizePx`, `clampArenaUnitSizePx`, `resolveArenaUnitSizePx`, `computeArenaUnitHitboxRadius`, `defaultSPAUnitExtendedStats`, `computeSPASquadCost`, `computeSPABattalionCost`, `hydrateUnitMapDefaults`, `hydrateRulesetDefaults`). Zero runtime API calls.
3. **`spa/spaCoreApi.ts`**: Move `spaConfigCache`, `spaConfigInFlight`, `spaConfigCacheVersion`, `invalidateSPAConfigCache()`, `fetchSPAConfig(forceRefresh = false)` (preserving `hydrateRulesetDefaults`, `hydrateUnitMapDefaults`, `useDisplayConfigStore.getState().setAdminConfig(normalized.devTuning)`, `useGraphicsConfigStore.getState().setDevNetBounds(minDelayBound, maxDelayBound)`), `fetchSPALoadouts()`, `saveSPALoadout(req)`, `fetchSPARooms()`, `createSPARoom(mode)`, `closeSPARoom(roomId)`.
4. **`spa/spaAdminApi.ts`**: Move `SPAAdminConfigResponse`, `SPADevTuningPatchError`, `SPAAIBehaviorOption`, `SPA_AI_BEHAVIORS`, `formatSPAAIBehaviorLabel`, `adminFetchSPAConfig()` (`DEFAULT_ADMIN_DEV_TUNING` deep merge + `setAdminConfig`), `adminPatchSPADevTuning(patch)` (structured `field` error extraction + `invalidateSPAConfigCache()` + both store updates), and all ruleset/preset/resource/mode/unit CRUD functions. Every mutating admin endpoint must call `invalidateSPAConfigCache()` from `./spaCoreApi`.
5. **`spa/spaLoreApi.ts`**: Move Lore & AI Commander types (`AIDeployTempo`, `AIOpeningDoctrine`, `AISquadRotation`, `LorePlanet`, `LoreNation`, `LoreNavy`, `LoreNavalRank`, `AIDeployProfile`, `AIFlagshipNavStance`, `AIFlagshipNavConfig`, `SPAAICommander`, `LoreAISnapshot`), normalizers/archetypes (`defaultAIDeployProfile`, `normalizeAIDeployProfile`, `defaultAIFlagshipNavConfig`, `normalizeAIFlagshipNavConfig`, `AI_FLAGSHIP_NAV_ARCHETYPES`), cache (`loreAICache`, `loreAIInFlight`, `loreAICacheVersion`, `invalidateSPALoreAICache()`), `fetchSPALoreAI(includeDisabled = false, forceRefresh = false)` (preserving `hydrateFactionCrestMap(normalized.nations)`), and all admin lore/commander CRUD (`adminSaveSPAAICommander` uses `fetchWithTimeout`).
6. **`spa/spaCosmeticsApi.ts`**: Move `SPACosmeticItem`, `SPACosmeticLoadout`, `SPAMyCosmeticsResponse`, `export type { SPACosmeticKit }`, `SPACosmeticKitsResponse`, catalog cache & API (`invalidateSPACosmeticsCatalogCache`, `fetchSPACosmeticsCatalog`, `fetchMySPACosmetics` — both preserving `hydrateCosmeticWireTable(items)` — `equipSPACosmeticLoadout`, `grantSPACosmetic`), and kits cache & API (`invalidateSPACosmeticKitsCache`, `fetchSPACosmeticKits` with 30s TTL + `hydrateCosmeticKitTable(kits, version)`, and `createAdminSPACosmeticKit` / `updateAdminSPACosmeticKit` / `deleteAdminSPACosmeticKit` all calling `hydrateCosmeticKitTable` + `invalidateSPACosmeticKitsCache`).
7. **Barrel & Shim**: `src/services/spa/index.ts` re-exports all 6 modules; `src/services/spaService.ts` becomes `export * from './spa';`.

### Guardrails & Gate
- Strictly one-way DAG (`httpUtils` & `spaTypes` -> `spaCoreApi` -> `spaAdminApi`; `spaLoreApi` & `spaCosmeticsApi` depend only on `httpUtils`/`spaTypes`).
- **Gate**: Run `npx tsc --noEmit`.

---

## Phase 2: Decouple `DiagnosticsTelemetryPanel.tsx` into `diagnosticsTelemetry/`

### Target Structure
    src/components/system/
    ├── DiagnosticsTelemetryPanel.tsx              # Thin re-export shim (component + props type)
    └── diagnosticsTelemetry/
        ├── index.ts                               # Public barrel
        ├── DiagnosticsTelemetryPanel.tsx          # Thin orchestrator (action bar, tabs, tab routing)
        ├── formatters.ts                          # HealthTone, TONE_TEXT, TONE_BORDER, fmtMs, fmtBytes, fmtUptime, fmtClock, metricTone
        ├── healthTones.ts                         # Pure derived health calculator
        ├── reportExporter.ts                      # Pure JSON report builder for clipboard export
        ├── shared/
        │   ├── useDiagnosticsPolling.ts           # 500ms client loop, 2000ms backend poll, refs, pause & clear
        │   └── TelemetryActionBar.tsx             # Top TelemetryWell (host, poll ms, Pause, Poll, Clear, Copy JSON, Pop Out)
        └── tabs/
            ├── OverviewTab.tsx                    # 4 summary health cards + Top-5 Slowest API Calls preview
            ├── HttpWaterfallTab.tsx               # Per-Route Latency Breakdown + Recent Requests (newest 30)
            ├── ClientStreamTab.tsx                # Frontend Main Thread & Hover Paint + Arena Binary WebSocket Stream
            └── PiServerTab.tsx                    # Admin gate + Host/Go Runtime, PostgreSQL Pool, 60Hz Rooms, Server Go Handlers

### Relative Import Depths
- **1 level deeper (`diagnosticsTelemetry/*.ts(x)`)**: `src/config.ts` -> `../../../config`, `src/config/*` -> `../../../config/...`, `src/services/*` -> `../../../services/diagnosticsCollector`.
- **2 levels deeper (`diagnosticsTelemetry/shared/*`, `diagnosticsTelemetry/tabs/*`)**: `src/config.ts` -> `../../../../config`, `src/services/*` -> `../../../../services/diagnosticsCollector`, siblings -> `../formatters`, `../healthTones`, `../reportExporter`.
- Aliases (`@/components/ui/...`, `@/lib/utils`): unchanged.

### Implementation Spec
1. **`formatters.ts`**: Move `HealthTone`, `TONE_TEXT`, `TONE_BORDER`, `fmtMs`, `fmtBytes`, `fmtUptime`, `fmtClock`, `metricTone` verbatim.
2. **`healthTones.ts`**: Export pure `computeDiagnosticsHealth({ clientSnap, backendSnap, renderDelay, adminRestricted, backendError })` returning `{ uiTone, pingTone, wsTone, serverTone, activeDelayMs, headroomMs, piTemp }`. Preserve exact thresholds (FPS < 40, pointerToPaint p95 >= 35/20, frameMs p95 >= 26/20, longTaskMaxMs >= 100, backdrop avg >= 6, ping p95 80/180, arrivalGap +20/160, serverTickHz < 55, Pi temp >= 80/70, tickOverruns/droppedFrames > 0).
3. **`reportExporter.ts`**: Export `buildDiagnosticsReport({ rendererMode, lastDeviceInfo, backendSnap, adminRestricted, backendError, backendFetchMs })` reading latest `getClientDiagnosticsSnapshot()` + `useDisplayConfigStore.getState()` and running `resolveEffectiveDisplayConfig(...)` with exact canvas-to-viewport DPR fallback logic.
4. **`shared/useDiagnosticsPolling.ts`**: Subscribes to `useDiagnosticsModalStore` (`paused`, `setPaused`), owns polling state/refs (`clientSnap`, `backendSnap`, `backendFetchMs`, `backendError`, `adminRestricted`, `pollingNow`, `pollInFlightRef`, `mountedRef`), runs 500ms client + 2000ms backend loops when `!paused`, exposes `{ paused, setPaused, clientSnap, backendSnap, backendFetchMs, backendError, adminRestricted, pollingNow, runBackendPoll, handleClear }`.
5. **`shared/TelemetryActionBar.tsx`**: Renders top `TelemetryWell` (status dot, `getApiBaseUrl()` stripped of protocol, optional `poll {fmtMs(backendFetchMs)}` when `isAdmin`, Pause/Resume, Poll, Clear, Copy JSON, optional Pop Out `ChamferButton`s); owns `copied` + `copyTimerRef` (1800ms cleanup).
6. **`tabs/`**: Extract `OverviewTab.tsx`, `HttpWaterfallTab.tsx`, `ClientStreamTab.tsx`, and `PiServerTab.tsx` with exact props and tables.
7. **Orchestrator, Barrel & Shim**:
   - `diagnosticsTelemetry/DiagnosticsTelemetryPanel.tsx` exports `DiagnosticsTelemetryPanelProps` and `DiagnosticsTelemetryPanel`.
   - `diagnosticsTelemetry/index.ts` re-exports both.
   - `src/components/system/DiagnosticsTelemetryPanel.tsx` becomes `export { DiagnosticsTelemetryPanel, type DiagnosticsTelemetryPanelProps } from './diagnosticsTelemetry';` (keeps `DiagnosticsTelemetryModal.tsx` and Phase 3's `TelemetryCard.tsx` working without path changes).

### Gate
- Run `npx tsc --noEmit`.

---

## Phase 3: Decouple `DeveloperSettingsDashboard.tsx` into `developerSettings/`

### Target Structure
    src/components/system/
    ├── DeveloperSettingsDashboard.tsx            # Thin re-export shim
    └── developerSettings/
        ├── index.ts                              # Public barrel
        ├── DeveloperSettingsDashboard.tsx        # Thin orchestrator (shell, grid, reset modal)
        ├── constants.ts                          # Preset orders, FPS cap options, UnitSpriteSpec arrays
        ├── searchUtils.ts                        # matchesSearch() + per-card visibility helpers
        ├── shared/
        │   ├── useEffectiveDisplay.ts            # Wraps useDisplayConfigStore + resolveEffectiveDisplayConfig
        │   ├── SettingsFilterBar.tsx             # Quick-filter input, "X / 6 SECTIONS" badge, CLEAR button
        │   ├── ToggleSwitchRow.tsx               # Extracted TelemetryWell + Label + Switch row
        │   └── WipBadge.tsx                      # Extracted WIP chamfer badge
        └── cards/
            ├── TelemetryCard.tsx                 # dev.telemetry_card (full-width)
            ├── DisplayProfileSection.tsx         # spa_client_display_v1 presets, sliders, FPS cap, admin reset
            ├── GraphicsEngineCard.tsx            # dev.graphics_card
            ├── ServerUplinkCard.tsx              # dev.uplink_card
            ├── NetworkInterpolationCard.tsx      # dev.network_card
            ├── DebugOverlaysCard.tsx             # dev.debug_card
            └── SimulationParticlesCard.tsx       # dev.sim_card

### Relative Import Depths
- **1 level deeper (`developerSettings/*.ts(x)`)**: `src/config/*` -> `../../../config/...`, `src/services/*` -> `../../../services/...`, `src/components/common/*` -> `../../common/...`, `src/components/admin/*` -> `../../admin/...`, `src/components/system/*` -> `../AdminDevTuningCard`.
- **2 levels deeper (`developerSettings/shared/*`, `developerSettings/cards/*`)**: `src/config/*` -> `../../../../config/...`, `src/renderer/*` -> `../../../../renderer/...`, `src/services/*` -> `../../../../services/...`, `src/components/admin/*` -> `../../../admin/...`, `src/components/system/*` -> `../../DiagnosticsTelemetryPanel`, `../../ServerEndpointPicker`.

### Implementation Spec
1. **`constants.ts`**: Move `VIDEO_PRESET_ORDER`, `PLAYER_DISPLAY_PRESET_ORDER`, `PLAYER_FPS_CAP_OPTIONS = [0, 30, 45, 60, 120] as const`, `SEAT_PALETTE_ORDER`, `GRAPHICS_UNITS` (`ion_interceptor`), `SIM_UNITS` (`vortex_minelayer`).
2. **`searchUtils.ts`**: Export `matchesSearch`, per-card visibility helpers (`getTelemetryVisibility`, `getGraphicsVisibility`, `getUplinkVisibility`, `getNetworkVisibility`, `getDebugVisibility`, `getSimVisibility`) with exact original keywords, plus `getRightStackVisible(q)` and `countVisibleSections(q)`.
3. **`shared/`**:
   - `useEffectiveDisplay.ts`: Subscribes to `useDisplayConfigStore`, memoizes `resolveEffectiveDisplayConfig(...)`.
   - `WipBadge.tsx`, `ToggleSwitchRow.tsx`: Move verbatim.
   - `SettingsFilterBar.tsx`: Quick Filter Bar (`filterQuery`, `onFilterChange`, `visibleCardCount`, `totalCardCount = 6`).
4. **`cards/`**: Each card takes `normalizedFilter: string` (plus `isAdmin?: boolean` for `TelemetryCard`), returns `null` when hidden, and subscribes directly to its own Zustand slices:
   - `TelemetryCard.tsx` (`uiId="dev.telemetry_card"`, `lg:col-span-2`): Uses `useDiagnosticsModalStore`, renders `DiagnosticsTelemetryPanel` (`../../DiagnosticsTelemetryPanel`) or docked-back `TelemetryWell`.
   - `DisplayProfileSection.tsx`: Rendered inside `GraphicsEngineCard` when `showAllGraphics || gDpr`. Preserves "Reset to Admin Default" dual-sync (`resetDisplayToAdminDefault()`, `setSetting('renderDelay', adminDevConfig?.netcode.renderDelayMs ?? 120)`, `setSetting('adaptiveRenderDelay', adminDevConfig?.netcode.adaptiveRenderDelay ?? true)`).
   - `GraphicsEngineCard.tsx` (`uiId="dev.graphics_card"`): Uses `probeWebGL2Support()`, dual-writes `autoResolutionScale` to both stores, renders presets, palette, `<DisplayProfileSection/>`, shaders/FX, VFX opacity sliders, starfield backdrop, and match dialogue/comms HUD.
   - `ServerUplinkCard.tsx` (`uiId="dev.uplink_card"`): Wraps `ServerEndpointPicker` (`../../ServerEndpointPicker`) with `__ENABLE_ADMIN_TOOLS__` description toggle.
   - `NetworkInterpolationCard.tsx` (`uiId="dev.network_card"`): Dual-writes adaptive render delay & clamped render delay (`minRenderDelayMs`–`maxRenderDelayMs`) to both stores + WIP latency slider.
   - `DebugOverlaysCard.tsx` (`uiId="dev.debug_card"`): `debugCollisions`, `debugRadarRanges`.
   - `SimulationParticlesCard.tsx` (`uiId="dev.sim_card"`): Dual-writes particle density (`particleDensity` / `particleDensityMultiplier`) + WIP AI tick skip slider.
5. **Orchestrator, Barrel & Shim**:
   - `developerSettings/DeveloperSettingsDashboard.tsx`: Preserves `DeveloperSettingsProps`, `useSubmodeTag('Developer Tuning')`, `filterQuery`, `confirmResetOpen`, `dev.grid`, `dev.right_stack`, `dev.admin_tuning_card`, and `AdminConfirmDialog`.
   - `developerSettings/index.ts` exports `DeveloperSettingsDashboard`.
   - `src/components/system/DeveloperSettingsDashboard.tsx` becomes `export { DeveloperSettingsDashboard } from './developerSettings';`.

### Gate
- Run `npx tsc --noEmit`.

---

## Phase 4: Decouple `MapComposerCanvas.tsx` into `composer/canvas/`

### Target Structure
    src/components/mapBuilder/composer/
    ├── MapComposerCanvas.tsx           # Thin re-export shim (component + MapComposerCanvasProps)
    └── canvas/
        ├── MapComposerCanvas.tsx       # Thin orchestrator (state, ResizeObserver, RAF loop, canvas + overlays)
        ├── canvasGeometry.ts           # MIN_ZOOM, MAX_ZOOM, SNAP_STEPS, resolvePlacementPositions, computeCanvasTransform, hit-testing
        ├── renderComposerCanvas.ts     # Pure 2D draw function
        ├── useComposerHotkeys.ts       # react-hotkeys-hook bindings + spaceDown blur/disabled cleanup
        ├── useCanvasInteractions.ts    # Pointer & wheel state machine (pan, drag, orbital drag, scale handle, Shift+Wheel, zoom)
        └── MapComposerToolbar.tsx      # Top canvas toolbar + EmptyCanvasOverlay + CanvasHintBar

### Relative Import Depths (`composer/canvas/*.ts(x)`, 1 level deeper)
- `src/config/*` -> `../../../../config/arenaSeats`
- `src/renderer/*` -> `../../../../renderer/commandBasePresets`
- `src/services/*` -> `../../../../services/envService`, `../../../../services/mapService`, `../../../../services/spaService`
- `src/utils/*` -> `../../../../utils/envRenderer`
- `src/components/mapBuilder/shared/*` -> `../../shared/editorHotkeys`
- `src/components/mapBuilder/composer/*` -> `../composerTypes`

### Implementation Spec
1. **`canvas/canvasGeometry.ts`**: Export `MIN_ZOOM = 0.5`, `MAX_ZOOM = 6.0`, `SNAP_STEPS = [0, 50, 100] as const`, `resolvePlacementPositions`, `computeCanvasTransform` (`pad = 32`, min `safeW/H = 400`), `getPlacementBaseRadius`, `getPlacementRadius`, `hitTestScaleHandle`, `hitTestPlacement`.
2. **`canvas/renderComposerCanvas.ts`**: Export pure `renderComposerCanvas(ctx, params)` preserving exact 8-step draw order (DPR resize + `#03060c` clear -> empty 48px grid OR `#070d1a` arena + dynamic 1000px/200px grid + crosshair + border -> fallback 4-corner anchors when `mapType === 'arena'` and no `command_base` -> `soft` then `solid` env layers -> `command_base` offload rings + preset + `S{n} · NAME` -> orbital guide rings, halos, scale handle, `#N` labels -> place-mode cursor ghost).
3. **`canvas/useComposerHotkeys.ts`**: Owns `spaceDown` + cleanup effects; preserves `ignoreEventWhen: (e) => isInteractiveControlTarget(e.target)` and `enableOnFormTags: true` on `space` keyup.
4. **`canvas/useCanvasInteractions.ts`**: Owns pointer/wheel refs & hover/cursorWorld state, non-passive `wheel` listener (`Shift+Wheel` scale `0.08` clamped `0.2–4.0`; normal wheel zoom `1.15 / 0.87`), single undo snapshot per drag via `dragSnapshottedRef` (`onCommitHistorySnapshot()` before first `onReplacePlacement()`).
5. **`canvas/MapComposerToolbar.tsx`**: Extract `MapComposerToolbar`, `EmptyCanvasOverlay`, `CanvasHintBar`.
6. **Orchestrator & Shim**: `canvas/MapComposerCanvas.tsx` runs `ResizeObserver`, `viewResetKey` reset, hooks, and RAF loop. `composer/MapComposerCanvas.tsx` becomes `export { MapComposerCanvas, type MapComposerCanvasProps } from './canvas/MapComposerCanvas';`.

### Gate
- Run `npx tsc --noEmit`.

---

## Phase 5: Decouple `BlueprintCanvas.tsx` into `blueprints/canvas/` + `OrbitingMoonsWindow.tsx`

### Target Structure
    src/components/mapBuilder/blueprints/
    ├── BlueprintCanvas.tsx             # Thin re-export shim (component + BlueprintCanvasProps)
    ├── OrbitingMoonsWindow.tsx         # Promoted FloatingWindow alongside ComponentsModal & MapObjectPropertiesModal
    └── canvas/
        ├── BlueprintCanvas.tsx         # Thin orchestrator (state, ResizeObserver, RAF loop, canvas + overlays)
        ├── blueprintGeometry.ts        # Constants, RayPoint, drawPolygonRock, traceTestShot, screenToLocal, hit-testing
        ├── renderBlueprintCanvas.ts    # Pure 2D draw function (9-step draw order)
        ├── useBlueprintHotkeys.ts      # react-hotkeys-hook bindings + spaceDown cleanup
        ├── useBlueprintInteractions.ts # Pointer & wheel state machine (pan, test ray, drag, resize, Shift+Wheel, zoom)
        └── BlueprintToolbar.tsx        # Top studio toolbar + BlueprintHintBar

### Relative Import Depths
- **Same depth (`blueprints/OrbitingMoonsWindow.tsx`)**: `src/services/*` -> `../../../services/envService`, `src/components/common/*` -> `../../common/FloatingWindow`, `src/components/mapBuilder/shared/*` -> `../shared/BufferedNumberInput`.
- **1 level deeper (`blueprints/canvas/*.ts(x)`)**: `src/services/*` -> `../../../../services/spaService`, `../../../../services/envService`, `src/components/mapBuilder/shared/*` -> `../../shared/editorHotkeys`, `src/components/mapBuilder/blueprints/*` -> `../componentMeta`, `../OrbitingMoonsWindow`.

### Implementation Spec
1. **`blueprints/OrbitingMoonsWindow.tsx`**: Extract `"Orbiting Moons"` `FloatingWindow` (`defaultAnchor="bottom-left"`, `defaultOffset={{ x: 16, y: 52 }}`, `widthClass="w-80"`, `maxHeightClass="max-h-[calc(100%-64px)]"`, Attach Moon defaults `orbit_radius: Math.max(160, boundingRadius + 40)`, `orbit_speed: 0.004`, `start_angle: 0`, `scale: 0.85`, `TacticalSelect`, detach button, `BufferedNumberInput` constraints: `Orbit R` min 60/fallback 180, `Speed` allowNegative/fallback 0, `Scale` min 0.2/fallback 1).
2. **`canvas/blueprintGeometry.ts`**: Export `SOLID_COLLIDER_KINDS`, `SNAP_STEPS = [0, 10, 25] as const`, `TIER_COLORS`, `MAX_OFFSET = 2400`, `MIN_ZOOM = 0.2`, `MAX_ZOOM = 2.5`, `RayPoint`, `drawPolygonRock`, `traceTestShot` (exact 180-step raycast with `rift_field`/`repulsion_radius` refraction + `SOLID_COLLIDER_KINDS` blocking), `screenToLocal`, `hitTestComponent` (`hitPad = Math.max(4, 14 / zoom)`), `hitTestResizeHandle` (`tol = Math.max(8, 12 / zoom)`).
3. **`canvas/renderBlueprintCanvas.ts`**: Pure 2D draw function preserving exact 9-step order (DPR resize + `#060a12` clear -> 50px/100px grid + cyan origin axes -> Ship Scale Reference Ghosts `1W Viper` / `3W Cruiser` / `5W Flagship` -> rigid object frame gravity/repulsion envelopes + `boundingRadius` ring -> components largest-radius-first + polygon rock + `is_node` + selection halo/resize dot + `#N KIND` -> place-mode cursor ghost -> `1W/2W` corridor gap overlay `gap > 0 && gap < 140`, green `>= 48` -> orbiting moons preview -> live `traceTestShot` raycaster outside rotated frame).
4. **`canvas/useBlueprintHotkeys.ts`**: Owns `spaceDown` + cleanup; preserves `escape` precedence (`testShotMode` -> `place` -> clear selection), `isInteractiveControlTarget`, and `enableOnFormTags: true` on `space` keyup.
5. **`canvas/useBlueprintInteractions.ts`**: Owns pointer/wheel refs & hover/cursorWorld state, non-passive `wheel` listener (`Shift+Wheel` radius `±4` clamped `12–320`; normal wheel zoom `1.1 / 0.9` clamped `MIN_ZOOM`–`MAX_ZOOM`), single-snapshot-per-drag via `dragSnapshottedRef`, right-click delete with `selectedIndex` adjustment, `testShotMode` ray dragging, `place` mode via `createComponentByKind`.
6. **`canvas/BlueprintToolbar.tsx`**: Extract `BlueprintToolbar` and `BlueprintHintBar`.
7. **Orchestrator & Shim**: `canvas/BlueprintCanvas.tsx` imports `OrbitingMoonsWindow` from `../OrbitingMoonsWindow`; `blueprints/BlueprintCanvas.tsx` becomes `export { BlueprintCanvas, type BlueprintCanvasProps } from './canvas/BlueprintCanvas';`.

### Gate
- Run `npx tsc --noEmit`.

---

## Phase 6: Decouple `FleetDockCard.tsx` into `src/components/common/fleetDock/`

### Target Structure
    src/components/common/
    ├── FleetDockCard.tsx                  # Thin re-export shim: export * from './fleetDock';
    └── fleetDock/
        ├── index.ts                       # Public barrel re-exporting component, helpers, constants & types
        ├── FleetDockCard.tsx              # Thin orchestrator (Battalion I/II toggle, DnD state, squad mutations, picker target)
        ├── fleetDockTypes.ts              # All exported interfaces & internal helper types
        ├── fleetDockUtils.ts              # Constants, conflict/DPS/squad builders, formation/doctrine resolvers, color/style helpers
        ├── UnitTelemetryTooltipBody.tsx   # Exported ship telemetry tooltip body
        ├── PilotBayCard.tsx               # SkinnedBayUnitImg + 2:3 Piloted / Drone / Empty bay card
        ├── SquadEmergencePanel.tsx        # Right-hand 220px emergence panel (Chain LED, Formation/Doctrine, EHP/DPS, 3x2 chips)
        ├── SquadDockRow.tsx               # Single squad row (loading skeleton, header strip, 5-bay grid + SquadEmergencePanel)
        └── RapidDockPickerModal.tsx       # Rapid Dock / Replace Unit <Dialog> (UnitCcgCard grid)

### Relative Import Depths (`src/components/common/fleetDock/*.ts(x)`, 1 level deeper)
- `src/utils/*` -> `../../../utils/groupingColors`, `../../../utils/mediaUrl`, `../../../utils/unitFormatting`, `../../../utils/pilotFleetValidation`
- `src/services/*` -> `../../../services/envService`, `../../../services/pilotAdminService`, `../../../services/pilotFleetService`, `../../../services/spaService`
- `src/renderer/*` -> `../../../renderer/webgl2/shipThumbnailBaker`
- `src/components/campaign/*` -> `../../campaign/factionStyles`
- `src/components/common/*` -> `../PilotCcgCard`, `../RankSymbolIcon`, `../UnitCcgCard`
- Aliases (`@/lib/utils`, `@/components/ui/...`): unchanged.

### Implementation Spec
1. **`fleetDockTypes.ts`**: Export public types (`TacticalOption<T extends string>`, `ActiveMapManifest`, `SquadConflictEvaluation`, `LoadoutConflictSummary`, `FleetDockFieldBinding`, `FleetDockSquadBindings`, `FleetDockStatusToast`, `FleetDockPilotContext`, `FleetDockCardProps`) and internal types (`PickerTarget`, `PilotLookups`, `UnitStatMax`, `SquadDragState`, `SquadDragSlot`).
2. **`fleetDockUtils.ts`**:
   - Exported: `FORMATION_SLOTS`, `FORMATION_OPTIONS`, `DOCTRINE_OPTIONS`, `formatEnvObjectTypeLabel`, `doctrineUsesTargetRef`, `evaluateSquadConflicts`, `computeUnitDps`, `buildSquadsMap`.
   - Package-internal: `FORMATION_DOT_COORDS`, `BLUEPRINT_GRID_STYLE`, `HANGAR_SCRIM_STYLE`, `BAY_CARD_CLIP`, `BAY_GRID_CLASS`, `BAY_FACTION_FALLBACK`, `formatSnakeLabel`, `resolveFormationOption`, `resolveDoctrineOption`, `parseBayHexRgb`, `bayHexToRgba`, `darkenBayHex`.
3. **`UnitTelemetryTooltipBody.tsx`**: Export `UnitTelemetryTooltipBody` verbatim.
4. **`PilotBayCard.tsx`**: Move `SkinnedBayUnitImg` and `PilotBayCard` (`React.memo` + `displayName`) verbatim. Preserve all 3 bay states (Piloted 2:3 Card + Floating Ship Sprite Sticker, Holo-Blueprint Drone/Unassigned Bay, Empty Hangar Bay Slot `01`–`05`), 3-segment micro-telemetry footer bar, and `data-layout-region="pilot_bay_card"`.
5. **`SquadEmergencePanel.tsx`**: Extract right-hand 220px panel (`data-ui-id="fleet.emergence_panel"`): empty `"No hulls docked"` state or all 4 sections (Chain-of-Command 5-pip LED, Emergent Formation SVG + Doctrine dot, EHP & DPS progress bars, 3x2 Telemetry Chips `AFF`, `AUR`, `CHN`, `SKL`, `DRN`, `AUX`).
6. **`SquadDockRow.tsx`**: Extract per-squad card (loading skeleton when `!pilotDock || !pilotLookups` + full canonical CCG Sync-Pair card with `data-config-field`, 5-slot `PilotBayCard` grid, `<SquadEmergencePanel/>`, `footerExtras`, and DnD wiring).
7. **`RapidDockPickerModal.tsx`**: Extract Rapid Dock / Replace Unit `<Dialog>` (`TacticalFrame` bulkhead/lg/cyan, `UnitCcgCard` grid).
8. **Orchestrator, Barrel & Shim**:
   - `fleetDock/FleetDockCard.tsx`: Keep `React.memo`, `displayName = 'FleetDockCard'`, `uiId="fleet.dock_card"`, `data-layout-region="fleet_dock"`, `data-ui-id="fleet.squad_list"`, and untouched `handleDropSwapSlot` / `handleUndockSquadUnit` (preserving `pilotIds` + `leaderSlot` sync on in-bounds swap and drop-past-end append).
   - `fleetDock/index.ts`: Re-export `FleetDockCard`, `UnitTelemetryTooltipBody`, all exported constants/functions from `./fleetDockUtils`, and all exported types from `./fleetDockTypes`.
   - `src/components/common/FleetDockCard.tsx`: Replace body with `export * from './fleetDock';`.

### Gate
- Run `npx tsc --noEmit`.

---

## Phase 7: Decouple `PilotKitLibraryWorkspace.tsx` into `pilotLibrary/`

### Target Structure
    src/components/barracks/
    ├── PilotKitLibraryWorkspace.tsx          # Thin re-export shim (component + props type)
    └── pilotLibrary/
        ├── index.ts                          # Public barrel
        ├── PilotKitLibraryWorkspace.tsx      # Thin orchestrator (selectedPilot, lookup maps, layout grid, deck tab & banner)
        ├── pilotLibraryUtils.ts              # Constants + hex/label/preset helpers
        ├── PilotThumbnailTile.tsx            # SkinnedStickerImg + compact 2:3 PilotThumbnailTile
        ├── PilotRosterRail.tsx               # Left column (barracks.roster_rail): filters + 3-col grid
        ├── PilotShowcaseRow.tsx              # Top-right row (barracks.top_row): Ship Bay + Pilot Card (CCG/ART)
        └── tabs/
            ├── PilotBrainTab.tsx             # Identity strip, Aux banner, 3-col Doctrines / Skills / Passives
            ├── PilotCosmeticTab.tsx          # Kit summary, 8-color palette strip, 8-card Shader/FX/Card preset grid
            └── PilotEvolutionTab.tsx         # Linear chain, Permanent Evolution, Dismantle, Requisition Packs + handlers

### Relative Import Depths
- **1 level deeper (`pilotLibrary/*.ts(x)`)**: `src/config/*` -> `../../../config/storeCartStore`, `src/renderer/*` -> `../../../renderer/...`, `src/services/*` -> `../../../services/...`, `src/utils/*` -> `../../../utils/...`, `src/components/campaign/*` -> `../../campaign/factionStyles`, `src/components/common/*` -> `../../common/...`, `UnitWebGLInspect` -> `../../UnitWebGLInspect`, `PilotCollectorCard` -> `../PilotCollectorCard`.
- **2 levels deeper (`pilotLibrary/tabs/*.tsx`)**: `src/config/*` -> `../../../../config/storeCartStore`, `src/renderer/*` -> `../../../../renderer/webgl2/cosmeticKitLut`, `src/services/*` -> `../../../../services/...`, `src/utils/*` -> `../../../../utils/...`, `src/components/admin/*` -> `../../../admin/pilotCosmeticKitStudioPresets`, `src/components/common/*` -> `../../../common/RankSymbolIcon`, sibling -> `../pilotLibraryUtils`.

### Implementation Spec
1. **`pilotLibraryUtils.ts`**: Move `CardViewMode`, `TelemetryDeckTab`, `UnitStatMax`, `LibraryBanner`, `BAY_CARD_CLIP`, `FACTION_COLOR_FALLBACK`, `RARITY_BADGE_STYLE`, `parseHexRgb`, `hexToRgba`, `darkenHex`, `formatSnakeLabel`, `findPresetLabel` verbatim.
2. **`PilotThumbnailTile.tsx`**: Move `SkinnedStickerImg` and `PilotThumbnailTile` (`React.memo` + `displayName`) verbatim; preserve `data-layout-region="pilot_bay_card"` and `--spa-layout-pilot-bay-sticker`.
3. **`PilotRosterRail.tsx`** (`uiId="barracks.roster_rail"`): Owns `search`, `rankFilter`, `factionFilter`, `ownedOnly`, `brokenCrests` locally so filter edits do not re-render `UnitWebGLInspect`.
4. **`PilotShowcaseRow.tsx`** (`data-ui-id="barracks.top_row"`, `height: 'var(--spa-layout-barracks-top-h, 52%)'`): Owns `previewUnitClass` (auto-sync to `preferredUnitClass`), `cardMode` (`ccg` / `collector`), `shieldImpactSeq`, `explosionSeq`; renders `barracks.ship_bay` (`UnitWebGLInspect`) and `barracks.pilot_card` (`PilotCcgCard` / `PilotCollectorCard`).
5. **`tabs/PilotBrainTab.tsx`**: Identity strip, conditional `commandShipAuxCap > 0` banner, 3-column Doctrines / Active Skills / Passives & Perks.
6. **`tabs/PilotCosmeticTab.tsx`**: Kit summary header, 8-color swatch strip, 8-card Shader/FX/Card preset grid, or Standard Faction Hull Livery fallback when `!activeKit`.
7. **`tabs/PilotEvolutionTab.tsx`**: Owns `dismantleQty` (reset to `1` on `selectedPilot.pilotId` change), `busy`, `lastPulledIds`, `linearChain` (with cycle guards), `minCopiesToEvolve = isSlotted ? outgoingEdge.dupeCost + 1 : outgoingEdge.dupeCost`, `grand_admiral` exclusion, `syncInventoryAndStore` (preserving `useStoreCartStore.getState().setUnopenedPacksCount(packsTotal)`), `handleOpenPack`, `handleEvolve`, `handleDismantle`.
8. **Orchestrator, Barrel & Shim**: Preserve all `barracks.*` UI IDs, `data-layout-region="barracks_workspace"`, and `--spa-layout-barracks-*` CSS variables. `src/components/barracks/PilotKitLibraryWorkspace.tsx` becomes `export { PilotKitLibraryWorkspace, type PilotKitLibraryWorkspaceProps } from './pilotLibrary';`.

### Gate
- Run `npx tsc --noEmit`.

---

## Phase 8: Decouple `CampaignModeView.tsx` into Flat Stage Modules

### Target Structure (Same Depth: `src/components/campaign/`)
    src/components/campaign/
    ├── CampaignModeView.tsx          # Thin 6-stage orchestrator (runtime load, stage router, lobby shell)
    ├── CampaignMissionList.tsx       # Stage 1 (Missions tab): mission cards, unlock badges, reward tooltips
    ├── CampaignFleetDocker.tsx       # Stage 1 (Fleet Docker tab): 5-slot bar, FleetDockCard, PilotEnlistmentModal
    ├── CampaignLiveMatch.tsx         # Stage 4: socket, flagship/deploy controls, audio/victory poll, HUD + modals
    └── ...                           # Existing CuratedLoadoutOverlay, FullStageCutsceneOverlay, MissionUnlockCard, CommsHudOverlay, factionStyles

### Relative Import Depths (Unchanged)
- `src/audio/*`, `src/config/*`, `src/hooks/*`, `src/parsers/*`, `src/services/*`, `src/utils/*` -> `../../...`
- `src/components/common/*`, `src/components/admin/*`, `src/components/spacePiratesArena/*` -> `../...`
- Siblings -> `./...`

### Implementation Spec
1. **`CampaignMissionList.tsx`**: Extract `lobbyTab === 'missions'`. Preserve unlock gating (`isAdmin || m.missionOrder === 1 || !prevMission || completedMissionIds.has(prevMission.id)`), `OP-0{n}` badge, `UnitSpriteShowcase`, and `ChamferButton`. Replace inline reward unit telemetry markup with `<UnitTelemetryTooltipBody unit="{unitCfg}"/>` imported from `../common/FleetDockCard` (keep fallback chip when `!unitCfg`).
2. **`CampaignFleetDocker.tsx`**: Extract `lobbyTab === 'docker'` (`data-ui-id="campaign.docker_workspace"`). Owns `dockerSquads`, `dockerName`, `dockerSaving`, `dockerToast`, `pilotCatalog`, `pilotInventory`, `enlistTarget`, cosmetics/pilot fetch effect, `validateFleetPilots`, and `handleSaveCampaignLoadout` (notifies parent via `onLoadoutSaved(res.loadout)`). Renders `TacticalFrame` (`uiId="campaign.loadout_bar"`), 5-slot selector, `<FleetDockCard/>`, `<PilotEnlistmentModal/>`.
3. **`CampaignLiveMatch.tsx`**: Extract `stage === 'live-match'` and all live combat hooks/refs/effects (`useSpacePiratesArenaSocket`, `useMatchTelemetryStream`, auto-join Seat 0 / `setReady(true)` / `startMatch()`, 40ms trailing throttle + 50ms keepalive for `sendFlagshipInput`, `handleDeploySquadWithAudio`, `handleRightClickDeploy` with `deployCooldownTicks` guard, BGM start/stop with priority `battleMusicTrack -> hud.bgmTrack -> config.ruleset.bgmTrack -> BGM_TRACK_DEFAULT`, `MatchPhase.Finished` 8-attempt/250ms `fetchCampaignRoomResult` victory polling + `leaveSeat()` + `onVictory`).
   - **Critical Cleanup**: On unmount, clear `victoryPollTimerRef`, `flagshipTrailingTimerRef`, `deployPulseTimerRef`, call `stopOwnedCampaignBgm()`, and call `narrativeAudio.stop()`.
   - Preserve UI IDs: `campaign.countdown_plate`, `campaign.disconnect_modal`, `campaign.defeat_modal`.
4. **`CampaignModeView.tsx`**: Keep exports identical (`CampaignModeViewProps`, `CampaignModeView`). Owns top-level runtime/config/map/lore fetches, 6-stage routing, `useHideGlobalNav(stage === 'live-match')`, `initialTestMissionId` auto-jump via `testLaunchConsumedRef`, `handleLoadoutSaved`, and `handleLiveMatchVictory`.

### Gate
- Run `npx tsc --noEmit`.

---

## Phase 9: Decouple `E2EECommsView.tsx` into Flat Comms Modules

### Target Structure (Same Depth: `src/components/comms/`)
    src/components/comms/
    ├── E2EECommsView.tsx             # Thin 3-pane orchestrator (social/inbox load, target routing, Pane 1–3)
    ├── useE2EEVault.ts               # Vault status, localKeysRef, initVault, create/rotate/unlock, decryptEnvelope
    ├── CommsVaultDialogs.tsx         # CommsVaultCard (inline + modal), CommsVaultModal, CommsSafetyNumberDialog
    ├── CommsThreadHeader.tsx         # 56px header, Standard/E2EE switch, Arena Lobby Invite popover, Pop Out & Inspector toggles
    ├── CommsE2EEThread.tsx           # E2EE counterpart to CommsChannelThread (history, backfill, WS frames, send/edit/retry)
    └── ...                           # Existing CommsInboxRail, CommsChannelThread, CommsContextInspector, etc.

### Relative Import Depths (Unchanged)
- `src/config.ts` -> `../../config`, `src/config/*` -> `../../config/shellStore`
- `src/services/*` -> `../../services/...`, `src/stores/*` -> `../../stores/useCommsUiStore`
- `src/components/common/*` -> `../common/MenuSpaceBackdrop`, siblings -> `./...`

### Implementation Spec
1. **`useE2EEVault.ts`**: Export `VaultStatus`, `DecryptedChatMessage`, and `useE2EEVault(playerId, serverScope)`. Owns vault status/keys/PIN form state, `initVault()`, multi-epoch `decryptEnvelope`, `handleCreateOrRotateKey`, `handleUnlockBackup`, and `resetToSetup()`.
2. **`CommsVaultDialogs.tsx`**: Extract `CommsVaultCard` (`accent="emerald"`, supports `inModal`), `CommsVaultModal`, and `CommsSafetyNumberDialog` (12 verification blocks in 3-column monospace grid).
3. **`CommsThreadHeader.tsx`**: Extract unified 56px (`h-14`) Pane 2 header; owns Arena Lobby Invite popover state (`fetchSPARooms()` on open), Standard/E2EE DM switch, Pop Out button when `drawerMode`, and Context Inspector toggle.
4. **`CommsE2EEThread.tsx`**: When `vault.vaultStatus !== 'ready'`, renders centered inline `<CommsVaultCard inModal="{false}"/>` + Standard TLS fallback button. When unlocked, owns thread state/refs, `loadE2EEThread`, reconnect gap backfill (`reconnectNonce` -> `afterId`), active-thread `subscribeCommsWsEvents`, optimistic send/retry, edit, delete, and reactions.
5. **`E2EECommsView.tsx`**: Keep exports identical (`E2EECommsViewProps`, `E2EECommsView`). Owns `useSubmodeTag('Fleet Comms', !drawerMode)`, `connectRealtime(player.id)`, `useE2EEVault`, workspace-level social/inbox state, E2EE inbox preview decryption effect, and workspace-level `subscribeCommsWsEvents`.

### Hard Invariants
- **#1 Stability**: Keep `activeTargetRef`, `peerKeysCacheRef`, `loadInboxRef`, and `loadSocialStateRef` so WS listeners do not tear down on state changes.
- **#2 Monotonic Read Receipts**: Only call `markConversationRead` when `latestId > (page.myLastReadId ?? 0)`, and only refresh own inbox on `channel.read` when `Number(frame.readerId) === player.id`.
- **#3 AAD Edit Integrity**: `handleEditE2EEMessage` MUST pass `clientMsgId: msg.clientMsgId` to `encryptDirectMessage`.
- **#4 Background Inbox Updates**: Keep `message.new` / `message.edited` / `message.deleted` inbox refresh in `E2EECommsView.tsx` (because `CommsE2EEThread` unmounts while viewing Standard DMs, Parties, or Groups).

### Gate
- Run `npx tsc --noEmit`.

---

## Final End-to-End Verification
1. **Typecheck**: `npx tsc --noEmit` -> 0 errors across the entire frontend.
2. **Production Bundle**: `npm run build` -> clean Vite bundle with zero circular-dependency warnings.
3. **Consolidated Smoke Test**:
   - **Services (`spa/`)**: Load Main Menu -> Arena Lobby -> Barracks -> Admin Dashboard; verify stores and GPU lookup tables hydrate cleanly.
   - **System (`diagnosticsTelemetry/` + `developerSettings/`)**: Test quick filter (`"bloom"`, `"uplink"`, `"radar"`, `"particles"`, miss), `X / 6 SECTIONS`, Reset Defaults modal, embedded & popped-out Diagnostics modal (`Pause`, `Poll`, `Clear`, `Copy JSON`, all 4 tabs).
   - **Map Builder (`composer/canvas/` + `blueprints/canvas/`)**: Test Space+drag pan, wheel zoom, drag/orbital drag, scale/resize handles + `Shift+Scroll` (single undo snapshot per drag), Place mode + snap grid, Orbiting Moons attach/edit/detach + Preview, and Blueprint `Test Shot` raycaster.
   - **Fleet Dock (`fleetDock/`)**: Toggle Battalion `I` / `II`, open Rapid Docker (fill to 5/5 auto-close + replace slot), drag-and-drop reorder bays (including drop past last filled slot) verifying `pilotIds` + leader crown follow, and inspect piloted/drone/sticker/6-chip emergence tooltips across Arena Lobby, Barracks, Admin AI Studio, and Campaign Curated Loadout.
   - **Barracks (`pilotLibrary/`)**: Test roster filters, Ship Bay `Shield Ripple` & `Test Death FX`, `CCG`/`ART` toggle, all 3 tabs, evolution/dismantle/pack badge sync.
   - **Campaign (`campaign/`)**: Test Missions & Fleet Docker tabs, save a loadout slot, run pre-cutscene -> curated loadout -> live WebGL match -> victory polling -> post-cutscene -> unlock card.
   - **Comms (`comms/`)**: Test standalone + `FleetCommsModal` drawer, Standard/E2EE DM switching, vault setup/unlock, Safety Number dialog, send/edit/delete/react/reply, Lobby Invite popover, and background unread badge updates.
