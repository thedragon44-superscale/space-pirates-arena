package api

import (
	"bytes"
	"context"
	crand "crypto/rand"
	"database/sql"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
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
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(binding)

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

// resolveNarrativeAssetsRoot returns the on-disk directory mounted at /assets/narrative/.
func resolveNarrativeAssetsRoot() string {
	if custom := strings.TrimSpace(os.Getenv("NARRATIVE_ASSETS_DIR")); custom != "" {
		return custom
	}
	return filepath.Join("assets", "narrative")
}

func categorySubdir(category string) (string, bool) {
	switch category {
	case "portrait":
		return "portraits", true
	case "backdrop":
		return "backdrops", true
	case "voice":
		return "voice", true
	case "music":
		return "music", true
	case "sfx":
		return "sfx", true
	default:
		return "", false
	}
}

func mimeForNarrativeExt(ext string) string {
	switch strings.ToLower(ext) {
	case ".png":
		return "image/png"
	case ".webp":
		return "image/webp"
	case ".jpg", ".jpeg":
		return "image/jpeg"
	case ".ogg":
		return "audio/ogg"
	case ".opus":
		return "audio/opus"
	case ".wav":
		return "audio/wav"
	case ".mp3":
		return "audio/mpeg"
	default:
		return "application/octet-stream"
	}
}

// validateNarrativeFileMagic verifies both extension and leading magic bytes against allowed formats per category.
func validateNarrativeFileMagic(category, ext string, data []byte) (string, error) {
	ext = strings.ToLower(strings.TrimSpace(ext))
	if len(data) < 12 {
		return "", errors.New("file is empty or too small")
	}

	isPNG := bytes.HasPrefix(data, []byte{0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a})
	isWebP := bytes.HasPrefix(data, []byte("RIFF")) && len(data) >= 12 && bytes.Equal(data[8:12], []byte("WEBP"))
	isJPEG := len(data) >= 3 && data[0] == 0xFF && data[1] == 0xD8 && data[2] == 0xFF
	isOgg := bytes.HasPrefix(data, []byte("OggS"))
	isWAV := bytes.HasPrefix(data, []byte("RIFF")) && len(data) >= 12 && bytes.Equal(data[8:12], []byte("WAVE"))
	isMP3 := bytes.HasPrefix(data, []byte("ID3")) || (data[0] == 0xFF && (data[1]&0xE0) == 0xE0)

	switch category {
	case "portrait":
		switch ext {
		case ".png":
			if !isPNG {
				return "", errors.New("invalid PNG magic bytes")
			}
			return "image/png", nil
		case ".webp":
			if !isWebP {
				return "", errors.New("invalid WebP magic bytes")
			}
			return "image/webp", nil
		default:
			return "", errors.New("portraits must be .png or .webp")
		}

	case "backdrop":
		switch ext {
		case ".png":
			if !isPNG {
				return "", errors.New("invalid PNG magic bytes")
			}
			return "image/png", nil
		case ".webp":
			if !isWebP {
				return "", errors.New("invalid WebP magic bytes")
			}
			return "image/webp", nil
		case ".jpg", ".jpeg":
			if !isJPEG {
				return "", errors.New("invalid JPEG magic bytes")
			}
			return "image/jpeg", nil
		default:
			return "", errors.New("backdrops must be .png, .webp, or .jpg")
		}

	case "voice", "sfx":
		switch ext {
		case ".ogg":
			if !isOgg {
				return "", errors.New("invalid OGG container magic bytes")
			}
			return "audio/ogg", nil
		case ".opus":
			if !isOgg {
				return "", errors.New("invalid Opus/OGG container magic bytes")
			}
			return "audio/opus", nil
		case ".wav":
			if !isWAV {
				return "", errors.New("invalid WAV magic bytes")
			}
			return "audio/wav", nil
		case ".mp3":
			if !isMP3 {
				return "", errors.New("invalid MP3 magic bytes")
			}
			return "audio/mpeg", nil
		default:
			return "", errors.New("voice and sfx clips must be .ogg, .opus, .wav, or .mp3")
		}

	case "music":
		switch ext {
		case ".ogg":
			if !isOgg {
				return "", errors.New("invalid OGG container magic bytes")
			}
			return "audio/ogg", nil
		case ".opus":
			if !isOgg {
				return "", errors.New("invalid Opus/OGG container magic bytes")
			}
			return "audio/opus", nil
		case ".mp3":
			if !isMP3 {
				return "", errors.New("invalid MP3 magic bytes")
			}
			return "audio/mpeg", nil
		default:
			return "", errors.New("music tracks must be .ogg, .opus, or .mp3")
		}

	default:
		return "", errors.New("invalid asset category")
	}
}

// extractAudioDurationMs parses exact audio duration in milliseconds for WAV and OGG (Opus/Vorbis)
// in pure Go without external ffmpeg dependencies. Returns nil if format is unrecognized.
func extractAudioDurationMs(ext string, data []byte) *int {
	ext = strings.ToLower(strings.TrimSpace(ext))
	switch ext {
	case ".wav":
		return extractWavDurationMs(data)
	case ".ogg", ".opus":
		return extractOggDurationMs(data)
	default:
		return nil
	}
}

func extractWavDurationMs(data []byte) *int {
	if len(data) < 44 || !bytes.HasPrefix(data, []byte("RIFF")) || !bytes.Equal(data[8:12], []byte("WAVE")) {
		return nil
	}
	var byteRate uint32
	var dataSize uint32
	offset := 12
	for offset+8 <= len(data) {
		chunkID := string(data[offset : offset+4])
		chunkLen := binary.LittleEndian.Uint32(data[offset+4 : offset+8])
		payloadStart := offset + 8
		payloadEnd := payloadStart + int(chunkLen)
		if payloadEnd > len(data) {
			payloadEnd = len(data)
		}
		if chunkID == "fmt " && payloadEnd-payloadStart >= 12 {
			byteRate = binary.LittleEndian.Uint32(data[payloadStart+8 : payloadStart+12])
		} else if chunkID == "data" {
			dataSize = chunkLen
		}
		offset = payloadEnd
		if chunkLen%2 == 1 {
			offset++
		}
	}
	if byteRate == 0 || dataSize == 0 {
		return nil
	}
	ms := int((uint64(dataSize) * 1000) / uint64(byteRate))
	return &ms
}

func extractOggDurationMs(data []byte) *int {
	if len(data) < 28 || !bytes.HasPrefix(data, []byte("OggS")) {
		return nil
	}
	var sampleRate uint32
	var preSkip uint16
	var maxGranule uint64

	pos := 0
	for pos+27 <= len(data) {
		if !bytes.Equal(data[pos:pos+4], []byte("OggS")) {
			idx := bytes.Index(data[pos+1:], []byte("OggS"))
			if idx < 0 {
				break
			}
			pos += 1 + idx
			continue
		}
		granule := binary.LittleEndian.Uint64(data[pos+6 : pos+14])
		if granule != ^uint64(0) && granule > maxGranule {
			maxGranule = granule
		}
		pageSegs := int(data[pos+26])
		if pos+27+pageSegs > len(data) {
			break
		}
		bodyLen := 0
		for i := 0; i < pageSegs; i++ {
			bodyLen += int(data[pos+27+i])
		}
		bodyStart := pos + 27 + pageSegs
		bodyEnd := bodyStart + bodyLen
		if bodyEnd > len(data) {
			break
		}
		body := data[bodyStart:bodyEnd]
		if sampleRate == 0 {
			// OpusHead: "OpusHead" (8 bytes), version (1), channels (1), pre-skip (2 LE). Granule clock is always 48000 Hz.
			if len(body) >= 16 && bytes.HasPrefix(body, []byte("OpusHead")) {
				sampleRate = 48000
				preSkip = binary.LittleEndian.Uint16(body[10:12])
			} else if len(body) >= 16 && body[0] == 1 && bytes.Equal(body[1:7], []byte("vorbis")) {
				// Vorbis ID header: [0x01]["vorbis"][4B version][1B channels][4B sample_rate LE]
				sampleRate = binary.LittleEndian.Uint32(body[12:16])
			}
		}
		pos = bodyEnd
	}
	if sampleRate == 0 || maxGranule == 0 {
		return nil
	}
	effectiveSamples := maxGranule
	if effectiveSamples > uint64(preSkip) {
		effectiveSamples -= uint64(preSkip)
	}
	ms := int((effectiveSamples * 1000) / uint64(sampleRate))
	return &ms
}

func randomHexSuffix(nBytes int) string {
	b := make([]byte, nBytes)
	_, _ = crand.Read(b)
	return hex.EncodeToString(b)
}

func parseTagsField(raw string) []string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return []string{}
	}
	if strings.HasPrefix(raw, "[") {
		var arr []string
		if json.Unmarshal([]byte(raw), &arr) == nil {
			clean := make([]string, 0, len(arr))
			for _, t := range arr {
				t = strings.TrimSpace(t)
				if t != "" {
					clean = append(clean, t)
				}
			}
			return clean
		}
	}
	parts := strings.Split(raw, ",")
	clean := make([]string, 0, len(parts))
	for _, p := range parts {
		p = strings.TrimSpace(p)
		if p != "" {
			clean = append(clean, p)
		}
	}
	return clean
}

// NarrativeAssetsStaticHandler serves GET/HEAD /assets/narrative/<category>/<filename>
// with explicit Content-Type, CORS, and Accept-Ranges support (via http.ServeContent)
// for smooth HTML5 <audio> seeking in WebKitGTK/Tauri and browsers.
func NarrativeAssetsStaticHandler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Range, Content-Type")
	w.Header().Set("Access-Control-Expose-Headers", "Accept-Ranges, Content-Length, Content-Range")
	w.Header().Set("Access-Control-Max-Age", "86400")
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "GET" && r.Method != "HEAD" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	const prefix = "/assets/narrative/"
	rel := strings.TrimPrefix(r.URL.Path, prefix)
	rel = strings.TrimLeft(rel, "/")
	if rel == "" || strings.Contains(rel, "..") {
		http.Error(w, "Invalid asset path", http.StatusBadRequest)
		return
	}

	rootDir := resolveNarrativeAssetsRoot()
	absRoot, err := filepath.Abs(rootDir)
	if err != nil {
		http.Error(w, "Asset storage error", http.StatusInternalServerError)
		return
	}
	target := filepath.Join(absRoot, filepath.FromSlash(rel))
	absTarget, err := filepath.Abs(target)
	if err != nil || !strings.HasPrefix(absTarget, absRoot+string(filepath.Separator)) {
		http.Error(w, "Forbidden asset path", http.StatusForbidden)
		return
	}

	f, err := os.Open(absTarget)
	if err != nil {
		if os.IsNotExist(err) {
			http.NotFound(w, r)
			return
		}
		http.Error(w, "Failed to open asset", http.StatusInternalServerError)
		return
	}
	defer f.Close()

	stat, err := f.Stat()
	if err != nil || stat.IsDir() {
		http.NotFound(w, r)
		return
	}

	w.Header().Set("Content-Type", mimeForNarrativeExt(filepath.Ext(stat.Name())))
	w.Header().Set("Accept-Ranges", "bytes")
	w.Header().Set("Cache-Control", "public, max-age=3600")
	http.ServeContent(w, r, stat.Name(), stat.ModTime(), f)
}

// AdminUploadNarrativeAssetHandler serves POST /api/admin/narrative/assets/upload.
// Accepts multipart/form-data (file, category, label, tags, optional durationMs).
func AdminUploadNarrativeAssetHandler(w http.ResponseWriter, r *http.Request) {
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

	r.Body = http.MaxBytesReader(w, r.Body, maxNarrativeAudioBytes+1024*1024)
	if err := r.ParseMultipartForm(maxNarrativeAudioBytes); err != nil {
		http.Error(w, "File too large or malformed multipart form: "+err.Error(), http.StatusBadRequest)
		return
	}

	category := strings.ToLower(strings.TrimSpace(r.FormValue("category")))
	subDir, ok := categorySubdir(category)
	if !ok {
		http.Error(w, "category must be one of: portrait, backdrop, voice, music, sfx", http.StatusBadRequest)
		return
	}

	file, header, err := r.FormFile("file")
	if err != nil {
		http.Error(w, "Missing multipart file field: "+err.Error(), http.StatusBadRequest)
		return
	}
	defer file.Close()

	maxBytes := int64(maxNarrativeAudioBytes)
	if category == "portrait" || category == "backdrop" {
		maxBytes = int64(maxNarrativeImageBytes)
	} else if category == "sfx" {
		maxBytes = int64(maxNarrativeSfxBytes)
	}
	data, err := io.ReadAll(io.LimitReader(file, maxBytes+1))
	if err != nil {
		http.Error(w, "Failed to read uploaded file", http.StatusBadRequest)
		return
	}
	if int64(len(data)) > maxBytes {
		http.Error(w, fmt.Sprintf("File exceeds maximum size limit (%d MB)", maxBytes/(1024*1024)), http.StatusRequestEntityTooLarge)
		return
	}

	ext := strings.ToLower(filepath.Ext(header.Filename))
	mimeType, err := validateNarrativeFileMagic(category, ext, data)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	if category == "voice" || category == "music" || category == "sfx" {
		preserveParam := strings.TrimSpace(r.FormValue("preserveFormat"))
		if preserveParam == "" {
			preserveParam = strings.TrimSpace(r.URL.Query().Get("preserveFormat"))
		}
		preserveFormat := strings.EqualFold(preserveParam, "true") || preserveParam == "1"
		data, ext, mimeType, _ = optimizeNarrativeAudio(r.Context(), category, ext, data, preserveFormat)
	}

	rawStem := strings.TrimSuffix(filepath.Base(header.Filename), filepath.Ext(header.Filename))
	cleanStem := sanitizeRelSegment(rawStem)
	if cleanStem == "" {
		cleanStem = category
	}
	if len(cleanStem) > 80 {
		cleanStem = cleanStem[:80]
	}

	label := strings.TrimSpace(r.FormValue("label"))
	if label == "" {
		label = strings.ReplaceAll(strings.ReplaceAll(rawStem, "_", " "), "-", " ")
		label = strings.TrimSpace(label)
		if label == "" {
			label = cleanStem
		}
	}

	tags := parseTagsField(r.FormValue("tags"))

	// Determine unique slug & filename
	suffix := randomHexSuffix(3)
	slug := fmt.Sprintf("%s_%s_%s", category, cleanStem, suffix)
	diskFilename := fmt.Sprintf("%s_%s%s", cleanStem, suffix, ext)

	var (
		storedFilePath string
		storedThumb    string
		cleanups       []func()
	)
	runCleanups := func() {
		for _, fn := range cleanups {
			if fn != nil {
				fn()
			}
		}
	}

	if minioCfg, useMinIO := loadMinIOConfig(); useMinIO {
		objectKey := subDir + "/" + diskFilename
		pubURL, putErr := minioCfg.putObject(r.Context(), objectKey, mimeType, data)
		if putErr != nil {
			http.Error(w, "Failed to upload asset to MinIO: "+putErr.Error(), http.StatusBadGateway)
			return
		}
		storedFilePath = pubURL
		cleanups = append(cleanups, func() {
			_ = minioCfg.deleteObject(r.Context(), objectKey)
		})

		if category == "portrait" || category == "backdrop" {
			if thumbURL, thumbCleanup := persistOptionalThumbnail(r, category, subDir, cleanStem, suffix, &minioCfg); thumbURL != "" {
				storedThumb = thumbURL
				if thumbCleanup != nil {
					cleanups = append(cleanups, thumbCleanup)
				}
			}
		}
	} else {
		rootDir := resolveNarrativeAssetsRoot()
		destDir := filepath.Join(rootDir, subDir)
		if err := os.MkdirAll(destDir, 0o755); err != nil {
			http.Error(w, "Failed to create asset directory: "+err.Error(), http.StatusInternalServerError)
			return
		}
		destPath := filepath.Join(destDir, diskFilename)
		if err := os.WriteFile(destPath, data, 0o644); err != nil {
			http.Error(w, "Failed to persist uploaded file: "+err.Error(), http.StatusInternalServerError)
			return
		}
		storedFilePath = fmt.Sprintf("/assets/narrative/%s/%s", subDir, diskFilename)
		cleanups = append(cleanups, func() {
			_ = os.Remove(destPath)
		})

		if category == "portrait" || category == "backdrop" {
			if thumbURL, thumbCleanup := persistOptionalThumbnail(r, category, subDir, cleanStem, suffix, nil); thumbURL != "" {
				storedThumb = thumbURL
				if thumbCleanup != nil {
					cleanups = append(cleanups, thumbCleanup)
				}
			}
		}
	}

	var durationMs *int
	if category == "voice" || category == "music" || category == "sfx" {
		durationMs = extractAudioDurationMs(ext, data)
		if durationMs == nil {
			if hintStr := strings.TrimSpace(r.FormValue("durationMs")); hintStr != "" {
				if parsed, pErr := strconv.Atoi(hintStr); pErr == nil && parsed > 0 {
					durationMs = &parsed
				}
			}
		}
	}

	asset := models.NarrativeAsset{
		Category:      category,
		Label:         label,
		Slug:          slug,
		FilePath:      storedFilePath,
		ThumbnailPath: storedThumb,
		MimeType:      mimeType,
		FileSizeBytes: int64(len(data)),
		DurationMs:    durationMs,
		Tags:          tags,
	}

	if _, err := db.InsertNarrativeAsset(&asset); err != nil {
		runCleanups()
		http.Error(w, "Failed to register asset in PostgreSQL: "+err.Error(), http.StatusInternalServerError)
		return
	}
	if category == "music" {
		invalidatePublicBgmCache()
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(asset)
}

// AdminListNarrativeAssetsHandler serves GET /api/admin/narrative/assets?category=...&q=...
func AdminListNarrativeAssetsHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if r.Method != "GET" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !requireAdminAuthoring(w, r) {
		return
	}

	category := r.URL.Query().Get("category")
	q := r.URL.Query().Get("q")
	assets, err := db.ListNarrativeAssets(category, q)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"assets": assets,
	})
}

// AdminNarrativeAssetByIDHandler serves DELETE /api/admin/narrative/assets/:id[?force=true].
func AdminNarrativeAssetByIDHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w)
	if r.Method == "OPTIONS" {
		return
	}
	if !requireAdminAuthoring(w, r) {
		return
	}

	const prefix = "/api/admin/narrative/assets/"
	idStr := strings.Trim(strings.TrimPrefix(r.URL.Path, prefix), "/")
	if idStr == "upload" {
		AdminUploadNarrativeAssetHandler(w, r)
		return
	}

	if r.Method != "DELETE" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	id, err := strconv.Atoi(idStr)
	if err != nil || id <= 0 {
		http.Error(w, "Valid asset ID required", http.StatusBadRequest)
		return
	}

	asset, err := db.GetNarrativeAssetByID(id)
	if errors.Is(err, sql.ErrNoRows) {
		http.Error(w, "Asset not found", http.StatusNotFound)
		return
	}
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	force := strings.EqualFold(strings.TrimSpace(r.URL.Query().Get("force")), "true")
	if !force {
		refs, refErr := db.FindNarrativeAssetReferences(asset.FilePath)
		if refErr == nil && len(refs) > 0 {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusConflict)
			json.NewEncoder(w).Encode(map[string]interface{}{
				"conflict":   true,
				"message":    fmt.Sprintf("Asset is currently referenced by %d narrative record(s). Pass ?force=true to delete anyway.", len(refs)),
				"references": refs,
			})
			return
		}
	}

	if err := db.DeleteNarrativeAsset(id); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	if asset.Category == "music" {
		invalidatePublicBgmCache()
	} else if asset.Category == "sfx" || asset.Category == "voice" {
		invalidatePublicSfxCache()
	} else if asset.Category == "backdrop" || asset.Category == "portrait" {
		db.InvalidateLoginShowcaseCache()
	}

	// Remove backing file and optional thumbnail from MinIO or local ./assets/narrative/ safely
	deleteNarrativeStoredPath(r.Context(), asset.FilePath)
	if asset.ThumbnailPath != "" && asset.ThumbnailPath != asset.FilePath {
		deleteNarrativeStoredPath(r.Context(), asset.ThumbnailPath)
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"success": true,
		"id":      id,
	})
}

func persistOptionalThumbnail(
	r *http.Request,
	category, subDir, cleanStem, suffix string,
	minioCfg *minioConfig,
) (string, func()) {
	thumbFile, thumbHeader, err := r.FormFile("thumbnail")
	if err != nil {
		return "", nil
	}
	defer thumbFile.Close()

	thumbData, err := io.ReadAll(io.LimitReader(thumbFile, maxNarrativeThumbnailBytes+1))
	if err != nil || len(thumbData) == 0 || len(thumbData) > maxNarrativeThumbnailBytes {
		return "", nil
	}

	thumbExt := strings.ToLower(filepath.Ext(thumbHeader.Filename))
	thumbMime, err := validateNarrativeFileMagic(category, thumbExt, thumbData)
	if err != nil {
		return "", nil
	}

	thumbFilename := fmt.Sprintf("%s_%s_thumb%s", cleanStem, suffix, thumbExt)
	if minioCfg != nil {
		objectKey := fmt.Sprintf("thumbnails/%s/%s", subDir, thumbFilename)
		pubURL, putErr := minioCfg.putObject(r.Context(), objectKey, thumbMime, thumbData)
		if putErr != nil {
			return "", nil
		}
		return pubURL, func() {
			_ = minioCfg.deleteObject(r.Context(), objectKey)
		}
	}

	rootDir := resolveNarrativeAssetsRoot()
	destDir := filepath.Join(rootDir, "thumbnails", subDir)
	if err := os.MkdirAll(destDir, 0o755); err != nil {
		return "", nil
	}
	destPath := filepath.Join(destDir, thumbFilename)
	if err := os.WriteFile(destPath, thumbData, 0o644); err != nil {
		return "", nil
	}
	return fmt.Sprintf("/assets/narrative/thumbnails/%s/%s", subDir, thumbFilename), func() {
		_ = os.Remove(destPath)
	}
}

func deleteNarrativeStoredPath(ctx context.Context, storedPath string) {
	storedPath = strings.TrimSpace(storedPath)
	if storedPath == "" {
		return
	}
	if strings.HasPrefix(storedPath, "/assets/narrative/") {
		rel := strings.TrimPrefix(storedPath, "/assets/narrative/")
		rootDir := resolveNarrativeAssetsRoot()
		if absRoot, aErr := filepath.Abs(rootDir); aErr == nil {
			target := filepath.Join(absRoot, filepath.FromSlash(rel))
			if absTarget, tErr := filepath.Abs(target); tErr == nil &&
				strings.HasPrefix(absTarget, absRoot+string(filepath.Separator)) {
				_ = os.Remove(absTarget)
			}
		}
	} else if minioCfg, useMinIO := loadMinIOConfig(); useMinIO {
		if objectKey, ok := minioCfg.extractObjectKey(storedPath); ok {
			_ = minioCfg.deleteObject(ctx, objectKey)
		}
	}
}
