package spacePiratesArena

import (
	"math"

	"space-pirates-arena-server/internal/game/envphysics"
)

const (
	flankHoldTicks   = 36
	rcsVelocityBlend = 0.28
)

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
	course := steerAroundObstaclesToDest(u, dst, 0, world)
	if faceCourse {
		u.Angle = rotateTowards(u.Angle, course, u.TurnRate)
	}
	applyDecoupledThrust(u, course, speed)
}

// moveTowardsFormationSlot matches the leader's velocity when holding slot and leads moving slots
// so fast wingmen cruise smoothly beside slow leaders without surge-brake stuttering.
func moveTowardsFormationSlot(u *Unit, slot Vec2, leaderVel Vec2, maxSpeed float64, faceCourse bool, world *WorldState) {
	if u.ExtendedStats.IsStationaryAfterDeployment || maxSpeed <= 0 {
		u.Vel.X = 0
		u.Vel.Y = 0
		return
	}
	dx := slot.X - u.Pos.X
	dy := slot.Y - u.Pos.Y
	dist := math.Hypot(dx, dy)

	if dist <= 28.0 {
		// Inside formation pocket: smoothly match leader velocity plus gentle slot centering
		pullVx := dx * 0.12
		pullVy := dy * 0.12
		desVx := leaderVel.X + pullVx + u.EnvAccel.X
		desVy := leaderVel.Y + pullVy + u.EnvAccel.Y
		spd := math.Hypot(desVx, desVy)
		if spd > maxSpeed {
			desVx = (desVx / spd) * maxSpeed
			desVy = (desVy / spd) * maxSpeed
		}
		u.Vel.X += (desVx - u.Vel.X) * rcsVelocityBlend
		u.Vel.Y += (desVy - u.Vel.Y) * rcsVelocityBlend
		if faceCourse {
			if math.Hypot(leaderVel.X, leaderVel.Y) > 0.35 {
				u.Angle = rotateTowards(u.Angle, math.Atan2(leaderVel.Y, leaderVel.X), u.TurnRate)
			} else if dist > 4.0 {
				u.Angle = rotateTowards(u.Angle, math.Atan2(dy, dx), u.TurnRate)
			}
		}
		return
	}

	// Lead moving formation slot proportionally to intercept time (clamped to avoid overshooting turns)
	leadTicks := clampFloat(dist/math.Max(maxSpeed, 0.5), 0, 12.0)
	leadDst := Vec2{
		X: clampFloat(slot.X+leaderVel.X*leadTicks, 40.0, world.ArenaWidth-40.0),
		Y: clampFloat(slot.Y+leaderVel.Y*leadTicks, 40.0, world.ArenaHeight-40.0),
	}
	course := steerAroundObstaclesToDest(u, leadDst, 0, world)
	if faceCourse {
		u.Angle = rotateTowards(u.Angle, course, u.TurnRate)
	}
	// Smooth approach slowdown when close to slot while preserving leader cruise speed
	leaderSpd := math.Hypot(leaderVel.X, leaderVel.Y)
	desiredSpd := maxSpeed
	if dist < 95.0 {
		t := clampFloat((dist-28.0)/67.0, 0, 1)
		desiredSpd = math.Min(maxSpeed, leaderSpd+(maxSpeed-leaderSpd)*t+0.45)
	}
	applyDecoupledThrust(u, course, desiredSpd)
}

func moveShip(u *Unit, effSpeed float64, world *WorldState) {
	targetVx := math.Cos(u.Angle)*effSpeed + u.EnvAccel.X
	targetVy := math.Sin(u.Angle)*effSpeed + u.EnvAccel.Y
	u.Vel.X += (targetVx - u.Vel.X) * rcsVelocityBlend
	u.Vel.Y += (targetVy - u.Vel.Y) * rcsVelocityBlend
	clampUnitPos(u, world)
}

func clampUnitPos(u *Unit, world *WorldState) {
	if u == nil || world == nil || world.ArenaWidth <= 0 || world.ArenaHeight <= 0 {
		return
	}
	u.Pos.X += u.Vel.X
	u.Pos.Y += u.Vel.Y
	clampUnitToArenaBounds(u, world)
}

// clampUnitToArenaBounds enforces outer arena walls AND the center-bottom cockpit HUD cutout border,
// sliding mobile units smoothly around the cutout's top corners and cancelling inward normal velocity.
func clampUnitToArenaBounds(u *Unit, world *WorldState) {
	if u == nil || world == nil || world.ArenaWidth <= 0 || world.ArenaHeight <= 0 {
		return
	}
	edgePad := math.Max(28.0, UnitHitboxRadius(u)+4.0)
	if u.Pos.X < edgePad {
		u.Pos.X = edgePad
		if u.Vel.X < 0 {
			u.Vel.X = 0
		}
	} else if u.Pos.X > world.ArenaWidth-edgePad {
		u.Pos.X = world.ArenaWidth - edgePad
		if u.Vel.X > 0 {
			u.Vel.X = 0
		}
	}
	if u.Pos.Y < edgePad {
		u.Pos.Y = edgePad
		if u.Vel.Y < 0 {
			u.Vel.Y = 0
		}
	} else if u.Pos.Y > world.ArenaHeight-edgePad {
		u.Pos.Y = world.ArenaHeight - edgePad
		if u.Vel.Y > 0 {
			u.Vel.Y = 0
		}
	}

	// Skip cutout ejection for stationary bases (only mobile units & mobile flagships bounce off the HUD border).
	if (u.ExtendedStats.IsStationaryAfterDeployment && !isMobileFlagship(u)) || (u.IsBase && u.Speed <= 0) {
		return
	}
	rect, ok := world.HudCutoutRect()
	if !ok {
		return
	}
	cx := clampFloat(u.Pos.X, rect.MinX, rect.MaxX)
	cy := clampFloat(u.Pos.Y, rect.MinY, rect.MaxY)
	dx := u.Pos.X - cx
	dy := u.Pos.Y - cy
	d2 := dx*dx + dy*dy
	if d2 >= edgePad*edgePad {
		return
	}
	if d2 > 1e-6 {
		d := math.Sqrt(d2)
		nx := dx / d
		ny := dy / d
		pen := edgePad - d
		u.Pos.X += nx * pen
		u.Pos.Y += ny * pen
		vn := u.Vel.X*nx + u.Vel.Y*ny
		if vn < 0 {
			u.Vel.X -= vn * nx
			u.Vel.Y -= vn * ny
		}
	} else {
		distTop := u.Pos.Y - rect.MinY
		distLeft := u.Pos.X - rect.MinX
		distRight := rect.MaxX - u.Pos.X
		if distTop <= distLeft && distTop <= distRight {
			u.Pos.Y = rect.MinY - edgePad
			if u.Vel.Y > 0 {
				u.Vel.Y = 0
			}
		} else if distLeft <= distRight {
			u.Pos.X = rect.MinX - edgePad
			if u.Vel.X > 0 {
				u.Vel.X = 0
			}
		} else {
			u.Pos.X = rect.MaxX + edgePad
			if u.Vel.X < 0 {
				u.Vel.X = 0
			}
		}
	}
	u.Pos.X = clampFloat(u.Pos.X, edgePad, world.ArenaWidth-edgePad)
	u.Pos.Y = clampFloat(u.Pos.Y, edgePad, world.ArenaHeight-edgePad)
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

func findOpportunisticInRangeTarget(u *Unit, unitsBySeat *[MaxSeats][]*Unit, seats *[MaxSeats]Seat, world *WorldState) *Unit {
	if !u.CanFire {
		return nil
	}
	baseRange := unitEffectiveFireRange(u)
	var best *Unit
	bestScore := -1e18
	for seatIdx := int8(0); seatIdx < MaxSeats; seatIdx++ {
		if AreSeatsAllied(seats, u.SeatIndex, seatIdx) {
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

// isPointClearOfSolidObstacles checks whether a circle (pt, clearanceR) stays free of solid blocking components.
func isPointClearOfSolidObstacles(pt Vec2, clearanceR float64, world *WorldState) bool {
	if world == nil || world.Env == nil || len(world.Env.Objects) == 0 {
		return true
	}
	for _, obj := range world.Env.Objects {
		if obj == nil || obj.ObjectType == "gas_giant" || obj.ObjectType == "nebula_field" {
			continue
		}
		broadR := obj.BoundingRadius + clearanceR + 8.0
		odx := pt.X - obj.Center.X
		ody := pt.Y - obj.Center.Y
		if odx*odx+ody*ody > broadR*broadR {
			continue
		}
		for _, c := range obj.Components {
			if c == nil || (!envphysics.IsSolidBlockingComponent(c.Kind) && c.Kind != "rift_core") {
				continue
			}
			minD := c.Radius + clearanceR
			dx := pt.X - c.Pos.X
			dy := pt.Y - c.Pos.Y
			if dx*dx+dy*dy < minD*minD {
				return false
			}
		}
	}
	return true
}

// steerAroundObstaclesToDest steers around solid rocks, multi-rock clusters, and environmental hazards
// toward dest, clamping lookahead to the destination distance and optionally ignoring target component ID.
func steerAroundObstaclesToDest(u *Unit, dest Vec2, ignoreCompID uint32, world *WorldState) float64 {
	dx := dest.X - u.Pos.X
	dy := dest.Y - u.Pos.Y
	dist := math.Hypot(dx, dy)
	desiredAngle := math.Atan2(dy, dx)
	return steerAroundObstaclesCore(u, desiredAngle, dist, ignoreCompID, world)
}

func steerAroundSolidObstacles(u *Unit, desiredAngle float64, world *WorldState) float64 {
	return steerAroundObstaclesCore(u, desiredAngle, 0, 0, world)
}

func steerAroundObstaclesCore(u *Unit, desiredAngle float64, destDist float64, ignoreCompID uint32, world *WorldState) float64 {
	if world == nil {
		if u.AvoidHoldTicks > 0 {
			u.AvoidHoldTicks--
			if u.AvoidHoldTicks == 0 {
				u.AvoidSide = 0
			}
		}
		return desiredAngle
	}

	shipR := UnitHitboxRadius(u)
	spd := math.Max(u.Speed, math.Hypot(u.Vel.X, u.Vel.Y))
	lookahead := clampFloat(115.0+shipR*1.6+spd*32.0, 120.0, 340.0)
	if destDist > 0 && destDist < lookahead {
		lookahead = math.Max(shipR+32.0, destDist)
	}

	hitT, hitCenter, blocked := rayObstacleClearance(u, desiredAngle, lookahead, shipR, ignoreCompID, world)
	if !blocked {
		if u.AvoidHoldTicks > 0 {
			u.AvoidHoldTicks--
			if u.AvoidHoldTicks == 0 {
				u.AvoidSide = 0
			}
		}
		return desiredAngle
	}

	dirX := math.Cos(desiredAngle)
	dirY := math.Sin(desiredAngle)
	prefSide := 1.0
	if u.AvoidHoldTicks > 0 && u.AvoidSide != 0 {
		prefSide = float64(u.AvoidSide)
	} else {
		relX := hitCenter.X - u.Pos.X
		relY := hitCenter.Y - u.Pos.Y
		cross := dirX*relY - dirY*relX
		if cross >= 0 {
			prefSide = -1.0
		} else {
			prefSide = 1.0
		}
		// If preferred side immediately points into an arena wall, flip to the open inward side
		testProbe := math.Min(lookahead*0.65, 130.0)
		wallMargin := math.Max(42.0, shipR+16.0)
		angPref := desiredAngle + prefSide*0.85
		px := u.Pos.X + math.Cos(angPref)*testProbe
		py := u.Pos.Y + math.Sin(angPref)*testProbe
		if !world.IsPointInPlayableBounds(px, py, wallMargin) {
			angAlt := desiredAngle - prefSide*0.85
			ax := u.Pos.X + math.Cos(angAlt)*testProbe
			ay := u.Pos.Y + math.Sin(angAlt)*testProbe
			if world.IsPointInPlayableBounds(ax, ay, wallMargin) {
				prefSide = -prefSide
			}
		}
	}

	// Symmetric multi-ray clearance fan: picks the smallest deviation that clears the full cluster/hazard
	// while respecting arena borders and committing to one side to eliminate head-on oscillation.
	offsets := [7]float64{0.28, 0.56, 0.88, 1.22, 1.57, 1.95, 2.35}
	candLook := lookahead * 0.92
	wallProbe := math.Min(candLook*0.70, 145.0)
	wallMargin := math.Max(38.0, shipR+12.0)

	bestAngle := desiredAngle
	bestSide := prefSide
	bestScore := -1e9
	foundClear := false

	for _, off := range offsets {
		for pass := 0; pass < 2; pass++ {
			side := prefSide
			if pass == 1 {
				side = -prefSide
			}
			candAngle := normalizeAngle(desiredAngle + side*off)
			px := u.Pos.X + math.Cos(candAngle)*wallProbe
			py := u.Pos.Y + math.Sin(candAngle)*wallProbe
			inBounds := world.IsPointInPlayableBounds(px, py, wallMargin)

			cHitT, _, cBlocked := rayObstacleClearance(u, candAngle, candLook, shipR, ignoreCompID, world)
			if !cBlocked && inBounds {
				u.AvoidSide = int8(side)
				u.AvoidHoldTicks = 28
				return candAngle
			}

			// Fallback score if every ray is partially obstructed (tight cluster / corner pocket)
			score := cHitT * 200.0
			if !cBlocked {
				score += 240.0
			}
			if inBounds {
				score += 120.0
			}
			if side == prefSide {
				score += 28.0
			}
			score -= off * 22.0
			if score > bestScore {
				bestScore = score
				bestAngle = candAngle
				bestSide = side
				foundClear = !cBlocked
			}
		}
	}

	_ = hitT
	_ = foundClear
	u.AvoidSide = int8(bestSide)
	u.AvoidHoldTicks = 24
	return bestAngle
}

// rayObstacleClearance tests a lookahead ray against solid obstacles AND lethal/damaging hazards
// (gas_core, gas_deep, comet_core, rift_core). When the ship is already grazing inside a component's
// soft clearance margin, outward/tangential rays away from that component remain unblocked.
func rayObstacleClearance(
	u *Unit,
	angle float64,
	lookahead float64,
	shipR float64,
	ignoreCompID uint32,
	world *WorldState,
) (bestT float64, hitCenter Vec2, blocked bool) {
	dirX := math.Cos(angle)
	dirY := math.Sin(angle)
	segA := envphysics.Vec2{X: u.Pos.X, Y: u.Pos.Y}
	segB := envphysics.Vec2{X: u.Pos.X + dirX*lookahead, Y: u.Pos.Y + dirY*lookahead}
	bestT = 2.0

	// Treat the center-bottom cockpit HUD cutout as a solid arena border wall.
	if rect, ok := world.HudCutoutRect(); ok {
		hudPad := shipR + 18.0
		cx := clampFloat(u.Pos.X, rect.MinX, rect.MaxX)
		cy := clampFloat(u.Pos.Y, rect.MinY, rect.MaxY)
		toX := u.Pos.X - cx
		toY := u.Pos.Y - cy
		distSq := toX*toX + toY*toY
		movingOutward := false
		if distSq < hudPad*hudPad && distSq > 1e-4 {
			d := math.Sqrt(distSq)
			if (dirX*toX+dirY*toY)/d >= 0.15 {
				movingOutward = true
			}
		}
		if !movingOutward {
			if t, _, hit := world.SegmentHitsHudCutout(u.Pos, Vec2{X: segB.X, Y: segB.Y}, hudPad); hit && t < bestT {
				bestT = t
				hitCenter = Vec2{X: (rect.MinX + rect.MaxX) * 0.5, Y: (rect.MinY + rect.MaxY) * 0.5}
				blocked = true
			}
		}
	}

	if world.Env == nil {
		return bestT, hitCenter, blocked
	}

	for _, obj := range world.Env.Objects {
		if obj == nil || obj.ObjectType == "nebula_field" {
			continue
		}
		broadPad := shipR + 28.0
		if obj.ObjectType == "gas_giant" || obj.ObjectType == "comet" || obj.ObjectType == "singularity_rift" {
			broadPad = shipR + 115.0
		}
		if _, ok := envphysics.SegmentCircleHitT(segA, segB, obj.Center, obj.BoundingRadius+broadPad); !ok {
			continue
		}

		for _, c := range obj.Components {
			if c == nil || (ignoreCompID != 0 && c.ID == ignoreCompID) {
				continue
			}

			var clearR float64
			switch {
			case c.Kind == "gas_core":
				clearR = c.Radius + shipR + 92.0
			case c.Kind == "comet_core":
				clearR = c.Radius + shipR + 95.0
			case c.Kind == "gas_deep":
				if isUnitImmuneGasDeep(u) {
					continue
				}
				clearR = c.Radius + shipR + 30.0
			case c.Kind == "rift_core":
				if isUnitImmuneRiftCore(u) {
					continue
				}
				clearR = c.Radius + shipR + 55.0
			case obj.ObjectType != "gas_giant" && envphysics.IsSolidBlockingComponent(c.Kind):
				clearR = c.Radius + shipR + 18.0
			default:
				continue
			}

			// Grazing-margin check: if ship is already inside clearR, allow outward/escape rays
			toCX := c.Pos.X - u.Pos.X
			toCY := c.Pos.Y - u.Pos.Y
			distSq := toCX*toCX + toCY*toCY
			if distSq < clearR*clearR {
				if distSq > 1e-4 {
					dist := math.Sqrt(distSq)
					dot := (dirX*toCX + dirY*toCY) / dist
					if dot <= -0.15 {
						continue // moving away from the obstacle/hazard center
					}
				}
			}

			if t, ok := envphysics.SegmentCircleHitT(segA, segB, c.Pos, clearR); ok && t < bestT {
				bestT = t
				hitCenter = Vec2{X: c.Pos.X, Y: c.Pos.Y}
				blocked = true
			}
		}
	}

	return bestT, hitCenter, blocked
}

func pickOpenFlankSide(u *Unit, toTarget float64, flankOffset float64, world *WorldState) float64 {
	if world == nil || world.Env == nil {
		return 1.0
	}

	isSideBlocked := func(side float64) bool {
		ang := toTarget + side*flankOffset
		px := u.Pos.X + math.Cos(ang)*90.0
		py := u.Pos.Y + math.Sin(ang)*90.0
		if !world.IsPointInPlayableBounds(px, py, 65.0) {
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
