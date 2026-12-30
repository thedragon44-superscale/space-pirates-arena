package spacePiratesArena

import (
	"math"

	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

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
