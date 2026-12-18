package api

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"

	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/game/spacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

func viewerIdentity(r *http.Request) (viewerID int, isAdmin bool, includeAllPrivate bool) {
	if claims := optionalAuthClaims(r); claims != nil {
		viewerID = claims.PlayerID
		isAdmin = db.IsHouseAdminRole(claims.Role)
		includeAllPrivate = isAdmin && strings.EqualFold(strings.TrimSpace(r.URL.Query().Get("includePrivate")), "true")
	}
	return viewerID, isAdmin, includeAllPrivate
}

func canViewerReadMapInContext(r *http.Request, viewerID int, mapID int) bool {
	if db.CanPlayerAccessMap(viewerID, mapID) {
		return true
	}
	roomID := strings.TrimSpace(r.URL.Query().Get("roomId"))
	return roomID != "" && spacePiratesArena.IsPlayerInRoomWithMap(viewerID, roomID, mapID)
}

func canMutateOwned(playerID int, isAdmin bool, ownerID *int, isUniversal bool) bool {
	if isAdmin {
		return true
	}
	return !isUniversal && ownerID != nil && *ownerID == playerID
}

// EnvBlueprintsHandler serves GET / POST / DELETE /api/env/blueprints.
func EnvBlueprintsHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}

	switch r.Method {
	case "GET":
		viewerID, _, includeAllPrivate := viewerIdentity(r)
		list, err := db.ListEnvBlueprintsForViewer(true, viewerID, includeAllPrivate)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Vary", "Authorization")
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(list)

	case "POST":
		claims, ok := requireAuthClaims(w, r)
		if !ok {
			return
		}
		isAdmin := db.IsHouseAdminRole(claims.Role)
		var req models.EnvBlueprint
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		req.Name = strings.TrimSpace(req.Name)
		if req.Name == "" || req.ObjectType == "" || len(req.Components) == 0 {
			http.Error(w, "name, objectType, and at least one component are required", http.StatusBadRequest)
			return
		}
		if req.BlueprintID > 0 {
			ownerID, isUniversal, _, err := db.GetBlueprintOwnership(req.BlueprintID)
			if err == sql.ErrNoRows {
				http.Error(w, "Blueprint not found", http.StatusNotFound)
				return
			}
			if err != nil {
				http.Error(w, err.Error(), http.StatusInternalServerError)
				return
			}
			if !canMutateOwned(claims.PlayerID, isAdmin, ownerID, isUniversal) {
				http.Error(w, "Forbidden: you can only edit your own private objects", http.StatusForbidden)
				return
			}
			req.OwnerPlayerID = ownerID
			req.IsUniversal = isUniversal
		} else if isAdmin {
			req.OwnerPlayerID = nil
			req.IsUniversal = true
		} else {
			pid := claims.PlayerID
			req.OwnerPlayerID = &pid
			req.IsUniversal = false
		}

		childIDs := make([]int, 0, len(req.OrbitingChildren))
		for _, ch := range req.OrbitingChildren {
			childIDs = append(childIDs, ch.ChildBlueprintID)
		}
		if err := db.CanPlayerUseBlueprints(claims.PlayerID, isAdmin, childIDs); err != nil {
			http.Error(w, err.Error(), http.StatusForbidden)
			return
		}

		id, err := db.UpsertEnvBlueprint(&req)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success":        true,
			"blueprintId":    id,
			"boundingRadius": req.BoundingRadius,
			"isUniversal":    req.IsUniversal,
			"ownerPlayerId":  req.OwnerPlayerID,
		})

	case "DELETE":
		claims, ok := requireAuthClaims(w, r)
		if !ok {
			return
		}
		isAdmin := db.IsHouseAdminRole(claims.Role)
		id, err := strconv.Atoi(r.URL.Query().Get("id"))
		if err != nil || id <= 0 {
			http.Error(w, "Missing or invalid id", http.StatusBadRequest)
			return
		}
		ownerID, isUniversal, _, err := db.GetBlueprintOwnership(id)
		if err == sql.ErrNoRows {
			http.Error(w, "Blueprint not found", http.StatusNotFound)
			return
		}
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		if !canMutateOwned(claims.PlayerID, isAdmin, ownerID, isUniversal) {
			http.Error(w, "Forbidden: you can only delete your own private objects", http.StatusForbidden)
			return
		}
		if err := db.DeleteEnvBlueprint(id); err != nil {
			if strings.Contains(err.Error(), "foreign key") || strings.Contains(err.Error(), "23503") {
				http.Error(w, "Cannot delete object: it is still placed on a saved map", http.StatusConflict)
				return
			}
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]bool{"success": true})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// EnvPlacementsHandler serves GET / POST /api/env/placements for the Arena Map Builder.
func EnvPlacementsHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}

	switch r.Method {
	case "GET":
		mapID, err := strconv.Atoi(r.URL.Query().Get("mapId"))
		if err != nil || mapID <= 0 {
			http.Error(w, "Missing or invalid mapId", http.StatusBadRequest)
			return
		}
		viewerID, _, _ := viewerIdentity(r)
		if !canViewerReadMapInContext(r, viewerID, mapID) {
			http.Error(w, "Map not found", http.StatusNotFound)
			return
		}
		list, err := db.GetMapEnvPlacements(mapID)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Vary", "Authorization")
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(list)

	case "POST":
		claims, ok := requireAuthClaims(w, r)
		if !ok {
			return
		}
		isAdmin := db.IsHouseAdminRole(claims.Role)
		var req models.SaveMapPlacementsRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		if req.MapID <= 0 {
			http.Error(w, "mapId is required", http.StatusBadRequest)
			return
		}
		ownerID, isUniversal, err := db.GetMapOwnership(req.MapID)
		if err == sql.ErrNoRows {
			http.Error(w, "Map not found", http.StatusNotFound)
			return
		}
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		if !canMutateOwned(claims.PlayerID, isAdmin, ownerID, isUniversal) {
			http.Error(w, "Forbidden: you can only edit your own private maps", http.StatusForbidden)
			return
		}
		bpIDs := make([]int, 0, len(req.Placements))
		for _, p := range req.Placements {
			bpIDs = append(bpIDs, p.BlueprintID)
		}
		if err := db.CanPlayerUseBlueprints(claims.PlayerID, isAdmin, bpIDs); err != nil {
			http.Error(w, err.Error(), http.StatusForbidden)
			return
		}
		saved, err := db.ReplaceMapEnvPlacements(req.MapID, req.Placements)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success":    true,
			"placements": saved,
		})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// UniversalMapsHandler serves GET / POST / DELETE /api/maps backed by maps + map_env_placements.
func UniversalMapsHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}

	switch r.Method {
	case "GET":
		mapType := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("mapType")))
		if mapType != "" && mapType != "arena" && mapType != "theatre" {
			http.Error(w, "Invalid mapType (must be 'arena' or 'theatre')", http.StatusBadRequest)
			return
		}
		includePreview := strings.EqualFold(strings.TrimSpace(r.URL.Query().Get("includePreview")), "true")
		viewerID, _, includeAllPrivate := viewerIdentity(r)
		list, err := db.ListUniversalMaps(mapType, includePreview, viewerID, includeAllPrivate)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Vary", "Authorization")
		writeETagJSON(w, r, list)

	case "POST":
		claims, ok := requireAuthClaims(w, r)
		if !ok {
			return
		}
		isAdmin := db.IsHouseAdminRole(claims.Role)
		var req models.SaveUniversalMapRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		if req.ID != nil && *req.ID > 0 {
			ownerID, isUniversal, err := db.GetMapOwnership(*req.ID)
			if err == sql.ErrNoRows {
				http.Error(w, "Map not found", http.StatusNotFound)
				return
			}
			if err != nil {
				http.Error(w, err.Error(), http.StatusInternalServerError)
				return
			}
			if !canMutateOwned(claims.PlayerID, isAdmin, ownerID, isUniversal) {
				http.Error(w, "Forbidden: you can only edit your own private maps (save as a copy instead)", http.StatusForbidden)
				return
			}
		} else if isAdmin {
			req.OwnerPlayerID = nil
			req.IsUniversal = true
		} else {
			pid := claims.PlayerID
			req.OwnerPlayerID = &pid
			req.IsUniversal = false
		}
		req.Name = strings.TrimSpace(req.Name)
		if req.Name == "" {
			http.Error(w, "Map name is required", http.StatusBadRequest)
			return
		}
		req.MapType = strings.ToLower(strings.TrimSpace(req.MapType))
		if req.MapType == "" {
			req.MapType = "arena"
		}
		if req.MapType != "arena" && req.MapType != "theatre" {
			http.Error(w, "Invalid mapType (must be 'arena' or 'theatre')", http.StatusBadRequest)
			return
		}
		bpIDs := make([]int, 0, len(req.Placements))
		for _, p := range req.Placements {
			bpIDs = append(bpIDs, p.BlueprintID)
		}
		if err := db.CanPlayerUseBlueprints(claims.PlayerID, isAdmin, bpIDs); err != nil {
			http.Error(w, err.Error(), http.StatusForbidden)
			return
		}
		saved, err := db.SaveUniversalMap(req)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success": true,
			"mapId":   saved.ID,
			"map":     saved,
		})

	case "DELETE":
		claims, ok := requireAuthClaims(w, r)
		if !ok {
			return
		}
		isAdmin := db.IsHouseAdminRole(claims.Role)
		mapID, err := strconv.Atoi(r.URL.Query().Get("id"))
		if err != nil || mapID <= 0 {
			http.Error(w, "Missing or invalid id", http.StatusBadRequest)
			return
		}
		ownerID, isUniversal, err := db.GetMapOwnership(mapID)
		if err == sql.ErrNoRows {
			http.Error(w, "Map not found", http.StatusNotFound)
			return
		}
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		if !canMutateOwned(claims.PlayerID, isAdmin, ownerID, isUniversal) {
			http.Error(w, "Forbidden: you can only delete your own private maps", http.StatusForbidden)
			return
		}
		if err := db.DeleteUniversalMap(mapID); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]bool{"success": true})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// UniversalMapDetailHandler serves GET /api/map-detail?id=<id> with hydrated blueprint placements.
func UniversalMapDetailHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}

	mapID, err := strconv.Atoi(r.URL.Query().Get("id"))
	if err != nil || mapID <= 0 {
		http.Error(w, "Missing or invalid map id parameter", http.StatusBadRequest)
		return
	}

	detail, err := db.GetUniversalMapDetail(mapID)
	if err == sql.ErrNoRows {
		http.Error(w, "Map not found", http.StatusNotFound)
		return
	}
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	viewerID, isAdmin, _ := viewerIdentity(r)
	if !detail.IsUniversal && !isAdmin && (viewerID <= 0 || detail.OwnerPlayerID == nil || *detail.OwnerPlayerID != viewerID) {
		roomID := strings.TrimSpace(r.URL.Query().Get("roomId"))
		if roomID == "" || !spacePiratesArena.IsPlayerInRoomWithMap(viewerID, roomID, mapID) {
			http.Error(w, "Map not found", http.StatusNotFound)
			return
		}
	}

	if !detail.IsUniversal {
		w.Header().Set("Cache-Control", "private, no-store")
	}
	w.Header().Set("Vary", "Authorization")
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(detail)
}

// PublishMapHandler serves POST /api/admin/maps/publish for house_admin/super_admin
// to promote a player map to (or remove it from) the main universal roster.
func PublishMapHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if _, ok := requireHouseAdmin(w, r); !ok {
		return
	}
	var req struct {
		MapID       int  `json:"mapId"`
		IsUniversal bool `json:"isUniversal"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
		return
	}
	if req.MapID <= 0 {
		http.Error(w, "mapId is required", http.StatusBadRequest)
		return
	}
	if err := db.SetMapUniversal(req.MapID, req.IsUniversal); err != nil {
		if err == sql.ErrNoRows {
			http.Error(w, "Map not found", http.StatusNotFound)
			return
		}
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"success":     true,
		"mapId":       req.MapID,
		"isUniversal": req.IsUniversal,
	})
}

// PublishEnvBlueprintHandler serves POST /api/admin/env/blueprints/publish for house_admin/super_admin
// to promote an object blueprint to (or remove it from) the main universal roster.
func PublishEnvBlueprintHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if _, ok := requireHouseAdmin(w, r); !ok {
		return
	}
	var req struct {
		BlueprintID int  `json:"blueprintId"`
		IsUniversal bool `json:"isUniversal"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
		return
	}
	if req.BlueprintID <= 0 {
		http.Error(w, "blueprintId is required", http.StatusBadRequest)
		return
	}
	if err := db.SetBlueprintUniversal(req.BlueprintID, req.IsUniversal); err != nil {
		if err == sql.ErrNoRows {
			http.Error(w, "Blueprint not found", http.StatusNotFound)
			return
		}
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"success":     true,
		"blueprintId": req.BlueprintID,
		"isUniversal": req.IsUniversal,
	})
}

// MapEnvSpawnPoolHandler serves GET / POST / DELETE /api/admin/arena/sp/map-pool
// for per-map floating environment spawn pools (map_env_spawn_pool).
func MapEnvSpawnPoolHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if _, ok := requireHouseAdmin(w, r); !ok {
		return
	}

	switch r.Method {
	case "GET":
		mapID, err := strconv.Atoi(r.URL.Query().Get("mapId"))
		if err != nil || mapID <= 0 {
			http.Error(w, "Missing or invalid mapId", http.StatusBadRequest)
			return
		}
		list, err := db.GetMapEnvSpawnPool(mapID)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(list)

	case "POST":
		var req models.MapEnvSpawnPoolEntry
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		if req.MapID <= 0 {
			http.Error(w, "mapId is required", http.StatusBadRequest)
			return
		}
		if req.BlueprintID <= 0 {
			http.Error(w, "blueprintId is required", http.StatusBadRequest)
			return
		}
		id, err := db.UpsertMapEnvSpawnPoolEntry(&req)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success": true,
			"poolId":  id,
		})

	case "DELETE":
		poolID, err := strconv.Atoi(r.URL.Query().Get("id"))
		if err != nil || poolID <= 0 {
			http.Error(w, "Missing or invalid id", http.StatusBadRequest)
			return
		}
		if err := db.DeleteMapEnvSpawnPoolEntry(poolID); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]bool{"success": true})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// UpdateMapFloatingSettingsHandler serves POST /api/admin/arena/sp/map-floating
// to configure per-map max_floating_objects and float_spawn_interval_sec.
func UpdateMapFloatingSettingsHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if _, ok := requireHouseAdmin(w, r); !ok {
		return
	}

	var req models.UpdateMapFloatingSettingsRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
		return
	}
	if req.MapID <= 0 {
		http.Error(w, "mapId is required", http.StatusBadRequest)
		return
	}

	if err := db.UpdateMapFloatingSettings(req.MapID, req.MaxFloatingObjects, req.FloatSpawnIntervalSec); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]bool{"success": true})
}
