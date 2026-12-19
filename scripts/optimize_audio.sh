#!/usr/bin/env bash
# Batch-transcode local BGM or voice audio into loudness-normalized Ogg Opus
# before uploading to MinIO / Narrative Assets (keeps Pi CPU free during bulk imports).
#
# Usage:
#   ./scripts/optimize_audio.sh music <input_file_or_dir> [output_dir]
#   ./scripts/optimize_audio.sh voice <input_file_or_dir> [output_dir]

set -euo pipefail

if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "Error: ffmpeg is required (install via apt/brew/pacman)." >&2
  exit 1
fi

MODE="${1:-}"
INPUT="${2:-}"
OUT_DIR="${3:-}"

if [[ "$MODE" != "music" && "$MODE" != "voice" ]] || [[ -z "$INPUT" ]]; then
  echo "Usage: $0 <music|voice> <input_file_or_dir> [output_dir]" >&2
  exit 1
fi

if [[ ! -e "$INPUT" ]]; then
  echo "Error: input path not found: $INPUT" >&2
  exit 1
fi

if [[ -z "$OUT_DIR" ]]; then
  if [[ -d "$INPUT" ]]; then
    OUT_DIR="${INPUT%/}/opus_output"
  else
    OUT_DIR="$(dirname "$INPUT")/opus_output"
  fi
fi
mkdir -p "$OUT_DIR"

TOTAL_IN=0
TOTAL_OUT=0
COUNT=0

convert_one() {
  local src="$1"
  local base stem dst in_bytes out_bytes pct
  base="$(basename "$src")"
  stem="${base%.*}"
  dst="${OUT_DIR%/}/${stem}.ogg"

  if [[ "$MODE" == "voice" ]]; then
    ffmpeg -y -v error -i "$src" \
      -vn -map_metadata -1 -ac 1 \
      -af "loudnorm=I=-16:TP=-1.5:LRA=11" \
      -c:a libopus -b:a 40k -vbr on -compression_level 8 -application voip \
      -f ogg "$dst"
  else
    ffmpeg -y -v error -i "$src" \
      -vn -map_metadata -1 \
      -af "loudnorm=I=-14:TP=-1.5:LRA=11" \
      -c:a libopus -b:a 96k -vbr on -compression_level 8 -application audio \
      -f ogg "$dst"
  fi

  in_bytes=$(stat -c%s "$src" 2>/dev/null || stat -f%z "$src")
  out_bytes=$(stat -c%s "$dst" 2>/dev/null || stat -f%z "$dst")
  TOTAL_IN=$((TOTAL_IN + in_bytes))
  TOTAL_OUT=$((TOTAL_OUT + out_bytes))
  COUNT=$((COUNT + 1))

  pct=0
  if (( in_bytes > 0 )); then
    pct=$(( (in_bytes - out_bytes) * 100 / in_bytes ))
  fi
  printf "[%s] %s -> %s  (%d KB -> %d KB, -%d%%)\n" \
    "$MODE" "$base" "$(basename "$dst")" "$((in_bytes / 1024))" "$((out_bytes / 1024))" "$pct"
}

if [[ -f "$INPUT" ]]; then
  convert_one "$INPUT"
else
  shopt -s nullglob nocaseglob
  for f in "$INPUT"/*.mp3 "$INPUT"/*.wav "$INPUT"/*.flac "$INPUT"/*.m4a "$INPUT"/*.ogg; do
    [[ -f "$f" ]] || continue
    convert_one "$f"
  done
fi

if (( COUNT == 0 )); then
  echo "No matching audio files found in: $INPUT"
  exit 0
fi

TOTAL_PCT=0
if (( TOTAL_IN > 0 )); then
  TOTAL_PCT=$(( (TOTAL_IN - TOTAL_OUT) * 100 / TOTAL_IN ))
fi
printf "\nDone: %d file(s) -> %s  (%d KB -> %d KB, -%d%% total)\n" \
  "$COUNT" "$OUT_DIR" "$((TOTAL_IN / 1024))" "$((TOTAL_OUT / 1024))" "$TOTAL_PCT"
