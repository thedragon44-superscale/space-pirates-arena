# Space Pirate's Arena — Toonami Broadcast Deck Admin UI Overhaul (CLI Handoff)

> **Execution Directive for CLI Agent:** Read this entire specification before editing any files. Execute strictly one phase at a time, running `npx tsc --noEmit`, `npm run build:admin`, and `npm run build:player` after each phase. Do not touch Go backend files, SQL schemas, FlatBuffers definitions, or player-facing HUD/gameplay views.

---

## 0. Non-Negotiable Engineering Guardrails

1. **100% Data-Driven (Zero Hardcoding):**
   - Never hardcode unit lists, stats, ruleset defaults, game modes, resource tiers, drop tables, lore hierarchies, audio paths, or fallback character names (e.g., remove the hardcoded `'Ally XO (Mara Vey)'` fallback in `TelemetryTriggerMatrixPanel` and derive from loaded DB cast data).
   - Every dropdown, chip matrix, placeholder default (e.g., Map Pool blueprint defaults), and KPI calculation must derive strictly from existing PostgreSQL-backed (`sp_*`) API payloads and Zustand stores.
2. **Zero Breaking Changes (Additive-First Refactor):**
   - Preserve all existing API endpoints, request/response payload shapes, store actions, and external component prop signatures.
   - Build all new visual primitives additively in `src/components/admin/ui/` before migrating any screen.
   - **Reuse Existing Phase 1 Primitives:** Inspect the codebase first for `BufferedNumberInput`, `useUndoStack`, and `ConfirmDeleteDialog`. Wrap and style these existing modules rather than duplicating or rewriting their core logic.
   - Do not modify shared player components (`src/components/ui/*`) in ways that break the player build—keep Toonami Broadcast Deck styling scoped to `--spa-*` admin classes and `src/components/admin/ui/*`.
3. **Hard Platform Constraints:**
   - **Zero `backdrop-filter` / `backdrop-blur`:** Strictly forbidden (WebKitGTK / WebGL2 compositing constraint).
   - **Motion Budget:** `75ms linear` state snaps (`.spa-snap`), zero idle pulse/glow animations, `prefers-reduced-motion` compliant.
   - **Viewport Lock:** Root stays `100vw × 100vh; overflow: hidden; user-select: none` with internal `flex-1 min-h-0 overflow-y-auto` scroll regions (add `select-text` on read-only copyable specs like Field Manual tables and asset paths).
   - **Portal & Hotkey Discipline:** Base UI (`@base-ui/react`) portals at `z-[100]` (Dialogs), `z-[110]` (Selects/Comboboxes/DatePickers/Tooltips), `z-[120]` (OKLCH Color Studio). Gate `react-hotkeys-hook` whenever any `<Dialog>` is open.
   - **Integer-Cents Currency Law:** All monetary values (`balance_cents`, `price_cents`, `delta_cents`) must be parsed and computed as exact integer cents (`Math.round` prohibited on float multiplication; parse dollar/cent strings directly into integer cents).

---

## 1. Visual Design System — Toonami Broadcast Deck Tokens

Update `src/styles/spa-tactical.css` (preserving all existing `--spa-*` variable names so Dialect A screens upgrade seamlessly without breaking):

### 1.1 Color & Surface Tokens
```css
:root {
  /* Broadcast Surfaces */
  --spa-bg-obsidian: #06070a;        /* Pitch broadcast black canvas */
  --spa-bg-deck: #0c0e14;            /* Side rails, sub-headers, unit tabs */
  --spa-surface-bulkhead: #12141c;   /* Matte charcoal plates, sticky bars, modals */
  --spa-surface-well: #08090e;       /* Recessed input/telemetry wells */

  /* Ink & Structural Borders */
  --spa-border-dim: #2b3040;         /* Resting 2px structural ink border */
  --spa-border-bright: #f4f5f0;      /* Active/selected bone-white ink border */
  --spa-text-primary: #f4f5f0;       /* Bone-white primary ink */
  --spa-text-secondary: #9aa3b5;     /* Secondary labels */
  --spa-text-muted: #5c6475;         /* Metadata, placeholders, unit badges */

  /* Suite & Semantic Signal Accents */
  --spa-cyan: #00e5ff;               /* Focus, Dev Tuning, Search, Media */
  --spa-cyan-dim: rgba(0, 229, 255, 0.14);
  --spa-amber: #ffb000;              /* Admin Suite, Dirty State, Space Bucks, Primary CTA */
  --spa-amber-hot: #ffc933;
  --spa-amber-dim: rgba(255, 176, 0, 0.14);
  --spa-emerald: #22f59e;            /* Acid Green: Live, Online, Valid, Positive Delta */
  --spa-emerald-dim: rgba(34, 245, 158, 0.14);
  --spa-magenta: #ff2e7a;            /* Bump Magenta: Super Admin, High-Impact RBAC */
  --spa-magenta-dim: rgba(255, 46, 122, 0.14);
  --spa-danger: #ff3b5c;             /* Destructive, Errors, Negative Delta */
  --spa-danger-dim: rgba(255, 59, 92, 0.16);

  /* Hard-Offset Zero-Blur Shadows */
  --spa-shadow-hard: 3px 3px 0px #000000;
  --spa-shadow-hard-lg: 4px 4px 0px #000000;
  --spa-shadow-focus-cyan: 2px 2px 0px var(--spa-cyan);
  --spa-shadow-focus-amber: 2px 2px 0px var(--spa-amber);
}
```

### 1.2 Utility Classes to Add in `src/styles/spa-tactical.css`
- **Hard-Press Tactile Snap (`.spa-btn-deck`):** `border-2 border-solid shadow-[3px_3px_0px_#000000] transition-transform duration-75 ease-linear active:translate-x-[2px] active:translate-y-[2px] active:shadow-[1px_1px_0px_#000000]`.
- **Hazard Stripe Hatch (`.spa-hazard-hatch`):** Diagonal `45deg` repeating linear gradient (`rgba(255,176,0,0.09)` for locked/disabled states; `rgba(255,59,92,0.12)` for danger headers) — zero blur, pure CSS.
- **Broadcast Meter Track (`.spa-meter-track`):** `h-2.5 bg-[#06070a] border-2 border-[#2b3040]` with `repeating-linear-gradient(90deg, transparent 0 9px, rgba(255,255,255,0.08) 9px 10px)` tick notches.
- **Clip-Safe Focus & Dirty Rules:**
  - Retire `rounded-md`, `rounded-lg`, and `rounded-full` across all 30 admin files.
  - All inputs/wells are `rounded-none` with `border-2`.
  - Never apply `ring-1`/`ring-2` to `.spa-chamfer-*` elements (`clip-path` slices rings).
  - Focus state on inputs: `border-[var(--spa-cyan)] shadow-[2px_2px_0px_var(--spa-cyan)]`.
  - Dirty state on `TacticalField`: `border-l-4 border-l-[var(--spa-amber)] bg-[rgba(255,176,0,0.07)]`.
  - `Ctrl+K` highlight (`useConfigFieldHighlight`): inset `border-[var(--spa-cyan)] shadow-[inset_0_0_0_2px_var(--spa-cyan)] bg-[var(--spa-cyan-dim)]`.
- **Bracketed Chyron Typography:** Eyebrow labels, units, hotkeys, and dirty counts use `[LABEL]` uppercase `JetBrains Mono` (`tabular-nums`). Inverted badges use solid accent fills with jet-black bold text (`text-[#06070a] font-bold`).

### 1.3 Strict Control Density Scale
Retire all `h-6` and `h-9` input drift in admin screens:
- **`size="sm"` (`h-7` / `28px`):** Dense tables, Units Roster sliders, Rulesets matrices, Map Spawn Pools grid, Campaign beat rows, Accounts inline cells.
- **`size="md"` (`h-8` / `32px`):** Standard forms, search/profile toolbars, modal forms, Storefront/Packs/Pilots identity fields.
- **Buttons:** Replace all legacy rounded shadcn `<Button>`s inside admin files with `<DeckButton size="sm" | "md">` (or styled `<ChamferButton>`) and `<DeckIconButton>` (`h-7 w-7` / `h-8 w-8`, `rounded-none` for table/stepper cells).

---

## 2. Canonical Admin Input Interface Kit (`src/components/admin/ui/`)

Create/standardize these 14 components (barrel-exported from `src/components/admin/ui/index.ts`):

1. **`TacticalField.tsx`:** Replaces `ConfigFieldBox`, `FieldBox`, `HighlightedModeField`, `LoreFieldBox`, `PoolFieldBox`.
   - `rounded-none`, `border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-2`.
   - Top row: `[LABEL]` eyebrow (`font-mono text-[10px] uppercase`) + lock icon if `locked` | right side: inverted delta chip (`[+15]` emerald / `[-15]` danger), single-click `[↺]` undo button (tooltip showing baseline value), and `?` `<ConfigHelpTrigger>` (upgraded to `--spa-surface-bulkhead` + `border-2 border-[var(--spa-border-bright)]`, zero `text-slate-*`).
   - Dirty state: `border-l-4 border-l-[var(--spa-amber)] bg-[rgba(255,176,0,0.07)]`.
   - Locked state: `.spa-hazard-hatch` header strip + disabled input.
   - Error footer: `text-[10px] font-mono text-[var(--spa-danger)]`.
2. **`TacticalNumberInput.tsx` (Wraps Phase 1 `BufferedNumberInput`):**
   - Replaces `ClampedNumericInput`, synchronous `onChange`-clamping inputs, raw `WT`/`CD` inputs, and `MapPoolPanel` uncontrolled `defaultValue` inputs.
   - Flex composite (`h-7` or `h-8`, `rounded-none`, `border-2`): optional drag-scrub grip on label/left (`Shift`=10×, `Alt`=0.1×) | right-aligned `BufferedNumberInput` | **flush right-docked unit block** (`border-l-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] px-1.5 text-[10px] font-mono uppercase`, eliminating `w-20` + `pr-6` overlap permanently) | optional micro `-`/`+` steppers.
   - Hard clamps `[min, max]` on `Blur` / `Enter`; `Escape` reverts.
3. **`TacticalSliderField.tsx`:**
   - Wrapped in `TacticalField`. Pairs a Toonami `.spa-meter-track` Base UI `<Slider>` (normalized to scalar `number`, chunky `12×18px` studio fader thumb with bone-white center stripe) + `TacticalNumberInput` (`min-w-[96px]`, expanding to `108px` for 3+ char units like `°/s`) + optional `[∞]` Unlimited (`-1`) toggle + optional utility button slot (e.g. `Map Scale`).
4. **`TacticalCurrencyInput.tsx` (Integer-Cents Aware):**
   - Leading `$` / Space Bucks block (`bg-[var(--spa-bg-deck)] text-[var(--spa-amber)]`) + buffered dollar string parsed via integer-string math into `int64` cents + trailing `[1,000¢]` readout.
   - Optional quick-increment chips (`[+$5]`, `[+$10]`, `[+$25]`) and live `CURRENT → RESULT` balance preview banner (locks submit + turns `--spa-danger` on insufficient funds during Debit).
5. **`TacticalSelect.tsx` (Upgraded):**
   - Styled with `2px` borders, `4px 4px 0 #000` broadcast slate popover (`z-[110]`), inverted solid-accent active option rows (black bold text on Cyan/Amber/Magenta).
   - Replaces all **9 raw `<Select>` leaks** (`AccountsAdminDashboard` ×6, `UnitSizeScaleModal` ×2, `LoreHierarchyPanel` ×1).
   - Strip all caller `triggerClassName` rainbow overrides (`border-sky-400/35`, etc.); use `accent` prop exclusively.
6. **`TacticalCombobox.tsx`:**
   - Replaces all **7 native `<datalist>` leaks** (`CutsceneSequencerPanel`, `TelemetryTriggerMatrixPanel`, `CastAudioBrowserPanel`, `CommanderNarrativeSection`).
   - Base UI Popover (`z-[110]`) + searchable/creatable text input (`creatable?: boolean` with `+ CREATE "{query}"` footer), grouped sections, clear `×`, optional sprite thumbnail or 1-click audio preview button.
7. **`TacticalSwitch.tsx` (Broadcast Rocker):**
   - Rectangular `2px`-bordered rocker housing with bold `[OFF]` / `[ON]` micro-blocks (active side flips to inverted Cyan or Acid Green).
   - `size="sm"` in dense tables/cards; `size="default"` in setting rows. Supports dirty indicator + undo when used via `TacticalSwitchRow`.
8. **`TacticalSegmentedControl.tsx`:**
   - Replaces ad-hoc `role="radiogroup"` strips and broken `data-[pressed]:` `ToggleGroupItem` in `CutsceneSequencerPanel`. Uses Base UI v1 `data-pressed:` with inverted accent fills.
9. **`TacticalChipMatrix.tsx`:**
   - Unifies Map Compatibility, Showcase Units, Resource Archetypes, Curated Loadouts, and Victory Rewards into a single `2px`-bordered toggle matrix with header counter (`[SELECTED: 4 / 6 MAX]`) and `[CLEAR]` action.
10. **`TacticalMediaSlot.tsx`:**
    - Merges `PortraitUploadFrame`, `MinioAssetUploadSlot`, and `AssetDropzone` (`variant: 'portrait' | 'backdrop' | 'audio' | 'batch'`).
    - Fixes: keyboard focusable (`tabIndex={0}` + `Enter`/`Space`), `dragDepthRef` counter eliminating child `onDragLeave` flicker, unified `h-7` action bar (`UPLOAD`, `LIBRARY`, `COPY`, `CLEAR`), WebP savings badge (`AUTO-WEBP ON | -84%`), resilient error+Retry (never clipped), batch queue `CLEAR` button.
11. **`SpriteFramingDeck.tsx`:**
    - Deduplicates the 3 framing editors (`LoreAIEditor`, `CommanderNarrativeSection`, `CastAudioBrowserPanel`, `SPAPilotCreatorPanel`).
    - Live viewport switcher (`COMMS-HUD | FULL-STAGE | CCG CARD`) + 3 `TacticalSliderField`s (`Scale 50–300%`, `X -100..100%`, `Y -100..100%`) + `Flip X` rocker + preset chips (`CENTER`, `BUST`, `CLOSE-UP`, `RESET`).
12. **`TacticalAudioStrip.tsx` + `src/stores/useAdminAudioStore.ts`:**
    - Singleton audio store so starting any track cleanly pauses others and highlights active state globally.
    - True `Play / Pause` toggle (never calls `stopAudio()` or resets to `0:00`), dedicated `Stop` button, seekable 20Hz `<Slider>`, tabular `0:04.2 / 0:18.5` readout, `CLEAN | RADIO` filter toggle, and volume/mute control.
13. **`TacticalDateTimePicker.tsx` & `ColorSwatchPicker` Mandate:**
    - Replaces native `<input type="datetime-local">` in `SPAStorefrontAdminPanel` with a dark obsidian Base UI popover (`z-[110]`), quick presets (`+24H`, `+7D`, `+30D`, `NO EXPIRY`), and explicit `LOCAL → UTC` badge.
    - Replace the 2 raw `<input type="color">` instances in `SPAGameModesEditor` with the existing `z-[120]` OKLCH `ColorSwatchPicker`.
14. **Structured Config Builders & `ValidatedJsonDrawer.tsx`:**
    - `StageCueBuilder` (`CutsceneSequencerPanel`): `Radio Filter` rocker, `Screen Shake` segmented control, `Backdrop Override` combobox.
    - `MissionOverridesBuilder` (`MissionAssemblerPanel`): Structured `TacticalField` controls for numeric/boolean mission overrides + collapsible raw JSON view.
    - `UnitStatModifiersEditor` (Dialect A rewrite): Single grouped `TacticalCombobox` (replacing redundant pills + search + select + add), polarity-colored rows (`+` emerald / `-` danger), duplicate-variable guard, full `unit` display (no `length > 5` truncation), dirty/undo support.
    - `ValidatedJsonDrawer` (`UnitsEditor` JSONB fields): Live `VALID JSON` / parse error badge that **exposes `hasInvalidJson` to disable Save** (preventing silent discard).

---

## 3. Shell, Bottom Chyron Commit Bar & 2-Tier Destructive Safety

1. **`WorkbenchCommitBar.tsx` (Adult Swim Bottom Chyron):**
   - Wired to Phase 1 `useUndoStack`. Docks cleanly at the bottom of the active workspace (`shrink-0`, `border-t-2 border-[var(--spa-amber)] bg-[#06070a] px-4 py-2`, `75ms linear`).
   - Left: inverted amber badge `[ N UNSAVED CHANGES ]` (or danger `[ INVALID JSON — FIX TO SAVE ]`).
   - Center: unified save/error toast ticker (removes buried inline text in Rulesets and left-rail toasts in Units Editor).
   - Right: `[UNDO CTRL+Z]`, `[DISCARD]`, solid amber `[COMMIT CTRL+S]`, and optional `[SAVE ALL (M)]` for multi-record editors.
   - **Universal Navigation Guard:** Intercepts tab/suite/profile/trigger switches and Campaign `Launch Test Mission` when `dirtyCount > 0` (`Save & Continue` | `Discard & Continue` | `Cancel`).
2. **2-Tier Destructive Safety:**
   - **Tier 1 (`InlineConfirmArm.tsx`):** Morphs inline delete icon into `CONFIRM? [YES] [NO]` (`h-7`, auto-disarms after 4s or blur). Use for Map Pool rows, Expressions, Barks, Promos, Bundles, Modifier rows, unreferenced Media.
   - **Tier 2 (Phase 1 `ConfirmDeleteDialog.tsx` styled as Toonami `danger`/`magenta` modal):** Explicit Impact Summary (record name, child/FK counts, or balance/role delta), `Cancel` + armed action button disabled while `busy`. Use for deleting Ruleset Profiles, Game Modes, Units, Commanders, Pilots, Requisition Packs; Debiting Space Bucks; Promoting Role to `house_admin`/`super_admin`; `Grant All Enabled Pilots`; Force Deleting FK-referenced Media; `Reset Defaults` in Dev Tuning. Replaces all 10+ unconfirmed deletes and `window.confirm(...)`.
3. **Global Chrome Upgrades:**
   - **`AdminEngineeringRail`:** Replace native `title` attributes on the `52px` collapsed rail with Base UI `<Tooltip>` (`z-[110]`, `delay={120}`) + `6px` `--spa-amber` dirty indicator pips per workspace (rolled up to Bay headers when collapsed).
   - **`SecondaryWorkbenchBar`:** Keep strictly for navigation and read-only utilities (remove duplicate Save buttons once `WorkbenchCommitBar` is mounted). Upgrade `CampaignBuilderStudio` center tabs to `TacticalTabBar`.
   - **`VariableInfoModal` (`Ctrl+K`):** Replace `max-h-[52vh]` with `flex-1 min-h-0` inside a `max-h-[82vh]` flex modal; wire `Enter` to trigger Jump; call `scrollIntoView({ block: 'nearest' })` on `ArrowUp`/`ArrowDown`; replace legacy `indigo`/`sky`/`purple` badges with `--spa-*` tokens; remove orphaned `aiBehavior` / `compatibleDoctrines` keys.

---

## 4. Phased Implementation Plan (30 Files · 4 Isolated Commits)

### Phase 1 — Foundation, Tokens & Shell (Zero Existing Screen Regressions)
- Update `src/styles/spa-tactical.css` with Section 1 Toonami Broadcast Deck tokens & utilities.
- Build/adapt the 14 primitives in `src/components/admin/ui/` (integrating existing `BufferedNumberInput`, `useUndoStack`, `ConfirmDeleteDialog`), plus `useAdminAudioStore`, `WorkbenchCommitBar`, and `InlineConfirmArm`.
- Upgrade `AdminNavDrawer.tsx` (tooltips + dirty pips), `EngineeringSuiteBar.tsx`, and `VariableInfoModal.tsx`.
- **Gate:** `npx tsc --noEmit && npm run build:admin && npm run build:player` + commit.

### Phase 2 — P0 High-Friction & Dialect-C Core Workbenches
- **`SPAPilotCreatorPanel.tsx` (3,752 LOC):** Full migration off `rounded-lg`/`slate-*`/`h-9`; 3-column workstation (`280px` library | sticky `260px` live `<PilotCcgCard />` + `TacticalMediaSlot` | right `TacticalTabBar` replacing 6 default-closed accordions); add `Flip X` via `SpriteFramingDeck`; swap Doctrine `0..1` floats to `TacticalSliderField`; wire `WorkbenchCommitBar` + `ConfirmDeleteDialog` / `InlineConfirmArm`.
- **`SPAPilotPacksEditor.tsx` (918 LOC):** Migrate to Toonami tokens; `TacticalSegmentedControl` for Mode; live horizontal drop-probability stacked bar + zero-weight/empty-curated validation; `TacticalCurrencyInput` for price; unify Dismantle Yields into `WorkbenchCommitBar` (remove per-card mini `Save` buttons); replace `window.confirm` with `ConfirmDeleteDialog`.
- **`UnitStatModifiersEditor.tsx` (562 LOC):** Full rewrite to Dialect A single-combobox builder with polarity chips, duplicate guard, full units, and dirty/undo.
- **`SpacePiratesArenaMapPoolPanel.tsx` (759 LOC):** Eliminate silent `onBlur` auto-save; unify Map Cap + Pool rows under `WorkbenchCommitBar` (`Ctrl+S`); convert ragged flex-wrap rows into aligned sticky-header CSS Grid with live `sharePct%` bars and DB-default placeholders (`def: 45s`); add `InlineConfirmArm` + nav guard.
- **`SpacePiratesArenaUnitsEditor.tsx` (4,006 LOC) + `UnitSizeScaleModal.tsx` (1,028 LOC):** Tighten left rail to `300px / xl:360px`; move toast to `WorkbenchCommitBar` + add `Save All`; use `TacticalSliderField` (non-overlapping units, hard `max` clamp); gate Ballistics/Thermal cards with `.spa-hazard-hatch` banner when `!canFire` and Harvester fields on non-harvesters; wire `ValidatedJsonDrawer` to disable Save on invalid JSON; confirm roster deletes. In `UnitSizeScaleModal`: wrap in `TacticalFrame`, upgrade 2 raw `<Select>`s to `TacticalSelect`, fix `0px` default display bug, add `Revert` + delta pill, non-passive cursor-centered wheel zoom, keep open on save error.
- **Gate:** `npx tsc --noEmit && npm run build:admin && npm run build:player` + commit.

### Phase 3 — P1 Rulesets, Lore, Commerce & Accounts
- **`SPAAdminDashboard.tsx` (Rulesets, 2,031 LOC):** Sticky `h-12` profile bar (Clone in popover, uniform `h-8` controls); decompose Section 3's 17-field wall into 5 labeled sub-decks (`Cargo Logistics`, `Rally & Repair`, `Cryo Physics`, `Arena Geometry`, `AI Difficulty Curves` with `TacticalSliderField`s); wire dirty/undo to switches; upgrade BGM to `TacticalCombobox` + `TacticalAudioStrip`; mount `WorkbenchCommitBar` + `ConfirmDeleteDialog`.
- **`SPAGameModesEditor.tsx` (1,130 LOC):** Migrate off `slate-*`; swap 2 `<input type="color">` to `ColorSwatchPicker`; swap raw `<textarea>`; unify Map & Showcase chips to `TacticalChipMatrix`; full dirty/undo + `ConfigHelpTrigger` + `WorkbenchCommitBar` + `ConfirmDeleteDialog`.
- **`SpacePiratesArenaResourcesEditor.tsx` (1,095 LOC):** Fix sky vs amber dirty clash; align flex-wrap inputs into tabular grid with `TacticalNumberInput`; unify Creator/Card archetype chips; swap `MinioAssetUploadSlot` to `TacticalMediaSlot`; wire `Save All` + `WorkbenchCommitBar`.
- **`SpacePiratesArenaLoreAIEditor.tsx` (2,166 LOC) + `CommanderNarrativeSection.tsx` (1,470 LOC):** Convert 3,600-LOC vertical scroll + nested tabs into 5 top-level `TacticalTabBar` dossier tabs (`Identity & Portrait`, `Expressions & Framing`, `Telemetry Barks`, `AI Deploy & Nav`, `Fleet Dock`); wire dirty/undo to all 30+ fields; replace raw `WT`/`CD` inputs & 4 `<datalist>` leaks; align Bark `TacticalSelect`s to `h-7`; add `WorkbenchCommitBar` + Tier 1/2 confirmations.
- **`SpacePiratesArenaLoreHierarchyPanel.tsx` (1,144 LOC):** Upgrade 2×2 `max-h-60` cards to a 4-column cascading Miller-column browser (`Planets → Nations → Navies → Naval Ranks`) with search, reparenting `TacticalSelect`, `TacticalMediaSlot` crests (no `rounded-full`), and cascade-count `ConfirmDeleteDialog`.
- **`SPAStorefrontAdminPanel.tsx` (859 LOC):** Migrate to Toonami tokens; replace native `datetime-local` with `TacticalDateTimePicker`; click-to-edit Promos; expose `sortOrder`/`sku`; `TacticalCurrencyInput` pricing; Orders search/filter/pagination; Tier 1/2 delete confirmation.
- **`AccountsAdminDashboard.tsx` (2,259 LOC) + `AccountSpaceBucksModal.tsx` (435 LOC) + `AccountPilotInventoryModal.tsx` (627 LOC):** Replace all 6 raw `<Select>`s with `TacticalSelect` (searchable Naval Rank); fix `Admins` KPI filter (`house_admin` + `super_admin`); clean `#070c18`/`slate-*` in modals; add show/hide password toggle + Password Schema dry-run preview; gate Role promotion to Admin behind `ConfirmDeleteDialog` (`accent="magenta"`). In Space Bucks: `TacticalCurrencyInput` + `Current → Resulting` preview + auto-switching Reason Tags + Debit/Bundle confirmations + explicit `<Label>`s & click-to-edit on Bundles. In Inventory: replace `h-[420px]`/`h-[370px]` with `flex-1 min-h-0`, unify `-1/+1/+5` to `DeckIconButton`, zero-default Crafting Stock inputs with `old → new` preview, clear `×` on search, `Done` footer, confirm `Grant All Enabled Pilots`.
- **Gate:** `npx tsc --noEmit && npm run build:admin && npm run build:player` + commit.

### Phase 4 — Campaign Studio, Media Library & Dev Polish
- **`CampaignBuilderStudio.tsx` + 4 Panels + `MediaPickerModal.tsx` + `AssetDropzone.tsx`:** Upgrade pipeline bar to `TacticalTabBar` with cross-stage dirty guard; Stage 1 tabbed right pane + `TacticalCombobox` + `SpriteFramingDeck` + `TacticalAudioStrip`; Stage 2 stable UUID beat keys + `TacticalSegmentedControl` (`data-pressed:`) + Duplicate Beat + `StageCueBuilder`; Stage 3 side-by-side Bark list/inspector + trigger-switch dirty guard + remove hardcoded `'Ally XO (Mara Vey)'`; Stage 4 strip rainbow select borders + `TacticalChipMatrix` + `MissionOverridesBuilder` + test-launch dirty guard; `MediaPickerModal` add `sfx` tab + unified `DeckButton` + `TacticalAudioStrip`.
- **`SPAMediaLibraryPanel.tsx` (785 LOC):** Wire `TacticalAudioStrip` (fixes Pause resetting to `0:00` + adds volume/mute); unify audio/image card corners & `h-7 w-7` buttons; add tag/codec/unassigned-SFX filters; confirm deletes/cue unbinds.
- **`SpacePiratesArenaRulesModal.tsx` (1,005 LOC):** Add Mode preview `TacticalSelect` in Admin Preview header; `overflow-x-auto` on Resource Tiers table; `select-text` on spec cells.
- **`DeveloperSettingsDashboard.tsx` (794 LOC):** Fix Server Uplink heading accent (`--spa-cyan` match), replace remaining raw hexes with tokens, normalize `<Slider>` scalar adapter, gate `Reset Defaults` behind `ConfirmDeleteDialog`, add quick filter bar.
- **Gate:** `npx tsc --noEmit && npm run build:admin && npm run build:player` + commit.

---

## 5. Final Verification Suite (Run After Phase 4)

Run these static checks across `src/components/admin/` and `src/pages/` (admin/studio/dev files) to confirm 100% compliance:

```bash
# 1. Type-check & dual production builds (must exit 0)
npx tsc --noEmit && npm run build:admin && npm run build:player

# 2. Zero forbidden backdrop-blur leaks
grep -rn "backdrop-blur\|backdrop-filter" src/components/admin/

# 3. Zero native HTML control leaks in admin suites
grep -rn "<datalist\|type=\"color\"\|type=\"datetime-local\"\|window\.confirm" src/components/admin/
```
