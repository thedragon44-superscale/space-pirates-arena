# CLI Handoff (Phase 10): Decouple `SPAPilotCreatorPanel.tsx` into `pilotCreator/` Package

## Objective
Refactor `src/components/admin/SPAPilotCreatorPanel.tsx` into a modular package under `src/components/admin/pilotCreator/` matching the repo's camelCase conventions (`admin/campaign/`, `admin/ui/`).

Keep a thin re-export shim at `src/components/admin/SPAPilotCreatorPanel.tsx` so `SPAAdminDashboard.tsx` and any other callers require zero import changes. Leave sibling panels (`SPAPilotPacksEditor.tsx`, `PilotCosmeticKitStudio.tsx`, `UnitStatModifiersEditor.tsx`) at their current paths.

Preserve 100% of existing UI layout, dirty-field `MOD` undo pills, `useWorkspaceDirty` / `useNavigationGuard` protection, `UnsavedChangesGuardDialog`, `AdminConfirmDialog`, MinIO upload + AI alpha-cutout configs, rank-gated kit pruning, Grand Admiral evo blocks, and `cosmeticKitDraft` / `invalidateSkinnedThumbnailCache` sync.

---

## Target Directory Structure

    src/components/admin/
    ├── SPAPilotCreatorPanel.tsx              # Thin re-export shim (component + props type)
    └── pilotCreator/
        ├── index.ts                          # Public barrel
        ├── SPAPilotCreatorPanel.tsx          # Thin orchestrator (catalog/kits state, subTab router, dirty guard, shared dialogs)
        ├── pilotCreatorUtils.ts              # Shared types, enum constants, empty* factories, rank eligibility & validation helpers
        ├── PilotEvoTreeTab.tsx               # Sub-tab 'evo': edge builder, Grand Admiral guard, active linear chains
        ├── studio/
        │   ├── PilotLibraryRail.tsx          # Col 1: search, faction/rank filters, 2:3 card grid, 5-Rank Squad TX generator
        │   ├── PilotPreviewColumn.tsx        # Col 2: CCG/ART toggle, Portrait/Backdrop media slots, Frame/Rail color overrides
        │   └── PilotInspectorPane.tsx        # Col 3: header actions + 8-tab TacticalTabBar inspector
        └── catalog/
            ├── PilotCatalogTab.tsx           # Sub-tab 'catalog' switcher (ranks | doctrines | skills | perks) + doctrineCounts
            ├── RanksCatalogEditor.tsx        # Ranks list, doctrine-count jump pills, SVG symbol & metallic color editor
            ├── DoctrinesCatalogEditor.tsx    # Filter pills, 7 TacticalSliderFields, guarded Ensign/Drone fallback switches
            ├── SkillsCatalogEditor.tsx       # Skills CRUD + UnitStatModifiersEditor
            └── PerksCatalogEditor.tsx        # Perks CRUD + UnitStatModifiersEditor

---

## Relative Import Path Map (Verify Depths)

- **1 level deeper (`pilotCreator/*.ts(x)`)**:
  - `src/config/*` -> `../../../config/shellStore`
  - `src/services/*` -> `../../../services/spaService`, `../../../services/pilotAdminService`
  - `src/renderer/*` -> `../../../renderer/webgl2/cosmeticKitLut`, `../../../renderer/webgl2/shipThumbnailBaker`
  - `src/utils/*` -> `../../../utils/unitStatModifiers`
  - `src/components/campaign/*` -> `../../campaign/factionStyles`
  - `src/components/common/*` -> `../../common/RankSymbolIcon`
  - `src/components/admin/*` -> `../AdminNavDrawer`, `../SPAPilotPacksEditor`
- **2 levels deeper (`pilotCreator/studio/*.tsx` and `pilotCreator/catalog/*.tsx`)**:
  - `src/services/*` -> `../../../../services/spaService`, `../../../../services/pilotAdminService`
  - `src/utils/*` -> `../../../../utils/unitStatModifiers`
  - `src/components/campaign/*` -> `../../../campaign/factionStyles`
  - `src/components/barracks/*` -> `../../../barracks/PilotCollectorCard`
  - `src/components/common/*` -> `../../../common/PilotCcgCard`, `../../../common/RankSymbolIcon`, `../../../common/color/ColorSwatchPicker`
  - `src/components/admin/*` -> `../../PilotCosmeticKitStudio`, `../../UnitStatModifiersEditor`
  - Sibling package utils -> `../pilotCreatorUtils`
- **Aliases (`@/components/ui/...`, `@/components/admin/ui`, `@/lib/utils`)**: unchanged at all depths.

---

## Step-by-Step Implementation Spec

### 1. `pilotCreator/pilotCreatorUtils.ts`
Move shared types, constants, factories, and pure validators verbatim:
- Types: `PilotInspectorTab`, `PendingConfirmDelete`, `DoctrineFilterKey`, `StatusBanner = { kind: 'ok' | 'err'; text: string }`.
- Constants: `PLACEMENT_OPTIONS`, `BRAIN_LAYERS`, `TARGET_PRIORITIES`, `TACTICAL_MANEUVERS`, `MACRO_OBJECTIVES`, `FORMATION_SHAPES`, `SKILL_TRIGGERS`, `SKILL_SCOPES`, `PERK_CATEGORIES`, `PERK_SCOPES`, `fieldLabelCls`, `inputCls`, `monoInputCls`.
- Factories: `emptyPilot`, `emptyDoctrine`, `emptySkill`, `emptyPerk`.
- Helpers: `formatEnumLabel`, `isDegradedOfficerDefault`, `isPersonalOrOfficerDoctrine`, `validateDoctrineDraft`, `isDoctrineEligibleForRank`, `isSkillEligibleForRank`, `isPerkEligibleForRank`, `normalizeComparableField`.

### 2. `pilotCreator/studio/`
- **`PilotLibraryRail.tsx`** (Col 1: `lg:w-[248px] xl:w-[280px]`):
  - Owns `searchFilter`, `libraryRankFilter`, `libraryFactionFilter`, `batchBaseSlug`, `batchBaseName`, and `batchFaction` locally so typing or filtering does not re-render the inspector or live card preview.
  - Computes `filteredPilots` (sorted by `rankOrder DESC`, then `name ASC`) and renders the `[PILOT LIBRARY]` header + `New` button, search input, faction `TacticalSelect`, rank filter chips (`ALL` + `catalog.ranks`), 2-column `PilotCcgCard` (`compact`) grid, and `[5-RANK SQUAD TX]` generator calling `saveAdminPilotBatch(...)`.
- **`PilotPreviewColumn.tsx`** (Col 2: `lg:w-[232px] xl:w-[260px]`):
  - Owns `previewCardMode` (`'ccg' | 'collector'`) locally.
  - Renders `[LIVE 2:3 PREVIEW]` header with `CCG / ART` `ToggleGroup`, `<PilotCcgCard/>` / `<PilotCollectorCard/>`, Portrait `TacticalMediaSlot` (preserving `alphaCutout={{ defaultMode: 'ai', defaultAspect: 'portrait_3_4', maxDim: 1024 }}`), Backdrop `TacticalMediaSlot`, and `[CARD COLOR OVERRIDES]` (`FRAME` / `RAIL` `ColorSwatchPicker` + inherit reset buttons).
- **`PilotInspectorPane.tsx`** (Col 3: fluid right pane):
  - Renders pilot header (`RankSymbolIcon`, display title/rank summary, `Grant +1` and `Delete` buttons when `pilotDraft.pilotId > 0`), `TacticalTabBar` (8 tabs with `cosmeticKitDraft` + equipped count badges), and all 8 tab bodies:
    - `identity`: dirty-field `MOD` undo pills (`isPilotFieldDirty`), inputs, rank/faction `TacticalSelect`s, bio `Textarea`.
    - `framing`: `<SpriteFramingDeck/>`.
    - `cosmetics`: `<PilotCosmeticKitStudio/>` (`../../PilotCosmeticKitStudio`).
    - `combat`: preferred unit class, formation placement, Admiral-tier `commandShipAuxCap` / `commandShipAuxUnitClass` (`spa-hazard-hatch` when `!canConfigureAux`).
    - `comms`: `commsPackKey`, `isStarter`, `isEnabled` `TacticalSwitchRow`s.
    - `doctrines`, `skills`, `perks`: rank-filtered toggle grids (`legalDoctrines`, `legalSkills`, `legalPerks`).

### 3. `pilotCreator/PilotEvoTreeTab.tsx`
Extract `subTab === 'evo'`:
- Owns `evoSourceId`, `evoTargetId`, `evoDupeCost`, `evoTier1`, `evoTier2`, `evoTier3`, `evoValidationError` (blocking `grand_admiral`, `!canEvolveInto`, and non-upward promotions), `evoChains` memo (with cycle guards), `handleSaveEvoEdge`, and `handleDeleteEvoEdge` (with `InlineConfirmArm`).

### 4. `pilotCreator/catalog/`
- **`RanksCatalogEditor.tsx`**: Ranks list with `RankSymbolIcon` medallions and clickable doctrine-count jump pills (`personal`/`officer`, `+degraded`, `+drone`, `View all ->` invoking `onJumpToDoctrines(filter)`), plus rank editor (SVG symbol, Primary/Secondary Metallic `ColorSwatchPicker`, squad/battalion/fleet caps, `canPilotCommandShip`, `canEvolveInto` disabled for `grand_admiral`, `saveAdminPilotRank`).
- **`DoctrinesCatalogEditor.tsx`**: Filter pills (`All`, per-rank `rank:N`, `Degraded Defaults`, `Drone Fallbacks`), doctrine list with badges, 2-col editor with 7 `TacticalSliderField`s, guarded `isEnabled` / `isEnsignDefault` / `isDroneFallback` switches (`layerHasOtherEnsignDefault` check), `validateDoctrineDraft`, `saveAdminDoctrine`, and `onRequestDelete`.
- **`SkillsCatalogEditor.tsx`**: Skills list + editor + `<UnitStatModifiersEditor context="skill"/>` + `saveAdminSkill` + `onRequestDelete`.
- **`PerksCatalogEditor.tsx`**: Perks list + editor + `<UnitStatModifiersEditor context="perk"/>` + `saveAdminPerk` + `onRequestDelete`.
- **`PilotCatalogTab.tsx`**: Owns `catalogView` (`'ranks' | 'doctrines' | 'skills' | 'perks'`), `doctrineFilter`, `rankDraft`, `doctrineDraft`, `skillDraft`, `perkDraft`, and `doctrineCounts` memo. Resets `doctrineDraft` / `skillDraft` / `perkDraft` to empty when a deleted record's ID is no longer present in `catalog`.

### 5. Orchestrator, Barrel & Shim
- **`pilotCreator/SPAPilotCreatorPanel.tsx`**:
  - Exports `SPAPilotCreatorPanelProps` and `SPAPilotCreatorPanel`.
  - Owns `catalog`, `loading`, `busy`, `statusMsg`, `cosmeticKits`, `cosmeticKitDraft`, `cosmeticKitDirty`, `lastSyncedKitKeyRef`, `pilotDraft`, `inspectorTab`, `pendingConfirmDelete`, `pendingPilotSwitch`.
  - Computes `effectiveFactions`, `factionsByKey`, `nationLabelsByKey`, `ranksBySlug`, `pilotsById`, `doctrinesById`, `skillsById`, `perksById`, `unitModifierRegistry` / `unitModifierRegistryMap`, `pilotDirtyCount`, `pilotInvalidReason`, and rank-eligible sets.
  - Keeps `useWorkspaceDirty('pilot-editor', ...)`, `useNavigationGuard('pilot-editor', ...)`, `handleRankChange` (pruning ineligible kit items), `handleSavePilot` (normalizing framing + cosmetic kit + calling `invalidateSkinnedThumbnailCache()`), `handleGrantPilotToSelf`, `executeConfirmedDelete`, and `requestSelectPilot`.
  - Routes `subTab`:
    - `'editor'` -> `<PilotLibraryRail/>`, `<PilotPreviewColumn/>`, `<PilotInspectorPane/>`, `<WorkbenchCommitBar/>`
    - `'evo'` -> `<PilotEvoTreeTab/>`
    - `'packs'` -> `<SPAPilotPacksEditor/>` (`../SPAPilotPacksEditor`)
    - `'catalog'` -> `<PilotCatalogTab/>`
  - Renders `<AdminConfirmDialog/>` and `<UnsavedChangesGuardDialog/>`.
- **`pilotCreator/index.ts`**:
  - `export { SPAPilotCreatorPanel, type SPAPilotCreatorPanelProps } from './SPAPilotCreatorPanel';`
- **`src/components/admin/SPAPilotCreatorPanel.tsx`**:
  - Replace body with:
    `export { SPAPilotCreatorPanel, type SPAPilotCreatorPanelProps } from './pilotCreator';`

---

## Verification & Repo Map Sync
1. Run `npx tsc --noEmit` to confirm zero TypeScript or relative import-path errors across `pilotCreator/`, `studio/`, `catalog/`, and `SPAAdminDashboard.tsx`.
2. Run `npm run build` to verify Vite bundling succeeds cleanly (both player and admin builds).
3. Apply a surgical diff to `REPO_MAP.md` under `Components -> Store & Admin` to document `SPAPilotCreatorPanel.tsx` as a shim pointing to `pilotCreator/` (`studio/`, `catalog/`, `PilotEvoTreeTab`, `pilotCreatorUtils`).
4. Smoke-test in Admin Dashboard -> Pilot Creator:
   - Filter pilots by search/faction/rank, switch pilots with unsaved edits (verify `UnsavedChangesGuardDialog`), edit fields + revert via `MOD` undo pills, switch `CCG`/`ART` preview, test Portrait/Backdrop upload slots, Framing deck, Cosmetic Kit Studio bind/save, and rank-change kit pruning.
   - Test `Evo Tree` Grand Admiral block + edge create/delete, `Packs` tab, and `Catalog` tabs (`Ranks` doctrine-count jump pills -> `Doctrines` filtered view, `Skills`, `Perks`, and destructive `AdminConfirmDialog`).
