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
		r.stepModeUnitRespawnsLocked()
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
	r.stepTacticalFieldsLocked()
	r.stepUnitStatusDebuffsLocked()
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
	if r.IsPracticeModeLocked() {
		return
	}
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
	if r.IsPracticeModeLocked() {
		return false
	}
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

	if !r.IsPracticeModeLocked() && r.effectiveWinConditionsLocked(r.activeGameModeLocked()).EnableCapitalVictory && s.ResourceMax > 0 {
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

func resolveInitialAmmo(cfg models.SPAUnitConfig) int {
	if cfg.MaxAmmo > 0 {
		return cfg.MaxAmmo
	}
	return -1
}

func (r *ArenaRoom) spawnProjectileLocked(
	u *Unit,
	launchAngle float64,
	ballisticRange float64,
	kitWireID uint16,
	spec models.CompiledPayloadSpec,
	targetID string,
	trackingTurn float64,
) {
	r.nextProjSeq++
	muzzle := UnitHitboxRadius(u) * 0.9
	life := 60
	if u.ProjectileSpeed > 0 && ballisticRange > 0 {
		life = int(math.Ceil(ballisticRange / u.ProjectileSpeed))
	}
	start := Vec2{X: u.Pos.X + math.Cos(launchAngle)*muzzle, Y: u.Pos.Y + math.Sin(launchAngle)*muzzle}
	remPierces := uint8(0)
	if spec.Kind == models.PayloadOverpenPierce && spec.PierceCount > 0 {
		if spec.PierceCount > 4 {
			remPierces = 4
		} else {
			remPierces = uint8(spec.PierceCount)
		}
	}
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
		Payload:           spec,
		RemainingPierces:  remPierces,
		TargetUnitID:      targetID,
		TrackingTurnRate:  trackingTurn,
		CryoRadius:        u.CryoRadius,
		CryoDuration:      u.CryoDuration,
		CryoSlow:          u.CryoSlow,
	})
}

func (r *ArenaRoom) fireHitscanLanceLocked(
	u *Unit,
	launchAngle float64,
	ballisticRange float64,
	kitWireID uint16,
	spec models.CompiledPayloadSpec,
) {
	friendlyFire := r.effectiveRulesLocked(r.activeGameModeLocked()).FriendlyFireEnabled
	muzzle := UnitHitboxRadius(u) * 0.9
	if ballisticRange <= 0 {
		ballisticRange = 500.0
	}
	dirX := math.Cos(launchAngle)
	dirY := math.Sin(launchAngle)
	start := Vec2{X: u.Pos.X + dirX*muzzle, Y: u.Pos.Y + dirY*muzzle}
	end := Vec2{X: start.X + dirX*ballisticRange, Y: start.Y + dirY*ballisticRange}

	// Clip against solid env obstacles (rocks/planetoids) using zero-alloc swept check.
	if r.world != nil && r.world.Env != nil {
		vel := envphysics.Vec2{X: dirX, Y: dirY}
		blocked, _, hitPos := envphysics.StepProjectileSwept(
			envphysics.Vec2{X: start.X, Y: start.Y},
			envphysics.Vec2{X: end.X, Y: end.Y},
			&vel,
			nil,
			r.world.Env,
		)
		if blocked {
			end = Vec2{X: hitPos.X, Y: hitPos.Y}
		}
	}

	r.PracticeRecordShotFiredLocked(u.SeatIndex)

	type lanceHit struct {
		unit *Unit
		t    float64
		pos  Vec2
	}
	var hits [8]lanceHit
	hitCount := 0

	segX := end.X - start.X
	segY := end.Y - start.Y
	segLenSq := segX*segX + segY*segY
	if segLenSq < 1e-6 {
		r.pushCombatFxLocked(SpacePiratesArena.CombatFxKindRailgunPierce, u.SeatIndex, kitWireID, start, end)
		return
	}

	minX, maxX := start.X, end.X
	if minX > maxX {
		minX, maxX = maxX, minX
	}
	minY, maxY := start.Y, end.Y
	if minY > maxY {
		minY, maxY = maxY, minY
	}

	for seatIdx := int8(0); seatIdx < MaxSeats; seatIdx++ {
		if seatIdx == u.SeatIndex || (!friendlyFire && AreSeatsAllied(&r.seats, u.SeatIndex, seatIdx)) {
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
			if segmentPointDistSq(start, end, t.Pos) > rad*rad {
				continue
			}
			projT := clampFloat(((t.Pos.X-start.X)*segX+(t.Pos.Y-start.Y)*segY)/segLenSq, 0, 1)
			impactPos := Vec2{X: start.X + segX*projT, Y: start.Y + segY*projT}
			cand := lanceHit{unit: t, t: projT, pos: impactPos}
			// Insertion sort into fixed stack buffer (nearest targets first, zero alloc).
			if hitCount < len(hits) {
				idx := hitCount
				for idx > 0 && hits[idx-1].t > cand.t {
					hits[idx] = hits[idx-1]
					idx--
				}
				hits[idx] = cand
				hitCount++
			} else if cand.t < hits[len(hits)-1].t {
				idx := len(hits) - 1
				for idx > 0 && hits[idx-1].t > cand.t {
					hits[idx] = hits[idx-1]
					idx--
				}
				hits[idx] = cand
			}
		}
	}

	maxTargets := 1
	if spec.Kind == models.PayloadOverpenPierce && spec.PierceCount > 0 {
		maxTargets = 1 + spec.PierceCount
		if maxTargets > len(hits) {
			maxTargets = len(hits)
		}
	}

	dmg := u.DamagePerShot
	decay := clampFloat(spec.PierceDamageDecay, 0, 0.9)
	finalEnd := end
	var synthProj Projectile
	synthProj.OwnerID = u.OwnerID
	synthProj.ShooterUnitID = u.ID
	synthProj.SeatIndex = u.SeatIndex
	synthProj.ProjType = u.ProjType
	synthProj.CosmeticKitWireID = kitWireID
	synthProj.Vel = Vec2{X: dirX, Y: dirY}
	synthProj.ShieldPenetration = u.ExtendedStats.ShieldPenetrationFactor
	synthProj.Payload = spec
	synthProj.CryoRadius = u.CryoRadius
	synthProj.CryoDuration = u.CryoDuration
	synthProj.CryoSlow = u.CryoSlow

	applied := 0
	for i := 0; i < hitCount && applied < maxTargets; i++ {
		h := hits[i]
		synthProj.Damage = dmg
		r.applyProjectilePayloadHitLocked(&synthProj, h.unit, h.pos, start, dmg, false)
		applied++
		finalEnd = h.pos
		if applied < maxTargets {
			dmg *= (1.0 - decay)
			if dmg < 1.0 {
				dmg = 1.0
			}
		}
	}
	if applied < maxTargets {
		finalEnd = end
	}
	r.pushCombatFxLocked(SpacePiratesArena.CombatFxKindRailgunPierce, u.SeatIndex, kitWireID, start, finalEnd)
}

func (r *ArenaRoom) stepRaycastBeamLocked(
	u *Unit,
	ballisticRange float64,
	kitWireID uint16,
	spec models.CompiledPayloadSpec,
) {
	friendlyFire := r.effectiveRulesLocked(r.activeGameModeLocked()).FriendlyFireEnabled
	muzzle := UnitHitboxRadius(u) * 0.9
	if ballisticRange <= 0 {
		ballisticRange = 460.0
	}
	dirX := math.Cos(u.Angle)
	dirY := math.Sin(u.Angle)
	start := Vec2{X: u.Pos.X + dirX*muzzle, Y: u.Pos.Y + dirY*muzzle}
	end := Vec2{X: start.X + dirX*ballisticRange, Y: start.Y + dirY*ballisticRange}

	// Clip against solid env obstacles
	if r.world != nil && r.world.Env != nil {
		vel := envphysics.Vec2{X: dirX, Y: dirY}
		blocked, _, hitPos := envphysics.StepProjectileSwept(
			envphysics.Vec2{X: start.X, Y: start.Y},
			envphysics.Vec2{X: end.X, Y: end.Y},
			&vel,
			nil,
			r.world.Env,
		)
		if blocked {
			end = Vec2{X: hitPos.X, Y: hitPos.Y}
		}
	}

	// Find nearest hostile along [start, end]
	segX := end.X - start.X
	segY := end.Y - start.Y
	segLenSq := segX*segX + segY*segY
	var bestTarget *Unit
	bestT := 2.0
	bestPos := end

	if segLenSq >= 1e-6 {
		minX, maxX := start.X, end.X
		if minX > maxX {
			minX, maxX = maxX, minX
		}
		minY, maxY := start.Y, end.Y
		if minY > maxY {
			minY, maxY = maxY, minY
		}
		for seatIdx := int8(0); seatIdx < MaxSeats; seatIdx++ {
			if seatIdx == u.SeatIndex || (!friendlyFire && AreSeatsAllied(&r.seats, u.SeatIndex, seatIdx)) {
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
				if segmentPointDistSq(start, end, t.Pos) > rad*rad {
					continue
				}
				projT := clampFloat(((t.Pos.X-start.X)*segX+(t.Pos.Y-start.Y)*segY)/segLenSq, 0, 1)
				if projT < bestT {
					bestT = projT
					bestTarget = t
					bestPos = Vec2{X: start.X + segX*projT, Y: start.Y + segY*projT}
				}
			}
		}
	}

	if bestTarget != nil {
		end = bestPos
	}

	u.BeamActiveTicks++
	u.BeamLastTick = r.tick
	durTicks := int(math.Round(u.ExtendedStats.BeamRaycastDuration * TickRateHz))
	if durTicks <= 0 {
		durTicks = 120 // 2.0s default continuous beam duration
	}
	maxRamp := spec.BeamRampMaxMult
	if maxRamp < 1.0 {
		maxRamp = 1.0
	}
	rampProgress := clampFloat(float64(u.BeamActiveTicks)/float64(durTicks), 0, 1)
	rampMult := 1.0 + (maxRamp-1.0)*rampProgress

	// Tick beam damage every 6 sim ticks (10Hz)
	if u.BeamActiveTicks%6 == 1 && bestTarget != nil {
		var synthProj Projectile
		synthProj.OwnerID = u.OwnerID
		synthProj.ShooterUnitID = u.ID
		synthProj.SeatIndex = u.SeatIndex
		synthProj.ProjType = u.ProjType
		synthProj.CosmeticKitWireID = kitWireID
		synthProj.Vel = Vec2{X: dirX, Y: dirY}
		synthProj.ShieldPenetration = u.ExtendedStats.ShieldPenetrationFactor
		synthProj.Payload = spec
		synthProj.Damage = u.DamagePerShot * rampMult
		r.PracticeRecordShotFiredLocked(u.SeatIndex)
		r.applyProjectilePayloadHitLocked(&synthProj, bestTarget, end, start, synthProj.Damage, true)
	}

	if len(r.activeBeams) < MaxBroadcastBeams {
		intensity := uint8(math.Round(128.0 + 127.0*rampProgress))
		r.activeBeams = append(r.activeBeams, ActiveBeam{
			ShooterUnitID:     u.ID,
			SeatIndex:         u.SeatIndex,
			PayloadKind:       SpacePiratesArena.PayloadKind(spec.Kind),
			CosmeticKitWireID: kitWireID,
			Start:             start,
			End:               end,
			IntensityQ8:       intensity,
			Flags:             0,
		})
	}

	if u.BeamActiveTicks >= durTicks {
		u.BeamActiveTicks = 0
		cd := u.MaxCooldown
		if cd < 1 {
			cd = 1
		}
		u.Cooldown = cd
	}
}

func (r *ArenaRoom) deployTacticalFieldFromSpecLocked(
	ownerID string,
	shooterUnitID string,
	seatIdx int8,
	kitWireID uint16,
	pos Vec2,
	baseDamage float64,
	spec models.CompiledPayloadSpec,
	fallbackRadius float64,
	fallbackDurTicks int,
	fallbackSlow float64,
) {
	if r.world == nil {
		return
	}
	radius := spec.FieldRadius
	if radius <= 0 {
		radius = fallbackRadius
	}
	if radius <= 0 {
		radius = 90.0
	}
	durTicks := int(math.Round(spec.FieldDurationSec * TickRateHz))
	if durTicks <= 0 {
		durTicks = fallbackDurTicks
	}
	if durTicks <= 0 {
		durTicks = 300
	}
	strength := spec.FieldStrength
	if strength <= 0 && spec.FieldKind == models.FieldCryo {
		strength = fallbackSlow
	}

	var dmgPerTick float64
	var armDelayTicks int
	fk := SpacePiratesArena.FieldKind(spec.FieldKind)
	switch fk {
	case SpacePiratesArena.FieldKindCryo:
		dmgPerTick = (baseDamage * r.config.Ruleset.Tuning.CryoDamageMult) / float64(durTicks)
	case SpacePiratesArena.FieldKindGraviton:
		if spec.DotDps > 0 {
			dmgPerTick = spec.DotDps / TickRateHz
		} else {
			dmgPerTick = (baseDamage * 0.5) / float64(durTicks)
		}
		if strength <= 0 {
			strength = 0.25
		}
	case SpacePiratesArena.FieldKindPlasmaBurn:
		if spec.DotDps > 0 {
			dmgPerTick = spec.DotDps / TickRateHz
		} else {
			dmgPerTick = (baseDamage * 1.2) / float64(durTicks)
		}
	case SpacePiratesArena.FieldKindEmpStatic:
		if strength <= 0 {
			strength = math.Max(8.0, baseDamage*0.35)
		}
	case SpacePiratesArena.FieldKindNaniteCloud:
		if strength <= 0 {
			strength = math.Max(18.0, baseDamage)
		}
	case SpacePiratesArena.FieldKindProximityMine:
		armDelayTicks = TickRateHz // 1.0s arming delay
		if strength <= 0 {
			strength = math.Max(40.0, baseDamage)
		}
	}

	r.world.SpawnField(
		fk,
		ownerID,
		shooterUnitID,
		seatIdx,
		pos,
		radius,
		durTicks,
		strength,
		dmgPerTick,
		armDelayTicks,
	)
	r.pushCombatFxLocked(SpacePiratesArena.CombatFxKindFieldDeploy, seatIdx, kitWireID, pos, Vec2{X: radius, Y: float64(fk)})
}

func (r *ArenaRoom) stepWeaponsLocked() {
	r.activeBeams = r.activeBeams[:0]
	for _, u := range r.units {
		if u.IsDestroyed || !u.CanFire {
			continue
		}
		if u.ThermalCoolTicks > 0 {
			u.ThermalCoolTicks--
			u.SalvoRemaining = 0
			u.SalvoCooldownTicks = 0
			u.BeamActiveTicks = 0
			u.IsFiring = false
			if u.Cooldown > 0 {
				u.Cooldown--
			}
			continue
		}
		if !u.IsFiring && u.SustainedFireTicks > 0 {
			u.SustainedFireTicks--
		}
		if !u.IsFiring && u.BeamActiveTicks > 0 {
			u.BeamActiveTicks = 0
		}

		// Pilot Brain fire-time scalar multiplier (zero map lookups).
		ballisticRange := u.ProjectileRange
		if ballisticRange > 0 && u.Brain.Hydrated {
			ballisticRange *= clampFloat(u.Brain.EffectiveRangeMult(), 0.5, 1.75)
		}

		// Active continuous raycast_beam channel takes priority while firing.
		if u.CompiledPayload.DeliveryKind == models.DeliveryRaycastBeam && u.BeamActiveTicks > 0 {
			if !u.IsFiring || u.AmmoRemaining == 0 {
				u.BeamActiveTicks = 0
				continue
			}
			_, kitWireID := resolveUnitCosmeticsCached(u, &r.seats)
			r.stepRaycastBeamLocked(u, ballisticRange, kitWireID, u.CompiledPayload)
			continue
		}

		// Active burst_salvo continuation takes priority over main cooldown.
		if u.SalvoRemaining > 0 {
			if u.SalvoCooldownTicks > 0 {
				u.SalvoCooldownTicks--
				continue
			}
			if u.AmmoRemaining == 0 {
				u.SalvoRemaining = 0
				u.IsFiring = false
				continue
			}
			if u.ProjectileSpeed <= 0 {
				u.SalvoRemaining = 0
				continue
			}
			if u.AmmoRemaining > 0 && !(r.PracticeInfAmmoLocked() && u.SeatIndex == practicePlayerSeat) {
				u.AmmoRemaining--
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
			_, kitWireID := resolveUnitCosmeticsCached(u, &r.seats)
			r.spawnProjectileLocked(u, launchAngle, ballisticRange, kitWireID, u.CompiledPayload, targetID, trackingTurn)
			u.SalvoRemaining--
			if u.SalvoRemaining > 0 {
				gap := int(math.Round(u.ExtendedStats.BurstSalvoCooldown * TickRateHz))
				if gap < 1 {
					gap = 4
				}
				u.SalvoCooldownTicks = gap
			} else {
				cd := u.MaxCooldown
				if cd < 1 {
					cd = 1
				}
				u.Cooldown = cd
			}
			continue
		}

		if u.Cooldown > 0 {
			u.Cooldown--
			continue
		}
		if !u.IsFiring {
			continue
		}
		if u.ProjType == "" || u.ProjType == "none" {
			u.IsFiring = false
			continue
		}
		if u.AmmoRemaining == 0 {
			u.IsFiring = false
			continue
		}

		spec := u.CompiledPayload
		if spec.DeliveryKind != models.DeliveryHitscanLance &&
			spec.DeliveryKind != models.DeliveryRaycastBeam &&
			spec.DeliveryKind != models.DeliveryDeployableField &&
			u.ProjectileSpeed <= 0 {
			continue
		}

		cd := u.MaxCooldown
		if cd < 1 {
			cd = 1
		}
		if u.AmmoRemaining > 0 && !(r.PracticeInfAmmoLocked() && u.SeatIndex == practicePlayerSeat) {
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

		var trackingTurn float64
		var targetID string
		if u.ExtendedStats.ProjectileTrackingCapability > 0 && u.CachedTargetID != "" {
			trackingTurn = clampFloat(u.ExtendedStats.ProjectileTrackingCapability*0.03, 0, 0.12)
			targetID = u.CachedTargetID
		}
		_, kitWireID := resolveUnitCosmeticsCached(u, &r.seats)

		switch spec.DeliveryKind {
		case models.DeliveryRaycastBeam:
			r.stepRaycastBeamLocked(u, ballisticRange, kitWireID, spec)

		case models.DeliveryDeployableField:
			u.Cooldown = cd
			if u.ProjectileSpeed > 0 && spec.FieldKind != models.FieldProximityMine {
				launchAngle := u.Angle
				if u.ExtendedStats.WeaponDispersionBloom > 0 {
					maxSpread := clampFloat(u.ExtendedStats.WeaponDispersionBloom*0.05, 0, 0.35)
					launchAngle += (rand.Float64()*2.0 - 1.0) * maxSpread
				}
				r.spawnProjectileLocked(u, launchAngle, ballisticRange, kitWireID, spec, targetID, trackingTurn)
			} else {
				muzzle := UnitHitboxRadius(u) * 0.9
				dropPos := Vec2{X: u.Pos.X + math.Cos(u.Angle)*muzzle, Y: u.Pos.Y + math.Sin(u.Angle)*muzzle}
				r.PracticeRecordShotFiredLocked(u.SeatIndex)
				r.deployTacticalFieldFromSpecLocked(u.OwnerID, u.ID, u.SeatIndex, kitWireID, dropPos, u.DamagePerShot, spec, u.CryoRadius, u.CryoDuration, u.CryoSlow)
			}

		case models.DeliveryHitscanLance:
			launchAngle := u.Angle
			if u.ExtendedStats.WeaponDispersionBloom > 0 {
				maxSpread := clampFloat(u.ExtendedStats.WeaponDispersionBloom*0.05, 0, 0.35)
				launchAngle += (rand.Float64()*2.0 - 1.0) * maxSpread
			}
			u.Cooldown = cd
			r.fireHitscanLanceLocked(u, launchAngle, ballisticRange, kitWireID, spec)

		case models.DeliverySpreadFan:
			count := spec.SalvoCount
			if count < 2 {
				count = 3
			}
			if count > 12 {
				count = 12
			}
			halfSpread := 0.16
			if u.ExtendedStats.WeaponDispersionBloom > 0 {
				halfSpread = clampFloat(u.ExtendedStats.WeaponDispersionBloom*0.08, 0.06, 0.45)
			}
			stepAng := (halfSpread * 2.0) / float64(count-1)
			u.Cooldown = cd
			for i := 0; i < count; i++ {
				ang := u.Angle - halfSpread + stepAng*float64(i)
				r.spawnProjectileLocked(u, ang, ballisticRange, kitWireID, spec, targetID, trackingTurn)
			}

		case models.DeliveryBurstSalvo:
			salvoCount := spec.SalvoCount
			if salvoCount < 2 {
				salvoCount = 3
			}
			gap := int(math.Round(u.ExtendedStats.BurstSalvoCooldown * TickRateHz))
			if gap < 1 {
				gap = 4
			}
			launchAngle := u.Angle
			if u.ExtendedStats.WeaponDispersionBloom > 0 {
				maxSpread := clampFloat(u.ExtendedStats.WeaponDispersionBloom*0.05, 0, 0.35)
				launchAngle += (rand.Float64()*2.0 - 1.0) * maxSpread
			}
			r.spawnProjectileLocked(u, launchAngle, ballisticRange, kitWireID, spec, targetID, trackingTurn)
			u.SalvoRemaining = salvoCount - 1
			u.SalvoCooldownTicks = gap

		default: // DeliverySingle (and fallback for unimplemented Slice 3 deliveries)
			launchAngle := u.Angle
			if u.ExtendedStats.WeaponDispersionBloom > 0 {
				maxSpread := clampFloat(u.ExtendedStats.WeaponDispersionBloom*0.05, 0, 0.35)
				launchAngle += (rand.Float64()*2.0 - 1.0) * maxSpread
			}
			u.Cooldown = cd
			r.spawnProjectileLocked(u, launchAngle, ballisticRange, kitWireID, spec, targetID, trackingTurn)
		}
	}
}

func hasPiercedTarget(p *Projectile, seqID uint32) bool {
	if seqID == 0 {
		return false
	}
	n := int(p.PiercedCount)
	if n > len(p.PiercedIDs) {
		n = len(p.PiercedIDs)
	}
	for i := 0; i < n; i++ {
		if p.PiercedIDs[i] == seqID {
			return true
		}
	}
	return false
}

func (r *ArenaRoom) applyProjectilePayloadHitLocked(
	p *Projectile,
	t *Unit,
	impactPos Vec2,
	fromPos Vec2,
	dmg float64,
	emitFx bool,
) {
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

	spec := p.Payload
	opts := DamageOptions{
		ShieldPenetration: p.ShieldPenetration,
	}

	// Pre-damage payload modifiers (Zero hardcoding: purely driven by CompiledPayloadSpec)
	switch spec.Kind {
	case models.PayloadKineticShred:
		if spec.ArmorShredPct > 0 && spec.ArmorShredSec > 0 {
			shred := clampFloat(spec.ArmorShredPct, 0, 0.50)
			if shred > t.ArmorShredPct {
				t.ArmorShredPct = shred
			}
			ticks := int(math.Round(spec.ArmorShredSec * TickRateHz))
			if ticks > t.ArmorShredTicks {
				t.ArmorShredTicks = ticks
			}
		}
	case models.PayloadEmpDrain:
		if spec.ShieldDrainMult > 0 {
			opts.ShieldDrainMult = spec.ShieldDrainMult
		}
	case models.PayloadOverpenPierce:
		opts.ArmorHardnessBypass = spec.ArmorHardnessBypass
	}

	var shieldBroken bool
	if isResourceHealthBase(t) {
		r.applyBaseRaidDamageLocked(t, dmg, p.SeatIndex, fromPos)
	} else {
		_, shieldBroken = ApplyDamageWithOptions(t, fromPos, dmg, opts, r.tick)
	}

	// Post-damage payload effects & CombatFxEvent emission
	switch spec.Kind {
	case models.PayloadKineticShred:
		if emitFx {
			r.pushCombatFxLocked(SpacePiratesArena.CombatFxKindKineticHit, p.SeatIndex, p.CosmeticKitWireID, impactPos, Vec2{X: -p.Vel.X, Y: -p.Vel.Y})
		}
	case models.PayloadThermalBurn:
		if spec.DotDps > 0 && spec.DotDurationSec > 0 && !t.IsDestroyed {
			if spec.DotDps > t.BurnDotDps {
				t.BurnDotDps = spec.DotDps
			}
			ticks := int(math.Round(spec.DotDurationSec * TickRateHz))
			if ticks > t.BurnDotTicks {
				t.BurnDotTicks = ticks
			}
			t.BurnAttackerSeat = p.SeatIndex
			t.BurnAttackerID = p.ShooterUnitID
		}
		if emitFx {
			r.pushCombatFxLocked(SpacePiratesArena.CombatFxKindThermalHit, p.SeatIndex, p.CosmeticKitWireID, impactPos, Vec2{})
		}
	case models.PayloadEmpDrain:
		if emitFx {
			r.pushCombatFxLocked(SpacePiratesArena.CombatFxKindEmpHit, p.SeatIndex, p.CosmeticKitWireID, impactPos, Vec2{X: UnitHitboxRadius(t), Y: 0})
		}
	case models.PayloadOverpenPierce:
		if emitFx {
			r.pushCombatFxLocked(SpacePiratesArena.CombatFxKindRailgunPierce, p.SeatIndex, p.CosmeticKitWireID, fromPos, impactPos)
		}
	case models.PayloadCryoField, models.PayloadGravitonWell, models.PayloadCorrosivePool, models.PayloadNaniteCloud:
		r.deployTacticalFieldFromSpecLocked(p.OwnerID, p.ShooterUnitID, p.SeatIndex, p.CosmeticKitWireID, impactPos, p.Damage, spec, p.CryoRadius, p.CryoDuration, p.CryoSlow)
	case models.PayloadShrapnelBurst:
		if emitFx {
			r.pushCombatFxLocked(SpacePiratesArena.CombatFxKindFlakBurst, p.SeatIndex, p.CosmeticKitWireID, impactPos, Vec2{X: math.Max(48, spec.SplashRadius), Y: 0})
		}
	case models.PayloadSensorDecloak:
		if spec.DecloakSec > 0 && !t.IsDestroyed {
			t.IsStealthed = false
			until := r.tick + uint64(math.Round(spec.DecloakSec*TickRateHz))
			if until > t.DecloakedUntilTick {
				t.DecloakedUntilTick = until
			}
		}
		if emitFx {
			r.pushCombatFxLocked(SpacePiratesArena.CombatFxKindEmpHit, p.SeatIndex, p.CosmeticKitWireID, impactPos, Vec2{})
		}
	default:
		if p.ProjType == "cryo" {
			r.detonateCryoLocked(p, impactPos)
		}
		if emitFx {
			r.pushCombatFxLocked(SpacePiratesArena.CombatFxKindKineticHit, p.SeatIndex, p.CosmeticKitWireID, impactPos, Vec2{X: -p.Vel.X, Y: -p.Vel.Y})
		}
	}

	if r.IsPracticeModeLocked() {
		r.PracticeRecordDamageLocked(p.SeatIndex, t.SeatIndex, t, dmg, true)
		r.PracticeApplySurvivalClampLocked(t)
	}
	if shieldBroken {
		r.pushCombatFxLocked(SpacePiratesArena.CombatFxKindShieldBreak, p.SeatIndex, p.CosmeticKitWireID, t.Pos, Vec2{X: UnitHitboxRadius(t), Y: 0})
		if !t.IsBase {
			t.LastQuadrantBreakTick = r.tick
			r.emitSemanticTelemetryLocked(models.TriggerQuadrantShieldBroken, t.SeatIndex, t.SeatIndex != p.SeatIndex && r.seats[p.SeatIndex].Kind == SpacePiratesArena.SeatKindHuman)
		}
	}
	r.checkFlagshipCriticalTelemetryLocked(t)
}

func (r *ArenaRoom) detonateSplashLocked(p *Projectile, detPos Vec2, friendlyFire bool) {
	radius := p.Payload.SplashRadius
	if radius <= 0 {
		radius = 90.0
	}
	falloff := clampFloat(p.Payload.SplashFalloff, 0, 1)
	r.pushCombatFxLocked(SpacePiratesArena.CombatFxKindTorpedoDetonate, p.SeatIndex, p.CosmeticKitWireID, detPos, Vec2{X: radius, Y: 0})

	opts := DamageOptions{
		ShieldPenetration:   p.ShieldPenetration,
		ArmorHardnessBypass: p.Payload.ArmorHardnessBypass,
		ShieldDrainMult:     p.Payload.ShieldDrainMult,
	}

	for seatIdx := int8(0); seatIdx < MaxSeats; seatIdx++ {
		if seatIdx == p.SeatIndex || (!friendlyFire && AreSeatsAllied(&r.seats, p.SeatIndex, seatIdx)) {
			continue
		}
		for _, t := range r.unitsBySeatScratch[seatIdx] {
			if t.IsDestroyed {
				continue
			}
			rad := UnitHitboxRadius(t)
			dx := t.Pos.X - detPos.X
			dy := t.Pos.Y - detPos.Y
			maxR := radius + rad
			d2 := dx*dx + dy*dy
			if d2 > maxR*maxR {
				continue
			}
			dist := math.Sqrt(d2)
			surfDist := math.Max(0, dist-rad)
			scale := 1.0 - falloff*clampFloat(surfDist/radius, 0, 1)
			if scale < 0.15 {
				scale = 0.15
			}
			aoeDmg := p.Damage * scale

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
				r.applyBaseRaidDamageLocked(t, aoeDmg, p.SeatIndex, detPos)
			} else {
				// Quadrant resolves from detonation-to-target vector (detPos -> t.Pos).
				_, shieldBroken = ApplyDamageWithOptions(t, detPos, aoeDmg, opts, r.tick)
			}

			// Radial knockback impulse on mobile non-stationary ships.
			if !t.IsDestroyed && !t.IsBase && !t.ExtendedStats.IsStationaryAfterDeployment {
				var nx, ny float64
				if dist > 1e-4 {
					nx, ny = dx/dist, dy/dist
				} else {
					nx, ny = 1.0, 0.0
				}
				w := float64(t.WeightClass)
				if w < 1.0 {
					w = 1.0
				}
				impulse := (3.5 * scale) / w
				t.Vel.X += nx * impulse
				t.Vel.Y += ny * impulse
			}

			if r.IsPracticeModeLocked() {
				r.PracticeRecordDamageLocked(p.SeatIndex, t.SeatIndex, t, aoeDmg, true)
				r.PracticeApplySurvivalClampLocked(t)
			}
			if shieldBroken {
				r.pushCombatFxLocked(SpacePiratesArena.CombatFxKindShieldBreak, p.SeatIndex, p.CosmeticKitWireID, t.Pos, Vec2{X: rad, Y: 0})
				if !t.IsBase {
					t.LastQuadrantBreakTick = r.tick
					r.emitSemanticTelemetryLocked(models.TriggerQuadrantShieldBroken, t.SeatIndex, t.SeatIndex != p.SeatIndex && r.seats[p.SeatIndex].Kind == SpacePiratesArena.SeatKindHuman)
				}
			}
			r.checkFlagshipCriticalTelemetryLocked(t)
		}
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
			if p.Payload.Kind == models.PayloadConcussionSplash || p.Payload.Kind == models.PayloadShrapnelBurst {
				r.detonateSplashLocked(p, hitPos, friendlyFire)
			} else if isFieldDeployingPayload(p.Payload) || p.ProjType == "cryo" {
				r.deployTacticalFieldFromSpecLocked(p.OwnerID, p.ShooterUnitID, p.SeatIndex, p.CosmeticKitWireID, hitPos, p.Damage, p.Payload, p.CryoRadius, p.CryoDuration, p.CryoSlow)
			}
			continue
		}

		// Proximity fuse check for ConcussionSplash (Torpedo)
		if p.Payload.Kind == models.PayloadConcussionSplash && p.Payload.ProxTriggerRadius > 0 {
			proxTriggered := false
			proxR := p.Payload.ProxTriggerRadius
			minPX, maxPX := p.PrevPos.X-proxR, p.Pos.X+proxR
			if p.PrevPos.X > p.Pos.X {
				minPX, maxPX = p.Pos.X-proxR, p.PrevPos.X+proxR
			}
			minPY, maxPY := p.PrevPos.Y-proxR, p.Pos.Y+proxR
			if p.PrevPos.Y > p.Pos.Y {
				minPY, maxPY = p.Pos.Y-proxR, p.PrevPos.Y+proxR
			}
			for seatIdx := int8(0); seatIdx < MaxSeats && !proxTriggered; seatIdx++ {
				if seatIdx == p.SeatIndex || (!friendlyFire && AreSeatsAllied(&r.seats, p.SeatIndex, seatIdx)) {
					continue
				}
				for _, t := range r.unitsBySeatScratch[seatIdx] {
					if t.IsDestroyed {
						continue
					}
					rad := UnitHitboxRadius(t)
					if t.Pos.X+rad < minPX || t.Pos.X-rad > maxPX || t.Pos.Y+rad < minPY || t.Pos.Y-rad > maxPY {
						continue
					}
					trigR := rad + proxR
					if segmentPointDistSq(p.PrevPos, p.Pos, t.Pos) <= trigR*trigR {
						r.detonateSplashLocked(p, p.Pos, friendlyFire)
						proxTriggered = true
						break
					}
				}
			}
			if proxTriggered {
				continue
			}
		}

		consumed := false
		minX, maxX := p.PrevPos.X, p.Pos.X
		if minX > maxX {
			minX, maxX = maxX, minX
		}
		minY, maxY := p.PrevPos.Y, p.Pos.Y
		if minY > maxY {
			minY, maxY = maxY, minY
		}
		for seatIdx := int8(0); seatIdx < MaxSeats && !consumed; seatIdx++ {
			if seatIdx == p.SeatIndex || (!friendlyFire && AreSeatsAllied(&r.seats, p.SeatIndex, seatIdx)) {
				continue
			}
			for _, t := range r.unitsBySeatScratch[seatIdx] {
				if t.IsDestroyed {
					continue
				}
				if p.Payload.Kind == models.PayloadOverpenPierce && hasPiercedTarget(p, t.SeqID) {
					continue
				}
				rad := UnitHitboxRadius(t)
				if t.Pos.X+rad < minX || t.Pos.X-rad > maxX || t.Pos.Y+rad < minY || t.Pos.Y-rad > maxY {
					continue
				}
				if segmentPointDistSq(p.PrevPos, p.Pos, t.Pos) > rad*rad {
					continue
				}

				if p.Payload.Kind == models.PayloadConcussionSplash {
					r.detonateSplashLocked(p, t.Pos, friendlyFire)
					consumed = true
					break
				}

				r.applyProjectilePayloadHitLocked(p, t, t.Pos, p.PrevPos, p.Damage, true)

				if p.Payload.Kind == models.PayloadOverpenPierce && p.RemainingPierces > 0 && int(p.PiercedCount) < len(p.PiercedIDs) {
					p.PiercedIDs[p.PiercedCount] = t.SeqID
					p.PiercedCount++
					p.RemainingPierces--
					decay := clampFloat(p.Payload.PierceDamageDecay, 0, 0.9)
					p.Damage *= (1.0 - decay)
					if p.Damage < 1.0 {
						p.Damage = 1.0
					}
					continue
				}

				consumed = true
				break
			}
		}
		if consumed {
			continue
		}
		if p.Life <= 0 || p.Pos.X < -40 || p.Pos.Y < -40 || p.Pos.X > r.world.ArenaWidth+40 || p.Pos.Y > r.world.ArenaHeight+40 {
			if p.Life <= 0 {
				if p.Payload.Kind == models.PayloadConcussionSplash || p.Payload.Kind == models.PayloadShrapnelBurst {
					r.detonateSplashLocked(p, p.Pos, friendlyFire)
				} else if isFieldDeployingPayload(p.Payload) || p.ProjType == "cryo" {
					r.deployTacticalFieldFromSpecLocked(p.OwnerID, p.ShooterUnitID, p.SeatIndex, p.CosmeticKitWireID, p.Pos, p.Damage, p.Payload, p.CryoRadius, p.CryoDuration, p.CryoSlow)
				}
			}
			continue
		}
		p.JustSpawned = false
		alive = append(alive, p)
	}
	r.projectiles = alive
}

func (r *ArenaRoom) stepUnitStatusDebuffsLocked() {
	for _, u := range r.units {
		if u == nil || u.IsDestroyed {
			continue
		}
		if u.ArmorShredTicks > 0 {
			u.ArmorShredTicks--
			if u.ArmorShredTicks == 0 {
				u.ArmorShredPct = 0
			}
		}
		if u.BurnDotTicks > 0 {
			u.BurnDotTicks--
			if u.BurnDotDps > 0 {
				dmg := u.BurnDotDps / TickRateHz
				if u.BurnAttackerSeat >= 0 {
					u.LastAttackerSeat = u.BurnAttackerSeat
				}
				if u.BurnAttackerID != "" {
					u.LastAttackerID = u.BurnAttackerID
				}
				if isResourceHealthBase(u) {
					r.applyBaseRaidDamageLocked(u, dmg, u.BurnAttackerSeat, u.Pos)
				} else {
					ApplyDamageWithOptions(u, u.Pos, dmg, DamageOptions{ShieldPenetration: 1.0}, r.tick)
				}
				if r.IsPracticeModeLocked() {
					r.PracticeRecordDamageLocked(u.BurnAttackerSeat, u.SeatIndex, u, dmg, false)
					r.PracticeApplySurvivalClampLocked(u)
				}
				r.checkFlagshipCriticalTelemetryLocked(u)
			}
			if u.BurnDotTicks == 0 {
				u.BurnDotDps = 0
			}
		}
	}
}

func isFieldDeployingPayload(spec models.CompiledPayloadSpec) bool {
	if spec.DeliveryKind == models.DeliveryDeployableField {
		return true
	}
	switch spec.Kind {
	case models.PayloadCryoField, models.PayloadGravitonWell, models.PayloadCorrosivePool, models.PayloadNaniteCloud:
		return true
	default:
		return false
	}
}

func (r *ArenaRoom) detonateCryoLocked(p *Projectile, pos Vec2) {
	r.deployTacticalFieldFromSpecLocked(p.OwnerID, p.ShooterUnitID, p.SeatIndex, p.CosmeticKitWireID, pos, p.Damage, p.Payload, p.CryoRadius, p.CryoDuration, p.CryoSlow)
}

func (r *ArenaRoom) stepTacticalFieldsLocked() {
	if r.world == nil || len(r.world.Fields) == 0 {
		return
	}
	mode := r.activeGameModeLocked()
	rules := r.effectiveRulesLocked(mode)
	friendlyFire := rules.FriendlyFireEnabled
	sharedAlliedHealing := rules.SharedAlliedHealing
	baseDmgMult := r.config.Ruleset.Tuning.CryoBaseDamageMult

	for _, f := range r.world.Fields {
		if f == nil || f.RemainingTicks == 0 {
			continue
		}
		rSq := f.Radius * f.Radius

		switch f.Kind {
		case SpacePiratesArena.FieldKindNaniteCloud:
			// Allied hull + ablative heal
			healPerTick := f.Strength / TickRateHz
			if healPerTick <= 0 {
				continue
			}
			for seatIdx := int8(0); seatIdx < MaxSeats; seatIdx++ {
				if seatIdx != f.SeatIndex && (!sharedAlliedHealing || !AreSeatsAllied(&r.seats, f.SeatIndex, seatIdx)) {
					continue
				}
				for _, u := range r.unitsBySeatScratch[seatIdx] {
					if u.IsDestroyed || u.IsBase {
						continue
					}
					dx := u.Pos.X - f.Pos.X
					dy := u.Pos.Y - f.Pos.Y
					if dx*dx+dy*dy <= rSq {
						applyUnitHeal(u, healPerTick, math.Inf(1))
						if u.ExtendedStats.AblativePlatingDurability > 0 && u.AblativeRemaining < u.ExtendedStats.AblativePlatingDurability {
							u.AblativeRemaining = math.Min(u.ExtendedStats.AblativePlatingDurability, u.AblativeRemaining+healPerTick*0.5)
						}
					}
				}
			}

		case SpacePiratesArena.FieldKindProximityMine:
			// Arms after 1s (ArmedAfterTicks == 0 / Flags & 1 != 0); detonates on hostile entry
			if f.ArmedAfterTicks > 0 || (f.Flags&1) == 0 {
				continue
			}
			triggered := false
			for seatIdx := int8(0); seatIdx < MaxSeats && !triggered; seatIdx++ {
				if seatIdx == f.SeatIndex || (!friendlyFire && AreSeatsAllied(&r.seats, f.SeatIndex, seatIdx)) {
					continue
				}
				for _, u := range r.unitsBySeatScratch[seatIdx] {
					if u.IsDestroyed {
						continue
					}
					trigR := f.Radius + UnitHitboxRadius(u)
					dx := u.Pos.X - f.Pos.X
					dy := u.Pos.Y - f.Pos.Y
					if dx*dx+dy*dy <= trigR*trigR {
						triggered = true
						break
					}
				}
			}
			if triggered {
				var synth Projectile
				synth.OwnerID = f.OwnerID
				synth.ShooterUnitID = f.ShooterUnitID
				synth.SeatIndex = f.SeatIndex
				synth.Damage = f.Strength
				synth.Payload = models.CompiledPayloadSpec{
					Kind:          models.PayloadConcussionSplash,
					SplashRadius:  f.Radius * 1.35,
					SplashFalloff: 0.4,
				}
				r.detonateSplashLocked(&synth, f.Pos, friendlyFire)
				f.RemainingTicks = 0
			}

		default:
			// Hostile fields: Cryo, Graviton, PlasmaBurn, EmpStatic
			for seatIdx := int8(0); seatIdx < MaxSeats; seatIdx++ {
				if seatIdx == f.SeatIndex || (!friendlyFire && AreSeatsAllied(&r.seats, f.SeatIndex, seatIdx)) {
					continue
				}
				for _, u := range r.unitsBySeatScratch[seatIdx] {
					if u.IsDestroyed {
						continue
					}
					dx := u.Pos.X - f.Pos.X
					dy := u.Pos.Y - f.Pos.Y
					d2 := dx*dx + dy*dy
					if d2 > rSq {
						continue
					}

					switch f.Kind {
					case SpacePiratesArena.FieldKindCryo:
						if f.DamagePerTick <= 0 {
							continue
						}
						dmg := f.DamagePerTick
						if u.IsBase {
							dmg *= baseDmgMult
						}
						u.LastAttackerSeat = f.SeatIndex
						if isResourceHealthBase(u) {
							r.applyBaseRaidDamageLocked(u, dmg, f.SeatIndex, f.Pos)
						} else {
							ApplyDamage(u, f.Pos, dmg, r.tick)
						}
						if r.IsPracticeModeLocked() {
							r.PracticeRecordDamageLocked(f.SeatIndex, u.SeatIndex, u, dmg, false)
							r.PracticeApplySurvivalClampLocked(u)
						}
						r.checkFlagshipCriticalTelemetryLocked(u)

					case SpacePiratesArena.FieldKindGraviton:
						// Inward pull force on mobile ships + core DoT
						if !u.IsBase && !u.ExtendedStats.IsStationaryAfterDeployment && d2 > 4.0 {
							dist := math.Sqrt(d2)
							w := float64(u.WeightClass)
							if w < 1.0 {
								w = 1.0
							}
							pull := (f.Strength * (1.0 - 0.5*(dist/f.Radius))) / w
							u.Vel.X -= (dx / dist) * pull
							u.Vel.Y -= (dy / dist) * pull
						}
						if f.DamagePerTick > 0 {
							u.LastAttackerSeat = f.SeatIndex
							if isResourceHealthBase(u) {
								r.applyBaseRaidDamageLocked(u, f.DamagePerTick, f.SeatIndex, f.Pos)
							} else {
								ApplyDamage(u, f.Pos, f.DamagePerTick, r.tick)
							}
							if r.IsPracticeModeLocked() {
								r.PracticeRecordDamageLocked(f.SeatIndex, u.SeatIndex, u, f.DamagePerTick, false)
								r.PracticeApplySurvivalClampLocked(u)
							}
							r.checkFlagshipCriticalTelemetryLocked(u)
						}

					case SpacePiratesArena.FieldKindPlasmaBurn:
						// Ablative plating melt + hull/shield DoT
						if f.DamagePerTick <= 0 {
							continue
						}
						if u.AblativeRemaining > 0 {
							u.AblativeRemaining = math.Max(0, u.AblativeRemaining-f.DamagePerTick*2.0)
						}
						u.LastAttackerSeat = f.SeatIndex
						if isResourceHealthBase(u) {
							r.applyBaseRaidDamageLocked(u, f.DamagePerTick, f.SeatIndex, f.Pos)
						} else {
							ApplyDamage(u, f.Pos, f.DamagePerTick, r.tick)
						}
						if r.IsPracticeModeLocked() {
							r.PracticeRecordDamageLocked(f.SeatIndex, u.SeatIndex, u, f.DamagePerTick, false)
							r.PracticeApplySurvivalClampLocked(u)
						}
						r.checkFlagshipCriticalTelemetryLocked(u)

					case SpacePiratesArena.FieldKindEmpStatic:
						// Periodic 6Hz shield drain
						if r.tick%10 != 0 {
							continue
						}
						drain := f.Strength
						if drain > 0 {
							if u.UnifiedVitals {
								u.UnifiedShield = math.Max(0, u.UnifiedShield-drain)
							} else {
								u.Shields.Front = math.Max(0, u.Shields.Front-drain*0.5)
								u.Shields.Rear = math.Max(0, u.Shields.Rear-drain*0.5)
								u.Shields.Port = math.Max(0, u.Shields.Port-drain*0.5)
								u.Shields.Starboard = math.Max(0, u.Shields.Starboard-drain*0.5)
							}
							u.LastDamagedTick = r.tick
						}
					}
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
				} else if !r.IsPracticeModeLocked() && modeRules.FlagshipLossDefersToBase && s.BaseAlive {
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
		} else if !u.IsBase && modeRules.FreeUnitRespawnSec > 0 && u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
			s := &r.seats[u.SeatIndex]
			if !s.Eliminated {
				respawnAt := r.tick + uint64(modeRules.FreeUnitRespawnSec)*TickRateHz
				spawnOrigin := s.SpawnPos
				if !s.HasSpawnPos {
					tuning := models.NormalizeSPATuningConfig(r.config.Ruleset.Tuning)
					spawnOrigin = r.world.SeatAnchor(u.SeatIndex, tuning.CornerBaseMargin)
				}
				if modeRules.FreeRespawnGranularity == "whole_squad" && u.SquadID > 0 {
					anyLiving := false
					for otherID, other := range r.units {
						if otherID == id || other == nil || other.IsDestroyed || other.IsBase {
							continue
						}
						if other.SeatIndex == u.SeatIndex && other.SquadID == u.SquadID {
							anyLiving = true
							break
						}
					}
					alreadyQueued := false
					if !anyLiving {
						for _, pending := range s.PendingUnitRespawns {
							if pending.SquadID == u.SquadID {
								alreadyQueued = true
								break
							}
						}
					}
					if !anyLiving && !alreadyQueued && (modeRules.FreeRespawnMaxLives == 0 || s.RemainingLives > 0) {
						if modeRules.FreeRespawnMaxLives > 0 {
							s.RemainingLives--
						}
						if tpl := s.SquadTemplates[u.SquadID]; len(tpl) > 0 {
							for _, entry := range tpl {
								entry.RespawnAtTick = respawnAt
								if entry.SpawnPos == (Vec2{}) {
									entry.SpawnPos = spawnOrigin
								}
								s.PendingUnitRespawns = append(s.PendingUnitRespawns, entry)
							}
						} else {
							s.PendingUnitRespawns = append(s.PendingUnitRespawns, PendingModeRespawn{
								RespawnAtTick:     respawnAt,
								UnitClass:         u.UnitType,
								PilotID:           u.Brain.PilotID,
								SquadID:           u.SquadID,
								BattalionID:       u.BattalionID,
								DockID:            u.DockID,
								IsLeader:          u.IsSquadLeader,
								Formation:         u.Formation,
								Doctrine:          u.Doctrine,
								DoctrineTargetRef: u.DoctrineTargetRef,
								SlotOffset:        u.SlotOffset,
								WasManualControl:  u.ManualControl,
								SpawnPos:          spawnOrigin,
							})
						}
					}
				} else if modeRules.FreeRespawnMaxLives == 0 || s.RemainingLives > 0 {
					if modeRules.FreeRespawnMaxLives > 0 {
						s.RemainingLives--
					}
					s.PendingUnitRespawns = append(s.PendingUnitRespawns, PendingModeRespawn{
						RespawnAtTick:     respawnAt,
						UnitClass:         u.UnitType,
						PilotID:           u.Brain.PilotID,
						SquadID:           u.SquadID,
						BattalionID:       u.BattalionID,
						DockID:            u.DockID,
						IsLeader:          u.IsSquadLeader,
						Formation:         u.Formation,
						Doctrine:          u.Doctrine,
						DoctrineTargetRef: u.DoctrineTargetRef,
						SlotOffset:        u.SlotOffset,
						WasManualControl:  u.ManualControl,
						SpawnPos:          spawnOrigin,
					})
				}
			}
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
