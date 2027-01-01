package db

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"math"
	"sort"
	"strings"
	"sync"

	"space-pirates-arena-server/internal/models"
)

// envCacheReloadMu serializes LoadEnvCache calls so concurrent reloads cannot interleave DB snapshots.
var envCacheReloadMu sync.Mutex

// EnvConfigCache holds thread-safe in-memory environment blueprints and per-map floating spawn pools for 60Hz rooms.
type EnvConfigCache struct {
	Mu            sync.RWMutex
	Blueprints    map[int]models.EnvBlueprint
	MapSpawnPools map[int][]models.MapEnvSpawnPoolEntry // key: map_id (per-map floating spawn pools)
}

var EnvCache = &EnvConfigCache{
	Blueprints:    make(map[int]models.EnvBlueprint),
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
// Reloads are serialized and fail closed so partial/failed DB reads never overwrite the live cache.
func LoadEnvCache() error {
	envCacheReloadMu.Lock()
	defer envCacheReloadMu.Unlock()

	if Conn == nil {
		return errors.New("database connection is nil")
	}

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
		); scanErr != nil {
			return fmt.Errorf("scan map_env_spawn_pool: %w", scanErr)
		}
		if bp, ok := bpMap[e.BlueprintID]; ok {
			bpCopy := bp
			e.Blueprint = &bpCopy
		}
		mapSpawnPools[e.MapID] = append(mapSpawnPools[e.MapID], e)
		mapPoolCount++
	}
	if err := mpRows.Err(); err != nil {
		return fmt.Errorf("iterate map_env_spawn_pool: %w", err)
	}

	EnvCache.Mu.Lock()
	EnvCache.Blueprints = bpMap
	EnvCache.MapSpawnPools = mapSpawnPools
	EnvCache.Mu.Unlock()

	log.Printf("🌌 Loaded EnvCache: %d blueprints, %d map_env_spawn_pool entries", len(blueprints), mapPoolCount)
	return nil
}

// GetAllEnvBlueprints fetches all blueprints from PostgreSQL (used by EnvCache).
func GetAllEnvBlueprints(includeDisabled bool) ([]models.EnvBlueprint, error) {
	return queryEnvBlueprints(includeDisabled, 0, true, nil)
}

// ListEnvBlueprintsForViewer fetches blueprints visible to viewerPlayerID.
// When includeAllPrivate is true (house_admin/super_admin), all private blueprints are included.
func ListEnvBlueprintsForViewer(includeDisabled bool, viewerPlayerID int, includeAllPrivate bool) ([]models.EnvBlueprint, error) {
	return queryEnvBlueprints(includeDisabled, viewerPlayerID, includeAllPrivate, nil)
}

// ListEnvBlueprintsScoped fetches blueprints filtered by ContentScopeFilter.
func ListEnvBlueprintsScoped(includeDisabled bool, filter models.ContentScopeFilter) ([]models.EnvBlueprint, error) {
	return queryEnvBlueprints(includeDisabled, 0, false, &filter)
}

func queryEnvBlueprints(includeDisabled bool, viewerPlayerID int, includeAllPrivate bool, scopeFilter *models.ContentScopeFilter) ([]models.EnvBlueprint, error) {
	query := `SELECT eb.blueprint_id, eb.name, eb.object_type, COALESCE(eb.visual_preset, ''),
	                 eb.components, eb.orbiting_children, eb.physics_profile, eb.motion_profile,
	                 eb.bounding_radius, eb.is_enabled, eb.owner_player_id,
	                 COALESCE(u.username, ''), eb.is_universal,
	                 eb.author_id, COALESCE(au.username, COALESCE(u.username, '')),
	                 eb.is_published, eb.is_sandbox_active, eb.base_id
	          FROM env_blueprints eb
	          LEFT JOIN players u ON u.id = eb.owner_player_id
	          LEFT JOIN players au ON au.id = eb.author_id`
	conds := make([]string, 0, 3)
	args := make([]interface{}, 0, 2)
	if !includeDisabled {
		conds = append(conds, `eb.is_enabled = TRUE`)
	}
	if scopeFilter != nil {
		if scopeFilter.IncludeAuthorSandboxID > 0 {
			args = append(args, scopeFilter.IncludeAuthorSandboxID)
			conds = append(conds, fmt.Sprintf(`(eb.is_published = TRUE OR (eb.is_published = FALSE AND eb.is_sandbox_active = TRUE AND eb.author_id = $%d))`, len(args)))
		} else if scopeFilter.Scope == "drafts" {
			conds = append(conds, `eb.is_published = FALSE`)
			if scopeFilter.AuthorID > 0 {
				args = append(args, scopeFilter.AuthorID)
				conds = append(conds, fmt.Sprintf(`eb.author_id = $%d`, len(args)))
			}
		} else {
			conds = append(conds, `eb.is_published = TRUE`)
		}
	} else if !includeAllPrivate {
		if viewerPlayerID > 0 {
			args = append(args, viewerPlayerID)
			conds = append(conds, fmt.Sprintf(`(eb.is_published = TRUE OR eb.author_id = $%d OR eb.owner_player_id = $%d)`, len(args), len(args)))
		} else {
			conds = append(conds, `eb.is_published = TRUE`)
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
		var ownerID, authorID, baseID sql.NullInt64
		if err := rows.Scan(
			&bp.BlueprintID, &bp.Name, &bp.ObjectType, &bp.VisualPreset,
			&compRaw, &childRaw, &physRaw, &motRaw,
			&bp.BoundingRadius, &bp.IsEnabled, &ownerID,
			&bp.OwnerUsername, &bp.IsUniversal,
			&authorID, &bp.AuthorUsername, &bp.IsPublished, &bp.IsSandboxActive, &baseID,
		); err != nil {
			return nil, err
		}
		if ownerID.Valid {
			v := int(ownerID.Int64)
			bp.OwnerPlayerID = &v
		}
		if authorID.Valid {
			v := int(authorID.Int64)
			bp.AuthorID = &v
		}
		if baseID.Valid {
			v := int(baseID.Int64)
			bp.BaseID = &v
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
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if scopeFilter != nil {
		sort.SliceStable(list, func(i, j int) bool {
			switch scopeFilter.SortBy {
			case "name_asc":
				return strings.ToLower(list[i].Name) < strings.ToLower(list[j].Name)
			case "author_asc":
				if strings.ToLower(list[i].AuthorUsername) != strings.ToLower(list[j].AuthorUsername) {
					return strings.ToLower(list[i].AuthorUsername) < strings.ToLower(list[j].AuthorUsername)
				}
				return list[i].BlueprintID < list[j].BlueprintID
			default:
				return list[i].BlueprintID < list[j].BlueprintID
			}
		})
	}
	return list, nil
}

// UpsertEnvBlueprint inserts or updates a blueprint in env_blueprints and refreshes EnvCache.
func UpsertEnvBlueprint(bp *models.EnvBlueprint) (int, error) {
	if bp.ObjectType == "command_base" {
		return 0, fmt.Errorf("command_base presets are locked and non-customizable")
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

	tx, err := Conn.Begin()
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback() }()

	if bp.BlueprintID > 0 {
		var existingObjType string
		var existingPublished bool
		err := tx.QueryRow(
			`SELECT object_type, is_published FROM env_blueprints WHERE blueprint_id = $1 FOR UPDATE`,
			bp.BlueprintID,
		).Scan(&existingObjType, &existingPublished)
		if err != nil {
			return 0, err
		}
		if existingObjType == "command_base" {
			return 0, fmt.Errorf("command_base presets are locked and non-customizable")
		}
		if existingPublished && bp.IsSandboxActive {
			return 0, fmt.Errorf("cannot enable sandbox on a published blueprint")
		}
	} else if bp.IsPublished && bp.IsSandboxActive {
		return 0, fmt.Errorf("cannot enable sandbox on a published blueprint")
	}

	childRadii, err := loadBlueprintRadiiMap(tx, bp.OrbitingChildren)
	if err != nil {
		return 0, err
	}
	bp.BoundingRadius = ComputeEnvBoundingRadius(bp, childRadii)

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
		err = tx.QueryRow(
			`UPDATE env_blueprints
			 SET name = $1, object_type = $2, components = $3, orbiting_children = $4,
			     physics_profile = $5, motion_profile = $6, bounding_radius = $7,
			     is_enabled = $8,
			     is_sandbox_active = CASE WHEN is_published = FALSE THEN $9 ELSE FALSE END,
			     updated_at = NOW()
			 WHERE blueprint_id = $10
			 RETURNING blueprint_id`,
			bp.Name, bp.ObjectType, compBytes, childBytes,
			physBytes, motBytes, bp.BoundingRadius, bp.IsEnabled, bp.IsSandboxActive, bp.BlueprintID,
		).Scan(&id)
	} else {
		var ownerArg interface{}
		if bp.AuthorID != nil && *bp.AuthorID > 0 {
			ownerArg = *bp.AuthorID
		} else if bp.OwnerPlayerID != nil && *bp.OwnerPlayerID > 0 {
			ownerArg = *bp.OwnerPlayerID
		}
		sandboxActive := bp.IsSandboxActive && !bp.IsPublished
		err = tx.QueryRow(
			`INSERT INTO env_blueprints (
				name, object_type, components, orbiting_children,
				physics_profile, motion_profile, bounding_radius, is_enabled,
				owner_player_id, is_universal,
				author_id, is_published, is_sandbox_active, base_id
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
			RETURNING blueprint_id`,
			bp.Name, bp.ObjectType, compBytes, childBytes,
			physBytes, motBytes, bp.BoundingRadius, bp.IsEnabled,
			ownerArg, bp.IsPublished,
			bp.AuthorID, bp.IsPublished, sandboxActive, bp.BaseID,
		).Scan(&id)
	}
	if err != nil {
		return 0, err
	}

	if err := tx.Commit(); err != nil {
		return 0, err
	}
	if err := LoadEnvCache(); err != nil {
		return id, err
	}
	return id, nil
}

// DeleteEnvBlueprint removes a blueprint by ID and refreshes EnvCache.
func DeleteEnvBlueprint(blueprintID int) error {
	tx, err := Conn.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	var objType string
	err = tx.QueryRow(`SELECT object_type FROM env_blueprints WHERE blueprint_id = $1 FOR UPDATE`, blueprintID).Scan(&objType)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	if err == nil && objType == "command_base" {
		return fmt.Errorf("command_base presets are locked and cannot be deleted")
	}
	if _, err := tx.Exec(`DELETE FROM env_blueprints WHERE blueprint_id = $1`, blueprintID); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	return LoadEnvCache()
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
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return list, nil
}

// ReplaceMapEnvPlacements atomically replaces all map_env_placements for mapID,
// resolving parentIndex links for newly created orbital moons in two passes
// and keeping map_seat_anchors synchronized inside the same transaction.
func ReplaceMapEnvPlacements(mapID int, placements []models.MapEnvPlacement) ([]models.MapEnvPlacement, error) {
	tx, err := Conn.Begin()
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	saved, err := replaceMapPlacementsTx(tx, mapID, placements)
	if err != nil {
		return nil, err
	}
	if err := syncMapSeatAnchorsTx(tx, mapID, saved, nil); err != nil {
		return nil, err
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return saved, nil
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
	if err := rows.Err(); err != nil {
		return nil, err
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

	if err := LoadEnvCache(); err != nil {
		return id, err
	}
	return id, nil
}

// DeleteMapEnvSpawnPoolEntry deletes a per-map floating spawn pool entry and refreshes EnvCache.
func DeleteMapEnvSpawnPoolEntry(poolID int) error {
	_, err := Conn.Exec(`DELETE FROM map_env_spawn_pool WHERE pool_id = $1`, poolID)
	if err != nil {
		return err
	}
	return LoadEnvCache()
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

