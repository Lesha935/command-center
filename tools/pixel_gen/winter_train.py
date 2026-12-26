"""Pixel Art Generator: winter_train ("Ночной экспресс в лесу").

Minimalist cozy alpine night train crossing a monumental stone arched viaduct.
Pure OLED #000000 upper zenith, Bayer 4x4 ordered dithering, zero blur.

Outputs:
  - D:\\CommandCenter\\web\\live\\pixel\\assets\\winter_train\\{land,port}\\{sky,mid_back,viaduct,fg}.png
  - D:\\CommandCenter\\web\\live\\pixel\\assets\\winter_train\\{land,port}\\meta.json
  - D:\\CommandCenter\\wallpapers\\originals\\pixel_winter_train_{land,port}.png (exact 5x NEAREST)
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pixel_lib as pl


def _draw_alpine_peak(
    rgb: np.ndarray,
    summit_x: float,
    summit_y: float,
    base_y: float,
    left_span: float,
    right_span: float,
    palette: dict[str, tuple[int, int, int]],
    seed: int,
    ridge_lean: float = -0.10,
) -> None:
    """Draw a sculptural faceted alpine peak with crisp angular ridges & connected granite strata.

    Moon is on the upper-right: right flank catches pale-blue moonlight & snowfields,
    left flank stays in cool indigo shadow with subtle snow couloirs.
    """
    h, w = rgb.shape[:2]
    b = pl.bayer_tile(h, w)

    peak_h = max(12.0, base_y - summit_y)
    steps = int(peak_h) + 2
    n_l = pl.fbm1d(steps, seed=seed + 3, octaves=3, base_freq=4.0)
    n_r = pl.fbm1d(steps, seed=seed + 11, octaves=3, base_freq=3.8)
    n_s = pl.fbm1d(steps, seed=seed + 23, octaves=3, base_freq=3.2)
    tex = pl.fbm2d(h, w, seed=seed + 41, octaves=3, scale=20.0)
    # Fine high-freq noise along diagonal slope coordinate for realistic crags & snow couloirs
    crag = pl.fbm2d(h, w, seed=seed + 71, octaves=2, scale=9.0)

    y0 = max(0, int(round(summit_y)))
    y1 = min(h, int(round(base_y)))

    for y in range(y0, y1):
        t = (y - summit_y) / peak_h
        idx = min(steps - 1, max(0, y - y0))
        # Straight-to-slightly-flared alpine profile (zero rounded shark-fin curve!)
        spread_l = t * (0.94 + 0.16 * t)
        spread_r = t * (0.96 + 0.14 * t)
        jag_l = (n_l[idx] - 0.5) * left_span * 0.14 * min(1.0, t * 2.5)
        jag_r = (n_r[idx] - 0.5) * right_span * 0.14 * min(1.0, t * 2.5)
        lx = int(round(summit_x - left_span * spread_l + jag_l))
        rx = int(round(summit_x + right_span * spread_r + jag_r))
        if rx < lx:
            continue

        # Angular ridge spine dividing shadow flank (left) from moonlit flank (right)
        arete_x = summit_x + ridge_lean * peak_h * t + (n_s[idx] - 0.5) * (6.0 + 10.0 * t)
        for x in range(max(0, lx), min(w, rx + 1)):
            # Diagonal granite/snow strata flowing naturally away from the ridge spine
            dx_from_arete = x - arete_x
            tv = tex[y, x]
            cv = crag[y, x]

            if x == rx:
                rgb[y, x] = palette["rim"]
                continue
            if x == lx:
                rgb[y, x] = palette["shadow_edge"]
                continue

            if x >= arete_x:
                dx_n = dx_from_arete / max(1.0, rx - arete_x)
                # Crisp moonlit spine highlight
                if dx_from_arete < 1.5 and t < 0.85:
                    rgb[y, x] = palette["rim"]
                    continue
                # Diagonal ridge-following snow line: deep granite rises cleanly from bottom-right!
                snow_depth = 0.62 - 0.16 * dx_n + (tv - 0.5) * 0.34
                # Diagonal rock ridges connecting from lower base upward (never isolated holes)
                strata = math.sin((dx_from_arete * 0.18 - (y - y0) * 0.11) + tv * 1.8)
                rock_zone = (t > snow_depth) or (t > 0.36 and strata > 0.72 and cv > 0.52 and dx_n > 0.16)
                if rock_zone:
                    rgb[y, x] = palette["mid"] if (strata > 0.1 or tv > b[y, x] * 0.55 + 0.32) else palette["shadow"]
                else:
                    # Layered snow luminance from bright summit/ridge crest down to cool snow mid
                    lum = (1.0 - t * 0.78) * 0.65 + (1.0 - dx_n * 0.48) * 0.35 + (tv - 0.5) * 0.28
                    if lum > b[y, x] * 0.45 + 0.48:
                        rgb[y, x] = palette["snow_lit"]
                    elif lum > b[y, x] * 0.55 + 0.20:
                        rgb[y, x] = palette["snow_mid"]
                    else:
                        rgb[y, x] = palette["snow_shadow"]
            else:
                dx_n = (-dx_from_arete) / max(1.0, arete_x - lx)
                # Subtle diagonal snow couloirs draping down the shadowed left slope
                couloir = math.sin((dx_from_arete * 0.22 + (y - y0) * 0.10) + tv * 1.5)
                if t < 0.54 and dx_n < 0.62 and couloir > 0.58 and cv > 0.46 and tv > b[y, x] * 0.5 + 0.25:
                    rgb[y, x] = palette["snow_shadow"]
                elif t < 0.34 and dx_n < 0.40 and tv > b[y, x] * 0.7 + 0.36:
                    rgb[y, x] = palette["mid"]
                else:
                    rgb[y, x] = palette["shadow"]


def _build_sky(w: int, h: int, orient: str) -> tuple[np.ndarray, list[list[float]], tuple[int, int, int]]:
    """Build sky.png: pure OLED #000000 upper zenith, Bayer gradient, stars, crescent moon, alpine peaks."""
    if orient == "land":
        stops = [
            (0.00, (0, 0, 0)),
            (0.20, (0, 0, 0)),
            (0.32, (4, 7, 18)),
            (0.47, (11, 18, 36)),
            (0.62, (22, 32, 56)),
            (1.00, (16, 25, 45)),
        ]
        moon = (394, 48, 17)
        star_count, star_max_y, hero_stars = 92, 132, 6
    else:
        stops = [
            (0.00, (0, 0, 0)),
            (0.24, (0, 0, 0)),
            (0.36, (4, 7, 18)),
            (0.49, (11, 18, 36)),
            (0.61, (22, 32, 56)),
            (1.00, (15, 24, 42)),
        ]
        moon = (212, 84, 19)
        star_count, star_max_y, hero_stars = 100, 224, 7

    sky = pl.bayer_gradient_v(w, h, stops, dither_zone=0.92)
    sky[0 : (28 if orient == "land" else 56), :] = (0, 0, 0)

    mx, my, mr = moon
    stars = pl.draw_stars(
        sky,
        seed=2026 if orient == "land" else 2027,
        count=star_count,
        max_y=star_max_y,
        hero_count=hero_stars,
        min_y=8,
        avoid_circle=(mx, my, mr + 18),
    )

    sky = pl.draw_moon(
        sky,
        cx=mx,
        cy=my,
        r=mr,
        lit_rgb=(236, 243, 255),
        mid_rgb=(184, 202, 228),
        crater_rgb=(140, 158, 190),
        shadow_rgb=(2, 4, 10),
        crescent_offset=0.52,
        halo_rgb=(22, 36, 62),
        halo_strength=0.44,
    )

    far_pal = {
        "shadow": (11, 18, 34),
        "shadow_edge": (15, 24, 44),
        "mid": (21, 33, 55),
        "snow_shadow": (44, 65, 96),
        "snow_mid": (74, 102, 136),
        "snow_lit": (112, 144, 180),
        "rim": (166, 194, 226),
    }
    mid_pal = {
        "shadow": (8, 14, 27),
        "shadow_edge": (12, 20, 36),
        "mid": (16, 26, 46),
        "snow_shadow": (32, 48, 74),
        "snow_mid": (52, 74, 104),
        "snow_lit": (80, 108, 142),
        "rim": (128, 158, 194),
    }

    if orient == "land":
        sky = pl.bayer_radial_glow(sky, 256, 158, 220, 74, (14, 24, 44), strength=0.42, falloff=1.7)
        # Back-to-front sculpted alpine summits leaving an open saddle behind the center viaduct!
        _draw_alpine_peak(sky, 178, 102, 182, 74, 66, far_pal, seed=110, ridge_lean=-0.10)
        _draw_alpine_peak(sky, 326, 98, 184, 72, 76, far_pal, seed=112, ridge_lean=-0.16)
        _draw_alpine_peak(sky, 46, 68, 186, 86, 90, far_pal, seed=114, ridge_lean=-0.18)
        _draw_alpine_peak(sky, 120, 84, 186, 64, 72, far_pal, seed=116, ridge_lean=-0.12)
        _draw_alpine_peak(sky, 396, 82, 188, 72, 74, far_pal, seed=118, ridge_lean=-0.14)
        _draw_alpine_peak(sky, 468, 66, 188, 84, 92, far_pal, seed=120, ridge_lean=-0.20)
        # Closer flanking dark mountain shoulders
        _draw_alpine_peak(sky, 14, 104, 200, 76, 96, mid_pal, seed=130, ridge_lean=-0.08)
        _draw_alpine_peak(sky, 500, 98, 200, 98, 78, mid_pal, seed=132, ridge_lean=-0.14)
    else:
        sky = pl.bayer_radial_glow(sky, 144, 290, 150, 96, (14, 24, 44), strength=0.42, falloff=1.7)
        _draw_alpine_peak(sky, 146, 206, 336, 76, 74, far_pal, seed=210, ridge_lean=-0.14)
        _draw_alpine_peak(sky, 76, 174, 342, 82, 78, far_pal, seed=212, ridge_lean=-0.16)
        _draw_alpine_peak(sky, 218, 168, 342, 78, 88, far_pal, seed=214, ridge_lean=-0.18)
        _draw_alpine_peak(sky, 10, 146, 354, 70, 98, far_pal, seed=216, ridge_lean=-0.12)
        _draw_alpine_peak(sky, 282, 142, 354, 96, 72, far_pal, seed=218, ridge_lean=-0.16)
        # Closer flanking dark mountain shoulders framing the portrait gorge
        _draw_alpine_peak(sky, -6, 224, 372, 68, 92, mid_pal, seed=230, ridge_lean=-0.08)
        _draw_alpine_peak(sky, 294, 216, 372, 92, 68, mid_pal, seed=232, ridge_lean=-0.12)

    return sky, stars, moon


def _build_mid_back(w: int, h: int, orient: str) -> tuple[np.ndarray, int, int]:
    """Build mid_back.png: crisp layered alpine gorge with anchored pine ridges & frozen creek."""
    rgba = pl.new_rgba(w, h)
    b = pl.bayer_tile(h, w)

    if orient == "land":
        tree_line_y = 178
        gorge_y = 224
        # Pale misty atmospheric gorge backdrop BEHIND distant pines (makes silhouettes pop cleanly!)
        for y in range(160, h):
            t = (y - 160) / max(1, h - 160)
            for x in range(w):
                if y < 176:
                    if (y - 160) / 16.0 > b[y, x] * 0.92 + 0.08:
                        rgba[y, x] = (17, 27, 46, 255)
                elif y < 228:
                    rgba[y, x] = (20, 32, 54, 255) if t < b[y, x] * 0.35 + 0.55 else (16, 26, 44, 255)
                else:
                    rgba[y, x] = (15, 25, 42, 255)

        # Far receding solid pine hillside (anchored solidly to bottom — zero floating trees!)
        slope_noise = pl.fbm1d(w, seed=401, octaves=3, base_freq=4.0)
        for x in range(w):
            dist_c = abs(x - 256) / 256.0
            hy = int(round(202 - (dist_c ** 1.32) * 38 + (slope_noise[x] - 0.5) * 7))
            for y in range(max(0, hy), h):
                rgba[y, x] = (13, 21, 36, 255)

        rng = np.random.default_rng(412)
        for px in range(2, w - 1, 6):
            x = px + int(rng.integers(-2, 3))
            dist_c = abs(x - 256) / 256.0
            by = int(round(205 - (dist_c ** 1.32) * 36 + (slope_noise[min(w - 1, max(0, x))] - 0.5) * 6))
            ph = int(rng.integers(18, 29))
            pw = max(4, int(ph * 0.34))
            pl.draw_pine_tree(
                rgba,
                x,
                by + 5,
                ph,
                pw,
                dark_rgb=(12, 20, 35),
                mid_rgb=(19, 31, 51),
                snow_rgb=(46, 68, 98),
                seed=1000 + px,
                snow_amount=0.38,
                trunk_rgb=None,
            )

        # Subtle cool low fog veil right over the far slope base for real valley separation
        fog = pl.new_rgba(w, h)
        for y in range(202, 236):
            t = (y - 202) / 34.0
            af = math.sin(t * math.pi) * 0.34
            for x in range(w):
                if af > b[y, x] * 0.85 + 0.10:
                    fog[y, x] = (26, 40, 64, 185)
        rgba[:, :] = pl.composite_rgba_over_rgba(rgba, fog)

        # Snow-covered valley floor sweeping organically into a frozen meandering creek
        floor_noise = pl.fbm1d(w, seed=423, octaves=3, base_freq=4.8)
        for x in range(w):
            dist_c = abs(x - 256) / 256.0
            fy = int(round(234 - (dist_c ** 1.38) * 32 + (floor_noise[x] - 0.5) * 6))
            for y in range(max(0, fy), h):
                dy = y - fy
                t = dy / max(1, h - fy)
                if dy == 0:
                    col = (88, 114, 148)
                elif dy < 3:
                    col = (56, 78, 108) if b[y, x] < 0.72 else (36, 54, 80)
                else:
                    col = (34, 50, 74) if t < b[y, x] * 0.65 + 0.22 else (21, 33, 52)
                rgba[y, x] = (*col, 255)

        # Draw organic meandering frozen creek disappearing around a left bend behind a snow knoll!
        creek_start = 228
        for y in range(creek_start, h):
            prog = (y - creek_start) / max(1, h - creek_start)
            cx = 240 + (prog ** 0.72) * 18.0 + math.sin(prog * 3.8) * 14.0
            hw = 1.2 + (prog ** 1.32) * 17.5
            x0, x1 = max(0, int(cx - hw - 2)), min(w, int(cx + hw + 3))
            for x in range(x0, x1):
                d = abs(x - cx)
                if d <= hw:
                    edge = d / max(1.0, hw)
                    if edge > 0.84:
                        col = (122, 150, 184)
                    elif ((y * 7 + x) % 19 == 0) or (abs(x - (cx + hw * 0.22)) < hw * 0.24 and b[y, x] > 0.42):
                        col = (94, 124, 158)
                    elif (y % 4 == 0 and b[y, x] > 0.55):
                        col = (58, 84, 116)
                    else:
                        col = (26, 42, 66)
                    rgba[y, x] = (*col, 255)
        # Soft snow knoll shoulder tucking the upper creek bend naturally into the valley pines
        for x in range(218, 286):
            knoll_y = int(round(229 + 0.004 * ((x - 266) ** 2)))
            for y in range(knoll_y, min(h, knoll_y + 12)):
                dy = y - knoll_y
                if x < 246 + (dy * 0.8):
                    col = (84, 110, 144) if dy == 0 else ((42, 62, 90) if dy < 3 else (24, 37, 58))
                    if y < 238:
                        rgba[y, x] = (*col, 255)

        # Closer grounded dark pine silhouettes framing behind outer piers (open center view!)
        for px in range(4, w - 3, 10):
            if 222 < px < 290:
                continue
            x = px + int(rng.integers(-3, 4))
            dist_c = abs(x - 256) / 256.0
            by = int(round(244 - (dist_c ** 1.38) * 30 + (floor_noise[min(w - 1, max(0, x))] - 0.5) * 5))
            ph = int(rng.integers(24, 42))
            pw = max(6, int(ph * 0.35))
            pl.draw_pine_tree(
                rgba,
                x,
                by + 10,
                ph,
                pw,
                dark_rgb=(10, 17, 31),
                mid_rgb=(16, 27, 45),
                snow_rgb=(64, 90, 122),
                seed=2000 + px,
                snow_amount=0.52,
                rim_rgb=(96, 126, 162),
                rim_side=1,
                trunk_rgb=(18, 16, 20),
            )
    else:
        tree_line_y = 326
        gorge_y = 406
        for y in range(296, h):
            t = (y - 296) / max(1, h - 296)
            for x in range(w):
                if y < 326:
                    if (y - 296) / 30.0 > b[y, x] * 0.9 + 0.08:
                        rgba[y, x] = (18, 29, 49, 255)
                elif y < 408:
                    rgba[y, x] = (23, 37, 61, 255) if t < b[y, x] * 0.4 + 0.55 else (18, 30, 50, 255)
                else:
                    rgba[y, x] = (16, 27, 45, 255)

        slope_noise = pl.fbm1d(w, seed=501, octaves=3, base_freq=3.8)
        for x in range(w):
            dist_c = abs(x - 144) / 144.0
            hy = int(round(366 - (dist_c ** 1.25) * 52 + (slope_noise[x] - 0.5) * 9))
            for y in range(max(0, hy), h):
                rgba[y, x] = (13, 21, 36, 255)

        rng = np.random.default_rng(512)
        for px in range(2, w - 1, 7):
            x = px + int(rng.integers(-2, 3))
            dist_c = abs(x - 144) / 144.0
            by = int(round(370 - (dist_c ** 1.25) * 50 + (slope_noise[min(w - 1, max(0, x))] - 0.5) * 8))
            ph = int(rng.integers(26, 44))
            pw = max(5, int(ph * 0.34))
            pl.draw_pine_tree(
                rgba,
                x,
                by + 6,
                ph,
                pw,
                dark_rgb=(12, 20, 35),
                mid_rgb=(19, 31, 51),
                snow_rgb=(46, 68, 98),
                seed=3000 + px,
                snow_amount=0.38,
                trunk_rgb=None,
            )

        fog = pl.new_rgba(w, h)
        for y in range(366, 424):
            t = (y - 366) / 58.0
            af = math.sin(t * math.pi) * 0.34
            for x in range(w):
                if af > b[y, x] * 0.85 + 0.10:
                    fog[y, x] = (26, 40, 64, 185)
        rgba[:, :] = pl.composite_rgba_over_rgba(rgba, fog)

        floor_noise = pl.fbm1d(w, seed=523, octaves=3, base_freq=4.2)
        for x in range(w):
            dist_c = abs(x - 144) / 144.0
            fy = int(round(418 - (dist_c ** 1.35) * 50 + (floor_noise[x] - 0.5) * 7))
            for y in range(max(0, fy), h):
                dy = y - fy
                t = dy / max(1, h - fy)
                if dy == 0:
                    col = (88, 114, 148)
                elif dy < 4:
                    col = (56, 78, 108) if b[y, x] < 0.72 else (36, 54, 80)
                else:
                    col = (34, 50, 74) if t < b[y, x] * 0.65 + 0.22 else (21, 33, 52)
                rgba[y, x] = (*col, 255)

        creek_start = 410
        for y in range(creek_start, h):
            prog = (y - creek_start) / max(1, h - creek_start)
            cx = 128 + (prog ** 0.75) * 18.0 + math.sin(prog * 4.0) * 14.0
            hw = 1.2 + (prog ** 1.32) * 19.0
            x0, x1 = max(0, int(cx - hw - 2)), min(w, int(cx + hw + 3))
            for x in range(x0, x1):
                d = abs(x - cx)
                if d <= hw:
                    edge = d / max(1.0, hw)
                    if edge > 0.85:
                        col = (124, 152, 186)
                    elif ((y * 7 + x) % 21 == 0) or (abs(x - (cx + hw * 0.22)) < hw * 0.24 and b[y, x] > 0.42):
                        col = (94, 124, 158)
                    elif (y % 4 == 0 and b[y, x] > 0.55):
                        col = (58, 84, 116)
                    else:
                        col = (26, 42, 66)
                    rgba[y, x] = (*col, 255)
        for x in range(106, 178):
            knoll_y = int(round(411 + 0.004 * ((x - 156) ** 2)))
            for y in range(knoll_y, min(h, knoll_y + 14)):
                dy = y - knoll_y
                if x < 134 + (dy * 0.9):
                    col = (84, 110, 144) if dy == 0 else ((42, 62, 90) if dy < 3 else (24, 37, 58))
                    if y < 424:
                        rgba[y, x] = (*col, 255)

        for px in range(4, w - 3, 11):
            if 114 < px < 174:
                continue
            x = px + int(rng.integers(-3, 4))
            dist_c = abs(x - 144) / 144.0
            by = int(round(434 - (dist_c ** 1.35) * 48 + (floor_noise[min(w - 1, max(0, x))] - 0.5) * 6))
            ph = int(rng.integers(34, 58))
            pw = max(7, int(ph * 0.34))
            pl.draw_pine_tree(
                rgba,
                x,
                by + 12,
                ph,
                pw,
                dark_rgb=(10, 17, 31),
                mid_rgb=(16, 27, 45),
                snow_rgb=(66, 92, 124),
                seed=4000 + px,
                snow_amount=0.52,
                rim_rgb=(98, 128, 164),
                rim_side=1,
                trunk_rgb=(18, 16, 20),
            )

    return rgba, tree_line_y, gorge_y


def _draw_signal_post(
    rgba: np.ndarray,
    x: int,
    base_y: int,
    post_h: int,
    color_name: str,
) -> tuple[int, int]:
    """Draw a slender crisp iron railway signal post with hooded dim lantern."""
    post_col = (24, 30, 42, 255)
    hi_col = (74, 90, 114, 255)
    top_y = base_y - post_h
    pl.fill_rect(rgba, x - 1, base_y - 2, 3, 3, post_col)
    pl.fill_rect(rgba, x, top_y, 1, post_h, post_col)
    for y in range(top_y + 3, base_y - 2, 3):
        pl.set_px(rgba, x + 1, y, hi_col)
    for y in range(top_y + 5, base_y - 3, 4):
        pl.set_px(rgba, x - 1, y, (42, 52, 70, 255))
    # Signal head housing & snow cap
    pl.fill_rect(rgba, x - 2, top_y - 2, 5, 7, (16, 20, 28, 255))
    pl.fill_rect(rgba, x - 2, top_y - 3, 5, 1, (176, 200, 228, 255))
    pl.fill_rect(rgba, x + 2, top_y - 2, 1, 7, (64, 78, 100, 255))

    lamp_y = top_y + 1
    if color_name == "amber":
        core = (255, 222, 142, 255)
        ring = (218, 140, 52, 225)
        halo = (176, 102, 34, 92)
    else:
        core = (168, 252, 206, 255)
        ring = (62, 202, 130, 225)
        halo = (38, 136, 88, 92)

    for dy in range(-2, 3):
        for dx in range(-2, 3):
            if abs(dx) + abs(dy) <= 2 and (dx, dy) != (0, 0):
                px, py = x + dx, lamp_y + dy
                if 0 <= py < rgba.shape[0] and 0 <= px < rgba.shape[1] and rgba[py, px, 3] == 0:
                    if ((px + py) & 1) == 0:
                        rgba[py, px] = halo
    pl.set_px(rgba, x - 1, lamp_y, ring)
    pl.set_px(rgba, x + 1, lamp_y, ring)
    pl.set_px(rgba, x, lamp_y - 1, ring)
    pl.set_px(rgba, x, lamp_y + 1, ring)
    pl.set_px(rgba, x, lamp_y, core)
    pl.set_px(rgba, x, lamp_y + 3, (32, 38, 48, 255))
    return (x, lamp_y)


def _build_viaduct(w: int, h: int, orient: str) -> tuple[np.ndarray, dict]:
    """Build viaduct.png (RGBA, NO train!): iconic Swiss/Nordic stone arched viaduct."""
    rgba = pl.new_rgba(w, h)
    b = pl.bayer_tile(h, w)

    if orient == "land":
        track_y = 148
        arch_centers = [40, 112, 184, 256, 328, 400, 472]
        rx, ry = 25, 27
        spring_y = 195  # crown = 168 (clean 10px spandrel below corbels!)
        parapet_top = track_y + 1  # 149
        cornice_bot = 155
        belt_ys = [195, 234]
        batter = 0.048
        # Signals placed cleanly OUTSIDE the static train footprint!
        signal_specs = [(42, "amber"), (452, "emerald")]
        signal_h = 26
        seed = 701
    else:
        track_y = 284
        arch_centers = [56, 144, 232]
        rx, ry = 31, 38
        spring_y = 345  # crown = 307
        parapet_top = track_y + 1  # 285
        cornice_bot = 292
        belt_ys = [345, 398, 450]
        batter = 0.044
        # Signals cleanly flanking ahead & behind the static train!
        signal_specs = [(22, "amber"), (258, "emerald")]
        signal_h = 30
        seed = 801

    rng = np.random.default_rng(seed)

    def in_arch_cutout(x: int, y: int, dx_shift: float = 0.0, shrink: float = 0.0) -> bool:
        if y < spring_y - ry + shrink:
            return False
        for acx in arch_centers:
            if y >= spring_y:
                half_open = (rx - shrink) - (y - spring_y) * batter
                if half_open <= 1:
                    continue
                if acx - half_open + dx_shift < x < acx + half_open + dx_shift:
                    return True
            else:
                arx = max(1.0, rx - shrink)
                ary = max(1.0, ry - shrink)
                nx = (x - (acx + dx_shift)) / arx
                ny = (y - spring_y) / ary
                if nx * nx + ny * ny < 1.0:
                    return True
        return False

    course_h = 4
    mortar_col = (19, 26, 38)
    stone_palette = [
        (37, 48, 66),
        (44, 57, 78),
        (51, 65, 88),
        (33, 43, 60),
        (58, 74, 98),
    ]
    stone_grid: dict[tuple[int, int], tuple[int, int, int]] = {}

    def get_stone_col(course: int, x: int) -> tuple[int, int, int]:
        row_shift = (course * 5) % 11
        block_len = 8 if ((course * 3) % 2 == 0) else 10
        bi = (x + row_shift) // block_len
        key = (course, bi)
        if key not in stone_grid:
            stone_grid[key] = stone_palette[int(rng.integers(0, len(stone_palette)))]
        return stone_grid[key]

    def is_mortar(x: int, y: int) -> bool:
        if y % course_h == 0:
            return True
        course = y // course_h
        row_shift = (course * 5) % 11
        block_len = 8 if ((course * 3) % 2 == 0) else 10
        return ((x + row_shift) % block_len) == 0

    # --- 1) Clean dark recessed inner barrel vault (3D arch soffit visible inside left-top curve) ---
    soffit_dx = 6.0 if orient == "land" else 7.0
    soffit_dy = 3.0 if orient == "land" else 4.0
    for y in range(spring_y - ry - 2, h):
        for x in range(w):
            if not in_arch_cutout(x, y):
                continue
            in_back = in_arch_cutout(x, y - int(soffit_dy), dx_shift=soffit_dx)
            if not in_back:
                # Inner barrel vault courses recessed cleanly behind front voussoir
                dark_base = (14, 20, 31) if (y % course_h != 0) else (9, 13, 21)
                near_edge = (not in_arch_cutout(x - 1, y)) or (not in_arch_cutout(x, y - 1))
                col = (24, 33, 48) if near_edge else dark_base
                mist_start = 228 if orient == "land" else 420
                if y > mist_start:
                    mist_t = min(0.55, (y - mist_start) / 70.0)
                    col = tuple(int(round(col[i] * (1 - mist_t) + (20, 31, 49)[i] * mist_t)) for i in range(3))
                rgba[y, x] = (*col, 255)

    # --- 2) Main front viaduct ashlar masonry face ---
    weather_noise = pl.fbm2d(h, w, seed=seed + 37, octaves=3, scale=14.0)
    for y in range(parapet_top, h):
        for x in range(w):
            if in_arch_cutout(x, y):
                continue
            adj_right_air = (x + 1 < w) and in_arch_cutout(x + 1, y)
            adj_left_air = (x - 1 >= 0) and in_arch_cutout(x - 1, y)
            adj_top_air = (y - 1 >= parapet_top) and in_arch_cutout(x, y - 1)

            course = y // course_h
            sc = get_stone_col(course, x)
            if is_mortar(x, y):
                col = mortar_col if ((x + y) % 5 != 0) else tuple(max(0, c - 9) for c in sc)
            else:
                col = sc

            wn = weather_noise[y, x]
            if wn > 0.62 and (y - parapet_top) < 16:
                col = tuple(max(0, int(c * 0.78)) for c in col)
            elif wn < 0.34 and y > spring_y:
                col = tuple(max(0, int(c * 0.84)) for c in col)

            in_voussoir = False
            for acx in arch_centers:
                if y <= spring_y + 2:
                    dx_a = x - acx
                    dy_a = y - spring_y
                    ell = math.sqrt((dx_a / rx) ** 2 + (dy_a / ry) ** 2)
                    if 1.0 <= ell <= (1.17 if orient == "land" else 1.15):
                        ang = math.atan2(dy_a, dx_a)
                        wedge = int((ang + math.pi) / 0.19)
                        if abs(dx_a) <= 2 and y < spring_y - ry * 0.72:
                            col = (88, 108, 136) if abs(dx_a) < 2 else mortar_col
                        elif abs((ang + math.pi) % 0.19) < 0.025:
                            col = mortar_col
                        else:
                            col = (72, 88, 114) if (wedge % 2 == 0) else (52, 66, 88)
                        in_voussoir = True
                        break

            # Monumental raised vertical pier pilasters
            if y >= spring_y:
                for p_i in range(len(arch_centers) - 1):
                    px_mid = (arch_centers[p_i] + arch_centers[p_i + 1]) // 2
                    pil_hw = 5 if orient == "land" else 6
                    if abs(x - px_mid) <= pil_hw:
                        if x == px_mid + pil_hw:
                            col = (96, 118, 148)
                        elif x == px_mid - pil_hw:
                            col = (20, 27, 40)
                        elif not is_mortar(x, y):
                            col = tuple(min(255, c + 7) for c in col)

            if adj_left_air and not in_voussoir:
                col = (94, 116, 148)
            elif adj_right_air and not in_voussoir:
                col = (22, 30, 44)
            elif adj_top_air:
                col = (20, 26, 38)

            mist_start = 236 if orient == "land" else 432
            if y > mist_start:
                mt = min(0.58, ((y - mist_start) / max(1, h - mist_start)) * 0.65)
                if b[y, x] < mt + 0.18:
                    col = tuple(int(round(col[i] * (1.0 - mt * 0.65) + (18, 28, 46)[i] * (mt * 0.65))) for i in range(3))

            rgba[y, x] = (*col, 255)

    # --- 3) String-course belt bands & snowy buttress refuge shoulders ---
    for by in belt_ys:
        for y in range(by, by + 3):
            for x in range(w):
                if in_arch_cutout(x, y):
                    continue
                if y == by:
                    rgba[y, x] = (150, 178, 212, 255) if ((x + by) % 4 != 0) else (104, 130, 162, 255)
                elif y == by + 1:
                    rgba[y, x] = (74, 92, 118, 255)
                else:
                    rgba[y, x] = (20, 27, 40, 255)

    for p_i in range(len(arch_centers) - 1):
        px_mid = (arch_centers[p_i] + arch_centers[p_i + 1]) // 2
        sh_hw = 7 if orient == "land" else 9
        sy = spring_y - 3
        pl.fill_rect(rgba, px_mid - sh_hw, sy, sh_hw * 2 + 1, 3, (66, 82, 108, 255))
        pl.fill_rect(rgba, px_mid - sh_hw, sy - 1, sh_hw * 2 + 1, 2, (164, 190, 222, 255))
        pl.fill_rect(rgba, px_mid - sh_hw + 1, sy - 2, sh_hw * 2 - 1, 1, (206, 224, 246, 255))
        pl.fill_rect(rgba, px_mid - sh_hw, sy + 3, sh_hw * 2 + 1, 1, (18, 24, 36, 255))

    # --- 4) Rear iron railing, parapet cornice, corbels, snow lip, sleepers & rail ---
    rail_h = 4 if orient == "land" else 5
    for x in range(w):
        pl.set_px(rgba, x, track_y - rail_h, (46, 58, 78, 255))
        if orient == "port":
            pl.set_px(rgba, x, track_y - 2, (28, 36, 52, 255))
        if x % 8 == 0:
            for ry_p in range(track_y - rail_h, track_y):
                pl.set_px(rgba, x, ry_p, (32, 42, 58, 255))

    pl.fill_rect(rgba, 0, parapet_top, w, cornice_bot - parapet_top + 1, (54, 68, 92, 255))
    snow_n = pl.fbm1d(w, seed=seed + 91, octaves=3, base_freq=10.0)
    for x in range(w):
        sd = 1 if snow_n[x] < 0.48 else 2
        pl.set_px(rgba, x, parapet_top, (204, 222, 244, 255))
        if sd == 2:
            pl.set_px(rgba, x, parapet_top + 1, (124, 150, 184, 255))
        if x % 10 == 0:
            for y in range(parapet_top + 1, cornice_bot):
                pl.set_px(rgba, x, y, (28, 37, 52, 255))
    pl.fill_rect(rgba, 0, cornice_bot, w, 1, (20, 26, 38, 255))
    for x in range(2, w, 6):
        pl.fill_rect(rgba, x, cornice_bot + 1, 2, 2, (62, 78, 102, 255))
        pl.fill_rect(rgba, x, cornice_bot + 3, 2, 1, (18, 24, 36, 255))
        pl.fill_rect(rgba, x + 2, cornice_bot + 1, 1, 2, (22, 29, 42, 255))

    for x in range(0, w, 4):
        pl.fill_rect(rgba, x, track_y + 1, 2, 1, (54, 42, 34, 255))
    for x in range(w):
        rgba[track_y, x] = (148, 172, 204, 255) if (x % 9 != 0) else (106, 128, 160, 255)

    # --- 5) Crisp signal posts placed on open bridge sections ---
    signals_meta: list[list] = []
    for sx, cname in signal_specs:
        lx, ly = _draw_signal_post(rgba, sx, track_y, signal_h, cname)
        signals_meta.append([lx, ly, cname])

    anchors = {
        "track_y": track_y,
        "bridge_x0": 0,
        "bridge_x1": w - 1,
        "bridge_arch_centers": arch_centers,
        "signals": signals_meta,
    }
    return rgba, anchors


def _build_fg(w: int, h: int, orient: str) -> np.ndarray:
    """Build fg.png: organic layered rolling snow banks & tall snow-laden pines."""
    rgba = pl.new_rgba(w, h)
    b = pl.bayer_tile(h, w)

    def paint_snow_mound(profile: np.ndarray, lit_shift: int = 0) -> None:
        for x in range(w):
            by = int(round(profile[x]))
            for y in range(max(0, by), h):
                dy = y - by
                if dy == 0:
                    col = (160, 190, 224) if (x + lit_shift) % 5 != 0 else (128, 156, 190)
                elif dy < 3:
                    col = (94, 122, 156) if (dy == 1 or b[y, x] < 0.6) else (58, 82, 114)
                elif dy < 9:
                    col = (38, 56, 84) if b[y, x] < 0.55 else (22, 34, 54)
                else:
                    col = (13, 21, 35) if b[y, x] < 0.35 else (7, 12, 22)
                rgba[y, x] = (*col, 255)

    xs = np.arange(w, dtype=np.float32)
    if orient == "land":
        n1 = pl.fbm1d(w, seed=901, octaves=3, base_freq=5.2)
        n2 = pl.fbm1d(w, seed=904, octaves=3, base_freq=4.6)
        # Back mound sweeping gently from left/right with organic bumps (no sterile bowl!)
        back_left = 290 - np.clip((185 - xs) / 185.0, 0.0, 1.0) ** 1.45 * 74 + (n1 - 0.5) * 14
        back_right = 290 - np.clip((xs - 320) / 192.0, 0.0, 1.0) ** 1.40 * 78 + (n2 - 0.5) * 14
        back_prof = np.minimum(back_left, back_right)
        paint_snow_mound(back_prof, lit_shift=1)

        # Secondary low rolling foreground ridge
        n3 = pl.fbm1d(w, seed=907, octaves=3, base_freq=6.0)
        front_prof = (
            284
            - np.clip((215 - xs) / 215.0, 0.0, 1.0) ** 1.85 * 38
            - np.clip((xs - 295) / 217.0, 0.0, 1.0) ** 1.75 * 44
            + (n3 - 0.5) * 9
        )
        # Subtle shadow dip beneath center-left bank
        paint_snow_mound(front_prof, lit_shift=3)

        pines = [
            (10, 260, 114, 24, 0.72),
            (38, 272, 92, 21, 0.74),
            (66, 286, 68, 17, 0.68),
            (94, 290, 44, 12, 0.62),
            (422, 290, 48, 13, 0.62),
            (448, 284, 74, 18, 0.70),
            (476, 270, 98, 22, 0.75),
            (504, 260, 118, 26, 0.72),
        ]
        pines_near = [
            (24, 292, 54, 16, 0.78),
            (490, 292, 58, 17, 0.78),
        ]
    else:
        n1 = pl.fbm1d(w, seed=911, octaves=3, base_freq=4.5)
        n2 = pl.fbm1d(w, seed=914, octaves=3, base_freq=4.3)
        back_left = 512 - np.clip((125 - xs) / 125.0, 0.0, 1.0) ** 1.45 * 116 + (n1 - 0.5) * 16
        back_right = 512 - np.clip((xs - 160) / 128.0, 0.0, 1.0) ** 1.42 * 124 + (n2 - 0.5) * 16
        paint_snow_mound(np.minimum(back_left, back_right), lit_shift=1)

        n3 = pl.fbm1d(w, seed=917, octaves=3, base_freq=5.2)
        front_prof = (
            502
            - np.clip((138 - xs) / 138.0, 0.0, 1.0) ** 1.85 * 58
            - np.clip((xs - 150) / 138.0, 0.0, 1.0) ** 1.78 * 64
            + (n3 - 0.5) * 11
        )
        paint_snow_mound(front_prof, lit_shift=3)

        pines = [
            (8, 456, 152, 27, 0.74),
            (32, 474, 118, 23, 0.76),
            (58, 492, 82, 18, 0.68),
            (82, 508, 48, 13, 0.60),
            (206, 508, 52, 14, 0.60),
            (230, 490, 90, 19, 0.70),
            (256, 472, 126, 24, 0.76),
            (280, 452, 158, 28, 0.74),
        ]
        pines_near = [
            (18, 514, 70, 19, 0.80),
            (270, 514, 74, 20, 0.80),
        ]

    for i, (cx, by, ph, hw, sa) in enumerate(pines):
        pl.draw_pine_tree(
            rgba,
            cx,
            by,
            ph,
            hw,
            dark_rgb=(6, 11, 20),
            mid_rgb=(13, 22, 38),
            snow_rgb=(112, 138, 172),
            seed=9500 + i * 17 + (0 if orient == "land" else 500),
            snow_amount=sa,
            rim_rgb=(166, 194, 226),
            rim_side=1,
            trunk_rgb=(14, 11, 14),
        )

    for i, (cx, by, ph, hw, sa) in enumerate(pines_near):
        pl.draw_pine_tree(
            rgba,
            cx,
            by,
            ph,
            hw,
            dark_rgb=(4, 7, 14),
            mid_rgb=(9, 15, 26),
            snow_rgb=(136, 164, 198),
            seed=9800 + i * 23 + (0 if orient == "land" else 500),
            snow_amount=sa,
            rim_rgb=(188, 212, 240),
            rim_side=1,
            trunk_rgb=(10, 8, 12),
        )

    return rgba


# --- Static Wallpaper Export Train (cozy vintage steam express, NOT in viaduct.png!) ---
def _draw_static_train(rgb: np.ndarray, track_y: int, orient: str) -> tuple[np.ndarray, list[tuple]]:
    """Composite a cozy vintage night express train onto the static wallpaper RGB canvas."""
    h, w = rgb.shape[:2]
    b = pl.bayer_tile(h, w)
    out = rgb.copy()

    if orient == "land":
        n_coaches = 5
        coach_w = 38
        coach_h = 16
        gap = 3
        loco_w = 46
        tender_w = 22
        loco_front_x = 376
    else:
        n_coaches = 3
        coach_w = 36
        coach_h = 16
        gap = 3
        loco_w = 44
        tender_w = 20
        loco_front_x = 228

    loco_x0 = loco_front_x - loco_w
    tender_x0 = loco_x0 - 2 - tender_w
    coach_xs = []
    cx = tender_x0 - gap - coach_w
    for _ in range(n_coaches):
        coach_xs.append(cx)
        cx -= coach_w + gap

    warm_centers: list[tuple[float, float, float, tuple[int, int, int]]] = []

    # --- 1) Layered piercing locomotive headlight cone (soft outer + crisp bright inner core) ---
    hl_x = loco_front_x + 1
    hl_y = track_y - 11
    beam_len = 148 if orient == "land" else 84
    out = pl.bayer_beam(
        out,
        hl_x,
        hl_y,
        angle_rad=0.05,
        half_spread_rad=0.22,
        length=beam_len,
        color=(188, 142, 74),
        strength=0.52,
    )
    out = pl.bayer_beam(
        out,
        hl_x,
        hl_y,
        angle_rad=0.05,
        half_spread_rad=0.10,
        length=beam_len * 0.72,
        color=(248, 212, 134),
        strength=0.58,
    )
    warm_centers.append((hl_x + 28, hl_y + 2, 54.0, (255, 222, 140)))

    # --- 2) Clean warm bounce ribbon resting right on the snowy parapet beneath each carriage ---
    for c_x0 in coach_xs:
        mid_cx = c_x0 + coach_w * 0.5
        out = pl.bayer_radial_glow(
            out,
            mid_cx,
            track_y + 1,
            coach_w * 0.56,
            6.5,
            (178, 108, 40),
            strength=0.44,
            falloff=2.0,
        )
        warm_centers.append((mid_cx, track_y - 8, 28.0, (255, 198, 102)))

    out = pl.bayer_radial_glow(
        out,
        loco_x0 + 9,
        track_y - 7,
        20.0,
        12.0,
        (196, 112, 38),
        strength=0.42,
        falloff=2.0,
    )
    warm_centers.append((loco_x0 + 9, track_y - 12, 24.0, (255, 186, 90)))

    # --- 3) Sculptural billowing pixel-art steam plume curling from smokestack! ---
    stack_x = loco_front_x - 10
    stack_y = track_y - 23
    steam_layer = pl.new_rgba(w, h)
    # Build overlapping sculptural cumulus puffs (smooth fade from dense stack cloud to trailing wisps!)
    puff_specs = (
        [
            (0, 0, 3.8, 1.00, True),
            (-5, -4, 5.2, 0.98, True),
            (-12, -7, 6.8, 0.96, True),
            (-21, -10, 7.6, 0.94, True),
            (-32, -13, 8.8, 0.90, False),
            (-44, -15, 9.6, 0.86, False),
            (-57, -18, 10.6, 0.82, False),
            (-71, -20, 11.4, 0.77, False),
            (-86, -23, 12.2, 0.68, False),
            (-103, -25, 12.8, 0.58, False),
            (-122, -28, 13.4, 0.48, False),
            (-144, -30, 14.0, 0.36, False),
            (-168, -32, 14.5, 0.26, False),
        ]
        if orient == "land"
        else [
            (0, 0, 3.8, 1.00, True),
            (-5, -4, 5.2, 0.98, True),
            (-12, -8, 6.8, 0.95, True),
            (-22, -11, 7.8, 0.92, True),
            (-34, -14, 8.8, 0.86, False),
            (-48, -17, 9.6, 0.78, False),
            (-64, -20, 10.4, 0.68, False),
            (-82, -22, 11.2, 0.56, False),
            (-102, -25, 11.8, 0.44, False),
            (-124, -28, 12.4, 0.32, False),
        ]
    )
    # Paint back-to-front so fresh dense bright steam near stack sits crisply in front
    for ox, oy, pr, density, has_firebox in reversed(puff_specs):
        px = stack_x + ox
        py = stack_y + oy
        y0, y1 = max(0, int(py - pr - 1)), min(h, int(py + pr + 2))
        x0, x1 = max(0, int(px - pr - 1)), min(w, int(px + pr + 2))
        for yy in range(y0, y1):
            for xx in range(x0, x1):
                # Subtle organic puff wobble
                d = math.hypot((xx - px) / pr, (yy - py) / (pr * 0.68))
                if d > 1.0:
                    continue
                edge_soft = 1.0 - d
                # Dense opaque-feeling core near stack; wispy Bayer fade in far tail
                if density > 0.78:
                    if d > 0.92 and b[yy, xx] > 0.45:
                        continue
                    alpha = 240 if d < 0.72 else 185
                else:
                    if (edge_soft * density * 1.45) < b[yy, xx] * 0.85 + 0.10:
                        continue
                    alpha = 215 if (edge_soft * density > 0.38) else 155

                # Directional shading: moonlit cool-white crest on top-right, slate shadow below!
                ny = (yy - py) / max(1.0, pr * 0.68)
                nx = (xx - px) / max(1.0, pr)
                shade = -ny * 0.65 + nx * 0.25 + (0.28 * density)
                if has_firebox and ny > 0.08:
                    scol = (206, 152, 98) if d < 0.52 else (136, 102, 86)
                elif shade > 0.52:
                    scol = (204, 222, 244)
                elif shade > 0.22:
                    scol = (146, 168, 198)
                elif shade > -0.10:
                    scol = (96, 118, 148)
                else:
                    scol = (60, 78, 106)
                steam_layer[yy, xx] = (*scol, alpha)

    # A couple crisp warm ember sparks drifting softly from the funnel into lower plume
    for sx_o, sy_o, scol in (
        (-2, -1, (255, 196, 104, 255)),
        (-6, -3, (255, 162, 74, 255)),
        (-9, -6, (230, 128, 56, 220)),
    ):
        pl.set_px(steam_layer, stack_x + sx_o, stack_y + sy_o, scol)

    out = pl.composite_rgba_over_rgb(out, steam_layer)

    # --- 4) Crisp vintage heritage rolling stock ---
    tr = pl.new_rgba(w, h)

    coach_body = (46, 25, 36, 255)
    coach_shade = (26, 15, 22, 255)
    coach_trim = (132, 100, 66, 255)
    roof_dark = (32, 40, 56, 255)
    roof_snow = (206, 224, 246, 255)
    wheel_col = (18, 22, 30, 255)
    wheel_rim = (104, 122, 148, 255)

    for ci, c_x0 in enumerate(coach_xs):
        y_bot = track_y - 3
        y_top = y_bot - coach_h
        pl.fill_rect(tr, c_x0 + 1, y_bot, coach_w - 2, 2, (16, 20, 28, 255))
        pl.fill_rect(tr, c_x0 + 14, y_bot + 1, 10, 2, (12, 15, 22, 255))
        for wx in (c_x0 + 5, c_x0 + 10, c_x0 + coach_w - 11, c_x0 + coach_w - 6):
            pl.fill_rect(tr, wx, track_y - 2, 3, 2, wheel_col)
            pl.set_px(tr, wx + 1, track_y - 1, wheel_rim)
        pl.fill_rect(tr, c_x0 + coach_w, y_top + 4, gap, coach_h - 4, (14, 17, 24, 255))
        if ci == n_coaches - 1:
            pl.set_px(tr, c_x0 - 1, y_bot - 5, (238, 76, 72, 255))
            pl.set_px(tr, c_x0 - 2, y_bot - 5, (148, 44, 42, 170))

        pl.fill_rect(tr, c_x0, y_top + 2, coach_w, coach_h - 2, coach_body)
        pl.fill_rect(tr, c_x0, y_bot - 2, coach_w, 2, coach_shade)
        pl.fill_rect(tr, c_x0 + 1, y_bot - 4, coach_w - 2, 1, coach_trim)
        pl.fill_rect(tr, c_x0 + 1, y_top + 4, 2, coach_h - 5, coach_shade)
        pl.fill_rect(tr, c_x0 + coach_w - 3, y_top + 4, 2, coach_h - 5, coach_shade)

        pl.fill_rect(tr, c_x0 - 1, y_top + 1, coach_w + 2, 2, roof_dark)
        pl.fill_rect(tr, c_x0, y_top, coach_w, 1, roof_snow)
        pl.fill_rect(tr, c_x0 + 4, y_top - 1, coach_w - 8, 1, (166, 192, 222, 255))

        win_w, win_h = 4, 5
        win_y = y_top + 5
        n_wins = 5 if coach_w >= 36 else 4
        start_x = c_x0 + 5
        step_x = 6
        for wi in range(n_wins):
            wx = start_x + wi * step_x
            dimmed = (ci == 2 and wi == 1) or (ci == 4 and wi == 3)
            pl.fill_rect(tr, wx - 1, win_y - 1, win_w + 2, win_h + 2, (20, 14, 18, 255))
            for wy_o in range(win_h):
                for wx_o in range(win_w):
                    if dimmed:
                        col = (156, 98, 46, 255) if wy_o >= 3 else (52, 34, 28, 255)
                    elif wy_o in (2, 3) and wx_o in (1, 2):
                        col = (255, 240, 182, 255)
                    elif wy_o == 0:
                        col = (224, 144, 60, 255)
                    else:
                        col = (252, 192, 82, 255)
                    pl.set_px(tr, wx + wx_o, win_y + wy_o, col)
            # Cozy tiny upper drape corner
            pl.set_px(tr, wx, win_y, (162, 92, 38, 255))
            if not dimmed and ((ci + wi) % 2 == 0):
                pl.set_px(tr, wx + win_w - 1, win_y, (162, 92, 38, 255))

    # --- Tender ---
    ty_bot = track_y - 3
    ty_top = ty_bot - 12
    pl.fill_rect(tr, tender_x0, ty_top + 2, tender_w, 10, (24, 30, 42, 255))
    pl.fill_rect(tr, tender_x0, ty_bot - 2, tender_w, 2, (16, 20, 30, 255))
    pl.fill_rect(tr, tender_x0 + 1, ty_top + 3, tender_w - 2, 1, (98, 118, 144, 255))
    pl.fill_rect(tr, tender_x0 + 1, ty_bot - 4, tender_w - 2, 1, coach_trim)
    for xx in range(tender_x0 + 2, tender_x0 + tender_w - 2):
        ch = 2 if (tender_x0 + 5 <= xx <= tender_x0 + tender_w - 5) else 1
        pl.fill_rect(tr, xx, ty_top + 2 - ch, 1, ch, (14, 17, 24, 255))
        if (xx + ch) % 3 == 0:
            pl.set_px(tr, xx, ty_top + 2 - ch, (58, 72, 94, 255))
    for wx in (tender_x0 + 3, tender_x0 + 8, tender_x0 + tender_w - 7):
        pl.fill_rect(tr, wx, track_y - 2, 3, 2, wheel_col)
        pl.set_px(tr, wx + 1, track_y - 1, wheel_rim)
    pl.fill_rect(tr, tender_x0 + tender_w, ty_bot - 2, 2, 2, (18, 22, 30, 255))

    # --- Classic Steam Locomotive ---
    ly_bot = track_y - 3
    iron_dark = (18, 24, 34, 255)
    iron_mid = (36, 46, 66, 255)
    iron_hi = (98, 120, 148, 255)
    brass = (176, 136, 74, 255)

    pl.fill_rect(tr, loco_x0 + 1, ly_bot - 1, loco_w - 2, 3, iron_dark)
    pl.fill_polygon(
        tr,
        [
            (loco_front_x - 3, ly_bot),
            (loco_front_x + 4, track_y - 1),
            (loco_front_x - 3, track_y - 1),
        ],
        iron_mid,
    )
    pl.draw_line(tr, loco_front_x - 2, ly_bot, loco_front_x + 4, track_y - 1, (176, 200, 230, 255))
    # Subtle red buffer beam
    pl.fill_rect(tr, loco_front_x - 2, ly_bot - 1, 3, 2, (162, 54, 58, 255))

    boiler_x0 = loco_x0 + 15
    boiler_len = loco_w - 17
    pl.fill_rect(tr, boiler_x0, ly_bot - 13, boiler_len, 11, iron_dark)
    pl.fill_rect(tr, boiler_x0, ly_bot - 13, boiler_len, 3, iron_mid)
    pl.fill_rect(tr, boiler_x0 + 1, ly_bot - 13, boiler_len - 2, 1, iron_hi)
    for bx in (boiler_x0 + 6, boiler_x0 + 13, boiler_x0 + 20):
        if bx < loco_front_x - 4:
            pl.fill_rect(tr, bx, ly_bot - 13, 1, 11, brass)
    pl.fill_rect(tr, loco_front_x - 4, ly_bot - 12, 3, 9, iron_mid)
    pl.set_px(tr, loco_front_x - 1, ly_bot - 8, (124, 146, 178, 255))

    pl.fill_rect(tr, stack_x - 2, ly_bot - 20, 4, 7, iron_dark)
    pl.fill_rect(tr, stack_x - 3, ly_bot - 21, 6, 2, iron_mid)
    pl.fill_rect(tr, stack_x - 3, ly_bot - 21, 6, 1, iron_hi)
    pl.fill_rect(tr, boiler_x0 + 8, ly_bot - 16, 5, 3, iron_mid)
    pl.fill_rect(tr, boiler_x0 + 9, ly_bot - 17, 3, 1, brass)
    pl.fill_rect(tr, boiler_x0 + 1, ly_bot - 15, 4, 2, iron_mid)

    cab_w = 15
    pl.fill_rect(tr, loco_x0, ly_bot - 18, cab_w, 16, iron_dark)
    pl.fill_rect(tr, loco_x0 + 1, ly_bot - 18, cab_w - 2, 2, iron_mid)
    pl.fill_rect(tr, loco_x0 - 2, ly_bot - 19, cab_w + 4, 2, roof_dark)
    pl.fill_rect(tr, loco_x0 - 1, ly_bot - 20, cab_w + 2, 1, roof_snow)
    pl.fill_rect(tr, loco_x0 + 3, ly_bot - 15, 4, 5, (255, 184, 72, 255))
    pl.fill_rect(tr, loco_x0 + 4, ly_bot - 14, 2, 3, (255, 238, 176, 255))
    pl.fill_rect(tr, loco_x0 + 9, ly_bot - 15, 4, 5, (238, 152, 58, 255))
    pl.fill_rect(tr, loco_x0 + 10, ly_bot - 14, 2, 3, (255, 224, 140, 255))
    pl.fill_rect(tr, loco_x0 + 1, ly_bot - 5, cab_w - 2, 1, (162, 54, 58, 255))

    pl.fill_rect(tr, loco_front_x - 2, hl_y - 2, 4, 4, iron_mid)
    pl.fill_rect(tr, loco_front_x, hl_y - 1, 2, 2, (255, 240, 184, 255))
    pl.set_px(tr, loco_front_x + 1, hl_y, (255, 255, 238, 255))

    drv_xs = [loco_x0 + 16, loco_x0 + 24, loco_x0 + 32]
    for wx in drv_xs:
        pl.fill_circle(tr, wx, track_y - 3, 3, wheel_col)
        pl.set_px(tr, wx, track_y - 3, (78, 94, 118, 255))
        pl.set_px(tr, wx, track_y - 1, wheel_rim)
        pl.set_px(tr, wx + 1, track_y - 1, wheel_rim)
    pl.fill_rect(tr, drv_xs[0], track_y - 2, drv_xs[-1] - drv_xs[0] + 1, 1, (128, 148, 176, 255))
    for wx in (loco_x0 + 6, loco_front_x - 5):
        pl.fill_rect(tr, wx, track_y - 2, 3, 2, wheel_col)
        pl.set_px(tr, wx + 1, track_y - 1, wheel_rim)

    out = pl.composite_rgba_over_rgb(out, tr)
    return out, warm_centers


def generate_orientation(orient: str) -> None:
    w, h, out_dir = pl.scene_dirs("winter_train", orient)
    sky, stars, moon = _build_sky(w, h, orient)
    mid_back, tree_line_y, gorge_y = _build_mid_back(w, h, orient)
    viaduct, v_anchors = _build_viaduct(w, h, orient)
    fg = _build_fg(w, h, orient)

    fn_sky = pl.save_layer(sky, out_dir, "sky")
    fn_mid = pl.save_layer(mid_back, out_dir, "mid_back")
    fn_via = pl.save_layer(viaduct, out_dir, "viaduct")
    fn_fg = pl.save_layer(fg, out_dir, "fg")

    meta = {
        "scene": "winter_train",
        "orient": orient,
        "width": w,
        "height": h,
        "layers": {
            "sky": fn_sky,
            "mid_back": fn_mid,
            "viaduct": fn_via,
            "fg": fn_fg,
        },
        "stars": stars,
        "anchors": {
            **v_anchors,
            "moon": [moon[0], moon[1], moon[2]],
            "gorge_y": gorge_y,
            "tree_line_y": tree_line_y,
        },
    }
    meta_path = pl.save_meta(out_dir, meta)

    comp = pl.composite_rgba_over_rgb(sky, mid_back)
    comp = pl.composite_rgba_over_rgb(comp, viaduct)
    comp, warm_centers = _draw_static_train(comp, v_anchors["track_y"], orient)
    comp = pl.composite_rgba_over_rgb(comp, fg)
    comp = pl.draw_static_snow(
        comp,
        seed=8801 if orient == "land" else 8802,
        count=190 if orient == "land" else 220,
        warm_centers=warm_centers,
    )
    export_path = pl.export_wallpaper_pair(comp, "winter_train", orient)
    print(f"[{orient}] saved layers -> {out_dir}")
    print(f"[{orient}] saved meta   -> {meta_path}")
    print(f"[{orient}] saved static -> {export_path} ({w*pl.SCALE}x{h*pl.SCALE})")


def main() -> None:
    for orient in ("land", "port"):
        generate_orientation(orient)


if __name__ == "__main__":
    main()
