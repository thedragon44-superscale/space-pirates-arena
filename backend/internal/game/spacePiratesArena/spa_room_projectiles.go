package spacePiratesArena

import (
	"math"

	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

func canProjectileHitUnit(
	p *Projectile,
	t *Unit,
	seats *[MaxSeats]Seat,
	friendlyFire bool,
	sharedAlliedHealing bool,
) (isHealHit bool, canHit bool) {
	if p == nil || t == nil || t.IsDestroyed {
		return false, false
	}
	switch p.Payload.TargetTeam {
	case models.TargetAllied:
		if t.ID == p.ShooterUnitID {
			return false, false
		}
		if t.SeatIndex == p.SeatIndex || (sharedAlliedHealing && AreSeatsAllied(seats, p.SeatIndex, t.SeatIndex)) {
			if t.IsBase {
				if isMobileFlagship(t) {
					if !p.Payload.CanHealFlagships {
						return false, false
					}
				} else if !p.Payload.CanHealBases || t.IsResourceHealth {
					return false, false
				}
			}
			return true, true
		}
		// Enemy unit: never heal. Pass through or fizzle silently with 0 damage / 0 heal.
		if p.Payload.PassThroughEnemies {
			return false, false
		}
		return false, true

	case models.TargetBoth:
		if t.ID == p.ShooterUnitID {
			return false, false
		}
		if t.SeatIndex == p.SeatIndex || (sharedAlliedHealing && AreSeatsAllied(seats, p.SeatIndex, t.SeatIndex)) {
			if t.IsBase {
				if isMobileFlagship(t) {
					if !p.Payload.CanHealFlagships {
						return false, false
					}
				} else if !p.Payload.CanHealBases || t.IsResourceHealth {
					return false, false
				}
			}
			return true, true
		}
		if t.SeatIndex == p.SeatIndex || (!friendlyFire && AreSeatsAllied(seats, p.SeatIndex, t.SeatIndex)) {
			return false, false
		}
		return false, true

	default: // models.TargetHostile
		if t.SeatIndex == p.SeatIndex || (!friendlyFire && AreSeatsAllied(seats, p.SeatIndex, t.SeatIndex)) {
			return false, false
		}
		return false, true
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
			attackerHuman := p.SeatIndex >= 0 && int(p.SeatIndex) < MaxSeats && r.seats[p.SeatIndex].Kind == SpacePiratesArena.SeatKindHuman
			r.emitSemanticTelemetryLocked(models.TriggerQuadrantShieldBroken, t.SeatIndex, t.SeatIndex != p.SeatIndex && attackerHuman)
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
					attackerHuman := p.SeatIndex >= 0 && int(p.SeatIndex) < MaxSeats && r.seats[p.SeatIndex].Kind == SpacePiratesArena.SeatKindHuman
			r.emitSemanticTelemetryLocked(models.TriggerQuadrantShieldBroken, t.SeatIndex, t.SeatIndex != p.SeatIndex && attackerHuman)
				}
			}
			r.checkFlagshipCriticalTelemetryLocked(t)
		}
	}
}

func (r *ArenaRoom) stepProjectilesLocked() {
	modeRules := r.effectiveRulesLocked(r.activeGameModeLocked())
	friendlyFire := modeRules.FriendlyFireEnabled
	sharedAlliedHealing := modeRules.SharedAlliedHealing
	alive := r.projectiles[:0]
	for _, p := range r.projectiles {
		if p.TrackingTurnRate > 0 && p.TargetUnitID != "" {
			if tgt, ok := r.units[p.TargetUnitID]; ok && !tgt.IsDestroyed {
				canTrack := false
				switch p.Payload.TargetTeam {
				case models.TargetAllied:
					canTrack = tgt.ID != p.ShooterUnitID &&
						(tgt.SeatIndex == p.SeatIndex || (sharedAlliedHealing && AreSeatsAllied(&r.seats, p.SeatIndex, tgt.SeatIndex)))
				case models.TargetBoth:
					isAlly := tgt.ID != p.ShooterUnitID &&
						(tgt.SeatIndex == p.SeatIndex || (sharedAlliedHealing && AreSeatsAllied(&r.seats, p.SeatIndex, tgt.SeatIndex)))
					isEnemy := !tgt.IsStealthed && tgt.SeatIndex != p.SeatIndex && (friendlyFire || !AreSeatsAllied(&r.seats, p.SeatIndex, tgt.SeatIndex))
					canTrack = isAlly || isEnemy
				default:
					canTrack = !tgt.IsStealthed && tgt.SeatIndex != p.SeatIndex && (friendlyFire || !AreSeatsAllied(&r.seats, p.SeatIndex, tgt.SeatIndex))
				}
				if canTrack {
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
			if p.Payload.TargetTeam == models.TargetHostile {
				if seatIdx == p.SeatIndex || (!friendlyFire && AreSeatsAllied(&r.seats, p.SeatIndex, seatIdx)) {
					continue
				}
			} else if p.Payload.TargetTeam == models.TargetAllied && p.Payload.PassThroughEnemies {
				if seatIdx != p.SeatIndex && (!sharedAlliedHealing || !AreSeatsAllied(&r.seats, p.SeatIndex, seatIdx)) {
					continue
				}
			}
			for _, t := range r.unitsBySeatScratch[seatIdx] {
				if t.IsDestroyed {
					continue
				}
				isHealHit, canHit := canProjectileHitUnit(p, t, &r.seats, friendlyFire, sharedAlliedHealing)
				if !canHit {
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

				if isHealHit {
					healAmt := p.Payload.HealPerHit
					if healAmt <= 0 {
						healAmt = p.Damage
					}
					applyUnitHeal(t, healAmt, math.Inf(1))
					if p.Payload.Kind == models.PayloadNaniteCloud {
						r.deployTacticalFieldFromSpecLocked(p.OwnerID, p.ShooterUnitID, p.SeatIndex, p.CosmeticKitWireID, t.Pos, p.Damage, p.Payload, p.CryoRadius, p.CryoDuration, p.CryoSlow)
					} else {
						r.pushCombatFxLocked(SpacePiratesArena.CombatFxKindKineticHit, p.SeatIndex, p.CosmeticKitWireID, t.Pos, Vec2{X: -p.Vel.X, Y: -p.Vel.Y})
					}
					consumed = true
					break
				}
				if p.Payload.TargetTeam == models.TargetAllied {
					// Enemy contact with PassThroughEnemies=false: consume silently with 0 damage & 0 heal.
					consumed = true
					break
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
