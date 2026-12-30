package spacePiratesArena

import (
	"math"
	"sort"

	"space-pirates-arena-server/internal/game/envphysics"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

func (r *ArenaRoom) rebuildUnitTypeTableLocked() {
	r.rebuildUnitTypeTableChangedLocked()
}

func (r *ArenaRoom) rebuildUnitTypeTableChangedLocked() bool {
	keys := make([]string, 0, len(r.config.Units)+2)
	seen := make(map[string]bool, len(r.config.Units)+2)
	for cls := range r.config.Units {
		if cls != "" && !seen[cls] {
			seen[cls] = true
			keys = append(keys, cls)
		}
	}
	sort.Strings(keys)
	changed := len(keys) != len(r.unitTypeTable)
	if !changed {
		for i, cls := range keys {
			if r.unitTypeTable[i] != cls {
				changed = true
				break
			}
		}
	}
	r.unitTypeTable = keys
	r.unitTypeIndex = make(map[string]uint16, len(keys))
	for i, cls := range keys {
		r.unitTypeIndex[cls] = uint16(i)
	}
	return changed
}

func (r *ArenaRoom) ensureUnitTypeIndexedLocked(unitClass string) {
	if unitClass == "" {
		return
	}
	if r.unitTypeIndex == nil {
		r.rebuildUnitTypeTableLocked()
	}
	if _, ok := r.unitTypeIndex[unitClass]; ok {
		return
	}
	r.unitTypeIndex[unitClass] = uint16(len(r.unitTypeTable))
	r.unitTypeTable = append(r.unitTypeTable, unitClass)
	r.markStaticDirtyLocked()
}

func (r *ArenaRoom) markStaticDirtyLocked() {
	r.staticVersion++
	r.stateDirty = true
	clear(r.broadcastEnvIDs)
}

func (r *ArenaRoom) activeBroadcastDividerLocked() int {
	hz := r.config.Ruleset.Tuning.BroadcastHz
	if hz <= 0 {
		hz = 30
	}
	if ov := r.config.Ruleset.DevTuning.ServerRoomLimits.BroadcastHzOverride; ov >= 10 && ov <= 60 && ov > hz {
		hz = ov
	}
	div := int(math.Round(float64(TickRateHz) / float64(hz)))
	if div < 1 {
		div = 1
	} else if div > 6 {
		div = 6
	}
	return div
}

func (r *ArenaRoom) syncEnvIDsForFullLocked() {
	clear(r.broadcastEnvIDs)
	if r.world == nil || r.world.Env == nil {
		return
	}
	for _, obj := range r.world.Env.Objects {
		if obj != nil {
			r.broadcastEnvIDs[obj.ID] = true
		}
	}
}

func (r *ArenaRoom) diffEnvObjectsLocked() (newObjs []*envphysics.ActiveEnvObject, removedIDs []uint32) {
	if r.world == nil || r.world.Env == nil {
		if len(r.broadcastEnvIDs) > 0 {
			for id := range r.broadcastEnvIDs {
				removedIDs = append(removedIDs, id)
			}
			clear(r.broadcastEnvIDs)
		}
		return nil, removedIDs
	}
	if r.envPresentScratch == nil {
		r.envPresentScratch = make(map[uint32]bool, len(r.world.Env.Objects))
	} else {
		clear(r.envPresentScratch)
	}
	present := r.envPresentScratch
	for _, obj := range r.world.Env.Objects {
		if obj == nil {
			continue
		}
		present[obj.ID] = true
		if !r.broadcastEnvIDs[obj.ID] {
			newObjs = append(newObjs, obj)
			r.broadcastEnvIDs[obj.ID] = true
		}
	}
	for id := range r.broadcastEnvIDs {
		if !present[id] {
			removedIDs = append(removedIDs, id)
			delete(r.broadcastEnvIDs, id)
		}
	}
	return newObjs, removedIDs
}

// --- EVENTS & ENCODING ---

// pushCombatFxLocked records a transient combat impact/detonation FX event without heap allocations.
// Capped at MaxBroadcastFxEvents (32); when full, lowest-priority KineticHit events are evicted first.
func (r *ArenaRoom) pushCombatFxLocked(
	kind SpacePiratesArena.CombatFxKind,
	seatIdx int8,
	kitWireID uint16,
	pos Vec2,
	aux Vec2,
) {
	ev := CombatFxEvent{
		FxKind:            kind,
		SeatIndex:         seatIdx,
		CosmeticKitWireID: kitWireID,
		Pos:               pos,
		Aux:               aux,
	}
	if len(r.fxEvents) < MaxBroadcastFxEvents {
		r.fxEvents = append(r.fxEvents, ev)
		return
	}
	if kind == SpacePiratesArena.CombatFxKindKineticHit {
		return
	}
	for i := range r.fxEvents {
		if r.fxEvents[i].FxKind == SpacePiratesArena.CombatFxKindKineticHit {
			r.fxEvents[i] = ev
			return
		}
	}
}

func (r *ArenaRoom) pushEventLocked(kind SpacePiratesArena.ArenaEventKind, seat, target int8, pos Vec2, amount int32, res SpacePiratesArena.ResourceType, label string) {
	r.nextEventID++
	r.events = append(r.events, ArenaEvent{
		EventID:         r.nextEventID,
		Kind:            kind,
		SeatIndex:       seat,
		TargetSeatIndex: target,
		Pos:             pos,
		Amount:          amount,
		ResourceType:    res,
		Label:           label,
		ExpiresAtTick:   r.tick + eventTTLTicks,
	})
}

func (r *ArenaRoom) pruneEventsLocked() {
	kept := r.events[:0]
	for _, ev := range r.events {
		if ev.ExpiresAtTick >= r.tick {
			kept = append(kept, ev)
		}
	}
	r.events = kept

	keptComms := r.commsEvents[:0]
	for _, ce := range r.commsEvents {
		if ce.ExpiresAtTick >= r.tick {
			keptComms = append(keptComms, ce)
		}
	}
	r.commsEvents = keptComms
}

// --- SEMANTIC TELEMETRY HOOKS & SERVER-SIDE BARK ARBITER ---

func (r *ArenaRoom) primaryHumanSeatLocked() int8 {
	if r.hostSeat >= 0 && int(r.hostSeat) < MaxSeats && r.seats[r.hostSeat].Occupied && r.seats[r.hostSeat].Kind == SpacePiratesArena.SeatKindHuman {
		return r.hostSeat
	}
	for i := int8(0); i < MaxSeats; i++ {
		if r.seats[i].Occupied && r.seats[i].Kind == SpacePiratesArena.SeatKindHuman {
			return i
		}
	}
	return -1
}

func (r *ArenaRoom) primaryEnemyCommanderLocked() (int, int) {
	for i := 0; i < MaxSeats; i++ {
		if r.seats[i].Occupied && r.seats[i].Kind == SpacePiratesArena.SeatKindAI {
			cmdID := r.seats[i].AICommanderID
			if cmdID <= 0 {
				cmdID = r.seats[i].FlagshipPilotID
			}
			if cmdID > 0 || r.seats[i].CharacterID > 0 {
				return cmdID, r.seats[i].CharacterID
			}
		}
	}
	return 0, 0
}

func (r *ArenaRoom) emitSemanticTelemetryLocked(triggerKey string, subjectSeat int8, preferAlly bool) {
	if r.barkArbiter == nil || r.phase != SpacePiratesArena.MatchPhaseActive {
		return
	}
	cmdID := 0
	charID := 0
	humanIdx := r.primaryHumanSeatLocked()

	if preferAlly {
		allySeat := subjectSeat
		if allySeat < 0 || int(allySeat) >= MaxSeats || r.seats[allySeat].Kind != SpacePiratesArena.SeatKindHuman {
			allySeat = humanIdx
		}
		if allySeat >= 0 && int(allySeat) < MaxSeats && r.seats[allySeat].Occupied {
			cmdID = r.seats[allySeat].FlagshipPilotID
			if cmdID <= 0 {
				cmdID = r.seats[allySeat].AICommanderID
			}
			charID = r.seats[allySeat].CharacterID
		} else {
			// All-bot showcase match: fall back to an active AI commander
			preferAlly = false
		}
	}

	if !preferAlly {
		if subjectSeat >= 0 && int(subjectSeat) < MaxSeats && r.seats[subjectSeat].Kind == SpacePiratesArena.SeatKindAI {
			cmdID = r.seats[subjectSeat].AICommanderID
			if cmdID <= 0 {
				cmdID = r.seats[subjectSeat].FlagshipPilotID
			}
			charID = r.seats[subjectSeat].CharacterID
		}
		if cmdID <= 0 && charID <= 0 {
			cmdID, charID = r.primaryEnemyCommanderLocked()
		}
	}

	ev, ok := r.barkArbiter.EvaluateForIdentity(triggerKey, cmdID, charID, 0, preferAlly, r.tick)
	if !ok && preferAlly {
		// Fallback to enemy commander commentary if no ally bark is eligible
		enemyCmdID, enemyCharID := r.primaryEnemyCommanderLocked()
		ev, ok = r.barkArbiter.EvaluateForIdentity(triggerKey, enemyCmdID, enemyCharID, 0, false, r.tick)
	}
	if !ok {
		return
	}
	r.nextCommsID++
	ev.EventID = r.nextCommsID
	ev.ExpiresAtTick = r.tick + commsEventTTLTicks
	r.commsEvents = append(r.commsEvents, ev)
	r.stateDirty = true
}

func (r *ArenaRoom) checkFlagshipCriticalTelemetryLocked(u *Unit) {
	if u == nil || u.IsDestroyed || (!u.IsBase && !u.IsCommandShip) {
		return
	}
	if u.SeatIndex < 0 || int(u.SeatIndex) >= MaxSeats || r.flagshipCritSent[u.SeatIndex] {
		return
	}
	if u.HullBase <= 0 {
		return
	}
	var hullRatio float64
	if u.UnifiedVitals {
		hullRatio = u.UnifiedHull / u.HullBase
	} else {
		minHull := math.Min(math.Min(u.Hull.Front, u.Hull.Rear), math.Min(u.Hull.Port, u.Hull.Starboard))
		hullRatio = minHull / u.HullBase
	}
	if hullRatio <= 0.35 {
		r.flagshipCritSent[u.SeatIndex] = true
		r.seats[u.SeatIndex].TelemetryTicks.FlagshipHullCritTick = r.tick
		r.emitSemanticTelemetryLocked(models.TriggerFlagshipHullCritical, u.SeatIndex, r.seats[u.SeatIndex].Kind == SpacePiratesArena.SeatKindHuman)
	}
}

func (r *ArenaRoom) checkDockingUnderFireTelemetryLocked() {
	if r.tick%30 != 0 {
		return
	}
	spawns := r.world.ResolveSeatAnchors(r.config.Ruleset.Tuning.CornerBaseMargin)
	offloadR := r.config.Ruleset.BaseOffloadRadius
	if offloadR <= 0 {
		offloadR = 135.0
	}
	threshold := offloadR * 1.8
	for _, u := range r.units {
		if u == nil || u.IsDestroyed || !u.IsHarvester || u.AIState != "RETURN" {
			continue
		}
		if u.LastAttackedTick == 0 || r.tick > u.LastAttackedTick+3*TickRateHz {
			continue
		}
		if u.SeatIndex < 0 || int(u.SeatIndex) >= MaxSeats {
			continue
		}
		home := spawns[u.SeatIndex]
		if r.seats[u.SeatIndex].HasSpawnPos {
			home = r.seats[u.SeatIndex].SpawnPos
		}
		if anchor := r.PrimaryAnchorLocked(u.SeatIndex); anchor != nil {
			home = anchor.Pos
		}
		if math.Hypot(u.Pos.X-home.X, u.Pos.Y-home.Y) <= threshold {
			r.seats[u.SeatIndex].TelemetryTicks.DockingUnderFireTick = r.tick
			r.emitSemanticTelemetryLocked(models.TriggerDockingUnderFire, u.SeatIndex, r.seats[u.SeatIndex].Kind == SpacePiratesArena.SeatKindHuman)
			return
		}
	}
}

var timerMilestoneSeconds = [...]uint64{60, 150, 240}

func (r *ArenaRoom) checkMatchTimerMilestoneTelemetryLocked() {
	if r.barkArbiter == nil || r.tick <= r.matchStartTick || r.timerMilestoneIdx >= len(timerMilestoneSeconds) {
		return
	}
	elapsedSec := (r.tick - r.matchStartTick) / TickRateHz
	if elapsedSec >= timerMilestoneSeconds[r.timerMilestoneIdx] {
		preferAlly := r.timerMilestoneIdx%2 == 0
		r.timerMilestoneIdx++
		r.emitSemanticTelemetryLocked(models.TriggerMatchTimerMilestone, -1, preferAlly)
	}
}

func (r *ArenaRoom) buildSnapshotLocked(
	kind SpacePiratesArena.SnapshotKind,
	newEnvObjs []*envphysics.ActiveEnvObject,
	removedEnvIDs []uint32,
) ServerStateSnapshot {
	var elapsed uint64
	if r.phase == SpacePiratesArena.MatchPhaseActive {
		if r.tick > r.matchStartTick {
			elapsed = r.tick - r.matchStartTick
		}
	} else if r.phase == SpacePiratesArena.MatchPhaseFinished {
		elapsed = r.finalElapsedTicks
	}
	cd := r.countdownTicks
	if cd < 0 {
		cd = 0
	}
	if cd > 65535 {
		cd = 65535
	}
	maxUnits := r.effectiveMaxUnitsLocked()
	if maxUnits > 65535 {
		maxUnits = 65535
	}
	var remainingSec float32 = -1
	if limit := r.effectiveMatchTimeLimitSecLocked(); limit > 0 {
		rem := float64(limit) - float64(elapsed)/TickRateHz
		if rem < 0 {
			rem = 0
		}
		remainingSec = float32(rem)
	}
	cornerBaseMargin := r.config.Ruleset.Tuning.CornerBaseMargin
	if cornerBaseMargin < 80 {
		cornerBaseMargin = 175
	}
	return ServerStateSnapshot{
		Tick:                  r.tick,
		RoomID:                r.roomID,
		MatchMode:             r.matchMode,
		Phase:                 r.phase,
		CountdownTicks:        uint16(cd),
		ElapsedTicks:          elapsed,
		WinnerSeatIndex:       r.winnerSeat,
		WinnerTeamID:          r.winnerTeamID,
		WinReason:             r.winReason,
		HasSeatMaskOverride:   true,
		SeatMaskOverride:      r.effectiveSeatMaskLocked(),
		MaxResourceMeter:      r.effectiveMaxResourceMeterLocked(),
		MaxActiveUnitsPerSeat: uint16(maxUnits),
		MapID:                 r.mapID,
		MatchTimeRemainingSec: remainingSec,
		HostSeatIndex:         r.hostSeat,
		RoundNumber:           r.roundNumber,
		AllowInstantRematch:   r.config.Ruleset.AllowInstantRematch,
		CornerBaseMargin:      float32(cornerBaseMargin),
		World:                 r.world,
		Units:                 r.units,
		Projectiles:           r.projectiles,
		Beams:                 r.activeBeams,
		FxEvents:              r.fxEvents,
		Seats:                 r.seats,
		Events:                r.events,
		CommsEvents:           r.commsEvents,
		CampaignMissionID:     r.campaignMissionID,
		SkirmishMode:          r.skirmishMode,
		BGMTrack:              r.bgmTrack,
		ReadyCountdownSec:     r.readyCountdownSecLocked(),
		GameModeKey:           r.activeGameModeLocked().ModeKey,
		HostPlayerID:          r.hostPlayerID,
		RoomOpen:              r.roomOpen,
		SnapshotKind:          kind,
		UnitTypeTable:         r.unitTypeTable,
		UnitTypeIndex:         r.unitTypeIndex,
		NewEnvObjects:         newEnvObjs,
		RemovedEnvIDs:         removedEnvIDs,
		PracticeTelemetry:     r.BuildPracticeTelemetryLocked(),
	}
}

func (r *ArenaRoom) encodeLocked() []byte {
	return r.codec.EncodeServerState(r.buildSnapshotLocked(SpacePiratesArena.SnapshotKindFull, nil, nil))
}

func (r *ArenaRoom) encodeDeltaLocked(newEnvObjs []*envphysics.ActiveEnvObject, removedEnvIDs []uint32) []byte {
	return r.codec.EncodeServerState(r.buildSnapshotLocked(SpacePiratesArena.SnapshotKindDelta, newEnvObjs, removedEnvIDs))
}
