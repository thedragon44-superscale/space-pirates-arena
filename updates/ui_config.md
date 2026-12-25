# CLI Handoff: Universal In-Game Live UI Editor (Window Gizmo, Fonts, Colors & All-Mode Editing)

## Goal
Upgrade the existing Modular UI Kit & Pop-Out Live Layout Tuner (`uiKitService.ts` + `UiLayoutLiveTunerModal.tsx`) into a universal, click-to-edit **In-Game Live UI Editor** that works across **every mode** (Play, Arena Lobby, Campaign, Campaign Builder, Barracks, Storefront, Comms, Map Builder, Developer Tuning, and Admin) including inside open dialogs/modals:
1. **Global Theme Tokens (`theme_tokens JSONB`):** Live-edit `--spa-*` CSS colors (via existing `ColorStudioPopover`) and global `@fontsource` font stacks (`--spa-font-display`, `--spa-font-ui`, `--spa-font-mono`).
2. **Open Per-Element Overrides (`element_overrides JSONB`):** Click any tagged UI element (`data-ui-id`) to resize/move it with a **desktop-window-style 8-handle transform gizmo**, or adjust its grid column span, order, padding, gap, font, colors, and visibility—all saved per `ui_kits` row in PostgreSQL with zero backend changes needed for future elements.

---

## Step 1: PostgreSQL Migration Delta
Add `theme_tokens` and `element_overrides` to `ui_kits` (keeps existing `slots` and `layout_overrides` intact):

```sql
ALTER TABLE ui_kits
  ADD COLUMN IF NOT EXISTS theme_tokens JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS element_overrides JSONB NOT NULL DEFAULT '{}'::jsonb;
```

---

## Step 2: Go Backend Delta
1. **Struct Updates (`UiKit`):**
   * Add `ThemeTokens map[string]string` (`json:"themeTokens"`) — whitelisted keys only:
     `bgObsidian`, `bgDeck`, `surfaceBulkhead`, `surfaceWell`, `borderDim`, `borderBright`, `cyan`, `amber`, `magenta`, `emerald`, `danger`, `textPrimary`, `textSecondary`, `textMuted`, `fontDisplay`, `fontUi`, `fontMono`.
     * Validate color keys against `^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$` or `^rgba?\([0-9.,\s\%]+\)$`.
     * Validate font keys against an allowlist of bundled fonts (`Orbitron`, `Chakra Petch`, `Space Grotesk`, `JetBrains Mono`, `system-ui`, `ui-monospace`).
   * Add `ElementOverrides map[string]UiElementOverride` (`json:"elementOverrides"`):
     * Validate every map key (`uiId`) against `^[a-z0-9._:-]{1,96}$` (max 200 entries per kit).
     * `UiElementOverride` pointer fields (`*int` / `*float64` / `*string` / `*bool`, `omitempty`) with strict clamping:
       * `widthPx` (`40..2400`), `maxWidthPx` (`40..2400`), `heightPx` (`24..1600`), `minHeightPx` (`24..1600`)
       * `paddingPx` (`0..64`), `gapPx` (`0..48`), `marginTopPx` (`-48..96`), `marginBottomPx` (`-48..96`)
       * `offsetXPx` (`-400..400`), `offsetYPx` (`-400..400`), `scale` (`0.6..1.5`)
       * `colSpan` (`"auto" | "1" | "2" | "3" | "4" | "full"`), `order` (`-20..40`), `hidden` (`bool`)
       * `fontFamily` (`"inherit" | "display" | "ui" | "mono"`), `fontSizePx` (`9..48`), `fontWeight` (`400 | 500 | 600 | 700 | 800 | 900`), `letterSpacingEm` (`-0.05..0.35`)
       * `backgroundColor`, `borderColor`, `textColor` (validated hex/rgba)
2. **Endpoints:**
   * `GET /api/public/ui-kit/active` and `GET /api/admin/ui-kits`: Return `themeTokens` and `elementOverrides`.
   * `POST /api/admin/ui-kits`: Copy `theme_tokens` and `element_overrides` when cloning (`sourceKitId`).
   * `PUT /api/admin/ui-kits/{id}`: Validate, clamp, and persist `theme_tokens` and `element_overrides`.

---

## Step 3: Frontend Service & Dynamic Style Engine (`src/services/uiKitService.ts`)
1. **Types & Metadata:**
   * Export `UiThemeTokens`, `UI_THEME_COLOR_TOKENS` (mapping each key to its `--spa-*` CSS variable and label), `UI_BUNDLED_FONTS` (`Orbitron`, `Chakra Petch`, `Space Grotesk`, `JetBrains Mono`), `UiElementOverride`, and `UiElementOverrides = Record<string, UiElementOverride>`.
   * Add `themeTokens: UiThemeTokens` and `elementOverrides: UiElementOverrides` to `UiKitConfig` and `SaveUiKitPayload`.
2. **Dynamic CSS Injection (`applyUiKitCssVars`):**
   * Accept optional `draftThemeTokens`, `draftElementOverrides`, and `peekOriginal: boolean` (when `peekOriginal` is `true`, temporarily clear all draft/saved theme, layout, and element overrides so the user sees the raw baseline UI).
   * **Theme Tokens:** For each key in `UI_THEME_COLOR_TOKENS` / font keys, call `root.style.setProperty(cssVar, val)` when set, or `root.style.removeProperty(cssVar)` when unset.
   * **Element Overrides:** Maintain a single `<style id="spa-ui-element-overrides">` element in `document.head`. Generate clean `[data-ui-id="<escaped-id>"]` rules for every entry in `effectiveElementOverrides`:
     * `widthPx` -> `width: Xpx !important; flex-shrink: 0;`
     * `maxWidthPx` -> `max-width: Xpx !important;`
     * `heightPx` -> `height: Xpx !important;`
     * `minHeightPx` -> `min-height: Xpx !important;`
     * `paddingPx` -> `padding: Xpx !important;`
     * `gapPx` -> `gap: Xpx !important;`
     * `marginTopPx` / `marginBottomPx` -> `margin-top` / `margin-bottom`
     * `colSpan` -> `grid-column: span N / span N !important;` (or `1 / -1 !important` for `"full"`)
     * `order` -> `order: N !important;`
     * `offsetXPx` / `offsetYPx` / `scale` -> `transform: translate(Xpx, Ypx) scale(S) !important;`
     * `hidden: true` -> `display: none !important;`
     * `fontFamily` -> `font-family: var(--spa-font-display | --spa-font-ui | --spa-font-mono) !important;`
     * `fontSizePx` -> `font-size: Xpx !important;`
     * `fontWeight` -> `font-weight: N !important;`
     * `letterSpacingEm` -> `letter-spacing: Xem !important;`
     * `backgroundColor` / `borderColor` / `textColor` -> `background-color` / `border-color` / `color` (`!important`)
3. **Zustand Store (`useUiKitStore`) Extensions:**
   * Add state:
     * `pickMode: boolean`
     * `selectedElementId: string | null`
     * `peekOriginal: boolean`
     * `draftThemeTokens: UiThemeTokens | null`
     * `draftElementOverrides: UiElementOverrides | null`
   * Add actions:
     * `setPickMode(active)`, `selectElement(uiId)`, `setPeekOriginal(peeking)`
     * `patchDraftThemeToken(key, value | undefined)`
     * `patchDraftElement(uiId, patch)` (synchronous style-tag update for 60fps gizmo dragging)
     * `resetDraftElement(uiId)` / `resetDraftThemeTokens()`
     * Update `discardDraftLayout()` -> `discardAllDrafts()` (resets layout, theme, and element drafts)
     * Update `commitDraftLayout()` -> `commitAllDrafts()` (persists `layoutOverrides`, `themeTokens`, and `elementOverrides` in one `PUT /api/admin/ui-kits/{id}` call and dispatches `UI_KIT_UPDATED_EVENT`).

---

## Step 4: Window-Frame Transform Gizmo & Pick Overlay (`src/components/admin/UiElementGizmoOverlay.tsx`)
Mount at shell level in `src/App.tsx` (lazy-loaded with `__ENABLE_ADMIN_TOOLS__` + `isHouseAdminRole(player.role)`), rendered at **`z-[115]`** (above Base UI Dialogs/Popovers, just below `UiLayoutLiveTunerModal` at `z-[120]`):

1. **Pick Mode (`pickMode === true`):**
   * Attach capture-phase `pointermove`, `click`, and `keydown` (`Escape` cancels Pick Mode) listeners on `window`.
   * Ignore events whose target is inside `[data-ui-tuner-chrome="true"]` (the floating inspector itself).
   * On `pointermove`, find `target.closest('[data-ui-id]')`, highlight its `getBoundingClientRect()` with a dashed amber box + floating label (`uiId · W×H`).
   * On `click`, `preventDefault()` + `stopPropagation()`, call `selectElement(uiId)` and `setPickMode(false)`.
2. **Active Window-Frame Gizmo (`liveTunerOpen && selectedElementId && !peekOriginal`):**
   * Locate `document.querySelector('[data-ui-id="..."]')` and track its live rect via `ResizeObserver` + `scroll` (capture) + `resize`.
   * Render a `pointer-events-none fixed` frame matching the element's rect with `pointer-events-auto` handles:
     * **4 Edge Hit Strips (`N`, `S`, `E`, `W`, 8px thick)** with `ns-resize` / `ew-resize` cursors.
     * **4 Corner Handles (`NW`, `NE`, `SW`, `SE`, 8px amber squares)** with `nwse-resize` / `nesw-resize` cursors.
     * **Top Center Drag Grip** (slim amber pill, `grab` / `grabbing` cursor) to nudge `offsetXPx` / `offsetYPx`.
   * **Drag Math & Modifiers:**
     * Default snap: **4px** grid; hold **`Ctrl`** for **1px** precision.
     * Hold **`Shift`** on corner resize to lock aspect ratio.
     * Horizontal resize updates `widthPx` and `maxWidthPx`; vertical resize updates `minHeightPx` (and `heightPx` if already set).
     * While dragging, display a small floating HUD pill near the cursor showing live `W × H px` or `ΔX, ΔY px`.

---

## Step 5: Upgrade Pop-Out Live UI Editor (`src/components/admin/UiLayoutLiveTunerModal.tsx`)
Keep `FloatingWindow` (`zIndex={120}`, `widthClass="w-[356px]"`, `data-ui-tuner-chrome="true"`):
* **Global Hotkey:** `Alt+Shift+L` toggles `liveTunerOpen` (admin only).
* **Header:**
  * Active kit name + **Pick Element** crosshair button (`pickMode` toggle) + **Peek Original** press-and-hold eye button (`onPointerDown` -> `setPeekOriginal(true)`, `onPointerUp`/`onPointerLeave` -> `setPeekOriginal(false)`).
* **Top Mode Switch (`TacticalTabBar`):**
  1. **`Picked Element`:**
     * **Parent / Child Breadcrumb:** Walk ancestor `[data-ui-id]` nodes from the selected DOM element so you can step up from a card to its parent grid in one click.
     * **Modified Elements Dropdown:** Quick jump list of all `uiId`s with active overrides (including hidden elements so you can unhide them).
     * **3 Compact Micro-Tabs:**
       * `Layout`: `Col Span` (`Auto | 1 | 2 | 3 | 4 | Full`), `Order`, `Width`, `Max Width`, `Min Height`, `Padding`, `Gap`, `Offset X/Y`, `Scale`, `Hidden` switch.
       * `Type`: `Font Family` (`Inherit | Display | UI | Mono`), `Font Size (px)`, `Font Weight`, `Letter Spacing (em)`.
       * `Color`: `Background`, `Border`, and `Text` swatches wired to existing `ColorStudioPopover` (`src/components/common/color/ColorStudioPopover.tsx`).
     * `Reset Element` button.
  2. **`Global Theme`:**
     * Color swatch grid for core `--spa-*` tokens (wired to `ColorStudioPopover`) with per-token reset.
     * Font family `TacticalSelect` dropdowns for `--spa-font-display`, `--spa-font-ui`, and `--spa-font-mono` (from `UI_BUNDLED_FONTS`).
     * Legacy 6-region quick presets collapsible section (keeps existing `layout_overrides` accessible).
* **Footer:** Total dirty count (theme + layout + elements), `Discard`, and `COMMIT TO LIVE KIT`.

---

## Step 6: Shared Primitive `uiId` Prop & Cross-Mode Tagging
1. **Shared Primitives:** Add optional `uiId?: string` prop (spreading `data-ui-id={uiId}` onto the root element) to:
   * `TacticalFrame.tsx`
   * `TelemetryWell.tsx`
   * `ChamferButton.tsx`
   * `SecondaryWorkbenchBar.tsx`
   * `TacticalTabBar.tsx`
2. **Initial Tagging Pass Across Modes** (add `uiId` / `data-ui-id` to key containers & cards):
   * `DeveloperSettingsDashboard.tsx`: `dev.grid`, `dev.telemetry_card`, `dev.graphics_card`, `dev.right_stack`, `dev.uplink_card`, `dev.network_card`, `dev.debug_card`, `dev.sim_card`, `dev.admin_tuning_card` (fixing `AdminDevTuningCard` layout is now 1 click on `Col Span: Full` or dragging its right edge).
   * `MainMenu.tsx`: `menu.windshield_hero`, `menu.play_deck`, `menu.tile.skirmish`, `menu.tile.pvp`, `menu.tile.campaign`, `menu.tile.map_studio`.
   * `ArenaLobbyView.tsx`, `CampaignModeView.tsx`, `CampaignBuilderStudio.tsx`, `FleetDockCard.tsx`, `PilotKitLibraryWorkspace.tsx`, `FleetCommsModal.tsx`, `MapPickerModal.tsx`: tag their main `TacticalFrame` panels and grid wrappers with `<mode>.<panel_name>`.

---

## Verification Checklist
- [ ] Pressing `Alt+Shift+L` (or clicking the Admin bar icon) opens the floating tuner at `z-[120]` and persists across Play, Arena Lobby, Campaign, Campaign Builder, Barracks, Comms, and Dev Tuning.
- [ ] Clicking **Pick Element** highlights any `data-ui-id` container (including inside open modals), intercepts the click, and locks the 8-handle window gizmo onto it.
- [ ] Dragging any edge or corner resizes the element smoothly (4px snap, `Ctrl` for 1px, `Shift` for aspect lock); dragging the top grip nudges X/Y offset; `Peek Original` flashes the baseline layout.
- [ ] Changing a Global Theme color or font updates the entire app immediately; per-element Type/Color overrides apply only to the picked `uiId`.
- [ ] Clicking **COMMIT TO LIVE KIT** saves `theme_tokens`, `layout_overrides`, and `element_overrides` to PostgreSQL and survives a full page reload.
