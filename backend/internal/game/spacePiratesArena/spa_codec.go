package spacePiratesArena

import (
	"errors"
	"fmt"

	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"

	flatbuffers "github.com/google/flatbuffers/go"
)

var (
	ErrInvalidActionPayload = errors.New("invalid Space Pirate's Arena FlatBuffers action payload")
	ErrUnknownClientAction  = errors.New("unknown Space Pirate's Arena client action type")
)

// ServerStateSnapshot holds the per-tick room state serialized into SPAServerState.
type ServerStateSnapshot struct {
	Tick                  uint64
	RoomID                string
	MatchMode             string
	Phase                 SpacePiratesArena.MatchPhase
	CountdownTicks        uint16
	ElapsedTicks          uint64
	WinnerSeatIndex       int8
	WinReason             SpacePiratesArena.WinReason
	MaxResourceMeter      int32
	MaxActiveUnitsPerSeat uint16
	MapID                 int
	MatchTimeRemainingSec float32
	HostSeatIndex         int8
	RoundNumber           uint16
	AllowInstantRematch   bool
	CornerBaseMargin      float32
	World                 *WorldState
	Units                 map[string]*Unit
	Projectiles           []*Projectile
	Seats                 [MaxSeats]Seat
	Events                []ArenaEvent
	CommsEvents           []CommsEvent
	CampaignMissionID     int
	SkirmishMode          SpacePiratesArena.SkirmishMode
}

// DecodedClientAction is the parsed Go representation of an upstream SPAClientAction message.
type DecodedClientAction struct {
	Action        SpacePiratesArena.ClientActionType
	PlayerID      int
	SeatIndex     int8
	SeatKind      SpacePiratesArena.SeatKind
	AIDifficulty  SpacePiratesArena.AIDifficulty
	AIPresetKey   string
	LoadoutSlot   uint8
	UnitType      string
	CompID        uint8
	MapID         int
	AICommanderID int
	CharacterID     int
	SkirmishMode    SpacePiratesArena.SkirmishMode
	FlagshipNavMode SpacePiratesArena.FlagshipNavMode
}

// Codec reuses a FlatBuffers builder and scratch offset slices to keep 60Hz encoding low-allocation.
type Codec struct {
	builder        *flatbuffers.Builder
	unitOffsets    []flatbuffers.UOffsetT
	projOffsets    []flatbuffers.UOffsetT
	cryoOffsets    []flatbuffers.UOffsetT
	dropOffsets    []flatbuffers.UOffsetT
	envObjOffsets  []flatbuffers.UOffsetT
	envCompOffsets []flatbuffers.UOffsetT
	seatOffsets    [MaxSeats]flatbuffers.UOffsetT
	eventOffsets   []flatbuffers.UOffsetT
	commsOffsets   []flatbuffers.UOffsetT
}

func NewCodec() *Codec {
	return &Codec{
		builder:        flatbuffers.NewBuilder(16384),
		unitOffsets:    make([]flatbuffers.UOffsetT, 0, 128),
		projOffsets:    make([]flatbuffers.UOffsetT, 0, 192),
		cryoOffsets:    make([]flatbuffers.UOffsetT, 0, 16),
		dropOffsets:    make([]flatbuffers.UOffsetT, 0, 24),
		envObjOffsets:  make([]flatbuffers.UOffsetT, 0, 16),
		envCompOffsets: make([]flatbuffers.UOffsetT, 0, 16),
		eventOffsets:   make([]flatbuffers.UOffsetT, 0, 16),
		commsOffsets:   make([]flatbuffers.UOffsetT, 0, 8),
	}
}

// EncodeServerState serializes a tick snapshot into a standalone binary SPAServerState payload.
func (c *Codec) EncodeServerState(snap ServerStateSnapshot) []byte {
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

	for _, u := range snap.Units {
		if u == nil || u.IsDestroyed {
			continue
		}
		if u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
			if u.IsBase {
				baseShield[u.SeatIndex] = float32(u.UnifiedShield)
				baseShieldMax[u.SeatIndex] = float32(u.ShieldBase)
				baseHull[u.SeatIndex] = float32(u.UnifiedHull)
				baseHullMax[u.SeatIndex] = float32(u.HullBase)
			} else {
				activeCounts[u.SeatIndex]++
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
		SpacePiratesArena.SPAUnitAddIsSquadLeader(b, u.IsSquadLeader)
		SpacePiratesArena.SPAUnitAddSquadId(b, u.SquadID)
		SpacePiratesArena.SPAUnitAddBattalionId(b, u.BattalionID)
		SpacePiratesArena.SPAUnitAddAiState(b, aiStateOff)
		SpacePiratesArena.SPAUnitAddResourceType(b, u.ResourceType)
		SpacePiratesArena.SPAUnitAddCargoHeld(b, u.CargoHeld)
		SpacePiratesArena.SPAUnitAddCargoCapacity(b, u.CargoCapacity)
		SpacePiratesArena.SPAUnitAddCarryingStolen(b, u.CarryingStolen)
		SpacePiratesArena.SPAUnitAddVisualPreset(b, visualPresetOff)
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
		c.projOffsets = append(c.projOffsets, SpacePiratesArena.SPAProjectileEnd(b))
	}

	SpacePiratesArena.SPAServerStateStartProjectilesVector(b, len(c.projOffsets))
	for i := len(c.projOffsets) - 1; i >= 0; i-- {
		b.PrependUOffsetT(c.projOffsets[i])
	}
	projsVec := b.EndVector(len(c.projOffsets))

	// 3. Cryo Clouds & Stealable Cargo Drops & Dynamic Env Objects
	c.cryoOffsets = c.cryoOffsets[:0]
	c.dropOffsets = c.dropOffsets[:0]
	c.envObjOffsets = c.envObjOffsets[:0]

	var arenaW, arenaH float32 = 3200.0, 1800.0
	if snap.World != nil {
		arenaW = float32(snap.World.ArenaWidth)
		arenaH = float32(snap.World.ArenaHeight)

		for _, cl := range snap.World.CryoClouds {
			if cl == nil || cl.RemainingTicks == 0 {
				continue
			}
			ownerOff := b.CreateString(cl.OwnerID)
			SpacePiratesArena.SPACryoCloudStart(b)
			SpacePiratesArena.SPACryoCloudAddId(b, cl.ID)
			SpacePiratesArena.SPACryoCloudAddOwnerId(b, ownerOff)
			SpacePiratesArena.SPACryoCloudAddSeatIndex(b, cl.SeatIndex)
			SpacePiratesArena.SPACryoCloudAddPos(b, SpacePiratesArena.CreateVec2(b, float32(cl.Pos.X), float32(cl.Pos.Y)))
			SpacePiratesArena.SPACryoCloudAddRadius(b, float32(cl.Radius))
			SpacePiratesArena.SPACryoCloudAddRemainingTicks(b, cl.RemainingTicks)
			SpacePiratesArena.SPACryoCloudAddMaxTicks(b, cl.MaxTicks)
			c.cryoOffsets = append(c.cryoOffsets, SpacePiratesArena.SPACryoCloudEnd(b))
		}

		for _, dr := range snap.World.CargoDrops {
			if dr == nil || dr.Amount <= 0 || dr.RemainingTicks == 0 {
				continue
			}
			SpacePiratesArena.SPACargoDropStart(b)
			SpacePiratesArena.SPACargoDropAddId(b, dr.ID)
			SpacePiratesArena.SPACargoDropAddPos(b, SpacePiratesArena.CreateVec2(b, float32(dr.Pos.X), float32(dr.Pos.Y)))
			SpacePiratesArena.SPACargoDropAddAmount(b, dr.Amount)
			SpacePiratesArena.SPACargoDropAddResourceType(b, dr.ResourceType)
			SpacePiratesArena.SPACargoDropAddOriginalSeatIndex(b, dr.OriginalSeatIndex)
			SpacePiratesArena.SPACargoDropAddRemainingTicks(b, dr.RemainingTicks)
			SpacePiratesArena.SPACargoDropAddMaxTicks(b, dr.MaxTicks)
			c.dropOffsets = append(c.dropOffsets, SpacePiratesArena.SPACargoDropEnd(b))
		}

		if snap.World.Env != nil {
			for _, obj := range snap.World.Env.Objects {
				if obj == nil {
					continue
				}
				c.envCompOffsets = c.envCompOffsets[:0]
				for i := range obj.Components {
					comp := obj.Components[i]
					colorOff := b.CreateString(comp.ColorHex)
					SpacePiratesArena.SPAEnvComponentStart(b)
					SpacePiratesArena.SPAEnvComponentAddId(b, comp.ID)
					SpacePiratesArena.SPAEnvComponentAddKind(b, SpacePiratesArena.EnvComponentKind(comp.KindCode))
					SpacePiratesArena.SPAEnvComponentAddPos(b, SpacePiratesArena.CreateVec2(b, float32(comp.Pos.X), float32(comp.Pos.Y)))
					SpacePiratesArena.SPAEnvComponentAddVel(b, SpacePiratesArena.CreateVec2(b, float32(comp.Vel.X), float32(comp.Vel.Y)))
					SpacePiratesArena.SPAEnvComponentAddRadius(b, float32(comp.Radius))
					SpacePiratesArena.SPAEnvComponentAddInnerRadius(b, float32(comp.InnerRadius))
					SpacePiratesArena.SPAEnvComponentAddIsNode(b, comp.IsNode)
					SpacePiratesArena.SPAEnvComponentAddResourceType(b, SpacePiratesArena.ResourceType(comp.ResourceEnumCode))
					SpacePiratesArena.SPAEnvComponentAddColorHex(b, colorOff)
					c.envCompOffsets = append(c.envCompOffsets, SpacePiratesArena.SPAEnvComponentEnd(b))
				}

				SpacePiratesArena.SPAEnvObjectStartComponentsVector(b, len(c.envCompOffsets))
				for i := len(c.envCompOffsets) - 1; i >= 0; i-- {
					b.PrependUOffsetT(c.envCompOffsets[i])
				}
				compVec := b.EndVector(len(c.envCompOffsets))

				SpacePiratesArena.SPAEnvObjectStart(b)
				SpacePiratesArena.SPAEnvObjectAddId(b, obj.ID)
				SpacePiratesArena.SPAEnvObjectAddBlueprintId(b, int32(obj.BlueprintID))
				SpacePiratesArena.SPAEnvObjectAddObjectType(b, SpacePiratesArena.EnvObjectType(obj.ObjectTypeCode))
				SpacePiratesArena.SPAEnvObjectAddPos(b, SpacePiratesArena.CreateVec2(b, float32(obj.Center.X), float32(obj.Center.Y)))
				SpacePiratesArena.SPAEnvObjectAddVel(b, SpacePiratesArena.CreateVec2(b, float32(obj.Vel.X), float32(obj.Vel.Y)))
				SpacePiratesArena.SPAEnvObjectAddAngle(b, float32(obj.Angle))
				SpacePiratesArena.SPAEnvObjectAddBoundingRadius(b, float32(obj.BoundingRadius))
				SpacePiratesArena.SPAEnvObjectAddParentObjectId(b, obj.ParentObjectID)
				SpacePiratesArena.SPAEnvObjectAddOrbitRadius(b, float32(obj.OrbitRadius))
				SpacePiratesArena.SPAEnvObjectAddComponents(b, compVec)
				c.envObjOffsets = append(c.envObjOffsets, SpacePiratesArena.SPAEnvObjectEnd(b))
			}
		}
	}

	SpacePiratesArena.SPAServerStateStartCryoCloudsVector(b, len(c.cryoOffsets))
	for i := len(c.cryoOffsets) - 1; i >= 0; i-- {
		b.PrependUOffsetT(c.cryoOffsets[i])
	}
	cryoVec := b.EndVector(len(c.cryoOffsets))

	SpacePiratesArena.SPAServerStateStartCargoDropsVector(b, len(c.dropOffsets))
	for i := len(c.dropOffsets) - 1; i >= 0; i-- {
		b.PrependUOffsetT(c.dropOffsets[i])
	}
	dropsVec := b.EndVector(len(c.dropOffsets))

	SpacePiratesArena.SPAServerStateStartEnvObjectsVector(b, len(c.envObjOffsets))
	for i := len(c.envObjOffsets) - 1; i >= 0; i-- {
		b.PrependUOffsetT(c.envObjOffsets[i])
	}
	envObjsVec := b.EndVector(len(c.envObjOffsets))

	// 4. Seats (authoritative map-driven anchor coordinates & seat availability)
	anchors := snap.World.ResolveSeatAnchors(float64(snap.CornerBaseMargin))
	if snap.World == nil {
		anchors = DefaultWidescreenCornerAnchors(float64(arenaW), float64(arenaH), float64(snap.CornerBaseMargin))
	}
	seatMask := snap.World.AvailableSeatMask()
	for i := 0; i < MaxSeats; i++ {
		s := snap.Seats[i]
		userOff := b.CreateString(s.Username)
		presetOff := b.CreateString(s.AIPresetKey)
		loadoutOff := b.CreateString(s.Loadout.Name)
		basePresetOff := b.CreateString(snap.World.SeatVisualPreset(int8(i)))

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
			SpacePiratesArena.CreateVec2(b, float32(anchors[i].X), float32(anchors[i].Y)),
		)
		SpacePiratesArena.SPASeatStateAddAnchorAvailable(b, seatMask[i])
		SpacePiratesArena.SPASeatStateAddBaseVisualPreset(b, basePresetOff)
		SpacePiratesArena.SPASeatStateAddFlagshipNavMode(b, s.FlagshipNavMode)
		c.seatOffsets[i] = SpacePiratesArena.SPASeatStateEnd(b)
	}

	SpacePiratesArena.SPAServerStateStartSeatsVector(b, MaxSeats)
	for i := MaxSeats - 1; i >= 0; i-- {
		b.PrependUOffsetT(c.seatOffsets[i])
	}
	seatsVec := b.EndVector(MaxSeats)

	// 5. Floating Arena Events
	c.eventOffsets = c.eventOffsets[:0]
	for _, ev := range snap.Events {
		labelOff := b.CreateString(ev.Label)
		SpacePiratesArena.SPAArenaEventStart(b)
		SpacePiratesArena.SPAArenaEventAddEventId(b, ev.EventID)
		SpacePiratesArena.SPAArenaEventAddKind(b, ev.Kind)
		SpacePiratesArena.SPAArenaEventAddSeatIndex(b, ev.SeatIndex)
		SpacePiratesArena.SPAArenaEventAddTargetSeatIndex(b, ev.TargetSeatIndex)
		SpacePiratesArena.SPAArenaEventAddPos(b, SpacePiratesArena.CreateVec2(b, float32(ev.Pos.X), float32(ev.Pos.Y)))
		SpacePiratesArena.SPAArenaEventAddAmount(b, ev.Amount)
		SpacePiratesArena.SPAArenaEventAddResourceType(b, ev.ResourceType)
		SpacePiratesArena.SPAArenaEventAddLabel(b, labelOff)
		c.eventOffsets = append(c.eventOffsets, SpacePiratesArena.SPAArenaEventEnd(b))
	}

	SpacePiratesArena.SPAServerStateStartEventsVector(b, len(c.eventOffsets))
	for i := len(c.eventOffsets) - 1; i >= 0; i-- {
		b.PrependUOffsetT(c.eventOffsets[i])
	}
	eventsVec := b.EndVector(len(c.eventOffsets))

	// 5b. Comms Events (Mid-Battle Narrative Barks)
	c.commsOffsets = c.commsOffsets[:0]
	for _, ce := range snap.CommsEvents {
		trigOff := b.CreateString(ce.TriggerKey)
		exprOff := b.CreateString(ce.ExpressionTag)
		textOff := b.CreateString(ce.DialogueText)
		audioOff := b.CreateString(ce.AudioPath)
		nameOff := b.CreateString(ce.CharacterName)
		frameOff := b.CreateString(ce.FrameStyle)
		portOff := b.CreateString(ce.PortraitPath)
		sideOff := b.CreateString(ce.Side)
		framingOff := b.CreateString(ce.FramingJSON)

		SpacePiratesArena.SPACommsEventStart(b)
		SpacePiratesArena.SPACommsEventAddEventId(b, ce.EventID)
		SpacePiratesArena.SPACommsEventAddTriggerKey(b, trigOff)
		SpacePiratesArena.SPACommsEventAddCharacterId(b, ce.CharacterID)
		SpacePiratesArena.SPACommsEventAddExpressionTag(b, exprOff)
		SpacePiratesArena.SPACommsEventAddDialogueText(b, textOff)
		SpacePiratesArena.SPACommsEventAddAudioPath(b, audioOff)
		SpacePiratesArena.SPACommsEventAddPriority(b, ce.Priority)
		SpacePiratesArena.SPACommsEventAddDurationMs(b, ce.DurationMs)
		SpacePiratesArena.SPACommsEventAddCharacterName(b, nameOff)
		SpacePiratesArena.SPACommsEventAddFrameStyle(b, frameOff)
		SpacePiratesArena.SPACommsEventAddPortraitPath(b, portOff)
		SpacePiratesArena.SPACommsEventAddSide(b, sideOff)
		SpacePiratesArena.SPACommsEventAddFramingJson(b, framingOff)
		c.commsOffsets = append(c.commsOffsets, SpacePiratesArena.SPACommsEventEnd(b))
	}

	SpacePiratesArena.SPAServerStateStartCommsEventsVector(b, len(c.commsOffsets))
	for i := len(c.commsOffsets) - 1; i >= 0; i-- {
		b.PrependUOffsetT(c.commsOffsets[i])
	}
	commsVec := b.EndVector(len(c.commsOffsets))

	// 6. Root SPAServerState
	roomIDOff := b.CreateString(snap.RoomID)
	modeOff := b.CreateString(snap.MatchMode)

	SpacePiratesArena.SPAServerStateStart(b)
	SpacePiratesArena.SPAServerStateAddTick(b, snap.Tick)
	SpacePiratesArena.SPAServerStateAddRoomId(b, roomIDOff)
	SpacePiratesArena.SPAServerStateAddMatchMode(b, modeOff)
	SpacePiratesArena.SPAServerStateAddPhase(b, snap.Phase)
	SpacePiratesArena.SPAServerStateAddCountdownTicks(b, snap.CountdownTicks)
	SpacePiratesArena.SPAServerStateAddElapsedTicks(b, snap.ElapsedTicks)
	SpacePiratesArena.SPAServerStateAddWinnerSeatIndex(b, snap.WinnerSeatIndex)
	SpacePiratesArena.SPAServerStateAddWinReason(b, snap.WinReason)
	SpacePiratesArena.SPAServerStateAddArenaWidth(b, arenaW)
	SpacePiratesArena.SPAServerStateAddArenaHeight(b, arenaH)
	SpacePiratesArena.SPAServerStateAddMaxResourceMeter(b, snap.MaxResourceMeter)
	SpacePiratesArena.SPAServerStateAddMaxActiveUnitsPerSeat(b, snap.MaxActiveUnitsPerSeat)
	SpacePiratesArena.SPAServerStateAddUnits(b, unitsVec)
	SpacePiratesArena.SPAServerStateAddProjectiles(b, projsVec)
	SpacePiratesArena.SPAServerStateAddCryoClouds(b, cryoVec)
	SpacePiratesArena.SPAServerStateAddCargoDrops(b, dropsVec)
	SpacePiratesArena.SPAServerStateAddSeats(b, seatsVec)
	SpacePiratesArena.SPAServerStateAddEvents(b, eventsVec)
	SpacePiratesArena.SPAServerStateAddEnvObjects(b, envObjsVec)
	SpacePiratesArena.SPAServerStateAddMapId(b, int32(snap.MapID))
	SpacePiratesArena.SPAServerStateAddMatchTimeRemainingSec(b, snap.MatchTimeRemainingSec)
	SpacePiratesArena.SPAServerStateAddHostSeatIndex(b, snap.HostSeatIndex)
	SpacePiratesArena.SPAServerStateAddRoundNumber(b, snap.RoundNumber)
	SpacePiratesArena.SPAServerStateAddAllowInstantRematch(b, snap.AllowInstantRematch)
	SpacePiratesArena.SPAServerStateAddCornerBaseMargin(b, snap.CornerBaseMargin)
	SpacePiratesArena.SPAServerStateAddCommsEvents(b, commsVec)
	SpacePiratesArena.SPAServerStateAddCampaignMissionId(b, int32(snap.CampaignMissionID))
	SpacePiratesArena.SPAServerStateAddSkirmishMode(b, snap.SkirmishMode)
	root := SpacePiratesArena.SPAServerStateEnd(b)
	b.Finish(root)

	raw := b.FinishedBytes()
	out := make([]byte, len(raw))
	copy(out, raw)
	return out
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
			SpacePiratesArena.ClientActionTypeSetFlagshipNav:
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
