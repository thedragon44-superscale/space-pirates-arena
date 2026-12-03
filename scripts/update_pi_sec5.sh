#!/usr/bin/env bash
# ============================================================================
# Space Pirate's Arena — Raspberry Pi Section 5 Update Script (Non-Destructive)
#
# Applies Section 5 (Telemetry Triggers for AI Commander Flagship Nav Options):
#   - 012_ai_commander_flagship_nav_triggers.sql
#     * Adds flagship_nav_config JSONB to public.spa_ai_commanders
#     * Seeds personality-tailored flagship nav triggers on unconfigured bots
#   - Runs Go tests & compiles backend/server
#   - Restarts systemd service & verifies health
#
# Usage on the Raspberry Pi:
#   ./scripts/update_pi_sec5.sh           # git pull + migrate (012) + test + build + restart
#   ./scripts/update_pi_sec5.sh --no-pull # skip git pull if you already pulled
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

echo "📐 [2/5] Applying Section 5 migration (012 AI Commander Flagship Nav Triggers)..."
psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -f "${BACKEND_DIR}/migrations/012_ai_commander_flagship_nav_triggers.sql"

echo "🔍 Verifying Section 5 DB state (spa_ai_commanders.flagship_nav_config)..."
psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -c "SELECT commander_id, name, flagship_nav_config->>'defaultStance' AS default_stance, flagship_nav_config->>'evalIntervalSec' AS eval_sec FROM public.spa_ai_commanders ORDER BY commander_id;"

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
  echo "✅ Space Pirate's Arena Pi server updated for Section 5 (AI Flagship Nav Triggers) and healthy on :8080!"
else
  echo "⚠️  Service restarted, but /api/arena/sp/config did not respond yet. Check: journalctl -u ${SERVICE_NAME} -f"
  exit 1
fi
