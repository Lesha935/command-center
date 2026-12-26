"""Shared crisp pixel-art library for Command Center minimalist night wallpapers.

Logical resolutions (exact 5x integer scale to dual monitors):
  - landscape: 512 x 288  -> 2560 x 1440 (5x NEAREST)
  - portrait:  288 x 512  -> 1440 x 2560 (5x NEAREST)

Zero blur, Bayer 4x4 ordered dithering, pure OLED #000000 support.
"""
from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Iterable, Sequence

import numpy as np
from PIL import Image

LAND_W, LAND_H = 512, 288
PORT_W, PORT_H = 288, 512
SCALE = 5

ROOT = Path(r"D:\CommandCenter")
ORIG_DIR = ROOT / "wallpapers" / "originals"
ASSETS_ROOT = ROOT / "web" / "live" / "pixel" / "assets"

# Classic 4x4 Bayer threshold matrix normalized to [0, 1)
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
)


def bayer_tile(h: int, w: int) -> np.ndarray:
    ty = (h + 3) // 4
    tx = (w + 3) // 4
    return np.tile(BAYER4, (ty, tx))[:h, :w]


def clamp01(arr: np.ndarray) -> np.ndarray:
    return np.clip(arr, 0.0, 1.0)


def hex_rgb(h: str) -> tuple[int, int, int]:
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def new_rgb(w: int, h: int, color: Sequence[int] = (0, 0, 0)) -> np.ndarray:
    arr = np.zeros((h, w, 3), dtype=np.uint8)
    arr[:, :] = color
    return arr


def new_rgba(w: int, h: int, color: Sequence[int] = (0, 0, 0, 0)) -> np.ndarray:
    arr = np.zeros((h, w, 4), dtype=np.uint8)
    arr[:, :] = color
    return arr


def composite_rgba_over_rgb(bg_rgb: np.ndarray, fg_rgba: np.ndarray) -> np.ndarray:
    a = fg_rgba[:, :, 3:4].astype(np.float32) / 255.0
    out = bg_rgb.astype(np.float32) * (1.0 - a) + fg_rgba[:, :, :3].astype(np.float32) * a
    return np.clip(np.round(out), 0, 255).astype(np.uint8)


def composite_rgba_over_rgba(dst: np.ndarray, src: np.ndarray) -> np.ndarray:
    sa = src[:, :, 3:4].astype(np.float32) / 255.0
    da = dst[:, :, 3:4].astype(np.float32) / 255.0
    oa = sa + da * (1.0 - sa)
    safe = np.where(oa > 1e-6, oa, 1.0)
    rgb = (
        src[:, :, :3].astype(np.float32) * sa
        + dst[:, :, :3].astype(np.float32) * da * (1.0 - sa)
    ) / safe
    out = np.zeros_like(dst)
    out[:, :, :3] = np.clip(np.round(rgb), 0, 255).astype(np.uint8)
    out[:, :, 3:4] = np.clip(np.round(oa * 255.0), 0, 255).astype(np.uint8)
    return out


def set_px(img: np.ndarray, x: int, y: int, color: Sequence[int]) -> None:
    h, w = img.shape[:2]
    if 0 <= x < w and 0 <= y < h:
        img[y, x] = color


def fill_rect(img: np.ndarray, x: int, y: int, w: int, h: int, color: Sequence[int]) -> None:
    ih, iw = img.shape[:2]
    x0 = max(0, int(x))
    y0 = max(0, int(y))
    x1 = min(iw, int(x + w))
    y1 = min(ih, int(y + h))
    if x1 > x0 and y1 > y0:
        img[y0:y1, x0:x1] = color


def draw_line(img: np.ndarray, x0: int, y0: int, x1: int, y1: int, color: Sequence[int]) -> None:
    """Crisp Bresenham integer pixel line."""
    x0, y0, x1, y1 = int(x0), int(y0), int(x1), int(y1)
    dx = abs(x1 - x0)
    dy = -abs(y1 - y0)
    sx = 1 if x0 < x1 else -1
    sy = 1 if y0 < y1 else -1
    err = dx + dy
    while True:
        set_px(img, x0, y0, color)
        if x0 == x1 and y0 == y1:
            break
        e2 = 2 * err
        if e2 >= dy:
            err += dy
            x0 += sx
        if e2 <= dx:
            err += dx
            y0 += sy


def fill_circle(img: np.ndarray, cx: int, cy: int, r: int, color: Sequence[int]) -> None:
    ih, iw = img.shape[:2]
    y0 = max(0, int(cy - r))
    y1 = min(ih, int(cy + r + 1))
    x0 = max(0, int(cx - r))
    x1 = min(iw, int(cx + r + 1))
    if x1 <= x0 or y1 <= y0:
        return
    yy, xx = np.ogrid[y0:y1, x0:x1]
    mask = (xx - cx) ** 2 + (yy - cy) ** 2 <= r * r + r * 0.25
    img[y0:y1, x0:x1][mask] = color


def fill_polygon(img: np.ndarray, pts: Sequence[tuple[float, float]], color: Sequence[int]) -> None:
    """Crisp un-antialiased scanline polygon fill."""
    from PIL import ImageDraw

    ih, iw = img.shape[:2]
    mask_im = Image.new("1", (iw, ih), 0)
    dr = ImageDraw.Draw(mask_im)
    dr.polygon([(int(round(x)), int(round(y))) for x, y in pts], fill=1)
    mask = np.asarray(mask_im, dtype=bool)
    img[mask] = color


# --- Deterministic noise ---
def _hash1(n: np.ndarray, seed: int) -> np.ndarray:
    x = (n.astype(np.int64) * 374761393 + seed * 668265263) & 0xFFFFFFFF
    x = ((x ^ (x >> 13)) * 1274126177) & 0xFFFFFFFF
    x = x ^ (x >> 16)
    return (x & 0xFFFFFF).astype(np.float32) / float(0x1000000)


def _hash2(ix: np.ndarray, iy: np.ndarray, seed: int) -> np.ndarray:
    x = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    x = ((x ^ (x >> 13)) * 1274126177) & 0xFFFFFFFF
    x = x ^ (x >> 16)
    return (x & 0xFFFFFF).astype(np.float32) / float(0x1000000)


def fbm1d(length: int, seed: int = 1, octaves: int = 4, base_freq: float = 4.0) -> np.ndarray:
    xs = np.linspace(0.0, 1.0, length, dtype=np.float32)
    out = np.zeros(length, dtype=np.float32)
    amp = 0.5
    norm = 0.0
    freq = base_freq
    for o in range(octaves):
        p = xs * freq
        i0 = np.floor(p).astype(np.int64)
        f = p - i0
        u = f * f * (3.0 - 2.0 * f)
        v0 = _hash1(i0, seed + o * 31)
        v1 = _hash1(i0 + 1, seed + o * 31)
        out += (v0 * (1.0 - u) + v1 * u) * amp
        norm += amp
        amp *= 0.5
        freq *= 2.05
    return out / max(norm, 1e-6)


def fbm2d(h: int, w: int, seed: int = 1, octaves: int = 4, scale: float = 48.0) -> np.ndarray:
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    out = np.zeros((h, w), dtype=np.float32)
    amp = 0.5
    norm = 0.0
    freq = 1.0 / max(1.0, scale)
    for o in range(octaves):
        px = xx * freq
        py = yy * freq
        x0 = np.floor(px).astype(np.int64)
        y0 = np.floor(py).astype(np.int64)
        fx = px - x0
        fy = py - y0
        ux = fx * fx * (3.0 - 2.0 * fx)
        uy = fy * fy * (3.0 - 2.0 * fy)
        v00 = _hash2(x0, y0, seed + o * 97)
        v10 = _hash2(x0 + 1, y0, seed + o * 97)
        v01 = _hash2(x0, y0 + 1, seed + o * 97)
        v11 = _hash2(x0 + 1, y0 + 1, seed + o * 97)
        top = v00 * (1.0 - ux) + v10 * ux
        bot = v01 * (1.0 - ux) + v11 * ux
        out += (top * (1.0 - uy) + bot * uy) * amp
        norm += amp
        amp *= 0.5
        freq *= 2.07
    return out / max(norm, 1e-6)


# --- Ordered Bayer dithering ---
def bayer_gradient_v(
    w: int,
    h: int,
    stops: Sequence[tuple[float, Sequence[int]]],
    dither_zone: float = 0.85,
) -> np.ndarray:
    """Build a crisp ordered-dithered vertical sky gradient from palette stops.

    stops: list of (y_frac in [0,1], (r,g,b)), sorted ascending.
    Each band transitions cleanly through a Bayer 4x4 matrix — pure pixel art feel.
    """
    assert len(stops) >= 2
    b = bayer_tile(h, w)
    out = np.zeros((h, w, 3), dtype=np.uint8)
    ys = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]

    for i in range(len(stops) - 1):
        y0, c0 = stops[i]
        y1, c1 = stops[i + 1]
        in_band = (ys >= y0) & (ys <= y1 if i == len(stops) - 2 else ys < y1)
        t = clamp01((ys - y0) / max(1e-6, y1 - y0))
        # Center Bayer transition inside each palette step
        if dither_zone < 1.0:
            edge = (1.0 - dither_zone) * 0.5
            t = clamp01((t - edge) / max(1e-6, dither_zone))
        pick_next = t > b
        c0_arr = np.array(c0, dtype=np.uint8)
        c1_arr = np.array(c1, dtype=np.uint8)
        band = np.where(pick_next[:, :, None], c1_arr, c0_arr)
        out = np.where(in_band[:, :, None], band, out)
    return out


def bayer_radial_glow(
    rgb: np.ndarray,
    cx: float,
    cy: float,
    rx: float,
    ry: float,
    color: Sequence[int],
    strength: float = 0.85,
    falloff: float = 1.9,
    mask: np.ndarray | None = None,
) -> np.ndarray:
    """Add crisp Bayer-dithered radial warm/cool light spill onto an RGB canvas."""
    h, w = rgb.shape[:2]
    b = bayer_tile(h, w)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    dist = np.sqrt(((xx - cx) / max(1.0, rx)) ** 2 + ((yy - cy) / max(1.0, ry)) ** 2)
    intens = clamp01(1.0 - dist) ** falloff * strength
    if mask is not None:
        intens *= mask.astype(np.float32)
    # 3 crisp quantized brightness bands dithered via Bayer
    levels = intens * 3.0
    q = np.floor(levels) + ((levels - np.floor(levels)) > b).astype(np.float32)
    q = np.clip(q / 3.0, 0.0, 1.0)[:, :, None]
    out = rgb.astype(np.float32) + q * np.array(color, dtype=np.float32)
    return np.clip(np.round(out), 0, 255).astype(np.uint8)


def bayer_beam(
    rgb: np.ndarray,
    x0: float,
    y0: float,
    angle_rad: float,
    half_spread_rad: float,
    length: float,
    color: Sequence[int],
    strength: float = 0.72,
    mask: np.ndarray | None = None,
) -> np.ndarray:
    """Add a crisp ordered-dithered volumetric light cone."""
    h, w = rgb.shape[:2]
    b = bayer_tile(h, w)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    dx = xx - x0
    dy = yy - y0
    dist = np.sqrt(dx * dx + dy * dy)
    ang = np.arctan2(dy, dx)
    diff = np.abs(((ang - angle_rad + math.pi) % (2 * math.pi)) - math.pi)
    ang_fall = clamp01(1.0 - diff / max(1e-4, half_spread_rad)) ** 1.35
    rad_fall = clamp01(1.0 - dist / max(1.0, length)) ** 1.45
    intens = ang_fall * rad_fall * strength
    if mask is not None:
        intens *= mask.astype(np.float32)
    levels = intens * 3.0
    q = np.floor(levels) + ((levels - np.floor(levels)) > b).astype(np.float32)
    q = np.clip(q / 3.0, 0.0, 1.0)[:, :, None]
    out = rgb.astype(np.float32) + q * np.array(color, dtype=np.float32)
    return np.clip(np.round(out), 0, 255).astype(np.uint8)


# --- Stars, Moon, Pines, Windows, Reflections ---
def draw_stars(
    rgb: np.ndarray,
    seed: int,
    count: int,
    max_y: int,
    hero_count: int = 5,
    palette: Sequence[Sequence[int]] | None = None,
    min_y: int = 1,
    avoid_circle: tuple[float, float, float] | None = None,
) -> list[list[float]]:
    """Draw pinpoint crisp pixel stars & cross sparkles. Returns star metadata for live animation."""
    rng = np.random.default_rng(seed)
    h, w = rgb.shape[:2]
    if palette is None:
        palette = [
            (255, 255, 255),
            (212, 232, 255),
            (178, 210, 245),
            (255, 242, 214),
            (145, 165, 200),
        ]
    stars: list[list[float]] = []
    placed = 0
    tries = 0
    while placed < count and tries < count * 8:
        tries += 1
        x = int(rng.integers(2, w - 2))
        y = int(rng.integers(min_y, max(min_y + 1, min(h - 2, max_y))))
        if avoid_circle is not None:
            cx, cy, cr = avoid_circle
            if (x - cx) ** 2 + (y - cy) ** 2 < (cr + 5) ** 2:
                continue
        is_hero = placed < hero_count
        # Keep stars sparser near horizon so upper OLED sky sparkles gracefully
        if not is_hero and rng.random() > (1.0 - (y / max(1, max_y)) * 0.65):
            continue
        tint_idx = int(rng.integers(0, len(palette)))
        col = palette[tint_idx]
        if is_hero:
            set_px(rgb, x, y, (255, 255, 255))
            dim = tuple(int(c * 0.52) for c in col)
            for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                set_px(rgb, x + dx, y + dy, dim)
            if placed < 2:
                faint = tuple(int(c * 0.28) for c in col)
                for dx, dy in ((-2, 0), (2, 0), (0, -2), (0, 2)):
                    set_px(rgb, x + dx, y + dy, faint)
            size = 2
        else:
            bright = 0.55 + 0.45 * float(rng.random())
            dim_col = tuple(int(c * bright) for c in col)
            set_px(rgb, x, y, dim_col)
            size = 1
        phase = round(float(rng.random() * math.tau), 3)
        stars.append([x, y, size, phase, tint_idx])
        placed += 1
    return stars


def draw_moon(
    rgb: np.ndarray,
    cx: int,
    cy: int,
    r: int,
    lit_rgb: Sequence[int] = (232, 240, 252),
    mid_rgb: Sequence[int] = (182, 198, 224),
    crater_rgb: Sequence[int] = (142, 160, 190),
    shadow_rgb: Sequence[int] | None = (10, 16, 30),
    crescent_offset: float = 0.0,
    halo_rgb: Sequence[int] = (28, 44, 72),
    halo_strength: float = 0.52,
) -> np.ndarray:
    """Draw a razor-sharp pixel moon (full or crescent) with subtle craters and dithered halo."""
    if halo_strength > 0:
        rgb = bayer_radial_glow(rgb, cx, cy, r * 3.1, r * 3.1, halo_rgb, strength=halo_strength, falloff=2.1)
    h, w = rgb.shape[:2]
    rng = np.random.default_rng(int(cx * 31 + cy * 17 + r * 7))
    # Precompute a few soft pixel crater spots
    craters = []
    for _ in range(max(3, r // 2)):
        ang = float(rng.random() * math.tau)
        rr = float(rng.random() ** 0.7) * r * 0.72
        craters.append((cx + math.cos(ang) * rr, cy + math.sin(ang) * rr, max(1.0, r * float(rng.uniform(0.11, 0.24)))))

    sh_x = cx + crescent_offset * r
    sh_y = cy - crescent_offset * r * 0.28
    b = bayer_tile(h, w)
    y0, y1 = max(0, cy - r - 1), min(h, cy + r + 2)
    x0, x1 = max(0, cx - r - 1), min(w, cx + r + 2)
    for y in range(y0, y1):
        for x in range(x0, x1):
            d2 = (x - cx) ** 2 + (y - cy) ** 2
            if d2 > r * r + r * 0.15:
                continue
            if abs(crescent_offset) > 0.01:
                sd2 = (x - sh_x) ** 2 + (y - sh_y) ** 2
                if sd2 < (r * 0.92) ** 2:
                    if shadow_rgb is not None:
                        rgb[y, x] = shadow_rgb
                    continue
            # Slight spherical limb shading via Bayer
            nx = (x - cx) / max(1.0, r)
            ny = (y - cy) / max(1.0, r)
            shade = 0.65 - 0.35 * (nx * 0.45 + ny * 0.45) - 0.28 * (d2 / max(1.0, r * r))
            col = lit_rgb if shade > b[y, x] * 0.65 + 0.12 else mid_rgb
            for crx, cry, crr in craters:
                if (x - crx) ** 2 + (y - cry) ** 2 <= crr * crr:
                    col = crater_rgb if shade < 0.62 else mid_rgb
                    break
            rgb[y, x] = col
    return rgb


def draw_pine_tree(
    rgba: np.ndarray,
    cx: int,
    base_y: int,
    height: int,
    half_w: int,
    dark_rgb: Sequence[int],
    mid_rgb: Sequence[int],
    snow_rgb: Sequence[int] | None,
    seed: int = 1,
    snow_amount: float = 0.68,
    rim_rgb: Sequence[int] | None = None,
    rim_side: int = -1,
    trunk_rgb: Sequence[int] | None = (24, 18, 16),
) -> None:
    """Draw a lush organic Nordic spruce/pine tree with staggered boughs and snow caps."""
    rng = np.random.default_rng(seed)
    h, w = rgba.shape[:2]
    # Short trunk at base
    trunk_h = max(2, int(height * 0.12))
    trunk_w = max(1, int(half_w * 0.22))
    if trunk_rgb is not None:
        fill_rect(rgba, cx - trunk_w // 2, base_y - trunk_h, trunk_w, trunk_h + 1, (*trunk_rgb, 255))

    top_y = base_y - height
    body_h = height - max(1, trunk_h // 2)
    tiers = max(4, int(body_h / 7))

    for ti in range(tiers):
        frac = (ti + 0.5) / tiers
        ty0 = int(top_y + frac * body_h - body_h / tiers * 0.85)
        ty1 = int(top_y + frac * body_h + body_h / tiers * 0.55)
        tier_hw = max(2, int(half_w * (0.18 + 0.86 * (frac ** 0.88)) * float(rng.uniform(0.86, 1.12))))
        for y in range(max(0, ty0), min(h, ty1 + 1)):
            u = (y - ty0) / max(1, ty1 - ty0)
            span = max(0, int(tier_hw * (0.15 + 0.92 * u)))
            jitter_l = int(rng.integers(-1, 2)) if u > 0.35 else 0
            jitter_r = int(rng.integers(-1, 2)) if u > 0.35 else 0
            lx = cx - span + jitter_l
            rx = cx + span + jitter_r
            for x in range(max(0, lx), min(w, rx + 1)):
                dx = x - cx
                edge_dist = min(x - lx, rx - x)
                # Interior darker, bough tips slightly lighter
                col = mid_rgb if (edge_dist <= 1 and u > 0.5) or (u > 0.72 and ((x + y) & 1) == 0) else dark_rgb
                if rim_rgb is not None and ((rim_side < 0 and x <= lx + 1) or (rim_side > 0 and x >= rx - 1)):
                    col = rim_rgb
                # Delicate snow resting on upper outer edges of each bough
                if snow_rgb is not None and snow_amount > 0.05:
                    on_bough_top = (u < 0.42 and edge_dist <= max(1, int(span * 0.55))) or (
                        u > 0.78 and abs(dx) > int(span * 0.45) and float(rng.random()) < 0.35
                    )
                    if on_bough_top and float(rng.random()) < snow_amount * (0.72 + 0.28 * (1.0 - abs(dx) / max(1, span))):
                        col = snow_rgb
                rgba[y, x] = (*col, 255)
    # Crisp spire tip
    set_px(rgba, cx, max(0, top_y - 1), (*(snow_rgb if (snow_rgb and snow_amount > 0.4) else mid_rgb), 255))
    set_px(rgba, cx, max(0, top_y), (*mid_rgb, 255))


def draw_window(
    rgba: np.ndarray,
    x: int,
    y: int,
    w: int,
    h: int,
    frame_rgb: Sequence[int] = (32, 22, 18),
    glow_rgb: Sequence[int] = (255, 192, 92),
    core_rgb: Sequence[int] = (255, 232, 166),
    mullion_cols: int = 2,
    mullion_rows: int = 2,
    curtain_rgb: Sequence[int] | None = None,
) -> None:
    """Draw a cozy lit cabin/house window with warm gradient panes and wooden mullions."""
    fill_rect(rgba, x - 1, y - 1, w + 2, h + 2, (*frame_rgb, 255))
    for yy in range(h):
        for xx in range(w):
            # Subtle vertical warmth (brighter core near bottom/center)
            t = 1.0 - abs((xx + 0.5) / max(1, w) - 0.5) * 1.4
            ty = (yy + 0.5) / max(1, h)
            col = core_rgb if (t + ty * 0.45) > 0.95 else glow_rgb
            set_px(rgba, x + xx, y + yy, (*col, 255))
    if curtain_rgb is not None and w >= 6:
        for yy in range(h):
            cw = 1 if yy < h * 0.6 else 2
            for xx in range(cw):
                set_px(rgba, x + xx, y + yy, (*curtain_rgb, 255))
                set_px(rgba, x + w - 1 - xx, y + yy, (*curtain_rgb, 255))
    for c in range(1, mullion_cols):
        mx = x + (w * c) // mullion_cols
        fill_rect(rgba, mx, y, 1, h, (*frame_rgb, 255))
    for r in range(1, mullion_rows):
        my = y + (h * r) // mullion_rows
        fill_rect(rgba, x, my, w, 1, (*frame_rgb, 255))
    # Tiny wooden sill with snow lip
    fill_rect(rgba, x - 2, y + h + 1, w + 4, 1, (*frame_rgb, 255))


def apply_static_water_reflection(
    rgb: np.ndarray,
    water_y0: int,
    water_y1: int,
    water_mask: np.ndarray | None = None,
    seed: int = 7,
    ripple_amp: float = 2.2,
    tint_rgb: Sequence[int] = (6, 12, 24),
    refl_strength: float = 0.56,
) -> np.ndarray:
    """Create crisp pixel-art lake/sea reflections by flipping and rippling rows above water_y0."""
    out = rgb.copy()
    h, w = rgb.shape[:2]
    b = bayer_tile(h, w)
    water_y0 = max(1, min(h - 1, int(water_y0)))
    water_y1 = max(water_y0 + 1, min(h, int(water_y1)))

    for y in range(water_y0, water_y1):
        dy = y - water_y0
        sy = water_y0 - 1 - dy
        if sy < 0:
            break
        shift = int(round(math.sin(dy * 0.62 + seed) * ripple_amp * (0.3 + 0.7 * (dy / max(1, water_y1 - water_y0)))
                          + math.cos(dy * 1.47 + seed * 1.7) * (ripple_amp * 0.45)))
        fade = refl_strength * (1.0 - 0.58 * (dy / max(1, water_y1 - water_y0)))
        src_row = rgb[sy]
        xs = np.clip(np.arange(w) + shift, 0, w - 1)
        refl = src_row[xs].astype(np.float32) * fade + np.array(tint_rgb, dtype=np.float32) * (1.0 - fade)
        # Subtle horizontal scanline dark ripple bands (pure pixel-art water feel)
        rip = 0.5 + 0.5 * math.sin(dy * 1.15 + seed * 0.7)
        if rip > 0.72:
            refl *= 0.82
        # Dithered crisp highlight glints on bright reflected lights
        lum = (refl[:, 0] * 0.3 + refl[:, 1] * 0.59 + refl[:, 2] * 0.11) / 255.0
        glint = (lum > 0.32) & (b[y] > 0.78)
        refl[glint] = np.minimum(255.0, refl[glint] * 1.25 + 18.0)

        new_row = np.clip(np.round(refl), 0, 255).astype(np.uint8)
        if water_mask is not None:
            m = water_mask[y] > 127
            out[y, m] = new_row[m]
        else:
            out[y] = new_row
    return out


def draw_static_snow(
    rgb: np.ndarray,
    seed: int,
    count: int = 180,
    mask: np.ndarray | None = None,
    warm_centers: Sequence[tuple[float, float, float, Sequence[int]]] = (),
) -> np.ndarray:
    """Sprinkle crisp 1px, 2px, and rare cross snowflakes for static PNG export."""
    out = rgb.copy()
    h, w = out.shape[:2]
    rng = np.random.default_rng(seed)
    for i in range(count):
        x = int(rng.integers(2, w - 2))
        y = int(rng.integers(2, h - 2))
        if mask is not None and mask[y, x] < 128:
            continue
        roll = float(rng.random())
        base_col = np.array([224, 236, 252], dtype=np.float32) if roll < 0.7 else np.array([255, 255, 255], dtype=np.float32)
        if roll < 0.38:
            base_col *= 0.58
        for cx, cy, cr, wcol in warm_centers:
            d = math.hypot(x - cx, y - cy)
            if d < cr:
                mix = (1.0 - d / cr) * 0.75
                base_col = base_col * (1.0 - mix) + np.array(wcol, dtype=np.float32) * mix
        col = tuple(int(np.clip(c, 0, 255)) for c in base_col)
        if roll > 0.94:
            # Tiny 3x3 cross flake
            set_px(out, x, y, col)
            dim = tuple(int(c * 0.65) for c in col)
            for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                if mask is None or (0 <= y + dy < h and 0 <= x + dx < w and mask[y + dy, x + dx] >= 128):
                    set_px(out, x + dx, y + dy, dim)
        elif roll > 0.80:
            fill_rect(out, x, y, 2, 2, col)
        else:
            set_px(out, x, y, col)
    return out


def save_layer(arr: np.ndarray, out_dir: Path, name: str) -> str:
    out_dir.mkdir(parents=True, exist_ok=True)
    mode = "RGBA" if (arr.ndim == 3 and arr.shape[2] == 4) else ("L" if arr.ndim == 2 else "RGB")
    fn = f"{name}.png"
    Image.fromarray(arr, mode=mode).save(out_dir / fn, "PNG", optimize=True)
    return fn


def export_wallpaper_pair(rgb: np.ndarray, slug: str, orient: str) -> Path:
    """Save crisp 5x nearest-neighbor upscaled PNG into wallpapers/originals/."""
    ORIG_DIR.mkdir(parents=True, exist_ok=True)
    h, w = rgb.shape[:2]
    expected = (LAND_H, LAND_W) if orient == "land" else (PORT_H, PORT_W)
    assert (h, w) == expected, f"Expected {expected}, got {(h, w)}"
    im = Image.fromarray(rgb, mode="RGB").resize((w * SCALE, h * SCALE), Image.Resampling.NEAREST)
    out = ORIG_DIR / f"pixel_{slug}_{orient}.png"
    im.save(out, "PNG", optimize=True)
    return out


def save_meta(out_dir: Path, meta: dict) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    p = out_dir / "meta.json"
    p.write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    return p


def scene_dirs(slug: str, orient: str) -> tuple[int, int, Path]:
    w, h = (LAND_W, LAND_H) if orient == "land" else (PORT_W, PORT_H)
    d = ASSETS_ROOT / slug / orient
    d.mkdir(parents=True, exist_ok=True)
    return w, h, d
