package db

import (
	"database/sql"
	"encoding/json"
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
		_, err = tx.Exec(
			`UPDATE maps
			 SET map_name = $1, description = $2, map_type = $3, width = $4, height = $5,
			     max_floating_objects = COALESCE($6, max_floating_objects),
			     float_spawn_interval_sec = COALESCE($7, float_spawn_interval_sec),
			     is_sandbox_active = $8,
			     updated_at = NOW()
			 WHERE map_id = $9`,
			req.Name, req.Description, mapType, req.Width, req.Height,
			req.MaxFloatingObjects, req.FloatSpawnIntervalSec, req.IsSandboxActive, mapID,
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
		if req.AuthorID != nil && *req.AuthorID > 0 {
			ownerArg = *req.AuthorID
		} else if req.OwnerPlayerID != nil && *req.OwnerPlayerID > 0 {
			ownerArg = *req.OwnerPlayerID
		}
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
			req.AuthorID, req.IsPublished, req.IsSandboxActive, req.BaseID,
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
		`UPDATE maps SET is_universal = $1, is_published = $1, is_sandbox_active = CASE WHEN $1 THEN FALSE ELSE is_sandbox_active END, updated_at = NOW() WHERE map_id = $2`,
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
				 SET is_universal = TRUE, is_published = TRUE, is_sandbox_active = FALSE, updated_at = NOW()
				 WHERE blueprint_id = ANY($1) AND (is_universal = FALSE OR is_published = FALSE)`,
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
		`UPDATE env_blueprints SET is_universal = $1, is_published = $1, is_sandbox_active = CASE WHEN $1 THEN FALSE ELSE is_sandbox_active END, updated_at = NOW() WHERE blueprint_id = $2`,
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

// CloneEnvMapToDraft clones a map, its placements (preserving parent_placement_id hierarchy), and seat anchors into a draft.
func CloneEnvMapToDraft(sourceMapID int, authorID int) (*models.UniversalMapDetail, error) {
	src, err := GetUniversalMapDetail(sourceMapID)
	if err != nil {
		return nil, err
	}
	placements := make([]models.MapEnvPlacement, len(src.Placements))
	idToIdx := make(map[int]int, len(src.Placements))
	for i, hp := range src.Placements {
		idToIdx[hp.PlacementID] = i
		placements[i] = hp.MapEnvPlacement
		placements[i].PlacementID = 0
		placements[i].MapID = 0
		placements[i].ParentPlacementID = nil
	}
	for i, hp := range src.Placements {
		if hp.ParentPlacementID != nil {
			if pIdx, ok := idToIdx[*hp.ParentPlacementID]; ok {
				idx := pIdx
				placements[i].ParentIndex = &idx
			}
		}
	}
	maxF := src.MaxFloatingObjects
	floatInt := src.FloatSpawnIntervalSec
	baseRef := sourceMapID
	authorRef := authorID
	req := models.SaveUniversalMapRequest{
		Name:                  strings.TrimSpace(src.Name) + " (Draft)",
		Description:           src.Description,
		MapType:               src.MapType,
		Width:                 src.Width,
		Height:                src.Height,
		MaxFloatingObjects:    &maxF,
		FloatSpawnIntervalSec: &floatInt,
		Placements:            placements,
		SeatAnchors:           src.SeatAnchors,
		OwnerPlayerID:         &authorRef,
		AuthorID:              &authorRef,
		IsUniversal:           false,
		IsPublished:           false,
		IsSandboxActive:       false,
		BaseID:                &baseRef,
	}
	return SaveUniversalMap(req)
}

func SetEnvMapSandboxActive(mapID int, active bool) error {
	_, err := Conn.Exec(`UPDATE maps SET is_sandbox_active = $1, updated_at = NOW() WHERE map_id = $2 AND is_published = FALSE`, active, mapID)
	return err
}

// PublishEnvMap publishes a draft map (admin only), merging into base_id if cloned.
func PublishEnvMap(mapID int) (int, error) {
	src, err := GetUniversalMapDetail(mapID)
	if err != nil {
		return 0, err
	}
	if src.BaseID != nil && *src.BaseID > 0 {
		targetID := *src.BaseID
		placements := make([]models.MapEnvPlacement, len(src.Placements))
		idToIdx := make(map[int]int, len(src.Placements))
		for i, hp := range src.Placements {
			idToIdx[hp.PlacementID] = i
			placements[i] = hp.MapEnvPlacement
			placements[i].PlacementID = 0
			placements[i].MapID = targetID
			placements[i].ParentPlacementID = nil
		}
		for i, hp := range src.Placements {
			if hp.ParentPlacementID != nil {
				if pIdx, ok := idToIdx[*hp.ParentPlacementID]; ok {
					idx := pIdx
					placements[i].ParentIndex = &idx
				}
			}
		}
		maxF := src.MaxFloatingObjects
		floatInt := src.FloatSpawnIntervalSec
		cleanName := strings.TrimSuffix(src.Name, " (Draft)")
		saveReq := models.SaveUniversalMapRequest{
			ID:                    &targetID,
			Name:                  cleanName,
			Description:           src.Description,
			MapType:               src.MapType,
			Width:                 src.Width,
			Height:                src.Height,
			MaxFloatingObjects:    &maxF,
			FloatSpawnIntervalSec: &floatInt,
			Placements:            placements,
			SeatAnchors:           src.SeatAnchors,
			IsUniversal:           true,
			IsPublished:           true,
			IsSandboxActive:       false,
		}
		if _, err := SaveUniversalMap(saveReq); err != nil {
			return 0, err
		}
		if err := SetMapUniversal(targetID, true); err != nil {
			return 0, err
		}
		_, _ = Conn.Exec(`UPDATE campaign_missions SET map_id = $1 WHERE map_id = $2`, targetID, mapID)
		_ = DeleteUniversalMap(mapID)
		return targetID, nil
	}

	cleanName := strings.TrimSuffix(src.Name, " (Draft)")
	_, _ = Conn.Exec(`UPDATE maps SET map_name = $1 WHERE map_id = $2`, cleanName, mapID)
	if err := SetMapUniversal(mapID, true); err != nil {
		return 0, err
	}
	return mapID, nil
}

func DeactivateEnvMap(mapID int) error {
	return SetMapUniversal(mapID, false)
}

// CloneEnvBlueprintToDraft clones an env_blueprints row into a new draft owned by authorID.
func CloneEnvBlueprintToDraft(sourceBPID int, authorID int) (int, error) {
	EnvCache.Mu.RLock()
	src, ok := EnvCache.Blueprints[sourceBPID]
	EnvCache.Mu.RUnlock()
	if !ok {
		return 0, sql.ErrNoRows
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
	_, err := Conn.Exec(`UPDATE env_blueprints SET is_sandbox_active = $1, updated_at = NOW() WHERE blueprint_id = $2 AND is_published = FALSE`, active, blueprintID)
	if err == nil {
		_ = LoadEnvCache()
	}
	return err
}

// PublishEnvBlueprint publishes a draft blueprint (admin only), merging into base_id if cloned.
func PublishEnvBlueprint(blueprintID int) (int, error) {
	EnvCache.Mu.RLock()
	draft, ok := EnvCache.Blueprints[blueprintID]
	EnvCache.Mu.RUnlock()
	if !ok {
		return 0, sql.ErrNoRows
	}
	cleanName := strings.TrimSuffix(draft.Name, " (Draft)")
	if draft.BaseID != nil && *draft.BaseID > 0 {
		targetID := *draft.BaseID
		merged := draft
		merged.BlueprintID = targetID
		merged.Name = cleanName
		merged.IsUniversal = true
		merged.IsPublished = true
		merged.IsSandboxActive = false
		if _, err := UpsertEnvBlueprint(&merged); err != nil {
			return 0, err
		}
		if err := SetBlueprintUniversal(targetID, true); err != nil {
			return 0, err
		}
		_, _ = Conn.Exec(`UPDATE map_env_placements SET blueprint_id = $1 WHERE blueprint_id = $2`, targetID, blueprintID)
		_, _ = Conn.Exec(`UPDATE map_env_spawn_pool SET blueprint_id = $1 WHERE blueprint_id = $2`, targetID, blueprintID)
		_ = DeleteEnvBlueprint(blueprintID)
		return targetID, nil
	}
	_, _ = Conn.Exec(`UPDATE env_blueprints SET name = $1 WHERE blueprint_id = $2`, cleanName, blueprintID)
	if err := SetBlueprintUniversal(blueprintID, true); err != nil {
		return 0, err
	}
	return blueprintID, nil
}

func DeactivateEnvBlueprint(blueprintID int) error {
	return SetBlueprintUniversal(blueprintID, false)
}
