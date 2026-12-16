#!/usr/bin/env bash
# ============================================================================
# Space Pirate's Arena — Release Deployment Script for Raspberry Pi (via SSH)
#
# Automates the post-`git push` Pi deployment in one command:
#   1. Builds & verifies both Player (`npm run build:player`) and Admin (`npm run build:admin`)
#      bundles locally by default (deploying the PostgreSQL role-gated Admin bundle to `dist/`),
#      or builds only the chosen target with `--player` or `--admin`
#   2. Syncs `dist/` to the Pi via `rsync` (reusing a single SSH ControlMaster)
#   3. Runs `git pull --ff-only`, `go test ./...`, and `go build -o server ./cmd/server`
#   4. Reloads systemd, restarts `space-pirates-arena`, tests & reloads `nginx`,
#      and restarts `cloudflared` (on LAN; auto-skipped over `pi-remote` tunnel)
#   5. Verifies service health locally on the Pi (:8080) and publicly via LIVE_URL
#
# Usage:
#   ./scripts/deploy_pi_release.sh                    # verify player + build & deploy admin dist/
#   ./scripts/deploy_pi_release.sh --admin            # build & deploy admin dist/ only
#   ./scripts/deploy_pi_release.sh --player           # build & deploy stripped player dist/ only
#   ./scripts/deploy_pi_release.sh --host pi-remote
#   ./scripts/deploy_pi_release.sh --skip-web --no-pull
# ============================================================================
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PI_SSH_HOST="${PI_SSH_HOST:-admin@streetcode101.local}"
PI_REPO_DIR="${PI_REPO_DIR:-/home/admin/space-pirates-arena}"
SERVICE_NAME="${SERVICE_NAME:-space-pirates-arena}"
LIVE_URL="${LIVE_URL:-https://spa.streetcode101.com}"

DO_PULL=true
DO_WEB=true
WEB_TARGET="both" # "both" (default: verify player + deploy admin), "admin", or "player"
DO_TESTS=true
RESTART_CLOUDFLARED=true
FORCE_CLOUDFLARED=false

usage() {
  cat <<'EOF'
Usage: ./scripts/deploy_pi_release.sh [OPTIONS]

Builds web bundle(s) locally, syncs dist/ to the Raspberry Pi, pulls latest
Git changes, rebuilds/restarts the Go server, reloads Nginx, restarts
cloudflared, and runs health checks.

By default, builds both `build:player` (verification) and `build:admin` (synced
to dist/ for PostgreSQL role-gated browser access). Use --player or --admin to
build only one target.

Options:
  --host <target>      SSH destination (default: admin@streetcode101.local)
  --player             Build & deploy ONLY the stripped Player bundle (VITE_ENABLE_ADMIN_TOOLS=false)
  --admin              Build & deploy ONLY the role-gated Admin bundle (VITE_ENABLE_ADMIN_TOOLS=true)
  --no-pull            Skip `git pull --ff-only` on the Pi
  --skip-web           Skip local web build(s) and `rsync dist/`
  --skip-tests         Skip `go test ./...` on the Pi (still compiles server)
  --skip-cloudflared   Do not restart `cloudflared`
  --force-cloudflared  Restart `cloudflared` even if --host is `pi-remote`
  -h, --help           Show this help message and exit

Environment Overrides:
  PI_SSH_HOST          SSH destination (default: admin@streetcode101.local)
  PI_REPO_DIR          Repo path on Pi (default: /home/admin/space-pirates-arena)
  SERVICE_NAME         Go systemd unit (default: space-pirates-arena)
  LIVE_URL             Public health-check URL (default: https://spa.streetcode101.com)
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --host)
      if [[ $# -lt 2 || -z "$2" ]]; then
        echo "Error: --host requires a value." >&2
        usage >&2
        exit 1
      fi
      PI_SSH_HOST="$2"
      shift 2
      ;;
    --host=*)
      PI_SSH_HOST="${1#*=}"
      if [[ -z "$PI_SSH_HOST" ]]; then
        echo "Error: --host requires a non-empty value." >&2
        usage >&2
        exit 1
      fi
      shift
      ;;
    --player)
      if [[ "$WEB_TARGET" == "admin" ]]; then
        echo "Error: --player and --admin are mutually exclusive (omit both to build both)." >&2
        usage >&2
        exit 1
      fi
      WEB_TARGET="player"
      shift
      ;;
    --admin)
      if [[ "$WEB_TARGET" == "player" ]]; then
        echo "Error: --player and --admin are mutually exclusive (omit both to build both)." >&2
        usage >&2
        exit 1
      fi
      WEB_TARGET="admin"
      shift
      ;;
    --no-pull)
      DO_PULL=false
      shift
      ;;
    --skip-web)
      DO_WEB=false
      shift
      ;;
    --skip-tests)
      DO_TESTS=false
      shift
      ;;
    --skip-cloudflared)
      RESTART_CLOUDFLARED=false
      shift
      ;;
    --force-cloudflared)
      RESTART_CLOUDFLARED=true
      FORCE_CLOUDFLARED=true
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

if [[ "$PI_SSH_HOST" == "pi-remote" && "$RESTART_CLOUDFLARED" == true && "$FORCE_CLOUDFLARED" == false ]]; then
  echo "Note: Connected via 'pi-remote' Cloudflare tunnel; skipping cloudflared restart so SSH stays alive (use LAN host or --force-cloudflared to restart tunnel)."
  RESTART_CLOUDFLARED=false
fi

cd "$ROOT_DIR"

if [[ "$DO_WEB" == true ]]; then
  case "$WEB_TARGET" in
    both)
      echo "==> [1/5] Building & verifying BOTH web bundles locally (player check -> admin dist/)..."
      echo "  --> Building Player bundle (VITE_ENABLE_ADMIN_TOOLS=false)..."
      npm run build:player
      echo "  --> Building Admin bundle (VITE_ENABLE_ADMIN_TOOLS=true) into dist/..."
      npm run build:admin
      ;;
    player)
      echo "==> [1/5] Building Player web bundle locally (VITE_ENABLE_ADMIN_TOOLS=false)..."
      npm run build:player
      ;;
    admin)
      echo "==> [1/5] Building Admin web bundle locally (VITE_ENABLE_ADMIN_TOOLS=true)..."
      npm run build:admin
      ;;
  esac
else
  echo "==> [1/5] Skipping local web build (--skip-web)."
fi

# Open a single multiplexed SSH ControlMaster so rsync + remote deploy share one SSH auth
CTL_DIR="$(mktemp -d /tmp/spa-deploy-XXXXXX)"
CTL_SOCK="${CTL_DIR}/ssh.sock"
cleanup() {
  ssh -S "$CTL_SOCK" -O exit "$PI_SSH_HOST" >/dev/null 2>&1 || true
  rm -rf "$CTL_DIR"
}
trap cleanup EXIT

echo ""
echo "==> [2/5] Opening SSH session to ${PI_SSH_HOST}..."
ssh -fNM -S "$CTL_SOCK" -o ConnectTimeout=10 -o ControlPersist=300 "$PI_SSH_HOST"

if [[ "$DO_WEB" == true ]]; then
  SYNC_LABEL="Admin (role-gated)"
  if [[ "$WEB_TARGET" == "player" ]]; then
    SYNC_LABEL="Player (stripped)"
  fi
  echo "==> [3/5] Syncing ${SYNC_LABEL} dist/ to ${PI_SSH_HOST}:${PI_REPO_DIR}/dist/..."
  rsync -az --delete -e "ssh -S ${CTL_SOCK}" "${ROOT_DIR}/dist/" "${PI_SSH_HOST}:${PI_REPO_DIR}/dist/"
else
  echo "==> [3/5] Skipping dist/ sync (--skip-web)."
fi

echo ""
echo "==> [4/5] Deploying backend & restarting services on ${PI_SSH_HOST}..."

REMOTE_CMD="$(cat <<EOF
set -euo pipefail
cd $(printf '%q' "$PI_REPO_DIR")

if [[ $(printf '%q' "$DO_PULL") == "true" ]]; then
  echo "--> Pulling latest Git changes..."
  git pull --ff-only
else
  echo "--> Skipping git pull (--no-pull)."
fi

cd $(printf '%q' "${PI_REPO_DIR}/backend")
if [[ $(printf '%q' "$DO_TESTS") == "true" ]]; then
  echo "--> Running Go tests..."
  go test ./...
else
  echo "--> Skipping Go tests (--skip-tests)."
fi

echo "--> Building Go server binary..."
go build -o server ./cmd/server

echo "--> Reloading systemd & restarting ${SERVICE_NAME}..."
sudo systemctl daemon-reload
sudo systemctl restart $(printf '%q' "$SERVICE_NAME")

echo "--> Validating & reloading Nginx..."
sudo nginx -t
sudo systemctl reload nginx

if [[ $(printf '%q' "$RESTART_CLOUDFLARED") == "true" ]]; then
  echo "--> Restarting cloudflared (HTTP/2 tunnel)..."
  sudo systemctl restart cloudflared
  sleep 4
else
  echo "--> Leaving cloudflared running."
  sleep 1
fi

echo ""
echo "=== SERVICE STATUS ==="
for svc in $(printf '%q' "$SERVICE_NAME") nginx cloudflared; do
  printf "  %-22s %s\n" "\$svc:" "\$(sudo systemctl is-active "\$svc" || true)"
done

echo ""
echo "=== LOCAL BACKEND HEALTH (127.0.0.1:8080) ==="
if curl -fsS --max-time 10 http://127.0.0.1:8080/api/arena/sp/config >/dev/null; then
  echo "  OK: /api/arena/sp/config responded on :8080"
else
  echo "  ERROR: /api/arena/sp/config failed on :8080" >&2
  journalctl -u $(printf '%q' "$SERVICE_NAME") -n 20 --no-pager
  exit 1
fi

echo ""
echo "=== RECENT GO SERVER LOGS ==="
journalctl -u $(printf '%q' "$SERVICE_NAME") -n 10 --no-pager

if [[ $(printf '%q' "$RESTART_CLOUDFLARED") == "true" ]]; then
  echo ""
  echo "=== RECENT CLOUDFLARED LOGS ==="
  journalctl -u cloudflared -n 10 --no-pager
fi
EOF
)"

ssh -t -S "$CTL_SOCK" "$PI_SSH_HOST" "bash -c $(printf '%q' "$REMOTE_CMD")"

echo ""
echo "==> [5/5] Verifying live public endpoint (${LIVE_URL%/})..."
if curl -fsS --max-time 15 "${LIVE_URL%/}/api/arena/sp/config" >/dev/null; then
  echo "  OK: ${LIVE_URL%/}/api/arena/sp/config is live and healthy!"
else
  echo "  WARNING: Public check failed for ${LIVE_URL%/}/api/arena/sp/config (tunnel may still be finishing registration; retry in a few seconds)." >&2
  exit 1
fi
