package envphysics

import (
	"log"
	"math"
	"math/rand"

	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/models"
)

// World manages live ActiveEnvObjects for Space Pirate's Arena:
//   - Authored Arena Map mode: permanent landmarks (map_env_placements) + per-map floating pool (map_env_spawn_pool)
//   - Procedural fallback mode (when mapID == 0): drifting objects drawn from enabled env_blueprints
type World struct {
	ArenaWidth         float64
	ArenaHeight        float64
	Objects            []*ActiveEnvObject
	nextObjectID       uint32
	nextComponentID    uint32
	cometCooldownTicks int

	// Immutable startup snapshot so admin edits only affect newly created rooms
	targetClusterCount int
	resources          map[string]models.SPAResource
	blueprints         map[int]models.EnvBlueprint

	// Two-layer Arena Map mode (permanent map_env_placements + strict per-map map_env_spawn_pool)
	isArenaMapMode       bool
	arenaMapID           int
	maxFloatingObjects   int
	floatSpawnInterval   int // ticks between floating replacement spawns
	floatSpawnCooldown   int
	mapPoolEntries       []models.MapEnvSpawnPoolEntry
	allowedTypesByResKey map[string][]string
}

func buildResourceSnapshot(spaResources map[string]models.SPAResource) (map[string]models.SPAResource, map[string][]string) {
	resSnap := make(map[string]models.SPAResource, len(spaResources))
	allowedTypes := make(map[string][]string, len(spaResources))
	for k, r := range spaResources {
		rCopy := r
		if len(r.AllowedObjectTypes) > 0 {
			rCopy.AllowedObjectTypes = append([]string(nil), r.AllowedObjectTypes...)
			allowedTypes[k] = append([]string(nil), r.AllowedObjectTypes...)
		}
		resSnap[k] = rCopy
	}
	return resSnap, allowedTypes
}

// NewProceduralArenaWorld creates a square procedural Space Pirate's Arena world hydrated from
// enabled env_blueprints (used when no authored arena map is selected).
func NewProceduralArenaWorld(
	arenaW, arenaH float64,
	targetClusterCount int,
	spaResources map[string]models.SPAResource,
) *World {
	size := math.Max(arenaW, arenaH)
	if size <= 0 {
		size = 2400.0
	}
	arenaW = size
	arenaH = size
	if targetClusterCount <= 0 {
		targetClusterCount = 6
	}

	resSnap, allowedTypes := buildResourceSnapshot(spaResources)

	db.EnvCache.Mu.RLock()
	bpSnap := make(map[int]models.EnvBlueprint, len(db.EnvCache.Blueprints))
	for k, v := range db.EnvCache.Blueprints {
		bpSnap[k] = v
	}
	db.EnvCache.Mu.RUnlock()

	w := &World{
		ArenaWidth:           arenaW,
		ArenaHeight:          arenaH,
		Objects:              make([]*ActiveEnvObject, 0, 12),
		cometCooldownTicks:   12 * TickRateHz,
		targetClusterCount:   targetClusterCount,
		resources:            resSnap,
		blueprints:           bpSnap,
		allowedTypesByResKey: allowedTypes,
	}
	for i := 0; i < w.targetClusterCount; i++ {
		if !w.spawnDynamicFromPool(true) {
			break
		}
	}
	return w
}

// NewArenaMapWorld creates a two-layer Space Pirate's Arena world:
//   - Layer 1: Permanent landmarks from map_env_placements (never despawn, never count toward floating cap)
//   - Layer 2: Strict per-map floating objects from map_env_spawn_pool (0 entries = 0 floating spawns)
func NewArenaMapWorld(
	mapID int,
	fallbackW, fallbackH float64,
	spaResources map[string]models.SPAResource,
) *World {
	fallbackSize := math.Max(fallbackW, fallbackH)
	if fallbackSize <= 0 {
		fallbackSize = 2400.0
	}
	fallbackW = fallbackSize
	fallbackH = fallbackSize

	resSnap, allowedTypes := buildResourceSnapshot(spaResources)

	db.EnvCache.Mu.RLock()
	bpSnap := make(map[int]models.EnvBlueprint, len(db.EnvCache.Blueprints))
	for k, v := range db.EnvCache.Blueprints {
		bpSnap[k] = v
	}
	rawMapPool := db.EnvCache.MapSpawnPools[mapID]
	mapPoolSnap := make([]models.MapEnvSpawnPoolEntry, len(rawMapPool))
	copy(mapPoolSnap, rawMapPool)
	db.EnvCache.Mu.RUnlock()

	w := &World{
		ArenaWidth:           fallbackW,
		ArenaHeight:          fallbackH,
		Objects:              make([]*ActiveEnvObject, 0, 16),
		cometCooldownTicks:   12 * TickRateHz,
		resources:            resSnap,
		blueprints:           bpSnap,
		isArenaMapMode:       true,
		arenaMapID:           mapID,
		maxFloatingObjects:   0,
		floatSpawnInterval:   4 * TickRateHz,
		mapPoolEntries:       mapPoolSnap,
		allowedTypesByResKey: allowedTypes,
	}

	if mapID > 0 {
		detail, err := db.GetUniversalMapDetail(mapID)
		if err != nil {
			log.Printf("⚠️ envphysics: failed to load Arena map #%d: %v", mapID, err)
		} else {
			origW := detail.Width
			origH := detail.Height
			squareSize := fallbackSize
			if origW > 0 && origH > 0 {
				if origW == origH {
					squareSize = origW
				} else {
					squareSize = 2400.0
				}
			} else if origW > 0 {
				squareSize = origW
			} else if origH > 0 {
				squareSize = origH
			}
			w.ArenaWidth = squareSize
			w.ArenaHeight = squareSize
			// If an un-migrated rectangular map is loaded, proportionally rescale placements into the square
			if origW > 0 && origH > 0 && origW != origH {
				scaleX := squareSize / origW
				scaleY := squareSize / origH
				rescaled := *detail
				rescaled.Placements = make([]models.HydratedMapPlacement, len(detail.Placements))
				for i, p := range detail.Placements {
					p.PosX = math.Round(p.PosX * scaleX)
					p.PosY = math.Round(p.PosY * scaleY)
					rescaled.Placements[i] = p
				}
				detail = &rescaled
			}
			w.maxFloatingObjects = detail.MaxFloatingObjects
			if w.maxFloatingObjects < 0 {
				w.maxFloatingObjects = 0
			}
			intervalSec := detail.FloatSpawnIntervalSec
			if intervalSec < 0.5 {
				intervalSec = 4.0
			}
			w.floatSpawnInterval = int(math.Round(intervalSec * float64(TickRateHz)))
			w.hydratePermanentPlacements(detail, bpSnap, resSnap)
		}
	}

	// Seed initial floating objects strictly from map_env_spawn_pool (0 entries -> 0 floaters)
	for i := 0; i < w.maxFloatingObjects; i++ {
		if !w.spawnDynamicFromPool(true) {
			break
		}
	}

	log.Printf("🗺️ envphysics: Arena map #%d ready (%.0fx%.0f, %d total objects, maxFloating=%d, poolEntries=%d)",
		mapID, w.ArenaWidth, w.ArenaHeight, len(w.Objects), w.maxFloatingObjects, len(w.mapPoolEntries))
	return w
}

func (w *World) hydratePermanentPlacements(
	detail *models.UniversalMapDetail,
	bpMap map[int]models.EnvBlueprint,
	resources map[string]models.SPAResource,
) {
	placementIDToObj := make(map[int]*ActiveEnvObject, len(detail.Placements))

	// Pass 1: Instantiate every placed blueprint as permanent
	for _, hp := range detail.Placements {
		var bp models.EnvBlueprint
		if hp.Blueprint != nil {
			bp = *hp.Blueprint
		} else if cached, ok := bpMap[hp.BlueprintID]; ok {
			bp = cached
		} else {
			continue
		}

		scale := hp.Scale
		if scale <= 0 {
			scale = 1.0
		}
		br := bp.BoundingRadius * scale
		if br < 40 {
			br = 40
		}
		scaledPhys := bp.PhysicsProfile
		scaledPhys.GravityRadius *= scale
		scaledPhys.RepulsionRadius *= scale

		w.nextObjectID++
		obj := &ActiveEnvObject{
			ID:             w.nextObjectID,
			BlueprintID:    bp.BlueprintID,
			IsPermanent:    true,
			ObjectType:     bp.ObjectType,
			ObjectTypeCode: ParseObjectType(bp.ObjectType),
			Center:         Vec2{X: hp.PosX, Y: hp.PosY},
			Vel:            Vec2{X: hp.VelX, Y: hp.VelY},
			Angle:          hp.Angle,
			SpinRate:       bp.MotionProfile.SpinRate,
			Scale:          scale,
			BoundingRadius: br,
			WrapsRemaining: 999999,
			OrbitRadius:    hp.OrbitRadius,
			OrbitSpeed:     hp.OrbitSpeed,
			OrbitAngle:     hp.Angle,
			Physics:        scaledPhys,
			Motion:         bp.MotionProfile,
			Components:     make([]*EnvComponent, 0, len(bp.Components)),
		}
		w.populateComponents(obj, bp.Components, scale, resources)
		w.updateComponentPositions(obj)
		w.Objects = append(w.Objects, obj)
		placementIDToObj[hp.PlacementID] = obj
	}

	// Pass 2: Wire parent_placement_id orbital links
	for _, hp := range detail.Placements {
		if hp.ParentPlacementID != nil {
			childObj := placementIDToObj[hp.PlacementID]
			parentObj := placementIDToObj[*hp.ParentPlacementID]
			if childObj != nil && parentObj != nil && childObj.ID != parentObj.ID {
				childObj.ParentObjectID = parentObj.ID
				if childObj.OrbitRadius <= 0 {
					childObj.OrbitRadius = math.Hypot(childObj.Center.X-parentObj.Center.X, childObj.Center.Y-parentObj.Center.Y)
				}
				childObj.OrbitAngle = math.Atan2(childObj.Center.Y-parentObj.Center.Y, childObj.Center.X-parentObj.Center.X)
			}
		}
	}

	log.Printf("🌌 envphysics: loaded %d env objects for map #%d (%.0fx%.0f)",
		len(w.Objects), detail.ID, w.ArenaWidth, w.ArenaHeight)
}

// StepDynamic advances drifting/orbiting objects and periodic Comet transits.
// Returns IDs of objects that wrapped or expired this tick so harvesters detach cleanly.
func (w *World) StepDynamic() map[uint32]bool {
	detached := make(map[uint32]bool)
	targetCount := w.targetClusterCount
	if targetCount <= 0 {
		targetCount = 6
	}

	expiredParents := make(map[uint32]bool)
	parentByID := make(map[uint32]*ActiveEnvObject, len(w.Objects))

	for _, obj := range w.Objects {
		if obj.ParentObjectID != 0 {
			continue
		}
		obj.Center.X += obj.Vel.X
		obj.Center.Y += obj.Vel.Y
		obj.Angle += obj.SpinRate

		wrapped, expired := w.checkWrap(obj)
		if wrapped || expired {
			detached[obj.ID] = true
		}
		if expired {
			expiredParents[obj.ID] = true
			continue
		}
		parentByID[obj.ID] = obj
		w.updateComponentPositions(obj)
	}

	alive := w.Objects[:0]
	for _, obj := range w.Objects {
		if obj.ParentObjectID == 0 {
			if expiredParents[obj.ID] {
				continue
			}
			alive = append(alive, obj)
			continue
		}
		parent, ok := parentByID[obj.ParentObjectID]
		if !ok || expiredParents[obj.ParentObjectID] {
			detached[obj.ID] = true
			continue
		}
		if detached[obj.ParentObjectID] {
			detached[obj.ID] = true
		}
		prevX, prevY := obj.Center.X, obj.Center.Y
		obj.OrbitAngle += obj.OrbitSpeed
		obj.Angle += obj.SpinRate
		obj.Center.X = parent.Center.X + math.Cos(obj.OrbitAngle)*obj.OrbitRadius
		obj.Center.Y = parent.Center.Y + math.Sin(obj.OrbitAngle)*obj.OrbitRadius
		obj.Vel.X = obj.Center.X - prevX
		obj.Vel.Y = obj.Center.Y - prevY
		w.updateComponentPositions(obj)
		alive = append(alive, obj)
	}
	w.Objects = alive

	driftCount := 0
	for _, obj := range w.Objects {
		if !obj.IsPermanent && obj.ParentObjectID == 0 && obj.Motion.Mode != "transient_transit" && obj.ObjectType != "comet" {
			driftCount++
		}
	}
	if w.isArenaMapMode {
		if driftCount < w.maxFloatingObjects {
			if w.floatSpawnCooldown > 0 {
				w.floatSpawnCooldown--
			} else if w.spawnDynamicFromPool(false) {
				w.floatSpawnCooldown = w.floatSpawnInterval
			}
		}
	} else {
		for driftCount < targetCount {
			if !w.spawnDynamicFromPool(false) {
				break
			}
			driftCount++
		}
	}

	w.stepCometSpawner()
	return detached
}

type poolCandidate struct {
	poolID        int
	blueprint     models.EnvBlueprint
	spawnWeight   int
	maxConcurrent int
	scaleOverride *float64
	speedMin      *float64
	speedMax      *float64
	minWraps      *int
	maxWraps      *int
}

func (w *World) collectActivePoolCandidates(transientOnly bool) ([]poolCandidate, map[int]models.EnvBlueprint) {
	bpMap := w.blueprints

	// Arena Map Mode: strictly use map_env_spawn_pool for this map_id (0 entries -> 0 spawns).
	if w.isArenaMapMode {
		out := make([]poolCandidate, 0, len(w.mapPoolEntries))
		for _, e := range w.mapPoolEntries {
			if !e.IsEnabled {
				continue
			}
			bp, ok := bpMap[e.BlueprintID]
			if !ok || !bp.IsEnabled || len(bp.Components) == 0 {
				continue
			}
			isTransient := bp.MotionProfile.Mode == "transient_transit" || bp.ObjectType == "comet"
			if isTransient != transientOnly {
				continue
			}
			out = append(out, poolCandidate{
				poolID:        e.PoolID,
				blueprint:     bp,
				spawnWeight:   e.SpawnWeight,
				maxConcurrent: e.MaxConcurrent,
				scaleOverride: e.ScaleOverride,
				speedMin:      e.SpeedMin,
				speedMax:      e.SpeedMax,
				minWraps:      e.MinWraps,
				maxWraps:      e.MaxWraps,
			})
		}
		return out, bpMap
	}

	// Procedural fallback mode: spawn from enabled env_blueprints
	out := make([]poolCandidate, 0, len(bpMap))
	for _, bp := range bpMap {
		if !bp.IsEnabled || len(bp.Components) == 0 {
			continue
		}
		isTransient := bp.MotionProfile.Mode == "transient_transit" || bp.ObjectType == "comet"
		if isTransient != transientOnly {
			continue
		}
		out = append(out, poolCandidate{
			poolID:        bp.BlueprintID,
			blueprint:     bp,
			spawnWeight:   10,
			maxConcurrent: 2,
		})
	}
	return out, bpMap
}

func (w *World) spawnDynamicFromPool(placeInside bool) bool {
	cands, bpMap := w.collectActivePoolCandidates(false)
	if len(cands) == 0 {
		return false
	}

	activeByPool := make(map[int]int)
	for _, obj := range w.Objects {
		if !obj.IsPermanent && obj.ParentObjectID == 0 {
			activeByPool[obj.PoolID]++
		}
	}

	eligible := make([]poolCandidate, 0, len(cands))
	totalWeight := 0
	for _, c := range cands {
		if c.maxConcurrent > 0 && activeByPool[c.poolID] >= c.maxConcurrent {
			continue
		}
		eligible = append(eligible, c)
		totalWeight += c.spawnWeight
	}
	if len(eligible) == 0 || totalWeight <= 0 {
		return false
	}

	roll := rand.Intn(totalWeight)
	chosen := eligible[0]
	for _, c := range eligible {
		roll -= c.spawnWeight
		if roll < 0 {
			chosen = c
			break
		}
	}

	w.instantiateDynamicObject(chosen, placeInside, bpMap)
	return true
}

func (w *World) stepCometSpawner() {
	if w.cometCooldownTicks > 0 {
		w.cometCooldownTicks--
		return
	}

	cands, bpMap := w.collectActivePoolCandidates(true)
	if len(cands) == 0 {
		w.cometCooldownTicks = 20 * TickRateHz
		return
	}

	activeByPool := make(map[int]int)
	for _, obj := range w.Objects {
		activeByPool[obj.PoolID]++
	}

	eligible := make([]poolCandidate, 0, len(cands))
	totalW := 0
	for _, c := range cands {
		if c.maxConcurrent > 0 && activeByPool[c.poolID] >= c.maxConcurrent {
			continue
		}
		eligible = append(eligible, c)
		totalW += c.spawnWeight
	}
	if len(eligible) == 0 || totalW <= 0 {
		w.cometCooldownTicks = 12 * TickRateHz
		return
	}

	roll := rand.Intn(totalW)
	chosen := eligible[0]
	for _, c := range eligible {
		roll -= c.spawnWeight
		if roll < 0 {
			chosen = c
			break
		}
	}

	w.instantiateDynamicObject(chosen, false, bpMap)
	cd := chosen.blueprint.MotionProfile.TransitCooldownSeconds
	if cd <= 0 {
		cd = 28
	}
	w.cometCooldownTicks = cd * TickRateHz
}

func (w *World) instantiateDynamicObject(cand poolCandidate, placeInside bool, bpMap map[int]models.EnvBlueprint) *ActiveEnvObject {
	resources := w.resources

	bp := cand.blueprint
	mot := bp.MotionProfile

	speedMin, speedMax := mot.SpeedMin, mot.SpeedMax
	if cand.speedMin != nil {
		speedMin = *cand.speedMin
	}
	if cand.speedMax != nil {
		speedMax = *cand.speedMax
	}
	if speedMax < speedMin {
		speedMax = speedMin
	}

	minWraps, maxWraps := mot.MinWraps, mot.MaxWraps
	if cand.minWraps != nil {
		minWraps = *cand.minWraps
	}
	if cand.maxWraps != nil {
		maxWraps = *cand.maxWraps
	}
	if maxWraps < minWraps {
		maxWraps = minWraps
	}

	scale := mot.ScaleMin
	if scale <= 0 {
		scale = 1.0
	}
	if mot.ScaleMax > scale {
		scale += rand.Float64() * (mot.ScaleMax - scale)
	}
	if cand.scaleOverride != nil && *cand.scaleOverride > 0 {
		scale *= *cand.scaleOverride
	}

	speed := speedMin
	if speedMax > speedMin {
		speed += rand.Float64() * (speedMax - speedMin)
	}
	wraps := minWraps
	if maxWraps > minWraps {
		wraps += rand.Intn(maxWraps - minWraps + 1)
	}

	br := bp.BoundingRadius * scale
	if br < 40 {
		br = 40
	}

	var center Vec2
	var driftAngle float64
	if placeInside {
		padX := math.Min(360, w.ArenaWidth*0.2)
		padY := math.Min(280, w.ArenaHeight*0.2)
		center = Vec2{
			X: padX + rand.Float64()*(w.ArenaWidth-padX*2),
			Y: padY + rand.Float64()*(w.ArenaHeight-padY*2),
		}
		driftAngle = rand.Float64() * 2 * math.Pi
	} else {
		center, driftAngle = w.randomOffscreenEntry(br)
	}

	spin := mot.SpinRate
	if rand.Float64() < 0.5 {
		spin = -spin
	}

	scaledPhys := bp.PhysicsProfile
	scaledPhys.GravityRadius *= scale
	scaledPhys.RepulsionRadius *= scale

	w.nextObjectID++
	obj := &ActiveEnvObject{
		ID:             w.nextObjectID,
		BlueprintID:    bp.BlueprintID,
		PoolID:         cand.poolID,
		ObjectType:     bp.ObjectType,
		ObjectTypeCode: ParseObjectType(bp.ObjectType),
		Center:         center,
		Vel:            Vec2{X: math.Cos(driftAngle) * speed, Y: math.Sin(driftAngle) * speed},
		Angle:          rand.Float64() * 2 * math.Pi,
		SpinRate:       spin,
		Scale:          scale,
		BoundingRadius: br,
		WrapsRemaining: wraps,
		Physics:        scaledPhys,
		Motion:         mot,
		Components:     make([]*EnvComponent, 0, len(bp.Components)),
	}

	w.populateComponents(obj, bp.Components, scale, resources)
	w.updateComponentPositions(obj)
	w.Objects = append(w.Objects, obj)

	// Spawn attached Orbiting Children (e.g., orbiting moons)
	for _, chSpec := range bp.OrbitingChildren {
		childBp, ok := bpMap[chSpec.ChildBlueprintID]
		if !ok || len(childBp.Components) == 0 {
			continue
		}
		cScale := chSpec.Scale
		if cScale <= 0 {
			cScale = 1.0
		}
		effScale := cScale * scale
		orbitR := chSpec.OrbitRadius * scale
		startAng := chSpec.StartAngle

		w.nextObjectID++
		childObj := &ActiveEnvObject{
			ID:             w.nextObjectID,
			BlueprintID:    childBp.BlueprintID,
			ObjectType:     childBp.ObjectType,
			ObjectTypeCode: ParseObjectType(childBp.ObjectType),
			Center: Vec2{
				X: obj.Center.X + math.Cos(startAng)*orbitR,
				Y: obj.Center.Y + math.Sin(startAng)*orbitR,
			},
			Vel:            obj.Vel,
			Angle:          rand.Float64() * 2 * math.Pi,
			SpinRate:       childBp.MotionProfile.SpinRate,
			Scale:          effScale,
			BoundingRadius: childBp.BoundingRadius * effScale,
			ParentObjectID: obj.ID,
			OrbitRadius:    orbitR,
			OrbitSpeed:     chSpec.OrbitSpeed,
			OrbitAngle:     startAng,
			Physics:        childBp.PhysicsProfile,
			Motion:         childBp.MotionProfile,
			Components:     make([]*EnvComponent, 0, len(childBp.Components)),
		}
		childObj.Physics.GravityRadius *= effScale
		childObj.Physics.RepulsionRadius *= effScale
		w.populateComponents(childObj, childBp.Components, effScale, resources)
		w.updateComponentPositions(childObj)
		w.Objects = append(w.Objects, childObj)
	}

	return obj
}

func (w *World) populateComponents(
	obj *ActiveEnvObject,
	specs []models.EnvComponentSpec,
	scale float64,
	resources map[string]models.SPAResource,
) {
	for _, spec := range specs {
		w.nextComponentID++
		resKey := ""
		var resEnum uint8
		colorHex := ""
		if spec.ColorHex != nil {
			colorHex = *spec.ColorHex
		}
		if spec.IsNode {
			if rolled, ok := rollResourceForSlot(obj.ObjectType, spec.SlotTier, spec.PinnedResource, resources, w.allowedTypesByResKey); ok {
				resKey = rolled.ResourceKey
				resEnum = uint8(rolled.EnumCode)
				if colorHex == "" {
					colorHex = rolled.ColorHex
				}
			}
		}
		obj.Components = append(obj.Components, &EnvComponent{
			ID:               w.nextComponentID,
			ObjectID:         obj.ID,
			Kind:             spec.Kind,
			KindCode:         ParseComponentKind(spec.Kind),
			LocalDX:          spec.DX * scale,
			LocalDY:          spec.DY * scale,
			Radius:           spec.Radius * scale,
			InnerRadius:      spec.InnerRadius * scale,
			IsNode:           spec.IsNode,
			ResourceKey:      resKey,
			ResourceEnumCode: resEnum,
			ColorHex:         colorHex,
		})
	}
}

// isResourceAllowedOnObjectType treats PostgreSQL spa_resources.allowed_object_types as the single source of truth.
func isResourceAllowedOnObjectType(resourceKey, objectType string, allowedByRes map[string][]string) bool {
	if objectType == "" || len(allowedByRes) == 0 {
		return true
	}
	allowed, ok := allowedByRes[resourceKey]
	if !ok || len(allowed) == 0 {
		return true
	}
	for _, t := range allowed {
		if t == objectType {
			return true
		}
	}
	return false
}

func rollResourceForSlot(
	objectType string,
	slotTier *string,
	pinned *string,
	resources map[string]models.SPAResource,
	allowedByRes map[string][]string,
) (models.SPAResource, bool) {
	if pinned != nil && *pinned != "" {
		if r, ok := resources[*pinned]; ok && isResourceAllowedOnObjectType(r.ResourceKey, objectType, allowedByRes) {
			return r, true
		}
	}
	tierFilter := ""
	if slotTier != nil && *slotTier != "" && *slotTier != "any" {
		tierFilter = *slotTier
	}

	pickFrom := func(applyTier bool) (models.SPAResource, bool) {
		candidates := make([]models.SPAResource, 0, len(resources))
		totalWeight := 0
		for _, r := range resources {
			if !isResourceAllowedOnObjectType(r.ResourceKey, objectType, allowedByRes) {
				continue
			}
			if applyTier && tierFilter != "" && r.Tier != tierFilter {
				continue
			}
			candidates = append(candidates, r)
			totalWeight += r.SpawnWeight
		}
		if len(candidates) == 0 || totalWeight <= 0 {
			return models.SPAResource{}, false
		}
		pick := rand.Intn(totalWeight)
		for _, r := range candidates {
			pick -= r.SpawnWeight
			if pick < 0 {
				return r, true
			}
		}
		return candidates[0], true
	}

	if r, ok := pickFrom(true); ok {
		return r, true
	}
	return pickFrom(false)
}

func (w *World) checkWrap(obj *ActiveEnvObject) (wrapped bool, expired bool) {
	br := obj.BoundingRadius
	outLeft := obj.Center.X < -br && obj.Vel.X < 0
	outRight := obj.Center.X > w.ArenaWidth+br && obj.Vel.X > 0
	outTop := obj.Center.Y < -br && obj.Vel.Y < 0
	outBottom := obj.Center.Y > w.ArenaHeight+br && obj.Vel.Y > 0
	if !outLeft && !outRight && !outTop && !outBottom {
		return false, false
	}
	if obj.IsPermanent {
		if outLeft {
			obj.Center.X = w.ArenaWidth + br
		} else if outRight {
			obj.Center.X = -br
		}
		if outTop {
			obj.Center.Y = w.ArenaHeight + br
		} else if outBottom {
			obj.Center.Y = -br
		}
		return true, false
	}
	if obj.Motion.Mode == "transient_transit" || obj.ObjectType == "comet" || obj.WrapsRemaining <= 0 {
		return false, true
	}
	obj.WrapsRemaining--
	if outLeft {
		obj.Center.X = w.ArenaWidth + br
	} else if outRight {
		obj.Center.X = -br
	}
	if outTop {
		obj.Center.Y = w.ArenaHeight + br
	} else if outBottom {
		obj.Center.Y = -br
	}
	return true, false
}

func (w *World) updateComponentPositions(obj *ActiveEnvObject) {
	cosA := math.Cos(obj.Angle)
	sinA := math.Sin(obj.Angle)
	for _, c := range obj.Components {
		rx := c.LocalDX*cosA - c.LocalDY*sinA
		ry := c.LocalDX*sinA + c.LocalDY*cosA
		c.Pos.X = obj.Center.X + rx
		c.Pos.Y = obj.Center.Y + ry
		c.Vel = obj.Vel
	}
}

func (w *World) randomOffscreenEntry(br float64) (Vec2, float64) {
	edge := rand.Intn(4)
	var pos Vec2
	switch edge {
	case 0:
		pos = Vec2{X: 300 + rand.Float64()*(w.ArenaWidth-600), Y: -br}
	case 1:
		pos = Vec2{X: 300 + rand.Float64()*(w.ArenaWidth-600), Y: w.ArenaHeight + br}
	case 2:
		pos = Vec2{X: -br, Y: 250 + rand.Float64()*(w.ArenaHeight-500)}
	default:
		pos = Vec2{X: w.ArenaWidth + br, Y: 250 + rand.Float64()*(w.ArenaHeight-500)}
	}
	tx := w.ArenaWidth*0.25 + rand.Float64()*(w.ArenaWidth*0.5)
	ty := w.ArenaHeight*0.25 + rand.Float64()*(w.ArenaHeight*0.5)
	return pos, math.Atan2(ty-pos.Y, tx-pos.X)
}

// --- SHARED QUERIES: RESOURCE NODES & LINE OF SIGHT ---

func (w *World) FindComponentByID(compID uint32) (*EnvComponent, bool) {
	for _, obj := range w.Objects {
		for _, c := range obj.Components {
			if c.ID == compID {
				inBounds := c.Pos.X >= 40 && c.Pos.X <= w.ArenaWidth-40 &&
					c.Pos.Y >= 40 && c.Pos.Y <= w.ArenaHeight-40
				return c, inBounds
			}
		}
	}
	return nil, false
}

// FindNearestResourceNode returns the nearest in-bounds resource node matching harvesterClass.
// When harvesterClass is empty (""), any valid resource node is eligible (non-specialty fallback).
func (w *World) FindNearestResourceNode(pos Vec2, harvesterClass string) (*EnvComponent, bool) {
	resources := w.resources

	var best *EnvComponent
	bestDist := math.MaxFloat64

	for _, obj := range w.Objects {
		for _, c := range obj.Components {
			if !c.IsNode || c.ResourceKey == "" {
				continue
			}
			if c.Pos.X < 60 || c.Pos.X > w.ArenaWidth-60 || c.Pos.Y < 60 || c.Pos.Y > w.ArenaHeight-60 {
				continue
			}
			res, ok := resources[c.ResourceKey]
			if !ok || (harvesterClass != "" && res.HarvesterUnitClass != harvesterClass) {
				continue
			}
			d := math.Hypot(c.Pos.X-pos.X, c.Pos.Y-pos.Y)
			if d < bestDist {
				bestDist = d
				best = c
			}
		}
	}
	return best, best != nil
}

func (w *World) HasLineOfSight(a, b Vec2) bool {
	dx := b.X - a.X
	dy := b.Y - a.Y
	lenSq := dx*dx + dy*dy
	if lenSq <= 1.0 {
		return true
	}
	for _, obj := range w.Objects {
		if obj.Physics.ProjectileBehavior != "block" {
			continue
		}
		if !segmentIntersectsCircle(a, dx, dy, lenSq, obj.Center, obj.BoundingRadius) {
			continue
		}
		for _, c := range obj.Components {
			if !IsSolidBlockingComponent(c.Kind) {
				continue
			}
			if segmentIntersectsCircle(a, dx, dy, lenSq, c.Pos, c.Radius) {
				return false
			}
		}
	}
	return true
}

func segmentIntersectsCircle(a Vec2, dx, dy, lenSq float64, center Vec2, radius float64) bool {
	if radius <= 0 {
		return false
	}
	t := ((center.X-a.X)*dx + (center.Y-a.Y)*dy) / lenSq
	if t < 0 {
		t = 0
	} else if t > 1 {
		t = 1
	}
	ox := center.X - (a.X + t*dx)
	oy := center.Y - (a.Y + t*dy)
	return ox*ox+oy*oy < radius*radius
}
