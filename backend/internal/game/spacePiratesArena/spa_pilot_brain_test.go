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

	doctrines := []models.CatalogDoctrine{
		// Ensign defaults per layer
		{DoctrineID: 1, Slug: "ensign_default_base_loop", BrainLayer: "base_loop", MinRankOrder: 1, IsEnsignDefault: true, Aggression: 0.55, Caution: 0.35, CohesionWeight: 0.45, DisengageHPPct: 0.15, EngagementRangeMult: 1.0, SpacingPx: 72, TargetPriority: "nearest_threat", TacticalManeuver: "hold_engage", MacroObjective: "balanced_skirmish", FormationShape: "none", FormationPlacement: "center", IsEnabled: true},
		{DoctrineID: 2, Slug: "ensign_default_formation", BrainLayer: "formation", MinRankOrder: 1, IsEnsignDefault: true, SpacingPx: 84, FormationShape: "none", FormationPlacement: "center", IsEnabled: true},
		{DoctrineID: 3, Slug: "ensign_default_targeting", BrainLayer: "targeting", MinRankOrder: 1, IsEnsignDefault: true, TargetPriority: "nearest_threat", IsEnabled: true},
		{DoctrineID: 4, Slug: "ensign_default_tactical", BrainLayer: "tactical", MinRankOrder: 1, IsEnsignDefault: true, TacticalManeuver: "hold_engage", DisengageHPPct: 0.15, EngagementRangeMult: 1.0, FlankAngleDeg: 0, IsEnabled: true},
		{DoctrineID: 5, Slug: "ensign_default_macro", BrainLayer: "macro", MinRankOrder: 1, IsEnsignDefault: true, MacroObjective: "balanced_skirmish", IsEnabled: true},
		// Officer doctrines
		{DoctrineID: 10, Slug: "lt_formation_phalanx", BrainLayer: "formation", MinRankOrder: 2, SpacingPx: 62, FormationShape: "phalanx", FormationPlacement: "vanguard", IsEnabled: true},
		{DoctrineID: 20, Slug: "cdr_target_harvesters", BrainLayer: "targeting", MinRankOrder: 3, TargetPriority: "harvesters", IsEnabled: true},
		{DoctrineID: 30, Slug: "capt_tactical_pincer", BrainLayer: "tactical", MinRankOrder: 4, TacticalManeuver: "pincer_flank", FlankAngleDeg: 65, DisengageHPPct: 0.35, EngagementRangeMult: 1.15, IsEnabled: true},
		{DoctrineID: 40, Slug: "adm_macro_spearhead", BrainLayer: "macro", MinRankOrder: 5, MacroObjective: "flagship_spearhead", IsEnabled: true},
	}
	for _, d := range doctrines {
		cat.DoctrinesByID[d.DoctrineID] = d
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
		{PilotID: 102, Slug: "p_lt", Name: "Lt. Vance", RankSlug: "lieutenant", PreferredUnitClass: "viper_interceptor", FormationPlacementPref: "center", DoctrineIDs: []int{10}, IsEnabled: true},
		{PilotID: 103, Slug: "p_cdr", Name: "Cdr. Kael", RankSlug: "commander", PreferredUnitClass: "lancer_corvette", FormationPlacementPref: "rear", DoctrineIDs: []int{20}, IsEnabled: true},
		{PilotID: 104, Slug: "p_capt", Name: "Capt. Mirek", RankSlug: "captain", PreferredUnitClass: "assault_gunship", FormationPlacementPref: "flank_left", DoctrineIDs: []int{30}, PerkIDs: []int{3}, IsEnabled: true},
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

	// Verify all 5 layers active & Full Chain of Command enabled
	if !ens.Brain.FullChainOfCommand {
		t.Fatalf("expected FullChainOfCommand=true with all 5 distinct ranks alive")
	}
	if ens.Brain.FormationShape != "phalanx" || ens.Brain.FormationDegraded {
		t.Fatalf("expected Lieutenant formation 'phalanx', got %q (degraded=%v)", ens.Brain.FormationShape, ens.Brain.FormationDegraded)
	}
	if ens.Brain.TargetPriority != "harvesters" || ens.Brain.TargetingDegraded {
		t.Fatalf("expected Commander targeting 'harvesters', got %q (degraded=%v)", ens.Brain.TargetPriority, ens.Brain.TargetingDegraded)
	}
	if ens.Brain.TacticalManeuver != "pincer_flank" || ens.Brain.TacticalDegraded {
		t.Fatalf("expected Captain tactical 'pincer_flank', got %q (degraded=%v)", ens.Brain.TacticalManeuver, ens.Brain.TacticalDegraded)
	}
	if ens.Brain.MacroObjective != "flagship_spearhead" || ens.Brain.MacroDegraded {
		t.Fatalf("expected Admiral macro 'flagship_spearhead', got %q (degraded=%v)", ens.Brain.MacroObjective, ens.Brain.MacroDegraded)
	}
	// Ensign has +20% preferred-class affinity + 15% CoC damage = 135.0; Captain aura +10% speed = 2.2
	if math.Abs(ens.DamagePerShot-135.0) > 0.01 {
		t.Fatalf("expected Ensign DamagePerShot=135.0 (affinity+CoC), got %.2f", ens.DamagePerShot)
	}
	if math.Abs(ens.Speed-2.2) > 0.01 {
		t.Fatalf("expected Ensign Speed=2.2 (Captain aura), got %.2f", ens.Speed)
	}

	// Kill ONLY the Captain -> verify surgical degradation of Tactical layer ONLY
	capt.IsDestroyed = true
	survivors := []*Unit{adm, cdr, lt, ens}
	if !HandlePilotDeathAndSuccession(capt, survivors, &cat) {
		t.Fatalf("expected HandlePilotDeathAndSuccession to return true")
	}

	if !ens.Brain.TacticalDegraded || ens.Brain.TacticalManeuver != "hold_engage" {
		t.Fatalf("expected Tactical layer degraded to DB Ensign default 'hold_engage', got %q (degraded=%v)", ens.Brain.TacticalManeuver, ens.Brain.TacticalDegraded)
	}
	// All other surviving officer layers MUST remain intact
	if ens.Brain.FormationDegraded || ens.Brain.FormationShape != "phalanx" {
		t.Fatalf("Lieutenant Formation layer should remain intact, got %q (degraded=%v)", ens.Brain.FormationShape, ens.Brain.FormationDegraded)
	}
	if ens.Brain.TargetingDegraded || ens.Brain.TargetPriority != "harvesters" {
		t.Fatalf("Commander Targeting layer should remain intact, got %q (degraded=%v)", ens.Brain.TargetPriority, ens.Brain.TargetingDegraded)
	}
	if ens.Brain.MacroDegraded || ens.Brain.MacroObjective != "flagship_spearhead" {
		t.Fatalf("Admiral Macro layer should remain intact, got %q (degraded=%v)", ens.Brain.MacroObjective, ens.Brain.MacroDegraded)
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

	// Kill Admiral -> Captain MUST succeed as squad commander & update LeaderPlacementPref to "flank_left"
	adm.IsDestroyed = true
	survivors := []*Unit{capt, cdr, lt, ensMismatch}
	HandlePilotDeathAndSuccession(adm, survivors, &cat)

	if !capt.IsSquadLeader || capt.SlotOffset != 0 {
		t.Fatalf("expected Captain to succeed as squad leader (IsSquadLeader=%v, SlotOffset=%d)", capt.IsSquadLeader, capt.SlotOffset)
	}
	if lt.Brain.LeaderPlacementPref != "flank_left" {
		t.Fatalf("expected updated LeaderPlacementPref='flank_left' from Captain, got %q", lt.Brain.LeaderPlacementPref)
	}
	if !capt.Brain.MacroDegraded || capt.Brain.MacroObjective != "balanced_skirmish" {
		t.Fatalf("expected ONLY Macro layer degraded to DB Ensign default 'balanced_skirmish', got %q (degraded=%v)", capt.Brain.MacroObjective, capt.Brain.MacroDegraded)
	}
	if capt.Brain.TacticalDegraded || capt.Brain.TargetingDegraded || capt.Brain.FormationDegraded {
		t.Fatalf("expected Tactical/Targeting/Formation layers to remain intact after Admiral death")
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
			{VarKey: "ext.weaponPayloadType", Op: models.ModOpEnum, StringValue: "cryo_flak_shell"},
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
	if ens.ProjType != "cryo" || ens.ExtendedStats.WeaponPayloadType != "cryo_flak_shell" {
		t.Fatalf("expected active buff ProjType=cryo & WeaponPayloadType=cryo_flak_shell, got %q / %q", ens.ProjType, ens.ExtendedStats.WeaponPayloadType)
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
	if ens.ProjType != "laser" || ens.ExtendedStats.WeaponPayloadType != "kinetic_laser" {
		t.Fatalf("expected expired buff ProjType/WeaponPayloadType reverted to laser/kinetic_laser, got %q / %q", ens.ProjType, ens.ExtendedStats.WeaponPayloadType)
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
