# CLI Handoff (Phase 12): Decouple `SpacePiratesArenaLoreAIEditor.tsx` into `loreAI/` Package

## Objective
Refactor `src/components/admin/SpacePiratesArenaLoreAIEditor.tsx` into a lean modular package under `src/components/admin/loreAI/` matching the repo's camelCase conventions (`admin/pilotCreator/`, `admin/accountsAdmin/`).

Keep a thin re-export shim at `src/components/admin/SpacePiratesArenaLoreAIEditor.tsx` so `SPAAdminDashboard.tsx` and any other callers require zero import changes. Leave sibling panels (`SpacePiratesArenaLoreHierarchyPanel.tsx`, `CommanderNarrativeSection.tsx`, `PortraitUploadFrame.tsx`, `SPAPilotCreatorPanel.tsx`, `campaign/MediaPickerModal.tsx`) at their current paths.

Preserve 100% of existing UI layout, single atomic `useUndoStack<CommanderDraft>` history, `useWorkspaceDirty('lore-ai', ...)` tracking, Ctrl+K variable search auto-jump (`data-config-field` + `helpKey`), command-ship rank pruning on squad updates, pilot auto-fill scoring, `WorkbenchCommitBar`, and Tier 1/2 confirmation dialogs.

---

## Target Directory Structure

    src/components/admin/
    ├── SpacePiratesArenaLoreAIEditor.tsx       # Thin re-export shim (component + props type)
    └── loreAI/
        ├── index.ts                            # Public barrel (pure named re-exports)
        ├── SpacePiratesArenaLoreAIEditor.tsx   # Thin orchestrator (section/dossier router, undo stack, save/delete, Fleet Dock & modals)
        ├── loreAIUtils.ts                      # Types, option constants, Ctrl+K field sets, draft/dirty helpers, pilot auto-fill helper
        ├── CommanderIdentityTab.tsx            # Dossier Tab 1: Identity fields, PortraitUploadFrame, SpriteFramingDeck
        ├── CommanderDeployProfileSection.tsx   # Dossier Tab 4A: Strategic Deploy Profile, role-to-squad bindings, opening build sequence
        └── CommanderFlagshipNavSection.tsx     # Dossier Tab 4B: Nav archetypes, default stance, EVADE / SUPPORT / ADVANCE triggers

---

## Relative Import Path Map (Verify Depths)

Files inside `src/components/admin/loreAI/` are **1 level deeper** than `src/components/admin/`:
- `src/config/*` -> `../../../config/shellStore`
- `src/services/*` -> `../../../services/pilotAdminService`, `../../../services/pilotFleetService`, `../../../services/spaService`, `../../../services/campaignService`, `../../../services/campaignAdminService`
- `src/utils/*` -> `../../../utils/pilotFleetValidation`, `../../../utils/groupingColors`
- `src/components/campaign/*` -> `../../campaign/factionStyles`
- `src/components/common/*` -> `../../common/FleetDockCard`, `../../common/PilotEnlistmentModal`, `../../common/VariableInfoModal`
- `src/components/admin/*` -> `../AdminNavDrawer`, `../SPAPilotCreatorPanel`, `../SpacePiratesArenaLoreHierarchyPanel`, `../CommanderNarrativeSection`, `../PortraitUploadFrame`, `../campaign/MediaPickerModal`, `../ui`
- Sibling package modules -> `./loreAIUtils`, `./CommanderIdentityTab`, `./CommanderDeployProfileSection`, `./CommanderFlagshipNavSection` (always import siblings directly, never from `.` / `./index`)
- Aliases (`@/lib/utils`, `@/components/ui/tactical`): unchanged.

---

## Step-by-Step Implementation Spec

### 1. `loreAI/loreAIUtils.ts`
Move shared types, constants, and pure helpers verbatim:
- Types: `CommanderDossierTab`, `CommanderDraft`, `SelectOption = { value: string; label: string; colorDot?: string }`.
- Constants: `LORE_HIERARCHY_FIELDS`, `FLEET_DOCK_FIELDS`, `IDENTITY_FIELDS`, `TEMPO_OPTIONS`, `OPENING_OPTIONS`, `ROTATION_OPTIONS`, `NAV_STANCE_SEGMENTS`.
- Helpers:
  - `buildCommanderDraft(cmd: SPAAICommander | null, snap: LoreAISnapshot): CommanderDraft`
  - `countCommanderChanges(draft: CommanderDraft, baseline: CommanderDraft | null): number`
  - `fmtDelta(a: number | undefined, b: number | undefined): string`
  - `computeAutoFillCommanderPilots({ pilotCatalog, squadsById, commanderPilotSlots, units, commanderNationKey })`: pure extraction of the auto-fill loop returning `{ nextSquads, filled }` (preserves command-ship-first sort, `checkCandidatePilotForSlot`, and priority scoring: nation match `+100`, `preferredUnitClass` `+40`, `rankOrder * 5`).

### 2. `loreAI/CommanderIdentityTab.tsx`
Extract Dossier Tab 1 (`dossierTab === 'identity'`):
- Props: `draft: CommanderDraft`, `savedBaseline: CommanderDraft | null`, `navyOptions: SelectOption[]`, `rankOptions: SelectOption[]`, `portraitUploadTags: string[]`, `onUpdateDraft: (updater: (prev: CommanderDraft) => CommanderDraft) => void`, `onOpenPortraitPicker: () => void`, `onPortraitUploaded: (filePath: string, label: string) => void`, `onError: (msg: string) => void`.
- Preserves all `TacticalField` `fieldId` / `helpKey` bindings (`lore.name`, `lore.callsign`, `lore.navyId`, `lore.rankId`, `lore.bio`, `lore.portraitPath`), `MOD` dirty indicators + undo handlers, `<PortraitUploadFrame/>` (`defaultCutoutMode="solid_key"`, `defaultCutoutAspect="portrait_3_4"`, `maxCutoutDim={1024}`), manual path input + Library/Clear buttons, and `<SpriteFramingDeck defaultViewport="comms"/>`.

### 3. `loreAI/CommanderDeployProfileSection.tsx`
Extract Dossier Tab 4A (`AI Strategic Deploy Profile (Squad-Only Macro Brain)`):
- Props: `draft: CommanderDraft`, `savedBaseline: CommanderDraft | null`, `roleSquadOptions: SelectOption[]`, `openingSeqHighlight: string`, `onPatchProfile: (patch: Partial<AIDeployProfile>) => void`, `onAppendOpeningSquad: (sqId: number) => void`, `onRemoveOpeningStep: (idx: number) => void`.
- Preserves:
  - All 13 macro `TacticalField` controls (`lore.deployTempo`, `lore.openingDoctrine`, `lore.squadRotation`, `lore.decisionIntervalSec`, `lore.openingWindowSec`, `lore.minHarvesters` clamping `maxHarvesters: Math.max(draft.deployProfile.maxHarvesters, v)`, `lore.maxHarvesters`, `lore.emergencyReserveDollars`, `lore.waveTargetDollars`, `lore.fleetCapTargetPct`, `lore.capitalClinchHoldPct`, `lore.baseDefenseTriggerPct`, `lore.leaderSuppressionPct`) with dirty deltas and per-field undo.
  - All 4 role-to-squad `TacticalSelect` bindings (`lore.economySquadId`, `lore.defenseSquadId`, `lore.raidSquadId`, `lore.siegeSquadId`).
  - Scripted Opening Build Sequence (`data-config-field="lore.openingSequence"`, max 6 steps, `InlineConfirmArm` Clear Queue, `SQUAD_COLORS` buttons preserving `hasBlackBorder`).

### 4. `loreAI/CommanderFlagshipNavSection.tsx`
Extract Dossier Tab 4B (`Flagship Battle · Nav Telemetry Triggers`):
- Props: `draft: CommanderDraft`, `savedBaseline: CommanderDraft | null`, `onPatchNav: (patch: Partial<AIFlagshipNavConfig>) => void`.
- Preserves:
  - `AI_FLAGSHIP_NAV_ARCHETYPES` preset buttons (`patchNav({ ...item.config })`).
  - Row 1: `nav.defaultStance` (`TacticalSegmentedControl`), `nav.evalIntervalSec`, `nav.minHoldSec`, `nav.holdWhenEnemyInRange`.
  - Row 2: `[1 // EVADE]` (`nav.evadeShieldPct`, `nav.evadeHullPct`, `nav.reengageShieldPct`) and `[2 // SUPPORT]` (`nav.supportHarvesterUnderFire`, `nav.supportMinFriendlyEscorts`).
  - Row 3: `[3 // ADVANCE]` (`nav.advanceFleetPowerRatio`, `nav.advanceEnemyFlagshipHullPct`, `nav.advanceAfterMatchSec`).

### 5. Orchestrator, Barrel & Shim
- **`loreAI/SpacePiratesArenaLoreAIEditor.tsx`**:
  - Exports `SpacePiratesArenaLoreAIEditorProps` and `SpacePiratesArenaLoreAIEditor`.
  - Owns `dossierTab`, `snapshot`, `loading`, `busy`, `statusMsg`, `errorMsg`, `campaignSnapshot`, `campaignLoading`, `campaignError`, `studioMedia`, `draftStack` (`useUndoStack<CommanderDraft>`), `portraitPickerOpen`, `deleteDialogOpen`, `pendingSelectCmdId`, `pilotCatalog`, and `pilotEnlistTarget`.
  - Keeps `useWorkspaceDirty('lore-ai', tab === 'commanders' ? dirtyFieldCount : 0)`, the Ctrl+K `highlightedFieldId` section/tab auto-switch + double-RAF `scrollIntoView` effect, `handleUpdateSquad` (preserving command-ship rank pruning), `handleAutoFillCommanderPilots` (delegating to `computeAutoFillCommanderPilots`), `handleClearCommanderPilots`, `handleSaveCommander`, `handleDeleteCommander`, `handleSelectCommanderId`, `getSquadFieldBindings`, and `renderSquadTopRightExtras` (`lore.squadWeights` / `lore.squadCooldownsSec` `TacticalNumberInput`s).
  - Routes `tab`:
    - `'pilots'` -> `<SPAPilotCreatorPanel/>` (`../SPAPilotCreatorPanel`)
    - `'lore'` -> `<SpacePiratesArenaLoreHierarchyPanel/>` (`../SpacePiratesArenaLoreHierarchyPanel`)
    - `'commanders'` -> Sticky commander selector + `TacticalTabBar` routing to `<CommanderIdentityTab/>`, `<CommanderNarrativeSection activeMode="expressions"/>`, `<CommanderNarrativeSection activeMode="barks"/>`, `<CommanderDeployProfileSection/>` + `<CommanderFlagshipNavSection/>`, and `<FleetDockCard/>`, plus `<WorkbenchCommitBar/>`, `<PilotEnlistmentModal/>`, `<MediaPickerModal/>`, `<AdminConfirmDialog/>`, and `<UnsavedChangesGuardDialog/>`.
- **`loreAI/index.ts`**:
  - `export { SpacePiratesArenaLoreAIEditor, type SpacePiratesArenaLoreAIEditorProps } from './SpacePiratesArenaLoreAIEditor';`
- **`src/components/admin/SpacePiratesArenaLoreAIEditor.tsx`**:
  - Replace body with:
    `export { SpacePiratesArenaLoreAIEditor, type SpacePiratesArenaLoreAIEditorProps } from './loreAI';`

---

## Invariants & Guardrails
- **Single Atomic Undo Stack**: Do not split `draftStack` across child tabs; all mutations flow through `updateDraft` / `patchProfile` / `patchNav` so `WorkbenchCommitBar` Undo, Discard, and `UnsavedChangesGuardDialog` remain unified.
- **Ctrl+K Field Highlights**: Keep every `fieldId`, `helpKey`, and `data-config-field` attribute verbatim so global variable search jumps directly to the matching tab and control.
- **Clean Barrel & Tree-Shaking**: Keep `loreAI/index.ts` as pure named re-exports only, and import siblings directly inside `loreAI/`.

---

## Verification & Repo Map Sync
1. Run `npx tsc --noEmit` to confirm zero TypeScript or relative import-path errors across `loreAI/` and `SPAAdminDashboard.tsx`.
2. Run `npm run build` to verify Vite bundling succeeds cleanly (both player and admin builds).
3. Apply a surgical diff to `REPO_MAP.md` under `Components -> Store & Admin` to document `SpacePiratesArenaLoreAIEditor.tsx` as a shim pointing to `loreAI/` (`loreAIUtils`, `CommanderIdentityTab`, `CommanderDeployProfileSection`, `CommanderFlagshipNavSection`).
4. Smoke-test in Admin Dashboard -> Lore & AI Commanders:
   - Switch commanders with unsaved edits (verify `UnsavedChangesGuardDialog`), test Undo/Discard in `WorkbenchCommitBar`, and verify Ctrl+K variable search auto-switches to `identity`, `ai-brain`, or `fleet-dock` and highlights the target field.
   - Test Identity portrait upload/library picker + `SpriteFramingDeck`, Expressions & Telemetry Barks tabs, Deploy Profile + Opening Sequence + Nav Archetype presets, and Fleet Dock Auto-Fill / Clear Pilots / WT & CD inputs + Save.
