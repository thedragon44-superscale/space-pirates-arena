# Space Pirate's Arena — Toonami Match Viewport & Broadcast Sidebar (CLI Handoff)

> **Execution Directive for CLI Agent:** Read this entire specification before editing any files. Execute strictly one phase at a time and run `npx tsc --noEmit && npm run build:player && npm run build:admin` after each phase. Do **not** touch Go backend files, SQL schemas, FlatBuffers definitions, or `ArenaHotkeys.tsx` keybind logic.

---

## 0. Non-Negotiable Engineering Guardrails

1. **100% Data-Driven & Zero Backend Changes:**
   - All vitals, seat counts, bank/capital balances, unit caps, deploy cooldowns, and telemetry events derive strictly from the existing 60Hz `SPAServerStateSnapshot`, `SPAHudState`, `SPAConfigSnapshot`, and `SPAPlayerLoadout`.
   - Never hardcode unit names, mode names, seat colors, or fallback callsigns.
2. **Non-Breaking Caller Compatibility:**
   - Preserve `ArenaBottomBarProps` compatibility (keep `missionLabel?: string` and `onOpenRules?: () => void` optional on the exported component signature so Campaign mission runners or other callers do not break TypeScript compilation, even though the Field Manual button is removed from the match HUD).
   - Keep `ArenaHotkeys.tsx` behavior intact and remove the unnecessary IIFE wrapper around `<ArenaHotkeys />` and the HUD bar in `SpacePiratesArenaView.tsx`.
3. **Hard Visual & Performance Constraints:**
   - **Aesthetic:** Toonami Broadcast Deck (`#06070a` pitch black, `#0c0e14` deck, `#12141c` bulkhead, `#08090e` well, `#f4f5f0` bone-white ink, `#2b3040` `2px` structural borders, hard zero-blur shadows `3px 3px 0px #000000`, bracketed `[LABEL]` uppercase `JetBrains Mono` tabular typography, `.spa-hazard-hatch` diagonal stripes).
   - **Zero `backdrop-filter` / `backdrop-blur`:** Strictly forbidden (WebKitGTK / WebGL2 compositing constraint).
   - **Motion Budget:** `75ms linear` (`.spa-snap`), zero idle pulse/glow animations, `prefers-reduced-motion` compliant.
   - **Zero 60Hz React Re-Renders:** The cursor reticle pill in `ArenaViewport.tsx` must remain GPU-composited via `pillRef.current.style.transform = translate3d(...)`, and the telemetry stream must ingest on the throttled HUD cadence (~180ms) or debounced snapshot diff—never triggering 60Hz React state updates.

---

## 1. Settings Store Plumbing (`src/config/settingsStore.ts`)

Add two persisted player preferences to `useSettingsStore` (so they are ready to wire into the future Player Account Settings menu without refactoring):

```ts
matchHudSide: 'right' | 'left';          // Default: 'right'
showMatchControlsRibbon: boolean;        // Default: true
```

- Persist both keys alongside existing `audioMuted`, `matchDialogueEnabled`, and `seatColorPalette`.
- Expose a quick `LEFT | RIGHT` dock switcher inside the in-match `Esc` Tactical Command Menu so the user can test both sides immediately.

---

## 2. Per-Player FIFO Faction Telemetry Stream (`src/hooks/useMatchTelemetryStream.ts`)

Create a dedicated, zero-backend hook that produces a clean, faction-filtered stream of match events.

### 2.1 Stream Semantics (Strict FIFO Top-Down Eviction)
- **Push to Top / Evict at Bottom:** New events prepend to index `0`. The array is hard-capped (e.g., `MAX_STREAM_ITEMS = 14`), automatically dropping the oldest events off the bottom.
- **No Scrollbars / No History Clutter:** The sidebar telemetry well uses `flex-1 min-h-0 overflow-hidden` so entries stream down cleanly and older entries silently drop off the bottom edge without scrollbars or filter tabs cluttering combat.
- **Reset Conditions:** Clear the stream cleanly on `hud.roundNumber` change, `roomId` change, or transition into `MatchPhase.Lobby` / `MatchPhase.Countdown`.

### 2.2 Faction Filtering & Observer Fallback
- **Active Player (`mySeatIndex >= 0`):** Only emit events belonging to `mySeatIndex` (your own units, your harvesters, your base/flagship, your cargo deliveries/thefts).
- **Observer (`mySeatIndex < 0`):** Automatically widen to all active seats, prefixing each entry with a color-coded seat tag (`[S1]`, `[S2]`, `[S3]`, `[S4]`).

### 2.3 Event Sources & Anti-Spam Coalescing
Combine two client-side inputs (evaluated on HUD update / snapshot diff, never 60Hz):

1. **Authoritative Server Events (`snap.events` deduplicated by `eventId`):**
   - `ArenaEventKind.BaseUnderAttack` → `[ALERT]` (danger red `#ff3b5c`): `BASE UNDER ATTACK · SHD {pct}%` (throttle/coalesce repeats within `5s` using a `×N` badge).
   - `ArenaEventKind.CargoStolen` → `[STOLEN]` (amber `#ffb000`): `CARGO STOLEN · $${amount}` (or `[HEIST]` emerald `#22f59e` if `mySeat` gained `totalStolen`).
   - `ArenaEventKind.CargoDropped` → `[CARGO]` (amber `#ffb000`): `CARGO DROPPED · $${amount}`.
   - `ArenaEventKind.ResourceMilestone` → `[GOAL]` (emerald `#22f59e`): `{label || 'CAPITAL MILESTONE'}`.
   - `ArenaEventKind.SeatEliminated` → `[ELIM]` (danger red `#ff3b5c`): `{label || 'SEAT ELIMINATED'}`.
2. **Client-Side Snapshot Diffing (`prevSeat` vs `currSeat` and `prevMyUnits` vs `currMyUnits`):**
   - **Unit / Squad Wipe:** Track owned unit IDs/types from `latestStateRef.current.units` (sampled on HUD tick). Coalesce losses occurring within `1.2s` into a single `[WIPE]` (danger red) line: e.g. `3 UNITS LOST · VIPER ×2, LANCER ×1`.
   - **Harvester Loss & Stall:** When `activeHarvesterCount` decreases, emit `[HARV]` (amber): `HARVESTER LOST ({curr} LEFT)`. When it hits `0` while active, emit `[STALL]` (amber): `0 HARVESTERS ACTIVE`.
   - **Flagship / Shield Criticals:** When `baseShield` drops from `> 0` to `0`, emit `[SHIELD]` (danger red): `SHIELD DEPLETED`. When `flagshipAlive` transitions `true → false`, emit `[LOCK]` (danger red): `FLAGSHIP LOST — DEPLOY LOCKED` (if `flagshipLossLocksDeploy`) or `FLAGSHIP DESTROYED`.
   - **Cargo Delivery Confirmation:** When `totalHarvested` increases, emit `[HAUL]` (emerald): `DELIVERED +$${delta}` (coalesce rapid multi-harvester deliveries within `1.5s`).
   - **Local Deploy Echo (Optional/Subtle):** Optional `[DEPLOY]` (cyan `#00e5ff`) when `handleDeploySquadWithAudio` fires: `{squadName} · -$${cost}`.

### 2.4 Visual Entry Format
Each row is a compact single-line (or crisp 2-line max) Toonami chyron row:
- Left: tabular match timestamp (`02:14`, `text-[10px] font-mono text-[#5c6475]`).
- Middle: inverted signal tag (`px-1 py-0.5 text-[9px] font-mono font-bold text-[#06070a]` on solid `#ff3b5c` / `#ffb000` / `#22f59e` / `#00e5ff`).
- Right: uppercase terse message (`text-[10px] font-mono text-[#f4f5f0] truncate`) + optional `×N` repeat pill.

---

## 3. Component-by-Component Implementation Spec

### 3.1 `SpacePiratesArenaView.tsx` (Layout Switch & Match Menu Cleanup)
1. **Outer Match Container (`flex-row` / `flex-row-reverse`):**
   - Read `matchHudSide = useSettingsStore((s) => s.matchHudSide)`.
   - Change the active match root container from `flex flex-col` to:
     ```tsx
     className={`fixed inset-0 w-screen h-screen bg-[#06070a] overflow-hidden select-none flex ${
       matchHudSide === 'left' ? 'flex-row-reverse' : 'flex-row'
     }`}
     ```
   - The `ArenaViewport` wrapper stays `relative flex-1 min-w-0 min-h-0 h-full`, automatically adapting to the sidebar width via its existing `ResizeObserver`.
2. **Remove Field Manual from Active Match:**
   - Remove the `Field Manual` button from the in-match `Esc` Tactical Command Menu (`matchMenuOpen` dialog).
   - Keep `SpacePiratesArenaRulesModal` wired only for `ArenaLobbyView` (do not mount or trigger it from the active match HUD or `Esc` menu).
3. **Add `HUD DOCK: LEFT | RIGHT` & `Controls Ribbon` Toggle to `Esc` Menu:**
   - Inside the `Esc` Tactical Command Menu (`TelemetryWell` controls block), add a compact `LEFT | RIGHT` segmented toggle bound to `setSetting('matchHudSide', ...)` and a `Controls Ribbon` switch bound to `showMatchControlsRibbon`.
4. **Cooldown & Telemetry Wiring:**
   - Pass `deployCooldownEndMs` (derived from `lastDeployMsRef` + `config.ruleset.deployCooldownTicks`) to the sidebar / `ArenaCommandCard` for the `2px` cooldown sweep bar.
   - Do **not** pass cooldown text to `ArenaViewport`'s cursor pill.
   - Mount `useMatchTelemetryStream` and pass `telemetryEvents` to the sidebar.
   - Remove the unnecessary `{(() => { return (<>...</>); })()}` IIFE around `<ArenaHotkeys />` and the HUD bar.

### 3.2 `ArenaBottomBar.tsx` → Refactored as Right-Docked Toonami Broadcast Sidebar
*(Keep the exported component name `ArenaBottomBar` or export `ArenaMatchSidebar` and alias `ArenaBottomBar` so zero imports break.)*

- **Container:** `w-[284px] xl:w-[308px] shrink-0 h-full bg-[#0c0e14] flex flex-col select-none z-30` with `border-l-2 border-[#2b3040]` when docked right (or `border-r-2` when docked left).
- **Vertical Zone Stack (`h-full flex flex-col`):**
  1. **Zone 1 — Broadcast Clock & Utility Header (`shrink-0`, `p-2.5 border-b-2 border-[#2b3040] bg-[#12141c]`):**
     - Row 1: Connection status square (`#22f59e` / `#ffb000`), bold `22px` tabular Match Clock (`text-[#00e5ff]` elapsed, `text-[#ffb000]` timed, `text-[#ff3b5c]` when `<= 30s`), and Mode badge (`FLAGSHIP` / `BASE DEF` or `missionLabel`). *Move `roomId`, `matchMode`, and `roundNumber` out of this bar (they already live in the `Esc` menu header).*
     - Row 2: Crisp `2px`-bordered Toonami icon buttons (`h-7`, `75ms` hard-press snap, focus-safe `e.currentTarget.blur()`):
       - `[VOICE]` (`matchDialogueEnabled`)
       - `[AUDIO]` (`audioMuted`)
       - `[DIAG]` (only if `canAccessDiagnostics`)
       - `[ESC MENU]` (labeled button for instant discoverability)
       - **No Field Manual button.**
  2. **Zone 2 — Conditional Capital Victory Race Track (`shrink-0`, rendered ONLY when bank/capital economy applies: `hasBankEconomy` where any active seat has `resourceMax > 0`):**
     - Compact `px-2.5 py-1.5 border-b-2 border-[#2b3040] bg-[#06070a]` strip.
     - Header: `[CAPITAL RACE]` + `$resourceMax` goal.
     - `8px` broadcast meter track with color-coded seat markers at `resourceCurrent / resourceMax` plus a translucent ghost pip ahead of each marker for `(resourceCurrent + inTransitCargo) / resourceMax`.
  3. **Zone 3 — Your Seat Telemetry Core (`shrink-0`, rendered when `mySeat` exists):**
     - Matte `#08090e` plate with `3px` left-edge seat color strip and `border-b-2 border-[#2b3040] p-2.5`.
     - Header: `[S{n}]` inverted seat badge + Username + `[YOU]` + optional `★{seriesWins}`.
     - **Bank Balance (Conditional — when `mySeat.resourceMax > 0`):** Bold `16px` tabular `$resourceCurrent` / `$resourceMax` + emerald `+$inTransitCargo` badge when `> 0`.
     - **Shield Health & Hull Health (Always shown):** Two thick `8px` segmented Toonami meter bars with readable `10px` labels and `%` readouts:
       - `SHIELD` (`#00e5ff`) — `baseShPct%`
       - `FLAGSHIP HULL` or `BASE HULL` (`#22f59e`) — `baseHpPct%`
     - **Fleet Telemetry Row:** `SHIPS {activeUnitCount}/{maxActiveUnitsPerSeat}`, `HARV {activeHarvesterCount}` (flashes inverted amber `[0 HARV]` when `activeHarvesterCount === 0` during active combat), `KILLS {kills}`.
  4. **Zone 4 — Battalion Command Deck (`shrink-0`, `p-2.5 border-b-2 border-[#2b3040]`):**
     - Embeds upgraded `<ArenaCommandCard embedded ... />`.
  5. **Zone 5 — Stacked Opponent Seat HUD (`shrink-0`, `p-2 border-b-2 border-[#2b3040] flex flex-col gap-1.5`):**
     - Lists all other active seats (`seat.seatIndex !== mySeat?.seatIndex`) vertically—all 3 opponents fit cleanly on `1280×720` with zero horizontal scrolling.
     - Each opponent card (`bg-[#08090e] border-2 border-[#2b3040] pl-2.5 pr-2 py-1.5 relative` with `3px` left seat-color bar) explicitly shows:
       - Top row: `[S{n}]` badge + Commander Name + **Base/Bank Balance** (`$current` in `#ffb000`, shown whenever `seat.resourceMax > 0`, plus amber highlight when `>= 75%` of goal).
       - If `seat.eliminated`: full-width danger red `[BASE DESTROYED / FLEET WIPED / FORFEIT]` stamp.
       - Otherwise: 2-column compact segmented meter row showing **Shield Health** (`SHD {shPct}%` in `#00e5ff`) and **Hull Health** (`HULL {hpPct}%` in `#22f59e`).
  6. **Zone 6 — Docked Faction Telemetry Stream (`flex-1 min-h-0 flex flex-col bg-[#06070a]`):**
     - Slim `h-6 px-2.5 border-b border-[#2b3040] bg-[#0c0e14]` header: `[TELEMETRY STREAM]` + `[FACTION]` (or `[ALL SEATS]` when observing).
     - Stream body: `flex-1 min-h-0 overflow-hidden px-2 py-1.5 flex flex-col gap-1` rendering `telemetryEvents` top-to-bottom (newest at top, oldest cleanly clipped/evicted at bottom, zero scrollbars).

### 3.3 `ArenaCommandCard.tsx` (Toonami Command Deck Upgrade)
- Remove duplicate `$resourceCurrent` and `shipCount/shipCap` from the header when `embedded` (now promoted to Zone 3 Self Telemetry Core).
- **Header (`BAT I / ⇧ / BAT II`):** Add a `2px` bottom cooldown sweep bar (`deployCooldownTicks`) that depletes linearly across the cooldown window so players feel the deploy cadence without cluttering the cursor.
- **Hazard-Hatched Flagship Lock Banner:** If `flagshipDeployLocked` is true, render a compact `.spa-hazard-hatch border-2 border-[#ff3b5c] text-[#ff3b5c]` banner: `[FLAGSHIP LOST — DEPLOY LOCKED]`.
- **4×2 Squad Buttons (`h-7` rows, `rounded-none`, `2px` borders, `75ms` hard-press snap):**
  - Distinguish failure states clearly without tooltips:
    - **Cap Blocked (`shipCount + sq.units.length > shipCap`):** show amber `[CAP]` badge instead of `$cost`.
    - **Unaffordable (`resCurrent < cost`):** render `$cost` in danger red `#ff3b5c`.
    - **Incoming Funds Preview (`resCurrent < cost` AND `resCurrent + inTransitCargo >= cost`):** subtle `#22f59e` dashed/accent right pip or border cue indicating in-transit cargo will cover the squad shortly.

### 3.4 `ArenaViewport.tsx` (Clean Toonami Cursor Pill & Dismissible Controls Ribbon)
- **Cursor Squad Pill (`pillRef`):**
  - Replace `rounded-full` with sharp `rounded-none` Toonami geometry (`border-2`, hard offset shadow `2px 2px 0 #000`).
  - **NO cooldown text** inside the pill.
  - Render strictly: squad color square pip + uppercase squad name + `$cost` (dimmed when unaffordable), plus a compact `[CAP]` or `[LOCK]` tag **only** when ship-capped or flagship-locked.
  - Keep existing zero-React-re-render `translate3d` positioning untouched.
- **Dismissible Controls Ribbon:**
  - When `showMatchControlsRibbon` is true and `deployControlsEnabled` is true, render a single slim bottom-center non-blocking strip (`pointer-events-none` container with `pointer-events-auto` `×` dismiss button) above the bottom edge of the canvas: `[WASD] PILOT · [LMB] FIRE · [SCROLL] SQUAD · [RMB] DEPLOY · [SHIFT] BAT I/II`.

---

## 4. Phased Rollout & Verification

1. **Phase 1 — Settings & Telemetry Hook:** Add `matchHudSide` + `showMatchControlsRibbon` to `settingsStore.ts` and implement `src/hooks/useMatchTelemetryStream.ts`.
2. **Phase 2 — Sidebar, Command Deck & Viewport:** Refactor `ArenaBottomBar.tsx` into the right-docked Toonami Broadcast Sidebar (preserving prop compatibility), upgrade `ArenaCommandCard.tsx`, update `ArenaViewport.tsx` cursor pill + controls ribbon, and update `SpacePiratesArenaView.tsx` layout (`flex-row`/`flex-row-reverse`) and `Esc` menu (removing Field Manual from active match).
3. **Phase 3 — Verification Suite:**

```bash
# 1. Type-check & dual production builds (must exit 0)
npx tsc --noEmit && npm run build:player && npm run build:admin

# 2. Verify zero forbidden backdrop-blur leaks in match viewport files
grep -rn "backdrop-blur\|backdrop-filter" src/components/spacePiratesArena/

# 3. Verify Field Manual is removed from active match HUD & Esc menu
grep -rn "Field Manual\|onOpenRules" src/components/spacePiratesArena/ArenaBottomBar.tsx src/components/spacePiratesArena/SpacePiratesArenaView.tsx
```
