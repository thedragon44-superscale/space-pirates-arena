package spacePiratesArena

import (
	"math"

	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

const (
	baseAggroRange             = 360.0
	flagshipManualDeadmanTicks = TickRateHz / 2 // 0.5s deadman timeout (30 ticks at 60Hz)
)

// ============================================================================
// 1. CORNER COMMAND BASE (UNIFIED SHIELD REGEN + POINT-DEFENSE TURRET)
// ============================================================================

func stepBaseAI(u *Unit, unitsBySeat *[MaxSeats][]*Unit, seats *[MaxSeats]Seat, world *WorldState, ruleset models.SPARuleset, currentTick uint64) {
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
		if AreSeatsAllied(seats, u.SeatIndex, seatIdx) {
			continue
		}
		for _, other := range unitsBySeat[seatIdx] {
			if other.IsBase || !canAcquireStealthed(u, other) {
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
// 1b. MOBILE FLAGSHIP MANUAL CONTROL (HUMAN PLAYERS) & AI (HOLD / ADVANCE / SUPPORT / EVADE)
// ============================================================================

func isFlagshipImmobilized(u *Unit) bool {
	return u != nil &&
		u.ExtendedStats.IsStationaryAfterDeployment &&
		!u.ChassisBase.ExtendedStats.IsStationaryAfterDeployment
}

func flagshipEnvSpeedScale(u *Unit, world *WorldState, tuning models.SPATuningConfig) float64 {
	if u == nil || isFlagshipImmobilized(u) {
		return 0
	}
	if u.ExtendedStats.IsStationaryAfterDeployment {
		drag := u.EnvDragScale
		if drag <= 0 {
			drag = 1.0
		}
		cryo := 1.0
		if world != nil {
			cryo = world.CryoSpeedMultiplierWithFloor(u.Pos, u.SeatIndex, tuning.CryoMinSpeedFloor)
		}
		scale := drag * cryo
		if scale < tuning.CryoMinSpeedFloor {
			scale = tuning.CryoMinSpeedFloor
		}
		return scale
	}
	return unitEnvSpeedScale(u, world, tuning)
}

func stepFlagshipManual(
	u *Unit,
	seat *Seat,
	world *WorldState,
	tuning models.SPATuningConfig,
	currentTick uint64,
) {
	u.AIState = "PILOT"
	u.IsFiring = false

	effSpeed := u.Speed * flagshipEnvSpeedScale(u, world, tuning)
	turnRate := u.TurnRate

	// Rotate toward mouse world target using the data-driven TurnRate of the unit/flagship being flown
	// (from sp_unit_configs + active pilot modifiers); 16px deadzone prevents 180-degree oscillation over pointer.
	if seat.ManualHasAim && turnRate > 0 {
		dx := seat.ManualAimX - u.Pos.X
		dy := seat.ManualAimY - u.Pos.Y
		if dx*dx+dy*dy > 256.0 {
			desiredAngle := math.Atan2(dy, dx)
			u.Angle = rotateTowards(u.Angle, desiredAngle, turnRate)
		}
	}

	// Deadman timeout: zero thrust & fire if client stopped sending input packets
	// (e.g. lost connection, blurred tab, or opened a modal without final zero frame).
	inputFresh := seat.ManualLastInputTick > 0 && currentTick <= seat.ManualLastInputTick+flagshipManualDeadmanTicks
	fwd := 0.0
	strafe := 0.0
	firing := false
	if inputFresh {
		fwd = seat.ManualMoveForward
		strafe = seat.ManualMoveStrafe
		firing = seat.ManualFire
	}

	// Clamp & normalize directional vector so diagonal W+A/W+D never exceeds 1.0x speed
	mag := math.Hypot(fwd, strafe)
	if mag > 1.0 {
		fwd /= mag
		strafe /= mag
	}

	// Ship-relative thrust in Y-down screen/world coordinates:
	//   forward (W = +1, S = -1) -> (cos(a), sin(a))
	//   strafe  (D = +1, A = -1) -> (-sin(a), cos(a))  [visually right of heading in Y-down]
	const flagshipVelBlend = 0.16
	if fwd != 0 || strafe != 0 {
		cosA := math.Cos(u.Angle)
		sinA := math.Sin(u.Angle)
		dirX := cosA*fwd - sinA*strafe
		dirY := sinA*fwd + cosA*strafe
		targetVx := dirX*effSpeed + u.EnvAccel.X
		targetVy := dirY*effSpeed + u.EnvAccel.Y
		u.Vel.X += (targetVx - u.Vel.X) * flagshipVelBlend
		u.Vel.Y += (targetVy - u.Vel.Y) * flagshipVelBlend
	} else {
		u.Vel.X = u.Vel.X*0.85 + u.EnvAccel.X*flagshipVelBlend
		u.Vel.Y = u.Vel.Y*0.85 + u.EnvAccel.Y*flagshipVelBlend
		if math.Hypot(u.Vel.X, u.Vel.Y) < 0.05 {
			u.Vel = Vec2{}
		}
	}

	clampUnitPos(u, world)
	// Cancel outward wall-normal velocity when pressed against an arena boundary so sliding
	// along walls and reversing off edges is crisp and client dead-reckoning never pushes past bounds.
	edgePad := math.Max(28.0, UnitHitboxRadius(u)+4.0)
	if u.Pos.X <= edgePad && u.Vel.X < 0 {
		u.Vel.X = 0
	} else if u.Pos.X >= world.ArenaWidth-edgePad && u.Vel.X > 0 {
		u.Vel.X = 0
	}
	if u.Pos.Y <= edgePad && u.Vel.Y < 0 {
		u.Vel.Y = 0
	} else if u.Pos.Y >= world.ArenaHeight-edgePad && u.Vel.Y > 0 {
		u.Vel.Y = 0
	}

	if firing && u.CanFire {
		u.IsFiring = true
	}
}

func stepFlagshipAI(
	u *Unit,
	navMode SpacePiratesArena.FlagshipNavMode,
	homeAnchor Vec2,
	unitsBySeat *[MaxSeats][]*Unit,
	seats *[MaxSeats]Seat,
	world *WorldState,
	ruleset models.SPARuleset,
	tuning models.SPATuningConfig,
	currentTick uint64,
) {
	u.IsFiring = false
	if tuning.AIFlagship.HoldEnterMult <= 0 {
		tuning = models.NormalizeSPATuningConfig(tuning)
	}
	aiF := tuning.AIFlagship

	effSpeed := u.Speed * flagshipEnvSpeedScale(u, world, tuning)
	turnRate := u.TurnRate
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
		if AreSeatsAllied(seats, u.SeatIndex, seatIdx) {
			continue
		}
		for _, other := range unitsBySeat[seatIdx] {
			if other == nil || other.IsDestroyed || !canAcquireStealthed(u, other) {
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

	const flagshipVelBlend = 0.16

	brakeAndAim := func(fireArc float64) {
		u.Vel.X *= 0.85
		u.Vel.Y *= 0.85
		if math.Hypot(u.Vel.X, u.Vel.Y) < 0.05 {
			u.Vel = Vec2{}
		}
		clampUnitPos(u, world)
		if fireTarget != nil {
			if turnRate > 0 {
				u.Angle = rotateTowards(u.Angle, aimAngle, turnRate)
			}
			if u.CanFire && angleDiffAbs(u.Angle, aimAngle) < fireArc {
				u.IsFiring = true
			}
		}
	}

	steerToPoint := func(dest Vec2, arriveSlowR float64, fireArc float64) {
		dx := dest.X - u.Pos.X
		dy := dest.Y - u.Pos.Y
		dist := math.Hypot(dx, dy)
		var course float64
		if evade, urgent := ComputeHazardAvoidanceVector(u, world); urgent {
			course = math.Atan2(evade.Y, evade.X)
		} else {
			course = steerAroundObstaclesToDest(u, dest, 0, world)
		}

		// Orient nose toward fireTarget when close to firing position, otherwise turn toward travel course
		if turnRate > 0 {
			if fireTarget != nil && dist <= math.Max(arriveSlowR*1.4, 220.0) {
				u.Angle = rotateTowards(u.Angle, aimAngle, turnRate)
			} else {
				u.Angle = rotateTowards(u.Angle, course, turnRate)
			}
		}

		// Capital decoupled RCS thrust: velocity always tracks `course` with arrival slowdown and
		// gentle alignment modulation so slow turn rates NEVER trap the flagship orbiting a point.
		arriveScale := 1.0
		if arriveSlowR > 0 && dist < arriveSlowR {
			arriveScale = clampFloat(dist/arriveSlowR, 0.25, 1.0)
		}
		align := math.Cos(angleDiffAbs(u.Angle, course))
		alignScale := 0.58 + 0.42*((align+1.0)*0.5)
		targetSpd := effSpeed * arriveScale * alignScale
		targetVx := math.Cos(course)*targetSpd + u.EnvAccel.X
		targetVy := math.Sin(course)*targetSpd + u.EnvAccel.Y
		u.Vel.X += (targetVx - u.Vel.X) * flagshipVelBlend
		u.Vel.Y += (targetVy - u.Vel.Y) * flagshipVelBlend
		clampUnitPos(u, world)

		if fireTarget != nil && u.CanFire && angleDiffAbs(u.Angle, aimAngle) < fireArc {
			u.IsFiring = true
		}
	}

	// Even in HOLD, sidestep imminent lethal hazards (comets / gas cores)
	if evade, urgent := ComputeHazardAvoidanceVector(u, world); urgent && navMode == SpacePiratesArena.FlagshipNavModeHold {
		u.AIState = "EVADE"
		evadeAngle := math.Atan2(evade.Y, evade.X)
		evadeDest := Vec2{
			X: clampFloat(u.Pos.X+math.Cos(evadeAngle)*240.0, 110, world.ArenaWidth-110),
			Y: clampFloat(u.Pos.Y+math.Sin(evadeAngle)*240.0, 110, world.ArenaHeight-110),
		}
		steerToPoint(evadeDest, 60.0, 0.42)
		return
	}

	switch navMode {
	case SpacePiratesArena.FlagshipNavModeAdvance:
		u.AIState = "ADVANCE"
		u.FlagshipHasCover = false
		advTarget := nearestEnemyFlagship
		if advTarget == nil {
			advTarget = nearestEnemy
		}
		if advTarget == nil {
			u.FlagshipHolding = true
			brakeAndAim(0.32)
			return
		}
		dist := math.Hypot(advTarget.Pos.X-u.Pos.X, advTarget.Pos.Y-u.Pos.Y)
		hasLOS := world.HasLineOfSight(u.Pos, advTarget.Pos)
		holdEnter := optRange * aiF.HoldEnterMult
		holdExit := optRange * aiF.HoldExitMult
		if u.FlagshipHolding {
			if dist > holdExit || !hasLOS {
				u.FlagshipHolding = false
			}
		} else if dist <= holdEnter && hasLOS {
			u.FlagshipHolding = true
		}

		if !u.FlagshipHolding {
			steerToPoint(advTarget.Pos, math.Max(120.0, optRange*0.45), 0.38)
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
		u.FlagshipHasCover = false
		// Priority 1: Friendly harvesters (under fire > carrying cargo > sticky current > nearest)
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
					score += aiF.SupportHarvUnderFireBonus
				}
				if ally.CargoHeld > 0 {
					score += aiF.SupportHarvCargoBonus
				}
				if ally.ID == u.FlagshipEscortID {
					score += aiF.SupportHarvStickyBonus // stickiness prevents bouncing between two equidistant harvesters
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
			u.FlagshipEscortID = ""
			u.FlagshipHolding = true
			brakeAndAim(0.32)
			return
		}
		u.FlagshipEscortID = escortTarget.ID

		escortDist := math.Max(120.0, u.RallyAuraRadius*0.44)
		dist := math.Hypot(escortTarget.Pos.X-u.Pos.X, escortTarget.Pos.Y-u.Pos.Y)
		if u.FlagshipHolding {
			if dist > escortDist*1.28 {
				u.FlagshipHolding = false
			}
		} else if dist <= escortDist*0.92 {
			u.FlagshipHolding = true
		}

		if !u.FlagshipHolding {
			steerToPoint(escortTarget.Pos, escortDist, 0.42)
		} else {
			brakeAndAim(0.36)
		}

	case SpacePiratesArena.FlagshipNavModeEvade:
		u.AIState = "EVADE"
		threat := nearestEnemy
		if threat == nil {
			threat = nearestEnemyFlagship
		}

		// Priority 1: Hide behind a nearby projectile-blocking map object (sticky cover spot with re-eval cooldown)
		if threat != nil {
			needReeval := !u.FlagshipHasCover ||
				currentTick >= u.FlagshipCoverTick+45 ||
				world.HasLineOfSight(u.FlagshipCoverPos, threat.Pos) ||
				!isPointClearOfSolidObstacles(u.FlagshipCoverPos, UnitHitboxRadius(u)+8.0, world)
			if needReeval {
				if coverPt, found := findProjectileBlockingCoverPointWithMaxDist(u, threat.Pos, world, aiF.CoverMaxDist); found {
					u.FlagshipCoverPos = coverPt
					u.FlagshipHasCover = true
					u.FlagshipCoverTick = currentTick
				} else {
					u.FlagshipHasCover = false
				}
			}

			if u.FlagshipHasCover {
				coverDist := math.Hypot(u.FlagshipCoverPos.X-u.Pos.X, u.FlagshipCoverPos.Y-u.Pos.Y)
				inShadow := !world.HasLineOfSight(u.Pos, threat.Pos)
				if (inShadow && coverDist <= 85.0) || coverDist <= 42.0 {
					u.FlagshipHolding = true
					brakeAndAim(0.42)
					return
				}
				u.FlagshipHolding = false
				steerToPoint(u.FlagshipCoverPos, 130.0, 0.48)
				return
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
			steerToPoint(dest, 110.0, 0.48)
			return
		}

		// No active enemy threats — return gently toward home anchor
		u.FlagshipHasCover = false
		homeDist := math.Hypot(homeAnchor.X-u.Pos.X, homeAnchor.Y-u.Pos.Y)
		if u.FlagshipHolding {
			if homeDist > 125.0 {
				u.FlagshipHolding = false
			}
		} else if homeDist <= 75.0 {
			u.FlagshipHolding = true
		}
		if !u.FlagshipHolding {
			steerToPoint(homeAnchor, 140.0, 0.35)
		} else {
			brakeAndAim(0.32)
		}

	default:
		// HOLD: anchor position, orient weapons toward threats in range
		u.AIState = "HOLD"
		u.FlagshipHasCover = false
		u.FlagshipHolding = true
		brakeAndAim(0.30)
	}
}

// findProjectileBlockingCoverPoint locates the best tactical shadow spot behind a
// projectile-blocking map object (object sits directly between threatPos and flagship).
func findProjectileBlockingCoverPoint(u *Unit, threatPos Vec2, world *WorldState) (Vec2, bool) {
	return findProjectileBlockingCoverPointWithMaxDist(u, threatPos, world, models.DefaultSPATuningConfig().AIFlagship.CoverMaxDist)
}

func findProjectileBlockingCoverPointWithMaxDist(u *Unit, threatPos Vec2, world *WorldState, coverMaxDist float64) (Vec2, bool) {
	if world == nil || world.Env == nil || len(world.Env.Objects) == 0 {
		return Vec2{}, false
	}
	if coverMaxDist <= 0 {
		coverMaxDist = 1250.0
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

		// Ensure the clamped cover spot breaks line of sight from threatPos and doesn't overlap solid obstacles
		if world.HasLineOfSight(coverPt, threatPos) || !isPointClearOfSolidObstacles(coverPt, shipR+10.0, world) {
			continue
		}

		travelDist := math.Hypot(coverPt.X-u.Pos.X, coverPt.Y-u.Pos.Y)
		if travelDist > coverMaxDist {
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
