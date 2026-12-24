# CLI Handoff: Universal Map Builder — Bug Fixes & CAD Workflow Upgrade

**Scope:** Frontend-only (`src/services/mapService.ts` and `src/components/mapBuilder/**`).  
**Backend / DB Changes:** None. Preserve all existing PostgreSQL API payloads, `envService.ts` types, `TacticalSelect`, `FloatingWindow`, and `ChamferButton` styling tokens (`--spa-*`).

---

## 1. Root Causes Being Fixed

1. **Component #1 locked out of deletion:** Fresh drafts start with `components: []`, but every delete path (`ComponentsModal`, `BlueprintStudioView`, `BlueprintCanvas` `Delete`/`Backspace` & right-click) enforces `components.length > 1`.
2. **Left-click collision (Select vs. Place):** Clicking inside any large component (`gas_outer`, `rift_field`, `solid_core`, `nebula_blob`) or map object hijacks the click for dragging instead of placing a new child/overlapping object.
3. **Wheel collision (Zoom vs. Resize/Scale):** Scrolling over any component or map object mutates `radius`/`scale` instead of zooming the viewport.
4. **Destructive save resets:** First save (`blueprintId: 0 -> N` or `editingMapId: null -> N`) triggers canvas reset effects that snap `zoom`/`pan`, jump selection back to index `0`, and force closed floating windows back open.
5. **Input state bugs:**
   - `BufferedIntInput` overwrites canvas drags/resizes on blur with stale text.
   - `BufferedNumericInput` and `BufferedMoonNumInput` call `onCommit` unconditionally on blur, falsely setting `dirty = true`.
   - Raw `<Input type="number">` in `MapObjectPropertiesModal` and `MapObjectsModal` (`Pos X`/`Pos Y`) fights decimal typing (`0.005`) and slams cleared fields to `0`.
6. **Simulation & hit-test gaps:**
   - `handleChangeObjectType` leaves stale `physicsProfile`/`motionProfile` from the previous archetype.
   - Preview motion in `BlueprintCanvas` resets to `(0, 0)` on any draft edit because `blueprint` is in the init `useEffect` dependency array.
   - `traceTestShot` misses `comet_core`, `gas_core`, `rift_core` and only checks the first `rift_field`.
   - `1W/2W Gaps` ignores non-rock solid/core kinds.
   - `hitTestComponent` uses fixed `4` world-px padding instead of screen-space tolerance and uses `<` instead of `<=` on equal-radius ties.
   - Dragging an orbiting child in `MapComposerCanvas` doesn't sync `posX`/`posY`, so detaching `parentKey` teleports it; `p.orbitSpeed || 0.005` prevents `0` orbit speed.
   - Legacy `command_base` placements with `seatIndex === undefined` display Seat 1 visually without saving `overrides.seatIndex`.
   - Hotkey guard misses `[role="listbox"]`, `[role="option"]`, `[role="menu"]`, `[role="menuitem"]`, `[contenteditable="true"]`.
   - Permanent deletes fire immediately with no confirmation dialog.
   - `fetchMaps` swallows network/API errors and returns `[]`.

---

## 2. Implementation Plan (File-by-File)

### Phase 1 — Shared Builder Utilities (`src/components/mapBuilder/shared/`)

Create four small, reusable modules:

1. **`src/components/mapBuilder/shared/BufferedNumberInput.tsx`**
   - Unified replacement for `BufferedIntInput`, `BufferedNumericInput`, `BufferedMoonNumInput`, and raw `<Input type="number">` fields across both tabs.
   - Props: `value: number`, `onCommit: (next: number) => void`, `min?: number`, `max?: number`, `fallback?: number`, `integer?: boolean`, `allowNegative?: boolean`, `className?: string`, `ariaLabel?: string`, `disabled?: boolean`.
   - Behavior:
     - Track `userEditedRef` (set `true` only on user `onChange`, reset `false` on focus and whenever `value` prop updates externally).
     - On `onChange`: validate regex (`integer` vs decimal, `allowNegative`). Allow intermediate states (`""`, `"-"`, `"."`, `"-."`, trailing `"."`) without committing. When valid and within `[min, max]`, call `onCommit(parsed)` only if `parsed !== value`.
     - On `onBlur`: if `!userEditedRef.current`, simply sync `text` to `String(value)` and return (prevents stale text from overwriting canvas drags and prevents false `dirty` flags). Otherwise parse, clamp to `[min, max]` (falling back to `fallback ?? value`), reset `text`, and call `onCommit(clamped)` **only if `clamped !== value`**.
     - `Enter` blurs to commit; `Escape` reverts `text` to `String(value)`, clears `userEditedRef`, and blurs.

2. **`src/components/mapBuilder/shared/useUndoStack.ts`**
   - Generic hook `useUndoStack<T>(initial: T, maxDepth = 50)` returning:
     `{ state, canUndo, canRedo, push, replace, undo, redo, reset }`.
   - `push(next)`: records a new history entry and clears redo stack.
   - `replace(next)`: updates `present` in place without adding a history frame (used during continuous mouse drags so a full drag collapses into one undo step; call `push` once on drag start or commit).
   - `reset(next)`: replaces `present` and clears past/future (used on Load / New / Duplicate).

3. **`src/components/mapBuilder/shared/editorHotkeys.ts`**
   - Export `isInteractiveControlTarget(target: EventTarget | null): boolean` checking:
     `button, a, input, textarea, select, [contenteditable="true"], [role="button"], [role="switch"], [role="combobox"], [role="dialog"], [role="listbox"], [role="option"], [role="menu"], [role="menuitem"]`.
   - Export `type CanvasToolMode = 'select' | 'place'`.

4. **`src/components/mapBuilder/shared/ConfirmDeleteDialog.tsx`**
   - Reusable tactical `<Dialog>` (`border-[var(--spa-danger)]/50`) with `open`, `title`, `description`, `confirmLabel`, `busy`, `onCancel`, `onConfirm`.

---

### Phase 2 — Service Layer (`src/services/mapService.ts`)

- Add an optional `throwOnError = false` parameter to `fetchMaps(...)` (keeping existing call sites backward-compatible).
- When `throwOnError` is `true`, throw `new Error(await readErr(response, 'Failed to fetch maps'))` on non-OK HTTP responses and rethrow network errors instead of returning `[]`.

---

### Phase 3 — Tab 1: Blueprint Studio (`src/components/mapBuilder/blueprints/`)

1. **`BlueprintStudioView.tsx`**
   - Wire `useUndoStack<{ components: EnvComponentSpec[]; orbitingChildren: OrbitingChildSpec[] }>` synced with `draft` so `Ctrl+Z`/`Mod+Z` and `Ctrl+Shift+Z`/`Mod+Shift+Z` undo/redo geometry and moon edits cleanly.
   - Add `viewResetKey` state (increment **only** on `handleSelectBlueprint`, `handleCreateNew`, `handleDuplicate`, and deleting the active blueprint — **not** on `handleSave` or `handleChangeObjectType`).
   - Add `toolMode: CanvasToolMode` (`'select' | 'place'`, default `'place'` when a draft has 0 components, `'select'` when loading an existing blueprint) and `snapGrid: number` (`0 | 10 | 25`, default `0`).
   - **Allow deleting component #1:** Change `handleDeleteSelectedComponent` guard from `draft.components.length <= 1` to `draft.components.length === 0`. Keep Save button disabled when `components.length === 0`.
   - **Fix `handleChangeObjectType`:** When `draft.blueprintId <= 0` (unsaved draft), merge `physicsProfile` and `motionProfile` defaults from `createBlankBlueprint(objectType)` into the draft (and update default placeholder name if it still matches a blank default name). Expose `onApplyArchetypeDefaults` for saved blueprints in `MapObjectPropertiesModal`.
   - **Preserve view on Save:** In `loadLibrary(syncDraftId, expectedDraftVersion)`, update `draft` metadata (`blueprintId`, `isUniversal`, `ownerPlayerId`, `ownerUsername`, `boundingRadius`) without resetting `viewResetKey`, `selectedIndex`, or floating window open/closed states.
   - Add `handleDuplicateSelectedComponent` (`Mod+D`, offsets clone by `+24, +24`) and `handleNudgeSelectedComponent(dx, dy)` (Arrow keys = `1px`, `Shift+Arrow` = `10px`).
   - Gate `handleDelete` behind `ConfirmDeleteDialog` (`pendingDeleteBlueprint` state).
   - Remove unused `onBack` prop if unused in `UniversalMapBuilder.tsx` (or keep optional without lint warnings).

2. **`BlueprintCanvas.tsx`**
   - Accept `viewResetKey`, `toolMode`, `onChangeToolMode`, `snapGrid`, `onChangeSnapGrid`, `canUndo`, `canRedo`, `onUndo`, `onRedo`, `onDuplicateSelected`, `onNudgeSelected`, `onCommitHistorySnapshot`, `onReplaceComponents`.
   - **Toolbar upgrades:**
     - Segmented tool toggle: `Select (V)` / `Place (P)`.
     - `Undo` / `Redo` icon buttons.
     - `Snap` cycle toggle (`Off` / `10px` / `25px`) and `Fit` button (auto-calculates zoom to fit `boundingRadius * 2.4` and resets pan to `{ x: 0, y: 0 }`).
     - Fix `Load (N)` count to exclude `command_base` (`editableCount`) so it matches `BlueprintLibraryModal`.
   - **Explicit Select vs. Place interaction:**
     - `V` switches to `'select'`, `P` switches to `'place'`, `Escape` switches to `'select'` (or clears `selectedIndex` if already in `'select'`).
     - In `'place'` mode: left-click **always** places `placementKind` at the cursor (snapped if `snapGrid > 0`), even inside existing components. Track cursor world position and draw a translucent dashed preview circle (`COMPONENT_KIND_META[placementKind].defaultRadius`) at the cursor.
     - In `'select'` mode: left-click selects/drags component (or drags a resize handle rendered on the right edge `(c.dx + c.radius, c.dy)` of the selected component's dashed ring). Clicking empty space deselects.
     - Snapshot history once on `mousedown` before drag/resize, use `onReplaceComponents` during `mousemove`, and finalize on `mouseup`.
   - **Safe cursor-centered wheel zoom:**
     - Mouse wheel **always** zooms toward the cursor (`pan` adjusted so the world point under the mouse stays pinned).
     - `Shift + Wheel` resizes the **selected** component's `radius` (±4px, clamped `[12, 320]`) without zooming.
   - **Allow deleting component #1:** Remove `blueprint.components.length > 1` check from right-click delete and `Delete`/`Backspace` hotkey.
   - **Fix hit-testing:** Use `const hitPad = Math.max(4, 14 / zoom)` and `c.radius <= bestRad` so small parts are clickable when zoomed out and topmost overlapping parts win ties.
   - **Fix `useEffect` resets:**
     - Reset `zoom`, `pan`, `previewMotion`, `testShotMode`, `testRay` on `[viewResetKey]` only.
     - For preview motion initialization, depend only on `[previewMotion]` and read latest `blueprint.motionProfile` via a ref so live property edits don't teleport the preview back to `(0, 0)`.
   - **Fix `traceTestShot`:**
     - Check **all** `rift_field` components (not just `.find()`), tracking which rift indices have already refracted the ray.
     - Block on all solid/core kinds: `solid_rock`, `solid_core`, `resource_node`, `crater_node`, `cave_mouth`, `gas_core`, `rift_core`, `comet_core`.
   - **Fix `1W/2W Gaps` overlay:** Include all solid/core kinds (`solid_rock`, `solid_core`, `resource_node`, `crater_node`, `cave_mouth`, `gas_core`, `rift_core`, `comet_core`).
   - Replace `BufferedMoonNumInput` with shared `BufferedNumberInput`.
   - Replace local `isInteractiveControlTarget` with shared `editorHotkeys.ts` helper; add hotkeys for `v`, `p`, `escape`, `mod+z`, `mod+shift+z`, `mod+d`, and `up, down, left, right` / `shift+up, shift+down, shift+left, shift+right`.

3. **`ComponentsModal.tsx`**
   - Replace `BufferedIntInput` with shared `BufferedNumberInput` (`integer`).
   - Change `canDelete` from `components.length > 1` to `components.length >= 1`.
   - Add a `Duplicate` button alongside `Delete` in the footer when a component is selected.

4. **`MapObjectPropertiesModal.tsx`**
   - Replace all raw `<Input type="number">` fields (`scale_min`, `scale_max`, `speed_min`, `speed_max`, `spin_rate`, `min_wraps`, `max_wraps`, `refract_angle_rad`, `gravity_strength`, `gravity_radius`, `repulsion_strength`, `repulsion_radius`, `drag_factor`, `drag_max_weight`, `max_passable_weight`) with shared `BufferedNumberInput`.
   - Add a compact `"Reset Physics/Motion to Archetype Defaults"` button next to the Object Type selector for saved blueprints.

---

### Phase 4 — Tab 2: Map Composer (`src/components/mapBuilder/composer/`)

1. **`MapComposerView.tsx`**
   - Wire `useUndoStack<EditorPlacement[]>` for `placements` (`Mod+Z` / `Mod+Shift+Z`).
   - Add `viewResetKey` (increment only on `handleCreateNewMap`, `loadMapIntoEditor` when explicitly loading from Library, and deleting active map — **not** on `handleSaveMap`).
   - Add `toolMode: CanvasToolMode` (`'select' | 'place'`, default `'select'` when loading a populated map, `'place'` on a blank map) and `snapGrid: number` (`0 | 50 | 100`, default `0`).
   - Call `fetchMaps('arena', false, ..., isAdmin, true)` (with `throwOnError = true`) so `refreshAll` surfaces real API errors in `errorMsg`.
   - **Normalize `command_base` seatIndex on load:** In `loadMapIntoEditor`, if a `command_base` placement has `seatIndex === undefined`, assign the lowest unused seat `0..3` so visual badges and saved `overrides.seatIndex` always match.
   - **Preserve view & selection on Save:** After `saveUniversalMap`, update `editingMapId`, `editingMapOwnerId`, `editingMapIsUniversal`, and sync returned `placementId`s without resetting `selectedIdx`, `zoom`/`pan`, or floating window open/closed states.
   - Add `handleDuplicateSelectedPlacement` (`Mod+D`, respecting max-4 command base limit) and `handleNudgeSelectedPlacement(dx, dy)`.
   - Gate `handleDeleteMap` behind `ConfirmDeleteDialog` (`pendingDeleteMap` state).

2. **`MapComposerCanvas.tsx`**
   - Add toolbar controls: `Select (V)` / `Place (P)` toggle, `Undo` / `Redo`, and `Snap` (`Off` / `50px` / `100px`).
   - **Explicit Select vs. Place:**
     - In `'place'` mode: left-click **always** places `brushBlueprintId` at cursor (snapped if `snapGrid > 0`), even inside large objects, and draws a translucent dashed ghost radius preview at the cursor.
     - In `'select'` mode: left-click selects/drags (plus a draggable scale handle on the selected placement's dashed ring); clicking empty space deselects.
   - **Safe cursor-centered wheel zoom:**
     - Mouse wheel **always** zooms toward the cursor.
     - `Shift + Wheel` scales the **selected** placement (`±0.08`, clamped `[0.2, 4.0]`).
   - **Fix orbital child dragging:** When dragging a parented placement (`dragged.parentKey && dragged.orbitRadius > 0`), update `orbitRadius`, `angle`, **and** `posX: Math.round(targetX), posY: Math.round(targetY)` so detaching `parentKey` later preserves its visual position.
   - **Fix zero orbit speed:** In `resolvePlacementPositions`, replace `p.orbitSpeed || 0.005` with `p.orbitSpeed ?? 0.005`.
   - Reset `zoom`/`pan`/`previewMotion` only on `[viewResetKey]`.
   - Use shared `isInteractiveControlTarget` and add hotkeys (`v`, `p`, `escape`, `mod+z`, `mod+shift+z`, `mod+d`, arrow nudge).

3. **`MapObjectsModal.tsx`**
   - Replace `BufferedNumericInput` and the raw `<Input type="number">` fields for `Pos X` / `Pos Y` with shared `BufferedNumberInput`.
   - Add a `Duplicate` button alongside `Remove` in the footer.

4. **`UniversalMapBuilder.tsx`**
   - Remove duplicate `componentMeta (1).ts` if present in the repo.
   - Keep `BlueprintStudioView` props clean if `onBack` is unused.

---

## 3. Verification & Manual QA Checklist

Run type-checking and both Vite targets sequentially (do not run concurrent builds):

- `npx tsc --noEmit`
- `npm run build:player`
- `npm run build:admin`

Manual QA in browser:
1. **Tab 1 (Blank Draft):** Add Component #1 -> verify Delete button, `Del`/`Backspace`, and Right-Click all delete it cleanly back to 0 components (Save button disables at 0).
2. **Tab 1 (Overlapping Placement):** Place a `gas_outer` (R=220), stay in `Place (P)` mode, click directly inside it to place `gas_deep` and `gas_core` without dragging `gas_outer`. Switch to `Select (V)` to move/resize.
3. **Tab 1 & Tab 2 (Zoom vs. Scale):** Hover over an object and scroll wheel -> viewport zooms toward cursor without changing object size. Hold `Shift + Scroll` -> selected object resizes/scales.
4. **Tab 1 & Tab 2 (First Save):** Zoom in, pan off-center, close one floating window, and save a new draft -> verify camera, selection, and closed window state do not reset.
5. **Tab 1 & Tab 2 (Undo/Redo & Inputs):** Drag, nudge (`Arrow`/`Shift+Arrow`), duplicate (`Ctrl+D`), delete, then `Ctrl+Z` / `Ctrl+Shift+Z`. Click in/out of numeric inputs without editing -> verify `dirty` stays false. Type `0.005` into `Spin` without fighting the cursor.
6. **Tab 2 (Orbits & Deletes):** Drag an orbiting moon, then set parent to Independent -> moon stays at its visual position. Set `Orbit Spd` to `0` and preview -> moon stays stationary. Click Delete on a map or blueprint -> confirmation dialog appears before `DELETE` fires.
