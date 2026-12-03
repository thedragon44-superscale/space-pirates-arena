#!/usr/bin/env bash
# ============================================================================
# Space Pirate's Arena — Raspberry Pi Section 3 Update Script (Non-Destructive)
#
# Applies Section 3 (Skirmish Modes + 10 Aesthetic Command Base Presets):
#   - 011_skirmish_modes_and_command_bases.sql
#     * Extends env_blueprints with 'command_base' & visual_preset
#     * Seeds 10 locked purely aesthetic Command Base blueprints
#     * Extends map_seat_anchors with base_visual_preset & blueprint_id
#     * Seeds data-driven 'flagship' unit in spa_unit_configs
#   - Rebuilds Go backend with updated FlatBuffers schema & runs tests
#   - Restarts systemd service & verifies health
#
# Usage on the Raspberry Pi:
#   ./scripts/update_pi_sec3.sh           # git pull + migrate (011) + test + build + restart
#   ./scripts/update_pi_sec3.sh --no-pull # skip git pull if you already pulled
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

echo "📐 [2/5] Applying Section 3 migration (011 skirmish modes & 10 command base presets)..."
psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -f "${BACKEND_DIR}/migrations/011_skirmish_modes_and_command_bases.sql"

echo "🔍 Verifying Section 3 DB state (10 command_base presets + flagship unit config)..."
psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -c "SELECT blueprint_id, name, visual_preset, bounding_radius FROM public.env_blueprints WHERE object_type = 'command_base' ORDER BY blueprint_id;"
psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -c "SELECT unit_class, display_name, is_base, speed, shield_base, hull_base FROM public.spa_unit_configs WHERE unit_class IN ('corner_base', 'flagship') ORDER BY unit_class;"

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
  echo "✅ Space Pirate's Arena Pi server updated for Section 3 and healthy on :8080!"
else
  echo "⚠️  Service restarted, but /api/arena/sp/config did not respond yet. Check: journalctl -u ${SERVICE_NAME} -f"
  exit 1
fi
