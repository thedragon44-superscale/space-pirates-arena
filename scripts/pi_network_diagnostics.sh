#!/usr/bin/env bash
# ============================================================================
# Space Pirate's Arena — Read-Only Raspberry Pi Network & Cloudflared Diagnostics
#
# Runs non-destructive network checks on the Raspberry Pi over a single SSH
# connection to isolate whether WAN latency/jitter spikes originate from:
#   1. Pi Wi-Fi link / Wi-Fi power_save / Pi router hop
#   2. Pi ISP uplink (Pi -> 1.1.1.1)
#   3. cloudflared tunnel protocol (QUIC vs HTTP/2 fallback) or Cloudflare PoP
#   4. Local Pi Go/nginx loopback
#
# Usage:
#   ./scripts/pi_network_diagnostics.sh                    # LAN default: admin@streetcode101.local
#   ./scripts/pi_network_diagnostics.sh --remote           # Remote SSH alias: pi-remote
#   ./scripts/pi_network_diagnostics.sh --host <alias> --samples 30
#   PI_SSH_HOST=pi-remote ./scripts/pi_network_diagnostics.sh
# ============================================================================
set -euo pipefail

PI_SSH_HOST="${PI_SSH_HOST:-admin@streetcode101.local}"
SAMPLES="${SAMPLES:-20}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --remote)
      PI_SSH_HOST="pi-remote"
      shift
      ;;
    --host)
      PI_SSH_HOST="${2:-}"
      shift 2
      ;;
    --samples)
      SAMPLES="${2:-20}"
      shift 2
      ;;
    -h|--help)
      sed -n '2,18p' "$0"
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 2
      ;;
  esac
done

if ! [[ "$SAMPLES" =~ ^[0-9]+$ ]] || (( SAMPLES < 5 || SAMPLES > 100 )); then
  echo "Invalid --samples value (expected 5..100): $SAMPLES" >&2
  exit 2
fi

echo "=== Connecting to ${PI_SSH_HOST} (read-only diagnostics, ${SAMPLES} ping samples) ==="

ssh -o ConnectTimeout=10 "$PI_SSH_HOST" "SAMPLES=${SAMPLES} bash -s" <<'REMOTE_EOF'
set -u

echo "=== 1. HOST & ACTIVE ROUTE ==="
echo "Host: $(hostname) | $(uname -srm) | UTC: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
ROUTE_LINE="$(ip route get 1.1.1.1 2>/dev/null | head -n1 || true)"
echo "Route: ${ROUTE_LINE:-unknown}"
IFACE="$(printf '%s\n' "$ROUTE_LINE" | awk '{for(i=1;i<=NF;i++) if($i=="dev") print $(i+1)}' | head -n1)"
GW="$(printf '%s\n' "$ROUTE_LINE" | awk '{for(i=1;i<=NF;i++) if($i=="via") print $(i+1)}' | head -n1)"
echo "Active Interface: ${IFACE:-unknown} | Gateway: ${GW:-unknown}"

if [[ -n "${IFACE:-}" ]]; then
  if [[ -d "/sys/class/net/${IFACE}/wireless" ]] || [[ "$IFACE" == wl* ]]; then
    echo "Link Type: Wi-Fi"
    if command -v iw >/dev/null 2>&1; then
      iw dev "$IFACE" link 2>/dev/null | grep -Ev '^\s*SSID:' || true
      iw dev "$IFACE" get power_save 2>/dev/null || true
    elif command -v iwconfig >/dev/null 2>&1; then
      iwconfig "$IFACE" 2>/dev/null | grep -Ei 'Frequency|Bit Rate|Power Management|Signal level' || true
    fi
  else
    echo "Link Type: Ethernet / Non-Wi-Fi"
    if command -v ethtool >/dev/null 2>&1; then
      ethtool "$IFACE" 2>/dev/null | grep -Ei 'Speed:|Duplex:|Link detected:' || true
    fi
  fi
fi

run_ping_summary() {
  local label="$1"
  local target="$2"
  echo ""
  echo "=== ${label} (${target}, ${SAMPLES} samples @ 0.2s) ==="
  local out
  out="$(ping -n -c "$SAMPLES" -i 0.2 -W 2 "$target" 2>&1 || true)"
  printf '%s\n' "$out" | tail -n 3
  local spikes
  spikes="$(printf '%s\n' "$out" | awk -F'time=' 'NF>1 {split($2,a," "); if (a[1]+0 > 50) printf "%.1fms ", a[1]}')"
  if [[ -n "$spikes" ]]; then
    echo "Spikes >50ms: ${spikes}"
  else
    echo "Spikes >50ms: none"
  fi
}

if [[ -n "${GW:-}" ]]; then
  run_ping_summary "2. PI -> ROUTER GATEWAY" "$GW"
else
  echo ""
  echo "=== 2. PI -> ROUTER GATEWAY (skipped: gateway not detected) ==="
fi

run_ping_summary "3. PI -> CLOUDFLARE 1.1.1.1" "1.1.1.1"

echo ""
echo "=== 4. CLOUDFLARED STATUS, UNIT, CONFIG, UDP BUFFERS & DNS ==="
systemctl is-active cloudflared 2>/dev/null || true
ps -ef | grep -E '[c]loudflared' | head -n 5 || true
echo "--- systemctl cat cloudflared ---"
systemctl cat cloudflared --no-pager 2>/dev/null || sudo -n systemctl cat cloudflared --no-pager 2>/dev/null || echo "(unable to read cloudflared unit)"
echo "--- /etc/cloudflared/config.yml ---"
if [[ -r /etc/cloudflared/config.yml ]]; then
  cat /etc/cloudflared/config.yml
else
  sudo -n cat /etc/cloudflared/config.yml 2>/dev/null || echo "(unable to read /etc/cloudflared/config.yml without sudo)"
fi
echo "--- Kernel UDP Buffer Limits (QUIC) ---"
sysctl net.core.rmem_max net.core.wmem_max 2>/dev/null || true
echo "--- /etc/resolv.conf ---"
cat /etc/resolv.conf 2>/dev/null || true
CF_LOGS="$(journalctl -u cloudflared -n 120 --no-pager 2>/dev/null || sudo -n journalctl -u cloudflared -n 120 --no-pager 2>/dev/null || true)"
if [[ -n "$CF_LOGS" ]]; then
  echo "--- Recent cloudflared connection/protocol/error lines ---"
  printf '%s\n' "$CF_LOGS" | grep -Ei 'protocol|quic|http2|registered|location=|connIndex|error|fallback|timeout|unable|failed' | tail -n 25 || true
else
  echo "(journalctl -u cloudflared unreadable without sudo; run: sudo journalctl -u cloudflared -n 60 --no-pager)"
fi

echo ""
echo "=== 5. LOCALHOST BACKEND LOOPBACK ==="
if command -v curl >/dev/null 2>&1; then
  curl -sS -o /dev/null -w "127.0.0.1:8080/api/diagnostics/ping -> HTTP %{http_code} total=%{time_total}s\n" --max-time 3 http://127.0.0.1:8080/api/diagnostics/ping 2>&1 || true
fi
REMOTE_EOF
