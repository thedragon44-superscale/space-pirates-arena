# CLI Handoff: Unified Global Navigation Header (`GlobalNavHeader`)

## Goal
Replace all per-view navigation headers (`MenuHeader` and local "Back to Menu" bars) with a single, fixed-height `GlobalNavHeader` mounted at the `App.tsx` shell level. All navigation controls stay in identical positions across every non-match viewport.

---

## 1. New Component: `src/components/common/GlobalNavHeader.tsx`
Build a single-row, compact (`h-11`, `shrink-0`) tactical header using existing `shadcn/ui` primitives (`Button`, `Tooltip`, `Badge`) and `lucide-react` icons.

### 3-Zone Layout
1. **Left Zone — Home Anchor + Submode Tag**
   - Clickable button containing `spa_icon.png` (`size-5`) + app title (`Space Pirate's Arena` or compact `SPA`).
   - Always navigates to `MainMenu`.
   - When a `submodeTag` is active, render a subtle divider and mono tag beside the title (e.g., `/ Lobby`, `/ Campaign`, `/ Blueprints`, `/ Composer`, `/ Admin`, `/ Campaign Studio`, `/ Developer Tuning`).

2. **Center Zone — Player-Accessible Modes Only**
   - Fixed 2-item segmented nav: **`Arena`** and **`Campaign`**.
   - Visually highlight the active mode.
   - Do **not** place Map Builder or Admin in this bar (keeps the global nav clean for player-only packaging; those remain accessible from `MainMenu`).

3. **Right Zone — Identity & Global Utilities**
   - **Username:** Compact static user chip/pill displaying the logged-in username.
   - **Settings (`Developer Tuning`):** Compact icon button (`SlidersHorizontal` or `Settings`) with tooltip `"Developer Tuning"` that opens/navigates to `DeveloperSettingsDashboard`.
   - **Global Help Modal (`?`):** Compact icon button (`HelpCircle`) with tooltip `"Variable & Config Reference"` that opens `VariableInfoModal` globally from any screen.
   - **Logout:** Dedicated compact icon button (`LogOut`) with tooltip `"Log Out"` and subtle rose hover highlight, placed at the far right edge.

---

## 2. Shell Integration & Visibility Rules (`src/App.tsx`)
- **Viewport Framing:**
  - Wrap the app root in `h-screen w-screen flex flex-col overflow-hidden`.
  - Render `<GlobalNavHeader />` once at the top when visible.
  - Render the active screen inside `<main className="flex-1 min-h-0 overflow-hidden">` so every viewport fills the exact remaining height without double scrollbars or layout shifts.
- **Auto-Hide Conditions (Do NOT render `GlobalNavHeader` when):**
  - User is on `LoginScreen` (unauthenticated).
  - An active match canvas (`ArenaViewport`) is running.
  - `FullStageCutsceneOverlay` is playing.
- **Submode Tag State:**
  - Track `submodeTag: string | null` in `App.tsx` (or a lightweight Zustand shell store) and pass a setter/callback down so nested studios (`UniversalMapBuilder`, `SPAAdminDashboard`, `CampaignBuilderStudio`) can update the header tag dynamically (e.g., `Blueprints` vs. `Composer`, `Units` vs. `Lore & AI`).
- **Unsaved-Changes Navigation Guard:**
  - Support an optional `navigationGuard` check before switching views or logging out from `GlobalNavHeader` so dirty editors (`ArenaDockingCard`, `MapComposerView`, `SPAAdminDashboard`) prompt before discarding unsaved edits.

---

## 3. Viewport Cleanup (Strip Redundant Nav Controls)
Audit and remove all top-level navigation bars, `"Back to Menu"` buttons, duplicate username readouts, and duplicate Settings / `?` Help / Logout triggers from the following views (preserving each screen's internal sub-tabs and workspace toolbars):

- `src/components/system/MainMenu.tsx` — Keep mode cards and layout intact; strip only nav chrome now owned by `GlobalNavHeader`.
- `src/components/spacePiratesArena/SpacePiratesArenaView.tsx` & `ArenaLobbyView.tsx` — Strip lobby top nav / back-to-menu controls; ensure `ArenaViewport` hides `GlobalNavHeader` when in-match.
- `src/components/campaign/CampaignModeView.tsx` — Strip top nav / back-to-menu controls; ensure `FullStageCutsceneOverlay` hides `GlobalNavHeader`.
- `src/components/mapBuilder/MapBuilderSelect.tsx`, `UniversalMapBuilder.tsx`, `blueprints/BlueprintStudioView.tsx`, `composer/MapComposerView.tsx` — Strip back-to-main-menu headers; keep internal Blueprints/Composer switcher and canvas toolbars, and report active submode tag to `GlobalNavHeader`.
- `src/components/admin/SPAAdminDashboard.tsx`, `campaign/CampaignSelect.tsx`, `campaign/CampaignBuilderStudio.tsx` — Strip back-to-menu headers; keep internal admin/campaign tabs and report active submode tag.
- `src/components/system/DeveloperSettingsDashboard.tsx` — Strip back-to-menu header.
- `src/components/common/MenuHeader.tsx` — Remove once all imports are migrated to `GlobalNavHeader`.

---

## 4. Constraints
- Use only existing `shadcn/ui` primitives, `lucide-react` icons, `zustand` (if used for shell state), and Tailwind v4 utilities.
- Keep `MainMenu` routing for Map Builder and Admin fully functional.
- Ensure `VariableInfoModal` is mounted once at the shell level (`App.tsx`) so the global `?` button works identically across every viewport.
