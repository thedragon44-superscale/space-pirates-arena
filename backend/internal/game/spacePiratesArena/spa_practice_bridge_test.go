package spacePiratesArena

import (
	"testing"

	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/game/spacePiratesArena/practice"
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
				UnitClass:       "flagship",
				DisplayName:     "Flagship",
				IsEnabled:       true,
				IsBase:          true,
				UnifiedVitals:   true,
				IsCommandShip:   true,
				WeightClass:     10,
				UnitSizePx:      90,
				ShieldBase:      500,
				HullBase:        800,
				Speed:           2.2,
				TurnRate:        0.06,
				DamagePerShot:   40,
				MaxCooldown:     20,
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
	if room.practiceCtrl == nil || room.practiceCtrl.ControlledEntityID == 0 {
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
	if len(room.practiceCtrl.PendingRespawns) != 1 {
		t.Fatalf("expected 1 pending respawn, got %d", len(room.practiceCtrl.PendingRespawns))
	}

	for i := 0; i < int(practice.AutoRespawnTicks)+2; i++ {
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

	if room.practiceCtrl.SquadSlotCount != 5 {
		t.Fatalf("expected 5 squad slots, got %d", room.practiceCtrl.SquadSlotCount)
	}
	slot3ID := room.practiceCtrl.SquadSlotEntityIDs[2]
	if room.practiceCtrl.ControlledEntityID != slot3ID || slot3ID == 0 {
		t.Fatalf("expected slot 3 (%d) initially controlled, got %d", slot3ID, room.practiceCtrl.ControlledEntityID)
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
	slot1ID := room.practiceCtrl.SquadSlotEntityIDs[0]
	room.HandlePracticeCommandLocked(7, "Lead", PracticeCommand{
		Action:       SpacePiratesArena.PracticeActionSWAP_CONTROLLED_ENTITY,
		TargetEntity: slot1ID,
	}, nil, 0)
	if room.practiceCtrl.ControlledEntityID != slot1ID {
		t.Fatalf("expected slot 1 (%d) controlled, got %d", slot1ID, room.practiceCtrl.ControlledEntityID)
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
	if len(room.practiceCtrl.PendingRespawns) != 0 {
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
	if room.practiceCtrl.ControlledEntityID != 0 {
		t.Fatalf("expected RTS view (controlled=0), got %d", room.practiceCtrl.ControlledEntityID)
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
	if flag.ManualControl || room.practiceCtrl.ControlledEntityID != 0 {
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

	// Engage & kill all enemies and record TTK
	for _, u := range room.units {
		if u.SeatIndex == practiceEnemySeat {
			room.PracticeRecordDamageLocked(practicePlayerSeat, practiceEnemySeat, u, 10, true)
			room.tick += 30
			u.IsDestroyed = true
		}
	}
	room.cleanupDestroyedLocked()
	if tel := room.BuildPracticeTelemetryLocked(); tel == nil || tel.LastTTKMs == 0 {
		t.Fatalf("expected LastTTKMs > 0 after killing tracked enemy, got %+v", tel)
	}

	// Step 3000ms (180 ticks) + 2 -> wave loop should auto-respawn 4 enemies
	for i := 0; i < int(practice.WaveLoopTicks)+2; i++ {
		room.tick++
		room.StepPracticeLocked()
	}
	if room.practiceCtrl.ActiveEnemyCount != 4 {
		t.Fatalf("expected wave loop to respawn 4 enemies, got %d", room.practiceCtrl.ActiveEnemyCount)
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

func TestPracticeLiveConfigHotReload(t *testing.T) {
	initialCfg := makePracticeTestConfig()
	room := NewArenaRoom("practice-hotreload-1", ModePractice, initialCfg)
	client := &arenaClient{room: room, authPlayerID: 7, authUsername: "AdminLab"}

	// Seed in-memory SPACache with an updated unit stat (e.g. saved from Admin Unit Config tab)
	db.SPACache.Mu.Lock()
	prevLoaded := db.SPACache.Loaded
	prevRuleset := db.SPACache.Ruleset
	prevUnits := db.SPACache.Units
	prevResources := db.SPACache.Resources
	updatedCfg := makePracticeTestConfig()
	u := updatedCfg.Units["viper_interceptor"]
	u.DamagePerShot = 77
	u.HullBase = 240
	updatedCfg.Units["viper_interceptor"] = u
	db.SPACache.Loaded = true
	db.SPACache.Ruleset = updatedCfg.Ruleset
	db.SPACache.Units = updatedCfg.Units
	db.SPACache.Resources = updatedCfg.Resources
	db.SPACache.Mu.Unlock()
	defer func() {
		db.SPACache.Mu.Lock()
		db.SPACache.Loaded = prevLoaded
		db.SPACache.Ruleset = prevRuleset
		db.SPACache.Units = prevUnits
		db.SPACache.Resources = prevResources
		db.SPACache.Mu.Unlock()
	}()

	// Initial PracticeInit should immediately pick up hot-reloaded SPACache stats
	room.handleAction(client, DecodedClientAction{
		Action: SpacePiratesArena.ClientActionTypePracticeInit,
		PracticeConfig: &PracticeRoomConfig{
			DeployScope:        SpacePiratesArena.PracticeDeployScopeSOLO,
			SoloUnitTemplateID: "viper_interceptor",
		},
	})

	room.mu.Lock()
	if got := room.config.Units["viper_interceptor"].DamagePerShot; got != 77 {
		room.mu.Unlock()
		t.Fatalf("expected PracticeInit to hot-reload DamagePerShot=77, got %v", got)
	}
	room.mu.Unlock()

	// Enable InfAmmo toggle, then tweak SPACache again and dispatch SWAP_LOADOUT
	room.handleAction(client, DecodedClientAction{
		Action: SpacePiratesArena.ClientActionTypePracticeCommand,
		PracticeCmd: &PracticeCommand{
			Action:    SpacePiratesArena.PracticeActionSET_INF_AMMO,
			FlagValue: true,
		},
	})

	db.SPACache.Mu.Lock()
	u2 := db.SPACache.Units["viper_interceptor"]
	u2.DamagePerShot = 123
	u2.HullBase = 315
	db.SPACache.Units["viper_interceptor"] = u2
	db.SPACache.Mu.Unlock()

	room.handleAction(client, DecodedClientAction{
		Action: SpacePiratesArena.ClientActionTypePracticeCommand,
		PracticeCmd: &PracticeCommand{
			Action: SpacePiratesArena.PracticeActionSWAP_LOADOUT,
			RoomConfig: &PracticeRoomConfig{
				DeployScope:        SpacePiratesArena.PracticeDeployScopeSOLO,
				SoloUnitTemplateID: "viper_interceptor",
			},
		},
	})

	room.mu.Lock()
	defer room.mu.Unlock()
	if !room.practiceCtrl.InfAmmo {
		t.Fatalf("expected SWAP_LOADOUT hot-reload to preserve InfAmmo toggle")
	}
	var solo *Unit
	for _, unit := range room.units {
		if unit.SeatIndex == practicePlayerSeat && unit.ManualControl {
			solo = unit
			break
		}
	}
	if solo == nil || solo.HullBase != 315 || solo.DamagePerShot != 123 {
		t.Fatalf("expected live respawned solo ship to reflect hot-reloaded stats (hull=315, dmg=123), got %+v", solo)
	}
}

func TestPracticeFullFleetIsolationFlagshipRespawnAndEnemyAmmo(t *testing.T) {
	cfg := makePracticeTestConfig()
	cfg.GameModes = []models.SPAGameMode{
		{
			ModeKey:   "base_defense",
			IsEnabled: true,
			Rules: models.SPAGameModeRules{
				PassiveCapitalPerSec:     600,
				FlagshipLossDefersToBase: true,
				SpawnBase:                true,
				SpawnFlagship:            true,
			},
			WinConditions: models.SPAGameModeWinConditions{
				EnableCapitalVictory: true,
			},
		},
	}

	room := NewArenaRoom("practice-isolation-1", ModePractice, cfg)
	room.mu.Lock()
	defer room.mu.Unlock()
	room.gameModeKey = "base_defense"

	loadout := models.SPAPlayerLoadout{
		SlotIndex: 1,
		Name:      "Fleet",
		Squads: []models.SPASquadComp{
			{ID: 1, Name: "Alpha", Units: []string{"viper_interceptor"}},
		},
	}
	room.InitPracticeLocked(11, "Commander", PracticeRoomConfig{
		DeployScope:           SpacePiratesArena.PracticeDeployScopeFULL_FLEET,
		FleetPresetID:         "1",
		InitialControlSlotIdx: -1,
		EnforceChainOfCommand: true,
	}, &loadout, 1, false)

	// 1. Capital victory must never trigger in Practice Mode (passive, direct check, or harvest)
	room.seats[practicePlayerSeat].ResourceCurrent = room.seats[practicePlayerSeat].ResourceMax
	room.stepPassiveCapitalLocked()
	if room.checkCapitalVictoryForSeatLocked(practicePlayerSeat) {
		t.Fatalf("expected checkCapitalVictoryForSeatLocked to return false in Practice Mode")
	}
	room.onHarvestDeliveredLocked(practicePlayerSeat, 500, false, SpacePiratesArena.ResourceTypeMetal, Vec2{X: 100, Y: 100})
	if room.phase != SpacePiratesArena.MatchPhaseActive {
		t.Fatalf("expected Practice Mode to stay Active after harvest at max capital, got %v", room.phase)
	}

	// 2. Flagship auto-respawns after 2s regardless of SurvivalMode/SurvivalScope/ManualControl and marks static dirty
	room.HandlePracticeCommandLocked(11, "Commander", PracticeCommand{
		Action:       SpacePiratesArena.PracticeActionSET_SURVIVAL_MODE,
		SurvivalMode: SpacePiratesArena.PracticeSurvivalModeINVINCIBLE_FLOOR,
	}, nil, 0)
	room.HandlePracticeCommandLocked(11, "Commander", PracticeCommand{
		Action:        SpacePiratesArena.PracticeActionSET_SURVIVAL_SCOPE,
		SurvivalScope: SpacePiratesArena.PracticeSurvivalScopePLAYER_ONLY,
	}, nil, 0)

	flag := room.units[room.seats[practicePlayerSeat].FlagshipUnitID]
	if flag == nil {
		t.Fatalf("expected flagship to be alive")
	}
	flag.IsDestroyed = true
	room.cleanupDestroyedLocked()

	if len(room.practiceCtrl.PendingRespawns) != 1 || !room.practiceCtrl.PendingRespawns[0].IsFlagship {
		t.Fatalf("expected flagship respawn queued regardless of SurvivalMode/SurvivalScope, got %+v", room.practiceCtrl.PendingRespawns)
	}
	if room.seats[practicePlayerSeat].FlagshipAlive {
		t.Fatalf("expected FlagshipAlive=false immediately after destruction")
	}

	beforeStaticVer := room.staticVersion
	for i := 0; i < int(practice.AutoRespawnTicks)+2; i++ {
		room.tick++
		room.StepPracticeLocked()
	}
	if !room.seats[practicePlayerSeat].FlagshipAlive {
		t.Fatalf("expected FlagshipAlive=true after AutoRespawnTicks")
	}
	if room.staticVersion <= beforeStaticVer {
		t.Fatalf("expected markStaticDirtyLocked (staticVersion increment) on flagship respawn, got %d <= %d", room.staticVersion, beforeStaticVer)
	}

	// 3. InfAmmo applies only to player seat, not enemy wave units
	room.HandlePracticeCommandLocked(11, "Commander", PracticeCommand{
		Action:    SpacePiratesArena.PracticeActionSET_INF_AMMO,
		FlagValue: true,
	}, nil, 0)
	pShip := room.spawnUnitLocked(practicePlayerSeat, "viper_interceptor", Vec2{X: 400, Y: 400}, 10, 1, true, "wedge", "nearest_threat", 0)
	eShip := room.spawnUnitLocked(practiceEnemySeat, "viper_interceptor", Vec2{X: 800, Y: 400}, 11, 1, true, "wedge", "nearest_threat", 0)
	pShip.AmmoRemaining = 5
	pShip.Cooldown = 0
	pShip.IsFiring = true
	eShip.AmmoRemaining = 5
	eShip.Cooldown = 0
	eShip.IsFiring = true

	room.stepWeaponsLocked()

	if pShip.AmmoRemaining != 5 {
		t.Fatalf("expected player ammo to remain 5 with InfAmmo enabled, got %d", pShip.AmmoRemaining)
	}
	if eShip.AmmoRemaining != 4 {
		t.Fatalf("expected enemy ammo to decrement to 4 even with InfAmmo enabled, got %d", eShip.AmmoRemaining)
	}
}
