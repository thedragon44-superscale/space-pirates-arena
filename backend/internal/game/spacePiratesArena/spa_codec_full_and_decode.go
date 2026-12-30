package spacePiratesArena

import (
	"fmt"
	"strconv"

	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/game/spacePiratesArena/practice"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	flatbuffers "github.com/google/flatbuffers/go"
)

func (c *Codec) encodeFullState(snap ServerStateSnapshot) []byte {
	b := c.builder
	b.Reset()

	// 1. Units (also tallies active ship/harvester counts, in-transit cargo, and base vitals per seat)
	c.unitOffsets = c.unitOffsets[:0]
	var activeCounts [MaxSeats]uint16
	var harvesterCounts [MaxSeats]uint16
	var inTransitCargo [MaxSeats]int32
	var baseShield [MaxSeats]float32
	var baseShieldMax [MaxSeats]float32
	var baseHull [MaxSeats]float32
	var baseHullMax [MaxSeats]float32
	for i := 0; i < MaxSeats; i++ {
		if snap.Seats[i].HasFlagship && snap.Seats[i].FlagshipUnitID != "" {
			baseShieldMax[i] = float32(snap.Seats[i].FlagshipShieldMax)
			baseHullMax[i] = float32(snap.Seats[i].FlagshipHullMax)
		}
	}

	for _, u := range snap.Units {
		if u == nil || u.IsDestroyed {
			continue
		}
		if u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
			if u.IsBase {
				s := snap.Seats[u.SeatIndex]
				if s.HasFlagship && s.FlagshipUnitID != "" {
					if u.ID == s.FlagshipUnitID {
						baseShield[u.SeatIndex] = float32(u.UnifiedShield)
						baseShieldMax[u.SeatIndex] = float32(u.ShieldBase)
						baseHull[u.SeatIndex] = float32(u.UnifiedHull)
						baseHullMax[u.SeatIndex] = float32(u.HullBase)
					}
				} else if s.BaseUnitID == "" || u.ID == s.BaseUnitID || (baseHull[u.SeatIndex] == 0 && baseShield[u.SeatIndex] == 0) {
					baseShield[u.SeatIndex] = float32(u.UnifiedShield)
					baseShieldMax[u.SeatIndex] = float32(u.ShieldBase)
					baseHull[u.SeatIndex] = float32(u.UnifiedHull)
					baseHullMax[u.SeatIndex] = float32(u.HullBase)
				}
			} else {
				if u.OwnerAdmiralPilotID <= 0 {
					activeCounts[u.SeatIndex]++
				}
				if u.IsHarvester {
					harvesterCounts[u.SeatIndex]++
					inTransitCargo[u.SeatIndex] += u.CargoHeld
				}
			}
		}

		idOff := b.CreateString(u.ID)
		unitTypeOff := b.CreateString(u.UnitType)
		ownerOff := b.CreateString(u.OwnerID)
		aiStateOff := b.CreateString(u.AIState)
		visualPresetOff := b.CreateString(u.VisualPreset)

		SpacePiratesArena.SPAUnitStart(b)
		SpacePiratesArena.SPAUnitAddId(b, idOff)
		SpacePiratesArena.SPAUnitAddUnitType(b, unitTypeOff)
		SpacePiratesArena.SPAUnitAddOwnerId(b, ownerOff)
		SpacePiratesArena.SPAUnitAddSeatIndex(b, u.SeatIndex)
		SpacePiratesArena.SPAUnitAddIsBase(b, u.IsBase)
		SpacePiratesArena.SPAUnitAddUnifiedVitals(b, u.UnifiedVitals)
		SpacePiratesArena.SPAUnitAddIsHarvester(b, u.IsHarvester)
		SpacePiratesArena.SPAUnitAddIsCommandShip(b, u.IsCommandShip)
		SpacePiratesArena.SPAUnitAddPos(b, SpacePiratesArena.CreateVec2(b, float32(u.Pos.X), float32(u.Pos.Y)))
		SpacePiratesArena.SPAUnitAddVel(b, SpacePiratesArena.CreateVec2(b, float32(u.Vel.X), float32(u.Vel.Y)))
		SpacePiratesArena.SPAUnitAddAngle(b, float32(u.Angle))
		SpacePiratesArena.SPAUnitAddShields(b, SpacePiratesArena.CreateShields(
			b,
			float32(u.Shields.Front),
			float32(u.Shields.Rear),
			float32(u.Shields.Port),
			float32(u.Shields.Starboard),
		))
		SpacePiratesArena.SPAUnitAddHull(b, SpacePiratesArena.CreateHull(
			b,
			float32(u.Hull.Front),
			float32(u.Hull.Rear),
			float32(u.Hull.Port),
			float32(u.Hull.Starboard),
		))
		SpacePiratesArena.SPAUnitAddUnifiedShield(b, float32(u.UnifiedShield))
		SpacePiratesArena.SPAUnitAddUnifiedHull(b, float32(u.UnifiedHull))
		SpacePiratesArena.SPAUnitAddShieldBase(b, float32(u.ShieldBase))
		SpacePiratesArena.SPAUnitAddHullBase(b, float32(u.HullBase))
		SpacePiratesArena.SPAUnitAddIsFiring(b, u.IsFiring)
		SpacePiratesArena.SPAUnitAddIsStealthed(b, u.IsStealthed)
		// Zero Visual Rank Tells: never broadcast officer/leader flags into shared combat snapshots.
		SpacePiratesArena.SPAUnitAddIsSquadLeader(b, false)
		SpacePiratesArena.SPAUnitAddSquadId(b, u.SquadID)
		SpacePiratesArena.SPAUnitAddBattalionId(b, u.BattalionID)
		SpacePiratesArena.SPAUnitAddAiState(b, aiStateOff)
		SpacePiratesArena.SPAUnitAddResourceType(b, u.ResourceType)
		SpacePiratesArena.SPAUnitAddCargoHeld(b, u.CargoHeld)
		SpacePiratesArena.SPAUnitAddCargoCapacity(b, u.CargoCapacity)
		SpacePiratesArena.SPAUnitAddCarryingStolen(b, u.CarryingStolen)
		SpacePiratesArena.SPAUnitAddVisualPreset(b, visualPresetOff)
		cos, kitWireID := resolveUnitCosmeticsCached(u, &snap.Seats)
		if cos.SkinWireID != 0 {
			SpacePiratesArena.SPAUnitAddCosmeticSkinId(b, cos.SkinWireID)
		}
		if cos.LiveryWireID != 0 {
			SpacePiratesArena.SPAUnitAddCosmeticLiveryId(b, cos.LiveryWireID)
		}
		if cos.TrailWireID != 0 {
			SpacePiratesArena.SPAUnitAddCosmeticTrailId(b, cos.TrailWireID)
		}
		if cos.ShieldWireID != 0 {
			SpacePiratesArena.SPAUnitAddCosmeticShieldId(b, cos.ShieldWireID)
		}
		if kitWireID != 0 {
			SpacePiratesArena.SPAUnitAddCosmeticKitId(b, kitWireID)
		}
		if u.ManualControl {
			SpacePiratesArena.SPAUnitAddManualControl(b, true)
		}
		c.unitOffsets = append(c.unitOffsets, SpacePiratesArena.SPAUnitEnd(b))
	}

	SpacePiratesArena.SPAServerStateStartUnitsVector(b, len(c.unitOffsets))
	for i := len(c.unitOffsets) - 1; i >= 0; i-- {
		b.PrependUOffsetT(c.unitOffsets[i])
	}
	unitsVec := b.EndVector(len(c.unitOffsets))

	// 2. Projectiles
	c.projOffsets = c.projOffsets[:0]
	for _, p := range snap.Projectiles {
		if p == nil {
			continue
		}
		idOff := b.CreateString(p.ID)
		ownerOff := b.CreateString(p.OwnerID)
		projTypeOff := b.CreateString(p.ProjType)

		SpacePiratesArena.SPAProjectileStart(b)
		SpacePiratesArena.SPAProjectileAddId(b, idOff)
		SpacePiratesArena.SPAProjectileAddOwnerId(b, ownerOff)
		SpacePiratesArena.SPAProjectileAddSeatIndex(b, p.SeatIndex)
		SpacePiratesArena.SPAProjectileAddProjType(b, projTypeOff)
		SpacePiratesArena.SPAProjectileAddPos(b, SpacePiratesArena.CreateVec2(b, float32(p.Pos.X), float32(p.Pos.Y)))
		SpacePiratesArena.SPAProjectileAddVel(b, SpacePiratesArena.CreateVec2(b, float32(p.Vel.X), float32(p.Vel.Y)))
		if p.CosmeticKitWireID != 0 {
			SpacePiratesArena.SPAProjectileAddCosmeticKitId(b, p.CosmeticKitWireID)
		}
		c.projOffsets = append(c.projOffsets, SpacePiratesArena.SPAProjectileEnd(b))
	}

	SpacePiratesArena.SPAServerStateStartProjectilesVector(b, len(c.projOffsets))
	for i := len(c.projOffsets) - 1; i >= 0; i-- {
		b.PrependUOffsetT(c.projOffsets[i])
	}
	projsVec := b.EndVector(len(c.projOffsets))

	// 3. Cryo Clouds & Stealable Cargo Drops & Dynamic Env Objects
	var arenaW, arenaH float32 = 3200.0, 1800.0
	var envObjsVec flatbuffers.UOffsetT
	if snap.World != nil {
		arenaW = float32(snap.World.ArenaWidth)
		arenaH = float32(snap.World.ArenaHeight)
		if snap.World.Env != nil {
			envObjsVec = c.encodeEnvObjectsSlice(b, snap.World.Env.Objects)
		}
	}
	if envObjsVec == 0 {
		SpacePiratesArena.SPAServerStateStartEnvObjectsVector(b, 0)
		envObjsVec = b.EndVector(0)
	}
	dropsVec := c.encodeDrops(b, snap.World)

	// 4. Seats (authoritative map-driven anchor coordinates & seat availability)
	anchors := snap.World.ResolveSeatAnchors(float64(snap.CornerBaseMargin))
	if snap.World == nil {
		anchors = DefaultWidescreenCornerAnchors(float64(arenaW), float64(arenaH), float64(snap.CornerBaseMargin))
	}
	seatMask := snap.World.AvailableSeatMask()
	if snap.HasSeatMaskOverride {
		seatMask = snap.SeatMaskOverride
	}
	for i := 0; i < MaxSeats; i++ {
		s := snap.Seats[i]
		anchorPos := anchors[i]
		if s.HasSpawnPos {
			anchorPos = s.SpawnPos
		}
		userOff := b.CreateString(s.Username)
		presetOff := b.CreateString(s.AIPresetKey)
		loadoutOff := b.CreateString(s.Loadout.Name)
		basePresetOff := b.CreateString(snap.World.SeatVisualPreset(int8(i)))
		var duelSlotsVec flatbuffers.UOffsetT
		if len(s.DuelSlots) > 0 {
			slotOffsets := make([]flatbuffers.UOffsetT, 0, len(s.DuelSlots))
			for slotIdx, ds := range s.DuelSlots {
				var unitOff flatbuffers.UOffsetT
				if ds.UnitClass != "" {
					unitOff = b.CreateString(ds.UnitClass)
				}
				var pilotOff flatbuffers.UOffsetT
				if ds.PilotID > 0 {
					pilotOff = b.CreateString(strconv.Itoa(ds.PilotID))
				}
				SpacePiratesArena.PracticeSlotSpecStart(b)
				if unitOff != 0 {
					SpacePiratesArena.PracticeSlotSpecAddUnitTemplateId(b, unitOff)
				}
				if pilotOff != 0 {
					SpacePiratesArena.PracticeSlotSpecAddPilotId(b, pilotOff)
				}
				SpacePiratesArena.PracticeSlotSpecAddSlotIndex(b, byte(slotIdx))
				slotOffsets = append(slotOffsets, SpacePiratesArena.PracticeSlotSpecEnd(b))
			}
			SpacePiratesArena.SPASeatStateStartDuelSlotsVector(b, len(slotOffsets))
			for j := len(slotOffsets) - 1; j >= 0; j-- {
				b.PrependUOffsetT(slotOffsets[j])
			}
			duelSlotsVec = b.EndVector(len(slotOffsets))
		}

		SpacePiratesArena.SPASeatStateStart(b)
		SpacePiratesArena.SPASeatStateAddSeatIndex(b, int8(i))
		SpacePiratesArena.SPASeatStateAddKind(b, s.Kind)
		SpacePiratesArena.SPASeatStateAddOccupied(b, s.Occupied)
		SpacePiratesArena.SPASeatStateAddPlayerId(b, int32(s.PlayerID))
		SpacePiratesArena.SPASeatStateAddUsername(b, userOff)
		SpacePiratesArena.SPASeatStateAddAiDifficulty(b, s.AIDifficulty)
		SpacePiratesArena.SPASeatStateAddAiPresetKey(b, presetOff)
		SpacePiratesArena.SPASeatStateAddLoadoutSlot(b, s.LoadoutSlot)
		SpacePiratesArena.SPASeatStateAddLoadoutName(b, loadoutOff)
		SpacePiratesArena.SPASeatStateAddResourceCurrent(b, s.ResourceCurrent)
		SpacePiratesArena.SPASeatStateAddResourceMax(b, s.ResourceMax)
		SpacePiratesArena.SPASeatStateAddInTransitCargo(b, inTransitCargo[i])
		SpacePiratesArena.SPASeatStateAddBaseShield(b, baseShield[i])
		SpacePiratesArena.SPASeatStateAddBaseShieldMax(b, baseShieldMax[i])
		SpacePiratesArena.SPASeatStateAddBaseHull(b, baseHull[i])
		SpacePiratesArena.SPASeatStateAddBaseHullMax(b, baseHullMax[i])
		SpacePiratesArena.SPASeatStateAddBaseAlive(b, s.BaseAlive)
		SpacePiratesArena.SPASeatStateAddEliminated(b, s.Eliminated)
		SpacePiratesArena.SPASeatStateAddEliminationReason(b, s.EliminationReason)
		SpacePiratesArena.SPASeatStateAddActiveUnitCount(b, activeCounts[i])
		SpacePiratesArena.SPASeatStateAddActiveHarvesterCount(b, harvesterCounts[i])
		SpacePiratesArena.SPASeatStateAddMinDeployCost(b, s.MinDeployCost)
		SpacePiratesArena.SPASeatStateAddTotalHarvested(b, s.TotalHarvested)
		SpacePiratesArena.SPASeatStateAddTotalStolen(b, s.TotalStolen)
		SpacePiratesArena.SPASeatStateAddKills(b, s.Kills)
		SpacePiratesArena.SPASeatStateAddLosses(b, s.Losses)
		SpacePiratesArena.SPASeatStateAddAiCommanderId(b, int32(s.AICommanderID))
		SpacePiratesArena.SPASeatStateAddSeriesWins(b, s.SeriesWins)
		SpacePiratesArena.SPASeatStateAddCharacterId(b, int32(s.CharacterID))
		SpacePiratesArena.SPASeatStateAddAnchorPos(
			b,
			SpacePiratesArena.CreateVec2(b, float32(anchorPos.X), float32(anchorPos.Y)),
		)
		SpacePiratesArena.SPASeatStateAddAnchorAvailable(b, seatMask[i])
		SpacePiratesArena.SPASeatStateAddBaseVisualPreset(b, basePresetOff)
		SpacePiratesArena.SPASeatStateAddFlagshipNavMode(b, s.FlagshipNavMode)
		seatReady := s.IsReady
		if s.Occupied && s.Kind == SpacePiratesArena.SeatKindAI {
			seatReady = true
		}
		SpacePiratesArena.SPASeatStateAddIsReady(b, seatReady)
		SpacePiratesArena.SPASeatStateAddFlagshipAlive(b, s.FlagshipAlive)
		if s.Occupied && s.PlayerID > 0 {
			seatCos := db.ResolvePlayerCosmeticLoadout(s.PlayerID, db.DefaultCosmeticLoadoutUnitKey)
			if seatCos.SkinWireID != 0 {
				SpacePiratesArena.SPASeatStateAddCosmeticSkinId(b, seatCos.SkinWireID)
			}
			if seatCos.LiveryWireID != 0 {
				SpacePiratesArena.SPASeatStateAddCosmeticLiveryId(b, seatCos.LiveryWireID)
			}
			if seatCos.TrailWireID != 0 {
				SpacePiratesArena.SPASeatStateAddCosmeticTrailId(b, seatCos.TrailWireID)
			}
			if seatCos.ShieldWireID != 0 {
				SpacePiratesArena.SPASeatStateAddCosmeticShieldId(b, seatCos.ShieldWireID)
			}
		}
		if s.Occupied && (s.FlagshipPilotID > 0 || s.AICommanderID > 0) {
			if seatKitWireID := db.ResolveFleetUnitCosmeticKitWireID(s.FlagshipPilotID, 0, s.AICommanderID); seatKitWireID != 0 {
				SpacePiratesArena.SPASeatStateAddCosmeticKitId(b, seatKitWireID)
			}
		}
		if s.Occupied && s.FlagshipPilotID > 0 {
			SpacePiratesArena.SPASeatStateAddFlagshipPilotId(b, int32(s.FlagshipPilotID))
		}
		if s.TeamID > 0 {
			SpacePiratesArena.SPASeatStateAddTeamId(b, s.TeamID)
		}
		if duelSlotsVec != 0 {
			SpacePiratesArena.SPASeatStateAddDuelSlots(b, duelSlotsVec)
		}
		c.seatOffsets[i] = SpacePiratesArena.SPASeatStateEnd(b)
	}

	SpacePiratesArena.SPAServerStateStartSeatsVector(b, MaxSeats)
	for i := MaxSeats - 1; i >= 0; i-- {
		b.PrependUOffsetT(c.seatOffsets[i])
	}
	seatsVec := b.EndVector(MaxSeats)

	// 5. Floating Arena Events & Comms Events
	eventsVec, commsVec := c.encodeEventsAndComms(b, snap.Events, snap.CommsEvents)
	beamsVec := c.encodeCompactBeams(b, snap.Beams)
	fieldsVec := c.encodeCompactFields(b, snap.World)
	fxEventsVec := c.encodeCombatFxEvents(b, snap.FxEvents)
	practiceTelOff := c.encodePracticeTelemetry(b, snap.PracticeTelemetry)

	// 5c. Unit Type String Table (data-driven mapping for compact Delta unit_type_idx)
	var unitTypeTableVec flatbuffers.UOffsetT
	if len(snap.UnitTypeTable) > 0 {
		c.unitTypeOffsets = c.unitTypeOffsets[:0]
		for _, ut := range snap.UnitTypeTable {
			c.unitTypeOffsets = append(c.unitTypeOffsets, b.CreateString(ut))
		}
		SpacePiratesArena.SPAServerStateStartUnitTypeTableVector(b, len(c.unitTypeOffsets))
		for i := len(c.unitTypeOffsets) - 1; i >= 0; i-- {
			b.PrependUOffsetT(c.unitTypeOffsets[i])
		}
		unitTypeTableVec = b.EndVector(len(c.unitTypeOffsets))
	}

	// 6. Root SPAServerState (Full Sync)
	roomIDOff := b.CreateString(snap.RoomID)
	modeOff := b.CreateString(snap.MatchMode)
	var bgmTrackOff flatbuffers.UOffsetT
	if snap.BGMTrack != "" {
		bgmTrackOff = b.CreateString(snap.BGMTrack)
	}
	var gameModeKeyOff flatbuffers.UOffsetT
	if snap.GameModeKey != "" {
		gameModeKeyOff = b.CreateString(snap.GameModeKey)
	}

	SpacePiratesArena.SPAServerStateStart(b)
	SpacePiratesArena.SPAServerStateAddSnapshotKind(b, SpacePiratesArena.SnapshotKindFull)
	SpacePiratesArena.SPAServerStateAddTick(b, snap.Tick)
	SpacePiratesArena.SPAServerStateAddRoomId(b, roomIDOff)
	SpacePiratesArena.SPAServerStateAddMatchMode(b, modeOff)
	SpacePiratesArena.SPAServerStateAddPhase(b, snap.Phase)
	SpacePiratesArena.SPAServerStateAddCountdownTicks(b, snap.CountdownTicks)
	SpacePiratesArena.SPAServerStateAddElapsedTicks(b, snap.ElapsedTicks)
	SpacePiratesArena.SPAServerStateAddWinnerSeatIndex(b, snap.WinnerSeatIndex)
	SpacePiratesArena.SPAServerStateAddWinReason(b, snap.WinReason)
	if snap.WinnerTeamID > 0 {
		SpacePiratesArena.SPAServerStateAddWinnerTeamId(b, snap.WinnerTeamID)
	}
	SpacePiratesArena.SPAServerStateAddArenaWidth(b, arenaW)
	SpacePiratesArena.SPAServerStateAddArenaHeight(b, arenaH)
	SpacePiratesArena.SPAServerStateAddMaxResourceMeter(b, snap.MaxResourceMeter)
	SpacePiratesArena.SPAServerStateAddMaxActiveUnitsPerSeat(b, snap.MaxActiveUnitsPerSeat)
	SpacePiratesArena.SPAServerStateAddUnits(b, unitsVec)
	SpacePiratesArena.SPAServerStateAddProjectiles(b, projsVec)
	if dropsVec != 0 {
		SpacePiratesArena.SPAServerStateAddCargoDrops(b, dropsVec)
	}
	SpacePiratesArena.SPAServerStateAddSeats(b, seatsVec)
	if eventsVec != 0 {
		SpacePiratesArena.SPAServerStateAddEvents(b, eventsVec)
	}
	SpacePiratesArena.SPAServerStateAddEnvObjects(b, envObjsVec)
	SpacePiratesArena.SPAServerStateAddMapId(b, int32(snap.MapID))
	SpacePiratesArena.SPAServerStateAddMatchTimeRemainingSec(b, snap.MatchTimeRemainingSec)
	SpacePiratesArena.SPAServerStateAddHostSeatIndex(b, snap.HostSeatIndex)
	SpacePiratesArena.SPAServerStateAddRoundNumber(b, snap.RoundNumber)
	SpacePiratesArena.SPAServerStateAddAllowInstantRematch(b, snap.AllowInstantRematch)
	SpacePiratesArena.SPAServerStateAddCornerBaseMargin(b, snap.CornerBaseMargin)
	if commsVec != 0 {
		SpacePiratesArena.SPAServerStateAddCommsEvents(b, commsVec)
	}
	SpacePiratesArena.SPAServerStateAddCampaignMissionId(b, int32(snap.CampaignMissionID))
	SpacePiratesArena.SPAServerStateAddSkirmishMode(b, snap.SkirmishMode)
	if unitTypeTableVec != 0 {
		SpacePiratesArena.SPAServerStateAddUnitTypeTable(b, unitTypeTableVec)
	}
	if bgmTrackOff != 0 {
		SpacePiratesArena.SPAServerStateAddBgmTrack(b, bgmTrackOff)
	}
	if snap.ReadyCountdownSec > 0 {
		SpacePiratesArena.SPAServerStateAddReadyCountdownSec(b, snap.ReadyCountdownSec)
	}
	if gameModeKeyOff != 0 {
		SpacePiratesArena.SPAServerStateAddGameModeKey(b, gameModeKeyOff)
	}
	if snap.HostPlayerID > 0 {
		SpacePiratesArena.SPAServerStateAddHostPlayerId(b, int32(snap.HostPlayerID))
	}
	SpacePiratesArena.SPAServerStateAddRoomOpen(b, snap.RoomOpen)
	if snap.WinnerTeamID > 0 {
		SpacePiratesArena.SPAServerStateAddWinnerTeamId(b, snap.WinnerTeamID)
	}
	if practiceTelOff != 0 {
		SpacePiratesArena.SPAServerStateAddPracticeTelemetry(b, practiceTelOff)
	}
	if beamsVec != 0 {
		SpacePiratesArena.SPAServerStateAddBeams(b, beamsVec)
	}
	if fieldsVec != 0 {
		SpacePiratesArena.SPAServerStateAddFields(b, fieldsVec)
	}
	if fxEventsVec != 0 {
		SpacePiratesArena.SPAServerStateAddFxEvents(b, fxEventsVec)
	}
	root := SpacePiratesArena.SPAServerStateEnd(b)
	b.Finish(root)

	raw := b.FinishedBytes()
	out := make([]byte, len(raw))
	copy(out, raw)
	return out
}

func (c *Codec) encodeCombatFxEvents(b *flatbuffers.Builder, fx []CombatFxEvent) flatbuffers.UOffsetT {
	n := len(fx)
	if n == 0 {
		return 0
	}
	if n > MaxBroadcastFxEvents {
		n = MaxBroadcastFxEvents
	}
	SpacePiratesArena.SPAServerStateStartFxEventsVector(b, n)
	for i := n - 1; i >= 0; i-- {
		ev := fx[i]
		SpacePiratesArena.CreateSPACombatFxEvent(
			b,
			ev.FxKind,
			ev.SeatIndex,
			ev.CosmeticKitWireID,
			float32(ev.Pos.X),
			float32(ev.Pos.Y),
			float32(ev.Aux.X),
			float32(ev.Aux.Y),
		)
	}
	return b.EndVector(n)
}

func (c *Codec) encodePracticeTelemetry(b *flatbuffers.Builder, pt *PracticeTelemetrySnapshot) flatbuffers.UOffsetT {
	if pt == nil {
		return 0
	}
	var docOff flatbuffers.UOffsetT
	if pt.ActiveSquadDoctrine != "" {
		docOff = b.CreateString(pt.ActiveSquadDoctrine)
	}
	var slotVec flatbuffers.UOffsetT
	if pt.SquadSlotCount > 0 {
		n := pt.SquadSlotCount
		if n > len(pt.SquadSlotEntityIDs) {
			n = len(pt.SquadSlotEntityIDs)
		}
		SpacePiratesArena.PracticeTelemetryDeltaStartSquadSlotEntityIdsVector(b, n)
		for i := n - 1; i >= 0; i-- {
			b.PrependUint32(pt.SquadSlotEntityIDs[i])
		}
		slotVec = b.EndVector(n)
	}
	SpacePiratesArena.PracticeTelemetryDeltaStart(b)
	SpacePiratesArena.PracticeTelemetryDeltaAddDpsDealt(b, pt.DPSDealt)
	SpacePiratesArena.PracticeTelemetryDeltaAddDpsTaken(b, pt.DPSTaken)
	SpacePiratesArena.PracticeTelemetryDeltaAddHitAccuracyPct(b, pt.HitAccuracyPct)
	SpacePiratesArena.PracticeTelemetryDeltaAddLastTtkMs(b, pt.LastTTKMs)
	SpacePiratesArena.PracticeTelemetryDeltaAddActiveEnemyCount(b, pt.ActiveEnemyCount)
	SpacePiratesArena.PracticeTelemetryDeltaAddWaveLoopCountdownMs(b, pt.WaveLoopCountdownMs)
	SpacePiratesArena.PracticeTelemetryDeltaAddDeployScope(b, pt.DeployScope)
	SpacePiratesArena.PracticeTelemetryDeltaAddSurvivalMode(b, pt.SurvivalMode)
	SpacePiratesArena.PracticeTelemetryDeltaAddSurvivalScope(b, pt.SurvivalScope)
	SpacePiratesArena.PracticeTelemetryDeltaAddInfAmmo(b, pt.InfAmmo)
	SpacePiratesArena.PracticeTelemetryDeltaAddAiFrozen(b, pt.AIFrozen)
	SpacePiratesArena.PracticeTelemetryDeltaAddWaveLoopEnabled(b, pt.WaveLoopEnabled)
	SpacePiratesArena.PracticeTelemetryDeltaAddDeployCapUncapped(b, pt.DeployCapUncapped)
	SpacePiratesArena.PracticeTelemetryDeltaAddEnforceChainOfCommand(b, pt.EnforceChainOfCommand)
	SpacePiratesArena.PracticeTelemetryDeltaAddControlledEntityId(b, pt.ControlledEntityID)
	if docOff != 0 {
		SpacePiratesArena.PracticeTelemetryDeltaAddActiveSquadDoctrine(b, docOff)
	}
	if slotVec != 0 {
		SpacePiratesArena.PracticeTelemetryDeltaAddSquadSlotEntityIds(b, slotVec)
	}
	SpacePiratesArena.PracticeTelemetryDeltaAddGuestSurvivalMode(b, pt.GuestSurvivalMode)
	return SpacePiratesArena.PracticeTelemetryDeltaEnd(b)
}

func decodePracticeRoomConfig(fb *SpacePiratesArena.PracticeRoomConfig) *PracticeRoomConfig {
	if fb == nil {
		return nil
	}
	cfg := &PracticeRoomConfig{
		MapID:                 string(fb.MapId()),
		DeployScope:           fb.DeployScope(),
		SoloUnitTemplateID:    string(fb.SoloUnitTemplateId()),
		SoloPilotID:           string(fb.SoloPilotId()),
		FleetPresetID:         string(fb.FleetPresetId()),
		InitialControlSlotIdx: fb.InitialControlSlotIdx(),
		EnforceChainOfCommand: fb.EnforceChainOfCommand(),
	}
	slotLen := fb.SquadSlotsLength()
	if slotLen > 5 {
		slotLen = 5
	}
	if slotLen > 0 {
		cfg.SquadSlots = make([]PracticeSlotSpec, 0, slotLen)
		var slotFB SpacePiratesArena.PracticeSlotSpec
		for i := 0; i < slotLen; i++ {
			if fb.SquadSlots(&slotFB, i) {
				cfg.SquadSlots = append(cfg.SquadSlots, PracticeSlotSpec{
					UnitTemplateID: string(slotFB.UnitTemplateId()),
					PilotID:        string(slotFB.PilotId()),
					SlotIndex:      slotFB.SlotIndex(),
				})
			}
		}
	}
	return cfg
}

// DecodeClientAction safely decodes an upstream SPAClientAction FlatBuffers payload.
func DecodeClientAction(payload []byte) (DecodedClientAction, error) {
	if len(payload) < 8 {
		return DecodedClientAction{}, fmt.Errorf("%w: payload too short (%d bytes)", ErrInvalidActionPayload, len(payload))
	}

	var decoded DecodedClientAction
	var parseErr error

	func() {
		defer func() {
			if r := recover(); r != nil {
				parseErr = fmt.Errorf("%w: %v", ErrInvalidActionPayload, r)
			}
		}()

		msg := SpacePiratesArena.GetRootAsSPAClientAction(payload, 0)
		act := msg.Action()
		switch act {
		case SpacePiratesArena.ClientActionTypeJoinSeat,
			SpacePiratesArena.ClientActionTypeLeaveSeat,
			SpacePiratesArena.ClientActionTypeConfigureSeat,
			SpacePiratesArena.ClientActionTypeSelectLoadout,
			SpacePiratesArena.ClientActionTypeStartMatch,
			SpacePiratesArena.ClientActionTypeDeployUnit,
			SpacePiratesArena.ClientActionTypeDeploySquad,
			SpacePiratesArena.ClientActionTypeDeployBattalion,
			SpacePiratesArena.ClientActionTypeResetMatch,
			SpacePiratesArena.ClientActionTypeSetMap,
			SpacePiratesArena.ClientActionTypeRematch,
			SpacePiratesArena.ClientActionTypeSetSkirmishMode,
			SpacePiratesArena.ClientActionTypeSetFlagshipNav,
			SpacePiratesArena.ClientActionTypeSyncAck,
			SpacePiratesArena.ClientActionTypeSetBgmTrack,
			SpacePiratesArena.ClientActionTypeSetReady,
			SpacePiratesArena.ClientActionTypeStartReadyTimer,
			SpacePiratesArena.ClientActionTypeSetGameMode,
			SpacePiratesArena.ClientActionTypeCloseRoom,
			SpacePiratesArena.ClientActionTypeSetRoomOpen,
			SpacePiratesArena.ClientActionTypeSetFlagshipInput,
			SpacePiratesArena.ClientActionTypeSetSeatTeam,
			SpacePiratesArena.ClientActionTypePracticeInit,
			SpacePiratesArena.ClientActionTypePracticeCommand,
			SpacePiratesArena.ClientActionTypeSetLobbyDuelLoadout:
		default:
			parseErr = fmt.Errorf("%w: %d", ErrUnknownClientAction, act)
			return
		}

		decoded = DecodedClientAction{
			Action:          act,
			PlayerID:        int(msg.PlayerId()),
			SeatIndex:       msg.SeatIndex(),
			SeatKind:        msg.SeatKind(),
			AIDifficulty:    msg.AiDifficulty(),
			AIPresetKey:     string(msg.AiPresetKey()),
			LoadoutSlot:     msg.LoadoutSlot(),
			UnitType:        string(msg.UnitType()),
			CompID:          msg.CompId(),
			MapID:           int(msg.MapId()),
			AICommanderID:   int(msg.AiCommanderId()),
			CharacterID:     int(msg.CharacterId()),
			SkirmishMode:    msg.SkirmishMode(),
			FlagshipNavMode: msg.FlagshipNavMode(),
			AckTick:         msg.AckTick(),
			BGMTrack:        string(msg.BgmTrack()),
			Ready:           msg.Ready(),
			GameModeKey:     string(msg.GameModeKey()),
			RoomOpen:        msg.RoomOpen(),
			MoveForward:     msg.MoveForward(),
			MoveStrafe:      msg.MoveStrafe(),
			AimX:            msg.AimX(),
			AimY:            msg.AimY(),
			ManualFire:      msg.ManualFire(),
			HasAim:          msg.HasAim(),
			TeamID:          msg.TeamId(),
		}

		if fbCfg := msg.PracticeConfig(nil); fbCfg != nil {
			decoded.PracticeConfig = decodePracticeRoomConfig(fbCfg)
		}
		if fbCmd := msg.PracticeCommand(nil); fbCmd != nil {
			cmd := &PracticeCommand{
				Action:        fbCmd.Action(),
				SurvivalMode:  fbCmd.SurvivalMode(),
				SurvivalScope: fbCmd.SurvivalScope(),
				FlagValue:     fbCmd.FlagValue(),
				TargetEntity:  fbCmd.TargetEntityId(),
				Doctrine:      string(fbCmd.Doctrine()),
			}
			if fbWave := fbCmd.Wave(nil); fbWave != nil {
				cmd.Wave = &PracticeWaveSpec{
					PresetID:       string(fbWave.PresetId()),
					UnitTemplateID: string(fbWave.UnitTemplateId()),
					Count:          fbWave.Count(),
					SpawnPattern:   fbWave.SpawnPattern(),
					AIState:        fbWave.AiState(),
					SpawnX:         fbWave.SpawnX(),
					SpawnY:         fbWave.SpawnY(),
				}
			}
			if fbRC := fbCmd.RoomConfig(nil); fbRC != nil {
				cmd.RoomConfig = decodePracticeRoomConfig(fbRC)
			}
			decoded.PracticeCmd = cmd
		}
		if slotLen := msg.DuelSlotsLength(); slotLen > 0 {
			if slotLen > 5 {
				slotLen = 5
			}
			decoded.DuelSlots = make([]practice.SlotSpec, 0, slotLen)
			var slotFB SpacePiratesArena.PracticeSlotSpec
			for i := 0; i < slotLen; i++ {
				if msg.DuelSlots(&slotFB, i) {
					decoded.DuelSlots = append(decoded.DuelSlots, practice.SlotSpec{
						UnitTemplateID: string(slotFB.UnitTemplateId()),
						PilotID:        string(slotFB.PilotId()),
						SlotIndex:      slotFB.SlotIndex(),
					})
				}
			}
		}
	}()

	return decoded, parseErr
}

func envObjectTypeToFB(t string) SpacePiratesArena.EnvObjectType {
	switch t {
	case "major_world":
		return SpacePiratesArena.EnvObjectTypeMajorWorld
	case "mineral_planetoid":
		return SpacePiratesArena.EnvObjectTypeMineralPlanetoid
	case "gas_giant":
		return SpacePiratesArena.EnvObjectTypeGasGiant
	case "nebula_field":
		return SpacePiratesArena.EnvObjectTypeNebulaField
	case "singularity_rift":
		return SpacePiratesArena.EnvObjectTypeSingularityRift
	case "moon":
		return SpacePiratesArena.EnvObjectTypeMoon
	case "asteroid_belt":
		return SpacePiratesArena.EnvObjectTypeAsteroidBelt
	case "asteroid_cluster":
		return SpacePiratesArena.EnvObjectTypeAsteroidCluster
	case "comet":
		return SpacePiratesArena.EnvObjectTypeComet
	default:
		return SpacePiratesArena.EnvObjectTypeUnknown
	}
}

func envComponentKindToFB(k string) SpacePiratesArena.EnvComponentKind {
	switch k {
	case "solid_rock":
		return SpacePiratesArena.EnvComponentKindSolidRock
	case "resource_node":
		return SpacePiratesArena.EnvComponentKindResourceNode
	case "solid_core":
		return SpacePiratesArena.EnvComponentKindSolidCore
	case "cave_mouth":
		return SpacePiratesArena.EnvComponentKindCaveMouth
	case "crater_node":
		return SpacePiratesArena.EnvComponentKindCraterNode
	case "gas_core":
		return SpacePiratesArena.EnvComponentKindGasCore
	case "gas_deep":
		return SpacePiratesArena.EnvComponentKindGasDeep
	case "gas_outer":
		return SpacePiratesArena.EnvComponentKindGasOuter
	case "nebula_blob":
		return SpacePiratesArena.EnvComponentKindNebulaBlob
	case "rift_core":
		return SpacePiratesArena.EnvComponentKindRiftCore
	case "rift_field":
		return SpacePiratesArena.EnvComponentKindRiftField
	case "comet_core":
		return SpacePiratesArena.EnvComponentKindCometCore
	default:
		return SpacePiratesArena.EnvComponentKindSolidRock
	}
}
