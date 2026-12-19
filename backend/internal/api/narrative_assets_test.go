package api

import (
	"context"
	"encoding/binary"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"space-pirates-arena-server/internal/models"
)

func buildMinimalWAV(sampleRate uint32, channels uint16, bitsPerSample uint16, durationSec int) []byte {
	byteRate := sampleRate * uint32(channels) * uint32(bitsPerSample/8)
	dataLen := byteRate * uint32(durationSec)
	buf := make([]byte, 44+dataLen)
	copy(buf[0:4], "RIFF")
	binary.LittleEndian.PutUint32(buf[4:8], 36+dataLen)
	copy(buf[8:12], "WAVE")
	copy(buf[12:16], "fmt ")
	binary.LittleEndian.PutUint32(buf[16:20], 16)
	binary.LittleEndian.PutUint16(buf[20:22], 1) // PCM
	binary.LittleEndian.PutUint16(buf[22:24], channels)
	binary.LittleEndian.PutUint32(buf[24:28], sampleRate)
	binary.LittleEndian.PutUint32(buf[28:32], byteRate)
	binary.LittleEndian.PutUint16(buf[32:34], channels*(bitsPerSample/8))
	binary.LittleEndian.PutUint16(buf[34:36], bitsPerSample)
	copy(buf[36:40], "data")
	binary.LittleEndian.PutUint32(buf[40:44], dataLen)
	return buf
}

func buildMinimalOpusOgg(granuleSamples uint64, preSkip uint16) []byte {
	// Page 1: OpusHead (19 bytes)
	opusHead := make([]byte, 19)
	copy(opusHead[0:8], "OpusHead")
	opusHead[8] = 1  // version
	opusHead[9] = 1  // channels
	binary.LittleEndian.PutUint16(opusHead[10:12], preSkip)
	binary.LittleEndian.PutUint32(opusHead[12:16], 48000)

	makePage := func(granule uint64, payload []byte) []byte {
		hdr := make([]byte, 27+1+len(payload))
		copy(hdr[0:4], "OggS")
		binary.LittleEndian.PutUint64(hdr[6:14], granule)
		hdr[26] = 1
		hdr[27] = byte(len(payload))
		copy(hdr[28:], payload)
		return hdr
	}

	p1 := makePage(0, opusHead)
	p2 := makePage(granuleSamples, []byte{0x01, 0x02, 0x03, 0x04})
	return append(p1, p2...)
}

func TestValidateNarrativeFileMagic(t *testing.T) {
	png := []byte{0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13}
	webp := []byte("RIFF\x20\x00\x00\x00WEBPxxxx")
	jpg := []byte{0xFF, 0xD8, 0xFF, 0xE0, 0, 16, 'J', 'F', 'I', 'F', 0, 1}
	ogg := buildMinimalOpusOgg(96000, 0)
	wav := buildMinimalWAV(44100, 1, 16, 1)

	if mime, err := validateNarrativeFileMagic("portrait", ".png", png); err != nil || mime != "image/png" {
		t.Fatalf("expected valid PNG portrait, got mime=%q err=%v", mime, err)
	}
	if mime, err := validateNarrativeFileMagic("backdrop", ".webp", webp); err != nil || mime != "image/webp" {
		t.Fatalf("expected valid WebP backdrop, got mime=%q err=%v", mime, err)
	}
	if mime, err := validateNarrativeFileMagic("backdrop", ".jpg", jpg); err != nil || mime != "image/jpeg" {
		t.Fatalf("expected valid JPEG backdrop, got mime=%q err=%v", mime, err)
	}
	if mime, err := validateNarrativeFileMagic("voice", ".opus", ogg); err != nil || mime != "audio/opus" {
		t.Fatalf("expected valid Opus voice, got mime=%q err=%v", mime, err)
	}
	if mime, err := validateNarrativeFileMagic("voice", ".wav", wav); err != nil || mime != "audio/wav" {
		t.Fatalf("expected valid WAV voice, got mime=%q err=%v", mime, err)
	}

	// Spoofed magic bytes must fail
	if _, err := validateNarrativeFileMagic("portrait", ".png", webp); err == nil {
		t.Fatal("expected spoofed PNG with WebP bytes to be rejected")
	}
	// Disallowed category/format combo (jpg not allowed for portrait, wav not allowed for music)
	if _, err := validateNarrativeFileMagic("portrait", ".jpg", jpg); err == nil {
		t.Fatal("expected .jpg portrait to be rejected")
	}
	if _, err := validateNarrativeFileMagic("music", ".wav", wav); err == nil {
		t.Fatal("expected .wav music to be rejected")
	}
}

func TestExtractAudioDurationMs(t *testing.T) {
	wav := buildMinimalWAV(44100, 1, 16, 2)
	if dur := extractAudioDurationMs(".wav", wav); dur == nil || *dur != 2000 {
		t.Fatalf("expected WAV duration 2000ms, got %v", dur)
	}

	// 144000 samples @ 48000 Hz minus 0 preSkip = 3000ms
	ogg := buildMinimalOpusOgg(144000, 0)
	if dur := extractAudioDurationMs(".opus", ogg); dur == nil || *dur != 3000 {
		t.Fatalf("expected Opus duration 3000ms, got %v", dur)
	}
}

func TestStaticNarrativeAssetsHandlerRangesAndTraversal(t *testing.T) {
	tmp := t.TempDir()
	t.Setenv("NARRATIVE_ASSETS_DIR", tmp)

	voiceDir := filepath.Join(tmp, "voice")
	if err := os.MkdirAll(voiceDir, 0o755); err != nil {
		t.Fatal(err)
	}
	sample := buildMinimalOpusOgg(96000, 0)
	if err := os.WriteFile(filepath.Join(voiceDir, "clip.ogg"), sample, 0o644); err != nil {
		t.Fatal(err)
	}

	// 1. Range request must return 206 Partial Content with Accept-Ranges: bytes & audio/ogg
	req := httptest.NewRequest(http.MethodGet, "/assets/narrative/voice/clip.ogg", nil)
	req.Header.Set("Range", "bytes=0-15")
	rec := httptest.NewRecorder()
	NarrativeAssetsStaticHandler(rec, req)

	if rec.Code != http.StatusPartialContent {
		t.Fatalf("expected 206 Partial Content, got %d", rec.Code)
	}
	if rec.Header().Get("Accept-Ranges") != "bytes" {
		t.Fatalf("expected Accept-Ranges: bytes, got %q", rec.Header().Get("Accept-Ranges"))
	}
	if rec.Header().Get("Content-Type") != "audio/ogg" {
		t.Fatalf("expected Content-Type audio/ogg, got %q", rec.Header().Get("Content-Type"))
	}
	if rec.Body.Len() != 16 {
		t.Fatalf("expected 16 bytes for range 0-15, got %d", rec.Body.Len())
	}

	// 2. Path traversal must be rejected
	reqBad := httptest.NewRequest(http.MethodGet, "/assets/narrative/../../etc/passwd", nil)
	recBad := httptest.NewRecorder()
	NarrativeAssetsStaticHandler(recBad, reqBad)
	if recBad.Code != http.StatusBadRequest && recBad.Code != http.StatusForbidden {
		t.Fatalf("expected traversal rejection (400/403), got %d", recBad.Code)
	}
}

func TestAdminNarrativeAssetRoutesBlockedInPlayerMode(t *testing.T) {
	// 1. Unauthenticated request blocked (401)
	t.Setenv("ENABLE_ADMIN_AUTHORING", "true")
	req1 := httptest.NewRequest(http.MethodGet, "/api/admin/narrative/assets", nil)
	rec1 := httptest.NewRecorder()
	AdminListNarrativeAssetsHandler(rec1, req1)
	if rec1.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 Unauthorized without token, got %d", rec1.Code)
	}

	// 2. Player-mode server flag ENABLE_ADMIN_AUTHORING=false blocks all admin narrative endpoints (403)
	t.Setenv("ENABLE_ADMIN_AUTHORING", "false")
	for _, tc := range []struct {
		method  string
		path    string
		handler http.HandlerFunc
	}{
		{http.MethodGet, "/api/admin/narrative/assets", AdminListNarrativeAssetsHandler},
		{http.MethodPost, "/api/admin/narrative/assets/upload", AdminUploadNarrativeAssetHandler},
		{http.MethodDelete, "/api/admin/narrative/assets/1", AdminNarrativeAssetByIDHandler},
	} {
		req := httptest.NewRequest(tc.method, tc.path, nil)
		rec := httptest.NewRecorder()
		tc.handler(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("%s %s: expected 403 Forbidden when ENABLE_ADMIN_AUTHORING=false, got %d", tc.method, tc.path, rec.Code)
		}
	}
}

func TestMinIOStoragePutAndDeleteSigV4(t *testing.T) {
	var (
		gotMethod      string
		gotPath        string
		gotContentType string
		gotAuth        string
		gotHash        string
		gotBody        []byte
	)

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotMethod = r.Method
		gotPath = r.URL.Path
		gotContentType = r.Header.Get("Content-Type")
		gotAuth = r.Header.Get("Authorization")
		gotHash = r.Header.Get("X-Amz-Content-Sha256")
		gotBody, _ = io.ReadAll(r.Body)
		if r.Method == http.MethodDelete {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	t.Setenv("MINIO_ENDPOINT", srv.URL)
	t.Setenv("MINIO_ACCESS_KEY", "testaccess")
	t.Setenv("MINIO_SECRET_KEY", "testsecret")
	t.Setenv("MINIO_BUCKET", "space-pirates-arena")
	t.Setenv("MINIO_PUBLIC_URL", "https://s3.streetcode101.com/space-pirates-arena")
	t.Setenv("MINIO_REGION", "us-east-1")

	cfg, ok := loadMinIOConfig()
	if !ok {
		t.Fatal("expected loadMinIOConfig to return ok=true")
	}

	payload := []byte{0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4}
	pubURL, err := cfg.putObject(context.Background(), "portraits/vexara_a1b2c3.png", "image/png", payload)
	if err != nil {
		t.Fatalf("putObject failed: %v", err)
	}
	wantURL := "https://s3.streetcode101.com/space-pirates-arena/portraits/vexara_a1b2c3.png"
	if pubURL != wantURL {
		t.Fatalf("expected public URL %q, got %q", wantURL, pubURL)
	}
	if gotMethod != http.MethodPut || gotPath != "/space-pirates-arena/portraits/vexara_a1b2c3.png" {
		t.Fatalf("unexpected PUT target: %s %s", gotMethod, gotPath)
	}
	if gotContentType != "image/png" {
		t.Fatalf("expected image/png, got %q", gotContentType)
	}
	if !strings.HasPrefix(gotAuth, "AWS4-HMAC-SHA256 Credential=testaccess/") ||
		!strings.Contains(gotAuth, "SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=") {
		t.Fatalf("unexpected Authorization header: %q", gotAuth)
	}
	if gotHash != sha256Hex(payload) {
		t.Fatalf("payload sha256 mismatch: got %q want %q", gotHash, sha256Hex(payload))
	}
	if len(gotBody) != len(payload) {
		t.Fatalf("body length mismatch: got %d want %d", len(gotBody), len(payload))
	}

	// Verify reverse key extraction and DELETE
	key, ok := cfg.extractObjectKey(pubURL)
	if !ok || key != "portraits/vexara_a1b2c3.png" {
		t.Fatalf("extractObjectKey failed: ok=%v key=%q", ok, key)
	}
	if _, bad := cfg.extractObjectKey("https://other.example.com/portraits/x.png"); bad {
		t.Fatal("expected foreign URL to be rejected by extractObjectKey")
	}
	if err := cfg.deleteObject(context.Background(), key); err != nil {
		t.Fatalf("deleteObject failed: %v", err)
	}
	if gotMethod != http.MethodDelete || gotPath != "/space-pirates-arena/portraits/vexara_a1b2c3.png" {
		t.Fatalf("unexpected DELETE target: %s %s", gotMethod, gotPath)
	}
	if gotHash != emptySHA256Hex {
		t.Fatalf("expected empty sha256 on DELETE, got %q", gotHash)
	}
}

func TestOptimizeNarrativeAudio(t *testing.T) {
	wav := buildMinimalWAV(44100, 1, 16, 2) // ~176 KB raw PCM

	// 1. preserveFormat=true must skip transcoding
	out, ext, mime, ok := optimizeNarrativeAudio(context.Background(), "voice", ".wav", wav, true)
	if ok || ext != ".wav" || mime != "audio/wav" || len(out) != len(wav) {
		t.Fatalf("expected preserveFormat=true to bypass transcode, got ok=%v ext=%q mime=%q len=%d", ok, ext, mime, len(out))
	}

	// 2. Already-Opus input must skip double-compression
	opus := buildMinimalOpusOgg(96000, 0)
	out, ext, mime, ok = optimizeNarrativeAudio(context.Background(), "music", ".ogg", opus, false)
	if ok || ext != ".ogg" || mime != "audio/ogg" || len(out) != len(opus) {
		t.Fatalf("expected existing Opus stream to bypass transcode, got ok=%v ext=%q mime=%q", ok, ext, mime)
	}

	// 3. Env toggle NARRATIVE_AUDIO_TRANSCODE=false must disable transcoding
	t.Setenv("NARRATIVE_AUDIO_TRANSCODE", "false")
	_, ext, _, ok = optimizeNarrativeAudio(context.Background(), "voice", ".wav", wav, false)
	if ok || ext != ".wav" {
		t.Fatalf("expected NARRATIVE_AUDIO_TRANSCODE=false to bypass transcode, got ok=%v ext=%q", ok, ext)
	}

	// 4. Live ffmpeg transcode when ffmpeg is installed
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("ffmpeg not installed; skipping live transcode check")
	}
	t.Setenv("NARRATIVE_AUDIO_TRANSCODE", "true")
	out, ext, mime, ok = optimizeNarrativeAudio(context.Background(), "voice", ".wav", wav, false)
	if !ok || ext != ".ogg" || mime != "audio/ogg" {
		t.Fatalf("expected WAV voice to transcode to .ogg Opus, got ok=%v ext=%q mime=%q", ok, ext, mime)
	}
	if !isOggOpus(out) {
		t.Fatal("expected transcoded output to contain valid Ogg Opus header")
	}
	if len(out) >= len(wav) {
		t.Fatalf("expected transcoded output (%d B) to be smaller than WAV (%d B)", len(out), len(wav))
	}
	dur := extractAudioDurationMs(ext, out)
	if dur == nil || *dur < 1800 || *dur > 2200 {
		t.Fatalf("expected ~2000ms extracted Opus duration, got %v", dur)
	}
}

func TestGetPublicBgmTracksHandlerCached(t *testing.T) {
	// Reject non-GET methods
	reqBad := httptest.NewRequest(http.MethodPost, "/api/arena/sp/bgm-tracks", nil)
	recBad := httptest.NewRecorder()
	GetPublicBgmTracksHandler(recBad, reqBad)
	if recBad.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405 Method Not Allowed for POST, got %d", recBad.Code)
	}

	// Prime cache directly and verify GET serves cached payload without touching DB
	publicBgmCacheMu.Lock()
	publicBgmCacheLoaded = true
	publicBgmCacheTracks = []models.NarrativeAsset{
		{
			ID:       7,
			Category: "music",
			Label:    "Nebula Drift",
			Slug:     "music_nebula_drift_a1b2c3",
			FilePath: "https://s3.streetcode101.com/space-pirates-arena/music/nebula_drift_a1b2c3.ogg",
			MimeType: "audio/ogg",
		},
	}
	publicBgmCacheMu.Unlock()
	t.Cleanup(invalidatePublicBgmCache)

	req := httptest.NewRequest(http.MethodGet, "/api/arena/sp/bgm-tracks", nil)
	rec := httptest.NewRecorder()
	GetPublicBgmTracksHandler(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 OK, got %d", rec.Code)
	}
	if !strings.Contains(rec.Header().Get("Cache-Control"), "max-age=60") {
		t.Fatalf("expected Cache-Control max-age=60, got %q", rec.Header().Get("Cache-Control"))
	}
	var body struct {
		Tracks []models.NarrativeAsset `json:"tracks"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("invalid json response: %v", err)
	}
	if len(body.Tracks) != 1 || body.Tracks[0].Label != "Nebula Drift" {
		t.Fatalf("unexpected cached tracks: %+v", body.Tracks)
	}

	// Verify invalidation clears cache state
	invalidatePublicBgmCache()
	publicBgmCacheMu.RLock()
	stillLoaded := publicBgmCacheLoaded
	publicBgmCacheMu.RUnlock()
	if stillLoaded {
		t.Fatal("expected invalidatePublicBgmCache to mark cache unloaded")
	}
}

func TestSfxCategoryAndPublicSfxBankCached(t *testing.T) {
	wav := buildMinimalWAV(44100, 1, 16, 1)
	if mime, err := validateNarrativeFileMagic("sfx", ".wav", wav); err != nil || mime != "audio/wav" {
		t.Fatalf("expected valid WAV sfx, got mime=%q err=%v", mime, err)
	}
	if !isValidSfxCueKey("ui.click") || !isValidSfxCueKey("combat.explode.capital") {
		t.Fatal("expected valid ui.* and combat.* cue keys")
	}
	if isValidSfxCueKey("invalid.key") || isValidSfxCueKey("UI.CLICK") {
		t.Fatal("expected invalid cue keys to be rejected")
	}

	publicSfxCacheMu.Lock()
	publicSfxCacheLoaded = true
	publicSfxCacheBindings = []models.SfxCueBinding{
		{
			CueKey:      "combat.laser",
			AssetID:     42,
			FilePath:    "https://s3.streetcode101.com/space-pirates-arena/sfx/laser_01.ogg",
			Gain:        0.9,
			PitchJitter: 0.06,
		},
	}
	publicSfxCacheMu.Unlock()
	t.Cleanup(invalidatePublicSfxCache)

	req := httptest.NewRequest(http.MethodGet, "/api/arena/sp/sfx-bank", nil)
	rec := httptest.NewRecorder()
	GetPublicSfxBankHandler(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 OK, got %d", rec.Code)
	}
	var body struct {
		Bindings []models.SfxCueBinding `json:"bindings"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("invalid json response: %v", err)
	}
	if len(body.Bindings) != 1 || body.Bindings[0].CueKey != "combat.laser" {
		t.Fatalf("unexpected cached SFX bindings: %+v", body.Bindings)
	}
}
