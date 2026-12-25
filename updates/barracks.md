# CLI Handoff: Unified Fleet Barracks — Pilots & Kits Library Workspace

## Objective
Replace the separate **`Pilots & Evolution`** and **`Hangar 3D Cosmetics`** sub-tabs inside `src/components/barracks/BarracksView.tsx` with a single unified **`Pilots & Kits`** workspace (`src/components/barracks/PilotKitLibraryWorkspace.tsx`). The Fleet Hub will have **2 tabs total**:
1. **`Loadouts & Docking`** (unchanged `FleetDockCard` + `PilotEnlistmentModal` workflow)
2. **`Pilots & Kits`** (new unified library, 3D WebGL2 ship/kit viewer, full-scale pilot card, and inline kit/evolution/packs deck)

---

## Locked Spatial Layout (`calc(100vh - 88px)`, Zero Page Scroll)

```text
+----------------------------------------------------------------------------------+
| SecondaryWorkbenchBar:  [Loadouts & Docking] [Pilots & Kits]   T1 | T2 | T3 | P  |
+----------------------------------------------------------------------------------+
| LEFT COLUMN (340px–380px) | RIGHT COLUMN (flex-1 min-w-0, flex-col)              |
| [Search...] [Owned: ON]   | +-------------------------------+------------------+ |
| [All] [Faction Crests...] | |  SHIP UNIT VIEW (flex-1)      |  PILOT CARD      | |
| [All] [Rank Symbols...]   | |  UnitWebGLInspect (GGX Live)  |  (2:3 Full Scale)| |
| -------------------------+ |  [Hull v] [Ripple] [Death FX] |  [CCG | ART]     | |
| [Card] [Card] [Card]      | +-------------------------------+------------------+ |
| [Card] [Card] [Card]      | +--------------------------------------------------+ |
| [Card] [Card] [Card]      | | [Kit & Brain] [Cosmetic Specs] [Evolution & Packs]| |
| (ScrollArea · 3-col grid  | | ------------------------------------------------ | |
|  of compact Fleet Docker  | | Full-width descriptions, doctrines/skills/perks, | |
|  PilotBayCard thumbnails) | | kit palette/FX specs, linear evo chain, evolve,  | |
|                           | | dismantle excess dupes, & requisition packs      | |
|                           | +--------------------------------------------------+ |
+----------------------------------------------------------------------------------+
```

---

## Step 1: Create `src/components/barracks/PilotKitLibraryWorkspace.tsx`

### Props Interface
```ts
export interface PilotKitLibraryWorkspaceProps {
  catalog: PlayerPilotCatalogResponse;
  inventory: PlayerPilotInventory | null;
  units: Record<string, SPAUnitConfig>;
  slotLabelByPilotId: Map<number, string>;
  initialPilotId?: number | null;
  onInventoryUpdated: (next: PlayerPilotInventory) => void;
}
```

### Data Hydration
- On mount, call `void fetchSPACosmeticKits()` and subscribe via `subscribeCosmeticKits` (from `src/renderer/webgl2/cosmeticKitLut.ts`) so `resolveCosmeticKit(pilot.cosmeticKitWireId)` resolves live kit data immediately.
- Maintain `selectedPilotId` (defaulting to `initialPilotId ?? catalog.pilots[0]?.pilotId ?? 0`, synced when `initialPilotId` changes).
- Maintain `previewUnitClass` (auto-syncing to `selectedPilot.preferredUnitClass` when the user selects a different pilot, falling back to `'viper_interceptor'` or the first enabled non-base unit in `units`).
- Maintain `cardMode: 'ccg' | 'collector'` (default `'ccg'`) and `deckTab: 'brain' | 'cosmetic' | 'evo'` (default `'brain'`).
- Maintain `shieldImpactSeq` and `explosionSeq` counters for triggering live FX on `UnitWebGLInspect`.

### Left Column — Compact Pilot Thumbnail Library (`w-full lg:w-[356px] xl:w-[380px] shrink-0 flex flex-col min-h-0`)
- Wrapped in `<TacticalFrame variant="telemetry" chamfer="md" accent="amber">`.
- **Filter Strip (shrink-0):**
  - Search input (`Search pilot, callsign, hull, faction...`) + `Owned` `<Switch />` + live filtered count.
  - Visual Faction Crest filter chips (reuse `resolveNarrativeMediaUrl(faction?.symbolAssetKey)` + `brokenCrests` fallback dot).
  - Visual `RankSymbolIcon` filter chips (`All` + each rank in `catalog.ranks`).
- **3-Column Thumbnail Grid (`ScrollArea` `flex-1 min-h-0`):**
  - `grid grid-cols-3 gap-2 pb-2`.
  - Each tile MUST match the compact `PilotBayCard` design from `src/components/common/FleetDockCard.tsx`:
    - `aspect-[2/3]` with `clipPath: 'polygon(7px 0, calc(100% - 7px) 0, 100% 7px, 100% calc(100% - 7px), calc(100% - 7px) 100%, 7px 100%, 0 calc(100% - 7px), 0 7px)'`.
    - Rank/kit-colored outer frame (`2px` padding), gold ring highlight (`boxShadow: '0 0 0 2px #fbbf24, ...'`) when selected.
    - Dual `2px` vertical faction conduit rails on left/right edges.
    - Compact `22px` top bulkhead nameplate (`pilot.name` + `pilot.callsign`) flanked by `20px` circular top-left Faction Medallion and top-right `RankSymbolIcon` medallion.
    - Full-bleed pilot portrait (`buildSpriteTransformStyle(mergeSpriteFraming(...))`) over backdrop.
    - **No Zone D text box** on thumbnails.
    - Upper-left micro-pips: `SLOTTED` badge (if in `slotLabelByPilotId`) and `KIT` cyan dot/pip (if `pilot.cosmeticKitWireId > 0`).
    - Lower-left compact `xN` owned count badge.
    - Bottom-right floating borderless rotated ship sprite sticker (`size-[42px]`) using `useSkinnedUnitThumbnail(pilot.preferredUnitClass || 'viper_interceptor', pilot.cosmeticKitWireId)` + `getUnitDisplayRotationDeg(...)` with contour drop-shadow glow.
    - Bottom `3px` 3-segment micro-telemetry bar (Shield / Hull / DPS or Cargo) derived from the pilot's preferred hull in `units`.

### Right Column — Top Row: Ship Unit View (Left) + Full-Scale Pilot Card (Right)
- Container: `flex flex-col md:flex-row gap-2.5 h-[52%] min-h-[290px] max-h-[430px] shrink-0`.
- **Left of Top Row — Ship Unit View (`flex-1 min-w-0 flex flex-col`):**
  - Wrapped in `<TacticalFrame variant="telemetry" chamfer="md" accent="cyan" className="flex-1 min-w-0">`.
  - Compact top overlay/toolbar inside the frame:
    - Preview Hull selector (`TacticalSelect` searchable over `Object.keys(UNIT_ASSET_FILENAMES).filter(u => !u.startsWith('base'))`).
    - `Shield Ripple` button (increments `shieldImpactSeq`).
    - `Test Death FX` button (increments `explosionSeq`).
  - Body (`flex-1 min-h-0`):
    ```tsx
    <UnitWebGLInspect ${activeKit?.displayName '#22d3ee'} ''} 'Standard Issue'}`} className="w-full h-full border-0 rounded-none" cosmeticKitWireId="{selectedPilot.cosmeticKitWireId}" defaultShowProjectileTest="{false}" explosionTrigger="{explosionSeq}" factionHex="{selectedFaction?.accentColor" factionSymbolKey="{selectedFaction?.symbolAssetKey" shieldImpactTrigger="{shieldImpactSeq}" unitDisplayName="{`${formatUnitClassName(effectiveUnit)}" unitType="{effectiveUnit}" || ·/>
    ```
- **Right of Top Row — Full-Scale 2:3 Pilot Card (`shrink-0 flex flex-col items-center justify-center`):**
  - Compact top-right toggle pill (`CCG` | `ART`) to switch between `<PilotCcgCard />` and `<PilotCollectorCard />`.
  - Card container sized to fit the row height cleanly while preserving strict `aspect-[2/3]` (e.g. `h-full aspect-[2/3] max-w-[260px]`).
  - Passes `pilot`, `rank`, `faction`, `doctrinesById`, `skillsById`, `perksById`, `unitModifierRegistryMap`, `ownedCount`, and `slottedLabel`.

### Right Column — Bottom Row: Descriptions & Telemetry Deck (`flex-1 min-h-0 flex flex-col`)
- Wrapped in `<TacticalFrame variant="telemetry" chamfer="md" accent="amber" className="flex-1 min-h-0">`.
- Sub-tab bar in header (`Kit & Brain` | `Cosmetic Specs` | `Evolution & Packs`) + inline status banner for evolve/dismantle/pack feedback.
- Scrollable body (`ScrollArea` `flex-1 min-h-0`):
  1. **`Kit & Brain` Tab:**
     - Identity strip: Name, callsign, rank badge, faction name, preferred hull, formation placement, owned count, slotted status, and bio (`pilot.bio`).
     - Command Ship Auxiliaries banner (if `pilot.commandShipAuxCap > 0`).
     - 3-column grid for **Doctrines** (with `brainLayer`), **Active Skills** (with `formatSkillModifierSummary` + cooldown), and **Passives & Perks** (with `formatPerkModifierSummary`).
  2. **`Cosmetic Specs` Tab:**
     - If `activeKit` exists: Kit display name, rarity badge, wire ID (`#wireId`), team/faction binding, color swatch strip (`Primary`, `Secondary`, `Tertiary`, `Emissive`, `Trail Core`, `Trail Outer`, `Shield Impact`, `Explosion`), and human-readable labels mapped from `src/components/admin/pilotCosmeticKitStudioPresets.ts` (`FINISH_MODES`, `PATTERN_TYPES`, `SHIELD_PATTERNS`, `TRAIL_STYLES`, `DEATH_FX_STYLES`, `CARD_BG_PRESETS`, `CARD_OVERLAY_PRESETS`, `CARD_FRAME_PRESETS`).
     - If no kit is bound: Clean empty state explaining that this pilot uses standard faction hull livery.
  3. **`Evolution & Packs` Tab:**
     - Port the linear evolution chain builder (`root -> ... -> apex`), **Permanent Evolution** card (`evolvePilot`), **Dismantle Excess Duplicates** card (`dismantlePilotDuplicates`), and **Campaign Requisition Packs** strip (`openPilotPack`) directly from `src/components/spacePiratesArena/PilotInspectEvoModal.tsx`.
     - Clicking any node in the linear evolution chain updates `selectedPilotId` in-place so the 3D ship view, pilot card, and telemetry update immediately.

---

## Step 2: Update `src/components/barracks/BarracksView.tsx`

1. Change `type FleetSubTab = 'loadouts' | 'pilots' | 'hangar';` to:
   ```ts
   type FleetSubTab = 'loadouts' | 'pilots';
   ```
2. Update `useSubmodeTag`:
   ```ts
   useSubmodeTag(
     fleetTab === 'loadouts'
       ? 'Fleet · Loadouts & Docking'
       : 'Fleet · Pilots & Kits'
   );
   ```
3. In `SecondaryWorkbenchBar`:
   - Keep only the 2 tabs: **`Loadouts & Docking`** and **`Pilots & Kits`**.
   - On the `pilots` tab, display `T1`, `T2`, `T3`, and `Packs` counters on the right.
4. Remove the `hangar` tab branch and remove the unused `ArenaHangarWorkspace` import.
5. In the `pilots` tab branch, render `<PilotKitLibraryWorkspace ... />` instead of the old card grid.
6. Update `pilotDockContext.onInspectPilot` (used when clicking the inspect icon on a slotted bay in `Loadouts & Docking`):
   - Set `initialInspectPilotId` state and switch `setFleetTab('pilots')` so clicking inspect on a bay jumps directly into `Pilots & Kits` with that pilot pre-selected.
7. Remove now-unused filter state (`libSearch`, `libRank`, `libFaction`, `libOwnedOnly`, `brokenCrests`, `renderVisualPilotFilters`) from `BarracksView.tsx` since they now live inside `PilotKitLibraryWorkspace.tsx`.

---

## Verification Checklist
- Run `npx tsc --noEmit` and `npm run build` to verify zero TypeScript or Vite bundling errors.
- Confirm `BarracksView` shows exactly 2 sub-tabs (`Loadouts & Docking` and `Pilots & Kits`).
- Verify clicking any compact 3-column thumbnail on the left updates:
  - the 3D `UnitWebGLInspect` ship + cosmetic kit on the top-left of the right pane,
  - the 2:3 `PilotCcgCard` / `PilotCollectorCard` on the top-right of the right pane, and
  - the `Kit & Brain`, `Cosmetic Specs`, and `Evolution & Packs` deck directly underneath.
- Verify WebGL2 context disposes cleanly when switching between `Loadouts & Docking` and `Pilots & Kits` (no leaked contexts).
- Verify `Evolve`, `Dismantle Excess`, and `Open Pack` update `inventory` and sync `useStoreCartStore.getState().setUnopenedPacksCount(...)`.
