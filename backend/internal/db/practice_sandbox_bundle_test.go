package db

import (
	"testing"

	"space-pirates-arena-server/internal/models"
)

func TestApplyPracticeSandboxBundle_ZeroGlobalCacheMutation(t *testing.T) {
	// Save & restore global SPACache state cleanly
	SPACache.Mu.Lock()
	origLoaded := SPACache.Loaded
	origUnits := SPACache.Units
	origRuleset := SPACache.Ruleset
	origModes := SPACache.GameModes
	origPilots := SPACache.PilotCatalog

	liveCorvette := models.SPAUnitConfig{
		UnitClass:   "lancer_corvette",
		DisplayName: "Lancer Corvette",
		HullBase:    500,
		ShieldBase:  300,
		Speed:       4.0,
		IsEnabled:   true,
	}
	livePilot := models.PilotProfile{
		PilotID:   10,
		Slug:      "ace_live",
		Name:      "Ace Live",
		IsEnabled: true,
	}
	liveMode := models.SPAGameMode{
		ModeKey:     "standard",
		DisplayName: "Standard",
		IsEnabled:   true,
	}
	pilotCat := models.NewEmptyPilotCatalogSnapshot()
	pilotCat.PilotsByID[livePilot.PilotID] = livePilot
	pilotCat.PilotsBySlug[livePilot.Slug] = livePilot.PilotID

	SPACache.Loaded = true
	SPACache.Ruleset = models.SPARuleset{
		RulesetID:        1,
		Name:             "Live Ruleset",
		StartingResource: 1000,
		MaxResourceMeter: 5000,
	}
	SPACache.Units = map[string]models.SPAUnitConfig{
		"lancer_corvette": liveCorvette,
	}
	SPACache.GameModes = []models.SPAGameMode{liveMode}
	SPACache.PilotCatalog = pilotCat
	SPACache.Mu.Unlock()

	defer func() {
		SPACache.Mu.Lock()
		SPACache.Loaded = origLoaded
		SPACache.Units = origUnits
		SPACache.Ruleset = origRuleset
		SPACache.GameModes = origModes
		SPACache.PilotCatalog = origPilots
		SPACache.Mu.Unlock()
	}()

	// Clone room-local snapshot via SnapshotSPAConfig
	roomSnap := SnapshotSPAConfig()

	baseUnitKey := "lancer_corvette"
	baseModeKey := "standard"
	basePilotID := 10
	draftRuleset := models.SPARuleset{
		RulesetID:        99,
		Name:             "Dev Sandbox Ruleset",
		StartingResource: 2500,
		MaxResourceMeter: 8000,
	}
	bundle := &PracticeSandboxBundle{
		AuthorID:       42,
		AuthorUsername: "dev_alpha",
		Ruleset:        &draftRuleset,
		Units: []models.SPAUnitConfig{
			{
				UnitClass:          "lancer_corvette__d42_1",
				DisplayName:        "Lancer Corvette (Draft)",
				HullBase:           999,
				ShieldBase:         777,
				Speed:              6.5,
				IsEnabled:          true,
				DraftMetaStringKey: models.DraftMetaStringKey{BaseID: &baseUnitKey, IsSandboxActive: true},
			},
			{
				UnitClass:   "proto_dreadnought",
				DisplayName: "Proto Dreadnought",
				HullBase:    4000,
				IsEnabled:   true,
			},
		},
		GameModes: []models.SPAGameMode{
			{
				ModeKey:            "standard__d42_1",
				DisplayName:        "Standard (Turbo Draft)",
				IsEnabled:          true,
				DraftMetaStringKey: models.DraftMetaStringKey{BaseID: &baseModeKey, IsSandboxActive: true},
			},
		},
		Pilots: []models.PilotProfile{
			{
				PilotID:   901,
				Slug:      "ace_live_d42",
				Name:      "Ace Live (Buffed Draft)",
				IsEnabled: true,
				DraftMeta: models.DraftMeta{BaseID: &basePilotID, IsSandboxActive: true},
			},
			{
				PilotID:   902,
				Slug:      "proto_pilot",
				Name:      "Proto Pilot",
				IsEnabled: true,
			},
		},
	}

	ApplyPracticeSandboxBundle(&roomSnap, bundle)

	// 1. Cloned unit overwrote live unit in roomSnap
	if got := roomSnap.Units["lancer_corvette"]; got.HullBase != 999 || got.ShieldBase != 777 {
		t.Fatalf("expected overlaid lancer_corvette Hull=999 Shield=777, got Hull=%v Shield=%v", got.HullBase, got.ShieldBase)
	}
	// 2. Net-new unit appended to roomSnap
	if got, ok := roomSnap.Units["proto_dreadnought"]; !ok || got.HullBase != 4000 {
		t.Fatalf("expected net-new proto_dreadnought in roomSnap, got ok=%v hull=%v", ok, got.HullBase)
	}
	// 3. Draft ruleset applied to roomSnap
	if roomSnap.Ruleset.StartingResource != 2500 {
		t.Fatalf("expected roomSnap StartingResource=2500, got %d", roomSnap.Ruleset.StartingResource)
	}
	// 4. Draft game mode replaced base mode in roomSnap
	if len(roomSnap.GameModes) != 1 || roomSnap.GameModes[0].DisplayName != "Standard (Turbo Draft)" {
		t.Fatalf("expected overlaid standard mode, got %+v", roomSnap.GameModes)
	}
	// 5. Draft pilots overlaid (cloned at ID 10 + net-new at ID 902)
	if roomSnap.PilotCatalog.PilotsByID[10].Name != "Ace Live (Buffed Draft)" {
		t.Fatalf("expected cloned pilot overlay at ID 10, got %+v", roomSnap.PilotCatalog.PilotsByID[10])
	}
	if _, ok := roomSnap.PilotCatalog.PilotsByID[902]; !ok {
		t.Fatalf("expected net-new pilot ID 902 in roomSnap")
	}

	// 6. CRITICAL INVARIANT: Global SPACache MUST remain completely untouched!
	liveCheck := SnapshotSPAConfig()
	if liveCheck.Units["lancer_corvette"].HullBase != 500 {
		t.Fatalf("GLOBAL CACHE MUTATION: SPACache lancer_corvette Hull changed to %v", liveCheck.Units["lancer_corvette"].HullBase)
	}
	if _, leaked := liveCheck.Units["proto_dreadnought"]; leaked {
		t.Fatalf("GLOBAL CACHE MUTATION: net-new draft unit leaked into SPACache")
	}
	if liveCheck.Ruleset.StartingResource != 1000 {
		t.Fatalf("GLOBAL CACHE MUTATION: SPACache Ruleset changed to %d", liveCheck.Ruleset.StartingResource)
	}
	if liveCheck.GameModes[0].DisplayName != "Standard" {
		t.Fatalf("GLOBAL CACHE MUTATION: SPACache GameMode changed to %q", liveCheck.GameModes[0].DisplayName)
	}
	if liveCheck.PilotCatalog.PilotsByID[10].Name != "Ace Live" {
		t.Fatalf("GLOBAL CACHE MUTATION: SPACache Pilot 10 changed to %q", liveCheck.PilotCatalog.PilotsByID[10].Name)
	}
	if _, leaked := liveCheck.PilotCatalog.PilotsByID[902]; leaked {
		t.Fatalf("GLOBAL CACHE MUTATION: net-new draft pilot leaked into SPACache")
	}
}
