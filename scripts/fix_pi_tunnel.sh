#!/usr/bin/env bash
# ============================================================================
# Space Pirate's Arena — Force cloudflared Tunnel to HTTP/2 + IPv4 on Raspberry Pi
#
# Replaces the systemd CLI override (`--protocol auto` / QUIC) with a clean
# systemd drop-in forcing `--edge-ip-version 4` and `--protocol http2` so
# idle UDP/QUIC streams and home-router IPv6 state resets stop stalling the
# tunnel (fixing Cloudflare 524/530s, Nginx 408s, and SSH bad handshakes).
#
# Usage:
#   ./scripts/fix_pi_tunnel.sh
#   ./scripts/fix_pi_tunnel.sh --host pi-remote
#   PI_SSH_HOST=admin@192.168.1.50 ./scripts/fix_pi_tunnel.sh
# ============================================================================
set -euo pipefail

PI_SSH_HOST="${PI_SSH_HOST:-admin@streetcode101.local}"

usage() {
  cat <<'EOF'
Usage: ./scripts/fix_pi_tunnel.sh [--host <user@host>] [-h|--help]

Applies a systemd drop-in on the Raspberry Pi forcing cloudflared to run with
--edge-ip-version 4 and --protocol http2 (instead of auto IPv6/QUIC), restarts
cloudflared, and prints recent tunnel logs plus /etc/resolv.conf.

Options:
  --host <target>  SSH destination (default: admin@streetcode101.local)
  -h, --help       Show this help message and exit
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

echo "==> Applying cloudflared HTTP/2 + IPv4 drop-in on ${PI_SSH_HOST}..."

REMOTE_CMD='set -euo pipefail
sudo mkdir -p /etc/systemd/system/cloudflared.service.d
sudo tee /etc/systemd/system/cloudflared.service.d/http2.conf >/dev/null <<'\''UNIT_EOF'\''
[Service]
ExecStart=
ExecStart=/usr/bin/cloudflared --no-autoupdate tunnel --edge-ip-version 4 --config /etc/cloudflared/config.yml run --protocol http2
UNIT_EOF
sudo systemctl daemon-reload
sudo systemctl restart cloudflared
sleep 4
echo ""
echo "=== EFFECTIVE CLOUDFLARED EXECSTART ==="
systemctl cat cloudflared | grep -E "^ExecStart=" || true
echo ""
echo "=== CLOUDFLARED STATUS ==="
sudo systemctl is-active cloudflared
echo ""
echo "=== CLOUDFLARED LOG (last 20) ==="
journalctl -u cloudflared -n 20 --no-pager
echo ""
echo "=== /etc/resolv.conf ==="
cat /etc/resolv.conf'

ssh -t -o ConnectTimeout=10 "${PI_SSH_HOST}" "bash -c $(printf '%q' "$REMOTE_CMD")"
