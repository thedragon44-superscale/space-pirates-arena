#!/usr/bin/env bash
# ============================================================================
# Space Pirate's Arena — Raspberry Pi Section 4 Update Script (Non-Destructive)
#
# Deploys Section 4 (Flagship Match Nav Options: HOLD / ADVANCE / SUPPORT / EVADE):
#   - Ensures migration 011 (idempotent) has seeded 'flagship' in spa_unit_configs
#   - Verifies 'flagship' exists in PostgreSQL with speed > 0
#   - Runs Go tests & compiles backend/server with SetFlagshipNav (opcode 13) + stepFlagshipAI
#   - Restarts systemd service & verifies health
#
# Usage on the Raspberry Pi:
#   ./scripts/update_pi_sec4.sh           # git pull + verify DB + test + build + restart
#   ./scripts/update_pi_sec4.sh --no-pull # skip git pull if you already pulled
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

echo "🔍 [2/5] Ensuring migration 011 is applied & verifying mobile 'flagship' config..."
psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -f "${BACKEND_DIR}/migrations/011_skirmish_modes_and_command_bases.sql"
psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -c "SELECT unit_class, display_name, is_base, speed, turn_rate, can_fire, shield_base, hull_base FROM public.spa_unit_configs WHERE unit_class = 'flagship';"

FLAGSHIP_SPEED="$(psql "${DATABASE_URL}" -t -A -c "SELECT COALESCE(speed, 0) FROM public.spa_unit_configs WHERE unit_class = 'flagship';")"
if [[ -z "${FLAGSHIP_SPEED}" ]] || awk "BEGIN { exit !(${FLAGSHIP_SPEED} <= 0) }"; then
  echo "⚠️  WARNING: 'flagship' speed in spa_unit_configs is '${FLAGSHIP_SPEED:-missing}' (<= 0). Updating to default 1.65 so Flagship Nav can move..."
  psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -c "UPDATE public.spa_unit_configs SET speed = 1.65, turn_rate = GREATEST(turn_rate, 0.045), can_fire = TRUE WHERE unit_class = 'flagship';"
fi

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
  echo "✅ Space Pirate's Arena Pi server updated for Section 4 (Flagship Nav) and healthy on :8080!"
else
  echo "⚠️  Service restarted, but /api/arena/sp/config did not respond yet. Check: journalctl -u ${SERVICE_NAME} -f"
  exit 1
fi
