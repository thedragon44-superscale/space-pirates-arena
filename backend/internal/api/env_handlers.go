package api

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"

	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/models"
)

// EnvBlueprintsHandler serves GET / POST / DELETE /api/env/blueprints.
func EnvBlueprintsHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}

	switch r.Method {
	case "GET":
		list, err := db.GetAllEnvBlueprints(true)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(list)

	case "POST":
		if _, ok := requireHouseAdmin(w, r); !ok {
			return
		}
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
		})

	case "DELETE":
		if _, ok := requireHouseAdmin(w, r); !ok {
			return
		}
		id, err := strconv.Atoi(r.URL.Query().Get("id"))
		if err != nil || id <= 0 {
			http.Error(w, "Missing or invalid id", http.StatusBadRequest)
			return
		}
		if err := db.DeleteEnvBlueprint(id); err != nil {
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
		list, err := db.GetMapEnvPlacements(mapID)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(list)

	case "POST":
		if _, ok := requireHouseAdmin(w, r); !ok {
			return
		}
		var req models.SaveMapPlacementsRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		if req.MapID <= 0 {
			http.Error(w, "mapId is required", http.StatusBadRequest)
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
		list, err := db.ListUniversalMaps(mapType, includePreview)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(list)

	case "POST":
		var req models.SaveUniversalMapRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		// Editing an existing map requires house_admin/super_admin; creating a brand-new map is allowed for dev_tester+
		if req.ID != nil && *req.ID > 0 {
			if _, ok := requireHouseAdmin(w, r); !ok {
				return
			}
		} else {
			if _, ok := requireDevTesterOrAdmin(w, r); !ok {
				return
			}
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
		if _, ok := requireHouseAdmin(w, r); !ok {
			return
		}
		mapID, err := strconv.Atoi(r.URL.Query().Get("id"))
		if err != nil || mapID <= 0 {
			http.Error(w, "Missing or invalid id", http.StatusBadRequest)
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

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(detail)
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
