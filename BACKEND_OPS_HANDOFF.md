# Backend Ops Handoff — Space Pirate's Arena (Raspberry Pi 5)

> **Purpose:** Reference guide for future agent sessions and operators managing SSH access (`pi-remote` / LAN), PostgreSQL migrations, Nginx, Cloudflare Tunnel (`cloudflared`), and Go backend restarts.
>
> **Security Note:** This file intentionally contains **no passwords, `AUTH_SECRET`, or tunnel credential tokens**. All database commands source `DATABASE_URL` directly from `/home/admin/space-pirates-arena/backend/.env` on the Pi.

---

## 1. Host, SSH & Filesystem Topology

| Item | Value |
| :--- | :--- |
| **Public URL** | `https://spa.streetcode101.com` |
| **Pi Hostname / OS** | `streetcode101` (Raspberry Pi 5, Linux ARM64, wired `eth0`) |
| **Pi SSH User** | `admin` |
| **Remote SSH Alias (WAN)** | `pi-remote` (routes through Cloudflare Access SSH `ssh.streetcode101.com`) |
| **Direct LAN SSH (Home)** | `admin@streetcode101.local` (`192.168.1.50`) |
| **Pi Repo Path** | `/home/admin/space-pirates-arena` *(note hyphens, not underscores)* |
| **Go Backend Dir** | `/home/admin/space-pirates-arena/backend` |
| **Go Server Binary** | `/home/admin/space-pirates-arena/backend/server` *(gitignored; rebuilt on Pi)* |
| **Go Env File** | `/home/admin/space-pirates-arena/backend/.env` *(gitignored; holds `DATABASE_URL`, `SERVER_ADDR`, `AUTH_SECRET`)* |
| **Nginx Web Root** | `/home/admin/space-pirates-arena/dist` *(gitignored; locked Player bundle `VITE_ENABLE_ADMIN_TOOLS=false`)* |

### Agent Command Discipline (from `GEMINI.md`)
- Never execute `ssh`, `git push`, `cloudflared` changes, or destructive SQL (`DROP`, `TRUNCATE`, `DELETE` on prod data) autonomously — output exact commands in a single code block for the user to run, or invoke the repo scripts after explicit user confirmation.
- When running commands over `ssh -t` that invoke `sudo`, pass the remote script via `bash -c <quoted>` (not stdin heredoc) so OpenSSH allocates a PTY cleanly for `sudo` password prompts.

---

## 2. Live Traffic Stack

```
Browser / Tauri Client
  -> https://spa.streetcode101.com (Cloudflare Edge)
  -> Cloudflare Tunnel (cloudflared, forced --protocol http2, 4 TCP/HTTP2 connections)
  -> Nginx on Pi (127.0.0.1:80, /etc/nginx/sites-enabled/spa.streetcode101.com)
       ├── /          -> /home/admin/space-pirates-arena/dist/index.html (SPA fallback)
       ├── /assets/   -> /home/admin/space-pirates-arena/dist/assets/ (immutable 1y cache)
       ├── /api/      -> http://127.0.0.1:8080 (Go REST API, proxy_read_timeout 60s)
       └── /ws/       -> http://127.0.0.1:8080 (Go binary FlatBuffers WebSockets, 3600s timeout, buffering off)
  -> Go Server (space-pirates-arena.service, :8080)
  -> PostgreSQL 127.0.0.1:5432 (database: space_pirates_arena, user: gameadmin)
```

---

## 3. PostgreSQL Database & Migrations

### Connection Details (Non-Secret)
- **Host / Port:** `127.0.0.1:5432`
- **Database:** `space_pirates_arena`
- **Role:** `gameadmin` (loaded via `DATABASE_URL` in `/home/admin/space-pirates-arena/backend/.env`; template in `backend/.env.example`)
- **Pool Config (`backend/internal/db/postgres.go`):** `MaxOpenConns=25`, `MaxIdleConns=10`, `ConnMaxLifetime=5m`
- **In-Memory Caches Hydrated on Boot:**
  - `db.Templates` (`unit_templates`)
  - `db.EnvCache` (`env_blueprints`, `map_env_spawn_pool`, etc.)
  - `db.SPACache` (`spa_rulesets`, `spa_resources`, `spa_unit_configs`, `spa_ai_presets`)
  - `db.LoreAICache` (`lore_planets`, `lore_nations`, `lore_navies`, `lore_naval_ranks`, `spa_ai_commanders`)
  - `db.CampaignCache` (`campaigns`, `campaign_missions`, `narrative_characters`, `narrative_expressions`, `cutscenes`, `cutscene_beats`, `telemetry_barks`)
  - **Important:** After running any SQL migration that alters cached tables or seed rows, always restart `space-pirates-arena` so Go reloads all in-memory caches cleanly.

### Current Migration Sequence (`backend/migrations/`)
All migrations must be idempotent (`IF NOT EXISTS`, `ON CONFLICT DO NOTHING`) and numbered sequentially:
- `001_spa_schema.sql`
- `002_spa_seed_merged.sql`
- `003_campaign_narrative_schema.sql`
- `004_campaign_beta_seed.sql`
- `005_narrative_assets.sql`
- `006_expression_framing.sql`
- `007_square_arena_maps.sql`
- `008_squad_only_ai_commanders.sql`
- `009_widescreen_arena_maps.sql`
- `010_map_seat_anchors.sql`
- `011_skirmish_modes_and_command_bases.sql`
- `012_ai_commander_flagship_nav_triggers.sql`
- `013_spa_unit_size_px.sql`
- *(Next new migration should be `014_<description>.sql`.)*

### Safe Migration Runbook on Pi (Backup -> Apply -> Verify -> Restart Go)
```bash
ssh -t pi-remote 'bash -c '\''
set -euo pipefail
cd /home/admin/space-pirates-arena
git pull --ff-only

set -a
source /home/admin/space-pirates-arena/backend/.env
set +a

# 1. Pre-migration backup
mkdir -p /home/admin/space-pirates-arena/backups
pg_dump "${DATABASE_URL}" -Fc -f "/home/admin/space-pirates-arena/backups/pre_mig_$(date +%Y%m%d_%H%M%S).dump"

# 2. Apply specific idempotent migration(s) — replace filename as needed
psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -f /home/admin/space-pirates-arena/backend/migrations/013_your_migration.sql

# 3. Rebuild Go backend (if code changed) and restart to rehydrate in-memory caches
cd /home/admin/space-pirates-arena/backend
go test ./...
go build -o server ./cmd/server
sudo systemctl restart space-pirates-arena
sleep 1
sudo systemctl is-active space-pirates-arena
curl -fsS http://127.0.0.1:8080/api/arena/sp/config >/dev/null && echo "OK: backend healthy"
'\'''
```

### Quick Read-Only DB Inspection on Pi
```bash
ssh pi-remote 'sudo -u postgres psql -d space_pirates_arena -c "\dt" -c "SELECT pid, state, now() - query_start AS dur, left(query, 80) FROM pg_stat_activity WHERE datname = current_database();"'
```

---

## 4. Nginx Configuration

- **Active Site Config:** `/etc/nginx/sites-enabled/spa.streetcode101.com`
- **Logs:** `/var/log/nginx/access.log` and `/var/log/nginx/error.log`

### Active Server Block Summary
```nginx
server {
    listen 80;
    server_name spa.streetcode101.com;

    root /home/admin/space-pirates-arena/dist;
    index index.html;

    gzip on;
    gzip_vary on;
    gzip_proxied any;
    gzip_comp_level 5;
    gzip_min_length 1024;
    gzip_types text/plain text/css application/javascript application/json image/svg+xml;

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

    location /api/ {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }

    location ^~ /assets/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        try_files $uri =404;
    }

    location ~* \.(mp3|ogg|wav|png|webp|svg|ico|woff2?)$ {
        expires 30d;
        add_header Cache-Control "public";
        try_files $uri =404;
    }

    location = /index.html {
        add_header Cache-Control "no-cache";
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

### Important Nginx Notes
- **CORS:** Do **not** add `Access-Control-Allow-Origin` headers in Nginx — Go's `enableCORS()` already emits `Access-Control-Allow-Origin: *` and `Access-Control-Max-Age: 86400`. Duplicating them breaks cross-origin Tauri/browser fetches.
- **Known Caveat (`/assets/narrative/`):** `location ^~ /assets/` currently matches `/assets/narrative/*` and returns `404` against `dist/` before reaching Go's `NarrativeAssetsStaticHandler` (`backend/cmd/server/main.go`). If uploaded narrative portraits/media are served via `/assets/narrative/`, add a `location ^~ /assets/narrative/ { proxy_pass http://127.0.0.1:8080; ... }` block **above** `location ^~ /assets/` (and set `client_max_body_size 10m;` if uploading files >1 MB).
- **Safe Validate & Reload:**
  ```bash
  ssh -t pi-remote 'sudo nginx -t && sudo systemctl reload nginx'
  ```

---

## 5. Cloudflare Tunnel (`cloudflared`)

- **Tunnel Config:** `/etc/cloudflared/config.yml`
  - `spa.streetcode101.com` -> `http://127.0.0.1:80`
  - `ssh.streetcode101.com` -> `ssh://127.0.0.1:22`
  - *(Also routes sibling hostnames `streetcode101.com`, `www.streetcode101.com`, `chat.streetcode101.com`, `s3.streetcode101.com`.)*
- **Critical Systemd Drop-In:** `/etc/systemd/system/cloudflared.service.d/http2.conf`
  ```ini
  [Service]
  ExecStart=
  ExecStart=/usr/bin/cloudflared --no-autoupdate tunnel --config /etc/cloudflared/config.yml run --protocol http2
  ```
  - **Why this drop-in must stay:** The base `cloudflared.service` passes `--protocol auto` on the CLI, which overrides `protocol: http2` in `config.yml` and negotiates UDP/QUIC. Home router NAT drops idle QUIC bindings, causing `connIndex=3` stalls (`408`, Cloudflare `524`, SSH banner timeouts). With the drop-in, all 4 tunnel connections (`connIndex=0..3`) run stably over TCP/HTTP2.
- **Do NOT restart `cloudflared` synchronously over `pi-remote`:** Restarting `cloudflared` severs the active `ssh.streetcode101.com` tunnel session. Restart `cloudflared` over LAN (`admin@streetcode101.local`) or use `scripts/fix_pi_tunnel.sh`.
- **DNS Note:** Pi `/etc/resolv.conf` lists `192.168.1.254` ahead of `1.1.1.1`, which can produce occasional harmless `lookup region1.v2.argotunnel.com: i/o timeout` log lines before failing over to `1.1.1.1`.

---

## 6. Systemd Services & Repo Automation Scripts

### Systemd Units on Pi
- `space-pirates-arena` (`/etc/systemd/system/space-pirates-arena.service` — `User=admin`, `WorkingDirectory=/home/admin/space-pirates-arena/backend`, `ExecStart=.../backend/server`)
- `nginx`
- `cloudflared`
- `postgresql`

### Restart & Status Commands
```bash
# Safe over pi-remote (restarts Go + reloads Nginx without dropping SSH tunnel)
ssh -t pi-remote 'sudo systemctl daemon-reload && sudo systemctl restart space-pirates-arena && sudo nginx -t && sudo systemctl reload nginx && sudo systemctl is-active space-pirates-arena nginx cloudflared postgresql'

# Full stack restart including cloudflared (run over LAN)
ssh -t admin@streetcode101.local 'sudo systemctl daemon-reload && sudo systemctl restart space-pirates-arena && sudo nginx -t && sudo systemctl reload nginx && sudo systemctl restart cloudflared && sleep 4 && sudo systemctl is-active space-pirates-arena nginx cloudflared postgresql'

# Tail Go + Nginx + cloudflared logs
ssh pi-remote 'journalctl -u space-pirates-arena -n 30 --no-pager; echo "--- NGINX ERR ---"; sudo tail -n 20 /var/log/nginx/error.log; echo "--- CLOUDFLARED ---"; journalctl -u cloudflared -n 20 --no-pager'
```

### Existing Local Helper Scripts (Run From Laptop Repo Root)
| Script | Purpose |
| :--- | :--- |
| `./scripts/deploy_pi_release.sh` | Full post-push deploy: builds locked Player `dist/` (`npm run build:player`), `rsync`s `dist/` via SSH ControlMaster, runs `git pull`, `go test ./...`, `go build -o server ./cmd/server`, restarts `space-pirates-arena`, reloads `nginx`, restarts `cloudflared` on LAN (auto-skips if `--host pi-remote`), and checks local + live health. |
| `./scripts/fix_pi_tunnel.sh` | Re-applies `/etc/systemd/system/cloudflared.service.d/http2.conf` and restarts `cloudflared` (default LAN `admin@streetcode101.local`). |
| `./run.sh --pi-diag` | Pulls Nginx `access.log`, `cloudflared` logs/config, `uptime`, `free -h`, and active `pg_stat_activity` rows (`PI_SSH_HOST=admin@streetcode101.local ./run.sh --pi-diag` for LAN). |
| `./run.sh --all` | Builds desktop Tauri Player + Admin `.deb` bundles (requires matching versions in `package.json`, `src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml`). **Note:** leaves local `dist/` as Admin — always use `npm run build:player` or `deploy_pi_release.sh` when updating the Pi web bundle. |
| `./scripts/setup_pi_service.sh` | Provisions/resets `/etc/systemd/system/space-pirates-arena.service` on the Pi. |
