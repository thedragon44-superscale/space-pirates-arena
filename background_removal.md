# Space Pirates Arena — Client-Side Alpha & Background Removal Asset Pipeline (CLI Handoff)

> **Scope:** Upgrade portrait and UI asset uploads (Pilot Kit Creator portraits, Narrative/Cutscene character emotes, and UI icons/badges) with a reusable, 100% browser-side `<SmartAssetDropzone />` that automatically removes backgrounds, defringes edges, trims dead space, and outputs clean RGBA `.webp` files before hitting the Go backend / S3.
> **Out of Scope:** Ship hull sprites and `scripts/build_ship_materials.py` PBR/ORM generation (untouched).

---

## 1. Hard Architectural Guardrails

1. **Zero Raspberry Pi 5 Server Overhead:** All segmentation, flood-fill, defringing, and `.webp` encoding runs client-side in Chrome (WebGPU/WASM + Canvas2D). Do **not** add Python/ML workers or heavy image processing to the Go backend.
2. **Lazy-Loaded ML Bundle:** Dynamically `import('@imgly/background-removal')` only when the user invokes **AI Cutout** so the main Arena bundle size and initial load time remain unaffected.
3. **Standard Go/S3 Upload Compatibility:** The component emits a standard browser `File` (`type: 'image/webp'`, `.webp` extension) so existing multipart upload endpoints and S3/MinIO storage work with zero backend changes.
4. **UI & Portal Hygiene:** Clean up `URL.createObjectURL()` handles on unmount/replace. Gate `react-hotkeys-hook` whenever the preview/editor modal is open.

---

## 2. Dependency Setup

Install the client-side ONNX background removal package in the frontend workspace:

```bash
npm install @imgly/background-removal
```

*Note: `@imgly/background-removal` fetches its quantized ONNX model weights on first use and caches them in the browser Cache API. If CSP headers on `spa.streetcode101.com` restrict external CDN fetches, self-host the `onnxruntime-web` WASM + model assets under `public/vendor/bg-removal/` and pass `publicPath: '/vendor/bg-removal/'` in the config.*

---

## 3. Core Image Processing Engine (`src/utils/assetAlphaProcessor.ts`)

Create a pure, stateless Canvas2D/WebAssembly utility module with the following pipeline stages:

### 3.1 Mode A — Solid-BG Key (`removeSolidBackground`)
Designed for studio/white-background character emotes and flat-backdrop UI assets (<20ms):
- Accepts `ImageData`, `tolerance: number` (`0..80`, default `24`), and `feather: number` (`0..12`, default `4`).
- Samples the 4 corner pixels (or user-clicked eyedropper pixel) to determine the target background RGB.
- Runs an iterative **4-way BFS flood-fill** from all border pixels within `tolerance` (Euclidean RGB distance) so interior white eyes/highlights/armor are **never** accidentally punched out.
- Applies soft alpha feathering along pixels between `tolerance` and `tolerance + feather`.

### 3.2 Mode B — AI Cutout (`removeBackgroundAI`)
Designed for complex, shaded, or noisy backgrounds:
- Dynamically imports `removeBackground` from `@imgly/background-removal`.
- Passes `{ model: 'isnet_fp16', output: { format: 'image/png' }, progress }` (falls back gracefully to `isnet_quint8` if needed).
- Decodes the returned PNG `Blob` into an `ImageData` buffer for downstream defringing and trimming.

### 3.3 Edge Defringe & Color Decontamination (`defringeAlphaEdges`)
Prevents white/dark halos from glowing when Pilot Collector Cards apply `drop-shadow(...)` rim lights:
- Accepts `ImageData`, `erodePx: number` (`0..3`, default `1`), and `decontaminate: boolean` (default `true`).
- **Alpha Erode:** For semi-transparent edge pixels (`0 < a < 255`), gently tightens alpha by `erodePx` to shave off 1px background bleed.
- **Color Decontamination:** For remaining fringe pixels (`10 < a < 235`), replaces their RGB with the average RGB of their nearest fully opaque (`a >= 240`) neighbors within a 2px radius while preserving their smooth alpha.

### 3.4 Auto-Trim, Aspect Normalization & WebP Export (`trimAndEncodeWebp`)
- Scans `ImageData` for the tightest non-transparent bounding box (`a > 8`).
- Supports `aspectPreset`:
  - `'free'` — tight crop + optional padding (default `4%`).
  - `'portrait_3_4'` — centers horizontally and aligns subject cleanly to the bottom edge inside a `3:4` frame (ideal for Pilot Collector Cards and Cutscene Portraits).
  - `'square_1_1'` — centers inside a `1:1` frame (ideal for UI icons, faction emblems, and badges).
- Clamps maximum output dimension (`maxDim`, default `1024px`) with `imageSmoothingQuality = 'high'`.
- Exports via `canvas.toBlob(cb, 'image/webp', 0.92)` and wraps in a `File` named `<originalStem>.webp`.

---

## 4. Reusable Component (`src/components/shared/SmartAssetDropzone.tsx`)

Build a self-contained dropzone + inline preview editor styled in the existing tactical bulkhead aesthetic (`bg-[#040814]`, `border-white/12`, `font-mono`).

### Props Interface
```ts
export type CutoutMode = 'ai' | 'solid_key' | 'none';
export type AssetAspectPreset = 'free' | 'portrait_3_4' | 'square_1_1';

export interface SmartAssetDropzoneProps {
  label?: string;
  currentImageUrl?: string | null;
  defaultMode?: CutoutMode;          // default: 'solid_key' for emotes, 'ai' for portraits
  defaultAspect?: AssetAspectPreset; // default: 'portrait_3_4'
  maxDim?: number;                   // default: 1024
  onConfirmFile: (file: File, previewUrl: string) => void | Promise<void>;
  disabled?: boolean;
}
```

### UX & Controls
1. **Drop / Click Target:** Accepts `.png`, `.jpg`, `.jpeg`, `.webp`.
2. **Live Checkerboard Preview:** Renders the processed result over a dark transparency checkerboard (`#0f172a` / `#1e293b` 8px grid) with a **Before / After** hold-or-toggle button.
3. **Mode Switcher:** `AI Cutout` | `Solid-BG Key` | `Original (WebP Only)`.
4. **Tuning Controls:**
   - *Solid-BG Key:* `Tolerance` slider (`0–80`) + optional click-on-canvas eyedropper to pick a custom background key color.
   - *Edge Cleanup:* `Defringe` slider (`0–3px`) + `Auto-Trim` checkbox.
   - *Framing:* `Aspect` selector (`Free`, `3:4 Portrait`, `1:1 Icon`).
5. **Status & Output Readout:** Displays progress bar during AI model load/inference, plus final output dimensions and `.webp` file size (e.g., `768×1024 • 48 KB WebP`).
6. **Confirm Action:** Calls `onConfirmFile(processedWebpFile, objectUrl)` which hands off directly to the parent's existing upload mutation.

---

## 5. Integration Points

Wire `<SmartAssetDropzone />` into existing portrait and UI asset upload flows:
1. **Pilot Kit Creator (Portrait Upload):** Set `defaultMode="ai"`, `defaultAspect="portrait_3_4"`, `maxDim={1024}`.
2. **Campaign / Narrative Cutscene Character Emotes:** Set `defaultMode="solid_key"`, `defaultAspect="portrait_3_4"`, `maxDim={1024}` (fast instant keying for white-background emote sheets).
3. **UI Badges / Faction Icons / Emblems:** Set `defaultMode="solid_key"`, `defaultAspect="square_1_1"`, `maxDim={512}`.

---

## 6. Verification Checklist

- [ ] Dropping a white-background character emote in `Solid-BG Key` mode removes the outer background in <50ms without punching out interior white eyes or armor highlights.
- [ ] Dropping a complex-background portrait in `AI Cutout` mode lazy-loads `@imgly/background-removal`, displays progress, and outputs a clean alpha cutout with zero backend CPU/RAM usage on the Pi 5.
- [ ] `defringeAlphaEdges` eliminates white/dark 1px halos when the resulting `.webp` is rendered inside `PilotCollectorCard` with a colored `drop-shadow` rim light.
- [ ] Output file is a valid RGBA `image/webp` `File` that uploads cleanly through the existing Go/S3 endpoint.
- [ ] `URL.createObjectURL()` previews are properly revoked on file replace and component unmount.
