# Space Pirate's Arena — CLI Handoff & Codebase Audit Checklist

Use this document in a terminal session inside `space_pirates_arena` to verify every edit discussed in this chat was actually applied, catch any missing find-and-replace hunks, and confirm player builds stay free of ONNX/WebGPU bloat.

---

## 1. Quick Automated Audit Script

Run from the repository root (`~/Documents/space_pirates_arena`):

```bash
set -euo pipefail

echo "=== 1. TypeScript Check ==="
npx tsc --noEmit

echo "=== 2. LoginScreen.tsx Tactical Parity ==="
grep -n "TacticalFrame\|TelemetryWell\|ChamferButton\|spa-input-deck" src/components/system/LoginScreen.tsx
! grep -n "backdrop-blur-\[6px\]\|from-fuchsia-500/90" src/components/system/LoginScreen.tsx

echo "=== 3. assetAlphaProcessor.ts AI Guardrails ==="
grep -n "__ENABLE_ADMIN_TOOLS__\|isnet_quint8\|device: 'cpu'\|downscaleBlobForAi" src/utils/assetAlphaProcessor.ts
! grep -n "isnet_fp16" src/utils/assetAlphaProcessor.ts

echo "=== 4. PortraitUploadFrame.tsx Re-Cutout Trigger ==="
grep -n "AlphaCutoutDialog\|Scissors\|Edit alpha" src/components/admin/PortraitUploadFrame.tsx

echo "=== 5. MinioAssetUploadSlot.tsx AlphaCutout Wiring ==="
grep -n "AlphaCutoutDialog\|enableAlphaCutout\|uploadFinalAsset\|Scissors" src/components/admin/MinioAssetUploadSlot.tsx

echo "=== 6. SPAMediaLibraryPanel.tsx Snip & Upload Parity ==="
grep -n "cutoutTarget\|Snip &amp; Upload\|Snip & Upload\|AlphaCutoutDialog\|Scissors" src/components/admin/SPAMediaLibraryPanel.tsx

echo "=== 7. AssetDropzone.tsx Compact Cutout & Progress ==="
grep -n "stageNote\|CUTOUT: OFF\|CUTOUT: KEY\|CUTOUT: AI" src/components/admin/campaign/AssetDropzone.tsx

echo "=== 8. TacticalMediaSlot.tsx Batch Cutout & Flag Parity ==="
grep -n "batchCutoutMode\|batchAlphaAvailable\|wantsAlpha\|processAssetAlpha" src/components/admin/ui/TacticalMediaSlot.tsx

echo "=== AUDIT COMPLETE ==="
```

---

## 2. File-by-File Edit Ledger & Manual Verification

| # | Target File | Intended Updates | Key Audit Markers |
|---|---|---|---|
| 1 | `src/components/system/LoginScreen.tsx` | Swap glass/fuchsia HUD panel for `TacticalFrame`, `TelemetryWell`, `ChamferButton`, and `spa-input-deck` across session-ready and auth forms. | `TacticalFrame`, `TelemetryWell`, `ChamferButton`, `spa-input-deck`; no `from-fuchsia-500/90` |
| 2 | `src/utils/assetAlphaProcessor.ts` | Gate `removeBackgroundAI` behind `__ENABLE_ADMIN_TOOLS__`, add `downscaleBlobForAi` (`maxDim` default `1024`), lock `model: 'isnet_quint8'` and `device: 'cpu'`, remove `isnet_fp16` retry loop, forward `maxDim` in `processAssetAlpha`. | `__ENABLE_ADMIN_TOOLS__`, `downscaleBlobForAi`, `isnet_quint8`, `device: 'cpu'`; no `isnet_fp16` |
| 3 | `src/components/admin/PortraitUploadFrame.tsx` | Add hover `Scissors` button to re-open `AlphaCutoutDialog` on an already-uploaded portrait (`pendingFile = null`). | `Scissors`, `setPendingFile(null)`, `setCutoutOpen(true)` |
| 4 | `src/components/admin/MinioAssetUploadSlot.tsx` | Add `enableAlphaCutout` (defaulting to `category === 'portrait'`), `defaultCutoutMode`, `defaultCutoutAspect`, `maxCutoutDim`, `uploadFinalAsset`, `Cutout` button on existing images, and `AlphaCutoutDialog`. | `AlphaCutoutDialog`, `enableAlphaCutout`, `uploadFinalAsset`, `Cutout` |
| 5 | `src/components/admin/SPAMediaLibraryPanel.tsx` | Replace `cutoutAsset` with `cutoutTarget` (`new` \| `existing`), add **Snip & Upload** header button for non-audio categories, enable `Scissors` on both `portrait` and `backdrop` cards, pass category-aware `defaultAspect` and `maxDim` (`1024` / `1920`). | `cutoutTarget`, `Snip & Upload`, `cleanLabelFromFilename`, `maxDim` |
| 6 | `src/components/admin/campaign/AssetDropzone.tsx` | Add `stageNote` to `UploadItemState`, pass `onProgress` into `processAssetAlpha`, show `CUTOUT: OFF/KEY/AI` toggle in compact mode, update `effectiveHint` when cutout is active. | `stageNote`, `effectiveHint`, `CUTOUT: KEY`, `CUTOUT: AI` |
| 7 | `src/components/admin/ui/TacticalMediaSlot.tsx` | Respect explicit `alphaCutout.enabled` via `wantsAlpha`, add `batchCutoutMode` and `batchAlphaAvailable` for `variant="batch"`, route batch cutouts through `processAssetAlpha`, widen file `accept` when cutout is active. | `wantsAlpha`, `batchAlphaAvailable`, `batchCutoutMode`, `processAssetAlpha` |

---

## 3. Build & Bundle-Size Checks (ONNX / WebGPU Leak Audit)

1. **Confirm player build tree-shakes ONNX Runtime & WebGPU:**
   ```bash
   # Build with __ENABLE_ADMIN_TOOLS__=false (or your player build script)
   ls -lh dist/assets/*ort* dist/assets/*.wasm 2>/dev/null || echo "OK: No ORT/WASM artifacts in dist/assets"
   ```
2. **Confirm admin build still emits lazy-loaded assets (if applicable):**
   ```bash
   # After admin build, verify chunks exist and are not inlined into entry
   ls -lh dist/assets/*ort* dist/assets/*.wasm 2>/dev/null || true
   ```

---

## 4. Handoff Output Format for the CLI Agent

When pasting this handoff to a CLI runner, ask it to report:

- **Status per file:** `VERIFIED`, `PARTIAL` (list missing hunks), or `MISSING`.
- **Exact `git diff --stat`** if any patches had to be applied.
- **Any remaining unpatched funnels** (e.g., `MediaPickerModal.tsx` or secondary admin panels) discovered via `grep -rn "adminUploadNarrativeAsset\|optimizeImageForUpload" src/`.