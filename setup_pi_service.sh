#!/usr/bin/env bash
set -euo pipefail

# Space Pirate's Arena — Switch Raspberry Pi systemd service to the purified server
# Copy/paste this file or run directly on the Pi:
#   chmod +x setup_pi_service.sh && ./setup_pi_service.sh

APP_DIR="/home/admin/space-pirates-arena/backend"
SERVICE_NAME="space-pirates-arena"

echo "Stopping any legacy services on port 8080..."
for old_svc in fleets-mercy space-tactics spacetactics space-pirates; do
  if systemctl list-unit-files "${old_svc}.service" --no-legend 2>/dev/null | grep -q "${old_svc}"; then
    echo "  -> Disabling legacy service: ${old_svc}"
    sudo systemctl disable --now "${old_svc}" || true
  fi
done

echo "Writing /etc/systemd/system/${SERVICE_NAME}.service..."
sudo tee "/etc/systemd/system/${SERVICE_NAME}.service" > /dev/null <<EOF
[Unit]
Description=Space Pirate's Arena Game Server
After=network.target postgresql.service

[Service]
Type=simple
User=admin
WorkingDirectory=${APP_DIR}
ExecStart=${APP_DIR}/server
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF

echo "Reloading systemd and starting ${SERVICE_NAME}..."
sudo systemctl daemon-reload
sudo systemctl enable --now "${SERVICE_NAME}"
sleep 1
sudo systemctl status "${SERVICE_NAME}" --no-pager

echo ""
echo "Verifying live API on port 8080:"
curl -s http://127.0.0.1:8080/api/maps
echo ""
