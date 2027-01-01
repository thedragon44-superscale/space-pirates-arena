package spacePiratesArena

import (
	"math"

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
		shieldPct = averageShieldRatio(flagship) * 100.0
	}
	hullPct := 100.0
	if flagship.HullBase > 0 {
		hullPct = math.Min(averageHullRatio(flagship), minHullRatio(flagship)) * 100.0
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
			if !canAcquireStealthed(flagship, u) {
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
						eh := math.Min(averageHullRatio(u), minHullRatio(u)) * 100.0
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

func isRepairUnitConfig(cfg models.SPAUnitConfig) bool {
	if !cfg.IsEnabled || cfg.IsBase || cfg.IsHarvester || cfg.IsCommandShip {
		return false
	}
	if cfg.HealRatePerSec > 0 {
		return true
	}
	return cfg.CanFire && (cfg.CompiledPayload.TargetTeam == models.TargetAllied ||
		cfg.CompiledPayload.HealMode == models.HealProjectile ||
		cfg.CompiledPayload.HealMode == models.HealBeam ||
		cfg.CompiledPayload.HealMode == models.HealField)
}

func (r *ArenaRoom) squadIsPureRepair(sq models.SPASquadComp) bool {
	if len(sq.Units) == 0 {
		return false
	}
	for _, cls := range sq.Units {
		cfg, ok := r.config.Units[cls]
		if !ok || !isRepairUnitConfig(cfg) {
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
			if !AreSeatsAllied(&r.seats, seatIdx, i) && r.hasStationaryBaseLocked(i) {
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
			compat := true
			if hasMacro {
				compat, _ = isDoctrineMacroCompatible(targDoc, mo, models.IsTargetPriorityCompatibleWithMacro, targDoc.TargetPriority)
			}
			if compat {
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

