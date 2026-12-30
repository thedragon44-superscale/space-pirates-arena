package spacePiratesArena

import (
	"fmt"
	"math"

	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

// deferFleetToBaseDefenseLocked switches all surviving mobile faction combat units to base defense
// when their Flagship is destroyed in Base Defense mode (leaving harvesters and repair units on duty).
func (r *ArenaRoom) deferFleetToBaseDefenseLocked(seatIdx int8) {
	for _, u := range r.units {
		if u == nil || u.IsDestroyed || u.IsBase || u.SeatIndex != seatIdx {
			continue
		}
		if u.IsHarvester || isRepairUnit(u) {
			continue
		}
		u.ForceBaseDefense = true
		u.Doctrine = "base"
		u.DoctrineTargetRef = "ally"
		u.CachedTargetID = ""
		u.NextTargetEvalTick = 0
	}
}

// cleanupDestroyedLocked removes dead units, drops stealable cargo pods, credits kills/losses, and flags dead bases.
func (r *ArenaRoom) cleanupDestroyedLocked() {
	mode := r.activeGameModeLocked()
	modeRules := r.effectiveRulesLocked(mode)
	modeWin := r.effectiveWinConditionsLocked(mode)
	cargoDropPct := r.config.Ruleset.CargoDropPct
	if modeRules.CargoDropPctOverride >= 0 {
		cargoDropPct = modeRules.CargoDropPctOverride
	}
	ttl := int(math.Round(r.config.Ruleset.CargoDropTTLSec * TickRateHz))
	var boxColor string
	leaderLost := false
	var affectedPilotSquads map[squadKey]*Unit
	for id, u := range r.units {
		if !u.IsDestroyed {
			continue
		}
		if u.IsSquadLeader && u.SquadID > 0 {
			leaderLost = true
		}
		if u.Brain.Hydrated && u.SquadID > 0 && !u.IsBase {
			if affectedPilotSquads == nil {
				affectedPilotSquads = make(map[squadKey]*Unit, 4)
			}
			affectedPilotSquads[squadKey{seat: u.SeatIndex, squadID: u.SquadID}] = u
		}
		if u.IsHarvester && u.CargoHeld > 0 && cargoDropPct > 0 {
			dropAmt := int32(math.Round(float64(u.CargoHeld) * cargoDropPct))
			if dropAmt > 0 {
				if boxColor == "" {
					boxColor = modeRules.CargoBoxColorHex
				}
				drop := r.world.SpawnCargoDrop(u.Pos, dropAmt, "", SpacePiratesArena.ResourceTypeNone, u.SeatIndex, ttl)
				if drop != nil {
					drop.ColorHex = boxColor
					if u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
						r.seats[u.SeatIndex].TelemetryTicks.CargoDroppedTick = r.tick
					}
					if u.LastAttackerSeat >= 0 && int(u.LastAttackerSeat) < MaxSeats {
						r.seats[u.LastAttackerSeat].TelemetryTicks.CargoDroppedTick = r.tick
					}
					r.pushEventLocked(SpacePiratesArena.ArenaEventKindCargoDropped, u.SeatIndex, u.LastAttackerSeat, u.Pos, dropAmt, SpacePiratesArena.ResourceTypeNone, fmt.Sprintf("CARGO DROPPED $%d", dropAmt))
				}
			}
		}
		if u.IsHarvester {
			isHuman := false
			if u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
				r.seats[u.SeatIndex].TelemetryTicks.HarvesterWipedTick = r.tick
				isHuman = r.seats[u.SeatIndex].Kind == SpacePiratesArena.SeatKindHuman
			}
			r.emitSemanticTelemetryLocked(models.TriggerHarvesterWiped, u.SeatIndex, isHuman)
		}
		if u.SeatIndex >= 0 && u.SeatIndex < MaxSeats && !u.IsBase {
			r.seats[u.SeatIndex].Losses++
		}
		if k := u.LastAttackerSeat; k >= 0 && k < MaxSeats && k != u.SeatIndex && !u.IsBase {
			r.seats[k].Kills++
		}
		if u.LastAttackerID != "" && !u.IsBase {
			if killer := r.units[u.LastAttackerID]; killer != nil && !killer.IsDestroyed && killer.SeatIndex != u.SeatIndex {
				killer.LastKillTick = r.tick
			}
		}
		if u.IsBase && u.SeatIndex >= 0 && u.SeatIndex < MaxSeats {
			s := &r.seats[u.SeatIndex]
			if s.FlagshipUnitID != "" && u.ID == s.FlagshipUnitID {
				s.FlagshipAlive = false
				r.markStaticDirtyLocked()
				canRespawn := modeRules.FlagshipRespawnSec > 0 && !modeWin.EnableFlagshipEliminationVictory &&
					(!modeRules.SpawnBase || s.BaseAlive)
				if canRespawn {
					s.FlagshipRespawnTick = r.tick + uint64(modeRules.FlagshipRespawnSec)*TickRateHz
				}
				if s.BaseUnitID == u.ID {
					s.BaseAlive = false
				} else if !r.IsPracticeModeLocked() && modeRules.FlagshipLossDefersToBase && s.BaseAlive {
					// Flagship lost while Base stands: remaining fleet defers to Base defense; deploys locked.
					r.deferFleetToBaseDefenseLocked(u.SeatIndex)
					s.TelemetryTicks.BaseUnderAttackTick = r.tick
					r.pushEventLocked(SpacePiratesArena.ArenaEventKindBaseUnderAttack, u.LastAttackerSeat, u.SeatIndex, u.Pos, 0, SpacePiratesArena.ResourceTypeNone, "FLAGSHIP LOST — DEFEND BASE")
				}
			} else {
				s.BaseAlive = false
			}
		}
		if r.IsPracticeModeLocked() {
			r.PracticeOnUnitDestroyedLocked(u)
		} else if !u.IsBase && modeRules.FreeUnitRespawnSec > 0 && u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
			s := &r.seats[u.SeatIndex]
			if !s.Eliminated {
				respawnAt := r.tick + uint64(modeRules.FreeUnitRespawnSec)*TickRateHz
				spawnOrigin := s.SpawnPos
				if !s.HasSpawnPos {
					tuning := models.NormalizeSPATuningConfig(r.config.Ruleset.Tuning)
					spawnOrigin = r.world.SeatAnchor(u.SeatIndex, tuning.CornerBaseMargin)
				}
				if modeRules.FreeRespawnGranularity == "whole_squad" && u.SquadID > 0 {
					anyLiving := false
					for otherID, other := range r.units {
						if otherID == id || other == nil || other.IsDestroyed || other.IsBase {
							continue
						}
						if other.SeatIndex == u.SeatIndex && other.SquadID == u.SquadID {
							anyLiving = true
							break
						}
					}
					alreadyQueued := false
					if !anyLiving {
						for _, pending := range s.PendingUnitRespawns {
							if pending.SquadID == u.SquadID {
								alreadyQueued = true
								break
							}
						}
					}
					if !anyLiving && !alreadyQueued && (modeRules.FreeRespawnMaxLives == 0 || s.RemainingLives > 0) {
						if modeRules.FreeRespawnMaxLives > 0 {
							s.RemainingLives--
						}
						if tpl := s.SquadTemplates[u.SquadID]; len(tpl) > 0 {
							for _, entry := range tpl {
								entry.RespawnAtTick = respawnAt
								if entry.SpawnPos == (Vec2{}) {
									entry.SpawnPos = spawnOrigin
								}
								s.PendingUnitRespawns = append(s.PendingUnitRespawns, entry)
							}
						} else {
							s.PendingUnitRespawns = append(s.PendingUnitRespawns, PendingModeRespawn{
								RespawnAtTick:     respawnAt,
								UnitClass:         u.UnitType,
								PilotID:           u.Brain.PilotID,
								SquadID:           u.SquadID,
								BattalionID:       u.BattalionID,
								DockID:            u.DockID,
								IsLeader:          u.IsSquadLeader,
								Formation:         u.Formation,
								Doctrine:          u.Doctrine,
								DoctrineTargetRef: u.DoctrineTargetRef,
								SlotOffset:        u.SlotOffset,
								WasManualControl:  u.ManualControl,
								SpawnPos:          spawnOrigin,
							})
						}
					}
				} else if modeRules.FreeRespawnMaxLives == 0 || s.RemainingLives > 0 {
					if modeRules.FreeRespawnMaxLives > 0 {
						s.RemainingLives--
					}
					s.PendingUnitRespawns = append(s.PendingUnitRespawns, PendingModeRespawn{
						RespawnAtTick:     respawnAt,
						UnitClass:         u.UnitType,
						PilotID:           u.Brain.PilotID,
						SquadID:           u.SquadID,
						BattalionID:       u.BattalionID,
						DockID:            u.DockID,
						IsLeader:          u.IsSquadLeader,
						Formation:         u.Formation,
						Doctrine:          u.Doctrine,
						DoctrineTargetRef: u.DoctrineTargetRef,
						SlotOffset:        u.SlotOffset,
						WasManualControl:  u.ManualControl,
						SpawnPos:          spawnOrigin,
					})
				}
			}
		}
		delete(r.units, id)
	}
	if len(affectedPilotSquads) > 0 {
		// Detect cross-squad echelon cascade seats (Admiral or Captain death re-hydrates entire seat)
		var cascadeSeats [MaxSeats]bool
		for key, deadUnit := range affectedPilotSquads {
			if key.seat >= 0 && int(key.seat) < MaxSeats && deadUnit != nil {
				if deadUnit.Brain.IsAdmiralTier || deadUnit.Brain.CommandScope == "fleet" ||
					deadUnit.Brain.CommandScope == "battalion" || deadUnit.Brain.ChainTierGroup == "captain" {
					cascadeSeats[key.seat] = true
				}
			}
		}
		for s := int8(0); s < MaxSeats; s++ {
			if cascadeSeats[s] {
				r.rehydrateSeatEchelonsLocked(s)
				r.stateDirty = true
			}
		}
		for key, deadUnit := range affectedPilotSquads {
			if key.seat >= 0 && int(key.seat) < MaxSeats && cascadeSeats[key.seat] {
				continue
			}
			seatUnits := make([]*Unit, 0, 16)
			survivors := make([]*Unit, 0, 5)
			for _, candidate := range r.units {
				if candidate != nil && !candidate.IsDestroyed && !candidate.IsBase && candidate.SeatIndex == key.seat {
					seatUnits = append(seatUnits, candidate)
					if candidate.SquadID == key.squadID {
						survivors = append(survivors, candidate)
					}
				}
			}
			echelon := ComputeFactionEchelonContext(seatUnits, &r.config.PilotCatalog)
			if HandlePilotDeathAndSuccessionWithEchelon(deadUnit, survivors, &r.config.PilotCatalog, &echelon) {
				r.stateDirty = true
			}
		}
	}
	if leaderLost && promoteOrphanedSquadLeadersMap(r.units) {
		r.stateDirty = true
	}
}
