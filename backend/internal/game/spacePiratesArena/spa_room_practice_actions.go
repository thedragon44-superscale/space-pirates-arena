package spacePiratesArena

import (
	"strconv"
	"strings"

	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/game/spacePiratesArena/practice"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

func (r *ArenaRoom) handlePracticeInitAction(client *arenaClient, act DecodedClientAction) {
	if client.authPlayerID <= 0 || act.PracticeConfig == nil {
		return
	}
	r.mu.Lock()
	isPractice := r.IsPracticeModeLocked()
	isHost := r.hostPlayerID == 0 || client.authPlayerID == r.hostPlayerID
	cfgSnap := r.config
	curMapID := r.mapID
	r.mu.Unlock()
	if !isPractice || !isHost {
		return
	}
	configReloaded := false
	if db.IsSPACacheLoaded() {
		cfgSnap = db.SnapshotSPAConfig()
		cfgSnap.Ruleset.Tuning = models.NormalizeSPATuningConfig(cfgSnap.Ruleset.Tuning)
		configReloaded = true
	}
	cfg := *act.PracticeConfig
	var prebuiltMapID int
	var prebuiltWorld *WorldState
	if mapID, err := strconv.Atoi(strings.TrimSpace(cfg.MapID)); err == nil && mapID > 0 {
		if !db.CanPlayerAccessMap(client.authPlayerID, mapID) {
			cfg.MapID = ""
		} else if mapID != curMapID {
			// Hydrate Arena/Theatre map world outside r.mu so PostgreSQL queries never stall the 60Hz tick.
			prebuiltMapID = mapID
			prebuiltWorld = NewWorldStateForArenaMap(mapID, cfgSnap.Ruleset.ArenaWidth, cfgSnap.Ruleset.ArenaHeight, cfgSnap.Resources)
		}
	}
	var resolvedLoadout *models.SPAPlayerLoadout
	var resolvedSlot uint8
	if slotNum, err := strconv.Atoi(strings.TrimSpace(cfg.FleetPresetID)); err == nil && slotNum >= 1 && slotNum <= 5 {
		resolvedSlot = uint8(slotNum)
		if l, ok, _ := r.resolvePlayerLoadoutForConfig(client.authPlayerID, resolvedSlot, cfgSnap); ok {
			resolvedLoadout = &l
		}
	} else if cfg.DeployScope == SpacePiratesArena.PracticeDeployScopeFULL_FLEET {
		for trySlot := uint8(1); trySlot <= 5; trySlot++ {
			if l, ok, _ := r.resolvePlayerLoadoutForConfig(client.authPlayerID, trySlot, cfgSnap); ok {
				resolvedSlot = trySlot
				resolvedLoadout = &l
				break
			}
		}
	}
	_, _ = db.WarmPlayerCosmeticsCache(client.authPlayerID)
	r.mu.Lock()
	if r.IsPracticeModeLocked() {
		if configReloaded {
			r.config = cfgSnap
			r.rebuildUnitTypeTableLocked()
		}
		r.seatConn[practicePlayerSeat] = client
		r.InitPracticeWithWorldLocked(client.authPlayerID, client.authUsername, cfg, resolvedLoadout, resolvedSlot, false, prebuiltMapID, prebuiltWorld)
	}
	r.mu.Unlock()
}

func (r *ArenaRoom) handlePracticeCommandAction(client *arenaClient, act DecodedClientAction) {
	if client.authPlayerID <= 0 || act.PracticeCmd == nil {
		return
	}
	r.mu.Lock()
	isPractice := r.IsPracticeModeLocked()
	isHost := r.hostPlayerID == 0 || client.authPlayerID == r.hostPlayerID
	isGuest := !isHost && r.findSeatByClientLocked(client) == practiceGuestSeat
	cfgSnap := r.config
	curMapID := r.mapID
	r.mu.Unlock()
	if !isPractice || (!isHost && !isGuest) {
		return
	}
	cmd := *act.PracticeCmd
	if isGuest {
		switch cmd.Action {
		case SpacePiratesArena.PracticeActionSWAP_LOADOUT:
			if cmd.RoomConfig == nil {
				return
			}
			unitClass := strings.TrimSpace(cmd.RoomConfig.SoloUnitTemplateID)
			pilotID := practice.ParsePilotID(cmd.RoomConfig.SoloPilotID)
			_, _ = db.WarmPlayerCosmeticsCache(client.authPlayerID)
			r.mu.Lock()
			if r.IsPracticeModeLocked() && r.findSeatByClientLocked(client) == practiceGuestSeat {
				r.swapPracticeGuestUnitLocked(unitClass, pilotID)
			}
			r.mu.Unlock()
		case SpacePiratesArena.PracticeActionRESET_PLAYER:
			r.mu.Lock()
			if r.IsPracticeModeLocked() && r.findSeatByClientLocked(client) == practiceGuestSeat {
				r.resetPracticeGuestLocked()
			}
			r.mu.Unlock()
		}
		return
	}
	configReloaded := false
	if db.IsSPACacheLoaded() &&
		(cmd.Action == SpacePiratesArena.PracticeActionSWAP_LOADOUT ||
			cmd.Action == SpacePiratesArena.PracticeActionSPAWN_WAVE ||
			cmd.Action == SpacePiratesArena.PracticeActionRESET_PLAYER) {
		cfgSnap = db.SnapshotSPAConfig()
		cfgSnap.Ruleset.Tuning = models.NormalizeSPATuningConfig(cfgSnap.Ruleset.Tuning)
		configReloaded = true
	}
	if act.SeatIndex == practiceGuestSeat {
		r.mu.Lock()
		if r.IsPracticeModeLocked() {
			if configReloaded {
				prevMaxUnits := r.effectiveMaxUnitsLocked()
				prevMaxRes := r.effectiveMaxResourceMeterLocked()
				r.config = cfgSnap
				typeTableChanged := r.rebuildUnitTypeTableChangedLocked()
				if typeTableChanged || prevMaxUnits != r.effectiveMaxUnitsLocked() || prevMaxRes != r.effectiveMaxResourceMeterLocked() {
					r.markStaticDirtyLocked()
				}
			}
			ctrl := r.ensurePracticeCtrlLocked()
			switch cmd.Action {
			case SpacePiratesArena.PracticeActionSWAP_LOADOUT:
				if cmd.RoomConfig != nil {
					r.swapPracticeGuestUnitLocked(
						cmd.RoomConfig.SoloUnitTemplateID,
						practice.ParsePilotID(cmd.RoomConfig.SoloPilotID),
					)
				}
			case SpacePiratesArena.PracticeActionSET_SURVIVAL_MODE:
				ctrl.SetGuestSurvivalMode(cmd.SurvivalMode)
				r.stateDirty = true
			case SpacePiratesArena.PracticeActionRESET_PLAYER:
				if configReloaded {
					r.reloadPracticeGuestUnitLocked()
				} else {
					r.resetPracticeGuestLocked()
				}
			}
		}
		r.mu.Unlock()
		return
	}
	var swapLoadout *models.SPAPlayerLoadout
	var swapSlot uint8
	var prebuiltMapID int
	var prebuiltWorld *WorldState
	if cmd.Action == SpacePiratesArena.PracticeActionSWAP_LOADOUT && cmd.RoomConfig != nil {
		rc := *cmd.RoomConfig
		if mapID, err := strconv.Atoi(strings.TrimSpace(rc.MapID)); err == nil && mapID > 0 {
			if !db.CanPlayerAccessMap(client.authPlayerID, mapID) {
				rc.MapID = ""
			} else if mapID != curMapID {
				prebuiltMapID = mapID
				prebuiltWorld = NewWorldStateForArenaMap(mapID, cfgSnap.Ruleset.ArenaWidth, cfgSnap.Ruleset.ArenaHeight, cfgSnap.Resources)
			}
		}
		if slotNum, err := strconv.Atoi(strings.TrimSpace(rc.FleetPresetID)); err == nil && slotNum >= 1 && slotNum <= 5 {
			swapSlot = uint8(slotNum)
			if l, ok, _ := r.resolvePlayerLoadoutForConfig(client.authPlayerID, swapSlot, cfgSnap); ok {
				swapLoadout = &l
			}
		}
		cmd.RoomConfig = &rc
		_, _ = db.WarmPlayerCosmeticsCache(client.authPlayerID)
	}
	r.mu.Lock()
	if r.IsPracticeModeLocked() {
		if configReloaded {
			prevMaxUnits := r.effectiveMaxUnitsLocked()
			prevMaxRes := r.effectiveMaxResourceMeterLocked()
			r.config = cfgSnap
			typeTableChanged := r.rebuildUnitTypeTableChangedLocked()
			// Avoid forcing a Full Sync + client GPU env rebuild on routine SPAWN_WAVE / RESET_PLAYER
			// unless static metadata (unitTypeTable or room caps) actually changed.
			if typeTableChanged || prevMaxUnits != r.effectiveMaxUnitsLocked() || prevMaxRes != r.effectiveMaxResourceMeterLocked() {
				r.markStaticDirtyLocked()
			}
		}
		r.seatConn[practicePlayerSeat] = client
		r.HandlePracticeCommandWithWorldLocked(client.authPlayerID, client.authUsername, cmd, swapLoadout, swapSlot, prebuiltMapID, prebuiltWorld)
		if configReloaded && (cmd.Action == SpacePiratesArena.PracticeActionRESET_PLAYER ||
			(cmd.Action == SpacePiratesArena.PracticeActionSWAP_LOADOUT && cmd.RoomConfig == nil)) {
			r.reloadPracticeGuestUnitLocked()
		}
	}
	r.mu.Unlock()
}
