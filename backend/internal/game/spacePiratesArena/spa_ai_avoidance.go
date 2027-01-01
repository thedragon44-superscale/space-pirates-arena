package spacePiratesArena

import (
	"math"

	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
)

const (
	rowTierSolo               uint8 = 1
	rowTierSquadMember        uint8 = 2
	rowTierSquadLeader        uint8 = 3
	rowTierReturningHarvester uint8 = 4
	rowTierMobileFlagship     uint8 = 5
	rowTierPlayerControlled   uint8 = 6
)

func isReturningHarvester(u *Unit) bool {
	return u != nil && !u.IsDestroyed && u.IsHarvester && u.AIState == "RETURN" && u.CargoHeld > 0
}

func isMobileFlagship(u *Unit) bool {
	return u != nil && !u.IsDestroyed && u.IsBase && u.Speed > 0
}

func isPlayerControlledUnit(u *Unit) bool {
	return u != nil && !u.IsDestroyed && u.ManualControl && u.Speed > 0
}

func isHumanPilotedUnit(u *Unit, seats *[MaxSeats]Seat) bool {
	if isPlayerControlledUnit(u) {
		return true
	}
	return isMobileFlagship(u) && seats != nil && u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats && seats[u.SeatIndex].Kind == SpacePiratesArena.SeatKindHuman
}

func isPriorityMobileUnit(u *Unit) bool {
	return isMobileFlagship(u) || isPlayerControlledUnit(u)
}

func isSameSquad(a, b *Unit) bool {
	return a != nil && b != nil && a.SeatIndex == b.SeatIndex && a.SquadID > 0 && a.SquadID == b.SquadID
}

// unitRightOfWayTier returns the same-faction/allied right-of-way priority tier:
//   6: Human-piloted units (u.ManualControl or human seat Mobile Flagship)
//   5: Mobile Flagships (AI)
//   4: Returning Harvesters carrying cargo
//   3: Squad Leaders & Battalion Command Ships
//   2: Squad Members
//   1: Unassigned / solo mobile friendly units
func unitRightOfWayTier(u *Unit) uint8 {
	return unitRightOfWayTierWithSeats(u, nil)
}

func unitRightOfWayTierWithSeats(u *Unit, seats *[MaxSeats]Seat) uint8 {
	if u == nil || u.IsDestroyed {
		return 0
	}
	if isHumanPilotedUnit(u, seats) {
		return rowTierPlayerControlled
	}
	if isMobileFlagship(u) {
		return rowTierMobileFlagship
	}
	if isReturningHarvester(u) {
		return rowTierReturningHarvester
	}
	if (u.IsSquadLeader && u.SquadID > 0) || (u.IsCommandShip && u.BattalionID > 0) {
		return rowTierSquadLeader
	}
	if u.SquadID > 0 {
		return rowTierSquadMember
	}
	return rowTierSolo
}

// pickWallAwarePerp returns a unit perpendicular vector to (dirX, dirY) pointing away from
// the corridor centerline (or deterministic SeqID side), flipping inward if pinned against an arena wall.
func pickWallAwarePerp(u *Unit, rad, dirX, dirY, sideOff float64, world *WorldState) (float64, float64) {
	side := 1.0
	if sideOff > 4.0 {
		side = 1.0
	} else if sideOff < -4.0 {
		side = -1.0
	} else if u.SeqID%2 == 1 {
		side = -1.0
	}
	perpX := -dirY * side
	perpY := dirX * side
	if world != nil {
		wallPad := math.Max(42.0, rad+16.0)
		px := u.Pos.X + perpX*90.0
		py := u.Pos.Y + perpY*90.0
		if px < wallPad || px > world.ArenaWidth-wallPad || py < wallPad || py > world.ArenaHeight-wallPad {
			ax2 := u.Pos.X - perpX*90.0
			ay2 := u.Pos.Y - perpY*90.0
			if ax2 >= wallPad && ax2 <= world.ArenaWidth-wallPad && ay2 >= wallPad && ay2 <= world.ArenaHeight-wallPad {
				perpX = -perpX
				perpY = -perpY
			}
		}
	}
	return perpX, perpY
}

// stationaryBypassDir computes a smooth, mouse-aim-independent bypass vector for a unit `u`
// approaching or grazing a stationary higher-tier unit `other`. Preserves `u`'s travel momentum
// tangentially around `other` instead of bouncing off `other.Angle`.
func stationaryBypassDir(u *Unit, radA, rx, ry, d, uDirX, uDirY, uSpd float64, world *WorldState) (float64, float64) {
	var nx, ny float64
	if d > 1e-3 {
		nx, ny = rx/d, ry/d
	} else {
		ang := float64(u.SeqID%16) * (math.Pi / 8.0)
		nx, ny = math.Cos(ang), math.Sin(ang)
	}
	if uSpd <= 0.20 {
		return nx, ny
	}
	dot := uDirX*nx + uDirY*ny
	tx := uDirX - dot*nx
	ty := uDirY - dot*ny
	tMag := math.Hypot(tx, ty)
	if tMag < 0.15 {
		sideOff := uDirX*ry - uDirY*rx
		tx, ty = pickWallAwarePerp(u, radA, uDirX, uDirY, sideOff, world)
	} else {
		tx /= tMag
		ty /= tMag
	}
	bx := tx*0.92 + nx*0.38
	by := ty*0.92 + ny*0.38
	if bMag := math.Hypot(bx, by); bMag > 1e-4 {
		return bx / bMag, by / bMag
	}
	return nx, ny
}

func applyCorridorYieldStep(u *Unit, radA, yx, yy, yieldSpd, blend, posStep float64, world *WorldState) bool {
	ymag := math.Hypot(yx, yy)
	if ymag <= 1e-4 {
		return false
	}
	scale := math.Min(1.0, ymag)
	vx := (yx / ymag) * yieldSpd * scale
	vy := (yy / ymag) * yieldSpd * scale
	u.Vel.X += (vx - u.Vel.X) * blend
	u.Vel.Y += (vy - u.Vel.Y) * blend
	if world != nil {
		edgePad := math.Max(28.0, radA+4.0)
		u.Pos.X = clampFloat(u.Pos.X+vx*posStep, edgePad, world.ArenaWidth-edgePad)
		u.Pos.Y = clampFloat(u.Pos.Y+vy*posStep, edgePad, world.ArenaHeight-edgePad)
	} else {
		u.Pos.X += vx * posStep
		u.Pos.Y += vy * posStep
	}
	return true
}

// applyLocalUnitAvoidance coordinates allied right-of-way, non-impeding squad formation flight,
// and local neighbor avoidance:
//  1. Player-controlled units (ManualControl) and Mobile Flagships hold absolute right-of-way:
//     never nudged by lower-tier allies, who actively part a wide forward corridor ahead of them.
//  2. Returning harvesters hold return-corridor right-of-way over AI squads and solo units.
//  3. Squad Leaders and Squad Members hold Flagship-style right-of-way over lower tiers so
//     stray allies never derail squad headings or shatter flight formations.
//  4. Same-squad members suppress wide peer repulsion while cruising in formation so tight
//     formations (column, line, wedge, echelon, phalanx, diamond) hold cleanly without jitter,
//     while yielding tangentially whenever converging or when a leader turns into a wingman.
func ensureFloat64Slice(s []float64, n int) []float64 {
	if cap(s) < n {
		return make([]float64, n)
	}
	return s[:n]
}

func ensureUint8Slice(s []uint8, n int) []uint8 {
	if cap(s) < n {
		return make([]uint8, n)
	}
	return s[:n]
}

func applyLocalUnitAvoidance(allUnits []*Unit, bases [MaxSeats]*Unit, spawns [MaxSeats]Vec2, seats *[MaxSeats]Seat, world *WorldState) {
	applyLocalUnitAvoidanceWithScratch(allUnits, bases, spawns, seats, world, nil)
}

func applyLocalUnitAvoidanceWithScratch(allUnits []*Unit, bases [MaxSeats]*Unit, spawns [MaxSeats]Vec2, seats *[MaxSeats]Seat, world *WorldState, scratch *aiTickScratch) {
	n := len(allUnits)
	if n < 2 {
		return
	}
	const (
		enemySoftBuffer      = 18.0
		peerSoftBuffer       = 28.0
		peerLaneReach        = 68.0
		squadCloseBuffer     = 6.0
		squadConvergeBuffer  = 14.0
		squadConvergeReach   = 42.0
		squadClosingThresh   = 0.18
		leaderClosingThresh  = 0.20
	)
	var radii, speeds, dirXs, dirYs, retDirXs, retDirYs, retDistHomes []float64
	var tiers []uint8
	if scratch != nil {
		scratch.avoidRadii = ensureFloat64Slice(scratch.avoidRadii, n)
		scratch.avoidSpeeds = ensureFloat64Slice(scratch.avoidSpeeds, n)
		scratch.avoidDirXs = ensureFloat64Slice(scratch.avoidDirXs, n)
		scratch.avoidDirYs = ensureFloat64Slice(scratch.avoidDirYs, n)
		scratch.avoidTiers = ensureUint8Slice(scratch.avoidTiers, n)
		scratch.avoidRetDirXs = ensureFloat64Slice(scratch.avoidRetDirXs, n)
		scratch.avoidRetDirYs = ensureFloat64Slice(scratch.avoidRetDirYs, n)
		scratch.avoidRetDistHomes = ensureFloat64Slice(scratch.avoidRetDistHomes, n)
		radii = scratch.avoidRadii
		speeds = scratch.avoidSpeeds
		dirXs = scratch.avoidDirXs
		dirYs = scratch.avoidDirYs
		tiers = scratch.avoidTiers
		retDirXs = scratch.avoidRetDirXs
		retDirYs = scratch.avoidRetDirYs
		retDistHomes = scratch.avoidRetDistHomes
	} else {
		radii = make([]float64, n)
		speeds = make([]float64, n)
		dirXs = make([]float64, n)
		dirYs = make([]float64, n)
		tiers = make([]uint8, n)
		retDirXs = make([]float64, n)
		retDirYs = make([]float64, n)
		retDistHomes = make([]float64, n)
	}

	for i, u := range allUnits {
		r := UnitHitboxRadius(u)
		radii[i] = r
		tier := unitRightOfWayTierWithSeats(u, seats)
		tiers[i] = tier
		spd := math.Hypot(u.Vel.X, u.Vel.Y)
		speeds[i] = spd
		if spd > 0.12 {
			dirXs[i] = u.Vel.X / spd
			dirYs[i] = u.Vel.Y / spd
		} else {
			dirXs[i] = math.Cos(u.Angle)
			dirYs[i] = math.Sin(u.Angle)
		}
		if tier == rowTierReturningHarvester && u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
			home := spawns[u.SeatIndex]
			if b := bases[u.SeatIndex]; b != nil && !b.IsDestroyed {
				home = b.Pos
			}
			hx := home.X - u.Pos.X
			hy := home.Y - u.Pos.Y
			hd := math.Hypot(hx, hy)
			if hd > 1e-3 {
				retDirXs[i] = hx / hd
				retDirYs[i] = hy / hd
			} else {
				retDirXs[i] = math.Cos(u.Angle)
				retDirYs[i] = math.Sin(u.Angle)
			}
			retDistHomes[i] = hd
		}
	}

	for i := 0; i < n; i++ {
		u := allUnits[i]
		// Human-piloted units (ManualControl or human Flagship) are never soft-nudged by AI avoidance.
		if isHumanPilotedUnit(u, seats) {
			continue
		}
		uPriority := isPriorityMobileUnit(u)
		if (u.ExtendedStats.IsStationaryAfterDeployment && !uPriority) || (u.IsBase && u.Speed <= 0) || u.Speed <= 0 {
			continue
		}
		radA := radii[i]
		uSpd := speeds[i]
		uDirX, uDirY := dirXs[i], dirYs[i]
		uTier := tiers[i]
		uRet := uTier == rowTierReturningHarvester

		var ax, ay float64
		var prioYieldX, prioYieldY, prioMaxSpd float64
		var harvYieldX, harvYieldY float64
		var leadYieldX, leadYieldY, leadMaxSpd float64
		var sqYieldX, sqYieldY, sqMaxSpd float64
		var statAvoidX, statAvoidY, statRadialX, statRadialY float64
		var statHits int
		var peerYieldX, peerYieldY float64

		for j := 0; j < n; j++ {
			if i == j {
				continue
			}
			other := allUnits[j]
			sameFaction := AreSeatsAllied(seats, u.SeatIndex, other.SeatIndex)
			otherStationaryBase := other.IsBase && other.Speed <= 0
			radSum := radA + radii[j]

			if sameFaction && !otherStationaryBase {
				otherTier := tiers[j]

				// Higher right-of-way tier is never nudged or deflected by lower-tier allies.
				if uTier > otherTier {
					continue
				}

				otherSpd := speeds[j]
				oDirX, oDirY := dirXs[j], dirYs[j]
				sameSquad := isSameSquad(u, other)

				// Strictly lower tier: part a Flagship-grade corridor ahead of higher-tier allies.
				if otherTier > uTier {
					if u.IsBase {
						continue
					}
					rx := u.Pos.X - other.Pos.X
					ry := u.Pos.Y - other.Pos.Y

					switch {
					case otherTier >= rowTierMobileFlagship:
						otherMoving := otherSpd > 0.15
						// Returning harvesters only yield laterally while a Flagship is moving
						// so they can cleanly approach a parked Flagship to offload cargo.
						if uRet && other.IsBase && !otherMoving {
							continue
						}
						if !otherMoving {
							// Stationary Player/Flagship: leave parked/non-closing allies completely undisturbed;
							// accumulate into unified stationary-obstacle avoidance so pinches between 2+ parked hulls eject cleanly.
							d := math.Hypot(rx, ry)
							closingRadial := 0.0
							if d > 1e-3 {
								closingRadial = ((other.Vel.X-u.Vel.X)*rx + (other.Vel.Y-u.Vel.Y)*ry) / d
							}
							passR := radSum + 32.0
							if sameSquad {
								passR = radSum + 18.0
							}
							if d >= passR || (d >= radSum+8.0 && closingRadial <= 0.15) {
								continue
							}
							bx, by := stationaryBypassDir(u, radA, rx, ry, d, uDirX, uDirY, uSpd, world)
							w := clampFloat(1.0-math.Max(0, d-radSum)/math.Max(1.0, passR-radSum), 0.35, 1.0)
							statAvoidX += bx * w
							statAvoidY += by * w
							if d > 1e-3 {
								statRadialX += (rx / d) * w
								statRadialY += (ry / d) * w
							}
							statHits++
							continue
						}
						fwd := rx*oDirX + ry*oDirY
						sideOff := oDirX*ry - oDirY*rx
						absSide := math.Abs(sideOff)
						var corridorLen, corridorW, backPad float64
						if sameSquad {
							d := math.Hypot(rx, ry)
							closingFwd := (other.Vel.X-u.Vel.X)*oDirX + (other.Vel.Y-u.Vel.Y)*oDirY
							closingRadial := 0.0
							if d > 1e-3 {
								closingRadial = ((other.Vel.X-u.Vel.X)*rx + (other.Vel.Y-u.Vel.Y)*ry) / d
							}
							// Wingman cruising in formation without closing on player/flagship holds its slot.
							if d >= radSum+squadCloseBuffer &&
								((closingFwd <= leaderClosingThresh && closingRadial <= squadClosingThresh) || (fwd < 0 && closingRadial <= squadClosingThresh)) {
								continue
							}
							corridorLen = clampFloat(120.0+radii[j]*1.4+otherSpd*38.0, 130.0, 240.0)
							corridorW = radSum + 38.0
							backPad = radSum + 4.0
						} else {
							corridorLen = clampFloat(210.0+radii[j]*1.6+otherSpd*55.0, 220.0, 390.0)
							corridorW = radSum + 76.0
							backPad = radSum + 20.0
						}
						if fwd >= -backPad && fwd <= corridorLen && absSide < corridorW {
							perpX, perpY := pickWallAwarePerp(u, radA, oDirX, oDirY, sideOff, world)
							wFwd := 1.0
							if fwd > 0 && corridorLen > 1.0 {
								wFwd = clampFloat(1.0-0.60*(fwd/corridorLen), 0.40, 1.0)
							}
							wLat := clampFloat(1.0-(absSide/corridorW), 0.35, 1.0)
							w := wFwd * wLat
							prioYieldX += perpX * w
							prioYieldY += perpY * w
							if !uRet && fwd < radSum+24.0 {
								if d := math.Hypot(rx, ry); d > 1e-3 {
									prioYieldX += (rx / d) * w * 0.70
									prioYieldY += (ry / d) * w * 0.70
								}
							}
							if otherSpd > prioMaxSpd {
								prioMaxSpd = otherSpd
							}
						}

					case otherTier == rowTierReturningHarvester:
						if uRet {
							continue
						}
						hDirX, hDirY := retDirXs[j], retDirYs[j]
						corridorLen := clampFloat(190.0+radii[j]*1.5, 195.0, 320.0)
						if retDistHomes[j]+24.0 < corridorLen {
							corridorLen = retDistHomes[j] + 24.0
						}
						corridorW := radSum + 46.0
						fwd := rx*hDirX + ry*hDirY
						if fwd < -(radSum+24.0) || fwd > corridorLen {
							continue
						}
						sideOff := hDirX*ry - hDirY*rx
						absSide := math.Abs(sideOff)
						if absSide >= corridorW {
							continue
						}
						perpX, perpY := pickWallAwarePerp(u, radA, hDirX, hDirY, sideOff, world)
						wFwd := 1.0
						if fwd > 0 && corridorLen > 1.0 {
							wFwd = clampFloat(1.0-0.65*(fwd/corridorLen), 0.35, 1.0)
						}
						wLat := clampFloat(1.0-(absSide/corridorW), 0.30, 1.0)
						w := wFwd * wLat
						harvYieldX += perpX * w
						harvYieldY += perpY * w
						if fwd < radSum {
							if d := math.Hypot(rx, ry); d > 1e-3 {
								harvYieldX += (rx / d) * w * 0.65
								harvYieldY += (ry / d) * w * 0.65
							}
						}

					case otherTier == rowTierSquadLeader:
						otherMoving := otherSpd > 0.15
						if !otherMoving {
							d := math.Hypot(rx, ry)
							closingRadial := 0.0
							if d > 1e-3 {
								closingRadial = ((other.Vel.X-u.Vel.X)*rx + (other.Vel.Y-u.Vel.Y)*ry) / d
							}
							passR := radSum + 30.0
							if sameSquad {
								passR = radSum + 16.0
							}
							if d >= passR || (d >= radSum+8.0 && closingRadial <= 0.15) {
								continue
							}
							bx, by := stationaryBypassDir(u, radA, rx, ry, d, uDirX, uDirY, uSpd, world)
							w := clampFloat(1.0-math.Max(0, d-radSum)/math.Max(1.0, passR-radSum), 0.35, 1.0)
							statAvoidX += bx * w
							statAvoidY += by * w
							if d > 1e-3 {
								statRadialX += (rx / d) * w
								statRadialY += (ry / d) * w
							}
							statHits++
							continue
						}
						fwd := rx*oDirX + ry*oDirY
						sideOff := oDirX*ry - oDirY*rx
						absSide := math.Abs(sideOff)
						var corridorLen, corridorW, backPad float64
						if sameSquad {
							d := math.Hypot(rx, ry)
							closingFwd := (other.Vel.X-u.Vel.X)*oDirX + (other.Vel.Y-u.Vel.Y)*oDirY
							closingRadial := 0.0
							if d > 1e-3 {
								closingRadial = ((other.Vel.X-u.Vel.X)*rx + (other.Vel.Y-u.Vel.Y)*ry) / d
							}
							// Keep forward/flank/trailing formation slots undisturbed unless leader closes in or grazes hull.
							if d >= radSum+squadCloseBuffer &&
								((closingFwd <= leaderClosingThresh && closingRadial <= squadClosingThresh) || (fwd < 0 && closingRadial <= squadClosingThresh)) {
								continue
							}
							corridorLen = clampFloat(110.0+radii[j]*1.4+otherSpd*35.0, 120.0, 220.0)
							corridorW = radSum + 32.0
							backPad = radSum + 4.0
						} else {
							corridorLen = clampFloat(150.0+radii[j]*1.5+otherSpd*44.0, 160.0, 300.0)
							corridorW = radSum + 56.0
							backPad = radSum + 16.0
						}
						if fwd >= -backPad && fwd <= corridorLen && absSide < corridorW {
							perpX, perpY := pickWallAwarePerp(u, radA, oDirX, oDirY, sideOff, world)
							wFwd := 1.0
							if fwd > 0 && corridorLen > 1.0 {
								wFwd = clampFloat(1.0-0.62*(fwd/corridorLen), 0.38, 1.0)
							}
							wLat := clampFloat(1.0-(absSide/corridorW), 0.32, 1.0)
							w := wFwd * wLat
							leadYieldX += perpX * w
							leadYieldY += perpY * w
							if fwd < radSum+18.0 {
								if d := math.Hypot(rx, ry); d > 1e-3 {
									leadYieldX += (rx / d) * w * 0.65
									leadYieldY += (ry / d) * w * 0.65
								}
							}
							if otherSpd > leadMaxSpd {
								leadMaxSpd = otherSpd
							}
						}

					case otherTier == rowTierSquadMember:
						if otherSpd <= 0.20 {
							// Stationary squad member: accumulate into unified stationary-obstacle avoidance.
							d := math.Hypot(rx, ry)
							closingRadial := 0.0
							if d > 1e-3 {
								closingRadial = ((other.Vel.X-u.Vel.X)*rx + (other.Vel.Y-u.Vel.Y)*ry) / d
							}
							passR := radSum + 34.0
							if d >= passR || (d >= radSum+8.0 && closingRadial <= 0.15) {
								continue
							}
							bx, by := stationaryBypassDir(u, radA, rx, ry, d, uDirX, uDirY, uSpd, world)
							w := clampFloat(1.0-math.Max(0, d-radSum)/math.Max(1.0, passR-radSum), 0.35, 1.0)
							statAvoidX += bx * w
							statAvoidY += by * w
							if d > 1e-3 {
								statRadialX += (rx / d) * w
								statRadialY += (ry / d) * w
							}
							statHits++
							continue
						}
						corridorLen := clampFloat(125.0+radii[j]*1.4+otherSpd*38.0, 135.0, 250.0)
						corridorW := radSum + 44.0
						backPad := radSum + 12.0
						fwd := rx*oDirX + ry*oDirY
						sideOff := oDirX*ry - oDirY*rx
						absSide := math.Abs(sideOff)
						if fwd >= -backPad && fwd <= corridorLen && absSide < corridorW {
							perpX, perpY := pickWallAwarePerp(u, radA, oDirX, oDirY, sideOff, world)
							wFwd := 1.0
							if fwd > 0 && corridorLen > 1.0 {
								wFwd = clampFloat(1.0-0.64*(fwd/corridorLen), 0.36, 1.0)
							}
							wLat := clampFloat(1.0-(absSide/corridorW), 0.30, 1.0)
							w := wFwd * wLat
							sqYieldX += perpX * w
							sqYieldY += perpY * w
							if fwd < radSum+14.0 {
								if d := math.Hypot(rx, ry); d > 1e-3 {
									sqYieldX += (rx / d) * w * 0.55
									sqYieldY += (ry / d) * w * 0.55
								}
							}
							if otherSpd > sqMaxSpd {
								sqMaxSpd = otherSpd
							}
						}
					}
					continue
				}

				// Equal right-of-way tier:
				// Two same-squad wingmen maintain tight formation without shoving each other off-slot.
				if sameSquad {
					broadR := radSum + squadConvergeReach
					dx := u.Pos.X - other.Pos.X
					if dx >= broadR || dx <= -broadR {
						continue
					}
					dy := u.Pos.Y - other.Pos.Y
					if dy >= broadR || dy <= -broadR {
						continue
					}
					d2 := dx*dx + dy*dy
					if d2 >= broadR*broadR || d2 < 1e-6 {
						continue
					}
					d := math.Sqrt(d2)
					closing := ((other.Vel.X-u.Vel.X)*dx + (other.Vel.Y-u.Vel.Y)*dy) / d
					uHasSlotPrio := u.SlotOffset < other.SlotOffset || (u.SlotOffset == other.SlotOffset && u.SeqID < other.SeqID)

					if closing > squadClosingThresh {
						// Wingmen actively crossing/converging (e.g. sharp squad turn): higher SlotOffset parts cleanly.
						if !uHasSlotPrio && otherSpd > 0.25 {
							fwd := dx*oDirX + dy*oDirY
							laneLen := radSum + squadConvergeReach
							laneW := radSum + 22.0
							if fwd > -(radSum*0.25) && fwd < laneLen {
								sideOff := oDirX*dy - oDirY*dx
								absSide := math.Abs(sideOff)
								if absSide < laneW {
									perpX, perpY := pickWallAwarePerp(u, radA, oDirX, oDirY, sideOff, world)
									wFwd := clampFloat(1.0-0.65*(math.Max(0, fwd)/laneLen), 0.35, 1.0)
									wLat := clampFloat(1.0-(absSide/laneW), 0.25, 1.0)
									w := wFwd * wLat
									peerYieldX += perpX * w
									peerYieldY += perpY * w
								}
							}
						}
						closeR := radSum + squadConvergeBuffer
						if d < closeR {
							nx, ny := dx/d, dy/d
							weight := (closeR - d) / squadConvergeBuffer
							if uHasSlotPrio {
								weight *= 0.20
							} else {
								weight *= 1.15
							}
							if uSpd > 0.20 {
								dot := nx*uDirX + ny*uDirY
								if dot < 0 {
									tx := nx - dot*uDirX
									ty := ny - dot*uDirY
									tMag := math.Hypot(tx, ty)
									if tMag < 0.15 {
										sideOff := uDirX*dy - uDirY*dx
										tx, ty = pickWallAwarePerp(u, radA, uDirX, uDirY, sideOff, world)
									} else {
										tx /= tMag
										ty /= tMag
									}
									ax += tx * weight * 0.90
									ay += ty * weight * 0.90
								} else {
									ax += nx * weight * 0.75
									ay += ny * weight * 0.75
								}
							} else {
								ax += (nx - ny*0.30) * weight
								ay += (ny + nx*0.30) * weight
							}
						}
					} else {
						// Cruising or stationary in formation: zero repulsion outside tight hull cushion.
						if uSpd < 0.15 && otherSpd < 0.15 && d >= radSum+4.0 {
							continue
						}
						closeR := radSum + squadCloseBuffer
						if d < closeR {
							nx, ny := dx/d, dy/d
							weight := (closeR - d) / squadCloseBuffer
							if uHasSlotPrio {
								weight *= 0.35
							} else {
								weight *= 0.75
							}
							if uSpd > 0.20 {
								dot := nx*uDirX + ny*uDirY
								if dot < 0 {
									tx := nx - dot*uDirX
									ty := ny - dot*uDirY
									if tMag := math.Hypot(tx, ty); tMag >= 0.15 {
										ax += (tx / tMag) * weight * 0.65
										ay += (ty / tMag) * weight * 0.65
									}
								} else {
									ax += nx * weight * 0.55
									ay += ny * weight * 0.55
								}
							} else {
								ax += nx * weight * 0.60
								ay += ny * weight * 0.60
							}
						}
					}
					continue
				}

				// Equal-tier non-squad allies (e.g. crossing squads, two squad leaders, two solo units).
				maxBuf := peerSoftBuffer
				if uTier < rowTierMobileFlagship && (otherSpd > 0.35 || uSpd > 0.35) {
					maxBuf = peerLaneReach
				}
				broadR := radSum + maxBuf
				dx := u.Pos.X - other.Pos.X
				if dx >= broadR || dx <= -broadR {
					continue
				}
				dy := u.Pos.Y - other.Pos.Y
				if dy >= broadR || dy <= -broadR {
					continue
				}
				d2 := dx*dx + dy*dy
				if d2 >= broadR*broadR || d2 < 1e-6 {
					continue
				}

				// Proactive lane-clearing with deterministic tie-breaker when crossing at similar speeds.
				if !uRet && uTier < rowTierMobileFlagship && otherSpd > 0.35 &&
					(otherSpd > uSpd+0.20 || uSpd < 0.35 || (math.Abs(otherSpd-uSpd) <= 0.20 && u.SeqID > other.SeqID)) {
					fwd := dx*oDirX + dy*oDirY
					laneLen := radSum + peerLaneReach
					laneW := radSum + 34.0
					if fwd > -(radSum*0.35) && fwd < laneLen {
						sideOff := oDirX*dy - oDirY*dx
						absSide := math.Abs(sideOff)
						if absSide < laneW {
							perpX, perpY := pickWallAwarePerp(u, radA, oDirX, oDirY, sideOff, world)
							wFwd := clampFloat(1.0-0.65*(math.Max(0, fwd)/laneLen), 0.35, 1.0)
							wLat := clampFloat(1.0-(absSide/laneW), 0.25, 1.0)
							w := wFwd * wLat
							peerYieldX += perpX * w
							peerYieldY += perpY * w
						}
					}
				}

				closeR := radSum + peerSoftBuffer
				if d2 < closeR*closeR {
					d := math.Sqrt(d2)
					// Stationary non-overlapping peers stay still instead of micro-pushing each other.
					if uSpd < 0.15 && otherSpd < 0.15 && d >= radSum+4.0 {
						continue
					}
					nx, ny := dx/d, dy/d
					weight := (closeR - d) / peerSoftBuffer
					if weight > 1.0 {
						weight = 1.0
					}
					if uSpd > otherSpd+0.30 {
						weight *= 0.30
					} else if otherSpd > uSpd+0.30 {
						weight *= 1.25
					}
					if uSpd > 0.20 {
						// Strip any backward component against `u`'s travel vector so teammates never brake each other.
						dot := nx*uDirX + ny*uDirY
						if dot < 0 {
							tx := nx - dot*uDirX
							ty := ny - dot*uDirY
							tMag := math.Hypot(tx, ty)
							if tMag < 0.15 {
								sideOff := uDirX*dy - uDirY*dx
								tx, ty = pickWallAwarePerp(u, radA, uDirX, uDirY, sideOff, world)
							} else {
								tx /= tMag
								ty /= tMag
							}
							ax += tx * weight * 0.95
							ay += ty * weight * 0.95
						} else {
							ax += (nx - ny*0.35) * weight * 0.85
							ay += (ny + nx*0.35) * weight * 0.85
						}
					} else {
						ax += (nx - ny*0.35) * weight
						ay += (ny + nx*0.35) * weight
					}
				}
				continue
			}

			// Enemy units and stationary bases use standard soft repulsion.
			avoidR := radSum + enemySoftBuffer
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
			weight := (avoidR - d) / enemySoftBuffer
			if weight > 1.0 {
				weight = 1.0
			}
			// Outward push plus subtle right-hand tangential slide to break head-on symmetry.
			ax += (nx - ny*0.35) * weight
			ay += (ny + nx*0.35) * weight
		}

		modified := false
		mag := math.Hypot(ax, ay)
		if mag > 1e-4 {
			maxNudge := u.Speed * 0.28
			scale := math.Min(1.0, mag) * maxNudge / mag
			u.Vel.X += ax * scale
			u.Vel.Y += ay * scale
			modified = true
		}

		// Active corridor yielding by strict tier priority:
		// Moving Player/Flagship -> Returning Harvester -> Moving Squad Leader -> Moving Squad Member -> Stationary Cluster -> Peer.
		yieldedTier := uint8(0)
		if !u.IsBase {
			if math.Hypot(prioYieldX, prioYieldY) > 1e-4 {
				yieldSpd := clampFloat(math.Max(u.Speed*1.15, prioMaxSpd*1.35), 2.2, math.Max(u.Speed*1.55, 5.2))
				if applyCorridorYieldStep(u, radA, prioYieldX, prioYieldY, yieldSpd, 0.58, 0.78, world) {
					yieldedTier = rowTierMobileFlagship
					modified = true
				}
			} else if !uRet && math.Hypot(harvYieldX, harvYieldY) > 1e-4 {
				yieldSpd := clampFloat(math.Max(u.Speed*0.95, 1.8), 1.4, math.Min(u.Speed*1.35, 4.2))
				if applyCorridorYieldStep(u, radA, harvYieldX, harvYieldY, yieldSpd, 0.45, 0.65, world) {
					yieldedTier = rowTierReturningHarvester
					modified = true
				}
			} else if !uRet && math.Hypot(leadYieldX, leadYieldY) > 1e-4 {
				yieldSpd := clampFloat(math.Max(u.Speed*1.05, leadMaxSpd*1.25), 1.8, math.Max(u.Speed*1.45, 4.6))
				if applyCorridorYieldStep(u, radA, leadYieldX, leadYieldY, yieldSpd, 0.50, 0.68, world) {
					yieldedTier = rowTierSquadLeader
					modified = true
				}
			} else if !uRet && math.Hypot(sqYieldX, sqYieldY) > 1e-4 {
				yieldSpd := clampFloat(math.Max(u.Speed*0.95, sqMaxSpd*1.15), 1.6, math.Max(u.Speed*1.35, 4.0))
				if applyCorridorYieldStep(u, radA, sqYieldX, sqYieldY, yieldSpd, 0.42, 0.55, world) {
					yieldedTier = rowTierSquadMember
					modified = true
				}
			} else if statHits > 0 {
				sx, sy := statAvoidX, statAvoidY
				// When facing 2+ stationary hulls (a parked formation wall or pinch), combine outward
				// radial escape with tangential wall-following slide so ships flow smoothly around
				// the cluster instead of stalling in a 1D equilibrium.
				if statHits >= 2 {
					if rMag := math.Hypot(statRadialX, statRadialY); rMag > 1e-3 {
						rnx, rny := statRadialX/rMag, statRadialY/rMag
						tx, ty := -rny, rnx
						if uSpd > 0.15 {
							if tx*uDirX+ty*uDirY < 0 {
								tx, ty = -tx, -ty
							}
						} else if u.SeqID%2 == 1 {
							tx, ty = -tx, -ty
						}
						sx = rnx*0.55 + tx*0.85
						sy = rny*0.55 + ty*0.85
					}
				}
				yieldSpd := clampFloat(u.Speed*0.95, 1.4, math.Max(u.Speed*1.20, 3.6))
				if applyCorridorYieldStep(u, radA, sx, sy, yieldSpd, 0.44, 0.52, world) {
					yieldedTier = rowTierSquadMember
					modified = true
				}
			} else if !uRet && math.Hypot(peerYieldX, peerYieldY) > 1e-4 {
				yieldSpd := clampFloat(math.Max(u.Speed*0.78, 1.4), 1.2, math.Max(u.Speed*1.15, 3.4))
				if applyCorridorYieldStep(u, radA, peerYieldX, peerYieldY, yieldSpd, 0.34, 0.42, world) {
					yieldedTier = rowTierSolo
					modified = true
				}
			}
		}

		if modified {
			maxSpd := u.Speed * 1.25
			switch yieldedTier {
			case rowTierMobileFlagship:
				maxSpd = math.Max(maxSpd, u.Speed*1.55)
			case rowTierSquadLeader:
				maxSpd = math.Max(maxSpd, u.Speed*1.45)
			case rowTierSquadMember, rowTierReturningHarvester:
				maxSpd = math.Max(maxSpd, u.Speed*1.35)
			}
			if curSpd := math.Hypot(u.Vel.X, u.Vel.Y); curSpd > maxSpd && maxSpd > 0 {
				u.Vel.X = (u.Vel.X / curSpd) * maxSpd
				u.Vel.Y = (u.Vel.Y / curSpd) * maxSpd
			}
		}
	}
}
