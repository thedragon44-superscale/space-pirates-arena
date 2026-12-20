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
//   - Blocks evolution into grand_admiral (or any rank with can_evolve_into = false)
//   - Consumes dupe_cost copies of source_pilot_id and Tier 1-3 crafting resources
//   - Preserves any remaining lower-rank source_pilot_id copies as playable (and requires >= dupe_cost+1 if slotted)
func ComputeEvolutionResult(
	sourceOwned int,
	sourceSlotted bool,
	edge models.PilotEvoEdge,
	targetRank models.PilotRank,
	stock models.CraftingResourceBundle,
) (remainingSource int, consumedRes models.CraftingResourceBundle, nextStock models.CraftingResourceBundle, err error) {
	if targetRank.RankSlug == "grand_admiral" || !targetRank.CanEvolveInto {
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

func queryPackConfigsAndYields() ([]models.PilotPackConfig, map[string]models.PilotDismantleYield, error) {
	packs := make([]models.PilotPackConfig, 0)
	pRows, err := Conn.Query(`
		SELECT pack_slug, display_name, description, cards_per_pack, rank_weights_json,
		       tier1_grant, tier2_grant, tier3_grant, is_enabled
		  FROM public.spa_pilot_pack_configs
		 WHERE is_enabled = TRUE
		 ORDER BY pack_slug ASC
	`)
	if err != nil {
		return nil, nil, fmt.Errorf("query spa_pilot_pack_configs: %w", err)
	}
	defer pRows.Close()
	for pRows.Next() {
		var pc models.PilotPackConfig
		var wRaw []byte
		if err := pRows.Scan(
			&pc.PackSlug, &pc.DisplayName, &pc.Description, &pc.CardsPerPack, &wRaw,
			&pc.Tier1Grant, &pc.Tier2Grant, &pc.Tier3Grant, &pc.IsEnabled,
		); err != nil {
			return nil, nil, err
		}
		pc.RankWeightsJSON = make(map[string]int)
		if len(wRaw) > 0 {
			_ = json.Unmarshal(wRaw, &pc.RankWeightsJSON)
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

	packConfigs, yields, err := queryPackConfigsAndYields()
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

// OpenPilotPackTx consumes 1 unopened pack of packSlug, rolls DB-weighted enabled pilots,
// increments spa_player_pilots, grants pack crafting bonus, and commits atomically.
func OpenPilotPackTx(playerID int, packSlug string) (models.PilotPackOpenResult, error) {
	res := models.PilotPackOpenResult{
		PackSlug:       strings.TrimSpace(packSlug),
		PulledPilotIDs: make([]int, 0),
	}
	if Conn == nil || playerID <= 0 || res.PackSlug == "" {
		return res, fmt.Errorf("invalid playerId or packSlug")
	}

	var cfg models.PilotPackConfig
	var weightsRaw []byte
	if err := Conn.QueryRow(`
		SELECT pack_slug, display_name, description, cards_per_pack, rank_weights_json,
		       tier1_grant, tier2_grant, tier3_grant, is_enabled
		  FROM public.spa_pilot_pack_configs
		 WHERE pack_slug = $1 AND is_enabled = TRUE
	`, res.PackSlug).Scan(
		&cfg.PackSlug, &cfg.DisplayName, &cfg.Description, &cfg.CardsPerPack, &weightsRaw,
		&cfg.Tier1Grant, &cfg.Tier2Grant, &cfg.Tier3Grant, &cfg.IsEnabled,
	); err != nil {
		return res, fmt.Errorf("unknown or disabled pack %q", res.PackSlug)
	}
	cfg.RankWeightsJSON = make(map[string]int)
	if len(weightsRaw) > 0 {
		_ = json.Unmarshal(weightsRaw, &cfg.RankWeightsJSON)
	}

	// Build candidate pools by rank_slug from SPACache.PilotCatalog
	cat := SnapshotPilotCatalog()
	pilotsByRank := make(map[string][]int)
	for _, p := range cat.PilotsByID {
		if p.IsEnabled {
			pilotsByRank[p.RankSlug] = append(pilotsByRank[p.RankSlug], p.PilotID)
		}
	}
	for rk := range pilotsByRank {
		sort.Ints(pilotsByRank[rk])
	}

	type weightedRank struct {
		rankSlug string
		weight   int
	}
	pool := make([]weightedRank, 0, len(cfg.RankWeightsJSON))
	totalWeight := 0
	for rk, w := range cfg.RankWeightsJSON {
		if w > 0 && len(pilotsByRank[rk]) > 0 {
			pool = append(pool, weightedRank{rankSlug: rk, weight: w})
			totalWeight += w
		}
	}
	if totalWeight <= 0 {
		return res, fmt.Errorf("no enabled pilots available in catalog to fulfill pack %q", res.PackSlug)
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

	for i := 0; i < int(cfg.CardsPerPack); i++ {
		roll := rand.Intn(totalWeight)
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
		pickedID := candidates[rand.Intn(len(candidates))]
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
