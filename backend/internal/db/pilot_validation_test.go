package db

import (
	"fmt"
	"strings"
	"testing"

	"space-pirates-arena-server/internal/models"
)

func buildTestCatalogAndUnitsForFleetValidation() (models.PilotCatalogSnapshot, map[string]models.SPAUnitConfig) {
	cat := models.NewEmptyPilotCatalogSnapshot()
	i1, i2, i4, i8 := int16(1), int16(2), int16(4), int16(8)
	ranks := []models.PilotRank{
		{RankSlug: "ensign", DisplayName: "Ensign", Abbreviation: "ENS", RankOrder: 1, BrainLayer: "base_loop", ChainTierGroup: "ensign", MaxPerSquad: 5, CanEvolveInto: true},
		{RankSlug: "lieutenant", DisplayName: "Lieutenant", Abbreviation: "LT", RankOrder: 2, BrainLayer: "formation", ChainTierGroup: "lieutenant", MaxPerSquad: 1, MaxPerBattalion: &i4, MaxPerFleet: &i8, CanEvolveInto: true},
		{RankSlug: "commander", DisplayName: "Commander", Abbreviation: "CDR", RankOrder: 3, BrainLayer: "targeting", ChainTierGroup: "commander", MaxPerSquad: 1, MaxPerBattalion: &i4, MaxPerFleet: &i8, CanEvolveInto: true},
		{RankSlug: "captain", DisplayName: "Captain", Abbreviation: "CAPT", RankOrder: 4, BrainLayer: "tactical", ChainTierGroup: "captain", MaxPerSquad: 1, MaxPerBattalion: &i4, MaxPerFleet: &i8, CanEvolveInto: true},
		{RankSlug: "admiral", DisplayName: "Admiral", Abbreviation: "ADM", RankOrder: 5, BrainLayer: "macro", ChainTierGroup: "admiral", MaxPerSquad: 1, MaxPerBattalion: &i1, MaxPerFleet: &i2, CanPilotCommandShip: true, IsAdmiralTier: true, CanEvolveInto: true},
		{RankSlug: "grand_admiral", DisplayName: "Grand Admiral", Abbreviation: "GADM", RankOrder: 6, BrainLayer: "macro", ChainTierGroup: "admiral", MaxPerSquad: 1, MaxPerBattalion: &i1, MaxPerFleet: &i1, CanPilotCommandShip: true, IsAdmiralTier: true, CanEvolveInto: false},
	}
	for _, r := range ranks {
		cat.RanksBySlug[r.RankSlug] = r
		cat.RanksOrdered = append(cat.RanksOrdered, r)
	}

	nextID := 1
	addPilots := func(rankSlug string, count int) {
		for i := 0; i < count; i++ {
			p := models.PilotProfile{
				PilotID:   nextID,
				Slug:      fmt.Sprintf("%s_%d", rankSlug, nextID),
				Name:      fmt.Sprintf("%s %d", rankSlug, nextID),
				RankSlug:  rankSlug,
				IsEnabled: true,
			}
			cat.PilotsByID[p.PilotID] = p
			cat.PilotsBySlug[p.Slug] = p.PilotID
			nextID++
		}
	}
	addPilots("grand_admiral", 2) // IDs 1..2
	addPilots("admiral", 3)       // IDs 3..5
	addPilots("captain", 10)      // IDs 6..15
	addPilots("commander", 10)    // IDs 16..25
	addPilots("lieutenant", 10)   // IDs 26..35
	addPilots("ensign", 20)       // IDs 36..55

	units := map[string]models.SPAUnitConfig{
		"viper_interceptor":      {UnitClass: "viper_interceptor", IsEnabled: true},
		"battalion_command_ship": {UnitClass: "battalion_command_ship", IsCommandShip: true, IsEnabled: true},
		"corner_base":            {UnitClass: "corner_base", IsBase: true, IsEnabled: true},
		"flagship":               {UnitClass: "flagship", IsBase: false, IsEnabled: true},
	}
	// Mark Captain ID 15 as a Fleet Commander to verify rank-agnostic Flagship slotting & flex-slotting
	fcPilot := cat.PilotsByID[15]
	fcPilot.IsFleetCommander = true
	cat.PilotsByID[15] = fcPilot
	return cat, units
}

func TestValidatePlayerFleetPilots40SlotsAndConstraints(t *testing.T) {
	cat, units := buildTestCatalogAndUnitsForFleetValidation()

	// Build a valid full 40-pilot fleet:
	//   Battalion 1 Squad 1: Grand Admiral (1) in Command Ship + Capt(6), Cdr(16), Lt(26), Ens(36)
	//   Battalion 2 Squad 1: Admiral (3) in Command Ship + Capt(10), Cdr(20), Lt(30), Ens(44)
	//   Remaining 6 squads: Capt + Cdr + Lt + 2 Ensigns each => total 40 unique pilots!
	var valid40 []models.PlayerFleetPilotSlot
	captID, cdrID, ltID, ensID := 6, 16, 26, 36
	for b := int16(1); b <= 2; b++ {
		for q := int16(1); q <= 4; q++ {
			if q == 1 {
				admID := 1 // Grand Admiral in Battalion 1
				if b == 2 {
					admID = 3 // Admiral in Battalion 2
				}
				valid40 = append(valid40,
					models.PlayerFleetPilotSlot{BattalionIndex: b, SquadSlot: q, ShipIndex: 0, UnitClass: "battalion_command_ship", PilotID: admID},
					models.PlayerFleetPilotSlot{BattalionIndex: b, SquadSlot: q, ShipIndex: 1, UnitClass: "viper_interceptor", PilotID: captID},
					models.PlayerFleetPilotSlot{BattalionIndex: b, SquadSlot: q, ShipIndex: 2, UnitClass: "viper_interceptor", PilotID: cdrID},
					models.PlayerFleetPilotSlot{BattalionIndex: b, SquadSlot: q, ShipIndex: 3, UnitClass: "viper_interceptor", PilotID: ltID},
					models.PlayerFleetPilotSlot{BattalionIndex: b, SquadSlot: q, ShipIndex: 4, UnitClass: "viper_interceptor", PilotID: ensID},
				)
				captID++
				cdrID++
				ltID++
				ensID++
			} else {
				valid40 = append(valid40,
					models.PlayerFleetPilotSlot{BattalionIndex: b, SquadSlot: q, ShipIndex: 0, UnitClass: "viper_interceptor", PilotID: captID},
					models.PlayerFleetPilotSlot{BattalionIndex: b, SquadSlot: q, ShipIndex: 1, UnitClass: "viper_interceptor", PilotID: cdrID},
					models.PlayerFleetPilotSlot{BattalionIndex: b, SquadSlot: q, ShipIndex: 2, UnitClass: "viper_interceptor", PilotID: ltID},
					models.PlayerFleetPilotSlot{BattalionIndex: b, SquadSlot: q, ShipIndex: 3, UnitClass: "viper_interceptor", PilotID: ensID},
					models.PlayerFleetPilotSlot{BattalionIndex: b, SquadSlot: q, ShipIndex: 4, UnitClass: "viper_interceptor", PilotID: ensID + 1},
				)
				captID++
				cdrID++
				ltID++
				ensID += 2
			}
		}
	}
	if len(valid40) != 40 {
		t.Fatalf("expected 40 slots, got %d", len(valid40))
	}
	if err := ValidatePlayerFleetPilots(valid40, cat, units); err != nil {
		t.Fatalf("expected valid 40-pilot fleet to pass, got error: %v", err)
	}

	// 1. Duplicate pilot_id across battalions MUST fail
	dupTest := append([]models.PlayerFleetPilotSlot(nil), valid40...)
	dupTest[39].PilotID = dupTest[0].PilotID
	if err := ValidatePlayerFleetPilots(dupTest, cat, units); err == nil || !strings.Contains(err.Error(), "duplicate pilot_id") {
		t.Fatalf("expected duplicate pilot_id error, got: %v", err)
	}

	// 2. Non-Admiral in Command Ship MUST fail
	nonAdmCmd := []models.PlayerFleetPilotSlot{
		{BattalionIndex: 1, SquadSlot: 1, ShipIndex: 0, UnitClass: "battalion_command_ship", PilotID: 6}, // Captain
	}
	if err := ValidatePlayerFleetPilots(nonAdmCmd, cat, units); err == nil || !strings.Contains(err.Error(), "Admiral-tier") {
		t.Fatalf("expected non-Admiral Command Ship error, got: %v", err)
	}

	// 3. Officer rank stacking (2 Captains in same squad) MUST fail
	officerStack := []models.PlayerFleetPilotSlot{
		{BattalionIndex: 1, SquadSlot: 1, ShipIndex: 0, UnitClass: "viper_interceptor", PilotID: 6},
		{BattalionIndex: 1, SquadSlot: 1, ShipIndex: 1, UnitClass: "viper_interceptor", PilotID: 7},
	}
	if err := ValidatePlayerFleetPilots(officerStack, cat, units); err == nil || !strings.Contains(err.Error(), "squad cap exceeded") {
		t.Fatalf("expected officer squad cap error, got: %v", err)
	}

	// 4. Two Admiral-tier pilots in same battalion (Grand Admiral + Admiral) MUST fail
	twoAdmBatt := []models.PlayerFleetPilotSlot{
		{BattalionIndex: 1, SquadSlot: 1, ShipIndex: 0, UnitClass: "battalion_command_ship", PilotID: 1}, // Grand Admiral
		{BattalionIndex: 1, SquadSlot: 2, ShipIndex: 0, UnitClass: "battalion_command_ship", PilotID: 3}, // Admiral
	}
	if err := ValidatePlayerFleetPilots(twoAdmBatt, cat, units); err == nil || !strings.Contains(err.Error(), "Admiral-tier battalion cap") {
		t.Fatalf("expected Admiral-tier battalion cap error, got: %v", err)
	}

	// 5. Two Grand Admirals across Battalion 1 and Battalion 2 MUST fail
	twoGAdm := []models.PlayerFleetPilotSlot{
		{BattalionIndex: 1, SquadSlot: 1, ShipIndex: 0, UnitClass: "battalion_command_ship", PilotID: 1},
		{BattalionIndex: 2, SquadSlot: 1, ShipIndex: 0, UnitClass: "battalion_command_ship", PilotID: 2},
	}
	if err := ValidatePlayerFleetPilots(twoGAdm, cat, units); err == nil || !strings.Contains(err.Error(), "fleet cap exceeded") {
		t.Fatalf("expected Grand Admiral fleet cap error, got: %v", err)
	}

	// 6. Rank-agnostic Fleet Commander (Captain ID 15) CAN slot into Flagship sentinel (0,0,0)
	fcFlagship := []models.PlayerFleetPilotSlot{
		{BattalionIndex: 0, SquadSlot: 0, ShipIndex: 0, UnitClass: "flagship", PilotID: 15},
	}
	if err := ValidatePlayerFleetPilots(fcFlagship, cat, units); err != nil {
		t.Fatalf("expected Fleet Commander Captain in Flagship slot (0,0,0) to succeed, got: %v", err)
	}

	// 7. Non-Fleet Commander MUST be rejected from Flagship sentinel (0,0,0)
	nonFcFlagship := []models.PlayerFleetPilotSlot{
		{BattalionIndex: 0, SquadSlot: 0, ShipIndex: 0, UnitClass: "flagship", PilotID: 6},
	}
	if err := ValidatePlayerFleetPilots(nonFcFlagship, cat, units); err == nil || !strings.Contains(err.Error(), "Fleet Commander") {
		t.Fatalf("expected non-Fleet Commander Flagship error, got: %v", err)
	}

	// 8. Fleet Commander (Captain ID 15) CAN flex-slot into standard battalion squad bay
	fcFlexSlot := []models.PlayerFleetPilotSlot{
		{BattalionIndex: 1, SquadSlot: 1, ShipIndex: 0, UnitClass: "viper_interceptor", PilotID: 15},
	}
	if err := ValidatePlayerFleetPilots(fcFlexSlot, cat, units); err != nil {
		t.Fatalf("expected Fleet Commander flex-slotting into regular bay to succeed, got: %v", err)
	}
}
