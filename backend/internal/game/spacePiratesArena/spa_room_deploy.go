package spacePiratesArena

import (
	"fmt"
	"math"
	"math/rand"

	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/game/envphysics"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

// --- DEPLOYMENT (INTEGER RESOURCE COST + 40-SHIP CAP) ---

func (r *ArenaRoom) canDeployLocked(seatIdx int8) bool {
	if r.phase != SpacePiratesArena.MatchPhaseActive || seatIdx < 0 || seatIdx >= MaxSeats {
		return false
	}
	s := &r.seats[seatIdx]
	rules := r.effectiveRulesLocked(r.activeGameModeLocked())
	if rules.DisableMidMatchDeploy {
		return false
	}
	if rules.MaxTotalUnitsDeployedPerSeat > 0 && s.TotalUnitsDeployed >= rules.MaxTotalUnitsDeployedPerSeat {
		return false
	}
	if rules.MaxTotalSquadsDeployedPerSeat > 0 && s.TotalSquadsDeployed >= rules.MaxTotalSquadsDeployedPerSeat {
		return false
	}
	if s.HasFlagship && !s.FlagshipAlive && rules.FlagshipLossLocksDeploy {
		return false
	}
	hasOrigin := false
	switch rules.DeployOrigin {
	case "flagship_only":
		hasOrigin = s.FlagshipAlive
	case "base_only":
		hasOrigin = s.BaseAlive
	default:
		hasOrigin = s.FlagshipAlive || s.BaseAlive
	}
	return s.Occupied && !s.Eliminated && hasOrigin && s.DeployCooldown <= 0
}

func (r *ArenaRoom) effectiveSquadCostMultiplierLocked() float64 {
	mult := r.config.Ruleset.SquadCostMultiplier
	if mult <= 0 {
		mult = 1.0
	}
	rules := r.effectiveRulesLocked(r.activeGameModeLocked())
	if rules.UnitCostMult > 0 {
		mult *= rules.UnitCostMult
	}
	return mult
}

func (r *ArenaRoom) effectiveDeployCooldownTicksLocked() int {
	base := r.config.Ruleset.DeployCooldownTicks
	if base <= 0 {
		return 0
	}
	rules := r.effectiveRulesLocked(r.activeGameModeLocked())
	if rules.DeployCooldownMult >= 0 && rules.DeployCooldownMult != 1.0 {
		return int(math.Round(float64(base) * rules.DeployCooldownMult))
	}
	return base
}

func (r *ArenaRoom) computeSeatMinDeployCostLocked(loadout models.SPAPlayerLoadout) int32 {
	if r.effectiveRulesLocked(r.activeGameModeLocked()).FreeDeployEnabled {
		return 0
	}
	mult := r.effectiveSquadCostMultiplierLocked()
	var minCost int32 = math.MaxInt32
	for _, sq := range loadout.Squads {
		if c, ok := db.ComputeSPASquadCost(sq, r.config.Units, mult); ok && c > 0 && c < minCost {
			minCost = c
		}
	}
	if minCost == math.MaxInt32 {
		return db.ComputeLoadoutMinDeployCost(loadout, r.config)
	}
	return minCost
}

func (r *ArenaRoom) deployAnchorLocked(seatIdx int8) *Unit {
	if seatIdx < 0 || int(seatIdx) >= MaxSeats {
		return nil
	}
	s := &r.seats[seatIdx]
	rules := r.effectiveRulesLocked(r.activeGameModeLocked())
	switch rules.DeployOrigin {
	case "base_only":
		if s.BaseUnitID != "" {
			if u := r.units[s.BaseUnitID]; u != nil && !u.IsDestroyed {
				return u
			}
		}
		return r.PrimaryAnchorLocked(seatIdx)
	case "flagship_only":
		if s.FlagshipUnitID != "" {
			if u := r.units[s.FlagshipUnitID]; u != nil && !u.IsDestroyed {
				return u
			}
		}
		return r.PrimaryAnchorLocked(seatIdx)
	default:
		return r.PrimaryAnchorLocked(seatIdx)
	}
}

func (r *ArenaRoom) countSeatUnits(seatIdx int8) (ships int, harvesters int) {
	for _, u := range r.units {
		if u == nil || u.IsDestroyed || u.IsBase || u.SeatIndex != seatIdx {
			continue
		}
		// Persistent Admiral Command Ship auxiliaries do not consume the standard 15-ship deployment cap
		if u.OwnerAdmiralPilotID > 0 {
			continue
		}
		ships++
		if u.IsHarvester {
			harvesters++
		}
	}
	return
}

func (r *ArenaRoom) deployIndividualUnitLocked(seatIdx int8, unitClass string) bool {
	if !r.canDeployLocked(seatIdx) {
		return false
	}
	s := &r.seats[seatIdx]
	if !r.isUnitClassAllowedForSeatLocked(seatIdx, unitClass) {
		return false
	}
	cfg, ok := r.config.Units[unitClass]
	if !ok || !cfg.IsEnabled || cfg.IsBase || cfg.ResourceCost > s.ResourceCurrent {
		return false
	}
	ships, _ := r.countSeatUnits(seatIdx)
	if ships+1 > r.effectiveMaxUnitsLocked() {
		return false
	}

	s.ResourceCurrent -= cfg.ResourceCost
	s.DeployCooldown = r.config.Ruleset.DeployCooldownTicks
	u := r.spawnUnitLocked(seatIdx, unitClass, r.launchPointForClassLocked(seatIdx, 0, 1, unitClass), 0, 0, false, "", "", 0)
	if u != nil {
		r.applyFlagshipLaunchEgressLocked(seatIdx, u)
		if len(r.config.PilotCatalog.DoctrinesByID) > 0 || len(r.config.PilotCatalog.EnsignDefaultsByLayer) > 0 {
			HydrateSoloEnsignBrain(u, &r.config.PilotCatalog, 0)
		}
	}
	return true
}

func (r *ArenaRoom) deploySquadLocked(seatIdx int8, squadID int) bool {
	if !r.canDeployLocked(seatIdx) {
		return false
	}
	s := &r.seats[seatIdx]
	var sq *models.SPASquadComp
	for i := range s.Loadout.Squads {
		if s.Loadout.Squads[i].ID == squadID {
			sq = &s.Loadout.Squads[i]
			break
		}
	}
	if sq == nil || len(sq.Units) == 0 {
		return false
	}
	rules := r.effectiveRulesLocked(r.activeGameModeLocked())
	if rules.MaxTotalUnitsDeployedPerSeat > 0 && s.TotalUnitsDeployed+len(sq.Units) > rules.MaxTotalUnitsDeployedPerSeat {
		return false
	}
	if rules.MaxTotalSquadsDeployedPerSeat > 0 && s.TotalSquadsDeployed+1 > rules.MaxTotalSquadsDeployedPerSeat {
		return false
	}
	for _, cls := range sq.Units {
		if !r.isUnitClassAllowedForSeatLocked(seatIdx, cls) {
			return false
		}
	}
	var cost int32
	if !rules.FreeDeployEnabled {
		var ok bool
		cost, ok = db.ComputeSPASquadCost(*sq, r.config.Units, r.effectiveSquadCostMultiplierLocked())
		if !ok || cost > s.ResourceCurrent {
			return false
		}
	}
	ships, _ := r.countSeatUnits(seatIdx)
	if ships+len(sq.Units) > r.effectiveMaxUnitsLocked() {
		return false
	}

	if cost > 0 {
		s.ResourceCurrent -= cost
	}
	s.DeployCooldown = r.effectiveDeployCooldownTicksLocked()
	s.TotalUnitsDeployed += len(sq.Units)
	s.TotalSquadsDeployed++
	runtimeSquadID := r.nextRuntimeGroupID()
	battalionID := int32(1)
	if sq.ID > 4 {
		battalionID = 2
	}
	leaderIdx := sq.LeaderSlot
	if leaderIdx < 0 || leaderIdx >= len(sq.Units) {
		leaderIdx = 0
	}
	slot := 1
	targetRef := ""
	if sq.DoctrineTargetRef != nil {
		targetRef = *sq.DoctrineTargetRef
	}
	spawnedMembers := make([]*Unit, 0, len(sq.Units))
	var templateEntries []PendingModeRespawn
	if rules.FreeUnitRespawnSec > 0 && rules.FreeRespawnGranularity == "whole_squad" {
		templateEntries = make([]PendingModeRespawn, 0, len(sq.Units))
	}
	hasPilots := false
	for i, cls := range sq.Units {
		isLeader := i == leaderIdx
		offset := 0
		if !isLeader {
			offset = slot
			slot++
		}
		pt := r.launchPointForUnitLocked(seatIdx, i, len(sq.Units), cls, isLeader)
		spawned := r.spawnUnitLocked(seatIdx, cls, pt, runtimeSquadID, battalionID, isLeader, sq.Formation, sq.Doctrine, offset)
		if spawned != nil {
			r.applyFlagshipLaunchEgressLocked(seatIdx, spawned)
			spawned.DockID = sq.ID
			spawned.DoctrineTargetRef = targetRef
			pilotID := 0
			if i < len(sq.PilotIDs) && sq.PilotIDs[i] > 0 {
				pilotID = sq.PilotIDs[i]
				spawned.Brain.PilotID = pilotID
				spawned.CosmeticResolved = false
				hasPilots = true
			}
			resolveUnitCosmeticsCached(spawned, &r.seats)
			spawnedMembers = append(spawnedMembers, spawned)
			if rules.FreeUnitRespawnSec > 0 && rules.FreeRespawnGranularity == "whole_squad" {
				templateEntries = append(templateEntries, PendingModeRespawn{
					UnitClass:         cls,
					PilotID:           pilotID,
					SquadID:           runtimeSquadID,
					BattalionID:       battalionID,
					DockID:            sq.ID,
					IsLeader:          isLeader,
					Formation:         sq.Formation,
					Doctrine:          sq.Doctrine,
					DoctrineTargetRef: targetRef,
					SlotOffset:        offset,
					WasManualControl:  false,
					SpawnPos:          pt,
				})
			}
		}
	}
	if len(templateEntries) > 0 {
		if s.SquadTemplates == nil {
			s.SquadTemplates = make(map[int32][]PendingModeRespawn, 8)
		}
		s.SquadTemplates[runtimeSquadID] = templateEntries
	}
	// Always hydrate via seat-wide echelon context when DB PilotCatalog is loaded so
	// Admiral fleet_perks, Captain battalion perks, and fleet FullChainOfCommand stay in sync.
	if len(spawnedMembers) > 0 && (hasPilots || len(r.config.PilotCatalog.EnsignDefaultsByLayer) > 0 || len(r.config.PilotCatalog.DoctrinesByID) > 0) {
		r.rehydrateSeatEchelonsLocked(seatIdx)
	}
	return true
}

func (r *ArenaRoom) rehydrateSeatEchelonsLocked(seatIdx int8) {
	seatUnits := make([]*Unit, 0, 16)
	for _, u := range r.units {
		if u != nil && !u.IsDestroyed && !u.IsBase && u.SeatIndex == seatIdx {
			seatUnits = append(seatUnits, u)
		}
	}
	if len(seatUnits) > 0 {
		HydrateFactionEchelons(seatUnits, &r.config.PilotCatalog)
	}
}

func (r *ArenaRoom) deployBattalionLocked(seatIdx int8, battalionID int) bool {
	if !r.canDeployLocked(seatIdx) {
		return false
	}
	s := &r.seats[seatIdx]
	var bt *models.SPABattalionComp
	for i := range s.Loadout.Battalions {
		if s.Loadout.Battalions[i].ID == battalionID {
			bt = &s.Loadout.Battalions[i]
			break
		}
	}
	if bt == nil {
		return false
	}
	if bt.CommandUnit != "" && !r.isUnitClassAllowedForSeatLocked(seatIdx, bt.CommandUnit) {
		return false
	}
	for _, cls := range bt.Units {
		if !r.isUnitClassAllowedForSeatLocked(seatIdx, cls) {
			return false
		}
	}
	cost, ok := db.ComputeSPABattalionCost(*bt, r.config.Units, r.config.Ruleset.BattalionCostMultiplier)
	if !ok || cost > s.ResourceCurrent {
		return false
	}
	shipCount := len(bt.Units)
	if bt.CommandUnit != "" {
		shipCount++
	}
	ships, _ := r.countSeatUnits(seatIdx)
	if ships+shipCount > r.effectiveMaxUnitsLocked() {
		return false
	}

	doctrine := "skirmish_seek"
	switch bt.Stance {
	case "siege":
		doctrine = "assault_base"
	case "defensive":
		doctrine = "escort_harvesters"
	}

	s.ResourceCurrent -= cost
	s.DeployCooldown = r.config.Ruleset.DeployCooldownTicks
	runtimeBattID := r.nextRuntimeGroupID()
	idx := 0
	if bt.CommandUnit != "" {
		u := r.spawnUnitLocked(seatIdx, bt.CommandUnit, r.launchPointForClassLocked(seatIdx, idx, shipCount, bt.CommandUnit), 0, runtimeBattID, false, "", doctrine, 0)
		r.applyFlagshipLaunchEgressLocked(seatIdx, u)
		idx++
	}
	for _, cls := range bt.Units {
		u := r.spawnUnitLocked(seatIdx, cls, r.launchPointForClassLocked(seatIdx, idx, shipCount, cls), 0, runtimeBattID, false, "", doctrine, 0)
		r.applyFlagshipLaunchEgressLocked(seatIdx, u)
		idx++
	}
	return true
}

func (r *ArenaRoom) nextRuntimeGroupID() int32 {
	r.nextUnitSeq++
	return int32(r.nextUnitSeq%2000000000) + 1
}

// launchPointLocked fans a deployment out of the seat's live Base/Flagship with safe obstacle & bounds clearance.
func (r *ArenaRoom) launchPointLocked(seatIdx int8, i, n int) Vec2 {
	return r.launchPointForClassLocked(seatIdx, i, n, "")
}

func (r *ArenaRoom) launchPointForClassLocked(seatIdx int8, i, n int, unitClass string) Vec2 {
	return r.launchPointForUnitLocked(seatIdx, i, n, unitClass, false)
}

// applyFlagshipLaunchEgressLocked orients a ship deployed from a mobile Flagship outward along
// its aft/flank bay exit vector with initial egress velocity so it peels clear of the hull on tick 1.
func (r *ArenaRoom) applyFlagshipLaunchEgressLocked(seatIdx int8, u *Unit) {
	if u == nil || u.IsBase || u.Speed <= 0 || u.ExtendedStats.IsStationaryAfterDeployment {
		return
	}
	anchor := r.PrimaryAnchorLocked(seatIdx)
	if !isMobileFlagship(anchor) {
		return
	}
	dx := u.Pos.X - anchor.Pos.X
	dy := u.Pos.Y - anchor.Pos.Y
	var exitAngle float64
	if dx*dx+dy*dy > 1e-4 {
		exitAngle = math.Atan2(dy, dx)
	} else {
		exitAngle = normalizeAngle(anchor.Angle + math.Pi)
	}
	u.Angle = exitAngle
	launchSpd := u.Speed * 0.65
	u.Vel = Vec2{
		X: math.Cos(exitAngle) * launchSpd,
		Y: math.Sin(exitAngle) * launchSpd,
	}
}

func (r *ArenaRoom) launchPointForUnitLocked(seatIdx int8, i, n int, unitClass string, isLeader bool) Vec2 {
	tuning := models.NormalizeSPATuningConfig(r.config.Ruleset.Tuning)
	spawns := r.world.ResolveSeatAnchors(tuning.CornerBaseMargin)
	base := Vec2{X: r.world.ArenaWidth * 0.5, Y: r.world.ArenaHeight * 0.5}
	if seatIdx >= 0 && int(seatIdx) < MaxSeats {
		base = spawns[seatIdx]
		if r.seats[seatIdx].HasSpawnPos {
			base = r.seats[seatIdx].SpawnPos
		}
	}
	cx, cy := r.world.ArenaWidth*0.5, r.world.ArenaHeight*0.5
	heading := math.Atan2(cy-base.Y, cx-base.X)
	baseR := UnitHitboxRadius(&Unit{UnitType: "corner_base", IsBase: true, WeightClass: 10})
	mobileFlagLaunch := false
	travelHeading := heading
	if anchor := r.deployAnchorLocked(seatIdx); anchor != nil {
		base = anchor.Pos
		baseR = UnitHitboxRadius(anchor)
		if isMobileFlagship(anchor) {
			mobileFlagLaunch = true
			if math.Hypot(anchor.Vel.X, anchor.Vel.Y) > 0.15 {
				travelHeading = math.Atan2(anchor.Vel.Y, anchor.Vel.X)
			} else {
				travelHeading = anchor.Angle
			}
			// Launch from aft/flank bays opposite the Flagship's travel direction so deployments
			// never materialize across the bow and stifle movement.
			heading = normalizeAngle(travelHeading + math.Pi)
		} else {
			heading = math.Atan2(cy-base.Y, cx-base.X)
		}
	}
	shipR := 26.0
	if unitClass != "" {
		if cfg, ok := r.config.Units[unitClass]; ok {
			shipR = UnitHitboxRadius(&Unit{
				UnitType:      unitClass,
				WeightClass:   cfg.WeightClass,
				UnitSizePx:    cfg.UnitSizePx,
				IsBase:        cfg.IsBase,
				IsSquadLeader: isLeader,
			})
		}
	}

	edgePad := math.Max(40.0, shipR+8.0)
	baseClearance := math.Max(95.0, baseR+shipR+14.0)
	radialStep := shipR*2.0 + 10.0
	if mobileFlagLaunch {
		baseClearance = math.Max(118.0, baseR+shipR+42.0)
		radialStep = shipR*2.0 + 14.0
	}
	// Angular spacing wide enough that adjacent outer faction rings do not overlap along the launch arc.
	angStep := math.Max(0.34, (shipR*2.0+8.0)/math.Max(baseClearance, 1.0))
	if angStep > 0.72 {
		angStep = 0.72
	}

	spread := 0.0
	if n > 1 {
		spread = (float64(i) - float64(n-1)/2.0) * angStep
		if mobileFlagLaunch {
			// Keep primary formation spread within the aft/flank semicircle (±85° of aft).
			spread = clampFloat(spread, -1.48, 1.48)
		}
	}
	baseRingOffset := float64(i%2) * (shipR + 8.0)

	isSpotClear := func(px, py float64) bool {
		if px < edgePad || px > r.world.ArenaWidth-edgePad || py < edgePad || py > r.world.ArenaHeight-edgePad {
			return false
		}
		for _, other := range r.units {
			if other == nil || other.IsDestroyed {
				continue
			}
			minD := shipR + UnitHitboxRadius(other) + 2.0
			dx := px - other.Pos.X
			dy := py - other.Pos.Y
			if dx*dx+dy*dy < minD*minD {
				return false
			}
		}
		if r.world != nil && r.world.Env != nil {
			for _, obj := range r.world.Env.Objects {
				if obj == nil || obj.ObjectType == "gas_giant" || obj.ObjectType == "nebula_field" {
					continue
				}
				for _, c := range obj.Components {
					if c == nil || c.Radius <= 0 || (!envphysics.IsSolidBlockingComponent(c.Kind) && c.Kind != "rift_core") {
						continue
					}
					minD := c.Radius + shipR + 6.0
					dx := px - c.Pos.X
					dy := py - c.Pos.Y
					if dx*dx+dy*dy < minD*minD {
						return false
					}
				}
			}
		}
		return true
	}

	// Probe helper: when forbidForwardCone is true (primary pass for mobile Flagships), reject
	// candidate angles inside the Flagship's ±79° forward bow/travel cone so ships always prefer
	// aft & port/starboard flank bays before ever falling back to forward space.
	probeConcentric := func(forbidForwardCone bool) (Vec2, bool) {
		const bowExclusionRad = 1.38 // ~79 degrees on each side of travelHeading
		for ring := 0; ring < 5; ring++ {
			dist := baseClearance + baseRingOffset + float64(ring)*radialStep
			ringAngStep := math.Max(0.24, (shipR*2.0+6.0)/math.Max(dist, 1.0))
			for step := 0; step <= 10; step++ {
				if step == 0 {
					ang := normalizeAngle(heading + spread)
					if !forbidForwardCone || angleDiffAbs(ang, travelHeading) >= bowExclusionRad {
						px := base.X + math.Cos(ang)*dist
						py := base.Y + math.Sin(ang)*dist
						if isSpotClear(px, py) {
							return Vec2{X: px, Y: py}, true
						}
					}
					continue
				}
				for _, sign := range [2]float64{1.0, -1.0} {
					ang := normalizeAngle(heading + spread + sign*float64(step)*ringAngStep)
					if forbidForwardCone && angleDiffAbs(ang, travelHeading) < bowExclusionRad {
						continue
					}
					px := base.X + math.Cos(ang)*dist
					py := base.Y + math.Sin(ang)*dist
					if isSpotClear(px, py) {
						return Vec2{X: px, Y: py}, true
					}
				}
			}
		}
		return Vec2{}, false
	}

	if mobileFlagLaunch {
		if pt, ok := probeConcentric(true); ok {
			return pt
		}
	}
	if pt, ok := probeConcentric(false); ok {
		return pt
	}

	// Fallback if launch bay is densely saturated: clamp primary slot and nudge clear of solid rocks.
	px := clampFloat(base.X+math.Cos(heading+spread)*baseClearance, edgePad, r.world.ArenaWidth-edgePad)
	py := clampFloat(base.Y+math.Sin(heading+spread)*baseClearance, edgePad, r.world.ArenaHeight-edgePad)
	if r.world != nil && r.world.Env != nil {
		for _, obj := range r.world.Env.Objects {
			if obj == nil || obj.ObjectType == "gas_giant" || obj.ObjectType == "nebula_field" {
				continue
			}
			for _, c := range obj.Components {
				if c == nil || c.Radius <= 0 || (!envphysics.IsSolidBlockingComponent(c.Kind) && c.Kind != "rift_core") {
					continue
				}
				minDist := c.Radius + shipR + 6.0
				dx := px - c.Pos.X
				dy := py - c.Pos.Y
				d := math.Hypot(dx, dy)
				if d < minDist {
					if d < 0.01 {
						dx, dy, d = math.Cos(heading), math.Sin(heading), 1.0
					}
					px = clampFloat(c.Pos.X+(dx/d)*minDist, edgePad, r.world.ArenaWidth-edgePad)
					py = clampFloat(c.Pos.Y+(dy/d)*minDist, edgePad, r.world.ArenaHeight-edgePad)
				}
			}
		}
	}
	return Vec2{X: px, Y: py}
}

func (r *ArenaRoom) spawnUnitLocked(
	seatIdx int8,
	unitClass string,
	pos Vec2,
	squadID, battalionID int32,
	isLeader bool,
	formation, doctrine string,
	slotOffset int,
) *Unit {
	cfg, ok := r.config.Units[unitClass]
	if !ok {
		return nil
	}
	r.nextUnitSeq++
	r.ensureUnitTypeIndexedLocked(unitClass)
	cx, cy := r.world.ArenaWidth*0.5, r.world.ArenaHeight*0.5
	initAmmo := resolveInitialAmmo(cfg)
	u := &Unit{
		SeqID:               uint32(r.nextUnitSeq),
		ID:                  fmt.Sprintf("a%d", r.nextUnitSeq),
		UnitType:            unitClass,
		OwnerID:             formatSeatLabel(seatIdx),
		SeatIndex:           seatIdx,
		WeightClass:         cfg.WeightClass,
		UnitSizePx:          cfg.UnitSizePx,
		IsBase:              cfg.IsBase,
		UnifiedVitals:       cfg.UnifiedVitals,
		IsHarvester:         cfg.IsHarvester,
		IsCommandShip:       cfg.IsCommandShip,
		Pos:                 pos,
		Angle:               math.Atan2(cy-pos.Y, cx-pos.X),
		ShieldBase:          cfg.ShieldBase,
		HullBase:            cfg.HullBase,
		ShieldRegenRate:     cfg.ShieldRegenRate,
		ShieldRegenDelaySec: cfg.ShieldRegenDelaySec,
		HealRatePerSec:      cfg.HealRatePerSec,
		MaxHealSupply:       cfg.MaxHealSupply,
		ExtendedStats:       models.CloneSPAUnitExtendedStats(cfg.ExtendedStats),
		Speed:               cfg.Speed,
		TurnRate:            cfg.TurnRate,
		IsSquadLeader:       isLeader,
		SquadID:             squadID,
		BattalionID:         battalionID,
		Formation:           formation,
		Doctrine:            doctrine,
		DefaultBaseLoopSlug: cfg.DefaultBaseLoopSlug,
		SlotOffset:          slotOffset,
		AIState:             "LAUNCH",
		MaxCooldown:         max(0, cfg.MaxCooldown),
		Cooldown:            rand.Intn(max(0, cfg.MaxCooldown) + 1),
		CompiledPayload:     cfg.CompiledPayload,
		DamagePerShot:       cfg.DamagePerShot,
		ProjectileSpeed:     cfg.ProjectileSpeed,
		ProjectileRange:     cfg.ProjectileRange,
		OptimalRange:        cfg.OptimalRange,
		ProjType:            models.NormalizeSPAProjType(cfg.ProjType, cfg.CanFire),
		CanFire:             cfg.CanFire,
		AblativeRemaining:   math.Max(0, cfg.ExtendedStats.AblativePlatingDurability),
		MaxAmmo:             initAmmo,
		AmmoRemaining:       initAmmo,
		BurnAttackerSeat:    -1,
		LastAttackerSeat:    -1,
		CryoRadius:          cfg.CryoRadius,
		CryoDuration:        int(math.Round(cfg.CryoDurationSeconds * TickRateHz)),
		CryoSlow:            cfg.CryoSlowFactor,
		RallyAuraRadius:     cfg.RallyAuraRadius,
		EnvDragScale:        1.0,
		CargoCapacity:       cfg.CargoCapacity,
		HarvestRatePerSec:   cfg.HarvestRatePerSec,
	}
	if seatIdx%2 == 0 {
		u.FlankSide = 1
	} else {
		u.FlankSide = -1
	}
	if cfg.MaxHealSupply < 0 {
		// -1 = unlimited healing supply
		u.RepairSupplyMax = -1
		u.RepairSupply = -1
	} else if cfg.MaxHealSupply > 0 {
		u.RepairSupplyMax = cfg.MaxHealSupply
		u.RepairSupply = cfg.MaxHealSupply
	}
	if cfg.UnifiedVitals || cfg.IsBase {
		u.UnifiedVitals = true
		u.UnifiedShield = cfg.ShieldBase
		u.UnifiedHull = cfg.HullBase
	} else {
		u.Shields = NewUniformVitals(cfg.ShieldBase)
		u.Hull = NewUniformVitals(cfg.HullBase)
	}
	// Derive data-driven environmental hazard immunities from spa_resources for specialty harvesters
	if cfg.IsHarvester {
		for _, res := range r.config.Resources {
			if res.HarvesterUnitClass != unitClass {
				continue
			}
			for _, objType := range res.AllowedObjectTypes {
				switch objType {
				case "gas_giant":
					u.ImmuneGasDeep = true
				case "singularity_rift":
					u.ImmuneRiftCore = true
				}
			}
		}
	}
	// Apply per-mode combat & movement multipliers BEFORE CaptureChassisBase so Pilot skills scale cleanly on top
	modeRules := r.effectiveRulesLocked(r.activeGameModeLocked())
	if modeRules.DamageMult > 0 && modeRules.DamageMult != 1.0 && u.DamagePerShot > 0 {
		u.DamagePerShot *= modeRules.DamageMult
	}
	if modeRules.SpeedMult > 0 && modeRules.SpeedMult != 1.0 && u.Speed > 0 {
		u.Speed *= modeRules.SpeedMult
	}
	CaptureChassisBase(u)
	resolveUnitCosmeticsCached(u, &r.seats)
	r.units[u.ID] = u
	if r.phase == SpacePiratesArena.MatchPhaseActive && !u.IsBase && u.WeightClass >= 5 && !r.first5WDeployed {
		r.first5WDeployed = true
		for i := 0; i < MaxSeats; i++ {
			if r.seats[i].Occupied {
				r.seats[i].TelemetryTicks.First5WDeployedTick = r.tick
			}
		}
		r.emitSemanticTelemetryLocked(models.TriggerFirst5WDeployed, seatIdx, r.seats[seatIdx].Kind == SpacePiratesArena.SeatKindHuman)
	}
	return u
}
