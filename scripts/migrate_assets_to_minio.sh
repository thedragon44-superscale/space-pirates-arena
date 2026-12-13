#!/usr/bin/env bash
# ============================================================================
# Space Pirate's Arena — In-Place Local Disk -> MinIO Asset Migration Script
#
# Migrates existing files under backend/assets/narrative/{portraits,backdrops,voice,music}
# into the configured MinIO bucket (reading credentials from backend/.env),
# updates all PostgreSQL references atomically, and restarts space-pirates-arena.
# Local files are left untouched as a backup until you choose to remove them.
#
# Usage (from local machine via SSH):
#   bash scripts/migrate_assets_to_minio.sh --dry-run
#   bash scripts/migrate_assets_to_minio.sh
#   bash scripts/migrate_assets_to_minio.sh --host admin@streetcode101.local
#
# Usage (directly on the Raspberry Pi):
#   bash scripts/migrate_assets_to_minio.sh --local [--dry-run]
# ============================================================================
set -euo pipefail

PI_SSH_HOST="${PI_SSH_HOST:-pi-remote}"
PI_REPO_DIR="${PI_REPO_DIR:-/home/admin/space-pirates-arena}"
SERVICE_NAME="${SERVICE_NAME:-space-pirates-arena}"
RUN_LOCAL=false
DRY_RUN=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    --local)
      RUN_LOCAL=true
      shift
      ;;
    --dry-run)
      DRY_RUN=true
      shift
      ;;
    --host)
      PI_SSH_HOST="${2:?--host requires a value}"
      shift 2
      ;;
    --host=*)
      PI_SSH_HOST="${1#*=}"
      shift
      ;;
    -h|--help)
      sed -n '2,18p' "$0"
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

REMOTE_SCRIPT="$(cat <<'EOS'
set -euo pipefail

REPO_DIR="$1"
SVC="$2"
DRY_RUN="$3"
ENV_FILE="${REPO_DIR}/backend/.env"
ASSETS_DIR="${REPO_DIR}/backend/assets/narrative"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Error: $ENV_FILE not found" >&2
  exit 1
fi

if [[ ! -d "$ASSETS_DIR" ]]; then
  echo "No local assets directory found at $ASSETS_DIR — nothing to migrate."
  exit 0
fi

# 1. Upload all local files under assets/narrative/{portraits,backdrops,voice,music} to MinIO
PUBLIC_URL="$(python3 - "$ENV_FILE" "$ASSETS_DIR" "$DRY_RUN" <<'PY'
import datetime
import hashlib
import hmac
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

env_path, assets_dir, dry_run_flag = sys.argv[1], sys.argv[2], sys.argv[3]
dry_run = dry_run_flag == "true"

env = {}
with open(env_path, "r", encoding="utf-8") as f:
    for raw in f:
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[7:].strip()
        if "=" not in line:
            continue
        k, v = line.split("=", 1)
        k, v = k.strip(), v.strip()
        if len(v) >= 2 and ((v[0] == '"' and v[-1] == '"') or (v[0] == "'" and v[-1] == "'")):
            v = v[1:-1]
        env[k] = v

endpoint = env.get("MINIO_ENDPOINT", "").rstrip("/")
access_key = env.get("MINIO_ACCESS_KEY", "")
secret_key = env.get("MINIO_SECRET_KEY", "")
bucket = env.get("MINIO_BUCKET", "").strip("/")
public_url = env.get("MINIO_PUBLIC_URL", "").rstrip("/") or (f"{endpoint}/{bucket}" if endpoint and bucket else "")
region = env.get("MINIO_REGION", "").strip() or "us-east-1"

if not (endpoint and access_key and secret_key and bucket):
    sys.stderr.write("Error: MINIO_ENDPOINT, MINIO_ACCESS_KEY, MINIO_SECRET_KEY, and MINIO_BUCKET must be set in backend/.env\n")
    sys.exit(1)

if not endpoint.startswith("http://") and not endpoint.startswith("https://"):
    endpoint = "http://" + endpoint

MIME_MAP = {
    ".png": "image/png",
    ".webp": "image/webp",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".ogg": "audio/ogg",
    ".opus": "audio/opus",
    ".wav": "audio/wav",
    ".mp3": "audio/mpeg",
}

def sign(key: bytes, msg: str) -> bytes:
    return hmac.new(key, msg.encode("utf-8"), hashlib.sha256).digest()

def put_object(key: str, data: bytes, content_type: str) -> None:
    encoded_key = "/".join(urllib.parse.quote(seg, safe="-_.~") for seg in key.split("/"))
    canonical_uri = f"/{urllib.parse.quote(bucket, safe='-_.~')}/{encoded_key}"
    url = f"{endpoint}{canonical_uri}"
    parsed = urllib.parse.urlparse(url)
    host = parsed.netloc

    now = datetime.datetime.now(datetime.timezone.utc)
    amz_date = now.strftime("%Y%m%dT%H%M%SZ")
    date_stamp = now.strftime("%Y%m%d")
    payload_hash = hashlib.sha256(data).hexdigest()

    canonical_headers = (
        f"host:{host}\n"
        f"x-amz-content-sha256:{payload_hash}\n"
        f"x-amz-date:{amz_date}\n"
    )
    signed_headers = "host;x-amz-content-sha256;x-amz-date"
    canonical_req = "\n".join([
        "PUT",
        canonical_uri,
        "",
        canonical_headers,
        signed_headers,
        payload_hash,
    ])
    scope = f"{date_stamp}/{region}/s3/aws4_request"
    string_to_sign = "\n".join([
        "AWS4-HMAC-SHA256",
        amz_date,
        scope,
        hashlib.sha256(canonical_req.encode("utf-8")).hexdigest(),
    ])
    k_date = sign(("AWS4" + secret_key).encode("utf-8"), date_stamp)
    k_region = sign(k_date, region)
    k_service = sign(k_region, "s3")
    k_signing = sign(k_service, "aws4_request")
    sig = hmac.new(k_signing, string_to_sign.encode("utf-8"), hashlib.sha256).hexdigest()

    auth = f"AWS4-HMAC-SHA256 Credential={access_key}/{scope}, SignedHeaders={signed_headers}, Signature={sig}"
    req = urllib.request.Request(
        url,
        data=data,
        method="PUT",
        headers={
            "Host": host,
            "Content-Type": content_type,
            "Cache-Control": "public, max-age=31536000, immutable",
            "X-Amz-Date": amz_date,
            "X-Amz-Content-Sha256": payload_hash,
            "Authorization": auth,
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            if resp.status < 200 or resp.status >= 300:
                raise RuntimeError(f"HTTP {resp.status}")
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace")[:300]
        raise RuntimeError(f"HTTP {e.code}: {body}")

files = []
for sub in ("portraits", "backdrops", "voice", "music"):
    sub_dir = os.path.join(assets_dir, sub)
    if not os.path.isdir(sub_dir):
        continue
    for name in sorted(os.listdir(sub_dir)):
        full = os.path.join(sub_dir, name)
        if os.path.isfile(full):
            files.append((f"{sub}/{name}", full))

sys.stderr.write(f"Found {len(files)} local file(s) under {assets_dir}\n")
for key, full in files:
    ext = os.path.splitext(full)[1].lower()
    mime = MIME_MAP.get(ext, "application/octet-stream")
    size = os.path.getsize(full)
    if dry_run:
        sys.stderr.write(f"  [DRY-RUN] PUT {key} ({size} bytes, {mime}) -> {public_url}/{key}\n")
    else:
        with open(full, "rb") as f:
            data = f.read()
        put_object(key, data, mime)
        sys.stderr.write(f"  UPLOADED {key} ({size} bytes, {mime}) -> {public_url}/{key}\n")

print(public_url)
PY
)"

echo ""
echo "=== 2. POSTGRESQL URL REWRITE (/assets/narrative/ -> ${PUBLIC_URL}/) ==="
if [[ "$DRY_RUN" == "true" ]]; then
  sudo -u postgres psql -d space_pirates_arena -v ON_ERROR_STOP=1 <<SQL
SELECT 'narrative_assets' AS tbl, COUNT(*) AS rows_to_update FROM narrative_assets WHERE file_path LIKE '/assets/narrative/%'
UNION ALL
SELECT 'narrative_expressions', COUNT(*) FROM narrative_expressions WHERE sprite_path LIKE '/assets/narrative/%'
UNION ALL
SELECT 'spa_ai_commanders', COUNT(*) FROM spa_ai_commanders WHERE portrait_path LIKE '/assets/narrative/%'
UNION ALL
SELECT 'cutscenes', COUNT(*) FROM cutscenes WHERE default_backdrop_path LIKE '/assets/narrative/%' OR music_track LIKE '/assets/narrative/%'
UNION ALL
SELECT 'cutscene_beats', COUNT(*) FROM cutscene_beats WHERE audio_path LIKE '/assets/narrative/%' OR COALESCE(stage_cue_json->>'backdropOverride', '') LIKE '/assets/narrative/%'
UNION ALL
SELECT 'telemetry_barks', COUNT(*) FROM telemetry_barks WHERE audio_path LIKE '/assets/narrative/%'
UNION ALL
SELECT 'campaign_missions', COUNT(*) FROM campaign_missions WHERE COALESCE(mission_overrides_json->>'battleMusicTrack', '') LIKE '/assets/narrative/%';
SQL
  echo ""
  echo "[DRY-RUN] No files were uploaded and no DB rows were modified."
  exit 0
fi

sudo -u postgres psql -d space_pirates_arena -v ON_ERROR_STOP=1 -v pub_prefix="${PUBLIC_URL}/" <<'SQL'
BEGIN;

UPDATE narrative_assets
SET file_path = :'pub_prefix' || SUBSTRING(file_path FROM LENGTH('/assets/narrative/') + 1)
WHERE file_path LIKE '/assets/narrative/%';

UPDATE narrative_expressions
SET sprite_path = :'pub_prefix' || SUBSTRING(sprite_path FROM LENGTH('/assets/narrative/') + 1)
WHERE sprite_path LIKE '/assets/narrative/%';

UPDATE spa_ai_commanders
SET portrait_path = :'pub_prefix' || SUBSTRING(portrait_path FROM LENGTH('/assets/narrative/') + 1)
WHERE portrait_path LIKE '/assets/narrative/%';

UPDATE cutscenes
SET default_backdrop_path = :'pub_prefix' || SUBSTRING(default_backdrop_path FROM LENGTH('/assets/narrative/') + 1)
WHERE default_backdrop_path LIKE '/assets/narrative/%';

UPDATE cutscenes
SET music_track = :'pub_prefix' || SUBSTRING(music_track FROM LENGTH('/assets/narrative/') + 1)
WHERE music_track LIKE '/assets/narrative/%';

UPDATE cutscene_beats
SET audio_path = :'pub_prefix' || SUBSTRING(audio_path FROM LENGTH('/assets/narrative/') + 1)
WHERE audio_path LIKE '/assets/narrative/%';

UPDATE cutscene_beats
SET stage_cue_json = jsonb_set(
  stage_cue_json,
  '{backdropOverride}',
  to_jsonb(:'pub_prefix' || SUBSTRING((stage_cue_json->>'backdropOverride') FROM LENGTH('/assets/narrative/') + 1))
)
WHERE COALESCE(stage_cue_json->>'backdropOverride', '') LIKE '/assets/narrative/%';

UPDATE telemetry_barks
SET audio_path = :'pub_prefix' || SUBSTRING(audio_path FROM LENGTH('/assets/narrative/') + 1)
WHERE audio_path LIKE '/assets/narrative/%';

UPDATE campaign_missions
SET mission_overrides_json = jsonb_set(
  mission_overrides_json,
  '{battleMusicTrack}',
  to_jsonb(:'pub_prefix' || SUBSTRING((mission_overrides_json->>'battleMusicTrack') FROM LENGTH('/assets/narrative/') + 1))
)
WHERE COALESCE(mission_overrides_json->>'battleMusicTrack', '') LIKE '/assets/narrative/%';

COMMIT;
SQL

echo ""
echo "=== 3. RESTARTING ${SVC} TO REFRESH IN-MEMORY CACHES ==="
sudo systemctl restart "$SVC"
sudo systemctl is-active "$SVC"

echo ""
echo "✅ Migration complete! Local files were kept as a backup at:"
echo "   ${ASSETS_DIR}"
echo "   Once you verify all portraits load from MinIO, you can optionally delete the local backup with:"
echo "   rm -rf ${ASSETS_DIR}"
EOS
)"

if [[ "$RUN_LOCAL" == true ]]; then
  bash -c "$REMOTE_SCRIPT" _ "$PI_REPO_DIR" "$SERVICE_NAME" "$DRY_RUN"
else
  ssh -t "$PI_SSH_HOST" "bash -c $(printf '%q' "$REMOTE_SCRIPT") _ $(printf '%q' "$PI_REPO_DIR") $(printf '%q' "$SERVICE_NAME") $(printf '%q' "$DRY_RUN")"
fi
