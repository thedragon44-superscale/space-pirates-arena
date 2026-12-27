package spacePiratesArena

import (
	"math"

	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

// HarvestDeliveryCallback is invoked when a harvester delivers cargo to its Corner Base.
type HarvestDeliveryCallback func(seatIdx int8, amount int32, stolen bool, resType SpacePiratesArena.ResourceType, pos Vec2)

type squadKey struct {
	seat    int8
	squadID int32
}

// promoteOrphanedSquadLeaders ensures every squad with living members has exactly one
// living Squad Leader (preferring highest weight-class combat ship, then lowest SlotOffset/SeqID)
// and compacts wingman SlotOffsets so formation geometry stays balanced after casualties.
func promoteOrphanedSquadLeaders(allUnits []*Unit) bool {
	var groups map[squadKey][]*Unit
	hasLeader := make(map[squadKey]bool, 16)

	for _, u := range allUnits {
		if u == nil || u.IsDestroyed || u.IsBase || u.SquadID <= 0 || u.SeatIndex < 0 || int(u.SeatIndex) >= MaxSeats {
			continue
		}
		key := squadKey{seat: u.SeatIndex, squadID: u.SquadID}
		if u.IsSquadLeader {
			if !hasLeader[key] {
				hasLeader[key] = true
			} else {
				// Deduplicate if multiple leaders somehow existed
				u.IsSquadLeader = false
			}
		}
		if groups == nil {
			groups = make(map[squadKey][]*Unit, 16)
		}
		groups[key] = append(groups[key], u)
	}

	promoted := false
	for key, members := range groups {
		if hasLeader[key] || len(members) == 0 {
			continue
		}
		// Pick best replacement leader: highest pilot RankOrder when hydrated, then combat > support, WeightClass, SlotOffset, SeqID
		bestIdx := 0
		for i := 1; i < len(members); i++ {
			cand := members[i]
			best := members[bestIdx]
			if cand.Brain.RankOrder != best.Brain.RankOrder {
				if cand.Brain.RankOrder > best.Brain.RankOrder {
					bestIdx = i
				}
				continue
			}
			candCombat := !cand.IsHarvester && !isRepairUnit(cand)
			bestCombat := !best.IsHarvester && !isRepairUnit(best)
			if candCombat != bestCombat {
				if candCombat {
					bestIdx = i
				}
				continue
			}
			if cand.WeightClass != best.WeightClass {
				if cand.WeightClass > best.WeightClass {
					bestIdx = i
				}
				continue
			}
			if cand.SlotOffset != best.SlotOffset {
				if cand.SlotOffset < best.SlotOffset {
					bestIdx = i
				}
				continue
			}
			if cand.SeqID < best.SeqID {
				bestIdx = i
			}
		}

		leader := members[bestIdx]
		leader.IsSquadLeader = true
		leader.SlotOffset = 0
		leader.Reforming = false
		promoted = true

		// Compact wingman SlotOffsets in deterministic order (insertion sort for tiny squad slices)
		wingmen := make([]*Unit, 0, len(members)-1)
		for i, m := range members {
			if i == bestIdx {
				continue
			}
			m.IsSquadLeader = false
			wingmen = append(wingmen, m)
		}
		for i := 1; i < len(wingmen); i++ {
			cur := wingmen[i]
			j := i - 1
			for j >= 0 && (wingmen[j].SlotOffset > cur.SlotOffset || (wingmen[j].SlotOffset == cur.SlotOffset && wingmen[j].SeqID > cur.SeqID)) {
				wingmen[j+1] = wingmen[j]
				j--
			}
			wingmen[j+1] = cur
		}
		for i, w := range wingmen {
			w.SlotOffset = i + 1
		}
	}
	return promoted
}

func promoteOrphanedSquadLeadersMap(units map[string]*Unit) bool {
	if len(units) == 0 {
		return false
	}
	all := make([]*Unit, 0, len(units))
	for _, u := range units {
		if u != nil && !u.IsDestroyed {
			all = append(all, u)
		}
	}
	return promoteOrphanedSquadLeaders(all)
}

func updateLeaderFormationHeading(leader *Unit) {
	if leader == nil || leader.IsDestroyed {
		return
	}
	if !leader.HasFormHeading {
		leader.FormationHeading = leader.Angle
		leader.HasFormHeading = true
	}
	if math.Hypot(leader.Vel.X, leader.Vel.Y) > 0.35 {
		velAngle := math.Atan2(leader.Vel.Y, leader.Vel.X)
		leader.FormationHeading = rotateTowards(leader.FormationHeading, velAngle, 0.045)
	}
}

// StepAI advances movement, harvesting, repair/resupply cycles, rally auras, and firing intent for all Arena units.
func StepAI(
	units map[string]*Unit,
	seats *[MaxSeats]Seat,
	world *WorldState,
	detachedObjects map[uint32]bool,
	ruleset models.SPARuleset,
	resources map[string]models.SPAResource,
	currentTick uint64,
	onDelivery HarvestDeliveryCallback,
) {
	// Pre-index PrimaryAnchors (Flagship -> Base fallback), Squad Leaders, Dock Leaders, Battalion Anchors & Rally Emitters
	var unitsBySeat [MaxSeats][]*Unit
	allUnits := make([]*Unit, 0, len(units))
	squadLeaders := make(map[squadKey]*Unit, 16)
	squadHarvesters := make(map[squadKey]*Unit, 8)
	battalionAnchors := make(map[squadKey]*Unit, 8)
	rallySources := make([]*Unit, 0, 12)
	var dockSquadLeader [MaxSeats]map[int]*Unit
	for s := 0; s < MaxSeats; s++ {
		dockSquadLeader[s] = make(map[int]*Unit, 8)
	}

	for _, u := range units {
		if u == nil || u.IsDestroyed || u.SeatIndex < 0 || int(u.SeatIndex) >= MaxSeats {
			continue
		}
		allUnits = append(allUnits, u)
		unitsBySeat[u.SeatIndex] = append(unitsBySeat[u.SeatIndex], u)
	}

	// Self-heal orphaned squads so surviving wingmen always retain a living Squad Leader
	promoteOrphanedSquadLeaders(allUnits)

	primaryAnchors := resolvePrimaryAnchors(units, &unitsBySeat, seats)
	deliveryAnchors := resolveDeliveryAnchors(units, &unitsBySeat, seats, primaryAnchors)

	for _, u := range allUnits {
		if u.SquadID > 0 && !u.IsBase {
			key := squadKey{seat: u.SeatIndex, squadID: u.SquadID}
			if u.IsSquadLeader {
				squadLeaders[key] = u
				if u.DockID >= 1 && u.DockID <= 8 {
					if prev := dockSquadLeader[u.SeatIndex][u.DockID]; prev == nil || u.SquadID > prev.SquadID {
						dockSquadLeader[u.SeatIndex][u.DockID] = u
					}
				}
			}
			if u.IsHarvester {
				if existing := squadHarvesters[key]; existing == nil || u.CargoHeld > existing.CargoHeld {
					squadHarvesters[key] = u
				}
			}
		}
		if u.IsCommandShip && !u.IsBase && u.BattalionID > 0 {
			battalionAnchors[squadKey{seat: u.SeatIndex, squadID: u.BattalionID}] = u
		}
		// Aegis Repair uses its active supply-limited healing loop; bases/anchors emit passive shield rally
		if u.RallyAuraRadius > 0 && !isRepairUnit(u) {
			rallySources = append(rallySources, u)
		}
	}

	// Pre-normalize tuning and map-driven seat anchors ONCE per tick
	tuning := models.NormalizeSPATuningConfig(ruleset.Tuning)
	spawns := world.ResolveSeatAnchors(tuning.CornerBaseMargin)

	// Pre-compute wingman lag & slowest follower speed per squad for out-of-combat leader cruise pacing
	squadCruiseCap := make(map[squadKey]float64, len(squadLeaders))
	for _, u := range allUnits {
		if u.IsBase || u.IsHarvester || u.SquadID <= 0 || u.IsSquadLeader {
			continue
		}
		key := squadKey{seat: u.SeatIndex, squadID: u.SquadID}
		leader := squadLeaders[key]
		if leader == nil || leader.IsDestroyed || leader.IsHarvester {
			continue
		}
		formPt := computeFormationSlot(leader, u, u.Formation, u.SlotOffset)
		lag := math.Hypot(formPt.X-u.Pos.X, formPt.Y-u.Pos.Y)
		if lag > tuning.SquadLeashRadius*0.55 {
			fSpd := u.Speed * unitEnvSpeedScale(u, world, tuning)
			capSpd := math.Max(fSpd*1.05, leader.Speed*0.68)
			if cur, ok := squadCruiseCap[key]; !ok || capSpd < cur {
				squadCruiseCap[key] = capSpd
			}
		}
	}

	// Passive shield-regen / Flagship hull+shield healing rally aura
	shipRallyPerTick := tuning.RallyAuraRegenPerSec / TickRateHz
	baseRallyPerTick := tuning.BaseRallyRegenPerSec / TickRateHz
	for _, src := range rallySources {
		rSq := src.RallyAuraRadius * src.RallyAuraRadius

		// Per-unit configured heal aura (Flagship / Command Ships with HealRatePerSec > 0):
		// restores both hull & shields of friendly non-base ships inside RallyAuraRadius.
		if src.HealRatePerSec > 0 {
			isUnlimited := src.RepairSupplyMax < 0
			if !isUnlimited && src.RepairSupply <= 0 {
				continue
			}
			healPerTick := src.HealRatePerSec / TickRateHz
			for _, ally := range unitsBySeat[src.SeatIndex] {
				if ally.ID == src.ID || ally.IsBase {
					continue
				}
				if !isUnlimited && src.RepairSupply <= 0 {
					break
				}
				dx := ally.Pos.X - src.Pos.X
				dy := ally.Pos.Y - src.Pos.Y
				if dx*dx+dy*dy <= rSq {
					avail := math.Inf(1)
					if !isUnlimited {
						avail = src.RepairSupply
					}
					used := applyUnitHeal(ally, healPerTick, avail)
					if !isUnlimited && used > 0 {
						src.RepairSupply = math.Max(0, src.RepairSupply-used)
					}
				}
			}
			continue
		}

		// Legacy shields-only rally aura fallback when unit HealRatePerSec == 0
		regenPerTick := shipRallyPerTick
		if src.IsBase {
			regenPerTick = baseRallyPerTick
		}
		if regenPerTick <= 0 {
			continue
		}
		for _, ally := range unitsBySeat[src.SeatIndex] {
			if ally.ID == src.ID || ally.IsBase {
				continue
			}
			dx := ally.Pos.X - src.Pos.X
			dy := ally.Pos.Y - src.Pos.Y
			if dx*dx+dy*dy <= rSq {
				ally.Shields.Front = math.Min(ally.ShieldBase, ally.Shields.Front+regenPerTick)
				ally.Shields.Rear = math.Min(ally.ShieldBase, ally.Shields.Rear+regenPerTick)
				ally.Shields.Port = math.Min(ally.ShieldBase, ally.Shields.Port+regenPerTick)
				ally.Shields.Starboard = math.Min(ally.ShieldBase, ally.Shields.Starboard+regenPerTick)
			}
		}
	}

	// Pre-index active harvester node/cluster/drop reservations and combat target/escort spread
	// once per tick so harvesters, raiders, and escorts distribute naturally across the map.
	harvCtx := buildHarvesterFieldContext(&unitsBySeat, currentTick)
	combatCtx := buildCombatFieldContext(&unitsBySeat)
	combatCtx.squadLeaders = squadLeaders
	combatCtx.dockSquadLeader = dockSquadLeader
	combatCtx.resources = resources

	// Two-pass role-ordered stepping:
	// Pass 1: Bases/Flagships, Harvesters, Squad Leaders, and Battalion Command Ships step FIRST so
	// followers always read fresh current-tick leader Pos, Vel, FormationHeading, and CachedTargetID.
	followers := make([]*Unit, 0, len(allUnits))
	for _, u := range allUnits {
		stepUnitShieldRegen(u, currentTick)
		if u.IsBase {
			if u.Speed > 0 {
				if u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats && seats[u.SeatIndex].Kind == SpacePiratesArena.SeatKindHuman {
					stepFlagshipManual(u, &seats[u.SeatIndex], world, tuning, currentTick)
				} else {
					var navMode SpacePiratesArena.FlagshipNavMode
					if u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
						navMode = seats[u.SeatIndex].FlagshipNavMode
					}
					stepFlagshipAI(u, navMode, spawns[u.SeatIndex], &unitsBySeat, world, ruleset, tuning, currentTick)
				}
			} else {
				stepBaseAI(u, &unitsBySeat, world, ruleset, currentTick)
			}
			continue
		}
		if u.IsHarvester {
			stepHarvesterAIWithTuning(u, deliveryAnchors[u.SeatIndex], spawns[u.SeatIndex], world, detachedObjects, ruleset, tuning, resources, &harvCtx, onDelivery)
			if u.IsSquadLeader {
				updateLeaderFormationHeading(u)
			}
			continue
		}
		if (u.IsSquadLeader && u.SquadID > 0) || (u.IsCommandShip && u.BattalionID > 0) {
			key := squadKey{seat: u.SeatIndex, squadID: u.SquadID}
			squadHarv := squadHarvesters[key]
			if isRepairUnit(u) {
				stepRepairUnitAIWithCtx(u, primaryAnchors[u.SeatIndex], spawns[u.SeatIndex], nil, units, &unitsBySeat, world, ruleset, tuning, &combatCtx)
			} else {
				stepCombatUnitAIWithSquad(u, nil, squadHarv, squadCruiseCap[key], nil, primaryAnchors, spawns[u.SeatIndex], units, &unitsBySeat, seats, world, tuning, currentTick, &combatCtx)
			}
			updateLeaderFormationHeading(u)
			continue
		}
		followers = append(followers, u)
	}

	// Pass 2: Squad Wingmen, Battalion Followers, Repair Units, and Solo Combat Ships
	for _, u := range followers {
		key := squadKey{seat: u.SeatIndex, squadID: u.SquadID}
		leader := squadLeaders[key]
		squadHarv := squadHarvesters[key]
		anchor := battalionAnchors[squadKey{seat: u.SeatIndex, squadID: u.BattalionID}]
		if isRepairUnit(u) {
			stepRepairUnitAIWithCtx(u, primaryAnchors[u.SeatIndex], spawns[u.SeatIndex], leader, units, &unitsBySeat, world, ruleset, tuning, &combatCtx)
			continue
		}
		stepCombatUnitAIWithSquad(u, leader, squadHarv, 0, anchor, primaryAnchors, spawns[u.SeatIndex], units, &unitsBySeat, seats, world, tuning, currentTick, &combatCtx)
	}

	// Soft local neighbor avoidance & friendly return-corridor yielding so all own-faction units
	// actively part a lane for returning harvesters heading back to their resource holder (Base or Flagship).
	applyLocalUnitAvoidance(allUnits, deliveryAnchors, spawns, world)
}

// findSeatStationaryBase returns the living stationary Command Base (non-flagship IsBase)
// for a seat, or nil if the mode/seat has none.
func findSeatStationaryBase(seatIdx int8, unitsBySeat *[MaxSeats][]*Unit) *Unit {
	if seatIdx < 0 || int(seatIdx) >= MaxSeats {
		return nil
	}
	for _, u := range unitsBySeat[seatIdx] {
		if u != nil && !u.IsDestroyed && u.IsBase && u.UnitType != "flagship" {
			return u
		}
	}
	return nil
}

// resolveDeliveryAnchors resolves where harvesters deliver resources:
// the faction's stationary Base when alive (Base Defense), else its PrimaryAnchor (Flagship Battle).
func resolveDeliveryAnchors(units map[string]*Unit, unitsBySeat *[MaxSeats][]*Unit, seats *[MaxSeats]Seat, primary [MaxSeats]*Unit) [MaxSeats]*Unit {
	var anchors [MaxSeats]*Unit
	for s := 0; s < MaxSeats; s++ {
		if seats != nil && seats[s].BaseUnitID != "" {
			if u := units[seats[s].BaseUnitID]; u != nil && !u.IsDestroyed && u.UnitType != "flagship" {
				anchors[s] = u
				continue
			}
		}
		for _, u := range unitsBySeat[s] {
			if u != nil && !u.IsDestroyed && u.IsBase && u.UnitType != "flagship" {
				anchors[s] = u
				break
			}
		}
		if anchors[s] == nil {
			anchors[s] = primary[s]
		}
	}
	return anchors
}

// resolvePrimaryAnchors resolves each seat's active faction anchor: Flagship while alive,
// flipping automatically to the faction's Base when the Flagship is destroyed.
func resolvePrimaryAnchors(units map[string]*Unit, unitsBySeat *[MaxSeats][]*Unit, seats *[MaxSeats]Seat) [MaxSeats]*Unit {
	var anchors [MaxSeats]*Unit
	for s := 0; s < MaxSeats; s++ {
		if seats != nil && seats[s].FlagshipUnitID != "" {
			if u := units[seats[s].FlagshipUnitID]; u != nil && !u.IsDestroyed {
				anchors[s] = u
				continue
			}
		}
		for _, u := range unitsBySeat[s] {
			if u != nil && !u.IsDestroyed && u.IsBase && u.UnitType == "flagship" {
				anchors[s] = u
				break
			}
		}
		if anchors[s] != nil {
			continue
		}
		if seats != nil && seats[s].BaseUnitID != "" {
			if u := units[seats[s].BaseUnitID]; u != nil && !u.IsDestroyed {
				anchors[s] = u
				continue
			}
		}
		for _, u := range unitsBySeat[s] {
			if u != nil && !u.IsDestroyed && u.IsBase {
				anchors[s] = u
				break
			}
		}
	}
	return anchors
}

func isRepairUnit(u *Unit) bool {
	if u.IsBase || u.IsHarvester || u.IsCommandShip {
		return false
	}
	return u.HealRatePerSec > 0
}

// stepUnitShieldRegen applies each unit's own configured ShieldRegenRate after ShieldRegenDelaySec out of combat.
// Bases, Flagships, and mobile ships each use their own separate spa_unit_configs values (0 disables regen).
func stepUnitShieldRegen(u *Unit, currentTick uint64) {
	if u == nil || u.IsDestroyed || u.ShieldRegenRate <= 0 || u.ShieldBase <= 0 {
		return
	}
	delaySec := u.ShieldRegenDelaySec
	if delaySec < 0 {
		delaySec = 0
	}
	delayTicks := uint64(math.Round(delaySec * TickRateHz))
	if !u.Brain.BypassShieldRegenDelay && currentTick < u.LastDamagedTick+delayTicks {
		return
	}
	perTick := u.ShieldRegenRate / TickRateHz
	if u.UnifiedVitals {
		if u.UnifiedShield < u.ShieldBase {
			u.UnifiedShield = math.Min(u.ShieldBase, u.UnifiedShield+perTick)
		}
		return
	}
	if u.Shields.Front < u.ShieldBase {
		u.Shields.Front = math.Min(u.ShieldBase, u.Shields.Front+perTick)
	}
	if u.Shields.Rear < u.ShieldBase {
		u.Shields.Rear = math.Min(u.ShieldBase, u.Shields.Rear+perTick)
	}
	if u.Shields.Port < u.ShieldBase {
		u.Shields.Port = math.Min(u.ShieldBase, u.Shields.Port+perTick)
	}
	if u.Shields.Starboard < u.ShieldBase {
		u.Shields.Starboard = math.Min(u.ShieldBase, u.Shields.Starboard+perTick)
	}
}

func unitEnvSpeedScale(u *Unit, world *WorldState, tuning models.SPATuningConfig) float64 {
	if u.ExtendedStats.IsStationaryAfterDeployment {
		return 0
	}
	drag := u.EnvDragScale
	if drag <= 0 {
		drag = 1.0
	}
	cryo := 1.0
	if world != nil {
		cryo = world.CryoSpeedMultiplierWithFloor(u.Pos, u.SeatIndex, tuning.CryoMinSpeedFloor)
	}
	scale := drag * cryo
	if !u.IsBase && !u.UnifiedVitals && u.HullBase > 0 {
		rearRatio := clampFloat(u.Hull.Rear/u.HullBase, 0, 1)
		if u.ExtendedStats.RearHullBoostScalingEnabled {
			scale *= 0.45 + 0.55*rearRatio
		}
		if u.ExtendedStats.AftQuadrantPropulsionPenalty && rearRatio < 0.6 {
			scale *= 0.65 + 0.35*(rearRatio/0.6)
		}
	}
	if scale < tuning.CryoMinSpeedFloor {
		scale = tuning.CryoMinSpeedFloor
	}
	return scale
}

func averageShieldRatio(u *Unit) float64 {
	if u.ShieldBase <= 0 {
		return 1.0
	}
	if u.UnifiedVitals {
		return clampFloat(u.UnifiedShield/u.ShieldBase, 0, 1)
	}
	avg := (u.Shields.Front + u.Shields.Rear + u.Shields.Port + u.Shields.Starboard) / 4.0
	return clampFloat(avg/u.ShieldBase, 0, 1)
}

func averageHullRatio(u *Unit) float64 {
	if u.HullBase <= 0 {
		return 1.0
	}
	if u.UnifiedVitals {
		return clampFloat(u.UnifiedHull/u.HullBase, 0, 1)
	}
	avg := (u.Hull.Front + u.Hull.Rear + u.Hull.Port + u.Hull.Starboard) / 4.0
	return clampFloat(avg/u.HullBase, 0, 1)
}

// minHullRatio returns the lowest single-quadrant hull ratio on 4-quadrant ships
// (or unified hull ratio on unified-vital units), matching lethal single-quadrant failure.
func minHullRatio(u *Unit) float64 {
	if u.HullBase <= 0 {
		return 1.0
	}
	if u.UnifiedVitals {
		return clampFloat(u.UnifiedHull/u.HullBase, 0, 1)
	}
	minH := math.Min(math.Min(u.Hull.Front, u.Hull.Rear), math.Min(u.Hull.Port, u.Hull.Starboard))
	return clampFloat(minH/u.HullBase, 0, 1)
}

func combinedHealthRatio(u *Unit) float64 {
	if u.ShieldBase > 0 {
		return clampFloat(averageHullRatio(u)*0.65+averageShieldRatio(u)*0.35, 0, 1)
	}
	return averageHullRatio(u)
}

func formatSeatLabel(seatIdx int8) string {
	return "seat-" + CardinalSeatKey(seatIdx)
}
