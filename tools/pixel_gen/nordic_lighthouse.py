"""Minimalist Nordic pixel-art wallpaper generator: 'nordic_lighthouse'.

Solitary cliffside lighthouse under calm emerald aurora & arctic sea.
Outputs:
  - Layered live-canvas assets in web/live/pixel/assets/nordic_lighthouse/{land,port}/
  - Static 5x NEAREST exports in wallpapers/originals/pixel_nordic_lighthouse_{land,port}.png

Strict OLED #000000 upper zenith, Bayer 4x4 ordered dithering, zero blur.
"""
from __future__ import annotations

import math
from typing import Sequence

import numpy as np

from pixel_lib import (
    apply_static_water_reflection,
    bayer_beam,
    bayer_gradient_v,
    bayer_radial_glow,
    bayer_tile,
    clamp01,
    composite_rgba_over_rgb,
    draw_line,
    draw_moon,
    draw_pine_tree,
    draw_stars,
    draw_window,
    export_wallpaper_pair,
    fbm1d,
    fbm2d,
    fill_circle,
    fill_polygon,
    fill_rect,
    hex_rgb,
    new_rgba,
    save_layer,
    save_meta,
    scene_dirs,
    set_px,
)

SLUG = "nordic_lighthouse"

# --- Restrained Serene Nordic Palette ---
OLED_BLACK = (0, 0, 0)
SKY_1 = hex_rgb("#020812")
SKY_2 = hex_rgb("#071624")
SKY_3 = hex_rgb("#0d2232")

SEA_TOP = hex_rgb("#091b2a")
SEA_MID = hex_rgb("#05101c")
SEA_BOT = hex_rgb("#01050b")

# Distant arctic ridges
DIST_FAR = hex_rgb("#071522")
DIST_MID = hex_rgb("#0c2030")
DIST_SNOW_DIM = hex_rgb("#213d52")
DIST_SNOW_RIM = hex_rgb("#355a75")

# Basalt cliff palette (cool moonlight rim + deep shadowed fissures)
ROCK_VOID = hex_rgb("#050a10")
ROCK_DARK = hex_rgb("#0e1722")
ROCK_MID = hex_rgb("#1c2b3b")
ROCK_LIGHT = hex_rgb("#2f4458")
ROCK_RIM = hex_rgb("#54728c")

# Snowdrifts
SNOW_SHADOW = hex_rgb("#384e63")
SNOW_MID = hex_rgb("#6f8da8")
SNOW_LIGHT = hex_rgb("#b5cce0")
SNOW_CREST = hex_rgb("#d9e7f2")

# Lighthouse masonry (weathered Nordic white & deep muted crimson-rust)
LH_W_DEEP = hex_rgb("#283747")
LH_W_SHAD = hex_rgb("#4a6075")
LH_W_MID = hex_rgb("#7d96ad")
LH_W_LIT = hex_rgb("#b5cce0")
LH_W_HI = hex_rgb("#d9e7f2")

LH_R_DEEP = hex_rgb("#240d0f")
LH_R_SHAD = hex_rgb("#421919")
LH_R_MID = hex_rgb("#692826")
LH_R_LIT = hex_rgb("#8b3b37")
LH_R_HI = hex_rgb("#ad534e")

# Iron / cupola / timber
IRON_DARK = hex_rgb("#10161f")
IRON_MID = hex_rgb("#1f2b3a")
IRON_RIM = hex_rgb("#455b73")
WOOD_DARK = hex_rgb("#1c1513")
WOOD_MID = hex_rgb("#33251f")
WOOD_LIGHT = hex_rgb("#523d31")

# Warm amber beacon & cottage lights
WARM_EDGE = hex_rgb("#c97324")
WARM_MID = hex_rgb("#ffb347")
WARM_CORE = hex_rgb("#ffe098")
WARM_HOT = hex_rgb("#fff5d4")

# Aurora (static PNG export only!)
AUR_DEEP = hex_rgb("#103e3a")
AUR_MID = hex_rgb("#2a8f7b")
AUR_BRIGHT = hex_rgb("#4dbba0")
AUR_RIM = hex_rgb("#7be0c4")

# Sea-ice floes & shore foam
ICE_UNDER = hex_rgb("#091623")
ICE_SIDE = hex_rgb("#223f54")
ICE_TOP = hex_rgb("#86a4ba")
ICE_LIT = hex_rgb("#b6cde0")
ICE_RIM = hex_rgb("#ddebf6")
FOAM_DIM = hex_rgb("#2f536b")
FOAM_MID = hex_rgb("#7ea2ba")
FOAM_HI = hex_rgb("#d9e7f2")

# Dwarf coastal pine
PINE_DARK = hex_rgb("#0c1f22")
PINE_MID = hex_rgb("#183638")
PINE_RIM = hex_rgb("#305a59")


def _distant_ridge_profile(w: int, water_y: int, orient: str) -> tuple[np.ndarray, np.ndarray]:
    """Return two low arctic island/ridge silhouette Y arrays across horizon."""
    xs = np.linspace(0.0, 1.0, w, dtype=np.float32)
    if orient == "land":
        n_far = fbm1d(w, seed=41, octaves=4, base_freq=7.5)
        n_mid = fbm1d(w, seed=73, octaves=4, base_freq=9.5)
        env_far = (
            np.exp(-((xs - 0.13) / 0.115) ** 2) * 1.0
            + np.exp(-((xs - 0.34) / 0.085) ** 2) * 0.68
            + np.exp(-((xs - 0.51) / 0.05) ** 2) * 0.36
        )
        far_h = np.maximum(0.0, env_far * (11.0 + 18.0 * n_far) - 2.0)
        env_mid = (
            np.exp(-((xs - 0.06) / 0.06) ** 2) * 0.56
            + np.exp(-((xs - 0.24) / 0.07) ** 2) * 0.44
            + np.exp(-((xs - 0.45) / 0.045) ** 2) * 0.25
        )
        mid_h = np.maximum(0.0, env_mid * (6.0 + 11.0 * n_mid) - 1.5)
    else:
        n_far = fbm1d(w, seed=53, octaves=4, base_freq=5.8)
        n_mid = fbm1d(w, seed=89, octaves=4, base_freq=7.8)
        env_far = (
            np.exp(-((xs - 0.18) / 0.18) ** 2) * 1.0
            + np.exp(-((xs - 0.44) / 0.10) ** 2) * 0.46
        )
        far_h = np.maximum(0.0, env_far * (10.0 + 20.0 * n_far) - 2.0)
        env_mid = np.exp(-((xs - 0.09) / 0.12) ** 2) * 0.60
        mid_h = np.maximum(0.0, env_mid * (6.0 + 10.0 * n_mid) - 1.5)

    return (
        np.round(water_y - far_h).astype(np.int32),
        np.round(water_y - mid_h).astype(np.int32),
    )


def _paint_distant_ridges(
    rgb: np.ndarray,
    y_far: np.ndarray,
    y_mid: np.ndarray,
    water_y: int,
) -> None:
    """Paint crisp arctic island silhouettes and faint icy snow crests onto sky RGB."""
    h, w = rgb.shape[:2]
    b = bayer_tile(h, w)
    for x in range(w):
        yt = int(y_far[x])
        if yt < water_y:
            for y in range(max(0, yt), min(h, water_y)):
                slope = int(y_far[min(w - 1, x + 1)]) - int(y_far[max(0, x - 1)])
                dy = y - yt
                if dy == 0 and slope >= -1:
                    col = DIST_SNOW_RIM if slope > 0 else DIST_SNOW_DIM
                elif dy <= 2 and slope > 0 and b[y, x] < 0.72:
                    col = DIST_SNOW_DIM
                elif dy <= 4 and slope >= 0 and b[y, x] < 0.35:
                    col = DIST_MID
                else:
                    col = DIST_FAR
                rgb[y, x] = col
    for x in range(w):
        yt = int(y_mid[x])
        if yt < water_y:
            for y in range(max(0, yt), min(h, water_y)):
                slope = int(y_mid[min(w - 1, x + 1)]) - int(y_mid[max(0, x - 1)])
                dy = y - yt
                if dy == 0 and slope >= 0:
                    col = DIST_SNOW_DIM
                elif dy == 1 and slope > 0 and b[y, x] < 0.45:
                    col = DIST_SNOW_DIM
                else:
                    col = DIST_MID if dy < 4 else DIST_FAR
                rgb[y, x] = col


def _build_sky_and_sea_base(
    w: int,
    h: int,
    water_y: int,
    orient: str,
) -> tuple[np.ndarray, list[list[float]], tuple[int, int, int], np.ndarray, np.ndarray]:
    """Build sky.png (NO aurora baked in) with pure OLED zenith, stars, moon, distant ridges."""
    water_frac = water_y / float(h)
    if orient == "land":
        stops = [
            (0.00, OLED_BLACK),
            (0.24, OLED_BLACK),
            (0.46, SKY_1),
            (0.63, SKY_2),
            (water_frac, SKY_3),
            (1.00, SKY_3),
        ]
        moon_cx, moon_cy, moon_r = 78, 52, 8
        star_count = 74
        hero_stars = 4
        star_max_y = int(water_y * 0.74)
        zenith_rows = 46
    else:
        stops = [
            (0.00, OLED_BLACK),
            (0.30, OLED_BLACK),
            (0.50, SKY_1),
            (0.64, SKY_2),
            (water_frac, SKY_3),
            (1.00, SKY_3),
        ]
        moon_cx, moon_cy, moon_r = 52, 84, 8
        star_count = 70
        hero_stars = 4
        star_max_y = int(water_y * 0.70)
        zenith_rows = 92

    sky_part = bayer_gradient_v(w, h, stops, dither_zone=0.90)

    sea_stops = [
        (0.00, SEA_TOP),
        (0.40, SEA_MID),
        (1.00, SEA_BOT),
    ]
    sky_part[water_y:h, :] = bayer_gradient_v(w, h - water_y, sea_stops, dither_zone=0.88)

    # Crisp arctic horizon sheen
    b = bayer_tile(h, w)
    for x in range(w):
        if b[water_y, x] < 0.62:
            sky_part[water_y, x] = hex_rgb("#132b3d")

    # Guarantee pure #000000 OLED zenith band
    sky_part[:zenith_rows, :] = OLED_BLACK

    nordic_star_palette = [
        (255, 255, 255),
        (214, 236, 252),
        (182, 224, 228),
        (232, 245, 255),
        (146, 174, 200),
    ]
    stars = draw_stars(
        sky_part,
        seed=307 if orient == "land" else 509,
        count=star_count,
        max_y=star_max_y,
        hero_count=hero_stars,
        palette=nordic_star_palette,
        min_y=4,
        avoid_circle=(moon_cx, moon_cy, moon_r + 16),
    )

    sky_part = draw_moon(
        sky_part,
        cx=moon_cx,
        cy=moon_cy,
        r=moon_r,
        lit_rgb=hex_rgb("#e4eef7"),
        mid_rgb=hex_rgb("#adc3d9"),
        crater_rgb=hex_rgb("#829bb3"),
        shadow_rgb=OLED_BLACK,
        crescent_offset=0.52,
        halo_rgb=hex_rgb("#183047"),
        halo_strength=0.32,
    )

    y_far, y_mid = _distant_ridge_profile(w, water_y, orient)
    _paint_distant_ridges(sky_part, y_far, y_mid, water_y)

    return sky_part, stars, (moon_cx, moon_cy, moon_r), y_far, y_mid


def _paint_aurora_static(
    rgb: np.ndarray,
    y_far: np.ndarray,
    y_mid: np.ndarray,
    water_y: int,
    orient: str,
    moon_info: tuple[int, int, int],
    aurora_y0: int,
    aurora_y1: int,
) -> tuple[np.ndarray, np.ndarray]:
    """Render calm organic folded S-curve emerald aurora curtains (static PNG only!).

    Returns (sky_with_aurora, aurora_column_strength) so the sea can mirror shimmering streaks!
    """
    h, w = rgb.shape[:2]
    b = bayer_tile(h, w)
    out = rgb.astype(np.float32)

    mx, my, mr = moon_info
    xs = np.arange(w, dtype=np.float32)
    u_arr = xs / max(1.0, w - 1)

    # Organic curtain vertical ray striations (high-frequency pleats + low-frequency swells)
    ray_lo = fbm1d(w, seed=919 if orient == "land" else 983, octaves=4, base_freq=10.0)
    ray_hi = fbm1d(w, seed=1021 if orient == "land" else 1091, octaves=3, base_freq=28.0)
    ray_p = fbm1d(w, seed=1103 if orient == "land" else 1151, octaves=3, base_freq=16.0)
    pleat_wave = 0.5 + 0.5 * np.sin(xs * (0.24 if orient == "land" else 0.30) + ray_lo * 5.8)

    sky_floor = np.minimum(np.minimum(y_far, y_mid), water_y)

    # Natural folded S-curves (NOT stiff rainbow arches!) — multiple wispy drifting ribbons
    if orient == "land":
        ribbons = [
            (
                lambda u: 122.0 - 44.0 * u + 16.0 * np.sin(u * 5.8 + 0.7) - 9.0 * np.cos(u * 9.0),
                62.0,
                0.98,
                0.02,
                0.99,
                0.15,
            ),
            (
                lambda u: 100.0 - 16.0 * np.sin(u * 5.1 - 0.5) + 12.0 * np.cos(u * 8.1 + 1.3),
                48.0,
                0.76,
                0.22,
                0.99,
                -0.12,
            ),
            (
                lambda u: 162.0 - 20.0 * np.sin(u * 4.9 + 1.0) + 11.0 * np.cos(u * 8.4 - 0.6),
                32.0,
                0.38,
                0.06,
                0.68,
                0.08,
            ),
        ]
    else:
        ribbons = [
            (
                lambda u: 210.0 - 64.0 * u + 22.0 * np.sin(u * 5.4 + 0.4) - 13.0 * np.cos(u * 9.4),
                86.0,
                1.00,
                0.00,
                1.00,
                0.17,
            ),
            (
                lambda u: 146.0 - 14.0 * np.cos(u * 5.8 - 0.2) + 15.0 * np.sin(u * 8.6 + 1.0),
                62.0,
                0.72,
                0.12,
                0.99,
                -0.14,
            ),
            (
                lambda u: 258.0 - 28.0 * np.sin(u * 5.0 + 0.7) + 14.0 * np.cos(u * 8.8 - 0.5),
                40.0,
                0.36,
                0.04,
                0.74,
                0.10,
            ),
        ]

    total_i = np.zeros((h, w), dtype=np.float32)
    rim_boost = np.zeros((h, w), dtype=np.float32)

    for idx_r, (fn, rh, strength, x0f, x1f, skew_dx) in enumerate(ribbons):
        bot_y = fn(u_arr) + (ray_p - 0.5) * 6.5
        h_env = clamp01((u_arr - x0f) / 0.12) * clamp01((x1f - u_arr) / 0.12)
        swell = 0.58 + 0.42 * np.clip(
            0.5 + 0.5 * np.sin(u_arr * (6.8 + idx_r * 1.9) + idx_r * 2.3 + ray_lo * 2.4), 0.0, 1.0
        )
        col_rays = np.clip(0.54 + 0.34 * ray_hi + 0.28 * pleat_wave * ray_p, 0.28, 1.0)
        local_h = rh * (0.72 + 0.56 * ray_lo)

        for x in range(w):
            by = float(bot_y[x])
            ht = float(local_h[x])
            y_top = max(aurora_y0, int(math.floor(by - ht)))
            y_bot = min(min(aurora_y1, int(sky_floor[x])), int(math.ceil(by + 6)))
            if y_bot <= y_top:
                continue
            amp = float(strength * h_env[x] * swell[x] * col_rays[x])
            if amp < 0.04:
                continue
            for y in range(y_top, y_bot):
                d = by - y
                sx_sample = int(np.clip(round(x + d * skew_dx * 0.25), 0, w - 1))
                ray_pillar = 0.72 + 0.28 * float(ray_hi[sx_sample])
                if d < 0:
                    v_env = max(0.0, 1.0 + d / 6.0) ** 1.65
                    rb = v_env * 0.62
                else:
                    t = d / max(1.0, ht)
                    if t >= 1.0:
                        continue
                    v_env = (1.0 - t) ** 1.68
                    rb = math.exp(-((t - 0.06) / 0.13) ** 2)
                dm = math.hypot(x - mx, y - my)
                moon_fade = clamp01((dm - (mr + 9.0)) / 22.0)
                val = amp * v_env * ray_pillar * (0.14 + 0.86 * moon_fade)
                total_i[y, x] = min(1.0, max(total_i[y, x], val) + min(total_i[y, x], val) * 0.32)
                rim_boost[y, x] = max(rim_boost[y, x], amp * rb * ray_pillar * moon_fade)

    pal = np.array([AUR_DEEP, AUR_MID, AUR_BRIGHT, AUR_RIM], dtype=np.float32)
    signal = clamp01(total_i * 1.15 + rim_boost * 0.44)
    signal = clamp01((signal - 0.06) / 0.94)
    lv = signal * 4.0
    tier = np.floor(lv) + ((lv - np.floor(lv)) > b).astype(np.float32)
    tier = np.clip(tier, 0, 4).astype(np.int32)

    for t in range(1, 5):
        m = tier == t
        if not np.any(m):
            continue
        col = pal[t - 1]
        alpha = (0.36, 0.54, 0.72, 0.88)[t - 1]
        out[m] = np.clip(out[m] + col * alpha, 0.0, 255.0)

    col_strength = np.max(signal[:water_y, :], axis=0)
    return np.clip(np.round(out), 0, 255).astype(np.uint8), col_strength


def _draw_aurora_sea_shimmer(
    rgb: np.ndarray,
    col_strength: np.ndarray,
    water_mask: np.ndarray,
    water_y: int,
    orient: str,
) -> np.ndarray:
    """Add serene emerald horizontal dithered aurora reflection streaks onto open arctic water."""
    out = rgb.astype(np.float32)
    h, w = out.shape[:2]
    b = bayer_tile(h, w)
    sea_h = max(1, h - water_y)
    # Smooth horizontal reflection spread
    kernel = np.array([0.08, 0.14, 0.20, 0.16, 0.20, 0.14, 0.08], dtype=np.float32)
    smooth = np.convolve(col_strength, kernel, mode="same")

    for y in range(water_y + 2, h):
        dy = y - water_y
        v = dy / float(sea_h)
        wave_shift = int(round(math.sin(dy * 0.58 + (1.2 if orient == "land" else 2.5)) * (1.5 + 3.0 * v)))
        band_mod = 0.55 + 0.45 * math.sin(dy * 1.15)
        v_fade = math.sin(clamp01(v * 1.15) * math.pi * 0.85) * (1.0 - 0.35 * v)
        for x in range(w):
            if water_mask[y, x] < 128:
                continue
            sx = int(np.clip(x + wave_shift, 0, w - 1))
            val = float(smooth[sx]) * band_mod * v_fade * 0.52
            if val > 0.06 and val > b[y, x] * 0.72:
                col = np.array(AUR_BRIGHT if val > 0.25 else AUR_MID, dtype=np.float32)
                mix = min(0.58, val * 1.25)
                out[y, x] = np.clip(out[y, x] + col * mix, 0.0, 255.0)
    return np.clip(np.round(out), 0, 255).astype(np.uint8)


def _draw_sculpted_cliff(
    rgba: np.ndarray,
    w: int,
    h: int,
    water_y: int,
    orient: str,
) -> tuple[np.ndarray, list[tuple[int, int]]]:
    """Build dramatic irregular faceted basalt sea cliff with snow pockets & cliffside stairs."""
    top_y = np.full(w, h + 10, dtype=np.int32)
    if orient == "land":
        # Craggier plunging cliff headland silhouette (right-of-center)
        pts = [
            (288, water_y + 1),
            (293, water_y - 10),
            (299, water_y - 22),
            (302, water_y - 38),
            (309, water_y - 51),
            (317, water_y - 58),
            (332, water_y - 62),
            (352, water_y - 64),  # lighthouse pad y=152
            (386, water_y - 64),
            (398, water_y - 60),  # cottage terrace y=156
            (450, water_y - 60),
            (466, water_y - 68),
            (486, water_y - 73),
            (511, water_y - 80),
        ]
        x_start = 288
        sea_stack_specs = [
            (263, water_y, 17, 21, 1, -2),
            (280, water_y, 12, 28, 2, 1),
        ]
        stair_pts = [(342, 155), (331, 168), (322, 181), (313, 195), (305, 207)]
    else:
        pts = [
            (106, water_y + 1),
            (111, water_y - 18),
            (118, water_y - 38),
            (122, water_y - 62),
            (129, water_y - 82),
            (138, water_y - 97),
            (153, water_y - 102),
            (164, water_y - 104),  # lighthouse pad y=278
            (194, water_y - 104),
            (204, water_y - 99),   # cottage terrace y=283
            (258, water_y - 99),
            (271, water_y - 109),
            (287, water_y - 118),
        ]
        x_start = 106
        sea_stack_specs = [
            (80, water_y, 19, 25, 3, -2),
            (98, water_y, 13, 36, 4, 2),
        ]
        stair_pts = [(150, 282), (141, 299), (134, 318), (127, 337), (120, 355), (114, 371)]

    noise = fbm1d(w, seed=211 if orient == "land" else 227, octaves=3, base_freq=20.0)
    pxs = [p[0] for p in pts]
    pys = [p[1] for p in pts]
    for x in range(x_start, w):
        yt = float(np.interp(x, pxs, pys))
        if orient == "land":
            in_pad = (352 <= x <= 386) or (394 <= x <= 450)
        else:
            in_pad = (162 <= x <= 194) or (202 <= x <= 258)
        if not in_pad:
            yt += (float(noise[x]) - 0.5) * 4.2
        top_y[x] = int(round(yt))

    # Draw jagged leaning basalt sea stacks off the cliff base
    for sx, sy, sw, sh, sseed, lean in sea_stack_specs:
        _draw_sea_stack(rgba, sx, sy, sw, sh, sseed, lean)

    # First paint deep solid basalt silhouette base
    for x in range(x_start, w):
        yt = int(top_y[x])
        if yt >= h:
            continue
        yb = min(h - 1, water_y + (2 if ((x // 5 + x // 13) % 2 == 0) else 1))
        for y in range(max(0, yt), yb + 1):
            rgba[y, x] = (*ROCK_DARK, 255)

    # Build BOLD irregular polygonal basalt rock facets (true hand-sculpted rock planes!)
    b = bayer_tile(h, w)
    h_noise = fbm2d(h, w, seed=313 if orient == "land" else 331, octaves=4, scale=24.0)
    fine_n = fbm2d(h, w, seed=379 if orient == "land" else 397, octaves=3, scale=8.0)

    # Deterministic irregular rock crag seed points (Voronoi-like ridge shading!)
    rng = np.random.default_rng(601 if orient == "land" else 617)
    n_facets = 26 if orient == "land" else 28
    fx_pts = rng.uniform(x_start - 4, w + 8, n_facets)
    fy_pts = rng.uniform(water_y - (74 if orient == "land" else 112), water_y + 4, n_facets)
    # Assign each rock facet an asymmetric slope normal (left-lit cool vs deep shadow right!)
    f_tone = rng.uniform(0.0, 1.0, n_facets)
    f_tilt = rng.uniform(-0.85, 0.85, n_facets)

    # Pre-rasterize irregular faceted cliff interior cleanly
    cliff_mask = rgba[:, :, 3] > 127
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    # Slightly stretch horizontally? No — basalt columns stretch slightly vertically!
    best_d = np.full((h, w), 1e9, dtype=np.float32)
    sec_d = np.full((h, w), 1e9, dtype=np.float32)
    best_i = np.zeros((h, w), dtype=np.int32)
    # Anisotropic rock coordinate warp so facets look angular & natural
    wx = xx + (h_noise - 0.5) * 14.0
    wy = (yy + (fine_n - 0.5) * 9.0) * 1.18
    for i in range(n_facets):
        dx = wx - fx_pts[i]
        dy = wy - (fy_pts[i] * 1.18)
        d = np.sqrt(dx * dx + dy * dy)
        closer = d < best_d
        sec_d = np.where(closer, best_d, np.minimum(sec_d, d))
        best_i = np.where(closer, i, best_i)
        best_d = np.where(closer, d, best_d)

    ridge_gap = sec_d - best_d
    # Shade inside cliff mask
    ys_m, xs_m = np.where(cliff_mask & (xx >= x_start))
    for y, x in zip(ys_m, xs_m):
        fi = int(best_i[y, x])
        yt = int(top_y[x])
        depth = y - yt
        dist_face = x - x_start
        # Facet lit plane direction: left side of each rock plane catches cool moonlight!
        dx_f = x - fx_pts[fi]
        dy_f = y - fy_pts[fi]
        plane_light = (
            0.34
            + (0.28 if (dx_f + dy_f * f_tilt[fi]) < -2.0 else -0.14)
            + (f_tone[fi] - 0.5) * 0.36
            + (fine_n[y, x] - 0.5) * 0.24
        )
        # Cool moonlight rim along cliff outer left face
        if dist_face < 11:
            plane_light += (1.0 - dist_face / 11.0) * 0.28
        # Under-lip shadow beneath snow overhang
        if depth < 7:
            plane_light -= (7 - depth) * 0.08
        # Crisp dark fissure crevices where angular basalt plates meet!
        if ridge_gap[y, x] < 1.35:
            plane_light = -0.25
        elif ridge_gap[y, x] < 2.6 and (dx_f + dy_f * f_tilt[fi]) < 0.0:
            # Crisp thin highlight bevel along sunlit upper/left edge of the fracture!
            plane_light += 0.28
        # Wet darkened splash zone near waterline
        if y >= water_y - 7:
            plane_light -= (y - (water_y - 7)) * 0.075

        val = plane_light + (b[y, x] - 0.5) * 0.14
        if val < 0.08:
            col = ROCK_VOID
        elif val < 0.28:
            col = ROCK_DARK
        elif val < 0.49:
            col = ROCK_MID
        elif val < 0.72:
            col = ROCK_LIGHT
        else:
            col = ROCK_RIM
        rgba[y, x] = (*col, 255)

    # Extra crisp cool moonlight edge highlight on plunging outer rock face
    for y in range(max(0, water_y - (66 if orient == "land" else 108)), water_y - 5):
        row_xs = np.where(rgba[y, x_start:w, 3] > 127)[0]
        if row_xs.size > 0:
            ex = x_start + int(row_xs[0])
            set_px(rgba, ex, y, (*ROCK_RIM, 255))
            if ex + 1 < w and rgba[y, ex + 1, 3] > 127 and (y % 2 == 0):
                set_px(rgba, ex + 1, y, (*ROCK_LIGHT, 255))

    # Organic nestled snowdrifts resting on rocky cliff shelves (with stone lips underneath!)
    if orient == "land":
        shelves = [(342, 180, 17, 4), (376, 188, 22, 4), (424, 178, 24, 5), (470, 185, 28, 5)]
    else:
        shelves = [(148, 315, 19, 4), (182, 329, 25, 5), (218, 314, 22, 4), (248, 339, 27, 5)]
    for lx, ly, lw, max_t in shelves:
        for dx in range(lw):
            t = dx / max(1, lw - 1)
            curve = math.sin(t * math.pi)
            wave_y = int(round(math.sin(t * math.pi * 2.1) * 1.4))
            thick = max(1, int(round(curve * max_t)))
            xx = lx + dx
            if not (0 <= xx < w):
                continue
            # Dark stone under-shadow lip directly beneath the pocket
            sy_bot = ly + wave_y + thick
            if 0 <= sy_bot < h and rgba[sy_bot, xx, 3] > 127:
                rgba[sy_bot, xx] = (*ROCK_VOID, 255)
            if 0 <= sy_bot + 1 < h and rgba[sy_bot + 1, xx, 3] > 127 and curve > 0.35:
                rgba[sy_bot + 1, xx] = (*ROCK_DARK, 255)
            for dy in range(thick):
                yy = ly + wave_y + dy
                if 0 <= yy < h and rgba[yy, xx, 3] > 127:
                    if dy == 0:
                        col = SNOW_CREST if t < 0.72 else SNOW_LIGHT
                    elif dy == thick - 1:
                        col = SNOW_SHADOW
                    else:
                        col = SNOW_LIGHT if b[yy, xx] > 0.35 else SNOW_MID
                    rgba[yy, xx] = (*col, 255)

    # Recessed carved stone cliff stair path leading down the left face (not a floating ladder!)
    for i in range(len(stair_pts) - 1):
        x0, y0 = stair_pts[i]
        x1, y1 = stair_pts[i + 1]
        steps = max(3, abs(y1 - y0) // 3)
        for s in range(steps):
            u = s / steps
            sx = int(round(x0 + (x1 - x0) * u))
            sy = int(round(y0 + (y1 - y0) * u))
            # Dark stone cutout backing behind step so it reads carved INTO the cliff
            fill_rect(rgba, sx - 2, sy - 2, 9, 5, (*ROCK_VOID, 255))
            # Solid tread stone
            step_w = 5 + (s % 2)
            fill_rect(rgba, sx - 1, sy, step_w, 2, (*ROCK_LIGHT, 255))
            fill_rect(rgba, sx - 1, sy + 2, step_w, 1, (*ROCK_DARK, 255))
            # Snow dusting on left corner of tread
            fill_rect(rgba, sx - 1, sy, max(2, step_w - 2), 1, (*SNOW_LIGHT, 255))
            # Occasional rustic cliffside handrail post every 3rd step
            if s % 3 == 0:
                draw_line(rgba, sx - 2, sy - 5, sx - 2, sy + 1, (*WOOD_DARK, 255))
                set_px(rgba, sx - 2, sy - 5, (*SNOW_LIGHT, 255))

    # Overhanging sculpted wind-swept snowdrifts crowning the entire plateau!
    drift_noise = fbm1d(w, seed=401 if orient == "land" else 421, octaves=3, base_freq=14.0)
    for x in range(x_start + 8, w):
        yt = int(top_y[x])
        if yt >= water_y - 12:
            continue
        if orient == "land":
            edge_t = clamp01((x - (x_start + 8)) / 24.0)
            on_pad = (352 <= x <= 386) or (394 <= x <= 450)
        else:
            edge_t = clamp01((x - (x_start + 8)) / 20.0)
            on_pad = (162 <= x <= 194) or (202 <= x <= 258)
        cap_h = int(round((3.0 if on_pad else 5.0 + 4.5 * drift_noise[x]) * (0.42 + 0.58 * edge_t)))
        overhang = 2 if (x % 9 < 5 and not on_pad) else 1
        for dy in range(-2, cap_h + overhang):
            yy = yt + dy
            if yy < 0 or yy >= h:
                continue
            if dy < 0:
                if not on_pad and ((x // 5 + dy) % 2 == 0) and drift_noise[x] > 0.45:
                    rgba[yy, x] = (*SNOW_CREST, 255)
                continue
            if dy <= 1:
                col = SNOW_CREST if (drift_noise[x] > 0.35 or dy == 0) else SNOW_LIGHT
            elif dy <= cap_h - 2:
                col = SNOW_LIGHT if b[yy, x] > 0.25 else SNOW_MID
            elif dy <= cap_h - 1:
                col = SNOW_MID if b[yy, x] > 0.45 else SNOW_SHADOW
            else:
                col = SNOW_SHADOW
            rgba[yy, x] = (*col, 255)

    return top_y, stair_pts


def _draw_sea_stack(rgba: np.ndarray, cx: int, water_y: int, width: int, height: int, seed: int, lean: int = 0) -> None:
    """Draw a jagged leaning basalt sea stack spire rising from cold arctic ocean."""
    hw = width // 2
    n = fbm1d(width + 4, seed=seed * 59 + 11, octaves=3, base_freq=5.5)
    b = bayer_tile(rgba.shape[0], rgba.shape[1])
    for dx in range(-hw, hw + 1):
        u = (dx + hw) / max(1, width)
        # Sharp craggy asymmetric peak profile (not a flat tombstone!)
        peak_u = 0.42 if lean < 0 else 0.58
        tri = max(0.0, 1.0 - abs(u - peak_u) / max(peak_u, 1.0 - peak_u))
        arch = (tri ** 0.78) * (0.78 + 0.42 * n[dx + hw])
        sh = int(round(height * arch))
        if sh <= 0:
            continue
        x_base = cx + dx
        for y in range(max(0, water_y - sh), min(rgba.shape[0], water_y + 2)):
            t_v = (y - (water_y - sh)) / max(1, sh)
            x = int(round(x_base + lean * (1.0 - t_v)))
            if x < 0 or x >= rgba.shape[1]:
                continue
            if y == water_y - sh and u < peak_u + 0.18:
                col = SNOW_LIGHT if sh > 15 else ROCK_RIM
            elif u < peak_u - 0.08:
                col = ROCK_RIM if (dx <= -hw + 1 or b[y, x] > 0.58) else ROCK_LIGHT
            elif u < peak_u + 0.16:
                col = ROCK_MID if t_v < 0.72 else ROCK_DARK
            else:
                col = ROCK_DARK if t_v < 0.62 else ROCK_VOID
            if y >= water_y - 3:
                col = ROCK_VOID if u > 0.42 else ROCK_DARK
            rgba[y, x] = (*col, 255)


def _draw_shoreline_foam(rgba: np.ndarray, w: int, h: int, water_y: int, orient: str) -> None:
    """Paint crisp pixelated frothy shore foam curling organically around rock waterlines."""
    band = rgba[max(0, water_y - 2):min(h, water_y + 2), :, 3] > 127
    solid_x = np.any(band, axis=0)
    xs = np.where(solid_x)[0]
    if xs.size == 0:
        return
    rng = np.random.default_rng(733 if orient == "land" else 743)
    for x in range(max(0, int(xs[0]) - 22), min(w, int(xs[-1]) + 1)):
        near_left = any(0 <= x + d < w and solid_x[x + d] for d in range(-1, 5))
        near_right = any(0 <= x + d < w and solid_x[x + d] for d in range(-4, 2))
        on_rock = solid_x[x]
        if on_rock:
            if rng.random() < 0.82:
                fy = water_y + int(rng.integers(0, 2))
                set_px(rgba, x, fy, (*FOAM_HI, 255))
                if rng.random() < 0.66:
                    set_px(rgba, x, fy + 1, (*FOAM_MID, 255))
            if rng.random() < 0.38:
                set_px(rgba, x, water_y - 1, (*FOAM_MID, 255))
            if not (x > 0 and solid_x[x - 1]) and rng.random() < 0.88:
                for step in range(1, 6):
                    col = FOAM_HI if step <= 2 else (FOAM_MID if step <= 4 else FOAM_DIM)
                    set_px(rgba, x - step, water_y + (step // 2), (*col, 255))
        elif near_left or near_right:
            wave = math.sin(x * 0.48) * 1.2
            fy = int(round(water_y + 1 + abs(wave)))
            foam_c = FOAM_HI if rng.random() < 0.58 else FOAM_MID
            set_px(rgba, x, fy, (*foam_c, 255))
            if rng.random() < 0.48:
                set_px(rgba, x, fy + 1, (*FOAM_DIM, 255))
        else:
            dist = abs(x - int(xs[0]))
            if dist < 22 and rng.random() < (1.0 - dist / 22.0) * 0.44:
                fy = water_y + 1 + int(rng.integers(0, 4))
                set_px(rgba, x, fy, (*(FOAM_MID if rng.random() < 0.5 else FOAM_DIM), 255))


def _draw_lighthouse(
    rgba: np.ndarray,
    cx: int,
    base_y: int,
    shaft_h: int,
    base_hw: float,
    top_hw: float,
) -> tuple[int, int]:
    """Draw iconic weathered Nordic white & muted crimson-rust cliffside lighthouse."""
    h, w = rgba.shape[:2]
    b = bayer_tile(h, w)

    # 1) Sturdy sloped stone plinth foundation
    plinth_h = 8
    plinth_top = base_y - plinth_h
    for y in range(plinth_top, base_y + 2):
        u = (y - plinth_top) / max(1, plinth_h)
        hw = int(round(base_hw + 1.0 + u * 2.5))
        for x in range(cx - hw, cx + hw + 1):
            nx = (x - cx) / max(1.0, hw)
            mortar = (y % 4 == 0) or ((x + (y // 4) * 3) % 6 == 0)
            if mortar:
                col = ROCK_DARK
            elif nx < -0.45:
                col = ROCK_RIM
            elif nx < -0.1:
                col = ROCK_LIGHT
            elif nx < 0.45:
                col = ROCK_MID
            else:
                col = ROCK_DARK
            set_px(rgba, x, y, (*col, 255))
    for x in range(cx - int(base_hw) - 1, cx + int(base_hw) + 2):
        if x - cx < 2 or ((x + 1) % 3 != 0):
            set_px(rgba, x, plinth_top, (*(SNOW_LIGHT if x < cx else SNOW_MID), 255))

    # 2) Tapered cylindrical painted masonry tower
    shaft_top = plinth_top - shaft_h

    def is_crimson(f: float) -> bool:
        return (0.10 <= f < 0.28) or (0.50 <= f < 0.74)

    white_ramps = [LH_W_DEEP, LH_W_SHAD, LH_W_MID, LH_W_LIT, LH_W_HI]
    red_ramps = [LH_R_DEEP, LH_R_SHAD, LH_R_MID, LH_R_LIT, LH_R_HI]

    for y in range(shaft_top, plinth_top):
        f = (y - shaft_top) / max(1, shaft_h)
        hw = top_hw + (base_hw - top_hw) * (f ** 0.94)
        ihw = int(round(hw))
        ramp = red_ramps if is_crimson(f) else white_ramps
        for x in range(cx - ihw, cx + ihw + 1):
            nx = (x - cx) / max(1.0, hw)
            light = 0.72 - 0.56 * ((nx + 0.52) * 0.75) ** 2 - 0.42 * max(0.0, nx)
            if nx < -0.78:
                light += 0.22
            if (y % 6 == 0) and (0.12 < abs(nx) < 0.85) and ((x + y) % 5 == 0):
                light -= 0.14
            if y - shaft_top < 4:
                light -= (4 - (y - shaft_top)) * 0.11
            scaled = clamp01(light) * 4.0
            idx = int(min(4, max(0, math.floor(scaled) + (1 if (scaled - math.floor(scaled)) > b[y, x] else 0))))
            col = ramp[idx]
            # Subtle warm cottage-lantern bounce kissing lower-right stone face!
            if f > 0.76 and nx > 0.52 and b[y, x] > 0.42:
                col = tuple(int(np.clip(col[c] * 0.78 + WARM_EDGE[c] * 0.22, 0, 255)) for c in range(3))
            set_px(rgba, x, y, (*col, 255))

    # 3) Tiny tower doorway & vertical slit porthole windows
    door_x, door_y = cx - 3, plinth_top - 10
    fill_rect(rgba, door_x - 1, door_y, 5, 10, (*IRON_DARK, 255))
    fill_rect(rgba, door_x, door_y + 1, 3, 9, (*WOOD_DARK, 255))
    set_px(rgba, door_x + 1, door_y - 1, (*IRON_DARK, 255))
    set_px(rgba, door_x + 1, door_y + 3, (*WARM_EDGE, 255))

    w1_y = shaft_top + int(shaft_h * 0.36)
    fill_rect(rgba, cx - 2, w1_y, 3, 5, (*IRON_DARK, 255))
    fill_rect(rgba, cx - 1, w1_y + 1, 1, 3, (*WARM_MID, 255))
    set_px(rgba, cx - 1, w1_y + 2, (*WARM_CORE, 255))

    w2_y = shaft_top + int(shaft_h * 0.62)
    fill_rect(rgba, cx - 3, w2_y, 3, 4, (*IRON_DARK, 255))
    fill_rect(rgba, cx - 2, w2_y + 1, 1, 2, (*IRON_MID, 255))

    # 4) Flared corbeled stone cornice beneath gallery deck
    corn_h = 5
    corn_top = shaft_top - corn_h
    for dy in range(corn_h):
        y = corn_top + dy
        extra = int(round((corn_h - dy) * 0.85))
        hw = int(round(top_hw)) + extra
        for x in range(cx - hw, cx + hw + 1):
            nx = (x - cx) / max(1.0, hw)
            if dy == 0:
                col = IRON_RIM if nx < 0 else IRON_MID
            elif dy == corn_h - 1:
                col = LH_W_SHAD if nx < 0 else LH_W_DEEP
            elif (x % 3 == 0) and dy >= 2:
                col = ROCK_DARK
            else:
                col = LH_W_LIT if nx < -0.3 else (LH_W_MID if nx < 0.25 else LH_W_SHAD)
            set_px(rgba, x, y, (*col, 255))

    # 5) Iron gallery deck + railing posts + snow flecks
    deck_hw = int(round(top_hw)) + 4
    deck_y = corn_top - 1
    fill_rect(rgba, cx - deck_hw, deck_y, deck_hw * 2 + 1, 2, (*IRON_DARK, 255))
    draw_line(rgba, cx - deck_hw, deck_y, cx + 1, deck_y, (*IRON_RIM, 255))
    rail_y = deck_y - 5
    draw_line(rgba, cx - deck_hw, rail_y, cx + deck_hw, rail_y, (*IRON_MID, 255))
    draw_line(rgba, cx - deck_hw, rail_y + 2, cx + deck_hw, rail_y + 2, (*IRON_DARK, 255))
    for rx in range(cx - deck_hw, cx + deck_hw + 1, 3):
        draw_line(rgba, rx, rail_y, rx, deck_y, (*IRON_DARK, 255))
    for rx in range(cx - deck_hw, cx + 1, 2):
        set_px(rgba, rx, rail_y - 1, (*SNOW_LIGHT, 255))

    # 6) Glowing lantern room / cupola (warm core, NO huge static beam baked in!)
    cup_hw = int(round(top_hw)) - 1
    cup_h = 13
    cup_bot = deck_y - 1
    cup_top = cup_bot - cup_h
    beam_cx = cx
    beam_cy = cup_top + cup_h // 2

    fill_rect(rgba, cx - cup_hw, cup_bot - 2, cup_hw * 2 + 1, 3, (*LH_R_SHAD, 255))
    draw_line(rgba, cx - cup_hw, cup_bot - 2, cx, cup_bot - 2, (*LH_R_LIT, 255))

    glass_top = cup_top + 1
    glass_bot = cup_bot - 2
    for y in range(glass_top, glass_bot):
        for x in range(cx - cup_hw + 1, cx + cup_hw):
            d = math.hypot((x - beam_cx) / max(1.0, cup_hw - 1), (y - beam_cy) / max(1.0, cup_h * 0.45))
            if d < 0.36:
                col = WARM_HOT
            elif d < 0.70:
                col = WARM_CORE
            elif d < 0.96:
                col = WARM_MID
            else:
                col = WARM_EDGE
            set_px(rgba, x, y, (*col, 255))

    for mx in (cx - cup_hw, cx - cup_hw // 2, cx + cup_hw // 2, cx + cup_hw):
        draw_line(rgba, mx, glass_top, mx, glass_bot, (*IRON_DARK, 255))
    draw_line(rgba, cx - cup_hw + 1, glass_top, cx + cup_hw - 1, glass_top, (*IRON_MID, 255))
    set_px(rgba, cx - cup_hw + 1, glass_top + 1, (*WARM_HOT, 255))

    # 7) Curved iron dome roof + snow cap + lightning rod spire
    dome_h = 9
    dome_top = cup_top - dome_h
    for dy in range(dome_h):
        y = dome_top + dy
        u = dy / max(1, dome_h - 1)
        dhw = int(round((cup_hw + 1.5) * math.sin(u * math.pi * 0.5) ** 0.72))
        if dy == dome_h - 1:
            dhw = cup_hw + 2
        for x in range(cx - dhw, cx + dhw + 1):
            nx = (x - cx) / max(1.0, dhw)
            if nx < -0.35:
                col = IRON_RIM if dy < dome_h - 2 else LH_R_LIT
            elif nx < 0.35:
                col = IRON_MID if dy < dome_h - 2 else LH_R_MID
            else:
                col = IRON_DARK if dy < dome_h - 2 else LH_R_DEEP
            if nx < -0.15 and 1 <= dy <= dome_h - 3 and b[y, x] > 0.35:
                col = SNOW_LIGHT if dy < 4 else SNOW_MID
            set_px(rgba, x, y, (*col, 255))

    fill_circle(rgba, cx, dome_top - 1, 2, (*LH_R_MID, 255))
    set_px(rgba, cx - 1, dome_top - 2, (*LH_R_HI, 255))
    draw_line(rgba, cx, dome_top - 10, cx, dome_top - 2, (*IRON_RIM, 255))
    set_px(rgba, cx, dome_top - 10, (*SNOW_CREST, 255))

    return beam_cx, beam_cy


def _draw_keepers_cottage(
    rgba: np.ndarray,
    x0: int,
    base_y: int,
    cw: int,
    wall_h: int,
    roof_h: int,
) -> tuple[tuple[int, int], list[list[int]]]:
    """Draw cozy weathered stone keeper's cottage tucked beside the tower."""
    h, w = rgba.shape[:2]
    b = bayer_tile(h, w)
    wall_top = base_y - wall_h
    ridge_x = x0 + cw // 2
    ridge_y = wall_top - roof_h

    fill_rect(rgba, x0 - 1, base_y - 2, cw + 2, 4, (*ROCK_DARK, 255))
    for x in range(x0 - 1, x0 + cw + 1):
        if x % 4 != 0:
            set_px(rgba, x, base_y + 1, (*(SNOW_MID if x < ridge_x else SNOW_SHADOW), 255))

    for y in range(wall_top, base_y):
        for x in range(x0, x0 + cw):
            row = (y - wall_top) // 4
            offset = (row % 2) * 3
            mortar = ((y - wall_top) % 4 == 0) or ((x + offset) % 6 == 0)
            is_edge = x < x0 + 2 or x >= x0 + cw - 2
            shade = (x - x0) / max(1, cw - 1)
            if mortar:
                col = ROCK_VOID
            elif is_edge:
                col = ROCK_LIGHT if shade < 0.5 else ROCK_DARK
            else:
                hash_v = ((x * 73 + y * 151) & 15) / 15.0
                if shade < 0.35:
                    col = ROCK_LIGHT if hash_v > 0.35 else ROCK_MID
                elif shade < 0.72:
                    col = ROCK_MID if hash_v > 0.4 else ROCK_DARK
                else:
                    col = ROCK_DARK
            set_px(rgba, x, y, (*col, 255))

    fill_rect(rgba, x0, wall_top, cw, 2, (*ROCK_VOID, 255))

    overhang = 4
    poly_roof = [
        (x0 - overhang, wall_top + 2),
        (ridge_x, ridge_y),
        (x0 + cw + overhang - 1, wall_top + 2),
    ]
    fill_polygon(rgba, poly_roof, (*IRON_DARK, 255))
    # Subtle gable attic vent / tiny timber framing triangle on front gable
    draw_line(rgba, x0 - overhang, wall_top + 2, x0 + cw + overhang - 1, wall_top + 2, (*WOOD_DARK, 255))
    fill_rect(rgba, ridge_x - 2, ridge_y + 6, 4, 4, (*WOOD_DARK, 255))
    fill_rect(rgba, ridge_x - 1, ridge_y + 7, 2, 2, (*WARM_EDGE, 255))

    for x in range(x0 - overhang, x0 + cw + overhang):
        if x <= ridge_x:
            u = (x - (x0 - overhang)) / max(1, ridge_x - (x0 - overhang))
            ry = int(round((wall_top + 1) * (1.0 - u) + ridge_y * u))
            slope_lit = True
        else:
            u = (x - ridge_x) / max(1, (x0 + cw + overhang - 1) - ridge_x)
            ry = int(round(ridge_y * (1.0 - u) + (wall_top + 1) * u))
            slope_lit = False
        snow_thick = 4 if slope_lit else 3
        for dy in range(-1, snow_thick):
            yy = ry + dy
            if yy < 0 or yy >= h:
                continue
            if dy <= 0:
                col = SNOW_CREST if slope_lit else SNOW_LIGHT
            elif dy == 1:
                col = SNOW_LIGHT if (slope_lit or b[yy, x] > 0.45) else SNOW_MID
            else:
                col = SNOW_MID if slope_lit else SNOW_SHADOW
            set_px(rgba, x, yy, (*col, 255))

    for ix in range(x0 - overhang + 2, x0 + cw + overhang - 2, 5):
        ilen = 2 if (ix % 10 < 5) else 3
        for dy in range(ilen):
            set_px(rgba, ix, wall_top + 3 + dy, (*(SNOW_CREST if dy == 0 else SNOW_MID), 255))

    ch_x = ridge_x + max(6, cw // 5)
    ch_w = 6
    ch_top = ridge_y - 3
    ch_bot = ridge_y + 12
    fill_rect(rgba, ch_x, ch_top, ch_w, ch_bot - ch_top, (*ROCK_MID, 255))
    fill_rect(rgba, ch_x, ch_top, 2, ch_bot - ch_top, (*ROCK_LIGHT, 255))
    fill_rect(rgba, ch_x + ch_w - 2, ch_top, 2, ch_bot - ch_top, (*ROCK_DARK, 255))
    fill_rect(rgba, ch_x - 1, ch_top - 1, ch_w + 2, 2, (*IRON_DARK, 255))
    draw_line(rgba, ch_x - 1, ch_top - 2, ch_x + ch_w - 2, ch_top - 2, (*SNOW_LIGHT, 255))
    chimney_anchor = (ch_x + ch_w // 2, ch_top - 2)

    door_w, door_h = 7, min(11, wall_h - 6)
    door_x = x0 + 6
    door_y = base_y - door_h - 1
    fill_rect(rgba, door_x - 1, door_y - 1, door_w + 2, door_h + 2, (*WOOD_DARK, 255))
    fill_rect(rgba, door_x, door_y, door_w, door_h, (*LH_R_SHAD, 255))
    fill_rect(rgba, door_x + 1, door_y + 1, door_w - 2, door_h - 2, (*LH_R_MID, 255))
    set_px(rgba, door_x + door_w - 2, door_y + door_h // 2 + 1, (*WARM_CORE, 255))
    fill_rect(rgba, door_x - 2, door_y - 3, door_w + 4, 2, (*WOOD_DARK, 255))
    draw_line(rgba, door_x - 2, door_y - 4, door_x + door_w + 1, door_y - 4, (*SNOW_LIGHT, 255))
    set_px(rgba, door_x + door_w + 2, door_y + 2, (*IRON_DARK, 255))
    set_px(rgba, door_x + door_w + 2, door_y + 3, (*WARM_CORE, 255))
    set_px(rgba, door_x + door_w + 2, door_y + 4, (*WARM_MID, 255))

    win_w, win_h = 7, 7
    wy = base_y - 12
    w1_x = x0 + cw // 2 - 2
    w2_x = x0 + cw - 12
    windows = [
        [w1_x, wy, win_w, win_h],
        [w2_x, wy, win_w, win_h],
    ]
    for wx, wyy, ww, wh in windows:
        draw_window(
            rgba,
            wx,
            wyy,
            ww,
            wh,
            frame_rgb=WOOD_DARK,
            glow_rgb=WARM_MID,
            core_rgb=WARM_CORE,
            mullion_cols=2,
            mullion_rows=2,
            curtain_rgb=LH_R_SHAD,
        )
        draw_line(rgba, wx - 1, wyy + wh, wx + ww - 2, wyy + wh, (*SNOW_LIGHT, 255))

    fx = x0 + cw
    for dy in range(4):
        row_w = 5 if dy < 3 else 3
        for dx in range(row_w):
            set_px(rgba, fx + dx, base_y - dy - 1, (*(WOOD_LIGHT if (dx + dy) % 2 == 0 else WOOD_DARK), 255))
    draw_line(rgba, fx, base_y - 5, fx + 4, base_y - 5, (*SNOW_LIGHT, 255))

    return chimney_anchor, windows


def _draw_cliff_fence(rgba: np.ndarray, top_y: np.ndarray, x0: int, x1: int, step: int = 7) -> None:
    """Tiny weathered Nordic wooden post-and-rail cliffside fence."""
    prev = None
    for x in range(x0, x1 + 1, step):
        gy = int(top_y[min(len(top_y) - 1, max(0, x))])
        post_h = 7
        tilt = 1 if (x // step) % 3 == 1 else 0
        draw_line(rgba, x, gy, x + tilt, gy - post_h, (*WOOD_DARK, 255))
        set_px(rgba, x + tilt, gy - post_h, (*WOOD_LIGHT, 255))
        set_px(rgba, x + tilt, gy - post_h - 1, (*SNOW_LIGHT, 255))
        top_pt = (x + tilt, gy - post_h + 1)
        mid_pt = (x + tilt // 2, gy - 3)
        if prev is not None:
            draw_line(rgba, prev[0][0], prev[0][1], top_pt[0], top_pt[1], (*WOOD_MID, 255))
            draw_line(rgba, prev[1][0], prev[1][1], mid_pt[0], mid_pt[1], (*WOOD_DARK, 255))
        prev = (top_pt, mid_pt)


def _draw_ice_floes(
    rgba: np.ndarray,
    water_mask: np.ndarray,
    water_y: int,
    orient: str,
) -> list[list[int]]:
    """Draw crisp angular fractured arctic sea-ice slabs (NOT smooth ovals!) and brash chunks."""
    h, w = rgba.shape[:2]
    b = bayer_tile(h, w)
    if orient == "land":
        # (cx, cy, half_w, half_h, thick, seed, has_brash)
        specs = [
            (58, 227, 21, 2, 1, 11, True),
            (142, 231, 24, 2, 1, 13, False),
            (222, 228, 17, 2, 1, 17, False),
            (46, 245, 29, 3, 2, 19, True),
            (176, 248, 32, 3, 2, 23, True),
            (256, 243, 18, 2, 2, 29, False),
            (108, 267, 38, 4, 3, 31, True),
            (236, 269, 26, 4, 3, 37, True),
            (378, 255, 24, 3, 2, 41, False),
            (454, 267, 34, 4, 3, 43, True),
        ]
    else:
        specs = [
            (42, 395, 20, 2, 1, 51, True),
            (118, 404, 17, 2, 1, 53, False),
            (36, 422, 28, 3, 2, 59, True),
            (142, 429, 22, 3, 2, 61, False),
            (86, 452, 31, 4, 3, 67, True),
            (226, 444, 24, 3, 2, 71, False),
            (182, 476, 35, 4, 3, 73, True),
            (104, 494, 26, 3, 3, 79, False),
        ]

    bboxes: list[list[int]] = []
    for cx, cy, hw, hh, thick, seed, has_brash in specs:
        rng = np.random.default_rng(seed)
        # Fractured irregular polygon flattened in perspective (6-8 angular vertices!)
        n_verts = int(rng.integers(6, 9))
        pts = []
        for k in range(n_verts):
            ang = (k / n_verts) * math.tau + float(rng.uniform(-0.22, 0.22))
            rad = float(rng.uniform(0.76, 1.12))
            px = int(round(cx + math.cos(ang) * hw * rad))
            py = int(round(max(water_y + 2, cy + math.sin(ang) * hh * rad)))
            pts.append((px, py))

        # Rasterize top face onto temporary mask to get crisp vertical slab side & rim!
        tmp = new_rgba(w, h, (0, 0, 0, 0))
        fill_polygon(tmp, pts, (255, 255, 255, 255))
        ys, xs = np.where(tmp[:, :, 3] > 127)
        if xs.size == 0:
            continue
        x_min, x_max = int(xs.min()), int(xs.max())
        y_min, y_max = int(ys.min()), int(ys.max())

        # Draw vertical thickness edge + dark submerged rim along bottom-most pixel of every column
        for x in range(x_min, x_max + 1):
            col_ys = np.where(tmp[:, x, 3] > 127)[0]
            if col_ys.size == 0:
                continue
            yb = int(col_ys.max())
            for dy in range(1, thick + 1):
                yy = yb + dy
                if 0 <= yy < h:
                    scol = ICE_SIDE if (dy == 1 or rng.random() > 0.35) else ICE_UNDER
                    set_px(rgba, x, yy, (*scol, 255))
                    water_mask[yy, x] = 0
            if yb + thick + 1 < h:
                set_px(rgba, x, yb + thick + 1, (*ICE_UNDER, 255))
                water_mask[yb + thick + 1, x] = 0

        # Draw crisp faceted icy top surface
        for y, x in zip(ys, xs):
            is_top_rim = (y == 0) or (tmp[y - 1, x, 3] < 128)
            is_bot_rim = (y + 1 >= h) or (tmp[y + 1, x, 3] < 128)
            is_left_rim = (x == 0) or (tmp[y, x - 1, 3] < 128)
            if is_top_rim or is_left_rim:
                col = ICE_RIM
            elif is_bot_rim and thick >= 2:
                col = ICE_LIT
            else:
                # Subtle angular ice-plate ridge shading
                col = ICE_LIT if ((x + y * 3) // 7 % 2 == 0 and b[y, x] > 0.28) else ICE_TOP
            rgba[y, x] = (*col, 255)
            water_mask[y, x] = 0

        # Occasional tiny broken brash ice shard drifting right next to main floe
        if has_brash:
            bx = x_max + int(rng.integers(4, 9))
            by = int(round((y_min + y_max) / 2)) + int(rng.integers(-1, 2))
            bw = int(rng.integers(4, 8))
            bh = max(1, thick - 1)
            if bx + bw < w and by > water_y + 1 and by + bh + 1 < h:
                fill_rect(rgba, bx, by, bw, bh, (*ICE_LIT, 255))
                draw_line(rgba, bx, by, bx + bw - 2, by, (*ICE_RIM, 255))
                fill_rect(rgba, bx, by + bh, bw, 1, (*ICE_SIDE, 255))
                water_mask[by:by + bh + 1, bx:bx + bw] = 0

        bboxes.append([int(x_min), int(y_min), int(x_max - x_min + 1), int(min(h - 1, y_max + thick + 1) - y_min + 1)])

    return bboxes


def _draw_foreground(w: int, h: int, orient: str) -> np.ndarray:
    """Subtle dark near-rock + snow-tuft silhouette at bottom corner(s) for frame depth."""
    fg = new_rgba(w, h, (0, 0, 0, 0))
    if orient == "land":
        pts_l = [
            (0, h - 1),
            (0, h - 25),
            (18, h - 21),
            (31, h - 12),
            (46, h - 9),
            (61, h - 3),
            (72, h - 1),
        ]
        fill_polygon(fg, pts_l, (*ROCK_VOID, 255))
        ridge_l = [(0, h - 25), (18, h - 21), (31, h - 12), (46, h - 9), (61, h - 3)]
        for i in range(len(ridge_l) - 1):
            draw_line(fg, ridge_l[i][0], ridge_l[i][1], ridge_l[i + 1][0], ridge_l[i + 1][1], (*SNOW_SHADOW, 255))
            draw_line(fg, ridge_l[i][0], ridge_l[i][1] + 1, ridge_l[i + 1][0], ridge_l[i + 1][1] + 1, (*ROCK_DARK, 255))
        pts_r = [(w - 1, h - 1), (w - 1, h - 13), (w - 22, h - 7), (w - 38, h - 1)]
        fill_polygon(fg, pts_r, (*ROCK_VOID, 255))
        draw_line(fg, w - 38, h - 1, w - 22, h - 7, (*ROCK_DARK, 255))
        draw_line(fg, w - 22, h - 7, w - 1, h - 13, (*SNOW_SHADOW, 255))
    else:
        pts_l = [
            (0, h - 1),
            (0, h - 36),
            (22, h - 29),
            (38, h - 17),
            (56, h - 10),
            (72, h - 1),
        ]
        fill_polygon(fg, pts_l, (*ROCK_VOID, 255))
        ridge_l = [(0, h - 36), (22, h - 29), (38, h - 17), (56, h - 10), (72, h - 1)]
        for i in range(len(ridge_l) - 1):
            draw_line(fg, ridge_l[i][0], ridge_l[i][1], ridge_l[i + 1][0], ridge_l[i + 1][1], (*SNOW_SHADOW, 255))
            draw_line(fg, ridge_l[i][0], ridge_l[i][1] + 1, ridge_l[i + 1][0], ridge_l[i + 1][1] + 1, (*ROCK_DARK, 255))
    return fg


def _draw_static_chimney_smoke(rgb: np.ndarray, origin: tuple[int, int], orient: str) -> np.ndarray:
    """Delicate smooth Bayer-dithered pale blue-grey chimney smoke curl (static PNG only!)."""
    out = rgb.astype(np.float32)
    h, w = out.shape[:2]
    b = bayer_tile(h, w)
    ox, oy = origin
    field = np.zeros((h, w), dtype=np.float32)
    steps = 44 if orient == "land" else 52
    for i in range(steps):
        t = i / max(1, steps - 1)
        px = ox + t * (28.0 if orient == "land" else 24.0) + math.sin(t * 6.8) * (1.8 + 3.2 * t)
        py = oy - 1.5 - t * (30.0 if orient == "land" else 38.0)
        rx = 1.8 + t * 5.8
        ry = 1.5 + t * 3.8
        alpha = (1.0 - t) ** 1.18 * 0.56
        x0, x1 = max(0, int(px - rx - 1)), min(w, int(px + rx + 2))
        y0, y1 = max(0, int(py - ry - 1)), min(h, int(py + ry + 2))
        for y in range(y0, y1):
            for x in range(x0, x1):
                d = ((x - px) / rx) ** 2 + ((y - py) / ry) ** 2
                if d < 1.0:
                    field[y, x] = max(field[y, x], alpha * (1.0 - d) ** 0.85)
    smoke_col = np.array([156, 180, 204], dtype=np.float32)
    m = field > b * 0.72 + 0.06
    out[m] = out[m] * 0.58 + smoke_col * 0.42
    return np.clip(np.round(out), 0, 255).astype(np.uint8)


def _draw_delicate_snow(
    rgb: np.ndarray,
    seed: int,
    count: int,
    water_y: int,
    warm_centers: Sequence[tuple[float, float, float, Sequence[int]]],
) -> np.ndarray:
    """Sprinkle crisp restrained Nordic snowflakes (mostly 1px, rare 2x2/cross sparkles)."""
    out = rgb.copy()
    h, w = out.shape[:2]
    rng = np.random.default_rng(seed)
    for _ in range(count):
        x = int(rng.integers(2, w - 2))
        y = int(rng.integers(2, h - 2))
        roll = float(rng.random())
        # Keep lower dark ocean noticeably calmer so ice & reflections shine
        if y > water_y and rng.random() > 0.45:
            continue
        base_col = np.array([218, 234, 248], dtype=np.float32) if roll < 0.74 else np.array([255, 255, 255], dtype=np.float32)
        if roll < 0.42:
            base_col *= 0.54
        for cx, cy, cr, wcol in warm_centers:
            d = math.hypot(x - cx, y - cy)
            if d < cr:
                mix = (1.0 - d / cr) * 0.78
                base_col = base_col * (1.0 - mix) + np.array(wcol, dtype=np.float32) * mix
        col = tuple(int(np.clip(c, 0, 255)) for c in base_col)
        if roll > 0.96 and y < water_y - 6:
            set_px(out, x, y, col)
            dim = tuple(int(c * 0.58) for c in col)
            for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                set_px(out, x + dx, y + dy, dim)
        elif roll > 0.88:
            fill_rect(out, x, y, 2, 2, col)
        else:
            set_px(out, x, y, col)
    return out


def _apply_warm_snow_spill(
    cliff_rgba: np.ndarray,
    windows: Sequence[Sequence[int]],
    door_pt: tuple[int, int],
) -> None:
    """Subtle warm Bayer-dithered glow spilling from cottage windows onto nearby snow/stone."""
    h, w = cliff_rgba.shape[:2]
    b = bayer_tile(h, w)
    opaque = cliff_rgba[:, :, 3] > 127
    lights = [(wx + ww / 2.0, wy + wh + 3.0, 18.0, 10.5) for wx, wy, ww, wh in windows]
    lights.append((float(door_pt[0]), float(door_pt[1]) + 4.0, 14.0, 9.0))
    for cx, cy, rx, ry in lights:
        x0, x1 = max(0, int(cx - rx)), min(w, int(cx + rx + 1))
        y0, y1 = max(0, int(cy - ry * 0.8)), min(h, int(cy + ry + 1))
        for y in range(y0, y1):
            for x in range(x0, x1):
                if not opaque[y, x]:
                    continue
                d = math.sqrt(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2)
                if d >= 1.0:
                    continue
                intens = (1.0 - d) ** 1.75 * 0.45
                if intens > b[y, x] * 0.62:
                    cur = cliff_rgba[y, x, :3].astype(np.float32)
                    warm = np.array([255.0, 188.0, 96.0], dtype=np.float32)
                    mix = min(0.58, intens * 1.18)
                    cliff_rgba[y, x, :3] = np.clip(np.round(cur * (1.0 - mix) + warm * mix), 0, 255).astype(np.uint8)


def generate_orientation(orient: str) -> dict:
    w, h, out_dir = scene_dirs(SLUG, orient)
    if orient == "land":
        water_y = 216
        aurora_y0, aurora_y1 = 22, 178
        lh_cx, lh_base_y, lh_shaft_h, lh_base_hw, lh_top_hw = 368, 152, 60, 12.0, 8.0
        cot_x0, cot_base_y, cot_w, cot_wall_h, cot_roof_h = 396, 156, 52, 22, 16
        fence_x0, fence_x1 = 336, 354
        pines = [(460, 152, 30, 10, 801), (478, 148, 22, 8, 809)]
        # Sweep gracefully slightly DOWN-left across clear dark sky above distant ridge!
        beam_angle = math.radians(171.5)
        beam_spread = math.radians(5.2)
        beam_len = 290.0
        snow_count = 200
    else:
        water_y = 382
        aurora_y0, aurora_y1 = 44, 294
        lh_cx, lh_base_y, lh_shaft_h, lh_base_hw, lh_top_hw = 176, 278, 82, 13.0, 8.0
        cot_x0, cot_base_y, cot_w, cot_wall_h, cot_roof_h = 204, 283, 52, 23, 17
        fence_x0, fence_x1 = 144, 162
        pines = [(267, 276, 34, 11, 823)]
        beam_angle = math.radians(-168.5)
        beam_spread = math.radians(6.8)
        beam_len = 225.0
        snow_count = 210

    # 1) sky.png (NO aurora baked in)
    sky_rgb, stars, moon_info, y_far, y_mid = _build_sky_and_sea_base(w, h, water_y, orient)

    # 2) water_mask.png (255 strictly over open dark arctic sea water)
    water_mask = np.zeros((h, w), dtype=np.uint8)
    water_mask[water_y + 1:h, :] = 255

    # 3) cliff.png
    cliff_rgba = new_rgba(w, h, (0, 0, 0, 0))
    top_y, _stair_pts = _draw_sculpted_cliff(cliff_rgba, w, h, water_y, orient)

    for pcx, pby, ph, phw, pseed in pines:
        draw_pine_tree(
            cliff_rgba,
            cx=pcx,
            base_y=pby,
            height=ph,
            half_w=phw,
            dark_rgb=PINE_DARK,
            mid_rgb=PINE_MID,
            snow_rgb=SNOW_LIGHT,
            seed=pseed,
            snow_amount=0.72,
            rim_rgb=PINE_RIM,
            rim_side=-1,
            trunk_rgb=WOOD_DARK,
        )

    chimney_pt, windows = _draw_keepers_cottage(cliff_rgba, cot_x0, cot_base_y, cot_w, cot_wall_h, cot_roof_h)
    beam_cx, beam_cy = _draw_lighthouse(cliff_rgba, lh_cx, lh_base_y, lh_shaft_h, lh_base_hw, lh_top_hw)
    _draw_cliff_fence(cliff_rgba, top_y, fence_x0, fence_x1, step=7)
    _apply_warm_snow_spill(cliff_rgba, windows, (cot_x0 + 14, cot_base_y - 10))
    _draw_shoreline_foam(cliff_rgba, w, h, water_y, orient)

    water_mask[cliff_rgba[:, :, 3] > 127] = 0
    ice_floes = _draw_ice_floes(cliff_rgba, water_mask, water_y, orient)

    # 4) fg.png
    fg_rgba = _draw_foreground(w, h, orient)
    water_mask[fg_rgba[:, :, 3] > 127] = 0

    save_layer(sky_rgb, out_dir, "sky")
    save_layer(cliff_rgba, out_dir, "cliff")
    save_layer(water_mask, out_dir, "water_mask")
    save_layer(fg_rgba, out_dir, "fg")

    meta = {
        "scene": SLUG,
        "orient": orient,
        "width": w,
        "height": h,
        "layers": {
            "sky": "sky.png",
            "cliff": "cliff.png",
            "water_mask": "water_mask.png",
            "fg": "fg.png",
        },
        "stars": stars,
        "anchors": {
            "beam_origin": [int(beam_cx), int(beam_cy)],
            "water_y": int(water_y),
            "aurora_y0": int(aurora_y0),
            "aurora_y1": int(aurora_y1),
            "cottage_chimney": [int(chimney_pt[0]), int(chimney_pt[1])],
            "windows": [[int(v) for v in win] for win in windows],
            "ice_floes": ice_floes,
        },
    }
    save_meta(out_dir, meta)

    # 5) Compose STATIC wallpaper export (aurora + sea shimmer + reflections + beam + smoke + snow)
    static_sky, aurora_cols = _paint_aurora_static(
        sky_rgb, y_far, y_mid, water_y, orient, moon_info, aurora_y0, aurora_y1
    )
    # Re-stamp crisp crescent moon cleanly on top
    mx, my, mr = moon_info
    static_sky = draw_moon(
        static_sky,
        cx=mx,
        cy=my,
        r=mr,
        lit_rgb=hex_rgb("#e4eef7"),
        mid_rgb=hex_rgb("#adc3d9"),
        crater_rgb=hex_rgb("#829bb3"),
        shadow_rgb=None,
        crescent_offset=0.52,
        halo_rgb=hex_rgb("#183047"),
        halo_strength=0.0,
    )

    static_rgb = composite_rgba_over_rgb(static_sky, cliff_rgba)

    static_rgb = apply_static_water_reflection(
        static_rgb,
        water_y0=water_y + 1,
        water_y1=h,
        water_mask=water_mask,
        seed=17 if orient == "land" else 29,
        ripple_amp=2.9,
        tint_rgb=hex_rgb("#04111c"),
        refl_strength=0.58,
    )

    # Shimmering muted emerald aurora streaks reflected in open dark arctic sea!
    static_rgb = _draw_aurora_sea_shimmer(static_rgb, aurora_cols, water_mask, water_y, orient)

    # Keep lantern room iron mullions super crisp by placing glow softly outward!
    beam_mask = np.ones((h, w), dtype=np.float32)
    beam_mask[water_y:, :] = 0.0
    yy, xx = np.mgrid[0:h, 0:w]
    cup_clear = ((xx - beam_cx) ** 2 + (yy - beam_cy) ** 2) <= 28
    glow_mask = (~cup_clear).astype(np.float32)
    static_rgb = bayer_radial_glow(
        static_rgb,
        cx=beam_cx,
        cy=beam_cy,
        rx=22.0,
        ry=18.0,
        color=hex_rgb("#ffb347"),
        strength=0.48,
        falloff=2.2,
        mask=glow_mask,
    )
    static_rgb = bayer_beam(
        static_rgb,
        x0=beam_cx - 6.0,
        y0=beam_cy,
        angle_rad=beam_angle,
        half_spread_rad=beam_spread,
        length=beam_len,
        color=hex_rgb("#fff0c2"),
        strength=0.52,
        mask=beam_mask,
    )
    static_rgb = bayer_beam(
        static_rgb,
        x0=beam_cx + 6.0,
        y0=beam_cy,
        angle_rad=math.radians(5.0 if orient == "port" else -8.0),
        half_spread_rad=math.radians(5.2),
        length=64.0,
        color=hex_rgb("#ffb347"),
        strength=0.18,
        mask=beam_mask,
    )

    # Delicate warm vertical shimmer trail on sea water under lighthouse cliff edge
    for y in range(water_y + 4, min(h, water_y + 48)):
        dy = y - water_y
        sx = int(round(beam_cx + math.sin(dy * 0.55) * 3.0))
        for dx in range(-2, 3):
            xx_i = sx + dx
            if 0 <= xx_i < w and water_mask[y, xx_i] > 127 and ((dx + y) % 3 == 0):
                cur = static_rgb[y, xx_i].astype(np.float32)
                wmix = (1.0 - dy / 48.0) * (1.0 - abs(dx) / 3.0) * 0.36
                static_rgb[y, xx_i] = np.clip(
                    np.round(cur + np.array([255, 190, 96], dtype=np.float32) * wmix), 0, 255
                ).astype(np.uint8)

    static_rgb = _draw_static_chimney_smoke(static_rgb, chimney_pt, orient)
    static_rgb = composite_rgba_over_rgb(static_rgb, fg_rgba)

    warm_centers = [
        (float(beam_cx), float(beam_cy), 46.0, hex_rgb("#ffe098")),
        (float(cot_x0 + 26), float(cot_base_y - 10), 34.0, hex_rgb("#ffb347")),
    ]
    static_rgb = _draw_delicate_snow(
        static_rgb,
        seed=1201 if orient == "land" else 1303,
        count=snow_count,
        water_y=water_y,
        warm_centers=warm_centers,
    )

    export_path = export_wallpaper_pair(static_rgb, SLUG, orient)
    print(f"[{SLUG}:{orient}] saved layers to {out_dir} and 5x export to {export_path}")
    return meta


def main() -> None:
    generate_orientation("land")
    generate_orientation("port")


if __name__ == "__main__":
    main()
