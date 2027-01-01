package db

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"space-pirates-arena-server/internal/models"
)

// --- Admin Pack Config CRUD, Dismantle Yields & Per-Account Pilot/Pack Grants ---

// ListAllPilotPackConfigsAndYields returns all pack configs (including disabled) and dismantle yields for Admin.
func ListAllPilotPackConfigsAndYields() ([]models.PilotPackConfig, map[string]models.PilotDismantleYield, error) {
	if Conn == nil {
		return nil, nil, fmt.Errorf("database connection not initialized")
	}
	return queryPackConfigsAndYields(true)
}

func isValidPackSlug(slug string) bool {
	if slug == "" || len(slug) > 64 {
		return false
	}
	for _, ch := range slug {
		if !((ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch == '_' || ch == '-') {
			return false
		}
	}
	return true
}

// ValidatePilotPackConfig normalizes and validates an admin PilotPackConfig against cat.
func ValidatePilotPackConfig(cfg *models.PilotPackConfig, cat models.PilotCatalogSnapshot) error {
	if cfg == nil {
		return fmt.Errorf("pack config is required")
	}
	cfg.PackSlug = strings.ToLower(strings.TrimSpace(cfg.PackSlug))
	cfg.DisplayName = strings.TrimSpace(cfg.DisplayName)
	cfg.Description = strings.TrimSpace(cfg.Description)
	if !isValidPackSlug(cfg.PackSlug) {
		return fmt.Errorf("packSlug must be 1-64 lowercase letters, digits, underscores, or hyphens")
	}
	if cfg.DisplayName == "" {
		return fmt.Errorf("displayName is required")
	}

	cfg.PackMode = strings.TrimSpace(cfg.PackMode)
	if cfg.PackMode == "" {
		cfg.PackMode = "weighted_random"
	}
	if cfg.PackMode != "curated" && cfg.PackMode != "weighted_random" && cfg.PackMode != "hybrid" {
		return fmt.Errorf("invalid packMode %q (must be curated, weighted_random, or hybrid)", cfg.PackMode)
	}
	if cfg.CardsPerPack < 0 || cfg.CardsPerPack > 20 {
		return fmt.Errorf("cardsPerPack must be between 0 and 20")
	}
	if cfg.GuaranteedRankCount < 0 || cfg.GuaranteedRankCount > 20 {
		return fmt.Errorf("guaranteedRankCount must be between 0 and 20")
	}
	if cfg.Tier1Grant < 0 || cfg.Tier2Grant < 0 || cfg.Tier3Grant < 0 {
		return fmt.Errorf("crafting grants must be >= 0")
	}
	if cfg.PriceCents < 0 {
		return fmt.Errorf("priceCents must be >= 0")
	}

	// Validate guaranteed pilot IDs
	cleanPilots := make([]int, 0, len(cfg.GuaranteedPilotIDs))
	for _, pid := range cfg.GuaranteedPilotIDs {
		if pid <= 0 {
			return fmt.Errorf("guaranteedPilotIds contains invalid pilot_id %d", pid)
		}
		if _, ok := cat.PilotsByID[pid]; !ok {
			return fmt.Errorf("guaranteedPilotIds references unknown pilot_id %d", pid)
		}
		cleanPilots = append(cleanPilots, pid)
	}
	cfg.GuaranteedPilotIDs = cleanPilots

	// Validate & clean rank weights
	cleanWeights := make(map[string]int)
	totalWeight := 0
	for rk, w := range cfg.RankWeightsJSON {
		if w < 0 {
			return fmt.Errorf("rank weight for %q must be >= 0", rk)
		}
		if w == 0 {
			continue
		}
		if _, ok := cat.RanksBySlug[rk]; !ok {
			return fmt.Errorf("rankWeights references unknown rank %q", rk)
		}
		cleanWeights[rk] = w
		totalWeight += w
	}
	cfg.RankWeightsJSON = cleanWeights

	// Validate guaranteed rank slot
	cfg.GuaranteedRankSlug = strings.TrimSpace(cfg.GuaranteedRankSlug)
	if cfg.GuaranteedRankSlug != "" {
		if _, ok := cat.RanksBySlug[cfg.GuaranteedRankSlug]; !ok {
			return fmt.Errorf("guaranteedRankSlug references unknown rank %q", cfg.GuaranteedRankSlug)
		}
		if cfg.GuaranteedRankCount == 0 {
			cfg.GuaranteedRankCount = 1
		}
	} else {
		cfg.GuaranteedRankCount = 0
		cfg.GuaranteedRankExact = false
	}

	switch cfg.PackMode {
	case "curated":
		if len(cfg.GuaranteedPilotIDs) == 0 {
			return fmt.Errorf("curated pack must include at least one guaranteed pilot")
		}
		cfg.CardsPerPack = 0
		cfg.GuaranteedRankSlug = ""
		cfg.GuaranteedRankCount = 0
		cfg.GuaranteedRankExact = false
	case "weighted_random":
		if cfg.CardsPerPack < 1 {
			return fmt.Errorf("weighted_random pack requires cardsPerPack >= 1")
		}
		if totalWeight <= 0 && (cfg.GuaranteedRankSlug == "" || int(cfg.GuaranteedRankCount) < int(cfg.CardsPerPack)) {
			return fmt.Errorf("weighted_random pack requires positive rank weights")
		}
		if int(cfg.GuaranteedRankCount) > int(cfg.CardsPerPack) {
			cfg.GuaranteedRankCount = cfg.CardsPerPack
		}
	case "hybrid":
		if len(cfg.GuaranteedPilotIDs) == 0 && cfg.CardsPerPack < 1 {
			return fmt.Errorf("hybrid pack requires at least one guaranteed pilot or cardsPerPack >= 1")
		}
		if cfg.CardsPerPack > 0 && totalWeight <= 0 && (cfg.GuaranteedRankSlug == "" || int(cfg.GuaranteedRankCount) < int(cfg.CardsPerPack)) {
			return fmt.Errorf("hybrid pack with random cards requires positive rank weights")
		}
		if cfg.CardsPerPack > 0 && int(cfg.GuaranteedRankCount) > int(cfg.CardsPerPack) {
			cfg.GuaranteedRankCount = cfg.CardsPerPack
		}
	}

	return nil
}

// UpsertPilotPackConfig creates or updates a row in public.spa_pilot_pack_configs.
func UpsertPilotPackConfig(cfg *models.PilotPackConfig) error {
	if Conn == nil {
		return fmt.Errorf("database connection not initialized")
	}
	if err := ValidatePilotPackConfig(cfg, SnapshotPilotCatalog()); err != nil {
		return err
	}

	weightsJSON, err := json.Marshal(cfg.RankWeightsJSON)
	if err != nil {
		return fmt.Errorf("marshal rankWeights: %w", err)
	}
	pilotsJSON, err := json.Marshal(cfg.GuaranteedPilotIDs)
	if err != nil {
		return fmt.Errorf("marshal guaranteedPilotIds: %w", err)
	}

	var gRank interface{}
	if cfg.GuaranteedRankSlug != "" {
		gRank = cfg.GuaranteedRankSlug
	}

	tx, err := Conn.Begin()
	if err != nil {
		return fmt.Errorf("begin upsert spa_pilot_pack_configs (%s): %w", cfg.PackSlug, err)
	}
	defer func() { _ = tx.Rollback() }()

	_, err = tx.Exec(`
		INSERT INTO public.spa_pilot_pack_configs (
			pack_slug, display_name, description, pack_mode,
			cards_per_pack, rank_weights_json, guaranteed_pilot_ids,
			guaranteed_rank_slug, guaranteed_rank_count, guaranteed_rank_exact,
			tier1_grant, tier2_grant, tier3_grant,
			price_cents, is_shop_listed, is_enabled, updated_at
		) VALUES (
			$1, $2, $3, $4,
			$5, $6::jsonb, $7::jsonb,
			$8, $9, $10,
			$11, $12, $13,
			$14, $15, $16, NOW()
		)
		ON CONFLICT (pack_slug) DO UPDATE SET
			display_name          = EXCLUDED.display_name,
			description           = EXCLUDED.description,
			pack_mode             = EXCLUDED.pack_mode,
			cards_per_pack        = EXCLUDED.cards_per_pack,
			rank_weights_json     = EXCLUDED.rank_weights_json,
			guaranteed_pilot_ids  = EXCLUDED.guaranteed_pilot_ids,
			guaranteed_rank_slug  = EXCLUDED.guaranteed_rank_slug,
			guaranteed_rank_count = EXCLUDED.guaranteed_rank_count,
			guaranteed_rank_exact = EXCLUDED.guaranteed_rank_exact,
			tier1_grant           = EXCLUDED.tier1_grant,
			tier2_grant           = EXCLUDED.tier2_grant,
			tier3_grant           = EXCLUDED.tier3_grant,
			price_cents           = EXCLUDED.price_cents,
			is_shop_listed        = EXCLUDED.is_shop_listed,
			is_enabled            = EXCLUDED.is_enabled,
			updated_at            = NOW()
	`, cfg.PackSlug, cfg.DisplayName, cfg.Description, cfg.PackMode,
		cfg.CardsPerPack, string(weightsJSON), string(pilotsJSON),
		gRank, cfg.GuaranteedRankCount, cfg.GuaranteedRankExact,
		cfg.Tier1Grant, cfg.Tier2Grant, cfg.Tier3Grant,
		cfg.PriceCents, cfg.IsShopListed, cfg.IsEnabled)
	if err != nil {
		return fmt.Errorf("upsert spa_pilot_pack_configs (%s): %w", cfg.PackSlug, err)
	}

	// Atomically maintain two-way parity with storefront listings.
	if err := syncPilotPackStoreListingTx(tx, *cfg); err != nil {
		return err
	}
	return tx.Commit()
}

// DeletePilotPackConfig deactivates any linked storefront listing and removes a pack configuration
// atomically by pack_slug, then refreshes CampaignCache.
func DeletePilotPackConfig(packSlug string) error {
	if Conn == nil {
		return fmt.Errorf("database connection not initialized")
	}
	slug := strings.ToLower(strings.TrimSpace(packSlug))
	if slug == "" {
		return fmt.Errorf("packSlug is required")
	}

	tx, err := Conn.Begin()
	if err != nil {
		return fmt.Errorf("begin delete spa_pilot_pack_configs (%s): %w", slug, err)
	}
	defer func() { _ = tx.Rollback() }()

	if _, err := tx.Exec(`
		UPDATE public.store_listings
		   SET is_active = FALSE, updated_at = NOW()
		 WHERE pack_slug = $1
	`, slug); err != nil {
		return fmt.Errorf("deactivate store_listings for pack (%s): %w", slug, err)
	}

	res, err := tx.Exec(`DELETE FROM public.spa_pilot_pack_configs WHERE pack_slug = $1`, slug)
	if err != nil {
		return fmt.Errorf("delete spa_pilot_pack_configs (%s): %w", slug, err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if n == 0 {
		return fmt.Errorf("pack %q not found", slug)
	}

	if err := tx.Commit(); err != nil {
		return err
	}
	if err := LoadCampaignCache(); err != nil {
		return fmt.Errorf("deleted pack %q, but failed to refresh CampaignCache: %w", slug, err)
	}
	return nil
}

// UpsertPilotDismantleYield updates Tier 1-3 dismantle yields for a rank_slug.
func UpsertPilotDismantleYield(y *models.PilotDismantleYield) error {
	if Conn == nil {
		return fmt.Errorf("database connection not initialized")
	}
	if y == nil {
		return fmt.Errorf("dismantle yield payload is required")
	}
	y.RankSlug = strings.TrimSpace(y.RankSlug)
	cat := SnapshotPilotCatalog()
	if _, ok := cat.RanksBySlug[y.RankSlug]; !ok {
		return fmt.Errorf("unknown rankSlug %q", y.RankSlug)
	}
	if y.Tier1Yield < 0 || y.Tier2Yield < 0 || y.Tier3Yield < 0 {
		return fmt.Errorf("dismantle yields must be >= 0")
	}
	_, err := Conn.Exec(`
		INSERT INTO public.spa_pilot_dismantle_yields (
			rank_slug, tier1_yield, tier2_yield, tier3_yield, updated_at
		) VALUES ($1, $2, $3, $4, NOW())
		ON CONFLICT (rank_slug) DO UPDATE SET
			tier1_yield = EXCLUDED.tier1_yield,
			tier2_yield = EXCLUDED.tier2_yield,
			tier3_yield = EXCLUDED.tier3_yield,
			updated_at  = NOW()
	`, y.RankSlug, y.Tier1Yield, y.Tier2Yield, y.Tier3Yield)
	if err != nil {
		return fmt.Errorf("upsert spa_pilot_dismantle_yields (%s): %w", y.RankSlug, err)
	}
	return nil
}

// AdminGrantPlayerPilotInventoryTx atomically grants or adjusts owned pilots, unopened packs,
// and crafting resources for any target player account.
func AdminGrantPlayerPilotInventoryTx(req models.AdminPilotInventoryGrantRequest) (models.PlayerPilotInventory, error) {
	if Conn == nil {
		return models.PlayerPilotInventory{}, fmt.Errorf("database connection not initialized")
	}
	if req.PlayerID <= 0 {
		return models.PlayerPilotInventory{}, fmt.Errorf("valid playerId is required")
	}

	var exists bool
	if err := Conn.QueryRow(`SELECT EXISTS (SELECT 1 FROM public.players WHERE id = $1)`, req.PlayerID).Scan(&exists); err != nil {
		return models.PlayerPilotInventory{}, fmt.Errorf("check player %d: %w", req.PlayerID, err)
	}
	if !exists {
		return models.PlayerPilotInventory{}, fmt.Errorf("player #%d not found", req.PlayerID)
	}

	cat := SnapshotPilotCatalog()

	// Validate referenced pack slugs upfront
	if len(req.PackGrants) > 0 {
		allPacks, _, err := queryPackConfigsAndYields(true)
		if err != nil {
			return models.PlayerPilotInventory{}, err
		}
		knownPacks := make(map[string]bool, len(allPacks))
		for _, pc := range allPacks {
			knownPacks[pc.PackSlug] = true
		}
		for _, pg := range req.PackGrants {
			slug := strings.ToLower(strings.TrimSpace(pg.PackSlug))
			if !knownPacks[slug] {
				return models.PlayerPilotInventory{}, fmt.Errorf("unknown packSlug %q", pg.PackSlug)
			}
		}
	}

	tx, err := Conn.Begin()
	if err != nil {
		return models.PlayerPilotInventory{}, err
	}
	defer func() { _ = tx.Rollback() }()

	if err := ensureStarterPilotsOwnedWithExec(tx, req.PlayerID); err != nil {
		return models.PlayerPilotInventory{}, err
	}

	// 1. Optional "Grant All Enabled Pilots" shortcut
	if req.GrantAllEnabledPilots {
		if _, err := tx.Exec(`
			INSERT INTO public.spa_player_pilots (player_id, pilot_id, owned_count, updated_at)
			SELECT $1, p.pilot_id, 1, NOW()
			  FROM public.spa_pilots p
			 WHERE p.is_enabled = TRUE AND p.is_published = TRUE
			ON CONFLICT (player_id, pilot_id) DO UPDATE SET
				owned_count = GREATEST(public.spa_player_pilots.owned_count, 1),
				updated_at  = NOW()
		`, req.PlayerID); err != nil {
			return models.PlayerPilotInventory{}, fmt.Errorf("grant all enabled pilots: %w", err)
		}
	}

	// 2. Individual pilot grants / count overrides
	for _, g := range req.PilotGrants {
		pilot, ok := cat.PilotsByID[g.PilotID]
		if !ok {
			return models.PlayerPilotInventory{}, fmt.Errorf("unknown pilot_id %d", g.PilotID)
		}

		var curCount int
		err := tx.QueryRow(`
			SELECT owned_count FROM public.spa_player_pilots
			 WHERE player_id = $1 AND pilot_id = $2
			 FOR UPDATE
		`, req.PlayerID, g.PilotID).Scan(&curCount)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return models.PlayerPilotInventory{}, err
		}

		var nextCount int
		if g.SetCount != nil {
			nextCount = *g.SetCount
		} else {
			nextCount = curCount + g.Delta
		}
		if nextCount < 0 {
			nextCount = 0
		}

		if nextCount == 0 {
			if pilot.IsStarter && pilot.IsEnabled {
				return models.PlayerPilotInventory{}, fmt.Errorf("cannot revoke starter pilot %q (#%d) below 1 copy", pilot.Name, pilot.PilotID)
			}
			var isSlotted bool
			if err := tx.QueryRow(`
				SELECT EXISTS (
					SELECT 1 FROM public.spa_player_fleet_pilots
					 WHERE player_id = $1 AND pilot_id = $2
				)
			`, req.PlayerID, g.PilotID).Scan(&isSlotted); err != nil {
				return models.PlayerPilotInventory{}, err
			}
			if isSlotted {
				return models.PlayerPilotInventory{}, fmt.Errorf("cannot revoke pilot %q (#%d) while slotted in player's fleet", pilot.Name, pilot.PilotID)
			}
		}

		if _, err := tx.Exec(`
			INSERT INTO public.spa_player_pilots (player_id, pilot_id, owned_count, updated_at)
			VALUES ($1, $2, $3, NOW())
			ON CONFLICT (player_id, pilot_id) DO UPDATE SET
				owned_count = EXCLUDED.owned_count,
				updated_at  = NOW()
		`, req.PlayerID, g.PilotID, nextCount); err != nil {
			return models.PlayerPilotInventory{}, fmt.Errorf("update pilot %d inventory: %w", g.PilotID, err)
		}
	}

	// 3. Pack grants & crafting resource deltas
	if len(req.PackGrants) > 0 || req.Tier1Delta != 0 || req.Tier2Delta != 0 || req.Tier3Delta != 0 {
		curRes, packs, err := ensurePlayerCraftingRowTx(tx, req.PlayerID)
		if err != nil {
			return models.PlayerPilotInventory{}, err
		}
		for _, pg := range req.PackGrants {
			slug := strings.ToLower(strings.TrimSpace(pg.PackSlug))
			var nextQty int
			if pg.SetCount != nil {
				nextQty = *pg.SetCount
			} else {
				nextQty = packs[slug] + pg.Delta
			}
			if nextQty <= 0 {
				delete(packs, slug)
			} else {
				packs[slug] = nextQty
			}
		}
		curRes.Tier1 = maxInt64(0, curRes.Tier1+req.Tier1Delta)
		curRes.Tier2 = maxInt64(0, curRes.Tier2+req.Tier2Delta)
		curRes.Tier3 = maxInt64(0, curRes.Tier3+req.Tier3Delta)

		packsJSON, _ := json.Marshal(packs)
		if _, err := tx.Exec(`
			UPDATE public.spa_player_crafting_resources
			   SET tier1_qty = $1, tier2_qty = $2, tier3_qty = $3, packs_json = $4::jsonb, updated_at = NOW()
			 WHERE player_id = $5
		`, curRes.Tier1, curRes.Tier2, curRes.Tier3, string(packsJSON), req.PlayerID); err != nil {
			return models.PlayerPilotInventory{}, fmt.Errorf("update player packs/resources: %w", err)
		}
	}

	if err := tx.Commit(); err != nil {
		return models.PlayerPilotInventory{}, err
	}
	return GetPlayerPilotInventory(req.PlayerID)
}
