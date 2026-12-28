package spacePiratesArena

import (
	"math"

	"space-pirates-arena-server/internal/models"
)

// ============================================================================
// 3. AEGIS REPAIR AI (SEEK DAMAGED ALLY -> HEAL -> RETURN TO BASE -> RESUPPLY)
// ============================================================================

func stepRepairUnitAI(
	u *Unit,
	homeBase *Unit,
	homeSpawn Vec2,
	squadLeader *Unit,
	units map[string]*Unit,
	unitsBySeat *[MaxSeats][]*Unit,
	world *WorldState,
	ruleset models.SPARuleset,
	tuning models.SPATuningConfig,
) {
	stepRepairUnitAIWithCtx(u, homeBase, homeSpawn, squadLeader, units, unitsBySeat, world, ruleset, tuning, nil)
}

func stepRepairUnitAIWithCtx(
	u *Unit,
	homeBase *Unit,
	homeSpawn Vec2,
	squadLeader *Unit,
	units map[string]*Unit,
	unitsBySeat *[MaxSeats][]*Unit,
	world *WorldState,
	ruleset models.SPARuleset,
	tuning models.SPATuningConfig,
	combatCtx *combatFieldContext,
) {
	u.IsFiring = false
	effSpeed := u.Speed * unitEnvSpeedScale(u, world, tuning)

	isUnlimited := u.RepairSupplyMax < 0

	var seats *[MaxSeats]Seat
	if combatCtx != nil {
		seats = combatCtx.seats
	}
	// Self-defense target for decoupled point-defense while healing or returning
	nearbyHostile := findOpportunisticInRangeTarget(u, unitsBySeat, seats, world)

	// Urgent hazard avoidance
	if evade, urgent := ComputeHazardAvoidanceVector(u, world); urgent {
		u.AIState = "EVADE"
		evadeCourse := math.Atan2(evade.Y, evade.X)
		aiming := aimNoseAndFire(u, nearbyHostile, world)
		if !aiming {
			u.Angle = rotateTowards(u.Angle, evadeCourse, u.TurnRate*1.4)
		}
		applyDecoupledThrust(u, evadeCourse, effSpeed*1.1)
		clampUnitPos(u, world)
		return
	}

	homePos := homeSpawn
	if homeBase != nil && !homeBase.IsDestroyed {
		homePos = homeBase.Pos
	}
	offloadRadius := ruleset.BaseOffloadRadius
	if offloadRadius <= 0 {
		offloadRadius = 135.0
	}
	if homeBase != nil && !homeBase.IsDestroyed {
		if minDock := UnitHitboxRadius(homeBase) + UnitHitboxRadius(u) + 24.0; offloadRadius < minDock {
			offloadRadius = minDock
		}
	}

	// Resupply cycle (finite supply only — unlimited supply never depletes or resupplies)
	if !isUnlimited && u.RepairSupplyMax > 0 && (u.RepairSupply <= 0 || u.AIState == "RESUPPLY") {
		u.AIState = "RESUPPLY"
		u.RepairTargetID = ""
		distHome := math.Hypot(homePos.X-u.Pos.X, homePos.Y-u.Pos.Y)
		if distHome <= offloadRadius {
			// Recharge repair bay at Command Base (~2.0s full refill)
			u.Vel.X *= 0.80
			u.Vel.Y *= 0.80
			aimNoseAndFire(u, nearbyHostile, world)
			refillPerTick := u.RepairSupplyMax / (2.0 * TickRateHz)
			u.RepairSupply = math.Min(u.RepairSupplyMax, u.RepairSupply+refillPerTick)
			if u.RepairSupply >= u.RepairSupplyMax {
				u.RepairSupply = u.RepairSupplyMax
				u.AIState = "SEEK_ALLY"
			}
			return
		}
		aiming := aimNoseAndFire(u, nearbyHostile, world)
		moveTowardsPointDecoupled(u, homePos, effSpeed*1.08, offloadRadius*0.75, !aiming, world)
		clampUnitPos(u, world)
		return
	}

	// Repair unit disengagement when critically low hull (respects Pilot Brain disengage_hp_pct)
	if u.Brain.Hydrated && homeBase != nil && !homeBase.IsDestroyed {
		if disengage := u.Brain.EffectiveDisengageHPPct(); disengage > 0 {
			hullHealth := math.Min(averageHullRatio(u), minHullRatio(u))
			distHome := math.Hypot(homePos.X-u.Pos.X, homePos.Y-u.Pos.Y)
			if !u.Retreating {
				if hullHealth <= disengage && (u.ShieldBase <= 0 || averageShieldRatio(u) < 0.70) {
					u.Retreating = true
				}
			} else if hullHealth > math.Min(0.95, disengage+0.15) || (distHome <= 220.0 && (u.ShieldBase <= 0 || averageShieldRatio(u) >= 0.75)) {
				u.Retreating = false
			}
			if u.Retreating {
				u.AIState = "RETREAT"
				aiming := aimNoseAndFire(u, nearbyHostile, world)
				if distHome > 175.0 {
					moveTowardsPointDecoupled(u, homePos, effSpeed*1.08, 110.0, !aiming, world)
					clampUnitPos(u, world)
				} else {
					holdAtPrimaryAnchor(u, homeBase, homeSpawn, effSpeed, nearbyHostile, world)
					u.AIState = "RETREAT"
				}
				return
			}
		}
	}

	// Mixed Harvester + Repair Rule (Squad-Cohesive Base Loop Priority 1):
	// Any repair unit in a Harvester squad stays in Harvester Loop and prioritizes repairing the squad's harvester(s).
	var squadHarvesterVIP *Unit
	if u.SquadID > 0 {
		for _, ally := range unitsBySeat[u.SeatIndex] {
			if ally != nil && !ally.IsDestroyed && !ally.IsBase && ally.SquadID == u.SquadID && ally.IsHarvester {
				squadHarvesterVIP = ally
				break
			}
		}
	}
	inHarvesterLoop := squadHarvesterVIP != nil || u.Brain.SquadBaseLoopSlug == "harvester_loop"

	// Healing Loop dock-binding & healing_rebind_range hysteresis
	var healBoundVIP *Unit
	isHealingLoop := u.Doctrine == "healing_loop"
	if isHealingLoop && !inHarvesterLoop {
		healBoundVIP = resolveHealingLoopVIP(u, squadLeader, tuning.HealingRebindRange, combatCtx)
	}

	// Pick or keep the most damaged friendly mobile ship (never heals Bases or Flagships)
	var patient *Unit
	if inHarvesterLoop && u.SquadID > 0 {
		// Priority 1: most damaged harvester in this squad
		var bestHarv *Unit
		bestMiss := 0.0
		for _, ally := range unitsBySeat[u.SeatIndex] {
			if ally == nil || ally.IsDestroyed || ally.IsBase || ally.ID == u.ID || ally.SquadID != u.SquadID || !ally.IsHarvester {
				continue
			}
			ms, mh := unitMissingVitals(ally)
			if tot := mh*2.0 + ms; tot > 0.5 && tot > bestMiss {
				bestMiss = tot
				bestHarv = ally
			}
		}
		patient = bestHarv
		if patient == nil {
			patient = findMostDamagedAllyInSquad(u, u.SquadID, unitsBySeat[u.SeatIndex])
		}
	} else if isHealingLoop {
		if healBoundVIP != nil {
			patient = findMostDamagedAllyInSquad(u, healBoundVIP.SquadID, unitsBySeat[u.SeatIndex])
		}
		if patient == nil && u.SquadID > 0 {
			patient = findMostDamagedAllyInSquad(u, u.SquadID, unitsBySeat[u.SeatIndex])
		}
		if patient == nil {
			healRange := u.RallyAuraRadius
			if healRange <= 0 {
				healRange = 180.0
			}
			secondaryScan := math.Max(healRange*2.5, 450.0)
			if cand := findMostDamagedAlliedUnit(u, units, unitsBySeat, combatCtx); cand != nil {
				if math.Hypot(cand.Pos.X-u.Pos.X, cand.Pos.Y-u.Pos.Y) <= secondaryScan {
					patient = cand
				}
			}
		}
	} else {
		patient = findMostDamagedAlliedUnit(u, units, unitsBySeat, combatCtx)
	}
	if patient == nil {
		u.RepairTargetID = ""
		// Proactively top off at PrimaryAnchor if finite supply is below 50% and nobody needs healing right now
		if !isUnlimited && u.RepairSupplyMax > 0 && u.RepairSupply < u.RepairSupplyMax*0.50 {
			u.AIState = "RESUPPLY"
			return
		}
		if inHarvesterLoop && squadHarvesterVIP != nil && !squadHarvesterVIP.IsDestroyed {
			u.AIState = "ESCORT"
			aiming := aimNoseAndFire(u, nearbyHostile, world)
			moveTowardsPointDecoupled(u, squadHarvesterVIP.Pos, effSpeed*0.95, 105.0, !aiming, world)
			clampUnitPos(u, world)
			return
		}
		// Hold pre-configured squad formation if wingman
		if !u.IsSquadLeader && squadLeader != nil && !squadLeader.IsDestroyed && squadLeader.ID != u.ID {
			u.AIState = "FORM"
			formPt := computeFormationSlot(squadLeader, u, u.Formation, u.SlotOffset)
			formPt = clampSlotClearOfAnchor(formPt, u, homeBase, world)
			aiming := aimNoseAndFire(u, nearbyHostile, world)
			moveTowardsFormationSlot(u, formPt, squadLeader.Vel, effSpeed, !aiming, world)
			clampUnitPos(u, world)
			return
		}
		if isHealingLoop {
			if healBoundVIP != nil {
				u.AIState = "ESCORT"
				aiming := aimNoseAndFire(u, nearbyHostile, world)
				orbitR := math.Max(105.0, UnitHitboxRadius(healBoundVIP)+UnitHitboxRadius(u)+54.0)
				slot := computeAnchorGuardSlot(u, healBoundVIP, homePos, orbitR, world)
				slot = routeSlotAroundAnchor(u, slot, healBoundVIP, world)
				moveTowardsFormationSlot(u, slot, healBoundVIP.Vel, effSpeed*0.95, !aiming, world)
				clampUnitPos(u, world)
				return
			}
			holdAtPrimaryAnchor(u, homeBase, homeSpawn, effSpeed, nearbyHostile, world)
			return
		}
		if vip := findBestFriendlyHarvesterToEscort(u, unitsBySeat[u.SeatIndex], combatCtx); vip != nil {
			u.AIState = "ESCORT"
			aiming := aimNoseAndFire(u, nearbyHostile, world)
			moveTowardsPointDecoupled(u, vip.Pos, effSpeed*0.92, 110.0, !aiming, world)
			clampUnitPos(u, world)
			return
		}
		u.AIState = "PATROL"
		patrolPt := computeCombatPatrolPoint(u, homePos, world)
		aiming := aimNoseAndFire(u, nearbyHostile, world)
		moveTowardsPointDecoupled(u, patrolPt, effSpeed*0.75, 160.0, !aiming, world)
		clampUnitPos(u, world)
		return
	}

	u.RepairTargetID = patient.ID
	healRange := u.RallyAuraRadius
	if healRange <= 0 {
		healRange = 180.0
	}
	dist := math.Hypot(patient.Pos.X-u.Pos.X, patient.Pos.Y-u.Pos.Y)

	if dist <= healRange {
		u.AIState = "REPAIR"
		avail := math.Inf(1)
		if !isUnlimited {
			avail = u.RepairSupply
		}
		used := applyUnitHeal(patient, u.HealRatePerSec/TickRateHz, avail)
		if !isUnlimited {
			u.RepairSupply = math.Max(0, u.RepairSupply-used)
			if u.RepairSupply <= 0 && u.RepairSupplyMax > 0 {
				u.AIState = "RESUPPLY"
				u.RepairTargetID = ""
				return
			}
		}
		// Stay smoothly alongside patient while defending self if threatened
		aiming := aimNoseAndFire(u, nearbyHostile, world)
		moveTowardsPointDecoupled(u, patient.Pos, effSpeed, healRange*0.55, !aiming, world)
		clampUnitPos(u, world)
		return
	}

	u.AIState = "SEEK_ALLY"
	aiming := aimNoseAndFire(u, nearbyHostile, world)
	moveTowardsPointDecoupled(u, patient.Pos, effSpeed*1.05, healRange*0.65, !aiming, world)
	clampUnitPos(u, world)
}

func unitMissingVitals(u *Unit) (missingShield float64, missingHull float64) {
	if u == nil || u.IsDestroyed || u.IsBase {
		return 0, 0
	}
	missingShield = math.Max(0, u.ShieldBase-u.Shields.Front) +
		math.Max(0, u.ShieldBase-u.Shields.Rear) +
		math.Max(0, u.ShieldBase-u.Shields.Port) +
		math.Max(0, u.ShieldBase-u.Shields.Starboard)
	missingHull = math.Max(0, u.HullBase-u.Hull.Front) +
		math.Max(0, u.HullBase-u.Hull.Rear) +
		math.Max(0, u.HullBase-u.Hull.Port) +
		math.Max(0, u.HullBase-u.Hull.Starboard)
	return missingShield, missingHull
}

func findMostDamagedAlliedUnit(healer *Unit, units map[string]*Unit, unitsBySeat *[MaxSeats][]*Unit, combatCtx *combatFieldContext) *Unit {
	if combatCtx == nil || !combatCtx.sharedAlliedHealing || combatCtx.seats == nil {
		return findMostDamagedAlly(healer, units, unitsBySeat[healer.SeatIndex])
	}
	if healer.RepairTargetID != "" {
		if cur, ok := units[healer.RepairTargetID]; ok && cur != nil && !cur.IsDestroyed && AreSeatsAllied(combatCtx.seats, healer.SeatIndex, cur.SeatIndex) {
			ms, mh := unitMissingVitals(cur)
			if ms+mh > 2.0 {
				return cur
			}
		}
	}
	var best *Unit
	bestScore := -1e18
	for seatIdx := int8(0); seatIdx < MaxSeats; seatIdx++ {
		if !AreSeatsAllied(combatCtx.seats, healer.SeatIndex, seatIdx) {
			continue
		}
		for _, ally := range unitsBySeat[seatIdx] {
			if ally.ID == healer.ID || ally.IsBase {
				continue
			}
			ms, mh := unitMissingVitals(ally)
			if ms+mh <= 2.0 {
				continue
			}
			totalMax := (ally.ShieldBase + ally.HullBase) * 4.0
			dmgRatio := 0.0
			if totalMax > 0 {
				dmgRatio = (ms + mh) / totalMax
			}
			dx := ally.Pos.X - healer.Pos.X
			dy := ally.Pos.Y - healer.Pos.Y
			d := math.Sqrt(dx*dx + dy*dy)
			score := dmgRatio*1200.0 + mh*2.5 - d*0.45
			if ally.IsHarvester && ally.CargoHeld > 0 {
				score += 220.0
			}
			if seatIdx == healer.SeatIndex {
				score += 80.0 // slight preference for own ships over teammates at equal need
			}
			if score > bestScore {
				bestScore = score
				best = ally
			}
		}
	}
	return best
}

func findMostDamagedAlly(healer *Unit, units map[string]*Unit, allies []*Unit) *Unit {
	// Stick to current patient until topped off if still damaged and alive
	if healer.RepairTargetID != "" {
		if cur, ok := units[healer.RepairTargetID]; ok && cur != nil && !cur.IsDestroyed && cur.SeatIndex == healer.SeatIndex {
			ms, mh := unitMissingVitals(cur)
			if ms+mh > 2.0 {
				return cur
			}
		}
	}

	var best *Unit
	bestScore := -1e18
	for _, ally := range allies {
		if ally.ID == healer.ID || ally.IsBase {
			continue
		}
		ms, mh := unitMissingVitals(ally)
		if ms+mh <= 2.0 {
			continue
		}
		totalMax := (ally.ShieldBase + ally.HullBase) * 4.0
		dmgRatio := 0.0
		if totalMax > 0 {
			dmgRatio = (ms + mh) / totalMax
		}
		dx := ally.Pos.X - healer.Pos.X
		dy := ally.Pos.Y - healer.Pos.Y
		d := math.Sqrt(dx*dx + dy*dy)
		score := dmgRatio*1200.0 + mh*2.5 - d*0.45
		if ally.IsHarvester && ally.CargoHeld > 0 {
			score += 220.0
		}
		if score > bestScore {
			bestScore = score
			best = ally
		}
	}
	return best
}

// applyUnitHeal restores damaged hull quadrants first, then damaged shield quadrants,
// up to min(budget, supply). Returns the total HP restored (and supply consumed) this tick.
func applyUnitHeal(patient *Unit, budget float64, supply float64) float64 {
	if patient == nil || patient.IsDestroyed || budget <= 0 || supply <= 0 {
		return 0
	}
	capAmt := budget
	if supply < capAmt {
		capAmt = supply
	}
	used := 0.0
	healVal := func(cur *float64, maxVal float64) {
		rem := capAmt - used
		if rem <= 0 || *cur >= maxVal {
			return
		}
		delta := math.Min(rem, maxVal-*cur)
		*cur += delta
		used += delta
	}

	if patient.UnifiedVitals {
		healVal(&patient.UnifiedHull, patient.HullBase)
		healVal(&patient.UnifiedShield, patient.ShieldBase)
		return used
	}

	// Prioritize hull integrity first, then recharge shields across all 4 quadrants
	healVal(&patient.Hull.Front, patient.HullBase)
	healVal(&patient.Hull.Rear, patient.HullBase)
	healVal(&patient.Hull.Port, patient.HullBase)
	healVal(&patient.Hull.Starboard, patient.HullBase)
	healVal(&patient.Shields.Front, patient.ShieldBase)
	healVal(&patient.Shields.Rear, patient.ShieldBase)
	healVal(&patient.Shields.Port, patient.ShieldBase)
	healVal(&patient.Shields.Starboard, patient.ShieldBase)
	return used
}

func parseBoundDockID(ref string) int {
	if len(ref) == 1 && ref[0] >= '1' && ref[0] <= '8' {
		return int(ref[0] - '0')
	}
	return 0
}

// resolveHealingLoopVIP resolves the squad leader a healing_loop repair unit trails:
// bound dock (1..8) -> nearest active friendly squad fallback -> nil (hold at PrimaryAnchor).
// When the bound dock deploys a fresh squad while on fallback, it snaps back immediately iff distance <= rebindRange.
func resolveHealingLoopVIP(u, squadLeader *Unit, rebindRange float64, combatCtx *combatFieldContext) *Unit {
	if combatCtx == nil || u.SeatIndex < 0 || int(u.SeatIndex) >= MaxSeats {
		return nil
	}
	// Keep multi-healer squad wingmen synced with their leader's fallback binding
	if !u.IsSquadLeader && squadLeader != nil && !squadLeader.IsDestroyed {
		u.HealFallbackSquadID = squadLeader.HealFallbackSquadID
	}

	var fbLeader *Unit
	if u.HealFallbackSquadID > 0 {
		cand := combatCtx.squadLeaders[squadKey{seat: u.SeatIndex, squadID: u.HealFallbackSquadID}]
		if cand != nil && !cand.IsDestroyed && cand.SquadID != u.SquadID {
			fbLeader = cand
		} else {
			u.HealFallbackSquadID = 0
		}
	}

	boundDock := parseBoundDockID(u.DoctrineTargetRef)
	var boundLeader *Unit
	if boundDock > 0 && combatCtx.dockSquadLeader[u.SeatIndex] != nil {
		cand := combatCtx.dockSquadLeader[u.SeatIndex][boundDock]
		if cand != nil && !cand.IsDestroyed && cand.SquadID != u.SquadID {
			boundLeader = cand
		}
	}

	if boundLeader != nil {
		if fbLeader == nil {
			u.HealFallbackSquadID = 0
			return boundLeader
		}
		distBound := math.Hypot(boundLeader.Pos.X-u.Pos.X, boundLeader.Pos.Y-u.Pos.Y)
		if distBound <= rebindRange {
			u.HealFallbackSquadID = 0
			if u.RepairTargetID != "" && u.RepairTargetID != boundLeader.ID {
				u.RepairTargetID = ""
			}
			return boundLeader
		}
		return fbLeader
	}

	if fbLeader != nil {
		return fbLeader
	}

	// Bound dock is wiped (or unbound): attach to nearest active friendly squad (prefer non-repair squads)
	var nearest *Unit
	bestScore := math.MaxFloat64
	for key, cand := range combatCtx.squadLeaders {
		if key.seat != u.SeatIndex || cand == nil || cand.IsDestroyed || cand.IsBase || cand.SquadID == u.SquadID {
			continue
		}
		d := math.Hypot(cand.Pos.X-u.Pos.X, cand.Pos.Y-u.Pos.Y)
		if isRepairUnit(cand) {
			d += 2000.0
		}
		if d < bestScore {
			bestScore = d
			nearest = cand
		}
	}
	if nearest != nil {
		u.HealFallbackSquadID = nearest.SquadID
	}
	return nearest
}

func findMostDamagedAllyInSquad(healer *Unit, squadID int32, allies []*Unit) *Unit {
	if squadID <= 0 {
		return nil
	}
	var best *Unit
	bestScore := -1e18
	for _, ally := range allies {
		if ally == nil || ally.IsDestroyed || ally.IsBase || ally.ID == healer.ID || ally.SquadID != squadID {
			continue
		}
		ms, mh := unitMissingVitals(ally)
		if ms+mh <= 2.0 {
			continue
		}
		d := math.Hypot(ally.Pos.X-healer.Pos.X, ally.Pos.Y-healer.Pos.Y)
		score := mh*2.5 + ms - d*0.35
		if score > bestScore {
			bestScore = score
			best = ally
		}
	}
	return best
}

func findFriendlyRepairVIP(u, squadLeader *Unit, allies []*Unit) *Unit {
	if squadLeader != nil && !squadLeader.IsDestroyed && squadLeader.ID != u.ID && isRepairUnit(squadLeader) {
		return squadLeader
	}
	var bestSquad *Unit
	bestSquadDistSq := math.MaxFloat64
	var bestAny *Unit
	bestAnyDistSq := math.MaxFloat64
	for _, ally := range allies {
		if ally == nil || ally.IsDestroyed || ally.ID == u.ID || !isRepairUnit(ally) {
			continue
		}
		dx := ally.Pos.X - u.Pos.X
		dy := ally.Pos.Y - u.Pos.Y
		dSq := dx*dx + dy*dy
		if u.SquadID > 0 && ally.SquadID == u.SquadID {
			if dSq < bestSquadDistSq {
				bestSquadDistSq = dSq
				bestSquad = ally
			}
		}
		if dSq < bestAnyDistSq {
			bestAnyDistSq = dSq
			bestAny = ally
		}
	}
	if bestSquad != nil {
		return bestSquad
	}
	return bestAny
}
