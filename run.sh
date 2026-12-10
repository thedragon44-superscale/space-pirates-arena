#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

BUILD_PLAYER=false
BUILD_ADMIN=false
EXPLICIT_FLAVOR=false
RUN_PI_DIAG=false
BUNDLES="deb"
PI_SSH_HOST="${PI_SSH_HOST:-pi-remote}"

usage() {
  cat <<'EOF'
Usage: ./run.sh [OPTIONS]

Build Space Pirate's Arena Tauri desktop release bundles (defaults to Player + Admin .deb),
or run Raspberry Pi Nginx/Cloudflared/PostgreSQL diagnostics.

Options:
  --player              Build only the Player release (VITE_ENABLE_ADMIN_TOOLS=false)
  --admin               Build only the Admin release (VITE_ENABLE_ADMIN_TOOLS=true)
  --all                 Build both Player and Admin releases (default)
  -b, --bundles <list>  Tauri bundle targets (default: deb; e.g. deb,appimage)
  -p, --pi-diag         Run Pi Nginx access log, cloudflared, host & PostgreSQL diagnostics
  -h, --help            Show this help message and exit

Environment Overrides (for --pi-diag):
  PI_SSH_HOST           SSH host alias for Pi (default: pi-remote)
EOF
}

run_pi_diagnostics() {
  echo "Running Pi Nginx / Cloudflared / PostgreSQL diagnostics (${PI_SSH_HOST})"
  if ! ssh -o ConnectTimeout=10 "${PI_SSH_HOST}" \
    'echo "=== NGINX ACCESS (last 35) ==="; sudo tail -n 35 /var/log/nginx/access.log; echo "=== CLOUDFLARED LOG (last 30) ==="; journalctl -u cloudflared -n 30 --no-pager; echo "=== CLOUDFLARED CONFIG ==="; sudo cat /etc/cloudflared/config.yml 2>/dev/null || echo "(token-managed tunnel)"; echo "=== HOST + PG ==="; uptime; free -h; sudo -u postgres psql -d space_pirates_arena -c "SELECT pid, state, now() - query_start AS dur, left(query, 80) FROM pg_stat_activity WHERE datname = current_database();" 2>/dev/null || true'; then
    echo "[SSH diagnostics failed for ${PI_SSH_HOST}]"
  fi
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --player)
      BUILD_PLAYER=true
      EXPLICIT_FLAVOR=true
      shift
      ;;
    --admin)
      BUILD_ADMIN=true
      EXPLICIT_FLAVOR=true
      shift
      ;;
    --all)
      BUILD_PLAYER=true
      BUILD_ADMIN=true
      EXPLICIT_FLAVOR=true
      shift
      ;;
    -b|--bundles)
      if [[ $# -lt 2 || -z "$2" ]]; then
        echo "Error: $1 requires a non-empty value." >&2
        usage >&2
        exit 1
      fi
      BUNDLES="$2"
      shift 2
      ;;
    --bundles=*)
      BUNDLES="${1#*=}"
      if [[ -z "$BUNDLES" ]]; then
        echo "Error: --bundles requires a non-empty value." >&2
        usage >&2
        exit 1
      fi
      shift
      ;;
    -p|--pi-diag)
      RUN_PI_DIAG=true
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

if [[ "$RUN_PI_DIAG" == true ]]; then
  run_pi_diagnostics
  exit 0
fi

if [[ "$EXPLICIT_FLAVOR" == false ]]; then
  BUILD_PLAYER=true
  BUILD_ADMIN=true
fi

PKG_VERSION="$(node -p "require('./package.json').version")"
TAURI_VERSION="$(node -p "require('./src-tauri/tauri.conf.json').version")"
CARGO_VERSION="$(awk -F'"' '/^version[[:space:]]*=/ { print $2; exit }' src-tauri/Cargo.toml)"

if [[ -z "$PKG_VERSION" || "$PKG_VERSION" != "$TAURI_VERSION" || "$PKG_VERSION" != "$CARGO_VERSION" ]]; then
  echo "Error: Version mismatch detected:" >&2
  echo "  package.json:            ${PKG_VERSION:-<empty>}" >&2
  echo "  src-tauri/tauri.conf.json: ${TAURI_VERSION:-<empty>}" >&2
  echo "  src-tauri/Cargo.toml:    ${CARGO_VERSION:-<empty>}" >&2
  exit 1
fi

echo "Building Space Pirate's Arena v${PKG_VERSION} (bundles: ${BUNDLES})"

ADMIN_CONFIG='{"productName":"Space Pirates Arena Admin","mainBinaryName":"space-pirates-arena-admin","identifier":"com.fleetsmercy.space-pirates-arena-admin","app":{"windows":[{"title":"Space Pirates Arena (Admin)","width":1280,"height":760,"resizable":true,"fullscreen":false}]}}'

if [[ "$BUILD_PLAYER" == true ]]; then
  echo ""
  echo "==> Building Player release (v${PKG_VERSION})..."
  VITE_ENABLE_ADMIN_TOOLS=false npm run tauri:build -- --bundles "$BUNDLES"
fi

if [[ "$BUILD_ADMIN" == true ]]; then
  echo ""
  echo "==> Building Admin release (v${PKG_VERSION})..."
  VITE_ENABLE_ADMIN_TOOLS=true npm run tauri:build -- --bundles "$BUNDLES" --config "$ADMIN_CONFIG"
fi

echo ""
echo "==> Build complete. Output artifacts (v${PKG_VERSION}):"
shopt -s nullglob
DEB_FILES=(src-tauri/target/release/bundle/deb/*"${PKG_VERSION}"*.deb)
if [[ ${#DEB_FILES[@]} -gt 0 ]]; then
  ls -lh "${DEB_FILES[@]}"
else
  echo "  Check src-tauri/target/release/bundle/"
fi
