#!/usr/bin/env bash
# ============================================================================
# Space Pirate's Arena — Remote Raspberry Pi PostgreSQL Migration Runner
#
# Run from your laptop to apply idempotent SQL migrations on the Pi over SSH
# (`ssh pi-remote`) by streaming local `backend/migrations/*.sql` into the Pi's
# PostgreSQL instance using `${PI_REPO_DIR}/backend/.env` credentials.
#
# Usage:
#   ./scripts/run_pi_migrations.sh                # runs 016 & 017 (default)
#   ./scripts/run_pi_migrations.sh 016 017        # runs specific migration prefixes/files
#   ./scripts/run_pi_migrations.sh --all          # runs all incremental migrations (003+)
#   ./scripts/run_pi_migrations.sh --host pi-remote --dry-run
# ============================================================================
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MIGRATIONS_DIR="${ROOT_DIR}/backend/migrations"

PI_SSH_HOST="${PI_SSH_HOST:-pi-remote}"
PI_REPO_DIR="${PI_REPO_DIR:-/home/admin/space-pirates-arena}"
RUN_ALL=false
DRY_RUN=false
REQUESTED=()

usage() {
  cat <<'EOF'
Usage: ./scripts/run_pi_migrations.sh [OPTIONS] [MIGRATION...]

Streams idempotent local SQL migration files over SSH to PostgreSQL on the Pi.
By default (no positional args), applies:
  - 016_super_admin_and_dev_tester_roles.sql
  - 017_admin_account_management.sql

Options:
  --host <ssh-target>   SSH host/alias (default: pi-remote)
  --repo-dir <path>     Repo path on Pi containing backend/.env
                        (default: /home/admin/space-pirates-arena)
  --all                 Run all incremental migrations (003_*.sql and up; skips 001/002)
  --dry-run             Show resolved migration files without connecting over SSH
  -h, --help            Show this help message

Examples:
  ./scripts/run_pi_migrations.sh
  ./scripts/run_pi_migrations.sh 016 017
  ./scripts/run_pi_migrations.sh --all
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --host)
      [[ $# -ge 2 && -n "$2" ]] || { echo "❌ --host requires a value" >&2; exit 1; }
      PI_SSH_HOST="$2"
      shift 2
      ;;
    --repo-dir)
      [[ $# -ge 2 && -n "$2" ]] || { echo "❌ --repo-dir requires a value" >&2; exit 1; }
      PI_REPO_DIR="$2"
      shift 2
      ;;
    --all)
      RUN_ALL=true
      shift
      ;;
    --dry-run)
      DRY_RUN=true
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      REQUESTED+=("$1")
      shift
      ;;
  esac
done

FILES=()

if [[ "${RUN_ALL}" == "true" ]]; then
  while IFS= read -r f; do
    base="$(basename "$f")"
    # Skip initial full schema dump (001) and clean seed (002)
    if [[ "$base" == 001_* || "$base" == 002_* ]]; then
      continue
    fi
    FILES+=("$f")
  done < <(find "${MIGRATIONS_DIR}" -maxdepth 1 -type f -name '*.sql' | sort)
elif [[ ${#REQUESTED[@]} -eq 0 ]]; then
  FILES=(
    "${MIGRATIONS_DIR}/016_super_admin_and_dev_tester_roles.sql"
    "${MIGRATIONS_DIR}/017_admin_account_management.sql"
  )
else
  for arg in "${REQUESTED[@]}"; do
    if [[ -f "$arg" ]]; then
      FILES+=("$arg")
    elif [[ -f "${MIGRATIONS_DIR}/${arg}" ]]; then
      FILES+=("${MIGRATIONS_DIR}/${arg}")
    else
      matched=()
      while IFS= read -r m; do
        matched+=("$m")
      done < <(find "${MIGRATIONS_DIR}" -maxdepth 1 -type f -name "${arg}*.sql" | sort)
      if [[ ${#matched[@]} -eq 0 ]]; then
        echo "❌ No migration file matched: ${arg}" >&2
        exit 1
      fi
      FILES+=("${matched[@]}")
    fi
  done
fi

if [[ ${#FILES[@]} -eq 0 ]]; then
  echo "❌ No migration files selected." >&2
  exit 1
fi

for f in "${FILES[@]}"; do
  if [[ ! -f "$f" ]]; then
    echo "❌ Migration file not found: $f" >&2
    exit 1
  fi
done

echo "🎯 Target SSH host : ${PI_SSH_HOST}"
echo "📁 Remote repo dir : ${PI_REPO_DIR}"
echo "📐 Migrations (${#FILES[@]}):"
for f in "${FILES[@]}"; do
  echo "   - $(basename "$f")"
done

if [[ "${DRY_RUN}" == "true" ]]; then
  echo "🧪 Dry run complete — no SSH commands executed."
  exit 0
fi

# Reuse a single SSH connection across all migration files + verification
CONTROL_PATH="/tmp/spa-migrate-%r@%h:%p"
SSH_OPTS=(
  -o ControlMaster=auto
  -o ControlPersist=60
  -o "ControlPath=${CONTROL_PATH}"
)

cleanup() {
  ssh -o "ControlPath=${CONTROL_PATH}" -O exit "${PI_SSH_HOST}" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo ""
for f in "${FILES[@]}"; do
  name="$(basename "$f")"
  echo "🚀 Applying ${name} on ${PI_SSH_HOST}..."
  ssh "${SSH_OPTS[@]}" "${PI_SSH_HOST}" "bash -se" < <(
    cat <<REMOTE_WRAPPER
set -euo pipefail
ENV_FILE="${PI_REPO_DIR}/backend/.env"
if [[ ! -f "\${ENV_FILE}" ]]; then
  echo "❌ Missing \${ENV_FILE} on Raspberry Pi." >&2
  exit 1
fi
set -a
source "\${ENV_FILE}"
set +a
if [[ -n "\${DATABASE_URL:-}" ]]; then
  psql "\${DATABASE_URL}" -v ON_ERROR_STOP=1 <<'__SPA_MIGRATION_SQL__'
$(cat "$f")
__SPA_MIGRATION_SQL__
else
  export PGHOST="\${PGHOST:-127.0.0.1}"
  export PGPORT="\${PGPORT:-5432}"
  export PGUSER="\${PGUSER:-gameadmin}"
  export PGDATABASE="\${PGDATABASE:-space_pirates_arena}"
  psql -v ON_ERROR_STOP=1 <<'__SPA_MIGRATION_SQL__'
$(cat "$f")
__SPA_MIGRATION_SQL__
fi
REMOTE_WRAPPER
  )
  echo "✅ Applied ${name}"
done

echo ""
echo "🔍 Verifying players RBAC & password schema on ${PI_SSH_HOST}..."
ssh "${SSH_OPTS[@]}" "${PI_SSH_HOST}" "bash -se" <<REMOTE_VERIFY
set -euo pipefail
ENV_FILE="${PI_REPO_DIR}/backend/.env"
set -a
source "\${ENV_FILE}"
set +a
VERIFY_SQL="SELECT id, username, role, is_active, rank_id, token_version FROM public.players ORDER BY id; SELECT schema_id, length, group_size, group_separator, prefix, custom_pattern FROM public.admin_password_schema;"
if [[ -n "\${DATABASE_URL:-}" ]]; then
  psql "\${DATABASE_URL}" -v ON_ERROR_STOP=1 -c "\${VERIFY_SQL}"
else
  export PGHOST="\${PGHOST:-127.0.0.1}"
  export PGPORT="\${PGPORT:-5432}"
  export PGUSER="\${PGUSER:-gameadmin}"
  export PGDATABASE="\${PGDATABASE:-space_pirates_arena}"
  psql -v ON_ERROR_STOP=1 -c "\${VERIFY_SQL}"
fi
REMOTE_VERIFY

echo ""
echo "🎉 All selected migrations applied and verified on ${PI_SSH_HOST}!"
