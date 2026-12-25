package api

import (
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"

	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/models"
)

const maxUiKitPayloadBytes = 512 * 1024 // 512 KB (supports up to 200 elementOverrides + themeTokens)

// Indirection hook for unit tests; always requireHouseAdmin in production.
var uiKitAdminGate = func(w http.ResponseWriter, r *http.Request) bool {
	_, ok := requireHouseAdmin(w, r)
	return ok
}

// GetPublicActiveUiKitHandler serves GET /api/public/ui-kit/active.
// Unauthenticated, read-only, returns the active UI kit + slots map (or default fallback
// with slug "industrial-default" and empty slots map), with ETag revalidation.
func GetPublicActiveUiKitHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	kit, _ := db.GetActiveUiKitPublic()
	if kit.Slots == nil {
		kit.Slots = map[string]models.UiKitSlotConfig{}
	}
	if kit.LayoutOverrides == nil {
		kit.LayoutOverrides = map[string]models.UiLayoutRegionConfig{}
	}
	if kit.ThemeTokens == nil {
		kit.ThemeTokens = map[string]string{}
	}
	if kit.ElementOverrides == nil {
		kit.ElementOverrides = map[string]models.UiElementOverride{}
	}
	raw, err := json.Marshal(kit)
	if err != nil {
		http.Error(w, "Failed to encode active UI kit", http.StatusInternalServerError)
		return
	}

	sum := sha256.Sum256(raw)
	etag := fmt.Sprintf(`W/"%x"`, sum[:8])

	w.Header().Set("ETag", etag)
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Content-Type", "application/json")

	if etagMatches(r.Header.Get("If-None-Match"), etag) {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	_, _ = w.Write(raw)
}

// AdminUiKitsHandler serves GET and POST /api/admin/ui-kits.
func AdminUiKitsHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if !uiKitAdminGate(w, r) {
		return
	}

	switch r.Method {
	case http.MethodGet:
		kits, err := db.ListUiKitsAdmin()
		if err != nil {
			http.Error(w, "Failed to list UI kits: "+err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		_ = json.NewEncoder(w).Encode(kits)

	case http.MethodPost:
		var req models.CreateUiKitRequest
		dec := json.NewDecoder(io.LimitReader(r.Body, maxUiKitPayloadBytes))
		if err := dec.Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}

		created, err := db.CreateUiKitAdmin(req)
		if err != nil {
			switch {
			case errors.Is(err, db.ErrUiKitValidation):
				http.Error(w, err.Error(), http.StatusBadRequest)
			case errors.Is(err, db.ErrUiKitNotFound):
				http.Error(w, "Source UI kit not found", http.StatusNotFound)
			case errors.Is(err, db.ErrUiKitConflict):
				http.Error(w, err.Error(), http.StatusConflict)
			default:
				http.Error(w, "Failed to create UI kit: "+err.Error(), http.StatusInternalServerError)
			}
			return
		}

		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(http.StatusCreated)
		_ = json.NewEncoder(w).Encode(created)

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// AdminUiKitByIDHandler serves:
//   - PUT    /api/admin/ui-kits/{id}
//   - DELETE /api/admin/ui-kits/{id}
//   - POST   /api/admin/ui-kits/{id}/activate
func AdminUiKitByIDHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if !uiKitAdminGate(w, r) {
		return
	}

	const prefix = "/api/admin/ui-kits/"
	if !strings.HasPrefix(r.URL.Path, prefix) {
		http.NotFound(w, r)
		return
	}
	rest := strings.Trim(strings.TrimPrefix(r.URL.Path, prefix), "/")
	if rest == "" {
		http.NotFound(w, r)
		return
	}

	parts := strings.Split(rest, "/")
	kitID, err := strconv.ParseInt(parts[0], 10, 64)
	if err != nil || kitID <= 0 {
		http.Error(w, "Invalid UI kit ID", http.StatusBadRequest)
		return
	}

	// Sub-route: POST /api/admin/ui-kits/{id}/activate
	if len(parts) == 2 && parts[1] == "activate" {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		activated, err := db.ActivateUiKitAdmin(kitID)
		if err != nil {
			if errors.Is(err, db.ErrUiKitNotFound) {
				http.Error(w, "UI kit not found", http.StatusNotFound)
				return
			}
			http.Error(w, "Failed to activate UI kit: "+err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		_ = json.NewEncoder(w).Encode(activated)
		return
	}

	if len(parts) != 1 {
		http.NotFound(w, r)
		return
	}

	switch r.Method {
	case http.MethodPut:
		var req models.SaveUiKitRequest
		dec := json.NewDecoder(io.LimitReader(r.Body, maxUiKitPayloadBytes))
		if err := dec.Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		if err := db.ValidateSaveUiKitRequest(&req); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}

		updated, err := db.SaveUiKitAdmin(kitID, req)
		if err != nil {
			switch {
			case errors.Is(err, db.ErrUiKitValidation):
				http.Error(w, err.Error(), http.StatusBadRequest)
			case errors.Is(err, db.ErrUiKitNotFound):
				http.Error(w, "UI kit not found", http.StatusNotFound)
			default:
				http.Error(w, "Failed to save UI kit: "+err.Error(), http.StatusInternalServerError)
			}
			return
		}

		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		_ = json.NewEncoder(w).Encode(updated)

	case http.MethodDelete:
		if err := db.DeleteUiKitAdmin(kitID); err != nil {
			switch {
			case errors.Is(err, db.ErrUiKitNotFound):
				http.Error(w, "UI kit not found", http.StatusNotFound)
			case errors.Is(err, db.ErrUiKitActiveDelete):
				http.Error(w, err.Error(), http.StatusBadRequest)
			default:
				http.Error(w, "Failed to delete UI kit: "+err.Error(), http.StatusInternalServerError)
			}
			return
		}

		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		_ = json.NewEncoder(w).Encode(map[string]any{"deleted": true, "id": kitID})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}
