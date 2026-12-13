#!/usr/bin/env bash
# ============================================================================
# Space Pirate's Arena — Image Delivery & Cloudflare Cache Timing Diagnostic
#
# Fetches a MinIO image URL twice in a row to compare cold vs. warm timing,
# Cloudflare cache status (HIT / MISS / DYNAMIC), headers, and payload size.
#
# Usage:
#   bash scripts/image_upload_diag.sh
#   bash scripts/image_upload_diag.sh https://s3.streetcode101.com/space-pirates-arena/portraits/my_file.png
# ============================================================================
set -euo pipefail

URL="${1:-https://s3.streetcode101.com/space-pirates-arena/portraits/neutral_886355.png}"

echo "Target URL: $URL"
echo ""

for run in 1 2; do
  echo "=== Run #${run} ==="
  curl -sS -o /dev/null -D - \
    -w "connect=%{time_connect}s tls=%{time_appconnect}s ttfb=%{time_starttransfer}s total=%{time_total}s size=%{size_download}B speed=%{speed_download}B/s\n" \
    "$URL" \
    | grep -iE "^HTTP/|cf-cache-status:|cache-control:|content-type:|content-length:|age:|connect="
  echo ""
done
