#!/usr/bin/env bash
# ============================================================================
# Space Pirate's Arena — Raspberry Pi Section 1 Update Script (Non-Destructive)
#
# Applies Section 1 (Viewport & Geometry):
#   - 009_widescreen_arena_maps.sql (3200x1800 widescreen maps/rulesets + rescaled placements)
#   - 010_map_seat_anchors.sql      (per-map arbitrary base/flagship seat anchors table)
#   - Rebuilds Go backend with updated FlatBuffers schema (anchor_pos) & runs tests
#   - Restarts systemd service & verifies health
#
# Usage on the Raspberry Pi:
#   ./scripts/update_pi.sh           # git pull + migrate (009, 010) + test + build + restart
#   ./scripts/update_pi.sh --no-pull # skip git pull if you already pulled
#
# Preserves all existing players, maps, blueprints, rulesets, and loadouts.
# ============================================================================
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND_DIR="${REPO_ROOT}/backend"
ENV_FILE="${BACKEND_DIR}/.env"
SERVICE_NAME="${SERVICE_NAME:-space-pirates-arena}"
DO_PULL=1

for arg in "$@"; do
  case "$arg" in
    --no-pull) DO_PULL=0 ;;
    *)
      echo "Unknown option: $arg"
      echo "Usage: $0 [--no-pull]"
      exit 1
      ;;
  esac
done

cd "${REPO_ROOT}"

if [[ "${DO_PULL}" -eq 1 ]]; then
  echo "🔄 [1/5] Pulling latest changes from Git..."
  git pull --ff-only
else
  echo "⏭️  [1/5] Skipping git pull (--no-pull)."
fi

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "❌ Missing ${ENV_FILE}. Copy backend/.env.example and configure DATABASE_URL first."
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "${ENV_FILE}"
set +a

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "❌ DATABASE_URL is not set in ${ENV_FILE}."
  exit 1
fi

echo "📐 [2/5] Applying Section 1 migrations (009 widescreen maps + 010 map_seat_anchors)..."
psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -f "${BACKEND_DIR}/migrations/009_widescreen_arena_maps.sql"
psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -f "${BACKEND_DIR}/migrations/010_map_seat_anchors.sql"

echo "🔍 Verifying Section 1 DB state (arena map dimensions & map_seat_anchors table)..."
psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -c "SELECT map_id, map_name, width, height FROM public.maps WHERE map_type = 'arena' ORDER BY map_id;"
psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -c "SELECT COUNT(*) AS seat_anchor_rows FROM public.map_seat_anchors;"

echo "🧪 [3/5] Running Go tests & compiling backend/server..."
cd "${BACKEND_DIR}"
go test ./...
go build -o "${BACKEND_DIR}/server" ./cmd/server

echo "🚀 [4/5] Restarting systemd service '${SERVICE_NAME}'..."
sudo systemctl restart "${SERVICE_NAME}"
sleep 1
sudo systemctl is-active --quiet "${SERVICE_NAME}"

echo "🩺 [5/5] Verifying server logs & live endpoint..."
journalctl -u "${SERVICE_NAME}" -n 15 --no-pager
echo ""
if curl -fsS http://127.0.0.1:8080/api/arena/sp/config >/dev/null; then
  echo "✅ Space Pirate's Arena Pi server updated for Section 1 and healthy on :8080!"
else
  echo "⚠️  Service restarted, but /api/arena/sp/config did not respond yet. Check: journalctl -u ${SERVICE_NAME} -f"
  exit 1
fi
