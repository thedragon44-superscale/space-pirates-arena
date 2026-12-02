# CLI Handoff: Admin Media Picker & Asset Dropzone (Narrative & Campaign Builder)

## Context & Goal
Extend the existing **Admin Campaign Builder** in `fleets-mercy` (*Space Pirates Arena* / *Space Tactics*) with an integrated **Asset Dropzone & Media Picker** so custom cutscene backdrops, character expression portraits, voice lines, and music tracks can be uploaded, validated, previewed, and assigned directly from the admin UI without manual file copying.

- **Stack:** Go backend + PostgreSQL (`spacetactics`) + React/TypeScript frontend + Direct WebGL arena renderer + Tauri desktop shell.
- **Security & Build Rule:** All upload, delete, and asset registry routes must be strictly gated behind admin auth/dev flags on the Go backend and excluded from player builds via compile flags.

---

## 1. Asset Categories & Storage Layout
Serve uploaded narrative media from a dedicated static asset directory mounted by the Go server (e.g., `./assets/narrative/` mapped to `/assets/narrative/...`) so both the Tauri desktop build and browser build resolve paths identically:
- `portraits/` — Character expression sprites (`.png`, `.webp`)
- `backdrops/` — Cutscene background art (`.png`, `.webp`, `.jpg`)
- `voice/` — Character dialogue & telemetry bark clips (`.ogg`, `.opus`, `.wav`, `.mp3`)
- `music/` — Cutscene and mission music tracks (`.ogg`, `.opus`, `.mp3`)

---

## 2. PostgreSQL Schema Addition (`narrative_assets`)
Create a migration adding a unified media registry table so uploaded assets are searchable, tagged, and reusable across missions and cutscenes without duplicating files:

- `narrative_assets`
  - `id` (UUID / serial PK)
  - `category` (`portrait` | `backdrop` | `voice` | `music`)
  - `label` (human-readable display name)
  - `slug` (unique sanitized filename key)
  - `file_path` (relative URL path, e.g., `/assets/narrative/backdrops/monarch_bridge.webp`)
  - `mime_type` (e.g., `image/webp`, `audio/ogg`)
  - `file_size_bytes` (bigint)
  - `duration_ms` (integer, nullable — populated for `voice` and `music` so the narrative runtime and editor know exact clip lengths)
  - `tags_json` (JSONB array for filtering by faction, commander, or mood)
  - `created_at` (timestamp)

*(Optional: Existing `portrait_base_path`, `sprite_path`, `default_backdrop_path`, `audio_path`, and `music_track` fields in the narrative tables can continue storing `file_path` directly or reference `narrative_assets.id` so nothing in the first handoff breaks.)*

---

## 3. Go Backend Endpoints (Admin-Gated)
Add admin-only HTTP endpoints in Go for managing narrative media:

1. **`POST /api/admin/narrative/assets/upload`**
   - Accepts `multipart/form-data` (`file`, `category`, `label`, `tags`).
   - Validates MIME type and magic bytes against allowed image/audio formats and enforces a sensible max file size.
   - Sanitizes filename, writes to `./assets/narrative/<category>/`, extracts audio duration in milliseconds (if audio), inserts a row into `narrative_assets`, and returns the created asset JSON.
2. **`GET /api/admin/narrative/assets`**
   - Supports filtering by `?category=backdrop` (or `portrait`, `voice`, `music`) and search query `?q=...`.
   - Returns matching `narrative_assets` sorted newest-first.
3. **`DELETE /api/admin/narrative/assets/:id`**
   - Checks if the asset is currently referenced by any `cutscene_beats`, `narrative_expressions`, or `telemetry_barks` (returning a warning/conflict unless `?force=true` is passed), removes the file from disk, and deletes the DB row.
4. **Static Asset Handler**
   - Ensure the Go server serves `/assets/narrative/*` with proper `Content-Type` and `Accept-Ranges` headers (critical for smooth HTML5 `<audio>` seeking and playback in WebKitGTK/Tauri).

---

## 4. Frontend Admin Components (React + TypeScript)
Build two reusable components inside the admin-only Campaign Builder bundle:

### A. `<AssetDropzone />`
- Drag-and-drop and click-to-browse file uploader scoped to a target `category` (`portrait`, `backdrop`, `voice`, or `music`).
- Supports **batch drag-and-drop** (essential when dropping a folder of exported `.ogg`/`.opus` voice lines after a recording session).
- Auto-fills `label` from the cleaned filename, shows upload progress, and immediately refreshes the Media Picker grid on completion.

### B. `<MediaPickerModal />` (or Inline Drawer)
- Filter tabs for `Backdrops`, `Portraits`, `Voice Clips`, and `Music`, plus a search bar.
- **Visual Grid (Images):** Renders thumbnails with dimensions and file size for backdrops and expression sprites.
- **Audio List (Voice & Music):** Renders inline Play/Pause audition buttons, clip duration (`0:03.4`), and waveform/progress scrubbers so audio lines can be verified before assigning.
- **One-Click Assignment:** Selecting an asset populates the active field and closes the picker.

---

## 5. Wire Into Existing Campaign Builder Workspaces
Hook `<MediaPickerModal />` and `<AssetDropzone />` into the four Campaign Builder panels from the first handoff:
- **Cast & Audio Browser:** Upload and assign character expression sprites (`portrait`) and audition voice clips (`voice`).
- **Cutscene Sequencer:** Add **"Choose Backdrop"** on cutscene headers and per-beat backdrop overrides, **"Assign Voice Clip"** on individual beats, and **"Choose Music Track"** for cutscene background music.
- **Telemetry Trigger Matrix:** Add **"Assign Bark Audio"** next to each commander/faction bark line with inline playback preview.
- **Mission Assembler:** Add **"Battle Music Track"** selector for mission-specific combat music overrides.

---

## 6. Execution Order for CLI
1. Add and run the `narrative_assets` PostgreSQL migration.
2. Implement the Go static asset route (with `Accept-Ranges`) and admin-gated upload/list/delete endpoints.
3. Build `<AssetDropzone />` (with batch file support) and `<MediaPickerModal />` (with image thumbnails and audio auditioning) inside the admin frontend tree.
4. Wire the picker triggers into the Cutscene Sequencer, Cast & Audio Browser, Telemetry Trigger Matrix, and Mission Assembler.
5. Verify uploading a custom `.png`/`.webp` backdrop and `.ogg`/`.opus` audio track in the admin build, previewing them in the Cutscene Sequencer, and confirming all `/api/admin/narrative/*` routes remain blocked in player mode.
