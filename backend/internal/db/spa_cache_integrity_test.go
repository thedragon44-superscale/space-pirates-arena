package db

import (
	"database/sql"
	"encoding/json"
	"reflect"
	"testing"
	"time"

	"space-pirates-arena-server/internal/models"
)

func TestHydrateSPAGameModeRulesPreservesDefaultBooleans(t *testing.T) {
	SPACache.Mu.Lock()
	origLoaded := SPACache.Loaded
	origRuleset := SPACache.Ruleset
	SPACache.Loaded = true
	SPACache.Ruleset = models.SPARuleset{
		RulesetID:               1,
		StartingResource:        1200,
		MaxResourceMeter:        6000,
		PassiveCapitalPerSec:    15,
		MaxActiveUnitsPerSeat:   28,
		MatchTimeLimitSec:       900,
		TiebreakerMode:          "highest_capital",
		BasePointDefenseEnabled: true,
		BaseSafeZoneRadius:      420,
		Tuning:                  models.DefaultSPATuningConfig(),
	}
	SPACache.Mu.Unlock()

	defer func() {
		SPACache.Mu.Lock()
		SPACache.Loaded = origLoaded
		SPACache.Ruleset = origRuleset
		SPACache.Mu.Unlock()
	}()

	// Sparse JSONB with omitted default-true booleans and sentinels.
	var rulesFromHelper models.SPAGameModeRules
	hydrateSPAGameModeRules([]byte(`{"spawnBase": true}`), &rulesFromHelper)

	var rulesFromExplicitRS models.SPAGameModeRules
	hydrateSPAGameModeRulesWithRuleset([]byte(`{"spawnBase": true}`), &rulesFromExplicitRS, SPACache.Ruleset)

	if !reflect.DeepEqual(rulesFromHelper, rulesFromExplicitRS) {
		t.Fatalf("expected hydrateSPAGameModeRules and hydrateSPAGameModeRulesWithRuleset to match:\nhelper=%+v\ncache =%+v", rulesFromHelper, rulesFromExplicitRS)
	}
	if !rulesFromHelper.AllowTeams ||
		!rulesFromHelper.SharedAlliedHealing ||
		!rulesFromHelper.EnableHarvesters ||
		!rulesFromHelper.AllowPlayerPilots ||
		!rulesFromHelper.RespawnPreservesPilots ||
		!rulesFromHelper.BasePointDefenseEnabled {
		t.Fatalf("expected omitted default-true booleans to hydrate true, got %+v", rulesFromHelper)
	}
	if rulesFromHelper.DeployCooldownMult != 1.0 || rulesFromHelper.CargoDropPctOverride != -1 || rulesFromHelper.DuelMaxSquadSize != 5 {
		t.Fatalf("expected default numeric sentinels (1.0, -1, 5), got deployMult=%v cargoDrop=%v duelMax=%d",
			rulesFromHelper.DeployCooldownMult, rulesFromHelper.CargoDropPctOverride, rulesFromHelper.DuelMaxSquadSize)
	}
	if rulesFromHelper.StartingResource != 1200 || rulesFromHelper.MaxResourceMeter != 6000 || rulesFromHelper.BaseSafeZoneRadius != 420 {
		t.Fatalf("expected fallback from active ruleset, got start=%d max=%d safeZone=%v",
			rulesFromHelper.StartingResource, rulesFromHelper.MaxResourceMeter, rulesFromHelper.BaseSafeZoneRadius)
	}

	// Explicit false values must be respected and NOT overwritten back to true.
	var explicitFalse models.SPAGameModeRules
	hydrateSPAGameModeRules([]byte(`{"allowTeams": false, "enableHarvesters": false, "allowPlayerPilots": false}`), &explicitFalse)
	if explicitFalse.AllowTeams || explicitFalse.EnableHarvesters || explicitFalse.AllowPlayerPilots {
		t.Fatalf("expected explicit false JSONB keys to stay false, got %+v", explicitFalse)
	}

	// scanSPAGameModeFullRow uses hydrateSPAGameModeRules identically.
	now := time.Now().UTC()
	scanned, err := scanSPAGameModeFullRow(func(dest ...interface{}) error {
		*(dest[0].(*string)) = "custom_sparse"
		*(dest[1].(*string)) = "Custom Sparse"
		*(dest[2].(*string)) = ""
		*(dest[3].(*string)) = "#38bdf8"
		*(dest[4].(*bool)) = false
		*(dest[5].(*bool)) = true
		*(dest[6].(*int)) = 1
		*(dest[7].(*bool)) = true
		*(dest[8].(*[]byte)) = []byte(`[]`)
		*(dest[9].(*int)) = 2
		*(dest[10].(*int)) = 4
		*(dest[11].(*[]byte)) = []byte(`{}`)
		*(dest[12].(*[]byte)) = []byte(`{}`)
		*(dest[13].(*string)) = ""
		*(dest[14].(*[]byte)) = []byte(`[]`)
		*(dest[15].(*time.Time)) = now
		*(dest[16].(*sql.NullInt64)) = sql.NullInt64{}
		*(dest[17].(*string)) = ""
		*(dest[18].(*bool)) = false
		*(dest[19].(*bool)) = true
		*(dest[20].(*sql.NullString)) = sql.NullString{}
		return nil
	})
	if err != nil {
		t.Fatalf("scanSPAGameModeFullRow failed: %v", err)
	}
	if !scanned.Rules.AllowTeams || !scanned.Rules.SharedAlliedHealing || !scanned.Rules.EnableHarvesters || !scanned.Rules.AllowPlayerPilots || !scanned.Rules.RespawnPreservesPilots {
		t.Fatalf("expected scanSPAGameModeFullRow to preserve default-true booleans on empty JSONB, got %+v", scanned.Rules)
	}
}

func TestCacheGettersReturnIsolatedCopies(t *testing.T) {
	// Save & restore global caches.
	CampaignCache.Mu.Lock()
	origChars := CampaignCache.Characters
	origCutscenes := CampaignCache.Cutscenes
	origBarks := CampaignCache.Barks
	origCampaigns := CampaignCache.Campaigns

	facID := 5
	authorID := 11
	mapID := 22
	rsID := 33
	leftCharID := 1
	CampaignCache.Characters = []models.NarrativeCharacter{
		{
			ID:        1,
			Slug:      "hero",
			Name:      "Hero",
			FactionID: &facID,
			Expressions: []models.NarrativeExpression{
				{ID: 1, CharacterID: 1, ExpressionTag: "neutral", FramingJSON: json.RawMessage(`{"scale":1}`)},
			},
		},
	}
	CampaignCache.Cutscenes = []models.Cutscene{
		{
			ID:        10,
			Slug:      "intro",
			Title:     "Intro",
			DraftMeta: models.DraftMeta{AuthorID: &authorID, IsPublished: true},
			Beats: []models.CutsceneBeat{
				{ID: 100, CutsceneID: 10, LeftCharacterID: &leftCharID, StageCueJSON: json.RawMessage(`{"fx":"fade"}`)},
			},
		},
	}
	CampaignCache.Barks = []models.TelemetryBark{
		{ID: 7, CommanderID: &authorID, FactionID: &facID, TriggerKey: "kill"},
	}
	CampaignCache.Campaigns = []models.Campaign{
		{
			ID: 1,
			Missions: []models.CampaignMission{
				{
					ID:                   50,
					CampaignID:           1,
					Title:                "Mission 1",
					MapID:                &mapID,
					RulesetID:            &rsID,
					AllowedUnitClassIDs:  []string{"assault"},
					RewardUnitClassIDs:   []string{"recon"},
					MissionOverridesJSON: json.RawMessage(`{"aiDifficulty":"corsair"}`),
					DraftMeta:            models.DraftMeta{AuthorID: &authorID, IsPublished: true},
				},
			},
		},
	}
	CampaignCache.Mu.Unlock()

	SPACache.Mu.Lock()
	origPlayerCos := SPACache.PlayerCosmetics
	origKits := SPACache.CosmeticKits
	origKitsByWire := SPACache.CosmeticKitsByWireID
	origAllRS := SPACache.AllRulesets

	kitAuthor := 9
	kit := models.SPACosmeticKit{ID: 3, WireID: 3, Slug: "gold", DraftMeta: models.DraftMeta{AuthorID: &kitAuthor, IsPublished: true}}
	SPACache.CosmeticKits = []models.SPACosmeticKit{kit}
	SPACache.CosmeticKitsByWireID = map[uint16]models.SPACosmeticKit{3: kit}
	SPACache.AllRulesets = []models.SPARuleset{{RulesetID: 33, Name: "Live", DraftMeta: models.DraftMeta{AuthorID: &authorID, IsPublished: true}}}
	SPACache.PlayerCosmetics = map[int]*models.SPAPlayerCosmeticsSnapshot{
		77: {
			PlayerID:       77,
			OwnedWireIDs:   map[uint16]bool{3: true},
			LoadoutsByUnit: map[string]models.SPACosmeticLoadout{DefaultCosmeticLoadoutUnitKey: {SkinWireID: 3}},
		},
	}
	SPACache.Mu.Unlock()

	defer func() {
		CampaignCache.Mu.Lock()
		CampaignCache.Characters = origChars
		CampaignCache.Cutscenes = origCutscenes
		CampaignCache.Barks = origBarks
		CampaignCache.Campaigns = origCampaigns
		CampaignCache.Mu.Unlock()

		SPACache.Mu.Lock()
		SPACache.PlayerCosmetics = origPlayerCos
		SPACache.CosmeticKits = origKits
		SPACache.CosmeticKitsByWireID = origKitsByWire
		SPACache.AllRulesets = origAllRS
		SPACache.Mu.Unlock()
	}()

	// Mutate SnapshotCampaignAdmin output aggressively.
	snap := SnapshotCampaignAdmin()
	*snap.Characters[0].FactionID = 999
	snap.Characters[0].Expressions[0].FramingJSON[0] = 'X'
	*snap.Cutscenes[0].AuthorID = 999
	*snap.Cutscenes[0].Beats[0].LeftCharacterID = 999
	snap.Cutscenes[0].Beats[0].StageCueJSON[0] = 'X'
	*snap.Barks[0].CommanderID = 999
	*snap.Campaigns[0].Missions[0].RulesetID = 999
	snap.Campaigns[0].Missions[0].AllowedUnitClassIDs[0] = "mutated"
	snap.Campaigns[0].Missions[0].MissionOverridesJSON[0] = 'X'

	// Mutate GetCampaignMissionByID, GetCutsceneByID, GetSPARulesetByID.
	m, ok := GetCampaignMissionByID(50)
	if !ok {
		t.Fatal("expected mission 50 in cache")
	}
	*m.MapID = 888
	m.MissionOverridesJSON[0] = 'Y'

	cs, ok := GetCutsceneByID(10)
	if !ok {
		t.Fatal("expected cutscene 10 in cache")
	}
	*cs.AuthorID = 888

	rs, ok := GetSPARulesetByID(33)
	if !ok {
		t.Fatal("expected ruleset 33 in cache")
	}
	*rs.AuthorID = 888

	// Mutate PlayerCosmetics & CosmeticKits getters.
	pCos, ok := GetPlayerCosmeticsCached(77)
	if !ok {
		t.Fatal("expected player 77 cosmetics in cache")
	}
	pCos.OwnedWireIDs[99] = true
	pCos.LoadoutsByUnit["assault"] = models.SPACosmeticLoadout{SkinWireID: 99}

	kits, _ := GetSPACosmeticKitsCatalog()
	*kits[0].AuthorID = 888
	byWire, ok := GetSPACosmeticKitByWireID(3)
	if !ok {
		t.Fatal("expected kit wire 3 in cache")
	}
	*byWire.AuthorID = 777

	// Verify underlying caches are completely untouched.
	fresh := SnapshotCampaignAdmin()
	if *fresh.Characters[0].FactionID != 5 || string(fresh.Characters[0].Expressions[0].FramingJSON) != `{"scale":1}` {
		t.Fatalf("CampaignCache.Characters was mutated via getter")
	}
	if *fresh.Cutscenes[0].AuthorID != 11 || *fresh.Cutscenes[0].Beats[0].LeftCharacterID != 1 || string(fresh.Cutscenes[0].Beats[0].StageCueJSON) != `{"fx":"fade"}` {
		t.Fatalf("CampaignCache.Cutscenes was mutated via getter")
	}
	if *fresh.Barks[0].CommanderID != 11 {
		t.Fatalf("CampaignCache.Barks was mutated via getter")
	}
	fm := fresh.Campaigns[0].Missions[0]
	if *fm.MapID != 22 || *fm.RulesetID != 33 || fm.AllowedUnitClassIDs[0] != "assault" || string(fm.MissionOverridesJSON) != `{"aiDifficulty":"corsair"}` {
		t.Fatalf("CampaignCache.Campaigns mission was mutated via getter")
	}

	freshRS, _ := GetSPARulesetByID(33)
	if *freshRS.AuthorID != 11 {
		t.Fatalf("SPACache.AllRulesets was mutated via GetSPARulesetByID")
	}

	freshCos, _ := GetPlayerCosmeticsCached(77)
	if freshCos.OwnedWireIDs[99] || len(freshCos.LoadoutsByUnit) != 1 {
		t.Fatalf("SPACache.PlayerCosmetics was mutated via getter: %+v", freshCos)
	}
	freshKit, _ := GetSPACosmeticKitByWireID(3)
	if *freshKit.AuthorID != 9 {
		t.Fatalf("SPACache.CosmeticKits was mutated via getter")
	}
}

func TestNilConnGuardsReturnErrors(t *testing.T) {
	origConn := Conn
	Conn = nil
	defer func() { Conn = origConn }()

	checks := []struct {
		name string
		err  error
	}{
		{"SetSPAUnitSandboxActive", SetSPAUnitSandboxActive("assault", true)},
		{"DeactivateSPAUnitConfig", DeactivateSPAUnitConfig("assault")},
		{"SetSPARulesetSandboxActive", SetSPARulesetSandboxActive(1, true)},
		{"DeactivateSPARuleset", DeactivateSPARuleset(1)},
		{"SetSPAGameModeSandboxActive", SetSPAGameModeSandboxActive("custom", true)},
		{"DeactivateSPAGameMode", DeactivateSPAGameMode("custom")},
		{"SetSPACosmeticKitSandboxActive", SetSPACosmeticKitSandboxActive(1, true)},
		{"DeactivateSPACosmeticKit", DeactivateSPACosmeticKit(1)},
	}
	for _, c := range checks {
		if c.err == nil {
			t.Errorf("%s returned nil error when Conn == nil", c.name)
		}
	}

	if _, err := CloneSPAUnitToDraft("assault", 1); err == nil {
		t.Errorf("CloneSPAUnitToDraft returned nil error when Conn == nil")
	}
	if _, err := CloneSPARulesetToDraft(1, 1); err == nil {
		t.Errorf("CloneSPARulesetToDraft returned nil error when Conn == nil")
	}
	if _, err := CloneSPAGameModeToDraft("custom", 1); err == nil {
		t.Errorf("CloneSPAGameModeToDraft returned nil error when Conn == nil")
	}
	if _, err := CloneSPACosmeticKitToDraft(1, 1); err == nil {
		t.Errorf("CloneSPACosmeticKitToDraft returned nil error when Conn == nil")
	}
	if _, err := PublishSPACosmeticKit(1); err == nil {
		t.Errorf("PublishSPACosmeticKit returned nil error when Conn == nil")
	}
}
