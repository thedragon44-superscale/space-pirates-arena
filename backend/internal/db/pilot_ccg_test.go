package db

import (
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

	// 3. Evolution into grand_admiral MUST be strictly blocked
	gadmRank := models.PilotRank{
		RankSlug:      "grand_admiral",
		RankOrder:     6,
		CanEvolveInto: false,
	}
	if _, _, _, err := ComputeEvolutionResult(5, false, edge, gadmRank, stock); err == nil || !strings.Contains(err.Error(), "prohibited") {
		t.Fatalf("expected grand_admiral evolution block, got: %v", err)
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
