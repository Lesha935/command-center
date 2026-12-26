"""Pixel-art wallpaper generator for #1: `cabin_lake` ("Тихая хижина у озера").

Generates layered live-wallpaper assets and static 5x nearest-neighbor exports:
  - D:\\CommandCenter\\web\\live\\pixel\\assets\\cabin_lake\\{land,port}\\{sky,mid,water_mask,fg}.png + meta.json
  - D:\\CommandCenter\\wallpapers\\originals\\pixel_cabin_lake_land.png (2560x1440)
  - D:\\CommandCenter\\wallpapers\\originals\\pixel_cabin_lake_port.png (1440x2560)

Strict aesthetic: pure OLED #000000 upper sky, Bayer 4x4 ordered dithering,
zero blur, zero AA smudges, cool moonlight vs warm timber amber contrast.
"""
from __future__ import annotations

import math
from pathlib import Path
from typing import Sequence

import numpy as np

from pixel_lib import (
    apply_static_water_reflection,
    bayer_gradient_v,
    bayer_radial_glow,
    bayer_tile,
    composite_rgba_over_rgb,
    draw_line,
    draw_moon,
    draw_pine_tree,
    draw_stars,
    draw_window,
    export_wallpaper_pair,
    fbm1d,
    fill_polygon,
    fill_rect,
    hex_rgb,
    new_rgba,
    save_layer,
    save_meta,
    scene_dirs,
    set_px,
)

SLUG = "cabin_lake"


def _smoothstep(t: np.ndarray | float) -> np.ndarray | float:
    c = np.clip(t, 0.0, 1.0)
    return c * c * (3.0 - 2.0 * c)


def _profile_from_peaks(
    w: int,
    peaks: Sequence[tuple[float, float, float, float]],
    base_y: float,
    noise_amp: float,
    seed: int,
) -> np.ndarray:
    """Build an asymmetric, natural alpine ridge heightmap from sculpted peak anchors.

    peaks: list of (x_frac, peak_y, spread_left_frac, spread_right_frac)
    """
    xs = np.linspace(0.0, 1.0, w, dtype=np.float32)
    ridge = np.full(w, base_y, dtype=np.float32)
    for px, py, sl, sr in peaks:
        dx = xs - px
        spread = np.where(dx < 0.0, sl, sr)
        dist = np.abs(dx) / np.maximum(0.01, spread)
        # Concave glacial sweep with craggy upper horn
        slope = np.clip(1.0 - dist, 0.0, 1.0)
        shape = slope ** 1.38
        cand = base_y - (base_y - py) * shape
        ridge = np.minimum(ridge, cand)

    n1 = (fbm1d(w, seed=seed, octaves=4, base_freq=5.5) - 0.5) * 2.0
    n2 = (fbm1d(w, seed=seed + 19, octaves=3, base_freq=15.0) - 0.5) * 2.0
    n3 = (fbm1d(w, seed=seed + 43, octaves=2, base_freq=32.0) - 0.5) * 2.0
    ridge = ridge + n1 * noise_amp + n2 * (noise_amp * 0.42) + n3 * (noise_amp * 0.16)
    return ridge


def _draw_mountain_plane(
    rgb: np.ndarray,
    ridge_y: np.ndarray,
    bottom_y: int,
    body_dark: Sequence[int],
    body_lit: Sequence[int],
    snow_lit: Sequence[int],
    snow_mid: Sequence[int],
    rim_rgb: Sequence[int],
    mist_rgb: Sequence[int] | None,
    mist_h: int,
    moon_dir: int,  # -1 means moon is on the left
    seed: int,
    snow_depth: float = 0.28,
    rim_contrast: float = 1.0,
) -> None:
    """Draw rugged faceted alpine peaks with sculpted rock & snow ridges (no noisy polka-dot cones)."""
    h, w = rgb.shape[:2]
    b = bayer_tile(h, w)
    grad = np.gradient(ridge_y)

    # Identify major alpine summits for natural ridge shadow splitting
    peak_xs: list[int] = []
    for x in range(6, w - 6):
        win = ridge_y[max(0, x - 16) : min(w, x + 17)]
        if ridge_y[x] <= win.min() + 0.05 and (not peak_xs or x - peak_xs[-1] > 26):
            peak_xs.append(x)

    spur_noise = fbm1d(w, seed=seed + 71, octaves=3, base_freq=10.0) - 0.5
    couloir_n = fbm1d(w, seed=seed + 137, octaves=4, base_freq=22.0)

    for x in range(w):
        ry = int(round(ridge_y[x]))
        if ry >= bottom_y:
            continue
        slope = grad[x]
        faces_moon = (slope * moon_dir) > 0.06
        nearest_dx = 999
        for px in peak_xs:
            if abs(x - px) < abs(nearest_dx):
                nearest_dx = x - px
        facet_base = (nearest_dx * moon_dir) >= 0

        for y in range(max(0, ry), min(h, bottom_y)):
            dy = y - ry
            # Rugged curved arête dividing moonlit vs shadow massif planes
            spur_shift = int(round(dy * 0.34 * (1 if facet_base else -1) + spur_noise[x] * 10.0))
            in_lit_face = ((nearest_dx + spur_shift) * moon_dir) >= 0 if abs(nearest_dx) < 72 else faces_moon
            col = body_lit if in_lit_face else body_dark

            # Sculpted solid snow ridges & couloir streaks on upper slopes
            total_span = max(10.0, float(bottom_y - ry))
            couloir = couloir_n[(x + int(dy * (0.45 if in_lit_face else -0.35))) % w]
            snow_band = total_span * snow_depth * (0.68 + 0.72 * couloir)
            if dy < snow_band:
                t = 1.0 - dy / max(1.0, snow_band)
                if in_lit_face:
                    # Solid crisp upper snowcap transitioning through sharp rocky bands, not full checkerboard
                    if dy < 5 + int(couloir * 6) or (t > 0.48 and couloir > 0.42):
                        col = snow_lit if (dy < 3 or couloir > 0.60) else snow_mid
                    elif t > 0.25 and couloir > 0.52 and b[y, x] < (t * 0.9):
                        col = snow_mid
                else:
                    # Subtle dark shadow-side snow lip right under the crest + rare couloir highlight
                    if dy < 2 and couloir > 0.44:
                        col = snow_mid
                    elif dy < 12 and couloir > 0.72 and b[y, x] < t * 0.65:
                        col = body_lit

            # Subtle moonlit rim separation along upper ridge line against pure #000000 sky
            if dy == 0:
                if in_lit_face or faces_moon:
                    col = rim_rgb
                elif rim_contrast > 0.7:
                    col = snow_mid
            elif dy == 1 and (faces_moon or in_lit_face) and rim_contrast > 0.65:
                col = snow_lit if couloir > 0.35 else snow_mid

            # Crisp Bayer valley mist separating mountain depth planes cleanly
            if mist_rgb is not None and mist_h > 0:
                from_bot = bottom_y - 1 - y
                if from_bot < mist_h:
                    mt = ((1.0 - from_bot / max(1.0, mist_h)) ** 1.35) * 0.52
                    if b[y, x] < mt:
                        col = mist_rgb

            rgb[y, x] = col


def _draw_sky_and_mountains(w: int, h: int, orient: str) -> tuple[np.ndarray, list[list[float]], dict]:
    is_land = orient == "land"
    water_y = 194 if is_land else 352

    # Strict OLED pure black upper sky fading cleanly via Bayer 4x4 into midnight blue horizon
    stops = (
        [
            (0.00, hex_rgb("#000000")),
            (0.26, hex_rgb("#000000")),
            (0.41, hex_rgb("#040814")),
            (0.56, hex_rgb("#0a1428")),
            (0.68, hex_rgb("#13223b")),
            (1.00, hex_rgb("#091224")),
        ]
        if is_land
        else [
            (0.00, hex_rgb("#000000")),
            (0.30, hex_rgb("#000000")),
            (0.45, hex_rgb("#040814")),
            (0.58, hex_rgb("#0a1428")),
            (0.69, hex_rgb("#13223b")),
            (1.00, hex_rgb("#091224")),
        ]
    )
    sky = bayer_gradient_v(w, h, stops, dither_zone=0.88)

    # Moon upper-left (in port, slightly left so silver moonlight path clears the amber pier lantern!)
    moon_x, moon_y, moon_r = (114, 54, 13) if is_land else (62, 92, 14)

    # Subtle cool horizon breath behind alpine saddle
    aurora_y = 74 if is_land else 156
    sky = bayer_radial_glow(
        sky,
        w * (0.43 if is_land else 0.45),
        water_y - (44 if is_land else 72),
        w * 0.48,
        34 if is_land else 52,
        (7, 16, 30),
        strength=0.40,
        falloff=1.75,
    )

    # Crisp pinpoint stars (wider exclusion circle around moon halo so zero stars stick on the crescent edge!)
    star_count = 132 if is_land else 156
    stars = draw_stars(
        sky,
        seed=101 if is_land else 202,
        count=star_count,
        max_y=water_y - (32 if is_land else 68),
        hero_count=6 if is_land else 7,
        avoid_circle=(moon_x, moon_y, moon_r + 18),
        min_y=3,
    )

    # Crescent moon with subtle craters & Bayer dithered halo
    sky = draw_moon(
        sky,
        cx=moon_x,
        cy=moon_y,
        r=moon_r,
        lit_rgb=(236, 244, 255),
        mid_rgb=(176, 196, 224),
        crater_rgb=(132, 152, 186),
        shadow_rgb=hex_rgb("#02050c"),
        crescent_offset=0.46,
        halo_rgb=(24, 42, 72),
        halo_strength=0.56,
    )

    # Asymmetric alpine silhouettes with clear height hierarchy & open starry central valley!
    if is_land:
        # Far distant quiet massif (soft muted steel-blue for real aerial depth)
        far_peaks = [
            (0.06, 134, 0.14, 0.18),
            (0.32, 114, 0.16, 0.22),
            (0.56, 132, 0.18, 0.14),
            (0.84, 118, 0.22, 0.18),
        ]
        # Mid hero alpine peaks (tall dramatic massif left-of-center, lower open saddle center, rugged peak behind cabin right)
        mid_peaks = [
            (0.18, 96, 0.14, 0.20),
            (0.28, 122, 0.09, 0.14),
            (0.45, 146, 0.14, 0.16),
            (0.66, 112, 0.18, 0.13),
            (0.91, 108, 0.19, 0.15),
        ]
        # Low dark foothills framing shoreline
        near_peaks = [
            (0.04, 152, 0.18, 0.20),
            (0.29, 166, 0.18, 0.16),
            (0.58, 162, 0.20, 0.18),
            (0.88, 148, 0.24, 0.18),
        ]
        far_base, mid_base, near_base = 174, 186, 195
    else:
        far_peaks = [
            (0.16, 238, 0.26, 0.24),
            (0.52, 212, 0.30, 0.30),
            (0.88, 228, 0.24, 0.26),
        ]
        mid_peaks = [
            (0.22, 206, 0.22, 0.26),
            (0.46, 260, 0.18, 0.22),
            (0.82, 214, 0.28, 0.24),
        ]
        near_peaks = [
            (0.06, 296, 0.24, 0.26),
            (0.42, 314, 0.24, 0.24),
            (0.82, 286, 0.30, 0.24),
        ]
        far_base, mid_base, near_base = 324, 338, 353

    # Plane 0: Far muted massif (recedes quietly behind hero peaks!)
    r_far = _profile_from_peaks(w, far_peaks, base_y=far_base, noise_amp=8.5, seed=11 if is_land else 21)
    _draw_mountain_plane(
        sky,
        r_far,
        bottom_y=water_y + 2,
        body_dark=hex_rgb("#0a1426"),
        body_lit=hex_rgb("#13233c"),
        snow_lit=hex_rgb("#5a769c"),
        snow_mid=hex_rgb("#354f74"),
        rim_rgb=hex_rgb("#607da3"),
        mist_rgb=hex_rgb("#182a47"),
        mist_h=22 if is_land else 32,
        moon_dir=-1,
        seed=31,
        snow_depth=0.26,
        rim_contrast=0.55,
    )

    # Plane 1: Hero mid alpine range (crisp moonlight ridges separating cleanly off sky & far range!)
    r_mid = _profile_from_peaks(w, mid_peaks, base_y=mid_base, noise_amp=9.5, seed=17 if is_land else 27)
    _draw_mountain_plane(
        sky,
        r_mid,
        bottom_y=water_y + 2,
        body_dark=hex_rgb("#060e1c"),
        body_lit=hex_rgb("#102038"),
        snow_lit=hex_rgb("#a8c2de"),
        snow_mid=hex_rgb("#58769e"),
        rim_rgb=hex_rgb("#93b2d6"),
        mist_rgb=hex_rgb("#122138"),
        mist_h=14 if is_land else 22,
        moon_dir=-1,
        seed=47,
        snow_depth=0.33,
        rim_contrast=1.0,
    )

    # Plane 2: Dark shadowed foothills grounding the lake & spruce treeline
    r_near = _profile_from_peaks(w, near_peaks, base_y=near_base, noise_amp=5.0, seed=23 if is_land else 33)
    _draw_mountain_plane(
        sky,
        r_near,
        bottom_y=water_y + 2,
        body_dark=hex_rgb("#040811"),
        body_lit=hex_rgb("#0a1423"),
        snow_lit=hex_rgb("#3e587a"),
        snow_mid=hex_rgb("#263954"),
        rim_rgb=hex_rgb("#476287"),
        mist_rgb=None,
        mist_h=0,
        moon_dir=-1,
        seed=63,
        snow_depth=0.18,
        rim_contrast=0.6,
    )

    # Cold deep lake base below horizon line
    for y in range(water_y, h):
        t = (y - water_y) / max(1, h - water_y)
        sky[y, :] = (
            int(round(5 * (1 - t) + 1 * t)),
            int(round(12 * (1 - t) + 4 * t)),
            int(round(24 * (1 - t) + 11 * t)),
        )

    anchors = {
        "water_y": int(water_y),
        "water_bottom": int(h),
        "moon": [int(moon_x), int(moon_y), int(moon_r)],
        "aurora_y": int(aurora_y),
    }
    return sky, stars, anchors


def _draw_distant_treeline(mid: np.ndarray, w: int, water_y: int, seed: int, skip_x: tuple[int, int]) -> None:
    """Delicate dark Nordic spruce treeline lining the far shore across the mirror lake."""
    rng = np.random.default_rng(seed)
    x = -2
    while x < w + 4:
        step = int(rng.integers(4, 10))
        if not (skip_x[0] <= x <= skip_x[1]):
            th = int(rng.integers(14, 28))
            hw = max(3, int(th * float(rng.uniform(0.28, 0.37))))
            draw_pine_tree(
                mid,
                cx=x,
                base_y=water_y + 1,
                height=th,
                half_w=hw,
                dark_rgb=hex_rgb("#040912"),
                mid_rgb=hex_rgb("#091321"),
                snow_rgb=hex_rgb("#3e5676"),
                seed=int(rng.integers(1, 99999)),
                snow_amount=float(rng.uniform(0.22, 0.42)),
                rim_rgb=hex_rgb("#2c4363"),
                rim_side=-1,
                trunk_rgb=hex_rgb("#0e0d12"),
            )
        x += step


def _compute_bank_profile(w: int, water_y: int, is_land: bool) -> np.ndarray:
    """Smoothly curving organic snowy shoreline Y across X (zero abrupt steps or cliffs!)."""
    xs = np.linspace(0.0, 1.0, w, dtype=np.float32)
    n = (fbm1d(w, seed=333 if is_land else 444, octaves=3, base_freq=5.5) - 0.5) * 3.2
    if is_land:
        left_spit = (_smoothstep((0.27 - xs) / 0.27)) * 20.0
        # Gentle organic rise onto the cabin promontory starting smoothly at x~255
        r_rise = _smoothstep((xs - 0.49) / 0.14)
        r_swell = 13.0 + 7.0 * np.sin(np.clip((xs - 0.52) / 0.48, 0.0, 1.0) * math.pi * 1.15)
        r_tail = _smoothstep((xs - 0.80) / 0.20) * 6.0
        bank_y = water_y + left_spit + r_rise * (r_swell + r_tail) + n
        # Subtle calm horizon cove in the middle bay
        bay_w = 1.0 - np.clip(np.abs(xs - 0.38) / 0.11, 0.0, 1.0)
        bank_y = bank_y * (1.0 - bay_w * 0.45) + (water_y + np.clip(n * 0.45, -1.0, 1.0)) * (bay_w * 0.45)
    else:
        left_spit = (_smoothstep((0.28 - xs) / 0.28)) * 18.0
        r_rise = _smoothstep((xs - 0.40) / 0.16)
        r_swell = 12.0 + 6.0 * np.sin(np.clip((xs - 0.44) / 0.56, 0.0, 1.0) * math.pi * 1.1)
        r_tail = _smoothstep((xs - 0.78) / 0.22) * 5.0
        bank_y = water_y + left_spit + r_rise * (r_swell + r_tail) + n
    return bank_y


def _draw_rock(rgba: np.ndarray, cx: int, cy: int, rx: int, ry: int, seed: int, snow_cap: bool = True) -> None:
    """Draw a chunky faceted pixel boulder dusted with cool moonlight snow."""
    rng = np.random.default_rng(seed)
    dark = hex_rgb("#131b29")
    mid = hex_rgb("#233146")
    lit = hex_rgb("#3b5170")
    snow_hi = hex_rgb("#b8cee4")
    snow_mid = hex_rgb("#7e9ab8")
    for dy in range(-ry, ry + 1):
        for dx in range(-rx, rx + 1):
            nx = dx / max(1.0, rx)
            ny = dy / max(1.0, ry)
            jitter = 0.12 * math.sin(dx * 0.85 + seed) + 0.08 * math.cos(dy * 1.25 + seed * 2)
            if nx * nx + ny * ny > 1.0 + jitter:
                continue
            col = lit if (nx < -0.15 and ny < 0.08) else (mid if (nx < 0.35 or ny < 0.2) else dark)
            if snow_cap and ny < -0.20 + 0.16 * nx + 0.11 * math.sin(dx * 1.1 + seed):
                col = snow_hi if (nx < 0.18 and float(rng.random()) < 0.82) else snow_mid
            set_px(rgba, cx + dx, cy + dy, (*col, 255))


def _draw_snowy_banks(
    mid: np.ndarray,
    water_mask: np.ndarray,
    bank_y: np.ndarray,
    water_y: int,
    is_land: bool,
) -> None:
    """Fill smoothly curving snowy promontories, shaded drift ridges, rocks & open water mask."""
    h, w = mid.shape[:2]
    b = bayer_tile(h, w)
    water_mask[water_y:h, :] = 255

    shadow_snow = hex_rgb("#18273b")
    mid_snow = hex_rgb("#2f4664")
    lit_snow = hex_rgb("#5d799a")
    hi_snow = hex_rgb("#9fb7d0")
    earth_edge = hex_rgb("#121822")
    far_edge = hex_rgb("#0d1624")

    # Smooth continuous ridge elevation behind cabin & left shore (zero vertical slab cliffs!)
    xs = np.linspace(0.0, 1.0, w, dtype=np.float32)
    if is_land:
        # Gently ramps up starting behind the cabin only (x~286..512), NEVER sticking out past the pier!
        cabin_hill = _smoothstep((xs - 0.56) / 0.10) * 10.0 * (0.65 + 0.35 * np.sin((xs - 0.56) / 0.44 * math.pi))
        left_hill = _smoothstep((0.24 - xs) / 0.24) * 9.0
    else:
        cabin_hill = _smoothstep((xs - 0.45) / 0.12) * 9.0 * (0.68 + 0.32 * np.sin((xs - 0.45) / 0.55 * math.pi))
        left_hill = _smoothstep((0.25 - xs) / 0.25) * 8.0

    hill_noise = (fbm1d(w, seed=521 if is_land else 621, octaves=3, base_freq=9.0) - 0.5) * 2.2

    for x in range(w):
        by = int(round(bank_y[x]))
        top_y = int(round(water_y - 1 - cabin_hill[x] - left_hill[x] + hill_noise[x] * 0.5))
        # Clamp horizon far strip so there's NO ruler-bright white horizontal bar across open water!
        if by <= water_y + 2:
            for y in range(max(0, top_y), min(h, by + 1)):
                t = (y - top_y) / max(1, by - top_y)
                if y == by:
                    col = far_edge
                elif t < 0.45 and ((x * 7 + y) % 5 != 0):
                    col = mid_snow
                else:
                    col = shadow_snow
                mid[y, x] = (*col, 255)
                water_mask[y, x] = 0
            continue

        # Thick foreground snowy promontory bank
        for y in range(max(0, top_y), min(h, by + 1)):
            t = (y - top_y) / max(1, by - top_y)
            drift = math.sin(x * 0.07 + y * 0.22) * 0.09 + math.cos(x * 0.15) * 0.04
            val = t + drift
            if val < 0.24:
                col = hi_snow if b[y, x] < 0.80 else lit_snow
            elif val < 0.54:
                col = lit_snow if b[y, x] < 0.58 else mid_snow
            elif val < 0.82:
                col = mid_snow if b[y, x] < 0.55 else shadow_snow
            elif y < by - 1:
                col = shadow_snow
            else:
                col = earth_edge
            mid[y, x] = (*col, 255)
            water_mask[y, x] = 0

        # Subtle wet-stone shoreline shadow rim
        if by + 1 < h:
            set_px(mid, x, by + 1, (*hex_rgb("#08101e"), 215))

    # Grounding shoreline boulders + scattered tiny snowy tufts breaking up straight banks
    rocks = (
        [
            (32, int(bank_y[32]) - 1, 7, 4, 1),
            (66, int(bank_y[66]), 6, 3, 2),
            (108, int(bank_y[108]) - 1, 5, 3, 3),
            (156, water_y, 5, 2, 16),
            (238, water_y, 4, 2, 17),
            (288, int(bank_y[288]), 6, 3, 4),
            (390, int(bank_y[390]) - 1, 8, 4, 6),
            (436, int(bank_y[436]), 7, 3, 7),
            (480, int(bank_y[480]) - 1, 9, 5, 8),
        ]
        if is_land
        else [
            (20, int(bank_y[20]) - 1, 6, 4, 11),
            (48, int(bank_y[48]), 5, 3, 12),
            (92, water_y, 4, 2, 18),
            (126, int(bank_y[126]), 5, 3, 13),
            (218, int(bank_y[218]) - 1, 7, 4, 14),
            (256, int(bank_y[256]), 8, 4, 15),
        ]
    )
    for rx_c, ry_c, rx, ry, seed in rocks:
        _draw_rock(mid, rx_c, ry_c, rx, ry, seed=seed, snow_cap=True)
        for dy in range(-ry, ry + 1):
            for dx in range(-rx, rx + 1):
                if (dx / max(1.0, rx)) ** 2 + (dy / max(1.0, ry)) ** 2 <= 1.0:
                    yy, xx = ry_c + dy, rx_c + dx
                    if 0 <= yy < h and 0 <= xx < w:
                        water_mask[yy, xx] = 0


def _draw_log_cabin(
    mid: np.ndarray,
    x_left: int,
    base_y: int,
    seed: int = 77,
) -> tuple[list[int], list[list[int]], list[tuple[float, float, float, Sequence[int]]]]:
    """Draw a rich Nordic log cabin with gable wall, porch wing, firewood pile & stone chimney.

    Origin: x_left is the left edge of the covered porch posts; base_y is the bottom of stone plinth.
    Total footprint: ~86px wide x ~66px tall (above base_y).
    Returns: (chimney_anchor [x, y], windows [[x,y,w,h], ...], warm_bounce_centers)
    """
    # Palette: rich cedar logs (tighter value range so walls read solidly, not striped!), mossy stone, thick snow
    log_dark = hex_rgb("#22150f")
    log_mid = hex_rgb("#362117")
    log_lit = hex_rgb("#482d1f")
    log_warm = hex_rgb("#784829")
    log_eave = hex_rgb("#180f0b")
    notch_hi = hex_rgb("#462c1e")

    stone_dark = hex_rgb("#1b2230")
    stone_mid = hex_rgb("#2e394d")
    stone_lit = hex_rgb("#495974")

    roof_trim = hex_rgb("#241712")
    roof_under = hex_rgb("#140d0a")
    snow_hi = hex_rgb("#d4e4f2")
    snow_mid = hex_rgb("#9fb7d0")
    snow_sh = hex_rgb("#6883a4")
    icicle_hi = hex_rgb("#bedcf4")
    icicle_mid = hex_rgb("#79a2c6")

    # Layout coordinates
    # Covered porch (left wing): x_left .. x_left+22 (posts at x_left+2 and x_left+19)
    # Main log hall (right gable): x_left+22 .. x_left+72 (width 50px)
    # Firewood shed lean-to (right eaves): x_left+72 .. x_left+86
    porch_x0 = x_left
    porch_x1 = x_left + 22
    hall_x0 = porch_x1
    hall_x1 = hall_x0 + 50
    hall_cx = (hall_x0 + hall_x1) // 2
    wall_top = base_y - 31
    plinth_h = 5
    wall_bot = base_y - plinth_h
    peak_y = wall_top - 25

    windows: list[list[int]] = []
    warm_centers: list[tuple[float, float, float, Sequence[int]]] = []

    # --- 1) Stone foundation plinth ---
    fill_rect(mid, porch_x0 + 1, wall_bot, hall_x1 - porch_x0, plinth_h, (*stone_dark, 255))
    rng = np.random.default_rng(seed)
    for x in range(porch_x0 + 2, hall_x1, 4):
        for y in range(wall_bot, base_y - 1):
            c = stone_lit if (x < porch_x0 + 28 and y == wall_bot) else (stone_mid if ((x // 4 + y) & 1) == 0 else stone_dark)
            bw = 3 if (x + 3 < hall_x1) else 1
            fill_rect(mid, x, y, bw, 1, (*c, 255))
    # Tiny snow drifts tucked against the cabin foundation
    for x in range(porch_x0 - 3, hall_x1 + 16):
        dr = 1 + int(max(0.0, math.sin(x * 0.27 + seed) * 2.1 + math.cos(x * 0.61) * 0.8))
        for dy in range(dr):
            sc = snow_hi if dy == dr - 1 else snow_mid
            set_px(mid, x, base_y - dy, (*sc, 255))

    # --- 2) Porch deck & cozy timber steps leading toward the pier ---
    deck_y = wall_bot - 1
    fill_rect(mid, porch_x0 - 1, deck_y, 24, 3, (*log_mid, 255))
    fill_rect(mid, porch_x0 - 1, deck_y + 2, 24, 1, (*log_dark, 255))
    # Warm snow lip on outer porch edge + step planks down to snowy path
    fill_rect(mid, porch_x0 - 4, deck_y + 3, 7, 2, (*log_mid, 255))
    fill_rect(mid, porch_x0 - 6, deck_y + 5, 6, 2, (*log_dark, 255))
    # Subtle snow patches on steps
    set_px(mid, porch_x0 - 4, deck_y + 3, (*snow_mid, 255))
    set_px(mid, porch_x0 - 3, deck_y + 3, (*snow_hi, 255))
    set_px(mid, porch_x0 - 6, deck_y + 5, (*snow_mid, 255))

    # --- 3) Covered porch back wall + cozy half-lit timber door ---
    fill_rect(mid, porch_x0 + 2, wall_top + 6, 21, wall_bot - (wall_top + 6) - 1, (*log_eave, 255))
    for y in range(wall_top + 6, wall_bot - 1, 3):
        fill_rect(mid, porch_x0 + 2, y, 20, 1, (*log_dark, 255))
        fill_rect(mid, porch_x0 + 2, y + 1, 20, 1, (*log_mid, 255))
    # Heavy cozy doorway under porch
    door_x, door_y, door_w, door_h = porch_x0 + 8, wall_bot - 20, 10, 19
    fill_rect(mid, door_x - 1, door_y - 1, door_w + 2, door_h + 1, (*log_dark, 255))
    fill_rect(mid, door_x, door_y, door_w, door_h, (*hex_rgb("#3e2416"), 255))
    # Vertical plank seams
    for px in (door_x + 3, door_x + 6):
        fill_rect(mid, px, door_y, 1, door_h, (*log_dark, 255))
    # Warm glowing door window pane (4x5)
    draw_window(
        mid,
        door_x + 3,
        door_y + 3,
        4,
        5,
        frame_rgb=log_dark,
        glow_rgb=hex_rgb("#ffae42"),
        core_rgb=hex_rgb("#ffe9a6"),
        mullion_cols=2,
        mullion_rows=1,
    )
    windows.append([door_x + 3, door_y + 3, 4, 5])
    warm_centers.append((door_x + 5, door_y + 6, 22.0, (255, 175, 82)))
    # Brass doorknob
    set_px(mid, door_x + 8, door_y + 11, (*hex_rgb("#d9a84c"), 255))

    # Porch floor warm spill beneath door
    for x in range(porch_x0 + 1, porch_x1):
        d = abs(x - (door_x + 5))
        if d < 10:
            col = hex_rgb("#9c6030") if d < 5 else hex_rgb("#683e22")
            set_px(mid, x, deck_y, (*col, 255))
            if d < 6:
                set_px(mid, x, deck_y - 1, (*hex_rgb("#54311c"), 255))

    # Porch railing & chamfered timber support posts
    rail_y = wall_bot - 9
    fill_rect(mid, porch_x0 + 2, rail_y, 18, 2, (*log_mid, 255))
    fill_rect(mid, porch_x0 + 2, rail_y, 18, 1, (*snow_mid, 255))
    for rx in range(porch_x0 + 4, porch_x0 + 19, 3):
        fill_rect(mid, rx, rail_y + 2, 1, 6, (*log_dark, 255))
    # Left front post (leaves entry step clear at far left? Place post at porch_x0+2 and porch_x0+19)
    for post_x in (porch_x0 + 1, porch_x0 + 19):
        fill_rect(mid, post_x, wall_top + 6, 2, wall_bot - (wall_top + 6) - 1, (*log_mid, 255))
        fill_rect(mid, post_x, wall_top + 6, 1, wall_bot - (wall_top + 6) - 1, (*notch_hi, 255))
    # Tiny warm hanging porch sconce by doorway
    set_px(mid, door_x - 3, door_y + 4, (*hex_rgb("#ffe69a"), 255))
    set_px(mid, door_x - 3, door_y + 5, (*hex_rgb("#ffa43a"), 255))

    # --- 4) Main log cabin gable body (horizontal logs + notched corners!) ---
    for y in range(wall_top, wall_bot):
        course = (y - wall_top) % 3
        under_eave = y < wall_top + 4
        if under_eave:
            c = log_eave if course == 2 else log_dark
        elif course == 0:
            c = log_lit
        elif course == 1:
            c = log_mid
        else:
            c = log_dark
        fill_rect(mid, hall_x0, y, hall_x1 - hall_x0, 1, (*c, 255))
        # Subtle wood grain knots
        if course == 1 and float(rng.random()) < 0.45:
            gx = int(rng.integers(hall_x0 + 4, hall_x1 - 4))
            set_px(mid, gx, y, (*log_dark, 255))
    # Interlocking notched log ends protruding on left & right corners
    for y in range(wall_top + 1, wall_bot - 1, 3):
        fill_rect(mid, hall_x0 - 2, y, 2, 2, (*notch_hi, 255))
        set_px(mid, hall_x0 - 2, y + 2, (*log_dark, 255))
        fill_rect(mid, hall_x1, y, 2, 2, (*log_mid, 255))
        set_px(mid, hall_x1 + 1, y + 2, (*log_dark, 255))

    # Upper triangular gable wall filled with horizontal logs
    for y in range(peak_y + 2, wall_top):
        frac = (y - peak_y) / max(1, wall_top - peak_y)
        half = int(round(frac * ((hall_x1 - hall_x0) / 2.0)))
        course = (y - peak_y) % 3
        c = log_lit if course == 0 else (log_mid if course == 1 else log_dark)
        if y < peak_y + 6:
            c = log_dark
        fill_rect(mid, hall_cx - half, y, half * 2, 1, (*c, 255))

    # --- 5) Warm cozy paned mullion windows ---
    # Big hero living-room window facing viewer
    win1_x, win1_y, win1_w, win1_h = hall_cx - 16, wall_bot - 21, 14, 11
    draw_window(
        mid,
        win1_x,
        win1_y,
        win1_w,
        win1_h,
        frame_rgb=log_dark,
        glow_rgb=hex_rgb("#ffae40"),
        core_rgb=hex_rgb("#ffefb8"),
        mullion_cols=3,
        mullion_rows=2,
        curtain_rgb=hex_rgb("#8c3e26"),
    )
    # Snow lip on windowsill
    fill_rect(mid, win1_x - 2, win1_y + win1_h + 1, win1_w + 4, 1, (*snow_mid, 255))
    fill_rect(mid, win1_x - 1, win1_y + win1_h + 1, 5, 1, (*snow_hi, 255))
    windows.append([win1_x, win1_y, win1_w, win1_h])
    warm_centers.append((win1_x + win1_w / 2, win1_y + win1_h / 2, 34.0, (255, 178, 76)))

    # Cozy second smaller window on right half of main wall
    win2_x, win2_y, win2_w, win2_h = hall_cx + 6, wall_bot - 20, 10, 10
    draw_window(
        mid,
        win2_x,
        win2_y,
        win2_w,
        win2_h,
        frame_rgb=log_dark,
        glow_rgb=hex_rgb("#ffa83b"),
        core_rgb=hex_rgb("#ffe9a6"),
        mullion_cols=2,
        mullion_rows=2,
        curtain_rgb=hex_rgb("#7e3922"),
    )
    fill_rect(mid, win2_x - 2, win2_y + win2_h + 1, win2_w + 4, 1, (*snow_mid, 255))
    windows.append([win2_x, win2_y, win2_w, win2_h])
    warm_centers.append((win2_x + win2_w / 2, win2_y + win2_h / 2, 26.0, (255, 172, 74)))

    # Attic triangle gable window
    awin_x, awin_y, awin_w, awin_h = hall_cx - 4, wall_top - 12, 8, 7
    draw_window(
        mid,
        awin_x,
        awin_y,
        awin_w,
        awin_h,
        frame_rgb=log_dark,
        glow_rgb=hex_rgb("#ffaa3c"),
        core_rgb=hex_rgb("#ffe9a6"),
        mullion_cols=2,
        mullion_rows=2,
    )
    windows.append([awin_x, awin_y, awin_w, awin_h])
    warm_centers.append((awin_x + awin_w / 2, awin_y + awin_h / 2, 18.0, (255, 176, 80)))

    # Warm wood bounce right around the windows on log courses
    for wx, wy, ww, wh in windows[1:]:
        for y in range(max(wall_top, wy - 3), min(wall_bot, wy + wh + 4)):
            for x in range(max(hall_x0, wx - 4), min(hall_x1, wx + ww + 4)):
                if mid[y, x, 3] > 0:
                    r, g, bl = int(mid[y, x, 0]), int(mid[y, x, 1]), int(mid[y, x, 2])
                    if r < 150 and (x < wx - 1 or x > wx + ww or y < wy - 1 or y > wy + wh):
                        d = math.hypot(x - (wx + ww / 2), y - (wy + wh / 2))
                        if d < max(ww, wh) * 0.85:
                            mid[y, x, :3] = (
                                min(255, r + (log_warm[0] - log_mid[0]) // 2),
                                min(255, g + 10),
                                bl,
                            )

    # --- 6) Stacked firewood pile under right lean-to overhang ---
    fw_x0 = hall_x1 + 1
    fw_x1 = hall_x1 + 14
    fw_top = wall_bot - 10
    # Lean-to support post & dark timber back
    fill_rect(mid, fw_x1 - 1, fw_top - 4, 2, wall_bot - (fw_top - 4), (*log_dark, 255))
    fill_rect(mid, fw_x0, fw_top - 2, fw_x1 - fw_x0, wall_bot - (fw_top - 2), (*log_eave, 255))
    # Individual stacked log ends (round warm tan/brown end grain)
    log_end_cols = [hex_rgb("#7d5235"), hex_rgb("#9a6842"), hex_rgb("#5e3c26"), hex_rgb("#6f472c")]
    for row_i, ly in enumerate(range(wall_bot - 2, fw_top - 1, -3)):
        shift = 1 if (row_i & 1) else 0
        for lx in range(fw_x0 + shift, fw_x1 - 2, 3):
            c = log_end_cols[int(rng.integers(0, len(log_end_cols)))]
            fill_rect(mid, lx, ly - 1, 2, 2, (*c, 255))
            set_px(mid, lx, ly, (*log_dark, 255))
    # Sloped snow-topped firewood shed roof
    draw_line(mid, fw_x0 - 1, fw_top - 6, fw_x1 + 2, fw_top - 1, (*roof_trim, 255))
    draw_line(mid, fw_x0 - 1, fw_top - 7, fw_x1 + 2, fw_top - 2, (*snow_mid, 255))
    draw_line(mid, fw_x0 - 1, fw_top - 8, fw_x1 + 1, fw_top - 3, (*snow_hi, 255))

    # --- 7) Stone chimney rising out of the roof ---
    chim_x = hall_cx + 12
    chim_w = 8
    chim_top = peak_y - 2
    chim_bot = wall_top - 2
    fill_rect(mid, chim_x, chim_top, chim_w, chim_bot - chim_top, (*stone_dark, 255))
    for y in range(chim_top + 1, chim_bot):
        offset = 2 if (y % 4 >= 2) else 0
        for x in range(chim_x, chim_x + chim_w):
            if (x - chim_x + offset) % 4 == 0 or y % 3 == 0:
                c = stone_dark
            else:
                c = stone_lit if x < chim_x + 3 else stone_mid
            set_px(mid, x, y, (*c, 255))
    # Chimney flared stone cap & snow lip on moonlit left side
    fill_rect(mid, chim_x - 1, chim_top - 2, chim_w + 2, 2, (*stone_mid, 255))
    fill_rect(mid, chim_x - 1, chim_top - 2, 4, 1, (*snow_hi, 255))
    fill_rect(mid, chim_x + 3, chim_top - 2, 4, 1, (*snow_mid, 255))
    # Dark flue mouth
    fill_rect(mid, chim_x + 1, chim_top - 1, chim_w - 2, 1, (*hex_rgb("#07090f"), 255))
    chimney_anchor = [chim_x + chim_w // 2, chim_top - 2]

    # --- 8) Steep snow-laden gable roof + covered porch roof + icicles ---
    # Porch shed roof sloping gently left from main roof shoulder
    for x in range(porch_x0 - 4, hall_x0 + 2):
        u = (x - (porch_x0 - 4)) / max(1.0, float((hall_x0 + 2) - (porch_x0 - 4)))
        ry = int(round((wall_top + 6) - u * 8))
        # Dark fascia & underside rafters
        fill_rect(mid, x, ry + 1, 1, 3, (*roof_under, 255))
        set_px(mid, x, ry, (*roof_trim, 255))
        # Thick undulating snow blanket on porch roof
        sn_h = 3 + int(round(math.sin(x * 0.45) * 0.6))
        for dy in range(1, sn_h + 1):
            sc = snow_hi if dy == sn_h else (snow_mid if dy >= 2 else snow_sh)
            set_px(mid, x, ry - dy, (*sc, 255))
        # Delicate icicles along porch overhang
        if x < porch_x0 + 20 and ((x * 7) % 5 == 0):
            ic_len = 2 + ((x * 3) % 3)
            for iy in range(1, ic_len + 1):
                ic = icicle_hi if iy == 1 else icicle_mid
                set_px(mid, x, ry + 3 + iy, (*ic, 255))

    # Main steep A-frame gable roof with generous snow overhang
    roof_left = hall_x0 - 7
    roof_right = hall_x1 + 7
    for x in range(roof_left, roof_right + 1):
        dist = abs(x - hall_cx) / max(1.0, (roof_right - roof_left) / 2.0)
        ry = int(round(peak_y + dist * (wall_top - peak_y + 4)))
        # Keep chimney rising cleanly behind right slope edge
        # Solid thick roof fascia border
        fill_rect(mid, x, ry, 1, 4, (*roof_trim, 255))
        fill_rect(mid, x, ry + 2, 1, 2, (*roof_under, 255))
        # Deep sculpted snow cap thicker near eaves & moonlit left slope
        is_left_slope = x <= hall_cx
        snow_thick = 4 + (1 if is_left_slope else 0) + int(round(0.9 * math.sin(x * 0.35 + seed)))
        for dy in range(1, snow_thick + 1):
            if dy == snow_thick:
                sc = snow_hi if is_left_slope else snow_mid
            elif dy >= snow_thick - 1:
                sc = snow_mid
            else:
                sc = snow_sh if not is_left_slope else snow_mid
            set_px(mid, x, ry - dy, (*sc, 255))
        # Crisp eave icicles on lower overhang
        if dist > 0.72 and ((x * 11) % 6 == 0):
            ic_len = 2 + ((x * 5) % 4)
            for iy in range(1, ic_len + 1):
                set_px(mid, x, ry + 4 + iy, (*(icicle_hi if iy == 1 else icicle_mid), 255))

    # Highlight smooth ridge snow crest (no knobby bump!)
    fill_rect(mid, hall_cx - 1, peak_y - 5, 3, 1, (*snow_hi, 255))
    fill_rect(mid, hall_cx - 2, peak_y - 4, 5, 1, (*snow_hi, 255))

    # Soft snowy path connecting porch steps toward the pier
    for step_i in range(14):
        px = porch_x0 - 6 - step_i
        py = base_y + (step_i // 4)
        fill_rect(mid, px, py - 1, 3, 2, (*hex_rgb("#506a8b"), 255))
        set_px(mid, px, py - 1, (*hex_rgb("#88a4c2"), 255))

    return chimney_anchor, windows, warm_centers


def _draw_pier_and_boat(
    mid: np.ndarray,
    water_mask: np.ndarray,
    pier_start_x: int,
    pier_end_x: int,
    pier_y: int,
) -> tuple[list[int], list[tuple[float, float, float, Sequence[int]]]]:
    """Draw a snowy wooden pier extending into the lake, tall lantern post, and bright-rimmed pine rowboat."""
    wood_dark = hex_rgb("#18110e")
    wood_mid = hex_rgb("#34231b")
    wood_lit = hex_rgb("#543b2c")
    snow_hi = hex_rgb("#c5d9ec")
    snow_mid = hex_rgb("#8ca6c2")
    iron = hex_rgb("#121720")
    h, w = mid.shape[:2]

    x0 = min(pier_start_x, pier_end_x)
    x1 = max(pier_start_x, pier_end_x)

    # 1) Sturdy timber pilings plunging into the mirror lake
    piling_xs = np.linspace(x0 + 3, x1 - 4, 5, dtype=int)
    for px in piling_xs:
        pl_h = 14 if px < x0 + 28 else 11
        fill_rect(mid, px, pier_y - 3, 3, pl_h, (*wood_dark, 255))
        fill_rect(mid, px, pier_y - 3, 1, pl_h - 2, (*wood_mid, 255))
        fill_rect(mid, px, pier_y - 4, 3, 1, (*snow_mid, 255))
        set_px(mid, px, pier_y - 4, (*snow_hi, 255))
        for yy in range(max(0, pier_y - 4), min(h, pier_y - 3 + pl_h)):
            for xx in range(max(0, px), min(w, px + 3)):
                water_mask[yy, xx] = 0
        # Tiny pale water ripple directly at base of each piling
        ry = pier_y - 3 + pl_h
        if ry < h:
            for dx in (-2, -1, 0, 1, 2, 3, 4):
                xx = px + dx
                if 0 <= xx < w and water_mask[ry, xx] > 127 and (dx in (-2, 4) or (dx & 1) == 0):
                    set_px(mid, xx, ry, (*hex_rgb("#354e6e"), 165))

    # 2) Pier timber deck planks + side stringer beam + snow dusting
    deck_h = 4
    fill_rect(mid, x0, pier_y, x1 - x0 + 1, deck_h, (*wood_dark, 255))
    for x in range(x0, x1 + 1):
        is_seam = (x - x0) % 4 == 0
        c_top = wood_dark if is_seam else wood_lit
        c_mid = wood_dark if is_seam else wood_mid
        set_px(mid, x, pier_y, (*c_top, 255))
        set_px(mid, x, pier_y + 1, (*c_mid, 255))
        set_px(mid, x, pier_y + 2, (*wood_dark, 255))
        if not is_seam and (math.sin(x * 0.24) > -0.1):
            sc = snow_hi if (x % 3 == 0 and x < x0 + 24) else snow_mid
            set_px(mid, x, pier_y - 1, (*sc, 255))
        for yy in range(max(0, pier_y - 1), min(h, pier_y + deck_h)):
            water_mask[yy, x] = 0

    # 3) Tall rustic lantern post on pier tip so the flame sits crisply above horizon & reflects below deck!
    post_x = x0 + 4
    post_top = pier_y - 34
    fill_rect(mid, post_x, post_top, 2, 34, (*wood_dark, 255))
    fill_rect(mid, post_x, post_top, 1, 33, (*wood_mid, 255))
    fill_rect(mid, post_x - 6, post_top + 1, 8, 2, (*wood_dark, 255))
    fill_rect(mid, post_x - 6, post_top + 1, 7, 1, (*snow_mid, 255))
    draw_line(mid, post_x - 1, post_top + 5, post_x - 4, post_top + 2, (*wood_dark, 255))
    lx = post_x - 5
    set_px(mid, lx, post_top + 3, (*iron, 255))
    set_px(mid, lx, post_top + 4, (*iron, 255))
    fill_rect(mid, lx - 2, post_top + 5, 5, 1, (*iron, 255))
    set_px(mid, lx - 1, post_top + 4, (*snow_hi, 255))
    # Glowing lantern core glass (3x4)
    fill_rect(mid, lx - 1, post_top + 6, 3, 4, (*hex_rgb("#ff9c34"), 255))
    fill_rect(mid, lx, post_top + 7, 1, 2, (*hex_rgb("#fff4c4"), 255))
    set_px(mid, lx - 1, post_top + 6, (*hex_rgb("#ffd074"), 255))
    set_px(mid, lx + 1, post_top + 6, (*hex_rgb("#ffd074"), 255))
    fill_rect(mid, lx - 2, post_top + 10, 5, 1, (*iron, 255))
    lantern_anchor = [lx, post_top + 8]

    # Subtle warm wood bounce directly on pier planks under the lantern
    for dx in range(-8, 9):
        px = lx + dx
        if x0 <= px <= x1:
            if abs(dx) < 4:
                set_px(mid, px, pier_y, (*hex_rgb("#9e6230"), 255))
            elif abs(dx) < 8:
                set_px(mid, px, pier_y, (*hex_rgb("#623d23"), 255))

    # 4) Dark pine rowboat moored beside the pier with crisp moonlight gunwale rim & warm bow catch!
    bx = x0 + 26
    by = pier_y + 13
    boat_len = 38
    # Softly sagging mooring rope from pier bollard to boat bow
    draw_line(mid, x0 + 18, pier_y - 1, bx + 4, by + 1, (*hex_rgb("#5b5048"), 255))
    draw_line(mid, x0 + 18, pier_y, bx - 1, by + 2, (*hex_rgb("#312824"), 255))

    hull_dark = hex_rgb("#1c1512")
    hull_mid = hex_rgb("#3d2a20")
    hull_hi = hex_rgb("#6a4a36")
    hull_warm = hex_rgb("#8f5d38")
    inside_dark = hex_rgb("#100e14")

    hull_pts = [
        (bx - 3, by),
        (bx + boat_len + 2, by + 1),
        (bx + boat_len - 1, by + 8),
        (bx + 6, by + 9),
    ]
    fill_polygon(mid, hull_pts, (*hull_dark, 255))
    for yy in range(by, by + 10):
        for xx in range(bx - 3, bx + boat_len + 3):
            if 0 <= yy < h and 0 <= xx < w and mid[yy, xx, 3] > 128:
                water_mask[yy, xx] = 0

    # Shaded strake planking courses along hull side + warm lantern glint on bow curve
    for xx in range(bx + 2, bx + boat_len):
        c_strake = hull_warm if xx < bx + 8 else hull_mid
        set_px(mid, xx, by + 3, (*c_strake, 255))
        set_px(mid, xx, by + 4, (*hull_mid, 255))
        set_px(mid, xx, by + 5, (*hull_dark, 255))
        set_px(mid, xx, by + 7, (*hex_rgb("#110e10"), 255))
    # Interior cockpit depression & wooden benches (thwarts)
    fill_rect(mid, bx + 3, by + 1, boat_len - 5, 2, (*inside_dark, 255))
    for tx in (bx + 9, bx + 19, bx + 29):
        fill_rect(mid, tx, by + 1, 3, 2, (*hull_hi, 255))
        set_px(mid, tx, by + 1, (*snow_hi, 255))
        set_px(mid, tx + 1, by + 1, (*snow_mid, 255))
    # Crisp moonlit curved gunwale rim + snow dusting on bow & stern
    draw_line(mid, bx - 3, by, bx + boat_len + 2, by + 1, (*hull_hi, 255))
    draw_line(mid, bx - 3, by - 1, bx + 9, by, (*snow_hi, 255))
    draw_line(mid, bx + 25, by, bx + boat_len + 1, by, (*snow_mid, 255))
    # Subtle warm bow tip rim facing lantern
    set_px(mid, bx - 2, by + 1, (*hull_warm, 255))
    set_px(mid, bx - 1, by + 2, (*hull_warm, 255))
    # Stowed wooden oar resting diagonally inside cockpit
    draw_line(mid, bx + 6, by + 1, bx + 28, by + 2, (*hex_rgb("#88674c"), 255))

    # Crisp dark contact shadow + faint pale elliptical ripple grounding the rowboat in water
    for xx in range(bx + 2, bx + boat_len + 1):
        if by + 9 < h:
            set_px(mid, xx, by + 9, (*hex_rgb("#060b16"), 230))
        if by + 10 < h and (xx % 2 == 0):
            set_px(mid, xx, by + 10, (*hex_rgb("#2e4666"), 165))
    for dx in (-5, -4, boat_len + 2, boat_len + 3):
        xx = bx + dx
        if 0 <= xx < w and by + 8 < h:
            set_px(mid, xx, by + 8, (*hex_rgb("#3f5a7c"), 140))

    # Keep lantern glow radius tighter & crisp so it illuminates pier/air cleanly without speckling distant hills
    warm_centers = [(float(lx), float(post_top + 8), 22.0, (255, 165, 62))]
    return lantern_anchor, warm_centers


def _draw_foreground_corners(fg: np.ndarray, water_mask: np.ndarray, is_land: bool) -> None:
    """Refined dark snowy boulders, gracefully arching winter reeds & subtle corner spruce boughs."""
    h, w = fg.shape[:2]
    reed_dark = hex_rgb("#060c16")
    reed_mid = hex_rgb("#142236")
    reed_tip = hex_rgb("#3c5678")

    if is_land:
        boulders = [(12, h + 1, 22, 14, 51), (42, h + 2, 12, 8, 52), (w - 14, h + 1, 24, 15, 53), (w - 46, h + 2, 12, 8, 54)]
        reed_clusters = [(14, h - 8, 5), (36, h - 5, 4), (w - 16, h - 8, 5), (w - 38, h - 5, 4)]
    else:
        boulders = [(10, h + 1, 18, 13, 61), (34, h + 2, 10, 7, 62), (w - 12, h + 1, 20, 14, 63), (w - 38, h + 2, 10, 7, 64)]
        reed_clusters = [(10, h - 8, 4), (28, h - 5, 3), (w - 12, h - 8, 4), (w - 30, h - 5, 3)]

    for cx, cy, rx, ry, seed in boulders:
        _draw_rock(fg, cx, cy, rx, ry, seed=seed, snow_cap=True)
        for dy in range(-ry, ry + 1):
            for dx in range(-rx, rx + 1):
                if (dx / max(1.0, rx)) ** 2 + (dy / max(1.0, ry)) ** 2 <= 0.96:
                    yy, xx = cy + dy, cx + dx
                    if 0 <= yy < h and 0 <= xx < w:
                        water_mask[yy, xx] = 0

    # Gracefully curving reeds tucked neatly in lower corners (never poking into center lake reflection!)
    rng = np.random.default_rng(707 if is_land else 808)
    for cx, by, cnt in reed_clusters:
        is_left = cx < w // 2
        for _ in range(cnt):
            rx = cx + int(rng.integers(-8, 9))
            rh = int(rng.integers(12, 24 if is_land else 28))
            lean = int(rng.integers(2, 7)) * (1 if is_left else -1)
            steps = max(4, rh // 3)
            px, py = rx, by
            for s in range(1, steps + 1):
                t = s / steps
                nx = int(round(rx + lean * (t * t)))
                ny = int(round(by - rh * t))
                col = reed_tip if t > 0.85 else (reed_mid if t > 0.45 else reed_dark)
                draw_line(fg, px, py, nx, ny, (*col, 255))
                px, py = nx, ny
            if rng.random() > 0.65:
                fill_rect(fg, px, py + 2, 2, 3, (*hex_rgb("#1c191a"), 255))

    # Subtle dark framing pine tips hugging extreme bottom corners
    tip_h = 58 if is_land else 72
    draw_pine_tree(
        fg,
        cx=2 if is_land else 1,
        base_y=h + 26,
        height=tip_h,
        half_w=17 if is_land else 15,
        dark_rgb=hex_rgb("#040910"),
        mid_rgb=hex_rgb("#091321"),
        snow_rgb=hex_rgb("#5a7596"),
        seed=901,
        snow_amount=0.38,
        rim_rgb=hex_rgb("#314a6a"),
        rim_side=1,
        trunk_rgb=None,
    )
    draw_pine_tree(
        fg,
        cx=w - 3 if is_land else w - 2,
        base_y=h + 28,
        height=tip_h + 4,
        half_w=18 if is_land else 16,
        dark_rgb=hex_rgb("#040910"),
        mid_rgb=hex_rgb("#091321"),
        snow_rgb=hex_rgb("#5a7596"),
        seed=902,
        snow_amount=0.40,
        rim_rgb=hex_rgb("#314a6a"),
        rim_side=-1,
        trunk_rgb=None,
    )


def _draw_static_chimney_smoke(rgb: np.ndarray, anchor: Sequence[int], seed: int = 99) -> np.ndarray:
    """Soft pixel-art curling chimney smoke trail drifting right in calm midnight air."""
    out = rgb.copy()
    h, w = out.shape[:2]
    b = bayer_tile(h, w)
    cx, cy = float(anchor[0]), float(anchor[1])
    steps = 42
    for i in range(steps):
        t = i / max(1, steps - 1)
        px = cx + (t ** 1.25) * 24.0 + math.sin(t * 8.0 + seed) * (1.2 + t * 2.2)
        py = cy - 1.5 - t * 48.0
        rad = 1.9 + t * 4.8
        alpha = ((1.0 - t) ** 1.2) * 0.56
        base_col = np.array([156, 178, 210], dtype=np.float32) * (0.78 + 0.22 * (1 - t))
        if i < 7:
            base_col = base_col * 0.60 + np.array([228, 178, 128], dtype=np.float32) * 0.40
        x0, x1 = max(0, int(px - rad - 1)), min(w, int(px + rad + 2))
        y0, y1 = max(0, int(py - rad - 1)), min(h, int(py + rad + 2))
        for y in range(y0, y1):
            for x in range(x0, x1):
                d = math.hypot(x - px, y - py) / rad
                if d <= 1.0 and ((1.0 - d) * alpha * 2.0) > b[y, x]:
                    mix = min(0.50, alpha)
                    out[y, x] = np.clip(
                        np.round(out[y, x].astype(np.float32) * (1.0 - mix) + base_col * mix), 0, 255
                    ).astype(np.uint8)
    return out


def _draw_gentle_snow(
    rgb: np.ndarray,
    seed: int,
    count: int = 110,
    warm_centers: Sequence[tuple[float, float, float, Sequence[int]]] = (),
) -> np.ndarray:
    """Delicate serene falling snow: mostly crisp 1px flakes, rare subtle 2px soft flakes."""
    out = rgb.copy()
    h, w = out.shape[:2]
    rng = np.random.default_rng(seed)
    for _ in range(count):
        x = int(rng.integers(2, w - 2))
        y = int(rng.integers(2, h - 2))
        roll = float(rng.random())
        base_col = np.array([196, 216, 240], dtype=np.float32) if roll < 0.72 else np.array([235, 244, 255], dtype=np.float32)
        if roll < 0.48:
            base_col *= 0.54
        for cx, cy, cr, wcol in warm_centers:
            d = math.hypot(x - cx, y - cy)
            if d < cr:
                mix = (1.0 - d / cr) * 0.72
                base_col = base_col * (1.0 - mix) + np.array(wcol, dtype=np.float32) * mix
        col = tuple(int(np.clip(c, 0, 255)) for c in base_col)
        if roll > 0.95:
            # Occasional delicate soft 1px cross flake
            set_px(out, x, y, col)
            dim = tuple(int(c * 0.45) for c in col)
            for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                set_px(out, x + dx, y + dy, dim)
        elif roll > 0.90:
            fill_rect(out, x, y, 2, 2, tuple(int(c * 0.85) for c in col))
        else:
            set_px(out, x, y, col)
    return out


def _add_moon_water_shimmer(rgb: np.ndarray, water_mask: np.ndarray, moon_x: int, water_y: int) -> np.ndarray:
    """Delicate vertical broken moonlight glints across open dark lake water."""
    out = rgb.copy()
    h, w = out.shape[:2]
    b = bayer_tile(h, w)
    for y in range(water_y + 2, h):
        dy = y - water_y
        t = dy / max(1, h - water_y)
        spread = 8 + t * 28
        if (dy % 3) == 1:
            continue
        wave = math.sin(dy * 0.55) * 3.5
        for x in range(max(0, int(moon_x - spread)), min(w, int(moon_x + spread))):
            if water_mask[y, x] < 128:
                continue
            d = abs(x - (moon_x + wave)) / max(1.0, spread)
            if d < 1.0:
                intens = (1.0 - d) ** 1.8 * (0.68 - 0.35 * t)
                if b[y, x] < intens:
                    glint = (148, 178, 218) if d < 0.35 else (66, 94, 134)
                    out[y, x] = np.clip(
                        np.round(out[y, x].astype(np.float32) * 0.48 + np.array(glint, dtype=np.float32) * 0.52),
                        0,
                        255,
                    ).astype(np.uint8)
    return out


def build_orientation(orient: str) -> None:
    is_land = orient == "land"
    w, h, out_dir = scene_dirs(SLUG, orient)

    # --- Layer 1: Sky + Moon + Stars + Layered Alpine Mountains ---
    sky, stars, anchors = _draw_sky_and_mountains(w, h, orient)
    water_y = anchors["water_y"]
    moon_x = anchors["moon"][0]

    # --- Layer 2: Mid (Far Treeline, Snowy Banks, Pines, Cabin, Pier, Boat) ---
    mid = new_rgba(w, h)
    water_mask = np.zeros((h, w), dtype=np.uint8)
    bank_y = _compute_bank_profile(w, water_y, is_land)

    # Cabin anchor position
    if is_land:
        cabin_x_left = 304
        cabin_base_y = int(round(bank_y[346])) - 10
        pier_start_x, pier_end_x, pier_y = 302, 208, water_y + 10
        skip_far = (290, 412)
    else:
        cabin_x_left = 138
        cabin_base_y = int(round(bank_y[178])) - 10
        # End pier at x=82 so amber lantern (x~81) clears silver moon shimmer (x=62)!
        pier_start_x, pier_end_x, pier_y = 134, 82, water_y + 10
        skip_far = (128, 240)

    # Far shore dark spruce line
    _draw_distant_treeline(mid, w, water_y, seed=41 if is_land else 51, skip_x=skip_far)

    # Snowy shoreline promontories & boulders + base open water_mask
    _draw_snowy_banks(mid, water_mask, bank_y, water_y, is_land)

    # Hero framing Nordic spruces wrapping left bay and right cabin grove (behind cabin first)
    if is_land:
        bg_pines = [
            # Left bay forest grove
            (18, 198, 68, 19, 1001, 0.72),
            (40, 196, 56, 16, 1002, 0.65),
            (58, 192, 42, 13, 1003, 0.60),
            (76, 192, 50, 15, 1004, 0.68),
            (96, 190, 34, 11, 1005, 0.56),
            (114, 191, 28, 10, 1006, 0.50),
            # Cozy trees tucked behind cabin left/right
            (284, 192, 46, 14, 1007, 0.66),
            (300, 189, 36, 11, 1008, 0.58),
            (404, 192, 54, 16, 1009, 0.70),
            (428, 196, 70, 20, 1010, 0.74),
            (454, 199, 60, 18, 1011, 0.68),
            (478, 202, 76, 22, 1012, 0.75),
            (500, 204, 62, 18, 1013, 0.66),
        ]
    else:
        bg_pines = [
            # Left bay forest framing
            (12, 358, 76, 21, 2001, 0.72),
            (32, 354, 60, 17, 2002, 0.64),
            (52, 351, 46, 14, 2003, 0.58),
            (70, 350, 36, 11, 2004, 0.52),
            # Cabin grove
            (122, 350, 48, 14, 2005, 0.64),
            (226, 352, 62, 18, 2006, 0.70),
            (248, 358, 82, 22, 2007, 0.76),
            (272, 362, 68, 19, 2008, 0.70),
        ]
    for cx, by, ph, hw, seed, sn in bg_pines:
        draw_pine_tree(
            mid,
            cx=cx,
            base_y=by,
            height=ph,
            half_w=hw,
            dark_rgb=hex_rgb("#07101b"),
            mid_rgb=hex_rgb("#0f1e30"),
            snow_rgb=hex_rgb("#a8bfd6"),
            seed=seed,
            snow_amount=sn,
            rim_rgb=hex_rgb("#48658a"),
            rim_side=-1,
        )

    # Hero Log Cabin!
    chimney_anchor, windows, cabin_warm = _draw_log_cabin(mid, cabin_x_left, cabin_base_y, seed=77 if is_land else 88)

    # Wooden pier, lantern post, and moored dark pine rowboat
    lantern_anchor, pier_warm = _draw_pier_and_boat(mid, water_mask, pier_start_x, pier_end_x, pier_y)

    # Tiny cozy warm rim flecks on the right-edge pine closest to the cabin window glow
    near_pine_x = cabin_x_left + 100
    for y in range(cabin_base_y - 44, cabin_base_y - 6):
        for x in range(max(0, near_pine_x - 18), min(w, near_pine_x - 2)):
            if mid[y, x, 3] > 200 and mid[y, x, 0] < 45 and ((x + y) % 3 == 0):
                d = math.hypot(x - (cabin_x_left + 72), y - (cabin_base_y - 16))
                if d < 24:
                    mid[y, x, :3] = (min(255, int(mid[y, x, 0]) + 42), min(255, int(mid[y, x, 1]) + 22), mid[y, x, 2])

    # --- Layer 3: Foreground corner boulders, reeds & subtle pine tips ---
    fg = new_rgba(w, h)
    _draw_foreground_corners(fg, water_mask, is_land)

    # Populate meta.json anchors
    anchors["chimney"] = [int(chimney_anchor[0]), int(chimney_anchor[1])]
    anchors["lantern"] = [int(lantern_anchor[0]), int(lantern_anchor[1])]
    anchors["windows"] = [[int(a) for a in win] for win in windows]

    meta = {
        "scene": SLUG,
        "orient": orient,
        "width": w,
        "height": h,
        "layers": {
            "sky": save_layer(sky, out_dir, "sky"),
            "mid": save_layer(mid, out_dir, "mid"),
            "water_mask": save_layer(water_mask, out_dir, "water_mask"),
            "fg": save_layer(fg, out_dir, "fg"),
        },
        "stars": stars,
        "anchors": anchors,
    }
    save_meta(out_dir, meta)

    # --- Compose crisp static wallpaper (with glows, reflections, smoke, snow) ---
    comp = composite_rgba_over_rgb(sky, mid)

    # Subtle restrained warm Bayer glows around windows & pier lantern (keeps snowy roofs crisp & logs clean!)
    all_warm = cabin_warm + pier_warm
    for wx, wy, wr, wcol in all_warm:
        if wr <= 23.0:
            # Pier lantern or smaller gable window: tight focused glow
            strength = 0.42 if (abs(wx - lantern_anchor[0]) < 2.0) else 0.24
            rad = wr * 0.92
        else:
            strength = 0.26
            rad = wr * 0.78
        comp = bayer_radial_glow(comp, wx, wy, rad, rad * 0.85, wcol, strength=strength, falloff=2.25)

    # Subtle curling pixel chimney smoke trail
    comp = _draw_static_chimney_smoke(comp, chimney_anchor, seed=99 if is_land else 199)

    # Mirror lake pixel reflections clipped strictly inside water_mask
    comp = apply_static_water_reflection(
        comp,
        water_y0=water_y,
        water_y1=h,
        water_mask=water_mask,
        seed=7 if is_land else 13,
        ripple_amp=2.0,
        tint_rgb=(4, 10, 22),
        refl_strength=0.62,
    )

    # Gentle silver moonlight shimmer path on water under moon X
    comp = _add_moon_water_shimmer(comp, water_mask, moon_x=moon_x, water_y=water_y)

    # Direct warm amber ripple column directly beneath the pier lantern on the lake
    lx, ly = lantern_anchor
    b = bayer_tile(h, w)
    for y in range(pier_y + 4, min(h, pier_y + 58)):
        dy = y - (pier_y + 4)
        t = dy / 54.0
        spread = 3.2 + t * 4.6
        wave = math.sin(dy * 0.68) * 1.4
        for x in range(max(0, int(lx - spread)), min(w, int(lx + spread + 1))):
            if water_mask[y, x] < 128:
                continue
            d = abs(x - (lx + wave)) / max(1.0, spread)
            if d < 1.0 and b[y, x] < (1.0 - d) * (1.0 - t * 0.62) * 0.90:
                glint = (255, 206, 114) if d < 0.42 else (178, 102, 36)
                comp[y, x] = np.clip(
                    np.round(comp[y, x].astype(np.float32) * 0.34 + np.array(glint, dtype=np.float32) * 0.66),
                    0,
                    255,
                ).astype(np.uint8)

    # Composite crisp foreground boulders/reeds/corner boughs over reflected lake
    comp = composite_rgba_over_rgb(comp, fg)

    # Delicate serene falling snow (mostly crisp 1px flakes, tinted warm near windows & lantern)
    comp = _draw_gentle_snow(
        comp,
        seed=555 if is_land else 666,
        count=118 if is_land else 128,
        warm_centers=all_warm,
    )

    out_png = export_wallpaper_pair(comp, SLUG, orient)
    print(f"[{SLUG}:{orient}] saved layers -> {out_dir} | static -> {out_png} ({w*5}x{h*5})")


def main() -> None:
    build_orientation("land")
    build_orientation("port")


if __name__ == "__main__":
    main()
