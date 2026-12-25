package api

import (
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"

	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/models"
)

const maxLoginShowcasePayloadBytes = 256 * 1024 // 256 KB

// Indirection hook for unit tests; always requireHouseAdmin in production.
var loginShowcaseAdminGate = func(w http.ResponseWriter, r *http.Request) bool {
	_, ok := requireHouseAdmin(w, r)
	return ok
}

// GetPublicLoginShowcaseHandler serves GET /api/public/login-showcase.
// Unauthenticated, read-only, returns enabled slides & crests sorted by sortOrder
// with assetId resolved to public narrative asset URLs, ETag, and short-TTL Cache-Control.
func GetPublicLoginShowcaseHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	payload, _ := db.GetLoginShowcasePublic()
	raw, err := json.Marshal(payload)
	if err != nil {
		http.Error(w, "Failed to encode login showcase payload", http.StatusInternalServerError)
		return
	}

	sum := sha256.Sum256(raw)
	etag := fmt.Sprintf(`W/"%x"`, sum[:8])

	w.Header().Set("ETag", etag)
	w.Header().Set("Cache-Control", "public, max-age=60")
	w.Header().Set("Content-Type", "application/json")

	if etagMatches(r.Header.Get("If-None-Match"), etag) {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	_, _ = w.Write(raw)
}

// AdminLoginShowcaseHandler serves GET and PUT /api/admin/login-showcase.
// Protected by house_admin authentication; validates character limits and narrative_assets IDs server-side.
func AdminLoginShowcaseHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == http.MethodOptions {
		return
	}
	if !loginShowcaseAdminGate(w, r) {
		return
	}

	switch r.Method {
	case http.MethodGet:
		cfg, err := db.GetLoginShowcaseAdmin()
		if err != nil {
			http.Error(w, "Failed to load login showcase config: "+err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		_ = json.NewEncoder(w).Encode(cfg)

	case http.MethodPut:
		resetParam := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("reset")))
		if resetParam == "true" || resetParam == "1" {
			updated, err := db.ResetLoginShowcaseConfig()
			if err != nil {
				http.Error(w, "Failed to reset login showcase config: "+err.Error(), http.StatusInternalServerError)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("Cache-Control", "no-store")
			_ = json.NewEncoder(w).Encode(updated)
			return
		}

		var req models.LoginShowcaseConfig
		dec := json.NewDecoder(io.LimitReader(r.Body, maxLoginShowcasePayloadBytes))
		if err := dec.Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}

		// Validate schema and character limits upfront before hitting PostgreSQL.
		if _, err := db.ValidateLoginShowcaseConfig(&req); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}

		updated, err := db.UpsertLoginShowcaseConfig(req)
		if err != nil {
			if errors.Is(err, db.ErrLoginShowcaseValidation) {
				http.Error(w, err.Error(), http.StatusBadRequest)
				return
			}
			http.Error(w, "Failed to save login showcase config: "+err.Error(), http.StatusInternalServerError)
			return
		}

		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		_ = json.NewEncoder(w).Encode(updated)

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}
