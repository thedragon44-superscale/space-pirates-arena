#!/usr/bin/env bash
# ============================================================================
# Space Pirate's Arena — Remote Raspberry Pi PostgreSQL Migration Runner
#
# Run from your laptop to apply idempotent SQL migrations on the Pi over SSH
# (`ssh pi-remote`) by streaming local `backend/migrations/*.sql` into the Pi's
# PostgreSQL instance using `${PI_REPO_DIR}/backend/.env` credentials.
#
# Usage:
#   ./scripts/run_pi_migrations.sh                      # interactive picker (TTY) or help
#   ./scripts/run_pi_migrations.sh --list               # list backend/migrations/*.sql
#   ./scripts/run_pi_migrations.sh --select             # interactive numbered checklist
#   ./scripts/run_pi_migrations.sh --files "021,022,023"
#   ./scripts/run_pi_migrations.sh --from 021
#   ./scripts/run_pi_migrations.sh --latest
#   ./scripts/run_pi_migrations.sh 021 022 023          # positional prefixes/files
#   ./scripts/run_pi_migrations.sh --all                # all incremental (003+)
#   ./scripts/run_pi_migrations.sh --host pi-remote --dry-run
# ============================================================================
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MIGRATIONS_DIR="${ROOT_DIR}/backend/migrations"

PI_SSH_HOST="${PI_SSH_HOST:-pi-remote}"
PI_REPO_DIR="${PI_REPO_DIR:-/home/admin/space-pirates-arena}"
RUN_ALL=false
RUN_LIST=false
RUN_SELECT=false
RUN_LATEST=false
FROM_NUM=""
DRY_RUN=false
VERIFY_RBAC=false
REQUESTED=()

usage() {
  cat <<'EOF'
Usage: ./scripts/run_pi_migrations.sh [OPTIONS] [MIGRATION...]

Streams idempotent local SQL migration files over SSH to PostgreSQL on the Pi.
When invoked with no selection flags in an interactive terminal, opens the
migration picker menu (works seamlessly with Run Script Here.desktop).

Options:
  --select              Interactively pick migrations from backend/migrations
  --list                List all migration files in backend/migrations and exit
  --files <list>        Comma or space separated prefixes/files (e.g. 021,022,023)
  --from <num>          Run all migrations from prefix <num> upward (e.g. 020)
  --latest              Run only the newest migration file in backend/migrations
  --all                 Run all incremental migrations (003_*.sql and up; skips 001/002)
  --host <ssh-target>   SSH host/alias (default: pi-remote)
  --repo-dir <path>     Repo path on Pi containing backend/.env
  --dry-run             Show resolved migration files without connecting over SSH
  --verify-rbac         Run players RBAC & password schema query after applying
  -h, --help            Show this help message

Examples:
  ./scripts/run_pi_migrations.sh --select
  ./scripts/run_pi_migrations.sh --list
  ./scripts/run_pi_migrations.sh --files "021,022,023"
  ./scripts/run_pi_migrations.sh --from 020 --dry-run
  ./scripts/run_pi_migrations.sh --latest
  ./scripts/run_pi_migrations.sh 021 022 023
EOF
}

append_file_list() {
  local raw="$1"
  local normalized="${raw//,/ }"
  local tok
  for tok in $normalized; do
    [[ -n "$tok" ]] && REQUESTED+=("$tok")
  done
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --select|-s)
      RUN_SELECT=true
      shift
      ;;
    --list|-l)
      RUN_LIST=true
      shift
      ;;
    --files|-f)
      [[ $# -ge 2 && -n "$2" ]] || { echo "❌ --files requires a value (e.g. 021,022,023)" >&2; exit 1; }
      append_file_list "$2"
      shift 2
      ;;
    --files=*)
      val="${1#--files=}"
      [[ -n "$val" ]] || { echo "❌ --files requires a value" >&2; exit 1; }
      append_file_list "$val"
      shift
      ;;
    --from)
      [[ $# -ge 2 && -n "$2" ]] || { echo "❌ --from requires a numeric prefix (e.g. 020)" >&2; exit 1; }
      FROM_NUM="$2"
      shift 2
      ;;
    --from=*)
      FROM_NUM="${1#--from=}"
      [[ -n "${FROM_NUM}" ]] || { echo "❌ --from requires a numeric prefix" >&2; exit 1; }
      shift
      ;;
    --latest)
      RUN_LATEST=true
      shift
      ;;
    --host)
      [[ $# -ge 2 && -n "$2" ]] || { echo "❌ --host requires a value" >&2; exit 1; }
      PI_SSH_HOST="$2"
      shift 2
      ;;
    --host=*)
      PI_SSH_HOST="${1#--host=}"
      shift
      ;;
    --repo-dir)
      [[ $# -ge 2 && -n "$2" ]] || { echo "❌ --repo-dir requires a value" >&2; exit 1; }
      PI_REPO_DIR="$2"
      shift 2
      ;;
    --repo-dir=*)
      PI_REPO_DIR="${1#--repo-dir=}"
      shift
      ;;
    --all)
      RUN_ALL=true
      shift
      ;;
    --dry-run)
      DRY_RUN=true
      shift
      ;;
    --verify-rbac)
      VERIFY_RBAC=true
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

ALL_SQL=()
while IFS= read -r f; do
  [[ -n "$f" ]] && ALL_SQL+=("$f")
done < <(find "${MIGRATIONS_DIR}" -maxdepth 1 -type f -name '*.sql' | sort)

if [[ ${#ALL_SQL[@]} -eq 0 ]]; then
  echo "❌ No .sql files found in ${MIGRATIONS_DIR}" >&2
  exit 1
fi

migration_tag() {
  local base="$1"
  if [[ "$base" == 001_* ]]; then
    echo " [base schema]"
  elif [[ "$base" == 002_* ]]; then
    echo " [initial seed]"
  else
    echo ""
  fi
}

if [[ "${RUN_LIST}" == "true" ]]; then
  echo "📁 Available migrations in backend/migrations (${#ALL_SQL[@]}):"
  for (( idx = 0; idx < ${#ALL_SQL[@]}; idx++ )); do
    base="$(basename "${ALL_SQL[idx]}")"
    printf "  %2d) %s%s\n" "$((idx + 1))" "$base" "$(migration_tag "$base")"
  done
  exit 0
fi

FILES=()
declare -A SEEN_FILES=()
add_file() {
  local path="$1"
  local real
  real="$(cd "$(dirname "$path")" && pwd)/$(basename "$path")"
  if [[ -z "${SEEN_FILES[$real]:-}" ]]; then
    SEEN_FILES[$real]=1
    FILES+=("$real")
  fi
}

# Default to interactive picker when run with no selection args in a TTY
if [[ "${RUN_ALL}" == "false" && "${RUN_LATEST}" == "false" && -z "${FROM_NUM}" && ${#REQUESTED[@]} -eq 0 && "${RUN_SELECT}" == "false" ]]; then
  if [[ -t 0 ]]; then
    RUN_SELECT=true
  else
    usage
    exit 1
  fi
fi

if [[ "${RUN_ALL}" == "true" ]]; then
  for f in "${ALL_SQL[@]}"; do
    base="$(basename "$f")"
    # Skip initial full schema dump (001) and clean seed (002)
    if [[ "$base" == 001_* || "$base" == 002_* ]]; then
      continue
    fi
    add_file "$f"
  done
fi

if [[ -n "${FROM_NUM}" ]]; then
  if [[ ! "${FROM_NUM}" =~ ^[0-9]+$ ]]; then
    echo "❌ --from must be a number (e.g. 020), got: ${FROM_NUM}" >&2
    exit 1
  fi
  min_num=$((10#${FROM_NUM}))
  for f in "${ALL_SQL[@]}"; do
    base="$(basename "$f")"
    if [[ "$base" =~ ^([0-9]+)_ ]]; then
      fnum=$((10#${BASH_REMATCH[1]}))
      if (( fnum >= min_num )); then
        add_file "$f"
      fi
    fi
  done
fi

if [[ "${RUN_LATEST}" == "true" ]]; then
  add_file "${ALL_SQL[${#ALL_SQL[@]}-1]}"
fi

if [[ ${#REQUESTED[@]} -gt 0 ]]; then
  for arg in "${REQUESTED[@]}"; do
    if [[ -f "$arg" ]]; then
      add_file "$arg"
    elif [[ -f "${MIGRATIONS_DIR}/${arg}" ]]; then
      add_file "${MIGRATIONS_DIR}/${arg}"
    else
      matched=()
      while IFS= read -r m; do
        matched+=("$m")
      done < <(find "${MIGRATIONS_DIR}" -maxdepth 1 -type f -name "${arg}*.sql" | sort)
      if [[ ${#matched[@]} -eq 0 ]]; then
        echo "❌ No migration file matched: ${arg}" >&2
        exit 1
      fi
      for m in "${matched[@]}"; do
        add_file "$m"
      done
    fi
  done
fi

if [[ "${RUN_SELECT}" == "true" ]]; then
  selected=()
  for (( idx = 0; idx < ${#ALL_SQL[@]}; idx++ )); do
    real="$(cd "$(dirname "${ALL_SQL[idx]}")" && pwd)/$(basename "${ALL_SQL[idx]}")"
    if [[ -n "${SEEN_FILES[$real]:-}" ]]; then
      selected+=(1)
    else
      selected+=(0)
    fi
  done

  while true; do
    echo ""
    echo "Select migrations from backend/migrations (target: ${PI_SSH_HOST}):"
    sel_count=0
    for (( idx = 0; idx < ${#ALL_SQL[@]}; idx++ )); do
      base="$(basename "${ALL_SQL[idx]}")"
      mark=" "
      if (( selected[idx] == 1 )); then
        mark="x"
        sel_count=$((sel_count + 1))
      fi
      printf "  [%s] %2d) %s%s\n" "$mark" "$((idx + 1))" "$base" "$(migration_tag "$base")"
    done
    echo ""
    read -rp "Toggle number(s) (e.g. 21 22 23 or 21-23), 'a' all 003+, 'c' clear, 'q' quit, Enter to run (${sel_count} selected): " reply || exit 0
    if [[ -z "$reply" ]]; then
      break
    fi
    if [[ "${reply,,}" == "q" ]]; then
      echo "Cancelled."
      exit 0
    fi
    if [[ "${reply,,}" == "a" ]]; then
      for (( idx = 0; idx < ${#ALL_SQL[@]}; idx++ )); do
        base="$(basename "${ALL_SQL[idx]}")"
        if [[ "$base" == 001_* || "$base" == 002_* ]]; then
          selected[idx]=0
        else
          selected[idx]=1
        fi
      done
      continue
    fi
    if [[ "${reply,,}" == "c" ]]; then
      for (( idx = 0; idx < ${#ALL_SQL[@]}; idx++ )); do
        selected[idx]=0
      done
      continue
    fi
    reply="${reply//,/ }"
    for tok in $reply; do
      if [[ "$tok" =~ ^([0-9]+)-([0-9]+)$ ]]; then
        lo=${BASH_REMATCH[1]}
        hi=${BASH_REMATCH[2]}
        if (( lo > hi )); then
          tmp=$lo; lo=$hi; hi=$tmp
        fi
        for (( n = lo; n <= hi; n++ )); do
          if (( n >= 1 && n <= ${#ALL_SQL[@]} )); then
            selected[$((n - 1))]=$((1 - selected[$((n - 1))]))
          fi
        done
      elif [[ "$tok" =~ ^[0-9]+$ ]] && (( tok >= 1 && tok <= ${#ALL_SQL[@]} )); then
        selected[$((tok - 1))]=$((1 - selected[$((tok - 1))]))
      else
        echo "Ignored invalid selection: ${tok}"
      fi
    done
  done

  FILES=()
  SEEN_FILES=()
  for (( idx = 0; idx < ${#ALL_SQL[@]}; idx++ )); do
    if (( selected[idx] == 1 )); then
      add_file "${ALL_SQL[idx]}"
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

for f in "${FILES[@]}"; do
  base="$(basename "$f")"
  if [[ "$base" == 016_* || "$base" == 017_* ]]; then
    VERIFY_RBAC=true
    break
  fi
done

if [[ "${VERIFY_RBAC}" == "true" ]]; then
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
fi

echo ""
echo "🎉 All selected migrations applied and verified on ${PI_SSH_HOST}!"
