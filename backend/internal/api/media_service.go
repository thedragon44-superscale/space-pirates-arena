package api

import (
	"bytes"
	"context"
	"encoding/binary"
	"errors"
	"fmt"
	"image"
	"image/jpeg"
	"image/png"
	"io"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

const (
	maxUserImageBytes     = 5 * 1024 * 1024  // 5 MB per CLI_HANDOFF.md
	maxUserThumbnailBytes = 512 * 1024       // 512 KB (matches narrative thumbnails)
	maxUserImagePixels    = 25_000_000       // 25 MP pixel-bomb guard
	userImageEncodeQual   = 85               // WebP/JPEG re-encode quality
	cwebpTranscodeTimeout = 15 * time.Second // Bounded cwebp timeout
)

// Limit concurrent server-side cwebp invocations to 1 so user uploads never contend
// with the 60Hz game loop or saturate Raspberry Pi CPU cores.
var userImageTranscodeSem = make(chan struct{}, 1)

// UserMediaKind scopes user-uploaded images into isolated MinIO/local subdirectories
// while sharing the exact same storage backend and URL resolver as narrative assets.
type UserMediaKind string

const (
	UserMediaAvatar     UserMediaKind = "avatar"
	UserMediaSocialPost UserMediaKind = "social_post"
)

func (k UserMediaKind) subDir() (string, bool) {
	switch k {
	case UserMediaAvatar:
		return "avatars", true
	case UserMediaSocialPost:
		return "social", true
	default:
		return "", false
	}
}

// StoredMediaResult describes a sanitized & stored user image plus its optional thumbnail.
type StoredMediaResult struct {
	FilePath      string `json:"filePath"`
	ThumbnailPath string `json:"thumbnailPath,omitempty"`
	MimeType      string `json:"mimeType"`
	FileSizeBytes int64  `json:"fileSizeBytes"`
	Width         int    `json:"width"`
	Height        int    `json:"height"`
}

func isServerCwebpEnabled() bool {
	v := strings.ToLower(strings.TrimSpace(os.Getenv("USER_IMAGE_CWEBP")))
	return v != "false" && v != "0" && v != "off"
}

func sniffImageFormat(data []byte) string {
	if len(data) >= 12 && bytes.HasPrefix(data, []byte("RIFF")) && bytes.Equal(data[8:12], []byte("WEBP")) {
		return "webp"
	}
	if len(data) >= 8 && bytes.HasPrefix(data, []byte{0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a}) {
		return "png"
	}
	if len(data) >= 3 && data[0] == 0xFF && data[1] == 0xD8 && data[2] == 0xFF {
		return "jpeg"
	}
	return ""
}

// parseAndStripWebP validates WebP RIFF framing, enforces the 25MP pixel-bomb limit,
// and strips EXIF/XMP/unknown metadata chunks while keeping VP8/VP8L/VP8X/ALPH/ICCP intact.
func parseAndStripWebP(data []byte) ([]byte, int, int, error) {
	if len(data) < 20 || !bytes.HasPrefix(data, []byte("RIFF")) || !bytes.Equal(data[8:12], []byte("WEBP")) {
		return nil, 0, 0, errors.New("invalid WebP header")
	}

	riffPayloadSize := int(binary.LittleEndian.Uint32(data[4:8]))
	endLimit := 8 + riffPayloadSize
	if endLimit > len(data) || endLimit < 12 {
		return nil, 0, 0, errors.New("truncated WebP container")
	}

	var (
		width  int
		height int
		outBuf bytes.Buffer
	)
	// Reserve 12-byte RIFF/WEBP header; size will be patched at the end.
	outBuf.Write([]byte("RIFF\x00\x00\x00\x00WEBP"))

	offset := 12
	hasImageChunk := false
	for offset+8 <= endLimit {
		chunkID := string(data[offset : offset+4])
		chunkSize := int(binary.LittleEndian.Uint32(data[offset+4 : offset+8]))
		payloadStart := offset + 8
		payloadEnd := payloadStart + chunkSize
		if chunkSize < 0 || payloadEnd > endLimit {
			return nil, 0, 0, errors.New("corrupt WebP chunk bounds")
		}
		payload := data[payloadStart:payloadEnd]

		switch chunkID {
		case "EXIF", "XMP ":
			// Strip all EXIF/GPS/XMP metadata chunks.
		case "VP8X":
			if len(payload) < 10 {
				return nil, 0, 0, errors.New("corrupt VP8X chunk")
			}
			width = 1 + int(payload[4]) | (int(payload[5]) << 8) | (int(payload[6]) << 16)
			height = 1 + int(payload[7]) | (int(payload[8]) << 8) | (int(payload[9]) << 16)
			// Clear EXIF (bit 3 = 0x08) and XMP (bit 2 = 0x04) feature flags.
			cleanPayload := make([]byte, len(payload))
			copy(cleanPayload, payload)
			cleanPayload[0] &^= (0x08 | 0x04)
			writeRIFFChunk(&outBuf, chunkID, cleanPayload)
		case "VP8 ":
			if len(payload) < 10 {
				return nil, 0, 0, errors.New("corrupt VP8 chunk")
			}
			// Lossy keyframe start code at bytes 3..5: 0x9D 0x01 0x2A
			if payload[3] == 0x9D && payload[4] == 0x01 && payload[5] == 0x2A {
				if width == 0 || height == 0 {
					width = int(binary.LittleEndian.Uint16(payload[6:8]) & 0x3FFF)
					height = int(binary.LittleEndian.Uint16(payload[8:10]) & 0x3FFF)
				}
			}
			hasImageChunk = true
			writeRIFFChunk(&outBuf, chunkID, payload)
		case "VP8L":
			if len(payload) < 5 || payload[0] != 0x2F {
				return nil, 0, 0, errors.New("corrupt VP8L chunk")
			}
			if width == 0 || height == 0 {
				bits := binary.LittleEndian.Uint32(payload[1:5])
				width = int(bits&0x3FFF) + 1
				height = int((bits>>14)&0x3FFF) + 1
			}
			hasImageChunk = true
			writeRIFFChunk(&outBuf, chunkID, payload)
		case "ALPH", "ICCP", "ANIM", "ANMF":
			if chunkID == "ANMF" {
				hasImageChunk = true
			}
			writeRIFFChunk(&outBuf, chunkID, payload)
		default:
			// Drop any unknown/custom metadata chunks.
		}

		// Chunks are padded to even byte boundaries in RIFF.
		offset = payloadEnd
		if chunkSize%2 == 1 {
			offset++
		}
	}

	if !hasImageChunk || width <= 0 || height <= 0 {
		return nil, 0, 0, errors.New("WebP image missing valid frame dimensions")
	}
	if int64(width)*int64(height) > maxUserImagePixels {
		return nil, 0, 0, fmt.Errorf("image dimensions (%dx%d) exceed 25MP safety limit", width, height)
	}

	out := outBuf.Bytes()
	binary.LittleEndian.PutUint32(out[4:8], uint32(len(out)-8))
	return out, width, height, nil
}

func writeRIFFChunk(buf *bytes.Buffer, id string, payload []byte) {
	buf.WriteString(id)
	var sz [4]byte
	binary.LittleEndian.PutUint32(sz[:], uint32(len(payload)))
	buf.Write(sz[:])
	buf.Write(payload)
	if len(payload)%2 == 1 {
		buf.WriteByte(0)
	}
}

// tryCompressWithCwebp opportunistically transcodes already-sanitized PNG/JPEG bytes
// to WebP (quality 85, metadata stripped) when `cwebp` is available on the host.
// Falls back cleanly to the provided bytes if cwebp is absent or output isn't smaller.
func tryCompressWithCwebp(ctx context.Context, ext string, cleanBytes []byte) ([]byte, string, string, bool) {
	if !isServerCwebpEnabled() {
		return cleanBytes, ext, mimeForNarrativeExt(ext), false
	}
	cwebpPath, err := exec.LookPath("cwebp")
	if err != nil {
		return cleanBytes, ext, mimeForNarrativeExt(ext), false
	}

	select {
	case userImageTranscodeSem <- struct{}{}:
		defer func() { <-userImageTranscodeSem }()
	case <-ctx.Done():
		return cleanBytes, ext, mimeForNarrativeExt(ext), false
	}

	inFile, err := os.CreateTemp("", "spa-img-in-*"+ext)
	if err != nil {
		return cleanBytes, ext, mimeForNarrativeExt(ext), false
	}
	inPath := inFile.Name()
	defer os.Remove(inPath)
	if _, err := inFile.Write(cleanBytes); err != nil {
		_ = inFile.Close()
		return cleanBytes, ext, mimeForNarrativeExt(ext), false
	}
	_ = inFile.Close()

	outFile, err := os.CreateTemp("", "spa-img-out-*.webp")
	if err != nil {
		return cleanBytes, ext, mimeForNarrativeExt(ext), false
	}
	outPath := outFile.Name()
	_ = outFile.Close()
	defer os.Remove(outPath)

	tCtx, cancel := context.WithTimeout(ctx, cwebpTranscodeTimeout)
	defer cancel()

	cmd := exec.CommandContext(
		tCtx,
		cwebpPath,
		"-quiet",
		"-q", fmt.Sprintf("%d", userImageEncodeQual),
		"-metadata", "none",
		inPath,
		"-o", outPath,
	)
	if err := cmd.Run(); err != nil {
		return cleanBytes, ext, mimeForNarrativeExt(ext), false
	}

	outBytes, err := os.ReadFile(outPath)
	if err != nil || sniffImageFormat(outBytes) != "webp" || len(outBytes) >= len(cleanBytes) {
		return cleanBytes, ext, mimeForNarrativeExt(ext), false
	}
	return outBytes, ".webp", "image/webp", true
}

// SanitizeUserImage validates size, magic bytes, and pixel-bomb bounds, strips all EXIF/GPS/XMP
// metadata, and opportunistically compresses non-WebP uploads to WebP when cwebp is available.
func SanitizeUserImage(ctx context.Context, raw []byte, maxBytes int) ([]byte, string, string, int, int, error) {
	if len(raw) < 12 {
		return nil, "", "", 0, 0, errors.New("image file is empty or too small")
	}
	if maxBytes > 0 && len(raw) > maxBytes {
		return nil, "", "", 0, 0, fmt.Errorf("image exceeds maximum allowed size (%d bytes)", maxBytes)
	}

	format := sniffImageFormat(raw)
	switch format {
	case "webp":
		clean, w, h, err := parseAndStripWebP(raw)
		if err != nil {
			return nil, "", "", 0, 0, err
		}
		return clean, ".webp", "image/webp", w, h, nil

	case "png", "jpeg":
		cfg, _, err := image.DecodeConfig(bytes.NewReader(raw))
		if err != nil {
			return nil, "", "", 0, 0, fmt.Errorf("invalid %s image header: %w", format, err)
		}
		if cfg.Width <= 0 || cfg.Height <= 0 {
			return nil, "", "", 0, 0, errors.New("image has invalid dimensions")
		}
		if int64(cfg.Width)*int64(cfg.Height) > maxUserImagePixels {
			return nil, "", "", 0, 0, fmt.Errorf("image dimensions (%dx%d) exceed 25MP safety limit", cfg.Width, cfg.Height)
		}

		decoded, _, err := image.Decode(bytes.NewReader(raw))
		if err != nil {
			return nil, "", "", 0, 0, fmt.Errorf("failed to decode %s image: %w", format, err)
		}

		// Re-encoding via Go stdlib guarantees 100% of EXIF, GPS, IPTC, XMP, and comments are stripped.
		var reencoded bytes.Buffer
		var ext string
		if format == "jpeg" {
			if err := jpeg.Encode(&reencoded, decoded, &jpeg.Options{Quality: userImageEncodeQual}); err != nil {
				return nil, "", "", 0, 0, fmt.Errorf("failed to re-encode JPEG: %w", err)
			}
			ext = ".jpg"
		} else {
			enc := png.Encoder{CompressionLevel: png.BestCompression}
			if err := enc.Encode(&reencoded, decoded); err != nil {
				return nil, "", "", 0, 0, fmt.Errorf("failed to re-encode PNG: %w", err)
			}
			ext = ".png"
		}

		cleanBytes := reencoded.Bytes()
		if maxBytes > 0 && len(cleanBytes) > maxBytes {
			return nil, "", "", 0, 0, fmt.Errorf("re-encoded image exceeds maximum allowed size (%d bytes)", maxBytes)
		}

		outBytes, outExt, outMime, _ := tryCompressWithCwebp(ctx, ext, cleanBytes)
		return outBytes, outExt, outMime, cfg.Width, cfg.Height, nil

	default:
		return nil, "", "", 0, 0, errors.New("unsupported image format: only WebP, PNG, and JPEG are allowed")
	}
}

// StoreUserImageFromMultipart validates, strips metadata from, and stores a user image
// (and optional 256px client-generated thumbnail) through the exact same MinIO + local disk
// pipeline used by narrative assets. Returns a rollback cleanup func if DB persistence fails.
func StoreUserImageFromMultipart(
	r *http.Request,
	kind UserMediaKind,
	fileField string,
	thumbField string,
) (*StoredMediaResult, func(), error) {
	subDir, ok := kind.subDir()
	if !ok {
		return nil, nil, errors.New("unsupported user media kind")
	}

	file, header, err := r.FormFile(fileField)
	if err != nil {
		return nil, nil, fmt.Errorf("missing multipart file field %q: %w", fileField, err)
	}
	defer file.Close()

	rawData, err := io.ReadAll(io.LimitReader(file, maxUserImageBytes+1))
	if err != nil {
		return nil, nil, errors.New("failed to read uploaded image")
	}
	if len(rawData) > maxUserImageBytes {
		return nil, nil, fmt.Errorf("image exceeds maximum size limit (%d MB)", maxUserImageBytes/(1024*1024))
	}

	cleanData, ext, mimeType, width, height, err := SanitizeUserImage(r.Context(), rawData, maxUserImageBytes)
	if err != nil {
		return nil, nil, err
	}

	rawStem := strings.TrimSuffix(filepath.Base(header.Filename), filepath.Ext(header.Filename))
	cleanStem := sanitizeRelSegment(rawStem)
	if cleanStem == "" {
		cleanStem = string(kind)
	}
	if len(cleanStem) > 64 {
		cleanStem = cleanStem[:64]
	}
	suffix := randomHexSuffix(6)
	diskFilename := fmt.Sprintf("%s_%s%s", cleanStem, suffix, ext)

	var (
		storedPath string
		thumbPath  string
		cleanups   []func()
	)
	runCleanups := func() {
		for _, fn := range cleanups {
			if fn != nil {
				fn()
			}
		}
	}

	minioCfg, useMinIO := loadMinIOConfig()
	if useMinIO {
		objectKey := subDir + "/" + diskFilename
		pubURL, putErr := minioCfg.putObject(r.Context(), objectKey, mimeType, cleanData)
		if putErr != nil {
			return nil, nil, fmt.Errorf("failed to upload image to MinIO: %w", putErr)
		}
		storedPath = pubURL
		cleanups = append(cleanups, func() {
			_ = minioCfg.deleteObject(context.Background(), objectKey)
		})
	} else {
		rootDir := resolveNarrativeAssetsRoot()
		destDir := filepath.Join(rootDir, subDir)
		if err := os.MkdirAll(destDir, 0o755); err != nil {
			return nil, nil, fmt.Errorf("failed to create media directory: %w", err)
		}
		destPath := filepath.Join(destDir, diskFilename)
		if err := os.WriteFile(destPath, cleanData, 0o644); err != nil {
			return nil, nil, fmt.Errorf("failed to persist uploaded image: %w", err)
		}
		storedPath = fmt.Sprintf("/assets/narrative/%s/%s", subDir, diskFilename)
		cleanups = append(cleanups, func() {
			_ = os.Remove(destPath)
		})
	}

	// Optional client-generated 256px WebP thumbnail (also sanitized server-side)
	if thumbField != "" {
		if tFile, _, tErr := r.FormFile(thumbField); tErr == nil {
			defer tFile.Close()
			tRaw, readErr := io.ReadAll(io.LimitReader(tFile, maxUserThumbnailBytes+1))
			if readErr == nil && len(tRaw) > 0 && len(tRaw) <= maxUserThumbnailBytes {
				if tClean, tExt, tMime, _, _, sErr := SanitizeUserImage(r.Context(), tRaw, maxUserThumbnailBytes); sErr == nil {
					thumbFilename := fmt.Sprintf("%s_%s_thumb%s", cleanStem, suffix, tExt)
					if useMinIO {
						tKey := fmt.Sprintf("thumbnails/%s/%s", subDir, thumbFilename)
						if tURL, pErr := minioCfg.putObject(r.Context(), tKey, tMime, tClean); pErr == nil {
							thumbPath = tURL
							cleanups = append(cleanups, func() {
								_ = minioCfg.deleteObject(context.Background(), tKey)
							})
						}
					} else {
						rootDir := resolveNarrativeAssetsRoot()
						tDir := filepath.Join(rootDir, "thumbnails", subDir)
						if os.MkdirAll(tDir, 0o755) == nil {
							tDest := filepath.Join(tDir, thumbFilename)
							if os.WriteFile(tDest, tClean, 0o644) == nil {
								thumbPath = fmt.Sprintf("/assets/narrative/thumbnails/%s/%s", subDir, thumbFilename)
								cleanups = append(cleanups, func() {
									_ = os.Remove(tDest)
								})
							}
						}
					}
				}
			}
		}
	}

	return &StoredMediaResult{
		FilePath:      storedPath,
		ThumbnailPath: thumbPath,
		MimeType:      mimeType,
		FileSizeBytes: int64(len(cleanData)),
		Width:         width,
		Height:        height,
	}, runCleanups, nil
}

// DeleteStoredMediaAsync removes an uploaded image and its optional thumbnail from MinIO
// or local disk in a bounded background goroutine so HTTP responses never block on S3 DELETE.
func DeleteStoredMediaAsync(filePath, thumbnailPath string) {
	filePath = strings.TrimSpace(filePath)
	thumbnailPath = strings.TrimSpace(thumbnailPath)
	if filePath == "" && thumbnailPath == "" {
		return
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		if filePath != "" {
			deleteNarrativeStoredPath(ctx, filePath)
		}
		if thumbnailPath != "" && thumbnailPath != filePath {
			deleteNarrativeStoredPath(ctx, thumbnailPath)
		}
		if ctx.Err() != nil {
			log.Printf("[MEDIA CLEANUP] timed out deleting media (%s): %v", filePath, ctx.Err())
		}
	}()
}
