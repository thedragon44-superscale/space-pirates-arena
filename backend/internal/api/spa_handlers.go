package api

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/game/spacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

// GetSPAConfigHandler serves GET /api/arena/sp/config.
// Returns the active Space Pirate's Arena ruleset, enabled units, resources, and AI/starter presets.
func GetSPAConfigHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "GET" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !db.SPACache.Loaded {
		http.Error(w, "Space Pirate's Arena config not loaded (run migration 014)", http.StatusServiceUnavailable)
		return
	}

	snap := db.SnapshotSPAConfig()
	writeETagJSON(w, r, snap)
}

// GetSPALoadoutsHandler serves GET /api/arena/sp/loadouts.
// Returns the authenticated player's saved Arena Garage slots (1..5).
func GetSPALoadoutsHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "GET" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return
	}

	loadouts, err := db.GetPlayerSPALoadouts(claims.PlayerID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"loadouts": loadouts,
	})
}

// SaveSPALoadoutHandler serves POST /api/arena/sp/loadouts/save.
// Validates and persists one Arena Garage slot (1..5) for the authenticated player.
func SaveSPALoadoutHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return
	}

	var req models.SaveSPALoadoutRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
		return
	}
	// Always bind to the authenticated player from the session token
	req.PlayerID = claims.PlayerID

	saved, err := db.SavePlayerSPALoadout(req)
	if errors.Is(err, db.ErrInvalidSPALoadout) {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"success": true,
		"loadout": saved,
	})
}

// ListSPARoomsHandler serves GET /api/arena/sp/rooms with all open PvP lobby rooms.
func ListSPARoomsHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "GET" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	rooms := spacePiratesArena.ListOpenPvPRooms()
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(rooms)
}

// CreateSPARoomHandler serves POST /api/arena/sp/rooms/create and spawns a fresh PvE/PvP room.
func CreateSPARoomHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return
	}
	if !db.SPACache.Loaded {
		http.Error(w, "Space Pirate's Arena config not loaded (run migration 014)", http.StatusServiceUnavailable)
		return
	}

	var req struct {
		Mode string `json:"mode"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)

	mode := strings.ToLower(strings.TrimSpace(req.Mode))
	switch mode {
	case "pvp", spacePiratesArena.ModePractice:
	default:
		mode = "pve"
	}

	roomID := spacePiratesArena.NewRoomCode(mode)
	spacePiratesArena.CreateRoomForHost(roomID, mode, claims.PlayerID, claims.Username)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"success": true,
		"roomId":  roomID,
		"mode":    mode,
	})
}

// CloseSPARoomHandler serves POST /api/arena/sp/rooms/close so a room's host can immediately close it.
func CloseSPARoomHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return
	}

	var req struct {
		RoomID string `json:"roomId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || strings.TrimSpace(req.RoomID) == "" {
		http.Error(w, "roomId is required", http.StatusBadRequest)
		return
	}

	closed := spacePiratesArena.CloseRoomByHost(req.RoomID, claims.PlayerID)
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"success": true,
		"closed":  closed,
	})
}

// --- SPACE PIRATE'S ARENA ADMIN HANDLERS (HOUSE_ADMIN ONLY) ---

// AdminGetSPAConfigHandler serves GET and PATCH /api/admin/arena/sp/config.
// GET returns active ruleset, all spa_unit_configs (including disabled), spa_resources, master unit_templates, and devTuning.
// PATCH validates and persists partial Admin Dev Tuning updates to PostgreSQL and refreshes SPACache.
func AdminGetSPAConfigHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if _, ok := requireHouseAdmin(w, r); !ok {
		return
	}
	if !db.SPACache.Loaded {
		http.Error(w, "Space Pirate's Arena config not loaded (run migration 014)", http.StatusServiceUnavailable)
		return
	}

	switch r.Method {
	case "GET":
		snap := db.SnapshotSPAAdminConfig()
		allUnits := make(map[string]models.SPAUnitConfig, len(snap.Units))
		for k, v := range snap.Units {
			allUnits[k] = db.NormalizeSPAUnitConfig(v)
		}

		db.TemplatesMu.RLock()
		templates := make(map[string]models.FleetUnit, len(db.Templates))
		for k, v := range db.Templates {
			templates[k] = v
		}
		db.TemplatesMu.RUnlock()

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"ruleset":       snap.Ruleset,
			"rulesets":      db.SnapshotAllSPARulesets(),
			"units":         allUnits,
			"resources":     snap.Resources,
			"aiPresets":     snap.AIPresets,
			"gameModes":     snap.GameModes,
			"unitTemplates": templates,
			"devTuning":     snap.Ruleset.DevTuning,
		})

	case "PATCH":
		var raw map[string]json.RawMessage
		if err := json.NewDecoder(r.Body).Decode(&raw); err != nil {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusBadRequest)
			json.NewEncoder(w).Encode(map[string]interface{}{
				"error":   "invalid_field",
				"field":   "body",
				"message": "Invalid JSON payload",
			})
			return
		}

		// Accept either a direct partial devTuning object or { "devTuning": { ... } }
		patchBytes, err := json.Marshal(raw)
		if inner, ok := raw["devTuning"]; ok && len(inner) > 0 {
			patchBytes = inner
			err = nil
		}
		if err != nil {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusBadRequest)
			json.NewEncoder(w).Encode(map[string]interface{}{
				"error":   "invalid_field",
				"field":   "body",
				"message": "Failed to parse patch payload",
			})
			return
		}

		var patch models.SPADevTuningPatch
		if err := json.Unmarshal(patchBytes, &patch); err != nil {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusBadRequest)
			json.NewEncoder(w).Encode(map[string]interface{}{
				"error":   "invalid_field",
				"field":   "body",
				"message": err.Error(),
			})
			return
		}

		updated, vErr, err := db.PatchActiveSPADevTuning(patch)
		if vErr != nil {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusBadRequest)
			json.NewEncoder(w).Encode(map[string]interface{}{
				"error":   "invalid_field",
				"field":   vErr.Field,
				"message": vErr.Message,
			})
			return
		}
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success":   true,
			"devTuning": updated,
		})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// AdminUpdateSPARulesetHandler serves POST (update or create) and DELETE /api/admin/arena/sp/ruleset.
func AdminUpdateSPARulesetHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if _, ok := requireHouseAdmin(w, r); !ok {
		return
	}

	switch r.Method {
	case "POST":
		var req struct {
			Ruleset  models.SPARuleset `json:"ruleset"`
			Activate bool              `json:"activate"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}

		if req.Ruleset.RulesetID <= 0 {
			newID, err := db.CreateSPARuleset(&req.Ruleset, req.Activate)
			if err != nil {
				http.Error(w, err.Error(), http.StatusBadRequest)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]interface{}{
				"success":   true,
				"rulesetId": newID,
				"ruleset":   req.Ruleset,
				"rulesets":  db.SnapshotAllSPARulesets(),
			})
			return
		}

		if err := db.UpdateSPARuleset(&req.Ruleset); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}

		updated := db.SnapshotSPAAdminConfig().Ruleset
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success":  true,
			"ruleset":  updated,
			"rulesets": db.SnapshotAllSPARulesets(),
		})

	case "DELETE":
		id, err := strconv.Atoi(r.URL.Query().Get("id"))
		if err != nil || id <= 0 {
			http.Error(w, "Missing or invalid ruleset id", http.StatusBadRequest)
			return
		}
		if err := db.DeleteSPARuleset(id); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success":  true,
			"rulesets": db.SnapshotAllSPARulesets(),
		})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// AdminActivateSPARulesetHandler serves POST /api/admin/arena/sp/ruleset/activate.
func AdminActivateSPARulesetHandler(w http.ResponseWriter, r *http.Request) {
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
		RulesetID int `json:"rulesetId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.RulesetID <= 0 {
		http.Error(w, "Valid rulesetId is required", http.StatusBadRequest)
		return
	}
	if err := db.ActivateSPARuleset(req.RulesetID); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"success":  true,
		"ruleset":  db.SnapshotSPAAdminConfig().Ruleset,
		"rulesets": db.SnapshotAllSPARulesets(),
	})
}

// AdminSPAAIPresetHandler serves POST (upsert) and DELETE /api/admin/arena/sp/preset.
func AdminSPAAIPresetHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if _, ok := requireHouseAdmin(w, r); !ok {
		return
	}

	switch r.Method {
	case "POST":
		var req struct {
			Preset models.SPAAIPreset `json:"preset"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		if err := db.UpsertSPAAIPreset(&req.Preset); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success":   true,
			"preset":    req.Preset,
			"aiPresets": db.SnapshotSPAAdminConfig().AIPresets,
		})

	case "DELETE":
		key := strings.TrimSpace(r.URL.Query().Get("presetKey"))
		if key == "" {
			http.Error(w, "presetKey is required", http.StatusBadRequest)
			return
		}
		if err := db.DeleteSPAAIPreset(key); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success":   true,
			"aiPresets": db.SnapshotSPAAdminConfig().AIPresets,
		})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// AdminUpdateSPAResourceHandler serves POST (create/update upsert) and DELETE /api/admin/arena/sp/resource.
func AdminUpdateSPAResourceHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if _, ok := requireHouseAdmin(w, r); !ok {
		return
	}

	switch r.Method {
	case "POST":
		var req struct {
			Resource models.SPAResource `json:"resource"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}

		if err := db.UpsertSPAResource(&req.Resource); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success":   true,
			"resource":  req.Resource,
			"resources": db.SnapshotSPAAdminConfig().Resources,
		})

	case "DELETE":
		key := strings.TrimSpace(r.URL.Query().Get("resourceKey"))
		if key == "" {
			http.Error(w, "resourceKey is required", http.StatusBadRequest)
			return
		}
		if err := db.DeleteSPAResource(key); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success":   true,
			"resources": db.SnapshotSPAAdminConfig().Resources,
		})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// AdminSPAUnitHandler serves POST (upsert) and DELETE /api/admin/arena/sp/unit.
func AdminSPAUnitHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}

	switch r.Method {
	case "POST":
		if _, ok := requireHouseAdmin(w, r); !ok {
			return
		}
		var req struct {
			Unit models.SPAUnitConfig `json:"unit"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		if err := db.UpsertSPAUnitConfig(&req.Unit); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success": true,
			"unit":    db.NormalizeSPAUnitConfig(req.Unit),
		})

	case "DELETE":
		if _, ok := requireHouseAdmin(w, r); !ok {
			return
		}
		unitClass := strings.TrimSpace(r.URL.Query().Get("unitClass"))
		if unitClass == "" {
			http.Error(w, "unitClass is required", http.StatusBadRequest)
			return
		}
		if err := db.DeleteSPAUnitConfig(unitClass); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]bool{"success": true})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// GetSPAGameModesHandler serves GET /api/arena/sp/modes with enabled Arena game modes.
func GetSPAGameModesHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "GET" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	snap := db.SnapshotSPAConfig()
	modes := snap.GameModes
	if modes == nil {
		modes = models.DefaultSPAGameModes()
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"gameModes": modes,
	})
}

// AdminSPAGameModeHandler serves POST (upsert) and DELETE /api/admin/arena/sp/mode.
func AdminSPAGameModeHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	switch r.Method {
	case "POST":
		if _, ok := requireHouseAdmin(w, r); !ok {
			return
		}
		var req struct {
			Mode models.SPAGameMode `json:"mode"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		if err := db.UpsertSPAGameMode(&req.Mode); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success": true,
			"mode":    req.Mode,
		})

	case "DELETE":
		if _, ok := requireHouseAdmin(w, r); !ok {
			return
		}
		modeKey := strings.TrimSpace(r.URL.Query().Get("modeKey"))
		if modeKey == "" {
			http.Error(w, "modeKey is required", http.StatusBadRequest)
			return
		}
		if err := db.DeleteSPAGameMode(modeKey); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]bool{"success": true})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// ============================================================================
// Cosmetics Catalog, Entitlements & Loadout Endpoints (Migration 027)
// ============================================================================

// GetSPACosmeticsCatalogHandler serves GET /api/arena/sp/cosmetics/catalog from SPACache.
func GetSPACosmeticsCatalogHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "GET" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	items := db.GetSPACosmeticsCatalog()
	writeETagJSON(w, r, map[string]interface{}{
		"items": items,
	})
}

// GetMySPACosmeticsHandler serves GET /api/arena/sp/cosmetics/me.
// Returns the active catalog plus the authenticated player's owned wire IDs and equipped loadouts.
func GetMySPACosmeticsHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "GET" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return
	}

	items := db.GetSPACosmeticsCatalog()
	ownedList := make([]uint16, 0)
	loadouts := make(map[string]models.SPACosmeticLoadout)

	snap, err := db.WarmPlayerCosmeticsCache(claims.PlayerID)
	if err == nil && snap != nil {
		for wireID := range snap.OwnedWireIDs {
			ownedList = append(ownedList, wireID)
		}
		for unitKey, lo := range snap.LoadoutsByUnit {
			loadouts[unitKey] = lo
		}
	}

	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"items":          items,
		"ownedWireIds":   ownedList,
		"loadoutsByUnit": loadouts,
	})
}

// EquipSPACosmeticLoadoutHandler serves POST /api/arena/sp/cosmetics/equip.
// Validates entitlement ownership and persists compact uint16 wire IDs for a unit or '__global__'.
func EquipSPACosmeticLoadoutHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return
	}

	var req struct {
		UnitType     string `json:"unitType"`
		SkinWireID   uint16 `json:"skinWireId"`
		LiveryWireID uint16 `json:"liveryWireId"`
		TrailWireID  uint16 `json:"trailWireId"`
		ShieldWireID uint16 `json:"shieldWireId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
		return
	}

	loadout := models.SPACosmeticLoadout{
		SkinWireID:   req.SkinWireID,
		LiveryWireID: req.LiveryWireID,
		TrailWireID:  req.TrailWireID,
		ShieldWireID: req.ShieldWireID,
	}
	if err := db.UpsertPlayerCosmeticLoadout(claims.PlayerID, req.UnitType, loadout); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	// Re-warm cache immediately so live/next match picks up the equipped wire IDs with zero SQL in tick
	_, _ = db.WarmPlayerCosmeticsCache(claims.PlayerID)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"success": true,
		"loadout": loadout,
	})
}

// GrantSPACosmeticHandler serves POST /api/arena/sp/cosmetics/grant.
// Players may claim free (priceCents == 0) items; dev_tester/house_admin/super_admin may unlock any item for testing/provisioning.
func GrantSPACosmeticHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	claims, ok := requireAuthClaims(w, r)
	if !ok {
		return
	}

	var req struct {
		WireID uint16 `json:"wireId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.WireID == 0 {
		http.Error(w, "Valid wireId is required", http.StatusBadRequest)
		return
	}

	item, found := db.GetSPACosmeticByWireID(req.WireID)
	if !found {
		http.Error(w, "Cosmetic item not found", http.StatusNotFound)
		return
	}

	source := "free_claim"
	if item.PriceCents > 0 {
		if err := db.VerifyDevTesterOrAdmin(claims.PlayerID); err != nil {
			http.Error(w, "Paid cosmetic checkout requires store billing or dev_tester/admin role", http.StatusForbidden)
			return
		}
		source = "admin_grant"
	}

	if err := db.GrantPlayerCosmeticEntitlement(claims.PlayerID, item.ID, item.PriceCents, source); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	_, _ = db.WarmPlayerCosmeticsCache(claims.PlayerID)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"success": true,
		"wireId":  item.WireID,
	})
}

// ============================================================================
// Pilot-Bound Signature Cosmetic Kits REST API (Migration 044)
// ============================================================================

// GetSPACosmeticKitsHandler serves GET /api/arena/sp/cosmetics/kits (public, ETag cached).
// Returns the monotonic catalog version and all active pilot/commander signature cosmetic kits.
func GetSPACosmeticKitsHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	kits, version := db.GetSPACosmeticKitsCatalog()
	writeETagJSON(w, r, map[string]interface{}{
		"version": version,
		"kits":    kits,
	})
}

func cosmeticKitHTTPStatus(err error) int {
	if errors.Is(err, sql.ErrNoRows) {
		return http.StatusNotFound
	}
	msg := strings.ToLower(err.Error())
	if strings.Contains(msg, "duplicate key") || strings.Contains(msg, "unique constraint") {
		return http.StatusConflict
	}
	return http.StatusBadRequest
}

// AdminSPACosmeticKitsHandler serves GET / POST /api/admin/arena/sp/cosmetics/kits (Admin/DevTester JWT).
func AdminSPACosmeticKitsHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if _, ok := requireDevTesterOrAdmin(w, r); !ok {
		return
	}

	switch r.Method {
	case http.MethodGet:
		kits, version := db.GetSPACosmeticKitsCatalog()
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"version": version,
			"kits":    kits,
		})

	case http.MethodPost:
		req := models.SPACosmeticKit{
			EmissiveGain:       1.0,
			PatternScale:       1.0,
			ShieldHexScale:     1.0,
			ShieldPulseSpeed:   1.0,
			ShieldFresnelPower: 2.4,
			TrailWidthScale:    1.0,
			TrailLengthScale:   1.0,
			CardBgPreset:       "nebula",
			CardOverlayPreset:  "none",
			CardFramePreset:    "standard",
			CardFoilIntensity:  0.35,
			ExtendedFX:         models.DefaultSPACosmeticKitExtendedFX(),
			IsActive:           true,
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		created, err := db.CreateSPACosmeticKit(req)
		if err != nil {
			http.Error(w, err.Error(), cosmeticKitHTTPStatus(err))
			return
		}
		kits, version := db.GetSPACosmeticKitsCatalog()
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusCreated)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"kit":     created,
			"version": version,
			"kits":    kits,
		})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// AdminSPACosmeticKitByIDHandler serves PATCH / PUT / DELETE /api/admin/arena/sp/cosmetics/kits/:id (Admin/DevTester JWT).
func AdminSPACosmeticKitByIDHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if _, ok := requireDevTesterOrAdmin(w, r); !ok {
		return
	}

	rawID := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/admin/arena/sp/cosmetics/kits/"), "/")
	id, err := strconv.Atoi(rawID)
	if err != nil || id <= 0 {
		http.Error(w, "Valid cosmetic kit id path segment is required", http.StatusBadRequest)
		return
	}

	switch r.Method {
	case http.MethodPatch, http.MethodPut:
		// Seed defaults so omitted boolean/scale fields do not accidentally zero/deactivate the kit.
		req := models.SPACosmeticKit{
			EmissiveGain:       1.0,
			PatternScale:       1.0,
			ShieldHexScale:     1.0,
			ShieldPulseSpeed:   1.0,
			ShieldFresnelPower: 2.4,
			TrailWidthScale:    1.0,
			TrailLengthScale:   1.0,
			CardBgPreset:       "nebula",
			CardOverlayPreset:  "none",
			CardFramePreset:    "standard",
			CardFoilIntensity:  0.35,
			ExtendedFX:         models.DefaultSPACosmeticKitExtendedFX(),
			IsActive:           true,
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		updated, err := db.UpdateSPACosmeticKit(id, req)
		if err != nil {
			http.Error(w, err.Error(), cosmeticKitHTTPStatus(err))
			return
		}
		kits, version := db.GetSPACosmeticKitsCatalog()
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"kit":     updated,
			"version": version,
			"kits":    kits,
		})

	case http.MethodDelete:
		hardDelete := strings.EqualFold(strings.TrimSpace(r.URL.Query().Get("hard")), "true")
		if err := db.DeleteSPACosmeticKit(id, hardDelete); err != nil {
			http.Error(w, err.Error(), cosmeticKitHTTPStatus(err))
			return
		}
		kits, version := db.GetSPACosmeticKitsCatalog()
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": true,
			"id":      id,
			"version": version,
			"kits":    kits,
		})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}
