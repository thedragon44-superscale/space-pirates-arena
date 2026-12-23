#!/usr/bin/env bash
# ============================================================================
# Space Pirate's Arena — Switch Raspberry Pi cloudflared from HTTP/2 to QUIC
#
# Performs a safe, reversible switch over LAN SSH (admin@streetcode101.local):
#   1. Backs up /etc/cloudflared/config.yml and http2.conf (preserving originals)
#   2. Persists 7.5 MB kernel UDP socket buffers for QUIC (/etc/sysctl.d/99-cloudflared-quic.conf)
#   3. Updates config.yml and systemd drop-in from http2 -> quic (keeps --edge-ip-version 4)
#   4. Reloads systemd, restarts cloudflared, and prints live protocol=quic confirmation
#
# Usage:
#   ./scripts/pi_switch_cloudflared_quic.sh              # switch to QUIC (LAN default)
#   ./scripts/pi_switch_cloudflared_quic.sh --rollback   # restore backed-up HTTP/2 configs
#   ./scripts/pi_switch_cloudflared_quic.sh --host admin@192.168.1.50
# ============================================================================
set -euo pipefail

PI_SSH_HOST="${PI_SSH_HOST:-admin@streetcode101.local}"
MODE="quic"
ALLOW_REMOTE=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    --rollback)
      MODE="rollback"
      shift
      ;;
    --host)
      PI_SSH_HOST="${2:-}"
      shift 2
      ;;
    --allow-remote)
      ALLOW_REMOTE=true
      shift
      ;;
    -h|--help)
      sed -n '2,17p' "$0"
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 2
      ;;
  esac
done

if [[ "$PI_SSH_HOST" == "pi-remote" ]] && [[ "$ALLOW_REMOTE" != "true" ]]; then
  echo "Refusing to restart cloudflared over tunneled SSH alias 'pi-remote'." >&2
  echo "Run over LAN (default: admin@streetcode101.local) or pass --allow-remote if intended." >&2
  exit 2
fi

if [[ "$MODE" == "rollback" ]]; then
  echo "=== Rolling back cloudflared to HTTP/2 on ${PI_SSH_HOST} ==="
  ssh -t -o ConnectTimeout=10 "$PI_SSH_HOST" '
set -euo pipefail
if [[ ! -f /etc/cloudflared/config.yml.bak.http2 ]] || [[ ! -f /etc/systemd/system/cloudflared.service.d/http2.conf.bak ]]; then
  echo "Backup files not found (.bak.http2 / .bak); aborting rollback." >&2
  exit 1
fi
sudo cp /etc/cloudflared/config.yml.bak.http2 /etc/cloudflared/config.yml
sudo cp /etc/systemd/system/cloudflared.service.d/http2.conf.bak /etc/systemd/system/cloudflared.service.d/http2.conf
sudo systemctl daemon-reload
sudo systemctl restart cloudflared
sleep 4
sudo journalctl -u cloudflared -n 25 --no-pager | grep -Ei "protocol|quic|http2|registered|error" || true
'
  exit 0
fi

echo "=== Switching cloudflared from HTTP/2 -> QUIC on ${PI_SSH_HOST} ==="
ssh -t -o ConnectTimeout=10 "$PI_SSH_HOST" '
set -euo pipefail

# 1. Preserve original HTTP/2 backups once
if [[ ! -f /etc/cloudflared/config.yml.bak.http2 ]]; then
  sudo cp /etc/cloudflared/config.yml /etc/cloudflared/config.yml.bak.http2
fi
if [[ ! -f /etc/systemd/system/cloudflared.service.d/http2.conf.bak ]]; then
  sudo cp /etc/systemd/system/cloudflared.service.d/http2.conf /etc/systemd/system/cloudflared.service.d/http2.conf.bak
fi

# 2. Set recommended 7.5 MB UDP buffers for QUIC (persisted across reboots)
printf "net.core.rmem_max=7500000\nnet.core.wmem_max=7500000\n" | sudo tee /etc/sysctl.d/99-cloudflared-quic.conf >/dev/null
sudo /usr/sbin/sysctl --system | grep -E "rmem_max|wmem_max" || true

# 3. Switch config.yml & systemd drop-in from http2 -> quic (keeping --edge-ip-version 4)
sudo sed -i "s/^protocol:[[:space:]]*http2/protocol: quic/" /etc/cloudflared/config.yml
sudo tee /etc/systemd/system/cloudflared.service.d/http2.conf >/dev/null <<EOF
[Service]
ExecStart=
ExecStart=/usr/bin/cloudflared --no-autoupdate tunnel --protocol quic --edge-ip-version 4 --config /etc/cloudflared/config.yml run
EOF

# 4. Reload, restart, and verify protocol=quic
sudo systemctl daemon-reload
sudo systemctl restart cloudflared
sleep 4
echo "=== Verified cloudflared status ==="
systemctl is-active cloudflared
sudo journalctl -u cloudflared -n 30 --no-pager | grep -Ei "protocol|quic|http2|registered|error" || true
'
