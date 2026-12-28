package spacePiratesArena

import (
	"fmt"
	"math"
	"math/rand"

	"space-pirates-arena-server/internal/game/envphysics"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

func (r *ArenaRoom) stepActiveLocked(detached map[uint32]bool) {
	for i := 0; i < MaxSeats; i++ {
		if r.seats[i].DeployCooldown > 0 {
			r.seats[i].DeployCooldown--
		}
	}

	if r.IsPracticeModeLocked() {
		r.StepPracticeLocked()
	} else {
		r.stepAICommanders()
		r.stepFlagshipRespawnsLocked()
	}

	r.StepPilotSkills()

	mode := r.activeGameModeLocked()
	rules := r.effectiveRulesLocked(mode)
	aiRuleset := r.config.Ruleset
	aiRuleset.BasePointDefenseEnabled = rules.BasePointDefenseEnabled
	aiRuleset.BaseSafeZoneRadius = rules.BaseSafeZoneRadius
	if r.aiScratch != nil {
		r.aiScratch.isPracticeMode = r.IsPracticeModeLocked()
		r.aiScratch.practiceAIFrozen = r.practiceCtrl != nil && r.practiceCtrl.AIFrozen
	}
	stepAIWithMode(r.units, &r.seats, r.world, detached, aiRuleset, rules, r.config.Resources, r.tick, r.onHarvestDeliveredLocked, r.aiScratch)

	for _, u := range r.units {
		if u.IsDestroyed {
			continue
		}
		if StepUnitEnvPhysics(u, r.world, r.tick) {
			u.LastAttackerSeat = -1 // environmental kill: no credit
		}
		if r.IsPracticeModeLocked() {
			r.PracticeApplySurvivalClampLocked(u)
		}
	}

	r.resolveSeparationLocked()
	r.stepWeaponsLocked()
	r.stepProjectilesLocked()
	r.stepCryoDamageLocked()
	r.stepPassiveCapitalLocked()
	r.syncResourceHealthBasesLocked()
	r.cleanupDestroyedLocked()
	r.checkDockingUnderFireTelemetryLocked()
	if !r.IsPracticeModeLocked() {
		r.checkMatchTimerMilestoneTelemetryLocked()
		r.checkEliminationsAndVictoryLocked()
		r.checkMatchTimerLocked()
	}
}

func (r *ArenaRoom) stepPassiveCapitalLocked() {
	rate := r.effectiveRulesLocked(r.activeGameModeLocked()).PassiveCapitalPerSec
	if rate <= 0 || r.phase != SpacePiratesArena.MatchPhaseActive {
		return
	}
	perTick := float64(rate) / TickRateHz
	for i := int8(0); i < MaxSeats; i++ {
		s := &r.seats[i]
		if !s.Occupied || s.Eliminated || s.Kind == SpacePiratesArena.SeatKindClosed {
			continue
		}
		s.PassiveCapitalAccum += perTick
		if s.PassiveCapitalAccum >= 1.0 {
			whole := int32(math.Floor(s.PassiveCapitalAccum))
			s.PassiveCapitalAccum -= float64(whole)
			s.ResourceCurrent += whole
			if s.ResourceMax > 0 && s.ResourceCurrent > s.ResourceMax {
				s.ResourceCurrent = s.ResourceMax
			}
			if r.checkCapitalVictoryForSeatLocked(i) {
				return
			}
		}
	}
}

func (r *ArenaRoom) checkCapitalVictoryForSeatLocked(seatIdx int8) bool {
	if r.phase != SpacePiratesArena.MatchPhaseActive || seatIdx < 0 || int(seatIdx) >= MaxSeats {
		return false
	}
	mode := r.activeGameModeLocked()
	win := r.effectiveWinConditionsLocked(mode)
	if !win.EnableCapitalVictory {
		return false
	}
	s := &r.seats[seatIdx]
	if s.ResourceMax <= 0 {
		return false
	}
	rules := r.effectiveRulesLocked(mode)
	if rules.SharedTeamCapitalVictory && s.TeamID > 0 {
		var teamTotal int32
		for i := 0; i < MaxSeats; i++ {
			other := &r.seats[i]
			if other.Kind != SpacePiratesArena.SeatKindClosed && !other.Eliminated && other.TeamID == s.TeamID {
				teamTotal += other.ResourceCurrent
			}
		}
		if teamTotal >= s.ResourceMax {
			r.finishMatchLocked(seatIdx, SpacePiratesArena.WinReasonResourceGoalReached)
			return true
		}
		return false
	}
	if s.ResourceCurrent >= s.ResourceMax {
		r.finishMatchLocked(seatIdx, SpacePiratesArena.WinReasonResourceGoalReached)
		return true
	}
	return false
}

// onHarvestDeliveredLocked refills the seat's resource meter (clamped at max) and checks the 5,000 victory goal.
func (r *ArenaRoom) onHarvestDeliveredLocked(seatIdx int8, amount int32, stolen bool, resType SpacePiratesArena.ResourceType, pos Vec2) {
	if seatIdx < 0 || seatIdx >= MaxSeats || amount <= 0 {
		return
	}
	s := &r.seats[seatIdx]
	if s.Eliminated {
		return
	}
	rules := r.effectiveRulesLocked(r.activeGameModeLocked())
	if !stolen && rules.HarvestYieldMult > 0 && rules.HarvestYieldMult != 1.0 {
		scaled := int32(math.Round(float64(amount) * rules.HarvestYieldMult))
		if scaled < 1 {
			scaled = 1
		}
		amount = scaled
	}
	s.ResourceCurrent += amount
	if s.ResourceMax > 0 && s.ResourceCurrent > s.ResourceMax {
		s.ResourceCurrent = s.ResourceMax
	}
	s.TotalHarvested += amount

	kind := SpacePiratesArena.ArenaEventKindCargoDelivered
	label := fmt.Sprintf("+$%d", amount)
	if stolen {
		s.TotalStolen += amount
		s.TelemetryTicks.CargoStolenTick = r.tick
		kind = SpacePiratesArena.ArenaEventKindCargoStolen
		label = fmt.Sprintf("STOLEN +$%d", amount)
	} else {
		s.TelemetryTicks.CargoDeliveredTick = r.tick
	}
	r.pushEventLocked(kind, seatIdx, -1, pos, amount, resType, label)
	for _, u := range r.units {
		if u != nil && !u.IsDestroyed && u.IsHarvester && u.SeatIndex == seatIdx &&
			u.LastAttackedTick > 0 && r.tick <= u.LastAttackedTick+4*TickRateHz &&
			math.Hypot(u.Pos.X-pos.X, u.Pos.Y-pos.Y) <= r.config.Ruleset.BaseOffloadRadius*1.5 {
			s.TelemetryTicks.DockingUnderFireTick = r.tick
			r.emitSemanticTelemetryLocked(models.TriggerDockingUnderFire, seatIdx, r.seats[seatIdx].Kind == SpacePiratesArena.SeatKindHuman)
			break
		}
	}

	if r.effectiveWinConditionsLocked(r.activeGameModeLocked()).EnableCapitalVictory && s.ResourceMax > 0 {
		pct := float64(s.ResourceCurrent) / float64(s.ResourceMax)
		if pct >= 0.9 && !s.Milestone90Sent {
			s.Milestone90Sent, s.Milestone75Sent = true, true
			s.TelemetryTicks.ResourceMilestoneTick = r.tick
			r.pushEventLocked(SpacePiratesArena.ArenaEventKindResourceMilestone, seatIdx, -1, pos, s.ResourceCurrent, resType, "90% TO VICTORY")
		} else if pct >= 0.75 && !s.Milestone75Sent {
			s.Milestone75Sent = true
			s.TelemetryTicks.ResourceMilestoneTick = r.tick
			r.pushEventLocked(SpacePiratesArena.ArenaEventKindResourceMilestone, seatIdx, -1, pos, s.ResourceCurrent, resType, "75% TO VICTORY")
		}
		if r.checkCapitalVictoryForSeatLocked(seatIdx) {
			return
		}
	}
}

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
		isImmovable := (u.ExtendedStats.IsStationaryAfterDeployment && !isMobileFlagship(u)) || (u.IsBase && u.Speed <= 0)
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

				// Same-faction right-of-way hierarchy:
				//  1. Mobile Flagship: 100% displaced onto own-faction ally (0% pushback/braking on Flagship)
				//  2. Returning Harvester: 95% displaced onto lower-tier friendly ships
				//  3. Same-faction peers: faster transiting unit biases displacement onto slower/hovering ally
				//     and all same-faction mobile overlaps deflect tangentially instead of dead-stopping.
				effImA, effImB := imA, imB
				var lateralTarget *Unit
				var lateralMaster *Unit
				lateralSlideFactor := 0.0
				sameFactionMobile := false
				peerSymmetricSlide := false
				if a.SeatIndex == b.SeatIndex && imA > 0 && imB > 0 {
					aFlag := isMobileFlagship(a)
					bFlag := isMobileFlagship(b)
					aRet := isReturningHarvester(a)
					bRet := isReturningHarvester(b)
					if aFlag && !b.IsBase {
						effImA = 0
						effImB = imSum
						lateralTarget = b
						lateralMaster = a
						lateralSlideFactor = 0.60
						sameFactionMobile = true
					} else if bFlag && !a.IsBase {
						effImB = 0
						effImA = imSum
						lateralTarget = a
						lateralMaster = b
						lateralSlideFactor = 0.60
						sameFactionMobile = true
					} else if aRet && !bRet && !b.IsBase {
						effImA = imSum * 0.05
						effImB = imSum * 0.95
						lateralTarget = b
						lateralMaster = a
						lateralSlideFactor = 0.40
						sameFactionMobile = true
					} else if bRet && !aRet && !a.IsBase {
						effImB = imSum * 0.05
						effImA = imSum * 0.95
						lateralTarget = a
						lateralMaster = b
						lateralSlideFactor = 0.40
						sameFactionMobile = true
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
				} else if peerSymmetricSlide {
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

func resolveInitialAmmo(cfg models.SPAUnitConfig) int {
	if cfg.MaxAmmo > 0 {
		return cfg.MaxAmmo
	}
	if cfg.ExtendedStats.InitialOrdnanceCapacity > 0 {
		return cfg.ExtendedStats.InitialOrdnanceCapacity
	}
	return -1
}

func (r *ArenaRoom) stepWeaponsLocked() {
	for _, u := range r.units {
		if u.IsDestroyed || !u.CanFire {
			continue
		}
		if u.ThermalCoolTicks > 0 {
			u.ThermalCoolTicks--
			u.IsFiring = false
			if u.Cooldown > 0 {
				u.Cooldown--
			}
			continue
		}
		if !u.IsFiring && u.SustainedFireTicks > 0 {
			u.SustainedFireTicks--
		}
		if u.Cooldown > 0 {
			u.Cooldown--
			continue
		}
		if !u.IsFiring || u.ProjectileSpeed <= 0 {
			continue
		}
		if u.AmmoRemaining == 0 {
			u.IsFiring = false
			continue
		}
		if u.ExtendedStats.FrontQuadrantWeaponInterlock && !u.UnifiedVitals && u.HullBase > 0 && u.Hull.Front <= u.HullBase*0.25 {
			u.IsFiring = false
			continue
		}

		cd := u.MaxCooldown
		if cd < 1 {
			cd = 1
		}
		u.Cooldown = cd
		if u.AmmoRemaining > 0 && !r.PracticeInfAmmoLocked() {
			u.AmmoRemaining--
		}
		if u.ExtendedStats.DecloakOnActionFlag {
			u.IsStealthed = false
			delaySec := u.ExtendedStats.StealthRecoveryDelaySeconds
			if delaySec <= 0 {
				delaySec = 5.0
			}
			u.DecloakedUntilTick = r.tick + uint64(math.Round(delaySec*TickRateHz))
		}
		if u.ExtendedStats.SustainedFireLimitSeconds > 0 && u.ExtendedStats.BarrelCoolingDurationSeconds > 0 {
			limitTicks := int(math.Round(u.ExtendedStats.SustainedFireLimitSeconds * TickRateHz))
			coolTicks := int(math.Round(u.ExtendedStats.BarrelCoolingDurationSeconds * TickRateHz))
			if limitTicks > 0 && coolTicks > 0 {
				step := u.MaxCooldown
				if step < 1 {
					step = 1
				}
				u.SustainedFireTicks += step
				if u.SustainedFireTicks >= limitTicks {
					u.SustainedFireTicks = 0
					u.ThermalCoolTicks = coolTicks
				}
			}
		}

		launchAngle := u.Angle
		if u.ExtendedStats.WeaponDispersionBloom > 0 {
			maxSpread := clampFloat(u.ExtendedStats.WeaponDispersionBloom*0.05, 0, 0.35)
			launchAngle += (rand.Float64()*2.0 - 1.0) * maxSpread
		}

		var trackingTurn float64
		var targetID string
		if u.ExtendedStats.ProjectileTrackingCapability > 0 && u.CachedTargetID != "" {
			trackingTurn = clampFloat(u.ExtendedStats.ProjectileTrackingCapability*0.03, 0, 0.12)
			targetID = u.CachedTargetID
		}

		r.nextProjSeq++
		muzzle := UnitHitboxRadius(u) * 0.9
		life := 60
		ballisticRange := u.ProjectileRange
		if u.ExtendedStats.MaxRange > 0 && (ballisticRange <= 0 || u.ExtendedStats.MaxRange < ballisticRange) {
			ballisticRange = u.ExtendedStats.MaxRange
		}
		if u.ProjectileSpeed > 0 && ballisticRange > 0 {
			life = int(math.Ceil(ballisticRange / u.ProjectileSpeed))
		}
		start := Vec2{X: u.Pos.X + math.Cos(launchAngle)*muzzle, Y: u.Pos.Y + math.Sin(launchAngle)*muzzle}
		_, kitWireID := resolveUnitCosmeticsCached(u, &r.seats)
		r.PracticeRecordShotFiredLocked(u.SeatIndex)
		r.projectiles = append(r.projectiles, &Projectile{
			ID:                fmt.Sprintf("p%d", r.nextProjSeq),
			OwnerID:           u.OwnerID,
			ShooterUnitID:     u.ID,
			SeatIndex:         u.SeatIndex,
			ProjType:          u.ProjType,
			CosmeticKitWireID: kitWireID,
			Pos:               start,
			PrevPos:           start,
			JustSpawned:       true,
			Vel:               Vec2{X: math.Cos(launchAngle) * u.ProjectileSpeed, Y: math.Sin(launchAngle) * u.ProjectileSpeed},
			Life:              life,
			Damage:            u.DamagePerShot,
			ShieldPenetration: u.ExtendedStats.ShieldPenetrationFactor,
			TargetUnitID:      targetID,
			TrackingTurnRate:  trackingTurn,
			CryoRadius:        u.CryoRadius,
			CryoDuration:      u.CryoDuration,
			CryoSlow:          u.CryoSlow,
		})
	}
}

func (r *ArenaRoom) stepProjectilesLocked() {
	friendlyFire := r.effectiveRulesLocked(r.activeGameModeLocked()).FriendlyFireEnabled
	alive := r.projectiles[:0]
	for _, p := range r.projectiles {
		if p.TrackingTurnRate > 0 && p.TargetUnitID != "" {
			if tgt, ok := r.units[p.TargetUnitID]; ok && !tgt.IsDestroyed && !tgt.IsStealthed &&
				tgt.SeatIndex != p.SeatIndex && (friendlyFire || !AreSeatsAllied(&r.seats, p.SeatIndex, tgt.SeatIndex)) {
				spd := math.Hypot(p.Vel.X, p.Vel.Y)
				if spd > 1e-4 {
					curAngle := math.Atan2(p.Vel.Y, p.Vel.X)
					desired := math.Atan2(tgt.Pos.Y-p.Pos.Y, tgt.Pos.X-p.Pos.X)
					nextAngle := rotateTowards(curAngle, desired, p.TrackingTurnRate)
					p.Vel.X = math.Cos(nextAngle) * spd
					p.Vel.Y = math.Sin(nextAngle) * spd
				}
			}
		}
		p.PrevPos = p.Pos
		p.Pos.X += p.Vel.X
		p.Pos.Y += p.Vel.Y
		p.Life--

		blocked, _, hitPos := ApplyProjectileEnvPhysicsSwept(p.PrevPos, p, r.world)
		if blocked {
			if p.ProjType == "cryo" {
				r.detonateCryoLocked(p, hitPos)
			}
			continue
		}

		hit := false
		minX, maxX := p.PrevPos.X, p.Pos.X
		if minX > maxX {
			minX, maxX = maxX, minX
		}
		minY, maxY := p.PrevPos.Y, p.Pos.Y
		if minY > maxY {
			minY, maxY = maxY, minY
		}
		for seatIdx := int8(0); seatIdx < MaxSeats && !hit; seatIdx++ {
			if seatIdx == p.SeatIndex || (!friendlyFire && AreSeatsAllied(&r.seats, p.SeatIndex, seatIdx)) {
				continue
			}
			for _, t := range r.unitsBySeatScratch[seatIdx] {
				if t.IsDestroyed {
					continue
				}
				rad := UnitHitboxRadius(t)
				if t.Pos.X+rad < minX || t.Pos.X-rad > maxX || t.Pos.Y+rad < minY || t.Pos.Y-rad > maxY {
					continue
				}
				if segmentPointDistSq(p.PrevPos, p.Pos, t.Pos) > rad*rad {
					continue
				}
				if p.ProjType == "cryo" {
					r.detonateCryoLocked(p, t.Pos)
				}
				t.LastAttackerID = p.ShooterUnitID
				t.LastAttackerSeat = p.SeatIndex
				t.LastAttackedTick = r.tick
				if t.IsBase {
					if t.SeatIndex >= 0 && int(t.SeatIndex) < MaxSeats {
						r.seats[t.SeatIndex].TelemetryTicks.BaseUnderAttackTick = r.tick
					}
					if r.tick > t.LastDamagedTick+3*TickRateHz {
						r.pushEventLocked(SpacePiratesArena.ArenaEventKindBaseUnderAttack, p.SeatIndex, t.SeatIndex, t.Pos, 0, SpacePiratesArena.ResourceTypeNone, "BASE UNDER ATTACK")
					}
				}
				var shieldBroken bool
				if isResourceHealthBase(t) {
					r.applyBaseRaidDamageLocked(t, p.Damage, p.SeatIndex, p.PrevPos)
				} else {
					_, shieldBroken = ApplyDamageWithPenetration(t, p.PrevPos, p.Damage, p.ShieldPenetration, r.tick)
				}
				if r.IsPracticeModeLocked() {
					r.PracticeRecordDamageLocked(p.SeatIndex, t.SeatIndex, t, p.Damage, true)
					r.PracticeApplySurvivalClampLocked(t)
				}
				if shieldBroken && !t.IsBase {
					t.LastQuadrantBreakTick = r.tick
					r.emitSemanticTelemetryLocked(models.TriggerQuadrantShieldBroken, t.SeatIndex, t.SeatIndex != p.SeatIndex && r.seats[p.SeatIndex].Kind == SpacePiratesArena.SeatKindHuman)
				}
				r.checkFlagshipCriticalTelemetryLocked(t)
				hit = true
				break
			}
		}
		if hit {
			continue
		}
		if p.Life <= 0 || p.Pos.X < -40 || p.Pos.Y < -40 || p.Pos.X > r.world.ArenaWidth+40 || p.Pos.Y > r.world.ArenaHeight+40 {
			if p.ProjType == "cryo" && p.Life <= 0 {
				r.detonateCryoLocked(p, p.Pos)
			}
			continue
		}
		p.JustSpawned = false
		alive = append(alive, p)
	}
	r.projectiles = alive
}

func (r *ArenaRoom) detonateCryoLocked(p *Projectile, pos Vec2) {
	if p.CryoRadius <= 0 {
		return
	}
	r.world.SpawnCryoCloud(p.OwnerID, p.SeatIndex, pos, p.CryoRadius, p.CryoDuration, p.CryoSlow, p.Damage*r.config.Ruleset.Tuning.CryoDamageMult)
}

func (r *ArenaRoom) stepCryoDamageLocked() {
	if len(r.world.CryoClouds) == 0 {
		return
	}
	baseDmgMult := r.config.Ruleset.Tuning.CryoBaseDamageMult
	friendlyFire := r.effectiveRulesLocked(r.activeGameModeLocked()).FriendlyFireEnabled
	for _, cl := range r.world.CryoClouds {
		if cl.DamagePerTick <= 0 {
			continue
		}
		rSq := cl.Radius * cl.Radius
		for seatIdx := int8(0); seatIdx < MaxSeats; seatIdx++ {
			if seatIdx == cl.SeatIndex || (!friendlyFire && AreSeatsAllied(&r.seats, cl.SeatIndex, seatIdx)) {
				continue
			}
			for _, u := range r.unitsBySeatScratch[seatIdx] {
				if u.IsDestroyed {
					continue
				}
				dx := u.Pos.X - cl.Pos.X
				dy := u.Pos.Y - cl.Pos.Y
				if dx*dx+dy*dy <= rSq {
					dmg := cl.DamagePerTick
					if u.IsBase {
						dmg *= baseDmgMult
					}
					u.LastAttackerSeat = cl.SeatIndex
					if isResourceHealthBase(u) {
						r.applyBaseRaidDamageLocked(u, dmg, cl.SeatIndex, cl.Pos)
					} else {
						ApplyDamage(u, cl.Pos, dmg, r.tick)
					}
					if r.IsPracticeModeLocked() {
						r.PracticeRecordDamageLocked(cl.SeatIndex, u.SeatIndex, u, dmg, false)
						r.PracticeApplySurvivalClampLocked(u)
					}
					r.checkFlagshipCriticalTelemetryLocked(u)
				}
			}
		}
	}
}

// isResourceHealthBase returns true for stationary Bases whose health is represented strictly
// by held resource (mode.Rules.BaseHealthIsResource). Shield+Hull Bases & Flagships return false.
func isResourceHealthBase(u *Unit) bool {
	return u != nil && u.IsBase && u.UnitType != "flagship" && u.IsResourceHealth
}

// applyBaseRaidDamageLocked accumulates damage against a resource-health base and ejects
// green (admin-configured) cargo boxes whenever BaseRaidDamagePerDrop is crossed until
// the base runs out of funds, at which point the base is destroyed.
func (r *ArenaRoom) applyBaseRaidDamageLocked(base *Unit, damage float64, attackerSeat int8, sourcePos Vec2) {
	if base == nil || base.IsDestroyed || damage <= 0 || base.SeatIndex < 0 || int(base.SeatIndex) >= MaxSeats {
		return
	}
	s := &r.seats[base.SeatIndex]

	rules := r.effectiveRulesLocked(r.activeGameModeLocked())
	threshold := rules.BaseRaidDamagePerDrop
	dropVal := rules.BaseRaidCargoValue
	boxColor := rules.CargoBoxColorHex
	if threshold <= 0 {
		threshold = 1500.0
	}
	if dropVal <= 0 {
		dropVal = 250
	}
	base.LastDamagedTick = r.tick
	s.BaseRaidDamageAccum += damage
	ttl := int(math.Round(r.config.Ruleset.CargoDropTTLSec * TickRateHz))
	baseR := UnitHitboxRadius(base)
	outAng := math.Atan2(sourcePos.Y-base.Pos.Y, sourcePos.X-base.Pos.X)

	for s.BaseRaidDamageAccum >= threshold {
		s.BaseRaidDamageAccum -= threshold
		if s.ResourceCurrent <= 0 {
			break
		}
		amt := dropVal
		if amt > s.ResourceCurrent {
			amt = s.ResourceCurrent
		}
		s.ResourceCurrent -= amt
		ejectDist := baseR + 48.0
		ejectPos := Vec2{
			X: base.Pos.X + math.Cos(outAng)*ejectDist,
			Y: base.Pos.Y + math.Sin(outAng)*ejectDist,
		}
		drop := r.world.SpawnCargoDrop(ejectPos, amt, "", SpacePiratesArena.ResourceTypeNone, base.SeatIndex, ttl)
		if drop != nil {
			drop.ColorHex = boxColor
			if base.SeatIndex >= 0 && int(base.SeatIndex) < MaxSeats {
				r.seats[base.SeatIndex].TelemetryTicks.CargoDroppedTick = r.tick
			}
			if attackerSeat >= 0 && int(attackerSeat) < MaxSeats {
				r.seats[attackerSeat].TelemetryTicks.CargoDroppedTick = r.tick
			}
			r.pushEventLocked(SpacePiratesArena.ArenaEventKindCargoDropped, base.SeatIndex, attackerSeat, ejectPos, amt, SpacePiratesArena.ResourceTypeNone, fmt.Sprintf("BASE RAIDED $%d", amt))
		}
		outAng += 0.45
	}

	base.UnifiedShield = 0
	base.ShieldBase = 0
	base.UnifiedHull = float64(s.ResourceCurrent)
	if s.ResourceCurrent <= 0 {
		s.ResourceCurrent = 0
		base.UnifiedHull = 0
		base.IsDestroyed = true
	}
}

// syncResourceHealthBasesLocked keeps each stationary base's UnifiedHull synced to its seat's
// held resource so HUD bars and snapshots always reflect current funds (and 0 shield).
func (r *ArenaRoom) syncResourceHealthBasesLocked() {
	for i := 0; i < MaxSeats; i++ {
		s := &r.seats[i]
		if s.BaseUnitID == "" {
			continue
		}
		base := r.units[s.BaseUnitID]
		if !isResourceHealthBase(base) || base.IsDestroyed {
			continue
		}
		base.ShieldBase = 0
		base.UnifiedShield = 0
		base.HullBase = float64(s.ResourceMax)
		base.UnifiedHull = float64(s.ResourceCurrent)
	}
}

// deferFleetToBaseDefenseLocked switches all surviving mobile faction combat units to base defense
// when their Flagship is destroyed in Base Defense mode (leaving harvesters and repair units on duty).
func (r *ArenaRoom) deferFleetToBaseDefenseLocked(seatIdx int8) {
	for _, u := range r.units {
		if u == nil || u.IsDestroyed || u.IsBase || u.SeatIndex != seatIdx {
			continue
		}
		if u.IsHarvester || isRepairUnit(u) {
			continue
		}
		u.ForceBaseDefense = true
		u.Doctrine = "base"
		u.DoctrineTargetRef = "ally"
		u.CachedTargetID = ""
		u.NextTargetEvalTick = 0
	}
}

// cleanupDestroyedLocked removes dead units, drops stealable cargo pods, credits kills/losses, and flags dead bases.
func (r *ArenaRoom) cleanupDestroyedLocked() {
	mode := r.activeGameModeLocked()
	modeRules := r.effectiveRulesLocked(mode)
	modeWin := r.effectiveWinConditionsLocked(mode)
	cargoDropPct := r.config.Ruleset.CargoDropPct
	if modeRules.CargoDropPctOverride >= 0 {
		cargoDropPct = modeRules.CargoDropPctOverride
	}
	ttl := int(math.Round(r.config.Ruleset.CargoDropTTLSec * TickRateHz))
	var boxColor string
	leaderLost := false
	var affectedPilotSquads map[squadKey]*Unit
	for id, u := range r.units {
		if !u.IsDestroyed {
			continue
		}
		if u.IsSquadLeader && u.SquadID > 0 {
			leaderLost = true
		}
		if u.Brain.Hydrated && u.SquadID > 0 && !u.IsBase {
			if affectedPilotSquads == nil {
				affectedPilotSquads = make(map[squadKey]*Unit, 4)
			}
			affectedPilotSquads[squadKey{seat: u.SeatIndex, squadID: u.SquadID}] = u
		}
		if u.IsHarvester && u.CargoHeld > 0 && cargoDropPct > 0 {
			dropAmt := int32(math.Round(float64(u.CargoHeld) * cargoDropPct))
			if dropAmt > 0 {
				if boxColor == "" {
					boxColor = modeRules.CargoBoxColorHex
				}
				drop := r.world.SpawnCargoDrop(u.Pos, dropAmt, "", SpacePiratesArena.ResourceTypeNone, u.SeatIndex, ttl)
				if drop != nil {
					drop.ColorHex = boxColor
					if u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
						r.seats[u.SeatIndex].TelemetryTicks.CargoDroppedTick = r.tick
					}
					if u.LastAttackerSeat >= 0 && int(u.LastAttackerSeat) < MaxSeats {
						r.seats[u.LastAttackerSeat].TelemetryTicks.CargoDroppedTick = r.tick
					}
					r.pushEventLocked(SpacePiratesArena.ArenaEventKindCargoDropped, u.SeatIndex, u.LastAttackerSeat, u.Pos, dropAmt, SpacePiratesArena.ResourceTypeNone, fmt.Sprintf("CARGO DROPPED $%d", dropAmt))
				}
			}
		}
		if u.IsHarvester {
			if u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
				r.seats[u.SeatIndex].TelemetryTicks.HarvesterWipedTick = r.tick
			}
			r.emitSemanticTelemetryLocked(models.TriggerHarvesterWiped, u.SeatIndex, r.seats[u.SeatIndex].Kind == SpacePiratesArena.SeatKindHuman)
		}
		if u.SeatIndex >= 0 && u.SeatIndex < MaxSeats && !u.IsBase {
			r.seats[u.SeatIndex].Losses++
		}
		if k := u.LastAttackerSeat; k >= 0 && k < MaxSeats && k != u.SeatIndex && !u.IsBase {
			r.seats[k].Kills++
		}
		if u.LastAttackerID != "" && !u.IsBase {
			if killer := r.units[u.LastAttackerID]; killer != nil && !killer.IsDestroyed && killer.SeatIndex != u.SeatIndex {
				killer.LastKillTick = r.tick
			}
		}
		if u.IsBase && u.SeatIndex >= 0 && u.SeatIndex < MaxSeats {
			s := &r.seats[u.SeatIndex]
			if s.FlagshipUnitID != "" && u.ID == s.FlagshipUnitID {
				s.FlagshipAlive = false
				r.markStaticDirtyLocked()
				canRespawn := modeRules.FlagshipRespawnSec > 0 && !modeWin.EnableFlagshipEliminationVictory &&
					(!modeRules.SpawnBase || s.BaseAlive)
				if canRespawn {
					s.FlagshipRespawnTick = r.tick + uint64(modeRules.FlagshipRespawnSec)*TickRateHz
				}
				if s.BaseUnitID == u.ID {
					s.BaseAlive = false
				} else if modeRules.FlagshipLossDefersToBase && s.BaseAlive {
					// Flagship lost while Base stands: remaining fleet defers to Base defense; deploys locked.
					r.deferFleetToBaseDefenseLocked(u.SeatIndex)
					s.TelemetryTicks.BaseUnderAttackTick = r.tick
					r.pushEventLocked(SpacePiratesArena.ArenaEventKindBaseUnderAttack, u.LastAttackerSeat, u.SeatIndex, u.Pos, 0, SpacePiratesArena.ResourceTypeNone, "FLAGSHIP LOST — DEFEND BASE")
				}
			} else {
				s.BaseAlive = false
			}
		}
		if r.IsPracticeModeLocked() {
			r.PracticeOnUnitDestroyedLocked(u)
		}
		delete(r.units, id)
	}
	if len(affectedPilotSquads) > 0 {
		// Detect cross-squad echelon cascade seats (Admiral or Captain death re-hydrates entire seat)
		var cascadeSeats [MaxSeats]bool
		for key, deadUnit := range affectedPilotSquads {
			if key.seat >= 0 && int(key.seat) < MaxSeats && deadUnit != nil {
				if deadUnit.Brain.IsAdmiralTier || deadUnit.Brain.CommandScope == "fleet" ||
					deadUnit.Brain.CommandScope == "battalion" || deadUnit.Brain.ChainTierGroup == "captain" {
					cascadeSeats[key.seat] = true
				}
			}
		}
		for s := int8(0); s < MaxSeats; s++ {
			if cascadeSeats[s] {
				r.rehydrateSeatEchelonsLocked(s)
				r.stateDirty = true
			}
		}
		for key, deadUnit := range affectedPilotSquads {
			if key.seat >= 0 && int(key.seat) < MaxSeats && cascadeSeats[key.seat] {
				continue
			}
			seatUnits := make([]*Unit, 0, 16)
			survivors := make([]*Unit, 0, 5)
			for _, candidate := range r.units {
				if candidate != nil && !candidate.IsDestroyed && !candidate.IsBase && candidate.SeatIndex == key.seat {
					seatUnits = append(seatUnits, candidate)
					if candidate.SquadID == key.squadID {
						survivors = append(survivors, candidate)
					}
				}
			}
			echelon := ComputeFactionEchelonContext(seatUnits, &r.config.PilotCatalog)
			if HandlePilotDeathAndSuccessionWithEchelon(deadUnit, survivors, &r.config.PilotCatalog, &echelon) {
				r.stateDirty = true
			}
		}
	}
	if leaderLost && promoteOrphanedSquadLeadersMap(r.units) {
		r.stateDirty = true
	}
}

func segmentPointDistSq(a, b, p Vec2) float64 {
	abx, aby := b.X-a.X, b.Y-a.Y
	l2 := abx*abx + aby*aby
	if l2 < 1e-9 {
		dx, dy := p.X-a.X, p.Y-a.Y
		return dx*dx + dy*dy
	}
	t := ((p.X-a.X)*abx + (p.Y-a.Y)*aby) / l2
	t = clampFloat(t, 0, 1)
	dx := p.X - (a.X + abx*t)
	dy := p.Y - (a.Y + aby*t)
	return dx*dx + dy*dy
}
