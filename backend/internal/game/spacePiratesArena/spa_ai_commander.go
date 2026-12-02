package spacePiratesArena

import (
	"math"
	"math/rand"

	"space-pirates-arena-server/internal/db"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

// effectiveDeployProfile returns the seat's authored AI Commander DeployProfile,
// scaled by DB-configured AIDifficulty interval multipliers, or synthesizes a balanced fallback.
func (r *ArenaRoom) effectiveDeployProfile(seat *Seat) models.AIDeployProfile {
	tuning := models.NormalizeSPATuningConfig(r.config.Ruleset.Tuning)
	diffMult := tuning.TacticianIntervalMult
	switch seat.AIDifficulty {
	case SpacePiratesArena.AIDifficultyRecruit:
		diffMult = tuning.RecruitIntervalMult
	case SpacePiratesArena.AIDifficultyCorsair:
		diffMult = tuning.CorsairIntervalMult
	}
	if seat.AIDeployProfile != nil {
		prof := models.NormalizeAIDeployProfile(*seat.AIDeployProfile)
		prof.DecisionIntervalSec = math.Max(0.25, math.Min(15.0, prof.DecisionIntervalSec*diffMult))
		return prof
	}
	prof := models.DefaultAIDeployProfile()
	switch seat.AIDifficulty {
	case SpacePiratesArena.AIDifficultyRecruit:
		prof.DecisionIntervalSec = 2.3 * diffMult
		prof.MinHarvesters = 1
		prof.MaxHarvesters = 2
		prof.DeployTempo = "swarm_stream"
	case SpacePiratesArena.AIDifficultyCorsair:
		prof.DecisionIntervalSec = 0.85 * diffMult
		prof.MinHarvesters = 2
		prof.MaxHarvesters = 4
		prof.DeployTempo = "adaptive"
		prof.LeaderSuppressionPct = 65
	default: // Tactician
		prof.DecisionIntervalSec = 1.4 * diffMult
		prof.MinHarvesters = 2
		prof.MaxHarvesters = 3
		prof.DeployTempo = "adaptive"
	}
	return models.NormalizeAIDeployProfile(prof)
}

// stepAICommanders executes strategic deployment decisions for all AI-controlled seats.
// 100% fair economy: AI commanders spend strictly from seat.ResourceCurrent and respect MaxActiveUnitsPerSeat.
func (r *ArenaRoom) stepAICommanders() {
	for i := 0; i < MaxSeats; i++ {
		seat := &r.seats[i]
		if !seat.Occupied || seat.Kind != SpacePiratesArena.SeatKindAI || seat.Eliminated {
			continue
		}
		if r.tick < seat.NextAIDecision || seat.DeployCooldown > 0 {
			continue
		}

		profile := r.effectiveDeployProfile(seat)
		interval := uint64(math.Round(profile.DecisionIntervalSec * TickRateHz))
		if interval < 15 {
			interval = 15
		}
		seat.NextAIDecision = r.tick + interval

		r.decideAIDeploy(int8(i), profile)
	}
}

func (r *ArenaRoom) decideAIDeploy(seatIdx int8, profile models.AIDeployProfile) {
	seat := &r.seats[seatIdx]
	activeShips, activeHarvesters := r.countSeatUnits(seatIdx)
	maxShips := r.config.Ruleset.MaxActiveUnitsPerSeat
	if activeShips >= maxShips {
		return
	}

	tuning := models.NormalizeSPATuningConfig(r.config.Ruleset.Tuning)
	elapsedTicks := uint64(0)
	if r.tick > r.matchStartTick {
		elapsedTicks = r.tick - r.matchStartTick
	}
	inOpening := elapsedTicks < uint64(tuning.OpeningWindowSec)*TickRateHz

	// 1. Assess own Corner Base threat (recent damage OR vitals below BaseDefenseTriggerPct)
	baseUnderAttack := false
	if base := r.units[seat.BaseUnitID]; base != nil && !base.IsDestroyed {
		if r.tick > 0 && r.tick <= base.LastDamagedTick+4*TickRateHz {
			baseUnderAttack = true
		} else if profile.BaseDefenseTriggerPct > 0 {
			maxVitals := base.ShieldBase + base.HullBase
			if maxVitals > 0 {
				curPct := ((base.UnifiedShield + base.UnifiedHull) / maxVitals) * 100.0
				if curPct < float64(profile.BaseDefenseTriggerPct) {
					baseUnderAttack = true
				}
			}
		}
	}

	// 2. Assess rival leader approaching capital victory threshold
	rivalNearVictory := false
	if r.config.Ruleset.EnableCapitalVictory && profile.LeaderSuppressionPct > 0 {
		thresh := float64(profile.LeaderSuppressionPct) / 100.0
		for i := 0; i < MaxSeats; i++ {
			if int8(i) == seatIdx {
				continue
			}
			other := &r.seats[i]
			if other.Occupied && !other.Eliminated && other.ResourceMax > 0 {
				if float64(other.ResourceCurrent) >= float64(other.ResourceMax)*thresh {
					rivalNearVictory = true
					break
				}
			}
		}
	}

	// 3. Capital-goal clinch hold: stop spending near the finish line if base is safe and harvesters are working
	minHoldHarvesters := profile.MinHarvesters
	if minHoldHarvesters < 1 {
		minHoldHarvesters = 1
	}
	if r.config.Ruleset.EnableCapitalVictory && !baseUnderAttack && activeHarvesters >= minHoldHarvesters && seat.ResourceMax > 0 {
		pct := float64(seat.ResourceCurrent) / float64(seat.ResourceMax)
		if pct >= tuning.CapitalClinchHoldPct {
			return
		}
	}

	// 4. Urgent Base Defense override (ignores emergency reserve)
	if baseUnderAttack {
		if r.tryDeploySquadByProfile(seatIdx, profile, "escort_harvesters", "skirmish_seek", 0) {
			return
		}
		if combatCls := r.pickAffordableCombatUnit(seatIdx, 0); combatCls != "" {
			r.deployIndividualUnitLocked(seatIdx, combatCls)
		}
		return
	}

	// 5. Minimum Harvester Guardrail (may dip into emergency reserve to prevent bankruptcy)
	minHarv := profile.MinHarvesters
	if inOpening && profile.OpeningDoctrine == "eco_boom" {
		minHarv = profile.MaxHarvesters
	}
	if activeHarvesters < minHarv {
		if harvCls := r.pickAffordableHarvester(seatIdx, 0); harvCls != "" {
			if r.deployIndividualUnitLocked(seatIdx, harvCls) {
				return
			}
		}
	}

	// 6. Opening Doctrine (first 45s)
	if inOpening {
		switch profile.OpeningDoctrine {
		case "early_raider":
			if r.tryDeploySquadByProfile(seatIdx, profile, "raid_harvesters", "skirmish_seek", 0) {
				return
			}
			if combatCls := r.pickAffordableCombatUnit(seatIdx, 0); combatCls != "" {
				if r.deployIndividualUnitLocked(seatIdx, combatCls) {
					return
				}
			}
		case "eco_boom":
			if activeHarvesters < profile.MaxHarvesters {
				if harvCls := r.pickAffordableHarvester(seatIdx, 0); harvCls != "" {
					if r.deployIndividualUnitLocked(seatIdx, harvCls) {
						return
					}
				}
			}
		}
	}

	// 7. Opportunistic Cargo Steal Priority
	if profile.CargoStealPriority && len(r.world.CargoDrops) > 0 && activeHarvesters < profile.MaxHarvesters {
		if harvCls := r.pickAffordableHarvester(seatIdx, 0); harvCls != "" {
			if r.deployIndividualUnitLocked(seatIdx, harvCls) {
				return
			}
		}
	}

	// 8. Leader Suppression Priority
	reserve := profile.EmergencyReserveDollars
	if activeHarvesters >= profile.MaxHarvesters {
		reserve = reserve / 2
	}
	if rivalNearVictory {
		if r.tryDeploySquadByProfile(seatIdx, profile, "raid_harvesters", "assault_base", 0) {
			return
		}
		if combatCls := r.pickAffordableCombatUnit(seatIdx, 0); combatCls != "" {
			if r.deployIndividualUnitLocked(seatIdx, combatCls) {
				return
			}
		}
	}

	// 9. Scale Economy up to MaxHarvesters when above reserve
	if activeHarvesters < profile.MaxHarvesters && seat.ResourceCurrent > reserve {
		if harvCls := r.pickAffordableHarvester(seatIdx, reserve); harvCls != "" {
			if r.deployIndividualUnitLocked(seatIdx, harvCls) {
				return
			}
		}
	}

	// 10. Macro Combat Spending by DeployTempo
	if seat.ResourceCurrent <= reserve {
		return
	}

	prefDoc, fallDoc := "skirmish_seek", "assault_base"
	if activeShips < 8 {
		prefDoc, fallDoc = "raid_harvesters", "escort_harvesters"
	}

	switch profile.DeployTempo {
	case "wave_hoarder":
		// Hold capital until a full squad can be deployed; fall back to single ships if no squad can fit
		if len(seat.Loadout.Squads) > 0 {
			if r.tryDeploySquadByProfile(seatIdx, profile, prefDoc, fallDoc, reserve) {
				return
			}
			canFitAnySquad := false
			for _, sq := range seat.Loadout.Squads {
				if activeShips+len(sq.Units) <= maxShips {
					canFitAnySquad = true
					break
				}
			}
			if canFitAnySquad {
				return
			}
		}
		if combatCls := r.pickAffordableCombatUnit(seatIdx, reserve); combatCls != "" {
			r.deployIndividualUnitLocked(seatIdx, combatCls)
		}

	case "swarm_stream":
		// Spend immediately: cheap squads or continuous stream of individual combat ships
		if combatCls := r.pickAffordableCombatUnit(seatIdx, reserve); combatCls != "" && (len(seat.Loadout.Squads) == 0 || rand.Float64() < 0.55) {
			if r.deployIndividualUnitLocked(seatIdx, combatCls) {
				return
			}
		}
		r.tryDeploySquadByProfile(seatIdx, profile, prefDoc, fallDoc, reserve)

	default: // "adaptive"
		if r.tryDeploySquadByProfile(seatIdx, profile, prefDoc, fallDoc, reserve) {
			return
		}
		if activeShips < 6 {
			if combatCls := r.pickAffordableCombatUnit(seatIdx, reserve); combatCls != "" {
				r.deployIndividualUnitLocked(seatIdx, combatCls)
			}
		}
	}
}

func (r *ArenaRoom) pickAffordableHarvester(seatIdx int8, reserve int32) string {
	seat := &r.seats[seatIdx]
	spendable := seat.ResourceCurrent - reserve
	if spendable <= 0 {
		return ""
	}
	best := ""
	bestCost := int32(math.MaxInt32)

	preferRich := spendable >= 500
	if preferRich {
		bestCost = -1
	}

	for _, cls := range seat.Loadout.IndividualUnits {
		cfg, ok := r.config.Units[cls]
		if !ok || !cfg.IsEnabled || !cfg.IsHarvester || cfg.ResourceCost > spendable {
			continue
		}
		if preferRich {
			if cfg.ResourceCost > bestCost {
				bestCost = cfg.ResourceCost
				best = cls
			}
		} else {
			if cfg.ResourceCost < bestCost {
				bestCost = cfg.ResourceCost
				best = cls
			}
		}
	}
	return best
}

func (r *ArenaRoom) pickAffordableCombatUnit(seatIdx int8, reserve int32) string {
	seat := &r.seats[seatIdx]
	spendable := seat.ResourceCurrent - reserve
	if spendable <= 0 {
		return ""
	}
	best := ""
	var bestCost int32 = -1
	for _, cls := range seat.Loadout.IndividualUnits {
		cfg, ok := r.config.Units[cls]
		if !ok || !cfg.IsEnabled || cfg.IsBase || cfg.IsHarvester {
			continue
		}
		if cfg.ResourceCost <= spendable && cfg.ResourceCost > bestCost {
			bestCost = cfg.ResourceCost
			best = cls
		}
	}
	return best
}

func (r *ArenaRoom) tryDeploySquadByProfile(
	seatIdx int8,
	profile models.AIDeployProfile,
	preferredDoctrine, fallbackDoctrine string,
	reserve int32,
) bool {
	seat := &r.seats[seatIdx]
	if len(seat.Loadout.Squads) == 0 {
		return false
	}
	activeShips, _ := r.countSeatUnits(seatIdx)
	maxShips := r.config.Ruleset.MaxActiveUnitsPerSeat
	spendable := seat.ResourceCurrent - reserve
	if spendable <= 0 {
		return false
	}

	isAffordable := func(sq models.SPASquadComp) bool {
		if activeShips+len(sq.Units) > maxShips {
			return false
		}
		cost, ok := db.ComputeSPASquadCost(sq, r.config.Units, r.config.Ruleset.SquadCostMultiplier)
		return ok && cost <= spendable
	}

	switch profile.SquadRotation {
	case "sequential":
		n := len(seat.Loadout.Squads)
		for offset := 0; offset < n; offset++ {
			idx := (seat.AISquadCursor + offset) % n
			sq := seat.Loadout.Squads[idx]
			if isAffordable(sq) {
				if r.deploySquadLocked(seatIdx, sq.ID) {
					seat.AISquadCursor = (idx + 1) % n
					return true
				}
			}
		}
		return false

	case "weighted_random":
		eligible := make([]models.SPASquadComp, 0, len(seat.Loadout.Squads))
		for _, sq := range seat.Loadout.Squads {
			if isAffordable(sq) {
				eligible = append(eligible, sq)
			}
		}
		if len(eligible) == 0 {
			return false
		}
		chosen := eligible[rand.Intn(len(eligible))]
		return r.deploySquadLocked(seatIdx, chosen.ID)

	default: // "situational"
		for _, doc := range []string{preferredDoctrine, fallbackDoctrine, ""} {
			for _, sq := range seat.Loadout.Squads {
				if doc != "" && sq.Doctrine != doc {
					continue
				}
				if isAffordable(sq) {
					return r.deploySquadLocked(seatIdx, sq.ID)
				}
			}
		}
		return false
	}
}
