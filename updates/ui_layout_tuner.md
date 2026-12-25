# CLI Handoff (Delta): UI Kit Layout Overrides & Pop-Out Live Layout Tuner

## Goal
Extend the 6-slot Modular UI Kit system so each `ui_kits` record also stores bounded **layout & dimension overrides** (`layout_overrides JSONB`) for 6 key UI regions. Admins can edit them inside `SPAUiKitPanel` **or** pop out a draggable, non-blocking **Live Layout Tuner (`z-[60]`)** over Play, Fleet, Barracks, or Comms to scrub card dimensions, gaps, padding, and placement offsets in real time and commit straight to PostgreSQL.

---

## Step 1: PostgreSQL Migration Delta
Add `layout_overrides` directly to `ui_kits` (so cloning or activating a kit carries its layout automatically):

```sql
ALTER TABLE ui_kits
  ADD COLUMN IF NOT EXISTS layout_overrides JSONB NOT NULL DEFAULT '{}'::jsonb;
```

---

## Step 2: Go Backend Delta
1. **Struct & Validation:**
   * Add `LayoutOverrides map[string]UiLayoutRegionConfig` (`json:"layoutOverrides"`) to the `UiKit` struct.
   * Allow only the 6 canonical region keys:
     `canopy_frame`, `play_hub_cards`, `fleet_dock`, `pilot_bay_card`, `barracks_workspace`, `modals`.
   * Define `UiLayoutRegionConfig` with pointer fields (`*int` / `*float64` with `omitempty`) so unset values cleanly fall back to CSS defaults:
     * `maxWidthPx` (`200..2400`)
     * `heightPx` (`80..1200`)
     * `sidePanelWidthPx` (`160..480`)
     * `secondaryWidthPx` (`160..480`)
     * `topSectionPct` (`30..75`)
     * `stickerSizePx` (`24..80`)
     * `railRatio` (`0.10..0.35`)
     * `paddingPx` (`0..64`)
     * `gapPx` (`0..48`)
     * `offsetXPx` (`-80..80`)
     * `offsetYPx` (`-80..80`)
     * `scale` (`0.85..1.20`)
   * Clamp every supplied non-nil numeric field to its safe range on `PUT /api/admin/ui-kits/{id}`.
2. **Endpoints:**
   * `GET /api/public/ui-kit/active`: Include `layoutOverrides` in the JSON payload.
   * `GET /api/admin/ui-kits`: Include `layoutOverrides` for each kit.
   * `POST /api/admin/ui-kits`: When cloning (`sourceKitId`), copy `layout_overrides` from the source kit.
   * `PUT /api/admin/ui-kits/{id}`: Persist validated `layout_overrides` alongside `name` and `slots`.

---

## Step 3: Frontend Service & Live Preview Store (`src/services/uiKitService.ts`)
1. **Types & Region Metadata:**
   * Export `UI_LAYOUT_REGION_KEYS` and `UI_LAYOUT_REGION_META` listing each region's label, target component(s), and which fields apply (with `min`, `max`, `step`, `unit`, and `defaultValue`):
     * `canopy_frame`: `maxWidthPx` (strut max px, default `208`, 120–280), `railRatio` (default `0.192`, 0.12–0.28)
     * `play_hub_cards`: `maxWidthPx` (default `1280`), `heightPx` (default `220`), `gapPx` (default `14`), `offsetXPx` (`0`), `offsetYPx` (`0`), `scale` (`1.0`)
     * `fleet_dock`: `maxWidthPx` (default `760`), `sidePanelWidthPx` (default `220`), `paddingPx` (default `10`), `gapPx` (default `6`)
     * `pilot_bay_card`: `maxWidthPx` (default `92`), `stickerSizePx` (default `46`), `gapPx` (default `6`)
     * `barracks_workspace`: `sidePanelWidthPx` (left roster rail, default `368`), `secondaryWidthPx` (right pilot card col, default `256`), `topSectionPct` (default `52`), `gapPx` (default `10`)
     * `modals`: `maxWidthPx` (default `1140`), `heightPx` (default `820`), `paddingPx` (default `20`), `scale` (`1.0`)

2. **Zustand Store (`useUiKitStore`) Extensions:**
   * Add live-tuner state alongside `activeKit`:
     * `liveTunerOpen: boolean`
     * `highlightedRegion: UiLayoutRegionKey | null`
     * `draftLayoutOverrides: UiLayoutOverrides | null` (non-null while scrubbing in the pop-out tuner; immediately overrides `activeKit.layoutOverrides` in the DOM without mutating DB)
   * Actions:
     * `toggleLiveTuner()` / `setLiveTunerOpen(open)`
     * `setHighlightedRegion(region)` — sets/clears `document.documentElement.dataset.spaLayoutHighlight`
     * `patchDraftLayoutRegion(region, patch)` — updates `draftLayoutOverrides` and calls `applyUiKitCssVars(activeKit, nextDraft)` synchronously for zero-lag scrubbing
     * `resetDraftLayoutRegion(region)` — deletes that region's overrides from draft and re-applies CSS vars
     * `discardDraftLayout()` — clears `draftLayoutOverrides` and restores `activeKit.layoutOverrides`
     * `commitDraftLayout()` — calls `adminSaveUiKit(activeKit.id, { ...activeKit, layoutOverrides: merged })`, clears draft, updates `activeKit`, and dispatches `spa:ui-kit-updated`

3. **CSS Variable Injection (`applyUiKitCssVars`):**
   * Resolve effective layout as `draftLayoutOverrides ?? kit?.layoutOverrides ?? {}`.
   * For every mapped CSS variable, call `root.style.setProperty(varName, formattedValue)` when set, or `root.style.removeProperty(varName)` when undefined so native Tailwind fallbacks remain intact:
     * `--spa-layout-canopy-strut-max` (`${maxWidthPx}px`)
     * `--spa-layout-canopy-rail-ratio` (`${railRatio}`)
     * `--spa-layout-play-hub-max-w`, `--spa-layout-play-hub-h`, `--spa-layout-play-hub-gap`, `--spa-layout-play-hub-ox`, `--spa-layout-play-hub-oy`, `--spa-layout-play-hub-scale`
     * `--spa-layout-fleet-dock-max-w`, `--spa-layout-fleet-dock-side-w`, `--spa-layout-fleet-dock-pad`, `--spa-layout-fleet-dock-gap`
     * `--spa-layout-pilot-bay-max-w`, `--spa-layout-pilot-bay-sticker`, `--spa-layout-pilot-bay-gap`
     * `--spa-layout-barracks-rail-w`, `--spa-layout-barracks-card-w`, `--spa-layout-barracks-top-h`, `--spa-layout-barracks-gap`
     * `--spa-layout-modal-max-w`, `--spa-layout-modal-max-h`, `--spa-layout-modal-pad`, `--spa-layout-modal-scale`

---

## Step 4: Component CSS Variable Wiring (Zero-Regression Fallbacks)
Add `data-layout-region="<region_key>"` to each region's root element and wire the CSS variables with exact current values as fallbacks:

1. **`src/styles/spa-tactical.css`**
   * Add region-highlight debug outline rule (only active while admin toggles Highlight in the Live Tuner):
     ```css
     html[data-spa-layout-highlight="fleet_dock"] [data-layout-region="fleet_dock"],
     html[data-spa-layout-highlight="pilot_bay_card"] [data-layout-region="pilot_bay_card"],
     html[data-spa-layout-highlight="barracks_workspace"] [data-layout-region="barracks_workspace"],
     html[data-spa-layout-highlight="play_hub_cards"] [data-layout-region="play_hub_cards"],
     html[data-spa-layout-highlight="modals"] [data-layout-region="modals"],
     html[data-spa-layout-highlight="canopy_frame"] [data-layout-region="canopy_frame"] {
       outline: 2px dashed var(--spa-amber) !important;
       outline-offset: -2px;
     }
     ```
2. **`src/components/ui/tactical/CockpitCanopyOverlay.tsx`** (`canopy_frame`)
   * Update inline style:
     * `'--strut-size': 'clamp(124px, 12.2vw, var(--spa-layout-canopy-strut-max, 208px))'`
     * `'--rail-thick': 'calc(var(--strut-size) * var(--spa-layout-canopy-rail-ratio, 0.192))'`
3. **`src/components/system/MainMenu.tsx`** (`play_hub_cards`)
   * Wrap the bottom Play tile grid with `data-layout-region="play_hub_cards"` and style `maxWidth: 'var(--spa-layout-play-hub-max-w, 1280px)'`, `gap: 'var(--spa-layout-play-hub-gap, 14px)'`, and `transform: 'translate(var(--spa-layout-play-hub-ox, 0px), var(--spa-layout-play-hub-oy, 0px)) scale(var(--spa-layout-play-hub-scale, 1))'`.
4. **`src/components/common/FleetDockCard.tsx`** (`fleet_dock` + `pilot_bay_card`)
   * Root `TacticalFrame`: `max-w-[var(--spa-layout-fleet-dock-max-w,760px)]`, content padding `p-[var(--spa-layout-fleet-dock-pad,10px)]`, squad list gap `gap-[var(--spa-layout-fleet-dock-gap,6px)]`.
   * Right-hand emergence panel: `sm:w-[var(--spa-layout-fleet-dock-side-w,220px)]`.
   * `PilotBayCard` & bay grid: `max-w-[var(--spa-layout-pilot-bay-max-w,92px)]`, `gap-[var(--spa-layout-pilot-bay-gap,6px)]`, ship sticker `size-[var(--spa-layout-pilot-bay-sticker,46px)]`.
5. **`src/components/barracks/PilotKitLibraryWorkspace.tsx`** (`barracks_workspace` + `pilot_bay_card`)
   * Root wrapper: `gap-[var(--spa-layout-barracks-gap,10px)]`.
   * Left roster `TacticalFrame`: `lg:w-[var(--spa-layout-barracks-rail-w,368px)]`.
   * Top row (Ship Bay + Pilot Card): `style={{ height: 'var(--spa-layout-barracks-top-h, 52%)' }}`.
   * Pilot Card `TacticalFrame`: `md:w-[var(--spa-layout-barracks-card-w,256px)]`.
   * `PilotThumbnailTile` ship sticker: `size-[var(--spa-layout-pilot-bay-sticker,42px)]`.
6. **`src/components/common/MapPickerModal.tsx` & `src/components/comms/FleetCommsModal.tsx`** (`modals`)
   * Apply `maxWidth: 'min(var(--spa-layout-modal-max-w, 1040px), 92vw)'` (or `1140px` for Comms), `maxHeight: 'min(var(--spa-layout-modal-max-h, 720px), 84vh)'`, and `transform: 'scale(var(--spa-layout-modal-scale, 1))'`.

---

## Step 5: Pop-Out Live Layout Tuner (`src/components/admin/UiLayoutLiveTunerModal.tsx`)
Build a floating, draggable admin tuner mirroring `DiagnosticsTelemetryModal` (`z-[60]`):

* **Gating:** Only render when `__ENABLE_ADMIN_TOOLS__` is true and `isHouseAdminRole(player.role)`.
* **Shell:** Reuse `src/components/common/FloatingWindow.tsx` (draggable title bar, zero `backdrop-filter`, `z-[60]`, default width `340px`, max height `78vh`, anchored top-right so the center viewport stays unobstructed).
* **Header:** Shows active kit name, `Highlight` toggle button (`Eye` / `Crosshair` icon), and close (`X`) button (closing preserves unsaved draft until committed or discarded, with an amber dirty dot on the trigger button).
* **Body:**
  * Region picker (`TacticalSelect` listing all 6 regions).
  * Dynamic control list for the selected region using scrubbable `TacticalNumberInput` + `TacticalSliderField` (`step: 1` or `2` for px, `0.01` for scale/ratio).
  * `Reset Region to Default` button (`DeckButton variant="ghost" size="xs"`).
* **Footer:**
  * Dirty badge count + `Discard` (`DeckButton variant="ghost" size="sm"`) + `COMMIT TO LIVE KIT` (`DeckButton variant="primary" size="sm"`).
* **Mount Point:** Mount `<UiLayoutLiveTunerModal player={player} />` in `src/App.tsx` right next to `<DiagnosticsTelemetryModal />` so it persists across Play, Fleet, Barracks, Comms, and Admin navigation without unmounting.

---

## Step 6: Wire Into `SPAUiKitPanel.tsx` & `SPAAdminDashboard.tsx`
1. **`src/components/admin/SPAUiKitPanel.tsx`**
   * Add a `TacticalTabBar` under the sticky kit profile bar switching between:
     * `Modular Assets (6)` — the 6 `TacticalMediaSlot` upload cards.
     * `Layout & Dimensions` — full 2-column grid of all 6 `UI_LAYOUT_REGION_KEYS` cards editing the currently selected kit's `layoutOverrides` (saved via the panel's `WorkbenchCommitBar`).
   * Add a `Pop-Out Live Tuner` `ChamferButton` (`variant="telemetry" size="xs"`) in the sticky kit bar that toggles `useUiKitStore.getState().toggleLiveTuner()`.
2. **`src/components/admin/SPAAdminDashboard.tsx`**
   * Add a compact `Sliders` / `Layout` icon `ChamferButton` (`h-7 w-7`) in `SecondaryWorkbenchBar` right next to the `Diagnostics` button to toggle the Pop-Out Live Layout Tuner from any Admin tab.

## Verification Checklist
- [ ] Leaving all `layout_overrides` empty keeps every screen pixel-identical to current defaults.
- [ ] Opening the Pop-Out Live Layout Tuner from Admin and navigating to **Play**, **Fleet**, or **Barracks** keeps the floating window mounted and draggable at `z-[60]`.
- [ ] Scrubbing `fleet_dock` `maxWidthPx` or `pilot_bay_card` `maxWidthPx` resizes the cards smoothly in real time with zero React re-render jank.
- [ ] Toggling **Highlight** outlines the selected region in dashed amber; disabling it or closing the tuner clears the outline.
- [ ] Clicking **COMMIT TO LIVE KIT** persists to `ui_kits.layout_overrides` in PostgreSQL and survives a full page reload.
