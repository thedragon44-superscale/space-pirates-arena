package spacePiratesArena

import (
	"math"
	"sort"

	"space-pirates-arena-server/internal/models"
)

// CountLivingAdmiralAuxiliaries returns the number of surviving auxiliary ships owned by admiralPilotID
// on seatIdx. Auxiliaries persist across Command Ship death and count toward cap across respawns.
func CountLivingAdmiralAuxiliaries(units map[string]*Unit, seatIdx int8, admiralPilotID int) int {
	if admiralPilotID <= 0 {
		return 0
	}
	count := 0
	for _, u := range units {
		if u == nil || u.IsDestroyed || u.IsBase {
			continue
		}
		if u.SeatIndex == seatIdx && u.OwnerAdmiralPilotID == admiralPilotID {
			count++
		}
	}
	return count
}

// EffectiveAdmiralAuxCap returns the Admiral's total auxiliary capacity (base + active perks).
func EffectiveAdmiralAuxCap(admiral *Unit) int {
	if admiral == nil || !admiral.Brain.IsAdmiralTier || !admiral.IsCommandShip {
		return 0
	}
	total := admiral.Brain.CommandShipAuxCap + int(math.Round(admiral.Brain.AuxCapAdd))
	if total < 0 {
		return 0
	}
	return total
}

// DeployAdmiralAuxiliaryLocked spawns one persistent auxiliary unit for an Admiral piloting a Command Ship,
// respecting the Admiral's CommandShipAuxCap across Command Ship respawns.
func (r *ArenaRoom) DeployAdmiralAuxiliaryLocked(admiral *Unit) *Unit {
	if admiral == nil || admiral.IsDestroyed || !admiral.IsCommandShip || !admiral.Brain.IsAdmiralTier {
		return nil
	}
	if admiral.Brain.PilotID <= 0 || admiral.Brain.CommandShipAuxUnitClass == "" {
		return nil
	}
	auxCap := EffectiveAdmiralAuxCap(admiral)
	if auxCap <= 0 {
		return nil
	}
	livingAux := CountLivingAdmiralAuxiliaries(r.units, admiral.SeatIndex, admiral.Brain.PilotID)
	if livingAux >= auxCap {
		return nil
	}

	auxClass := admiral.Brain.CommandShipAuxUnitClass
	cfg, ok := r.config.Units[auxClass]
	if !ok || !cfg.IsEnabled || cfg.IsBase {
		return nil
	}

	angleOffset := admiral.Angle + float64(livingAux+1)*0.9
	spawnDist := math.Max(68.0, UnitHitboxRadius(admiral)+34.0)
	spawnPos := Vec2{
		X: clampFloat(admiral.Pos.X+math.Cos(angleOffset)*spawnDist, 40, r.world.ArenaWidth-40),
		Y: clampFloat(admiral.Pos.Y+math.Sin(angleOffset)*spawnDist, 40, r.world.ArenaHeight-40),
	}

	// SquadID = 0 so auxiliary persists independently when the Command Ship is destroyed
	aux := r.spawnUnitLocked(admiral.SeatIndex, auxClass, spawnPos, 0, admiral.BattalionID, false, "", "", 0)
	if aux == nil {
		return nil
	}
	aux.OwnerAdmiralPilotID = admiral.Brain.PilotID
	aux.CosmeticResolved = false
	HydrateSoloEnsignBrain(aux, &r.config.PilotCatalog, admiral.Brain.AuxHPMult)
	resolveUnitCosmeticsCached(aux, &r.seats)
	return aux
}

// StepPilotSkills advances all active pilot skill timers and triggers deterministically in the 60Hz loop.
func (r *ArenaRoom) StepPilotSkills() {
	// 1. Restore any unit whose live stats were temporarily modified by skills last tick,
	//    reset per-tick temp accumulators, and tick passive hull regen perks.
	skillEmitters := r.skillEmittersScratch[:0]
	for _, u := range r.units {
		if u == nil || u.IsDestroyed || u.IsBase {
			continue
		}
		if u.Brain.ActiveSkillModDirty {
			restoreUnitFromSnapshot(u, &u.BakedBase)
			clampAndSyncUnitVitals(u, false)
			u.Brain.ActiveSkillModDirty = false
		}
		u.Brain.TempDamageTakenMult = 0
		u.Brain.BypassShieldRegenDelay = false

		if u.Brain.Hydrated && u.Brain.HullRegenAdd > 0 && u.HullBase > 0 {
			addUniformHull(u, u.Brain.HullRegenAdd/TickRateHz)
		}
		if u.Brain.Hydrated && u.Skills.Count > 0 {
			skillEmitters = append(skillEmitters, u)
		}
	}
	r.skillEmittersScratch = skillEmitters

	// Deterministic SeqID ordering guarantees identical outcomes when multiple skills apply ModOpSet/ModOpBool
	if len(skillEmitters) > 1 {
		sort.Slice(skillEmitters, func(i, j int) bool {
			return skillEmitters[i].SeqID < skillEmitters[j].SeqID
		})
	}

	// Collect units triggering deployAuxiliary to avoid mutating r.units map during iteration
	var pendingAuxSpawns []*Unit

	// 2. Step skill cooldowns, active durations, and new triggers
	for _, u := range skillEmitters {
		for i := 0; i < u.Skills.Count; i++ {
			sk := &u.Skills.Slots[i]
			if sk.CooldownRemaining > 0 {
				sk.CooldownRemaining--
			}
			if sk.ActiveTicksRemaining > 0 {
				sk.ActiveTicksRemaining--
				r.applyActiveSkillTickLocked(u, sk)
			}

			if sk.CooldownRemaining > 0 {
				continue
			}
			// PreferredUnitClass gate: pilot skills activate ONLY when flying their PreferredUnitClass.
			if !u.Brain.PreferredClassMatched {
				continue
			}
			if !r.shouldTriggerPilotSkillLocked(u, sk) {
				continue
			}

			// Trigger skill
			sk.HasTriggered = true
			sk.LastTriggerTick = r.tick
			sk.CooldownRemaining = sk.CooldownTicks
			if sk.HasDeployAux {
				pendingAuxSpawns = append(pendingAuxSpawns, u)
			}
			if sk.DurationTicks > 0 {
				// Apply tick 1 immediately and schedule remaining (DurationTicks - 1) ticks
				// so a DurationTicks skill executes for exact DurationTicks total ticks.
				sk.ActiveTicksRemaining = sk.DurationTicks - 1
				r.applyActiveSkillTickLocked(u, sk)
			} else {
				r.applyInstantSkillEffectLocked(u, sk)
			}
		}
	}

	// 3. Clamp/sync all units that received temporary skill stat modifications this tick
	for _, u := range r.units {
		if u == nil || u.IsDestroyed || u.IsBase || !u.Brain.ActiveSkillModDirty {
			continue
		}
		clampUnitTuningBounds(u)
		clampAndSyncUnitVitals(u, false)
	}

	for _, adm := range pendingAuxSpawns {
		r.DeployAdmiralAuxiliaryLocked(adm)
	}
}

const skillTelemetryWindowTicks = 15

func withinTelemetryWindow(evTick, lastTriggerTick, nowTick uint64) bool {
	return evTick > 0 && evTick > lastTriggerTick && nowTick <= evTick+skillTelemetryWindowTicks
}

func (r *ArenaRoom) shouldTriggerPilotSkillLocked(u *Unit, sk *ActivePilotSkill) bool {
	switch sk.TriggerType {
	// --- Group 1: Unit & Squad State Triggers (9) ---
	case "on_cooldown":
		if sk.HasDeployAux {
			return u.IsCommandShip && u.Brain.IsAdmiralTier &&
				CountLivingAdmiralAuxiliaries(r.units, u.SeatIndex, u.Brain.PilotID) < EffectiveAdmiralAuxCap(u)
		}
		return true
	case "on_spawn":
		return !sk.HasTriggered
	case "on_low_shield":
		return u.ShieldBase > 0 && averageShieldRatio(u) <= sk.ThresholdPct
	case "on_low_hull":
		return u.HullBase > 0 && math.Min(averageHullRatio(u), minHullRatio(u)) <= sk.ThresholdPct
	case "on_ally_low_hp":
		for _, ally := range r.units {
			if ally == nil || ally.IsDestroyed || ally.IsBase || ally.SeatIndex != u.SeatIndex {
				continue
			}
			if u.SquadID > 0 && ally.SquadID != u.SquadID {
				continue
			}
			if math.Min(averageHullRatio(ally), minHullRatio(ally)) <= sk.ThresholdPct {
				return true
			}
		}
		return false
	case "on_enemy_in_range":
		if u.IsFiring || u.CachedTargetID != "" {
			return true
		}
		checkRange := math.Max(u.ProjectileRange, u.ExtendedStats.SensorRange)
		if checkRange <= 0 {
			checkRange = 360.0
		}
		rSq := checkRange * checkRange
		for _, other := range r.units {
			if other == nil || other.IsDestroyed || AreSeatsAllied(&r.seats, u.SeatIndex, other.SeatIndex) || other.IsStealthed {
				continue
			}
			dx, dy := other.Pos.X-u.Pos.X, other.Pos.Y-u.Pos.Y
			if dx*dx+dy*dy <= rSq {
				return true
			}
		}
		return false
	case "on_squad_engaged":
		if u.IsFiring || u.CachedTargetID != "" {
			return true
		}
		if u.SquadID > 0 {
			for _, ally := range r.units {
				if ally == nil || ally.IsDestroyed || ally.IsBase || ally.SeatIndex != u.SeatIndex || ally.SquadID != u.SquadID {
					continue
				}
				if ally.IsFiring || ally.CachedTargetID != "" {
					return true
				}
			}
		}
		return false
	case "on_kill":
		return withinTelemetryWindow(u.LastKillTick, sk.LastTriggerTick, r.tick)
	case "on_cargo_full":
		return u.IsHarvester && u.CargoCapacity > 0 && u.CargoHeld >= u.CargoCapacity

	// --- Group 2: Authoritative spa_room.go Telemetry Event Triggers (10) ---
	case "on_quadrant_shield_broken":
		if withinTelemetryWindow(u.LastQuadrantBreakTick, sk.LastTriggerTick, r.tick) {
			return true
		}
		if u.SquadID > 0 {
			for _, ally := range r.units {
				if ally == nil || ally.IsDestroyed || ally.IsBase || ally.SeatIndex != u.SeatIndex || ally.SquadID != u.SquadID {
					continue
				}
				if withinTelemetryWindow(ally.LastQuadrantBreakTick, sk.LastTriggerTick, r.tick) {
					return true
				}
			}
		}
		return false
	case "on_base_under_attack":
		if u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
			return withinTelemetryWindow(r.seats[u.SeatIndex].TelemetryTicks.BaseUnderAttackTick, sk.LastTriggerTick, r.tick)
		}
		return false
	case "on_flagship_hull_critical", "on_flagship_threatened":
		if u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
			if withinTelemetryWindow(r.seats[u.SeatIndex].TelemetryTicks.FlagshipHullCritTick, sk.LastTriggerTick, r.tick) {
				return true
			}
		}
		// Fallback for standalone unit tests without room telemetry ticks
		thresh := sk.ThresholdPct
		if thresh <= 0 {
			thresh = 0.35
		}
		return u.IsCommandShip && u.HullBase > 0 && math.Min(averageHullRatio(u), minHullRatio(u)) <= thresh
	case "on_docking_under_fire":
		if u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
			return withinTelemetryWindow(r.seats[u.SeatIndex].TelemetryTicks.DockingUnderFireTick, sk.LastTriggerTick, r.tick)
		}
		return false
	case "on_harvester_wiped":
		if u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
			return withinTelemetryWindow(r.seats[u.SeatIndex].TelemetryTicks.HarvesterWipedTick, sk.LastTriggerTick, r.tick)
		}
		return false
	case "on_cargo_delivered":
		if u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
			return withinTelemetryWindow(r.seats[u.SeatIndex].TelemetryTicks.CargoDeliveredTick, sk.LastTriggerTick, r.tick)
		}
		return false
	case "on_cargo_stolen":
		if u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
			return withinTelemetryWindow(r.seats[u.SeatIndex].TelemetryTicks.CargoStolenTick, sk.LastTriggerTick, r.tick)
		}
		return false
	case "on_cargo_dropped":
		if u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
			return withinTelemetryWindow(r.seats[u.SeatIndex].TelemetryTicks.CargoDroppedTick, sk.LastTriggerTick, r.tick)
		}
		return false
	case "on_first_5w_deployed":
		if u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
			return withinTelemetryWindow(r.seats[u.SeatIndex].TelemetryTicks.First5WDeployedTick, sk.LastTriggerTick, r.tick)
		}
		return false
	case "on_resource_milestone":
		if u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
			return withinTelemetryWindow(r.seats[u.SeatIndex].TelemetryTicks.ResourceMilestoneTick, sk.LastTriggerTick, r.tick)
		}
		return false
	default:
		return false
	}
}

func (r *ArenaRoom) forEachSkillTargetLocked(src *Unit, sk *ActivePilotSkill, fn func(target *Unit)) {
	switch sk.ScopeType {
	case "self":
		fn(src)
	case "squad":
		for _, u := range r.units {
			if u == nil || u.IsDestroyed || u.IsBase || u.SeatIndex != src.SeatIndex {
				continue
			}
			if src.SquadID > 0 && u.SquadID != src.SquadID {
				continue
			}
			fn(u)
		}
	case "radius_allies", "battalion":
		rSq := sk.Radius * sk.Radius
		for _, u := range r.units {
			if u == nil || u.IsDestroyed || u.IsBase || u.SeatIndex != src.SeatIndex {
				continue
			}
			if sk.ScopeType == "battalion" && src.BattalionID > 0 && u.BattalionID != src.BattalionID {
				continue
			}
			if sk.Radius > 0 {
				dx, dy := u.Pos.X-src.Pos.X, u.Pos.Y-src.Pos.Y
				if dx*dx+dy*dy > rSq {
					continue
				}
			}
			fn(u)
		}
	case "command_auxiliaries":
		if src.Brain.PilotID <= 0 {
			return
		}
		for _, u := range r.units {
			if u == nil || u.IsDestroyed || u.IsBase || u.SeatIndex != src.SeatIndex {
				continue
			}
			if u.OwnerAdmiralPilotID == src.Brain.PilotID {
				fn(u)
			}
		}
	case "radius_enemies":
		rad := sk.Radius
		if rad <= 0 {
			rad = 240.0
		}
		rSq := rad * rad
		for _, u := range r.units {
			if u == nil || u.IsDestroyed || isResourceHealthBase(u) || AreSeatsAllied(&r.seats, src.SeatIndex, u.SeatIndex) {
				continue
			}
			dx, dy := u.Pos.X-src.Pos.X, u.Pos.Y-src.Pos.Y
			if dx*dx+dy*dy <= rSq {
				fn(u)
			}
		}
	case "single_target":
		if src.CachedTargetID == "" {
			return
		}
		target := r.units[src.CachedTargetID]
		if target == nil || target.IsDestroyed || isResourceHealthBase(target) || AreSeatsAllied(&r.seats, src.SeatIndex, target.SeatIndex) {
			return
		}
		if sk.Radius > 0 {
			dx, dy := target.Pos.X-src.Pos.X, target.Pos.Y-src.Pos.Y
			if dx*dx+dy*dy > sk.Radius*sk.Radius {
				return
			}
		}
		fn(target)
	}
}

func (r *ArenaRoom) applyActiveSkillTickLocked(src *Unit, sk *ActivePilotSkill) {
	if sk.ModCount == 0 {
		return
	}
	durationTicks := math.Max(1.0, float64(sk.DurationTicks))
	r.forEachSkillTargetLocked(src, sk, func(target *Unit) {
		if target.BakedBase.HullBase <= 0 && target.HullBase > 0 {
			CaptureChassisBase(target)
		}
		for i := 0; i < sk.ModCount; i++ {
			m := sk.Modifiers[i]
			switch m.VarKey {
			case "special.deployAuxiliary", "maxAmmo":
				// deployAuxiliary handled once on trigger; maxAmmo is instant/passive only (never stacks per-tick)
			case "special.damageTakenMult":
				target.Brain.TempDamageTakenMult += m.Value
			case "special.hullRegenAdd":
				addUniformHull(target, m.Value/TickRateHz)
			case "special.shieldBurstPct":
				if target.ShieldBase > 0 {
					addUniformShield(target, (target.ShieldBase*m.Value)/durationTicks)
				}
			case "special.hullRepairPct":
				if target.HullBase > 0 {
					addUniformHull(target, (target.HullBase*m.Value)/durationTicks)
				}
			default:
				if applyUnitStatModifierToUnit(target, &target.BakedBase, m) {
					target.Brain.ActiveSkillModDirty = true
					// Positive shieldRegenRate skill buffs (e.g. Command Rally Beacon) bypass out-of-combat
					// ShieldRegenDelaySec so allies actively regenerate shields during combat engagements.
					if m.VarKey == "shieldRegenRate" && m.Value > 0 && (m.Op == models.ModOpFlat || m.Op == models.ModOpPercent || m.Op == models.ModOpSet) {
						target.Brain.BypassShieldRegenDelay = true
					}
				}
			}
		}
	})
}

func (r *ArenaRoom) applyInstantSkillEffectLocked(src *Unit, sk *ActivePilotSkill) {
	if sk.ModCount == 0 {
		return
	}
	r.forEachSkillTargetLocked(src, sk, func(target *Unit) {
		for i := 0; i < sk.ModCount; i++ {
			m := sk.Modifiers[i]
			switch m.VarKey {
			case "special.shieldBurstPct":
				if target.ShieldBase > 0 {
					addUniformShield(target, target.ShieldBase*m.Value)
				}
			case "special.hullRepairPct":
				if target.HullBase > 0 {
					addUniformHull(target, target.HullBase*m.Value)
				}
			case "maxAmmo":
				if target.AmmoRemaining >= 0 {
					applyIntMod(&target.AmmoRemaining, target.BakedBase.MaxAmmo, m)
					if target.AmmoRemaining < 0 {
						target.AmmoRemaining = 0
					}
				}
			}
		}
	})
}

func hydrateUnitSkills(u *Unit, pilot models.PilotProfile, catalog *models.PilotCatalogSnapshot, cdrPct float64) {
	u.Skills.Count = 0
	cdrScale := math.Max(0.25, 1.0-cdrPct)
	for _, skillID := range pilot.SkillIDs {
		if u.Skills.Count >= MaxPilotRuntimeSkills {
			break
		}
		sk, ok := catalog.SkillsByID[skillID]
		if !ok || !sk.IsEnabled {
			continue
		}
		cdTicks := int(math.Round(sk.CooldownSec * TickRateHz * cdrScale))
		if cdTicks < 1 {
			cdTicks = 1
		}
		slot := ActivePilotSkill{
			SkillID:       sk.SkillID,
			TriggerType:   sk.TriggerType,
			ScopeType:     sk.ScopeType,
			ThresholdPct:  sk.ThresholdPct,
			Radius:        sk.Radius,
			DurationTicks: int(math.Round(sk.DurationSec * TickRateHz)),
			CooldownTicks: cdTicks,
		}
		mods := resolvedSkillModifiers(sk)
		for _, m := range mods {
			if slot.ModCount >= MaxSkillModifiers {
				break
			}
			slot.Modifiers[slot.ModCount] = m
			slot.ModCount++
			if m.VarKey == "special.deployAuxiliary" {
				slot.HasDeployAux = true
			}
		}
		u.Skills.Slots[u.Skills.Count] = slot
		u.Skills.Count++
	}
}

func updateSkillCooldownCaps(u *Unit, pilot models.PilotProfile, catalog *models.PilotCatalogSnapshot, cdrPct float64) {
	cdrScale := math.Max(0.25, 1.0-cdrPct)
	for i := 0; i < u.Skills.Count; i++ {
		sk, ok := catalog.SkillsByID[u.Skills.Slots[i].SkillID]
		if !ok {
			continue
		}
		cdTicks := int(math.Round(sk.CooldownSec * TickRateHz * cdrScale))
		if cdTicks < 1 {
			cdTicks = 1
		}
		u.Skills.Slots[i].CooldownTicks = cdTicks
		if u.Skills.Slots[i].CooldownRemaining > cdTicks {
			u.Skills.Slots[i].CooldownRemaining = cdTicks
		}
	}
}

func addUniformShield(u *Unit, amount float64) {
	if amount <= 0 || u.ShieldBase <= 0 {
		return
	}
	if u.UnifiedVitals {
		u.UnifiedShield = math.Min(u.ShieldBase, u.UnifiedShield+amount)
		return
	}
	u.Shields.Front = math.Min(u.ShieldBase, u.Shields.Front+amount)
	u.Shields.Rear = math.Min(u.ShieldBase, u.Shields.Rear+amount)
	u.Shields.Port = math.Min(u.ShieldBase, u.Shields.Port+amount)
	u.Shields.Starboard = math.Min(u.ShieldBase, u.Shields.Starboard+amount)
}

func addUniformHull(u *Unit, amount float64) {
	if amount <= 0 || u.HullBase <= 0 {
		return
	}
	if u.UnifiedVitals {
		u.UnifiedHull = math.Min(u.HullBase, u.UnifiedHull+amount)
		return
	}
	u.Hull.Front = math.Min(u.HullBase, u.Hull.Front+amount)
	u.Hull.Rear = math.Min(u.HullBase, u.Hull.Rear+amount)
	u.Hull.Port = math.Min(u.HullBase, u.Hull.Port+amount)
	u.Hull.Starboard = math.Min(u.HullBase, u.Hull.Starboard+amount)
}
