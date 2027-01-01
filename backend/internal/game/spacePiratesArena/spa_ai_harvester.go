package spacePiratesArena

import (
	"math"

	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

const (
	harvestOrbitOffset = 34.0
)

// ============================================================================
// 2. HARVESTER AI (SCOOP DROPS -> MINE PASSING NODES -> RETURN TO BASE)
// ============================================================================

// harvesterFieldContext tracks live per-tick harvester node/cluster/drop reservations and
// unit positions so harvesters fan out across available resource nodes and avoid warzones.
type harvesterFieldContext struct {
	unitsBySeat       *[MaxSeats][]*Unit
	seats             *[MaxSeats]Seat
	currentTick       uint64
	nodeHarvBySeat    [MaxSeats]map[uint32]int
	clusterHarvBySeat [MaxSeats]map[uint32]int
	nodeAllHarv       map[uint32]int
	dropClaimedBySeat [MaxSeats]map[uint32]int
	nav               *harvesterNavCache
}

func buildHarvesterFieldContext(unitsBySeat *[MaxSeats][]*Unit, seats *[MaxSeats]Seat, currentTick uint64) harvesterFieldContext {
	return buildHarvesterFieldContextWithScratch(unitsBySeat, seats, currentTick, nil)
}

func buildHarvesterFieldContextWithScratch(unitsBySeat *[MaxSeats][]*Unit, seats *[MaxSeats]Seat, currentTick uint64, scratch *aiTickScratch) harvesterFieldContext {
	ctx := harvesterFieldContext{
		unitsBySeat: unitsBySeat,
		seats:       seats,
		currentTick: currentTick,
	}
	if scratch != nil {
		if scratch.harvNodeAll == nil {
			scratch.harvNodeAll = make(map[uint32]int, 16)
		}
		clear(scratch.harvNodeAll)
		ctx.nodeAllHarv = scratch.harvNodeAll
		if scratch.harvNav == nil {
			scratch.harvNav = &harvesterNavCache{}
		}
		scratch.harvNav.tickPrepared = false
		ctx.nav = scratch.harvNav
	} else {
		ctx.nodeAllHarv = make(map[uint32]int, 16)
	}
	for s := 0; s < MaxSeats; s++ {
		if scratch != nil {
			if scratch.harvNodeBySeat[s] == nil {
				scratch.harvNodeBySeat[s] = make(map[uint32]int, 8)
			} else {
				clear(scratch.harvNodeBySeat[s])
			}
			if scratch.harvClusterBySeat[s] == nil {
				scratch.harvClusterBySeat[s] = make(map[uint32]int, 8)
			} else {
				clear(scratch.harvClusterBySeat[s])
			}
			if scratch.harvDropClaimed[s] == nil {
				scratch.harvDropClaimed[s] = make(map[uint32]int, 4)
			} else {
				clear(scratch.harvDropClaimed[s])
			}
			ctx.nodeHarvBySeat[s] = scratch.harvNodeBySeat[s]
			ctx.clusterHarvBySeat[s] = scratch.harvClusterBySeat[s]
			ctx.dropClaimedBySeat[s] = scratch.harvDropClaimed[s]
		} else {
			ctx.nodeHarvBySeat[s] = make(map[uint32]int, 8)
			ctx.clusterHarvBySeat[s] = make(map[uint32]int, 8)
			ctx.dropClaimedBySeat[s] = make(map[uint32]int, 4)
		}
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
	if tuning.AIHarvester.ReevalIntervalTicks <= 0 {
		tuning = models.NormalizeSPATuningConfig(tuning)
	}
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
				var seatsPtr *[MaxSeats]Seat
				if ctx != nil {
					seatsPtr = ctx.seats
				}
				if !AreSeatsAllied(seatsPtr, u.SeatIndex, drop.OriginalSeatIndex) {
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
			u.NextNodeEvalTick = currentTick + uint64(tuning.AIHarvester.ReevalIntervalTicks) + stagger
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

	if tuning.AIHarvester.ReevalIntervalTicks <= 0 {
		tuning = models.NormalizeSPATuningConfig(tuning)
	}
	aiH := tuning.AIHarvester
	enemyThreatR := aiH.EnemyThreatRadius
	enemyThreatRSq := enemyThreatR * enemyThreatR
	const (
		enemyBaseR   = 540.0
		enemyBaseRSq = enemyBaseR * enemyBaseR
	)
	allyCoverR := aiH.AllyCoverRadius
	allyCoverRSq := allyCoverR * allyCoverR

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
		score := dShip + dHome*aiH.HomeDistWeight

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

			score += float64(sameSeatNode) * aiH.SameSeatNodePenalty
			score += float64(sameSeatCluster) * aiH.SameSeatClusterPenalty
			score += float64(enemyHarvNode) * aiH.EnemyHarvNodePenalty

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
						if AreSeatsAllied(ctx.seats, u.SeatIndex, s) {
							if !other.IsHarvester && dSq <= allyCoverRSq {
								allyCover += aiH.AllyCoverBonus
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
				if allyCover > aiH.AllyCoverCap {
					allyCover = aiH.AllyCoverCap
				}
				score += math.Max(0, threatPenalty-allyCover)
			}
		}

		// Hysteresis stickiness for current node to prevent mid-flight oscillation
		if u.TargetNodeID != 0 && node.ID == u.TargetNodeID {
			score += aiH.NodeStickinessBonus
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
