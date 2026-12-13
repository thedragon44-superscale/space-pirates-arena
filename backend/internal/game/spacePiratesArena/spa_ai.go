package spacePiratesArena

import (
	"math"

	"space-pirates-arena-server/internal/game/envphysics"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

const (
	cargoPickupRadius      = 52.0
	flankHoldTicks         = 36
	rcsVelocityBlend       = 0.28
	squadLeashRadius       = 210.0
	baseAggroRange         = 360.0
	harvestOrbitOffset     = 34.0
	selfDefenseWindowTicks = 4 * TickRateHz
)

// HarvestDeliveryCallback is invoked when a harvester delivers cargo to its Corner Base.
type HarvestDeliveryCallback func(seatIdx int8, amount int32, stolen bool, resType SpacePiratesArena.ResourceType, pos Vec2)

// StepAI advances movement, harvesting, repair/resupply cycles, rally auras, and firing intent for all Arena units.
func StepAI(
	units map[string]*Unit,
	seats *[MaxSeats]Seat,
	world *WorldState,
	detachedObjects map[uint32]bool,
	ruleset models.SPARuleset,
	resources map[string]models.SPAResource,
	currentTick uint64,
	onDelivery HarvestDeliveryCallback,
) {
	// Pre-index Bases, Squad Leaders, Battalion Anchors, Passive Rally Emitters & per-seat contiguous unit slices
	var bases [MaxSeats]*Unit
	var unitsBySeat [MaxSeats][]*Unit
	allUnits := make([]*Unit, 0, len(units))
	type squadKey struct {
		seat    int8
		squadID int32
	}
	squadLeaders := make(map[squadKey]*Unit, 16)
	battalionAnchors := make(map[squadKey]*Unit, 8)
	rallySources := make([]*Unit, 0, 12)

	for _, u := range units {
		if u == nil || u.IsDestroyed || u.SeatIndex < 0 || int(u.SeatIndex) >= MaxSeats {
			continue
		}
		allUnits = append(allUnits, u)
		unitsBySeat[u.SeatIndex] = append(unitsBySeat[u.SeatIndex], u)
		if u.IsBase {
			bases[u.SeatIndex] = u
		}
		if u.IsSquadLeader && u.SquadID > 0 {
			squadLeaders[squadKey{seat: u.SeatIndex, squadID: u.SquadID}] = u
		}
		if u.IsCommandShip && !u.IsBase && u.BattalionID > 0 {
			battalionAnchors[squadKey{seat: u.SeatIndex, squadID: u.BattalionID}] = u
		}
		// Aegis Repair uses its active supply-limited healing loop; bases/anchors emit passive shield rally
		if u.RallyAuraRadius > 0 && !isRepairUnit(u) {
			rallySources = append(rallySources, u)
		}
	}

	// Pre-normalize tuning and map-driven seat anchors ONCE per tick
	tuning := models.NormalizeSPATuningConfig(ruleset.Tuning)
	spawns := world.ResolveSeatAnchors(tuning.CornerBaseMargin)

	// Passive shield-regen / Flagship hull+shield healing rally aura
	shipRallyPerTick := tuning.RallyAuraRegenPerSec / TickRateHz
	baseRallyPerTick := tuning.BaseRallyRegenPerSec / TickRateHz
	for _, src := range rallySources {
		rSq := src.RallyAuraRadius * src.RallyAuraRadius

		// Per-unit configured heal aura (Flagship / Command Ships with HealRatePerSec > 0):
		// restores both hull & shields of friendly non-base ships inside RallyAuraRadius.
		if src.HealRatePerSec > 0 {
			isUnlimited := src.RepairSupplyMax < 0
			if !isUnlimited && src.RepairSupply <= 0 {
				continue
			}
			healPerTick := src.HealRatePerSec / TickRateHz
			for _, ally := range unitsBySeat[src.SeatIndex] {
				if ally.ID == src.ID || ally.IsBase {
					continue
				}
				if !isUnlimited && src.RepairSupply <= 0 {
					break
				}
				dx := ally.Pos.X - src.Pos.X
				dy := ally.Pos.Y - src.Pos.Y
				if dx*dx+dy*dy <= rSq {
					avail := math.Inf(1)
					if !isUnlimited {
						avail = src.RepairSupply
					}
					used := applyUnitHeal(ally, healPerTick, avail)
					if !isUnlimited && used > 0 {
						src.RepairSupply = math.Max(0, src.RepairSupply-used)
					}
				}
			}
			continue
		}

		// Legacy shields-only rally aura fallback when unit HealRatePerSec == 0
		regenPerTick := shipRallyPerTick
		if src.IsBase {
			regenPerTick = baseRallyPerTick
		}
		if regenPerTick <= 0 {
			continue
		}
		for _, ally := range unitsBySeat[src.SeatIndex] {
			if ally.ID == src.ID || ally.IsBase {
				continue
			}
			dx := ally.Pos.X - src.Pos.X
			dy := ally.Pos.Y - src.Pos.Y
			if dx*dx+dy*dy <= rSq {
				ally.Shields.Front = math.Min(ally.ShieldBase, ally.Shields.Front+regenPerTick)
				ally.Shields.Rear = math.Min(ally.ShieldBase, ally.Shields.Rear+regenPerTick)
				ally.Shields.Port = math.Min(ally.ShieldBase, ally.Shields.Port+regenPerTick)
				ally.Shields.Starboard = math.Min(ally.ShieldBase, ally.Shields.Starboard+regenPerTick)
			}
		}
	}

	// Step each living unit (per-unit shield regen + role AI)
	for _, u := range allUnits {
		stepUnitShieldRegen(u, currentTick)
		if u.IsBase {
			if u.Speed > 0 {
				var navMode SpacePiratesArena.FlagshipNavMode
				if u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
					navMode = seats[u.SeatIndex].FlagshipNavMode
				}
				stepFlagshipAI(u, navMode, spawns[u.SeatIndex], &unitsBySeat, world, ruleset, tuning, currentTick)
			} else {
				stepBaseAI(u, &unitsBySeat, world, ruleset, currentTick)
			}
			continue
		}
		if u.IsHarvester {
			stepHarvesterAIWithTuning(u, bases[u.SeatIndex], spawns[u.SeatIndex], world, detachedObjects, ruleset, tuning, resources, onDelivery)
			continue
		}
		leader := squadLeaders[squadKey{seat: u.SeatIndex, squadID: u.SquadID}]
		anchor := battalionAnchors[squadKey{seat: u.SeatIndex, squadID: u.BattalionID}]
		if isRepairUnit(u) {
			stepRepairUnitAI(u, bases[u.SeatIndex], spawns[u.SeatIndex], leader, units, &unitsBySeat, world, ruleset, tuning)
			continue
		}
		stepCombatUnitAI(u, leader, anchor, bases, units, &unitsBySeat, seats, world, tuning, currentTick)
	}

	// Soft local neighbor avoidance steering so mobile ships curve smoothly around nearby hulls
	// before hitting the hard outer-ring collision boundary.
	applyLocalUnitAvoidance(allUnits)
}

func isRepairUnit(u *Unit) bool {
	return u.UnitType == "aegis_repair" || u.AIBehavior == "aegis_repair"
}

// stepUnitShieldRegen applies each unit's own configured ShieldRegenRate after ShieldRegenDelaySec out of combat.
// Bases, Flagships, and mobile ships each use their own separate spa_unit_configs values (0 disables regen).
func stepUnitShieldRegen(u *Unit, currentTick uint64) {
	if u == nil || u.IsDestroyed || u.ShieldRegenRate <= 0 || u.ShieldBase <= 0 {
		return
	}
	delaySec := u.ShieldRegenDelaySec
	if delaySec < 0 {
		delaySec = 0
	}
	delayTicks := uint64(math.Round(delaySec * TickRateHz))
	if currentTick < u.LastDamagedTick+delayTicks {
		return
	}
	perTick := u.ShieldRegenRate / TickRateHz
	if u.UnifiedVitals {
		if u.UnifiedShield < u.ShieldBase {
			u.UnifiedShield = math.Min(u.ShieldBase, u.UnifiedShield+perTick)
		}
		return
	}
	if u.Shields.Front < u.ShieldBase {
		u.Shields.Front = math.Min(u.ShieldBase, u.Shields.Front+perTick)
	}
	if u.Shields.Rear < u.ShieldBase {
		u.Shields.Rear = math.Min(u.ShieldBase, u.Shields.Rear+perTick)
	}
	if u.Shields.Port < u.ShieldBase {
		u.Shields.Port = math.Min(u.ShieldBase, u.Shields.Port+perTick)
	}
	if u.Shields.Starboard < u.ShieldBase {
		u.Shields.Starboard = math.Min(u.ShieldBase, u.Shields.Starboard+perTick)
	}
}

func unitEnvSpeedScale(u *Unit, world *WorldState, tuning models.SPATuningConfig) float64 {
	if u.ExtendedStats.IsStationaryAfterDeployment {
		return 0
	}
	drag := u.EnvDragScale
	if drag <= 0 {
		drag = 1.0
	}
	cryo := 1.0
	if world != nil {
		cryo = world.CryoSpeedMultiplierWithFloor(u.Pos, u.SeatIndex, tuning.CryoMinSpeedFloor)
	}
	scale := drag * cryo
	if !u.IsBase && !u.UnifiedVitals && u.HullBase > 0 {
		rearRatio := clampFloat(u.Hull.Rear/u.HullBase, 0, 1)
		if u.ExtendedStats.RearHullBoostScalingEnabled {
			scale *= 0.45 + 0.55*rearRatio
		}
		if u.ExtendedStats.AftQuadrantPropulsionPenalty && rearRatio < 0.6 {
			scale *= 0.65 + 0.35*(rearRatio/0.6)
		}
	}
	if scale < tuning.CryoMinSpeedFloor {
		scale = tuning.CryoMinSpeedFloor
	}
	return scale
}

// ============================================================================
// 1. CORNER COMMAND BASE (UNIFIED SHIELD REGEN + POINT-DEFENSE TURRET)
// ============================================================================

func stepBaseAI(u *Unit, unitsBySeat *[MaxSeats][]*Unit, world *WorldState, ruleset models.SPARuleset, currentTick uint64) {
	u.Vel = Vec2{}
	u.IsFiring = false

	if !ruleset.BasePointDefenseEnabled {
		u.AIState = "HOLD"
		return
	}

	var target *Unit
	bestDist := unitEffectiveFireRange(u)
	if bestDist <= 0 {
		bestDist = baseAggroRange
	}
	if ruleset.BaseSafeZoneRadius > bestDist {
		bestDist = ruleset.BaseSafeZoneRadius
	}
	bestDistSq := bestDist * bestDist
	for seatIdx := int8(0); seatIdx < MaxSeats; seatIdx++ {
		if seatIdx == u.SeatIndex {
			continue
		}
		for _, other := range unitsBySeat[seatIdx] {
			if other.IsBase || other.IsStealthed {
				continue
			}
			dx := other.Pos.X - u.Pos.X
			dy := other.Pos.Y - u.Pos.Y
			dSq := dx*dx + dy*dy
			if dSq <= bestDistSq && world.HasLineOfSight(u.Pos, other.Pos) {
				bestDistSq = dSq
				target = other
			}
		}
	}

	if target == nil {
		u.AIState = "HOLD"
		return
	}

	u.AIState = "DEFEND"
	aimAngle, _, _ := computeInterceptAim(u, target)
	u.Angle = rotateTowards(u.Angle, aimAngle, math.Max(0.08, u.TurnRate))
	if angleDiffAbs(u.Angle, aimAngle) < 0.22 {
		u.IsFiring = true
	}
}

// ============================================================================
// 1b. MOBILE FLAGSHIP AI (HOLD / ADVANCE / SUPPORT / EVADE)
// ============================================================================

func stepFlagshipAI(
	u *Unit,
	navMode SpacePiratesArena.FlagshipNavMode,
	homeAnchor Vec2,
	unitsBySeat *[MaxSeats][]*Unit,
	world *WorldState,
	ruleset models.SPARuleset,
	tuning models.SPATuningConfig,
	currentTick uint64,
) {
	u.IsFiring = false

	effSpeed := u.Speed * unitEnvSpeedScale(u, world, tuning)
	turnRate := math.Max(0.03, u.TurnRate)
	weaponRange := u.ProjectileRange
	if weaponRange <= 0 {
		weaponRange = baseAggroRange
	}
	optRange := u.OptimalRange
	if optRange <= 0 {
		optRange = weaponRange * 0.78
	}

	// Find best fire target in weapon range (can target both enemy flagships & enemy ships)
	var fireTarget *Unit
	bestFireScore := math.MaxFloat64
	weaponRangeSq := weaponRange * weaponRange

	// Also track nearest enemy flagship & nearest enemy unit overall for ADVANCE / EVADE
	var nearestEnemyFlagship *Unit
	bestEnemyFlagDistSq := math.MaxFloat64
	var nearestEnemy *Unit
	bestEnemyDistSq := math.MaxFloat64

	for seatIdx := int8(0); seatIdx < MaxSeats; seatIdx++ {
		if seatIdx == u.SeatIndex {
			continue
		}
		for _, other := range unitsBySeat[seatIdx] {
			if other == nil || other.IsDestroyed || other.IsStealthed {
				continue
			}
			dx := other.Pos.X - u.Pos.X
			dy := other.Pos.Y - u.Pos.Y
			dSq := dx*dx + dy*dy

			if other.IsBase && dSq < bestEnemyFlagDistSq {
				bestEnemyFlagDistSq = dSq
				nearestEnemyFlagship = other
			}
			if dSq < bestEnemyDistSq {
				bestEnemyDistSq = dSq
				nearestEnemy = other
			}
			if u.CanFire && dSq <= weaponRangeSq && world.HasLineOfSight(u.Pos, other.Pos) {
				score := dSq
				if other.IsBase {
					score *= 0.82 // slight preference for enemy flagship in range
				}
				if score < bestFireScore {
					bestFireScore = score
					fireTarget = other
				}
			}
		}
	}

	aimAngle := u.Angle
	if fireTarget != nil {
		aimAngle, _, _ = computeInterceptAim(u, fireTarget)
	}

	brakeAndAim := func(fireArc float64) {
		u.Vel.X *= 0.85
		u.Vel.Y *= 0.85
		if math.Hypot(u.Vel.X, u.Vel.Y) < 0.05 {
			u.Vel = Vec2{}
		}
		clampUnitPos(u, world)
		if fireTarget != nil {
			u.Angle = rotateTowards(u.Angle, aimAngle, turnRate*1.35)
			if u.CanFire && angleDiffAbs(u.Angle, aimAngle) < fireArc {
				u.IsFiring = true
			}
		}
	}

	steerToPoint := func(dest Vec2, fireArc float64) {
		desired := math.Atan2(dest.Y-u.Pos.Y, dest.X-u.Pos.X)
		if evade, urgent := ComputeHazardAvoidanceVector(u, world); urgent {
			desired = math.Atan2(evade.Y, evade.X)
		} else {
			desired = steerAroundSolidObstacles(u, desired, world)
		}
		u.Angle = rotateTowards(u.Angle, desired, turnRate)
		moveShip(u, effSpeed, world)
		if fireTarget != nil && u.CanFire && angleDiffAbs(u.Angle, aimAngle) < fireArc {
			u.IsFiring = true
		}
	}

	switch navMode {
	case SpacePiratesArena.FlagshipNavModeAdvance:
		u.AIState = "ADVANCE"
		advTarget := nearestEnemyFlagship
		if advTarget == nil {
			advTarget = nearestEnemy
		}
		if advTarget == nil {
			brakeAndAim(0.32)
			return
		}
		dist := math.Hypot(advTarget.Pos.X-u.Pos.X, advTarget.Pos.Y-u.Pos.Y)
		if dist > optRange {
			steerToPoint(advTarget.Pos, 0.38)
		} else {
			// Hold optimal engagement range and bring guns to bear
			if fireTarget == nil {
				fireTarget = advTarget
				aimAngle, _, _ = computeInterceptAim(u, advTarget)
			}
			brakeAndAim(0.34)
		}

	case SpacePiratesArena.FlagshipNavModeSupport:
		u.AIState = "SUPPORT"
		// Priority 1: Friendly harvesters (under fire > carrying cargo > nearest)
		// Fallback: Nearest friendly combat ship
		var bestHarv *Unit
		bestHarvScore := math.MaxFloat64
		var nearestCombat *Unit
		bestCombatDistSq := math.MaxFloat64

		for _, ally := range unitsBySeat[u.SeatIndex] {
			if ally == nil || ally.IsDestroyed || ally.ID == u.ID || ally.IsBase {
				continue
			}
			dx := ally.Pos.X - u.Pos.X
			dy := ally.Pos.Y - u.Pos.Y
			dSq := dx*dx + dy*dy
			if ally.IsHarvester {
				score := math.Sqrt(dSq)
				if ally.LastAttackedTick > 0 && currentTick <= ally.LastAttackedTick+3*TickRateHz {
					score -= 800.0
				}
				if ally.CargoHeld > 0 {
					score -= 220.0
				}
				if score < bestHarvScore {
					bestHarvScore = score
					bestHarv = ally
				}
			} else if dSq < bestCombatDistSq {
				bestCombatDistSq = dSq
				nearestCombat = ally
			}
		}

		escortTarget := bestHarv
		if escortTarget == nil {
			escortTarget = nearestCombat
		}
		if escortTarget == nil {
			brakeAndAim(0.32)
			return
		}

		escortDist := math.Max(110.0, u.RallyAuraRadius*0.42)
		dist := math.Hypot(escortTarget.Pos.X-u.Pos.X, escortTarget.Pos.Y-u.Pos.Y)
		if dist > escortDist {
			steerToPoint(escortTarget.Pos, 0.42)
		} else {
			brakeAndAim(0.36)
		}

	case SpacePiratesArena.FlagshipNavModeEvade:
		u.AIState = "EVADE"
		threat := nearestEnemy
		if threat == nil {
			threat = nearestEnemyFlagship
		}

		// Priority 1: Hide behind a nearby projectile-blocking map object (break line of sight from threat)
		if threat != nil {
			if coverPt, found := findProjectileBlockingCoverPoint(u, threat.Pos, world); found {
				coverDist := math.Hypot(coverPt.X-u.Pos.X, coverPt.Y-u.Pos.Y)
				if coverDist > 44.0 {
					steerToPoint(coverPt, 0.48)
					return
				}
				if !world.HasLineOfSight(u.Pos, threat.Pos) {
					// Safely hidden behind projectile-blocking cover — hold pocket to regen shields
					brakeAndAim(0.42)
					return
				}
			}

			// Fallback: Evade away from threat blended with safe return bias toward home anchor
			awayX := u.Pos.X - threat.Pos.X
			awayY := u.Pos.Y - threat.Pos.Y
			awayLen := math.Hypot(awayX, awayY)
			if awayLen < 1e-3 {
				awayX, awayY, awayLen = 1, 0, 1
			}
			awayX /= awayLen
			awayY /= awayLen

			homeX := homeAnchor.X - u.Pos.X
			homeY := homeAnchor.Y - u.Pos.Y
			homeLen := math.Hypot(homeX, homeY)
			if homeLen > 1e-3 {
				homeX /= homeLen
				homeY /= homeLen
			}
			dest := Vec2{
				X: clampFloat(u.Pos.X+(awayX*0.75+homeX*0.25)*320.0, 130, world.ArenaWidth-130),
				Y: clampFloat(u.Pos.Y+(awayY*0.75+homeY*0.25)*320.0, 130, world.ArenaHeight-130),
			}
			steerToPoint(dest, 0.48)
			return
		}

		// No active enemy threats — return gently toward home anchor
		if math.Hypot(homeAnchor.X-u.Pos.X, homeAnchor.Y-u.Pos.Y) > 80 {
			steerToPoint(homeAnchor, 0.35)
		} else {
			brakeAndAim(0.32)
		}

	default:
		// HOLD: anchor position, orient weapons toward threats in range
		u.AIState = "HOLD"
		brakeAndAim(0.30)
	}
}

// findProjectileBlockingCoverPoint locates the best tactical shadow spot behind a
// projectile-blocking map object (object sits directly between threatPos and flagship).
func findProjectileBlockingCoverPoint(u *Unit, threatPos Vec2, world *WorldState) (Vec2, bool) {
	if world == nil || world.Env == nil || len(world.Env.Objects) == 0 {
		return Vec2{}, false
	}

	shipR := UnitHitboxRadius(u)
	var bestPt Vec2
	bestScore := math.MaxFloat64
	found := false

	for _, obj := range world.Env.Objects {
		if obj == nil || obj.Physics.ProjectileBehavior != "block" || len(obj.Components) == 0 {
			continue
		}
		if obj.BoundingRadius < 32.0 {
			continue
		}

		// Shadow vector pointing from threat through obstacle center to the shielded side
		dx := obj.Center.X - threatPos.X
		dy := obj.Center.Y - threatPos.Y
		dThreatToObj := math.Hypot(dx, dy)
		if dThreatToObj < 1e-3 {
			continue
		}
		ux, uy := dx/dThreatToObj, dy/dThreatToObj
		coverOffset := obj.BoundingRadius + shipR + 44.0
		coverPt := Vec2{
			X: clampFloat(obj.Center.X+ux*coverOffset, 90, world.ArenaWidth-90),
			Y: clampFloat(obj.Center.Y+uy*coverOffset, 90, world.ArenaHeight-90),
		}

		// Ensure the clamped cover spot actually breaks line of sight from threatPos
		if world.HasLineOfSight(coverPt, threatPos) {
			continue
		}

		travelDist := math.Hypot(coverPt.X-u.Pos.X, coverPt.Y-u.Pos.Y)
		if travelDist > 1250.0 {
			continue
		}
		// Prefer closer cover spots that are not directly on top of the threat
		dCoverToThreat := math.Hypot(coverPt.X-threatPos.X, coverPt.Y-threatPos.Y)
		score := travelDist - math.Min(350.0, dCoverToThreat*0.25)
		if score < bestScore {
			bestScore = score
			bestPt = coverPt
			found = true
		}
	}

	return bestPt, found
}

// ============================================================================
// 2. HARVESTER AI (SCOOP DROPS -> MINE PASSING NODES -> RETURN TO BASE)
// ============================================================================

func stepHarvesterAI(
	u *Unit,
	homeBase *Unit,
	world *WorldState,
	detachedObjects map[uint32]bool,
	ruleset models.SPARuleset,
	resources map[string]models.SPAResource,
	onDelivery HarvestDeliveryCallback,
) {
	tuning := models.NormalizeSPATuningConfig(ruleset.Tuning)
	spawn := world.SeatAnchor(u.SeatIndex, tuning.CornerBaseMargin)
	stepHarvesterAIWithTuning(u, homeBase, spawn, world, detachedObjects, ruleset, tuning, resources, onDelivery)
}

func stepHarvesterAIWithTuning(
	u *Unit,
	homeBase *Unit,
	homeSpawn Vec2,
	world *WorldState,
	detachedObjects map[uint32]bool,
	ruleset models.SPARuleset,
	tuning models.SPATuningConfig,
	resources map[string]models.SPAResource,
	onDelivery HarvestDeliveryCallback,
) {
	u.IsFiring = false
	effSpeed := u.Speed * unitEnvSpeedScale(u, world, tuning)

	if evade, urgent := ComputeHazardAvoidanceVector(u, world); urgent {
		u.AIState = "EVADE"
		desired := math.Atan2(evade.Y, evade.X)
		u.Angle = rotateTowards(u.Angle, desired, u.TurnRate*1.4)
		moveShip(u, effSpeed*1.1, world)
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

	shieldRatio := averageShieldRatio(u)
	shouldReturn := u.CargoCapacity > 0 && u.CargoHeld >= u.CargoCapacity
	if !shouldReturn && u.CargoHeld > 0 && u.CargoCapacity > 0 {
		if shieldRatio < tuning.HarvesterRetreatShieldPct && float64(u.CargoHeld) >= float64(u.CargoCapacity)*0.25 {
			shouldReturn = true
		}
	}

	if shouldReturn || u.AIState == "RETURN" {
		if u.CargoHeld <= 0 {
			u.AIState = "SEEK"
		} else {
			u.AIState = "RETURN"
			distHome := math.Hypot(homePos.X-u.Pos.X, homePos.Y-u.Pos.Y)
			if distHome <= offloadRadius {
				delivered := u.CargoHeld
				isFullLoad := u.CargoCapacity > 0 && delivered >= u.CargoCapacity
				if isFullLoad && ruleset.FullCargoOffloadBonusPct > 0 {
					delivered = int32(math.Round(float64(delivered) * (1.0 + ruleset.FullCargoOffloadBonusPct)))
				}
				stolen := u.CarryingStolen
				resType := u.ResourceType
				u.CargoHeld = 0
				u.CargoFracAccum = 0
				u.CarryingStolen = false
				u.TargetCargoDropID = 0
				u.AIState = "SEEK"
				if onDelivery != nil && delivered > 0 {
					onDelivery(u.SeatIndex, delivered, stolen, resType, homePos)
				}
				return
			}
			desired := steerAroundSolidObstacles(u, math.Atan2(homePos.Y-u.Pos.Y, homePos.X-u.Pos.X), world)
			u.Angle = rotateTowards(u.Angle, desired, u.TurnRate*1.15)
			moveShip(u, effSpeed*1.08, world)
			return
		}
	}

	// Priority 1: Stealable / dropped Cargo Pod
	var drop *CargoDrop
	if u.TargetCargoDropID != 0 {
		drop = world.FindCargoDropByID(u.TargetCargoDropID)
		if drop == nil {
			u.TargetCargoDropID = 0
		}
	}
	if drop == nil && u.CargoHeld < u.CargoCapacity {
		drop = world.FindNearestCargoDrop(u.Pos, tuning.CargoSeekRange)
		if drop != nil {
			u.TargetCargoDropID = drop.ID
		}
	}
	if drop != nil && drop.Amount > 0 && u.CargoHeld < u.CargoCapacity {
		dist := math.Hypot(drop.Pos.X-u.Pos.X, drop.Pos.Y-u.Pos.Y)
		if dist <= tuning.CargoPickupRadius {
			space := u.CargoCapacity - u.CargoHeld
			take := drop.Amount
			if take > space {
				take = space
			}
			drop.Amount -= take
			u.CargoHeld += take
			if drop.ResourceType != SpacePiratesArena.ResourceTypeNone {
				u.ResourceType = drop.ResourceType
				u.ResourceKey = drop.ResourceKey
			}
			if drop.OriginalSeatIndex != u.SeatIndex {
				u.CarryingStolen = true
			}
			u.TargetCargoDropID = 0
			if u.CargoHeld >= u.CargoCapacity || float64(u.CargoHeld) >= float64(u.CargoCapacity)*0.55 {
				u.AIState = "RETURN"
			}
			return
		}
		u.AIState = "SCOOP"
		desired := steerAroundSolidObstacles(u, math.Atan2(drop.Pos.Y-u.Pos.Y, drop.Pos.X-u.Pos.X), world)
		u.Angle = rotateTowards(u.Angle, desired, u.TurnRate*1.1)
		moveShip(u, effSpeed*1.05, world)
		return
	}

	// Priority 2: Drifting celestial resource node
	var targetNode *AsteroidNode
	if u.TargetNodeID != 0 {
		if detachedObjects[u.TargetClusterID] {
			u.TargetClusterID = 0
			u.TargetNodeID = 0
		} else if node, inBounds := world.FindNodeByID(u.TargetNodeID); inBounds {
			targetNode = node
		} else {
			u.TargetClusterID = 0
			u.TargetNodeID = 0
		}
	}
	if targetNode == nil {
		if u.CargoHeld > 0 && u.CargoCapacity > 0 && float64(u.CargoHeld) >= float64(u.CargoCapacity)*0.50 {
			u.AIState = "RETURN"
			return
		}
		if node, ok := world.FindNearestResourceNode(u.Pos, u.UnitType); ok {
			targetNode = node
			u.TargetNodeID = node.ID
			u.TargetClusterID = node.ClusterID
		} else if nodeAny, ok := world.FindNearestResourceNode(u.Pos, ""); ok {
			targetNode = nodeAny
			u.TargetNodeID = nodeAny.ID
			u.TargetClusterID = nodeAny.ClusterID
		}
	}

	if targetNode == nil {
		u.AIState = "PATROL"
		cx, cy := world.ArenaWidth*0.5, world.ArenaHeight*0.5
		desired := steerAroundSolidObstacles(u, math.Atan2(cy-u.Pos.Y, cx-u.Pos.X), world)
		u.Angle = rotateTowards(u.Angle, desired, u.TurnRate)
		moveShip(u, effSpeed*0.75, world)
		return
	}

	dx := targetNode.Pos.X - u.Pos.X
	dy := targetNode.Pos.Y - u.Pos.Y
	dist := math.Hypot(dx, dy)
	effHarvestOrbit := math.Max(harvestOrbitOffset, UnitHitboxRadius(u)+14.0)
	mineRange := targetNode.Radius + effHarvestOrbit + 22.0

	if dist <= mineRange {
		u.AIState = "HARVEST"
		desired := math.Atan2(dy, dx)
		u.Angle = rotateTowards(u.Angle, desired, u.TurnRate*1.2)
		orbitDist := targetNode.Radius + effHarvestOrbit
		pull := clampFloat((dist-orbitDist)*0.12, -1.2, 1.2)
		nx, ny := 1.0, 0.0
		if dist > 0.01 {
			nx, ny = dx/dist, dy/dist
		}
		u.Vel.X = targetNode.Vel.X + nx*pull + u.EnvAccel.X
		u.Vel.Y = targetNode.Vel.Y + ny*pull + u.EnvAccel.Y
		edgePad := math.Max(30.0, UnitHitboxRadius(u)+4.0)
		u.Pos.X = clampFloat(u.Pos.X+u.Vel.X, edgePad, world.ArenaWidth-edgePad)
		u.Pos.Y = clampFloat(u.Pos.Y+u.Vel.Y, edgePad, world.ArenaHeight-edgePad)

		ratePerSec := float64(u.HarvestRatePerSec)
		if ratePerSec <= 0 {
			ratePerSec = 10.0
		}
		if resCfg, ok := resources[targetNode.ResourceKey]; ok {
			if resCfg.DollarValuePerUnit > 0 {
				// Scale admin-configured resource dollar value by harvester extraction speed (10 = 1.0x baseline)
				ratePerSec = float64(resCfg.DollarValuePerUnit) * (ratePerSec / 10.0)
			} else {
				ratePerSec = (ratePerSec + float64(resCfg.YieldPerSec)) * 0.5
			}
			if resCfg.HarvesterUnitClass != u.UnitType {
				ratePerSec *= tuning.NonSpecialtyHarvestMult
			}
			u.ResourceKey = resCfg.ResourceKey
			u.ResourceType = SpacePiratesArena.ResourceType(resCfg.EnumCode)
		} else if targetNode.ResourceType != SpacePiratesArena.ResourceTypeNone {
			u.ResourceType = targetNode.ResourceType
			u.ResourceKey = targetNode.ResourceKey
		}

		u.CargoFracAccum += ratePerSec / TickRateHz
		if u.CargoFracAccum >= 1.0 {
			whole := int32(math.Floor(u.CargoFracAccum))
			u.CargoFracAccum -= float64(whole)
			u.CargoHeld += whole
			if u.CargoHeld >= u.CargoCapacity {
				u.CargoHeld = u.CargoCapacity
				u.AIState = "RETURN"
			}
		}
		return
	}

	u.AIState = "APPROACH"
	desired := steerAroundSolidObstacles(u, math.Atan2(dy, dx), world)
	u.Angle = rotateTowards(u.Angle, desired, u.TurnRate)
	moveShip(u, effSpeed, world)
}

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
	u.IsFiring = false
	effSpeed := u.Speed * unitEnvSpeedScale(u, world, tuning)

	isUnlimited := u.RepairSupplyMax < 0

	// Self-defense target for decoupled point-defense while healing or returning
	nearbyHostile := findOpportunisticInRangeTarget(u, unitsBySeat, world)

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

	// Pick or keep the most damaged friendly mobile ship (never heals Bases or Flagships)
	patient := findMostDamagedAlly(u, units, unitsBySeat[u.SeatIndex])
	if patient == nil {
		u.RepairTargetID = ""
		// Proactively top off at base if finite supply is below 50% and nobody needs healing right now
		if !isUnlimited && u.RepairSupplyMax > 0 && u.RepairSupply < u.RepairSupplyMax*0.50 {
			u.AIState = "RESUPPLY"
			return
		}
		// Hold pre-configured squad formation if part of a squad, else escort friendly harvesters/fleet
		if !u.IsSquadLeader && squadLeader != nil && !squadLeader.IsDestroyed && squadLeader.ID != u.ID {
			u.AIState = "FORM"
			formPt := computeFormationSlot(squadLeader, u, u.Formation, u.SlotOffset)
			aiming := aimNoseAndFire(u, nearbyHostile, world)
			moveTowardsPointDecoupled(u, formPt, effSpeed, 24.0, !aiming, world)
			clampUnitPos(u, world)
			return
		}
		if vip := findMostValuableFriendlyHarvester(u, unitsBySeat[u.SeatIndex]); vip != nil {
			u.AIState = "ESCORT"
			aiming := aimNoseAndFire(u, nearbyHostile, world)
			moveTowardsPointDecoupled(u, vip.Pos, effSpeed*0.92, 110.0, !aiming, world)
			clampUnitPos(u, world)
			return
		}
		u.AIState = "PATROL"
		aiming := aimNoseAndFire(u, nearbyHostile, world)
		moveTowardsPointDecoupled(u, Vec2{X: world.ArenaWidth * 0.5, Y: world.ArenaHeight * 0.5}, effSpeed*0.75, 160.0, !aiming, world)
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

// ============================================================================
// 4. COMBAT, INDIVIDUAL PROTOCOLS & PRE-CONFIGURED SQUAD AI
// ============================================================================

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
	u.IsFiring = false
	effSpeed := u.Speed * unitEnvSpeedScale(u, world, tuning)

	// Universal retaliation: any combat ship hit recently fights back at its attacker
	retal := resolveRetaliationTarget(u, units, currentTick)

	if evade, urgent := ComputeHazardAvoidanceVector(u, world); urgent {
		u.AIState = "EVADE"
		evadeCourse := math.Atan2(evade.Y, evade.X)
		aimTarget := retal
		if aimTarget == nil {
			aimTarget = findOpportunisticInRangeTarget(u, unitsBySeat, world)
		}
		aiming := aimNoseAndFire(u, aimTarget, world)
		if !aiming {
			u.Angle = rotateTowards(u.Angle, evadeCourse, u.TurnRate*1.4)
		}
		applyDecoupledThrust(u, evadeCourse, effSpeed*1.1)
		clampUnitPos(u, world)
		return
	}

	// Pre-configured squads use their saved squad doctrine; individually deployed ships strictly use their unit ai_behavior
	behavior := u.AIBehavior
	if u.SquadID > 0 && u.Doctrine != "" {
		behavior = u.Doctrine
	} else if u.BattalionID > 0 && u.Doctrine != "" {
		behavior = u.Doctrine
	}

	// Retreat morale disengagement: severely damaged combat hulls fall back to friendly base
	if !u.IsBase && !u.IsHarvester && u.ExtendedStats.RetreatMoraleThreshold > 0 {
		myBase := bases[u.SeatIndex]
		if myBase != nil && !myBase.IsDestroyed && averageHullRatio(u) <= u.ExtendedStats.RetreatMoraleThreshold {
			distToBase := math.Hypot(myBase.Pos.X-u.Pos.X, myBase.Pos.Y-u.Pos.Y)
			if distToBase > 160.0 {
				u.AIState = "RETREAT"
				opp := retal
				if opp == nil {
					opp = findOpportunisticInRangeTarget(u, unitsBySeat, world)
				}
				aiming := aimNoseAndFire(u, opp, world)
				moveTowardsPointDecoupled(u, myBase.Pos, effSpeed*1.05, 110.0, !aiming, world)
				clampUnitPos(u, world)
				return
			}
		}
	}

	if retal != nil {
		u.AIState = "RETALIATE"
		dx := retal.Pos.X - u.Pos.X
		dy := retal.Pos.Y - u.Pos.Y
		dRetal := math.Sqrt(dx*dx + dy*dy)
		engageTargetWithLOS(u, retal, dRetal, effSpeed, world)
		clampUnitPos(u, world)
		return
	}

	// Staggered target selection cache (~10Hz per unit, immediate invalidation on death)
	var target *Unit
	if u.CachedTargetID != "" && currentTick < u.NextTargetEvalTick {
		if cand, ok := units[u.CachedTargetID]; ok && cand != nil && !cand.IsDestroyed && cand.SeatIndex != u.SeatIndex && cand.SeatIndex >= 0 {
			target = cand
		}
	}
	if target == nil {
		target = selectHostileTarget(u, behavior, bases, unitsBySeat, seats, world)
		if target != nil {
			u.CachedTargetID = target.ID
		} else {
			u.CachedTargetID = ""
		}
		// Spread target re-scans across ticks so full fleets never spike simultaneously
		stagger := uint64(0)
		if len(u.ID) > 0 {
			stagger = uint64(u.ID[len(u.ID)-1]) % 6
		}
		u.NextTargetEvalTick = currentTick + 6 + stagger
	}

	// Escort Harvesters / Escort Interceptor protocol: stay near friendly harvesters and peel threats
	if behavior == "escort_harvesters" || behavior == "escort_interceptor" {
		vip := findMostValuableFriendlyHarvester(u, unitsBySeat[u.SeatIndex])
		if vip != nil {
			distVIP := math.Hypot(vip.Pos.X-u.Pos.X, vip.Pos.Y-u.Pos.Y)
			if target == nil || math.Hypot(target.Pos.X-vip.Pos.X, target.Pos.Y-vip.Pos.Y) > 460.0 {
				if distVIP > 125.0 {
					u.AIState = "ESCORT"
					u.SweepPhase += 0.045
					sweepAngle := vip.Angle + math.Sin(u.SweepPhase)*0.75
					slot := Vec2{
						X: vip.Pos.X + math.Cos(sweepAngle)*95.0,
						Y: vip.Pos.Y + math.Sin(sweepAngle)*95.0,
					}
					aiming := aimNoseAndFire(u, target, world)
					moveTowardsPointDecoupled(u, slot, effSpeed, 20.0, !aiming, world)
					clampUnitPos(u, world)
					return
				}
			}
		}
	}

	// Pre-configured squad formation cohesion (only applies to ships deployed as part of a configured squad)
	if u.SquadID > 0 && !u.IsSquadLeader && squadLeader != nil && !squadLeader.IsDestroyed && squadLeader.ID != u.ID {
		formPt := computeFormationSlot(squadLeader, u, u.Formation, u.SlotOffset)
		distForm := math.Hypot(formPt.X-u.Pos.X, formPt.Y-u.Pos.Y)
		maxLeash := tuning.SquadLeashRadius * 1.45
		if u.ExtendedStats.SquadCohesionLeashRange > 0 && u.ExtendedStats.SquadCohesionLeashRange < maxLeash {
			maxLeash = u.ExtendedStats.SquadCohesionLeashRange
		}
		if target == nil || distForm > maxLeash {
			u.AIState = "FORM"
			opp := target
			if opp == nil {
				opp = findOpportunisticInRangeTarget(u, unitsBySeat, world)
			}
			aiming := aimNoseAndFire(u, opp, world)
			moveTowardsPointDecoupled(u, formPt, effSpeed*1.05, 20.0, !aiming, world)
			clampUnitPos(u, world)
			return
		}
	} else if u.BattalionID > 0 && !u.IsCommandShip && battalionAnchor != nil && !battalionAnchor.IsDestroyed && battalionAnchor.ID != u.ID {
		distAnchor := math.Hypot(battalionAnchor.Pos.X-u.Pos.X, battalionAnchor.Pos.Y-u.Pos.Y)
		if target == nil || distAnchor > 340.0 {
			u.AIState = "BATTALION"
			opp := target
			if opp == nil {
				opp = findOpportunisticInRangeTarget(u, unitsBySeat, world)
			}
			aiming := aimNoseAndFire(u, opp, world)
			moveTowardsPointDecoupled(u, battalionAnchor.Pos, effSpeed, 80.0, !aiming, world)
			clampUnitPos(u, world)
			return
		}
	}

	if target == nil {
		u.AIState = "PATROL"
		moveTowardsPointDecoupled(u, Vec2{X: world.ArenaWidth * 0.5, Y: world.ArenaHeight * 0.5}, effSpeed*0.8, 140.0, true, world)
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
	if dist > engageThreshold {
		if opp := findOpportunisticInRangeTarget(u, unitsBySeat, world); opp != nil && opp.ID != target.ID {
			u.AIState = "ENGAGE"
			aiming := aimNoseAndFire(u, opp, world)
			moveTowardsPointDecoupled(u, target.Pos, effSpeed, u.OptimalRange*0.8, !aiming, world)
			clampUnitPos(u, world)
			return
		}
	}

	u.AIState = "ENGAGE"
	engageTargetWithLOS(u, target, dist, effSpeed, world)
	clampUnitPos(u, world)
}

func resolveRetaliationTarget(u *Unit, units map[string]*Unit, currentTick uint64) *Unit {
	if u.LastAttackerID == "" {
		return nil
	}
	if currentTick < u.LastAttackedTick || currentTick-u.LastAttackedTick > selfDefenseWindowTicks {
		u.LastAttackerID = ""
		return nil
	}
	attacker, ok := units[u.LastAttackerID]
	if !ok || attacker == nil || attacker.IsDestroyed || attacker.SeatIndex == u.SeatIndex || attacker.IsBase {
		u.LastAttackerID = ""
		return nil
	}
	maxRange := math.Max(u.ProjectileRange*1.35, 650.0)
	if math.Hypot(attacker.Pos.X-u.Pos.X, attacker.Pos.Y-u.Pos.Y) > maxRange {
		return nil
	}
	return attacker
}

func selectHostileTarget(
	u *Unit,
	behavior string,
	bases [MaxSeats]*Unit,
	unitsBySeat *[MaxSeats][]*Unit,
	seats *[MaxSeats]Seat,
	world *WorldState,
) *Unit {
	var best *Unit
	bestScore := math.MaxFloat64
	myBase := bases[u.SeatIndex]
	hasMyBase := myBase != nil && !myBase.IsDestroyed

	for seatIdx := int8(0); seatIdx < MaxSeats; seatIdx++ {
		if seatIdx == u.SeatIndex {
			continue
		}
		rivalSeat := &seats[seatIdx]
		rivalNearGoal := rivalSeat.ResourceMax > 0 && float64(rivalSeat.ResourceCurrent) >= float64(rivalSeat.ResourceMax)*0.72
		seatUnits := unitsBySeat[seatIdx]

		for _, other := range seatUnits {
			dx := other.Pos.X - u.Pos.X
			dy := other.Pos.Y - u.Pos.Y
			d := math.Sqrt(dx*dx + dy*dy)
			score := d

			// Close-to-flush stealth rule: prefer exposed targets at comparable distance,
			// but still pursue stealthed targets inward instead of ignoring them
			if other.IsStealthed && !canAcquireStealthed(u, other) {
				score += 170.0
			}

			// Extended AggroThreatWeight & AggroRange target scoring
			if other.ExtendedStats.AggroThreatWeight > 0 && other.ExtendedStats.AggroThreatWeight != 1.0 {
				score -= (other.ExtendedStats.AggroThreatWeight - 1.0) * 180.0
			}
			if u.ExtendedStats.AggroRange > 0 && d <= u.ExtendedStats.AggroRange {
				score -= 120.0
			}

			// Race-to-victory awareness: prioritize disrupting a rival near the resource goal
			if rivalNearGoal {
				score -= 220.0
			}

			// Urgent defense of own Command Base
			if hasMyBase && !other.IsBase {
				bdx := other.Pos.X - myBase.Pos.X
				bdy := other.Pos.Y - myBase.Pos.Y
				if bdx*bdx+bdy*bdy < 420.0*420.0 {
					score -= 360.0
				}
			}

			switch behavior {
			case "raid_harvesters", "harvester_hunter":
				if other.IsHarvester {
					score -= 560.0 + float64(other.CargoHeld)*1.5
				} else if other.IsBase {
					score += 420.0
				}
			case "assault_base":
				if other.IsBase {
					score -= 640.0
				} else if d > 360.0 {
					score += 180.0
				}
			case "heavy_bounty_striker":
				if other.IsBase {
					score -= 320.0
				} else if other.UnitType == "grav_extractor" || other.WeightClass >= 4 {
					score -= 420.0
				} else if other.IsHarvester {
					score -= 260.0
				}
			case "escort_harvesters", "escort_interceptor":
				if other.IsBase {
					score += 600.0
				} else if !other.IsHarvester {
					score -= 180.0
				}
			case "cryo_support":
				clusterBonus := 0.0
				const clusterRSq = 160.0 * 160.0
				for _, nearby := range seatUnits {
					if nearby.ID == other.ID {
						continue
					}
					ndx := nearby.Pos.X - other.Pos.X
					ndy := nearby.Pos.Y - other.Pos.Y
					if ndx*ndx+ndy*ndy < clusterRSq {
						clusterBonus += 140.0
					}
				}
				score -= clusterBonus
				if other.IsHarvester && other.CargoHeld > 0 {
					score -= 320.0
				}
			case "standoff_sniper":
				if other.WeightClass >= 4 || other.IsHarvester {
					score -= 260.0
				}
			case "nearest_threat":
				if other.IsBase {
					score += 240.0
				}
			default: // skirmish_seek, bounty_flagship, battalion_anchor
				if other.IsHarvester && other.CargoHeld > 0 {
					score -= 220.0
				}
				if other.IsBase {
					score += 220.0
				}
			}

			// Short-circuit expensive LOS raycast if candidate cannot beat bestScore even with clear LOS
			if score >= bestScore {
				continue
			}

			if !world.HasLineOfSight(u.Pos, other.Pos) {
				score += 95.0
			}

			if score < bestScore {
				bestScore = score
				best = other
			}
		}
	}

	return best
}

// ============================================================================
// 5. SHARED DECOUPLED RCS THRUST, INTERCEPT AIM, RIFT ASSAULT & LOS FLANKING
// ============================================================================

func applyDecoupledThrust(u *Unit, courseAngle float64, maxSpeed float64) {
	if u.ExtendedStats.IsStationaryAfterDeployment || maxSpeed <= 0 {
		u.Vel.X = 0
		u.Vel.Y = 0
		return
	}
	rel := angleDiffAbs(u.Angle, courseAngle)
	align := math.Cos(rel)
	latMag := math.Abs(math.Sin(rel))
	thrustScale := 0.82 + 0.18*((align+1.0)*0.5)

	// Directional RCS scaling (identity 1.0 at default StrafingSpeed=1, LateralThrustPower=1, ReverseThrustPower=1)
	if latMag > 0.05 {
		strafe := u.ExtendedStats.StrafingSpeed
		if strafe <= 0 {
			strafe = 1.0
		}
		lat := u.ExtendedStats.LateralThrustPower
		if lat <= 0 {
			lat = 1.0
		}
		latScale := clampFloat(math.Sqrt(strafe*lat), 0.35, 1.75)
		thrustScale *= 1.0 + (latScale-1.0)*latMag
	}
	if align < -0.05 {
		rev := u.ExtendedStats.ReverseThrustPower
		if rev <= 0 {
			rev = 1.0
		}
		revScale := clampFloat(rev, 0.35, 1.65)
		thrustScale *= 1.0 + (revScale-1.0)*(-align)
	}

	// Inertial damping resists external environmental pushback (identity 1.0 at default InertialDamping=1)
	damp := u.ExtendedStats.InertialDamping
	if damp <= 0 {
		damp = 1.0
	}
	envScale := 1.0 / clampFloat(damp, 0.35, 3.0)

	desiredVx := math.Cos(courseAngle)*maxSpeed*thrustScale + u.EnvAccel.X*envScale
	desiredVy := math.Sin(courseAngle)*maxSpeed*thrustScale + u.EnvAccel.Y*envScale

	// Velocity blend modulated by AccelerationCurve (default 1.0) and DriftCoefficient (default 0.0)
	accel := u.ExtendedStats.AccelerationCurve
	if accel <= 0 {
		accel = 1.0
	}
	drift := clampFloat(u.ExtendedStats.DriftCoefficient, 0, 1.0)
	blend := clampFloat(rcsVelocityBlend*clampFloat(accel, 0.25, 2.5)*(1.0-0.72*drift), 0.04, 0.75)

	u.Vel.X += (desiredVx - u.Vel.X) * blend
	u.Vel.Y += (desiredVy - u.Vel.Y) * blend
}

func moveTowardsPointDecoupled(u *Unit, dst Vec2, speed float64, arriveRadius float64, faceCourse bool, world *WorldState) {
	if u.ExtendedStats.IsStationaryAfterDeployment || speed <= 0 {
		u.Vel.X = 0
		u.Vel.Y = 0
		return
	}
	dx := dst.X - u.Pos.X
	dy := dst.Y - u.Pos.Y
	dist := math.Hypot(dx, dy)
	if dist <= arriveRadius {
		brakePower := u.ExtendedStats.BrakingThrustPower
		if brakePower <= 0 {
			brakePower = 2.0
		}
		damp := u.ExtendedStats.InertialDamping
		if damp <= 0 {
			damp = 1.0
		}
		// Baseline brakePower=2.0, damp=1.0 -> retention = 1 - 0.18 = 0.82
		brakeStrength := clampFloat(0.18*(brakePower/2.0)*clampFloat(damp, 0.35, 2.5), 0.04, 0.45)
		retention := 1.0 - brakeStrength
		u.Vel.X *= retention
		u.Vel.Y *= retention
		return
	}
	course := steerAroundSolidObstacles(u, math.Atan2(dy, dx), world)
	if faceCourse {
		u.Angle = rotateTowards(u.Angle, course, u.TurnRate)
	}
	applyDecoupledThrust(u, course, speed)
}

func unitEffectiveFireRange(u *Unit) float64 {
	fireRange := u.ProjectileRange
	if fireRange <= 0 {
		fireRange = 420.0
	}
	if u.ExtendedStats.EngagementRangeCap > 0 && u.ExtendedStats.EngagementRangeCap < fireRange {
		fireRange = u.ExtendedStats.EngagementRangeCap
	}
	return fireRange
}

func stealthDetectionRange(seeker, target *Unit) float64 {
	if target.ExtendedStats.RadarImmunityActive {
		vis := float64(seeker.ExtendedStats.VisionRange)
		if vis <= 0 {
			vis = 400.0
		}
		return clampFloat(vis*0.4, 80.0, 420.0)
	}
	sensorBase := math.Max(seeker.ExtendedStats.SensorRange, float64(seeker.ExtendedStats.VisionRange))
	if sensorBase <= 0 {
		sensorBase = math.Max(unitEffectiveFireRange(seeker), 420.0)
	}
	tierBonus := 1.0
	if seeker.ExtendedStats.SensorResolutionTier > 1 {
		tierBonus += float64(seeker.ExtendedStats.SensorResolutionTier-1) * 0.12
	}
	rcs := target.ExtendedStats.RadarCrossSection
	if rcs <= 0 {
		rcs = 1.0
	}
	rcsScale := clampFloat(rcs, 0.35, 2.0)
	return sensorBase * 0.5 * tierBonus * rcsScale
}

func canAcquireStealthed(seeker, target *Unit) bool {
	if !target.IsStealthed {
		return true
	}
	return math.Hypot(target.Pos.X-seeker.Pos.X, target.Pos.Y-seeker.Pos.Y) <= stealthDetectionRange(seeker, target)
}

func aimNoseAndFire(u *Unit, target *Unit, world *WorldState) bool {
	if target == nil || target.IsDestroyed || !u.CanFire {
		return false
	}
	if !canAcquireStealthed(u, target) {
		return false
	}
	dist := math.Hypot(target.Pos.X-u.Pos.X, target.Pos.Y-u.Pos.Y)
	fireRange := unitEffectiveFireRange(u)
	if target.IsStealthed {
		fireRange = math.Min(fireRange, stealthDetectionRange(u, target))
	}
	if dist > fireRange*1.25 {
		return false
	}

	aimAngle, leadPos, interceptDist := computeInterceptAim(u, target)
	u.Angle = rotateTowards(u.Angle, aimAngle, u.TurnRate)

	if _, _, inRift := findCoveringRiftField(target.Pos, world); inRift {
		if dist > riftCloseEngagementRange(u, target)+28.0 {
			return true
		}
	}

	tol := firingToleranceRad(u, target, interceptDist)
	if dist <= fireRange+UnitHitboxRadius(target) &&
		interceptDist <= fireRange+UnitHitboxRadius(target) &&
		angleDiffAbs(u.Angle, aimAngle) <= tol &&
		world.HasLineOfSight(u.Pos, target.Pos) &&
		world.HasLineOfSight(u.Pos, leadPos) {
		u.IsFiring = true
	}
	return true
}

func engageTargetWithLOS(u *Unit, target *Unit, dist float64, effSpeed float64, world *WorldState) {
	optRange := u.OptimalRange
	if optRange <= 0 {
		optRange = 280.0
	}
	fireRange := unitEffectiveFireRange(u)
	if optRange > fireRange*0.95 {
		optRange = fireRange * 0.95
	}
	if target.IsStealthed {
		fireRange = math.Min(fireRange, stealthDetectionRange(u, target))
		optRange = math.Min(optRange, fireRange*0.78)
	}

	// Singularity Rift close-assault: dive inside refraction bubble before firing
	riftFireCap := fireRange
	if _, _, inRift := findCoveringRiftField(target.Pos, world); inRift {
		closeRange := riftCloseEngagementRange(u, target)
		optRange = math.Min(optRange, closeRange)
		riftFireCap = math.Min(fireRange, closeRange+28.0)
	}

	hasLOS := world.HasLineOfSight(u.Pos, target.Pos)
	toTarget := math.Atan2(target.Pos.Y-u.Pos.Y, target.Pos.X-u.Pos.X)
	aimAngle, leadPos, interceptDist := computeInterceptAim(u, target)
	hasLeadLOS := hasLOS
	if hasLOS && !math.IsInf(interceptDist, 1) {
		hasLeadLOS = world.HasLineOfSight(u.Pos, leadPos)
	}

	if (!hasLOS || !hasLeadLOS) && dist <= fireRange*1.25 {
		u.AIState = "FLANK"
		u.IsFiring = false
		flankOffset := math.Pi * 0.42
		if dist > optRange {
			flankOffset = math.Pi * 0.32
		}
		side := pickOpenFlankSide(u, toTarget, flankOffset, world)
		flankCourse := steerAroundSolidObstacles(u, toTarget+side*flankOffset, world)
		if !math.IsInf(interceptDist, 1) {
			u.Angle = rotateTowards(u.Angle, aimAngle, u.TurnRate)
		} else {
			u.Angle = rotateTowards(u.Angle, toTarget, u.TurnRate)
		}
		applyDecoupledThrust(u, flankCourse, effSpeed)
		return
	}
	u.FlankHoldTicks = 0

	if dist <= fireRange*1.25 && !math.IsInf(interceptDist, 1) {
		u.Angle = rotateTowards(u.Angle, aimAngle, u.TurnRate)
	} else {
		closeCourse := steerAroundSolidObstacles(u, toTarget, world)
		u.Angle = rotateTowards(u.Angle, closeCourse, u.TurnRate)
	}

	if dist > optRange {
		closeCourse := steerAroundSolidObstacles(u, toTarget, world)
		applyDecoupledThrust(u, closeCourse, effSpeed)
	} else if dist < optRange*0.48 && !target.IsBase {
		u.AIState = "KITE"
		retreatCourse := steerAroundSolidObstacles(u, toTarget+math.Pi, world)
		applyDecoupledThrust(u, retreatCourse, effSpeed*0.85)
	} else {
		u.AIState = "FIRE"
		strafeDir := 1.0
		if u.FlankSide < 0 {
			strafeDir = -1.0
		}
		orbitCourse := steerAroundSolidObstacles(u, toTarget+strafeDir*(math.Pi*0.48), world)
		applyDecoupledThrust(u, orbitCourse, effSpeed*0.65)
	}

	tol := firingToleranceRad(u, target, interceptDist)
	if u.CanFire &&
		dist <= riftFireCap+UnitHitboxRadius(target) &&
		interceptDist <= fireRange+UnitHitboxRadius(target) &&
		hasLOS &&
		hasLeadLOS &&
		angleDiffAbs(u.Angle, aimAngle) <= tol {
		u.IsFiring = true
	}
}

func computeInterceptAim(shooter, target *Unit) (float64, Vec2, float64) {
	rx := target.Pos.X - shooter.Pos.X
	ry := target.Pos.Y - shooter.Pos.Y
	directDist := math.Hypot(rx, ry)
	directAngle := math.Atan2(ry, rx)

	vp := shooter.ProjectileSpeed
	if vp <= 0 || directDist < 1.0 {
		return directAngle, target.Pos, directDist
	}

	vx, vy := target.Vel.X, target.Vel.Y
	vSq := vx*vx + vy*vy
	if vSq < 1e-6 {
		return directAngle, target.Pos, directDist
	}

	a := vSq - vp*vp
	b := 2.0 * (rx*vx + ry*vy)
	c := rx*rx + ry*ry

	t := -1.0
	if math.Abs(a) < 1e-6 {
		if b < -1e-6 {
			t = -c / b
		}
	} else {
		disc := b*b - 4.0*a*c
		if disc >= 0 {
			sqrtD := math.Sqrt(disc)
			t1 := (-b - sqrtD) / (2.0 * a)
			t2 := (-b + sqrtD) / (2.0 * a)
			if t1 > 0 && t2 > 0 {
				t = math.Min(t1, t2)
			} else if t1 > 0 {
				t = t1
			} else if t2 > 0 {
				t = t2
			}
		}
	}

	if t <= 0 {
		return directAngle, target.Pos, math.Inf(1)
	}

	muzzle := UnitHitboxRadius(shooter) + 6.0
	t -= muzzle / vp
	if t < 0 {
		t = 0
	}
	if shooter.ProjectileRange > 0 {
		maxT := (shooter.ProjectileRange / vp) * 1.5
		if t > maxT {
			t = maxT
		}
	}

	leadPos := Vec2{
		X: target.Pos.X + vx*t,
		Y: target.Pos.Y + vy*t,
	}
	interceptDist := math.Hypot(leadPos.X-shooter.Pos.X, leadPos.Y-shooter.Pos.Y)
	aimAngle := math.Atan2(leadPos.Y-shooter.Pos.Y, leadPos.X-shooter.Pos.X)
	return aimAngle, leadPos, interceptDist
}

func firingToleranceRad(shooter, target *Unit, dist float64) float64 {
	if math.IsInf(dist, 1) || math.IsNaN(dist) {
		return 0.05
	}
	hitR := UnitHitboxRadius(target)
	if shooter.ProjType == "cryo" && shooter.CryoRadius > 0 {
		hitR += shooter.CryoRadius * 0.35
	}
	angHalf := math.Atan2(hitR*0.95, math.Max(1.0, dist))
	minTol, maxTol := 0.06, 0.20
	if shooter.ProjType == "cryo" {
		minTol, maxTol = 0.08, 0.22
	}
	return clampFloat(angHalf*1.2, minTol, maxTol)
}

func findCoveringRiftField(targetPos Vec2, world *WorldState) (Vec2, float64, bool) {
	if world == nil || world.Env == nil {
		return Vec2{}, 0, false
	}
	for _, obj := range world.Env.Objects {
		if obj.Physics.ProjectileBehavior != "refract" || obj.Physics.RefractAngleRad == 0 {
			continue
		}
		refractR := obj.Physics.RepulsionRadius
		fx, fy := obj.Center.X, obj.Center.Y
		for _, c := range obj.Components {
			if c.Kind == "rift_field" {
				refractR = c.Radius
				fx, fy = c.Pos.X, c.Pos.Y
				break
			}
		}
		if refractR > 0 && math.Hypot(targetPos.X-fx, targetPos.Y-fy) <= refractR+24.0 {
			return Vec2{X: fx, Y: fy}, refractR, true
		}
	}
	return Vec2{}, 0, false
}

func riftCloseEngagementRange(shooter, target *Unit) float64 {
	if shooter.ProjType == "cryo" {
		return 130.0
	}
	return UnitHitboxRadius(shooter) + UnitHitboxRadius(target) + 38.0
}

func findOpportunisticInRangeTarget(u *Unit, unitsBySeat *[MaxSeats][]*Unit, world *WorldState) *Unit {
	if !u.CanFire {
		return nil
	}
	baseRange := unitEffectiveFireRange(u)
	var best *Unit
	bestScore := -1e18
	for seatIdx := int8(0); seatIdx < MaxSeats; seatIdx++ {
		if seatIdx == u.SeatIndex {
			continue
		}
		for _, cand := range unitsBySeat[seatIdx] {
			effRange := baseRange * 0.95
			if cand.IsStealthed {
				effRange = math.Min(effRange, stealthDetectionRange(u, cand))
			}
			maxR := effRange + UnitHitboxRadius(cand)
			dx := cand.Pos.X - u.Pos.X
			dy := cand.Pos.Y - u.Pos.Y
			dSq := dx*dx + dy*dy
			if dSq > maxR*maxR {
				continue
			}
			d := math.Sqrt(dSq)
			score := -d
			if cand.IsHarvester && cand.CargoHeld > 0 {
				score += 320.0
			}
			if cand.IsBase {
				score -= 200.0
			}
			if score <= bestScore {
				continue
			}
			if _, _, inRift := findCoveringRiftField(cand.Pos, world); inRift {
				if d > riftCloseEngagementRange(u, cand)+28.0 {
					continue
				}
			}
			if !world.HasLineOfSight(u.Pos, cand.Pos) {
				continue
			}
			bestScore = score
			best = cand
		}
	}
	return best
}

func findMostValuableFriendlyHarvester(u *Unit, allies []*Unit) *Unit {
	var best *Unit
	bestScore := -1.0
	for _, ally := range allies {
		if !ally.IsHarvester {
			continue
		}
		dx := ally.Pos.X - u.Pos.X
		dy := ally.Pos.Y - u.Pos.Y
		score := float64(ally.CargoHeld)*2.0 + 100.0 - math.Sqrt(dx*dx+dy*dy)*0.08
		if score > bestScore {
			bestScore = score
			best = ally
		}
	}
	return best
}

func computeFormationSlot(leader, follower *Unit, formation string, slotIdx int) Vec2 {
	if slotIdx <= 0 {
		slotIdx = 1
	}
	side := 1.0
	if slotIdx%2 == 0 {
		side = -1.0
	}
	rank := float64((slotIdx + 1) / 2)

	minSep := (UnitHitboxRadius(leader) + UnitHitboxRadius(follower)) * 1.18
	var localX, localY float64
	switch formation {
	case "line":
		localX = 0
		localY = side * rank * math.Max(56.0, minSep)
	case "flank":
		localX = math.Max(35.0, minSep*0.52)
		localY = side * rank * math.Max(78.0, minSep*1.12)
	case "guard":
		angle := float64(slotIdx) * (2.0 * math.Pi / 5.0)
		guardR := math.Max(68.0, minSep*1.12)
		localX = math.Cos(angle) * guardR
		localY = math.Sin(angle) * guardR
	default: // wedge
		step := math.Max(48.0, minSep*0.78)
		localX = -rank * step
		localY = side * rank * step
	}

	c, s := math.Cos(leader.Angle), math.Sin(leader.Angle)
	return Vec2{
		X: leader.Pos.X + localX*c - localY*s,
		Y: leader.Pos.Y + localX*s + localY*c,
	}
}

// applyLocalUnitAvoidance adds a gentle repulsive + tangential velocity bias to mobile ships
// entering a neighbor's soft avoidance halo (radA + radB + 18px) so fleets flow around each
// other cleanly instead of deadlocking head-on against the hard outer-ring collision solver.
func applyLocalUnitAvoidance(allUnits []*Unit) {
	n := len(allUnits)
	if n < 2 {
		return
	}
	const softBuffer = 18.0
	radii := make([]float64, n)
	for i, u := range allUnits {
		radii[i] = UnitHitboxRadius(u)
	}
	for i := 0; i < n; i++ {
		u := allUnits[i]
		if u.ExtendedStats.IsStationaryAfterDeployment || (u.IsBase && u.Speed <= 0) || u.Speed <= 0 {
			continue
		}
		radA := radii[i]
		var ax, ay float64
		for j := 0; j < n; j++ {
			if i == j {
				continue
			}
			other := allUnits[j]
			avoidR := radA + radii[j] + softBuffer
			dx := u.Pos.X - other.Pos.X
			if dx >= avoidR || dx <= -avoidR {
				continue
			}
			dy := u.Pos.Y - other.Pos.Y
			if dy >= avoidR || dy <= -avoidR {
				continue
			}
			d2 := dx*dx + dy*dy
			if d2 >= avoidR*avoidR || d2 < 1e-6 {
				continue
			}
			d := math.Sqrt(d2)
			nx, ny := dx/d, dy/d
			weight := (avoidR - d) / softBuffer
			if weight > 1.0 {
				weight = 1.0
			}
			// Outward push plus subtle right-hand tangential slide to break head-on symmetry.
			ax += (nx - ny*0.35) * weight
			ay += (ny + nx*0.35) * weight
		}
		mag := math.Hypot(ax, ay)
		if mag <= 1e-4 {
			continue
		}
		maxNudge := u.Speed * 0.24
		scale := math.Min(1.0, mag) * maxNudge / mag
		u.Vel.X += ax * scale
		u.Vel.Y += ay * scale
		// Keep soft avoidance within reasonable cruise envelope.
		maxSpd := u.Speed * 1.15
		if curSpd := math.Hypot(u.Vel.X, u.Vel.Y); curSpd > maxSpd && maxSpd > 0 {
			u.Vel.X = (u.Vel.X / curSpd) * maxSpd
			u.Vel.Y = (u.Vel.Y / curSpd) * maxSpd
		}
	}
}

func moveShip(u *Unit, effSpeed float64, world *WorldState) {
	targetVx := math.Cos(u.Angle)*effSpeed + u.EnvAccel.X
	targetVy := math.Sin(u.Angle)*effSpeed + u.EnvAccel.Y
	u.Vel.X += (targetVx - u.Vel.X) * rcsVelocityBlend
	u.Vel.Y += (targetVy - u.Vel.Y) * rcsVelocityBlend
	clampUnitPos(u, world)
}

func clampUnitPos(u *Unit, world *WorldState) {
	edgePad := math.Max(28.0, UnitHitboxRadius(u)+4.0)
	u.Pos.X = clampFloat(u.Pos.X+u.Vel.X, edgePad, world.ArenaWidth-edgePad)
	u.Pos.Y = clampFloat(u.Pos.Y+u.Vel.Y, edgePad, world.ArenaHeight-edgePad)
}

func steerAroundSolidObstacles(u *Unit, desiredAngle float64, world *WorldState) float64 {
	if world == nil || world.Env == nil || len(world.Env.Objects) == 0 {
		return desiredAngle
	}

	shipR := UnitHitboxRadius(u)
	lookahead := 95.0 + shipR
	dirX := math.Cos(desiredAngle)
	dirY := math.Sin(desiredAngle)
	segA := envphysics.Vec2{X: u.Pos.X, Y: u.Pos.Y}
	segB := envphysics.Vec2{X: u.Pos.X + dirX*lookahead, Y: u.Pos.Y + dirY*lookahead}

	bestT := 2.0
	var blockCenter Vec2
	blockR := 0.0

	for _, obj := range world.Env.Objects {
		if obj.ObjectType == "gas_giant" || obj.ObjectType == "nebula_field" {
			continue
		}
		if _, ok := envphysics.SegmentCircleHitT(segA, segB, obj.Center, obj.BoundingRadius+shipR+18.0); !ok {
			continue
		}
		for _, c := range obj.Components {
			if !envphysics.IsSolidBlockingComponent(c.Kind) && c.Kind != "rift_core" {
				continue
			}
			clearR := c.Radius + shipR + 14.0
			if hitT, ok := envphysics.SegmentCircleHitT(segA, segB, c.Pos, clearR); ok && hitT < bestT {
				bestT = hitT
				blockCenter = Vec2{X: c.Pos.X, Y: c.Pos.Y}
				blockR = clearR
			}
		}
	}

	if blockR <= 0 {
		return desiredAngle
	}

	relX := blockCenter.X - u.Pos.X
	relY := blockCenter.Y - u.Pos.Y
	cross := dirX*relY - dirY*relX
	side := -1.0
	if cross < 0 {
		side = 1.0
	}
	urgency := 1.0 - clampFloat(bestT, 0, 1)
	return desiredAngle + (0.45+0.85*urgency)*side
}

func pickOpenFlankSide(u *Unit, toTarget float64, flankOffset float64, world *WorldState) float64 {
	if world == nil || world.Env == nil {
		return 1.0
	}

	isSideBlocked := func(side float64) bool {
		ang := toTarget + side*flankOffset
		px := u.Pos.X + math.Cos(ang)*90.0
		py := u.Pos.Y + math.Sin(ang)*90.0
		margin := math.Min(math.Min(px, world.ArenaWidth-px), math.Min(py, world.ArenaHeight-py))
		if margin < 65.0 {
			return true
		}
		return !world.HasLineOfSight(u.Pos, Vec2{X: px, Y: py})
	}

	if u.FlankHoldTicks > 0 && u.FlankSide != 0 {
		u.FlankHoldTicks--
		if !isSideBlocked(float64(u.FlankSide)) {
			return float64(u.FlankSide)
		}
	}

	probeDist := 165.0
	velSpd := math.Hypot(u.Vel.X, u.Vel.Y)
	velHeading := math.Atan2(u.Vel.Y, u.Vel.X)

	scoreSide := func(side float64) float64 {
		ang := toTarget + side*flankOffset
		px := u.Pos.X + math.Cos(ang)*probeDist
		py := u.Pos.Y + math.Sin(ang)*probeDist
		score := 0.0
		margin := math.Min(math.Min(px, world.ArenaWidth-px), math.Min(py, world.ArenaHeight-py))
		if margin < 95.0 {
			score -= (95.0 - margin) * 4.0
		}
		if world.HasLineOfSight(u.Pos, Vec2{X: u.Pos.X + math.Cos(ang)*90.0, Y: u.Pos.Y + math.Sin(ang)*90.0}) {
			score += 80.0
		}
		if world.HasLineOfSight(u.Pos, Vec2{X: px, Y: py}) {
			score += 200.0
		}
		if velSpd > 0.35 {
			score -= angleDiffAbs(velHeading, ang) * 55.0
		} else if u.FlankSide != 0 && side == float64(u.FlankSide) {
			score += 25.0
		}
		return score
	}

	chosen := 1.0
	if scoreSide(-1.0) > scoreSide(1.0) {
		chosen = -1.0
	}
	u.FlankSide = int8(chosen)
	u.FlankHoldTicks = flankHoldTicks
	return chosen
}

func angleDiffAbs(a, b float64) float64 {
	return math.Abs(normalizeAngle(b - a))
}

func averageShieldRatio(u *Unit) float64 {
	if u.ShieldBase <= 0 {
		return 1.0
	}
	if u.UnifiedVitals {
		return clampFloat(u.UnifiedShield/u.ShieldBase, 0, 1)
	}
	avg := (u.Shields.Front + u.Shields.Rear + u.Shields.Port + u.Shields.Starboard) / 4.0
	return clampFloat(avg/u.ShieldBase, 0, 1)
}

func averageHullRatio(u *Unit) float64 {
	if u.HullBase <= 0 {
		return 1.0
	}
	if u.UnifiedVitals {
		return clampFloat(u.UnifiedHull/u.HullBase, 0, 1)
	}
	avg := (u.Hull.Front + u.Hull.Rear + u.Hull.Port + u.Hull.Starboard) / 4.0
	return clampFloat(avg/u.HullBase, 0, 1)
}

func formatSeatLabel(seatIdx int8) string {
	return "seat-" + CardinalSeatKey(seatIdx)
}
