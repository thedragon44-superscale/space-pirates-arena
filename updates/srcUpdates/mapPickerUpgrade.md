# CLI Handoff: MapPickerModal Scale-Model Cards & Locked-Frame Upgrade

## Target Files
- **Backend (`space-tactics-server`):**
  - `internal/models/env_structs.go`
  - `internal/db/` (where `ListUniversalMaps` is defined)
  - `internal/api/env_handlers.go`
- **Frontend (`space_pirates_arena`):**
  - `src/services/mapService.ts`
  - `src/components/common/MapPickerModal.tsx`

---

## 1. Backend: Single-Request Preview Payload (`GET /api/maps?includePreview=true`)
- **Extend `UniversalMapSummary` (`env_structs.go`):**
  - Add optional preview fields (with `omitempty` so existing callers stay lightweight):
    - `Placements []HydratedMapPlacement` (`json:"placements,omitempty"`)
    - `SeatAnchors []MapSeatAnchor` (`json:"seatAnchors,omitempty"`)
    - `ResourceProfile []MapResourceShare` (`json:"resourceProfile,omitempty"`) where `MapResourceShare` has `{ resourceKey string, colorHex string, spawnPercent int }`.
- **Compute `ResourceProfile`:**
  - Aggregate resource nodes across the map's static placements (pinned resources & node slots) and enabled `map_env_spawn_pool` entries weighted by `spawnWeight`.
  - Normalize into integer percentages summing to `100%` (only include resources with `spawnPercent > 0`, ordered consistently: `metal`, `ore`, `isotope`, `plasma_gas`, `graviton_core`).
- **Update `UniversalMapsHandler` (`env_handlers.go`):**
  - Read `r.URL.Query().Get("includePreview") == "true"` and pass it to `db.ListUniversalMaps(mapType, includePreview)` so `MapPickerModal` hydrates all cards in one HTTP request.
- **Mirror types in `src/services/mapService.ts`:**
  - Add `MapResourceShare` and optional `resourceProfile?: MapResourceShare[]` to `MapDefinition`.
  - Update `fetchMaps(mapType?: MapType, includePreview = false)` to append `&includePreview=true` when requested.

---

## 2. Frontend: Locked Modal Geometry & Internal Scrolling (`MapPickerModal.tsx`)
- **Fixed Outer Window:**
  - Lock the modal container to explicit, immovable dimensions: `w-[min(1040px,92vw)] h-[min(720px,84vh)] flex flex-col overflow-hidden`.
  - The modal shape and position must never shrink, expand, or shift across loading, empty, 1-map, or 30-map states.
- **Pinned Header & Footer, Internal Scroll Body:**
  - Header and footer sections use `shrink-0`.
  - Wrap the map grid in `<ScrollArea className="flex-1 min-h-0">` with `pr-2` scrollbar gutter so all scrolling happens strictly inside the modal window without horizontal layout shift.
- **Uniform Card Grid:**
  - Use `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5`.
  - Lock every map card to a fixed height (`h-48`) with `relative overflow-hidden`.

---

## 3. Scale-Model Map Canvas Card Background
- **Create a lightweight `<MapPreviewCanvas />` subcomponent (inside `MapPickerModal.tsx` or `src/components/common/`):**
  - Renders a one-shot static `<canvas>` (no 60Hz loop) whenever `map.placements` or `map.seatAnchors` changes.
  - Scales `(0, 0) → (map.width, map.height)` to fit the canvas with uniform aspect ratio and slight padding.
  - Converts each `HydratedMapPlacement` using `blueprintToRenderableEnvObject()` and draws both `'soft'` and `'solid'` layers via `drawEnvLayer()` from `src/utils/envRenderer.ts`.
  - Draws crisp seat-anchor markers/rings at each `MapSeatAnchor` coordinate (`posX`, `posY`).
- **Readability Scrim:**
  - Layer a subtle gradient overlay (`bg-gradient-to-b from-[#040814]/80 via-[#040814]/20 to-[#040814]/92`) over the canvas so the center map geometry stays sharp while top/bottom overlays remain high-contrast.

---

## 4. Card Telemetry & Left-Edge Resource Dots
- **Remove Map Size:** Do **not** display `width × height` on the card.
- **Left-Side Vertical Resource Profile Strip:**
  - Positioned vertically along the left edge of the card (`absolute left-2 top-1/2 -translate-y-1/2 flex flex-col gap-1 z-10`).
  - Render a colored circular dot (using `DEFAULT_RESOURCE_COLORS` / `resource.colorHex`) **only** for resources present on that map (`spawnPercent > 0`).
  - Display the integer spawn percentage directly inside each dot (e.g., `40%` in crisp high-contrast `text-[8px] font-mono font-black leading-none`, sized around `size-5` or `size-6`).
  - Attach a `Tooltip` on each dot showing the full resource name and exact percentage.
- **Top Strip (Over Scrim):**
  - **Mode Compatibility Badge:** e.g., `Flagship` / `Base Defense` (or `Flagship · Base Def` when `baseCount > 0` / stationary bases are placed).
  - **Faction Seats Badge:** e.g., `2P` / `4P` derived from `seatAnchors.length` (fallback to `baseCount`).
- **Bottom Strip (Over Scrim):**
  - **Map Name** (bold display title, truncated cleanly).
  - **Static vs. Floating Split:** Replace the old object count with a compact split readout, e.g., `8 Static · 6 Float` (`placementCount` vs. `maxFloatingObjects`).

---

## 5. Pinned Telemetry Footer
- Keep the full map description **off** the cards so it never obscures the scale-model canvas.
- In the pinned bottom footer (left of the Launch button), display the currently selected map's full telemetry readout:
  - Map Name & `#ID`
  - Full `description` text
  - Complete telemetry summary: Mode compatibility, Faction Seats, Static vs. Floating counts (+ `floatSpawnIntervalSec` if > 0), and Resource Profile breakdown.
- Keep the Launch / Select Map button pinned to the bottom-right.
