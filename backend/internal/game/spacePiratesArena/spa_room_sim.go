package spacePiratesArena

import (
	"fmt"
	"math"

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
