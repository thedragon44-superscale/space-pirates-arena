package spacePiratesArena

import (
	"math"

	"space-pirates-arena-server/internal/game/envphysics"
	"space-pirates-arena-server/internal/models"
)

// computeHarvesterInterdictPoint calculates a blocking intercept point directly between an enemy
// harvester and its flagship/base (with return-velocity lead, base-clearance clamp, and tight
// lateral picket-line spread so raiding squads seal off the return lane).
func computeHarvesterInterdictPoint(
	u, target *Unit,
	enemyHome Vec2,
	enemyBaseR float64,
	dist, moveSpeed, optRange float64,
	world *WorldState,
) Vec2 {
	if optRange <= 0 {
		optRange = 280.0
	}
	anchor := target.Pos
	if target.AIState == "RETURN" {
		leadTicks := clampFloat(dist/math.Max(moveSpeed*1.35, 1.8), 0, 26.0)
		anchor.X += target.Vel.X * leadTicks
		anchor.Y += target.Vel.Y * leadTicks
	}

	hx := enemyHome.X - anchor.X
	hy := enemyHome.Y - anchor.Y
	hDist := math.Hypot(hx, hy)
	if hDist < 1e-3 {
		return target.Pos
	}
	ux, uy := hx/hDist, hy/hDist

	minClear := UnitHitboxRadius(u) + UnitHitboxRadius(target) + 42.0
	standoff := clampFloat(optRange*0.55, minClear, 210.0)
	if hDist < standoff*1.15 {
		standoff = hDist * 0.52
	}
	if enemyBaseR > 0 {
		maxStandoff := hDist - (enemyBaseR + UnitHitboxRadius(u) + 52.0)
		if maxStandoff > minClear*0.55 && standoff > maxStandoff {
			standoff = maxStandoff
		}
	}

	latOffsets := [3]float64{0.0, 48.0, -48.0}
	lat := latOffsets[(u.SeqID+uint32(u.SlotOffset))%3]
	pt := Vec2{
		X: clampFloat(anchor.X+ux*standoff-uy*lat, 48.0, world.ArenaWidth-48.0),
		Y: clampFloat(anchor.Y+uy*standoff+ux*lat, 48.0, world.ArenaHeight-48.0),
	}

	// If approaching from behind the harvester, arc smoothly around its flank instead of bumping its stern
	segA := envphysics.Vec2{X: u.Pos.X, Y: u.Pos.Y}
	segB := envphysics.Vec2{X: pt.X, Y: pt.Y}
	harvC := envphysics.Vec2{X: target.Pos.X, Y: target.Pos.Y}
	clearR := UnitHitboxRadius(u) + UnitHitboxRadius(target) + 22.0
	if _, hits := envphysics.SegmentCircleHitT(segA, segB, harvC, clearR); hits {
		cross := ux*(u.Pos.Y-target.Pos.Y) - uy*(u.Pos.X-target.Pos.X)
		side := 1.0
		if cross < -1e-3 || (math.Abs(cross) <= 1e-3 && u.SeqID%2 == 1) {
			side = -1.0
		}
		arcR := clearR + 36.0
		pt = Vec2{
			X: clampFloat(target.Pos.X-uy*side*arcR+ux*standoff*0.25, 48.0, world.ArenaWidth-48.0),
			Y: clampFloat(target.Pos.Y+ux*side*arcR+uy*standoff*0.25, 48.0, world.ArenaHeight-48.0),
		}
	}
	return pt
}

// engageHarvesterInterdict drives raid_harvesters / harvester_hunter ships between the target
// harvester and its home flagship/base while firing continuously and suppressing backward KITE.
func engageHarvesterInterdict(u, target *Unit, enemyHome Vec2, enemyBaseR, dist, effSpeed float64, world *WorldState) {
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

	interdictPt := computeHarvesterInterdictPoint(u, target, enemyHome, enemyBaseR, dist, effSpeed, optRange, world)
	interdictCourse := steerAroundObstaclesToDest(u, interdictPt, 0, world)

	if dist <= fireRange*1.30 && !math.IsInf(interceptDist, 1) {
		u.Angle = rotateTowards(u.Angle, aimAngle, u.TurnRate)
	} else {
		u.Angle = rotateTowards(u.Angle, interdictCourse, u.TurnRate)
	}

	// Match harvester velocity along the return lane once holding the blocking slot so it cannot slip past
	moveTowardsFormationSlot(u, interdictPt, target.Vel, effSpeed, false, world)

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

func engageTargetWithLOS(u *Unit, target *Unit, dist float64, effSpeed float64, world *WorldState) {
	engageTargetWithLOSTuning(u, target, dist, effSpeed, world, models.DefaultSPATuningConfig().AIManeuver)
}

func engageTargetWithLOSTuning(u *Unit, target *Unit, dist float64, effSpeed float64, world *WorldState, aiM models.AIManeuverTuning) {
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

	var closeCourse float64
	hasCloseCourse := false
	getCloseCourse := func() float64 {
		if !hasCloseCourse {
			closeCourse = steerAroundObstaclesToDest(u, target.Pos, 0, world)
			hasCloseCourse = true
		}
		return closeCourse
	}

	if dist <= fireRange*1.25 && !math.IsInf(interceptDist, 1) {
		u.Angle = rotateTowards(u.Angle, aimAngle, u.TurnRate)
	} else {
		u.Angle = rotateTowards(u.Angle, getCloseCourse(), u.TurnRate)
	}

	kiteFrac := aiM.KiteFracDefault
	if kiteFrac <= 0 {
		kiteFrac = 0.48
	}
	if u.Brain.Hydrated {
		optRange = math.Min(fireRange, optRange*u.Brain.EffectiveRangeMult())
		if u.Brain.KiteFracOverride > 0 {
			kiteFrac = clampFloat(u.Brain.KiteFracOverride, 0.05, 0.95)
		} else {
			switch u.Brain.TacticalManeuver {
			case "kite_standoff":
				kiteFrac = aiM.KiteFracStandoff
			case "brawl_dive":
				kiteFrac = aiM.KiteFracBrawl
			case "disengage_regroup":
				kiteFrac = aiM.KiteFracDisengage
			case "screen_intercept":
				kiteFrac = aiM.KiteFracScreen
			default:
				if u.Brain.TacticalDegraded {
					kiteFrac = aiM.KiteFracDefault + (u.Brain.EffectiveRangeMult()-1.0)*0.85
				}
			}
			// Smoothly modulate standoff kiting by blended EffectiveCaution and EffectiveAggression
			kiteFrac = clampFloat(
				kiteFrac+(u.Brain.EffectiveCaution-0.45)*aiM.CautionKiteScale-(u.Brain.EffectiveAggression-0.50)*aiM.AggressionKiteScale,
				0.15,
				0.82,
			)
		}
	} else if u.Doctrine == "standoff_sniper" {
		kiteFrac = 0.72
	}
	if dist > optRange {
		closeDir := getCloseCourse()
		if u.Brain.Hydrated && u.Brain.FlankAngleDeg > 0 && dist > optRange*1.05 {
			flankRad := clampFloat(u.Brain.FlankAngleDeg, 0, 75.0) * math.Pi / 180.0
			switch u.Brain.TacticalManeuver {
			case "flank_left":
				closeDir = steerAroundSolidObstacles(u, toTarget-flankRad, world)
			case "flank_right":
				closeDir = steerAroundSolidObstacles(u, toTarget+flankRad, world)
			case "pincer_flank":
				sign := 1.0
				if u.SlotOffset%2 == 1 {
					sign = -1.0
				}
				closeDir = steerAroundSolidObstacles(u, toTarget+sign*flankRad*0.75, world)
			}
		}
		applyDecoupledThrust(u, closeDir, effSpeed)
	} else if dist < optRange*kiteFrac && !target.IsBase {
		u.AIState = "KITE"
		retreatCourse := steerAroundSolidObstacles(u, toTarget+math.Pi, world)
		applyDecoupledThrust(u, retreatCourse, effSpeed*0.85)
	} else {
		u.AIState = "FIRE"
		if u.FlankSide == 0 {
			if (u.SeqID+uint32(u.SlotOffset))%2 == 0 {
				u.FlankSide = 1
			} else {
				u.FlankSide = -1
			}
		}
		strafeDir := float64(u.FlankSide)
		if u.Brain.Hydrated {
			switch u.Brain.TacticalManeuver {
			case "flank_left":
				strafeDir = -1.0
			case "flank_right":
				strafeDir = 1.0
			}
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

// engageScreenIntercept drives firing ships with TacticalManeuver="screen_intercept" onto
// an intercept picket line between their defended anchor (VIP/Flagship/Base) and an incoming threat,
// maintaining continuous weapon fire without kiting behind the defended anchor.
func engageScreenIntercept(u, anchor, target *Unit, dist, effSpeed float64, world *WorldState) {
	fireRange := unitEffectiveFireRange(u)
	if target.IsStealthed {
		fireRange = math.Min(fireRange, stealthDetectionRange(u, target))
	}
	riftFireCap := fireRange
	if _, _, inRift := findCoveringRiftField(target.Pos, world); inRift {
		closeRange := riftCloseEngagementRange(u, target)
		riftFireCap = math.Min(fireRange, closeRange+28.0)
	}

	dx := target.Pos.X - anchor.Pos.X
	dy := target.Pos.Y - anchor.Pos.Y
	anchorToTarget := math.Hypot(dx, dy)
	ux, uy := 1.0, 0.0
	if anchorToTarget > 1e-3 {
		ux, uy = dx/anchorToTarget, dy/anchorToTarget
	}

	minOff := UnitHitboxRadius(anchor) + UnitHitboxRadius(u) + 72.0
	screenOff := clampFloat(anchorToTarget*0.48, minOff, math.Max(minOff, 320.0))
	if anchorToTarget > 0 && screenOff > anchorToTarget-UnitHitboxRadius(target)-UnitHitboxRadius(u)-36.0 {
		screenOff = math.Max(minOff*0.75, anchorToTarget*0.45)
	}

	// Fan multiple screeners laterally along the picket line by SlotOffset so they form a wall
	latStep := 54.0
	if u.Brain.Hydrated && u.Brain.FormationSpacingPx > 0 {
		latStep = clampFloat(u.Brain.FormationSpacingPx*0.75, 42.0, 96.0)
	}
	lat := 0.0
	if u.SlotOffset > 0 {
		sign := 1.0
		if u.SlotOffset%2 == 0 {
			sign = -1.0
		}
		rank := float64((u.SlotOffset + 1) / 2)
		lat = sign * rank * latStep
	}
	screenPt := Vec2{
		X: clampFloat(anchor.Pos.X+ux*screenOff-uy*lat, 48.0, world.ArenaWidth-48.0),
		Y: clampFloat(anchor.Pos.Y+uy*screenOff+ux*lat, 48.0, world.ArenaHeight-48.0),
	}

	hasLOS := world.HasLineOfSight(u.Pos, target.Pos)
	aimAngle, leadPos, interceptDist := computeInterceptAim(u, target)
	hasLeadLOS := hasLOS
	if hasLOS && !math.IsInf(interceptDist, 1) {
		hasLeadLOS = world.HasLineOfSight(u.Pos, leadPos)
	}

	if dist <= fireRange*1.35 && !math.IsInf(interceptDist, 1) {
		u.Angle = rotateTowards(u.Angle, aimAngle, u.TurnRate)
	} else {
		course := steerAroundObstaclesToDest(u, screenPt, 0, world)
		u.Angle = rotateTowards(u.Angle, course, u.TurnRate)
	}

	moveTowardsFormationSlot(u, screenPt, anchor.Vel, effSpeed, false, world)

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

// stepBulwarkScreenAI drives non-firing shield walls (e.g. aegis_wall): computes a screen
// intercept point spacing_px ahead of the active friendly squad centroid (or PrimaryAnchor)
// along the normalized vector toward the closest hostile threat and holds position facing it.
func stepBulwarkScreenAI(
	u *Unit,
	bases [MaxSeats]*Unit,
	homeSpawn Vec2,
	unitsBySeat *[MaxSeats][]*Unit,
	seats *[MaxSeats]Seat,
	effSpeed float64,
	world *WorldState,
) {
	anchorPos := homeSpawn
	anchorRadius := 0.0
	hasSquadAnchor := false

	if u.SquadID > 0 && u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
		var sumX, sumY float64
		count := 0
		for _, ally := range unitsBySeat[u.SeatIndex] {
			if ally == nil || ally.IsDestroyed || ally.IsBase || ally.ID == u.ID || ally.SquadID != u.SquadID || !ally.CanFire {
				continue
			}
			sumX += ally.Pos.X
			sumY += ally.Pos.Y
			count++
		}
		if count == 0 {
			for _, ally := range unitsBySeat[u.SeatIndex] {
				if ally == nil || ally.IsDestroyed || ally.IsBase || ally.ID == u.ID || ally.SquadID != u.SquadID {
					continue
				}
				sumX += ally.Pos.X
				sumY += ally.Pos.Y
				count++
			}
		}
		if count > 0 {
			anchorPos = Vec2{X: sumX / float64(count), Y: sumY / float64(count)}
			hasSquadAnchor = true
		}
	}

	if !hasSquadAnchor && u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
		if primaryAnchor := bases[u.SeatIndex]; primaryAnchor != nil && !primaryAnchor.IsDestroyed {
			anchorPos = primaryAnchor.Pos
			anchorRadius = UnitHitboxRadius(primaryAnchor)
		}
	}

	var closestThreat *Unit
	closestDistSq := math.MaxFloat64
	for seatIdx := int8(0); seatIdx < MaxSeats; seatIdx++ {
		if AreSeatsAllied(seats, u.SeatIndex, seatIdx) {
			continue
		}
		for _, other := range unitsBySeat[seatIdx] {
			if other == nil || other.IsDestroyed || !canAcquireStealthed(u, other) {
				continue
			}
			dx := other.Pos.X - anchorPos.X
			dy := other.Pos.Y - anchorPos.Y
			if dSq := dx*dx + dy*dy; dSq < closestDistSq {
				closestDistSq = dSq
				closestThreat = other
			}
		}
	}

	u.AIState = "SCREEN"
	if closestThreat == nil {
		holdAtPrimaryAnchor(u, bases[u.SeatIndex], homeSpawn, effSpeed, nil, world)
		u.AIState = "SCREEN"
		return
	}

	spacingPx := 62.0
	if u.Brain.Hydrated && u.Brain.FormationSpacingPx > 0 {
		spacingPx = u.Brain.FormationSpacingPx
	}
	screenOffset := anchorRadius + UnitHitboxRadius(u) + spacingPx

	dx := closestThreat.Pos.X - anchorPos.X
	dy := closestThreat.Pos.Y - anchorPos.Y
	dist := math.Hypot(dx, dy)
	screenPt := anchorPos
	if dist > 1e-3 {
		ux, uy := dx/dist, dy/dist
		// Fan multiple shield walls laterally along the screen plane by SlotOffset so they form a wall
		lat := 0.0
		if u.SlotOffset > 0 {
			sign := 1.0
			if u.SlotOffset%2 == 0 {
				sign = -1.0
			}
			rank := float64((u.SlotOffset + 1) / 2)
			lat = sign * rank * math.Max(UnitHitboxRadius(u)*2.2, spacingPx*0.9)
		}
		screenPt = Vec2{
			X: clampFloat(anchorPos.X+ux*screenOffset-uy*lat, 48.0, world.ArenaWidth-48.0),
			Y: clampFloat(anchorPos.Y+uy*screenOffset+ux*lat, 48.0, world.ArenaHeight-48.0),
		}
	}

	// Face the incoming threat to present forward shields
	threatAngle := math.Atan2(closestThreat.Pos.Y-u.Pos.Y, closestThreat.Pos.X-u.Pos.X)
	u.Angle = rotateTowards(u.Angle, threatAngle, u.TurnRate)
	moveTowardsPointDecoupled(u, screenPt, effSpeed, 14.0, false, world)
	clampUnitPos(u, world)
}

// computeAnchorGuardSlot assigns a deterministic, non-overlapping concentric ring guard slot
// around anchor (or fallbackPos). Unlike SweepPhase orbits, slots stay completely stationary
// while the anchor is stationary and do not spin when a player aims their mouse.
func computeAnchorGuardSlot(u *Unit, anchor *Unit, fallbackPos Vec2, orbitR float64, world *WorldState) Vec2 {
	center := fallbackPos
	anchorR := 0.0
	baseHeading := 0.0
	if world != nil {
		baseHeading = math.Atan2(world.ArenaHeight*0.5-center.Y, world.ArenaWidth*0.5-center.X)
	}
	if anchor != nil && !anchor.IsDestroyed {
		center = anchor.Pos
		anchorR = UnitHitboxRadius(anchor)
		if anchor.HasFormHeading {
			baseHeading = anchor.FormationHeading
		} else if world != nil {
			baseHeading = math.Atan2(world.ArenaHeight*0.5-center.Y, world.ArenaWidth*0.5-center.X)
		}
	}

	shipR := UnitHitboxRadius(u)
	minR := math.Max(orbitR, anchorR+shipR+68.0)
	minArcSep := math.Max(shipR*2.0+28.0, 74.0)
	cap0 := int(math.Floor((2.0 * math.Pi * minR) / minArcSep))
	if cap0 < 6 {
		cap0 = 6
	}

	idx := int(u.SeqID)
	if idx <= 0 {
		idx = u.SlotOffset
		if idx < 0 {
			idx = 0
		}
	}
	ring := (idx / cap0) % 2
	ringCap := cap0 + ring*4
	slotInRing := idx % ringCap
	ringR := minR + float64(ring)*(shipR*2.0+28.0)
	ringPhase := float64(ring) * (math.Pi / float64(ringCap))
	ang := baseHeading + ringPhase + float64(slotInRing)*(2.0*math.Pi/float64(ringCap))

	px := center.X + math.Cos(ang)*ringR
	py := center.Y + math.Sin(ang)*ringR
	if world != nil {
		edgePad := math.Max(48.0, shipR+12.0)
		if px < edgePad || px > world.ArenaWidth-edgePad || py < edgePad || py > world.ArenaHeight-edgePad {
			// Fold out-of-bounds slots cleanly onto the arena-inward hemisphere to avoid wall pileups.
			toCenter := math.Atan2(world.ArenaHeight*0.5-center.Y, world.ArenaWidth*0.5-center.X)
			frac := (float64(slotInRing) + 0.5) / float64(ringCap)
			inwardAng := toCenter + (frac-0.5)*math.Pi*1.15
			px = clampFloat(center.X+math.Cos(inwardAng)*ringR, edgePad, world.ArenaWidth-edgePad)
			py = clampFloat(center.Y+math.Sin(inwardAng)*ringR, edgePad, world.ArenaHeight-edgePad)
		}
	}
	return Vec2{X: px, Y: py}
}

// clampSlotClearOfAnchor pushes any formation slot that lands inside an anchor/Flagship/Base
// hull clearance zone cleanly outward to radAnchor + radU + 32px so wingmen never thrust into their VIP.
func clampSlotClearOfAnchor(slot Vec2, u *Unit, anchor *Unit, world *WorldState) Vec2 {
	if u == nil || anchor == nil || anchor.IsDestroyed || anchor.ID == u.ID {
		return slot
	}
	minClear := UnitHitboxRadius(anchor) + UnitHitboxRadius(u) + 32.0
	dx := slot.X - anchor.Pos.X
	dy := slot.Y - anchor.Pos.Y
	d2 := dx*dx + dy*dy
	if d2 >= minClear*minClear {
		return slot
	}
	var ang float64
	if d2 > 1e-4 {
		ang = math.Atan2(dy, dx)
	} else {
		ux := u.Pos.X - anchor.Pos.X
		uy := u.Pos.Y - anchor.Pos.Y
		if ux*ux+uy*uy > 1e-4 {
			ang = math.Atan2(uy, ux)
		} else {
			ang = float64(u.SlotOffset+int(u.SeqID)) * 0.9
		}
	}
	// Fan colliding wingman slots cleanly around the anchor clearance ring by SlotOffset
	// so stacked formation ranks (e.g. wedge slots 1 & 3) never project onto the same pixel.
	if u.SlotOffset > 0 {
		side := 1.0
		if u.SlotOffset%2 == 0 {
			side = -1.0
		}
		rank := float64((u.SlotOffset - 1) / 2)
		angStep := (UnitHitboxRadius(u)*2.0 + 20.0) / math.Max(minClear, 1.0)
		ang += side * (0.5 + rank) * angStep
	}
	out := Vec2{
		X: anchor.Pos.X + math.Cos(ang)*minClear,
		Y: anchor.Pos.Y + math.Sin(ang)*minClear,
	}
	if world != nil {
		edgePad := math.Max(48.0, UnitHitboxRadius(u)+12.0)
		out.X = clampFloat(out.X, edgePad, world.ArenaWidth-edgePad)
		out.Y = clampFloat(out.Y, edgePad, world.ArenaHeight-edgePad)
	}
	return out
}

// routeSlotAroundAnchor returns an intermediate perimeter arc waypoint when the direct segment
// from u.Pos to slot would pass through anchor's hull, preventing escorts from dragging across
// a parked Flagship or Command Base while transiting to their guard slot.
func routeSlotAroundAnchor(u *Unit, slot Vec2, anchor *Unit, world *WorldState) Vec2 {
	if u == nil || anchor == nil || anchor.IsDestroyed || anchor.ID == u.ID {
		return slot
	}
	clearR := UnitHitboxRadius(anchor) + UnitHitboxRadius(u) + 8.0
	if math.Hypot(slot.X-u.Pos.X, slot.Y-u.Pos.Y) <= clearR*0.65 {
		return slot
	}
	segA := envphysics.Vec2{X: u.Pos.X, Y: u.Pos.Y}
	segB := envphysics.Vec2{X: slot.X, Y: slot.Y}
	center := envphysics.Vec2{X: anchor.Pos.X, Y: anchor.Pos.Y}
	if _, hit := envphysics.SegmentCircleHitT(segA, segB, center, clearR); !hit {
		return slot
	}
	angU := math.Atan2(u.Pos.Y-anchor.Pos.Y, u.Pos.X-anchor.Pos.X)
	angS := math.Atan2(slot.Y-anchor.Pos.Y, slot.X-anchor.Pos.X)
	diff := normalizeAngle(angS - angU)
	sign := 1.0
	if diff < 0 {
		sign = -1.0
	}
	if math.Abs(diff) > math.Pi*0.65 {
		// Commit to current tangential direction around anchor so moving slots never flip across ±180°.
		tangVel := -math.Sin(angU)*u.Vel.X + math.Cos(angU)*u.Vel.Y
		if tangVel > 0.25 {
			sign = 1.0
		} else if tangVel < -0.25 {
			sign = -1.0
		} else if math.Abs(diff) > math.Pi*0.92 && u.SeqID%2 == 1 {
			sign = -1.0
		}
	}
	step := sign * math.Min(math.Abs(diff), math.Pi*0.35)
	arcR := math.Max(clearR+28.0, math.Hypot(slot.X-anchor.Pos.X, slot.Y-anchor.Pos.Y))
	wp := Vec2{
		X: anchor.Pos.X + math.Cos(angU+step)*arcR,
		Y: anchor.Pos.Y + math.Sin(angU+step)*arcR,
	}
	if world != nil {
		edgePad := math.Max(48.0, UnitHitboxRadius(u)+12.0)
		wp.X = clampFloat(wp.X, edgePad, world.ArenaWidth-edgePad)
		wp.Y = clampFloat(wp.Y, edgePad, world.ArenaHeight-edgePad)
	}
	return wp
}

// holdAtPrimaryAnchor stations a unit in a stable, non-overlapping guard slot around its
// faction's PrimaryAnchor (or homeSpawn) when its doctrine target is absent.
func holdAtPrimaryAnchor(u *Unit, anchor *Unit, homeSpawn Vec2, effSpeed float64, opp *Unit, world *WorldState) {
	u.AIState = "ESCORT"
	orbitR := 145.0
	anchorVel := Vec2{}
	if anchor != nil && !anchor.IsDestroyed {
		orbitR = math.Max(160.0, UnitHitboxRadius(anchor)+UnitHitboxRadius(u)+80.0)
		anchorVel = anchor.Vel
	}
	slot := computeAnchorGuardSlot(u, anchor, homeSpawn, orbitR, world)
	slot = routeSlotAroundAnchor(u, slot, anchor, world)
	aiming := aimNoseAndFire(u, opp, world)
	moveTowardsFormationSlot(u, slot, anchorVel, effSpeed*0.92, !aiming, world)
	clampUnitPos(u, world)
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
	spacing := minSep
	if leader.Brain.Hydrated && leader.Brain.FormationSpacingPx > spacing {
		spacing = leader.Brain.FormationSpacingPx
	}
	var localX, localY float64
	switch formation {
	case "line":
		localX = 0
		localY = side * rank * math.Max(56.0, spacing)
	case "flank":
		localX = math.Max(35.0, spacing*0.52)
		localY = side * rank * math.Max(78.0, spacing*1.12)
	case "guard", "guard_ring":
		angle := float64(slotIdx) * (2.0 * math.Pi / 5.0)
		guardR := math.Max(68.0, spacing*1.12)
		localX = math.Cos(angle) * guardR
		localY = math.Sin(angle) * guardR
	case "column":
		// Single-file line ahead for threading narrow asteroid gaps
		step := math.Max(56.0, spacing*1.02)
		localX = -float64(slotIdx) * step
		localY = 0
	case "diamond":
		// 4-point perimeter: flanks (1,2), forward point (3), rear guard (4)
		r := math.Max(64.0, spacing*1.12)
		switch slotIdx {
		case 1:
			localX, localY = 0, r
		case 2:
			localX, localY = 0, -r
		case 3:
			localX, localY = r, 0
		case 4:
			localX, localY = -r, 0
		default:
			localX, localY = -rank*r*0.85, side*r
		}
	case "echelon_left":
		// Oblique diagonal stair-step trailing to port (-Y)
		step := math.Max(48.0, spacing*0.80)
		localX = -float64(slotIdx) * step
		localY = -float64(slotIdx) * step
	case "echelon_right", "echelon":
		// Oblique diagonal stair-step trailing to starboard (+Y)
		step := math.Max(48.0, spacing*0.80)
		localX = -float64(slotIdx) * step
		localY = float64(slotIdx) * step
	case "phalanx":
		// Staggered double-rank shield wall: leader center-front, 1-2 front wings, 3-4 sheltered rear support
		s := math.Max(58.0, spacing*1.05)
		if slotIdx <= 2 {
			localX = s * 0.14
			localY = side * s
		} else {
			localX = -s * 0.96
			localY = side * s * 0.56
		}
	case "crescent":
		// Concave forward arc converging all weapons toward the frontal bearing
		arcAngles := [4]float64{0.52, -0.52, 1.04, -1.04}
		arcR := math.Max(120.0, spacing*2.15) * (1.0 + float64((slotIdx-1)/4)*0.55)
		ang := arcAngles[(slotIdx-1)%4]
		localX = (1.0 - math.Cos(ang)) * arcR * 1.15
		localY = math.Sin(ang) * arcR
	case "skirmish_spread":
		// Wide staggered anti-AoE grid/arc maximizing inter-ship dispersion against splash/cryo
		spreadR := math.Max(90.0, spacing)
		row := float64((slotIdx - 1) / 2)
		staggerX := -row * spreadR * 0.85
		if slotIdx%2 == 0 {
			staggerX -= spreadR * 0.35
		}
		localX = staggerX
		localY = side * (rank * spreadR * 1.15)
	case "none":
		// Loose degraded Ensign scatter
		step := math.Max(64.0, spacing*1.15)
		localX = -rank * step * 0.70
		localY = side * rank * step
	default: // wedge
		step := math.Max(48.0, spacing*0.78)
		localX = -rank * step
		localY = side * rank * step
	}

	// Apply highest-ranking living officer's FormationPlacementPref so officer positioning
	// emerges naturally from formation geometry (with zero visual rank tells).
	// Preserve 360-degree radial symmetry on guard/guard_ring/diamond when centered/anchored.
	isSymmetricPerimeter := formation == "guard" || formation == "guard_ring" || formation == "diamond"
	if leader.Brain.Hydrated {
		switch leader.Brain.LeaderPlacementPref {
		case "rear":
			localX += spacing * 1.25
		case "center", "anchor":
			if !isSymmetricPerimeter {
				localX += spacing * 0.45
			}
		case "flank_left":
			localY += spacing * 0.75
		case "flank_right":
			localY -= spacing * 0.75
		}
	}

	heading := leader.Angle
	if leader.HasFormHeading {
		heading = leader.FormationHeading
	}
	c, s := math.Cos(heading), math.Sin(heading)
	return Vec2{
		X: leader.Pos.X + localX*c - localY*s,
		Y: leader.Pos.Y + localX*s + localY*c,
	}
}
