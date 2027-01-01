package spacePiratesArena

import (
	"math"

	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/models"
)

func (r *ArenaRoom) matchesDoctrinePref(sq models.SPASquadComp, pref string) bool {
	if pref == "" {
		return true
	}
	roles := r.resolveSquadPilotRoles(sq)
	if roles[pref] {
		return true
	}
	// Legacy direct match fallback when sq.Doctrine explicitly encodes a target
	doc, refPtr := models.NormalizeSPASquadDoctrine(sq.Doctrine, sq.DoctrineTargetRef)
	ref := ""
	if refPtr != nil {
		ref = *refPtr
	}
	if pref == "flagship:ally" {
		return doc == "flagship" && ref == "ally"
	}
	if pref == "flagship:enemy" {
		return doc == "flagship" && ref == "enemy"
	}
	if pref == "base:ally" {
		return doc == "base" && ref == "ally"
	}
	if pref == "base:enemy" {
		return doc == "base" && ref == "enemy"
	}
	return doc == pref
}

func (r *ArenaRoom) isSquadReadyForAI(seat *Seat, sq models.SPASquadComp, activeShips, capLimit int, spendable int32) bool {
	if sq.ID < 1 || sq.ID > 8 || len(sq.Units) == 0 {
		return false
	}
	if r.tick < seat.AISquadReadyTick[sq.ID-1] {
		return false
	}
	if activeShips+len(sq.Units) > capLimit {
		return false
	}
	if !r.isSquadValidForAIDeploy(seat.SeatIndex, sq) {
		return false
	}
	rules := r.effectiveRulesLocked(r.activeGameModeLocked())
	if rules.MaxTotalUnitsDeployedPerSeat > 0 && seat.TotalUnitsDeployed+len(sq.Units) > rules.MaxTotalUnitsDeployedPerSeat {
		return false
	}
	if rules.MaxTotalSquadsDeployedPerSeat > 0 && seat.TotalSquadsDeployed+1 > rules.MaxTotalSquadsDeployedPerSeat {
		return false
	}
	if rules.FreeDeployEnabled {
		return true
	}
	cost, ok := db.ComputeSPASquadCost(sq, r.config.Units, r.effectiveSquadCostMultiplierLocked())
	return ok && cost <= spendable
}

func (r *ArenaRoom) deployAISquadLocked(seatIdx int8, sq models.SPASquadComp, profile models.AIDeployProfile) bool {
	if r.squadHasHarvester(sq) && !r.squadHarvestersMatchActiveNodes(sq, r.activeResourceNodeHarvesterClasses()) {
		return false
	}
	if !r.deploySquadLocked(seatIdx, sq.ID) {
		return false
	}
	if sq.ID >= 1 && sq.ID <= 8 {
		cdSec := profile.SquadCooldownsSec[sq.ID-1]
		if cdSec > 0 {
			r.seats[seatIdx].AISquadReadyTick[sq.ID-1] = r.tick + uint64(math.Round(cdSec*TickRateHz))
		}
	}
	return true
}

func (r *ArenaRoom) tryDeployExplicitSquad(
	seatIdx int8,
	squadID int,
	profile models.AIDeployProfile,
	activeShips, capLimit int,
	reserve int32,
	activeHarvClasses map[string]bool,
) bool {
	if squadID < 1 || squadID > 8 {
		return false
	}
	seat := &r.seats[seatIdx]
	freeDeploy := r.effectiveRulesLocked(r.activeGameModeLocked()).FreeDeployEnabled
	spendable := seat.ResourceCurrent - reserve
	if !freeDeploy && spendable <= 0 {
		return false
	}
	sq, ok := r.findSeatSquadByID(seat, squadID)
	if !ok {
		return false
	}
	if !r.squadHarvestersMatchActiveNodes(sq, activeHarvClasses) {
		return false
	}
	if !r.isSquadReadyForAI(seat, sq, activeShips, capLimit, spendable) {
		return false
	}
	return r.deployAISquadLocked(seatIdx, sq, profile)
}

// tryDeployEconomySquad deploys a harvester-bearing squad whose harvesters match active in-bounds
// resource nodes (explicit EconomySquadID first, else best matching harvester squad).
func (r *ArenaRoom) tryDeployEconomySquad(
	seatIdx int8,
	profile models.AIDeployProfile,
	activeShips, capLimit int,
	reserve int32,
	activeHarvClasses map[string]bool,
) bool {
	if profile.EconomySquadID > 0 {
		if r.tryDeployExplicitSquad(seatIdx, profile.EconomySquadID, profile, activeShips, capLimit, reserve, activeHarvClasses) {
			return true
		}
	}
	seat := &r.seats[seatIdx]
	freeDeploy := r.effectiveRulesLocked(r.activeGameModeLocked()).FreeDeployEnabled
	spendable := seat.ResourceCurrent - reserve
	if !freeDeploy && spendable <= 0 {
		return false
	}
	preferRich := spendable >= 500
	var chosen *models.SPASquadComp
	bestCost := int32(math.MaxInt32)
	if preferRich {
		bestCost = -1
	}
	for i := range seat.Loadout.Squads {
		sq := seat.Loadout.Squads[i]
		if !r.squadHasHarvester(sq) {
			continue
		}
		if !r.squadHarvestersMatchActiveNodes(sq, activeHarvClasses) {
			continue
		}
		if !r.isSquadReadyForAI(seat, sq, activeShips, capLimit, spendable) {
			continue
		}
		cost, _ := db.ComputeSPASquadCost(sq, r.config.Units, r.effectiveSquadCostMultiplierLocked())
		if preferRich {
			if cost > bestCost {
				bestCost = cost
				sqCopy := sq
				chosen = &sqCopy
			}
		} else {
			if cost < bestCost {
				bestCost = cost
				sqCopy := sq
				chosen = &sqCopy
			}
		}
	}
	if chosen == nil {
		return false
	}
	return r.deployAISquadLocked(seatIdx, *chosen, profile)
}

func unitVitalsRatio(u *Unit) float64 {
	if u == nil {
		return 1.0
	}
	maxVitals := u.ShieldBase + u.HullBase
	if maxVitals <= 0 {
		return 1.0
	}
	curShield := u.UnifiedShield
	curHull := u.UnifiedHull
	if !u.UnifiedVitals {
		curShield = averageShieldRatio(u) * u.ShieldBase
		curHull = averageHullRatio(u) * u.HullBase
	}
	return (curShield + curHull) / maxVitals
}

func (r *ArenaRoom) decideAIDeploy(seatIdx int8, profile models.AIDeployProfile) {
	if !r.canDeployLocked(seatIdx) {
		return
	}
	seat := &r.seats[seatIdx]
	if len(seat.Loadout.Squads) == 0 {
		return
	}
	activeShips, activeHarvesters := r.countSeatUnits(seatIdx)
	maxShips := r.effectiveMaxUnitsLocked()
	if activeShips >= maxShips {
		return
	}

	targetMaxShips := int(math.Round(float64(maxShips) * float64(profile.FleetCapTargetPct) / 100.0))
	if targetMaxShips < 1 {
		targetMaxShips = 1
	}
	if targetMaxShips > maxShips {
		targetMaxShips = maxShips
	}

	tuning := models.NormalizeSPATuningConfig(r.config.Ruleset.Tuning)
	elapsedTicks := uint64(0)
	if r.tick > r.matchStartTick {
		elapsedTicks = r.tick - r.matchStartTick
	}
	openingSec := tuning.OpeningWindowSec
	if profile.OpeningWindowSec > 0 {
		openingSec = profile.OpeningWindowSec
	}
	inOpening := openingSec > 0 && elapsedTicks < uint64(openingSec)*TickRateHz

	// 1. Assess own Base / Flagship threat (recent damage OR non-resource-health vitals below BaseDefenseTriggerPct)
	baseUnderAttack := false
	if base := r.units[seat.BaseUnitID]; base != nil && !base.IsDestroyed {
		if base.LastDamagedTick > 0 && r.tick <= base.LastDamagedTick+4*TickRateHz {
			baseUnderAttack = true
		} else if !isResourceHealthBase(base) && profile.BaseDefenseTriggerPct > 0 {
			if unitVitalsRatio(base)*100.0 < float64(profile.BaseDefenseTriggerPct) {
				baseUnderAttack = true
			}
		}
	}
	if !baseUnderAttack && seat.FlagshipUnitID != "" && seat.FlagshipUnitID != seat.BaseUnitID {
		if flag := r.units[seat.FlagshipUnitID]; flag != nil && !flag.IsDestroyed {
			if flag.LastDamagedTick > 0 && r.tick <= flag.LastDamagedTick+4*TickRateHz {
				baseUnderAttack = true
			} else if profile.BaseDefenseTriggerPct > 0 {
				if unitVitalsRatio(flag)*100.0 < float64(profile.BaseDefenseTriggerPct) {
					baseUnderAttack = true
				}
			}
		}
	}

	capVictory := r.effectiveWinConditionsLocked(r.activeGameModeLocked()).EnableCapitalVictory

	// 2. Assess rival leader approaching capital victory threshold
	rivalNearVictory := false
	if capVictory && profile.LeaderSuppressionPct > 0 {
		thresh := float64(profile.LeaderSuppressionPct) / 100.0
		for i := 0; i < MaxSeats; i++ {
			if AreSeatsAllied(&r.seats, seatIdx, int8(i)) {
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
	if capVictory && !baseUnderAttack && activeHarvesters >= minHoldHarvesters && seat.ResourceMax > 0 && profile.CapitalClinchHoldPct < 100 {
		holdThresh := tuning.CapitalClinchHoldPct
		if profile.CapitalClinchHoldPct >= 50 {
			holdThresh = float64(profile.CapitalClinchHoldPct) / 100.0
		}
		pct := float64(seat.ResourceCurrent) / float64(seat.ResourceMax)
		if pct >= holdThresh {
			return
		}
	}

	// Only deploy harvesters when matching in-bounds resource nodes or live cargo drops exist.
	activeHarvClasses := r.activeResourceNodeHarvesterClasses()

	// 4. Urgent Base Defense override (ignores emergency reserve and FleetCapTargetPct; uses full maxShips)
	if baseUnderAttack {
		if r.tryDeployExplicitSquad(seatIdx, profile.DefenseSquadID, profile, activeShips, maxShips, 0, activeHarvClasses) {
			return
		}
		r.tryDeploySquadByProfile(seatIdx, profile, "flagship:ally", "nearest_threat", 0, activeShips, maxShips, true, activeHarvClasses)
		return
	}

	// 5. Scripted Opening Build Sequence (ordered first 1..6 squad deploys — skips unconfigured,
	// oversized, map/compatibility-invalid, or unmatched harvester docks so the queue never deadlocks)
	minHarv := profile.MinHarvesters
	if inOpening && profile.OpeningDoctrine == "eco_boom" {
		minHarv = profile.MaxHarvesters
	}
	passiveIncome := r.effectiveRulesLocked(r.activeGameModeLocked()).PassiveCapitalPerSec

	if inOpening && seat.AIOpeningIndex < len(profile.OpeningSequence) {
		wantedID := profile.OpeningSequence[seat.AIOpeningIndex]
		sq, exists := r.findSeatSquadByID(seat, wantedID)
		if !exists || activeShips+len(sq.Units) > maxShips || !r.isSquadValidForAIDeploy(seatIdx, sq) || !r.squadHarvestersMatchActiveNodes(sq, activeHarvClasses) {
			seat.AIOpeningIndex++
		} else {
			if r.isSquadReadyForAI(seat, sq, activeShips, maxShips, seat.ResourceCurrent) {
				if r.deployAISquadLocked(seatIdx, sq, profile) {
					seat.AIOpeningIndex++
				}
				return
			}
			// Prevent economy deadlock: if the scripted squad is unaffordable, has no harvesters,
			// we have fewer than minHarv active harvesters, and passive income is 0, fall through
			// to the Min Harvester Guardrail instead of stalling the whole opening window.
			sqCost, costOK := db.ComputeSPASquadCost(sq, r.config.Units, r.effectiveSquadCostMultiplierLocked())
			economyStalled := costOK && sqCost > seat.ResourceCurrent && !r.squadHasHarvester(sq) && activeHarvesters < minHarv && passiveIncome <= 0
			if !economyStalled {
				// Hold capital until this opening squad is ready/affordable
				return
			}
		}
	}

	// 6. Minimum Harvester Guardrail (may dip into emergency reserve via matching harvester-bearing squads)
	if activeHarvesters < minHarv {
		if r.tryDeployEconomySquad(seatIdx, profile, activeShips, targetMaxShips, 0, activeHarvClasses) {
			return
		}
	}

	// 7. Opening Doctrine (when no scripted sequence is active)
	if inOpening {
		switch profile.OpeningDoctrine {
		case "early_raider":
			if r.tryDeployExplicitSquad(seatIdx, profile.RaidSquadID, profile, activeShips, targetMaxShips, 0, activeHarvClasses) {
				return
			}
			if r.tryDeploySquadByProfile(seatIdx, profile, "cargo_hunter", "nearest_threat", 0, activeShips, targetMaxShips, activeHarvesters >= profile.MaxHarvesters, activeHarvClasses) {
				return
			}
		case "eco_boom":
			if activeHarvesters < profile.MaxHarvesters {
				if r.tryDeployEconomySquad(seatIdx, profile, activeShips, targetMaxShips, 0, activeHarvClasses) {
					return
				}
			}
		}
	}

	// 8. Leader Suppression Priority (ignores reserve)
	reserve := profile.EmergencyReserveDollars
	if activeHarvesters >= profile.MaxHarvesters {
		reserve = reserve / 2
	}
	if rivalNearVictory {
		if r.tryDeployExplicitSquad(seatIdx, profile.RaidSquadID, profile, activeShips, maxShips, 0, activeHarvClasses) {
			return
		}
		if r.tryDeployExplicitSquad(seatIdx, profile.SiegeSquadID, profile, activeShips, maxShips, 0, activeHarvClasses) {
			return
		}
		if r.tryDeploySquadByProfile(seatIdx, profile, "cargo_hunter", "flagship:enemy", 0, activeShips, maxShips, activeHarvesters >= profile.MaxHarvesters, activeHarvClasses) {
			return
		}
	}

	// 9. Scale Economy up to MaxHarvesters when above reserve (only matching resource nodes)
	if activeHarvesters < profile.MaxHarvesters && seat.ResourceCurrent > reserve {
		if r.tryDeployEconomySquad(seatIdx, profile, activeShips, targetMaxShips, reserve, activeHarvClasses) {
			return
		}
	}

	// 10. Macro Combat Spending by DeployTempo & SquadRotation (strictly squad-only)
	if activeShips >= targetMaxShips {
		seat.AIWaveBurstActive = false
		return
	}

	combatReserve := reserve
	freeDeploy := r.effectiveRulesLocked(r.activeGameModeLocked()).FreeDeployEnabled
	if freeDeploy {
		combatReserve = 0
		seat.AIWaveBurstActive = false
	} else {
		switch profile.DeployTempo {
		case "swarm_stream":
			// Continuous pressure: spend all available capital beyond minimum harvester recovery
			combatReserve = 0
			seat.AIWaveBurstActive = false
		case "wave_hoarder":
			waveTarget := profile.WaveTargetDollars
			if waveTarget <= 0 {
				waveTarget = reserve + 300
			}
			if !seat.AIWaveBurstActive {
				if seat.ResourceCurrent < waveTarget {
					return
				}
				seat.AIWaveBurstActive = true
			}
			if seat.ResourceCurrent <= combatReserve {
				seat.AIWaveBurstActive = false
				return
			}
		default: // "adaptive"
			seat.AIWaveBurstActive = false
			if seat.ResourceCurrent <= combatReserve {
				return
			}
		}
	}

	skipHarvesterSquads := activeHarvesters >= profile.MaxHarvesters
	prefDoc, fallDoc := "nearest_threat", "flagship:enemy"
	if activeShips < 8 {
		prefDoc, fallDoc = "cargo_hunter", "harvester_escort"
	} else if profile.SiegeSquadID > 0 && profile.SquadRotation == "situational" && activeShips >= 12 {
		if r.tryDeployExplicitSquad(seatIdx, profile.SiegeSquadID, profile, activeShips, targetMaxShips, combatReserve, activeHarvClasses) {
			return
		}
	}

	deployed := r.tryDeploySquadByProfile(seatIdx, profile, prefDoc, fallDoc, combatReserve, activeShips, targetMaxShips, skipHarvesterSquads, activeHarvClasses)
	if profile.DeployTempo == "wave_hoarder" && (!deployed || seat.ResourceCurrent <= combatReserve) {
		seat.AIWaveBurstActive = false
	}
}

func (r *ArenaRoom) tryDeploySquadByProfile(
	seatIdx int8,
	profile models.AIDeployProfile,
	preferredDoctrine, fallbackDoctrine string,
	reserve int32,
	activeShips, capLimit int,
	preferNonHarvester bool,
	activeHarvClasses map[string]bool,
) bool {
	seat := &r.seats[seatIdx]
	if len(seat.Loadout.Squads) == 0 {
		return false
	}
	freeDeploy := r.effectiveRulesLocked(r.activeGameModeLocked()).FreeDeployEnabled
	spendable := seat.ResourceCurrent - reserve
	if !freeDeploy && spendable <= 0 {
		return false
	}

	isCandidate := func(sq models.SPASquadComp, allowZeroWeight bool, allowHarvester bool) bool {
		if sq.ID < 1 || sq.ID > 8 {
			return false
		}
		if !allowZeroWeight && profile.SquadWeights[sq.ID-1] <= 0 {
			return false
		}
		if !allowHarvester && r.squadHasHarvester(sq) {
			return false
		}
		if !r.squadHarvestersMatchActiveNodes(sq, activeHarvClasses) {
			return false
		}
		return r.isSquadReadyForAI(seat, sq, activeShips, capLimit, spendable)
	}

	pickWeighted := func(list []models.SPASquadComp) (models.SPASquadComp, bool) {
		if len(list) == 0 {
			return models.SPASquadComp{}, false
		}
		// swarm_stream biases toward cheaper rapid-cycle squads to keep continuous map pressure
		if profile.DeployTempo == "swarm_stream" && len(list) > 1 {
			bestIdx := 0
			bestScore := -1.0
			for i, sq := range list {
				w := float64(profile.SquadWeights[sq.ID-1])
				if w <= 0 {
					w = 1
				}
				cost, ok := db.ComputeSPASquadCost(sq, r.config.Units, r.effectiveSquadCostMultiplierLocked())
				if !ok || cost <= 0 {
					cost = 100
				}
				score := (w * 100.0) / float64(cost)
				if score > bestScore {
					bestScore = score
					bestIdx = i
				}
			}
			return list[bestIdx], true
		}
		total := 0
		for _, sq := range list {
			w := profile.SquadWeights[sq.ID-1]
			if w <= 0 {
				w = 1
			}
			total += w
		}
		roll := r.rngIntnLocked(total)
		acc := 0
		for _, sq := range list {
			w := profile.SquadWeights[sq.ID-1]
			if w <= 0 {
				w = 1
			}
			acc += w
			if roll < acc {
				return sq, true
			}
		}
		return list[len(list)-1], true
	}

	switch profile.SquadRotation {
	case "sequential":
		n := len(seat.Loadout.Squads)
		for _, allowHarv := range []bool{!preferNonHarvester, true} {
			for offset := 0; offset < n; offset++ {
				idx := (seat.AISquadCursor + offset) % n
				sq := seat.Loadout.Squads[idx]
				if isCandidate(sq, false, allowHarv) {
					if r.deployAISquadLocked(seatIdx, sq, profile) {
						seat.AISquadCursor = (idx + 1) % n
						return true
					}
				}
			}
			if !preferNonHarvester {
				break
			}
		}
		return false

	case "weighted_random":
		for _, allowHarv := range []bool{!preferNonHarvester, true} {
			eligible := make([]models.SPASquadComp, 0, len(seat.Loadout.Squads))
			for _, sq := range seat.Loadout.Squads {
				if isCandidate(sq, false, allowHarv) {
					eligible = append(eligible, sq)
				}
			}
			if chosen, ok := pickWeighted(eligible); ok {
				return r.deployAISquadLocked(seatIdx, chosen, profile)
			}
			if !preferNonHarvester {
				break
			}
		}
		return false

	default: // "situational"
		for _, allowHarv := range []bool{!preferNonHarvester, true} {
			for _, doc := range []string{preferredDoctrine, fallbackDoctrine, ""} {
				matches := make([]models.SPASquadComp, 0, len(seat.Loadout.Squads))
				for _, sq := range seat.Loadout.Squads {
					if !r.matchesDoctrinePref(sq, doc) {
						continue
					}
					if isCandidate(sq, doc != "", allowHarv) {
						matches = append(matches, sq)
					}
				}
				if chosen, ok := pickWeighted(matches); ok {
					return r.deployAISquadLocked(seatIdx, chosen, profile)
				}
			}
			if !preferNonHarvester {
				break
			}
		}
		return false
	}
}
