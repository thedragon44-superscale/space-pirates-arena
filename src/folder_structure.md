blacc@blacc-Inspiron-7570:~/Documents/space_pirates_arena/src$ ls -R
.:
App.css  audio       config.ts  hooks     parsers   stores  utils
App.tsx  components  constants  lib       renderer  styles  vite-env.d.ts
assets   config      generated  main.tsx  services  types

./assets:
aegis.png        grav.png     phantom.png       specter.png   vortex.png
aegis.webp       grav.webp    phantom.webp      specter.webp  vortex.webp
assault.png      ion.png      plasma.png        supply.png    wall.png
assault.webp     ion.webp     plasma.webp       supply.webp   wall.webp
_backup          lancer.png   recon.png         torpedo.png   warp.png
cryo.png         lancer.webp  recon.webp        torpedo.webp  warp.webp
cryo.webp        materials    spa_icon_128.png  turret.png
dragon_logo.png  mining.png   spa_icon.png      turret.webp
flagship.png     mining.webp  spa_login.png     viper.png
flagship.webp    normals      spa_login.webp    viper.webp

./assets/_backup:
aegis.png     grav.png    phantom.png  supply.png   vortex.png
assault.png   ion.png     plasma.png   torpedo.png  wall.png
cryo.png      lancer.png  recon.png    turret.png   warp.png
flagship.png  mining.png  specter.png  viper.png

./assets/materials:
aegis_orm.png      ion_orm.png       recon_orm.png     viper_orm.png
aegis_orm.webp     ion_orm.webp      recon_orm.webp    viper_orm.webp
assault_orm.png    lancer_orm.png    specter_orm.png   vortex_orm.png
assault_orm.webp   lancer_orm.webp   specter_orm.webp  vortex_orm.webp
cryo_orm.png       mining_orm.png    supply_orm.png    wall_orm.png
cryo_orm.webp      mining_orm.webp   supply_orm.webp   wall_orm.webp
flagship_orm.png   phantom_orm.png   torpedo_orm.png   warp_orm.png
flagship_orm.webp  phantom_orm.webp  torpedo_orm.webp  warp_orm.webp
grav_orm.png       plasma_orm.png    turret_orm.png
grav_orm.webp      plasma_orm.webp   turret_orm.webp

./assets/normals:
aegis_n.png      grav_n.png     phantom_n.png   supply_n.png    vortex_n.png
aegis_n.webp     grav_n.webp    phantom_n.webp  supply_n.webp   vortex_n.webp
assault_n.png    ion_n.png      plasma_n.png    torpedo_n.png   wall_n.png
assault_n.webp   ion_n.webp     plasma_n.webp   torpedo_n.webp  wall_n.webp
cryo_n.png       lancer_n.png   recon_n.png     turret_n.png    warp_n.png
cryo_n.webp      lancer_n.webp  recon_n.webp    turret_n.webp   warp_n.webp
flagship_n.png   mining_n.png   specter_n.png   viper_n.png
flagship_n.webp  mining_n.webp  specter_n.webp  viper_n.webp

./audio:
bgmCatalog.ts         globalUiAudio.ts   sfxBank.ts
combatAudioBridge.ts  narrativeAudio.ts  spacePiratesAudio.ts

./components:
admin     campaign  comms       shared             store   ui
barracks  common    mapBuilder  spacePiratesArena  system  UnitWebGLInspect.tsx

./components/admin:
AccountPilotInventoryModal.tsx           SpacePiratesArenaResourcesEditor.tsx
AccountsAdminDashboard.tsx               SpacePiratesArenaRulesModal.tsx
AccountSpaceBucksModal.tsx               SpacePiratesArenaUnitsEditor.tsx
AdminNavDrawer.tsx                       SPAGameModesEditor.tsx
campaign                                 SPALoginSpreadPanel.tsx
CommanderNarrativeSection.tsx            SPAMediaLibraryPanel.tsx
EngineeringSuiteBar.tsx                  SPAPilotCreatorPanel.tsx
MinioAssetUploadSlot.tsx                 SPAPilotPacksEditor.tsx
pilotCosmeticKitStudioPresets.ts         SPAStorefrontAdminPanel.tsx
PilotCosmeticKitStudio.tsx               SPAUiKitPanel.tsx
PortraitUploadFrame.tsx                  ui
SPAAdminDashboard.tsx                    UiElementGizmoOverlay.tsx
SpacePiratesArenaLoreAIEditor.tsx        UiLayoutLiveTunerModal.tsx
SpacePiratesArenaLoreHierarchyPanel.tsx  UnitSizeScaleModal.tsx
SpacePiratesArenaMapPoolPanel.tsx        UnitStatModifiersEditor.tsx

./components/admin/campaign:
AssetDropzone.tsx           MediaPickerModal.tsx
CampaignBuilderStudio.tsx   MissionAssemblerPanel.tsx
CastAudioBrowserPanel.tsx   TelemetryTriggerMatrixPanel.tsx
CutsceneSequencerPanel.tsx

./components/admin/ui:
AdminConfirmDialog.tsx       TacticalDateTimePicker.tsx
DeckButton.tsx               TacticalField.tsx
index.ts                     TacticalMediaSlot.tsx
InlineConfirmArm.tsx         TacticalNumberInput.tsx
MissionOverridesBuilder.tsx  TacticalSegmentedControl.tsx
SpriteFramingDeck.tsx        TacticalSelect.tsx
StageCueBuilder.tsx          TacticalSliderField.tsx
TacticalAudioStrip.tsx       TacticalSwitch.tsx
TacticalChipMatrix.tsx       ValidatedJsonDrawer.tsx
TacticalCombobox.tsx         WorkbenchCommitBar.tsx
TacticalCurrencyInput.tsx

./components/barracks:
BarracksView.tsx  PilotCollectorCard.tsx  PilotKitLibraryWorkspace.tsx

./components/campaign:
CampaignModeView.tsx  CuratedLoadoutOverlay.tsx  FullStageCutsceneOverlay.tsx
CommsHudOverlay.tsx   factionStyles.ts           MissionUnlockCard.tsx

./components/common:
ClientSettingsSidebar.tsx      MapPickerModal.tsx
color                          MapPreviewCanvas.tsx
DeckOpsSwitcher.tsx            MenuSpaceBackdrop.tsx
DiagnosticsTelemetryModal.tsx  PilotCcgCard.tsx
FleetDockCard.tsx              PilotEnlistmentModal.tsx
FloatingWindow.tsx             RankSymbolIcon.tsx
FullscreenGateOverlay.tsx      UnitCcgCard.tsx
GlobalNavHeader.tsx            VariableInfoModal.tsx
LoadingIndicator.tsx

./components/common/color:
ColorStudioPopover.tsx  ColorSwatchPicker.tsx  PolarColorWheel.tsx

./components/comms:
CommsActiveStrip.tsx       CommsGroupsPanel.tsx    CommsPartyPanel.tsx
CommsChannelThread.tsx     CommsInboxRail.tsx      CommsPresenceControls.tsx
CommsContextInspector.tsx  CommsLobbyDock.tsx      E2EECommsView.tsx
CommsFriendsPanel.tsx      CommsMessageBubble.tsx  FleetCommsModal.tsx

./components/mapBuilder:
blueprints  composer  shared  UniversalMapBuilder.tsx

./components/mapBuilder/blueprints:
BlueprintCanvas.tsx        componentMeta.ts
BlueprintLibraryModal.tsx  ComponentsModal.tsx
BlueprintStudioView.tsx    MapObjectPropertiesModal.tsx

./components/mapBuilder/composer:
composerTypes.ts       MapComposerView.tsx  MapObjectsModal.tsx
MapComposerCanvas.tsx  MapLibraryModal.tsx  MapPropertiesModal.tsx

./components/mapBuilder/shared:
BufferedNumberInput.tsx  editorHotkeys.ts
ConfirmDeleteDialog.tsx  useUndoStack.ts

./components/shared:
AlphaCutoutDialog.tsx  SmartAssetDropzone.tsx

./components/spacePiratesArena:
ArenaBgmPickerModal.tsx  ArenaHotkeys.tsx          ArenaViewport.tsx
ArenaBottomBar.tsx       ArenaLobbyView.tsx        PilotFleetDockPanel.tsx
ArenaCommandCard.tsx     ArenaMapModeCard.tsx      PilotInspectEvoModal.tsx
ArenaDockingCard.tsx     ArenaModePickerModal.tsx  SpacePiratesArenaView.tsx
ArenaHangarModal.tsx     ArenaSeatRosterCard.tsx

./components/store:
StorefrontView.tsx

./components/system:
AdminDevTuningCard.tsx          LoginHeroSpreadCard.tsx
DeveloperSettingsDashboard.tsx  LoginScreen.tsx
DiagnosticsTelemetryPanel.tsx   MainMenu.tsx
LoginCrestDossierCard.tsx       ServerEndpointPicker.tsx

./components/ui:
badge.tsx   input.tsx    scroll-area.tsx  switch.tsx  textarea.tsx
button.tsx  label.tsx    select.tsx       tabs.tsx    toggle-group.tsx
dialog.tsx  popover.tsx  slider.tsx       tactical    tooltip.tsx

./components/ui/tactical:
ChamferButton.tsx         SecondaryWorkbenchBar.tsx  TacticalSelect.tsx
CockpitCanopyOverlay.tsx  SpaTitleLockup.tsx         TacticalTabBar.tsx
index.ts                  TacticalFrame.tsx          TelemetryWell.tsx
PlayTileVignette.tsx      TacticalKeycap.tsx         UnitSpriteShowcase.tsx

./config:
arenaSeats.ts             graphicsConfig.ts  shellStore.ts
displayConfigResolver.ts  settingsStore.ts   storeCartStore.ts

./constants:
variableDocs.ts

./generated:
space-pirates-arena               space-pirates-arena.ts
space_pirates_arena_generated.ts  space_pirates_arena.ts

./generated/space-pirates-arena:
aidifficulty.ts        resource-type.ts          spacompact-unit.ts
arena-event-kind.ts    seat-kind.ts              spacryo-cloud.ts
cardinal-seat.ts       shields.ts                spaenv-component.ts
client-action-type.ts  skirmish-mode.ts          spaenv-object.ts
elimination-reason.ts  snapshot-kind.ts          spaenv-pose.ts
env-component-kind.ts  spaarena-event.ts         spaprojectile.ts
env-object-type.ts     spacargo-drop.ts          spaseat-state.ts
flagship-nav-mode.ts   spaclient-action.ts       spaserver-state.ts
hull.ts                spacomms-event.ts         spaunit.ts
match-phase.ts         spacompact-projectile.ts  vec2.ts
proj-kind.ts           spacompact-seat.ts        win-reason.ts

./hooks:
useFullscreenGate.ts        useServerConfig.ts             useUnitTemplates.ts
useMatchTelemetryStream.ts  useSpacePiratesArenaSocket.ts

./lib:
utils.ts

./parsers:
spacePiratesArenaCodec.ts

./renderer:
canvas2dRenderer.ts    interpolation.ts   vfxSprites.ts
cargoBoxVector.ts      spaceBackdrop.ts   viewportCamera.ts
commandBasePresets.ts  spriteRegistry.ts  viewportRenderer.ts
createRenderer.ts      vfxEngine.ts       webgl2

./renderer/webgl2:
celestialShaders.ts  patternAtlas.ts   shipBatcher.ts
commandBaseGpu.ts    postProcess.ts    shipThumbnailBaker.ts
cosmeticKitLut.ts    ribbonTrails.ts   vfxBatcher.ts
crestAtlas.ts        sceneLighting.ts  webgl2Renderer.ts
gltfLoader.ts        shaders.ts        webgl2TacticalOverlay.ts
glUtils.ts           shadowPass.ts
meshPass.ts          shieldShaders.ts

./services:
campaignAdminService.ts  e2eeClient.ts            pilotFleetService.ts
campaignService.ts       envService.ts            spaService.ts
commsService.ts          loginShowcaseService.ts  storeService.ts
commsSocialService.ts    mapService.ts            uiKitService.ts
diagnosticsCollector.ts  pilotAdminService.ts     walletService.ts

./stores:
useAdminAudioStore.ts  useCommsUiStore.ts

./styles:
spa-tactical.css

./types:
unitConfig.ts

./utils:
assetAlphaProcessor.ts  groupingColors.ts        unitFormatting.ts
colorUtils.ts           imageOptimize.ts         unitStatModifiers.ts
envRenderer.ts          mediaUrl.ts
fullscreen.ts           pilotFleetValidation.ts
blacc@blacc-Inspiron-7570:~/Documents/space_pirates_arena/src$ 


