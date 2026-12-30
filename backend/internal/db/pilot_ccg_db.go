package db

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math/rand"
	"sort"
	"strings"

	"space-pirates-arena-server/internal/models"
)

// ComputeDismantleResult validates excess-duplicate dismantling and calculates Tier 1-3 yields.
// Always preserves at least 1 playable copy of the pilot.
func ComputeDismantleResult(
	ownedCount int,
	quantity int,
	yield models.PilotDismantleYield,
) (remaining int, granted models.CraftingResourceBundle, err error) {
	if quantity <= 0 {
		return ownedCount, models.CraftingResourceBundle{}, fmt.Errorf("dismantle quantity must be >= 1")
	}
	if ownedCount-quantity < 1 {
		return ownedCount, models.CraftingResourceBundle{}, fmt.Errorf(
			"cannot dismantle %d copy(ies): only %d excess duplicate(s) available (must retain 1 playable copy)",
			quantity, maxInt(0, ownedCount-1),
		)
	}
	remaining = ownedCount - quantity
	granted = models.CraftingResourceBundle{
		Tier1: int64(yield.Tier1Yield) * int64(quantity),
		Tier2: int64(yield.Tier2Yield) * int64(quantity),
		Tier3: int64(yield.Tier3Yield) * int64(quantity),
	}
	return remaining, granted, nil
}

// ComputeEvolutionResult validates Permanent Evolution rules:
//   - Blocks evolution into any rank with can_evolve_into = false (Fleet Commanders of any evolvable rank are allowed)
//   - Consumes dupe_cost copies of source_pilot_id and Tier 1-3 crafting resources
//   - Preserves any remaining lower-rank source_pilot_id copies as playable (and requires >= dupe_cost+1 if slotted)
func ComputeEvolutionResult(
	sourceOwned int,
	sourceSlotted bool,
	edge models.PilotEvoEdge,
	targetRank models.PilotRank,
	stock models.CraftingResourceBundle,
) (remainingSource int, consumedRes models.CraftingResourceBundle, nextStock models.CraftingResourceBundle, err error) {
	if !targetRank.CanEvolveInto {
		return sourceOwned, models.CraftingResourceBundle{}, stock, fmt.Errorf(
			"evolution into %s is strictly prohibited", targetRank.RankSlug,
		)
	}
	minRequired := edge.DupeCost
	if sourceSlotted {
		minRequired = edge.DupeCost + 1
	}
	if sourceOwned < minRequired {
		if sourceSlotted {
			return sourceOwned, models.CraftingResourceBundle{}, stock, fmt.Errorf(
				"need %d copies to evolve while source pilot is slotted in fleet (own %d; unslot or acquire more duplicates)",
				minRequired, sourceOwned,
			)
		}
		return sourceOwned, models.CraftingResourceBundle{}, stock, fmt.Errorf(
			"insufficient pilot duplicates: need %d, own %d", edge.DupeCost, sourceOwned,
		)
	}

	consumedRes = models.CraftingResourceBundle{
		Tier1: int64(maxInt(0, edge.ResourceCosts["tier1"])),
		Tier2: int64(maxInt(0, edge.ResourceCosts["tier2"])),
		Tier3: int64(maxInt(0, edge.ResourceCosts["tier3"])),
	}
	if stock.Tier1 < consumedRes.Tier1 || stock.Tier2 < consumedRes.Tier2 || stock.Tier3 < consumedRes.Tier3 {
		return sourceOwned, consumedRes, stock, fmt.Errorf(
			"insufficient crafting resources: need T1:%d T2:%d T3:%d (have T1:%d T2:%d T3:%d)",
			consumedRes.Tier1, consumedRes.Tier2, consumedRes.Tier3,
			stock.Tier1, stock.Tier2, stock.Tier3,
		)
	}

	remainingSource = sourceOwned - edge.DupeCost
	nextStock = models.CraftingResourceBundle{
		Tier1: stock.Tier1 - consumedRes.Tier1,
		Tier2: stock.Tier2 - consumedRes.Tier2,
		Tier3: stock.Tier3 - consumedRes.Tier3,
	}
	return remainingSource, consumedRes, nextStock, nil
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}

func ensurePlayerCraftingRowTx(tx *sql.Tx, playerID int) (models.CraftingResourceBundle, map[string]int, error) {
	if _, err := tx.Exec(`
		INSERT INTO public.spa_player_crafting_resources (player_id)
		VALUES ($1)
		ON CONFLICT (player_id) DO NOTHING
	`, playerID); err != nil {
		return models.CraftingResourceBundle{}, nil, fmt.Errorf("ensure crafting row: %w", err)
	}

	var res models.CraftingResourceBundle
	var packsRaw []byte
	if err := tx.QueryRow(`
		SELECT tier1_qty, tier2_qty, tier3_qty, packs_json
		  FROM public.spa_player_crafting_resources
		 WHERE player_id = $1
		 FOR UPDATE
	`, playerID).Scan(&res.Tier1, &res.Tier2, &res.Tier3, &packsRaw); err != nil {
		return res, nil, fmt.Errorf("lock crafting row: %w", err)
	}

	packs := make(map[string]int)
	if len(packsRaw) > 0 {
		_ = json.Unmarshal(packsRaw, &packs)
	}
	return res, packs, nil
}

// GrantCampaignPilotRewardsInTx credits DB-configured pilot packs & Tier 1-3 crafting resources
// atomically inside RecordMissionVictoryAndGrantUnlocks' transaction.
func GrantCampaignPilotRewardsInTx(
	tx *sql.Tx,
	playerID int,
	packSlug string,
	packCount int,
	grant models.CraftingResourceBundle,
) error {
	packSlug = strings.TrimSpace(packSlug)
	if packCount <= 0 && grant.Tier1 <= 0 && grant.Tier2 <= 0 && grant.Tier3 <= 0 {
		return nil
	}

	curRes, packs, err := ensurePlayerCraftingRowTx(tx, playerID)
	if err != nil {
		return err
	}

	curRes.Tier1 += maxInt64(0, grant.Tier1)
	curRes.Tier2 += maxInt64(0, grant.Tier2)
	curRes.Tier3 += maxInt64(0, grant.Tier3)
	if packSlug != "" && packCount > 0 {
		packs[packSlug] += packCount
	}

	packsJSON, _ := json.Marshal(packs)
	if _, err := tx.Exec(`
		UPDATE public.spa_player_crafting_resources
		   SET tier1_qty = $1, tier2_qty = $2, tier3_qty = $3, packs_json = $4::jsonb, updated_at = NOW()
		 WHERE player_id = $5
	`, curRes.Tier1, curRes.Tier2, curRes.Tier3, string(packsJSON), playerID); err != nil {
		return fmt.Errorf("update campaign pilot rewards: %w", err)
	}
	return nil
}

func maxInt64(a, b int64) int64 {
	if a > b {
		return a
	}
	return b
}

type sqlExecer interface {
	Exec(query string, args ...any) (sql.Result, error)
}

// ensureStarterPilotsOwnedWithExec idempotently ensures every enabled starter pilot
// (spa_pilots.is_starter = TRUE) has owned_count >= 1 for playerID without lowering higher dupe counts,
// and guarantees the player owns at least 1 enabled Fleet Commander pilot.
func ensureStarterPilotsOwnedWithExec(exec sqlExecer, playerID int) error {
	if exec == nil || playerID <= 0 {
		return nil
	}
	_, err := exec.Exec(`
		INSERT INTO public.spa_player_pilots (player_id, pilot_id, owned_count, updated_at)
		SELECT $1, p.pilot_id, 1, NOW()
		  FROM public.spa_pilots p
		 WHERE p.is_starter = TRUE AND p.is_enabled = TRUE
		ON CONFLICT (player_id, pilot_id) DO UPDATE SET
			owned_count = GREATEST(public.spa_player_pilots.owned_count, 1),
			updated_at  = CASE
				WHEN public.spa_player_pilots.owned_count < 1 THEN NOW()
				ELSE public.spa_player_pilots.updated_at
			END
	`, playerID)
	if err != nil {
		return fmt.Errorf("sync starter pilots for player %d: %w", playerID, err)
	}
	_, err = exec.Exec(`
		INSERT INTO public.spa_player_pilots (player_id, pilot_id, owned_count, updated_at)
		SELECT $1, fc.pilot_id, 1, NOW()
		  FROM (
			SELECT p.pilot_id
			  FROM public.spa_pilots p
			 WHERE p.is_fleet_commander = TRUE AND p.is_enabled = TRUE
			 ORDER BY p.is_starter DESC, p.pilot_id ASC
			 LIMIT 1
		  ) fc
		 WHERE NOT EXISTS (
			SELECT 1
			  FROM public.spa_player_pilots sp
			  JOIN public.spa_pilots ep ON ep.pilot_id = sp.pilot_id
			 WHERE sp.player_id = $1
			   AND sp.owned_count > 0
			   AND ep.is_fleet_commander = TRUE
			   AND ep.is_enabled = TRUE
		 )
		ON CONFLICT (player_id, pilot_id) DO UPDATE SET
			owned_count = GREATEST(public.spa_player_pilots.owned_count, 1),
			updated_at  = NOW()
	`, playerID)
	if err != nil {
		return fmt.Errorf("ensure starter fleet commander for player %d: %w", playerID, err)
	}
	return nil
}

// EnsureStarterPilotsOwned ensures the player owns at least 1 copy of every enabled starter pilot.
func EnsureStarterPilotsOwned(playerID int) error {
	if Conn == nil || playerID <= 0 {
		return nil
	}
	return ensureStarterPilotsOwnedWithExec(Conn, playerID)
}

// ValidatePilotOwnership checks that every positive pilotID in requiredPilotIDs is owned (owned_count >= 1)
// or is an enabled starter pilot in the catalog snapshot.
func ValidatePilotOwnership(
	requiredPilotIDs []int,
	ownedCounts map[int]int,
	cat models.PilotCatalogSnapshot,
) error {
	checked := make(map[int]bool, len(requiredPilotIDs))
	for _, pid := range requiredPilotIDs {
		if pid <= 0 || checked[pid] {
			continue
		}
		checked[pid] = true
		p, ok := cat.PilotsByID[pid]
		if !ok || !p.IsEnabled {
			return fmt.Errorf("unknown or disabled pilot_id %d", pid)
		}
		if ownedCounts[pid] < 1 {
			return fmt.Errorf("pilot %q (#%d) is not owned by this account", p.Name, pid)
		}
	}
	return nil
}

func verifyPlayerOwnsPilotsWithQuery(
	tx *sql.Tx,
	playerID int,
	pilotIDs []int,
	cat models.PilotCatalogSnapshot,
) error {
	need := make([]int, 0, len(pilotIDs))
	seen := make(map[int]bool, len(pilotIDs))
	for _, pid := range pilotIDs {
		if pid > 0 && !seen[pid] {
			seen[pid] = true
			need = append(need, pid)
		}
	}
	if len(need) == 0 {
		return nil
	}

	var exec sqlExecer = Conn
	if tx != nil {
		exec = tx
	}
	if err := ensureStarterPilotsOwnedWithExec(exec, playerID); err != nil {
		return err
	}

	var rows *sql.Rows
	var err error
	const q = `
		SELECT pilot_id, owned_count
		  FROM public.spa_player_pilots
		 WHERE player_id = $1 AND owned_count > 0
	`
	if tx != nil {
		rows, err = tx.Query(q, playerID)
	} else {
		rows, err = Conn.Query(q, playerID)
	}
	if err != nil {
		return fmt.Errorf("query owned pilots for player %d: %w", playerID, err)
	}
	defer rows.Close()

	owned := make(map[int]int)
	for rows.Next() {
		var pid, cnt int
		if err := rows.Scan(&pid, &cnt); err != nil {
			return err
		}
		owned[pid] = cnt
	}
	if err := rows.Err(); err != nil {
		return err
	}
	return ValidatePilotOwnership(need, owned, cat)
}

// VerifyPlayerOwnsPilots syncs starter pilots and verifies playerID owns every positive pilot ID in pilotIDs.
func VerifyPlayerOwnsPilots(playerID int, pilotIDs []int) error {
	if Conn == nil {
		return fmt.Errorf("database connection not initialized")
	}
	if playerID <= 0 {
		return fmt.Errorf("invalid playerId")
	}
	return verifyPlayerOwnsPilotsWithQuery(nil, playerID, pilotIDs, SnapshotPilotCatalog())
}

// ResolvePackPulls computes the exact pilot IDs minted when opening cfg against cat.
// Supports:
//   - "curated": grants every pilot in GuaranteedPilotIDs
//   - "weighted_random": rolls CardsPerPack pilots by RankWeightsJSON with optional GuaranteedRankSlug slots
//   - "hybrid": grants all GuaranteedPilotIDs plus CardsPerPack random rolls (with optional guaranteed rank slots)
func ResolvePackPulls(
	cfg models.PilotPackConfig,
	cat models.PilotCatalogSnapshot,
	rng *rand.Rand,
) ([]int, error) {
	if rng == nil {
		rng = rand.New(rand.NewSource(rand.Int63()))
	}

	mode := strings.TrimSpace(cfg.PackMode)
	if mode == "" {
		mode = "weighted_random"
	}
	if mode != "curated" && mode != "weighted_random" && mode != "hybrid" {
		return nil, fmt.Errorf("unsupported pack mode %q for pack %q", mode, cfg.PackSlug)
	}

	pilotsByRank := make(map[string][]int)
	for _, p := range cat.PilotsByID {
		if p.IsEnabled {
			pilotsByRank[p.RankSlug] = append(pilotsByRank[p.RankSlug], p.PilotID)
		}
	}
	for rk := range pilotsByRank {
		sort.Ints(pilotsByRank[rk])
	}

	pulled := make([]int, 0, len(cfg.GuaranteedPilotIDs)+int(maxInt(0, int(cfg.CardsPerPack))))

	// 1. Curated / guaranteed fixed pilot list
	if mode == "curated" || mode == "hybrid" {
		if mode == "curated" && len(cfg.GuaranteedPilotIDs) == 0 {
			return nil, fmt.Errorf("curated pack %q has no guaranteed pilots configured", cfg.PackSlug)
		}
		for _, pid := range cfg.GuaranteedPilotIDs {
			p, ok := cat.PilotsByID[pid]
			if !ok || !p.IsEnabled {
				return nil, fmt.Errorf("guaranteed pilot #%d in pack %q is missing or disabled", pid, cfg.PackSlug)
			}
			pulled = append(pulled, pid)
		}
	}

	// 2. Random weighted draws (with optional guaranteed rank/rarity slots)
	if mode == "weighted_random" || mode == "hybrid" {
		drawCount := int(cfg.CardsPerPack)
		if mode == "weighted_random" && drawCount <= 0 {
			return nil, fmt.Errorf("weighted_random pack %q must draw at least 1 pilot", cfg.PackSlug)
		}
		if drawCount > 0 {
			type weightedRank struct {
				rankSlug string
				weight   int
			}

			drawWeighted := func(pool []weightedRank, totalWeight int) int {
				roll := rng.Intn(totalWeight)
				chosenRank := pool[0].rankSlug
				acc := 0
				for _, wr := range pool {
					acc += wr.weight
					if roll < acc {
						chosenRank = wr.rankSlug
						break
					}
				}
				candidates := pilotsByRank[chosenRank]
				return candidates[rng.Intn(len(candidates))]
			}

			// 2a. Guaranteed minimum/exact rank slots
			gSlug := strings.TrimSpace(cfg.GuaranteedRankSlug)
			gCount := int(cfg.GuaranteedRankCount)
			if gSlug == "" || gCount <= 0 {
				gCount = 0
			} else if gCount > drawCount {
				gCount = drawCount
			}

			if gCount > 0 {
				targetRank, ok := cat.RanksBySlug[gSlug]
				if !ok {
					return nil, fmt.Errorf("pack %q references unknown guaranteed rank %q", cfg.PackSlug, gSlug)
				}
				gPool := make([]weightedRank, 0)
				gTotal := 0
				for _, r := range cat.RanksOrdered {
					match := r.RankSlug == targetRank.RankSlug
					if !cfg.GuaranteedRankExact {
						match = r.RankOrder >= targetRank.RankOrder
					}
					if !match || len(pilotsByRank[r.RankSlug]) == 0 {
						continue
					}
					w := cfg.RankWeightsJSON[r.RankSlug]
					if w <= 0 {
						w = 1
					}
					gPool = append(gPool, weightedRank{rankSlug: r.RankSlug, weight: w})
					gTotal += w
				}
				if gTotal <= 0 {
					return nil, fmt.Errorf("no enabled pilots available matching guaranteed rank %q for pack %q", gSlug, cfg.PackSlug)
				}
				for i := 0; i < gCount; i++ {
					pulled = append(pulled, drawWeighted(gPool, gTotal))
				}
			}

			// 2b. Remaining standard weighted pulls
			remainingDraws := drawCount - gCount
			if remainingDraws > 0 {
				pool := make([]weightedRank, 0, len(cfg.RankWeightsJSON))
				totalWeight := 0
				// Iterate in deterministic rank order
				for _, r := range cat.RanksOrdered {
					w := cfg.RankWeightsJSON[r.RankSlug]
					if w > 0 && len(pilotsByRank[r.RankSlug]) > 0 {
						pool = append(pool, weightedRank{rankSlug: r.RankSlug, weight: w})
						totalWeight += w
					}
				}
				if totalWeight <= 0 {
					return nil, fmt.Errorf("no enabled pilots available in catalog to fulfill pack %q", cfg.PackSlug)
				}
				for i := 0; i < remainingDraws; i++ {
					pulled = append(pulled, drawWeighted(pool, totalWeight))
				}
			}
		}
	}

	if len(pulled) == 0 {
		return nil, fmt.Errorf("pack %q produced zero pilots", cfg.PackSlug)
	}
	return pulled, nil
}

func scanPilotPackConfigRow(scanner interface{ Scan(dest ...any) error }) (models.PilotPackConfig, error) {
	var pc models.PilotPackConfig
	var wRaw, gpRaw []byte
	var gRankSlug sql.NullString
	if err := scanner.Scan(
		&pc.PackSlug, &pc.DisplayName, &pc.Description, &pc.PackMode,
		&pc.CardsPerPack, &wRaw, &gpRaw,
		&gRankSlug, &pc.GuaranteedRankCount, &pc.GuaranteedRankExact,
		&pc.Tier1Grant, &pc.Tier2Grant, &pc.Tier3Grant,
		&pc.PriceCents, &pc.IsShopListed, &pc.IsEnabled,
	); err != nil {
		return pc, err
	}
	if strings.TrimSpace(pc.PackMode) == "" {
		pc.PackMode = "weighted_random"
	}
	pc.RankWeightsJSON = make(map[string]int)
	if len(wRaw) > 0 {
		_ = json.Unmarshal(wRaw, &pc.RankWeightsJSON)
	}
	pc.GuaranteedPilotIDs = make([]int, 0)
	if len(gpRaw) > 0 {
		_ = json.Unmarshal(gpRaw, &pc.GuaranteedPilotIDs)
	}
	if gRankSlug.Valid {
		pc.GuaranteedRankSlug = gRankSlug.String
	}
	return pc, nil
}

const selectPilotPackConfigCols = `
		SELECT pack_slug, display_name, description, pack_mode,
		       cards_per_pack, rank_weights_json, guaranteed_pilot_ids,
		       guaranteed_rank_slug, guaranteed_rank_count, guaranteed_rank_exact,
		       tier1_grant, tier2_grant, tier3_grant,
		       price_cents, is_shop_listed, is_enabled
		  FROM public.spa_pilot_pack_configs`

func queryPackConfigsAndYields(includeDisabled bool) ([]models.PilotPackConfig, map[string]models.PilotDismantleYield, error) {
	packs := make([]models.PilotPackConfig, 0)
	query := selectPilotPackConfigCols + `
		 WHERE is_enabled = TRUE
		 ORDER BY pack_slug ASC
	`
	if includeDisabled {
		query = selectPilotPackConfigCols + `
		 ORDER BY pack_slug ASC
	`
	}
	pRows, err := Conn.Query(query)
	if err != nil {
		return nil, nil, fmt.Errorf("query spa_pilot_pack_configs: %w", err)
	}
	defer pRows.Close()
	for pRows.Next() {
		pc, err := scanPilotPackConfigRow(pRows)
		if err != nil {
			return nil, nil, err
		}
		packs = append(packs, pc)
	}

	yields := make(map[string]models.PilotDismantleYield)
	yRows, err := Conn.Query(`
		SELECT rank_slug, tier1_yield, tier2_yield, tier3_yield
		  FROM public.spa_pilot_dismantle_yields
	`)
	if err != nil {
		return nil, nil, fmt.Errorf("query spa_pilot_dismantle_yields: %w", err)
	}
	defer yRows.Close()
	for yRows.Next() {
		var y models.PilotDismantleYield
		if err := yRows.Scan(&y.RankSlug, &y.Tier1Yield, &y.Tier2Yield, &y.Tier3Yield); err != nil {
			return nil, nil, err
		}
		yields[y.RankSlug] = y
	}
	return packs, yields, nil
}

// GetPlayerPilotInventory loads a player's owned pilot counts, slotted IDs, Tier 1-3 crafting resources,
// unopened packs, and DB-driven pack/dismantle configs.
func GetPlayerPilotInventory(playerID int) (models.PlayerPilotInventory, error) {
	inv := models.PlayerPilotInventory{
		PlayerID:        playerID,
		OwnedCounts:     make(map[int]int),
		SlottedPilotIDs: make([]int, 0),
		Packs:           make(map[string]int),
		PackConfigs:     make([]models.PilotPackConfig, 0),
		DismantleYields: make(map[string]models.PilotDismantleYield),
	}
	if Conn == nil || playerID <= 0 {
		return inv, fmt.Errorf("invalid DB connection or playerId")
	}

	// Ensure every enabled starter pilot (is_starter = TRUE) is owned by this account.
	if err := EnsureStarterPilotsOwned(playerID); err != nil {
		return inv, err
	}

	packConfigs, yields, err := queryPackConfigsAndYields(false)
	if err != nil {
		return inv, err
	}
	inv.PackConfigs = packConfigs
	inv.DismantleYields = yields

	// Owned pilot counts
	rows, err := Conn.Query(`
		SELECT pilot_id, owned_count
		  FROM public.spa_player_pilots
		 WHERE player_id = $1 AND owned_count > 0
		 ORDER BY pilot_id ASC
	`, playerID)
	if err != nil {
		return inv, fmt.Errorf("query spa_player_pilots: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var pid, cnt int
		if err := rows.Scan(&pid, &cnt); err != nil {
			return inv, err
		}
		inv.OwnedCounts[pid] = cnt
	}

	// Currently slotted fleet pilot IDs
	sRows, err := Conn.Query(`
		SELECT pilot_id FROM public.spa_player_fleet_pilots WHERE player_id = $1
	`, playerID)
	if err == nil {
		defer sRows.Close()
		for sRows.Next() {
			var pid int
			if sRows.Scan(&pid) == nil {
				inv.SlottedPilotIDs = append(inv.SlottedPilotIDs, pid)
			}
		}
	}

	// Crafting resources & packs
	var packsRaw []byte
	err = Conn.QueryRow(`
		SELECT tier1_qty, tier2_qty, tier3_qty, packs_json
		  FROM public.spa_player_crafting_resources
		 WHERE player_id = $1
	`, playerID).Scan(&inv.Resources.Tier1, &inv.Resources.Tier2, &inv.Resources.Tier3, &packsRaw)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return inv, fmt.Errorf("query spa_player_crafting_resources: %w", err)
	}
	if len(packsRaw) > 0 {
		_ = json.Unmarshal(packsRaw, &inv.Packs)
	}
	return inv, nil
}

// OpenPilotPackTx consumes 1 unopened pack of packSlug, resolves curated and/or weighted random
// pulls (with optional guaranteed rank slots), increments spa_player_pilots, grants pack crafting bonus,
// and commits atomically.
func OpenPilotPackTx(playerID int, packSlug string) (models.PilotPackOpenResult, error) {
	res := models.PilotPackOpenResult{
		PackSlug:       strings.TrimSpace(packSlug),
		PulledPilotIDs: make([]int, 0),
	}
	if Conn == nil || playerID <= 0 || res.PackSlug == "" {
		return res, fmt.Errorf("invalid playerId or packSlug")
	}

	cfg, err := scanPilotPackConfigRow(Conn.QueryRow(selectPilotPackConfigCols+`
		 WHERE pack_slug = $1 AND is_enabled = TRUE
	`, res.PackSlug))
	if err != nil {
		return res, fmt.Errorf("unknown or disabled pack %q", res.PackSlug)
	}

	cat := SnapshotPilotCatalog()
	pulledIDs, err := ResolvePackPulls(cfg, cat, nil)
	if err != nil {
		return res, err
	}

	tx, err := Conn.Begin()
	if err != nil {
		return res, err
	}
	defer func() { _ = tx.Rollback() }()

	curRes, packs, err := ensurePlayerCraftingRowTx(tx, playerID)
	if err != nil {
		return res, err
	}
	if packs[res.PackSlug] < 1 {
		return res, fmt.Errorf("no unopened %q packs in inventory", res.PackSlug)
	}
	packs[res.PackSlug]--
	if packs[res.PackSlug] <= 0 {
		delete(packs, res.PackSlug)
	}

	curRes.Tier1 += int64(cfg.Tier1Grant)
	curRes.Tier2 += int64(cfg.Tier2Grant)
	curRes.Tier3 += int64(cfg.Tier3Grant)
	res.BonusResources = models.CraftingResourceBundle{
		Tier1: int64(cfg.Tier1Grant),
		Tier2: int64(cfg.Tier2Grant),
		Tier3: int64(cfg.Tier3Grant),
	}

	packsJSON, _ := json.Marshal(packs)
	if _, err := tx.Exec(`
		UPDATE public.spa_player_crafting_resources
		   SET tier1_qty = $1, tier2_qty = $2, tier3_qty = $3, packs_json = $4::jsonb, updated_at = NOW()
		 WHERE player_id = $5
	`, curRes.Tier1, curRes.Tier2, curRes.Tier3, string(packsJSON), playerID); err != nil {
		return res, fmt.Errorf("consume pack: %w", err)
	}

	for _, pickedID := range pulledIDs {
		res.PulledPilotIDs = append(res.PulledPilotIDs, pickedID)
		if _, err := tx.Exec(`
			INSERT INTO public.spa_player_pilots (player_id, pilot_id, owned_count, updated_at)
			VALUES ($1, $2, 1, NOW())
			ON CONFLICT (player_id, pilot_id) DO UPDATE SET
				owned_count = public.spa_player_pilots.owned_count + 1,
				updated_at  = NOW()
		`, playerID, pickedID); err != nil {
			return res, fmt.Errorf("mint pulled pilot %d: %w", pickedID, err)
		}
	}

	if err := tx.Commit(); err != nil {
		return res, err
	}
	inv, err := GetPlayerPilotInventory(playerID)
	if err != nil {
		return res, err
	}
	res.Inventory = inv
	return res, nil
}

// DismantlePilotDuplicatesTx converts excess duplicate copies of pilotID into Tier 1-3 crafting resources
// using DB-driven spa_pilot_dismantle_yields while always retaining at least 1 playable copy.
func DismantlePilotDuplicatesTx(playerID int, pilotID int, quantity int) (models.PilotDismantleResult, error) {
	res := models.PilotDismantleResult{PilotID: pilotID, Quantity: quantity}
	if Conn == nil || playerID <= 0 || pilotID <= 0 {
		return res, fmt.Errorf("invalid playerId or pilotId")
	}

	cat := SnapshotPilotCatalog()
	pilot, ok := cat.PilotsByID[pilotID]
	if !ok {
		return res, fmt.Errorf("unknown pilot_id %d", pilotID)
	}

	var yield models.PilotDismantleYield
	if err := Conn.QueryRow(`
		SELECT rank_slug, tier1_yield, tier2_yield, tier3_yield
		  FROM public.spa_pilot_dismantle_yields
		 WHERE rank_slug = $1
	`, pilot.RankSlug).Scan(&yield.RankSlug, &yield.Tier1Yield, &yield.Tier2Yield, &yield.Tier3Yield); err != nil {
		return res, fmt.Errorf("dismantle yield not configured for rank %q", pilot.RankSlug)
	}

	tx, err := Conn.Begin()
	if err != nil {
		return res, err
	}
	defer func() { _ = tx.Rollback() }()

	var ownedCount int
	err = tx.QueryRow(`
		SELECT owned_count FROM public.spa_player_pilots
		 WHERE player_id = $1 AND pilot_id = $2
		 FOR UPDATE
	`, playerID, pilotID).Scan(&ownedCount)
	if errors.Is(err, sql.ErrNoRows) {
		return res, fmt.Errorf("pilot %d not owned", pilotID)
	}
	if err != nil {
		return res, err
	}

	remaining, granted, err := ComputeDismantleResult(ownedCount, quantity, yield)
	if err != nil {
		return res, err
	}

	if _, err := tx.Exec(`
		UPDATE public.spa_player_pilots
		   SET owned_count = $1, updated_at = NOW()
		 WHERE player_id = $2 AND pilot_id = $3
	`, remaining, playerID, pilotID); err != nil {
		return res, err
	}

	curRes, _, err := ensurePlayerCraftingRowTx(tx, playerID)
	if err != nil {
		return res, err
	}
	if _, err := tx.Exec(`
		UPDATE public.spa_player_crafting_resources
		   SET tier1_qty = $1, tier2_qty = $2, tier3_qty = $3, updated_at = NOW()
		 WHERE player_id = $4
	`, curRes.Tier1+granted.Tier1, curRes.Tier2+granted.Tier2, curRes.Tier3+granted.Tier3, playerID); err != nil {
		return res, err
	}

	if err := tx.Commit(); err != nil {
		return res, err
	}
	inv, err := GetPlayerPilotInventory(playerID)
	if err != nil {
		return res, err
	}
	res.RemainingCount = remaining
	res.GrantedResources = granted
	res.Inventory = inv
	return res, nil
}

// EvolvePilotTx executes Permanent Evolution along spa_pilot_evo_trees:
//   - Consumes dupe_cost copies of sourcePilotID and Tier 1-3 crafting resources
//   - Mints +1 copy of the promoted target_pilot_id
//   - Leaves any remaining lower-rank sourcePilotID copies playable
func EvolvePilotTx(playerID int, sourcePilotID int) (models.PilotEvolutionResult, error) {
	res := models.PilotEvolutionResult{SourcePilotID: sourcePilotID}
	if Conn == nil || playerID <= 0 || sourcePilotID <= 0 {
		return res, fmt.Errorf("invalid playerId or sourcePilotId")
	}

	cat := SnapshotPilotCatalog()
	edge, ok := cat.EvoBySourceID[sourcePilotID]
	if !ok {
		return res, fmt.Errorf("pilot %d has no configured evolution path", sourcePilotID)
	}
	targetPilot, ok := cat.PilotsByID[edge.TargetPilotID]
	if !ok || !targetPilot.IsEnabled {
		return res, fmt.Errorf("evolution target pilot %d is unavailable", edge.TargetPilotID)
	}
	targetRank, ok := cat.RanksBySlug[targetPilot.RankSlug]
	if !ok {
		return res, fmt.Errorf("unknown target rank %q", targetPilot.RankSlug)
	}

	tx, err := Conn.Begin()
	if err != nil {
		return res, err
	}
	defer func() { _ = tx.Rollback() }()

	var sourceOwned int
	err = tx.QueryRow(`
		SELECT owned_count FROM public.spa_player_pilots
		 WHERE player_id = $1 AND pilot_id = $2
		 FOR UPDATE
	`, playerID, sourcePilotID).Scan(&sourceOwned)
	if errors.Is(err, sql.ErrNoRows) {
		return res, fmt.Errorf("you do not own pilot %d", sourcePilotID)
	}
	if err != nil {
		return res, err
	}

	var isSlotted bool
	_ = tx.QueryRow(`
		SELECT EXISTS (
			SELECT 1 FROM public.spa_player_fleet_pilots
			 WHERE player_id = $1 AND pilot_id = $2
		)
	`, playerID, sourcePilotID).Scan(&isSlotted)

	curRes, _, err := ensurePlayerCraftingRowTx(tx, playerID)
	if err != nil {
		return res, err
	}

	remainingSource, consumedRes, nextStock, err := ComputeEvolutionResult(
		sourceOwned, isSlotted, edge, targetRank, curRes,
	)
	if err != nil {
		return res, err
	}

	// Update source pilot count (remaining lower-rank copies stay playable!)
	if _, err := tx.Exec(`
		UPDATE public.spa_player_pilots
		   SET owned_count = $1, updated_at = NOW()
		 WHERE player_id = $2 AND pilot_id = $3
	`, remainingSource, playerID, sourcePilotID); err != nil {
		return res, err
	}

	// Mint +1 promoted target_pilot_id
	var newTargetCount int
	if err := tx.QueryRow(`
		INSERT INTO public.spa_player_pilots (player_id, pilot_id, owned_count, updated_at)
		VALUES ($1, $2, 1, NOW())
		ON CONFLICT (player_id, pilot_id) DO UPDATE SET
			owned_count = public.spa_player_pilots.owned_count + 1,
			updated_at  = NOW()
		RETURNING owned_count
	`, playerID, edge.TargetPilotID).Scan(&newTargetCount); err != nil {
		return res, err
	}

	// Deduct Tier 1-3 crafting resources
	if _, err := tx.Exec(`
		UPDATE public.spa_player_crafting_resources
		   SET tier1_qty = $1, tier2_qty = $2, tier3_qty = $3, updated_at = NOW()
		 WHERE player_id = $4
	`, nextStock.Tier1, nextStock.Tier2, nextStock.Tier3, playerID); err != nil {
		return res, err
	}

	if err := tx.Commit(); err != nil {
		return res, err
	}

	inv, err := GetPlayerPilotInventory(playerID)
	if err != nil {
		return res, err
	}
	res.TargetPilotID = edge.TargetPilotID
	res.ConsumedDupes = edge.DupeCost
	res.ConsumedResources = consumedRes
	res.RemainingSourceCopy = remainingSource
	res.NewTargetCount = newTargetCount
	res.Inventory = inv
	return res, nil
}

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

	_, err = Conn.Exec(`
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

	// Maintain two-way parity with storefront listings when migration 037 is active.
	syncPilotPackStoreListingBestEffort(*cfg)
	return nil
}

// DeletePilotPackConfig removes a pack configuration by pack_slug.
func DeletePilotPackConfig(packSlug string) error {
	if Conn == nil {
		return fmt.Errorf("database connection not initialized")
	}
	slug := strings.ToLower(strings.TrimSpace(packSlug))
	if slug == "" {
		return fmt.Errorf("packSlug is required")
	}
	res, err := Conn.Exec(`DELETE FROM public.spa_pilot_pack_configs WHERE pack_slug = $1`, slug)
	if err != nil {
		return fmt.Errorf("delete spa_pilot_pack_configs (%s): %w", slug, err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return fmt.Errorf("pack %q not found", slug)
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
			 WHERE p.is_enabled = TRUE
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
