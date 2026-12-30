package spacePiratesArena

import (
	"log"
	"math"
	"strconv"
	"strings"

	"space-pirates-arena-server/internal/db"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

// handleAction runs on the client's read goroutine. Any PostgreSQL reads (loadouts) happen here,
// OUTSIDE the room lock, so the 60Hz tick loop never blocks on the database.
func (r *ArenaRoom) handleAction(client *arenaClient, act DecodedClientAction) {
	switch act.Action {
	case SpacePiratesArena.ClientActionTypeJoinSeat:
		if client.authPlayerID <= 0 {
			return
		}
		r.mu.Lock()
		cfgSnap := r.config
		r.mu.Unlock()
		loadout, _, _ := r.resolvePlayerLoadoutForConfig(client.authPlayerID, act.LoadoutSlot, cfgSnap)
		// Warm player's cosmetic entitlements & loadouts off-tick so 60Hz snapshots stay zero-SQL
		_, _ = db.WarmPlayerCosmeticsCache(client.authPlayerID)
		r.mu.Lock()
		r.refreshLivePilotCatalogLocked()
		if r.handleJoinSeatLocked(client, act.SeatIndex, act.LoadoutSlot, loadout) {
			if r.phase == SpacePiratesArena.MatchPhaseLobby {
				r.resetLobbyReadyLocked()
			}
			r.markStaticDirtyLocked()
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeLeaveSeat:
		r.mu.Lock()
		if idx := r.findSeatByClientLocked(client); idx >= 0 {
			r.vacateSeatLocked(idx, "leave_seat")
			if r.phase == SpacePiratesArena.MatchPhaseLobby {
				r.resetLobbyReadyLocked()
			}
			r.markStaticDirtyLocked()
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeSetLobbyDuelLoadout:
		if client.authPlayerID <= 0 {
			return
		}
		r.mu.Lock()
		isHostAiTarget := act.SeatIndex >= 0 && int(act.SeatIndex) < MaxSeats &&
			r.canControlRoomLocked(client) &&
			r.seats[act.SeatIndex].Kind == SpacePiratesArena.SeatKindAI
		r.mu.Unlock()

		parsed := make([]models.SPAModeUnitSlot, 0, len(act.DuelSlots))
		pilotIDs := make([]int, 0, len(act.DuelSlots))
		for _, slot := range act.DuelSlots {
			cls := strings.TrimSpace(slot.UnitTemplateID)
			if cls == "" {
				continue
			}
			pid := 0
			if rawPID := strings.TrimSpace(slot.PilotID); rawPID != "" {
				if n, err := strconv.Atoi(rawPID); err == nil && n > 0 {
					pid = n
					pilotIDs = append(pilotIDs, n)
				}
			}
			parsed = append(parsed, models.SPAModeUnitSlot{
				UnitClass: cls,
				PilotID:   pid,
			})
			if len(parsed) >= 5 {
				break
			}
		}
		// Validate pilot ownership strictly outside r.mu so the 60Hz tick never blocks on PostgreSQL.
		if !isHostAiTarget && len(pilotIDs) > 0 && db.Conn != nil {
			if err := db.VerifyPlayerOwnsPilots(client.authPlayerID, pilotIDs); err != nil {
				return
			}
		}
		r.mu.Lock()
		if r.phase == SpacePiratesArena.MatchPhaseLobby {
			targetIdx := r.findSeatByClientLocked(client)
			if isHostAiTarget {
				targetIdx = act.SeatIndex
			}
			validTarget := targetIdx >= 0 && int(targetIdx) < MaxSeats && r.seats[targetIdx].Occupied &&
				((isHostAiTarget && r.seats[targetIdx].Kind == SpacePiratesArena.SeatKindAI) ||
					(!isHostAiTarget && r.seats[targetIdx].Kind == SpacePiratesArena.SeatKindHuman))
			if validTarget {
				rules := r.effectiveRulesLocked(r.activeGameModeLocked())
				maxSlots := rules.DuelMaxSquadSize
				if maxSlots < 1 {
					maxSlots = 1
				} else if maxSlots > 5 {
					maxSlots = 5
				}
				if rules.MatchFormat == "solo_duel" {
					maxSlots = 1
				}
				cleaned := make([]models.SPAModeUnitSlot, 0, maxSlots)
				for _, slot := range parsed {
					if len(cleaned) >= maxSlots {
						break
					}
					cfg, ok := r.config.Units[slot.UnitClass]
					if !ok || !cfg.IsEnabled || cfg.IsBase {
						continue
					}
					if !r.isUnitClassAllowedForSeatLocked(targetIdx, slot.UnitClass) {
						continue
					}
					pid := slot.PilotID
					if !isHostAiTarget && !rules.AllowPlayerPilots {
						pid = 0
					}
					cleaned = append(cleaned, models.SPAModeUnitSlot{
						UnitClass: slot.UnitClass,
						PilotID:   pid,
					})
				}
				r.seats[targetIdx].DuelSlots = cleaned
				if isHostAiTarget {
					r.resetLobbyReadyLocked()
				} else {
					r.seats[targetIdx].IsReady = false
				}
				r.markStaticDirtyLocked()
			}
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeSelectLoadout:
		if client.authPlayerID <= 0 {
			return
		}
		r.mu.Lock()
		cfgSnap := r.config
		r.mu.Unlock()
		loadout, _, fetchFailed := r.resolvePlayerLoadoutForConfig(client.authPlayerID, act.LoadoutSlot, cfgSnap)
		r.mu.Lock()
		r.refreshLivePilotCatalogLocked()
		if idx := r.findSeatByClientLocked(client); idx >= 0 &&
			(r.phase == SpacePiratesArena.MatchPhaseLobby || r.phase == SpacePiratesArena.MatchPhaseFinished) {
			if !fetchFailed || len(r.seats[idx].Loadout.Squads) == 0 {
				prevSlot := r.seats[idx].LoadoutSlot
				r.applyLoadoutLocked(idx, act.LoadoutSlot, loadout)
				if r.phase == SpacePiratesArena.MatchPhaseLobby && (prevSlot != act.LoadoutSlot || !r.seatHasConfiguredFleetLocked(idx)) {
					r.seats[idx].IsReady = false
				}
			}
			r.markStaticDirtyLocked()
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeConfigureSeat:
		// Strip/ignore any wire AIDifficulty — AI cadence & tactics come strictly from the Fleet Commander config.
		act.AIDifficulty = SpacePiratesArena.AIDifficultyTactician

		// For PvE/Duel lobbies, verify the host owns the chosen Fleet Commander before locking the room
		// (never run PostgreSQL queries while holding r.mu; Campaign rooms bypass ownership for their boss).
		r.mu.Lock()
		isLobby := r.phase == SpacePiratesArena.MatchPhaseLobby
		isCampaign := r.campaignMission != nil
		canControl := r.canControlRoomLocked(client)
		r.mu.Unlock()
		if !isLobby {
			return
		}
		if act.SeatKind == SpacePiratesArena.SeatKindAI && act.AICommanderID > 0 && canControl && !isCampaign && client.authPlayerID > 0 && db.Conn != nil {
			inv, err := db.GetPlayerPilotInventory(client.authPlayerID)
			if err != nil {
				log.Printf("⚠️ Arena[%s] failed ownership check for host %d / commander %d: %v", r.roomID, client.authPlayerID, act.AICommanderID, err)
				return
			}
			if inv.OwnedCounts[act.AICommanderID] <= 0 {
				// House Admin bypass: allow admins to test/assign any enabled Fleet Commander in AI seats
				if adminErr := db.VerifyHouseAdmin(client.authPlayerID); adminErr != nil {
					log.Printf("🚫 Arena[%s] rejected unowned AI Fleet Commander %d from host %d", r.roomID, act.AICommanderID, client.authPlayerID)
					return
				}
			}
		}

		r.mu.Lock()
		r.refreshLivePilotCatalogLocked()
		if r.phase == SpacePiratesArena.MatchPhaseLobby {
			myIdx := r.findSeatByClientLocked(client)
			isSelfHumanCharPick := myIdx >= 0 && myIdx == act.SeatIndex && act.SeatKind == SpacePiratesArena.SeatKindHuman
			if r.canControlRoomLocked(client) || isSelfHumanCharPick {
				r.handleConfigureSeatLocked(client, act)
				if !isSelfHumanCharPick {
					r.resetLobbyReadyLocked()
				}
				r.markStaticDirtyLocked()
			}
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeSetMap:
		r.mu.Lock()
		canChange := r.canControlRoomLocked(client) &&
			(r.phase == SpacePiratesArena.MatchPhaseLobby || r.phase == SpacePiratesArena.MatchPhaseFinished)
		rs := r.config.Ruleset
		resCopy := r.config.Resources
		r.mu.Unlock()
		if !canChange {
			return
		}
		var newWorld *WorldState
		if act.MapID > 0 {
			if !db.CanPlayerAccessMap(client.authPlayerID, act.MapID) {
				return
			}
			newWorld = NewWorldStateForArenaMap(act.MapID, rs.ArenaWidth, rs.ArenaHeight, resCopy)
		} else {
			newWorld = NewWorldState(rs.ArenaWidth, rs.ArenaHeight, rs.TargetClusterCount, resCopy)
		}
		r.mu.Lock()
		if r.canControlRoomLocked(client) &&
			(r.phase == SpacePiratesArena.MatchPhaseLobby || r.phase == SpacePiratesArena.MatchPhaseFinished) {
			r.mapID = act.MapID
			r.world = newWorld
			r.enforceMapSeatMaskLocked()
			if r.phase == SpacePiratesArena.MatchPhaseLobby {
				r.resetLobbyReadyLocked()
			}
			if r.phase == SpacePiratesArena.MatchPhaseFinished {
				r.mapChangedInFinished = true
			}
			r.markStaticDirtyLocked()
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeSetSkirmishMode:
		r.mu.Lock()
		if r.phase == SpacePiratesArena.MatchPhaseLobby && r.canControlRoomLocked(client) {
			if act.SkirmishMode == SpacePiratesArena.SkirmishModeBaseDefense ||
				act.SkirmishMode == SpacePiratesArena.SkirmishModeFlagshipBattle {
				wantKey := "base_defense"
				if act.SkirmishMode == SpacePiratesArena.SkirmishModeFlagshipBattle {
					wantKey = "flagship_battle"
				}
				if m, ok := r.findGameModeLocked(wantKey); ok && m.IsEnabled {
					if r.skirmishMode != act.SkirmishMode || r.gameModeKey != m.ModeKey {
						r.skirmishMode = act.SkirmishMode
						r.gameModeKey = m.ModeKey
						r.enforceMapSeatMaskLocked()
						r.normalizeSeatTeamsForModeLocked()
						r.resetLobbyReadyLocked()
						r.markStaticDirtyLocked()
					}
				}
			}
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeSetGameMode:
		r.mu.Lock()
		if r.phase == SpacePiratesArena.MatchPhaseLobby && r.canControlRoomLocked(client) {
			if m, ok := r.findGameModeLocked(act.GameModeKey); ok && m.IsEnabled {
				if r.gameModeKey != m.ModeKey {
					r.gameModeKey = m.ModeKey
					if m.Rules.SpawnBase {
						r.skirmishMode = SpacePiratesArena.SkirmishModeBaseDefense
					} else {
						r.skirmishMode = SpacePiratesArena.SkirmishModeFlagshipBattle
					}
					r.enforceMapSeatMaskLocked()
					r.normalizeSeatTeamsForModeLocked()
					r.resetLobbyReadyLocked()
					r.markStaticDirtyLocked()
				}
			}
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeSetSeatTeam:
		r.mu.Lock()
		if r.phase == SpacePiratesArena.MatchPhaseLobby && r.canControlRoomLocked(client) {
			if r.handleSetSeatTeamLocked(act.SeatIndex, act.TeamID) {
				r.resetLobbyReadyLocked()
				r.markStaticDirtyLocked()
			}
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeSetBgmTrack:
		r.mu.Lock()
		if (r.phase == SpacePiratesArena.MatchPhaseLobby || r.phase == SpacePiratesArena.MatchPhaseFinished) &&
			r.canControlRoomLocked(client) {
			nextTrack := models.NormalizeSPABgmTrack(act.BGMTrack, "none")
			if nextTrack != r.bgmTrack {
				r.bgmTrack = nextTrack
				r.markStaticDirtyLocked()
			}
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeSetReady:
		r.mu.Lock()
		if r.phase == SpacePiratesArena.MatchPhaseLobby {
			if idx := r.findSeatByClientLocked(client); idx >= 0 && r.seats[idx].Occupied && r.seats[idx].Kind == SpacePiratesArena.SeatKindHuman {
				if act.Ready && !r.seatHasConfiguredFleetLocked(idx) {
					r.mu.Unlock()
					return
				}
				if r.seats[idx].IsReady != act.Ready {
					r.seats[idx].IsReady = act.Ready
					if r.readyTimerEndTick > 0 && r.allHumansReadyLocked() && r.allOccupiedSeatsHaveFleetLocked() {
						r.readyTimerEndTick = 0
						r.lastReadyCountdownSec = 0
						r.startMatchLocked()
					}
					r.markStaticDirtyLocked()
				}
			}
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeStartReadyTimer:
		r.mu.Lock()
		if r.phase == SpacePiratesArena.MatchPhaseLobby && r.canControlRoomLocked(client) && r.countHumansLocked() >= 2 && r.allOccupiedSeatsHaveFleetLocked() && r.hasValidTeamsForStartLocked() {
			if r.allHumansReadyLocked() {
				r.readyTimerEndTick = 0
				r.lastReadyCountdownSec = 0
				r.startMatchLocked()
			} else if r.readyTimerEndTick == 0 {
				tuning := models.NormalizeSPATuningConfig(r.config.Ruleset.Tuning)
				sec := tuning.MultiplayerReadyTimerSec
				if sec < 5 {
					sec = 5
				}
				r.readyTimerEndTick = r.tick + uint64(sec)*TickRateHz
				r.lastReadyCountdownSec = uint16(sec)
			}
			r.markStaticDirtyLocked()
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeStartMatch:
		r.mu.Lock()
		if r.canControlRoomLocked(client) && r.allHumansReadyLocked() && r.allOccupiedSeatsHaveFleetLocked() && r.hasValidTeamsForStartLocked() {
			r.readyTimerEndTick = 0
			r.lastReadyCountdownSec = 0
			r.startMatchLocked()
			r.markStaticDirtyLocked()
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeResetMatch:
		r.mu.Lock()
		if r.canControlRoomLocked(client) && r.phase != SpacePiratesArena.MatchPhaseLobby {
			r.resetToLobbyLocked()
			r.markStaticDirtyLocked()
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeRematch:
		r.handleRematch(client)

	case SpacePiratesArena.ClientActionTypeDeployUnit:
		// Individual unit deployment is disabled — players and bots deploy strictly via configured squads (1..8).
		return

	case SpacePiratesArena.ClientActionTypeDeploySquad:
		r.mu.Lock()
		if idx := r.findSeatByClientLocked(client); idx >= 0 {
			if r.deploySquadLocked(idx, int(act.CompID)) {
				r.stateDirty = true
			}
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeDeployBattalion:
		// Legacy battalion action disabled — Battalions I & II are deployed via their 8 squad slots (1..8).
		return

	case SpacePiratesArena.ClientActionTypeSetFlagshipNav:
		r.mu.Lock()
		if r.IsPracticeModeLocked() && r.phase == SpacePiratesArena.MatchPhaseActive {
			if idx := r.findSeatByClientLocked(client); idx >= 0 {
				if act.FlagshipNavMode == SpacePiratesArena.FlagshipNavModeHold ||
					act.FlagshipNavMode == SpacePiratesArena.FlagshipNavModeAdvance ||
					act.FlagshipNavMode == SpacePiratesArena.FlagshipNavModeSupport ||
					act.FlagshipNavMode == SpacePiratesArena.FlagshipNavModeEvade {
					r.seats[idx].FlagshipNavMode = act.FlagshipNavMode
					r.stateDirty = true
				}
			}
		}
		r.mu.Unlock()
		return

	case SpacePiratesArena.ClientActionTypeSetFlagshipInput:
		r.mu.Lock()
		if r.phase == SpacePiratesArena.MatchPhaseActive || r.phase == SpacePiratesArena.MatchPhaseCountdown {
			if idx := r.findSeatByClientLocked(client); idx >= 0 &&
				r.seats[idx].Kind == SpacePiratesArena.SeatKindHuman &&
				!r.seats[idx].Eliminated &&
				(r.seats[idx].FlagshipAlive ||
					(r.phase == SpacePiratesArena.MatchPhaseCountdown && r.seats[idx].BaseAlive) ||
					r.seatHasManualUnitLocked(idx) ||
					(r.IsPracticeModeLocked() && idx == practicePlayerSeat && r.practiceCtrl != nil && r.practiceCtrl.ControlledEntityID != 0)) {
				s := &r.seats[idx]
				fwd := float64(act.MoveForward)
				strafe := float64(act.MoveStrafe)
				if !math.IsNaN(fwd) && !math.IsInf(fwd, 0) && !math.IsNaN(strafe) && !math.IsInf(strafe, 0) {
					fwd = clampFloat(fwd, -1.0, 1.0)
					strafe = clampFloat(strafe, -1.0, 1.0)
					if mag := math.Hypot(fwd, strafe); mag > 1.0 {
						fwd /= mag
						strafe /= mag
					}
					if r.phase == SpacePiratesArena.MatchPhaseActive {
						s.ManualMoveForward = fwd
						s.ManualMoveStrafe = strafe
						s.ManualFire = act.ManualFire
					} else {
						s.ManualMoveForward = 0
						s.ManualMoveStrafe = 0
						s.ManualFire = false
					}
					s.ManualLastInputTick = r.tick
				}
				if act.HasAim {
					ax := float64(act.AimX)
					ay := float64(act.AimY)
					if !math.IsNaN(ax) && !math.IsInf(ax, 0) && !math.IsNaN(ay) && !math.IsInf(ay, 0) {
						// Allow generous off-arena margin so aiming into letterboxed margins near edges
						// preserves the exact heading angle instead of distorting toward the wall.
						s.ManualAimX = clampFloat(ax, -r.world.ArenaWidth, r.world.ArenaWidth*2.0)
						s.ManualAimY = clampFloat(ay, -r.world.ArenaHeight, r.world.ArenaHeight*2.0)
						s.ManualHasAim = true
					}
				}
			}
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeSyncAck:
		client.recordAck(act.AckTick)

	case SpacePiratesArena.ClientActionTypeSetRoomOpen:
		r.mu.Lock()
		if ((r.matchMode == "pvp" && r.phase == SpacePiratesArena.MatchPhaseLobby) || r.matchMode == ModePractice) && r.isHostLocked(client) {
			if r.roomOpen != act.RoomOpen {
				r.roomOpen = act.RoomOpen
				r.markStaticDirtyLocked()
			}
		}
		r.mu.Unlock()

	case SpacePiratesArena.ClientActionTypeCloseRoom:
		r.mu.Lock()
		allowed := r.isHostLocked(client)
		r.mu.Unlock()
		if allowed {
			r.closeRoom("room_closed_by_host", WSCloseCodeRoomClosed)
		}

	case SpacePiratesArena.ClientActionTypePracticeInit:
		r.handlePracticeInitAction(client, act)

	case SpacePiratesArena.ClientActionTypePracticeCommand:
		r.handlePracticeCommandAction(client, act)
	}
}
