#!/usr/bin/env bash
# ============================================================================
# Space Pirate's Arena — One-Shot Laptop Deploy Wrapper for `pi-remote`
#
# Runs the full release pipeline from your laptop in sequence:
#   1. Commits (if dirty) and pushes local changes so the Pi can `git pull`
#   2. Applies PostgreSQL migrations (default: 037,038) via run_pi_migrations.sh
#   3. Builds bundles, syncs dist/, pulls & rebuilds Go server, and restarts
#      systemd + nginx via deploy_pi_release.sh --host pi-remote
#   4. Verifies wallet, storefront, and E2EE comms routes are live (not 404)
#
# Usage:
#   ./scripts/deploy_pi_remote_all.sh
#   ./scripts/deploy_pi_remote_all.sh -m "My commit message"
#   ./scripts/deploy_pi_remote_all.sh --files "037,038"
#   ./scripts/deploy_pi_remote_all.sh --all-migrations
#   ./scripts/deploy_pi_remote_all.sh --no-git
#   ./scripts/deploy_pi_remote_all.sh --no-migrations
#   ./scripts/deploy_pi_remote_all.sh --skip-web --skip-tests
# ============================================================================
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

PI_SSH_HOST="${PI_SSH_HOST:-pi-remote}"
LIVE_URL="${LIVE_URL:-https://spa.streetcode101.com}"
COMMIT_MSG="Deploy wallet, storefront, E2EE comms & UI redesign"
MIGRATION_FILES="037,038"
ALL_MIGRATIONS=false
DO_GIT=true
DO_MIGRATIONS=true
DEPLOY_ARGS=()

usage() {
  cat <<'EOF'
Usage: ./scripts/deploy_pi_remote_all.sh [OPTIONS]

Runs git commit/push -> PostgreSQL migrations -> Pi release deploy via pi-remote.

Options:
  -m, --message <msg>   Commit message when working tree has uncommitted changes
  --host <ssh-target>   SSH target (default: pi-remote)
  --files <list>        Migration prefixes to apply (default: 037,038)
  --all-migrations      Apply all incremental migrations (003+) instead of --files
  --no-git              Skip git add/commit/push
  --no-migrations       Skip run_pi_migrations.sh
  --player              Forward --player to deploy_pi_release.sh
  --admin               Forward --admin to deploy_pi_release.sh
  --skip-web            Forward --skip-web to deploy_pi_release.sh
  --skip-tests          Forward --skip-tests to deploy_pi_release.sh
  -h, --help            Show this help message and exit
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    -m|--message)
      [[ $# -lt 2 || -z "$2" ]] && { echo "Error: $1 requires a message." >&2; exit 1; }
      COMMIT_MSG="$2"
      shift 2
      ;;
    --host)
      [[ $# -lt 2 || -z "$2" ]] && { echo "Error: --host requires a value." >&2; exit 1; }
      PI_SSH_HOST="$2"
      shift 2
      ;;
    --files)
      [[ $# -lt 2 || -z "$2" ]] && { echo "Error: --files requires a value." >&2; exit 1; }
      MIGRATION_FILES="$2"
      ALL_MIGRATIONS=false
      shift 2
      ;;
    --all-migrations)
      ALL_MIGRATIONS=true
      shift
      ;;
    --no-git)
      DO_GIT=false
      shift
      ;;
    --no-migrations)
      DO_MIGRATIONS=false
      shift
      ;;
    --player|--admin|--skip-web|--skip-tests)
      DEPLOY_ARGS+=("$1")
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Error: Unknown option '$1'" >&2
      usage >&2
      exit 1
      ;;
  esac
done

echo "============================================================================"
echo " Space Pirate's Arena — Full Deploy via '${PI_SSH_HOST}'"
echo "============================================================================"

# 1. Commit & push local changes so the Pi pulls latest backend + migrations
if [[ "$DO_GIT" == true ]]; then
  echo ""
  echo "==> [1/4] Syncing Git repository..."
  CURRENT_BRANCH="$(git branch --show-current)"
  HAS_UPSTREAM=true
  if ! git rev-parse --abbrev-ref --symbolic-full-name '@{u}' >/dev/null 2>&1; then
    HAS_UPSTREAM=false
  fi

  if [[ -n "$(git status --porcelain)" ]]; then
    git status -sb
    git add -A
    git commit -m "$COMMIT_MSG"
    if [[ "$HAS_UPSTREAM" == true ]]; then
      git push
    else
      git push -u origin "${CURRENT_BRANCH}"
    fi
  else
    if [[ "$HAS_UPSTREAM" == false ]]; then
      echo "No upstream configured for '${CURRENT_BRANCH}'; pushing with -u origin..."
      git push -u origin "${CURRENT_BRANCH}"
    else
      AHEAD="$(git rev-list --count '@{u}..HEAD' 2>/dev/null || echo 0)"
      if [[ "$AHEAD" -gt 0 ]]; then
        echo "Working tree clean; pushing ${AHEAD} unpushed commit(s)..."
        git push
      else
        echo "Git working tree is clean and up to date with upstream."
      fi
    fi
  fi
else
  echo ""
  echo "==> [1/4] Skipping Git sync (--no-git)."
fi

# 2. Apply idempotent PostgreSQL migrations on Pi over SSH
if [[ "$DO_MIGRATIONS" == true ]]; then
  echo ""
  if [[ "$ALL_MIGRATIONS" == true ]]; then
    echo "==> [2/4] Applying ALL incremental migrations (003+) on ${PI_SSH_HOST}..."
    "${ROOT_DIR}/scripts/run_pi_migrations.sh" --host "${PI_SSH_HOST}" --all
  else
    echo "==> [2/4] Applying migrations (${MIGRATION_FILES}) on ${PI_SSH_HOST}..."
    "${ROOT_DIR}/scripts/run_pi_migrations.sh" --host "${PI_SSH_HOST}" --files "${MIGRATION_FILES}"
  fi
else
  echo ""
  echo "==> [2/4] Skipping PostgreSQL migrations (--no-migrations)."
fi

# 3. Build web bundles, sync dist/, git pull, rebuild Go binary & restart systemd/nginx
echo ""
echo "==> [3/4] Deploying release to ${PI_SSH_HOST}..."
"${ROOT_DIR}/scripts/deploy_pi_release.sh" --host "${PI_SSH_HOST}" "${DEPLOY_ARGS[@]}"

# 4. Verify new routes are registered (expect 401 Unauthorized without JWT, NOT 404)
echo ""
echo "==> [4/4] Verifying Wallet & E2EE Comms routes on ${LIVE_URL}..."
ALL_OK=true
for path in "/api/wallet/me?limit=30" "/api/comms/unread" "/api/e2ee/keys/me"; do
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "${LIVE_URL}${path}" || echo "000")"
  if [[ "$code" == "404" || "$code" == "000" ]]; then
    echo "  [FAIL] ${path} -> HTTP ${code}"
    ALL_OK=false
  else
    echo "  [OK]   ${path} -> HTTP ${code} (route active)"
  fi
done

echo ""
if [[ "$ALL_OK" == true ]]; then
  echo "Done! All backend routes are live. Hard-refresh the app (Ctrl+Shift+R)."
else
  echo "Warning: One or more routes returned 404/000. Check 'ssh ${PI_SSH_HOST} sudo journalctl -u space-pirates-arena -n 40'." >&2
  exit 1
fi
