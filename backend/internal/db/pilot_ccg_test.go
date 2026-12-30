package db

import (
	"math/rand"
	"strings"
	"testing"

	"space-pirates-arena-server/internal/models"
)

func TestComputeEvolutionPreservesLowerRankCopiesAndBlocksGrandAdmiral(t *testing.T) {
	edge := models.PilotEvoEdge{
		EvoID:         1,
		SourcePilotID: 101, // Ensign
		TargetPilotID: 102, // Lieutenant
		DupeCost:      2,
		ResourceCosts: map[string]int{"tier1": 50, "tier2": 10, "tier3": 0},
	}
	ltRank := models.PilotRank{
		RankSlug:      "lieutenant",
		RankOrder:     2,
		CanEvolveInto: true,
	}
	stock := models.CraftingResourceBundle{Tier1: 80, Tier2: 15, Tier3: 5}

	// 1. Own 3 copies of Ensign (slotted in fleet), evolve consuming 2 -> 1 playable Ensign copy MUST remain!
	rem, consumed, nextStock, err := ComputeEvolutionResult(3, true, edge, ltRank, stock)
	if err != nil {
		t.Fatalf("expected slotted evolution with 3 copies (cost 2) to succeed, got: %v", err)
	}
	if rem != 1 {
		t.Fatalf("expected 1 remaining playable lower-rank Ensign copy, got %d", rem)
	}
	if consumed.Tier1 != 50 || consumed.Tier2 != 10 || nextStock.Tier1 != 30 || nextStock.Tier2 != 5 {
		t.Fatalf("unexpected resource deduction: consumed=%+v nextStock=%+v", consumed, nextStock)
	}

	// 2. Own only 2 copies while slotted -> MUST reject so slotted copy is not destroyed
	if _, _, _, err := ComputeEvolutionResult(2, true, edge, ltRank, stock); err == nil || !strings.Contains(err.Error(), "slotted") {
		t.Fatalf("expected slotted copy protection error, got: %v", err)
	}

	// 3. Evolution into a non-evolvable rank (CanEvolveInto = false) MUST be blocked
	lockedRank := models.PilotRank{
		RankSlug:      "special_locked",
		RankOrder:     6,
		CanEvolveInto: false,
	}
	if _, _, _, err := ComputeEvolutionResult(5, false, edge, lockedRank, stock); err == nil || !strings.Contains(err.Error(), "prohibited") {
		t.Fatalf("expected non-evolvable rank block, got: %v", err)
	}

	// 4. Evolution into an evolvable Admiral (including Fleet Commanders of any evolvable rank) MUST succeed
	admRank := models.PilotRank{
		RankSlug:      "admiral",
		RankOrder:     5,
		CanEvolveInto: true,
	}
	if _, _, _, err := ComputeEvolutionResult(5, false, edge, admRank, stock); err != nil {
		t.Fatalf("expected evolution into evolvable Admiral/Fleet Commander to succeed, got: %v", err)
	}
}

func TestComputeDismantleRetainsOnePlayableCopy(t *testing.T) {
	yield := models.PilotDismantleYield{
		RankSlug:   "commander",
		Tier1Yield: 35,
		Tier2Yield: 16,
		Tier3Yield: 2,
	}

	// Own 4 copies -> dismantle 3 excess duplicates -> 1 playable copy remains
	rem, granted, err := ComputeDismantleResult(4, 3, yield)
	if err != nil {
		t.Fatalf("expected dismantle of 3 excess duplicates to succeed, got: %v", err)
	}
	if rem != 1 {
		t.Fatalf("expected 1 remaining copy, got %d", rem)
	}
	if granted.Tier1 != 105 || granted.Tier2 != 48 || granted.Tier3 != 6 {
		t.Fatalf("unexpected dismantle grant: %+v", granted)
	}

	// Attempting to dismantle all 4 copies MUST fail
	if _, _, err := ComputeDismantleResult(4, 4, yield); err == nil || !strings.Contains(err.Error(), "retain 1 playable copy") {
		t.Fatalf("expected retain-1-copy error, got: %v", err)
	}
}

func makeTestPackCatalog() models.PilotCatalogSnapshot {
	cat := models.NewEmptyPilotCatalogSnapshot()
	ranks := []models.PilotRank{
		{RankSlug: "ensign", DisplayName: "Ensign", RankOrder: 1},
		{RankSlug: "lieutenant", DisplayName: "Lieutenant", RankOrder: 2},
		{RankSlug: "commander", DisplayName: "Commander", RankOrder: 3},
		{RankSlug: "captain", DisplayName: "Captain", RankOrder: 4},
		{RankSlug: "admiral", DisplayName: "Admiral", RankOrder: 5},
		{RankSlug: "grand_admiral", DisplayName: "Grand Admiral", RankOrder: 6},
	}
	cat.RanksOrdered = ranks
	for _, r := range ranks {
		cat.RanksBySlug[r.RankSlug] = r
	}
	pilots := []models.PilotProfile{
		{PilotID: 1, Slug: "ens_1", Name: "Ensign One", RankSlug: "ensign", IsStarter: true, IsEnabled: true},
		{PilotID: 2, Slug: "lt_1", Name: "Lt One", RankSlug: "lieutenant", IsEnabled: true},
		{PilotID: 3, Slug: "cdr_1", Name: "Cdr One", RankSlug: "commander", IsEnabled: true},
		{PilotID: 4, Slug: "capt_1", Name: "Capt One", RankSlug: "captain", IsEnabled: true},
		{PilotID: 5, Slug: "adm_1", Name: "Adm One", RankSlug: "admiral", IsEnabled: true},
		{PilotID: 6, Slug: "gadm_1", Name: "GAdm One", RankSlug: "grand_admiral", IsEnabled: true},
		{PilotID: 7, Slug: "disabled_1", Name: "Disabled", RankSlug: "ensign", IsEnabled: false},
	}
	for _, p := range pilots {
		cat.PilotsByID[p.PilotID] = p
		cat.PilotsBySlug[p.Slug] = p.PilotID
	}
	return cat
}

func TestResolvePackPullsCuratedAndHybridAndGuaranteedRank(t *testing.T) {
	cat := makeTestPackCatalog()
	rng := rand.New(rand.NewSource(42))

	// 1. Curated pack grants exact list of guaranteed pilots
	curated := models.PilotPackConfig{
		PackSlug:           "starter_bundle",
		PackMode:           "curated",
		CardsPerPack:       0,
		GuaranteedPilotIDs: []int{1, 2, 4},
		IsEnabled:          true,
	}
	pulled, err := ResolvePackPulls(curated, cat, rng)
	if err != nil {
		t.Fatalf("curated pack failed: %v", err)
	}
	if len(pulled) != 3 || pulled[0] != 1 || pulled[1] != 2 || pulled[2] != 4 {
		t.Fatalf("unexpected curated pulls: %v", pulled)
	}

	// Curated pack referencing disabled pilot fails cleanly
	badCurated := curated
	badCurated.GuaranteedPilotIDs = []int{1, 7}
	if _, err := ResolvePackPulls(badCurated, cat, rng); err == nil {
		t.Fatalf("expected error for disabled pilot in curated pack")
	}

	// 2. Weighted random pack with at-least Captain guarantee (rankOrder >= 4)
	weighted := models.PilotPackConfig{
		PackSlug:            "officer_drop",
		PackMode:            "weighted_random",
		CardsPerPack:        4,
		RankWeightsJSON:     map[string]int{"ensign": 100}, // Base weight is 100% ensign
		GuaranteedRankSlug:  "captain",
		GuaranteedRankCount: 1,
		GuaranteedRankExact: false,
		IsEnabled:           true,
	}
	for trial := 0; trial < 20; trial++ {
		got, err := ResolvePackPulls(weighted, cat, rng)
		if err != nil {
			t.Fatalf("weighted pack trial %d failed: %v", trial, err)
		}
		if len(got) != 4 {
			t.Fatalf("expected 4 pulls, got %d", len(got))
		}
		highRankCount := 0
		for _, pid := range got {
			rk := cat.RanksBySlug[cat.PilotsByID[pid].RankSlug]
			if rk.RankOrder >= 4 {
				highRankCount++
			}
		}
		if highRankCount < 1 {
			t.Fatalf("expected at least 1 Captain+ pull, got %v", got)
		}
	}

	// 3. Weighted random pack with exact Admiral guarantee
	exactAdm := weighted
	exactAdm.GuaranteedRankSlug = "admiral"
	exactAdm.GuaranteedRankExact = true
	gotExact, err := ResolvePackPulls(exactAdm, cat, rng)
	if err != nil {
		t.Fatalf("exact rank guarantee failed: %v", err)
	}
	if gotExact[0] != 5 {
		t.Fatalf("expected exact Admiral (id 5) in slot 0, got %v", gotExact)
	}

	// 4. Hybrid pack = curated roster + random draws
	hybrid := models.PilotPackConfig{
		PackSlug:            "hybrid_bundle",
		PackMode:            "hybrid",
		CardsPerPack:        2,
		RankWeightsJSON:     map[string]int{"ensign": 50, "lieutenant": 50},
		GuaranteedPilotIDs:  []int{3},
		GuaranteedRankSlug:  "captain",
		GuaranteedRankCount: 1,
		GuaranteedRankExact: true,
		IsEnabled:           true,
	}
	gotHybrid, err := ResolvePackPulls(hybrid, cat, rng)
	if err != nil {
		t.Fatalf("hybrid pack failed: %v", err)
	}
	if len(gotHybrid) != 3 || gotHybrid[0] != 3 || gotHybrid[1] != 4 {
		t.Fatalf("unexpected hybrid pulls (expected [3, 4, <ens/lt>]): %v", gotHybrid)
	}
}

func TestValidatePilotOwnership(t *testing.T) {
	cat := makeTestPackCatalog()
	owned := map[int]int{1: 1, 2: 2}

	if err := ValidatePilotOwnership([]int{0, 1, 2, 1}, owned, cat); err != nil {
		t.Fatalf("expected owned pilots to pass, got: %v", err)
	}
	if err := ValidatePilotOwnership([]int{1, 3}, owned, cat); err == nil || !strings.Contains(err.Error(), "not owned") {
		t.Fatalf("expected unowned pilot error for #3, got: %v", err)
	}
	if err := ValidatePilotOwnership([]int{7}, map[int]int{7: 1}, cat); err == nil || !strings.Contains(err.Error(), "disabled") {
		t.Fatalf("expected disabled pilot error for #7, got: %v", err)
	}
}

func TestValidatePilotPackConfig(t *testing.T) {
	cat := makeTestPackCatalog()

	// Valid curated pack
	curated := models.PilotPackConfig{
		PackSlug:           "starter_squad_alpha",
		DisplayName:        "Starter Squad Alpha",
		PackMode:           "curated",
		GuaranteedPilotIDs: []int{1, 2},
		PriceCents:         499,
		IsEnabled:          true,
	}
	if err := ValidatePilotPackConfig(&curated, cat); err != nil {
		t.Fatalf("expected valid curated pack, got: %v", err)
	}

	// Empty curated pack rejected
	badCurated := curated
	badCurated.GuaranteedPilotIDs = nil
	if err := ValidatePilotPackConfig(&badCurated, cat); err == nil {
		t.Fatalf("expected error for curated pack without guaranteed pilots")
	}

	// Negative priceCents rejected
	badPrice := curated
	badPrice.PriceCents = -100
	if err := ValidatePilotPackConfig(&badPrice, cat); err == nil {
		t.Fatalf("expected error for negative priceCents")
	}

	// Valid weighted random pack with guaranteed Captain+
	weighted := models.PilotPackConfig{
		PackSlug:            "captain_drop",
		DisplayName:         "Captain Drop",
		PackMode:            "weighted_random",
		CardsPerPack:        3,
		RankWeightsJSON:     map[string]int{"ensign": 70, "lieutenant": 30},
		GuaranteedRankSlug:  "captain",
		GuaranteedRankCount: 1,
		IsEnabled:           true,
	}
	if err := ValidatePilotPackConfig(&weighted, cat); err != nil {
		t.Fatalf("expected valid weighted pack, got: %v", err)
	}

	// Invalid guaranteed rank slug rejected
	badRank := weighted
	badRank.GuaranteedRankSlug = "fleet_marshal"
	if err := ValidatePilotPackConfig(&badRank, cat); err == nil {
		t.Fatalf("expected error for unknown guaranteedRankSlug")
	}
}
