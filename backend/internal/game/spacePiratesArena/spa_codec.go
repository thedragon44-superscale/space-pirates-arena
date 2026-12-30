package spacePiratesArena

import (
	"errors"
	"fmt"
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
