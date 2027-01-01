package spacePiratesArena

import (
	"math"
	"testing"

	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

func newTestUnit(id string, seq uint32, seat int8, pos, vel Vec2, speed float64) *Unit {
	u := &Unit{
		SeqID:       seq,
		ID:          id,
		UnitType:    "interceptor",
		SeatIndex:   seat,
		WeightClass: 2,
		UnitSizePx:  44.0, // Hitbox radius ~22px
		Pos:         pos,
		Vel:         vel,
		Speed:       speed,
		Angle:       math.Atan2(vel.Y, vel.X),
		CanFire:     true,
	}
	u.ChassisBase.CanFire = true
	return u
}

func newTestWorld() *WorldState {
	return &WorldState{
		ArenaWidth:  3200,
		ArenaHeight: 1800,
	}
}

func TestPlayerControlledUnitHasFlagshipRightOfWay(t *testing.T) {
	world := newTestWorld()
	var bases [MaxSeats]*Unit
	var spawns [MaxSeats]Vec2
	var seats [MaxSeats]Seat

	// Player controls a non-flagship wingman (Squad 1, Slot 1) flying east at 3.5 px/tick.
	player := newTestUnit("player", 1, 0, Vec2{X: 800, Y: 900}, Vec2{X: 3.5, Y: 0}, 3.5)
	player.ManualControl = true
	player.SquadID = 1
	player.SlotOffset = 1

	// AI Squad Leader of another squad (and a solo ally) sitting directly ahead in the player's corridor.
	otherLeader := newTestUnit("other_lead", 2, 0, Vec2{X: 920, Y: 902}, Vec2{X: 0, Y: 0}, 3.0)
	otherLeader.SquadID = 2
	otherLeader.IsSquadLeader = true

	// Own AI Squad Leader directly in the player's path while player closes fast.
	ownLeader := newTestUnit("own_lead", 3, 0, Vec2{X: 860, Y: 901}, Vec2{X: 0, Y: 0}, 3.0)
	ownLeader.SquadID = 1
	ownLeader.IsSquadLeader = true

	origPos := player.Pos
	origVel := player.Vel

	applyLocalUnitAvoidance([]*Unit{player, otherLeader, ownLeader}, bases, spawns, &seats, world)

	if player.Pos != origPos || player.Vel != origVel {
		t.Fatalf("player-controlled unit should be completely undisturbed: pos %+v->%+v vel %+v->%+v", origPos, player.Pos, origVel, player.Vel)
	}
	if math.Abs(otherLeader.Pos.Y-902) < 0.5 || math.Abs(otherLeader.Vel.Y) < 0.5 {
		t.Fatalf("other squad leader should part laterally for player unit, got pos=%+v vel=%+v", otherLeader.Pos, otherLeader.Vel)
	}
	if math.Abs(ownLeader.Pos.Y-901) < 0.5 || math.Abs(ownLeader.Vel.Y) < 0.5 {
		t.Fatalf("own AI squad leader should yield when player-controlled wingman closes in, got pos=%+v vel=%+v", ownLeader.Pos, ownLeader.Vel)
	}

	// Hard separation check: player overlapping ally takes 0% displacement and 0% braking.
	room := &ArenaRoom{
		world: world,
		seats: seats,
		units: map[string]*Unit{
			player.ID:      player,
			otherLeader.ID: otherLeader,
		},
	}
	player.Pos = Vec2{X: 800, Y: 900}
	player.Vel = Vec2{X: 3.5, Y: 0}
	otherLeader.Pos = Vec2{X: 820, Y: 900}
	otherLeader.Vel = Vec2{X: 0, Y: 0}

	room.resolveSeparationLocked()

	if player.Pos.X != 800 || player.Pos.Y != 900 || player.Vel.X != 3.5 || player.Vel.Y != 0 {
		t.Fatalf("hard separation must not push or brake player-controlled unit: pos=%+v vel=%+v", player.Pos, player.Vel)
	}
	minD := UnitHitboxRadius(player) + UnitHitboxRadius(otherLeader)
	if dist := math.Hypot(otherLeader.Pos.X-player.Pos.X, otherLeader.Pos.Y-player.Pos.Y); dist < minD-0.1 {
		t.Fatalf("ally must be fully separated from player unit: dist=%.2f minD=%.2f", dist, minD)
	}
}

func TestSquadFormationFlightDoesNotSelfImpede(t *testing.T) {
	world := newTestWorld()
	var bases [MaxSeats]*Unit
	var spawns [MaxSeats]Vec2
	var seats [MaxSeats]Seat

	// Test both tight column (nose-to-tail) and diamond (slot 3 directly ahead of leader).
	for _, formation := range []string{"column", "diamond", "wedge", "phalanx", "line"} {
		leader := newTestUnit("lead", 10, 0, Vec2{X: 1000, Y: 900}, Vec2{X: 3.0, Y: 0}, 3.2)
		leader.SquadID = 7
		leader.IsSquadLeader = true
		leader.Formation = formation
		leader.FormationHeading = 0
		leader.HasFormHeading = true

		all := []*Unit{leader}
		origPos := make([]Vec2, 0, 5)
		origVel := make([]Vec2, 0, 5)
		origPos = append(origPos, leader.Pos)
		origVel = append(origVel, leader.Vel)

		for slot := 1; slot <= 4; slot++ {
			w := newTestUnit("w", uint32(10+slot), 0, Vec2{}, Vec2{X: 3.0, Y: 0}, 3.2)
			w.ID = "w" + string(rune('0'+slot))
			w.SquadID = 7
			w.SlotOffset = slot
			w.Formation = formation
			w.Pos = computeFormationSlot(leader, w, formation, slot)
			all = append(all, w)
			origPos = append(origPos, w.Pos)
			origVel = append(origVel, w.Vel)
		}

		applyLocalUnitAvoidance(all, bases, spawns, &seats, world)

		for idx, u := range all {
			if math.Hypot(u.Pos.X-origPos[idx].X, u.Pos.Y-origPos[idx].Y) > 1e-6 ||
				math.Hypot(u.Vel.X-origVel[idx].X, u.Vel.Y-origVel[idx].Y) > 1e-6 {
				t.Fatalf("formation %q unit %s (slot %d) should not be impeded while cruising in formation: pos %+v->%+v vel %+v->%+v",
					formation, u.ID, u.SlotOffset, origPos[idx], u.Pos, origVel[idx], u.Vel)
			}
		}
	}
}

func TestSquadLeaderAndMembersPartLowerTierAllies(t *testing.T) {
	world := newTestWorld()
	var bases [MaxSeats]*Unit
	var spawns [MaxSeats]Vec2
	var seats [MaxSeats]Seat
	seats[0].TeamID = 1
	seats[1].TeamID = 1 // Allied seat on same team

	// Moving Squad Leader approaches a slower member of another squad.
	leader := newTestUnit("lead", 20, 0, Vec2{X: 1000, Y: 900}, Vec2{X: 3.2, Y: 0}, 3.2)
	leader.SquadID = 3
	leader.IsSquadLeader = true

	otherMember := newTestUnit("other_mem", 21, 0, Vec2{X: 1110, Y: 902}, Vec2{X: 0.2, Y: 0}, 3.0)
	otherMember.SquadID = 4
	otherMember.SlotOffset = 1

	// Moving Squad Member approaches an allied-team Tier-1 solo unit.
	member := newTestUnit("mem", 22, 0, Vec2{X: 1000, Y: 1300}, Vec2{X: 3.2, Y: 0}, 3.2)
	member.SquadID = 3
	member.SlotOffset = 1

	alliedSolo := newTestUnit("solo", 23, 1, Vec2{X: 1100, Y: 1302}, Vec2{X: 0, Y: 0}, 2.8)

	origLeadVel := leader.Vel
	origMemVel := member.Vel

	applyLocalUnitAvoidance([]*Unit{leader, otherMember, member, alliedSolo}, bases, spawns, &seats, world)

	if leader.Vel != origLeadVel {
		t.Fatalf("squad leader should not be deflected by lower-tier member: vel %+v->%+v", origLeadVel, leader.Vel)
	}
	if math.Abs(otherMember.Pos.Y-902) < 0.5 {
		t.Fatalf("other squad member should part corridor ahead of moving squad leader: pos=%+v vel=%+v", otherMember.Pos, otherMember.Vel)
	}
	if member.Vel != origMemVel {
		t.Fatalf("squad member should not be deflected by Tier-1 solo ally: vel %+v->%+v", origMemVel, member.Vel)
	}
	if math.Abs(alliedSolo.Pos.Y-1302) < 0.5 {
		t.Fatalf("allied solo unit should part corridor ahead of moving squad member: pos=%+v vel=%+v", alliedSolo.Pos, alliedSolo.Vel)
	}
}

func TestLeaderTurningIntoOwnWingmanPartsWingmanCleanly(t *testing.T) {
	world := newTestWorld()
	var bases [MaxSeats]*Unit
	var spawns [MaxSeats]Vec2
	var seats [MaxSeats]Seat

	// Squad leader accelerates straight toward a slow/stalled own wingman.
	leader := newTestUnit("lead", 30, 0, Vec2{X: 1000, Y: 900}, Vec2{X: 3.4, Y: 0}, 3.4)
	leader.SquadID = 9
	leader.IsSquadLeader = true

	wingman := newTestUnit("wing", 31, 0, Vec2{X: 1080, Y: 901}, Vec2{X: 0.2, Y: 0}, 3.4)
	wingman.SquadID = 9
	wingman.SlotOffset = 1

	origLeadVel := leader.Vel
	origLeadPos := leader.Pos

	applyLocalUnitAvoidance([]*Unit{leader, wingman}, bases, spawns, &seats, world)

	if leader.Pos != origLeadPos || leader.Vel != origLeadVel {
		t.Fatalf("squad leader must not be impeded by own stalled wingman: pos %+v->%+v vel %+v->%+v", origLeadPos, leader.Pos, origLeadVel, leader.Vel)
	}
	if math.Abs(wingman.Pos.Y-901) < 0.5 || math.Abs(wingman.Vel.Y) < 0.5 {
		t.Fatalf("stalled wingman must yield laterally when own leader closes in: pos=%+v vel=%+v", wingman.Pos, wingman.Vel)
	}
}

func TestReturningHarvesterYieldsToMovingFlagshipNotParkedFlagship(t *testing.T) {
	world := newTestWorld()
	var bases [MaxSeats]*Unit
	var spawns [MaxSeats]Vec2
	var seats [MaxSeats]Seat

	flag := newTestUnit("flag", 40, 0, Vec2{X: 1000, Y: 900}, Vec2{X: 0, Y: 0}, 2.0)
	flag.IsBase = true
	flag.UnitType = "flagship"
	flag.UnitSizePx = 90.0
	bases[0] = flag

	harv := newTestUnit("harv", 41, 0, Vec2{X: 1120, Y: 902}, Vec2{X: -2.0, Y: 0}, 2.2)
	harv.IsHarvester = true
	harv.AIState = "RETURN"
	harv.CargoHeld = 50

	// 1. Parked Flagship: returning harvester must NOT be pushed away so it can offload.
	origHarvPos := harv.Pos
	applyLocalUnitAvoidance([]*Unit{flag, harv}, bases, spawns, &seats, world)
	if harv.Pos != origHarvPos {
		t.Fatalf("returning harvester should not be pushed away from parked flagship: %+v->%+v", origHarvPos, harv.Pos)
	}

	// 2. Moving Flagship heading right toward harvester: harvester yields laterally while Flagship is untouched.
	flag.Vel = Vec2{X: 2.0, Y: 0}
	flag.Angle = 0
	origFlagVel := flag.Vel
	applyLocalUnitAvoidance([]*Unit{flag, harv}, bases, spawns, &seats, world)
	if flag.Vel != origFlagVel {
		t.Fatalf("moving flagship must never be pushed by returning harvester: %+v->%+v", origFlagVel, flag.Vel)
	}
	if math.Abs(harv.Pos.Y-902) < 0.5 {
		t.Fatalf("returning harvester should yield laterally to moving flagship: pos=%+v vel=%+v", harv.Pos, harv.Vel)
	}
}

func TestSameSquadSeparationRespectsSlotOrderWithoutBraking(t *testing.T) {
	world := newTestWorld()
	var seats [MaxSeats]Seat

	w1 := newTestUnit("w1", 50, 0, Vec2{X: 1000, Y: 900}, Vec2{X: 3.0, Y: 0}, 3.2)
	w1.SquadID = 5
	w1.SlotOffset = 1

	w2 := newTestUnit("w2", 51, 0, Vec2{X: 1016, Y: 902}, Vec2{X: 2.5, Y: -0.5}, 3.2)
	w2.SquadID = 5
	w2.SlotOffset = 2

	room := &ArenaRoom{
		world: world,
		seats: seats,
		units: map[string]*Unit{w1.ID: w1, w2.ID: w2},
	}

	room.resolveSeparationLocked()

	shift1 := math.Hypot(w1.Pos.X-1000, w1.Pos.Y-900)
	shift2 := math.Hypot(w2.Pos.X-1016, w2.Pos.Y-902)
	if shift2 <= shift1*2.0 {
		t.Fatalf("higher SlotOffset wingman should absorb majority of overlap separation: shift1=%.2f shift2=%.2f", shift1, shift2)
	}
	if w1.Vel.X < 2.5 {
		t.Fatalf("slot-1 wingman should preserve forward momentum during same-squad slip: vel=%+v", w1.Vel)
	}
}

func TestStationaryPlayerAndSquadSettleWithoutBumping(t *testing.T) {
	world := newTestWorld()
	var seats [MaxSeats]Seat
	seats[0].SeatIndex = 0
	seats[0].Kind = SpacePiratesArena.SeatKindHuman
	seats[0].Occupied = true
	seats[0].SpawnPos = Vec2{X: 1400, Y: 900}
	seats[0].HasSpawnPos = true

	leader := newTestUnit("player_lead", 100, 0, Vec2{X: 1400, Y: 900}, Vec2{}, 3.4)
	leader.ManualControl = true
	leader.SquadID = 11
	leader.IsSquadLeader = true
	leader.Formation = "wedge"
	leader.FormationHeading = 0
	leader.HasFormHeading = true
	leader.TurnRate = 0.15

	units := map[string]*Unit{leader.ID: leader}
	wingmen := make([]*Unit, 0, 4)
	for slot := 1; slot <= 4; slot++ {
		w := newTestUnit("w"+string(rune('0'+slot)), uint32(100+slot), 0, Vec2{X: 1320 - float64(slot)*20, Y: 900 + float64(slot)*15}, Vec2{}, 3.4)
		w.SquadID = 11
		w.SlotOffset = slot
		w.Formation = "wedge"
		w.Doctrine = "skirmish_seek"
		w.TurnRate = 0.15
		units[w.ID] = w
		wingmen = append(wingmen, w)
	}

	room := &ArenaRoom{
		world: world,
		seats: seats,
		units: units,
	}
	ruleset := models.SPARuleset{}
	origPlayerPos := leader.Pos

	// Run 180 ticks (3 seconds) while stationary player spins their mouse aim 360 degrees.
	for tick := uint64(1); tick <= 180; tick++ {
		ang := float64(tick) * 0.08
		room.seats[0].ManualHasAim = true
		room.seats[0].ManualAimX = leader.Pos.X + math.Cos(ang)*400
		room.seats[0].ManualAimY = leader.Pos.Y + math.Sin(ang)*400
		StepAI(room.units, &room.seats, world, nil, ruleset, nil, tick, nil)
		room.resolveSeparationLocked()
	}

	if leader.Pos != origPlayerPos || leader.Vel != (Vec2{}) {
		t.Fatalf("stationary player-controlled leader must never be pushed: orig=%+v got pos=%+v vel=%+v", origPlayerPos, leader.Pos, leader.Vel)
	}
	for _, w := range wingmen {
		spd := math.Hypot(w.Vel.X, w.Vel.Y)
		if spd > 0.01 {
			t.Fatalf("wingman %s should settle to a full stop around stationary leader, got pos=%+v vel=%+v (spd=%.4f) state=%s formPt=%+v w1=%+v w2=%+v w3=%+v w4=%+v",
				w.ID, w.Pos, w.Vel, spd, w.AIState, computeFormationSlot(leader, w, w.Formation, w.SlotOffset),
				wingmen[0].Pos, wingmen[1].Pos, wingmen[2].Pos, wingmen[3].Pos)
		}
	}
	// Verify zero overlap across all 5 units
	all := append([]*Unit{leader}, wingmen...)
	for i := 0; i < len(all); i++ {
		for j := i + 1; j < len(all); j++ {
			minD := UnitHitboxRadius(all[i]) + UnitHitboxRadius(all[j]) - 0.2
			if d := math.Hypot(all[i].Pos.X-all[j].Pos.X, all[i].Pos.Y-all[j].Pos.Y); d < minD {
				t.Fatalf("settled units %s and %s overlap: dist=%.2f minD=%.2f", all[i].ID, all[j].ID, d, minD)
			}
		}
	}
}

func TestStationaryFlagshipEscortsSettleWithoutOrbitingOrKnocking(t *testing.T) {
	world := newTestWorld()
	var seats [MaxSeats]Seat
	seats[0].SeatIndex = 0
	seats[0].Kind = SpacePiratesArena.SeatKindHuman
	seats[0].Occupied = true
	seats[0].SpawnPos = Vec2{X: 1500, Y: 900}
	seats[0].HasSpawnPos = true

	flag := newTestUnit("flagship", 200, 0, Vec2{X: 1500, Y: 900}, Vec2{}, 2.0)
	flag.IsBase = true
	flag.UnitType = "flagship"
	flag.UnitSizePx = 96.0
	flag.WeightClass = 10
	flag.TurnRate = 0.08
	seats[0].FlagshipUnitID = flag.ID
	seats[0].HasFlagship = true
	seats[0].FlagshipAlive = true

	units := map[string]*Unit{flag.ID: flag}
	escorts := make([]*Unit, 0, 6)
	// 5-ship defend_flagship squad + 1 solo escort
	for i := 0; i < 5; i++ {
		u := newTestUnit("esc_"+string(rune('0'+i)), uint32(201+i), 0, Vec2{X: 1360 - float64(i)*12, Y: 880 + float64(i)*12}, Vec2{}, 3.2)
		u.SquadID = 22
		u.IsSquadLeader = i == 0
		u.SlotOffset = i
		u.Formation = "wedge"
		u.Doctrine = "defend_flagship"
		u.TurnRate = 0.14
		units[u.ID] = u
		escorts = append(escorts, u)
	}
	solo := newTestUnit("solo_esc", 210, 0, Vec2{X: 1620, Y: 900}, Vec2{}, 3.0)
	solo.Doctrine = "defend_flagship"
	solo.TurnRate = 0.14
	units[solo.ID] = solo
	escorts = append(escorts, solo)

	room := &ArenaRoom{
		world: world,
		seats: seats,
		units: units,
	}
	ruleset := models.SPARuleset{}
	origFlagPos := flag.Pos

	for tick := uint64(1); tick <= 600; tick++ {
		// Stationary human Flagship aims mouse around continuously
		ang := float64(tick) * 0.06
		room.seats[0].ManualHasAim = true
		room.seats[0].ManualAimX = flag.Pos.X + math.Cos(ang)*500
		room.seats[0].ManualAimY = flag.Pos.Y + math.Sin(ang)*500
		StepAI(room.units, &room.seats, world, nil, ruleset, nil, tick, nil)
		room.resolveSeparationLocked()
	}

	if flag.Pos != origFlagPos || flag.Vel != (Vec2{}) {
		t.Fatalf("stationary human flagship must never be pushed by escorts: orig=%+v got pos=%+v vel=%+v", origFlagPos, flag.Pos, flag.Vel)
	}
	for _, e := range escorts {
		if spd := math.Hypot(e.Vel.X, e.Vel.Y); spd > 0.05 {
			t.Fatalf("escort %s should settle stationary around parked flagship, got pos=%+v vel=%+v (spd=%.4f) state=%s leadPos=%+v leadHead=%.2f soloPos=%+v",
				e.ID, e.Pos, e.Vel, spd, e.AIState, escorts[0].Pos, escorts[0].FormationHeading, solo.Pos)
		}
	}
	all := append([]*Unit{flag}, escorts...)
	for i := 0; i < len(all); i++ {
		for j := i + 1; j < len(all); j++ {
			minD := UnitHitboxRadius(all[i]) + UnitHitboxRadius(all[j]) - 0.2
			if d := math.Hypot(all[i].Pos.X-all[j].Pos.X, all[i].Pos.Y-all[j].Pos.Y); d < minD {
				t.Fatalf("settled flagship/escorts %s and %s overlap: dist=%.2f minD=%.2f", all[i].ID, all[j].ID, d, minD)
			}
		}
	}
}

func TestHumanPilotedUnitNeverNudgedByAvoidance(t *testing.T) {
	world := newTestWorld()
	var bases [MaxSeats]*Unit
	var spawns [MaxSeats]Vec2
	var seats [MaxSeats]Seat
	seats[0].Kind = SpacePiratesArena.SeatKindHuman

	player := newTestUnit("player", 300, 0, Vec2{X: 1000, Y: 900}, Vec2{}, 3.0)
	player.ManualControl = true

	// Nearby enemy inside enemySoftBuffer (18px) must not soft-nudge human helm.
	enemy := newTestUnit("enemy", 301, 1, Vec2{X: 1000 + UnitHitboxRadius(player)*2 + 8, Y: 900}, Vec2{}, 3.0)

	applyLocalUnitAvoidance([]*Unit{player, enemy}, bases, spawns, &seats, world)

	if player.Pos.X != 1000 || player.Pos.Y != 900 || player.Vel != (Vec2{}) {
		t.Fatalf("human-piloted unit must never be nudged by soft avoidance: pos=%+v vel=%+v", player.Pos, player.Vel)
	}
}

func BenchmarkStepAIWithScratch(b *testing.B) {
	world := newTestWorld()
	var seats [MaxSeats]Seat
	for s := 0; s < MaxSeats; s++ {
		seats[s].Occupied = true
		seats[s].Kind = SpacePiratesArena.SeatKindAI
		seats[s].TeamID = uint8(s + 1)
	}

	units := make(map[string]*Unit, 40)
	seq := uint32(1)
	for s := int8(0); s < MaxSeats; s++ {
		anchor := world.SeatAnchor(s, 220)
		base := newTestUnit("base_"+string(rune('0'+s)), seq, s, anchor, Vec2{}, 0)
		base.IsBase = true
		base.UnitType = "corner_base"
		base.HullBase = 1000
		base.Hull.Front, base.Hull.Rear, base.Hull.Port, base.Hull.Starboard = 1000, 1000, 1000, 1000
		base.ProjectileRange = 420
		units[base.ID] = base
		seats[s].BaseUnitID = base.ID
		seq++

		// 2 harvesters per seat (one seeking, one returning with cargo to exercise nav + avoidance)
		for h := 0; h < 2; h++ {
			id := "harv_" + string(rune('0'+s)) + "_" + string(rune('0'+h))
			harv := newTestUnit(id, seq, s, Vec2{X: 1100 + float64(s)*200, Y: 700 + float64(h)*180}, Vec2{X: 1.5, Y: 0.5}, 2.4)
			harv.IsHarvester = true
			harv.UnitType = "mining_barge"
			harv.CanFire = false
			harv.ChassisBase.CanFire = false
			harv.CargoCapacity = 100
			if h == 1 {
				harv.AIState = "RETURN"
				harv.CargoHeld = 100
			}
			units[id] = harv
			seq++
		}

		// 1 combat squad of 4 ships per seat
		for m := 0; m < 4; m++ {
			id := "ship_" + string(rune('0'+s)) + "_" + string(rune('0'+m))
			ship := newTestUnit(id, seq, s, Vec2{X: 1300 + float64(s)*160 + float64(m)*35, Y: 850 + float64(m)*30}, Vec2{X: 2.0, Y: 0}, 3.2)
			ship.SquadID = int32(s*10 + 1)
			ship.IsSquadLeader = m == 0
			ship.SlotOffset = m
			ship.Formation = "wedge"
			ship.ProjectileRange = 360
			ship.OptimalRange = 260
			ship.HullBase = 120
			ship.Hull.Front, ship.Hull.Rear, ship.Hull.Port, ship.Hull.Starboard = 120, 120, 120, 120
			units[id] = ship
			seq++
		}
	}

	ruleset := models.SPARuleset{
		ArenaWidth:      3200,
		ArenaHeight:     1800,
		BaseOffloadRadius: 140,
		Tuning:          models.NormalizeSPATuningConfig(models.SPATuningConfig{}),
	}
	modeRules := models.SPAGameModeRules{SharedAlliedHealing: true}
	scratch := newAITickScratch()

	// Warm up persistent scratch & harvester nav grid buffers.
	for warmup := uint64(1); warmup <= 5; warmup++ {
		stepAIWithMode(units, &seats, world, nil, ruleset, modeRules, nil, warmup, nil, scratch)
	}

	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		stepAIWithMode(units, &seats, world, nil, ruleset, modeRules, nil, uint64(i+10), nil, scratch)
	}
}
