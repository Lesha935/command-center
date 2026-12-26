"""Post-process hi-bit fine-pixel atmospheric night wallpapers.

Fits raw artworks cleanly onto exact 1280x720 (land) or 720x1280 (port),
deepens near-black OLED sky regions gently to pure #000000, adds an ultra-subtle
crisp Bayer micro-dither texture (barely visible), and upscales 2x NEAREST to
exact 2560x1440 / 1440x2560 PNGs with ZERO blur.
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageEnhance, ImageOps

ORIG_DIR = Path(r"D:\CommandCenter\wallpapers\originals")
LAND_BASE = (1280, 720)
PORT_BASE = (720, 1280)
SCALE = 2

BAYER4 = (
    np.array(
        [
            [0, 8, 2, 10],
            [12, 4, 14, 6],
            [3, 11, 1, 9],
            [15, 7, 13, 5],
        ],
        dtype=np.float32,
    )
    / 16.0
    - 0.5
)


def polish_one(
    src_path: Path,
    slug: str,
    orient: str,
    oled_floor: float = 11.0,
    dither_amp: float = 3.2,
    quant_step: float = 4.0,
) -> Path:
    base_size = LAND_BASE if orient == "land" else PORT_BASE
    with Image.open(src_path) as im:
        rgb_im = im.convert("RGB")
        # Gentle crop-fit preserving exact aspect ratio without stretching
        fitted = ImageOps.fit(
            rgb_im,
            base_size,
            method=Image.Resampling.LANCZOS,
            centering=(0.5, 0.5),
        )
        # Tiny crispness lift so micro-pixels read clean & tactile
        fitted = ImageEnhance.Sharpness(fitted).enhance(1.18)
        fitted = ImageEnhance.Contrast(fitted).enhance(1.06)

    arr = np.asarray(fitted, dtype=np.float32)
    h, w = arr.shape[:2]

    # Gentle OLED true-black crush only in very dark shadow pixels (preserves warm lamps & stars)
    lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    maxc = arr.max(axis=2)
    # Soft ramp: pixels below oled_floor -> pure #000000; above oled_floor*2.2 -> untouched
    ramp = np.clip((lum - oled_floor) / max(1.0, oled_floor * 1.25), 0.0, 1.0)
    # Keep tiny pinpoint stars crisp (bright pixels untouched)
    arr = arr * ramp[:, :, None]
    arr[maxc <= oled_floor] = 0.0

    # Ultra-subtle Bayer 4x4 micro-quantization (2px tactile hi-bit grain, zero 8-bit banding)
    ty, tx = (h + 3) // 4, (w + 3) // 4
    b = np.tile(BAYER4, (ty, tx))[:h, :w][:, :, None]
    dithered = arr + b * dither_amp
    quant = np.round(dithered / quant_step) * quant_step
    # Preserve pure #000000 pixels strictly black
    is_black = (arr[:, :, 0] == 0) & (arr[:, :, 1] == 0) & (arr[:, :, 2] == 0)
    quant[is_black] = 0.0
    out_base = np.clip(quant, 0, 255).astype(np.uint8)

    # Exact 2x integer NEAREST upscale -> 2560x1440 / 1440x2560
    out_im = Image.fromarray(out_base, mode="RGB").resize(
        (w * SCALE, h * SCALE), Image.Resampling.NEAREST
    )
    ORIG_DIR.mkdir(parents=True, exist_ok=True)
    out_path = ORIG_DIR / f"hibit_{slug}_{orient}.png"
    out_im.save(out_path, "PNG", optimize=True)

    pure_black_pct = float((out_base.max(axis=2) == 0).mean() * 100.0)
    top_black_pct = float((out_base[: h // 3].max(axis=2) == 0).mean() * 100.0)
    print(
        f"[OK] {out_path.name}: {out_im.size} | base={base_size} | "
        f"OLED_black={pure_black_pct:.1f}% (top33%={top_black_pct:.1f}%) | "
        f"{out_path.stat().st_size // 1024} KB"
    )
    return out_path


def main() -> None:
    if len(sys.argv) != 4:
        print("Usage: hibit_polish.py <src_path> <slug> <land|port>")
        sys.exit(2)
    polish_one(Path(sys.argv[1]), sys.argv[2], sys.argv[3])


if __name__ == "__main__":
    main()
