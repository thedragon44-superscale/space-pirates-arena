package spacePiratesArena

import (
	"fmt"
	"math"
	"math/rand"

	"space-pirates-arena-server/internal/game/envphysics"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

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
	modeRules := r.effectiveRulesLocked(r.activeGameModeLocked())
	friendlyFire := modeRules.FriendlyFireEnabled
	sharedAlliedHealing := modeRules.SharedAlliedHealing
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
		isAlliedSeat := seatIdx == u.SeatIndex || (sharedAlliedHealing && AreSeatsAllied(&r.seats, u.SeatIndex, seatIdx))
		switch spec.TargetTeam {
		case models.TargetAllied:
			if !isAlliedSeat {
				continue
			}
		case models.TargetBoth:
			if !isAlliedSeat && (seatIdx == u.SeatIndex || (!friendlyFire && AreSeatsAllied(&r.seats, u.SeatIndex, seatIdx))) {
				continue
			}
		default:
			if seatIdx == u.SeatIndex || (!friendlyFire && AreSeatsAllied(&r.seats, u.SeatIndex, seatIdx)) {
				continue
			}
		}
		for _, t := range r.unitsBySeatScratch[seatIdx] {
			if t.IsDestroyed {
				continue
			}
			if spec.TargetTeam == models.TargetAllied || (spec.TargetTeam == models.TargetBoth && isAlliedSeat) {
				if t.ID == u.ID {
					continue
				}
				if t.IsBase {
					if isMobileFlagship(t) {
						if !spec.CanHealFlagships {
							continue
						}
					} else if !spec.CanHealBases || t.IsResourceHealth {
						continue
					}
				}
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
	healAmt := spec.HealPerHit
	if healAmt <= 0 {
		healAmt = u.DamagePerShot
	}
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
		isAlliedHeal := spec.TargetTeam == models.TargetAllied ||
			(spec.TargetTeam == models.TargetBoth && (h.unit.SeatIndex == u.SeatIndex || (sharedAlliedHealing && AreSeatsAllied(&r.seats, u.SeatIndex, h.unit.SeatIndex))))
		if isAlliedHeal {
			applyUnitHeal(h.unit, healAmt, math.Inf(1))
			if spec.Kind == models.PayloadNaniteCloud {
				r.deployTacticalFieldFromSpecLocked(u.OwnerID, u.ID, u.SeatIndex, kitWireID, h.pos, healAmt, spec, u.CryoRadius, u.CryoDuration, u.CryoSlow)
			}
		} else {
			synthProj.Damage = dmg
			r.applyProjectilePayloadHitLocked(&synthProj, h.unit, h.pos, start, dmg, false)
		}
		applied++
		finalEnd = h.pos
		if applied < maxTargets {
			dmg *= (1.0 - decay)
			if dmg < 1.0 {
				dmg = 1.0
			}
			healAmt *= (1.0 - decay)
			if healAmt < 1.0 {
				healAmt = 1.0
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
	modeRules := r.effectiveRulesLocked(r.activeGameModeLocked())
	friendlyFire := modeRules.FriendlyFireEnabled
	sharedAlliedHealing := modeRules.SharedAlliedHealing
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
			isAlliedSeat := seatIdx == u.SeatIndex || (sharedAlliedHealing && AreSeatsAllied(&r.seats, u.SeatIndex, seatIdx))
			switch spec.TargetTeam {
			case models.TargetAllied:
				if !isAlliedSeat {
					continue
				}
			case models.TargetBoth:
				if !isAlliedSeat && (seatIdx == u.SeatIndex || (!friendlyFire && AreSeatsAllied(&r.seats, u.SeatIndex, seatIdx))) {
					continue
				}
			default:
				if seatIdx == u.SeatIndex || (!friendlyFire && AreSeatsAllied(&r.seats, u.SeatIndex, seatIdx)) {
					continue
				}
			}
			for _, t := range r.unitsBySeatScratch[seatIdx] {
				if t.IsDestroyed {
					continue
				}
				if spec.TargetTeam == models.TargetAllied || (spec.TargetTeam == models.TargetBoth && isAlliedSeat) {
					if t.ID == u.ID {
						continue
					}
					if t.IsBase {
						if isMobileFlagship(t) {
							if !spec.CanHealFlagships {
								continue
							}
						} else if !spec.CanHealBases || t.IsResourceHealth {
							continue
						}
					}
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

	// Tick beam damage/heal every 6 sim ticks (10Hz)
	if u.BeamActiveTicks%6 == 1 {
		if spec.SupplyCostPerShot > 0 && u.RepairSupplyMax > 0 {
			if u.RepairSupply < spec.SupplyCostPerShot {
				u.BeamActiveTicks = 0
				u.IsFiring = false
				return
			}
			u.RepairSupply = math.Max(0, u.RepairSupply-spec.SupplyCostPerShot)
		}
		if bestTarget != nil {
			isAlliedHeal := spec.TargetTeam == models.TargetAllied ||
				(spec.TargetTeam == models.TargetBoth && (bestTarget.SeatIndex == u.SeatIndex || (sharedAlliedHealing && AreSeatsAllied(&r.seats, u.SeatIndex, bestTarget.SeatIndex))))
			if isAlliedHeal {
				healBase := spec.HealPerHit
				if healBase <= 0 {
					healBase = u.DamagePerShot
				}
				r.PracticeRecordShotFiredLocked(u.SeatIndex)
				applyUnitHeal(bestTarget, healBase*rampMult, math.Inf(1))
			} else {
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
		}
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
			if !u.IsFiring || u.AmmoRemaining == 0 || (u.CompiledPayload.SupplyCostPerShot > 0 && u.RepairSupplyMax > 0 && u.RepairSupply < u.CompiledPayload.SupplyCostPerShot) {
				u.BeamActiveTicks = 0
				if u.CompiledPayload.SupplyCostPerShot > 0 && u.RepairSupplyMax > 0 && u.RepairSupply < u.CompiledPayload.SupplyCostPerShot {
					u.IsFiring = false
				}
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
			if u.CompiledPayload.SupplyCostPerShot > 0 && u.RepairSupplyMax > 0 {
				if u.RepairSupply < u.CompiledPayload.SupplyCostPerShot {
					u.SalvoRemaining = 0
					u.IsFiring = false
					continue
				}
				u.RepairSupply = math.Max(0, u.RepairSupply-u.CompiledPayload.SupplyCostPerShot)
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
			if u.ExtendedStats.ProjectileTrackingCapability > 0 {
				boundTarget := u.CachedTargetID
				if u.CompiledPayload.TargetTeam == models.TargetAllied {
					boundTarget = u.RepairTargetID
				}
				if boundTarget != "" {
					trackingTurn = clampFloat(u.ExtendedStats.ProjectileTrackingCapability*0.03, 0, 0.12)
					targetID = boundTarget
				}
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
		if spec.SupplyCostPerShot > 0 && u.RepairSupplyMax > 0 {
			if u.RepairSupply < spec.SupplyCostPerShot {
				u.IsFiring = false
				continue
			}
		}
		if spec.DeliveryKind != models.DeliveryHitscanLance &&
			spec.DeliveryKind != models.DeliveryRaycastBeam &&
			spec.DeliveryKind != models.DeliveryDeployableField &&
			u.ProjectileSpeed <= 0 {
			continue
		}
		if spec.SupplyCostPerShot > 0 && u.RepairSupplyMax > 0 && spec.DeliveryKind != models.DeliveryRaycastBeam {
			u.RepairSupply = math.Max(0, u.RepairSupply-spec.SupplyCostPerShot)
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
		if u.ExtendedStats.ProjectileTrackingCapability > 0 {
			boundTarget := u.CachedTargetID
			if spec.TargetTeam == models.TargetAllied {
				boundTarget = u.RepairTargetID
			}
			if boundTarget != "" {
				trackingTurn = clampFloat(u.ExtendedStats.ProjectileTrackingCapability*0.03, 0, 0.12)
				targetID = boundTarget
			}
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
			if salvoCount > 12 {
				salvoCount = 12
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
