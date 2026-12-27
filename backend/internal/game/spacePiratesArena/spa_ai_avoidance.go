package spacePiratesArena

import (
	"math"
)

func isReturningHarvester(u *Unit) bool {
	return u != nil && !u.IsDestroyed && u.IsHarvester && u.AIState == "RETURN" && u.CargoHeld > 0
}

func isMobileFlagship(u *Unit) bool {
	return u != nil && !u.IsDestroyed && u.IsBase && u.Speed > 0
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

// applyLocalUnitAvoidance coordinates same-faction right-of-way and local neighbor avoidance:
//  1. Mobile Flagships have absolute right-of-way over own-faction units (never pushed by allies)
//     and own-faction ships actively part a wide forward corridor ahead of a moving Flagship.
//  2. Returning harvesters keep corridor yielding over regular friendly mobile units.
//  3. Same-faction peers part lanes tangentially without backward braking so faster/transiting
//     allies flow smoothly past slower or hovering teammates.
func applyLocalUnitAvoidance(allUnits []*Unit, bases [MaxSeats]*Unit, spawns [MaxSeats]Vec2, world *WorldState) {
	n := len(allUnits)
	if n < 2 {
		return
	}
	const (
		enemySoftBuffer = 18.0
		peerSoftBuffer  = 28.0
		peerLaneReach   = 68.0
	)
	radii := make([]float64, n)
	speeds := make([]float64, n)
	dirXs := make([]float64, n)
	dirYs := make([]float64, n)
	type retCorridor struct {
		unit     *Unit
		rad      float64
		dirX     float64
		dirY     float64
		distHome float64
	}
	type flagCorridor struct {
		unit   *Unit
		rad    float64
		dirX   float64
		dirY   float64
		speed  float64
		moving bool
	}
	var retHarvs [MaxSeats][]retCorridor
	var flagships [MaxSeats]flagCorridor
	for i, u := range allUnits {
		r := UnitHitboxRadius(u)
		radii[i] = r
		spd := math.Hypot(u.Vel.X, u.Vel.Y)
		speeds[i] = spd
		if spd > 0.12 {
			dirXs[i] = u.Vel.X / spd
			dirYs[i] = u.Vel.Y / spd
		} else {
			dirXs[i] = math.Cos(u.Angle)
			dirYs[i] = math.Sin(u.Angle)
		}
		if u.SeatIndex < 0 || int(u.SeatIndex) >= MaxSeats {
			continue
		}
		if isMobileFlagship(u) {
			flagships[u.SeatIndex] = flagCorridor{
				unit:   u,
				rad:    r,
				dirX:   dirXs[i],
				dirY:   dirYs[i],
				speed:  spd,
				moving: spd > 0.15,
			}
		}
		if isReturningHarvester(u) {
			home := spawns[u.SeatIndex]
			if b := bases[u.SeatIndex]; b != nil && !b.IsDestroyed {
				home = b.Pos
			}
			hx := home.X - u.Pos.X
			hy := home.Y - u.Pos.Y
			hd := math.Hypot(hx, hy)
			var dx, dy float64
			if hd > 1e-3 {
				dx, dy = hx/hd, hy/hd
			} else {
				dx, dy = math.Cos(u.Angle), math.Sin(u.Angle)
			}
			retHarvs[u.SeatIndex] = append(retHarvs[u.SeatIndex], retCorridor{
				unit: u, rad: r, dirX: dx, dirY: dy, distHome: hd,
			})
		}
	}

	for i := 0; i < n; i++ {
		u := allUnits[i]
		uFlag := isMobileFlagship(u)
		if (u.ExtendedStats.IsStationaryAfterDeployment && !uFlag) || (u.IsBase && u.Speed <= 0) || u.Speed <= 0 {
			continue
		}
		radA := radii[i]
		uSpd := speeds[i]
		uDirX, uDirY := dirXs[i], dirYs[i]
		uRet := isReturningHarvester(u)

		var ax, ay float64
		var peerYieldX, peerYieldY float64

		for j := 0; j < n; j++ {
			if i == j {
				continue
			}
			other := allUnits[j]
			sameFaction := other.SeatIndex == u.SeatIndex

			// Tier 3 right-of-way: Mobile Flagships are never nudged by own-faction non-base units.
			if uFlag && sameFaction && !other.IsBase {
				continue
			}
			// Tier 2 right-of-way: Returning harvesters ignore lower-tier own-faction mobile units.
			if uRet && sameFaction && !other.IsBase && !isReturningHarvester(other) {
				continue
			}

			radSum := radA + radii[j]
			if sameFaction && !other.IsBase {
				// Same-faction peer avoidance: proactive lane-yielding + zero-drag tangential slide.
				otherSpd := speeds[j]
				maxBuf := peerSoftBuffer
				if otherSpd > 0.35 || uSpd > 0.35 {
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

				// Proactive lane-clearing: if teammate `other` is transiting faster toward `u`,
				// `u` steps laterally out of `other`'s forward path before contact.
				if !uRet && otherSpd > 0.35 && (otherSpd > uSpd+0.20 || uSpd < 0.35) {
					oDirX, oDirY := dirXs[j], dirYs[j]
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
					nx, ny := dx/d, dy/d
					weight := (closeR - d) / peerSoftBuffer
					if weight > 1.0 {
						weight = 1.0
					}
					// If `u` is faster than `other`, reduce `u`'s deflection so the slower ally yields more.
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

			// Enemy units and bases use standard soft repulsion.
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

		mag := math.Hypot(ax, ay)
		if mag > 1e-4 {
			maxNudge := u.Speed * 0.28
			scale := math.Min(1.0, mag) * maxNudge / mag
			u.Vel.X += ax * scale
			u.Vel.Y += ay * scale
		}

		// Active corridor yielding for non-base units (Priority: Mobile Flagship -> Returning Harvester -> Faster Peer).
		yieldedToFlagship := false
		if !u.IsBase && u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
			fc := flagships[u.SeatIndex]
			if fc.unit != nil && fc.unit.ID != u.ID {
				rx := u.Pos.X - fc.unit.Pos.X
				ry := u.Pos.Y - fc.unit.Pos.Y
				fwd := rx*fc.dirX + ry*fc.dirY
				sideOff := fc.dirX*ry - fc.dirY*rx
				absSide := math.Abs(sideOff)

				var corridorLen, corridorW, backPad float64
				if fc.moving {
					corridorLen = clampFloat(210.0+fc.rad*1.6+fc.speed*55.0, 220.0, 390.0)
					corridorW = fc.rad + radA + 76.0
					backPad = fc.rad + radA + 20.0
				} else {
					corridorLen = fc.rad + radA + 80.0
					corridorW = fc.rad + radA + 42.0
					backPad = fc.rad + radA + 12.0
				}

				if fwd >= -backPad && fwd <= corridorLen && absSide < corridorW {
					// Returning harvesters only yield laterally while the Flagship is actively moving
					// (never pushed away when approaching a stationary Flagship to offload).
					if !uRet || fc.moving {
						perpX, perpY := pickWallAwarePerp(u, radA, fc.dirX, fc.dirY, sideOff, world)
						wFwd := 1.0
						if fwd > 0 && corridorLen > 1.0 {
							wFwd = clampFloat(1.0-0.60*(fwd/corridorLen), 0.40, 1.0)
						}
						wLat := clampFloat(1.0-(absSide/corridorW), 0.35, 1.0)
						w := wFwd * wLat
						fx := perpX * w
						fy := perpY * w

						// Close to hull: add radial peel for non-returning ships so clusters split off the bow.
						if !uRet && fwd < fc.rad+radA+24.0 {
							d := math.Hypot(rx, ry)
							if d > 1e-3 {
								fx += (rx / d) * w * 0.70
								fy += (ry / d) * w * 0.70
							}
						}

						fmag := math.Hypot(fx, fy)
						if fmag > 1e-4 {
							yieldedToFlagship = true
							yieldSpd := clampFloat(math.Max(u.Speed*1.15, fc.speed*1.35), 2.2, math.Max(u.Speed*1.55, 5.2))
							blend := 0.58
							posStep := 0.78
							if !fc.moving {
								yieldSpd *= 0.65
								blend = 0.35
								posStep = 0.40
							}
							vx := (fx / fmag) * yieldSpd * math.Min(1.0, fmag)
							vy := (fy / fmag) * yieldSpd * math.Min(1.0, fmag)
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
						}
					}
				}
			}
		}

		// Active corridor yielding for own-faction returning harvesters.
		yieldedToHarv := false
		if !yieldedToFlagship && !u.IsBase && !uRet && u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats && len(retHarvs[u.SeatIndex]) > 0 {
			var yx, yy float64
			for _, rc := range retHarvs[u.SeatIndex] {
				h := rc.unit
				if h.ID == u.ID {
					continue
				}
				corridorLen := clampFloat(190.0+rc.rad*1.5, 195.0, 320.0)
				if rc.distHome+24.0 < corridorLen {
					corridorLen = rc.distHome + 24.0
				}
				corridorW := rc.rad + radA + 46.0
				rx := u.Pos.X - h.Pos.X
				ry := u.Pos.Y - h.Pos.Y
				fwd := rx*rc.dirX + ry*rc.dirY
				if fwd < -(rc.rad+radA+24.0) || fwd > corridorLen {
					continue
				}
				sideOff := rc.dirX*ry - rc.dirY*rx
				absSide := math.Abs(sideOff)
				if absSide >= corridorW {
					continue
				}

				perpX, perpY := pickWallAwarePerp(u, radA, rc.dirX, rc.dirY, sideOff, world)

				wFwd := 1.0
				if fwd > 0 && corridorLen > 1.0 {
					wFwd = clampFloat(1.0-0.65*(fwd/corridorLen), 0.35, 1.0)
				}
				wLat := clampFloat(1.0-(absSide/corridorW), 0.30, 1.0)
				w := wFwd * wLat
				yx += perpX * w
				yy += perpY * w

				// Add direct radial push when right next to the harvester hull so clusters split cleanly
				if fwd < rc.rad+radA {
					d := math.Hypot(rx, ry)
					if d > 1e-3 {
						yx += (rx / d) * w * 0.65
						yy += (ry / d) * w * 0.65
					}
				}
			}

			ymag := math.Hypot(yx, yy)
			if ymag > 1e-4 {
				yieldedToHarv = true
				yieldSpd := clampFloat(math.Max(u.Speed*0.95, 1.8), 1.4, math.Min(u.Speed*1.35, 4.2))
				vx := (yx / ymag) * yieldSpd * math.Min(1.0, ymag)
				vy := (yy / ymag) * yieldSpd * math.Min(1.0, ymag)
				u.Vel.X += (vx - u.Vel.X) * 0.45
				u.Vel.Y += (vy - u.Vel.Y) * 0.45
				// Direct small clamped step so braking/hovering ships near the flagship part immediately
				if world != nil {
					edgePad := math.Max(28.0, radA+4.0)
					u.Pos.X = clampFloat(u.Pos.X+vx*0.65, edgePad, world.ArenaWidth-edgePad)
					u.Pos.Y = clampFloat(u.Pos.Y+vy*0.65, edgePad, world.ArenaHeight-edgePad)
				} else {
					u.Pos.X += vx * 0.65
					u.Pos.Y += vy * 0.65
				}
			}
		}

		// Peer teammate lane yielding: slower/hovering allies step aside for faster transiting teammates.
		if !yieldedToFlagship && !yieldedToHarv && !u.IsBase && !uRet {
			pmag := math.Hypot(peerYieldX, peerYieldY)
			if pmag > 1e-4 {
				yieldSpd := clampFloat(math.Max(u.Speed*0.78, 1.4), 1.2, math.Max(u.Speed*1.15, 3.4))
				vx := (peerYieldX / pmag) * yieldSpd * math.Min(1.0, pmag)
				vy := (peerYieldY / pmag) * yieldSpd * math.Min(1.0, pmag)
				u.Vel.X += (vx - u.Vel.X) * 0.34
				u.Vel.Y += (vy - u.Vel.Y) * 0.34
				if world != nil {
					edgePad := math.Max(28.0, radA+4.0)
					u.Pos.X = clampFloat(u.Pos.X+vx*0.42, edgePad, world.ArenaWidth-edgePad)
					u.Pos.Y = clampFloat(u.Pos.Y+vy*0.42, edgePad, world.ArenaHeight-edgePad)
				} else {
					u.Pos.X += vx * 0.42
					u.Pos.Y += vy * 0.42
				}
			}
		}

		// Keep soft avoidance within reasonable cruise envelope (allow brief sidestep burst when clearing a Flagship).
		maxSpd := u.Speed * 1.25
		if yieldedToFlagship {
			maxSpd = math.Max(maxSpd, u.Speed*1.55)
		}
		if curSpd := math.Hypot(u.Vel.X, u.Vel.Y); curSpd > maxSpd && maxSpd > 0 {
			u.Vel.X = (u.Vel.X / curSpd) * maxSpd
			u.Vel.Y = (u.Vel.Y / curSpd) * maxSpd
		}
	}
}
