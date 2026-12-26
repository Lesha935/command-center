"""Pixel-art generator for wallpaper #5: campfire_ridge.

«Костёр на звёздном хребте» — Lone Campfire & Glowing Tent Below Pure OLED
Milky Way & Alpine Peaks.

Outputs:
  - D:/CommandCenter/web/live/pixel/assets/campfire_ridge/{land,port}/
      sky.png (RGB), mountains.png (RGBA), camp_mid.png (RGBA),
      tent_lit_mask.png (L), snow_lit_mask.png (L), meta.json
  - D:/CommandCenter/wallpapers/originals/
      pixel_campfire_ridge_land.png (2560x1440, 5x NEAREST from 512x288)
      pixel_campfire_ridge_port.png (1440x2560, 5x NEAREST from 288x512)
"""
from __future__ import annotations

import math
from pathlib import Path
from typing import Sequence

import numpy as np

from pixel_lib import (
    bayer_radial_glow,
    bayer_tile,
    clamp01,
    composite_rgba_over_rgb,
    draw_line,
    draw_pine_tree,
    draw_stars,
    draw_static_snow,
    export_wallpaper_pair,
    fbm1d,
    fbm2d,
    fill_polygon,
    fill_rect,
    hex_rgb,
    new_rgb,
    new_rgba,
    save_layer,
    save_meta,
    scene_dirs,
    set_px,
)

SLUG = "campfire_ridge"

# Pure OLED sky & Milky Way palette
STAR_PALETTE: list[tuple[int, int, int]] = [
    (255, 255, 255),  # crisp pure white
    (210, 230, 255),  # cool blue-white
    (168, 200, 242),  # ice blue
    (255, 236, 202),  # faint warm stardust
    (138, 160, 198),  # muted slate-blue
]

MW_DEEP = np.array(hex_rgb("#0d1628"), dtype=np.uint8)
MW_MID = np.array(hex_rgb("#1b2944"), dtype=np.uint8)
MW_CORE = np.array(hex_rgb("#2d3f60"), dtype=np.uint8)
MW_DUST_WARM = (206, 186, 156)
MW_DUST_COOL = (150, 176, 218)


# ---------------------------------------------------------------------------
# 1. Sky with pure #000000 OLED zenith + Bayer-dithered Milky Way + stars
# ---------------------------------------------------------------------------
def build_sky(w: int, h: int, orient: str, seed: int = 501) -> tuple[np.ndarray, list[list[float]]]:
    rgb = new_rgb(w, h, (0, 0, 0))
    b = bayer_tile(h, w)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)

    if orient == "land":
        # Sweeping galactic river arching organically above the central saddle
        x0, y0 = w * 0.16, h * 0.64
        x1, y1 = w * 0.76, -h * 0.04
        band_half_w = 56.0
        sky_cut_y = h * 0.64
        core_x, core_y = w * 0.43, h * 0.34
        core_rx, core_ry = 86.0, 56.0
        star_count = 300
        hero_count = 8
    else:
        # Dramatic vertical-diagonal Milky Way descending top-right -> lower-left
        x0, y0 = w * 0.16, h * 0.68
        x1, y1 = w * 0.80, -h * 0.02
        band_half_w = 52.0
        sky_cut_y = h * 0.70
        core_x, core_y = w * 0.46, h * 0.38
        core_rx, core_ry = 62.0, 88.0
        star_count = 330
        hero_count = 9

    vx, vy = x1 - x0, y1 - y0
    vlen2 = vx * vx + vy * vy
    t_along = ((xx - x0) * vx + (yy - y0) * vy) / vlen2
    nx, ny = -vy / math.sqrt(vlen2), vx / math.sqrt(vlen2)
    signed_d = (xx - x0) * nx + (yy - y0) * ny

    # Organic billowing dust clouds via multi-scale fbm2d
    n_coarse = fbm2d(h, w, seed=seed + 11, octaves=4, scale=42.0)
    n_fine = fbm2d(h, w, seed=seed + 29, octaves=3, scale=14.0)
    n_rift = fbm2d(h, w, seed=seed + 47, octaves=4, scale=20.0)

    # Gentle S-curve so the Milky Way doesn't read like a stiff ruler band
    s_bend = np.sin(t_along * math.pi * 1.45 - 0.35) * (14.0 if orient == "land" else 12.0)
    warp = (n_coarse - 0.5) * 38.0 + (n_fine - 0.5) * 14.0 + s_bend
    width_mod = 0.72 + 0.58 * np.exp(-((t_along - 0.46) / 0.34) ** 2) + (n_coarse - 0.5) * 0.46
    d_norm = np.abs(signed_d + warp) / np.maximum(16.0, band_half_w * width_mod)

    profile = clamp01(1.0 - d_norm) ** 1.55
    horiz_fade = clamp01((sky_cut_y - yy) / (h * 0.24))
    core_boost = 0.22 * np.exp(-(((xx - core_x) / core_rx) ** 2 + ((yy - core_y) / core_ry) ** 2))
    cloud = 0.44 + 0.64 * n_coarse + 0.26 * n_fine + core_boost
    dens = profile * cloud * (0.40 + 0.60 * horiz_fade)

    # Meandering dark Great Rift dust lane bisecting the core
    rift_d = np.abs(signed_d + s_bend * 0.85 + (n_rift - 0.5) * 28.0 - 4.0) / (band_half_w * 0.22)
    rift_mask = clamp01(1.0 - rift_d) ** 1.45
    rift_carve = rift_mask * clamp01((n_rift - 0.24) * 2.35) * 0.68
    dens = clamp01(dens * (1.0 - rift_carve) - 0.14)

    # Quantize strictly via Bayer 4x4 so 80%+ sky stays literally RGB(0,0,0)
    band_val = dens * 3.05
    lvl = np.floor(band_val) + ((band_val - np.floor(band_val)) > b).astype(np.float32)
    lvl = np.clip(lvl, 0, 3).astype(np.int32)

    rgb[lvl == 1] = MW_DEEP
    rgb[lvl == 2] = MW_MID
    rgb[lvl == 3] = MW_CORE

    # Ultra-delicate warm & cool stardust flecks nestled along the galactic cloud
    rng = np.random.default_rng(seed + 77)
    dust_count = 420 if orient == "land" else 480
    for _ in range(dust_count):
        px = int(rng.integers(2, w - 2))
        py = int(rng.integers(1, int(sky_cut_y)))
        dv = float(dens[py, px])
        if dv < 0.20:
            continue
        if float(rng.random()) > dv * 1.15:
            continue
        if float(rng.random()) < 0.20:
            c = MW_DUST_WARM
            dim = 0.28 + 0.36 * float(rng.random())
        else:
            c = MW_DUST_COOL
            dim = 0.24 + 0.38 * float(rng.random())
        col = (int(c[0] * dim), int(c[1] * dim), int(c[2] * dim))
        if sum(col) > int(np.sum(rgb[py, px])):
            rgb[py, px] = col

    # Pinpoint stars across pure OLED sky + hero sparkles
    stars = draw_stars(
        rgb,
        seed=seed + 101,
        count=star_count,
        max_y=int(sky_cut_y),
        hero_count=hero_count,
        palette=STAR_PALETTE,
        min_y=2,
    )

    # Extra crisp cluster stars concentrated densely inside the Milky Way band
    placed_extra = 0
    tries = 0
    target_extra = 140 if orient == "land" else 160
    while placed_extra < target_extra and tries < target_extra * 14:
        tries += 1
        px = int(rng.integers(2, w - 2))
        py = int(rng.integers(2, int(sky_cut_y * 0.94)))
        if float(dens[py, px]) < 0.22:
            continue
        if float(rng.random()) > 0.32 + float(dens[py, px]) * 0.95:
            continue
        tint_idx = int(rng.integers(0, len(STAR_PALETTE)))
        col = STAR_PALETTE[tint_idx]
        bright = 0.42 + 0.56 * float(rng.random())
        set_px(rgb, px, py, tuple(int(c * bright) for c in col))
        if placed_extra < 44:
            phase = round(float(rng.random() * math.tau), 3)
            stars.append([px, py, 1, phase, tint_idx])
        placed_extra += 1

    return rgb, stars


# ---------------------------------------------------------------------------
# 2. Connected craggy alpine mountain ranges (realistic Alps, zero pyramids!)
# ---------------------------------------------------------------------------
def _eval_polyline(xs: np.ndarray, pts: Sequence[tuple[float, float]]) -> np.ndarray:
    px = np.array([p[0] for p in pts], dtype=np.float32)
    py = np.array([p[1] for p in pts], dtype=np.float32)
    return np.interp(xs, px, py).astype(np.float32)


def _draw_massif_layer(
    rgba: np.ndarray,
    ridge_pts: Sequence[tuple[float, float]],
    base_y: int,
    lit_pal: Sequence[tuple[int, int, int]],  # [rock, mid, snow, rim]
    shd_pal: Sequence[tuple[int, int, int]],  # [abyss, deep, couloir, rim]
    seed: int,
    jag_amp: float = 3.6,
    snow_depth: float = 0.62,
    light_dir_x: float = -1.0,  # -1 = starlight from upper-left
    fade_bottom_rgb: tuple[int, int, int] | None = None,
    layer_bayer: np.ndarray | None = None,
) -> None:
    """Paint one continuous craggy alpine massif using ridge-normal & propagated shade facets.

    No isolated cones, no vertical seam cracks!
    """
    h, w = rgba.shape[:2]
    b = layer_bayer if layer_bayer is not None else bayer_tile(h, w)
    xs = np.arange(w, dtype=np.float32)
    base_prof = _eval_polyline(xs, ridge_pts)

    # Multi-scale rocky crag silhouette (craggy asymmetric alpine notches)
    j1 = (fbm1d(w, seed=seed + 3, octaves=4, base_freq=9.0) - 0.5) * jag_amp * 2.1
    j2 = (fbm1d(w, seed=seed + 19, octaves=3, base_freq=27.0) - 0.5) * jag_amp * 1.15
    crest_y = np.round(base_prof + j1 + j2).astype(np.int32)
    crest_y = np.clip(crest_y, 6, h - 2)

    # Heightfield-style smooth slope from smoothed crest, then advect downward into diagonal flanks!
    # Smooth crest gives big clean architectural shadow vs sunlit mountain faces.
    kernel = np.array([1, 2, 3, 4, 3, 2, 1], dtype=np.float32)
    kernel /= kernel.sum()
    pad = len(kernel) // 2
    padded = np.pad(crest_y.astype(np.float32), pad, mode="edge")
    smooth_y = np.convolve(padded, kernel, mode="valid")
    slope = np.gradient(smooth_y)  # >0 slopes down-right (faces upper-left light!)

    # Broad secondary slope for bold dramatic mountain faces (prevents noisy salt-and-pepper)
    k_big = np.ones(19, dtype=np.float32) / 19.0
    pb = np.pad(crest_y.astype(np.float32), 9, mode="edge")
    broad_y = np.convolve(pb, k_big, mode="valid")
    broad_slope = np.gradient(broad_y)

    couloir_n = fbm2d(h, w, seed=seed + 53, octaves=3, scale=15.0)
    rock_n = fbm2d(h, w, seed=seed + 89, octaves=4, scale=7.5)
    drift_n = fbm1d(h, seed=seed + 109, octaves=3, base_freq=7.0) - 0.5

    # Paint row-by-row advecting each crest slope downward along natural ridge angle!
    # Each pixel inherits its lighting from a warped sample point up-slope (no hard column cuts!).
    y_min = int(np.min(crest_y))
    y_end = min(h, int(base_y))
    for y in range(y_min, y_end):
        row_drift = float(drift_n[y]) * 10.0
        for x in range(w):
            cy = int(crest_y[x])
            if y < cy:
                continue
            dy = y - cy
            span = max(14.0, float(y_end - cy))
            y_frac = dy / span

            # Sample crest slope drifted gently rightward/leftward following alpine ridge geometry
            # This creates sweeping organic diagonal ridge spines descending naturally from summits!
            warp_shift = -dy * 0.16 + row_drift * (0.25 + y_frac * 0.55) + (float(couloir_n[y, x]) - 0.5) * 11.0
            sx = int(np.clip(round(x + warp_shift), 0, w - 1))
            s_val = float(broad_slope[sx]) * 0.65 + float(slope[sx]) * 0.35
            local_s = float(slope[x])
            # Light faces left (-1): positive slope (dropping rightward) means left flank catches starlight
            lit_score = s_val * (-light_dir_x) + (float(rock_n[y, x]) - 0.5) * 0.32
            # Right near summit crest, respect crisp local tooth slope too
            if dy < 10:
                lit_score = lit_score * 0.5 + (local_s * (-light_dir_x)) * 0.75

            in_lit = lit_score > 0.04
            skew_x = int(x + dy * (0.45 if in_lit else -0.45)) % w
            gully = float(couloir_n[y, skew_x])
            facet = float(rock_n[y, x])

            if in_lit:
                # Crisp pale-blue starlight rim broken organically along crest & jagged edges
                is_crest_rim = dy == 0 or (dy == 1 and facet > 0.32 and (local_s * (-light_dir_x)) > -0.15)
                snow_prob = (
                    snow_depth * (1.0 - y_frac * 0.58)
                    + (gully - 0.5) * 0.64
                    + (facet - 0.5) * 0.22
                    + min(0.18, max(0.0, lit_score * 0.25))
                )
                is_rock_rib = gully < 0.38 and facet < 0.56 and dy > 2
                if is_crest_rim:
                    col = lit_pal[3] if (facet > 0.26 or dy == 0) else lit_pal[2]
                elif is_rock_rib:
                    col = lit_pal[0]
                elif snow_prob > b[y, x] * 0.50 + 0.38:
                    col = lit_pal[2]
                elif snow_prob > b[y, x] * 0.45 + 0.16:
                    col = lit_pal[1]
                else:
                    col = lit_pal[0]
                # Faint highlight where sunlit flank transitions sharply onto shadow ridge
                if 0.04 < lit_score < 0.12 and y_frac < 0.68 and facet > 0.48 and dy > 1:
                    col = lit_pal[3] if (y % 2 == 0) else lit_pal[2]
            else:
                # Deep midnight slate shadow face with sparse cool glacier couloir streaks
                if dy == 0 and facet > 0.52 and (local_s * (-light_dir_x)) > -0.35:
                    col = shd_pal[3]
                elif y_frac < 0.55 and gully > 0.69 and facet > 0.52 and dy > 2:
                    col = shd_pal[2] if b[y, x] < 0.72 else shd_pal[3]
                elif y_frac < 0.68 and facet > 0.66 and dy > 2:
                    col = shd_pal[1]
                else:
                    col = shd_pal[0] if (y_frac > 0.50 and b[y, x] < y_frac + 0.10) else shd_pal[1]
                    if y_frac > 0.78:
                        col = shd_pal[0]

            if fade_bottom_rgb is not None and y_frac > 0.62:
                ft = (y_frac - 0.62) / 0.38 * 0.72
                if ft > b[y, x]:
                    col = fade_bottom_rgb

            rgba[y, x] = (*col, 255)


def build_mountains(w: int, h: int, orient: str) -> tuple[np.ndarray, int]:
    rgba = new_rgba(w, h, (0, 0, 0, 0))
    b = bayer_tile(h, w)

    far_lit = [hex_rgb("#1c2b45"), hex_rgb("#31496e"), hex_rgb("#54749e"), hex_rgb("#96b6dc")]
    far_shd = [hex_rgb("#060a13"), hex_rgb("#0b1220"), hex_rgb("#162338"), hex_rgb("#2e4466")]
    mid_lit = [hex_rgb("#121c2e"), hex_rgb("#20324f"), hex_rgb("#364f73"), hex_rgb("#6e8db5")]
    mid_shd = [hex_rgb("#04070e"), hex_rgb("#080d18"), hex_rgb("#10192a"), hex_rgb("#22324d")]
    near_lit = [hex_rgb("#0b121f"), hex_rgb("#142034"), hex_rgb("#243652"), hex_rgb("#48638a")]
    near_shd = [hex_rgb("#03050a"), hex_rgb("#050911"), hex_rgb("#0a111e"), hex_rgb("#162236")]

    if orient == "land":
        # Far sweeping alpine massif — dramatic asymmetric peaks + wide Milky Way saddle
        far_pts = [
            (0, 146), (26, 136), (52, 126), (72, 134), (92, 144),
            (114, 122), (128, 109), (144, 121), (162, 132), (186, 118),
            (204, 129), (226, 150), (248, 156), (268, 144), (290, 120),
            (308, 102), (320, 94),  (334, 112), (350, 122), (368, 140),
            (388, 130), (412, 110), (428, 120), (452, 138), (476, 126),
            (496, 134), (511, 142),
        ]
        _draw_massif_layer(
            rgba, far_pts, base_y=224, lit_pal=far_lit, shd_pal=far_shd,
            seed=601, jag_amp=3.4, snow_depth=0.66, fade_bottom_rgb=hex_rgb("#0b1424"), layer_bayer=b,
        )

        # Mid connected serrated alpine ridge — asymmetric sweeping flanks
        mid_pts = [
            (0, 168), (38, 154), (72, 148), (104, 164), (138, 156),
            (168, 142), (192, 158), (218, 174), (248, 180), (278, 166),
            (304, 150), (326, 156), (358, 172), (392, 150), (424, 162),
            (458, 146), (490, 160), (511, 168),
        ]
        _draw_massif_layer(
            rgba, mid_pts, base_y=230, lit_pal=mid_lit, shd_pal=mid_shd,
            seed=643, jag_amp=2.9, snow_depth=0.52, fade_bottom_rgb=hex_rgb("#070c17"), layer_bayer=b,
        )

        # Near dark low sweeping foothill ridge grounding the valley cleanly behind camp
        near_pts = [
            (0, 188), (48, 180), (96, 190), (144, 184), (196, 196),
            (256, 206), (318, 196), (374, 184), (428, 192), (476, 178), (511, 186),
        ]
        _draw_massif_layer(
            rgba, near_pts, base_y=238, lit_pal=near_lit, shd_pal=near_shd,
            seed=677, jag_amp=2.0, snow_depth=0.34, fade_bottom_rgb=None, layer_bayer=b,
        )
        ridge_mist_y = 204
    else:
        # Portrait towering connected alpine range framing vertical Milky Way
        far_pts = [
            (0, 316), (26, 300), (50, 286), (70, 298), (94, 280),
            (114, 266), (132, 284), (154, 312), (174, 300), (196, 268),
            (218, 248), (234, 272), (252, 292), (272, 278), (287, 296),
        ]
        _draw_massif_layer(
            rgba, far_pts, base_y=404, lit_pal=far_lit, shd_pal=far_shd,
            seed=701, jag_amp=3.4, snow_depth=0.68, fade_bottom_rgb=hex_rgb("#0b1424"), layer_bayer=b,
        )

        mid_pts = [
            (0, 340), (34, 322), (64, 336), (96, 316), (128, 334),
            (156, 348), (186, 324), (214, 338), (248, 318), (272, 330), (287, 338),
        ]
        _draw_massif_layer(
            rgba, mid_pts, base_y=412, lit_pal=mid_lit, shd_pal=mid_shd,
            seed=733, jag_amp=2.8, snow_depth=0.52, fade_bottom_rgb=hex_rgb("#070c17"), layer_bayer=b,
        )

        near_pts = [
            (0, 362), (44, 354), (94, 368), (144, 378), (196, 368), (246, 352), (287, 360),
        ]
        _draw_massif_layer(
            rgba, near_pts, base_y=420, lit_pal=near_lit, shd_pal=near_shd,
            seed=761, jag_amp=1.9, snow_depth=0.34, fade_bottom_rgb=None, layer_bayer=b,
        )
        ridge_mist_y = 382

    return rgba, ridge_mist_y


# ---------------------------------------------------------------------------
# 3. Foreground camp elements (snow ledge, pines, tent, fire ring, bench, wood)
# ---------------------------------------------------------------------------
def _draw_tent(
    rgba: np.ndarray,
    tent_mask: np.ndarray,
    x0: int,
    base_y: int,
    tw: int,
    th: int,
) -> tuple[tuple[int, int, int, int], tuple[int, int]]:
    """Draw a crisp expedition ridge tent facing right toward the campfire.

    Returns (tent_bbox [x,y,w,h], tent_glow_center [gx, gy]).
    """
    c_outline = hex_rgb("#1a1010")
    c_back_dark = hex_rgb("#2a1717")
    c_back_mid = hex_rgb("#44241f")
    c_back_rib = hex_rgb("#201314")
    c_front_dark = hex_rgb("#5e3121")
    c_front_mid = hex_rgb("#82472a")
    c_front_hi = hex_rgb("#a86339")
    c_door_in = hex_rgb("#351c14")
    c_door_warm = hex_rgb("#874c24")
    c_floor = hex_rgb("#17161e")
    c_snow_cap = hex_rgb("#6f8cb5")
    c_snow_hi = hex_rgb("#9bb7dc")
    c_stake = hex_rgb("#262229")
    c_guy = hex_rgb("#4d5f7b")

    rear_base_x = x0
    front_left_x = x0 + int(tw * 0.60)
    front_right_x = x0 + tw
    rear_peak_x = x0 + int(tw * 0.14)
    rear_peak_y = base_y - int(th * 0.88)
    front_peak_x = x0 + int(tw * 0.78)
    front_peak_y = base_y - th
    ground_back_y = base_y - 2

    side_poly = [
        (rear_base_x, ground_back_y),
        (rear_peak_x - 3, rear_peak_y + int(th * 0.34)),
        (rear_peak_x, rear_peak_y),
        (front_peak_x, front_peak_y),
        (front_left_x + 2, base_y - int(th * 0.40)),
        (front_left_x, base_y),
    ]
    front_poly = [
        (front_left_x, base_y),
        (front_peak_x, front_peak_y),
        (front_right_x, base_y - 1),
    ]

    # Soft ground contact shadow tucked underneath tent floor
    fill_polygon(
        rgba,
        [
            (rear_base_x - 3, ground_back_y + 1),
            (front_left_x, base_y + 2),
            (front_right_x + 3, base_y + 1),
            (front_right_x - 2, base_y - 2),
            (rear_base_x + 2, ground_back_y - 2),
        ],
        (*hex_rgb("#070b14"), 255),
    )

    # Side canvas wall (catches grazing amber glow toward front ridge)
    side_layer = new_rgba(rgba.shape[1], rgba.shape[0], (0, 0, 0, 0))
    fill_polygon(side_layer, side_poly, (*c_back_mid, 255))
    ys_s, xs_s = np.where(side_layer[:, :, 3] > 0)
    for y, x in zip(ys_s, xs_s):
        u = (x - rear_base_x) / max(1.0, float(front_left_x - rear_base_x))
        top_est = rear_peak_y + (front_peak_y - rear_peak_y) * u
        v = (y - top_est) / max(1.0, float(base_y - top_est))
        if v > 0.89:
            col = c_floor
        elif u > 0.72 and v < 0.86:
            col = c_front_dark
        elif u < 0.28 or v > 0.70:
            col = c_back_dark
        else:
            col = c_back_mid
        # Subtle curved seam / rib stitching
        seam_u = 0.48 + 0.04 * (v - 0.5)
        if abs(u - seam_u) < 0.022 and v < 0.88:
            col = c_back_rib
        rgba[y, x] = (*col, 255)
        if v < 0.89 and u > 0.30:
            mval = int(np.clip(((u - 0.30) / 0.66) ** 1.15 * 195, 0, 195))
            if mval > tent_mask[y, x]:
                tent_mask[y, x] = mval

    # Front gable wall facing straight toward the campfire — STRICT 255 in tent_lit_mask!
    front_layer = new_rgba(rgba.shape[1], rgba.shape[0], (0, 0, 0, 0))
    fill_polygon(front_layer, front_poly, (*c_front_mid, 255))
    ys_f, xs_f = np.where(front_layer[:, :, 3] > 0)
    for y, x in zip(ys_f, xs_f):
        u = (x - front_left_x) / max(1.0, float(front_right_x - front_left_x))
        v = (y - front_peak_y) / max(1.0, float(base_y - front_peak_y))
        if v > 0.90:
            col = c_floor
        elif u > 0.56 and v > 0.14:
            col = c_front_hi if ((x + y) & 1 == 0 or v > 0.45) else c_front_mid
        elif u < 0.16:
            col = c_front_dark
        else:
            col = c_front_mid
        rgba[y, x] = (*col, 255)
        if v <= 0.90:
            tent_mask[y, x] = 255

    # Open zipped triangular doorway showing cozy glowing interior depth
    door_cx = front_peak_x
    door_top_y = front_peak_y + int(th * 0.24)
    door_w_half = max(4, int(tw * 0.15))
    door_poly = [
        (door_cx, door_top_y),
        (door_cx - door_w_half, base_y - 2),
        (door_cx + door_w_half, base_y - 2),
    ]
    door_layer = new_rgba(rgba.shape[1], rgba.shape[0], (0, 0, 0, 0))
    fill_polygon(door_layer, door_poly, (*c_door_in, 255))
    ys_d, xs_d = np.where(door_layer[:, :, 3] > 0)
    for y, x in zip(ys_d, xs_d):
        vy = (y - door_top_y) / max(1.0, float(base_y - 2 - door_top_y))
        ux = 1.0 - abs(x - door_cx) / max(1.0, float(door_w_half))
        col = c_door_warm if (vy * 0.72 + ux * 0.58) > 0.58 else c_door_in
        rgba[y, x] = (*col, 255)
        tent_mask[y, x] = 255

    # Rolled tie-back flap & zipper seams
    draw_line(rgba, door_cx, door_top_y, door_cx - door_w_half, base_y - 2, (*c_outline, 255))
    draw_line(rgba, door_cx, door_top_y, door_cx + door_w_half, base_y - 2, (*c_outline, 255))
    draw_line(rgba, door_cx, door_top_y - 3, door_cx, door_top_y, (*c_outline, 255))
    draw_line(rgba, door_cx + 1, door_top_y + 1, door_cx + door_w_half + 1, base_y - 4, (*c_front_hi, 255))

    # Crisp dark silhouette framing outlines
    draw_line(rgba, rear_peak_x, rear_peak_y, front_peak_x, front_peak_y, (*c_outline, 255))
    draw_line(rgba, front_peak_x, front_peak_y, front_left_x, base_y, (*c_outline, 255))
    draw_line(rgba, front_peak_x, front_peak_y, front_right_x, base_y - 1, (*c_outline, 255))
    draw_line(rgba, rear_peak_x, rear_peak_y, rear_base_x, ground_back_y, (*c_outline, 255))
    draw_line(rgba, rear_base_x, ground_back_y, front_left_x, base_y, (*c_outline, 255))
    draw_line(rgba, front_left_x, base_y, front_right_x, base_y - 1, (*c_outline, 255))

    # Cool winter snow resting strictly along ridge & windward back edge (0 in tent_lit_mask!)
    ridge_len = max(1, front_peak_x - rear_peak_x)
    for i in range(ridge_len + 1):
        u = i / ridge_len
        sx = rear_peak_x + i
        sy = int(round(rear_peak_y + (front_peak_y - rear_peak_y) * u))
        if u < 0.86:
            set_px(rgba, sx, sy - 1, (*c_snow_hi, 255))
            tent_mask[max(0, sy - 1), sx] = 0
            if (i % 3 != 1) and u < 0.68:
                set_px(rgba, sx, sy, (*c_snow_cap, 255))
                tent_mask[sy, sx] = 0
        if u < 0.34 and (i % 2 == 0):
            set_px(rgba, sx, sy + 1, (*c_snow_cap, 255))
            tent_mask[sy + 1, sx] = 0
    # Subtle snow lip tucked against base skirt
    for xx in range(rear_base_x - 1, front_left_x + 2):
        if (xx * 7) % 5 != 0:
            set_px(rgba, xx, ground_back_y + (1 if xx > x0 + tw * 0.3 else 0), (*hex_rgb("#3e5578"), 255))
    for xx in range(front_left_x + 1, front_right_x + 2):
        if (xx * 3) % 4 != 0:
            set_px(rgba, xx, base_y, (*hex_rgb("#48628a"), 255))

    # Guy lines anchored cleanly into snow stakes
    st_lx, st_ly = rear_base_x - 10, ground_back_y + 1
    draw_line(rgba, rear_peak_x, rear_peak_y + 1, st_lx, st_ly, (*c_guy, 255))
    fill_rect(rgba, st_lx, st_ly - 1, 1, 3, (*c_stake, 255))
    st_rx, st_ry = front_right_x + 9, base_y + 1
    draw_line(rgba, front_peak_x + 1, front_peak_y + 1, st_rx, st_ry, (*hex_rgb("#6c7c96"), 255))
    fill_rect(rgba, st_rx, st_ry - 1, 1, 3, (*c_stake, 255))
    set_px(rgba, front_left_x - 3, base_y + 2, (*c_stake, 255))

    bbox = (x0, front_peak_y, tw, base_y - front_peak_y)
    glow_center = (door_cx, int(door_top_y + (base_y - door_top_y) * 0.54))
    return bbox, glow_center


def _draw_fire_ring_and_embers(
    rgba: np.ndarray,
    snow_mask: np.ndarray,
    cx: int,
    cy: int,
    rx: int,
    ry: int,
    seed: int = 811,
) -> tuple[int, int]:
    """Classic stone-ringed campfire with crossed split logs & glowing embers (NO tall flame!)."""
    rng = np.random.default_rng(seed)
    c_ash = hex_rgb("#1c1718")
    c_coal_dark = hex_rgb("#421912")
    c_coal_mid = hex_rgb("#9e3418")
    c_coal_hot = hex_rgb("#e86c22")
    c_coal_core = hex_rgb("#ffb442")
    c_log_dark = hex_rgb("#261915")
    c_log_mid = hex_rgb("#3e2820")
    c_log_char = hex_rgb("#151112")
    c_stone_dark = hex_rgb("#161924")
    c_stone_mid = hex_rgb("#2a3040")
    c_stone_rim = hex_rgb("#4a5368")
    c_stone_warm = hex_rgb("#8a4e2f")

    for y in range(cy - ry - 4, cy + ry + 5):
        for x in range(cx - rx - 6, cx + rx + 7):
            d = math.hypot((x - cx) / max(1, rx + 5), (y - cy) / max(1, ry + 3.5))
            if d < 1.0:
                if d < 0.85:
                    set_px(rgba, x, y, (*c_ash, 255))
                snow_mask[y, x] = max(int(snow_mask[y, x]), 255)

    n_stones = 12
    stones: list[tuple[float, float, int, int, float]] = []
    for i in range(n_stones):
        ang = (i / n_stones) * math.tau + 0.18
        sx = cx + math.cos(ang) * rx + float(rng.uniform(-0.8, 0.8))
        sy = cy + math.sin(ang) * ry + float(rng.uniform(-0.5, 0.5))
        sw = int(rng.integers(3, 5))
        sh = int(rng.integers(2, 4))
        stones.append((sx, sy, sw, sh, ang))

    def draw_stone(sx: float, sy: float, sw: int, sh: int, ang: float) -> None:
        ix, iy = int(round(sx)), int(round(sy))
        for dy in range(-sh // 2, sh - sh // 2):
            for dx in range(-sw // 2, sw - sw // 2):
                px, py = ix + dx, iy + dy
                if abs(dx) == sw // 2 and abs(dy) == sh // 2 and sw >= 4 and sh >= 3:
                    continue
                is_inner = (dx * math.cos(ang) + dy * math.sin(ang)) < -0.15
                if is_inner:
                    col = c_stone_warm
                elif dy == -sh // 2:
                    col = c_stone_rim
                elif dy > 0:
                    col = c_stone_dark
                else:
                    col = c_stone_mid
                set_px(rgba, px, py, (*col, 255))
                snow_mask[py, px] = max(int(snow_mask[py, px]), 255 if is_inner else 210)

    for st in stones:
        if math.sin(st[4]) < 0.0:
            draw_stone(*st)

    draw_line(rgba, cx - rx + 2, cy + 1, cx + rx - 4, cy - 3, (*c_log_dark, 255))
    draw_line(rgba, cx - rx + 3, cy + 2, cx + rx - 3, cy - 2, (*c_log_mid, 255))
    draw_line(rgba, cx - rx + 3, cy - 2, cx + rx - 2, cy + 1, (*c_log_dark, 255))
    draw_line(rgba, cx - rx + 4, cy - 1, cx + rx - 1, cy + 2, (*c_log_mid, 255))
    draw_line(rgba, cx - 3, cy - 1, cx + 3, cy - 1, (*c_log_char, 255))
    draw_line(rgba, cx - 2, cy - 2, cx + 2, cy, (*c_log_char, 255))
    set_px(rgba, cx - rx + 2, cy + 1, (*c_log_mid, 255))
    set_px(rgba, cx + rx - 2, cy + 1, (*c_log_mid, 255))

    for dy in range(-2, 3):
        for dx in range(-rx + 4, rx - 3):
            d = math.hypot(dx / max(1, rx - 3.5), dy / 2.6)
            if d <= 1.0:
                r = float(rng.random())
                if d < 0.38 and r > 0.25:
                    col = c_coal_core
                elif d < 0.65 and r > 0.22:
                    col = c_coal_hot
                elif r > 0.32:
                    col = c_coal_mid
                else:
                    col = c_coal_dark
                set_px(rgba, cx + dx, cy + dy - 1, (*col, 255))
                snow_mask[cy + dy - 1, cx + dx] = 255

    for st in stones:
        if math.sin(st[4]) >= 0.0:
            draw_stone(*st)

    return cx, cy - 1


def _draw_firewood_stack(
    rgba: np.ndarray,
    snow_mask: np.ndarray,
    x0: int,
    base_y: int,
    toward_fire: int = -1,
) -> None:
    """Neatly stacked split firewood logs with pale cut end faces & snow dusting."""
    c_bark = hex_rgb("#261914")
    c_bark_hi = hex_rgb("#422c22")
    c_end = hex_rgb("#946949")
    c_end_dark = hex_rgb("#5d3e2b")
    c_snow = hex_rgb("#7491ba")

    fill_rect(rgba, x0 - 1, base_y, 17, 2, (*hex_rgb("#070b14"), 255))
    rows = [(0, 3), (-3, 2), (-6, 1)]
    for dy, count in rows:
        start_x = x0 + (3 - count) * 2
        for i in range(count):
            lx = start_x + i * 5
            ly = base_y + dy - 3
            fill_rect(rgba, lx, ly, 4, 3, (*c_bark, 255))
            draw_line(rgba, lx, ly, lx + 3, ly, (*c_bark_hi, 255))
            end_x = lx if toward_fire < 0 else lx + 2
            fill_rect(rgba, end_x, ly + 1, 2, 2, (*c_end, 255))
            set_px(rgba, end_x + 1, ly + 2, (*c_end_dark, 255))
            snow_mask[ly : ly + 3, lx : lx + 4] = np.maximum(
                snow_mask[ly : ly + 3, lx : lx + 4], 250 if (i == 0 or dy < 0) else 205
            )
    set_px(rgba, x0 + 5, base_y - 10, (*c_snow, 255))
    set_px(rgba, x0 + 6, base_y - 10, (*c_snow, 255))
    set_px(rgba, x0 + 7, base_y - 10, (*hex_rgb("#9bb7dc"), 255))


def _draw_log_bench(
    rgba: np.ndarray,
    snow_mask: np.ndarray,
    x0: int,
    base_y: int,
    length: int = 34,
    fire_left: bool = True,
) -> None:
    """Low hewn wooden log bench on notched stump legs + cozy enamel camp mug."""
    c_dark = hex_rgb("#1c1311")
    c_bark = hex_rgb("#2e1e19")
    c_mid = hex_rgb("#493126")
    c_top = hex_rgb("#684836")
    c_end = hex_rgb("#926748")
    c_snow = hex_rgb("#7d98bf")

    fill_rect(rgba, x0 + 1, base_y + 1, length - 2, 2, (*hex_rgb("#070b14"), 255))
    for lx in (x0 + 4, x0 + length - 8):
        fill_rect(rgba, lx, base_y - 4, 4, 5, (*c_bark, 255))
        fill_rect(rgba, lx + (0 if fire_left else 3), base_y - 4, 1, 5, (*c_mid, 255))
        snow_mask[base_y - 4 : base_y + 1, lx : lx + 4] = np.maximum(
            snow_mask[base_y - 4 : base_y + 1, lx : lx + 4], 235
        )
    ly = base_y - 8
    fill_rect(rgba, x0, ly, length, 5, (*c_bark, 255))
    fill_rect(rgba, x0, ly, length, 2, (*c_top, 255))
    fill_rect(rgba, x0, ly + 2, length, 1, (*c_mid, 255))
    fill_rect(rgba, x0, ly + 4, length, 1, (*c_dark, 255))
    ex = x0 if fire_left else x0 + length - 3
    fill_rect(rgba, ex, ly + 1, 3, 3, (*c_end, 255))
    set_px(rgba, ex + 1, ly + 2, (*c_mid, 255))
    sn_x0 = x0 + length - 9 if fire_left else x0 + 1
    for xx in range(sn_x0, sn_x0 + 7):
        if (xx % 4) != 0:
            set_px(rgba, xx, ly - 1, (*c_snow, 255))
    snow_mask[ly : ly + 5, x0 : x0 + length] = np.maximum(
        snow_mask[ly : ly + 5, x0 : x0 + length], 255
    )

    # Cozy tiny red/cream enamel camp mug on bench near the fire
    mx = x0 + 5 if fire_left else x0 + length - 9
    my = ly - 4
    fill_rect(rgba, mx, my, 4, 4, (*hex_rgb("#963228"), 255))
    fill_rect(rgba, mx, my, 4, 1, (*hex_rgb("#ded7ca"), 255))
    set_px(rgba, mx + 4, my + 1, (*hex_rgb("#ded7ca"), 255))
    set_px(rgba, mx + 4, my + 2, (*hex_rgb("#963228"), 255))
    snow_mask[my : my + 4, mx : mx + 5] = 255


def _draw_camp_pack(rgba: np.ndarray, snow_mask: np.ndarray, x: int, base_y: int) -> None:
    """Compact expedition pack + rolled sleeping mat leaning beside the tent."""
    fill_rect(rgba, x, base_y - 7, 6, 7, (*hex_rgb("#2e3c36"), 255))
    fill_rect(rgba, x, base_y - 8, 6, 3, (*hex_rgb("#394b42"), 255))
    fill_rect(rgba, x + 5, base_y - 7, 1, 6, (*hex_rgb("#485d53"), 255))
    set_px(rgba, x + 2, base_y - 5, (*hex_rgb("#6e482e"), 255))
    set_px(rgba, x + 4, base_y - 5, (*hex_rgb("#6e482e"), 255))
    fill_rect(rgba, x - 1, base_y - 10, 7, 2, (*hex_rgb("#5e3e2c"), 255))
    snow_mask[base_y - 10 : base_y, x : x + 6] = np.maximum(
        snow_mask[base_y - 10 : base_y, x : x + 6], 200
    )


def _draw_snowy_ridge_and_cliff(
    rgba: np.ndarray,
    snow_mask: np.ndarray,
    w: int,
    h: int,
    ledge_pts: Sequence[tuple[float, float]],
    cliff_pts: Sequence[tuple[float, float]],
    fire_x: int,
    fire_y: int,
    tent_door_x: int,
    seed: int,
) -> None:
    """Build sweeping undulating snowdrifts + dramatic craggy granite cliff ledges."""
    xs = np.arange(w, dtype=np.float32)
    ledge_y = np.round(
        _eval_polyline(xs, ledge_pts) + (fbm1d(w, seed=seed, octaves=3, base_freq=7.0) - 0.5) * 3.5
    ).astype(np.int32)
    cliff_y = np.round(
        _eval_polyline(xs, cliff_pts) + (fbm1d(w, seed=seed + 23, octaves=4, base_freq=11.0) - 0.5) * 8.5
    ).astype(np.int32)
    ledge_y = np.clip(ledge_y, 20, h - 12)
    cliff_y = np.clip(cliff_y, ledge_y + 12, h - 2)

    b = bayer_tile(h, w)
    drift_n = fbm2d(h, w, seed=seed + 41, octaves=4, scale=28.0)
    drift_fine = fbm2d(h, w, seed=seed + 61, octaves=3, scale=12.0)
    rock_n = fbm2d(h, w, seed=seed + 71, octaves=4, scale=9.0)
    crev_arr = fbm1d(w, seed=seed + 111, octaves=4, base_freq=22.0)
    strata_arr = fbm1d(w, seed=seed + 131, octaves=3, base_freq=10.0)

    sn_crest = hex_rgb("#7390ba")
    sn_lit = hex_rgb("#516c96")
    sn_mid = hex_rgb("#334868")
    sn_shd = hex_rgb("#1c2b43")
    sn_deep = hex_rgb("#10192a")

    rk_rim = hex_rgb("#485d7d")
    rk_hi = hex_rgb("#2b364d")
    rk_mid = hex_rgb("#1c2436")
    rk_dark = hex_rgb("#0d121e")
    rk_abyss = hex_rgb("#05080f")

    for x in range(w):
        ly = int(ledge_y[x])
        cy = int(cliff_y[x])
        crev = float(crev_arr[x])
        strata_off = (float(strata_arr[x]) - 0.5) * 8.0
        for y in range(ly, h):
            if y < cy:
                dy = y - ly
                span = max(1.0, float(cy - ly))
                v = dy / span
                # Soft organic sastrugi snow contours (no regular striped ovals)
                n_val = float(drift_n[y, x]) * 0.72 + float(drift_fine[y, x]) * 0.28
                # Subtle brighter crown hugging campfire clearing
                d_clear = abs(x - fire_x) / max(1.0, w * 0.42)
                val = (0.76 - v * 0.46) + (n_val - 0.5) * 0.48 - min(0.18, d_clear * 0.14)
                if dy == 0:
                    col = sn_crest
                elif dy == 1:
                    col = sn_lit if b[y, x] < 0.78 else sn_crest
                elif val > b[y, x] * 0.34 + 0.62:
                    col = sn_lit
                elif val > b[y, x] * 0.34 + 0.40:
                    col = sn_mid
                elif val > b[y, x] * 0.34 + 0.18:
                    col = sn_shd
                else:
                    col = sn_deep
                rgba[y, x] = (*col, 255)

                # Smooth continuous falloff across the entire snow ledge (NO hard ellipse edge!)
                d_fire = math.hypot((x - fire_x) / (w * 0.34), (y - fire_y) / (h * 0.17))
                raw_m = clamp01(np.array([1.0 - d_fire * 0.74]))[0] ** 1.35 * 255.0
                if dy <= 1:
                    raw_m = min(255.0, raw_m * 1.18)
                snow_mask[y, x] = max(int(snow_mask[y, x]), int(round(raw_m)))
            else:
                # Overhanging snow cornice lip + sculpted fractured granite cliff faces
                dy = y - cy
                fn = float(rock_n[y, x])
                if dy == 0 and fn > 0.24:
                    col = sn_lit if b[y, x] < 0.55 else sn_mid
                    snow_mask[y, x] = max(int(snow_mask[y, x]), 150)
                elif dy == 1 and fn > 0.45:
                    col = rk_rim
                else:
                    # Angular granite strata bands & crisp shadow facets
                    strata_y = dy + strata_off + (fn - 0.5) * 5.0
                    in_fracture = crev < 0.26 and dy > 1 and fn < 0.62
                    lit_facet = (strata_y % 11.0 < 3.4) and fn > 0.50 and crev > 0.34
                    if in_fracture or (dy > 16 and fn < 0.38):
                        col = rk_abyss
                    elif lit_facet and dy < 18:
                        col = rk_hi if b[y, x] < 0.65 else rk_rim
                    elif fn > 0.56 and dy < 14:
                        col = rk_mid
                    elif dy > 22:
                        col = rk_abyss if b[y, x] < 0.62 else rk_dark
                    else:
                        col = rk_dark
                rgba[y, x] = (*col, 255)

    # Cozy soft footprints curving from tent doorway toward campfire
    steps = 6
    for i in range(steps):
        u = (i + 0.5) / steps
        fx = int(round(tent_door_x + (fire_x - 16 - tent_door_x) * u))
        fy = int(round(fire_y + 1 + math.sin(u * math.pi) * 2.5 + (1 if i % 2 == 0 else -1)))
        if 0 <= fx < w and 0 <= fy < h and rgba[fy, fx, 3] > 0:
            rgba[fy, fx] = (*sn_shd, 255)
            set_px(rgba, fx + 1, fy, (*sn_deep, 255))


def _draw_foreground_boulder(
    rgba: np.ndarray,
    snow_mask: np.ndarray,
    cx: int,
    base_y: int,
    rw: int,
    rh: int,
    fire_side: int,
    seed: int = 1,
) -> None:
    """Organic faceted alpine granite boulder with snow cap (no flat-top anvil!)."""
    pts = [
        (cx - rw, base_y),
        (cx - int(rw * 0.88), base_y - int(rh * 0.45)),
        (cx - int(rw * 0.52), base_y - int(rh * 0.88)),
        (cx - int(rw * 0.08), base_y - rh),
        (cx + int(rw * 0.38), base_y - int(rh * 0.82)),
        (cx + int(rw * 0.78), base_y - int(rh * 0.52)),
        (cx + rw, base_y),
    ]
    tmp = new_rgba(rgba.shape[1], rgba.shape[0], (0, 0, 0, 0))
    fill_polygon(tmp, pts, (*hex_rgb("#1c2434"), 255))
    ys, xs = np.where(tmp[:, :, 3] > 0)
    top_y_by_x: dict[int, int] = {}
    for y, x in zip(ys, xs):
        if x not in top_y_by_x or y < top_y_by_x[x]:
            top_y_by_x[x] = y

    for y, x in zip(ys, xs):
        dy_top = y - top_y_by_x[x]
        is_fire_edge = (fire_side > 0 and x >= cx + 1) or (fire_side < 0 and x <= cx - 1)
        if dy_top == 0 and x <= cx + int(rw * 0.35):
            col = hex_rgb("#7390ba")
        elif dy_top == 1 and x <= cx + int(rw * 0.10):
            col = hex_rgb("#48628a")
        elif is_fire_edge and y < base_y - 1:
            col = hex_rgb("#2e384d") if (x + y + seed) % 2 == 0 else hex_rgb("#1e2636")
            snow_mask[y, x] = max(int(snow_mask[y, x]), 210)
        elif x < cx:
            col = hex_rgb("#263044")
        else:
            col = hex_rgb("#0f1522")
        rgba[y, x] = (*col, 255)


def _draw_framed_pines(
    rgba: np.ndarray,
    snow_mask: np.ndarray,
    specs: Sequence[tuple[int, int, int, int, int, int]],
    fire_x: int,
    max_fire_dist: float,
) -> list[list[int]]:
    """Draw asymmetric organic forest clusters & soft distance-attenuated trunk masks."""
    tips: list[list[int]] = []
    p_dark = hex_rgb("#060b14")
    p_mid = hex_rgb("#122132")
    p_snow = hex_rgb("#7390ba")
    p_rim = hex_rgb("#96b2d8")
    p_trunk = hex_rgb("#1d1616")

    for cx, base_y, ph, hw, seed, fire_side in specs:
        tmp = new_rgba(rgba.shape[1], rgba.shape[0], (0, 0, 0, 0))
        draw_pine_tree(
            tmp,
            cx=cx,
            base_y=base_y,
            height=ph,
            half_w=hw,
            dark_rgb=p_dark,
            mid_rgb=p_mid,
            snow_rgb=p_snow,
            seed=seed,
            snow_amount=0.66,
            rim_rgb=p_rim,
            rim_side=+1,
            trunk_rgb=p_trunk,
        )
        mask = tmp[:, :, 3] > 0
        rgba[mask] = tmp[mask]

        # Attenuate firelight mask smoothly with real distance to campfire (no harsh white bars!)
        dist_f = clamp01(np.array([1.0 - abs(cx - fire_x) / max_fire_dist]))[0]
        if dist_f > 0.02:
            ys, xs = np.where(mask)
            for y, x in zip(ys, xs):
                rel_y = (y - (base_y - ph)) / max(1.0, float(ph))
                if rel_y < 0.45:
                    continue
                if (x - cx) * fire_side >= -1:
                    dist_edge = abs(x - cx) / max(1.0, float(hw))
                    strength = int(
                        np.clip((rel_y - 0.42) * 1.45 * (0.4 + 0.7 * dist_edge) * 200 * dist_f, 0, 210)
                    )
                    if abs(x - cx) <= 1 and rel_y > 0.80:
                        strength = max(strength, int(round(215 * dist_f)))
                    snow_mask[y, x] = max(int(snow_mask[y, x]), strength)

        tips.append([int(cx), int(max(1, base_y - ph - 1))])
    return tips


def build_camp_mid(w: int, h: int, orient: str) -> tuple[np.ndarray, np.ndarray, np.ndarray, dict]:
    rgba = new_rgba(w, h, (0, 0, 0, 0))
    tent_mask = np.zeros((h, w), dtype=np.uint8)
    snow_mask = np.zeros((h, w), dtype=np.uint8)

    if orient == "land":
        fire_x, fire_y = 282, 233
        tent_x, tent_y, tent_w, tent_h = 184, 231, 56, 30
        ledge_pts = [
            (0, 210), (54, 214), (112, 222), (168, 220), (222, 224),
            (276, 226), (334, 223), (388, 220), (448, 214), (511, 206),
        ]
        cliff_pts = [
            (0, 246), (64, 253), (128, 258), (202, 263), (274, 261),
            (348, 265), (420, 256), (476, 250), (511, 243),
        ]
        # Asymmetric organic Nordic pine clusters — NO uniform mirrored fence!
        pine_specs = [
            # Left dense alpine grove (overlapping depths)
            (14, 228, 118, 24, 901, +1),
            (40, 226, 74, 16, 907, +1),
            (66, 231, 94, 20, 913, +1),
            (108, 232, 46, 12, 919, +1),
            # Right looser wind-sculpted cluster
            (496, 226, 110, 23, 929, -1),
            (462, 230, 82, 18, 937, -1),
            (412, 229, 52, 13, 947, -1),
        ]
        bench_x, bench_y, bench_len = 310, 237, 36
        wood_x, wood_y = 354, 230
        pack_x, pack_y = 177, 230
        boulders = [(144, 229, 10, 6, +1, 1), (384, 229, 12, 7, -1, 2), (240, 260, 11, 5, +1, 3)]
        ring_rx, ring_ry = 12, 5
        max_fire_dist = 240.0
    else:
        fire_x, fire_y = 162, 434
        tent_x, tent_y, tent_w, tent_h = 52, 431, 62, 33
        ledge_pts = [
            (0, 398), (44, 406), (92, 412), (148, 414), (206, 412), (254, 404), (287, 396),
        ]
        cliff_pts = [
            (0, 456), (52, 465), (118, 472), (178, 470), (236, 463), (287, 454),
        ]
        pine_specs = [
            (8, 422, 152, 24, 961, +1),
            (36, 425, 88, 16, 967, +1),
            (278, 420, 140, 23, 977, -1),
            (252, 424, 106, 19, 983, -1),
        ]
        bench_x, bench_y, bench_len = 188, 438, 34
        wood_x, wood_y = 224, 429
        pack_x, pack_y = 46, 430
        boulders = [(26, 444, 10, 6, +1, 1), (252, 446, 11, 6, -1, 2)]
        ring_rx, ring_ry = 12, 5
        max_fire_dist = 185.0

    # 1. Sculpted snowdrifts & craggy fractured granite cliff
    _draw_snowy_ridge_and_cliff(
        rgba,
        snow_mask,
        w,
        h,
        ledge_pts,
        cliff_pts,
        fire_x=fire_x,
        fire_y=fire_y,
        tent_door_x=tent_x + int(tent_w * 0.78),
        seed=821 if orient == "land" else 853,
    )

    # 2. Organic faceted ridge boulders
    for bx, by, bw, bh, fs, bs in boulders:
        _draw_foreground_boulder(rgba, snow_mask, bx, by, bw, bh, fs, seed=bs)

    # 3. Asymmetric framing snow-dusted Nordic pines
    pine_tips = _draw_framed_pines(rgba, snow_mask, pine_specs, fire_x=fire_x, max_fire_dist=max_fire_dist)

    # 4. Firewood stack cleanly separated from bench
    _draw_firewood_stack(rgba, snow_mask, wood_x, wood_y, toward_fire=-1)

    # 5. Expedition pack tucked beside tent
    _draw_camp_pack(rgba, snow_mask, pack_x, pack_y)

    # 6. Cozy expedition tent (strictly populates tent_lit_mask)
    tent_bbox, tent_glow = _draw_tent(rgba, tent_mask, x0=tent_x, base_y=tent_y, tw=tent_w, th=tent_h)

    # 7. Stone-ringed campfire base (embers & crossed logs ONLY — no tall static flame!)
    fx, fy = _draw_fire_ring_and_embers(
        rgba, snow_mask, cx=fire_x, cy=fire_y, rx=ring_rx, ry=ring_ry, seed=811 if orient == "land" else 817
    )

    # 8. Low hewn wooden camp log bench + tiny enamel mug
    _draw_log_bench(rgba, snow_mask, bench_x, bench_y, length=bench_len, fire_left=True)

    snow_mask[tent_mask > 0] = 0
    transparent = rgba[:, :, 3] == 0
    tent_mask[transparent] = 0
    snow_mask[transparent] = 0

    anchors = {
        "fire": [int(fx), int(fy)],
        "smoke_origin": [int(fx), int(fy - 10)],
        "tent": [int(tent_bbox[0]), int(tent_bbox[1]), int(tent_bbox[2]), int(tent_bbox[3])],
        "tent_glow": [int(tent_glow[0]), int(tent_glow[1])],
        "ridge_mist_y": 0,
        "pine_tips": pine_tips,
    }
    return rgba, tent_mask, snow_mask, anchors


# ---------------------------------------------------------------------------
# 4. Static wallpaper composite (gorgeous flames, sparks, smoke & warm light!)
# ---------------------------------------------------------------------------
def _draw_static_smoke_and_sparks(
    rgb: np.ndarray,
    fx: int,
    fy: int,
    orient: str,
    seed: int = 991,
) -> np.ndarray:
    """Delicate billowing Bayer-dithered rising smoke plume + glowing sparks."""
    out = rgb.copy()
    h, w = out.shape[:2]
    b = bayer_tile(h, w)
    rng = np.random.default_rng(seed)

    smoke_h = 92 if orient == "land" else 118
    for dy in range(8, smoke_h):
        u = dy / smoke_h
        y = fy - dy
        if y < 2:
            break
        sx = fx + math.sin(u * 4.8 + 0.5) * (4.5 + u * 8.5) + u * 16.0
        radius = 2.6 + u * 9.5
        alpha = (1.0 - u) ** 1.45 * 0.42
        x0 = max(0, int(sx - radius - 1))
        x1 = min(w, int(sx + radius + 2))
        for x in range(x0, x1):
            d = abs(x - sx) / radius
            if d >= 1.0:
                continue
            a = alpha * (1.0 - d * d)
            if a > b[y, x] * 0.52 + 0.08:
                sc = np.array([62, 46, 42] if u < 0.25 else [38, 46, 62], dtype=np.float32)
                base = out[y, x].astype(np.float32)
                if base.sum() < 420:
                    out[y, x] = np.clip(np.round(base * 0.72 + sc * 0.42), 0, 255).astype(np.uint8)

    spark_cols = [
        (255, 240, 162),
        (255, 180, 68),
        (246, 114, 34),
        (198, 62, 24),
    ]
    n_sparks = 36 if orient == "land" else 44
    for i in range(n_sparks):
        u = float(rng.random()) ** 1.15
        y = int(round(fy - 11 - u * (74 if orient == "land" else 98)))
        swirl = math.sin(u * 5.2 + float(rng.uniform(-0.8, 0.8))) * (3.5 + u * 9.0)
        x = int(round(fx + swirl + u * 12.0 + float(rng.normal(0, 2.2 + u * 4.5))))
        if 1 <= x < w - 1 and 1 <= y < h - 1:
            c = spark_cols[min(len(spark_cols) - 1, int(u * 3.8 + float(rng.uniform(-0.3, 0.5))))]
            set_px(out, x, y, c)
            if i < 6 and u < 0.4:
                set_px(out, x, y - 1, tuple(int(v * 0.55) for v in c))
    return out


def _draw_static_campfire(rgb: np.ndarray, fx: int, fy: int) -> None:
    """Rich crackling layered pixel campfire centered at (fx, fy)."""
    c_red = hex_rgb("#c43316")
    c_org = hex_rgb("#ee681c")
    c_amb = hex_rgb("#ffa432")
    c_yel = hex_rgb("#ffdc68")
    c_hot = hex_rgb("#fff6cf")

    outer = [
        (fx - 8, fy + 1), (fx - 9, fy - 3), (fx - 6, fy - 7), (fx - 7, fy - 11),
        (fx - 4, fy - 9), (fx - 3, fy - 14), (fx - 1, fy - 18), (fx + 1, fy - 22),
        (fx + 2, fy - 16), (fx + 5, fy - 13), (fx + 6, fy - 17), (fx + 7, fy - 11),
        (fx + 9, fy - 8), (fx + 7, fy - 3), (fx + 8, fy + 1),
    ]
    mid = [
        (fx - 6, fy + 1), (fx - 5, fy - 4), (fx - 4, fy - 8), (fx - 1, fy - 12),
        (fx + 1, fy - 17), (fx + 2, fy - 11), (fx + 5, fy - 9), (fx + 5, fy - 4), (fx + 6, fy + 1),
    ]
    inner = [
        (fx - 4, fy + 1), (fx - 3, fy - 4), (fx - 1, fy - 9),
        (fx + 1, fy - 11), (fx + 2, fy - 7), (fx + 4, fy - 3), (fx + 3, fy + 1),
    ]
    core = [
        (fx - 2, fy + 1), (fx - 2, fy - 3), (fx, fy - 6), (fx + 2, fy - 3), (fx + 2, fy + 1),
    ]

    fill_polygon(rgb, outer, c_red)
    fill_polygon(rgb, mid, c_org)
    fill_polygon(rgb, inner, c_amb)
    fill_polygon(rgb, core, c_yel)
    fill_rect(rgb, fx - 1, fy - 2, 3, 2, c_hot)
    set_px(rgb, fx + 2, fy - 23, c_org)
    set_px(rgb, fx + 2, fy - 24, c_red)
    set_px(rgb, fx - 7, fy - 12, c_amb)
    set_px(rgb, fx + 6, fy - 18, c_amb)
    set_px(rgb, fx - 1, fy - 14, c_yel)


def compose_static_wallpaper(
    sky: np.ndarray,
    mountains: np.ndarray,
    camp_mid: np.ndarray,
    tent_mask: np.ndarray,
    snow_mask: np.ndarray,
    anchors: dict,
    orient: str,
) -> np.ndarray:
    h, w = sky.shape[:2]
    fx, fy = anchors["fire"]
    tgx, tgy = anchors["tent_glow"]
    mist_y = anchors["ridge_mist_y"]

    # 1. Sky + mountains
    canvas = composite_rgba_over_rgb(sky, mountains)

    # 2. Proper 2D organic Bayer-dithered alpine valley mist (NO horizontal zebra stripes!)
    b = bayer_tile(h, w)
    mist_n = fbm2d(h, w, seed=1117 if orient == "land" else 1123, octaves=3, scale=28.0)
    ys = np.arange(h, dtype=np.float32)[:, None]
    mist_env = np.exp(-((ys - mist_y) / 14.0) ** 2) * (0.14 + 0.44 * mist_n)
    pick_mist = mist_env > b * 0.65 + 0.14
    mist_col = np.array(hex_rgb("#1c2e4a"), dtype=np.float32)
    canvas[pick_mist] = np.clip(
        np.round(canvas[pick_mist].astype(np.float32) * 0.72 + mist_col * 0.42), 0, 255
    ).astype(np.uint8)

    # 3. Foreground camp layer
    canvas = composite_rgba_over_rgb(canvas, camp_mid)

    # 4. Warm translucent firelight glow strictly on tent_lit_mask + cozy doorway lantern core
    tmask_f = tent_mask.astype(np.float32) / 255.0
    canvas = bayer_radial_glow(
        canvas, fx, fy - 6, rx=138 if orient == "land" else 130, ry=58,
        color=(225, 118, 36), strength=0.80, falloff=1.45, mask=tmask_f,
    )
    canvas = bayer_radial_glow(
        canvas, tgx, tgy, rx=22, ry=18,
        color=(255, 178, 72), strength=0.78, falloff=1.6, mask=tmask_f,
    )

    # 5. Warm crackling orange-amber spill strictly across snow_lit_mask
    smask_f = snow_mask.astype(np.float32) / 255.0
    canvas = bayer_radial_glow(
        canvas, fx, fy - 2, rx=126 if orient == "land" else 114, ry=40,
        color=(188, 86, 26), strength=0.90, falloff=1.55, mask=smask_f,
    )
    canvas = bayer_radial_glow(
        canvas, fx, fy, rx=48, ry=21,
        color=(250, 136, 44), strength=0.70, falloff=1.6, mask=smask_f,
    )

    # 6. Warm atmospheric halo immediately kissing air behind flame
    canvas = bayer_radial_glow(
        canvas, fx, fy - 8, rx=42, ry=32,
        color=(88, 34, 12), strength=0.58, falloff=2.1,
    )

    # 7. Crisp rising smoke plume & sparks, THEN vivid crackling flames in front!
    canvas = _draw_static_smoke_and_sparks(canvas, fx, fy, orient=orient, seed=991 if orient == "land" else 997)
    _draw_static_campfire(canvas, fx, fy)

    # 8. Rare delicate diamond-dust winter flakes near the ridge/fire
    flake_mask = np.zeros((h, w), dtype=np.uint8)
    flake_mask[int(h * (0.48 if orient == "land" else 0.54)) : int(h * 0.94), :] = 255
    canvas = draw_static_snow(
        canvas,
        seed=1013 if orient == "land" else 1019,
        count=34 if orient == "land" else 40,
        mask=flake_mask,
        warm_centers=[(fx, fy - 12, 62.0, (255, 198, 118))],
    )
    return canvas


def generate_orientation(orient: str) -> tuple[Path, dict]:
    w, h, out_dir = scene_dirs(SLUG, orient)
    sky, stars = build_sky(w, h, orient)
    mountains, ridge_mist_y = build_mountains(w, h, orient)
    camp_mid, tent_mask, snow_mask, anchors = build_camp_mid(w, h, orient)
    anchors["ridge_mist_y"] = int(ridge_mist_y)

    save_layer(sky, out_dir, "sky")
    save_layer(mountains, out_dir, "mountains")
    save_layer(camp_mid, out_dir, "camp_mid")
    save_layer(tent_mask, out_dir, "tent_lit_mask")
    save_layer(snow_mask, out_dir, "snow_lit_mask")

    meta = {
        "scene": SLUG,
        "orient": orient,
        "width": int(w),
        "height": int(h),
        "layers": {
            "sky": "sky.png",
            "mountains": "mountains.png",
            "camp_mid": "camp_mid.png",
            "tent_lit_mask": "tent_lit_mask.png",
            "snow_lit_mask": "snow_lit_mask.png",
        },
        "stars": stars,
        "anchors": anchors,
    }
    save_meta(out_dir, meta)

    static_rgb = compose_static_wallpaper(sky, mountains, camp_mid, tent_mask, snow_mask, anchors, orient)
    export_path = export_wallpaper_pair(static_rgb, SLUG, orient)

    sky_black_pct = float(np.all(sky == 0, axis=2).mean() * 100.0)
    print(f"[{orient}] {w}x{h} -> {export_path} | sky pure #000000: {sky_black_pct:.1f}% | stars: {len(stars)} | anchors: {anchors}")
    return export_path, meta


def main() -> None:
    generate_orientation("land")
    generate_orientation("port")


if __name__ == "__main__":
    main()
