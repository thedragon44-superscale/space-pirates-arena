package spacePiratesArena

import (
	"math"
	"testing"

	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

func newWeaponTestRoom() *ArenaRoom {
	cfg := models.SPAConfigSnapshot{
		Ruleset: models.SPARuleset{
			ArenaWidth:  3200,
			ArenaHeight: 1800,
			Tuning:      models.DefaultSPATuningConfig(),
		},
		Units:     map[string]models.SPAUnitConfig{},
		Resources: map[string]models.SPAResource{},
		GameModes: models.DefaultSPAGameModes(),
	}
	r := NewArenaRoom("weapon-test", "pve", cfg)
	r.phase = SpacePiratesArena.MatchPhaseActive
	r.seats[0].Occupied = true
	r.seats[0].Kind = SpacePiratesArena.SeatKindHuman
	r.seats[1].Occupied = true
	r.seats[1].Kind = SpacePiratesArena.SeatKindAI
	return r
}

func makeTestUnit(seq uint32, id string, seat int8, pos Vec2, shield, hull float64) *Unit {
	return &Unit{
		SeqID:            seq,
		ID:               id,
		UnitType:         "test_ship",
		OwnerID:          formatSeatLabel(seat),
		SeatIndex:        seat,
		WeightClass:      2,
		UnitSizePx:       56,
		Pos:              pos,
		ShieldBase:       shield,
		HullBase:         hull,
		Shields:          NewUniformVitals(shield),
		Hull:             NewUniformVitals(hull),
		CanFire:          true,
		ProjType:         "laser",
		DamagePerShot:    20,
		MaxCooldown:      10,
		ProjectileSpeed:  20,
		ProjectileRange:  600,
		AmmoRemaining:    -1,
		MaxAmmo:          -1,
		BurnAttackerSeat: -1,
		LastAttackerSeat: -1,
		CosmeticResolved: true,
	}
}

func indexUnitsBySeat(r *ArenaRoom) {
	for s := 0; s < MaxSeats; s++ {
		r.unitsBySeatScratch[s] = r.unitsBySeatScratch[s][:0]
	}
	for _, u := range r.units {
		if u != nil && !u.IsDestroyed && u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
			r.unitsBySeatScratch[u.SeatIndex] = append(r.unitsBySeatScratch[u.SeatIndex], u)
		}
	}
}

func TestDeliveryPatternsBurstSpreadAndHitscan(t *testing.T) {
	r := newWeaponTestRoom()

	// 1. Burst salvo: 3 rounds spaced 3 ticks apart
	burst := makeTestUnit(1, "a1", 0, Vec2{X: 400, Y: 400}, 50, 100)
	burst.IsFiring = true
	burst.MaxCooldown = 20
	burst.ExtendedStats.BurstSalvoCooldown = 3.0 / TickRateHz
	burst.CompiledPayload = models.CompiledPayloadSpec{
		DeliveryKind: models.DeliveryBurstSalvo,
		Kind:         models.PayloadKineticShred,
		SalvoCount:   3,
	}
	r.units[burst.ID] = burst

	r.stepWeaponsLocked()
	if len(r.projectiles) != 1 || burst.SalvoRemaining != 2 {
		t.Fatalf("burst shot 1: got projs=%d rem=%d", len(r.projectiles), burst.SalvoRemaining)
	}
	for i := 0; i < 3; i++ {
		r.stepWeaponsLocked()
	}
	if len(r.projectiles) != 1 {
		t.Fatalf("burst gap ticks fired early: got %d", len(r.projectiles))
	}
	r.stepWeaponsLocked()
	if len(r.projectiles) != 2 || burst.SalvoRemaining != 1 {
		t.Fatalf("burst shot 2: got projs=%d rem=%d", len(r.projectiles), burst.SalvoRemaining)
	}
	for i := 0; i < 4; i++ {
		r.stepWeaponsLocked()
	}
	if len(r.projectiles) != 3 || burst.SalvoRemaining != 0 || burst.Cooldown != 20 {
		t.Fatalf("burst shot 3: got projs=%d rem=%d cd=%d", len(r.projectiles), burst.SalvoRemaining, burst.Cooldown)
	}

	// 2. Spread fan: 5 projectiles fanned evenly
	r.projectiles = r.projectiles[:0]
	delete(r.units, burst.ID)
	fan := makeTestUnit(2, "a2", 0, Vec2{X: 400, Y: 400}, 50, 100)
	fan.IsFiring = true
	fan.ExtendedStats.WeaponDispersionBloom = 3.0
	fan.CompiledPayload = models.CompiledPayloadSpec{
		DeliveryKind: models.DeliverySpreadFan,
		SalvoCount:   5,
	}
	r.units[fan.ID] = fan
	r.stepWeaponsLocked()
	if len(r.projectiles) != 5 {
		t.Fatalf("spread_fan expected 5 projectiles, got %d", len(r.projectiles))
	}

	// 3. Hitscan lance piercing 2 aligned targets with decay + FX event
	r.projectiles = r.projectiles[:0]
	r.fxEvents = r.fxEvents[:0]
	delete(r.units, fan.ID)
	lance := makeTestUnit(3, "a3", 0, Vec2{X: 400, Y: 500}, 50, 100)
	lance.Angle = 0
	lance.IsFiring = true
	lance.DamagePerShot = 50
	lance.ProjectileRange = 600
	lance.CompiledPayload = models.CompiledPayloadSpec{
		DeliveryKind:        models.DeliveryHitscanLance,
		Kind:                models.PayloadOverpenPierce,
		PierceCount:         1,
		PierceDamageDecay:   0.30,
		ArmorHardnessBypass: 1.0,
	}
	t1 := makeTestUnit(10, "a10", 1, Vec2{X: 550, Y: 500}, 0, 100)
	t1.ExtendedStats.ArmorHardnessRating = 20
	t2 := makeTestUnit(11, "a11", 1, Vec2{X: 700, Y: 500}, 0, 100)
	t2.ExtendedStats.ArmorHardnessRating = 20
	r.units[lance.ID] = lance
	r.units[t1.ID] = t1
	r.units[t2.ID] = t2
	indexUnitsBySeat(r)

	r.stepWeaponsLocked()
	if math.Abs((100-t1.Hull.Rear)-50) > 1e-6 {
		t.Fatalf("hitscan target 1 expected 50 dmg (hardness bypassed), got %.2f", 100-t1.Hull.Rear)
	}
	if math.Abs((100-t2.Hull.Rear)-35) > 1e-6 {
		t.Fatalf("hitscan target 2 expected 35 dmg (30%% decay), got %.2f", 100-t2.Hull.Rear)
	}
	if len(r.fxEvents) != 1 || r.fxEvents[0].FxKind != SpacePiratesArena.CombatFxKindRailgunPierce {
		t.Fatalf("expected 1 RailgunPierce FX event, got %+v", r.fxEvents)
	}
}

func TestBaseSixPayloadsMechanics(t *testing.T) {
	// 1. KineticShred reduces ArmorMitigation (capped 0.50)
	r := newWeaponTestRoom()
	target := makeTestUnit(20, "a20", 1, Vec2{X: 500, Y: 500}, 0, 200)
	target.ExtendedStats.ArmorMitigation = 0.50
	r.units[target.ID] = target
	indexUnitsBySeat(r)
	r.projectiles = append(r.projectiles, &Projectile{
		SeatIndex: 0, ProjType: "rotary", Pos: Vec2{X: 485, Y: 500}, PrevPos: Vec2{X: 485, Y: 500},
		Vel: Vec2{X: 25, Y: 0}, Life: 10, Damage: 40,
		Payload: models.CompiledPayloadSpec{
			Kind:          models.PayloadKineticShred,
			ArmorShredPct: 0.25,
			ArmorShredSec: 2.0,
		},
	})
	r.stepProjectilesLocked()
	// ArmorMit 0.50 - 0.25 = 0.25 -> 40 * 0.75 = 30 damage
	if math.Abs((200-target.Hull.Rear)-30) > 1e-6 {
		t.Fatalf("KineticShred expected 30 dmg, got %.2f", 200-target.Hull.Rear)
	}
	if target.ArmorShredTicks != 120 {
		t.Fatalf("expected 120 shred ticks, got %d", target.ArmorShredTicks)
	}

	// 2. ThermalBurn applies hull DoT
	r = newWeaponTestRoom()
	target = makeTestUnit(21, "a21", 1, Vec2{X: 500, Y: 500}, 100, 200)
	r.units[target.ID] = target
	indexUnitsBySeat(r)
	r.projectiles = append(r.projectiles, &Projectile{
		SeatIndex: 0, ProjType: "laser", Pos: Vec2{X: 485, Y: 500}, PrevPos: Vec2{X: 485, Y: 500},
		Vel: Vec2{X: 25, Y: 0}, Life: 10, Damage: 10,
		Payload: models.CompiledPayloadSpec{
			Kind:           models.PayloadThermalBurn,
			DotDps:         60,
			DotDurationSec: 1.0,
		},
	})
	r.stepProjectilesLocked()
	if target.BurnDotTicks != 60 || target.BurnDotDps != 60 {
		t.Fatalf("ThermalBurn not applied: ticks=%d dps=%.1f", target.BurnDotTicks, target.BurnDotDps)
	}
	r.stepUnitStatusDebuffsLocked()
	if target.Hull.Front >= 200 && target.Hull.Rear >= 200 {
		t.Fatalf("ThermalBurn DoT did not tick hull")
	}

	// 3. EmpDrain multiplies shield drain + stalls weapons/regen + emits ShieldBreak
	r = newWeaponTestRoom()
	target = makeTestUnit(22, "a22", 1, Vec2{X: 500, Y: 500}, 40, 200)
	target.ShieldRegenRate = 30
	target.IsFiring = true
	r.units[target.ID] = target
	indexUnitsBySeat(r)
	r.projectiles = append(r.projectiles, &Projectile{
		SeatIndex: 0, ProjType: "ion", Pos: Vec2{X: 485, Y: 500}, PrevPos: Vec2{X: 485, Y: 500},
		Vel: Vec2{X: 25, Y: 0}, Life: 10, Damage: 25,
		Payload: models.CompiledPayloadSpec{
			Kind:            models.PayloadEmpDrain,
			ShieldDrainMult: 2.0, // 50 shield dmg breaks 40 shield, only 5 base overflows to hull
			EmpDisableSec:   1.5,
		},
	})
	r.stepProjectilesLocked()
	if target.Shields.Rear != 0 {
		t.Fatalf("EmpDrain expected rear shield broken, got %.2f", target.Shields.Rear)
	}
	if math.Abs((200-target.Hull.Rear)-5) > 1e-6 {
		t.Fatalf("EmpDrain expected 5 hull overflow, got %.2f", 200-target.Hull.Rear)
	}
	if target.EmpDisableTicks != 90 {
		t.Fatalf("expected 90 EMP disable ticks, got %d", target.EmpDisableTicks)
	}
	stepUnitShieldRegen(target, 9999)
	if target.Shields.Rear != 0 {
		t.Fatalf("EMP should stall shield regen")
	}
	r.stepWeaponsLocked()
	if len(r.projectiles) != 0 {
		t.Fatalf("EMP should stall weapons")
	}

	// 4. OverpenPierce pierces multiple targets with decay and fixed [4]uint32 tracking
	r = newWeaponTestRoom()
	t1 := makeTestUnit(30, "a30", 1, Vec2{X: 500, Y: 500}, 0, 200)
	t2 := makeTestUnit(31, "a31", 1, Vec2{X: 580, Y: 500}, 0, 200)
	r.units[t1.ID] = t1
	r.units[t2.ID] = t2
	indexUnitsBySeat(r)
	r.projectiles = append(r.projectiles, &Projectile{
		SeatIndex: 0, ProjType: "railgun", Pos: Vec2{X: 460, Y: 500}, PrevPos: Vec2{X: 460, Y: 500},
		Vel: Vec2{X: 40, Y: 0}, Life: 10, Damage: 50, RemainingPierces: 1,
		Payload: models.CompiledPayloadSpec{
			Kind:              models.PayloadOverpenPierce,
			PierceCount:       1,
			PierceDamageDecay: 0.20,
		},
	})
	r.stepProjectilesLocked()
	r.stepProjectilesLocked()
	r.stepProjectilesLocked()
	if math.Abs((200-t1.Hull.Rear)-50) > 1e-6 {
		t.Fatalf("Overpen target 1 expected 50 dmg, got %.2f", 200-t1.Hull.Rear)
	}
	if math.Abs((200-t2.Hull.Rear)-40) > 1e-6 {
		t.Fatalf("Overpen target 2 expected 40 dmg, got %.2f", 200-t2.Hull.Rear)
	}

	// 5. ConcussionSplash triggers proximity fuse + radial AoE + knockback
	r = newWeaponTestRoom()
	t1 = makeTestUnit(40, "a40", 1, Vec2{X: 500, Y: 500}, 0, 200)
	t2 = makeTestUnit(41, "a41", 1, Vec2{X: 500, Y: 590}, 0, 200)
	r.units[t1.ID] = t1
	r.units[t2.ID] = t2
	indexUnitsBySeat(r)
	r.projectiles = append(r.projectiles, &Projectile{
		SeatIndex: 0, ProjType: "torpedo", Pos: Vec2{X: 430, Y: 500}, PrevPos: Vec2{X: 430, Y: 500},
		Vel: Vec2{X: 15, Y: 0}, Life: 20, Damage: 80,
		Payload: models.CompiledPayloadSpec{
			Kind:              models.PayloadConcussionSplash,
			SplashRadius:      140,
			SplashFalloff:     0.5,
			ProxTriggerRadius: 35,
		},
	})
	r.stepProjectilesLocked()
	if len(r.projectiles) != 0 {
		t.Fatalf("Torpedo proximity fuse should have detonated")
	}
	if t1.Hull.Rear >= 200 || t2.Hull.Port >= 200 {
		t.Fatalf("Torpedo splash should damage both nearby targets (t1=%.1f, t2=%.1f)", t1.Hull.Rear, t2.Hull.Port)
	}
	if t1.Vel.X <= 0 || t2.Vel.Y <= 0 {
		t.Fatalf("Torpedo splash should apply outward knockback impulse")
	}

	// 6. FxEvents priority cap (32) drops KineticHit when higher-priority FX arrives
	r.fxEvents = r.fxEvents[:0]
	for i := 0; i < MaxBroadcastFxEvents; i++ {
		r.pushCombatFxLocked(SpacePiratesArena.CombatFxKindKineticHit, 0, 0, Vec2{}, Vec2{})
	}
	r.pushCombatFxLocked(SpacePiratesArena.CombatFxKindTorpedoDetonate, 0, 0, Vec2{X: 123, Y: 456}, Vec2{X: 90, Y: 0})
	if len(r.fxEvents) != MaxBroadcastFxEvents || r.fxEvents[0].FxKind != SpacePiratesArena.CombatFxKindTorpedoDetonate {
		t.Fatalf("priority drop failed: len=%d first=%v", len(r.fxEvents), r.fxEvents[0].FxKind)
	}
}

func TestUnifiedTacticalFieldsAndRaycastBeam(t *testing.T) {
	r := newWeaponTestRoom()

	// 1. Graviton pull + core DoT
	enemy := makeTestUnit(50, "a50", 1, Vec2{X: 560, Y: 500}, 0, 200)
	ally := makeTestUnit(51, "a51", 0, Vec2{X: 800, Y: 500}, 0, 200)
	ally.Hull.Front = 120
	ally.ExtendedStats.AblativePlatingDurability = 50
	ally.AblativeRemaining = 10
	r.units[enemy.ID] = enemy
	r.units[ally.ID] = ally
	indexUnitsBySeat(r)

	r.world.SpawnField(SpacePiratesArena.FieldKindGraviton, "seat-north", "a1", 0, Vec2{X: 500, Y: 500}, 120, 180, 1.2, 0.5, 0)
	r.world.SpawnField(SpacePiratesArena.FieldKindNaniteCloud, "seat-north", "a1", 0, Vec2{X: 800, Y: 500}, 100, 180, 60.0, 0, 0)
	r.world.SpawnField(SpacePiratesArena.FieldKindProximityMine, "seat-north", "a1", 0, Vec2{X: 560, Y: 500}, 50, 300, 60.0, 0, 60)

	r.stepTacticalFieldsLocked()
	if enemy.Vel.X >= 0 {
		t.Fatalf("Graviton field should pull enemy inward (vel.x=%.3f)", enemy.Vel.X)
	}
	if ally.Hull.Front <= 120 || ally.AblativeRemaining <= 10 {
		t.Fatalf("NaniteCloud should heal allied hull and ablative (hull=%.2f abl=%.2f)", ally.Hull.Front, ally.AblativeRemaining)
	}
	// ProximityMine should NOT detonate while arming (ArmedAfterTicks == 60)
	if len(r.world.Fields) != 3 || r.world.Fields[2].RemainingTicks == 0 {
		t.Fatalf("ProximityMine detonated before 1s arming delay")
	}
	// Arm the mine and step again -> should detonate
	r.world.Fields[2].ArmedAfterTicks = 0
	r.world.Fields[2].Flags |= 1
	r.stepTacticalFieldsLocked()
	if r.world.Fields[2].RemainingTicks != 0 {
		t.Fatalf("Armed ProximityMine should detonate on hostile entry")
	}

	// 2. Raycast beam ticks damage every 6 sim ticks and ramps up to BeamRampMaxMult
	r = newWeaponTestRoom()
	beamer := makeTestUnit(60, "a60", 0, Vec2{X: 400, Y: 500}, 50, 100)
	beamer.Angle = 0
	beamer.IsFiring = true
	beamer.DamagePerShot = 20
	beamer.ProjectileRange = 400
	beamer.ExtendedStats.BeamRaycastDuration = 0.2 // 12 ticks
	beamer.CompiledPayload = models.CompiledPayloadSpec{
		DeliveryKind:    models.DeliveryRaycastBeam,
		Kind:            models.PayloadRampThermalBeam,
		BeamRampMaxMult: 2.0,
	}
	tgt := makeTestUnit(61, "a61", 1, Vec2{X: 560, Y: 500}, 0, 200)
	r.units[beamer.ID] = beamer
	r.units[tgt.ID] = tgt
	indexUnitsBySeat(r)

	r.stepWeaponsLocked() // tick 1 -> fires beam damage + populates activeBeams
	if len(r.activeBeams) != 1 {
		t.Fatalf("expected 1 active beam, got %d", len(r.activeBeams))
	}
	dmgAfter1 := 200 - tgt.Hull.Rear
	if dmgAfter1 <= 0 {
		t.Fatalf("beam tick 1 should deal damage")
	}
	for i := 0; i < 6; i++ {
		r.stepWeaponsLocked() // ticks 2..7 (tick 7 is 2nd damage tick at higher ramp)
	}
	dmgAfter2 := (200 - tgt.Hull.Rear) - dmgAfter1
	if dmgAfter2 <= dmgAfter1 {
		t.Fatalf("beam ramp should increase tick 2 damage (tick1=%.2f tick2=%.2f)", dmgAfter1, dmgAfter2)
	}

	// 3. FlatBuffers delta round-trip encodes fields, beams, fx_events via compact binary structs
	r.world.SpawnCryoCloud("seat-north", 0, Vec2{X: 600, Y: 600}, 95, 180, 0.4, 30)
	raw := r.encodeDeltaLocked(nil, nil)
	st := SpacePiratesArena.GetRootAsSPAServerState(raw, 0)
	if st.FieldsLength() != 1 || st.BeamsLength() != 1 {
		t.Fatalf("expected 1 field and 1 beam in binary delta, got fields=%d beams=%d", st.FieldsLength(), st.BeamsLength())
	}
}

func BenchmarkStepProjectilesLocked(b *testing.B) {
	r := newWeaponTestRoom()
	for i := 0; i < 32; i++ {
		u := makeTestUnit(uint32(100+i), "b"+string(rune('a'+i%26)), 1, Vec2{X: 2400 + float64(i%8)*60, Y: 400 + float64(i/8)*80}, 200, 200)
		r.units[u.ID] = u
	}
	indexUnitsBySeat(r)

	baseProjs := make([]Projectile, 64)
	ptrs := make([]*Projectile, 64)
	for i := range baseProjs {
		baseProjs[i] = Projectile{
			SeatIndex: 0,
			ProjType:  "rotary",
			Pos:       Vec2{X: 200, Y: 200 + float64(i*15)},
			PrevPos:   Vec2{X: 200, Y: 200 + float64(i*15)},
			Vel:       Vec2{X: 12, Y: 0},
			Life:      1000,
			Damage:    15,
			Payload: models.CompiledPayloadSpec{
				Kind:          models.PayloadKineticShred,
				ArmorShredPct: 0.20,
				ArmorShredSec: 2.0,
			},
		}
		ptrs[i] = &baseProjs[i]
	}

	r.projectiles = make([]*Projectile, 64)
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		for j := range baseProjs {
			baseProjs[j].Pos.X = 200
			baseProjs[j].PrevPos.X = 200
			baseProjs[j].Life = 1000
			r.projectiles[j] = ptrs[j]
		}
		r.projectiles = r.projectiles[:64]
		r.fxEvents = r.fxEvents[:0]
		r.stepProjectilesLocked()
	}
}
