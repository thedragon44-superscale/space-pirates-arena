package spacePiratesArena

import (
	"math"
	"testing"
	"time"

	flatbuffers "github.com/google/flatbuffers/go"
	"space-pirates-arena-server/internal/game/envphysics"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

func testConfig() models.SPAConfigSnapshot {
	units := map[string]models.SPAUnitConfig{
		"corner_base": {
			UnitClass: "corner_base", WeightClass: 10, IsBase: true, UnifiedVitals: true, IsCommandShip: true,
			AIBehavior: "base_point_defense", ProjType: "laser", CanFire: true,
			ShieldBase: 12000, HullBase: 18000, TurnRate: 0.06,
			DamagePerShot: 36, MaxCooldown: 18, ProjectileSpeed: 22, ProjectileRange: 360, OptimalRange: 340, IsEnabled: true,
		},
		"viper_interceptor": {
			UnitClass: "viper_interceptor", WeightClass: 1, ResourceCost: 50,
			AIBehavior: "skirmish_seek", ProjType: "laser", CanFire: true,
			ShieldBase: 70, HullBase: 65, Speed: 3.85, TurnRate: 0.14,
			DamagePerShot: 15, MaxCooldown: 10, ProjectileSpeed: 22, ProjectileRange: 360, OptimalRange: 230, IsEnabled: true,
		},
		"mining_barge": {
			UnitClass: "mining_barge", WeightClass: 2, ResourceCost: 85, IsHarvester: true,
			CargoCapacity: 220, HarvestRatePerSec: 32,
			AIBehavior: "harvester_gather_return", ProjType: "laser",
			ShieldBase: 165, HullBase: 200, Speed: 2.15, TurnRate: 0.085, MaxCooldown: 60, IsEnabled: true,
		},
		"torpedo_bomber": {
			UnitClass: "torpedo_bomber", WeightClass: 5, ResourceCost: 255,
			AIBehavior: "assault_base", ProjType: "torpedo", CanFire: true,
			ShieldBase: 360, HullBase: 420, Speed: 1.75, TurnRate: 0.06,
			DamagePerShot: 165, MaxCooldown: 52, ProjectileSpeed: 13.5, ProjectileRange: 560, OptimalRange: 430, IsEnabled: true,
		},
	}
	loadout := models.SPAAIPreset{
		PresetKey: "starter_balanced", DisplayName: "Test Starter", IsStarterDefault: true, IsEnabled: true,
		IndividualUnits: []string{"mining_barge", "viper_interceptor", "torpedo_bomber"},
		Squads: []models.SPASquadComp{
			{ID: 1, Name: "Vipers", Formation: "wedge", Doctrine: "raid_harvesters", Units: []string{"viper_interceptor", "viper_interceptor", "viper_interceptor"}},
		},
	}
	return models.SPAConfigSnapshot{
		Ruleset: models.SPARuleset{
			ArenaWidth: 2400, ArenaHeight: 2400, TargetClusterCount: 1,
			StartingResource: 1000, MaxResourceMeter: 5000, MaxActiveUnitsPerSeat: 40,
			CargoDropTTLSec: 45, BaseOffloadRadius: 135,
			SquadCostMultiplier: 1, BattalionCostMultiplier: 1,
			DeployCooldownTicks: 0, CountdownSec: 0,
			BaseShieldRegenPerSec: 65, BaseRegenDelaySec: 6,
			EnableCapitalVictory: true, EnableBaseDestructionVictory: true, EnableBankruptcyElimination: true,
			CargoDropPct: 1.0, MinPlayersToStart: 2, BasePointDefenseEnabled: true,
			AllowInstantRematch: true, RematchCountdownSec: 0, RematchMapMode: "same",
			Tuning: models.DefaultSPATuningConfig(),
		},
		Units:     units,
		Resources: map[string]models.SPAResource{},
		AIPresets: []models.SPAAIPreset{loadout},
	}
}

// newStartedRoom builds a 2-seat PvE room (seat 0 = human slot filled manually, seat 3 = AI) and starts it.
func newStartedRoom(t *testing.T) *ArenaRoom {
	t.Helper()
	r := NewArenaRoom("test-room", "pve", testConfig())
	r.mu.Lock()
	defer r.mu.Unlock()
	s := &r.seats[0]
	s.Occupied = true
	s.Kind = SpacePiratesArena.SeatKindHuman
	s.PlayerID = 1
	s.Username = "tester"
	r.applyLoadoutLocked(0, 0, models.SPAPlayerLoadout{
		IndividualUnits: []string{"mining_barge", "viper_interceptor", "torpedo_bomber"},
		Squads:          testConfig().AIPresets[0].Squads,
	})
	r.configureAISeatLocked(3, SpacePiratesArena.AIDifficultyTactician, "", 0)
	r.hostSeat = 0
	r.startMatchLocked()
	if r.phase != SpacePiratesArena.MatchPhaseActive {
		t.Fatalf("expected Active phase after start with 0s countdown, got %v", r.phase)
	}
	return r
}

func TestStartingResourcesAndUnifiedBase(t *testing.T) {
	r := newStartedRoom(t)
	for _, idx := range []int{0, 3} {
		s := r.seats[idx]
		if s.ResourceCurrent != 1000 || s.ResourceMax != 5000 {
			t.Fatalf("seat %d: expected 1000/5000, got %d/%d", idx, s.ResourceCurrent, s.ResourceMax)
		}
		base := r.units[s.BaseUnitID]
		if base == nil || !base.IsBase || !base.UnifiedVitals {
			t.Fatalf("seat %d: expected unified-vitals Corner Base", idx)
		}
		if base.UnifiedShield != 0 || base.UnifiedHull != 1000 {
			t.Fatalf("seat %d: unexpected base resource-health vitals %.0f/%.0f", idx, base.UnifiedShield, base.UnifiedHull)
		}
	}
	if r.seats[1].Kind != SpacePiratesArena.SeatKindClosed {
		t.Fatalf("unused seat 1 should be Closed")
	}
}

func TestDeployCostDeductionAndShipCap(t *testing.T) {
	r := newStartedRoom(t)
	r.mu.Lock()
	defer r.mu.Unlock()

	if !r.deployIndividualUnitLocked(0, "viper_interceptor") {
		t.Fatal("expected viper deploy to succeed")
	}
	if got := r.seats[0].ResourceCurrent; got != 950 {
		t.Fatalf("expected 950 after 50-cost viper, got %d", got)
	}
	if !r.deploySquadLocked(0, 1) {
		t.Fatal("expected squad deploy to succeed")
	}
	if got := r.seats[0].ResourceCurrent; got != 800 {
		t.Fatalf("expected 800 after 150-cost squad, got %d", got)
	}
	if r.deployIndividualUnitLocked(0, "corner_base") {
		t.Fatal("corner_base must never be deployable")
	}

	// Fill to the 40-ship cap with plenty of resource
	r.seats[0].ResourceCurrent = 4900
	for i := 0; i < 60; i++ {
		r.deployIndividualUnitLocked(0, "viper_interceptor")
	}
	ships, _ := r.countSeatUnits(0)
	if ships != 40 {
		t.Fatalf("expected ship cap of 40, got %d", ships)
	}

	// Insufficient resource rejects deploy
	r2 := newStartedRoom(t)
	r2.mu.Lock()
	r2.seats[0].ResourceCurrent = 40
	if r2.deployIndividualUnitLocked(0, "viper_interceptor") {
		t.Fatal("deploy should fail when resource < cost")
	}
	r2.mu.Unlock()
}

func TestUnifiedBaseDamageIgnoresAngle(t *testing.T) {
	// Verify unified-vitals shield/hull damage routing (used by Flagships) ignores hit angle
	u := &Unit{
		ID: "flag-1", UnitType: "flagship", IsBase: true, UnifiedVitals: true,
		ShieldBase: 12000, HullBase: 18000, UnifiedShield: 12000, UnifiedHull: 18000,
		Pos: Vec2{X: 500, Y: 500},
	}
	for _, ang := range []float64{0, math.Pi / 2, math.Pi, -math.Pi / 2} {
		src := Vec2{X: u.Pos.X + math.Cos(ang)*200, Y: u.Pos.Y + math.Sin(ang)*200}
		ApplyDamage(u, src, 1000, 1)
	}
	if u.UnifiedShield != 8000 {
		t.Fatalf("expected unified shield 8000 after 4x1000 hits from all angles, got %.0f", u.UnifiedShield)
	}
	// Overflow from shield into hull
	ApplyDamage(u, u.Pos, 9000, 2)
	if u.UnifiedShield != 0 || u.UnifiedHull != 17000 {
		t.Fatalf("expected shield 0 / hull 17000 after overflow, got %.0f / %.0f", u.UnifiedShield, u.UnifiedHull)
	}
}

func TestHarvestDeliveryAndResourceVictory(t *testing.T) {
	r := newStartedRoom(t)
	r.mu.Lock()
	defer r.mu.Unlock()

	r.onHarvestDeliveredLocked(0, 220, false, SpacePiratesArena.ResourceTypeMetal, Vec2{})
	if r.seats[0].ResourceCurrent != 1220 || r.seats[0].TotalHarvested != 220 {
		t.Fatalf("unexpected delivery result: %d / %d", r.seats[0].ResourceCurrent, r.seats[0].TotalHarvested)
	}
	r.seats[0].ResourceCurrent = 4900
	r.onHarvestDeliveredLocked(0, 300, false, SpacePiratesArena.ResourceTypeOre, Vec2{})
	if r.seats[0].ResourceCurrent != 5000 {
		t.Fatalf("meter should clamp at 5000, got %d", r.seats[0].ResourceCurrent)
	}
	if r.phase != SpacePiratesArena.MatchPhaseFinished || r.winnerSeat != 0 || r.winReason != SpacePiratesArena.WinReasonResourceGoalReached {
		t.Fatalf("expected resource victory for seat 0, got phase=%v winner=%d reason=%v", r.phase, r.winnerSeat, r.winReason)
	}
}

func TestCargoDropAndEnemyTheft(t *testing.T) {
	r := newStartedRoom(t)
	r.mu.Lock()
	defer r.mu.Unlock()

	// Seat 3 harvester full of cargo is destroyed mid-field
	spot := Vec2{X: 1400, Y: 700}
	victim := r.spawnUnitLocked(3, "mining_barge", spot, 0, 0, false, "", "", 0)
	victim.CargoHeld = 180
	victim.ResourceKey = "ore"
	victim.ResourceType = SpacePiratesArena.ResourceTypeOre
	victim.IsDestroyed = true
	victim.LastAttackerSeat = 0
	r.cleanupDestroyedLocked()

	if len(r.world.CargoDrops) != 1 || r.world.CargoDrops[0].Amount != 180 {
		t.Fatalf("expected one 180 cargo drop, got %+v", r.world.CargoDrops)
	}
	drop := r.world.CargoDrops[0]
	if drop.ResourceType != SpacePiratesArena.ResourceTypeNone || drop.ResourceKey != "" || drop.ColorHex != "#22c55e" {
		t.Fatalf("expected universal dollar cargo drop (ResourceTypeNone, empty key, #22c55e), got %+v", drop)
	}
	if r.seats[0].Kills != 1 || r.seats[3].Losses != 1 {
		t.Fatalf("expected kill/loss credit, got kills=%d losses=%d", r.seats[0].Kills, r.seats[3].Losses)
	}

	// Seat 0 different-specialty harvester scoops it up without mutating its resource fields
	r.config.Units["grav_extractor"] = models.SPAUnitConfig{
		UnitClass: "grav_extractor", WeightClass: 2, ResourceCost: 110, IsHarvester: true,
		CargoCapacity: 220, HarvestRatePerSec: 32, AIBehavior: "harvester_gather_return",
		ShieldBase: 165, HullBase: 200, Speed: 2.15, TurnRate: 0.085, IsEnabled: true,
	}
	r.config.Resources["ore"] = models.SPAResource{ResourceKey: "ore", EnumCode: int16(SpacePiratesArena.ResourceTypeOre), HarvesterUnitClass: "mining_barge"}
	r.config.Resources["graviton_core"] = models.SPAResource{ResourceKey: "graviton_core", EnumCode: int16(SpacePiratesArena.ResourceTypeGravitonCore), HarvesterUnitClass: "grav_extractor"}
	thief := r.spawnUnitLocked(0, "grav_extractor", Vec2{X: spot.X + 10, Y: spot.Y}, 0, 0, false, "", "", 0)
	base0 := r.units[r.seats[0].BaseUnitID]
	stepHarvesterAI(thief, base0, r.world, nil, r.config.Ruleset, r.config.Resources, r.onHarvestDeliveredLocked)
	if thief.CargoHeld != 180 || !thief.CarryingStolen {
		t.Fatalf("expected thief to hold 180 stolen cargo, got %d stolen=%v", thief.CargoHeld, thief.CarryingStolen)
	}
	if thief.ResourceType != SpacePiratesArena.ResourceTypeNone || thief.ResourceKey != "" {
		t.Fatalf("expected dollar pickup not to overwrite harvester resource, got type=%v key=%q", thief.ResourceType, thief.ResourceKey)
	}

	// Fly it home and deliver
	thief.Pos = Vec2{X: base0.Pos.X + 40, Y: base0.Pos.Y}
	before := r.seats[0].ResourceCurrent
	stepHarvesterAI(thief, base0, r.world, nil, r.config.Ruleset, r.config.Resources, r.onHarvestDeliveredLocked)
	if r.seats[0].ResourceCurrent != before+180 || r.seats[0].TotalStolen != 180 {
		t.Fatalf("expected +180 stolen delivery, got res=%d stolen=%d", r.seats[0].ResourceCurrent, r.seats[0].TotalStolen)
	}
	if thief.CargoHeld != 0 || thief.CarryingStolen {
		t.Fatal("thief cargo should be emptied after delivery")
	}

	// Seat elimination also scuttles harvesters into universal dollar drops
	r.world.CargoDrops = r.world.CargoDrops[:0]
	scuttled := r.spawnUnitLocked(3, "mining_barge", Vec2{X: 1600, Y: 900}, 0, 0, false, "", "", 0)
	scuttled.CargoHeld = 95
	scuttled.ResourceKey = "graviton_core"
	scuttled.ResourceType = SpacePiratesArena.ResourceTypeGravitonCore
	r.eliminateSeatLocked(3, SpacePiratesArena.EliminationReasonForfeit)
	if len(r.world.CargoDrops) != 1 {
		t.Fatalf("expected one scuttled cargo drop, got %+v", r.world.CargoDrops)
	}
	sd := r.world.CargoDrops[0]
	if sd.Amount != 95 || sd.ResourceType != SpacePiratesArena.ResourceTypeNone || sd.ResourceKey != "" || sd.ColorHex != "#22c55e" {
		t.Fatalf("expected scuttled universal dollar drop ($95, ResourceTypeNone, #22c55e), got %+v", sd)
	}
}

func TestEliminationByBaseDestroyed(t *testing.T) {
	r := newStartedRoom(t)
	r.mu.Lock()
	defer r.mu.Unlock()

	base3 := r.units[r.seats[3].BaseUnitID]
	ApplyDamage(base3, base3.Pos, 1e9, r.tick)
	base3.LastAttackerSeat = 0
	r.cleanupDestroyedLocked()
	r.checkEliminationsAndVictoryLocked()

	if !r.seats[3].Eliminated || r.seats[3].EliminationReason != SpacePiratesArena.EliminationReasonBaseDestroyed {
		t.Fatalf("seat 3 should be eliminated by BaseDestroyed")
	}
	if r.phase != SpacePiratesArena.MatchPhaseFinished || r.winnerSeat != 0 || r.winReason != SpacePiratesArena.WinReasonLastCommanderStanding {
		t.Fatalf("expected last-standing victory for seat 0")
	}
}

func TestEliminationByBankruptcy(t *testing.T) {
	r := newStartedRoom(t)
	r.mu.Lock()
	defer r.mu.Unlock()

	// Seat 3 has no ships and can't afford its cheapest option
	r.seats[3].ResourceCurrent = r.seats[3].MinDeployCost - 1
	r.checkEliminationsAndVictoryLocked()
	if !r.seats[3].Eliminated || r.seats[3].EliminationReason != SpacePiratesArena.EliminationReasonBankruptNoUnits {
		t.Fatalf("seat 3 should be eliminated by BankruptNoUnits (min cost %d)", r.seats[3].MinDeployCost)
	}
	if r.winnerSeat != 0 {
		t.Fatalf("expected seat 0 to win, got %d", r.winnerSeat)
	}

	// A broke seat with a living ship is NOT eliminated
	r2 := newStartedRoom(t)
	r2.mu.Lock()
	r2.spawnUnitLocked(3, "viper_interceptor", Vec2{X: 2000, Y: 1000}, 0, 0, false, "", "", 0)
	r2.seats[3].ResourceCurrent = 0
	r2.checkEliminationsAndVictoryLocked()
	if r2.seats[3].Eliminated {
		t.Fatal("seat with a living ship must not be bankrupt-eliminated")
	}
	r2.mu.Unlock()
}

func TestCodecRoundTrip(t *testing.T) {
	r := newStartedRoom(t)
	r.mu.Lock()
	r.deployIndividualUnitLocked(0, "mining_barge")
	payload := r.encodeLocked()
	r.mu.Unlock()

	st := SpacePiratesArena.GetRootAsSPAServerState(payload, 0)
	if st.MaxResourceMeter() != 5000 || st.MaxActiveUnitsPerSeat() != 40 {
		t.Fatalf("unexpected header values %d / %d", st.MaxResourceMeter(), st.MaxActiveUnitsPerSeat())
	}
	if st.SeatsLength() != MaxSeats {
		t.Fatalf("expected %d seats, got %d", MaxSeats, st.SeatsLength())
	}
	var seat SpacePiratesArena.SPASeatState
	st.Seats(&seat, 0)
	if seat.ResourceCurrent() != 915 || seat.ActiveHarvesterCount() != 1 || !seat.BaseAlive() {
		t.Fatalf("unexpected seat 0 telemetry: res=%d harv=%d alive=%v", seat.ResourceCurrent(), seat.ActiveHarvesterCount(), seat.BaseAlive())
	}
	if seat.BaseHullMax() != 5000 {
		t.Fatalf("expected base resource-health max 5000, got %.0f", seat.BaseHullMax())
	}

	// Upstream action round trip
	b := flatbuffersBuilderForTest()
	key := b.CreateString("")
	unit := b.CreateString("viper_interceptor")
	SpacePiratesArena.SPAClientActionStart(b)
	SpacePiratesArena.SPAClientActionAddAction(b, SpacePiratesArena.ClientActionTypeDeployUnit)
	SpacePiratesArena.SPAClientActionAddAiPresetKey(b, key)
	SpacePiratesArena.SPAClientActionAddUnitType(b, unit)
	SpacePiratesArena.SPAClientActionAddCompId(b, 2)
	b.Finish(SpacePiratesArena.SPAClientActionEnd(b))
	act, err := DecodeClientAction(b.FinishedBytes())
	if err != nil {
		t.Fatalf("decode failed: %v", err)
	}
	if act.Action != SpacePiratesArena.ClientActionTypeDeployUnit || act.UnitType != "viper_interceptor" || act.CompID != 2 {
		t.Fatalf("unexpected decoded action %+v", act)
	}
}

func TestHostRematchInPlace(t *testing.T) {
	r := newStartedRoom(t)
	host := &arenaClient{authPlayerID: 1, authUsername: "tester"}
	nonHost := &arenaClient{authPlayerID: 2, authUsername: "guest"}

	r.mu.Lock()
	r.seatConn[0] = host
	r.seats[0].Kills = 7
	r.seats[0].TotalHarvested = 4200
	r.finishMatchLocked(0, SpacePiratesArena.WinReasonResourceGoalReached)
	if r.phase != SpacePiratesArena.MatchPhaseFinished || r.seats[0].SeriesWins != 1 {
		t.Fatalf("expected Finished phase and 1 series win, got phase=%v wins=%d", r.phase, r.seats[0].SeriesWins)
	}
	r.mu.Unlock()

	// Non-host cannot trigger rematch
	r.handleRematch(nonHost)
	r.mu.Lock()
	if r.phase != SpacePiratesArena.MatchPhaseFinished {
		t.Fatalf("non-host should not be able to trigger rematch, phase=%v", r.phase)
	}
	r.mu.Unlock()

	// Host triggers instant rematch directly into Round 2 Active without touching Lobby
	r.handleRematch(host)
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.phase != SpacePiratesArena.MatchPhaseActive {
		t.Fatalf("expected Active phase after rematch (0s countdown), got %v", r.phase)
	}
	if r.roundNumber != 2 {
		t.Fatalf("expected roundNumber 2, got %d", r.roundNumber)
	}
	if r.seats[0].SeriesWins != 1 {
		t.Fatalf("expected SeriesWins preserved across rematch, got %d", r.seats[0].SeriesWins)
	}
	if r.seats[0].ResourceCurrent != 1000 || r.seats[0].Kills != 0 || r.seats[0].TotalHarvested != 0 {
		t.Fatalf("expected round stats reset: res=%d kills=%d harv=%d", r.seats[0].ResourceCurrent, r.seats[0].Kills, r.seats[0].TotalHarvested)
	}
	if !r.seats[0].BaseAlive || !r.seats[3].BaseAlive {
		t.Fatalf("expected both corner bases alive on rematch")
	}
	payload := r.encodeLocked()
	st := SpacePiratesArena.GetRootAsSPAServerState(payload, 0)
	if st.HostSeatIndex() != 0 || st.RoundNumber() != 2 || !st.AllowInstantRematch() {
		t.Fatalf("unexpected encoded rematch header: host=%d round=%d allow=%v", st.HostSeatIndex(), st.RoundNumber(), st.AllowInstantRematch())
	}
}

func TestHarvesterSpecialtyAndNonSpecialtyFallback(t *testing.T) {
	cfg := testConfig()
	cfg.Units["grav_extractor"] = models.SPAUnitConfig{
		UnitClass: "grav_extractor", WeightClass: 2, ResourceCost: 110, IsHarvester: true,
		CargoCapacity: 220, HarvestRatePerSec: 32,
		AIBehavior: "harvester_gather_return", ProjType: "laser",
		ShieldBase: 165, HullBase: 200, Speed: 2.15, TurnRate: 0.085, MaxCooldown: 60, IsEnabled: true,
	}
	cfg.Resources = map[string]models.SPAResource{
		"ore": {
			ResourceKey: "ore", EnumCode: 1, DisplayName: "Raw Ore", Tier: "common",
			AllowedObjectTypes: []string{"asteroid_belt", "asteroid_cluster"},
			HarvesterUnitClass: "mining_barge", YieldPerSec: 32, MaxCargoValue: 220, SpawnWeight: 50,
		},
		"graviton_core": {
			ResourceKey: "graviton_core", EnumCode: 5, DisplayName: "Graviton Core", Tier: "rare",
			AllowedObjectTypes: []string{"singularity_rift"},
			HarvesterUnitClass: "grav_extractor", YieldPerSec: 44, MaxCargoValue: 520, SpawnWeight: 15,
		},
	}

	r := NewArenaRoom("harv-room", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.seats[0].Occupied = true
	r.seats[0].Kind = SpacePiratesArena.SeatKindHuman
	r.seats[0].PlayerID = 1
	r.seats[0].Username = "tester"
	r.applyLoadoutLocked(0, 0, models.SPAPlayerLoadout{
		IndividualUnits: []string{"mining_barge", "grav_extractor"},
	})
	r.configureAISeatLocked(3, SpacePiratesArena.AIDifficultyTactician, "", 0)
	r.hostSeat = 0
	r.startMatchLocked()

	// Inject an asteroid_belt node (ore) inside arena bounds — NO graviton_core node exists.
	r.world.Env.Objects = []*envphysics.ActiveEnvObject{
		{
			ID:         1,
			ObjectType: "asteroid_belt",
			Center:     envphysics.Vec2{X: 700, Y: 700},
			Components: []*envphysics.EnvComponent{
				{
					ID:               10,
					ObjectID:         1,
					Kind:             "solid_rock",
					Pos:              envphysics.Vec2{X: 700, Y: 700},
					Radius:           20,
					IsNode:           true,
					ResourceKey:      "ore",
					ResourceEnumCode: 1,
				},
			},
		},
	}

	// Spawn a mining_barge and a grav_extractor right next to the ore node and step AI for 30 ticks.
	base := r.units[r.seats[0].BaseUnitID]
	barge := r.spawnUnitLocked(0, "mining_barge", Vec2{X: 745, Y: 700}, 0, 0, false, "", "", 0)
	grav := r.spawnUnitLocked(0, "grav_extractor", Vec2{X: 700, Y: 745}, 0, 0, false, "", "", 0)

	for i := 0; i < 30; i++ {
		stepHarvesterAI(barge, base, r.world, nil, r.config.Ruleset, r.config.Resources, nil)
		stepHarvesterAI(grav, base, r.world, nil, r.config.Ruleset, r.config.Resources, nil)
	}

	if barge.CargoHeld <= 0 {
		t.Fatalf("expected mining_barge to harvest ore from asteroid_belt, got CargoHeld=%d state=%s", barge.CargoHeld, barge.AIState)
	}
	if grav.CargoHeld != 0 || grav.AIState != "PATROL" {
		t.Fatalf("expected grav_extractor to refuse non-specialty ore node and PATROL, got CargoHeld=%d state=%s", grav.CargoHeld, grav.AIState)
	}
}

func TestCardinalSeatSpawnPointsAndAllBotLobbyLifecycle(t *testing.T) {
	spawns := SeatSpawnPointsWithMargin(2400, 2400, 175)
	// 0=north, 1=south, 2=east, 3=west (equidistant on 2400x2400 square)
	if spawns[0] != (Vec2{X: 1200, Y: 175}) {
		t.Fatalf("expected North spawn at (1200, 175), got %+v", spawns[0])
	}
	if spawns[1] != (Vec2{X: 1200, Y: 2225}) {
		t.Fatalf("expected South spawn at (1200, 2225), got %+v", spawns[1])
	}
	if spawns[2] != (Vec2{X: 2225, Y: 1200}) {
		t.Fatalf("expected East spawn at (2225, 1200), got %+v", spawns[2])
	}
	if spawns[3] != (Vec2{X: 175, Y: 1200}) {
		t.Fatalf("expected West spawn at (175, 1200), got %+v", spawns[3])
	}
	if CardinalSeatKey(0) != "north" || CardinalSeatKey(1) != "south" || CardinalSeatKey(2) != "east" || CardinalSeatKey(3) != "west" {
		t.Fatalf("unexpected cardinal seat keys")
	}

	// All-bot lobby: observer client with no human seat can configure all 4 cardinal seats as AI and start/rematch
	r := NewArenaRoom("all-bot-room", "pve", testConfig())
	observer := &arenaClient{authPlayerID: 99, authUsername: "observer"}
	r.mu.Lock()
	r.clients[observer] = true
	for i := int8(0); i < MaxSeats; i++ {
		r.handleConfigureSeatLocked(observer, DecodedClientAction{
			Action:   SpacePiratesArena.ClientActionTypeConfigureSeat,
			SeatIndex: i,
			SeatKind: SpacePiratesArena.SeatKindAI,
		})
	}
	if r.hostSeat != -1 {
		t.Fatalf("expected hostSeat=-1 in all-bot lobby, got %d", r.hostSeat)
	}
	if !r.canControlRoomLocked(observer) {
		t.Fatal("observer must be allowed to control all-bot room when no humans are seated")
	}
	r.startMatchLocked()
	if r.phase != SpacePiratesArena.MatchPhaseActive {
		t.Fatalf("expected all-bot match to enter Active phase, got %v", r.phase)
	}
	resolvedAnchors := r.world.ResolveSeatAnchors(175)
	for i := 0; i < MaxSeats; i++ {
		if !r.seats[i].BaseAlive || r.seats[i].Kind != SpacePiratesArena.SeatKindAI {
			t.Fatalf("expected AI seat %d to have active base", i)
		}
		base := r.units[r.seats[i].BaseUnitID]
		if base == nil || base.Pos != resolvedAnchors[i] {
			t.Fatalf("seat %d base expected at %+v, got %+v", i, resolvedAnchors[i], base)
		}
	}

	// Verify no global difficulty override alters a configured commander's deploy profile
	r.seats[0].AIDifficulty = SpacePiratesArena.AIDifficultyRecruit
	r.seats[0].AIDeployProfile = &models.AIDeployProfile{
		DeployTempo:         "wave_hoarder",
		OpeningDoctrine:     "early_raider",
		MinHarvesters:       2,
		MaxHarvesters:       4,
		DecisionIntervalSec: 1.25,
	}
	eff := r.effectiveDeployProfile(&r.seats[0])
	if eff.DecisionIntervalSec != 1.25 {
		t.Fatalf("expected exact commander DecisionIntervalSec 1.25 without difficulty override, got %.3f", eff.DecisionIntervalSec)
	}
	r.mu.Unlock()
}

func TestSquadOnlyDeploymentEightSquadsAndOpeningSequence(t *testing.T) {
	r := newStartedRoom(t)
	human := &arenaClient{authPlayerID: 1, authUsername: "tester"}
	r.mu.Lock()
	r.seatConn[0] = human
	r.clients[human] = true
	// Equip seat 0 with a Battalion II squad (ID 5, 1-ship solo harvester squad)
	r.seats[0].Loadout.Squads = append(r.seats[0].Loadout.Squads, models.SPASquadComp{
		ID: 5, Name: "Beta Miner", Formation: "guard", Doctrine: "escort_harvesters", Units: []string{"mining_barge"},
	})
	startCap := r.seats[0].ResourceCurrent
	r.mu.Unlock()

	// 1. Individual unit deploy action must be ignored (squad-only mode)
	r.handleAction(human, DecodedClientAction{
		Action:   SpacePiratesArena.ClientActionTypeDeployUnit,
		UnitType: "viper_interceptor",
	})
	r.mu.Lock()
	ships, _ := r.countSeatUnits(0)
	if ships != 0 || r.seats[0].ResourceCurrent != startCap {
		r.mu.Unlock()
		t.Fatalf("expected individual unit deploy to be blocked, got ships=%d cap=%d", ships, r.seats[0].ResourceCurrent)
	}
	r.mu.Unlock()

	// 2. Squad 5 (Battalion II, single-ship squad) must deploy cleanly via ClientActionTypeDeploySquad
	r.handleAction(human, DecodedClientAction{
		Action: SpacePiratesArena.ClientActionTypeDeploySquad,
		CompID: 5,
	})
	r.mu.Lock()
	ships, harvs := r.countSeatUnits(0)
	if ships != 1 || harvs != 1 || r.seats[0].ResourceCurrent != startCap-85 {
		r.mu.Unlock()
		t.Fatalf("expected Battalion II squad 5 deploy to spawn 1 mining_barge (-$85), got ships=%d harvs=%d cap=%d", ships, harvs, r.seats[0].ResourceCurrent)
	}

	// 3. AI Opening Build Sequence + Per-Squad Cooldown on Seat 3
	r.seats[3].Loadout.Squads = []models.SPASquadComp{
		{ID: 1, Name: "Viper Wing", Formation: "wedge", Doctrine: "nearest_threat", Units: []string{"viper_interceptor", "viper_interceptor"}},
		{ID: 5, Name: "Harvest Convoy", Formation: "guard", Doctrine: "harvesting_loop", Units: []string{"mining_barge"}},
	}
	prof := models.DefaultAIDeployProfile()
	prof.OpeningSequence = []int{5, 1}
	prof.OpeningWindowSec = 60
	prof.SquadCooldownsSec[4] = 10.0 // Squad 5 has 10s cooldown
	prof.DecisionIntervalSec = 0.5
	r.seats[3].AIDeployProfile = &prof
	r.seats[3].AIOpeningIndex = 0
	r.seats[3].AISquadReadyTick = [8]uint64{}
	r.seats[3].NextAIDecision = 0

	// Seed an in-bounds ore node so mining_barge (Squad 5) has a compatible harvest target.
	r.config.Resources["ore"] = models.SPAResource{ResourceKey: "ore", EnumCode: 1, HarvesterUnitClass: "mining_barge", DollarValuePerUnit: 10, YieldPerSec: 10}
	r.world.Env.Objects = append(r.world.Env.Objects, &envphysics.ActiveEnvObject{
		ID: 5501, IsPermanent: true, ObjectType: "asteroid_cluster", Center: envphysics.Vec2{X: 1000, Y: 900}, BoundingRadius: 60,
		Components: []*envphysics.EnvComponent{
			{ID: 5502, ObjectID: 5501, Kind: "resource_node", Pos: envphysics.Vec2{X: 1000, Y: 900}, Radius: 24, IsNode: true, ResourceKey: "ore", ResourceEnumCode: 1},
		},
	})

	// First decision must deploy Squad 5 (1 harvester)
	r.stepAICommanders()
	aiShips, aiHarvs := r.countSeatUnits(3)
	if aiShips != 1 || aiHarvs != 1 || r.seats[3].AIOpeningIndex != 1 {
		r.mu.Unlock()
		t.Fatalf("expected AI opening step 0 to deploy Squad 5 (1 harv), got ships=%d harvs=%d idx=%d", aiShips, aiHarvs, r.seats[3].AIOpeningIndex)
	}
	if r.seats[3].AISquadReadyTick[4] <= r.tick {
		r.mu.Unlock()
		t.Fatalf("expected Squad 5 cooldown readyTick > %d, got %d", r.tick, r.seats[3].AISquadReadyTick[4])
	}

	// Second decision must deploy Squad 1 (2 vipers)
	r.tick += 60
	r.stepAICommanders()
	aiShips, aiHarvs = r.countSeatUnits(3)
	if aiShips != 3 || aiHarvs != 1 || r.seats[3].AIOpeningIndex != 2 {
		r.mu.Unlock()
		t.Fatalf("expected AI opening step 1 to deploy Squad 1 (+2 vipers), got ships=%d harvs=%d idx=%d", aiShips, aiHarvs, r.seats[3].AIOpeningIndex)
	}
	r.mu.Unlock()
}

func TestPerMapSeatAnchorsAndFlatBuffersRoundTrip(t *testing.T) {
	defaults := DefaultWidescreenCornerAnchors(3200, 1800, 175)
	if defaults[0] != (Vec2{X: 175, Y: 175}) ||
		defaults[1] != (Vec2{X: 3025, Y: 1625}) ||
		defaults[2] != (Vec2{X: 3025, Y: 175}) ||
		defaults[3] != (Vec2{X: 175, Y: 1625}) {
		t.Fatalf("unexpected default widescreen corner anchors: %+v", defaults)
	}

	r := NewArenaRoom("anchor-room", "pve", testConfig())
	r.mu.Lock()
	r.world.ArenaWidth = 3200
	r.world.ArenaHeight = 1800
	r.world.Env.ArenaWidth = 3200
	r.world.Env.ArenaHeight = 1800
	r.world.Env.SeatAnchors = map[int]models.MapSeatAnchor{
		0: {SeatIndex: 0, PosX: 520, PosY: 410, RotationDeg: 45},
		1: {SeatIndex: 1, PosX: 2680, PosY: 1390, RotationDeg: 225},
	}
	r.configureAISeatWithCharacterLocked(0, "", 0, 0)
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.startMatchLocked()

	base0 := r.units[r.seats[0].BaseUnitID]
	base1 := r.units[r.seats[1].BaseUnitID]
	if base0 == nil || base0.Pos != (Vec2{X: 520, Y: 410}) {
		r.mu.Unlock()
		t.Fatalf("expected seat 0 base at custom anchor (520,410), got %+v", base0)
	}
	if base1 == nil || base1.Pos != (Vec2{X: 2680, Y: 1390}) {
		r.mu.Unlock()
		t.Fatalf("expected seat 1 base at custom anchor (2680,1390), got %+v", base1)
	}

	payload := r.encodeLocked()
	r.mu.Unlock()

	state := SpacePiratesArena.GetRootAsSPAServerState(payload, 0)
	var seat0, seat1 SpacePiratesArena.SPASeatState
	state.Seats(&seat0, 0)
	state.Seats(&seat1, 1)
	a0 := seat0.AnchorPos(nil)
	a1 := seat1.AnchorPos(nil)
	if a0 == nil || a0.X() != 520 || a0.Y() != 410 {
		t.Fatalf("expected FlatBuffers seat 0 anchor_pos=(520,410), got %+v", a0)
	}
	if a1 == nil || a1.X() != 2680 || a1.Y() != 1390 {
		t.Fatalf("expected FlatBuffers seat 1 anchor_pos=(2680,1390), got %+v", a1)
	}
}

func TestSkirmishModesAndMapDrivenSeatCountEnforcement(t *testing.T) {
	cfg := testConfig()
	cfg.Units["flagship"] = models.SPAUnitConfig{
		UnitClass:       "flagship",
		DisplayName:     "Command Flagship",
		WeightClass:     9,
		IsBase:          true,
		UnifiedVitals:   true,
		IsCommandShip:   true,
		AIBehavior:      "flagship_hold",
		ProjType:        "laser",
		CanFire:         true,
		ShieldBase:      10000,
		HullBase:        14000,
		Speed:           1.65,
		TurnRate:        0.045,
		DamagePerShot:   55,
		MaxCooldown:     16,
		ProjectileSpeed: 24,
		ProjectileRange: 460,
		OptimalRange:    360,
		RallyAuraRadius: 320,
		IsEnabled:       true,
	}

	r := NewArenaRoom("skirmish-room", "pve", cfg)
	r.mu.Lock()
	// 2-base duel map: only seats 0 and 1 have placed bases
	r.world.Env.SeatAnchors = map[int]models.MapSeatAnchor{
		0: {SeatIndex: 0, PosX: 400, PosY: 900, BaseVisualPreset: "singularity_gate"},
		1: {SeatIndex: 1, PosX: 2800, PosY: 900, BaseVisualPreset: "coriolis_ring"},
	}
	r.enforceMapSeatMaskLocked()

	observer := &arenaClient{authPlayerID: 77, authUsername: "host"}
	r.clients[observer] = true

	// Attempting to configure unavailable seat 2 must be rejected
	r.handleConfigureSeatLocked(observer, DecodedClientAction{
		Action:    SpacePiratesArena.ClientActionTypeConfigureSeat,
		SeatIndex: 2,
		SeatKind:  SpacePiratesArena.SeatKindAI,
	})
	if r.seats[2].Occupied || r.seats[2].Kind != SpacePiratesArena.SeatKindClosed {
		r.mu.Unlock()
		t.Fatalf("expected seat 2 to remain closed on 2-base map, got %+v", r.seats[2])
	}

	// Configure the 2 available seats and launch Base Defense
	r.handleConfigureSeatLocked(observer, DecodedClientAction{
		Action:    SpacePiratesArena.ClientActionTypeConfigureSeat,
		SeatIndex: 0,
		SeatKind:  SpacePiratesArena.SeatKindAI,
	})
	r.handleConfigureSeatLocked(observer, DecodedClientAction{
		Action:    SpacePiratesArena.ClientActionTypeConfigureSeat,
		SeatIndex: 1,
		SeatKind:  SpacePiratesArena.SeatKindAI,
	})
	r.startMatchLocked()

	base0 := r.units[r.seats[0].BaseUnitID]
	base1 := r.units[r.seats[1].BaseUnitID]
	if base0 == nil || base0.UnitType != "corner_base" || base0.VisualPreset != "singularity_gate" {
		r.mu.Unlock()
		t.Fatalf("expected seat 0 corner_base with singularity_gate preset, got %+v", base0)
	}
	if base1 == nil || base1.UnitType != "corner_base" || base1.VisualPreset != "coriolis_ring" {
		r.mu.Unlock()
		t.Fatalf("expected seat 1 corner_base with coriolis_ring preset, got %+v", base1)
	}
	if UnitHitboxRadius(base0) != UnitHitboxRadius(base1) || base0.HullBase != base1.HullBase {
		r.mu.Unlock()
		t.Fatalf("all 10 command base presets must have identical hitbox & vitals")
	}

	// Verify FlatBuffers round-trip of anchor_available, base_visual_preset, unit.visual_preset
	rawBD := r.encodeLocked()
	stBD := SpacePiratesArena.GetRootAsSPAServerState(rawBD, 0)
	if stBD.SkirmishMode() != SpacePiratesArena.SkirmishModeBaseDefense {
		r.mu.Unlock()
		t.Fatalf("expected SkirmishModeBaseDefense, got %v", stBD.SkirmishMode())
	}
	var fbSeat0, fbSeat2 SpacePiratesArena.SPASeatState
	stBD.Seats(&fbSeat0, 0)
	stBD.Seats(&fbSeat2, 2)
	if !fbSeat0.AnchorAvailable() || fbSeat2.AnchorAvailable() {
		r.mu.Unlock()
		t.Fatalf("expected seat 0 available=true and seat 2 available=false")
	}
	if string(fbSeat0.BaseVisualPreset()) != "singularity_gate" {
		r.mu.Unlock()
		t.Fatalf("expected seat 0 base_visual_preset=singularity_gate, got %q", string(fbSeat0.BaseVisualPreset()))
	}

	// Reset to Lobby, switch to Flagship Battle, and verify mobile flagships spawn symmetrically with zero bases
	r.resetToLobbyLocked()
	r.skirmishMode = SpacePiratesArena.SkirmishModeFlagshipBattle
	r.gameModeKey = "flagship_battle"
	r.startMatchLocked()

	flag0 := r.units[r.seats[0].FlagshipUnitID]
	flag1 := r.units[r.seats[1].FlagshipUnitID]
	if flag0 == nil || flag0.UnitType != "flagship" || !flag0.IsBase || flag0.Speed <= 0 || flag0.VisualPreset != "" {
		r.mu.Unlock()
		t.Fatalf("expected mobile flagship unit for seat 0, got %+v", flag0)
	}
	if flag1 == nil || flag1.UnitType != "flagship" {
		r.mu.Unlock()
		t.Fatalf("expected mobile flagship unit for seat 1, got %+v", flag1)
	}
	for _, u := range r.units {
		if u.UnitType == "corner_base" {
			r.mu.Unlock()
			t.Fatalf("flagship_battle must spawn zero corner bases, found %+v", u)
		}
	}
	// Symmetric random spawns mirror evenly across arena center
	midX := (flag0.Pos.X + flag1.Pos.X) * 0.5
	midY := (flag0.Pos.Y + flag1.Pos.Y) * 0.5
	if math.Abs(midX-r.world.ArenaWidth*0.5) > 2.0 || math.Abs(midY-r.world.ArenaHeight*0.5) > 2.0 {
		r.mu.Unlock()
		t.Fatalf("expected symmetric random flagship spawns mirrored across center (%.1f,%.1f), got midpoint (%.1f,%.1f)",
			r.world.ArenaWidth*0.5, r.world.ArenaHeight*0.5, midX, midY)
	}
	rawFB := r.encodeLocked()
	r.mu.Unlock()

	stFB := SpacePiratesArena.GetRootAsSPAServerState(rawFB, 0)
	if stFB.SkirmishMode() != SpacePiratesArena.SkirmishModeFlagshipBattle {
		t.Fatalf("expected SkirmishModeFlagshipBattle, got %v", stFB.SkirmishMode())
	}
}

func TestDisabledBaseDefenseDefaultsToFlagshipBattleAndCoopTeams(t *testing.T) {
	cfg := testConfig()
	cfg.Units["flagship"] = models.SPAUnitConfig{
		UnitClass: "flagship", DisplayName: "Command Flagship", WeightClass: 9,
		IsBase: true, UnifiedVitals: true, IsCommandShip: true,
		AIBehavior: "flagship_hold", ProjType: "laser", CanFire: true,
		ShieldBase: 10000, HullBase: 14000, Speed: 2.2, TurnRate: 0.12,
		DamagePerShot: 55, MaxCooldown: 16, ProjectileSpeed: 24, ProjectileRange: 460, OptimalRange: 340,
		RallyAuraRadius: 320, IsEnabled: true,
	}
	// Simulate admin disabling base_defense: only flagship_battle is enabled in SPACache
	onlyFlagship := models.DefaultSPAGameModes()[1]
	cfg.GameModes = []models.SPAGameMode{onlyFlagship}

	r := NewArenaRoom("disabled-bd-coop", "pve", cfg)
	r.mu.Lock()
	if r.activeGameModeLocked().ModeKey != "flagship_battle" {
		r.mu.Unlock()
		t.Fatalf("expected new room to default to first enabled mode flagship_battle, got %q", r.activeGameModeLocked().ModeKey)
	}
	// Set up a 1v2 co-op match: Seat 0 (Team 1) vs Seat 1 & Seat 2 (Team 2)
	observer := &arenaClient{authPlayerID: 999}
	for s := int8(0); s < 3; s++ {
		r.handleConfigureSeatLocked(observer, DecodedClientAction{
			Action:    SpacePiratesArena.ClientActionTypeConfigureSeat,
			SeatIndex: s,
			SeatKind:  SpacePiratesArena.SeatKindAI,
		})
	}
	r.handleSetSeatTeamLocked(0, 1)
	r.handleSetSeatTeamLocked(1, 2)
	r.handleSetSeatTeamLocked(2, 2)
	r.world.Env.Objects = nil
	r.startMatchLocked()

	if r.phase == SpacePiratesArena.MatchPhaseLobby {
		r.mu.Unlock()
		t.Fatalf("expected 1v2 co-op match to launch cleanly")
	}
	for _, u := range r.units {
		if u.UnitType == "corner_base" {
			r.mu.Unlock()
			t.Fatalf("expected zero corner_base units when base_defense is disabled and flagship_battle runs")
		}
	}
	// Eliminate seat 1 (one of Team 2's members): match must continue because Team 2 still has Seat 2 alive!
	r.phase = SpacePiratesArena.MatchPhaseActive
	r.eliminateSeatLocked(1, SpacePiratesArena.EliminationReasonBaseDestroyed)
	r.checkEliminationsAndVictoryLocked()
	if r.phase != SpacePiratesArena.MatchPhaseActive {
		r.mu.Unlock()
		t.Fatalf("expected 1v2 match to stay active after 1 of 2 Team 2 seats is eliminated, got phase=%v", r.phase)
	}
	// Eliminate seat 0 (Team 1's sole member): Team 2 wins!
	r.eliminateSeatLocked(0, SpacePiratesArena.EliminationReasonBaseDestroyed)
	r.checkEliminationsAndVictoryLocked()
	if r.phase != SpacePiratesArena.MatchPhaseFinished || r.winnerTeamID != 2 {
		r.mu.Unlock()
		t.Fatalf("expected Team 2 victory after Team 1 wiped, got phase=%v winnerTeamID=%d", r.phase, r.winnerTeamID)
	}
	r.mu.Unlock()
}

func TestFlagshipNavModesSupportEvadeCoverAndLiveDeployment(t *testing.T) {
	cfg := testConfig()
	cfg.Units["flagship"] = models.SPAUnitConfig{
		UnitClass: "flagship", DisplayName: "Command Flagship", WeightClass: 9,
		IsBase: true, UnifiedVitals: true, IsCommandShip: true,
		AIBehavior: "flagship_hold", ProjType: "laser", CanFire: true,
		ShieldBase: 10000, HullBase: 14000, Speed: 2.2, TurnRate: 0.12,
		DamagePerShot: 55, MaxCooldown: 16, ProjectileSpeed: 24, ProjectileRange: 460, OptimalRange: 340,
		RallyAuraRadius: 320, IsEnabled: true,
	}

	r := NewArenaRoom("flagship-nav-room", "pve", cfg)
	r.mu.Lock()
	r.skirmishMode = SpacePiratesArena.SkirmishModeFlagshipBattle
	r.world.Env.Objects = nil // clean deterministic test arena
	r.world.Env.SeatAnchors = map[int]models.MapSeatAnchor{
		0: {SeatIndex: 0, PosX: 600, PosY: 900},
		1: {SeatIndex: 1, PosX: 2400, PosY: 900},
	}
	r.enforceMapSeatMaskLocked()

	r.configureAISeatWithCharacterLocked(0, "", 0, 0)
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.startMatchLocked()

	flag0 := r.units[r.seats[0].BaseUnitID]
	flag1 := r.units[r.seats[1].BaseUnitID]
	if flag0 == nil || flag1 == nil {
		r.mu.Unlock()
		t.Fatal("expected both flagships to spawn")
	}

	// 1. Default nav mode is HOLD (stays anchored)
	if r.seats[0].FlagshipNavMode != SpacePiratesArena.FlagshipNavModeHold {
		r.mu.Unlock()
		t.Fatalf("expected default nav Hold, got %v", r.seats[0].FlagshipNavMode)
	}
	startDist := math.Hypot(flag1.Pos.X-flag0.Pos.X, flag1.Pos.Y-flag0.Pos.Y)

	// 2. AI commander switches to Advance -> moves closer to enemy flagship
	r.seats[0].FlagshipNavMode = SpacePiratesArena.FlagshipNavModeAdvance
	for step := 0; step < 60; step++ {
		r.tick++
		r.stepActiveLocked(nil)
	}
	nowDist := math.Hypot(flag1.Pos.X-flag0.Pos.X, flag1.Pos.Y-flag0.Pos.Y)
	if nowDist >= startDist-30 {
		r.mu.Unlock()
		t.Fatalf("expected ADVANCE flagship to push closer to enemy flagship (startDist=%.1f, nowDist=%.1f)", startDist, nowDist)
	}

	// Verify dynamic unit deployment spawns near the flagship's LIVE moved coordinates
	launchPt := r.launchPointLocked(0, 0, 1)
	if math.Hypot(launchPt.X-flag0.Pos.X, launchPt.Y-flag0.Pos.Y) > 150 {
		r.mu.Unlock()
		t.Fatalf("expected deployment launch point near live flagship pos %+v, got %+v", flag0.Pos, launchPt)
	}

	// 3. SUPPORT steers toward friendly harvester (prioritizing over combat ship)
	flag0.Pos = Vec2{X: 1200, Y: 900}
	flag0.Vel = Vec2{}
	flag0.Angle = -math.Pi / 2
	harv := r.spawnUnitLocked(0, "mining_barge", Vec2{X: 1200, Y: 400}, 0, 0, false, "", "", 0)
	_ = r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 1200, Y: 1400}, 0, 0, false, "", "", 0)
	r.seats[0].FlagshipNavMode = SpacePiratesArena.FlagshipNavModeSupport
	beforeHarvDist := math.Hypot(flag0.Pos.X-harv.Pos.X, flag0.Pos.Y-harv.Pos.Y)
	for step := 0; step < 45; step++ {
		harv.Pos = Vec2{X: 1200, Y: 400} // hold harvester steady during steering assertion
		r.tick++
		r.stepActiveLocked(nil)
	}
	afterHarvDist := math.Hypot(flag0.Pos.X-harv.Pos.X, flag0.Pos.Y-harv.Pos.Y)
	if afterHarvDist >= beforeHarvDist-20 {
		r.mu.Unlock()
		t.Fatalf("expected SUPPORT to steer toward friendly harvester (before=%.1f, after=%.1f)", beforeHarvDist, afterHarvDist)
	}

	// 4. EVADE seeks shadow cover behind a projectile-blocking obstacle
	rockObj := &envphysics.ActiveEnvObject{
		ID:             9001,
		IsPermanent:    true,
		ObjectType:     "mineral_planetoid",
		Center:         envphysics.Vec2{X: 1100, Y: 900},
		BoundingRadius: 90,
		Physics:        models.EnvPhysicsProfile{ProjectileBehavior: "block"},
		Components: []*envphysics.EnvComponent{
			{ID: 9002, ObjectID: 9001, Kind: "solid_core", Pos: envphysics.Vec2{X: 1100, Y: 900}, Radius: 90},
		},
	}
	r.world.Env.Objects = []*envphysics.ActiveEnvObject{rockObj}
	flag0.Pos = Vec2{X: 1100, Y: 720}
	flag0.Vel = Vec2{}
	flag1.Pos = Vec2{X: 1550, Y: 900}
	coverPt, ok := findProjectileBlockingCoverPoint(flag0, flag1.Pos, r.world)
	if !ok {
		r.mu.Unlock()
		t.Fatal("expected findProjectileBlockingCoverPoint to locate cover behind projectile-blocking obstacle")
	}
	if coverPt.X >= rockObj.Center.X {
		r.mu.Unlock()
		t.Fatalf("expected cover point on opposite (west) side of rock from east threat, got %+v", coverPt)
	}
	if r.world.HasLineOfSight(coverPt, flag1.Pos) {
		r.mu.Unlock()
		t.Fatalf("expected cover point %+v to block line of sight from threat %+v", coverPt, flag1.Pos)
	}

	// Verify FlatBuffers round-trip of flagship_nav_mode
	r.seats[0].FlagshipNavMode = SpacePiratesArena.FlagshipNavModeEvade
	payload := r.encodeLocked()
	r.mu.Unlock()

	st := SpacePiratesArena.GetRootAsSPAServerState(payload, 0)
	var fbSeat0 SpacePiratesArena.SPASeatState
	st.Seats(&fbSeat0, 0)
	if fbSeat0.FlagshipNavMode() != SpacePiratesArena.FlagshipNavModeEvade {
		t.Fatalf("expected FlatBuffers seat 0 flagship_nav_mode=Evade, got %v", fbSeat0.FlagshipNavMode())
	}
}

func TestHumanFlagshipManualControl(t *testing.T) {
	cfg := testConfig()
	cfg.Units["flagship"] = models.SPAUnitConfig{
		UnitClass: "flagship", DisplayName: "Command Flagship", WeightClass: 9,
		IsBase: true, UnifiedVitals: true, IsCommandShip: true,
		AIBehavior: "flagship_hold", ProjType: "laser", CanFire: true,
		ShieldBase: 10000, HullBase: 14000, Speed: 2.5, TurnRate: 0.25,
		DamagePerShot: 55, MaxCooldown: 16, ProjectileSpeed: 24, ProjectileRange: 460, OptimalRange: 340,
		RallyAuraRadius: 320, IsEnabled: true,
	}

	r := NewArenaRoom("flagship-manual-room", "pve", cfg)
	r.mu.Lock()
	r.skirmishMode = SpacePiratesArena.SkirmishModeFlagshipBattle
	r.world.Env.Objects = nil
	r.world.Env.SeatAnchors = map[int]models.MapSeatAnchor{
		0: {SeatIndex: 0, PosX: 1200, PosY: 900},
		1: {SeatIndex: 1, PosX: 2400, PosY: 900},
	}
	r.enforceMapSeatMaskLocked()

	human := &arenaClient{authPlayerID: 42, authUsername: "pilot"}
	r.clients[human] = true
	r.handleJoinSeatLocked(human, 0, 1, models.SPAPlayerLoadout{Name: "Manual", Squads: cfg.AIPresets[0].Squads})
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.startMatchLocked()
	// Put room directly into Active phase for deterministic input testing
	r.phase = SpacePiratesArena.MatchPhaseActive
	r.countdownTicks = 0
	flag0 := r.units[r.seats[0].BaseUnitID]
	if flag0 == nil {
		r.mu.Unlock()
		t.Fatal("expected human flagship to spawn")
	}
	flag0.Pos = Vec2{X: 1200, Y: 900}
	flag0.Vel = Vec2{}
	flag0.Angle = 0
	r.mu.Unlock()

	// 1. SetFlagshipNav from a human client is ignored (human always pilots manually)
	r.handleAction(human, DecodedClientAction{
		Action:          SpacePiratesArena.ClientActionTypeSetFlagshipNav,
		FlagshipNavMode: SpacePiratesArena.FlagshipNavModeAdvance,
	})
	r.mu.Lock()
	if r.seats[0].FlagshipNavMode != SpacePiratesArena.FlagshipNavModeHold {
		r.mu.Unlock()
		t.Fatalf("expected human SetFlagshipNav to be ignored, got %v", r.seats[0].FlagshipNavMode)
	}
	r.mu.Unlock()

	// 2. Aim North (up, -Y) and press W -> moves toward smaller Y (ship-relative forward)
	r.handleAction(human, DecodedClientAction{
		Action:      SpacePiratesArena.ClientActionTypeSetFlagshipInput,
		MoveForward: 1,
		MoveStrafe:  0,
		AimX:        1200,
		AimY:        400,
		HasAim:      true,
		ManualFire:  true,
	})
	r.mu.Lock()
	for step := 0; step < 25; step++ {
		r.tick++
		r.seats[0].ManualLastInputTick = r.tick
		r.stepActiveLocked(nil)
	}
	if flag0.Pos.Y >= 870 {
		r.mu.Unlock()
		t.Fatalf("expected W while aiming north to move up (-Y), got pos %+v angle %.2f", flag0.Pos, flag0.Angle)
	}
	if len(r.projectiles) == 0 {
		r.mu.Unlock()
		t.Fatal("expected left-click manual fire to spawn projectiles")
	}

	// 3. Press S while still aiming north -> reverses toward larger Y (+Y)
	startReverseY := flag0.Pos.Y
	r.mu.Unlock()
	r.handleAction(human, DecodedClientAction{
		Action:      SpacePiratesArena.ClientActionTypeSetFlagshipInput,
		MoveForward: -1,
		MoveStrafe:  0,
		AimX:        1200,
		AimY:        400,
		HasAim:      true,
		ManualFire:  false,
	})
	r.mu.Lock()
	for step := 0; step < 30; step++ {
		r.tick++
		r.seats[0].ManualLastInputTick = r.tick
		r.stepActiveLocked(nil)
	}
	if flag0.Pos.Y <= startReverseY+10 {
		r.mu.Unlock()
		t.Fatalf("expected S while aiming north to reverse south (+Y), startY=%.1f nowY=%.1f", startReverseY, flag0.Pos.Y)
	}

	// 4. Reject NaN input safely
	prevFwd := r.seats[0].ManualMoveForward
	r.mu.Unlock()
	r.handleAction(human, DecodedClientAction{
		Action:      SpacePiratesArena.ClientActionTypeSetFlagshipInput,
		MoveForward: float32(math.NaN()),
		MoveStrafe:  0,
	})
	r.mu.Lock()
	if r.seats[0].ManualMoveForward != prevFwd {
		r.mu.Unlock()
		t.Fatal("expected NaN flagship input to be ignored")
	}

	// 5. Deadman timeout clears thrust & fire when no fresh packets arrive
	r.seats[0].ManualMoveForward = 1
	r.seats[0].ManualFire = true
	r.seats[0].ManualLastInputTick = r.tick
	r.tick += flagshipManualDeadmanTicks + 5
	stepFlagshipManual(flag0, &r.seats[0], r.world, models.NormalizeSPATuningConfig(r.config.Ruleset.Tuning), r.tick)
	if flag0.IsFiring {
		r.mu.Unlock()
		t.Fatal("expected deadman timeout to stop firing")
	}

	// 6. Legacy IsStationaryAfterDeployment extended stat must not freeze a piloted flagship
	flag0.ExtendedStats.IsStationaryAfterDeployment = true
	flag0.Angle = 0
	flag0.Vel = Vec2{}
	startX := flag0.Pos.X
	r.seats[0].ManualMoveForward = 1
	r.seats[0].ManualMoveStrafe = 0
	r.seats[0].ManualHasAim = false
	r.seats[0].ManualLastInputTick = r.tick
	for step := 0; step < 10; step++ {
		r.tick++
		r.seats[0].ManualLastInputTick = r.tick
		stepFlagshipManual(flag0, &r.seats[0], r.world, models.NormalizeSPATuningConfig(r.config.Ruleset.Tuning), r.tick)
	}
	if flag0.Pos.X <= startX+5 {
		r.mu.Unlock()
		t.Fatalf("expected piloted flagship to move even with IsStationaryAfterDeployment, startX=%.1f nowX=%.1f", startX, flag0.Pos.X)
	}
	r.mu.Unlock()

	// 7. FlatBuffers wire round-trip for SetFlagshipInput
	fb := flatbuffers.NewBuilder(128)
	SpacePiratesArena.SPAClientActionStart(fb)
	SpacePiratesArena.SPAClientActionAddAction(fb, SpacePiratesArena.ClientActionTypeSetFlagshipInput)
	SpacePiratesArena.SPAClientActionAddMoveForward(fb, 1.0)
	SpacePiratesArena.SPAClientActionAddMoveStrafe(fb, -0.5)
	SpacePiratesArena.SPAClientActionAddAimX(fb, 1345.5)
	SpacePiratesArena.SPAClientActionAddAimY(fb, 678.25)
	SpacePiratesArena.SPAClientActionAddManualFire(fb, true)
	SpacePiratesArena.SPAClientActionAddHasAim(fb, true)
	root := SpacePiratesArena.SPAClientActionEnd(fb)
	fb.Finish(root)
	decoded, err := DecodeClientAction(fb.FinishedBytes())
	if err != nil {
		t.Fatalf("DecodeClientAction(SetFlagshipInput) failed: %v", err)
	}
	if decoded.Action != SpacePiratesArena.ClientActionTypeSetFlagshipInput ||
		decoded.MoveForward != 1.0 || decoded.MoveStrafe != -0.5 ||
		decoded.AimX != 1345.5 || decoded.AimY != 678.25 ||
		!decoded.ManualFire || !decoded.HasAim {
		t.Fatalf("unexpected decoded SetFlagshipInput: %+v", decoded)
	}

	// 8. Aiming into off-arena margin preserves exact heading angle (no 0..ArenaWidth wall distortion)
	r.mu.Lock()
	flag0.Pos = Vec2{X: 100, Y: 900}
	flag0.Angle = math.Pi
	flag0.Vel = Vec2{}
	r.mu.Unlock()
	r.handleAction(human, DecodedClientAction{
		Action:      SpacePiratesArena.ClientActionTypeSetFlagshipInput,
		MoveForward: 0,
		MoveStrafe:  0,
		AimX:        -200,
		AimY:        1100,
		HasAim:      true,
	})
	r.mu.Lock()
	if r.seats[0].ManualAimX != -200 || r.seats[0].ManualAimY != 1100 {
		r.mu.Unlock()
		t.Fatalf("expected off-arena aim (-200, 1100) preserved, got (%.1f, %.1f)", r.seats[0].ManualAimX, r.seats[0].ManualAimY)
	}

	// 9. Pushing against left arena wall cancels outward wall-normal velocity cleanly
	edgePad := math.Max(28.0, UnitHitboxRadius(flag0)+4.0)
	flag0.Pos = Vec2{X: edgePad, Y: 900}
	flag0.Angle = math.Pi
	flag0.Vel = Vec2{X: -4.0, Y: 0}
	r.seats[0].ManualMoveForward = 1
	r.seats[0].ManualMoveStrafe = 0
	r.seats[0].ManualHasAim = false
	r.seats[0].ManualLastInputTick = r.tick
	stepFlagshipManual(flag0, &r.seats[0], r.world, models.NormalizeSPATuningConfig(r.config.Ruleset.Tuning), r.tick)
	if flag0.Vel.X != 0 {
		r.mu.Unlock()
		t.Fatalf("expected outward wall-normal velocity Vel.X=0 at left boundary, got %.3f", flag0.Vel.X)
	}
	r.mu.Unlock()
}

func TestAICommanderFlagshipNavTelemetryTriggers(t *testing.T) {
	cfg := testConfig()
	cfg.Units["flagship"] = models.SPAUnitConfig{
		UnitClass: "flagship", DisplayName: "Command Flagship", WeightClass: 9,
		IsBase: true, UnifiedVitals: true, IsCommandShip: true,
		AIBehavior: "flagship_hold", ProjType: "laser", CanFire: true,
		ShieldBase: 10000, HullBase: 14000, Speed: 1.8, TurnRate: 0.08,
		DamagePerShot: 55, MaxCooldown: 16, ProjectileSpeed: 24, ProjectileRange: 460, OptimalRange: 340,
		RallyAuraRadius: 320, IsEnabled: true,
	}

	r := NewArenaRoom("ai-nav-telemetry-room", "pve", cfg)
	r.mu.Lock()
	r.skirmishMode = SpacePiratesArena.SkirmishModeFlagshipBattle
	r.world.Env.Objects = nil
	r.configureAISeatWithCharacterLocked(0, "", 0, 0)
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)

	navCfg := models.AIFlagshipNavConfig{
		DefaultStance:               "hold",
		EvalIntervalSec:             0.5,
		MinHoldSec:                  1.0,
		EvadeShieldPct:              30,
		EvadeHullPct:                50,
		ReengageShieldPct:           70,
		SupportHarvesterUnderFire:   true,
		SupportMinFriendlyEscorts:   0,
		AdvanceFleetPowerRatio:      1.2,
		AdvanceEnemyFlagshipHullPct: 40,
		AdvanceAfterMatchSec:        90,
		HoldWhenEnemyInRange:        true,
	}
	r.seats[0].AIFlagshipNavConfig = &navCfg
	r.startMatchLocked()

	flag0 := r.units[r.seats[0].BaseUnitID]
	flag1 := r.units[r.seats[1].BaseUnitID]
	if flag0 == nil || flag1 == nil {
		r.mu.Unlock()
		t.Fatal("expected both AI flagships to spawn")
	}

	// 1. Starts in configured DefaultStance (Hold)
	if r.seats[0].FlagshipNavMode != SpacePiratesArena.FlagshipNavModeHold {
		r.mu.Unlock()
		t.Fatalf("expected initial Hold stance, got %v", r.seats[0].FlagshipNavMode)
	}

	// 2. Emergency EVADE interrupts immediately when shield <= 30% (even before evalIntervalSec)
	r.tick = 10
	flag0.UnifiedShield = 2500 // 25% <= 30%
	r.stepAIFlagshipNavLocked(0, &r.seats[0])
	if r.seats[0].FlagshipNavMode != SpacePiratesArena.FlagshipNavModeEvade {
		r.mu.Unlock()
		t.Fatalf("expected immediate emergency EVADE at 25%% shield, got %v", r.seats[0].FlagshipNavMode)
	}

	// 3. EVADE hysteresis keeps flagship in EVADE at 55% shield (< ReengageShieldPct 70%)
	r.tick = 200
	flag0.UnifiedShield = 5500 // 55%
	r.stepAIFlagshipNavLocked(0, &r.seats[0])
	if r.seats[0].FlagshipNavMode != SpacePiratesArena.FlagshipNavModeEvade {
		r.mu.Unlock()
		t.Fatalf("expected hysteresis to keep EVADE at 55%% shield (< 70%%), got %v", r.seats[0].FlagshipNavMode)
	}

	// 4. Shield recovers >= 70% + friendly harvester under fire -> switches to SUPPORT
	harv := r.spawnUnitLocked(0, "mining_barge", Vec2{X: 900, Y: 900}, 0, 0, false, "", "", 0)
	r.tick = 400
	flag0.UnifiedShield = 8000 // 80% >= 70%
	harv.LastAttackedTick = r.tick - 10
	r.stepAIFlagshipNavLocked(0, &r.seats[0])
	if r.seats[0].FlagshipNavMode != SpacePiratesArena.FlagshipNavModeSupport {
		r.mu.Unlock()
		t.Fatalf("expected SUPPORT when harvester is under fire, got %v", r.seats[0].FlagshipNavMode)
	}

	// 5. Harvester safe + enemy flagship hull <= 40% -> switches to ADVANCE after minHoldSec
	harv.LastAttackedTick = 0
	flag1.UnifiedHull = flag1.HullBase * 0.35 // 35% <= 40%
	r.tick = 600
	r.stepAIFlagshipNavLocked(0, &r.seats[0])
	if r.seats[0].FlagshipNavMode != SpacePiratesArena.FlagshipNavModeAdvance {
		r.mu.Unlock()
		t.Fatalf("expected ADVANCE when enemy flagship hull <= 40%%, got %v", r.seats[0].FlagshipNavMode)
	}

	// 6. Configurable evalIntervalSec gates non-emergency re-evaluation until NextNavEvalTick
	flag1.UnifiedHull = flag1.HullBase // 100%
	r.tick = 605                       // < NextNavEvalTick (600 + 30)
	r.stepAIFlagshipNavLocked(0, &r.seats[0])
	if r.seats[0].FlagshipNavMode != SpacePiratesArena.FlagshipNavModeAdvance {
		r.mu.Unlock()
		t.Fatalf("expected evalIntervalSec cadence to defer re-eval until tick 630, got %v", r.seats[0].FlagshipNavMode)
	}
	r.mu.Unlock()
}

func TestDeltaSnapshotSizeAndBroadcastDecoupling(t *testing.T) {
	cfg := testConfig()
	cfg.Ruleset.CountdownSec = 0
	cfg.Ruleset.Tuning.BroadcastHz = 20 // 3 ticks @ 60Hz

	r := NewArenaRoom("delta-size-room", "pve", cfg)
	r.mu.Lock()

	// Seed 12 env objects x 10 components each (8 static permanent landmarks + 4 drifting clusters)
	r.world.Env.Objects = nil
	var compSeq uint32 = 100
	for i := 0; i < 12; i++ {
		isStatic := i < 8
		obj := &envphysics.ActiveEnvObject{
			ID:             uint32(i + 1),
			BlueprintID:    i + 1,
			IsPermanent:    isStatic,
			ObjectType:     "asteroid_cluster",
			ObjectTypeCode: envphysics.ObjectTypeAsteroidCluster,
			Center:         envphysics.Vec2{X: float64(400 + i*180), Y: float64(400 + (i%3)*300)},
			BoundingRadius: 95,
			Components:     make([]*envphysics.EnvComponent, 0, 10),
		}
		if !isStatic {
			obj.Vel = envphysics.Vec2{X: 0.4, Y: -0.25}
			obj.SpinRate = 0.005
		}
		for c := 0; c < 10; c++ {
			compSeq++
			obj.Components = append(obj.Components, &envphysics.EnvComponent{
				ID:               compSeq,
				ObjectID:         obj.ID,
				Kind:             "resource_node",
				KindCode:         envphysics.KindResourceNode,
				LocalDX:          float64(c*12 - 50),
				LocalDY:          float64((c%3)*14 - 14),
				Pos:              envphysics.Vec2{X: obj.Center.X + float64(c*12-50), Y: obj.Center.Y},
				Radius:           22,
				IsNode:           c%2 == 0,
				ResourceEnumCode: 2,
				ColorHex:         "#d97706",
			})
		}
		r.world.Env.Objects = append(r.world.Env.Objects, obj)
	}

	r.configureAISeatWithCharacterLocked(0, "", 0, 0)
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.startMatchLocked()

	// Spawn 28 combat & harvester ships (+2 bases = 30 total units) and 30 active projectiles
	for i := 0; i < 24; i++ {
		seat := int8(i % 2)
		u := r.spawnUnitLocked(seat, "viper_interceptor", Vec2{X: 600 + float64(i*40), Y: 500 + float64((i%5)*60)}, 0, 0, i%4 == 0, "wedge", "skirmish_seek", 0)
		u.IsFiring = i%3 == 0
	}
	for i := 0; i < 4; i++ {
		u := r.spawnUnitLocked(int8(i%2), "mining_barge", Vec2{X: 900 + float64(i*90), Y: 900}, 0, 0, false, "", "harvester_gather_return", 0)
		u.AIState = "HARVEST"
		u.CargoHeld = 75
	}
	for i := 0; i < 30; i++ {
		r.projectiles = append(r.projectiles, &Projectile{
			ID:        "p" + string(rune('a'+i%26)),
			OwnerID:   "seat_0",
			SeatIndex: int8(i % 2),
			ProjType:  "torpedo",
			Pos:       Vec2{X: 1000 + float64(i*15), Y: 700},
			Vel:       Vec2{X: 12, Y: -4},
			Life:      40,
		})
	}

	fullPayload := r.encodeLocked()
	r.syncEnvIDsForFullLocked()
	newObjs, removedIDs := r.diffEnvObjectsLocked()
	deltaPayload := r.encodeDeltaLocked(newObjs, removedIDs)
	r.mu.Unlock()

	if len(fullPayload) < 10000 {
		t.Fatalf("expected Full Sync payload with 120 env components + 30 units + 30 projs to exceed 10 kB, got %d B", len(fullPayload))
	}
	if len(deltaPayload) > 3000 {
		t.Fatalf("expected lean Delta combat tick payload <= 3000 B, got %d B (Full=%d B)", len(deltaPayload), len(fullPayload))
	}

	// Verify Full Sync has unit_type_table & local_dx/local_dy
	fullSt := SpacePiratesArena.GetRootAsSPAServerState(fullPayload, 0)
	if fullSt.SnapshotKind() != SpacePiratesArena.SnapshotKindFull {
		t.Fatalf("expected Full snapshot_kind, got %v", fullSt.SnapshotKind())
	}
	if fullSt.UnitTypeTableLength() < 2 {
		t.Fatalf("expected populated unit_type_table in Full Sync, got %d", fullSt.UnitTypeTableLength())
	}

	// Verify Delta Sync contents: 30 compact_units, 30 compact_projectiles, 4 compact_seats, ONLY 4 moving env_poses, 0 env_objects
	deltaSt := SpacePiratesArena.GetRootAsSPAServerState(deltaPayload, 0)
	if deltaSt.SnapshotKind() != SpacePiratesArena.SnapshotKindDelta {
		t.Fatalf("expected Delta snapshot_kind, got %v", deltaSt.SnapshotKind())
	}
	if deltaSt.CompactUnitsLength() != 30 {
		t.Fatalf("expected 30 compact_units, got %d", deltaSt.CompactUnitsLength())
	}
	if deltaSt.CompactProjectilesLength() != 30 {
		t.Fatalf("expected 30 compact_projectiles, got %d", deltaSt.CompactProjectilesLength())
	}
	if deltaSt.CompactSeatsLength() != MaxSeats {
		t.Fatalf("expected %d compact_seats, got %d", MaxSeats, deltaSt.CompactSeatsLength())
	}
	if deltaSt.EnvPosesLength() != 4 {
		t.Fatalf("expected 4 moving env_poses (skipping 8 static landmarks), got %d", deltaSt.EnvPosesLength())
	}
	if deltaSt.EnvObjectsLength() != 0 {
		t.Fatalf("expected 0 env_objects on steady-state Delta, got %d", deltaSt.EnvObjectsLength())
	}

	// Verify dynamic floating env spawn/despawn diffing
	r.mu.Lock()
	r.world.Env.Objects = append(r.world.Env.Objects[1:], &envphysics.ActiveEnvObject{
		ID:             999,
		BlueprintID:    55,
		ObjectType:     "comet",
		ObjectTypeCode: envphysics.ObjectTypeComet,
		Center:         envphysics.Vec2{X: 100, Y: 200},
		Vel:            envphysics.Vec2{X: 3, Y: 1},
		BoundingRadius: 45,
	})
	newObjs2, removedIDs2 := r.diffEnvObjectsLocked()
	deltaMut := r.encodeDeltaLocked(newObjs2, removedIDs2)
	r.mu.Unlock()

	mutSt := SpacePiratesArena.GetRootAsSPAServerState(deltaMut, 0)
	if mutSt.EnvObjectsLength() != 1 || mutSt.RemovedEnvIdsLength() != 1 || mutSt.RemovedEnvIds(0) != 1 {
		t.Fatalf("expected 1 new env_object (id=999) and 1 removed_env_id (id=1), got new=%d removed=%d",
			mutSt.EnvObjectsLength(), mutSt.RemovedEnvIdsLength())
	}

	// Verify broadcast pacing (20Hz = 3 ticks) & stateDirty resetting ticksSinceBroadcast (zero double-frame spikes)
	client := &arenaClient{authPlayerID: 1, authUsername: "tester", notify: make(chan struct{}, 1)}
	r.mu.Lock()
	r.clients[client] = true
	r.mu.Unlock()

	r.stepTick() // Unsynced client gets Full Sync immediately
	p1, ok := client.popNextPayload()
	if !ok || SpacePiratesArena.GetRootAsSPAServerState(p1, 0).SnapshotKind() != SpacePiratesArena.SnapshotKindFull {
		t.Fatal("expected newly connected client to receive Full Sync on first broadcast")
	}

	// Simulate deploy stateDirty on tick +1 -> immediate Delta flush, then tick +2 and +3 must NOT broadcast (no back-to-back burst!)
	r.mu.Lock()
	r.stateDirty = true
	r.mu.Unlock()
	r.stepTick()
	p2, ok := client.popNextPayload()
	if !ok || SpacePiratesArena.GetRootAsSPAServerState(p2, 0).SnapshotKind() != SpacePiratesArena.SnapshotKindDelta {
		t.Fatal("expected immediate Delta flush after stateDirty deploy")
	}
	r.stepTick() // ticksSinceBroadcast=1 (<3) -> no broadcast
	if _, got := client.popNextPayload(); got {
		t.Fatal("expected no back-to-back broadcast 1 tick after stateDirty flush")
	}
	r.stepTick() // ticksSinceBroadcast=2 (<3) -> no broadcast
	if _, got := client.popNextPayload(); got {
		t.Fatal("expected no broadcast 2 ticks after stateDirty flush at 20Hz")
	}
	r.stepTick() // ticksSinceBroadcast=3 -> scheduled 20Hz Delta broadcast
	if _, got := client.popNextPayload(); !got {
		t.Fatal("expected scheduled 20Hz Delta broadcast 3 ticks after previous flush")
	}

	// Verify arenaClient never lets a routine Delta overwrite a queued Full Sync
	client.enqueue(fullPayload, 100, true, false)
	client.enqueue(deltaPayload, 101, false, false)
	first, ok1 := client.popNextPayload()
	second, ok2 := client.popNextPayload()
	if !ok1 || !ok2 ||
		SpacePiratesArena.GetRootAsSPAServerState(first, 0).SnapshotKind() != SpacePiratesArena.SnapshotKindFull ||
		SpacePiratesArena.GetRootAsSPAServerState(second, 0).SnapshotKind() != SpacePiratesArena.SnapshotKindDelta {
		t.Fatal("expected queued Full Sync to be delivered before subsequent Delta frame")
	}

	// Verify active high-RTT client (fresh SyncAck < 2s ago) stays on soft ~13Hz pacing instead of choking to 750ms probes,
	// while a silent/backgrounded client (lastAckAt >= 2s ago) engages the 750ms backpressure gate.
	client.recordAck(101)
	highRttTick := uint64(101) + 84 // ~1.4s RTT lead while actively acking
	client.enqueue(deltaPayload, highRttTick, false, false)
	if _, got, wait := client.popNextPayloadWithWait(); got || wait <= 0 || wait > softPacingInterval {
		t.Fatalf("expected active high-RTT client to return positive soft-pacing wait (<=%v), got ok=%v wait=%v", softPacingInterval, got, wait)
	}
	// Superseding a delta while intentionally paced must not inflate backpressure droppedFrames.
	if dropped, _ := client.enqueue(deltaPayload, highRttTick+3, false, false); dropped {
		t.Fatal("expected intentional soft-pacing replacement not to report backpressure drop")
	}
	client.mu.Lock()
	client.lastDeltaSentAt = time.Now().Add(-softPacingInterval - 5*time.Millisecond)
	client.mu.Unlock()
	if _, got := client.popNextPayload(); !got {
		t.Fatal("expected active high-RTT client to receive smooth soft-paced Delta after softPacingInterval")
	}
	// Overwriting an unpaced pending delta must still report dropped=true (true write backpressure).
	client.recordAck(highRttTick + 3)
	client.enqueue(deltaPayload, highRttTick+4, false, false)
	if dropped, _ := client.enqueue(deltaPayload, highRttTick+5, false, false); !dropped {
		t.Fatal("expected unpaced pendingDelta overwrite to report dropped=true")
	}
	_, _ = client.popNextPayload()

	// Simulate silent/backgrounded tab (no SyncAck for > ackLivenessTimeout) -> must engage 750ms probe gate
	client.mu.Lock()
	client.lastAckAt = time.Now().Add(-ackLivenessTimeout - 100*time.Millisecond)
	client.lastDeltaSentAt = time.Now().Add(-softPacingInterval - 5*time.Millisecond)
	client.mu.Unlock()
	client.enqueue(deltaPayload, 101+maxUnackedLeadTicks+5, false, false)
	if _, got := client.popNextPayload(); got {
		t.Fatal("expected silent/backgrounded client (>ackLivenessTimeout & >maxUnackedLeadTicks) to pause routine Delta pushes")
	}
	// Explicit tab-resume probe (ackTick=0) must flush latest held state immediately
	client.recordAck(0)
	if _, got := client.popNextPayload(); !got {
		t.Fatal("expected SyncAck(0) resume probe to flush held Delta frame immediately")
	}
	// Advancing ack within window restores full-rate Delta delivery
	client.mu.Lock()
	client.lastAckAt = time.Now().Add(-ackLivenessTimeout - 100*time.Millisecond)
	client.mu.Unlock()
	client.enqueue(deltaPayload, 200, false, false)
	if _, got := client.popNextPayload(); got {
		t.Fatal("expected routine Delta at tick 200 to remain gated while silent client lastAckTick=101")
	}
	client.recordAck(190)
	if _, got := client.popNextPayload(); !got {
		t.Fatal("expected SyncAck(190) to release gated Delta at tick 200")
	}
}

func TestUnitSizePxHitboxAndLaunchClearance(t *testing.T) {
	cfg := testConfig()
	baseCfg := cfg.Units["corner_base"]
	baseCfg.UnitSizePx = 200.0
	cfg.Units["corner_base"] = baseCfg

	viperCfg := cfg.Units["viper_interceptor"]
	viperCfg.UnitSizePx = 120.0
	cfg.Units["viper_interceptor"] = viperCfg

	r := NewArenaRoom("unit-size-px-room", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.world.Env.Objects = nil
	r.configureAISeatWithCharacterLocked(0, "", 0, 0)
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.startMatchLocked()

	base := r.units[r.seats[0].BaseUnitID]
	if base == nil {
		t.Fatal("expected seat 0 base to spawn")
	}
	wantBaseR := 200.0*FactionRingHalfFactor + BaseFactionRingPadPx
	if got := UnitHitboxRadius(base); math.Abs(got-wantBaseR) > 1e-6 {
		t.Fatalf("expected base outer-ring hitbox radius %.2f for 200px base, got %.2f", wantBaseR, got)
	}

	launchPt := r.launchPointForClassLocked(0, 0, 1, "viper_interceptor")
	viper := r.spawnUnitLocked(0, "viper_interceptor", launchPt, 0, 0, false, "", "skirmish_seek", 0)
	if viper == nil {
		t.Fatal("expected viper_interceptor to spawn")
	}
	wantShipR := 120.0*FactionRingHalfFactor + ShipFactionRingPadPx
	if got := UnitHitboxRadius(viper); math.Abs(got-wantShipR) > 1e-6 {
		t.Fatalf("expected viper outer-ring hitbox radius %.2f for 120px ship, got %.2f", wantShipR, got)
	}

	leader := &Unit{UnitType: "viper_interceptor", WeightClass: 1, UnitSizePx: 120.0, IsSquadLeader: true}
	wantLeaderR := 120.0*FactionRingHalfFactor + LeaderFactionRingPadPx
	if got := UnitHitboxRadius(leader); math.Abs(got-wantLeaderR) > 1e-6 {
		t.Fatalf("expected squad leader outer-ring hitbox radius %.2f, got %.2f", wantLeaderR, got)
	}

	sep := math.Hypot(viper.Pos.X-base.Pos.X, viper.Pos.Y-base.Pos.Y)
	if sep < wantBaseR+wantShipR {
		t.Fatalf("expected enlarged ship to launch clear of enlarged base (sep=%.1f < sumR=%.1f)", sep, wantBaseR+wantShipR)
	}

	// Zero UnitSizePx falls back cleanly to DefaultSPAUnitSizePx outer faction ring radius
	legacyShip := &Unit{UnitType: "viper_interceptor", WeightClass: 1}
	wantFallbackR := models.DefaultSPAUnitSizePx("viper_interceptor", false, 1)*FactionRingHalfFactor + ShipFactionRingPadPx
	if got := UnitHitboxRadius(legacyShip); math.Abs(got-wantFallbackR) > 1e-6 {
		t.Fatalf("expected fallback outer-ring radius %.2f, got %.2f", wantFallbackR, got)
	}
}

func TestPerUnitShieldRegenBaseFlagshipAndShips(t *testing.T) {
	cfg := testConfig()
	baseCfg := cfg.Units["corner_base"]
	baseCfg.ShieldRegenRate = 120.0
	baseCfg.ShieldRegenDelaySec = 1.0
	cfg.Units["corner_base"] = baseCfg

	cfg.Units["flagship"] = models.SPAUnitConfig{
		UnitClass: "flagship", DisplayName: "Flagship", WeightClass: 9,
		IsBase: true, UnifiedVitals: true, IsCommandShip: true,
		ShieldBase: 1000, HullBase: 2000, ShieldRegenRate: 60.0, ShieldRegenDelaySec: 2.0,
		Speed: 1.5, TurnRate: 0.05, AIBehavior: "flagship_hold", IsEnabled: true,
	}

	viperCfg := cfg.Units["viper_interceptor"]
	viperCfg.ShieldRegenRate = 30.0
	viperCfg.ShieldRegenDelaySec = 0.5
	cfg.Units["viper_interceptor"] = viperCfg

	r := NewArenaRoom("regen-test", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.world.Env.Objects = nil

	base := r.spawnUnitLocked(0, "corner_base", Vec2{X: 300, Y: 300}, 0, 0, false, "", "", 0)
	flag := r.spawnUnitLocked(1, "flagship", Vec2{X: 1800, Y: 1800}, 0, 0, false, "", "", 0)
	viper := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 600, Y: 600}, 0, 0, false, "", "skirmish_seek", 0)

	base.UnifiedShield = 500
	base.LastDamagedTick = 100
	flag.UnifiedShield = 500
	flag.LastDamagedTick = 100
	viper.Shields.Front = 50
	viper.LastDamagedTick = 100

	// At tick 130 (0.5s after damage): only viper (0.5s delay) should regen; base (1s) and flagship (2s) must wait
	stepUnitShieldRegen(base, 130)
	stepUnitShieldRegen(flag, 130)
	stepUnitShieldRegen(viper, 130)
	if base.UnifiedShield != 500 {
		t.Fatalf("expected base shield unchanged before 1s delay, got %.2f", base.UnifiedShield)
	}
	if flag.UnifiedShield != 500 {
		t.Fatalf("expected flagship shield unchanged before 2s delay, got %.2f", flag.UnifiedShield)
	}
	if math.Abs(viper.Shields.Front-50.5) > 1e-6 {
		t.Fatalf("expected viper front shield +0.5/tick (30/60), got %.4f", viper.Shields.Front)
	}

	// At tick 160 (1.0s): base regens +2.0/tick (120/60), flagship still waits for 2.0s delay
	stepUnitShieldRegen(base, 160)
	stepUnitShieldRegen(flag, 160)
	if math.Abs(base.UnifiedShield-502.0) > 1e-6 {
		t.Fatalf("expected base shield 502.0, got %.4f", base.UnifiedShield)
	}
	if flag.UnifiedShield != 500 {
		t.Fatalf("expected flagship shield still 500 before 2s delay, got %.4f", flag.UnifiedShield)
	}

	// At tick 220 (2.0s): flagship regens +1.0/tick (60/60)
	stepUnitShieldRegen(flag, 220)
	if math.Abs(flag.UnifiedShield-501.0) > 1e-6 {
		t.Fatalf("expected flagship shield 501.0, got %.4f", flag.UnifiedShield)
	}
}

func TestAegisRepairUnlimitedFiniteAndNoFlagshipHeal(t *testing.T) {
	cfg := testConfig()
	cfg.Units["aegis_repair"] = models.SPAUnitConfig{
		UnitClass: "aegis_repair", DisplayName: "Aegis Repair", WeightClass: 3,
		ShieldBase: 200, HullBase: 200, Speed: 2.0, TurnRate: 0.1,
		AIBehavior: "aegis_repair", RallyAuraRadius: 220,
		HealRatePerSec: 120.0, MaxHealSupply: -1.0, IsEnabled: true,
	}
	cfg.Units["flagship"] = models.SPAUnitConfig{
		UnitClass: "flagship", DisplayName: "Flagship", WeightClass: 9,
		IsBase: true, UnifiedVitals: true, IsCommandShip: true,
		ShieldBase: 1000, HullBase: 2000, Speed: 1.5, TurnRate: 0.05,
		AIBehavior: "flagship_hold", RallyAuraRadius: 0, IsEnabled: true,
	}

	r := NewArenaRoom("repair-test", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.world.Env.Objects = nil

	flag := r.spawnUnitLocked(0, "flagship", Vec2{X: 400, Y: 400}, 0, 0, false, "", "", 0)
	flag.UnifiedHull = 500
	flag.UnifiedShield = 200

	healer := r.spawnUnitLocked(0, "aegis_repair", Vec2{X: 450, Y: 400}, 0, 0, false, "", "aegis_repair", 0)
	if healer.RepairSupplyMax != -1 {
		t.Fatalf("expected unlimited repair supply (-1), got %.1f", healer.RepairSupplyMax)
	}

	// With only damaged Flagship present, Aegis Repair must NOT target or heal Flagship
	StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, 100, nil)
	if healer.RepairTargetID != "" || flag.UnifiedHull != 500 || flag.UnifiedShield != 200 {
		t.Fatalf("aegis_repair must not heal flagship: target=%q hull=%.1f shield=%.1f", healer.RepairTargetID, flag.UnifiedHull, flag.UnifiedShield)
	}

	// Add damaged non-base ally: unlimited Aegis heals 2.0 HP/tick (120/60) without depleting
	ally := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 480, Y: 400}, 0, 0, false, "", "skirmish_seek", 0)
	ally.Hull.Front = 50
	ally.Shields.Front = 50
	for i := uint64(0); i < 60; i++ {
		StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, 200+i, nil)
	}
	if ally.Hull.Front < ally.HullBase || ally.Shields.Front <= 50 {
		t.Fatalf("expected unlimited aegis_repair to restore hull first then shields, got hull=%.2f shield=%.2f", ally.Hull.Front, ally.Shields.Front)
	}
	if healer.AIState == "RESUPPLY" {
		t.Fatal("unlimited aegis_repair must never enter RESUPPLY")
	}

	// Finite MaxHealSupply depletes and triggers RESUPPLY (positioned away from home base)
	healer.Pos = Vec2{X: 1200, Y: 400}
	ally.Pos = Vec2{X: 1240, Y: 400}
	healer.MaxHealSupply = 5.0
	healer.RepairSupplyMax = 5.0
	healer.RepairSupply = 5.0
	ally.Hull.Front = 10
	for i := uint64(0); i < 10; i++ {
		StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, 300+i, nil)
	}
	if healer.RepairSupply != 0 || healer.AIState != "RESUPPLY" {
		t.Fatalf("expected finite aegis_repair to deplete to 0 and enter RESUPPLY, got supply=%.2f state=%s", healer.RepairSupply, healer.AIState)
	}
}

func TestFlagshipAuraHealsBothShieldAndHullWithSupplyControl(t *testing.T) {
	cfg := testConfig()
	cfg.Units["flagship"] = models.SPAUnitConfig{
		UnitClass: "flagship", DisplayName: "Flagship", WeightClass: 9,
		IsBase: true, UnifiedVitals: true, IsCommandShip: true,
		ShieldBase: 1000, HullBase: 2000, Speed: 0, TurnRate: 0.05,
		AIBehavior: "flagship_hold", RallyAuraRadius: 300,
		HealRatePerSec: 60.0, MaxHealSupply: -1.0, IsEnabled: true,
	}

	r := NewArenaRoom("flagship-heal-test", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.world.Env.Objects = nil

	flag := r.spawnUnitLocked(0, "flagship", Vec2{X: 500, Y: 500}, 0, 0, false, "", "", 0)
	ally := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 560, Y: 500}, 0, 0, false, "", "skirmish_seek", 0)
	ally.Hull.Front = ally.HullBase - 5     // 5 missing hull
	ally.Shields.Front = ally.ShieldBase - 10 // 10 missing shield

	// Run 10 ticks at 60 HP/s = 1.0 HP/tick -> restores all 5 hull + 5 shield
	for i := uint64(0); i < 10; i++ {
		StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, 100+i, nil)
	}
	if math.Abs(ally.Hull.Front-ally.HullBase) > 1e-6 || math.Abs(ally.Shields.Front-(ally.ShieldBase-5.0)) > 1e-6 {
		t.Fatalf("expected flagship aura to heal hull (%.1f) and shield (%.1f), got hull=%.2f shield=%.2f", ally.HullBase, ally.ShieldBase-5.0, ally.Hull.Front, ally.Shields.Front)
	}

	// Now test finite max healing on flagship
	flag.RepairSupplyMax = 2.0
	flag.RepairSupply = 2.0
	ally.Shields.Front = ally.ShieldBase - 20
	for i := uint64(0); i < 10; i++ {
		StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, 200+i, nil)
	}
	if math.Abs(ally.Shields.Front-(ally.ShieldBase-18.0)) > 1e-6 || flag.RepairSupply != 0 {
		t.Fatalf("expected finite flagship heal supply (2.0) to cap healing at %.1f, got shield=%.2f supply=%.2f", ally.ShieldBase-18.0, ally.Shields.Front, flag.RepairSupply)
	}
}

func TestArmorMitigationAndShieldPenetration(t *testing.T) {
	u := &Unit{
		ID:            "test-ship",
		ShieldBase:    100,
		HullBase:      100,
		Shields:       NewUniformVitals(100),
		Hull:          NewUniformVitals(100),
		ExtendedStats: models.SPAUnitExtendedStats{ArmorMitigation: 0.5},
	}
	// 40 damage with 0.25 shield penetration -> 30 to shield, 10 direct to hull mitigated by 50% -> 5 hull dmg
	ApplyDamageWithPenetration(u, Vec2{X: 100, Y: 0}, 40.0, 0.25, 10)
	if math.Abs(u.Shields.Front-70.0) > 1e-6 || math.Abs(u.Hull.Front-95.0) > 1e-6 {
		t.Fatalf("expected shield=70, hull=95, got shield=%.2f hull=%.2f", u.Shields.Front, u.Hull.Front)
	}
}

func TestCompactProjectileKindsParity(t *testing.T) {
	cases := []struct {
		projType string
		want     SpacePiratesArena.ProjKind
	}{
		{"laser", SpacePiratesArena.ProjKindLaser},
		{"torpedo", SpacePiratesArena.ProjKindTorpedo},
		{"cryo", SpacePiratesArena.ProjKindCryo},
		{"railgun", SpacePiratesArena.ProjKindRailgun},
		{"rotary", SpacePiratesArena.ProjKindRotary},
		{"ion", SpacePiratesArena.ProjKindIon},
	}

	cfg := testConfig()
	r := NewArenaRoom("proj-kind-room", "pve", cfg)
	r.mu.Lock()
	for i, tc := range cases {
		if got := projKindToFB(tc.projType); got != tc.want {
			r.mu.Unlock()
			t.Fatalf("projKindToFB(%q) = %v, want %v", tc.projType, got, tc.want)
		}
		r.projectiles = append(r.projectiles, &Projectile{
			ID:        "p-" + tc.projType,
			SeatIndex: 0,
			ProjType:  tc.projType,
			Pos:       Vec2{X: float64(100 + i*20), Y: 200},
			Vel:       Vec2{X: 10, Y: 0},
			Life:      30,
		})
	}
	deltaBytes := r.encodeDeltaLocked(nil, nil)
	r.mu.Unlock()

	deltaSt := SpacePiratesArena.GetRootAsSPAServerState(deltaBytes, 0)
	if deltaSt.CompactProjectilesLength() != len(cases) {
		t.Fatalf("expected %d compact_projectiles, got %d", len(cases), deltaSt.CompactProjectilesLength())
	}
	seen := make(map[SpacePiratesArena.ProjKind]bool, len(cases))
	var cp SpacePiratesArena.SPACompactProjectile
	for i := 0; i < deltaSt.CompactProjectilesLength(); i++ {
		deltaSt.CompactProjectiles(&cp, i)
		seen[cp.ProjKind()] = true
	}
	for _, tc := range cases {
		if !seen[tc.want] {
			t.Fatalf("missing compact ProjKind %v (%q) in delta snapshot", tc.want, tc.projType)
		}
	}
}

func TestAblativePlatingAndArmorHardness(t *testing.T) {
	u := &Unit{
		ID:                "armored-ship",
		ShieldBase:        0,
		HullBase:          100,
		Shields:           NewUniformVitals(0),
		Hull:              NewUniformVitals(100),
		AblativeRemaining: 25,
		ExtendedStats: models.SPAUnitExtendedStats{
			ArmorMitigation:           0.5,
			ArmorHardnessRating:       4.0,
			AblativePlatingDurability: 25,
		},
	}
	// Hit 1: 20 raw dmg -> fully absorbed by 25 ablative (5 ablative left, 0 hull dmg)
	ApplyDamageWithPenetration(u, Vec2{X: 100, Y: 0}, 20.0, 0, 1)
	if math.Abs(u.AblativeRemaining-5.0) > 1e-6 || math.Abs(u.Hull.Front-100.0) > 1e-6 {
		t.Fatalf("hit 1 expected ablative=5 hull=100, got ablative=%.2f hull=%.2f", u.AblativeRemaining, u.Hull.Front)
	}
	// Hit 2: 25 raw dmg -> 5 absorbed by ablative, 20 remaining * (1 - 0.5) = 10 - 4 hardness = 6 hull dmg
	ApplyDamageWithPenetration(u, Vec2{X: 100, Y: 0}, 25.0, 0, 2)
	if math.Abs(u.AblativeRemaining) > 1e-6 || math.Abs(u.Hull.Front-94.0) > 1e-6 {
		t.Fatalf("hit 2 expected ablative=0 hull=94, got ablative=%.2f hull=%.2f", u.AblativeRemaining, u.Hull.Front)
	}
	// Hit 3: tiny 2 raw dmg -> 1.0 after mitigation - 4 hardness, floored at 1.0 dmg -> hull=93
	ApplyDamageWithPenetration(u, Vec2{X: 100, Y: 0}, 2.0, 0, 3)
	if math.Abs(u.Hull.Front-93.0) > 1e-6 {
		t.Fatalf("hit 3 expected floor 1 dmg -> hull=93, got hull=%.2f", u.Hull.Front)
	}
}

func TestThermalOverheatFiniteAmmoAndInterlock(t *testing.T) {
	cfg := testConfig()
	shooterCfg := cfg.Units["viper_interceptor"]
	shooterCfg.MaxCooldown = 30 // 0.5s per shot
	shooterCfg.MaxAmmo = 3
	shooterCfg.ExtendedStats.SustainedFireLimitSeconds = 1.0   // 60 ticks -> overheat after 2 shots
	shooterCfg.ExtendedStats.BarrelCoolingDurationSeconds = 0.5 // 30 ticks forced cool
	shooterCfg.ExtendedStats.FrontQuadrantWeaponInterlock = true
	cfg.Units["viper_interceptor"] = shooterCfg

	r := NewArenaRoom("phase3a-room", "pve", cfg)
	r.mu.Lock()
	u := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 400, Y: 400}, 0, 0, false, "", "skirmish_seek", 0)
	u.Cooldown = 0
	u.IsFiring = true

	// Shot 1 (SustainedFireTicks = 30, Ammo = 2)
	r.stepWeaponsLocked()
	if len(r.projectiles) != 1 || u.AmmoRemaining != 2 || u.ThermalCoolTicks != 0 {
		r.mu.Unlock()
		t.Fatalf("shot 1 unexpected state: projs=%d ammo=%d cool=%d", len(r.projectiles), u.AmmoRemaining, u.ThermalCoolTicks)
	}

	// Advance cooldown 30 ticks then fire shot 2 -> triggers thermal overheat (30 ticks)
	u.Cooldown = 0
	u.IsFiring = true
	r.stepWeaponsLocked()
	if len(r.projectiles) != 2 || u.AmmoRemaining != 1 || u.ThermalCoolTicks != 30 {
		r.mu.Unlock()
		t.Fatalf("shot 2 expected overheat cool=30 ammo=1, got projs=%d ammo=%d cool=%d", len(r.projectiles), u.AmmoRemaining, u.ThermalCoolTicks)
	}

	// While overheated, weapons must not fire even if cooldown is 0
	u.Cooldown = 0
	u.IsFiring = true
	r.stepWeaponsLocked()
	if len(r.projectiles) != 2 || u.ThermalCoolTicks != 29 {
		r.mu.Unlock()
		t.Fatalf("expected overheat suppression, got projs=%d cool=%d", len(r.projectiles), u.ThermalCoolTicks)
	}

	// Clear overheat, damage bow hull below 25% -> front weapon interlock blocks shot 3
	u.ThermalCoolTicks = 0
	u.Cooldown = 0
	u.Hull.Front = u.HullBase * 0.2
	u.IsFiring = true
	r.stepWeaponsLocked()
	if len(r.projectiles) != 2 {
		r.mu.Unlock()
		t.Fatalf("expected front weapon interlock to suppress firing, got projs=%d", len(r.projectiles))
	}

	// Repair bow hull -> shot 3 fires and depletes ammo to 0; shot 4 blocked by empty ammo
	u.Hull.Front = u.HullBase
	u.Cooldown = 0
	u.IsFiring = true
	r.stepWeaponsLocked()
	if len(r.projectiles) != 3 || u.AmmoRemaining != 0 {
		r.mu.Unlock()
		t.Fatalf("expected shot 3 to deplete ammo, got projs=%d ammo=%d", len(r.projectiles), u.AmmoRemaining)
	}
	u.Cooldown = 0
	u.IsFiring = true
	r.stepWeaponsLocked()
	if len(r.projectiles) != 3 {
		r.mu.Unlock()
		t.Fatalf("expected empty ammo to suppress shot 4, got projs=%d", len(r.projectiles))
	}
	r.mu.Unlock()
}

func TestProjectileHomingTracking(t *testing.T) {
	cfg := testConfig()
	r := NewArenaRoom("homing-room", "pve", cfg)
	r.mu.Lock()
	tgt := r.spawnUnitLocked(1, "viper_interceptor", Vec2{X: 300, Y: 500}, 0, 0, false, "", "skirmish_seek", 0)
	p := &Projectile{
		ID:               "homing-1",
		SeatIndex:        0,
		ProjType:         "torpedo",
		Pos:              Vec2{X: 300, Y: 300},
		PrevPos:          Vec2{X: 300, Y: 300},
		Vel:              Vec2{X: 10, Y: 0}, // Initially pointing +X while target is +Y
		Life:             30,
		TargetUnitID:     tgt.ID,
		TrackingTurnRate: 0.1,
	}
	r.projectiles = []*Projectile{p}
	r.stepProjectilesLocked()
	r.mu.Unlock()

	if p.Vel.Y <= 0 {
		t.Fatalf("expected homing projectile to turn toward +Y target, got vel=(%.3f, %.3f)", p.Vel.X, p.Vel.Y)
	}
	spd := math.Hypot(p.Vel.X, p.Vel.Y)
	if math.Abs(spd-10.0) > 1e-4 {
		t.Fatalf("expected homing projectile speed preserved at 10.0, got %.4f", spd)
	}
}

func TestShieldGatedStealthDecloakAndRadarDetection(t *testing.T) {
	cfg := testConfig()
	cloakCfg := cfg.Units["viper_interceptor"]
	cloakCfg.ExtendedStats.ShieldGatedStealthThreshold = 0.5
	cloakCfg.ExtendedStats.DecloakOnActionFlag = true
	cloakCfg.ExtendedStats.StealthRecoveryDelaySeconds = 2.0 // 120 ticks
	cloakCfg.ExtendedStats.RadarCrossSection = 0.5
	cfg.Units["viper_interceptor"] = cloakCfg

	r := NewArenaRoom("stealth-room", "pve", cfg)
	r.mu.Lock()
	r.tick = 100
	u := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 500, Y: 500}, 0, 0, false, "", "skirmish_seek", 0)

	// Full shields >= 0.5 threshold -> active cloak engages outside nebula
	StepUnitEnvPhysics(u, r.world, r.tick)
	if !u.IsStealthed {
		r.mu.Unlock()
		t.Fatalf("expected shield-gated stealth to activate at full shields")
	}

	// Firing triggers DecloakOnActionFlag for 120 ticks
	u.Cooldown = 0
	u.IsFiring = true
	r.stepWeaponsLocked()
	if u.IsStealthed || u.DecloakedUntilTick != 220 {
		r.mu.Unlock()
		t.Fatalf("expected decloak until tick 220, got stealthed=%v until=%d", u.IsStealthed, u.DecloakedUntilTick)
	}
	// Still decloaked at tick 150
	StepUnitEnvPhysics(u, r.world, 150)
	if u.IsStealthed {
		r.mu.Unlock()
		t.Fatalf("expected unit to remain decloaked at tick 150")
	}
	// Recloaks at tick 220
	StepUnitEnvPhysics(u, r.world, 220)
	if !u.IsStealthed {
		r.mu.Unlock()
		t.Fatalf("expected unit to recloak at tick 220")
	}

	// Radar detection: RCS=0.5 halves sensor detection range; RadarImmunityActive forces visual-only flush
	seeker := r.spawnUnitLocked(1, "viper_interceptor", Vec2{X: 700, Y: 500}, 0, 0, false, "", "skirmish_seek", 0)
	seeker.ExtendedStats.SensorRange = 600
	seeker.ExtendedStats.VisionRange = 300
	seeker.ExtendedStats.SensorResolutionTier = 1
	// Distance = 200px; RCS=0.5 -> detect range = 600 * 0.5 * 0.5 = 150px -> cannot acquire at 200px
	if canAcquireStealthed(seeker, u) {
		r.mu.Unlock()
		t.Fatalf("expected low-RCS stealthed unit at 200px to evade 150px detection range")
	}
	// Boost sensor tier to 5 (+48% bonus -> 222px) -> can acquire
	seeker.ExtendedStats.SensorResolutionTier = 5
	if !canAcquireStealthed(seeker, u) {
		r.mu.Unlock()
		t.Fatalf("expected high sensor resolution tier to acquire low-RCS stealthed unit")
	}
	// Enable RadarImmunityActive -> drops to VisionRange*0.4 = 120px -> cannot acquire at 200px
	u.ExtendedStats.RadarImmunityActive = true
	if canAcquireStealthed(seeker, u) {
		r.mu.Unlock()
		t.Fatalf("expected RadarImmunityActive to block radar acquisition beyond visual range")
	}
	r.mu.Unlock()
}

func TestRangeCapsAggroWeightAndRetreatMorale(t *testing.T) {
	cfg := testConfig()
	sniperCfg := cfg.Units["viper_interceptor"]
	sniperCfg.ProjectileRange = 700
	sniperCfg.ProjectileSpeed = 20
	sniperCfg.ExtendedStats.EngagementRangeCap = 300
	sniperCfg.ExtendedStats.MaxRange = 400
	sniperCfg.ExtendedStats.RetreatMoraleThreshold = 0.4
	cfg.Units["viper_interceptor"] = sniperCfg

	r := NewArenaRoom("phase3b-ai-room", "pve", cfg)
	r.mu.Lock()
	base0 := r.spawnUnitLocked(0, "corner_base", Vec2{X: 200, Y: 200}, 0, 0, false, "", "base_point_defense", 0)
	u := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 900, Y: 900}, 0, 0, false, "", "skirmish_seek", 0)

	// EngagementRangeCap caps effective firing range to 300px
	if got := unitEffectiveFireRange(u); math.Abs(got-300.0) > 1e-6 {
		r.mu.Unlock()
		t.Fatalf("expected effective fire range 300, got %.1f", got)
	}
	// MaxRange caps ballistic projectile life to ceil(400/20)=20 ticks
	u.Cooldown = 0
	u.IsFiring = true
	r.stepWeaponsLocked()
	if len(r.projectiles) != 1 || r.projectiles[0].Life != 20 {
		r.mu.Unlock()
		t.Fatalf("expected MaxRange=400 to yield projectile life=20, got projs=%d life=%d", len(r.projectiles), r.projectiles[0].Life)
	}

	// AggroThreatWeight: further high-threat unit beats closer normal unit
	lowThreat := r.spawnUnitLocked(1, "viper_interceptor", Vec2{X: 1100, Y: 900}, 0, 0, false, "", "skirmish_seek", 0)
	lowThreat.ExtendedStats.AggroThreatWeight = 1.0
	highThreat := r.spawnUnitLocked(1, "viper_interceptor", Vec2{X: 1250, Y: 900}, 0, 0, false, "", "skirmish_seek", 0)
	highThreat.ExtendedStats.AggroThreatWeight = 3.0

	var bySeat [MaxSeats][]*Unit
	bySeat[0] = []*Unit{base0, u}
	bySeat[1] = []*Unit{lowThreat, highThreat}
	var bases [MaxSeats]*Unit
	bases[0] = base0
	picked := selectHostileTarget(u, "skirmish_seek", bases, &bySeat, &r.seats, r.world)
	if picked == nil || picked.ID != highThreat.ID {
		r.mu.Unlock()
		t.Fatalf("expected high AggroThreatWeight target to win selection, got %v", picked)
	}

	// RetreatMoraleThreshold: hull at 30% (<= 40%) triggers RETREAT toward friendly base
	u.Hull = NewUniformVitals(u.HullBase * 0.3)
	stepCombatUnitAI(u, nil, nil, bases, r.units, &bySeat, &r.seats, r.world, cfg.Ruleset.Tuning, r.tick)
	if u.AIState != "RETREAT" {
		r.mu.Unlock()
		t.Fatalf("expected damaged combat ship to enter RETREAT state, got %q", u.AIState)
	}
	r.mu.Unlock()
}

func TestFlightKinematicsDriftBrakingAndPropulsionPenalties(t *testing.T) {
	tuning := models.DefaultSPATuningConfig()

	// 1. IsStationaryAfterDeployment locks velocity and speed scale to 0
	turret := &Unit{
		Speed: 3.0,
		Vel:   Vec2{X: 2.0, Y: 1.0},
		ExtendedStats: models.SPAUnitExtendedStats{
			IsStationaryAfterDeployment: true,
		},
	}
	if s := unitEnvSpeedScale(turret, nil, tuning); s != 0 {
		t.Fatalf("expected stationary unit speed scale=0, got %.3f", s)
	}
	applyDecoupledThrust(turret, 0, 3.0)
	if turret.Vel.X != 0 || turret.Vel.Y != 0 {
		t.Fatalf("expected stationary unit vel=(0,0), got (%.2f, %.2f)", turret.Vel.X, turret.Vel.Y)
	}

	// 2. RearHullBoostScalingEnabled + AftQuadrantPropulsionPenalty reduce speed when rear hull is damaged
	ship := &Unit{
		HullBase:     100,
		Hull:         NewUniformVitals(100),
		EnvDragScale: 1.0,
		ExtendedStats: models.SPAUnitExtendedStats{
			RearHullBoostScalingEnabled:  true,
			AftQuadrantPropulsionPenalty: true,
		},
	}
	fullScale := unitEnvSpeedScale(ship, nil, tuning)
	ship.Hull.Rear = 20 // 20% rear hull
	damagedScale := unitEnvSpeedScale(ship, nil, tuning)
	if math.Abs(fullScale-1.0) > 1e-6 || damagedScale >= 0.7 {
		t.Fatalf("expected rear hull damage to reduce speed scale from 1.0, got full=%.3f damaged=%.3f", fullScale, damagedScale)
	}

	// 3. DriftCoefficient slows velocity responsiveness compared to grip=0
	gripShip := &Unit{Angle: 0, ExtendedStats: models.DefaultSPAUnitExtendedStats()}
	driftShip := &Unit{Angle: 0, ExtendedStats: models.DefaultSPAUnitExtendedStats()}
	driftShip.ExtendedStats.DriftCoefficient = 0.9
	applyDecoupledThrust(gripShip, 0, 4.0)
	applyDecoupledThrust(driftShip, 0, 4.0)
	if driftShip.Vel.X >= gripShip.Vel.X*0.5 {
		t.Fatalf("expected high drift ship to accelerate more gradually than grip ship: grip=%.3f drift=%.3f", gripShip.Vel.X, driftShip.Vel.X)
	}

	// 4. ReverseThrustPower boosts retrograde velocity when backing away
	slowRev := &Unit{Angle: 0, ExtendedStats: models.DefaultSPAUnitExtendedStats()}
	slowRev.ExtendedStats.ReverseThrustPower = 0.5
	fastRev := &Unit{Angle: 0, ExtendedStats: models.DefaultSPAUnitExtendedStats()}
	fastRev.ExtendedStats.ReverseThrustPower = 1.5
	applyDecoupledThrust(slowRev, math.Pi, 4.0)
	applyDecoupledThrust(fastRev, math.Pi, 4.0)
	if math.Abs(fastRev.Vel.X) <= math.Abs(slowRev.Vel.X) {
		t.Fatalf("expected higher ReverseThrustPower to produce faster retrograde thrust: fast=%.3f slow=%.3f", fastRev.Vel.X, slowRev.Vel.X)
	}

	// 5. BrakingThrustPower decelerates faster at station-keeping arrival
	weakBrake := &Unit{Pos: Vec2{X: 100, Y: 100}, Vel: Vec2{X: 10, Y: 0}, ExtendedStats: models.DefaultSPAUnitExtendedStats()}
	weakBrake.ExtendedStats.BrakingThrustPower = 0.5
	strongBrake := &Unit{Pos: Vec2{X: 100, Y: 100}, Vel: Vec2{X: 10, Y: 0}, ExtendedStats: models.DefaultSPAUnitExtendedStats()}
	strongBrake.ExtendedStats.BrakingThrustPower = 4.0
	moveTowardsPointDecoupled(weakBrake, Vec2{X: 100, Y: 100}, 4.0, 20.0, true, nil)
	moveTowardsPointDecoupled(strongBrake, Vec2{X: 100, Y: 100}, 4.0, 20.0, true, nil)
	if strongBrake.Vel.X >= weakBrake.Vel.X {
		t.Fatalf("expected higher BrakingThrustPower to decelerate faster: strong=%.3f weak=%.3f", strongBrake.Vel.X, weakBrake.Vel.X)
	}
}

func TestHardUnitNonOverlapAndShieldRingHitbox(t *testing.T) {
	r := newStartedRoom(t)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.world.Env.Objects = nil

	// 1. Dense coincident cluster of 8 ships separates cleanly with full outer-ring clearance
	center := Vec2{X: 1200, Y: 1200}
	cluster := make([]*Unit, 0, 8)
	for i := 0; i < 8; i++ {
		u := r.spawnUnitLocked(0, "viper_interceptor", center, 0, 0, i == 0, "wedge", "skirmish_seek", i)
		u.Vel = Vec2{X: 3.0, Y: 0}
		cluster = append(cluster, u)
	}
	for tick := 0; tick < 3; tick++ {
		r.resolveSeparationLocked()
	}
	for i := 0; i < len(cluster); i++ {
		for j := i + 1; j < len(cluster); j++ {
			minD := UnitHitboxRadius(cluster[i]) + UnitHitboxRadius(cluster[j])
			d := math.Hypot(cluster[j].Pos.X-cluster[i].Pos.X, cluster[j].Pos.Y-cluster[i].Pos.Y)
			if d < minD-0.5 {
				t.Fatalf("cluster units %d and %d overlapped after separation: d=%.2f < minD=%.2f", i, j, d, minD)
			}
		}
	}

	// 2. Stationary base stays immovable while overlapping ship is pushed cleanly outside base ring
	base := r.units[r.seats[0].BaseUnitID]
	origBasePos := base.Pos
	ship := r.spawnUnitLocked(0, "mining_barge", Vec2{X: base.Pos.X + 10, Y: base.Pos.Y}, 0, 0, false, "", "harvester_gather_return", 0)
	ship.Vel = Vec2{X: -4.0, Y: 0}
	r.resolveSeparationLocked()
	if base.Pos != origBasePos {
		t.Fatalf("stationary base moved during separation: %+v -> %+v", origBasePos, base.Pos)
	}
	baseMinD := UnitHitboxRadius(base) + UnitHitboxRadius(ship)
	if d := math.Hypot(ship.Pos.X-base.Pos.X, ship.Pos.Y-base.Pos.Y); d < baseMinD-0.5 {
		t.Fatalf("ship still overlaps base outer ring: d=%.2f < minD=%.2f", d, baseMinD)
	}
	if ship.Vel.X < -1e-6 {
		t.Fatalf("inward normal velocity into base should be cancelled, got vx=%.3f", ship.Vel.X)
	}

	// 3. Mobile Flagship vs Flagship collides and separates 50/50 instead of passing through
	flagA := &Unit{SeqID: 9001, ID: "flagA", UnitType: "flagship", SeatIndex: 0, WeightClass: 10, UnitSizePx: 90, IsBase: true, Speed: 1.5, Pos: Vec2{X: 1600, Y: 800}}
	flagB := &Unit{SeqID: 9002, ID: "flagB", UnitType: "flagship", SeatIndex: 3, WeightClass: 10, UnitSizePx: 90, IsBase: true, Speed: 1.5, Pos: Vec2{X: 1620, Y: 800}}
	r.units[flagA.ID] = flagA
	r.units[flagB.ID] = flagB
	r.resolveSeparationLocked()
	flagMinD := UnitHitboxRadius(flagA) + UnitHitboxRadius(flagB)
	if d := math.Hypot(flagB.Pos.X-flagA.Pos.X, flagB.Pos.Y-flagA.Pos.Y); d < flagMinD-0.5 {
		t.Fatalf("mobile flagships still overlap: d=%.2f < minD=%.2f", d, flagMinD)
	}

	// 4. Outer-ring hitbox persists for projectile hits even after shields are broken (0 shield)
	target := r.spawnUnitLocked(3, "viper_interceptor", Vec2{X: 1800, Y: 1400}, 0, 0, false, "", "skirmish_seek", 0)
	target.Shields = QuadrantVitals{} // shields completely broken
	r.resolveSeparationLocked()       // refreshes unitsBySeatScratch
	ringR := UnitHitboxRadius(target)
	// Fire a projectile grazing inside the outer ring (well outside old 18px inner hull)
	r.projectiles = append(r.projectiles, &Projectile{
		ID:            "p-ring-hit",
		SeatIndex:     0,
		ShooterUnitID: "a1",
		ProjType:      "laser",
		Pos:           Vec2{X: target.Pos.X - 10, Y: target.Pos.Y + ringR - 2.0},
		PrevPos:       Vec2{X: target.Pos.X - 10, Y: target.Pos.Y + ringR - 2.0},
		Vel:           Vec2{X: 20, Y: 0},
		Life:          10,
		Damage:        25,
	})
	hullBefore := target.Hull.Front + target.Hull.Rear + target.Hull.Port + target.Hull.Starboard
	r.stepProjectilesLocked()
	hullAfter := target.Hull.Front + target.Hull.Rear + target.Hull.Port + target.Hull.Starboard
	if hullAfter >= hullBefore {
		t.Fatalf("expected projectile grazing outer ring (r=%.2f) to hit unit even with broken shields", ringR)
	}

	// 5. Back-to-back squad deployments launch clear of each other with zero overlap
	r.seats[0].ResourceCurrent = 5000
	if !r.deploySquadLocked(0, 1) || !r.deploySquadLocked(0, 1) {
		t.Fatal("expected two consecutive squad deployments to succeed")
	}
	var deployed []*Unit
	for _, u := range r.units {
		if u.SeatIndex == 0 && u.SquadID > 0 {
			deployed = append(deployed, u)
		}
	}
	for i := 0; i < len(deployed); i++ {
		for j := i + 1; j < len(deployed); j++ {
			minD := UnitHitboxRadius(deployed[i]) + UnitHitboxRadius(deployed[j])
			d := math.Hypot(deployed[j].Pos.X-deployed[i].Pos.X, deployed[j].Pos.Y-deployed[i].Pos.Y)
			if d < minD-0.5 {
				t.Fatalf("newly deployed squad units %s and %s spawned overlapping: d=%.2f < minD=%.2f", deployed[i].ID, deployed[j].ID, d, minD)
			}
		}
	}
}

func TestFlagshipAvoidsSpinningAndParksInCover(t *testing.T) {
	cfg := testConfig()
	cfg.Units["flagship"] = models.SPAUnitConfig{
		UnitClass: "flagship", DisplayName: "Slow Turn Flagship", WeightClass: 9,
		IsBase: true, UnifiedVitals: true, IsCommandShip: true,
		AIBehavior: "flagship_hold", ProjType: "laser", CanFire: true,
		ShieldBase: 10000, HullBase: 14000, Speed: 2.2, TurnRate: 0.03, // large turning radius if coupled!
		DamagePerShot: 55, MaxCooldown: 16, ProjectileSpeed: 24, ProjectileRange: 460, OptimalRange: 340,
		RallyAuraRadius: 320, IsEnabled: true,
	}

	r := NewArenaRoom("flagship-nospin", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.skirmishMode = SpacePiratesArena.SkirmishModeFlagshipBattle
	r.world.Env.Objects = []*envphysics.ActiveEnvObject{
		{
			ID:             8101,
			IsPermanent:    true,
			ObjectType:     "mineral_planetoid",
			Center:         envphysics.Vec2{X: 1100, Y: 900},
			BoundingRadius: 90,
			Physics:        models.EnvPhysicsProfile{ProjectileBehavior: "block"},
			Components: []*envphysics.EnvComponent{
				{ID: 8102, ObjectID: 8101, Kind: "solid_core", Pos: envphysics.Vec2{X: 1100, Y: 900}, Radius: 90},
			},
		},
	}
	r.world.Env.SeatAnchors = map[int]models.MapSeatAnchor{
		0: {SeatIndex: 0, PosX: 1100, PosY: 700},
		1: {SeatIndex: 1, PosX: 1550, PosY: 900},
	}
	r.enforceMapSeatMaskLocked()
	r.configureAISeatWithCharacterLocked(0, "", 0, 0)
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.startMatchLocked()

	flag0 := r.units[r.seats[0].BaseUnitID]
	flag1 := r.units[r.seats[1].BaseUnitID]
	flag0.Pos = Vec2{X: 1100, Y: 700}
	flag0.Angle = 0 // facing away from west cover pocket
	flag1.Pos = Vec2{X: 1550, Y: 900}
	r.seats[0].FlagshipNavMode = SpacePiratesArena.FlagshipNavModeEvade
	r.seats[1].FlagshipNavMode = SpacePiratesArena.FlagshipNavModeHold

	// Run 260 ticks: slow-turn flagship must glide smoothly behind cover and come to rest without spinning
	totalAbsYaw := 0.0
	prevAngle := flag0.Angle
	for step := 0; step < 260; step++ {
		r.tick++
		r.seats[0].FlagshipNavMode = SpacePiratesArena.FlagshipNavModeEvade
		r.seats[1].FlagshipNavMode = SpacePiratesArena.FlagshipNavModeHold
		StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)
		StepUnitEnvPhysics(flag0, r.world, r.tick)
		totalAbsYaw += math.Abs(normalizeAngle(flag0.Angle - prevAngle))
		prevAngle = flag0.Angle
	}

	if r.world.HasLineOfSight(flag0.Pos, flag1.Pos) {
		t.Fatalf("expected EVADE flagship to park out of enemy LOS behind cover, pos=%+v", flag0.Pos)
	}
	if spd := math.Hypot(flag0.Vel.X, flag0.Vel.Y); spd > 0.35 {
		t.Fatalf("expected EVADE flagship to settle cleanly in cover pocket instead of orbiting, speed=%.2f pos=%+v", spd, flag0.Pos)
	}
	if totalAbsYaw > 4.0*math.Pi {
		t.Fatalf("expected EVADE flagship not to spin in circles (totalAbsYaw=%.2f rad)", totalAbsYaw)
	}
}

func TestMultiRayObstacleAvoidanceClearsClusterAndGasGiant(t *testing.T) {
	cfg := testConfig()
	r := NewArenaRoom("nav-avoid-room", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.configureAISeatWithCharacterLocked(0, "", 0, 0)
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.startMatchLocked()

	// Place a multi-rock asteroid cluster AND a lethal gas giant directly between ship and destination
	r.world.Env.Objects = []*envphysics.ActiveEnvObject{
		{
			ID:             8201,
			IsPermanent:    true,
			ObjectType:     "asteroid_cluster",
			Center:         envphysics.Vec2{X: 1150, Y: 900},
			BoundingRadius: 150,
			Physics:        models.EnvPhysicsProfile{ProjectileBehavior: "block"},
			Components: []*envphysics.EnvComponent{
				{ID: 8202, ObjectID: 8201, Kind: "solid_rock", Pos: envphysics.Vec2{X: 1150, Y: 840}, Radius: 55},
				{ID: 8203, ObjectID: 8201, Kind: "solid_rock", Pos: envphysics.Vec2{X: 1150, Y: 960}, Radius: 55},
				{ID: 8204, ObjectID: 8201, Kind: "solid_rock", Pos: envphysics.Vec2{X: 1210, Y: 900}, Radius: 50},
			},
		},
		{
			ID:             8205,
			IsPermanent:    true,
			ObjectType:     "gas_giant",
			Center:         envphysics.Vec2{X: 1680, Y: 900},
			BoundingRadius: 140,
			Physics:        models.EnvPhysicsProfile{DeepDotDPS: 40},
			Components: []*envphysics.EnvComponent{
				{ID: 8206, ObjectID: 8205, Kind: "gas_core", Pos: envphysics.Vec2{X: 1680, Y: 900}, Radius: 55},
				{ID: 8207, ObjectID: 8205, Kind: "gas_deep", Pos: envphysics.Vec2{X: 1680, Y: 900}, Radius: 110, InnerRadius: 55},
			},
		},
	}

	ship := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 800, Y: 900}, 0, 0, false, "", "skirmish_seek", 0)
	dest := Vec2{X: 2150, Y: 900}

	for step := 0; step < 520; step++ {
		r.tick++
		if evade, urgent := ComputeHazardAvoidanceVector(ship, r.world); urgent {
			evAng := math.Atan2(evade.Y, evade.X)
			ship.Angle = rotateTowards(ship.Angle, evAng, ship.TurnRate*1.4)
			applyDecoupledThrust(ship, evAng, ship.Speed)
		} else {
			moveTowardsPointDecoupled(ship, dest, ship.Speed, 30.0, true, r.world)
		}
		clampUnitPos(ship, r.world)
		if StepUnitEnvPhysics(ship, r.world, r.tick) {
			t.Fatalf("ship died to gas giant core at step=%d pos=%+v", step, ship.Pos)
		}
		if math.Hypot(ship.Pos.X-dest.X, ship.Pos.Y-dest.Y) <= 55.0 {
			return
		}
	}
	t.Fatalf("ship failed to navigate around cluster + gas giant to dest=%+v, stalled at pos=%+v", dest, ship.Pos)
}

func TestHarvestersDistributeAcrossMultipleNodesAndAvoidThreat(t *testing.T) {
	cfg := testConfig()
	r := NewArenaRoom("harv-spread-room", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.configureAISeatWithCharacterLocked(0, "", 0, 0)
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.startMatchLocked()

	// 3 separate asteroid clusters with identical ore nodes at different map positions
	r.world.Env.Objects = []*envphysics.ActiveEnvObject{
		{
			ID: 8301, IsPermanent: true, ObjectType: "asteroid_cluster", Center: envphysics.Vec2{X: 900, Y: 550}, BoundingRadius: 60,
			Components: []*envphysics.EnvComponent{
				{ID: 8311, ObjectID: 8301, Kind: "resource_node", Pos: envphysics.Vec2{X: 900, Y: 550}, Radius: 24, IsNode: true, ResourceKey: "ore", ResourceEnumCode: 1},
			},
		},
		{
			ID: 8302, IsPermanent: true, ObjectType: "asteroid_cluster", Center: envphysics.Vec2{X: 980, Y: 900}, BoundingRadius: 60,
			Components: []*envphysics.EnvComponent{
				{ID: 8312, ObjectID: 8302, Kind: "resource_node", Pos: envphysics.Vec2{X: 980, Y: 900}, Radius: 24, IsNode: true, ResourceKey: "ore", ResourceEnumCode: 1},
			},
		},
		{
			ID: 8303, IsPermanent: true, ObjectType: "asteroid_cluster", Center: envphysics.Vec2{X: 950, Y: 1250}, BoundingRadius: 60,
			Components: []*envphysics.EnvComponent{
				{ID: 8313, ObjectID: 8303, Kind: "resource_node", Pos: envphysics.Vec2{X: 950, Y: 1250}, Radius: 24, IsNode: true, ResourceKey: "ore", ResourceEnumCode: 1},
			},
		},
	}

	// Spawn 3 harvesters at the exact same start bay coordinates
	h1 := r.spawnUnitLocked(0, "mining_barge", Vec2{X: 320, Y: 320}, 0, 0, false, "", "", 0)
	h2 := r.spawnUnitLocked(0, "mining_barge", Vec2{X: 350, Y: 320}, 0, 0, false, "", "", 0)
	h3 := r.spawnUnitLocked(0, "mining_barge", Vec2{X: 380, Y: 320}, 0, 0, false, "", "", 0)

	r.tick++
	StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)

	distinct := map[uint32]bool{h1.TargetNodeID: true, h2.TargetNodeID: true, h3.TargetNodeID: true}
	delete(distinct, 0)
	if len(distinct) != 3 {
		t.Fatalf("expected 3 simultaneous harvesters to fan out across 3 distinct nodes, got [%d, %d, %d]", h1.TargetNodeID, h2.TargetNodeID, h3.TargetNodeID)
	}

	// Now camp enemy ships directly on node 8311; a fresh harvester should prefer an uncontested node
	r.spawnUnitLocked(1, "viper_interceptor", Vec2{X: 910, Y: 550}, 0, 0, false, "", "skirmish_seek", 0)
	r.spawnUnitLocked(1, "viper_interceptor", Vec2{X: 890, Y: 560}, 0, 0, false, "", "skirmish_seek", 0)
	h1.IsDestroyed = true
	h2.IsDestroyed = true
	h3.IsDestroyed = true
	hSafe := r.spawnUnitLocked(0, "mining_barge", Vec2{X: 820, Y: 560}, 0, 0, false, "", "", 0)
	r.tick++
	StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)
	if hSafe.TargetNodeID == 8311 {
		t.Fatalf("expected harvester to divert away from enemy-camped node 8311, but chose %d", hSafe.TargetNodeID)
	}
}

func TestSquadLeaderPromotionAndLeashHysteresis(t *testing.T) {
	cfg := testConfig()
	r := NewArenaRoom("squad-cohesion-room", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.configureAISeatWithCharacterLocked(0, "", 0, 0)
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.startMatchLocked()

	// Spawn a 3-ship squad: light leader + heavy wingman + light wingman
	sqID := int32(77)
	lead := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 800, Y: 800}, sqID, 0, true, "wedge", "skirmish_seek", 0)
	heavy := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 740, Y: 840}, sqID, 0, false, "wedge", "skirmish_seek", 1)
	wing := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 740, Y: 760}, sqID, 0, false, "wedge", "skirmish_seek", 2)
	heavy.WeightClass = 4
	wing.WeightClass = 1

	// Kill leader and run cleanupDestroyedLocked -> heavy wingman must be promoted & wing compacted to SlotOffset=1
	lead.IsDestroyed = true
	r.cleanupDestroyedLocked()
	if !heavy.IsSquadLeader || heavy.SlotOffset != 0 {
		t.Fatalf("expected heavier surviving wingman to be promoted to Squad Leader (IsSquadLeader=%v, SlotOffset=%d)", heavy.IsSquadLeader, heavy.SlotOffset)
	}
	if wing.IsSquadLeader || wing.SlotOffset != 1 {
		t.Fatalf("expected remaining wingman to stay follower with compacted SlotOffset=1 (IsSquadLeader=%v, SlotOffset=%d)", wing.IsSquadLeader, wing.SlotOffset)
	}

	// Leash hysteresis: place wing beyond maxLeash -> enters Reforming=true; move just inside maxLeash -> MUST stay Reforming=true until inside 0.62*maxLeash
	r.spawnUnitLocked(1, "viper_interceptor", Vec2{X: 1600, Y: 800}, 0, 0, false, "", "skirmish_seek", 0)
	maxLeash := models.NormalizeSPATuningConfig(r.config.Ruleset.Tuning).SquadLeashRadius * 1.45
	formPt := computeFormationSlot(heavy, wing, wing.Formation, wing.SlotOffset)
	wing.Pos = Vec2{X: formPt.X - (maxLeash + 40.0), Y: formPt.Y}
	r.tick++
	StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)
	if !wing.Reforming || wing.AIState != "FORM" {
		t.Fatalf("expected wingman beyond maxLeash to enter Reforming/FORM, got Reforming=%v state=%s", wing.Reforming, wing.AIState)
	}

	// Place at 0.85 * maxLeash (inside maxLeash, outside 0.62*maxLeash) -> hysteresis keeps FORM (no boundary rubber-banding)
	formPt = computeFormationSlot(heavy, wing, wing.Formation, wing.SlotOffset)
	wing.Pos = Vec2{X: formPt.X - maxLeash*0.85, Y: formPt.Y}
	r.tick++
	StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)
	if !wing.Reforming || wing.AIState != "FORM" {
		t.Fatalf("expected leash hysteresis to hold Reforming/FORM at 0.85*maxLeash, got Reforming=%v state=%s", wing.Reforming, wing.AIState)
	}

	// Place at 0.40 * maxLeash -> exits Reforming cleanly
	formPt = computeFormationSlot(heavy, wing, wing.Formation, wing.SlotOffset)
	wing.Pos = Vec2{X: formPt.X - maxLeash*0.40, Y: formPt.Y}
	r.tick++
	StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)
	if wing.Reforming {
		t.Fatalf("expected wingman inside 0.62*maxLeash to exit Reforming, still Reforming=true")
	}
}

func TestCombatSquadsSpreadTargetsAndEscortsAcrossMap(t *testing.T) {
	cfg := testConfig()
	r := NewArenaRoom("combat-spread-room", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.world.Env.Objects = nil
	r.configureAISeatWithCharacterLocked(0, "", 0, 0)
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.startMatchLocked()

	// 2 enemy harvesters in opposite lanes (north vs south)
	enemyH1 := r.spawnUnitLocked(1, "mining_barge", Vec2{X: 1600, Y: 400}, 0, 0, false, "", "", 0)
	enemyH2 := r.spawnUnitLocked(1, "mining_barge", Vec2{X: 1600, Y: 1400}, 0, 0, false, "", "", 0)
	enemyH1.CargoHeld = 60
	enemyH2.CargoHeld = 60

	// 2 friendly raiding squad leaders starting at the same mid-west point
	raidLead1 := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 1000, Y: 900}, 101, 0, true, "wedge", "raid_harvesters", 0)
	raidLead2 := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 1000, Y: 940}, 102, 0, true, "wedge", "raid_harvesters", 0)

	// 2 friendly harvesters on opposite lanes + 2 friendly escort squad leaders
	allyH1 := r.spawnUnitLocked(0, "mining_barge", Vec2{X: 700, Y: 350}, 0, 0, false, "", "", 0)
	allyH2 := r.spawnUnitLocked(0, "mining_barge", Vec2{X: 700, Y: 1450}, 0, 0, false, "", "", 0)
	allyH1.CargoHeld = 50
	allyH2.CargoHeld = 50
	escort1 := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 600, Y: 900}, 201, 0, true, "guard", "escort_harvesters", 0)
	escort2 := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 600, Y: 940}, 202, 0, true, "guard", "escort_harvesters", 0)

	r.tick++
	StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)

	if raidLead1.CachedTargetID == "" || raidLead2.CachedTargetID == "" || raidLead1.CachedTargetID == raidLead2.CachedTargetID {
		t.Fatalf("expected 2 raiding squads to split across the 2 enemy harvesters, got [%s, %s]", raidLead1.CachedTargetID, raidLead2.CachedTargetID)
	}

	// Verify escort1 and escort2 moved toward opposite lanes (one north Vel.Y < 0, one south Vel.Y > 0)
	if (escort1.Vel.Y >= 0 && escort2.Vel.Y >= 0) || (escort1.Vel.Y <= 0 && escort2.Vel.Y <= 0) {
		t.Fatalf("expected 2 escort squads to split toward opposite friendly harvesters, got Vel.Y=[%.2f, %.2f]", escort1.Vel.Y, escort2.Vel.Y)
	}
}

func TestFlagshipInitializesUnifiedVitalsEvenWhenConfigFlagFalse(t *testing.T) {
	cfg := testConfig()
	cfg.Units["flagship"] = models.SPAUnitConfig{
		UnitClass: "flagship", DisplayName: "Command Flagship", WeightClass: 9,
		IsBase: false, UnifiedVitals: false, IsCommandShip: true, // simulates DB row missing unified_vitals=true
		AIBehavior: "flagship_hold", ProjType: "laser", CanFire: true,
		ShieldBase: 10000, HullBase: 14000, Speed: 1.65, TurnRate: 0.045,
		DamagePerShot: 55, MaxCooldown: 16, ProjectileSpeed: 24, ProjectileRange: 460, OptimalRange: 340,
		RallyAuraRadius: 320, IsEnabled: true,
	}

	r := NewArenaRoom("flagship-vitals-init", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.skirmishMode = SpacePiratesArena.SkirmishModeFlagshipBattle
	r.configureAISeatWithCharacterLocked(0, "", 0, 0)
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.startMatchLocked()

	flag0 := r.units[r.seats[0].BaseUnitID]
	if flag0 == nil {
		t.Fatal("expected seat 0 flagship to spawn")
	}
	if !flag0.UnifiedVitals || flag0.UnifiedShield != 10000 || flag0.UnifiedHull != 14000 {
		t.Fatalf("expected flagship to spawn with full unified vitals (10000/14000), got unified=%v shield=%.1f hull=%.1f",
			flag0.UnifiedVitals, flag0.UnifiedShield, flag0.UnifiedHull)
	}
}

func TestIdleEmptyRoomAutoReaper(t *testing.T) {
	roomID := "idle-reap-test-room"
	r := NewArenaRoom(roomID, "pve", testConfig())
	roomsMu.Lock()
	activeRooms[roomID] = r
	roomsMu.Unlock()
	defer func() {
		roomsMu.Lock()
		delete(activeRooms, roomID)
		roomsMu.Unlock()
	}()

	// Advance emptyTicks to 1 tick below threshold: must NOT reap yet
	r.mu.Lock()
	r.emptyTicks = idleEmptyRoomMaxTicks - 2
	r.mu.Unlock()
	r.stepTick()
	if r.stopped {
		t.Fatal("expected room not to reap before reaching idleEmptyRoomMaxTicks")
	}

	// Next tick crosses threshold: room must stop and remove itself from activeRooms
	r.stepTick()
	if !r.stopped {
		t.Fatal("expected idle 0-client room to stop after reaching idleEmptyRoomMaxTicks")
	}
	roomsMu.Lock()
	_, stillRegistered := activeRooms[roomID]
	roomsMu.Unlock()
	if stillRegistered {
		t.Fatal("expected reaped room to be removed from activeRooms registry")
	}
}

func TestHarvesterFillsToCapacityWithoutEarlyDetach(t *testing.T) {
	cfg := testConfig()
	cfg.Ruleset.Tuning.HarvesterRetreatShieldPct = 0.85 // even if legacy tuning is high, global rule ignores it
	cfg.Resources = map[string]models.SPAResource{
		"ore": {
			ResourceKey: "ore", EnumCode: 1, DisplayName: "Raw Ore", Tier: "common",
			HarvesterUnitClass: "mining_barge", YieldPerSec: 120, SpawnWeight: 50,
		},
	}

	r := NewArenaRoom("harv-full-fill", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.configureAISeatWithCharacterLocked(0, "", 0, 0)
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.startMatchLocked()

	r.world.Env.Objects = []*envphysics.ActiveEnvObject{
		{
			ID: 9401, IsPermanent: true, ObjectType: "asteroid_cluster", Center: envphysics.Vec2{X: 900, Y: 900}, BoundingRadius: 60,
			Components: []*envphysics.EnvComponent{
				{ID: 9402, ObjectID: 9401, Kind: "resource_node", Pos: envphysics.Vec2{X: 900, Y: 900}, Radius: 24, IsNode: true, ResourceKey: "ore", ResourceEnumCode: 1},
			},
		},
	}

	harv := r.spawnUnitLocked(0, "mining_barge", Vec2{X: 950, Y: 900}, 0, 0, false, "", "", 0)
	harv.CargoHeld = 100 // ~45% full (out of 220)
	harv.AIState = "HARVEST"
	harv.TargetNodeID = 9402
	harv.TargetClusterID = 9401
	harv.Shields = NewUniformVitals(10) // critically low shields (< 0.85)
	harv.LastAttackedTick = r.tick
	// Drop a tempting cargo pod nearby while actively harvesting
	r.world.SpawnCargoDrop(Vec2{X: 1120, Y: 900}, 80, "ore", SpacePiratesArena.ResourceTypeOre, 1, 600)

	// Must stay attached in HARVEST until CargoHeld reaches full CargoCapacity (220)
	for step := 0; step < 40; step++ {
		r.tick++
		harv.LastAttackedTick = r.tick
		StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)
		if harv.CargoHeld < harv.CargoCapacity && harv.AIState != "HARVEST" {
			t.Fatalf("harvester detached early at step=%d cargo=%d/%d state=%s", step, harv.CargoHeld, harv.CargoCapacity, harv.AIState)
		}
	}

	// Continue stepping until full -> must transition cleanly to RETURN at 220/220
	for step := 0; step < 300 && harv.AIState != "RETURN"; step++ {
		r.tick++
		StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)
	}
	if harv.AIState != "RETURN" || harv.CargoHeld != harv.CargoCapacity {
		t.Fatalf("expected harvester to fill to %d and switch to RETURN, got cargo=%d state=%s", harv.CargoCapacity, harv.CargoHeld, harv.AIState)
	}
}

func TestFriendlyUnitsYieldCorridorToReturningHarvester(t *testing.T) {
	cfg := testConfig()
	r := NewArenaRoom("harv-yield-room", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.world.Env.Objects = nil
	r.configureAISeatWithCharacterLocked(0, "", 0, 0)
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.startMatchLocked()

	base0 := r.units[r.seats[0].BaseUnitID]
	base0.Pos = Vec2{X: 400, Y: 900}

	// Returning harvester approaching base0 from the east along Y=900
	harv := r.spawnUnitLocked(0, "mining_barge", Vec2{X: 820, Y: 900}, 0, 0, false, "", "", 0)
	harv.CargoHeld = harv.CargoCapacity
	harv.AIState = "RETURN"
	harv.Angle = math.Pi

	// Park a dense wall of heavy friendly ships directly between harvester and base0
	blockers := []*Unit{
		r.spawnUnitLocked(0, "torpedo_bomber", Vec2{X: 620, Y: 900}, 0, 0, false, "", "skirmish_seek", 0),
		r.spawnUnitLocked(0, "torpedo_bomber", Vec2{X: 620, Y: 840}, 0, 0, false, "", "skirmish_seek", 0),
		r.spawnUnitLocked(0, "torpedo_bomber", Vec2{X: 620, Y: 960}, 0, 0, false, "", "skirmish_seek", 0),
		r.spawnUnitLocked(0, "torpedo_bomber", Vec2{X: 540, Y: 900}, 0, 0, false, "", "skirmish_seek", 0),
	}
	// Remove enemy base so blockers have no target and would otherwise just sit/cluster
	delete(r.units, r.seats[1].BaseUnitID)

	delivered := false
	for step := 0; step < 260; step++ {
		r.tick++
		for _, b := range blockers {
			// Simulate braking/hovering combat ships parked near flagship
			b.Vel = Vec2{}
		}
		StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, func(seatIdx int8, amount int32, stolen bool, resType SpacePiratesArena.ResourceType, pos Vec2) {
			if seatIdx == 0 && amount >= harv.CargoCapacity {
				delivered = true
			}
		})
		r.resolveSeparationLocked()
		if delivered || harv.CargoHeld == 0 {
			delivered = true
			break
		}
	}
	if !delivered {
		t.Fatalf("expected returning harvester to pass through yielding friendly cluster and deliver, stalled at pos=%+v (base=%+v)", harv.Pos, base0.Pos)
	}
}

func TestRaidHarvestersInterdictBetweenHarvesterAndEnemyBase(t *testing.T) {
	cfg := testConfig()
	r := NewArenaRoom("raid-interdict-room", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.world.Env.Objects = nil
	r.configureAISeatWithCharacterLocked(0, "", 0, 0)
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.startMatchLocked()

	enemyBase := r.units[r.seats[1].BaseUnitID]
	enemyBase.Pos = Vec2{X: 2000, Y: 900}

	// Enemy harvester sits west of its base at X=1400, Y=900
	enemyHarv := r.spawnUnitLocked(1, "mining_barge", Vec2{X: 1400, Y: 900}, 0, 0, false, "", "", 0)
	enemyHarv.CargoHeld = 120
	enemyHarv.AIState = "RETURN"
	enemyHarv.ShieldBase = 50000
	enemyHarv.Shields = NewUniformVitals(50000)

	// Raider spawns behind the enemy harvester (west at X=1150, Y=860) and must maneuver
	// between enemyHarv (X=1400) and enemyBase (X=2000)
	raider := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 1150, Y: 860}, 55, 0, true, "wedge", "raid_harvesters", 0)
	raider.CachedTargetID = enemyHarv.ID
	raider.NextTargetEvalTick = 999999

	for step := 0; step < 180; step++ {
		r.tick++
		enemyHarv.Pos = Vec2{X: 1400, Y: 900} // hold steady during interdiction positioning check
		enemyHarv.Vel = Vec2{X: 1.5, Y: 0}
		enemyHarv.AIState = "RETURN"
		StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)
		r.resolveSeparationLocked()
	}

	if raider.Pos.X <= enemyHarv.Pos.X+20 || raider.Pos.X >= enemyBase.Pos.X-20 {
		t.Fatalf("expected raid_harvesters unit to position between enemy harvester (X=%.1f) and enemy base (X=%.1f), got pos=%+v state=%s",
			enemyHarv.Pos.X, enemyBase.Pos.X, raider.Pos, raider.AIState)
	}
	if math.Abs(raider.Pos.Y-900) > 120 {
		t.Fatalf("expected raid_harvesters unit aligned along the return lane (Y≈900), got pos=%+v", raider.Pos)
	}
}

func TestAICommanderOnlyDeploysMatchingHarvestersOutsideOpeningSequence(t *testing.T) {
	cfg := testConfig()
	cfg.Units["grav_extractor"] = models.SPAUnitConfig{
		UnitClass: "grav_extractor", WeightClass: 2, ResourceCost: 110, IsHarvester: true,
		CargoCapacity: 220, HarvestRatePerSec: 32,
		AIBehavior: "harvester_gather_return", ProjType: "laser",
		ShieldBase: 165, HullBase: 200, Speed: 2.15, TurnRate: 0.085, MaxCooldown: 60, IsEnabled: true,
	}
	cfg.Resources = map[string]models.SPAResource{
		"ore": {
			ResourceKey: "ore", EnumCode: 1, DisplayName: "Raw Ore", Tier: "common",
			HarvesterUnitClass: "mining_barge", YieldPerSec: 32, SpawnWeight: 50,
		},
		"graviton_core": {
			ResourceKey: "graviton_core", EnumCode: 5, DisplayName: "Graviton Core", Tier: "rare",
			HarvesterUnitClass: "grav_extractor", YieldPerSec: 44, SpawnWeight: 15,
		},
	}

	r := NewArenaRoom("ai-node-harv-room", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.configureAISeatWithCharacterLocked(0, "", 0, 0)
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.startMatchLocked()

	// Only a grav_extractor squad and a viper combat squad are configured; NO graviton_core node exists (only ore)
	r.world.Env.Objects = []*envphysics.ActiveEnvObject{
		{
			ID: 9601, IsPermanent: true, ObjectType: "asteroid_cluster", Center: envphysics.Vec2{X: 1000, Y: 1000}, BoundingRadius: 60,
			Components: []*envphysics.EnvComponent{
				{ID: 9602, ObjectID: 9601, Kind: "resource_node", Pos: envphysics.Vec2{X: 1000, Y: 1000}, Radius: 24, IsNode: true, ResourceKey: "ore", ResourceEnumCode: 1},
			},
		},
	}

	seat := &r.seats[0]
	seat.ResourceCurrent = 2000
	seat.Loadout.Squads = []models.SPASquadComp{
		{ID: 1, Name: "Grav Rig", Formation: "guard", Doctrine: "harvesting_loop", Units: []string{"grav_extractor"}},
		{ID: 2, Name: "Ore Barge", Formation: "guard", Doctrine: "harvesting_loop", Units: []string{"mining_barge"}},
		{ID: 3, Name: "Viper Wing", Formation: "wedge", Doctrine: "nearest_threat", Units: []string{"viper_interceptor"}},
	}

	// 1. No opening sequence: EconomySquadID=1 (grav_extractor) must be skipped because only ore exists; deploys mining_barge instead
	prof := models.DefaultAIDeployProfile()
	prof.OpeningSequence = nil
	prof.EconomySquadID = 1
	prof.MinHarvesters = 2
	prof.MaxHarvesters = 3
	prof.EmergencyReserveDollars = 0
	prof.SquadWeights = [8]int{10, 10, 10}
	r.decideAIDeploy(0, prof)
	for _, u := range r.units {
		if u.SeatIndex == 0 && u.UnitType == "grav_extractor" {
			t.Fatal("AI must not deploy grav_extractor when no graviton_core node is present")
		}
	}
	_, harvs := r.countSeatUnits(0)
	if harvs != 1 {
		t.Fatalf("expected AI to deploy matching mining_barge squad instead, got harvs=%d", harvs)
	}

	// 2. Remove all resource nodes: AI must skip both harvester squads and fall through to combat squad
	r.world.Env.Objects = nil
	seat.DeployCooldown = 0
	r.decideAIDeploy(0, prof)
	_, harvsAfter := r.countSeatUnits(0)
	if harvsAfter != 1 {
		t.Fatalf("expected AI to skip all harvester squads when zero nodes exist, got harvs=%d", harvsAfter)
	}
	vipers := 0
	for _, u := range r.units {
		if u.SeatIndex == 0 && u.UnitType == "viper_interceptor" {
			vipers++
		}
	}
	if vipers != 1 {
		t.Fatalf("expected AI to fall through to deploying viper_interceptor combat squad, got vipers=%d", vipers)
	}

	// 3. Scripted opening sequence must ALSO skip Squad 1 (grav_extractor) when zero nodes & zero cargo drops exist
	prof.OpeningSequence = []int{1}
	seat.AIOpeningIndex = 0
	seat.DeployCooldown = 0
	r.decideAIDeploy(0, prof)
	gravs := 0
	for _, u := range r.units {
		if u.SeatIndex == 0 && u.UnitType == "grav_extractor" {
			gravs++
		}
	}
	if gravs != 0 || seat.AIOpeningIndex != 1 {
		t.Fatalf("expected scripted opening sequence to skip grav_extractor with zero nodes/cargo, got gravs=%d idx=%d", gravs, seat.AIOpeningIndex)
	}

	// 4. Urgent base-under-attack override must also refuse unmatched harvester squads
	if base := r.units[seat.BaseUnitID]; base != nil {
		base.LastDamagedTick = r.tick
	}
	prof.DefenseSquadID = 1
	seat.DeployCooldown = 0
	r.decideAIDeploy(0, prof)
	for _, u := range r.units {
		if u.SeatIndex == 0 && u.UnitType == "grav_extractor" {
			t.Fatal("expected urgent base defense to refuse grav_extractor with zero nodes/cargo")
		}
	}

	// 5. Once a live cargo drop appears (even with zero resource nodes), AI may deploy Squad 1 to collect it
	if base := r.units[seat.BaseUnitID]; base != nil {
		base.LastDamagedTick = 0
	}
	prof.DefenseSquadID = 0
	r.world.SpawnCargoDrop(Vec2{X: 1200, Y: 900}, 250, "", SpacePiratesArena.ResourceTypeNone, 1, 600)
	prof.OpeningSequence = []int{1}
	seat.AIOpeningIndex = 0
	seat.DeployCooldown = 0
	r.decideAIDeploy(0, prof)
	gravsWithCargo := 0
	for _, u := range r.units {
		if u.SeatIndex == 0 && u.UnitType == "grav_extractor" {
			gravsWithCargo++
		}
	}
	if gravsWithCargo != 1 {
		t.Fatalf("expected AI to deploy grav_extractor when live cargo drop exists, got gravs=%d", gravsWithCargo)
	}
}

func TestHarvesterAStarPicksShorterSideAroundPlanetAndAvoidsDogfightAndCongestion(t *testing.T) {
	cfg := testConfig()
	cfg.Ruleset.ArenaWidth = 2800
	cfg.Ruleset.ArenaHeight = 1400
	r := NewArenaRoom("harv-astar-room", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.configureAISeatWithCharacterLocked(0, "", 0, 0)
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.startMatchLocked()

	// 1. Shorter side around an asymmetric planet wall (wall extends far south, short gap to the north)
	r.world.Env.Objects = []*envphysics.ActiveEnvObject{
		{
			ID: 9701, IsPermanent: true, ObjectType: "mineral_planetoid", Center: envphysics.Vec2{X: 1200, Y: 900}, BoundingRadius: 280,
			Physics: models.EnvPhysicsProfile{ProjectileBehavior: "block"},
			Components: []*envphysics.EnvComponent{
				{ID: 9702, ObjectID: 9701, Kind: "solid_core", Pos: envphysics.Vec2{X: 1200, Y: 680}, Radius: 120},
				{ID: 9703, ObjectID: 9701, Kind: "solid_core", Pos: envphysics.Vec2{X: 1200, Y: 920}, Radius: 150},
				{ID: 9704, ObjectID: 9701, Kind: "solid_core", Pos: envphysics.Vec2{X: 1200, Y: 1140}, Radius: 120},
			},
		},
	}
	harv := r.spawnUnitLocked(0, "mining_barge", Vec2{X: 700, Y: 620}, 0, 0, false, "", "", 0)
	dest := Vec2{X: 1750, Y: 620}
	var unitsBySeat [MaxSeats][]*Unit
	for _, u := range r.units {
		if u != nil && !u.IsDestroyed {
			unitsBySeat[u.SeatIndex] = append(unitsBySeat[u.SeatIndex], u)
		}
	}
	nav := &harvesterNavCache{world: r.world, unitsBySeat: &unitsBySeat}
	path := nav.findPath(harv, dest)
	if len(path) < 2 {
		t.Fatalf("expected multi-waypoint path around planet wall, got %+v", path)
	}
	minY := 1e9
	for _, pt := range path[:len(path)-1] {
		if pt.Y < minY {
			minY = pt.Y
		}
	}
	if minY >= 560 {
		t.Fatalf("expected A* to choose the shorter north route around planet wall (minY < 560), got path=%+v", path)
	}

	// 2. Active enemy dogfight directly on the straight line (Y=700) -> route must detour cleanly away from Y=700
	r.world.Env.Objects = nil
	r.units = map[string]*Unit{harv.ID: harv}
	harv.Pos = Vec2{X: 500, Y: 700}
	for k := 0; k < 4; k++ {
		e := r.spawnUnitLocked(1, "viper_interceptor", Vec2{X: 1150 + float64(k)*35, Y: 700}, 0, 0, false, "", "skirmish_seek", 0)
		e.WeightClass = 3
	}
	unitsBySeat = [MaxSeats][]*Unit{}
	for _, u := range r.units {
		unitsBySeat[u.SeatIndex] = append(unitsBySeat[u.SeatIndex], u)
	}
	nav = &harvesterNavCache{world: r.world, unitsBySeat: &unitsBySeat}
	pathFight := nav.findPath(harv, Vec2{X: 1900, Y: 700})
	maxDev := 0.0
	for _, pt := range pathFight {
		if d := math.Abs(pt.Y - 700); d > maxDev {
			maxDev = d
		}
	}
	if maxDev < 220 {
		t.Fatalf("expected A* to detour around dogfight at Y=700 (maxDev >= 220), got maxDev=%.1f path=%+v", maxDev, pathFight)
	}

	// 3. Heavy friendly congestion on the direct line -> route detours to open parallel lane
	r.units = map[string]*Unit{harv.ID: harv}
	for k := 0; k < 6; k++ {
		r.spawnUnitLocked(0, "torpedo_bomber", Vec2{X: 1100 + float64(k)*45, Y: 700}, 0, 0, false, "", "skirmish_seek", 0)
	}
	unitsBySeat = [MaxSeats][]*Unit{}
	for _, u := range r.units {
		unitsBySeat[u.SeatIndex] = append(unitsBySeat[u.SeatIndex], u)
	}
	nav = &harvesterNavCache{world: r.world, unitsBySeat: &unitsBySeat}
	pathCong := nav.findPath(harv, Vec2{X: 1900, Y: 700})
	maxDevCong := 0.0
	for _, pt := range pathCong {
		if d := math.Abs(pt.Y - 700); d > maxDevCong {
			maxDevCong = d
		}
	}
	if maxDevCong < 120 {
		t.Fatalf("expected A* to detour around congested friendly cluster at Y=700 (maxDev >= 120), got maxDev=%.1f path=%+v", maxDevCong, pathCong)
	}
}

func TestExpandedSquadFormationsAndDoctrines(t *testing.T) {
	allFormations := []string{
		"wedge", "line", "flank", "guard",
		"column", "diamond", "echelon_left", "echelon_right", "phalanx", "crescent",
	}
	leader := &Unit{UnitType: "viper_interceptor", WeightClass: 1, Pos: Vec2{X: 1000, Y: 1000}, Angle: 0, HasFormHeading: true, FormationHeading: 0, IsSquadLeader: true}
	follower := &Unit{UnitType: "viper_interceptor", WeightClass: 1}
	minHullSep := UnitHitboxRadius(leader) + UnitHitboxRadius(follower)

	for _, f := range allFormations {
		if !models.IsValidSPASquadFormation(f) {
			t.Fatalf("expected formation %q to be valid", f)
		}
		pts := make([]Vec2, 4)
		for slot := 1; slot <= 4; slot++ {
			pt := computeFormationSlot(leader, follower, f, slot)
			if d := math.Hypot(pt.X-leader.Pos.X, pt.Y-leader.Pos.Y); d < minHullSep {
				t.Fatalf("formation %q slot %d overlaps leader: d=%.1f < %.1f", f, slot, d, minHullSep)
			}
			for prev := 0; prev < slot-1; prev++ {
				if d := math.Hypot(pt.X-pts[prev].X, pt.Y-pts[prev].Y); d < UnitHitboxRadius(follower)*1.6 {
					t.Fatalf("formation %q slot %d too close to slot %d: d=%.1f", f, slot, prev+1, d)
				}
			}
			pts[slot-1] = pt
		}
	}
	if models.IsValidSPASquadFormation("bogus_shape") {
		t.Fatal("expected bogus formation to be rejected")
	}

	allDoctrines := []string{
		"resource_hunter", "cargo_hunter", "harvesting_loop", "flagship",
		"structure_hunter", "nearest_threat", "harvester_escort", "healing_loop",
	}
	for _, d := range allDoctrines {
		if !models.IsValidSPASquadDoctrine(d) {
			t.Fatalf("expected doctrine %q to be valid", d)
		}
	}
	if models.IsValidSPASquadDoctrine("base_point_defense") || models.IsValidSPASquadDoctrine("skirmish_seek") || models.IsValidSPASquadDoctrine("bogus_doc") {
		t.Fatal("expected legacy/stationary/bogus doctrine to be rejected")
	}

	// Verify legacy doctrine normalization & targetRef sanitization
	if doc, ref := models.NormalizeSPASquadDoctrine("defend_flagship", nil); doc != "flagship" || ref == nil || *ref != "ally" {
		t.Fatalf("expected defend_flagship -> flagship/ally, got %q/%v", doc, ref)
	}
	if doc, ref := models.NormalizeSPASquadDoctrine("assault_base", nil); doc != "flagship" || ref == nil || *ref != "enemy" {
		t.Fatalf("expected assault_base -> flagship/enemy, got %q/%v", doc, ref)
	}
	if doc, ref := models.NormalizeSPASquadDoctrine("raid_harvesters", nil); doc != "cargo_hunter" || ref != nil {
		t.Fatalf("expected raid_harvesters -> cargo_hunter/nil, got %q/%v", doc, ref)
	}
	badDock := "9"
	if doc, ref := models.NormalizeSPASquadDoctrine("healing_loop", &badDock); doc != "healing_loop" || ref != nil {
		t.Fatalf("expected healing_loop dock 9 sanitized to nil, got %q/%v", doc, ref)
	}
	goodDock := "3"
	if doc, ref := models.NormalizeSPASquadDoctrine("healing_loop", &goodDock); doc != "healing_loop" || ref == nil || *ref != "3" {
		t.Fatalf("expected healing_loop dock 3 preserved, got %q/%v", doc, ref)
	}

	// Verify defend_flagship stays screening own base when enemy is far, and engages when enemy closes inside 580px
	cfg := testConfig()
	cfg.Units["aegis_repair"] = models.SPAUnitConfig{
		UnitClass: "aegis_repair", WeightClass: 3, ResourceCost: 120,
		AIBehavior: "aegis_repair", HealRatePerSec: 40, MaxHealSupply: -1, RallyAuraRadius: 200,
		ShieldBase: 200, HullBase: 220, Speed: 2.0, TurnRate: 0.09, MaxCooldown: 20, IsEnabled: true,
	}
	r := NewArenaRoom("doc-test-room", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.world.Env.Objects = nil
	r.configureAISeatWithCharacterLocked(0, "", 0, 0)
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.startMatchLocked()

	base0 := r.units[r.seats[0].BaseUnitID]
	base0.Pos = Vec2{X: 400, Y: 900}
	guard := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 600, Y: 900}, 11, 0, true, "diamond", "defend_flagship", 0)
	farEnemy := r.spawnUnitLocked(1, "viper_interceptor", Vec2{X: 1800, Y: 900}, 0, 0, false, "", "skirmish_seek", 0)
	r.tick++
	StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)
	if guard.AIState != "ESCORT" {
		t.Fatalf("expected defend_flagship to stay in ESCORT screen when enemy is far, got %s", guard.AIState)
	}

	// Move enemy within 580px peel radius -> guard must engage
	farEnemy.Pos = Vec2{X: 820, Y: 900}
	guard.NextTargetEvalTick = 0
	r.tick++
	StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)
	if guard.AIState == "ESCORT" {
		t.Fatalf("expected defend_flagship to peel enemy inside 580px of base, still ESCORT")
	}

	// Verify aegis_repair squad doctrine: combat wingman escorts squad repair ship when no threat nearby
	farEnemy.Pos = Vec2{X: 2000, Y: 2000}
	healer := r.spawnUnitLocked(0, "aegis_repair", Vec2{X: 1000, Y: 500}, 12, 0, true, "guard", "aegis_repair", 0)
	bodyguard := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 1200, Y: 500}, 12, 0, false, "guard", "aegis_repair", 1)
	if !isRepairUnit(healer) || isRepairUnit(bodyguard) {
		t.Fatal("expected only aegis_repair unit to be treated as repair unit, not combat wingman")
	}
	r.tick++
	StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)
	if bodyguard.AIState != "ESCORT" && bodyguard.AIState != "FORM" {
		t.Fatalf("expected combat wingman in aegis_repair squad to escort/form on healer, got %s", bodyguard.AIState)
	}
}

func TestMatchClockFreezesOnFinishAndResets(t *testing.T) {
	r := newStartedRoom(t)

	r.mu.Lock()
	r.config.Ruleset.MatchTimeLimitSec = 120
	r.matchStartTick = 100
	r.tick = 100 + 45*TickRateHz

	r.finishMatchLocked(0, SpacePiratesArena.WinReasonLastCommanderStanding)
	snapAtFinish := r.buildSnapshotLocked(SpacePiratesArena.SnapshotKindFull, nil, nil)
	if snapAtFinish.ElapsedTicks != 45*TickRateHz {
		r.mu.Unlock()
		t.Fatalf("expected ElapsedTicks=%d at finish, got %d", 45*TickRateHz, snapAtFinish.ElapsedTicks)
	}
	if snapAtFinish.MatchTimeRemainingSec != 75 {
		r.mu.Unlock()
		t.Fatalf("expected MatchTimeRemainingSec=75 at finish, got %v", snapAtFinish.MatchTimeRemainingSec)
	}

	// Subsequent ticks during Finished must not advance elapsed or remaining time.
	r.tick += 300 * TickRateHz
	snapLater := r.buildSnapshotLocked(SpacePiratesArena.SnapshotKindFull, nil, nil)
	if snapLater.ElapsedTicks != 45*TickRateHz {
		r.mu.Unlock()
		t.Fatalf("expected ElapsedTicks to stay frozen at %d, got %d", 45*TickRateHz, snapLater.ElapsedTicks)
	}
	if snapLater.MatchTimeRemainingSec != 75 {
		r.mu.Unlock()
		t.Fatalf("expected MatchTimeRemainingSec to stay frozen at 75, got %v", snapLater.MatchTimeRemainingSec)
	}

	// Starting a new round clears the frozen clock (including during countdown).
	if !r.beginRoundLocked(3) {
		r.mu.Unlock()
		t.Fatal("expected beginRoundLocked to succeed")
	}
	if r.finalElapsedTicks != 0 || r.matchStartTick != 0 {
		r.mu.Unlock()
		t.Fatalf("expected clock fields reset on beginRoundLocked, got start=%d final=%d", r.matchStartTick, r.finalElapsedTicks)
	}
	snapCountdown := r.buildSnapshotLocked(SpacePiratesArena.SnapshotKindFull, nil, nil)
	if snapCountdown.ElapsedTicks != 0 {
		r.mu.Unlock()
		t.Fatalf("expected ElapsedTicks=0 during countdown, got %d", snapCountdown.ElapsedTicks)
	}

	// Ending before Active (during countdown) keeps finalElapsedTicks at 0.
	r.finishMatchLocked(0, SpacePiratesArena.WinReasonLastCommanderStanding)
	snapEarly := r.buildSnapshotLocked(SpacePiratesArena.SnapshotKindFull, nil, nil)
	if snapEarly.ElapsedTicks != 0 {
		r.mu.Unlock()
		t.Fatalf("expected ElapsedTicks=0 when finished during countdown, got %d", snapEarly.ElapsedTicks)
	}

	// Returning to lobby clears clock fields.
	r.finalElapsedTicks = 999
	r.matchStartTick = 123
	r.resetToLobbyLocked()
	if r.finalElapsedTicks != 0 || r.matchStartTick != 0 {
		r.mu.Unlock()
		t.Fatalf("expected clock fields reset on resetToLobbyLocked, got start=%d final=%d", r.matchStartTick, r.finalElapsedTicks)
	}
	r.mu.Unlock()
}

func BenchmarkFullFleet4AI60HzTick(b *testing.B) {
	cfg := testConfig()
	r := NewArenaRoom("bench-room", "pve", cfg)
	r.mu.Lock()
	for i := int8(0); i < MaxSeats; i++ {
		r.configureAISeatWithCharacterLocked(i, "", 0, 0)
	}
	r.startMatchLocked()
	// Populate 120 active ships + harvesters + 120 projectiles + 12 env objects (full-fleet combat)
	for s := int8(0); s < MaxSeats; s++ {
		for k := 0; k < 25; k++ {
			r.spawnUnitLocked(s, "viper_interceptor", Vec2{X: 400 + float64(s)*500 + float64(k%5)*30, Y: 300 + float64(k/5)*40}, 0, 0, false, "", "skirmish_seek", 0)
		}
		for k := 0; k < 5; k++ {
			r.spawnUnitLocked(s, "mining_barge", Vec2{X: 600 + float64(s)*400, Y: 500 + float64(k*45)}, 0, 0, false, "", "harvester_gather_return", 0)
		}
	}
	r.mu.Unlock()

	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		r.mu.Lock()
		r.tick++
		detached := r.world.Step()
		r.stepActiveLocked(detached)
		r.pruneEventsLocked()
		_ = r.encodeLocked()
		r.mu.Unlock()
	}
}

func TestPrimaryAnchorAndMapDrivenDoctrines(t *testing.T) {
	cfg := testConfig()
	cfg.Units["flagship"] = models.SPAUnitConfig{
		UnitClass: "flagship", WeightClass: 9, IsBase: true, UnifiedVitals: true, IsCommandShip: true,
		ShieldBase: 4000, HullBase: 5000, Speed: 1.0, TurnRate: 0.04, IsEnabled: true,
	}
	cfg.Units["plasma_skimmer"] = models.SPAUnitConfig{
		UnitClass: "plasma_skimmer", WeightClass: 2, IsHarvester: true, CargoCapacity: 200,
		HarvestRatePerSec: 25, Speed: 2.2, TurnRate: 0.09, ShieldBase: 150, HullBase: 150, IsEnabled: true,
	}
	r := NewArenaRoom("anchor-doc-test", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.world.Env.Objects = nil
	r.world.CargoDrops = nil
	r.configureAISeatWithCharacterLocked(0, "", 0, 0)
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.configureAISeatWithCharacterLocked(2, "", 0, 0)
	r.startMatchLocked()

	// 1. PrimaryAnchor prefers Flagship over Base, then flips to Base when Flagship is destroyed
	base0 := r.units[r.seats[0].BaseUnitID]
	base0.Pos = Vec2{X: 300, Y: 900}
	base0.UnitType = "corner_base"
	flag0 := r.units[r.seats[0].FlagshipUnitID]
	if flag0 == nil {
		flag0 = r.spawnUnitLocked(0, "flagship", Vec2{X: 700, Y: 900}, 0, 0, false, "", "base_point_defense", 0)
		r.seats[0].FlagshipUnitID = flag0.ID
	} else {
		flag0.Pos = Vec2{X: 700, Y: 900}
	}
	if got := r.PrimaryAnchorLocked(0); got == nil || got.ID != flag0.ID {
		t.Fatalf("expected PrimaryAnchor to return flagship %s, got %v", flag0.ID, got)
	}

	// Harvester delivery continuity: destroy flagship -> harvester delivers to corner_base
	harv := r.spawnUnitLocked(0, "mining_barge", Vec2{X: 340, Y: 900}, 0, 0, false, "", "harvesting_loop", 0)
	harv.CargoHeld = 200
	harv.AIState = "RETURN"
	flag0.IsDestroyed = true
	if got := r.PrimaryAnchorLocked(0); got == nil || got.ID != base0.ID {
		t.Fatalf("expected PrimaryAnchor to flip to base %s after flagship destruction, got %v", base0.ID, got)
	}
	delivered := int32(0)
	r.tick++
	StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, func(seatIdx int8, amount int32, _ bool, _ SpacePiratesArena.ResourceType, _ Vec2) {
		if seatIdx == 0 {
			delivered += amount
		}
	})
	if delivered != 200 {
		t.Fatalf("expected harvester to deliver 200 cargo to fallback base PrimaryAnchor, got %d", delivered)
	}

	// 2. flagship ("enemy") hunts the NEAREST living enemy PrimaryAnchor across 3 seats
	anchor1 := r.PrimaryAnchorLocked(1)
	anchor1.Pos = Vec2{X: 2400, Y: 900}
	anchor2 := r.PrimaryAnchorLocked(2)
	anchor2.Pos = Vec2{X: 1100, Y: 900}
	hunter := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 900, Y: 900}, 20, 0, true, "wedge", "flagship", 0)
	hunter.DoctrineTargetRef = "enemy"
	r.tick++
	StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)
	if hunter.CachedTargetID != anchor2.ID {
		t.Fatalf("expected flagship/enemy to target nearer enemy anchor %s, got %q", anchor2.ID, hunter.CachedTargetID)
	}

	// 3. flagship ("ally") screens own PrimaryAnchor when no enemy is within peel range
	allyGuard := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 460, Y: 900}, 21, 0, true, "guard", "flagship", 0)
	allyGuard.DoctrineTargetRef = "ally"
	r.tick++
	StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)
	if allyGuard.AIState != "ESCORT" {
		t.Fatalf("expected flagship/ally to ESCORT own PrimaryAnchor, got %s", allyGuard.AIState)
	}

	// 4. harvester_escort filters strictly by DoctrineTargetRef; falls back to PrimaryAnchor if none match
	escort := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 500, Y: 600}, 22, 0, true, "guard", "harvester_escort", 0)
	escort.DoctrineTargetRef = "plasma_skimmer" // only mining_barge exists right now
	r.tick++
	StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)
	if escort.AIState != "ESCORT" {
		t.Fatalf("expected harvester_escort with no matching blueprint to fallback-ESCORT PrimaryAnchor, got %s", escort.AIState)
	}
	skimmer := r.spawnUnitLocked(0, "plasma_skimmer", Vec2{X: 1600, Y: 300}, 0, 0, false, "", "harvesting_loop", 0)
	prevDistSkimmer := math.Hypot(skimmer.Pos.X-escort.Pos.X, skimmer.Pos.Y-escort.Pos.Y)
	for i := 0; i < 15; i++ {
		r.tick++
		StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)
	}
	if newDist := math.Hypot(skimmer.Pos.X-escort.Pos.X, skimmer.Pos.Y-escort.Pos.Y); newDist >= prevDistSkimmer {
		t.Fatalf("expected harvester_escort to move toward matching plasma_skimmer (was %.1f, now %.1f)", prevDistSkimmer, newDist)
	}

	// 5. cargo_hunter & structure_hunter fall back to PrimaryAnchor when absent, move toward target when present
	cargoScout := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 1500, Y: 1400}, 23, 0, true, "wedge", "cargo_hunter", 0)
	base0DistBefore := math.Hypot(base0.Pos.X-cargoScout.Pos.X, base0.Pos.Y-cargoScout.Pos.Y)
	for i := 0; i < 10; i++ {
		r.tick++
		StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)
	}
	if d := math.Hypot(base0.Pos.X-cargoScout.Pos.X, base0.Pos.Y-cargoScout.Pos.Y); d >= base0DistBefore {
		t.Fatalf("expected cargo_hunter with no cargo to return toward PrimaryAnchor (was %.1f, now %.1f)", base0DistBefore, d)
	}
	r.world.CargoDrops = append(r.world.CargoDrops, &CargoDrop{ID: 99, Pos: Vec2{X: 2100, Y: 1400}, Amount: 100, RemainingTicks: 300, MaxTicks: 300})
	cargoDistBefore := math.Hypot(2100-cargoScout.Pos.X, 1400-cargoScout.Pos.Y)
	for i := 0; i < 15; i++ {
		r.tick++
		StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)
	}
	if d := math.Hypot(2100-cargoScout.Pos.X, 1400-cargoScout.Pos.Y); d >= cargoDistBefore {
		t.Fatalf("expected cargo_hunter to move toward spawned cargo drop (was %.1f, now %.1f)", cargoDistBefore, d)
	}

	r.world.Env.Objects = append(r.world.Env.Objects, &envphysics.ActiveEnvObject{
		ID: 501, ObjectType: "gas_giant", Center: envphysics.Vec2{X: 2000, Y: 400}, BoundingRadius: 120,
	})
	structScout := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 1200, Y: 400}, 24, 0, true, "wedge", "structure_hunter", 0)
	structScout.DoctrineTargetRef = "gas_giant"
	sDistBefore := math.Hypot(2000-structScout.Pos.X, 400-structScout.Pos.Y)
	for i := 0; i < 12; i++ {
		r.tick++
		StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)
	}
	if d := math.Hypot(2000-structScout.Pos.X, 400-structScout.Pos.Y); d >= sDistBefore {
		t.Fatalf("expected structure_hunter to move toward gas_giant (was %.1f, now %.1f)", sDistBefore, d)
	}
}

func TestHealingLoopFallbackAndRebindRange(t *testing.T) {
	cfg := testConfig()
	cfg.Ruleset.Tuning.HealingRebindRange = 500
	cfg.Units["aegis_repair"] = models.SPAUnitConfig{
		UnitClass: "aegis_repair", WeightClass: 3, AIBehavior: "aegis_repair",
		HealRatePerSec: 40, MaxHealSupply: -1, RallyAuraRadius: 180,
		ShieldBase: 200, HullBase: 220, Speed: 2.2, TurnRate: 0.1, IsEnabled: true,
	}
	r := NewArenaRoom("heal-rebind-test", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.world.Env.Objects = nil
	r.configureAISeatWithCharacterLocked(0, "", 0, 0)
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.startMatchLocked()

	healer := r.spawnUnitLocked(0, "aegis_repair", Vec2{X: 1000, Y: 1000}, 30, 0, true, "guard", "healing_loop", 0)
	healer.DockID = 3
	healer.DoctrineTargetRef = "1" // bound to dock 1

	boundSq := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 1150, Y: 1000}, 31, 0, true, "wedge", "nearest_threat", 0)
	boundSq.DockID = 1
	otherSq := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 1300, Y: 1000}, 32, 0, true, "wedge", "nearest_threat", 0)
	otherSq.DockID = 2

	r.tick++
	StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)
	if healer.HealFallbackSquadID != 0 {
		t.Fatalf("expected healer to stay bound to dock 1 with HealFallbackSquadID=0, got %d", healer.HealFallbackSquadID)
	}

	// Wipe bound dock 1 -> healer attaches to nearest friendly squad (squad 32)
	boundSq.IsDestroyed = true
	r.tick++
	StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)
	if healer.HealFallbackSquadID != otherSq.SquadID {
		t.Fatalf("expected healer to fall back to squad %d, got %d", otherSq.SquadID, healer.HealFallbackSquadID)
	}

	// Fresh dock 1 deploys FAR away (> 500px) -> healer stays on fallback squad 32
	freshBound := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 2200, Y: 1000}, 33, 0, true, "wedge", "nearest_threat", 0)
	freshBound.DockID = 1
	r.tick++
	StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)
	if healer.HealFallbackSquadID != otherSq.SquadID {
		t.Fatalf("expected healer to remain on fallback squad %d while fresh dock 1 is out of rebind range, got %d", otherSq.SquadID, healer.HealFallbackSquadID)
	}

	// Move fresh dock 1 inside 500px -> healer snaps back immediately (HealFallbackSquadID cleared)
	freshBound.Pos = Vec2{X: healer.Pos.X + 350, Y: healer.Pos.Y}
	r.tick++
	StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)
	if healer.HealFallbackSquadID != 0 {
		t.Fatalf("expected healer to snap back to fresh dock 1 within rebind range, got HealFallbackSquadID=%d", healer.HealFallbackSquadID)
	}
}

func TestAICommanderDeployTimeGating(t *testing.T) {
	cfg := testConfig()
	cfg.Units["aegis_repair"] = models.SPAUnitConfig{
		UnitClass: "aegis_repair", WeightClass: 3, ResourceCost: 75, AIBehavior: "aegis_repair",
		HealRatePerSec: 40, MaxHealSupply: -1, ShieldBase: 200, HullBase: 220, Speed: 2.0, TurnRate: 0.09, IsEnabled: true,
	}
	r := NewArenaRoom("ai-gate-test", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.world.Env.Objects = nil
	r.world.CargoDrops = nil
	r.configureAISeatWithCharacterLocked(0, "", 0, 0)
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.startMatchLocked()

	strPtr := func(s string) *string { return &s }

	// 1. Pilot-First harvester & mixed squads with default sq.Doctrine="nearest_threat" are allowed
	//    (resource-node matching is enforced by squadHarvestersMatchActiveNodes; dock stays immutable).
	harvSq := models.SPASquadComp{ID: 1, Name: "Harv", Formation: "wedge", Doctrine: "nearest_threat", Units: []string{"mining_barge", "viper_interceptor"}}
	r.seats[0].Loadout.Squads = []models.SPASquadComp{harvSq}
	if !r.isSquadValidForAIDeploy(0, harvSq) {
		t.Fatal("expected Pilot-First mixed harvester+escort squad with default nearest_threat doctrine to pass AI deploy gate")
	}
	if r.seats[0].Loadout.Squads[0].Doctrine != "nearest_threat" {
		t.Fatal("expected AI commander squad config to remain immutable")
	}
	// Pure repair squad with default doctrine is gated on living friendly mobile ships (seat 1 has none)
	defaultRepairSq := models.SPASquadComp{ID: 8, Name: "Triage", Formation: "wedge", Doctrine: "nearest_threat", Units: []string{"aegis_repair"}}
	if r.isSquadValidForAIDeploy(1, defaultRepairSq) {
		t.Fatal("expected pure-repair squad with default nearest_threat doctrine to wait until friendly mobile ships exist")
	}

	// 2. structure_hunter skipped when object class missing, allowed when present
	structSq := models.SPASquadComp{ID: 2, Doctrine: "structure_hunter", DoctrineTargetRef: strPtr("gas_giant"), Units: []string{"viper_interceptor"}}
	if r.isSquadValidForAIDeploy(0, structSq) {
		t.Fatal("expected structure_hunter to be rejected when gas_giant is absent")
	}
	r.world.Env.Objects = append(r.world.Env.Objects, &envphysics.ActiveEnvObject{ID: 1, ObjectType: "gas_giant"})
	if !r.isSquadValidForAIDeploy(0, structSq) {
		t.Fatal("expected structure_hunter to be allowed when gas_giant is present")
	}

	// 3. resource_hunter skipped when resource missing
	resSq := models.SPASquadComp{ID: 3, Doctrine: "resource_hunter", DoctrineTargetRef: strPtr("unobtanium"), Units: []string{"viper_interceptor"}}
	if r.isSquadValidForAIDeploy(0, resSq) {
		t.Fatal("expected resource_hunter to be rejected when target resource is absent")
	}

	// 4. harvester_escort skipped until matching harvester is deployed
	escortSq := models.SPASquadComp{ID: 4, Doctrine: "harvester_escort", DoctrineTargetRef: strPtr("mining_barge"), Units: []string{"viper_interceptor"}}
	if r.isSquadValidForAIDeploy(0, escortSq) {
		t.Fatal("expected harvester_escort to be rejected when no matching harvester is deployed")
	}
	r.spawnUnitLocked(0, "mining_barge", Vec2{X: 500, Y: 500}, 50, 0, true, "guard", "harvesting_loop", 0)
	if !r.isSquadValidForAIDeploy(0, escortSq) {
		t.Fatal("expected harvester_escort to be allowed once matching harvester is deployed")
	}

	// 5. healing_loop skipped when no friendly squads are active (seat 1 has none), allowed on seat 0 (has squad 50)
	healSq := models.SPASquadComp{ID: 5, Doctrine: "healing_loop", DoctrineTargetRef: strPtr("1"), Units: []string{"aegis_repair"}}
	if r.isSquadValidForAIDeploy(1, healSq) {
		t.Fatal("expected healing_loop to be rejected when no friendly squads are active")
	}
	if !r.isSquadValidForAIDeploy(0, healSq) {
		t.Fatal("expected healing_loop to be allowed when a friendly squad is active")
	}

	// 6. cargo_hunter skipped when no cargo exists, allowed when cargo drop exists
	cargoSq := models.SPASquadComp{ID: 6, Doctrine: "cargo_hunter", Units: []string{"viper_interceptor"}}
	if r.isSquadValidForAIDeploy(0, cargoSq) {
		t.Fatal("expected cargo_hunter to be rejected when no cargo drop exists")
	}
	r.world.CargoDrops = append(r.world.CargoDrops, &CargoDrop{ID: 7, Amount: 50, RemainingTicks: 100})
	if !r.isSquadValidForAIDeploy(0, cargoSq) {
		t.Fatal("expected cargo_hunter to be allowed when cargo drop exists")
	}
}

func TestAICommanderBaseDefenseFlagshipNavAndLowHullRecovery(t *testing.T) {
	cfg := testConfig()
	cfg.Units["flagship"] = models.SPAUnitConfig{
		UnitClass: "flagship", DisplayName: "Command Flagship", WeightClass: 9,
		IsBase: true, UnifiedVitals: true, IsCommandShip: true,
		ProjType: "laser", CanFire: true,
		ShieldBase: 10000, HullBase: 14000, Speed: 1.8, TurnRate: 0.08,
		DamagePerShot: 55, MaxCooldown: 16, ProjectileSpeed: 24, ProjectileRange: 460, OptimalRange: 340,
		RallyAuraRadius: 320, IsEnabled: true,
	}
	cfg.GameModes = models.DefaultSPAGameModes()
	r := NewArenaRoom("ai-bd-nav-room", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()

	r.skirmishMode = SpacePiratesArena.SkirmishModeBaseDefense
	r.gameModeKey = "base_defense"
	r.world.Env.Objects = nil
	r.configureAISeatWithCharacterLocked(0, "", 0, 0)
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)

	navCfg := models.AIFlagshipNavConfig{
		DefaultStance:               "hold",
		EvalIntervalSec:             0.5,
		MinHoldSec:                  1.0,
		EvadeShieldPct:              25,
		EvadeHullPct:                50,
		ReengageShieldPct:           65,
		SupportHarvesterUnderFire:   false,
		SupportMinFriendlyEscorts:   0,
		AdvanceFleetPowerRatio:      0,
		AdvanceEnemyFlagshipHullPct: 45,
		AdvanceAfterMatchSec:        0,
		HoldWhenEnemyInRange:        false,
	}
	r.seats[0].AIFlagshipNavConfig = &navCfg
	r.startMatchLocked()

	// Enemy stationary base starts at 500/5000 = 10% UnifiedHull/HullBase; must NOT trigger false ADVANCE!
	r.tick = 180
	r.stepAIFlagshipNavLocked(0, &r.seats[0])
	if r.seats[0].FlagshipNavMode != SpacePiratesArena.FlagshipNavModeHold {
		t.Fatalf("expected AI flagship to ignore stationary resource-health base (10%% bank) and remain HOLD, got %v", r.seats[0].FlagshipNavMode)
	}

	// Low-hull flagship enters EVADE when damaged, then recovers back to HOLD once shields >= 80% and 3s safe
	flag0 := r.units[r.seats[0].FlagshipUnitID]
	if flag0 == nil {
		t.Fatal("expected seat 0 flagship to spawn in base_defense")
	}
	r.tick = 240
	flag0.UnifiedHull = flag0.HullBase * 0.40 // 40% <= EvadeHullPct (50%)
	flag0.UnifiedShield = flag0.ShieldBase * 0.20
	flag0.LastDamagedTick = r.tick
	r.stepAIFlagshipNavLocked(0, &r.seats[0])
	if r.seats[0].FlagshipNavMode != SpacePiratesArena.FlagshipNavModeEvade {
		t.Fatalf("expected damaged low-hull flagship to enter EVADE, got %v", r.seats[0].FlagshipNavMode)
	}

	// Still under fire / low shield -> stays EVADE
	r.tick = 320
	flag0.UnifiedShield = flag0.ShieldBase * 0.75
	r.stepAIFlagshipNavLocked(0, &r.seats[0])
	if r.seats[0].FlagshipNavMode != SpacePiratesArena.FlagshipNavModeEvade {
		t.Fatalf("expected low-hull flagship at 75%% shield (<80%%) to remain EVADE, got %v", r.seats[0].FlagshipNavMode)
	}

	// Shields recharged >= 85% and >3s since LastDamagedTick -> exits EVADE cleanly instead of permanent lock
	r.tick = 500
	flag0.UnifiedShield = flag0.ShieldBase * 0.85
	r.stepAIFlagshipNavLocked(0, &r.seats[0])
	if r.seats[0].FlagshipNavMode != SpacePiratesArena.FlagshipNavModeHold {
		t.Fatalf("expected low-hull flagship with 85%% shield and >3s safe to exit EVADE back to HOLD, got %v", r.seats[0].FlagshipNavMode)
	}
}

func TestAICommanderWaveHoarderOpeningDeadlockAndPilotRoles(t *testing.T) {
	cfg := testConfig()
	cfg.PilotCatalog = buildTestPilotCatalog()
	cfg.Resources["ore"] = models.SPAResource{ResourceKey: "ore", EnumCode: 1, HarvesterUnitClass: "mining_barge", DollarValuePerUnit: 10, YieldPerSec: 10}
	r := NewArenaRoom("ai-macro-test", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()

	r.world.Env.Objects = []*envphysics.ActiveEnvObject{
		{
			ID: 7701, IsPermanent: true, ObjectType: "asteroid_cluster", Center: envphysics.Vec2{X: 1200, Y: 900}, BoundingRadius: 60,
			Components: []*envphysics.EnvComponent{
				{ID: 7702, ObjectID: 7701, Kind: "resource_node", Pos: envphysics.Vec2{X: 1200, Y: 900}, Radius: 24, IsNode: true, ResourceKey: "ore", ResourceEnumCode: 1},
			},
		},
	}
	r.configureAISeatWithCharacterLocked(0, "", 0, 0)
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.startMatchLocked()

	// 1. OpeningSequence deadlock prevention: squad 1 costs $1000 (> $500 bank, 0 passive income),
	//    while squad 2 is a harvester squad ($85) with default nearest_threat doctrine.
	r.seats[0].ResourceCurrent = 300
	r.seats[0].Loadout.Squads = []models.SPASquadComp{
		{ID: 1, Name: "Heavy", Formation: "wedge", Doctrine: "nearest_threat", Units: []string{"torpedo_bomber", "torpedo_bomber", "torpedo_bomber"}},
		{ID: 2, Name: "Miner", Formation: "wedge", Doctrine: "nearest_threat", Units: []string{"mining_barge"}},
	}
	prof := models.DefaultAIDeployProfile()
	prof.OpeningSequence = []int{1}
	prof.OpeningWindowSec = 60
	prof.MinHarvesters = 1
	r.seats[0].AIDeployProfile = &prof
	r.seats[0].AIOpeningIndex = 0
	r.decideAIDeploy(0, prof)
	_, harvs := r.countSeatUnits(0)
	if harvs != 1 {
		t.Fatalf("expected OpeningSequence deadlock guard to deploy MinHarvesters squad 2, got harvs=%d", harvs)
	}

	// 2. Pilot-aware role derivation matches cdr_target_harvesters (PilotID 103) despite default sq.Doctrine="nearest_threat"
	pilotedRaider := models.SPASquadComp{
		ID: 3, Name: "Corsair Raiders", Formation: "wedge", Doctrine: "nearest_threat",
		Units:    []string{"viper_interceptor"},
		PilotIDs: []int{103}, // Cdr. Kael -> cdr_target_harvesters
	}
	if !r.matchesDoctrinePref(pilotedRaider, "cargo_hunter") {
		t.Fatal("expected piloted cdr_target_harvesters squad to match cargo_hunter role despite default sq.Doctrine")
	}

	// 3. wave_hoarder burst latch: saves until WaveTargetDollars, then deploys multiple squads down to reserve
	r.seats[1].Loadout.Squads = []models.SPASquadComp{
		{ID: 1, Name: "Viper Pair", Formation: "wedge", Doctrine: "nearest_threat", Units: []string{"viper_interceptor", "viper_interceptor"}}, // $100
	}
	waveProf := models.DefaultAIDeployProfile()
	waveProf.DeployTempo = "wave_hoarder"
	waveProf.OpeningWindowSec = 0
	waveProf.MinHarvesters = 0
	waveProf.MaxHarvesters = 0
	waveProf.EmergencyReserveDollars = 100
	waveProf.WaveTargetDollars = 400
	r.seats[1].AIDeployProfile = &waveProf

	r.seats[1].ResourceCurrent = 350 // below waveTarget 400 -> holds
	r.decideAIDeploy(1, waveProf)
	if ships, _ := r.countSeatUnits(1); ships != 0 {
		t.Fatalf("expected wave_hoarder to hold below $400, got ships=%d", ships)
	}

	r.seats[1].ResourceCurrent = 400 // crosses threshold -> latches AIWaveBurstActive and deploys #1 ($300 left)
	r.decideAIDeploy(1, waveProf)
	r.seats[1].DeployCooldown = 0
	// Second decision at $300 (< 400, > reserve 100) MUST still deploy burst squad #2!
	r.decideAIDeploy(1, waveProf)
	if ships, _ := r.countSeatUnits(1); ships != 4 {
		t.Fatalf("expected wave_hoarder burst latch to deploy 2 squads (4 ships), got ships=%d (cap=%d, burst=%v)",
			ships, r.seats[1].ResourceCurrent, r.seats[1].AIWaveBurstActive)
	}
}

func TestLobbyReadyGateAndMultiplayerTimer(t *testing.T) {
	cfg := testConfig()
	cfg.Ruleset.MinPlayersToStart = 2
	cfg.Ruleset.Tuning.MultiplayerReadyTimerSec = 5
	r := NewArenaRoom("ready-gate-test", "pvp", cfg)

	c1 := &arenaClient{authPlayerID: 101, authUsername: "Host"}
	c2 := &arenaClient{authPlayerID: 102, authUsername: "Guest"}
	r.mu.Lock()
	r.clients[c1] = true
	r.clients[c2] = true
	savedLoadout := models.SPAPlayerLoadout{
		SlotIndex: 1, Name: "Saved Guest Fleet",
		Squads: []models.SPASquadComp{{ID: 1, Name: "Saved", Formation: "wedge", Doctrine: "nearest_threat", Units: []string{"viper_interceptor"}}},
	}
	r.handleJoinSeatLocked(c1, 0, 1, savedLoadout)
	r.handleJoinSeatLocked(c2, 1, 1, savedLoadout)
	r.configureAISeatWithCharacterLocked(2, "", 0, 0)
	r.mu.Unlock()

	// 1. StartMatch blocked while humans are unready
	r.handleAction(c1, DecodedClientAction{Action: SpacePiratesArena.ClientActionTypeStartMatch})
	r.mu.Lock()
	if r.phase != SpacePiratesArena.MatchPhaseLobby {
		r.mu.Unlock()
		t.Fatalf("expected StartMatch blocked while humans unready, got phase=%v", r.phase)
	}
	// AI seat auto-reports is_ready=true in encoded FlatBuffers snapshot
	raw := r.encodeLocked()
	fb := SpacePiratesArena.GetRootAsSPAServerState(raw, 0)
	var fbSeat2 SpacePiratesArena.SPASeatState
	fb.Seats(&fbSeat2, 2)
	if !fbSeat2.IsReady() {
		r.mu.Unlock()
		t.Fatal("expected AI seat to auto-report is_ready=true")
	}
	r.mu.Unlock()

	// 2. Host readies up, then starts multiplayer ready timer
	r.handleAction(c1, DecodedClientAction{Action: SpacePiratesArena.ClientActionTypeSetReady, Ready: true})
	r.handleAction(c1, DecodedClientAction{Action: SpacePiratesArena.ClientActionTypeStartReadyTimer})
	r.mu.Lock()
	if r.readyTimerEndTick == 0 || r.readyCountdownSecLocked() != 5 {
		r.mu.Unlock()
		t.Fatalf("expected ready countdown 5s, got endTick=%d sec=%d", r.readyTimerEndTick, r.readyCountdownSecLocked())
	}
	r.mu.Unlock()

	// 3. Changing skirmish mode resets all human ready flags and clears the timer
	r.handleAction(c1, DecodedClientAction{
		Action:       SpacePiratesArena.ClientActionTypeSetSkirmishMode,
		SkirmishMode: SpacePiratesArena.SkirmishModeFlagshipBattle,
	})
	r.mu.Lock()
	if r.seats[0].IsReady || r.readyTimerEndTick != 0 {
		r.mu.Unlock()
		t.Fatalf("expected mode change to reset IsReady & timer, got ready=%v endTick=%d", r.seats[0].IsReady, r.readyTimerEndTick)
	}
	r.mu.Unlock()

	// 4. Restart timer; let guest stay unready; advance past expiry -> match starts with saved loadout intact
	r.handleAction(c1, DecodedClientAction{Action: SpacePiratesArena.ClientActionTypeSetReady, Ready: true})
	r.handleAction(c1, DecodedClientAction{Action: SpacePiratesArena.ClientActionTypeStartReadyTimer})
	r.mu.Lock()
	r.tick = r.readyTimerEndTick
	r.mu.Unlock()
	r.stepTick()
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.phase == SpacePiratesArena.MatchPhaseLobby {
		t.Fatal("expected match to start when multiplayer ready timer expired")
	}
	if r.seats[1].Loadout.Name != "Saved Guest Fleet" {
		t.Fatalf("expected unready guest to launch with last saved loadout, got %q", r.seats[1].Loadout.Name)
	}
}

func TestBaseDefenseResourceHealthDualSpawnAndRaiding(t *testing.T) {
	cfg := testConfig()
	cfg.Ruleset.StartingResource = 500
	cfg.Ruleset.MaxResourceMeter = 5000
	cfg.Ruleset.Tuning.BaseRaidDamagePerDrop = 100
	cfg.Ruleset.Tuning.BaseRaidCargoValue = 250
	cfg.Ruleset.Tuning.CargoBoxColorHex = "#22c55e"
	cfg.Units["flagship"] = models.SPAUnitConfig{
		UnitClass: "flagship", WeightClass: 9, IsBase: true, UnifiedVitals: true, IsCommandShip: true,
		ShieldBase: 3000, HullBase: 4000, Speed: 1.0, TurnRate: 0.04, IsEnabled: true,
	}
	r := NewArenaRoom("bd-raid-test", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.skirmishMode = SpacePiratesArena.SkirmishModeBaseDefense
	r.world.Env.Objects = nil
	r.world.CargoDrops = nil
	r.configureAISeatWithCharacterLocked(0, "", 0, 0)
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.configureAISeatWithCharacterLocked(2, "", 0, 0)
	r.startMatchLocked()

	s0 := &r.seats[0]
	if !s0.BaseAlive || !s0.FlagshipAlive || !s0.HasFlagship || s0.BaseUnitID == s0.FlagshipUnitID {
		t.Fatalf("expected dual spawn (Base + Flagship) in Base Defense, got base=%q/%v flag=%q/%v", s0.BaseUnitID, s0.BaseAlive, s0.FlagshipUnitID, s0.FlagshipAlive)
	}
	base0 := r.units[s0.BaseUnitID]
	flag0 := r.units[s0.FlagshipUnitID]
	if base0.UnifiedShield != 0 || base0.ShieldBase != 0 || base0.UnifiedHull != 500 {
		t.Fatalf("expected base health = held resource (0 shield, 500 hull), got shield=%.0f hull=%.0f", base0.UnifiedShield, base0.UnifiedHull)
	}

	// Harvester delivers to Base (not Flagship) in Base Defense
	base0.Pos = Vec2{X: 300, Y: 900}
	flag0.Pos = Vec2{X: 1600, Y: 900}
	harv := r.spawnUnitLocked(0, "mining_barge", Vec2{X: 340, Y: 900}, 0, 0, false, "", "harvesting_loop", 0)
	harv.CargoHeld = 100
	harv.AIState = "RETURN"
	delivered := int32(0)
	r.tick++
	StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, func(seatIdx int8, amount int32, _ bool, _ SpacePiratesArena.ResourceType, _ Vec2) {
		if seatIdx == 0 {
			delivered += amount
		}
	})
	if delivered != 100 {
		t.Fatalf("expected harvester to deliver 100 cargo to Base (not far Flagship), got %d", delivered)
	}

	// Spawn a defender, then destroy Flagship -> deploys locked, defender defers to base defense, seat NOT eliminated yet
	def := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 900, Y: 900}, 40, 0, true, "wedge", "nearest_threat", 0)
	flag0.IsDestroyed = true
	r.cleanupDestroyedLocked()
	r.checkEliminationsAndVictoryLocked()
	if s0.FlagshipAlive || r.canDeployLocked(0) {
		t.Fatal("expected flagship loss to lock out deployments")
	}
	if !def.ForceBaseDefense || def.Doctrine != "base" || def.DoctrineTargetRef != "ally" {
		t.Fatalf("expected surviving unit to defer to base/ally defense with ForceBaseDefense=true, got force=%v %q/%q", def.ForceBaseDefense, def.Doctrine, def.DoctrineTargetRef)
	}
	if s0.Eliminated {
		t.Fatal("expected seat 0 NOT to be eliminated while surviving units remain")
	}

	// Wipe remaining defender & harvester -> seat 0 eliminated, derelict base stays alive in 3-seat match
	def.IsDestroyed = true
	harv.IsDestroyed = true
	r.cleanupDestroyedLocked()
	r.checkEliminationsAndVictoryLocked()
	if !s0.Eliminated || !s0.BaseAlive || r.units[s0.BaseUnitID] == nil {
		t.Fatalf("expected seat 0 eliminated with derelict base kept alive, got elim=%v baseAlive=%v unit=%v", s0.Eliminated, s0.BaseAlive, r.units[s0.BaseUnitID])
	}

	// Raid derelict base: 100 dmg drops $250 green cargo box; next 100 dmg drops final $250 and destroys base
	r.applyBaseRaidDamageLocked(base0, 100, 1, Vec2{X: 500, Y: 900})
	if s0.ResourceCurrent != 250 || base0.IsDestroyed || len(r.world.CargoDrops) != 1 || r.world.CargoDrops[0].ColorHex != "#22c55e" || r.world.CargoDrops[0].Amount != 250 {
		t.Fatalf("expected 1st raid drop ($250 #22c55e, 250 left), got res=%d destroyed=%v drops=%+v", s0.ResourceCurrent, base0.IsDestroyed, r.world.CargoDrops)
	}
	r.applyBaseRaidDamageLocked(base0, 100, 1, Vec2{X: 500, Y: 900})
	if s0.ResourceCurrent != 0 || !base0.IsDestroyed || len(r.world.CargoDrops) != 2 {
		t.Fatalf("expected 2nd raid drop to drain funds and destroy base, got res=%d destroyed=%v drops=%d", s0.ResourceCurrent, base0.IsDestroyed, len(r.world.CargoDrops))
	}
}

func TestDataDrivenGameModeSelectionAndRules(t *testing.T) {
	cfg := testConfig()
	cfg.Units["flagship"] = models.SPAUnitConfig{
		UnitClass: "flagship", WeightClass: 9, IsBase: true, UnifiedVitals: true, IsCommandShip: true,
		ShieldBase: 3000, HullBase: 4000, Speed: 1.0, TurnRate: 0.04, IsEnabled: true,
	}
	custom := models.NormalizeSPAGameMode(models.SPAGameMode{
		ModeKey:     "vault_heist",
		DisplayName: "Vault Heist",
		IsEnabled:   true,
		MinSeats:    2,
		MaxSeats:    4,
		Rules: models.SPAGameModeRules{
			SpawnBase:             true,
			SpawnFlagship:         false,
			StartingResource:      3200,
			MaxResourceMeter:      12000,
			BaseRaidDamagePerDrop: 100,
			BaseRaidCargoValue:    800,
			CargoBoxColorHex:      "#f59e0b",
			MatchTimeLimitSec:     -1,
		},
		WinConditions: models.SPAGameModeWinConditions{
			EnableBaseDestructionVictory: true,
		},
	})
	cfg.GameModes = append(models.DefaultSPAGameModes(), custom)
	r := NewArenaRoom("mode-test", "pvp", cfg)
	host := &arenaClient{authPlayerID: 201, authUsername: "Host"}
	r.mu.Lock()
	r.clients[host] = true
	r.handleJoinSeatLocked(host, 0, 1, models.SPAPlayerLoadout{SlotIndex: 1, Name: "F", Squads: cfg.AIPresets[0].Squads})
	r.seats[0].IsReady = true
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.mu.Unlock()

	r.handleAction(host, DecodedClientAction{
		Action:      SpacePiratesArena.ClientActionTypeSetGameMode,
		GameModeKey: "vault_heist",
	})
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.gameModeKey != "vault_heist" || r.seats[0].IsReady {
		t.Fatalf("expected SetGameMode to switch to vault_heist and reset ready, got key=%q ready=%v", r.gameModeKey, r.seats[0].IsReady)
	}
	r.startMatchLocked()
	if r.seats[0].HasFlagship || r.seats[0].FlagshipUnitID != "" {
		t.Fatalf("expected SpawnFlagship=false mode to skip flagship spawn, got flag=%q", r.seats[0].FlagshipUnitID)
	}
	if r.seats[0].ResourceCurrent != 3200 || r.seats[0].ResourceMax != 12000 {
		t.Fatalf("expected custom mode starting/max 3200/12000, got %d/%d", r.seats[0].ResourceCurrent, r.seats[0].ResourceMax)
	}
	base0 := r.units[r.seats[0].BaseUnitID]
	r.applyBaseRaidDamageLocked(base0, 100, 1, Vec2{X: 600, Y: 600})
	if len(r.world.CargoDrops) != 1 || r.world.CargoDrops[0].Amount != 800 || r.world.CargoDrops[0].ColorHex != "#f59e0b" {
		t.Fatalf("expected custom raid drop $800 #f59e0b, got %+v", r.world.CargoDrops)
	}
}

func TestBaseDoctrineEnemyAndAllyTargeting(t *testing.T) {
	if doc, ref := models.NormalizeSPASquadDoctrine("base", nil); doc != "base" || ref == nil || *ref != "enemy" {
		t.Fatalf("expected base/nil -> base/enemy, got %q/%v", doc, ref)
	}
	allyRef := "ally"
	if doc, ref := models.NormalizeSPASquadDoctrine("base", &allyRef); doc != "base" || ref == nil || *ref != "ally" {
		t.Fatalf("expected base/ally -> base/ally, got %q/%v", doc, ref)
	}

	cfg := testConfig()
	cfg.Units["flagship"] = models.SPAUnitConfig{
		UnitClass: "flagship", WeightClass: 9, IsBase: true, UnifiedVitals: true, IsCommandShip: true,
		ShieldBase: 3000, HullBase: 4000, Speed: 1.0, TurnRate: 0.04, IsEnabled: true,
	}
	cfg.GameModes = models.DefaultSPAGameModes()
	r := NewArenaRoom("base-doctrine-test", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()

	r.world = NewWorldState(3200, 1800, 0, cfg.Resources)
	r.seats[0].Occupied, r.seats[1].Occupied = true, true
	r.seats[0].Kind, r.seats[1].Kind = SpacePiratesArena.SeatKindHuman, SpacePiratesArena.SeatKindAI
	r.phase = SpacePiratesArena.MatchPhaseActive
	r.tick = 100

	// Stationary bases and roaming flagships for both seats.
	base0 := r.spawnUnitLocked(0, "corner_base", Vec2{X: 250, Y: 900}, 0, 0, false, "", "", 0)
	flag0 := r.spawnUnitLocked(0, "flagship", Vec2{X: 1600, Y: 900}, 0, 0, false, "", "", 0)
	base1 := r.spawnUnitLocked(1, "corner_base", Vec2{X: 2900, Y: 900}, 0, 0, false, "", "", 0)
	flag1 := r.spawnUnitLocked(1, "flagship", Vec2{X: 1700, Y: 900}, 0, 0, false, "", "", 0)
	r.seats[0].BaseUnitID, r.seats[0].FlagshipUnitID = base0.ID, flag0.ID
	r.seats[0].BaseAlive, r.seats[0].HasFlagship, r.seats[0].FlagshipAlive = true, true, true
	r.seats[1].BaseUnitID, r.seats[1].FlagshipUnitID = base1.ID, flag1.ID
	r.seats[1].BaseAlive, r.seats[1].HasFlagship, r.seats[1].FlagshipAlive = true, true, true

	// 1. base/enemy targets enemy stationary base (X=2900) over closer enemy flagship (X=1700)
	//    and refuses retaliation peel when hit by a nearby enemy escort.
	escort1 := r.spawnUnitLocked(1, "viper_interceptor", Vec2{X: 1550, Y: 950}, 99, 0, true, "wedge", "nearest_threat", 0)
	raider := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 1500, Y: 900}, 10, 0, true, "wedge", "base", 0)
	raider.DoctrineTargetRef = "enemy"
	raider.LastAttackerID = escort1.ID
	raider.LastAttackedTick = r.tick

	// 2. base/ally escorts own stationary base (X=250) even though own flagship is closer at X=1600.
	defender := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 900, Y: 900}, 11, 0, true, "guard", "base", 0)
	defender.DoctrineTargetRef = "ally"
	defDistBefore := math.Hypot(defender.Pos.X-base0.Pos.X, defender.Pos.Y-base0.Pos.Y)

	StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)

	if raider.CachedTargetID != base1.ID {
		t.Fatalf("expected base/enemy to target enemy stationary base %q over closer flagship %q, got %q", base1.ID, flag1.ID, raider.CachedTargetID)
	}
	if raider.AIState == "RETALIATE" {
		t.Fatalf("expected base/enemy to commit hard and ignore retaliation peel, got AIState=%q", raider.AIState)
	}
	defDistAfter := math.Hypot(defender.Pos.X-base0.Pos.X, defender.Pos.Y-base0.Pos.Y)
	if defender.AIState != "ESCORT" || defDistAfter >= defDistBefore {
		t.Fatalf("expected base/ally to escort own stationary base (state=%q, dist %.1f -> %.1f)", defender.AIState, defDistBefore, defDistAfter)
	}

	// 3. When no enemy stationary base exists, base/enemy falls back to enemy flagship.
	base1.IsDestroyed = true
	raider.CachedTargetID = ""
	raider.NextTargetEvalTick = 0
	r.tick++
	StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)
	if raider.CachedTargetID != flag1.ID {
		t.Fatalf("expected base/enemy fallback to enemy flagship %q when base destroyed, got %q", flag1.ID, raider.CachedTargetID)
	}
}

func TestBaseDefenseSeatVitalsReflectFlagship(t *testing.T) {
	cfg := testConfig()
	cfg.Units["flagship"] = models.SPAUnitConfig{
		UnitClass: "flagship", WeightClass: 9, IsBase: true, UnifiedVitals: true, IsCommandShip: true,
		ShieldBase: 3200, HullBase: 4800, Speed: 1.0, TurnRate: 0.04, IsEnabled: true,
	}
	cfg.GameModes = models.DefaultSPAGameModes()
	r := NewArenaRoom("bd-flagship-vitals-test", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()

	r.configureAISeatWithCharacterLocked(0, "", 0, 0)
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.startMatchLocked()

	checkFull := func(wantSh, wantShMax, wantHp, wantHpMax float32, label string) {
		t.Helper()
		raw := r.encodeLocked()
		st := SpacePiratesArena.GetRootAsSPAServerState(raw, 0)
		var seat SpacePiratesArena.SPASeatState
		st.Seats(&seat, 0)
		if seat.BaseShield() != wantSh || seat.BaseShieldMax() != wantShMax || seat.BaseHull() != wantHp || seat.BaseHullMax() != wantHpMax {
			t.Fatalf("%s: got sh=%.0f/%.0f hp=%.0f/%.0f, want sh=%.0f/%.0f hp=%.0f/%.0f",
				label, seat.BaseShield(), seat.BaseShieldMax(), seat.BaseHull(), seat.BaseHullMax(),
				wantSh, wantShMax, wantHp, wantHpMax)
		}
		if seat.ResourceCurrent() != 1000 || seat.ResourceMax() != 5000 {
			t.Fatalf("%s: expected bank 1000/5000 unchanged, got %d/%d", label, seat.ResourceCurrent(), seat.ResourceMax())
		}
	}

	// 1. At spawn: Flagship configured vitals (not base's 0 / 1000-of-5000 bank)
	checkFull(3200, 3200, 4800, 4800, "spawn")

	// 2. Damaged Flagship reflects live shield/hull
	flag := r.units[r.seats[0].FlagshipUnitID]
	if flag == nil {
		t.Fatal("expected seat 0 flagship to spawn in base_defense")
	}
	flag.UnifiedShield = 1200
	flag.UnifiedHull = 3100
	checkFull(1200, 3200, 3100, 4800, "damaged")

	// 3. Destroyed Flagship reports 0 / configured max in both full and delta snapshots (never flips to base bank)
	flag.IsDestroyed = true
	r.seats[0].FlagshipAlive = false
	delete(r.units, flag.ID)
	checkFull(0, 3200, 0, 4800, "destroyed-full")

	deltaSnap := r.buildSnapshotLocked(SpacePiratesArena.SnapshotKindDelta, nil, nil)
	deltaRaw := r.codec.EncodeServerState(deltaSnap)
	dst := SpacePiratesArena.GetRootAsSPAServerState(deltaRaw, 0)
	var cs SpacePiratesArena.SPACompactSeat
	dst.CompactSeats(&cs, 0)
	if cs.BaseShield() != 0 || cs.BaseHull() != 0 {
		t.Fatalf("destroyed-delta: expected 0/0 flagship vitals, got sh=%.0f hp=%.0f", cs.BaseShield(), cs.BaseHull())
	}
}

func TestCustomResourceHarvesterCollectionAndFlatBuffersWire(t *testing.T) {
	cfg := testConfig()
	cfg.Units["grav_extractor"] = models.SPAUnitConfig{
		UnitClass: "grav_extractor", DisplayName: "Grav Extractor", WeightClass: 4,
		IsHarvester: true, CargoCapacity: 200, HarvestRatePerSec: 20,
		AIBehavior: "harvester_gather_return", ShieldBase: 160, HullBase: 220,
		Speed: 2.2, TurnRate: 0.08, IsEnabled: true,
	}
	const customKey = "aether_crystal"
	const customEnum = int16(6)
	cfg.Resources[customKey] = models.SPAResource{
		ResourceKey:        customKey,
		EnumCode:           customEnum,
		DisplayName:        "Aether Crystal",
		Tier:               "rare",
		TierRank:           6,
		DollarValuePerUnit: 120,
		AllowedObjectTypes: []string{"asteroid_cluster"},
		HarvesterUnitClass: "mining_barge",
		YieldPerSec:        120,
		MaxCargoValue:      400,
		SpawnWeight:        25,
		ColorHex:           "#f43f5e",
		ImageAssetKey:      "/assets/narrative/portraits/aether_crystal.webp",
	}

	r := NewArenaRoom("custom-resource-parity", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()

	r.configureAISeatWithCharacterLocked(0, "", 0, 0)
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.startMatchLocked()

	// Inject a custom-resource node near Seat 0's base
	base0 := r.units[r.seats[0].BaseUnitID]
	base0.Pos = Vec2{X: 300, Y: 900}
	r.world.Env.Objects = []*envphysics.ActiveEnvObject{
		{
			ID:             9901,
			ObjectType:     "asteroid_cluster",
			Center:         envphysics.Vec2{X: 460, Y: 900},
			BoundingRadius: 60,
			Components: []*envphysics.EnvComponent{
				{
					ID:               9902,
					ObjectID:         9901,
					Kind:             "resource_node",
					KindCode:         envphysics.ParseComponentKind("resource_node"),
					Pos:              envphysics.Vec2{X: 460, Y: 900},
					Radius:           24,
					IsNode:           true,
					ResourceKey:      customKey,
					ResourceEnumCode: uint8(customEnum),
					ColorHex:         "#f43f5e",
				},
			},
		},
	}

	// Non-matching harvester must ignore the custom resource node
	wrongHarv := r.spawnUnitLocked(0, "grav_extractor", Vec2{X: 455, Y: 900}, 0, 0, false, "", "harvesting_loop", 0)
	// Matching harvester must lock onto, mine, and deliver the custom resource
	matchHarv := r.spawnUnitLocked(0, "mining_barge", Vec2{X: 455, Y: 900}, 0, 0, false, "", "harvesting_loop", 0)
	matchHarv.CargoCapacity = 40

	delivered := int32(0)
	var deliveredRes SpacePiratesArena.ResourceType
	for step := 0; step < 300; step++ {
		r.tick++
		StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, func(seatIdx int8, amount int32, _ bool, resType SpacePiratesArena.ResourceType, _ Vec2) {
			if seatIdx == 0 {
				delivered += amount
				deliveredRes = resType
			}
		})
		if delivered > 0 {
			break
		}
	}

	if wrongHarv.CargoHeld > 0 || wrongHarv.ResourceKey == customKey {
		t.Fatalf("non-specialty harvester must not mine %q, got cargo=%d key=%q", customKey, wrongHarv.CargoHeld, wrongHarv.ResourceKey)
	}
	if delivered < 40 {
		t.Fatalf("expected matching harvester to mine and deliver >=40 of custom resource %q, got %d (state=%s cargo=%d)", customKey, delivered, matchHarv.AIState, matchHarv.CargoHeld)
	}
	if deliveredRes != SpacePiratesArena.ResourceType(customEnum) {
		t.Fatalf("expected delivered wire ResourceType=%d, got %d", customEnum, deliveredRes)
	}

	// Verify FlatBuffers full snapshot preserves custom ubyte ResourceType=6 on env component
	raw := r.encodeLocked()
	fb := SpacePiratesArena.GetRootAsSPAServerState(raw, 0)
	foundCustomEnv := false
	for i := 0; i < fb.EnvObjectsLength(); i++ {
		var eo SpacePiratesArena.SPAEnvObject
		fb.EnvObjects(&eo, i)
		for j := 0; j < eo.ComponentsLength(); j++ {
			var comp SpacePiratesArena.SPAEnvComponent
			eo.Components(&comp, j)
			if comp.ResourceType() == SpacePiratesArena.ResourceType(customEnum) {
				foundCustomEnv = true
			}
		}
	}
	if !foundCustomEnv {
		t.Fatalf("expected FlatBuffers SPAEnvComponent to encode custom ResourceType=%d", customEnum)
	}
}

func TestFlagshipRightOfWayAndSameFactionPeerYielding(t *testing.T) {
	cfg := testConfig()
	cfg.Units["flagship"] = models.SPAUnitConfig{
		UnitClass: "flagship", DisplayName: "Command Flagship", WeightClass: 10, UnitSizePx: 110.0,
		IsBase: true, UnifiedVitals: true, IsCommandShip: true,
		AIBehavior: "flagship_hold", ProjType: "laser", CanFire: true,
		ShieldBase: 10000, HullBase: 14000, Speed: 2.4, TurnRate: 0.25,
		DamagePerShot: 55, MaxCooldown: 16, ProjectileSpeed: 24, ProjectileRange: 460, OptimalRange: 340,
		RallyAuraRadius: 320, IsEnabled: true,
	}

	r := NewArenaRoom("flagship-row-room", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.skirmishMode = SpacePiratesArena.SkirmishModeFlagshipBattle
	r.world.Env.Objects = nil
	r.seats[0].Kind = SpacePiratesArena.SeatKindHuman
	r.seats[0].Occupied = true
	r.seats[0].PlayerID = 77
	r.seats[0].Username = "Admiral"
	r.seats[0].Loadout = models.SPAPlayerLoadout{Name: "Admiral"}
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.startMatchLocked()

	// Remove enemy base so friendly units stay parked/hovering in place unless yielding
	delete(r.units, r.seats[1].BaseUnitID)
	if r.seats[1].FlagshipUnitID != "" {
		delete(r.units, r.seats[1].FlagshipUnitID)
	}

	// Ensure seat 0 has a mobile flagship at (600, 900) flying straight east under manual thrust
	flag := r.units[r.seats[0].FlagshipUnitID]
	if flag == nil {
		flag = r.spawnUnitLocked(0, "flagship", Vec2{X: 600, Y: 900}, 0, 0, false, "", "", 0)
		r.seats[0].FlagshipUnitID = flag.ID
		r.seats[0].HasFlagship = true
		r.seats[0].FlagshipAlive = true
	}
	flag.Pos = Vec2{X: 600, Y: 900}
	flag.Vel = Vec2{X: 2.4, Y: 0}
	flag.Angle = 0

	// 1. Place a dense wall of heavy friendly ships directly across the Flagship's eastbound flight lane
	blockers := []*Unit{
		r.spawnUnitLocked(0, "torpedo_bomber", Vec2{X: 760, Y: 900}, 0, 0, false, "", "skirmish_seek", 0),
		r.spawnUnitLocked(0, "torpedo_bomber", Vec2{X: 760, Y: 840}, 0, 0, false, "", "skirmish_seek", 0),
		r.spawnUnitLocked(0, "torpedo_bomber", Vec2{X: 760, Y: 960}, 0, 0, false, "", "skirmish_seek", 0),
		r.spawnUnitLocked(0, "torpedo_bomber", Vec2{X: 840, Y: 900}, 0, 0, false, "", "skirmish_seek", 0),
	}

	// Simulate 140 ticks of uninterrupted forward manual thrust; Flagship should glide through unimpeded
	for step := 0; step < 140; step++ {
		r.tick++
		r.seats[0].ManualMoveForward = 1.0
		r.seats[0].ManualMoveStrafe = 0.0
		r.seats[0].ManualHasAim = true
		r.seats[0].ManualAimX = flag.Pos.X + 400
		r.seats[0].ManualAimY = 900
		r.seats[0].ManualLastInputTick = r.tick

		prevVx := flag.Vel.X
		StepAI(r.units, &r.seats, r.world, nil, r.config.Ruleset, r.config.Resources, r.tick, nil)
		r.resolveSeparationLocked()

		if flag.Vel.X < prevVx-0.15 {
			t.Fatalf("tick %d: friendly units braked mobile flagship (vx %.3f -> %.3f)", step, prevVx, flag.Vel.X)
		}
		for _, b := range blockers {
			minD := UnitHitboxRadius(flag) + UnitHitboxRadius(b)
			if d := math.Hypot(b.Pos.X-flag.Pos.X, b.Pos.Y-flag.Pos.Y); d < minD-0.6 {
				t.Fatalf("tick %d: blocker overlapped flagship (d=%.2f < minD=%.2f)", step, d, minD)
			}
		}
	}
	// At speed 2.4 over 140 ticks (~336px), Flagship should cleanly clear past X=900
	if flag.Pos.X < 900.0 {
		t.Fatalf("expected flagship to fly unimpeded past friendly wall (X>=900), stalled at pos=%+v", flag.Pos)
	}

	// 2. Hard-contact separation directly on Flagship bow must apply 0% pushback/braking to Flagship
	flag.Pos = Vec2{X: 1400, Y: 900}
	flag.Vel = Vec2{X: 2.4, Y: 0}
	allyOnBow := r.spawnUnitLocked(0, "torpedo_bomber", Vec2{X: 1420, Y: 900}, 0, 0, false, "", "skirmish_seek", 0)
	allyOnBow.Vel = Vec2{X: -1.5, Y: 0}
	origFlagPos := flag.Pos
	origFlagVel := flag.Vel
	r.resolveSeparationLocked()
	if flag.Pos != origFlagPos {
		t.Fatalf("mobile flagship must not be pushed back by own-faction ally: %+v -> %+v", origFlagPos, flag.Pos)
	}
	if flag.Vel != origFlagVel {
		t.Fatalf("mobile flagship velocity must not be braked by own-faction ally: %+v -> %+v", origFlagVel, flag.Vel)
	}
	if d := math.Hypot(allyOnBow.Pos.X-flag.Pos.X, allyOnBow.Pos.Y-flag.Pos.Y); d < UnitHitboxRadius(flag)+UnitHitboxRadius(allyOnBow)-0.5 {
		t.Fatalf("ally on bow still overlaps flagship after separation: d=%.2f", d)
	}

	// 3. Same-faction peer yielding: faster transiting ship flows past hovering friendly peers without stalling
	peerA := r.spawnUnitLocked(0, "viper_interceptor", Vec2{X: 1000, Y: 1400}, 0, 0, false, "", "skirmish_seek", 0)
	peerA.Speed = 3.2
	peerA.Vel = Vec2{X: 3.2, Y: 0}
	peerA.Angle = 0
	parked := r.spawnUnitLocked(0, "torpedo_bomber", Vec2{X: 1070, Y: 1400}, 0, 0, false, "", "skirmish_seek", 0)
	parked.Vel = Vec2{}
	origParkedY := parked.Pos.Y

	allPeerTest := []*Unit{peerA, parked}
	var noBases [MaxSeats]*Unit
	var noSpawns [MaxSeats]Vec2
	for tick := 0; tick < 35; tick++ {
		// Maintain peerA's eastbound cruise intent (matching moveShip RCS blending on both axes)
		peerA.Vel.X += (3.2 - peerA.Vel.X) * rcsVelocityBlend
		peerA.Vel.Y += (0.0 - peerA.Vel.Y) * rcsVelocityBlend
		applyLocalUnitAvoidance(allPeerTest, noBases, noSpawns, r.world)
		peerA.Pos.X += peerA.Vel.X
		peerA.Pos.Y += peerA.Vel.Y
		parked.Pos.X += parked.Vel.X
		parked.Pos.Y += parked.Vel.Y
		r.resolveSeparationLocked()
	}
	if math.Abs(parked.Pos.Y-origParkedY) < 10.0 {
		t.Fatalf("expected hovering teammate to step laterally out of faster ally's lane, deltaY=%.2f", math.Abs(parked.Pos.Y-origParkedY))
	}
	if peerA.Pos.X < 1090.0 {
		t.Fatalf("expected faster ally to pass cleanly through hovering teammate without stalling, pos=%+v", peerA.Pos)
	}
}

func TestFlagshipAftFlankLaunchBaysAndEgress(t *testing.T) {
	cfg := testConfig()
	cfg.Units["flagship"] = models.SPAUnitConfig{
		UnitClass: "flagship", DisplayName: "Command Flagship", WeightClass: 10, UnitSizePx: 110.0,
		IsBase: true, UnifiedVitals: true, IsCommandShip: true,
		AIBehavior: "flagship_hold", ProjType: "laser", CanFire: true,
		ShieldBase: 10000, HullBase: 14000, Speed: 2.4, TurnRate: 0.25,
		DamagePerShot: 55, MaxCooldown: 16, ProjectileSpeed: 24, ProjectileRange: 460, OptimalRange: 340,
		RallyAuraRadius: 320, IsEnabled: true,
	}

	r := NewArenaRoom("flagship-launch-bays-room", "pve", cfg)
	r.mu.Lock()
	defer r.mu.Unlock()
	r.skirmishMode = SpacePiratesArena.SkirmishModeFlagshipBattle
	r.world.Env.Objects = nil
	r.seats[0].Kind = SpacePiratesArena.SeatKindHuman
	r.seats[0].Occupied = true
	r.seats[0].PlayerID = 88
	r.seats[0].Username = "Admiral"
	r.seats[0].Loadout = models.SPAPlayerLoadout{
		Name: "LaunchTest",
		Squads: []models.SPASquadComp{
			{
				ID:         1,
				Name:       "Alpha Wing",
				Units:      []string{"viper_interceptor", "viper_interceptor", "torpedo_bomber", "viper_interceptor"},
				LeaderSlot: 0,
				Formation:  "wedge",
				Doctrine:   "skirmish_seek",
			},
		},
	}
	r.configureAISeatWithCharacterLocked(1, "", 0, 0)
	r.startMatchLocked()

	flag := r.units[r.seats[0].FlagshipUnitID]
	if flag == nil {
		t.Fatal("expected seat 0 mobile flagship to spawn")
	}
	flag.Pos = Vec2{X: 1400, Y: 900}
	flag.Angle = 0
	flag.Vel = Vec2{X: 2.2, Y: 0} // moving east -> aft/flank bays are west/north-west/south-west
	r.seats[0].ResourceCurrent = 5000
	r.seats[0].DeployCooldown = 0

	if !r.deploySquadLocked(0, 1) {
		t.Fatal("expected squad deployment from mobile flagship to succeed")
	}

	flagR := UnitHitboxRadius(flag)
	var launched []*Unit
	for _, u := range r.units {
		if u.SeatIndex == 0 && !u.IsBase {
			launched = append(launched, u)
		}
	}
	if len(launched) != 4 {
		t.Fatalf("expected 4 launched squad units, got %d", len(launched))
	}

	for _, u := range launched {
		dx := u.Pos.X - flag.Pos.X
		dy := u.Pos.Y - flag.Pos.Y
		dist := math.Hypot(dx, dy)
		minClear := flagR + UnitHitboxRadius(u) + 38.0
		if dist < minClear {
			t.Fatalf("unit %s spawned too close to flagship hull: dist=%.1f < %.1f", u.ID, dist, minClear)
		}
		// Must stay outside forward travel bow cone (travelHeading = 0 -> dot <= cos(75deg) ~ 0.26)
		cosRel := dx / dist
		if cosRel > 0.26 {
			t.Fatalf("unit %s spawned inside flagship forward bow cone (pos=%+v, flag=%+v, cos=%.2f)", u.ID, u.Pos, flag.Pos, cosRel)
		}
		// Outward launch egress velocity & heading
		velDot := u.Vel.X*(dx/dist) + u.Vel.Y*(dy/dist)
		if velDot < u.Speed*0.5 {
			t.Fatalf("unit %s missing outward launch egress velocity (velDot=%.2f, speed=%.2f)", u.ID, velDot, u.Speed)
		}
	}
	for i := 0; i < len(launched); i++ {
		for j := i + 1; j < len(launched); j++ {
			minD := UnitHitboxRadius(launched[i]) + UnitHitboxRadius(launched[j])
			d := math.Hypot(launched[j].Pos.X-launched[i].Pos.X, launched[j].Pos.Y-launched[i].Pos.Y)
			if d < minD-0.5 {
				t.Fatalf("launched units %s and %s overlapped: d=%.2f < minD=%.2f", launched[i].ID, launched[j].ID, d, minD)
			}
		}
	}

	// Wall-backed fallback: back the Flagship against the west arena wall facing east;
	// aft is out of bounds so launches must spill cleanly to open north/south flanks within bounds.
	for _, u := range launched {
		delete(r.units, u.ID)
	}
	flag.Pos = Vec2{X: 105, Y: 900}
	flag.Vel = Vec2{X: 2.0, Y: 0}
	flag.Angle = 0
	r.seats[0].DeployCooldown = 0
	if !r.deploySquadLocked(0, 1) {
		t.Fatal("expected wall-backed squad deployment to succeed")
	}
	for _, u := range r.units {
		if u.SeatIndex != 0 || u.IsBase {
			continue
		}
		edgePad := math.Max(40.0, UnitHitboxRadius(u)+8.0)
		if u.Pos.X < edgePad-0.5 || u.Pos.X > r.world.ArenaWidth-edgePad+0.5 || u.Pos.Y < edgePad-0.5 || u.Pos.Y > r.world.ArenaHeight-edgePad+0.5 {
			t.Fatalf("wall-backed launch spawned out of bounds: pos=%+v", u.Pos)
		}
		if d := math.Hypot(u.Pos.X-flag.Pos.X, u.Pos.Y-flag.Pos.Y); d < flagR+UnitHitboxRadius(u) {
			t.Fatalf("wall-backed launch overlapped flagship: d=%.1f", d)
		}
	}
}

func TestHudCutoutBorderBlocksUnitsProjectilesLOSAndNav(t *testing.T) {
	w := NewWorldState(3200, 1800, 0, nil)
	rect, ok := w.HudCutoutRect()
	if !ok {
		t.Fatal("expected valid HUD cutout rect")
	}
	if math.Abs(rect.MinX-960) > 0.01 || math.Abs(rect.MaxX-2240) > 0.01 ||
		math.Abs(rect.MinY-1476) > 0.01 || math.Abs(rect.MaxY-1800) > 0.01 {
		t.Fatalf("unexpected HUD cutout rect: %+v", rect)
	}

	// 1. Unit driving straight down into top edge of cockpit cutout stops cleanly at rect.MinY - edgePad
	u := &Unit{
		ID:         "test_ship_top",
		UnitType:   "viper_interceptor",
		UnitSizePx: 46,
		Speed:      8,
		Pos:        Vec2{X: 1600, Y: rect.MinY - 40},
		Vel:        Vec2{X: 3, Y: 25},
	}
	edgePad := math.Max(28.0, UnitHitboxRadius(u)+4.0)
	clampUnitPos(u, w)
	if u.Pos.Y > rect.MinY-edgePad+0.01 {
		t.Fatalf("unit crossed HUD cutout top edge: y=%.2f, maxAllowed=%.2f", u.Pos.Y, rect.MinY-edgePad)
	}
	if u.Vel.Y > 0.001 {
		t.Fatalf("expected downward velocity into cutout top edge to be cancelled, got %.3f", u.Vel.Y)
	}
	if math.Abs(u.Vel.X-3) > 0.01 {
		t.Fatalf("expected tangential X velocity to be preserved along cutout top edge, got %.3f", u.Vel.X)
	}

	// 2. Unit flying in bottom-left open flank enters freely until hitting rect.MinX - edgePad
	flank := &Unit{
		ID:         "test_ship_flank",
		UnitType:   "viper_interceptor",
		UnitSizePx: 46,
		Speed:      8,
		Pos:        Vec2{X: 400, Y: 1650},
		Vel:        Vec2{X: 5, Y: 0},
	}
	clampUnitPos(flank, w)
	if math.Abs(flank.Pos.X-405) > 0.01 || math.Abs(flank.Pos.Y-1650) > 0.01 {
		t.Fatalf("expected open bottom-left flank to remain playable, got pos=%+v", flank.Pos)
	}
	flank.Pos = Vec2{X: rect.MinX - edgePad + 12, Y: 1650}
	flank.Vel = Vec2{X: 10, Y: -2}
	clampUnitPos(flank, w)
	if flank.Pos.X > rect.MinX-edgePad+0.01 {
		t.Fatalf("unit crossed HUD cutout left edge: x=%.2f, maxAllowed=%.2f", flank.Pos.X, rect.MinX-edgePad)
	}
	if flank.Vel.X > 0.001 {
		t.Fatalf("expected rightward velocity into cutout left edge to be cancelled, got %.3f", flank.Vel.X)
	}

	// 3. LOS blocked across cutout, open above cutout
	if w.HasLineOfSight(Vec2{X: 700, Y: 1650}, Vec2{X: 2500, Y: 1650}) {
		t.Fatal("expected LOS across HUD cutout to be blocked")
	}
	if !w.HasLineOfSight(Vec2{X: 700, Y: 1300}, Vec2{X: 2500, Y: 1300}) {
		t.Fatal("expected LOS above HUD cutout to remain open")
	}

	// 4. Projectile hitting HUD cutout terminates at wall
	cfg := testConfig()
	cfg.Ruleset.ArenaWidth = 3200
	cfg.Ruleset.ArenaHeight = 1800
	r := NewArenaRoom("hud-cutout-test", "pve", cfg)
	r.world = w
	r.projectiles = append(r.projectiles, &Projectile{
		ID:        "p_cutout",
		SeatIndex: 0,
		ProjType:  "laser",
		Pos:       Vec2{X: 1600, Y: rect.MinY - 5},
		PrevPos:   Vec2{X: 1600, Y: rect.MinY - 5},
		Vel:       Vec2{X: 0, Y: 20},
		Life:      30,
	})
	r.stepProjectilesLocked()
	if len(r.projectiles) != 0 {
		t.Fatalf("expected projectile hitting HUD cutout to be removed, still have %d", len(r.projectiles))
	}

	// 5. Harvester nav grid marks cutout interior as blocked even with zero env obstacles
	var emptyBySeat [MaxSeats][]*Unit
	nav := &harvesterNavCache{world: w, unitsBySeat: &emptyBySeat}
	nav.ensureBase()
	midC := clampInt(int(1600*nav.invCell), 0, nav.cols-1)
	midR := clampInt(int(1650*nav.invCell), 0, nav.rows-1)
	if !nav.baseBlocked[midR*nav.cols+midC] {
		t.Fatal("expected harvester nav grid to mark HUD cutout interior as baseBlocked")
	}
}
