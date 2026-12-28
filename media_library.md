# CLI Handoff: Unified Floating Media Library & Pre-Save Cutout Uploader

## Objective
1. **Eliminate all legacy inline `[BATCH UPLOAD]` dropboxes** (`TacticalMediaSlot` `variant="batch"`) from Media Library views (`music`, `sfx`, `voice`, `portrait`, `backdrop`).
2. **Guarantee pre-save background snipping for images:** Every image upload routes through the client-side `SmartAssetDropzone` (`AI Cutout`, `Solid Key`, `Snip Gap` wand, `WebP Only`) with optional **Label** and **Tags** inputs *before* `adminUploadNarrativeAsset` is ever called. Zero un-snipped images hit MinIO or PostgreSQL until the user clicks **Confirm & Upload WebP**.
3. **Uniform Floating Window everywhere in Admin Console:** Create one global Zustand-controlled `FloatingWindow` (`UnifiedMediaLibraryWindow`) that pulls up identically from every image upload or asset-picking surface across `src/components/admin/`.

---

## Guardrails & Repo Rules
- **Do NOT run recursive `ls -R` or `find` sweeps**; use the explicit paths below from `REPO_MAP.md` and targeted `rg` searches strictly inside `src/components/admin/`.
- **Do NOT modify backend contracts** (`backend/internal/api/media_service.go`, `narrative_assets_handlers.go`, `narrative_storage.go`, or `campaignAdminService.ts`). All media library uploads continue using `adminUploadNarrativeAsset`.
- **Do NOT upload before confirmation:** `SmartAssetDropzone` must remain 100% client-side until `onConfirmFile` executes.
- **Preserve strict TypeScript** (`npx tsc --noEmit` must pass cleanly).

---

## File Manifest

### Create
1. `src/stores/useMediaLibraryStore.ts` — Global Zustand controller for the floating Media Library / Uploader window.
2. `src/components/common/UnifiedMediaLibraryWindow.tsx` — Root-mounted `FloatingWindow` host wrapping `SPAMediaLibraryPanel`.

### Modify
3. `src/App.tsx` — Mount `<UnifiedMediaLibraryWindow />` once at the root shell level.
4. `src/components/admin/SPAMediaLibraryPanel.tsx` — Remove the inline `TacticalMediaSlot` dropbox; add floating/picker/mode support, pre-save cutout metadata (`label`, `tags`), and unified post-upload cache refresh.
5. `REPO_MAP.md` — Register `useMediaLibraryStore.ts` and `UnifiedMediaLibraryWindow.tsx`.

### Exhaustive Admin Console Sweep (Route ALL Image Uploaders & Pickers Here)
Run a targeted search inside `src/components/admin/` for `TacticalMediaSlot`, `AlphaCutoutDialog`, `adminUploadNarrativeAsset`, and `<input` with `type="file"`, then migrate every image upload/picker surface across:
- `src/components/admin/SPAMediaLibraryPanel.tsx`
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
- `src/components/admin/ui/` (keep `TacticalMediaSlot` only if still needed for audio batch queues; remove any legacy inline image dropboxes).

---

## Step-by-Step Implementation Spec

### Step 1: Create `src/stores/useMediaLibraryStore.ts`
Use the curried Zustand TypeScript signature (`create<MediaLibraryState>()(...)`) so any admin component can summon the floating window with a one-liner.

```ts
// src/stores/useMediaLibraryStore.ts
import { create } from 'zustand';
import type { NarrativeAsset, NarrativeAssetCategory } from '../services/campaignAdminService';

export type MediaLibraryMode = 'browse' | 'upload' | 'cutout';

export interface MediaLibraryOpenOptions {
  category?: NarrativeAssetCategory;
  lockCategory?: boolean;
  /** Defaults to 'cutout' when opening an image upload, 'upload' for audio, or 'browse' for picking */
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
  /** If true (default when onSelect is provided), automatically select & close right after uploading a new asset */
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

### Step 2: Refactor `src/components/admin/SPAMediaLibraryPanel.tsx`

1. **Extend `SPAMediaLibraryPanelProps`**:
   ```ts
   export interface SPAMediaLibraryPanelProps {
     category: NarrativeAssetCategory;
     isFloating?: boolean;
     lockCategory?: boolean;
     mode?: MediaLibraryMode;
     initialFile?: File | null;
     autoSelectOnUpload?: boolean;
     onCategoryChange?: (category: NarrativeAssetCategory) => void;
     onModeChange?: (mode: MediaLibraryMode) => void;
     onSelect?: (asset: NarrativeAsset) => void;
     onUploaded?: (created: NarrativeAsset[]) => void;
   }
   ```

2. **Delete the legacy inline dropbox**:
   - Remove `const [showDropzone, setShowDropzone] = useState<boolean>(true);`.
   - Remove the `{showDropzone && <TacticalMediaSlot key={category} variant="batch" ... />}` block from the browse view so asset grids/lists occupy the full height.

3. **Unify Top-Right Upload Triggers**:
   - **When embedded in Admin (`!isFloating`)**:
     - For **images** (`portrait`, `backdrop`): Replace the separate `Snip & Upload` + `Hide Upload` buttons with a single primary **`Upload / Snip`** button that opens the floating window in `mode: 'cutout'`:
       ```ts
       useMediaLibraryStore.getState().open({
         category,
         mode: 'cutout',
         onUploaded: handleAssetsCreated,
       });
       ```
     - For **audio** (`music`, `sfx`, `voice`): Replace `Hide Upload` with **`Upload`** opening the floating window in `mode: 'upload'`.
   - **When inside the Floating Window (`isFloating`)**:
     - Render a compact segmented mode switcher in the header:
       - Audio categories: `Browse` | `Batch Upload`
       - Image categories (`portrait`, `backdrop`): `Browse` | `Snip & Upload` (`cutout`) | `Batch Upload` (`upload`)
     - **`mode === 'cutout'` (Pre-Save Image Workbench — default for image uploads)**:
       - Render compact **Custom Label** and **Tags (comma-separated)** inputs directly above `<SmartAssetDropzone />` (reset when `category` changes).
       - Render `<SmartAssetDropzone />` inline with:
         - `key={category}` (prevents stale `sourceFile`, `manualSnipSeeds`, and cached `ImageData` refs across category switches)
         - `initialFile={initialFile}`
         - `defaultMode="solid_key"` (user can switch to `AI Cutout` or `WebP Only` before saving)
         - `defaultAspect={category === 'portrait' ? 'portrait_3_4' : 'free'}`
         - `maxDim={category === 'portrait' ? 1024 : 1920}`
         - `confirmLabel={autoSelectOnUpload && onSelect ? 'Save & Select WebP' : 'Confirm & Upload WebP'}`
         - `onConfirmFile={async (file, _previewUrl, thumbnail) => { ... }}`:
           1. Calls `adminUploadNarrativeAsset({ file, thumbnail, category, label: customLabel.trim() || cleanLabelFromFilename(file.name), tags: parsedTags })`.
           2. Calls `handleAssetsCreated([created])`.
           3. If `autoSelectOnUpload && onSelect`, calls `onSelect(created)` (which binds the asset and closes the floating window). Otherwise clears `customLabel`/`tagsInput` and switches `mode` back to `'browse'`.
     - **`mode === 'upload'`**:
       - Render the batch uploader (`TacticalMediaSlot` `variant="batch"` wired to `adminUploadNarrativeAsset` and `handleAssetsCreated`).
     - Keep the per-card `Scissors` icon button on existing image cards (`cutoutTarget.kind === 'existing'`) opening `<AlphaCutoutDialog />` so re-cutting an already-saved library asset still works.

4. **Unify Post-Upload Side Effects (`handleAssetsCreated`)**:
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

5. **Add Picker Mode (`onSelect`)**:
   - When `onSelect` is passed:
     - Audio rows display a `SELECT` `DeckButton`.
     - Image cards display a `SELECT` button and support double-clicking the card to pick immediately.

---

### Step 3: Create `src/components/common/UnifiedMediaLibraryWindow.tsx`
1. **Inspect `src/components/common/FloatingWindow.tsx` first** to match its exact prop names (`open`/`isOpen`, `onClose`, `title`, initial dimensions/position, z-index).
2. Return `null` when `!isOpen` so there is zero background overhead when closed.
3. Render the 5-category tab bar (`Music (BGM)`, `Sound Effects`, `Voice Clips`, `Portraits`, `Backdrops`) at the top of the window unless `lockCategory === true`.
4. Render `<SPAMediaLibraryPanel />` with:
   - `isFloating`
   - `category={category}`
   - `lockCategory={lockCategory}`
   - `mode={mode}`
   - `initialFile={initialFile}`
   - `autoSelectOnUpload={autoSelectOnUpload}`
   - `onCategoryChange={setCategory}`
   - `onModeChange={setMode}`
   - `onUploaded={onUploaded}`
   - `onSelect={onSelect ? (asset) => { onSelect(asset); close(); } : undefined}`
5. On close, call `useAdminAudioStore.getState().stop()` and `close()`.

---

### Step 4: Mount Once in `src/App.tsx`
- Import and mount `<UnifiedMediaLibraryWindow />` once at the root of `src/App.tsx` so it floats cleanly above all admin dashboards and modal/editor panels.

---

### Step 5: Migrate Every Admin Console Image Upload Surface
For **every** component under `src/components/admin/` that uploads or picks images (portraits, backdrops, login spreads, pilot art, resource icons, lore emblems, storefront thumbnails, campaign cutscenes):
- Remove ad-hoc inline dropzones / hidden `<input type="file">` upload handlers that bypass the library.
- Replace the trigger button (or drop target) with:
  ```ts
  useMediaLibraryStore.getState().open({
    category: 'portrait', // or 'backdrop' | 'music' | 'sfx' | 'voice'
    lockCategory: false,  // set true if the field strictly requires one category
    mode: 'browse',       // or 'cutout' when clicking an explicit "Upload / Snip New" button
    title: 'Media Library · Select or Upload',
    autoSelectOnUpload: true,
    onSelect: (asset) => {
      // bind asset.filePath (and asset.thumbnailPath if used)
    },
  });
  ```
- If a field supports dragging a local image file directly onto a preview slot, intercept `onDrop` and pass `initialFile: droppedFile` into `useMediaLibraryStore.getState().open({ category, initialFile: droppedFile, mode: 'cutout', autoSelectOnUpload: true, onSelect })` so the user **always** gets the pre-save background snip studio before the file is saved.

---

### Step 6: Update `REPO_MAP.md` & Verify
1. Add `useMediaLibraryStore.ts` under `stores/` and `UnifiedMediaLibraryWindow.tsx` under `components/common/` in `REPO_MAP.md`.
2. Run verification:
   ```bash
   npx tsc --noEmit
   npm run build
   ```
3. Manual QA checklist:
   - [ ] All Media Library tabs (`Music`, `SFX`, `Voice`, `Portraits`, `Backdrops`) render with **no** legacy inline dropbox.
   - [ ] Uploading a new image opens `UnifiedMediaLibraryWindow` directly in `Snip & Upload` (`SmartAssetDropzone`), allowing AI Cutout / Solid Key / Snip Gap + Label + Tags **before** any network request is sent to MinIO/DB.
   - [ ] Clicking `Confirm & Upload WebP` / `Save & Select WebP` saves the snipped RGBA WebP + 256px thumbnail, prepends it to the library, and (when opened from a picker) binds it and closes the window.
   - [ ] Every image upload/picker button across the Admin Console (Pilot Creator, Lore/AI, Campaign Builder, Login Spread, Storefront, Resources, etc.) pulls up the exact same `UnifiedMediaLibraryWindow`.
   - [ ] Switching categories inside the floating window resets `SmartAssetDropzone` cleanly (`key={category}`) and closing stops `useAdminAudioStore` playback.
