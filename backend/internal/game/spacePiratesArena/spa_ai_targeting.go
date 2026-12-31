package spacePiratesArena

import (
	"math"

	"space-pirates-arena-server/internal/models"
)

func selectHostileTarget(
	u *Unit,
	behavior string,
	bases [MaxSeats]*Unit,
	unitsBySeat *[MaxSeats][]*Unit,
	seats *[MaxSeats]Seat,
	world *WorldState,
) *Unit {
	return selectHostileTargetWithCtxAndTuning(u, behavior, "", bases, unitsBySeat, seats, world, models.DefaultSPATuningConfig(), nil)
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
	return selectHostileTargetWithCtxAndTuning(u, behavior, leaderTargetID, bases, unitsBySeat, seats, world, models.DefaultSPATuningConfig(), nil)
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
	return selectHostileTargetWithCtxAndTuning(u, behavior, leaderTargetID, bases, unitsBySeat, seats, world, models.DefaultSPATuningConfig(), combatCtx)
}

func selectHostileTargetWithCtxAndTuning(
	u *Unit,
	behavior string,
	leaderTargetID string,
	bases [MaxSeats]*Unit,
	unitsBySeat *[MaxSeats][]*Unit,
	seats *[MaxSeats]Seat,
	world *WorldState,
	tuning models.SPATuningConfig,
	combatCtx *combatFieldContext,
) *Unit {
	if tuning.AITargeting.RetaliationWindowSec <= 0 {
		tuning = models.NormalizeSPATuningConfig(tuning)
	}
	aiT := tuning.AITargeting
	// Forced base defense (Flagship destroyed in Base Defense): strictly defend own stationary base
	// and never chase distant enemy bases.
	if !u.ForceBaseDefense {
		// Enemy base siege: strictly hunt nearest living enemy stationary Command Base
		// (fallback to nearest enemy PrimaryAnchor when none exist).
		wantEnemyBaseSiege := false
		if u.Brain.Hydrated {
			if !u.Brain.MacroDegraded {
				wantEnemyBaseSiege = (u.Brain.MacroObjective == "attack_enemy_base" || u.Brain.MacroObjective == "base_siege") &&
					(u.Brain.TargetPriority == "enemy_base" || u.Brain.TargetPriority == "nearest_threat")
			} else {
				wantEnemyBaseSiege = u.Brain.TargetPriority == "enemy_base" ||
					((u.Brain.MacroObjective == "attack_enemy_base" || u.Brain.MacroObjective == "base_siege") && u.Brain.TargetPriority == "nearest_threat")
			}
		} else {
			wantEnemyBaseSiege = behavior == "base" && u.DoctrineTargetRef != "ally"
		}
		if wantEnemyBaseSiege {
			var nearestBase *Unit
			nearestBaseDistSq := math.MaxFloat64
			var nearestFallback *Unit
			nearestFallbackDistSq := math.MaxFloat64
			for seatIdx := int8(0); seatIdx < MaxSeats; seatIdx++ {
				if AreSeatsAllied(seats, u.SeatIndex, seatIdx) {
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
				if AreSeatsAllied(seats, u.SeatIndex, seatIdx) {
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

	baseDefRSq := aiT.BaseDefenseRadius * aiT.BaseDefenseRadius
	for seatIdx := int8(0); seatIdx < MaxSeats; seatIdx++ {
		if AreSeatsAllied(seats, u.SeatIndex, seatIdx) {
			continue
		}
		rivalSeat := &seats[seatIdx]
		rivalNearGoal := rivalSeat.ResourceMax > 0 && float64(rivalSeat.ResourceCurrent) >= float64(rivalSeat.ResourceMax)*aiT.RivalNearGoalPct
		seatUnits := unitsBySeat[seatIdx]

		for _, other := range seatUnits {
			dx := other.Pos.X - u.Pos.X
			dy := other.Pos.Y - u.Pos.Y
			d := math.Sqrt(dx*dx + dy*dy)
			score := d

			// Squad target cohesion: wingmen concentrate fire with their Squad Leader when nearby
			if leaderTargetID != "" && other.ID == leaderTargetID && d <= focusRange {
				score += aiT.LeaderFocusBonus
			}

			// Inter-squad target saturation: prevent multiple raiding/skirmish squads from
			// dogpiling a single unit when other enemy harvesters or flanks are open.
			if combatCtx != nil && isGroupLead && !other.IsBase && u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
				load := combatCtx.targetLoadBySeat[u.SeatIndex][other.ID]
				if u.CachedTargetID == other.ID && load > 0 {
					load--
				}
				if load > 0 {
					perGroupPen := aiT.SquadSaturationPenalty
					if other.IsHarvester {
						perGroupPen = aiT.HarvesterSaturationPenalty
					}
					score += float64(load) * perGroupPen
				}
			}

			// Close-to-flush stealth rule: prefer exposed targets at comparable distance,
			// but still pursue stealthed targets inward instead of ignoring them
			if other.IsStealthed && !canAcquireStealthed(u, other) {
				score += aiT.StealthUnacquiredPenalty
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
				score += aiT.RivalNearGoalBonus
			}

			// Urgent defense of own Command Base
			if hasMyBase && !other.IsBase {
				bdx := other.Pos.X - myBase.Pos.X
				bdy := other.Pos.Y - myBase.Pos.Y
				if bdx*bdx+bdy*bdy < baseDefRSq {
					score += aiT.BaseDefenseBonus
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
				// 1. Orthogonal MacroObjective strategic bias (Unified 8-macro catalog + legacy aliases)
				switch u.Brain.MacroObjective {
				case "attack_enemy_base", "base_siege":
					if other.IsBase {
						score -= 420.0
					} else if d > 380.0 {
						score += 120.0
					}
				case "attack_enemy_flagship", "flagship_spearhead":
					if isMobileFlagship(other) {
						score -= 460.0
					} else if other.IsCommandShip {
						score -= 320.0
					} else if other.IsBase {
						score -= 220.0
					}
				case "defend_ally_flagship":
					if other.IsBase {
						score += 720.0
					} else {
						defendAnchor := findSeatMobileFlagship(u.SeatIndex, unitsBySeat)
						if defendAnchor == nil {
							defendAnchor = findSeatStationaryBase(u.SeatIndex, unitsBySeat)
						}
						if defendAnchor == nil {
							defendAnchor = myBase
						}
						if defendAnchor != nil && !defendAnchor.IsDestroyed {
							if defendAnchor.LastAttackerID != "" && defendAnchor.LastAttackerID == other.ID {
								score -= 520.0
							}
							bdx := other.Pos.X - defendAnchor.Pos.X
							bdy := other.Pos.Y - defendAnchor.Pos.Y
							bDist := math.Sqrt(bdx*bdx + bdy*bdy)
							if bDist <= 580.0 {
								score -= 380.0 + (580.0-bDist)*0.6
							} else {
								score += 280.0
							}
						}
					}
				case "defend_ally_base", "home_defense":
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
				case "defend_ally_harvesters", "escort_convoy", "economic_harvest":
					if other.IsBase {
						score += 520.0
					} else if !other.IsHarvester {
						score -= 180.0
						if isHostileNearFriendlyHarvester(other, unitsBySeat[u.SeatIndex], 420.0) {
							score -= 280.0
						}
					}
				case "attack_enemy_harvesters", "cargo_raid":
					if other.CargoHeld > 0 {
						score -= 380.0 + float64(other.CargoHeld)*1.5
					} else if other.IsHarvester {
						score -= 280.0
					} else if other.IsBase {
						score += 360.0
					}
				case "combat_skirmish", "balanced_skirmish":
					if other.IsBase {
						score += 360.0
					} else if !other.IsHarvester {
						score -= 140.0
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

				// 2. Explicit TargetPriority refinement (never allowed to contradict an active Macro)
				effectiveTargetPriority := u.Brain.TargetPriority
				if !u.Brain.MacroDegraded && !u.Brain.TargetingMacroOverrideAllowed && !models.IsTargetPriorityCompatibleWithMacro(u.Brain.MacroObjective, effectiveTargetPriority) {
					effectiveTargetPriority = models.DefaultTargetPriorityForMacro(u.Brain.MacroObjective)
				}
				switch effectiveTargetPriority {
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
					if isMobileFlagship(other) {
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
					if other.IsBase && !isBrainEnemyBaseSiege(u) && !isBrainEnemyFlagshipHunt(u) {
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
				score += aiT.LosBlockedPenalty
			}

			if score < bestScore {
				bestScore = score
				best = other
			}
		}
	}

	return best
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

// findSeatMobileFlagship returns the living mobile Flagship for seatIdx (nil if destroyed or Base-only).
func findSeatMobileFlagship(seatIdx int8, unitsBySeat *[MaxSeats][]*Unit) *Unit {
	if seatIdx < 0 || int(seatIdx) >= MaxSeats {
		return nil
	}
	for _, u := range unitsBySeat[seatIdx] {
		if u != nil && !u.IsDestroyed && u.IsBase && u.UnitType == "flagship" {
			return u
		}
	}
	return nil
}

// findMapControlObjective picks a mid-map / high-value resource cluster for MacroObjective="gatekeep_resource_node"/"map_control".
func findMapControlObjective(u *Unit, homeSpawn Vec2, world *WorldState) (Vec2, float64, bool) {
	return findMapControlObjectiveWithTier(u, homeSpawn, world, nil, 0)
}

// findMapControlObjectiveWithTier filters resource nodes by MacroResourceTier (1..3, or 0 = any)
// using resources[node.ResourceKey].TierRank, falling back gracefully to any resource node if none match.
func findMapControlObjectiveWithTier(u *Unit, homeSpawn Vec2, world *WorldState, resources map[string]models.SPAResource, tierFilter int16) (Vec2, float64, bool) {
	if world == nil {
		return Vec2{}, 0, false
	}
	cx, cy := world.ArenaWidth*0.5, world.ArenaHeight*0.5
	pick := func(requireTier bool) (Vec2, float64, bool) {
		var bestPos Vec2
		bestOrbit := 150.0
		bestScore := math.MaxFloat64
		found := false

		world.ForEachInBoundsResourceNode(func(node AsteroidNode) {
			if requireTier && tierFilter > 0 {
				res, ok := resources[node.ResourceKey]
				if !ok || int16(res.TierRank) != tierFilter {
					return
				}
			}
			dCenter := math.Hypot(node.Pos.X-cx, node.Pos.Y-cy)
			dShip := math.Hypot(node.Pos.X-u.Pos.X, node.Pos.Y-u.Pos.Y)
			dHome := math.Hypot(node.Pos.X-homeSpawn.X, node.Pos.Y-homeSpawn.Y)
			// Prefer central/mid-map contested nodes over corner nodes right next to home base
			score := dCenter*1.15 + dShip*0.35 - math.Min(380.0, dHome*0.30)
			// Slight deterministic spread by SquadID so separate gatekeep squads cover different nodes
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

	if tierFilter > 0 && len(resources) > 0 {
		if pos, orbit, ok := pick(true); ok {
			return pos, orbit, true
		}
	}
	return pick(false)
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
