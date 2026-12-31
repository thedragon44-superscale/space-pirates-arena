package main

import (
	"log"
	"net/http"
	"os"
	"strings"

	"space-pirates-arena-server/internal/api"
	"space-pirates-arena-server/internal/auth"
	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/diagnostics"
	"space-pirates-arena-server/internal/game/spacePiratesArena"
)

func main() {
	db.LoadDotEnv()
	auth.InitSecret()
	db.InitDB()

	if err := db.LoadEnvCache(); err != nil {
		log.Printf("⚠️ Failed to load Environment Blueprint cache: %v", err)
	}
	if err := db.LoadSPAConfigCache(); err != nil {
		log.Printf("⚠️ Failed to load Space Pirate's Arena config cache: %v", err)
	}
	if err := db.LoadLoreAICache(); err != nil {
		log.Printf("⚠️ Failed to load Lore & AI Commander cache: %v", err)
	}
	if err := db.LoadCampaignCache(); err != nil {
		log.Printf("⚠️ Failed to load Campaign & Narrative cache: %v", err)
	}
	if err := db.LoadLoginShowcaseCache(); err != nil {
		log.Printf("⚠️ Failed to load Login Showcase cache: %v", err)
	}

	// --- WEBSOCKET ROUTES ---

	// Dedicated pure-FlatBuffers WebSocket route for Space Pirate's Arena (PvE/PvP 2-4 seats)
	http.HandleFunc("/ws/arena/space-pirates", spacePiratesArena.HandleArenaWS)
	// Dedicated E2EE Direct Messaging WebSocket route (short-lived single-use ticket auth, isolated from 60Hz loop)
	http.HandleFunc("/ws/comms", api.CommsWSHandler)

	// --- AUTH & PLAYER SESSION ROUTES ---

	http.HandleFunc("/api/login", api.LoginHandler)
	http.HandleFunc("/api/register", api.RegisterHandler)
	http.HandleFunc("/api/me", api.GetMeHandler)
	http.HandleFunc("/api/public/login-showcase", api.GetPublicLoginShowcaseHandler)
	http.HandleFunc("/api/admin/login-showcase", api.AdminLoginShowcaseHandler)
	http.HandleFunc("/api/admin/players", api.AdminListPlayersHandler)
	http.HandleFunc("/api/admin/players/create", api.AdminCreatePlayerHandler)
	http.HandleFunc("/api/admin/players/update", api.AdminUpdatePlayerHandler)
	http.HandleFunc("/api/admin/players/password", api.AdminRotatePasswordHandler)
	http.HandleFunc("/api/admin/password-schema", api.AdminPasswordSchemaHandler)
	http.HandleFunc("/api/admin/dev-authors", api.AdminListDevAuthorsHandler)

	// --- SPACE PIRATE'S ARENA ROUTES ---

	http.HandleFunc("/api/arena/sp/config", api.GetSPAConfigHandler)
	http.HandleFunc("/api/arena/sp/modes", api.GetSPAGameModesHandler)
	http.HandleFunc("/api/arena/sp/loadouts", api.GetSPALoadoutsHandler)
	http.HandleFunc("/api/arena/sp/loadouts/save", api.SaveSPALoadoutHandler)
	http.HandleFunc("/api/arena/sp/rooms", api.ListSPARoomsHandler)
	http.HandleFunc("/api/arena/sp/rooms/create", api.CreateSPARoomHandler)
	http.HandleFunc("/api/arena/sp/rooms/close", api.CloseSPARoomHandler)
	http.HandleFunc("/api/arena/sp/practice/sandbox-bundle", api.GetPracticeSandboxBundleHandler)
	http.HandleFunc("/api/arena/sp/lore-ai", api.SPALoreAISnapshotHandler)
	http.HandleFunc("/api/arena/sp/cosmetics/catalog", api.GetSPACosmeticsCatalogHandler)
	http.HandleFunc("/api/arena/sp/cosmetics/kits", api.GetSPACosmeticKitsHandler)
	http.HandleFunc("/api/arena/sp/cosmetics/me", api.GetMySPACosmeticsHandler)
	http.HandleFunc("/api/arena/sp/cosmetics/equip", api.EquipSPACosmeticLoadoutHandler)
	http.HandleFunc("/api/arena/sp/cosmetics/grant", api.GrantSPACosmeticHandler)
	http.HandleFunc("/api/arena/sp/bgm-tracks", api.GetPublicBgmTracksHandler)
	http.HandleFunc("/api/arena/sp/sfx-bank", api.GetPublicSfxBankHandler)
	http.HandleFunc("/api/arena/sp/pilots/catalog", api.GetPilotCatalogHandler)
	http.HandleFunc("/api/arena/sp/fleet/pilots", api.PlayerFleetPilotsHandler)
	http.HandleFunc("/api/arena/sp/pilots/inventory", api.GetPlayerPilotInventoryHandler)
	http.HandleFunc("/api/arena/sp/pilots/packs/open", api.OpenPilotPackHandler)
	http.HandleFunc("/api/arena/sp/pilots/dismantle", api.DismantlePilotDuplicatesHandler)
	http.HandleFunc("/api/arena/sp/pilots/evolve", api.EvolvePilotHandler)

	// --- CAMPAIGN & NARRATIVE RUNTIME ROUTES ---

	http.HandleFunc("/api/campaign/runtime", api.GetCampaignRuntimeHandler)
	http.HandleFunc("/api/campaign/loadouts", api.SavePlayerCampaignLoadoutHandler)
	http.HandleFunc("/api/campaign/missions/launch", api.LaunchCampaignMissionHandler)
	http.HandleFunc("/api/campaign/rooms/result", api.GetCampaignRoomResultHandler)

	// --- CAMPAIGN BUILDER ADMIN ROUTES (GATED: HOUSE_ADMIN + AUTHORING FLAG) ---

	http.HandleFunc("/api/admin/campaign/snapshot", api.AdminCampaignSnapshotHandler)
	http.HandleFunc("/api/admin/campaign/character", api.AdminCampaignCharacterHandler)
	http.HandleFunc("/api/admin/campaign/expression", api.AdminCampaignExpressionHandler)
	http.HandleFunc("/api/admin/campaign/cutscene", api.AdminCampaignCutsceneHandler)
	http.HandleFunc("/api/admin/campaign/cutscene/clone-draft", api.AdminCampaignCutsceneCloneDraftHandler)
	http.HandleFunc("/api/admin/campaign/cutscene/sandbox", api.AdminCampaignCutsceneSandboxHandler)
	http.HandleFunc("/api/admin/campaign/cutscene/publish", api.AdminCampaignCutscenePublishHandler)
	http.HandleFunc("/api/admin/campaign/cutscene/deactivate", api.AdminCampaignCutsceneDeactivateHandler)
	http.HandleFunc("/api/admin/campaign/bark", api.AdminCampaignBarkHandler)
	http.HandleFunc("/api/admin/campaign/campaign", api.AdminCampaignHandler)
	http.HandleFunc("/api/admin/campaign/mission", api.AdminCampaignMissionHandler)
	http.HandleFunc("/api/admin/campaign/mission/clone-draft", api.AdminCampaignMissionCloneDraftHandler)
	http.HandleFunc("/api/admin/campaign/mission/sandbox", api.AdminCampaignMissionSandboxHandler)
	http.HandleFunc("/api/admin/campaign/mission/publish", api.AdminCampaignMissionPublishHandler)
	http.HandleFunc("/api/admin/campaign/mission/deactivate", api.AdminCampaignMissionDeactivateHandler)
	http.HandleFunc("/api/admin/campaign/media", api.AdminCampaignMediaHandler)

	// --- NARRATIVE MEDIA REGISTRY & STATIC ASSET SERVER ---

	http.HandleFunc("/assets/narrative/", api.NarrativeAssetsStaticHandler)
	http.HandleFunc("/api/admin/narrative/assets/upload", api.AdminUploadNarrativeAssetHandler)
	http.HandleFunc("/api/admin/narrative/assets", api.AdminListNarrativeAssetsHandler)
	http.HandleFunc("/api/admin/narrative/assets/", api.AdminNarrativeAssetByIDHandler)
	http.HandleFunc("/api/admin/arena/sp/sfx-binding", api.AdminSfxBindingHandler)

	// --- SPACE PIRATE'S ARENA ADMIN ROUTES (HOUSE_ADMIN ONLY) ---

	http.HandleFunc("/api/admin/arena/sp/config", api.AdminGetSPAConfigHandler)
	http.HandleFunc("/api/admin/arena/sp/ruleset", api.AdminUpdateSPARulesetHandler)
	http.HandleFunc("/api/admin/arena/sp/ruleset/clone-draft", api.AdminSPARulesetCloneDraftHandler)
	http.HandleFunc("/api/admin/arena/sp/ruleset/sandbox", api.AdminSPARulesetSandboxHandler)
	http.HandleFunc("/api/admin/arena/sp/ruleset/publish", api.AdminSPARulesetPublishHandler)
	http.HandleFunc("/api/admin/arena/sp/ruleset/deactivate", api.AdminSPARulesetDeactivateHandler)
	http.HandleFunc("/api/admin/arena/sp/ruleset/activate", api.AdminActivateSPARulesetHandler)
	http.HandleFunc("/api/admin/arena/sp/resource", api.AdminUpdateSPAResourceHandler)
	http.HandleFunc("/api/admin/arena/sp/unit", api.AdminSPAUnitHandler)
	http.HandleFunc("/api/admin/arena/sp/unit/clone-draft", api.AdminSPAUnitCloneDraftHandler)
	http.HandleFunc("/api/admin/arena/sp/unit/sandbox", api.AdminSPAUnitSandboxHandler)
	http.HandleFunc("/api/admin/arena/sp/unit/publish", api.AdminSPAUnitPublishHandler)
	http.HandleFunc("/api/admin/arena/sp/unit/deactivate", api.AdminSPAUnitDeactivateHandler)
	http.HandleFunc("/api/admin/arena/sp/preset", api.AdminSPAAIPresetHandler)
	http.HandleFunc("/api/admin/arena/sp/mode", api.AdminSPAGameModeHandler)
	http.HandleFunc("/api/admin/arena/sp/mode/clone-draft", api.AdminSPAGameModeCloneDraftHandler)
	http.HandleFunc("/api/admin/arena/sp/mode/sandbox", api.AdminSPAGameModeSandboxHandler)
	http.HandleFunc("/api/admin/arena/sp/mode/publish", api.AdminSPAGameModePublishHandler)
	http.HandleFunc("/api/admin/arena/sp/mode/deactivate", api.AdminSPAGameModeDeactivateHandler)
	http.HandleFunc("/api/admin/arena/sp/map-pool", api.MapEnvSpawnPoolHandler)
	http.HandleFunc("/api/admin/arena/sp/map-floating", api.UpdateMapFloatingSettingsHandler)
	http.HandleFunc("/api/admin/maps/publish", api.PublishMapHandler)
	http.HandleFunc("/api/admin/maps/deactivate", api.AdminDeactivateMapHandler)
	http.HandleFunc("/api/admin/env/blueprints/publish", api.PublishEnvBlueprintHandler)
	http.HandleFunc("/api/admin/env/blueprints/deactivate", api.AdminDeactivateBlueprintHandler)
	http.HandleFunc("/api/admin/arena/sp/lore/planet", api.AdminLorePlanetHandler)
	http.HandleFunc("/api/admin/arena/sp/lore/nation", api.AdminLoreNationHandler)
	http.HandleFunc("/api/admin/arena/sp/lore/navy", api.AdminLoreNavyHandler)
	http.HandleFunc("/api/admin/arena/sp/lore/rank", api.AdminLoreNavalRankHandler)
	http.HandleFunc("/api/admin/arena/sp/commanders", api.AdminSPAAICommanderHandler)
	http.HandleFunc("/api/admin/arena/sp/cosmetics/kits", api.AdminSPACosmeticKitsHandler)
	http.HandleFunc("/api/admin/arena/sp/cosmetics/kits/", api.AdminSPACosmeticKitByIDHandler)
	http.HandleFunc("/api/admin/arena/sp/pilots/catalog", api.AdminPilotCatalogHandler)
	http.HandleFunc("/api/admin/arena/sp/pilots", api.AdminPilotsHandler)
	http.HandleFunc("/api/admin/arena/sp/pilots/clone-draft", api.AdminPilotCloneDraftHandler)
	http.HandleFunc("/api/admin/arena/sp/pilots/sandbox", api.AdminPilotSandboxHandler)
	http.HandleFunc("/api/admin/arena/sp/pilots/publish", api.AdminPilotPublishHandler)
	http.HandleFunc("/api/admin/arena/sp/pilots/deactivate", api.AdminPilotDeactivateHandler)
	http.HandleFunc("/api/admin/arena/sp/pilots/batch", api.AdminPilotBatchHandler)
	http.HandleFunc("/api/admin/arena/sp/pilots/ranks", api.AdminPilotRanksHandler)
	http.HandleFunc("/api/admin/arena/sp/pilots/doctrines", api.AdminPilotDoctrinesHandler)
	http.HandleFunc("/api/admin/arena/sp/pilots/skills", api.AdminPilotSkillsHandler)
	http.HandleFunc("/api/admin/arena/sp/pilots/perks", api.AdminPilotPerksHandler)
	http.HandleFunc("/api/admin/arena/sp/pilots/evo", api.AdminPilotEvoHandler)
	http.HandleFunc("/api/admin/arena/sp/pilots/packs", api.AdminPilotPacksHandler)
	http.HandleFunc("/api/admin/arena/sp/pilots/dismantle-yields", api.AdminPilotDismantleYieldsHandler)
	http.HandleFunc("/api/admin/arena/sp/pilots/inventory", api.AdminPlayerPilotInventoryHandler)

	// --- ENVIRONMENT BLUEPRINT & ARENA MAP ROUTES ---

	http.HandleFunc("/api/env/blueprints", api.EnvBlueprintsHandler)
	http.HandleFunc("/api/env/blueprints/clone-draft", api.CloneEnvBlueprintDraftHandler)
	http.HandleFunc("/api/env/blueprints/sandbox", api.EnvBlueprintSandboxHandler)
	http.HandleFunc("/api/env/placements", api.EnvPlacementsHandler)
	http.HandleFunc("/api/maps", api.UniversalMapsHandler)
	http.HandleFunc("/api/maps/clone-draft", api.CloneMapDraftHandler)
	http.HandleFunc("/api/maps/sandbox", api.MapSandboxHandler)
	http.HandleFunc("/api/map-detail", api.UniversalMapDetailHandler)

	// --- DIAGNOSTICS & TELEMETRY ROUTES ---

	http.HandleFunc("/api/diagnostics/ping", api.DiagnosticsPingHandler)
	http.HandleFunc("/api/diagnostics/telemetry", api.AdminDiagnosticsTelemetryHandler)

	// --- SPACE BUCKS WALLET & STRIPE TOP-UP ROUTES ---

	http.HandleFunc("/api/wallet/me", api.GetMyWalletHandler)
	http.HandleFunc("/api/wallet/bundles", api.GetSpaceBucksBundlesHandler)
	http.HandleFunc("/api/wallet/topups", api.GetMyTopupOrdersHandler)
	http.HandleFunc("/api/wallet/topup/stripe-session", api.CreateSpaceBucksStripeSessionHandler)
	http.HandleFunc("/api/webhooks/stripe", api.StripeWebhookHandler)
	http.HandleFunc("/api/admin/wallet/adjust", api.SuperAdminAdjustWalletHandler)
	http.HandleFunc("/api/admin/wallet/player", api.SuperAdminPlayerWalletHandler)
	http.HandleFunc("/api/admin/wallet/bundles", api.SuperAdminSpaceBucksBundlesHandler)
	http.HandleFunc("/api/admin/wallet/topups", api.SuperAdminTopupOrdersHandler)

	// --- PILOT & CARD PACK STOREFRONT ROUTES ---

	http.HandleFunc("/api/store/listings", api.ListStoreListingsHandler)
	http.HandleFunc("/api/store/listings/", api.GetStoreListingBySKUHandler)
	http.HandleFunc("/api/store/cart", api.StoreCartHandler)
	http.HandleFunc("/api/store/cart/sync", api.StoreCartHandler)
	http.HandleFunc("/api/store/cart/merge", api.StoreCartHandler)
	http.HandleFunc("/api/store/promos/validate", api.ValidateStorePromoHandler)
	http.HandleFunc("/api/store/checkout", api.StoreCheckoutHandler)
	http.HandleFunc("/api/store/orders", api.ListMyStoreOrdersHandler)
	http.HandleFunc("/api/store/orders/", api.GetStoreOrderByIDHandler)
	http.HandleFunc("/api/admin/store/listings", api.AdminStoreListingsHandler)
	http.HandleFunc("/api/admin/store/listings/featured", api.AdminStoreFeaturedListingHandler)
	http.HandleFunc("/api/admin/store/promos", api.AdminStorePromosHandler)
	http.HandleFunc("/api/admin/store/orders", api.AdminStoreOrdersHandler)

	// --- FLEET COMMS: E2EE DMs, STANDARD TLS DMs, FRIENDS, PARTIES & GROUPS ---

	http.HandleFunc("/api/e2ee/keys", api.E2EEKeysHandler)
	http.HandleFunc("/api/e2ee/keys/", api.E2EEKeysSubpathHandler)
	http.HandleFunc("/api/ws/ticket", api.MintWSTicketHandler)
	http.HandleFunc("/api/comms/inbox", api.CommsInboxHandler)
	http.HandleFunc("/api/comms/unread", api.CommsUnreadHandler)
	http.HandleFunc("/api/comms/users", api.CommsUsersHandler)
	http.HandleFunc("/api/comms/conversations/", api.CommsConversationsHandler)
	http.HandleFunc("/api/comms/settings", api.CommsSettingsHandler)
	http.HandleFunc("/api/comms/friends", api.CommsFriendsHandler)
	http.HandleFunc("/api/comms/friends/", api.CommsFriendsSubpathHandler)
	http.HandleFunc("/api/comms/blocks/", api.CommsBlocksSubpathHandler)
	http.HandleFunc("/api/comms/dm/", api.CommsDirectChannelHandler)
	http.HandleFunc("/api/comms/party", api.CommsPartyHandler)
	http.HandleFunc("/api/comms/channels", api.CommsChannelsHandler)
	http.HandleFunc("/api/comms/channels/", api.CommsChannelsSubpathHandler)
	http.HandleFunc("/api/comms/invites", api.CommsInvitesHandler)
	http.HandleFunc("/api/comms/invites/", api.CommsInvitesSubpathHandler)
	http.HandleFunc("/api/comms/reactions", api.CommsReactionsHandler)

	listenAddr := strings.TrimSpace(os.Getenv("SERVER_ADDR"))
	if listenAddr == "" {
		port := strings.TrimSpace(os.Getenv("PORT"))
		if port == "" {
			port = "8080"
		}
		listenAddr = ":" + strings.TrimPrefix(port, ":")
	}

	log.Printf("🏴‍☠️ Space Pirate's Arena Server running on %s", listenAddr)
	log.Fatal(http.ListenAndServe(listenAddr, diagnostics.InstrumentHTTP(api.CompressHTTP(http.DefaultServeMux))))
}
