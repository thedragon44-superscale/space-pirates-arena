# CLI Handoff: UI Component Audit & Migration (`shadcn/ui` Base UI + `lucide-react`)

## Objective
Audit the React frontend (`src/`) of **Space Pirate's Arena** and identify raw HTML controls, inline SVGs, and custom overlays to incrementally migrate onto our newly initialized `shadcn/ui` (`Base UI` / `Lyra` preset) and `lucide-react` primitives—without touching the WebGL render loop or Zustand telemetry stores.

---

## Installed UI Foundation
* **Primitives Directory:** `src/components/ui/` (currently `button.tsx`, plus upcoming `tooltip`, `dialog`, `tabs`, `select`, `slider`, `badge`, `switch`, `toggle-group`, `scroll-area`, `input`, `textarea`, `label`, `popover`)
* **Class Utility:** `src/lib/utils.ts` (`cn()`)
* **Icons:** `lucide-react` (tree-shaken SVG components)
* **Theme Tokens:** `src/App.css` (`Lyra` preset CSS variables)

---

## Target Files & Modules for UI Replacement

### 1. Active Match HUD (`SpacePiratesArenaView.tsx` & HUD Subcomponents)
* **Top Seat Cards & Menu/SFX Bar:**
  * Replace raw `<button>` audio/menu triggers with `<Button variant="ghost" size="icon">` + `lucide-react` icons (`Volume2`, `VolumeX`, `Menu`, `Settings`).
  * Replace raw status spans (`READY`, `BOT`, `HOST`, `ELIMINATED`) with `<Badge variant="outline">`.
  * Wrap seat credits/valuation counters and resource tickers (`isotope`, `metal`, `ore`, `plasma_gas`, `graviton_core`) in viewport-aware `<Tooltip>` components so tooltips flip automatically at Tauri window edges.
* **Unified Bottom-Left Player Controls (4x2 Battalion Deploy + 4x2 Flagship Doctrine):**
  * Replace raw deploy/stance `<button>` grids with `<Button>` variants and `<ToggleGroup>` for mutually exclusive flagship navigation protocols (ensuring no contradictory toggle states).
  * Attach `<Tooltip>` overlays showing unit stats, deploy cost, and hotkey bindings (`1–8`).
* **In-Match Pause / Audio Settings Modal:**
  * Replace custom `div` overlay modals with `<Dialog>` (for proper focus trapping, `Escape` handling, and isolating match hotkeys while open).
  * Replace native `<input type="range">` SFX and voice-ducking volume controls with `<Slider>`.

### 2. Skirmish & Campaign Lobby (`ArenaLobbyView.tsx` & Loadout/Commander Pickers)
* **Skirmish Setup & Seating Controls:**
  * Replace native `<select>` dropdowns (map selector, mode selector: Flagship Battle vs. Base Defense, North/South/East/West seat assignment) with `<Select>` so Linux WebKitGTK and Windows WebView2 render identically.
  * Replace raw match-dialogue on/off checkboxes with `<Switch>`.
* **AI Commander & 4x5 Loadout Cards:**
  * Replace custom tab bars (Skirmish / Campaign / 4x5 Loadout) with `<Tabs>`.
  * Use `<ScrollArea>` for commander rosters and unit selection lists, paired with `<Tooltip>` stat breakdowns.

### 3. Dual-Mode Narrative & Comms Overlays (Campaign & In-Match Comms)
* **Comms HUD & Full-Stage Cutscene Controls:**
  * Replace raw skip/next/mute buttons with `<Button>` + `lucide-react` icons (`SkipForward`, `MessageSquare`, `Volume2`).
  * Keep animations GPU-friendly (`transform`/`opacity`) and avoid heavy `backdrop-blur` over the 60fps WebGL canvas in WebKitGTK.

### 4. Admin Authoring Tools (`__ENABLE_ADMIN_TOOLS__` Gated Modules)
*(Campaign Builder, Map Builder, SPA Admin)*
* **Form Inputs & Blueprint Editors:**
  * Replace raw `<input>`, `<textarea>`, and `<label>` elements across commander lore editors, mission dialogue triggers, and PostgreSQL object blueprint forms with `shadcn/ui` `<Input>`, `<Textarea>`, and `<Label>`.
  * Replace mode/wrap toggles (Arena vs. Theatre mode, stationary vs. wrapping spawn-pool objects) with `<Switch>` and `<ToggleGroup>`.
  * Replace inline stat/preset popups with `<Popover>` and long entity tables/spawn pools with `<ScrollArea>`.

---

## Execution Rules for CLI Agent
1. **Discovery First:** Before modifying any file, scan `src/` (`find src -maxdepth 4`) to map the exact filenames for the Arena HUD, Lobby, Comms overlays, and Admin panels.
2. **One File / Component Group Per Step:** Do not rewrite multiple views in one pass. Present the exact target file and proposed component replacements before editing.
3. **Preserve Performance & Architecture:**
   * Do **not** alter WebGL rendering pipelines, FlatBuffers decoding, or Zustand telemetry subscriptions.
   * Keep `z-index` layering clean so Base UI Portals (`Tooltip`, `Select`, `Dialog`, `Popover`) always render above the WebGL `<canvas>`.
   * Gate `react-hotkeys-hook` match shortcuts whenever a `shadcn/ui` `<Dialog>` is open.
4. **Verify Build:** Run `npm run build` (and verify both player and admin flags if admin files are touched) after each migration step to ensure zero TypeScript or Vite bundling errors.
