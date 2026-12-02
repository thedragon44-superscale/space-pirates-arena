# Space Pirate's Arena

Standalone full-stack **Space Pirate's Arena** repository — React + TypeScript + WebGL2/Canvas2D + Tauri v2 client paired with a purified 60Hz authoritative Go + FlatBuffers + PostgreSQL backend.

## Architecture
- **Frontend Client (`src/`)**: Lobby, 4-seat docking bays, 60Hz FlatBuffers WebSocket viewport, Arena Garage loadouts, SPA Admin Dashboard (Rulesets, Units, Resources, AI Presets, Per-Map Floating Spawn Pools, Canon Lore & AI Naval Commanders), and Arena Map/Blueprint Builder.
- **Purified Go Backend (`backend/`)**: Dedicated Space Pirate's Arena server (`space-pirates-arena-server`) — free of all legacy Casino, TDM, Sandbox, Basic Match, and Wallet modules.
  - WebSocket: `/ws/arena/space-pirates` (60Hz FlatBuffers)
  - Auth & Session: `/api/login`, `/api/register`, `/api/me`, `/api/admin/players`
  - Arena Gameplay & Admin: `/api/arena/sp/*`, `/api/admin/arena/sp/*`
  - Environment & Maps: `/api/env/blueprints`, `/api/env/placements`, `/api/maps`, `/api/map-detail`, `/api/templates`
- **Clean PostgreSQL Schema (`backend/migrations/`)**: Exactly **16 pure Space Pirate's Arena tables** in database `space_pirates_arena` (down from 36 legacy tables):
  - `players`, `unit_templates`
  - `env_blueprints`, `maps`, `map_env_placements`, `map_env_spawn_pool`
  - `spa_rulesets`, `spa_resources`, `spa_unit_configs`, `spa_ai_presets`, `spa_player_loadouts`
  - `lore_planets`, `lore_nations`, `lore_navies`, `lore_naval_ranks`, `spa_ai_commanders`

## Local Laptop Development

### 1. Initialize Clean Database (`space_pirates_arena`)
```bash
createdb -h 127.0.0.1 -U gameadmin space_pirates_arena
psql "postgres://gameadmin:YOUR_PASSWORD@127.0.0.1:5432/space_pirates_arena?sslmode=disable" -f backend/migrations/001_spa_schema.sql
psql "postgres://gameadmin:YOUR_PASSWORD@127.0.0.1:5432/space_pirates_arena?sslmode=disable" -f backend/migrations/002_spa_seed_merged.sql
```

### 2. Run Go Backend
```bash
cp backend/.env.example backend/.env   # set DATABASE_URL & AUTH_SECRET
cd backend
go test -v ./...
go run ./cmd/server
```

### 3. Run Frontend / Tauri Desktop Client
```bash
npm install
npm run dev          # Vite web dev server
npm run tauri:build  # Standalone desktop executable (src-tauri/target/release/bundle/)
```

## Raspberry Pi Migration & Deployment
On the Raspberry Pi (`streetcode101.local`), pull this repository and run the turnkey migration & build script:
```bash
git clone https://github.com/thedragon44-superscale/space-pirates-arena.git
cd space-pirates-arena
PGPASSWORD=YOUR_PI_DB_PASSWORD ./scripts/deploy_pi_db.sh
```
This automatically backs up any existing `spacetactics` DB, creates the clean 16-table `space_pirates_arena` DB, applies the merged schema & seed (including the `Thera Voss` harvester fix), migrates any extra player accounts/loadouts from `spacetactics`, runs Go tests, compiles `backend/server`, and updates `backend/.env`.

## Regenerate FlatBuffers TypeScript Bindings
```bash
npm run flatc:ts
```
