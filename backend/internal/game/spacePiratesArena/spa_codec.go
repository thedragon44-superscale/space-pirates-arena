package spacePiratesArena

import (
	"errors"
	"math"
	"strconv"
	"strings"

	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/game/envphysics"
	"space-pirates-arena-server/internal/game/spacePiratesArena/practice"
	"space-pirates-arena-server/internal/models"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	flatbuffers "github.com/google/flatbuffers/go"
)

var (
	ErrInvalidActionPayload = errors.New("invalid Space Pirate's Arena FlatBuffers action payload")
	ErrUnknownClientAction  = errors.New("unknown Space Pirate's Arena client action type")
)

// PracticeSlotSpec aliases practice.SlotSpec for wire decoding.
type PracticeSlotSpec = practice.SlotSpec

// PracticeWaveSpec aliases practice.WaveSpec for wire decoding.
type PracticeWaveSpec = practice.WaveSpec

// PracticeRoomConfig aliases practice.RoomConfig for wire decoding.
type PracticeRoomConfig = practice.RoomConfig

// PracticeCommand aliases practice.Command for wire decoding.
type PracticeCommand = practice.Command

// PracticeTelemetrySnapshot holds Practice Mode HUD metrics and authoritative toggles for wire encoding.
type PracticeTelemetrySnapshot struct {
	DPSDealt              float32
	DPSTaken              float32
	HitAccuracyPct        float32
	LastTTKMs             uint32
	ActiveEnemyCount      uint16
	WaveLoopCountdownMs   uint16
	DeployScope           SpacePiratesArena.PracticeDeployScope
	SurvivalMode          SpacePiratesArena.PracticeSurvivalMode
	GuestSurvivalMode     SpacePiratesArena.PracticeSurvivalMode
	SurvivalScope         SpacePiratesArena.PracticeSurvivalScope
	InfAmmo               bool
	AIFrozen              bool
	WaveLoopEnabled       bool
	DeployCapUncapped     bool
	EnforceChainOfCommand bool
	ControlledEntityID    uint32
	ActiveSquadDoctrine   string
	SquadSlotEntityIDs    [5]uint32
	SquadSlotCount        int
}

// ServerStateSnapshot holds the per-tick room state serialized into SPAServerState.
type ServerStateSnapshot struct {
	Tick                  uint64
	RoomID                string
	MatchMode             string
	Phase                 SpacePiratesArena.MatchPhase
	CountdownTicks        uint16
	ElapsedTicks          uint64
	WinnerSeatIndex       int8
	WinnerTeamID          uint8
	WinReason             SpacePiratesArena.WinReason
	HasSeatMaskOverride   bool
	SeatMaskOverride      [MaxSeats]bool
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
	Beams                 []ActiveBeam
	FxEvents              []CombatFxEvent
	Seats                 [MaxSeats]Seat
	Events                []ArenaEvent
	CommsEvents           []CommsEvent
	CampaignMissionID     int
	SkirmishMode          SpacePiratesArena.SkirmishMode
	BGMTrack              string
	ReadyCountdownSec     uint16
	GameModeKey           string
	HostPlayerID          int
	RoomOpen              bool
	SnapshotKind          SpacePiratesArena.SnapshotKind
	UnitTypeTable         []string
	UnitTypeIndex         map[string]uint16
	NewEnvObjects         []*envphysics.ActiveEnvObject
	RemovedEnvIDs         []uint32
	PracticeTelemetry     *PracticeTelemetrySnapshot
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
	AckTick         uint64
	BGMTrack        string
	Ready           bool
	GameModeKey     string
	RoomOpen        bool
	MoveForward     float32
	MoveStrafe      float32
	AimX            float32
	AimY            float32
	ManualFire      bool
	HasAim          bool
	TeamID          uint8
	PracticeConfig  *PracticeRoomConfig
	PracticeCmd     *PracticeCommand
	DuelSlots       []practice.SlotSpec
}

// Codec reuses a FlatBuffers builder and scratch offset slices to keep 60Hz encoding low-allocation.
type Codec struct {
	builder         *flatbuffers.Builder
	unitOffsets     []flatbuffers.UOffsetT
	projOffsets     []flatbuffers.UOffsetT
	dropOffsets     []flatbuffers.UOffsetT
	envObjOffsets   []flatbuffers.UOffsetT
	envCompOffsets  []flatbuffers.UOffsetT
	seatOffsets     [MaxSeats]flatbuffers.UOffsetT
	eventOffsets    []flatbuffers.UOffsetT
	commsOffsets    []flatbuffers.UOffsetT
	unitTypeOffsets []flatbuffers.UOffsetT
	unitScratch     []*Unit
	projScratch     []*Projectile
	envPoseScratch  []*envphysics.ActiveEnvObject
}

func NewCodec() *Codec {
	return &Codec{
		builder:         flatbuffers.NewBuilder(16384),
		unitOffsets:     make([]flatbuffers.UOffsetT, 0, 128),
		projOffsets:     make([]flatbuffers.UOffsetT, 0, 192),
		dropOffsets:     make([]flatbuffers.UOffsetT, 0, 24),
		envObjOffsets:   make([]flatbuffers.UOffsetT, 0, 16),
		envCompOffsets:  make([]flatbuffers.UOffsetT, 0, 16),
		eventOffsets:    make([]flatbuffers.UOffsetT, 0, 16),
		commsOffsets:    make([]flatbuffers.UOffsetT, 0, 8),
		unitTypeOffsets: make([]flatbuffers.UOffsetT, 0, 32),
		unitScratch:     make([]*Unit, 0, 128),
		projScratch:     make([]*Projectile, 0, 192),
		envPoseScratch:  make([]*envphysics.ActiveEnvObject, 0, 16),
	}
}

func projKindToFB(projType string) SpacePiratesArena.ProjKind {
	switch projType {
	case "torpedo":
		return SpacePiratesArena.ProjKindTorpedo
	case "cryo":
		return SpacePiratesArena.ProjKindCryo
	case "railgun":
		return SpacePiratesArena.ProjKindRailgun
	case "rotary":
		return SpacePiratesArena.ProjKindRotary
	case "ion":
		return SpacePiratesArena.ProjKindIon
	case "plasma":
		return SpacePiratesArena.ProjKindPlasma
	case "flak":
		return SpacePiratesArena.ProjKindFlak
	case "vortex_mine":
		return SpacePiratesArena.ProjKindVortexMine
	case "phase_dart":
		return SpacePiratesArena.ProjKindPhaseDart
	case "nanite_pod":
		return SpacePiratesArena.ProjKindNanitePod
	default:
		return SpacePiratesArena.ProjKindLaser
	}
}

func ratioToBasisPoints(cur, max float64) uint16 {
	if max <= 0 {
		return 0
	}
	r := cur / max
	if r <= 0 {
		return 0
	}
	if r >= 1 {
		return 10000
	}
	return uint16(math.Round(r * 10000))
}

func resolveUnitCosmeticsCached(u *Unit, seats *[MaxSeats]Seat) (models.SPACosmeticLoadout, uint16) {
	if u.CosmeticResolved {
		return models.SPACosmeticLoadout{
			SkinWireID:   u.CosmeticSkinWireID,
			LiveryWireID: u.CosmeticLiveryWireID,
			TrailWireID:  u.CosmeticTrailWireID,
			ShieldWireID: u.CosmeticShieldWireID,
		}, u.CosmeticKitWireID
	}
	var cos models.SPACosmeticLoadout
	var seatAICmdID int
	var seatFlagshipPilotID int
	if seats != nil && u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
		seat := seats[u.SeatIndex]
		if seat.Occupied && seat.PlayerID > 0 {
			cos = db.ResolvePlayerCosmeticLoadout(seat.PlayerID, u.UnitType)
		}
		if seat.Occupied && seat.AICommanderID > 0 {
			seatAICmdID = seat.AICommanderID
		}
		if seat.Occupied && seat.FlagshipPilotID > 0 {
			seatFlagshipPilotID = seat.FlagshipPilotID
		}
	}
	unitPilotID := u.Brain.PilotID
	if unitPilotID == 0 {
		unitPilotID = u.OwnerAdmiralPilotID
	}
	kitWireID := db.ResolveFleetUnitCosmeticKitWireID(seatFlagshipPilotID, unitPilotID, seatAICmdID)
	u.CosmeticSkinWireID = cos.SkinWireID
	u.CosmeticLiveryWireID = cos.LiveryWireID
	u.CosmeticTrailWireID = cos.TrailWireID
	u.CosmeticShieldWireID = cos.ShieldWireID
	u.CosmeticKitWireID = kitWireID
	u.CosmeticResolved = true
	return cos, kitWireID
}

func unitSeqID(u *Unit) uint32 {
	if u.SeqID > 0 {
		return u.SeqID
	}
	if len(u.ID) > 1 && u.ID[0] == 'a' {
		if n, err := strconv.ParseUint(u.ID[1:], 10, 32); err == nil {
			return uint32(n)
		}
	}
	// Fallback FNV-1a hash for synthetic unit IDs in tests
	var h uint32 = 2166136261
	for i := 0; i < len(u.ID); i++ {
		h ^= uint32(u.ID[i])
		h *= 16777619
	}
	if h == 0 {
		h = 1
	}
	return h
}

func (c *Codec) encodeEnvObjectsSlice(b *flatbuffers.Builder, objs []*envphysics.ActiveEnvObject) flatbuffers.UOffsetT {
	c.envObjOffsets = c.envObjOffsets[:0]
	for _, obj := range objs {
		if obj == nil {
			continue
		}
		c.envCompOffsets = c.envCompOffsets[:0]
		for i := range obj.Components {
			comp := obj.Components[i]
			var colorOff flatbuffers.UOffsetT
			if comp.ColorHex != "" {
				colorOff = b.CreateString(comp.ColorHex)
			}
			SpacePiratesArena.SPAEnvComponentStart(b)
			SpacePiratesArena.SPAEnvComponentAddId(b, comp.ID)
			SpacePiratesArena.SPAEnvComponentAddKind(b, SpacePiratesArena.EnvComponentKind(comp.KindCode))
			SpacePiratesArena.SPAEnvComponentAddPos(b, SpacePiratesArena.CreateVec2(b, float32(comp.Pos.X), float32(comp.Pos.Y)))
			SpacePiratesArena.SPAEnvComponentAddVel(b, SpacePiratesArena.CreateVec2(b, float32(comp.Vel.X), float32(comp.Vel.Y)))
			SpacePiratesArena.SPAEnvComponentAddRadius(b, float32(comp.Radius))
			SpacePiratesArena.SPAEnvComponentAddInnerRadius(b, float32(comp.InnerRadius))
			SpacePiratesArena.SPAEnvComponentAddIsNode(b, comp.IsNode)
			SpacePiratesArena.SPAEnvComponentAddResourceType(b, SpacePiratesArena.ResourceType(comp.ResourceEnumCode))
			if colorOff != 0 {
				SpacePiratesArena.SPAEnvComponentAddColorHex(b, colorOff)
			}
			SpacePiratesArena.SPAEnvComponentAddLocalDx(b, float32(comp.LocalDX))
			SpacePiratesArena.SPAEnvComponentAddLocalDy(b, float32(comp.LocalDY))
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

	SpacePiratesArena.SPAServerStateStartEnvObjectsVector(b, len(c.envObjOffsets))
	for i := len(c.envObjOffsets) - 1; i >= 0; i-- {
		b.PrependUOffsetT(c.envObjOffsets[i])
	}
	return b.EndVector(len(c.envObjOffsets))
}

func (c *Codec) encodeDrops(b *flatbuffers.Builder, world *WorldState) flatbuffers.UOffsetT {
	c.dropOffsets = c.dropOffsets[:0]
	if world != nil {
		for _, dr := range world.CargoDrops {
			if dr == nil || dr.Amount <= 0 || dr.RemainingTicks == 0 {
				continue
			}
			var colorOff flatbuffers.UOffsetT
			if dr.ColorHex != "" {
				colorOff = b.CreateString(dr.ColorHex)
			}
			SpacePiratesArena.SPACargoDropStart(b)
			SpacePiratesArena.SPACargoDropAddId(b, dr.ID)
			SpacePiratesArena.SPACargoDropAddPos(b, SpacePiratesArena.CreateVec2(b, float32(dr.Pos.X), float32(dr.Pos.Y)))
			SpacePiratesArena.SPACargoDropAddAmount(b, dr.Amount)
			SpacePiratesArena.SPACargoDropAddResourceType(b, dr.ResourceType)
			SpacePiratesArena.SPACargoDropAddOriginalSeatIndex(b, dr.OriginalSeatIndex)
			SpacePiratesArena.SPACargoDropAddRemainingTicks(b, dr.RemainingTicks)
			SpacePiratesArena.SPACargoDropAddMaxTicks(b, dr.MaxTicks)
			if colorOff != 0 {
				SpacePiratesArena.SPACargoDropAddColorHex(b, colorOff)
			}
			c.dropOffsets = append(c.dropOffsets, SpacePiratesArena.SPACargoDropEnd(b))
		}
	}

	if len(c.dropOffsets) > 0 {
		SpacePiratesArena.SPAServerStateStartCargoDropsVector(b, len(c.dropOffsets))
		for i := len(c.dropOffsets) - 1; i >= 0; i-- {
			b.PrependUOffsetT(c.dropOffsets[i])
		}
		return b.EndVector(len(c.dropOffsets))
	}
	return 0
}

func (c *Codec) encodeCompactBeams(b *flatbuffers.Builder, beams []ActiveBeam) flatbuffers.UOffsetT {
	n := len(beams)
	if n == 0 {
		return 0
	}
	if n > MaxBroadcastBeams {
		n = MaxBroadcastBeams
	}
	SpacePiratesArena.SPAServerStateStartBeamsVector(b, n)
	for i := n - 1; i >= 0; i-- {
		bm := beams[i]
		SpacePiratesArena.CreateSPACompactBeam(
			b,
			bm.SeatIndex,
			bm.PayloadKind,
			bm.CosmeticKitWireID,
			float32(bm.Start.X),
			float32(bm.Start.Y),
			float32(bm.End.X),
			float32(bm.End.Y),
			bm.IntensityQ8,
			bm.Flags,
			0,
		)
	}
	return b.EndVector(n)
}

func (c *Codec) encodeCompactFields(b *flatbuffers.Builder, world *WorldState) flatbuffers.UOffsetT {
	if world == nil || len(world.Fields) == 0 {
		return 0
	}
	n := 0
	for _, f := range world.Fields {
		if f != nil && f.RemainingTicks > 0 {
			n++
			if n >= MaxBroadcastFields {
				break
			}
		}
	}
	if n == 0 {
		return 0
	}
	SpacePiratesArena.SPAServerStateStartFieldsVector(b, n)
	written := 0
	for i := len(world.Fields) - 1; i >= 0 && written < n; i-- {
		f := world.Fields[i]
		if f == nil || f.RemainingTicks == 0 {
			continue
		}
		var ratioQ16 uint16 = 65535
		if f.MaxTicks > 0 {
			r := float64(f.RemainingTicks) / float64(f.MaxTicks)
			if r <= 0 {
				ratioQ16 = 0
			} else if r < 1 {
				ratioQ16 = uint16(math.Round(r * 65535.0))
			}
		}
		SpacePiratesArena.CreateSPACompactField(
			b,
			f.ID,
			f.SeatIndex,
			f.Kind,
			f.Flags,
			0,
			float32(f.Pos.X),
			float32(f.Pos.Y),
			float32(f.Radius),
			ratioQ16,
			0,
		)
		written++
	}
	return b.EndVector(written)
}

func (c *Codec) encodeEventsAndComms(b *flatbuffers.Builder, events []ArenaEvent, comms []CommsEvent) (eventsVec flatbuffers.UOffsetT, commsVec flatbuffers.UOffsetT) {
	c.eventOffsets = c.eventOffsets[:0]
	for _, ev := range events {
		var labelOff flatbuffers.UOffsetT
		if ev.Label != "" {
			labelOff = b.CreateString(ev.Label)
		}
		SpacePiratesArena.SPAArenaEventStart(b)
		SpacePiratesArena.SPAArenaEventAddEventId(b, ev.EventID)
		SpacePiratesArena.SPAArenaEventAddKind(b, ev.Kind)
		SpacePiratesArena.SPAArenaEventAddSeatIndex(b, ev.SeatIndex)
		SpacePiratesArena.SPAArenaEventAddTargetSeatIndex(b, ev.TargetSeatIndex)
		SpacePiratesArena.SPAArenaEventAddPos(b, SpacePiratesArena.CreateVec2(b, float32(ev.Pos.X), float32(ev.Pos.Y)))
		SpacePiratesArena.SPAArenaEventAddAmount(b, ev.Amount)
		SpacePiratesArena.SPAArenaEventAddResourceType(b, ev.ResourceType)
		if labelOff != 0 {
			SpacePiratesArena.SPAArenaEventAddLabel(b, labelOff)
		}
		c.eventOffsets = append(c.eventOffsets, SpacePiratesArena.SPAArenaEventEnd(b))
	}
	if len(c.eventOffsets) > 0 {
		SpacePiratesArena.SPAServerStateStartEventsVector(b, len(c.eventOffsets))
		for i := len(c.eventOffsets) - 1; i >= 0; i-- {
			b.PrependUOffsetT(c.eventOffsets[i])
		}
		eventsVec = b.EndVector(len(c.eventOffsets))
	}

	c.commsOffsets = c.commsOffsets[:0]
	for _, ce := range comms {
		trigOff := b.CreateString(ce.TriggerKey)
		exprOff := b.CreateString(ce.ExpressionTag)
		textOff := b.CreateString(ce.DialogueText)
		audioOff := b.CreateString(ce.AudioPath)
		nameOff := b.CreateString(ce.CharacterName)
		frameOff := b.CreateString(ce.FrameStyle)
		portOff := b.CreateString(ce.PortraitPath)
		sideOff := b.CreateString(ce.Side)
		var framingOff flatbuffers.UOffsetT
		if ce.FramingJSON != "" {
			framingOff = b.CreateString(ce.FramingJSON)
		}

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
		if framingOff != 0 {
			SpacePiratesArena.SPACommsEventAddFramingJson(b, framingOff)
		}
		c.commsOffsets = append(c.commsOffsets, SpacePiratesArena.SPACommsEventEnd(b))
	}
	if len(c.commsOffsets) > 0 {
		SpacePiratesArena.SPAServerStateStartCommsEventsVector(b, len(c.commsOffsets))
		for i := len(c.commsOffsets) - 1; i >= 0; i-- {
			b.PrependUOffsetT(c.commsOffsets[i])
		}
		commsVec = b.EndVector(len(c.commsOffsets))
	}
	return eventsVec, commsVec
}

// EncodeServerState serializes a tick snapshot into a standalone binary SPAServerState payload.
// When snap.SnapshotKind == SnapshotKindDelta, it emits a lean struct-packed frame (~1-3 kB)
// omitting static env geometry, unit type strings, and static seat metadata.
func (c *Codec) EncodeServerState(snap ServerStateSnapshot) []byte {
	if snap.SnapshotKind == SpacePiratesArena.SnapshotKindDelta {
		return c.encodeDeltaState(snap)
	}
	return c.encodeFullState(snap)
}

func (c *Codec) encodeDeltaState(snap ServerStateSnapshot) []byte {
	b := c.builder
	b.Reset()

	// 1. Collect live units + per-seat dynamic tallies
	c.unitScratch = c.unitScratch[:0]
	var activeCounts [MaxSeats]uint16
	var harvesterCounts [MaxSeats]uint16
	var inTransitCargo [MaxSeats]int32
	var baseShield [MaxSeats]float32
	var baseHull [MaxSeats]float32

	for _, u := range snap.Units {
		if u == nil || u.IsDestroyed {
			continue
		}
		c.unitScratch = append(c.unitScratch, u)
		if u.SeatIndex >= 0 && int(u.SeatIndex) < MaxSeats {
			if u.IsBase {
				s := snap.Seats[u.SeatIndex]
				if s.HasFlagship && s.FlagshipUnitID != "" {
					if u.ID == s.FlagshipUnitID {
						baseShield[u.SeatIndex] = float32(u.UnifiedShield)
						baseHull[u.SeatIndex] = float32(u.UnifiedHull)
					}
				} else if s.BaseUnitID == "" || u.ID == s.BaseUnitID || (baseHull[u.SeatIndex] == 0 && baseShield[u.SeatIndex] == 0) {
					baseShield[u.SeatIndex] = float32(u.UnifiedShield)
					baseHull[u.SeatIndex] = float32(u.UnifiedHull)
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
	}

	var compactUnitsVec flatbuffers.UOffsetT
	if len(c.unitScratch) > 0 {
		SpacePiratesArena.SPAServerStateStartCompactUnitsVector(b, len(c.unitScratch))
		for i := len(c.unitScratch) - 1; i >= 0; i-- {
			u := c.unitScratch[i]
			var flags uint16
			if u.IsBase {
				flags |= CompactUnitFlagIsBase
			}
			if u.UnifiedVitals {
				flags |= CompactUnitFlagUnifiedVitals
			}
			if u.IsHarvester {
				flags |= CompactUnitFlagIsHarvester
			}
			if u.IsCommandShip {
				flags |= CompactUnitFlagIsCommandShip
			}
			if u.IsFiring {
				flags |= CompactUnitFlagIsFiring
			}
			if u.IsStealthed {
				flags |= CompactUnitFlagIsStealthed
			}
			// Zero Visual Rank Tells: never broadcast officer/leader flags into shared combat snapshots.
			if u.CarryingStolen {
				flags |= CompactUnitFlagCarryingStolen
			}
			if strings.EqualFold(u.AIState, "HARVEST") {
				flags |= CompactUnitFlagIsHarvesting
			}
			if u.ManualControl {
				flags |= CompactUnitFlagManualControl
			}

			var shieldBp uint16 = 65535
			if u.ShieldBase > 0 {
				if u.UnifiedVitals {
					shieldBp = ratioToBasisPoints(u.UnifiedShield, u.ShieldBase)
				} else {
					avgShield := (u.Shields.Front + u.Shields.Rear + u.Shields.Port + u.Shields.Starboard) * 0.25
					shieldBp = ratioToBasisPoints(avgShield, u.ShieldBase)
				}
			}
			var hullBp uint16
			if u.HullBase > 0 {
				if u.UnifiedVitals {
					hullBp = ratioToBasisPoints(u.UnifiedHull, u.HullBase)
				} else {
					avgHull := (u.Hull.Front + u.Hull.Rear + u.Hull.Port + u.Hull.Starboard) * 0.25
					hullBp = ratioToBasisPoints(avgHull, u.HullBase)
				}
			}

			capU16 := uint16(0)
			if u.CargoCapacity > 0 {
				if u.CargoCapacity > 65535 {
					capU16 = 65535
				} else {
					capU16 = uint16(u.CargoCapacity)
				}
			}

			typeIdx := snap.UnitTypeIndex[u.UnitType]
			cos, kitWireID := resolveUnitCosmeticsCached(u, &snap.Seats)
			SpacePiratesArena.CreateSPACompactUnit(
				b,
				unitSeqID(u),
				typeIdx,
				flags,
				u.SeatIndex,
				u.ResourceType,
				shieldBp,
				hullBp,
				capU16,
				float32(u.Pos.X),
				float32(u.Pos.Y),
				float32(u.Vel.X),
				float32(u.Vel.Y),
				float32(u.Angle),
				u.CargoHeld,
				cos.SkinWireID,
				cos.LiveryWireID,
				cos.TrailWireID,
				cos.ShieldWireID,
				kitWireID,
			)
		}
		compactUnitsVec = b.EndVector(len(c.unitScratch))
	}

	// 2. Compact Projectiles (inline 24 B structs, hard cap MaxBroadcastProjectiles = 128)
	c.projScratch = c.projScratch[:0]
	for _, p := range snap.Projectiles {
		if p != nil {
			c.projScratch = append(c.projScratch, p)
			if len(c.projScratch) >= MaxBroadcastProjectiles {
				break
			}
		}
	}
	var compactProjsVec flatbuffers.UOffsetT
	if len(c.projScratch) > 0 {
		SpacePiratesArena.SPAServerStateStartCompactProjectilesVector(b, len(c.projScratch))
		for i := len(c.projScratch) - 1; i >= 0; i-- {
			p := c.projScratch[i]
			SpacePiratesArena.CreateSPACompactProjectile(
				b,
				p.SeatIndex,
				projKindToFB(p.ProjType),
				p.CosmeticKitWireID,
				float32(p.Pos.X),
				float32(p.Pos.Y),
				float32(p.Vel.X),
				float32(p.Vel.Y),
				SpacePiratesArena.PayloadKind(p.Payload.Kind),
				0,
				0,
			)
		}
		compactProjsVec = b.EndVector(len(c.projScratch))
	}

	// 3. Compact Seats (4 x 40 B = 160 B inline)
	SpacePiratesArena.SPAServerStateStartCompactSeatsVector(b, MaxSeats)
	for i := MaxSeats - 1; i >= 0; i-- {
		s := snap.Seats[i]
		SpacePiratesArena.CreateSPACompactSeat(
			b,
			int8(i),
			s.BaseAlive,
			s.Eliminated,
			s.EliminationReason,
			s.FlagshipNavMode,
			0,
			activeCounts[i],
			harvesterCounts[i],
			s.Kills,
			s.Losses,
			s.SeriesWins,
			s.ResourceCurrent,
			inTransitCargo[i],
			baseShield[i],
			baseHull[i],
			s.TotalHarvested,
			s.TotalStolen,
		)
	}
	compactSeatsVec := b.EndVector(MaxSeats)

	// 4. Env Poses (24 B per moving/orbiting/spinning object) + rare newly spawned / removed env objects
	var newEnvIDs map[uint32]bool
	var envObjsVec flatbuffers.UOffsetT
	if len(snap.NewEnvObjects) > 0 {
		newEnvIDs = make(map[uint32]bool, len(snap.NewEnvObjects))
		for _, obj := range snap.NewEnvObjects {
			if obj != nil {
				newEnvIDs[obj.ID] = true
			}
		}
		envObjsVec = c.encodeEnvObjectsSlice(b, snap.NewEnvObjects)
	}

	c.envPoseScratch = c.envPoseScratch[:0]
	if snap.World != nil && snap.World.Env != nil {
		for _, obj := range snap.World.Env.Objects {
			if obj == nil || (newEnvIDs != nil && newEnvIDs[obj.ID]) {
				continue
			}
			// Static permanent landmarks with zero velocity/spin/orbit never need pose updates
			if obj.IsPermanent && obj.ParentObjectID == 0 &&
				obj.Vel.X == 0 && obj.Vel.Y == 0 && obj.SpinRate == 0 {
				continue
			}
			c.envPoseScratch = append(c.envPoseScratch, obj)
		}
	}
	var envPosesVec flatbuffers.UOffsetT
	if len(c.envPoseScratch) > 0 {
		SpacePiratesArena.SPAServerStateStartEnvPosesVector(b, len(c.envPoseScratch))
		for i := len(c.envPoseScratch) - 1; i >= 0; i-- {
			obj := c.envPoseScratch[i]
			SpacePiratesArena.CreateSPAEnvPose(
				b,
				obj.ID,
				float32(obj.Center.X),
				float32(obj.Center.Y),
				float32(obj.Vel.X),
				float32(obj.Vel.Y),
				float32(obj.Angle),
			)
		}
		envPosesVec = b.EndVector(len(c.envPoseScratch))
	}

	var removedEnvVec flatbuffers.UOffsetT
	if len(snap.RemovedEnvIDs) > 0 {
		SpacePiratesArena.SPAServerStateStartRemovedEnvIdsVector(b, len(snap.RemovedEnvIDs))
		for i := len(snap.RemovedEnvIDs) - 1; i >= 0; i-- {
			b.PrependUint32(snap.RemovedEnvIDs[i])
		}
		removedEnvVec = b.EndVector(len(snap.RemovedEnvIDs))
	}

	// 5. Sparse dynamic entities & events
	dropsVec := c.encodeDrops(b, snap.World)
	eventsVec, commsVec := c.encodeEventsAndComms(b, snap.Events, snap.CommsEvents)
	beamsVec := c.encodeCompactBeams(b, snap.Beams)
	fieldsVec := c.encodeCompactFields(b, snap.World)
	fxEventsVec := c.encodeCombatFxEvents(b, snap.FxEvents)
	practiceTelOff := c.encodePracticeTelemetry(b, snap.PracticeTelemetry)

	// 6. Lean Root SPAServerState (Delta)
	SpacePiratesArena.SPAServerStateStart(b)
	SpacePiratesArena.SPAServerStateAddSnapshotKind(b, SpacePiratesArena.SnapshotKindDelta)
	SpacePiratesArena.SPAServerStateAddTick(b, snap.Tick)
	SpacePiratesArena.SPAServerStateAddPhase(b, snap.Phase)
	SpacePiratesArena.SPAServerStateAddCountdownTicks(b, snap.CountdownTicks)
	SpacePiratesArena.SPAServerStateAddElapsedTicks(b, snap.ElapsedTicks)
	SpacePiratesArena.SPAServerStateAddWinnerSeatIndex(b, snap.WinnerSeatIndex)
	SpacePiratesArena.SPAServerStateAddWinReason(b, snap.WinReason)
	if snap.WinnerTeamID > 0 {
		SpacePiratesArena.SPAServerStateAddWinnerTeamId(b, snap.WinnerTeamID)
	}
	SpacePiratesArena.SPAServerStateAddMatchTimeRemainingSec(b, snap.MatchTimeRemainingSec)
	if compactUnitsVec != 0 {
		SpacePiratesArena.SPAServerStateAddCompactUnits(b, compactUnitsVec)
	}
	if compactProjsVec != 0 {
		SpacePiratesArena.SPAServerStateAddCompactProjectiles(b, compactProjsVec)
	}
	SpacePiratesArena.SPAServerStateAddCompactSeats(b, compactSeatsVec)
	if envPosesVec != 0 {
		SpacePiratesArena.SPAServerStateAddEnvPoses(b, envPosesVec)
	}
	if envObjsVec != 0 {
		SpacePiratesArena.SPAServerStateAddEnvObjects(b, envObjsVec)
	}
	if removedEnvVec != 0 {
		SpacePiratesArena.SPAServerStateAddRemovedEnvIds(b, removedEnvVec)
	}
	if dropsVec != 0 {
		SpacePiratesArena.SPAServerStateAddCargoDrops(b, dropsVec)
	}
	if eventsVec != 0 {
		SpacePiratesArena.SPAServerStateAddEvents(b, eventsVec)
	}
	if commsVec != 0 {
		SpacePiratesArena.SPAServerStateAddCommsEvents(b, commsVec)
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

