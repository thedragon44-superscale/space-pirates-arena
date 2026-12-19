#!/usr/bin/env python3
"""
Fleet's Mercy — Offline PBR Ship Material & 3D Volume Normal Generator (Milestone 2.1)

Processes all 19 ship PNGs in src/assets/ and outputs uniform 512x512 GPU-ready maps:
  - src/assets/normals/<name>_n.png     (RGB: 3D macro hull-dome + Sobel micro-panel RNM normals)
  - src/assets/materials/<name>_orm.png (RGBA: R=Roughness, G=Metallic, B=Emissive, A=TeamPaint)

Optional flags:
  --clean-albedo   Removes outer magenta/cyan silhouette fringe via interior edge-bleed dilation
                   (backs up originals to src/assets/_backup/ before overwriting).
  --contact-sheet  Saves scripts/materials_contact_sheet.png for visual inspection across all hulls.
  --size 512       Target output dimension for normals & ORM maps (default: 512 for TEXTURE_2D_ARRAY).
"""

import argparse
import shutil
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

SHIP_FILES = [
    "aegis.png",
    "assault.png",
    "cryo.png",
    "flagship.png",
    "grav.png",
    "ion.png",
    "lancer.png",
    "mining.png",
    "phantom.png",
    "plasma.png",
    "recon.png",
    "specter.png",
    "supply.png",
    "torpedo.png",
    "turret.png",
    "viper.png",
    "vortex.png",
    "wall.png",
    "warp.png",
]


def gaussian_blur_f32(arr: np.ndarray, radius: float) -> np.ndarray:
    """Fast separable Gaussian blur via Pillow on float32 [0..1] 2D array."""
    img = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8), mode="L")
    blurred = img.filter(ImageFilter.GaussianBlur(radius=radius))
    return np.asarray(blurred, dtype=np.float32) / 255.0


def rgb_to_hsv_np(rgb: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Vectorized RGB [0..1] -> HSV (H in [0..360], S in [0..1], V in [0..1])."""
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    maxc = np.maximum(np.maximum(r, g), b)
    minc = np.minimum(np.minimum(r, g), b)
    delta = maxc - minc

    v = maxc
    s = np.where(maxc > 1e-5, delta / np.maximum(maxc, 1e-5), 0.0)

    h = np.zeros_like(maxc)
    mask = delta > 1e-5
    rm = mask & (maxc == r)
    gm = mask & (maxc == g)
    bm = mask & (maxc == b)

    h[rm] = (60.0 * ((g[rm] - b[rm]) / delta[rm])) % 360.0
    h[gm] = (60.0 * ((b[gm] - r[gm]) / delta[gm]) + 120.0) % 360.0
    h[bm] = (60.0 * ((r[bm] - g[bm]) / delta[bm]) + 240.0) % 360.0
    return h, s, v


def detect_magenta_fringe(rgb: np.ndarray, alpha: np.ndarray) -> np.ndarray:
    """Detects outer magenta/pink silhouette halo (e.g. flagship.png, phantom.png)."""
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    magenta_score = np.minimum(r, b) - g

    # Restrict fringe detection to a ~5px band along the alpha silhouette
    soft_edge = gaussian_blur_f32((alpha > 0.05).astype(np.float32), radius=3.5)
    near_edge = (alpha > 0.02) & (soft_edge < 0.96)
    return near_edge & (magenta_score > 0.12) & (r > 0.22) & (b > 0.22)


def clean_albedo_fringe(rgba: np.ndarray) -> np.ndarray:
    """
    Replaces outer magenta fringe pixels and transparent bleed edges with nearest clean
    interior hull RGB via iterative 3x3 neighbor dilation (prevents dark/pink mipmap halos).
    """
    out = rgba.copy()
    rgb = out[..., :3]
    alpha = out[..., 3]

    fringe = detect_magenta_fringe(rgb, alpha)
    valid = (alpha > 0.55) & (~fringe)

    # Dilate clean interior colors outward over fringe + transparent halo pixels
    work_rgb = np.where(valid[..., None], rgb, 0.0)
    work_valid = valid.astype(np.float32)

    shifts = [(-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)]
    for _ in range(8):
        need = work_valid < 0.5
        if not np.any(need):
            break
        acc_rgb = np.zeros_like(work_rgb)
        acc_w = np.zeros_like(work_valid)
        for dy, dx in shifts:
            w = np.roll(np.roll(work_valid, dy, axis=0), dx, axis=1)
            c = np.roll(np.roll(work_rgb, dy, axis=0), dx, axis=1)
            acc_rgb += c * w[..., None]
            acc_w += w
        fill = need & (acc_w > 0.5)
        work_rgb[fill] = acc_rgb[fill] / acc_w[fill, None]
        work_valid[fill] = 1.0

    # Replace fringe pixels inside alpha AND zero-alpha neighbors (clean mipmap filtering)
    replace_mask = fringe | (alpha <= 0.55)
    out[..., :3] = np.where(replace_mask[..., None], work_rgb, rgb)
    return out


def sobel_gradients(height: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """3x3 Sobel X/Y derivatives on a float32 heightfield."""
    p = np.pad(height, 1, mode="edge")
    gx = (
        -p[:-2, :-2] + p[:-2, 2:]
        - 2.0 * p[1:-1, :-2] + 2.0 * p[1:-1, 2:]
        - p[2:, :-2] + p[2:, 2:]
    ) * 0.25
    gy = (
        -p[:-2, :-2] - 2.0 * p[:-2, 1:-1] - p[:-2, 2:]
        + p[2:, :-2] + 2.0 * p[2:, 1:-1] + p[2:, 2:]
    ) * 0.25
    return gx, gy


def rnm_blend(n_base: np.ndarray, n_detail: np.ndarray) -> np.ndarray:
    """Reoriented Normal Mapping (RNM) — blends micro-panel normals onto macro 3D hull dome."""
    t = n_base.copy()
    t[..., 2] += 1.0
    u = n_detail.copy()
    u[..., 0] = -u[..., 0]
    u[..., 1] = -u[..., 1]
    dot = np.sum(t * u, axis=-1, keepdims=True)
    r = t * (dot / np.maximum(t[..., 2:3], 1e-5)) - u
    norm = np.linalg.norm(r, axis=-1, keepdims=True)
    return r / np.maximum(norm, 1e-5)


def build_normal_and_orm(
    rgba_512: np.ndarray,
) -> tuple[np.ndarray, np.ndarray]:
    """
    Generates:
      - normal_rgb (H, W, 3) uint8 tangent-space normal map
      - orm_rgba   (H, W, 4) uint8 [Roughness, Metallic, Emissive, TeamPaint]
    """
    rgb = rgba_512[..., :3]
    alpha = rgba_512[..., 3]
    inside = alpha > 0.08

    h, s, v = rgb_to_hsv_np(rgb)
    luma = 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]
    fringe = detect_magenta_fringe(rgb, alpha)

    # 1. Emissive Mask (B channel):
    # Isolates luminous cyan/ice reactor vents & LEDs (flagship, phantom) without catching matte paint
    is_cyan_blue = (h >= 170.0) & (h <= 238.0)
    emissive_raw = np.where(
        inside & (~fringe) & is_cyan_blue,
        np.clip((s - 0.28) / 0.35, 0.0, 1.0) * np.clip((v - 0.48) / 0.35, 0.0, 1.0),
        0.0,
    )
    # Catch white-hot cores immediately adjacent to cyan vents
    emissive_halo = gaussian_blur_f32(emissive_raw, radius=2.0)
    white_hot = np.where(
        inside & (~fringe) & (emissive_halo > 0.12),
        np.clip((v - 0.86) / 0.12, 0.0, 1.0),
        0.0,
    )
    emissive = np.clip(np.maximum(emissive_raw, white_hot), 0.0, 1.0)

    # 2. Macro 3D Hull-Dome Normal + Micro-Panel Sobel Normal (RNM blended):
    hull_mask = (alpha > 0.35).astype(np.float32)
    macro_h = (
        0.55 * gaussian_blur_f32(hull_mask, radius=28.0)
        + 0.30 * gaussian_blur_f32(hull_mask, radius=12.0)
        + 0.15 * gaussian_blur_f32(hull_mask, radius=4.0)
    )
    mgx, mgy = sobel_gradients(macro_h)
    macro_strength = 4.2
    n_macro = np.stack([-mgx * macro_strength, -mgy * macro_strength, np.ones_like(mgx)], axis=-1)
    n_macro /= np.maximum(np.linalg.norm(n_macro, axis=-1, keepdims=True), 1e-5)

    # Flatten emissives + fringe in micro-height so glowing vents don't create false beveled spikes
    micro_h = np.where(emissive > 0.25, 0.5, luma)
    micro_h = np.where(inside, micro_h, 0.0)
    micro_h = gaussian_blur_f32(micro_h, radius=0.6)
    dgx, dgy = sobel_gradients(micro_h)
    detail_strength = 2.6
    n_detail = np.stack([-dgx * detail_strength, -dgy * detail_strength, np.ones_like(dgx)], axis=-1)
    n_detail /= np.maximum(np.linalg.norm(n_detail, axis=-1, keepdims=True), 1e-5)

    n_final = rnm_blend(n_macro, n_detail)
    neutral = np.array([0.0, 0.0, 1.0], dtype=np.float32)
    n_final = np.where(inside[..., None], n_final, neutral)
    normal_rgb = np.clip((n_final * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)

    # 3. Roughness (R channel) & Metallic (G channel):
    # Dark panel seams -> matte rough; mid-tone steel -> metallic; bright painted/white hulls -> dielectric paint
    seam_mask = np.clip((0.18 - luma) / 0.15, 0.0, 1.0)
    painted_accent = np.clip((s - 0.32) / 0.30, 0.0, 1.0) * (1.0 - emissive)
    bright_paint = np.clip((luma - 0.62) / 0.28, 0.0, 1.0) * (1.0 - s)

    roughness = 0.56 - 0.26 * np.clip(luma, 0.0, 1.0) + 0.28 * seam_mask + 0.08 * painted_accent
    roughness = np.where(emissive > 0.3, 0.22, roughness)
    roughness = np.clip(roughness, 0.18, 0.90)

    metallic = 0.72 * (1.0 - seam_mask * 0.75) * (1.0 - painted_accent * 0.72) * (1.0 - bright_paint * 0.55)
    metallic = np.where(emissive > 0.3, 0.10, metallic)
    metallic = np.clip(metallic, 0.08, 0.88)

    # 4. Team / Livery Paint Mask (A channel):
    # Selects mid-to-bright armor plates while preserving dark panel seams, emissive vents, and outer edges
    panel_body = np.clip((luma - 0.16) / 0.24, 0.0, 1.0) * (1.0 - emissive)
    interior_weight = np.clip((macro_h - 0.15) / 0.35, 0.0, 1.0)
    team_paint = np.where(
        inside & (~fringe),
        np.clip(panel_body * (0.45 + 0.55 * interior_weight) * (1.0 - seam_mask * 0.85), 0.0, 1.0),
        0.0,
    )

    orm_rgba = np.stack(
        [
            np.clip(roughness * 255.0, 0, 255),
            np.clip(metallic * 255.0, 0, 255),
            np.clip(emissive * 255.0, 0, 255),
            np.clip(team_paint * 255.0, 0, 255),
        ],
        axis=-1,
    ).astype(np.uint8)

    return normal_rgb, orm_rgba


def make_contact_row(
    albedo_rgb: np.ndarray,
    normal_rgb: np.ndarray,
    orm_rgba: np.ndarray,
    thumb: int = 128,
) -> Image.Image:
    """Creates a 5-column visual inspection strip: Albedo | Normal | R/M | Emissive | TeamPaint."""
    tiles = [
        Image.fromarray(albedo_rgb, mode="RGB"),
        Image.fromarray(normal_rgb, mode="RGB"),
        Image.fromarray(
            np.stack([orm_rgba[..., 0], orm_rgba[..., 1], np.zeros_like(orm_rgba[..., 0])], axis=-1),
            mode="RGB",
        ),
        Image.fromarray(
            np.stack([np.zeros_like(orm_rgba[..., 2]), orm_rgba[..., 2], orm_rgba[..., 2]], axis=-1),
            mode="RGB",
        ),
        Image.fromarray(
            np.stack([orm_rgba[..., 3], orm_rgba[..., 3], orm_rgba[..., 3]], axis=-1),
            mode="RGB",
        ),
    ]
    row = Image.new("RGB", (thumb * len(tiles), thumb), (8, 12, 22))
    for idx, t in enumerate(tiles):
        row.paste(t.resize((thumb, thumb), Image.Resampling.LANCZOS), (idx * thumb, 0))
    return row


def main() -> None:
    parser = argparse.ArgumentParser(description="Build PBR normals and ORM maps for Fleet's Mercy ships.")
    parser.add_argument("--size", type=int, default=512, help="Output texture size (default: 512)")
    parser.add_argument(
        "--clean-albedo",
        action="store_true",
        help="Clean magenta/cyan silhouette fringe in-place (backs up originals to src/assets/_backup/)",
    )
    parser.add_argument(
        "--contact-sheet",
        action="store_true",
        help="Write scripts/materials_contact_sheet.png for visual calibration",
    )
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parent.parent
    assets_dir = repo_root / "src" / "assets"
    normals_dir = assets_dir / "normals"
    materials_dir = assets_dir / "materials"
    backup_dir = assets_dir / "_backup"

    normals_dir.mkdir(parents=True, exist_ok=True)
    materials_dir.mkdir(parents=True, exist_ok=True)
    if args.clean_albedo:
        backup_dir.mkdir(parents=True, exist_ok=True)

    contact_rows: list[Image.Image] = []
    processed = 0

    for filename in SHIP_FILES:
        src_path = assets_dir / filename
        if not src_path.exists():
            print(f"[SKIP] Missing {src_path}")
            continue

        stem = src_path.stem
        img = Image.open(src_path).convert("RGBA")
        full_rgba = np.asarray(img, dtype=np.float32) / 255.0

        cleaned_full = clean_albedo_fringe(full_rgba)
        if args.clean_albedo:
            backup_path = backup_dir / filename
            if not backup_path.exists():
                shutil.copy2(src_path, backup_path)
            cleaned_img = Image.fromarray(np.clip(cleaned_full * 255.0, 0, 255).astype(np.uint8), mode="RGBA")
            cleaned_img.save(src_path, optimize=True)

        # Resize cleaned albedo to uniform target size (512x512) for TEXTURE_2D_ARRAY
        resized_img = Image.fromarray(
            np.clip(cleaned_full * 255.0, 0, 255).astype(np.uint8), mode="RGBA"
        ).resize((args.size, args.size), Image.Resampling.LANCZOS)
        rgba_target = np.asarray(resized_img, dtype=np.float32) / 255.0

        normal_rgb, orm_rgba = build_normal_and_orm(rgba_target)

        normal_out = normals_dir / f"{stem}_n.png"
        orm_out = materials_dir / f"{stem}_orm.png"

        Image.fromarray(normal_rgb, mode="RGB").save(normal_out, optimize=True)
        Image.fromarray(orm_rgba, mode="RGBA").save(orm_out, optimize=True)

        if args.contact_sheet:
            albedo_u8 = np.clip(rgba_target[..., :3] * rgba_target[..., 3:4] * 255.0, 0, 255).astype(np.uint8)
            contact_rows.append(make_contact_row(albedo_u8, normal_rgb, orm_rgba))

        processed += 1
        print(f"[OK] {filename:14s} -> {normal_out.name}, {orm_out.name}")

    if args.contact_sheet and contact_rows:
        sheet_w = contact_rows[0].width
        sheet_h = sum(r.height for r in contact_rows)
        sheet = Image.new("RGB", (sheet_w, sheet_h), (8, 12, 22))
        y = 0
        for r in contact_rows:
            sheet.paste(r, (0, y))
            y += r.height
        sheet_path = repo_root / "scripts" / "materials_contact_sheet.png"
        sheet.save(sheet_path)
        print(f"[SHEET] Saved visual inspection sheet -> {sheet_path}")

    print(f"Done. Generated PBR maps for {processed}/{len(SHIP_FILES)} ships.")


if __name__ == "__main__":
    main()
