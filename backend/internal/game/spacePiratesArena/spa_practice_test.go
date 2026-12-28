package spacePiratesArena

import (
	"testing"

	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"

	flatbuffers "github.com/google/flatbuffers/go"
)

func makePracticeTestConfig() models.SPAConfigSnapshot {
	cfg := models.SPAConfigSnapshot{
		Ruleset: models.SPARuleset{
			ArenaWidth:            3200,
			ArenaHeight:           1800,
			TargetClusterCount:    0,
			StartingResource:      2000,
			MaxResourceMeter:      5000,
			MaxActiveUnitsPerSeat: 15,
			DeployCooldownTicks:   0,
			SquadCostMultiplier:   1.0,
		},
		Units: map[string]models.SPAUnitConfig{
			"viper_interceptor": {
				UnitClass:       "viper_interceptor",
				DisplayName:     "Viper Interceptor",
				IsEnabled:       true,
				WeightClass:     1,
				UnitSizePx:      46,
				ShieldBase:      100,
				HullBase:        100,
				Speed:           4.0,
				TurnRate:        0.12,
				DamagePerShot:   25,
				MaxCooldown:     10,
				ProjectileSpeed: 14,
				ProjectileRange: 600,
				OptimalRange:    350,
				ProjType:        "laser",
				CanFire:         true,
				MaxAmmo:         5,
				ResourceCost:    100,
			},
			"flagship": {
				UnitClass:     "flagship",
				DisplayName:   "Flagship",
				IsEnabled:     true,
				IsBase:        true,
				UnifiedVitals: true,
				IsCommandShip: true,
				WeightClass:   10,
				UnitSizePx:    90,
				ShieldBase:    500,
				HullBase:      800,
				Speed:         2.2,
				TurnRate:      0.06,
				DamagePerShot: 40,
				MaxCooldown:   20,
				ProjectileSpeed: 12,
				ProjectileRange: 700,
				OptimalRange:    450,
				ProjType:        "laser",
				CanFire:         true,
			},
		},
		Resources: map[string]models.SPAResource{},
	}
	return cfg
}

func TestPracticeSoloSurvivalAndRespawn(t *testing.T) {
	room := NewArenaRoom("practice-test-1", ModePractice, makePracticeTestConfig())
	room.mu.Lock()
	defer room.mu.Unlock()

	room.InitPracticeLocked(42, "PilotTest", PracticeRoomConfig{
		DeployScope:        SpacePiratesArena.PracticeDeployScopeSOLO,
		SoloUnitTemplateID: "viper_interceptor",
	}, nil, 0, false)

	if room.phase != SpacePiratesArena.MatchPhaseActive {
		t.Fatalf("expected MatchPhaseActive, got %v", room.phase)
	}
	if room.practice == nil || room.practice.ControlledEntityID == 0 {
		t.Fatalf("expected controlled solo entity to spawn")
	}

	var playerUnit *Unit
	for _, u := range room.units {
		if u.SeatIndex == practicePlayerSeat && u.ManualControl {
			playerUnit = u
			break
		}
	}
	if playerUnit == nil {
		t.Fatalf("expected solo unit with ManualControl == true")
	}

	// 1. INVINCIBLE_FLOOR clamps at 1 HP while still reporting dps_taken
	room.HandlePracticeCommandLocked(42, "PilotTest", PracticeCommand{
		Action:       SpacePiratesArena.PracticeActionSET_SURVIVAL_MODE,
		SurvivalMode: SpacePiratesArena.PracticeSurvivalModeINVINCIBLE_FLOOR,
	}, nil, 0)

	ApplyDamage(playerUnit, Vec2{X: playerUnit.Pos.X + 50, Y: playerUnit.Pos.Y}, 9999, room.tick)
	room.PracticeRecordDamageLocked(practiceEnemySeat, practicePlayerSeat, playerUnit, 9999, true)
	room.PracticeApplySurvivalClampLocked(playerUnit)

	if playerUnit.IsDestroyed {
		t.Fatalf("INVINCIBLE_FLOOR should keep player alive")
	}
	if playerUnit.Hull.Front < 1.0 || playerUnit.Hull.Rear < 1.0 {
		t.Fatalf("expected hull clamped >= 1.0 HP, got %+v", playerUnit.Hull)
	}
	tel := room.BuildPracticeTelemetryLocked()
	if tel == nil || tel.DPSTaken <= 0 {
		t.Fatalf("expected positive dps_taken under INVINCIBLE_FLOOR, got %+v", tel)
	}

	// 2. AUTO_RESPAWN respawns destroyed unit after 2000ms (120 ticks) with ManualControl restored
	room.HandlePracticeCommandLocked(42, "PilotTest", PracticeCommand{
		Action:       SpacePiratesArena.PracticeActionSET_SURVIVAL_MODE,
		SurvivalMode: SpacePiratesArena.PracticeSurvivalModeAUTO_RESPAWN,
	}, nil, 0)
	playerUnit.IsDestroyed = true
	room.cleanupDestroyedLocked()
	if len(room.practice.PendingRespawns) != 1 {
		t.Fatalf("expected 1 pending respawn, got %d", len(room.practice.PendingRespawns))
	}

	for i := 0; i < int(practiceAutoRespawnTicks)+2; i++ {
		room.tick++
		room.StepPracticeLocked()
	}

	var respawned *Unit
	for _, u := range room.units {
		if u.SeatIndex == practicePlayerSeat && !u.IsDestroyed {
			respawned = u
			break
		}
	}
	if respawned == nil || !respawned.ManualControl {
		t.Fatalf("expected player ship to respawn with ManualControl restored")
	}
	if respawned.Hull.Front != respawned.HullBase {
		t.Fatalf("expected full hull after respawn, got %v/%v", respawned.Hull.Front, respawned.HullBase)
	}
}

func TestPracticeSquadHotSwapDoctrineAndSurvivalScope(t *testing.T) {
	room := NewArenaRoom("practice-test-2", ModePractice, makePracticeTestConfig())
	room.mu.Lock()
	defer room.mu.Unlock()

	slots := make([]PracticeSlotSpec, 5)
	for i := 0; i < 5; i++ {
		slots[i] = PracticeSlotSpec{UnitTemplateID: "viper_interceptor", SlotIndex: uint8(i)}
	}
	room.InitPracticeLocked(7, "Lead", PracticeRoomConfig{
		DeployScope:           SpacePiratesArena.PracticeDeployScopeSQUAD,
		SquadSlots:            slots,
		InitialControlSlotIdx: 2, // Slot 3
		EnforceChainOfCommand: false,
	}, nil, 0, false)

	if room.practice.SquadSlotCount != 5 {
		t.Fatalf("expected 5 squad slots, got %d", room.practice.SquadSlotCount)
	}
	slot3ID := room.practice.SquadSlotEntityIDs[2]
	if room.practice.ControlledEntityID != slot3ID || slot3ID == 0 {
		t.Fatalf("expected slot 3 (%d) initially controlled, got %d", slot3ID, room.practice.ControlledEntityID)
	}

	// Squad Lead Override doctrine change applies across squad
	room.HandlePracticeCommandLocked(7, "Lead", PracticeCommand{
		Action:   SpacePiratesArena.PracticeActionSET_SQUAD_DOCTRINE,
		Doctrine: "assault_base",
	}, nil, 0)
	for _, u := range room.units {
		if u.SeatIndex == practicePlayerSeat && u.Doctrine != "base" {
			t.Fatalf("expected doctrine 'base' on squad member, got %q", u.Doctrine)
		}
	}

	// Hot-swap to slot 1 -> slot 3 clears ManualControl immediately
	slot1ID := room.practice.SquadSlotEntityIDs[0]
	room.HandlePracticeCommandLocked(7, "Lead", PracticeCommand{
		Action:       SpacePiratesArena.PracticeActionSWAP_CONTROLLED_ENTITY,
		TargetEntity: slot1ID,
	}, nil, 0)
	if room.practice.ControlledEntityID != slot1ID {
		t.Fatalf("expected slot 1 (%d) controlled, got %d", slot1ID, room.practice.ControlledEntityID)
	}
	for _, u := range room.units {
		if u.SeqID == slot3ID && u.ManualControl {
			t.Fatalf("expected previous controlled entity %d to clear ManualControl", slot3ID)
		}
		if u.SeqID == slot1ID && !u.ManualControl {
			t.Fatalf("expected new controlled entity %d to have ManualControl", slot1ID)
		}
	}

	// PLAYER_ONLY survival scope allows AI wingman to die without auto-respawn
	room.HandlePracticeCommandLocked(7, "Lead", PracticeCommand{
		Action:        SpacePiratesArena.PracticeActionSET_SURVIVAL_SCOPE,
		SurvivalScope: SpacePiratesArena.PracticeSurvivalScopePLAYER_ONLY,
	}, nil, 0)
	var wingman *Unit
	for _, u := range room.units {
		if u.SeqID == slot3ID {
			wingman = u
			break
		}
	}
	wingman.IsDestroyed = true
	room.cleanupDestroyedLocked()
	if len(room.practice.PendingRespawns) != 0 {
		t.Fatalf("expected wingman not to auto-respawn under PLAYER_ONLY scope")
	}
}

func TestPracticeFullFleetCapToggleAndWaveLoop(t *testing.T) {
	room := NewArenaRoom("practice-test-3", ModePractice, makePracticeTestConfig())
	room.mu.Lock()
	defer room.mu.Unlock()

	loadout := models.SPAPlayerLoadout{
		SlotIndex: 1,
		Name:      "Test Fleet",
		Squads: []models.SPASquadComp{
			{ID: 1, Name: "Alpha", Units: []string{"viper_interceptor", "viper_interceptor"}},
		},
	}
	room.InitPracticeLocked(9, "Admiral", PracticeRoomConfig{
		DeployScope:           SpacePiratesArena.PracticeDeployScopeFULL_FLEET,
		FleetPresetID:         "1",
		InitialControlSlotIdx: -1,
		EnforceChainOfCommand: true,
	}, &loadout, 1, false)

	// Starts in RTS view
	if room.practice.ControlledEntityID != 0 {
		t.Fatalf("expected RTS view (controlled=0), got %d", room.practice.ControlledEntityID)
	}
	if got := room.effectiveMaxUnitsLocked(); got != 15 {
		t.Fatalf("expected 15-unit cap by default, got %d", got)
	}
	room.HandlePracticeCommandLocked(9, "Admiral", PracticeCommand{
		Action:    SpacePiratesArena.PracticeActionTOGGLE_DEPLOY_CAP,
		FlagValue: true,
	}, nil, 0)
	if got := room.effectiveMaxUnitsLocked(); got <= 15 {
		t.Fatalf("expected uncapped unit limit > 15, got %d", got)
	}

	// Assume control of Flagship & release back to RTS
	flag := room.units[room.seats[practicePlayerSeat].FlagshipUnitID]
	if flag == nil {
		t.Fatalf("expected flagship to spawn in FULL_FLEET")
	}
	room.HandlePracticeCommandLocked(9, "Admiral", PracticeCommand{
		Action:       SpacePiratesArena.PracticeActionSWAP_CONTROLLED_ENTITY,
		TargetEntity: flag.SeqID,
	}, nil, 0)
	if !flag.ManualControl {
		t.Fatalf("expected flagship ManualControl=true after takeover")
	}
	room.HandlePracticeCommandLocked(9, "Admiral", PracticeCommand{
		Action: SpacePiratesArena.PracticeActionRELEASE_DIRECT_CONTROL,
	}, nil, 0)
	if flag.ManualControl || room.practice.ControlledEntityID != 0 {
		t.Fatalf("expected ManualControl=false after RELEASE_DIRECT_CONTROL")
	}

	// Wave spawn, Freeze, Loop 3s, Clear, and FlatBuffers round-trip
	room.HandlePracticeCommandLocked(9, "Admiral", PracticeCommand{
		Action: SpacePiratesArena.PracticeActionSPAWN_WAVE,
		Wave: &PracticeWaveSpec{
			UnitTemplateID: "viper_interceptor",
			Count:          4,
			SpawnPattern:   SpacePiratesArena.PracticeSpawnPatternSURROUND,
			AIState:        SpacePiratesArena.PracticeEnemyAIStateAGGRESSIVE,
		},
	}, nil, 0)
	room.HandlePracticeCommandLocked(9, "Admiral", PracticeCommand{
		Action:    SpacePiratesArena.PracticeActionTOGGLE_WAVE_LOOP,
		FlagValue: true,
	}, nil, 0)
	room.HandlePracticeCommandLocked(9, "Admiral", PracticeCommand{
		Action:    SpacePiratesArena.PracticeActionTOGGLE_AI_FREEZE,
		FlagValue: true,
	}, nil, 0)

	// Kill all enemies and record TTK
	for _, u := range room.units {
		if u.SeatIndex == practiceEnemySeat {
			u.PracticeFirstHitTick = room.tick
			room.tick += 30
			u.IsDestroyed = true
		}
	}
	room.cleanupDestroyedLocked()
	if room.practice.LastTTKMs == 0 {
		t.Fatalf("expected LastTTKMs > 0 after killing tracked enemy")
	}

	// Step 3000ms (180 ticks) + 2 -> wave loop should auto-respawn 4 enemies
	for i := 0; i < int(practiceWaveLoopTicks)+2; i++ {
		room.tick++
		room.StepPracticeLocked()
	}
	if room.practice.ActiveEnemyCount != 4 {
		t.Fatalf("expected wave loop to respawn 4 enemies, got %d", room.practice.ActiveEnemyCount)
	}

	// Verify FlatBuffers Full & Delta encode include PracticeTelemetry
	fullBytes := room.encodeLocked()
	fbFull := SpacePiratesArena.GetRootAsSPAServerState(fullBytes, 0)
	pt := fbFull.PracticeTelemetry(nil)
	if pt == nil || pt.ActiveEnemyCount() != 4 || !pt.AiFrozen() || !pt.WaveLoopEnabled() || !pt.DeployCapUncapped() {
		t.Fatalf("PracticeTelemetry FlatBuffers round-trip mismatch")
	}

	// Verify DecodeClientAction round-trip for PracticeCommand
	b := flatbuffers.NewBuilder(128)
	SpacePiratesArena.PracticeCommandStart(b)
	SpacePiratesArena.PracticeCommandAddAction(b, SpacePiratesArena.PracticeActionCLEAR_ENEMIES)
	cmdOff := SpacePiratesArena.PracticeCommandEnd(b)
	SpacePiratesArena.SPAClientActionStart(b)
	SpacePiratesArena.SPAClientActionAddAction(b, SpacePiratesArena.ClientActionTypePracticeCommand)
	SpacePiratesArena.SPAClientActionAddPracticeCommand(b, cmdOff)
	b.Finish(SpacePiratesArena.SPAClientActionEnd(b))
	decoded, err := DecodeClientAction(b.FinishedBytes())
	if err != nil || decoded.Action != SpacePiratesArena.ClientActionTypePracticeCommand || decoded.PracticeCmd == nil || decoded.PracticeCmd.Action != SpacePiratesArena.PracticeActionCLEAR_ENEMIES {
		t.Fatalf("DecodeClientAction PracticeCommand failed: err=%v decoded=%+v", err, decoded)
	}
}
