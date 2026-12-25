blacc@blacc-Inspiron-7570:~/Documents/space_pirates_arena/backend$ ls -R
.:
backendArchitecture.md  go.mod    migrations
cmd                     go.sum    server
dbArchitecture.md       internal  unit_templates.md

./cmd:
server

./cmd/server:
main.go

./internal:
api  auth  db  diagnostics  game  generated  models

./internal/api:
auth_handlers.go                 narrative_assets_handlers.go
campaign_handlers.go             narrative_assets_test.go
comms_social_handlers.go         narrative_audio_optimize.go
diagnostics_handlers.go          narrative_storage.go
e2ee_handlers.go                 pilot_admin_handlers.go
e2ee_handlers_test.go            pilot_ccg_handlers.go
e2ee_hub.go                      pilot_player_handlers.go
env_handlers.go                  rate_limit.go
http_opt.go                      spa_handlers.go
login_showcase_handlers.go       store_handlers.go
login_showcase_handlers_test.go  store_handlers_test.go
lore_ai_handlers.go              template_handlers.go
media_service.go                 ui_kit_handlers.go
media_service_test.go            ui_kit_handlers_test.go

./internal/auth:
password_gen.go  password_gen_test.go  token.go  token_test.go

./internal/db:
auth_db.go               env.go                     pilot_db.go
campaign_db.go           login_showcase_db.go       pilot_validation_test.go
comms_social_db.go       login_showcase_db_test.go  postgres.go
comms_social_db_test.go  lore_ai_db.go              spa_db.go
e2ee_db.go               narrative_assets_db.go     store_db.go
e2ee_db_test.go          pilot_ccg_db.go            store_db_test.go
env_db.go                pilot_ccg_test.go          ui_kit_db.go

./internal/diagnostics:
diagnostics.go

./internal/game:
envphysics  spacePiratesArena

./internal/game/envphysics:
physics.go  types.go  world.go  world_test.go

./internal/game/spacePiratesArena:
spa_ai_commander.go  spa_env_physics.go       spa_room.go
spa_ai.go            spa_harvester_nav.go     spa_room_test.go
spa_codec.go         spa_multiplayer_test.go  spa_test_helpers_test.go
spa_comms.go         spa_pilot_brain.go       spa_types.go
spa_comms_test.go    spa_pilot_brain_test.go  spa_world.go

./internal/generated:
SpacePiratesArena

./internal/generated/SpacePiratesArena:
AIDifficulty.go       ResourceType.go          SPACompactUnit.go
ArenaEventKind.go     SeatKind.go              SPACryoCloud.go
CardinalSeat.go       Shields.go               SPAEnvComponent.go
ClientActionType.go   SkirmishMode.go          SPAEnvObject.go
EliminationReason.go  SnapshotKind.go          SPAEnvPose.go
EnvComponentKind.go   SPAArenaEvent.go         SPAProjectile.go
EnvObjectType.go      SPACargoDrop.go          SPASeatState.go
FlagshipNavMode.go    SPAClientAction.go       SPAServerState.go
Hull.go               SPACommsEvent.go         SPAUnit.go
MatchPhase.go         SPACompactProjectile.go  Vec2.go
ProjKind.go           SPACompactSeat.go        WinReason.go

./internal/models:
auth_structs.go  login_showcase.go       spa.go
campaign.go      lore_ai.go              store.go
comms_social.go  pilot.go                structs.go
e2ee.go          spa_dev_tuning.go       ui_kit.go
env_structs.go   spa_dev_tuning_test.go  unit_stat_modifiers.go

./migrations:
001_spa_schema.sql
002_spa_seed_merged.sql
003_campaign_narrative_schema.sql
004_campaign_beta_seed.sql
005_narrative_assets.sql
006_expression_framing.sql
007_square_arena_maps.sql
008_squad_only_ai_commanders.sql
009_widescreen_arena_maps.sql
010_map_seat_anchors.sql
011_skirmish_modes_and_command_bases.sql
012_ai_commander_flagship_nav_triggers.sql
013_spa_unit_size_px.sql
014_spa_unit_regen_and_healing.sql
015_commander_portrait_path.sql
016_super_admin_and_dev_tester_roles.sql
017_admin_account_management.sql
018_commander_portrait_framing.sql
019_ruleset_bgm_track.sql
020_spa_harvester_global_tuning.sql
021_spa_map_driven_doctrines.sql
022_spa_base_defense_and_cargo_box.sql
023_spa_game_modes.sql
024_spa_game_modes_explicit_rules.sql
025_spa_base_doctrine.sql
026_user_owned_maps_and_blueprints.sql
027_spa_cosmetics.sql
028_narrative_asset_thumbnails.sql
029_narrative_sfx_category.sql
030_spa_pilot_system.sql
031_spa_pilot_ccg_economy.sql
032_pilot_card_assets_and_rank_symbols.sql
033_pilot_unit_stat_modifiers.sql
034_spa_resources_image_and_extensibility.sql
035_pilot_portrait_framing.sql
036_pilot_pack_modes_and_guarantees.sql
037_wallet_and_storefront.sql
038_e2ee_messaging.sql
039_spa_drone_fallback_behaviors.sql
040_spa_officer_doctrine_expansion.sql
041_fleet_comms_social.sql
042_spa_render_delay_bounds.sql
043_spa_ai_unification_and_catalog_prune.sql
044_spa_pilot_cosmetic_kits.sql
045_player_campaign_loadouts.sql
046_spa_cosmetic_kit_v2.sql
047_cutscene_music_track_text.sql
048_login_showcase_config.sql
049_spa_dev_tuning_config.sql
050_ui_kits.sql
051_ui_kit_layout_overrides.sql
052_ui_kit_theme_and_elements.sql
053_spa_cosmetic_kit_textile_patterns.sql
blacc@blacc-Inspiron-7570:~/Documents/space_pirates_arena/backend$ 


