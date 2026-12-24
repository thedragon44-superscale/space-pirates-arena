# Space Pirate's Arena — Cockpit & Engineering Bay UI Redesign CLI Handoff

> **Target Repo:** `~/Documents/space_pirates_arena` (Client v1.3.1 — React 19, TypeScript, Tailwind CSS v4, Base UI / `shadcn/ui`, `lucide-react`, Zustand, WebGL2/Canvas2D)
> **Objective:** Unify all 14 out-of-match screens, authoring studios, and modals into a cohesive **Inside-the-Cockpit AAA Player Shell** (`PLAY`, `FLEET`, `ARMORY`, `COMMS`) and a viewport-locked **Engineering Bay** (`Deck Ops` for Admin/Dev), resolving all 6 visual inconsistencies from `UI_LAYOUT_HANDOFF.md` while maintaining **100% PostgreSQL data-driven parity**.
>
> **Execution Strategy:** This document is a single master specification organized into **3 sequential phases** (Phase 1: Tokens & Shell → Phase 2: Player Cockpit → Phase 3: Engineering Bay). Execute and verify each phase in order (`npm run build` + Chrome/integrated-GPU smoke test) before proceeding to the next.

---

## 0. Hard Engineering Invariants (DO NOT VIOLATE)

1. **Scope Boundary:**
   - **DO NOT MODIFY:** Live in-match 60Hz `ArenaViewport` WebGL2/Canvas2D combat canvas, in-match combat targeting/selection HUD, or live in-match `CommsHudOverlay` positioning.
   - **PRESERVE INTACT:** Non-match interactive canvases (`MenuSpaceBackdrop`, `MapPreviewCanvas`, `UnitWebGLInspect`, `BlueprintCanvas`, `MapComposerCanvas`, `UnitSizeScaleModal`).
2. **Pre-Established Collector Cards:** Keep `UnitCcgCard.tsx` and `PilotCcgCard.tsx` 4-zone octagonal (`10px` clip, `aspect-[2/3]`) designs, zones, badges, and metallic rank/role frames **100% intact**. Do not flatten or restyle their internal card anatomy.
3. **Zero Data Hardcoding:** Every unit, pilot, map, ruleset, mode, resource, price, and balance must come dynamically from PostgreSQL (`spacetactics`) and handle empty, loading, error, and large-list scroll states.
4. **Integer-Cent Currency:** Always format Space Bucks (`formatSpaceBucks`: `X.XX SB`) and USD (`formatUsdCents`: `$X.XX`) with `tabular-nums` (`.spa-tabular`).
5. **Zero-Backdrop-Filter Performance Budget:** Never apply CSS `backdrop-filter: blur()` on persistent panels, headers, drawers, or modals sitting over live canvases (WebKitGTK / integrated Intel GPU budget). Only the static non-canvas `LoginScreen` may retain blur.
6. **Zero-Layout-Shift Invariants:** Battalion I ↔ II switching in `FleetDockCard`, validation pills in `ArenaLobbyView`, and dirty indicators in admin editors must preserve exact bounding geometry with zero reflow jumps.
7. **Portal Z-Index & Hotkey Isolation:** All Base UI portals (`Dialog`, `Select`, `Popover`, `Tooltip`) and `ColorStudioPopover` (`z-[120]`) must render above WebGL/2D canvases. Hotkeys (`1–4`, `Shift`, `Space`, `Delete`, `Ctrl+K`, `Ctrl+S`, `Escape`) must never fire while typing in inputs or when a blocking modal is open.
8. **Arena WebSocket Overlay Preservation:** Navigating from `ArenaLobbyView` to `FLEET`, `ARMORY`, `COMMS`, Map Builder, or Admin must keep `SpacePiratesArenaView` mounted (hidden) so the live WebSocket seat stays connected, and auto-dismiss any overlay when `hideNavCount` transitions `0 → >0`.
9. **Role & Build-Flag Gating:** Preserve `__ENABLE_ADMIN_TOOLS__` compile-time tree-shaking and runtime gating across `player`, `dev_tester`, `house_admin`, and `super_admin`.

---

## 0.1 Baked UI Asset Manifest (`public/assets/ui/`)

Before running Phase 1, place these 4 static `.webp` assets into `public/assets/ui/`:

| File Path | Usage | CSS / Layer Notes |
|---|---|---|
| `/assets/ui/cockpit_canopy_corner_strut.webp` | Upper-left weathered gunmetal canopy strut (alpha-transparent center) | Rendered in `CockpitCanopyOverlay` (`z-[5]`, `pointer-events-none`). Mirrored horizontally (`scale-x-[-1]`) for the upper-right corner. |
| `/assets/ui/hangar_bay_backdrop.webp` | Drydock gantry backdrop for `FLEET` (`BarracksView` & `UnitWebGLInspect`) | `fixed inset-0 z-0 object-cover` with subtle dark gradient scrim so ships and CCG cards pop. |
| `/assets/ui/armory_vault_backdrop.webp` | Amber-lit requisition vault backdrop for `ARMORY` (`StorefrontView` & Pack Opening) | `fixed inset-0 z-0 object-cover` with warm dark vignette. |
| `/assets/ui/engineering_bay_backdrop.webp` | Low-contrast dark gunmetal schematic bulkhead for Admin & Dev suites | `fixed inset-0 z-0 object-cover opacity-35` over `#05070d` void so dense tables & forms retain maximum legibility. |

---

# PHASE 1: Core Design System, Token Consolidation & Unified Shell

## 1.1 Canonical CSS Token Cleanup (`src/styles/spa-tactical.css` & `src/App.css`)
- **Purge Orphaned CSS Variables:** Search the entire codebase (`UniversalMapBuilder`, `CampaignBuilderStudio`, `LoadingIndicator`, `ColorStudioPopover`, and any other files) and replace all undefined tokens with the single canonical dictionary in `spa-tactical.css`:
  - `--spa-bg-void` → `--spa-bg-obsidian` (`#05070d`)
  - `--spa-bg-surface` → `--spa-surface-bulkhead` (`#111622`)
  - `--spa-bg-well` → `--spa-surface-well` (`rgba(4, 7, 13, 0.88)`)
  - `--spa-border-subtle` → `--spa-border-dim` (`rgba(120, 155, 195, 0.22)`)
  - `--spa-border-strong` → `--spa-border-bright` (`rgba(165, 210, 255, 0.42)`)
- **Strip Legacy Backdrop Blur:** Remove `backdrop-blur-*` from `StorefrontView` top bar, `E2EECommsView` top bar, and `.glass-panel` definitions. Replace with stepped solid/smoked bulkhead surfaces (`#0a0e17`, `#111622`, `rgba(7, 11, 18, 0.86)`). Leave `LoginScreen.tsx` static blur intact.
- **Unify Corner Geometry:** Audit and migrate legacy `rounded-lg`, `rounded-md`, and inconsistent `rounded-none` `slate-950` containers in `PilotEnlistmentModal`, `PilotInspectEvoModal`, `PilotFleetDockPanel`, `AccountPilotInventoryModal`, `BarracksView` top strip, and `UniversalMapBuilder` buttons to canonical `TacticalFrame` (`.spa-chamfer-sm / md / lg`) and `ChamferButton`.

## 1.2 New Shared Primitives (`src/components/ui/tactical/`)

### A. `TacticalSelect.tsx` (Single Canonical Dropdown)
- Built on `@base-ui/react` Select portal so it always renders above WebGL/2D canvases.
- Replaces `MapBuilderSelect`, `CampaignSelect`, `SharpSelect`, `SharpUnitSelect`, `SharpPoolSelect`, `SharpLoreSelect`, and raw `<select>` elements across `BarracksView`, `UnitStatModifiersEditor`, `SPAPilotCreatorPanel`, and `SPAMediaLibraryPanel`.
- **Required Props:**
  - `value`, `onValueChange`, `options: Array<{ value: string; label: string; colorDot?: string; badge?: string; icon?: ReactNode; metaRight?: string; disabled?: boolean }>`
  - `placeholder`, `searchable?: boolean`, `compact?: boolean`, `accent?: 'cyan' | 'amber' | 'magenta' | 'emerald'`, `dirty?: boolean` (amber border highlight).
- Styling: `.spa-surface-well` trigger, crisp 1px `--spa-border-dim` (hover `--spa-border-cyan`), right-aligned `.spa-tabular` metadata, keyboard navigation.

### B. `SecondaryWorkbenchBar.tsx` (Standardized `h-10` Sub-Header)
- Fixed height `h-10` (`40px`), sticky top, `.spa-surface-bulkhead`, bottom `1px` `--spa-border-dim` border.
- Replaces variable-height sub-bars (`h-10`, `h-11`, `py-3`) across Lobby, Campaign, Store, Comms, Map Builder, Dev Settings, SPA Admin, Campaign Studio, and Accounts Admin.
- **3-Slot API:**
  - `left`: Back button / Suite Switcher pills / clickable Breadcrumb trail.
  - `center`: Optional compact `TacticalTabBar` or status indicator.
  - `right`: Telemetry pills, search trigger, action buttons, and Save CTA.

### C. `CockpitCanopyOverlay.tsx` (Hybrid Cockpit Frame)
- Positioned `fixed inset-0 z-[5] pointer-events-none select-none overflow-hidden`.
- **4-Layer Visual Stack:**
  1. **Upper-Left Strut:** `<img src="/assets/ui/cockpit_canopy_corner_strut.webp" className="absolute top-0 left-0 w-[260px] lg:w-[340px] xl:w-[400px] h-auto object-contain opacity-90" />`
  2. **Upper-Right Strut:** Identical image anchored `top-0 right-0` with `scale-x-[-1]`.
  3. **Etched CSS Glass HUD Rails:** Ultra-thin `1px` horizontal/angled specular hairlines and corner telemetry tick marks whose accent color shifts dynamically by active mode (`cyan` in Play/Lobby, `amber` in Armory/Countdown, `emerald` in Comms, `danger` on alerts).
  4. **Bottom Console Cowling Silhouette:** Subtle dark angled gradient along the bottom `56px` so pinned launch/action footers feel physically seated inside the cockpit instrument deck.
- **Responsive Safety:** Keep corner strut widths bounded so they never collide with `GlobalNavHeader` controls or `max-w-7xl` content containers on 1366×768 or 1920×1080 displays. Hide automatically during `FullStageCutsceneOverlay` or when `hideNavCount > 0`.

## 1.3 Redesigned `GlobalNavHeader.tsx` & `DeckOpsSwitcher.tsx`
- Fixed `h-12` (`48px`), `z-30`, bulkhead bar with 1px top cyan→magenta→amber hairline.
- **Left Zone:** Compact `SpaTitleLockup` (clicking returns to `PLAY` Hub) + dynamic submode breadcrumb pill.
- **Center Zone (4 Interlocking Chamfered Canopy Tabs):**
  1. `PLAY` (`Crosshair` / `Swords`, cyan) — Command Bridge Hub, Live Arena Lobby, Campaign Mode, and Map Builder entry.
  2. `FLEET` (`Users`, amber) — Barracks Loadouts, Pilots & Evo, and Hangar 3D Cosmetics.
  3. `ARMORY` (`ShoppingBag`, amber) — Requisition Storefront, Unopened Packs Bay, and Wallet/Orders (+ amber `cartCount` badge & subtle unopened-pack indicator).
  4. `COMMS` (`Lock`, emerald) — Toggles the persistent **Slide-Over Encrypted Comms Drawer** (+ emerald `commsUnread` badge) without unmounting the active screen.
- **Right Zone (Telemetry & Utility Cluster):**
  - Space Bucks Wallet Pill (`formatSpaceBucks(balanceCents)`) → opens `ARMORY` Wallet modal.
  - Commander Identity Well (online dot + username + `Admin` crown badge).
  - **Deck Ops Trigger (`Wrench` icon, strictly gated by `dev_tester | house_admin | super_admin` & `__ENABLE_ADMIN_TOOLS__`):** Opens `DeckOpsSwitcher` popover listing role-permitted suites:
    - `SPA Admin Dashboard` (`house_admin+`)
    - `Campaign Builder Studio` (`house_admin+`)
    - `Accounts Admin` (`super_admin`)
    - `Developer Tuning` (`dev_tester+`)
    - `Pop-Out Live Diagnostics` (`dev_tester+`, toggles `DiagnosticsTelemetryModal` at `z-60`)
  - Menu BGM Popover (`Music`), Config Reference (`HelpCircle` → `VariableInfoModal`), Logout (`LogOut` with `useNavigationGuard`).

---

# PHASE 2: Player Cockpit Experience (`PLAY`, `FLEET`, `ARMORY`, `COMMS`)

## 2.1 Dedicated `PlayTileVignette.tsx` Component
Create `src/components/ui/tactical/PlayTileVignette.tsx` to render authentic, live-engine visual scenes for the 3 Play Hub cards using actual unit sprites from the PostgreSQL unit roster (with graceful slug fallbacks) and lightweight CSS/SVG VFX layers (zero extra WebGL contexts):
- **Variant `'arena'` (Arena Skirmish / Public PvP):**
  - Renders opposing mini-formations (e.g., `flagship`, `viper_interceptor`, `lancer_corvette` vs `assault_frigate`, `plasma_destroyer`) oriented in combat vectors over a subtle tactical sector grid.
  - Layered SVG VFX: animated cyan/amber laser tracers, thruster exhaust trails, and a pulsing hex-shield impact arc.
- **Variant `'campaign'` (Campaign Mode — 5-Mission Open Beta Arc):**
  - Renders the player's lead `flagship` and escort wing advancing toward glowing orbital waypoint nodes (`OP-01` → `OP-05`) connected by dashed vector trajectories over a deep-space nebula wash.
- **Variant `'mapstudio'` (Universal Map Builder):**
  - Renders a holographic cyan blueprint wireframe grid with procedural asteroid/orbit ring SVG schematics, dashed gravity field radius circles, and 1W/3W/5W ship scale-ghost silhouettes.
- **Legibility Guard:** All 3 variants apply a bottom-third dark gradient scrim (`from-[#05070d] via-[#05070d]/70 to-transparent`) so Orbitron card titles, mode badges, and telemetry chips remain razor-sharp.

## 2.2 `PLAY` Tab: Command Bridge Hub, Live Arena Lobby & Campaign
- **Default Landing (`MainMenu.tsx` → Cockpit Play Hub):**
  - **Windshield (`z-0`):** `MenuSpaceBackdrop (cyan)` + `CockpitCanopyOverlay (z-[5])`. Leave the upper 45–50% of the viewport open so the space environment and centered flagship/telemetry showcase breathe.
  - **Remove Admin Directory Clutter:** Strip `Campaign Builder`, `Arena Admin Config`, `Accounts Admin`, and `Developer Tuning` cards from `MainMenu` completely (now accessed via `Deck Ops`).
  - **Bottom Horizontal Play-Card Deck (CoD HQ style):** 4 wide interactive `TacticalFrame` cards anchored cleanly above the bottom console cowling:
    1. **Arena Skirmish / Solo** (`PlayTileVignette variant="arena"`, quick-launches or resumes private room).
    2. **Public PvP Lobby** (`PlayTileVignette variant="arena"`, opens `Room Browser Modal` / joins live PvP).
    3. **Campaign Operations** (`PlayTileVignette variant="campaign"`, shows `Cleared X / Y` progress pill, enters `CampaignModeView`).
    4. **Universal Map Studio** (`PlayTileVignette variant="mapstudio"`, quick-jump buttons for `Blueprints` & `Composer`).
- **Live Arena Lobby (`ArenaLobbyView.tsx`):**
  - Uses `SecondaryWorkbenchBar` (`h-10`) for Room ID, `PVP/PVE`, `HOST`, `Open/Lock`, `Rooms`, `Field Manual`, `BGM`, `Comms/Vol`.
  - **Kill CRM Dropdowns:** Mode and Map selectors open visual card pickers (`ArenaModePickerModal` & fullscreen `MapPickerModal`) directly from art-backed tiles showing `MapPreviewCanvas` and `MapResourceProfileStrip`.
  - **Fireteam Portrait Columns (`ArenaSeatRosterCard`):** Tall, high-contrast `aspect-[4/5]` commander portrait cards with 3px left faction stripe, glowing Ready rings, hover quick-actions (`Take Seat`, `Open/Close Slot`, `X`), and `+` deploy slots opening the Soldier Select Modal.
  - **Docking & Pinned Launch Cowling:** Right column hosts read-only `<FleetDockCard readOnly />` (`01–05` slot switcher + `Barracks` CTA). Bottom console cowling anchors `Start $`, `Victory Goal $`, `Ready N/M`, zero-shift validation pill, PvP countdown, `Ready` toggle, and primary `Launch Arena Match` CTA.
- **Campaign Mode (`CampaignModeView.tsx`):**
  - Uses `SecondaryWorkbenchBar` (`h-10`) with campaign title + `Cleared X/Y` & `Unlocks N` wells.
  - Mission cards, `CuratedLoadoutOverlay`, `MissionUnlockCard` (`z-[70]`), and `FullStageCutsceneOverlay` (`z-[80]`) retain full functionality inside the unified cockpit token system.

## 2.3 `FLEET` Tab (`BarracksView.tsx` + Hangar 3D Integration)
- **Backdrop:** `/assets/ui/hangar_bay_backdrop.webp` (`z-0`) + dark scrim.
- **Top `SecondaryWorkbenchBar` (`h-10`):**
  - Left: Optional `"Return to Lobby"` (in overlay mode) + 3 sub-tabs: **`Loadouts & Docking`** | **`Pilots & Evolution`** | **`Hangar 3D Cosmetics`**.
  - Right: Loadout slot switcher (`01–05` with `*` dirty dots), editable loadout name input, legality badges (`Pilots n/40`, `GADM n/1`, `B1/B2 ADM`), and primary `"Save Loadout"` CTA (`useNavigationGuard('barracks')`).
- **Viewport-Locked Master-Detail Layout (`h-[calc(100vh-88px)] overflow-hidden`):**
  - **Sub-Tab 1 (`Loadouts & Docking`):** Left `615px` editable `<FleetDockCard />` (zero-shift Bat I/II switch, 4×5 bays, Rapid Docker `<UnitCcgCard>` modal, `PilotEnlistmentModal`). Right independent-scroll Pilot Quick-Assign rail with **visual Faction Crest chips & `RankSymbolIcon` filter chips** (replacing `<select>` filters) and intact `<PilotCcgCard>` grid.
  - **Sub-Tab 2 (`Pilots & Evolution`):** Full-width searchable `<PilotCcgCard>` library with visual Faction/Rank chip filters + inline or modal `PilotInspectEvoModal` (horizontal Evolution Tree, Permanent Evolution, Dismantle Excess Duplicates, T1/T2/T3 stock).
  - **Sub-Tab 3 (`Hangar 3D Cosmetics`):** Embeds the `ArenaHangarModal` layout directly as a first-class workspace (left scrollable hull list; right full-height `UnitWebGLInspect` turntable with `Livery` / `Trail` / `Shield` swatches, `"Apply fleet-wide"`, and unlock/equip CTA). Keep `ArenaHangarModal` available as a quick-modal from Lobby if needed.

## 2.4 `ARMORY` Tab (`StorefrontView.tsx` + Relocated Unopened Packs Bay)
- **Backdrop:** `/assets/ui/armory_vault_backdrop.webp` (`z-0`) + warm dark vignette.
- **Top `SecondaryWorkbenchBar` (`h-10`):**
  - Left: 4 chamfered tabs — **`All Drops`** | **`Card Packs`** | **`Pilots`** | **`Unopened Packs (N)`** (moved here from Barracks so purchasing and opening packs live in one unified bay).
  - Right: Debounced search input, Space Bucks Balance + `"+ Top Up"`, `"Orders"`, and primary `"Cart (N)"` button.
- **Storefront Catalog & Pack-Opening Stage:**
  - Unfiltered view leads with the full-width amber Featured Hero Drop above the 3-col catalog grid.
  - **`Unopened Packs` Tab:** Displays T1/T2/T3 crafting material strip, owned pack cards (`Curated`/`Hybrid`/`Random`, `x{qty}`, guaranteed pilot chips, `"Open Pack"` CTA), and a dedicated **Pack Reveal Stage** displaying newly pulled `<PilotCcgCard>`s.
  - Preserve all 3 dialogs (`Cart & Checkout` with promo codes, `Space Bucks Wallet & Top-Up` with 1:1 Stripe/Admin bundles & immutable ledger, and `Order History`) unified with chamfered bulkhead frames.

## 2.5 `COMMS` Slide-Over Tactical Drawer (`E2EECommsView.tsx`)
- Clicking `COMMS` in `GlobalNavHeader` opens a right-anchored slide-over bulkhead drawer (`w-full max-w-[760px] h-[calc(100vh-48px)] top-12 right-0 z-40`) over a subtle click-away scrim—preserving full visibility/state of the underlying cockpit and Arena Lobby seat.
- Includes an optional `"Expand Fullscreen"` toggle for wide conversations.
- Preserves 100% of zero-plaintext ECDH P-256 + HKDF-SHA256 + AES-256-GCM logic: `loading` / `needs_setup` / `needs_unlock` vault gates, 12-col Inbox/Directory + Active Thread split, live typing WS indicators, single/double-check read receipts, `Key v{N}` badge, and `Safety Number` 3×4 verification modal.

---

# PHASE 3: Engineering Bay (Admin, Map Builder & Dev Studios)

## 3.1 Unified Engineering Shell
- **Backdrop:** `/assets/ui/engineering_bay_backdrop.webp` (`opacity-35`) over `#05070d`.
- **Standardized `SecondaryWorkbenchBar` (`h-10`):**
  - Left: Role-filtered **Suite Switcher Pills** (`SPA Admin` | `Campaign Studio` | `Accounts` | `Dev Tuning`) + clickable 3-level Breadcrumb Trail.
  - Right: Emerald `Active Ruleset` pill, `Search Config [Ctrl+K]` (`VariableInfoModal`), `Field Manual`, `Diagnostics` pop-out toggle, and contextual `Save [Ctrl+S]` with amber dirty-count badge.
- **Viewport-Locked Master-Detail Standard:** Eliminate outer-page scroll mixed with fixed `h-[545px]` inner boxes. Every authoring studio locks to `h-[calc(100vh-88px)] overflow-hidden` with independent scrollable left master rails and right inspector panes (matching `SpacePiratesArenaUnitsEditor`).
- **Control Modernization:** Replace all remaining native `<select>` elements with `TacticalSelect`; use segmented toggle strips for 2–4 option enums and interactive chip matrices for multi-selects (Allowed Celestial Archetypes, Field-Immune Hulls, Mission Allowed/Reward Hulls). Propagate per-field amber dirty borders, delta badges, and per-field Undo across Rulesets, Game Modes, Resources, Pilots, and AI Commanders.

## 3.2 SPA Admin Dashboard (`SPAAdminDashboard.tsx`)
- **Docked `52px` Collapsible Engineering Rail (replaces blocking `AdminNavDrawer`):**
  - Defaults to a slim `52px` icon rail on desktop (expands to `280px` collapsible tree on toggle or mobile drawer) organizing all 14 workspaces into 5 logical bays:
    1. **Core Laws:** `Global Rulesets`, `Game Modes` (with live `ModeCardVignette` designer)
    2. **Fleet & Economy:** `Units Roster` (existing locked split + `UnitSizeScaleModal`), `Resources` (35-item catalog, OKLCH swatch, MinIO icon slot, archetype chip matrix), `Map Spawn Pools` (inline auto-saving `%` share rows)
    3. **Command & Lore:** `AI Naval Commanders` (identity, `CommanderNarrativeSection`, deploy profile, embedded `FleetDockCard`), `Pilot Library & Creator` (`Pilot Studio` w/ live intact `PilotCcgCard` + `Evo Trees` + `Requisition Packs` + `Ranks & Catalogs` w/ `UnitStatModifiersEditor`), `Canon Lore Hierarchy` (2×2 CRUD grid)
    4. **Commerce:** `Storefront & Promos` (locked split for Listings, Promos, and 60-order Audit Log)
    5. **Media Library:** `Music`, `SFX` (with cue-binding chips), `Voice`, `Portraits`, `Backdrops` (MinIO streaming scrubber, `AssetDropzone`, `409` reference-conflict guard)

## 3.3 Campaign Builder Studio (`CampaignBuilderStudio.tsx`)
- **Amber-Accented 4-Step Pipeline Bar** inside `SecondaryWorkbenchBar`:
  1. `1. Cast & Audio` (locked 4:8 split, `Comms-HUD` vs `Full-Stage` framing editor, `Clean`/`Radio` squelch audition).
  2. `2. Cutscene Sequencer` (locked 3:9 split, ordered beat cards, `"Live Preview"` & `"Frame Beat"` launching `FullStageCutsceneOverlay` + `Sprite Framing Dock`).
  3. `3. Telemetry Trigger Matrix` (6 semantic trigger cards + inline Bark Editor + live `CommsHudOverlay` tester).
  4. `4. Mission Assembler` (locked 4:8 split, chip matrices for Allowed/Reward hulls, JSON overrides, `"Launch Test Mission ->"`).
- Unify `MediaPickerModal` and `AssetDropzone` with chamfered bulkhead frames and `TacticalSelect`.

## 3.4 Accounts Admin Dashboard (`AccountsAdminDashboard.tsx`, `super_admin` Only)
- **Command Ledger Layout:** 4-Col KPI Strip (`Registered`, `Online in Arena`, `Active / Dev Testers`, `Admins`), dismissible emerald One-Time Credential Reveal bar, search + `TacticalSelect` Role/Status filters, and locked scrollable 8-Column Presence Table (`ID`, `Commander`, `Naval Rank`, `Live Presence`, inline `Role`, inline `Status`, `Last Login/PW`, 4 actions: `Space Bucks`, `Pilots & Packs`, `Edit`, `Password`).
- Unify all 8 child modals (`Mint`, `Edit`, `Rotate PW`, `Password Schema`, `Suspend`, `AccountSpaceBucksModal`, `SpaceBucksBundlesModal` enforcing 1:1 SB/USD cents, and 3-tab `AccountPilotInventoryModal`) into chamfered bulkhead frames.

## 3.5 Universal Map Builder & Developer Settings
- **`UniversalMapBuilder.tsx`:** Adopts `SecondaryWorkbenchBar` (`h-10`) hosting the `1. Object Blueprints` | `2. Map Composer` tabs with unsaved-changes guard. Full-bleed `BlueprintCanvas` and `MapComposerCanvas` + draggable `FloatingWindow` inspectors (`Components`, `Properties`, `Moons`, `Map Objects`), `BlueprintLibraryModal`, and `MapLibraryModal` switch to canonical `TacticalSelect`, `ChamferButton`, and consolidated CSS tokens.
- **`DeveloperSettingsDashboard.tsx` + `DiagnosticsTelemetryModal.tsx`:** Adopts `SecondaryWorkbenchBar` (`h-10`) with `"Reset Defaults"`. Keeps the 4-tab `DiagnosticsTelemetryPanel` (`Overview`, `HTTP`, `UI & WS`, admin-gated `Pi 5 Server`) dockable inline or popped out in `FloatingWindow` (`z-60`) above the 2-column Graphics/WebGL2, `ServerEndpointPicker`, Network Interpolation, and Debug Wireframe controls.

---

# VERIFICATION & GLOBAL PARITY CHECKLIST

Before marking the redesign complete, verify every item in Chrome (integrated graphics) and Tauri WebKitGTK:

- [ ] **Tokens & Performance:** Zero occurrences of `--spa-bg-void`, `--spa-bg-surface`, `--spa-bg-well`, `--spa-border-subtle`, or `--spa-border-strong` remain in `src/`. Zero `backdrop-blur-*` classes exist outside `LoginScreen.tsx`.
- [ ] **Component Consolidation:** Zero legacy `MapBuilderSelect`, `CampaignSelect`, `Sharp*Select`, or unstyled `<select>` elements remain; all use `TacticalSelect`.
- [ ] **CCG Card Integrity:** `UnitCcgCard` and `PilotCcgCard` render identically to v1.3.1 across Barracks, Rapid Docker, Enlistment, Evo Trees, Pack Reveal, Units Editor, and Pilot Studio.
- [ ] **Zero Layout Shift:** Toggling Battalion I ↔ II in `FleetDockCard`, changing validation states in `ArenaLobbyView`, and editing fields in `UnitsEditor` cause zero reflow jitter.
- [ ] **Arena WebSocket Persistence:** Joining an Arena room, opening `FLEET`, `ARMORY`, or the `COMMS` slide-over drawer, and having the Host start the match auto-dismisses the overlay/drawer and enters combat cleanly.
- [ ] **Role & Build Parity:** Verify layout balance with `__ENABLE_ADMIN_TOOLS__=false` (`player` sees zero Deck Ops / Admin UI / Server Picker) and `__ENABLE_ADMIN_TOOLS__=true` across `dev_tester`, `house_admin`, and `super_admin`.
- [ ] **Portals & Hotkeys:** `TacticalSelect`, `ColorStudioPopover` (`z-[120]`), `VariableInfoModal` (`Ctrl+K`), and `DiagnosticsTelemetryModal` (`z-60`) render cleanly above `UnitWebGLInspect`, `BlueprintCanvas`, and `MapComposerCanvas`, and hotkeys stay silent while typing in inputs.
