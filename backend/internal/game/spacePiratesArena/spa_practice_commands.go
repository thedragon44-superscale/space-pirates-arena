package spacePiratesArena

import (
	"math"
	"strings"

	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/game/spacePiratesArena/practice"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

// HandlePracticeCommandLocked applies a live PracticeCommand WebSocket mutation.
func (r *ArenaRoom) HandlePracticeCommandLocked(
	playerID int,
	username string,
	cmd PracticeCommand,
	swapLoadout *models.SPAPlayerLoadout,
	swapSlot uint8,
) {
	r.HandlePracticeCommandWithWorldLocked(playerID, username, cmd, swapLoadout, swapSlot, 0, nil)
}

// HandlePracticeCommandWithWorldLocked applies a live PracticeCommand using an optional off-lock
// pre-hydrated WorldState for SWAP_LOADOUT map changes.
func (r *ArenaRoom) HandlePracticeCommandWithWorldLocked(
	playerID int,
	username string,
	cmd PracticeCommand,
	swapLoadout *models.SPAPlayerLoadout,
	swapSlot uint8,
	prebuiltMapID int,
	prebuiltWorld *WorldState,
) {
	if !r.IsPracticeModeLocked() {
		return
	}
	ctrl := r.ensurePracticeCtrlLocked()

	switch cmd.Action {
	case SpacePiratesArena.PracticeActionSPAWN_WAVE:
		r.spawnPracticeWaveLocked(cmd.Wave)

	case SpacePiratesArena.PracticeActionCLEAR_ENEMIES:
		r.clearPracticeEnemiesLocked()

	case SpacePiratesArena.PracticeActionSET_SURVIVAL_MODE:
		ctrl.SetSurvivalMode(cmd.SurvivalMode)
		r.stateDirty = true

	case SpacePiratesArena.PracticeActionSET_SURVIVAL_SCOPE:
		ctrl.SetSurvivalScope(cmd.SurvivalScope)
		r.stateDirty = true

	case SpacePiratesArena.PracticeActionSET_INF_AMMO:
		ctrl.ApplyToggle(cmd.Action, cmd.FlagValue)
		r.stateDirty = true

	case SpacePiratesArena.PracticeActionTOGGLE_AI_FREEZE:
		ctrl.ApplyToggle(cmd.Action, cmd.FlagValue)
		if ctrl.AIFrozen {
			for _, u := range r.units {
				if u != nil && !u.IsDestroyed && u.SeatIndex == practiceEnemySeat {
					u.Vel = Vec2{}
					u.IsFiring = false
					u.AIState = "FROZEN"
				}
			}
		}
		r.stateDirty = true

	case SpacePiratesArena.PracticeActionTOGGLE_WAVE_LOOP:
		ctrl.ApplyToggle(cmd.Action, cmd.FlagValue)
		r.stateDirty = true

	case SpacePiratesArena.PracticeActionTOGGLE_DEPLOY_CAP:
		ctrl.ApplyToggle(cmd.Action, cmd.FlagValue)
		r.markStaticDirtyLocked()

	case SpacePiratesArena.PracticeActionRESET_PLAYER:
		r.resetPracticePlayerLocked()

	case SpacePiratesArena.PracticeActionSWAP_CONTROLLED_ENTITY:
		r.swapPracticeControlledEntityLocked(cmd.TargetEntity)

	case SpacePiratesArena.PracticeActionRELEASE_DIRECT_CONTROL:
		r.releasePracticeDirectControlLocked()

	case SpacePiratesArena.PracticeActionSWAP_LOADOUT:
		if cmd.RoomConfig != nil {
			r.InitPracticeWithWorldLocked(playerID, username, *cmd.RoomConfig, swapLoadout, swapSlot, true, prebuiltMapID, prebuiltWorld)
		}

	case SpacePiratesArena.PracticeActionSET_SQUAD_DOCTRINE:
		r.applyPracticeSquadDoctrineLocked(cmd.Doctrine)
	}
}

func (r *ArenaRoom) swapPracticeControlledEntityLocked(targetEntityID uint32) {
	ctrl := r.practiceCtrl
	if ctrl == nil || targetEntityID == 0 {
		return
	}
	var target *Unit
	for _, u := range r.units {
		if u != nil && !u.IsDestroyed && u.SeatIndex == practicePlayerSeat && u.SeqID == targetEntityID {
			target = u
			break
		}
	}
	if target == nil {
		return
	}
	for _, u := range r.units {
		if u != nil && u.SeatIndex == practicePlayerSeat && u.ManualControl {
			u.ManualControl = false
			u.IsFiring = false
		}
	}
	target.ManualControl = true
	ctrl.SetControlledEntity(target.SeqID)
	// Clear stale aim/fire from the previously piloted unit so the new ship never snaps toward an old target vector.
	s := &r.seats[practicePlayerSeat]
	s.ManualHasAim = false
	s.ManualFire = false

	if ctrl.DeployScope == SpacePiratesArena.PracticeDeployScopeSQUAD && !ctrl.EnforceChainOfCommand && target.SquadID == ctrl.ActiveSquadID {
		wingSlot := 1
		for _, u := range r.units {
			if u == nil || u.IsDestroyed || u.SeatIndex != practicePlayerSeat || u.SquadID != ctrl.ActiveSquadID {
				continue
			}
			if u.SeqID == target.SeqID {
				u.IsSquadLeader = true
				u.SlotOffset = 0
				u.Reforming = false
			} else {
				u.IsSquadLeader = false
				u.SlotOffset = wingSlot
				wingSlot++
			}
		}
	}
	r.stateDirty = true
}

func (r *ArenaRoom) releasePracticeDirectControlLocked() {
	ctrl := r.practiceCtrl
	if ctrl == nil {
		return
	}
	for _, u := range r.units {
		if u != nil && u.SeatIndex == practicePlayerSeat && u.ManualControl {
			u.ManualControl = false
			u.IsFiring = false
		}
	}
	ctrl.ReleaseDirectControl()
	s := &r.seats[practicePlayerSeat]
	s.ManualMoveForward = 0
	s.ManualMoveStrafe = 0
	s.ManualFire = false
	r.stateDirty = true
}

func (r *ArenaRoom) refillPracticeUnitVitalsLocked(u *Unit) {
	if u == nil {
		return
	}
	if u.UnifiedVitals {
		u.UnifiedShield = u.ShieldBase
		u.UnifiedHull = u.HullBase
	} else {
		u.Shields = NewUniformVitals(u.ShieldBase)
		u.Hull = NewUniformVitals(u.HullBase)
	}
	if u.ChassisBase.MaxAmmo > 0 {
		u.AmmoRemaining = u.ChassisBase.MaxAmmo
	} else if u.BakedBase.MaxAmmo > 0 {
		u.AmmoRemaining = u.BakedBase.MaxAmmo
	}
	u.Cooldown = 0
	u.SustainedFireTicks = 0
	u.ThermalCoolTicks = 0
	u.AblativeRemaining = math.Max(0, u.ExtendedStats.AblativePlatingDurability)
	if u.RepairSupplyMax > 0 {
		u.RepairSupply = u.RepairSupplyMax
	}
	for i := 0; i < u.Skills.Count; i++ {
		u.Skills.Slots[i].CooldownRemaining = 0
		u.Skills.Slots[i].HasTriggered = false
	}
}

func (r *ArenaRoom) resetPracticePlayerLocked() {
	ctrl := r.practiceCtrl
	if ctrl == nil {
		return
	}
	for _, u := range r.units {
		if u == nil || u.IsDestroyed || u.SeatIndex != practicePlayerSeat {
			continue
		}
		if ctrl.DeployScope == SpacePiratesArena.PracticeDeployScopeSQUAD ||
			ctrl.SurvivalScope == SpacePiratesArena.PracticeSurvivalScopeALL_FRIENDLY ||
			u.ManualControl ||
			(ctrl.ControlledEntityID != 0 && u.SeqID == ctrl.ControlledEntityID) ||
			(ctrl.ControlledEntityID == 0 && u.IsBase) {
			r.refillPracticeUnitVitalsLocked(u)
		}
	}
	s := &r.seats[practicePlayerSeat]
	if s.ResourceMax > 0 {
		s.ResourceCurrent = s.ResourceMax
	}
	s.DeployCooldown = 0
	r.stateDirty = true
}

func (r *ArenaRoom) applyPracticeSquadDoctrineLocked(doctrineRaw string) {
	ctrl := r.practiceCtrl
	if ctrl == nil {
		return
	}
	order, applied := ctrl.SetDoctrine(doctrineRaw)
	if !applied {
		return
	}
	for _, u := range r.units {
		if u == nil || u.IsDestroyed || u.IsBase || u.SeatIndex != practicePlayerSeat {
			continue
		}
		if ctrl.ActiveSquadID > 0 && u.SquadID != ctrl.ActiveSquadID {
			continue
		}
		u.Doctrine = order.Doctrine
		u.DoctrineTargetRef = order.TargetRef
		u.CachedTargetID = ""
		u.NextTargetEvalTick = 0
		u.Brain.MacroDegraded = false
		u.Brain.TargetingDegraded = false
		u.Brain.MacroObjective = order.MacroObjective
		u.Brain.TargetPriority = order.TargetPriority
	}
	r.stateDirty = true
}

func (r *ArenaRoom) playerFocusPointLocked() practice.Point {
	if r.practiceCtrl != nil && r.practiceCtrl.ControlledEntityID != 0 {
		for _, u := range r.units {
			if u != nil && !u.IsDestroyed && u.SeatIndex == practicePlayerSeat && u.SeqID == r.practiceCtrl.ControlledEntityID {
				return practice.Point{X: u.Pos.X, Y: u.Pos.Y}
			}
		}
	}
	var sx, sy float64
	n := 0
	for _, u := range r.units {
		if u != nil && !u.IsDestroyed && u.SeatIndex == practicePlayerSeat {
			sx += u.Pos.X
			sy += u.Pos.Y
			n++
		}
	}
	if n > 0 {
		return practice.Point{X: sx / float64(n), Y: sy / float64(n)}
	}
	if r.seats[practicePlayerSeat].HasSpawnPos {
		sp := r.seats[practicePlayerSeat].SpawnPos
		return practice.Point{X: sp.X, Y: sp.Y}
	}
	return practice.Point{X: r.world.ArenaWidth * 0.5, Y: r.world.ArenaHeight * 0.5}
}

func (r *ArenaRoom) spawnPracticeWaveLocked(spec *PracticeWaveSpec) int {
	if !r.IsPracticeModeLocked() || spec == nil {
		return 0
	}
	ctrl := r.ensurePracticeCtrlLocked()

	var presetClasses []string
	var commanderID int
	if strings.TrimSpace(spec.PresetID) != "" {
		r.refreshLivePilotCatalogLocked()
		lore := db.SnapshotLoreAI(false)
		if preset, ok := practice.ResolveWavePresetWithCatalog(spec.PresetID, r.config.PilotCatalog, lore.Commanders, r.config.AIPresets, r.resolvePracticeUnitClassLocked); ok {
			presetClasses = preset.UnitClasses
			commanderID = preset.CommanderID
		}
	}

	fallbackClass := ""
	if len(presetClasses) == 0 {
		fallbackClass = r.resolvePracticeUnitClassLocked(spec.UnitTemplateID)
	}

	reqs := ctrl.PrepareWave(
		*spec,
		presetClasses,
		commanderID,
		fallbackClass,
		r.playerFocusPointLocked(),
		r.world.ArenaWidth,
		r.world.ArenaHeight,
	)
	return r.executePracticeSpawnRequestsLocked(reqs)
}

func (r *ArenaRoom) executePracticeSpawnRequestsLocked(reqs []practice.SpawnRequest) int {
	if len(reqs) == 0 {
		return 0
	}
	ctrl := r.ensurePracticeCtrlLocked()
	if reqs[0].CommanderID > 0 {
		r.seats[practiceEnemySeat].AICommanderID = reqs[0].CommanderID
	}

	runtimeSquadID := r.nextRuntimeGroupID()
	spawnedCount := 0
	for _, req := range reqs {
		pos := r.findNearestSafeSpawnPointLocked(Vec2{X: req.Pos.X, Y: req.Pos.Y}, 36.0, 96.0, 24.0)
		u := r.spawnUnitLocked(practiceEnemySeat, req.UnitClass, pos, runtimeSquadID, 1, req.IsLeader, "line", "nearest_threat", req.SlotIndex)
		if u == nil {
			continue
		}
		u.PracticeEnemyAI = req.AIState
		u.PracticeSlotIdx = -1
		u.PracticeSpawnPos = pos
		u.Angle = req.Angle

		if len(r.config.PilotCatalog.DoctrinesByID) > 0 || len(r.config.PilotCatalog.EnsignDefaultsByLayer) > 0 {
			HydrateSoloEnsignBrain(u, &r.config.PilotCatalog, 0)
		}
		if req.Frozen || ctrl.AIFrozen || req.AIState == SpacePiratesArena.PracticeEnemyAIStatePASSIVE_DUMMY {
			u.Vel = Vec2{}
			u.IsFiring = false
			if req.Frozen || ctrl.AIFrozen {
				u.AIState = "FROZEN"
			} else {
				u.AIState = "DUMMY"
			}
		}
		spawnedCount++
	}

	ctrl.ActiveEnemyCount += uint16(spawnedCount)
	r.stateDirty = true
	return spawnedCount
}

func (r *ArenaRoom) clearPracticeEnemiesLocked() {
	if !r.IsPracticeModeLocked() {
		return
	}
	for id, u := range r.units {
		if u != nil && u.SeatIndex == practiceEnemySeat {
			delete(r.units, id)
		}
	}
	aliveProjs := r.projectiles[:0]
	for _, p := range r.projectiles {
		if p != nil && p.SeatIndex != practiceEnemySeat {
			aliveProjs = append(aliveProjs, p)
		}
	}
	r.projectiles = aliveProjs

	if r.world != nil && len(r.world.Fields) > 0 {
		aliveFields := r.world.Fields[:0]
		for _, f := range r.world.Fields {
			if f != nil && f.SeatIndex != practiceEnemySeat {
				aliveFields = append(aliveFields, f)
			}
		}
		r.world.Fields = aliveFields
	}

	if r.practiceCtrl != nil {
		r.practiceCtrl.ClearEnemies()
	}
	r.stateDirty = true
}

// stepPracticeEnemyUnitAI handles Practice-only enemy overrides (Frozen, Passive Dummy, Patrol).
// Returns true when handled (caller skips normal combat AI); returns false for AGGRESSIVE enemies.
func stepPracticeEnemyUnitAI(u *Unit, aiFrozen bool, world *WorldState, tuning models.SPATuningConfig, currentTick uint64) bool {
	if u == nil || u.SeatIndex != practiceEnemySeat {
		return false
	}
	if aiFrozen {
		u.Vel = Vec2{}
		u.IsFiring = false
		u.AIState = "FROZEN"
		return true
	}
	switch u.PracticeEnemyAI {
	case SpacePiratesArena.PracticeEnemyAIStatePASSIVE_DUMMY:
		u.Vel = Vec2{}
		u.IsFiring = false
		u.AIState = "DUMMY"
		return true

	case SpacePiratesArena.PracticeEnemyAIStatePATROL:
		u.IsFiring = false
		u.AIState = "PATROL"
		anchor := u.PracticeSpawnPos
		if anchor.X == 0 && anchor.Y == 0 {
			anchor = u.Pos
			u.PracticeSpawnPos = anchor
		}
		effSpeed := u.Speed * unitEnvSpeedScale(u, world, tuning) * 0.65
		if effSpeed <= 0 {
			u.Vel = Vec2{}
			return true
		}
		phase := float64(currentTick)*0.015 + float64(u.SeqID%12)*0.52
		patrolR := 170.0
		targetX := clampFloat(anchor.X+math.Cos(phase)*patrolR, 96.0, world.ArenaWidth-96.0)
		targetY := clampFloat(anchor.Y+math.Sin(phase)*patrolR, 96.0, world.ArenaHeight-96.0)
		dx := targetX - u.Pos.X
		dy := targetY - u.Pos.Y
		dist := math.Hypot(dx, dy)
		if dist > 6.0 {
			desiredAng := math.Atan2(dy, dx)
			turnRate := u.TurnRate
			if turnRate <= 0 {
				turnRate = 0.08
			}
			u.Angle = rotateTowards(u.Angle, desiredAng, turnRate)
			spd := effSpeed
			if dist < 60.0 {
				spd *= dist / 60.0
			}
			u.Vel.X += (math.Cos(u.Angle)*spd - u.Vel.X) * 0.14
			u.Vel.Y += (math.Sin(u.Angle)*spd - u.Vel.Y) * 0.14
		} else {
			u.Vel.X *= 0.85
			u.Vel.Y *= 0.85
		}
		clampUnitPos(u, world)
		return true

	default:
		return false
	}
}

// PracticeApplySurvivalClampLocked enforces INVINCIBLE_FLOOR (>= 1 HP) after damage & shield breaks
// have been calculated so dps_taken and defensive skill triggers stay 100% accurate.
func (r *ArenaRoom) PracticeApplySurvivalClampLocked(u *Unit) {
	if !r.IsPracticeModeLocked() || r.practiceCtrl == nil || u == nil {
		return
	}
	if u.SeatIndex == practiceGuestSeat {
		if r.practiceCtrl.GuestSurvivalMode != SpacePiratesArena.PracticeSurvivalModeINVINCIBLE_FLOOR {
			return
		}
	} else {
		if r.practiceCtrl.SurvivalMode != SpacePiratesArena.PracticeSurvivalModeINVINCIBLE_FLOOR {
			return
		}
		if !r.practiceCtrl.IsUnitCoveredBySurvival(u.SeatIndex, u.SeqID, u.ManualControl) {
			return
		}
	}
	floorHP := 1.0
	if u.HullBase > 0 && u.HullBase < floorHP {
		floorHP = u.HullBase
	}
	if u.UnifiedVitals {
		if u.UnifiedHull < floorHP {
			u.UnifiedHull = floorHP
		}
	} else {
		if u.Hull.Front < floorHP {
			u.Hull.Front = floorHP
		}
		if u.Hull.Rear < floorHP {
			u.Hull.Rear = floorHP
		}
		if u.Hull.Port < floorHP {
			u.Hull.Port = floorHP
		}
		if u.Hull.Starboard < floorHP {
			u.Hull.Starboard = floorHP
		}
	}
	u.IsDestroyed = false
}

// PracticeOnUnitDestroyedLocked records TTK on enemy kills and schedules 2000ms AUTO_RESPAWN
// for covered friendly units before cleanup deletes them from r.units.
func (r *ArenaRoom) PracticeOnUnitDestroyedLocked(u *Unit) {
	if !r.IsPracticeModeLocked() || r.practiceCtrl == nil || u == nil {
		return
	}
	ctrl := r.practiceCtrl
	if u.SeatIndex == practiceEnemySeat {
		ctrl.RecordTargetKilled(u.SeqID, practiceTickToMs(r.tick))
		return
	}
	if u.SeatIndex == practiceGuestSeat {
		if ctrl.GuestSurvivalMode == SpacePiratesArena.PracticeSurvivalModeAUTO_RESPAWN &&
			r.seats[practiceGuestSeat].Occupied &&
			r.seats[practiceGuestSeat].Kind == SpacePiratesArena.SeatKindHuman {
			spawnPos := r.seats[practiceGuestSeat].SpawnPos
			if spawnPos.X == 0 && spawnPos.Y == 0 {
				spawnPos = r.practiceGuestSpawnPosLocked()
			}
			ctrl.QueueRespawn(practice.PendingRespawn{
				SeatIndex:        practiceGuestSeat,
				RespawnAtTick:    r.tick + practice.AutoRespawnTicks,
				UnitClass:        u.UnitType,
				PilotID:          u.Brain.PilotID,
				SlotIdx:          -1,
				SquadID:          u.SquadID,
				BattalionID:      u.BattalionID,
				IsLeader:         true,
				Formation:        "wedge",
				Doctrine:         "nearest_threat",
				WasManualControl: true,
				SpawnPos:         practice.Point{X: spawnPos.X, Y: spawnPos.Y},
			})
		}
		return
	}
	if u.SeatIndex != practicePlayerSeat {
		return
	}

	wasManual := ctrl.ClearDestroyedFriendly(u.SeqID, u.PracticeSlotIdx, u.ManualControl)
	isFlagship := u.IsBase && u.UnitType == "flagship"
	if isFlagship ||
		(ctrl.SurvivalMode == SpacePiratesArena.PracticeSurvivalModeAUTO_RESPAWN &&
			ctrl.IsUnitCoveredBySurvival(u.SeatIndex, u.SeqID, wasManual)) {
		spawnPos := u.PracticeSpawnPos
		if spawnPos.X == 0 && spawnPos.Y == 0 {
			spawnPos = r.seats[practicePlayerSeat].SpawnPos
		}
		ctrl.QueueRespawn(practice.PendingRespawn{
			SeatIndex:         practicePlayerSeat,
			RespawnAtTick:     r.tick + practice.AutoRespawnTicks,
			UnitClass:         u.UnitType,
			PilotID:           u.Brain.PilotID,
			SlotIdx:           u.PracticeSlotIdx,
			SquadID:           u.SquadID,
			BattalionID:       u.BattalionID,
			DockID:            u.DockID,
			IsLeader:          u.IsSquadLeader,
			IsFlagship:        isFlagship,
			Formation:         u.Formation,
			Doctrine:          u.Doctrine,
			DoctrineTargetRef: u.DoctrineTargetRef,
			SlotOffset:        u.SlotOffset,
			WasManualControl:  wasManual,
			SpawnPos:          practice.Point{X: spawnPos.X, Y: spawnPos.Y},
		})
	}
}

// StepPracticeLocked advances Practice Mode timers (respawns, wave loop, 5s telemetry ring).
func (r *ArenaRoom) StepPracticeLocked() {
	if !r.IsPracticeModeLocked() || r.practiceCtrl == nil {
		return
	}
	ctrl := r.practiceCtrl

	// 1. Process 2000ms AUTO_RESPAWN queue
	if due := ctrl.PopDueRespawns(r.tick); len(due) > 0 {
		rehydrateNeeded := false
		for _, pr := range due {
			seatIdx := pr.SeatIndex
			if seatIdx == practiceGuestSeat {
				if !r.seats[practiceGuestSeat].Occupied || r.seatConn[practiceGuestSeat] == nil {
					continue
				}
				cls := r.resolvePracticeUnitClassLocked(pr.UnitClass)
				if cls == "" {
					continue
				}
				pos := r.findNearestSafeSpawnPointLocked(Vec2{X: pr.SpawnPos.X, Y: pr.SpawnPos.Y}, 42.0, 100.0, 28.0)
				u := r.spawnUnitLocked(practiceGuestSeat, cls, pos, pr.SquadID, pr.BattalionID, true, "wedge", "nearest_threat", 0)
				if u == nil {
					continue
				}
				u.PracticeSlotIdx = -1
				u.PracticeSpawnPos = Vec2{X: pr.SpawnPos.X, Y: pr.SpawnPos.Y}
				u.ManualControl = true
				if r.seats[practicePlayerSeat].HasSpawnPos {
					pAnchor := r.seats[practicePlayerSeat].SpawnPos
					u.Angle = math.Atan2(pAnchor.Y-pos.Y, pAnchor.X-pos.X)
				}
				r.hydratePracticeUnitPilotLocked(u, pr.PilotID)
				r.refillPracticeUnitVitalsLocked(u)
				r.stateDirty = true
				continue
			}

			pos := r.findNearestSafeSpawnPointLocked(Vec2{X: pr.SpawnPos.X, Y: pr.SpawnPos.Y}, 42.0, 100.0, 28.0)
			var u *Unit
			if pr.IsFlagship {
				rules := r.effectiveRulesLocked(r.activeGameModeLocked())
				u = r.spawnFlagshipForSeatLocked(practicePlayerSeat, pos, rules)
				if u != nil {
					r.seats[practicePlayerSeat].BaseUnitID = u.ID
					r.seats[practicePlayerSeat].BaseAlive = true
					r.markStaticDirtyLocked()
				}
			} else {
				u = r.spawnUnitLocked(practicePlayerSeat, pr.UnitClass, pos, pr.SquadID, pr.BattalionID, pr.IsLeader, pr.Formation, pr.Doctrine, pr.SlotOffset)
			}
			if u == nil {
				continue
			}
			u.DockID = pr.DockID
			u.DoctrineTargetRef = pr.DoctrineTargetRef
			u.PracticeSlotIdx = pr.SlotIdx
			u.PracticeSpawnPos = Vec2{X: pr.SpawnPos.X, Y: pr.SpawnPos.Y}
			if pr.PilotID > 0 && !pr.IsFlagship {
				u.Brain.PilotID = pr.PilotID
				u.CosmeticResolved = false
				rehydrateNeeded = true
			}
			ctrl.SetSquadSlot(pr.SlotIdx, u.SeqID)
			if pr.WasManualControl && ctrl.ControlledEntityID == 0 {
				u.ManualControl = true
				ctrl.SetControlledEntity(u.SeqID)
			}
			r.refillPracticeUnitVitalsLocked(u)
			r.stateDirty = true
		}
		if rehydrateNeeded {
			if ctrl.DeployScope == SpacePiratesArena.PracticeDeployScopeSOLO {
				for _, u := range r.units {
					if u != nil && !u.IsDestroyed && u.SeatIndex == practicePlayerSeat && !u.IsBase {
						r.hydratePracticeUnitPilotLocked(u, u.Brain.PilotID)
						r.refillPracticeUnitVitalsLocked(u)
					}
				}
			} else {
				r.rehydrateSeatEchelonsLocked(practicePlayerSeat)
				for _, u := range r.units {
					if u != nil && !u.IsDestroyed && u.SeatIndex == practicePlayerSeat && !u.IsBase {
						resolveUnitCosmeticsCached(u, &r.seats)
					}
				}
				if !ctrl.EnforceChainOfCommand && ctrl.DeployScope == SpacePiratesArena.PracticeDeployScopeSQUAD {
					r.applyPracticeSquadDoctrineLocked(ctrl.ActiveSquadDoctrine)
				}
			}
		}
	}

	// 2. Count live enemies & tick 3000ms Wave Loop
	enemies := 0
	for _, u := range r.units {
		if u != nil && !u.IsDestroyed && u.SeatIndex == practiceEnemySeat {
			enemies++
		}
	}
	ctrl.SetArenaBounds(r.world.ArenaWidth, r.world.ArenaHeight)
	ctrl.SetPlayerFocus(r.playerFocusPointLocked())
	if reqs := ctrl.TickWaves(1.0/float64(TickRateHz), enemies); len(reqs) > 0 {
		r.executePracticeSpawnRequestsLocked(reqs)
	}

	// 3. Keep FULL_FLEET capital topped up so sandbox testing never stalls bankrupt
	if ctrl.DeployScope == SpacePiratesArena.PracticeDeployScopeFULL_FLEET {
		s := &r.seats[practicePlayerSeat]
		if s.ResourceMax > 0 && s.ResourceCurrent < s.ResourceMax {
			s.ResourceCurrent = s.ResourceMax
		}
	}
}

// PracticeRecordShotFiredLocked increments rolling player shot tally for hit_accuracy_pct.
func (r *ArenaRoom) PracticeRecordShotFiredLocked(shooterSeat int8) {
	if !r.IsPracticeModeLocked() || r.practiceCtrl == nil || shooterSeat != practicePlayerSeat {
		return
	}
	r.practiceCtrl.RecordShotFired(practiceTickToMs(r.tick))
}

// PracticeRecordDamageLocked updates rolling 5s DPS dealt/taken, hit accuracy, and per-enemy TTK start timestamp.
func (r *ArenaRoom) PracticeRecordDamageLocked(attackerSeat, victimSeat int8, victim *Unit, rawDamage float64, fromProjectile bool) {
	if !r.IsPracticeModeLocked() || r.practiceCtrl == nil || rawDamage <= 0 {
		return
	}
	nowMs := practiceTickToMs(r.tick)
	if attackerSeat == practicePlayerSeat && victimSeat == practiceEnemySeat {
		r.practiceCtrl.RecordDamageDealt(nowMs, rawDamage)
		if fromProjectile {
			r.practiceCtrl.RecordShotHit(nowMs)
		}
		if victim != nil {
			r.practiceCtrl.RecordTargetEngaged(victim.SeqID, nowMs)
		}
	} else if attackerSeat == practiceEnemySeat && victimSeat == practicePlayerSeat {
		r.practiceCtrl.RecordDamageTaken(nowMs, rawDamage)
	}
}

// PracticeEffectiveMaxUnitsLocked returns the active unit cap for Practice Mode
// (honoring TOGGLE_DEPLOY_CAP to lift the 15-unit cap in FULL_FLEET).
func (r *ArenaRoom) PracticeEffectiveMaxUnitsLocked(defaultCap int) int {
	if !r.IsPracticeModeLocked() || r.practiceCtrl == nil {
		return defaultCap
	}
	return r.practiceCtrl.EffectiveMaxUnits(defaultCap)
}

// PracticeInfAmmoLocked reports whether Practice Mode infinite ammo is currently enabled.
func (r *ArenaRoom) PracticeInfAmmoLocked() bool {
	return r.IsPracticeModeLocked() && r.practiceCtrl != nil && r.practiceCtrl.InfAmmo
}

// BuildPracticeTelemetryLocked projects practice.Controller state & rolling metrics into FlatBuffers wire struct.
func (r *ArenaRoom) BuildPracticeTelemetryLocked() *PracticeTelemetrySnapshot {
	if !r.IsPracticeModeLocked() || r.practiceCtrl == nil {
		return nil
	}
	ctrl := r.practiceCtrl
	snap := ctrl.Snapshot(practiceTickToMs(r.tick))

	return &PracticeTelemetrySnapshot{
		DPSDealt:              snap.DpsDealt,
		DPSTaken:              snap.DpsTaken,
		HitAccuracyPct:        snap.HitAccuracyPct,
		LastTTKMs:             snap.LastTtkMs,
		ActiveEnemyCount:      ctrl.ActiveEnemyCount,
		WaveLoopCountdownMs:   ctrl.WaveLoopCountdownMs(),
		DeployScope:           ctrl.DeployScope,
		SurvivalMode:          ctrl.SurvivalMode,
		GuestSurvivalMode:     ctrl.GuestSurvivalMode,
		SurvivalScope:         ctrl.SurvivalScope,
		InfAmmo:               ctrl.InfAmmo,
		AIFrozen:              ctrl.AIFrozen,
		WaveLoopEnabled:       ctrl.WaveLoopEnabled,
		DeployCapUncapped:     ctrl.DeployCapUncapped,
		EnforceChainOfCommand: ctrl.EnforceChainOfCommand,
		ControlledEntityID:    ctrl.ControlledEntityID,
		ActiveSquadDoctrine:   ctrl.ActiveSquadDoctrine,
		SquadSlotEntityIDs:    ctrl.SquadSlotEntityIDs,
		SquadSlotCount:        ctrl.SquadSlotCount,
	}
}
