package db

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"log"
	"math"
	"sort"
	"strconv"
	"sync"
	"time"

	"github.com/lib/pq"
	"space-pirates-arena-server/internal/models"
)

// EnvConfigCache holds thread-safe in-memory environment blueprints and per-map floating spawn pools for 60Hz rooms.
type EnvConfigCache struct {
	Mu            sync.RWMutex
	Blueprints    map[int]models.EnvBlueprint
	BlueprintList []models.EnvBlueprint
	MapSpawnPools map[int][]models.MapEnvSpawnPoolEntry // key: map_id (per-map floating spawn pools)
}

var EnvCache = &EnvConfigCache{
	Blueprints:    make(map[int]models.EnvBlueprint),
	BlueprintList: make([]models.EnvBlueprint, 0),
	MapSpawnPools: make(map[int][]models.MapEnvSpawnPoolEntry),
}

// ComputeEnvBoundingRadius computes the enclosing local radius including all geometry components
// and any attached orbiting child blueprints (e.g., orbital moons).
func ComputeEnvBoundingRadius(bp *models.EnvBlueprint, bpByID map[int]models.EnvBlueprint) float64 {
	maxR := 60.0
	for _, c := range bp.Components {
		edge := math.Hypot(c.DX, c.DY) + c.Radius
		if edge > maxR {
			maxR = edge
		}
	}
	for _, child := range bp.OrbitingChildren {
		childScale := child.Scale
		if childScale <= 0 {
			childScale = 1.0
		}
		childRadius := 45.0
		if bpByID != nil {
			if target, ok := bpByID[child.ChildBlueprintID]; ok && target.BoundingRadius > 0 {
				childRadius = target.BoundingRadius
			}
		}
		edge := math.Abs(child.OrbitRadius) + childRadius*childScale
		if edge > maxR {
			maxR = edge
		}
	}
	return math.Ceil(maxR)
}

// LoadEnvCache loads all env_blueprints and map_env_spawn_pool entries from PostgreSQL into db.EnvCache.
func LoadEnvCache() error {
	blueprints, err := GetAllEnvBlueprints(true)
	if err != nil {
		return fmt.Errorf("load env_blueprints: %w", err)
	}

	bpMap := make(map[int]models.EnvBlueprint, len(blueprints))
	for _, bp := range blueprints {
		bpMap[bp.BlueprintID] = bp
	}

	// Load per-map floating spawn pools (map_env_spawn_pool)
	mapSpawnPools := make(map[int][]models.MapEnvSpawnPoolEntry)
	mapPoolCount := 0
	mpRows, mpErr := Conn.Query(
		`SELECT pool_id, map_id, blueprint_id, spawn_weight, max_concurrent,
		        scale_override, speed_min, speed_max, min_wraps, max_wraps, is_enabled
		 FROM map_env_spawn_pool
		 ORDER BY map_id ASC, pool_id ASC`,
	)
	if mpErr != nil {
		return fmt.Errorf("load map_env_spawn_pool: %w", mpErr)
	}
	defer mpRows.Close()

	for mpRows.Next() {
		var e models.MapEnvSpawnPoolEntry
		if scanErr := mpRows.Scan(
			&e.PoolID, &e.MapID, &e.BlueprintID, &e.SpawnWeight, &e.MaxConcurrent,
			&e.ScaleOverride, &e.SpeedMin, &e.SpeedMax, &e.MinWraps, &e.MaxWraps, &e.IsEnabled,
		); scanErr == nil {
			if bp, ok := bpMap[e.BlueprintID]; ok {
				bpCopy := bp
				e.Blueprint = &bpCopy
			}
			mapSpawnPools[e.MapID] = append(mapSpawnPools[e.MapID], e)
			mapPoolCount++
		}
	}

	EnvCache.Mu.Lock()
	EnvCache.Blueprints = bpMap
	EnvCache.BlueprintList = blueprints
	EnvCache.MapSpawnPools = mapSpawnPools
	EnvCache.Mu.Unlock()

	log.Printf("🌌 Loaded EnvCache: %d blueprints, %d map_env_spawn_pool entries", len(blueprints), mapPoolCount)
	return nil
}

// GetAllEnvBlueprints fetches all blueprints from PostgreSQL (used by EnvCache).
func GetAllEnvBlueprints(includeDisabled bool) ([]models.EnvBlueprint, error) {
	return queryEnvBlueprints(includeDisabled, 0, true)
}

// ListEnvBlueprintsForViewer fetches blueprints visible to viewerPlayerID.
// When includeAllPrivate is true (house_admin/super_admin), all private blueprints are included.
func ListEnvBlueprintsForViewer(includeDisabled bool, viewerPlayerID int, includeAllPrivate bool) ([]models.EnvBlueprint, error) {
	return queryEnvBlueprints(includeDisabled, viewerPlayerID, includeAllPrivate)
}

func queryEnvBlueprints(includeDisabled bool, viewerPlayerID int, includeAllPrivate bool) ([]models.EnvBlueprint, error) {
	query := `SELECT eb.blueprint_id, eb.name, eb.object_type, COALESCE(eb.visual_preset, ''),
	                 eb.components, eb.orbiting_children, eb.physics_profile, eb.motion_profile,
	                 eb.bounding_radius, eb.is_enabled, eb.owner_player_id,
	                 COALESCE(u.username, ''), eb.is_universal
	          FROM env_blueprints eb
	          LEFT JOIN players u ON u.id = eb.owner_player_id`
	conds := make([]string, 0, 2)
	args := make([]interface{}, 0, 1)
	if !includeDisabled {
		conds = append(conds, `eb.is_enabled = TRUE`)
	}
	if !includeAllPrivate {
		if viewerPlayerID > 0 {
			args = append(args, viewerPlayerID)
			conds = append(conds, fmt.Sprintf(`(eb.is_universal = TRUE OR eb.owner_player_id = $%d)`, len(args)))
		} else {
			conds = append(conds, `eb.is_universal = TRUE`)
		}
	}
	if len(conds) > 0 {
		query += ` WHERE ` + conds[0]
		for _, c := range conds[1:] {
			query += ` AND ` + c
		}
	}
	query += ` ORDER BY eb.blueprint_id ASC`

	rows, err := Conn.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	list := make([]models.EnvBlueprint, 0)
	for rows.Next() {
		var bp models.EnvBlueprint
		var compRaw, childRaw, physRaw, motRaw []byte
		var ownerID sql.NullInt64
		if err := rows.Scan(
			&bp.BlueprintID, &bp.Name, &bp.ObjectType, &bp.VisualPreset,
			&compRaw, &childRaw, &physRaw, &motRaw,
			&bp.BoundingRadius, &bp.IsEnabled, &ownerID,
			&bp.OwnerUsername, &bp.IsUniversal,
		); err != nil {
			return nil, err
		}
		if ownerID.Valid {
			v := int(ownerID.Int64)
			bp.OwnerPlayerID = &v
		}
		bp.Components = make([]models.EnvComponentSpec, 0)
		bp.OrbitingChildren = make([]models.OrbitingChildSpec, 0)
		_ = json.Unmarshal(compRaw, &bp.Components)
		_ = json.Unmarshal(childRaw, &bp.OrbitingChildren)
		_ = json.Unmarshal(physRaw, &bp.PhysicsProfile)
		_ = json.Unmarshal(motRaw, &bp.MotionProfile)
		if bp.PhysicsProfile.ImmuneUnitClasses == nil {
			bp.PhysicsProfile.ImmuneUnitClasses = make([]string, 0)
		}
		if bp.PhysicsProfile.VisualRangeMult <= 0 {
			bp.PhysicsProfile.VisualRangeMult = 1.0
		}
		if bp.PhysicsProfile.ProjectileBehavior == "" {
			bp.PhysicsProfile.ProjectileBehavior = "block"
		}
		if bp.MotionProfile.Mode == "" {
			bp.MotionProfile.Mode = "drift_wrap"
		}
		list = append(list, bp)
	}
	return list, nil
}

// UpsertEnvBlueprint inserts or updates a blueprint in env_blueprints and refreshes EnvCache.
func UpsertEnvBlueprint(bp *models.EnvBlueprint) (int, error) {
	if bp.ObjectType == "command_base" {
		return 0, fmt.Errorf("command_base presets are locked and non-customizable")
	}
	if bp.BlueprintID > 0 {
		EnvCache.Mu.RLock()
		existing, ok := EnvCache.Blueprints[bp.BlueprintID]
		EnvCache.Mu.RUnlock()
		if ok && existing.ObjectType == "command_base" {
			return 0, fmt.Errorf("command_base presets are locked and non-customizable")
		}
	}
	if bp.Components == nil {
		bp.Components = make([]models.EnvComponentSpec, 0)
	}
	if bp.OrbitingChildren == nil {
		bp.OrbitingChildren = make([]models.OrbitingChildSpec, 0)
	}
	if bp.PhysicsProfile.ImmuneUnitClasses == nil {
		bp.PhysicsProfile.ImmuneUnitClasses = make([]string, 0)
	}
	if bp.PhysicsProfile.VisualRangeMult <= 0 {
		bp.PhysicsProfile.VisualRangeMult = 1.0
	}
	if bp.PhysicsProfile.ProjectileBehavior == "" {
		bp.PhysicsProfile.ProjectileBehavior = "block"
	}
	if bp.MotionProfile.Mode == "" {
		bp.MotionProfile.Mode = "drift_wrap"
	}

	EnvCache.Mu.RLock()
	bp.BoundingRadius = ComputeEnvBoundingRadius(bp, EnvCache.Blueprints)
	EnvCache.Mu.RUnlock()

	compBytes, err := json.Marshal(bp.Components)
	if err != nil {
		return 0, err
	}
	childBytes, err := json.Marshal(bp.OrbitingChildren)
	if err != nil {
		return 0, err
	}
	physBytes, err := json.Marshal(bp.PhysicsProfile)
	if err != nil {
		return 0, err
	}
	motBytes, err := json.Marshal(bp.MotionProfile)
	if err != nil {
		return 0, err
	}

	var id int
	if bp.BlueprintID > 0 {
		err = Conn.QueryRow(
			`UPDATE env_blueprints
			 SET name = $1, object_type = $2, components = $3, orbiting_children = $4,
			     physics_profile = $5, motion_profile = $6, bounding_radius = $7,
			     is_enabled = $8, updated_at = NOW()
			 WHERE blueprint_id = $9
			 RETURNING blueprint_id`,
			bp.Name, bp.ObjectType, compBytes, childBytes,
			physBytes, motBytes, bp.BoundingRadius, bp.IsEnabled, bp.BlueprintID,
		).Scan(&id)
	} else {
		var ownerArg interface{}
		if bp.OwnerPlayerID != nil && *bp.OwnerPlayerID > 0 {
			ownerArg = *bp.OwnerPlayerID
		}
		err = Conn.QueryRow(
			`INSERT INTO env_blueprints (
				name, object_type, components, orbiting_children,
				physics_profile, motion_profile, bounding_radius, is_enabled,
				owner_player_id, is_universal
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
			RETURNING blueprint_id`,
			bp.Name, bp.ObjectType, compBytes, childBytes,
			physBytes, motBytes, bp.BoundingRadius, bp.IsEnabled,
			ownerArg, bp.IsUniversal,
		).Scan(&id)
	}
	if err != nil {
		return 0, err
	}

	_ = LoadEnvCache()
	return id, nil
}

// DeleteEnvBlueprint removes a blueprint by ID and refreshes EnvCache.
func DeleteEnvBlueprint(blueprintID int) error {
	EnvCache.Mu.RLock()
	existing, ok := EnvCache.Blueprints[blueprintID]
	EnvCache.Mu.RUnlock()
	if ok && existing.ObjectType == "command_base" {
		return fmt.Errorf("command_base presets are locked and cannot be deleted")
	}
	_, err := Conn.Exec(`DELETE FROM env_blueprints WHERE blueprint_id = $1`, blueprintID)
	if err != nil {
		return err
	}
	_ = LoadEnvCache()
	return nil
}

// GetMapEnvPlacements returns all environment placements for a map_id.
func GetMapEnvPlacements(mapID int) ([]models.MapEnvPlacement, error) {
	rows, err := Conn.Query(
		`SELECT placement_id, map_id, blueprint_id, pos_x, pos_y, scale, angle,
		        vel_x, vel_y, parent_placement_id, orbit_radius, orbit_speed, overrides
		 FROM map_env_placements
		 WHERE map_id = $1
		 ORDER BY placement_id ASC`,
		mapID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	list := make([]models.MapEnvPlacement, 0)
	for rows.Next() {
		var p models.MapEnvPlacement
		var ov []byte
		if err := rows.Scan(
			&p.PlacementID, &p.MapID, &p.BlueprintID, &p.PosX, &p.PosY, &p.Scale, &p.Angle,
			&p.VelX, &p.VelY, &p.ParentPlacementID, &p.OrbitRadius, &p.OrbitSpeed, &ov,
		); err != nil {
			return nil, err
		}
		if len(ov) > 0 {
			p.Overrides = json.RawMessage(ov)
		}
		list = append(list, p)
	}
	return list, nil
}

// ReplaceMapEnvPlacements atomically replaces all map_env_placements for mapID,
// resolving parentIndex links for newly created orbital moons in two passes.
func ReplaceMapEnvPlacements(mapID int, placements []models.MapEnvPlacement) ([]models.MapEnvPlacement, error) {
	tx, err := Conn.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	if _, err := tx.Exec(`DELETE FROM map_env_placements WHERE map_id = $1`, mapID); err != nil {
		return nil, err
	}

	insertedIDs := make([]int, len(placements))
	for i := range placements {
		p := &placements[i]
		scale := p.Scale
		if scale <= 0 {
			scale = 1.0
		}
		ov := []byte("{}")
		if len(p.Overrides) > 0 {
			ov = p.Overrides
		}
		var newID int
		err := tx.QueryRow(
			`INSERT INTO map_env_placements (
				map_id, blueprint_id, pos_x, pos_y, scale, angle,
				vel_x, vel_y, parent_placement_id, orbit_radius, orbit_speed, overrides
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NULL,$9,$10,$11)
			RETURNING placement_id`,
			mapID, p.BlueprintID, p.PosX, p.PosY, scale, p.Angle,
			p.VelX, p.VelY, p.OrbitRadius, p.OrbitSpeed, ov,
		).Scan(&newID)
		if err != nil {
			return nil, err
		}
		insertedIDs[i] = newID
		p.PlacementID = newID
		p.MapID = mapID
		p.Scale = scale
	}

	for i := range placements {
		p := &placements[i]
		if p.ParentIndex != nil {
			idx := *p.ParentIndex
			if idx >= 0 && idx < len(insertedIDs) && idx != i {
				parentID := insertedIDs[idx]
				if _, err := tx.Exec(
					`UPDATE map_env_placements SET parent_placement_id = $1 WHERE placement_id = $2`,
					parentID, p.PlacementID,
				); err != nil {
					return nil, err
				}
				p.ParentPlacementID = &parentID
			}
		}
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return placements, nil
}

// --- PER-MAP FLOATING SPAWN POOL (map_env_spawn_pool) ---

// GetMapEnvSpawnPool fetches all floating spawn pool entries configured for a specific map_id.
func GetMapEnvSpawnPool(mapID int) ([]models.MapEnvSpawnPoolEntry, error) {
	rows, err := Conn.Query(
		`SELECT pool_id, map_id, blueprint_id, spawn_weight, max_concurrent,
		        scale_override, speed_min, speed_max, min_wraps, max_wraps, is_enabled
		 FROM map_env_spawn_pool
		 WHERE map_id = $1
		 ORDER BY pool_id ASC`,
		mapID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	EnvCache.Mu.RLock()
	bpMap := EnvCache.Blueprints
	EnvCache.Mu.RUnlock()

	list := make([]models.MapEnvSpawnPoolEntry, 0)
	for rows.Next() {
		var e models.MapEnvSpawnPoolEntry
		if err := rows.Scan(
			&e.PoolID, &e.MapID, &e.BlueprintID, &e.SpawnWeight, &e.MaxConcurrent,
			&e.ScaleOverride, &e.SpeedMin, &e.SpeedMax, &e.MinWraps, &e.MaxWraps, &e.IsEnabled,
		); err != nil {
			return nil, err
		}
		if bp, ok := bpMap[e.BlueprintID]; ok {
			bpCopy := bp
			e.Blueprint = &bpCopy
		}
		list = append(list, e)
	}
	return list, nil
}

// UpsertMapEnvSpawnPoolEntry inserts or updates a per-map floating spawn pool row and refreshes EnvCache.
func UpsertMapEnvSpawnPoolEntry(e *models.MapEnvSpawnPoolEntry) (int, error) {
	if e.MapID <= 0 {
		return 0, fmt.Errorf("mapId is required")
	}
	if e.BlueprintID <= 0 {
		return 0, fmt.Errorf("blueprintId is required")
	}
	if e.SpawnWeight <= 0 {
		e.SpawnWeight = 10
	}
	if e.MaxConcurrent <= 0 {
		e.MaxConcurrent = 1
	}

	var id int
	var err error
	if e.PoolID > 0 {
		err = Conn.QueryRow(
			`UPDATE map_env_spawn_pool
			 SET blueprint_id = $1, spawn_weight = $2, max_concurrent = $3,
			     scale_override = $4, speed_min = $5, speed_max = $6,
			     min_wraps = $7, max_wraps = $8, is_enabled = $9, updated_at = NOW()
			 WHERE pool_id = $10 AND map_id = $11
			 RETURNING pool_id`,
			e.BlueprintID, e.SpawnWeight, e.MaxConcurrent,
			e.ScaleOverride, e.SpeedMin, e.SpeedMax,
			e.MinWraps, e.MaxWraps, e.IsEnabled, e.PoolID, e.MapID,
		).Scan(&id)
	} else {
		err = Conn.QueryRow(
			`INSERT INTO map_env_spawn_pool (
				map_id, blueprint_id, spawn_weight, max_concurrent,
				scale_override, speed_min, speed_max, min_wraps, max_wraps, is_enabled
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
			RETURNING pool_id`,
			e.MapID, e.BlueprintID, e.SpawnWeight, e.MaxConcurrent,
			e.ScaleOverride, e.SpeedMin, e.SpeedMax, e.MinWraps, e.MaxWraps, e.IsEnabled,
		).Scan(&id)
	}
	if err != nil {
		return 0, err
	}

	_ = LoadEnvCache()
	return id, nil
}

// DeleteMapEnvSpawnPoolEntry deletes a per-map floating spawn pool entry and refreshes EnvCache.
func DeleteMapEnvSpawnPoolEntry(poolID int) error {
	_, err := Conn.Exec(`DELETE FROM map_env_spawn_pool WHERE pool_id = $1`, poolID)
	if err != nil {
		return err
	}
	_ = LoadEnvCache()
	return nil
}

// UpdateMapFloatingSettings updates the per-map floating object cap and spawn interval.
func UpdateMapFloatingSettings(mapID int, maxFloating int, intervalSec float64) error {
	if mapID <= 0 {
		return fmt.Errorf("mapId is required")
	}
	if maxFloating < 0 {
		maxFloating = 0
	}
	if intervalSec < 0.5 {
		intervalSec = 0.5
	}
	_, err := Conn.Exec(
		`UPDATE maps
		 SET max_floating_objects = $1, float_spawn_interval_sec = $2, updated_at = NOW()
		 WHERE map_id = $3`,
		maxFloating, intervalSec, mapID,
	)
	return err
}

// --- MAP RESOURCE PROFILE AGGREGATION ---

var canonicalResourceOrder = map[string]int{
	"metal":         1,
	"ore":           2,
	"isotope":       3,
	"plasma_gas":    4,
	"graviton_core": 5,
}

func resourceSortRank(key string, res map[string]models.SPAResource) int {
	if r, ok := res[key]; ok {
		tierRank := r.TierRank
		if tierRank <= 0 {
			tierRank = 99
		}
		return tierRank*1000 + int(r.EnumCode)
	}
	if rank, ok := canonicalResourceOrder[key]; ok {
		return rank * 1000
	}
	return 999999
}

func isResAllowedOnObjectType(r models.SPAResource, objectType string) bool {
	if objectType == "" || len(r.AllowedObjectTypes) == 0 {
		return true
	}
	for _, t := range r.AllowedObjectTypes {
		if t == objectType {
			return true
		}
	}
	return false
}

func accumulateBlueprintResourceWeights(
	bp models.EnvBlueprint,
	multiplier float64,
	bpByID map[int]models.EnvBlueprint,
	resources map[string]models.SPAResource,
	weights map[string]float64,
	includeOrbitingChildren bool,
	depth int,
) {
	if multiplier <= 0 || depth > 2 {
		return
	}

	for _, spec := range bp.Components {
		if !spec.IsNode {
			continue
		}
		if spec.PinnedResource != nil && *spec.PinnedResource != "" {
			if r, ok := resources[*spec.PinnedResource]; ok && isResAllowedOnObjectType(r, bp.ObjectType) {
				weights[r.ResourceKey] += multiplier
				continue
			}
		}

		tierFilter := ""
		if spec.SlotTier != nil && *spec.SlotTier != "" && *spec.SlotTier != "any" {
			tierFilter = *spec.SlotTier
		}

		collectCandidates := func(applyTier bool) ([]models.SPAResource, int) {
			cands := make([]models.SPAResource, 0, len(resources))
			totalW := 0
			for _, r := range resources {
				if r.SpawnWeight <= 0 || !isResAllowedOnObjectType(r, bp.ObjectType) {
					continue
				}
				if applyTier && tierFilter != "" && r.Tier != tierFilter {
					continue
				}
				cands = append(cands, r)
				totalW += r.SpawnWeight
			}
			return cands, totalW
		}

		cands, totalW := collectCandidates(true)
		if len(cands) == 0 && tierFilter != "" {
			cands, totalW = collectCandidates(false)
		}
		if totalW > 0 {
			for _, c := range cands {
				weights[c.ResourceKey] += multiplier * (float64(c.SpawnWeight) / float64(totalW))
			}
		}
	}

	if includeOrbitingChildren {
		for _, ch := range bp.OrbitingChildren {
			if childBP, ok := bpByID[ch.ChildBlueprintID]; ok {
				accumulateBlueprintResourceWeights(childBP, multiplier, bpByID, resources, weights, true, depth+1)
			}
		}
	}
}

// ComputeMapResourceProfile aggregates static placements and enabled floating spawn pool entries
// into normalized integer spawn percentages summing to 100%.
func ComputeMapResourceProfile(
	placements []models.HydratedMapPlacement,
	poolEntries []models.MapEnvSpawnPoolEntry,
	maxFloatingObjects int,
	bpByID map[int]models.EnvBlueprint,
	resources map[string]models.SPAResource,
) []models.MapResourceShare {
	if len(resources) == 0 {
		return nil
	}

	weights := make(map[string]float64)

	// 1. Static placements (each placed moon already has its own row)
	for _, p := range placements {
		if p.Blueprint != nil {
			accumulateBlueprintResourceWeights(*p.Blueprint, 1.0, bpByID, resources, weights, false, 0)
		}
	}

	// 2. Enabled floating spawn pool entries weighted by spawnWeight scaled to maxFloatingObjects
	if maxFloatingObjects > 0 && len(poolEntries) > 0 {
		totalPoolW := 0
		for _, e := range poolEntries {
			if e.IsEnabled && e.SpawnWeight > 0 {
				if e.Blueprint != nil {
					totalPoolW += e.SpawnWeight
				} else if _, ok := bpByID[e.BlueprintID]; ok {
					totalPoolW += e.SpawnWeight
				}
			}
		}
		if totalPoolW > 0 {
			for _, e := range poolEntries {
				if !e.IsEnabled || e.SpawnWeight <= 0 {
					continue
				}
				var bp models.EnvBlueprint
				if e.Blueprint != nil {
					bp = *e.Blueprint
				} else if found, ok := bpByID[e.BlueprintID]; ok {
					bp = found
				} else {
					continue
				}
				entryMult := float64(maxFloatingObjects) * (float64(e.SpawnWeight) / float64(totalPoolW))
				accumulateBlueprintResourceWeights(bp, entryMult, bpByID, resources, weights, true, 0)
			}
		}
	}

	totalWeight := 0.0
	for _, w := range weights {
		if w > 0 {
			totalWeight += w
		}
	}
	if totalWeight <= 0 {
		return nil
	}

	type shareItem struct {
		key           string
		displayName   string
		enumCode      int16
		colorHex      string
		imageAssetKey string
		pct           int
		rem           float64
		rank          int
	}

	items := make([]shareItem, 0, len(weights))
	floorSum := 0
	for key, w := range weights {
		if w <= 0 {
			continue
		}
		exact := (w / totalWeight) * 100.0
		fl := int(math.Floor(exact))
		floorSum += fl
		colorHex := "#94a3b8"
		displayName := ""
		var enumCode int16
		imageAssetKey := ""
		if r, ok := resources[key]; ok {
			if r.ColorHex != "" {
				colorHex = r.ColorHex
			}
			displayName = r.DisplayName
			enumCode = r.EnumCode
			imageAssetKey = r.ImageAssetKey
		}
		items = append(items, shareItem{
			key:           key,
			displayName:   displayName,
			enumCode:      enumCode,
			colorHex:      colorHex,
			imageAssetKey: imageAssetKey,
			pct:           fl,
			rem:           exact - float64(fl),
			rank:          resourceSortRank(key, resources),
		})
	}

	// Largest-remainder distribution so integer percentages always sum to 100
	remaining := 100 - floorSum
	if remaining > 0 {
		sort.Slice(items, func(i, j int) bool {
			if items[i].rem != items[j].rem {
				return items[i].rem > items[j].rem
			}
			if items[i].rank != items[j].rank {
				return items[i].rank < items[j].rank
			}
			return items[i].key < items[j].key
		})
		for i := 0; i < remaining && i < len(items); i++ {
			items[i].pct++
		}
	}

	// Filter to spawnPercent > 0 and sort by DB tierRank + enumCode
	out := make([]models.MapResourceShare, 0, len(items))
	sort.Slice(items, func(i, j int) bool {
		if items[i].rank != items[j].rank {
			return items[i].rank < items[j].rank
		}
		return items[i].key < items[j].key
	})
	for _, it := range items {
		if it.pct > 0 {
			out = append(out, models.MapResourceShare{
				ResourceKey:   it.key,
				DisplayName:   it.displayName,
				EnumCode:      it.enumCode,
				ColorHex:      it.colorHex,
				ImageAssetKey: it.imageAssetKey,
				SpawnPercent:  it.pct,
			})
		}
	}
	return out
}

// --- UNIFIED MAPS & HYDRATED PLACEMENTS CRUD ---

func ListUniversalMaps(mapType string, includePreview bool, viewerPlayerID int, includeAllPrivate bool) ([]models.UniversalMapSummary, error) {
	query := `SELECT m.map_id, m.map_key, m.map_name, COALESCE(m.description, ''),
	                 COALESCE(m.map_type, 'arena'), m.width, m.height,
	                 COALESCE(m.max_floating_objects, 6), COALESCE(m.float_spawn_interval_sec, 4.0),
	                 COUNT(p.placement_id)::int AS placement_count,
	                 COALESCE((SELECT COUNT(*) FROM map_seat_anchors a WHERE a.map_id = m.map_id), 0)::int AS base_count,
	                 m.owner_player_id, COALESCE(u.username, ''), m.is_universal,
	                 COALESCE(m.updated_at, NOW())
	          FROM maps m
	          LEFT JOIN map_env_placements p ON p.map_id = m.map_id
	          LEFT JOIN players u ON u.id = m.owner_player_id`
	conds := make([]string, 0, 2)
	args := make([]interface{}, 0, 2)
	if mapType == "arena" || mapType == "theatre" {
		args = append(args, mapType)
		conds = append(conds, fmt.Sprintf(`m.map_type = $%d`, len(args)))
	}
	if !includeAllPrivate {
		if viewerPlayerID > 0 {
			args = append(args, viewerPlayerID)
			conds = append(conds, fmt.Sprintf(`(m.is_universal = TRUE OR m.owner_player_id = $%d)`, len(args)))
		} else {
			conds = append(conds, `m.is_universal = TRUE`)
		}
	}
	if len(conds) > 0 {
		query += ` WHERE ` + conds[0]
		for _, c := range conds[1:] {
			query += ` AND ` + c
		}
	}
	query += ` GROUP BY m.map_id, m.map_key, m.map_name, m.description, m.map_type, m.width, m.height,
	                    m.max_floating_objects, m.float_spawn_interval_sec, m.owner_player_id, u.username, m.is_universal, m.updated_at
	           ORDER BY m.map_id ASC`

	rows, err := Conn.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	list := make([]models.UniversalMapSummary, 0)
	for rows.Next() {
		var m models.UniversalMapSummary
		var ownerID sql.NullInt64
		if err := rows.Scan(
			&m.ID, &m.MapKey, &m.Name, &m.Description, &m.MapType, &m.Width, &m.Height,
			&m.MaxFloatingObjects, &m.FloatSpawnIntervalSec,
			&m.PlacementCount, &m.BaseCount, &ownerID, &m.OwnerUsername, &m.IsUniversal, &m.UpdatedAt,
		); err != nil {
			return nil, err
		}
		if ownerID.Valid {
			v := int(ownerID.Int64)
			m.OwnerPlayerID = &v
		}
		list = append(list, m)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	if !includePreview || len(list) == 0 {
		return list, nil
	}

	mapIDs := make([]int64, len(list))
	for i, m := range list {
		mapIDs[i] = int64(m.ID)
	}

	// Snapshot EnvCache + SPACache once under read locks
	EnvCache.Mu.RLock()
	bpMap := make(map[int]models.EnvBlueprint, len(EnvCache.Blueprints))
	for k, v := range EnvCache.Blueprints {
		bpMap[k] = v
	}
	spawnPools := make(map[int][]models.MapEnvSpawnPoolEntry, len(EnvCache.MapSpawnPools))
	for k, v := range EnvCache.MapSpawnPools {
		spawnPools[k] = v
	}
	EnvCache.Mu.RUnlock()

	SPACache.Mu.RLock()
	resources := make(map[string]models.SPAResource, len(SPACache.Resources))
	for k, v := range SPACache.Resources {
		resources[k] = v
	}
	SPACache.Mu.RUnlock()

	// Batch-load placements for all listed maps in 1 query
	placementsByMap := make(map[int][]models.HydratedMapPlacement, len(list))
	pRows, err := Conn.Query(
		`SELECT placement_id, map_id, blueprint_id, pos_x, pos_y, scale, angle,
		        vel_x, vel_y, parent_placement_id, orbit_radius, orbit_speed, overrides
		 FROM map_env_placements
		 WHERE map_id = ANY($1)
		 ORDER BY map_id ASC, placement_id ASC`,
		pq.Array(mapIDs),
	)
	if err != nil {
		return nil, err
	}
	defer pRows.Close()

	for pRows.Next() {
		var p models.MapEnvPlacement
		var ov []byte
		if err := pRows.Scan(
			&p.PlacementID, &p.MapID, &p.BlueprintID, &p.PosX, &p.PosY, &p.Scale, &p.Angle,
			&p.VelX, &p.VelY, &p.ParentPlacementID, &p.OrbitRadius, &p.OrbitSpeed, &ov,
		); err != nil {
			return nil, err
		}
		if len(ov) > 0 {
			p.Overrides = json.RawMessage(ov)
		}
		hp := models.HydratedMapPlacement{MapEnvPlacement: p}
		if bp, ok := bpMap[p.BlueprintID]; ok {
			bpCopy := bp
			hp.Blueprint = &bpCopy
		}
		placementsByMap[p.MapID] = append(placementsByMap[p.MapID], hp)
	}
	if err := pRows.Err(); err != nil {
		return nil, err
	}

	// Batch-load seat anchors for all listed maps in 1 query
	anchorsByMap := make(map[int][]models.MapSeatAnchor, len(list))
	aRows, err := Conn.Query(
		`SELECT anchor_id, map_id, seat_index, pos_x, pos_y, rotation_deg,
		        COALESCE(base_visual_preset, ''), blueprint_id
		 FROM map_seat_anchors
		 WHERE map_id = ANY($1)
		 ORDER BY map_id ASC, seat_index ASC`,
		pq.Array(mapIDs),
	)
	if err != nil {
		log.Printf("⚠️ env_db: batch map_seat_anchors query warning: %v", err)
	} else {
		defer aRows.Close()
		for aRows.Next() {
			var a models.MapSeatAnchor
			var bpID sql.NullInt64
			if err := aRows.Scan(
				&a.AnchorID, &a.MapID, &a.SeatIndex, &a.PosX, &a.PosY, &a.RotationDeg,
				&a.BaseVisualPreset, &bpID,
			); err != nil {
				return nil, err
			}
			if bpID.Valid {
				v := int(bpID.Int64)
				a.BlueprintID = &v
			}
			anchorsByMap[a.MapID] = append(anchorsByMap[a.MapID], a)
		}
	}

	for i := range list {
		id := list[i].ID
		list[i].Placements = placementsByMap[id]
		list[i].SeatAnchors = anchorsByMap[id]
		list[i].ResourceProfile = ComputeMapResourceProfile(
			list[i].Placements,
			spawnPools[id],
			list[i].MaxFloatingObjects,
			bpMap,
			resources,
		)
	}

	return list, nil
}

func GetUniversalMapDetail(mapID int) (*models.UniversalMapDetail, error) {
	var detail models.UniversalMapDetail
	var ownerID sql.NullInt64
	err := Conn.QueryRow(
		`SELECT m.map_id, m.map_key, m.map_name, COALESCE(m.description, ''),
		        COALESCE(m.map_type, 'arena'), m.width, m.height,
		        COALESCE(m.max_floating_objects, 6), COALESCE(m.float_spawn_interval_sec, 4.0),
		        m.owner_player_id, COALESCE(u.username, ''), m.is_universal,
		        COALESCE(m.updated_at, NOW())
		 FROM maps m
		 LEFT JOIN players u ON u.id = m.owner_player_id
		 WHERE m.map_id = $1`,
		mapID,
	).Scan(
		&detail.ID, &detail.MapKey, &detail.Name, &detail.Description,
		&detail.MapType, &detail.Width, &detail.Height,
		&detail.MaxFloatingObjects, &detail.FloatSpawnIntervalSec,
		&ownerID, &detail.OwnerUsername, &detail.IsUniversal,
		&detail.UpdatedAt,
	)
	if err == sql.ErrNoRows {
		return nil, sql.ErrNoRows
	}
	if err != nil {
		return nil, err
	}
	if ownerID.Valid {
		v := int(ownerID.Int64)
		detail.OwnerPlayerID = &v
	}

	rawPlacements, err := GetMapEnvPlacements(mapID)
	if err != nil {
		return nil, err
	}

	EnvCache.Mu.RLock()
	bpMap := EnvCache.Blueprints
	poolEntries := EnvCache.MapSpawnPools[mapID]
	EnvCache.Mu.RUnlock()

	SPACache.Mu.RLock()
	resources := make(map[string]models.SPAResource, len(SPACache.Resources))
	for k, v := range SPACache.Resources {
		resources[k] = v
	}
	SPACache.Mu.RUnlock()

	hydrated := make([]models.HydratedMapPlacement, 0, len(rawPlacements))
	for _, p := range rawPlacements {
		hp := models.HydratedMapPlacement{MapEnvPlacement: p}
		if bp, ok := bpMap[p.BlueprintID]; ok {
			bpCopy := bp
			hp.Blueprint = &bpCopy
		}
		hydrated = append(hydrated, hp)
	}
	detail.Placements = hydrated
	detail.PlacementCount = len(hydrated)
	detail.ResourceProfile = ComputeMapResourceProfile(
		hydrated,
		poolEntries,
		detail.MaxFloatingObjects,
		bpMap,
		resources,
	)

	anchors, err := GetMapSeatAnchors(mapID)
	if err != nil {
		log.Printf("⚠️ env_db: GetMapSeatAnchors(map=%d) fallback to defaults: %v", mapID, err)
	} else {
		detail.SeatAnchors = anchors
		detail.BaseCount = len(anchors)
	}
	return &detail, nil
}

// GetMapSeatAnchors loads per-map base/flagship seat anchors ordered by seat_index.
func GetMapSeatAnchors(mapID int) ([]models.MapSeatAnchor, error) {
	if Conn == nil || mapID <= 0 {
		return nil, nil
	}
	rows, err := Conn.Query(
		`SELECT anchor_id, map_id, seat_index, pos_x, pos_y, rotation_deg,
		        COALESCE(base_visual_preset, ''), blueprint_id
		 FROM map_seat_anchors
		 WHERE map_id = $1
		 ORDER BY seat_index ASC`,
		mapID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	anchors := make([]models.MapSeatAnchor, 0, 4)
	for rows.Next() {
		var a models.MapSeatAnchor
		var bpID sql.NullInt64
		if err := rows.Scan(
			&a.AnchorID, &a.MapID, &a.SeatIndex, &a.PosX, &a.PosY, &a.RotationDeg,
			&a.BaseVisualPreset, &bpID,
		); err != nil {
			return nil, err
		}
		if bpID.Valid {
			v := int(bpID.Int64)
			a.BlueprintID = &v
		}
		anchors = append(anchors, a)
	}
	return anchors, rows.Err()
}

// extractSeatIndexFromOverrides parses seatIndex / seat_index from placement overrides JSON.
func extractSeatIndexFromOverrides(raw json.RawMessage) (int, bool) {
	if len(raw) == 0 {
		return 0, false
	}
	var m map[string]interface{}
	if err := json.Unmarshal(raw, &m); err != nil {
		return 0, false
	}
	for _, key := range []string{"seatIndex", "seat_index"} {
		if v, ok := m[key]; ok {
			switch n := v.(type) {
			case float64:
				idx := int(n)
				if idx >= 0 && idx < 4 {
					return idx, true
				}
			case int:
				if n >= 0 && n < 4 {
					return n, true
				}
			}
		}
	}
	return 0, false
}

// SaveUniversalMap atomically creates/updates a map and replaces its map_env_placements with 2-pass parent resolution.
func SaveUniversalMap(req models.SaveUniversalMapRequest) (*models.UniversalMapDetail, error) {
	mapType := req.MapType
	if mapType != "arena" && mapType != "theatre" {
		mapType = "arena"
	}

	if mapType == "arena" {
		SPACache.Mu.RLock()
		spaW := SPACache.Ruleset.ArenaWidth
		spaH := SPACache.Ruleset.ArenaHeight
		SPACache.Mu.RUnlock()

		if spaW > 0 && spaH > 0 {
			req.Width = spaW
			req.Height = spaH
		}
	}

	if req.Width <= 0 {
		req.Width = 3200
	}
	if req.Height <= 0 {
		req.Height = 1800
	}

	tx, err := Conn.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	var mapID int
	if req.ID != nil && *req.ID > 0 {
		mapID = *req.ID
		_, err = tx.Exec(
			`UPDATE maps
			 SET map_name = $1, description = $2, map_type = $3, width = $4, height = $5,
			     max_floating_objects = COALESCE($6, max_floating_objects),
			     float_spawn_interval_sec = COALESCE($7, float_spawn_interval_sec),
			     updated_at = NOW()
			 WHERE map_id = $8`,
			req.Name, req.Description, mapType, req.Width, req.Height,
			req.MaxFloatingObjects, req.FloatSpawnIntervalSec, mapID,
		)
		if err != nil {
			return nil, err
		}
		if _, err := tx.Exec(`DELETE FROM map_env_placements WHERE map_id = $1`, mapID); err != nil {
			return nil, err
		}
	} else {
		maxFloat := 6
		if req.MaxFloatingObjects != nil && *req.MaxFloatingObjects >= 0 {
			maxFloat = *req.MaxFloatingObjects
		}
		floatInt := 4.0
		if req.FloatSpawnIntervalSec != nil && *req.FloatSpawnIntervalSec >= 0.5 {
			floatInt = *req.FloatSpawnIntervalSec
		}
		mapKey := "umap_" + strconv.FormatInt(time.Now().UnixNano(), 36)
		var ownerArg interface{}
		if req.OwnerPlayerID != nil && *req.OwnerPlayerID > 0 {
			ownerArg = *req.OwnerPlayerID
		}
		err = tx.QueryRow(
			`INSERT INTO maps (
				map_key, map_name, description, map_type, width, height,
				max_floating_objects, float_spawn_interval_sec,
				owner_player_id, is_universal, updated_at
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())
			 RETURNING map_id`,
			mapKey, req.Name, req.Description, mapType, req.Width, req.Height,
			maxFloat, floatInt, ownerArg, req.IsUniversal,
		).Scan(&mapID)
		if err != nil {
			return nil, err
		}
	}

	insertedIDs := make([]int, len(req.Placements))
	for i := range req.Placements {
		p := &req.Placements[i]
		scale := p.Scale
		if scale <= 0 {
			scale = 1.0
		}
		ov := []byte("{}")
		if len(p.Overrides) > 0 {
			ov = p.Overrides
		}
		var newID int
		err := tx.QueryRow(
			`INSERT INTO map_env_placements (
				map_id, blueprint_id, pos_x, pos_y, scale, angle,
				vel_x, vel_y, parent_placement_id, orbit_radius, orbit_speed, overrides
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NULL,$9,$10,$11)
			RETURNING placement_id`,
			mapID, p.BlueprintID, p.PosX, p.PosY, scale, p.Angle,
			p.VelX, p.VelY, p.OrbitRadius, p.OrbitSpeed, ov,
		).Scan(&newID)
		if err != nil {
			return nil, err
		}
		insertedIDs[i] = newID
	}

	for i := range req.Placements {
		p := &req.Placements[i]
		if p.ParentIndex != nil {
			idx := *p.ParentIndex
			if idx >= 0 && idx < len(insertedIDs) && idx != i {
				if _, err := tx.Exec(
					`UPDATE map_env_placements SET parent_placement_id = $1 WHERE placement_id = $2`,
					insertedIDs[idx], insertedIDs[i],
				); err != nil {
					return nil, err
				}
			}
		}
	}

	// Derive seat anchors from placed command_base blueprints (or explicit req.SeatAnchors)
	EnvCache.Mu.RLock()
	bpSnap := EnvCache.Blueprints
	EnvCache.Mu.RUnlock()

	derivedAnchors := make([]models.MapSeatAnchor, 0, 4)
	usedSeats := make(map[int]bool, 4)
	for i := range req.Placements {
		p := &req.Placements[i]
		bp, ok := bpSnap[p.BlueprintID]
		if !ok || bp.ObjectType != "command_base" {
			continue
		}
		seatIdx, hasSeat := extractSeatIndexFromOverrides(p.Overrides)
		if !hasSeat || usedSeats[seatIdx] {
			seatIdx = -1
			for cand := 0; cand < 4; cand++ {
				if !usedSeats[cand] {
					seatIdx = cand
					break
				}
			}
			if seatIdx < 0 {
				continue
			}
		}
		usedSeats[seatIdx] = true
		bpID := bp.BlueprintID
		derivedAnchors = append(derivedAnchors, models.MapSeatAnchor{
			MapID:            mapID,
			SeatIndex:        seatIdx,
			PosX:             p.PosX,
			PosY:             p.PosY,
			RotationDeg:      p.Angle * 180.0 / math.Pi,
			BaseVisualPreset: bp.VisualPreset,
			BlueprintID:      &bpID,
		})
	}

	var anchorsToSave []models.MapSeatAnchor
	syncAnchors := false
	if len(derivedAnchors) > 0 {
		anchorsToSave = derivedAnchors
		syncAnchors = true
	} else if req.SeatAnchors != nil {
		anchorsToSave = req.SeatAnchors
		syncAnchors = true
	} else {
		// Saving placements with zero command_base objects clears stale command_base anchors
		syncAnchors = true
		anchorsToSave = nil
	}

	if syncAnchors {
		if _, err := tx.Exec(`DELETE FROM map_seat_anchors WHERE map_id = $1`, mapID); err != nil {
			return nil, err
		}
		for _, a := range anchorsToSave {
			if a.SeatIndex < 0 || a.SeatIndex >= 4 {
				continue
			}
			if _, err := tx.Exec(
				`INSERT INTO map_seat_anchors (
					map_id, seat_index, pos_x, pos_y, rotation_deg, base_visual_preset, blueprint_id
				) VALUES ($1, $2, $3, $4, $5, $6, $7)
				 ON CONFLICT (map_id, seat_index) DO UPDATE
				 SET pos_x = EXCLUDED.pos_x,
				     pos_y = EXCLUDED.pos_y,
				     rotation_deg = EXCLUDED.rotation_deg,
				     base_visual_preset = EXCLUDED.base_visual_preset,
				     blueprint_id = EXCLUDED.blueprint_id`,
				mapID, a.SeatIndex, a.PosX, a.PosY, a.RotationDeg, a.BaseVisualPreset, a.BlueprintID,
			); err != nil {
				return nil, err
			}
		}
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return GetUniversalMapDetail(mapID)
}

func DeleteUniversalMap(mapID int) error {
	_, err := Conn.Exec(`DELETE FROM maps WHERE map_id = $1`, mapID)
	if err != nil {
		return err
	}
	_ = LoadEnvCache()
	return nil
}

// GetMapOwnership returns the owner_player_id (nil if house/universal) and is_universal flag for a map.
func GetMapOwnership(mapID int) (*int, bool, error) {
	var ownerID sql.NullInt64
	var isUniversal bool
	err := Conn.QueryRow(
		`SELECT owner_player_id, is_universal FROM maps WHERE map_id = $1`,
		mapID,
	).Scan(&ownerID, &isUniversal)
	if err != nil {
		return nil, false, err
	}
	if ownerID.Valid {
		v := int(ownerID.Int64)
		return &v, isUniversal, nil
	}
	return nil, isUniversal, nil
}

// GetBlueprintOwnership returns the owner_player_id, is_universal, and object_type for a blueprint.
func GetBlueprintOwnership(blueprintID int) (*int, bool, string, error) {
	var ownerID sql.NullInt64
	var isUniversal bool
	var objectType string
	err := Conn.QueryRow(
		`SELECT owner_player_id, is_universal, object_type FROM env_blueprints WHERE blueprint_id = $1`,
		blueprintID,
	).Scan(&ownerID, &isUniversal, &objectType)
	if err != nil {
		return nil, false, "", err
	}
	if ownerID.Valid {
		v := int(ownerID.Int64)
		return &v, isUniversal, objectType, nil
	}
	return nil, isUniversal, objectType, nil
}

// CanPlayerAccessMap reports whether playerID (0 for unauthenticated) may view or load mapID.
func CanPlayerAccessMap(playerID int, mapID int) bool {
	if Conn == nil || mapID <= 0 {
		return true
	}
	ownerID, isUniversal, err := GetMapOwnership(mapID)
	if err != nil {
		return false
	}
	if isUniversal {
		return true
	}
	if playerID <= 0 {
		return false
	}
	if ownerID != nil && *ownerID == playerID {
		return true
	}
	return VerifyHouseAdmin(playerID) == nil
}

// CanPlayerUseBlueprints ensures non-admin players do not reference another player's private blueprints.
func CanPlayerUseBlueprints(playerID int, isAdmin bool, blueprintIDs []int) error {
	if isAdmin || len(blueprintIDs) == 0 {
		return nil
	}
	uniq := make([]int64, 0, len(blueprintIDs))
	seen := make(map[int]bool, len(blueprintIDs))
	for _, id := range blueprintIDs {
		if id > 0 && !seen[id] {
			seen[id] = true
			uniq = append(uniq, int64(id))
		}
	}
	if len(uniq) == 0 {
		return nil
	}
	var blockedID int
	err := Conn.QueryRow(
		`SELECT blueprint_id
		 FROM env_blueprints
		 WHERE blueprint_id = ANY($1)
		   AND is_universal = FALSE
		   AND (owner_player_id IS NULL OR owner_player_id <> $2)
		 LIMIT 1`,
		pq.Array(uniq), playerID,
	).Scan(&blockedID)
	if err == sql.ErrNoRows {
		return nil
	}
	if err != nil {
		return err
	}
	return fmt.Errorf("cannot reference another player's private blueprint (#%d)", blockedID)
}

// SetMapUniversal promotes a map to (or removes it from) the main universal roster.
// Promoting to universal also promotes any private blueprints referenced by the map's placements
// (and their orbiting children) so all players can render it cleanly.
func SetMapUniversal(mapID int, isUniversal bool) error {
	tx, err := Conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	res, err := tx.Exec(
		`UPDATE maps SET is_universal = $1, updated_at = NOW() WHERE map_id = $2`,
		isUniversal, mapID,
	)
	if err != nil {
		return err
	}
	if rows, _ := res.RowsAffected(); rows == 0 {
		return sql.ErrNoRows
	}

	if isUniversal {
		bpRows, err := tx.Query(
			`SELECT DISTINCT blueprint_id FROM map_env_placements WHERE map_id = $1`,
			mapID,
		)
		if err != nil {
			return err
		}
		queue := make([]int, 0)
		visited := make(map[int]bool)
		for bpRows.Next() {
			var id int
			if scanErr := bpRows.Scan(&id); scanErr == nil && id > 0 && !visited[id] {
				visited[id] = true
				queue = append(queue, id)
			}
		}
		bpRows.Close()

		EnvCache.Mu.RLock()
		for head := 0; head < len(queue); head++ {
			if bp, ok := EnvCache.Blueprints[queue[head]]; ok {
				for _, ch := range bp.OrbitingChildren {
					if ch.ChildBlueprintID > 0 && !visited[ch.ChildBlueprintID] {
						visited[ch.ChildBlueprintID] = true
						queue = append(queue, ch.ChildBlueprintID)
					}
				}
			}
		}
		EnvCache.Mu.RUnlock()

		if len(queue) > 0 {
			ids := make([]int64, len(queue))
			for i, id := range queue {
				ids[i] = int64(id)
			}
			if _, err := tx.Exec(
				`UPDATE env_blueprints
				 SET is_universal = TRUE, updated_at = NOW()
				 WHERE blueprint_id = ANY($1) AND is_universal = FALSE`,
				pq.Array(ids),
			); err != nil {
				return err
			}
		}
	}

	if err := tx.Commit(); err != nil {
		return err
	}
	if isUniversal {
		_ = LoadEnvCache()
	}
	return nil
}

// SetBlueprintUniversal promotes a blueprint to (or removes it from) the main universal roster.
func SetBlueprintUniversal(blueprintID int, isUniversal bool) error {
	_, _, objType, err := GetBlueprintOwnership(blueprintID)
	if err != nil {
		return err
	}
	if objType == "command_base" && !isUniversal {
		return fmt.Errorf("command_base presets must remain universal")
	}
	res, err := Conn.Exec(
		`UPDATE env_blueprints SET is_universal = $1, updated_at = NOW() WHERE blueprint_id = $2`,
		isUniversal, blueprintID,
	)
	if err != nil {
		return err
	}
	if rows, _ := res.RowsAffected(); rows == 0 {
		return sql.ErrNoRows
	}
	_ = LoadEnvCache()
	return nil
}
