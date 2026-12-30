package spacePiratesArena

import (
	"log"
	"math"
	"strconv"
	"strings"

	"space-pirates-arena-server/internal/game/spacePiratesArena/practice"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

const (
	// ModePractice identifies isolated single-player Practice Mode rooms.
	ModePractice = practice.ModePractice

	practicePlayerSeat int8 = practice.PlayerSeat
	practiceEnemySeat  int8 = practice.EnemySeat
	practiceGuestSeat  int8 = practice.GuestSeat
)

func practiceTickToMs(tick uint64) int64 {
	return int64(math.Round(float64(tick) * 1000.0 / float64(TickRateHz)))
}

// IsPracticeModeLocked reports whether this room is running isolated Practice Mode.
func (r *ArenaRoom) IsPracticeModeLocked() bool {
	return r.matchMode == ModePractice
}

func (r *ArenaRoom) ensurePracticeCtrlLocked() *practice.Controller {
	if r.practiceCtrl == nil {
		r.practiceCtrl = practice.NewController()
	}
	return r.practiceCtrl
}

// InitPracticeLocked initializes (or re-initializes via SWAP_LOADOUT) a Practice Mode room
// without touching matchmaking, ready checks, economy/wallet tables, or match history.
// Any PostgreSQL loadout/map fetch MUST occur outside the room lock before calling InitPracticeWithWorldLocked.
func (r *ArenaRoom) InitPracticeLocked(
	playerID int,
	username string,
	cfg PracticeRoomConfig,
	resolvedLoadout *models.SPAPlayerLoadout,
	resolvedSlot uint8,
	preserveSimToggles bool,
) {
	r.InitPracticeWithWorldLocked(playerID, username, cfg, resolvedLoadout, resolvedSlot, preserveSimToggles, 0, nil)
}

// InitPracticeWithWorldLocked initializes a Practice Mode room using an optional pre-hydrated
// WorldState built outside r.mu so map switches never run PostgreSQL queries under the 60Hz tick lock.
func (r *ArenaRoom) InitPracticeWithWorldLocked(
	playerID int,
	username string,
	cfg PracticeRoomConfig,
	resolvedLoadout *models.SPAPlayerLoadout,
	resolvedSlot uint8,
	preserveSimToggles bool,
	prebuiltMapID int,
	prebuiltWorld *WorldState,
) {
	ctrl := r.ensurePracticeCtrlLocked()

	// Preserve any currently connected Guest in Seat 2 across Host loadout/map/config reloads.
	var prevGuestClient *arenaClient
	var prevGuestPlayerID int
	var prevGuestUsername string
	var prevGuestUnitClass string
	var prevGuestPilotID int
	if r.seats[practiceGuestSeat].Occupied &&
		r.seats[practiceGuestSeat].Kind == SpacePiratesArena.SeatKindHuman &&
		r.seatConn[practiceGuestSeat] != nil {
		prevGuestClient = r.seatConn[practiceGuestSeat]
		prevGuestPlayerID = r.seats[practiceGuestSeat].PlayerID
		prevGuestUsername = r.seats[practiceGuestSeat].Username
		prevGuestUnitClass = ctrl.GuestUnitClass
		prevGuestPilotID = ctrl.GuestPilotID
		for _, u := range r.units {
			if u != nil && !u.IsDestroyed && u.SeatIndex == practiceGuestSeat {
				prevGuestUnitClass = u.UnitType
				prevGuestPilotID = u.Brain.PilotID
				break
			}
		}
	}

	// Optional map switch (supports both Arena and Theatre maps from Universal Map Builder)
	if parsedMapID, err := strconv.Atoi(strings.TrimSpace(cfg.MapID)); err == nil && parsedMapID > 0 && parsedMapID != r.mapID {
		r.mapID = parsedMapID
		if prebuiltWorld != nil && prebuiltMapID == parsedMapID {
			r.world = prebuiltWorld
		} else {
			r.world = NewWorldStateForArenaMap(parsedMapID, r.config.Ruleset.ArenaWidth, r.config.Ruleset.ArenaHeight, r.config.Resources)
		}
		r.broadcastEnvIDs = make(map[uint32]bool, 24)
	}

	// Clear live combat world cleanly
	r.units = make(map[string]*Unit, 128)
	r.projectiles = r.projectiles[:0]
	r.activeBeams = r.activeBeams[:0]
	r.fxEvents = r.fxEvents[:0]
	r.world.CargoDrops = r.world.CargoDrops[:0]
	r.world.Fields = r.world.Fields[:0]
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

	// Reset controller state
	ctrl.ResetForInit(cfg, r.world.ArenaWidth, r.world.ArenaHeight, practiceTickToMs(r.tick), preserveSimToggles)

	// Compute friendly spawn anchor (safe position on the left/player side of the map)
	tuning := models.NormalizeSPATuningConfig(r.config.Ruleset.Tuning)
	anchors := r.world.ResolveSeatAnchors(tuning.CornerBaseMargin)
	playerAnchor := r.findNearestSafeSpawnPointLocked(anchors[practicePlayerSeat], 64.0, 140.0, 48.0)
	enemyAnchor := r.findNearestSafeSpawnPointLocked(anchors[practiceEnemySeat], 64.0, 140.0, 48.0)
	p0.SpawnPos = playerAnchor
	p0.HasSpawnPos = true
	e1.SpawnPos = enemyAnchor
	e1.HasSpawnPos = true
	ctrl.SetPlayerFocus(practice.Point{X: playerAnchor.X, Y: playerAnchor.Y})

	// Transition immediately to Active (bypass lobby ready-check & countdown)
	r.phase = SpacePiratesArena.MatchPhaseActive
	r.matchStartTick = r.tick

	switch cfg.DeployScope {
	case SpacePiratesArena.PracticeDeployScopeSOLO:
		r.spawnPracticeSoloLocked(ctrl, cfg, playerAnchor)
	case SpacePiratesArena.PracticeDeployScopeSQUAD:
		r.spawnPracticeSquadLocked(ctrl, cfg, resolvedLoadout, playerAnchor)
	case SpacePiratesArena.PracticeDeployScopeFULL_FLEET:
		r.spawnPracticeFullFleetLocked(ctrl, cfg, resolvedLoadout, resolvedSlot, playerAnchor)
	default:
		r.spawnPracticeSoloLocked(ctrl, cfg, playerAnchor)
	}

	if prevGuestClient != nil {
		g2 := &r.seats[practiceGuestSeat]
		g2.SeatIndex = practiceGuestSeat
		g2.Kind = SpacePiratesArena.SeatKindHuman
		g2.Occupied = true
		g2.PlayerID = prevGuestPlayerID
		g2.Username = prevGuestUsername
		g2.TeamID = 2
		g2.IsReady = true
		g2.BaseAlive = true
		g2.Eliminated = false
		g2.ResourceMax = 5000
		g2.ResourceCurrent = 5000
		g2.FlagshipNavMode = SpacePiratesArena.FlagshipNavModeHold
		g2.SpawnPos = enemyAnchor
		g2.HasSpawnPos = true
		r.seatConn[practiceGuestSeat] = prevGuestClient
		r.spawnPracticeGuestUnitLocked(prevGuestUnitClass, prevGuestPilotID)
	}

	r.markStaticDirtyLocked()
	log.Printf("🎯 Practice[%s] initialized (player=%d, scope=%d, map=%d, controlled=%d, chain=%v)",
		r.roomID, playerID, cfg.DeployScope, r.mapID, ctrl.ControlledEntityID, ctrl.EnforceChainOfCommand)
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

func (r *ArenaRoom) hydratePracticeUnitPilotLocked(u *Unit, pilotID int) {
	if u == nil {
		return
	}
	u.Brain.PilotID = pilotID
	u.CosmeticResolved = false
	if pilotID > 0 {
		if pilot, ok := r.config.PilotCatalog.PilotsByID[pilotID]; ok {
			if rank, hasRank := r.config.PilotCatalog.RanksBySlug[pilot.RankSlug]; hasRank && isFlagshipOnlyRank(rank) {
				HydrateFlagshipFleetCommander(u, &r.config.PilotCatalog)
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

func (r *ArenaRoom) spawnPracticeSoloLocked(ctrl *practice.Controller, cfg PracticeRoomConfig, anchor Vec2) {
	unitClass := r.resolvePracticeUnitClassLocked(cfg.SoloUnitTemplateID)
	if unitClass == "" {
		return
	}
	pilotID := practice.ParsePilotID(cfg.SoloPilotID)
	runtimeSquadID := r.nextRuntimeGroupID()
	ctrl.ActiveSquadID = runtimeSquadID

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

	ctrl.SetControlledEntity(u.SeqID)
	ctrl.SetSquadSlot(0, u.SeqID)
	ctrl.SquadSlotCount = 1
}

func (r *ArenaRoom) practiceGuestSpawnPosLocked() Vec2 {
	if r.seats[practiceGuestSeat].HasSpawnPos {
		return r.seats[practiceGuestSeat].SpawnPos
	}
	if r.seats[practiceEnemySeat].HasSpawnPos {
		return r.seats[practiceEnemySeat].SpawnPos
	}
	tuning := models.NormalizeSPATuningConfig(r.config.Ruleset.Tuning)
	anchors := r.world.ResolveSeatAnchors(tuning.CornerBaseMargin)
	return r.findNearestSafeSpawnPointLocked(anchors[practiceEnemySeat], 64.0, 140.0, 48.0)
}

func (r *ArenaRoom) clearPracticeGuestUnitsLocked() {
	for id, u := range r.units {
		if u != nil && u.SeatIndex == practiceGuestSeat {
			delete(r.units, id)
		}
	}
	aliveProjs := r.projectiles[:0]
	for _, p := range r.projectiles {
		if p != nil && p.SeatIndex != practiceGuestSeat {
			aliveProjs = append(aliveProjs, p)
		}
	}
	r.projectiles = aliveProjs
	if r.world != nil && len(r.world.Fields) > 0 {
		aliveFields := r.world.Fields[:0]
		for _, f := range r.world.Fields {
			if f != nil && f.SeatIndex != practiceGuestSeat {
				aliveFields = append(aliveFields, f)
			}
		}
		r.world.Fields = aliveFields
	}
	if r.practiceCtrl != nil {
		r.practiceCtrl.ClearPendingRespawnsForSeat(practiceGuestSeat)
	}
}

func (r *ArenaRoom) spawnPracticeGuestUnitLocked(unitClass string, pilotID int) *Unit {
	ctrl := r.ensurePracticeCtrlLocked()
	req := strings.TrimSpace(unitClass)
	if req == "" {
		req = strings.TrimSpace(ctrl.GuestUnitClass)
	}
	if req == "" {
		req = strings.TrimSpace(ctrl.Config.SoloUnitTemplateID)
	}
	cls := r.resolvePracticeUnitClassLocked(req)
	if cls == "" {
		return nil
	}
	anchor := r.practiceGuestSpawnPosLocked()
	r.seats[practiceGuestSeat].SpawnPos = anchor
	r.seats[practiceGuestSeat].HasSpawnPos = true

	pos := r.findNearestSafeSpawnPointLocked(anchor, 42.0, 120.0, 36.0)
	runtimeSquadID := r.nextRuntimeGroupID()
	u := r.spawnUnitLocked(practiceGuestSeat, cls, pos, runtimeSquadID, 1, true, "wedge", "nearest_threat", 0)
	if u == nil {
		return nil
	}
	u.PracticeSlotIdx = -1
	u.PracticeSpawnPos = anchor
	u.ManualControl = true
	if r.seats[practicePlayerSeat].HasSpawnPos {
		pAnchor := r.seats[practicePlayerSeat].SpawnPos
		u.Angle = math.Atan2(pAnchor.Y-pos.Y, pAnchor.X-pos.X)
	}
	r.hydratePracticeUnitPilotLocked(u, pilotID)
	r.refillPracticeUnitVitalsLocked(u)

	g2 := &r.seats[practiceGuestSeat]
	g2.ManualHasAim = false
	g2.ManualFire = false

	ctrl.GuestUnitClass = cls
	ctrl.GuestPilotID = pilotID
	return u
}

// seatPracticeGuestLocked seats a non-host human player into Seat 2 (Team 2) of an active Practice room.
func (r *ArenaRoom) seatPracticeGuestLocked(client *arenaClient) bool {
	if !r.IsPracticeModeLocked() || client == nil || client.authPlayerID <= 0 {
		return false
	}
	ctrl := r.ensurePracticeCtrlLocked()
	g2 := &r.seats[practiceGuestSeat]
	if g2.Occupied && g2.Kind == SpacePiratesArena.SeatKindHuman &&
		g2.PlayerID != client.authPlayerID && r.seatConn[practiceGuestSeat] != nil {
		return false
	}

	g2.SeatIndex = practiceGuestSeat
	g2.Kind = SpacePiratesArena.SeatKindHuman
	g2.Occupied = true
	g2.PlayerID = client.authPlayerID
	g2.Username = client.authUsername
	g2.TeamID = 2
	g2.IsReady = true
	g2.BaseAlive = true
	g2.Eliminated = false
	g2.ResourceMax = 5000
	g2.ResourceCurrent = 5000
	g2.FlagshipNavMode = SpacePiratesArena.FlagshipNavModeHold
	anchor := r.practiceGuestSpawnPosLocked()
	g2.SpawnPos = anchor
	g2.HasSpawnPos = true
	r.seatConn[practiceGuestSeat] = client

	hasLiveShip := false
	for _, u := range r.units {
		if u != nil && !u.IsDestroyed && u.SeatIndex == practiceGuestSeat {
			u.ManualControl = true
			hasLiveShip = true
			break
		}
	}
	if !hasLiveShip {
		r.spawnPracticeGuestUnitLocked(ctrl.GuestUnitClass, ctrl.GuestPilotID)
	}
	r.markStaticDirtyLocked()
	log.Printf("🤝 Practice[%s] seated guest %s (player=%d) into Seat %d",
		r.roomID, client.authUsername, client.authPlayerID, practiceGuestSeat)
	return true
}

// vacatePracticeGuestLocked removes Seat 2's guest ship and closes Seat 2 without affecting Host's room.
func (r *ArenaRoom) vacatePracticeGuestLocked(client *arenaClient) {
	if !r.IsPracticeModeLocked() || client == nil {
		return
	}
	g2 := &r.seats[practiceGuestSeat]
	if r.seatConn[practiceGuestSeat] != client && (!g2.Occupied || g2.PlayerID != client.authPlayerID) {
		return
	}
	r.clearPracticeGuestUnitsLocked()
	r.seats[practiceGuestSeat] = Seat{
		SeatIndex: practiceGuestSeat,
		Kind:      SpacePiratesArena.SeatKindClosed,
	}
	r.seatConn[practiceGuestSeat] = nil
	if r.practiceCtrl != nil {
		r.practiceCtrl.GuestUnitClass = ""
		r.practiceCtrl.GuestPilotID = 0
	}
	r.markStaticDirtyLocked()
	log.Printf("👋 Practice[%s] guest %s (player=%d) left Seat %d",
		r.roomID, client.authUsername, client.authPlayerID, practiceGuestSeat)
}

// swapPracticeGuestUnitLocked replaces Seat 2's ship with unitClass/pilotID without touching Seat 0.
func (r *ArenaRoom) swapPracticeGuestUnitLocked(unitClass string, pilotID int) {
	if !r.IsPracticeModeLocked() || !r.seats[practiceGuestSeat].Occupied ||
		r.seats[practiceGuestSeat].Kind != SpacePiratesArena.SeatKindHuman {
		return
	}
	r.clearPracticeGuestUnitsLocked()
	r.spawnPracticeGuestUnitLocked(unitClass, pilotID)
	r.stateDirty = true
}

// resetPracticeGuestLocked refills Seat 2's vitals/ammo/cooldowns (or respawns immediately if destroyed) without touching Seat 0.
func (r *ArenaRoom) resetPracticeGuestLocked() {
	if !r.IsPracticeModeLocked() || !r.seats[practiceGuestSeat].Occupied ||
		r.seats[practiceGuestSeat].Kind != SpacePiratesArena.SeatKindHuman {
		return
	}
	refilled := false
	for _, u := range r.units {
		if u != nil && !u.IsDestroyed && u.SeatIndex == practiceGuestSeat {
			r.refillPracticeUnitVitalsLocked(u)
			refilled = true
		}
	}
	if !refilled && r.practiceCtrl != nil {
		r.clearPracticeGuestUnitsLocked()
		r.spawnPracticeGuestUnitLocked(r.practiceCtrl.GuestUnitClass, r.practiceCtrl.GuestPilotID)
	}
	r.stateDirty = true
}

// reloadPracticeGuestUnitLocked respawns Seat 2's active unit using the freshly reloaded r.config.
func (r *ArenaRoom) reloadPracticeGuestUnitLocked() {
	if !r.IsPracticeModeLocked() || !r.seats[practiceGuestSeat].Occupied ||
		r.seats[practiceGuestSeat].Kind != SpacePiratesArena.SeatKindHuman ||
		r.seatConn[practiceGuestSeat] == nil {
		return
	}
	ctrl := r.ensurePracticeCtrlLocked()
	unitClass := ctrl.GuestUnitClass
	pilotID := ctrl.GuestPilotID
	for _, u := range r.units {
		if u != nil && !u.IsDestroyed && u.SeatIndex == practiceGuestSeat {
			unitClass = u.UnitType
			pilotID = u.Brain.PilotID
			break
		}
	}
	r.swapPracticeGuestUnitLocked(unitClass, pilotID)
}

func (r *ArenaRoom) spawnPracticeSquadLocked(
	ctrl *practice.Controller,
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
				if i >= practice.MaxSquadSlots {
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
	if len(slots) > practice.MaxSquadSlots {
		slots = slots[:practice.MaxSquadSlots]
	}

	runtimeSquadID := r.nextRuntimeGroupID()
	ctrl.ActiveSquadID = runtimeSquadID
	ctrl.SquadSlotCount = len(slots)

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
		lateral := (float64(i) - float64(len(slots)-1)*0.5) * 76.0
		back := math.Abs(lateral) * 0.35
		rawPos := Vec2{
			X: anchor.X + perpX*lateral - fwdX*back,
			Y: anchor.Y + perpY*lateral - fwdY*back,
		}
		pos := r.findNearestSafeSpawnPointLocked(rawPos, 36.0, 100.0, 24.0)
		u := r.spawnUnitLocked(practicePlayerSeat, cls, pos, runtimeSquadID, 1, isLeader, "wedge", ctrl.ActiveSquadDoctrine, offset)
		if u == nil {
			continue
		}
		u.DockID = 1
		u.PracticeSlotIdx = i
		u.PracticeSpawnPos = pos
		u.Brain.PilotID = practice.ParsePilotID(slot.PilotID)
		u.CosmeticResolved = false
		if i == initIdx {
			u.ManualControl = true
			ctrl.SetControlledEntity(u.SeqID)
		}
		ctrl.SetSquadSlot(i, u.SeqID)
		spawned = append(spawned, u)
	}

	if len(spawned) > 0 {
		r.rehydrateSeatEchelonsLocked(practicePlayerSeat)
		for _, u := range spawned {
			if u.Brain.PilotID > 0 {
				if pilot, ok := r.config.PilotCatalog.PilotsByID[u.Brain.PilotID]; ok {
					if rank, hasRank := r.config.PilotCatalog.RanksBySlug[pilot.RankSlug]; hasRank && isFlagshipOnlyRank(rank) {
						HydrateFlagshipFleetCommander(u, &r.config.PilotCatalog)
					}
				}
			}
			resolveUnitCosmeticsCached(u, &r.seats)
			r.refillPracticeUnitVitalsLocked(u)
		}
		if !ctrl.EnforceChainOfCommand {
			r.applyPracticeSquadDoctrineLocked(ctrl.ActiveSquadDoctrine)
		}
	}
}

func (r *ArenaRoom) spawnPracticeFullFleetLocked(
	ctrl *practice.Controller,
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
		if cfg.InitialControlSlotIdx >= 0 {
			flag.ManualControl = true
			ctrl.SetControlledEntity(flag.SeqID)
		} else {
			flag.ManualControl = false
			ctrl.ReleaseDirectControl()
		}
	}
}

