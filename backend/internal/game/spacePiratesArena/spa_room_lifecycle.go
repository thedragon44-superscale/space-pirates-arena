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
	if active < minPlayers || !r.allOccupiedSeatsHaveFleetLocked() || !r.hasValidTeamsForStartLocked() {
		return false
	}
	mode := r.activeGameModeLocked()
	rules := r.effectiveRulesLocked(mode)
	seatMask := r.effectiveSeatMaskLocked()

	// Collect active seats that will enter this round
	activeSeats := make([]int8, 0, MaxSeats)
	for i := int8(0); i < MaxSeats; i++ {
		if r.seats[i].Occupied && seatMask[i] {
			activeSeats = append(activeSeats, i)
		}
	}
	if len(activeSeats) < minPlayers {
		return false
	}

	baseAnchors, flagshipSpawns := r.resolveRoundSpawnsLocked(mode, rules, activeSeats, tuning.CornerBaseMargin)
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

	for i := 0; i < MaxSeats; i++ {
		s := &r.seats[i]
		if !s.Occupied || !seatMask[i] {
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
			s.FlagshipRespawnTick = 0
			s.HasSpawnPos = false
			s.BaseRaidDamageAccum = 0
			s.TotalUnitsDeployed = 0
			s.TotalSquadsDeployed = 0
			s.RemainingLives = 0
			s.PendingUnitRespawns = s.PendingUnitRespawns[:0]
			s.SquadTemplates = nil
			continue
		}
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
		s.FlagshipRespawnTick = 0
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
		s.TotalUnitsDeployed = 0
		s.TotalSquadsDeployed = 0
		s.RemainingLives = rules.FreeRespawnMaxLives
		s.PendingUnitRespawns = s.PendingUnitRespawns[:0]
		s.SquadTemplates = nil

		// Recompute MinDeployCost using active mode's UnitCostMult
		s.MinDeployCost = r.computeSeatMinDeployCostLocked(s.Loadout)

		spawnBase := rules.SpawnBase
		spawnFlagship := rules.SpawnFlagship
		if !spawnBase && !spawnFlagship && (rules.MatchFormat == "" || rules.MatchFormat == "standard") {
			spawnFlagship = true
		}

		// Record the authoritative round spawn coordinate for this seat
		if spawnBase {
			s.SpawnPos = baseAnchors[i]
		} else {
			s.SpawnPos = flagshipSpawns[i]
		}
		s.HasSpawnPos = true

		// 1. Spawn Stationary Command Base ONLY when mode enables SpawnBase
		if spawnBase {
			basePreset := r.world.SeatVisualPreset(int8(i))
			if base := r.spawnUnitLocked(int8(i), "corner_base", baseAnchors[i], 0, 0, false, "", "", 0); base != nil {
				base.IsBase = true
				base.UnifiedVitals = true
				base.IsCommandShip = true
				base.VisualPreset = basePreset
				base.IsResourceHealth = rules.BaseHealthIsResource
				if rules.BaseHealthIsResource {
					// Bank-health base: health equals held capital (no shield pool)
					base.ShieldBase = 0
					base.UnifiedShield = 0
					base.ShieldRegenRate = 0
					base.HullBase = float64(s.ResourceMax)
					base.UnifiedHull = float64(s.ResourceCurrent)
				} else {
					// Classic Shield+Hull Siege Base scaled by BaseHpMult
					hpMult := rules.BaseHpMult
					if hpMult <= 0 {
						hpMult = 1.0
					}
					base.ShieldBase = math.Round(base.ShieldBase * hpMult)
					base.HullBase = math.Round(base.HullBase * hpMult)
					base.UnifiedShield = base.ShieldBase
					base.UnifiedHull = base.HullBase
					CaptureChassisBase(base)
				}
				s.BaseUnitID = base.ID
				s.BaseAlive = true
			}
		}

		// 2. Spawn Mobile Flagship when mode enables SpawnFlagship
		if spawnFlagship {
			if flag := r.spawnFlagshipForSeatLocked(int8(i), flagshipSpawns[i], rules); flag != nil {
				if !spawnBase {
					// Flagship-only mode: Flagship also serves as the seat's command anchor
					s.BaseUnitID = flag.ID
					s.BaseAlive = true
				}
			}
		}

		// 3. Spawn optional free Starting Escort Fleet configured by this Game Mode
		if len(rules.StartingEscortUnits) > 0 {
			for eIdx, cls := range rules.StartingEscortUnits {
				cfg, ok := r.config.Units[cls]
				if !ok || !cfg.IsEnabled || cfg.IsBase {
					continue
				}
				pt := r.launchPointForUnitLocked(int8(i), eIdx, len(rules.StartingEscortUnits), cls, false)
				if escort := r.spawnUnitLocked(int8(i), cls, pt, 0, 0, false, "", "", 0); escort != nil {
					if len(r.config.PilotCatalog.DoctrinesByID) > 0 || len(r.config.PilotCatalog.EnsignDefaultsByLayer) > 0 {
						HydrateSoloEnsignBrain(escort, &r.config.PilotCatalog, 0)
					}
				}
			}
		}

		// 4. Spawn mode-format initial forces (Solo/Squad Duel or Full Fleet Start)
		switch {
		case rules.MatchFormat == "solo_duel" || rules.MatchFormat == "squad_duel":
			r.spawnInitialDuelForcesLocked(int8(i), flagshipSpawns[i], rules)
		case rules.MatchFormat == "full_fleet_elimination" || rules.DeployFullFleetOnStart:
			r.spawnFullFleetOnStartLocked(int8(i), rules)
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
	log.Printf("🚀 Arena[%s] round %d starting with %d commanders (mode=%s, map=%d, spawnBase=%v, flagshipSpawn=%s)",
		r.roomID, r.roundNumber, len(activeSeats), mode.ModeKey, r.mapID, rules.SpawnBase, rules.FlagshipSpawnMode)
	return true
}

func (r *ArenaRoom) spawnFlagshipForSeatLocked(seatIdx int8, pos Vec2, rules models.SPAGameModeRules) *Unit {
	if seatIdx < 0 || int(seatIdx) >= MaxSeats {
		return nil
	}
	if _, hasFlagship := r.config.Units["flagship"]; !hasFlagship {
		return nil
	}
	s := &r.seats[seatIdx]
	flag := r.spawnUnitLocked(seatIdx, "flagship", pos, 0, 0, false, "", "", 0)
	if flag == nil {
		return nil
	}
	flag.IsBase = true
	flag.IsResourceHealth = false
	flag.UnifiedVitals = true
	flag.IsCommandShip = true
	flag.ExtendedStats.IsStationaryAfterDeployment = false
	if hpMult := rules.FlagshipHpMult; hpMult > 0 && hpMult != 1.0 {
		flag.ShieldBase = math.Round(flag.ShieldBase * hpMult)
		flag.HullBase = math.Round(flag.HullBase * hpMult)
		flag.UnifiedShield = flag.ShieldBase
		flag.UnifiedHull = flag.HullBase
		CaptureChassisBase(flag)
	}
	fcPilotID := s.FlagshipPilotID
	if fcPilotID <= 0 && s.Kind == SpacePiratesArena.SeatKindAI && s.AICommanderID > 0 {
		fcPilotID = s.AICommanderID
	}
	if fcPilotID > 0 {
		flag.Brain.PilotID = fcPilotID
		flag.CosmeticResolved = false
		if pilot, ok := r.config.PilotCatalog.PilotsByID[fcPilotID]; ok && pilot.IsEnabled && pilot.IsFleetCommander {
			HydrateFlagshipGrandAdmiral(flag, &r.config.PilotCatalog)
			// Re-apply mode combat/speed multipliers to any overridden DamagePerShot / Speed
			if pilot.FleetCommanderConfig != nil && pilot.FleetCommanderConfig.FlagshipOverrides != nil {
				ov := pilot.FleetCommanderConfig.FlagshipOverrides
				if ov.DamagePerShot != nil && rules.DamageMult > 0 && rules.DamageMult != 1.0 && flag.DamagePerShot > 0 {
					flag.DamagePerShot *= rules.DamageMult
				}
				if ov.Speed != nil && rules.SpeedMult > 0 && rules.SpeedMult != 1.0 && flag.Speed > 0 {
					flag.Speed *= rules.SpeedMult
				}
				CaptureChassisBase(flag)
			}
		}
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
	s.FlagshipRespawnTick = 0
	return flag
}

// stepFlagshipRespawnsLocked respawns destroyed Flagships when mode.Rules.FlagshipRespawnSec > 0.
func (r *ArenaRoom) stepFlagshipRespawnsLocked() {
	mode := r.activeGameModeLocked()
	rules := r.effectiveRulesLocked(mode)
	if rules.FlagshipRespawnSec <= 0 || !rules.SpawnFlagship {
		return
	}
	for i := int8(0); i < MaxSeats; i++ {
		s := &r.seats[i]
		if !s.Occupied || s.Eliminated || s.FlagshipAlive || s.FlagshipRespawnTick == 0 {
			continue
		}
		if r.tick < s.FlagshipRespawnTick {
			continue
		}
		spawnPos := s.SpawnPos
		if rules.SpawnBase && s.BaseUnitID != "" {
			if base := r.units[s.BaseUnitID]; base != nil && !base.IsDestroyed {
				cx, cy := r.world.ArenaWidth*0.5, r.world.ArenaHeight*0.5
				ang := math.Atan2(cy-base.Pos.Y, cx-base.Pos.X)
				offset := UnitHitboxRadius(base) + 125.0
				spawnPos = r.findNearestSafeSpawnPointLocked(Vec2{
					X: clampFloat(base.Pos.X+math.Cos(ang)*offset, 120.0, r.world.ArenaWidth-120.0),
					Y: clampFloat(base.Pos.Y+math.Sin(ang)*offset, 120.0, r.world.ArenaHeight-120.0),
				}, 56.0, rules.SpawnEdgeMarginPx, rules.SpawnObstacleClearancePx*0.6)
			}
		} else {
			spawnPos = r.findNearestSafeSpawnPointLocked(spawnPos, 56.0, rules.SpawnEdgeMarginPx, rules.SpawnObstacleClearancePx*0.6)
		}
		if flag := r.spawnFlagshipForSeatLocked(i, spawnPos, rules); flag != nil {
			if !rules.SpawnBase {
				s.BaseUnitID = flag.ID
				s.BaseAlive = true
			}
			r.markStaticDirtyLocked()
		}
	}
}

func firstPopulatedSquadSlots(loadout models.SPAPlayerLoadout) []models.SPAModeUnitSlot {
	for _, sq := range loadout.Squads {
		if len(sq.Units) == 0 {
			continue
		}
		slots := make([]models.SPAModeUnitSlot, 0, len(sq.Units))
		for idx, cls := range sq.Units {
			pid := 0
			if idx < len(sq.PilotIDs) && sq.PilotIDs[idx] > 0 {
				pid = sq.PilotIDs[idx]
			}
			slots = append(slots, models.SPAModeUnitSlot{
				UnitClass: cls,
				PilotID:   pid,
			})
		}
		return slots
	}
	return nil
}

func (r *ArenaRoom) rehydrateSeatUnitsWithGrandAdmiralCheckLocked(seatIdx int8) {
	r.rehydrateSeatEchelonsLocked(seatIdx)
	for _, u := range r.units {
		if u == nil || u.IsDestroyed || u.IsBase || u.SeatIndex != seatIdx || u.Brain.PilotID <= 0 {
			continue
		}
		if pilot, ok := r.config.PilotCatalog.PilotsByID[u.Brain.PilotID]; ok {
			if rank, hasRank := r.config.PilotCatalog.RanksBySlug[pilot.RankSlug]; hasRank && isFlagshipOnlyRank(rank) {
				HydrateFlagshipGrandAdmiral(u, &r.config.PilotCatalog)
				resolveUnitCosmeticsCached(u, &r.seats)
			}
		}
	}
}

func (r *ArenaRoom) spawnInitialDuelForcesLocked(seatIdx int8, anchor Vec2, rules models.SPAGameModeRules) {
	s := &r.seats[seatIdx]
	var rawSlots []models.SPAModeUnitSlot
	if s.Kind == SpacePiratesArena.SeatKindAI {
		if len(s.DuelSlots) > 0 {
			rawSlots = s.DuelSlots
		} else if len(rules.PveEnemySlots) > 0 {
			rawSlots = rules.PveEnemySlots
		} else {
			rawSlots = firstPopulatedSquadSlots(s.Loadout)
		}
	} else {
		switch rules.PlayerLoadoutMode {
		case "mode_preconfigured":
			rawSlots = rules.PreconfiguredPlayerSlots
		case "lobby_duel_picker":
			rawSlots = s.DuelSlots
		default:
			rawSlots = firstPopulatedSquadSlots(s.Loadout)
		}
	}

	limit := rules.DuelMaxSquadSize
	if limit < 1 {
		limit = 1
	} else if limit > 5 {
		limit = 5
	}
	if rules.MatchFormat == "solo_duel" {
		limit = 1
	}

	slots := make([]models.SPAModeUnitSlot, 0, limit)
	for _, slot := range rawSlots {
		if len(slots) >= limit {
			break
		}
		cfg, ok := r.config.Units[slot.UnitClass]
		if !ok || !cfg.IsEnabled || cfg.IsBase {
			continue
		}
		slots = append(slots, slot)
	}
	if len(slots) == 0 {
		// Deterministic fallback to first enabled combat non-base unit if no slots resolved
		if fb := r.resolvePracticeUnitClassLocked(""); fb != "" {
			slots = append(slots, models.SPAModeUnitSlot{UnitClass: fb})
		}
	}
	if len(slots) == 0 {
		return
	}

	runtimeSquadID := r.nextRuntimeGroupID()
	cx, cy := r.world.ArenaWidth*0.5, r.world.ArenaHeight*0.5
	heading := math.Atan2(cy-anchor.Y, cx-anchor.X)
	fwdX, fwdY := math.Cos(heading), math.Sin(heading)
	perpX, perpY := -math.Sin(heading), math.Cos(heading)

	var templateEntries []PendingModeRespawn
	if rules.FreeRespawnGranularity == "whole_squad" {
		templateEntries = make([]PendingModeRespawn, 0, len(slots))
	}

	// Squad Duel livery propagation: resolve the CosmeticKitWireID of the player-piloted
	// unit (slot 0) and apply it across all wingmen in the squad (unless slot 0 is an unpiloted Drone).
	var squadDuelOverrideKit uint16
	if rules.MatchFormat == "squad_duel" && len(slots) > 0 {
		leadPilotID := slots[0].PilotID
		if s.Kind == SpacePiratesArena.SeatKindHuman && rules.PlayerLoadoutMode == "lobby_duel_picker" && !rules.AllowPlayerPilots {
			leadPilotID = 0
		}
		if leadPilotID > 0 {
			squadDuelOverrideKit = db.ResolveFleetUnitCosmeticKitWireID(0, leadPilotID, 0)
			if squadDuelOverrideKit == 0 {
				if p, ok := r.config.PilotCatalog.PilotsByID[leadPilotID]; ok && p.CosmeticKitWireID > 0 {
					squadDuelOverrideKit = p.CosmeticKitWireID
				}
			}
		}
	}

	for idx, slot := range slots {
		rawPos := anchor
		if idx > 0 {
			row := (idx + 1) / 2
			side := 1.0
			if idx%2 == 0 {
				side = -1.0
			}
			back := float64(row) * 76.0
			lat := side * float64(row) * 68.0
			rawPos = Vec2{
				X: anchor.X - fwdX*back + perpX*lat,
				Y: anchor.Y - fwdY*back + perpY*lat,
			}
		}
		shipR := 28.0
		if cfg, ok := r.config.Units[slot.UnitClass]; ok {
			shipR = UnitHitboxRadius(&Unit{
				UnitType:      slot.UnitClass,
				WeightClass:   cfg.WeightClass,
				UnitSizePx:    cfg.UnitSizePx,
				IsSquadLeader: idx == 0,
			})
		}
		spawnPos := r.findNearestSafeSpawnPointLocked(rawPos, shipR, math.Max(48.0, rules.SpawnEdgeMarginPx*0.5), math.Max(24.0, rules.SpawnObstacleClearancePx*0.5))
		isLeader := idx == 0
		u := r.spawnUnitLocked(seatIdx, slot.UnitClass, spawnPos, runtimeSquadID, 1, isLeader, "wedge", "nearest_threat", idx)
		if u == nil {
			continue
		}
		u.DockID = 1
		if idx == 0 && s.Kind == SpacePiratesArena.SeatKindHuman {
			u.ManualControl = true
		}
		pilotID := slot.PilotID
		if s.Kind == SpacePiratesArena.SeatKindHuman && rules.PlayerLoadoutMode == "lobby_duel_picker" && !rules.AllowPlayerPilots {
			pilotID = 0
		}
		if pilotID > 0 {
			u.Brain.PilotID = pilotID
			u.CosmeticResolved = false
			resolveUnitCosmeticsCached(u, &r.seats)
		}
		if squadDuelOverrideKit != 0 {
			u.CosmeticKitWireID = squadDuelOverrideKit
			u.CosmeticResolved = true
		}
		if rules.FreeRespawnGranularity == "whole_squad" {
			templateEntries = append(templateEntries, PendingModeRespawn{
				UnitClass:         slot.UnitClass,
				PilotID:           pilotID,
				SquadID:           runtimeSquadID,
				BattalionID:       1,
				DockID:            1,
				IsLeader:          isLeader,
				Formation:         "wedge",
				Doctrine:          "nearest_threat",
				SlotOffset:        idx,
				WasManualControl:  u.ManualControl,
				SpawnPos:          spawnPos,
				OverrideKitWireID: squadDuelOverrideKit,
			})
		}
	}

	if rules.FreeRespawnGranularity == "whole_squad" && len(templateEntries) > 0 {
		if s.SquadTemplates == nil {
			s.SquadTemplates = make(map[int32][]PendingModeRespawn, 4)
		}
		s.SquadTemplates[runtimeSquadID] = templateEntries
	}
	if len(r.config.PilotCatalog.EnsignDefaultsByLayer) > 0 || len(r.config.PilotCatalog.DoctrinesByID) > 0 || len(r.config.PilotCatalog.PilotsByID) > 0 {
		r.rehydrateSeatUnitsWithGrandAdmiralCheckLocked(seatIdx)
	}
	s.BaseAlive = true
}

func (r *ArenaRoom) spawnFullFleetOnStartLocked(seatIdx int8, rules models.SPAGameModeRules) {
	s := &r.seats[seatIdx]
	spawned := 0
	maxCap := rules.MaxActiveUnitsPerSeat
	for _, sq := range s.Loadout.Squads {
		if len(sq.Units) == 0 {
			continue
		}
		if rules.FullFleetRespectUnitCap && maxCap > 0 && spawned >= maxCap {
			break
		}
		runtimeSquadID := r.nextRuntimeGroupID()
		battalionID := int32(1)
		if sq.ID > 4 {
			battalionID = 2
		}
		leaderIdx := sq.LeaderSlot
		if leaderIdx < 0 || leaderIdx >= len(sq.Units) {
			leaderIdx = 0
		}
		targetRef := ""
		if sq.DoctrineTargetRef != nil {
			targetRef = *sq.DoctrineTargetRef
		}
		var templateEntries []PendingModeRespawn
		if rules.FreeRespawnGranularity == "whole_squad" {
			templateEntries = make([]PendingModeRespawn, 0, len(sq.Units))
		}
		slot := 1
		for uIdx, cls := range sq.Units {
			if rules.FullFleetRespectUnitCap && maxCap > 0 && spawned >= maxCap {
				break
			}
			cfg, ok := r.config.Units[cls]
			if !ok || !cfg.IsEnabled || cfg.IsBase {
				continue
			}
			if !r.isUnitClassAllowedForSeatLocked(seatIdx, cls) {
				continue
			}
			isLeader := uIdx == leaderIdx
			offset := 0
			if !isLeader {
				offset = slot
				slot++
			}
			pt := r.launchPointForUnitLocked(seatIdx, uIdx, len(sq.Units), cls, isLeader)
			u := r.spawnUnitLocked(seatIdx, cls, pt, runtimeSquadID, battalionID, isLeader, sq.Formation, sq.Doctrine, offset)
			if u == nil {
				continue
			}
			u.DockID = sq.ID
			u.DoctrineTargetRef = targetRef
			pilotID := 0
			if uIdx < len(sq.PilotIDs) && sq.PilotIDs[uIdx] > 0 {
				pilotID = sq.PilotIDs[uIdx]
				u.Brain.PilotID = pilotID
				u.CosmeticResolved = false
			}
			resolveUnitCosmeticsCached(u, &r.seats)
			if rules.FreeRespawnGranularity == "whole_squad" {
				templateEntries = append(templateEntries, PendingModeRespawn{
					UnitClass:         cls,
					PilotID:           pilotID,
					SquadID:           runtimeSquadID,
					BattalionID:       battalionID,
					DockID:            sq.ID,
					IsLeader:          isLeader,
					Formation:         sq.Formation,
					Doctrine:          sq.Doctrine,
					DoctrineTargetRef: targetRef,
					SlotOffset:        offset,
					WasManualControl:  false,
					SpawnPos:          pt,
				})
			}
			spawned++
		}
		if rules.FreeRespawnGranularity == "whole_squad" && len(templateEntries) > 0 {
			if s.SquadTemplates == nil {
				s.SquadTemplates = make(map[int32][]PendingModeRespawn, 8)
			}
			s.SquadTemplates[runtimeSquadID] = templateEntries
		}
	}
	if spawned > 0 && (len(r.config.PilotCatalog.EnsignDefaultsByLayer) > 0 || len(r.config.PilotCatalog.DoctrinesByID) > 0 || len(r.config.PilotCatalog.PilotsByID) > 0) {
		r.rehydrateSeatUnitsWithGrandAdmiralCheckLocked(seatIdx)
	}
	s.BaseAlive = true
}

// stepModeUnitRespawnsLocked spawns queued free-respawn ships once their respawn timer expires.
func (r *ArenaRoom) stepModeUnitRespawnsLocked() {
	mode := r.activeGameModeLocked()
	rules := r.effectiveRulesLocked(mode)
	if rules.FreeUnitRespawnSec <= 0 {
		return
	}
	for i := int8(0); i < MaxSeats; i++ {
		s := &r.seats[i]
		if !s.Occupied || s.Eliminated || len(s.PendingUnitRespawns) == 0 {
			continue
		}
		remaining := s.PendingUnitRespawns[:0]
		spawnedAny := false
		for _, pr := range s.PendingUnitRespawns {
			if r.tick < pr.RespawnAtTick {
				remaining = append(remaining, pr)
				continue
			}
			shipR := 28.0
			if cfg, ok := r.config.Units[pr.UnitClass]; ok {
				shipR = UnitHitboxRadius(&Unit{
					UnitType:      pr.UnitClass,
					WeightClass:   cfg.WeightClass,
					UnitSizePx:    cfg.UnitSizePx,
					IsSquadLeader: pr.IsLeader,
				})
			}
			origin := pr.SpawnPos
			if origin == (Vec2{}) && s.HasSpawnPos {
				origin = s.SpawnPos
			}
			spawnPos := r.findNearestSafeSpawnPointLocked(origin, shipR, math.Max(48.0, rules.SpawnEdgeMarginPx*0.5), math.Max(24.0, rules.SpawnObstacleClearancePx*0.5))
			u := r.spawnUnitLocked(i, pr.UnitClass, spawnPos, pr.SquadID, pr.BattalionID, pr.IsLeader, pr.Formation, pr.Doctrine, pr.SlotOffset)
			if u == nil {
				continue
			}
			u.DockID = pr.DockID
			u.DoctrineTargetRef = pr.DoctrineTargetRef
			if rules.RespawnPreservesPilots && pr.PilotID > 0 {
				u.Brain.PilotID = pr.PilotID
				u.CosmeticResolved = false
				resolveUnitCosmeticsCached(u, &r.seats)
			}
			if pr.OverrideKitWireID != 0 {
				u.CosmeticKitWireID = pr.OverrideKitWireID
				u.CosmeticResolved = true
			}
			if pr.WasManualControl && s.Kind == SpacePiratesArena.SeatKindHuman && !r.seatHasManualUnitLocked(i) {
				u.ManualControl = true
			}
			spawnedAny = true
		}
		s.PendingUnitRespawns = remaining
		if spawnedAny {
			if len(r.config.PilotCatalog.EnsignDefaultsByLayer) > 0 || len(r.config.PilotCatalog.DoctrinesByID) > 0 || len(r.config.PilotCatalog.PilotsByID) > 0 {
				r.rehydrateSeatUnitsWithGrandAdmiralCheckLocked(i)
			}
			r.stateDirty = true
		}
	}
}

func (r *ArenaRoom) isSpawnPointSafeLocked(pt Vec2, unitR, edgeMargin, obstacleClearance float64) bool {
	if r.world == nil {
		return true
	}
	pad := math.Max(edgeMargin, unitR+24.0)
	if pt.X < pad || pt.X > r.world.ArenaWidth-pad || pt.Y < pad || pt.Y > r.world.ArenaHeight-pad {
		return false
	}
	if r.world.Env == nil {
		return true
	}
	for _, obj := range r.world.Env.Objects {
		if obj == nil || obj.ObjectType == "nebula_field" {
			continue
		}
		broad := obj.BoundingRadius + unitR + obstacleClearance
		dxObj := pt.X - obj.Center.X
		dyObj := pt.Y - obj.Center.Y
		if dxObj*dxObj+dyObj*dyObj > broad*broad {
			continue
		}
		for _, c := range obj.Components {
			if c == nil || c.Radius <= 0 {
				continue
			}
			isBlockingOrHazard := c.Kind == "solid_rock" || c.Kind == "solid_core" ||
				c.Kind == "resource_node" || c.Kind == "crater_node" ||
				c.Kind == "rift_core" || c.Kind == "gas_core" || c.Kind == "gas_deep" ||
				c.Kind == "comet_core"
			if !isBlockingOrHazard {
				continue
			}
			minD := c.Radius + unitR + obstacleClearance
			dx := pt.X - c.Pos.X
			dy := pt.Y - c.Pos.Y
			if dx*dx+dy*dy < minD*minD {
				return false
			}
		}
	}
	return true
}

func (r *ArenaRoom) findNearestSafeSpawnPointLocked(origin Vec2, unitR, edgeMargin, obstacleClearance float64) Vec2 {
	if r.isSpawnPointSafeLocked(origin, unitR, edgeMargin, obstacleClearance) {
		return origin
	}
	for _, clearScale := range [3]float64{1.0, 0.65, 0.35} {
		cl := obstacleClearance * clearScale
		for ring := 1; ring <= 8; ring++ {
			dist := float64(ring) * 68.0
			for k := 0; k < 16; k++ {
				ang := float64(k) * (2.0 * math.Pi / 16.0)
				cand := Vec2{
					X: origin.X + math.Cos(ang)*dist,
					Y: origin.Y + math.Sin(ang)*dist,
				}
				if r.isSpawnPointSafeLocked(cand, unitR, edgeMargin, cl) {
					return cand
				}
			}
		}
	}
	pad := math.Max(96.0, unitR+24.0)
	return Vec2{
		X: clampFloat(origin.X, pad, r.world.ArenaWidth-pad),
		Y: clampFloat(origin.Y, pad, r.world.ArenaHeight-pad),
	}
}

// resolveRoundSpawnsLocked computes authoritative per-seat Base and Flagship spawn positions
// honoring symmetric_random, random_safe, random_perimeter, near_base, and map_anchor modes.
func (r *ArenaRoom) resolveRoundSpawnsLocked(
	mode models.SPAGameMode,
	rules models.SPAGameModeRules,
	activeSeats []int8,
	cornerMargin float64,
) (baseSpawns [MaxSeats]Vec2, flagshipSpawns [MaxSeats]Vec2) {
	w := r.world
	anchors := w.ResolveSeatAnchors(cornerMargin)
	baseSpawns = anchors
	flagshipSpawns = anchors

	flagRadius := 56.0
	if cfg, ok := r.config.Units["flagship"]; ok {
		flagRadius = UnitHitboxRadius(&Unit{UnitType: "flagship", IsBase: true, WeightClass: cfg.WeightClass, UnitSizePx: cfg.UnitSizePx})
	}
	edgeMargin := rules.SpawnEdgeMarginPx
	if edgeMargin < 100 {
		edgeMargin = 220
	}
	maxEdge := math.Min(w.ArenaWidth, w.ArenaHeight) * 0.28
	if edgeMargin > maxEdge {
		edgeMargin = math.Max(96.0, maxEdge)
	}
	obstacleClear := rules.SpawnObstacleClearancePx
	if obstacleClear < 40 {
		obstacleClear = 120
	}
	minSep := rules.MinSpawnSeparationPx
	if minSep < 250 {
		minSep = 900
	}

	if rules.SpawnBase && rules.BaseSpawnMode == "corners" && (w.Env == nil || len(w.Env.SeatAnchors) == 0) {
		baseSpawns = DefaultWidescreenCornerAnchors(w.ArenaWidth, w.ArenaHeight, cornerMargin)
	}

	fMode := rules.FlagshipSpawnMode
	if !rules.SpawnBase && fMode == "near_base" {
		fMode = "symmetric_random"
	}

	switch fMode {
	case "map_anchor":
		flagshipSpawns = anchors
		return baseSpawns, flagshipSpawns

	case "near_base":
		cx, cy := w.ArenaWidth*0.5, w.ArenaHeight*0.5
		baseR := 69.0
		if cfg, ok := r.config.Units["corner_base"]; ok {
			baseR = UnitHitboxRadius(&Unit{UnitType: "corner_base", IsBase: true, WeightClass: cfg.WeightClass, UnitSizePx: cfg.UnitSizePx})
		}
		for _, seatIdx := range activeSeats {
			bPos := baseSpawns[seatIdx]
			ang := math.Atan2(cy-bPos.Y, cx-bPos.X)
			offset := baseR + 125.0
			cand := Vec2{
				X: clampFloat(bPos.X+math.Cos(ang)*offset, 96.0, w.ArenaWidth-96.0),
				Y: clampFloat(bPos.Y+math.Sin(ang)*offset, 96.0, w.ArenaHeight-96.0),
			}
			flagshipSpawns[seatIdx] = r.findNearestSafeSpawnPointLocked(cand, flagRadius, 96.0, 28.0)
		}
		return baseSpawns, flagshipSpawns

	case "symmetric_random":
		ordered := append([]int8(nil), activeSeats...)
		if len(ordered) >= 3 {
			for i := 1; i < len(ordered); i++ {
				cur := ordered[i]
				j := i - 1
				for j >= 0 && r.seats[ordered[j]].TeamID > r.seats[cur].TeamID {
					ordered[j+1] = ordered[j]
					j--
				}
				ordered[j+1] = cur
			}
		}
		cx, cy := w.ArenaWidth*0.5, w.ArenaHeight*0.5
		rxMax := math.Max(160.0, cx-edgeMargin)
		ryMax := math.Max(160.0, cy-edgeMargin)
		n := len(ordered)
		placed := false

		for _, relax := range [4]float64{1.0, 0.80, 0.60, 0.40} {
			effSep := minSep * relax
			effClear := obstacleClear * relax
			for attempt := 0; attempt < 90; attempt++ {
				baseAng := rand.Float64() * 2.0 * math.Pi
				radFrac := 0.45 + rand.Float64()*0.43
				pts := make([]Vec2, n)
				allOk := true
				for k := 0; k < n; k++ {
					ang := baseAng + float64(k)*(2.0*math.Pi/float64(n))
					pt := Vec2{
						X: cx + math.Cos(ang)*rxMax*radFrac,
						Y: cy + math.Sin(ang)*ryMax*radFrac,
					}
					if !r.isSpawnPointSafeLocked(pt, flagRadius, edgeMargin, effClear) {
						allOk = false
						break
					}
					pts[k] = pt
				}
				if !allOk {
					continue
				}
				for a := 0; a < n && allOk; a++ {
					for b := a + 1; b < n; b++ {
						reqSep := effSep
						if AreSeatsAllied(&r.seats, ordered[a], ordered[b]) {
							reqSep = math.Min(effSep, math.Max(260.0, effSep*0.45))
						}
						if math.Hypot(pts[a].X-pts[b].X, pts[a].Y-pts[b].Y) < reqSep {
							allOk = false
							break
						}
					}
				}
				if allOk {
					for k, seatIdx := range ordered {
						flagshipSpawns[seatIdx] = pts[k]
					}
					placed = true
					break
				}
			}
			if placed {
				break
			}
		}
		if placed {
			return baseSpawns, flagshipSpawns
		}
		fMode = "random_safe"
	}

	cx, cy := w.ArenaWidth*0.5, w.ArenaHeight*0.5
	rxMax := math.Max(160.0, cx-edgeMargin)
	ryMax := math.Max(160.0, cy-edgeMargin)
	chosen := make([]Vec2, 0, len(activeSeats))
	chosenSeats := make([]int8, 0, len(activeSeats))
	for _, seatIdx := range activeSeats {
		var best Vec2
		found := false
		for _, relax := range [4]float64{1.0, 0.78, 0.55, 0.30} {
			effSep := minSep * relax
			effClear := obstacleClear * relax
			for attempt := 0; attempt < 120; attempt++ {
				var cand Vec2
				if fMode == "random_perimeter" {
					ang := rand.Float64() * 2.0 * math.Pi
					rf := 0.76 + rand.Float64()*0.18
					cand = Vec2{
						X: cx + math.Cos(ang)*rxMax*rf,
						Y: cy + math.Sin(ang)*ryMax*rf,
					}
				} else {
					cand = Vec2{
						X: edgeMargin + rand.Float64()*math.Max(1.0, w.ArenaWidth-edgeMargin*2.0),
						Y: edgeMargin + rand.Float64()*math.Max(1.0, w.ArenaHeight-edgeMargin*2.0),
					}
				}
				if !r.isSpawnPointSafeLocked(cand, flagRadius, edgeMargin, effClear) {
					continue
				}
				sepOk := true
				for prevIdx, prev := range chosen {
					reqSep := effSep
					if AreSeatsAllied(&r.seats, seatIdx, chosenSeats[prevIdx]) {
						reqSep = math.Min(effSep, math.Max(260.0, effSep*0.45))
					}
					if math.Hypot(cand.X-prev.X, cand.Y-prev.Y) < reqSep {
						sepOk = false
						break
					}
				}
				if sepOk {
					best = cand
					found = true
					break
				}
			}
			if found {
				break
			}
		}
		if !found {
			best = r.findNearestSafeSpawnPointLocked(anchors[seatIdx], flagRadius, 96.0, 32.0)
		}
		flagshipSpawns[seatIdx] = best
		chosen = append(chosen, best)
		chosenSeats = append(chosenSeats, seatIdx)
	}
	return baseSpawns, flagshipSpawns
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
