package db

import (
	"errors"
	"testing"

	"space-pirates-arena-server/internal/models"
)

func buildEchelonValidationFixtures() (models.PilotCatalogSnapshot, map[string]models.SPAUnitConfig) {
	cat := models.NewEmptyPilotCatalogSnapshot()
	i1, i2, i4, i8 := int16(1), int16(2), int16(4), int16(8)

	ranks := []models.PilotRank{
		{RankSlug: "ensign", DisplayName: "Ensign", RankOrder: 1, BrainLayer: "base_loop", ChainTierGroup: "ensign", CommandScope: "self", AllowedDoctrineLayers: []string{"base_loop"}, MaxPerSquad: 0, CanEvolveInto: true},
		{RankSlug: "lieutenant", DisplayName: "Lieutenant", RankOrder: 2, BrainLayer: "formation", ChainTierGroup: "lieutenant", CommandScope: "squad_fallback", AllowedDoctrineLayers: []string{"formation", "targeting", "tactical", "base_loop"}, MaxPerSquad: 0, CanEvolveInto: true},
		{RankSlug: "commander", DisplayName: "Commander", RankOrder: 3, BrainLayer: "targeting", ChainTierGroup: "commander", CommandScope: "squad", AllowedDoctrineLayers: []string{"macro", "formation", "targeting", "tactical", "base_loop"}, MaxPerSquad: 1, MaxPerBattalion: &i4, MaxPerFleet: &i8, CanEvolveInto: true},
		{RankSlug: "captain", DisplayName: "Captain", RankOrder: 4, BrainLayer: "tactical", ChainTierGroup: "captain", CommandScope: "battalion", AllowedDoctrineLayers: []string{"formation", "targeting", "tactical", "base_loop"}, MaxPerSquad: 1, MaxPerBattalion: &i1, MaxPerFleet: &i2, CanEvolveInto: true},
		{RankSlug: "admiral", DisplayName: "Admiral", RankOrder: 5, BrainLayer: "macro", ChainTierGroup: "admiral", CommandScope: "fleet", AllowedDoctrineLayers: []string{"macro", "base_loop"}, MaxPerSquad: 1, MaxPerBattalion: &i1, MaxPerFleet: &i1, CanPilotCommandShip: true, IsAdmiralTier: true, CanEvolveInto: true},
		{RankSlug: "grand_admiral", DisplayName: "Grand Admiral", RankOrder: 6, BrainLayer: "macro", ChainTierGroup: "admiral", CommandScope: "flagship", AllowedDoctrineLayers: []string{}, MaxPerSquad: 1, MaxPerFleet: &i1, CanPilotCommandShip: false, IsAdmiralTier: false, IsFlagshipOnly: true, CanEvolveInto: false},
	}
	for _, r := range ranks {
		cat.RanksBySlug[r.RankSlug] = r
		cat.RanksOrdered = append(cat.RanksOrdered, r)
	}

	addPilot := func(id int, rank string, isFC bool) {
		cat.PilotsByID[id] = models.PilotProfile{PilotID: id, Slug: rank, RankSlug: rank, IsEnabled: true, IsFleetCommander: isFC}
	}
	// Fleet Commander (Admiral rank) & Fleet Commander (Captain rank): 1..2
	addPilot(1, "admiral", true)
	addPilot(2, "captain", true)
	// Admirals: 10..11
	addPilot(10, "admiral", false)
	addPilot(11, "admiral", false)
	// Captains: 20..22
	addPilot(20, "captain", false)
	addPilot(21, "captain", false)
	addPilot(22, "captain", false)
	// Commanders: 30..38
	for id := 30; id <= 38; id++ {
		addPilot(id, "commander", false)
	}
	// Lieutenants: 40..44
	for id := 40; id <= 44; id++ {
		addPilot(id, "lieutenant", false)
	}
	// Ensigns: 50..54
	for id := 50; id <= 54; id++ {
		addPilot(id, "ensign", false)
	}

	units := map[string]models.SPAUnitConfig{
		"flagship":               {UnitClass: "flagship", IsBase: true, IsCommandShip: true, IsEnabled: true, Speed: 1.8},
		"corner_base":            {UnitClass: "corner_base", IsBase: true, IsEnabled: true},
		"battalion_command_ship": {UnitClass: "battalion_command_ship", IsCommandShip: true, IsEnabled: true},
		"assault_gunship":        {UnitClass: "assault_gunship", IsEnabled: true},
		"viper_interceptor":      {UnitClass: "viper_interceptor", IsEnabled: true},
	}
	return cat, units
}

func TestValidatePlayerFleetPilots_EchelonCapsAndFlagshipIsolation(t *testing.T) {
	cat, units := buildEchelonValidationFixtures()

	// 1. Valid 41-slot roster pattern: 1 Grand Admiral in Flagship (0,0,0), 1 Admiral in Bn1 Command Ship,
	//    2 Captains (1 per battalion), 2 Commanders (1 per squad), 5 Lieutenants in one squad (unlimited),
	//    5 Ensigns in one squad (unlimited).
	valid := []models.PlayerFleetPilotSlot{
		{BattalionIndex: 0, SquadSlot: 0, ShipIndex: 0, UnitClass: "flagship", PilotID: 1},
		{BattalionIndex: 1, SquadSlot: 1, ShipIndex: 0, UnitClass: "battalion_command_ship", PilotID: 10},
		{BattalionIndex: 1, SquadSlot: 1, ShipIndex: 1, UnitClass: "assault_gunship", PilotID: 30},
		{BattalionIndex: 1, SquadSlot: 2, ShipIndex: 0, UnitClass: "assault_gunship", PilotID: 20},
		{BattalionIndex: 2, SquadSlot: 1, ShipIndex: 0, UnitClass: "assault_gunship", PilotID: 21},
		{BattalionIndex: 2, SquadSlot: 1, ShipIndex: 1, UnitClass: "assault_gunship", PilotID: 31},
		// 5 Lieutenants in one squad (max_per_squad = 0 -> unlimited)
		{BattalionIndex: 1, SquadSlot: 3, ShipIndex: 0, UnitClass: "viper_interceptor", PilotID: 40},
		{BattalionIndex: 1, SquadSlot: 3, ShipIndex: 1, UnitClass: "viper_interceptor", PilotID: 41},
		{BattalionIndex: 1, SquadSlot: 3, ShipIndex: 2, UnitClass: "viper_interceptor", PilotID: 42},
		{BattalionIndex: 1, SquadSlot: 3, ShipIndex: 3, UnitClass: "viper_interceptor", PilotID: 43},
		{BattalionIndex: 1, SquadSlot: 3, ShipIndex: 4, UnitClass: "viper_interceptor", PilotID: 44},
		// 5 Ensigns in one squad (max_per_squad = 0 -> unlimited)
		{BattalionIndex: 2, SquadSlot: 4, ShipIndex: 0, UnitClass: "viper_interceptor", PilotID: 50},
		{BattalionIndex: 2, SquadSlot: 4, ShipIndex: 1, UnitClass: "viper_interceptor", PilotID: 51},
		{BattalionIndex: 2, SquadSlot: 4, ShipIndex: 2, UnitClass: "viper_interceptor", PilotID: 52},
		{BattalionIndex: 2, SquadSlot: 4, ShipIndex: 3, UnitClass: "viper_interceptor", PilotID: 53},
		{BattalionIndex: 2, SquadSlot: 4, ShipIndex: 4, UnitClass: "viper_interceptor", PilotID: 54},
	}
	if err := ValidatePlayerFleetPilots(valid, cat, units); err != nil {
		t.Fatalf("expected valid echelon fleet to pass, got: %v", err)
	}

	// 2. Two Admirals across fleet violates 1/Fleet cap and flags both slots in SlotErrors
	twoAdmirals := []models.PlayerFleetPilotSlot{
		{BattalionIndex: 1, SquadSlot: 1, ShipIndex: 0, UnitClass: "battalion_command_ship", PilotID: 10},
		{BattalionIndex: 2, SquadSlot: 1, ShipIndex: 0, UnitClass: "battalion_command_ship", PilotID: 11},
	}
	err := ValidatePlayerFleetPilots(twoAdmirals, cat, units)
	var fve *models.FleetValidationError
	if !errors.As(err, &fve) || len(fve.SlotErrors) < 2 {
		t.Fatalf("expected FleetValidationError with >=2 slot errors for 2 Admirals, got: %v", err)
	}

	// 3. Two Captains in the same battalion violates 1/Battalion cap
	twoCaptSameBn := []models.PlayerFleetPilotSlot{
		{BattalionIndex: 1, SquadSlot: 1, ShipIndex: 0, UnitClass: "assault_gunship", PilotID: 20},
		{BattalionIndex: 1, SquadSlot: 2, ShipIndex: 0, UnitClass: "assault_gunship", PilotID: 21},
	}
	if err := ValidatePlayerFleetPilots(twoCaptSameBn, cat, units); err == nil {
		t.Fatalf("expected 2 Captains in Battalion 1 to fail")
	}

	// 4. Two Commanders in the same squad violates 1/Squad cap
	twoCdrSameSq := []models.PlayerFleetPilotSlot{
		{BattalionIndex: 1, SquadSlot: 1, ShipIndex: 0, UnitClass: "assault_gunship", PilotID: 30},
		{BattalionIndex: 1, SquadSlot: 1, ShipIndex: 1, UnitClass: "assault_gunship", PilotID: 31},
	}
	if err := ValidatePlayerFleetPilots(twoCdrSameSq, cat, units); err == nil {
		t.Fatalf("expected 2 Commanders in same squad to fail")
	}

	// 5. Fleet Commander (Captain ID 2) CAN flex-slot into standard battalion squad bay,
	//    but still cannot pilot a Command Ship unless their rank allows it.
	fcFlexInBattalion := []models.PlayerFleetPilotSlot{
		{BattalionIndex: 1, SquadSlot: 1, ShipIndex: 0, UnitClass: "assault_gunship", PilotID: 2},
	}
	if err := ValidatePlayerFleetPilots(fcFlexInBattalion, cat, units); err != nil {
		t.Fatalf("expected Fleet Commander Captain flex-slotted in assault_gunship to pass, got: %v", err)
	}
	fcCaptInCmdShip := []models.PlayerFleetPilotSlot{
		{BattalionIndex: 1, SquadSlot: 1, ShipIndex: 0, UnitClass: "battalion_command_ship", PilotID: 2},
	}
	if err := ValidatePlayerFleetPilots(fcCaptInCmdShip, cat, units); err == nil {
		t.Fatalf("expected Fleet Commander Captain in Command Ship to fail")
	}

	// 6. Non-Fleet-Commander Admiral cannot be slotted into Flagship sentinel (0,0,0)
	admInFlagship := []models.PlayerFleetPilotSlot{
		{BattalionIndex: 0, SquadSlot: 0, ShipIndex: 0, UnitClass: "flagship", PilotID: 10},
	}
	if err := ValidatePlayerFleetPilots(admInFlagship, cat, units); err == nil {
		t.Fatalf("expected non-Fleet-Commander Admiral in Flagship slot to fail")
	}

	// 7. Non-Admiral cannot pilot Command Ship
	captInCmdShip := []models.PlayerFleetPilotSlot{
		{BattalionIndex: 1, SquadSlot: 1, ShipIndex: 0, UnitClass: "battalion_command_ship", PilotID: 20},
	}
	if err := ValidatePlayerFleetPilots(captInCmdShip, cat, units); err == nil {
		t.Fatalf("expected Captain in Command Ship to fail")
	}
}

func TestNormalizeSPAUnitConfig_PreservesFlagshipSpeed(t *testing.T) {
	u := models.SPAUnitConfig{
		UnitClass: "flagship",
		IsBase:    true,
		HullBase:  2000,
		Speed:     2.4,
	}
	norm := NormalizeSPAUnitConfig(u)
	if norm.Speed != 2.4 {
		t.Fatalf("expected flagship speed 2.4 preserved, got %.2f", norm.Speed)
	}

	uZero := models.SPAUnitConfig{
		UnitClass: "flagship",
		IsBase:    true,
		HullBase:  2000,
		Speed:     0,
	}
	normZero := NormalizeSPAUnitConfig(uZero)
	if normZero.Speed <= 0 {
		t.Fatalf("expected flagship with speed=0 to normalize to positive default speed, got %.2f", normZero.Speed)
	}

	baseZero := models.SPAUnitConfig{
		UnitClass: "corner_base",
		IsBase:    true,
		HullBase:  2000,
		Speed:     0,
	}
	normBase := NormalizeSPAUnitConfig(baseZero)
	if normBase.Speed != 0 {
		t.Fatalf("expected stationary corner_base speed to stay 0, got %.2f", normBase.Speed)
	}
}
