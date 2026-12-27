package spacePiratesArena

import (
	"bytes"
	"math"
	"testing"

	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

// buildTestPilotCatalog mirrors the seeded PostgreSQL catalog schema (migration 030)
// for deterministic, DB-free unit testing of the 60Hz Pilot Brain engine.
func buildTestPilotCatalog() models.PilotCatalogSnapshot {
	cat := models.NewEmptyPilotCatalogSnapshot()
	i1 := int16(1)
	i2 := int16(2)
	i4 := int16(4)
	i8 := int16(8)

	ranks := []models.PilotRank{
		{RankSlug: "ensign", DisplayName: "Ensign", Abbreviation: "ENS", RankOrder: 1, BrainLayer: "base_loop", ChainTierGroup: "ensign", CommandScope: "self", AllowedDoctrineLayers: []string{"base_loop"}, MaxPerSquad: 0, CanEvolveInto: true},
		{RankSlug: "lieutenant", DisplayName: "Lieutenant", Abbreviation: "LT", RankOrder: 2, BrainLayer: "formation", ChainTierGroup: "lieutenant", CommandScope: "squad_fallback", AllowedDoctrineLayers: []string{"formation", "targeting", "tactical", "base_loop"}, MaxPerSquad: 0, CanEvolveInto: true},
		{RankSlug: "commander", DisplayName: "Commander", Abbreviation: "CDR", RankOrder: 3, BrainLayer: "targeting", ChainTierGroup: "commander", CommandScope: "squad", AllowedDoctrineLayers: []string{"macro", "formation", "targeting", "tactical", "base_loop"}, MaxPerSquad: 1, MaxPerBattalion: &i4, MaxPerFleet: &i8, CanEvolveInto: true},
		{RankSlug: "captain", DisplayName: "Captain", Abbreviation: "CAPT", RankOrder: 4, BrainLayer: "tactical", ChainTierGroup: "captain", CommandScope: "battalion", AllowedDoctrineLayers: []string{"formation", "targeting", "tactical", "base_loop"}, MaxPerSquad: 1, MaxPerBattalion: &i1, MaxPerFleet: &i2, CanEvolveInto: true},
		{RankSlug: "admiral", DisplayName: "Admiral", Abbreviation: "ADM", RankOrder: 5, BrainLayer: "macro", ChainTierGroup: "admiral", CommandScope: "fleet", AllowedDoctrineLayers: []string{"macro", "base_loop"}, MaxPerSquad: 1, MaxPerBattalion: &i1, MaxPerFleet: &i1, CanPilotCommandShip: true, IsAdmiralTier: true, CanEvolveInto: true},
		{RankSlug: "grand_admiral", DisplayName: "Grand Admiral", Abbreviation: "GADM", RankOrder: 6, BrainLayer: "macro", ChainTierGroup: "admiral", CommandScope: "flagship", AllowedDoctrineLayers: []string{}, MaxPerSquad: 1, MaxPerFleet: &i1, CanPilotCommandShip: false, IsAdmiralTier: false, IsFlagshipOnly: true, CanEvolveInto: false},
	}
	for _, r := range ranks {
		cat.RanksBySlug[r.RankSlug] = r
		cat.RanksOrdered = append(cat.RanksOrdered, r)
	}

	doctrines := []models.CatalogDoctrine{
		// Ensign defaults per layer
		{DoctrineID: 1, Slug: "ensign_default_base_loop", BrainLayer: "base_loop", MinRankOrder: 1, IsEnsignDefault: true, Aggression: 0.55, Caution: 0.35, CohesionWeight: 0.45, DisengageHPPct: 0.15, EngagementRangeMult: 1.0, SpacingPx: 72, TargetPriority: "nearest_threat", TacticalManeuver: "hold_engage", MacroObjective: "combat_skirmish", FormationShape: "none", FormationPlacement: "center", IsEnabled: true},
		{DoctrineID: 2, Slug: "ensign_default_formation", BrainLayer: "formation", MinRankOrder: 1, IsEnsignDefault: true, SpacingPx: 84, FormationShape: "none", FormationPlacement: "center", IsEnabled: true},
		{DoctrineID: 3, Slug: "ensign_default_targeting", BrainLayer: "targeting", MinRankOrder: 1, IsEnsignDefault: true, TargetPriority: "nearest_threat", IsEnabled: true},
		{DoctrineID: 4, Slug: "ensign_default_tactical", BrainLayer: "tactical", MinRankOrder: 1, IsEnsignDefault: true, TacticalManeuver: "hold_engage", DisengageHPPct: 0.15, EngagementRangeMult: 1.0, FlankAngleDeg: 0, IsEnabled: true},
		{DoctrineID: 5, Slug: "ensign_default_macro", BrainLayer: "macro", MinRankOrder: 1, IsEnsignDefault: true, MacroObjective: "combat_skirmish", IsEnabled: true},
		// 3 Squad-Cohesive Base Loops
		{DoctrineID: 6, Slug: "harvester_loop", BrainLayer: "base_loop", MinRankOrder: 1, Aggression: 0.25, Caution: 0.75, CohesionWeight: 0.65, DisengageHPPct: 0.30, EngagementRangeMult: 0.95, SpacingPx: 78, TargetPriority: "ally_harvester_escort", TacticalManeuver: "screen_intercept", MacroObjective: "defend_ally_harvesters", FormationShape: "none", FormationPlacement: "rear", IsEnabled: true},
		{DoctrineID: 7, Slug: "repair_loop", BrainLayer: "base_loop", MinRankOrder: 1, Aggression: 0.20, Caution: 0.75, CohesionWeight: 0.80, DisengageHPPct: 0.30, EngagementRangeMult: 1.05, SpacingPx: 76, TargetPriority: "ally_base_defense", TacticalManeuver: "kite_standoff", MacroObjective: "defend_ally_base", FormationShape: "none", FormationPlacement: "rear", IsEnabled: true},
		{DoctrineID: 8, Slug: "skirmish_nearest", BrainLayer: "base_loop", MinRankOrder: 1, Aggression: 0.72, Caution: 0.35, CohesionWeight: 0.65, DisengageHPPct: 0.20, EngagementRangeMult: 1.0, SpacingPx: 72, TargetPriority: "nearest_threat", TacticalManeuver: "hold_engage", MacroObjective: "combat_skirmish", FormationShape: "none", FormationPlacement: "center", IsEnabled: true},
		// Officer doctrines
		{DoctrineID: 10, Slug: "lt_formation_phalanx", BrainLayer: "formation", MinRankOrder: 2, SpacingPx: 62, FormationShape: "phalanx", FormationPlacement: "vanguard", IsEnabled: true},
		{DoctrineID: 20, Slug: "cdr_target_harvesters", BrainLayer: "targeting", MinRankOrder: 2, TargetPriority: "harvesters", IsEnabled: true},
		{DoctrineID: 30, Slug: "capt_tactical_pincer", BrainLayer: "tactical", MinRankOrder: 2, TacticalManeuver: "pincer_flank", FlankAngleDeg: 65, DisengageHPPct: 0.35, EngagementRangeMult: 1.15, IsEnabled: true},
		{DoctrineID: 40, Slug: "macro_attack_enemy_harvesters", BrainLayer: "macro", MinRankOrder: 3, MacroObjective: "attack_enemy_harvesters", IsEnabled: true},
	}
	for _, d := range doctrines {
		cat.DoctrinesByID[d.DoctrineID] = d
		cat.DoctrinesBySlug[d.Slug] = d
		if d.IsEnsignDefault {
			cat.EnsignDefaultsByLayer[d.BrainLayer] = d
		}
	}

	perks := []models.CatalogPerk{
		{PerkID: 1, Slug: "aff_gunship_ordnance", MinRankOrder: 1, PerkCategory: "class_affinity", RequiresPreferredClass: true, ScopeType: "self", StatKey: "damage_mult", ModifierValue: 0.20, IsEnabled: true},
		{PerkID: 2, Slug: "aff_command_aux_bay", MinRankOrder: 5, PerkCategory: "class_affinity", RequiresPreferredClass: true, ScopeType: "command_auxiliaries", StatKey: "aux_cap_add", ModifierValue: 1.0, IsEnabled: true},
		{PerkID: 3, Slug: "aura_capt_flank_tempo", MinRankOrder: 4, PerkCategory: "squad_aura", ScopeType: "squad", StatKey: "speed_mult", ModifierValue: 0.10, IsEnabled: true},
		{PerkID: 4, Slug: "coc_firepower_synergy", MinRankOrder: 5, PerkCategory: "chain_of_command", RequiresFullChain: true, ScopeType: "squad", StatKey: "damage_mult", ModifierValue: 0.15, IsEnabled: true},
		{PerkID: 5, Slug: "gadm_fleet_supremacy", MinRankOrder: 6, PerkCategory: "fleet_perk", ScopeType: "fleet", StatKey: "shield_max_mult", ModifierValue: 0.50, IsEnabled: true},
	}
	for _, p := range perks {
		cat.PerksByID[p.PerkID] = p
	}

	pilots := []models.PilotProfile{
		{PilotID: 101, Slug: "p_ens", Name: "Ensign Rook", RankSlug: "ensign", PreferredUnitClass: "assault_gunship", FormationPlacementPref: "rear", DoctrineIDs: []int{1}, PerkIDs: []int{1}, IsEnabled: true},
		{PilotID: 102, Slug: "p_lt", Name: "Lt. Vance", RankSlug: "lieutenant", PreferredUnitClass: "viper_interceptor", FormationPlacementPref: "center", DoctrineIDs: []int{10, 20, 30}, IsEnabled: true},
		{PilotID: 103, Slug: "p_cdr", Name: "Cdr. Kael", RankSlug: "commander", PreferredUnitClass: "lancer_corvette", FormationPlacementPref: "rear", DoctrineIDs: []int{10, 20, 30, 40}, IsEnabled: true},
		{PilotID: 104, Slug: "p_capt", Name: "Capt. Mirek", RankSlug: "captain", PreferredUnitClass: "assault_gunship", FormationPlacementPref: "flank_left", DoctrineIDs: []int{10, 20, 30}, PerkIDs: []int{3}, IsEnabled: true},
		{PilotID: 105, Slug: "p_adm", Name: "Adm. Solis", RankSlug: "admiral", PreferredUnitClass: "battalion_command_ship", FormationPlacementPref: "anchor", CommandShipAuxCap: 2, CommandShipAuxUnitClass: "viper_interceptor", DoctrineIDs: []int{40}, PerkIDs: []int{2, 4}, IsEnabled: true},
	}
	for _, p := range pilots {
		cat.PilotsByID[p.PilotID] = p
		cat.PilotsBySlug[p.Slug] = p.PilotID
	}

	return cat
}

func makeTestShip(seq uint32, unitType string, isCmd bool, pilotID int) *Unit {
	u := &Unit{
		SeqID:           seq,
		ID:              "u" + string(rune('0'+seq)),
		UnitType:        unitType,
		SeatIndex:       0,
		SquadID:         7,
		IsCommandShip:   isCmd,
		Speed:           2.0,
		TurnRate:        0.10,
		DamagePerShot:   100.0,
		MaxCooldown:     20,
		ProjectileRange: 400,
		OptimalRange:    280,
		ShieldBase:      200,
		HullBase:        200,
		Shields:         NewUniformVitals(200),
		Hull:            NewUniformVitals(200),
	}
	u.Brain.PilotID = pilotID
	CaptureChassisBase(u)
	return u
}

func TestPilotBrainSurgicalDegradation(t *testing.T) {
	cat := buildTestPilotCatalog()

	adm := makeTestShip(1, "battalion_command_ship", true, 105)
	capt := makeTestShip(2, "assault_gunship", false, 104)
	cdr := makeTestShip(3, "lancer_corvette", false, 103)
	lt := makeTestShip(4, "viper_interceptor", false, 102)
	ens := makeTestShip(5, "assault_gunship", false, 101)
	squad := []*Unit{adm, capt, cdr, lt, ens}

	HydrateSquadBrain(squad, &cat)

	// Verify all 5 layers active & Full Chain of Command enabled (Admiral + Captain alive)
	if !ens.Brain.FullChainOfCommand {
		t.Fatalf("expected FullChainOfCommand=true with Admiral and Captain alive")
	}
	if ens.Brain.FormationShape != "phalanx" || ens.Brain.FormationDegraded {
		t.Fatalf("expected Commander formation 'phalanx', got %q (degraded=%v)", ens.Brain.FormationShape, ens.Brain.FormationDegraded)
	}
	if ens.Brain.TargetPriority != "harvesters" || ens.Brain.TargetingDegraded {
		t.Fatalf("expected Commander targeting 'harvesters', got %q (degraded=%v)", ens.Brain.TargetPriority, ens.Brain.TargetingDegraded)
	}
	if ens.Brain.TacticalManeuver != "pincer_flank" || ens.Brain.TacticalDegraded {
		t.Fatalf("expected Commander tactical 'pincer_flank', got %q (degraded=%v)", ens.Brain.TacticalManeuver, ens.Brain.TacticalDegraded)
	}
	if ens.Brain.MacroObjective != "attack_enemy_harvesters" || ens.Brain.MacroDegraded {
		t.Fatalf("expected Admiral macro 'attack_enemy_harvesters', got %q (degraded=%v)", ens.Brain.MacroObjective, ens.Brain.MacroDegraded)
	}
	// Ensign has +20% preferred-class affinity + 15% CoC damage = 135.0; Captain aura +10% speed = 2.2
	if math.Abs(ens.DamagePerShot-135.0) > 0.01 {
		t.Fatalf("expected Ensign DamagePerShot=135.0 (affinity+CoC), got %.2f", ens.DamagePerShot)
	}
	if math.Abs(ens.Speed-2.2) > 0.01 {
		t.Fatalf("expected Ensign Speed=2.2 (Captain aura), got %.2f", ens.Speed)
	}

	// Kill Captain -> CoC & Captain speed aura strip cleanly while Commander retains tactical layers
	capt.IsDestroyed = true
	survivors := []*Unit{adm, cdr, lt, ens}
	if !HandlePilotDeathAndSuccession(capt, survivors, &cat) {
		t.Fatalf("expected HandlePilotDeathAndSuccession to return true")
	}

	if ens.Brain.TacticalDegraded || ens.Brain.TacticalManeuver != "pincer_flank" {
		t.Fatalf("expected Commander tactical layer to remain active, got %q (degraded=%v)", ens.Brain.TacticalManeuver, ens.Brain.TacticalDegraded)
	}
	if ens.Brain.FormationDegraded || ens.Brain.FormationShape != "phalanx" {
		t.Fatalf("expected Commander formation layer to remain intact, got %q (degraded=%v)", ens.Brain.FormationShape, ens.Brain.FormationDegraded)
	}
	if ens.Brain.TargetingDegraded || ens.Brain.TargetPriority != "harvesters" {
		t.Fatalf("expected Commander targeting layer to remain intact, got %q (degraded=%v)", ens.Brain.TargetPriority, ens.Brain.TargetingDegraded)
	}
	if ens.Brain.MacroDegraded || ens.Brain.MacroObjective != "attack_enemy_harvesters" {
		t.Fatalf("expected Admiral macro layer to remain intact, got %q (degraded=%v)", ens.Brain.MacroObjective, ens.Brain.MacroDegraded)
	}
	// Full Chain of Command & Captain speed aura MUST be stripped cleanly
	if ens.Brain.FullChainOfCommand {
		t.Fatalf("expected FullChainOfCommand=false after Captain died")
	}
	if math.Abs(ens.DamagePerShot-120.0) > 0.01 {
		t.Fatalf("expected Ensign DamagePerShot=120.0 (affinity only, CoC stripped), got %.2f", ens.DamagePerShot)
	}
	if math.Abs(ens.Speed-2.0) > 0.01 {
		t.Fatalf("expected Ensign Speed=2.0 (Captain aura stripped), got %.2f", ens.Speed)
	}
}

func TestPilotBrainOfficerSuccessionAndPreferredClassAffinity(t *testing.T) {
	cat := buildTestPilotCatalog()

	adm := makeTestShip(1, "battalion_command_ship", true, 105)
	capt := makeTestShip(2, "assault_gunship", false, 104)
	cdr := makeTestShip(3, "lancer_corvette", false, 103)
	lt := makeTestShip(4, "viper_interceptor", false, 102)
	// Slot Ensign into a MISMATCHED chassis (prefers assault_gunship, given viper_interceptor)
	ensMismatch := makeTestShip(5, "viper_interceptor", false, 101)
	squad := []*Unit{adm, capt, cdr, lt, ensMismatch}

	HydrateSquadBrain(squad, &cat)

	// Verify Admiral starts as squad leader with "anchor" placement preference
	if !adm.IsSquadLeader || adm.SlotOffset != 0 {
		t.Fatalf("expected Admiral to start as squad leader (IsSquadLeader=%v, SlotOffset=%d)", adm.IsSquadLeader, adm.SlotOffset)
	}
	if lt.Brain.LeaderPlacementPref != "anchor" {
		t.Fatalf("expected initial LeaderPlacementPref='anchor', got %q", lt.Brain.LeaderPlacementPref)
	}
	// Mismatched Ensign forfeits +20% preferred-class affinity, keeping only +15% CoC damage (= 115.0)
	if ensMismatch.Brain.PreferredClassMatched {
		t.Fatalf("expected PreferredClassMatched=false for mismatched hull")
	}
	if math.Abs(ensMismatch.DamagePerShot-115.0) > 0.01 {
		t.Fatalf("expected mismatched Ensign DamagePerShot=115.0 (no affinity, CoC only), got %.2f", ensMismatch.DamagePerShot)
	}

	// Kill Admiral -> Captain succeeds as physical squad leader while Commander supplies macro & tactical
	adm.IsDestroyed = true
	survivors := []*Unit{capt, cdr, lt, ensMismatch}
	HandlePilotDeathAndSuccession(adm, survivors, &cat)

	if !capt.IsSquadLeader || capt.SlotOffset != 0 {
		t.Fatalf("expected Captain to succeed as squad leader (IsSquadLeader=%v, SlotOffset=%d)", capt.IsSquadLeader, capt.SlotOffset)
	}
	if lt.Brain.LeaderPlacementPref != "flank_left" {
		t.Fatalf("expected updated LeaderPlacementPref='flank_left' from Captain, got %q", lt.Brain.LeaderPlacementPref)
	}
	if capt.Brain.MacroDegraded || capt.Brain.MacroObjective != "attack_enemy_harvesters" || capt.Brain.MacroSourcePilotID != 103 {
		t.Fatalf("expected surviving Commander (103) to supply squad Macro, got %q src=%d degraded=%v", capt.Brain.MacroObjective, capt.Brain.MacroSourcePilotID, capt.Brain.MacroDegraded)
	}
	if capt.Brain.TacticalDegraded || capt.Brain.TargetingDegraded || capt.Brain.FormationDegraded {
		t.Fatalf("expected Tactical/Targeting/Formation layers to remain intact from Commander after Admiral death")
	}
}

func TestAdmiralPersistentAuxiliariesAcrossRespawn(t *testing.T) {
	cfg := models.SPAConfigSnapshot{
		Ruleset: models.SPARuleset{
			ArenaWidth:            2800,
			ArenaHeight:           1400,
			StartingResource:      1000,
			MaxResourceMeter:      5000,
			MaxActiveUnitsPerSeat: 15,
			CargoDropTTLSec:       45,
			BaseOffloadRadius:     135,
			SquadCostMultiplier:   1.0,
			DeployCooldownTicks:   15,
			Tuning:                models.DefaultSPATuningConfig(),
		},
		Units: map[string]models.SPAUnitConfig{
			"viper_interceptor": {
				UnitClass:     "viper_interceptor",
				DisplayName:   "Viper Interceptor",
				WeightClass:   1,
				ResourceCost:  20,
				ShieldBase:    100,
				HullBase:      100,
				Speed:         3.85,
				TurnRate:      0.14,
				DamagePerShot: 20,
				MaxCooldown:   10,
				CanFire:       true,
				IsEnabled:     true,
			},
			"battalion_command_ship": {
				UnitClass:     "battalion_command_ship",
				DisplayName:   "Battalion Command",
				WeightClass:   5,
				ResourceCost:  100,
				IsCommandShip: true,
				ShieldBase:    700,
				HullBase:      560,
				Speed:         1.9,
				TurnRate:      0.05,
				DamagePerShot: 100,
				MaxCooldown:   30,
				CanFire:       true,
				IsEnabled:     true,
			},
		},
		Resources:    map[string]models.SPAResource{},
		GameModes:    models.DefaultSPAGameModes(),
		PilotCatalog: buildTestPilotCatalog(),
	}
	room := NewArenaRoom("aux-test", "skirmish", cfg)
	room.mu.Lock()
	defer room.mu.Unlock()

	// Spawn Admiral (PilotID 105: CommandShipAuxCap=2 + preferred-class aux_cap_add=1 => total cap 3)
	adm1 := room.spawnUnitLocked(0, "battalion_command_ship", Vec2{X: 400, Y: 400}, 11, 1, true, "", "", 0)
	adm1.Brain.PilotID = 105
	HydrateSquadBrain([]*Unit{adm1}, &room.config.PilotCatalog)

	if capVal := EffectiveAdmiralAuxCap(adm1); capVal != 3 {
		t.Fatalf("expected EffectiveAdmiralAuxCap=3 (base 2 + affinity 1), got %d", capVal)
	}

	// Deploy 3 auxiliaries (cap reached) and verify 4th is blocked
	aux1 := room.DeployAdmiralAuxiliaryLocked(adm1)
	aux2 := room.DeployAdmiralAuxiliaryLocked(adm1)
	aux3 := room.DeployAdmiralAuxiliaryLocked(adm1)
	aux4 := room.DeployAdmiralAuxiliaryLocked(adm1)
	if aux1 == nil || aux2 == nil || aux3 == nil {
		t.Fatalf("expected 3 auxiliaries to deploy up to cap")
	}
	if aux4 != nil {
		t.Fatalf("expected 4th auxiliary deploy to be blocked at cap=3")
	}

	// Verify auxiliaries are excluded from standard seat active-ship cap (only Command Ship counts = 1)
	ships, _ := room.countSeatUnits(0)
	if ships != 1 {
		t.Fatalf("expected countSeatUnits=1 (auxiliaries excluded from standard ship cap), got %d", ships)
	}

	// Destroy the Admiral's Command Ship -> auxiliaries MUST persist alive
	adm1.IsDestroyed = true
	room.cleanupDestroyedLocked()
	if aux1.IsDestroyed || aux2.IsDestroyed || aux3.IsDestroyed {
		t.Fatalf("expected Admiral auxiliaries to persist on the map after Command Ship death")
	}
	if living := CountLivingAdmiralAuxiliaries(room.units, 0, 105); living != 3 {
		t.Fatalf("expected 3 living auxiliaries owned by Admiral 105 after Command Ship death, got %d", living)
	}

	// Respawn the SAME Admiral in a new Command Ship -> surviving auxiliaries STILL hold the cap
	adm2 := room.spawnUnitLocked(0, "battalion_command_ship", Vec2{X: 420, Y: 420}, 12, 1, true, "", "", 0)
	adm2.Brain.PilotID = 105
	HydrateSquadBrain([]*Unit{adm2}, &room.config.PilotCatalog)

	if blocked := room.DeployAdmiralAuxiliaryLocked(adm2); blocked != nil {
		t.Fatalf("expected respawned Admiral to remain at cap=3 while 3 surviving auxiliaries live")
	}

	// Destroy 1 auxiliary -> respawned Admiral can now deploy exactly 1 replacement
	aux1.IsDestroyed = true
	room.cleanupDestroyedLocked()
	if repl := room.DeployAdmiralAuxiliaryLocked(adm2); repl == nil {
		t.Fatalf("expected respawned Admiral to deploy 1 replacement auxiliary after one was destroyed")
	}
	if extra := room.DeployAdmiralAuxiliaryLocked(adm2); extra != nil {
		t.Fatalf("expected Admiral to be capped again at 3 auxiliaries")
	}
}

func TestFlatBuffersZeroRankTells(t *testing.T) {
	cat := buildTestPilotCatalog()
	adm := makeTestShip(1, "battalion_command_ship", true, 105)
	capt := makeTestShip(2, "assault_gunship", false, 104)
	cdr := makeTestShip(3, "lancer_corvette", false, 103)
	lt := makeTestShip(4, "viper_interceptor", false, 102)
	ens := makeTestShip(5, "assault_gunship", false, 101)
	squad := []*Unit{adm, capt, cdr, lt, ens}
	HydrateSquadBrain(squad, &cat)

	unitsMap := make(map[string]*Unit, len(squad))
	for _, u := range squad {
		unitsMap[u.ID] = u
	}

	world := NewWorldState(2800, 1400, 0, nil)
	baseSnap := ServerStateSnapshot{
		Tick:             120,
		RoomID:           "audit-room",
		MatchMode:        "skirmish",
		Phase:            SpacePiratesArena.MatchPhaseActive,
		World:            world,
		Units:            unitsMap,
		UnitTypeTable:    []string{"battalion_command_ship", "assault_gunship", "lancer_corvette", "viper_interceptor"},
		UnitTypeIndex:    map[string]uint16{"battalion_command_ship": 0, "assault_gunship": 1, "lancer_corvette": 2, "viper_interceptor": 3},
	}

	forbiddenRankTokens := [][]byte{
		[]byte("grand_admiral"),
		[]byte("admiral"),
		[]byte("captain"),
		[]byte("commander"),
		[]byte("lieutenant"),
		[]byte("ensign"),
	}

	codec := NewCodec()

	// 1. Audit Delta Snapshot (SPACompactUnit)
	deltaSnap := baseSnap
	deltaSnap.SnapshotKind = SpacePiratesArena.SnapshotKindDelta
	deltaBytes := codec.EncodeServerState(deltaSnap)
	for _, tok := range forbiddenRankTokens {
		if bytes.Contains(bytes.ToLower(deltaBytes), tok) {
			t.Fatalf("FlatBuffers Delta payload leaked forbidden rank token %q", tok)
		}
	}
	fbDelta := SpacePiratesArena.GetRootAsSPAServerState(deltaBytes, 0)
	var cu SpacePiratesArena.SPACompactUnit
	for i := 0; i < fbDelta.CompactUnitsLength(); i++ {
		if fbDelta.CompactUnits(&cu, i) {
			if cu.Flags()&CompactUnitFlagIsSquadLeader != 0 {
				t.Fatalf("FlatBuffers Delta SPACompactUnit leaked CompactUnitFlagIsSquadLeader on unit id=%d", cu.Id())
			}
		}
	}

	// 2. Audit Full Snapshot (SPAUnit)
	fullSnap := baseSnap
	fullSnap.SnapshotKind = SpacePiratesArena.SnapshotKindFull
	fullBytes := codec.EncodeServerState(fullSnap)
	for _, tok := range forbiddenRankTokens {
		if bytes.Contains(bytes.ToLower(fullBytes), tok) {
			t.Fatalf("FlatBuffers Full payload leaked forbidden rank token %q", tok)
		}
	}
	fbFull := SpacePiratesArena.GetRootAsSPAServerState(fullBytes, 0)
	var fu SpacePiratesArena.SPAUnit
	for i := 0; i < fbFull.UnitsLength(); i++ {
		if fbFull.Units(&fu, i) {
			if fu.IsSquadLeader() {
				t.Fatalf("FlatBuffers Full SPAUnit leaked IsSquadLeader=true on unit id=%q", string(fu.Id()))
			}
		}
	}
}

func TestComposableUnitStatModifiersPerksAndSkills(t *testing.T) {
	cat := buildTestPilotCatalog()

	// Add a multi-variable squad aura perk touching core + ExtendedStats (percent, flat, set, bool)
	cat.PerksByID[20] = models.CatalogPerk{
		PerkID:       20,
		Slug:         "aura_overclock_suite",
		DisplayName:  "Overclock Suite",
		MinRankOrder: 4,
		PerkCategory: "squad_aura",
		ScopeType:    "squad",
		StatKey:      "unit_modifiers",
		IsEnabled:    true,
		Modifiers: []models.UnitStatModifier{
			{VarKey: "damagePerShot", Op: models.ModOpPercent, Value: 0.25},
			{VarKey: "maxCooldown", Op: models.ModOpPercent, Value: -0.20},
			{VarKey: "ext.armorMitigation", Op: models.ModOpFlat, Value: 0.15},
			{VarKey: "ext.sensorResolutionTier", Op: models.ModOpSet, Value: 4},
			{VarKey: "ext.radarImmunityActive", Op: models.ModOpBool, BoolValue: true},
		},
	}

	// Add a multi-variable active ally buff skill (duration 2 ticks, cooldown 10 ticks)
	cat.SkillsByID[30] = models.CatalogSkill{
		SkillID:      30,
		Slug:         "sk_afterburn_cloak",
		DisplayName:  "Ghost Afterburn",
		MinRankOrder: 1,
		TriggerType:  "on_cooldown",
		ScopeType:    "self",
		EffectType:   "unit_modifiers",
		DurationSec:  2.0 / float64(TickRateHz),
		CooldownSec:  10.0 / float64(TickRateHz),
		IsEnabled:    true,
		Modifiers: []models.UnitStatModifier{
			{VarKey: "speed", Op: models.ModOpPercent, Value: 0.50},
			{VarKey: "ext.shieldPenetrationFactor", Op: models.ModOpFlat, Value: 0.30},
			{VarKey: "ext.decloakOnActionFlag", Op: models.ModOpBool, BoolValue: false},
			{VarKey: "projType", Op: models.ModOpEnum, StringValue: "cryo"},
		},
	}

	// Add a multi-variable enemy debuff skill (radius_enemies)
	cat.SkillsByID[31] = models.CatalogSkill{
		SkillID:      31,
		Slug:         "sk_emp_snare",
		DisplayName:  "EMP Snare",
		MinRankOrder: 1,
		TriggerType:  "on_cooldown",
		ScopeType:    "radius_enemies",
		EffectType:   "unit_modifiers",
		Radius:       300,
		DurationSec:  2.0 / float64(TickRateHz),
		CooldownSec:  10.0 / float64(TickRateHz),
		IsEnabled:    true,
		Modifiers: []models.UnitStatModifier{
			{VarKey: "speed", Op: models.ModOpPercent, Value: -0.40},
			{VarKey: "ext.weaponDispersionBloom", Op: models.ModOpFlat, Value: 2.5},
			{VarKey: "canFire", Op: models.ModOpBool, BoolValue: false},
		},
	}

	// Attach new perk to Captain (104) and both skills to Ensign (101)
	captPilot := cat.PilotsByID[104]
	captPilot.PerkIDs = []int{20}
	cat.PilotsByID[104] = captPilot

	ensPilot := cat.PilotsByID[101]
	ensPilot.PerkIDs = nil
	ensPilot.SkillIDs = []int{30, 31}
	cat.PilotsByID[101] = ensPilot

	cfg := models.SPAConfigSnapshot{
		Ruleset: models.SPARuleset{
			ArenaWidth:  2800,
			ArenaHeight: 1400,
			Tuning:      models.DefaultSPATuningConfig(),
		},
		Units:        map[string]models.SPAUnitConfig{},
		Resources:    map[string]models.SPAResource{},
		GameModes:    models.DefaultSPAGameModes(),
		PilotCatalog: cat,
	}
	room := NewArenaRoom("mod-test", "skirmish", cfg)
	room.mu.Lock()
	defer room.mu.Unlock()

	capt := makeTestShip(1, "assault_gunship", false, 104)
	capt.Pos = Vec2{X: 500, Y: 500}
	capt.CanFire = true
	capt.ExtendedStats = models.DefaultSPAUnitExtendedStats()
	capt.ExtendedStats.ArmorMitigation = 0.20
	CaptureChassisBase(capt)

	ens := makeTestShip(2, "assault_gunship", false, 101)
	ens.Pos = Vec2{X: 520, Y: 500}
	ens.ProjType = "laser"
	ens.CanFire = true
	ens.ExtendedStats = models.DefaultSPAUnitExtendedStats()
	ens.ExtendedStats.ArmorMitigation = 0.20
	ens.ExtendedStats.ShieldPenetrationFactor = 0.10
	ens.ExtendedStats.DecloakOnActionFlag = true
	CaptureChassisBase(ens)

	// Unpiloted enemy drone inside 300px radius
	enemy := makeTestShip(3, "viper_interceptor", false, 0)
	enemy.SeatIndex = 1
	enemy.SquadID = 9
	enemy.Pos = Vec2{X: 620, Y: 500}
	enemy.Speed = 5.0
	enemy.CanFire = true
	enemy.ExtendedStats = models.DefaultSPAUnitExtendedStats()
	enemy.ExtendedStats.WeaponDispersionBloom = 1.0
	CaptureChassisBase(enemy)

	room.units[capt.ID] = capt
	room.units[ens.ID] = ens
	room.units[enemy.ID] = enemy

	HydrateSquadBrain([]*Unit{capt, ens}, &cat)

	// Verify multi-variable squad aura baked cleanly onto Ensign
	if math.Abs(ens.DamagePerShot-125.0) > 0.01 {
		t.Fatalf("expected DamagePerShot=125.0 (+25%%), got %.2f", ens.DamagePerShot)
	}
	if ens.MaxCooldown != 16 {
		t.Fatalf("expected MaxCooldown=16 (-20%% of 20), got %d", ens.MaxCooldown)
	}
	if math.Abs(ens.ExtendedStats.ArmorMitigation-0.35) > 0.001 {
		t.Fatalf("expected ArmorMitigation=0.35 (0.20+0.15), got %.3f", ens.ExtendedStats.ArmorMitigation)
	}
	if ens.ExtendedStats.SensorResolutionTier != 4 {
		t.Fatalf("expected SensorResolutionTier=4 (set), got %d", ens.ExtendedStats.SensorResolutionTier)
	}
	if !ens.ExtendedStats.RadarImmunityActive {
		t.Fatalf("expected RadarImmunityActive=true (bool)")
	}

	// Step 1: Both skills trigger immediately
	room.StepPilotSkills()
	if math.Abs(ens.Speed-3.0) > 0.01 {
		t.Fatalf("expected active buff Speed=3.0 (+50%% of 2.0), got %.2f", ens.Speed)
	}
	if math.Abs(ens.ExtendedStats.ShieldPenetrationFactor-0.40) > 0.001 {
		t.Fatalf("expected active buff ShieldPenetrationFactor=0.40 (0.10+0.30), got %.3f", ens.ExtendedStats.ShieldPenetrationFactor)
	}
	if ens.ExtendedStats.DecloakOnActionFlag {
		t.Fatalf("expected active buff DecloakOnActionFlag=false")
	}
	if ens.ProjType != "cryo" {
		t.Fatalf("expected active buff ProjType=cryo, got %q", ens.ProjType)
	}
	if math.Abs(enemy.Speed-3.0) > 0.01 {
		t.Fatalf("expected debuffed enemy Speed=3.0 (-40%% of 5.0), got %.2f", enemy.Speed)
	}
	if math.Abs(enemy.ExtendedStats.WeaponDispersionBloom-3.5) > 0.001 {
		t.Fatalf("expected debuffed enemy WeaponDispersionBloom=3.5 (1.0+2.5), got %.3f", enemy.ExtendedStats.WeaponDispersionBloom)
	}
	if enemy.CanFire {
		t.Fatalf("expected debuffed enemy CanFire=false")
	}

	// Advance past the 2-tick duration -> both buff and debuff MUST revert cleanly to BakedBase
	room.StepPilotSkills()
	room.StepPilotSkills()
	room.StepPilotSkills()

	if math.Abs(ens.Speed-2.0) > 0.01 {
		t.Fatalf("expected expired buff Speed reverted to 2.0, got %.2f", ens.Speed)
	}
	if math.Abs(ens.ExtendedStats.ShieldPenetrationFactor-0.10) > 0.001 {
		t.Fatalf("expected expired buff ShieldPenetrationFactor reverted to 0.10, got %.3f", ens.ExtendedStats.ShieldPenetrationFactor)
	}
	if !ens.ExtendedStats.DecloakOnActionFlag {
		t.Fatalf("expected expired buff DecloakOnActionFlag reverted to true")
	}
	if ens.ProjType != "laser" {
		t.Fatalf("expected expired buff ProjType reverted to laser, got %q", ens.ProjType)
	}
	if math.Abs(enemy.Speed-5.0) > 0.01 {
		t.Fatalf("expected expired enemy debuff Speed reverted to 5.0, got %.2f", enemy.Speed)
	}
	if math.Abs(enemy.ExtendedStats.WeaponDispersionBloom-1.0) > 0.001 {
		t.Fatalf("expected expired enemy debuff WeaponDispersionBloom reverted to 1.0, got %.3f", enemy.ExtendedStats.WeaponDispersionBloom)
	}
	if !enemy.CanFire {
		t.Fatalf("expected expired enemy debuff CanFire reverted to true")
	}

	// Kill Captain -> verify squad aura ExtendedStats & core stats strip back to ChassisBase cleanly
	capt.IsDestroyed = true
	HandlePilotDeathAndSuccession(capt, []*Unit{ens}, &cat)
	if math.Abs(ens.DamagePerShot-100.0) > 0.01 || ens.MaxCooldown != 20 {
		t.Fatalf("expected core stats stripped on Captain death (dmg=%.1f cd=%d)", ens.DamagePerShot, ens.MaxCooldown)
	}
	if math.Abs(ens.ExtendedStats.ArmorMitigation-0.20) > 0.001 || ens.ExtendedStats.SensorResolutionTier != 1 || ens.ExtendedStats.RadarImmunityActive {
		t.Fatalf("expected ExtendedStats aura stripped cleanly on Captain death (mit=%.2f tier=%d radar=%v)",
			ens.ExtendedStats.ArmorMitigation, ens.ExtendedStats.SensorResolutionTier, ens.ExtendedStats.RadarImmunityActive)
	}
}

func TestDroneFallbackBaseLoopHydration(t *testing.T) {
	cat := buildTestPilotCatalog()

	sniperDoc := models.CatalogDoctrine{
		DoctrineID:          201,
		Slug:                "drone_fallback_sniper",
		DisplayName:         "Drone: Sniper Standoff",
		BrainLayer:          "base_loop",
		MinRankOrder:        1,
		IsDroneFallback:     true,
		Aggression:          0.60,
		Caution:             0.70,
		CohesionWeight:      0.65,
		DisengageHPPct:      0.30,
		EngagementRangeMult: 1.20,
		SpacingPx:           88.0,
		TargetPriority:      "highest_dps",
		TacticalManeuver:    "kite_standoff",
		MacroObjective:      "balanced_skirmish",
		FormationShape:      "none",
		FormationPlacement:  "rear",
		IsEnabled:           true,
	}
	siegeDoc := models.CatalogDoctrine{
		DoctrineID:          202,
		Slug:                "drone_fallback_siege",
		DisplayName:         "Drone: Citadel Siege",
		BrainLayer:          "base_loop",
		MinRankOrder:        1,
		IsDroneFallback:     true,
		Aggression:          0.75,
		Caution:             0.30,
		CohesionWeight:      0.70,
		DisengageHPPct:      0.15,
		EngagementRangeMult: 1.10,
		SpacingPx:           72.0,
		TargetPriority:      "enemy_base",
		TacticalManeuver:    "hold_engage",
		MacroObjective:      "base_siege",
		FormationShape:      "none",
		FormationPlacement:  "center",
		IsEnabled:           true,
	}
	cat.DoctrinesByID[sniperDoc.DoctrineID] = sniperDoc
	cat.DoctrinesByID[siegeDoc.DoctrineID] = siegeDoc
	cat.DoctrinesBySlug[sniperDoc.Slug] = sniperDoc
	cat.DoctrinesBySlug[siegeDoc.Slug] = siegeDoc

	// 1. Solo unpiloted lancer_corvette hydrates its class-locked drone fallback
	soloSniper := makeTestShip(1, "lancer_corvette", false, 0)
	soloSniper.DefaultBaseLoopSlug = "drone_fallback_sniper"
	HydrateSoloEnsignBrain(soloSniper, &cat, 0.25)
	if math.Abs(soloSniper.Brain.BaseLoopRangeMult-1.20) > 0.001 || math.Abs(soloSniper.Brain.BaseLoopCaution-0.70) > 0.001 {
		t.Fatalf("expected solo sniper base_loop (rangeMult=1.20, caution=0.70), got (%.2f, %.2f)",
			soloSniper.Brain.BaseLoopRangeMult, soloSniper.Brain.BaseLoopCaution)
	}
	if soloSniper.Brain.TargetPriority != "highest_dps" || soloSniper.Brain.TacticalManeuver != "kite_standoff" || !soloSniper.Brain.TacticalDegraded {
		t.Fatalf("expected solo sniper degraded fallback priority/maneuver, got %q/%q (degraded=%v)",
			soloSniper.Brain.TargetPriority, soloSniper.Brain.TacticalManeuver, soloSniper.Brain.TacticalDegraded)
	}
	// Verify AuxHPMult preserved (HullBase 200 * 1.25 = 250)
	if math.Abs(soloSniper.HullBase-250.0) > 0.01 {
		t.Fatalf("expected AuxHPMult +25%% HullBase=250.0, got %.2f", soloSniper.HullBase)
	}

	// 2. Unpiloted torpedo_bomber in a piloted squad receives its class-locked base_loop
	//    while still inheriting living officers' formation/targeting/tactical/macro layers
	lt := makeTestShip(2, "viper_interceptor", false, 102)
	cmdr := makeTestShip(3, "lancer_corvette", false, 103)
	capt := makeTestShip(4, "assault_gunship", false, 104)
	adm := makeTestShip(5, "battalion_command_ship", true, 105)
	droneBomber := makeTestShip(6, "torpedo_bomber", false, 0)
	droneBomber.DefaultBaseLoopSlug = "drone_fallback_siege"

	HydrateSquadBrain([]*Unit{lt, cmdr, capt, adm, droneBomber}, &cat)

	if math.Abs(droneBomber.Brain.BaseLoopRangeMult-1.10) > 0.001 || math.Abs(droneBomber.Brain.BaseLoopAggression-0.75) > 0.001 {
		t.Fatalf("expected mixed-squad drone base_loop from drone_fallback_siege, got rangeMult=%.2f aggr=%.2f",
			droneBomber.Brain.BaseLoopRangeMult, droneBomber.Brain.BaseLoopAggression)
	}
	if droneBomber.Brain.FormationShape != "phalanx" || droneBomber.Brain.FormationDegraded {
		t.Fatalf("expected mixed-squad drone to inherit Lieutenant formation 'phalanx', got %q (degraded=%v)",
			droneBomber.Brain.FormationShape, droneBomber.Brain.FormationDegraded)
	}
	if droneBomber.Brain.TargetPriority != "harvesters" || droneBomber.Brain.TargetingDegraded {
		t.Fatalf("expected mixed-squad drone to inherit Commander targeting 'harvesters', got %q (degraded=%v)",
			droneBomber.Brain.TargetPriority, droneBomber.Brain.TargetingDegraded)
	}
	if droneBomber.Brain.TacticalManeuver != "pincer_flank" || droneBomber.Brain.TacticalDegraded {
		t.Fatalf("expected mixed-squad drone to inherit Captain tactical 'pincer_flank', got %q (degraded=%v)",
			droneBomber.Brain.TacticalManeuver, droneBomber.Brain.TacticalDegraded)
	}
	if droneBomber.Brain.MacroObjective != "attack_enemy_harvesters" || droneBomber.Brain.MacroDegraded {
		t.Fatalf("expected mixed-squad drone to inherit Admiral macro 'attack_enemy_harvesters', got %q (degraded=%v)",
			droneBomber.Brain.MacroObjective, droneBomber.Brain.MacroDegraded)
	}

	// 3. Unpiloted unit without DefaultBaseLoopSlug falls back to ensign_default_base_loop
	unsetDrone := makeTestShip(7, "ion_interceptor", false, 0)
	HydrateSoloEnsignBrain(unsetDrone, &cat, 0)
	if math.Abs(unsetDrone.Brain.BaseLoopAggression-0.55) > 0.001 || unsetDrone.Brain.TargetPriority != "nearest_threat" {
		t.Fatalf("expected unset drone to fall back to ensign_default_base_loop, got aggr=%.2f target=%q",
			unsetDrone.Brain.BaseLoopAggression, unsetDrone.Brain.TargetPriority)
	}
}

func TestDroneFallback60HzBehaviors(t *testing.T) {
	cat := buildTestPilotCatalog()
	bulwarkDoc := models.CatalogDoctrine{
		DoctrineID: 210, Slug: "drone_fallback_bulwark", BrainLayer: "base_loop", MinRankOrder: 1,
		IsDroneFallback: true, Aggression: 0.40, Caution: 0.50, CohesionWeight: 0.85,
		DisengageHPPct: 0.15, EngagementRangeMult: 0.85, SpacingPx: 62.0,
		TargetPriority: "nearest_threat", TacticalManeuver: "screen_intercept",
		MacroObjective: "home_defense", FormationShape: "none", FormationPlacement: "vanguard", IsEnabled: true,
	}
	sniperDoc := models.CatalogDoctrine{
		DoctrineID: 211, Slug: "drone_fallback_sniper", BrainLayer: "base_loop", MinRankOrder: 1,
		IsDroneFallback: true, Aggression: 0.60, Caution: 0.70, CohesionWeight: 0.65,
		DisengageHPPct: 0.30, EngagementRangeMult: 1.20, SpacingPx: 88.0,
		TargetPriority: "highest_dps", TacticalManeuver: "kite_standoff",
		MacroObjective: "balanced_skirmish", FormationShape: "none", FormationPlacement: "rear", IsEnabled: true,
	}
	siegeDoc := models.CatalogDoctrine{
		DoctrineID: 212, Slug: "drone_fallback_siege", BrainLayer: "base_loop", MinRankOrder: 1,
		IsDroneFallback: true, Aggression: 0.75, Caution: 0.30, CohesionWeight: 0.70,
		DisengageHPPct: 0.15, EngagementRangeMult: 1.10, SpacingPx: 72.0,
		TargetPriority: "enemy_base", TacticalManeuver: "hold_engage",
		MacroObjective: "base_siege", FormationShape: "none", FormationPlacement: "center", IsEnabled: true,
	}
	for _, d := range []models.CatalogDoctrine{bulwarkDoc, sniperDoc, siegeDoc} {
		cat.DoctrinesByID[d.DoctrineID] = d
		cat.DoctrinesBySlug[d.Slug] = d
	}

	tuning := models.DefaultSPATuningConfig()
	world := NewWorldState(2000, 2000, 0, nil)
	var seats [MaxSeats]Seat

	// 1. Unpiloted aegis_wall holds a forward screen vector instead of strafe-orbiting
	myAnchor := makeTestShip(1, "corner_base", false, 0)
	myAnchor.IsBase = true
	myAnchor.Pos = Vec2{X: 300, Y: 500}
	wall := makeTestShip(2, "aegis_wall", false, 0)
	wall.CanFire = false
	wall.SquadID = 0
	wall.Pos = Vec2{X: 320, Y: 500}
	wall.DefaultBaseLoopSlug = "drone_fallback_bulwark"
	HydrateSoloEnsignBrain(wall, &cat, 0)

	enemyThreat := makeTestShip(3, "ion_interceptor", false, 0)
	enemyThreat.SeatIndex = 1
	enemyThreat.CanFire = true
	enemyThreat.Pos = Vec2{X: 900, Y: 500}

	var bases [MaxSeats]*Unit
	bases[0] = myAnchor
	var unitsBySeat [MaxSeats][]*Unit
	unitsBySeat[0] = []*Unit{myAnchor, wall}
	unitsBySeat[1] = []*Unit{enemyThreat}
	allUnits := map[string]*Unit{myAnchor.ID: myAnchor, wall.ID: wall, enemyThreat.ID: enemyThreat}

	stepCombatUnitAIWithSquad(wall, nil, nil, 0, nil, bases, myAnchor.Pos, allUnits, &unitsBySeat, &seats, world, tuning, 10, nil)
	if wall.AIState != "SCREEN" {
		t.Fatalf("expected unpiloted aegis_wall AIState='SCREEN', got %q", wall.AIState)
	}
	if wall.Vel.X <= 0 {
		t.Fatalf("expected aegis_wall to advance toward forward screen point (+X toward threat), got vel=(%.2f, %.2f)", wall.Vel.X, wall.Vel.Y)
	}

	// 2. Unpiloted lancer_corvette kites at standoff (~70% of optimal_range) instead of waiting until 48%
	sniper := makeTestShip(4, "lancer_corvette", false, 0)
	sniper.CanFire = true
	sniper.ProjectileRange = 500
	sniper.OptimalRange = 350
	sniper.ProjectileSpeed = 24
	sniper.Pos = Vec2{X: 500, Y: 500}
	sniper.DefaultBaseLoopSlug = "drone_fallback_sniper"
	CaptureChassisBase(sniper)
	HydrateSoloEnsignBrain(sniper, &cat, 0)
	// Effective optRange = min(500, 350*1.20) = 420; dynamic kiteFrac = 0.75 -> peels when dist < 315.
	// Place enemy at dist=260 (~62% of effective optRange, well above legacy 48% = 201.6).
	closeEnemy := makeTestShip(5, "ion_interceptor", false, 0)
	closeEnemy.SeatIndex = 1
	closeEnemy.CanFire = true
	closeEnemy.Pos = Vec2{X: 760, Y: 500}
	engageTargetWithLOS(sniper, closeEnemy, 260, sniper.Speed, world)
	if sniper.AIState != "KITE" {
		t.Fatalf("expected unpiloted lancer_corvette to KITE at standoff dist=260, got AIState=%q", sniper.AIState)
	}

	// 3. Unpiloted torpedo_bomber prioritizes enemy Command Base over closer interceptor
	bomber := makeTestShip(6, "torpedo_bomber", false, 0)
	bomber.CanFire = true
	bomber.Pos = Vec2{X: 400, Y: 500}
	bomber.DefaultBaseLoopSlug = "drone_fallback_siege"
	HydrateSoloEnsignBrain(bomber, &cat, 0)

	enemyBase := makeTestShip(7, "corner_base", false, 0)
	enemyBase.SeatIndex = 1
	enemyBase.IsBase = true
	enemyBase.Pos = Vec2{X: 1400, Y: 500}
	enemyInterceptor := makeTestShip(8, "ion_interceptor", false, 0)
	enemyInterceptor.SeatIndex = 1
	enemyInterceptor.CanFire = true
	enemyInterceptor.Pos = Vec2{X: 520, Y: 500}

	bases[1] = enemyBase
	unitsBySeat[1] = []*Unit{enemyBase, enemyInterceptor}
	chosen := selectHostileTargetWithCtx(bomber, projectBrainToDoctrineKey(bomber), "", bases, &unitsBySeat, &seats, world, nil)
	if chosen == nil || chosen.ID != enemyBase.ID {
		t.Fatalf("expected unpiloted torpedo_bomber to target enemy base %q, got %v", enemyBase.ID, chosen)
	}

	// 4. Utility-loop protection: harvester & repair ship stay locked under Admiral macro
	adm := makeTestShip(9, "battalion_command_ship", true, 105)
	harv := makeTestShip(10, "mining_barge", false, 0)
	harv.IsHarvester = true
	repair := makeTestShip(11, "aegis_repair", false, 0)
	repair.HealRatePerSec = 18
	CaptureChassisBase(repair)
	HydrateSquadBrain([]*Unit{adm, harv, repair}, &cat)
	if harv.Doctrine != "harvesting_loop" {
		t.Fatalf("expected harvester locked to 'harvesting_loop', got %q", harv.Doctrine)
	}
	if repair.Doctrine != "healing_loop" {
		t.Fatalf("expected repair ship locked to 'healing_loop', got %q", repair.Doctrine)
	}
}

func TestOfficerDoctrineExpansion60HzBehaviors(t *testing.T) {
	cat := buildTestPilotCatalog()

	// Seed unified macro & tactical officer doctrines
	addDoc := func(d models.CatalogDoctrine) {
		cat.DoctrinesByID[d.DoctrineID] = d
		cat.DoctrinesBySlug[d.Slug] = d
	}
	addDoc(models.CatalogDoctrine{
		DoctrineID: 301, Slug: "macro_defend_ally_harvesters", BrainLayer: "macro", MinRankOrder: 3,
		Aggression: 0.60, Caution: 0.55, CohesionWeight: 0.70, DisengageHPPct: 0.25, EngagementRangeMult: 1.00,
		SpacingPx: 74, TargetPriority: "ally_harvester_escort", TacticalManeuver: "screen_intercept",
		MacroObjective: "defend_ally_harvesters", FormationShape: "none", FormationPlacement: "vanguard", IsEnabled: true,
	})
	addDoc(models.CatalogDoctrine{
		DoctrineID: 302, Slug: "macro_defend_ally_flagship", BrainLayer: "macro", MinRankOrder: 3,
		Aggression: 0.60, Caution: 0.50, CohesionWeight: 0.75, DisengageHPPct: 0.20, EngagementRangeMult: 1.00,
		SpacingPx: 72, TargetPriority: "ally_base_defense", TacticalManeuver: "screen_intercept",
		MacroObjective: "defend_ally_flagship", FormationShape: "none", FormationPlacement: "anchor", IsEnabled: true,
	})
	addDoc(models.CatalogDoctrine{
		DoctrineID: 303, Slug: "macro_defend_ally_base", BrainLayer: "macro", MinRankOrder: 3,
		Aggression: 0.55, Caution: 0.50, CohesionWeight: 0.75, DisengageHPPct: 0.15, EngagementRangeMult: 1.05,
		SpacingPx: 72, TargetPriority: "ally_base_defense", TacticalManeuver: "hold_engage",
		MacroObjective: "defend_ally_base", FormationShape: "none", FormationPlacement: "anchor", IsEnabled: true,
	})
	addDoc(models.CatalogDoctrine{
		DoctrineID: 304, Slug: "lt_tactical_skirmish_right", BrainLayer: "tactical", MinRankOrder: 2,
		Aggression: 0.70, Caution: 0.45, CohesionWeight: 0.45, DisengageHPPct: 0.35, EngagementRangeMult: 1.05,
		FlankAngleDeg: 30, SpacingPx: 92, TargetPriority: "nearest_threat", TacticalManeuver: "flank_right",
		MacroObjective: "combat_skirmish", FormationShape: "none", FormationPlacement: "flank_right", IsEnabled: true,
	})
	addDoc(models.CatalogDoctrine{
		DoctrineID: 310, Slug: "lt_formation_column", BrainLayer: "formation", MinRankOrder: 2,
		SpacingPx: 58, FormationShape: "column", FormationPlacement: "vanguard",
		TargetPriority: "nearest_threat", TacticalManeuver: "hold_engage", MacroObjective: "attack_enemy_flagship", IsEnabled: true,
	})
	addDoc(models.CatalogDoctrine{
		DoctrineID: 311, Slug: "lt_formation_skirmish_spread", BrainLayer: "formation", MinRankOrder: 2,
		SpacingPx: 110, FormationShape: "skirmish_spread", FormationPlacement: "center",
		TargetPriority: "nearest_threat", TacticalManeuver: "kite_standoff", MacroObjective: "combat_skirmish", IsEnabled: true,
	})
	addDoc(models.CatalogDoctrine{
		DoctrineID: 312, Slug: "lt_formation_diamond", BrainLayer: "formation", MinRankOrder: 2,
		SpacingPx: 72, FormationShape: "diamond", FormationPlacement: "anchor",
		TargetPriority: "ally_harvester_escort", TacticalManeuver: "screen_intercept", MacroObjective: "defend_ally_harvesters", IsEnabled: true,
	})
	addDoc(models.CatalogDoctrine{
		DoctrineID: 320, Slug: "cdr_target_highest_dps", BrainLayer: "targeting", MinRankOrder: 2,
		TargetPriority: "highest_dps", TacticalManeuver: "hold_engage", MacroObjective: "combat_skirmish",
		FormationShape: "none", FormationPlacement: "center", IsEnabled: true,
	})
	addDoc(models.CatalogDoctrine{
		DoctrineID: 321, Slug: "cdr_target_focus_leader", BrainLayer: "targeting", MinRankOrder: 2,
		TargetPriority: "focus_leader_target", TacticalManeuver: "hold_engage", MacroObjective: "attack_enemy_flagship",
		FormationShape: "none", FormationPlacement: "center", IsEnabled: true,
	})
	addDoc(models.CatalogDoctrine{
		DoctrineID: 322, Slug: "cdr_target_base_def", BrainLayer: "targeting", MinRankOrder: 2,
		TargetPriority: "ally_base_defense", TacticalManeuver: "hold_engage", MacroObjective: "defend_ally_base",
		FormationShape: "none", FormationPlacement: "anchor", IsEnabled: true,
	})
	addDoc(models.CatalogDoctrine{
		DoctrineID: 330, Slug: "capt_tactical_flank_left", BrainLayer: "tactical", MinRankOrder: 2,
		FlankAngleDeg: 55, TacticalManeuver: "flank_left", TargetPriority: "nearest_threat",
		MacroObjective: "combat_skirmish", FormationShape: "none", FormationPlacement: "flank_left", IsEnabled: true,
	})
	addDoc(models.CatalogDoctrine{
		DoctrineID: 331, Slug: "capt_tactical_flank_right", BrainLayer: "tactical", MinRankOrder: 2,
		FlankAngleDeg: 55, TacticalManeuver: "flank_right", TargetPriority: "nearest_threat",
		MacroObjective: "combat_skirmish", FormationShape: "none", FormationPlacement: "flank_right", IsEnabled: true,
	})

	// Register test officers: Commanders for unified macros, Captains/LTs for tactical fallback
	cat.PilotsByID[201] = models.PilotProfile{PilotID: 201, Slug: "p_cdr_harv_escort", RankSlug: "commander", DoctrineIDs: []int{301}, IsEnabled: true}
	cat.PilotsByID[202] = models.PilotProfile{PilotID: 202, Slug: "p_cdr_flag_escort", RankSlug: "commander", DoctrineIDs: []int{302}, IsEnabled: true}
	cat.PilotsByID[203] = models.PilotProfile{PilotID: 203, Slug: "p_cdr_base_def", RankSlug: "commander", DoctrineIDs: []int{303, 322}, IsEnabled: true}
	cat.PilotsByID[204] = models.PilotProfile{PilotID: 204, Slug: "p_lt_skirm", RankSlug: "lieutenant", DoctrineIDs: []int{304}, IsEnabled: true}
	cat.PilotsByID[220] = models.PilotProfile{PilotID: 220, Slug: "p_cdr_dps", RankSlug: "commander", DoctrineIDs: []int{320}, IsEnabled: true}
	cat.PilotsByID[221] = models.PilotProfile{PilotID: 221, Slug: "p_cdr_focus", RankSlug: "commander", DoctrineIDs: []int{321}, IsEnabled: true}
	cat.PilotsByID[230] = models.PilotProfile{PilotID: 230, Slug: "p_capt_left", RankSlug: "captain", DoctrineIDs: []int{330}, IsEnabled: true}
	cat.PilotsByID[231] = models.PilotProfile{PilotID: 231, Slug: "p_capt_right", RankSlug: "captain", DoctrineIDs: []int{331}, IsEnabled: true}

	// Verify ClonePilotCatalogSnapshot preserves DoctrinesBySlug
	cloned := models.ClonePilotCatalogSnapshot(cat)
	if _, ok := cloned.DoctrinesBySlug["macro_defend_ally_flagship"]; !ok {
		t.Fatalf("expected ClonePilotCatalogSnapshot to preserve DoctrinesBySlug")
	}

	world := NewWorldState(2400, 2400, 0, nil)
	tuning := models.DefaultSPATuningConfig()
	var seats [MaxSeats]Seat

	// 1. Commander unified macros lock cleanly to distinct anchors
	myStationaryBase := makeTestShip(1, "corner_base", false, 0)
	myStationaryBase.IsBase = true
	myStationaryBase.UnifiedVitals = true
	myStationaryBase.Pos = Vec2{X: 250, Y: 250}

	myFlagship := makeTestShip(2, "flagship", false, 0)
	myFlagship.IsBase = true
	myFlagship.UnifiedVitals = true
	myFlagship.Speed = 1.5
	myFlagship.Pos = Vec2{X: 1100, Y: 1100}

	myHarv := makeTestShip(3, "mining_barge", false, 0)
	myHarv.IsHarvester = true
	myHarv.Pos = Vec2{X: 900, Y: 400}

	ensHarvEscort := makeTestShip(4, "command_escort", true, 201)
	ensHarvEscort.CanFire = true
	ensHarvEscort.SquadID = 11
	ensHarvEscort.Pos = Vec2{X: 600, Y: 400}
	CaptureChassisBase(ensHarvEscort)
	HydrateSquadBrain([]*Unit{ensHarvEscort}, &cat)
	if ensHarvEscort.Brain.MacroObjective != "defend_ally_harvesters" || ensHarvEscort.Doctrine != "harvester_escort" {
		t.Fatalf("expected macro_defend_ally_harvesters hydrated as harvester_escort, got mo=%q doc=%q",
			ensHarvEscort.Brain.MacroObjective, ensHarvEscort.Doctrine)
	}

	ensFlagEscort := makeTestShip(5, "command_escort", true, 202)
	ensFlagEscort.CanFire = true
	ensFlagEscort.SquadID = 12
	ensFlagEscort.Pos = Vec2{X: 650, Y: 650}
	CaptureChassisBase(ensFlagEscort)
	HydrateSquadBrain([]*Unit{ensFlagEscort}, &cat)
	if !isBrainFlagshipEscort(ensFlagEscort) {
		t.Fatalf("expected macro_defend_ally_flagship to satisfy isBrainFlagshipEscort")
	}

	ensBaseDef := makeTestShip(6, "command_escort", true, 203)
	ensBaseDef.CanFire = true
	ensBaseDef.SquadID = 13
	ensBaseDef.Pos = Vec2{X: 700, Y: 700}
	CaptureChassisBase(ensBaseDef)
	HydrateSquadBrain([]*Unit{ensBaseDef}, &cat)
	if isBrainFlagshipEscort(ensBaseDef) || !isBrainHomeDefense(ensBaseDef) {
		t.Fatalf("expected macro_defend_ally_base to satisfy home defense (not flagship escort)")
	}

	// Distant enemy outside all peel radii ensures escorts tether to their respective anchors
	farEnemy := makeTestShip(7, "ion_interceptor", false, 0)
	farEnemy.SeatIndex = 1
	farEnemy.CanFire = true
	farEnemy.Pos = Vec2{X: 2200, Y: 2200}

	var bases [MaxSeats]*Unit
	bases[0] = myFlagship // PrimaryAnchor is Flagship while alive
	var unitsBySeat [MaxSeats][]*Unit
	unitsBySeat[0] = []*Unit{myStationaryBase, myFlagship, myHarv, ensHarvEscort, ensFlagEscort, ensBaseDef}
	unitsBySeat[1] = []*Unit{farEnemy}
	allUnits := map[string]*Unit{
		myStationaryBase.ID: myStationaryBase,
		myFlagship.ID:       myFlagship,
		myHarv.ID:           myHarv,
		ensHarvEscort.ID:    ensHarvEscort,
		ensFlagEscort.ID:    ensFlagEscort,
		ensBaseDef.ID:       ensBaseDef,
		farEnemy.ID:         farEnemy,
	}

	stepCombatUnitAIWithSquad(ensHarvEscort, nil, nil, 0, nil, bases, myStationaryBase.Pos, allUnits, &unitsBySeat, &seats, world, tuning, 10, nil)
	stepCombatUnitAIWithSquad(ensFlagEscort, nil, nil, 0, nil, bases, myStationaryBase.Pos, allUnits, &unitsBySeat, &seats, world, tuning, 10, nil)
	stepCombatUnitAIWithSquad(ensBaseDef, nil, nil, 0, nil, bases, myStationaryBase.Pos, allUnits, &unitsBySeat, &seats, world, tuning, 10, nil)

	if ensHarvEscort.AIState != "ESCORT" || ensHarvEscort.Vel.X <= 0 {
		t.Fatalf("expected ensign_harvester_escort_loop to tether toward harvester (+X), got state=%q vel=(%.2f,%.2f)",
			ensHarvEscort.AIState, ensHarvEscort.Vel.X, ensHarvEscort.Vel.Y)
	}
	if ensFlagEscort.AIState != "ESCORT" || ensFlagEscort.Vel.X <= 0 || ensFlagEscort.Vel.Y <= 0 {
		t.Fatalf("expected ensign_flagship_escort_loop to tether toward Flagship (+X,+Y), got state=%q vel=(%.2f,%.2f)",
			ensFlagEscort.AIState, ensFlagEscort.Vel.X, ensFlagEscort.Vel.Y)
	}
	if ensBaseDef.AIState != "ESCORT" || ensBaseDef.Vel.X >= 0 || ensBaseDef.Vel.Y >= 0 {
		t.Fatalf("expected ensign_base_defense_loop to tether toward stationary base (-X,-Y), got state=%q vel=(%.2f,%.2f)",
			ensBaseDef.AIState, ensBaseDef.Vel.X, ensBaseDef.Vel.Y)
	}

	// 2. Formations: column, diamond, and skirmish_spread produce distinct geometries
	formLead := makeTestShip(10, "assault_gunship", true, 101)
	formLead.Pos = Vec2{X: 1000, Y: 1000}
	formLead.Angle = 0
	formLead.FormationHeading = 0
	formLead.HasFormHeading = true
	formLead.Brain.Hydrated = true
	formLead.Brain.LeaderPlacementPref = "vanguard"
	formLead.Brain.FormationSpacingPx = 110
	wing1 := makeTestShip(11, "ion_interceptor", false, 0)
	wing2 := makeTestShip(12, "ion_interceptor", false, 0)

	col1 := computeFormationSlot(formLead, wing1, "column", 1)
	col2 := computeFormationSlot(formLead, wing2, "column", 2)
	if col1.Y != formLead.Pos.Y || col2.Y != formLead.Pos.Y || col2.X >= col1.X {
		t.Fatalf("expected column formation single-file behind leader, got slot1=%v slot2=%v", col1, col2)
	}

	dia1 := computeFormationSlot(formLead, wing1, "diamond", 1)
	dia3 := computeFormationSlot(formLead, wing1, "diamond", 3)
	dia4 := computeFormationSlot(formLead, wing1, "diamond", 4)
	if dia3.X <= formLead.Pos.X || dia4.X >= formLead.Pos.X || dia1.Y <= formLead.Pos.Y {
		t.Fatalf("expected diamond 4-point geometry, got s1=%v s3=%v s4=%v", dia1, dia3, dia4)
	}

	spread1 := computeFormationSlot(formLead, wing1, "skirmish_spread", 1)
	spread2 := computeFormationSlot(formLead, wing2, "skirmish_spread", 2)
	none1 := computeFormationSlot(formLead, wing1, "none", 1)
	if spread1.X == spread2.X || spread1 == none1 {
		t.Fatalf("expected skirmish_spread staggered and distinct from none, got spread1=%v spread2=%v none1=%v", spread1, spread2, none1)
	}

	// 3. Targeting: highest_dps, focus_leader_target (with lowest_hp fallback), and ally_base_defense attacker lock
	dpsShooter := makeTestShip(20, "lancer_corvette", true, 220)
	dpsShooter.CanFire = true
	dpsShooter.Pos = Vec2{X: 500, Y: 500}
	CaptureChassisBase(dpsShooter)
	HydrateSquadBrain([]*Unit{dpsShooter}, &cat)

	lowDps := makeTestShip(21, "ion_interceptor", false, 0)
	lowDps.SeatIndex = 1
	lowDps.CanFire = true
	lowDps.DamagePerShot = 8
	lowDps.MaxCooldown = 30
	lowDps.Pos = Vec2{X: 720, Y: 500}

	highDps := makeTestShip(22, "assault_gunship", false, 0)
	highDps.SeatIndex = 1
	highDps.CanFire = true
	highDps.DamagePerShot = 45
	highDps.MaxCooldown = 12
	highDps.Pos = Vec2{X: 760, Y: 500}

	unitsBySeat[1] = []*Unit{lowDps, highDps}
	if pick := selectHostileTargetWithCtx(dpsShooter, projectBrainToDoctrineKey(dpsShooter), "", bases, &unitsBySeat, &seats, world, nil); pick == nil || pick.ID != highDps.ID {
		t.Fatalf("expected highest_dps to pick highDps %q, got %v", highDps.ID, pick)
	}

	focusCdr := makeTestShip(23, "assault_gunship", true, 221)
	focusCdr.CanFire = true
	focusCdr.Pos = Vec2{X: 500, Y: 500}
	CaptureChassisBase(focusCdr)
	HydrateSquadBrain([]*Unit{focusCdr}, &cat)

	// With leader target set, focus_leader_target locks onto leader's CachedTargetID
	if pick := selectHostileTargetWithCtx(focusCdr, projectBrainToDoctrineKey(focusCdr), lowDps.ID, bases, &unitsBySeat, &seats, world, nil); pick == nil || pick.ID != lowDps.ID {
		t.Fatalf("expected focus_leader_target to lock leader target %q, got %v", lowDps.ID, pick)
	}

	// Without leader target, focus_leader_target falls back to lowest_hp
	highDps.Hull = NewUniformVitals(highDps.HullBase * 0.20)
	highDps.Shields = NewUniformVitals(0)
	if pick := selectHostileTargetWithCtx(focusCdr, projectBrainToDoctrineKey(focusCdr), "", bases, &unitsBySeat, &seats, world, nil); pick == nil || pick.ID != highDps.ID {
		t.Fatalf("expected focus_leader_target without leader target to fall back to lowest_hp %q, got %v", highDps.ID, pick)
	}

	// ally_base_defense prioritizes hostile actively damaging the anchor
	myStationaryBase.LastAttackerID = lowDps.ID
	lowDps.Pos = Vec2{X: 560, Y: 250}
	highDps.Pos = Vec2{X: 520, Y: 250}
	if pick := selectHostileTargetWithCtx(ensBaseDef, projectBrainToDoctrineKey(ensBaseDef), "", bases, &unitsBySeat, &seats, world, nil); pick == nil || pick.ID != lowDps.ID {
		t.Fatalf("expected ally_base_defense to prioritize active base attacker %q, got %v", lowDps.ID, pick)
	}

	// 4. Tactical Maneuvers: flank_left vs flank_right produce opposite lateral approach & orbit vectors
	leftShip := makeTestShip(30, "ion_interceptor", true, 230)
	leftShip.CanFire = true
	leftShip.Pos = Vec2{X: 500, Y: 500}
	leftShip.ProjectileRange = 300
	leftShip.OptimalRange = 200
	CaptureChassisBase(leftShip)
	HydrateSquadBrain([]*Unit{leftShip}, &cat)

	rightShip := makeTestShip(31, "ion_interceptor", true, 231)
	rightShip.CanFire = true
	rightShip.Pos = Vec2{X: 500, Y: 500}
	rightShip.ProjectileRange = 300
	rightShip.OptimalRange = 200
	CaptureChassisBase(rightShip)
	HydrateSquadBrain([]*Unit{rightShip}, &cat)

	skirmEnsign := makeTestShip(32, "ion_interceptor", true, 204)
	skirmEnsign.CanFire = true
	skirmEnsign.Pos = Vec2{X: 500, Y: 500}
	skirmEnsign.ProjectileRange = 300
	skirmEnsign.OptimalRange = 200
	CaptureChassisBase(skirmEnsign)
	HydrateSquadBrain([]*Unit{skirmEnsign}, &cat)
	if skirmEnsign.Brain.TacticalManeuver != "flank_right" || skirmEnsign.Brain.FlankAngleDeg != 30 {
		t.Fatalf("expected ensign_skirmisher_loop to inherit flank_right/30deg, got %q/%.1f",
			skirmEnsign.Brain.TacticalManeuver, skirmEnsign.Brain.FlankAngleDeg)
	}

	flankTarget := makeTestShip(33, "assault_gunship", false, 0)
	flankTarget.SeatIndex = 1
	flankTarget.Pos = Vec2{X: 900, Y: 500}

	engageTargetWithLOS(leftShip, flankTarget, 400, leftShip.Speed, world)
	engageTargetWithLOS(rightShip, flankTarget, 400, rightShip.Speed, world)
	engageTargetWithLOS(skirmEnsign, flankTarget, 400, skirmEnsign.Speed, world)

	if leftShip.Vel.Y >= 0 {
		t.Fatalf("expected flank_left approach toward +X target to deflect -Y (port), got vel=(%.2f,%.2f)", leftShip.Vel.X, leftShip.Vel.Y)
	}
	if rightShip.Vel.Y <= 0 {
		t.Fatalf("expected flank_right approach toward +X target to deflect +Y (starboard), got vel=(%.2f,%.2f)", rightShip.Vel.X, rightShip.Vel.Y)
	}
	if skirmEnsign.Vel.Y <= 0 {
		t.Fatalf("expected ensign_skirmisher_loop (flank_right 30deg) to deflect +Y, got vel=(%.2f,%.2f)", skirmEnsign.Vel.X, skirmEnsign.Vel.Y)
	}
}

func TestUnifiedPilotBrainCombatHardening(t *testing.T) {
	cat := buildTestPilotCatalog()

	// Seed doctrines for screen_intercept, map_control, and high-cohesion vs low-cohesion
	cat.DoctrinesByID[401] = models.CatalogDoctrine{
		DoctrineID: 401, Slug: "capt_screen_test", BrainLayer: "tactical", MinRankOrder: 4,
		Aggression: 0.60, Caution: 0.50, CohesionWeight: 0.95, DisengageHPPct: 0.25, EngagementRangeMult: 1.0,
		TacticalManeuver: "screen_intercept", IsEnabled: true,
	}
	cat.DoctrinesByID[402] = models.CatalogDoctrine{
		DoctrineID: 402, Slug: "gadm_map_control_test", BrainLayer: "macro", MinRankOrder: 6,
		Aggression: 0.70, Caution: 0.45, CohesionWeight: 0.85,
		MacroObjective: "map_control", IsEnabled: true,
	}
	cat.PilotsByID[401] = models.PilotProfile{PilotID: 401, Slug: "p_capt_screen", RankSlug: "captain", DoctrineIDs: []int{401}, IsEnabled: true}
	cat.PilotsByID[402] = models.PilotProfile{PilotID: 402, Slug: "p_gadm_map", RankSlug: "grand_admiral", DoctrineIDs: []int{402}, IsEnabled: true}

	world := NewWorldState(2400, 2400, 0, nil)
	tuning := models.DefaultSPATuningConfig()
	var seats [MaxSeats]Seat

	// 1. TargetPriority="harvesters" targets enemy harvesters over closer escorts AND triggers INTERDICT
	raider := makeTestShip(1, "viper_interceptor", false, 103) // Cdr. Kael -> cdr_target_harvesters
	raider.CanFire = true
	raider.Pos = Vec2{X: 700, Y: 700}
	raider.OptimalRange = 220
	CaptureChassisBase(raider)
	HydrateSquadBrain([]*Unit{raider}, &cat)
	if raider.Doctrine != "harvester_hunter" {
		t.Fatalf("expected TargetPriority='harvesters' to project to 'harvester_hunter', got %q", raider.Doctrine)
	}

	myBase := makeTestShip(2, "corner_base", false, 0)
	myBase.IsBase = true
	myBase.Pos = Vec2{X: 250, Y: 250}
	enemyBase := makeTestShip(3, "corner_base", false, 0)
	enemyBase.SeatIndex = 1
	enemyBase.IsBase = true
	enemyBase.Pos = Vec2{X: 2100, Y: 2100}
	enemyEscort := makeTestShip(4, "ion_interceptor", false, 0)
	enemyEscort.SeatIndex = 1
	enemyEscort.CanFire = true
	enemyEscort.Pos = Vec2{X: 820, Y: 700} // closer (120px)
	enemyHarv := makeTestShip(5, "mining_barge", false, 0)
	enemyHarv.SeatIndex = 1
	enemyHarv.IsHarvester = true
	enemyHarv.Pos = Vec2{X: 980, Y: 700} // farther (280px)

	var bases [MaxSeats]*Unit
	bases[0] = myBase
	bases[1] = enemyBase
	var unitsBySeat [MaxSeats][]*Unit
	unitsBySeat[0] = []*Unit{myBase, raider}
	unitsBySeat[1] = []*Unit{enemyBase, enemyEscort, enemyHarv}
	allUnits := map[string]*Unit{myBase.ID: myBase, raider.ID: raider, enemyBase.ID: enemyBase, enemyEscort.ID: enemyEscort, enemyHarv.ID: enemyHarv}

	stepCombatUnitAIWithSquad(raider, nil, nil, 0, nil, bases, myBase.Pos, allUnits, &unitsBySeat, &seats, world, tuning, 10, nil)
	if raider.CachedTargetID != enemyHarv.ID || raider.AIState != "INTERDICT" {
		t.Fatalf("expected cdr_target_harvesters to target %q and INTERDICT, got target=%q state=%q", enemyHarv.ID, raider.CachedTargetID, raider.AIState)
	}

	// 2. ForceBaseDefense overrides hydrated offensive brain to defend own stationary base
	raider.ForceBaseDefense = true
	raider.CachedTargetID = ""
	raider.NextTargetEvalTick = 0
	enemyEscort.Pos = Vec2{X: 400, Y: 320} // threatening own base
	stepCombatUnitAIWithSquad(raider, nil, nil, 0, nil, bases, myBase.Pos, allUnits, &unitsBySeat, &seats, world, tuning, 20, nil)
	if raider.CachedTargetID != enemyEscort.ID {
		t.Fatalf("expected ForceBaseDefense hydrated unit to switch to base attacker %q, got %q", enemyEscort.ID, raider.CachedTargetID)
	}

	// 3. TacticalManeuver="screen_intercept" positions between anchor and hostile threat (AIState=SCREEN)
	screener := makeTestShip(6, "command_escort", false, 401)
	screener.CanFire = true
	screener.Pos = Vec2{X: 300, Y: 250}
	screener.SquadID = 15
	CaptureChassisBase(screener)
	HydrateSquadBrain([]*Unit{screener}, &cat)
	unitsBySeat[0] = []*Unit{myBase, screener}
	unitsBySeat[1] = []*Unit{enemyBase, enemyEscort}
	enemyEscort.Pos = Vec2{X: 700, Y: 250}
	allUnits[screener.ID] = screener

	stepCombatUnitAIWithSquad(screener, nil, nil, 0, nil, bases, myBase.Pos, allUnits, &unitsBySeat, &seats, world, tuning, 30, nil)
	if screener.AIState != "SCREEN" || screener.Vel.X <= 0 {
		t.Fatalf("expected screen_intercept unit to move onto intercept picket (+X) in SCREEN state, got state=%q vel=(%.2f,%.2f)",
			screener.AIState, screener.Vel.X, screener.Vel.Y)
	}

	// 4. Quadrant-aware disengage_hp_pct: single front quadrant <= 25% triggers RETREAT hysteresis
	//    even while average hull across 4 quadrants is still > 80%
	screener.Pos = Vec2{X: 900, Y: 900}
	screener.Shields = NewUniformVitals(screener.ShieldBase * 0.20)
	screener.Hull = NewUniformVitals(screener.HullBase)
	screener.Hull.Front = screener.HullBase * 0.20 // minHull=0.20 <= 0.25, avgHull=0.80
	stepCombatUnitAIWithSquad(screener, nil, nil, 0, nil, bases, myBase.Pos, allUnits, &unitsBySeat, &seats, world, tuning, 40, nil)
	if !screener.Retreating || screener.AIState != "RETREAT" {
		t.Fatalf("expected single-quadrant front hull 20%% to trigger RETREAT hysteresis, got Retreating=%v state=%q", screener.Retreating, screener.AIState)
	}
	// Inside anchor zone (dist < 175) with shields still low: stays in RETREAT (no 160px jitter)
	screener.Pos = Vec2{X: 310, Y: 260}
	stepCombatUnitAIWithSquad(screener, nil, nil, 0, nil, bases, myBase.Pos, allUnits, &unitsBySeat, &seats, world, tuning, 45, nil)
	if !screener.Retreating || screener.AIState != "RETREAT" {
		t.Fatalf("expected retreating ship near anchor with low shields to stay in RETREAT, got Retreating=%v state=%q", screener.Retreating, screener.AIState)
	}
	// Once shields recover >= 75% at anchor: clears Retreating cleanly
	screener.Shields = NewUniformVitals(screener.ShieldBase * 0.85)
	stepCombatUnitAIWithSquad(screener, nil, nil, 0, nil, bases, myBase.Pos, allUnits, &unitsBySeat, &seats, world, tuning, 50, nil)
	if screener.Retreating {
		t.Fatalf("expected Retreating to clear once shields reached 85%% near anchor")
	}

	// 5. Equal-rank leader tiebreak prefers combat ship over harvester
	ensHarv := makeTestShip(10, "mining_barge", false, 101)
	ensHarv.IsHarvester = true
	ensHarv.SlotOffset = 0
	ensCombat := makeTestShip(11, "assault_gunship", false, 101)
	ensCombat.SlotOffset = 1
	HydrateSquadBrain([]*Unit{ensHarv, ensCombat}, &cat)
	if !ensCombat.IsSquadLeader || ensHarv.IsSquadLeader {
		t.Fatalf("expected equal-rank tiebreak to promote combat ship over harvester")
	}
}

func TestPilotSkillsTriggersDurationBattalionAndCombatRegen(t *testing.T) {
	cat := buildTestPilotCatalog()

	// 1. on_kill speed burst (2 ticks duration, 1 tick cooldown)
	cat.SkillsByID[501] = models.CatalogSkill{
		SkillID: 501, Slug: "sk_on_kill", MinRankOrder: 1, TriggerType: "on_kill", ScopeType: "self",
		EffectType: "unit_modifiers", DurationSec: 2.0 / float64(TickRateHz), CooldownSec: 1.0 / float64(TickRateHz),
		Modifiers: []models.UnitStatModifier{{VarKey: "speed", Op: models.ModOpPercent, Value: 0.50}}, IsEnabled: true,
	}
	// 2. on_spawn one-shot instant shield burst (cooldown 2 ticks)
	cat.SkillsByID[502] = models.CatalogSkill{
		SkillID: 502, Slug: "sk_on_spawn", MinRankOrder: 1, TriggerType: "on_spawn", ScopeType: "self",
		EffectType: "unit_modifiers", DurationSec: 0, CooldownSec: 2.0 / float64(TickRateHz),
		Modifiers: []models.UnitStatModifier{{VarKey: "special.shieldBurstPct", Op: models.ModOpFlat, Value: 0.25}}, IsEnabled: true,
	}
	// 3. Exact DurationTicks hullRepairPct (3 ticks -> exact +30% hull = +60 HP on 200 HullBase)
	cat.SkillsByID[503] = models.CatalogSkill{
		SkillID: 503, Slug: "sk_exact_hot", MinRankOrder: 1, TriggerType: "on_cooldown", ScopeType: "self",
		EffectType: "unit_modifiers", DurationSec: 3.0 / float64(TickRateHz), CooldownSec: 20.0 / float64(TickRateHz),
		Modifiers: []models.UnitStatModifier{
			{VarKey: "special.hullRepairPct", Op: models.ModOpFlat, Value: 0.30},
			{VarKey: "maxAmmo", Op: models.ModOpFlat, Value: 5},
		}, IsEnabled: true,
	}
	// 4. Battalion-scoped combat shield regen aura (bypasses ShieldRegenDelaySec)
	cat.SkillsByID[504] = models.CatalogSkill{
		SkillID: 504, Slug: "sk_batt_regen", MinRankOrder: 5, TriggerType: "on_cooldown", ScopeType: "battalion",
		EffectType: "unit_modifiers", Radius: 800, DurationSec: 2.0 / float64(TickRateHz), CooldownSec: 20.0 / float64(TickRateHz),
		Modifiers: []models.UnitStatModifier{{VarKey: "shieldRegenRate", Op: models.ModOpFlat, Value: 60.0}}, IsEnabled: true,
	}

	pKill := cat.PilotsByID[101]
	pKill.PerkIDs = nil
	pKill.SkillIDs = []int{501, 502}
	cat.PilotsByID[101] = pKill

	pHot := cat.PilotsByID[102]
	pHot.PerkIDs = nil
	pHot.SkillIDs = []int{503}
	cat.PilotsByID[102] = pHot

	pBatt := cat.PilotsByID[105]
	pBatt.PerkIDs = nil
	pBatt.SkillIDs = []int{504}
	cat.PilotsByID[105] = pBatt

	cfg := models.SPAConfigSnapshot{
		Ruleset:      models.SPARuleset{ArenaWidth: 2000, ArenaHeight: 1400, Tuning: models.DefaultSPATuningConfig()},
		Units:        map[string]models.SPAUnitConfig{},
		Resources:    map[string]models.SPAResource{},
		GameModes:    models.DefaultSPAGameModes(),
		PilotCatalog: cat,
	}
	room := NewArenaRoom("skills-audit-test", "skirmish", cfg)
	room.mu.Lock()
	defer room.mu.Unlock()

	killer := makeTestShip(1, "assault_gunship", false, 101)
	killer.Pos = Vec2{X: 500, Y: 500}
	killer.Shields = NewUniformVitals(100) // 50%
	CaptureChassisBase(killer)
	HydrateSquadBrain([]*Unit{killer}, &cat)
	killer.Shields = NewUniformVitals(100) // set after initial spawn fill

	hotShip := makeTestShip(2, "viper_interceptor", false, 102)
	hotShip.SquadID = 8
	hotShip.Pos = Vec2{X: 520, Y: 500}
	hotShip.AmmoRemaining = 10
	CaptureChassisBase(hotShip)
	HydrateSquadBrain([]*Unit{hotShip}, &cat)
	hotShip.Hull = NewUniformVitals(100) // 50% of 200

	admB1 := makeTestShip(3, "battalion_command_ship", true, 105)
	admB1.SquadID = 9
	admB1.BattalionID = 1
	admB1.Pos = Vec2{X: 600, Y: 500}
	CaptureChassisBase(admB1)
	HydrateSquadBrain([]*Unit{admB1}, &cat)

	allyB1 := makeTestShip(4, "ion_interceptor", false, 0)
	allyB1.SquadID = 10
	allyB1.BattalionID = 1
	allyB1.Pos = Vec2{X: 640, Y: 500}
	allyB1.ShieldRegenDelaySec = 5.0
	allyB1.LastDamagedTick = 100
	CaptureChassisBase(allyB1)
	HydrateSquadBrain([]*Unit{allyB1}, &cat)
	allyB1.Shields = NewUniformVitals(100)

	allyB2 := makeTestShip(5, "ion_interceptor", false, 0)
	allyB2.SquadID = 11
	allyB2.BattalionID = 2
	allyB2.Pos = Vec2{X: 640, Y: 510}
	allyB2.ShieldRegenDelaySec = 5.0
	allyB2.LastDamagedTick = 100
	CaptureChassisBase(allyB2)
	HydrateSquadBrain([]*Unit{allyB2}, &cat)
	allyB2.Shields = NewUniformVitals(100)

	room.units[killer.ID] = killer
	room.units[hotShip.ID] = hotShip
	room.units[admB1.ID] = admB1
	room.units[allyB1.ID] = allyB1
	room.units[allyB2.ID] = allyB2

	// Tick 100: on_spawn fires once (+50 shield -> 150), on_kill does NOT fire yet;
	// Battalion 1 ally gets BypassShieldRegenDelay + 60 regen, Battalion 2 ally does NOT.
	room.tick = 100
	room.StepPilotSkills()
	if math.Abs(killer.Shields.Front-150.0) > 0.01 {
		t.Fatalf("expected on_spawn to grant +50 shield (->150), got %.2f", killer.Shields.Front)
	}
	if math.Abs(killer.Speed-2.0) > 0.01 {
		t.Fatalf("expected on_kill NOT to fire before a kill, got speed=%.2f", killer.Speed)
	}
	if !allyB1.Brain.BypassShieldRegenDelay || allyB1.ShieldRegenRate < 59.0 {
		t.Fatalf("expected Battalion 1 ally to receive combat shield regen aura, got bypass=%v rate=%.1f", allyB1.Brain.BypassShieldRegenDelay, allyB1.ShieldRegenRate)
	}
	if allyB2.Brain.BypassShieldRegenDelay || allyB2.ShieldRegenRate > 0.1 {
		t.Fatalf("expected Battalion 2 ally NOT to receive Battalion 1 aura, got bypass=%v rate=%.1f", allyB2.Brain.BypassShieldRegenDelay, allyB2.ShieldRegenRate)
	}
	// Verify combat shield regen bypasses ShieldRegenDelaySec on the very tick LastDamagedTick == 100
	stepUnitShieldRegen(allyB1, 100)
	if allyB1.Shields.Front <= 100.0 {
		t.Fatalf("expected combat shield regen aura to heal shields during active fire, got %.2f", allyB1.Shields.Front)
	}

	// Advance 4 ticks -> verify on_spawn does NOT re-trigger after 2-tick cooldown AND hotShip healed exact +60 HP (100 -> 160) with no ammo stacking
	for step := 0; step < 4; step++ {
		room.tick++
		room.StepPilotSkills()
	}
	if math.Abs(killer.Shields.Front-150.0) > 0.01 {
		t.Fatalf("expected on_spawn NOT to re-trigger after cooldown, got shield=%.2f", killer.Shields.Front)
	}
	if math.Abs(hotShip.Hull.Front-160.0) > 0.05 {
		t.Fatalf("expected exact 3-tick HoT (+30%% = 160.0), got %.2f", hotShip.Hull.Front)
	}
	if hotShip.AmmoRemaining != 10 {
		t.Fatalf("expected duration skill NOT to stack maxAmmo per tick, got AmmoRemaining=%d", hotShip.AmmoRemaining)
	}

	// Score a kill -> on_kill triggers speed boost (+50% -> 3.0)
	room.tick++
	killer.LastKillTick = room.tick
	room.StepPilotSkills()
	if math.Abs(killer.Speed-3.0) > 0.01 {
		t.Fatalf("expected on_kill skill to trigger +50%% speed (->3.0), got %.2f", killer.Speed)
	}
}
