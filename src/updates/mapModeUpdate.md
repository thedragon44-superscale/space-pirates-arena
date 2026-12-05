# CLI Handoff: ArenaMapModeCard (Unified Skirmish Mode & Arena Map Card)

## Target Files
- **New Component:** `src/components/spacePiratesArena/ArenaMapModeCard.tsx`
- **Shared Helper (optional or exported from `ArenaMapModeCard.tsx`):** `getMapModeCompatibility(map, mode)`
- **Shared Canvas:** Reuse `<MapPreviewCanvas />` (extracted to `src/components/common/MapPreviewCanvas.tsx` so both `MapPickerModal` and `ArenaMapModeCard` share the exact same scale-model renderer).

## Goal
Decouple the Skirmish Mode selector and Arena Map display from `ArenaLobbyView.tsx` into a single, compact tactical card using existing `shadcn/ui` primitives (`Select`, `Badge`, `Button`, `Tooltip`), `lucide-react`, and Tailwind v4.

---

## 1. Data-Driven Skirmish Mode Dropdown (`<Select>`)
- Define a scalable `SKIRMISH_MODE_OPTIONS` array so future modes can be added without refactoring JSX:
  - `SkirmishMode.BaseDefense`: label `"Base Defense"`, dotColor `#22d3ee`, description `"Stationary Command Bases at each map anchor. Requires a map with Base Anchors."`
  - `SkirmishMode.FlagshipBattle`: label `"Flagship Battle"`, dotColor `#fbbf24`, description `"Mobile Flagships at each map anchor."`
- **Top Control Strip:**
  - Left: Compact label (`Skirmish Mode`) + a small `Info` icon wrapped in `<Tooltip>` displaying the active mode's rule description (keeps the header single-line and clutter-free).
  - Right: `<Select>` dropdown showing the active mode's colored dot and label.
  - Disable the `<Select>` cleanly when `!canManageSeats` (non-host players see the active mode read-only).

---

## 2. Active Map Scale-Model Banner
- Directly below the mode strip, render a fixed-height (`h-28` or `h-32`) `relative overflow-hidden` map preview container:
  - **Background Canvas:** Render `<MapPreviewCanvas map={selectedMap} />` filling the container (`absolute inset-0`).
  - **Readability Scrim:** Layer `bg-gradient-to-b from-[#040814]/80 via-[#040814]/20 to-[#040814]/92` over the canvas.
  - **Left Edge (Resource Profile):** Vertical stack of colored resource dots (only for resources present on the map) with integer `%` inside each dot and a `<Tooltip>` showing resource name + exact percentage.
  - **Top-Left Overlay:** Faction seats `<Badge>` (e.g., `2P` / `4P` from `mapSeatCount` / `seatAnchors.length`).
  - **Bottom-Left Overlay:** Map Name (bold display font, truncated cleanly) + Static vs. Floating split (`{placementCount} Static · {maxFloatingObjects} Float`). Do **not** display `width × height`.
  - **Bottom-Right Overlay:** `Change Map` (or `Choose Map` when no map is selected) `<Button>` visible when `canManageSeats && onOpenMapPicker`.
- **Empty State (No Map Selected):** Dashed dark bay with amber border, `"No Arena Map Selected"` text, and `Choose Map` button.

---

## 3. Mode ↔ Map Compatibility & Launch Blocking
- Export a pure helper `getMapModeCompatibility(map: MapDefinition | null, mode: SkirmishMode): { compatible: boolean; reason: string | null }`:
  - If `!map`: `{ compatible: false, reason: 'Choose an Arena map' }`.
  - If `mode === SkirmishMode.BaseDefense` and `(map.baseCount ?? 0) <= 0`: `{ compatible: false, reason: 'Selected map has no Base Anchors for Base Defense' }`.
  - Otherwise: `{ compatible: true, reason: null }`.
- **When Incompatible:**
  - **Do NOT auto-switch the map.** Keep the currently selected map visible in the banner.
  - Shift the banner/card border to amber/rose (`border-rose-400/70`).
  - Render a compact inline warning bar inside the card with an `AlertTriangle` icon + short message (`Incompatible with Base Defense`), wrapped in a `<Tooltip>` explaining the exact requirement.
- **Parent / Launch Bar Integration:**
  - Pass `compatible` / `reason` into `ArenaLobbyView`'s `canStart` and `startBlockers` so the Launch button is automatically dimmed (`disabled`) and the incompatibility error is displayed in the launch error telemetry area.

---

## 4. Props Interface
```ts
export interface ArenaMapModeCardProps {
  selectedMap: MapDefinition | null;
  skirmishMode: SkirmishMode;
  mapSeatCount: number;
  canManageSeats: boolean;
  onSetSkirmishMode?: (mode: SkirmishMode) => void;
  onOpenMapPicker?: () => void;
}
