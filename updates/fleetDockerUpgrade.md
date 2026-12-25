# CLI Handoff: Fleet Dock Pilot Card Thumbnails & Floating Ship Sprites

## Goal
Update the fleet dock bays across **Space Pirates Arena** so each docked slot renders the actual pilot card thumbnail at a sizable 2:3 scale (matching the live preview scale in `SPAPilotCreatorPanel.tsx`) with the docked ship sprite floating over it just large enough to stay recognizable.

## In-Scope Files (Attached)
- `src/components/common/FleetDockCard.tsx` *(referenced; not attached in this turn)*
- `src/components/campaign/CuratedLoadoutOverlay.tsx`
- `src/components/admin/SpacePiratesArenaLoreAIEditor.tsx`
- `src/components/spacePiratesArena/ArenaDockingCard.tsx`
- `src/components/common/PilotCcgCard.tsx` *(visual reference for 2:3 card framing, rank/faction colors, and URL resolution)*
- `src/components/admin/SPAPilotCreatorPanel.tsx` *(reference for the sizable live 2:3 preview scale)*

## Implementation Requirements

### 1. Shared Bay Renderer in `FleetDockCard.tsx`
- Extract a single reusable bay card component (e.g., `PilotBayCard`) inside `FleetDockCard.tsx` rather than duplicating card/sprite markup across overlays and editors.
- Use `PilotCcgCard.tsx` conventions for media resolution (`resolveNarrativeMediaUrl`), framing transforms (`buildSpriteTransformStyle` + `mergeSpriteFraming` with `defaultSpriteFraming(false)`), and DB-driven frame/rail colors (`cardFrameColor` / `rank.accentColor` fallback).
- Render the docked ship sprite (`getUnitSpriteUrl(unitClass)`) as a floating overlay over the lower/corner clear zone of the card with a dark gradient scrim so both the pilot face and hull silhouette remain legible without hiding the portrait center.
- Keep a clean Drone / unassigned fallback when no pilot is slotted, and surface `slotErrors` via border/badge treatment without blocking hover telemetry tooltips.

### 2. Sizable 2:3 Card Sizing & Layout
- Size bay cards to match the sizable 2:3 proportions seen in `SPAPilotCreatorPanel.tsx` (responsive `aspect-[2/3]` widths rather than cramped square/micro slots).
- Switch inner squad bay containers from tight fixed-width rows to responsive wrapping grids (`flex-wrap` or auto-fill `minmax`) so cards do not clip or compress on desktop or laptop viewports.
- Preserve `readOnly` vs. interactive behaviors (`onOpenPilotEnlistment`, `onClearPilot`, `resetKey`, `statusToast`, and `pilotDock`).

### 3. Consumer Wiring & Column Proportions
- **`CuratedLoadoutOverlay.tsx`**: Widen the left fleet dock column (e.g., `lg:col-span-8`) and narrow the right hull authorization/unlock rail (e.g., `lg:col-span-4`) so sizable 2:3 bay cards have breathing room.
- **`ArenaDockingCard.tsx`**: Ensure `pilotDock` and slot-header context stay consistent across configured and empty states, and verify parent lobby containers do not clip `aspect-[2/3]` cards.
- **`SpacePiratesArenaLoreAIEditor.tsx`**: Confirm the `dossierTab === 'fleet-dock'` `FleetDockCard` instance inherits the new card size, `renderSquadTopRightExtras` (`wt` / `s` inputs), and `getSquadFieldBindings` without layout overflow.

## Verification Checklist
1. Inspect `src/components/common/FleetDockCard.tsx` to confirm exact bay slot prop names and `PilotEnlistmentModal` integration before editing.
2. Run `npx tsc --noEmit` and the frontend production build (`npm run build` / `vite build`).
3. Visually verify all three surfaces in Chrome:
   - Admin Lore & AI Editor → `Fleet Dock` tab
   - Arena Lobby → `ArenaDockingCard`
   - Campaign → `CuratedLoadoutOverlay`
4. Confirm zero regressions in pilot validation (`validateFleetPilots`), `GADM` badges, and squad cost/conflict indicators.
