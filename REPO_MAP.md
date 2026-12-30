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
- **Migrations:** `migrations/001_*.sql` → `062_unified_fleet_commanders.sql` (next migration: `063_...`)
- **HTTP & WS Handlers (`internal/api/`):**
  - Core / Auth / Diagnostics: `auth_handlers.go`, `spa_handlers.go`, `spa_cosmetics_handlers.go`, `diagnostics_handlers.go`, `http_helpers.go`, `http_opt.go`, `rate_limit.go`
  - Comms & E2EE: `e2ee_handlers.go`, `e2ee_hub.go`, `comms_friends_handlers.go`, `comms_channels_handlers.go`
  - Pilots, Lore & Campaign: `pilot_admin_handlers.go`, `pilot_ccg_handlers.go`, `pilot_player_handlers.go`, `lore_ai_handlers.go`, `campaign_handlers.go`
  - Media, Narrative, Env, Store & UI: `media_service.go`, `narrative_audio_handlers.go`, `narrative_assets_handlers.go`, `narrative_audio_optimize.go`, `narrative_storage.go`, `env_handlers.go`, `store_wallet_handlers.go`, `store_catalog_handlers.go`, `login_showcase_handlers.go`
- **Auth, Math & Diagnostics:** `internal/auth/` (`token.go`, `password_gen.go`), `internal/mathutil/clamp.go`, `internal/diagnostics/diagnostics.go`
- **PostgreSQL Layer (`internal/db/`):** `postgres.go` + domain files (`auth_db`, `campaign_runtime_db`, `campaign_admin_db`, `comms_presence_friends_db`, `comms_channels_db`, `comms_messages_db`, `e2ee_keys_db`, `e2ee_messages_db`, `env`, `env_blueprints_db`, `env_maps_db`, `login_showcase_db`, `lore_ai_db`, `narrative_assets_db`, `pilot_catalog_db`, `pilot_crud_fleet_db`, `pilot_ccg_player_db`, `pilot_ccg_admin_db`, `spa_cache_db`, `spa_admin_db`, `spa_cosmetics_db`, `store_wallet_stripe_db`, `store_catalog_promo_db`, `store_cart_orders_db`)
- **Models (`internal/models/`):** `auth_structs.go`, `campaign.go`, `comms_social.go`, `e2ee.go`, `env_structs.go`, `login_showcase.go`, `lore_ai.go`, `pilot.go`, `spa_rulesets.go`, `spa_units.go`, `spa_game_modes.go`, `spa_cosmetics.go`, `spa_dev_tuning.go`, `store.go`, `structs.go`, `unit_stat_modifiers.go`
- **60Hz Simulation (`internal/game/`):**
  - `envphysics/`: `physics.go`, `types.go`, `world.go`
  - `spacePiratesArena/`: `spa_room.go` *(+ `spa_room_client.go`, `spa_room_actions.go`, `spa_room_practice_actions.go`, `spa_room_lobby.go`, `spa_room_lifecycle.go`, `spa_room_settlement.go`, `spa_room_deploy.go`, `spa_room_sim.go`, `spa_room_separation.go`, `spa_room_weapons.go`, `spa_room_projectiles.go`, `spa_room_fields.go`, `spa_room_cleanup.go`, `spa_room_telemetry.go`, `spa_weapon_payloads_test.go`)*, `spa_practice_bridge.go` *(+ `spa_practice_commands.go`, `spa_practice_bridge_test.go`)*, `spa_world.go`, `spa_types.go`, `spa_codec.go` *(+ `spa_codec_full_and_decode.go`)*, `spa_ai.go` *(+ `spa_ai_flagship.go`, `spa_ai_harvester.go`, `spa_ai_repair.go`, `spa_ai_combat.go`, `spa_ai_targeting.go`, `spa_ai_maneuvers.go`, `spa_ai_steering.go`, `spa_ai_avoidance.go`, `spa_ai_avoidance_test.go`)*, `spa_ai_commander.go` *(+ `spa_ai_commander_deploy.go`)*, `spa_pilot_brain.go` *(+ `spa_pilot_brain_squad.go`, `spa_pilot_skills.go`, `spa_pilot_modifiers.go`)*, `spa_harvester_nav.go`, `spa_env_physics.go`, `spa_comms.go`
  - `spacePiratesArena/practice/`: `state.go`, `waves.go`, `telemetry.go`, `practice_test.go`
- **FlatBuffers Go Bindings:** `internal/generated/SpacePiratesArena/*.go` (48 generated files)

---

## Frontend (`src/`)

### Core Infrastructure
- **Entry & Styles:** `main.tsx`, `App.tsx`, `app/` (`lazyStudios.tsx`, `UnsavedNavDialog.tsx`), `App.css`, `config.ts`, `styles/spa-tactical.css`, `lib/utils.ts`
- **Assets (`assets/`):** 19 ship sprites (`.png`/`.webp`), `_backup/`, `frames/` (14 UI chrome/radial `.webp`s: `menu_card_frame_9slice`, `sub_inlet`, `bulkhead_rail`, `bottom_bulkhead_rail`, `center_nav_dock`, `nav_pill_plate`, `sub_header_hanging_tray`, `center_status_alert_bay`, `chamfer_button`, `primary_cta_button`, `utility_icon_bezel`, `wheel_panel`, `center_chassis`, `center_arrow`), `normals/*_n.*`, `materials/*_orm.*`, logos/icons
- **Audio (`audio/`):** `bgmCatalog.ts`, `combatAudioBridge.ts`, `globalUiAudio.ts`, `narrativeAudio.ts`, `sfxBank.ts`, `spacePiratesAudio.ts` *(shim -> `engine/`: `audioTypes`, `bgmController`, `uiSfx`, `combatSfx`, `matchEventsSfx`, `SpacePiratesAudioEngine`)*
- **Config & Zustand Stores:**
  - `config/`: `index.ts`, `arenaSeats.ts`, `displayConfigResolver.ts`, `graphicsConfig.ts`, `settingsStore.ts`, `shellStore.ts`, `storeCartStore.ts`
  - `stores/`: `useAdminAudioStore.ts`, `useCommsUiStore.ts`, `useMediaLibraryStore.ts`
- **Hooks, Parsers, Constants & Types:**
  - `hooks/`: `index.ts`, `useSpacePiratesArenaSocket.ts`, `useMatchTelemetryStream.ts`, `useServerConfig.ts`, `useFullscreenGate.ts`
  - `parsers/spacePiratesArenaCodec.ts`, `constants/cosmeticKitPresets.ts`, `constants/variableDocs.ts` *(shim -> `variableDocs/`: `types`, `rulesetsDocs`, `resourcesDocs`, `unitsDocs`, `spawnPoolsDocs`, `loreAiDocs`)*
  - `generated/`: FlatBuffers TS bindings (`space-pirates-arena/`, `space_pirates_arena*.ts`)
- **Utilities (`utils/`):** `assetAlphaProcessor.ts` *(shim -> `assetAlpha/`: `index.ts`, `assetAlphaTypes`, `solidBgKey`, `aiCutoutAndDefringe`, `trimEncodePipeline`)*, `colorUtils.ts`, `envRenderer.ts`, `factionStyles/` (`index.ts`, `factionThemes.ts`, `portraitFraming.ts`), `fullscreen.ts`, `groupingColors.ts`, `imageOptimize.ts`, `mediaUrl.ts`, `pilotFleetValidation.ts` *(shim -> `pilotFleet/`: `index.ts`, `rankEchelons`, `fleetValidator`, `squadSynergy`)*, `unitFormatting.ts`, `unitStatModifiers.ts`

### Renderer (`src/renderer/`)
- **Core / 2D / Camera:** `createRenderer.ts`, `canvas2dRenderer.ts` *(shim -> `canvas2d/`: `envOffscreenBaker`, `drawBackdropAndWorld`, `drawUnits`, `drawCombatOverlays`, `Canvas2DRenderer`)*, `viewportRenderer.ts`, `viewportCamera.ts`, `interpolation.ts`, `spriteRegistry.ts`, `spaceBackdrop.ts`, `vfxEngine.ts` *(shim -> `vfx/`: `vfxTypes`, `vfxPools`, `signatureDeaths`, `combatFxDispatcher`, `renderVfxCanvas2d`, `VfxEngine`)*, `vfxSprites.ts`, `commandBasePresets.ts`, `cargoBoxVector.ts`
- **WebGL2 (`renderer/webgl2/`):** `webgl2Renderer.ts`, `shipBatcher.ts`, `vfxBatcher.ts`, `meshPass.ts`, `shadowPass.ts`, `postProcess.ts`, `sceneLighting.ts`, `shaders.ts` *(shim -> `shaders/`: `pbrCommon`, `backdropShaders`, `spriteShaders`, `shipShaders`, `vfxShaders`, `postProcessShaders`)*, `shieldShaders.ts`, `celestialShaders.ts`, `commandBaseGpu.ts`, `cosmeticKitLut.ts` *(shim -> `cosmeticKit/`: `cosmeticKitTypes`, `cosmeticKitPacker`, `cosmeticKitRegistry`, `cosmeticKitGlSync`, `cosmeticKitLiveryGlsl`)*, `crestAtlas.ts`, `patternAtlas.ts`, `ribbonTrails.ts`, `shipThumbnailBaker.ts`, `webgl2TacticalOverlay.ts`, `gltfLoader.ts`, `glUtils.ts`

### Services (`src/services/`)
- **SPA Core/Admin/Lore/Cosmetics:** `spaService.ts` *(shim -> `spa/`: `httpUtils`, `spaTypes`, `spaCoreApi`, `spaAdminApi`, `spaLoreApi`, `spaCosmeticsApi`)*
- **Domain Services:** `httpClient.ts`, `campaignService.ts`, `campaignAdminService.ts`, `commsService.ts`, `commsSocialService.ts`, `e2eeClient.ts`, `envService.ts`, `mapService.ts`, `pilotAdminService.ts`, `pilotFleetService.ts`, `storeService.ts`, `walletService.ts`, `loginShowcaseService.ts`, `diagnosticsCollector.ts`

### Components (`src/components/`)
- **Arena (`spacePiratesArena/`):** `SpacePiratesArenaView.tsx` *(shim -> `match/`: `useArenaMatchControls`, `useArenaRoomBootstrap`, `useArenaAudioAndPhase`, `ArenaActiveStage`, `ArenaVictoryOverlay`, `ArenaStatusScreens`)*, `runtime/index.ts`, `rulesModal/` (`index.ts`, `SpacePiratesArenaRulesModal`, `RulesOverviewTab`, `FleetRosterTab`, `ResourceTiersTab`, `ControlsTab`), `practice/` (`PracticeLobbyView.tsx`, `PracticeHudOverlay.tsx`, `usePracticeSession.ts`, `PracticeSandboxPanel.tsx`, `PracticeUnitLibraryPanel.tsx`, `PracticeSectorPanel.tsx`, `PracticeFleetDockerPanel.tsx`, `PracticePilotLibraryPanel.tsx`), `ArenaLobbyView.tsx` *(+ `lobby/`: `index.ts`, `ArenaRoomBrowserDialog`)*, `ArenaViewport.tsx` *(shim -> `viewport/`: `framePacingController`, `buildArenaFrame`, `useArenaViewportInputs`, `ArenaPerfHudOverlay`, `ArenaReticleOverlay`, `ArenaRadialDeployWheel`, `FlagshipBattalionPopup`)*, `ArenaMatchHud.tsx` *(shim -> `matchHud/`: `matchHudTypes`, `usePracticeHudBridge`, `MatchHudTriggerDock`, `MatchPauseHeader`, `MatchPauseFooter`, `MatchTelemetryTab`, `MatchSettingsTab`, `ArenaMatchHud`)*, `ArenaHotkeys.tsx`, `ArenaCommandCard.tsx`, `ArenaDockingCard.tsx`, `ArenaDuelPickerCard.tsx`, `ArenaMapModeCard.tsx`, `ArenaSeatRosterCard.tsx` *(shim -> `seatRoster/`: `index.ts`, `portraitHelpers`, `SeatTooltipBodies`, `SoldierSelectModal`, `ArenaSeatRosterCard`)*, `ArenaBgmPickerModal.tsx`, `ArenaHangarModal.tsx`, `ArenaModePickerModal.tsx`, `PilotFleetDockPanel.tsx`, `PilotInspectEvoModal.tsx`
- **Barracks (`barracks/`):** `BarracksView.tsx` *(+ `workspace/`: `index.ts`, `barracksTypes`, `BarracksDialogs`)*, `PilotKitLibraryWorkspace.tsx` *(shim -> `pilotLibrary/`: utils, `PilotThumbnailTile`, `PilotRosterRail`, `PilotShowcaseRow`, `tabs/{PilotBrainTab,PilotCosmeticTab,PilotEvolutionTab}`)*
- **Campaign (`campaign/`):** `CampaignModeView.tsx` + flat stage siblings (`CampaignMissionList`, `CampaignFleetDocker`, `CampaignLiveMatch`, `CuratedLoadoutOverlay`, `FullStageCutsceneOverlay`, `MissionUnlockCard`)
- **Comms (`comms/`):** `E2EECommsView.tsx`, `FleetCommsModal.tsx`, `useE2EEVault.ts`, `CommsVaultDialogs.tsx`, `CommsThreadHeader.tsx`, `CommsE2EEThread.tsx`, `CommsChannelThread.tsx`, `CommsInboxRail.tsx` *(+ `inboxRail/`: `index.ts`, `CommsInboxRequestsDrawer`, `CommsCreateChannelDialogs`)*, `CommsContextInspector.tsx`, `CommsMessageBubble.tsx`, `CommsFriendsPanel.tsx`, `CommsActiveStrip.tsx`, `CommsLobbyDock.tsx`, `CommsPresenceControls.tsx`
- **Map Builder (`mapBuilder/`):**
  - `UniversalMapBuilder.tsx`, `shared/` (`BufferedNumberInput`, `ConfirmDeleteDialog`, `editorHotkeys`, `useUndoStack`)
  - `blueprints/`: `BlueprintStudioView.tsx`, `BlueprintLibraryModal.tsx`, `ComponentsModal.tsx`, `MapObjectPropertiesModal.tsx`, `OrbitingMoonsWindow.tsx`, `componentMeta.ts`, `canvas/` (`index.ts`, `BlueprintCanvas`, `blueprintGeometry`, `renderBlueprintCanvas`, `useBlueprintHotkeys`, `useBlueprintInteractions`, `BlueprintToolbar`)
  - `composer/`: `MapComposerView.tsx`, `MapLibraryModal.tsx`, `MapObjectsModal.tsx`, `MapPropertiesModal.tsx`, `composerTypes.ts`, `canvas/` (`index.ts`, `MapComposerCanvas`, `canvasGeometry`, `renderComposerCanvas`, `useComposerHotkeys`, `useCanvasInteractions`, `MapComposerToolbar`)
- **System (`system/`):** `MainMenu.tsx`, `PlayModeModal.tsx`, `LoginScreen.tsx`, `LoginHeroSpreadCard.tsx`, `LoginCrestDossierCard.tsx`, `AdminDevTuningCard.tsx`, `ServerEndpointPicker.tsx`, `developerSettings/` (`index.ts`, `DeveloperSettingsDashboard`, `constants`, `searchUtils`, `shared/`, `cards/`), `DiagnosticsTelemetryPanel.tsx` *(shim -> `diagnosticsTelemetry/`: `formatters`, `healthTones`, `reportExporter`, `shared/`, `tabs/`)*
- **Common & Shared:**
  - `common/`: `FleetDockCard.tsx` *(shim -> `fleetDock/`: `fleetDockTypes`, `fleetDockUtils`, `UnitTelemetryTooltipBody`, `FlagshipPilotBay`, `PilotBayCard`, `SquadEmergencePanel`, `SquadDockRow`, `RapidDockPickerModal`)*, `pilotCards/` (`index.ts`, `collectorCardStyle`, `CollectorCardBackdropLayer`, `CollectorCardOverlayLayer`, `CollectorCardAccents`, `PilotCollectorCard`), `unitInspect/` (`index.ts`, `unitInspectTypes`, `hangarShaders`, `UnitWebGLInspect`), `color/` (`ColorStudioPopover`, `ColorSwatchPicker`, `PolarColorWheel`), `CommsHudOverlay.tsx`, `PilotCcgCard.tsx`, `PilotCardThumbnail.tsx`, `UnitCcgCard.tsx`, `PilotEnlistmentModal.tsx`, `RankSymbolIcon.tsx`, `GlobalNavHeader.tsx`, `DeckOpsSwitcher.tsx`, `FloatingWindow.tsx`, `ClientSettingsSidebar.tsx`, `DiagnosticsTelemetryModal.tsx`, `FullscreenGateOverlay.tsx`, `MapPickerModal.tsx`, `MapPreviewCanvas.tsx`, `MenuSpaceBackdrop.tsx`, `VariableInfoModal.tsx`, `LoadingIndicator.tsx`
  - `shared/`: `AlphaCutoutDialog.tsx`, `SmartAssetDropzone.tsx`, `deckUi/` (`index.ts`, `DeckButton`, `TacticalField`, `TacticalNumberInput`, `TacticalSliderField`, `AdminConfirmDialog`, `EngineeringSuiteBar`)
- **Store & Admin:**
  - `store/storefront/`: `index.ts`, `storefrontTypes`, `StorefrontView`, `StoreListingCard`, `StoreCatalogSection`, `UnopenedPacksBay`, `dialogs/{StoreCartDialog,StoreWalletDialog,StoreOrdersDialog,StoreListingInspectDialog}`
  - `admin/` *(9 clean domain packages; zero root shims)*:
    - `accountsAdmin/`: `index.ts`, `AccountsAdminDashboard`, `AccountsKpiAndBanners`, `AccountsLedgerTable`, `accountsAdminUtils`, `dialogs/{AccountPilotInventoryModal,AccountSpaceBucksModal,EditAccountDialog,MintAccountDialog,PasswordSchemaDialog,RotatePasswordDialog}`
    - `campaign/`: `CampaignBuilderStudio`, `CastAudioBrowserPanel` *(+ `castAudioBrowser/`)*, `CutsceneSequencerPanel` *(shim -> `cutsceneSequencer/`: `index.ts`, `sequencerUtils`, `useInlineCutscenePreview`, `CutsceneRosterRail`, `CutsceneMetadataHeader`, `CutsceneBeatFilmstrip`, `CutsceneStageZone`, `CutsceneBeatInspector`, `QuickScriptPasteDialog`, `CutsceneSequencerPanel`)*, `FloatingDialogueWriter`, `MissionAssemblerPanel` *(+ `missionAssembler/`)*, `TelemetryTriggerMatrixPanel`
    - `cosmeticKitStudio/`: `index.ts`, `PilotCosmeticKitStudio`, `cosmeticStudioUtils`, `ColorFieldRow`, `KitStudioToolbar`, `tabs/{KitIdentityTab,KitHullTab,KitShieldTab,KitTrailTab,KitCombatFxTab,KitCardTab}`
    - `gameModes/`: `index.ts`, `SPAGameModesEditor`, `gameModeTemplates`, `gameModeValidation`, `editor/{editorSectionTypes,ModeHeaderAndTemplates,ModeIdentityAndSpawningSection,ModeFormatRespawnSection,ModeTeamsAndWinSection,ModeEconomyAndRosterSection,ModeMapsAndVignetteSection}`
    - `panels/`: `SpacePiratesArenaLoreHierarchyPanel` *(+ `loreHierarchy/{LorePlanetsColumn,LoreNationsColumn,LoreNaviesColumn,LoreRanksColumn}`)*, `SpacePiratesArenaMapPoolPanel`, `SpacePiratesArenaResourcesEditor`, `SPALoginSpreadPanel` *(+ `loginSpread/{index.ts,loginSpreadUtils,LoginHeroSlidesSection,LoginWildCardCrestsSection}`)*, `SPAMediaLibraryPanel`, `UnifiedMediaLibraryWindow`, `SPAStorefrontAdminPanel` *(+ `storefrontAdmin/{index.ts,storefrontAdminTypes,StorefrontPromosTab,StorefrontOrdersTab}`)*
    - `pilotCreator/`: `index.ts`, `SPAPilotCreatorPanel`, `SPAPilotPacksEditor`, `UnitStatModifiersEditor`, `PilotCreatorCatalogTab`, `PilotCreatorDialogs`, `PilotEvoTreeTab`, `pilotCreatorRankGating`, `pilotCreatorUtils`, `usePilotCreatorActions`, `usePilotCreatorState`, `catalog/{DoctrinesCatalogEditor,PerksCatalogEditor,RanksCatalogEditor,SkillsCatalogEditor}`, `studio/{CommanderDeployProfileSection,CommanderFlagshipNavSection,loreAIUtils,FlagshipMovesetTab,FleetCommanderFleetTab,FleetCommanderNarrativeTab,fleetCommanderStudioHelpers,FleetCommanderStudioWindow,PilotInspectorPane,PilotLibraryRail,PilotPreviewColumn,useFleetCommanderCampaign}`
    - `spaAdmin/`: `index.ts`, `SPAAdminDashboard`, `AdminNavDrawer`, `spaAdminUtils`, `rulesets/{RulesetEditorPanel,RulesetProfileBar,RulesetCoreLawsSection,RulesetRematchAudioSection,RulesetTuningSection}`
    - `ui/`: `index.ts` *(re-exports `shared/deckUi`)*, plus 16 admin-specific tactical form controls
    - `unitsEditor/`: `index.ts`, `SpacePiratesArenaUnitsEditor`, `AdminPracticeUnitsTab`, `UnitSizeScaleModal`, `UnitsRosterRail`, `UnitStatControls`, `UnitTelemetryHeader`, `unitsEditorUtils`, `tabs/{UnitIdentityTab,UnitVitalsTab,UnitWeaponsTab,UnitFlightTab,UnitSensorsTab,UnitLogisticsTab}`
- **UI Primitives (`ui/`):** `shadcn` components (`badge`, `button`, `dialog`, `input`, `label`, `popover`, `scroll-area`, `select`, `slider`, `switch`, `tabs`, `textarea`, `toggle-group`, `tooltip`) + `ui/tactical/` (12 tactical chrome components)
