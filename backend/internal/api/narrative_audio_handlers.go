package api

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"sync"

	"space-pirates-arena-server/internal/db"
	"space-pirates-arena-server/internal/models"
)

const (
	maxNarrativeImageBytes     = 12 * 1024 * 1024 // 12 MB
	maxNarrativeAudioBytes     = 25 * 1024 * 1024 // 25 MB
	maxNarrativeSfxBytes       = 4 * 1024 * 1024  // 4 MB
	maxNarrativeThumbnailBytes = 512 * 1024       // 512 KB
)

var (
	publicBgmCacheMu     sync.RWMutex
	publicBgmCacheLoaded bool
	publicBgmCacheTracks []models.NarrativeAsset

	publicSfxCacheMu       sync.RWMutex
	publicSfxCacheLoaded   bool
	publicSfxCacheBindings []models.SfxCueBinding
)

func invalidatePublicSfxCache() {
	publicSfxCacheMu.Lock()
	publicSfxCacheLoaded = false
	publicSfxCacheBindings = nil
	publicSfxCacheMu.Unlock()
}

func isValidSfxCueKey(key string) bool {
	if len(key) < 3 || len(key) > 64 {
		return false
	}
	for i := 0; i < len(key); i++ {
		c := key[i]
		ok := (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '.' || c == '_' || c == '-'
		if !ok {
			return false
		}
	}
	return strings.HasPrefix(key, "ui.") || strings.HasPrefix(key, "combat.")
}

// GetPublicSfxBankHandler serves GET /api/arena/sp/sfx-bank.
// Returns semantic SFX cue bindings from an in-memory cache invalidated on admin updates.
func GetPublicSfxBankHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "GET" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	publicSfxCacheMu.RLock()
	loaded := publicSfxCacheLoaded
	cached := publicSfxCacheBindings
	publicSfxCacheMu.RUnlock()

	if !loaded {
		list, err := db.ListSfxBindings()
		if err != nil {
			// Gracefully return empty bank if migration 029 hasn't been applied yet
			list = make([]models.SfxCueBinding, 0)
		}
		if list == nil {
			list = make([]models.SfxCueBinding, 0)
		}
		publicSfxCacheMu.Lock()
		publicSfxCacheBindings = list
		publicSfxCacheLoaded = true
		cached = publicSfxCacheBindings
		publicSfxCacheMu.Unlock()
	}

	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "public, max-age=60")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"bindings": cached,
	})
}

// AdminSfxBindingHandler serves PUT/DELETE /api/admin/arena/sp/sfx-binding.
func AdminSfxBindingHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if !requireAdminAuthoring(w, r) {
		return
	}

	switch r.Method {
	case "PUT":
		var req struct {
			CueKey      string  `json:"cueKey"`
			AssetID     int     `json:"assetId"`
			Gain        float64 `json:"gain"`
			PitchJitter float64 `json:"pitchJitter"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "Invalid JSON payload", http.StatusBadRequest)
			return
		}
		cueKey := strings.ToLower(strings.TrimSpace(req.CueKey))
		if !isValidSfxCueKey(cueKey) {
			http.Error(w, "cueKey must start with ui. or combat. (lowercase alphanumeric/dot/dash)", http.StatusBadRequest)
			return
		}
		if req.AssetID <= 0 {
			http.Error(w, "Valid assetId required", http.StatusBadRequest)
			return
		}
		asset, err := db.GetNarrativeAssetByID(req.AssetID)
		if errors.Is(err, sql.ErrNoRows) {
			http.Error(w, "SFX asset not found", http.StatusNotFound)
			return
		}
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		if asset.Category != "sfx" && asset.Category != "voice" {
			http.Error(w, "Assigned asset must be in category sfx or voice", http.StatusBadRequest)
			return
		}
		gain := req.Gain
		if gain <= 0 {
			gain = 1.0
		}
		jitter := req.PitchJitter
		if jitter == 0 {
			jitter = 0.06
		}
		binding, err := db.UpsertSfxBinding(cueKey, asset.ID, asset.FilePath, gain, jitter)
		if err != nil {
			http.Error(w, "Failed to save SFX binding: "+err.Error(), http.StatusInternalServerError)
			return
		}
		invalidatePublicSfxCache()
		writeJSON(w, binding)

	case "DELETE":
		cueKey := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("cueKey")))
		if !isValidSfxCueKey(cueKey) {
			http.Error(w, "Valid cueKey query parameter required", http.StatusBadRequest)
			return
		}
		if err := db.DeleteSfxBinding(cueKey); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		invalidatePublicSfxCache()
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"success": true,
			"cueKey":  cueKey,
		})

	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

func invalidatePublicBgmCache() {
	publicBgmCacheMu.Lock()
	publicBgmCacheLoaded = false
	publicBgmCacheTracks = nil
	publicBgmCacheMu.Unlock()
}

// GetPublicBgmTracksHandler serves GET /api/arena/sp/bgm-tracks.
// Returns MinIO/server-hosted music tracks from narrative_assets using an in-memory cache
// invalidated on music upload/delete so active matches never hit PostgreSQL.
func GetPublicBgmTracksHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "GET" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	publicBgmCacheMu.RLock()
	loaded := publicBgmCacheLoaded
	cached := publicBgmCacheTracks
	publicBgmCacheMu.RUnlock()

	if !loaded {
		tracks, err := db.ListNarrativeAssets("music", "")
		if err != nil {
			http.Error(w, "Failed to load BGM catalog: "+err.Error(), http.StatusInternalServerError)
			return
		}
		if tracks == nil {
			tracks = make([]models.NarrativeAsset, 0)
		}
		publicBgmCacheMu.Lock()
		publicBgmCacheTracks = tracks
		publicBgmCacheLoaded = true
		cached = publicBgmCacheTracks
		publicBgmCacheMu.Unlock()
	}

	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "public, max-age=60")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"tracks": cached,
	})
}

