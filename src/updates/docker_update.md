# CLI Handoff: ArenaDockingCard Compact Visual Upgrade

## Target File
- `src/components/spacePiratesArena/ArenaDockingCard.tsx`

## Goal
Refactor `ArenaDockingCard` into a tight, compact, clutter-free tactical docking panel while preserving all existing state management, validation, tooltips, Rapid Dock dialog behavior, and save/loadout logic.

---

## 1. Header & Compact Battalion Toggle (`I / II`)
- **Remove Redundant Header Chrome:**
  - Shorten the title from `Fleet Docking & Grouping Studio` to `Fleet Dock`.
  - Remove the subtitle (`2 Battalions × 4 Squads...`).
  - Remove the duplicate `Slot 0X` badge (already indicated by the `01–05` slot switcher).
- **Consolidate Battalion Toggle into the Header:**
  - Remove the dedicated inner battalion tab header bar and the `"Click empty slots to dock"` helper text.
  - Replace the wide `Battalion I · Keys 1–4` / `Battalion II · Keys 5–8` triggers with a compact segmented toggle labeled **`I`** and **`II`** placed inline in the main header (or a single slim control row).
  - Keep a tooltip on `I` and `II` showing the hotkey range and active squad count (e.g., `Battalion I · Keys 1–4 (2/4)` and `Battalion II · Keys 5–8 (1/4)`).
  - Preserve the Battalion II visual distinction (black-bordered / subtle ring accent on the `II` trigger and bay container).
- **Tighten Utility Controls:**
  - Convert the `Starter` preset button to an icon-only button (`RotateCcw`) while keeping its existing tooltip.
  - Keep the loadout name `Input`, `01–05` slot `ToggleGroup`, `Starter` button, and `Save` button aligned on one compact row.

---

## 2. Locked-Geometry, Sprite-Only Docking Slots
- **Fixed Slot Geometry:**
  - Keep the `grid-cols-5 gap-1.5` layout per squad.
  - Lock **both empty and filled slots** to an identical fixed height (`h-12` or `h-14`), `w-full`, `relative`, and `overflow-hidden` so slot size and row height never shift when docking or undocking units.
- **Empty Slot State:**
  - Remove the `"Dock"` text label.
  - Render a clean dashed bay with a centered, low-contrast `+` icon that highlights cyan on hover.
  - Clicking opens the existing Rapid Dock `<Dialog>` for that squad.
- **Filled Slot State (Sprite-Only):**
  - Remove the unit name, `$cost`, and `weightClass` text from inside the docking slot. All unit stats remain in the existing `UnitTelemetryTooltipBody` hover `<Tooltip>`.
  - Center the unit sprite inside the slot (`object-contain`, sized to ~75% of slot height, e.g., `size-9` or `size-10`) with a subtle hover lift (`group-hover/slot:scale-110 transition-transform`).
  - If `spriteUrl` is unavailable, render a centered 2–3 character uppercase monogram fallback.
  - Keep the squad-colored border accent on filled slots.
- **Hover-Revealed Corner Actions (`group/slot`):**
  - **Squad Leader (`Star`, top-left corner):**
    - When `isLeader` is `true`: always visible at rest as a crisp, compact amber corner badge/icon.
    - When `isLeader` is `false`: hidden at rest (`opacity-0`), fading in on slot hover or keyboard focus (`group-hover/slot:opacity-100 focus-visible:opacity-100`) to promote that unit to leader.
  - **Undock (`X`, top-right corner):**
    - Hidden at rest (`opacity-0`), fading in on slot hover or keyboard focus (`group-hover/slot:opacity-100 focus-visible:opacity-100`) with a subtle rose hover state.
  - Call `e.stopPropagation()` on both corner buttons and preserve `aria-label` attributes.

---

## 3. Streamlined Squad Rows
- **Replace Full-Row Color Wash:**
  - Remove the full-row tinted hex background (`sqStyle.hex + '14'`).
  - Use a clean, dark hangar bay surface with a crisp 2–3px left-edge accent bar in `sqStyle.hex` (preserving the black-border ring cue for Battalion II squads).
- **Merged Hotkey Chip:**
  - Combine the separate color swatch square and `[sqId]` label into a single compact, solid-colored hotkey chip (`1`–`8`) with high-contrast text.
- **Ghost Squad Name Input:**
  - Make the squad name `Input` borderless and transparent at rest so it reads like clean UI typography, revealing a subtle border/background only on hover or focus.
- **Trim Right-Side Metadata:**
  - Remove the redundant `X/5` unit count text (the 5 fixed bays below already show occupancy visually).
  - Keep the compact `$cost` readout and the Formation / Doctrine `Select` controls (tightening widths where possible without clipping labels).
  - Reveal the `Trash2` clear-squad button subtly on squad-row hover (`opacity-0 group-hover/squad:opacity-100 focus-visible:opacity-100`) when the squad has units.

---

## 4. Constraints & Preservation Checklist
- Do **not** alter props (`ArenaDockingCardProps`), state hooks, dirty-state slot-switch confirmation, harvester validation, or `saveSPALoadout` payload logic.
- Keep `UnitTelemetryTooltipBody` intact and attached to every filled docking slot and Rapid Dock unit card.
- Keep the Rapid Dock 2-column `<Dialog>` picker unchanged.
- Use existing `shadcn/ui` primitives, `lucide-react` icons, and Tailwind v4 utilities only—no new dependencies.
