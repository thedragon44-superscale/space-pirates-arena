package spacePiratesArena

import (
	"math"
	"math/rand"

	"space-pirates-arena-server/internal/db"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

// effectiveDeployProfile returns the seat's authored AI Commander DeployProfile directly,
// governed strictly by the character's configured deploy/commander tuning (no global difficulty override).
func (r *ArenaRoom) effectiveDeployProfile(seat *Seat) models.AIDeployProfile {
	if seat.AIDeployProfile != nil {
		return models.NormalizeAIDeployProfile(*seat.AIDeployProfile)
	}
	return models.DefaultAIDeployProfile()
}

func (r *ArenaRoom) effectiveFlagshipNavConfig(seat *Seat) models.AIFlagshipNavConfig {
	if seat.AIFlagshipNavConfig != nil {
		return models.NormalizeAIFlagshipNavConfig(*seat.AIFlagshipNavConfig)
	}
	return models.DefaultAIFlagshipNavConfig()
}

func parseFlagshipNavMode(raw string) SpacePiratesArena.FlagshipNavMode {
	switch raw {
	case "advance":
		return SpacePiratesArena.FlagshipNavModeAdvance
	case "support":
		return SpacePiratesArena.FlagshipNavModeSupport
	case "evade":
		return SpacePiratesArena.FlagshipNavModeEvade
	default:
		return SpacePiratesArena.FlagshipNavModeHold
	}
}

// stepAICommanders executes strategic squad-only deployment decisions and Flagship Battle
// telemetry-driven nav transitions for all AI-controlled seats.
// 100% fair economy: AI commanders spend strictly from seat.ResourceCurrent and respect MaxActiveUnitsPerSeat.
func (r *ArenaRoom) stepAICommanders() {
	for i := 0; i < MaxSeats; i++ {
		seat := &r.seats[i]
		if !seat.Occupied || seat.Kind != SpacePiratesArena.SeatKindAI || seat.Eliminated {
			continue
		}

		// Evaluate Flagship telemetry triggers in both Flagship Battle and Base Defense when a Flagship is alive
		hasActiveFlagship := seat.FlagshipAlive || (r.skirmishMode == SpacePiratesArena.SkirmishModeFlagshipBattle && seat.BaseAlive)
		if hasActiveFlagship {
			r.stepAIFlagshipNavLocked(int8(i), seat)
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

// stepAIFlagshipNavLocked evaluates live match telemetry against an AI Commander's
// configured AIFlagshipNavConfig to transition deterministically between HOLD / ADVANCE / SUPPORT / EVADE.
func (r *ArenaRoom) stepAIFlagshipNavLocked(seatIdx int8, seat *Seat) {
	var flagship *Unit
	if seat.FlagshipUnitID != "" {
		flagship = r.units[seat.FlagshipUnitID]
	}
	if flagship == nil || flagship.IsDestroyed {
		flagship = r.units[seat.BaseUnitID]
	}
	if flagship == nil || flagship.IsDestroyed || flagship.Speed <= 0 {
		return
	}

	cfg := r.effectiveFlagshipNavConfig(seat)
	evalTicks := uint64(math.Round(cfg.EvalIntervalSec * TickRateHz))
	if evalTicks < 15 {
		evalTicks = 15
	}

	shieldPct := 100.0
	if flagship.ShieldBase > 0 {
		shieldPct = (flagship.UnifiedShield / flagship.ShieldBase) * 100.0
	}
	hullPct := 100.0
	if flagship.HullBase > 0 {
		hullPct = (flagship.UnifiedHull / flagship.HullBase) * 100.0
	}

	// Low-hull hysteresis: flagships have no hull regen, so once hull <= EvadeHullPct we require
	// stronger shield recovery (>= max(ReengageShieldPct, 80%)) + 3s out of fire before re-engaging,
	// rather than locking permanently in EVADE for the rest of the match.
	hullCritical := cfg.EvadeHullPct > 0 && hullPct <= float64(cfg.EvadeHullPct)
	recentlyDamaged := flagship.LastDamagedTick > 0 && r.tick <= flagship.LastDamagedTick+3*TickRateHz
	reengageShield := float64(cfg.ReengageShieldPct)
	if hullCritical && reengageShield < 80.0 {
		reengageShield = 80.0
	}
	hullSafeToReengage := !hullCritical || (!recentlyDamaged && (flagship.ShieldBase <= 0 || shieldPct >= reengageShield))

	evadeTriggered := (cfg.EvadeShieldPct > 0 && shieldPct <= float64(cfg.EvadeShieldPct)) ||
		(hullCritical && (recentlyDamaged || (flagship.ShieldBase > 0 && shieldPct < reengageShield)))

	// Emergency EVADE interrupts immediately on critical vitals regardless of cadence or hold cooldown
	if evadeTriggered && seat.FlagshipNavMode != SpacePiratesArena.FlagshipNavModeEvade {
		seat.FlagshipNavMode = SpacePiratesArena.FlagshipNavModeEvade
		seat.NavStanceSinceTick = r.tick
		seat.NextNavEvalTick = r.tick + evalTicks
		r.stateDirty = true
		return
	}

	if r.tick < seat.NextNavEvalTick {
		return
	}
	seat.NextNavEvalTick = r.tick + evalTicks

	// EVADE hysteresis: stay in EVADE until shields recover to reengage threshold (and low-hull cooldown clears)
	if seat.FlagshipNavMode == SpacePiratesArena.FlagshipNavModeEvade {
		if (flagship.ShieldBase > 0 && shieldPct < reengageShield) || !hullSafeToReengage {
			return
		}
	}

	// Respect minHoldSec hysteresis for non-emergency stance switches
	minHoldTicks := uint64(math.Round(cfg.MinHoldSec * TickRateHz))
	if r.tick < seat.NavStanceSinceTick+minHoldTicks {
		return
	}

	// Gather live battle telemetry in a single allocation-free pass over r.units
	escortRadius := math.Max(420.0, flagship.RallyAuraRadius*1.4)
	escortRadiusSq := escortRadius * escortRadius
	weaponRange := flagship.ProjectileRange
	if weaponRange <= 0 {
		weaponRange = baseAggroRange
	}
	weaponRangeSq := weaponRange * weaponRange

	harvesterUnderFire := false
	hasAnyFriendlyUnit := false
	nearbyFriendlyEscorts := 0
	myFleetPower := 0.0
	enemyFleetPower := 0.0
	hasEnemyFlagship := false
	minEnemyFlagshipHullPct := 100.0
	enemyInRange := false

	for _, u := range r.units {
		if u == nil || u.IsDestroyed {
			continue
		}
		if AreSeatsAllied(&r.seats, seatIdx, u.SeatIndex) {
			if u.IsBase {
				continue
			}
			if u.SeatIndex == seatIdx {
				hasAnyFriendlyUnit = true
				if u.IsHarvester {
					if u.LastAttackedTick > 0 && r.tick <= u.LastAttackedTick+3*TickRateHz {
						harvesterUnderFire = true
					}
					continue
				}
			} else if u.IsHarvester {
				continue
			}
			w := float64(u.WeightClass)
			if w < 1 {
				w = 1
			}
			myFleetPower += w
			dx := u.Pos.X - flagship.Pos.X
			dy := u.Pos.Y - flagship.Pos.Y
			if dx*dx+dy*dy <= escortRadiusSq {
				nearbyFriendlyEscorts++
			}
		} else {
			if u.IsStealthed {
				continue
			}
			dx := u.Pos.X - flagship.Pos.X
			dy := u.Pos.Y - flagship.Pos.Y
			if dx*dx+dy*dy <= weaponRangeSq {
				enemyInRange = true
			}
			if u.IsBase {
				// Evaluate AdvanceEnemyFlagshipHullPct strictly against actual mobile enemy flagships.
				if isMobileFlagship(u) {
					hasEnemyFlagship = true
					if u.HullBase > 0 {
						eh := (u.UnifiedHull / u.HullBase) * 100.0
						if eh < minEnemyFlagshipHullPct {
							minEnemyFlagshipHullPct = eh
						}
					}
				}
				continue
			}
			if !u.IsHarvester {
				w := float64(u.WeightClass)
				if w < 1 {
					w = 1
				}
				enemyFleetPower += w
			}
		}
	}

	fleetPowerRatio := 0.0
	if myFleetPower > 0 {
		if enemyFleetPower > 0 {
			fleetPowerRatio = myFleetPower / enemyFleetPower
		} else {
			fleetPowerRatio = math.Inf(1)
		}
	}
	var matchElapsedSec int
	if r.tick > r.matchStartTick {
		matchElapsedSec = int((r.tick - r.matchStartTick) / TickRateHz)
	}

	// Deterministic priority evaluation: EVADE -> SUPPORT -> ADVANCE -> HOLD Guard -> Default
	desired := parseFlagshipNavMode(cfg.DefaultStance)
	switch {
	case evadeTriggered:
		desired = SpacePiratesArena.FlagshipNavModeEvade
	case (cfg.SupportHarvesterUnderFire && harvesterUnderFire) ||
		(cfg.SupportMinFriendlyEscorts > 0 && hasAnyFriendlyUnit && nearbyFriendlyEscorts < cfg.SupportMinFriendlyEscorts):
		desired = SpacePiratesArena.FlagshipNavModeSupport
	case (cfg.AdvanceEnemyFlagshipHullPct > 0 && hasEnemyFlagship && minEnemyFlagshipHullPct <= float64(cfg.AdvanceEnemyFlagshipHullPct)) ||
		(cfg.AdvanceFleetPowerRatio > 0 && myFleetPower > 0 && fleetPowerRatio >= cfg.AdvanceFleetPowerRatio) ||
		(cfg.AdvanceAfterMatchSec > 0 && matchElapsedSec >= cfg.AdvanceAfterMatchSec):
		desired = SpacePiratesArena.FlagshipNavModeAdvance
	case cfg.HoldWhenEnemyInRange && enemyInRange:
		desired = SpacePiratesArena.FlagshipNavModeHold
	}

	if desired != seat.FlagshipNavMode {
		seat.FlagshipNavMode = desired
		seat.NavStanceSinceTick = r.tick
		r.stateDirty = true
	}
}

func (r *ArenaRoom) squadHasHarvester(sq models.SPASquadComp) bool {
	for _, cls := range sq.Units {
		if cfg, ok := r.config.Units[cls]; ok && cfg.IsEnabled && cfg.IsHarvester {
			return true
		}
	}
	return false
}

// activeResourceNodeHarvesterClasses returns the set of harvester unit classes that match
// at least one currently in-bounds resource node in the arena (always non-nil, empty if none).
func (r *ArenaRoom) activeResourceNodeHarvesterClasses() map[string]bool {
	classes := make(map[string]bool, len(r.config.Resources))
	if len(r.config.Resources) == 0 || r.world == nil {
		return classes
	}
	r.world.ForEachInBoundsResourceNode(func(node AsteroidNode) {
		if resCfg, ok := r.config.Resources[node.ResourceKey]; ok && resCfg.HarvesterUnitClass != "" {
			classes[resCfg.HarvesterUnitClass] = true
		}
	})
	return classes
}

// hasActiveCargoDrops returns true when at least one uncollected, live cargo drop exists.
func (r *ArenaRoom) hasActiveCargoDrops() bool {
	if r.world == nil {
		return false
	}
	for _, drop := range r.world.CargoDrops {
		if drop != nil && drop.Amount > 0 && drop.RemainingTicks > 0 {
			return true
		}
	}
	return false
}

// squadHarvestersMatchActiveNodes returns true when every harvester unit inside sq matches
// an active in-bounds resource node class, OR when live cargo drops exist on the map (any
// harvester can collect dropped cargo). Non-harvester squads always return true.
// Fails closed when activeClasses is nil/empty and no cargo drops exist.
func (r *ArenaRoom) squadHarvestersMatchActiveNodes(sq models.SPASquadComp, activeClasses map[string]bool) bool {
	hasHarv := false
	allMatch := true
	for _, cls := range sq.Units {
		if cfg, ok := r.config.Units[cls]; ok && cfg.IsEnabled && cfg.IsHarvester {
			hasHarv = true
			if !activeClasses[cls] {
				allMatch = false
			}
		}
	}
	if !hasHarv || allMatch {
		return true
	}
	return r.hasActiveCargoDrops()
}

func (r *ArenaRoom) findSeatSquadByID(seat *Seat, squadID int) (models.SPASquadComp, bool) {
	if squadID < 1 || squadID > 8 {
		return models.SPASquadComp{}, false
	}
	for _, sq := range seat.Loadout.Squads {
		if sq.ID == squadID && len(sq.Units) > 0 {
			return sq, true
		}
	}
	return models.SPASquadComp{}, false
}

func (r *ArenaRoom) squadIsPureRepair(sq models.SPASquadComp) bool {
	if len(sq.Units) == 0 {
		return false
	}
	for _, cls := range sq.Units {
		cfg, ok := r.config.Units[cls]
		if !ok || !cfg.IsEnabled || cfg.IsBase || cfg.IsHarvester || cfg.IsCommandShip || cfg.HealRatePerSec <= 0 {
			return false
		}
	}
	return true
}

func (r *ArenaRoom) hasLivingFriendlyMobileUnitLocked(seatIdx int8) bool {
	for _, u := range r.units {
		if u != nil && !u.IsDestroyed && u.SeatIndex == seatIdx && !u.IsBase {
			return true
		}
	}
	return false
}

// isSquadValidForAIDeploy enforces deploy-time unit validity & live map/game-state gating
// for both Pilot-First squads and legacy map-doctrine squads without mutating the dock.
func (r *ArenaRoom) isSquadValidForAIDeploy(seatIdx int8, sq models.SPASquadComp) bool {
	if len(sq.Units) == 0 {
		return false
	}

	// 1. Every unit in the dock must be enabled and non-base.
	//    (Pilot-First docks do not enforce legacy sq.Doctrine unit-compatibility locks,
	//     allowing harvester, mixed harvester+escort, and repair squads with default sq.Doctrine.)
	for _, cls := range sq.Units {
		cfg, ok := r.config.Units[cls]
		if !ok || !cfg.IsEnabled || cfg.IsBase || !r.isUnitClassAllowedForSeatLocked(seatIdx, cls) {
			return false
		}
	}

	// 2. Pure-repair squads require at least one living friendly mobile unit to support.
	if r.squadIsPureRepair(sq) && !r.hasLivingFriendlyMobileUnitLocked(seatIdx) {
		return false
	}

	// 3. Explicit map-scoped legacy squad doctrines remain gated against live map/game state
	//    when the squad carries no pilot overrides (preserving map-driven AI gating).
	hasPilots := false
	for _, pid := range sq.PilotIDs {
		if pid > 0 {
			hasPilots = true
			break
		}
	}
	if hasPilots {
		return true
	}

	doc, refPtr := models.NormalizeSPASquadDoctrine(sq.Doctrine, sq.DoctrineTargetRef)
	ref := ""
	if refPtr != nil {
		ref = *refPtr
	}

	switch doc {
	case "structure_hunter":
		if ref == "" || r.world == nil || r.world.Env == nil {
			return false
		}
		for _, obj := range r.world.Env.Objects {
			if obj != nil && obj.ObjectType == ref {
				return true
			}
		}
		return false

	case "resource_hunter":
		if r.world == nil {
			return false
		}
		found := false
		r.world.ForEachInBoundsResourceNode(func(node AsteroidNode) {
			if ref == "" || node.ResourceKey == ref {
				found = true
			}
		})
		return found

	case "harvester_escort":
		for _, u := range r.units {
			if u != nil && !u.IsDestroyed && u.SeatIndex == seatIdx && u.IsHarvester {
				if ref == "" || u.UnitType == ref {
					return true
				}
			}
		}
		return false

	case "healing_loop":
		for _, u := range r.units {
			if u != nil && !u.IsDestroyed && u.SeatIndex == seatIdx && !u.IsBase && u.SquadID > 0 {
				return true
			}
		}
		return false

	case "cargo_hunter":
		return r.hasActiveCargoDrops()

	case "flagship":
		if ref == "ally" {
			return r.PrimaryAnchorLocked(seatIdx) != nil
		}
		return true

	case "base":
		if ref == "ally" {
			return r.hasStationaryBaseLocked(seatIdx)
		}
		for i := int8(0); i < MaxSeats; i++ {
			if i != seatIdx && r.hasStationaryBaseLocked(i) {
				return true
			}
		}
		return false

	default: // nearest_threat, harvesting_loop (harvester-node matching is enforced by squadHarvestersMatchActiveNodes)
		return true
	}
}

func (r *ArenaRoom) hasStationaryBaseLocked(seatIdx int8) bool {
	if seatIdx < 0 || int(seatIdx) >= MaxSeats {
		return false
	}
	if id := r.seats[seatIdx].BaseUnitID; id != "" {
		if u := r.units[id]; u != nil && !u.IsDestroyed && u.IsBase && u.UnitType != "flagship" {
			return true
		}
	}
	for _, u := range r.units {
		if u != nil && !u.IsDestroyed && u.SeatIndex == seatIdx && u.IsBase && u.UnitType != "flagship" {
			return true
		}
	}
	return false
}

// resolveSquadPilotRoles derives effective tactical doctrine preferences for an AI squad
// from its slotted pilots' catalog doctrines, unpiloted drone fallbacks, and hull composition,
// falling back to sq.Doctrine when no pilot/drone-fallback override applies.
func (r *ArenaRoom) resolveSquadPilotRoles(sq models.SPASquadComp) map[string]bool {
	roles := make(map[string]bool, 4)
	cat := &r.config.PilotCatalog

	addFromBrain := func(tp, macro string) {
		switch tp {
		case "harvesters":
			roles["cargo_hunter"] = true
			roles["resource_hunter"] = true
		case "cargo_carriers":
			roles["cargo_hunter"] = true
		case "flagship":
			roles["flagship:enemy"] = true
		case "enemy_base":
			roles["base:enemy"] = true
		case "ally_base_defense":
			if macro == "escort_convoy" {
				roles["flagship:ally"] = true
			} else {
				roles["base:ally"] = true
				roles["flagship:ally"] = true
			}
		case "ally_harvester_escort":
			roles["harvester_escort"] = true
		}
		switch macro {
		case "defend_ally_harvesters", "economic_harvest", "escort_convoy":
			roles["harvester_escort"] = true
		case "attack_enemy_harvesters", "cargo_raid":
			roles["cargo_hunter"] = true
		case "attack_enemy_base", "base_siege":
			roles["base:enemy"] = true
		case "defend_ally_base", "home_defense":
			roles["base:ally"] = true
			roles["flagship:ally"] = true
		case "defend_ally_flagship":
			roles["flagship:ally"] = true
		case "attack_enemy_flagship", "flagship_spearhead":
			roles["flagship:enemy"] = true
		case "gatekeep_resource_node", "map_control":
			roles["resource_hunter"] = true
		}
	}

	// 1. Resolve squad officer layers (targeting & macro) from slotted pilots using Echelon Command rules:
	//    Macro: Admiral (2) > Commander (1)
	//    Targeting: Commander (3) > Captain (2) > Lieutenant (1)
	var targDoc, macroDoc models.CatalogDoctrine
	var hasTarg, hasMacro bool
	var targPrio, macroPrio int
	var customBaseLoops []models.CatalogDoctrine

	for i, cls := range sq.Units {
		pid := 0
		if i < len(sq.PilotIDs) {
			pid = sq.PilotIDs[i]
		}
		if pid > 0 {
			if pilot, ok := cat.PilotsByID[pid]; ok && pilot.IsEnabled {
				if rank, ok := cat.RanksBySlug[pilot.RankSlug]; ok {
					for _, docID := range pilot.DoctrineIDs {
						doc, ok := cat.DoctrinesByID[docID]
						if !ok || !doc.IsEnabled {
							continue
						}
						switch doc.BrainLayer {
						case "targeting":
							prio := 0
							switch {
							case isCommanderEchelonRank(rank):
								prio = 3
							case isCaptainEchelonRank(rank):
								prio = 2
							case isLieutenantEchelonRank(rank):
								prio = 1
							}
							if prio > 0 && (!hasTarg || prio > targPrio) {
								targDoc, hasTarg, targPrio = doc, true, prio
							}
						case "macro":
							prio := 0
							switch {
							case isAdmiralEchelonRank(rank):
								prio = 2
							case isCommanderEchelonRank(rank):
								prio = 1
							}
							if prio > 0 && (!hasMacro || prio > macroPrio) {
								macroDoc, hasMacro, macroPrio = doc, true, prio
							}
						case "base_loop":
							if !doc.IsEnsignDefault {
								customBaseLoops = append(customBaseLoops, doc)
							}
						}
					}
				}
			}
			continue
		}
		// Unpiloted drone fallback
		if cfg, ok := r.config.Units[cls]; ok && cfg.DefaultBaseLoopSlug != "" {
			if doc, ok := cat.DoctrinesBySlug[cfg.DefaultBaseLoopSlug]; ok && doc.IsEnabled {
				customBaseLoops = append(customBaseLoops, doc)
			}
		}
	}

	if hasTarg || hasMacro {
		tp := ""
		mo := ""
		if hasMacro {
			mo = macroDoc.MacroObjective
		}
		if hasTarg {
			if !hasMacro || models.IsTargetPriorityCompatibleWithMacro(mo, targDoc.TargetPriority) {
				tp = targDoc.TargetPriority
			}
		}
		addFromBrain(tp, mo)
	}
	for _, baseDoc := range customBaseLoops {
		tp := ""
		mo := ""
		if !hasTarg {
			tp = baseDoc.TargetPriority
		}
		if !hasMacro {
			mo = baseDoc.MacroObjective
		}
		addFromBrain(tp, mo)
	}

	// 2. Hull-derived utility roles
	if r.squadHasHarvester(sq) {
		roles["harvesting_loop"] = true
	}
	if r.squadIsPureRepair(sq) {
		roles["healing_loop"] = true
	}

	// 3. Fallback to legacy sq.Doctrine when no pilot/drone specialization matched
	if len(roles) == 0 {
		doc, refPtr := models.NormalizeSPASquadDoctrine(sq.Doctrine, sq.DoctrineTargetRef)
		ref := ""
		if refPtr != nil {
			ref = *refPtr
		}
		if doc == "flagship" || doc == "base" {
			roles[doc+":"+ref] = true
		} else {
			roles[doc] = true
		}
	} else if !roles["harvesting_loop"] && !roles["healing_loop"] {
		roles["nearest_threat"] = true
	}

	return roles
}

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
		cost, _ := db.ComputeSPASquadCost(sq, r.config.Units, r.config.Ruleset.SquadCostMultiplier)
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
			maxVitals := base.ShieldBase + base.HullBase
			if maxVitals > 0 {
				curPct := ((base.UnifiedShield + base.UnifiedHull) / maxVitals) * 100.0
				if curPct < float64(profile.BaseDefenseTriggerPct) {
					baseUnderAttack = true
				}
			}
		}
	}
	if !baseUnderAttack && seat.FlagshipUnitID != "" && seat.FlagshipUnitID != seat.BaseUnitID {
		if flag := r.units[seat.FlagshipUnitID]; flag != nil && !flag.IsDestroyed {
			if flag.LastDamagedTick > 0 && r.tick <= flag.LastDamagedTick+4*TickRateHz {
				baseUnderAttack = true
			} else if profile.BaseDefenseTriggerPct > 0 {
				maxVitals := flag.ShieldBase + flag.HullBase
				if maxVitals > 0 && ((flag.UnifiedShield+flag.UnifiedHull)/maxVitals)*100.0 < float64(profile.BaseDefenseTriggerPct) {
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
			sqCost, costOK := db.ComputeSPASquadCost(sq, r.config.Units, r.config.Ruleset.SquadCostMultiplier)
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
				cost, ok := db.ComputeSPASquadCost(sq, r.config.Units, r.config.Ruleset.SquadCostMultiplier)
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
		roll := rand.Intn(total)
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
