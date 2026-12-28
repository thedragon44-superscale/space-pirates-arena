package practice

import (
	"math"
	"testing"

	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

func TestValidateWaveSpecAndResolveWavePreset(t *testing.T) {
	// Custom wave count clamping (1..20)
	if got := ValidateWaveSpec(WaveSpec{Count: 0}).Count; got != 1 {
		t.Fatalf("expected count 0 clamped to 1, got %d", got)
	}
	if got := ValidateWaveSpec(WaveSpec{Count: 99}).Count; got != MaxWaveUnits {
		t.Fatalf("expected count 99 clamped to %d, got %d", MaxWaveUnits, got)
	}
	if got := ValidateWaveSpec(WaveSpec{Count: 7}).Count; got != 7 {
		t.Fatalf("expected count 7 preserved, got %d", got)
	}

	// Preset resolution against commanders (>20 units clamped) and AI presets
	commanders := []models.SPAAICommander{
		{
			CommanderID: 12,
			Name:        "Iron Corsair",
			Callsign:    "VEX",
			IsEnabled:   true,
			Squads: []models.SPASquadComp{
				{Units: make([]string, 25)}, // will map to "viper"
			},
		},
	}
	for i := range commanders[0].Squads[0].Units {
		commanders[0].Squads[0].Units[i] = "viper"
	}
	presets := []models.SPAAIPreset{
		{
			PresetKey:       "swarm_alpha",
			DisplayName:     "Swarm Alpha",
			IsEnabled:       true,
			IndividualUnits: []string{"viper", "aegis", "viper"},
		},
	}

	resolveFn := func(cls string) string { return cls }

	cmdPreset, ok := ResolveWavePreset("commander:12", commanders, presets, resolveFn)
	if !ok || cmdPreset.CommanderID != 12 || len(cmdPreset.UnitClasses) != MaxWaveUnits {
		t.Fatalf("expected commander:12 clamped to %d units, got ok=%v preset=%+v", MaxWaveUnits, ok, cmdPreset)
	}

	aiPreset, ok := ResolveWavePreset("preset:swarm_alpha", commanders, presets, resolveFn)
	if !ok || aiPreset.CommanderID != 0 || len(aiPreset.UnitClasses) != 3 {
		t.Fatalf("expected preset:swarm_alpha with 3 units, got ok=%v preset=%+v", ok, aiPreset)
	}
	if len(aiPreset.Units) != 2 || aiPreset.Units[0].Count != 2 {
		t.Fatalf("expected summarized unit specs, got %+v", aiPreset.Units)
	}

	if _, ok := ResolveWavePreset("missing_preset", commanders, presets, resolveFn); ok {
		t.Fatalf("expected missing preset lookup to return false")
	}
}

func TestWaveLoopTimingAndSpawnPatterns(t *testing.T) {
	ctrl := NewController()
	ctrl.ResetForInit(RoomConfig{
		DeployScope: SpacePiratesArena.PracticeDeployScopeSOLO,
	}, 3200, 1800, 0, false)

	// Prepare a 4-unit SURROUND wave
	reqs := ctrl.PrepareWave(
		WaveSpec{
			UnitTemplateID: "viper_interceptor",
			Count:          4,
			SpawnPattern:   SpacePiratesArena.PracticeSpawnPatternSURROUND,
			AIState:        SpacePiratesArena.PracticeEnemyAIStateAGGRESSIVE,
		},
		nil,
		0,
		"viper_interceptor",
		Point{X: 1600, Y: 900},
		3200,
		1800,
	)
	if len(reqs) != 4 {
		t.Fatalf("expected 4 spawn requests, got %d", len(reqs))
	}
	if !reqs[0].IsLeader || reqs[1].IsLeader {
		t.Fatalf("expected only slot 0 to be marked IsLeader")
	}

	ctrl.ApplyToggle(SpacePiratesArena.PracticeActionTOGGLE_WAVE_LOOP, true)

	// While enemies remain alive, loop never fires and countdown stays 0
	if spawned := ctrl.TickWaves(1.0, 4); len(spawned) != 0 {
		t.Fatalf("expected no spawns while hostiles alive, got %d", len(spawned))
	}
	if ctrl.WaveLoopCountdownMs() != 0 {
		t.Fatalf("expected 0 countdown while hostiles alive, got %d", ctrl.WaveLoopCountdownMs())
	}

	// Hostiles cleared: 1s -> 2000ms remaining, 2s -> 1000ms remaining, 3s -> respawn 4
	if spawned := ctrl.TickWaves(1.0, 0); len(spawned) != 0 {
		t.Fatalf("expected no spawn at 1.0s")
	}
	if ms := ctrl.WaveLoopCountdownMs(); ms != 2000 {
		t.Fatalf("expected 2000ms remaining after 1s, got %d", ms)
	}
	if spawned := ctrl.TickWaves(1.0, 0); len(spawned) != 0 {
		t.Fatalf("expected no spawn at 2.0s")
	}
	if ms := ctrl.WaveLoopCountdownMs(); ms != 1000 {
		t.Fatalf("expected 1000ms remaining after 2s, got %d", ms)
	}
	spawned := ctrl.TickWaves(1.0, 0)
	if len(spawned) != 4 {
		t.Fatalf("expected 4 wave-loop spawns at 3.0s, got %d", len(spawned))
	}
	if ctrl.WaveLoopCountdownMs() != 0 {
		t.Fatalf("expected countdown reset to 0 after respawn, got %d", ctrl.WaveLoopCountdownMs())
	}

	// Verify 60Hz tick stepping triggers within 180 ticks
	var respawns []SpawnRequest
	for i := 0; i < int(WaveLoopTicks); i++ {
		respawns = ctrl.TickWaves(1.0/float64(TickRateHz), 0)
		if len(respawns) > 0 {
			break
		}
	}
	if len(respawns) != 4 {
		t.Fatalf("expected 4 respawns across %d 60Hz ticks, got %d", WaveLoopTicks, len(respawns))
	}
}

func TestTelemetryRollingWindowDPSAccuracyAndTTK(t *testing.T) {
	tel := NewTelemetry()
	tel.Reset(0)

	// t=1000ms: deal 500 dmg (100 DPS over 5s), take 250 dmg (50 DPS), fire 4 shots / hit 3 (75%)
	tel.RecordDamageDealt(1000, 500)
	tel.RecordDamageTaken(1000, 250)
	for i := 0; i < 4; i++ {
		tel.RecordShotFired(1000)
	}
	for i := 0; i < 3; i++ {
		tel.RecordShotHit(1000)
	}
	tel.RecordTargetEngaged(77, 1000)
	tel.RecordTargetEngaged(77, 1200) // must not overwrite first-hit timestamp
	tel.RecordTargetKilled(77, 1450)

	snap := tel.Snapshot(1500)
	if math.Abs(float64(snap.DpsDealt)-100.0) > 0.01 {
		t.Fatalf("expected DpsDealt=100, got %v", snap.DpsDealt)
	}
	if math.Abs(float64(snap.DpsTaken)-50.0) > 0.01 {
		t.Fatalf("expected DpsTaken=50, got %v", snap.DpsTaken)
	}
	if math.Abs(float64(snap.HitAccuracyPct)-75.0) > 0.01 {
		t.Fatalf("expected HitAccuracyPct=75, got %v", snap.HitAccuracyPct)
	}
	if snap.LastTtkMs != 450 {
		t.Fatalf("expected LastTtkMs=450, got %d", snap.LastTtkMs)
	}

	// Instant kill on same millisecond floors at 1ms
	tel.RecordTargetEngaged(88, 2000)
	tel.RecordTargetKilled(88, 2000)
	if got := tel.Snapshot(2000).LastTtkMs; got != 1 {
		t.Fatalf("expected instant kill LastTtkMs=1, got %d", got)
	}

	// Advance past 5s window (t=6000ms -> bucket 100 expired): DPS & accuracy decay to 0, LastTtkMs persists
	expired := tel.Snapshot(6000)
	if expired.DpsDealt != 0 || expired.DpsTaken != 0 || expired.HitAccuracyPct != 0 {
		t.Fatalf("expected 5s window to expire cleanly, got %+v", expired)
	}
	if expired.LastTtkMs != 1 {
		t.Fatalf("expected LastTtkMs to persist after window expiry, got %d", expired.LastTtkMs)
	}
}

func TestControllerStateTransitionsAndDoctrines(t *testing.T) {
	ctrl := NewController()
	ctrl.ResetForInit(RoomConfig{
		DeployScope:           SpacePiratesArena.PracticeDeployScopeSQUAD,
		EnforceChainOfCommand: false,
	}, 3200, 1800, 100, false)

	// Squad slots & controlled entity transitions
	ctrl.SetSquadSlot(0, 101)
	ctrl.SetSquadSlot(1, 102)
	ctrl.SetControlledEntity(102)
	if !ctrl.IsUnitCoveredBySurvival(PlayerSeat, 102, true) {
		t.Fatalf("expected controlled entity covered under PLAYER_ONLY")
	}
	if ctrl.IsUnitCoveredBySurvival(PlayerSeat, 101, false) {
		t.Fatalf("expected non-controlled wingman uncovered under PLAYER_ONLY")
	}
	ctrl.SetSurvivalScope(SpacePiratesArena.PracticeSurvivalScopeALL_FRIENDLY)
	if !ctrl.IsUnitCoveredBySurvival(PlayerSeat, 101, false) {
		t.Fatalf("expected wingman covered under ALL_FRIENDLY")
	}

	// Doctrine resolution & Squad Lead override
	order, applied := ctrl.SetDoctrine("assault_base")
	if !applied || order.Doctrine != "base" || order.TargetRef != "enemy" || order.MacroObjective != "attack_enemy_base" {
		t.Fatalf("unexpected doctrine resolution: applied=%v order=%+v", applied, order)
	}
	if ctrl.ActiveSquadDoctrine != "assault_base" {
		t.Fatalf("expected ActiveSquadDoctrine='assault_base', got %q", ctrl.ActiveSquadDoctrine)
	}

	// Enforce chain-of-command blocks doctrine override in SQUAD scope
	ctrl.EnforceChainOfCommand = true
	if _, ok := ctrl.SetDoctrine("hunt_cargo"); ok {
		t.Fatalf("expected doctrine override blocked when EnforceChainOfCommand=true")
	}

	// FULL_FLEET cap override & direct control release
	ctrl.SetScope(SpacePiratesArena.PracticeDeployScopeFULL_FLEET)
	if got := ctrl.EffectiveMaxUnits(15); got != 15 {
		t.Fatalf("expected default cap 15, got %d", got)
	}
	ctrl.ApplyToggle(SpacePiratesArena.PracticeActionTOGGLE_DEPLOY_CAP, true)
	if got := ctrl.EffectiveMaxUnits(15); got != UncappedMaxUnits {
		t.Fatalf("expected uncapped limit %d, got %d", UncappedMaxUnits, got)
	}

	ctrl.ReleaseDirectControl()
	if ctrl.ControlledEntityID != 0 {
		t.Fatalf("expected ControlledEntityID=0 after ReleaseDirectControl")
	}

	// Queue & pop respawns
	ctrl.QueueRespawn(PendingRespawn{RespawnAtTick: 120, UnitClass: "viper"})
	ctrl.QueueRespawn(PendingRespawn{RespawnAtTick: 240, UnitClass: "aegis"})
	if due := ctrl.PopDueRespawns(119); len(due) != 0 {
		t.Fatalf("expected 0 due respawns at tick 119, got %d", len(due))
	}
	if due := ctrl.PopDueRespawns(120); len(due) != 1 || due[0].UnitClass != "viper" {
		t.Fatalf("expected viper due at tick 120, got %+v", due)
	}
	if len(ctrl.PendingRespawns) != 1 {
		t.Fatalf("expected 1 remaining respawn, got %d", len(ctrl.PendingRespawns))
	}

	// ResetState clears all flags & queues
	ctrl.ResetState()
	if ctrl.Initialized || ctrl.DeployCapUncapped || len(ctrl.PendingRespawns) != 0 || ctrl.ActiveSquadDoctrine != "nearest_threat" {
		t.Fatalf("expected clean state after ResetState, got %+v", ctrl)
	}
}
