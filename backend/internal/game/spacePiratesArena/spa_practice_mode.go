package spacePiratesArena

import (
	"log"
	"math"
	"strconv"
	"strings"

	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

const (
	// ModePractice identifies isolated single-player Practice Mode rooms.
	ModePractice = "practice"

	practicePlayerSeat int8 = 0
	practiceEnemySeat  int8 = 1

	practiceAutoRespawnTicks     uint64 = 2 * TickRateHz // 2000ms
	practiceWaveLoopTicks        uint64 = 3 * TickRateHz // 3000ms
	practiceTelemetryWindowTicks        = 5 * TickRateHz // 5s rolling window (300 ticks)
	practiceUncappedMaxUnits            = 200
)

// PracticePendingRespawn tracks one friendly unit awaiting AUTO_RESPAWN after destruction.
type PracticePendingRespawn struct {
	RespawnAtTick     uint64
	UnitClass         string
	PilotID           int
	SlotIdx           int
	SquadID           int32
	BattalionID       int32
	DockID            int
	IsLeader          bool
	IsFlagship        bool
	Formation         string
	Doctrine          string
	DoctrineTargetRef string
	SlotOffset        int
	WasManualControl  bool
	SpawnPos          Vec2
}

// PracticeState holds all Practice Mode runtime settings, respawn queues, wave loops,
// and zero-allocation 5-second rolling telemetry buffers. Nil on non-Practice rooms.
type PracticeState struct {
	Initialized           bool
	Config                PracticeRoomConfig
	DeployScope           SpacePiratesArena.PracticeDeployScope
	SurvivalMode          SpacePiratesArena.PracticeSurvivalMode
	SurvivalScope         SpacePiratesArena.PracticeSurvivalScope
	InfAmmo               bool
	AIFrozen              bool
	WaveLoopEnabled       bool
	DeployCapUncapped     bool
	EnforceChainOfCommand bool

	ControlledEntityID  uint32
	ActiveSquadID       int32
	ActiveSquadDoctrine string
	SquadSlotEntityIDs  [5]uint32
	SquadSlotCount      int

	PendingRespawns     []PracticePendingRespawn
	LastWave            *PracticeWaveSpec
	WaveLoopRespawnTick uint64

	// Zero-allocation 5s rolling DPS & accuracy telemetry
	DmgDealtRing     [practiceTelemetryWindowTicks]float64
	DmgTakenRing     [practiceTelemetryWindowTicks]float64
	LastRingTick     uint64
	ShotsFired       uint64
	ShotsHit         uint64
	LastTTKMs        uint32
	ActiveEnemyCount uint16
}

// IsPracticeModeLocked reports whether this room is running isolated Practice Mode.
func (r *ArenaRoom) IsPracticeModeLocked() bool {
	return r.matchMode == ModePractice
}

func (r *ArenaRoom) ensurePracticeStateLocked() *PracticeState {
	if r.practice == nil {
		r.practice = &PracticeState{
			SurvivalMode:        SpacePiratesArena.PracticeSurvivalModeAUTO_RESPAWN,
			SurvivalScope:       SpacePiratesArena.PracticeSurvivalScopePLAYER_ONLY,
			ActiveSquadDoctrine: "nearest_threat",
			PendingRespawns:     make([]PracticePendingRespawn, 0, 8),
		}
	}
	return r.practice
}

// InitPracticeLocked initializes (or re-initializes via SWAP_LOADOUT) a Practice Mode room
// without touching matchmaking, ready checks, economy/wallet tables, or match history.
// Any PostgreSQL loadout fetch MUST occur outside the room lock before calling this method.
func (r *ArenaRoom) InitPracticeLocked(
	playerID int,
	username string,
	cfg PracticeRoomConfig,
	resolvedLoadout *models.SPAPlayerLoadout,
	resolvedSlot uint8,
	preserveSimToggles bool,
) {
	ps := r.ensurePracticeStateLocked()

	prevSurvivalMode := ps.SurvivalMode
	prevSurvivalScope := ps.SurvivalScope
	prevInfAmmo := ps.InfAmmo
	prevAIFrozen := ps.AIFrozen
	prevWaveLoop := ps.WaveLoopEnabled
	prevUncapped := ps.DeployCapUncapped
	prevLastWave := ps.LastWave

	// Optional map switch (supports both Arena and Theatre maps from Universal Map Builder)
	if parsedMapID, err := strconv.Atoi(strings.TrimSpace(cfg.MapID)); err == nil && parsedMapID > 0 && parsedMapID != r.mapID {
		r.mapID = parsedMapID
		r.world = NewWorldStateForArenaMap(parsedMapID, r.config.Ruleset.ArenaWidth, r.config.Ruleset.ArenaHeight, r.config.Resources)
		r.broadcastEnvIDs = make(map[uint32]bool, 24)
	}

	// Clear live combat world cleanly
	r.units = make(map[string]*Unit, 128)
	r.projectiles = r.projectiles[:0]
	r.world.CargoDrops = r.world.CargoDrops[:0]
	r.world.CryoClouds = r.world.CryoClouds[:0]
	r.events = r.events[:0]
	r.commsEvents = r.commsEvents[:0]
	r.first5WDeployed = false
	r.flagshipCritSent = [MaxSeats]bool{}
	r.winnerSeat = -1
	r.winnerTeamID = 0
	r.winReason = SpacePiratesArena.WinReasonNone
	r.roundNumber = 1
	r.countdownTicks = 0
	r.readyTimerEndTick = 0
	r.lastReadyCountdownSec = 0

	// Configure Seat 0 (Human Player) and Seat 1 (Enemy Wave Drones); close Seats 2 & 3.
	r.resetSeatsLocked()
	for i := 0; i < MaxSeats; i++ {
		r.seats[i].Kind = SpacePiratesArena.SeatKindClosed
		r.seats[i].Occupied = false
	}

	p0 := &r.seats[practicePlayerSeat]
	p0.SeatIndex = practicePlayerSeat
	p0.Kind = SpacePiratesArena.SeatKindHuman
	p0.Occupied = true
	p0.PlayerID = playerID
	p0.Username = username
	p0.TeamID = 1
	p0.IsReady = true
	p0.BaseAlive = true
	p0.Eliminated = false
	p0.ResourceMax = r.config.Ruleset.MaxResourceMeter
	if p0.ResourceMax < 5000 {
		p0.ResourceMax = 5000
	}
	p0.ResourceCurrent = p0.ResourceMax
	p0.FlagshipNavMode = SpacePiratesArena.FlagshipNavModeHold
	r.hostSeat = practicePlayerSeat

	e1 := &r.seats[practiceEnemySeat]
	e1.SeatIndex = practiceEnemySeat
	e1.Kind = SpacePiratesArena.SeatKindAI
	e1.Occupied = true
	e1.Username = "Practice Hostiles"
	e1.TeamID = 2
	e1.IsReady = true
	e1.BaseAlive = true
	e1.Eliminated = false
	e1.ResourceMax = 5000
	e1.ResourceCurrent = 5000
	e1.FlagshipNavMode = SpacePiratesArena.FlagshipNavModeHold

	// Reset PracticeState
	*ps = PracticeState{
		Initialized:           true,
		Config:                cfg,
		DeployScope:           cfg.DeployScope,
		SurvivalMode:          SpacePiratesArena.PracticeSurvivalModeAUTO_RESPAWN,
		SurvivalScope:         SpacePiratesArena.PracticeSurvivalScopePLAYER_ONLY,
		EnforceChainOfCommand: cfg.EnforceChainOfCommand,
		ActiveSquadDoctrine:   "nearest_threat",
		PendingRespawns:       make([]PracticePendingRespawn, 0, 8),
		LastRingTick:          r.tick,
	}
	if preserveSimToggles {
		ps.SurvivalMode = prevSurvivalMode
		ps.SurvivalScope = prevSurvivalScope
		ps.InfAmmo = prevInfAmmo
		ps.AIFrozen = prevAIFrozen
		ps.WaveLoopEnabled = prevWaveLoop
		ps.DeployCapUncapped = prevUncapped
		ps.LastWave = prevLastWave
	}

	// Compute friendly spawn anchor (safe position on the left/player side of the map)
	tuning := models.NormalizeSPATuningConfig(r.config.Ruleset.Tuning)
	anchors := r.world.ResolveSeatAnchors(tuning.CornerBaseMargin)
	playerAnchor := r.findNearestSafeSpawnPointLocked(anchors[practicePlayerSeat], 64.0, 140.0, 48.0)
	enemyAnchor := r.findNearestSafeSpawnPointLocked(anchors[practiceEnemySeat], 64.0, 140.0, 48.0)
	p0.SpawnPos = playerAnchor
	p0.HasSpawnPos = true
	e1.SpawnPos = enemyAnchor
	e1.HasSpawnPos = true

	// Transition immediately to Active (bypass lobby ready-check & countdown)
	r.phase = SpacePiratesArena.MatchPhaseActive
	r.matchStartTick = r.tick

	switch cfg.DeployScope {
	case SpacePiratesArena.PracticeDeployScopeSOLO:
		r.spawnPracticeSoloLocked(ps, cfg, playerAnchor)
	case SpacePiratesArena.PracticeDeployScopeSQUAD:
		r.spawnPracticeSquadLocked(ps, cfg, resolvedLoadout, playerAnchor)
	case SpacePiratesArena.PracticeDeployScopeFULL_FLEET:
		r.spawnPracticeFullFleetLocked(ps, cfg, resolvedLoadout, resolvedSlot, playerAnchor)
	default:
		r.spawnPracticeSoloLocked(ps, cfg, playerAnchor)
	}

	r.markStaticDirtyLocked()
	log.Printf("🎯 Practice[%s] initialized (player=%d, scope=%d, map=%d, controlled=%d, chain=%v)",
		r.roomID, playerID, cfg.DeployScope, r.mapID, ps.ControlledEntityID, ps.EnforceChainOfCommand)
}

func (r *ArenaRoom) resolvePracticeUnitClassLocked(requested string) string {
	req := strings.TrimSpace(requested)
	if req != "" {
		if cfg, ok := r.config.Units[req]; ok && cfg.IsEnabled && !cfg.IsBase {
			return req
		}
		for k, cfg := range r.config.Units {
			if cfg.IsEnabled && !cfg.IsBase && strings.EqualFold(k, req) {
				return k
			}
		}
	}
	// Deterministic fallback: first enabled combat non-base unit in DB catalog
	var fallback string
	for k, cfg := range r.config.Units {
		if !cfg.IsEnabled || cfg.IsBase || cfg.IsHarvester {
			continue
		}
		if fallback == "" || k < fallback {
			fallback = k
		}
	}
	if fallback != "" {
		return fallback
	}
	for k, cfg := range r.config.Units {
		if cfg.IsEnabled && !cfg.IsBase {
			return k
		}
	}
	return ""
}

func parsePilotIDString(raw string) int {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return 0
	}
	id, err := strconv.Atoi(raw)
	if err != nil || id <= 0 {
		return 0
	}
	return id
}

func (r *ArenaRoom) hydratePracticeUnitPilotLocked(u *Unit, pilotID int) {
	if u == nil {
		return
	}
	u.Brain.PilotID = pilotID
	u.CosmeticResolved = false
	if pilotID > 0 {
		if pilot, ok := r.config.PilotCatalog.PilotsByID[pilotID]; ok {
			if rank, hasRank := r.config.PilotCatalog.RanksBySlug[pilot.RankSlug]; hasRank && isFlagshipOnlyRank(rank) {
				HydrateFlagshipGrandAdmiral(u, &r.config.PilotCatalog)
				resolveUnitCosmeticsCached(u, &r.seats)
				return
			}
		}
		echelon := ComputeFactionEchelonContext([]*Unit{u}, &r.config.PilotCatalog)
		HydrateSquadBrainWithEchelon([]*Unit{u}, &r.config.PilotCatalog, &echelon)
	} else if len(r.config.PilotCatalog.DoctrinesByID) > 0 || len(r.config.PilotCatalog.EnsignDefaultsByLayer) > 0 {
		HydrateSoloEnsignBrain(u, &r.config.PilotCatalog, 0)
	}
	resolveUnitCosmeticsCached(u, &r.seats)
}

func (r *ArenaRoom) spawnPracticeSoloLocked(ps *PracticeState, cfg PracticeRoomConfig, anchor Vec2) {
	unitClass := r.resolvePracticeUnitClassLocked(cfg.SoloUnitTemplateID)
	if unitClass == "" {
		return
	}
	pilotID := parsePilotIDString(cfg.SoloPilotID)
	runtimeSquadID := r.nextRuntimeGroupID()
	ps.ActiveSquadID = runtimeSquadID

	pos := r.findNearestSafeSpawnPointLocked(anchor, 42.0, 120.0, 36.0)
	u := r.spawnUnitLocked(practicePlayerSeat, unitClass, pos, runtimeSquadID, 1, true, "wedge", "nearest_threat", 0)
	if u == nil {
		return
	}
	u.PracticeSlotIdx = 0
	u.PracticeSpawnPos = pos
	u.ManualControl = true
	r.hydratePracticeUnitPilotLocked(u, pilotID)
	r.refillPracticeUnitVitalsLocked(u)

	ps.ControlledEntityID = u.SeqID
	ps.SquadSlotEntityIDs[0] = u.SeqID
	ps.SquadSlotCount = 1
}

func (r *ArenaRoom) spawnPracticeSquadLocked(
	ps *PracticeState,
	cfg PracticeRoomConfig,
	resolvedLoadout *models.SPAPlayerLoadout,
	anchor Vec2,
) {
	slots := cfg.SquadSlots
	if len(slots) == 0 && resolvedLoadout != nil {
		for _, sq := range resolvedLoadout.Squads {
			if len(sq.Units) == 0 {
				continue
			}
			for i, cls := range sq.Units {
				if i >= 5 {
					break
				}
				var pid string
				if i < len(sq.PilotIDs) && sq.PilotIDs[i] > 0 {
					pid = strconv.Itoa(sq.PilotIDs[i])
				}
				slots = append(slots, PracticeSlotSpec{
					UnitTemplateID: cls,
					PilotID:        pid,
					SlotIndex:      uint8(i),
				})
			}
			break
		}
	}
	if len(slots) == 0 {
		fallback := r.resolvePracticeUnitClassLocked(cfg.SoloUnitTemplateID)
		if fallback != "" {
			slots = []PracticeSlotSpec{{UnitTemplateID: fallback, SlotIndex: 0}}
		}
	}
	if len(slots) > 5 {
		slots = slots[:5]
	}

	runtimeSquadID := r.nextRuntimeGroupID()
	ps.ActiveSquadID = runtimeSquadID
	ps.SquadSlotCount = len(slots)

	initIdx := int(cfg.InitialControlSlotIdx)
	if initIdx < 0 || initIdx >= len(slots) {
		initIdx = 0
	}

	cx, cy := r.world.ArenaWidth*0.5, r.world.ArenaHeight*0.5
	heading := math.Atan2(cy-anchor.Y, cx-anchor.X)
	perpX, perpY := -math.Sin(heading), math.Cos(heading)
	fwdX, fwdY := math.Cos(heading), math.Sin(heading)

	spawned := make([]*Unit, 0, len(slots))
	wingOffset := 1
	for i, slot := range slots {
		cls := r.resolvePracticeUnitClassLocked(slot.UnitTemplateID)
		if cls == "" {
			continue
		}
		isLeader := i == initIdx
		offset := 0
		if !isLeader {
			offset = wingOffset
			wingOffset++
		}
		// Spread ships cleanly in a compact wedge around anchor
		lateral := (float64(i) - float64(len(slots)-1)*0.5) * 76.0
		back := math.Abs(lateral) * 0.35
		rawPos := Vec2{
			X: anchor.X + perpX*lateral - fwdX*back,
			Y: anchor.Y + perpY*lateral - fwdY*back,
		}
		pos := r.findNearestSafeSpawnPointLocked(rawPos, 36.0, 100.0, 24.0)
		u := r.spawnUnitLocked(practicePlayerSeat, cls, pos, runtimeSquadID, 1, isLeader, "wedge", ps.ActiveSquadDoctrine, offset)
		if u == nil {
			continue
		}
		u.DockID = 1
		u.PracticeSlotIdx = i
		u.PracticeSpawnPos = pos
		u.Brain.PilotID = parsePilotIDString(slot.PilotID)
		u.CosmeticResolved = false
		if i == initIdx {
			u.ManualControl = true
			ps.ControlledEntityID = u.SeqID
		}
		ps.SquadSlotEntityIDs[i] = u.SeqID
		spawned = append(spawned, u)
	}

	if len(spawned) > 0 {
		// Hydrate full 5-layer pilot brains + cosmetics across the squad
		r.rehydrateSeatEchelonsLocked(practicePlayerSeat)
		for _, u := range spawned {
			// If a Grand Admiral was slotted into a practice squad ship, apply their perks cleanly
			if u.Brain.PilotID > 0 {
				if pilot, ok := r.config.PilotCatalog.PilotsByID[u.Brain.PilotID]; ok {
					if rank, hasRank := r.config.PilotCatalog.RanksBySlug[pilot.RankSlug]; hasRank && isFlagshipOnlyRank(rank) {
						HydrateFlagshipGrandAdmiral(u, &r.config.PilotCatalog)
					}
				}
			}
			resolveUnitCosmeticsCached(u, &r.seats)
			r.refillPracticeUnitVitalsLocked(u)
		}
		// Squad Lead Override when enforce_chain_of_command == false:
		// player acts as Squad Lead and unlocks all 8 map-driven doctrines regardless of officer ranks.
		if !ps.EnforceChainOfCommand {
			r.applyPracticeSquadDoctrineLocked(ps.ActiveSquadDoctrine)
		}
	}
}

func (r *ArenaRoom) spawnPracticeFullFleetLocked(
	ps *PracticeState,
	cfg PracticeRoomConfig,
	resolvedLoadout *models.SPAPlayerLoadout,
	resolvedSlot uint8,
	anchor Vec2,
) {
	s := &r.seats[practicePlayerSeat]
	if resolvedLoadout != nil {
		s.Loadout = *resolvedLoadout
		s.LoadoutSlot = resolvedSlot
		s.FlagshipPilotID = resolvedLoadout.FlagshipPilotID
		s.MinDeployCost = r.computeSeatMinDeployCostLocked(s.Loadout)
	}

	mode := r.activeGameModeLocked()
	rules := r.effectiveRulesLocked(mode)
	flag := r.spawnFlagshipForSeatLocked(practicePlayerSeat, anchor, rules)
	if flag != nil {
		s.BaseUnitID = flag.ID
		s.BaseAlive = true
		flag.PracticeSlotIdx = -1
		flag.PracticeSpawnPos = anchor
		// Default FULL_FLEET starts in RTS command view (initial_control_slot_idx == -1).
		// If explicitly >= 0, start with direct Flagship control.
		if cfg.InitialControlSlotIdx >= 0 {
			flag.ManualControl = true
			ps.ControlledEntityID = flag.SeqID
		} else {
			flag.ManualControl = false
			ps.ControlledEntityID = 0
		}
	}
}

// HandlePracticeCommandLocked applies a live PracticeCommand WebSocket mutation.
func (r *ArenaRoom) HandlePracticeCommandLocked(
	playerID int,
	username string,
	cmd PracticeCommand,
	swapLoadout *models.SPAPlayerLoadout,
	swapSlot uint8,
) {
	if !r.IsPracticeModeLocked() {
		return
	}
	ps := r.ensurePracticeStateLocked()

	switch cmd.Action {
	case SpacePiratesArena.PracticeActionSPAWN_WAVE:
		r.spawnPracticeWaveLocked(cmd.Wave)

	case SpacePiratesArena.PracticeActionCLEAR_ENEMIES:
		r.clearPracticeEnemiesLocked()

	case SpacePiratesArena.PracticeActionSET_SURVIVAL_MODE:
		ps.SurvivalMode = cmd.SurvivalMode
		r.stateDirty = true

	case SpacePiratesArena.PracticeActionSET_SURVIVAL_SCOPE:
		ps.SurvivalScope = cmd.SurvivalScope
		r.stateDirty = true

	case SpacePiratesArena.PracticeActionSET_INF_AMMO:
		ps.InfAmmo = cmd.FlagValue
		r.stateDirty = true

	case SpacePiratesArena.PracticeActionTOGGLE_AI_FREEZE:
		ps.AIFrozen = cmd.FlagValue
		if ps.AIFrozen {
			for _, u := range r.units {
				if u != nil && !u.IsDestroyed && u.SeatIndex == practiceEnemySeat {
					u.Vel = Vec2{}
					u.IsFiring = false
					u.AIState = "FROZEN"
				}
			}
		}
		r.stateDirty = true

	case SpacePiratesArena.PracticeActionTOGGLE_WAVE_LOOP:
		ps.WaveLoopEnabled = cmd.FlagValue
		if !ps.WaveLoopEnabled {
			ps.WaveLoopRespawnTick = 0
		}
		r.stateDirty = true

	case SpacePiratesArena.PracticeActionTOGGLE_DEPLOY_CAP:
		ps.DeployCapUncapped = cmd.FlagValue
		r.markStaticDirtyLocked()

	case SpacePiratesArena.PracticeActionRESET_PLAYER:
		r.resetPracticePlayerLocked()

	case SpacePiratesArena.PracticeActionSWAP_CONTROLLED_ENTITY:
		r.swapPracticeControlledEntityLocked(cmd.TargetEntity)

	case SpacePiratesArena.PracticeActionRELEASE_DIRECT_CONTROL:
		r.releasePracticeDirectControlLocked()

	case SpacePiratesArena.PracticeActionSWAP_LOADOUT:
		if cmd.RoomConfig != nil {
			r.InitPracticeLocked(playerID, username, *cmd.RoomConfig, swapLoadout, swapSlot, true)
		}

	case SpacePiratesArena.PracticeActionSET_SQUAD_DOCTRINE:
		r.applyPracticeSquadDoctrineLocked(cmd.Doctrine)
	}
}

func (r *ArenaRoom) swapPracticeControlledEntityLocked(targetEntityID uint32) {
	ps := r.practice
	if ps == nil || targetEntityID == 0 {
		return
	}
	var target *Unit
	for _, u := range r.units {
		if u != nil && !u.IsDestroyed && u.SeatIndex == practicePlayerSeat && u.SeqID == targetEntityID {
			target = u
			break
		}
	}
	if target == nil {
		return
	}
	// Clear ManualControl on all previously controlled units so they immediately resume
	// their slotted pilot AI or set-and-forget base loop under the active squad doctrine.
	for _, u := range r.units {
		if u != nil && u.SeatIndex == practicePlayerSeat && u.ManualControl {
			u.ManualControl = false
			u.IsFiring = false
		}
	}
	target.ManualControl = true
	ps.ControlledEntityID = target.SeqID
	// In SQUAD mode with Squad Lead override, make the piloted ship the squad anchor leader
	if ps.DeployScope == SpacePiratesArena.PracticeDeployScopeSQUAD && !ps.EnforceChainOfCommand && target.SquadID == ps.ActiveSquadID {
		wingSlot := 1
		for _, u := range r.units {
			if u == nil || u.IsDestroyed || u.SeatIndex != practicePlayerSeat || u.SquadID != ps.ActiveSquadID {
				continue
			}
			if u.SeqID == target.SeqID {
				u.IsSquadLeader = true
				u.SlotOffset = 0
				u.Reforming = false
			} else {
				u.IsSquadLeader = false
				u.SlotOffset = wingSlot
				wingSlot++
			}
		}
	}
	r.stateDirty = true
}

func (r *ArenaRoom) releasePracticeDirectControlLocked() {
	ps := r.practice
	if ps == nil {
		return
	}
	for _, u := range r.units {
		if u != nil && u.SeatIndex == practicePlayerSeat && u.ManualControl {
			u.ManualControl = false
			u.IsFiring = false
		}
	}
	ps.ControlledEntityID = 0
	s := &r.seats[practicePlayerSeat]
	s.ManualMoveForward = 0
	s.ManualMoveStrafe = 0
	s.ManualFire = false
	r.stateDirty = true
}

func (r *ArenaRoom) refillPracticeUnitVitalsLocked(u *Unit) {
	if u == nil {
		return
	}
	if u.UnifiedVitals {
		u.UnifiedShield = u.ShieldBase
		u.UnifiedHull = u.HullBase
	} else {
		u.Shields = NewUniformVitals(u.ShieldBase)
		u.Hull = NewUniformVitals(u.HullBase)
	}
	if u.ChassisBase.MaxAmmo > 0 {
		u.AmmoRemaining = u.ChassisBase.MaxAmmo
	} else if u.BakedBase.MaxAmmo > 0 {
		u.AmmoRemaining = u.BakedBase.MaxAmmo
	}
	u.Cooldown = 0
	u.SustainedFireTicks = 0
	u.ThermalCoolTicks = 0
	u.AblativeRemaining = math.Max(0, u.ExtendedStats.AblativePlatingDurability)
	if u.RepairSupplyMax > 0 {
		u.RepairSupply = u.RepairSupplyMax
	}
	for i := 0; i < u.Skills.Count; i++ {
		u.Skills.Slots[i].CooldownRemaining = 0
		u.Skills.Slots[i].HasTriggered = false
	}
}

func (r *ArenaRoom) resetPracticePlayerLocked() {
	ps := r.practice
	if ps == nil {
		return
	}
	// Restore controlled entity, or entire active squad in SQUAD scope / all friendlies if ALL_FRIENDLY
	for _, u := range r.units {
		if u == nil || u.IsDestroyed || u.SeatIndex != practicePlayerSeat {
			continue
		}
		if ps.DeployScope == SpacePiratesArena.PracticeDeployScopeSQUAD ||
			ps.SurvivalScope == SpacePiratesArena.PracticeSurvivalScopeALL_FRIENDLY ||
			u.ManualControl ||
			(ps.ControlledEntityID != 0 && u.SeqID == ps.ControlledEntityID) ||
			(ps.ControlledEntityID == 0 && u.IsBase) {
			r.refillPracticeUnitVitalsLocked(u)
		}
	}
	// Refill FULL_FLEET capital meter so player can immediately test deployments again
	s := &r.seats[practicePlayerSeat]
	if s.ResourceMax > 0 {
		s.ResourceCurrent = s.ResourceMax
	}
	s.DeployCooldown = 0
	r.stateDirty = true
}

// applyPracticeSquadDoctrineLocked sets one of the 8 map-driven squad doctrines on the Practice squad.
// When enforce_chain_of_command == false, player acts as Squad Lead and overrides officer macro/targeting.
func (r *ArenaRoom) applyPracticeSquadDoctrineLocked(doctrineRaw string) {
	ps := r.practice
	if ps == nil {
		return
	}
	doc := strings.TrimSpace(doctrineRaw)
	if doc == "" {
		doc = "nearest_threat"
	}
	// When strict chain-of-command is enforced, officer AI brains remain authoritative.
	if ps.EnforceChainOfCommand && ps.DeployScope == SpacePiratesArena.PracticeDeployScopeSQUAD {
		return
	}
	ps.ActiveSquadDoctrine = doc

	targetRef := ""
	switch doc {
	case "base_defense", "defend_ally_base":
		doc = "base"
		targetRef = "ally"
	case "assault_base", "attack_enemy_base":
		doc = "base"
		targetRef = "enemy"
	case "escort_harvesters", "defend_ally_harvesters":
		doc = "harvester_escort"
	case "raid_harvesters", "attack_enemy_harvesters":
		doc = "harvester_hunter"
	case "hunt_cargo":
		doc = "cargo_hunter"
	case "defend_flagship":
		doc = "defend_ally_flagship"
	case "assault_flagship":
		doc = "flagship"
	case "skirmish_seek", "skirmish_nearest":
		doc = "nearest_threat"
	}

	for _, u := range r.units {
		if u == nil || u.IsDestroyed || u.IsBase || u.SeatIndex != practicePlayerSeat {
			continue
		}
		if ps.ActiveSquadID > 0 && u.SquadID != ps.ActiveSquadID {
			continue
		}
		u.Doctrine = doc
		u.DoctrineTargetRef = targetRef
		u.CachedTargetID = ""
		u.NextTargetEvalTick = 0
		// Unlock brain macro/targeting degradation under Squad Lead override so AI wingmen execute the order
		u.Brain.MacroDegraded = false
		u.Brain.TargetingDegraded = false
		switch doc {
		case "base":
			if targetRef == "ally" {
				u.Brain.MacroObjective = "defend_ally_base"
				u.Brain.TargetPriority = "ally_base_defense"
			} else {
				u.Brain.MacroObjective = "attack_enemy_base"
				u.Brain.TargetPriority = "enemy_base"
			}
		case "defend_ally_flagship":
			u.Brain.MacroObjective = "defend_ally_flagship"
			u.Brain.TargetPriority = "nearest_threat"
		case "flagship":
			u.Brain.MacroObjective = "attack_enemy_flagship"
			u.Brain.TargetPriority = "flagship"
		case "harvester_escort":
			u.Brain.MacroObjective = "defend_ally_harvesters"
			u.Brain.TargetPriority = "ally_harvester_escort"
		case "harvester_hunter":
			u.Brain.MacroObjective = "attack_enemy_harvesters"
			u.Brain.TargetPriority = "harvesters"
		case "cargo_hunter":
			u.Brain.MacroObjective = "cargo_raid"
			u.Brain.TargetPriority = "cargo_carriers"
		case "map_control":
			u.Brain.MacroObjective = "map_control"
			u.Brain.TargetPriority = "nearest_threat"
		default:
			u.Brain.MacroObjective = "skirmish"
			u.Brain.TargetPriority = "nearest_threat"
		}
	}
	r.stateDirty = true
}

// isUnitCoveredByPracticeSurvivalLocked returns true when SurvivalMode applies to u.
func (r *ArenaRoom) isUnitCoveredByPracticeSurvivalLocked(u *Unit) bool {
	ps := r.practice
	if ps == nil || u == nil || u.SeatIndex != practicePlayerSeat {
		return false
	}
	if ps.SurvivalScope == SpacePiratesArena.PracticeSurvivalScopeALL_FRIENDLY {
		return true
	}
	// PLAYER_ONLY: strictly the actively controlled ship (or solo ship)
	if u.ManualControl {
		return true
	}
	if ps.ControlledEntityID != 0 && u.SeqID == ps.ControlledEntityID {
		return true
	}
	if ps.DeployScope == SpacePiratesArena.PracticeDeployScopeSOLO {
		return true
	}
	return false
}

// PracticeApplySurvivalClampLocked enforces INVINCIBLE_FLOOR (>= 1 HP) after damage & shield breaks
// have been calculated so dps_taken and defensive skill triggers stay 100% accurate.
func (r *ArenaRoom) PracticeApplySurvivalClampLocked(u *Unit) {
	if !r.IsPracticeModeLocked() || r.practice == nil {
		return
	}
	if r.practice.SurvivalMode != SpacePiratesArena.PracticeSurvivalModeINVINCIBLE_FLOOR {
		return
	}
	if !r.isUnitCoveredByPracticeSurvivalLocked(u) {
		return
	}
	floorHP := 1.0
	if u.HullBase > 0 && u.HullBase < floorHP {
		floorHP = u.HullBase
	}
	if u.UnifiedVitals {
		if u.UnifiedHull < floorHP {
			u.UnifiedHull = floorHP
		}
	} else {
		if u.Hull.Front < floorHP {
			u.Hull.Front = floorHP
		}
		if u.Hull.Rear < floorHP {
			u.Hull.Rear = floorHP
		}
		if u.Hull.Port < floorHP {
			u.Hull.Port = floorHP
		}
		if u.Hull.Starboard < floorHP {
			u.Hull.Starboard = floorHP
		}
	}
	u.IsDestroyed = false
}

// PracticeOnUnitDestroyedLocked records TTK on enemy kills and schedules 2000ms AUTO_RESPAWN
// for covered friendly units before cleanup deletes them from r.units.
func (r *ArenaRoom) PracticeOnUnitDestroyedLocked(u *Unit) {
	if !r.IsPracticeModeLocked() || r.practice == nil || u == nil {
		return
	}
	ps := r.practice
	if u.SeatIndex == practiceEnemySeat {
		if u.PracticeFirstHitTick > 0 && r.tick >= u.PracticeFirstHitTick {
			ticks := r.tick - u.PracticeFirstHitTick
			ms := uint32(math.Round(float64(ticks) * 1000.0 / float64(TickRateHz)))
			if ms == 0 {
				ms = 1
			}
			ps.LastTTKMs = ms
		}
		return
	}
	if u.SeatIndex != practicePlayerSeat {
		return
	}

	wasManual := u.ManualControl || (ps.ControlledEntityID != 0 && u.SeqID == ps.ControlledEntityID)
	if wasManual {
		ps.ControlledEntityID = 0
	}
	if u.PracticeSlotIdx >= 0 && u.PracticeSlotIdx < 5 && ps.SquadSlotEntityIDs[u.PracticeSlotIdx] == u.SeqID {
		ps.SquadSlotEntityIDs[u.PracticeSlotIdx] = 0
	}

	if ps.SurvivalMode == SpacePiratesArena.PracticeSurvivalModeAUTO_RESPAWN && r.isUnitCoveredByPracticeSurvivalLocked(u) {
		spawnPos := u.PracticeSpawnPos
		if spawnPos.X == 0 && spawnPos.Y == 0 {
			spawnPos = r.seats[practicePlayerSeat].SpawnPos
		}
		ps.PendingRespawns = append(ps.PendingRespawns, PracticePendingRespawn{
			RespawnAtTick:     r.tick + practiceAutoRespawnTicks,
			UnitClass:         u.UnitType,
			PilotID:           u.Brain.PilotID,
			SlotIdx:           u.PracticeSlotIdx,
			SquadID:           u.SquadID,
			BattalionID:       u.BattalionID,
			DockID:            u.DockID,
			IsLeader:          u.IsSquadLeader,
			IsFlagship:        u.IsBase && u.UnitType == "flagship",
			Formation:         u.Formation,
			Doctrine:          u.Doctrine,
			DoctrineTargetRef: u.DoctrineTargetRef,
			SlotOffset:        u.SlotOffset,
			WasManualControl:  wasManual,
			SpawnPos:          spawnPos,
		})
	}
}

// StepPracticeLocked advances Practice Mode timers (respawns, wave loop, 5s telemetry ring).
func (r *ArenaRoom) StepPracticeLocked() {
	if !r.IsPracticeModeLocked() || r.practice == nil {
		return
	}
	ps := r.practice
	r.advancePracticeTelemetryRingLocked()

	// 1. Process 2000ms AUTO_RESPAWN queue
	if len(ps.PendingRespawns) > 0 {
		remaining := ps.PendingRespawns[:0]
		rehydrateNeeded := false
		for _, pr := range ps.PendingRespawns {
			if r.tick < pr.RespawnAtTick {
				remaining = append(remaining, pr)
				continue
			}
			pos := r.findNearestSafeSpawnPointLocked(pr.SpawnPos, 42.0, 100.0, 28.0)
			var u *Unit
			if pr.IsFlagship {
				rules := r.effectiveRulesLocked(r.activeGameModeLocked())
				u = r.spawnFlagshipForSeatLocked(practicePlayerSeat, pos, rules)
				if u != nil {
					r.seats[practicePlayerSeat].BaseUnitID = u.ID
					r.seats[practicePlayerSeat].BaseAlive = true
				}
			} else {
				u = r.spawnUnitLocked(practicePlayerSeat, pr.UnitClass, pos, pr.SquadID, pr.BattalionID, pr.IsLeader, pr.Formation, pr.Doctrine, pr.SlotOffset)
			}
			if u == nil {
				continue
			}
			u.DockID = pr.DockID
			u.DoctrineTargetRef = pr.DoctrineTargetRef
			u.PracticeSlotIdx = pr.SlotIdx
			u.PracticeSpawnPos = pr.SpawnPos
			if pr.PilotID > 0 && !pr.IsFlagship {
				u.Brain.PilotID = pr.PilotID
				u.CosmeticResolved = false
				rehydrateNeeded = true
			}
			if pr.SlotIdx >= 0 && pr.SlotIdx < 5 {
				ps.SquadSlotEntityIDs[pr.SlotIdx] = u.SeqID
			}
			if pr.WasManualControl && ps.ControlledEntityID == 0 {
				u.ManualControl = true
				ps.ControlledEntityID = u.SeqID
			}
			r.refillPracticeUnitVitalsLocked(u)
			r.stateDirty = true
		}
		ps.PendingRespawns = remaining
		if rehydrateNeeded {
			if ps.DeployScope == SpacePiratesArena.PracticeDeployScopeSOLO {
				for _, u := range r.units {
					if u != nil && !u.IsDestroyed && u.SeatIndex == practicePlayerSeat && !u.IsBase {
						r.hydratePracticeUnitPilotLocked(u, u.Brain.PilotID)
						r.refillPracticeUnitVitalsLocked(u)
					}
				}
			} else {
				r.rehydrateSeatEchelonsLocked(practicePlayerSeat)
				for _, u := range r.units {
					if u != nil && !u.IsDestroyed && u.SeatIndex == practicePlayerSeat && !u.IsBase {
						resolveUnitCosmeticsCached(u, &r.seats)
					}
				}
				if !ps.EnforceChainOfCommand && ps.DeployScope == SpacePiratesArena.PracticeDeployScopeSQUAD {
					r.applyPracticeSquadDoctrineLocked(ps.ActiveSquadDoctrine)
				}
			}
		}
	}

	// 2. Count live enemies & run 3000ms Wave Loop countdown
	var enemies uint16
	for _, u := range r.units {
		if u != nil && !u.IsDestroyed && u.SeatIndex == practiceEnemySeat {
			enemies++
		}
	}
	ps.ActiveEnemyCount = enemies

	if ps.WaveLoopEnabled && ps.LastWave != nil {
		if enemies == 0 {
			if ps.WaveLoopRespawnTick == 0 {
				ps.WaveLoopRespawnTick = r.tick + practiceWaveLoopTicks
			} else if r.tick >= ps.WaveLoopRespawnTick {
				ps.WaveLoopRespawnTick = 0
				waveCopy := *ps.LastWave
				r.spawnPracticeWaveLocked(&waveCopy)
			}
		} else {
			ps.WaveLoopRespawnTick = 0
		}
	} else {
		ps.WaveLoopRespawnTick = 0
	}

	// 3. Keep FULL_FLEET capital topped up gently if low so sandbox testing never stalls bankrupt
	if ps.DeployScope == SpacePiratesArena.PracticeDeployScopeFULL_FLEET {
		s := &r.seats[practicePlayerSeat]
		if s.ResourceMax > 0 && s.ResourceCurrent < s.ResourceMax {
			s.ResourceCurrent = s.ResourceMax
		}
	}
}

// PracticeEffectiveMaxUnitsLocked returns the active unit cap for Practice Mode
// (honoring TOGGLE_DEPLOY_CAP to lift the 15-unit cap in FULL_FLEET).
func (r *ArenaRoom) PracticeEffectiveMaxUnitsLocked(defaultCap int) int {
	if r.IsPracticeModeLocked() && r.practice != nil && r.practice.DeployCapUncapped {
		return practiceUncappedMaxUnits
	}
	return defaultCap
}

// PracticeInfAmmoLocked reports whether Practice Mode infinite ammo is currently enabled.
func (r *ArenaRoom) PracticeInfAmmoLocked() bool {
	return r.IsPracticeModeLocked() && r.practice != nil && r.practice.InfAmmo
}

// BuildPracticeTelemetryLocked projects PracticeState into the FlatBuffers PracticeTelemetrySnapshot.
func (r *ArenaRoom) BuildPracticeTelemetryLocked() *PracticeTelemetrySnapshot {
	if !r.IsPracticeModeLocked() || r.practice == nil {
		return nil
	}
	ps := r.practice
	var sumDealt, sumTaken float64
	for i := 0; i < practiceTelemetryWindowTicks; i++ {
		sumDealt += ps.DmgDealtRing[i]
		sumTaken += ps.DmgTakenRing[i]
	}
	const windowSec = float64(practiceTelemetryWindowTicks) / float64(TickRateHz) // 5.0s
	dpsDealt := float32(sumDealt / windowSec)
	dpsTaken := float32(sumTaken / windowSec)

	var acc float32
	if ps.ShotsFired > 0 {
		acc = float32(math.Min(100.0, (float64(ps.ShotsHit)*100.0)/float64(ps.ShotsFired)))
	}

	var loopMs uint16
	if ps.WaveLoopEnabled && ps.WaveLoopRespawnTick > r.tick {
		remTicks := ps.WaveLoopRespawnTick - r.tick
		ms := uint64(math.Round(float64(remTicks) * 1000.0 / float64(TickRateHz)))
		if ms > 65535 {
			ms = 65535
		}
		loopMs = uint16(ms)
	}

	return &PracticeTelemetrySnapshot{
		DPSDealt:              dpsDealt,
		DPSTaken:              dpsTaken,
		HitAccuracyPct:        acc,
		LastTTKMs:             ps.LastTTKMs,
		ActiveEnemyCount:      ps.ActiveEnemyCount,
		WaveLoopCountdownMs:   loopMs,
		DeployScope:           ps.DeployScope,
		SurvivalMode:          ps.SurvivalMode,
		SurvivalScope:         ps.SurvivalScope,
		InfAmmo:               ps.InfAmmo,
		AIFrozen:              ps.AIFrozen,
		WaveLoopEnabled:       ps.WaveLoopEnabled,
		DeployCapUncapped:     ps.DeployCapUncapped,
		EnforceChainOfCommand: ps.EnforceChainOfCommand,
		ControlledEntityID:    ps.ControlledEntityID,
		ActiveSquadDoctrine:   ps.ActiveSquadDoctrine,
		SquadSlotEntityIDs:    ps.SquadSlotEntityIDs,
		SquadSlotCount:        ps.SquadSlotCount,
	}
}
