package spacePiratesArena

import (
	"log"
	"math"
	"math/rand"

	"space-pirates-arena-server/internal/db"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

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

	// 1. Optionally reload latest DB config snapshot so admin changes take effect immediately on rematch;
	// always sync PilotCatalog so newly created/edited Fleet Commanders hydrate even when ReloadConfigOnRematch is false.
	nextCfg := curCfg
	if reloadCfg && db.IsSPACacheLoaded() {
		nextCfg = db.SnapshotSPAConfig()
	} else if db.IsSPACacheLoaded() {
		liveCat := db.SnapshotPilotCatalog()
		if len(liveCat.PilotsByID) > 0 || len(liveCat.RanksOrdered) > 0 {
			nextCfg.PilotCatalog = liveCat
		}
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
		idx         int8
		hasLoadout  bool
		slot        uint8
		loadout     models.SPAPlayerLoadout
		hasFCPilot  bool
		fcPilot     models.PilotProfile
		hasLegacyAI bool
		cmd         models.SPAAICommander
	}
	refreshed := make([]refreshedSeat, 0, len(refreshReqs))
	for _, req := range refreshReqs {
		if req.isHuman && req.playerID > 0 && req.loadoutSlot >= 1 && req.loadoutSlot <= 5 {
			if l, _, fetchFailed := r.resolvePlayerLoadoutForConfig(req.playerID, req.loadoutSlot, nextCfg); !fetchFailed {
				refreshed = append(refreshed, refreshedSeat{idx: req.idx, hasLoadout: true, slot: req.loadoutSlot, loadout: l})
			}
		} else if !req.isHuman && req.aiCommanderID > 0 {
			if pilot, ok := nextCfg.PilotCatalog.PilotsByID[req.aiCommanderID]; ok && pilot.IsEnabled && pilot.IsFleetCommander {
				refreshed = append(refreshed, refreshedSeat{idx: req.idx, hasFCPilot: true, fcPilot: pilot})
			} else if cmd, ok := db.GetSPAAICommander(req.aiCommanderID); ok && cmd.IsEnabled {
				refreshed = append(refreshed, refreshedSeat{idx: req.idx, hasLegacyAI: true, cmd: cmd})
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
	if len(r.config.GameModes) > 0 {
		if m, ok := r.findGameModeLocked(r.gameModeKey); ok {
			if m.Rules.SpawnBase {
				r.skirmishMode = SpacePiratesArena.SkirmishModeBaseDefense
			} else {
				r.skirmishMode = SpacePiratesArena.SkirmishModeFlagshipBattle
			}
		} else {
			first := r.config.GameModes[0]
			r.gameModeKey = first.ModeKey
			if first.Rules.SpawnBase {
				r.skirmishMode = SpacePiratesArena.SkirmishModeBaseDefense
			} else {
				r.skirmishMode = SpacePiratesArena.SkirmishModeFlagshipBattle
			}
		}
	}
	r.rebuildUnitTypeTableLocked()
	r.mapID = nextMapID
	r.world = freshWorld
	r.mapChangedInFinished = false
	r.normalizeSeatTeamsForModeLocked()
	r.markStaticDirtyLocked()

	for _, rs := range refreshed {
		s := &r.seats[rs.idx]
		if !s.Occupied {
			continue
		}
		if rs.hasLoadout && s.Kind == SpacePiratesArena.SeatKindHuman {
			r.applyLoadoutLocked(rs.idx, rs.slot, rs.loadout)
		} else if rs.hasFCPilot && s.Kind == SpacePiratesArena.SeatKindAI {
			prof := models.DefaultAIDeployProfile()
			navCfg := models.DefaultAIFlagshipNavConfig()
			if rs.fcPilot.FleetCommanderConfig != nil {
				if rs.fcPilot.FleetCommanderConfig.DeployProfile != nil {
					prof = models.NormalizeAIDeployProfile(*rs.fcPilot.FleetCommanderConfig.DeployProfile)
				}
				if rs.fcPilot.FleetCommanderConfig.FlagshipNavConfig != nil {
					navCfg = models.NormalizeAIFlagshipNavConfig(*rs.fcPilot.FleetCommanderConfig.FlagshipNavConfig)
				}
			}
			s.AIDeployProfile = &prof
			s.AIFlagshipNavConfig = &navCfg
			s.FlagshipPilotID = rs.fcPilot.PilotID
			s.Username = fleetCommanderDisplayLabel(rs.fcPilot, r.config.PilotCatalog)
			r.applyLoadoutLocked(rs.idx, 0, r.fleetCommanderPilotToLoadoutLocked(rs.idx, rs.fcPilot))
			s.FlagshipPilotID = rs.fcPilot.PilotID
		} else if rs.hasLegacyAI && s.Kind == SpacePiratesArena.SeatKindAI {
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
	r.activeBeams = r.activeBeams[:0]
	r.fxEvents = r.fxEvents[:0]
	r.world.CargoDrops = r.world.CargoDrops[:0]
	r.world.Fields = r.world.Fields[:0]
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
	r.winnerTeamID = 0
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
		s.FlagshipRespawnTick = 0
		s.HasSpawnPos = false
		s.BaseRaidDamageAccum = 0
		s.TotalUnitsDeployed = 0
		s.TotalSquadsDeployed = 0
		s.RemainingLives = 0
		s.PendingUnitRespawns = s.PendingUnitRespawns[:0]
		s.SquadTemplates = nil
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

	sideScore := make(map[int]float64, MaxSeats)
	sideRepSeat := make(map[int]int8, MaxSeats)
	for i := int8(0); i < MaxSeats; i++ {
		s := &r.seats[i]
		if s.Kind == SpacePiratesArena.SeatKindClosed || s.Eliminated || s.ResourceMax == 0 {
			continue
		}
		var score float64
		switch tiebreaker {
		case "highest_base_hp":
			if base := r.units[s.BaseUnitID]; base != nil && !base.IsDestroyed {
				score = base.UnifiedShield + base.UnifiedHull
			}
		case "highest_kills":
			score = float64(s.Kills)
		default:
			score = float64(s.ResourceCurrent)
		}
		sk := SeatSideKey(&r.seats, i)
		sideScore[sk] += score
		if _, exists := sideRepSeat[sk]; !exists {
			sideRepSeat[sk] = i
		}
	}
	winner := int8(-1)
	bestScore := -1.0
	tied := false
	for sk, score := range sideScore {
		if score > bestScore {
			bestScore = score
			winner = sideRepSeat[sk]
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
	rules := r.effectiveRulesLocked(mode)
	win := r.effectiveWinConditionsLocked(mode)

	if win.KillScoreVictoryTarget > 0 {
		sideKills := make(map[int]int, MaxSeats)
		sideRep := make(map[int]int8, MaxSeats)
		for i := int8(0); i < MaxSeats; i++ {
			s := &r.seats[i]
			if s.Kind == SpacePiratesArena.SeatKindClosed || s.ResourceMax == 0 {
				continue
			}
			sk := SeatSideKey(&r.seats, i)
			sideKills[sk] += int(s.Kills)
			if _, ok := sideRep[sk]; !ok {
				sideRep[sk] = i
			}
		}
		for sk, kills := range sideKills {
			if kills >= win.KillScoreVictoryTarget {
				r.finishMatchLocked(sideRep[sk], SpacePiratesArena.WinReasonKillTargetReached)
				return
			}
		}
	}

	for i := int8(0); i < MaxSeats; i++ {
		s := &r.seats[i]
		if s.Kind == SpacePiratesArena.SeatKindClosed || s.Eliminated || s.ResourceMax == 0 {
			continue
		}
		if len(s.PendingUnitRespawns) > 0 {
			continue
		}
		if win.EnableBaseDestructionVictory && rules.SpawnBase && !s.BaseAlive {
			r.eliminateSeatLocked(i, SpacePiratesArena.EliminationReasonBaseDestroyed)
			continue
		}
		if win.EnableFlagshipEliminationVictory && s.HasFlagship && !s.FlagshipAlive && s.FlagshipRespawnTick == 0 {
			r.eliminateSeatLocked(i, SpacePiratesArena.EliminationReasonBaseDestroyed)
			continue
		}
		if !rules.SpawnBase && s.HasFlagship && !s.FlagshipAlive && s.FlagshipRespawnTick == 0 && win.EnableBaseDestructionVictory {
			r.eliminateSeatLocked(i, SpacePiratesArena.EliminationReasonBaseDestroyed)
			continue
		}
		if shipCounts[i] == 0 && !s.FlagshipAlive && s.FlagshipRespawnTick == 0 && len(s.PendingUnitRespawns) == 0 &&
			((rules.MatchFormat != "" && rules.MatchFormat != "standard") ||
				rules.DisableMidMatchDeploy ||
				(rules.MaxTotalUnitsDeployedPerSeat > 0 && s.TotalUnitsDeployed >= rules.MaxTotalUnitsDeployedPerSeat) ||
				(rules.MaxTotalSquadsDeployedPerSeat > 0 && s.TotalSquadsDeployed >= rules.MaxTotalSquadsDeployedPerSeat)) {
			r.eliminateSeatLocked(i, SpacePiratesArena.EliminationReasonBankruptNoUnits)
			continue
		}
		if rules.FlagshipLossLocksDeploy && s.HasFlagship && !s.FlagshipAlive && s.FlagshipRespawnTick == 0 && shipCounts[i] == 0 {
			r.eliminateSeatLocked(i, SpacePiratesArena.EliminationReasonBankruptNoUnits)
			continue
		}
		if win.EnableBankruptcyElimination && !rules.FreeDeployEnabled && shipCounts[i] == 0 && s.ResourceCurrent < s.MinDeployCost && s.FlagshipRespawnTick == 0 {
			r.eliminateSeatLocked(i, SpacePiratesArena.EliminationReasonBankruptNoUnits)
		}
	}

	if r.phase != SpacePiratesArena.MatchPhaseActive {
		return
	}
	aliveSides := make(map[int]int8, MaxSeats)
	for i := int8(0); i < MaxSeats; i++ {
		s := &r.seats[i]
		if s.Kind != SpacePiratesArena.SeatKindClosed && s.ResourceMax > 0 && !s.Eliminated {
			sk := SeatSideKey(&r.seats, i)
			if _, exists := aliveSides[sk]; !exists {
				aliveSides[sk] = i
			}
		}
	}
	if len(aliveSides) == 1 {
		for _, repSeat := range aliveSides {
			r.finishMatchLocked(repSeat, SpacePiratesArena.WinReasonLastCommanderStanding)
		}
	} else if len(aliveSides) == 0 {
		r.finishMatchLocked(-1, SpacePiratesArena.WinReasonLastCommanderStanding)
	}
}

func (r *ArenaRoom) eliminateSeatLocked(seatIdx int8, reason SpacePiratesArena.EliminationReason) {
	s := &r.seats[seatIdx]
	if s.Eliminated {
		return
	}
	modeRules := r.effectiveRulesLocked(r.activeGameModeLocked())
	keepDerelictBase := modeRules.KeepDerelictBaseOnElim &&
		modeRules.SpawnBase &&
		modeRules.BaseHealthIsResource &&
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
		if s.HasSpawnPos {
			basePos = s.SpawnPos
		} else {
			tuning := models.NormalizeSPATuningConfig(r.config.Ruleset.Tuning)
			basePos = r.world.SeatAnchor(seatIdx, tuning.CornerBaseMargin)
		}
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
	r.winnerTeamID = 0
	r.winReason = reason
	r.mapChangedInFinished = false
	if winner >= 0 && int(winner) < MaxSeats {
		winTeam := r.seats[winner].TeamID
		r.winnerTeamID = winTeam
		if winTeam > 0 {
			for i := 0; i < MaxSeats; i++ {
				if r.seats[i].Kind != SpacePiratesArena.SeatKindClosed && r.seats[i].ResourceMax > 0 && r.seats[i].TeamID == winTeam {
					r.seats[i].SeriesWins++
				}
			}
		} else {
			r.seats[winner].SeriesWins++
		}
	}
	r.projectiles = r.projectiles[:0]
	for _, u := range r.units {
		u.IsFiring = false
	}
	log.Printf("🏁 Arena[%s] round %d finished: winner seat %d (team %d, reason %d)", r.roomID, r.roundNumber, winner, r.winnerTeamID, reason)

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
				newlyUnlocked := make([]string, len(missionCopy.RewardUnitClassIDs))
				copy(newlyUnlocked, missionCopy.RewardUnitClassIDs)
				allUnlocked := make([]string, len(missionCopy.RewardUnitClassIDs))
				copy(allUnlocked, missionCopy.RewardUnitClassIDs)
				res := models.CompleteMissionResult{
					MissionID:            missionCopy.ID,
					Victory:              true,
					NewlyUnlockedClasses: newlyUnlocked,
					AllUnlockedClasses:   allUnlocked,
					Score:                score,
				}
				r.campaignResult = &res
			}
		}
	}
}
