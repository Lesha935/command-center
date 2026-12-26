"""Enhance hibit_snowy_village_land.png with a crisp hi-bit crescent moon and starry sky.

Matches Lyosha's sketch:
  - Crescent moon upper-right (lit LEFT side facing the village/valley), subtle craters,
    whisper-faint earthshine, delicate cool silver-blue halo fading seamlessly to #000000.
  - Crisp delicate stars across the pure-black sky (clearing calendar badge & moon).
  - Exact 1280x720 base -> 2x NEAREST = 2560x1440 PNG (ZERO blur).
"""
from __future__ import annotations

import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageEnhance, ImageOps

RAW_SRC = Path(
    r"C:\Users\User\.gemini\antigravity\brain\1335cf5c-6bf7-402d-a63e-f6358cd5be22\snowy_village_land_1798284947057.jpg"
)
OUT_PATH = Path(r"D:\CommandCenter\wallpapers\originals\hibit_snowy_village_land.png")
W, H = 1280, 720
SCALE = 2

# Moon matching Lyosha's sketch (upper right, clear of calendar & treeline)
MOON_CX, MOON_CY, MOON_R = 1005.0, 152.0, 44.0

# Compact calendar exclusion zone (calendar_x=0.5023, calendar_y=0.1102)
CAL_BOX = (518, 22, 768, 146)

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


def make_bayer(h: int, w: int) -> np.ndarray:
    return np.tile(BAYER4, ((h + 3) // 4, (w + 3) // 4))[:h, :w]


def _fbm2(y: np.ndarray, x: np.ndarray, seed: int = 7) -> np.ndarray:
    def h2(iy: np.ndarray, ix: np.ndarray, s: int) -> np.ndarray:
        n = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263 + s * 1442695041) & 0xFFFFFFFF
        n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
        n = n ^ (n >> 16)
        return (n & 0xFFFFFF).astype(np.float32) / float(0x1000000)

    out = np.zeros_like(x, dtype=np.float32)
    amp, norm, freq = 0.5, 0.0, 1.0
    for o in range(4):
        px, py = x * freq, y * freq
        x0, y0 = np.floor(px).astype(np.int64), np.floor(py).astype(np.int64)
        fx, fy = px - x0, py - y0
        ux, uy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
        v00 = h2(y0, x0, seed + o * 53)
        v10 = h2(y0, x0 + 1, seed + o * 53)
        v01 = h2(y0 + 1, x0, seed + o * 53)
        v11 = h2(y0 + 1, x0 + 1, seed + o * 53)
        out += ((v00 * (1 - ux) + v10 * ux) * (1 - uy) + (v01 * (1 - ux) + v11 * ux) * uy) * amp
        norm += amp
        amp *= 0.5
        freq *= 2.1
    return out / max(norm, 1e-6)


def draw_moon(arr: np.ndarray, bayer: np.ndarray) -> np.ndarray:
    h, w = arr.shape[:2]
    # Soft ultra-clean silver-blue outer halo (zero 8-bit banding via micro-dither)
    y0, y1 = max(0, int(MOON_CY - MOON_R * 3.8)), min(h, int(MOON_CY + MOON_R * 3.8))
    x0, x1 = max(0, int(MOON_CX - MOON_R * 3.8)), min(w, int(MOON_CX + MOON_R * 3.8))
    yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    dx = xx - MOON_CX
    dy = yy - MOON_CY
    dist = np.sqrt(dx * dx + dy * dy)
    # Slightly favor halo toward the lit LEFT crescent face (feather-soft, OLED safe)
    lit_bias = np.clip(0.88 - 0.28 * (dx / max(1.0, MOON_R * 2.8)), 0.48, 1.0)
    halo = np.clip(1.0 - dist / (MOON_R * 4.4), 0.0, 1.0) ** 2.8 * lit_bias
    halo_rgb = np.array([156.0, 190.0, 232.0], dtype=np.float32)
    patch = arr[y0:y1, x0:x1] + halo[:, :, None] * halo_rgb * 0.22
    arr[y0:y1, x0:x1] = patch

    # Moon disc & realistic left-lit crescent (matching Lyosha's sketch!)
    my0, my1 = max(0, int(MOON_CY - MOON_R - 3)), min(h, int(MOON_CY + MOON_R + 4))
    mx0, mx1 = max(0, int(MOON_CX - MOON_R - 3)), min(w, int(MOON_CX + MOON_R + 4))
    myy, mxx = np.mgrid[my0:my1, mx0:mx1].astype(np.float32)
    mdx = (mxx - MOON_CX) / MOON_R
    mdy = (myy - MOON_CY) / MOON_R
    r2 = mdx * mdx + mdy * mdy
    in_disc = r2 <= 1.0
    nz = np.sqrt(np.clip(1.0 - r2, 0.0, 1.0))

    # Sun direction from left-upper-front so the LEFT crescent shines crisply
    # matching the shaded crescent in Lyosha's hand drawing
    sx, sy, sz = -0.84, -0.14, -0.52
    s_len = math.sqrt(sx * sx + sy * sy + sz * sz)
    sx, sy, sz = sx / s_len, sy / s_len, sz / s_len
    ndotl = mdx * sx + mdy * sy + nz * sz

    # Organic realistic lunar maria & fine highlands (no cartoon circle rings!)
    maria_broad = _fbm2((myy - MOON_CY) * 0.048 + 3.1, (mxx - MOON_CX) * 0.048 + 1.7, seed=19)
    maria_mid = _fbm2((myy - MOON_CY) * 0.11 + 8.4, (mxx - MOON_CX) * 0.11 + 5.2, seed=43)
    detail = _fbm2((myy - MOON_CY) * 0.26 + 11.0, (mxx - MOON_CX) * 0.26 + 7.0, seed=71)
    maria = np.clip((maria_broad * 0.62 + maria_mid * 0.38 - 0.42) * 1.9, -0.35, 0.35)
    terrain = maria * 0.34 + (detail - 0.5) * 0.12

    # Subtle soft-edged crater basins blended into highlands (no hard rings)
    craters = [(-0.56, -0.26, 0.17), (-0.42, 0.24, 0.20), (-0.68, 0.08, 0.11), (-0.30, -0.48, 0.13)]
    crater_mod = np.zeros_like(mdx)
    for cx, cy, cr in craters:
        cd = np.sqrt((mdx - cx) ** 2 + (mdy - cy) ** 2) / cr
        crater_mod -= np.clip(1.0 - cd, 0.0, 1.0) ** 1.6 * 0.11

    # Soft crescent terminator curve slightly textured by lunar surface
    lit = np.clip((ndotl + terrain * 0.12 + 0.04) / 0.18, 0.0, 1.0)
    limb = np.clip(nz, 0.0, 1.0) ** 0.32
    shade = np.clip((0.78 + 0.22 * np.clip(ndotl, 0.0, 1.0) + terrain + crater_mod) * (0.80 + 0.20 * limb), 0.38, 1.05)

    lit_col = np.array([242.0, 246.0, 255.0], dtype=np.float32) * shade[:, :, None]
    # Subtle dark-blue earthshine on the shadowed right face (reads serene, not harsh black cutout)
    earth_col = np.array([7.0, 11.0, 20.0], dtype=np.float32) * (0.78 + 0.35 * np.clip(maria + 0.5, 0.0, 1.0))[:, :, None]
    moon_rgb = earth_col * (1.0 - lit[:, :, None]) + lit_col * lit[:, :, None]

    # Soft 1px antialiased rim so the disc looks ultra refined at 2x scale
    edge_aa = np.clip((1.0 - np.sqrt(r2)) * MOON_R * 0.95, 0.0, 1.0)
    # Subtle inner moonlight glow along the lit edge
    disc_alpha = np.where(in_disc, edge_aa, 0.0)[:, :, None]
    base_patch = arr[my0:my1, mx0:mx1]
    arr[my0:my1, mx0:mx1] = base_patch * (1.0 - disc_alpha) + moon_rgb * disc_alpha
    return arr


def draw_stars(arr: np.ndarray) -> np.ndarray:
    h, w = arr.shape[:2]
    rng = np.random.default_rng(20261226)
    palette = [
        np.array([255.0, 255.0, 255.0]),
        np.array([214.0, 232.0, 255.0]),
        np.array([186.0, 212.0, 248.0]),
        np.array([255.0, 242.0, 214.0]),
    ]

    # Keep stars strictly on pure-black / deep-night sky (above trees & mountains)
    placed = 0
    # Guarantee a few charming tiny stars on the upper-left where Lyosha dotted
    hero_spots = [
        (118, 72, True), (192, 124, True), (288, 66, False), (382, 118, True),
        (246, 204, False), (458, 198, True), (642, 238, False), (796, 98, True),
        (856, 214, False), (1146, 92, True), (1192, 186, False), (60, 134, False),
    ]
    for sx, sy, cross in hero_spots:
        if arr[sy, sx].max() > 14:
            continue
        col = palette[int(rng.integers(0, len(palette)))]
        arr[sy, sx] = col
        if cross:
            dim = col * 0.45
            for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                if 0 <= sy + dy < h and 0 <= sx + dx < w:
                    arr[sy + dy, sx + dx] = np.maximum(arr[sy + dy, sx + dx], dim)
            faint = col * 0.20
            for dx, dy in ((-2, 0), (2, 0), (0, -2), (0, 2)):
                if 0 <= sy + dy < h and 0 <= sx + dx < w:
                    arr[sy + dy, sx + dx] = np.maximum(arr[sy + dy, sx + dx], faint)
        placed += 1

    tries = 0
    while placed < 155 and tries < 2500:
        tries += 1
        x = int(rng.integers(6, w - 6))
        y = int(rng.integers(6, int(h * 0.56)))
        # Avoid calendar zone & moon halo core
        if CAL_BOX[0] <= x <= CAL_BOX[2] and CAL_BOX[1] <= y <= CAL_BOX[3]:
            continue
        if math.hypot(x - MOON_CX, y - MOON_CY) < MOON_R + 28:
            continue
        # Only draw on very dark sky pixels (never over trees!)
        if arr[y, x].max() > 18:
            continue
        # Fewer stars right near treeline horizon for natural atmospheric fade
        if rng.random() > (1.0 - (y / (h * 0.65)) * 0.45):
            continue
        col = palette[int(rng.integers(0, len(palette)))]
        bright = float(rng.uniform(0.45, 0.98))
        arr[y, x] = np.maximum(arr[y, x], col * bright)
        if bright > 0.78 and rng.random() < 0.34:
            dim = col * (bright * 0.42)
            for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                if arr[y + dy, x + dx].max() < 24:
                    arr[y + dy, x + dx] = np.maximum(arr[y + dy, x + dx], dim)
        placed += 1
    return arr


def main() -> None:
    with Image.open(RAW_SRC) as im:
        fitted = ImageOps.fit(im.convert("RGB"), (W, H), method=Image.Resampling.LANCZOS, centering=(0.5, 0.5))
        fitted = ImageEnhance.Sharpness(fitted).enhance(1.18)
        fitted = ImageEnhance.Contrast(fitted).enhance(1.06)

    arr = np.asarray(fitted, dtype=np.float32).copy()
    # OLED true-black crush on shadow sky
    lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    maxc = arr.max(axis=2)
    ramp = np.clip((lum - 11.0) / 14.0, 0.0, 1.0)
    arr = arr * ramp[:, :, None]
    arr[maxc <= 11.0] = 0.0

    b = make_bayer(H, W)
    # Draw crisp crescent moon + delicate stars BEFORE final micro-dither
    arr = draw_moon(arr, b)
    arr = draw_stars(arr)

    # Subtle 4x4 Bayer micro-dither (barely visible 2px hi-bit texture, zero banding)
    dithered = arr + b[:, :, None] * 2.8
    quant = np.round(dithered / 3.0) * 3.0
    is_black = (arr[:, :, 0] < 0.5) & (arr[:, :, 1] < 0.5) & (arr[:, :, 2] < 0.5)
    quant[is_black] = 0.0
    out_base = np.clip(quant, 0, 255).astype(np.uint8)

    out_im = Image.fromarray(out_base, mode="RGB").resize((W * SCALE, H * SCALE), Image.Resampling.NEAREST)
    out_im.save(OUT_PATH, "PNG", optimize=True)
    # Refresh crisp thumbnail
    thumb_path = Path(r"D:\CommandCenter\wallpapers\thumbs\hibit_snowy_village_land.png")
    thumb_path.parent.mkdir(parents=True, exist_ok=True)
    out_im.resize((640, 360), Image.Resampling.NEAREST).save(thumb_path, "PNG", optimize=True)
    print(f"[OK] {OUT_PATH} {out_im.size} | {OUT_PATH.stat().st_size // 1024} KB | pure_black_top={(out_base[:H//3].max(axis=2)==0).mean()*100:.1f}%")


if __name__ == "__main__":
    main()
