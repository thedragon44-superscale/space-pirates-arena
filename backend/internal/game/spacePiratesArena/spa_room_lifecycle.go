package spacePiratesArena

import (
	"log"
	"math"
	"math/rand"

	"space-pirates-arena-server/internal/db"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

// --- MATCH LIFECYCLE ---

func (r *ArenaRoom) startMatchLocked() {
	if r.phase != SpacePiratesArena.MatchPhaseLobby {
		return
	}
	r.roundNumber = 1
	r.mapChangedInFinished = false
	r.readyTimerEndTick = 0
	r.lastReadyCountdownSec = 0
	r.beginRoundLocked(r.config.Ruleset.CountdownSec)
}

func (r *ArenaRoom) beginRoundLocked(countdownSec int) bool {
	active := 0
	for i := 0; i < MaxSeats; i++ {
		if r.seats[i].Occupied {
			active++
		}
	}
	rs := r.config.Ruleset
	tuning := models.NormalizeSPATuningConfig(rs.Tuning)
	minPlayers := r.effectiveMinPlayersLocked()
	if active < minPlayers || !r.allOccupiedSeatsHaveFleetLocked() {
		return false
	}
	spawns := r.world.ResolveSeatAnchors(tuning.CornerBaseMargin)
	r.units = make(map[string]*Unit, 128)
	r.projectiles = r.projectiles[:0]
	r.world.CargoDrops = r.world.CargoDrops[:0]
	r.world.CryoClouds = r.world.CryoClouds[:0]
	r.events = r.events[:0]
	r.commsEvents = r.commsEvents[:0]
	r.first5WDeployed = false
	r.flagshipCritSent = [MaxSeats]bool{}
	r.timerMilestoneIdx = 0
	if r.barkArbiter != nil {
		r.barkArbiter.Reset()
	}
	r.matchStartTick = 0
	r.finalElapsedTicks = 0
	r.winnerSeat = -1
	r.winReason = SpacePiratesArena.WinReasonNone

	for i := 0; i < MaxSeats; i++ {
		s := &r.seats[i]
		if !s.Occupied || !r.world.AvailableSeatMask()[i] {
			// Unfilled or unavailable map seats are closed for this match
			s.Kind = SpacePiratesArena.SeatKindClosed
			s.Occupied = false
			s.Eliminated = false
			s.BaseAlive = false
			s.BaseUnitID = ""
			s.FlagshipUnitID = ""
			s.HasFlagship = false
			s.FlagshipShieldMax = 0
			s.FlagshipHullMax = 0
			s.FlagshipAlive = false
			s.BaseRaidDamageAccum = 0
			continue
		}
		mode := r.activeGameModeLocked()
		rules := r.effectiveRulesLocked(mode)
		s.ResourceCurrent = rules.StartingResource
		s.ResourceMax = rules.MaxResourceMeter
		s.PassiveCapitalAccum = 0
		s.AISquadCursor = 0
		s.AIOpeningIndex = 0
		s.AIWaveBurstActive = false
		s.AISquadReadyTick = [8]uint64{}
		s.Eliminated = false
		s.EliminationReason = SpacePiratesArena.EliminationReasonNone
		s.BaseUnitID = ""
		s.FlagshipUnitID = ""
		s.FlagshipPilotID = s.Loadout.FlagshipPilotID
		s.HasFlagship = false
		s.FlagshipShieldMax = 0
		s.FlagshipHullMax = 0
		s.FlagshipAlive = false
		s.BaseRaidDamageAccum = 0
		s.FlagshipNavMode = SpacePiratesArena.FlagshipNavModeHold
		if s.Kind == SpacePiratesArena.SeatKindAI {
			s.FlagshipNavMode = parseFlagshipNavMode(r.effectiveFlagshipNavConfig(s).DefaultStance)
		}
		s.ManualMoveForward = 0
		s.ManualMoveStrafe = 0
		s.ManualAimX = 0
		s.ManualAimY = 0
		s.ManualHasAim = false
		s.ManualFire = false
		s.ManualLastInputTick = 0
		s.NextNavEvalTick = 0
		s.NavStanceSinceTick = r.tick
		s.TotalHarvested, s.TotalStolen, s.Kills, s.Losses = 0, 0, 0, 0
		s.DeployCooldown = 0
		s.Milestone75Sent, s.Milestone90Sent = false, false
		s.TelemetryTicks = SeatTelemetryTicks{}
		s.NextAIDecision = 0

		baseClass := "corner_base"
		basePreset := r.world.SeatVisualPreset(int8(i))
		if !mode.Rules.SpawnBase && mode.Rules.SpawnFlagship {
			if _, ok := r.config.Units["flagship"]; ok {
				baseClass = "flagship"
			}
			basePreset = ""
		}
		if base := r.spawnUnitLocked(int8(i), baseClass, spawns[i], 0, 0, false, "", "", 0); base != nil {
			base.IsBase = true
			base.UnifiedVitals = true
			base.IsCommandShip = true
			base.VisualPreset = basePreset
			if baseClass == "flagship" {
				base.ExtendedStats.IsStationaryAfterDeployment = false
				if s.FlagshipPilotID > 0 {
					base.Brain.PilotID = s.FlagshipPilotID
					base.CosmeticResolved = false
					HydrateFlagshipGrandAdmiral(base, &r.config.PilotCatalog)
					resolveUnitCosmeticsCached(base, &r.seats)
				}
				if base.UnifiedShield <= 0 && base.ShieldBase > 0 {
					base.UnifiedShield = base.ShieldBase
				}
				if base.UnifiedHull <= 0 && base.HullBase > 0 {
					base.UnifiedHull = base.HullBase
				}
				s.FlagshipUnitID = base.ID
				s.HasFlagship = true
				s.FlagshipShieldMax = base.ShieldBase
				s.FlagshipHullMax = base.HullBase
				s.FlagshipAlive = true
			} else {
				// Base health is represented strictly by its held resource (no shield/hull pool)
				base.ShieldBase = 0
				base.UnifiedShield = 0
				base.ShieldRegenRate = 0
				base.HullBase = float64(s.ResourceMax)
				base.UnifiedHull = float64(s.ResourceCurrent)
			}
			s.BaseUnitID = base.ID
			s.BaseAlive = true

			// When the active mode enables both Base and Flagship, spawn a mobile Flagship alongside the Base
			if mode.Rules.SpawnBase && mode.Rules.SpawnFlagship && baseClass != "flagship" {
				if _, hasFlagship := r.config.Units["flagship"]; hasFlagship {
					cx, cy := r.world.ArenaWidth*0.5, r.world.ArenaHeight*0.5
					ang := math.Atan2(cy-base.Pos.Y, cx-base.Pos.X)
					offset := UnitHitboxRadius(base) + 125.0
					fPos := Vec2{
						X: clampFloat(base.Pos.X+math.Cos(ang)*offset, 96.0, r.world.ArenaWidth-96.0),
						Y: clampFloat(base.Pos.Y+math.Sin(ang)*offset, 96.0, r.world.ArenaHeight-96.0),
					}
					if flag := r.spawnUnitLocked(int8(i), "flagship", fPos, 0, 0, false, "", "", 0); flag != nil {
						flag.IsBase = true
						flag.UnifiedVitals = true
						flag.IsCommandShip = true
						flag.ExtendedStats.IsStationaryAfterDeployment = false
						if s.FlagshipPilotID > 0 {
							flag.Brain.PilotID = s.FlagshipPilotID
							flag.CosmeticResolved = false
							HydrateFlagshipGrandAdmiral(flag, &r.config.PilotCatalog)
							resolveUnitCosmeticsCached(flag, &r.seats)
						}
						if flag.UnifiedShield <= 0 && flag.ShieldBase > 0 {
							flag.UnifiedShield = flag.ShieldBase
						}
						if flag.UnifiedHull <= 0 && flag.HullBase > 0 {
							flag.UnifiedHull = flag.HullBase
						}
						s.FlagshipUnitID = flag.ID
						s.HasFlagship = true
						s.FlagshipShieldMax = flag.ShieldBase
						s.FlagshipHullMax = flag.HullBase
						s.FlagshipAlive = true
					}
				}
			}
		}
	}

	if countdownSec < 0 {
		countdownSec = 0
	}
	r.countdownTicks = countdownSec * TickRateHz
	if r.countdownTicks <= 0 {
		r.phase = SpacePiratesArena.MatchPhaseActive
		r.matchStartTick = r.tick
	} else {
		r.phase = SpacePiratesArena.MatchPhaseCountdown
	}
	log.Printf("🚀 Arena[%s] round %d starting with %d commanders (map=%d)", r.roomID, r.roundNumber, active, r.mapID)
	return true
}

// handleRematch performs a host-triggered in-place rematch without returning to Lobby.
// DB reads (config snapshot, loadouts, map hydration) run outside r.mu to keep the 60Hz tick non-blocking.
func (r *ArenaRoom) handleRematch(client *arenaClient) {
	r.mu.Lock()
	if !r.canControlRoomLocked(client) {
		r.mu.Unlock()
		return
	}
	// Host may trigger rematch from Finished, or restart mid-match in PvE.
	canRematch := r.phase == SpacePiratesArena.MatchPhaseFinished ||
		(r.matchMode == "pve" && (r.phase == SpacePiratesArena.MatchPhaseActive || r.phase == SpacePiratesArena.MatchPhaseCountdown))
	if !canRematch {
		r.mu.Unlock()
		return
	}
	if r.phase == SpacePiratesArena.MatchPhaseFinished && !r.config.Ruleset.AllowInstantRematch {
		r.mu.Unlock()
		return
	}
	reloadCfg := r.config.Ruleset.ReloadConfigOnRematch
	curCfg := r.config
	curMapID := r.mapID
	manualMapPick := r.mapChangedInFinished
	type seatRefreshReq struct {
		idx           int8
		isHuman       bool
		playerID      int
		loadoutSlot   uint8
		aiCommanderID int
	}
	var refreshReqs []seatRefreshReq
	for i := 0; i < MaxSeats; i++ {
		s := &r.seats[i]
		if !s.Occupied {
			continue
		}
		refreshReqs = append(refreshReqs, seatRefreshReq{
			idx:           int8(i),
			isHuman:       s.Kind == SpacePiratesArena.SeatKindHuman,
			playerID:      s.PlayerID,
			loadoutSlot:   s.LoadoutSlot,
			aiCommanderID: s.AICommanderID,
		})
	}
	r.mu.Unlock()

	// 1. Optionally reload latest DB config snapshot so admin changes take effect immediately on rematch
	nextCfg := curCfg
	if reloadCfg && db.SPACache.Loaded {
		nextCfg = db.SnapshotSPAConfig()
	}
	nextCfg.Ruleset.Tuning = models.NormalizeSPATuningConfig(nextCfg.Ruleset.Tuning)

	// 2. Resolve next map ID per rematchMapMode (unless host manually picked a new map on Finished screen)
	nextMapID := curMapID
	if !manualMapPick && nextCfg.Ruleset.RematchMapMode != "same" {
		if mapIDs := db.ListArenaMapIDs(); len(mapIDs) > 0 {
			switch nextCfg.Ruleset.RematchMapMode {
			case "random_arena":
				if len(mapIDs) == 1 {
					nextMapID = mapIDs[0]
				} else {
					candidates := make([]int, 0, len(mapIDs))
					for _, id := range mapIDs {
						if id != curMapID {
							candidates = append(candidates, id)
						}
					}
					if len(candidates) > 0 {
						nextMapID = candidates[rand.Intn(len(candidates))]
					}
				}
			case "rotate_arena":
				nextIdx := 0
				for i, id := range mapIDs {
					if id == curMapID {
						nextIdx = (i + 1) % len(mapIDs)
						break
					}
				}
				nextMapID = mapIDs[nextIdx]
			}
		}
	}

	// 3. Re-hydrate a clean Arena map world so landmarks, orbits, and floating pools reset
	var freshWorld *WorldState
	if nextMapID > 0 {
		freshWorld = NewWorldStateForArenaMap(nextMapID, nextCfg.Ruleset.ArenaWidth, nextCfg.Ruleset.ArenaHeight, nextCfg.Resources)
	} else {
		freshWorld = NewWorldState(nextCfg.Ruleset.ArenaWidth, nextCfg.Ruleset.ArenaHeight, nextCfg.Ruleset.TargetClusterCount, nextCfg.Resources)
	}

	// 4. Refresh player loadouts & AI commanders from DB/cache
	type refreshedSeat struct {
		idx        int8
		hasLoadout bool
		slot       uint8
		loadout    models.SPAPlayerLoadout
		hasCmd     bool
		cmd        models.SPAAICommander
	}
	refreshed := make([]refreshedSeat, 0, len(refreshReqs))
	for _, req := range refreshReqs {
		if req.isHuman && req.playerID > 0 && req.loadoutSlot >= 1 && req.loadoutSlot <= 5 {
			if l, _, fetchFailed := r.resolvePlayerLoadoutForConfig(req.playerID, req.loadoutSlot, nextCfg); !fetchFailed {
				refreshed = append(refreshed, refreshedSeat{idx: req.idx, hasLoadout: true, slot: req.loadoutSlot, loadout: l})
			}
		} else if !req.isHuman && req.aiCommanderID > 0 {
			if cmd, ok := db.GetSPAAICommander(req.aiCommanderID); ok && cmd.IsEnabled {
				refreshed = append(refreshed, refreshedSeat{idx: req.idx, hasCmd: true, cmd: cmd})
			}
		}
	}

	// 5. Commit rematch atomically under room lock (re-check phase to prevent TOCTOU races)
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.stopped || !r.canControlRoomLocked(client) {
		return
	}
	stillCanRematch := r.phase == SpacePiratesArena.MatchPhaseFinished ||
		(r.matchMode == "pve" && (r.phase == SpacePiratesArena.MatchPhaseActive || r.phase == SpacePiratesArena.MatchPhaseCountdown))
	if !stillCanRematch {
		return
	}
	if r.phase == SpacePiratesArena.MatchPhaseFinished && !r.config.Ruleset.AllowInstantRematch {
		return
	}
	r.config = nextCfg
	r.rebuildUnitTypeTableLocked()
	r.mapID = nextMapID
	r.world = freshWorld
	r.mapChangedInFinished = false
	r.markStaticDirtyLocked()

	for _, rs := range refreshed {
		s := &r.seats[rs.idx]
		if !s.Occupied {
			continue
		}
		if rs.hasLoadout && s.Kind == SpacePiratesArena.SeatKindHuman {
			r.applyLoadoutLocked(rs.idx, rs.slot, rs.loadout)
		} else if rs.hasCmd && s.Kind == SpacePiratesArena.SeatKindAI {
			prof := models.NormalizeAIDeployProfile(rs.cmd.DeployProfile)
			navCfg := models.NormalizeAIFlagshipNavConfig(rs.cmd.FlagshipNavConfig)
			s.AIDeployProfile = &prof
			s.AIFlagshipNavConfig = &navCfg
			s.Username = rs.cmd.DisplayLabel()
			r.applyLoadoutLocked(rs.idx, 0, db.CommanderToLoadout(rs.cmd))
		}
	}

	r.roundNumber++
	if !r.beginRoundLocked(r.config.Ruleset.RematchCountdownSec) {
		// Not enough active commanders remaining (e.g., PvP opponents left); drop cleanly to lobby.
		r.resetToLobbyLocked()
	}
}

func (r *ArenaRoom) resetToLobbyLocked() {
	r.phase = SpacePiratesArena.MatchPhaseLobby
	r.units = make(map[string]*Unit, 128)
	r.projectiles = r.projectiles[:0]
	r.world.CargoDrops = r.world.CargoDrops[:0]
	r.world.CryoClouds = r.world.CryoClouds[:0]
	r.events = r.events[:0]
	r.commsEvents = r.commsEvents[:0]
	r.first5WDeployed = false
	r.flagshipCritSent = [MaxSeats]bool{}
	r.timerMilestoneIdx = 0
	if r.barkArbiter != nil {
		r.barkArbiter.Reset()
	}
	r.matchStartTick = 0
	r.finalElapsedTicks = 0
	r.winnerSeat = -1
	r.winReason = SpacePiratesArena.WinReasonNone
	r.roundNumber = 0
	r.mapChangedInFinished = false
	r.readyTimerEndTick = 0
	r.lastReadyCountdownSec = 0
	for i := 0; i < MaxSeats; i++ {
		s := &r.seats[i]
		if !s.Occupied {
			r.seats[i] = Seat{SeatIndex: int8(i), Kind: SpacePiratesArena.SeatKindHuman}
			r.seatConn[i] = nil
			continue
		}
		s.ResourceCurrent, s.ResourceMax = 0, 0
		s.IsReady = false
		s.Eliminated = false
		s.EliminationReason = SpacePiratesArena.EliminationReasonNone
		s.BaseUnitID, s.BaseAlive = "", false
		s.BaseUnitID = ""
		s.FlagshipUnitID = ""
		s.FlagshipPilotID = s.Loadout.FlagshipPilotID
		s.HasFlagship = false
		s.FlagshipShieldMax = 0
		s.FlagshipHullMax = 0
		s.FlagshipAlive = false
		s.BaseRaidDamageAccum = 0
		s.AIWaveBurstActive = false
		s.ManualMoveForward = 0
		s.ManualMoveStrafe = 0
		s.ManualAimX = 0
		s.ManualAimY = 0
		s.ManualHasAim = false
		s.ManualFire = false
		s.ManualLastInputTick = 0
		s.TotalHarvested, s.TotalStolen, s.Kills, s.Losses, s.SeriesWins = 0, 0, 0, 0, 0
	}
	r.enforceMapSeatMaskLocked()
}

func (r *ArenaRoom) checkMatchTimerLocked() {
	limitSec := r.effectiveMatchTimeLimitSecLocked()
	if limitSec <= 0 || r.phase != SpacePiratesArena.MatchPhaseActive {
		return
	}
	if r.tick <= r.matchStartTick {
		return
	}
	elapsedTicks := r.tick - r.matchStartTick
	if elapsedTicks < uint64(limitSec)*TickRateHz {
		return
	}
	tiebreaker := r.effectiveRulesLocked(r.activeGameModeLocked()).TiebreakerMode
	if tiebreaker == "sudden_death" {
		return
	}

	winner := int8(-1)
	bestScore := -1.0
	tied := false
	for i := int8(0); i < MaxSeats; i++ {
		s := &r.seats[i]
		if s.Kind == SpacePiratesArena.SeatKindClosed || s.Eliminated || s.ResourceMax == 0 {
			continue
		}
		var score float64
		if tiebreaker == "highest_base_hp" {
			if base := r.units[s.BaseUnitID]; base != nil && !base.IsDestroyed {
				score = base.UnifiedShield + base.UnifiedHull
			}
		} else {
			score = float64(s.ResourceCurrent)
		}
		if score > bestScore {
			bestScore = score
			winner = i
			tied = false
		} else if score == bestScore {
			tied = true
		}
	}
	if tied {
		winner = -1
	}
	r.finishMatchLocked(winner, SpacePiratesArena.WinReasonTimeLimitReached)
}

func (r *ArenaRoom) checkEliminationsAndVictoryLocked() {
	if r.phase != SpacePiratesArena.MatchPhaseActive {
		return
	}
	var shipCounts [MaxSeats]int
	for _, u := range r.units {
		if !u.IsDestroyed && !u.IsBase && u.SeatIndex >= 0 && u.SeatIndex < MaxSeats {
			shipCounts[u.SeatIndex]++
		}
	}

	mode := r.activeGameModeLocked()
	win := r.effectiveWinConditionsLocked(mode)
	for i := int8(0); i < MaxSeats; i++ {
		s := &r.seats[i]
		if s.Kind == SpacePiratesArena.SeatKindClosed || s.Eliminated || s.ResourceMax == 0 {
			continue
		}
		if win.EnableBaseDestructionVictory && !s.BaseAlive {
			r.eliminateSeatLocked(i, SpacePiratesArena.EliminationReasonBaseDestroyed)
			continue
		}
		if win.EnableFlagshipEliminationVictory && s.HasFlagship && !s.FlagshipAlive {
			r.eliminateSeatLocked(i, SpacePiratesArena.EliminationReasonBaseDestroyed)
			continue
		}
		if mode.Rules.FlagshipLossLocksDeploy && s.HasFlagship && !s.FlagshipAlive && shipCounts[i] == 0 {
			// Flagship is gone (no more deploys) and all remaining faction units are wiped out -> player loses;
			// derelict base remains raidable if it still holds funds.
			r.eliminateSeatLocked(i, SpacePiratesArena.EliminationReasonBankruptNoUnits)
			continue
		}
		if win.EnableBankruptcyElimination && shipCounts[i] == 0 && s.ResourceCurrent < s.MinDeployCost {
			r.eliminateSeatLocked(i, SpacePiratesArena.EliminationReasonBankruptNoUnits)
		}
	}

	if r.phase != SpacePiratesArena.MatchPhaseActive {
		return
	}
	alive := make([]int8, 0, MaxSeats)
	for i := int8(0); i < MaxSeats; i++ {
		s := &r.seats[i]
		if s.Kind != SpacePiratesArena.SeatKindClosed && s.ResourceMax > 0 && !s.Eliminated {
			alive = append(alive, i)
		}
	}
	if len(alive) == 1 {
		r.finishMatchLocked(alive[0], SpacePiratesArena.WinReasonLastCommanderStanding)
	} else if len(alive) == 0 {
		r.finishMatchLocked(-1, SpacePiratesArena.WinReasonLastCommanderStanding)
	}
}

func (r *ArenaRoom) eliminateSeatLocked(seatIdx int8, reason SpacePiratesArena.EliminationReason) {
	s := &r.seats[seatIdx]
	if s.Eliminated {
		return
	}
	keepDerelictBase := r.skirmishMode == SpacePiratesArena.SkirmishModeBaseDefense &&
		reason != SpacePiratesArena.EliminationReasonBaseDestroyed &&
		s.BaseAlive && s.ResourceCurrent > 0
	s.Eliminated = true
	s.EliminationReason = reason
	s.FlagshipAlive = false
	if !keepDerelictBase {
		s.BaseAlive = false
	}
	r.markStaticDirtyLocked()

	// Remaining fleet scuttles; harvesters spill their cargo as stealable dollar pods
	ttl := int(math.Round(r.config.Ruleset.CargoDropTTLSec * TickRateHz))
	var boxColor string
	var basePos Vec2
	for id, u := range r.units {
		if u.SeatIndex != seatIdx {
			continue
		}
		if u.IsBase {
			basePos = u.Pos
			if keepDerelictBase && id == s.BaseUnitID && isResourceHealthBase(u) {
				continue
			}
		}
		if u.IsHarvester && u.CargoHeld > 0 {
			if boxColor == "" {
				boxColor = r.effectiveRulesLocked(r.activeGameModeLocked()).CargoBoxColorHex
			}
			if drop := r.world.SpawnCargoDrop(u.Pos, u.CargoHeld, "", SpacePiratesArena.ResourceTypeNone, seatIdx, ttl); drop != nil {
				drop.ColorHex = boxColor
			}
		}
		delete(r.units, id)
	}
	if basePos == (Vec2{}) {
		tuning := models.NormalizeSPATuningConfig(r.config.Ruleset.Tuning)
		basePos = r.world.SeatAnchor(seatIdx, tuning.CornerBaseMargin)
	}
	label := "ELIMINATED"
	switch reason {
	case SpacePiratesArena.EliminationReasonBaseDestroyed:
		label = "BASE DESTROYED"
	case SpacePiratesArena.EliminationReasonBankruptNoUnits:
		label = "FLEET WIPED"
	case SpacePiratesArena.EliminationReasonForfeit:
		label = "FORFEIT"
	}
	r.pushEventLocked(SpacePiratesArena.ArenaEventKindSeatEliminated, seatIdx, -1, basePos, 0, SpacePiratesArena.ResourceTypeNone, label)
}

func (r *ArenaRoom) finishMatchLocked(winner int8, reason SpacePiratesArena.WinReason) {
	if r.phase == SpacePiratesArena.MatchPhaseFinished {
		return
	}
	if r.phase == SpacePiratesArena.MatchPhaseActive && r.tick > r.matchStartTick {
		r.finalElapsedTicks = r.tick - r.matchStartTick
	} else {
		r.finalElapsedTicks = 0
	}
	r.phase = SpacePiratesArena.MatchPhaseFinished
	r.winnerSeat = winner
	r.winReason = reason
	r.mapChangedInFinished = false
	if winner >= 0 && int(winner) < MaxSeats {
		r.seats[winner].SeriesWins++
	}
	r.projectiles = r.projectiles[:0]
	for _, u := range r.units {
		u.IsFiring = false
	}
	log.Printf("🏁 Arena[%s] round %d finished: winner seat %d (reason %d)", r.roomID, r.roundNumber, winner, reason)

	// Record campaign mission victory & unlock rewards asynchronously (never block the 60Hz tick loop)
	if r.campaignMission != nil && winner >= 0 && int(winner) < MaxSeats {
		winSeat := r.seats[winner]
		if winSeat.Kind == SpacePiratesArena.SeatKindHuman && winSeat.PlayerID > 0 {
			missionCopy := *r.campaignMission
			playerID := winSeat.PlayerID
			var elapsedSec int
			if r.tick > r.matchStartTick {
				elapsedSec = int((r.tick - r.matchStartTick) / TickRateHz)
			}
			reasonStr := "last_commander_standing"
			if reason == SpacePiratesArena.WinReasonResourceGoalReached {
				reasonStr = "resource_goal_reached"
			} else if reason == SpacePiratesArena.WinReasonTimeLimitReached {
				reasonStr = "time_limit_reached"
			}
			score := models.MissionBestScore{
				ElapsedSec:     elapsedSec,
				Kills:          int(winSeat.Kills),
				Losses:         int(winSeat.Losses),
				TotalHarvested: int(winSeat.TotalHarvested),
				TotalStolen:    int(winSeat.TotalStolen),
				WinReason:      reasonStr,
			}
			if db.Conn != nil {
				go func() {
					res, err := db.RecordMissionVictoryAndGrantUnlocks(playerID, missionCopy, score)
					if err != nil {
						log.Printf("⚠️ Campaign[%s] failed to persist victory for player %d mission %d: %v", r.roomID, playerID, missionCopy.ID, err)
						return
					}
					r.mu.Lock()
					r.campaignResult = &res
					r.mu.Unlock()
				}()
			} else {
				res := models.CompleteMissionResult{
					MissionID:            missionCopy.ID,
					Victory:              true,
					NewlyUnlockedClasses: append([]string(nil), missionCopy.RewardUnitClassIDs...),
					AllUnlockedClasses:   append([]string(nil), missionCopy.RewardUnitClassIDs...),
					Score:                score,
				}
				r.campaignResult = &res
			}
		}
	}
}
