package spacePiratesArena

import (
	"math"

	"space-pirates-arena-server/internal/game/envphysics"
	SpacePiratesArena "space-pirates-arena-server/internal/generated/SpacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

// WorldRect represents an axis-aligned rectangle in arena world coordinates.
type WorldRect struct {
	MinX float64
	MinY float64
	MaxX float64
	MaxY float64
}

const (
	// Shared deterministic proportions for the center-bottom cockpit HUD cutout border.
	// Must match ARENA_HUD_CUTOUT_WIDTH_RATIO / ARENA_HUD_CUTOUT_HEIGHT_RATIO in src/config/arenaHudCutout.ts.
	ArenaHudCutoutWidthRatio  = 0.40
	ArenaHudCutoutHeightRatio = 0.18
)

// WorldState wraps the shared dynamic envphysics.World for Space Pirate's Arena alongside Cryo clouds and stealable CargoDrops.
type WorldState struct {
	ArenaWidth  float64
	ArenaHeight float64
	Env         *envphysics.World
	CryoClouds  []*CryoCloud
	CargoDrops  []*CargoDrop
	nextCloudID uint32
	nextDropID  uint32
}

// HudCutoutRect returns the authoritative center-bottom cockpit HUD no-fly rectangle carved out of the arena border.
func (w *WorldState) HudCutoutRect() (WorldRect, bool) {
	if w == nil || w.ArenaWidth <= 0 || w.ArenaHeight <= 0 {
		return WorldRect{}, false
	}
	cutW := w.ArenaWidth * ArenaHudCutoutWidthRatio
	cutH := w.ArenaHeight * ArenaHudCutoutHeightRatio
	if cutW <= 0 || cutH <= 0 {
		return WorldRect{}, false
	}
	minX := (w.ArenaWidth - cutW) * 0.5
	return WorldRect{
		MinX: minX,
		MinY: w.ArenaHeight - cutH,
		MaxX: minX + cutW,
		MaxY: w.ArenaHeight,
	}, true
}

// IsPointInHudCutout reports whether (x, y) lies inside the center-bottom cockpit HUD cutout inflated by pad.
func (w *WorldState) IsPointInHudCutout(x, y, pad float64) bool {
	rect, ok := w.HudCutoutRect()
	if !ok {
		return false
	}
	if pad < 0 {
		pad = 0
	}
	return x > rect.MinX-pad && x < rect.MaxX+pad && y > rect.MinY-pad && y <= rect.MaxY+pad
}

// IsPointInPlayableBounds reports whether (x, y) lies inside outer arena walls (inset by pad) and outside the HUD cutout.
func (w *WorldState) IsPointInPlayableBounds(x, y, pad float64) bool {
	if w == nil || w.ArenaWidth <= 0 || w.ArenaHeight <= 0 {
		return true
	}
	if x < pad || x > w.ArenaWidth-pad || y < pad || y > w.ArenaHeight-pad {
		return false
	}
	return !w.IsPointInHudCutout(x, y, pad)
}

// PushPointClearOfHudCutout resolves a point out of the center-bottom cockpit HUD cutout (inflated by pad).
func (w *WorldState) PushPointClearOfHudCutout(pos Vec2, pad float64) Vec2 {
	rect, ok := w.HudCutoutRect()
	if !ok {
		return pos
	}
	if pad < 0 {
		pad = 0
	}
	cx := clampFloat(pos.X, rect.MinX, rect.MaxX)
	cy := clampFloat(pos.Y, rect.MinY, rect.MaxY)
	dx := pos.X - cx
	dy := pos.Y - cy
	d2 := dx*dx + dy*dy
	if d2 >= pad*pad {
		return pos
	}
	if d2 > 1e-6 {
		d := math.Sqrt(d2)
		pen := pad - d
		pos.X += (dx / d) * pen
		pos.Y += (dy / d) * pen
	} else {
		distTop := pos.Y - rect.MinY
		distLeft := pos.X - rect.MinX
		distRight := rect.MaxX - pos.X
		if distTop <= distLeft && distTop <= distRight {
			pos.Y = rect.MinY - pad
		} else if distLeft <= distRight {
			pos.X = rect.MinX - pad
		} else {
			pos.X = rect.MaxX + pad
		}
	}
	pos.X = clampFloat(pos.X, pad, w.ArenaWidth-pad)
	pos.Y = clampFloat(pos.Y, pad, w.ArenaHeight-pad)
	return pos
}

// SegmentHitsHudCutout tests segment [a, b] against the center-bottom cockpit HUD cutout inflated by pad.
func (w *WorldState) SegmentHitsHudCutout(a, b Vec2, pad float64) (float64, Vec2, bool) {
	rect, ok := w.HudCutoutRect()
	if !ok {
		return 0, Vec2{}, false
	}
	if pad < 0 {
		pad = 0
	}
	minX := rect.MinX - pad
	maxX := rect.MaxX + pad
	minY := rect.MinY - pad
	maxY := rect.MaxY + pad

	if a.X >= minX && a.X <= maxX && a.Y >= minY && a.Y <= maxY {
		return 0, a, true
	}

	dx := b.X - a.X
	dy := b.Y - a.Y
	tmin := 0.0
	tmax := 1.0

	if math.Abs(dx) < 1e-9 {
		if a.X < minX || a.X > maxX {
			return 0, Vec2{}, false
		}
	} else {
		inv := 1.0 / dx
		t1 := (minX - a.X) * inv
		t2 := (maxX - a.X) * inv
		if t1 > t2 {
			t1, t2 = t2, t1
		}
		if t1 > tmin {
			tmin = t1
		}
		if t2 < tmax {
			tmax = t2
		}
		if tmin > tmax {
			return 0, Vec2{}, false
		}
	}

	if math.Abs(dy) < 1e-9 {
		if a.Y < minY || a.Y > maxY {
			return 0, Vec2{}, false
		}
	} else {
		inv := 1.0 / dy
		t1 := (minY - a.Y) * inv
		t2 := (maxY - a.Y) * inv
		if t1 > t2 {
			t1, t2 = t2, t1
		}
		if t1 > tmin {
			tmin = t1
		}
		if t2 < tmax {
			tmax = t2
		}
		if tmin > tmax {
			return 0, Vec2{}, false
		}
	}

	if tmin < 0 || tmin > 1 {
		return 0, Vec2{}, false
	}
	return tmin, Vec2{X: a.X + dx*tmin, Y: a.Y + dy*tmin}, true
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
		CryoClouds:  make([]*CryoCloud, 0, 16),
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
		CryoClouds:  make([]*CryoCloud, 0, 16),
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

	activeClouds := w.CryoClouds[:0]
	for _, cloud := range w.CryoClouds {
		if cloud.RemainingTicks > 1 {
			cloud.RemainingTicks--
			activeClouds = append(activeClouds, cloud)
		}
	}
	w.CryoClouds = activeClouds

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
			if w.IsPointInHudCutout(c.Pos.X, c.Pos.Y, c.Radius+24.0) {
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
	if _, _, hit := w.SegmentHitsHudCutout(a, b, 0); hit {
		return false
	}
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
	dropPos := Vec2{X: clampFloat(pos.X, 40, w.ArenaWidth-40), Y: clampFloat(pos.Y, 40, w.ArenaHeight-40)}
	dropPos = w.PushPointClearOfHudCutout(dropPos, 40)
	drop := &CargoDrop{
		ID:                w.nextDropID,
		Pos:               dropPos,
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

// --- CRYO FLAK CLOUDS ---

func (w *WorldState) SpawnCryoCloud(ownerID string, seatIdx int8, pos Vec2, radius float64, durationTicks int, slowFactor float64, totalDamage float64) {
	if durationTicks <= 0 {
		durationTicks = 330
	}
	if radius <= 0 {
		radius = 90.0
	}
	w.nextCloudID++
	w.CryoClouds = append(w.CryoClouds, &CryoCloud{
		ID:             w.nextCloudID,
		OwnerID:        ownerID,
		SeatIndex:      seatIdx,
		Pos:            pos,
		Radius:         radius,
		RemainingTicks: uint16(durationTicks),
		MaxTicks:       uint16(durationTicks),
		SlowFactor:     slowFactor,
		DamagePerTick:  totalDamage / float64(durationTicks),
	})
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
	for _, cloud := range w.CryoClouds {
		if cloud.SeatIndex == unitSeat || (!friendlyFire && AreSeatsAllied(seats, cloud.SeatIndex, unitSeat)) {
			continue // Friendly / allied cryo clouds don't slow teammates
		}
		if math.Hypot(pos.X-cloud.Pos.X, pos.Y-cloud.Pos.Y) <= cloud.Radius {
			s := 1.0 - cloud.SlowFactor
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
