"""Pixel Art Generator for Wallpaper #4: attic_window («Уютное окно в снегопад»).

Warm minimalist attic/bedroom window looking out over a quiet snowy Nordic night.
Pure OLED #000000 outer sky & interior shadows, Bayer 4x4 ordered dithering,
strict zero-leak window_mask.png so live snow falls strictly behind the glass.

Outputs:
  - D:/CommandCenter/web/live/pixel/assets/attic_window/{land,port}/
      outside_sky.png, outside_village.png, window_mask.png, room_fg.png, meta.json
  - D:/CommandCenter/wallpapers/originals/pixel_attic_window_{land,port}.png (exact 5x NEAREST)
"""
from __future__ import annotations

import math
from typing import Sequence

import numpy as np
from PIL import Image, ImageDraw

from pixel_lib import (
    BAYER4,
    bayer_gradient_v,
    bayer_radial_glow,
    bayer_tile,
    clamp01,
    composite_rgba_over_rgb,
    composite_rgba_over_rgba,
    draw_line,
    draw_moon,
    draw_pine_tree,
    draw_stars,
    draw_static_snow,
    draw_window,
    export_wallpaper_pair,
    fbm1d,
    fbm2d,
    fill_circle,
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

SLUG = "attic_window"


def _fill_ellipse(
    img: np.ndarray,
    cx: float,
    cy: float,
    rx: float,
    ry: float,
    color: Sequence[int],
) -> None:
    h, w = img.shape[:2]
    x0 = max(0, int(math.floor(cx - rx - 1)))
    x1 = min(w, int(math.ceil(cx + rx + 2)))
    y0 = max(0, int(math.floor(cy - ry - 1)))
    y1 = min(h, int(math.ceil(cy + ry + 2)))
    if x1 <= x0 or y1 <= y0:
        return
    yy, xx = np.ogrid[y0:y1, x0:x1]
    mask = ((xx - cx) / max(0.5, rx)) ** 2 + ((yy - cy) / max(0.5, ry)) ** 2 <= 1.0
    img[y0:y1, x0:x1][mask] = color


def _draw_thick_line(
    img: np.ndarray,
    x0: int,
    y0: int,
    x1: int,
    y1: int,
    color: Sequence[int],
    thickness: int = 1,
) -> None:
    dx = abs(x1 - x0)
    dy = -abs(y1 - y0)
    sx = 1 if x0 < x1 else -1
    sy = 1 if y0 < y1 else -1
    err = dx + dy
    r = max(0, thickness // 2)
    while True:
        if thickness <= 1:
            set_px(img, x0, y0, color)
        else:
            fill_rect(img, x0 - r, y0 - r, thickness, thickness, color)
        if x0 == x1 and y0 == y1:
            break
        e2 = 2 * err
        if e2 >= dy:
            err += dy
            x0 += sx
        if e2 <= dx:
            err += dx
            y0 += sy


def _blend_px(img: np.ndarray, x: int, y: int, rgb: Sequence[int], alpha: float) -> None:
    h, w = img.shape[:2]
    if not (0 <= x < w and 0 <= y < h):
        return
    a = max(0.0, min(1.0, alpha))
    cur = img[y, x]
    if img.shape[2] == 4:
        ca = cur[3] / 255.0
        oa = a + ca * (1.0 - a)
        if oa < 1e-5:
            return
        nr = (rgb[0] * a + cur[0] * ca * (1.0 - a)) / oa
        ng = (rgb[1] * a + cur[1] * ca * (1.0 - a)) / oa
        nb = (rgb[2] * a + cur[2] * ca * (1.0 - a)) / oa
        img[y, x] = (int(round(nr)), int(round(ng)), int(round(nb)), int(round(oa * 255)))
    else:
        nr = rgb[0] * a + cur[0] * (1.0 - a)
        ng = rgb[1] * a + cur[1] * (1.0 - a)
        nb = rgb[2] * a + cur[2] * (1.0 - a)
        img[y, x] = (int(round(nr)), int(round(ng)), int(round(nb)))


def _draw_cottage(
    rgba: np.ndarray,
    x: int,
    base_y: int,
    w: int,
    wall_h: int,
    roof_h: int,
    window_offsets: Sequence[tuple[int, int, int, int]],
    chimney_dx: int | None = None,
    with_smoke: bool = False,
    lamp_side: int = 1,
    seed: int = 1,
) -> list[list[int]]:
    """Draw a quiet snow-blanketed Nordic cottage silhouette with warm amber windows."""
    wall_dark = hex_rgb("#0d121d")
    wall_mid = hex_rgb("#141b2a")
    wall_lit = hex_rgb("#1e2639")
    wall_warm = hex_rgb("#2e2426")
    eave_dark = hex_rgb("#090d15")
    snow_hi = hex_rgb("#8ea6c7")
    snow_mid = hex_rgb("#5e7699")
    snow_sh = hex_rgb("#31425f")
    rim_warm = hex_rgb("#78523a")

    top_y = base_y - wall_h
    peak_x = x + w // 2
    peak_y = top_y - roof_h

    # Subtle snow mound under foundation
    fill_rect(rgba, x - 2, base_y - 1, w + 4, 3, (*snow_mid, 255))
    fill_rect(rgba, x - 1, base_y - 2, w + 2, 1, (*snow_sh, 255))

    # Gable triangle + rectangular walls
    gable = [(x, top_y), (peak_x, peak_y), (x + w - 1, top_y)]
    fill_polygon(rgba, gable, (*wall_dark, 255))
    fill_rect(rgba, x, top_y, w, wall_h, (*wall_dark, 255))

    # Vertical wooden board texture & directional shading
    for xx in range(x, x + w):
        rel = (xx - x) / max(1, w - 1)
        shade = wall_mid if (xx % 3 == 0) else wall_dark
        if lamp_side > 0 and rel > 0.72:
            shade = wall_lit
        elif lamp_side < 0 and rel < 0.28:
            shade = wall_lit
        for yy in range(top_y, base_y):
            rgba[yy, xx] = (*shade, 255)
        if lamp_side > 0 and xx == x + w - 1:
            for yy in range(top_y + 1, base_y - 1):
                rgba[yy, xx] = (*rim_warm, 255)
        elif lamp_side < 0 and xx == x:
            for yy in range(top_y + 1, base_y - 1):
                rgba[yy, xx] = (*rim_warm, 255)

    # Subtle horizontal log line directly under eaves
    fill_rect(rgba, x - 1, top_y, w + 2, 2, (*eave_dark, 255))

    # Chimney behind roof snow cap
    if chimney_dx is not None:
        chx = x + chimney_dx
        chy = peak_y + max(2, int(roof_h * 0.22)) - 5
        fill_rect(rgba, chx, chy, 4, 8, (20, 22, 30, 255))
        fill_rect(rgba, chx - 1, chy - 1, 6, 2, (*snow_hi, 255))
        fill_rect(rgba, chx - 1, chy + 1, 6, 1, (*snow_sh, 255))
        if with_smoke:
            rng = np.random.default_rng(seed + 91)
            for si in range(7):
                sx = chx + 2 + int(round(math.sin(si * 0.9) * 1.4 + si * 0.55))
                sy = chy - 3 - si * 2
                col = (120, 140, 168) if si < 4 else (74, 92, 120)
                set_px(rgba, sx, sy, (*col, 155 if si < 4 else 95))
                if si >= 1 and float(rng.random()) < 0.7:
                    set_px(rgba, sx + 1, sy, (*col, 85))

    # Thick overhanging curved snow roof
    over = 3
    for i in range(roof_h + 3):
        frac = i / max(1, roof_h + 2)
        half = int(round((w / 2 + over) * frac))
        ry = peak_y - 2 + i
        if ry < 0 or ry >= rgba.shape[0]:
            continue
        lx = peak_x - half
        rx = peak_x + half
        # Eave thickness underneath snow on outer slope
        if i >= 2:
            thick = 4 if i < roof_h else 3
            for dy in range(thick):
                yy = ry + dy
                if yy >= rgba.shape[0]:
                    continue
                if lx >= 0:
                    if dy < 2:
                        c = snow_hi if i < 4 else snow_mid
                    elif dy == 2:
                        c = snow_sh
                    else:
                        c = eave_dark
                    rgba[yy, lx] = (*c, 255)
                if rx < rgba.shape[1]:
                    if dy < 2:
                        c = snow_hi if i < 4 else snow_mid
                    elif dy == 2:
                        c = snow_sh
                    else:
                        c = eave_dark
                    rgba[yy, rx] = (*c, 255)
        # Solid snow cap body
        cap_poly = [
            (peak_x, peak_y - 3),
            (x - over - 1, top_y + 1),
            (x - over + 2, top_y - 2),
            (peak_x, peak_y + 2),
            (x + w + over - 3, top_y - 2),
            (x + w + over, top_y + 1),
        ]
        if i == 0:
            fill_polygon(rgba, cap_poly, (*snow_mid, 255))
            # Bright sunlit/moonlit upper ridge line
            draw_line(rgba, peak_x, peak_y - 3, x - over - 1, top_y - 1, (*snow_hi, 255))
            draw_line(rgba, peak_x, peak_y - 3, x + w + over, top_y - 1, (*snow_hi, 255))
            draw_line(rgba, peak_x, peak_y - 2, x - over, top_y, (*snow_hi, 255))
            draw_line(rgba, peak_x, peak_y - 2, x + w + over - 1, top_y, (*snow_hi, 255))
            # Underside shadow lip
            draw_line(rgba, x - over, top_y + 1, peak_x, peak_y + 2, (*snow_sh, 255))
            draw_line(rgba, x + w + over - 1, top_y + 1, peak_x, peak_y + 2, (*snow_sh, 255))

    # Crisp roof peak snow nub
    fill_rect(rgba, peak_x - 1, peak_y - 3, 3, 2, (*snow_hi, 255))

    # Warm lit tiny distant windows
    win_anchors: list[list[int]] = []
    for (wx_off, wy_off, ww, wh) in window_offsets:
        wx = x + wx_off
        wy = top_y + wy_off
        # Slight warm spill on immediate timber next to window
        fill_rect(rgba, wx - 2, wy - 1, ww + 4, wh + 3, (*wall_warm, 255))
        draw_window(
            rgba,
            wx,
            wy,
            ww,
            wh,
            frame_rgb=(20, 14, 12),
            glow_rgb=(255, 178, 72),
            core_rgb=(255, 232, 158),
            mullion_cols=2 if ww >= 5 else 1,
            mullion_rows=2 if wh >= 5 else 1,
        )
        # Tiny snow sill
        fill_rect(rgba, wx - 1, wy + wh + 1, ww + 2, 1, (*snow_mid, 255))
        win_anchors.append([wx, wy, ww, wh])

    return win_anchors


def _draw_streetlamp(
    rgba: np.ndarray,
    base_x: int,
    base_y: int,
    top_y: int,
    arm_dir: int = -1,
    arm_len: int = 8,
) -> tuple[int, int]:
    """Draw a vintage curved wrought-iron streetlamp post. Returns (bulb_x, bulb_y)."""
    iron_dark = hex_rgb("#090b11")
    iron_mid = hex_rgb("#161b26")
    iron_warm = hex_rgb("#6e4d2e")
    cap_col = hex_rgb("#1b1f2b")

    # Tapered pedestal base
    fill_rect(rgba, base_x - 2, base_y - 3, 5, 4, (*iron_dark, 255))
    fill_rect(rgba, base_x - 1, base_y - 10, 3, 8, (*iron_dark, 255))
    set_px(rgba, base_x, base_y - 9, (*iron_mid, 255))
    # Tiny snow collar on base
    fill_rect(rgba, base_x - 2, base_y - 4, 2, 1, (118, 138, 168, 255))

    # Main pole shaft
    for y in range(top_y + 4, base_y - 9):
        set_px(rgba, base_x, y, (*iron_dark, 255))
        # Warm rim on top half facing the lantern glow
        col = iron_warm if y < top_y + 20 else iron_mid
        set_px(rgba, base_x + arm_dir, y, (*col, 255))

    # Decorative collar ring
    fill_rect(rgba, base_x - 1, top_y + 10, 3, 2, (*iron_mid, 255))

    # Curved gooseneck arm
    bx = base_x + arm_dir * arm_len
    by = top_y + 6
    pts = [
        (base_x, top_y + 5),
        (base_x + arm_dir * 2, top_y + 1),
        (base_x + arm_dir * 5, top_y),
        (bx, top_y + 2),
        (bx, by - 3),
    ]
    for i in range(len(pts) - 1):
        draw_line(rgba, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], (*iron_dark, 255))
    # Small decorative scroll under arm
    set_px(rgba, base_x + arm_dir * 2, top_y + 6, (*iron_warm, 255))
    set_px(rgba, base_x + arm_dir * 3, top_y + 4, (*iron_mid, 255))

    # Hexagonal vintage lantern hood & frame
    fill_rect(rgba, bx - 1, by - 4, 3, 1, (*cap_col, 255))
    fill_rect(rgba, bx - 3, by - 3, 7, 1, (*cap_col, 255))
    # Tiny snow cap on top of lantern roof
    fill_rect(rgba, bx - 2, by - 4, 5, 1, (162, 178, 204, 255))
    # Glass panes
    fill_rect(rgba, bx - 2, by - 2, 5, 4, (255, 198, 96, 255))
    fill_rect(rgba, bx - 1, by - 1, 3, 2, (255, 244, 198, 255))
    # Corner muntins
    for dy in range(-2, 3):
        set_px(rgba, bx - 2, by + dy, (*iron_dark, 255) if dy in (-2, 2) else (196, 128, 52, 255))
        set_px(rgba, bx + 2, by + dy, (*iron_dark, 255) if dy in (-2, 2) else (196, 128, 52, 255))
    # Bottom finial tray
    fill_rect(rgba, bx - 2, by + 2, 5, 1, (*iron_dark, 255))
    set_px(rgba, bx, by + 3, (*iron_dark, 255))

    return (bx, by)


def _draw_clean_moon(
    rgb: np.ndarray,
    cx: int,
    cy: int,
    r: int,
    waxing: bool = True,
) -> np.ndarray:
    """Crisp symmetrical pixel crescent/gibbous moon with subtle craters & Bayer halo."""
    halo_rgb = hex_rgb("#213457")
    rgb = bayer_radial_glow(rgb, cx, cy, r * 3.0, r * 3.0, halo_rgb, strength=0.40, falloff=2.2)

    lit = hex_rgb("#edf4ff")
    mid = hex_rgb("#bfd0eb")
    crater = hex_rgb("#8ca4c9")
    earthshine = hex_rgb("#070d1b")
    h, w = rgb.shape[:2]
    b = bayer_tile(h, w)

    sign = -1.0 if waxing else 1.0
    sh_x = cx + sign * r * 0.56
    sh_y = cy
    sh_r = r * 0.90

    # Subtle crater specks on lit limb
    craters = [
        (cx - sign * r * 0.42, cy - r * 0.25, max(1.0, r * 0.18)),
        (cx - sign * r * 0.50, cy + r * 0.28, max(1.0, r * 0.15)),
        (cx - sign * r * 0.20, cy + r * 0.54, max(1.0, r * 0.12)),
    ]

    for y in range(max(0, cy - r - 1), min(h, cy + r + 2)):
        for x in range(max(0, cx - r - 1), min(w, cx + r + 2)):
            dx = x - cx
            dy = y - cy
            d2 = dx * dx + dy * dy
            if d2 > r * r:
                continue
            sd2 = (x - sh_x) ** 2 + (y - sh_y) ** 2
            if sd2 < sh_r * sh_r:
                # Subtle dark earthshine prevents stars shining through dark limb
                rgb[y, x] = earthshine
                continue
            dist_term = math.sqrt(sd2) - sh_r
            shade = clamp01(np.array([0.38 + dist_term / max(1.0, r * 0.55)]))[0]
            col = lit if shade > 0.45 + (b[y, x] - 0.5) * 0.40 else mid
            for crx, cry, crr in craters:
                if (x - crx) ** 2 + (y - cry) ** 2 <= crr * crr:
                    col = crater if shade < 0.78 else mid
                    break
            rgb[y, x] = col
    return rgb


def _blend_warm_glow(
    rgb: np.ndarray,
    cx: float,
    cy: float,
    rx: float,
    ry: float,
    color: Sequence[int],
    strength: float = 0.40,
    falloff: float = 2.0,
    mask: np.ndarray | None = None,
) -> np.ndarray:
    """Crisp Bayer-dithered warm glow using soft screen blending (prevents white blowout on snow!)."""
    h, w = rgb.shape[:2]
    b = bayer_tile(h, w)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    dist = np.sqrt(((xx - cx) / max(1.0, rx)) ** 2 + ((yy - cy) / max(1.0, ry)) ** 2)
    intens = clamp01(1.0 - dist) ** falloff * strength
    if mask is not None:
        intens *= mask.astype(np.float32)
    levels = intens * 3.0
    q = np.floor(levels) + ((levels - np.floor(levels)) > b).astype(np.float32)
    q = np.clip(q / 3.0, 0.0, 1.0)[:, :, None]

    base = rgb.astype(np.float32) / 255.0
    gc = np.array(color, dtype=np.float32)[None, None, :] / 255.0
    # Warm screen blend tinted toward amber while gently warming bright snow instead of clipping white
    warmed = base * (1.0 - q * 0.48) + (1.0 - (1.0 - base) * (1.0 - gc)) * (q * 0.48)
    warmed = np.where(q > 0.0, warmed * (1.0 - q * 0.16) + gc * (q * 0.36), base)
    return np.clip(np.round(warmed * 255.0), 0, 255).astype(np.uint8)


def _draw_arch_mask(w: int, h: int, gx0: int, gx1: int, gy0: int, gy1: int, arch_spring_y: int | None) -> np.ndarray:
    """Boolean mask (h, w) for the outer unobstructed glass silhouette."""
    im = Image.new("L", (w, h), 0)
    dr = ImageDraw.Draw(im)
    if arch_spring_y is None:
        dr.rectangle([gx0, gy0, gx1 - 1, gy1 - 1], fill=255)
    else:
        dr.ellipse([gx0, gy0, gx1 - 1, gy0 + (gx1 - gx0) - 1], fill=255)
        dr.rectangle([gx0, arch_spring_y, gx1 - 1, gy1 - 1], fill=255)
    return np.asarray(im, dtype=np.uint8) > 127


def _draw_curtains(
    rgba: np.ndarray,
    side: int,
    rod_y: int,
    top_x_inner: int,
    tie_y: int,
    tie_x_inner: int,
    bot_x_inner: int,
    bot_y: int,
    candle_side: int,
    seed: int = 1,
) -> None:
    """Draw lush dark burgundy-charcoal linen curtains with crisp vertical fold shading."""
    h, w = rgba.shape[:2]
    deep = np.array(hex_rgb("#070406"), dtype=np.float32)
    shadow = np.array(hex_rgb("#11090c"), dtype=np.float32)
    mid = np.array(hex_rgb("#1e1115"), dtype=np.float32)
    lit = np.array(hex_rgb("#2f1a1f"), dtype=np.float32)
    rim_warm = np.array(hex_rgb("#8f5534"), dtype=np.float32)
    rim_cool = np.array(hex_rgb("#2a3147"), dtype=np.float32)
    cord_dark = hex_rgb("#3d281c")
    cord_hi = hex_rgb("#8c653a")

    noise = fbm2d(h, w, seed=seed, octaves=2, scale=7.0)
    b = bayer_tile(h, w)

    for y in range(max(0, rod_y + 1), min(h, bot_y)):
        if y <= tie_y:
            t = (y - rod_y) / max(1, tie_y - rod_y)
            # Gentle subtle drape keeping window vertical lines crisp & majestic
            bulge = math.sin(t * math.pi) * 2.0
            inner_x = top_x_inner + (tie_x_inner - top_x_inner) * (t ** 1.25) - side * bulge
        else:
            t = (y - tie_y) / max(1, bot_y - tie_y)
            flare = math.sin(min(1.0, t * 1.1) * math.pi * 0.65) * 6.0
            inner_x = tie_x_inner + (bot_x_inner - tie_x_inner) * t - side * flare
        ix = int(round(inner_x))
        x_start = 0 if side < 0 else max(0, ix)
        x_end = min(w, ix) if side < 0 else w

        for x in range(x_start, x_end):
            # Distance inward from curtain leading edge
            dist_edge = (ix - x) if side < 0 else (x - ix)
            span = max(8.0, float(ix) if side < 0 else float(w - ix))
            u = dist_edge / span
            # Pleat frequency tighter near tie-back
            tight = 1.0 + 0.55 * math.exp(-((y - tie_y) / 26.0) ** 2)
            fold = 0.5 + 0.5 * math.sin((u * 3.8 * math.pi * tight) + 0.55)
            # Darken outer wall side deeply for OLED vignette
            vig = clamp01(np.array([1.0 - (u ** 1.35) * 0.78]))[0]
            # Subtle woven linen grain
            grain = (noise[y, x] - 0.5) * 0.14
            v = fold * vig + grain

            # Pick crisp quantized shading band via Bayer
            if v > 0.64 + (b[y, x] - 0.5) * 0.22:
                col = lit.copy()
            elif v > 0.38 + (b[y, x] - 0.5) * 0.22:
                col = mid.copy()
            elif v > 0.16 + (b[y, x] - 0.5) * 0.20:
                col = shadow.copy()
            else:
                col = deep.copy()

            # Inner curtain leading-edge rim highlight (warm on candle side, cool moonlight on opposite)
            if dist_edge <= 2:
                warm_zone = math.exp(-((y - (bot_y - 105)) / 105.0) ** 2)
                if side == candle_side:
                    mix = (0.72 if dist_edge == 1 else 0.32) * (0.35 + 0.65 * warm_zone)
                    col = col * (1.0 - mix) + rim_warm * mix
                else:
                    mix = 0.45 if dist_edge == 1 else 0.18
                    col = col * (1.0 - mix) + rim_cool * mix

            # Tiny drop shadow under top curtain rod
            if y - rod_y <= 4:
                col *= 0.58 + 0.1 * (y - rod_y)

            # Bottom fade into pure OLED darkness
            if y > bot_y - 44:
                fade = (bot_y - y) / 44.0
                col *= max(0.0, fade ** 1.4)

            rgba[y, x] = (
                int(np.clip(round(col[0]), 0, 255)),
                int(np.clip(round(col[1]), 0, 255)),
                int(np.clip(round(col[2]), 0, 255)),
                255,
            )

    # Neat gracefully-sagging braided tie-back cord
    tx0 = 0 if side < 0 else max(0, tie_x_inner - 2)
    tx1 = min(w, tie_x_inner + 2) if side < 0 else w
    span_t = max(1, tx1 - tx0)
    for x in range(tx0, tx1):
        u = ((x - tx0) / span_t) if side < 0 else ((tx1 - x) / span_t)
        # Slopes slightly down from outer wall anchor to cinched inner edge
        dy = int(round((u ** 1.35) * 5.0 + math.sin(u * math.pi) * 2.0))
        yy = tie_y - 3 + dy
        set_px(rgba, x, yy - 1, (*cord_dark, 255))
        set_px(rgba, x, yy, (*(cord_hi if (x % 2 == 0) else cord_dark), 255))
        set_px(rgba, x, yy + 1, (*cord_dark, 255))
    # Tiny tassel ball
    tassel_x = (tie_x_inner - 1) if side < 0 else (tie_x_inner + 1)
    fill_rect(rgba, tassel_x - 1, tie_y + 3, 3, 5, (*cord_dark, 255))
    set_px(rgba, tassel_x, tie_y + 4, (*cord_hi, 255))
    set_px(rgba, tassel_x, tie_y + 6, (*cord_hi, 255))


def _draw_curtain_rod(rgba: np.ndarray, x0: int, x1: int, y: int) -> None:
    """Dark wrought-bronze curtain rod with simple turned finials."""
    dark = hex_rgb("#130e0c")
    mid = hex_rgb("#2e201a")
    hi = hex_rgb("#5e412c")
    fill_rect(rgba, x0, y - 1, x1 - x0, 3, (*dark, 255))
    fill_rect(rgba, x0, y - 1, x1 - x0, 1, (*mid, 255))
    fill_rect(rgba, x0 + 6, y, x1 - x0 - 12, 1, (*hi, 255))
    for fx in (x0 - 2, x1):
        fill_rect(rgba, fx, y - 2, 4, 5, (*dark, 255))
        fill_rect(rgba, fx + 1, y - 1, 2, 2, (*hi, 255))


def _draw_fairy_lights(
    rgba: np.ndarray,
    swags: Sequence[tuple[tuple[int, int], tuple[int, int], float]],
    bulb_count_per_swag: Sequence[int],
) -> list[list[int]]:
    """Draw thin copper fairy-light wire in gentle catenary dips and warm gold bulbs."""
    wire_dark = hex_rgb("#1c1410")
    wire_lit = hex_rgb("#543a24")
    sock_col = hex_rgb("#221814")
    bulb_outer = hex_rgb("#f0a846")
    bulb_core = hex_rgb("#fff1c2")

    bulbs: list[list[int]] = []
    for ((x0, y0), (x1, y1), sag), count in zip(swags, bulb_count_per_swag):
        steps = max(20, abs(x1 - x0))
        prev = None
        for i in range(steps + 1):
            t = i / steps
            x = int(round(x0 + (x1 - x0) * t))
            y = int(round(y0 + (y1 - y0) * t + math.sin(t * math.pi) * sag))
            if prev is not None:
                draw_line(rgba, prev[0], prev[1], x, y, (*(wire_lit if (i % 4 == 0) else wire_dark), 255))
            prev = (x, y)

        for bi in range(count):
            t = (bi + 0.5) / count
            bx = int(round(x0 + (x1 - x0) * t))
            by = int(round(y0 + (y1 - y0) * t + math.sin(t * math.pi) * sag)) + 2
            set_px(rgba, bx, by - 1, (*sock_col, 255))
            fill_rect(rgba, bx - 1, by, 3, 2, (*bulb_outer, 255))
            set_px(rgba, bx, by, (*bulb_core, 255))
            set_px(rgba, bx, by + 2, (*bulb_outer, 255))
            bulbs.append([bx, by])

    return bulbs


def _draw_frost_corners(rgba: np.ndarray, glass_rects: Sequence[tuple[int, int, int, int]], seed: int) -> None:
    """Delicate fern-like Bayer-dithered pale ice frost tucked at lower glass corners."""
    rng = np.random.default_rng(seed)
    c_deep = hex_rgb("#5e789c")
    c_mid = hex_rgb("#96b3d6")
    c_hi = hex_rgb("#cfe2f7")
    h, w = rgba.shape[:2]

    for (x0, y0, x1, y1) in glass_rects:
        pw = x1 - x0
        span_x = min(22, max(10, pw // 5))
        span_y = min(15, max(8, (y1 - y0) // 7))
        for corner in (0, 1):
            for dy in range(span_y):
                for dx in range(span_x):
                    x = (x0 + dx) if corner == 0 else (x1 - 1 - dx)
                    y = y1 - 1 - dy
                    if not (0 <= x < w and 0 <= y < h):
                        continue
                    dist = (dx / max(1, span_x)) ** 1.1 + (dy / max(1, span_y)) ** 1.2
                    # Organic crystalline edge
                    feathery = dist + float(rng.random()) * 0.42 - 0.14 * math.sin(dx * 0.9 + dy * 1.1)
                    if feathery < 0.78 and BAYER4[y & 3, x & 3] < (1.0 - dist * 0.92):
                        col = c_hi if dist < 0.30 else (c_mid if dist < 0.56 else c_deep)
                        rgba[y, x] = (*col, 255)


def _draw_mug(rgba: np.ndarray, cx: int, base_y: int, w: int = 26, h: int = 24) -> tuple[int, int]:
    """Chunky warm cream stoneware mug with muted terracotta base band & dark handle."""
    x0 = cx - w // 2
    y0 = base_y - h
    cream_hi = hex_rgb("#efe2ce")
    cream_mid = hex_rgb("#d2c2ab")
    cream_sh = hex_rgb("#968879")
    cream_rim_warm = hex_rgb("#ffcb82")
    terra_hi = hex_rgb("#a85d40")
    terra_mid = hex_rgb("#82442e")
    terra_sh = hex_rgb("#542b1e")
    coffee = hex_rgb("#261610")
    coffee_hi = hex_rgb("#593a2a")

    # Handle on the left
    hx = x0 - 1
    for dy in range(5, h - 5):
        curve = int(round(math.sin(((dy - 5) / max(1, h - 10)) * math.pi) * 6.5))
        for t in range(3):
            col = cream_sh if dy > h // 2 else cream_mid
            if t == 0 and dy < h - 7:
                col = cream_hi
            set_px(rgba, hx - curve + t, y0 + dy, (*col, 255))
    # Anchor handle join cleanly
    fill_rect(rgba, x0 - 3, y0 + 5, 4, 2, (*cream_mid, 255))
    fill_rect(rgba, x0 - 3, y0 + h - 7, 4, 2, (*cream_sh, 255))

    # Mug body (slightly rounded bottom corners)
    band_y = y0 + int(h * 0.64)
    for dy in range(h):
        yy = y0 + dy
        inset = 2 if dy == h - 1 else (1 if dy == h - 2 else 0)
        for dx in range(inset, w - inset):
            u = dx / max(1, w - 1)
            is_terra = yy >= band_y
            if is_terra:
                col = terra_sh if u < 0.28 else (terra_mid if u < 0.72 else terra_hi)
            else:
                col = cream_sh if u < 0.26 else (cream_mid if u < 0.70 else cream_hi)
            # Subtle ceramic speckling
            if ((dx * 7 + dy * 13) % 19 == 0) and not is_terra and u > 0.2:
                col = cream_sh
            # Warm candle bounce on right edge
            if dx >= w - inset - 2:
                col = tuple(min(255, int(c * 0.65 + rc * 0.35)) for c, rc in zip(col, cream_rim_warm))
            # Soft vertical cool rim on left edge from winter night
            elif dx == inset:
                col = tuple(int(c * 0.8 + rc * 0.2) for c, rc in zip(col, (108, 126, 156)))
            set_px(rgba, x0 + dx, yy, (*col, 255))

    # Oval lip & hot coffee glimpse at the top (chunkier 3D ceramic rim!)
    _fill_ellipse(rgba, cx, y0 + 1, w * 0.50, 3.4, (*cream_hi, 255))
    _fill_ellipse(rgba, cx, y0 + 1, w * 0.39, 2.2, (*coffee, 255))
    # Front inner wall lip depth + subtle coffee reflection highlight
    draw_line(rgba, cx - 5, y0 + 1, cx + 1, y0 + 1, (*coffee_hi, 255))
    draw_line(rgba, x0 + 2, y0 + 3, x0 + w - 3, y0 + 3, (*cream_mid, 255))
    draw_line(rgba, x0 + 2, y0 + 4, x0 + w - 3, y0 + 4, (*cream_hi, 255))
    draw_line(rgba, x0 + 3, y0 + 5, x0 + w - 4, y0 + 5, (*cream_sh, 255))

    # Contact shadow on sill
    fill_rect(rgba, x0 + 1, base_y, w - 2, 2, (16, 10, 8, 220))
    return (cx, y0)


def _draw_blanket(rgba: np.ndarray, x0: int, x1: int, top_y: int, sill_lip_y: int, seed: int = 3) -> None:
    """Folded dark slate-taupe knit wool blanket draped slightly over the windowsill lip."""
    dark = hex_rgb("#161920")
    mid = hex_rgb("#242a34")
    hi = hex_rgb("#353c48")
    warm_hi = hex_rgb("#5e463a")
    rng = np.random.default_rng(seed)

    # Rounded top edge & body
    for y in range(top_y, sill_lip_y + 1):
        for x in range(x0, x1):
            dist_edge = min(x - x0, x1 - 1 - x)
            if y == top_y and dist_edge < 3:
                continue
            if y == top_y + 1 and dist_edge < 1:
                continue
            knit = ((x + (y & 1) * 2) % 4 == 0) or (y % 3 == 0 and (x % 2 == 0))
            u = (x - x0) / max(1, x1 - x0 - 1)
            col = hi if (y <= top_y + 2 and knit) else (mid if knit else dark)
            # Warm amber candle sheen on right side of blanket
            if u > 0.72 and y < sill_lip_y - 1:
                if (u > 0.86 and knit) or y <= top_y + 2:
                    col = warm_hi
            set_px(rgba, x, y, (*col, 255))

    # Folded lower overhang draping over front lip of sill
    ov_x0 = x0 + 6
    ov_x1 = x1 - 8
    for y in range(sill_lip_y + 1, sill_lip_y + 7):
        for x in range(ov_x0, ov_x1):
            col = mid if ((x + y) % 3 == 0) else dark
            if y == sill_lip_y + 1:
                col = dark
            set_px(rgba, x, y, (*col, 255))
    # Tiny knit fringe tassels
    for x in range(ov_x0 + 2, ov_x1 - 1, 4):
        tlen = 2 + int(rng.integers(0, 3))
        for dy in range(tlen):
            col = hi if (dy == 0 and x > (ov_x0 + ov_x1) // 2) else mid
            set_px(rgba, x, sill_lip_y + 7 + dy, (*col, 255))


def _draw_sleeping_cat(rgba: np.ndarray, cx: int, base_y: int, scale: float = 1.0) -> tuple[int, int]:
    """Adorable curled-up sleeping pixel cat facing right toward the warm candle!

    Built with crisp sculpted ellipses, pointed sleeping ears, closed eye arc,
    fluffy curled tail wrapping around front, and dual moon/candle rim lighting.
    """
    fur_deep = hex_rgb("#0f0b10")
    fur_main = hex_rgb("#211a22")
    fur_mid = hex_rgb("#342a34")
    fur_stripe = hex_rgb("#130e14")
    ear_inner = hex_rgb("#543436")
    tail_tip = hex_rgb("#82757c")
    rim_moon = hex_rgb("#6880a8")
    rim_warm = hex_rgb("#de9650")
    rim_warm_soft = hex_rgb("#8a5735")

    def S(v: float) -> float:
        return v * scale

    def Si(v: float) -> int:
        return int(round(v * scale))

    # Draw into tiny local canvas so rim lighting & stripes apply cleanly
    cw, ch = Si(56), Si(32)
    cat = np.zeros((ch, cw, 4), dtype=np.uint8)
    ox, oy = cw // 2, ch - Si(4)

    # 1. Plump curled torso (arching softly on the left/center)
    _fill_ellipse(cat, ox - S(3), oy - S(8.5), S(16.5), S(9.2), (*fur_main, 255))
    # Lower haunch weight so cat rests flat and snug on blanket
    _fill_ellipse(cat, ox - S(4), oy - S(4.5), S(17.5), S(5.2), (*fur_main, 255))
    # Soft shoulder hump toward head
    _fill_ellipse(cat, ox + S(5), oy - S(7.5), S(9.0), S(7.5), (*fur_main, 255))
    # Flatten bottom nicely against blanket
    cat[oy + 1 :, :] = 0

    # 2. Snug fluffy tail curling from lower-left around the front toward paws
    tail_pts = [
        (ox - S(16), oy - S(4.5)),
        (ox - S(20), oy - S(3.0)),
        (ox - S(20.5), oy - S(1.0)),
        (ox - S(15), oy - S(0.5)),
        (ox - S(6), oy - S(0.5)),
        (ox + S(4), oy - S(0.5)),
    ]
    for i in range(len(tail_pts) - 1):
        _draw_thick_line(
            cat,
            int(round(tail_pts[i][0])),
            int(round(tail_pts[i][1])),
            int(round(tail_pts[i + 1][0])),
            int(round(tail_pts[i + 1][1])),
            (*fur_deep, 255),
            thickness=max(2, Si(3.2)),
        )
    # Soft pale tail tip resting right near front paws!
    _fill_ellipse(cat, ox + S(5.0), oy - S(1.0), S(3.2), S(1.9), (*tail_tip, 255))

    # 3. Round sleeping head tucked cozy on the right
    hx, hy = ox + S(11.5), oy - S(9.5)
    _fill_ellipse(cat, hx, hy, S(8.0), S(6.6), (*fur_main, 255))
    # Subtle soft cheek puff
    _fill_ellipse(cat, hx + S(2.0), hy + S(2.2), S(6.2), S(3.8), (*fur_main, 255))
    # Tucked front paw right beneath chin
    _fill_ellipse(cat, hx + S(5.2), oy - S(2.0), S(3.5), S(2.0), (*fur_mid, 255))

    # 4. Crisp pointed cat ears tilted softly & peacefully forward in sleep!
    left_ear = [(hx - S(6.8), hy - S(3.0)), (hx - S(4.2), hy - S(11.4)), (hx - S(0.4), hy - S(5.6))]
    right_ear = [(hx + S(0.8), hy - S(5.4)), (hx + S(6.2), hy - S(10.8)), (hx + S(6.8), hy - S(2.6))]
    fill_polygon(cat, left_ear, (*fur_main, 255))
    fill_polygon(cat, right_ear, (*fur_main, 255))
    # Warm muted inner ear accents
    le_in = [(hx - S(5.1), hy - S(4.6)), (hx - S(4.0), hy - S(9.0)), (hx - S(2.0), hy - S(5.8))]
    re_in = [(hx + S(2.4), hy - S(5.8)), (hx + S(5.2), hy - S(8.8)), (hx + S(5.4), hy - S(4.2))]
    fill_polygon(cat, le_in, (*ear_inner, 255))
    fill_polygon(cat, re_in, (*ear_inner, 255))

    # 5. Subtle darker tabby stripes & soft curved flank volume
    _fill_ellipse(cat, ox - S(3), oy - S(7.2), S(11.5), S(5.5), (*fur_mid, 255))
    for st_x in (-11, -5, 1):
        draw_line(
            cat,
            int(round(ox + S(st_x))),
            int(round(oy - S(15.5))),
            int(round(ox + S(st_x + 1.5))),
            int(round(oy - S(10.0))),
            (*fur_stripe, 255),
        )
    # Dark separation groove separating curled tail from belly
    draw_line(cat, int(round(ox - S(15))), oy - Si(3), int(round(ox + S(2))), oy - Si(3), (*fur_deep, 255))

    # 6. Dual rim-lighting derived straight from cat silhouette alpha!
    alpha = cat[:, :, 3] > 127
    for y in range(1, ch - 1):
        for x in range(1, cw - 1):
            if not alpha[y, x]:
                continue
            # Top/back rim facing cool winter moonlight
            if not alpha[y - 1, x] and x <= hx - S(1):
                cat[y, x] = (*rim_moon, 255)
            # Right edge rim facing warm beeswax candle!
            if not alpha[y, x + 1] or (x + 2 < cw and not alpha[y, x + 2] and x >= hx):
                if x >= ox + S(1):
                    col = rim_warm if (not alpha[y, x + 1]) else rim_warm_soft
                    cat[y, x] = (*col, 255)
            # Inner ear top-right warm gleam
            if not alpha[y - 1, x] and x > hx - S(1):
                cat[y, x] = (*rim_warm, 255)
            # Left curled tail moon glint
            if not alpha[y, x - 1] and x < ox - S(12):
                cat[y, x] = (*rim_moon, 255)

    # 7. Peaceful closed sleeping eye (soft curved smile!) + tiny nose dot
    eye_x = int(round(hx + S(1.8)))
    eye_y = int(round(hy + S(0.4)))
    set_px(cat, eye_x - 2, eye_y, (8, 5, 8, 255))
    set_px(cat, eye_x - 1, eye_y + 1, (8, 5, 8, 255))
    set_px(cat, eye_x, eye_y + 1, (8, 5, 8, 255))
    set_px(cat, eye_x + 1, eye_y + 1, (8, 5, 8, 255))
    set_px(cat, eye_x + 2, eye_y, (8, 5, 8, 255))
    # Tiny warm lash highlight beneath closed lid
    set_px(cat, eye_x, eye_y + 2, (112, 84, 78, 255))
    # Tiny muted pink nose on front profile edge + soft whisker dot
    set_px(cat, int(round(hx + S(6.4))), int(round(hy + S(1.5))), (158, 98, 88, 255))
    set_px(cat, int(round(hx + S(5.2))), int(round(hy + S(2.8))), (*fur_mid, 255))

    # Composite cat onto room_fg centered at (cx, base_y)
    dst_x0 = cx - ox
    dst_y0 = base_y - oy
    # Contact shadow on blanket
    _fill_ellipse(rgba, cx - S(2), base_y + 1, S(18), S(2.0), (10, 8, 12, 210))
    for y in range(ch):
        dy = dst_y0 + y
        if not (0 <= dy < rgba.shape[0]):
            continue
        for x in range(cw):
            dx = dst_x0 + x
            if not (0 <= dx < rgba.shape[1]):
                continue
            if cat[y, x, 3] > 0:
                rgba[dy, dx] = cat[y, x]

    return (cx + Si(2), base_y - Si(8))


def _draw_books_and_candle(
    rgba: np.ndarray,
    cx: int,
    base_y: int,
    book_w: int = 54,
) -> tuple[int, int]:
    """Stack of 2 cozy hardcover books topped with an antique brass holder & beeswax candle."""
    # Bottom book (muted forest green cloth, pages facing left)
    bw1, bh1 = book_w, 9
    bx1 = cx - bw1 // 2
    by1 = base_y - bh1
    c_green_d = hex_rgb("#13241d")
    c_green_m = hex_rgb("#1f3a30")
    c_green_h = hex_rgb("#2e5445")
    pages_hi = hex_rgb("#bca98e")
    pages_sh = hex_rgb("#877761")
    gold = hex_rgb("#a87d3b")

    fill_rect(rgba, bx1, by1, bw1, bh1, (*c_green_m, 255))
    fill_rect(rgba, bx1, by1, bw1, 2, (*c_green_h, 255))
    fill_rect(rgba, bx1, base_y - 2, bw1, 2, (*c_green_d, 255))
    # Spine facing viewer / rounded right edge
    fill_rect(rgba, bx1 + 2, by1 + 2, bw1 - 8, bh1 - 4, (*pages_hi, 255))
    for yy in range(by1 + 2, base_y - 2, 2):
        fill_rect(rgba, bx1 + 3, yy, bw1 - 10, 1, (*pages_sh, 255))
    fill_rect(rgba, bx1 + bw1 - 6, by1, 6, bh1, (*c_green_d, 255))
    # Tiny brass spine stripes
    fill_rect(rgba, bx1 + bw1 - 5, by1 + 2, 4, 1, (*gold, 255))
    fill_rect(rgba, bx1 + bw1 - 5, by1 + bh1 - 3, 4, 1, (*gold, 255))

    # Top book (muted burgundy-oxblood cloth, slightly offset & narrower)
    bw2, bh2 = book_w - 8, 8
    bx2 = cx - bw2 // 2 + 2
    by2 = by1 - bh2
    c_red_d = hex_rgb("#2e1217")
    c_red_m = hex_rgb("#4d1e25")
    c_red_h = hex_rgb("#6e2c35")
    fill_rect(rgba, bx2, by2, bw2, bh2, (*c_red_m, 255))
    fill_rect(rgba, bx2, by2, bw2, 2, (*c_red_h, 255))
    fill_rect(rgba, bx2, by1 - 1, bw2, 1, (*c_red_d, 255))
    # Spine facing forward on left
    fill_rect(rgba, bx2 + 6, by2 + 2, bw2 - 8, bh2 - 3, (*pages_hi, 255))
    for yy in range(by2 + 2, by1 - 1, 2):
        fill_rect(rgba, bx2 + 7, yy, bw2 - 10, 1, (*pages_sh, 255))
    fill_rect(rgba, bx2, by2, 6, bh2, (*c_red_d, 255))
    fill_rect(rgba, bx2 + 1, by2 + 2, 4, 1, (*gold, 255))
    # Tiny cream ribbon bookmark peeking out on the left
    fill_rect(rgba, bx2 + 14, by1 - 1, 2, 5, (198, 174, 138, 255))
    set_px(rgba, bx2 + 14, by1 + 4, (148, 124, 96, 255))

    # Warm glow bounce directly under candle on top book cover
    fill_rect(rgba, cx - 10, by2, 20, 1, (146, 86, 56, 255))

    # Brass saucer candle holder sitting squarely on top book
    holder_y = by2
    br_dark = hex_rgb("#4a3319")
    br_mid = hex_rgb("#825c2c")
    br_hi = hex_rgb("#c4964f")
    fill_rect(rgba, cx - 8, holder_y - 2, 16, 2, (*br_dark, 255))
    fill_rect(rgba, cx - 9, holder_y - 3, 18, 1, (*br_hi, 255))
    fill_rect(rgba, cx - 6, holder_y - 1, 12, 1, (*br_mid, 255))
    # Tiny brass finger ring on right
    fill_rect(rgba, cx + 9, holder_y - 4, 3, 1, (*br_hi, 255))
    fill_rect(rgba, cx + 11, holder_y - 3, 1, 2, (*br_mid, 255))
    fill_rect(rgba, cx + 9, holder_y - 1, 2, 1, (*br_dark, 255))

    # Stubby warm beeswax candle pillar
    can_w = 8
    can_h = 13
    cy0 = holder_y - 3 - can_h
    wax_sh = hex_rgb("#b89056")
    wax_mid = hex_rgb("#debc80")
    wax_hi = hex_rgb("#fae5b2")
    wax_top = hex_rgb("#fff5d1")
    for dy in range(can_h):
        yy = cy0 + dy
        for dx in range(can_w):
            # Translucent warm brightness near the top melted cup
            if dy < 3:
                col = wax_top if (1 <= dx <= can_w - 2) else wax_hi
            elif dy < 7:
                col = wax_hi if (2 <= dx <= can_w - 2) else wax_mid
            else:
                col = wax_sh if dx < 2 else (wax_mid if dx < 5 else wax_hi)
            set_px(rgba, cx - can_w // 2 + dx, yy, (*col, 255))
    # Cute frozen wax drip running down left front side
    fill_rect(rgba, cx - can_w // 2 + 1, cy0 + 2, 2, 5, (*wax_top, 255))
    set_px(rgba, cx - can_w // 2 + 2, cy0 + 7, (*wax_hi, 255))
    # Little wick at top center (live animated flame attaches right here!)
    fill_rect(rgba, cx, cy0 - 2, 1, 2, (28, 18, 12, 255))

    # Contact shadow under bottom book
    fill_rect(rgba, bx1 + 2, base_y, bw1 - 4, 2, (12, 8, 7, 220))
    return (cx, cy0 - 2)


def _draw_static_candle_flame(rgb: np.ndarray, fx: int, fy: int) -> None:
    """Crisp pixel teardrop candle flame for static PNG export."""
    outer = hex_rgb("#ff9830")
    mid = hex_rgb("#ffd666")
    core = hex_rgb("#fffce0")
    # Outer teardrop
    for dy, hw in ((-6, 0), (-5, 0), (-4, 1), (-3, 1), (-2, 2), (-1, 2), (0, 1)):
        fill_rect(rgb, fx - hw, fy + dy, hw * 2 + 1, 1, outer)
    # Warm mid
    for dy, hw in ((-4, 0), (-3, 1), (-2, 1), (-1, 1)):
        fill_rect(rgb, fx - hw, fy + dy, hw * 2 + 1, 1, mid)
    # Hot white-cream core
    fill_rect(rgb, fx, fy - 2, 1, 2, core)


def _draw_static_steam(rgb: np.ndarray, mx: int, my: int, seed: int = 11) -> None:
    """Delicate translucent curling wisps of pixel mug steam drawn in front of glass."""
    steam_hi = (242, 244, 248)
    steam_mid = (196, 208, 226)
    for wisp_i, (x_off, height, phase, speed) in enumerate([(-5, 28, 0.2, 0.27), (0, 38, 1.5, 0.22), (5, 24, 2.7, 0.31)]):
        for dy in range(2, height):
            t = dy / height
            sx = int(round(mx + x_off + math.sin(dy * speed + phase + seed * 0.1) * (1.4 + t * 3.0)))
            sy = my - dy
            alpha = (1.0 - t) ** 0.95 * (0.72 if wisp_i == 1 else 0.52)
            _blend_px(rgb, sx, sy, steam_hi if t < 0.55 else steam_mid, alpha)
            if t < 0.72 and (dy % 2 == 0):
                _blend_px(rgb, sx + 1, sy, steam_mid, alpha * 0.62)


def _build_outside_world(w: int, h: int, orient: str) -> tuple[np.ndarray, np.ndarray, list[list[float]], dict]:
    """Generate outside_sky.png (RGB), outside_village.png (RGBA), stars, and outside anchors."""
    is_land = orient == "land"

    # 1. Pure OLED night sky fading via ordered Bayer 4x4 dithering into deep midnight indigo
    if is_land:
        stops = [
            (0.00, hex_rgb("#000000")),
            (0.16, hex_rgb("#000000")),
            (0.28, hex_rgb("#040814")),
            (0.42, hex_rgb("#0b1428")),
            (0.58, hex_rgb("#121e38")),
            (0.76, hex_rgb("#192948")),
            (1.00, hex_rgb("#0d1629")),
        ]
        moon_cx, moon_cy, moon_r = 136, 59, 11
        star_min_y, star_max_y = 28, 134
        star_count, hero_count = 68, 4
        seed = 404
    else:
        stops = [
            (0.00, hex_rgb("#000000")),
            (0.18, hex_rgb("#000000")),
            (0.32, hex_rgb("#040814")),
            (0.46, hex_rgb("#0b1428")),
            (0.60, hex_rgb("#121e38")),
            (0.72, hex_rgb("#1a2b4a")),
            (1.00, hex_rgb("#0e182c")),
        ]
        moon_cx, moon_cy, moon_r = 98, 112, 13
        star_min_y, star_max_y = 52, 244
        star_count, hero_count = 72, 4
        seed = 808

    sky = bayer_gradient_v(w, h, stops, dither_zone=0.92)
    # Keep stars strictly within glass region so metadata reflects visible stars too
    stars = draw_stars(
        sky,
        seed=seed,
        count=star_count,
        max_y=star_max_y,
        hero_count=hero_count,
        min_y=star_min_y,
        avoid_circle=(moon_cx, moon_cy, moon_r + 6),
    )
    # Filter stars into glass window opening for tidy meta
    if is_land:
        stars = [s for s in stars if 84 <= s[0] <= 426]
    else:
        # Keep only inside arch ellipse top
        stars = [s for s in stars if 42 <= s[0] <= 246 and ((s[0] - 144) / 104) ** 2 + ((s[1] - 158) / 104) ** 2 <= 0.94 or s[1] >= 158]

    # Clean symmetrical pixel crescent moon with craters & subtle halo
    sky = _draw_clean_moon(sky, moon_cx, moon_cy, moon_r, waxing=not is_land)

    # Distant misty snowy ridges painted directly onto outside_sky.png for true atmospheric depth
    ridge_far = fbm1d(w, seed=seed + 5, octaves=4, base_freq=3.2 if is_land else 2.6)
    ridge_mid = fbm1d(w, seed=seed + 19, octaves=4, base_freq=4.0 if is_land else 3.0)
    b = bayer_tile(h, w)

    far_base = 140 if is_land else 258
    far_amp = 22 if is_land else 30
    mid_base = 158 if is_land else 288
    mid_amp = 18 if is_land else 26

    col_far_top = np.array(hex_rgb("#2c4166"), dtype=np.uint8)
    col_far_body = np.array(hex_rgb("#0c162b"), dtype=np.uint8)
    col_mid_top = np.array(hex_rgb("#486187"), dtype=np.uint8)
    col_mid_slope = np.array(hex_rgb("#243654"), dtype=np.uint8)
    col_mid_body = np.array(hex_rgb("#111b30"), dtype=np.uint8)

    for x in range(w):
        fy = int(round(far_base - ridge_far[x] * far_amp))
        for y in range(max(0, fy), h):
            dy = y - fy
            if dy <= 1:
                sky[y, x] = col_far_top
            elif dy < 12 and (dy / 12.0) < (1.0 - b[y, x] * 0.85):
                sky[y, x] = np.array(hex_rgb("#1b2b48"), dtype=np.uint8)
            else:
                sky[y, x] = col_far_body

    for x in range(w):
        my = int(round(mid_base - ridge_mid[x] * mid_amp))
        for y in range(max(0, my), h):
            dy = y - my
            if dy <= 1:
                sky[y, x] = col_mid_top
            elif dy < 10 and (dy / 10.0) < (1.0 - b[y, x]):
                sky[y, x] = col_mid_slope
            else:
                sky[y, x] = col_mid_body

    # 2. Foreground outside village, snowy pines, lane & vintage streetlamp (RGBA)
    village = new_rgba(w, h)
    ground_noise = fbm1d(w, seed=seed + 37, octaves=3, base_freq=3.8 if is_land else 2.8)
    snow_lit = np.array(hex_rgb("#7890b3"), dtype=np.float32)
    snow_mid = np.array(hex_rgb("#495f82"), dtype=np.float32)
    snow_sh = np.array(hex_rgb("#24334d"), dtype=np.float32)
    lane_trough = np.array(hex_rgb("#354969"), dtype=np.float32)
    lamp_pool_hi = np.array(hex_rgb("#ebb66a"), dtype=np.float32)
    lamp_pool_mid = np.array(hex_rgb("#b07c43"), dtype=np.float32)
    lamp_pool_low = np.array(hex_rgb("#684e42"), dtype=np.float32)

    if is_land:
        snow_base_y = 176
        snow_amp = 10
        lamp_base_x, lamp_base_y, lamp_top_y, lamp_dir, lamp_arm = 264, 206, 146, -1, 8
        pool_cx, pool_cy, pool_rx, pool_ry = 256, 201, 56, 21
        lane_start_y = 186
        lane_fn = lambda y: 256 - (y - 186) * 0.82 + math.sin((y - 186) * 0.08) * 6.0
        lane_w_fn = lambda y: 12.0 + (y - 186) * 0.42
    else:
        snow_base_y = 352
        snow_amp = 12
        lamp_base_x, lamp_base_y, lamp_top_y, lamp_dir, lamp_arm = 169, 396, 330, -1, 8
        pool_cx, pool_cy, pool_rx, pool_ry = 160, 390, 54, 24
        lane_start_y = 368
        lane_fn = lambda y: 156 - (y - 368) * 0.90 + math.sin((y - 368) * 0.09) * 5.0
        lane_w_fn = lambda y: 9.0 + (y - 368) * 0.36

    # Distant forest silhouette wall behind cottages — clear open space behind lamp & dark pines behind candle!
    pine_dark = hex_rgb("#070e1b")
    pine_mid = hex_rgb("#111f34")
    pine_snow = hex_rgb("#6b83a6")
    pine_warm_rim = hex_rgb("#6e4b2c")

    if is_land:
        back_trees = [
            (92, 180, 62, 18, 101),
            (116, 182, 72, 20, 102),   # Dark backdrop behind rising mug steam!
            (180, 176, 56, 16, 103),
            (198, 174, 46, 14, 104),
            (238, 170, 38, 11, 105),   # Flanks lamp cleanly on left (no antler overlap!)
            (288, 170, 34, 10, 106),   # Flanks lamp cleanly on right
            (314, 174, 52, 15, 107),
            (334, 176, 44, 13, 108),
            (388, 186, 68, 19, 109),   # Rich dark evergreen behind beeswax candle!
            (416, 182, 72, 21, 110),
        ]
    else:
        back_trees = [
            (48, 358, 88, 22, 201),
            (72, 360, 78, 19, 202),    # Backdrop behind mug steam!
            (106, 344, 58, 15, 203),
            (126, 340, 52, 14, 204),
            (180, 342, 46, 12, 205),   # Moved right so streetlamp lantern breathes freely!
            (218, 360, 76, 19, 206),   # Dark evergreen behind candle flame!
            (244, 360, 92, 22, 207),
        ]

    for (tx, tby, th, thw, tseed) in back_trees:
        near_lamp = 20 < abs(tx - lamp_base_x) < 42
        rim_side = 1 if tx < lamp_base_x else -1
        draw_pine_tree(
            village,
            tx,
            tby,
            th,
            thw,
            pine_dark,
            pine_mid,
            pine_snow,
            seed=tseed,
            snow_amount=0.66,
            rim_rgb=pine_warm_rim if near_lamp else None,
            rim_side=rim_side,
        )

    # Rolling fresh snowy terrain & winding lane
    for x in range(w):
        sy = int(round(snow_base_y - ground_noise[x] * snow_amp))
        # Subtle drift swell in foreground
        if is_land:
            sy += int(round(math.sin(x * 0.025) * 3.0))
        else:
            sy += int(round(math.sin(x * 0.04) * 3.5))
        for y in range(max(0, sy), h):
            dy = y - sy
            t_depth = clamp01(np.array([dy / max(1.0, (222 if is_land else 412) - sy)]))[0]
            # Base cool moonlit snow bands with ordered Bayer dither
            s_val = 1.0 - t_depth * 0.65 - (b[y, x] - 0.5) * 0.28
            if s_val > 0.72:
                col = snow_lit.copy()
            elif s_val > 0.40:
                col = snow_mid.copy()
            else:
                col = snow_sh.copy()

            # Subtle snow-dusted curving lane in foreground (fades organically into drift!)
            if y >= lane_start_y:
                fade_in = clamp01(np.array([(y - lane_start_y) / 14.0]))[0]
                lx = lane_fn(y)
                lw = lane_w_fn(y)
                ld = abs(x - lx)
                if ld < lw:
                    lt = ld / max(1.0, lw)
                    if lt < 0.72:
                        if fade_in * (1.0 - lt * 0.55) > b[y, x] * 0.95 + 0.10:
                            col = lane_trough.copy()
                    else:
                        if fade_in > 0.35:
                            col = snow_lit.copy() if (x > lx) else snow_mid.copy()

            # Crisp snowdrift crest highlights
            if dy <= 1:
                col = snow_lit.copy()

            # Warm Bayer-dithered amber streetlamp pool cast onto snow!
            dx_p = (x - pool_cx) / max(1.0, pool_rx)
            dy_p = (y - pool_cy) / max(1.0, pool_ry)
            dist_p = math.sqrt(dx_p * dx_p + dy_p * dy_p)
            if dist_p < 1.0:
                fall = (1.0 - dist_p) ** 1.35
                if fall > 0.62 + (b[y, x] - 0.5) * 0.30:
                    col = lamp_pool_hi.copy()
                elif fall > 0.30 + (b[y, x] - 0.5) * 0.30:
                    col = lamp_pool_mid.copy()
                elif fall > 0.10 + (b[y, x] - 0.5) * 0.26:
                    col = col * 0.38 + lamp_pool_low * 0.62

            village[y, x] = (
                int(np.clip(round(col[0]), 0, 255)),
                int(np.clip(round(col[1]), 0, 255)),
                int(np.clip(round(col[2]), 0, 255)),
                255,
            )

    # Cozy snow-blanketed village cottages with 2-4 tiny amber windows
    outside_windows: list[list[int]] = []
    if is_land:
        # Left pane cottage (placed clearly to the right of the mug!)
        outside_windows += _draw_cottage(
            village, 144, 178, 30, 14, 11,
            window_offsets=[(8, 4, 6, 5)],
            chimney_dx=22,
            with_smoke=True,
            lamp_side=1,
            seed=11,
        )
        # Center pane left cottage
        outside_windows += _draw_cottage(
            village, 204, 176, 30, 13, 10,
            window_offsets=[(7, 4, 5, 5), (18, 5, 4, 4)],
            chimney_dx=6,
            with_smoke=False,
            lamp_side=1,
            seed=12,
        )
        # Center pane small distant house behind lane
        outside_windows += _draw_cottage(
            village, 286, 171, 22, 10, 8,
            window_offsets=[(8, 3, 4, 4)],
            chimney_dx=None,
            lamp_side=-1,
            seed=13,
        )
        # Right pane cozy cottage (clearly left of candle!)
        outside_windows += _draw_cottage(
            village, 342, 179, 34, 15, 12,
            window_offsets=[(11, 5, 6, 5)],
            chimney_dx=25,
            with_smoke=True,
            lamp_side=-1,
            seed=14,
        )
        # Closer side spruces framing the left & right edges for layered depth
        draw_pine_tree(village, 88, 212, 82, 22, pine_dark, pine_mid, pine_snow, seed=121, snow_amount=0.72)
        draw_pine_tree(village, 424, 214, 86, 23, pine_dark, pine_mid, pine_snow, seed=122, snow_amount=0.72)
    else:
        # Left lower pane cottage (clearly above mug steam path!)
        outside_windows += _draw_cottage(
            village, 64, 355, 32, 15, 12,
            window_offsets=[(10, 4, 6, 5)],
            chimney_dx=23,
            with_smoke=True,
            lamp_side=1,
            seed=21,
        )
        # Right lower pane cottage
        outside_windows += _draw_cottage(
            village, 186, 350, 30, 14, 11,
            window_offsets=[(8, 4, 5, 5), (19, 5, 4, 4)],
            chimney_dx=22,
            with_smoke=True,
            lamp_side=-1,
            seed=22,
        )
        # Foreground framing pine on far right edge
        draw_pine_tree(village, 248, 404, 96, 24, pine_dark, pine_mid, pine_snow, seed=221, snow_amount=0.72)
        draw_pine_tree(village, 40, 406, 86, 21, pine_dark, pine_mid, pine_snow, seed=222, snow_amount=0.72)

    # Tiny distant wooden fence posts near the lane for storytelling charm
    fence_col = hex_rgb("#1c1a22")
    fence_snow = hex_rgb("#7e96b8")
    if is_land:
        for fx, fy in ((194, 191), (202, 194), (210, 198), (308, 194), (316, 196)):
            fill_rect(village, fx, fy - 4, 2, 5, (*fence_col, 255))
            fill_rect(village, fx, fy - 5, 2, 1, (*fence_snow, 255))
        draw_line(village, 194, 189, 210, 196, (*fence_col, 255))
        draw_line(village, 308, 192, 316, 194, (*fence_col, 255))
    else:
        for fx, fy in ((102, 372), (110, 375), (118, 379)):
            fill_rect(village, fx, fy - 4, 2, 5, (*fence_col, 255))
            fill_rect(village, fx, fy - 5, 2, 1, (*fence_snow, 255))
        draw_line(village, 102, 370, 118, 377, (*fence_col, 255))

    # Hero vintage warm streetlamp!
    bulb_x, bulb_y = _draw_streetlamp(village, lamp_base_x, lamp_base_y, lamp_top_y, arm_dir=lamp_dir, arm_len=lamp_arm)

    anchors = {
        "streetlamp": [bulb_x, bulb_y],
        "outside_windows": outside_windows,
        "moon": [moon_cx, moon_cy, moon_r],
    }
    return sky, village, stars, anchors


def _build_room_fg(w: int, h: int, orient: str) -> tuple[np.ndarray, np.ndarray, dict]:
    """Build cozy dark interior wall, wooden window frame, curtains, fairy lights, sill & props."""
    is_land = orient == "land"
    room = new_rgba(w, h)

    if is_land:
        gx0, gx1 = 82, 430
        gy0, gy1 = 26, 218
        arch_spring_y = None
        frame_thick = 8
        mullion_xs = [(186, 192), (320, 326)]
        mullion_ys = [(86, 90)]
        rod_y = 10
        rod_x0, rod_x1 = 24, 488
        sill_x0, sill_x1 = 56, 456
        sill_y0, sill_y1 = 218, 234
        pane_rects = [
            (82, 90, 186, 218),
            (192, 90, 320, 218),
            (326, 90, 430, 218),
        ]
        # Candle anchor estimate for wall/frame warm bounce
        candle_est = (388, 191)
    else:
        gx0, gx1 = 36, 252
        gy0, gy1 = 50, 408
        arch_spring_y = 158
        frame_thick = 8
        mullion_xs = [(141, 147)]
        mullion_ys = [(172, 177), (292, 297)]
        rod_y = 26
        rod_x0, rod_x1 = 8, 280
        sill_x0, sill_x1 = 18, 270
        sill_y0, sill_y1 = 408, 425
        pane_rects = [
            (36, 297, 141, 408),
            (147, 297, 252, 408),
        ]
        candle_est = (214, 381)

    # Glass opening mask (before frame/mullions/curtains/objects)
    glass_open = _draw_arch_mask(w, h, gx0, gx1, gy0, gy1, arch_spring_y)
    outer_frame_mask = _draw_arch_mask(
        w, h, gx0 - frame_thick, gx1 + frame_thick, gy0 - frame_thick, gy1, arch_spring_y
    )

    # 1. Dark OLED interior walls (espresso/charcoal wood plank aesthetic)
    wall_noise = fbm2d(h, w, seed=313 if is_land else 616, octaves=3, scale=18.0)
    b = bayer_tile(h, w)
    win_cx = (gx0 + gx1) * 0.5
    win_cy = (gy0 + gy1) * 0.5

    wall_outer = np.array(hex_rgb("#040305"), dtype=np.float32)
    wall_dark = np.array(hex_rgb("#0b080a"), dtype=np.float32)
    wall_mid = np.array(hex_rgb("#140e10"), dtype=np.float32)
    wall_lit = np.array(hex_rgb("#211616"), dtype=np.float32)
    wall_warm = np.array(hex_rgb("#3d251b"), dtype=np.float32)

    for y in range(h):
        for x in range(w):
            if glass_open[y, x]:
                continue
            # Proximity to window opening & bottom darkness
            dx = (x - win_cx) / (w * 0.55)
            dy = (y - win_cy) / (h * 0.60)
            vig = clamp01(np.array([1.0 - math.sqrt(dx * dx + dy * dy) * 0.85]))[0]
            # Vertical wood planking seams every 22px
            plank_seam = 0.0
            if (x % 22) == 0:
                plank_seam = -0.22
            elif (x % 22) == 1:
                plank_seam = 0.07
            # Subtle wainscoting below windowsill
            if y >= sill_y1:
                pan_y = y - sill_y1
                if pan_y in (8, 9) or (h - y < 12):
                    plank_seam -= 0.16
                if pan_y > 14 and ((x % 44) in (10, 34)):
                    plank_seam -= 0.12
            v = vig * 0.72 + (wall_noise[y, x] - 0.5) * 0.24 + plank_seam
            if v > 0.52 + (b[y, x] - 0.5) * 0.24:
                col = wall_lit.copy()
            elif v > 0.28 + (b[y, x] - 0.5) * 0.24:
                col = wall_mid.copy()
            elif v > 0.10 + (b[y, x] - 0.5) * 0.20:
                col = wall_dark.copy()
            else:
                col = wall_outer.copy()

            # Cozy warm candle spill grazing the right wall & sill panel
            dc = math.hypot(x - candle_est[0], y - candle_est[1])
            if dc < 115:
                cw = ((1.0 - dc / 115.0) ** 2.0) * 0.58
                if cw > b[y, x] * 0.65:
                    col = col * (1.0 - cw) + wall_warm * cw

            # Deep pure-OLED vignette at outer attic edges & bottom
            if y > h - 32:
                col *= max(0.0, (h - y) / 32.0) ** 1.35

            room[y, x] = (
                int(np.clip(round(col[0]), 0, 255)),
                int(np.clip(round(col[1]), 0, 255)),
                int(np.clip(round(col[2]), 0, 255)),
                255,
            )

    # Subtle attic ceiling slope beams in top corners for authentic attic charm!
    beam_dark = hex_rgb("#070506")
    beam_edge = hex_rgb("#1c1312")
    if is_land:
        fill_polygon(room, [(0, 0), (118, 0), (0, 62)], (*beam_dark, 255))
        draw_line(room, 118, 0, 0, 62, (*beam_edge, 255))
        fill_polygon(room, [(w - 1, 0), (w - 119, 0), (w - 1, 62)], (*beam_dark, 255))
        draw_line(room, w - 119, 0, w - 1, 62, (*beam_edge, 255))
    else:
        fill_polygon(room, [(0, 0), (88, 0), (0, 74)], (*beam_dark, 255))
        draw_line(room, 88, 0, 0, 74, (*beam_edge, 255))
        fill_polygon(room, [(w - 1, 0), (w - 89, 0), (w - 1, 74)], (*beam_dark, 255))
        draw_line(room, w - 89, 0, w - 1, 74, (*beam_edge, 255))

    # 2. Wooden window frame molding (supports both rect and arched top!)
    wood_d = hex_rgb("#130d0b")
    wood_m = hex_rgb("#241813")
    wood_h = hex_rgb("#39251b")
    wood_rim_cool = hex_rgb("#384c6d")
    wood_rim_warm = hex_rgb("#9e6838")

    frame_only = outer_frame_mask & (~glass_open)
    ys, xs = np.where(frame_only)
    for y, x in zip(ys, xs):
        # Compute simple wood grain & outer/inner molding bevel
        is_inner_edge = False
        is_outer_edge = False
        for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < w and 0 <= ny < h:
                if glass_open[ny, nx]:
                    is_inner_edge = True
                if not outer_frame_mask[ny, nx]:
                    is_outer_edge = True
        if is_inner_edge:
            # Warm rim on right/bottom side near candle, subtle moon edge on left/top
            if math.hypot(x - candle_est[0], y - candle_est[1]) < 120:
                col = wood_rim_warm
            else:
                col = wood_rim_cool
        elif is_outer_edge:
            col = wood_d
        else:
            grain = ((x * 3 + y) % 11 == 0) if arch_spring_y is None else (((x + y) % 9) == 0)
            col = wood_h if grain else wood_m
            if math.hypot(x - candle_est[0], y - candle_est[1]) < 95 and ((x + y) & 1 == 0):
                col = tuple(min(255, int(c * 0.65 + wc * 0.35)) for c, wc in zip(col, wood_rim_warm))
        room[y, x] = (*col, 255)

    # Subtle decorative keystone at the peak of the portrait arch
    if arch_spring_y is not None:
        fill_polygon(
            room,
            [(139, gy0 - frame_thick - 2), (149, gy0 - frame_thick - 2), (147, gy0 + 1), (141, gy0 + 1)],
            (*wood_h, 255),
        )
        draw_line(room, 141, gy0 + 1, 147, gy0 + 1, (*wood_rim_cool, 255))

    # 3. Mullions (clean vertical + horizontal sash bars)
    for (mx0, mx1) in mullion_xs:
        for y in range(gy0, gy1):
            for x in range(mx0, mx1):
                if not glass_open[y, x]:
                    continue
                if x == mx0:
                    col = wood_rim_cool
                elif x == mx1 - 1:
                    col = wood_rim_warm if math.hypot(x - candle_est[0], y - candle_est[1]) < 150 else wood_d
                else:
                    col = wood_h if (x == mx0 + 1) else wood_m
                room[y, x] = (*col, 255)

    for (my0, my1) in mullion_ys:
        for y in range(my0, my1):
            for x in range(gx0, gx1):
                if not glass_open[y, x]:
                    continue
                if y == my0:
                    col = wood_rim_cool
                elif y == my1 - 1:
                    col = wood_d
                else:
                    col = wood_h if (y == my0 + 1) else wood_m
                room[y, x] = (*col, 255)

    # 4. Crisp crystalline frost tucked at bottom corners of glass panes
    _draw_frost_corners(room, pane_rects, seed=505 if is_land else 909)

    # 5. Thin wire fairy lights draped gracefully along upper glass
    if is_land:
        fairy_bulbs = _draw_fairy_lights(
            room,
            swags=[
                ((84, 30), (186, 38), 7.5),
                ((192, 38), (320, 38), 10.0),
                ((326, 38), (428, 30), 7.5),
            ],
            bulb_count_per_swag=[2, 2, 2],
        )
    else:
        fairy_bulbs = _draw_fairy_lights(
            room,
            swags=[
                ((42, 146), (141, 162), 7.0),
                ((147, 162), (246, 146), 7.0),
            ],
            bulb_count_per_swag=[2, 3],
        )

    # 6. Draped dark burgundy-charcoal linen curtains + wrought bronze rod
    _draw_curtain_rod(room, rod_x0, rod_x1, rod_y)
    if is_land:
        _draw_curtains(room, -1, rod_y, 80, 168, 66, 76, h, candle_side=1, seed=41)
        _draw_curtains(room, 1, rod_y, 432, 168, 446, 436, h, candle_side=1, seed=42)
    else:
        _draw_curtains(room, -1, rod_y, 34, 322, 26, 36, h, candle_side=1, seed=51)
        _draw_curtains(room, 1, rod_y, 254, 322, 262, 252, h, candle_side=1, seed=52)

    # 7. Thick warm wooden windowsill + drop shadow + corbels
    sill_top = np.array(hex_rgb("#422b1e"), dtype=np.float32)
    sill_grain = np.array(hex_rgb("#543625"), dtype=np.float32)
    sill_lip_hi = np.array(hex_rgb("#69442e"), dtype=np.float32)
    sill_lip = np.array(hex_rgb("#2a1b13"), dtype=np.float32)
    sill_sh = np.array(hex_rgb("#0b0706"), dtype=np.float32)
    sill_warm = np.array(hex_rgb("#c47c3e"), dtype=np.float32)

    # Top horizontal shelf surface
    sill_mid_y = sill_y0 + 6
    for y in range(sill_y0, sill_mid_y):
        for x in range(sill_x0, sill_x1):
            col = sill_grain.copy() if ((x + y * 7) % 13 == 0) else sill_top.copy()
            # Cool window bounce on far edge
            if y == sill_y0:
                col = col * 0.65 + np.array([62, 82, 114], dtype=np.float32) * 0.35
            # Warm candle glow pool along sill top!
            dc = abs(x - candle_est[0])
            if dc < 110:
                m = ((1.0 - dc / 110.0) ** 1.6) * 0.56
                col = col * (1.0 - m) + sill_warm * m
            room[y, x] = (int(col[0]), int(col[1]), int(col[2]), 255)

    # Front rounded bullnose lip
    for y in range(sill_mid_y, sill_y1):
        for x in range(sill_x0 - 2, sill_x1 + 2):
            if y == sill_mid_y:
                col = sill_lip_hi.copy()
            elif y >= sill_y1 - 2:
                col = sill_sh.copy()
            else:
                col = sill_lip.copy()
            dc = abs(x - candle_est[0])
            if dc < 95 and y < sill_y1 - 2:
                m = ((1.0 - dc / 95.0) ** 1.9) * 0.42
                col = col * (1.0 - m) + sill_warm * m
            room[y, x] = (int(col[0]), int(col[1]), int(col[2]), 255)

    # Corbel brackets & crisp drop shadow underneath sill
    for dy in range(6):
        fill_rect(room, sill_x0 + 2, sill_y1 + dy, sill_x1 - sill_x0 - 4, 1, (8, 5, 5, 255))
    corbels = (sill_x0 + 26, sill_x1 - 38) if is_land else (sill_x0 + 20, sill_x1 - 32)
    for cx_b in corbels:
        fill_polygon(
            room,
            [(cx_b, sill_y1), (cx_b + 12, sill_y1), (cx_b + 10, sill_y1 + 14), (cx_b + 2, sill_y1 + 14)],
            (*wood_m, 255),
        )
        draw_line(room, cx_b + 2, sill_y1 + 1, cx_b + 10, sill_y1 + 1, (*wood_h, 255))
        draw_line(room, cx_b + 2, sill_y1 + 14, cx_b + 10, sill_y1 + 14, (*wood_d, 255))

    # 8. Cozy objects resting on the windowsill!
    if is_land:
        # Chunky mug (left, steam rises clearly in front of sky/trees!)
        mug_x, mug_y = _draw_mug(room, cx=120, base_y=sill_y0 + 3, w=28, h=25)
        # Folded blanket + sleeping curled-up cat (center-right)
        _draw_blanket(room, 278, 356, sill_y0 - 3, sill_y1 - 4, seed=71)
        cat_x, cat_y = _draw_sleeping_cat(room, cx=317, base_y=sill_y0 - 2, scale=1.08)
        # 2 hardcover books + antique brass holder + beeswax candle (right)
        candle_x, candle_y = _draw_books_and_candle(room, cx=390, base_y=sill_y0 + 3, book_w=56)
    else:
        mug_x, mug_y = _draw_mug(room, cx=76, base_y=sill_y0 + 3, w=26, h=24)
        _draw_blanket(room, 106, 184, sill_y0 - 3, sill_y1 - 4, seed=72)
        cat_x, cat_y = _draw_sleeping_cat(room, cx=145, base_y=sill_y0 - 2, scale=0.98)
        candle_x, candle_y = _draw_books_and_candle(room, cx=214, base_y=sill_y0 + 3, book_w=48)

    # STRICT zero-leak window mask: 255 ONLY inside glass opening where foreground is fully transparent!
    win_mask = np.where(glass_open & (room[:, :, 3] < 128), 255, 0).astype(np.uint8)

    anchors = {
        "glass_box": [gx0, gy0, gx1, gy1],
        "mug_steam": [mug_x, mug_y],
        "candle": [candle_x, candle_y],
        "fairy_bulbs": fairy_bulbs,
        "cat": [cat_x, cat_y],
    }
    return room, win_mask, anchors


def generate(orient: str) -> None:
    w, h, out_dir = scene_dirs(SLUG, orient)
    is_land = orient == "land"

    outside_sky, outside_village, stars, out_anchors = _build_outside_world(w, h, orient)
    room_fg, window_mask, fg_anchors = _build_room_fg(w, h, orient)

    # Save required PNG layers
    f_sky = save_layer(outside_sky, out_dir, "outside_sky")
    f_vil = save_layer(outside_village, out_dir, "outside_village")
    f_mask = save_layer(window_mask, out_dir, "window_mask")
    f_fg = save_layer(room_fg, out_dir, "room_fg")

    anchors = {
        "glass_box": fg_anchors["glass_box"],
        "streetlamp": out_anchors["streetlamp"],
        "mug_steam": fg_anchors["mug_steam"],
        "candle": fg_anchors["candle"],
        "fairy_bulbs": fg_anchors["fairy_bulbs"],
        "cat": fg_anchors["cat"],
        "outside_windows": out_anchors["outside_windows"],
        "moon": out_anchors["moon"],
    }

    meta = {
        "scene": SLUG,
        "orient": orient,
        "width": w,
        "height": h,
        "layers": {
            "outside_sky": f_sky,
            "outside_village": f_vil,
            "window_mask": f_mask,
            "room_fg": f_fg,
        },
        "stars": stars,
        "anchors": anchors,
    }
    save_meta(out_dir, meta)

    # Composite static wallpaper export with strictly-masked snowfall, glows, flame & steam!
    comp = composite_rgba_over_rgb(outside_sky, outside_village)

    # Warm halos strictly behind glass (streetlamp & tiny distant village windows)
    lx, ly = out_anchors["streetlamp"]
    mask_f = (window_mask > 127).astype(np.float32)
    comp = _blend_warm_glow(comp, lx, ly, 42, 40, (224, 144, 52), strength=0.66, falloff=1.9, mask=mask_f)
    for (wx, wy, ww, wh) in out_anchors["outside_windows"]:
        comp = _blend_warm_glow(
            comp, wx + ww * 0.5, wy + wh * 0.5, 13, 11, (220, 134, 46), strength=0.45, falloff=2.0, mask=mask_f
        )

    # Crisp falling snowflakes strictly masked behind the glass!
    warm_centers = [(lx, ly, 46.0, (255, 206, 124))]
    for (wx, wy, ww, wh) in out_anchors["outside_windows"]:
        warm_centers.append((wx + ww * 0.5, wy + wh * 0.5, 13.0, (255, 196, 108)))
    comp = draw_static_snow(
        comp,
        seed=1337 if is_land else 2674,
        count=230 if is_land else 260,
        mask=window_mask,
        warm_centers=warm_centers,
    )

    # Composite cozy interior room over outside view
    comp = composite_rgba_over_rgb(comp, room_fg)

    # Tiny warm halos around fairy-light bulbs (in front of glass)
    for (fx, fy) in fg_anchors["fairy_bulbs"]:
        comp = _blend_warm_glow(comp, fx, fy, 12, 12, (238, 162, 64), strength=0.50, falloff=2.1)

    # Rich golden beeswax candle flame + soft amber halo (no white blowout on snow!)
    cx, cy = fg_anchors["candle"]
    comp = _blend_warm_glow(comp, cx, cy - 3, 44, 40, (218, 114, 30), strength=0.44, falloff=2.1)
    comp = _blend_warm_glow(comp, cx, cy - 3, 13, 12, (255, 178, 62), strength=0.62, falloff=1.75)
    _draw_static_candle_flame(comp, cx, cy)

    # Delicate rising pixel steam curling in front of the glass!
    mx, my = fg_anchors["mug_steam"]
    _draw_static_steam(comp, mx, my, seed=11 if is_land else 22)

    out_png = export_wallpaper_pair(comp, SLUG, orient)
    print(f"[{orient}] saved layers -> {out_dir}")
    print(f"[{orient}] saved 5x png -> {out_png} ({w*5}x{h*5}), stars={len(stars)}, mask_px={int((window_mask > 127).sum())}")


if __name__ == "__main__":
    generate("land")
    generate("port")
