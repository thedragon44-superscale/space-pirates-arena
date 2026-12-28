package spacePiratesArena

import (
	"math"

	"space-pirates-arena-server/internal/game/envphysics"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

// WorldState wraps the shared dynamic envphysics.World for Space Pirate's Arena alongside unified TacticalFields and stealable CargoDrops.
type WorldState struct {
	ArenaWidth  float64
	ArenaHeight float64
	Env         *envphysics.World
	Fields      []*TacticalField
	CargoDrops  []*CargoDrop
	nextFieldID uint32
	nextDropID  uint32
}

func NewWorldState(arenaW, arenaH float64, targetClusterCount int, resources map[string]models.SPAResource) *WorldState {
	envWorld := envphysics.NewProceduralArenaWorld(
		arenaW,
		arenaH,
		targetClusterCount,
		resources,
	)
	return &WorldState{
		ArenaWidth:  envWorld.ArenaWidth,
		ArenaHeight: envWorld.ArenaHeight,
		Env:         envWorld,
		Fields:      make([]*TacticalField, 0, MaxBroadcastFields),
		CargoDrops:  make([]*CargoDrop, 0, 24),
	}
}

// NewWorldStateForArenaMap builds a two-layer Arena world for mapID:
// permanent authored landmarks (map_env_placements) + strict per-map floating pool (map_env_spawn_pool).
func NewWorldStateForArenaMap(mapID int, fallbackW, fallbackH float64, resources map[string]models.SPAResource) *WorldState {
	envWorld := envphysics.NewArenaMapWorld(mapID, fallbackW, fallbackH, resources)
	return &WorldState{
		ArenaWidth:  envWorld.ArenaWidth,
		ArenaHeight: envWorld.ArenaHeight,
		Env:         envWorld,
		Fields:      make([]*TacticalField, 0, MaxBroadcastFields),
		CargoDrops:  make([]*CargoDrop, 0, 24),
	}
}

// ResolveSeatAnchors returns authoritative per-seat base/flagship anchor coordinates.
// Any per-map anchors loaded from map_seat_anchors override the balanced widescreen corner defaults.
func (w *WorldState) ResolveSeatAnchors(margin float64) [MaxSeats]Vec2 {
	if w == nil {
		return DefaultWidescreenCornerAnchors(3200.0, 1800.0, margin)
	}
	anchors := DefaultWidescreenCornerAnchors(w.ArenaWidth, w.ArenaHeight, margin)
	if w.Env != nil && len(w.Env.SeatAnchors) > 0 {
		for seatIdx, a := range w.Env.SeatAnchors {
			if seatIdx < 0 || seatIdx >= MaxSeats {
				continue
			}
			px := math.Max(0, math.Min(w.ArenaWidth, a.PosX))
			py := math.Max(0, math.Min(w.ArenaHeight, a.PosY))
			anchors[seatIdx] = Vec2{X: px, Y: py}
		}
	}
	return anchors
}

// SeatAnchor returns the authoritative anchor coordinate for a single seat index.
func (w *WorldState) SeatAnchor(seatIdx int8, margin float64) Vec2 {
	anchors := w.ResolveSeatAnchors(margin)
	if seatIdx < 0 || int(seatIdx) >= MaxSeats {
		return anchors[0]
	}
	return anchors[seatIdx]
}

// AvailableSeatMask returns which seats (0..MaxSeats-1) exist on the current map.
// When a map has authored map_seat_anchors / command_base placements, ONLY those seats are available.
// Unauthored procedural maps (mapID == 0) fall back to all 4 widescreen corner seats.
func (w *WorldState) AvailableSeatMask() [MaxSeats]bool {
	if w != nil && w.Env != nil && len(w.Env.SeatAnchors) > 0 {
		var mask [MaxSeats]bool
		for seatIdx := range w.Env.SeatAnchors {
			if seatIdx >= 0 && seatIdx < MaxSeats {
				mask[seatIdx] = true
			}
		}
		return mask
	}
	return [MaxSeats]bool{true, true, true, true}
}

// PlacedBaseMask returns the exact mask of seats that have placed bases on an authored Arena map.
// On procedural fallback worlds (no authored map), all 4 corner seats are available.
// On authored maps with 0 placed bases, returns all-false so a map never invents unplaced bases.
func (w *WorldState) PlacedBaseMask() [MaxSeats]bool {
	if w != nil && w.Env != nil && w.Env.IsArenaMapMode() {
		var mask [MaxSeats]bool
		for seatIdx := range w.Env.SeatAnchors {
			if seatIdx >= 0 && seatIdx < MaxSeats {
				mask[seatIdx] = true
			}
		}
		return mask
	}
	return w.AvailableSeatMask()
}

// SeatVisualPreset returns the purely aesthetic Command Base visual_preset key assigned to seatIdx.
func (w *WorldState) SeatVisualPreset(seatIdx int8) string {
	if w == nil || w.Env == nil || seatIdx < 0 || int(seatIdx) >= MaxSeats {
		return ""
	}
	if a, ok := w.Env.SeatAnchors[int(seatIdx)]; ok {
		return a.BaseVisualPreset
	}
	return ""
}

// Step advances drifting celestial objects, decays Cryo clouds, and expires unclaimed CargoDrops.
func (w *WorldState) Step() map[uint32]bool {
	var detached map[uint32]bool
	if w.Env != nil {
		detached = w.Env.StepDynamic()
	}

	activeFields := w.Fields[:0]
	for _, f := range w.Fields {
		if f == nil || f.RemainingTicks <= 1 {
			continue
		}
		f.RemainingTicks--
		if f.ArmedAfterTicks > 0 {
			f.ArmedAfterTicks--
			if f.ArmedAfterTicks == 0 {
				f.Flags |= 1
			}
		}
		activeFields = append(activeFields, f)
	}
	w.Fields = activeFields

	activeDrops := w.CargoDrops[:0]
	for _, drop := range w.CargoDrops {
		if drop.Amount <= 0 {
			continue
		}
		if drop.RemainingTicks > 1 {
			drop.RemainingTicks--
			activeDrops = append(activeDrops, drop)
		}
	}
	w.CargoDrops = activeDrops

	return detached
}

func (w *WorldState) FindNodeByID(nodeID uint32) (*AsteroidNode, bool) {
	if w.Env == nil {
		return nil, false
	}
	c, inBounds := w.Env.FindComponentByID(nodeID)
	if c == nil {
		return nil, false
	}
	return &AsteroidNode{
		ID:           c.ID,
		ClusterID:    c.ObjectID,
		Pos:          Vec2{X: c.Pos.X, Y: c.Pos.Y},
		Vel:          Vec2{X: c.Vel.X, Y: c.Vel.Y},
		Radius:       c.Radius,
		IsNode:       c.IsNode,
		ResourceKey:  c.ResourceKey,
		ResourceType: SpacePiratesArena.ResourceType(c.ResourceEnumCode),
	}, inBounds
}

func (w *WorldState) FindNearestResourceNode(pos Vec2, harvesterClass string) (*AsteroidNode, bool) {
	if w.Env == nil {
		return nil, false
	}
	c, ok := w.Env.FindNearestResourceNode(envphysics.Vec2{X: pos.X, Y: pos.Y}, harvesterClass)
	if !ok || c == nil {
		return nil, false
	}
	return &AsteroidNode{
		ID:           c.ID,
		ClusterID:    c.ObjectID,
		Pos:          Vec2{X: c.Pos.X, Y: c.Pos.Y},
		Vel:          Vec2{X: c.Vel.X, Y: c.Vel.Y},
		Radius:       c.Radius,
		IsNode:       c.IsNode,
		ResourceKey:  c.ResourceKey,
		ResourceType: SpacePiratesArena.ResourceType(c.ResourceEnumCode),
	}, true
}

// ForEachInBoundsResourceNode visits every active in-bounds resource node in the world without slice allocation.
func (w *WorldState) ForEachInBoundsResourceNode(fn func(node AsteroidNode)) {
	if w == nil || w.Env == nil || fn == nil {
		return
	}
	for _, obj := range w.Env.Objects {
		if obj == nil {
			continue
		}
		for _, c := range obj.Components {
			if c == nil || !c.IsNode || c.ResourceKey == "" {
				continue
			}
			if c.Pos.X < 60 || c.Pos.X > w.ArenaWidth-60 || c.Pos.Y < 60 || c.Pos.Y > w.ArenaHeight-60 {
				continue
			}
			fn(AsteroidNode{
				ID:           c.ID,
				ClusterID:    c.ObjectID,
				Pos:          Vec2{X: c.Pos.X, Y: c.Pos.Y},
				Vel:          Vec2{X: c.Vel.X, Y: c.Vel.Y},
				Radius:       c.Radius,
				IsNode:       c.IsNode,
				ResourceKey:  c.ResourceKey,
				ResourceType: SpacePiratesArena.ResourceType(c.ResourceEnumCode),
			})
		}
	}
}

func (w *WorldState) HasLineOfSight(a, b Vec2) bool {
	if w.Env == nil {
		return true
	}
	return w.Env.HasLineOfSight(envphysics.Vec2{X: a.X, Y: a.Y}, envphysics.Vec2{X: b.X, Y: b.Y})
}

// --- STEALABLE CARGO DROPS ---

func (w *WorldState) SpawnCargoDrop(
	pos Vec2,
	amount int32,
	resourceKey string,
	resourceType SpacePiratesArena.ResourceType,
	originalSeat int8,
	ttlTicks int,
) *CargoDrop {
	if amount <= 0 {
		return nil
	}
	if ttlTicks <= 0 {
		ttlTicks = 45 * TickRateHz
	}
	if ttlTicks > 65535 {
		ttlTicks = 65535
	}
	w.nextDropID++
	drop := &CargoDrop{
		ID:                w.nextDropID,
		Pos:               Vec2{X: clampFloat(pos.X, 40, w.ArenaWidth-40), Y: clampFloat(pos.Y, 40, w.ArenaHeight-40)},
		Amount:            amount,
		ResourceKey:       resourceKey,
		ResourceType:      resourceType,
		OriginalSeatIndex: originalSeat,
		RemainingTicks:    uint16(ttlTicks),
		MaxTicks:          uint16(ttlTicks),
	}
	w.CargoDrops = append(w.CargoDrops, drop)
	return drop
}

func (w *WorldState) FindCargoDropByID(id uint32) *CargoDrop {
	for _, d := range w.CargoDrops {
		if d.ID == id && d.Amount > 0 {
			return d
		}
	}
	return nil
}

func (w *WorldState) FindNearestCargoDrop(pos Vec2, maxDist float64) *CargoDrop {
	var best *CargoDrop
	bestScore := math.MaxFloat64
	for _, d := range w.CargoDrops {
		if d.Amount <= 0 {
			continue
		}
		dist := math.Hypot(d.Pos.X-pos.X, d.Pos.Y-pos.Y)
		if maxDist > 0 && dist > maxDist {
			continue
		}
		// Favor richer crates slightly over closer tiny scraps
		score := dist - float64(d.Amount)*0.6
		if score < bestScore {
			bestScore = score
			best = d
		}
	}
	return best
}

// --- UNIFIED TACTICAL FIELDS (CAP 32) ---

func (w *WorldState) SpawnField(
	kind SpacePiratesArena.FieldKind,
	ownerID string,
	shooterUnitID string,
	seatIdx int8,
	pos Vec2,
	radius float64,
	durationTicks int,
	strength float64,
	damagePerTick float64,
	armDelayTicks int,
) *TacticalField {
	if durationTicks <= 0 {
		durationTicks = 330
	}
	if durationTicks > 65535 {
		durationTicks = 65535
	}
	if radius <= 0 {
		radius = 90.0
	}
	if armDelayTicks < 0 {
		armDelayTicks = 0
	}
	if armDelayTicks > 65535 {
		armDelayTicks = 65535
	}
	flags := uint8(0)
	if armDelayTicks == 0 {
		flags |= 1
	}
	w.nextFieldID++
	f := &TacticalField{
		ID:              w.nextFieldID,
		OwnerID:         ownerID,
		ShooterUnitID:   shooterUnitID,
		SeatIndex:       seatIdx,
		Kind:            kind,
		Pos:             pos,
		Radius:          radius,
		RemainingTicks:  uint16(durationTicks),
		MaxTicks:        uint16(durationTicks),
		Strength:        strength,
		DamagePerTick:   damagePerTick,
		ArmedAfterTicks: uint16(armDelayTicks),
		Flags:           flags,
	}
	// Hard pool cap (MaxBroadcastFields = 32): evict oldest entry in-place if full.
	if len(w.Fields) >= MaxBroadcastFields {
		copy(w.Fields, w.Fields[1:])
		w.Fields[len(w.Fields)-1] = f
		return f
	}
	w.Fields = append(w.Fields, f)
	return f
}

func (w *WorldState) SpawnCryoCloud(ownerID string, seatIdx int8, pos Vec2, radius float64, durationTicks int, slowFactor float64, totalDamage float64) {
	if durationTicks <= 0 {
		durationTicks = 330
	}
	w.SpawnField(
		SpacePiratesArena.FieldKindCryo,
		ownerID,
		"",
		seatIdx,
		pos,
		radius,
		durationTicks,
		slowFactor,
		totalDamage/float64(durationTicks),
		0,
	)
}

func (w *WorldState) CryoSpeedMultiplier(pos Vec2, unitSeat int8) float64 {
	return w.CryoSpeedMultiplierWithFloor(pos, unitSeat, 0.25)
}

func (w *WorldState) CryoSpeedMultiplierWithFloor(pos Vec2, unitSeat int8, minFloor float64) float64 {
	return w.CryoSpeedMultiplierWithSeats(pos, unitSeat, minFloor, nil, false)
}

func (w *WorldState) CryoSpeedMultiplierWithSeats(pos Vec2, unitSeat int8, minFloor float64, seats *[MaxSeats]Seat, friendlyFire bool) float64 {
	if minFloor <= 0 || minFloor > 0.95 {
		minFloor = 0.25
	}
	scale := 1.0
	for _, f := range w.Fields {
		if f == nil || f.Kind != SpacePiratesArena.FieldKindCryo || f.RemainingTicks == 0 {
			continue
		}
		if f.SeatIndex == unitSeat || (!friendlyFire && AreSeatsAllied(seats, f.SeatIndex, unitSeat)) {
			continue // Friendly / allied cryo clouds don't slow teammates
		}
		if math.Hypot(pos.X-f.Pos.X, pos.Y-f.Pos.Y) <= f.Radius {
			s := 1.0 - f.Strength
			if s < scale {
				scale = s
			}
		}
	}
	if scale < minFloor {
		scale = minFloor
	}
	return scale
}
