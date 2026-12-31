package api

import (
	"encoding/json"
	"errors"
	"net/http"
	"sort"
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
	if !db.IsSPACacheLoaded() {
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
	writeJSON(w, rooms)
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
	if !db.IsSPACacheLoaded() {
		http.Error(w, "Space Pirate's Arena config not loaded (run migration 014)", http.StatusServiceUnavailable)
		return
	}

	var req struct {
		Mode            string `json:"mode"`
		SandboxAuthorID *int   `json:"sandboxAuthorId"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)

	mode := strings.ToLower(strings.TrimSpace(req.Mode))
	switch mode {
	case "pvp", spacePiratesArena.ModePractice:
	default:
		mode = "pve"
	}

	sandboxAuthorID := 0
	if req.SandboxAuthorID != nil && *req.SandboxAuthorID > 0 {
		// Guard 1: Reject SandboxAuthorID on any non-Practice room
		if mode != spacePiratesArena.ModePractice {
			http.Error(w, "sandboxAuthorId is only allowed for Practice rooms", http.StatusBadRequest)
			return
		}
		// Guard 2: Role guard (dev_tester -> own ID only; admin -> any dev's ID; player -> forbidden)
		if !db.IsDevTesterOrAdminRole(claims.Role) {
			http.Error(w, "Forbidden: sandbox bundles require dev_tester or admin access", http.StatusForbidden)
			return
		}
		if !db.IsHouseAdminRole(claims.Role) && *req.SandboxAuthorID != claims.PlayerID {
			http.Error(w, "Forbidden: dev_tester may only launch their own sandbox bundle", http.StatusForbidden)
			return
		}
		sandboxAuthorID = *req.SandboxAuthorID
	}

	roomID := spacePiratesArena.NewRoomCode(mode)
	room := spacePiratesArena.CreateRoomForHostWithSandbox(roomID, mode, claims.PlayerID, claims.Username, sandboxAuthorID)
	sID, sUsername := room.SandboxAuthorInfo()

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"success":               true,
		"roomId":                roomID,
		"mode":                  mode,
		"sandboxAuthorId":       sID,
		"sandboxAuthorUsername": sUsername,
	})
}

// GetPracticeSandboxBundleHandler serves GET /api/arena/sp/practice/sandbox-bundle?author_id=<id>.
// Returns the room-overlaid units, ruleset, game modes, pilots, and arena maps for Practice UI libraries
// without mutating the global SPACache.
func GetPracticeSandboxBundleHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	claims, ok := requireContentAuthor(w, r)
	if !ok {
		return
	}
	if !db.IsSPACacheLoaded() {
		http.Error(w, "Space Pirate's Arena config not loaded", http.StatusServiceUnavailable)
		return
	}

	authorID := 0
	if raw := strings.TrimSpace(r.URL.Query().Get("author_id")); raw != "" {
		if parsed, err := strconv.Atoi(raw); err == nil && parsed > 0 {
			authorID = parsed
		}
	}
	if authorID > 0 && !db.IsHouseAdminRole(claims.Role) && authorID != claims.PlayerID {
		http.Error(w, "Forbidden: dev_tester may only inspect their own sandbox bundle", http.StatusForbidden)
		return
	}

	snap := db.SnapshotSPAConfig()
	authorUsername := ""
	activeCounts := map[string]int{
		"units":     0,
		"ruleset":   0,
		"gameModes": 0,
		"pilots":    0,
		"maps":      0,
	}

	var draftMaps []models.UniversalMapSummary
	if authorID > 0 {
		bundle, err := db.LoadPracticeSandboxBundle(authorID)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		authorUsername = bundle.AuthorUsername
		db.ApplyPracticeSandboxBundle(&snap, bundle)
		activeCounts["units"] = len(bundle.Units)
		if bundle.Ruleset != nil {
			activeCounts["ruleset"] = 1
		}
		activeCounts["gameModes"] = len(bundle.GameModes)
		activeCounts["pilots"] = len(bundle.Pilots)
		activeCounts["maps"] = len(bundle.Maps)
		draftMaps = bundle.Maps
	}

	// Build sorted overlaid pilot list
	pilots := make([]models.PilotProfile, 0, len(snap.PilotCatalog.PilotsByID))
	for _, p := range snap.PilotCatalog.PilotsByID {
		pilots = append(pilots, p)
	}
	sort.Slice(pilots, func(i, j int) bool {
		if pilots[i].IsPublished != pilots[j].IsPublished {
			return !pilots[i].IsPublished
		}
		return strings.ToLower(pilots[i].Name) < strings.ToLower(pilots[j].Name)
	})

	// Build overlaid arena maps list (live + author's active draft maps)
	liveMaps, _ := db.ListUniversalMapsScoped("arena", false, models.ContentScopeFilter{Scope: "live"})
	mapsOut := make([]models.UniversalMapSummary, 0, len(liveMaps)+len(draftMaps))
	mapsOut = append(mapsOut, draftMaps...)
	mapsOut = append(mapsOut, liveMaps...)

	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, map[string]any{
		"sandboxAuthorId":       authorID,
		"sandboxAuthorUsername": authorUsername,
		"ruleset":               snap.Ruleset,
		"units":                 snap.Units,
		"gameModes":             snap.GameModes,
		"pilots":                pilots,
		"maps":                  mapsOut,
		"activeDraftCounts":     activeCounts,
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
// GET allows dev_tester + admins (requireContentAuthor) and supports optional ?scope=live|drafts&author_id=...&sort=...
// PATCH (DevTuning) remains strictly requireAdmin.
func AdminGetSPAConfigHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if !db.IsSPACacheLoaded() {
		http.Error(w, "Space Pirate's Arena config not loaded (run migration 014)", http.StatusServiceUnavailable)
		return
	}

	switch r.Method {
	case "GET":
		claims, ok := requireContentAuthor(w, r)
		if !ok {
			return
		}
		snap := db.SnapshotSPAAdminConfig()
		hasScope := strings.TrimSpace(r.URL.Query().Get("scope")) != "" || strings.TrimSpace(r.URL.Query().Get("include_sandbox_author_id")) != ""
		var (
			allUnits  map[string]models.SPAUnitConfig
			rulesets  []models.SPARuleset
			gameModes []models.SPAGameMode
		)
		if hasScope {
			scope := ParseContentScope(r, claims)
			filter := scope.ToDBFilter()
			uMap, err := db.ListSPAUnitsScoped(filter)
			if err != nil {
				http.Error(w, err.Error(), http.StatusInternalServerError)
				return
			}
			rsList, err := db.ListSPARulesetsScoped(filter)
			if err != nil {
				http.Error(w, err.Error(), http.StatusInternalServerError)
				return
			}
			gmList, err := db.ListSPAGameModesScoped(filter)
			if err != nil {
				http.Error(w, err.Error(), http.StatusInternalServerError)
				return
			}
			allUnits = uMap
			rulesets = rsList
			gameModes = gmList
		} else {
			allUnits = make(map[string]models.SPAUnitConfig, len(snap.Units))
			for k, v := range snap.Units {
				allUnits[k] = db.NormalizeSPAUnitConfig(v)
			}
			rulesets = db.SnapshotAllSPARulesets()
			gameModes = snap.GameModes
		}

		writeJSON(w, map[string]interface{}{
			"ruleset":   snap.Ruleset,
			"rulesets":  rulesets,
			"units":     allUnits,
			"resources": snap.Resources,
			"aiPresets": snap.AIPresets,
			"gameModes": gameModes,
			"devTuning": snap.Ruleset.DevTuning,
		})

	case "PATCH":
		if _, ok := requireAdmin(w, r); !ok {
			return
		}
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

// AdminUpdateSPARulesetHandler serves GET (scoped list), POST (update or create), and DELETE /api/admin/arena/sp/ruleset.
func AdminUpdateSPARulesetHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	claims, ok := requireContentAuthor(w, r)
	if !ok {
		return
	}
	scope := ParseContentScope(r, claims)

	switch r.Method {
	case "GET":
		list, err := db.ListSPARulesetsScoped(scope.ToDBFilter())
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, map[string]any{"rulesets": list})

	case "POST":
		var req struct {
			Ruleset  models.SPARuleset `json:"ruleset"`
			Activate bool              `json:"activate"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		if req.Activate && !db.IsHouseAdminRole(claims.Role) {
			http.Error(w, ErrForbiddenDevPublish.Error(), http.StatusForbidden)
			return
		}
		if err := RejectDevPublishAttempt(claims, req.Ruleset.IsPublished); err != nil {
			http.Error(w, err.Error(), http.StatusForbidden)
			return
		}

		if req.Ruleset.RulesetID <= 0 {
			if !db.IsHouseAdminRole(claims.Role) {
				uid := claims.PlayerID
				req.Ruleset.AuthorID = &uid
				req.Ruleset.IsPublished = false
				req.Activate = false
			} else if scope.Scope == "drafts" || !req.Ruleset.IsPublished {
				uid := claims.PlayerID
				req.Ruleset.AuthorID = &uid
				req.Ruleset.IsPublished = false
				req.Activate = false
			} else {
				req.Ruleset.IsPublished = true
				req.Ruleset.IsSandboxActive = false
			}
			newID, err := db.CreateSPARuleset(&req.Ruleset, req.Activate)
			if err != nil {
				http.Error(w, err.Error(), http.StatusBadRequest)
				return
			}
			list, _ := db.ListSPARulesetsScoped(scope.ToDBFilter())
			writeJSON(w, map[string]interface{}{
				"success":   true,
				"rulesetId": newID,
				"ruleset":   req.Ruleset,
				"rulesets":  list,
			})
			return
		}

		existing, err := db.GetSPARulesetByIDFromDB(req.Ruleset.RulesetID)
		if err != nil {
			http.Error(w, "Ruleset not found", http.StatusNotFound)
			return
		}
		if err := AssertCanMutateDraft(claims, existing.AuthorID, existing.IsPublished); err != nil {
			http.Error(w, err.Error(), http.StatusForbidden)
			return
		}
		req.Ruleset.AuthorID = existing.AuthorID
		req.Ruleset.IsPublished = existing.IsPublished
		req.Ruleset.BaseID = existing.BaseID

		if err := db.UpdateSPARuleset(&req.Ruleset); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		updated, _ := db.GetSPARulesetByIDFromDB(req.Ruleset.RulesetID)
		list, _ := db.ListSPARulesetsScoped(scope.ToDBFilter())
		writeJSON(w, map[string]interface{}{
			"success":  true,
			"ruleset":  updated,
			"rulesets": list,
		})

	case "DELETE":
		id, err := strconv.Atoi(r.URL.Query().Get("id"))
		if err != nil || id <= 0 {
			http.Error(w, "Missing or invalid ruleset id", http.StatusBadRequest)
			return
		}
		existing, err := db.GetSPARulesetByIDFromDB(id)
		if err != nil {
			http.Error(w, "Ruleset not found", http.StatusNotFound)
			return
		}
		if err := AssertCanMutateDraft(claims, existing.AuthorID, existing.IsPublished); err != nil {
			http.Error(w, err.Error(), http.StatusForbidden)
			return
		}
		if err := db.DeleteSPARuleset(id); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		list, _ := db.ListSPARulesetsScoped(scope.ToDBFilter())
		writeJSON(w, map[string]interface{}{
			"success":  true,
			"rulesets": list,
		})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

func AdminSPARulesetCloneDraftHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	claims, ok := requireContentAuthor(w, r)
	if !ok {
		return
	}
	var req struct {
		RulesetID int `json:"rulesetId"`
		ID        int `json:"id"`
	}
	if !decodeJSONBody(w, r, &req) {
		return
	}
	srcID := req.RulesetID
	if srcID <= 0 {
		srcID = req.ID
	}
	if srcID <= 0 {
		http.Error(w, "Valid rulesetId required", http.StatusBadRequest)
		return
	}
	cloned, err := db.CloneSPARulesetToDraft(srcID, claims.PlayerID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	scope := ParseContentScope(r, claims)
	list, _ := db.ListSPARulesetsScoped(scope.ToDBFilter())
	writeJSON(w, map[string]any{"success": true, "rulesetId": cloned.RulesetID, "ruleset": cloned, "rulesets": list})
}

func AdminSPARulesetSandboxHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	claims, ok := requireContentAuthor(w, r)
	if !ok {
		return
	}
	var req struct {
		RulesetID       int  `json:"rulesetId"`
		IsSandboxActive bool `json:"isSandboxActive"`
	}
	if !decodeJSONBody(w, r, &req) || req.RulesetID <= 0 {
		http.Error(w, "Valid rulesetId required", http.StatusBadRequest)
		return
	}
	existing, err := db.GetSPARulesetByIDFromDB(req.RulesetID)
	if err != nil {
		http.Error(w, "Ruleset not found", http.StatusNotFound)
		return
	}
	if err := AssertCanMutateDraft(claims, existing.AuthorID, existing.IsPublished); err != nil {
		http.Error(w, err.Error(), http.StatusForbidden)
		return
	}
	if err := db.SetSPARulesetSandboxActive(req.RulesetID, req.IsSandboxActive); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, map[string]any{"success": true, "rulesetId": req.RulesetID, "isSandboxActive": req.IsSandboxActive})
}

func AdminSPARulesetPublishHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	var req struct {
		RulesetID int `json:"rulesetId"`
	}
	if !decodeJSONBody(w, r, &req) || req.RulesetID <= 0 {
		http.Error(w, "Valid rulesetId required", http.StatusBadRequest)
		return
	}
	pub, err := db.PublishSPARuleset(req.RulesetID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, map[string]any{"success": true, "ruleset": pub, "rulesets": db.SnapshotAllSPARulesets()})
}

func AdminSPARulesetDeactivateHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	var req struct {
		RulesetID int `json:"rulesetId"`
	}
	if !decodeJSONBody(w, r, &req) || req.RulesetID <= 0 {
		http.Error(w, "Valid rulesetId required", http.StatusBadRequest)
		return
	}
	if err := db.DeactivateSPARuleset(req.RulesetID); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, map[string]any{"success": true, "rulesets": db.SnapshotAllSPARulesets()})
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

// AdminSPAUnitHandler serves GET (scoped list), POST (upsert), and DELETE /api/admin/arena/sp/unit.
func AdminSPAUnitHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	claims, ok := requireContentAuthor(w, r)
	if !ok {
		return
	}
	scope := ParseContentScope(r, claims)

	switch r.Method {
	case "GET":
		units, err := db.ListSPAUnitsScoped(scope.ToDBFilter())
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, map[string]any{"units": units})

	case "POST":
		var req struct {
			Unit models.SPAUnitConfig `json:"unit"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		if err := RejectDevPublishAttempt(claims, req.Unit.IsPublished); err != nil {
			http.Error(w, err.Error(), http.StatusForbidden)
			return
		}
		existing, lookupErr := db.GetSPAUnitConfigByClass(req.Unit.UnitClass)
		if lookupErr == nil {
			if err := AssertCanMutateDraft(claims, existing.AuthorID, existing.IsPublished); err != nil {
				http.Error(w, err.Error(), http.StatusForbidden)
				return
			}
			req.Unit.AuthorID = existing.AuthorID
			req.Unit.IsPublished = existing.IsPublished
			req.Unit.BaseID = existing.BaseID
		} else {
			if !db.IsHouseAdminRole(claims.Role) {
				uid := claims.PlayerID
				req.Unit.AuthorID = &uid
				req.Unit.IsPublished = false
			} else if scope.Scope == "drafts" || !req.Unit.IsPublished {
				uid := claims.PlayerID
				req.Unit.AuthorID = &uid
				req.Unit.IsPublished = false
			} else {
				req.Unit.IsPublished = true
				req.Unit.IsSandboxActive = false
			}
		}
		if err := db.UpsertSPAUnitConfig(&req.Unit); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		saved, _ := db.GetSPAUnitConfigByClass(req.Unit.UnitClass)
		writeJSON(w, map[string]interface{}{
			"success": true,
			"unit":    saved,
		})

	case "DELETE":
		unitClass := strings.TrimSpace(r.URL.Query().Get("unitClass"))
		if unitClass == "" {
			http.Error(w, "unitClass is required", http.StatusBadRequest)
			return
		}
		existing, err := db.GetSPAUnitConfigByClass(unitClass)
		if err != nil {
			http.Error(w, "Unit not found", http.StatusNotFound)
			return
		}
		if err := AssertCanMutateDraft(claims, existing.AuthorID, existing.IsPublished); err != nil {
			http.Error(w, err.Error(), http.StatusForbidden)
			return
		}
		if err := db.DeleteSPAUnitConfig(unitClass); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		writeJSON(w, map[string]bool{"success": true})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

func AdminSPAUnitCloneDraftHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	claims, ok := requireContentAuthor(w, r)
	if !ok {
		return
	}
	var req struct {
		UnitClass string `json:"unitClass"`
	}
	if !decodeJSONBody(w, r, &req) || strings.TrimSpace(req.UnitClass) == "" {
		http.Error(w, "unitClass is required", http.StatusBadRequest)
		return
	}
	cloned, err := db.CloneSPAUnitToDraft(req.UnitClass, claims.PlayerID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, map[string]any{"success": true, "unit": cloned})
}

func AdminSPAUnitSandboxHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	claims, ok := requireContentAuthor(w, r)
	if !ok {
		return
	}
	var req struct {
		UnitClass       string `json:"unitClass"`
		IsSandboxActive bool   `json:"isSandboxActive"`
	}
	if !decodeJSONBody(w, r, &req) || strings.TrimSpace(req.UnitClass) == "" {
		http.Error(w, "unitClass is required", http.StatusBadRequest)
		return
	}
	existing, err := db.GetSPAUnitConfigByClass(req.UnitClass)
	if err != nil {
		http.Error(w, "Unit not found", http.StatusNotFound)
		return
	}
	if err := AssertCanMutateDraft(claims, existing.AuthorID, existing.IsPublished); err != nil {
		http.Error(w, err.Error(), http.StatusForbidden)
		return
	}
	if err := db.SetSPAUnitSandboxActive(req.UnitClass, req.IsSandboxActive); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, map[string]any{"success": true, "unitClass": req.UnitClass, "isSandboxActive": req.IsSandboxActive})
}

func AdminSPAUnitPublishHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	var req struct {
		UnitClass string `json:"unitClass"`
	}
	if !decodeJSONBody(w, r, &req) || strings.TrimSpace(req.UnitClass) == "" {
		http.Error(w, "unitClass is required", http.StatusBadRequest)
		return
	}
	pub, err := db.PublishSPAUnitConfig(req.UnitClass)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, map[string]any{"success": true, "unit": pub})
}

func AdminSPAUnitDeactivateHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	var req struct {
		UnitClass string `json:"unitClass"`
	}
	if !decodeJSONBody(w, r, &req) || strings.TrimSpace(req.UnitClass) == "" {
		http.Error(w, "unitClass is required", http.StatusBadRequest)
		return
	}
	if err := db.DeactivateSPAUnitConfig(req.UnitClass); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, map[string]any{"success": true, "unitClass": req.UnitClass})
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

// AdminSPAGameModeHandler serves GET (scoped list), POST (upsert), and DELETE /api/admin/arena/sp/mode.
func AdminSPAGameModeHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	claims, ok := requireContentAuthor(w, r)
	if !ok {
		return
	}
	scope := ParseContentScope(r, claims)

	switch r.Method {
	case "GET":
		list, err := db.ListSPAGameModesScoped(scope.ToDBFilter())
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, map[string]any{"gameModes": list})

	case "POST":
		var req struct {
			Mode models.SPAGameMode `json:"mode"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		if err := RejectDevPublishAttempt(claims, req.Mode.IsPublished); err != nil {
			http.Error(w, err.Error(), http.StatusForbidden)
			return
		}
		existing, lookupErr := db.GetSPAGameModeByKey(req.Mode.ModeKey)
		if lookupErr == nil {
			if err := AssertCanMutateDraft(claims, existing.AuthorID, existing.IsPublished); err != nil {
				http.Error(w, err.Error(), http.StatusForbidden)
				return
			}
			req.Mode.AuthorID = existing.AuthorID
			req.Mode.IsPublished = existing.IsPublished
			req.Mode.BaseID = existing.BaseID
		} else {
			if !db.IsHouseAdminRole(claims.Role) {
				uid := claims.PlayerID
				req.Mode.AuthorID = &uid
				req.Mode.IsPublished = false
			} else if scope.Scope == "drafts" || !req.Mode.IsPublished {
				uid := claims.PlayerID
				req.Mode.AuthorID = &uid
				req.Mode.IsPublished = false
			} else {
				req.Mode.IsPublished = true
				req.Mode.IsSandboxActive = false
			}
		}
		if err := db.UpsertSPAGameMode(&req.Mode); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		saved, _ := db.GetSPAGameModeByKey(req.Mode.ModeKey)
		writeJSON(w, map[string]interface{}{
			"success": true,
			"mode":    saved,
		})

	case "DELETE":
		modeKey := strings.TrimSpace(r.URL.Query().Get("modeKey"))
		if modeKey == "" {
			http.Error(w, "modeKey is required", http.StatusBadRequest)
			return
		}
		existing, err := db.GetSPAGameModeByKey(modeKey)
		if err != nil {
			http.Error(w, "Game mode not found", http.StatusNotFound)
			return
		}
		if err := AssertCanMutateDraft(claims, existing.AuthorID, existing.IsPublished); err != nil {
			http.Error(w, err.Error(), http.StatusForbidden)
			return
		}
		if err := db.DeleteSPAGameMode(modeKey); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		writeJSON(w, map[string]bool{"success": true})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

func AdminSPAGameModeCloneDraftHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	claims, ok := requireContentAuthor(w, r)
	if !ok {
		return
	}
	var req struct {
		ModeKey string `json:"modeKey"`
	}
	if !decodeJSONBody(w, r, &req) || strings.TrimSpace(req.ModeKey) == "" {
		http.Error(w, "modeKey is required", http.StatusBadRequest)
		return
	}
	cloned, err := db.CloneSPAGameModeToDraft(req.ModeKey, claims.PlayerID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, map[string]any{"success": true, "mode": cloned})
}

func AdminSPAGameModeSandboxHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	claims, ok := requireContentAuthor(w, r)
	if !ok {
		return
	}
	var req struct {
		ModeKey         string `json:"modeKey"`
		IsSandboxActive bool   `json:"isSandboxActive"`
	}
	if !decodeJSONBody(w, r, &req) || strings.TrimSpace(req.ModeKey) == "" {
		http.Error(w, "modeKey is required", http.StatusBadRequest)
		return
	}
	existing, err := db.GetSPAGameModeByKey(req.ModeKey)
	if err != nil {
		http.Error(w, "Game mode not found", http.StatusNotFound)
		return
	}
	if err := AssertCanMutateDraft(claims, existing.AuthorID, existing.IsPublished); err != nil {
		http.Error(w, err.Error(), http.StatusForbidden)
		return
	}
	if err := db.SetSPAGameModeSandboxActive(req.ModeKey, req.IsSandboxActive); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, map[string]any{"success": true, "modeKey": req.ModeKey, "isSandboxActive": req.IsSandboxActive})
}

func AdminSPAGameModePublishHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	var req struct {
		ModeKey string `json:"modeKey"`
	}
	if !decodeJSONBody(w, r, &req) || strings.TrimSpace(req.ModeKey) == "" {
		http.Error(w, "modeKey is required", http.StatusBadRequest)
		return
	}
	pub, err := db.PublishSPAGameMode(req.ModeKey)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, map[string]any{"success": true, "mode": pub})
}

func AdminSPAGameModeDeactivateHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	var req struct {
		ModeKey string `json:"modeKey"`
	}
	if !decodeJSONBody(w, r, &req) || strings.TrimSpace(req.ModeKey) == "" {
		http.Error(w, "modeKey is required", http.StatusBadRequest)
		return
	}
	if err := db.DeactivateSPAGameMode(req.ModeKey); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, map[string]any{"success": true, "modeKey": req.ModeKey})
}

