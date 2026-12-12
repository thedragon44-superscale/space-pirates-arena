#!/usr/bin/env bash
# ============================================================================
# Space Pirate's Arena — Raspberry Pi Nginx Config Updater
#
# Run directly on the Raspberry Pi:
#   bash /home/admin/space-pirates-arena/scripts/nginx_update.sh
#
# Updates /etc/nginx/sites-enabled/spa.streetcode101.com to:
#   1. Raise client_max_body_size to 30m (supports 12 MB images & 25 MB audio).
#   2. Proxy /assets/narrative/* directly to Go (:8080) above /assets/ and
#      static extension regexes so uploaded portraits/backdrops/audio load live.
#   3. Backup the prior config and auto-restore if `nginx -t` fails.
# ============================================================================
set -euo pipefail

CONF="${NGINX_CONF_PATH:-/etc/nginx/sites-enabled/spa.streetcode101.com}"
BACKUP="/tmp/spa.streetcode101.com.bak.$(date +%Y%m%d_%H%M%S)"

if [[ ! -e "$CONF" ]]; then
  echo "Error: Nginx config not found at $CONF" >&2
  exit 1
fi

sudo cp -L "$CONF" "$BACKUP"
echo "Backed up current config to $BACKUP"

sudo tee "$CONF" > /dev/null <<'EOF'
server {
    listen 80;
    server_name spa.streetcode101.com;

    root /home/admin/space-pirates-arena/dist;
    index index.html;

    client_max_body_size 30m;

    # Gzip compression for text/code/JSON assets behind Cloudflare Tunnel
    gzip on;
    gzip_vary on;
    gzip_proxied any;
    gzip_comp_level 5;
    gzip_min_length 1024;
    gzip_types text/plain text/css application/javascript application/json image/svg+xml;

    # Binary FlatBuffers WebSockets
    location /ws/ {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        tcp_nodelay on;
        proxy_buffering off;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }

    # REST API endpoints
    location /api/ {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        proxy_read_timeout 60s;
    }

    # Uploaded narrative & commander media served by Go backend
    location ^~ /assets/narrative/ {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        proxy_read_timeout 60s;
    }

    # Vite content-hashed bundles & sprites (never change for a given filename)
    location ^~ /assets/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        try_files $uri =404;
    }

    # Unhashed root media (audio themes, portraits, icons)
    location ~* \.(mp3|ogg|wav|png|webp|svg|ico|woff2?)$ {
        expires 30d;
        add_header Cache-Control "public";
        try_files $uri =404;
    }

    # Never cache the SPA entry point so new builds load right away
    location = /index.html {
        add_header Cache-Control "no-cache";
    }

    # React / Vite SPA fallback
    location / {
        try_files $uri $uri/ /index.html;
    }
}
EOF

if sudo nginx -t; then
  sudo systemctl reload nginx
  echo "✅ Nginx updated and reloaded successfully."
else
  echo "❌ nginx -t failed — restoring backup from $BACKUP..." >&2
  sudo cp "$BACKUP" "$CONF"
  sudo nginx -t
  exit 1
fi
