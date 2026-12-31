#!/usr/bin/env python3
"""
scripts/batch_convert_ui_kit.py
Batch-converts UI kit images from nested subfolders into flat, trimmed RGBA WebP
assets in src/assets/frames/.

Pipeline per image:
  1. Pre-transparent RGBA guard: assets that already have transparent outer
     borders (e.g. pure #FFFFFF CSS masks) skip white keying and go straight
     to auto-trim + WebP encoding.
  2. Add alpha & flood-key outer #FFFFFF background from all 4 borders.
  3. Hollow interior cutout pass: removes large interior pure-white pockets
     (e.g. hollow frame centers) while preserving metallic bevel highlights.
  4. 1px alpha edge defringe + nearest-opaque RGB decontamination to eliminate
     white halos on dark tactical UI surfaces.
  5. Tight transparent-margin auto-trim (alpha > 8) + cwebp encoding.
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".bmp", ".tif", ".tiff", ".webp"}
ALPHA_TRIM_THRESHOLD = 8

CROSS_FOOTPRINT = np.array(
    [[0, 1, 0],
     [1, 0, 1],
     [0, 1, 0]],
    dtype=bool,
)

CROSS_SELF_FOOTPRINT = np.array(
    [[0, 1, 0],
     [1, 1, 1],
     [0, 1, 0]],
    dtype=bool,
)

BOX_3X3 = np.ones((3, 3), dtype=np.int8)


def has_preexisting_transparent_bg(im: Image.Image) -> bool:
    """Return True if the image already carries transparent outer border pixels."""
    if im.mode not in ("RGBA", "LA") and "transparency" not in im.info:
        return False
    rgba = im.convert("RGBA")
    alpha = np.asarray(rgba, dtype=np.uint8)[:, :, 3]
    border = np.concatenate([alpha[0, :], alpha[-1, :], alpha[:, 0], alpha[:, -1]])
    return float((border < 10).mean()) > 0.10


def key_white_background(
    rgba: np.ndarray,
    tolerance: float = 24.0,
    feather: float = 12.0,
    interior_tolerance: float = 10.0,
    min_pocket_pixels: int = 20000,
) -> tuple[np.ndarray, int]:
    """Remove outer white backdrop and large interior pure-white frame cutouts."""
    out = rgba.copy()
    rgb = out[:, :, :3].astype(np.float32)
    alpha = out[:, :, 3].astype(np.float32)

    diff = 255.0 - rgb
    dist = np.sqrt((diff * diff).sum(axis=2))

    bg_cand = dist <= tolerance

    # Pass 1: 4-way border-connected outer background
    labeled, _ = ndimage.label(bg_cand)
    border_labels = np.unique(
        np.concatenate([labeled[0, :], labeled[-1, :], labeled[:, 0], labeled[:, -1]])
    )
    border_labels = border_labels[border_labels != 0]
    outer_removed = np.isin(labeled, border_labels)

    # Pass 2: Large interior pure-white pockets (hollow frames) expanded within tolerance
    inner_seed_cand = (dist <= interior_tolerance) & (~outer_removed)
    inner_labeled, num_inner = ndimage.label(inner_seed_cand, structure=BOX_3X3)
    pockets_removed = 0
    if num_inner > 0:
        counts = np.bincount(inner_labeled.ravel())
        counts[0] = 0
        big_labels = np.flatnonzero(counts >= min_pocket_pixels)
        if big_labels.size > 0:
            pockets_removed = int(big_labels.size)
            confirmed_seeds = np.isin(inner_labeled, big_labels)
            rem_cand = bg_cand & (~outer_removed)
            rem_labeled, _ = ndimage.label(rem_cand)
            hit_labels = np.unique(rem_labeled[confirmed_seeds])
            hit_labels = hit_labels[hit_labels != 0]
            inner_removed = np.isin(rem_labeled, hit_labels)
        else:
            inner_removed = np.zeros_like(outer_removed)
    else:
        inner_removed = np.zeros_like(outer_removed)

    removed = outer_removed | inner_removed
    alpha[removed] = 0.0

    # Pass 3: Smooth feathered rim around removed regions (2px band for JPEG AA)
    if feather > 0:
        rim_zone = ndimage.binary_dilation(removed, structure=CROSS_SELF_FOOTPRINT, iterations=2) & (~removed)
        rim_mask = rim_zone & (dist <= (tolerance + feather))
        if np.any(rim_mask):
            ratio = np.clip((dist[rim_mask] - tolerance) / feather, 0.0, 1.0)
            alpha[rim_mask] = np.round(alpha[rim_mask] * ratio)

    out[:, :, 3] = np.clip(np.round(alpha), 0, 255).astype(np.uint8)
    return out, pockets_removed


def defringe_alpha_edges(
    rgba: np.ndarray,
    erode_px: int = 1,
    decontaminate: bool = True,
) -> np.ndarray:
    """Erode 1px hard halo and replace fringe RGB with nearest opaque neighbor colors."""
    out = rgba.copy()
    alpha = out[:, :, 3].astype(np.float32)

    # Stage 1: Gentle edge alpha erosion (matches src/utils/assetAlpha/aiCutoutAndDefringe.ts)
    for _ in range(max(0, erode_px)):
        padded = np.pad(alpha, 1, mode="edge")
        up = padded[:-2, 1:-1]
        down = padded[2:, 1:-1]
        left = padded[1:-1, :-2]
        right = padded[1:-1, 2:]

        min_n = np.minimum(np.minimum(up, down), np.minimum(left, right))
        avg_n = (up + down + left + right) * 0.25

        next_alpha = alpha.copy()
        semi = (alpha > 0) & (alpha < 255)
        next_alpha[semi] = np.minimum(alpha[semi], min_n[semi])

        hard_edge = (alpha == 255) & (min_n == 0)
        next_alpha[hard_edge] = np.clip(np.round(avg_n[hard_edge] * 0.65), 0, 234)
        alpha = next_alpha

    out[:, :, 3] = np.clip(np.round(alpha), 0, 255).astype(np.uint8)

    # Stage 2: Distance-weighted 5x5 color decontamination on fringe pixels (10 < a < 235)
    if decontaminate:
        a_u8 = out[:, :, 3]
        fringe = (a_u8 > 10) & (a_u8 < 235)
        if np.any(fringe):
            opaque = (a_u8 >= 240).astype(np.float32)
            kernel = np.zeros((5, 5), dtype=np.float32)
            for dy in range(-2, 3):
                for dx in range(-2, 3):
                    if dx == 0 and dy == 0:
                        continue
                    kernel[dy + 2, dx + 2] = 1.0 / (dx * dx + dy * dy)

            w_sum = ndimage.convolve(opaque, kernel, mode="constant", cval=0.0)
            valid = fringe & (w_sum > 1e-6)
            if np.any(valid):
                rgb = out[:, :, :3].astype(np.float32)
                for c in range(3):
                    ch_sum = ndimage.convolve(rgb[:, :, c] * opaque, kernel, mode="constant", cval=0.0)
                    out[:, :, c][valid] = np.clip(np.round(ch_sum[valid] / w_sum[valid]), 0, 255).astype(np.uint8)

    # Zero RGB on fully transparent pixels for clean WebP compression
    out[out[:, :, 3] == 0, :3] = 0
    return out


def trim_alpha(rgba: np.ndarray, threshold: int = ALPHA_TRIM_THRESHOLD) -> np.ndarray:
    """Tightly crop to pixels where alpha > threshold."""
    mask = rgba[:, :, 3] > threshold
    if not np.any(mask):
        return rgba
    ys = np.flatnonzero(mask.any(axis=1))
    xs = np.flatnonzero(mask.any(axis=0))
    return rgba[ys[0] : ys[-1] + 1, xs[0] : xs[-1] + 1]


def encode_webp(im: Image.Image, out_path: Path, quality: int = 92) -> None:
    """Encode RGBA PIL Image via cwebp matching scripts/convert_ui_frame.sh settings."""
    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
        tmp_path = Path(tmp.name)
    try:
        im.save(tmp_path, format="PNG")
        cmd = [
            "cwebp",
            "-q", str(quality),
            "-m", "6",
            "-alpha_q", "100",
            str(tmp_path),
            "-o", str(out_path),
        ]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    finally:
        if tmp_path.exists():
            tmp_path.unlink()


def process_file(
    src_path: Path,
    out_path: Path,
    quality: int,
    max_dim: int,
    tolerance: float,
    feather: float,
    interior_tolerance: float,
    min_pocket_pixels: int,
    erode_px: int,
) -> dict[str, object]:
    im = Image.open(src_path)
    orig_w, orig_h = im.size
    pre_transparent = has_preexisting_transparent_bg(im)
    rgba = np.asarray(im.convert("RGBA"), dtype=np.uint8)

    pockets = 0
    if not pre_transparent:
        rgba, pockets = key_white_background(
            rgba,
            tolerance=tolerance,
            feather=feather,
            interior_tolerance=interior_tolerance,
            min_pocket_pixels=min_pocket_pixels,
        )
        rgba = defringe_alpha_edges(rgba, erode_px=erode_px, decontaminate=True)
    else:
        rgba = rgba.copy()
        rgba[rgba[:, :, 3] == 0, :3] = 0

    trimmed = trim_alpha(rgba)
    out_im = Image.fromarray(trimmed, mode="RGBA")

    if max_dim > 0 and max(out_im.size) > max_dim:
        scale = max_dim / max(out_im.size)
        new_size = (max(1, round(out_im.width * scale)), max(1, round(out_im.height * scale)))
        out_im = out_im.resize(new_size, Image.Resampling.LANCZOS)

    encode_webp(out_im, out_path, quality=quality)

    # Verify readable WebP RGBA
    with Image.open(out_path) as check:
        if check.format != "WEBP":
            raise RuntimeError(f"Expected WEBP output for {out_path}, got {check.format}")
        final_w, final_h = check.size

    return {
        "orig": f"{orig_w}x{orig_h}",
        "final": f"{final_w}x{final_h}",
        "mode": "rgba-mask" if pre_transparent else "keyed",
        "pockets": pockets,
        "bytes": out_path.stat().st_size,
    }


def collect_images(src_dir: Path) -> list[Path]:
    files: list[Path] = []
    for root, _, filenames in os.walk(src_dir):
        root_path = Path(root)
        # Only process images inside subfolders of src_dir (or directly if none)
        if root_path == src_dir:
            continue
        for name in sorted(filenames):
            p = root_path / name
            if p.suffix.lower() in IMAGE_EXTS:
                files.append(p)
    files.sort()
    return files


def main() -> int:
    parser = argparse.ArgumentParser(description="Batch alpha-key, trim, and convert UI kit assets to flat WebP.")
    parser.add_argument(
        "--src",
        type=Path,
        default=Path("lore/ui_kits/01_tactical_gunmetal"),
        help="Source UI kit directory containing subfolders of images.",
    )
    parser.add_argument(
        "--dst",
        type=Path,
        default=Path("src/assets/frames"),
        help="Flat destination directory for .webp files.",
    )
    parser.add_argument("--quality", type=int, default=92, help="cwebp quality (default: 92).")
    parser.add_argument("--max-dim", type=int, default=0, help="Optional max edge px (0 = keep native trimmed size).")
    parser.add_argument("--tolerance", type=float, default=24.0, help="White key RGB distance tolerance.")
    parser.add_argument("--feather", type=float, default=12.0, help="Anti-aliased feather distance beyond tolerance.")
    parser.add_argument("--interior-tolerance", type=float, default=10.0, help="Strict pure-white seed tolerance for hollow interiors.")
    parser.add_argument("--min-pocket-pixels", type=int, default=20000, help="Minimum pixel area for interior hollow cutout.")
    parser.add_argument("--erode-px", type=int, default=1, help="Edge alpha erosion passes before RGB decontamination.")
    parser.add_argument("--delete-originals", action="store_true", help="Remove source files after verified conversion.")
    parser.add_argument("--dry-run", action="store_true", help="List planned conversions without writing files.")
    args = parser.parse_args()

    if shutil.which("cwebp") is None:
        print("Error: 'cwebp' not found in PATH.", file=sys.stderr)
        return 1

    if not args.src.is_dir():
        print(f"Error: Source directory not found: {args.src}", file=sys.stderr)
        return 1

    sources = collect_images(args.src)
    if not sources:
        print(f"No images found in subfolders of {args.src}", file=sys.stderr)
        return 1

    # Check for stem collisions before writing anything
    seen_stems: dict[str, Path] = {}
    for p in sources:
        stem = p.stem
        if stem in seen_stems:
            print(f"Error: Duplicate output stem '{stem}' from {seen_stems[stem]} and {p}", file=sys.stderr)
            return 1
        seen_stems[stem] = p

    if args.dry_run:
        for p in sources:
            print(f"[DRY-RUN] {p.relative_to(args.src)} -> {args.dst / (p.stem + '.webp')}")
        print(f"Total: {len(sources)} files.")
        return 0

    args.dst.mkdir(parents=True, exist_ok=True)

    total_bytes = 0
    for idx, src_path in enumerate(sources, start=1):
        out_path = args.dst / f"{src_path.stem}.webp"
        info = process_file(
            src_path=src_path,
            out_path=out_path,
            quality=args.quality,
            max_dim=args.max_dim,
            tolerance=args.tolerance,
            feather=args.feather,
            interior_tolerance=args.interior_tolerance,
            min_pocket_pixels=args.min_pocket_pixels,
            erode_px=args.erode_px,
        )
        total_bytes += int(info["bytes"])
        kb = int(info["bytes"]) / 1024.0
        print(
            f"[{idx:02d}/{len(sources):02d}] {out_path.name:30s} "
            f"{str(info['orig']):10s} -> {str(info['final']):10s} "
            f"({info['mode']:9s}, pockets={info['pockets']}) {kb:6.1f} KB"
        )
        if args.delete_originals:
            src_path.unlink()

    print(f"\nConverted {len(sources)} images -> {args.dst} ({total_bytes / (1024 * 1024):.2f} MB total)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
