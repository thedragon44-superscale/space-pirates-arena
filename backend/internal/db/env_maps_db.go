package db

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"math"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/lib/pq"
	"space-pirates-arena-server/internal/models"
)

type dbQueryer interface {
	Query(query string, args ...any) (*sql.Rows, error)
	QueryRow(query string, args ...any) *sql.Row
}

// loadEnvBlueprintByID reads an env_blueprints row authoritatively from PostgreSQL (optionally locking it FOR UPDATE).
func loadEnvBlueprintByID(q dbQueryer, blueprintID int, forUpdate bool) (models.EnvBlueprint, error) {
	query := `SELECT eb.blueprint_id, eb.name, eb.object_type, COALESCE(eb.visual_preset, ''),
	                 eb.components, eb.orbiting_children, eb.physics_profile, eb.motion_profile,
	                 eb.bounding_radius, eb.is_enabled, eb.owner_player_id,
	                 eb.is_universal, eb.author_id, eb.is_published, eb.is_sandbox_active, eb.base_id
	          FROM env_blueprints eb
	          WHERE eb.blueprint_id = $1`
	if forUpdate {
		query += ` FOR UPDATE`
	}
	var bp models.EnvBlueprint
	var compRaw, childRaw, physRaw, motRaw []byte
	var ownerID, authorID, baseID sql.NullInt64
	if err := q.QueryRow(query, blueprintID).Scan(
		&bp.BlueprintID, &bp.Name, &bp.ObjectType, &bp.VisualPreset,
		&compRaw, &childRaw, &physRaw, &motRaw,
		&bp.BoundingRadius, &bp.IsEnabled, &ownerID,
		&bp.IsUniversal, &authorID, &bp.IsPublished, &bp.IsSandboxActive, &baseID,
	); err != nil {
		return models.EnvBlueprint{}, err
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
	return bp, nil
}

// loadBlueprintRadiiMap loads authoritative bounding_radius values for child blueprints from PostgreSQL.
func loadBlueprintRadiiMap(q dbQueryer, children []models.OrbitingChildSpec) (map[int]models.EnvBlueprint, error) {
	if len(children) == 0 {
		return map[int]models.EnvBlueprint{}, nil
	}
	ids := make([]int64, 0, len(children))
	seen := make(map[int]bool, len(children))
	for _, ch := range children {
		if ch.ChildBlueprintID > 0 && !seen[ch.ChildBlueprintID] {
			seen[ch.ChildBlueprintID] = true
			ids = append(ids, int64(ch.ChildBlueprintID))
		}
	}
	if len(ids) == 0 {
		return map[int]models.EnvBlueprint{}, nil
	}
	rows, err := q.Query(
		`SELECT blueprint_id, bounding_radius FROM env_blueprints WHERE blueprint_id = ANY($1)`,
		pq.Array(ids),
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make(map[int]models.EnvBlueprint, len(ids))
	for rows.Next() {
		var id int
		var radius float64
		if err := rows.Scan(&id, &radius); err != nil {
			return nil, err
		}
		out[id] = models.EnvBlueprint{BlueprintID: id, BoundingRadius: radius}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return out, nil
}

// replaceMapPlacementsTx replaces all map_env_placements for mapID in two passes (resolving ParentIndex links).
func replaceMapPlacementsTx(tx *sql.Tx, mapID int, placements []models.MapEnvPlacement) ([]models.MapEnvPlacement, error) {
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
		p.ParentPlacementID = nil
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
	return placements, nil
}

// syncMapSeatAnchorsTx derives command_base seat anchors from placements using authoritative DB blueprint metadata
// (falling back to explicitAnchors if provided) and atomically replaces map_seat_anchors for mapID.
func syncMapSeatAnchorsTx(tx *sql.Tx, mapID int, placements []models.MapEnvPlacement, explicitAnchors []models.MapSeatAnchor) error {
	bpMeta := make(map[int]struct {
		objectType   string
		visualPreset string
	})
	if len(placements) > 0 {
		bpIDs := make([]int64, 0, len(placements))
		seen := make(map[int]bool, len(placements))
		for _, p := range placements {
			if p.BlueprintID > 0 && !seen[p.BlueprintID] {
				seen[p.BlueprintID] = true
				bpIDs = append(bpIDs, int64(p.BlueprintID))
			}
		}
		if len(bpIDs) > 0 {
			rows, err := tx.Query(
				`SELECT blueprint_id, object_type, COALESCE(visual_preset, '')
				 FROM env_blueprints
				 WHERE blueprint_id = ANY($1)`,
				pq.Array(bpIDs),
			)
			if err != nil {
				return err
			}
			for rows.Next() {
				var id int
				var objType, preset string
				if err := rows.Scan(&id, &objType, &preset); err != nil {
					_ = rows.Close()
					return err
				}
				bpMeta[id] = struct {
					objectType   string
					visualPreset string
				}{objectType: objType, visualPreset: preset}
			}
			if err := rows.Err(); err != nil {
				_ = rows.Close()
				return err
			}
			if err := rows.Close(); err != nil {
				return err
			}
		}
	}

	derivedAnchors := make([]models.MapSeatAnchor, 0, 4)
	usedSeats := make(map[int]bool, 4)
	for i := range placements {
		p := &placements[i]
		meta, ok := bpMeta[p.BlueprintID]
		if !ok || meta.objectType != "command_base" {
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
		bpID := p.BlueprintID
		derivedAnchors = append(derivedAnchors, models.MapSeatAnchor{
			MapID:            mapID,
			SeatIndex:        seatIdx,
			PosX:             p.PosX,
			PosY:             p.PosY,
			RotationDeg:      p.Angle * 180.0 / math.Pi,
			BaseVisualPreset: meta.visualPreset,
			BlueprintID:      &bpID,
		})
	}

	var anchorsToSave []models.MapSeatAnchor
	if len(derivedAnchors) > 0 {
		anchorsToSave = derivedAnchors
	} else if explicitAnchors != nil {
		anchorsToSave = explicitAnchors
	}

	if _, err := tx.Exec(`DELETE FROM map_seat_anchors WHERE map_id = $1`, mapID); err != nil {
		return err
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
			return err
		}
	}
	return nil
}

// promoteMapBlueprintsTx promotes all blueprints referenced by mapID's placements and spawn pool
// (plus their transitive orbiting_children read directly from PostgreSQL) to published/universal.
func promoteMapBlueprintsTx(tx *sql.Tx, mapID int) error {
	bpRows, err := tx.Query(
		`SELECT DISTINCT blueprint_id FROM map_env_placements WHERE map_id = $1
		 UNION
		 SELECT DISTINCT blueprint_id FROM map_env_spawn_pool WHERE map_id = $1`,
		mapID,
	)
	if err != nil {
		return err
	}
	queue := make([]int, 0)
	visited := make(map[int]bool)
	for bpRows.Next() {
		var id int
		if err := bpRows.Scan(&id); err != nil {
			_ = bpRows.Close()
			return err
		}
		if id > 0 && !visited[id] {
			visited[id] = true
			queue = append(queue, id)
		}
	}
	if err := bpRows.Err(); err != nil {
		_ = bpRows.Close()
		return err
	}
	if err := bpRows.Close(); err != nil {
		return err
	}

	for head := 0; head < len(queue); head++ {
		var childRaw []byte
		err := tx.QueryRow(
			`SELECT orbiting_children FROM env_blueprints WHERE blueprint_id = $1`,
			queue[head],
		).Scan(&childRaw)
		if errors.Is(err, sql.ErrNoRows) {
			continue
		}
		if err != nil {
			return err
		}
		var children []models.OrbitingChildSpec
		if len(childRaw) > 0 && json.Unmarshal(childRaw, &children) == nil {
			for _, ch := range children {
				if ch.ChildBlueprintID > 0 && !visited[ch.ChildBlueprintID] {
					visited[ch.ChildBlueprintID] = true
					queue = append(queue, ch.ChildBlueprintID)
				}
			}
		}
	}

	if len(queue) == 0 {
		return nil
	}
	ids := make([]int64, len(queue))
	for i, id := range queue {
		ids[i] = int64(id)
	}
	_, err = tx.Exec(
		`UPDATE env_blueprints
		 SET is_universal = TRUE, is_published = TRUE, is_sandbox_active = FALSE, updated_at = NOW()
		 WHERE blueprint_id = ANY($1)
		   AND (is_universal = FALSE OR is_published = FALSE OR is_sandbox_active = TRUE)`,
		pq.Array(ids),
	)
	return err
}

// --- UNIFIED MAPS & HYDRATED PLACEMENTS CRUD ---

func ListUniversalMaps(mapType string, includePreview bool, viewerPlayerID int, includeAllPrivate bool) ([]models.UniversalMapSummary, error) {
	return listUniversalMapsInternal(mapType, includePreview, viewerPlayerID, includeAllPrivate, nil)
}

func ListUniversalMapsScoped(mapType string, includePreview bool, filter models.ContentScopeFilter) ([]models.UniversalMapSummary, error) {
	return listUniversalMapsInternal(mapType, includePreview, 0, false, &filter)
}

func listUniversalMapsInternal(mapType string, includePreview bool, viewerPlayerID int, includeAllPrivate bool, scopeFilter *models.ContentScopeFilter) ([]models.UniversalMapSummary, error) {
	query := `SELECT m.map_id, m.map_key, m.map_name, COALESCE(m.description, ''),
	                 COALESCE(m.map_type, 'arena'), m.width, m.height,
	                 COALESCE(m.max_floating_objects, 6), COALESCE(m.float_spawn_interval_sec, 4.0),
	                 COUNT(p.placement_id)::int AS placement_count,
	                 COALESCE((SELECT COUNT(*) FROM map_seat_anchors a WHERE a.map_id = m.map_id), 0)::int AS base_count,
	                 m.owner_player_id, COALESCE(u.username, ''), m.is_universal,
	                 m.author_id, COALESCE(au.username, COALESCE(u.username, '')),
	                 m.is_published, m.is_sandbox_active, m.base_id,
	                 COALESCE(m.updated_at, NOW())
	          FROM maps m
	          LEFT JOIN map_env_placements p ON p.map_id = m.map_id
	          LEFT JOIN players u ON u.id = m.owner_player_id
	          LEFT JOIN players au ON au.id = m.author_id`
	conds := make([]string, 0, 3)
	args := make([]interface{}, 0, 3)
	if mapType == "arena" || mapType == "theatre" {
		args = append(args, mapType)
		conds = append(conds, fmt.Sprintf(`m.map_type = $%d`, len(args)))
	}
	if scopeFilter != nil {
		if scopeFilter.IncludeAuthorSandboxID > 0 {
			args = append(args, scopeFilter.IncludeAuthorSandboxID)
			conds = append(conds, fmt.Sprintf(`(m.is_published = TRUE OR (m.is_published = FALSE AND m.is_sandbox_active = TRUE AND m.author_id = $%d))`, len(args)))
		} else if scopeFilter.Scope == "drafts" {
			conds = append(conds, `m.is_published = FALSE`)
			if scopeFilter.AuthorID > 0 {
				args = append(args, scopeFilter.AuthorID)
				conds = append(conds, fmt.Sprintf(`m.author_id = $%d`, len(args)))
			}
		} else {
			conds = append(conds, `m.is_published = TRUE`)
		}
	} else if !includeAllPrivate {
		if viewerPlayerID > 0 {
			args = append(args, viewerPlayerID)
			conds = append(conds, fmt.Sprintf(`(m.is_published = TRUE OR m.author_id = $%d OR m.owner_player_id = $%d)`, len(args), len(args)))
		} else {
			conds = append(conds, `m.is_published = TRUE`)
		}
	}
	if len(conds) > 0 {
		query += ` WHERE ` + conds[0]
		for _, c := range conds[1:] {
			query += ` AND ` + c
		}
	}
	query += ` GROUP BY m.map_id, m.map_key, m.map_name, m.description, m.map_type, m.width, m.height,
	                    m.max_floating_objects, m.float_spawn_interval_sec, m.owner_player_id, u.username, m.is_universal,
	                    m.author_id, au.username, m.is_published, m.is_sandbox_active, m.base_id, m.updated_at
	           ORDER BY m.map_id ASC`

	rows, err := Conn.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	list := make([]models.UniversalMapSummary, 0)
	for rows.Next() {
		var m models.UniversalMapSummary
		var ownerID, authorID, baseID sql.NullInt64
		if err := rows.Scan(
			&m.ID, &m.MapKey, &m.Name, &m.Description, &m.MapType, &m.Width, &m.Height,
			&m.MaxFloatingObjects, &m.FloatSpawnIntervalSec,
			&m.PlacementCount, &m.BaseCount, &ownerID, &m.OwnerUsername, &m.IsUniversal,
			&authorID, &m.AuthorUsername, &m.IsPublished, &m.IsSandboxActive, &baseID,
			&m.UpdatedAt,
		); err != nil {
			return nil, err
		}
		if ownerID.Valid {
			v := int(ownerID.Int64)
			m.OwnerPlayerID = &v
		}
		if authorID.Valid {
			v := int(authorID.Int64)
			m.AuthorID = &v
		}
		if baseID.Valid {
			v := int(baseID.Int64)
			m.BaseID = &v
		}
		list = append(list, m)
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
				return list[i].ID < list[j].ID
			default:
				if scopeFilter.Scope == "drafts" && !list[i].UpdatedAt.Equal(list[j].UpdatedAt) {
					return list[i].UpdatedAt.After(list[j].UpdatedAt)
				}
				return list[i].ID < list[j].ID
			}
		})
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
	var ownerID, authorID, baseID sql.NullInt64
	err := Conn.QueryRow(
		`SELECT m.map_id, m.map_key, m.map_name, COALESCE(m.description, ''),
		        COALESCE(m.map_type, 'arena'), m.width, m.height,
		        COALESCE(m.max_floating_objects, 6), COALESCE(m.float_spawn_interval_sec, 4.0),
		        m.owner_player_id, COALESCE(u.username, ''), m.is_universal,
		        m.author_id, COALESCE(au.username, COALESCE(u.username, '')),
		        m.is_published, m.is_sandbox_active, m.base_id,
		        COALESCE(m.updated_at, NOW())
		 FROM maps m
		 LEFT JOIN players u ON u.id = m.owner_player_id
		 LEFT JOIN players au ON au.id = m.author_id
		 WHERE m.map_id = $1`,
		mapID,
	).Scan(
		&detail.ID, &detail.MapKey, &detail.Name, &detail.Description,
		&detail.MapType, &detail.Width, &detail.Height,
		&detail.MaxFloatingObjects, &detail.FloatSpawnIntervalSec,
		&ownerID, &detail.OwnerUsername, &detail.IsUniversal,
		&authorID, &detail.AuthorUsername, &detail.IsPublished, &detail.IsSandboxActive, &baseID,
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
	if authorID.Valid {
		v := int(authorID.Int64)
		detail.AuthorID = &v
	}
	if baseID.Valid {
		v := int(baseID.Int64)
		detail.BaseID = &v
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
		var isPublished bool
		if err := tx.QueryRow(`SELECT is_published FROM maps WHERE map_id = $1 FOR UPDATE`, mapID).Scan(&isPublished); err != nil {
			return nil, err
		}
		if isPublished && req.IsSandboxActive {
			return nil, fmt.Errorf("cannot enable sandbox on a published map")
		}
		_, err = tx.Exec(
			`UPDATE maps
			 SET map_name = $1, description = $2, map_type = $3, width = $4, height = $5,
			     max_floating_objects = COALESCE($6, max_floating_objects),
			     float_spawn_interval_sec = COALESCE($7, float_spawn_interval_sec),
			     is_sandbox_active = CASE WHEN is_published = FALSE THEN $8 ELSE FALSE END,
			     updated_at = NOW()
			 WHERE map_id = $9`,
			req.Name, req.Description, mapType, req.Width, req.Height,
			req.MaxFloatingObjects, req.FloatSpawnIntervalSec, req.IsSandboxActive, mapID,
		)
		if err != nil {
			return nil, err
		}
	} else {
		if req.IsPublished && req.IsSandboxActive {
			return nil, fmt.Errorf("cannot enable sandbox on a published map")
		}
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
		if req.AuthorID != nil && *req.AuthorID > 0 {
			ownerArg = *req.AuthorID
		} else if req.OwnerPlayerID != nil && *req.OwnerPlayerID > 0 {
			ownerArg = *req.OwnerPlayerID
		}
		sandboxActive := req.IsSandboxActive && !req.IsPublished
		err = tx.QueryRow(
			`INSERT INTO maps (
				map_key, map_name, description, map_type, width, height,
				max_floating_objects, float_spawn_interval_sec,
				owner_player_id, is_universal,
				author_id, is_published, is_sandbox_active, base_id, updated_at
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, NOW())
			 RETURNING map_id`,
			mapKey, req.Name, req.Description, mapType, req.Width, req.Height,
			maxFloat, floatInt, ownerArg, req.IsPublished,
			req.AuthorID, req.IsPublished, sandboxActive, req.BaseID,
		).Scan(&mapID)
		if err != nil {
			return nil, err
		}
	}

	if _, err := replaceMapPlacementsTx(tx, mapID, req.Placements); err != nil {
		return nil, err
	}
	if err := syncMapSeatAnchorsTx(tx, mapID, req.Placements, req.SeatAnchors); err != nil {
		return nil, err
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
	return LoadEnvCache()
}

// GetMapOwnership returns the author/owner ID (nil if house/live) and is_published flag for a map.
func GetMapOwnership(mapID int) (*int, bool, error) {
	var ownerID, authorID sql.NullInt64
	var isPublished bool
	err := Conn.QueryRow(
		`SELECT COALESCE(author_id, owner_player_id), owner_player_id, is_published FROM maps WHERE map_id = $1`,
		mapID,
	).Scan(&authorID, &ownerID, &isPublished)
	if err != nil {
		return nil, false, err
	}
	if authorID.Valid {
		v := int(authorID.Int64)
		return &v, isPublished, nil
	}
	if ownerID.Valid {
		v := int(ownerID.Int64)
		return &v, isPublished, nil
	}
	return nil, isPublished, nil
}

// GetBlueprintOwnership returns the author/owner ID, is_published flag, and object_type for a blueprint.
func GetBlueprintOwnership(blueprintID int) (*int, bool, string, error) {
	var ownerID, authorID sql.NullInt64
	var isPublished bool
	var objectType string
	err := Conn.QueryRow(
		`SELECT COALESCE(author_id, owner_player_id), owner_player_id, is_published, object_type FROM env_blueprints WHERE blueprint_id = $1`,
		blueprintID,
	).Scan(&authorID, &ownerID, &isPublished, &objectType)
	if err != nil {
		return nil, false, "", err
	}
	if authorID.Valid {
		v := int(authorID.Int64)
		return &v, isPublished, objectType, nil
	}
	if ownerID.Valid {
		v := int(ownerID.Int64)
		return &v, isPublished, objectType, nil
	}
	return nil, isPublished, objectType, nil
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

// CanPlayerUseBlueprints ensures non-admin authors only reference published blueprints or their own drafts
// (Migration 064 draft-pipeline contract).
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
		   AND is_published = FALSE
		   AND COALESCE(author_id, owner_player_id) IS DISTINCT FROM $2
		 LIMIT 1`,
		pq.Array(uniq), playerID,
	).Scan(&blockedID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	return fmt.Errorf("cannot reference another author's unpublished blueprint (#%d)", blockedID)
}

// SetMapUniversal promotes a map to (or removes it from) the main universal roster.
// Promoting to universal also promotes any draft blueprints referenced by the map's placements
// or spawn pool (and their orbiting children) so all players can render it cleanly.
func SetMapUniversal(mapID int, isUniversal bool) error {
	tx, err := Conn.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	res, err := tx.Exec(
		`UPDATE maps SET is_universal = $1, is_published = $1, is_sandbox_active = CASE WHEN $1 THEN FALSE ELSE is_sandbox_active END, updated_at = NOW() WHERE map_id = $2`,
		isUniversal, mapID,
	)
	if err != nil {
		return err
	}
	aff, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if aff == 0 {
		return sql.ErrNoRows
	}

	if isUniversal {
		if err := promoteMapBlueprintsTx(tx, mapID); err != nil {
			return err
		}
	}

	if err := tx.Commit(); err != nil {
		return err
	}
	if isUniversal {
		return LoadEnvCache()
	}
	return nil
}

// SetBlueprintUniversal promotes a blueprint to (or removes it from) the main universal roster.
func SetBlueprintUniversal(blueprintID int, isUniversal bool) error {
	tx, err := Conn.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	var objType string
	err = tx.QueryRow(`SELECT object_type FROM env_blueprints WHERE blueprint_id = $1 FOR UPDATE`, blueprintID).Scan(&objType)
	if err != nil {
		return err
	}
	if objType == "command_base" && !isUniversal {
		return fmt.Errorf("command_base presets must remain universal")
	}
	res, err := tx.Exec(
		`UPDATE env_blueprints SET is_universal = $1, is_published = $1, is_sandbox_active = CASE WHEN $1 THEN FALSE ELSE is_sandbox_active END, updated_at = NOW() WHERE blueprint_id = $2`,
		isUniversal, blueprintID,
	)
	if err != nil {
		return err
	}
	aff, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if aff == 0 {
		return sql.ErrNoRows
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	return LoadEnvCache()
}

// CloneEnvMapToDraft atomically clones a map, its placements (preserving parent_placement_id hierarchy),
// seat anchors, and map_env_spawn_pool entries into a draft owned by authorID.
func CloneEnvMapToDraft(sourceMapID int, authorID int) (*models.UniversalMapDetail, error) {
	tx, err := Conn.Begin()
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	var srcName, srcDesc, srcMapType string
	var srcW, srcH, srcFloatInt float64
	var srcMaxFloat int
	err = tx.QueryRow(
		`SELECT map_name, COALESCE(description, ''), COALESCE(map_type, 'arena'),
		        width, height, COALESCE(max_floating_objects, 6), COALESCE(float_spawn_interval_sec, 4.0)
		 FROM maps WHERE map_id = $1`,
		sourceMapID,
	).Scan(&srcName, &srcDesc, &srcMapType, &srcW, &srcH, &srcMaxFloat, &srcFloatInt)
	if err != nil {
		return nil, err
	}

	rawPlacements, err := loadMapPlacementsTx(tx, sourceMapID)
	if err != nil {
		return nil, err
	}
	rawAnchors, err := loadMapSeatAnchorsTx(tx, sourceMapID)
	if err != nil {
		return nil, err
	}

	placements := make([]models.MapEnvPlacement, len(rawPlacements))
	idToIdx := make(map[int]int, len(rawPlacements))
	for i, p := range rawPlacements {
		idToIdx[p.PlacementID] = i
		placements[i] = p
		placements[i].PlacementID = 0
		placements[i].MapID = 0
		placements[i].ParentPlacementID = nil
	}
	for i, p := range rawPlacements {
		if p.ParentPlacementID != nil {
			if pIdx, ok := idToIdx[*p.ParentPlacementID]; ok {
				idx := pIdx
				placements[i].ParentIndex = &idx
			}
		}
	}

	mapKey := "umap_" + strconv.FormatInt(time.Now().UnixNano(), 36)
	draftName := strings.TrimSpace(srcName) + " (Draft)"
	var newMapID int
	err = tx.QueryRow(
		`INSERT INTO maps (
			map_key, map_name, description, map_type, width, height,
			max_floating_objects, float_spawn_interval_sec,
			owner_player_id, is_universal,
			author_id, is_published, is_sandbox_active, base_id, updated_at
		) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, FALSE, $9, FALSE, FALSE, $10, NOW())
		 RETURNING map_id`,
		mapKey, draftName, srcDesc, srcMapType, srcW, srcH,
		srcMaxFloat, srcFloatInt, authorID, sourceMapID,
	).Scan(&newMapID)
	if err != nil {
		return nil, err
	}

	if _, err := replaceMapPlacementsTx(tx, newMapID, placements); err != nil {
		return nil, err
	}
	if err := syncMapSeatAnchorsTx(tx, newMapID, placements, rawAnchors); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(
		`INSERT INTO map_env_spawn_pool (
			map_id, blueprint_id, spawn_weight, max_concurrent,
			scale_override, speed_min, speed_max, min_wraps, max_wraps, is_enabled
		)
		SELECT $1, blueprint_id, spawn_weight, max_concurrent,
		       scale_override, speed_min, speed_max, min_wraps, max_wraps, is_enabled
		FROM map_env_spawn_pool
		WHERE map_id = $2
		ORDER BY pool_id ASC`,
		newMapID, sourceMapID,
	); err != nil {
		return nil, err
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}
	if err := LoadEnvCache(); err != nil {
		return nil, err
	}
	return GetUniversalMapDetail(newMapID)
}

func loadMapPlacementsTx(tx *sql.Tx, mapID int) ([]models.MapEnvPlacement, error) {
	rows, err := tx.Query(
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

func loadMapSeatAnchorsTx(tx *sql.Tx, mapID int) ([]models.MapSeatAnchor, error) {
	rows, err := tx.Query(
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
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return anchors, nil
}

func SetEnvMapSandboxActive(mapID int, active bool) error {
	res, err := Conn.Exec(
		`UPDATE maps SET is_sandbox_active = $1, updated_at = NOW() WHERE map_id = $2 AND is_published = FALSE`,
		active, mapID,
	)
	if err != nil {
		return err
	}
	aff, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if aff == 0 {
		var isPublished bool
		err := Conn.QueryRow(`SELECT is_published FROM maps WHERE map_id = $1`, mapID).Scan(&isPublished)
		if errors.Is(err, sql.ErrNoRows) {
			return sql.ErrNoRows
		}
		if err != nil {
			return err
		}
		if isPublished {
			return fmt.Errorf("cannot change sandbox state on a published map")
		}
		return sql.ErrNoRows
	}
	return nil
}

// PublishEnvMap atomically publishes a draft map (admin only), merging into base_id if cloned.
func PublishEnvMap(mapID int) (int, error) {
	tx, err := Conn.Begin()
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback() }()

	var srcName, srcDesc, srcMapType string
	var srcW, srcH, srcFloatInt float64
	var srcMaxFloat int
	var baseID sql.NullInt64
	err = tx.QueryRow(
		`SELECT map_name, COALESCE(description, ''), COALESCE(map_type, 'arena'),
		        width, height, COALESCE(max_floating_objects, 6), COALESCE(float_spawn_interval_sec, 4.0),
		        base_id
		 FROM maps WHERE map_id = $1 FOR UPDATE`,
		mapID,
	).Scan(&srcName, &srcDesc, &srcMapType, &srcW, &srcH, &srcMaxFloat, &srcFloatInt, &baseID)
	if err != nil {
		return 0, err
	}

	cleanName := strings.TrimSuffix(srcName, " (Draft)")
	targetID := mapID

	if baseID.Valid && baseID.Int64 > 0 {
		targetID = int(baseID.Int64)
		var lockedTarget int
		if err := tx.QueryRow(`SELECT map_id FROM maps WHERE map_id = $1 FOR UPDATE`, targetID).Scan(&lockedTarget); err != nil {
			return 0, err
		}

		rawPlacements, err := loadMapPlacementsTx(tx, mapID)
		if err != nil {
			return 0, err
		}
		rawAnchors, err := loadMapSeatAnchorsTx(tx, mapID)
		if err != nil {
			return 0, err
		}

		placements := make([]models.MapEnvPlacement, len(rawPlacements))
		idToIdx := make(map[int]int, len(rawPlacements))
		for i, p := range rawPlacements {
			idToIdx[p.PlacementID] = i
			placements[i] = p
			placements[i].PlacementID = 0
			placements[i].MapID = targetID
			placements[i].ParentPlacementID = nil
		}
		for i, p := range rawPlacements {
			if p.ParentPlacementID != nil {
				if pIdx, ok := idToIdx[*p.ParentPlacementID]; ok {
					idx := pIdx
					placements[i].ParentIndex = &idx
				}
			}
		}

		if _, err := tx.Exec(
			`UPDATE maps
			 SET map_name = $1, description = $2, map_type = $3, width = $4, height = $5,
			     max_floating_objects = $6, float_spawn_interval_sec = $7,
			     is_universal = TRUE, is_published = TRUE, is_sandbox_active = FALSE,
			     updated_at = NOW()
			 WHERE map_id = $8`,
			cleanName, srcDesc, srcMapType, srcW, srcH, srcMaxFloat, srcFloatInt, targetID,
		); err != nil {
			return 0, err
		}

		if _, err := replaceMapPlacementsTx(tx, targetID, placements); err != nil {
			return 0, err
		}
		if err := syncMapSeatAnchorsTx(tx, targetID, placements, rawAnchors); err != nil {
			return 0, err
		}

		if _, err := tx.Exec(`DELETE FROM map_env_spawn_pool WHERE map_id = $1`, targetID); err != nil {
			return 0, err
		}
		if _, err := tx.Exec(
			`INSERT INTO map_env_spawn_pool (
				map_id, blueprint_id, spawn_weight, max_concurrent,
				scale_override, speed_min, speed_max, min_wraps, max_wraps, is_enabled
			)
			SELECT $1, blueprint_id, spawn_weight, max_concurrent,
			       scale_override, speed_min, speed_max, min_wraps, max_wraps, is_enabled
			FROM map_env_spawn_pool
			WHERE map_id = $2
			ORDER BY pool_id ASC`,
			targetID, mapID,
		); err != nil {
			return 0, err
		}

		if err := promoteMapBlueprintsTx(tx, targetID); err != nil {
			return 0, err
		}
		if _, err := tx.Exec(`UPDATE campaign_missions SET map_id = $1 WHERE map_id = $2`, targetID, mapID); err != nil {
			return 0, err
		}
		if _, err := tx.Exec(`DELETE FROM maps WHERE map_id = $1`, mapID); err != nil {
			return 0, err
		}
	} else {
		if _, err := tx.Exec(
			`UPDATE maps
			 SET map_name = $1, is_universal = TRUE, is_published = TRUE, is_sandbox_active = FALSE, updated_at = NOW()
			 WHERE map_id = $2`,
			cleanName, mapID,
		); err != nil {
			return 0, err
		}
		if err := promoteMapBlueprintsTx(tx, mapID); err != nil {
			return 0, err
		}
	}

	if err := tx.Commit(); err != nil {
		return 0, err
	}
	if err := LoadEnvCache(); err != nil {
		return targetID, err
	}
	return targetID, nil
}

func DeactivateEnvMap(mapID int) error {
	return SetMapUniversal(mapID, false)
}

// CloneEnvBlueprintToDraft clones an env_blueprints row directly from PostgreSQL into a new draft owned by authorID.
func CloneEnvBlueprintToDraft(sourceBPID int, authorID int) (int, error) {
	src, err := loadEnvBlueprintByID(Conn, sourceBPID, false)
	if err != nil {
		return 0, err
	}
	if src.ObjectType == "command_base" {
		return 0, fmt.Errorf("command_base presets are locked and cannot be cloned")
	}
	baseRef := sourceBPID
	authorRef := authorID
	cp := src
	cp.BlueprintID = 0
	cp.Name = strings.TrimSpace(src.Name) + " (Draft)"
	cp.OwnerPlayerID = &authorRef
	cp.AuthorID = &authorRef
	cp.IsUniversal = false
	cp.IsPublished = false
	cp.IsSandboxActive = false
	cp.BaseID = &baseRef
	return UpsertEnvBlueprint(&cp)
}

func SetEnvBlueprintSandboxActive(blueprintID int, active bool) error {
	res, err := Conn.Exec(
		`UPDATE env_blueprints SET is_sandbox_active = $1, updated_at = NOW() WHERE blueprint_id = $2 AND is_published = FALSE`,
		active, blueprintID,
	)
	if err != nil {
		return err
	}
	aff, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if aff == 0 {
		var isPublished bool
		err := Conn.QueryRow(`SELECT is_published FROM env_blueprints WHERE blueprint_id = $1`, blueprintID).Scan(&isPublished)
		if errors.Is(err, sql.ErrNoRows) {
			return sql.ErrNoRows
		}
		if err != nil {
			return err
		}
		if isPublished {
			return fmt.Errorf("cannot change sandbox state on a published blueprint")
		}
		return sql.ErrNoRows
	}
	return LoadEnvCache()
}

// PublishEnvBlueprint atomically publishes a draft blueprint (admin only), merging into base_id if cloned.
func PublishEnvBlueprint(blueprintID int) (int, error) {
	tx, err := Conn.Begin()
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback() }()

	draft, err := loadEnvBlueprintByID(tx, blueprintID, true)
	if err != nil {
		return 0, err
	}
	cleanName := strings.TrimSuffix(draft.Name, " (Draft)")
	targetID := blueprintID

	if draft.BaseID != nil && *draft.BaseID > 0 {
		targetID = *draft.BaseID
		var targetObjType string
		if err := tx.QueryRow(
			`SELECT object_type FROM env_blueprints WHERE blueprint_id = $1 FOR UPDATE`,
			targetID,
		).Scan(&targetObjType); err != nil {
			return 0, err
		}
		if targetObjType == "command_base" || draft.ObjectType == "command_base" {
			return 0, fmt.Errorf("command_base presets are locked and non-customizable")
		}

		// Remap any self-references in draft.OrbitingChildren before computing bounding radius / persisting.
		for i := range draft.OrbitingChildren {
			if draft.OrbitingChildren[i].ChildBlueprintID == blueprintID {
				draft.OrbitingChildren[i].ChildBlueprintID = targetID
			}
		}
		childRadii, err := loadBlueprintRadiiMap(tx, draft.OrbitingChildren)
		if err != nil {
			return 0, err
		}
		draft.BoundingRadius = ComputeEnvBoundingRadius(&draft, childRadii)

		compBytes, err := json.Marshal(draft.Components)
		if err != nil {
			return 0, err
		}
		childBytes, err := json.Marshal(draft.OrbitingChildren)
		if err != nil {
			return 0, err
		}
		physBytes, err := json.Marshal(draft.PhysicsProfile)
		if err != nil {
			return 0, err
		}
		motBytes, err := json.Marshal(draft.MotionProfile)
		if err != nil {
			return 0, err
		}

		if _, err := tx.Exec(
			`UPDATE env_blueprints
			 SET name = $1, object_type = $2, components = $3, orbiting_children = $4,
			     physics_profile = $5, motion_profile = $6, bounding_radius = $7,
			     is_enabled = $8, is_universal = TRUE, is_published = TRUE, is_sandbox_active = FALSE,
			     updated_at = NOW()
			 WHERE blueprint_id = $9`,
			cleanName, draft.ObjectType, compBytes, childBytes,
			physBytes, motBytes, draft.BoundingRadius, draft.IsEnabled, targetID,
		); err != nil {
			return 0, err
		}

		if _, err := tx.Exec(`UPDATE map_env_placements SET blueprint_id = $1 WHERE blueprint_id = $2`, targetID, blueprintID); err != nil {
			return 0, err
		}
		if _, err := tx.Exec(`UPDATE map_env_spawn_pool SET blueprint_id = $1 WHERE blueprint_id = $2`, targetID, blueprintID); err != nil {
			return 0, err
		}
		if _, err := tx.Exec(`UPDATE map_seat_anchors SET blueprint_id = $1 WHERE blueprint_id = $2`, targetID, blueprintID); err != nil {
			return 0, err
		}

		// Remap any env_blueprints.orbiting_children JSONB entries referencing draft blueprintID -> targetID.
		type orbitUpdate struct {
			bpID     int
			children []models.OrbitingChildSpec
		}
		orbitRows, err := tx.Query(
			`SELECT blueprint_id, orbiting_children
			 FROM env_blueprints
			 WHERE blueprint_id <> $1
			   AND EXISTS (
			       SELECT 1
			       FROM jsonb_array_elements(COALESCE(orbiting_children, '[]'::jsonb)) elem
			       WHERE elem->>'child_blueprint_id' = $2
			   )
			 FOR UPDATE`,
			blueprintID, strconv.Itoa(blueprintID),
		)
		if err != nil {
			return 0, err
		}
		updates := make([]orbitUpdate, 0)
		for orbitRows.Next() {
			var parentID int
			var raw []byte
			if err := orbitRows.Scan(&parentID, &raw); err != nil {
				_ = orbitRows.Close()
				return 0, err
			}
			var children []models.OrbitingChildSpec
			if err := json.Unmarshal(raw, &children); err != nil {
				_ = orbitRows.Close()
				return 0, fmt.Errorf("unmarshal orbiting_children for blueprint %d: %w", parentID, err)
			}
			changed := false
			for i := range children {
				if children[i].ChildBlueprintID == blueprintID {
					children[i].ChildBlueprintID = targetID
					changed = true
				}
			}
			if changed {
				updates = append(updates, orbitUpdate{bpID: parentID, children: children})
			}
		}
		if err := orbitRows.Err(); err != nil {
			_ = orbitRows.Close()
			return 0, err
		}
		if err := orbitRows.Close(); err != nil {
			return 0, err
		}
		for _, u := range updates {
			raw, err := json.Marshal(u.children)
			if err != nil {
				return 0, err
			}
			if _, err := tx.Exec(
				`UPDATE env_blueprints SET orbiting_children = $1, updated_at = NOW() WHERE blueprint_id = $2`,
				raw, u.bpID,
			); err != nil {
				return 0, err
			}
		}

		if _, err := tx.Exec(`DELETE FROM env_blueprints WHERE blueprint_id = $1`, blueprintID); err != nil {
			return 0, err
		}
	} else {
		if _, err := tx.Exec(
			`UPDATE env_blueprints
			 SET name = $1, is_universal = TRUE, is_published = TRUE, is_sandbox_active = FALSE, updated_at = NOW()
			 WHERE blueprint_id = $2`,
			cleanName, blueprintID,
		); err != nil {
			return 0, err
		}
	}

	if err := tx.Commit(); err != nil {
		return 0, err
	}
	if err := LoadEnvCache(); err != nil {
		return targetID, err
	}
	return targetID, nil
}

func DeactivateEnvBlueprint(blueprintID int) error {
	return SetBlueprintUniversal(blueprintID, false)
}
