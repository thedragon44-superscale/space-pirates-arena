# Unused files (7)
**src/components/common/LoadingIndicator.tsx**          
**src/components/common/TacticalSelect.tsx**            
src/components/common/VariableInfoModal.tsx         
src/components/spacePiratesArena/ArenaDeployDeck.tsx
src/components/spacePiratesArena/ArenaSeatsHUD.tsx  
src/constants/variableDocs.ts                       
src/generated/space_pirates_arena_generated.ts      
# Unused dependencies (2)
@tauri-apps/api            package.json:22:6
@tauri-apps/plugin-opener  package.json:23:6
Unlisted binaries (1)
flatc  package.json
Unused exports (48)
IconCasino                            …components/common/TacticalIcons.tsx:23:14
IconCrosshair                         …components/common/TacticalIcons.tsx:30:14
IconFlask                             …components/common/TacticalIcons.tsx:41:14
IconHangar                            …components/common/TacticalIcons.tsx:57:14
IconWallet                            …components/common/TacticalIcons.tsx:77:14
IconVolume                            …omponents/common/TacticalIcons.tsx:193:14
IconVolumeOff                         …omponents/common/TacticalIcons.tsx:201:14
PLACEMENT_COMPONENT_KINDS             …uilder/blueprints/componentMeta.ts:106:14
DEFAULT_SERVER_HOST                   src/config.ts:8:14                        
DEFAULT_SERVER_PORT                   src/config.ts:10:14                       
normalizeApiBaseUrl         function  src/config.ts:47:17                       
getCardinalSeat             function  src/config/arenaSeats.ts:64:17            
getCardinalSpawnPoints      function  src/config/arenaSeats.ts:78:17            
MATCH_DIALOGUE_STORAGE_KEY            src/config/settingsStore.ts:16:14         
liveTemplatesRef                      src/hooks/useUnitTemplates.ts:25:14       
updateLiveTemplate          function  src/hooks/useUnitTemplates.ts:145:17      
revertUnitTemplate          function  src/hooks/useUnitTemplates.ts:164:17      
saveUnitTemplateToDB        function  src/hooks/useUnitTemplates.ts:180:23      
getModifiedFields           function  src/hooks/useUnitTemplates.ts:207:17      
useUnitTemplates            function  src/hooks/useUnitTemplates.ts:232:17      
CardinalSeat                          src/parsers/spacePiratesArenaCodec.ts:34:3
ClientActionType                      src/parsers/spacePiratesArenaCodec.ts:35:3
EnvComponentKind                      src/parsers/spacePiratesArenaCodec.ts:37:3
EnvObjectType                         src/parsers/spacePiratesArenaCodec.ts:38:3
encodeSPAClientAction       function  …/parsers/spacePiratesArenaCodec.ts:559:17
COMMAND_BASE_PRESETS                  src/renderer/commandBasePresets.ts:24:14  
normalizeCommandBasePreset  function  src/renderer/commandBasePresets.ts:39:17  
getInterpolatedUnitById     function  src/renderer/interpolation.ts:119:17      
NORMAL_MANIFEST                       src/renderer/spriteRegistry.ts:72:14      
UNIT_SPRITE_SIZES                     src/renderer/spriteRegistry.ts:120:14     
UNIT_ROTATION_OFFSETS                 src/renderer/spriteRegistry.ts:152:14     
UNIT_HITBOX_RADII                     src/renderer/spriteRegistry.ts:327:14     
screenToWorld               function  src/renderer/viewportCamera.ts:78:17      
worldToScreen               function  src/renderer/viewportCamera.ts:92:17      
hitTestUnits                function  src/renderer/viewportCamera.ts:122:17     
compileShader               function  src/renderer/webgl2/glUtils.ts:62:17      
adminUploadCampaignMedia    function  src/services/campaignAdminService.ts:61:23
fetchMapEnvPlacements       function  src/services/envService.ts:359:23         
saveMapEnvPlacements        function  src/services/envService.ts:368:23         
computeSPABattalionCost     function  src/services/spaService.ts:252:17         
adminSaveSPAAIPreset        function  src/services/spaService.ts:531:23         
adminDeleteSPAAIPreset      function  src/services/spaService.ts:545:23         
adminListPlayers            function  src/services/walletService.ts:111:23      
drawEnvObject               function  src/utils/envRenderer.ts:132:17           
drawStealthRing             function  src/utils/envRenderer.ts:437:17           
drawEnvObjectsOnRadar       function  src/utils/envRenderer.ts:454:17           
BATTALION_BORDERS                     src/utils/groupingColors.ts:113:14        
getGroupingStyle                      src/utils/groupingColors.ts:119:14        
# Unused exported types (50)
PlayVoiceOptions              interface  src/audio/narrativeAudio.ts:11:18      
VoicePlaybackHandle           interface  src/audio/narrativeAudio.ts:19:18      
SPBgmTrack                    type       src/audio/spacePiratesAudio.ts:7:13    
SpacePiratesArenaRulesConfig  interface  …/SpacePiratesArenaRulesModal.tsx:18:18
FloatingWindowAnchor          type       …ponents/common/FloatingWindow.tsx:5:13
MenuHeaderAccent              type       …/components/common/MenuHeader.tsx:6:13
MenuBackdropTint              type       …ents/common/MenuSpaceBackdrop.tsx:7:13
CardinalSeatKey               type       src/config/arenaSeats.ts:5:13          
RendererMode                  type       src/config/settingsStore.ts:5:13       
ResolutionScale               type       src/config/settingsStore.ts:6:13       
TemplateMap                   type       src/hooks/useUnitTemplates.ts:6:13     
SPAVec2                       interface  …arsers/spacePiratesArenaCodec.ts:52:18
SPAQuadrantVitals             interface  …arsers/spacePiratesArenaCodec.ts:57:18
SPAProjectileSnapshot         interface  …arsers/spacePiratesArenaCodec.ts:95:18
SPACryoCloudSnapshot          interface  …rsers/spacePiratesArenaCodec.ts:104:18
SPACargoDropSnapshot          interface  …rsers/spacePiratesArenaCodec.ts:114:18
SPAEnvComponentSnapshot       interface  …rsers/spacePiratesArenaCodec.ts:124:18
SPAEnvObjectSnapshot          interface  …rsers/spacePiratesArenaCodec.ts:136:18
SPAArenaEventSnapshot         interface  …rsers/spacePiratesArenaCodec.ts:185:18
SPAClientActionParams         interface  …rsers/spacePiratesArenaCodec.ts:243:18
CommandBasePresetKey          type       src/renderer/commandBasePresets.ts:6:13
CommandBasePresetMeta         interface  …c/renderer/commandBasePresets.ts:18:18
Vec2                          interface  src/renderer/viewportCamera.ts:4:18    
FitPadding                    interface  src/renderer/viewportCamera.ts:9:18    
RenderStarDot                 interface  src/renderer/viewportRenderer.ts:13:18 
RenderUnitUmbrellaArc         interface  src/renderer/viewportRenderer.ts:127:18
RenderUnitRing                interface  src/renderer/viewportRenderer.ts:133:18
RenderUnitRangeCircle         interface  src/renderer/viewportRenderer.ts:143:18
RenderUnitBar                 interface  src/renderer/viewportRenderer.ts:149:18
RenderUnitShieldArcs          interface  src/renderer/viewportRenderer.ts:166:18
RenderHarvesterOverlay        interface  src/renderer/viewportRenderer.ts:174:18
RenderProjectileKind          type       src/renderer/viewportRenderer.ts:217:13
SemanticTriggerKey            type       src/services/campaignService.ts:40:13  
MissionOverrides              interface  src/services/campaignService.ts:119:18 
PlayerMissionProgress         interface  src/services/campaignService.ts:155:18 
PlayerUnlockedClass           interface  src/services/campaignService.ts:162:18 
MissionBestScore              interface  src/services/campaignService.ts:169:18 
SPResourceTier                type       src/services/envService.ts:5:13        
EnvImpactProfile              interface  src/services/envService.ts:59:18       
HydratedMapPlacement          interface  src/services/mapService.ts:5:18        
MapSeatAnchor                 interface  src/services/mapService.ts:11:18       
SPABattalionStance            type       src/services/spaService.ts:28:13       
SPABattalionComp              interface  src/services/spaService.ts:172:18      
SPAAIPreset                   interface  src/services/spaService.ts:191:18      
PlayerRole                    type       src/services/walletService.ts:5:13     
UnitTemplateOverride          interface  src/types/unitConfig.ts:79:18          
UnitGroupingPayload           interface  src/types/unitConfig.ts:85:18          
ConfigTabType                 type       src/types/unitConfig.ts:93:13          
RenderableEnvComponent        interface  src/utils/envRenderer.ts:42:18         
GroupStyle                    interface  src/utils/groupingColors.ts:3:18       
# Unused exported enum members (4)
North  CardinalSeat  src/generated/space-pirates-arena/cardinal-seat.ts:4:3
South  CardinalSeat  src/generated/space-pirates-arena/cardinal-seat.ts:5:3
East   CardinalSeat  src/generated/space-pirates-arena/cardinal-seat.ts:6:3
West   CardinalSeat  src/generated/space-pirates-arena/cardinal-seat.ts:7:3

