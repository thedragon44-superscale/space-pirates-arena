package spacePiratesArena

import (
	"math"

	"space-pirates-arena-server/internal/models"
)

const (
	selfDefenseWindowTicks = 4 * TickRateHz
)

// ============================================================================
// 4. COMBAT, INDIVIDUAL PROTOCOLS & PRE-CONFIGURED SQUAD AI
// ============================================================================

// combatFieldContext coordinates inter-squad target spreading and escort distribution once per tick
// so separate squads fan out across multiple enemy harvesters/lanes rather than dogpiling one unit.
type combatFieldContext struct {
	targetLoadBySeat    [MaxSeats]map[string]int
	harvEscortsBySeat   [MaxSeats]map[string]int
	squadEscortVIP      map[squadKey]*Unit
	squadLeaders        map[squadKey]*Unit
	dockSquadLeader     [MaxSeats]map[int]*Unit
	resources           map[string]models.SPAResource
	seats               *[MaxSeats]Seat
	sharedAlliedHealing bool
	friendlyFire        bool
}

func buildCombatFieldContext(unitsBySeat *[MaxSeats][]*Unit) combatFieldContext {
	return buildCombatFieldContextWithScratch(unitsBySeat, nil)
}

func buildCombatFieldContextWithScratch(unitsBySeat *[MaxSeats][]*Unit, scratch *aiTickScratch) combatFieldContext {
	var ctx combatFieldContext
	if scratch != nil {
		if scratch.combatSquadEscortVIP == nil {
			scratch.combatSquadEscortVIP = make(map[squadKey]*Unit, 8)
		} else {
			clear(scratch.combatSquadEscortVIP)
		}
		ctx.squadEscortVIP = scratch.combatSquadEscortVIP
	} else {
		ctx.squadEscortVIP = make(map[squadKey]*Unit, 8)
	}
	for s := 0; s < MaxSeats; s++ {
		if scratch != nil {
			if scratch.combatTargetLoad[s] == nil {
				scratch.combatTargetLoad[s] = make(map[string]int, 16)
			} else {
				clear(scratch.combatTargetLoad[s])
			}
			if scratch.combatHarvEscorts[s] == nil {
				scratch.combatHarvEscorts[s] = make(map[string]int, 8)
			} else {
				clear(scratch.combatHarvEscorts[s])
			}
			ctx.targetLoadBySeat[s] = scratch.combatTargetLoad[s]
			ctx.harvEscortsBySeat[s] = scratch.combatHarvEscorts[s]
		} else {
			ctx.targetLoadBySeat[s] = make(map[string]int, 16)
			ctx.harvEscortsBySeat[s] = make(map[string]int, 8)
		}
		for _, u := range unitsBySeat[s] {
			if u == nil || u.IsDestroyed || u.IsBase || u.IsHarvester || isRepairUnit(u) {
				continue
			}
			// Only count actively engaging/seeking squad leaders (and solo attackers), NOT escorts guarding VIPs
			if u.AIState == "ESCORT" || u.AIState == "RETREAT" {
				continue
			}
			// Count each squad once via its Squad Leader (plus solo units) so intra-squad focus fire
			// stays intact while separate squads spread across distinct targets.
			isGroupLead := u.SquadID <= 0 || u.IsSquadLeader
			if isGroupLead && u.CachedTargetID != "" {
				ctx.targetLoadBySeat[s][u.CachedTargetID]++
			}
		}
	}
	return ctx
}

func stepCombatUnitAI(
	u *Unit,
	squadLeader *Unit,
	battalionAnchor *Unit,
	bases [MaxSeats]*Unit,
	units map[string]*Unit,
	unitsBySeat *[MaxSeats][]*Unit,
	seats *[MaxSeats]Seat,
	world *WorldState,
	tuning models.SPATuningConfig,
	currentTick uint64,
) {
	homeSpawn := world.SeatAnchor(u.SeatIndex, tuning.CornerBaseMargin)
	stepCombatUnitAIWithSquad(u, squadLeader, nil, 0, battalionAnchor, bases, homeSpawn, units, unitsBySeat, seats, world, tuning, currentTick, nil)
}

func stepCombatUnitAIWithSquad(
	u *Unit,
	squadLeader *Unit,
	squadHarvester *Unit,
	leaderCruiseCap float64,
	battalionAnchor *Unit,
	bases [MaxSeats]*Unit,
	homeSpawn Vec2,
	units map[string]*Unit,
	unitsBySeat *[MaxSeats][]*Unit,
	seats *[MaxSeats]Seat,
	world *WorldState,
	tuning models.SPATuningConfig,
	currentTick uint64,
	combatCtx *combatFieldContext,
) {
	u.IsFiring = false
	if tuning.AITargeting.RetaliationWindowSec <= 0 || tuning.AIManeuver.KiteFracDefault <= 0 {
		tuning = models.NormalizeSPATuningConfig(tuning)
	}
	aiM := tuning.AIManeuver
	effSpeed := u.Speed * unitEnvSpeedScale(u, world, tuning)

	// Universal retaliation: any combat ship hit recently can fight back at its attacker,
	// bounded below so stray hits do not pull escorts or reforming wingmen off duty.
	retal := resolveRetaliationTarget(u, units, seats, currentTick, tuning.AITargeting)

	if evade, urgent := ComputeHazardAvoidanceVector(u, world); urgent {
		u.AIState = "EVADE"
		evadeCourse := math.Atan2(evade.Y, evade.X)
		aimTarget := retal
		if aimTarget == nil {
			aimTarget = findOpportunisticInRangeTarget(u, unitsBySeat, seats, world)
		}
		aiming := aimNoseAndFire(u, aimTarget, world)
		if !aiming {
			u.Angle = rotateTowards(u.Angle, evadeCourse, u.TurnRate*1.4)
		}
		applyDecoupledThrust(u, evadeCourse, effSpeed*1.1)
		clampUnitPos(u, world)
		return
	}

	// Behavior is strictly governed by the hydrated Pilot Brain (or legacy squad doctrine);
	// unit_class governs physics/weapons only and never dictates AI behavior.
	behavior := u.Doctrine
	if u.Brain.Hydrated {
		behavior = projectBrainToDoctrineKey(u)
	}

	// Disengagement threshold: governed by Pilot Brain tactical/base disengage_hp_pct (or chassis retreat morale).
	// Uses min(averageHullRatio, minHullRatio) because a 4-quadrant ship dies when ANY single quadrant hits 0,
	// with Retreating hysteresis so retreating ships recover shields cleanly near their anchor without 160px jitter.
	disengageThreshold := u.ExtendedStats.RetreatMoraleThreshold
	if u.Brain.Hydrated {
		if brainDisengage := u.Brain.EffectiveDisengageHPPct(); brainDisengage > disengageThreshold {
			disengageThreshold = brainDisengage
		}
	}
	if !u.IsBase && !u.IsHarvester && disengageThreshold > 0 {
		myBase := bases[u.SeatIndex]
		if myBase != nil && !myBase.IsDestroyed {
			hullHealth := math.Min(averageHullRatio(u), minHullRatio(u))
			distToBase := math.Hypot(myBase.Pos.X-u.Pos.X, myBase.Pos.Y-u.Pos.Y)
			if !u.Retreating {
				recoveredSinceHit := u.ShieldBase > 0 && averageShieldRatio(u) >= aiM.DisengageShieldRecoveryPct &&
					u.LastDamagedTick > 0 && currentTick > u.LastDamagedTick+6*TickRateHz
				if hullHealth <= disengageThreshold && !recoveredSinceHit &&
					(u.ShieldBase <= 0 || averageShieldRatio(u) < aiM.DisengageShieldRecoveryPct || distToBase > 260.0) {
					u.Retreating = true
				}
			} else {
				hullHealed := hullHealth > math.Min(0.95, disengageThreshold+aiM.DisengageHullHysteresis)
				shieldsRecoveredAtAnchor := distToBase <= 220.0 && (u.ShieldBase <= 0 || averageShieldRatio(u) >= aiM.DisengageShieldRecoveryPct)
				if hullHealed || shieldsRecoveredAtAnchor {
					u.Retreating = false
				}
			}
			if u.Retreating {
				opp := retal
				if opp == nil {
					opp = findOpportunisticInRangeTarget(u, unitsBySeat, seats, world)
				}
				if distToBase > 175.0 {
					u.AIState = "RETREAT"
					aiming := aimNoseAndFire(u, opp, world)
					moveTowardsPointDecoupled(u, myBase.Pos, effSpeed*1.05, 110.0, !aiming, world)
					clampUnitPos(u, world)
				} else {
					holdAtPrimaryAnchor(u, myBase, homeSpawn, effSpeed, opp, world)
					u.AIState = "RETREAT"
				}
				return
			}
		} else {
			u.Retreating = false
		}
	} else {
		u.Retreating = false
	}

	// True non-firing shield wall chassis (e.g., aegis_wall — checked via ChassisBase.CanFire
	// so temporarily disarmed combat ships do not morph into shield walls) hold a forward Bulwark Screen vector.
	isNonFiringChassis := !u.CanFire && !u.ChassisBase.CanFire
	if isNonFiringChassis && !u.IsHarvester && !isRepairUnit(u) && !u.IsBase {
		stepBulwarkScreenAI(u, bases, homeSpawn, unitsBySeat, seats, effSpeed, world)
		return
	}

	// Resolve squad leader target for coordinated squad focus-fire
	leaderTargetID := ""
	if squadLeader != nil && !squadLeader.IsDestroyed && squadLeader.ID != u.ID && !squadLeader.IsHarvester {
		leaderTargetID = squadLeader.CachedTargetID
	}

	// Escort VIP & Map-Destination resolution:
	// 0. ForceBaseDefense (Flagship lost in Base Defense) overrides all offensive postures
	// 1. Mixed harvester+combat squads ALWAYS escort their own squad's harvester first
	// 2. Hydrated Pilot Brain resolves strategic posture strictly from MacroObjective + TargetPriority
	//    (never inverted by stale sq.DoctrineTargetRef), scaled by EffectiveAggression
	// 3. Legacy non-hydrated units retain map-doctrine & DoctrineTargetRef handling
	var escortVIP *Unit
	peelScale := 1.0
	if u.Brain.Hydrated {
		peelScale = 0.75 + 0.55*u.Brain.EffectiveAggression
	}
	escortPeelRange := aiM.EscortPeelBase * peelScale
	escortOrbitR := 95.0
	var mapObjPos Vec2
	mapObjOrbitR := 140.0
	mapObjPeelR := 600.0 * peelScale
	hasMapObj := false
	isMapDoctrine := !u.Brain.Hydrated && (behavior == "resource_hunter" || behavior == "cargo_hunter" || behavior == "structure_hunter")
	setAnchorFallback := func(peelR float64) {
		if myAnchor := bases[u.SeatIndex]; myAnchor != nil && !myAnchor.IsDestroyed {
			escortVIP = myAnchor
			escortPeelRange = peelR * peelScale
			escortOrbitR = math.Max(165.0, UnitHitboxRadius(myAnchor)+UnitHitboxRadius(u)+85.0)
		} else {
			isMapDoctrine = true
			hasMapObj = true
			mapObjPos = homeSpawn
			mapObjOrbitR = 140.0
			mapObjPeelR = peelR * peelScale
		}
	}

	if u.ForceBaseDefense {
		if myStationaryBase := findSeatStationaryBase(u.SeatIndex, unitsBySeat); myStationaryBase != nil {
			escortVIP = myStationaryBase
			escortPeelRange = 620.0 * peelScale
			escortOrbitR = math.Max(185.0, UnitHitboxRadius(myStationaryBase)+UnitHitboxRadius(u)+95.0)
		} else {
			setAnchorFallback(620.0)
		}
	} else if squadHarvester != nil && !squadHarvester.IsDestroyed {
		escortVIP = squadHarvester
	} else if u.Brain.Hydrated {
		// Hydrated Pilot Brain strategic posture (unified 8-macro catalog + legacy aliases)
		if isBrainFlagshipEscort(u) && !isBrainEnemyBaseSiege(u) && !isBrainEnemyFlagshipHunt(u) {
			if myFlagship := findSeatMobileFlagship(u.SeatIndex, unitsBySeat); myFlagship != nil {
				escortVIP = myFlagship
				escortPeelRange = aiM.EscortPeelAnchor * peelScale
				escortOrbitR = math.Max(165.0, UnitHitboxRadius(myFlagship)+UnitHitboxRadius(u)+85.0)
			} else if myStationaryBase := findSeatStationaryBase(u.SeatIndex, unitsBySeat); myStationaryBase != nil {
				escortVIP = myStationaryBase
				escortPeelRange = aiM.EscortPeelAnchor * peelScale
				escortOrbitR = math.Max(185.0, UnitHitboxRadius(myStationaryBase)+UnitHitboxRadius(u)+95.0)
			} else {
				setAnchorFallback(aiM.EscortPeelAnchor)
			}
		} else if isBrainHomeDefense(u) && !isBrainEnemyBaseSiege(u) && !isBrainEnemyFlagshipHunt(u) {
			if myStationaryBase := findSeatStationaryBase(u.SeatIndex, unitsBySeat); myStationaryBase != nil {
				escortVIP = myStationaryBase
				escortPeelRange = aiM.EscortPeelAnchor * peelScale
				escortOrbitR = math.Max(185.0, UnitHitboxRadius(myStationaryBase)+UnitHitboxRadius(u)+95.0)
			} else {
				setAnchorFallback(aiM.EscortPeelAnchor)
			}
		} else if u.Brain.MacroObjective == "defend_ally_harvesters" ||
			u.Brain.MacroObjective == "escort_convoy" || u.Brain.MacroObjective == "economic_harvest" ||
			(u.Brain.MacroDegraded && u.Brain.TargetPriority == "ally_harvester_escort" && (u.Brain.MacroObjective == "combat_skirmish" || u.Brain.MacroObjective == "balanced_skirmish")) {
			key := squadKey{seat: u.SeatIndex, squadID: u.SquadID}
			if u.SquadID > 0 && !u.IsSquadLeader && combatCtx != nil {
				if leadVIP := combatCtx.squadEscortVIP[key]; leadVIP != nil && !leadVIP.IsDestroyed {
					escortVIP = leadVIP
				}
			}
			if escortVIP == nil {
				escortVIP = findBestFriendlyHarvesterToEscort(u, unitsBySeat[u.SeatIndex], combatCtx)
				if escortVIP != nil && u.SquadID > 0 && u.IsSquadLeader && combatCtx != nil {
					combatCtx.squadEscortVIP[key] = escortVIP
				}
			}
			if escortVIP == nil {
				setAnchorFallback(520.0)
			}
		} else if u.Brain.MacroObjective == "gatekeep_resource_node" || u.Brain.MacroObjective == "map_control" {
			var resMap map[string]models.SPAResource
			if combatCtx != nil {
				resMap = combatCtx.resources
			}
			if pos, orbitR, ok := findMapControlObjectiveWithTier(u, homeSpawn, world, resMap, u.Brain.MacroResourceTier); ok {
				isMapDoctrine = true
				mapObjPos, mapObjOrbitR, mapObjPeelR, hasMapObj = pos, orbitR, 650.0*peelScale, true
			}
		} else if u.Brain.MacroObjective == "attack_enemy_harvesters" || u.Brain.MacroObjective == "cargo_raid" {
			// Contest live cargo drops when present; otherwise freely hunt enemy cargo carriers & harvesters
			if pos, ok := findCargoHunterObjective(u, world); ok {
				isMapDoctrine = true
				mapObjPos, mapObjOrbitR, mapObjPeelR, hasMapObj = pos, 85.0, 560.0*peelScale, true
			}
		}
	} else if behavior == "base" && u.DoctrineTargetRef == "ally" {
		if myStationaryBase := findSeatStationaryBase(u.SeatIndex, unitsBySeat); myStationaryBase != nil {
			escortVIP = myStationaryBase
			escortPeelRange = aiM.EscortPeelAnchor
			escortOrbitR = math.Max(185.0, UnitHitboxRadius(myStationaryBase)+UnitHitboxRadius(u)+95.0)
		} else {
			setAnchorFallback(aiM.EscortPeelAnchor)
		}
	} else if behavior == "defend_flagship" || (behavior == "flagship" && u.DoctrineTargetRef == "ally") {
		if myAnchor := bases[u.SeatIndex]; myAnchor != nil && !myAnchor.IsDestroyed {
			escortVIP = myAnchor
			escortPeelRange = aiM.EscortPeelAnchor
			escortOrbitR = math.Max(185.0, UnitHitboxRadius(myAnchor)+UnitHitboxRadius(u)+95.0)
		} else {
			setAnchorFallback(aiM.EscortPeelAnchor)
		}
	} else if behavior == "aegis_repair" || behavior == "healing_loop" {
		escortVIP = findFriendlyRepairVIP(u, squadLeader, unitsBySeat[u.SeatIndex])
		escortPeelRange = 420.0
		escortOrbitR = 90.0
		if escortVIP == nil && behavior == "healing_loop" {
			setAnchorFallback(520.0)
		}
	} else if behavior == "harvester_escort" {
		key := squadKey{seat: u.SeatIndex, squadID: u.SquadID}
		if u.SquadID > 0 && !u.IsSquadLeader && combatCtx != nil {
			if leadVIP := combatCtx.squadEscortVIP[key]; leadVIP != nil && !leadVIP.IsDestroyed && (u.DoctrineTargetRef == "" || leadVIP.UnitType == u.DoctrineTargetRef) {
				escortVIP = leadVIP
			}
		}
		if escortVIP == nil {
			escortVIP = findBestFriendlyHarvesterByClassToEscort(u, u.DoctrineTargetRef, unitsBySeat[u.SeatIndex], combatCtx)
			if escortVIP != nil && u.SquadID > 0 && u.IsSquadLeader && combatCtx != nil {
				combatCtx.squadEscortVIP[key] = escortVIP
			}
		}
		if escortVIP == nil {
			setAnchorFallback(520.0)
		}
	} else if behavior == "escort_harvesters" || behavior == "escort_interceptor" || behavior == "harvester_gather_return" || behavior == "harvesting_loop" {
		key := squadKey{seat: u.SeatIndex, squadID: u.SquadID}
		if u.SquadID > 0 && !u.IsSquadLeader && combatCtx != nil {
			if leadVIP := combatCtx.squadEscortVIP[key]; leadVIP != nil && !leadVIP.IsDestroyed {
				escortVIP = leadVIP
			}
		}
		if escortVIP == nil {
			escortVIP = findBestFriendlyHarvesterToEscort(u, unitsBySeat[u.SeatIndex], combatCtx)
			if escortVIP != nil && u.SquadID > 0 && u.IsSquadLeader && combatCtx != nil {
				combatCtx.squadEscortVIP[key] = escortVIP
			}
		}
		if escortVIP == nil && behavior == "harvesting_loop" {
			setAnchorFallback(520.0)
		}
	} else if isMapDoctrine {
		switch behavior {
		case "resource_hunter":
			if pos, orbitR, ok := findResourceHunterObjective(u, u.DoctrineTargetRef, world); ok {
				mapObjPos, mapObjOrbitR, mapObjPeelR, hasMapObj = pos, orbitR, 600.0, true
			}
		case "cargo_hunter":
			if pos, ok := findCargoHunterObjective(u, world); ok {
				mapObjPos, mapObjOrbitR, mapObjPeelR, hasMapObj = pos, 85.0, 550.0, true
			}
		case "structure_hunter":
			if pos, orbitR, ok := findStructureHunterObjective(u, u.DoctrineTargetRef, world); ok {
				mapObjPos, mapObjOrbitR, mapObjPeelR, hasMapObj = pos, orbitR, 650.0, true
			}
		}
		if !hasMapObj {
			isMapDoctrine = false
			setAnchorFallback(540.0)
		}
	}

	// Honor explicit PilotBrainRuntime doctrine overrides (parsed once at hydration)
	if u.Brain.Hydrated {
		if u.Brain.EscortPeelRangeOverride > 0 {
			escortPeelRange = u.Brain.EscortPeelRangeOverride
		}
		if u.Brain.EscortOrbitRadiusOverride > 0 {
			minClear := 40.0
			if escortVIP != nil && !escortVIP.IsDestroyed {
				minClear = UnitHitboxRadius(escortVIP) + UnitHitboxRadius(u) + 24.0
			}
			escortOrbitR = math.Max(minClear, u.Brain.EscortOrbitRadiusOverride)
		}
	}

	// Staggered target selection cache (~10Hz per unit, immediate invalidation on death)
	var target *Unit
	if u.CachedTargetID != "" && currentTick < u.NextTargetEvalTick {
		if cand, ok := units[u.CachedTargetID]; ok && cand != nil && !cand.IsDestroyed && !AreSeatsAllied(seats, u.SeatIndex, cand.SeatIndex) && cand.SeatIndex >= 0 {
			target = cand
		}
	}
	if target == nil {
		prevTargetID := u.CachedTargetID
		isGroupLead := u.SquadID <= 0 || u.IsSquadLeader
		target = selectHostileTargetWithCtxAndTuning(u, behavior, leaderTargetID, bases, unitsBySeat, seats, world, tuning, combatCtx)
		if target != nil {
			u.CachedTargetID = target.ID
		} else {
			u.CachedTargetID = ""
		}
		// Immediately update group target saturation ONLY if this unit will actually engage `target`
		// (don't let passive VIP escorts reserve distant enemy harvesters they won't chase).
		isPassiveEscort := escortVIP != nil && (target == nil || math.Hypot(target.Pos.X-escortVIP.Pos.X, target.Pos.Y-escortVIP.Pos.Y) > escortPeelRange)
		if combatCtx != nil && isGroupLead && !isPassiveEscort && u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats && prevTargetID != u.CachedTargetID {
			if prevTargetID != "" && combatCtx.targetLoadBySeat[u.SeatIndex][prevTargetID] > 0 {
				combatCtx.targetLoadBySeat[u.SeatIndex][prevTargetID]--
			}
			if u.CachedTargetID != "" {
				combatCtx.targetLoadBySeat[u.SeatIndex][u.CachedTargetID]++
			}
		}
		// Spread target re-scans across ticks so full fleets never spike simultaneously
		stagger := uint64(0)
		if len(u.ID) > 0 {
			stagger = uint64(u.ID[len(u.ID)-1]) % 6
		}
		u.NextTargetEvalTick = currentTick + 6 + stagger
	}

	// Squad / Battalion leash hysteresis evaluation BEFORE chasing distant retaliation targets
	hasSquadLeader := u.SquadID > 0 && !u.IsSquadLeader && squadLeader != nil && !squadLeader.IsDestroyed && squadLeader.ID != u.ID
	hasBattalionAnchor := !hasSquadLeader && u.BattalionID > 0 && !u.IsCommandShip && battalionAnchor != nil && !battalionAnchor.IsDestroyed && battalionAnchor.ID != u.ID

	var formPt Vec2
	var distForm float64
	if hasSquadLeader {
		formPt = computeFormationSlot(squadLeader, u, u.Formation, u.SlotOffset)
		formPt = clampSlotClearOfAnchor(formPt, u, escortVIP, world)
		if u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
			formPt = clampSlotClearOfAnchor(formPt, u, bases[u.SeatIndex], world)
		}
		distForm = math.Hypot(formPt.X-u.Pos.X, formPt.Y-u.Pos.Y)
		leashScale := 1.0
		if u.Brain.Hydrated {
			// High CohesionWeight tightens squad leash (LeashMinScale); low CohesionWeight allows wider skirmish roam (LeashMaxScale)
			leashScale = aiM.LeashMaxScale - (aiM.LeashMaxScale-aiM.LeashMinScale)*u.Brain.EffectiveCohesion
		}
		maxLeash := tuning.SquadLeashRadius * 1.45 * leashScale
		if u.ExtendedStats.SquadCohesionLeashRange > 0 && u.ExtendedStats.SquadCohesionLeashRange < maxLeash {
			maxLeash = u.ExtendedStats.SquadCohesionLeashRange
		}
		rejoinDist := maxLeash * 0.62
		if u.Reforming {
			if distForm <= rejoinDist && (target != nil || retal != nil) {
				u.Reforming = false
			}
		} else if distForm > maxLeash {
			u.Reforming = true
		}
	} else if hasBattalionAnchor {
		distAnchor := math.Hypot(battalionAnchor.Pos.X-u.Pos.X, battalionAnchor.Pos.Y-u.Pos.Y)
		if u.Reforming {
			if distAnchor <= 215.0 && (target != nil || retal != nil) {
				u.Reforming = false
			}
		} else if distAnchor > 340.0 {
			u.Reforming = true
		}
	} else {
		u.Reforming = false
	}

	// Bounded retaliation: fight back immediately UNLESS doing so would pull a reforming wingman
	// further from its squad or drag a harvester escort far away from its VIP.
	if retal != nil && !u.Reforming {
		allowRetal := true
		if behavior == "base" && u.DoctrineTargetRef != "ally" && target != nil && target.IsBase && target.UnitType != "flagship" {
			allowRetal = false
		}
		if escortVIP != nil {
			if math.Hypot(retal.Pos.X-escortVIP.Pos.X, retal.Pos.Y-escortVIP.Pos.Y) > escortPeelRange+20.0 {
				allowRetal = false
			}
		}
		if allowRetal {
			u.AIState = "RETALIATE"
			dx := retal.Pos.X - u.Pos.X
			dy := retal.Pos.Y - u.Pos.Y
			dRetal := math.Sqrt(dx*dx + dy*dy)
			engageTargetWithLOSTuning(u, retal, dRetal, effSpeed, world, aiM)
			clampUnitPos(u, world)
			return
		}
	}

	// Escort VIP protocol (harvesters, own flagship/base defense, and repair-ship bodyguards)
	if escortVIP != nil {
		distVIP := math.Hypot(escortVIP.Pos.X-u.Pos.X, escortVIP.Pos.Y-u.Pos.Y)
		peelTarget := target
		if retal != nil && math.Hypot(retal.Pos.X-escortVIP.Pos.X, retal.Pos.Y-escortVIP.Pos.Y) <= escortPeelRange {
			peelTarget = retal
		}
		if peelTarget == nil || math.Hypot(peelTarget.Pos.X-escortVIP.Pos.X, peelTarget.Pos.Y-escortVIP.Pos.Y) > escortPeelRange {
			if distVIP > escortOrbitR+30.0 || peelTarget == nil || escortVIP.IsBase {
				u.AIState = "ESCORT"
				aimCand := retal
				if aimCand == nil {
					aimCand = findOpportunisticInRangeTarget(u, unitsBySeat, seats, world)
				}
				aiming := aimNoseAndFire(u, aimCand, world)
				// When an escorting squad has a living Squad Leader near the VIP, wingmen hold their
				// configured squad formation relative to the leader instead of piling onto the VIP ring.
				if hasSquadLeader &&
					(squadLeader.ID == escortVIP.ID || math.Hypot(squadLeader.Pos.X-escortVIP.Pos.X, squadLeader.Pos.Y-escortVIP.Pos.Y) <= escortOrbitR+260.0) {
					routed := routeSlotAroundAnchor(u, formPt, escortVIP, world)
					moveTowardsFormationSlot(u, routed, squadLeader.Vel, effSpeed, !aiming, world)
				} else {
					slot := computeAnchorGuardSlot(u, escortVIP, homeSpawn, escortOrbitR, world)
					slot = routeSlotAroundAnchor(u, slot, escortVIP, world)
					moveTowardsFormationSlot(u, slot, escortVIP.Vel, effSpeed, !aiming, world)
				}
				clampUnitPos(u, world)
				return
			}
		}
	}

	// Pre-configured squad formation cohesion with hysteresis & leader velocity matching
	if hasSquadLeader && (target == nil || u.Reforming) {
		u.AIState = "FORM"
		opp := retal
		if opp == nil {
			opp = target
		}
		if opp == nil {
			opp = findOpportunisticInRangeTarget(u, unitsBySeat, seats, world)
		}
		aiming := aimNoseAndFire(u, opp, world)
		moveTowardsFormationSlot(u, formPt, squadLeader.Vel, effSpeed*1.05, !aiming, world)
		clampUnitPos(u, world)
		return
	} else if hasBattalionAnchor && (target == nil || u.Reforming) {
		u.AIState = "BATTALION"
		opp := retal
		if opp == nil {
			opp = target
		}
		if opp == nil {
			opp = findOpportunisticInRangeTarget(u, unitsBySeat, seats, world)
		}
		aiming := aimNoseAndFire(u, opp, world)
		battOrbitR := math.Max(110.0, UnitHitboxRadius(battalionAnchor)+UnitHitboxRadius(u)+56.0)
		battSlot := computeAnchorGuardSlot(u, battalionAnchor, homeSpawn, battOrbitR, world)
		battSlot = routeSlotAroundAnchor(u, battSlot, battalionAnchor, world)
		moveTowardsFormationSlot(u, battSlot, battalionAnchor.Vel, effSpeed, !aiming, world)
		clampUnitPos(u, world)
		return
	}

	// Map-destination doctrine patrol/contest protocol (resource_hunter, cargo_hunter, structure_hunter)
	if isMapDoctrine && hasMapObj && escortVIP == nil {
		contestTarget := target
		if retal != nil && math.Hypot(retal.Pos.X-mapObjPos.X, retal.Pos.Y-mapObjPos.Y) <= mapObjPeelR {
			contestTarget = retal
		}
		if contestTarget == nil || math.Hypot(contestTarget.Pos.X-mapObjPos.X, contestTarget.Pos.Y-mapObjPos.Y) > mapObjPeelR {
			u.AIState = "PATROL"
			u.SweepPhase += 0.03
			slotSpread := float64((u.SlotOffset+int(u.SeqID))%5) * (2.0 * math.Pi / 5.0)
			ang := slotSpread + math.Sin(u.SweepPhase)*0.6
			orbitPt := Vec2{
				X: clampFloat(mapObjPos.X+math.Cos(ang)*mapObjOrbitR, 48.0, world.ArenaWidth-48.0),
				Y: clampFloat(mapObjPos.Y+math.Sin(ang)*mapObjOrbitR, 48.0, world.ArenaHeight-48.0),
			}
			aimCand := retal
			if aimCand == nil {
				aimCand = findOpportunisticInRangeTarget(u, unitsBySeat, seats, world)
			}
			aiming := aimNoseAndFire(u, aimCand, world)
			moveTowardsPointDecoupled(u, orbitPt, effSpeed*0.95, mapObjOrbitR*0.65, !aiming, world)
			clampUnitPos(u, world)
			return
		}
	}

	if target == nil {
		if behavior == "nearest_threat" || behavior == "flagship" || behavior == "harvester_escort" || behavior == "harvesting_loop" || behavior == "healing_loop" || isMapDoctrine {
			opp := retal
			if opp == nil {
				opp = findOpportunisticInRangeTarget(u, unitsBySeat, seats, world)
			}
			holdAtPrimaryAnchor(u, bases[u.SeatIndex], homeSpawn, effSpeed, opp, world)
			return
		}
		u.AIState = "PATROL"
		homePos := homeSpawn
		if myBase := bases[u.SeatIndex]; myBase != nil && !myBase.IsDestroyed {
			homePos = myBase.Pos
		}
		patrolPt := computeCombatPatrolPoint(u, homePos, world)
		moveTowardsPointDecoupled(u, patrolPt, effSpeed*0.8, 140.0, true, world)
		clampUnitPos(u, world)
		return
	}

	// Opportunistic in-range fire while closing on a distant objective
	dx := target.Pos.X - u.Pos.X
	dy := target.Pos.Y - u.Pos.Y
	dist := math.Sqrt(dx*dx + dy*dy)
	engageThreshold := u.ProjectileRange * 1.15
	if engageThreshold <= 0 {
		engageThreshold = 480.0
	}

	// Out-of-combat cruise pacing for fast Squad Leaders so slower wingmen stay in formation
	moveSpeed := effSpeed
	if u.IsSquadLeader && leaderCruiseCap > 0 && dist > engageThreshold && retal == nil {
		if leaderCruiseCap < moveSpeed {
			moveSpeed = leaderCruiseCap
		}
	}

	isHarvInterdict := target.IsHarvester && (behavior == "raid_harvesters" || behavior == "harvester_hunter" ||
		(u.Brain.Hydrated &&
			(u.Brain.TargetPriority == "harvesters" || u.Brain.TargetPriority == "cargo_carriers") &&
			(u.Brain.MacroDegraded || u.Brain.TargetingMacroOverrideAllowed || models.IsTargetPriorityCompatibleWithMacro(u.Brain.MacroObjective, u.Brain.TargetPriority))))
	var interdictHome Vec2
	var interdictBaseR float64
	if isHarvInterdict {
		interdictHome = world.SeatAnchor(target.SeatIndex, tuning.CornerBaseMargin)
		if target.SeatIndex >= 0 && int(target.SeatIndex) < MaxSeats {
			if eb := bases[target.SeatIndex]; eb != nil && !eb.IsDestroyed {
				interdictHome = eb.Pos
				interdictBaseR = UnitHitboxRadius(eb)
			}
		}
	}

	if dist > engageThreshold {
		if opp := findOpportunisticInRangeTarget(u, unitsBySeat, seats, world); opp != nil && opp.ID != target.ID {
			u.AIState = "ENGAGE"
			aiming := aimNoseAndFire(u, opp, world)
			dest := target.Pos
			if isHarvInterdict {
				dest = computeHarvesterInterdictPoint(u, target, interdictHome, interdictBaseR, dist, moveSpeed, u.OptimalRange, world)
			}
			moveTowardsPointDecoupled(u, dest, moveSpeed, u.OptimalRange*0.8, !aiming, world)
			clampUnitPos(u, world)
			return
		}
	}

	if isHarvInterdict {
		u.AIState = "INTERDICT"
		engageHarvesterInterdict(u, target, interdictHome, interdictBaseR, dist, moveSpeed, world)
		clampUnitPos(u, world)
		return
	}

	// Tactical screen_intercept maneuver: position on an intercept picket line between the defended anchor
	// (escort VIP or defended friendly base/flagship) and the approaching hostile threat while firing continuously.
	// Never falls back to home base when an active Macro is offensive/skirmish/gatekeep, or when an unled
	// squad is explicitly targeting enemy bases/flagships/harvesters.
	if u.Brain.Hydrated && u.Brain.TacticalManeuver == "screen_intercept" && !target.IsBase &&
		(u.Brain.MacroDegraded || u.Brain.TacticalMacroOverrideAllowed || models.IsTacticalManeuverCompatibleWithMacro(u.Brain.MacroObjective, u.Brain.TacticalManeuver)) {
		screenAnchor := escortVIP
		isOffensiveTarget := u.Brain.TargetPriority == "enemy_base" ||
			u.Brain.TargetPriority == "flagship" ||
			u.Brain.TargetPriority == "harvesters" ||
			u.Brain.TargetPriority == "cargo_carriers"
		if screenAnchor == nil && (isBrainHomeDefense(u) || isBrainFlagshipEscort(u) || (u.Brain.MacroDegraded && !isOffensiveTarget)) {
			screenAnchor = bases[u.SeatIndex]
		}
		if screenAnchor != nil && !screenAnchor.IsDestroyed {
			u.AIState = "SCREEN"
			engageScreenIntercept(u, screenAnchor, target, dist, moveSpeed, world)
			clampUnitPos(u, world)
			return
		}
	}

	u.AIState = "ENGAGE"
	engageTargetWithLOSTuning(u, target, dist, moveSpeed, world, aiM)
	clampUnitPos(u, world)
}

func resolveRetaliationTarget(u *Unit, units map[string]*Unit, seats *[MaxSeats]Seat, currentTick uint64, aiT models.AITargetingTuning) *Unit {
	if u.LastAttackerID == "" {
		return nil
	}
	retalWindowTicks := uint64(math.Round(aiT.RetaliationWindowSec * TickRateHz))
	if retalWindowTicks == 0 {
		retalWindowTicks = selfDefenseWindowTicks
	}
	if currentTick < u.LastAttackedTick || currentTick-u.LastAttackedTick > retalWindowTicks {
		u.LastAttackerID = ""
		return nil
	}
	attacker, ok := units[u.LastAttackerID]
	if !ok || attacker == nil || attacker.IsDestroyed || AreSeatsAllied(seats, u.SeatIndex, attacker.SeatIndex) || attacker.IsBase {
		u.LastAttackerID = ""
		return nil
	}
	rangeMult := aiT.RetaliationRangeMult
	if rangeMult <= 0 {
		rangeMult = 1.35
	}
	maxRange := math.Max(u.ProjectileRange*rangeMult, 650.0)
	if math.Hypot(attacker.Pos.X-u.Pos.X, attacker.Pos.Y-u.Pos.Y) > maxRange {
		return nil
	}
	return attacker
}

func isBrainFlagshipEscort(u *Unit) bool {
	if !u.Brain.Hydrated {
		return false
	}
	if u.Brain.MacroObjective == "defend_ally_flagship" {
		return true
	}
	if !u.Brain.MacroDegraded {
		return false
	}
	return u.Brain.TargetPriority == "ally_base_defense" && u.Brain.MacroObjective == "escort_convoy"
}

func isBrainHomeDefense(u *Unit) bool {
	if !u.Brain.Hydrated {
		return false
	}
	if u.Brain.MacroObjective == "defend_ally_base" || u.Brain.MacroObjective == "home_defense" {
		return true
	}
	if !u.Brain.MacroDegraded {
		return false
	}
	return u.Brain.TargetPriority == "ally_base_defense"
}

func isBrainEnemyBaseSiege(u *Unit) bool {
	if !u.Brain.Hydrated {
		return false
	}
	if u.Brain.MacroObjective == "attack_enemy_base" || u.Brain.MacroObjective == "base_siege" {
		return true
	}
	if !u.Brain.MacroDegraded {
		return false
	}
	return u.Brain.TargetPriority == "enemy_base"
}

func isBrainEnemyFlagshipHunt(u *Unit) bool {
	if !u.Brain.Hydrated {
		return false
	}
	return u.Brain.MacroObjective == "attack_enemy_flagship" || u.Brain.MacroObjective == "flagship_spearhead"
}
