package api

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/models"
)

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
	claims, ok := requireContentAuthor(w, r)
	if !ok {
		return
	}
	scope := ParseContentScope(r, claims)

	switch r.Method {
	case http.MethodGet:
		kits, err := db.ListSPACosmeticKitsScoped(scope.ToDBFilter())
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		_, version := db.GetSPACosmeticKitsCatalog()
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, map[string]interface{}{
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
		if err := RejectDevPublishAttempt(claims, req.IsPublished); err != nil {
			http.Error(w, err.Error(), http.StatusForbidden)
			return
		}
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
		created, err := db.CreateSPACosmeticKit(req)
		if err != nil {
			http.Error(w, err.Error(), cosmeticKitHTTPStatus(err))
			return
		}
		kits, _ := db.ListSPACosmeticKitsScoped(scope.ToDBFilter())
		_, version := db.GetSPACosmeticKitsCatalog()
		w.Header().Set("Cache-Control", "no-store")
		writeJSONStatus(w, http.StatusCreated, map[string]interface{}{
			"kit":     created,
			"version": version,
			"kits":    kits,
		})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// AdminSPACosmeticKitByIDHandler serves PATCH / PUT / DELETE /api/admin/arena/sp/cosmetics/kits/:id
// plus sub-actions /:id/clone-draft, /:id/sandbox, /:id/publish, /:id/deactivate.
func AdminSPACosmeticKitByIDHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}

	rest := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/admin/arena/sp/cosmetics/kits/"), "/")
	parts := strings.Split(rest, "/")
	id, err := strconv.Atoi(parts[0])
	if err != nil || id <= 0 {
		http.Error(w, "Valid cosmetic kit id path segment is required", http.StatusBadRequest)
		return
	}
	subAction := ""
	if len(parts) > 1 {
		subAction = strings.ToLower(strings.TrimSpace(parts[1]))
	}

	if subAction == "publish" || subAction == "deactivate" {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if _, ok := requireAdmin(w, r); !ok {
			return
		}
		if subAction == "publish" {
			pubKit, err := db.PublishSPACosmeticKit(id)
			if err != nil {
				http.Error(w, err.Error(), cosmeticKitHTTPStatus(err))
				return
			}
			_, version := db.GetSPACosmeticKitsCatalog()
			writeJSON(w, map[string]any{"success": true, "kit": pubKit, "version": version})
			return
		}
		if err := db.DeactivateSPACosmeticKit(id); err != nil {
			http.Error(w, err.Error(), cosmeticKitHTTPStatus(err))
			return
		}
		_, version := db.GetSPACosmeticKitsCatalog()
		writeJSON(w, map[string]any{"success": true, "id": id, "version": version})
		return
	}

	claims, ok := requireContentAuthor(w, r)
	if !ok {
		return
	}
	scope := ParseContentScope(r, claims)

	if subAction == "clone-draft" {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		cloned, err := db.CloneSPACosmeticKitToDraft(id, claims.PlayerID)
		if err != nil {
			http.Error(w, err.Error(), cosmeticKitHTTPStatus(err))
			return
		}
		kits, _ := db.ListSPACosmeticKitsScoped(scope.ToDBFilter())
		_, version := db.GetSPACosmeticKitsCatalog()
		writeJSON(w, map[string]any{"success": true, "kit": cloned, "version": version, "kits": kits})
		return
	}

	existing, err := db.GetSPACosmeticKitByID(id)
	if err != nil {
		http.Error(w, err.Error(), cosmeticKitHTTPStatus(err))
		return
	}
	if err := AssertCanMutateDraft(claims, existing.AuthorID, existing.IsPublished); err != nil {
		http.Error(w, err.Error(), http.StatusForbidden)
		return
	}

	if subAction == "sandbox" {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			IsSandboxActive bool `json:"isSandboxActive"`
		}
		if !decodeJSONBody(w, r, &req) {
			return
		}
		if err := db.SetSPACosmeticKitSandboxActive(id, req.IsSandboxActive); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		kits, _ := db.ListSPACosmeticKitsScoped(scope.ToDBFilter())
		_, version := db.GetSPACosmeticKitsCatalog()
		writeJSON(w, map[string]any{"success": true, "id": id, "isSandboxActive": req.IsSandboxActive, "version": version, "kits": kits})
		return
	}

	switch r.Method {
	case http.MethodPatch, http.MethodPut:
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
		if err := RejectDevPublishAttempt(claims, req.IsPublished); err != nil {
			http.Error(w, err.Error(), http.StatusForbidden)
			return
		}
		req.AuthorID = existing.AuthorID
		req.IsPublished = existing.IsPublished
		req.BaseID = existing.BaseID
		updated, err := db.UpdateSPACosmeticKit(id, req)
		if err != nil {
			http.Error(w, err.Error(), cosmeticKitHTTPStatus(err))
			return
		}
		kits, _ := db.ListSPACosmeticKitsScoped(scope.ToDBFilter())
		_, version := db.GetSPACosmeticKitsCatalog()
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, map[string]interface{}{
			"kit":     updated,
			"version": version,
			"kits":    kits,
		})

	case http.MethodDelete:
		hardDelete := strings.EqualFold(strings.TrimSpace(r.URL.Query().Get("hard")), "true") || !existing.IsPublished
		if err := db.DeleteSPACosmeticKit(id, hardDelete); err != nil {
			http.Error(w, err.Error(), cosmeticKitHTTPStatus(err))
			return
		}
		kits, _ := db.ListSPACosmeticKitsScoped(scope.ToDBFilter())
		_, version := db.GetSPACosmeticKitsCatalog()
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, map[string]interface{}{
			"success": true,
			"id":      id,
			"version": version,
			"kits":    kits,
		})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}
