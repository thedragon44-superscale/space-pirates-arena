package spacePiratesArena

import (
	"encoding/json"
	"testing"

	"space-pirates-arena-server/internal/db"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"

	flatbuffers "github.com/google/flatbuffers/go"
)

func intPtr(v int) *int { return &v }

func sampleBarkArbiter() *BarkArbiter {
	chars := []models.NarrativeCharacter{
		{
			ID: 1, Slug: "mara_vey", Name: "Capt. Mara Vey", FrameStyle: "corsair",
			Expressions: []models.NarrativeExpression{
				{
					CharacterID:   1,
					ExpressionTag: "neutral",
					SpritePath:    "/portraits/mara_vey/neutral.svg",
					FramingJSON:   json.RawMessage(`{"comms":{"scale":1.85,"offsetX":0,"offsetY":32,"flipX":false}}`),
				},
				{CharacterID: 1, ExpressionTag: "alert", SpritePath: "/portraits/mara_vey/alert.svg"},
				{CharacterID: 1, ExpressionTag: "determined", SpritePath: "/portraits/mara_vey/determined.svg"},
			},
		},
		{
			ID: 2, Slug: "elena_vance", Name: "LTJG. Elena Vance", FactionID: intPtr(1), FrameStyle: "iun",
			Expressions: []models.NarrativeExpression{
				{CharacterID: 2, ExpressionTag: "alert", SpritePath: "/portraits/elena_vance/alert.svg"},
				{CharacterID: 2, ExpressionTag: "smirk", SpritePath: "/portraits/elena_vance/smirk.svg"},
			},
		},
	}
	commanders := []models.SPAAICommander{
		{CommanderID: 1, Name: "Elena Vance", NationID: 1, IsEnabled: true},
	}
	barks := []models.TelemetryBark{
		{ID: 1, TriggerKey: models.TriggerFirst5WDeployed, ExpressionTag: "determined", LineText: "Heavy 5W launched!", Priority: 85, CooldownSec: 30, OncePerMatch: true},
		{ID: 2, TriggerKey: models.TriggerHarvesterWiped, ExpressionTag: "alert", LineText: "Harvester lost!", Priority: 75, CooldownSec: 20, OncePerMatch: false},
		{ID: 3, TriggerKey: models.TriggerFlagshipHullCritical, ExpressionTag: "alert", LineText: "Citadel critical!", Priority: 95, CooldownSec: 20, OncePerMatch: true},
		{ID: 4, TriggerKey: models.TriggerQuadrantShieldBroken, ExpressionTag: "determined", LineText: "Shield arc shattered!", Priority: 65, CooldownSec: 15, OncePerMatch: false},
		{ID: 5, TriggerKey: models.TriggerDockingUnderFire, ExpressionTag: "alert", LineText: "Docking under fire!", Priority: 72, CooldownSec: 15, OncePerMatch: false},
		{ID: 6, TriggerKey: models.TriggerMatchTimerMilestone, ExpressionTag: "neutral", LineText: "Minute milestone reached.", Priority: 50, CooldownSec: 30, OncePerMatch: false},
		{ID: 7, CommanderID: intPtr(1), FactionID: intPtr(1), TriggerKey: models.TriggerHarvesterWiped, ExpressionTag: "smirk", LineText: "Confiscating your cargo.", AudioPath: "/audio/voice/elena_harv.ogg", Priority: 80, CooldownSec: 20, OncePerMatch: false},
	}
	return NewBarkArbiter(barks, chars, commanders)
}

func TestBarkArbiterCooldownsPriorityAndOncePerMatch(t *testing.T) {
	arb := sampleBarkArbiter()

	// 1. Trigger once_per_match bark
	ev, ok := arb.Evaluate(models.TriggerFirst5WDeployed, 1, 1, true, 100)
	if !ok || ev.CharacterID != 1 || ev.PortraitPath != "/portraits/mara_vey/determined.svg" {
		t.Fatalf("expected Mara Vey bark for first_5w_deployed, got ok=%v ev=%+v", ok, ev)
	}

	// 2. Same once_per_match bark must never fire again in the same match
	if _, ok2 := arb.Evaluate(models.TriggerFirst5WDeployed, 1, 1, true, 10000); ok2 {
		t.Fatal("once_per_match bark should not fire a second time")
	}

	// 3. Lower priority bark inside global cooldown window (6s = 360 ticks) should be blocked
	if _, ok3 := arb.Evaluate(models.TriggerMatchTimerMilestone, 1, 1, true, 200); ok3 {
		t.Fatal("lower-priority bark should be suppressed during global cooldown")
	}

	// 4. Higher priority (>= +15 over 85? Wait: 95 is +10, so blocked until cooldown passes)
	// Test after global cooldown passes (tick 600)
	evEnemy, ok4 := arb.Evaluate(models.TriggerHarvesterWiped, 1, 1, false, 600)
	if !ok4 || evEnemy.CharacterID != 2 || evEnemy.Side != "enemy" || evEnemy.AudioPath != "/audio/voice/elena_harv.ogg" {
		t.Fatalf("expected Elena Vance enemy bark, got ok=%v ev=%+v", ok4, evEnemy)
	}

	// 5. Same bark within its 20s cooldown must be blocked
	if _, ok5 := arb.Evaluate(models.TriggerHarvesterWiped, 1, 1, false, 1200); ok5 {
		t.Fatal("bark should respect per-bark cooldown_sec")
	}
}

func TestBarkArbiterPerCommanderPriorityPreemptionAndReset(t *testing.T) {
	chars := []models.NarrativeCharacter{
		{ID: 1, Slug: "cmd_alpha", Name: "Cmdr Alpha", FactionID: intPtr(1), FrameStyle: "iun"},
		{ID: 2, Slug: "cmd_beta", Name: "Cmdr Beta", FactionID: intPtr(2), FrameStyle: "corsair"},
	}
	commanders := []models.SPAAICommander{
		{CommanderID: 1, Name: "Cmdr Alpha", NationID: 1, IsEnabled: true},
		{CommanderID: 2, Name: "Cmdr Beta", NationID: 2, IsEnabled: true},
	}
	barks := []models.TelemetryBark{
		{ID: 1, CommanderID: intPtr(1), TriggerKey: "alpha_base", LineText: "Alpha opening", Priority: 60, CooldownSec: 1},
		{ID: 2, CommanderID: intPtr(2), TriggerKey: "beta_low", LineText: "Beta chatter", Priority: 30, CooldownSec: 1},
		{ID: 3, CommanderID: intPtr(1), TriggerKey: "alpha_mid", LineText: "Alpha mid", Priority: 70, CooldownSec: 1},
		{ID: 4, CommanderID: intPtr(1), TriggerKey: "alpha_high", LineText: "Alpha urgent", Priority: 80, CooldownSec: 1},
	}
	arb := NewBarkArbiter(barks, chars, commanders)

	// Tick 100: Commander 1 fires priority 60 (per-commander CD active until tick 580)
	if _, ok := arb.Evaluate("alpha_base", 1, 1, false, 100); !ok {
		t.Fatal("expected alpha_base to fire")
	}
	// Tick 470: Past global 360t CD, Commander 2 fires priority 30 (drops lastGlobalPriority to 30)
	if _, ok := arb.Evaluate("beta_low", 2, 2, false, 470); !ok {
		t.Fatal("expected beta_low to fire after global cooldown")
	}
	// Tick 500: Still inside Commander 1's 480t CD. Priority 70 clears global (+40 >= +15)
	// but must be blocked because it is < Commander 1's own last priority 60 + 20 (80).
	if _, ok := arb.Evaluate("alpha_mid", 1, 1, false, 500); ok {
		t.Fatal("expected alpha_mid (priority 70) to be blocked by Commander 1's per-commander priority (60 + 20)")
	}
	// Tick 500: Priority 80 meets Commander 1's 60 + 20 threshold and should preempt.
	if _, ok := arb.Evaluate("alpha_high", 1, 1, false, 500); !ok {
		t.Fatal("expected alpha_high (priority 80) to preempt Commander 1's cooldown")
	}

	// Reset must clear per-commander priority history as well as cooldowns
	arb.Reset()
	if len(arb.lastCommanderPriority) != 0 {
		t.Fatalf("expected Reset to clear lastCommanderPriority, got %v", arb.lastCommanderPriority)
	}
	if _, ok := arb.Evaluate("alpha_base", 1, 1, false, 10); !ok {
		t.Fatal("expected alpha_base to fire immediately after Reset")
	}
}

func TestBarkArbiterCommanderNameMatching(t *testing.T) {
	chars := []models.NarrativeCharacter{
		{ID: 10, Slug: "admiral_alice", Name: "Admiral Alice"},
		{ID: 11, Slug: "capt_vexlar", Name: "Capt. Vexlar"},
		{ID: 12, Slug: "capt_elena_vance", Name: "Capt. Elena Vance"},
		{ID: 13, Slug: "elena_solo", Name: "Elena"},
		{ID: 14, Slug: "lt_vex", Name: "Lt. Vex"},
	}
	commanders := []models.SPAAICommander{
		{CommanderID: 1, Name: "Al"},          // must NOT match "Admiral Alice"
		{CommanderID: 2, Name: "Elena"},       // exact match ID 13 before token match ID 12
		{CommanderID: 3, Name: "Elena Vance"}, // whole-word token match ID 12
		{CommanderID: 4, Name: "Vex"},         // whole-word token match ID 14, NOT "Capt. Vexlar" (ID 11)
	}
	arb := NewBarkArbiter(nil, chars, commanders)

	if got := arb.ResolveCharacterIDForCommander(1); got != 0 {
		t.Fatalf("expected short name 'Al' to remain unmapped, got character %d", got)
	}
	if got := arb.ResolveCharacterIDForCommander(2); got != 13 {
		t.Fatalf("expected exact name 'Elena' to map to char 13, got %d", got)
	}
	if got := arb.ResolveCharacterIDForCommander(3); got != 12 {
		t.Fatalf("expected 'Elena Vance' to whole-word match char 12, got %d", got)
	}
	if got := arb.ResolveCharacterIDForCommander(4); got != 14 {
		t.Fatalf("expected 'Vex' to whole-word match char 14 (not Vexlar), got %d", got)
	}
}

func TestCampaignAllowedUnitsEnforcementAndVictoryResult(t *testing.T) {
	r := newStartedRoom(t)
	r.mu.Lock()
	defer r.mu.Unlock()

	r.campaignMissionID = 1
	r.campaignMission = &models.CampaignMission{
		ID:                  1,
		Title:               "Border Skirmish",
		AllowedUnitClassIDs: []string{"mining_barge", "viper_interceptor"},
		RewardUnitClassIDs:  []string{"plasma_skimmer", "command_escort"},
	}
	r.campaignAllowedUnits = map[string]bool{
		"mining_barge":      true,
		"viper_interceptor": true,
	}

	// Allowed unit deploys fine
	if !r.deployIndividualUnitLocked(0, "viper_interceptor") {
		t.Fatal("expected allowed unit viper_interceptor to deploy")
	}
	// Disallowed unit (torpedo_bomber) must be rejected for human seat
	if r.deployIndividualUnitLocked(0, "torpedo_bomber") {
		t.Fatal("disallowed unit torpedo_bomber must be blocked in campaign mission")
	}

	// Squad containing disallowed unit must be rejected
	r.seats[0].Loadout.Squads = append(r.seats[0].Loadout.Squads, models.SPASquadComp{
		ID: 2, Name: "Illegal Siege", Formation: "wedge", Doctrine: "assault_base",
		Units: []string{"torpedo_bomber", "viper_interceptor"},
	})
	if r.deploySquadLocked(0, 2) {
		t.Fatal("squad with disallowed unit class must be rejected")
	}

	// Trigger victory and verify in-memory completion result records reward unlocks
	r.finishMatchLocked(0, SpacePiratesArena.WinReasonLastCommanderStanding)
	if r.campaignResult == nil || !r.campaignResult.Victory {
		t.Fatalf("expected campaignResult to be populated on human victory, got %+v", r.campaignResult)
	}
	if len(r.campaignResult.NewlyUnlockedClasses) != 2 {
		t.Fatalf("expected 2 unlocked reward classes, got %+v", r.campaignResult.NewlyUnlockedClasses)
	}
}

func TestSemanticTelemetryHooksAndFlatBuffersRoundTrip(t *testing.T) {
	r := newStartedRoom(t)
	r.mu.Lock()
	defer r.mu.Unlock()

	r.barkArbiter = sampleBarkArbiter()
	r.campaignMissionID = 3
	r.seats[3].AICommanderID = 1

	// Hook 1: first_5w_deployed
	r.tick = 100
	r.spawnUnitLocked(0, "torpedo_bomber", Vec2{X: 300, Y: 300}, 0, 0, false, "", "", 0)
	if !r.first5WDeployed || len(r.commsEvents) != 1 || r.commsEvents[0].TriggerKey != models.TriggerFirst5WDeployed {
		t.Fatalf("expected first_5w_deployed comms event, got %+v", r.commsEvents)
	}

	// Hook 2: quadrant_shield_broken via ApplyDamageDetailed
	r.tick = 600
	ship := r.spawnUnitLocked(3, "viper_interceptor", Vec2{X: 1200, Y: 700}, 0, 0, false, "", "", 0)
	_, broke := ApplyDamageDetailed(ship, Vec2{X: 1500, Y: 700}, ship.ShieldBase+5, r.tick)
	if !broke {
		t.Fatal("expected quadrant shield break")
	}
	r.emitSemanticTelemetryLocked(models.TriggerQuadrantShieldBroken, ship.SeatIndex, true)

	// Hook 3: harvester_wiped via cleanupDestroyedLocked
	r.tick = 1200
	harv := r.spawnUnitLocked(0, "mining_barge", Vec2{X: 600, Y: 600}, 0, 0, false, "", "", 0)
	harv.IsDestroyed = true
	harv.LastAttackerSeat = 3
	r.cleanupDestroyedLocked()

	// Hook 4: docking_under_fire
	r.tick = 1800
	dockHarv := r.spawnUnitLocked(0, "mining_barge", r.world.SeatAnchor(0, 175), 0, 0, false, "", "", 0)
	dockHarv.AIState = "RETURN"
	dockHarv.LastAttackedTick = r.tick - 10
	r.checkDockingUnderFireTelemetryLocked()

	// Hook 5: flagship_hull_critical
	r.tick = 2400
	base0 := r.units[r.seats[0].BaseUnitID]
	base0.UnifiedShield = 0
	base0.UnifiedHull = base0.HullBase * 0.25
	r.checkFlagshipCriticalTelemetryLocked(base0)

	// Hook 6: match_timer_milestone
	r.tick = r.matchStartTick + 65*TickRateHz
	r.checkMatchTimerMilestoneTelemetryLocked()

	// Encode SPAServerState via FlatBuffers and verify SPACommsEvent round-trip
	r.commsEvents[len(r.commsEvents)-1].ExpiresAtTick = r.tick + 30
	payload := r.encodeLocked()
	state := SpacePiratesArena.GetRootAsSPAServerState(payload, 0)
	if got := int(state.CampaignMissionId()); got != 3 {
		t.Fatalf("expected campaign_mission_id=3, got %d", got)
	}
	if state.CommsEventsLength() == 0 {
		t.Fatal("expected non-empty comms_events in FlatBuffers SPAServerState")
	}
	var fbEv SpacePiratesArena.SPACommsEvent
	if !state.CommsEvents(&fbEv, state.CommsEventsLength()-1) {
		t.Fatal("failed to read SPACommsEvent from vector")
	}
	if string(fbEv.TriggerKey()) != models.TriggerMatchTimerMilestone {
		t.Fatalf("expected last comms event trigger %q, got %q", models.TriggerMatchTimerMilestone, string(fbEv.TriggerKey()))
	}
	if fbEv.DurationMs() < 3000 {
		t.Fatalf("expected realistic duration_ms >= 3000, got %d", fbEv.DurationMs())
	}
	if got := string(fbEv.FramingJson()); got != `{"comms":{"scale":1.85,"offsetX":0,"offsetY":32,"flipX":false}}` {
		t.Fatalf("expected framing_json round-trip on SPACommsEvent, got %q", got)
	}
	_ = flatbuffers.NewBuilder(1)
}

func TestHumanSeatCharacterIdentityCommsAttribution(t *testing.T) {
	r := newStartedRoom(t)
	human := &arenaClient{authPlayerID: 1, authUsername: "tester"}
	r.mu.Lock()
	defer r.mu.Unlock()

	r.barkArbiter = sampleBarkArbiter()
	r.seatConn[0] = human
	r.phase = SpacePiratesArena.MatchPhaseLobby

	// Assign Character ID 2 (LTJG. Elena Vance) to Human Seat 0 (North)
	r.handleConfigureSeatLocked(human, DecodedClientAction{
		Action:      SpacePiratesArena.ClientActionTypeConfigureSeat,
		SeatIndex:   0,
		SeatKind:    SpacePiratesArena.SeatKindHuman,
		CharacterID: 2,
	})
	if r.seats[0].CharacterID != 2 || !r.seats[0].Occupied || r.seats[0].Kind != SpacePiratesArena.SeatKindHuman {
		t.Fatalf("expected human seat 0 to keep occupancy and store characterId=2, got %+v", r.seats[0])
	}

	// Start match and trigger an ally event for human seat 0; comms must recognize human's chosen character!
	r.startMatchLocked()
	r.tick = 400
	r.emitSemanticTelemetryLocked(models.TriggerHarvesterWiped, 0, true)
	if len(r.commsEvents) != 1 {
		t.Fatalf("expected 1 comms event, got %d", len(r.commsEvents))
	}
	ev := r.commsEvents[0]
	if ev.CharacterID != 2 || ev.CharacterName != "LTJG. Elena Vance" || ev.Side != "ally" {
		t.Fatalf("expected human's chosen character (Elena Vance, side=ally) on comms event, got %+v", ev)
	}

	// Verify SPASeatState FlatBuffers round-trip preserves character_id
	payload := r.encodeLocked()
	st := SpacePiratesArena.GetRootAsSPAServerState(payload, 0)
	var fbSeat SpacePiratesArena.SPASeatState
	st.Seats(&fbSeat, 0)
	if fbSeat.CharacterId() != 2 {
		t.Fatalf("expected FlatBuffers SPASeatState.CharacterId()=2, got %d", fbSeat.CharacterId())
	}
}

func TestCreateCampaignRoomIgnoresLegacyAIDifficultyOverride(t *testing.T) {
	origLoaded := db.SPACache.Loaded
	origUnits := db.SPACache.Units
	origRuleset := db.SPACache.Ruleset
	origPresets := db.SPACache.AIPresets
	cfg := testConfig()
	db.SPACache.Mu.Lock()
	db.SPACache.Loaded = true
	db.SPACache.Units = cfg.Units
	db.SPACache.Ruleset = cfg.Ruleset
	db.SPACache.AIPresets = cfg.AIPresets
	db.SPACache.Mu.Unlock()
	t.Cleanup(func() {
		db.SPACache.Mu.Lock()
		db.SPACache.Loaded = origLoaded
		db.SPACache.Units = origUnits
		db.SPACache.Ruleset = origRuleset
		db.SPACache.AIPresets = origPresets
		db.SPACache.Mu.Unlock()
	})

	// Global AI difficulty setting is retired; all campaign rooms stay neutral Tactician
	// so behavior is 100% governed by the Fleet Commander's doctrines & config.
	for _, tc := range []struct {
		name string
		raw  string
	}{
		{name: "legacy_recruit", raw: `{"aiDifficulty":"recruit"}`},
		{name: "legacy_corsair", raw: `{"aiDifficulty":"corsair"}`},
		{name: "empty", raw: `{}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			roomID := "cmp-diff-" + tc.name
			mission := models.CampaignMission{
				ID:                   10,
				CampaignID:           1,
				MissionOrder:         1,
				Title:                "Difficulty Ignored Test",
				MissionOverridesJSON: json.RawMessage(tc.raw),
			}
			room := CreateCampaignRoom(roomID, 701, mission, nil)
			t.Cleanup(func() {
				if r := GetRoom(roomID); r != nil {
					r.closeRoom("test_cleanup", WSCloseCodeRoomClosed)
				}
			})

			room.mu.Lock()
			got := room.seats[1].AIDifficulty
			room.mu.Unlock()
			if got != SpacePiratesArena.AIDifficultyTactician {
				t.Fatalf("expected Seat 1 AIDifficulty=Tactician (ignored legacy override), got %v", got)
			}
		})
	}
}
