# REPO_MAP.md — Space Pirates Arena Directory Index

> On-demand path reference for CLI agents. Do **not** run recursive `ls -R` or `find` sweeps when the target path is listed here.
> Never hand-edit `backend/internal/generated/` or `src/generated/` (regenerated from `schemas/*.fbs`).

---

## Root Docs
- `PERK_AND_SKILL_CREATOR_SPEC.md` — Authoritative Skill & Perk Creator schema, 19 triggers, scopes, echelon rules, and all 63 live unit stat modifier variables.
- `MENU_CARD_FRAME_HANDOFF.md` — 9-slice metal bezel frame geometry, CSS `border-image` math, and `TacticalFrame` implementation handoff for menu layout cards.

---

## Backend (`backend/`)

- **Entry & Docs:** `cmd/server/main.go`, `backendArchitecture.md`, `dbArchitecture.md`, `unit_templates.md`
- **Migrations:** `migrations/001_*.sql` → `061_remove_damage_disable_mechanics.sql` (next migration: `062_...`)
- **HTTP & WS Handlers (`internal/api/`):**
  - Core / Auth / Diagnostics: `auth_handlers.go`, `spa_handlers.go`, `diagnostics_handlers.go`, `http_opt.go`, `rate_limit.go`
  - Comms & E2EE: `e2ee_handlers.go`, `e2ee_hub.go`, `comms_social_handlers.go`
  - Pilots, Lore & Campaign: `pilot_admin_handlers.go`, `pilot_ccg_handlers.go`, `pilot_player_handlers.go`, `lore_ai_handlers.go`, `campaign_handlers.go`
  - Media, Narrative, Env, Store & UI: `media_service.go`, `narrative_assets_handlers.go`, `narrative_audio_optimize.go`, `narrative_storage.go`, `env_handlers.go`, `store_handlers.go`, `login_showcase_handlers.go`
- **Auth & Diagnostics:** `internal/auth/` (`token.go`, `password_gen.go`), `internal/diagnostics/diagnostics.go`
- **PostgreSQL Layer (`internal/db/`):** `postgres.go` + domain files (`auth_db`, `campaign_db`, `comms_social_db`, `e2ee_db`, `env`, `env_db`, `login_showcase_db`, `lore_ai_db`, `narrative_assets_db`, `pilot_db`, `pilot_ccg_db`, `spa_db`, `store_db`)
- **Models (`internal/models/`):** `auth_structs.go`, `campaign.go`, `comms_social.go`, `e2ee.go`, `env_structs.go`, `login_showcase.go`, `lore_ai.go`, `pilot.go`, `spa.go`, `spa_dev_tuning.go`, `store.go`, `structs.go`, `unit_stat_modifiers.go`
- **60Hz Simulation (`internal/game/`):**
  - `envphysics/`: `physics.go`, `types.go`, `world.go`
  - `spacePiratesArena/`: `spa_room.go` *(+ `spa_room_client.go`, `spa_room_lobby.go`, `spa_room_lifecycle.go`, `spa_room_deploy.go`, `spa_room_sim.go`, `spa_room_telemetry.go`, `spa_weapon_payloads_test.go`)*, `spa_practice_bridge.go` *(+ `spa_practice_bridge_test.go`)*, `spa_world.go`, `spa_types.go`, `spa_codec.go`, `spa_ai.go` *(+ `spa_ai_flagship.go`, `spa_ai_harvester.go`, `spa_ai_repair.go`, `spa_ai_combat.go`, `spa_ai_targeting.go`, `spa_ai_maneuvers.go`, `spa_ai_steering.go`, `spa_ai_avoidance.go`, `spa_ai_avoidance_test.go`)*, `spa_ai_commander.go`, `spa_pilot_brain.go` *(+ `spa_pilot_skills.go`, `spa_pilot_modifiers.go`)*, `spa_harvester_nav.go`, `spa_env_physics.go`, `spa_comms.go`
  - `spacePiratesArena/practice/`: `state.go`, `waves.go`, `telemetry.go`, `practice_test.go`
- **FlatBuffers Go Bindings:** `internal/generated/SpacePiratesArena/*.go` (48 generated files)

---

## Frontend (`src/`)

### Core Infrastructure
- **Entry & Styles:** `main.tsx`, `App.tsx`, `App.css`, `config.ts`, `styles/spa-tactical.css`, `lib/utils.ts`
- **Assets (`assets/`):** 19 ship sprites (`.png`/`.webp`), `_backup/`, `frames/` (14 UI chrome/radial `.webp`s: `menu_card_frame_9slice`, `sub_inlet`, `bulkhead_rail`, `bottom_bulkhead_rail`, `center_nav_dock`, `nav_pill_plate`, `sub_header_hanging_tray`, `center_status_alert_bay`, `chamfer_button`, `primary_cta_button`, `utility_icon_bezel`, `wheel_panel`, `center_chassis`, `center_arrow`), `normals/*_n.*`, `materials/*_orm.*`, logos/icons
- **Audio (`audio/`):** `bgmCatalog.ts`, `combatAudioBridge.ts`, `globalUiAudio.ts`, `narrativeAudio.ts`, `sfxBank.ts`, `spacePiratesAudio.ts`
- **Config & Zustand Stores:**
  - `config/`: `arenaSeats.ts`, `displayConfigResolver.ts`, `graphicsConfig.ts`, `settingsStore.ts`, `shellStore.ts`, `storeCartStore.ts`
  - `stores/`: `useAdminAudioStore.ts`, `useCommsUiStore.ts`, `useMediaLibraryStore.ts`
- **Hooks, Parsers, Constants & Types:**
  - `hooks/`: `useSpacePiratesArenaSocket.ts`, `useMatchTelemetryStream.ts`, `useServerConfig.ts`, `useFullscreenGate.ts`
  - `parsers/spacePiratesArenaCodec.ts`, `constants/variableDocs.ts`
  - `generated/`: FlatBuffers TS bindings (`space-pirates-arena/`, `space_pirates_arena*.ts`)
- **Utilities (`utils/`):** `assetAlphaProcessor.ts`, `colorUtils.ts`, `envRenderer.ts`, `fullscreen.ts`, `groupingColors.ts`, `imageOptimize.ts`, `mediaUrl.ts`, `pilotFleetValidation.ts`, `unitFormatting.ts`, `unitStatModifiers.ts`

### Renderer (`src/renderer/`)
- **Core / 2D / Camera:** `createRenderer.ts`, `canvas2dRenderer.ts`, `viewportRenderer.ts`, `viewportCamera.ts`, `interpolation.ts`, `spriteRegistry.ts`, `spaceBackdrop.ts`, `vfxEngine.ts`, `vfxSprites.ts`, `commandBasePresets.ts`, `cargoBoxVector.ts`
- **WebGL2 (`renderer/webgl2/`):** `webgl2Renderer.ts`, `shipBatcher.ts`, `vfxBatcher.ts`, `meshPass.ts`, `shadowPass.ts`, `postProcess.ts`, `sceneLighting.ts`, `shaders.ts`, `shieldShaders.ts`, `celestialShaders.ts`, `commandBaseGpu.ts`, `cosmeticKitLut.ts`, `crestAtlas.ts`, `patternAtlas.ts`, `ribbonTrails.ts`, `shipThumbnailBaker.ts`, `webgl2TacticalOverlay.ts`, `gltfLoader.ts`, `glUtils.ts`

### Services (`src/services/`)
- **SPA Core/Admin/Lore/Cosmetics:** `spaService.ts` *(shim -> `spa/`: `httpUtils`, `spaTypes`, `spaCoreApi`, `spaAdminApi`, `spaLoreApi`, `spaCosmeticsApi`)*
- **Domain Services:** `campaignService.ts`, `campaignAdminService.ts`, `commsService.ts`, `commsSocialService.ts`, `e2eeClient.ts`, `envService.ts`, `mapService.ts`, `pilotAdminService.ts`, `pilotFleetService.ts`, `storeService.ts`, `walletService.ts`, `loginShowcaseService.ts`, `diagnosticsCollector.ts`

### Components (`src/components/`)
- **Arena (`spacePiratesArena/`):** `SpacePiratesArenaView.tsx` *(shim -> `match/`: `useArenaMatchControls`, `ArenaVictoryOverlay`, `ArenaStatusScreens`)*, `practice/` (`PracticeLobbyView.tsx`, `PracticeHudOverlay.tsx`, `PracticeSandboxPanel.tsx`, `PracticeUnitLibraryPanel.tsx`, `PracticeSectorPanel.tsx`, `PracticeFleetDockerPanel.tsx`, `PracticePilotLibraryPanel.tsx`), `ArenaLobbyView.tsx`, `ArenaViewport.tsx` *(shim -> `viewport/`: `framePacingController`, `buildArenaFrame`, `useArenaViewportInputs`, `ArenaPerfHudOverlay`, `ArenaReticleOverlay`, `ArenaRadialDeployWheel`, `FlagshipBattalionPopup`)*, `ArenaMatchHud.tsx`, `ArenaHotkeys.tsx`, `ArenaCommandCard.tsx`, `ArenaDockingCard.tsx`, `ArenaDuelPickerCard.tsx`, `ArenaMapModeCard.tsx`, `ArenaSeatRosterCard.tsx`, `ArenaBgmPickerModal.tsx`, `ArenaHangarModal.tsx`, `ArenaModePickerModal.tsx`, `PilotFleetDockPanel.tsx`, `PilotInspectEvoModal.tsx`
- **Barracks (`barracks/`):** `BarracksView.tsx`, `PilotCollectorCard.tsx`, `PilotKitLibraryWorkspace.tsx` *(shim -> `pilotLibrary/`: utils, `PilotThumbnailTile`, `PilotRosterRail`, `PilotShowcaseRow`, `tabs/{PilotBrainTab,PilotCosmeticTab,PilotEvolutionTab}`)*
- **Campaign (`campaign/`):** `CampaignModeView.tsx` + flat stage siblings (`CampaignMissionList`, `CampaignFleetDocker`, `CampaignLiveMatch`, `CuratedLoadoutOverlay`, `FullStageCutsceneOverlay`, `MissionUnlockCard`, `CommsHudOverlay`, `factionStyles.ts`)
- **Comms (`comms/`):** `E2EECommsView.tsx`, `FleetCommsModal.tsx`, `useE2EEVault.ts`, `CommsVaultDialogs.tsx`, `CommsThreadHeader.tsx`, `CommsE2EEThread.tsx`, `CommsChannelThread.tsx`, `CommsInboxRail.tsx`, `CommsContextInspector.tsx`, `CommsMessageBubble.tsx`, `CommsFriendsPanel.tsx`, `CommsActiveStrip.tsx`, `CommsLobbyDock.tsx`, `CommsPresenceControls.tsx`
- **Map Builder (`mapBuilder/`):**
  - `UniversalMapBuilder.tsx`, `shared/` (`BufferedNumberInput`, `ConfirmDeleteDialog`, `editorHotkeys`, `useUndoStack`)
  - `blueprints/`: `BlueprintStudioView.tsx`, `BlueprintLibraryModal.tsx`, `ComponentsModal.tsx`, `MapObjectPropertiesModal.tsx`, `OrbitingMoonsWindow.tsx`, `componentMeta.ts`, `BlueprintCanvas.tsx` *(shim -> `canvas/`: `blueprintGeometry`, `renderBlueprintCanvas`, `useBlueprintHotkeys`, `useBlueprintInteractions`, `BlueprintToolbar`)*
  - `composer/`: `MapComposerView.tsx`, `MapLibraryModal.tsx`, `MapObjectsModal.tsx`, `MapPropertiesModal.tsx`, `composerTypes.ts`, `MapComposerCanvas.tsx` *(shim -> `canvas/`: `canvasGeometry`, `renderComposerCanvas`, `useComposerHotkeys`, `useCanvasInteractions`, `MapComposerToolbar`)*
- **System (`system/`):** `MainMenu.tsx`, `PlayModeModal.tsx`, `LoginScreen.tsx`, `LoginHeroSpreadCard.tsx`, `LoginCrestDossierCard.tsx`, `AdminDevTuningCard.tsx`, `ServerEndpointPicker.tsx`, `DeveloperSettingsDashboard.tsx` *(shim -> `developerSettings/`: `constants`, `searchUtils`, `shared/`, `cards/`)*, `DiagnosticsTelemetryPanel.tsx` *(shim -> `diagnosticsTelemetry/`: `formatters`, `healthTones`, `reportExporter`, `shared/`, `tabs/`)*
- **Common & Shared:**
  - `common/`: `FleetDockCard.tsx` *(shim -> `fleetDock/`: `fleetDockTypes`, `fleetDockUtils`, `UnitTelemetryTooltipBody`, `FlagshipPilotBay`, `PilotBayCard`, `SquadEmergencePanel`, `SquadDockRow`, `RapidDockPickerModal`)*, `color/` (`ColorStudioPopover`, `ColorSwatchPicker`, `PolarColorWheel`), `PilotCcgCard.tsx`, `PilotCardThumbnail.tsx`, `UnitCcgCard.tsx`, `PilotEnlistmentModal.tsx`, `RankSymbolIcon.tsx`, `GlobalNavHeader.tsx`, `DeckOpsSwitcher.tsx`, `FloatingWindow.tsx`, `UnifiedMediaLibraryWindow.tsx`, `ClientSettingsSidebar.tsx`, `DiagnosticsTelemetryModal.tsx`, `FullscreenGateOverlay.tsx`, `MapPickerModal.tsx`, `MapPreviewCanvas.tsx`, `MenuSpaceBackdrop.tsx`, `VariableInfoModal.tsx`, `LoadingIndicator.tsx`
  - `shared/`: `AlphaCutoutDialog.tsx`, `SmartAssetDropzone.tsx`, plus root `components/UnitWebGLInspect.tsx`
- **Store & Admin:**
  - `store/StorefrontView.tsx`
  - `admin/`: `SPAAdminDashboard.tsx`, `AdminPracticeUnitsTab.tsx`, `AccountsAdminDashboard.tsx` *(shim -> `accountsAdmin/`: `accountsAdminUtils`, `AccountsKpiAndBanners`, `AccountsLedgerTable`, `dialogs/{MintAccountDialog,EditAccountDialog,RotatePasswordDialog,PasswordSchemaDialog}`)*, `AdminNavDrawer.tsx`, `EngineeringSuiteBar.tsx`, `SPAGameModesEditor.tsx` + `SpacePiratesArenaRulesModal.tsx` *(shims -> `gameModes/`: `gameModeTemplates`, `gameModeValidation`, `editor/{editorSectionTypes,ModeHeaderAndTemplates,ModeIdentityAndSpawningSection,ModeFormatRespawnSection,ModeTeamsAndWinSection,ModeEconomyAndRosterSection,ModeMapsAndVignetteSection}`, `rulesModal/{RulesOverviewTab,FleetRosterTab,ResourceTiersTab,ControlsTab}`)*, `SpacePiratesArenaUnitsEditor.tsx` *(shim -> `unitsEditor/`: `unitsEditorUtils`, `UnitStatControls`, `UnitsRosterRail`, `UnitTelemetryHeader`, `tabs/{UnitIdentityTab,UnitVitalsTab,UnitWeaponsTab,UnitFlightTab,UnitSensorsTab,UnitLogisticsTab}`)*, `SpacePiratesArenaResourcesEditor.tsx`, `SpacePiratesArenaLoreAIEditor.tsx` *(shim -> `loreAI/`: `loreAIUtils`, `CommanderIdentityTab`, `CommanderDeployProfileSection`, `CommanderFlagshipNavSection`)*, `SpacePiratesArenaLoreHierarchyPanel.tsx`, `SpacePiratesArenaMapPoolPanel.tsx`, `SPAPilotCreatorPanel.tsx` *(shim -> `pilotCreator/`: `pilotCreatorUtils`, `PilotEvoTreeTab`, `studio/{PilotLibraryRail,PilotPreviewColumn,PilotInspectorPane}`, `catalog/{PilotCatalogTab,RanksCatalogEditor,DoctrinesCatalogEditor,SkillsCatalogEditor,PerksCatalogEditor}`)*, `SPAPilotPacksEditor.tsx`, `PilotCosmeticKitStudio.tsx`, `pilotCosmeticKitStudioPresets.ts`, `SPAStorefrontAdminPanel.tsx`, `SPAMediaLibraryPanel.tsx`, `SPALoginSpreadPanel.tsx`, `UnitSizeScaleModal.tsx`, `UnitStatModifiersEditor.tsx`, `AccountPilotInventoryModal.tsx`, `AccountSpaceBucksModal.tsx`, `CommanderNarrativeSection.tsx`, plus `admin/campaign/` (`CampaignBuilderStudio.tsx`, `CastAudioBrowserPanel.tsx`, `CutsceneSequencerPanel.tsx`, `FloatingDialogueWriter.tsx`, `MissionAssemblerPanel.tsx`, `TelemetryTriggerMatrixPanel.tsx`) and `admin/ui/` (21 tactical admin form controls)
- **UI Primitives (`ui/`):** `shadcn` components (`badge`, `button`, `dialog`, `input`, `label`, `popover`, `scroll-area`, `select`, `slider`, `switch`, `tabs`, `textarea`, `toggle-group`, `tooltip`) + `ui/tactical/` (12 tactical chrome components)
