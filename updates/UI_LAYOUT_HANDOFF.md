# Space Pirate's Arena — Complete Out-of-Match UI Layout & Visual Design Handoff Specification

> **Purpose:** Comprehensive visual, structural, and functional blueprint of **every dashboard, menu, modal, card system, and non-match viewport** in Space Pirate's Arena (client v1.3.1), prepared for handoff to a UI/UX design model to create a redesigned layout system with **100% global parity**.
>
> **Scope Boundary:**
> - **Included:** Global shell, navigation chrome, authentication, Command Bridge main menu, Arena Lobby & pre-/post-match screens, Barracks, Requisition Storefront, Encrypted Comms, Campaign pre-/post-match menus & cutscenes, Universal Map Builder (Blueprints & Map Composer canvases), Developer Settings & Live Diagnostics, SPA Admin Dashboard, Campaign Builder Studio, and Accounts Admin Dashboard.
> - **Excluded:** Live in-match 60Hz `ArenaViewport` WebGL2/Canvas2D combat canvas, in-match combat targeting/selection HUD, and live in-match `CommsHudOverlay` positioning. *(Non-match interactive viewports—`MenuSpaceBackdrop`, `MapPreviewCanvas`, `UnitWebGLInspect`, `BlueprintCanvas`, `MapComposerCanvas`, and `UnitSizeScaleModal` canvas—ARE included.)*

---

## Table of Contents

1. [Global Design System, Tokens & Shared Visual Primitives](#1-global-design-system-tokens--shared-visual-primitives)
2. [Global Application Shell & Persistent Chrome](#2-global-application-shell--persistent-chrome)
3. [Authentication & System Views](#3-authentication--system-views)
4. [Arena Lobby, Pre-Match & Post-Match Overlays](#4-arena-lobby-pre-match--post-match-overlays)
5. [Barracks, Fleet Docking & Collector Card Systems](#5-barracks-fleet-docking--collector-card-systems)
6. [Requisition Storefront & Encrypted Fleet Comms](#6-requisition-storefront--encrypted-fleet-comms)
7. [Campaign Mode (Out-of-Match Screens & Cutscene Stage)](#7-campaign-mode-out-of-match-screens--cutscene-stage)
8. [Universal Map Builder (Non-Match Interactive Viewports)](#8-universal-map-builder-non-match-interactive-viewports)
9. [Admin & Authoring Dashboards](#9-admin--authoring-dashboards)
   - [9A. SPA Admin Dashboard](#9a-spa-admin-dashboard)
   - [9B. Campaign Builder Studio](#9b-campaign-builder-studio)
   - [9C. Accounts Admin Dashboard (Super Admin)](#9c-accounts-admin-dashboard-super-admin)
10. [Global Parity Matrix, Constraints & Current Visual Inconsistencies to Unify](#10-global-parity-matrix-constraints--current-visual-inconsistencies-to-unify)

---

## 1. Global Design System, Tokens & Shared Visual Primitives

### 1.1 Tech Stack & Typography
- **Framework:** React 19 + TypeScript + Tailwind CSS v4 + Base UI (`@base-ui/react`) / `shadcn/ui` primitives + `lucide-react` icons + Zustand stores.
- **Desktop/Web Target:** Runs inside Tauri v2 desktop webview (WebKitGTK on Linux, WebView2 on Windows) and modern browsers. Root is locked to `100vw × 100vh; overflow: hidden; user-select: none` with internal scroll regions (`ScrollArea` / `.menu-scroll`).
- **Locally Bundled Font Families (`@fontsource`):**
  - `--spa-font-display`: `'Orbitron', 'Chakra Petch', sans-serif` (weights 600–900) — page titles, section headers, buttons, metallic lockups, card headers.
  - `--spa-font-ui`: `'Chakra Petch', 'Space Grotesk', system-ui, sans-serif` (weights 400–700; Rajdhani 500–700 also bundled) — UI copy, descriptions, form labels.
  - `--spa-font-mono`: `'JetBrains Mono', 'JetBrains Mono Variable', ui-monospace, monospace` (weights 400–700) — telemetry, coordinates, prices, badges, hotkeys, tables (`tabular-nums` via `.spa-tabular`).

### 1.2 Color, Surface & Border Token System (`src/styles/spa-tactical.css` & `src/App.css`)

| Category | Token | Value | Usage |
|---|---|---|---|
| **Backgrounds** | `--spa-bg-obsidian` / `--background` | `#05070d` | Root void, deep viewport backdrop |
| | `--spa-bg-deck` / `--sidebar` | `#0a0e17` | Secondary chrome, side rails |
| | `--spa-surface-bulkhead` | `#111622` | Structural headers, footers, modal shells |
| | `--spa-surface-smoked` | `rgba(11, 16, 26, 0.86)` | Semi-opaque tactical cards |
| | `--spa-surface-smoked-hover` | `rgba(16, 23, 38, 0.92)` | Hovered interactive surfaces |
| | `--spa-surface-well` | `rgba(4, 7, 13, 0.88)` | Recessed numeric/telemetry wells, inputs |
| **Borders** | `--spa-border-dim` | `rgba(120, 155, 195, 0.22)` | Default structural dividers |
| | `--spa-border-bright` | `rgba(165, 210, 255, 0.42)` | Elevated bulkhead outlines |
| | `--spa-border-cyan` | `rgba(0, 229, 255, 0.55)` | Active/selected tactical highlight |
| | `--spa-border-magenta` | `rgba(255, 42, 133, 0.55)` | Combat/studio/danger highlight |
| | `--spa-border-amber` | `rgba(255, 160, 0, 0.72)` | Primary CTA, admin, currency, dirty state |
| | `--spa-border-emerald` | `rgba(16, 232, 152, 0.55)` | Ready, verified, E2EE, owned, active |
| | `--spa-border-danger` | `rgba(255, 59, 92, 0.72)` | Error, conflict, destructive actions |
| **Accents** | `--spa-cyan` / `-dim` | `#00e5ff` / `rgba(0,229,255,0.14)` | Primary telemetry & navigation active |
| | `--spa-amber` / `-hot` / `-dim` | `#ff9d00` / `#ffb700` / `rgba(255,157,0,0.16)` | Space Bucks, primary CTA, admin, warnings |
| | `--spa-magenta` / `-dim` | `#ff2a85` / `rgba(255,42,133,0.14)` | Pilot drops, campaign/super-admin, danger |
| | `--spa-emerald` / `-dim` | `#10e898` / `rgba(16,232,152,0.14)` | E2EE, online/ready, harvesters, success |
| | `--spa-danger` / `-dim` | `#ff3b5c` / `rgba(255,59,92,0.16)` | Destructive actions, errors |
| **Text** | `--spa-text-primary` | `#eef5ff` | Primary headings & data |
| | `--spa-text-secondary` | `#9ab0cc` | Body copy, labels |
| | `--spa-text-muted` | `#5d728e` | Metadata, disabled copy, hints |

### 1.3 Surface Geometry, Chamfers & Motion Rules
- **45-Degree Chamfer Clip-Paths:** Paired outer (`p-[1px]` border shell) and inner (`0.5px` inset) polygons preserve crisp 1px diagonal bevels:
  - `.spa-chamfer-sm`: 6px cut on top-left & bottom-right.
  - `.spa-chamfer-md`: 12px cut on top-left & bottom-right.
  - `.spa-chamfer-lg`: Asymmetric octagon — 18px cut on top-left & bottom-right, 8px cut on top-right & bottom-left.
  - `.spa-chamfer-tab`: 8px cut on top-left & top-right, flat bottom edge (interlocking header/sub-bar tabs).
- **Surface Material Classes (Zero `backdrop-filter` near WebGL2/HUD surfaces for WebKitGTK perf):**
  - `.spa-surface-telemetry`: Translucent vertical gradient (`rgba(22,31,48,0.72)` → `rgba(10,14,24,0.88)`), top specular hairline, drop shadow.
  - `.spa-surface-bulkhead`: Opaque armored slate gradient (`#171e2d` → `#0e131e`), bright top bevel, deep bottom inset.
  - `.spa-surface-well`: Deep recessed `#04070d` well with inner top shadow (`0 2px 8px rgba(0,0,0,0.78)`).
  - `.spa-backdrop-combat-flash`: `#05070d` + 3 radial nebula flares (cyan, magenta, amber) + 3px horizontal scanline overlay.
  - `.spa-microgrid`: Subtle 20×20px cyan tactical grid (`rgba(0,229,255,0.035)`).
- **Metallic Brand Typography:** `.spa-logo-badge` (brushed steel badge), `.spa-title-chrome` (chrome gradient + magenta drop shadow), `.spa-title-molten` (molten gold/amber gradient + cyan 1px outline + orange glow).
- **Motion:** Snappy `75ms linear` transitions (`.spa-snap`), subtle entry fade-up (`.animate-menu-in`), popover scale-in (`.animate-popover-in`). Respects `prefers-reduced-motion: reduce`.
- **Z-Index Layering Stack:**
  - `z-0`: `MenuSpaceBackdrop` (fixed 2D canvas)
  - `z-[1]`: Decorative plasma/scanline scrims
  - `z-10`: Primary scroll viewports, HUD forms, map resource strip
  - `z-20`: Frame corner brackets/hairlines, studio toolbars, match overlays
  - `z-30`: `GlobalNavHeader` (48px), `ArenaBottomBar`, default `FloatingWindow`
  - `z-40`: Fullscreen `MapPickerModal`, defeat/room-interrupted scrims
  - `z-50`: `AdminNavDrawer` slide-over
  - `z-60`: `DiagnosticsTelemetryModal` floating window
  - `z-[70]` / `z-[80]` / `z-[90]`: `MissionUnlockCard` / `FullStageCutsceneOverlay` / Studio Sprite Framing Dock
  - `z-[120]`: `ColorStudioPopover` portal
  - Base UI Portals (`Dialog`, `Select`, `Popover`, `Tooltip`): Top portal root (always above WebGL `<canvas>`)
  - `z-[9999]`: Fullscreen `LoadingIndicator`

### 1.4 Canonical Tactical UI Primitives (`src/components/ui/tactical/*`)
1. **`TacticalFrame`**: Structural panel container (`variant: telemetry | bulkhead | well`, `chamfer: sm | md | lg | none`, `accent: cyan | magenta | amber | emerald | none`, optional `3px` left `factionColor` bar, optional `microgrid`, optional `h-8` header bar with `headerLeft`/`headerRight`, 2 inset 8×8px corner L-brackets, interactive hover border intensification).
2. **`ChamferButton`**: Chamfered action button (`variant: primary | telemetry | danger | ghost`, `size: xs(24px) | sm(32px) | md(40px) | lg(48px)`, optional `asSpan` for nested card CTAs). `primary` uses molten amber gradient + `#070a10` text + top cyan specular line; `ghost` reveals 6×6px cyan L-brackets on hover.
3. **`TelemetryWell`**: Recessed readout cell (`tone: default | cyan | amber | danger | emerald | magenta`, `chamfer: sm | none`, optional `3px` left `pipColor`, `compact` padding, optional top `label` + `unit` mono header).
4. **`TacticalTabBar`**: Horizontal (`.spa-chamfer-tab` + 2px bottom accent bar) or vertical (`.spa-chamfer-sm` + 3px left accent bar) tab switcher with icon, label, optional tabular count badge, and disabled state.
5. **`SpaTitleLockup`**: `hero` (2-line stacked `SPA` badge + chrome `"SPACE PIRATE'S"` + molten `"ARENA"` + optional subtitle) or `compact` (single-line header lockup).
6. **`TacticalKeycap`**: 3D beveled keycap badge (`xs:18px | sm:22px | md:26px`, `cyan | amber` active highlight).
7. **`UnitSpriteShowcase`**: Static oriented ship sprite renderer (`single` | `card` with primary + wingman + dashed ring | `formation` with lead flagship + escorts + concentric rings + crosshair).

### 1.5 Shared Visual Viewports & Complex Widgets
- **`MenuSpaceBackdrop` (`fixed inset-0 z-0`):** Full-viewport 2D canvas drawing deep-space nebula + 3-layer spectral stars + 2 radial tint washes (`cyan | amber | sky | neutral`) + optional 64px hairline sector grid + edge vignette. Defaults to static single-draw (zero RAF overhead); optional animated 30Hz drift + pointer parallax controlled by `settingsStore.animatedMenuBackdrop`.
- **`MapPreviewCanvas` + `MapResourceProfileStrip`:** Static aspect-preserving 2D scale renderer of any Arena map (`3200×1800` default) with faint 20px grid, arena footprint border, celestial `soft` & `solid` env layers using DB resource hex overrides, and seat-colored anchor halos. Paired with `MapResourceProfileStrip` (left-edge vertical stack of circular `%` badges colored by resource hex with auto-contrast text and hover tooltips showing resource icon + exact spawn %).
- **`UnitWebGLInspect` (Isolated WebGL2 Turntable Viewport):**
  - 60Hz interactive hangar viewport (falls back to 2D PNG if WebGL2 unavailable) with 4 render passes: (1) livery-accented concentric turntable grid + sweeping radar pulse, (2) optional aft plasma thruster ribbon, (3) native `.glb` 3D mesh OR 2.5D PBR Cook-Torrance GGX ship sprite (diffuse + normal + ORM maps + ACES tone map), (4) optional hex-Fresnel shield bubble.
  - Drag orbits yaw/pitch; scroll zooms (`0.65×–2.2×`); auto-spins when idle.
  - Top-left overlay: unit name + `GGX LIVE` / `2D FALLBACK` pill. Top-right controls: Play/Pause spin, Trail toggle, Shield toggle, Reset view. Bottom-left hint: `"Drag to orbit · Scroll to zoom"`. Optional bottom 3-row **Cosmetic Selector Strip** (`Livery`, `Trail`, `Shield`) with `"Standard"` + swatch chips showing price (`$X.XX` / `FREE`) when unowned.
- **`FloatingWindow`:** Canvas-bounded draggable inspector pane (used in Map Builder & Live Diagnostics). Anchors to any corner via `ResizeObserver`, clamps inside container bounds with `8px` padding (keeping ≥44px header visible), brings to front on click, blocks wheel/mousedown/contextmenu propagation to underlying canvas, has `2px` top accent stripe, `GripVertical` drag handle, title/badge/subtitle, `X` close button, native scrollable body, and optional pinned footer.
- **`RankSymbolIcon`:** Scalable inline SVG metallic naval insignia (`rank_bar_v1`, `rank_bar_v2`, `rank_bar_h2`, `rank_bar_h3`, `rank_star_5`, `rank_star_5_ornate`) with dual-color linear gradient + specular bevel (`medallion` or `inline`).
- **`LoadingIndicator`:** Fullscreen (`z-[9999]`) or inline centered bulkhead card with 80×80px dual counter-spinning cyan/amber rings around `spa_icon_128.png`, `"Tactical Command"` heading, and custom mono status line.
- **OKLCH Color Studio (`ColorSwatchPicker` → `ColorStudioPopover` → `PolarColorWheel`):**
  - Trigger: sharp `28×28px` swatch button (or with uppercase hex label).
  - Floating portal (`z-[120]`, `292px` wide, auto-flips left/right and clamps vertically):
    - Header: checkered color preview + title + WCAG 2.1 contrast ratio badge (`AAA`/`AA`/`AA Large`/`Fail` vs `#050811`) + close `X`.
    - Interactive `184×184px` OKLCH Polar Hue×Chroma wheel canvas with sRGB gamut contour, `P3` out-of-gamut badge, harmony spokes/dots (`None | Comp | Analog | Triad | Split`), paired with `22×184px` vertical Lightness bar and optional horizontal Alpha bar (all support `Shift` for `0.2×` fine drag).
    - Format switcher (`HEX | OKLCH | RGB | HSL`) + Copy button + editable text input.
    - Numeric `L / C / H (/ A)` steppers (`ArrowUp/Down` + `Shift` fine step).
    - 11-step perceptual shade ramp (`50 → 950`), 3 derived state chips (`Hover +6%`, `Active -6%`, `Border`), and optional `"Reset Default"` button.

---

## 2. Global Application Shell & Persistent Chrome

### 2.1 Shell Layout (`src/App.tsx` & `src/config/shellStore.ts`)
```
+-----------------------------------------------------------------------------+
| GlobalNavHeader (h-12 / 48px, sticky top, hidden when hideNavCount > 0)     |
+-----------------------------------------------------------------------------+
| <main class="flex-1 min-h-0 overflow-hidden relative">                      |
|   Active View (or Arena Lobby kept mounted beneath an ArenaOverlay)         |
| </main>                                                                     |
+-----------------------------------------------------------------------------+
Portals & Floating Chrome:
  - VariableInfoModal (global config lookup, Ctrl+K in Admin or ? in header)
  - DiagnosticsTelemetryModal (FloatingWindow z-60, dev_tester/admin only)
  - Unsaved-Changes Navigation Guard Dialog (intercepts nav if dirty guards > 0)
```
- **Session Boot State:** Full-viewport `"Verifying Commander Credentials..."` screen while hydrating `/api/me` (never trusts client-cached role).
- **Arena Overlay Preservation:** Navigating from Arena Lobby to Barracks, Store, Comms, Map Builder, SPA Admin, or Developer Tuning mounts that view as an `arenaOverlay` while keeping `SpacePiratesArenaView` mounted (hidden) so the live WebSocket room & player seat stay connected. If the PvP host starts the match (`hideNavCount: 0 → >0`), any active overlay auto-dismisses so the player enters combat immediately.
- **Continuous Menu BGM:** Plays user-selected `menuBgmTrack` continuously across all screens where `GlobalNavHeader` is visible; pauses during matches/cutscenes (`hideNavCount > 0`) and inline audio previews.

### 2.2 Global Navigation Header (`GlobalNavHeader.tsx`)
Fixed `48px` (`h-12`) bulkhead bar with 1px top cyan→magenta→amber gradient hairline, divided into 3 horizontal zones:
- **Left Zone:**
  - Clickable Brand Home button (`24px` `spa_icon_128.png` + compact `SpaTitleLockup`, collapses to `SPA` badge `<sm`) → Command Bridge (`main-menu`).
  - Dynamic Submode Breadcrumb (`/` + cyan mono pill showing active submode, e.g. `Lobby`, `Barracks`, `Campaign · M02 Loadout`, `Composer`, `Lore, Pilots & AI`).
- **Center Zone (5 Interlocking Chamfered Mode Tabs):**
  1. `Arena` (`Swords`, cyan)
  2. `Barracks` (`Users`, amber)
  3. `Campaign` (`BookOpen`, cyan)
  4. `Store` (`ShoppingBag`, amber) + amber rounded cart count badge (`cartCount > 0`)
  5. `Comms` (`Lock`, emerald) + emerald rounded unread message count badge (`commsUnread > 0`)
- **Right Zone (Telemetry & Utility Cluster):**
  - **Space Bucks Wallet Pill** (`hidden sm:inline-flex`, amber tint, `Coins` + `{formatSpaceBucks(balanceCents)}`) → opens Store.
  - **Commander Identity Well** (`hidden md:flex`, `max-w-[220px]`): cyan dot + truncated username + amber `Admin` crown chip (`isHouseAdminRole`).
  - **Dev/Admin Only (`dev_tester`, `house_admin`, `super_admin`):**
    - `Activity` icon button → toggles floating `DiagnosticsTelemetryModal`.
    - `SlidersHorizontal` icon button → opens/closes `DeveloperSettingsDashboard`.
  - **Menu BGM Popover (`Music` icon, all players):** Opens `w-72` track selector popover (`max-h-64` list with track color dot / `VolumeX` silent, `OPUS`/`CLOUD` badges, checkmark on active track).
  - **Config Reference (`HelpCircle` icon):** Opens `VariableInfoModal`.
  - **Logout (`LogOut` icon):** Far-right, hover danger tint, triggers navigation guard if unsaved changes exist.

### 2.3 Persistent Global Modals
1. **Unsaved-Changes Confirmation Dialog (`App.tsx`):** `sm:max-w-md` amber bulkhead `TacticalFrame` listing active warning messages inside amber `TelemetryWell`s, with `"Stay & Keep Editing"` (ghost) and `"Discard & Leave"` (danger).
2. **`VariableInfoModal` (Global Config Reference):** `sm:max-w-4xl max-h-[86vh]` cyan bulkhead dialog with instant search input (`ArrowUp`/`ArrowDown` stepping), 7-tab `TacticalTabBar` (`All` + 6 admin categories) with match counter, and 5:7 split pane (left ranked variable list, right detail sheet showing DB key, allowed range, Live Gameplay Impact well, PostgreSQL persistence well, and `"Jump to {Tab}"` / `"Locate & Highlight Field"` CTA that switches admin tabs and pulses `[data-config-field]`).
3. **`DiagnosticsTelemetryModal`:** `FloatingWindow` at `z-60`, top-right anchored, hosting `DiagnosticsTelemetryPanel` with header expand/collapse toggle (`w-[440px]` compact ↔ `w-[680px]` expanded).

---

## 3. Authentication & System Views

### 3.1 Login & Registration Screen (`LoginScreen.tsx` + `ServerEndpointPicker.tsx`)
- **Canvas & Backdrop:** Full-viewport `w-screen h-screen` with full-bleed key art (`spa_login.webp`) + left gradient scrim. Auth card anchored **top-left** (`px-6 pt-9 sm:px-10 sm:pt-16 lg:px-14 lg:pt-20`, `max-w-[430px] xl:max-w-[460px]`).
- **Card Visuals:** Sharp rectangular translucent frosted panel (`bg-[#090516]/25 backdrop-blur-[6px]`) backed by a soft blurred neon halo (shifts hues between Sign In and Create Account) and framed by four 20×20px sharp 2px corner L-brackets (cyan/fuchsia/amber).
- **Controls:**
  - 2-segment mode `ToggleGroup`: `"Sign In"` vs `"Create Account"`.
  - Conditional rose validation/auth error banner (`username ≥ 3`, `password ≥ 4`, confirm match).
  - Large `h-12` mono inputs: `Commander Callsign`, `Access Key`, and (register only) `Confirm Access Key`.
  - `h-14` full-width gradient submit CTA (`"Access Command Bridge"` / `"Register & Enter Bridge"`, loading states).
  - **Uplink Footer:** Displays `UPLINK: {host}`. Player/locked builds show emerald `"Official"` badge; unlocked admin/dev builds show `"Change Server"` toggle revealing inline compact `ServerEndpointPicker` (preset grid, custom URL input + `"Apply"` + `"Reset"`, live derived `WS:` URL preview).

### 3.2 Command Bridge Main Menu (`MainMenu.tsx`)
- **Backdrop:** `MenuSpaceBackdrop (cyan)` + Combat Flash radial flares & scanlines.
- **Layout:** Centered `max-w-7xl` **12-column responsive grid** (`grid-cols-1 lg:grid-cols-12 gap-5 items-stretch`):
  - **Left Hero Column (`lg:col-span-5`):** Full-height interactive `TacticalFrame (lg, cyan, microgrid)` for **Space Pirate's Arena**:
    - Header: `"Command Bridge // Sector Operations"` | `"60Hz FlatBuffers"`.
    - Status chips (`PvE / PvP · 2–4 Seats`, `60Hz Authoritative`), hero `SpaTitleLockup`, 3-line summary.
    - Centerpiece `UnitSpriteShowcase (formation, h-44 sm:h-48)`: `flagship` flanked by `viper_interceptor` & `lancer_corvette`.
    - Bottom: Full-width primary `"Enter Arena Lobby"` CTA + `Backend Uplink` telemetry well.
  - **Right Stacked Directory (`lg:col-span-7`, vertical stack of interactive `TacticalFrame (md)` strips):**
    Each strip includes a `36px` icon well, title + role/type chip, 1–2 line summary, `UnitSpriteShowcase (card)` preview, and trailing arrow:
    1. **Universal Map Builder** *(all players, cyan, `"2-Tab Studio"`)* — clicking opens Composer; includes nested quick-jump `"Blueprints"` & `"Composer"` xs buttons.
    2. **Campaign Builder** *(`__ENABLE_ADMIN_TOOLS__ && house_admin`, magenta, `"Studio Admin"`)*.
    3. **Arena Admin Config** *(`__ENABLE_ADMIN_TOOLS__ && house_admin`, amber, `"Admin"`)*.
    4. **Accounts Admin** *(`__ENABLE_ADMIN_TOOLS__ && super_admin`, magenta, `"Super Admin"` danger chip)*.
    5. **Developer Tuning** *(`dev_tester | house_admin | super_admin`, cyan, emerald chip showing active renderer mode)*.

### 3.3 Developer Settings Dashboard (`DeveloperSettingsDashboard.tsx` + `DiagnosticsTelemetryPanel.tsx`)
- **Sub-Bar (`h-10`):** Sticky bulkhead strip with icon, subtitle, and `"Reset Defaults"` button.
- **Scrollable 2-Column Grid (`max-w-7xl grid-cols-1 lg:grid-cols-2 gap-5`):**
  - **Top Full-Width Card (`lg:col-span-2`, cyan): Live Diagnostic Telemetry** — embeds `DiagnosticsTelemetryPanel` with `"Pop Out"` CTA (or shows a docked-out notice + `"Dock Back Here"` button while `DiagnosticsTelemetryModal` is open).
    - **`DiagnosticsTelemetryPanel` Anatomy:** Action bar (`Pause/Resume`, `Poll`, `Clear`, `Copy JSON`, optional `Pop Out`) + 4 tabs:
      1. `Overview`: 4 color-coded health cards (`UI & Hover`, `Tunnel Ping`, `Match WS`, `Pi 5 Backend` [admin-only]) + Top 5 Slowest API Calls table.
      2. `HTTP (N)`: Full Per-Route Latency Breakdown table + Recent 30 Requests scrollable table.
      3. `UI & WS`: 2-col breakdown of Main Thread/GPU/Backdrop/Viewport stats vs Arena Binary WebSocket Stream jitter/delay-margin/bandwidth.
      4. `Pi 5 Server` *(admin-gated)*: Host & Go Runtime stats, PostgreSQL Pool stats, Active 60Hz Arena Rooms table (tick p95, queue depth, overruns), and Server-Side Go Handler Latencies table.
  - **Left Column Card (emerald): Graphics & Rendering Engine** — `WebGL2 Ready/Unavailable` badge; Renderer Mode toggle (`Ultra WebGL2` vs `Standard Canvas2D`); Quality Presets (`Esports`, `Balanced`, `Ultra`, or `Custom` status); Seat Color Palette picker (5 accessible 4-swatch palettes); Canvas DPR Scale (`1.0x`, `1.5x`, `Native Max`); `Auto-Cap Scale`, `Dynamic Combat Lighting`, `HDR Bloom` slider (`0–150%`), 2×2 switches (`Space Distortion`, `Camera Micro-Shake`, `Drop-Shadows`, `FXAA`), `Allied/Enemy VFX Opacity` sliders, `Animated Menu Backdrop`, and `Match Dialogue & Comms-HUD` toggles.
  - **Right Column Stack:** (1) `Backend Server Uplink` (`ServerEndpointPicker`), (2) `Network & Client Interpolation` (Adaptive Render Delay toggle, Min/Fixed Delay slider `0–250ms`, WIP Simulated Latency slider), (3) `Debug Overlays & Viewports` (`Collision Wireframes`, `Radar & Aggro Ranges`), (4) `Simulation & Particles` (`Particle Density` slider, WIP `AI Tick Skip` slider).

---

## 4. Arena Lobby, Pre-Match & Post-Match Overlays

### 4.1 Non-Match Lifecycle States (`SpacePiratesArenaView.tsx`)
- **Loading / Boot Error / Room Closed:** Centered bulkhead frames over `spa-backdrop-combat-flash` with `"Return to Private Lobby"`, `"Retry"`, or `"Main Menu"` actions.
- **Countdown Overlay (`MatchPhase.Countdown`):** Centered cyan bulkhead microgrid plate showing round label, `6xl` integer countdown, and active sector name.
- **Post-Match Victory & In-Place Rematch Overlay (`MatchPhase.Finished`):**
  - Scrim centering `max-w-2xl` amber bulkhead frame:
    - Winner banner (Round N, win reason, seat-colored `4xl` winner name or `Draw Match`, `Final Time MM:SS` well).
    - 7-column Scoreboard table (`Commander`, `Wins ★`, `Capital $`, `Harvested $`, `Stolen $`, `K / L`, `Status` badge).
    - Between-Round Quick Tweaks bar: Left `Next Round Loadout` (`01`–`05` toggle group); Right active map name + Host-only `"Swap Map"` button (opens `MapPickerModal`).
    - Footer: Host sees `"Rematch · Round N+1"` (primary) + `"Return to Lobby"` (telemetry); Guests see waiting status; Far-right `"Close Room & Exit"` / `"Main Menu"`. Admin gets floating top-right `"Live Balance"` button.
- **In-Match Tactical Pause Menu (`<Dialog>`, `max-w-md`):** Audio/comms well (`Match Dialogue`, `Master Audio`, `SFX`/`BGM` sliders) + stacked actions (`Resume Match`, Host PvE `Restart Match`, Host `Return Room to Lobby`, `Field Manual` + `Engine`, and 2-step confirmation `Exit` button).

### 4.2 Arena Lobby Workspace (`ArenaLobbyView.tsx`)
```
+-----------------------------------------------------------------------------+
| Slim Bulkhead Sub-Bar (h-10): [● Room ID | PVP/PVE | HOST | LOCKED]         |
|   Right: [Open/Lock] [Close/Leave] [Rooms] [Field Manual] [BGM] [Comms][Vol]|
+-----------------------------------------------------------------------------+
| Main 12-Col Scrollable Grid (max-w-7xl):                                    |
| +---------------------------+ +-------------------------------------------+ |
| | Left Col (lg:col-span-5)  | | Right Col (lg:col-span-7)                 | |
| | 1. ArenaMapModeCard       | | ArenaDockingCard (Read-Only FleetDockCard | |
| |    - Mode selector strip  | |   with 01-05 slot switcher, Pilot/GADM    | |
| |    - MapPreviewCanvas     | |   badges, Barracks CTA, conflict toasts)  | |
| | 2. ArenaSeatRosterCard    | |                                           | |
| |    - 4-col aspect 4/5     | |                                           | |
| |      Soldier portrait     | |                                           | |
| |      seat tiles (S1..S4)  | |                                           | |
| +---------------------------+ +-------------------------------------------+ |
+-----------------------------------------------------------------------------+
| Pinned Bottom Launch Footer:                                                |
| [Start $] [Goal $] [Ready N/M] | [Validation Pill] | [Countdown][Ready][Go] |
+-----------------------------------------------------------------------------+
```

- **`ArenaMapModeCard`:** Top strip with mode info tooltip & clickable mode pill (`ArenaModePickerModal`). Below: `h-32` map banner displaying `MapPreviewCanvas`, left `MapResourceProfileStrip (compact)`, top-right `Incompatible` alert + `{N}P` badge, bottom map title + static/float counts + Host-only `"Change Map"` button (`MapPickerModal`). Empty state shows dashed amber `"Choose Map"` prompt.
- **`ArenaSeatRosterCard` + Soldier Select Modal:**
  - 4-column `aspect-[4/5]` seat tiles (`S1`–`S4`).
  - Empty/Closed/Open tiles show lock/plus icons, PvP `"Join"`/`"Open"`/`"Closed"` micro-labels, hover quick-actions (`Take Seat`, `Open/Close Slot`).
  - Filled tiles show `3px` left faction color bar, framed portrait (or monogram), top-left hover `X` (leave/kick/clear), top-right Host/You/Switch-Host badge, bottom-left `RDY`/`WAIT` pip, bottom-right `S1..S4` chip, and rich hover telemetry tooltip (bio + AI deploy profile).
  - **Soldier Select Modal (`sm:max-w-xl`):** Header with seat badge, `Take Seat`, PvP `Close/Open Slot`, `Done`; 4/5-col portrait picker grid (Humans see Commanders + Narrative Cast; Bots see enabled Lore AI Commanders) with claimed-seat chips and hover tooltips.
- **`ArenaDockingCard`:** Embeds canonical `<FleetDockCard readOnly />` with header badges (`Pilots n/40`, `GADM n/1`), `01`–`05` loadout slot switcher, and `"Barracks"` CTA. Runs live `validateFleetPilots` + map chassis conflict checks, blocking Ready/Launch and feeding error toasts.
- **Pinned Launch Footer:** 3 telemetry pills (`Start $`, `Victory Goal $`, `Ready Soldiers`), fixed-height zero-shift validation pill (emerald `"All Systems Ready"` or amber/danger blocker summary with full tooltip list), PvP ready countdown pill, `"Ready"` / `"Ready ✓"` toggle, Host `"Ready Up!"` timer trigger, and primary `"Launch Arena Match"` / `"Launch Spectate Match"` / `"Waiting for Host..."` CTA.

### 4.3 Arena Lobby Modals
1. **Room Browser Modal (`sm:max-w-2xl`):** 2-col create buttons (`New Solo / Skirmish Room` cyan vs `Host Public PvP Room` emerald) above scrollable `Open PvP Lobbies` list with host name, player/AI/open counts, `CURRENT` badge, and `"Join"` button.
2. **`ArenaModePickerModal` (`sm:max-w-4xl`):** 2-column grid of rich Game Mode cards. Each card renders an animated/staged `h-32` **ModeCardVignette** (SVG laser/mining/siege overlays + up to 6 real ship sprites), active/map-compatibility badges, 2-line description, 6-cell telemetry grid (`Start/Goal`, `Seats/Cap`, `Time Limit`, `Assets`, `Delivery`, `Maps Ready`), win-condition chips, and raid payout readout.
3. **`MapPickerModal` (Fullscreen `z-40` over `MenuSpaceBackdrop`):** Top bulkhead bar (`Back`, `Refresh`, `Open Map Builder`) + centered `min(1040px,92vw) × min(720px,84vh)` cyan frame with 1/2/3-col grid of `h-48` `MapPreviewCanvas` cards (showing mode compatibility badge, seat count, resource strip, checkmark when selected) and a pinned footer displaying full selected-map telemetry + `"Select Map →"` CTA.
4. **`ArenaBgmPickerModal` (`max-w-lg`):** Scrollable track list hydrated from MinIO (`Default`, `OPUS`/`CLOUD` badges, inline Play/Stop preview button, host-gated selection, `"Use Ruleset Default"` footer action).
5. **`ArenaHangarModal` (`sm:max-w-[920px]`):** 4:8 split — left scrollable hull list; right live `UnitWebGLInspect (min-h-[340px])` with cosmetic selectors, `"Apply fleet-wide (all hulls)"` checkbox, and `"Unlock Selected (N)"` / `"Equip Loadout"` primary button.
6. **`SpacePiratesArenaRulesModal` (Field Manual, `min(1024px,92vw) × min(740px,86vh)`):** Read-only 4-tab modal (`Rules & Base`, `Fleet Roster`, `Resource Tiers`, `Controls`) driven live by PostgreSQL ruleset, active mode, units, and resources.
7. **Structural Reference — `ArenaBottomBar` & `ArenaCommandCard`:** Though shown during match phase, their visual tokens (bulkhead bar, Battalion I amber vs Battalion II black-bordered 4-row squad decks with `TacticalKeycap` `1–4` / `Shift`, and seat capital/shield/hull micro-bars) should stay visually harmonized with `FleetDockCard` and Lobby headers.

---

## 5. Barracks, Fleet Docking & Collector Card Systems

### 5.1 Barracks Hub (`BarracksView.tsx`)
Full-bleed view over `MenuSpaceBackdrop (cyan)`, submode `"Barracks · Fleet & Pilot Command"`, registered with `useNavigationGuard('barracks')` when any loadout slot is dirty.
- **Top Loadout Selector & Save Strip:** Optional `"Return to Lobby"` button (in overlay mode), 5 slot buttons (`01`–`05` with `*` dirty / `·` saved dots), loadout name input (`w-48 sm:w-60`), roster legality badges (`Pilots n/40`, `GADM n/1`, `B1 ADM n/1 · B2 ADM n/1`), Refresh icon button, and primary `"Save Loadout[*]"` CTA. Conditional red validation banner below.
- **2-Column Side-by-Side Workspace (`grid-cols-1 xl:grid-cols-[615px_minmax(0,1fr)] gap-3.5`):**
  - **Left Column (`615px` at `xl`):** Editable canonical `<FleetDockCard />`.
  - **Right Column (`1fr`):** Tabbed cyan `TacticalFrame` with 3 tabs:
    1. **`Library (N)`** (+ right `Owned` toggle switch): Search input + Faction select + Rank filter chips (`RankSymbolIcon`), over scrollable 2/3/4-col grid (`h-[545px]`) of compact `<PilotCcgCard>`s. Clicking opens `PilotInspectEvoModal`.
    2. **`Unopened Packs (N)`:** Crafting material strip (`T1`, `T2`, `T3`), scrollable pack list (`Curated`/`Hybrid`/`Random` badges, `x{qty}`, clickable guaranteed pilot chips, rank floor, `"Open Pack"` button), plus `"Recently Pulled Pilots"` CCG grid after opening.
    3. **`Shop (N)`:** Info banner + listed packs showing Space Bucks price (`formatSpaceBucks`), mode, guaranteed pilots, rank drop-rate `%` chips, and `"Buy"` / `"Open Owned"` / `"Campaign / Grant"` actions.

### 5.2 Canonical `FleetDockCard` (`FleetDockCard.tsx`)
Shared across **Arena Lobby** (`readOnly`), **Barracks** (editable), **Campaign Curated Loadout**, and **Admin AI Commander Studio**.
- **Header:** Amber `Anchor` icon well + title + inline **Battalion Switcher (`I` amber | `II` black-bordered cyan ring)** + optional `headerRight` slot + zero-shift floating status toast.
- **Body (4 Stacked Pilot-First Squad Cards):** Uniform border geometry between Bat I and Bat II (Bat II adds black border + subtle cyan outline without shifting layout).
  - **Squad Header Row:** Colored squad number chip (`1–8`), squad name (inline editable input when editable), Leader badge (`RankSymbolIcon` + name + placement, or `Drone Squad`), `5/5 CHAIN` / `n/5` badge, optional drone count, right-aligned `$cost`, optional admin `topRightExtras`, and hover-revealed Clear Squad `Trash2`.
  - **Squad Content Row:**
    - **Left (5 Fixed `64–68px` Ship/Pilot Bays):** Each bay stacks:
      1. **Top 2:3 Chamfered Pilot Thumbnail:** Rank-colored metallic frame (red on error/conflict), faction energy rails, portrait, preferred-hull emerald `★`, circular `21px` `RankSymbolIcon` medallion, and hover `Inspect` / `Revert to Drone` micro buttons. Unpiloted hull shows `Lock ADM` (Command Ship) or `Bot DRONE`; empty bay shows dashed `+`. Rich tooltip shows full pilot kit.
      2. **Bottom `22px` Rounded Hull Pill:** Occupied pill shows ship sprite (tinted emerald on affinity match, red on conflict) + hover `X` undock; clicking opens **Rapid Docker Modal** (`sm:max-w-5xl`, 2/3/4-col grid of compact `<UnitCcgCard>`s for rapid-fill or slot replacement). Empty pill shows dashed `+`.
    - **Right (Emergent Squad Telemetry Column):** Active behavior layer pills (cyan officer vs slate drone fallback), affinity bonuses (emerald), Squad Auras (cyan), 5/5 Chain Perks (amber), Command Ship Auxiliaries, up to 2 Active Skills (indigo), and Drone behavior note.

### 5.3 Canonical 4-Zone Collector Card Systems (`aspect-[2/3]`, Octagonal `10px` Clip)

| Zone | `UnitCcgCard.tsx` (Chassis Stats Only) | `PilotCcgCard.tsx` (AI Brain & Kit Only) |
|---|---|---|
| **Zone A (Frame & Rails)** | Role/weight metallic gradient frame (`Base/Cmd` Amber, `Harv` Emerald, `Heal` Teal, `5W+` Rose, `4W` Purple, `3W` Sky, `2W` Blue, `1W` Slate), glowing side rails, 4 corner rivets | DB-driven Rank metallic frame (`GADM` Rose/Gold, `ADM` Amber, `CPT` Purple, `CDR` Sky, `LT` Emerald, `ENS` Slate) + Faction-colored side energy rails + 4 corner rivets |
| **Zone B (Header Plate)** | Sweeping angled plate: Display Name, `{roleTag} · {W}W`, right `$cost` (or `HQ`). Zero rank/faction medallions. | Auto-fitting pilot name (`AutoFitPilotName` 1–2 lines) + callsign, flanked by circular **Left Faction Medallion** & **Right Metallic `RankSymbolIcon` Medallion** |
| **Zone C (Visual Stage)** | Deep-space backdrop, dashed circular reticle, centered ship sprite | Full-bleed custom backdrop + framed pilot portrait (`object-contain object-bottom`) |
| **Lower-Left Stack** | Micro badges (`CUR`, `*`, `FLG`/`HQ`, `CMD`, `HRV`, `OFF`) | `★ Match`, `slottedLabel` (`B1·S2`), owned count (`xN`) |
| **Zone D (Bottom-Right Smoked Telemetry)** | `74–79%` width chamfered panel: Shield / Hull / DPS (or Bank HP), traits (`ARM`, `PEN`, `SH/s`, `HEAL`), Speed + Cargo/Range | `71–73%` width chamfered panel: Preferred Hull · Placement · AUX, `DOCTRINE:`, `SKILL: (CD)`, up to 2 `[CATEGORY]` Perks + modifier summaries |

### 5.4 Pilot Enlistment, Evolution & Legacy Roster Modals
- **`PilotEnlistmentModal` (`sm:max-w-5xl max-h-[86vh]`):** Bay-targeted pilot picker with `"Revert to Drone"` button, search, Rank filter chips (auto-filters `Admiral Tier` on Command Ships), optional `Owned` switch, and 2/3/4-col grid of compact `<PilotCcgCard>`s sorted by legal → affinity → rank → name (illegal/unowned cards display bottom rose `disabledReason` banner).
- **`PilotInspectEvoModal` (`sm:max-w-5xl max-h-[90vh]`):** Header with T1/T2/T3 & pack counts; 3 stacked sections: (1) Campaign Requisition Packs opener strip + pulled pilot chips, (2) Horizontal **Linear Evolution Tree** (`root → ... → apex` clickable node cards connected by dupe + T1/T2/T3 cost arrows), (3) 12-col Inspected Pilot breakdown (left full-scale `PilotCcgCard`, center Kit Breakdown of Doctrines/Skills/Perks/AUX, right **Permanent Evolution** card + **Dismantle Excess Duplicates** card).
- **`PilotFleetDockPanel` (Legacy Full-Dialog 40-Pilot View, `sm:max-w-6xl h-[88vh]`):** Alternative battalion-tabbed 4×5 pilot-slot dialog with sibling Pilot Selector dialog and nested `PilotInspectEvoModal`.

---

## 6. Requisition Storefront & Encrypted Fleet Comms

### 6.1 Requisition Storefront (`StorefrontView.tsx`)
Full-bleed over `MenuSpaceBackdrop`, submode `"Requisition Store"`. All prices use integer cents (`formatSpaceBucks`: `12.50 SB`; `formatUsdCents`: `$9.99`).
- **Sticky Command Bar:** Left: Back button, `"Fleet Requisition Store"`, 1:1 Space Bucks subtitle. Right: Amber Space Bucks Balance + `"+ Top Up"` pill (opens Wallet Modal), `"Orders"` button, primary `"Cart (N)"` button.
- **Sticky Filter & Search Bar:** Left 3 chamfered filter tabs (`All Drops`, `Card Packs`, `Pilots`); Right debounced (`280ms`) search input + Refresh icon button.
- **Scrollable Catalog (`max-w-7xl`):**
  - **Featured Hero Slot** (shown when unfiltered & not searching): Full-width horizontal amber bulkhead `TacticalFrame` with `w-52 h-40` artwork well, `"Featured Fleet Drop"` eyebrow, title, price pill, description, pack odds pills, `"Add to Cart"` & `"Buy Now"`.
  - **Catalog Grid (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4`):** Telemetry cards (`cyan` for packs, `magenta` for pilots) with `h-36` artwork well, top-left type badge, top-right `Owned: N` emerald badge, title, pilot rank/callsign sub-row, amber price + stock readout, 2-line description, pack pull/guarantee pills, and `"Add to Cart"` / `"Buy Now"` row. Includes 6-card pulse loading skeleton, empty state, and cursor-based `"Load More Listings"` footer.
- **3 Store Dialogs (`TacticalFrame variant="bulkhead" chamfer="lg"`):**
  1. **Cart & Checkout (`sm:max-w-lg`, cyan):** Handles 3 states — Post-Checkout emerald confirmation (with `"Open Barracks Inventory"` CTA), Empty Cart, or Active Cart (`max-h-60` item list with qty `- / +` steppers & remove `Trash2`, uppercase Promo Code input + `"Apply"`, totals `TelemetryWell` showing subtotal/discount/total/balance, `"Clear Cart"`, and `"Get Space Bucks"` [if insufficient funds] or `"Purchase with Space Bucks"`).
  2. **Space Bucks Wallet & Top-Up (`sm:max-w-xl`, amber):** 2-col Real-Money Bundles grid with `Stripe Ready` / `Admin Mint Only` status badge, total SB + bonus readout, USD purchase buttons, and `max-h-44` **Immutable Ledger Activity** history (note/reason, timestamp, emerald `+` / rose `-` delta, resulting balance).
  3. **Order History (`sm:max-w-lg`, cyan):** `max-h-80` archive of fulfilled orders with order ID, status badge, promo snapshot, itemized quantities, and amber Total Paid.

### 6.2 Encrypted Fleet Comms (`E2EECommsView.tsx`)
Full-bleed over `MenuSpaceBackdrop`, submode `"Encrypted Comms"`. Zero-plaintext ECDH P-256 + HKDF-SHA256 + AES-256-GCM.
- **Top Comms Bar:** Left: Back button, emerald `Lock` + `"Encrypted Fleet Comms"`, crypto protocol subtitle. Right: `Live Uplink` (emerald) / `Connecting...` (amber) WS badge + `Key v{N}` cyan badge.
- **Pre-Messaging Vault Gates:**
  - `loading`: Centered `"Initializing Local WebCrypto Key Vault..."`.
  - `needs_setup` / `needs_unlock`: Centered `max-w-md` emerald bulkhead card with explanation `TelemetryWell`, error banner, Recovery Passphrase/PIN input (+ Confirm input in setup), primary `"Generate Keys & Backup"` / `"Unlock Full Message History"` CTA, and `"Forgot Recovery Passphrase?"` epoch-reset link.
- **Ready State — 12-Column Split Pane (`grid-cols-1 md:grid-cols-12 flex-1 min-h-0`):**
  - **Left Pane (`md:col-span-4 lg:col-span-3`) — Inbox & Directory:** Sticky search bar (`"Find commander to message..."`) + Refresh button; scrollable list toggling between **Directory Search Results** (username, rank, `E2EE Ready` / `Not Enrolled` badge) and **Inbox Threads** (chamfered buttons with active cyan highlight, peer username, cyan unread count pill, `HH:MM` timestamp, and locally decrypted preview).
  - **Right Pane (`md:col-span-8 lg:col-span-9`) — Active Thread:**
    - Empty state when no peer selected.
    - Sticky Peer Header: Peer username, rank badge, emerald `E2EE Active (Peer Key vN)` or amber `Recipient not enrolled` status, and `"Safety Number"` button.
    - Messages `ScrollArea` (`max-w-4xl`): `"Load Older Messages"` pagination button, right-aligned cyan bubbles (`mine`) vs left-aligned dark bubbles (`peer`) vs italic previous-key-epoch fallback bubbles, timestamps, single/double-check read receipts (`Check`/`CheckCheck`), and pulsing `"{peer} is typing..."` indicator.
    - Sticky Bottom Composer: Text input (disabled if peer unenrolled; emits live typing WS events) + primary `"Send"` button.
- **Safety Number Verification Dialog (`sm:max-w-md`, emerald):** 3×4 grid of 12 monospace verification blocks for out-of-band MITM verification.

---

## 7. Campaign Mode (Out-of-Match Screens & Cutscene Stage)

### 7.1 Faction Visual Themes & Backdrops (`factionStyles.ts`)
Five canonical narrative themes drive portrait frames, glow shadows, gradient bars, badges, and dialogue accents:
- **`corsair`** (`#34d399` emerald), **`iun`** (`#38bdf8` sky), **`voss`** (`#f97316` orange), **`cloud`** (`#a855f7` purple), **`vesper`** (`#fbbf24` amber).
- Five preset CSS nebula backdrops: `nebula_cyan`, `nebula_amber`, `nebula_violet`, `nebula_gold`, `nebula_crimson`.

### 7.2 Campaign Mission Select & Lifecycle Overlays (`CampaignModeView.tsx`)
Progression state machine: `mission-select` → (`pre-cutscene`) → `curated-loadout` → `live-match` *(excluded)* → (`post-cutscene`) → `unlock-card`.
- **Mission Select Screen:**
  - `MenuSpaceBackdrop (cyan)` + 3-point radial plasma wash.
  - Sticky `h-11` bulkhead sub-bar: `Crown` + Campaign Title + description (`md+`), right `Cleared X / Y` (emerald) and `Unlocks N` (amber) telemetry wells.
  - Scrollable vertical list (`max-w-6xl`) of horizontal Mission Cards (`TacticalFrame`, `emerald` completed / `cyan` unlocked / `opacity-55` locked, left `factionColor` enemy bar):
    - Left: `OP-0{N}` pill, `Completed` / `Locked` badge, map name, `"vs Rank. Name"`, title, briefing text, `"Allowed Hulls: N"` pill, and hover-tooltip amber `"Unlocks: {Hull}"` reward pills.
    - Right: `UnitSpriteShowcase (card)` preview + `"Launch Mission"` / `"Replay Mission"` CTA.
- **Lifecycle Overlays (Syncing/Countdown, Link Interrupted, Defeat, Pause Dialog):** Centered bulkhead frames matching Arena styling; Pause dialog includes `Match Dialogue` switch + `Resume Combat`, `Abort & Refit Loadout`, `Return to Campaign Map`.

### 7.3 Curated 4×5 Loadout Screen (`CuratedLoadoutOverlay.tsx`)
- **Sticky Bulkhead Header:** Eyebrow `"OP-0{N} · Curated 4×5 Fleet Loadout"` + mission title; Right: `"Auto-Fill Recommended"`, `"Back"`, and primary `"Deploy to Sector"` CTA (disabled if 0 squads or invalid pilots).
- **12-Column Scrollable Grid (`max-w-7xl`):**
  - **Left (`lg:col-span-7`):** Editable `<FleetDockCard />` locked to `allowedUnits` with pilot enlistment integration and `"{N} Authorized Hull(s)"` emerald badge.
  - **Right (`lg:col-span-5`):**
    1. **Authorized Mission Hulls Card (emerald):** 2-col grid of hover-tooltip unit tiles (sprite, name, weight pill, `HARV` pill, `$cost`).
    2. **Restricted / Future Unlocks Card:** Wrapping chips highlighting mission rewards (amber `Star`) vs future locked hulls (muted `Lock`), both with telemetry tooltips.

### 7.4 Post-Victory Mission Unlock Card (`MissionUnlockCard.tsx`, `z-[70]`)
Centered `max-w-2xl` amber bulkhead microgrid modal:
- **Victory Header:** Emerald `"OP-0{N} Cleared"` pill, `3xl/4xl` mission title, 3 score telemetry wells (`Time`, `K / L`, `Harvested $`).
- **Reward Blueprints Grid (`sm:grid-cols-2`):** Amber wells showing `56×56px` corner-bracketed sprite bay + display name + weight/role/cost + `SHD / HULL / SPD` stats (`"Saved to PostgreSQL Roster"`).
- **Footer:** `"Campaign Map"` (ghost) + primary `"Next: OP-0{N+1}"` or `"Open Beta Campaign Complete!"`.

### 7.5 Full-Stage Cutscene Overlay (`FullStageCutsceneOverlay.tsx`, `z-[80]`)
Fullscreen VN-style narrative stage (`Space`/`Enter` advances, `Escape` skips, clicking stage advances; hides `GlobalNavHeader`):
- **Layers:** Preset nebula or custom backdrop image + dark vignette + horizontal scanline texture.
- **Top Bar:** Optional amber studio preview badge, `"Tactical Transmission · Beat X / Y"`, cutscene title; Right: (studio preview only) Prev/Next Beat + `"Sprite Framing"` dock toggle; Audio Mute toggle; `"Skip [ESC]"` chamfer button.
- **Floating Studio Sprite Framing Dock (`z-[90]`, `w-72`, studio preview only):** `Left`/`Right` side toggle, `Scale`/`X`/`Y` sliders, `Flip Horizontal` switch, `Bust`/`3/4`/`Close`/`Reset` presets.
- **Center 2-Column Portrait Stage (`max-w-5xl`):** Left & Right `aspect-[5/6]` faction-framed portrait cards. Active speaker scales `105%` with faction glow & `-translate-y-2`; listener dims (`55%` opacity, `50%` brightness, `95%` scale). Supports brief `screenShake`.
- **Bottom Bulkhead Dialogue Box (`max-w-5xl`):** Left faction stripe, speaker name + faction badge + optional `"Subspace Comms"` pill, segmented beat progress bars, `58 chars/sec` typewriter text with cyan cursor, audio status readout, and `[SPACE] Next Beat / Continue`.

---

## 8. Universal Map Builder (Non-Match Interactive Viewports)

### 8.1 Root Shell (`UniversalMapBuilder.tsx`)
Full-bleed `h-full w-full flex flex-col overflow-hidden` with a `h-10` top 2-tab bar:
- Left: `Orbit` + `"Universal Map Builder"`.
- Center: Base UI `<Tabs>`: **`1. Object Blueprints`** (amber active) | **`2. Map Composer`** (cyan active + map count badge).
- Right: `"PGSQL · env_blueprints & map_env_placements"`.
- Intercepts tab switching with an **Unsaved Studio Changes** guard dialog if active studio has unsaved edits.

### 8.2 Tab 1: Object Blueprints Studio (`BlueprintStudioView.tsx` + `BlueprintCanvas.tsx`)
Opens immediately into a live interactive canvas with two `FloatingWindow` inspectors open by default (top-left **Components**, top-right **Map Object Properties**) and a third collapsible window (bottom-left **Orbiting Moons**, for moon-capable archetypes).
- **Top Toolbar:**
  - Left: Amber `+ New Celestial Blueprint`, `Load (N)` (`BlueprintLibraryModal`), active blueprint color dot + name + archetype badge + part/node/bounding-radius readout, `Save[*]` button.
  - Right: `+ Add Component`, floating window toggles (`Properties`, `Components`, conditional `Moons (N)`), Zoom strip (`-` / `100%` reset / `+`, `20–250%`), visual simulation toggles (`Scale Ghost`, `1W/2W Gaps`, `Test Shot` raycaster, `Preview` live motion).
- **Full-Bleed Interactive `<canvas>` Viewport:**
  - `#060a12` infinite pan-aware 50px/100px grid with cyan origin axes.
  - Renders 3 ship scale ghosts (`1W Viper`, `3W Cruiser`, `5W Flagship`), gravity/repulsion dashed field rings, bounding wrap circle, procedural polygon rocks/gas/nebula/rift components with inner resource-node cores, 1W/2W passable corridor gap measurements (`>=48px` green vs `<48px` rose), revolving orbiting moons, and click-drag `Test Shot` projectile raycasts (`BLOCKED`/`REFRACTED`/`CLEAR`).
  - Interactions: Left-click component to select/drag; left-click empty space to spawn & drag brush component; right-click or `Delete` to remove; mouse wheel over component resizes radius (`±4px`), over empty space zooms; `Space`+drag or middle-drag pans. Bottom-left contextual hint bar.
- **Floating Window 1 — `ComponentsModal` (`w-[340px]`):** Placement brush selector (11 kinds) + `+ Add`, active components dropdown, and Selected Component Inspector (type, OKLCH `ColorSwatchPicker`, `Offset X/Y`, `Radius`, `Resource Node` switch → tier & pinned DB resource with preview card & archetype mismatch warning, pinned footer `Delete Component`).
- **Floating Window 2 — `MapObjectPropertiesModal` (`w-[340px]`):** Identity (name, 9 celestial archetypes), Motion & Scale (mode, scale/speed min-max, spin, wraps), Physics/Cover/Stealth (projectile behavior, refraction, gravity/repulsion strength & radius, drag, passable weight, Stealth Lock-Break toggle, 4 Field-Immune unit chips), feedback banners, and pinned footer (`Save` / `Save Copy`, admin `Add/Remove Main Roster`, `Delete`).
- **Floating Window 3 — Orbiting Moons (`w-80`):** Attach/detach moon blueprints with `Orbit R`, `Speed`, `Scale` inputs.
- **Modal — `BlueprintLibraryModal` (`sm:max-w-4xl h-[78vh]`):** Search, Scope filters (`All/Roster/Private|Mine`), 9 Archetype filter chips, 1/2/3-col card grid with stats (`parts · nodes · moons · R`) and `Open`/`Copy`/Roster/`Delete` actions.

### 8.3 Tab 2: Map Composer Studio (`MapComposerView.tsx` + `MapComposerCanvas.tsx`)
Opens immediately into a live Arena map locked to authoritative SPA dimensions (`3200×1800` default) with top-left **Map Objects** and top-right **Map Properties** floating windows open.
- **Top Toolbar:**
  - Left: Cyan `+ New Map`, `Load (N)` (`MapLibraryModal`), map name + `ARENA` badge + ID/DRAFT + dimensions & placed count, `Save[*]`.
  - Right: `+ Add Object`, window toggles (`Map Properties`, `Map Objects`), Zoom strip (`Fit` / `50–600%`), `Preview Orbits & Drift` toggle.
- **Full-Bleed Interactive Arena `<canvas>` Viewport:**
  - Framed `arenaW × arenaH` sector with 200px grid, center crosshair, amber arena border, fallback 4-corner seat safe-zones (when 0 command bases placed), production `envRenderer` layers, seat-colored Command Base offload rings (max 4 bases enforced), orbital parent rings, selection/hover gizmos, and live RAF orbit/drift/spin preview.
  - Interactions: Drag root objects to reposition; drag orbital children to adjust orbit radius/angle live; click empty arena to place brush; right-click/`Delete` removes; wheel over object scales (`0.2×–4.0×`), over empty space zooms; `Space`/middle-drag pans.
- **Floating Window 1 — `MapObjectsModal` (`w-[340px]`):** Brush blueprint selector + `+ Add`, Placed Objects synced selector, Selected Placement Inspector (`Pos X/Y`, conditional `Assigned Commander Seat S1–S4` with auto-swap for command bases, `Scale`, `Angle`, `Drift Vel X/Y`, `Orbital Moon Link` parent + `Orbit R/Spd`, pinned `Remove Object`).
- **Floating Window 2 — `MapPropertiesModal` (`w-[330px]`):** Map type readout, Arena Name, Tactical Description, Locked SPA Dimensions card, banners, pinned footer (`Save`/`Save Copy`, admin Roster toggle, `Delete`).
- **Modal — `MapLibraryModal` (`sm:max-w-4xl h-[76vh]`):** Search, Scope filter (`All/Roster/Private|Mine`), 1/2/3-col map cards with base count, dimensions, object count, description, and `Open`/Roster/`Delete`.

---

## 9. Admin & Authoring Dashboards

All Admin studios are compile-time tree-shaken behind `__ENABLE_ADMIN_TOOLS__` and role-gated at runtime (`house_admin`/`super_admin` for SPA Admin & Campaign Studio; `super_admin` exclusively for Accounts Admin).

### 9A. SPA Admin Dashboard (`SPAAdminDashboard.tsx` + `AdminNavDrawer.tsx`)

#### Shell & Navigation Chrome
- **Top Sticky Bulkhead Bar (`AdminTopNavBar`):** Left: chamfered `"Menu"` toggle button + clickable up-to-3-level Breadcrumb Trail (`Section > Sub-Section > Leaf`). Right: `Active: {ruleset}` emerald well (`xl+`), `"Search Config [Ctrl+K]"` button (`VariableInfoModal`), `"Field Manual"` button, `"Refresh"` button.
- **Left Slide-Over Drawer (`AdminNavDrawer`, `z-50`, `300–324px` wide):** Collapsible tree organizing all 14+ authoring workspaces:
  1. `Rulesets & Tuning` → **Global Rulesets**, **Game Modes**
  2. **Resources**
  3. **Units Roster**
  4. **Map Spawn Pools**
  5. `Lore, Pilots & AI` → **AI Naval Commanders**, **Pilot Library & Creator** (`Pilot Studio`, `Evo Trees`, `Requisition Packs`, `Ranks & Catalogs`), **Canon Lore Hierarchy**
  6. `Media Library` *(cyan accent)* → **Music (BGM)**, **Sound Effects**, **Voice Clips**, **Portraits**, **Backdrops**
  7. **Storefront & Promos**
  - Drawer footer: `"Search All Config [Ctrl+K]"` + `"Field Manual Preview"`.

#### SPA Admin Workspace Panels
1. **Global Rulesets (`SPAAdminDashboard`):** Scrollable stacked telemetry cards: (0) Profile selector, name, Set Active, Save, Delete, Clone bar; (1) Core Deployment, Pacing & Cargo Laws (5-col numeric grid); (2) Rematch Loop, Default Map & Default Arena BGM (with inline Play/Stop preview + `MediaPickerModal`); (3) 6-col JSONB Simulation/Support/Cryo/AI Scaling tuning grid + `"Reset Tuning to Defaults"`. Every field carries `?` `ConfigHelpTrigger` and `Ctrl+K` scroll-highlight targeting.
2. **Game Modes (`SPAGameModesEditor`):** Top horizontal mode tab strip (`CORE`/`OFF` badges + `+ New Mode`); 5 stacked sections: Identity & accent color, 2-col Win Conditions & Spawn/Resource Holder switches, 5-col Economy/Timer/Base-Defense/Raid grid, Map Compatibility (requires bases, min–max seats, clickable map chips), and Lobby Vignette designer (scene select + up to 6 clickable unit sprite chips).
3. **Units Roster (`SpacePiratesArenaUnitsEditor` + `UnitSizeScaleModal`):**
   - **Viewport-Locked Master-Detail Split** (no outer page scroll; `Ctrl+S` saves selected unit):
     - **Left Rail (`380–420px`):** Add Hull template selector, search input, 4 role filter pills (`All`, `Combat`, `Harvesters`, `Disabled`), scrollable 2-col grid of compact `<UnitCcgCard>`s (with inline Enable `Switch` & Delete footer on non-base units).
     - **Right Unified Inspector:**
       - Sticky Header: Sprite + name + weight/base/dirty badges + `"Map Scale ({px}px)"`, `"Compare"` unit diff dropdown, `"Discard"`, `"Save (Ctrl+S)"`.
       - 4-Col Live Derived KPI Strip: `Effective HP`, `Burst/Sustained DPS`, `Economy Efficiency`, and visual layered `Range Envelope` bar (`SNS`/`VIS`/`WPN`/`OPT` with `WPN > SNS` warning).
       - 6 Subsystem Tabs (amber dot on dirty tabs): `Identity & AI` (includes 4-bar Combat Profile Index), `Vitals & Armor` (or Bank-Health notice for stationary bases + JSONB mask), `Weapons & Thermal` (incl. conditional Cryo AoE & JSONB payload), `Flight & Handling`, `Sensors & Stealth`, `Logistics & Bays` (9 bay/deploy flags + JSONB masks). Every field has dirty amber border, delta badge, per-field Undo, and `?` help trigger.
   - **`UnitSizeScaleModal` (`sm:max-w-[820px]`):** Interactive 2D Arena map canvas (`h-[360–410px]`) rendering real map placements, seat bases, compare unit, and draggable/resizable active unit (drag hull to test corridors, drag right edge or wheel to resize, zoom 1.0×–3.5×, hitbox toggle) + slider/px strip + `"Apply to Draft"` / `"Apply & Save"`.
4. **Resources (`SpacePiratesArenaResourcesEditor`):** Wire slot counter (`N/255`), collapsible emerald `"Create New Resource"` panel, and stacked resource cards (OKLCH swatch, slug/name, rarity tier/rank, `$/Unit`, `Yield/s`, `Max Cargo`, `Spawn Wt`, `Required Harvester`, toggleable Allowed Celestial Archetypes pills, and right-side `MinioAssetUploadSlot` icon uploader).
5. **Map Spawn Pools (`SpacePiratesArenaMapPoolPanel`):** Top Arena Map selector + `Max Floaters`/`Spawn Interval` save bar; Add Blueprint bar; stacked per-map pool rows showing live calculated spawn-share `%`, inline auto-saving `Wt`, `Max`, `Scale`, `SpdMin/Max`, `Wraps`, `On/Off` switch, and remove button.
6. **AI Naval Commanders (`SpacePiratesArenaLoreAIEditor` + `CommanderNarrativeSection`):**
   - Commander selector bar (`+ New` / existing, Enable switch, Delete, Save).
   - 4 stacked authoring blocks:
     1. Identity, Lore Bio, and `PortraitUploadFrame` + scale/X/Y/flip framing sliders.
     2. Embedded **`CommanderNarrativeSection`** (2 tabs: `Expressions & Framing` with 4-col sprite grid + interactive dual `Comms-HUD` vs `Full-Stage` framing previewer; `Telemetry Barks` with 6 semantic trigger cards, inline bark editor, radio audio audition, and live non-blocking `CommsHudOverlay` tester).
     3. **AI Strategic Deploy Profile** (tempo, opening style, rotation, cadence, thresholds, 4 role-to-squad bindings, 6-step Opening Build Sequence queue) + **Flagship Battle Nav Triggers** (archetype presets + EVADE/SUPPORT/ADVANCE trigger grids).
     4. Embedded editable **`FleetDockCard`** with `"Auto-Fill Pilots"` & `"Clear Pilots"`, per-squad `WT`/`CD` inputs, and `PilotEnlistmentModal`.
7. **Pilot Library & Creator (`SPAPilotCreatorPanel` + `SPAPilotPacksEditor` + `UnitStatModifiersEditor`):**
   - **Pilot Studio (4:8 Master-Detail):** Left searchable/filterable 2-col `PilotCcgCard` library + bottom `"Quick 5-Rank Squad + Evo Tree Generator"`; Right sticky action bar (`Expand/Collapse`, `Grant +1 to Me`, `Delete`, `Save`), always-expanded Live `PilotCcgCard` Preview + dual `MinioAssetUploadSlot`s + framing sliders + frame/rail OKLCH overrides, followed by 6 collapsible cards (Identity, Combat Role & Command Auxiliaries, Comms/Availability, Rank-Filtered Doctrines, Skills, Perks).
   - **Evo Trees:** Edge creator form (blocks `grand_admiral` targets) + horizontal visual chains of linked pilot cards with cost arrows.
   - **Requisition Packs (`SPAPilotPacksEditor`):** 4:8 split managing `Curated`/`Weighted Random`/`Hybrid` packs, curated pilot picker, guaranteed rank floor, 6-col drop-weight % table, bonus T1–T3 resources, USD/SB cents price, shop visibility, plus bottom 3-col **Duplicate Dismantle Yields** per rank.
   - **Ranks & Catalogs:** 4-mode toggle (`ranks`, `doctrines`, `skills`, `perks`), each 5:7 list-detail split; Skills & Perks embed **`UnitStatModifiersEditor`** (up to 16 typed DB modifiers with category filter chips, boolean/enum/numeric `%`/`+/-`/`=` editors, and live buff/debuff chips).
8. **Canon Lore Hierarchy (`SpacePiratesArenaLoreHierarchyPanel`):** 2×2 grid of self-contained CRUD panels (`Planets`, `Nations` [with `MinioAssetUploadSlot` faction crest], `Navies`, `Naval Ranks` [with `RankSymbolIcon` picker]).
9. **Storefront & Promos (`SPAStorefrontAdminPanel`):** 3 sub-tabs — `Listings` (5:7 split with featured pinning, Space Bucks price, stock limit, artwork uploader), `Promos` (5:7 split with code, `% OFF`, max uses, expiry, active toggle), and `Orders` (read-only 60-order audit log).
10. **Media Library (`SPAMediaLibraryPanel`):** Category-scoped browser (`music`, `sfx`, `voice`, `portrait`, `backdrop`) with debounced search, transcoding spec telemetry bar, collapsible `AssetDropzone`, `409` reference-conflict force-delete guard, streaming audio list with live scrubber (plus **SFX cue-binding chips & dropdown** for `sfx`), and 2–5 col thumbnail card grid for images.

---

### 9B. Campaign Builder Studio (`CampaignBuilderStudio.tsx`)
Role-gated (`house_admin`/`super_admin`), backed by `MenuSpaceBackdrop (amber)`, with a top 4-tab switcher bar + `Refresh` button over a `max-w-7xl` scrollable viewport:
1. **`1. Cast & Audio Browser` (`CastAudioBrowserPanel`, 4:8 split):** Left scrollable narrative cast roster (`+ New`); Right stacked Character Form, Expression Sprites grid + interactive `Comms-HUD` vs `Full-Stage` framing editor + compact portrait `AssetDropzone`, and Voice & Audio Registry with `Clean` vs `Radio` squelch audition buttons + voice `AssetDropzone`.
2. **`2. Cutscene Sequencer` (`CutsceneSequencerPanel`, 3:9 split):** Left cutscene list; Right Metadata card (with `"Live Preview"` launching WYSIWYG `FullStageCutsceneOverlay` directly from beat 0 or any specific beat via `"Frame Beat"`, backdrop/music pickers) + stacked **Ordered Dialogue Beat Cards** (`Left/Right Speaks` toggle, flip toggles, move up/down, dual character/expression selectors, dialogue textarea, voice path + audition, raw Stage Cue JSON + backdrop override).
3. **`3. Telemetry Trigger Matrix` (`TelemetryTriggerMatrixPanel`):** 6-card semantic trigger selector grid (`first_5w_deployed`, `harvester_wiped`, `flagship_hull_critical`, `quadrant_shield_broken`, `docking_under_fire`, `match_timer_milestone`) above filtered Bark Pool list, inline Bark Editor, radio audio audition, and live `CommsHudOverlay` preview tester.
4. **`4. Mission Assembler` (`MissionAssemblerPanel`, 4:8 split):** Left campaign selector, `Open Beta Active` switch, ordered mission cards; Right Mission Configuration (with `"Launch Test Mission ->"` jumping straight into live `CampaignModeView`), 2-col `Allowed Loadout Hulls` vs `Victory Reward Unlocks` toggle chips, and `Mission Overrides JSON` editor.
- **Shared Authoring Media Modals:**
  - **`MediaPickerModal` (`sm:max-w-5xl max-h-[88vh]`):** 4-category tabs (`Backdrops`, `Portraits`, `Voice Clips`, `Music`), search, collapsible `AssetDropzone`, `409` reference-conflict guard, 2–4 col image grid, and Range-scrubbable streaming audio list.
  - **`AssetDropzone`:** Multi-file drag-and-drop/browse uploader (standard & compact modes) with optional label/tags, `Auto-WebP` client optimization toggle with byte-savings readout, and per-file progress queue.

---

### 9C. Accounts Admin Dashboard (`AccountsAdminDashboard.tsx`, `super_admin` Only)
Backed by `MenuSpaceBackdrop (amber)` with top workbench bar (`Bridge`, `Mint Account`, `Password Schema`, `Poll 10s` switch, `Space Bucks Bundles`, `Refresh`):
- **Body (`max-w-7xl`):**
  - 4-Col KPI Strip (`Registered Accounts`, `Online in Arena Now`, `Active / Dev Testers`, `Admin Accounts`).
  - Dismissible **One-Time Generated Credential Reveal Card** (emerald, copies password or login pair after mint/rotation).
  - Role Authorization Legend bar + Active Password Schema sample preview.
  - Search + `Role` + `Status` filter bar.
  - **8-Column Accounts Data Table:** `ID`, `Commander` (+ `YOU` + private notes), `Naval Rank`, `Live Presence` (phase + room ID), inline `Role` select (locked for self/super_admin), inline `Status` switch (triggers Suspend dialog), `Last Login` + `PW` rotation timestamp, and 4 Action buttons: **Space Bucks (`{bal}`)**, **Pilots & Packs**, **Edit**, **Password**.
- **Built-in & Child Modals (8 Total):**
  - `Mint New Account`, `Edit Account Credentials`, `Rotate Password`, `Password Schema Configurator` (length, grouping, prefix, char classes, custom pattern + live preview), `Suspend Account Confirmation`.
  - **`AccountSpaceBucksModal` (`sm:max-w-lg`, amber):** Amount (converted to integer cents), reason/note, `+ Mint / Grant` vs `- Debit` buttons, and `max-h-52` Immutable Ledger History.
  - **`SpaceBucksBundlesModal` (`sm:max-w-xl`, amber):** Stripe Live/Unconfigured badge, 4-col upsert form (enforces strict 1:1 `spaceBucksCents === usdCents`), and existing bundle list with delete.
  - **`AccountPilotInventoryModal` (`sm:max-w-3xl max-h-[88vh]`, cyan):** Summary header + 3 tabs: `Packs` (`-1`/`+1`/`+5`), `Pilots` (`Grant All Enabled Pilots` bulk CTA, search/rank/owned filters, `-1`/`+1`/`+5`), and `Crafting Stock` (T1/T2/T3 current balances + signed delta inputs).

---

## 10. Global Parity Matrix, Constraints & Current Visual Inconsistencies to Unify

### 10.1 Hard Engineering & Parity Constraints for the Redesign
1. **Zero Data Hardcoding:** Every stat, currency value, balance, unit, pilot, map, ruleset, and mode shown in mockups must accommodate dynamic PostgreSQL data (including empty, loading, error, and large-count scrollable states).
2. **Integer Cents Currency Display:** Space Bucks (`X.XX SB`) and USD (`$X.XX`) always show 2 decimal places (`tabular-nums`).
3. **Portal Z-Index Discipline:** All dropdowns, tooltips, popovers, color pickers, and dialogs must render cleanly above WebGL/2D canvases (`UnitWebGLInspect`, `BlueprintCanvas`, `MapComposerCanvas`, `MenuSpaceBackdrop`).
4. **Hotkey & Input Isolation:** Keyboard shortcuts (`1–4`, `Shift`, `Space`, `Delete`, `Ctrl+K`, `Ctrl+S`, `Escape`) must never fire while typing in inputs or while a modal dialog is open.
5. **Zero-Backdrop-Filter Performance Budget:** Avoid heavy CSS `backdrop-filter: blur()` on persistent cards/overlays sitting above live canvases (WebKitGTK performance constraint); use opaque/gradient tactical bulkheads or smoked alpha fills instead.
6. **Zero-Layout-Shift Invariants:** Battalion I ↔ II switching in `FleetDockCard`, validation pills in `ArenaLobbyView`, and dirty indicators in `SpacePiratesArenaUnitsEditor` must preserve exact bounding geometry without reflow jumps.
7. **Build-Flag & Role Parity:** The redesigned layout must look complete and balanced for **all 4 account tiers** (`player`, `dev_tester`, `house_admin`, `super_admin`) and both **Player Builds** (`__ENABLE_ADMIN_TOOLS__=false`, hiding Admin/Studio cards & Server Picker) and **Admin Builds** (`__ENABLE_ADMIN_TOOLS__=true`).

### 10.2 Current Visual Inconsistencies to Unify in the New Global Design
The browser redesign model should explicitly resolve these accumulated inconsistencies to achieve **true global parity**:
1. **Corner Geometry Split:** Core player screens (`MainMenu`, `ArenaLobbyView`, `StorefrontView`, `E2EECommsView`, `CampaignModeView`, `GlobalNavHeader`) use 45° chamfered `TacticalFrame` + `ChamferButton`, whereas several newer/legacy modals and sub-views (`PilotEnlistmentModal`, `PilotInspectEvoModal`, `PilotFleetDockPanel`, `AccountPilotInventoryModal`, `BarracksView` top strip, `LoginScreen`, `UniversalMapBuilder` buttons) mix `rounded-lg`, `rounded-md`, and sharp `rounded-none` `slate-950` styles. **Goal:** Establish one unified corner/bevel/frame language across every screen, drawer, modal, and button.
2. **Select / Dropdown Fragmentation:** Currently 4 different dropdown implementations coexist (`MapBuilderSelect`, `CampaignSelect`, `SharpSelect`/`SharpUnitSelect`/`SharpPoolSelect`/`SharpLoreSelect`, and raw native `<select>` elements in `BarracksView`, `UnitStatModifiersEditor`, `SPAPilotCreatorPanel`, `SPAMediaLibraryPanel`). **Goal:** Standardize on one cohesive styled select component supporting optional color dots, status badges, and right-aligned tabular metadata.
3. **Sub-Header Bar Height & Density Drift:** Sub-bars vary across screens (`h-10` in Lobby/Dev Settings/Map Builder, `h-11` in Campaign, `py-3` variable-height bars in Store/Comms/Admin/Accounts). **Goal:** Define a single canonical **Secondary Workbench Bar** specification (fixed height, consistent left breadcrumb/back slot, center mode/tab slot, right telemetry/action slot).
4. **Undefined CSS Variable Bug (`--spa-bg-void`, `--spa-bg-surface`, `--spa-bg-well`, `--spa-border-subtle`):** `UniversalMapBuilder`, `CampaignBuilderStudio`, `LoadingIndicator`, and `ColorStudioPopover` reference `--spa-bg-void` / `--spa-bg-surface` / `--spa-bg-well` / `--spa-border-subtle` / `--spa-border-strong`, while `spa-tactical.css` defines `--spa-bg-obsidian` / `--spa-surface-bulkhead` / `--spa-surface-well` / `--spa-border-dim` / `--spa-border-bright`. **Goal:** Consolidate into one single canonical token dictionary with zero orphaned variables.
5. **Backdrop Blur Leakage:** `LoginScreen`, `StorefrontView` top bar, `E2EECommsView` top bar, and legacy `.glass-panel` classes still apply `backdrop-blur-*`, whereas `spa-tactical.css` prohibits `backdrop-filter` for WebKitGTK parity. **Goal:** Standardize non-blur surface elevation hierarchy (or explicitly gate blur only on static non-canvas screens like `LoginScreen`).
6. **Master-Detail Split Consistency:** `UnitsEditor` uses a viewport-locked split (independent left/right scroll), while `BarracksView`, `SPAPilotCreatorPanel`, `SPAStorefrontAdminPanel`, and `CampaignBuilderStudio` mix outer page scroll with fixed-height inner `ScrollArea`s (`h-[545px]`, `max-h-[600px]`). **Goal:** Standardize all master-detail workbenches onto a clean viewport-locked responsive shell with predictable sticky headers/footers and independent pane scrolling.

### 10.3 Complete Screen & Viewport Parity Checklist

| # | Screen / Studio / Modal | Primary Role / Build Gate | Non-Match Viewport / Canvas | Must Preserve in Redesign |
|---|---|---|---|---|
| 1 | `GlobalNavHeader` + Shell Chrome | All signed-in (dev icons gated) | — | 5 mode tabs, unread/cart badges, SB wallet, BGM popover, Config `?`, Diagnostics, Logout |
| 2 | `LoginScreen` + `ServerEndpointPicker` | Public (Server picker admin-only) | Full-bleed art | Sign In / Register toggle, confirm key, uplink footer |
| 3 | `MainMenu` (Command Bridge) | All signed-in (strips role-gated) | `MenuSpaceBackdrop`, `UnitSpriteShowcase` | Arena hero card + role-gated directory strips + Map Builder quick-jumps |
| 4 | `DeveloperSettingsDashboard` + `DiagnosticsTelemetryPanel` | `dev_tester`, `house_admin`, `super_admin` | `MenuSpaceBackdrop` | Embedded/pop-out 4-tab live telemetry + Graphics/Network/Debug/Sim controls |
| 5 | `ArenaLobbyView` + 5 Lobby Modals | All signed-in (Host controls gated) | `MapPreviewCanvas`, `UnitWebGLInspect` (Hangar) | 2-col Map/Roster + FleetDockCard, Room Browser, Mode/Map/BGM/Hangar pickers, pinned launch footer |
| 6 | Pre/Post-Match Arena Overlays | All signed-in | — | Countdown plate, Victory/Rematch scoreboard + slot/map tweaks, Pause menu, Field Manual |
| 7 | `BarracksView` + `FleetDockCard` + CCG Cards | All signed-in | `MenuSpaceBackdrop` | 5 loadouts, Battalion I/II 4×5 bays, Rapid Docker, Pilot Library/Packs/Shop, Enlistment & Evo modals |
| 8 | `StorefrontView` + Cart/Wallet/Orders | All signed-in | `MenuSpaceBackdrop` | Featured hero + 3-col catalog, promo codes, 1:1 SB checkout, Stripe/Admin wallet & ledger |
| 9 | `E2EECommsView` + Safety Number Modal | All signed-in | `MenuSpaceBackdrop` | Vault setup/unlock gate, 12-col directory/inbox + encrypted thread, live typing/receipts, MITM modal |
| 10 | `CampaignModeView` + `CuratedLoadoutOverlay` + `MissionUnlockCard` + `FullStageCutsceneOverlay` | All signed-in | `MenuSpaceBackdrop`, VN Cutscene Stage | Mission cards w/ reward tooltips, restricted 4×5 loadout, victory blueprint unlock card, dual-portrait cutscene + studio framing dock |
| 11 | `UniversalMapBuilder` (Blueprints + Composer) | All signed-in (Roster publish admin-only) | `BlueprintCanvas`, `MapComposerCanvas` | 2-tab shell, full-bleed canvases, draggable `FloatingWindow` inspectors, libraries, live motion & raycast |
| 12 | `SPAAdminDashboard` + `AdminNavDrawer` (14 workspaces) | `__ENABLE_ADMIN_TOOLS__ && house_admin` | `UnitSizeScaleModal` canvas, `MenuSpaceBackdrop` | Slide-over nav tree, Rulesets, Game Modes, Units split + scale modal, Resources, Map Pools, AI Commanders + Barks, Pilot Studio/Evo/Packs/Catalogs + Stat Modifiers, Lore, Storefront Admin, Media Library |
| 13 | `CampaignBuilderStudio` (4 studios) + Media Modals | `__ENABLE_ADMIN_TOOLS__ && house_admin` | Cutscene live preview, `MenuSpaceBackdrop` | Cast & Audio, Cutscene Sequencer w/ live framing, Telemetry Trigger Matrix w/ live HUD test, Mission Assembler, `MediaPickerModal`, `AssetDropzone` |
| 14 | `AccountsAdminDashboard` + 8 Modals | `__ENABLE_ADMIN_TOOLS__ && super_admin` | `MenuSpaceBackdrop` | 4 KPIs, 8-col presence/role/status table, Mint/Edit/Password/Schema/Suspend, Space Bucks & Bundles, Pilot/Pack/Crafting inventory |
