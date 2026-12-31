package api

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"

	"space-pirates-arena-server/internal/auth"
	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/game/spacePiratesArena"
	"space-pirates-arena-server/internal/models"
)

func isAuthoringEnabled() bool {
	flag := strings.ToLower(strings.TrimSpace(os.Getenv("ENABLE_ADMIN_AUTHORING")))
	return flag != "false" && flag != "0" && flag != "no" && flag != "off"
}

// requireAdminAuthoring gates admin-only campaign actions behind house_admin/super_admin + ENABLE_ADMIN_AUTHORING.
func requireAdminAuthoring(w http.ResponseWriter, r *http.Request) bool {
	if !isAuthoringEnabled() {
		http.Error(w, "Forbidden: campaign authoring is disabled on this server", http.StatusForbidden)
		return false
	}
	if _, ok := requireAdmin(w, r); !ok {
		return false
	}
	return true
}

// requireContentAuthoring gates content-authoring operations for dev_tester and admins + ENABLE_ADMIN_AUTHORING.
func requireContentAuthoring(w http.ResponseWriter, r *http.Request) (*auth.Claims, bool) {
	if !isAuthoringEnabled() {
		http.Error(w, "Forbidden: campaign authoring is disabled on this server", http.StatusForbidden)
		return nil, false
	}
	return requireContentAuthor(w, r)
}

// requireDevTesterOrAdminAuthoring gates non-destructive asset pipeline operations (media library browse & upload)
// behind ENABLE_ADMIN_AUTHORING and a live PostgreSQL role of dev_tester, house_admin, or super_admin.
func requireDevTesterOrAdminAuthoring(w http.ResponseWriter, r *http.Request) bool {
	_, ok := requireContentAuthoring(w, r)
	return ok
}

// ============================================================================
// PLAYER CAMPAIGN RUNTIME ENDPOINTS
// ============================================================================

// GetCampaignRuntimeHandler serves GET /api/campaign/runtime.
// Returns campaigns/missions, cast characters, cutscenes, and the authenticated player's progress & unlocks.
func GetCampaignRuntimeHandler(w http.ResponseWriter, r *http.Request) {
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
	if !db.IsCampaignCacheLoaded() {
		if err := db.LoadCampaignCache(); err != nil {
			http.Error(w, "Campaign tables not initialized (run migration 003 & 004): "+err.Error(), http.StatusServiceUnavailable)
			return
		}
	}

	snap := db.SnapshotCampaignRuntimeForPlayer(claims.PlayerID, claims.Role)
	progress, unlocks, err := db.GetPlayerCampaignProgress(claims.PlayerID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	campLoadouts, err := db.GetPlayerCampaignLoadouts(claims.PlayerID)
	if err != nil {
		campLoadouts = make([]models.PlayerCampaignLoadout, 0)
	}

	resp := models.CampaignRuntimeSnapshot{
		Campaigns:        snap.Campaigns,
		Characters:       snap.Characters,
		Cutscenes:        snap.Cutscenes,
		Progress:         progress,
		UnlockedClasses:  unlocks,
		CampaignLoadouts: campLoadouts,
	}
	writeJSON(w, resp)
}

// SavePlayerCampaignLoadoutHandler serves POST /api/campaign/loadouts.
// Validates unit classes & slotted pilots and persists one per-campaign loadout slot (1..5).
func SavePlayerCampaignLoadoutHandler(w http.ResponseWriter, r *http.Request) {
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
		http.Error(w, "Space Pirate's Arena config not loaded", http.StatusServiceUnavailable)
		return
	}

	var req struct {
		CampaignID      int                   `json:"campaignId"`
		SlotIndex       int                   `json:"slotIndex"`
		Name            string                `json:"name"`
		FlagshipPilotID int                   `json:"flagshipPilotId,omitempty"`
		Squads          []models.SPASquadComp `json:"squads"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.CampaignID <= 0 {
		http.Error(w, "Valid campaignId and slotIndex (1..5) are required", http.StatusBadRequest)
		return
	}
	if req.SlotIndex < 1 || req.SlotIndex > 5 {
		http.Error(w, "slotIndex must be between 1 and 5", http.StatusBadRequest)
		return
	}
	if req.FlagshipPilotID < 0 {
		req.FlagshipPilotID = 0
	}

	cfgSnap := db.SnapshotSPAConfig()
	var pilotSlots []models.PlayerFleetPilotSlot
	var requiredPilotIDs []int
	if req.FlagshipPilotID > 0 {
		pilotSlots = append(pilotSlots, models.PlayerFleetPilotSlot{
			BattalionIndex: 0,
			SquadSlot:      0,
			ShipIndex:      0,
			UnitClass:      "flagship",
			PilotID:        req.FlagshipPilotID,
		})
		requiredPilotIDs = append(requiredPilotIDs, req.FlagshipPilotID)
	}
	for _, sq := range req.Squads {
		if sq.ID < 1 || sq.ID > 8 {
			http.Error(w, "Invalid squad id (must be 1..8)", http.StatusBadRequest)
			return
		}
		if len(sq.Units) > 5 {
			http.Error(w, "Squad cannot exceed 5 units", http.StatusBadRequest)
			return
		}
		for shipIdx, cls := range sq.Units {
			uCfg, exists := cfgSnap.Units[cls]
			if !exists || !uCfg.IsEnabled || uCfg.IsBase {
				http.Error(w, "Invalid or disabled unit class: "+cls, http.StatusBadRequest)
				return
			}
			if shipIdx < len(sq.PilotIDs) && sq.PilotIDs[shipIdx] > 0 {
				battIdx := int16(1)
				sqSlot := int16(sq.ID)
				if sq.ID > 4 {
					battIdx = 2
					sqSlot = int16(sq.ID - 4)
				}
				pid := sq.PilotIDs[shipIdx]
				pilotSlots = append(pilotSlots, models.PlayerFleetPilotSlot{
					BattalionIndex: battIdx,
					SquadSlot:      sqSlot,
					ShipIndex:      int16(shipIdx),
					UnitClass:      cls,
					PilotID:        pid,
				})
				requiredPilotIDs = append(requiredPilotIDs, pid)
			}
		}
	}
	if len(pilotSlots) > 0 {
		if err := db.ValidatePlayerFleetPilots(pilotSlots, cfgSnap.PilotCatalog, cfgSnap.Units); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := db.VerifyPlayerOwnsPilots(claims.PlayerID, requiredPilotIDs); err != nil {
			http.Error(w, err.Error(), http.StatusForbidden)
			return
		}
	}

	saved, err := db.UpsertPlayerCampaignLoadout(claims.PlayerID, req.CampaignID, req.SlotIndex, req.Name, req.FlagshipPilotID, req.Squads)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"success": true,
		"loadout": saved,
	})
}

// LaunchCampaignMissionHandler serves POST /api/campaign/missions/launch.
// Validates curated squad classes against allowed_unit_class_ids_json and spawns a live campaign ArenaRoom.
func LaunchCampaignMissionHandler(w http.ResponseWriter, r *http.Request) {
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
		http.Error(w, "Space Pirate's Arena config not loaded", http.StatusServiceUnavailable)
		return
	}
	if !db.IsCampaignCacheLoaded() {
		if err := db.LoadCampaignCache(); err != nil {
			http.Error(w, "Campaign config not loaded: "+err.Error(), http.StatusServiceUnavailable)
			return
		}
	}

	var req struct {
		MissionID int                      `json:"missionId"`
		Loadout   *models.SPAPlayerLoadout `json:"loadout,omitempty"`
		TestMode  bool                     `json:"testMode,omitempty"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.MissionID <= 0 {
		http.Error(w, "Valid missionId is required", http.StatusBadRequest)
		return
	}

	mission, found := db.GetCampaignMissionByID(req.MissionID)
	if !found {
		http.Error(w, "Campaign mission not found", http.StatusNotFound)
		return
	}

	// Enforce draft visibility on unpublished missions
	if !mission.IsPublished {
		isAdmin := db.IsHouseAdminRole(claims.Role)
		isOwnerDev := claims.Role == db.RoleDevTester && mission.AuthorID != nil && *mission.AuthorID == claims.PlayerID
		if !isAdmin && !isOwnerDev {
			http.Error(w, "Campaign mission not found", http.StatusNotFound)
			return
		}
	}

	// Enforce sequential mission progression unless author testMode is requested or mission is a draft preview
	if req.TestMode {
		if _, ok := requireContentAuthoring(w, r); !ok {
			return
		}
	} else if !mission.IsPublished {
		// Author/admin launching their own draft preview skips progression gate
	} else if mission.MissionOrder > 1 {
		progress, _, err := db.GetPlayerCampaignProgress(claims.PlayerID)
		if err == nil {
			completed := make(map[int]bool, len(progress))
			for _, p := range progress {
				completed[p.MissionID] = true
			}
			// Check whether the previous mission in the same campaign is completed
			snap := db.SnapshotCampaignRuntimeForPlayer(claims.PlayerID, claims.Role)
			for _, camp := range snap.Campaigns {
				if camp.ID != mission.CampaignID {
					continue
				}
				for _, prev := range camp.Missions {
					if prev.MissionOrder == mission.MissionOrder-1 && !completed[prev.ID] {
						// Allow house_admin to play any mission directly for QA
						if db.VerifyHouseAdmin(claims.PlayerID) != nil {
							http.Error(w, "Complete the previous campaign mission first", http.StatusForbidden)
							return
						}
					}
				}
			}
		}
	}

	// Strict squad validation against allowed_unit_class_ids_json
	if req.Loadout != nil && len(mission.AllowedUnitClassIDs) > 0 {
		allowed := make(map[string]bool, len(mission.AllowedUnitClassIDs))
		for _, cls := range mission.AllowedUnitClassIDs {
			allowed[cls] = true
		}
		for _, sq := range req.Loadout.Squads {
			for _, cls := range sq.Units {
				if !allowed[cls] {
					http.Error(w, "Loadout contains unit class not allowed in this mission: "+cls, http.StatusBadRequest)
					return
				}
			}
		}
		for _, cls := range req.Loadout.IndividualUnits {
			if !allowed[cls] {
				http.Error(w, "Individual roster contains unit class not allowed in this mission: "+cls, http.StatusBadRequest)
				return
			}
		}
	}

	// Validate any slotted pilots in the curated campaign loadout against DB rank caps & ownership
	if req.Loadout != nil {
		var pilotSlots []models.PlayerFleetPilotSlot
		var requiredPilotIDs []int
		if req.Loadout.FlagshipPilotID < 0 {
			req.Loadout.FlagshipPilotID = 0
		}
		if req.Loadout.FlagshipPilotID > 0 {
			pilotSlots = append(pilotSlots, models.PlayerFleetPilotSlot{
				BattalionIndex: 0,
				SquadSlot:      0,
				ShipIndex:      0,
				UnitClass:      "flagship",
				PilotID:        req.Loadout.FlagshipPilotID,
			})
			requiredPilotIDs = append(requiredPilotIDs, req.Loadout.FlagshipPilotID)
		}
		for _, sq := range req.Loadout.Squads {
			for shipIdx, pid := range sq.PilotIDs {
				if pid <= 0 {
					continue
				}
				if sq.ID < 1 || sq.ID > 8 || shipIdx < 0 || shipIdx >= len(sq.Units) {
					http.Error(w, "Invalid pilot slot position in campaign loadout", http.StatusBadRequest)
					return
				}
				battIdx := int16(1)
				sqSlot := int16(sq.ID)
				if sq.ID > 4 {
					battIdx = 2
					sqSlot = int16(sq.ID - 4)
				}
				pilotSlots = append(pilotSlots, models.PlayerFleetPilotSlot{
					BattalionIndex: battIdx,
					SquadSlot:      sqSlot,
					ShipIndex:      int16(shipIdx),
					UnitClass:      sq.Units[shipIdx],
					PilotID:        pid,
				})
				requiredPilotIDs = append(requiredPilotIDs, pid)
			}
		}
		if len(pilotSlots) > 0 {
			cfgSnap := db.SnapshotSPAConfig()
			if err := db.ValidatePlayerFleetPilots(pilotSlots, cfgSnap.PilotCatalog, cfgSnap.Units); err != nil {
				http.Error(w, err.Error(), http.StatusBadRequest)
				return
			}
			if err := db.VerifyPlayerOwnsPilots(claims.PlayerID, requiredPilotIDs); err != nil {
				http.Error(w, err.Error(), http.StatusForbidden)
				return
			}
		}
	}

	roomID := spacePiratesArena.NewRoomCode("cmp")
	spacePiratesArena.CreateCampaignRoom(roomID, claims.PlayerID, mission, req.Loadout)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"success":             true,
		"roomId":              roomID,
		"mode":                "pve",
		"missionId":           mission.ID,
		"allowedUnitClassIds": mission.AllowedUnitClassIDs,
	})
}

// GetCampaignRoomResultHandler serves GET /api/campaign/rooms/result?roomId=...
// Returns the authoritative mission completion & newly unlocked classes once recorded.
func GetCampaignRoomResultHandler(w http.ResponseWriter, r *http.Request) {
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
	roomID := strings.TrimSpace(r.URL.Query().Get("roomId"))
	if roomID == "" {
		http.Error(w, "roomId is required", http.StatusBadRequest)
		return
	}

	res, ready := spacePiratesArena.GetCampaignRoomResult(roomID, claims.PlayerID)
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"ready":  ready,
		"result": res,
	})
}

// ============================================================================
// ADMIN CAMPAIGN BUILDER ENDPOINTS (GATED BEHIND ADMIN AUTH + AUTHORING FLAG)
// ============================================================================

// AdminCampaignSnapshotHandler serves GET /api/admin/campaign/snapshot.
func AdminCampaignSnapshotHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "GET" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	claims, ok := requireContentAuthoring(w, r)
	if !ok {
		return
	}
	if !db.IsCampaignCacheLoaded() {
		if err := db.LoadCampaignCache(); err != nil {
			http.Error(w, "Campaign tables not initialized: "+err.Error(), http.StatusServiceUnavailable)
			return
		}
	}

	scope := ParseContentScope(r, claims)
	writeJSON(w, db.SnapshotCampaignScoped(scope.ToDBFilter()))
}

// AdminCampaignCharacterHandler serves POST / DELETE /api/admin/campaign/character.
func AdminCampaignCharacterHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if !requireAdminAuthoring(w, r) {
		return
	}
	switch r.Method {
	case "POST":
		var req models.NarrativeCharacter
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		id, err := db.UpsertNarrativeCharacter(&req)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success":  true,
			"id":       id,
			"snapshot": db.SnapshotCampaignAdmin(),
		})
	case "DELETE":
		id, err := strconv.Atoi(r.URL.Query().Get("id"))
		if err != nil || id <= 0 {
			http.Error(w, "Valid id required", http.StatusBadRequest)
			return
		}
		if err := db.DeleteNarrativeCharacter(id); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success":  true,
			"snapshot": db.SnapshotCampaignAdmin(),
		})
	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// AdminCampaignExpressionHandler serves POST / DELETE /api/admin/campaign/expression.
func AdminCampaignExpressionHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if !requireAdminAuthoring(w, r) {
		return
	}
	switch r.Method {
	case "POST":
		var req models.NarrativeExpression
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		id, err := db.UpsertNarrativeExpression(&req)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success":  true,
			"id":       id,
			"snapshot": db.SnapshotCampaignAdmin(),
		})
	case "DELETE":
		id, err := strconv.Atoi(r.URL.Query().Get("id"))
		if err != nil || id <= 0 {
			http.Error(w, "Valid id required", http.StatusBadRequest)
			return
		}
		if err := db.DeleteNarrativeExpression(id); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success":  true,
			"snapshot": db.SnapshotCampaignAdmin(),
		})
	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// AdminCampaignCutsceneHandler serves POST / DELETE /api/admin/campaign/cutscene.
func AdminCampaignCutsceneHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	claims, ok := requireContentAuthoring(w, r)
	if !ok {
		return
	}
	scope := ParseContentScope(r, claims)
	switch r.Method {
	case "POST":
		var req models.Cutscene
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		if err := RejectDevPublishAttempt(claims, req.IsPublished); err != nil {
			http.Error(w, err.Error(), http.StatusForbidden)
			return
		}
		if req.ID > 0 {
			existing, found := db.GetCutsceneByID(req.ID)
			if !found {
				http.Error(w, "Cutscene not found", http.StatusNotFound)
				return
			}
			if err := AssertCanMutateDraft(claims, existing.AuthorID, existing.IsPublished); err != nil {
				http.Error(w, err.Error(), http.StatusForbidden)
				return
			}
			req.AuthorID = existing.AuthorID
			req.IsPublished = existing.IsPublished
			req.BaseID = existing.BaseID
		} else {
			if !db.IsHouseAdminRole(claims.Role) {
				uid := claims.PlayerID
				req.AuthorID = &uid
				req.IsPublished = false
			} else if scope.Scope == "drafts" || !req.IsPublished {
				uid := claims.PlayerID
				req.AuthorID = &uid
				req.IsPublished = false
			} else {
				req.IsPublished = true
				req.IsSandboxActive = false
			}
		}
		id, err := db.UpsertCutsceneWithBeats(&req)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		writeJSON(w, map[string]interface{}{
			"success":  true,
			"id":       id,
			"snapshot": db.SnapshotCampaignScoped(scope.ToDBFilter()),
		})
	case "DELETE":
		id, err := strconv.Atoi(r.URL.Query().Get("id"))
		if err != nil || id <= 0 {
			http.Error(w, "Valid id required", http.StatusBadRequest)
			return
		}
		existing, found := db.GetCutsceneByID(id)
		if !found {
			http.Error(w, "Cutscene not found", http.StatusNotFound)
			return
		}
		if err := AssertCanMutateDraft(claims, existing.AuthorID, existing.IsPublished); err != nil {
			http.Error(w, err.Error(), http.StatusForbidden)
			return
		}
		if err := db.DeleteCutscene(id); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, map[string]interface{}{
			"success":  true,
			"snapshot": db.SnapshotCampaignScoped(scope.ToDBFilter()),
		})
	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// AdminCampaignCutsceneCloneDraftHandler serves POST /api/admin/campaign/cutscene/clone-draft.
func AdminCampaignCutsceneCloneDraftHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	claims, ok := requireContentAuthoring(w, r)
	if !ok {
		return
	}
	var req struct {
		ID int `json:"id"`
	}
	if !decodeJSONBody(w, r, &req) || req.ID <= 0 {
		http.Error(w, "Valid cutscene id required", http.StatusBadRequest)
		return
	}
	newID, err := db.CloneCutsceneToDraft(req.ID, claims.PlayerID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	scope := ParseContentScope(r, claims)
	writeJSON(w, map[string]any{"success": true, "id": newID, "snapshot": db.SnapshotCampaignScoped(scope.ToDBFilter())})
}

// AdminCampaignCutsceneSandboxHandler serves POST /api/admin/campaign/cutscene/sandbox.
func AdminCampaignCutsceneSandboxHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	claims, ok := requireContentAuthoring(w, r)
	if !ok {
		return
	}
	var req struct {
		ID              int  `json:"id"`
		IsSandboxActive bool `json:"isSandboxActive"`
	}
	if !decodeJSONBody(w, r, &req) || req.ID <= 0 {
		http.Error(w, "Valid cutscene id required", http.StatusBadRequest)
		return
	}
	existing, found := db.GetCutsceneByID(req.ID)
	if !found {
		http.Error(w, "Cutscene not found", http.StatusNotFound)
		return
	}
	if err := AssertCanMutateDraft(claims, existing.AuthorID, existing.IsPublished); err != nil {
		http.Error(w, err.Error(), http.StatusForbidden)
		return
	}
	if err := db.SetCutsceneSandboxActive(req.ID, req.IsSandboxActive); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	scope := ParseContentScope(r, claims)
	writeJSON(w, map[string]any{"success": true, "snapshot": db.SnapshotCampaignScoped(scope.ToDBFilter())})
}

// AdminCampaignCutscenePublishHandler serves POST /api/admin/campaign/cutscene/publish (admin only).
func AdminCampaignCutscenePublishHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !requireAdminAuthoring(w, r) {
		return
	}
	var req struct {
		ID int `json:"id"`
	}
	if !decodeJSONBody(w, r, &req) || req.ID <= 0 {
		http.Error(w, "Valid cutscene id required", http.StatusBadRequest)
		return
	}
	publishedID, err := db.PublishCutscene(req.ID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, map[string]any{"success": true, "id": publishedID})
}

// AdminCampaignCutsceneDeactivateHandler serves POST /api/admin/campaign/cutscene/deactivate (admin only).
func AdminCampaignCutsceneDeactivateHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !requireAdminAuthoring(w, r) {
		return
	}
	var req struct {
		ID int `json:"id"`
	}
	if !decodeJSONBody(w, r, &req) || req.ID <= 0 {
		http.Error(w, "Valid cutscene id required", http.StatusBadRequest)
		return
	}
	if err := db.DeactivateCutscene(req.ID); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, map[string]any{"success": true})
}

// AdminCampaignBarkHandler serves POST / DELETE /api/admin/campaign/bark.
func AdminCampaignBarkHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if !requireAdminAuthoring(w, r) {
		return
	}
	switch r.Method {
	case "POST":
		var req models.TelemetryBark
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		id, err := db.UpsertTelemetryBark(&req)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success":  true,
			"id":       id,
			"snapshot": db.SnapshotCampaignAdmin(),
		})
	case "DELETE":
		id, err := strconv.Atoi(r.URL.Query().Get("id"))
		if err != nil || id <= 0 {
			http.Error(w, "Valid id required", http.StatusBadRequest)
			return
		}
		if err := db.DeleteTelemetryBark(id); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success":  true,
			"snapshot": db.SnapshotCampaignAdmin(),
		})
	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// AdminCampaignHandler serves POST / DELETE /api/admin/campaign/campaign.
func AdminCampaignHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if !requireAdminAuthoring(w, r) {
		return
	}
	switch r.Method {
	case "POST":
		var req models.Campaign
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		id, err := db.UpsertCampaign(&req)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success":  true,
			"id":       id,
			"snapshot": db.SnapshotCampaignAdmin(),
		})
	case "DELETE":
		id, err := strconv.Atoi(r.URL.Query().Get("id"))
		if err != nil || id <= 0 {
			http.Error(w, "Valid id required", http.StatusBadRequest)
			return
		}
		if err := db.DeleteCampaign(id); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success":  true,
			"snapshot": db.SnapshotCampaignAdmin(),
		})
	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// AdminCampaignMissionHandler serves POST / DELETE /api/admin/campaign/mission.
func AdminCampaignMissionHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	claims, ok := requireContentAuthoring(w, r)
	if !ok {
		return
	}
	scope := ParseContentScope(r, claims)
	switch r.Method {
	case "POST":
		var req models.CampaignMission
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		if err := RejectDevPublishAttempt(claims, req.IsPublished); err != nil {
			http.Error(w, err.Error(), http.StatusForbidden)
			return
		}
		if req.ID > 0 {
			existing, found := db.GetCampaignMissionByID(req.ID)
			if !found {
				http.Error(w, "Campaign mission not found", http.StatusNotFound)
				return
			}
			if err := AssertCanMutateDraft(claims, existing.AuthorID, existing.IsPublished); err != nil {
				http.Error(w, err.Error(), http.StatusForbidden)
				return
			}
			req.AuthorID = existing.AuthorID
			req.IsPublished = existing.IsPublished
			req.BaseID = existing.BaseID
		} else {
			if !db.IsHouseAdminRole(claims.Role) {
				uid := claims.PlayerID
				req.AuthorID = &uid
				req.IsPublished = false
			} else if scope.Scope == "drafts" || !req.IsPublished {
				uid := claims.PlayerID
				req.AuthorID = &uid
				req.IsPublished = false
			} else {
				req.IsPublished = true
				req.IsSandboxActive = false
			}
		}
		id, err := db.UpsertCampaignMission(&req)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		writeJSON(w, map[string]interface{}{
			"success":  true,
			"id":       id,
			"snapshot": db.SnapshotCampaignScoped(scope.ToDBFilter()),
		})
	case "DELETE":
		id, err := strconv.Atoi(r.URL.Query().Get("id"))
		if err != nil || id <= 0 {
			http.Error(w, "Valid id required", http.StatusBadRequest)
			return
		}
		existing, found := db.GetCampaignMissionByID(id)
		if !found {
			http.Error(w, "Campaign mission not found", http.StatusNotFound)
			return
		}
		if err := AssertCanMutateDraft(claims, existing.AuthorID, existing.IsPublished); err != nil {
			http.Error(w, err.Error(), http.StatusForbidden)
			return
		}
		if err := db.DeleteCampaignMission(id); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, map[string]interface{}{
			"success":  true,
			"snapshot": db.SnapshotCampaignScoped(scope.ToDBFilter()),
		})
	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// AdminCampaignMissionCloneDraftHandler serves POST /api/admin/campaign/mission/clone-draft.
func AdminCampaignMissionCloneDraftHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	claims, ok := requireContentAuthoring(w, r)
	if !ok {
		return
	}
	var req struct {
		ID int `json:"id"`
	}
	if !decodeJSONBody(w, r, &req) || req.ID <= 0 {
		http.Error(w, "Valid mission id required", http.StatusBadRequest)
		return
	}
	newID, err := db.CloneCampaignMissionToDraft(req.ID, claims.PlayerID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	scope := ParseContentScope(r, claims)
	writeJSON(w, map[string]any{"success": true, "id": newID, "snapshot": db.SnapshotCampaignScoped(scope.ToDBFilter())})
}

// AdminCampaignMissionSandboxHandler serves POST /api/admin/campaign/mission/sandbox.
func AdminCampaignMissionSandboxHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	claims, ok := requireContentAuthoring(w, r)
	if !ok {
		return
	}
	var req struct {
		ID              int  `json:"id"`
		IsSandboxActive bool `json:"isSandboxActive"`
	}
	if !decodeJSONBody(w, r, &req) || req.ID <= 0 {
		http.Error(w, "Valid mission id required", http.StatusBadRequest)
		return
	}
	existing, found := db.GetCampaignMissionByID(req.ID)
	if !found {
		http.Error(w, "Campaign mission not found", http.StatusNotFound)
		return
	}
	if err := AssertCanMutateDraft(claims, existing.AuthorID, existing.IsPublished); err != nil {
		http.Error(w, err.Error(), http.StatusForbidden)
		return
	}
	if err := db.SetCampaignMissionSandboxActive(req.ID, req.IsSandboxActive); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	scope := ParseContentScope(r, claims)
	writeJSON(w, map[string]any{"success": true, "snapshot": db.SnapshotCampaignScoped(scope.ToDBFilter())})
}

// AdminCampaignMissionPublishHandler serves POST /api/admin/campaign/mission/publish (admin only, supports ?cascade=true).
func AdminCampaignMissionPublishHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !requireAdminAuthoring(w, r) {
		return
	}
	var req struct {
		ID      int  `json:"id"`
		Cascade bool `json:"cascade"`
	}
	if !decodeJSONBody(w, r, &req) || req.ID <= 0 {
		http.Error(w, "Valid mission id required", http.StatusBadRequest)
		return
	}
	cascade := req.Cascade || strings.EqualFold(r.URL.Query().Get("cascade"), "true") || r.URL.Query().Get("cascade") == "1"
	publishedID, unpublishedDeps, err := db.PublishCampaignMission(req.ID, cascade)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	if len(unpublishedDeps) > 0 && !cascade {
		writeJSONStatus(w, http.StatusConflict, map[string]any{
			"success":                 false,
			"requiresCascade":         true,
			"message":                 "Mission references unpublished draft dependencies. Confirm cascade publish to publish them together.",
			"unpublishedDependencies": unpublishedDeps,
		})
		return
	}
	writeJSON(w, map[string]any{"success": true, "id": publishedID})
}

// AdminCampaignMissionDeactivateHandler serves POST /api/admin/campaign/mission/deactivate (admin only).
func AdminCampaignMissionDeactivateHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !requireAdminAuthoring(w, r) {
		return
	}
	var req struct {
		ID int `json:"id"`
	}
	if !decodeJSONBody(w, r, &req) || req.ID <= 0 {
		http.Error(w, "Valid mission id required", http.StatusBadRequest)
		return
	}
	if err := db.DeactivateCampaignMission(req.ID); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, map[string]any{"success": true})
}

func resolvePublicDir() string {
	if custom := strings.TrimSpace(os.Getenv("STUDIO_PUBLIC_DIR")); custom != "" {
		return custom
	}
	// Works whether server is started from repo root or backend/
	for _, cand := range []string{"public", "../public"} {
		if st, err := os.Stat(cand); err == nil && st.IsDir() {
			return cand
		}
	}
	return "../public"
}

func sanitizeRelSegment(raw string) string {
	raw = strings.TrimSpace(strings.ToLower(raw))
	var sb strings.Builder
	for _, ch := range raw {
		if (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch == '-' || ch == '_' {
			sb.WriteRune(ch)
		}
	}
	return sb.String()
}

// AdminCampaignMediaHandler serves GET (list portraits & voice audio) and POST (upload studio asset).
func AdminCampaignMediaHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if !requireDevTesterOrAdminAuthoring(w, r) {
		return
	}

	pubDir := resolvePublicDir()

	switch r.Method {
	case "GET":
		portraits := make([]string, 0)
		audioFiles := make([]string, 0)

		walkMedia := func(subDir string, allowedExts map[string]bool, out *[]string) {
			root := filepath.Join(pubDir, subDir)
			_ = filepath.Walk(root, func(p string, info os.FileInfo, err error) error {
				if err != nil || info == nil || info.IsDir() {
					return nil
				}
				ext := strings.ToLower(filepath.Ext(info.Name()))
				if !allowedExts[ext] {
					return nil
				}
				rel, rErr := filepath.Rel(pubDir, p)
				if rErr == nil {
					*out = append(*out, "/"+filepath.ToSlash(rel))
				}
				return nil
			})
			sort.Strings(*out)
		}

		// Portraits are now 100% data-driven via narrative_assets (/api/admin/narrative/assets?category=portrait).
		walkMedia("audio", map[string]bool{".ogg": true, ".opus": true, ".mp3": true, ".wav": true}, &audioFiles)

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"portraits":  portraits,
			"audioFiles": audioFiles,
		})

	case "POST":
		var req struct {
			Kind     string `json:"kind"`     // "portrait" | "audio"
			Subdir   string `json:"subdir"`   // e.g. character slug
			Filename string `json:"filename"` // e.g. "alert.png" or "m1_beat1.opus"
			DataB64  string `json:"dataBase64"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		ext := strings.ToLower(filepath.Ext(strings.TrimSpace(req.Filename)))
		base := sanitizeRelSegment(strings.TrimSuffix(filepath.Base(req.Filename), filepath.Ext(req.Filename)))
		if base == "" {
			http.Error(w, "Invalid filename", http.StatusBadRequest)
			return
		}
		var relDir string
		switch req.Kind {
		case "portrait":
			if ext != ".png" && ext != ".webp" && ext != ".svg" && ext != ".jpg" && ext != ".jpeg" {
				http.Error(w, "Unsupported portrait format", http.StatusBadRequest)
				return
			}
			slug := sanitizeRelSegment(req.Subdir)
			if slug == "" {
				slug = "custom"
			}
			relDir = filepath.Join("portraits", slug)
		case "audio":
			if ext != ".ogg" && ext != ".opus" && ext != ".mp3" && ext != ".wav" {
				http.Error(w, "Unsupported audio format (.ogg, .opus, .mp3, .wav allowed)", http.StatusBadRequest)
				return
			}
			slug := sanitizeRelSegment(req.Subdir)
			if slug != "" {
				relDir = filepath.Join("audio", "voice", slug)
			} else {
				relDir = filepath.Join("audio", "voice")
			}
		default:
			http.Error(w, "kind must be portrait or audio", http.StatusBadRequest)
			return
		}

		// Strip optional data URL prefix
		rawB64 := req.DataB64
		if idx := strings.Index(rawB64, ","); idx >= 0 {
			rawB64 = rawB64[idx+1:]
		}
		decoded, err := base64.StdEncoding.DecodeString(rawB64)
		if err != nil || len(decoded) == 0 || len(decoded) > 8*1024*1024 {
			http.Error(w, "Invalid or oversized base64 payload (max 8MB)", http.StatusBadRequest)
			return
		}

		destDir := filepath.Join(pubDir, relDir)
		if err := os.MkdirAll(destDir, 0o755); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		destPath := filepath.Join(destDir, base+ext)
		if err := os.WriteFile(destPath, decoded, 0o644); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		webPath := "/" + filepath.ToSlash(filepath.Join(relDir, base+ext))
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success": true,
			"path":    webPath,
		})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}
