# CLI Handoff (Phase 13): Decouple `SpacePiratesArenaUnitsEditor.tsx` into `unitsEditor/` Package

## Objective
Refactor `src/components/admin/SpacePiratesArenaUnitsEditor.tsx` into a modular package under `src/components/admin/unitsEditor/` matching the repo's camelCase conventions (`admin/pilotCreator/`, `admin/accountsAdmin/`, `admin/loreAI/`).

Keep a thin re-export shim at `src/components/admin/SpacePiratesArenaUnitsEditor.tsx` so `SPAAdminDashboard.tsx` and any other callers require zero import changes. Leave `UnitSizeScaleModal.tsx` at its current path (`src/components/admin/UnitSizeScaleModal.tsx`).

Preserve 100% of existing UI layout, multi-hull `drafts` map + `Save All`, `useWorkspaceDirty('units', ...)` + `onDirtyCountChange` reporting, Ctrl+K field search auto-unit/tab switching (`UNIT_FIELD_TO_TAB` + `unitExposesField`), JSONB validity locking (`invalidJsonMap`), Compare delta pills, Stationary Base bank-health gating, and `UnitSizeScaleModal` / `AdminConfirmDialog` flows.

---

## Target Directory Structure

    src/components/admin/
    ├── SpacePiratesArenaUnitsEditor.tsx       # Thin re-export shim (component + props type)
    └── unitsEditor/
        ├── index.ts                           # Public barrel (pure named re-exports)
        ├── SpacePiratesArenaUnitsEditor.tsx   # Thin orchestrator (drafts map, Ctrl+K jump, CRUD, CommitBar & modals)
        ├── unitsEditorUtils.ts                # Types, constants, UNIT_FIELD_TO_TAB, dirty-diff, metrics, template builder
        ├── UnitStatControls.tsx               # SubsystemCard, StatSliderField, StatSwitchField, StatJsonField, StatGenericBox
        ├── UnitsRosterRail.tsx                # Left rail: template add, search, 4 role pills, 2-col UnitCcgCard grid
        ├── UnitTelemetryHeader.tsx            # Sticky header: identity, Map Scale, Compare select, 4 KPI cards, 6 subsystem tabs
        └── tabs/
            ├── UnitIdentityTab.tsx            # Identity & Economy, Chassis Role Flags, Drone Fallback, Live Combat Profile Index
            ├── UnitVitalsTab.tsx              # Stationary Base notice OR Core Vitals, Armor & Quadrants, Vulnerability JSONB
            ├── UnitWeaponsTab.tsx             # Primary Armament (+ Cryo), Ballistics, Thermal & Power Grid, Payload JSONB
            ├── UnitFlightTab.tsx              # Primary Kinematics + Thrusters & Drift Physics
            ├── UnitSensorsTab.tsx             # Detection & AI Ranges + EW, Radar & Cloak
            └── UnitLogisticsTab.tsx           # Harvesting/Aura/Exotic, Deployment/Bays/Flags, Repair & Wreckage JSONB

---

## Relative Import Path Map (Verify Depths)

- **1 level deeper (`unitsEditor/*.ts(x)`)**:
  - `src/services/*` -> `../../../services/spaService`, `../../../services/pilotAdminService`
  - `src/config/*` -> `../../../config/shellStore`
  - `src/utils/*` -> `../../../utils/unitFormatting`
  - `src/components/common/*` -> `../../common/VariableInfoModal`, `../../common/UnitCcgCard`
  - `src/components/admin/*` -> `../UnitSizeScaleModal`
  - Sibling package modules -> `./unitsEditorUtils`, `./UnitStatControls`, `./UnitsRosterRail`, `./UnitTelemetryHeader`, `./tabs/...` (always import directly, never from `./index`)
- **2 levels deeper (`unitsEditor/tabs/*.tsx`)**:
  - `src/services/*` -> `../../../../services/spaService`
  - Sibling package modules -> `../unitsEditorUtils`, `../UnitStatControls`
- **Aliases (`@/lib/utils`, `@/components/ui/tooltip`, `@/components/admin/ui`)**: unchanged at all depths.

---

## Step-by-Step Implementation Spec

### 1. `unitsEditor/unitsEditorUtils.ts`
Move shared types, constants, and pure helpers verbatim:
- Types: `UnitSelectOpt`, `RosterFilter`, `UnitSubTab`, `UnitDerivedMetrics`, `FleetBenchmarks = { maxDps: number; maxEhp: number; maxMob: number; maxSns: number }`.
- Constants: `NO_COMPARE_VALUE`, `PROJ_TYPE_OPTIONS`, `PAYLOAD_TYPE_OPTIONS`, `UNIT_FIELD_TO_TAB` (all 97 core + `extendedStats` field keys), `HARVESTER_ONLY_FIELDS`, `CRYO_ONLY_FIELDS`, `WEAPON_ONLY_FIELDS`, `NON_BASE_ONLY_FIELDS`, `CORE_COMPARED_KEYS`, `EXT_COMPARED_KEYS`, `STATIONARY_BASE_HIDDEN_VITALS_FIELDS`.
- Helpers: `mergeExtStats`, `valuesDiffer`, `getDirtyFieldIds`, `isStationaryBase`, `unitExposesField`, `computeUnitMetrics`, `formatNumberCompact`, plus `buildNewUnitFromTemplate(unitClass: string, tmpl?: SPUnitTemplateSummary): SPAUnitConfig` (exact creation defaults from `handleAddUnit`).

### 2. `unitsEditor/UnitStatControls.tsx`
Move the 5 shared sharp form-control wrappers verbatim:
- `SubsystemCard` (preserving `disabledBanner` with `spa-hazard-hatch` and `opacity-50 pointer-events-none select-none` body lock).
- `StatSliderField` (preserving `isPercent` ×100 conversion, `allowUnlimited` `-1` / `→ ∞` delta, `baselineLabel`, and `extraAction` -> `utilitySlot`).
- `StatSwitchField` (wrapping `TacticalSwitchRow`).
- `StatJsonField` (preserving `useConfigFieldHighlight`, `[REVERT JSON]`, `ValidatedJsonDrawer` with `key={`${unitKey}-${fieldId}`}`, and `onValidityChange`).
- `StatGenericBox` (wrapping `TacticalField`).

### 3. `unitsEditor/UnitsRosterRail.tsx`
Extract the left `<aside className="w-[300px] xl:w-[360px] ...">`:
- Renders pinned Add Hull row (`TacticalSelect` + `Add` `DeckButton`), roster search input + clear button, 4 role filter pills (`All`, `Combat`, `Harv`, `Off` with `filterCounts`), and the scrollable 2-column `UnitCcgCard` grid.
- Preserves `footerAction` on non-base units: `data-config-field="units.isEnabled"` + `isEnabledHighlightClass` on `firstNonBaseKey`, `ConfigHelpTrigger`, `TacticalSwitch` (`handleToggleAvailable`), and Delete `DeckIconButton` (`onRequestDeleteUnit`).

### 4. `unitsEditor/UnitTelemetryHeader.tsx`
Extract the sticky `<header>` above the subsystem body:
- Defines `SUBSYSTEM_TABS` (`identity`, `vitals`, `weapons`, `flight`, `sensors`, `logistics`) and `renderCompareDelta`.
- Renders:
  - Row 1: Unit sprite / Shield fallback, Display Name, `[NW]`, `[MOBILE FLAGSHIP]` / `[CITADEL BASE]`, `[UNSAVED: N]`, `unitClass · roleTag`, `Map Scale ({px}px)` button, and `[COMPARE]` `TacticalSelect`.
  - Row 2: 4-column Derived KPI Strip (`Effective HP (EHP)` / `Health Pool` for stationary bases, `Burst / Sustained DPS`, `Economy Efficiency`, and `Range Envelope` bar with `[WPN > SNS]` badge + `OPT`/`WPN`/`VIS`/`SNS` readouts).
  - Row 3: 6-tab subsystem `<nav>` with amber dirty-dot indicators (`dirtyTabs.has(tab.id)`), calling `onSelectSubTab(tab.id)`.

### 5. `unitsEditor/tabs/`
Extract all 6 subsystem tabs verbatim, each receiving `selectedUnit`, `activeDraft`, `activeExt`, `savedExt`, `patchDraft`, and `patchExtDraft` plus tab-specific props:
- **`UnitIdentityTab.tsx`**: Also takes `activeResolvedPx`, `savedResolvedPx`, `droneFallbackOptions`, `activeMetrics`, `fleetBenchmarks`, `onOpenSizeModal`. Renders `Hull Identity & Economy` (with `Map` utility button on `units.unitSizePx`) and `Chassis Role Flags` (Chassis vs. Brain Split callout, `isHarvester` / `isCommandShip` / `unifiedVitals` switches, `defaultBaseLoopSlug` `TacticalSelect`, and `Live Combat Profile Index`).
- **`UnitVitalsTab.tsx`**: Also takes `onOpenGameModes`, `onJsonValidity`. Renders `Bank-Health Anchor` full-width card when `isStationaryBase(activeDraft)`; otherwise renders `Core Vitals & Repair`, `Armor & Directional Quadrants`, and `Subsystem Vulnerability Profile (JSONB)`.
- **`UnitWeaponsTab.tsx`**: Also takes `onJsonValidity`. Renders `Primary Armament` (preserving `canFire` -> `projType` auto-sync, `projType === 'cryo'` default cryo values, and conditional Cryo AoE block), `Ballistics & Penetration` + `Thermal & Power Grid` (both with `disabledBanner` when `!activeDraft.canFire`), and `Weapon Payload Configuration (JSONB)`.
- **`UnitFlightTab.tsx`**: Renders `Primary Kinematics` (omitting `units.speed` when `selectedUnit.isBase`) and `Thrusters & Drift Physics`.
- **`UnitSensorsTab.tsx`**: Renders `Detection & AI Ranges` and `EW, Radar & Cloak`.
- **`UnitLogisticsTab.tsx`**: Also takes `onJsonValidity`. Renders `Harvesting, Aura & Special Systems` (preserving non-harvester `spa-hazard-hatch` banner locking cargo/harvest/resourceType fields), `Deployment, Bays & Flags`, and `Repair & Wreckage Profiles (JSONB)`.

### 6. Orchestrator, Barrel & Shim
- **`unitsEditor/SpacePiratesArenaUnitsEditor.tsx`**:
  - Exports `SpacePiratesArenaUnitsEditorProps` and `SpacePiratesArenaUnitsEditor`.
  - Owns `selectedTemplate`, `selectedUnitClass`, `activeSubTab`, `compareUnitClass`, `drafts` (`draftsRef`), `sizeModalUnitClass`, `pendingDeleteUnit`, `invalidJsonMap` (reset on `selectedUnitClass` change), `busyKey`, `statusMsg`, `errorMsg`, `rosterSearch`, `rosterFilter`, `droneFallbackDoctrines`, and `inspectorScrollRef`.
  - Keeps `useWorkspaceDirty('units', dirtyUnitCount)`, `onDirtyCountChange` sync + unmount cleanup, Ctrl+K `highlightedFieldId` navigation effect (`units.isEnabled` + `UNIT_FIELD_TO_TAB` + `unitExposesField`), `fleetBenchmarks`, `patchDraft`, `patchExtDraft`, `discardDraft`, `handleAddUnit`, `handleToggleAvailable`, `handleSaveUnit`, `handleSaveAllUnits`, and `handleConfirmDeleteUnit`.
  - Renders `<UnitsRosterRail/>`, `<UnitTelemetryHeader/>`, scrollable active subsystem tab (`UnitIdentityTab`..`UnitLogisticsTab`), `<WorkbenchCommitBar/>`, `<AdminConfirmDialog/>`, and `<UnitSizeScaleModal/>` (`../UnitSizeScaleModal`).
- **`unitsEditor/index.ts`**:
  - `export { SpacePiratesArenaUnitsEditor, type SpacePiratesArenaUnitsEditorProps } from './SpacePiratesArenaUnitsEditor';`
- **`src/components/admin/SpacePiratesArenaUnitsEditor.tsx`**:
  - Replace body with:
    `export { SpacePiratesArenaUnitsEditor, type SpacePiratesArenaUnitsEditorProps } from './unitsEditor';`

---

## Invariants & Guardrails
- **Multi-Hull `drafts` & `Save All`**: Keep `drafts` and `draftsRef` in the orchestrator so editing multiple units before clicking `Save All` in `WorkbenchCommitBar` remains intact.
- **Ctrl+K Field Search & Scroll**: Preserve every `fieldId` / `data-config-field` string across all 6 tabs and `UnitsRosterRail` (`units.isEnabled`), plus the auto-unit-selection fallback in `unitExposesField`.
- **JSONB Save Lock**: Keep `handleJsonValidity` wired on all 4 JSONB fields (`subsystemVulnerabilityMask`, `payloadConfig`, `repairResourceRequirementMask`, `wreckageProfile`) and reset `invalidJsonMap` when switching hulls.
- **Stationary Base Vitals Gate**: Keep `isStationaryBase(activeDraft)` hiding static shield/hull/armor controls and showing the `Bank-Health Anchor` card with `onOpenGameModes`.

---

## Verification & Repo Map Sync
1. Run `npx tsc --noEmit` to confirm zero TypeScript or relative import-path errors across `unitsEditor/`, `unitsEditor/tabs/`, and `SPAAdminDashboard.tsx`.
2. Run `npm run build` to verify Vite bundling succeeds cleanly (both player and admin builds).
3. Apply a surgical diff to `REPO_MAP.md` under `Components -> Store & Admin` to document `SpacePiratesArenaUnitsEditor.tsx` as a shim pointing to `unitsEditor/` (`unitsEditorUtils`, `UnitStatControls`, `UnitsRosterRail`, `UnitTelemetryHeader`, `tabs/`).
4. Smoke-test in Admin Dashboard -> Units Editor:
   - Filter roster (`All`, `Combat`, `Harv`, `Off`, search), toggle unit availability, add/remove a hull, and open `Map Scale` (`UnitSizeScaleModal`).
   - Select a Compare hull and verify KPI delta badges update live while dragging sliders across all 6 tabs; verify `WPN > SNS` warning and Stationary Base `Vitals` notice.
   - Modify 2+ hulls, verify dirty dots on tabs + `Save All` in `WorkbenchCommitBar`, test invalid JSONB locking save, and test Ctrl+K search jumping to a Cryo or Harvester field.
