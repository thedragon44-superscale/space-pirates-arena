# CLI Handoff: Modular UI Kit System (6 Core Slots — Player + Admin Unified)

## Goal
Implement a database-driven, hot-swappable **Modular UI Kit** system backed by PostgreSQL and MinIO/S3 (`s3.streetcode101.com`). Admins upload 6 modular UI assets through the existing `TacticalMediaSlot` + `assetAlphaProcessor` (`solid_key` / `@imgly/background-removal` -> RGBA WebP) pipeline, tune 9-slice insets/opacity, and swap entire UI themes live across both the **Player Cockpit UI** and **Admin Workbench** with zero code changes and automatic CSS fallbacks.

## The 6 Fixed Slot Keys
1. `canopy_corner_strut` — 4-way mirrored outer cockpit canopy corner (`CockpitCanopyOverlay.tsx`; fallback: `/assets/ui/cockpit_canopy_corner_strut.webp`)
2. `frame_corner_bracket` — 4-way mirrored metallic corner hardware (`TacticalFrame.tsx`, replacing 2px CSS corner ticks when set)
3. `panel_header_plate` — Horizontal riveted/beveled header plate overlay (`TacticalFrame.tsx` header, `GlobalNavHeader.tsx`, `SPAAdminDashboard.tsx` sticky bars)
4. `button_bezel_9slice` — 9-slice (`border-image`) metallic frame for `ChamferButton.tsx` and `.spa-btn-deck` (Admin buttons)
5. `well_bezel_9slice` — 9-slice (`border-image`) recessed rim for `TelemetryWell.tsx` and `.spa-surface-well`
6. `surface_micro_texture` — Seamless tileable brushed-gunmetal/hex overlay for `.spa-surface-telemetry-fill`, `.spa-surface-bulkhead-fill`, and `.spa-surface-bulkhead` (both Player & Admin)

---

## Step 1: PostgreSQL Migration
Add a new migration creating `ui_kits` and `ui_kit_slots`, and seed the default kit:

```sql
CREATE TABLE IF NOT EXISTS ui_kits (
  id BIGSERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Guarantee at most one active live kit
CREATE UNIQUE INDEX IF NOT EXISTS idx_ui_kits_single_active
  ON ui_kits (is_active)
  WHERE is_active = TRUE;

CREATE TABLE IF NOT EXISTS ui_kit_slots (
  kit_id BIGINT NOT NULL REFERENCES ui_kits(id) ON DELETE CASCADE,
  slot_key TEXT NOT NULL,
  asset_url TEXT NOT NULL DEFAULT '',
  slice_inset_px INTEGER NOT NULL DEFAULT 16,
  opacity REAL NOT NULL DEFAULT 1.0,
  blend_mode TEXT NOT NULL DEFAULT 'normal',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (kit_id, slot_key)
);

INSERT INTO ui_kits (slug, name, is_active)
VALUES ('industrial-default', 'Industrial Gunmetal (Default)', TRUE)
ON CONFLICT (slug) DO NOTHING;
```

---

## Step 2: Go Backend Endpoints
Mirror the `login-showcase` handler pattern:

* **Public Hydration (no auth required):**
  * `GET /api/public/ui-kit/active`
  * Returns the active `ui_kits` row + `slots` map keyed by `slot_key`. If none active, return `200` with `slug: "industrial-default"` and `slots: {}`.
* **Admin CRUD (House Admin auth required):**
  * `GET /api/admin/ui-kits` — List all kits with their `slots`.
  * `POST /api/admin/ui-kits` — Create a new kit (or clone from `sourceKitId`), copying its `ui_kit_slots` rows.
  * `PUT /api/admin/ui-kits/{id}` — Update kit `name` and upsert `slots` (`assetUrl`, `sliceInsetPx` clamped `0..128`, `opacity` clamped `0..1`, `blendMode` in `normal|screen|overlay|multiply`). Validate `slot_key` against the 6 allowed keys.
  * `POST /api/admin/ui-kits/{id}/activate` — In a transaction: `UPDATE ui_kits SET is_active = FALSE WHERE is_active = TRUE; UPDATE ui_kits SET is_active = TRUE WHERE id = $1;`.
  * `DELETE /api/admin/ui-kits/{id}` — Reject with `400` if `is_active = TRUE`.

---

## Step 3: Frontend Service & Zustand Store
Create `src/services/uiKitService.ts` (following `src/services/loginShowcaseService.ts`):

* Export `UI_KIT_SLOT_KEYS` and `UI_KIT_SLOT_META` (label, description, `uses9Slice: boolean`, `defaultOpacity`, `defaultSlicePx`, `defaultAspect: 'free' | 'square_1_1'`).
* Export types:
  * `UiKitSlotKey`: `'canopy_corner_strut' | 'frame_corner_bracket' | 'panel_header_plate' | 'button_bezel_9slice' | 'well_bezel_9slice' | 'surface_micro_texture'`
  * `UiKitSlotConfig`: `{ slotKey: UiKitSlotKey; assetUrl: string; sliceInsetPx: number; opacity: number; blendMode: string }`
  * `UiKitConfig`: `{ id: number; slug: string; name: string; isActive: boolean; slots: Partial<Record<UiKitSlotKey, UiKitSlotConfig>> }`
* Export API helpers:
  * `fetchPublicActiveUiKit(apiBaseUrl, signal?)` (silent `null` on offline/error)
  * `adminFetchUiKits()`, `adminCreateUiKit(payload)`, `adminSaveUiKit(id, payload)`, `adminActivateUiKit(id)`, `adminDeleteUiKit(id)`
* Export `useUiKitStore` (Zustand) holding `activeKit: UiKitConfig | null`, `setActiveKit(kit)`, and `hydrateActiveUiKit()`.
* Export `applyUiKitCssVars(kit: UiKitConfig | null)`:
  * Resolves each `assetUrl` via `resolveNarrativeMediaUrl(slot.assetUrl)`.
  * Writes CSS variables on `document.documentElement.style`:
    * `--spa-kit-surface-texture`: `url("${url}")` or `none` * `--spa-kit-surface-texture-opacity`: `${opacity}` (default `0.18`)
    * `--spa-kit-header-plate`: `url("${url}")` or `none` * `--spa-kit-header-plate-opacity`: `${opacity}` (default `0.35`)
    * `--spa-kit-button-bezel`: `url("${url}")` or `none` * `--spa-kit-button-slice`: `${sliceInsetPx}` (default `14`)
    * `--spa-kit-well-bezel`: `url("${url}")` or `none` * `--spa-kit-well-slice`: `${sliceInsetPx}` (default `12`)
  * Call `hydrateActiveUiKit()` once on app boot in `src/App.tsx` and listen for `window.addEventListener('spa:ui-kit-updated', hydrateActiveUiKit)` so saving/activating in Admin live-skins the entire app immediately.

---

## Step 4: CSS & Component Wiring (Player + Admin)
Keep zero `backdrop-filter` and `<= 80ms` linear snaps.

1. **`src/styles/spa-tactical.css`**
   * Add `:root` defaults for all `--spa-kit-*` variables (`none` for URLs).
   * Add a `::before` pseudo-element texture layer on `.spa-surface-telemetry-fill`, `.spa-surface-bulkhead-fill`, and `.spa-surface-bulkhead` using `background-image: var(--spa-kit-surface-texture); background-repeat: repeat; opacity: var(--spa-kit-surface-texture-opacity); pointer-events: none;`.
   * Add `.spa-kit-9slice-btn` and `.spa-kit-9slice-well` overlay classes using `border-style: solid; border-width: 10px; border-image-source: var(--spa-kit-button-bezel); border-image-slice: var(--spa-kit-button-slice) fill; border-image-repeat: stretch;`.
   * Allow `.spa-btn-deck` (Admin buttons) to render the same `button_bezel_9slice` overlay when `--spa-kit-button-bezel` is not `none`.

2. **`src/components/ui/tactical/CockpitCanopyOverlay.tsx`**
   * Read `canopy_corner_strut` from `useUiKitStore`.
   * Replace hardcoded `"/assets/ui/cockpit_canopy_corner_strut.webp"` on all 4 mirrored `<img>` elements with `resolveNarrativeMediaUrl(slot?.assetUrl) || '/assets/ui/cockpit_canopy_corner_strut.webp'`.

3. **`src/components/ui/tactical/TacticalFrame.tsx`**
   * Read `frame_corner_bracket` and `panel_header_plate` from `useUiKitStore`.
   * If `frame_corner_bracket` has a valid URL, render 4 mirrored `<img>` corner brackets (`top-0 left-0`, `top-0 right-0 scale-x-[-1]`, `bottom-0 left-0 scale-y-[-1]`, `bottom-0 right-0 scale-x-[-1] scale-y-[-1]`, `pointer-events-none z-20`) instead of the 2px CSS `border-t-2 border-r-2` spans. Keep the CSS spans as fallback when unset.
   * If `panel_header_plate` is set and `hasHeader` is true, render a subtle `absolute inset-0 pointer-events-none` background layer inside the `h-8` header bar using `opacity: slot.opacity`.

4. **`src/components/ui/tactical/ChamferButton.tsx` & `src/components/ui/tactical/TelemetryWell.tsx`**
   * Read `button_bezel_9slice` / `well_bezel_9slice` from `useUiKitStore`.
   * When set, render an `aria-hidden="true" pointer-events-none absolute inset-0 z-10` 9-slice bezel overlay (`.spa-kit-9slice-btn` / `.spa-kit-9slice-well`) with `opacity: slot.opacity`.

5. **`src/components/common/GlobalNavHeader.tsx`**
   * When `panel_header_plate` is set, render the same subtle `pointer-events-none absolute inset-0 z-0` plate layer inside `<header>`.

6. **`src/components/comms/FleetCommsModal.tsx`**
   * Replace the raw `<section className="... bg-[var(--spa-bg-obsidian)] border ...">` modal shell with `<TacticalFrame variant="bulkhead" chamfer="lg" accent="cyan">` so Comms inherits `frame_corner_bracket`, `panel_header_plate`, and `surface_micro_texture` automatically.

---

## Step 5: Admin UI Kit Manager (`src/components/admin/SPAUiKitPanel.tsx`)
Build a new Admin workspace matching `SPAAdminDashboard.tsx` Broadcast Deck conventions:

* **Sticky Profile Bar (`h-12`, `bg-[var(--spa-surface-bulkhead)]`):**
  * `TacticalSelect` to switch between saved UI kits (marking the active kit with `★ Active`).
  * Kit Name `<input className="spa-input-deck h-8 ...">`
  * Clone Popover (`DeckButton` -> `POST /api/admin/ui-kits` with `sourceKitId`)
  * `Set Active` (`DeckButton variant="emerald"`) / `LIVE ACTIVE` badge
  * `Delete` (`DeckIconButton variant="danger"`, hidden on active kit)
* **6-Slot Modular Grid (`grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5`):**
  * One card per `UI_KIT_SLOT_KEYS` item containing:
    * Slot title + target component tags (e.g., `TacticalFrame`, `ChamferButton`).
    * **`TacticalMediaSlot`** with:
      * `variant="portrait"` (renders image preview with `object-contain` over dark background)
      * `category="portrait"` (uses existing MinIO image upload + WebP pipeline)
      * `alphaCutout={{ enabled: true, defaultMode: 'solid_key', defaultAspect: 'free', maxDim: 1024 }}` (strips pure-white background cleanly via `assetAlphaProcessor.ts` before uploading to MinIO)
      * `tags={['ui-kit', kitDraft.slug, slotKey]}`
    * `TacticalSliderField` for `opacity` (`0.05`..`1.0`, step `0.05`).
    * `TacticalNumberInput` for `sliceInsetPx` (`0`..`128`, unit `px`) shown on `button_bezel_9slice` and `well_bezel_9slice`.
* **Bottom `WorkbenchCommitBar`:**
  * Tracks dirty count, Undo/Discard, and `COMMIT UI KIT` (`PUT /api/admin/ui-kits/:id`).
  * On save or activate, dispatch `window.dispatchEvent(new CustomEvent('spa:ui-kit-updated'))`.

---

## Step 6: Wire Admin Navigation
1. **`src/components/admin/AdminNavDrawer.tsx`**
   * Add `'ui-kits'` to `SPAAdminTab`.
   * Add `ui-kits` entry to `TOP_TAB_META` (`label: 'UI Kits'`, `accent: 'cyan'`, icon `Palette` or `Layers`).
   * Add `UI Kits` button to `AdminNavDrawer` (mobile drawer) and `AdminEngineeringRail` (`RAIL_BAYS` -> `media-library` bay, right under `Login Spread`).
2. **`src/components/admin/SPAAdminDashboard.tsx`**
   * Exclude `'ui-kits'` from `AdminConfigTab` bridge mapping (same as `'media' | 'store' | 'login-spread'`).
   * Render `<SPAUiKitPanel />` when `activeTab === 'ui-kits'`.

## Verification Checklist
- [ ] `GET /api/public/ui-kit/active` returns `200` on boot with zero console errors when all slots are empty; existing CSS UI looks 100% unchanged.
- [ ] Uploading a white-background PNG in `UI Kits` opens `AlphaCutoutDialog` in `solid_key` mode, strips white to alpha WebP, uploads to MinIO, and saves to Postgres.
- [ ] Clicking `COMMIT UI KIT` or `Set Active` updates both the Admin Workbench and Player Cockpit UI immediately without a page reload.
- [ ] Cloning a kit creates an independent copy; deleting an inactive kit succeeds while deleting the active kit is blocked.
