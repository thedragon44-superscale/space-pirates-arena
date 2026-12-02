#!/usr/bin/env bash
# ============================================================================
# Space Pirate's Arena — Raspberry Pi Clean Database & Backend Deploy Script
#
# Run directly on the Raspberry Pi after pulling this repository:
#   git clone https://github.com/thedragon44-superscale/space-pirates-arena.git
#   cd space-pirates-arena
#   PGPASSWORD=YOUR_DB_PASSWORD ./scripts/deploy_pi_db.sh
#
# What this script does:
#   1. Backs up any existing 'spacetactics' or 'space_pirates_arena' database.
#   2. Creates a clean 'space_pirates_arena' database (16 pure SPA tables).
#   3. Applies backend/migrations/001_spa_schema.sql and 002_spa_seed_merged.sql
#      (includes the Thera Voss Blueprint #14 gas_core -> gas_deep fix and
#      asteroid_belt allowed_object_types).
#   4. If legacy 'spacetactics' exists on this Pi, copies over any extra
#      player accounts & saved spa_player_loadouts that aren't in the seed.
#   5. Runs backend tests and compiles ./backend/server.
#   6. Ensures backend/.env points to space_pirates_arena.
# ============================================================================
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PGHOST="${PGHOST:-127.0.0.1}"
PGPORT="${PGPORT:-5432}"
PGUSER="${PGUSER:-gameadmin}"
PGPASSWORD="${PGPASSWORD:-}"
TARGET_DB="${TARGET_DB:-space_pirates_arena}"
LEGACY_DB="${LEGACY_DB:-spacetactics}"
SERVICE_NAME="${SERVICE_NAME:-space-pirates-arena}"
BACKUP_DIR="${REPO_ROOT}/backups"
STAMP="$(date +%Y%m%d_%H%M%S)"

if [[ -z "${PGPASSWORD}" ]]; then
  echo "❌ PGPASSWORD is required. Example:"
  echo "   PGPASSWORD=your_db_password ./scripts/deploy_pi_db.sh"
  exit 1
fi

export PGPASSWORD
PSQL_BASE="psql -h ${PGHOST} -p ${PGPORT} -U ${PGUSER}"
PGDUMP_BASE="pg_dump -h ${PGHOST} -p ${PGPORT} -U ${PGUSER}"

mkdir -p "${BACKUP_DIR}"

echo "📦 [1/6] Checking for existing databases to back up..."
if ${PSQL_BASE} -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='${LEGACY_DB}'" | grep -q 1; then
  echo "  -> Backing up legacy '${LEGACY_DB}' to ${BACKUP_DIR}/${LEGACY_DB}_${STAMP}.sql"
  ${PGDUMP_BASE} -d "${LEGACY_DB}" > "${BACKUP_DIR}/${LEGACY_DB}_${STAMP}.sql"
  HAS_LEGACY=1
else
  HAS_LEGACY=0
fi

if ${PSQL_BASE} -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='${TARGET_DB}'" | grep -q 1; then
  echo "  -> Backing up existing '${TARGET_DB}' to ${BACKUP_DIR}/${TARGET_DB}_${STAMP}.sql"
  ${PGDUMP_BASE} -d "${TARGET_DB}" > "${BACKUP_DIR}/${TARGET_DB}_${STAMP}.sql"
  echo "  -> Terminating active connections and recreating '${TARGET_DB}'..."
  ${PSQL_BASE} -d postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${TARGET_DB}' AND pid <> pg_backend_pid();"
  ${PSQL_BASE} -d postgres -c "DROP DATABASE ${TARGET_DB};"
fi

echo "🗄️  [2/6] Creating clean database '${TARGET_DB}' owned by '${PGUSER}'..."
${PSQL_BASE} -d postgres -c "CREATE DATABASE ${TARGET_DB} OWNER ${PGUSER};"

echo "📐 [3/6] Applying schema, merged seed data, and campaign narrative migrations..."
${PSQL_BASE} -d "${TARGET_DB}" -v ON_ERROR_STOP=1 -f "${REPO_ROOT}/backend/migrations/001_spa_schema.sql"
${PSQL_BASE} -d "${TARGET_DB}" -v ON_ERROR_STOP=1 -f "${REPO_ROOT}/backend/migrations/002_spa_seed_merged.sql"
${PSQL_BASE} -d "${TARGET_DB}" -v ON_ERROR_STOP=1 -f "${REPO_ROOT}/backend/migrations/003_campaign_narrative_schema.sql"
${PSQL_BASE} -d "${TARGET_DB}" -v ON_ERROR_STOP=1 -f "${REPO_ROOT}/backend/migrations/004_campaign_beta_seed.sql"
${PSQL_BASE} -d "${TARGET_DB}" -v ON_ERROR_STOP=1 -f "${REPO_ROOT}/backend/migrations/005_narrative_assets.sql"
${PSQL_BASE} -d "${TARGET_DB}" -v ON_ERROR_STOP=1 -f "${REPO_ROOT}/backend/migrations/006_expression_framing.sql"

if [[ "${HAS_LEGACY}" -eq 1 ]]; then
  echo "🔄 [4/6] Importing any extra players & SPA loadouts from legacy '${LEGACY_DB}'..."
  EXTRA_PLAYERS_SQL="${BACKUP_DIR}/extra_players_${STAMP}.sql"
  ${PSQL_BASE} -d "${LEGACY_DB}" -At -c "
    SELECT format(
      'INSERT INTO public.players (username, password_hash, role, is_active) VALUES (%L, %L, %L, %L) ON CONFLICT (username) DO NOTHING;',
      username, password_hash, role, is_active
    )
    FROM public.players
    ORDER BY id;
  " > "${EXTRA_PLAYERS_SQL}"
  if [[ -s "${EXTRA_PLAYERS_SQL}" ]]; then
    ${PSQL_BASE} -d "${TARGET_DB}" -v ON_ERROR_STOP=1 -f "${EXTRA_PLAYERS_SQL}"
  fi

  EXTRA_LOADOUTS_SQL="${BACKUP_DIR}/extra_loadouts_${STAMP}.sql"
  ${PSQL_BASE} -d "${LEGACY_DB}" -At -c "
    SELECT format(
      'INSERT INTO public.spa_player_loadouts (player_id, slot_index, name, individual_units, squads, battalions) ' ||
      'SELECT p.id, %s, %L, %L::jsonb, %L::jsonb, %L::jsonb FROM public.players p WHERE p.username = %L ' ||
      'ON CONFLICT (player_id, slot_index) DO NOTHING;',
      l.slot_index, l.name, l.individual_units::text, l.squads::text, l.battalions::text, p.username
    )
    FROM public.spa_player_loadouts l
    JOIN public.players p ON p.id = l.player_id
    ORDER BY l.loadout_id;
  " > "${EXTRA_LOADOUTS_SQL}"
  if [[ -s "${EXTRA_LOADOUTS_SQL}" ]]; then
    ${PSQL_BASE} -d "${TARGET_DB}" -v ON_ERROR_STOP=1 -f "${EXTRA_LOADOUTS_SQL}"
  fi
  rm -f "${EXTRA_PLAYERS_SQL}" "${EXTRA_LOADOUTS_SQL}"
  ${PSQL_BASE} -d "${TARGET_DB}" -c "SELECT setval('public.players_id_seq', COALESCE((SELECT MAX(id) FROM public.players), 1), TRUE);"
  ${PSQL_BASE} -d "${TARGET_DB}" -c "SELECT setval('public.spa_player_loadouts_loadout_id_seq', COALESCE((SELECT MAX(loadout_id) FROM public.spa_player_loadouts), 1), TRUE);"
else
  echo "⏭️  [4/6] No legacy '${LEGACY_DB}' found; skipping extra player import."
fi

echo "🧪 [5/6] Running Go test suite & compiling Space Pirate's Arena server..."
cd "${REPO_ROOT}/backend"
go test -v ./internal/game/envphysics/... ./internal/game/spacePiratesArena/... ./internal/auth/...
go build -o "${REPO_ROOT}/backend/server" ./cmd/server

echo "⚙️  [6/6] Ensuring backend/.env points to '${TARGET_DB}'..."
ENV_FILE="${REPO_ROOT}/backend/.env"
if [[ ! -f "${ENV_FILE}" ]]; then
  AUTH_SECRET_GEN="$(openssl rand -hex 32 2>/dev/null || head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  cat > "${ENV_FILE}" <<ENVEOF
DATABASE_URL=postgres://${PGUSER}:${PGPASSWORD}@${PGHOST}:${PGPORT}/${TARGET_DB}?sslmode=disable
SERVER_ADDR=:8080
AUTH_SECRET=${AUTH_SECRET_GEN}
ENVEOF
  echo "  -> Created ${ENV_FILE}"
else
  sed -i "s|/${LEGACY_DB}?|/${TARGET_DB}?|g" "${ENV_FILE}"
  echo "  -> Updated ${ENV_FILE} to use database '${TARGET_DB}'"
fi

echo ""
echo "✅ Clean '${TARGET_DB}' database (16 tables) and purified server binary are ready!"
${PSQL_BASE} -d "${TARGET_DB}" -c "\dt"
echo ""
echo "Next step: point your systemd unit WorkingDirectory/ExecStart to ${REPO_ROOT}/backend/server and restart:"
echo "  sudo systemctl restart ${SERVICE_NAME}   # (or your existing service name, e.g. fleets-mercy)"
