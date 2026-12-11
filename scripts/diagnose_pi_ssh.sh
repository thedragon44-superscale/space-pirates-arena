#!/usr/bin/env bash
# ============================================================================
# Space Pirate's Arena — Diagnose Remote Raspberry Pi SSH (`pi-remote`)
#
# Read-only local diagnostic script for troubleshooting `websocket: bad handshake`
# and Cloudflare Access SSH failures against `ssh.streetcode101.com`.
#
# Usage:
#   ./scripts/diagnose_pi_ssh.sh
#   ./scripts/diagnose_pi_ssh.sh --alias pi-remote
#   ./scripts/diagnose_pi_ssh.sh --spa-host spa.streetcode101.com --ssh-host ssh.streetcode101.com
# ============================================================================
set -uo pipefail

SSH_ALIAS="${SSH_ALIAS:-pi-remote}"
SPA_HOST="${SPA_HOST:-spa.streetcode101.com}"
SSH_HOST="${SSH_HOST:-ssh.streetcode101.com}"

usage() {
  cat <<'EOF'
Usage: ./scripts/diagnose_pi_ssh.sh [options]

Runs read-only local checks against your SSH config, DNS, Cloudflare Tunnel
web endpoint, and SSH WebSocket endpoint to pinpoint `websocket: bad handshake`.

Options:
  --alias <name>      SSH config alias to test (default: pi-remote)
  --spa-host <host>   Public web hostname sharing the Pi tunnel (default: spa.streetcode101.com)
  --ssh-host <host>   Cloudflare Access SSH hostname (default: ssh.streetcode101.com)
  -h, --help          Show this help message and exit
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --alias)
      if [[ $# -lt 2 || -z "$2" ]]; then
        echo "Error: --alias requires a value." >&2
        usage >&2
        exit 1
      fi
      SSH_ALIAS="$2"
      shift 2
      ;;
    --alias=*)
      SSH_ALIAS="${1#*=}"
      shift
      ;;
    --spa-host)
      if [[ $# -lt 2 || -z "$2" ]]; then
        echo "Error: --spa-host requires a value." >&2
        usage >&2
        exit 1
      fi
      SPA_HOST="$2"
      shift 2
      ;;
    --spa-host=*)
      SPA_HOST="${1#*=}"
      shift
      ;;
    --ssh-host)
      if [[ $# -lt 2 || -z "$2" ]]; then
        echo "Error: --ssh-host requires a value." >&2
        usage >&2
        exit 1
      fi
      SSH_HOST="$2"
      shift 2
      ;;
    --ssh-host=*)
      SSH_HOST="${1#*=}"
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

extract_http_code() {
  printf '%s\n' "$1" | tr -d '\r' | awk 'toupper($1) ~ /^HTTP\// { code=$2 } END { print code }'
}

extract_header() {
  local headers="$1"
  local name="$2"
  printf '%s\n' "$headers" | tr -d '\r' | awk -v key="$(printf '%s' "$name" | tr '[:upper:]' '[:lower:]')" '
    {
      idx = index($0, ":")
      if (idx > 0) {
        h = tolower(substr($0, 1, idx - 1))
        if (h == key) {
          val = substr($0, idx + 1)
          sub(/^[[:space:]]+/, "", val)
          print val
        }
      }
    }
  ' | tail -n 1
}

redact_secrets() {
  sed -E \
    -e 's/(--(service-token-)?secret[=[:space:]]+)[^[:space:]"'\'']+/\1<REDACTED>/g' \
    -e 's/cfast_[A-Za-z0-9._-]+/<REDACTED_CFAST_TOKEN>/g'
}

echo "============================================================================"
echo " Space Pirate's Arena — pi-remote SSH Diagnostic"
echo " Alias: ${SSH_ALIAS} | Web: ${SPA_HOST} | SSH: ${SSH_HOST}"
echo "============================================================================"

echo ""
echo "=== 1. SSH Config & cloudflared Client ==="
if command -v ssh >/dev/null 2>&1; then
  ssh -G "${SSH_ALIAS}" 2>&1 | grep -E '^(hostname|user|port|proxycommand) ' | redact_secrets || true
else
  echo "ssh not found in PATH"
fi

if command -v cloudflared >/dev/null 2>&1; then
  echo "cloudflared path: $(command -v cloudflared)"
  cloudflared --version 2>&1 || true
else
  echo "WARNING: cloudflared not found in PATH"
fi

echo ""
echo "=== 2. DNS Resolution ==="
for host in "${SPA_HOST}" "${SSH_HOST}"; do
  printf '%s -> ' "${host}"
  if command -v getent >/dev/null 2>&1; then
    addrs="$(getent ahosts "${host}" 2>/dev/null | awk '{print $1}' | sort -u | paste -sd ', ' -)"
    echo "${addrs:-<unresolved>}"
  elif command -v dig >/dev/null 2>&1; then
    addrs="$(dig +short "${host}" 2>/dev/null | paste -sd ', ' -)"
    echo "${addrs:-<unresolved>}"
  else
    echo "<no getent/dig available>"
  fi
done

echo ""
echo "=== 3. Tunnel Health Check (https://${SPA_HOST}) ==="
SPA_OUT="$(curl -sS --max-time 8 -D - -o /dev/null "https://${SPA_HOST}" 2>&1)"
printf '%s\n' "${SPA_OUT}" | tr -d '\r' | head -n 12
SPA_CODE="$(extract_http_code "${SPA_OUT}")"
SPA_SERVER="$(extract_header "${SPA_OUT}" "server")"

echo ""
echo "=== 4. SSH Endpoint Plain HTTPS Check (https://${SSH_HOST}) ==="
SSH_OUT="$(curl -sS --max-time 8 -D - -o /dev/null "https://${SSH_HOST}" 2>&1)"
printf '%s\n' "${SSH_OUT}" | tr -d '\r' | head -n 15
SSH_CODE="$(extract_http_code "${SSH_OUT}")"
SSH_SERVER="$(extract_header "${SSH_OUT}" "server")"
SSH_LOCATION="$(extract_header "${SSH_OUT}" "location")"

echo ""
echo "=== 5. SSH Endpoint WebSocket Upgrade Probe (https://${SSH_HOST}) ==="
WS_OUT="$(curl --http1.1 -sS --max-time 5 -D - -o /dev/null \
  -H "Connection: Upgrade" \
  -H "Upgrade: websocket" \
  -H "Sec-WebSocket-Version: 13" \
  -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" \
  "https://${SSH_HOST}" 2>&1)"
printf '%s\n' "${WS_OUT}" | tr -d '\r' | head -n 15
WS_CODE="$(extract_http_code "${WS_OUT}")"
WS_LOCATION="$(extract_header "${WS_OUT}" "location")"

echo ""
echo "=== 6. Verbose SSH Probe (non-interactive, 8s timeout) ==="
SSH_VERBOSE="$(ssh -v -o BatchMode=yes -o ConnectTimeout=8 "${SSH_ALIAS}" exit </dev/null 2>&1 || true)"
printf '%s\n' "${SSH_VERBOSE}" | redact_secrets | grep -Ei 'Executing proxy command|websocket|bad handshake|cloudflare|access|redirect|status|error|err|denied|closed|timeout|banner|kex_exchange|connect' | tail -n 25 || true

echo ""
echo "=== 7. Diagnosis Summary ==="
echo "Web status (${SPA_HOST}):       ${SPA_CODE:-<none>} (server: ${SPA_SERVER:-<none>})"
echo "SSH HTTP status (${SSH_HOST}):  ${SSH_CODE:-<none>} (server: ${SSH_SERVER:-<none>})"
echo "SSH WS Upgrade status:          ${WS_CODE:-<none>}"
if [[ -n "${SSH_LOCATION}" ]]; then
  echo "SSH HTTP Location header:       ${SSH_LOCATION}"
fi
if [[ -n "${WS_LOCATION}" && "${WS_LOCATION}" != "${SSH_LOCATION}" ]]; then
  echo "SSH WS Location header:         ${WS_LOCATION}"
fi

echo ""
if printf '%s\n' "${SSH_VERBOSE}" | grep -Eqi 'compat_banner:|Remote protocol version'; then
  echo "-> RESULT: Tunnel & Cloudflare Access WebSocket handshake SUCCEEDED (reached remote sshd)."
  echo "   Run 'ssh ${SSH_ALIAS}' interactively (BatchMode=yes in section 6 skips password/key prompts)."
elif [[ -z "${SPA_CODE}" && -z "${SSH_CODE}" ]]; then
  echo "-> LIKELY CAUSE: Network/DNS/TLS blocked before reaching Cloudflare."
  echo "   Test on a phone hotspot or check VPN/captive portal."
elif [[ "${SPA_CODE}" == "530" || "${SPA_CODE}" == "502" ]]; then
  echo "-> LIKELY CAUSE: Pi cloudflared tunnel is down or unreachable at home (HTTP ${SPA_CODE})."
  echo "   Both web and SSH share the same tunnel; check Pi power/ethernet/cloudflared at home."
elif [[ "${SSH_CODE}" == "302" || "${WS_CODE}" == "302" || "${SSH_CODE}" == "403" || "${WS_CODE}" == "403" ]] \
  || [[ "${SSH_LOCATION}${WS_LOCATION}" == *cloudflareaccess.com* ]]; then
  echo "-> LIKELY CAUSE: Cloudflare Access auth/policy rejected or redirected the connection."
  echo "   Run: cloudflared access login https://${SSH_HOST}"
  echo "   Also check Zero Trust Access policy (e.g. home IP bypass vs remote IP rules)."
elif [[ "${SPA_CODE}" == "200" && ( "${SSH_CODE}" == "502" || "${SSH_CODE}" == "530" || "${WS_CODE}" == "502" || "${WS_CODE}" == "530" ) ]]; then
  echo "-> LIKELY CAUSE: Pi tunnel is UP (web=200), but ssh://127.0.0.1:22 or ssh ingress returned ${WS_CODE:-$SSH_CODE}."
  echo "   Check sshd and /etc/cloudflared/config.yml on the Pi."
elif [[ "${WS_CODE}" == "101" ]]; then
  echo "-> RESULT: Raw WebSocket upgrade to ${SSH_HOST} succeeded (101 Switching Protocols)."
  echo "   Check section 1 & 6 above for SSH ProxyCommand, cloudflared version, or SSH key auth issues."
elif [[ "${SPA_SERVER,,}" != *"cloudflare"* || "${SSH_SERVER,,}" != *"cloudflare"* ]]; then
  echo "-> LIKELY CAUSE: Non-Cloudflare server intercepted the HTTPS request (captive portal / corporate proxy)."
  echo "   Test on a phone hotspot to confirm."
else
  echo "-> LIKELY CAUSE: Current Wi-Fi/proxy may be interfering with WebSocket upgrades or Cloudflare returned HTTP ${WS_CODE:-$SSH_CODE}."
  echo "   Test on a phone hotspot, and share the output above for a deeper look."
fi
