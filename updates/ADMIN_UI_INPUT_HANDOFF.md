# Space Pirate's Arena — Admin Menus & Input Interface Visual Audit Handoff

> **Purpose:** Comprehensive visual, structural, and input-interface audit of **every Admin & Engineering Bay menu, sub-tab, form, uploader, picker, table, and modal** in Space Pirate's Arena (30 source files · ~34,500 LOC audited). Prepared as a zero-repo-access handoff brief for a UI/UX design model to architect an extensive, cohesive upgrade of the entire admin experience and input component system.
>
> **Scope:**
> - **Suite 1 — SPA Admin Dashboard (`SPAAdminDashboard`):** 5 Engineering Bays / 14 Workspaces (`Global Rulesets`, `Game Modes`, `Units Roster`, `Resources`, `Map Spawn Pools`, `AI Naval Commanders`, `Pilot Studio`, `Evo Trees`, `Requisition Packs`, `Ranks & Catalogs`, `Canon Lore Hierarchy`, `Storefront & Promos`, `Media Library` [5 categories], plus `Field Manual Preview`, `Unit Size Scale Modal`, and `Unit Stat Modifiers Editor`).
> - **Suite 2 — Campaign Builder Studio (`CampaignBuilderStudio`):** 4-Stage Pipeline (`Cast & Audio Browser`, `Cutscene Sequencer`, `Telemetry Trigger Matrix`, `Mission Assembler`) + `MediaPickerModal` + `AssetDropzone`.
> - **Suite 3 — Accounts Admin Dashboard (`AccountsAdminDashboard`, Super Admin):** KPI Ledger, 8-Column RBAC Table, 5 Account Modals + `AccountSpaceBucksModal`, `SpaceBucksBundlesModal`, and `AccountPilotInventoryModal`.
> - **Suite 4 — Developer Tuning (`DeveloperSettingsDashboard`):** Benchmark tactical workbench (Graphics/WebGL2, Server Uplink, Netcode, Debug Overlays, Simulation) + shared `DeckOpsSwitcher` & `VariableInfoModal` (`Ctrl+K` Global Config Search).

---

## Hard Technical & Platform Constraints (Must Preserve in Redesign)

1. **Desktop Target:** Tauri v2 desktop window (`WebKitGTK` on Linux, `WebView2` on Windows) + modern desktop browsers (`1280×720` minimum through `2560×1440` ultrawide). Root is locked to `100vw × 100vh; overflow: hidden; user-select: none` with internal scroll regions.
2. **Zero `backdrop-filter` / `backdrop-blur`:** Strictly forbidden (currently **0 instances** across all 30 files) due to WebKitGTK compositing overhead near WebGL2 viewports. Depth must rely on solid/translucent vertical gradients, inset top specular hairlines, recessed wells, and dark shadows.
3. **Motion Budget:** Snappy `75ms linear` state snaps (`.spa-snap`), zero idle pulse/glow animations, `prefers-reduced-motion` compliant.
4. **Portal & Z-Index Discipline:** All popovers, selects, tooltips, and dialogs mount via Base UI (`@base-ui/react`) portals above `<canvas>` (`z-[100]` dialogs, `z-[110]` selects, `z-[120]` OKLCH Color Studio). Keyboard shortcuts (`react-hotkeys-hook`) must gate whenever a `<Dialog>` is open.
5. **Integer Cents Currency Law:** All monetary values (`balance_cents`, `price_cents`, `delta_cents`) are `int64` integer cents in PostgreSQL — currency inputs must never suffer float rounding drift and should surface exact cents/delta clarity.
6. **Zero Hardcoding / Database-Driven:** All unit stats, rulesets, modes, resources, packs, and lore load from PostgreSQL (`sp_*` tables).

---

## Executive Summary & Quantitative Audit Scorecard

Static and line-by-line inspection across all 30 admin/dev files reveals a **severe three-way visual and ergonomic split**:

| Audit Metric | Count | Audit Finding |
|---|---:|---|
| **Files Audited** | **30** | 28 Admin/Studio components + `DeveloperSettingsDashboard` + `VariableInfoModal` |
| **Total `<Input>` Instances** | **197** | Spanning 4 heights (`h-6`, `h-7`, `h-8`, `h-9`) and 4 incompatible numeric behaviors |
| **Total `<TacticalSelect>` vs Raw Base UI `<Select>`** | **71 vs 9** | 9 raw `<Select>` leaks (`AccountsAdminDashboard` ×6, `UnitSizeScaleModal` ×2, `LoreHierarchy` ×1) |
| **Native HTML Control Leaks** | **15** | 7 raw `<input>` (incl. 2 `<input type="color">`, 2 unstyled `WT`/`CD`, 1 `<input type="datetime-local">`), 1 raw `<textarea>`, **7 native `<datalist>`** dropdowns (OS-white popups!) |
| **`<Switch>` / `<Slider>` / `<ColorSwatchPicker>`** | **39 / 23 / 12** | Mixed `size="sm"` (`14×24px`) vs default (`18×32px`); mixed scalar vs array `<Slider>` values |
| **Corner Geometry Conflict: `rounded-*` vs `.spa-chamfer-*`** | **306 vs 154** | **2:1 legacy rounded leakage** — `rounded-lg`/`rounded-md`/`rounded-full` directly colliding with 45° chamfered surfaces and `rounded-none` inputs |
| **Button Fragmentation: shadcn `<Button>` vs `<ChamferButton>`** | **209 vs 45** | Both button families routinely sit side-by-side inside the **same toolbar, card, or stepper cluster** |
| **`<TacticalFrame>` Adoption** | **17** | Used in `DeveloperSettings`, `RulesModal`, `VariableInfoModal`, `Accounts` modals, `MediaPickerModal` — **0 instances** in Units, Rulesets, Game Modes, Resources, Lore, Pilots, Packs, Storefront, or Campaign panels |
| **`backdrop-blur` Leaks** | **0** | Clean compliance |

### The 3 Competing Visual Dialects Currently Shipping Side-by-Side

| Dialect | Visual Signature | Representative Files |
|---|---|---|
| **Dialect A — Pure Tactical (`--spa-*` + Chamfered Primitives)** | `TacticalFrame`, `TelemetryWell`, `ChamferButton`, `TacticalTabBar`, `spa-chamfer-sm/md/lg`, `--spa-surface-*`, `Orbitron` + `JetBrains Mono` | `DeveloperSettingsDashboard`, `SpacePiratesArenaRulesModal`, `VariableInfoModal`, `AssetDropzone`, `AdminNavDrawer`, `SecondaryWorkbenchBar` |
| **Dialect B — Hybrid Sharp + Legacy Leaks** | Mixes `spa-surface-telemetry` / `--spa-*` tokens with `rounded-none` boxes, hardcoded `#040814`/`#070c18` hexes, raw Tailwind `slate-*`/`white/15`, and default rounded shadcn `<Button>`s | `SPAAdminDashboard`, `ResourcesEditor`, `MapPoolPanel`, `UnitsEditor`, `LoreAIEditor`, `CommanderNarrativeSection`, `LoreHierarchyPanel`, `MediaLibraryPanel`, `AccountsAdminDashboard`, `AccountSpaceBucksModal`, `AccountPilotInventoryModal`, `CampaignBuilderStudio` + 4 panels, `MediaPickerModal`, `PortraitUploadFrame` |
| **Dialect C — 100% Legacy Rounded Slate** | Zero `--spa-*` tokens, zero chamfers; `rounded-lg`/`rounded-md`/`rounded-full`, `bg-slate-950/75`, `bg-slate-900/60`, `border-slate-800`, `h-8`/`h-9` inputs, `font-sans`, `window.confirm` | `SPAPilotCreatorPanel` (3,752 LOC), `SPAPilotPacksEditor` (918 LOC), `SPAStorefrontAdminPanel` (859 LOC), `UnitStatModifiersEditor` (562 LOC), `MinioAssetUploadSlot` (311 LOC), `SPAGameModesEditor` (1,130 LOC — partial) |

---

## 1. Global Design System Tokens & Shared Primitives Baseline

### 1.1 Typography (`src/App.css` & `src/styles/spa-tactical.css`)
- **Display (`--spa-font-display`):** `'Orbitron', 'Chakra Petch', sans-serif` (weights 600–900) — suite headers, section titles, primary CTAs, card titles.
- **UI Body (`--spa-font-ui`):** `'Chakra Petch', 'Space Grotesk', system-ui, sans-serif` (weights 400–700) — descriptions, helper text, long-form copy.
- **Telemetry / Mono (`--spa-font-mono`):** `'JetBrains Mono Variable', ui-monospace, monospace` + `.spa-tabular` (`font-variant-numeric: tabular-nums`) — numeric inputs, labels, keys, tables, badges, hotkeys.

### 1.2 Core Surface, Border & Semantic Accent Tokens
| Layer / Role | CSS Token | Value | Intended Use |
|---|---|---|---|
| Void Backdrop | `--spa-bg-obsidian` | `#05070d` | Root viewport, deep canvas wells |
| Chrome / Rail | `--spa-bg-deck` | `#0a0e17` | Side rails, popover headers, card sub-headers |
| Structural Plate | `--spa-surface-bulkhead` | `#111622` (grad `#171e2d → #0e131e`) | Sticky bars, modal shells, inspector headers |
| Panel Fill | `.spa-surface-telemetry` | `rgba(22,31,48,0.72) → rgba(10,14,24,0.88)` | Primary workspace cards + top hairline |
| Recessed Input/Well | `--spa-surface-well` | `rgba(4,7,13,0.88)` + `inset 0 2px 8px rgba(0,0,0,0.78)` | Inputs, dropdown triggers, KPI wells, switch strips |
| Default Divider | `--spa-border-dim` | `rgba(120,155,195,0.22)` | Inactive field/panel borders |
| Elevated Divider | `--spa-border-bright` | `rgba(165,210,255,0.42)` | Active panels, bulkheads |
| Telemetry / Focus | `--spa-cyan` / `-dim` | `#00e5ff` / `rgba(0,229,255,0.14)` | Input focus, active search/media/dev suite |
| Admin / Dirty / CTA | `--spa-amber` / `-hot` / `-dim` | `#ff9d00` / `#ffb700` / `rgba(255,157,0,0.16)` | Admin suite, dirty state, Space Bucks, primary CTA |
| Ready / Save / Live | `--spa-emerald` / `-dim` | `#10e898` / `rgba(16,232,152,0.14)` | Active profile, online, valid, owned, grant |
| Studio / Super / Alert | `--spa-magenta` / `-dim` | `#ff2a85` / `rgba(255,42,133,0.14)` | Super Admin chrome, high-impact accents |
| Destructive / Error | `--spa-danger` / `-dim` | `#ff3b5c` / `rgba(255,59,92,0.16)` | Errors, deletes, debits, suspensions |
| Text Hierarchy | `--spa-text-primary` / `-secondary` / `-muted` | `#eef5ff` / `#9ab0cc` / `#5d728e` | Primary data / labels / metadata |

### 1.3 Chamfer Geometry & Shared UI Primitives
- **Chamfer Clip-Paths:** `.spa-chamfer-sm` (6px TL/BR cut), `.spa-chamfer-md` (12px TL/BR cut), `.spa-chamfer-lg` (18px TL/BR + 8px TR/BL asymmetric octagon), `.spa-chamfer-tab` (8px top cuts, flat bottom).
- **Base Input Primitives (`src/components/ui/*`):**
  - `Input`: `h-8 rounded-none border border-input bg-card/80 px-2.5 py-1 text-xs focus-visible:border-ring focus-visible:ring-1`; native number spinners stripped globally in `App.css`.
  - `Textarea`: `min-h-16 field-sizing-content rounded-none border border-input bg-card/80 px-2.5 py-2 text-xs`.
  - `Switch`: Base UI sharp square track (`rounded-none`), `default: h-[18px] w-8` (`size-3.5` thumb) | `sm: h-[14px] w-6` (`size-2.5` thumb), cyan checked state (`border-cyan-400/70 bg-cyan-500/25`, thumb `bg-cyan-300`).
  - `Slider`: Base UI sharp track (`h-1.5 rounded-none bg-white/12`), cyan indicator (`bg-cyan-400`), square thumb (`size-3.5 rounded-none border-cyan-300 bg-[#050811] shadow-[0_0_8px_rgba(34,211,238,0.45)]`). *(Note: `App.css` also styles native `<input type="range">` with rounded pills, unused in Base UI `<Slider>`.)*
  - `TacticalSelect`: Canonical Base UI Select portal (`z-[110]`), `rounded-none spa-surface-well font-mono`, `compact` (`h-7 px-2 text-[11px]`) or default (`h-8 px-2.5 text-xs`), supports `colorDot`, `icon`, `badge`, `metaRight`, `dirty` (amber border + `inset_2px_0_0_var(--spa-amber)` left bar), `searchable` (sticky top search input inside chamfered bulkhead popup), and 4 accents (`cyan | amber | magenta | emerald`).
  - `ToggleGroup`: Base UI sharp `rounded-none` segmented items (`xs: h-6`, `sm: h-7`, `default: h-8`, `lg: h-9`), `data-pressed:` active state.
  - `ColorSwatchPicker`: `h-7 w-7` (or `h-7 px-2` with hex) sharp swatch button launching `z-[120]` 292px OKLCH `ColorStudioPopover` (184×184 polar wheel, gamut contour, harmony guides, WCAG 2.1 contrast badge, `HEX/OKLCH/RGB/HSL` copyable input, `L/C/H/A` steppers, 11-step shade ramp, reset button).

---

## 2. Comprehensive Breakdown of Input Interface Visuals & UX Friction

This is the core inventory for redesigning the admin input layer into a single, rock-solid engineering workstation kit.

### 2.1 Control Height, Typography & Surface Drift Matrix
Across the 30 files, identical input roles render at **4 different heights** and **3 different surface recipes**:

| Role | Current Heights Found | Current Surfaces Found | Problems |
|---|---|---|---|
| **Standard Form Text / Number Input** | `h-6` (AssetDropzone), `h-7` (Rulesets, Modes, Resources, MapPool, Units, Lore), `h-8` (Campaign, Media, Storefront, Accounts, Packs, Modifiers), `h-9` (Pilot Creator) | `spa-surface-well`, `bg-[#040814]/95`, `bg-[#060c1b]`, `bg-[#070c18]`, `bg-slate-950/90`, `bg-slate-900` | Visible step-downs inside the same dashboard when switching tabs; e.g. `Lore -> Pilots` jumps from `h-7` sharp mono to `h-9` rounded sans |
| **Dropdown Trigger** | `h-7` (`TacticalSelect compact` / `SelectTrigger sm`), `h-8` (`TacticalSelect` default / `SelectTrigger`), `h-9` (Pilot Creator) | `spa-surface-well`, `bg-[#070c18]`, `bg-slate-950` | `CommanderNarrativeSection` omits `compact` on one `TacticalSelect` in a row of `h-7` inputs, causing jagged row baselines |
| **Action Buttons** | `h-5`, `h-6`, `h-7`, `h-8`, `h-9` | `<ChamferButton>` vs shadcn `<Button>` (default `rounded-md` or forced `rounded-none`) | `SPAAdminDashboard` top bar uses `h-7` `ChamferButton` while the profile bar directly underneath uses `h-9` rounded shadcn `<Button>` beside `h-8` inputs; `AccountPilotInventoryModal` places a square `rounded-none` `-1` button directly next to chamfered `+1` / `+5` buttons |
| **Switch Controls** | `size="sm"` (`14×24px`) vs default (`18×32px`) | Bare inline, framed `spa-surface-well` pill, `TelemetryWell` row, `StatSwitchField` card | `SPAGameModesEditor`, `DeveloperSettings`, `Storefront`, `Accounts`, and `PilotCreator` use default size while `Rulesets`, `Units`, `MapPool`, `Lore`, and `Campaign` use `size="sm"` |

### 2.2 Numeric Input Systems (4 Incompatible Implementations)
Numeric tuning is the #1 daily admin workflow, yet it is split across **4 different interaction models**:

1. **`ClampedNumericInput` (`SPAAdminDashboard` — 27 fields):**
   - Buffers typed string locally while focused, commits in-bounds values live, clamps/falls back on `blur` or `Enter`.
   - **Visual gap:** Zero inline unit suffixes (`px`, `s`, `×`, `%`), zero scrub/stepper affordance, no range visualization. Section 3 dumps **17 raw numeric boxes** in a flat `lg:grid-cols-6` wall separated only by label text color.
2. **Synchronous `onChange`-Clamping `<Input type="number">` (`SPAGameModesEditor`, `ResourcesEditor`, `MapPoolPanel` top bar, `LoreAIEditor`, `PilotCreator`):**
   - Runs `Math.max(min, Number(e.target.value) || min)` on every keystroke.
   - **UX defect:** Backspacing a field to type a new number immediately snaps back to `min` (e.g., `50`) or flashes `NaN` validation errors on `0..1` floats in Doctrine Editor.
3. **Uncontrolled `defaultValue` + Silent `onBlur` Auto-Save (`MapPoolPanel` — 7 micro-inputs per row):**
   - `w-12` to `w-16` inputs re-keyed on value change; fire immediate API `PUT` on `blur` with **no `Enter` commit, no dirty state, no undo, and no `busy` disable**.
   - Meanwhile the top bar of the exact same screen requires clicking `Save Cap` (split mental model).
4. **`StatSliderField` (`UnitsEditor` — 55 fields):**
   - Strongest pattern in the codebase: bordered `spa-surface-well` card with label + delta chip + `<Undo2>` + `<ConfigHelpTrigger>`, Base UI `<Slider>` + right-aligned `w-20 h-7` numeric `<Input>` + optional `∞` Unlimited toggle (`-1`) + inline `Map` modal launcher on `unitSizePx`.
   - **Visual/UX defects:** Fixed `w-20` (`80px`) with `pr-6` (`24px`) crowds/overlaps 3-char suffixes (`°/s`) or 4-digit values (`2400px`); typed values are **not clamped to upper `max`** (slider pins silently at max); ~23 numeric fields lack unit suffixes (`rad/tick` stuffed in label text).
5. **Raw Unstyled `<input type="number">` & Currency Float Parsing:**
   - `LoreAIEditor` embeds raw `w-9`/`w-8` `<input type="number">` (`WT`, `CD`) with `focus:outline-none` (zero focus indicator).
   - `SPAStorefrontAdminPanel`, `SPAPilotPacksEditor`, and `AccountSpaceBucksModal` parse USD float strings (`step="0.01"`) with **no exact-cents readout**, silent `$0` coercion on invalid input (`Storefront`), and **no live `old → new` balance preview** before minting/debiting (`AccountSpaceBucksModal`).

### 2.3 Field Wrappers, Dirty Tracking, Undo & Help Affordances (6 Divergent Patterns)
Every admin editor invented its own field wrapper and dirty-state language:

| Wrapper / Editor | Label Style | Dirty Indicator | Per-Field Undo Placement | Help Icon (`?`) | Ctrl+S / Nav Guard |
|---|---|---|---|---|---|
| `ConfigFieldBox` (`SPAAdminDashboard`) | `font-mono text-[10px] uppercase` | Amber `ring-1` + `bg-amber-500/[0.06]` + `spa-chamfer-sm` | Top-right of label (`h-4` delta chip + `RotateCcw`) | Every field | Yes (`Ctrl+S` + Nav Guard) |
| `ConfigSwitchRow` (`SPAAdminDashboard`) | `font-mono text-[11px]` | **None** | **None** | Yes | Counted in global dirty only |
| `HighlightedModeField` (`SPAGameModesEditor`) | `font-mono text-[10px]` | Amber `ring-1` (partial — misses Identity, Maps, Units!) | **Bottom bar below input** (`a → b (+diff)`) | **None** | **No** / **No** |
| `FieldBox` (`ResourcesEditor`) | `font-mono text-[10px] uppercase` | **Conflict:** Field is **amber**, card border/Save badge is **sky**! | Top-right of label | Row 0 only | **No** / Nav Guard only |
| `PoolFieldBox` / `PoolInlineCell` (`MapPoolPanel`) | `text-[9px]` / inline `text-slate-400` | **None** | **None** | Row 0 only | **No** / **No** |
| `StatSliderField` / `StatSwitchField` (`UnitsEditor`) | `font-mono text-[10px] uppercase` | `border-l-2 border-l-[var(--spa-amber)]` + `+X`/`-X` emerald/danger badge | Top-right `size-5` `<Undo2>` w/ baseline tooltip | Every field | Yes (`Ctrl+S` + Nav Guard) |
| `LoreFieldBox` (`LoreAIEditor`) | `font-mono text-[9px] uppercase` | Amber `ring-1` + `spa-chamfer-sm` (wired to **only 6 of 30+ fields!**) | Top-right `MOD` chip | Partial | **No** / **No** |
| Legacy Unwrapped (`PilotCreator`, `Packs`, `Storefront`, `Modifiers`, `Campaign` ×4, `Accounts`) | `text-xs font-medium text-slate-200` or `text-[10px] font-mono` | **None** (except `PilotCreator` Sec 2 only, where `spa-chamfer-sm` wraps `rounded-md` inputs) | **None** (except `PilotCreator` Sec 2) | **None** | **No** / **No** |

> **Key Visual Bug:** Applying Tailwind `ring-1`/`ring-2` (including `useConfigFieldHighlight` Ctrl+K search highlights) directly on elements with `spa-chamfer-*` (`clip-path`) clips the ring along the 45° corners.

### 2.4 Dropdowns, Selectors & Native Autocomplete Leaks
- **71 `<TacticalSelect>` instances:** Good functional base (portal `z-[110]`, search, dots, badges, dirty border), but callers override `triggerClassName` with rainbow Tailwind colors (`border-sky-400/35`, `border-emerald-400/35`, `border-cyan-400/35`, `border-amber-400/35`) that clash with the `accent` prop.
- **9 Raw Base UI `<Select>` leaks:**
  - `AccountsAdminDashboard` (6): Role filter, inline table Role, Mint Role, Edit Role, Mint Rank, Edit Rank — inconsistent dark popup hexes (`#070c18` vs `--spa-bg-obsidian`), and Naval Rank dropdown is not searchable.
  - `UnitSizeScaleModal` (2): Reference Map & Compare Unit — lacks search, dot indicators, and has a label bug showing `0px` for default-sized units.
  - `SpacePiratesArenaLoreHierarchyPanel` (1).
- **7 Native `<datalist>` Leaks:** Used for `backdrop-presets`, `music-presets`, `studio-audio-list`, `bark-audio-list`, `studio-portraits-list`, `exprListId`, `portraitDatalistId` across `CutsceneSequencerPanel`, `TelemetryTriggerMatrixPanel`, `CastAudioBrowserPanel`, and `CommanderNarrativeSection`. Renders jarring OS-native light dropdowns over a dark obsidian sci-fi UI.
- **Native `<input type="datetime-local">` (`SPAStorefrontAdminPanel`):** Unstyled browser calendar/clock popup with poor dark-mode contrast and silent local→UTC conversion with no timezone indicator.
- **2 Native `<input type="color">` (`SPAGameModesEditor`):** Bypasses the custom OKLCH `ColorSwatchPicker` used in Resources, Lore, and Pilots.

### 2.5 Media Uploaders, Sprite Framing Studios & Audio Audition Controls
Three separate upload primitives and three duplicated framing editors have drifted apart:

| Component | Surface / Geometry | Preview & Features | Gaps vs Unified Target |
|---|---|---|---|
| **`PortraitUploadFrame`** (`LoreAIEditor`, `CommanderNarrative`) | `rounded-none`, `--spa-*` tokens | Live CSS-framed `<img>`, drag-drop, auto-WebP, progress scrim, error + Retry | No Media Library picker, no Clear button, unreadable `7px`/`8px` compact text, compact hides Retry |
| **`MinioAssetUploadSlot`** (`Resources`, `LoreHierarchy`, `PilotCreator`, `Storefront`) | `rounded`, 100% legacy `slate-950/900/700` | Fixed `h-16`/`h-28` box, `Library` modal + `Clear` buttons, WebP `orig → final` savings readout | Visually alien in tactical panels; `h-16` clips error+Retry; missing `focus-visible` overlay; no copy-path |
| **`AssetDropzone`** (`MediaLibrary`, `MediaPickerModal`, `CastAudioBrowser`) | `spa-chamfer-sm`, cleanest `--spa-*` tokens | Multi-file batch queue, collapsible `Label`/`Tags` meta, `Auto-WebP: ON/Original PNG` toggle, per-file progress & savings | `div` not keyboard-focusable; `onDragLeave` flickers over children; queue has no `Clear` button; tiny `h-6` inputs |

- **Duplicated Sprite Framing Studios (3 files):** `LoreAIEditor`, `CommanderNarrativeSection`, `CastAudioBrowserPanel`, and `SPAPilotCreatorPanel` all implement Scale (`50–300%`) / X / Y (`-100..100%`) framing sliders + presets, but:
  - `SPAPilotCreatorPanel` omits `Flip X` and uses legacy slate cards.
  - `CommanderNarrativeSection` & `CastAudioBrowserPanel` wrap a 2-tab (`Comms-HUD Crop | Full-Stage Default`) switcher inside an already tabbed panel.
- **4 Divergent Audio Playback Controls:**
  1. `MediaPickerModal`: Real HTML5 `<audio>` + emerald Play/Pause + seekable 20Hz `<Slider>` + `0:00.0` readout.
  2. `SPAMediaLibraryPanel`: Scrubber mounts only while playing, **but clicking the `<Pause>` button actually calls `stopAudio()`** (resets time to `0:00` and unmounts scrubber!); no volume/mute control.
  3. `SPAAdminDashboard` (BGM): Icon toggle (`Play`/`Square`) next to `TacticalSelect` + separate `UploadCloud` Media Picker button.
  4. `CutsceneSequencer`, `TelemetryTriggerMatrix`, `CastAudioBrowser`, `CommanderNarrative`: Fire-and-forget `Play` / `Clean` / `Radio` buttons with **zero playing indicator and no Stop button**.

### 2.6 Complex Builders, Toggle Chips & Raw JSON Editors
- **Raw JSON Text Areas (6 instances):**
  - `UnitsEditor` (`subsystemVulnerabilityMask`, `payloadConfig`, `repairResourceRequirementMask`, `wreckageProfile`): `min-h-[82px]` mono `<Textarea>` with live `VALID JSON` / parse error badge — **but invalid JSON does not disable Save** (silently discards invalid text).
  - `MissionAssemblerPanel` (`overridesText`): Raw JSON `<Textarea>` for core numeric/boolean overrides (`aiDifficulty`, `startingResource`, `maxResourceMeter`, `matchTimeLimitSec`, `enableCapitalVictory`) with **zero live validation** (throws only on Save).
  - `CutsceneSequencerPanel` (`stageCueJson`): Single-line `<Input>` for `radioFilter`, `screenShake`, `backdropOverride` instead of structured switches/pickers.
- **Multi-Select Toggle Chips & ToggleGroups:**
  - `SPAGameModesEditor`: Map compatibility chips are rectangular (`rounded-none`, purple), while Showcase Unit chips 100px below are `spa-chamfer-sm` (cyan) with sprites.
  - `ResourcesEditor`: Creator archetype toggles are `h-5` rounded shadcn `<Button>`s (emerald, no dot); existing resource card toggles are `h-6` chamfered `<button>`s (sky, with color dot).
  - `CutsceneSequencerPanel`: `ToggleGroupItem` uses Tailwind `data-[pressed]:` while Base UI v1 sets `data-pressed` (`DeveloperSettingsDashboard` uses `data-pressed:`).
- **`UnitStatModifiersEditor` (562 LOC):** 100% legacy `rounded-lg`/`slate-900` card; redundant dual-search UX (7 category pills + standalone search `<Input>` + `searchable` `<TacticalSelect>` + `+ Add Variable` button); hides `meta.unit` silently when `length > 5`; no dirty/undo or duplicate-variable prevention.

### 2.7 Destructive Safety, Action Bars & Modal Ergonomics
- **Immediate Unconfirmed Deletes (10+ locations):** `SPAGameModesEditor`, `MapPoolPanel`, `UnitsEditor` (roster card trash), `LoreAIEditor`, `CommanderNarrativeSection`, `LoreHierarchyPanel`, `PilotCreator` (pilots, evo edges, doctrines, skills, perks), `Storefront` (listings & promos), `AccountSpaceBucksModal` (debit & bundle delete), `Campaign` panels (missions, cutscenes, barks, cast).
- **4 Conflicting Confirmation Patterns where they DO exist:**
  1. `ResourcesEditor`: Inline 2-step `Delete? [Yes] [No]` pill.
  2. `MediaLibraryPanel` & `MediaPickerModal`: FK reference-conflict warning banner listing DB references + `Force Delete`.
  3. `AccountsAdminDashboard`: Proper `<Dialog>` + `<TacticalFrame accent="magenta">` Suspend confirmation (yet inline Role promotion to `house_admin` has zero confirmation!).
  4. `SPAPilotPacksEditor`: Browser-native `window.confirm(...)` alert!
- **Modal Scroll & Footer Inconsistencies:**
  - `AccountPilotInventoryModal` hardcodes `h-[420px]` / `h-[370px]` scroll areas and `VariableInfoModal` hardcodes `max-h-[52vh]` instead of `flex-1 min-h-0`, clipping on 720p/laptop viewports.
  - `AccountSpaceBucksModal` and `AccountPilotInventoryModal` lack Close/Done footer buttons; `AccountsAdminDashboard` modal footers lack top borders.

---

## 3. Suite-by-Suite Structural & Visual Breakdown

### 3A. Engineering Bay Global Chrome & Navigation
1. **`DeckOpsSwitcher` (`GlobalNavHeader` Popover, `w-72`):** Role-gated (`dev_tester`, `house_admin`, `super_admin`) launcher for all 4 suites + `Pop-Out Live Diagnostics (z-60)`. Pure tactical (`spa-chamfer-sm`, amber/danger/cyan/emerald badges).
2. **`EngineeringBayBackdrop` (`EngineeringSuiteBar.tsx`):** Fixed `z-0` `/assets/ui/engineering_bay_backdrop.webp` at `opacity-35` + vertical obsidian scrim gradient. Shared across all 4 suites.
3. **`SecondaryWorkbenchBar` (`h-10` sticky bulkhead):**
   - `SPA Admin` (`accent="amber"`): Mobile drawer toggle | `EngineeringSuitePills` | interactive breadcrumb | Active profile `TelemetryWell`, `Search Ctrl+K`, `Field Manual`, Diagnostics icon, `Refresh`, contextual `Save* Ctrl+S`, Units dirty badge.
   - `Campaign Builder` (`accent="amber"`): `EngineeringSuitePills` | **Center:** 4 raw chamfer pipeline step buttons w/ counts | `Refresh`.
   - `Accounts Admin` (`accent="magenta"`): `EngineeringSuitePills` | RBAC title | `Mint Account`, `PW Schema`, `10s` auto-poll switch, `Bundles`, `Refresh`.
   - `Developer Tuning` (`accent="cyan"`): `EngineeringSuitePills` | mono subtitle | `Reset Defaults`.
4. **`AdminEngineeringRail` & `AdminNavDrawer` (`AdminNavDrawer.tsx`):**
   - Desktop docked collapsible rail (`52px` icon-only ↔ `260px` labeled tree) grouping **14 workspaces into 5 Bays** (`Core Laws`, `Fleet & Economy`, `Command & Lore`, `Commerce`, `Media Library`), plus `z-50` slide-over drawer (`300–324px`) for `< md` viewports.
   - **UX Gap:** Collapsed `52px` rail relies on native browser `title` tooltips (slow, unstyled) instead of instant Base UI `<Tooltip>` popovers; rail shows no per-workspace dirty indicator dots.
5. **`VariableInfoModal` (`Ctrl+K` Global Config Search, `sm:max-w-4xl`):**
   - `TacticalFrame` bulkheaded split-pane (`md:col-span-5` ranked results | `md:col-span-7` inspector) with `h-9` search input, `TacticalTabBar` category filter, `ArrowUp`/`ArrowDown` navigation, and `Jump to Tab / Locate & Highlight Field`.
   - **UX Gaps:** `Enter` doesn't trigger Jump; arrow keys don't auto-scroll active item into view; legacy `indigo`/`sky`/`purple` tab badge colors; hardcoded `max-h-[52vh]` panes; `<ConfigHelpTrigger>` tooltip uses raw `border-white/10` + `text-slate-*`.

---

### 3B. Suite 1 — SPA Admin Dashboard (14 Workspaces)

#### Bay 1 — Core Laws
1. **Global Rulesets (`SPAAdminDashboard.tsx`, 2,031 LOC)**
   - **Layout:** `max-w-7xl` scroll stack of 4 `.spa-surface-telemetry.spa-chamfer-sm` cards:
     1. *Profile Selector & Clone Bar* (`TacticalSelect` profile, Name text input, `Revert All`, `Set Active`, `Save Changes`, `Delete`; bottom row: Clone name input + `Clone Profile` + buried inline status text).
     2. *Section 1 — Core Deployment, Pacing & Cargo Laws:* 9 `ClampedNumericInput`s in `lg:grid-cols-5`.
     3. *Section 2 — Rematch Loop & Lobby Defaults:* 4-col top row (`Default Arena Map` select, `Rematch Map Behavior` 3-way radio, `Rematch Countdown` numeric, 2 switches) + bottom Match BGM row (`TacticalSelect searchable` + `Play/Stop` + `UploadCloud` Media Picker).
     4. *Section 3 — Simulation, Support, Cryo & AI Scaling Tuning:* Locked harvester banner + **17 flat numeric inputs** in `lg:grid-cols-6` (Cargo, Rally, Repair, Cryo, Geometry, Ready Timer, 4 AI difficulty multipliers).
   - **Priority Fixes:** Unify duplicate Save buttons & mixed `Button`/`ChamferButton` heights; break Section 3's 17-field wall into labeled functional sub-groups with unit suffixes and visual ranges; add dirty/undo to `ConfigSwitchRow`; surface save toast globally.

2. **Game Modes (`SPAGameModesEditor.tsx`, 1,130 LOC)**
   - **Layout:** Mode selector chip bar + `New Mode` → Identity & Description (5-col + raw `<textarea>`) → 2-col split (*Win Conditions* 4 switches | *Spawn & Resource Holder* 5 switches + 2 radio groups) → *Economy, Timer & Base-Defense* (10 fields in `lg:grid-cols-5`) → *Map Compatibility* (seat range + rectangular map chips) → *Lobby Vignette* (3-way scene radio + chamfered unit sprite chips, max 6).
   - **Priority Fixes:** Replace 2 raw `<input type="color">` with `ColorSwatchPicker`; migrate `slate-950/75` + `border-slate-700/80` to `--spa-*`; replace synchronous clamping inputs with `ClampedNumericInput`; extend dirty/undo to all fields; add `<ConfigHelpTrigger>`, `Ctrl+S`, nav guard, and delete confirmation.

3. **Field Manual Preview (`SpacePiratesArenaRulesModal.tsx`, 1,005 LOC)**
   - **Layout:** Benchmark read-only `TacticalFrame chamfer="lg" accent="cyan"` modal (`min(1024px,92vw) × min(740px,86vh)`), 4-tab `TacticalTabBar` (`Rules & Base`, `Fleet Roster`, `Resource Tiers` table, `Controls` keycaps).
   - **Priority Fixes:** Add a Mode selector dropdown in Admin Preview mode (currently degrades to `"Configured Per Game Mode"` placeholder); add horizontal scroll wrapper on Resource table; allow text selection (`select-text`) for copying specs.

#### Bay 2 — Fleet & Economy
4. **Units Roster Workbench (`SpacePiratesArenaUnitsEditor.tsx`, 4,006 LOC)**
   - **Layout:** Full-bleed viewport-locked master-detail split:
     - *Left Rail (`380px / xl:420px`):* Add Hull `TacticalSelect` + `Add`, Search `<Input>`, 4 role filter pills (`All | Combat | Harvesters | Disabled`), status toast, and 2-col `<UnitCcgCard compact />` grid (with embedded `Switch` + `Trash2` footer).
     - *Right Pane:* Sticky 3-row Telemetry Header (Identity + `Map Scale` + `Compare` + `Discard`/`Save Ctrl+S` → 4 live KPI cards [EHP, Burst/Sustained DPS, Economy Efficiency, layered 4-layer Range Envelope bar w/ `WPN > SNS` warning] → 6 subsystem tabs w/ icons & amber dirty dots) over `lg:grid-cols-2` `<SubsystemCard>` grid (**55 `StatSliderField`s**, **21 `StatSwitchField`s**, 2 text inputs, 2 selects, 4 JSONB textareas).
   - **Priority Fixes:** Fix `w-20` suffix crowding & unclamped upper bounds on typed values; move save/error toast out of left rail into right header; add batch `Save All` / `Discard All`; confirm roster card delete; collapse/disable irrelevant fields (e.g., Ballistics/Thermal when `!canFire`, Harvester fields on non-harvesters); improve `1024–1280px` breakpoint width; disable Save on invalid JSON; remove orphaned `aiBehavior`/`compatibleDoctrines` Ctrl+K keys.

5. **Unit Size Scale Modal (`UnitSizeScaleModal.tsx`, 1,028 LOC)**
   - **Layout:** `sm:max-w-[820px]` dialog with Reference Map + Compare + Hitbox + Zoom toolbar → Interactive 1:1 Canvas2D map viewport (`360–410px` tall, drag-to-move, right-edge handle resize, pan/zoom) → Scale Control Deck (`-2px` / numeric input / `+2px` / `<Slider>` / `Default` + 4-metric telemetry strip) → Footer (`Cancel`, `Apply to Draft`, `Apply & Save`).
   - **Priority Fixes:** Wrap in `TacticalFrame`; upgrade 2 raw `<Select>`s to `TacticalSelect`; fix `0px` label bug in Compare dropdown; add `Revert` & delta indicator vs current size; fix non-passive wheel listener & cursor-centered zoom; prevent closing modal when `Apply & Save` fails.

6. **Resources (`SpacePiratesArenaResourcesEditor.tsx`, 1,095 LOC)**
   - **Layout:** Header (`N / 255 Wire Slots`, `Add Resource`) → collapsible green-bordered Creator drawer → stacked horizontal cards per resource (top action bar + flex-wrap row of ColorSwatch, Name, Tier 3-way radio, 5 micro-width numeric inputs, Harvester `TacticalSelect`, Archetype chips + right `w-60` `MinioAssetUploadSlot`).
   - **Priority Fixes:** Resolve sky vs amber dirty color conflict; align ragged `w-14`–`w-20` flex-wrap inputs into a clean tabular grid; unify Creator vs Card archetype chip styling; add `Save All` + `Ctrl+S` + `ClampedNumericInput`.

7. **Map Spawn Pools (`SpacePiratesArenaMapPoolPanel.tsx`, 759 LOC)**
   - **Layout:** 3-tier vertical stack: Map selector + `maxFloat` / `spawnIntervalSec` + `Save Cap` → Add Blueprint toolbar → flex-wrap inline rows (color swatch, name, type badge, live `sharePct%` badge, 7 `onBlur` auto-save micro-inputs, `<Switch>`, `Trash2`).
   - **Priority Fixes:** Eliminate split save model (make pool editing explicit draft+Save OR clearly indicate live auto-save with `Enter` commit & saving spinners); convert ragged flex-wrap rows into a properly aligned sticky-header data grid; show blueprint default metrics next to `"auto"` placeholders; confirm deletes; add dirty/nav guard.

#### Bay 3 — Command & Lore
8. **AI Naval Commanders (`SpacePiratesArenaLoreAIEditor.tsx`, 2,166 LOC + `CommanderNarrativeSection.tsx`, 1,470 LOC)**
   - **Layout:** Single massive scroll stack: Selector bar (`w-72` select, Enabled switch, `Revert`/`Delete`/`Save`) → Card 5.1 Identity, Bio, Portrait Framing (`PortraitUploadFrame` + 3 sliders + presets) & embedded `<CommanderNarrativeSection>` (nested `Expressions & Framing` [with inner `Comms-HUD | Full-Stage` tabs!] + `Telemetry Barks` 6-trigger matrix + inline bark editor + live `<CommsHudOverlay>` test) → Card 5.2 AI Deploy Profile (3 selects, 10 numeric inputs, 4 role bindings, Opening Build Sequence chip builder) → Card 5.3 Flagship Nav Telemetry Triggers (archetype presets + 3 tinted stance sub-cards) → Card 5.4 `<FleetDockCard />` (8 squads w/ raw `WT`/`CD` inputs + `PilotEnlistmentModal`).
   - **Priority Fixes:** Break the 3,600-LOC scroll stack into clean sub-tabs/sections with a sticky save bar; flatten nested tab inception; wire dirty/undo to ALL fields (currently only 6 of 30+); replace raw `WT`/`CD` inputs & 4 `<datalist>` leaks; align `TacticalSelect` height in Bark editor; add delete confirmations.

9. **Pilot Library, Studio, Evo Trees & Catalogs (`SPAPilotCreatorPanel.tsx`, 3,752 LOC)**
   - **Layout (100% Legacy Rounded-Slate):**
     - *Pilot Studio (`editor`):* `xl:col-span-4` library (search, faction, rank chips, 2-col `<PilotCcgCard compact />` grid, 5-rank batch squad generator) | `xl:col-span-8` editor (non-sticky action bar, always-open Artwork + Live `<PilotCcgCard />` + Framing + Color Overrides, followed by **6 `CollapsibleSectionCard`s that all default CLOSED**!).
     - *Evo Trees (`evo`):* Linear promotion edge builder (Source, Target, Dupe + T1/T2/T3 costs) + wrapped chain row visualization.
     - *Ranks & Catalogs (`catalog`):* Internal 4-tab bar (`ranks | doctrines | skills | perks`) each with `5/7` master-detail split; `skills` & `perks` embed `<UnitStatModifiersEditor />`.
   - **Priority Fixes:** Full migration from Dialect C (`rounded-lg`, `slate-*`, `h-9`, `font-sans`) to Dialect A tactical tokens; make editor action bar truly sticky; open primary sections by default or switch to inspector sub-tabs; add `Flip X` framing parity; replace raw float inputs on Doctrine `0..1` weights with sliders; extend dirty/undo across all sections; add delete confirmations.

10. **Requisition Packs (`SPAPilotPacksEditor.tsx`, 918 LOC)**
    - **Layout (100% Legacy Rounded-Slate):** `lg:col-span-4` packs list (w/ inline `+1 to Me`) | `lg:col-span-8` editor (identity, 3-card Mode selector [`Curated | Random | Hybrid`], conditional Curated pilot picker tray, conditional Random draws + Guaranteed Rank + 6-col rank drop weights w/ live `%`, T1/T2/T3 grants + USD price, 2 switches) + bottom full-width per-rank Duplicate Dismantle Yields grid (each card has its own mini `Save` button!).
    - **Priority Fixes:** Migrate to tactical tokens; add visual stacked probability bar & zero-weight / empty-curated validation; replace `window.confirm` with tactical `<Dialog>`; unify Dismantle Yields into dirty-tracked batch save; add integer-cents price clarity.

11. **Canon Lore Hierarchy (`SpacePiratesArenaLoreHierarchyPanel.tsx`, 1,144 LOC)**
    - **Layout:** `md:grid-cols-2` 2×2 peer card grid (`Planets`, `Nations`, `Navies`, `Naval Ranks`), each with Quick-Add toolbar, Nation crest `<MinioAssetUploadSlot>`, and cramped `max-h-60` scroll list with in-place row edit cards.
    - **Priority Fixes:** Visualize parent-child hierarchy (show parent Planet on Nations, parent Nation on Navies, and allow reparenting in inline edit—or upgrade to a linked 4-column Miller-column / cascading tree browser!); fix rounded buttons & `rounded-full` nation crests; add search, empty states, and cascade-delete confirmation.

#### Bay 4 — Commerce
12. **Storefront & Promos (`SPAStorefrontAdminPanel.tsx`, 859 LOC)**
    - **Layout (Legacy Slate + Mixed Chamfer):** Header + 3 sub-tabs (`Listings`, `Promos`, `Orders`). `Listings`: `5/7` master-detail (type radio, linked pack/pilot select, title/category/stock/price, description, `MinioAssetUploadSlot`, 2 switches). `Promos`: `5/7` create form (code, discount %, max uses, native `datetime-local`, active switch) + promo list. `Orders`: scrollable audit feed (hardcoded limit 60).
    - **Priority Fixes:** Migrate `slate-*`/`rounded` to tactical tokens; replace native `datetime-local` with a dark tactical date/time control + UTC indicator; make existing promos click-to-edit; expose `sortOrder`/`sku`; add price validation & cents preview; add Orders search/filter/pagination; confirm deletes.

#### Bay 5 — Media Library
13. **Media Library (`SPAMediaLibraryPanel.tsx`, 785 LOC)**
    - **Layout:** Category header + debounced search + Dropzone toggle + Refresh → storage telemetry strip → collapsible `<AssetDropzone>` → audio stack (`spa-chamfer-sm` rows w/ Play, codec/SFX cue chips, SFX `TacticalSelect`, Copy, Delete + conditional playing scrubber) OR visual grid (`2–5` cols, `rounded-none` cards w/ aspect-ratio preview, Retry fallback, bare `p-1` Copy/Delete icons).
    - **Priority Fixes:** Fix Pause button actually pausing instead of stopping & resetting to `0:00`; add volume/mute; unify card corners & framed `h-7 w-7` action buttons across audio and image views; add tag/codec/unassigned-SFX filters; confirm unreferenced deletes & cue unbinds.

---

### 3C. Suite 2 — Campaign Builder Studio (7 Files)
- **Shell (`CampaignBuilderStudio.tsx`, 273 LOC):** `SecondaryWorkbenchBar accent="amber"` with 4 pipeline tabs in center (`1. Cast & Audio`, `2. Cutscene Sequencer`, `3. Telemetry Trigger Matrix`, `4. Mission Assembler`) — raw `<button>` tabs instead of `TacticalTabBar`, zero cross-tab dirty guard.
- **Stage 1 — Cast & Audio (`CastAudioBrowserPanel.tsx`, 1,286 LOC):** `4/8` split (Cast roster | 3 stacked right cards: Character Form, Expression Gallery + Framing Studio + Portrait Dropzone, Voice Dropzone + 2-col Clean/Radio audition list). Overloaded right scroll; native `<datalist>`; no dirty state or audio-playing indicator.
- **Stage 2 — Cutscene Sequencer (`CutsceneSequencerPanel.tsx`, 914 LOC):** `3/9` split (Cutscene list | Metadata + `Live Preview` + vertical Ordered Dialogue Beats with `Left/Right Speaks` toggle, `L/R Flip`, `Frame Beat` live stage calibration, up/down reorder, Left/Right cast selects, free-text expressions, dialogue textarea, voice path + `Play`, single-line Stage Cue JSON). Native `<datalist>` ×3; broken `data-[pressed]:` selector; no drag-reorder/duplicate; `key={idx}` hazard.
- **Stage 3 — Telemetry Trigger Matrix (`TelemetryTriggerMatrixPanel.tsx`, 644 LOC):** Top `lg:grid-cols-3` 6-trigger card selector → bottom Bark Pool panel (speaker filter, `Add Bark`, inline Bark Editor w/ `Test Comms-HUD` live overlay, bark list w/ `Audio`/`Live Test`/`Edit`/`Delete`). Switching trigger silently drops unsaved bark edits; inline editor crushes list height; native `<datalist>`; hardcoded fallback `'Ally XO (Mara Vey)'`.
- **Stage 4 — Mission Assembler (`MissionAssemblerPanel.tsx`, 751 LOC):** `4/8` split (Campaign select + Open Beta switch + Mission list | Config card w/ 5 rainbow-bordered `TacticalSelect`s + Battle Music picker, Curated Loadout & Victory Reward chamfer chip matrices, raw Overrides JSON textarea) + `Launch Test Mission`. No dirty check before launching test mission; raw JSON for core rules overrides.
- **Shared Studio Modals/Widgets (`MediaPickerModal.tsx`, 772 LOC + `AssetDropzone.tsx`, 360 LOC):** `MediaPickerModal` is strong functionally (real audio scrubber, FK-conflict delete guard, thumbnail fallback) but mixes `ChamferButton` + shadcn `Button` inside the same card and omits `sfx` tab. `AssetDropzone` is clean `--spa-*` but needs keyboard focusability, drag-depth counter, queue Clear, and `h-7`/`h-8` meta inputs.

---

### 3D. Suite 3 — Accounts Admin Dashboard (Super Admin · 3 Files)
- **Main Ledger (`AccountsAdminDashboard.tsx`, 2,259 LOC):**
  - `SecondaryWorkbenchBar accent="magenta"` + 6 interactive KPI filter chips + Treasury readout + Schema preview + RBAC Guide popover + one-time credential reveal banner + Search/Role/Status toolbar + 8-column sticky-header table (`# / Commander`, `Rank`, `Presence`, `Role` inline select, `Status` inline switch, clickable `Space Bucks` balance, `Last Login` + audit tooltip, `Actions`: `Packs`, `Edit`, `Password`).
  - 5 inline `TacticalFrame` modals (`Mint Account`, `Edit Account`, `Rotate Password`, `Password Schema`, `Suspend Confirm`).
  - **Priority Fixes:** Replace all 6 raw `<Select>`s with `<TacticalSelect>` (make Naval Rank searchable); fix `Admins` KPI filter bug (counts `house_admin + super_admin` but filters only `house_admin`); require confirmation on inline Role promotion; add dry-run Password Schema preview before DB save; add show/hide toggle on manual password fields; clean `#070c18`/`slate-*` leaks inside modals.
- **Space Bucks & Bundles (`AccountSpaceBucksModal.tsx`, 435 LOC):**
  - Ledger modal: Amount + Reason Tag + Audit Note + `Mint` / `Debit` buttons + scrollable ledger history.
  - Bundles modal: Stripe status badge + 4-col inline form (`slug`, `displayName`, `USD`, `Bonus SB` — **missing `<Label>`s!**) + Active switch + bundle list.
  - **Priority Fixes:** Add real-time `Current → Resulting Balance` preview & insufficient-funds guard; auto-switch Reason Tag presets for Mint vs Debit + quick-amount chips (`+$5`, `+$10`, `+$25`); confirm Debit & Bundle Delete; add explicit `<Label>`s and click-to-edit on Bundles.
- **Pilot & Pack Inventory (`AccountPilotInventoryModal.tsx`, 627 LOC):**
  - `TacticalFrame accent="cyan"` modal with live summary header + 3 amber sub-tabs (`Packs`, `Pilots`, `Crafting Stock`) + `Grant All Enabled Pilots`.
  - **Priority Fixes:** Replace fixed `h-[420px]`/`h-[370px]` scroll areas with `flex-1 min-h-0`; unify `-1`/`+1`/`+5` stepper buttons; confirm `Grant All Enabled Pilots`; zero-default Crafting Stock inputs (instead of `100/50/10` footgun) with `old → new` preview; add clear `X` on search.

---

### 3E. Suite 4 — Developer Tuning (`DeveloperSettingsDashboard.tsx`, 794 LOC)
- **Status:** **Current Visual Gold Standard** (Dialect A). Uses `SecondaryWorkbenchBar accent="cyan"`, 6 `<TacticalFrame>` cards (`lg:col-span-2` Diagnostics + Graphics/WebGL2 + Server Uplink + Netcode + Debug Overlays + Simulation), 4 rich `<ToggleGroup>` selectors (including 4-swatch Seat Color Palette cards), 11 `<TelemetryWell>` switches, 7 `<Slider>` wells, `<WipBadge />` tags, and live instant persistence via `useSettingsStore`.
- **Minor Polish Needed:** Fix Server Uplink card accent clash (`accent="cyan"` frame w/ `--spa-emerald` heading); replace `#05070d`/`#ff9bb0`/`#ff8ac0` with tokens; normalize `<Slider>` scalar vs array prop; add confirmation/undo on `Reset Defaults` and a quick filter bar.

---

## 4. Master Cross-Suite Parity Matrix

| Screen / Component | LOC | Dialect | Input Heights | Dirty / Undo | Ctrl+S / Guard | Delete Safety | Help (`?`) | Redesign Priority |
|---|---:|:---:|---|---|---|---|---|:---:|
| `SPAAdminDashboard` (Rulesets) | 2,031 | B | `h-7` / `h-8` / `h-9` | Yes (misses switches) | Yes / Yes | Immediate | Full | **P1** |
| `SPAGameModesEditor` | 1,130 | B/C | `h-7` | Partial (bottom undo) | No / No | Immediate | None | **P1** |
| `SpacePiratesArenaUnitsEditor` | 4,006 | B | `h-7` | Yes (no batch save) | Yes / Yes | Immediate | Full | **P0** |
| `UnitStatModifiersEditor` | 562 | **C** | `h-8` | None | No / No | Immediate | None | **P1** |
| `UnitSizeScaleModal` | 1,028 | B | `h-6` / `h-7` / `h-8` | Default only | N/A | N/A | None | **P2** |
| `SpacePiratesArenaResourcesEditor` | 1,095 | B | `h-7` | Yes (sky/amber clash) | No / Yes | Inline 2-step | Row 0 | **P1** |
| `SpacePiratesArenaMapPoolPanel` | 759 | B | `h-7` | None (split auto-save) | No / No | Immediate | Row 0 | **P0** |
| `SpacePiratesArenaLoreAIEditor` | 2,166 | B | `h-6` / `h-7` | Partial (6/30+ fields) | No / No | Immediate | Partial | **P0** |
| `CommanderNarrativeSection` | 1,470 | B | `h-7` / `h-8` | None | No / No | Immediate | None | **P1** |
| `SpacePiratesArenaLoreHierarchyPanel` | 1,144 | B | `h-7` | None | No / No | Immediate | Card hdr | **P1** |
| `SPAPilotCreatorPanel` | 3,752 | **C** | `h-7` / `h-8` / `h-9` | Sec 2 only | No / No | Immediate | None | **P0** |
| `SPAPilotPacksEditor` | 918 | **C** | `h-7` / `h-8` | None | No / No | `window.confirm` | None | **P0** |
| `SPAStorefrontAdminPanel` | 859 | **C** | `h-8` | None | No / No | Immediate | None | **P1** |
| `SPAMediaLibraryPanel` | 785 | B | `h-7` / `h-8` | N/A | N/A | FK banner only | None | **P2** |
| `PortraitUploadFrame` / `MinioAssetUploadSlot` | 581 | B / **C** | `h-16` / `h-28` | N/A | N/A | N/A | None | **P1** |
| `CampaignBuilderStudio` + 4 Panels | 3,868 | B | `h-7` / `h-8` | None | No / No | Immediate | None | **P1** |
| `MediaPickerModal` + `AssetDropzone` | 1,132 | A/B | `h-6` / `h-8` | N/A | N/A | FK banner | None | **P2** |
| `AccountsAdminDashboard` + 2 Modals | 3,321 | B | `h-7` / `h-8` | N/A | N/A | Suspend only | RBAC pop | **P1** |
| `DeveloperSettingsDashboard` | 794 | **A** | `h-9` / wells | Instant | N/A | Reset unconfirmed | Labels | **P3 (Baseline)** |
| `SpacePiratesArenaRulesModal` + `VariableInfoModal` | 1,541 | **A** | `h-9` | Read-only | N/A | N/A | Source | **P3 (Baseline)** |

---

## 5. Extensive Upgrade Design Brief (Deliverables for Browser Design Model)

Please design a **unified, AAA-grade Tactical Engineering Bay & Input Interface System** that eliminates Dialect B/C drift and upgrades every admin interaction to match (and elevate beyond) Dialect A (`DeveloperSettingsDashboard` / `RulesModal`).

### Deliverable 1 — Canonical Admin Input Interface Kit (14 Standardized Controls)
Design exact visual anatomy, dimensions, surface layering, states (`default`, `hover`, `focus`, `dirty`, `error`, `disabled`, `locked`), and micro-layout for:
1. **Unified Control Density Scale:** Lock all admin form controls to one crisp density grid (e.g., `sm: 28px [h-7]` for dense tables/inspectors, `md: 32px [h-8]` for standard forms/toolbars; retire `h-6` and `h-9` drift) with consistent `rounded-none` inputs inside chamfered (`spa-chamfer-sm`/`md`) containers—or a unified chamfer rule that never clips focus/dirty outlines.
2. **`TacticalField` (Universal Field Wrapper):** Single replacement for `ConfigFieldBox`, `FieldBox`, `HighlightedModeField`, `LoreFieldBox`, and `PoolFieldBox` — standardized top eyebrow label (`font-mono 10px uppercase`), optional unit badge, **uniform amber dirty indicator** (left `2px` bar + subtle tint, never clipped by `clip-path`), compact inline delta + single-click `Undo` (`old → new`), and consistent `?` `ConfigHelpTrigger` slot.
3. **`TacticalNumberInput` & `TacticalSliderField`:** Blur/Enter-commit numeric input with integrated non-overlapping **right unit pill** (`px`, `s`, `×`, `%`, `°/s`, `W`, `t`), optional drag-scrub label / `-`/`+` micro-steppers, upper/lower bound clamping, `∞ Unlimited (-1)` mode toggle, and paired Base UI `<Slider>` for continuous/percentage/0..1 weights (upgrading Rulesets Sec 3, Units, Game Modes, and Pilot Doctrines).
4. **`TacticalCurrencyInput` (Integer-Cents Aware):** Leading Space Bucks emblem, clean dollar entry (`$10.00`), subtle inline cents verification readout (`1,000¢`), quick-increment chips (`+$5`, `+$10`, `+$25`), and live **`Current → Resulting` balance preview** for Mint/Debit & Storefront pricing.
5. **`TacticalSelect` & `TacticalCombobox` (Zero Native `<datalist>` / `<Select>`):** Upgrade the 9 raw `<Select>` instances and replace all 7 OS-native `<datalist>` inputs with a searchable/creatable `TacticalCombobox` (supporting grouped categories, color dots, badges, and audio/sprite thumbnails).
6. **`TacticalSwitch` & `TacticalSegmentedControl`:** Standardize one switch size (`sm` in compact tables/grids, `default` in setting rows) with dirty/undo support; replace all ad-hoc `role="radiogroup"` and `ToggleGroup` variants with one chamfered segmented bar + unified multi-select `TacticalChipMatrix` (for Maps, Units, Archetypes, Loadouts, Rewards).
7. **`TacticalMediaSlot` & Unified `SpriteFramingDeck`:** Merge `PortraitUploadFrame`, `MinioAssetUploadSlot`, and `AssetDropzone` into one configurable visual slot (`portrait | backdrop | audio | batch`) featuring drag-depth tracking, keyboard accessibility, Media Library button, Clear/Copy-path actions, WebP optimization savings badge, and error-retry resilience. Pair with one shared `SpriteFramingDeck` (`Scale`, `X`, `Y`, `Flip X`, presets, live Comms-HUD + Full-Stage + CCG Card mockups).
8. **`TacticalAudioStrip`:** Unified audio audition control with true Pause/Resume (not Stop-reset!), seekable waveform/scrubber, elapsed/total tabular time, Clean vs Radio filter toggle, and global active-track indicator across Media Library, Rulesets BGM, Cutscenes, Triggers, and Cast Audio.
9. **`TacticalDateTimePicker` & `ColorSwatchPicker` Mandate:** Dark obsidian tactical date/time picker with explicit UTC/local timezone badge (replacing native `datetime-local` in Storefront), plus mandatory OKLCH `ColorSwatchPicker` everywhere (removing raw `<input type="color">` in Game Modes).
10. **Structured Rule & Config Builders (Replacing Raw JSON):** Visual key-value / toggle editors for Cutscene `Stage Cues` (`radioFilter`, `screenShake`, `backdropOverride`), Mission `Overrides` (`aiDifficulty`, `startingResource`, `matchTimeLimitSec`, etc.), and a Dialect-A tactical redesign of `UnitStatModifiersEditor` (streamlined single searchable picker + polarity-colored chips + duplicate guard) + a validated JSON drawer fallback for power users.

### Deliverable 2 — Workbench Shell, Sticky Commit Bar & Safety Architecture
1. **Cross-Suite Header & Rail Upgrade:** Standardize `SecondaryWorkbenchBar` across all 4 suites, upgrade `AdminEngineeringRail` (52px collapsed icon rail with instant Base UI tooltips + per-workspace dirty indicator dots), and unify sub-tab navigation (`TacticalTabBar` everywhere, eliminating raw button tabs and nested tab inception).
2. **Global Sticky Dirty/Commit Footer (or Floating Action Dock):** Whenever any editor has unsaved changes, display a persistent bottom bulkhead commit bar showing `{N} unsaved changes`, `Discard All`, `Save (Ctrl+S)`, and (for multi-item editors like Units/Resources/Packs) `Save All` — replacing buried inline text notices and duplicated top/body Save buttons.
3. **Destructive & High-Impact Safety System:** Define a clean 2-tier confirmation visual grammar:
   - *Inline Two-Step Arming (`Confirm? [Yes] [No]`)* for low-blast-radius deletes (pool entry, expression, bark, promo, bundle).
   - *Bulkhead Confirmation Modal (`TacticalFrame accent="danger"`) with impact summary* for high-blast-radius actions (delete Unit/Mode/Commander/Pilot/Pack, Debit Space Bucks, Promote Role to Admin, Grant All Enabled Pilots, FK-referenced Media Force Delete).

### Deliverable 3 — Priority Screen Layout Overhauls (Wireframes + Component Specs)
Provide concrete layout blueprints for the **6 highest-friction admin screens**:
1. **Units Roster Workbench (`SpacePiratesArenaUnitsEditor`):** Responsive split rail + sticky KPI header + collapsible/conditional subsystem cards + non-overlapping slider-number cells + batch save.
2. **Global Rulesets (`SPAAdminDashboard`):** Decomposing Section 3's 17-field matrix into scannable sub-decks (Cargo Logistics, Rally & Repair, Cryo Physics, Arena Geometry, AI Difficulty Curves) with visual curves/ranges.
3. **Pilot Creator & Requisition Packs (`SPAPilotCreatorPanel` + `SPAPilotPacksEditor`):** Full migration to tactical design system, sticky live `<PilotCcgCard />` column, non-collapsed tabbed inspector (replacing 6 closed accordions), visual drop-probability stacked bar, and unified Dismantle Yields save.
4. **AI Naval Commanders & Narrative (`LoreAIEditor` + `CommanderNarrativeSection`):** Converting the 3,600-LOC vertical scroll + nested tabs into a clean tabbed Commander dossier (`Identity & Portrait`, `Expressions & Framing`, `Telemetry Barks`, `AI Deploy & Nav`, `Fleet Dock`).
5. **Map Spawn Pools & Canon Lore Hierarchy (`MapPoolPanel` + `LoreHierarchyPanel`):** Upgrading Map Spawn Pools to an aligned tabular spreadsheet with live probability bars and unified save semantics; upgrading Lore Hierarchy to a 4-column cascading Miller-column / relational browser (`Planet → Nation → Navy → Rank`).
6. **Campaign Builder Studio & Accounts Admin (`CampaignBuilderStudio` + `AccountsAdminDashboard`):** Unifying the 4-stage pipeline chrome with dirty guards, live split-screen Cutscene beat inspector, and Accounts RBAC/Financial ledger upgrades (live `old → new` currency preview, labeled Bundles form, confirmed role promotion).
