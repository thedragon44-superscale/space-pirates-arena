package spacePiratesArena

import (
	"math"

	"space-pirates-arena-server/internal/game/envphysics"
)

// resolveSeparationLocked enforces hard non-overlap across all units using their full outer
// faction-ring hitbox radius (radA + radB). Uses a zero-allocation iterative Gauss-Seidel
// rigid-circle solver with inverse-mass weighting, inward normal velocity cancellation,
// deterministic coincident fallback, and arena/solid-rock re-clamping.
func (r *ArenaRoom) resolveSeparationLocked() {
	list := r.sepScratch[:0]
	radii := r.sepRadiiScratch[:0]
	invMass := r.sepInvMassScratch[:0]
	moved := r.sepMovedScratch[:0]
	for s := 0; s < MaxSeats; s++ {
		r.unitsBySeatScratch[s] = r.unitsBySeatScratch[s][:0]
	}
	for _, u := range r.units {
		if u == nil || u.IsDestroyed {
			continue
		}
		list = append(list, u)
		radii = append(radii, UnitHitboxRadius(u))
		im := 0.0
		isImmovable := (u.ExtendedStats.IsStationaryAfterDeployment && !isPriorityMobileUnit(u)) || (u.IsBase && u.Speed <= 0)
		if !isImmovable {
			w := float64(u.WeightClass)
			if w < 1.0 {
				w = 1.0
			}
			if u.IsBase {
				// Mobile Flagships collide with each other 50/50 while deflecting lighter ships cleanly.
				if w < 10.0 {
					w = 10.0
				}
			}
			im = 1.0 / w
		}
		invMass = append(invMass, im)
		moved = append(moved, false)
		if u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
			r.unitsBySeatScratch[u.SeatIndex] = append(r.unitsBySeatScratch[u.SeatIndex], u)
		}
	}
	r.sepScratch = list
	r.sepRadiiScratch = radii
	r.sepInvMassScratch = invMass
	r.sepMovedScratch = moved

	n := len(list)
	if n < 2 {
		return
	}

	const (
		maxSepIterations = 16
		sepSlop          = 0.05
	)

	hasWorld := r.world != nil && r.world.ArenaWidth > 0 && r.world.ArenaHeight > 0
	hasEnv := r.world != nil && r.world.Env != nil && len(r.world.Env.Objects) > 0

	for iter := 0; iter < maxSepIterations; iter++ {
		maxPen := 0.0
		for i := 0; i < n; i++ {
			a := list[i]
			radA := radii[i]
			imA := invMass[i]
			for j := i + 1; j < n; j++ {
				imB := invMass[j]
				imSum := imA + imB
				if imSum <= 0 {
					continue
				}
				b := list[j]
				minD := radA + radii[j]
				dx := b.Pos.X - a.Pos.X
				if dx >= minD || dx <= -minD {
					continue
				}
				dy := b.Pos.Y - a.Pos.Y
				if dy >= minD || dy <= -minD {
					continue
				}
				d2 := dx*dx + dy*dy
				if d2 >= minD*minD {
					continue
				}

				var nx, ny, d float64
				if d2 < 1e-6 {
					// Deterministic non-zero separation axis for coincident spawns.
					ang := float64((a.SeqID*37+b.SeqID*17+uint32(iter)*53)%360) * (math.Pi / 180.0)
					nx = math.Cos(ang)
					ny = math.Sin(ang)
					d = 0
				} else {
					d = math.Sqrt(d2)
					nx = dx / d
					ny = dy / d
				}

				pen := minD - d
				if pen > maxPen {
					maxPen = pen
				}

				// Allied right-of-way hierarchy (mirrors applyLocalUnitAvoidance):
				//  Tier 6: Player-controlled units (ManualControl) -> 100% displaced onto lower-tier ally
				//  Tier 5: Mobile Flagships -> 100% displaced onto lower-tier ally
				//  Tier 4: Returning Harvesters -> 95% displaced onto lower-tier ally
				//  Tier 3: Squad Leaders / Battalion Command Ships -> 100% displaced onto squad members & solo allies
				//  Tier 2: Squad Members -> 100% displaced onto solo allies; same-squad wingmen yield by SlotOffset
				//  Tier 1: Solo / unassigned allies -> faster transiting unit biases displacement tangentially
				effImA, effImB := imA, imB
				var lateralTarget *Unit
				var lateralMaster *Unit
				lateralSlideFactor := 0.0
				sameFactionMobile := false
				peerSymmetricSlide := false
				if AreSeatsAllied(&r.seats, a.SeatIndex, b.SeatIndex) && imA > 0 && imB > 0 {
					tierA := unitRightOfWayTierWithSeats(a, &r.seats)
					tierB := unitRightOfWayTierWithSeats(b, &r.seats)
					if tierA > tierB {
						sameFactionMobile = true
						lateralTarget = b
						lateralMaster = a
						switch tierA {
						case rowTierPlayerControlled, rowTierMobileFlagship:
							effImA = 0
							effImB = imSum
							lateralSlideFactor = 0.60
						case rowTierReturningHarvester:
							effImA = imSum * 0.05
							effImB = imSum * 0.95
							lateralSlideFactor = 0.45
						case rowTierSquadLeader:
							effImA = 0
							effImB = imSum
							lateralSlideFactor = 0.50
						default: // rowTierSquadMember over rowTierSolo
							effImA = 0
							effImB = imSum
							lateralSlideFactor = 0.40
						}
					} else if tierB > tierA {
						sameFactionMobile = true
						lateralTarget = a
						lateralMaster = b
						switch tierB {
						case rowTierPlayerControlled, rowTierMobileFlagship:
							effImB = 0
							effImA = imSum
							lateralSlideFactor = 0.60
						case rowTierReturningHarvester:
							effImB = imSum * 0.05
							effImA = imSum * 0.95
							lateralSlideFactor = 0.45
						case rowTierSquadLeader:
							effImB = 0
							effImA = imSum
							lateralSlideFactor = 0.50
						default: // rowTierSquadMember over rowTierSolo
							effImB = 0
							effImA = imSum
							lateralSlideFactor = 0.40
						}
					} else if isSameSquad(a, b) {
						sameFactionMobile = true
						aHasSlotPrio := a.SlotOffset < b.SlotOffset || (a.SlotOffset == b.SlotOffset && a.SeqID < b.SeqID)
						if aHasSlotPrio {
							effImA = imSum * 0.15
							effImB = imSum * 0.85
							lateralTarget = b
							lateralMaster = a
						} else {
							effImB = imSum * 0.15
							effImA = imSum * 0.85
							lateralTarget = a
							lateralMaster = b
						}
						lateralSlideFactor = 0.44
					} else if !a.IsBase && !b.IsBase {
						sameFactionMobile = true
						spdA := math.Hypot(a.Vel.X, a.Vel.Y)
						spdB := math.Hypot(b.Vel.X, b.Vel.Y)
						if spdA > spdB+0.30 {
							effImA = imSum * 0.22
							effImB = imSum * 0.78
							lateralTarget = b
							lateralMaster = a
							lateralSlideFactor = 0.34
						} else if spdB > spdA+0.30 {
							effImB = imSum * 0.22
							effImA = imSum * 0.78
							lateralTarget = a
							lateralMaster = b
							lateralSlideFactor = 0.34
						} else {
							peerSymmetricSlide = true
						}
					}
				}

				corr := pen / imSum
				if effImA > 0 {
					shift := corr * effImA
					a.Pos.X -= nx * shift
					a.Pos.Y -= ny * shift
					moved[i] = true
				}
				if effImB > 0 {
					shift := corr * effImB
					b.Pos.X += nx * shift
					b.Pos.Y += ny * shift
					moved[j] = true
				}
				if lateralTarget != nil && lateralMaster != nil && lateralSlideFactor > 0 {
					mSpd := math.Hypot(lateralMaster.Vel.X, lateralMaster.Vel.Y)
					tSpd := math.Hypot(lateralTarget.Vel.X, lateralTarget.Vel.Y)
					// Skip sideways slide kick when both units are stationary so parked ships settle cleanly.
					if mSpd < 0.12 && tSpd < 0.15 {
						lateralSlideFactor = 0
					}
				}
				if lateralTarget != nil && lateralMaster != nil && lateralSlideFactor > 0 {
					mSpd := math.Hypot(lateralMaster.Vel.X, lateralMaster.Vel.Y)
					var hx, hy float64
					if mSpd > 0.12 {
						hx, hy = lateralMaster.Vel.X/mSpd, lateralMaster.Vel.Y/mSpd
					} else {
						hx, hy = math.Cos(lateralMaster.Angle), math.Sin(lateralMaster.Angle)
					}
					cross := hx*(lateralTarget.Pos.Y-lateralMaster.Pos.Y) - hy*(lateralTarget.Pos.X-lateralMaster.Pos.X)
					side := 1.0
					if cross < -1e-3 || (math.Abs(cross) <= 1e-3 && lateralTarget.SeqID%2 == 1) {
						side = -1.0
					}
					px, py := -hy*side, hx*side
					if hasWorld {
						targetRad := radii[j]
						if lateralTarget == a {
							targetRad = radii[i]
						}
						wallPad := math.Max(34.0, targetRad+10.0)
						probe := math.Max(48.0, targetRad*1.5)
						tx := lateralTarget.Pos.X + px*probe
						ty := lateralTarget.Pos.Y + py*probe
						if tx < wallPad || tx > r.world.ArenaWidth-wallPad || ty < wallPad || ty > r.world.ArenaHeight-wallPad {
							ax2 := lateralTarget.Pos.X - px*probe
							ay2 := lateralTarget.Pos.Y - py*probe
							if ax2 >= wallPad && ax2 <= r.world.ArenaWidth-wallPad && ay2 >= wallPad && ay2 <= r.world.ArenaHeight-wallPad {
								px, py = -px, -py
							}
						}
					}
					slide := pen * lateralSlideFactor
					lateralTarget.Pos.X += px * slide
					lateralTarget.Pos.Y += py * slide
					if lateralTarget == a {
						moved[i] = true
					} else {
						moved[j] = true
					}
				} else if peerSymmetricSlide && (math.Hypot(a.Vel.X, a.Vel.Y) >= 0.12 || math.Hypot(b.Vel.X, b.Vel.Y) >= 0.12) {
					tx, ty := -ny, nx
					slide := pen * 0.20
					a.Pos.X += tx * slide
					a.Pos.Y += ty * slide
					b.Pos.X -= tx * slide
					b.Pos.Y -= ty * slide
					moved[i] = true
					moved[j] = true
				}

				// Resolve closing normal velocity: hostile/base contacts cancel closing normal velocity;
				// same-faction mobile pairs deflect closing velocity tangentially to preserve momentum.
				rvx := b.Vel.X - a.Vel.X
				rvy := b.Vel.Y - a.Vel.Y
				vn := rvx*nx + rvy*ny
				if vn < 0 {
					imp := -vn / imSum
					if sameFactionMobile {
						tx, ty := -ny, nx
						if effImA > 0 {
							origSpd := math.Hypot(a.Vel.X, a.Vel.Y)
							dv := imp * effImA
							a.Vel.X -= nx * dv
							a.Vel.Y -= ny * dv
							tSign := 1.0
							if a.Vel.X*tx+a.Vel.Y*ty < -1e-4 {
								tSign = -1.0
							}
							a.Vel.X += tx * tSign * dv * 0.75
							a.Vel.Y += ty * tSign * dv * 0.75
							maxSpd := math.Max(origSpd, a.Speed*1.18)
							if curSpd := math.Hypot(a.Vel.X, a.Vel.Y); curSpd > maxSpd && maxSpd > 0 {
								a.Vel.X = (a.Vel.X / curSpd) * maxSpd
								a.Vel.Y = (a.Vel.Y / curSpd) * maxSpd
							}
						}
						if effImB > 0 {
							origSpd := math.Hypot(b.Vel.X, b.Vel.Y)
							dv := imp * effImB
							b.Vel.X += nx * dv
							b.Vel.Y += ny * dv
							tSign := -1.0
							if b.Vel.X*tx+b.Vel.Y*ty > 1e-4 {
								tSign = 1.0
							}
							b.Vel.X += tx * tSign * dv * 0.75
							b.Vel.Y += ty * tSign * dv * 0.75
							maxSpd := math.Max(origSpd, b.Speed*1.18)
							if curSpd := math.Hypot(b.Vel.X, b.Vel.Y); curSpd > maxSpd && maxSpd > 0 {
								b.Vel.X = (b.Vel.X / curSpd) * maxSpd
								b.Vel.Y = (b.Vel.Y / curSpd) * maxSpd
							}
						}
					} else {
						if effImA > 0 {
							a.Vel.X -= nx * imp * effImA
							a.Vel.Y -= ny * imp * effImA
						}
						if effImB > 0 {
							b.Vel.X += nx * imp * effImB
							b.Vel.Y += ny * imp * effImB
						}
					}
				}
			}
		}

		// Re-clamp any displaced mobile unit inside arena bounds and clear of solid env rocks.
		for k := 0; k < n; k++ {
			if !moved[k] {
				continue
			}
			moved[k] = false
			u := list[k]
			rad := radii[k]
			if hasEnv && (!u.IsBase || u.Speed > 0) {
				r.pushUnitClearOfSolidEnvLocked(u, rad)
			}
			if hasWorld {
				edgePad := math.Max(28.0, rad+4.0)
				if u.Pos.X < edgePad {
					u.Pos.X = edgePad
					if u.Vel.X < 0 {
						u.Vel.X = 0
					}
				} else if u.Pos.X > r.world.ArenaWidth-edgePad {
					u.Pos.X = r.world.ArenaWidth - edgePad
					if u.Vel.X > 0 {
						u.Vel.X = 0
					}
				}
				if u.Pos.Y < edgePad {
					u.Pos.Y = edgePad
					if u.Vel.Y < 0 {
						u.Vel.Y = 0
					}
				} else if u.Pos.Y > r.world.ArenaHeight-edgePad {
					u.Pos.Y = r.world.ArenaHeight - edgePad
					if u.Vel.Y > 0 {
						u.Vel.Y = 0
					}
				}
			}
		}

		if maxPen < sepSlop {
			break
		}
	}
}

func (r *ArenaRoom) pushUnitClearOfSolidEnvLocked(u *Unit, shipR float64) {
	for _, obj := range r.world.Env.Objects {
		if obj == nil || obj.ObjectType == "gas_giant" || obj.ObjectType == "nebula_field" {
			continue
		}
		broadR := obj.BoundingRadius + shipR + 12.0
		dxObj := u.Pos.X - obj.Center.X
		dyObj := u.Pos.Y - obj.Center.Y
		if dxObj*dxObj+dyObj*dyObj > broadR*broadR {
			continue
		}
		for _, c := range obj.Components {
			if c == nil || (!envphysics.IsSolidBlockingComponent(c.Kind) && c.Kind != "rift_core") {
				continue
			}
			minD := c.Radius + shipR
			dx := u.Pos.X - c.Pos.X
			dy := u.Pos.Y - c.Pos.Y
			d2 := dx*dx + dy*dy
			if d2 >= minD*minD {
				continue
			}
			var nx, ny, d float64
			if d2 < 1e-6 {
				nx, ny, d = 1.0, 0.0, 0.0
			} else {
				d = math.Sqrt(d2)
				nx, ny = dx/d, dy/d
			}
			pen := minD - d
			u.Pos.X += nx * pen
			u.Pos.Y += ny * pen
			vn := u.Vel.X*nx + u.Vel.Y*ny
			if vn < 0 {
				u.Vel.X -= vn * nx
				u.Vel.Y -= vn * ny
			}
		}
	}
}
