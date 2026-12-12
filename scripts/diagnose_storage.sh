#!/usr/bin/env bash
# ============================================================================
# Space Pirate's Arena — Narrative Storage & MinIO Diagnostic Script
#
# Usage (from local machine via SSH):
#   bash scripts/diagnose_storage.sh
#   bash scripts/diagnose_storage.sh --host admin@streetcode101.local
#
# Usage (directly on the Raspberry Pi):
#   bash scripts/diagnose_storage.sh --local
# ============================================================================
set -euo pipefail

PI_SSH_HOST="${PI_SSH_HOST:-pi-remote}"
PI_REPO_DIR="${PI_REPO_DIR:-/home/admin/space-pirates-arena}"
SERVICE_NAME="${SERVICE_NAME:-space-pirates-arena}"
RUN_LOCAL=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    --local)
      RUN_LOCAL=true
      shift
      ;;
    --host)
      PI_SSH_HOST="${2:?--host requires a value}"
      shift 2
      ;;
    --host=*)
      PI_SSH_HOST="${1#*=}"
      shift
      ;;
    -h|--help)
      sed -n '2,12p' "$0"
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

DIAG_CMD="$(cat <<EOF
set -uo pipefail
REPO_DIR=$(printf '%q' "$PI_REPO_DIR")
SVC=$(printf '%q' "$SERVICE_NAME")
ENV_FILE="\${REPO_DIR}/backend/.env"

echo "=== 1. SERVICE STATUS & STARTUP LOGS ==="
systemctl is-active "\$SVC" || true
journalctl -u "\$SVC" -n 50 --no-pager | grep -E "Loaded environment|Server running|MinIO|storage|Started" || true

echo ""
echo "=== 2. BACKEND CODE / BINARY CHECK ==="
if [[ -f "\${REPO_DIR}/backend/internal/api/narrative_storage.go" ]]; then
  echo "  OK: narrative_storage.go present in repo"
else
  echo "  MISSING: narrative_storage.go not pulled on Pi yet!"
fi
if [[ -f "\${REPO_DIR}/backend/server" ]]; then
  ls -la "\${REPO_DIR}/backend/server"
  if strings "\${REPO_DIR}/backend/server" | grep -q "MINIO_ENDPOINT"; then
    echo "  OK: compiled binary contains MINIO_ENDPOINT support"
  else
    echo "  OUTDATED: compiled binary does NOT contain MINIO_ENDPOINT (rebuild/deploy needed)"
  fi
fi

echo ""
echo "=== 3. MINIO ENV VARS IN backend/.env (secrets masked) ==="
if [[ -f "\$ENV_FILE" ]]; then
  grep -E "^[[:space:]]*#?[[:space:]]*(export[[:space:]]+)?MINIO_" "\$ENV_FILE" | while IFS= read -r line; do
    if echo "\$line" | grep -qE "MINIO_(ACCESS_KEY|SECRET_KEY)="; then
      echo "\$line" | sed -E "s/=.*$/=<masked>/"
    else
      echo "\$line"
    fi
  done || echo "  (no MINIO_* lines found in \$ENV_FILE)"
else
  echo "  MISSING: \$ENV_FILE not found"
fi

echo ""
echo "=== 4. MINIO HEALTH CHECK (from Pi) ==="
EP="\$(grep -E "^[[:space:]]*(export[[:space:]]+)?MINIO_ENDPOINT=" "\$ENV_FILE" 2>/dev/null | tail -n 1 | cut -d= -f2- | tr -d "\"' \r" || true)"
if [[ -n "\$EP" ]]; then
  echo "  Checking \${EP%/}/minio/health/live ..."
  curl -sS -o /dev/null -w "  HTTP %{http_code}\n" --max-time 5 "\${EP%/}/minio/health/live" || echo "  ERROR: could not reach \$EP"
else
  echo "  Skipped: MINIO_ENDPOINT is unset or commented out in \$ENV_FILE"
fi

echo ""
echo "=== 5. LAST 5 NARRATIVE ASSETS IN POSTGRESQL ==="
sudo -u postgres psql -d space_pirates_arena -c "SELECT id, category, file_path, created_at FROM narrative_assets ORDER BY id DESC LIMIT 5;"

echo ""
echo "=== 6. LOCAL DISK PORTRAITS ==="
ls -la "\${REPO_DIR}/backend/assets/narrative/portraits" 2>/dev/null || echo "  (none)"
EOF
)"

if [[ "$RUN_LOCAL" == true ]]; then
  bash -c "$DIAG_CMD"
else
  ssh "$PI_SSH_HOST" "bash -c $(printf '%q' "$DIAG_CMD")"
fi
