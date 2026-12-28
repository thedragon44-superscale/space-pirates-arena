# CLI Handoff: Unified Floating Media Library & Pre-Save Cutout Uploader (Global Header Trigger)

## Objective
1. **Remove the 5 dedicated Media Library tabs** (`Music (BGM)`, `Sound Effects`, `Voice Clips`, `Portraits`, `Backdrops`) from the Admin Console navigation and dashboard (`AdminNavDrawer`, `SPAAdminDashboard`, `EngineeringSuiteBar`, `shellStore`).
2. **Add one unified `Media Library` button** inside the Admin / Dev dropdown in the global header (`GlobalNavHeader.tsx` / `DeckOpsSwitcher.tsx`) that pops out the floating `UnifiedMediaLibraryWindow`.
3. **Eliminate all legacy inline `[BATCH UPLOAD]` dropboxes** (`TacticalMediaSlot` `variant="batch"`).
4. **Guarantee pre-save background snipping for images:** Every image upload routes through client-side `SmartAssetDropzone` (`AI Cutout`, `Solid Key`, `Snip Gap` wand, `WebP Only`) with **Label** and **Tags** inputs *before* `adminUploadNarrativeAsset` is ever called.
5. **Uniformly callable everywhere in Admin Console:** Pilot Creator, Campaign Builder, Lore/AI, Login Spread, Storefront, Resources, etc. all call `useMediaLibraryStore.getState().open(...)` to browse, snip/upload, and pick (`onSelect`) assets.

---

## Guardrails & Repo Rules
- **Do NOT run recursive `ls -R` or `find` sweeps**; use the explicit paths below from `REPO_MAP.md` and targeted `rg` searches strictly inside `src/components/admin/` and `src/components/common/`.
- **Do NOT modify backend contracts** (`backend/internal/api/media_service.go`, `narrative_assets_handlers.go`, `narrative_storage.go`, or `campaignAdminService.ts`). All uploads continue through `adminUploadNarrativeAsset`.
- **Do NOT upload before confirmation:** `SmartAssetDropzone` must remain 100% client-side until `onConfirmFile` runs.
- **Preserve strict TypeScript** (`npx tsc --noEmit` must pass cleanly).

---

## File Manifest

### Create
1. `src/stores/useMediaLibraryStore.ts` — Global Zustand controller for the floating Media Library / Uploader window.
2. `src/components/common/UnifiedMediaLibraryWindow.tsx` — Root-mounted `FloatingWindow` host wrapping `SPAMediaLibraryPanel`.

### Modify
3. `src/App.tsx` — Mount `<UnifiedMediaLibraryWindow />` once at the root shell level.
4. `src/components/common/GlobalNavHeader.tsx` and/or `src/components/common/DeckOpsSwitcher.tsx` — Add the single admin-gated **`Media Library`** button inside the Admin / Dev dropdown.
5. `src/components/admin/SPAAdminDashboard.tsx`, `src/components/admin/AdminNavDrawer.tsx`, `src/components/admin/EngineeringSuiteBar.tsx`, and `src/config/shellStore.ts` — Remove the 5 dedicated media library tabs/routes and any dead tab union members or breadcrumb labels referencing them.
6. `src/components/admin/SPAMediaLibraryPanel.tsx` — Strip the legacy inline dropbox and dual-mode overhead; operate cleanly as the unified floating library + pre-save cutout + picker workbench.
7. `REPO_MAP.md` — Register `useMediaLibraryStore.ts` and `UnifiedMediaLibraryWindow.tsx`.

### Exhaustive Admin Console Sweep (Route ALL Image Uploaders & Pickers Here)
Run a targeted search inside `src/components/admin/` for `TacticalMediaSlot`, `AlphaCutoutDialog`, `adminUploadNarrativeAsset`, and `<input` with `type="file"`, then migrate every image upload/picker surface across:
- `src/components/admin/SPALoginSpreadPanel.tsx`
- `src/components/admin/SPAPilotCreatorPanel.tsx` & `src/components/admin/pilotCreator/`
- `src/components/admin/SPAPilotPacksEditor.tsx`
- `src/components/admin/PilotCosmeticKitStudio.tsx`
- `src/components/admin/SPAStorefrontAdminPanel.tsx`
- `src/components/admin/SpacePiratesArenaLoreAIEditor.tsx` & `src/components/admin/loreAI/`
- `src/components/admin/SpacePiratesArenaLoreHierarchyPanel.tsx`
- `src/components/admin/SpacePiratesArenaResourcesEditor.tsx`
- `src/components/admin/CommanderNarrativeSection.tsx`
- `src/components/admin/campaign/` (all 6 Campaign Builder panels)
- `src/components/admin/ui/` (keep `TacticalMediaSlot` only if still used for audio batch queues; remove any unused legacy image batch variants).

---

## Step-by-Step Implementation Spec

### Step 1: Create `src/stores/useMediaLibraryStore.ts`
Use the curried Zustand TypeScript signature (`create<MediaLibraryState>()(...)`) so any header item or admin editor can summon the floating window cleanly.

```ts
// src/stores/useMediaLibraryStore.ts
import { create } from 'zustand';
import type { NarrativeAsset, NarrativeAssetCategory } from '../services/campaignAdminService';

export type MediaLibraryMode = 'browse' | 'upload' | 'cutout';

export interface MediaLibraryOpenOptions {
  category?: NarrativeAssetCategory;
  lockCategory?: boolean;
  /** Defaults to 'cutout' for new image uploads, 'upload' for audio, or 'browse' when browsing/picking */
  mode?: MediaLibraryMode;
  title?: string;
  /** Optional local image file preloaded into SmartAssetDropzone for immediate pre-save snipping */
  initialFile?: File | null;
  /** Optional files pre-queued for audio batch upload */
  initialFiles?: File[];
  /** When provided, asset cards/rows expose a SELECT action and close on pick */
  onSelect?: (asset: NarrativeAsset) => void;
  /** Fired whenever new assets are saved to MinIO/DB */
  onUploaded?: (created: NarrativeAsset[]) => void;
  /** If true (default when onSelect is provided), automatically select & close right after uploading */
  autoSelectOnUpload?: boolean;
}

interface MediaLibraryState {
  isOpen: boolean;
  category: NarrativeAssetCategory;
  lockCategory: boolean;
  mode: MediaLibraryMode;
  title?: string;
  initialFile: File | null;
  initialFiles: File[];
  onSelect?: (asset: NarrativeAsset) => void;
  onUploaded?: (created: NarrativeAsset[]) => void;
  autoSelectOnUpload: boolean;

  open: (opts?: MediaLibraryOpenOptions) => void;
  close: () => void;
  setCategory: (category: NarrativeAssetCategory) => void;
  setMode: (mode: MediaLibraryMode) => void;
  clearInitialMedia: () => void;
}

export const useMediaLibraryStore = create<MediaLibraryState>()((set) => ({
  isOpen: false,
  category: 'portrait',
  lockCategory: false,
  mode: 'browse',
  title: undefined,
  initialFile: null,
  initialFiles: [],
  onSelect: undefined,
  onUploaded: undefined,
  autoSelectOnUpload: false,

  open: (opts = {}) => {
    const category = opts.category ?? 'portrait';
    const isAudio = category === 'music' || category === 'sfx' || category === 'voice';
    const defaultMode: MediaLibraryMode = opts.initialFile
      ? 'cutout'
      : opts.mode ?? (opts.onSelect ? 'browse' : isAudio ? 'upload' : 'cutout');

    set({
      isOpen: true,
      category,
      lockCategory: Boolean(opts.lockCategory),
      mode: defaultMode,
      title: opts.title,
      initialFile: opts.initialFile ?? null,
      initialFiles: opts.initialFiles ?? [],
      onSelect: opts.onSelect,
      onUploaded: opts.onUploaded,
      autoSelectOnUpload: opts.autoSelectOnUpload ?? Boolean(opts.onSelect),
    });
  },

  close: () =>
    set({
      isOpen: false,
      title: undefined,
      initialFile: null,
      initialFiles: [],
      onSelect: undefined,
      onUploaded: undefined,
      autoSelectOnUpload: false,
    }),

  setCategory: (category) =>
    set((state) => {
      const isAudio = category === 'music' || category === 'sfx' || category === 'voice';
      const nextMode = isAudio && state.mode === 'cutout' ? 'upload' : state.mode;
      return { category, mode: nextMode };
    }),
  setMode: (mode) => set({ mode }),
  clearInitialMedia: () => set({ initialFile: null, initialFiles: [] }),
}));
```

---

### Step 2: Trim the 5 Media Tabs from the Admin Console
Inspect `src/components/admin/AdminNavDrawer.tsx`, `src/components/admin/SPAAdminDashboard.tsx`, `src/components/admin/EngineeringSuiteBar.tsx`, and `src/config/shellStore.ts`:
1. Remove the `Media Library` navigation section and its 5 category items (`music`, `sfx`, `voice`, `portrait`, `backdrop`) from `AdminNavDrawer.tsx`.
2. Remove the `SPAMediaLibraryPanel` tab render branches from `SPAAdminDashboard.tsx`.
3. Remove the 5 media tab IDs from any admin tab union type, breadcrumb map, or `Ctrl+K` quick-jump list (optional: re-point any `Ctrl+K` "Media Library" command to call `useMediaLibraryStore.getState().open({ mode: 'browse' })` instead of switching tabs).

---

### Step 3: Add One `Media Library` Button in the Global Header Admin / Dev Dropdown
Inspect `src/components/common/GlobalNavHeader.tsx` and `src/components/common/DeckOpsSwitcher.tsx` to locate the Admin / Dev dropdown menu:
1. Add a single admin-gated item (**`Media Library`** with `FolderKanban` or `Image` / `UploadCloud` icon) inside that dropdown.
2. On click, close the dropdown and invoke:
   ```ts
   useMediaLibraryStore.getState().open({
     category: 'portrait',
     lockCategory: false,
     mode: 'browse',
     title: 'Media Library & Uploader',
   });
   ```

---

### Step 4: Refactor `src/components/admin/SPAMediaLibraryPanel.tsx`
Simplify `SPAMediaLibraryPanel` as the floating library/uploader workbench:

1. **Props**:
   ```ts
   export interface SPAMediaLibraryPanelProps {
     category: NarrativeAssetCategory;
     mode: MediaLibraryMode;
     initialFile?: File | null;
     autoSelectOnUpload?: boolean;
     onModeChange: (mode: MediaLibraryMode) => void;
     onSelect?: (asset: NarrativeAsset) => void;
     onUploaded?: (created: NarrativeAsset[]) => void;
   }
   ```

2. **Delete the legacy inline dropbox**:
   - Remove `const [showDropzone, setShowDropzone] = useState<boolean>(true);`.
   - Remove the `{showDropzone && <TacticalMediaSlot key={category} variant="batch" ... />}` block from the browse view.

3. **Header Mode Switcher**:
   - Render a compact segmented control in the top-right action bar:
     - **Images (`portrait`, `backdrop`):** `Browse` (`browse`) | `Snip & Upload` (`cutout`) | `Batch Upload` (`upload`)
     - **Audio (`music`, `sfx`, `voice`):** `Browse` (`browse`) | `Batch Upload` (`upload`)

4. **Mode Views**:
   - **`mode === 'browse'`**: Renders the existing search/filter bar and full-height audio list or image grid.
     - When `onSelect` is passed, expose a prominent `SELECT` `DeckButton` on audio rows and image cards (plus double-click to select on image cards).
     - Keep the per-card `Scissors` icon button (`cutoutTarget.kind === 'existing'`) opening `<AlphaCutoutDialog />` to re-cut existing stored images.
   - **`mode === 'cutout'` (Pre-Save Image Workbench — non-audio only)**:
     - Render compact **Custom Label** and **Tags (comma-separated)** inputs directly above `<SmartAssetDropzone />` (reset on `category` change).
     - Render `<SmartAssetDropzone />` inline with:
       - `key={category}` (resets `sourceFile`, `manualSnipSeeds`, and cached `ImageData` refs when switching between `portrait` and `backdrop`)
       - `initialFile={initialFile}`
       - `defaultMode="solid_key"` (user can toggle `AI Cutout`, `Solid Key`, or `WebP Only` before saving)
       - `defaultAspect={category === 'portrait' ? 'portrait_3_4' : 'free'}`
       - `maxDim={category === 'portrait' ? 1024 : 1920}`
       - `confirmLabel={autoSelectOnUpload && onSelect ? 'Save & Select WebP' : 'Confirm & Upload WebP'}`
       - `onConfirmFile={async (file, _previewUrl, thumbnail) => { ... }}`:
         1. Calls `adminUploadNarrativeAsset({ file, thumbnail, category, label: customLabel.trim() || cleanLabelFromFilename(file.name), tags: parsedTags })`.
         2. Calls `handleAssetsCreated([created])`.
         3. If `autoSelectOnUpload && onSelect`, calls `onSelect(created)` (binds asset and closes window). Otherwise resets label/tags and switches back to `onModeChange('browse')`.
   - **`mode === 'upload'`**:
     - Render the batch uploader (`TacticalMediaSlot` `variant="batch"` wired to `adminUploadNarrativeAsset` and `handleAssetsCreated`).

5. **Unified Post-Upload Callback (`handleAssetsCreated`)**:
   ```ts
   const handleAssetsCreated = useCallback(
     (created: NarrativeAsset[]) => {
       if (!created.length) return;
       setAssets((prev) => {
         const existingIds = new Set(prev.map((a) => a.id));
         const fresh = created.filter((c) => !existingIds.has(c.id));
         return [...fresh, ...prev];
       });
       onUploaded?.(created);
       if (category === 'music') {
         void loadRemoteBgmTracks(true);
       } else if (category === 'sfx' || category === 'voice') {
         void loadSfxBank(true);
       }
     },
     [category, onUploaded]
   );
   ```

---

### Step 5: Create `src/components/common/UnifiedMediaLibraryWindow.tsx` & Mount in `src/App.tsx`
1. **Inspect `src/components/common/FloatingWindow.tsx` first** to match its exact prop names (`open`/`isOpen`, `onClose`, `title`, initial dimensions/position, z-index).
2. Return `null` when `!isOpen`.
3. Render the 5-category tab bar (`Music (BGM)`, `Sound Effects`, `Voice Clips`, `Portraits`, `Backdrops`) at the top of the window body unless `lockCategory === true`.
4. Render `<SPAMediaLibraryPanel />` wired to `useMediaLibraryStore`:
   - `category={category}`
   - `mode={mode}`
   - `initialFile={initialFile}`
   - `autoSelectOnUpload={autoSelectOnUpload}`
   - `onModeChange={setMode}`
   - `onUploaded={onUploaded}`
   - `onSelect={onSelect ? (asset) => { onSelect(asset); close(); } : undefined}`
5. On window close, call `useAdminAudioStore.getState().stop()` and `close()`.
6. Mount `<UnifiedMediaLibraryWindow />` once near the root of `src/App.tsx`.

---

### Step 6: Migrate Every Admin Console Image Upload & Picker Surface
Across Pilot Creator, Campaign Builder, Lore/AI, Login Spread, Storefront, Resources, Commander Narrative, etc.:
- Replace local upload dropzones / `<input type="file">` handlers / custom media modals with:
  ```ts
  useMediaLibraryStore.getState().open({
    category: 'portrait', // or 'backdrop' | 'music' | 'sfx' | 'voice'
    lockCategory: false,  // set true if the field strictly requires one category
    mode: 'browse',       // or 'cutout' on an explicit "Snip & Upload" button
    title: 'Media Library · Select or Upload',
    autoSelectOnUpload: true,
    onSelect: (asset) => {
      // bind asset.filePath (and asset.thumbnailPath if used)
    },
  });
  ```
- If a preview slot supports dropping a local image file directly onto it, intercept `onDrop` and call `useMediaLibraryStore.getState().open({ category, initialFile: droppedFile, mode: 'cutout', autoSelectOnUpload: true, onSelect })` so the file always passes through pre-save background snipping first.

---

### Step 7: Update `REPO_MAP.md` & Verify
1. Add `useMediaLibraryStore.ts` under `stores/` and `UnifiedMediaLibraryWindow.tsx` under `components/common/` in `REPO_MAP.md`.
2. Run typecheck & build:
   ```bash
   npx tsc --noEmit
   npm run build
   ```
3. Manual QA checklist:
   - [ ] Admin Console sidebar no longer shows the 5 separate Media Library tabs.
   - [ ] Global Header Admin / Dev dropdown contains one **`Media Library`** button that opens `UnifiedMediaLibraryWindow` with all 5 category tabs.
   - [ ] No legacy inline `[BATCH UPLOAD]` dropbox appears above the asset grid/list.
   - [ ] Image uploads default to `Snip & Upload` (`SmartAssetDropzone`), allowing AI Cutout / Solid Key / Snip Gap + Label + Tags **before** saving to MinIO/DB.
   - [ ] Pilot Creator, Campaign Builder, Lore/AI, Login Spread, Storefront, and Resources all summon the exact same floating window; picking or saving a newly snipped asset binds it and closes cleanly.
   - [ ] Closing the floating window stops active `useAdminAudioStore` playback and clears callbacks.
