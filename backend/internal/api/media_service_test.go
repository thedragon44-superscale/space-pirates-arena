package api

import (
	"bytes"
	"context"
	"encoding/binary"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestEnableCORSAllowsPatchAndPut(t *testing.T) {
	t.Setenv("CORS_ALLOW_ORIGINS", "")
	rec := httptest.NewRecorder()
	enableCORS(rec)

	methods := rec.Header().Get("Access-Control-Allow-Methods")
	if !strings.Contains(methods, "PATCH") || !strings.Contains(methods, "PUT") {
		t.Fatalf("expected CORS methods to include PATCH and PUT, got %q", methods)
	}
	if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "*" {
		t.Fatalf("expected default origin *, got %q", got)
	}
}

func TestEnableCORSForRequestAllowlist(t *testing.T) {
	t.Setenv("CORS_ALLOW_ORIGINS", "https://arena.example.com, http://localhost:5173")

	reqAllowed := httptest.NewRequest(http.MethodOptions, "/api/profile/me", nil)
	reqAllowed.Header.Set("Origin", "http://localhost:5173")
	recAllowed := httptest.NewRecorder()
	enableCORSForRequest(recAllowed, reqAllowed)
	if got := recAllowed.Header().Get("Access-Control-Allow-Origin"); got != "http://localhost:5173" {
		t.Fatalf("expected matching origin echoed, got %q", got)
	}

	reqBlocked := httptest.NewRequest(http.MethodOptions, "/api/profile/me", nil)
	reqBlocked.Header.Set("Origin", "https://evil.example.com")
	recBlocked := httptest.NewRecorder()
	enableCORSForRequest(recBlocked, reqBlocked)
	if got := recBlocked.Header().Get("Access-Control-Allow-Origin"); got != "" {
		t.Fatalf("expected non-matching origin omitted, got %q", got)
	}
}

func TestRateLimiterEnforcesAndRefills(t *testing.T) {
	rl := NewRateLimiter(1.0, 2)
	t0 := time.Now()
	if !rl.allowAt("k1", t0) {
		t.Fatal("1st request should pass")
	}
	if !rl.allowAt("k1", t0) {
		t.Fatal("2nd burst request should pass")
	}
	if rl.allowAt("k1", t0) {
		t.Fatal("3rd request in same instant should be rate limited")
	}
	if !rl.allowAt("k2", t0) {
		t.Fatal("different key should have independent bucket")
	}
	if !rl.allowAt("k1", t0.Add(1100*time.Millisecond)) {
		t.Fatal("request after refill window should pass")
	}
}

func TestSanitizeUserImage_JPEGStripsEXIF(t *testing.T) {
	t.Setenv("USER_IMAGE_CWEBP", "false")
	img := image.NewRGBA(image.Rect(0, 0, 16, 16))
	for y := 0; y < 16; y++ {
		for x := 0; x < 16; x++ {
			img.Set(x, y, color.RGBA{R: 120, G: 200, B: 255, A: 255})
		}
	}
	var jpgBuf bytes.Buffer
	if err := jpeg.Encode(&jpgBuf, img, &jpeg.Options{Quality: 90}); err != nil {
		t.Fatalf("jpeg encode failed: %v", err)
	}
	raw := jpgBuf.Bytes()

	// Inject a synthetic APP1 Exif GPS payload right after SOI (0xFF 0xD8).
	exifPayload := []byte("Exif\x00\x00SECRET_GPS_COORDS_37.7749N")
	var withExif bytes.Buffer
	withExif.Write(raw[:2])
	withExif.Write([]byte{0xFF, 0xE1})
	var segLen [2]byte
	binary.BigEndian.PutUint16(segLen[:], uint16(len(exifPayload)+2))
	withExif.Write(segLen[:])
	withExif.Write(exifPayload)
	withExif.Write(raw[2:])

	clean, ext, mime, w, h, err := SanitizeUserImage(context.Background(), withExif.Bytes(), maxUserImageBytes)
	if err != nil {
		t.Fatalf("SanitizeUserImage failed: %v", err)
	}
	if ext != ".jpg" || mime != "image/jpeg" || w != 16 || h != 16 {
		t.Fatalf("unexpected metadata: ext=%s mime=%s w=%d h=%d", ext, mime, w, h)
	}
	if bytes.Contains(clean, []byte("SECRET_GPS_COORDS")) || bytes.Contains(clean, []byte("Exif")) {
		t.Fatal("expected EXIF payload to be stripped from re-encoded JPEG")
	}
}

func TestSanitizeUserImage_WebPStripsEXIFAndXMP(t *testing.T) {
	// Build a minimal valid WebP container with VP8X + VP8L + EXIF + XMP chunks.
	var body bytes.Buffer
	vp8x := make([]byte, 10)
	vp8x[0] = 0x08 | 0x04 // EXIF + XMP flags set
	// canvas width-1 = 31 (32px), height-1 = 31 (32px)
	vp8x[4] = 31
	vp8x[7] = 31
	writeRIFFChunk(&body, "VP8X", vp8x)

	vp8l := []byte{0x2F, 0x1F, 0x00, 0x00, 0x00, 0x00}
	writeRIFFChunk(&body, "VP8L", vp8l)
	writeRIFFChunk(&body, "EXIF", []byte("SENSITIVE_EXIF_DATA"))
	writeRIFFChunk(&body, "XMP ", []byte("<x:xmpmeta>SECRET_XMP</x:xmpmeta>"))

	var webp bytes.Buffer
	webp.WriteString("RIFF")
	var riffSize [4]byte
	binary.LittleEndian.PutUint32(riffSize[:], uint32(4+body.Len()))
	webp.Write(riffSize[:])
	webp.WriteString("WEBP")
	webp.Write(body.Bytes())

	clean, ext, mime, w, h, err := SanitizeUserImage(context.Background(), webp.Bytes(), maxUserImageBytes)
	if err != nil {
		t.Fatalf("SanitizeUserImage WebP failed: %v", err)
	}
	if ext != ".webp" || mime != "image/webp" || w != 32 || h != 32 {
		t.Fatalf("unexpected WebP result: ext=%s mime=%s w=%d h=%d", ext, mime, w, h)
	}
	if bytes.Contains(clean, []byte("SENSITIVE_EXIF_DATA")) || bytes.Contains(clean, []byte("SECRET_XMP")) {
		t.Fatal("expected EXIF and XMP chunks to be stripped from WebP")
	}
	// Verify VP8X EXIF/XMP flags were cleared (VP8X payload starts at byte 20)
	if clean[20]&(0x08|0x04) != 0 {
		t.Fatalf("expected VP8X EXIF/XMP flags cleared, got 0x%02x", clean[20])
	}
	// Verify RIFF size matches actual byte length - 8
	declared := int(binary.LittleEndian.Uint32(clean[4:8]))
	if declared != len(clean)-8 {
		t.Fatalf("RIFF size mismatch: declared=%d actual=%d", declared, len(clean)-8)
	}
}

func TestSanitizeUserImage_RejectsPixelBombAndOversize(t *testing.T) {
	// Craft a valid PNG IHDR claiming 10000x10000 = 100MP (exceeds 25MP cap)
	img := image.NewRGBA(image.Rect(0, 0, 2, 2))
	var pngBuf bytes.Buffer
	if err := png.Encode(&pngBuf, img); err != nil {
		t.Fatalf("png encode failed: %v", err)
	}
	bomb := append([]byte(nil), pngBuf.Bytes()...)
	// PNG IHDR width is at bytes 16..19, height at 20..23
	binary.BigEndian.PutUint32(bomb[16:20], 10000)
	binary.BigEndian.PutUint32(bomb[20:24], 10000)

	if _, _, _, _, _, err := SanitizeUserImage(context.Background(), bomb, maxUserImageBytes); err == nil {
		t.Fatal("expected pixel-bomb PNG to be rejected")
	}

	if _, _, _, _, _, err := SanitizeUserImage(context.Background(), pngBuf.Bytes(), 16); err == nil {
		t.Fatal("expected oversized payload to be rejected")
	}
}
