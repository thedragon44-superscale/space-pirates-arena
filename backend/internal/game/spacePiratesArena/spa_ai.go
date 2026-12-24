package spacePiratesArena

import (
	"math"

	"space-pirates-arena-server/internal/game/envphysics"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

const (
	cargoPickupRadius      = 52.0
	flankHoldTicks         = 36
	rcsVelocityBlend       = 0.28
	squadLeashRadius       = 210.0
	baseAggroRange         = 360.0
	harvestOrbitOffset     = 34.0
	selfDefenseWindowTicks = 4 * TickRateHz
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

// ============================================================================
// 1. CORNER COMMAND BASE (UNIFIED SHIELD REGEN + POINT-DEFENSE TURRET)
// ============================================================================

func stepBaseAI(u *Unit, unitsBySeat *[MaxSeats][]*Unit, world *WorldState, ruleset models.SPARuleset, currentTick uint64) {
	u.Vel = Vec2{}
	u.IsFiring = false

	if !ruleset.BasePointDefenseEnabled {
		u.AIState = "HOLD"
		return
	}

	var target *Unit
	bestDist := unitEffectiveFireRange(u)
	if bestDist <= 0 {
		bestDist = baseAggroRange
	}
	if ruleset.BaseSafeZoneRadius > bestDist {
		bestDist = ruleset.BaseSafeZoneRadius
	}
	bestDistSq := bestDist * bestDist
	for seatIdx := int8(0); seatIdx < MaxSeats; seatIdx++ {
		if seatIdx == u.SeatIndex {
			continue
		}
		for _, other := range unitsBySeat[seatIdx] {
			if other.IsBase || other.IsStealthed {
				continue
			}
			dx := other.Pos.X - u.Pos.X
			dy := other.Pos.Y - u.Pos.Y
			dSq := dx*dx + dy*dy
			if dSq <= bestDistSq && world.HasLineOfSight(u.Pos, other.Pos) {
				bestDistSq = dSq
				target = other
			}
		}
	}

	if target == nil {
		u.AIState = "HOLD"
		return
	}

	u.AIState = "DEFEND"
	aimAngle, _, _ := computeInterceptAim(u, target)
	u.Angle = rotateTowards(u.Angle, aimAngle, math.Max(0.08, u.TurnRate))
	if angleDiffAbs(u.Angle, aimAngle) < 0.22 {
		u.IsFiring = true
	}
}

// ============================================================================
// 1b. MOBILE FLAGSHIP MANUAL CONTROL (HUMAN PLAYERS) & AI (HOLD / ADVANCE / SUPPORT / EVADE)
// ============================================================================

const flagshipManualDeadmanTicks = TickRateHz / 2 // 0.5s deadman timeout (30 ticks at 60Hz)

func stepFlagshipManual(
	u *Unit,
	seat *Seat,
	world *WorldState,
	tuning models.SPATuningConfig,
	currentTick uint64,
) {
	u.AIState = "PILOT"
	u.IsFiring = false

	// Mobile flagships (u.Speed > 0) must remain pilotable even if legacy extended_stats
	// marks IsStationaryAfterDeployment.
	speedScale := 1.0
	if u.ExtendedStats.IsStationaryAfterDeployment {
		u.ExtendedStats.IsStationaryAfterDeployment = false
		speedScale = unitEnvSpeedScale(u, world, tuning)
		u.ExtendedStats.IsStationaryAfterDeployment = true
	} else {
		speedScale = unitEnvSpeedScale(u, world, tuning)
	}
	effSpeed := u.Speed * speedScale
	turnRate := math.Max(0.03, u.TurnRate) * 1.5

	// Rotate toward mouse world target (kept active even between movement pulses so ship tracks cursor;
	// 16px deadzone prevents rapid 180-degree oscillation when flying directly over the pointer).
	if seat.ManualHasAim {
		dx := seat.ManualAimX - u.Pos.X
		dy := seat.ManualAimY - u.Pos.Y
		if dx*dx+dy*dy > 256.0 {
			desiredAngle := math.Atan2(dy, dx)
			u.Angle = rotateTowards(u.Angle, desiredAngle, turnRate)
		}
	}

	// Deadman timeout: zero thrust & fire if client stopped sending input packets
	// (e.g. lost connection, blurred tab, or opened a modal without final zero frame).
	inputFresh := seat.ManualLastInputTick > 0 && currentTick <= seat.ManualLastInputTick+flagshipManualDeadmanTicks
	fwd := 0.0
	strafe := 0.0
	firing := false
	if inputFresh {
		fwd = seat.ManualMoveForward
		strafe = seat.ManualMoveStrafe
		firing = seat.ManualFire
	}

	// Clamp & normalize directional vector so diagonal W+A/W+D never exceeds 1.0x speed
	mag := math.Hypot(fwd, strafe)
	if mag > 1.0 {
		fwd /= mag
		strafe /= mag
	}

	// Ship-relative thrust in Y-down screen/world coordinates:
	//   forward (W = +1, S = -1) -> (cos(a), sin(a))
	//   strafe  (D = +1, A = -1) -> (-sin(a), cos(a))  [visually right of heading in Y-down]
	const flagshipVelBlend = 0.16
	if fwd != 0 || strafe != 0 {
		cosA := math.Cos(u.Angle)
		sinA := math.Sin(u.Angle)
		dirX := cosA*fwd - sinA*strafe
		dirY := sinA*fwd + cosA*strafe
		targetVx := dirX*effSpeed + u.EnvAccel.X
		targetVy := dirY*effSpeed + u.EnvAccel.Y
		u.Vel.X += (targetVx - u.Vel.X) * flagshipVelBlend
		u.Vel.Y += (targetVy - u.Vel.Y) * flagshipVelBlend
	} else {
		u.Vel.X = u.Vel.X*0.85 + u.EnvAccel.X*flagshipVelBlend
		u.Vel.Y = u.Vel.Y*0.85 + u.EnvAccel.Y*flagshipVelBlend
		if math.Hypot(u.Vel.X, u.Vel.Y) < 0.05 {
			u.Vel = Vec2{}
		}
	}

	clampUnitPos(u, world)
	// Cancel outward wall-normal velocity when pressed against an arena boundary so sliding
	// along walls and reversing off edges is crisp and client dead-reckoning never pushes past bounds.
	edgePad := math.Max(28.0, UnitHitboxRadius(u)+4.0)
	if u.Pos.X <= edgePad && u.Vel.X < 0 {
		u.Vel.X = 0
	} else if u.Pos.X >= world.ArenaWidth-edgePad && u.Vel.X > 0 {
		u.Vel.X = 0
	}
	if u.Pos.Y <= edgePad && u.Vel.Y < 0 {
		u.Vel.Y = 0
	} else if u.Pos.Y >= world.ArenaHeight-edgePad && u.Vel.Y > 0 {
		u.Vel.Y = 0
	}

	if firing && u.CanFire {
		u.IsFiring = true
	}
}

func stepFlagshipAI(
	u *Unit,
	navMode SpacePiratesArena.FlagshipNavMode,
	homeAnchor Vec2,
	unitsBySeat *[MaxSeats][]*Unit,
	world *WorldState,
	ruleset models.SPARuleset,
	tuning models.SPATuningConfig,
	currentTick uint64,
) {
	u.IsFiring = false

	effSpeed := u.Speed * unitEnvSpeedScale(u, world, tuning)
	turnRate := math.Max(0.03, u.TurnRate)
	weaponRange := u.ProjectileRange
	if weaponRange <= 0 {
		weaponRange = baseAggroRange
	}
	optRange := u.OptimalRange
	if optRange <= 0 {
		optRange = weaponRange * 0.78
	}

	// Find best fire target in weapon range (can target both enemy flagships & enemy ships)
	var fireTarget *Unit
	bestFireScore := math.MaxFloat64
	weaponRangeSq := weaponRange * weaponRange

	// Also track nearest enemy flagship & nearest enemy unit overall for ADVANCE / EVADE
	var nearestEnemyFlagship *Unit
	bestEnemyFlagDistSq := math.MaxFloat64
	var nearestEnemy *Unit
	bestEnemyDistSq := math.MaxFloat64

	for seatIdx := int8(0); seatIdx < MaxSeats; seatIdx++ {
		if seatIdx == u.SeatIndex {
			continue
		}
		for _, other := range unitsBySeat[seatIdx] {
			if other == nil || other.IsDestroyed || other.IsStealthed {
				continue
			}
			dx := other.Pos.X - u.Pos.X
			dy := other.Pos.Y - u.Pos.Y
			dSq := dx*dx + dy*dy

			if other.IsBase && dSq < bestEnemyFlagDistSq {
				bestEnemyFlagDistSq = dSq
				nearestEnemyFlagship = other
			}
			if dSq < bestEnemyDistSq {
				bestEnemyDistSq = dSq
				nearestEnemy = other
			}
			if u.CanFire && dSq <= weaponRangeSq && world.HasLineOfSight(u.Pos, other.Pos) {
				score := dSq
				if other.IsBase {
					score *= 0.82 // slight preference for enemy flagship in range
				}
				if score < bestFireScore {
					bestFireScore = score
					fireTarget = other
				}
			}
		}
	}

	aimAngle := u.Angle
	if fireTarget != nil {
		aimAngle, _, _ = computeInterceptAim(u, fireTarget)
	}

	const flagshipVelBlend = 0.16

	brakeAndAim := func(fireArc float64) {
		u.Vel.X *= 0.85
		u.Vel.Y *= 0.85
		if math.Hypot(u.Vel.X, u.Vel.Y) < 0.05 {
			u.Vel = Vec2{}
		}
		clampUnitPos(u, world)
		if fireTarget != nil {
			u.Angle = rotateTowards(u.Angle, aimAngle, turnRate*1.35)
			if u.CanFire && angleDiffAbs(u.Angle, aimAngle) < fireArc {
				u.IsFiring = true
			}
		}
	}

	steerToPoint := func(dest Vec2, arriveSlowR float64, fireArc float64) {
		dx := dest.X - u.Pos.X
		dy := dest.Y - u.Pos.Y
		dist := math.Hypot(dx, dy)
		var course float64
		if evade, urgent := ComputeHazardAvoidanceVector(u, world); urgent {
			course = math.Atan2(evade.Y, evade.X)
		} else {
			course = steerAroundObstaclesToDest(u, dest, 0, world)
		}

		// Orient nose toward fireTarget when close to firing position, otherwise turn toward travel course
		if fireTarget != nil && dist <= math.Max(arriveSlowR*1.4, 220.0) {
			u.Angle = rotateTowards(u.Angle, aimAngle, turnRate*1.25)
		} else {
			u.Angle = rotateTowards(u.Angle, course, turnRate)
		}

		// Capital decoupled RCS thrust: velocity always tracks `course` with arrival slowdown and
		// gentle alignment modulation so slow turn rates NEVER trap the flagship orbiting a point.
		arriveScale := 1.0
		if arriveSlowR > 0 && dist < arriveSlowR {
			arriveScale = clampFloat(dist/arriveSlowR, 0.25, 1.0)
		}
		align := math.Cos(angleDiffAbs(u.Angle, course))
		alignScale := 0.58 + 0.42*((align+1.0)*0.5)
		targetSpd := effSpeed * arriveScale * alignScale
		targetVx := math.Cos(course)*targetSpd + u.EnvAccel.X
		targetVy := math.Sin(course)*targetSpd + u.EnvAccel.Y
		u.Vel.X += (targetVx - u.Vel.X) * flagshipVelBlend
		u.Vel.Y += (targetVy - u.Vel.Y) * flagshipVelBlend
		clampUnitPos(u, world)

		if fireTarget != nil && u.CanFire && angleDiffAbs(u.Angle, aimAngle) < fireArc {
			u.IsFiring = true
		}
	}

	// Even in HOLD, sidestep imminent lethal hazards (comets / gas cores)
	if evade, urgent := ComputeHazardAvoidanceVector(u, world); urgent && navMode == SpacePiratesArena.FlagshipNavModeHold {
		u.AIState = "EVADE"
		evadeAngle := math.Atan2(evade.Y, evade.X)
		evadeDest := Vec2{
			X: clampFloat(u.Pos.X+math.Cos(evadeAngle)*240.0, 110, world.ArenaWidth-110),
			Y: clampFloat(u.Pos.Y+math.Sin(evadeAngle)*240.0, 110, world.ArenaHeight-110),
		}
		steerToPoint(evadeDest, 60.0, 0.42)
		return
	}

	switch navMode {
	case SpacePiratesArena.FlagshipNavModeAdvance:
		u.AIState = "ADVANCE"
		u.FlagshipHasCover = false
		advTarget := nearestEnemyFlagship
		if advTarget == nil {
			advTarget = nearestEnemy
		}
		if advTarget == nil {
			u.FlagshipHolding = true
			brakeAndAim(0.32)
			return
		}
		dist := math.Hypot(advTarget.Pos.X-u.Pos.X, advTarget.Pos.Y-u.Pos.Y)
		hasLOS := world.HasLineOfSight(u.Pos, advTarget.Pos)
		holdEnter := optRange * 0.94
		holdExit := optRange * 1.12
		if u.FlagshipHolding {
			if dist > holdExit || !hasLOS {
				u.FlagshipHolding = false
			}
		} else if dist <= holdEnter && hasLOS {
			u.FlagshipHolding = true
		}

		if !u.FlagshipHolding {
			steerToPoint(advTarget.Pos, math.Max(120.0, optRange*0.45), 0.38)
		} else {
			// Hold optimal engagement range and bring guns to bear
			if fireTarget == nil {
				fireTarget = advTarget
				aimAngle, _, _ = computeInterceptAim(u, advTarget)
			}
			brakeAndAim(0.34)
		}

	case SpacePiratesArena.FlagshipNavModeSupport:
		u.AIState = "SUPPORT"
		u.FlagshipHasCover = false
		// Priority 1: Friendly harvesters (under fire > carrying cargo > sticky current > nearest)
		// Fallback: Nearest friendly combat ship
		var bestHarv *Unit
		bestHarvScore := math.MaxFloat64
		var nearestCombat *Unit
		bestCombatDistSq := math.MaxFloat64

		for _, ally := range unitsBySeat[u.SeatIndex] {
			if ally == nil || ally.IsDestroyed || ally.ID == u.ID || ally.IsBase {
				continue
			}
			dx := ally.Pos.X - u.Pos.X
			dy := ally.Pos.Y - u.Pos.Y
			dSq := dx*dx + dy*dy
			if ally.IsHarvester {
				score := math.Sqrt(dSq)
				if ally.LastAttackedTick > 0 && currentTick <= ally.LastAttackedTick+3*TickRateHz {
					score -= 800.0
				}
				if ally.CargoHeld > 0 {
					score -= 220.0
				}
				if ally.ID == u.FlagshipEscortID {
					score -= 260.0 // stickiness prevents bouncing between two equidistant harvesters
				}
				if score < bestHarvScore {
					bestHarvScore = score
					bestHarv = ally
				}
			} else if dSq < bestCombatDistSq {
				bestCombatDistSq = dSq
				nearestCombat = ally
			}
		}

		escortTarget := bestHarv
		if escortTarget == nil {
			escortTarget = nearestCombat
		}
		if escortTarget == nil {
			u.FlagshipEscortID = ""
			u.FlagshipHolding = true
			brakeAndAim(0.32)
			return
		}
		u.FlagshipEscortID = escortTarget.ID

		escortDist := math.Max(120.0, u.RallyAuraRadius*0.44)
		dist := math.Hypot(escortTarget.Pos.X-u.Pos.X, escortTarget.Pos.Y-u.Pos.Y)
		if u.FlagshipHolding {
			if dist > escortDist*1.28 {
				u.FlagshipHolding = false
			}
		} else if dist <= escortDist*0.92 {
			u.FlagshipHolding = true
		}

		if !u.FlagshipHolding {
			steerToPoint(escortTarget.Pos, escortDist, 0.42)
		} else {
			brakeAndAim(0.36)
		}

	case SpacePiratesArena.FlagshipNavModeEvade:
		u.AIState = "EVADE"
		threat := nearestEnemy
		if threat == nil {
			threat = nearestEnemyFlagship
		}

		// Priority 1: Hide behind a nearby projectile-blocking map object (sticky cover spot with re-eval cooldown)
		if threat != nil {
			needReeval := !u.FlagshipHasCover ||
				currentTick >= u.FlagshipCoverTick+45 ||
				world.HasLineOfSight(u.FlagshipCoverPos, threat.Pos) ||
				!isPointClearOfSolidObstacles(u.FlagshipCoverPos, UnitHitboxRadius(u)+8.0, world)
			if needReeval {
				if coverPt, found := findProjectileBlockingCoverPoint(u, threat.Pos, world); found {
					u.FlagshipCoverPos = coverPt
					u.FlagshipHasCover = true
					u.FlagshipCoverTick = currentTick
				} else {
					u.FlagshipHasCover = false
				}
			}

			if u.FlagshipHasCover {
				coverDist := math.Hypot(u.FlagshipCoverPos.X-u.Pos.X, u.FlagshipCoverPos.Y-u.Pos.Y)
				inShadow := !world.HasLineOfSight(u.Pos, threat.Pos)
				if (inShadow && coverDist <= 85.0) || coverDist <= 42.0 {
					u.FlagshipHolding = true
					brakeAndAim(0.42)
					return
				}
				u.FlagshipHolding = false
				steerToPoint(u.FlagshipCoverPos, 130.0, 0.48)
				return
			}

			// Fallback: Evade away from threat blended with safe return bias toward home anchor
			awayX := u.Pos.X - threat.Pos.X
			awayY := u.Pos.Y - threat.Pos.Y
			awayLen := math.Hypot(awayX, awayY)
			if awayLen < 1e-3 {
				awayX, awayY, awayLen = 1, 0, 1
			}
			awayX /= awayLen
			awayY /= awayLen

			homeX := homeAnchor.X - u.Pos.X
			homeY := homeAnchor.Y - u.Pos.Y
			homeLen := math.Hypot(homeX, homeY)
			if homeLen > 1e-3 {
				homeX /= homeLen
				homeY /= homeLen
			}
			dest := Vec2{
				X: clampFloat(u.Pos.X+(awayX*0.75+homeX*0.25)*320.0, 130, world.ArenaWidth-130),
				Y: clampFloat(u.Pos.Y+(awayY*0.75+homeY*0.25)*320.0, 130, world.ArenaHeight-130),
			}
			steerToPoint(dest, 110.0, 0.48)
			return
		}

		// No active enemy threats — return gently toward home anchor
		u.FlagshipHasCover = false
		homeDist := math.Hypot(homeAnchor.X-u.Pos.X, homeAnchor.Y-u.Pos.Y)
		if u.FlagshipHolding {
			if homeDist > 125.0 {
				u.FlagshipHolding = false
			}
		} else if homeDist <= 75.0 {
			u.FlagshipHolding = true
		}
		if !u.FlagshipHolding {
			steerToPoint(homeAnchor, 140.0, 0.35)
		} else {
			brakeAndAim(0.32)
		}

	default:
		// HOLD: anchor position, orient weapons toward threats in range
		u.AIState = "HOLD"
		u.FlagshipHasCover = false
		u.FlagshipHolding = true
		brakeAndAim(0.30)
	}
}

// findProjectileBlockingCoverPoint locates the best tactical shadow spot behind a
// projectile-blocking map object (object sits directly between threatPos and flagship).
func findProjectileBlockingCoverPoint(u *Unit, threatPos Vec2, world *WorldState) (Vec2, bool) {
	if world == nil || world.Env == nil || len(world.Env.Objects) == 0 {
		return Vec2{}, false
	}

	shipR := UnitHitboxRadius(u)
	var bestPt Vec2
	bestScore := math.MaxFloat64
	found := false

	for _, obj := range world.Env.Objects {
		if obj == nil || obj.Physics.ProjectileBehavior != "block" || len(obj.Components) == 0 {
			continue
		}
		if obj.BoundingRadius < 32.0 {
			continue
		}

		// Shadow vector pointing from threat through obstacle center to the shielded side
		dx := obj.Center.X - threatPos.X
		dy := obj.Center.Y - threatPos.Y
		dThreatToObj := math.Hypot(dx, dy)
		if dThreatToObj < 1e-3 {
			continue
		}
		ux, uy := dx/dThreatToObj, dy/dThreatToObj
		coverOffset := obj.BoundingRadius + shipR + 44.0
		coverPt := Vec2{
			X: clampFloat(obj.Center.X+ux*coverOffset, 90, world.ArenaWidth-90),
			Y: clampFloat(obj.Center.Y+uy*coverOffset, 90, world.ArenaHeight-90),
		}

		// Ensure the clamped cover spot breaks line of sight from threatPos and doesn't overlap solid obstacles
		if world.HasLineOfSight(coverPt, threatPos) || !isPointClearOfSolidObstacles(coverPt, shipR+10.0, world) {
			continue
		}

		travelDist := math.Hypot(coverPt.X-u.Pos.X, coverPt.Y-u.Pos.Y)
		if travelDist > 1250.0 {
			continue
		}
		// Prefer closer cover spots that are not directly on top of the threat
		dCoverToThreat := math.Hypot(coverPt.X-threatPos.X, coverPt.Y-threatPos.Y)
		score := travelDist - math.Min(350.0, dCoverToThreat*0.25)
		if score < bestScore {
			bestScore = score
			bestPt = coverPt
			found = true
		}
	}

	return bestPt, found
}

// ============================================================================
// 2. HARVESTER AI (SCOOP DROPS -> MINE PASSING NODES -> RETURN TO BASE)
// ============================================================================

// harvesterFieldContext tracks live per-tick harvester node/cluster/drop reservations and
// unit positions so harvesters fan out across available resource nodes and avoid warzones.
type harvesterFieldContext struct {
	unitsBySeat       *[MaxSeats][]*Unit
	currentTick       uint64
	nodeHarvBySeat    [MaxSeats]map[uint32]int
	clusterHarvBySeat [MaxSeats]map[uint32]int
	nodeAllHarv       map[uint32]int
	dropClaimedBySeat [MaxSeats]map[uint32]int
	nav               *harvesterNavCache
}

func buildHarvesterFieldContext(unitsBySeat *[MaxSeats][]*Unit, currentTick uint64) harvesterFieldContext {
	ctx := harvesterFieldContext{
		unitsBySeat: unitsBySeat,
		currentTick: currentTick,
		nodeAllHarv: make(map[uint32]int, 16),
	}
	for s := 0; s < MaxSeats; s++ {
		ctx.nodeHarvBySeat[s] = make(map[uint32]int, 8)
		ctx.clusterHarvBySeat[s] = make(map[uint32]int, 8)
		ctx.dropClaimedBySeat[s] = make(map[uint32]int, 4)
		for _, u := range unitsBySeat[s] {
			if u == nil || u.IsDestroyed || !u.IsHarvester {
				continue
			}
			if u.TargetCargoDropID != 0 {
				ctx.dropClaimedBySeat[s][u.TargetCargoDropID]++
			}
			if u.AIState != "RETURN" && u.TargetNodeID != 0 {
				ctx.nodeHarvBySeat[s][u.TargetNodeID]++
				ctx.nodeAllHarv[u.TargetNodeID]++
				if u.TargetClusterID != 0 {
					ctx.clusterHarvBySeat[s][u.TargetClusterID]++
				}
			}
		}
	}
	return ctx
}

func (ctx *harvesterFieldContext) releaseNodeReservation(seatIdx int8, nodeID, clusterID uint32) {
	if ctx == nil || seatIdx < 0 || int(seatIdx) >= MaxSeats || nodeID == 0 {
		return
	}
	if c := ctx.nodeHarvBySeat[seatIdx][nodeID]; c > 0 {
		ctx.nodeHarvBySeat[seatIdx][nodeID] = c - 1
	}
	if c := ctx.nodeAllHarv[nodeID]; c > 0 {
		ctx.nodeAllHarv[nodeID] = c - 1
	}
	if clusterID != 0 {
		if c := ctx.clusterHarvBySeat[seatIdx][clusterID]; c > 0 {
			ctx.clusterHarvBySeat[seatIdx][clusterID] = c - 1
		}
	}
}

func (ctx *harvesterFieldContext) addNodeReservation(seatIdx int8, nodeID, clusterID uint32) {
	if ctx == nil || seatIdx < 0 || int(seatIdx) >= MaxSeats || nodeID == 0 {
		return
	}
	ctx.nodeHarvBySeat[seatIdx][nodeID]++
	ctx.nodeAllHarv[nodeID]++
	if clusterID != 0 {
		ctx.clusterHarvBySeat[seatIdx][clusterID]++
	}
}

// isHarvesterSpecialty enforces strict specialty-only node harvesting: a harvester may only mine
// a resource whose configured HarvesterUnitClass matches u.UnitType.
func isHarvesterSpecialty(unitType, resourceKey string, resources map[string]models.SPAResource) bool {
	if len(resources) == 0 {
		return true
	}
	resCfg, ok := resources[resourceKey]
	if !ok {
		return false
	}
	return resCfg.HarvesterUnitClass != "" && resCfg.HarvesterUnitClass == unitType
}

func stepHarvesterAI(
	u *Unit,
	homeBase *Unit,
	world *WorldState,
	detachedObjects map[uint32]bool,
	ruleset models.SPARuleset,
	resources map[string]models.SPAResource,
	onDelivery HarvestDeliveryCallback,
) {
	tuning := models.NormalizeSPATuningConfig(ruleset.Tuning)
	spawn := world.SeatAnchor(u.SeatIndex, tuning.CornerBaseMargin)
	stepHarvesterAIWithTuning(u, homeBase, spawn, world, detachedObjects, ruleset, tuning, resources, nil, onDelivery)
}

func stepHarvesterAIWithTuning(
	u *Unit,
	homeBase *Unit,
	homeSpawn Vec2,
	world *WorldState,
	detachedObjects map[uint32]bool,
	ruleset models.SPARuleset,
	tuning models.SPATuningConfig,
	resources map[string]models.SPAResource,
	ctx *harvesterFieldContext,
	onDelivery HarvestDeliveryCallback,
) {
	u.IsFiring = false
	effSpeed := u.Speed * unitEnvSpeedScale(u, world, tuning)
	currentTick := uint64(0)
	if ctx != nil {
		currentTick = ctx.currentTick
	}

	if evade, urgent := ComputeHazardAvoidanceVector(u, world); urgent {
		u.AIState = "EVADE"
		desired := math.Atan2(evade.Y, evade.X)
		u.Angle = rotateTowards(u.Angle, desired, u.TurnRate*1.4)
		moveShip(u, effSpeed*1.1, world)
		return
	}

	homePos := homeSpawn
	if homeBase != nil && !homeBase.IsDestroyed {
		homePos = homeBase.Pos
	}
	offloadRadius := ruleset.BaseOffloadRadius
	if offloadRadius <= 0 {
		offloadRadius = 135.0
	}
	if homeBase != nil && !homeBase.IsDestroyed {
		if minDock := UnitHitboxRadius(homeBase) + UnitHitboxRadius(u) + 24.0; offloadRadius < minDock {
			offloadRadius = minDock
		}
	}

	deliverCargo := func() {
		delivered := u.CargoHeld
		isFullLoad := u.CargoCapacity > 0 && delivered >= u.CargoCapacity
		if isFullLoad && ruleset.FullCargoOffloadBonusPct > 0 {
			delivered = int32(math.Round(float64(delivered) * (1.0 + ruleset.FullCargoOffloadBonusPct)))
		}
		stolen := u.CarryingStolen
		resType := u.ResourceType
		u.CargoHeld = 0
		u.CargoFracAccum = 0
		u.CarryingStolen = false
		u.TargetCargoDropID = 0
		// Clear node binding on offload so harvester re-scores the full map for open, safe nodes
		u.TargetNodeID = 0
		u.TargetClusterID = 0
		u.NextNodeEvalTick = 0
		clearHarvesterNavPath(u)
		u.AIState = "SEEK"
		if onDelivery != nil && delivered > 0 {
			onDelivery(u.SeatIndex, delivered, stolen, resType, homePos)
		}
	}

	// Global full-cargo rule: never abort early while filling up; return only when completely full
	// (or already in RETURN / carrying partial cargo when no matching specialty node exists).
	shouldReturn := u.CargoCapacity > 0 && u.CargoHeld >= u.CargoCapacity

	if shouldReturn || u.AIState == "RETURN" {
		if u.CargoHeld <= 0 {
			u.AIState = "SEEK"
		} else {
			if u.AIState != "RETURN" && u.TargetNodeID != 0 {
				ctx.releaseNodeReservation(u.SeatIndex, u.TargetNodeID, u.TargetClusterID)
			}
			u.AIState = "RETURN"
			distHome := math.Hypot(homePos.X-u.Pos.X, homePos.Y-u.Pos.Y)
			if distHome <= offloadRadius {
				deliverCargo()
				return
			}
			waypoint := resolveHarvesterWaypoint(u, homePos, harvNavGoalReturn, offloadRadius+160.0, world, ctx)
			desired := steerAroundObstaclesToDest(u, waypoint, 0, world)
			u.Angle = rotateTowards(u.Angle, desired, u.TurnRate*1.15)
			moveShip(u, effSpeed*1.08, world)
			return
		}
	}

	// Validate currently assigned resource node (must remain in-bounds AND strictly specialty-matching)
	var targetNode *AsteroidNode
	if u.TargetNodeID != 0 {
		if detachedObjects[u.TargetClusterID] {
			ctx.releaseNodeReservation(u.SeatIndex, u.TargetNodeID, u.TargetClusterID)
			u.TargetClusterID = 0
			u.TargetNodeID = 0
		} else if node, inBounds := world.FindNodeByID(u.TargetNodeID); inBounds && isHarvesterSpecialty(u.UnitType, node.ResourceKey, resources) {
			targetNode = node
		} else {
			ctx.releaseNodeReservation(u.SeatIndex, u.TargetNodeID, u.TargetClusterID)
			u.TargetClusterID = 0
			u.TargetNodeID = 0
		}
	}

	// Do NOT detach from an active HARVEST node to chase a cargo drop; only scoop while seeking/approaching.
	isActivelyHarvesting := u.AIState == "HARVEST" && targetNode != nil

	// Priority 1: Stealable / dropped Cargo Pod (skip pods already claimed by another friendly harvester)
	if !isActivelyHarvesting {
		var drop *CargoDrop
		if u.TargetCargoDropID != 0 {
			drop = world.FindCargoDropByID(u.TargetCargoDropID)
			if drop == nil {
				u.TargetCargoDropID = 0
			}
		}
		if drop == nil && u.CargoHeld < u.CargoCapacity {
			drop = findBestUnclaimedCargoDrop(u, world, tuning.CargoSeekRange, ctx)
			if drop != nil {
				u.TargetCargoDropID = drop.ID
				if ctx != nil && u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
					ctx.dropClaimedBySeat[u.SeatIndex][drop.ID]++
				}
			}
		}
		if drop != nil && drop.Amount > 0 && u.CargoHeld < u.CargoCapacity {
			dist := math.Hypot(drop.Pos.X-u.Pos.X, drop.Pos.Y-u.Pos.Y)
			if dist <= tuning.CargoPickupRadius {
				space := u.CargoCapacity - u.CargoHeld
				take := drop.Amount
				if take > space {
					take = space
				}
				drop.Amount -= take
				u.CargoHeld += take
				if drop.ResourceType != SpacePiratesArena.ResourceTypeNone {
					u.ResourceType = drop.ResourceType
					u.ResourceKey = drop.ResourceKey
				}
				if drop.OriginalSeatIndex != u.SeatIndex {
					u.CarryingStolen = true
				}
				u.TargetCargoDropID = 0
				if u.CargoCapacity > 0 && u.CargoHeld >= u.CargoCapacity {
					u.AIState = "RETURN"
				}
				return
			}
			u.AIState = "SCOOP"
			desired := steerAroundObstaclesToDest(u, drop.Pos, 0, world)
			u.Angle = rotateTowards(u.Angle, desired, u.TurnRate*1.1)
			moveShip(u, effSpeed*1.05, world)
			return
		}
	}

	// Priority 2: Distributed specialty-only celestial resource node selection.
	// Never re-evaluate or detach while actively harvesting a valid node; only re-score in transit or when targetNode is nil.
	shouldReeval := targetNode == nil ||
		(ctx != nil && currentTick >= u.NextNodeEvalTick && u.AIState != "HARVEST")

	if shouldReeval {
		if chosen, ok := selectBestResourceNode(u, homePos, world, resources, tuning, ctx); ok {
			if chosen.ID != u.TargetNodeID {
				ctx.releaseNodeReservation(u.SeatIndex, u.TargetNodeID, u.TargetClusterID)
				u.TargetNodeID = chosen.ID
				u.TargetClusterID = chosen.ClusterID
				ctx.addNodeReservation(u.SeatIndex, chosen.ID, chosen.ClusterID)
				clearHarvesterNavPath(u)
			}
			targetNode = chosen
		}
		if ctx != nil {
			stagger := uint64(u.SeqID%20) * 2
			u.NextNodeEvalTick = currentTick + 55 + stagger
		}
	}

	if targetNode == nil {
		// No matching specialty node exists right now: deliver any carried cargo instead of idling with it.
		if u.CargoHeld > 0 {
			u.AIState = "RETURN"
			if math.Hypot(homePos.X-u.Pos.X, homePos.Y-u.Pos.Y) <= offloadRadius {
				deliverCargo()
				return
			}
			desired := steerAroundObstaclesToDest(u, homePos, 0, world)
			u.Angle = rotateTowards(u.Angle, desired, u.TurnRate*1.15)
			moveShip(u, effSpeed*1.08, world)
			return
		}
		u.AIState = "PATROL"
		patrolPt := computeHarvesterPatrolPoint(u, homePos, world)
		desired := steerAroundObstaclesToDest(u, patrolPt, 0, world)
		u.Angle = rotateTowards(u.Angle, desired, u.TurnRate)
		moveShip(u, effSpeed*0.75, world)
		return
	}

	dx := targetNode.Pos.X - u.Pos.X
	dy := targetNode.Pos.Y - u.Pos.Y
	dist := math.Hypot(dx, dy)
	effHarvestOrbit := math.Max(harvestOrbitOffset, UnitHitboxRadius(u)+14.0)
	mineRange := targetNode.Radius + effHarvestOrbit + 22.0

	if dist <= mineRange {
		if !isHarvesterSpecialty(u.UnitType, targetNode.ResourceKey, resources) {
			ctx.releaseNodeReservation(u.SeatIndex, u.TargetNodeID, u.TargetClusterID)
			u.TargetNodeID = 0
			u.TargetClusterID = 0
			clearHarvesterNavPath(u)
			u.AIState = "SEEK"
			return
		}
		if len(u.NavPath) > 0 {
			clearHarvesterNavPath(u)
		}
		u.AIState = "HARVEST"
		desired := math.Atan2(dy, dx)
		u.Angle = rotateTowards(u.Angle, desired, u.TurnRate*1.2)
		orbitDist := targetNode.Radius + effHarvestOrbit

		// Deterministic angular slot around the node (biased toward home base, fanned by SeqID)
		// so multiple harvesters on a rare node park around its perimeter instead of stacking.
		baseAngle := math.Atan2(homePos.Y-targetNode.Pos.Y, homePos.X-targetNode.Pos.X)
		slotSpread := [6]float64{0.0, 0.78, -0.78, 1.57, -1.57, math.Pi}
		slotAngle := baseAngle + slotSpread[u.SeqID%6]
		slotX := targetNode.Pos.X + math.Cos(slotAngle)*orbitDist
		slotY := targetNode.Pos.Y + math.Sin(slotAngle)*orbitDist
		sdx := slotX - u.Pos.X
		sdy := slotY - u.Pos.Y
		sdist := math.Hypot(sdx, sdy)
		var pullX, pullY float64
		if sdist > 3.0 {
			pullSpd := clampFloat(sdist*0.10, 0.0, math.Min(1.35, effSpeed*0.75))
			pullX = (sdx / sdist) * pullSpd
			pullY = (sdy / sdist) * pullSpd
		}
		u.Vel.X = targetNode.Vel.X + pullX + u.EnvAccel.X
		u.Vel.Y = targetNode.Vel.Y + pullY + u.EnvAccel.Y
		edgePad := math.Max(30.0, UnitHitboxRadius(u)+4.0)
		u.Pos.X = clampFloat(u.Pos.X+u.Vel.X, edgePad, world.ArenaWidth-edgePad)
		u.Pos.Y = clampFloat(u.Pos.Y+u.Vel.Y, edgePad, world.ArenaHeight-edgePad)

		ratePerSec := float64(u.HarvestRatePerSec)
		if ratePerSec <= 0 {
			ratePerSec = 10.0
		}
		if resCfg, ok := resources[targetNode.ResourceKey]; ok {
			if resCfg.DollarValuePerUnit > 0 {
				// Scale admin-configured resource dollar value by harvester extraction speed (10 = 1.0x baseline)
				ratePerSec = float64(resCfg.DollarValuePerUnit) * (ratePerSec / 10.0)
			} else {
				ratePerSec = (ratePerSec + float64(resCfg.YieldPerSec)) * 0.5
			}
			u.ResourceKey = resCfg.ResourceKey
			u.ResourceType = SpacePiratesArena.ResourceType(resCfg.EnumCode)
		} else if targetNode.ResourceType != SpacePiratesArena.ResourceTypeNone {
			u.ResourceType = targetNode.ResourceType
			u.ResourceKey = targetNode.ResourceKey
		}

		u.CargoFracAccum += ratePerSec / TickRateHz
		if u.CargoFracAccum >= 1.0 {
			whole := int32(math.Floor(u.CargoFracAccum))
			u.CargoFracAccum -= float64(whole)
			u.CargoHeld += whole
			if u.CargoHeld >= u.CargoCapacity {
				u.CargoHeld = u.CargoCapacity
				ctx.releaseNodeReservation(u.SeatIndex, u.TargetNodeID, u.TargetClusterID)
				u.AIState = "RETURN"
			}
		}
		return
	}

	u.AIState = "APPROACH"
	waypoint := resolveHarvesterWaypoint(u, targetNode.Pos, harvNavGoalApproach, math.Max(harvNavDirectDist, mineRange+120.0), world, ctx)
	ignoreID := uint32(0)
	if len(u.NavPath) <= 1 || math.Hypot(waypoint.X-targetNode.Pos.X, waypoint.Y-targetNode.Pos.Y) <= 40.0 {
		ignoreID = targetNode.ID
	}
	desired := steerAroundObstaclesToDest(u, waypoint, ignoreID, world)
	u.Angle = rotateTowards(u.Angle, desired, u.TurnRate)
	moveShip(u, effSpeed, world)
}

func findBestUnclaimedCargoDrop(u *Unit, world *WorldState, maxDist float64, ctx *harvesterFieldContext) *CargoDrop {
	if world == nil || len(world.CargoDrops) == 0 {
		return nil
	}
	var best *CargoDrop
	bestScore := math.MaxFloat64
	for _, d := range world.CargoDrops {
		if d == nil || d.Amount <= 0 {
			continue
		}
		dist := math.Hypot(d.Pos.X-u.Pos.X, d.Pos.Y-u.Pos.Y)
		if maxDist > 0 && dist > maxDist {
			continue
		}
		// Skip drops already claimed by a friendly harvester unless it's a huge drop that needs multiple trips
		if ctx != nil && u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
			claimed := ctx.dropClaimedBySeat[u.SeatIndex][d.ID]
			if claimed > 0 && u.CargoCapacity > 0 && int32(claimed)*u.CargoCapacity >= d.Amount {
				continue
			}
		}
		score := dist - float64(d.Amount)*0.6
		if score < bestScore {
			bestScore = score
			best = d
		}
	}
	return best
}

// selectBestResourceNode scores every in-bounds resource node by round-trip distance, specialty/yield,
// friendly crowding (per-node and per-cluster), and hostile combat presence so harvesters spread
// organically across all available nodes and avoid contested meatgrinders.
func selectBestResourceNode(
	u *Unit,
	homePos Vec2,
	world *WorldState,
	resources map[string]models.SPAResource,
	tuning models.SPATuningConfig,
	ctx *harvesterFieldContext,
) (*AsteroidNode, bool) {
	if world == nil {
		return nil, false
	}
	var best AsteroidNode
	bestScore := math.MaxFloat64
	found := false

	const (
		enemyThreatR    = 420.0
		enemyThreatRSq  = enemyThreatR * enemyThreatR
		enemyBaseR      = 540.0
		enemyBaseRSq    = enemyBaseR * enemyBaseR
		allyCoverR      = 380.0
		allyCoverRSq    = allyCoverR * allyCoverR
	)

	world.ForEachInBoundsResourceNode(func(node AsteroidNode) {
		var resCfg models.SPAResource
		hasRes := false
		if len(resources) > 0 {
			resCfg, hasRes = resources[node.ResourceKey]
			if !hasRes || resCfg.HarvesterUnitClass == "" || resCfg.HarvesterUnitClass != u.UnitType {
				return // strict specialty-only harvesting
			}
		}

		dShip := math.Hypot(node.Pos.X-u.Pos.X, node.Pos.Y-u.Pos.Y)
		dHome := math.Hypot(node.Pos.X-homePos.X, node.Pos.Y-homePos.Y)
		score := dShip + dHome*0.35

		if hasRes {
			yieldVal := float64(resCfg.DollarValuePerUnit)
			if yieldVal <= 0 {
				yieldVal = float64(resCfg.YieldPerSec)
			}
			score -= math.Min(260.0, yieldVal*2.2)
		}

		// Friendly & global crowding penalties (subtract self if currently holding this node)
		if ctx != nil && u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
			sameSeatNode := ctx.nodeHarvBySeat[u.SeatIndex][node.ID]
			if u.TargetNodeID == node.ID && u.AIState != "RETURN" && sameSeatNode > 0 {
				sameSeatNode--
			}
			sameSeatCluster := ctx.clusterHarvBySeat[u.SeatIndex][node.ClusterID]
			if u.TargetClusterID == node.ClusterID && u.AIState != "RETURN" && sameSeatCluster > 0 {
				sameSeatCluster--
			}
			enemyHarvNode := ctx.nodeAllHarv[node.ID] - ctx.nodeHarvBySeat[u.SeatIndex][node.ID]
			if enemyHarvNode < 0 {
				enemyHarvNode = 0
			}

			score += float64(sameSeatNode) * 980.0
			score += float64(sameSeatCluster) * 340.0
			score += float64(enemyHarvNode) * 180.0

			// Hostile combat threat vs friendly escort cover near this node
			if ctx.unitsBySeat != nil {
				threatPenalty := 0.0
				allyCover := 0.0
				for s := int8(0); s < MaxSeats; s++ {
					for _, other := range ctx.unitsBySeat[s] {
						if other == nil || other.IsDestroyed || other.ID == u.ID {
							continue
						}
						dx := other.Pos.X - node.Pos.X
						dy := other.Pos.Y - node.Pos.Y
						dSq := dx*dx + dy*dy
						if s == u.SeatIndex {
							if !other.IsHarvester && dSq <= allyCoverRSq {
								allyCover += 110.0
							}
							continue
						}
						if other.IsStealthed || other.IsHarvester {
							continue
						}
						if other.IsBase {
							if dSq <= enemyBaseRSq {
								threatPenalty += 780.0
							}
							continue
						}
						if dSq <= enemyThreatRSq {
							prox := 1.0 - math.Sqrt(dSq)/enemyThreatR
							threatPenalty += 220.0 + 260.0*prox
						}
					}
				}
				if allyCover > 240.0 {
					allyCover = 240.0
				}
				score += math.Max(0, threatPenalty-allyCover)
			}
		}

		// Hysteresis stickiness for current node to prevent mid-flight oscillation
		if u.TargetNodeID != 0 && node.ID == u.TargetNodeID {
			score -= 220.0
		}

		if score < bestScore {
			bestScore = score
			best = node
			found = true
		}
	})

	if !found {
		return nil, false
	}
	return &best, true
}

// computeHarvesterPatrolPoint assigns a distributed sector waypoint biased toward the harvester's
// flank/mid-ring instead of converging every idle harvester on map dead-center.
func computeHarvesterPatrolPoint(u *Unit, homePos Vec2, world *WorldState) Vec2 {
	cx, cy := world.ArenaWidth*0.5, world.ArenaHeight*0.5
	toCenterX := cx - homePos.X
	toCenterY := cy - homePos.Y
	baseAng := math.Atan2(toCenterY, toCenterX)
	// Fan idle harvesters across 5 distinct sector angles (-65°..+65° relative to home->center)
	fan := [5]float64{-1.12, -0.56, 0.56, 1.12, 0.0}
	ang := baseAng + fan[u.SeqID%5]
	radius := math.Min(world.ArenaWidth, world.ArenaHeight) * 0.34
	px := clampFloat(homePos.X+math.Cos(ang)*radius, 180.0, world.ArenaWidth-180.0)
	py := clampFloat(homePos.Y+math.Sin(ang)*radius, 180.0, world.ArenaHeight-180.0)
	return Vec2{X: px, Y: py}
}

// ============================================================================
// 3. AEGIS REPAIR AI (SEEK DAMAGED ALLY -> HEAL -> RETURN TO BASE -> RESUPPLY)
// ============================================================================

func stepRepairUnitAI(
	u *Unit,
	homeBase *Unit,
	homeSpawn Vec2,
	squadLeader *Unit,
	units map[string]*Unit,
	unitsBySeat *[MaxSeats][]*Unit,
	world *WorldState,
	ruleset models.SPARuleset,
	tuning models.SPATuningConfig,
) {
	stepRepairUnitAIWithCtx(u, homeBase, homeSpawn, squadLeader, units, unitsBySeat, world, ruleset, tuning, nil)
}

func stepRepairUnitAIWithCtx(
	u *Unit,
	homeBase *Unit,
	homeSpawn Vec2,
	squadLeader *Unit,
	units map[string]*Unit,
	unitsBySeat *[MaxSeats][]*Unit,
	world *WorldState,
	ruleset models.SPARuleset,
	tuning models.SPATuningConfig,
	combatCtx *combatFieldContext,
) {
	u.IsFiring = false
	effSpeed := u.Speed * unitEnvSpeedScale(u, world, tuning)

	isUnlimited := u.RepairSupplyMax < 0

	// Self-defense target for decoupled point-defense while healing or returning
	nearbyHostile := findOpportunisticInRangeTarget(u, unitsBySeat, world)

	// Urgent hazard avoidance
	if evade, urgent := ComputeHazardAvoidanceVector(u, world); urgent {
		u.AIState = "EVADE"
		evadeCourse := math.Atan2(evade.Y, evade.X)
		aiming := aimNoseAndFire(u, nearbyHostile, world)
		if !aiming {
			u.Angle = rotateTowards(u.Angle, evadeCourse, u.TurnRate*1.4)
		}
		applyDecoupledThrust(u, evadeCourse, effSpeed*1.1)
		clampUnitPos(u, world)
		return
	}

	homePos := homeSpawn
	if homeBase != nil && !homeBase.IsDestroyed {
		homePos = homeBase.Pos
	}
	offloadRadius := ruleset.BaseOffloadRadius
	if offloadRadius <= 0 {
		offloadRadius = 135.0
	}
	if homeBase != nil && !homeBase.IsDestroyed {
		if minDock := UnitHitboxRadius(homeBase) + UnitHitboxRadius(u) + 24.0; offloadRadius < minDock {
			offloadRadius = minDock
		}
	}

	// Resupply cycle (finite supply only — unlimited supply never depletes or resupplies)
	if !isUnlimited && u.RepairSupplyMax > 0 && (u.RepairSupply <= 0 || u.AIState == "RESUPPLY") {
		u.AIState = "RESUPPLY"
		u.RepairTargetID = ""
		distHome := math.Hypot(homePos.X-u.Pos.X, homePos.Y-u.Pos.Y)
		if distHome <= offloadRadius {
			// Recharge repair bay at Command Base (~2.0s full refill)
			u.Vel.X *= 0.80
			u.Vel.Y *= 0.80
			aimNoseAndFire(u, nearbyHostile, world)
			refillPerTick := u.RepairSupplyMax / (2.0 * TickRateHz)
			u.RepairSupply = math.Min(u.RepairSupplyMax, u.RepairSupply+refillPerTick)
			if u.RepairSupply >= u.RepairSupplyMax {
				u.RepairSupply = u.RepairSupplyMax
				u.AIState = "SEEK_ALLY"
			}
			return
		}
		aiming := aimNoseAndFire(u, nearbyHostile, world)
		moveTowardsPointDecoupled(u, homePos, effSpeed*1.08, offloadRadius*0.75, !aiming, world)
		clampUnitPos(u, world)
		return
	}

	// Repair unit disengagement when critically low hull (respects Pilot Brain disengage_hp_pct)
	if u.Brain.Hydrated && homeBase != nil && !homeBase.IsDestroyed {
		if disengage := u.Brain.EffectiveDisengageHPPct(); disengage > 0 {
			hullHealth := math.Min(averageHullRatio(u), minHullRatio(u))
			distHome := math.Hypot(homePos.X-u.Pos.X, homePos.Y-u.Pos.Y)
			if !u.Retreating {
				if hullHealth <= disengage && (u.ShieldBase <= 0 || averageShieldRatio(u) < 0.70) {
					u.Retreating = true
				}
			} else if hullHealth > math.Min(0.95, disengage+0.15) || (distHome <= 220.0 && (u.ShieldBase <= 0 || averageShieldRatio(u) >= 0.75)) {
				u.Retreating = false
			}
			if u.Retreating {
				u.AIState = "RETREAT"
				aiming := aimNoseAndFire(u, nearbyHostile, world)
				if distHome > 175.0 {
					moveTowardsPointDecoupled(u, homePos, effSpeed*1.08, 110.0, !aiming, world)
					clampUnitPos(u, world)
				} else {
					holdAtPrimaryAnchor(u, homeBase, homeSpawn, effSpeed, nearbyHostile, world)
					u.AIState = "RETREAT"
				}
				return
			}
		}
	}

	// Healing Loop dock-binding & healing_rebind_range hysteresis
	var healBoundVIP *Unit
	isHealingLoop := u.Doctrine == "healing_loop"
	if isHealingLoop {
		healBoundVIP = resolveHealingLoopVIP(u, squadLeader, tuning.HealingRebindRange, combatCtx)
	}

	// Pick or keep the most damaged friendly mobile ship (never heals Bases or Flagships)
	var patient *Unit
	if isHealingLoop {
		if healBoundVIP != nil {
			patient = findMostDamagedAllyInSquad(u, healBoundVIP.SquadID, unitsBySeat[u.SeatIndex])
		}
		if patient == nil && u.SquadID > 0 {
			patient = findMostDamagedAllyInSquad(u, u.SquadID, unitsBySeat[u.SeatIndex])
		}
		if patient == nil {
			healRange := u.RallyAuraRadius
			if healRange <= 0 {
				healRange = 180.0
			}
			secondaryScan := math.Max(healRange*2.5, 450.0)
			if cand := findMostDamagedAlly(u, units, unitsBySeat[u.SeatIndex]); cand != nil {
				if math.Hypot(cand.Pos.X-u.Pos.X, cand.Pos.Y-u.Pos.Y) <= secondaryScan {
					patient = cand
				}
			}
		}
	} else {
		patient = findMostDamagedAlly(u, units, unitsBySeat[u.SeatIndex])
	}
	if patient == nil {
		u.RepairTargetID = ""
		// Proactively top off at PrimaryAnchor if finite supply is below 50% and nobody needs healing right now
		if !isUnlimited && u.RepairSupplyMax > 0 && u.RepairSupply < u.RepairSupplyMax*0.50 {
			u.AIState = "RESUPPLY"
			return
		}
		// Hold pre-configured squad formation if wingman
		if !u.IsSquadLeader && squadLeader != nil && !squadLeader.IsDestroyed && squadLeader.ID != u.ID {
			u.AIState = "FORM"
			formPt := computeFormationSlot(squadLeader, u, u.Formation, u.SlotOffset)
			aiming := aimNoseAndFire(u, nearbyHostile, world)
			moveTowardsFormationSlot(u, formPt, squadLeader.Vel, effSpeed, !aiming, world)
			clampUnitPos(u, world)
			return
		}
		if isHealingLoop {
			if healBoundVIP != nil {
				u.AIState = "ESCORT"
				aiming := aimNoseAndFire(u, nearbyHostile, world)
				moveTowardsFormationSlot(u, healBoundVIP.Pos, healBoundVIP.Vel, effSpeed*0.95, !aiming, world)
				clampUnitPos(u, world)
				return
			}
			holdAtPrimaryAnchor(u, homeBase, homeSpawn, effSpeed, nearbyHostile, world)
			return
		}
		if vip := findBestFriendlyHarvesterToEscort(u, unitsBySeat[u.SeatIndex], combatCtx); vip != nil {
			u.AIState = "ESCORT"
			aiming := aimNoseAndFire(u, nearbyHostile, world)
			moveTowardsPointDecoupled(u, vip.Pos, effSpeed*0.92, 110.0, !aiming, world)
			clampUnitPos(u, world)
			return
		}
		u.AIState = "PATROL"
		patrolPt := computeCombatPatrolPoint(u, homePos, world)
		aiming := aimNoseAndFire(u, nearbyHostile, world)
		moveTowardsPointDecoupled(u, patrolPt, effSpeed*0.75, 160.0, !aiming, world)
		clampUnitPos(u, world)
		return
	}

	u.RepairTargetID = patient.ID
	healRange := u.RallyAuraRadius
	if healRange <= 0 {
		healRange = 180.0
	}
	dist := math.Hypot(patient.Pos.X-u.Pos.X, patient.Pos.Y-u.Pos.Y)

	if dist <= healRange {
		u.AIState = "REPAIR"
		avail := math.Inf(1)
		if !isUnlimited {
			avail = u.RepairSupply
		}
		used := applyUnitHeal(patient, u.HealRatePerSec/TickRateHz, avail)
		if !isUnlimited {
			u.RepairSupply = math.Max(0, u.RepairSupply-used)
			if u.RepairSupply <= 0 && u.RepairSupplyMax > 0 {
				u.AIState = "RESUPPLY"
				u.RepairTargetID = ""
				return
			}
		}
		// Stay smoothly alongside patient while defending self if threatened
		aiming := aimNoseAndFire(u, nearbyHostile, world)
		moveTowardsPointDecoupled(u, patient.Pos, effSpeed, healRange*0.55, !aiming, world)
		clampUnitPos(u, world)
		return
	}

	u.AIState = "SEEK_ALLY"
	aiming := aimNoseAndFire(u, nearbyHostile, world)
	moveTowardsPointDecoupled(u, patient.Pos, effSpeed*1.05, healRange*0.65, !aiming, world)
	clampUnitPos(u, world)
}

func unitMissingVitals(u *Unit) (missingShield float64, missingHull float64) {
	if u == nil || u.IsDestroyed || u.IsBase {
		return 0, 0
	}
	missingShield = math.Max(0, u.ShieldBase-u.Shields.Front) +
		math.Max(0, u.ShieldBase-u.Shields.Rear) +
		math.Max(0, u.ShieldBase-u.Shields.Port) +
		math.Max(0, u.ShieldBase-u.Shields.Starboard)
	missingHull = math.Max(0, u.HullBase-u.Hull.Front) +
		math.Max(0, u.HullBase-u.Hull.Rear) +
		math.Max(0, u.HullBase-u.Hull.Port) +
		math.Max(0, u.HullBase-u.Hull.Starboard)
	return missingShield, missingHull
}

func findMostDamagedAlly(healer *Unit, units map[string]*Unit, allies []*Unit) *Unit {
	// Stick to current patient until topped off if still damaged and alive
	if healer.RepairTargetID != "" {
		if cur, ok := units[healer.RepairTargetID]; ok && cur != nil && !cur.IsDestroyed && cur.SeatIndex == healer.SeatIndex {
			ms, mh := unitMissingVitals(cur)
			if ms+mh > 2.0 {
				return cur
			}
		}
	}

	var best *Unit
	bestScore := -1e18
	for _, ally := range allies {
		if ally.ID == healer.ID || ally.IsBase {
			continue
		}
		ms, mh := unitMissingVitals(ally)
		if ms+mh <= 2.0 {
			continue
		}
		totalMax := (ally.ShieldBase + ally.HullBase) * 4.0
		dmgRatio := 0.0
		if totalMax > 0 {
			dmgRatio = (ms + mh) / totalMax
		}
		dx := ally.Pos.X - healer.Pos.X
		dy := ally.Pos.Y - healer.Pos.Y
		d := math.Sqrt(dx*dx + dy*dy)
		score := dmgRatio*1200.0 + mh*2.5 - d*0.45
		if ally.IsHarvester && ally.CargoHeld > 0 {
			score += 220.0
		}
		if score > bestScore {
			bestScore = score
			best = ally
		}
	}
	return best
}

// applyUnitHeal restores damaged hull quadrants first, then damaged shield quadrants,
// up to min(budget, supply). Returns the total HP restored (and supply consumed) this tick.
func applyUnitHeal(patient *Unit, budget float64, supply float64) float64 {
	if patient == nil || patient.IsDestroyed || budget <= 0 || supply <= 0 {
		return 0
	}
	capAmt := budget
	if supply < capAmt {
		capAmt = supply
	}
	used := 0.0
	healVal := func(cur *float64, maxVal float64) {
		rem := capAmt - used
		if rem <= 0 || *cur >= maxVal {
			return
		}
		delta := math.Min(rem, maxVal-*cur)
		*cur += delta
		used += delta
	}

	if patient.UnifiedVitals {
		healVal(&patient.UnifiedHull, patient.HullBase)
		healVal(&patient.UnifiedShield, patient.ShieldBase)
		return used
	}

	// Prioritize hull integrity first, then recharge shields across all 4 quadrants
	healVal(&patient.Hull.Front, patient.HullBase)
	healVal(&patient.Hull.Rear, patient.HullBase)
	healVal(&patient.Hull.Port, patient.HullBase)
	healVal(&patient.Hull.Starboard, patient.HullBase)
	healVal(&patient.Shields.Front, patient.ShieldBase)
	healVal(&patient.Shields.Rear, patient.ShieldBase)
	healVal(&patient.Shields.Port, patient.ShieldBase)
	healVal(&patient.Shields.Starboard, patient.ShieldBase)
	return used
}

// ============================================================================
// 4. COMBAT, INDIVIDUAL PROTOCOLS & PRE-CONFIGURED SQUAD AI
// ============================================================================

// combatFieldContext coordinates inter-squad target spreading and escort distribution once per tick
// so separate squads fan out across multiple enemy harvesters/lanes rather than dogpiling one unit.
type combatFieldContext struct {
	targetLoadBySeat  [MaxSeats]map[string]int
	harvEscortsBySeat [MaxSeats]map[string]int
	squadEscortVIP    map[squadKey]*Unit
	squadLeaders      map[squadKey]*Unit
	dockSquadLeader   [MaxSeats]map[int]*Unit
}

func buildCombatFieldContext(unitsBySeat *[MaxSeats][]*Unit) combatFieldContext {
	ctx := combatFieldContext{
		squadEscortVIP: make(map[squadKey]*Unit, 8),
	}
	for s := 0; s < MaxSeats; s++ {
		ctx.targetLoadBySeat[s] = make(map[string]int, 16)
		ctx.harvEscortsBySeat[s] = make(map[string]int, 8)
		for _, u := range unitsBySeat[s] {
			if u == nil || u.IsDestroyed || u.IsBase || u.IsHarvester || isRepairUnit(u) {
				continue
			}
			// Only count actively engaging/seeking squad leaders (and solo attackers), NOT escorts guarding VIPs
			if u.AIState == "ESCORT" || u.AIState == "RETREAT" {
				continue
			}
			// Count each squad once via its Squad Leader (plus solo units) so intra-squad focus fire
			// stays intact while separate squads spread across distinct targets.
			isGroupLead := u.SquadID <= 0 || u.IsSquadLeader
			if isGroupLead && u.CachedTargetID != "" {
				ctx.targetLoadBySeat[s][u.CachedTargetID]++
			}
		}
	}
	return ctx
}

func stepCombatUnitAI(
	u *Unit,
	squadLeader *Unit,
	battalionAnchor *Unit,
	bases [MaxSeats]*Unit,
	units map[string]*Unit,
	unitsBySeat *[MaxSeats][]*Unit,
	seats *[MaxSeats]Seat,
	world *WorldState,
	tuning models.SPATuningConfig,
	currentTick uint64,
) {
	homeSpawn := world.SeatAnchor(u.SeatIndex, tuning.CornerBaseMargin)
	stepCombatUnitAIWithSquad(u, squadLeader, nil, 0, battalionAnchor, bases, homeSpawn, units, unitsBySeat, seats, world, tuning, currentTick, nil)
}

func stepCombatUnitAIWithSquad(
	u *Unit,
	squadLeader *Unit,
	squadHarvester *Unit,
	leaderCruiseCap float64,
	battalionAnchor *Unit,
	bases [MaxSeats]*Unit,
	homeSpawn Vec2,
	units map[string]*Unit,
	unitsBySeat *[MaxSeats][]*Unit,
	seats *[MaxSeats]Seat,
	world *WorldState,
	tuning models.SPATuningConfig,
	currentTick uint64,
	combatCtx *combatFieldContext,
) {
	u.IsFiring = false
	effSpeed := u.Speed * unitEnvSpeedScale(u, world, tuning)

	// Universal retaliation: any combat ship hit recently can fight back at its attacker,
	// bounded below so stray hits do not pull escorts or reforming wingmen off duty.
	retal := resolveRetaliationTarget(u, units, currentTick)

	if evade, urgent := ComputeHazardAvoidanceVector(u, world); urgent {
		u.AIState = "EVADE"
		evadeCourse := math.Atan2(evade.Y, evade.X)
		aimTarget := retal
		if aimTarget == nil {
			aimTarget = findOpportunisticInRangeTarget(u, unitsBySeat, world)
		}
		aiming := aimNoseAndFire(u, aimTarget, world)
		if !aiming {
			u.Angle = rotateTowards(u.Angle, evadeCourse, u.TurnRate*1.4)
		}
		applyDecoupledThrust(u, evadeCourse, effSpeed*1.1)
		clampUnitPos(u, world)
		return
	}

	// Behavior is strictly governed by the hydrated Pilot Brain (or legacy squad doctrine);
	// unit_class governs physics/weapons only and never dictates AI behavior.
	behavior := u.Doctrine
	if u.Brain.Hydrated {
		behavior = projectBrainToDoctrineKey(u)
	}

	// Disengagement threshold: governed by Pilot Brain tactical/base disengage_hp_pct (or chassis retreat morale).
	// Uses min(averageHullRatio, minHullRatio) because a 4-quadrant ship dies when ANY single quadrant hits 0,
	// with Retreating hysteresis so retreating ships recover shields cleanly near their anchor without 160px jitter.
	disengageThreshold := u.ExtendedStats.RetreatMoraleThreshold
	if u.Brain.Hydrated {
		if brainDisengage := u.Brain.EffectiveDisengageHPPct(); brainDisengage > disengageThreshold {
			disengageThreshold = brainDisengage
		}
	}
	if !u.IsBase && !u.IsHarvester && disengageThreshold > 0 {
		myBase := bases[u.SeatIndex]
		if myBase != nil && !myBase.IsDestroyed {
			hullHealth := math.Min(averageHullRatio(u), minHullRatio(u))
			distToBase := math.Hypot(myBase.Pos.X-u.Pos.X, myBase.Pos.Y-u.Pos.Y)
			if !u.Retreating {
				recoveredSinceHit := u.ShieldBase > 0 && averageShieldRatio(u) >= 0.75 &&
					u.LastDamagedTick > 0 && currentTick > u.LastDamagedTick+6*TickRateHz
				if hullHealth <= disengageThreshold && !recoveredSinceHit &&
					(u.ShieldBase <= 0 || averageShieldRatio(u) < 0.75 || distToBase > 260.0) {
					u.Retreating = true
				}
			} else {
				hullHealed := hullHealth > math.Min(0.95, disengageThreshold+0.15)
				shieldsRecoveredAtAnchor := distToBase <= 220.0 && (u.ShieldBase <= 0 || averageShieldRatio(u) >= 0.75)
				if hullHealed || shieldsRecoveredAtAnchor {
					u.Retreating = false
				}
			}
			if u.Retreating {
				opp := retal
				if opp == nil {
					opp = findOpportunisticInRangeTarget(u, unitsBySeat, world)
				}
				if distToBase > 175.0 {
					u.AIState = "RETREAT"
					aiming := aimNoseAndFire(u, opp, world)
					moveTowardsPointDecoupled(u, myBase.Pos, effSpeed*1.05, 110.0, !aiming, world)
					clampUnitPos(u, world)
				} else {
					holdAtPrimaryAnchor(u, myBase, homeSpawn, effSpeed, opp, world)
					u.AIState = "RETREAT"
				}
				return
			}
		} else {
			u.Retreating = false
		}
	} else {
		u.Retreating = false
	}

	// True non-firing shield wall chassis (e.g., aegis_wall — checked via ChassisBase.CanFire
	// so EMP-disarmed combat ships do not morph into shield walls) hold a forward Bulwark Screen vector.
	isNonFiringChassis := !u.CanFire && !u.ChassisBase.CanFire
	if isNonFiringChassis && !u.IsHarvester && !isRepairUnit(u) && !u.IsBase {
		stepBulwarkScreenAI(u, bases, homeSpawn, unitsBySeat, effSpeed, world)
		return
	}

	// Resolve squad leader target for coordinated squad focus-fire
	leaderTargetID := ""
	if squadLeader != nil && !squadLeader.IsDestroyed && squadLeader.ID != u.ID && !squadLeader.IsHarvester {
		leaderTargetID = squadLeader.CachedTargetID
	}

	// Escort VIP & Map-Destination resolution:
	// 0. ForceBaseDefense (Flagship lost in Base Defense) overrides all offensive postures
	// 1. Mixed harvester+combat squads ALWAYS escort their own squad's harvester first
	// 2. Hydrated Pilot Brain resolves strategic posture strictly from MacroObjective + TargetPriority
	//    (never inverted by stale sq.DoctrineTargetRef), scaled by EffectiveAggression
	// 3. Legacy non-hydrated units retain map-doctrine & DoctrineTargetRef handling
	var escortVIP *Unit
	peelScale := 1.0
	if u.Brain.Hydrated {
		peelScale = 0.75 + 0.55*u.Brain.EffectiveAggression
	}
	escortPeelRange := 460.0 * peelScale
	escortOrbitR := 95.0
	var mapObjPos Vec2
	mapObjOrbitR := 140.0
	mapObjPeelR := 600.0 * peelScale
	hasMapObj := false
	isMapDoctrine := !u.Brain.Hydrated && (behavior == "resource_hunter" || behavior == "cargo_hunter" || behavior == "structure_hunter")
	setAnchorFallback := func(peelR float64) {
		if myAnchor := bases[u.SeatIndex]; myAnchor != nil && !myAnchor.IsDestroyed {
			escortVIP = myAnchor
			escortPeelRange = peelR * peelScale
			escortOrbitR = math.Max(165.0, UnitHitboxRadius(myAnchor)+UnitHitboxRadius(u)+85.0)
		} else {
			isMapDoctrine = true
			hasMapObj = true
			mapObjPos = homeSpawn
			mapObjOrbitR = 140.0
			mapObjPeelR = peelR * peelScale
		}
	}

	if u.ForceBaseDefense {
		if myStationaryBase := findSeatStationaryBase(u.SeatIndex, unitsBySeat); myStationaryBase != nil {
			escortVIP = myStationaryBase
			escortPeelRange = 620.0 * peelScale
			escortOrbitR = math.Max(185.0, UnitHitboxRadius(myStationaryBase)+UnitHitboxRadius(u)+95.0)
		} else {
			setAnchorFallback(620.0)
		}
	} else if squadHarvester != nil && !squadHarvester.IsDestroyed {
		escortVIP = squadHarvester
	} else if u.Brain.Hydrated {
		// Hydrated Pilot Brain strategic posture (orthogonal to TargetPriority)
		if isBrainFlagshipEscort(u) && !isBrainEnemyBaseSiege(u) && u.Brain.MacroObjective != "flagship_spearhead" {
			setAnchorFallback(580.0)
		} else if isBrainHomeDefense(u) && !isBrainEnemyBaseSiege(u) && u.Brain.MacroObjective != "flagship_spearhead" {
			if myStationaryBase := findSeatStationaryBase(u.SeatIndex, unitsBySeat); myStationaryBase != nil {
				escortVIP = myStationaryBase
				escortPeelRange = 580.0 * peelScale
				escortOrbitR = math.Max(185.0, UnitHitboxRadius(myStationaryBase)+UnitHitboxRadius(u)+95.0)
			} else {
				setAnchorFallback(580.0)
			}
		} else if u.Brain.MacroObjective == "escort_convoy" || u.Brain.MacroObjective == "economic_harvest" ||
			(u.Brain.TargetPriority == "ally_harvester_escort" && u.Brain.MacroObjective == "balanced_skirmish") {
			key := squadKey{seat: u.SeatIndex, squadID: u.SquadID}
			if u.SquadID > 0 && !u.IsSquadLeader && combatCtx != nil {
				if leadVIP := combatCtx.squadEscortVIP[key]; leadVIP != nil && !leadVIP.IsDestroyed {
					escortVIP = leadVIP
				}
			}
			if escortVIP == nil {
				escortVIP = findBestFriendlyHarvesterToEscort(u, unitsBySeat[u.SeatIndex], combatCtx)
				if escortVIP != nil && u.SquadID > 0 && u.IsSquadLeader && combatCtx != nil {
					combatCtx.squadEscortVIP[key] = escortVIP
				}
			}
			if escortVIP == nil {
				setAnchorFallback(520.0)
			}
		} else if u.Brain.MacroObjective == "map_control" {
			if pos, orbitR, ok := findMapControlObjective(u, homeSpawn, world); ok {
				isMapDoctrine = true
				mapObjPos, mapObjOrbitR, mapObjPeelR, hasMapObj = pos, orbitR, 650.0*peelScale, true
			}
		} else if u.Brain.MacroObjective == "cargo_raid" {
			// Contest live cargo drops when present; otherwise freely hunt enemy cargo carriers & harvesters
			if pos, ok := findCargoHunterObjective(u, world); ok {
				isMapDoctrine = true
				mapObjPos, mapObjOrbitR, mapObjPeelR, hasMapObj = pos, 85.0, 560.0*peelScale, true
			}
		}
	} else if behavior == "base" && u.DoctrineTargetRef == "ally" {
		if myStationaryBase := findSeatStationaryBase(u.SeatIndex, unitsBySeat); myStationaryBase != nil {
			escortVIP = myStationaryBase
			escortPeelRange = 580.0
			escortOrbitR = math.Max(185.0, UnitHitboxRadius(myStationaryBase)+UnitHitboxRadius(u)+95.0)
		} else {
			setAnchorFallback(580.0)
		}
	} else if behavior == "defend_flagship" || (behavior == "flagship" && u.DoctrineTargetRef == "ally") {
		if myAnchor := bases[u.SeatIndex]; myAnchor != nil && !myAnchor.IsDestroyed {
			escortVIP = myAnchor
			escortPeelRange = 580.0
			escortOrbitR = math.Max(185.0, UnitHitboxRadius(myAnchor)+UnitHitboxRadius(u)+95.0)
		} else {
			setAnchorFallback(580.0)
		}
	} else if behavior == "aegis_repair" || behavior == "healing_loop" {
		escortVIP = findFriendlyRepairVIP(u, squadLeader, unitsBySeat[u.SeatIndex])
		escortPeelRange = 420.0
		escortOrbitR = 90.0
		if escortVIP == nil && behavior == "healing_loop" {
			setAnchorFallback(520.0)
		}
	} else if behavior == "harvester_escort" {
		key := squadKey{seat: u.SeatIndex, squadID: u.SquadID}
		if u.SquadID > 0 && !u.IsSquadLeader && combatCtx != nil {
			if leadVIP := combatCtx.squadEscortVIP[key]; leadVIP != nil && !leadVIP.IsDestroyed && (u.DoctrineTargetRef == "" || leadVIP.UnitType == u.DoctrineTargetRef) {
				escortVIP = leadVIP
			}
		}
		if escortVIP == nil {
			escortVIP = findBestFriendlyHarvesterByClassToEscort(u, u.DoctrineTargetRef, unitsBySeat[u.SeatIndex], combatCtx)
			if escortVIP != nil && u.SquadID > 0 && u.IsSquadLeader && combatCtx != nil {
				combatCtx.squadEscortVIP[key] = escortVIP
			}
		}
		if escortVIP == nil {
			setAnchorFallback(520.0)
		}
	} else if behavior == "escort_harvesters" || behavior == "escort_interceptor" || behavior == "harvester_gather_return" || behavior == "harvesting_loop" {
		key := squadKey{seat: u.SeatIndex, squadID: u.SquadID}
		if u.SquadID > 0 && !u.IsSquadLeader && combatCtx != nil {
			if leadVIP := combatCtx.squadEscortVIP[key]; leadVIP != nil && !leadVIP.IsDestroyed {
				escortVIP = leadVIP
			}
		}
		if escortVIP == nil {
			escortVIP = findBestFriendlyHarvesterToEscort(u, unitsBySeat[u.SeatIndex], combatCtx)
			if escortVIP != nil && u.SquadID > 0 && u.IsSquadLeader && combatCtx != nil {
				combatCtx.squadEscortVIP[key] = escortVIP
			}
		}
		if escortVIP == nil && behavior == "harvesting_loop" {
			setAnchorFallback(520.0)
		}
	} else if isMapDoctrine {
		switch behavior {
		case "resource_hunter":
			if pos, orbitR, ok := findResourceHunterObjective(u, u.DoctrineTargetRef, world); ok {
				mapObjPos, mapObjOrbitR, mapObjPeelR, hasMapObj = pos, orbitR, 600.0, true
			}
		case "cargo_hunter":
			if pos, ok := findCargoHunterObjective(u, world); ok {
				mapObjPos, mapObjOrbitR, mapObjPeelR, hasMapObj = pos, 85.0, 550.0, true
			}
		case "structure_hunter":
			if pos, orbitR, ok := findStructureHunterObjective(u, u.DoctrineTargetRef, world); ok {
				mapObjPos, mapObjOrbitR, mapObjPeelR, hasMapObj = pos, orbitR, 650.0, true
			}
		}
		if !hasMapObj {
			isMapDoctrine = false
			setAnchorFallback(540.0)
		}
	}

	// Staggered target selection cache (~10Hz per unit, immediate invalidation on death)
	var target *Unit
	if u.CachedTargetID != "" && currentTick < u.NextTargetEvalTick {
		if cand, ok := units[u.CachedTargetID]; ok && cand != nil && !cand.IsDestroyed && cand.SeatIndex != u.SeatIndex && cand.SeatIndex >= 0 {
			target = cand
		}
	}
	if target == nil {
		prevTargetID := u.CachedTargetID
		isGroupLead := u.SquadID <= 0 || u.IsSquadLeader
		target = selectHostileTargetWithCtx(u, behavior, leaderTargetID, bases, unitsBySeat, seats, world, combatCtx)
		if target != nil {
			u.CachedTargetID = target.ID
		} else {
			u.CachedTargetID = ""
		}
		// Immediately update group target saturation ONLY if this unit will actually engage `target`
		// (don't let passive VIP escorts reserve distant enemy harvesters they won't chase).
		isPassiveEscort := escortVIP != nil && (target == nil || math.Hypot(target.Pos.X-escortVIP.Pos.X, target.Pos.Y-escortVIP.Pos.Y) > escortPeelRange)
		if combatCtx != nil && isGroupLead && !isPassiveEscort && u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats && prevTargetID != u.CachedTargetID {
			if prevTargetID != "" && combatCtx.targetLoadBySeat[u.SeatIndex][prevTargetID] > 0 {
				combatCtx.targetLoadBySeat[u.SeatIndex][prevTargetID]--
			}
			if u.CachedTargetID != "" {
				combatCtx.targetLoadBySeat[u.SeatIndex][u.CachedTargetID]++
			}
		}
		// Spread target re-scans across ticks so full fleets never spike simultaneously
		stagger := uint64(0)
		if len(u.ID) > 0 {
			stagger = uint64(u.ID[len(u.ID)-1]) % 6
		}
		u.NextTargetEvalTick = currentTick + 6 + stagger
	}

	// Squad / Battalion leash hysteresis evaluation BEFORE chasing distant retaliation targets
	hasSquadLeader := u.SquadID > 0 && !u.IsSquadLeader && squadLeader != nil && !squadLeader.IsDestroyed && squadLeader.ID != u.ID
	hasBattalionAnchor := !hasSquadLeader && u.BattalionID > 0 && !u.IsCommandShip && battalionAnchor != nil && !battalionAnchor.IsDestroyed && battalionAnchor.ID != u.ID

	var formPt Vec2
	var distForm float64
	if hasSquadLeader {
		formPt = computeFormationSlot(squadLeader, u, u.Formation, u.SlotOffset)
		distForm = math.Hypot(formPt.X-u.Pos.X, formPt.Y-u.Pos.Y)
		leashScale := 1.0
		if u.Brain.Hydrated {
			// High CohesionWeight tightens squad leash (0.65x); low CohesionWeight allows wider skirmish roam (1.55x)
			leashScale = 1.55 - 0.90*u.Brain.EffectiveCohesion
		}
		maxLeash := tuning.SquadLeashRadius * 1.45 * leashScale
		if u.ExtendedStats.SquadCohesionLeashRange > 0 && u.ExtendedStats.SquadCohesionLeashRange < maxLeash {
			maxLeash = u.ExtendedStats.SquadCohesionLeashRange
		}
		rejoinDist := maxLeash * 0.62
		if u.Reforming {
			if distForm <= rejoinDist && (target != nil || retal != nil) {
				u.Reforming = false
			}
		} else if distForm > maxLeash {
			u.Reforming = true
		}
	} else if hasBattalionAnchor {
		distAnchor := math.Hypot(battalionAnchor.Pos.X-u.Pos.X, battalionAnchor.Pos.Y-u.Pos.Y)
		if u.Reforming {
			if distAnchor <= 215.0 && (target != nil || retal != nil) {
				u.Reforming = false
			}
		} else if distAnchor > 340.0 {
			u.Reforming = true
		}
	} else {
		u.Reforming = false
	}

	// Bounded retaliation: fight back immediately UNLESS doing so would pull a reforming wingman
	// further from its squad or drag a harvester escort far away from its VIP.
	if retal != nil && !u.Reforming {
		allowRetal := true
		if behavior == "base" && u.DoctrineTargetRef != "ally" && target != nil && target.IsBase && target.UnitType != "flagship" {
			allowRetal = false
		}
		if escortVIP != nil {
			if math.Hypot(retal.Pos.X-escortVIP.Pos.X, retal.Pos.Y-escortVIP.Pos.Y) > escortPeelRange+20.0 {
				allowRetal = false
			}
		}
		if allowRetal {
			u.AIState = "RETALIATE"
			dx := retal.Pos.X - u.Pos.X
			dy := retal.Pos.Y - u.Pos.Y
			dRetal := math.Sqrt(dx*dx + dy*dy)
			engageTargetWithLOS(u, retal, dRetal, effSpeed, world)
			clampUnitPos(u, world)
			return
		}
	}

	// Escort VIP protocol (harvesters, own flagship/base defense, and repair-ship bodyguards)
	if escortVIP != nil {
		distVIP := math.Hypot(escortVIP.Pos.X-u.Pos.X, escortVIP.Pos.Y-u.Pos.Y)
		peelTarget := target
		if retal != nil && math.Hypot(retal.Pos.X-escortVIP.Pos.X, retal.Pos.Y-escortVIP.Pos.Y) <= escortPeelRange {
			peelTarget = retal
		}
		if peelTarget == nil || math.Hypot(peelTarget.Pos.X-escortVIP.Pos.X, peelTarget.Pos.Y-escortVIP.Pos.Y) > escortPeelRange {
			if distVIP > escortOrbitR+30.0 || peelTarget == nil || escortVIP.IsBase {
				u.AIState = "ESCORT"
				u.SweepPhase += 0.035
				slotSpread := float64((u.SlotOffset+int(u.SeqID))%4) * (math.Pi * 0.5)
				sweepAngle := escortVIP.Angle + slotSpread + math.Sin(u.SweepPhase)*0.55
				slot := Vec2{
					X: clampFloat(escortVIP.Pos.X+math.Cos(sweepAngle)*escortOrbitR, 48.0, world.ArenaWidth-48.0),
					Y: clampFloat(escortVIP.Pos.Y+math.Sin(sweepAngle)*escortOrbitR, 48.0, world.ArenaHeight-48.0),
				}
				aimCand := retal
				if aimCand == nil {
					aimCand = findOpportunisticInRangeTarget(u, unitsBySeat, world)
				}
				aiming := aimNoseAndFire(u, aimCand, world)
				moveTowardsFormationSlot(u, slot, escortVIP.Vel, effSpeed, !aiming, world)
				clampUnitPos(u, world)
				return
			}
		}
	}

	// Pre-configured squad formation cohesion with hysteresis & leader velocity matching
	if hasSquadLeader && (target == nil || u.Reforming) {
		u.AIState = "FORM"
		opp := retal
		if opp == nil {
			opp = target
		}
		if opp == nil {
			opp = findOpportunisticInRangeTarget(u, unitsBySeat, world)
		}
		aiming := aimNoseAndFire(u, opp, world)
		moveTowardsFormationSlot(u, formPt, squadLeader.Vel, effSpeed*1.05, !aiming, world)
		clampUnitPos(u, world)
		return
	} else if hasBattalionAnchor && (target == nil || u.Reforming) {
		u.AIState = "BATTALION"
		opp := retal
		if opp == nil {
			opp = target
		}
		if opp == nil {
			opp = findOpportunisticInRangeTarget(u, unitsBySeat, world)
		}
		aiming := aimNoseAndFire(u, opp, world)
		moveTowardsFormationSlot(u, battalionAnchor.Pos, battalionAnchor.Vel, effSpeed, !aiming, world)
		clampUnitPos(u, world)
		return
	}

	// Map-destination doctrine patrol/contest protocol (resource_hunter, cargo_hunter, structure_hunter)
	if isMapDoctrine && hasMapObj && escortVIP == nil {
		contestTarget := target
		if retal != nil && math.Hypot(retal.Pos.X-mapObjPos.X, retal.Pos.Y-mapObjPos.Y) <= mapObjPeelR {
			contestTarget = retal
		}
		if contestTarget == nil || math.Hypot(contestTarget.Pos.X-mapObjPos.X, contestTarget.Pos.Y-mapObjPos.Y) > mapObjPeelR {
			u.AIState = "PATROL"
			u.SweepPhase += 0.03
			slotSpread := float64((u.SlotOffset+int(u.SeqID))%5) * (2.0 * math.Pi / 5.0)
			ang := slotSpread + math.Sin(u.SweepPhase)*0.6
			orbitPt := Vec2{
				X: clampFloat(mapObjPos.X+math.Cos(ang)*mapObjOrbitR, 48.0, world.ArenaWidth-48.0),
				Y: clampFloat(mapObjPos.Y+math.Sin(ang)*mapObjOrbitR, 48.0, world.ArenaHeight-48.0),
			}
			aimCand := retal
			if aimCand == nil {
				aimCand = findOpportunisticInRangeTarget(u, unitsBySeat, world)
			}
			aiming := aimNoseAndFire(u, aimCand, world)
			moveTowardsPointDecoupled(u, orbitPt, effSpeed*0.95, mapObjOrbitR*0.65, !aiming, world)
			clampUnitPos(u, world)
			return
		}
	}

	if target == nil {
		if behavior == "nearest_threat" || behavior == "flagship" || behavior == "harvester_escort" || behavior == "harvesting_loop" || behavior == "healing_loop" || isMapDoctrine {
			opp := retal
			if opp == nil {
				opp = findOpportunisticInRangeTarget(u, unitsBySeat, world)
			}
			holdAtPrimaryAnchor(u, bases[u.SeatIndex], homeSpawn, effSpeed, opp, world)
			return
		}
		u.AIState = "PATROL"
		homePos := homeSpawn
		if myBase := bases[u.SeatIndex]; myBase != nil && !myBase.IsDestroyed {
			homePos = myBase.Pos
		}
		patrolPt := computeCombatPatrolPoint(u, homePos, world)
		moveTowardsPointDecoupled(u, patrolPt, effSpeed*0.8, 140.0, true, world)
		clampUnitPos(u, world)
		return
	}

	// Opportunistic in-range fire while closing on a distant objective
	dx := target.Pos.X - u.Pos.X
	dy := target.Pos.Y - u.Pos.Y
	dist := math.Sqrt(dx*dx + dy*dy)
	engageThreshold := u.ProjectileRange * 1.15
	if engageThreshold <= 0 {
		engageThreshold = 480.0
	}

	// Out-of-combat cruise pacing for fast Squad Leaders so slower wingmen stay in formation
	moveSpeed := effSpeed
	if u.IsSquadLeader && leaderCruiseCap > 0 && dist > engageThreshold && retal == nil {
		if leaderCruiseCap < moveSpeed {
			moveSpeed = leaderCruiseCap
		}
	}

	isHarvInterdict := target.IsHarvester && (behavior == "raid_harvesters" || behavior == "harvester_hunter" ||
		(u.Brain.Hydrated && (u.Brain.TargetPriority == "harvesters" || u.Brain.TargetPriority == "cargo_carriers")))
	var interdictHome Vec2
	var interdictBaseR float64
	if isHarvInterdict {
		interdictHome = world.SeatAnchor(target.SeatIndex, tuning.CornerBaseMargin)
		if target.SeatIndex >= 0 && int(target.SeatIndex) < MaxSeats {
			if eb := bases[target.SeatIndex]; eb != nil && !eb.IsDestroyed {
				interdictHome = eb.Pos
				interdictBaseR = UnitHitboxRadius(eb)
			}
		}
	}

	if dist > engageThreshold {
		if opp := findOpportunisticInRangeTarget(u, unitsBySeat, world); opp != nil && opp.ID != target.ID {
			u.AIState = "ENGAGE"
			aiming := aimNoseAndFire(u, opp, world)
			dest := target.Pos
			if isHarvInterdict {
				dest = computeHarvesterInterdictPoint(u, target, interdictHome, interdictBaseR, dist, moveSpeed, u.OptimalRange, world)
			}
			moveTowardsPointDecoupled(u, dest, moveSpeed, u.OptimalRange*0.8, !aiming, world)
			clampUnitPos(u, world)
			return
		}
	}

	if isHarvInterdict {
		u.AIState = "INTERDICT"
		engageHarvesterInterdict(u, target, interdictHome, interdictBaseR, dist, moveSpeed, world)
		clampUnitPos(u, world)
		return
	}

	// Tactical screen_intercept maneuver: position on an intercept picket line between the defended anchor
	// (escort VIP or friendly PrimaryAnchor) and the approaching hostile threat while firing continuously.
	if u.Brain.Hydrated && u.Brain.TacticalManeuver == "screen_intercept" && !target.IsBase {
		screenAnchor := escortVIP
		if screenAnchor == nil {
			screenAnchor = bases[u.SeatIndex]
		}
		if screenAnchor != nil && !screenAnchor.IsDestroyed {
			u.AIState = "SCREEN"
			engageScreenIntercept(u, screenAnchor, target, dist, moveSpeed, world)
			clampUnitPos(u, world)
			return
		}
	}

	u.AIState = "ENGAGE"
	engageTargetWithLOS(u, target, dist, moveSpeed, world)
	clampUnitPos(u, world)
}

func resolveRetaliationTarget(u *Unit, units map[string]*Unit, currentTick uint64) *Unit {
	if u.LastAttackerID == "" {
		return nil
	}
	if currentTick < u.LastAttackedTick || currentTick-u.LastAttackedTick > selfDefenseWindowTicks {
		u.LastAttackerID = ""
		return nil
	}
	attacker, ok := units[u.LastAttackerID]
	if !ok || attacker == nil || attacker.IsDestroyed || attacker.SeatIndex == u.SeatIndex || attacker.IsBase {
		u.LastAttackerID = ""
		return nil
	}
	maxRange := math.Max(u.ProjectileRange*1.35, 650.0)
	if math.Hypot(attacker.Pos.X-u.Pos.X, attacker.Pos.Y-u.Pos.Y) > maxRange {
		return nil
	}
	return attacker
}

func selectHostileTarget(
	u *Unit,
	behavior string,
	bases [MaxSeats]*Unit,
	unitsBySeat *[MaxSeats][]*Unit,
	seats *[MaxSeats]Seat,
	world *WorldState,
) *Unit {
	return selectHostileTargetWithCtx(u, behavior, "", bases, unitsBySeat, seats, world, nil)
}

func selectHostileTargetWithLeader(
	u *Unit,
	behavior string,
	leaderTargetID string,
	bases [MaxSeats]*Unit,
	unitsBySeat *[MaxSeats][]*Unit,
	seats *[MaxSeats]Seat,
	world *WorldState,
) *Unit {
	return selectHostileTargetWithCtx(u, behavior, leaderTargetID, bases, unitsBySeat, seats, world, nil)
}

func selectHostileTargetWithCtx(
	u *Unit,
	behavior string,
	leaderTargetID string,
	bases [MaxSeats]*Unit,
	unitsBySeat *[MaxSeats][]*Unit,
	seats *[MaxSeats]Seat,
	world *WorldState,
	combatCtx *combatFieldContext,
) *Unit {
	// Forced base defense (Flagship destroyed in Base Defense): strictly defend own stationary base
	// and never chase distant enemy bases.
	if !u.ForceBaseDefense {
		// Enemy base siege: strictly hunt nearest living enemy stationary Command Base
		// (fallback to nearest enemy PrimaryAnchor when none exist).
		wantEnemyBaseSiege := false
		if u.Brain.Hydrated {
			wantEnemyBaseSiege = u.Brain.TargetPriority == "enemy_base" ||
				(u.Brain.MacroObjective == "base_siege" && u.Brain.TargetPriority == "nearest_threat")
		} else {
			wantEnemyBaseSiege = behavior == "base" && u.DoctrineTargetRef != "ally"
		}
		if wantEnemyBaseSiege {
			var nearestBase *Unit
			nearestBaseDistSq := math.MaxFloat64
			var nearestFallback *Unit
			nearestFallbackDistSq := math.MaxFloat64
			for seatIdx := int8(0); seatIdx < MaxSeats; seatIdx++ {
				if seatIdx == u.SeatIndex {
					continue
				}
				if sb := findSeatStationaryBase(seatIdx, unitsBySeat); sb != nil {
					dx := sb.Pos.X - u.Pos.X
					dy := sb.Pos.Y - u.Pos.Y
					if dSq := dx*dx + dy*dy; dSq < nearestBaseDistSq {
						nearestBaseDistSq = dSq
						nearestBase = sb
					}
				}
				if cand := bases[seatIdx]; cand != nil && !cand.IsDestroyed {
					dx := cand.Pos.X - u.Pos.X
					dy := cand.Pos.Y - u.Pos.Y
					if dSq := dx*dx + dy*dy; dSq < nearestFallbackDistSq {
						nearestFallbackDistSq = dSq
						nearestFallback = cand
					}
				}
			}
			if nearestBase != nil {
				return nearestBase
			}
			return nearestFallback
		}

		// Legacy flagship ("enemy"): strictly hunt nearest living enemy PrimaryAnchor
		if !u.Brain.Hydrated && behavior == "flagship" && u.DoctrineTargetRef != "ally" {
			var nearestEnemy *Unit
			nearestDistSq := math.MaxFloat64
			for seatIdx := int8(0); seatIdx < MaxSeats; seatIdx++ {
				if seatIdx == u.SeatIndex {
					continue
				}
				cand := bases[seatIdx]
				if cand == nil || cand.IsDestroyed {
					continue
				}
				dx := cand.Pos.X - u.Pos.X
				dy := cand.Pos.Y - u.Pos.Y
				dSq := dx*dx + dy*dy
				if dSq < nearestDistSq {
					nearestDistSq = dSq
					nearestEnemy = cand
				}
			}
			return nearestEnemy
		}
	}

	var best *Unit
	bestScore := math.MaxFloat64
	myBase := bases[u.SeatIndex]
	hasMyBase := myBase != nil && !myBase.IsDestroyed
	focusRange := math.Max(unitEffectiveFireRange(u)*2.0, 750.0)
	isGroupLead := u.SquadID <= 0 || u.IsSquadLeader

	for seatIdx := int8(0); seatIdx < MaxSeats; seatIdx++ {
		if seatIdx == u.SeatIndex {
			continue
		}
		rivalSeat := &seats[seatIdx]
		rivalNearGoal := rivalSeat.ResourceMax > 0 && float64(rivalSeat.ResourceCurrent) >= float64(rivalSeat.ResourceMax)*0.72
		seatUnits := unitsBySeat[seatIdx]

		for _, other := range seatUnits {
			dx := other.Pos.X - u.Pos.X
			dy := other.Pos.Y - u.Pos.Y
			d := math.Sqrt(dx*dx + dy*dy)
			score := d

			// Squad target cohesion: wingmen concentrate fire with their Squad Leader when nearby
			if leaderTargetID != "" && other.ID == leaderTargetID && d <= focusRange {
				score -= 280.0
			}

			// Inter-squad target saturation: prevent multiple raiding/skirmish squads from
			// dogpiling a single unit when other enemy harvesters or flanks are open.
			if combatCtx != nil && isGroupLead && !other.IsBase && u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
				load := combatCtx.targetLoadBySeat[u.SeatIndex][other.ID]
				if u.CachedTargetID == other.ID && load > 0 {
					load--
				}
				if load > 0 {
					perGroupPen := 240.0
					if other.IsHarvester {
						perGroupPen = 420.0
					}
					score += float64(load) * perGroupPen
				}
			}

			// Close-to-flush stealth rule: prefer exposed targets at comparable distance,
			// but still pursue stealthed targets inward instead of ignoring them
			if other.IsStealthed && !canAcquireStealthed(u, other) {
				score += 170.0
			}

			// Extended AggroThreatWeight & AggroRange target scoring
			if other.ExtendedStats.AggroThreatWeight > 0 && other.ExtendedStats.AggroThreatWeight != 1.0 {
				score -= (other.ExtendedStats.AggroThreatWeight - 1.0) * 180.0
			}
			if u.ExtendedStats.AggroRange > 0 && d <= u.ExtendedStats.AggroRange {
				score -= 120.0
			}

			// Race-to-victory awareness: prioritize disrupting a rival near the resource goal
			if rivalNearGoal {
				score -= 220.0
			}

			// Urgent defense of own Command Base
			if hasMyBase && !other.IsBase {
				bdx := other.Pos.X - myBase.Pos.X
				bdy := other.Pos.Y - myBase.Pos.Y
				if bdx*bdx+bdy*bdy < 420.0*420.0 {
					score -= 360.0
				}
			}

			if u.ForceBaseDefense {
				if other.IsBase {
					score += 1200.0
				} else {
					defendAnchor := findSeatStationaryBase(u.SeatIndex, unitsBySeat)
					if defendAnchor == nil {
						defendAnchor = myBase
					}
					if defendAnchor != nil && !defendAnchor.IsDestroyed {
						if defendAnchor.LastAttackerID != "" && defendAnchor.LastAttackerID == other.ID {
							score -= 760.0
						}
						bdx := other.Pos.X - defendAnchor.Pos.X
						bdy := other.Pos.Y - defendAnchor.Pos.Y
						bDist := math.Sqrt(bdx*bdx + bdy*bdy)
						if bDist <= 620.0 {
							score -= 560.0 + (620.0 - bDist)
						} else {
							score += 480.0
						}
					}
				}
			} else if u.Brain.Hydrated {
				// 1. Orthogonal MacroObjective strategic bias (Layer 5)
				switch u.Brain.MacroObjective {
				case "base_siege":
					if other.IsBase {
						score -= 420.0
					} else if d > 380.0 {
						score += 120.0
					}
				case "flagship_spearhead":
					if other.IsBase && !isResourceHealthBase(other) {
						score -= 460.0
					} else if other.IsCommandShip {
						score -= 320.0
					} else if other.IsBase {
						score -= 220.0
					}
				case "home_defense":
					if other.IsBase {
						score += 720.0
					} else {
						defendAnchor := findSeatStationaryBase(u.SeatIndex, unitsBySeat)
						if defendAnchor == nil {
							defendAnchor = myBase
						}
						if defendAnchor != nil && !defendAnchor.IsDestroyed {
							if defendAnchor.LastAttackerID != "" && defendAnchor.LastAttackerID == other.ID {
								score -= 480.0
							}
							bdx := other.Pos.X - defendAnchor.Pos.X
							bdy := other.Pos.Y - defendAnchor.Pos.Y
							bDist := math.Sqrt(bdx*bdx + bdy*bdy)
							if bDist <= 580.0 {
								score -= 360.0 + (580.0-bDist)*0.6
							} else {
								score += 280.0
							}
						}
					}
				case "escort_convoy", "economic_harvest":
					if other.IsBase {
						score += 520.0
					} else if !other.IsHarvester {
						score -= 180.0
						if isHostileNearFriendlyHarvester(other, unitsBySeat[u.SeatIndex], 420.0) {
							score -= 280.0
						}
					}
				case "cargo_raid":
					if other.CargoHeld > 0 {
						score -= 380.0 + float64(other.CargoHeld)*1.5
					} else if other.IsHarvester {
						score -= 240.0
					} else if other.IsBase {
						score += 360.0
					}
				case "map_control":
					if other.IsBase {
						score += 260.0
					} else if world != nil && isPosNearAnyResourceNode(other.Pos, world, 380.0) {
						score -= 340.0
					}
				default: // balanced_skirmish
					if other.IsHarvester && other.CargoHeld > 0 {
						score -= 160.0
					}
					if other.IsBase {
						score += 220.0
					}
				}

				// 2. Explicit TargetPriority override (Layer 3 / custom Rank-1 / drone fallback)
				switch u.Brain.TargetPriority {
				case "harvesters":
					if other.IsHarvester {
						score -= 680.0 + float64(other.CargoHeld)*1.8
					} else if other.IsBase {
						score += 450.0
					}
				case "cargo_carriers":
					if other.CargoHeld > 0 {
						score -= 700.0 + float64(other.CargoHeld)*2.2
					} else if other.IsHarvester {
						score -= 320.0
					} else if other.IsBase {
						score += 450.0
					}
				case "flagship":
					if other.IsBase && !isResourceHealthBase(other) {
						score -= 920.0
					} else if other.IsCommandShip {
						score -= 580.0
					} else if other.IsBase {
						score -= 680.0
					}
				case "enemy_base":
					if other.IsBase {
						score -= 840.0
					}
				case "ally_base_defense":
					if other.IsBase {
						score += 900.0
					} else {
						defendAnchor := myBase
						if !isBrainFlagshipEscort(u) {
							if sb := findSeatStationaryBase(u.SeatIndex, unitsBySeat); sb != nil {
								defendAnchor = sb
							}
						}
						if defendAnchor != nil && !defendAnchor.IsDestroyed {
							if defendAnchor.LastAttackerID != "" && defendAnchor.LastAttackerID == other.ID {
								score -= 680.0
							}
							bdx := other.Pos.X - defendAnchor.Pos.X
							bdy := other.Pos.Y - defendAnchor.Pos.Y
							bDist := math.Sqrt(bdx*bdx + bdy*bdy)
							if bDist <= 580.0 {
								score -= 520.0 + (580.0 - bDist)
							} else {
								score += 420.0
							}
						}
					}
				case "ally_harvester_escort":
					if other.IsBase {
						score += 600.0
					} else if !other.IsHarvester {
						score -= 220.0
						if isHostileNearFriendlyHarvester(other, unitsBySeat[u.SeatIndex], 420.0) {
							score -= 340.0
						}
					}
				case "highest_dps":
					if !other.IsBase && other.CanFire {
						dps := other.DamagePerShot * TickRateHz / math.Max(1.0, float64(other.MaxCooldown))
						score -= math.Min(420.0, dps*2.0)
					}
				case "lowest_hp":
					if !other.IsBase {
						score -= (1.0 - combinedHealthRatio(other)) * 560.0
					}
				case "healers":
					if isRepairUnit(other) {
						score -= 680.0
					}
				case "focus_leader_target":
					if leaderTargetID != "" && other.ID == leaderTargetID && d <= focusRange {
						score -= 920.0
					} else if !other.IsBase {
						score -= (1.0 - combinedHealthRatio(other)) * 520.0
					}
				case "nearest_threat":
					if other.IsBase && u.Brain.MacroObjective != "base_siege" && u.Brain.MacroObjective != "flagship_spearhead" {
						score += 240.0
					}
				}
			} else {
				// Legacy non-hydrated unit doctrine scoring
				switch behavior {
				case "raid_harvesters", "harvester_hunter":
					if other.IsHarvester {
						score -= 560.0 + float64(other.CargoHeld)*1.5
					} else if other.IsBase {
						score += 420.0
					}
				case "cargo_hunter":
					if other.CargoHeld > 0 {
						score -= 560.0 + float64(other.CargoHeld)*2.0
					} else if other.IsHarvester {
						score -= 240.0
					} else if other.IsBase {
						score += 420.0
					}
				case "assault_base":
					if other.IsBase {
						score -= 640.0
					} else if d > 360.0 {
						score += 180.0
					}
				case "heavy_bounty_striker":
					if other.IsBase {
						score -= 320.0
					} else if other.UnitType == "grav_extractor" || other.WeightClass >= 4 {
						score -= 420.0
					} else if other.IsHarvester {
						score -= 260.0
					}
				case "escort_harvesters", "escort_interceptor", "harvester_gather_return", "aegis_repair",
					"harvester_escort", "harvesting_loop", "healing_loop":
					if other.IsBase {
						score += 600.0
					} else if !other.IsHarvester {
						score -= 180.0
					}
				case "defend_flagship", "flagship", "base":
					if other.IsBase {
						score += 900.0
					} else {
						defendAnchor := myBase
						if behavior == "base" {
							if sb := findSeatStationaryBase(u.SeatIndex, unitsBySeat); sb != nil {
								defendAnchor = sb
							}
						}
						if defendAnchor != nil && !defendAnchor.IsDestroyed {
							if defendAnchor.LastAttackerID != "" && defendAnchor.LastAttackerID == other.ID {
								score -= 680.0
							}
							bdx := other.Pos.X - defendAnchor.Pos.X
							bdy := other.Pos.Y - defendAnchor.Pos.Y
							bDist := math.Sqrt(bdx*bdx + bdy*bdy)
							if bDist <= 580.0 {
								score -= 520.0 + (580.0 - bDist)
							} else {
								score += 420.0
							}
						}
					}
				case "cryo_support":
					clusterBonus := 0.0
					const clusterRSq = 160.0 * 160.0
					for _, nearby := range seatUnits {
						if nearby.ID == other.ID {
							continue
						}
						ndx := nearby.Pos.X - other.Pos.X
						ndy := nearby.Pos.Y - other.Pos.Y
						if ndx*ndx+ndy*ndy < clusterRSq {
							clusterBonus += 140.0
						}
					}
					score -= clusterBonus
					if other.IsHarvester && other.CargoHeld > 0 {
						score -= 320.0
					}
				case "standoff_sniper":
					if other.WeightClass >= 4 || other.IsHarvester {
						score -= 260.0
					}
				case "nearest_threat":
					if other.IsBase {
						score += 240.0
					}
				default: // skirmish_seek, bounty_flagship, battalion_anchor
					if other.IsHarvester && other.CargoHeld > 0 {
						score -= 220.0
					}
					if other.IsBase {
						score += 220.0
					}
				}
			}

			// Short-circuit expensive LOS raycast if candidate cannot beat bestScore even with clear LOS
			if score >= bestScore {
				continue
			}

			if !world.HasLineOfSight(u.Pos, other.Pos) {
				score += 95.0
			}

			if score < bestScore {
				bestScore = score
				best = other
			}
		}
	}

	return best
}

// ============================================================================
// 5. SHARED DECOUPLED RCS THRUST, INTERCEPT AIM, RIFT ASSAULT & LOS FLANKING
// ============================================================================

func applyDecoupledThrust(u *Unit, courseAngle float64, maxSpeed float64) {
	if u.ExtendedStats.IsStationaryAfterDeployment || maxSpeed <= 0 {
		u.Vel.X = 0
		u.Vel.Y = 0
		return
	}
	rel := angleDiffAbs(u.Angle, courseAngle)
	align := math.Cos(rel)
	latMag := math.Abs(math.Sin(rel))
	thrustScale := 0.82 + 0.18*((align+1.0)*0.5)

	// Directional RCS scaling (identity 1.0 at default StrafingSpeed=1, LateralThrustPower=1, ReverseThrustPower=1)
	if latMag > 0.05 {
		strafe := u.ExtendedStats.StrafingSpeed
		if strafe <= 0 {
			strafe = 1.0
		}
		lat := u.ExtendedStats.LateralThrustPower
		if lat <= 0 {
			lat = 1.0
		}
		latScale := clampFloat(math.Sqrt(strafe*lat), 0.35, 1.75)
		thrustScale *= 1.0 + (latScale-1.0)*latMag
	}
	if align < -0.05 {
		rev := u.ExtendedStats.ReverseThrustPower
		if rev <= 0 {
			rev = 1.0
		}
		revScale := clampFloat(rev, 0.35, 1.65)
		thrustScale *= 1.0 + (revScale-1.0)*(-align)
	}

	// Inertial damping resists external environmental pushback (identity 1.0 at default InertialDamping=1)
	damp := u.ExtendedStats.InertialDamping
	if damp <= 0 {
		damp = 1.0
	}
	envScale := 1.0 / clampFloat(damp, 0.35, 3.0)

	desiredVx := math.Cos(courseAngle)*maxSpeed*thrustScale + u.EnvAccel.X*envScale
	desiredVy := math.Sin(courseAngle)*maxSpeed*thrustScale + u.EnvAccel.Y*envScale

	// Velocity blend modulated by AccelerationCurve (default 1.0) and DriftCoefficient (default 0.0)
	accel := u.ExtendedStats.AccelerationCurve
	if accel <= 0 {
		accel = 1.0
	}
	drift := clampFloat(u.ExtendedStats.DriftCoefficient, 0, 1.0)
	blend := clampFloat(rcsVelocityBlend*clampFloat(accel, 0.25, 2.5)*(1.0-0.72*drift), 0.04, 0.75)

	u.Vel.X += (desiredVx - u.Vel.X) * blend
	u.Vel.Y += (desiredVy - u.Vel.Y) * blend
}

func moveTowardsPointDecoupled(u *Unit, dst Vec2, speed float64, arriveRadius float64, faceCourse bool, world *WorldState) {
	if u.ExtendedStats.IsStationaryAfterDeployment || speed <= 0 {
		u.Vel.X = 0
		u.Vel.Y = 0
		return
	}
	dx := dst.X - u.Pos.X
	dy := dst.Y - u.Pos.Y
	dist := math.Hypot(dx, dy)
	if dist <= arriveRadius {
		brakePower := u.ExtendedStats.BrakingThrustPower
		if brakePower <= 0 {
			brakePower = 2.0
		}
		damp := u.ExtendedStats.InertialDamping
		if damp <= 0 {
			damp = 1.0
		}
		// Baseline brakePower=2.0, damp=1.0 -> retention = 1 - 0.18 = 0.82
		brakeStrength := clampFloat(0.18*(brakePower/2.0)*clampFloat(damp, 0.35, 2.5), 0.04, 0.45)
		retention := 1.0 - brakeStrength
		u.Vel.X *= retention
		u.Vel.Y *= retention
		return
	}
	course := steerAroundObstaclesToDest(u, dst, 0, world)
	if faceCourse {
		u.Angle = rotateTowards(u.Angle, course, u.TurnRate)
	}
	applyDecoupledThrust(u, course, speed)
}

func unitEffectiveFireRange(u *Unit) float64 {
	fireRange := u.ProjectileRange
	if fireRange <= 0 {
		fireRange = 420.0
	}
	if u.ExtendedStats.EngagementRangeCap > 0 && u.ExtendedStats.EngagementRangeCap < fireRange {
		fireRange = u.ExtendedStats.EngagementRangeCap
	}
	return fireRange
}

func stealthDetectionRange(seeker, target *Unit) float64 {
	if target.ExtendedStats.RadarImmunityActive {
		vis := float64(seeker.ExtendedStats.VisionRange)
		if vis <= 0 {
			vis = 400.0
		}
		return clampFloat(vis*0.4, 80.0, 420.0)
	}
	sensorBase := math.Max(seeker.ExtendedStats.SensorRange, float64(seeker.ExtendedStats.VisionRange))
	if sensorBase <= 0 {
		sensorBase = math.Max(unitEffectiveFireRange(seeker), 420.0)
	}
	tierBonus := 1.0
	if seeker.ExtendedStats.SensorResolutionTier > 1 {
		tierBonus += float64(seeker.ExtendedStats.SensorResolutionTier-1) * 0.12
	}
	rcs := target.ExtendedStats.RadarCrossSection
	if rcs <= 0 {
		rcs = 1.0
	}
	rcsScale := clampFloat(rcs, 0.35, 2.0)
	return sensorBase * 0.5 * tierBonus * rcsScale
}

func canAcquireStealthed(seeker, target *Unit) bool {
	if !target.IsStealthed {
		return true
	}
	return math.Hypot(target.Pos.X-seeker.Pos.X, target.Pos.Y-seeker.Pos.Y) <= stealthDetectionRange(seeker, target)
}

func aimNoseAndFire(u *Unit, target *Unit, world *WorldState) bool {
	if target == nil || target.IsDestroyed || !u.CanFire {
		return false
	}
	if !canAcquireStealthed(u, target) {
		return false
	}
	dist := math.Hypot(target.Pos.X-u.Pos.X, target.Pos.Y-u.Pos.Y)
	fireRange := unitEffectiveFireRange(u)
	if target.IsStealthed {
		fireRange = math.Min(fireRange, stealthDetectionRange(u, target))
	}
	if dist > fireRange*1.25 {
		return false
	}

	aimAngle, leadPos, interceptDist := computeInterceptAim(u, target)
	u.Angle = rotateTowards(u.Angle, aimAngle, u.TurnRate)

	if _, _, inRift := findCoveringRiftField(target.Pos, world); inRift {
		if dist > riftCloseEngagementRange(u, target)+28.0 {
			return true
		}
	}

	tol := firingToleranceRad(u, target, interceptDist)
	if dist <= fireRange+UnitHitboxRadius(target) &&
		interceptDist <= fireRange+UnitHitboxRadius(target) &&
		angleDiffAbs(u.Angle, aimAngle) <= tol &&
		world.HasLineOfSight(u.Pos, target.Pos) &&
		world.HasLineOfSight(u.Pos, leadPos) {
		u.IsFiring = true
	}
	return true
}

// computeHarvesterInterdictPoint calculates a blocking intercept point directly between an enemy
// harvester and its flagship/base (with return-velocity lead, base-clearance clamp, and tight
// lateral picket-line spread so raiding squads seal off the return lane).
func computeHarvesterInterdictPoint(
	u, target *Unit,
	enemyHome Vec2,
	enemyBaseR float64,
	dist, moveSpeed, optRange float64,
	world *WorldState,
) Vec2 {
	if optRange <= 0 {
		optRange = 280.0
	}
	anchor := target.Pos
	if target.AIState == "RETURN" {
		leadTicks := clampFloat(dist/math.Max(moveSpeed*1.35, 1.8), 0, 26.0)
		anchor.X += target.Vel.X * leadTicks
		anchor.Y += target.Vel.Y * leadTicks
	}

	hx := enemyHome.X - anchor.X
	hy := enemyHome.Y - anchor.Y
	hDist := math.Hypot(hx, hy)
	if hDist < 1e-3 {
		return target.Pos
	}
	ux, uy := hx/hDist, hy/hDist

	minClear := UnitHitboxRadius(u) + UnitHitboxRadius(target) + 42.0
	standoff := clampFloat(optRange*0.55, minClear, 210.0)
	if hDist < standoff*1.15 {
		standoff = hDist * 0.52
	}
	if enemyBaseR > 0 {
		maxStandoff := hDist - (enemyBaseR + UnitHitboxRadius(u) + 52.0)
		if maxStandoff > minClear*0.55 && standoff > maxStandoff {
			standoff = maxStandoff
		}
	}

	latOffsets := [3]float64{0.0, 48.0, -48.0}
	lat := latOffsets[(u.SeqID+uint32(u.SlotOffset))%3]
	pt := Vec2{
		X: clampFloat(anchor.X+ux*standoff-uy*lat, 48.0, world.ArenaWidth-48.0),
		Y: clampFloat(anchor.Y+uy*standoff+ux*lat, 48.0, world.ArenaHeight-48.0),
	}

	// If approaching from behind the harvester, arc smoothly around its flank instead of bumping its stern
	segA := envphysics.Vec2{X: u.Pos.X, Y: u.Pos.Y}
	segB := envphysics.Vec2{X: pt.X, Y: pt.Y}
	harvC := envphysics.Vec2{X: target.Pos.X, Y: target.Pos.Y}
	clearR := UnitHitboxRadius(u) + UnitHitboxRadius(target) + 22.0
	if _, hits := envphysics.SegmentCircleHitT(segA, segB, harvC, clearR); hits {
		cross := ux*(u.Pos.Y-target.Pos.Y) - uy*(u.Pos.X-target.Pos.X)
		side := 1.0
		if cross < -1e-3 || (math.Abs(cross) <= 1e-3 && u.SeqID%2 == 1) {
			side = -1.0
		}
		arcR := clearR + 36.0
		pt = Vec2{
			X: clampFloat(target.Pos.X-uy*side*arcR+ux*standoff*0.25, 48.0, world.ArenaWidth-48.0),
			Y: clampFloat(target.Pos.Y+ux*side*arcR+uy*standoff*0.25, 48.0, world.ArenaHeight-48.0),
		}
	}
	return pt
}

// engageHarvesterInterdict drives raid_harvesters / harvester_hunter ships between the target
// harvester and its home flagship/base while firing continuously and suppressing backward KITE.
func engageHarvesterInterdict(u, target *Unit, enemyHome Vec2, enemyBaseR, dist, effSpeed float64, world *WorldState) {
	optRange := u.OptimalRange
	if optRange <= 0 {
		optRange = 280.0
	}
	fireRange := unitEffectiveFireRange(u)
	if optRange > fireRange*0.95 {
		optRange = fireRange * 0.95
	}
	if target.IsStealthed {
		fireRange = math.Min(fireRange, stealthDetectionRange(u, target))
		optRange = math.Min(optRange, fireRange*0.78)
	}

	riftFireCap := fireRange
	if _, _, inRift := findCoveringRiftField(target.Pos, world); inRift {
		closeRange := riftCloseEngagementRange(u, target)
		optRange = math.Min(optRange, closeRange)
		riftFireCap = math.Min(fireRange, closeRange+28.0)
	}

	hasLOS := world.HasLineOfSight(u.Pos, target.Pos)
	toTarget := math.Atan2(target.Pos.Y-u.Pos.Y, target.Pos.X-u.Pos.X)
	aimAngle, leadPos, interceptDist := computeInterceptAim(u, target)
	hasLeadLOS := hasLOS
	if hasLOS && !math.IsInf(interceptDist, 1) {
		hasLeadLOS = world.HasLineOfSight(u.Pos, leadPos)
	}

	if (!hasLOS || !hasLeadLOS) && dist <= fireRange*1.25 {
		u.AIState = "FLANK"
		u.IsFiring = false
		flankOffset := math.Pi * 0.42
		if dist > optRange {
			flankOffset = math.Pi * 0.32
		}
		side := pickOpenFlankSide(u, toTarget, flankOffset, world)
		flankCourse := steerAroundSolidObstacles(u, toTarget+side*flankOffset, world)
		if !math.IsInf(interceptDist, 1) {
			u.Angle = rotateTowards(u.Angle, aimAngle, u.TurnRate)
		} else {
			u.Angle = rotateTowards(u.Angle, toTarget, u.TurnRate)
		}
		applyDecoupledThrust(u, flankCourse, effSpeed)
		return
	}
	u.FlankHoldTicks = 0

	interdictPt := computeHarvesterInterdictPoint(u, target, enemyHome, enemyBaseR, dist, effSpeed, optRange, world)
	interdictCourse := steerAroundObstaclesToDest(u, interdictPt, 0, world)

	if dist <= fireRange*1.30 && !math.IsInf(interceptDist, 1) {
		u.Angle = rotateTowards(u.Angle, aimAngle, u.TurnRate)
	} else {
		u.Angle = rotateTowards(u.Angle, interdictCourse, u.TurnRate)
	}

	// Match harvester velocity along the return lane once holding the blocking slot so it cannot slip past
	moveTowardsFormationSlot(u, interdictPt, target.Vel, effSpeed, false, world)

	tol := firingToleranceRad(u, target, interceptDist)
	if u.CanFire &&
		dist <= riftFireCap+UnitHitboxRadius(target) &&
		interceptDist <= fireRange+UnitHitboxRadius(target) &&
		hasLOS &&
		hasLeadLOS &&
		angleDiffAbs(u.Angle, aimAngle) <= tol {
		u.IsFiring = true
	}
}

func engageTargetWithLOS(u *Unit, target *Unit, dist float64, effSpeed float64, world *WorldState) {
	optRange := u.OptimalRange
	if optRange <= 0 {
		optRange = 280.0
	}
	fireRange := unitEffectiveFireRange(u)
	if optRange > fireRange*0.95 {
		optRange = fireRange * 0.95
	}
	if target.IsStealthed {
		fireRange = math.Min(fireRange, stealthDetectionRange(u, target))
		optRange = math.Min(optRange, fireRange*0.78)
	}

	// Singularity Rift close-assault: dive inside refraction bubble before firing
	riftFireCap := fireRange
	if _, _, inRift := findCoveringRiftField(target.Pos, world); inRift {
		closeRange := riftCloseEngagementRange(u, target)
		optRange = math.Min(optRange, closeRange)
		riftFireCap = math.Min(fireRange, closeRange+28.0)
	}

	hasLOS := world.HasLineOfSight(u.Pos, target.Pos)
	toTarget := math.Atan2(target.Pos.Y-u.Pos.Y, target.Pos.X-u.Pos.X)
	aimAngle, leadPos, interceptDist := computeInterceptAim(u, target)
	hasLeadLOS := hasLOS
	if hasLOS && !math.IsInf(interceptDist, 1) {
		hasLeadLOS = world.HasLineOfSight(u.Pos, leadPos)
	}

	if (!hasLOS || !hasLeadLOS) && dist <= fireRange*1.25 {
		u.AIState = "FLANK"
		u.IsFiring = false
		flankOffset := math.Pi * 0.42
		if dist > optRange {
			flankOffset = math.Pi * 0.32
		}
		side := pickOpenFlankSide(u, toTarget, flankOffset, world)
		flankCourse := steerAroundSolidObstacles(u, toTarget+side*flankOffset, world)
		if !math.IsInf(interceptDist, 1) {
			u.Angle = rotateTowards(u.Angle, aimAngle, u.TurnRate)
		} else {
			u.Angle = rotateTowards(u.Angle, toTarget, u.TurnRate)
		}
		applyDecoupledThrust(u, flankCourse, effSpeed)
		return
	}
	u.FlankHoldTicks = 0

	var closeCourse float64
	hasCloseCourse := false
	getCloseCourse := func() float64 {
		if !hasCloseCourse {
			closeCourse = steerAroundObstaclesToDest(u, target.Pos, 0, world)
			hasCloseCourse = true
		}
		return closeCourse
	}

	if dist <= fireRange*1.25 && !math.IsInf(interceptDist, 1) {
		u.Angle = rotateTowards(u.Angle, aimAngle, u.TurnRate)
	} else {
		u.Angle = rotateTowards(u.Angle, getCloseCourse(), u.TurnRate)
	}

	kiteFrac := 0.48
	if u.Brain.Hydrated {
		optRange = math.Min(fireRange, optRange*u.Brain.EffectiveRangeMult())
		switch u.Brain.TacticalManeuver {
		case "kite_standoff":
			kiteFrac = 0.74
		case "brawl_dive":
			kiteFrac = 0.22
		case "disengage_regroup":
			kiteFrac = 0.62
		case "screen_intercept":
			kiteFrac = 0.36
		default:
			if u.Brain.TacticalDegraded {
				kiteFrac = 0.48 + (u.Brain.EffectiveRangeMult()-1.0)*0.85
			}
		}
		// Smoothly modulate standoff kiting by blended EffectiveCaution and EffectiveAggression
		kiteFrac = clampFloat(
			kiteFrac+(u.Brain.EffectiveCaution-0.45)*0.22-(u.Brain.EffectiveAggression-0.50)*0.16,
			0.15,
			0.82,
		)
	} else if u.Doctrine == "standoff_sniper" {
		kiteFrac = 0.72
	}
	if dist > optRange {
		closeDir := getCloseCourse()
		if u.Brain.Hydrated && u.Brain.FlankAngleDeg > 0 && dist > optRange*1.05 {
			flankRad := clampFloat(u.Brain.FlankAngleDeg, 0, 75.0) * math.Pi / 180.0
			switch u.Brain.TacticalManeuver {
			case "flank_left":
				closeDir = steerAroundSolidObstacles(u, toTarget-flankRad, world)
			case "flank_right":
				closeDir = steerAroundSolidObstacles(u, toTarget+flankRad, world)
			case "pincer_flank":
				sign := 1.0
				if u.SlotOffset%2 == 1 {
					sign = -1.0
				}
				closeDir = steerAroundSolidObstacles(u, toTarget+sign*flankRad*0.75, world)
			}
		}
		applyDecoupledThrust(u, closeDir, effSpeed)
	} else if dist < optRange*kiteFrac && !target.IsBase {
		u.AIState = "KITE"
		retreatCourse := steerAroundSolidObstacles(u, toTarget+math.Pi, world)
		applyDecoupledThrust(u, retreatCourse, effSpeed*0.85)
	} else {
		u.AIState = "FIRE"
		if u.FlankSide == 0 {
			if (u.SeqID+uint32(u.SlotOffset))%2 == 0 {
				u.FlankSide = 1
			} else {
				u.FlankSide = -1
			}
		}
		strafeDir := float64(u.FlankSide)
		if u.Brain.Hydrated {
			switch u.Brain.TacticalManeuver {
			case "flank_left":
				strafeDir = -1.0
			case "flank_right":
				strafeDir = 1.0
			}
		}
		orbitCourse := steerAroundSolidObstacles(u, toTarget+strafeDir*(math.Pi*0.48), world)
		applyDecoupledThrust(u, orbitCourse, effSpeed*0.65)
	}

	tol := firingToleranceRad(u, target, interceptDist)
	if u.CanFire &&
		dist <= riftFireCap+UnitHitboxRadius(target) &&
		interceptDist <= fireRange+UnitHitboxRadius(target) &&
		hasLOS &&
		hasLeadLOS &&
		angleDiffAbs(u.Angle, aimAngle) <= tol {
		u.IsFiring = true
	}
}

// engageScreenIntercept drives firing ships with TacticalManeuver="screen_intercept" onto
// an intercept picket line between their defended anchor (VIP/Flagship/Base) and an incoming threat,
// maintaining continuous weapon fire without kiting behind the defended anchor.
func engageScreenIntercept(u, anchor, target *Unit, dist, effSpeed float64, world *WorldState) {
	fireRange := unitEffectiveFireRange(u)
	if target.IsStealthed {
		fireRange = math.Min(fireRange, stealthDetectionRange(u, target))
	}
	riftFireCap := fireRange
	if _, _, inRift := findCoveringRiftField(target.Pos, world); inRift {
		closeRange := riftCloseEngagementRange(u, target)
		riftFireCap = math.Min(fireRange, closeRange+28.0)
	}

	dx := target.Pos.X - anchor.Pos.X
	dy := target.Pos.Y - anchor.Pos.Y
	anchorToTarget := math.Hypot(dx, dy)
	ux, uy := 1.0, 0.0
	if anchorToTarget > 1e-3 {
		ux, uy = dx/anchorToTarget, dy/anchorToTarget
	}

	minOff := UnitHitboxRadius(anchor) + UnitHitboxRadius(u) + 72.0
	screenOff := clampFloat(anchorToTarget*0.48, minOff, math.Max(minOff, 320.0))
	if anchorToTarget > 0 && screenOff > anchorToTarget-UnitHitboxRadius(target)-UnitHitboxRadius(u)-36.0 {
		screenOff = math.Max(minOff*0.75, anchorToTarget*0.45)
	}

	// Fan multiple screeners laterally along the picket line by SlotOffset so they form a wall
	latStep := 54.0
	if u.Brain.Hydrated && u.Brain.FormationSpacingPx > 0 {
		latStep = clampFloat(u.Brain.FormationSpacingPx*0.75, 42.0, 96.0)
	}
	lat := 0.0
	if u.SlotOffset > 0 {
		sign := 1.0
		if u.SlotOffset%2 == 0 {
			sign = -1.0
		}
		rank := float64((u.SlotOffset + 1) / 2)
		lat = sign * rank * latStep
	}
	screenPt := Vec2{
		X: clampFloat(anchor.Pos.X+ux*screenOff-uy*lat, 48.0, world.ArenaWidth-48.0),
		Y: clampFloat(anchor.Pos.Y+uy*screenOff+ux*lat, 48.0, world.ArenaHeight-48.0),
	}

	hasLOS := world.HasLineOfSight(u.Pos, target.Pos)
	aimAngle, leadPos, interceptDist := computeInterceptAim(u, target)
	hasLeadLOS := hasLOS
	if hasLOS && !math.IsInf(interceptDist, 1) {
		hasLeadLOS = world.HasLineOfSight(u.Pos, leadPos)
	}

	if dist <= fireRange*1.35 && !math.IsInf(interceptDist, 1) {
		u.Angle = rotateTowards(u.Angle, aimAngle, u.TurnRate)
	} else {
		course := steerAroundObstaclesToDest(u, screenPt, 0, world)
		u.Angle = rotateTowards(u.Angle, course, u.TurnRate)
	}

	moveTowardsFormationSlot(u, screenPt, anchor.Vel, effSpeed, false, world)

	tol := firingToleranceRad(u, target, interceptDist)
	if u.CanFire &&
		dist <= riftFireCap+UnitHitboxRadius(target) &&
		interceptDist <= fireRange+UnitHitboxRadius(target) &&
		hasLOS &&
		hasLeadLOS &&
		angleDiffAbs(u.Angle, aimAngle) <= tol {
		u.IsFiring = true
	}
}

func isHostileNearFriendlyHarvester(hostile *Unit, allies []*Unit, radius float64) bool {
	rSq := radius * radius
	for _, ally := range allies {
		if ally == nil || ally.IsDestroyed || !ally.IsHarvester {
			continue
		}
		dx := hostile.Pos.X - ally.Pos.X
		dy := hostile.Pos.Y - ally.Pos.Y
		if dx*dx+dy*dy <= rSq {
			return true
		}
	}
	return false
}

func isPosNearAnyResourceNode(pos Vec2, world *WorldState, radius float64) bool {
	if world == nil {
		return false
	}
	rSq := radius * radius
	near := false
	world.ForEachInBoundsResourceNode(func(node AsteroidNode) {
		if near {
			return
		}
		dx := pos.X - node.Pos.X
		dy := pos.Y - node.Pos.Y
		if dx*dx+dy*dy <= rSq {
			near = true
		}
	})
	return near
}

// findMapControlObjective picks a mid-map / high-value resource cluster for MacroObjective="map_control"
// (distributing squads deterministically across central resource sectors instead of hugging home corner).
func findMapControlObjective(u *Unit, homeSpawn Vec2, world *WorldState) (Vec2, float64, bool) {
	if world == nil {
		return Vec2{}, 0, false
	}
	cx, cy := world.ArenaWidth*0.5, world.ArenaHeight*0.5
	var bestPos Vec2
	bestOrbit := 150.0
	bestScore := math.MaxFloat64
	found := false

	world.ForEachInBoundsResourceNode(func(node AsteroidNode) {
		dCenter := math.Hypot(node.Pos.X-cx, node.Pos.Y-cy)
		dShip := math.Hypot(node.Pos.X-u.Pos.X, node.Pos.Y-u.Pos.Y)
		dHome := math.Hypot(node.Pos.X-homeSpawn.X, node.Pos.Y-homeSpawn.Y)
		// Prefer central/mid-map contested nodes over corner nodes right next to home base
		score := dCenter*1.15 + dShip*0.35 - math.Min(380.0, dHome*0.30)
		// Slight deterministic spread by SquadID so separate map_control squads cover different nodes
		if u.SquadID > 0 && int(node.ID%3) == int(u.SquadID%3) {
			score -= 140.0
		}
		if score < bestScore {
			bestScore = score
			bestPos = node.Pos
			bestOrbit = math.Max(140.0, node.Radius+UnitHitboxRadius(u)+75.0)
			found = true
		}
	})
	return bestPos, bestOrbit, found
}

func computeInterceptAim(shooter, target *Unit) (float64, Vec2, float64) {
	rx := target.Pos.X - shooter.Pos.X
	ry := target.Pos.Y - shooter.Pos.Y
	directDist := math.Hypot(rx, ry)
	directAngle := math.Atan2(ry, rx)

	vp := shooter.ProjectileSpeed
	if vp <= 0 || directDist < 1.0 {
		return directAngle, target.Pos, directDist
	}

	vx, vy := target.Vel.X, target.Vel.Y
	vSq := vx*vx + vy*vy
	if vSq < 1e-6 {
		return directAngle, target.Pos, directDist
	}

	a := vSq - vp*vp
	b := 2.0 * (rx*vx + ry*vy)
	c := rx*rx + ry*ry

	t := -1.0
	if math.Abs(a) < 1e-6 {
		if b < -1e-6 {
			t = -c / b
		}
	} else {
		disc := b*b - 4.0*a*c
		if disc >= 0 {
			sqrtD := math.Sqrt(disc)
			t1 := (-b - sqrtD) / (2.0 * a)
			t2 := (-b + sqrtD) / (2.0 * a)
			if t1 > 0 && t2 > 0 {
				t = math.Min(t1, t2)
			} else if t1 > 0 {
				t = t1
			} else if t2 > 0 {
				t = t2
			}
		}
	}

	if t <= 0 {
		return directAngle, target.Pos, math.Inf(1)
	}

	muzzle := UnitHitboxRadius(shooter) + 6.0
	t -= muzzle / vp
	if t < 0 {
		t = 0
	}
	if shooter.ProjectileRange > 0 {
		maxT := (shooter.ProjectileRange / vp) * 1.5
		if t > maxT {
			t = maxT
		}
	}

	leadPos := Vec2{
		X: target.Pos.X + vx*t,
		Y: target.Pos.Y + vy*t,
	}
	interceptDist := math.Hypot(leadPos.X-shooter.Pos.X, leadPos.Y-shooter.Pos.Y)
	aimAngle := math.Atan2(leadPos.Y-shooter.Pos.Y, leadPos.X-shooter.Pos.X)
	return aimAngle, leadPos, interceptDist
}

func firingToleranceRad(shooter, target *Unit, dist float64) float64 {
	if math.IsInf(dist, 1) || math.IsNaN(dist) {
		return 0.05
	}
	hitR := UnitHitboxRadius(target)
	if shooter.ProjType == "cryo" && shooter.CryoRadius > 0 {
		hitR += shooter.CryoRadius * 0.35
	}
	angHalf := math.Atan2(hitR*0.95, math.Max(1.0, dist))
	minTol, maxTol := 0.06, 0.20
	if shooter.ProjType == "cryo" {
		minTol, maxTol = 0.08, 0.22
	}
	return clampFloat(angHalf*1.2, minTol, maxTol)
}

func findCoveringRiftField(targetPos Vec2, world *WorldState) (Vec2, float64, bool) {
	if world == nil || world.Env == nil {
		return Vec2{}, 0, false
	}
	for _, obj := range world.Env.Objects {
		if obj.Physics.ProjectileBehavior != "refract" || obj.Physics.RefractAngleRad == 0 {
			continue
		}
		refractR := obj.Physics.RepulsionRadius
		fx, fy := obj.Center.X, obj.Center.Y
		for _, c := range obj.Components {
			if c.Kind == "rift_field" {
				refractR = c.Radius
				fx, fy = c.Pos.X, c.Pos.Y
				break
			}
		}
		if refractR > 0 && math.Hypot(targetPos.X-fx, targetPos.Y-fy) <= refractR+24.0 {
			return Vec2{X: fx, Y: fy}, refractR, true
		}
	}
	return Vec2{}, 0, false
}

func riftCloseEngagementRange(shooter, target *Unit) float64 {
	if shooter.ProjType == "cryo" {
		return 130.0
	}
	return UnitHitboxRadius(shooter) + UnitHitboxRadius(target) + 38.0
}

func findOpportunisticInRangeTarget(u *Unit, unitsBySeat *[MaxSeats][]*Unit, world *WorldState) *Unit {
	if !u.CanFire {
		return nil
	}
	baseRange := unitEffectiveFireRange(u)
	var best *Unit
	bestScore := -1e18
	for seatIdx := int8(0); seatIdx < MaxSeats; seatIdx++ {
		if seatIdx == u.SeatIndex {
			continue
		}
		for _, cand := range unitsBySeat[seatIdx] {
			effRange := baseRange * 0.95
			if cand.IsStealthed {
				effRange = math.Min(effRange, stealthDetectionRange(u, cand))
			}
			maxR := effRange + UnitHitboxRadius(cand)
			dx := cand.Pos.X - u.Pos.X
			dy := cand.Pos.Y - u.Pos.Y
			dSq := dx*dx + dy*dy
			if dSq > maxR*maxR {
				continue
			}
			d := math.Sqrt(dSq)
			score := -d
			if cand.IsHarvester && cand.CargoHeld > 0 {
				score += 320.0
			}
			if cand.IsBase {
				score -= 200.0
			}
			if score <= bestScore {
				continue
			}
			if _, _, inRift := findCoveringRiftField(cand.Pos, world); inRift {
				if d > riftCloseEngagementRange(u, cand)+28.0 {
					continue
				}
			}
			if !world.HasLineOfSight(u.Pos, cand.Pos) {
				continue
			}
			bestScore = score
			best = cand
		}
	}
	return best
}

func findMostValuableFriendlyHarvester(u *Unit, allies []*Unit) *Unit {
	return findBestFriendlyHarvesterToEscort(u, allies, nil)
}

// findBestFriendlyHarvesterToEscort spreads escort squads and idle repair units across ALL friendly
// harvesters by penalizing harvesters that already have assigned escorts on this tick.
func findBestFriendlyHarvesterToEscort(u *Unit, allies []*Unit, combatCtx *combatFieldContext) *Unit {
	return findBestFriendlyHarvesterByClassToEscort(u, "", allies, combatCtx)
}

func findBestFriendlyHarvesterByClassToEscort(u *Unit, filterClass string, allies []*Unit, combatCtx *combatFieldContext) *Unit {
	var best *Unit
	bestScore := -1e18
	for _, ally := range allies {
		if ally == nil || ally.IsDestroyed || !ally.IsHarvester {
			continue
		}
		if filterClass != "" && ally.UnitType != filterClass {
			continue
		}
		dx := ally.Pos.X - u.Pos.X
		dy := ally.Pos.Y - u.Pos.Y
		score := float64(ally.CargoHeld)*2.0 + 100.0 - math.Sqrt(dx*dx+dy*dy)*0.08
		if combatCtx != nil && u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
			assigned := combatCtx.harvEscortsBySeat[u.SeatIndex][ally.ID]
			score -= float64(assigned) * 420.0
		}
		if score > bestScore {
			bestScore = score
			best = ally
		}
	}
	if best != nil && combatCtx != nil && u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
		combatCtx.harvEscortsBySeat[u.SeatIndex][best.ID]++
	}
	return best
}

func isBrainFlagshipEscort(u *Unit) bool {
	if !u.Brain.Hydrated {
		return false
	}
	return u.Brain.TargetPriority == "ally_base_defense" && u.Brain.MacroObjective == "escort_convoy"
}

func isBrainHomeDefense(u *Unit) bool {
	if !u.Brain.Hydrated {
		return false
	}
	if u.Brain.TargetPriority == "ally_base_defense" {
		return true
	}
	return u.Brain.MacroObjective == "home_defense" && u.Brain.TargetPriority != "enemy_base"
}

func isBrainEnemyBaseSiege(u *Unit) bool {
	if !u.Brain.Hydrated {
		return false
	}
	return u.Brain.TargetPriority == "enemy_base" || u.Brain.MacroObjective == "base_siege"
}

// stepBulwarkScreenAI drives non-firing shield walls (e.g. aegis_wall): computes a screen
// intercept point spacing_px ahead of the active friendly squad centroid (or PrimaryAnchor)
// along the normalized vector toward the closest hostile threat and holds position facing it.
func stepBulwarkScreenAI(
	u *Unit,
	bases [MaxSeats]*Unit,
	homeSpawn Vec2,
	unitsBySeat *[MaxSeats][]*Unit,
	effSpeed float64,
	world *WorldState,
) {
	anchorPos := homeSpawn
	anchorRadius := 0.0
	hasSquadAnchor := false

	if u.SquadID > 0 && u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
		var sumX, sumY float64
		count := 0
		for _, ally := range unitsBySeat[u.SeatIndex] {
			if ally == nil || ally.IsDestroyed || ally.IsBase || ally.ID == u.ID || ally.SquadID != u.SquadID || !ally.CanFire {
				continue
			}
			sumX += ally.Pos.X
			sumY += ally.Pos.Y
			count++
		}
		if count == 0 {
			for _, ally := range unitsBySeat[u.SeatIndex] {
				if ally == nil || ally.IsDestroyed || ally.IsBase || ally.ID == u.ID || ally.SquadID != u.SquadID {
					continue
				}
				sumX += ally.Pos.X
				sumY += ally.Pos.Y
				count++
			}
		}
		if count > 0 {
			anchorPos = Vec2{X: sumX / float64(count), Y: sumY / float64(count)}
			hasSquadAnchor = true
		}
	}

	if !hasSquadAnchor && u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
		if primaryAnchor := bases[u.SeatIndex]; primaryAnchor != nil && !primaryAnchor.IsDestroyed {
			anchorPos = primaryAnchor.Pos
			anchorRadius = UnitHitboxRadius(primaryAnchor)
		}
	}

	var closestThreat *Unit
	closestDistSq := math.MaxFloat64
	for seatIdx := int8(0); seatIdx < MaxSeats; seatIdx++ {
		if seatIdx == u.SeatIndex {
			continue
		}
		for _, other := range unitsBySeat[seatIdx] {
			if other == nil || other.IsDestroyed || !canAcquireStealthed(u, other) {
				continue
			}
			dx := other.Pos.X - anchorPos.X
			dy := other.Pos.Y - anchorPos.Y
			if dSq := dx*dx + dy*dy; dSq < closestDistSq {
				closestDistSq = dSq
				closestThreat = other
			}
		}
	}

	u.AIState = "SCREEN"
	if closestThreat == nil {
		holdAtPrimaryAnchor(u, bases[u.SeatIndex], homeSpawn, effSpeed, nil, world)
		u.AIState = "SCREEN"
		return
	}

	spacingPx := 62.0
	if u.Brain.Hydrated && u.Brain.FormationSpacingPx > 0 {
		spacingPx = u.Brain.FormationSpacingPx
	}
	screenOffset := anchorRadius + UnitHitboxRadius(u) + spacingPx

	dx := closestThreat.Pos.X - anchorPos.X
	dy := closestThreat.Pos.Y - anchorPos.Y
	dist := math.Hypot(dx, dy)
	screenPt := anchorPos
	if dist > 1e-3 {
		ux, uy := dx/dist, dy/dist
		// Fan multiple shield walls laterally along the screen plane by SlotOffset so they form a wall
		lat := 0.0
		if u.SlotOffset > 0 {
			sign := 1.0
			if u.SlotOffset%2 == 0 {
				sign = -1.0
			}
			rank := float64((u.SlotOffset + 1) / 2)
			lat = sign * rank * math.Max(UnitHitboxRadius(u)*2.2, spacingPx*0.9)
		}
		screenPt = Vec2{
			X: clampFloat(anchorPos.X+ux*screenOffset-uy*lat, 48.0, world.ArenaWidth-48.0),
			Y: clampFloat(anchorPos.Y+uy*screenOffset+ux*lat, 48.0, world.ArenaHeight-48.0),
		}
	}

	// Face the incoming threat to present forward shields
	threatAngle := math.Atan2(closestThreat.Pos.Y-u.Pos.Y, closestThreat.Pos.X-u.Pos.X)
	u.Angle = rotateTowards(u.Angle, threatAngle, u.TurnRate)
	moveTowardsPointDecoupled(u, screenPt, effSpeed, 14.0, false, world)
	clampUnitPos(u, world)
}

// holdAtPrimaryAnchor orbits the faction's PrimaryAnchor (or homeSpawn) when a squad's doctrine target is absent.
func holdAtPrimaryAnchor(u *Unit, anchor *Unit, homeSpawn Vec2, effSpeed float64, opp *Unit, world *WorldState) {
	u.AIState = "ESCORT"
	u.SweepPhase += 0.03
	slotSpread := float64((u.SlotOffset+int(u.SeqID))%4) * (math.Pi * 0.5)
	ang := slotSpread + math.Sin(u.SweepPhase)*0.55
	center := homeSpawn
	orbitR := 145.0
	anchorVel := Vec2{}
	if anchor != nil && !anchor.IsDestroyed {
		center = anchor.Pos
		orbitR = math.Max(160.0, UnitHitboxRadius(anchor)+UnitHitboxRadius(u)+80.0)
		anchorVel = anchor.Vel
		ang += anchor.Angle
	}
	slot := Vec2{
		X: clampFloat(center.X+math.Cos(ang)*orbitR, 48.0, world.ArenaWidth-48.0),
		Y: clampFloat(center.Y+math.Sin(ang)*orbitR, 48.0, world.ArenaHeight-48.0),
	}
	aiming := aimNoseAndFire(u, opp, world)
	moveTowardsFormationSlot(u, slot, anchorVel, effSpeed*0.92, !aiming, world)
	clampUnitPos(u, world)
}

func parseBoundDockID(ref string) int {
	if len(ref) == 1 && ref[0] >= '1' && ref[0] <= '8' {
		return int(ref[0] - '0')
	}
	return 0
}

// resolveHealingLoopVIP resolves the squad leader a healing_loop repair unit trails:
// bound dock (1..8) -> nearest active friendly squad fallback -> nil (hold at PrimaryAnchor).
// When the bound dock deploys a fresh squad while on fallback, it snaps back immediately iff distance <= rebindRange.
func resolveHealingLoopVIP(u, squadLeader *Unit, rebindRange float64, combatCtx *combatFieldContext) *Unit {
	if combatCtx == nil || u.SeatIndex < 0 || int(u.SeatIndex) >= MaxSeats {
		return nil
	}
	// Keep multi-healer squad wingmen synced with their leader's fallback binding
	if !u.IsSquadLeader && squadLeader != nil && !squadLeader.IsDestroyed {
		u.HealFallbackSquadID = squadLeader.HealFallbackSquadID
	}

	var fbLeader *Unit
	if u.HealFallbackSquadID > 0 {
		cand := combatCtx.squadLeaders[squadKey{seat: u.SeatIndex, squadID: u.HealFallbackSquadID}]
		if cand != nil && !cand.IsDestroyed && cand.SquadID != u.SquadID {
			fbLeader = cand
		} else {
			u.HealFallbackSquadID = 0
		}
	}

	boundDock := parseBoundDockID(u.DoctrineTargetRef)
	var boundLeader *Unit
	if boundDock > 0 && combatCtx.dockSquadLeader[u.SeatIndex] != nil {
		cand := combatCtx.dockSquadLeader[u.SeatIndex][boundDock]
		if cand != nil && !cand.IsDestroyed && cand.SquadID != u.SquadID {
			boundLeader = cand
		}
	}

	if boundLeader != nil {
		if fbLeader == nil {
			u.HealFallbackSquadID = 0
			return boundLeader
		}
		distBound := math.Hypot(boundLeader.Pos.X-u.Pos.X, boundLeader.Pos.Y-u.Pos.Y)
		if distBound <= rebindRange {
			u.HealFallbackSquadID = 0
			if u.RepairTargetID != "" && u.RepairTargetID != boundLeader.ID {
				u.RepairTargetID = ""
			}
			return boundLeader
		}
		return fbLeader
	}

	if fbLeader != nil {
		return fbLeader
	}

	// Bound dock is wiped (or unbound): attach to nearest active friendly squad (prefer non-repair squads)
	var nearest *Unit
	bestScore := math.MaxFloat64
	for key, cand := range combatCtx.squadLeaders {
		if key.seat != u.SeatIndex || cand == nil || cand.IsDestroyed || cand.IsBase || cand.SquadID == u.SquadID {
			continue
		}
		d := math.Hypot(cand.Pos.X-u.Pos.X, cand.Pos.Y-u.Pos.Y)
		if isRepairUnit(cand) {
			d += 2000.0
		}
		if d < bestScore {
			bestScore = d
			nearest = cand
		}
	}
	if nearest != nil {
		u.HealFallbackSquadID = nearest.SquadID
	}
	return nearest
}

func findMostDamagedAllyInSquad(healer *Unit, squadID int32, allies []*Unit) *Unit {
	if squadID <= 0 {
		return nil
	}
	var best *Unit
	bestScore := -1e18
	for _, ally := range allies {
		if ally == nil || ally.IsDestroyed || ally.IsBase || ally.ID == healer.ID || ally.SquadID != squadID {
			continue
		}
		ms, mh := unitMissingVitals(ally)
		if ms+mh <= 2.0 {
			continue
		}
		d := math.Hypot(ally.Pos.X-healer.Pos.X, ally.Pos.Y-healer.Pos.Y)
		score := mh*2.5 + ms - d*0.35
		if score > bestScore {
			bestScore = score
			best = ally
		}
	}
	return best
}

func findResourceHunterObjective(u *Unit, resourceKey string, world *WorldState) (Vec2, float64, bool) {
	if world == nil {
		return Vec2{}, 0, false
	}
	var bestPos Vec2
	bestOrbit := 130.0
	bestDistSq := math.MaxFloat64
	found := false
	world.ForEachInBoundsResourceNode(func(node AsteroidNode) {
		if resourceKey != "" && node.ResourceKey != resourceKey {
			return
		}
		dx := node.Pos.X - u.Pos.X
		dy := node.Pos.Y - u.Pos.Y
		dSq := dx*dx + dy*dy
		if dSq < bestDistSq {
			bestDistSq = dSq
			bestPos = node.Pos
			bestOrbit = math.Max(120.0, node.Radius+UnitHitboxRadius(u)+60.0)
			found = true
		}
	})
	return bestPos, bestOrbit, found
}

func findCargoHunterObjective(u *Unit, world *WorldState) (Vec2, bool) {
	if world == nil || len(world.CargoDrops) == 0 {
		return Vec2{}, false
	}
	var bestPos Vec2
	bestDistSq := math.MaxFloat64
	found := false
	for _, drop := range world.CargoDrops {
		if drop == nil || drop.Amount <= 0 || drop.RemainingTicks == 0 {
			continue
		}
		dx := drop.Pos.X - u.Pos.X
		dy := drop.Pos.Y - u.Pos.Y
		dSq := dx*dx + dy*dy
		if dSq < bestDistSq {
			bestDistSq = dSq
			bestPos = drop.Pos
			found = true
		}
	}
	return bestPos, found
}

func findStructureHunterObjective(u *Unit, objectType string, world *WorldState) (Vec2, float64, bool) {
	if world == nil || world.Env == nil || objectType == "" {
		return Vec2{}, 0, false
	}
	var bestPos Vec2
	bestOrbit := 180.0
	bestDistSq := math.MaxFloat64
	found := false
	for _, obj := range world.Env.Objects {
		if obj == nil || obj.ObjectType != objectType {
			continue
		}
		dx := obj.Center.X - u.Pos.X
		dy := obj.Center.Y - u.Pos.Y
		dSq := dx*dx + dy*dy
		if dSq < bestDistSq {
			bestDistSq = dSq
			bestPos = Vec2{X: obj.Center.X, Y: obj.Center.Y}
			bestOrbit = math.Max(140.0, obj.BoundingRadius+UnitHitboxRadius(u)+85.0)
			found = true
		}
	}
	return bestPos, bestOrbit, found
}

// computeCombatPatrolPoint fans patrolling combat/repair units across active resource sectors or
// flank lanes instead of converging all idle ships at map dead-center (W/2, H/2).
func computeCombatPatrolPoint(u *Unit, homePos Vec2, world *WorldState) Vec2 {
	if world != nil {
		// Deterministically pick one of the live resource zones to patrol/contest
		nodeIdx := 0
		var chosen Vec2
		found := false
		seed := int(u.SeqID)
		if u.SquadID > 0 {
			seed = int(u.SquadID)
		}
		totalNodes := 0
		world.ForEachInBoundsResourceNode(func(_ AsteroidNode) {
			totalNodes++
		})
		if totalNodes > 0 {
			targetIdx := (seed + int(u.SeatIndex)*3) % totalNodes
			if targetIdx < 0 {
				targetIdx = -targetIdx
			}
			world.ForEachInBoundsResourceNode(func(node AsteroidNode) {
				if nodeIdx == targetIdx {
					chosen = node.Pos
					found = true
				}
				nodeIdx++
			})
			if found {
				return chosen
			}
		}
	}
	return computeHarvesterPatrolPoint(u, homePos, world)
}

func findFriendlyRepairVIP(u, squadLeader *Unit, allies []*Unit) *Unit {
	if squadLeader != nil && !squadLeader.IsDestroyed && squadLeader.ID != u.ID && isRepairUnit(squadLeader) {
		return squadLeader
	}
	var bestSquad *Unit
	bestSquadDistSq := math.MaxFloat64
	var bestAny *Unit
	bestAnyDistSq := math.MaxFloat64
	for _, ally := range allies {
		if ally == nil || ally.IsDestroyed || ally.ID == u.ID || !isRepairUnit(ally) {
			continue
		}
		dx := ally.Pos.X - u.Pos.X
		dy := ally.Pos.Y - u.Pos.Y
		dSq := dx*dx + dy*dy
		if u.SquadID > 0 && ally.SquadID == u.SquadID {
			if dSq < bestSquadDistSq {
				bestSquadDistSq = dSq
				bestSquad = ally
			}
		}
		if dSq < bestAnyDistSq {
			bestAnyDistSq = dSq
			bestAny = ally
		}
	}
	if bestSquad != nil {
		return bestSquad
	}
	return bestAny
}

func computeFormationSlot(leader, follower *Unit, formation string, slotIdx int) Vec2 {
	if slotIdx <= 0 {
		slotIdx = 1
	}
	side := 1.0
	if slotIdx%2 == 0 {
		side = -1.0
	}
	rank := float64((slotIdx + 1) / 2)

	minSep := (UnitHitboxRadius(leader) + UnitHitboxRadius(follower)) * 1.18
	spacing := minSep
	if leader.Brain.Hydrated && leader.Brain.FormationSpacingPx > spacing {
		spacing = leader.Brain.FormationSpacingPx
	}
	var localX, localY float64
	switch formation {
	case "line":
		localX = 0
		localY = side * rank * math.Max(56.0, spacing)
	case "flank":
		localX = math.Max(35.0, spacing*0.52)
		localY = side * rank * math.Max(78.0, spacing*1.12)
	case "guard", "guard_ring":
		angle := float64(slotIdx) * (2.0 * math.Pi / 5.0)
		guardR := math.Max(68.0, spacing*1.12)
		localX = math.Cos(angle) * guardR
		localY = math.Sin(angle) * guardR
	case "column":
		// Single-file line ahead for threading narrow asteroid gaps
		step := math.Max(56.0, spacing*1.02)
		localX = -float64(slotIdx) * step
		localY = 0
	case "diamond":
		// 4-point perimeter: flanks (1,2), forward point (3), rear guard (4)
		r := math.Max(64.0, spacing*1.12)
		switch slotIdx {
		case 1:
			localX, localY = 0, r
		case 2:
			localX, localY = 0, -r
		case 3:
			localX, localY = r, 0
		case 4:
			localX, localY = -r, 0
		default:
			localX, localY = -rank*r*0.85, side*r
		}
	case "echelon_left":
		// Oblique diagonal stair-step trailing to port (-Y)
		step := math.Max(48.0, spacing*0.80)
		localX = -float64(slotIdx) * step
		localY = -float64(slotIdx) * step
	case "echelon_right", "echelon":
		// Oblique diagonal stair-step trailing to starboard (+Y)
		step := math.Max(48.0, spacing*0.80)
		localX = -float64(slotIdx) * step
		localY = float64(slotIdx) * step
	case "phalanx":
		// Staggered double-rank shield wall: leader center-front, 1-2 front wings, 3-4 sheltered rear support
		s := math.Max(58.0, spacing*1.05)
		if slotIdx <= 2 {
			localX = s * 0.14
			localY = side * s
		} else {
			localX = -s * 0.96
			localY = side * s * 0.56
		}
	case "crescent":
		// Concave forward arc converging all weapons toward the frontal bearing
		arcAngles := [4]float64{0.52, -0.52, 1.04, -1.04}
		arcR := math.Max(120.0, spacing*2.15) * (1.0 + float64((slotIdx-1)/4)*0.55)
		ang := arcAngles[(slotIdx-1)%4]
		localX = (1.0 - math.Cos(ang)) * arcR * 1.15
		localY = math.Sin(ang) * arcR
	case "skirmish_spread":
		// Wide staggered anti-AoE grid/arc maximizing inter-ship dispersion against splash/cryo
		spreadR := math.Max(90.0, spacing)
		row := float64((slotIdx - 1) / 2)
		staggerX := -row * spreadR * 0.85
		if slotIdx%2 == 0 {
			staggerX -= spreadR * 0.35
		}
		localX = staggerX
		localY = side * (rank * spreadR * 1.15)
	case "none":
		// Loose degraded Ensign scatter
		step := math.Max(64.0, spacing*1.15)
		localX = -rank * step * 0.70
		localY = side * rank * step
	default: // wedge
		step := math.Max(48.0, spacing*0.78)
		localX = -rank * step
		localY = side * rank * step
	}

	// Apply highest-ranking living officer's FormationPlacementPref so officer positioning
	// emerges naturally from formation geometry (with zero visual rank tells).
	// Preserve 360-degree radial symmetry on guard/guard_ring/diamond when centered/anchored.
	isSymmetricPerimeter := formation == "guard" || formation == "guard_ring" || formation == "diamond"
	if leader.Brain.Hydrated {
		switch leader.Brain.LeaderPlacementPref {
		case "rear":
			localX += spacing * 1.25
		case "center", "anchor":
			if !isSymmetricPerimeter {
				localX += spacing * 0.45
			}
		case "flank_left":
			localY += spacing * 0.75
		case "flank_right":
			localY -= spacing * 0.75
		}
	}

	heading := leader.Angle
	if leader.HasFormHeading {
		heading = leader.FormationHeading
	}
	c, s := math.Cos(heading), math.Sin(heading)
	return Vec2{
		X: leader.Pos.X + localX*c - localY*s,
		Y: leader.Pos.Y + localX*s + localY*c,
	}
}

// moveTowardsFormationSlot matches the leader's velocity when holding slot and leads moving slots
// so fast wingmen cruise smoothly beside slow leaders without surge-brake stuttering.
func moveTowardsFormationSlot(u *Unit, slot Vec2, leaderVel Vec2, maxSpeed float64, faceCourse bool, world *WorldState) {
	if u.ExtendedStats.IsStationaryAfterDeployment || maxSpeed <= 0 {
		u.Vel.X = 0
		u.Vel.Y = 0
		return
	}
	dx := slot.X - u.Pos.X
	dy := slot.Y - u.Pos.Y
	dist := math.Hypot(dx, dy)

	if dist <= 28.0 {
		// Inside formation pocket: smoothly match leader velocity plus gentle slot centering
		pullVx := dx * 0.12
		pullVy := dy * 0.12
		desVx := leaderVel.X + pullVx + u.EnvAccel.X
		desVy := leaderVel.Y + pullVy + u.EnvAccel.Y
		spd := math.Hypot(desVx, desVy)
		if spd > maxSpeed {
			desVx = (desVx / spd) * maxSpeed
			desVy = (desVy / spd) * maxSpeed
		}
		u.Vel.X += (desVx - u.Vel.X) * rcsVelocityBlend
		u.Vel.Y += (desVy - u.Vel.Y) * rcsVelocityBlend
		if faceCourse {
			if math.Hypot(leaderVel.X, leaderVel.Y) > 0.35 {
				u.Angle = rotateTowards(u.Angle, math.Atan2(leaderVel.Y, leaderVel.X), u.TurnRate)
			} else if dist > 4.0 {
				u.Angle = rotateTowards(u.Angle, math.Atan2(dy, dx), u.TurnRate)
			}
		}
		return
	}

	// Lead moving formation slot proportionally to intercept time (clamped to avoid overshooting turns)
	leadTicks := clampFloat(dist/math.Max(maxSpeed, 0.5), 0, 12.0)
	leadDst := Vec2{
		X: clampFloat(slot.X+leaderVel.X*leadTicks, 40.0, world.ArenaWidth-40.0),
		Y: clampFloat(slot.Y+leaderVel.Y*leadTicks, 40.0, world.ArenaHeight-40.0),
	}
	course := steerAroundObstaclesToDest(u, leadDst, 0, world)
	if faceCourse {
		u.Angle = rotateTowards(u.Angle, course, u.TurnRate)
	}
	// Smooth approach slowdown when close to slot while preserving leader cruise speed
	leaderSpd := math.Hypot(leaderVel.X, leaderVel.Y)
	desiredSpd := maxSpeed
	if dist < 95.0 {
		t := clampFloat((dist-28.0)/67.0, 0, 1)
		desiredSpd = math.Min(maxSpeed, leaderSpd+(maxSpeed-leaderSpd)*t+0.45)
	}
	applyDecoupledThrust(u, course, desiredSpd)
}

func isReturningHarvester(u *Unit) bool {
	return u != nil && !u.IsDestroyed && u.IsHarvester && u.AIState == "RETURN" && u.CargoHeld > 0
}

func isMobileFlagship(u *Unit) bool {
	return u != nil && !u.IsDestroyed && u.IsBase && u.Speed > 0
}

// pickWallAwarePerp returns a unit perpendicular vector to (dirX, dirY) pointing away from
// the corridor centerline (or deterministic SeqID side), flipping inward if pinned against an arena wall.
func pickWallAwarePerp(u *Unit, rad, dirX, dirY, sideOff float64, world *WorldState) (float64, float64) {
	side := 1.0
	if sideOff > 4.0 {
		side = 1.0
	} else if sideOff < -4.0 {
		side = -1.0
	} else if u.SeqID%2 == 1 {
		side = -1.0
	}
	perpX := -dirY * side
	perpY := dirX * side
	if world != nil {
		wallPad := math.Max(42.0, rad+16.0)
		px := u.Pos.X + perpX*90.0
		py := u.Pos.Y + perpY*90.0
		if px < wallPad || px > world.ArenaWidth-wallPad || py < wallPad || py > world.ArenaHeight-wallPad {
			ax2 := u.Pos.X - perpX*90.0
			ay2 := u.Pos.Y - perpY*90.0
			if ax2 >= wallPad && ax2 <= world.ArenaWidth-wallPad && ay2 >= wallPad && ay2 <= world.ArenaHeight-wallPad {
				perpX = -perpX
				perpY = -perpY
			}
		}
	}
	return perpX, perpY
}

// applyLocalUnitAvoidance coordinates same-faction right-of-way and local neighbor avoidance:
//  1. Mobile Flagships have absolute right-of-way over own-faction units (never pushed by allies)
//     and own-faction ships actively part a wide forward corridor ahead of a moving Flagship.
//  2. Returning harvesters keep corridor yielding over regular friendly mobile units.
//  3. Same-faction peers part lanes tangentially without backward braking so faster/transiting
//     allies flow smoothly past slower or hovering teammates.
func applyLocalUnitAvoidance(allUnits []*Unit, bases [MaxSeats]*Unit, spawns [MaxSeats]Vec2, world *WorldState) {
	n := len(allUnits)
	if n < 2 {
		return
	}
	const (
		enemySoftBuffer = 18.0
		peerSoftBuffer  = 28.0
		peerLaneReach   = 68.0
	)
	radii := make([]float64, n)
	speeds := make([]float64, n)
	dirXs := make([]float64, n)
	dirYs := make([]float64, n)
	type retCorridor struct {
		unit     *Unit
		rad      float64
		dirX     float64
		dirY     float64
		distHome float64
	}
	type flagCorridor struct {
		unit   *Unit
		rad    float64
		dirX   float64
		dirY   float64
		speed  float64
		moving bool
	}
	var retHarvs [MaxSeats][]retCorridor
	var flagships [MaxSeats]flagCorridor
	for i, u := range allUnits {
		r := UnitHitboxRadius(u)
		radii[i] = r
		spd := math.Hypot(u.Vel.X, u.Vel.Y)
		speeds[i] = spd
		if spd > 0.12 {
			dirXs[i] = u.Vel.X / spd
			dirYs[i] = u.Vel.Y / spd
		} else {
			dirXs[i] = math.Cos(u.Angle)
			dirYs[i] = math.Sin(u.Angle)
		}
		if u.SeatIndex < 0 || int(u.SeatIndex) >= MaxSeats {
			continue
		}
		if isMobileFlagship(u) {
			flagships[u.SeatIndex] = flagCorridor{
				unit:   u,
				rad:    r,
				dirX:   dirXs[i],
				dirY:   dirYs[i],
				speed:  spd,
				moving: spd > 0.15,
			}
		}
		if isReturningHarvester(u) {
			home := spawns[u.SeatIndex]
			if b := bases[u.SeatIndex]; b != nil && !b.IsDestroyed {
				home = b.Pos
			}
			hx := home.X - u.Pos.X
			hy := home.Y - u.Pos.Y
			hd := math.Hypot(hx, hy)
			var dx, dy float64
			if hd > 1e-3 {
				dx, dy = hx/hd, hy/hd
			} else {
				dx, dy = math.Cos(u.Angle), math.Sin(u.Angle)
			}
			retHarvs[u.SeatIndex] = append(retHarvs[u.SeatIndex], retCorridor{
				unit: u, rad: r, dirX: dx, dirY: dy, distHome: hd,
			})
		}
	}

	for i := 0; i < n; i++ {
		u := allUnits[i]
		uFlag := isMobileFlagship(u)
		if (u.ExtendedStats.IsStationaryAfterDeployment && !uFlag) || (u.IsBase && u.Speed <= 0) || u.Speed <= 0 {
			continue
		}
		radA := radii[i]
		uSpd := speeds[i]
		uDirX, uDirY := dirXs[i], dirYs[i]
		uRet := isReturningHarvester(u)

		var ax, ay float64
		var peerYieldX, peerYieldY float64

		for j := 0; j < n; j++ {
			if i == j {
				continue
			}
			other := allUnits[j]
			sameFaction := other.SeatIndex == u.SeatIndex

			// Tier 3 right-of-way: Mobile Flagships are never nudged by own-faction non-base units.
			if uFlag && sameFaction && !other.IsBase {
				continue
			}
			// Tier 2 right-of-way: Returning harvesters ignore lower-tier own-faction mobile units.
			if uRet && sameFaction && !other.IsBase && !isReturningHarvester(other) {
				continue
			}

			radSum := radA + radii[j]
			if sameFaction && !other.IsBase {
				// Same-faction peer avoidance: proactive lane-yielding + zero-drag tangential slide.
				otherSpd := speeds[j]
				maxBuf := peerSoftBuffer
				if otherSpd > 0.35 || uSpd > 0.35 {
					maxBuf = peerLaneReach
				}
				broadR := radSum + maxBuf
				dx := u.Pos.X - other.Pos.X
				if dx >= broadR || dx <= -broadR {
					continue
				}
				dy := u.Pos.Y - other.Pos.Y
				if dy >= broadR || dy <= -broadR {
					continue
				}
				d2 := dx*dx + dy*dy
				if d2 >= broadR*broadR || d2 < 1e-6 {
					continue
				}

				// Proactive lane-clearing: if teammate `other` is transiting faster toward `u`,
				// `u` steps laterally out of `other`'s forward path before contact.
				if !uRet && otherSpd > 0.35 && (otherSpd > uSpd+0.20 || uSpd < 0.35) {
					oDirX, oDirY := dirXs[j], dirYs[j]
					fwd := dx*oDirX + dy*oDirY
					laneLen := radSum + peerLaneReach
					laneW := radSum + 34.0
					if fwd > -(radSum*0.35) && fwd < laneLen {
						sideOff := oDirX*dy - oDirY*dx
						absSide := math.Abs(sideOff)
						if absSide < laneW {
							perpX, perpY := pickWallAwarePerp(u, radA, oDirX, oDirY, sideOff, world)
							wFwd := clampFloat(1.0-0.65*(math.Max(0, fwd)/laneLen), 0.35, 1.0)
							wLat := clampFloat(1.0-(absSide/laneW), 0.25, 1.0)
							w := wFwd * wLat
							peerYieldX += perpX * w
							peerYieldY += perpY * w
						}
					}
				}

				closeR := radSum + peerSoftBuffer
				if d2 < closeR*closeR {
					d := math.Sqrt(d2)
					nx, ny := dx/d, dy/d
					weight := (closeR - d) / peerSoftBuffer
					if weight > 1.0 {
						weight = 1.0
					}
					// If `u` is faster than `other`, reduce `u`'s deflection so the slower ally yields more.
					if uSpd > otherSpd+0.30 {
						weight *= 0.30
					} else if otherSpd > uSpd+0.30 {
						weight *= 1.25
					}
					if uSpd > 0.20 {
						// Strip any backward component against `u`'s travel vector so teammates never brake each other.
						dot := nx*uDirX + ny*uDirY
						if dot < 0 {
							tx := nx - dot*uDirX
							ty := ny - dot*uDirY
							tMag := math.Hypot(tx, ty)
							if tMag < 0.15 {
								sideOff := uDirX*dy - uDirY*dx
								tx, ty = pickWallAwarePerp(u, radA, uDirX, uDirY, sideOff, world)
							} else {
								tx /= tMag
								ty /= tMag
							}
							ax += tx * weight * 0.95
							ay += ty * weight * 0.95
						} else {
							ax += (nx - ny*0.35) * weight * 0.85
							ay += (ny + nx*0.35) * weight * 0.85
						}
					} else {
						ax += (nx - ny*0.35) * weight
						ay += (ny + nx*0.35) * weight
					}
				}
				continue
			}

			// Enemy units and bases use standard soft repulsion.
			avoidR := radSum + enemySoftBuffer
			dx := u.Pos.X - other.Pos.X
			if dx >= avoidR || dx <= -avoidR {
				continue
			}
			dy := u.Pos.Y - other.Pos.Y
			if dy >= avoidR || dy <= -avoidR {
				continue
			}
			d2 := dx*dx + dy*dy
			if d2 >= avoidR*avoidR || d2 < 1e-6 {
				continue
			}
			d := math.Sqrt(d2)
			nx, ny := dx/d, dy/d
			weight := (avoidR - d) / enemySoftBuffer
			if weight > 1.0 {
				weight = 1.0
			}
			// Outward push plus subtle right-hand tangential slide to break head-on symmetry.
			ax += (nx - ny*0.35) * weight
			ay += (ny + nx*0.35) * weight
		}

		mag := math.Hypot(ax, ay)
		if mag > 1e-4 {
			maxNudge := u.Speed * 0.28
			scale := math.Min(1.0, mag) * maxNudge / mag
			u.Vel.X += ax * scale
			u.Vel.Y += ay * scale
		}

		// Active corridor yielding for non-base units (Priority: Mobile Flagship -> Returning Harvester -> Faster Peer).
		yieldedToFlagship := false
		if !u.IsBase && u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
			fc := flagships[u.SeatIndex]
			if fc.unit != nil && fc.unit.ID != u.ID {
				rx := u.Pos.X - fc.unit.Pos.X
				ry := u.Pos.Y - fc.unit.Pos.Y
				fwd := rx*fc.dirX + ry*fc.dirY
				sideOff := fc.dirX*ry - fc.dirY*rx
				absSide := math.Abs(sideOff)

				var corridorLen, corridorW, backPad float64
				if fc.moving {
					corridorLen = clampFloat(210.0+fc.rad*1.6+fc.speed*55.0, 220.0, 390.0)
					corridorW = fc.rad + radA + 76.0
					backPad = fc.rad + radA + 20.0
				} else {
					corridorLen = fc.rad + radA + 80.0
					corridorW = fc.rad + radA + 42.0
					backPad = fc.rad + radA + 12.0
				}

				if fwd >= -backPad && fwd <= corridorLen && absSide < corridorW {
					// Returning harvesters only yield laterally while the Flagship is actively moving
					// (never pushed away when approaching a stationary Flagship to offload).
					if !uRet || fc.moving {
						perpX, perpY := pickWallAwarePerp(u, radA, fc.dirX, fc.dirY, sideOff, world)
						wFwd := 1.0
						if fwd > 0 && corridorLen > 1.0 {
							wFwd = clampFloat(1.0-0.60*(fwd/corridorLen), 0.40, 1.0)
						}
						wLat := clampFloat(1.0-(absSide/corridorW), 0.35, 1.0)
						w := wFwd * wLat
						fx := perpX * w
						fy := perpY * w

						// Close to hull: add radial peel for non-returning ships so clusters split off the bow.
						if !uRet && fwd < fc.rad+radA+24.0 {
							d := math.Hypot(rx, ry)
							if d > 1e-3 {
								fx += (rx / d) * w * 0.70
								fy += (ry / d) * w * 0.70
							}
						}

						fmag := math.Hypot(fx, fy)
						if fmag > 1e-4 {
							yieldedToFlagship = true
							yieldSpd := clampFloat(math.Max(u.Speed*1.15, fc.speed*1.35), 2.2, math.Max(u.Speed*1.55, 5.2))
							blend := 0.58
							posStep := 0.78
							if !fc.moving {
								yieldSpd *= 0.65
								blend = 0.35
								posStep = 0.40
							}
							vx := (fx / fmag) * yieldSpd * math.Min(1.0, fmag)
							vy := (fy / fmag) * yieldSpd * math.Min(1.0, fmag)
							u.Vel.X += (vx - u.Vel.X) * blend
							u.Vel.Y += (vy - u.Vel.Y) * blend
							if world != nil {
								edgePad := math.Max(28.0, radA+4.0)
								u.Pos.X = clampFloat(u.Pos.X+vx*posStep, edgePad, world.ArenaWidth-edgePad)
								u.Pos.Y = clampFloat(u.Pos.Y+vy*posStep, edgePad, world.ArenaHeight-edgePad)
							} else {
								u.Pos.X += vx * posStep
								u.Pos.Y += vy * posStep
							}
						}
					}
				}
			}
		}

		// Active corridor yielding for own-faction returning harvesters.
		yieldedToHarv := false
		if !yieldedToFlagship && !u.IsBase && !uRet && u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats && len(retHarvs[u.SeatIndex]) > 0 {
			var yx, yy float64
			for _, rc := range retHarvs[u.SeatIndex] {
				h := rc.unit
				if h.ID == u.ID {
					continue
				}
				corridorLen := clampFloat(190.0+rc.rad*1.5, 195.0, 320.0)
				if rc.distHome+24.0 < corridorLen {
					corridorLen = rc.distHome + 24.0
				}
				corridorW := rc.rad + radA + 46.0
				rx := u.Pos.X - h.Pos.X
				ry := u.Pos.Y - h.Pos.Y
				fwd := rx*rc.dirX + ry*rc.dirY
				if fwd < -(rc.rad+radA+24.0) || fwd > corridorLen {
					continue
				}
				sideOff := rc.dirX*ry - rc.dirY*rx
				absSide := math.Abs(sideOff)
				if absSide >= corridorW {
					continue
				}

				perpX, perpY := pickWallAwarePerp(u, radA, rc.dirX, rc.dirY, sideOff, world)

				wFwd := 1.0
				if fwd > 0 && corridorLen > 1.0 {
					wFwd = clampFloat(1.0-0.65*(fwd/corridorLen), 0.35, 1.0)
				}
				wLat := clampFloat(1.0-(absSide/corridorW), 0.30, 1.0)
				w := wFwd * wLat
				yx += perpX * w
				yy += perpY * w

				// Add direct radial push when right next to the harvester hull so clusters split cleanly
				if fwd < rc.rad+radA {
					d := math.Hypot(rx, ry)
					if d > 1e-3 {
						yx += (rx / d) * w * 0.65
						yy += (ry / d) * w * 0.65
					}
				}
			}

			ymag := math.Hypot(yx, yy)
			if ymag > 1e-4 {
				yieldedToHarv = true
				yieldSpd := clampFloat(math.Max(u.Speed*0.95, 1.8), 1.4, math.Min(u.Speed*1.35, 4.2))
				vx := (yx / ymag) * yieldSpd * math.Min(1.0, ymag)
				vy := (yy / ymag) * yieldSpd * math.Min(1.0, ymag)
				u.Vel.X += (vx - u.Vel.X) * 0.45
				u.Vel.Y += (vy - u.Vel.Y) * 0.45
				// Direct small clamped step so braking/hovering ships near the flagship part immediately
				if world != nil {
					edgePad := math.Max(28.0, radA+4.0)
					u.Pos.X = clampFloat(u.Pos.X+vx*0.65, edgePad, world.ArenaWidth-edgePad)
					u.Pos.Y = clampFloat(u.Pos.Y+vy*0.65, edgePad, world.ArenaHeight-edgePad)
				} else {
					u.Pos.X += vx * 0.65
					u.Pos.Y += vy * 0.65
				}
			}
		}

		// Peer teammate lane yielding: slower/hovering allies step aside for faster transiting teammates.
		if !yieldedToFlagship && !yieldedToHarv && !u.IsBase && !uRet {
			pmag := math.Hypot(peerYieldX, peerYieldY)
			if pmag > 1e-4 {
				yieldSpd := clampFloat(math.Max(u.Speed*0.78, 1.4), 1.2, math.Max(u.Speed*1.15, 3.4))
				vx := (peerYieldX / pmag) * yieldSpd * math.Min(1.0, pmag)
				vy := (peerYieldY / pmag) * yieldSpd * math.Min(1.0, pmag)
				u.Vel.X += (vx - u.Vel.X) * 0.34
				u.Vel.Y += (vy - u.Vel.Y) * 0.34
				if world != nil {
					edgePad := math.Max(28.0, radA+4.0)
					u.Pos.X = clampFloat(u.Pos.X+vx*0.42, edgePad, world.ArenaWidth-edgePad)
					u.Pos.Y = clampFloat(u.Pos.Y+vy*0.42, edgePad, world.ArenaHeight-edgePad)
				} else {
					u.Pos.X += vx * 0.42
					u.Pos.Y += vy * 0.42
				}
			}
		}

		// Keep soft avoidance within reasonable cruise envelope (allow brief sidestep burst when clearing a Flagship).
		maxSpd := u.Speed * 1.25
		if yieldedToFlagship {
			maxSpd = math.Max(maxSpd, u.Speed*1.55)
		}
		if curSpd := math.Hypot(u.Vel.X, u.Vel.Y); curSpd > maxSpd && maxSpd > 0 {
			u.Vel.X = (u.Vel.X / curSpd) * maxSpd
			u.Vel.Y = (u.Vel.Y / curSpd) * maxSpd
		}
	}
}

func moveShip(u *Unit, effSpeed float64, world *WorldState) {
	targetVx := math.Cos(u.Angle)*effSpeed + u.EnvAccel.X
	targetVy := math.Sin(u.Angle)*effSpeed + u.EnvAccel.Y
	u.Vel.X += (targetVx - u.Vel.X) * rcsVelocityBlend
	u.Vel.Y += (targetVy - u.Vel.Y) * rcsVelocityBlend
	clampUnitPos(u, world)
}

func clampUnitPos(u *Unit, world *WorldState) {
	edgePad := math.Max(28.0, UnitHitboxRadius(u)+4.0)
	u.Pos.X = clampFloat(u.Pos.X+u.Vel.X, edgePad, world.ArenaWidth-edgePad)
	u.Pos.Y = clampFloat(u.Pos.Y+u.Vel.Y, edgePad, world.ArenaHeight-edgePad)
}

// isPointClearOfSolidObstacles checks whether a circle (pt, clearanceR) stays free of solid blocking components.
func isPointClearOfSolidObstacles(pt Vec2, clearanceR float64, world *WorldState) bool {
	if world == nil || world.Env == nil || len(world.Env.Objects) == 0 {
		return true
	}
	for _, obj := range world.Env.Objects {
		if obj == nil || obj.ObjectType == "gas_giant" || obj.ObjectType == "nebula_field" {
			continue
		}
		broadR := obj.BoundingRadius + clearanceR + 8.0
		odx := pt.X - obj.Center.X
		ody := pt.Y - obj.Center.Y
		if odx*odx+ody*ody > broadR*broadR {
			continue
		}
		for _, c := range obj.Components {
			if c == nil || (!envphysics.IsSolidBlockingComponent(c.Kind) && c.Kind != "rift_core") {
				continue
			}
			minD := c.Radius + clearanceR
			dx := pt.X - c.Pos.X
			dy := pt.Y - c.Pos.Y
			if dx*dx+dy*dy < minD*minD {
				return false
			}
		}
	}
	return true
}

// steerAroundObstaclesToDest steers around solid rocks, multi-rock clusters, and environmental hazards
// toward dest, clamping lookahead to the destination distance and optionally ignoring target component ID.
func steerAroundObstaclesToDest(u *Unit, dest Vec2, ignoreCompID uint32, world *WorldState) float64 {
	dx := dest.X - u.Pos.X
	dy := dest.Y - u.Pos.Y
	dist := math.Hypot(dx, dy)
	desiredAngle := math.Atan2(dy, dx)
	return steerAroundObstaclesCore(u, desiredAngle, dist, ignoreCompID, world)
}

func steerAroundSolidObstacles(u *Unit, desiredAngle float64, world *WorldState) float64 {
	return steerAroundObstaclesCore(u, desiredAngle, 0, 0, world)
}

func steerAroundObstaclesCore(u *Unit, desiredAngle float64, destDist float64, ignoreCompID uint32, world *WorldState) float64 {
	if world == nil || world.Env == nil || len(world.Env.Objects) == 0 {
		if u.AvoidHoldTicks > 0 {
			u.AvoidHoldTicks--
			if u.AvoidHoldTicks == 0 {
				u.AvoidSide = 0
			}
		}
		return desiredAngle
	}

	shipR := UnitHitboxRadius(u)
	spd := math.Max(u.Speed, math.Hypot(u.Vel.X, u.Vel.Y))
	lookahead := clampFloat(115.0+shipR*1.6+spd*32.0, 120.0, 340.0)
	if destDist > 0 && destDist < lookahead {
		lookahead = math.Max(shipR+32.0, destDist)
	}

	hitT, hitCenter, blocked := rayObstacleClearance(u, desiredAngle, lookahead, shipR, ignoreCompID, world)
	if !blocked {
		if u.AvoidHoldTicks > 0 {
			u.AvoidHoldTicks--
			if u.AvoidHoldTicks == 0 {
				u.AvoidSide = 0
			}
		}
		return desiredAngle
	}

	dirX := math.Cos(desiredAngle)
	dirY := math.Sin(desiredAngle)
	prefSide := 1.0
	if u.AvoidHoldTicks > 0 && u.AvoidSide != 0 {
		prefSide = float64(u.AvoidSide)
	} else {
		relX := hitCenter.X - u.Pos.X
		relY := hitCenter.Y - u.Pos.Y
		cross := dirX*relY - dirY*relX
		if cross >= 0 {
			prefSide = -1.0
		} else {
			prefSide = 1.0
		}
		// If preferred side immediately points into an arena wall, flip to the open inward side
		testProbe := math.Min(lookahead*0.65, 130.0)
		wallMargin := math.Max(42.0, shipR+16.0)
		angPref := desiredAngle + prefSide*0.85
		px := u.Pos.X + math.Cos(angPref)*testProbe
		py := u.Pos.Y + math.Sin(angPref)*testProbe
		if px < wallMargin || px > world.ArenaWidth-wallMargin || py < wallMargin || py > world.ArenaHeight-wallMargin {
			angAlt := desiredAngle - prefSide*0.85
			ax := u.Pos.X + math.Cos(angAlt)*testProbe
			ay := u.Pos.Y + math.Sin(angAlt)*testProbe
			if ax >= wallMargin && ax <= world.ArenaWidth-wallMargin && ay >= wallMargin && ay <= world.ArenaHeight-wallMargin {
				prefSide = -prefSide
			}
		}
	}

	// Symmetric multi-ray clearance fan: picks the smallest deviation that clears the full cluster/hazard
	// while respecting arena borders and committing to one side to eliminate head-on oscillation.
	offsets := [7]float64{0.28, 0.56, 0.88, 1.22, 1.57, 1.95, 2.35}
	candLook := lookahead * 0.92
	wallProbe := math.Min(candLook*0.70, 145.0)
	wallMargin := math.Max(38.0, shipR+12.0)

	bestAngle := desiredAngle
	bestSide := prefSide
	bestScore := -1e9
	foundClear := false

	for _, off := range offsets {
		for pass := 0; pass < 2; pass++ {
			side := prefSide
			if pass == 1 {
				side = -prefSide
			}
			candAngle := normalizeAngle(desiredAngle + side*off)
			px := u.Pos.X + math.Cos(candAngle)*wallProbe
			py := u.Pos.Y + math.Sin(candAngle)*wallProbe
			inBounds := px >= wallMargin && px <= world.ArenaWidth-wallMargin &&
				py >= wallMargin && py <= world.ArenaHeight-wallMargin

			cHitT, _, cBlocked := rayObstacleClearance(u, candAngle, candLook, shipR, ignoreCompID, world)
			if !cBlocked && inBounds {
				u.AvoidSide = int8(side)
				u.AvoidHoldTicks = 28
				return candAngle
			}

			// Fallback score if every ray is partially obstructed (tight cluster / corner pocket)
			score := cHitT * 200.0
			if !cBlocked {
				score += 240.0
			}
			if inBounds {
				score += 120.0
			}
			if side == prefSide {
				score += 28.0
			}
			score -= off * 22.0
			if score > bestScore {
				bestScore = score
				bestAngle = candAngle
				bestSide = side
				foundClear = !cBlocked
			}
		}
	}

	_ = hitT
	_ = foundClear
	u.AvoidSide = int8(bestSide)
	u.AvoidHoldTicks = 24
	return bestAngle
}

// rayObstacleClearance tests a lookahead ray against solid obstacles AND lethal/damaging hazards
// (gas_core, gas_deep, comet_core, rift_core). When the ship is already grazing inside a component's
// soft clearance margin, outward/tangential rays away from that component remain unblocked.
func rayObstacleClearance(
	u *Unit,
	angle float64,
	lookahead float64,
	shipR float64,
	ignoreCompID uint32,
	world *WorldState,
) (bestT float64, hitCenter Vec2, blocked bool) {
	dirX := math.Cos(angle)
	dirY := math.Sin(angle)
	segA := envphysics.Vec2{X: u.Pos.X, Y: u.Pos.Y}
	segB := envphysics.Vec2{X: u.Pos.X + dirX*lookahead, Y: u.Pos.Y + dirY*lookahead}
	bestT = 2.0

	for _, obj := range world.Env.Objects {
		if obj == nil || obj.ObjectType == "nebula_field" {
			continue
		}
		broadPad := shipR + 28.0
		if obj.ObjectType == "gas_giant" || obj.ObjectType == "comet" || obj.ObjectType == "singularity_rift" {
			broadPad = shipR + 115.0
		}
		if _, ok := envphysics.SegmentCircleHitT(segA, segB, obj.Center, obj.BoundingRadius+broadPad); !ok {
			continue
		}

		for _, c := range obj.Components {
			if c == nil || (ignoreCompID != 0 && c.ID == ignoreCompID) {
				continue
			}

			var clearR float64
			switch {
			case c.Kind == "gas_core":
				clearR = c.Radius + shipR + 92.0
			case c.Kind == "comet_core":
				clearR = c.Radius + shipR + 95.0
			case c.Kind == "gas_deep":
				if isUnitImmuneGasDeep(u) {
					continue
				}
				clearR = c.Radius + shipR + 30.0
			case c.Kind == "rift_core":
				if isUnitImmuneRiftCore(u) {
					continue
				}
				clearR = c.Radius + shipR + 55.0
			case obj.ObjectType != "gas_giant" && envphysics.IsSolidBlockingComponent(c.Kind):
				clearR = c.Radius + shipR + 18.0
			default:
				continue
			}

			// Grazing-margin check: if ship is already inside clearR, allow outward/escape rays
			toCX := c.Pos.X - u.Pos.X
			toCY := c.Pos.Y - u.Pos.Y
			distSq := toCX*toCX + toCY*toCY
			if distSq < clearR*clearR {
				if distSq > 1e-4 {
					dist := math.Sqrt(distSq)
					dot := (dirX*toCX + dirY*toCY) / dist
					if dot <= -0.15 {
						continue // moving away from the obstacle/hazard center
					}
				}
			}

			if t, ok := envphysics.SegmentCircleHitT(segA, segB, c.Pos, clearR); ok && t < bestT {
				bestT = t
				hitCenter = Vec2{X: c.Pos.X, Y: c.Pos.Y}
				blocked = true
			}
		}
	}

	return bestT, hitCenter, blocked
}

func pickOpenFlankSide(u *Unit, toTarget float64, flankOffset float64, world *WorldState) float64 {
	if world == nil || world.Env == nil {
		return 1.0
	}

	isSideBlocked := func(side float64) bool {
		ang := toTarget + side*flankOffset
		px := u.Pos.X + math.Cos(ang)*90.0
		py := u.Pos.Y + math.Sin(ang)*90.0
		margin := math.Min(math.Min(px, world.ArenaWidth-px), math.Min(py, world.ArenaHeight-py))
		if margin < 65.0 {
			return true
		}
		return !world.HasLineOfSight(u.Pos, Vec2{X: px, Y: py})
	}

	if u.FlankHoldTicks > 0 && u.FlankSide != 0 {
		u.FlankHoldTicks--
		if !isSideBlocked(float64(u.FlankSide)) {
			return float64(u.FlankSide)
		}
	}

	probeDist := 165.0
	velSpd := math.Hypot(u.Vel.X, u.Vel.Y)
	velHeading := math.Atan2(u.Vel.Y, u.Vel.X)

	scoreSide := func(side float64) float64 {
		ang := toTarget + side*flankOffset
		px := u.Pos.X + math.Cos(ang)*probeDist
		py := u.Pos.Y + math.Sin(ang)*probeDist
		score := 0.0
		margin := math.Min(math.Min(px, world.ArenaWidth-px), math.Min(py, world.ArenaHeight-py))
		if margin < 95.0 {
			score -= (95.0 - margin) * 4.0
		}
		if world.HasLineOfSight(u.Pos, Vec2{X: u.Pos.X + math.Cos(ang)*90.0, Y: u.Pos.Y + math.Sin(ang)*90.0}) {
			score += 80.0
		}
		if world.HasLineOfSight(u.Pos, Vec2{X: px, Y: py}) {
			score += 200.0
		}
		if velSpd > 0.35 {
			score -= angleDiffAbs(velHeading, ang) * 55.0
		} else if u.FlankSide != 0 && side == float64(u.FlankSide) {
			score += 25.0
		}
		return score
	}

	chosen := 1.0
	if scoreSide(-1.0) > scoreSide(1.0) {
		chosen = -1.0
	}
	u.FlankSide = int8(chosen)
	u.FlankHoldTicks = flankHoldTicks
	return chosen
}

func angleDiffAbs(a, b float64) float64 {
	return math.Abs(normalizeAngle(b - a))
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
