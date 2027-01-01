package spacePiratesArena

import (
	"math"
	"testing"

	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

func newBatch1BTestRoom() *ArenaRoom {
	world := &WorldState{
		ArenaWidth:  3200,
		ArenaHeight: 1800,
	}
	r := &ArenaRoom{
		world:          world,
		units:          make(map[string]*Unit),
		phase:          SpacePiratesArena.MatchPhaseActive,
		tick:           600,
		matchStartTick: 0,
		skirmishMode:   SpacePiratesArena.SkirmishModeBaseDefense,
		config: models.SPAConfigSnapshot{
			Ruleset: models.SPARuleset{
				MaxActiveUnitsPerSeat:   24,
				SquadCostMultiplier:     1.0,
				EnableCapitalVictory:    true,
				BasePointDefenseEnabled: true,
				BaseSafeZoneRadius:      360,
				Tuning:                  models.DefaultSPATuningConfig(),
			},
			Units: map[string]models.SPAUnitConfig{
				"assault": {
					UnitClass:    "assault",
					IsEnabled:    true,
					ResourceCost: 100,
					Speed:        3.0,
					TurnRate:     0.1,
					ShieldBase:   100,
					HullBase:     100,
					CanFire:      true,
					ProjType:     "laser",
				},
				"nanite_medic": {
					UnitClass:      "nanite_medic",
					IsEnabled:      true,
					ResourceCost:   120,
					Speed:          3.0,
					TurnRate:       0.1,
					ShieldBase:     80,
					HullBase:       80,
					HealRatePerSec: 0,
					CanFire:        true,
					ProjType:       "nanite_pod",
					CompiledPayload: models.CompiledPayloadSpec{
						TargetTeam: models.TargetAllied,
					},
				},
			},
		},
	}
	for i := 0; i < MaxSeats; i++ {
		r.seats[i].SeatIndex = int8(i)
		r.seats[i].Occupied = true
		r.seats[i].Kind = SpacePiratesArena.SeatKindAI
		r.seats[i].ResourceMax = 1000
		r.seats[i].ResourceCurrent = 300
		r.seats[i].SpawnPos = Vec2{X: 400 + float64(i)*600, Y: 400}
		r.seats[i].HasSpawnPos = true
		r.seats[i].BaseAlive = true
		r.seats[i].FlagshipAlive = true
	}
	return r
}

func TestTeamModeAlliedAwareness(t *testing.T) {
	// 1. isSquadValidForAIDeploy("base:enemy") ignores allied stationary bases and detects hostile ones.
	r := newBatch1BTestRoom()
	r.seats[0].TeamID = 1
	r.seats[1].TeamID = 1
	r.seats[2].TeamID = 2
	r.seats[3].TeamID = 2

	allyBase := &Unit{
		ID:        "base-1",
		UnitType:  "command_base",
		SeatIndex: 1,
		IsBase:    true,
		Pos:       Vec2{X: 1000, Y: 400},
	}
	r.units[allyBase.ID] = allyBase
	r.seats[1].BaseUnitID = allyBase.ID

	enemyRef := "enemy"
	siegeSquad := models.SPASquadComp{
		ID:                1,
		Units:             []string{"assault"},
		Doctrine:          "base",
		DoctrineTargetRef: &enemyRef,
	}
	if r.isSquadValidForAIDeploy(0, siegeSquad) {
		t.Fatalf("expected base:enemy squad to be invalid when only allied seat 1 has a stationary base")
	}

	enemyBase := &Unit{
		ID:        "base-2",
		UnitType:  "command_base",
		SeatIndex: 2,
		IsBase:    true,
		Pos:       Vec2{X: 2400, Y: 400},
	}
	r.units[enemyBase.ID] = enemyBase
	r.seats[2].BaseUnitID = enemyBase.ID

	if !r.isSquadValidForAIDeploy(0, siegeSquad) {
		t.Fatalf("expected base:enemy squad to be valid once hostile seat 2 has a stationary base")
	}

	// 2. rivalNearVictory ignores allied seat approaching capital victory and triggers for hostile seat.
	ownBase := &Unit{
		ID:            "base-0",
		UnitType:      "command_base",
		SeatIndex:     0,
		IsBase:        true,
		UnifiedVitals: true,
		ShieldBase:    500,
		HullBase:      500,
		UnifiedShield: 500,
		UnifiedHull:   500,
		Pos:           Vec2{X: 400, Y: 400},
	}
	r.units[ownBase.ID] = ownBase
	r.seats[0].BaseUnitID = ownBase.ID
	r.seats[0].Loadout.Squads = []models.SPASquadComp{
		{ID: 1, Units: []string{"assault"}, Doctrine: "nearest_threat"},
	}
	r.seats[0].ResourceCurrent = 200
	r.seats[1].ResourceCurrent = 950 // teammate at 95%
	r.seats[2].ResourceCurrent = 100 // enemy at 10%
	r.seats[3].ResourceCurrent = 100

	profile := models.DefaultAIDeployProfile()
	profile.MinHarvesters = 0
	profile.MaxHarvesters = 0
	profile.OpeningWindowSec = 0
	profile.EmergencyReserveDollars = 500 // blocks normal combat spend when ResourceCurrent=200
	profile.LeaderSuppressionPct = 80
	profile.RaidSquadID = 1

	r.decideAIDeploy(0, profile)
	if r.seats[0].TotalSquadsDeployed != 0 {
		t.Fatalf("expected no leader-suppression deploy for allied seat 1 at 95%% capital, got %d deploys", r.seats[0].TotalSquadsDeployed)
	}

	// Now push hostile seat 2 to 95% — seat 0 should dip into reserve and deploy RaidSquadID.
	r.seats[2].ResourceCurrent = 950
	r.decideAIDeploy(0, profile)
	if r.seats[0].TotalSquadsDeployed != 1 {
		t.Fatalf("expected leader-suppression deploy against hostile seat 2 at 95%% capital, got %d deploys", r.seats[0].TotalSquadsDeployed)
	}

	// 3. harvesterNavCache.ensureSeat treats allied units and allied tactical fields as non-hostile.
	allyShip := &Unit{
		ID:          "ally-combat",
		SeatIndex:   1,
		Pos:         Vec2{X: 600, Y: 600},
		WeightClass: 3,
	}
	enemyShip := &Unit{
		ID:          "enemy-combat",
		SeatIndex:   2,
		Pos:         Vec2{X: 2000, Y: 600},
		WeightClass: 3,
	}
	var unitsBySeat [MaxSeats][]*Unit
	unitsBySeat[1] = []*Unit{allyShip}
	unitsBySeat[2] = []*Unit{enemyShip}

	r.world.Fields = []*TacticalField{
		{ID: 1, SeatIndex: 1, Kind: SpacePiratesArena.FieldKindCryo, Pos: Vec2{X: 600, Y: 1200}, Radius: 120},
		{ID: 2, SeatIndex: 2, Kind: SpacePiratesArena.FieldKindCryo, Pos: Vec2{X: 2000, Y: 1200}, Radius: 120},
	}

	nav := &harvesterNavCache{
		world:       r.world,
		unitsBySeat: &unitsBySeat,
		seats:       &r.seats,
	}
	nav.ensureSeat(0)

	cellIdx := func(x, y float64) int {
		c, row := nav.worldToCell(x, y)
		return row*nav.cols + c
	}

	allyShipCell := cellIdx(allyShip.Pos.X, allyShip.Pos.Y)
	if nav.seatThreat[0][allyShipCell] != 0 {
		t.Fatalf("expected zero threat at allied ship cell, got %v", nav.seatThreat[0][allyShipCell])
	}
	if nav.seatCong[0][allyShipCell] <= 0 {
		t.Fatalf("expected positive friendly congestion at allied ship cell, got %v", nav.seatCong[0][allyShipCell])
	}

	enemyShipCell := cellIdx(enemyShip.Pos.X, enemyShip.Pos.Y)
	if nav.seatThreat[0][enemyShipCell] <= 0 {
		t.Fatalf("expected positive threat at enemy ship cell, got %v", nav.seatThreat[0][enemyShipCell])
	}

	allyFieldCell := cellIdx(600, 1200)
	if nav.seatThreat[0][allyFieldCell] != 0 {
		t.Fatalf("expected zero threat at allied cryo field cell, got %v", nav.seatThreat[0][allyFieldCell])
	}

	enemyFieldCell := cellIdx(2000, 1200)
	if nav.seatThreat[0][enemyFieldCell] <= 0 {
		t.Fatalf("expected positive threat at enemy cryo field cell, got %v", nav.seatThreat[0][enemyFieldCell])
	}
}

func TestFlagshipFourQuadrantVitalsAndStealthAcquisition(t *testing.T) {
	r := newBatch1BTestRoom()
	r.seats[0].TeamID = 0
	r.seats[1].TeamID = 0

	// 4-quadrant Flagship: UnifiedVitals=false, UnifiedShield=0, UnifiedHull=0, full quadrants.
	flag := &Unit{
		ID:            "flag-0",
		UnitType:      "flagship",
		SeatIndex:     0,
		IsBase:        true,
		UnifiedVitals: false,
		Speed:         3.5,
		TurnRate:      0.1,
		CanFire:       true,
		ProjectileRange: 500,
		ShieldBase:    100,
		HullBase:      100,
		Shields:       NewUniformVitals(100),
		Hull:          NewUniformVitals(100),
		UnifiedShield: 0,
		UnifiedHull:   0,
		Pos:           Vec2{X: 500, Y: 500},
		ExtendedStats: models.SPAUnitExtendedStats{
			SensorRange:          400,
			SensorResolutionTier: 1,
		},
	}
	r.units[flag.ID] = flag
	r.seats[0].BaseUnitID = flag.ID
	r.seats[0].FlagshipUnitID = flag.ID
	r.seats[0].FlagshipNavMode = SpacePiratesArena.FlagshipNavModeHold

	navCfg := models.DefaultAIFlagshipNavConfig()
	navCfg.EvadeShieldPct = 20
	navCfg.EvadeHullPct = 25
	navCfg.DefaultStance = "hold"
	r.seats[0].AIFlagshipNavConfig = &navCfg

	// Healthy 4-quadrant Flagship must NOT falsely trigger EVADE despite UnifiedShield/Hull == 0.
	r.stepAIFlagshipNavLocked(0, &r.seats[0])
	if r.seats[0].FlagshipNavMode == SpacePiratesArena.FlagshipNavModeEvade {
		t.Fatalf("healthy 4-quadrant flagship falsely triggered EVADE")
	}
	if ratio := unitVitalsRatio(flag); math.Abs(ratio-1.0) > 1e-6 {
		t.Fatalf("expected healthy 4-quadrant unitVitalsRatio=1.0, got %v", ratio)
	}

	// Damage one hull quadrant to 20% -> minHullRatio=0.20 <= EvadeHullPct(25) -> triggers EVADE.
	flag.Hull.Front = 20
	flag.LastDamagedTick = r.tick
	r.stepAIFlagshipNavLocked(0, &r.seats[0])
	if r.seats[0].FlagshipNavMode != SpacePiratesArena.FlagshipNavModeEvade {
		t.Fatalf("expected critically damaged 4-quadrant flagship to enter EVADE, got %v", r.seats[0].FlagshipNavMode)
	}

	// 4-quadrant vitals ratio in decideAIDeploy drops below BaseDefenseTriggerPct (60%).
	flag.Shields = NewUniformVitals(30)
	flag.Hull = NewUniformVitals(50)
	if pct := unitVitalsRatio(flag) * 100.0; math.Abs(pct-40.0) > 1e-6 {
		t.Fatalf("expected 4-quadrant vitals pct=40.0, got %v", pct)
	}

	// Stealth acquisition in stepBaseAI and stepFlagshipAI:
	// SensorRange=400, Tier=1, RCS=1.0 -> stealthDetectionRange = 400 * 0.5 * 1.0 * 1.0 = 200px.
	base := &Unit{
		ID:              "base-0",
		UnitType:        "command_base",
		SeatIndex:       0,
		IsBase:          true,
		CanFire:         true,
		TurnRate:        1.0,
		ProjectileRange: 500,
		Pos:             Vec2{X: 500, Y: 500},
		ExtendedStats: models.SPAUnitExtendedStats{
			SensorRange:          400,
			SensorResolutionTier: 1,
		},
	}
	stealthedEnemy := &Unit{
		ID:          "stealth-1",
		UnitType:    "recon",
		SeatIndex:   1,
		IsStealthed: true,
		Pos:         Vec2{X: 850, Y: 500}, // 350px away (> 200px detect range, < 500px fire range)
		ExtendedStats: models.SPAUnitExtendedStats{
			RadarCrossSection: 1.0,
		},
	}
	var unitsBySeat [MaxSeats][]*Unit
	unitsBySeat[0] = []*Unit{base}
	unitsBySeat[1] = []*Unit{stealthedEnemy}

	stepBaseAI(base, &unitsBySeat, &r.seats, r.world, r.config.Ruleset, r.tick)
	if base.AIState != "HOLD" {
		t.Fatalf("expected base to NOT acquire stealthed enemy at 350px (> 200px detect range), got AIState=%q", base.AIState)
	}

	// Move stealthed enemy inside stealthDetectionRange (150px <= 200px).
	stealthedEnemy.Pos = Vec2{X: 650, Y: 500}
	stepBaseAI(base, &unitsBySeat, &r.seats, r.world, r.config.Ruleset, r.tick)
	if base.AIState != "DEFEND" {
		t.Fatalf("expected base to acquire stealthed enemy within stealthDetectionRange (150px), got AIState=%q", base.AIState)
	}

	// Verify stepFlagshipAI honors canAcquireStealthed similarly.
	flag.Angle = 0
	flag.Pos = Vec2{X: 500, Y: 500}
	unitsBySeat[0] = []*Unit{flag}

	stealthedEnemy.Pos = Vec2{X: 850, Y: 500} // outside 200px detect range
	stepFlagshipAI(flag, SpacePiratesArena.FlagshipNavModeHold, flag.Pos, &unitsBySeat, &r.seats, r.world, r.config.Ruleset, r.config.Ruleset.Tuning, r.tick)
	if flag.IsFiring {
		t.Fatalf("expected flagship AI to NOT fire on stealthed enemy beyond stealthDetectionRange")
	}

	stealthedEnemy.Pos = Vec2{X: 650, Y: 500} // inside 200px detect range
	stepFlagshipAI(flag, SpacePiratesArena.FlagshipNavModeHold, flag.Pos, &unitsBySeat, &r.seats, r.world, r.config.Ruleset, r.config.Ruleset.Tuning, r.tick)
	if !flag.IsFiring {
		t.Fatalf("expected flagship AI to acquire and fire on stealthed enemy inside stealthDetectionRange")
	}
}

func TestFlagshipStationarySnareParity(t *testing.T) {
	r := newBatch1BTestRoom()
	tuning := models.DefaultSPATuningConfig()

	makeFlagship := func(chassisStationary, liveStationary bool) *Unit {
		u := &Unit{
			ID:        "flag-snare",
			UnitType:  "flagship",
			SeatIndex: 0,
			IsBase:    true,
			Speed:     4.0,
			TurnRate:  0.15,
			CanFire:   true,
			Pos:       Vec2{X: 600, Y: 600},
			ExtendedStats: models.SPAUnitExtendedStats{
				IsStationaryAfterDeployment: chassisStationary,
			},
		}
		CaptureChassisBase(u)
		u.ExtendedStats.IsStationaryAfterDeployment = liveStationary
		return u
	}

	enemy := &Unit{
		ID:        "enemy-flag",
		UnitType:  "flagship",
		SeatIndex: 1,
		IsBase:    true,
		Pos:       Vec2{X: 1800, Y: 600},
	}
	var unitsBySeat [MaxSeats][]*Unit
	unitsBySeat[1] = []*Unit{enemy}

	// Case 1: Live snare (ChassisBase=false, live=true) immobilizes BOTH manual and AI flagships.
	snaredManual := makeFlagship(false, true)
	seat := &r.seats[0]
	seat.ManualMoveForward = 1.0
	seat.ManualLastInputTick = r.tick
	stepFlagshipManual(snaredManual, seat, r.world, tuning, r.tick)
	if math.Hypot(snaredManual.Vel.X, snaredManual.Vel.Y) != 0 {
		t.Fatalf("expected live-snared manual flagship to be immobilized, got vel=%+v", snaredManual.Vel)
	}

	snaredAI := makeFlagship(false, true)
	unitsBySeat[0] = []*Unit{snaredAI}
	stepFlagshipAI(snaredAI, SpacePiratesArena.FlagshipNavModeAdvance, snaredAI.Pos, &unitsBySeat, &r.seats, r.world, r.config.Ruleset, tuning, r.tick)
	if math.Hypot(snaredAI.Vel.X, snaredAI.Vel.Y) != 0 {
		t.Fatalf("expected live-snared AI flagship to be immobilized, got vel=%+v", snaredAI.Vel)
	}

	// Case 2: Legacy ChassisBase stationary flag (ChassisBase=true, live=true) on mobile flagship still allows movement for BOTH manual and AI.
	legacyManual := makeFlagship(true, true)
	stepFlagshipManual(legacyManual, seat, r.world, tuning, r.tick)
	if math.Hypot(legacyManual.Vel.X, legacyManual.Vel.Y) <= 0 {
		t.Fatalf("expected legacy-chassis mobile manual flagship to move, got vel=%+v", legacyManual.Vel)
	}

	legacyAI := makeFlagship(true, true)
	unitsBySeat[0] = []*Unit{legacyAI}
	stepFlagshipAI(legacyAI, SpacePiratesArena.FlagshipNavModeAdvance, legacyAI.Pos, &unitsBySeat, &r.seats, r.world, r.config.Ruleset, tuning, r.tick)
	if math.Hypot(legacyAI.Vel.X, legacyAI.Vel.Y) <= 0 {
		t.Fatalf("expected legacy-chassis mobile AI flagship to move, got vel=%+v", legacyAI.Vel)
	}
}

func TestSquadIsPureRepairDetectsAlliedWeaponHealer(t *testing.T) {
	r := newBatch1BTestRoom()

	pureWeaponMedicSquad := models.SPASquadComp{
		ID:    1,
		Units: []string{"nanite_medic"},
	}
	if !r.squadIsPureRepair(pureWeaponMedicSquad) {
		t.Fatalf("expected squadIsPureRepair to detect weapon-based allied support ship (HealRatePerSec=0, CanFire=true, TargetTeam=TargetAllied)")
	}

	mixedSquad := models.SPASquadComp{
		ID:    2,
		Units: []string{"nanite_medic", "assault"},
	}
	if r.squadIsPureRepair(mixedSquad) {
		t.Fatalf("expected mixed squad with combat ship to NOT be pure repair")
	}

	// Verify usesWeaponHeal in stepRepairUnitAIWithCtx engages a damaged ally using TargetAllied weapon.
	medic := &Unit{
		ID:              "medic-1",
		UnitType:        "nanite_medic",
		SeatIndex:       0,
		SquadID:         1,
		Speed:           3.0,
		TurnRate:        1.0,
		CanFire:         true,
		HealRatePerSec:  0,
		ProjectileRange: 300,
		RepairSupplyMax: -1,
		Pos:             Vec2{X: 500, Y: 500},
		CompiledPayload: models.CompiledPayloadSpec{
			TargetTeam: models.TargetAllied,
		},
	}
	woundedAlly := &Unit{
		ID:        "ally-1",
		UnitType:  "assault",
		SeatIndex: 0,
		SquadID:   2,
		HullBase:  100,
		Hull:      QuadrantVitals{Front: 40, Rear: 100, Port: 100, Starboard: 100},
		Pos:       Vec2{X: 650, Y: 500},
	}
	units := map[string]*Unit{
		medic.ID:       medic,
		woundedAlly.ID: woundedAlly,
	}
	var unitsBySeat [MaxSeats][]*Unit
	unitsBySeat[0] = []*Unit{medic, woundedAlly}

	stepRepairUnitAIWithCtx(medic, nil, Vec2{X: 400, Y: 400}, nil, units, &unitsBySeat, r.world, r.config.Ruleset, r.config.Ruleset.Tuning, &combatFieldContext{seats: &r.seats})
	if medic.RepairTargetID != woundedAlly.ID {
		t.Fatalf("expected allied-weapon medic to acquire wounded ally %q, got %q (AIState=%q)", woundedAlly.ID, medic.RepairTargetID, medic.AIState)
	}
	if !medic.IsFiring {
		t.Fatalf("expected allied-weapon medic in range to fire healing weapon at wounded ally")
	}

	// Verify applyPassiveModifiersToUnit recompiles CompiledPayload when a perk overrides projType.
	shooter := &Unit{
		ID:            "shooter-1",
		UnitType:      "assault",
		SeatIndex:     0,
		CanFire:       true,
		ProjType:      "laser",
		DamagePerShot: 20,
		HullBase:      100,
		ShieldBase:    100,
		Hull:          NewUniformVitals(100),
		Shields:       NewUniformVitals(100),
		CompiledPayload: models.CompilePayloadSpec(models.SPAUnitConfig{
			ProjType:      "laser",
			CanFire:       true,
			DamagePerShot: 20,
		}),
	}
	CaptureChassisBase(shooter)
	applyPassiveModifiersToUnit(shooter, []models.UnitStatModifier{
		{VarKey: "projType", Op: models.ModOpEnum, StringValue: "nanite_pod"},
	}, true)
	if shooter.ProjType != "nanite_pod" || shooter.CompiledPayload.TargetTeam != models.TargetAllied {
		t.Fatalf("expected projType perk to recompile CompiledPayload for nanite_pod (TargetAllied), got projType=%q targetTeam=%v", shooter.ProjType, shooter.CompiledPayload.TargetTeam)
	}
	// Re-applying with no perks restores original chassis CompiledPayload.
	applyPassiveModifiersToUnit(shooter, nil, false)
	if shooter.ProjType != "laser" || shooter.CompiledPayload.TargetTeam != models.TargetHostile {
		t.Fatalf("expected removing projType perk to restore original CompiledPayload, got projType=%q targetTeam=%v", shooter.ProjType, shooter.CompiledPayload.TargetTeam)
	}
}
