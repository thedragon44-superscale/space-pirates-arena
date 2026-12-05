# CLI Handoff: ArenaLobbyView Orchestrator & Full-Width Pinned Launch Footer

## Target Files
- `src/components/spacePiratesArena/ArenaLobbyView.tsx`
- `src/components/spacePiratesArena/SpacePiratesArenaView.tsx` (ensure `fetchMaps('arena', true)` is used so `arenaMaps` carries preview geometry for `ArenaMapModeCard`)

## Goal
Refactor `ArenaLobbyView.tsx` into a thin layout orchestrator that imports `ArenaMapModeCard`, `ArenaSeatRosterCard`, and `ArenaDockingCard`, removes all inline map/mode/roster markup and legacy top-level nav chrome, and pins a full-width Launch & Telemetry Footer across the bottom of the viewport.

---

## 1. Frame & Slim Room Utility Bar
- **Viewport Framing:** Change the outer wrapper from `fixed inset-0 w-screen h-screen` to `h-full w-full bg-[#050811] text-slate-100 flex flex-col overflow-hidden select-none` so it sits cleanly beneath `GlobalNavHeader`.
- **Strip Global Nav Duplicates:** Remove the old `<header>` title block, `Admin` button, and `Main Menu` exit button (now owned by `GlobalNavHeader`).
- **Slim Room Sub-Bar (`shrink-0`, `h-10`):** Keep only lobby-specific controls in one tight horizontal strip:
  - Left: Room code (`roomId`), `matchMode` badge (`PVE` / `PVP`), and connection status dot (`status`).
  - Right: `Rooms` browser `<Button>`, `Field Manual` `<Button>`, and the icon-only Comms Dialogue & Audio Mute toggle buttons with `<Tooltip>`.

---

## 2. Two-Column Modular Card Workspace (`flex-1 min-h-0 overflow-y-auto`)
Replace the monolithic left panel with clean card imports inside `max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4 items-start`:
- **Left Column (`lg:col-span-5 flex flex-col gap-4`):**
  1. `<ArenaMapModeCard />` (top)
  2. `<ArenaSeatRosterCard />` (bottom)
- **Right Column (`lg:col-span-7`):**
  1. `<ArenaDockingCard />`

Remove the extracted helper functions (`getCharacterPortraitUrl`, `matchCharacterForCommander`, `RosterCharacterOption`, roster memos, and inline seat-card JSX) from `ArenaLobbyView.tsx` once moved into `ArenaSeatRosterCard.tsx`.

---

## 3. Full-Width Pinned Bottom Footer (Launch Bar — `shrink-0`)
Pin a full-width bar across the bottom of `ArenaLobbyView` (`shrink-0 px-5 py-3 bg-[#070b15]/96 border-t border-white/[0.1] flex items-center justify-between gap-4`):

### Left Zone — Basic Rules Telemetry
- Compact mono stat pills/readouts driven by `config.ruleset` and seat state:
  - **Starting Capital:** `${config.ruleset.startingResource.toLocaleString()}`
  - **Victory Goal:** `${config.ruleset.maxResourceMeter.toLocaleString()}`
  - **Ready Soldiers:** `{readySeatCount}/{mapSeats.length}`

### Center Zone — Error / Blocker Telemetry
- Combine existing blockers with `getMapModeCompatibility(selectedMap, hud.skirmishMode)` from `ArenaMapModeCard.tsx`:
  - Connection check (`status !== 'connected'`)
  - Host check (`!canManageSeats`)
  - Map & mode compatibility (`!mapCompat.compatible` → push `mapCompat.reason`)
  - Unassigned AI check (`hasUnassignedAI`)
  - Minimum players check (`readySeatCount < minPlayers`)
- **When Blocked (`!canStart`):** Render a compact amber/rose inline alert (`AlertTriangle` icon + primary blocker text, plus `+N more` if multiple) wrapped in a `<Tooltip>` that lists every active blocker cleanly.
- **When Ready (`canStart`):** Render a subtle emerald ready status (`CheckCircle2` + `"All Systems Ready"`).

### Right Zone — Launch Button
- Render the primary CTA `<Button>` (`Launch Arena Match` / `Launch Spectate Match` / `Waiting for Host...`).
- Dim and disable the button (`disabled={!canStart}`) whenever any blocker or map/mode incompatibility is active.
- Wrap the button trigger in a `<Tooltip>` when disabled so hovering the dimmed button displays the active blocker summary.

---

## 4. Preservation Checklist
- Keep the PvE / PvP Room Browser `<Dialog>` intact inside `ArenaLobbyView.tsx`.
- Update `SpacePiratesArenaView.tsx` calls from `fetchMaps('arena')` to `fetchMaps('arena', true)` so `ArenaMapModeCard` receives hydrated placements, seat anchors, and resource profiles immediately on lobby load.
- Use only existing `shadcn/ui` primitives (`Badge`, `Button`, `Dialog`, `ScrollArea`, `Tooltip`, `TooltipProvider`), `lucide-react`, and Tailwind v4 utilities.
