package spacePiratesArena

import (
	"math"
	"testing"

	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/game/envphysics"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

func buildEchelonOverhaulCatalog() models.PilotCatalogSnapshot {
	cat := buildTestPilotCatalog()
	tier2 := int16(2)

	// Add unified macros & perks specific to echelon overhaul testing
	addDoc := func(d models.CatalogDoctrine) {
		cat.DoctrinesByID[d.DoctrineID] = d
		cat.DoctrinesBySlug[d.Slug] = d
	}
	addDoc(models.CatalogDoctrine{
		DoctrineID: 501, Slug: "macro_gatekeep_t2", BrainLayer: "macro", MinRankOrder: 3,
		Aggression: 0.70, Caution: 0.40, CohesionWeight: 0.80,
		MacroObjective: "gatekeep_resource_node", MacroResourceTier: &tier2,
		IsEnabled: true,
	})
	addDoc(models.CatalogDoctrine{
		DoctrineID: 502, Slug: "macro_adm_siege", BrainLayer: "macro", MinRankOrder: 3,
		MacroObjective: "attack_enemy_base", IsEnabled: true,
	})
	addDoc(models.CatalogDoctrine{
		DoctrineID: 503, Slug: "lt_form_wedge", BrainLayer: "formation", MinRankOrder: 2,
		FormationShape: "wedge", SpacingPx: 66, IsEnabled: true,
	})
	addDoc(models.CatalogDoctrine{
		DoctrineID: 504, Slug: "lt_targ_dps", BrainLayer: "targeting", MinRankOrder: 2,
		TargetPriority: "highest_dps", IsEnabled: true,
	})
	addDoc(models.CatalogDoctrine{
		DoctrineID: 505, Slug: "lt_tact_kite", BrainLayer: "tactical", MinRankOrder: 2,
		TacticalManeuver: "kite_standoff", EngagementRangeMult: 1.25, IsEnabled: true,
	})
	addDoc(models.CatalogDoctrine{
		DoctrineID: 506, Slug: "capt_form_line", BrainLayer: "formation", MinRankOrder: 2,
		FormationShape: "line", SpacingPx: 70, IsEnabled: true,
	})
	addDoc(models.CatalogDoctrine{
		DoctrineID: 507, Slug: "capt_targ_healers", BrainLayer: "targeting", MinRankOrder: 2,
		TargetPriority: "healers", IsEnabled: true,
	})
	addDoc(models.CatalogDoctrine{
		DoctrineID: 508, Slug: "capt_tact_brawl", BrainLayer: "tactical", MinRankOrder: 2,
		TacticalManeuver: "brawl_dive", IsEnabled: true,
	})

	// Perks: Admiral fleet_perk (+25% shield), Captain battalion perk (+15% speed), unused self perks
	cat.PerksByID[601] = models.CatalogPerk{
		PerkID: 601, Slug: "adm_fleet_shields", MinRankOrder: 5, PerkCategory: "fleet_perk",
		ScopeType: "fleet", Modifiers: []models.UnitStatModifier{{VarKey: "shieldBase", Op: models.ModOpPercent, Value: 0.25}},
		IsEnabled: true,
	}
	cat.PerksByID[602] = models.CatalogPerk{
		PerkID: 602, Slug: "capt_bn_speed", MinRankOrder: 4, PerkCategory: "personal_passive",
		ScopeType: "battalion", Modifiers: []models.UnitStatModifier{{VarKey: "speed", Op: models.ModOpPercent, Value: 0.15}},
		IsEnabled: true,
	}
	cat.PerksByID[603] = models.CatalogPerk{
		PerkID: 603, Slug: "fc_hull_1", MinRankOrder: 5, PerkCategory: "personal_passive",
		ScopeType: "self", Modifiers: []models.UnitStatModifier{{VarKey: "hullBase", Op: models.ModOpPercent, Value: 0.10}},
		IsEnabled: true,
	}
	cat.PerksByID[604] = models.CatalogPerk{
		PerkID: 604, Slug: "fc_shield_2", MinRankOrder: 5, PerkCategory: "personal_passive",
		ScopeType: "self", Modifiers: []models.UnitStatModifier{{VarKey: "shieldBase", Op: models.ModOpPercent, Value: 0.20}},
		IsEnabled: true,
	}
	cat.PerksByID[605] = models.CatalogPerk{
		PerkID: 605, Slug: "fc_speed_3", MinRankOrder: 5, PerkCategory: "personal_passive",
		ScopeType: "self", Modifiers: []models.UnitStatModifier{{VarKey: "speed", Op: models.ModOpPercent, Value: 0.25}},
		IsEnabled: true,
	}
	cat.PerksByID[606] = models.CatalogPerk{
		PerkID: 606, Slug: "fc_excess_4", MinRankOrder: 5, PerkCategory: "personal_passive",
		ScopeType: "self", Modifiers: []models.UnitStatModifier{{VarKey: "damagePerShot", Op: models.ModOpPercent, Value: 0.50}},
		IsEnabled: true,
	}

	// Pilots
	cat.PilotsByID[701] = models.PilotProfile{
		PilotID: 701, Slug: "adm_echelon", RankSlug: "admiral", PreferredUnitClass: "battalion_command_ship",
		DoctrineIDs: []int{502}, PerkIDs: []int{601}, IsEnabled: true,
	}
	cat.PilotsByID[702] = models.PilotProfile{
		PilotID: 702, Slug: "capt_bn1", RankSlug: "captain", PreferredUnitClass: "assault_gunship",
		DoctrineIDs: []int{506, 507, 508}, PerkIDs: []int{602}, IsEnabled: true,
	}
	cat.PilotsByID[703] = models.PilotProfile{
		PilotID: 703, Slug: "cdr_sq", RankSlug: "commander", PreferredUnitClass: "lancer_corvette",
		DoctrineIDs: []int{10, 20, 30, 501}, IsEnabled: true,
	}
	cat.PilotsByID[704] = models.PilotProfile{
		PilotID: 704, Slug: "lt_a", RankSlug: "lieutenant", PreferredUnitClass: "viper_interceptor",
		DoctrineIDs: []int{503, 504, 505}, IsEnabled: true,
	}
	cat.PilotsByID[705] = models.PilotProfile{
		PilotID: 705, Slug: "lt_b", RankSlug: "lieutenant", PreferredUnitClass: "viper_interceptor",
		DoctrineIDs: []int{10, 20, 30}, IsEnabled: true,
	}
	cat.PilotsByID[706] = models.PilotProfile{
		PilotID: 706, Slug: "ens_clean", RankSlug: "ensign", PreferredUnitClass: "assault_gunship",
		DoctrineIDs: []int{1}, PerkIDs: []int{1}, IsEnabled: true,
	}
	fcSpeed := 2.65
	fcDamage := 145.0
	fcProj := "railgun"
	fcDelivery := "hitscan_lance"
	fcPayload := "overpen_pierce"
	fcPen := 0.35
	fcBurst := 3
	cat.PilotsByID[707] = models.PilotProfile{
		PilotID: 707, Slug: "fc_flagship", RankSlug: "captain", PreferredUnitClass: "flagship",
		IsFleetCommander: true,
		FleetCommanderConfig: &models.FleetCommanderConfig{
			FlagshipOverrides: &models.FlagshipUnitOverrides{
				Speed:              &fcSpeed,
				DamagePerShot:      &fcDamage,
				WeaponDeliveryType: &fcDelivery,
				ProjType:           &fcProj,
				WeaponPayloadType:  &fcPayload,
				PayloadConfig:      map[string]interface{}{"pierceCount": 2, "armorHardnessBypass": 0.6},
				ShieldPenetration:  &fcPen,
				BurstCount:         &fcBurst,
			},
		},
		CosmeticKitID: 901, CosmeticKitWireID: 11, IsEnabled: true,
	}

	return cat
}

func TestEchelonCommand_FleetPerksBattalionPerksAndDrones(t *testing.T) {
	cat := buildEchelonOverhaulCatalog()

	// Squad 1 (Bn 1): Admiral's own squad WITHOUT Commander -> runs Admiral macro, NO fleet_perk, NO Captain bn perk, tactical degrades to base loop
	adm := makeTestShip(1, "battalion_command_ship", true, 701)
	adm.SquadID, adm.BattalionID = 1, 1
	admWing := makeTestShip(2, "assault_gunship", false, 706)
	admWing.SquadID, admWing.BattalionID = 1, 1

	// Squad 2 (Bn 1): Commander + Ensign + Drone -> Commander macro (gatekeep T2), receives Admiral fleet_perk (+25% shield) AND Captain bn1 perk (+15% speed); Drone gets ZERO perks
	cdr := makeTestShip(3, "lancer_corvette", false, 703)
	cdr.SquadID, cdr.BattalionID = 2, 1
	ensBn1 := makeTestShip(4, "assault_gunship", false, 706)
	ensBn1.SquadID, ensBn1.BattalionID = 2, 1
	droneBn1 := makeTestShip(5, "viper_interceptor", false, 0)
	droneBn1.SquadID, droneBn1.BattalionID = 2, 1

	// Squad 3 (Bn 1): Captain + Ensign (NO Commander) -> Captain supplies fallback tactical, macro degrades to skirmish_nearest, receives Captain bn1 perk, NO Admiral fleet_perk
	capt := makeTestShip(6, "assault_gunship", false, 702)
	capt.SquadID, capt.BattalionID = 3, 1
	ensCaptSq := makeTestShip(7, "viper_interceptor", false, 706) // non-preferred hull: no personal affinity, DOES receive Captain bn perk
	ensCaptSq.SquadID, ensCaptSq.BattalionID = 3, 1

	// Squad 4 (Bn 2): Commander + Ensign -> receives Admiral fleet_perk, does NOT receive Bn1 Captain's battalion perk
	cdrBn2 := makeTestShip(8, "lancer_corvette", false, 703)
	cdrBn2.SquadID, cdrBn2.BattalionID = 4, 2
	ensBn2 := makeTestShip(9, "assault_gunship", false, 706)
	ensBn2.SquadID, ensBn2.BattalionID = 4, 2

	all := []*Unit{adm, admWing, cdr, ensBn1, droneBn1, capt, ensCaptSq, cdrBn2, ensBn2}
	HydrateFactionEchelons(all, &cat)

	// Fleet-wide FullChainOfCommand: Admiral + >=1 Captain alive -> true everywhere
	if !adm.Brain.FullChainOfCommand || !ensBn2.Brain.FullChainOfCommand {
		t.Fatalf("expected fleet-wide FullChainOfCommand=true across all squads")
	}

	// Squad 1 (Admiral's own squad without Commander):
	if admWing.Brain.MacroObjective != "attack_enemy_base" || admWing.Brain.MacroDegraded {
		t.Fatalf("expected Admiral's squad to run Admiral macro 'attack_enemy_base', got %q (degraded=%v)", admWing.Brain.MacroObjective, admWing.Brain.MacroDegraded)
	}
	if !admWing.Brain.FormationDegraded || !admWing.Brain.TargetingDegraded || !admWing.Brain.TacticalDegraded {
		t.Fatalf("expected Admiral+Ensign squad without Commander to degrade tactical layers to base loop")
	}
	if admWing.Brain.FleetPerkLinkActive || math.Abs(admWing.ShieldBase-200.0) > 0.01 {
		t.Fatalf("expected Admiral's own squad WITHOUT Commander to NOT receive fleet_perks (shield=%.2f)", admWing.ShieldBase)
	}
	if math.Abs(admWing.Speed-2.0) > 0.01 {
		t.Fatalf("expected Admiral's detached squad to NOT receive Captain battalion perk (speed=%.2f)", admWing.Speed)
	}

	// Squad 2 (Bn 1, Commander-led):
	if ensBn1.Brain.MacroObjective != "gatekeep_resource_node" || ensBn1.Brain.MacroResourceTier != 2 {
		t.Fatalf("expected Commander macro gatekeep_resource_node tier 2, got %q tier=%d", ensBn1.Brain.MacroObjective, ensBn1.Brain.MacroResourceTier)
	}
	if !ensBn1.Brain.FleetPerkLinkActive || math.Abs(ensBn1.ShieldBase-250.0) > 0.01 {
		t.Fatalf("expected Commander-led squad to receive Admiral +25%% shield fleet_perk (250), got %.2f", ensBn1.ShieldBase)
	}
	if math.Abs(ensBn1.Speed-2.30) > 0.01 {
		t.Fatalf("expected Bn1 piloted Ensign to receive Captain +15%% speed battalion perk (2.30), got %.2f", ensBn1.Speed)
	}
	// Drone MUST receive ZERO perks (neither Admiral fleet_perk nor Captain battalion perk)
	if math.Abs(droneBn1.ShieldBase-200.0) > 0.01 || math.Abs(droneBn1.Speed-2.0) > 0.01 || math.Abs(droneBn1.DamagePerShot-100.0) > 0.01 {
		t.Fatalf("expected Drone to be immune to ALL perks, got shield=%.2f speed=%.2f dmg=%.2f", droneBn1.ShieldBase, droneBn1.Speed, droneBn1.DamagePerShot)
	}

	// Squad 3 (Bn 1, Captain without Commander):
	if !ensCaptSq.Brain.MacroDegraded || ensCaptSq.Brain.MacroObjective != "combat_skirmish" {
		t.Fatalf("expected Captain-only squad macro to degrade to skirmish_nearest ('combat_skirmish'), got %q degraded=%v", ensCaptSq.Brain.MacroObjective, ensCaptSq.Brain.MacroDegraded)
	}
	if ensCaptSq.Brain.FormationShape != "line" || ensCaptSq.Brain.TargetPriority != "healers" || ensCaptSq.Brain.TacticalManeuver != "brawl_dive" {
		t.Fatalf("expected Captain fallback tactical layers (line/healers/brawl_dive), got %q/%q/%q",
			ensCaptSq.Brain.FormationShape, ensCaptSq.Brain.TargetPriority, ensCaptSq.Brain.TacticalManeuver)
	}
	// Non-preferred recipient STILL receives emitter's Captain battalion perk (+15% speed), forfeits own personal affinity (+20% dmg)
	if math.Abs(ensCaptSq.Speed-2.30) > 0.01 || math.Abs(ensCaptSq.DamagePerShot-100.0) > 0.01 {
		t.Fatalf("expected non-preferred Ensign to receive Captain aura (speed=2.30) but no personal affinity (dmg=100), got speed=%.2f dmg=%.2f",
			ensCaptSq.Speed, ensCaptSq.DamagePerShot)
	}
	if ensCaptSq.Brain.FleetPerkLinkActive || math.Abs(ensCaptSq.ShieldBase-200.0) > 0.01 {
		t.Fatalf("expected squad without Commander to NOT receive Admiral fleet_perk")
	}

	// Squad 4 (Bn 2, Commander-led): receives Admiral fleet_perk (+25% shield = 250), NOT Bn1 Captain's speed perk
	if math.Abs(ensBn2.ShieldBase-250.0) > 0.01 || math.Abs(ensBn2.Speed-2.0) > 0.01 {
		t.Fatalf("expected Bn2 squad to receive Admiral fleet_perk (250) and NOT Bn1 Captain perk (2.0), got shield=%.2f speed=%.2f",
			ensBn2.ShieldBase, ensBn2.Speed)
	}

	// Add Commander to Admiral's own squad -> Admiral's own squad NOW receives Admiral fleet_perk!
	admCdr := makeTestShip(10, "lancer_corvette", false, 703)
	admCdr.SquadID, admCdr.BattalionID = 1, 1
	HydrateFactionEchelons(append(all, admCdr), &cat)
	if !admWing.Brain.FleetPerkLinkActive || math.Abs(admWing.ShieldBase-250.0) > 0.01 {
		t.Fatalf("expected Admiral's own squad WITH Commander to receive fleet_perk (250), got shield=%.2f", admWing.ShieldBase)
	}
	if admWing.Brain.MacroObjective != "attack_enemy_base" {
		t.Fatalf("expected Admiral's own squad macro to stay Admiral's 'attack_enemy_base' even with Commander present, got %q", admWing.Brain.MacroObjective)
	}

	// Emitter-side PreferredUnitClass gate: move Admiral into non-preferred hull -> doctrines & CoC persist, fleet_perk turns OFF
	adm.UnitType = "assault_gunship"
	HydrateFactionEchelons(append(all, admCdr), &cat)
	if !adm.Brain.FullChainOfCommand {
		t.Fatalf("expected Chain of Command authority to persist on non-preferred hull")
	}
	if admWing.Brain.MacroObjective != "attack_enemy_base" {
		t.Fatalf("expected Admiral macro doctrine to persist on non-preferred hull")
	}
	if math.Abs(ensBn1.ShieldBase-200.0) > 0.01 {
		t.Fatalf("expected Admiral fleet_perk to disable when Admiral flies non-preferred hull, got shield=%.2f", ensBn1.ShieldBase)
	}
}

func TestEchelonCommand_RandomLieutenantFallbackAndBaseLoopPriority(t *testing.T) {
	cat := buildEchelonOverhaulCatalog()

	// 1. Persistent random Lieutenant XO fallback
	ltA := makeTestShip(1, "viper_interceptor", false, 704)
	ltB := makeTestShip(2, "viper_interceptor", false, 705)
	ens := makeTestShip(3, "assault_gunship", false, 706)
	sq := []*Unit{ltA, ltB, ens}
	HydrateSquadBrain(sq, &cat)

	chosenXO := ens.Brain.ActingXOPilotID
	if chosenXO != 704 && chosenXO != 705 {
		t.Fatalf("expected random living LT XO (704 or 705), got %d", chosenXO)
	}
	if !ens.Brain.MacroDegraded || ens.Brain.MacroObjective != "combat_skirmish" {
		t.Fatalf("expected LT-only squad macro degraded to skirmish_nearest, got %q", ens.Brain.MacroObjective)
	}
	// Re-hydrating while chosenXO is alive MUST persist the exact same ActingXOPilotID
	HydrateSquadBrain(sq, &cat)
	if ens.Brain.ActingXOPilotID != chosenXO {
		t.Fatalf("expected ActingXOPilotID %d to persist across re-hydration, got %d", chosenXO, ens.Brain.ActingXOPilotID)
	}
	// Kill chosen XO -> remaining LT MUST take over
	var deadXO, otherLT *Unit
	if chosenXO == 704 {
		deadXO, otherLT = ltA, ltB
	} else {
		deadXO, otherLT = ltB, ltA
	}
	deadXO.IsDestroyed = true
	HandlePilotDeathAndSuccession(deadXO, []*Unit{otherLT, ens}, &cat)
	if ens.Brain.ActingXOPilotID != otherLT.Brain.PilotID {
		t.Fatalf("expected surviving LT (%d) to take over as XO, got %d", otherLT.Brain.PilotID, ens.Brain.ActingXOPilotID)
	}

	// 2. Squad-Cohesive Base Loop 3-tier priority: Harvester > Repair > Skirmish
	harv := makeTestShip(10, "mining_barge", false, 0)
	harv.IsHarvester = true
	rep := makeTestShip(11, "aegis_repair", false, 0)
	rep.HealRatePerSec = 25
	CaptureChassisBase(rep)
	fighter := makeTestShip(12, "viper_interceptor", false, 706)

	// Priority 1: Harvester + Repair + Fighter -> harvester_loop
	HydrateSquadBrain([]*Unit{harv, rep, fighter}, &cat)
	if rep.Brain.SquadBaseLoopSlug != "harvester_loop" || fighter.Brain.SquadBaseLoopSlug != "harvester_loop" {
		t.Fatalf("expected Priority 1 harvester_loop for mixed Harvester+Repair squad, got rep=%q fighter=%q",
			rep.Brain.SquadBaseLoopSlug, fighter.Brain.SquadBaseLoopSlug)
	}
	// Priority 2: Repair + Fighter (no Harvester) -> repair_loop
	HydrateSquadBrain([]*Unit{rep, fighter}, &cat)
	if rep.Brain.SquadBaseLoopSlug != "repair_loop" || fighter.Brain.SquadBaseLoopSlug != "repair_loop" {
		t.Fatalf("expected Priority 2 repair_loop, got rep=%q fighter=%q", rep.Brain.SquadBaseLoopSlug, fighter.Brain.SquadBaseLoopSlug)
	}
	// Priority 3: All-combat -> skirmish_nearest
	HydrateSquadBrain([]*Unit{fighter}, &cat)
	if fighter.Brain.SquadBaseLoopSlug != "skirmish_nearest" {
		t.Fatalf("expected Priority 3 skirmish_nearest, got %q", fighter.Brain.SquadBaseLoopSlug)
	}
}

func TestFleetCommanderFlagshipMovesetZeroCoCAndCosmeticCascade(t *testing.T) {
	cat := buildEchelonOverhaulCatalog()

	// 1. Unified Fleet Commander Flagship hydration applies Flagship Moveset overrides
	//    (Thrust/Velocity + Weapons) with STRICTLY ZERO vitals/HP/shield mutations and zero perks.
	flagship := makeTestShip(1, "flagship", true, 707)
	flagship.IsBase = true
	flagship.UnifiedVitals = true
	flagship.HullBase = 1000
	flagship.ShieldBase = 500
	flagship.Speed = 2.0
	flagship.DamagePerShot = 100
	flagship.CanFire = true
	flagship.ProjType = "laser"
	CaptureChassisBase(flagship)

	HydrateFlagshipFleetCommander(flagship, &cat)
	if math.Abs(flagship.HullBase-1000.0) > 0.01 || math.Abs(flagship.ShieldBase-500.0) > 0.01 {
		t.Fatalf("expected Flagship vitals strictly unchanged (1000/500), got %.2f/%.2f",
			flagship.HullBase, flagship.ShieldBase)
	}
	if math.Abs(flagship.Speed-2.65) > 0.01 || math.Abs(flagship.DamagePerShot-145.0) > 0.01 || flagship.ProjType != "railgun" {
		t.Fatalf("expected Fleet Commander Flagship moveset overrides (2.65/145/railgun), got %.2f/%.2f/%s",
			flagship.Speed, flagship.DamagePerShot, flagship.ProjType)
	}
	if math.Abs(flagship.ExtendedStats.ShieldPenetrationFactor-0.35) > 0.001 || flagship.CompiledPayload.SalvoCount != 3 {
		t.Fatalf("expected ShieldPenetration=0.35 & SalvoCount=3, got %.3f / %d",
			flagship.ExtendedStats.ShieldPenetrationFactor, flagship.CompiledPayload.SalvoCount)
	}
	if flagship.CompiledPayload.DeliveryKind != models.DeliveryHitscanLance ||
		flagship.CompiledPayload.Kind != models.PayloadOverpenPierce ||
		flagship.CompiledPayload.PierceCount != 2 {
		t.Fatalf("expected compiled delivery=HitscanLance, payload=OverpenPierce, pierceCount=2, got delivery=%d payload=%d pierce=%d",
			flagship.CompiledPayload.DeliveryKind, flagship.CompiledPayload.Kind, flagship.CompiledPayload.PierceCount)
	}

	// 2. Fleet Commander on Flagship + Captain MUST NOT trigger FullChainOfCommand (only AI Admiral + Captain counts)
	capt := makeTestShip(2, "assault_gunship", false, 702)
	ctx := ComputeFactionEchelonContext([]*Unit{flagship, capt}, &cat)
	if ctx.FullChainOfCommand || ctx.LivingAdmiral != nil {
		t.Fatalf("expected Fleet Commander Flagship to have zero impact on AI LivingAdmiral / FullChainOfCommand")
	}

	// 3. 3-Tier Fleet Cosmetic Cascade (Fleet Commander override -> Individual Pilot -> AI Fleet Commander -> Default)
	db.SPACache.Mu.Lock()
	origCat := db.SPACache.PilotCatalog
	origKitsByID := db.SPACache.CosmeticKitsByID
	origKitsByWire := db.SPACache.CosmeticKitsByWireID

	db.SPACache.CosmeticKitsByID = map[int]models.SPACosmeticKit{
		901: {ID: 901, WireID: 11, IsActive: true},
		902: {ID: 902, WireID: 22, IsActive: true},
	}
	db.SPACache.CosmeticKitsByWireID = map[uint16]models.SPACosmeticKit{
		11: {ID: 901, WireID: 11, IsActive: true},
		22: {ID: 902, WireID: 22, IsActive: true},
	}
	cat.PilotsByID[706] = models.PilotProfile{
		PilotID: 706, Slug: "ens_kit", RankSlug: "ensign", CosmeticKitID: 902, CosmeticKitWireID: 22, IsEnabled: true,
	}
	cat.PilotsByID[708] = models.PilotProfile{
		PilotID: 708, Slug: "fc_nokit", RankSlug: "captain", IsFleetCommander: true, CosmeticKitID: 0, IsEnabled: true,
	}
	db.SPACache.PilotCatalog = cat
	db.SPACache.Mu.Unlock()

	defer func() {
		db.SPACache.Mu.Lock()
		db.SPACache.PilotCatalog = origCat
		db.SPACache.CosmeticKitsByID = origKitsByID
		db.SPACache.CosmeticKitsByWireID = origKitsByWire
		db.SPACache.Mu.Unlock()
	}()

	// Priority 1: Fleet Commander kit (11) overrides piloted ship (22) AND unpiloted drone (0)
	if got := db.ResolveFleetUnitCosmeticKitWireID(707, 706, 0); got != 11 {
		t.Fatalf("expected Fleet Commander override kit 11 for piloted ship, got %d", got)
	}
	if got := db.ResolveFleetUnitCosmeticKitWireID(707, 0, 0); got != 11 {
		t.Fatalf("expected Fleet Commander override kit 11 for drone, got %d", got)
	}
	// AI Fleet Commander kit (passed via aiCommanderID) also applies fleet-wide
	if got := db.ResolveFleetUnitCosmeticKitWireID(0, 0, 707); got != 11 {
		t.Fatalf("expected AI Fleet Commander kit 11 for AI drone, got %d", got)
	}
	// Priority 2: No Fleet Commander (or Fleet Commander with no kit) -> individual pilot kit (22)
	if got := db.ResolveFleetUnitCosmeticKitWireID(0, 706, 0); got != 22 {
		t.Fatalf("expected individual pilot fallback kit 22, got %d", got)
	}
	if got := db.ResolveFleetUnitCosmeticKitWireID(708, 706, 0); got != 22 {
		t.Fatalf("expected individual pilot fallback kit 22 when Fleet Commander has no kit, got %d", got)
	}
	// Priority 3: Drone with no Fleet Commander override -> default faction visuals (0)
	if got := db.ResolveFleetUnitCosmeticKitWireID(0, 0, 0); got != 0 {
		t.Fatalf("expected default faction visuals (0) for drone without Fleet Commander override, got %d", got)
	}
}

func TestAll19PilotSkillTriggersAndPreferredClassSkillGate(t *testing.T) {
	allTriggers := []string{
		// Group 1 (9)
		"on_cooldown", "on_spawn", "on_low_shield", "on_low_hull", "on_ally_low_hp",
		"on_enemy_in_range", "on_squad_engaged", "on_kill", "on_cargo_full",
		// Group 2 (10)
		"on_quadrant_shield_broken", "on_base_under_attack", "on_flagship_hull_critical",
		"on_docking_under_fire", "on_harvester_wiped", "on_cargo_delivered",
		"on_cargo_stolen", "on_cargo_dropped", "on_first_5w_deployed", "on_resource_milestone",
	}

	room := &ArenaRoom{
		tick:  100,
		units: make(map[string]*Unit),
		phase: SpacePiratesArena.MatchPhaseActive,
	}
	room.seats[0].Occupied = true
	room.seats[0].TelemetryTicks = SeatTelemetryTicks{
		BaseUnderAttackTick:   95,
		FlagshipHullCritTick:  95,
		DockingUnderFireTick:  95,
		HarvesterWipedTick:    95,
		CargoDeliveredTick:    95,
		CargoStolenTick:       95,
		CargoDroppedTick:      95,
		First5WDeployedTick:   95,
		ResourceMilestoneTick: 95,
	}

	u := makeTestShip(1, "mining_barge", false, 706)
	u.IsHarvester = true
	u.CargoCapacity = 100
	u.CargoHeld = 100
	u.ShieldBase = 100
	u.Shields = NewUniformVitals(20)
	u.HullBase = 100
	u.Hull = NewUniformVitals(20)
	u.IsFiring = true
	u.LastKillTick = 95
	u.LastQuadrantBreakTick = 95
	u.Brain.Hydrated = true
	u.Brain.PreferredClassMatched = true
	CaptureChassisBase(u)

	ally := makeTestShip(2, "viper_interceptor", false, 0)
	ally.SquadID = u.SquadID
	ally.HullBase = 100
	ally.Hull = NewUniformVitals(15)
	room.units[u.ID] = u
	room.units[ally.ID] = ally

	for _, trig := range allTriggers {
		sk := &ActivePilotSkill{
			SkillID:       1,
			TriggerType:   trig,
			ScopeType:     "self",
			ThresholdPct:  0.50,
			DurationTicks: 10,
			CooldownTicks: 60,
			ModCount:      1,
		}
		sk.Modifiers[0] = models.UnitStatModifier{VarKey: "speed", Op: models.ModOpPercent, Value: 0.25}
		if !room.shouldTriggerPilotSkillLocked(u, sk) {
			t.Fatalf("expected trigger %q to fire cleanly", trig)
		}
	}

	// Verify PreferredUnitClass gate blocks skill activation inside StepPilotSkills when PreferredClassMatched == false
	u.Skills.Count = 1
	u.Skills.Slots[0] = ActivePilotSkill{
		SkillID:       99,
		TriggerType:   "on_cooldown",
		ScopeType:     "self",
		DurationTicks: 10,
		CooldownTicks: 60,
		ModCount:      1,
	}
	u.Skills.Slots[0].Modifiers[0] = models.UnitStatModifier{VarKey: "speed", Op: models.ModOpPercent, Value: 0.50}
	u.Brain.PreferredClassMatched = false
	room.StepPilotSkills()
	if u.Skills.Slots[0].HasTriggered || math.Abs(u.Speed-2.0) > 0.01 {
		t.Fatalf("expected skill to be gated OFF when PreferredClassMatched=false (triggered=%v speed=%.2f)",
			u.Skills.Slots[0].HasTriggered, u.Speed)
	}

	// Flip PreferredClassMatched = true -> skill fires cleanly
	u.Brain.PreferredClassMatched = true
	room.StepPilotSkills()
	if !u.Skills.Slots[0].HasTriggered || math.Abs(u.Speed-3.0) > 0.01 {
		t.Fatalf("expected skill to fire when PreferredClassMatched=true (triggered=%v speed=%.2f)",
			u.Skills.Slots[0].HasTriggered, u.Speed)
	}
}

func TestGatekeepResourceNode_TierFilter(t *testing.T) {
	world := NewWorldState(2400, 2400, 0, nil)
	world.Env.Objects = []*envphysics.ActiveEnvObject{
		{
			ID: 1,
			Components: []*envphysics.EnvComponent{
				{ID: 1, ObjectID: 1, Pos: envphysics.Vec2{X: 1200, Y: 1200}, Radius: 60, IsNode: true, ResourceKey: "iron_ore"},
				{ID: 2, ObjectID: 1, Pos: envphysics.Vec2{X: 1500, Y: 900}, Radius: 60, IsNode: true, ResourceKey: "plasma_core"},
			},
		},
	}
	resources := map[string]models.SPAResource{
		"iron_ore":    {ResourceKey: "iron_ore", TierRank: 1},
		"plasma_core": {ResourceKey: "plasma_core", TierRank: 3},
	}

	u := makeTestShip(1, "assault_gunship", true, 703)
	u.Pos = Vec2{X: 1150, Y: 1150}
	// Tier 3 filter must select plasma_core (1500, 900) even though iron_ore (1200, 1200) is closer to center & unit
	pos, _, ok := findMapControlObjectiveWithTier(u, Vec2{X: 200, Y: 200}, world, resources, 3)
	if !ok || pos.X != 1500 || pos.Y != 900 {
		t.Fatalf("expected tier-3 gatekeep to pick plasma_core (1500,900), got (%v, ok=%v)", pos, ok)
	}
	// Tier 2 (none on map) must gracefully fall back to an existing node instead of returning false
	if _, _, ok := findMapControlObjectiveWithTier(u, Vec2{X: 200, Y: 200}, world, resources, 2); !ok {
		t.Fatalf("expected missing tier to gracefully fall back to available resource node")
	}
}

func TestMacroSovereignty_TargetingAndTacticalCannotContradictMacro(t *testing.T) {
	cat := buildEchelonOverhaulCatalog()

	// Add Macro, Targeting, and Tactical doctrines that would contradict each other if not gated
	cat.DoctrinesByID[601] = models.CatalogDoctrine{
		DoctrineID: 601, Slug: "macro_defend_ally_base", BrainLayer: "macro", MinRankOrder: 3,
		MacroObjective: "defend_ally_base", TargetPriority: "ally_base_defense", TacticalManeuver: "screen_intercept", IsEnabled: true,
	}
	cat.DoctrinesByID[602] = models.CatalogDoctrine{
		DoctrineID: 602, Slug: "targeting_enemy_base", BrainLayer: "targeting", MinRankOrder: 2,
		TargetPriority: "enemy_base", IsEnabled: true,
	}
	cat.DoctrinesByID[603] = models.CatalogDoctrine{
		DoctrineID: 603, Slug: "targeting_ally_base_defense", BrainLayer: "targeting", MinRankOrder: 2,
		TargetPriority: "ally_base_defense", IsEnabled: true,
	}
	cat.DoctrinesByID[604] = models.CatalogDoctrine{
		DoctrineID: 604, Slug: "tactical_screen_intercept", BrainLayer: "tactical", MinRankOrder: 2,
		TacticalManeuver: "screen_intercept", IsEnabled: true,
	}
	cat.DoctrinesByID[605] = models.CatalogDoctrine{
		DoctrineID: 605, Slug: "targeting_lowest_hp", BrainLayer: "targeting", MinRankOrder: 2,
		TargetPriority: "lowest_hp", IsEnabled: true,
	}

	// Admiral has attack_enemy_base (502); Commander in Admiral's squad has contradictory ally_base_defense (603) + screen_intercept (604)
	cat.PilotsByID[801] = models.PilotProfile{
		PilotID: 801, Slug: "cdr_contradict_adm", RankSlug: "commander", PreferredUnitClass: "assault_gunship",
		DoctrineIDs: []int{601, 603, 604}, IsEnabled: true,
	}
	// Captain has contradictory enemy_base (602) + screen_intercept (604)
	cat.PilotsByID[802] = models.PilotProfile{
		PilotID: 802, Slug: "capt_contradict", RankSlug: "captain", PreferredUnitClass: "assault_gunship",
		DoctrineIDs: []int{602, 604}, IsEnabled: true,
	}
	// Commander with defend_ally_base (601) + compatible lowest_hp (605) + compatible screen_intercept (604)
	cat.PilotsByID[803] = models.PilotProfile{
		PilotID: 803, Slug: "cdr_defend_valid", RankSlug: "commander", PreferredUnitClass: "assault_gunship",
		DoctrineIDs: []int{601, 605, 604}, IsEnabled: true,
	}

	// 1. Admiral attack_enemy_base MUST override squad Commander's ally_base_defense & screen_intercept
	adm := makeTestShip(1, "battalion_command_ship", true, 701) // Macro 502 = attack_enemy_base
	cdrInAdmSq := makeTestShip(2, "assault_gunship", false, 801)
	ens := makeTestShip(3, "viper_interceptor", false, 706)
	adm.SquadID, cdrInAdmSq.SquadID, ens.SquadID = 1, 1, 1
	HydrateSquadBrain([]*Unit{adm, cdrInAdmSq, ens}, &cat)

	if ens.Brain.MacroObjective != "attack_enemy_base" || ens.Brain.MacroDegraded {
		t.Fatalf("expected active Admiral macro attack_enemy_base, got %q (degraded=%v)", ens.Brain.MacroObjective, ens.Brain.MacroDegraded)
	}
	if ens.Brain.TargetPriority != "enemy_base" || !ens.Brain.TargetingDegraded {
		t.Fatalf("expected contradictory ally_base_defense to clamp to enemy_base under attack_enemy_base, got %q (degraded=%v)",
			ens.Brain.TargetPriority, ens.Brain.TargetingDegraded)
	}
	if ens.Brain.TacticalManeuver != "hold_engage" || !ens.Brain.TacticalDegraded {
		t.Fatalf("expected contradictory screen_intercept to clamp to hold_engage under attack_enemy_base, got %q (degraded=%v)",
			ens.Brain.TacticalManeuver, ens.Brain.TacticalDegraded)
	}
	if isBrainHomeDefense(ens) {
		t.Fatalf("expected attack_enemy_base squad never to classify as home defense")
	}

	// 2. Commander defend_ally_base + compatible lowest_hp + compatible screen_intercept MUST be preserved
	cdrDef := makeTestShip(4, "assault_gunship", true, 803)
	ensDef := makeTestShip(5, "viper_interceptor", false, 706)
	cdrDef.SquadID, ensDef.SquadID = 2, 2
	HydrateSquadBrain([]*Unit{cdrDef, ensDef}, &cat)

	if ensDef.Brain.TargetPriority != "lowest_hp" || ensDef.Brain.TargetingDegraded {
		t.Fatalf("expected compatible lowest_hp to stay active under defend_ally_base, got %q (degraded=%v)",
			ensDef.Brain.TargetPriority, ensDef.Brain.TargetingDegraded)
	}
	if ensDef.Brain.TacticalManeuver != "screen_intercept" || ensDef.Brain.TacticalDegraded {
		t.Fatalf("expected compatible screen_intercept to stay active under defend_ally_base, got %q (degraded=%v)",
			ensDef.Brain.TacticalManeuver, ensDef.Brain.TacticalDegraded)
	}

	// 3. Uncommanded Captain-only squad (MacroDegraded=true) keeps Captain's targeting (enemy_base)
	//    while screen_intercept is STILL safely suppressed at combat time when escortVIP == nil
	captOnly := makeTestShip(6, "assault_gunship", true, 802)
	ensCapt := makeTestShip(7, "viper_interceptor", false, 706)
	captOnly.SquadID, ensCapt.SquadID = 3, 3
	HydrateSquadBrain([]*Unit{captOnly, ensCapt}, &cat)

	if !ensCapt.Brain.MacroDegraded {
		t.Fatalf("expected Captain-only squad to have MacroDegraded=true")
	}
	if ensCapt.Brain.TargetPriority != "enemy_base" || ensCapt.Brain.TargetingDegraded {
		t.Fatalf("expected uncommanded Captain targeting enemy_base to stay active, got %q (degraded=%v)",
			ensCapt.Brain.TargetPriority, ensCapt.Brain.TargetingDegraded)
	}
	if isBrainHomeDefense(ensCapt) || isBrainFlagshipEscort(ensCapt) {
		t.Fatalf("expected enemy_base Captain squad not to classify as home defense or flagship escort")
	}
}
