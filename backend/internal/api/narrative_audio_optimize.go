package api

import (
	"bytes"
	"context"
	"log"
	"os"
	"os/exec"
	"strings"
	"time"
)

const audioTranscodeTimeout = 45 * time.Second

// Limit concurrent ffmpeg transcodes to 1 worker so admin uploads never contend
// with the 60Hz game loop or saturate Raspberry Pi CPU cores.
var audioTranscodeSem = make(chan struct{}, 1)

func isAudioTranscodeEnabled() bool {
	v := strings.ToLower(strings.TrimSpace(os.Getenv("NARRATIVE_AUDIO_TRANSCODE")))
	return v != "false" && v != "0" && v != "off"
}

// isOggOpus reports whether data begins with an Ogg container carrying an OpusHead packet.
func isOggOpus(data []byte) bool {
	if len(data) < 36 || !bytes.HasPrefix(data, []byte("OggS")) {
		return false
	}
	limit := len(data)
	if limit > 256 {
		limit = 256
	}
	return bytes.Contains(data[:limit], []byte("OpusHead"))
}

// optimizeNarrativeAudio opportunistically transcodes uploaded music/voice clips to
// loudness-normalized Ogg Opus via ffmpeg. Falls back cleanly to the original bytes
// whenever disabled, already Opus, ffmpeg is unavailable, or the output is not smaller.
func optimizeNarrativeAudio(
	ctx context.Context,
	category, ext string,
	data []byte,
	preserveFormat bool,
) ([]byte, string, string, bool) {
	origMime := mimeForNarrativeExt(ext)
	if category != "music" && category != "voice" && category != "sfx" {
		return data, ext, origMime, false
	}
	if preserveFormat || !isAudioTranscodeEnabled() || isOggOpus(data) {
		return data, ext, origMime, false
	}

	ffmpegPath, err := exec.LookPath("ffmpeg")
	if err != nil {
		return data, ext, origMime, false
	}

	select {
	case audioTranscodeSem <- struct{}{}:
		defer func() { <-audioTranscodeSem }()
	case <-ctx.Done():
		return data, ext, origMime, false
	}

	inFile, err := os.CreateTemp("", "spa-audio-in-*"+ext)
	if err != nil {
		return data, ext, origMime, false
	}
	inPath := inFile.Name()
	defer os.Remove(inPath)

	if _, err := inFile.Write(data); err != nil {
		_ = inFile.Close()
		return data, ext, origMime, false
	}
	if err := inFile.Close(); err != nil {
		return data, ext, origMime, false
	}

	outFile, err := os.CreateTemp("", "spa-audio-out-*.ogg")
	if err != nil {
		return data, ext, origMime, false
	}
	outPath := outFile.Name()
	_ = outFile.Close()
	defer os.Remove(outPath)

	tCtx, cancel := context.WithTimeout(ctx, audioTranscodeTimeout)
	defer cancel()

	var args []string
	switch category {
	case "sfx":
		// Short <1s SFX: skip loudnorm so crisp attack transients stay punchy
		args = []string{
			"-y", "-v", "error", "-threads", "1",
			"-i", inPath,
			"-vn", "-map_metadata", "-1",
			"-ac", "1",
			"-c:a", "libopus", "-b:a", "48k",
			"-vbr", "on", "-compression_level", "8", "-application", "audio",
			"-f", "ogg", outPath,
		}
	case "voice":
		args = []string{
			"-y", "-v", "error", "-threads", "1",
			"-i", inPath,
			"-vn", "-map_metadata", "-1",
			"-ac", "1",
			"-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
			"-c:a", "libopus", "-b:a", "40k",
			"-vbr", "on", "-compression_level", "8", "-application", "voip",
			"-f", "ogg", outPath,
		}
	default:
		args = []string{
			"-y", "-v", "error", "-threads", "1",
			"-i", inPath,
			"-vn", "-map_metadata", "-1",
			"-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
			"-c:a", "libopus", "-b:a", "96k",
			"-vbr", "on", "-compression_level", "8", "-application", "audio",
			"-f", "ogg", outPath,
		}
	}

	var stderr bytes.Buffer
	cmd := exec.CommandContext(tCtx, ffmpegPath, args...)
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		log.Printf("[AUDIO OPTIMIZE] ffmpeg skipped (%s, %s): %v (%s)", category, ext, err, strings.TrimSpace(stderr.String()))
		return data, ext, origMime, false
	}

	outBytes, err := os.ReadFile(outPath)
	if err != nil || !isOggOpus(outBytes) || len(outBytes) >= len(data) {
		return data, ext, origMime, false
	}

	return outBytes, ".ogg", "audio/ogg", true
}
