#!/usr/bin/env python3
"""
Night Snow Cinema Renderer — RTX 4070 Ti (h264_nvenc)
Renders two seamless 30-minute (1800s, 24fps) atmospheric living movies:
  1. D:\\CommandCenter\\wallpapers\\movies\\main_night_snow_30m.mp4  (2560x1440)
  2. D:\\CommandCenter\\wallpapers\\movies\\vert_night_snow_30m.mp4  (1440x2560)

Each of the 12 chapters from scene_maps.json is rendered as a mathematically
seamless 18-second (432-frame) living master loop, piped raw RGB24 straight
into ffmpeg h264_nvenc (zero PNG spam). The 6 chapters per orientation are then
crossfaded (6s smooth fade, including wrap-around 5 -> 0) into an exact
1800.000s (43,200-frame) seamless movie.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import math
import os
import subprocess
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

# ---------------------------------------------------------------------------
# Paths & constants
# ---------------------------------------------------------------------------
BASE_DIR = Path(r"D:\CommandCenter")
SCENE_MAPS_PATH = BASE_DIR / "tools" / "scene_maps.json"
ORIGINALS_DIR = BASE_DIR / "wallpapers" / "originals"
MOVIES_DIR = BASE_DIR / "wallpapers" / "movies"
CHECK_DIR = MOVIES_DIR / "_check"
TEMP_DIR = MOVIES_DIR / "_tmp_masters"

FPS = 24
LOOP_SEC = 18
LOOP_FRAMES = FPS * LOOP_SEC  # 432 frames
CROSSFADE_SEC = 6
CHAPTER_REPEATS = 17  # 17 * 18 = 306s; 6 * 306 - 6 * 6 = 1800.0s exact!
CHAPTER_SEC = LOOP_SEC * CHAPTER_REPEATS  # 306s
TOTAL_SEC = 6 * CHAPTER_SEC - 6 * CROSSFADE_SEC  # 1800s

ORIENTATION_CFG = {
    "landscape": {
        "size": (2560, 1440),
        "low_size": (384, 216),
        "output": MOVIES_DIR / "main_night_snow_30m.mp4",
        "maxrate": "3800k",
        "bufsize": "7600k",
        "cq": "26",
    },
    "portrait": {
        "size": (1440, 2560),
        "low_size": (216, 384),
        "output": MOVIES_DIR / "vert_night_snow_30m.mp4",
        "maxrate": "3600k",
        "bufsize": "7200k",
        "cq": "26",
    },
}


# ---------------------------------------------------------------------------
# Math & texture helpers
# ---------------------------------------------------------------------------
def smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / max(1e-6, edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def make_tileable_fbm(h: int, w: int, seed: int, freq_range: Tuple[float, float] = (1.5, 11.0)) -> np.ndarray:
    """Create a mathematically tileable (seamless in X and Y) soft FBM texture in [0, 1]."""
    rng = np.random.default_rng(seed)
    phase = rng.uniform(0.0, 2.0 * np.pi, size=(h, w))
    fy = np.fft.fftfreq(h) * h  # cycles per tile height
    fx = np.fft.fftfreq(w) * w  # cycles per tile width
    FX, FY = np.meshgrid(fx, fy)
    # Stretch slightly horizontally so fog forms soft layered strata
    rad = np.sqrt((FX * 0.85) ** 2 + (FY * 1.45) ** 2)
    fmin, fmax = freq_range
    amp = np.zeros((h, w), dtype=np.float32)
    mask = (rad >= fmin) & (rad <= fmax)
    amp[mask] = (1.0 / (rad[mask] ** 1.45)).astype(np.float32)
    # Also softly damp DC and Nyquist
    amp[0, 0] = 0.0
    spec = amp * (np.cos(phase) + 1j * np.sin(phase))
    field = np.fft.ifft2(spec).real.astype(np.float32)
    f_std = float(np.std(field)) + 1e-6
    field = (field - float(np.mean(field))) / f_std
    # Map smoothly to [0, 1] with natural cloud-wisp contrast
    field = np.clip((field + 1.15) / 2.85, 0.0, 1.0)
    return (field * field * (3.0 - 2.0 * field)).astype(np.float32)


def make_grain_sheet(h: int, w: int, pad: int = 256, seed: int = 42, sigma: float = 1.35) -> np.ndarray:
    """Precompute one slightly oversized soft analog grain sheet to slice per frame."""
    rng = np.random.default_rng(seed)
    raw = rng.normal(0.0, sigma, size=(h + pad, w + pad)).astype(np.float32)
    # Very gentle correlation isn't needed for fine 2.5K cinema grain; keep crisp uint/int8
    return np.clip(np.rint(raw), -5, 5).astype(np.int8)


def make_flake_sprite(radius: float, bokeh: bool = False) -> np.ndarray:
    """Generate a smooth anti-aliased float32 [S, S] alpha sprite for snow."""
    r = max(1.0, float(radius))
    half = int(math.ceil(r + 2.0))
    size = half * 2 + 1
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) - half
    dist = np.sqrt(xx * xx + yy * yy) / r
    if bokeh:
        # Creamy optical 50mm f/1.4 bokeh (no hard stamped disc edges)
        core = np.exp(-(dist * dist) * 1.9) * 0.78
        halo = np.exp(-(dist * dist) * 0.85) * 0.28
        alpha = np.clip(core + halo, 0.0, 1.0)
        alpha *= (1.0 - smoothstep(0.68, 1.15, dist))
    else:
        alpha = np.exp(-(dist * dist) * 2.4) * (1.0 - smoothstep(0.70, 1.18, dist))
    return alpha.astype(np.float32)


def make_smoke_sprite(size: int = 96, seed: int = 7) -> np.ndarray:
    """Organic soft billowing puff sprite (not a plain soap bubble)."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    cx = (size - 1) * 0.5
    nx = (xx - cx) / cx
    ny = (yy - cx) / cx
    rad = np.sqrt(nx * nx + ny * ny)
    base = np.exp(-(rad * rad) * 2.6) * (1.0 - smoothstep(0.55, 0.98, rad))
    # Multiply with soft irregular lobes
    lobes = np.zeros_like(base)
    for _ in range(5):
        ox = rng.uniform(-0.34, 0.34)
        oy = rng.uniform(-0.34, 0.34)
        sr = rng.uniform(0.28, 0.52)
        d2 = (nx - ox) ** 2 + (ny - oy) ** 2
        lobes += np.exp(-d2 / (2.0 * sr * sr))
    lobes /= max(1e-5, float(np.max(lobes)))
    puff = base * (0.45 + 0.55 * lobes)
    return (puff / max(1e-5, float(np.max(puff)))).astype(np.float32)


def stable_seed(name: str) -> int:
    h = 2166136261
    for ch in name.encode("utf-8"):
        h = ((h ^ ch) * 16777619) & 0xFFFFFFFF
    return int(h)


# ---------------------------------------------------------------------------
# Data structures
# ---------------------------------------------------------------------------
@dataclass
class Flake:
    x0: float
    y0: float
    vx_loops: int
    vy_loops: int
    flutter_amp: float
    flutter_freq: int
    flutter_phase: float
    base_alpha: float
    sprite_idx: int
    is_bokeh: bool


@dataclass
class SmokePuff:
    offset: float
    cycles: int
    drift_bias: float
    sway_amp: float
    sway_freq: float
    sway_phase: float
    size_mult: float
    spin_idx: int


@dataclass
class Star:
    y: int
    x: int
    r: int
    color: np.ndarray  # float32 (3,)
    amp: float
    freq1: int
    freq2: int
    phase1: float
    phase2: float
    extra: bool = False  # True for newly added subtle stars


# ---------------------------------------------------------------------------
# Scene Renderer
# ---------------------------------------------------------------------------
class SceneRenderer:
    def __init__(self, scene: dict, orientation: str) -> None:
        self.scene = scene
        self.orientation = orientation
        self.name = scene["file"]
        self.stem = Path(self.name).stem
        self.W, self.H = ORIENTATION_CFG[orientation]["size"]
        self.GW, self.GH = ORIENTATION_CFG[orientation]["low_size"]
        self.aspect = self.W / float(self.H)
        self.seed = stable_seed(self.name)
        self.rng = np.random.default_rng(self.seed)

        self.is_pure_moon = (self.name == "calm_moon_p1_port.png")
        self.is_indoor_window = bool(scene.get("snow", {}).get("is_indoor_window", False))
        self.stars_boost = bool(scene.get("stars_boost", False))

        self.mood_tint = np.array(scene.get("mood_tint", [110, 145, 190]), dtype=np.float32)
        self.warm_tint = np.array(scene.get("warm_tint", [255, 200, 125]), dtype=np.float32)

        # 1. Load and fit base image
        img_path = ORIGINALS_DIR / self.name
        with Image.open(img_path) as im:
            im = im.convert("RGB")
            if im.size != (self.W, self.H):
                im = ImageOps.fit(im, (self.W, self.H), method=Image.Resampling.LANCZOS)
            self.base_img = im.copy()
        self.base_u8 = np.asarray(self.base_img, dtype=np.uint8)
        self.base_f32_luma = (
            0.299 * self.base_u8[:, :, 0].astype(np.float32)
            + 0.587 * self.base_u8[:, :, 1].astype(np.float32)
            + 0.114 * self.base_u8[:, :, 2].astype(np.float32)
        )

        # Low-res base reference for silhouette gating (trees/mountains/clouds)
        low_img = self.base_img.resize((self.GW, self.GH), Image.Resampling.BILINEAR)
        self.low_base = np.asarray(low_img, dtype=np.float32)
        self.low_luma = (
            0.299 * self.low_base[:, :, 0]
            + 0.587 * self.low_base[:, :, 1]
            + 0.114 * self.low_base[:, :, 2]
        )

        # Low-res normalized grid
        gx_1d = (np.arange(self.GW, dtype=np.float32) + 0.5) / self.GW
        gy_1d = (np.arange(self.GH, dtype=np.float32) + 0.5) / self.GH
        self.gx, self.gy = np.meshgrid(gx_1d, gy_1d)

        # 2. Indoor window clip mask (snow + fog stay strictly outside glass & behind mug)
        self.window_mask_full: Optional[np.ndarray] = None
        self.window_mask_low: Optional[np.ndarray] = None
        self._init_window_mask()

        # 3. Water/ice ripple setup
        self.water_cfg = scene.get("water", {"enabled": False})
        self._init_water()

        # 4. Aurora curtains setup
        self.aurora_cfg = scene.get("aurora", {"enabled": False})
        self._init_aurora()

        # 5. Volumetric drifting fog setup
        self.fog_cfg = scene.get("fog_band", {"opacity": 0.0})
        self._init_fog()

        # 6. Breathing lights, volumetric lamp cones, and snow light-flare boost map
        self._init_lights_and_cones()

        # 7. Smoke / steam emitters
        self._init_smoke()

        # 8. Twinkling stars + optional subtle shooting star
        self._init_stars()
        self._init_shooting_star()

        # 9. 3-layer volumetric snow
        self._init_snow()

        # 10. Camera breathing parameters
        if self.is_pure_moon:
            self.cam_zoom = 0.015
            self.cam_pan_frac = 0.16
        elif self.is_indoor_window:
            self.cam_zoom = 0.018
            self.cam_pan_frac = 0.22
        else:
            self.cam_zoom = 0.024
            self.cam_pan_frac = 0.26

        # 11. Subtle moving analog film grain (skip pure black moon scene!)
        if self.is_pure_moon:
            self.grain_sheet = None
            self.grain_offsets = []
        elif self.stars_boost:
            # Ultra-delicate anti-banding dither for minimalist vector mountain
            self.grain_sheet = make_grain_sheet(self.H, self.W, pad=256, seed=self.seed + 99, sigma=0.85)
            self.grain_offsets = self._build_grain_offsets(256)
        else:
            self.grain_sheet = make_grain_sheet(self.H, self.W, pad=256, seed=self.seed + 99, sigma=1.2)
            self.grain_offsets = self._build_grain_offsets(256)

    def _build_grain_offsets(self, pad: int) -> List[Tuple[int, int]]:
        rng = np.random.default_rng(self.seed + 1234)
        # 36 evenly divides 432 -> seamless grain cycle
        return [(int(rng.integers(0, pad)), int(rng.integers(0, pad))) for _ in range(36)]

    # ------------------------------------------------------------------
    # Window / mug occluder (cozy_window_land.png)
    # ------------------------------------------------------------------
    def _init_window_mask(self) -> None:
        wclip = self.scene.get("snow", {}).get("window_clip")
        if not wclip:
            return
        poly_norm = wclip.get("polygon")
        if not poly_norm:
            return
        mask_im = Image.new("L", (self.W, self.H), 0)
        draw = ImageDraw.Draw(mask_im)
        pts = [(p[0] * self.W, p[1] * self.H) for p in poly_norm]
        draw.polygon(pts, fill=255)

        mug = wclip.get("mug_occluder")
        if mug:
            # Carve clean rounded ceramic mug body + curved right handle
            mx0, mx1 = mug["x_min"] * self.W, mug["x_max"] * self.W
            my0, my1 = mug["y_min"] * self.H, mug["y_max"] * self.H
            mw = mx1 - mx0
            mh = my1 - my0
            # Main cylindrical cup body (left ~72% of occluder width)
            body_x1 = mx0 + mw * 0.72
            draw.rounded_rectangle([mx0, my0, body_x1, my1], radius=int(mw * 0.14), fill=0)
            # Outer handle arc + leave inner hole transparent? Safer to occlude handle loop cleanly
            hx0 = mx0 + mw * 0.63
            hx1 = mx1
            hy0 = my0 + mh * 0.22
            hy1 = my0 + mh * 0.88
            draw.ellipse([hx0, hy0, hx1, hy1], fill=0)

        # Crisp 1.5px AA edge so glass boundary looks natural
        mask_im = mask_im.filter(ImageFilter.GaussianBlur(radius=1.4))
        self.window_mask_full = np.asarray(mask_im, dtype=np.float32) / 255.0
        low_m = mask_im.resize((self.GW, self.GH), Image.Resampling.BILINEAR)
        self.window_mask_low = np.asarray(low_m, dtype=np.float32) / 255.0

    # ------------------------------------------------------------------
    # Water / Ice ripples + shimmer
    # ------------------------------------------------------------------
    def _init_water(self) -> None:
        self.water_enabled = bool(self.water_cfg.get("enabled", False))
        if not self.water_enabled:
            return
        self.water_y0 = int(round(self.water_cfg["y_min"] * self.H))
        self.water_y1 = min(self.H, int(round(self.water_cfg["y_max"] * self.H)))
        self.water_h = self.water_y1 - self.water_y0
        self.water_amp = float(self.water_cfg.get("ripple_strength", 1.2))
        self.water_src = self.base_u8[self.water_y0:self.water_y1, :, :].astype(np.float32)
        self.water_is_ice = "aurora_lake" in self.name

        y_rel = np.arange(self.water_h, dtype=np.float32)
        # Soft shoreline feathering (top 28 px)
        self.water_feather = smoothstep(0.0, 28.0, y_rel)[:, None, None]
        # Perspective ramp: ripples grow gently toward the foreground
        norm_y = y_rel / max(1.0, float(self.water_h))
        self.water_norm_y = norm_y
        if self.water_is_ice:
            # Cracked frozen lake: subtle hypnotic shimmer, avoid bending foreground ice cracks violently
            gx = np.abs(np.diff(self.base_f32_luma[self.water_y0:self.water_y1, :], axis=1, prepend=self.base_f32_luma[self.water_y0:self.water_y1, :1]))
            gy = np.abs(np.diff(self.base_f32_luma[self.water_y0:self.water_y1, :], axis=0, prepend=self.base_f32_luma[self.water_y0:self.water_y0 + 1, :]))
            grad = np.sqrt(gx * gx + gy * gy)
            crack_damp = 1.0 - 0.72 * smoothstep(8.0, 26.0, grad)
            persp = (0.28 + 0.55 * (norm_y ** 0.75)) * (1.0 - 0.45 * smoothstep(0.68, 1.0, norm_y))
            self.water_disp_scale = (persp[:, None] * crack_damp * self.water_amp * 1.15).astype(np.float32)
        else:
            # Open silky lake (calm_cabin_snow_land): dreamy long-exposure wave breathe
            persp = 0.25 + 0.85 * (norm_y ** 0.8)
            self.water_disp_scale = (persp * self.water_amp * 1.85).astype(np.float32)[:, None]

        # Precompute gentle X-coordinate base array for horizontal ripple resampling
        self.water_x_base = np.arange(self.W, dtype=np.float32)[None, :]
        # Track reflection light columns for subtle shimmering specular glints
        self.water_reflections = [
            lt for lt in self.scene.get("lights", []) if lt.get("kind") == "reflection"
        ]
        # Precompute coarse water highlight mask for shimmer sparkles
        self.water_shimmer_low = np.zeros((self.GH, self.GW, 3), dtype=np.float32)
        wmask_low = smoothstep(self.water_cfg["y_min"], min(1.0, self.water_cfg["y_min"] + 0.04), self.gy)
        self.water_mask_low = wmask_low
        for lt in self.water_reflections:
            lx = float(lt["x"])
            ly = float(lt["y"])
            lr = float(lt["r"])
            col = np.array(lt["color"], dtype=np.float32)
            dx = (self.gx - lx) * self.aspect
            dy = (self.gy - ly)
            # Vertical reflection column below shoreline
            env = np.exp(-(dx * dx) / max(1e-5, (lr * 0.85) ** 2) - (dy * dy) / max(1e-4, (lr * 3.8) ** 2))
            self.water_shimmer_low += (env * wmask_low)[:, :, None] * (col[None, None, :] * 0.22)

    def _apply_water_ripple(self, frame_u8: np.ndarray, u: float) -> None:
        if not self.water_enabled:
            return
        th = 2.0 * math.pi * u
        y = self.water_norm_y
        # 1D multi-harmonic horizontal wave profile (exact integer cycles per 18s)
        wave = (
            0.50 * np.sin(y * 34.0 + th * 2.0)
            + 0.30 * np.sin(y * 62.0 - th * 3.0 + 1.1)
            + 0.20 * np.sin(y * 19.0 + th * 1.0 + 2.4)
        ).astype(np.float32)
        if self.water_is_ice:
            dx = wave[:, None] * self.water_disp_scale
        else:
            # Subtle slow 2D cross-wave variation across the wide lake
            x_mod = (0.78 + 0.22 * np.sin(self.water_x_base * (2.0 * np.pi / (self.W * 0.42)) + th * 1.0)).astype(np.float32)
            dx = (wave[:, None] * self.water_disp_scale) * x_mod

        sx = np.clip(self.water_x_base + dx, 0.0, self.W - 1.001)
        x0 = sx.astype(np.int32)
        frac = (sx - x0)[:, :, None]
        rows = np.arange(self.water_h, dtype=np.int32)[:, None]
        c0 = self.water_src[rows, x0]
        c1 = self.water_src[rows, x0 + 1]
        rippled = c0 * (1.0 - frac) + c1 * frac

        # Gentle specular shimmer along the lake horizon/reflections
        glint = (
            np.sin(y * 95.0 - th * 4.0) * np.sin(y * 37.0 + th * 2.0 + 0.7)
        ).astype(np.float32)
        glint = np.clip(glint, 0.0, 1.0) ** 3.0
        # Only subtly lift bright/reflection water areas so dark lake never washes out
        src_luma = (0.299 * rippled[:, :, 0] + 0.587 * rippled[:, :, 1] + 0.114 * rippled[:, :, 2]) / 255.0
        shimmer_boost = (glint[:, None] * np.clip(src_luma - 0.14, 0.0, 1.0) * (10.0 if self.water_is_ice else 14.0))[:, :, None]
        rippled = np.clip(rippled + shimmer_boost, 0.0, 255.0)

        # Feather back onto base canvas
        orig_slice = frame_u8[self.water_y0:self.water_y1, :, :].astype(np.float32)
        blended = orig_slice * (1.0 - self.water_feather) + rippled * self.water_feather
        frame_u8[self.water_y0:self.water_y1, :, :] = np.clip(blended, 0.0, 255.0).astype(np.uint8)

    # ------------------------------------------------------------------
    # Flowing Aurora Borealis
    # ------------------------------------------------------------------
    def _init_aurora(self) -> None:
        self.aurora_enabled = bool(self.aurora_cfg.get("enabled", False))
        if not self.aurora_enabled:
            return
        y0 = float(self.aurora_cfg["y_min"])
        y1 = float(self.aurora_cfg["y_max"])
        band = smoothstep(y0, y0 + 0.08, self.gy) if y0 > 0.01 else np.ones_like(self.gy)
        band = band * (1.0 - smoothstep(y1 - 0.12, y1 + 0.02, self.gy))

        if "pin_snow_p2" in self.name:
            # Protect pink cloud horizon & mountains: gate toward upper sky & cool blue/teal areas
            r, g, b = self.low_base[:, :, 0], self.low_base[:, :, 1], self.low_base[:, :, 2]
            cool_sky = smoothstep(-45.0, 25.0, (b + g * 0.6) - r * 1.15)
            high_prior = 1.0 - smoothstep(0.24, 0.42, self.gy)
            self.aurora_mask = (band * (0.28 * high_prior + 0.72 * cool_sky) * 0.85).astype(np.float32)
            self.aurora_mirror = False
            self.aurora_palette = [
                np.array([58.0, 232.0, 175.0], dtype=np.float32),
                np.array([115.0, 210.0, 245.0], dtype=np.float32),
                np.array([175.0, 118.0, 242.0], dtype=np.float32),
            ]
        else:
            # aurora_lake_land / aurora_lake_port: keep dark spruce silhouettes razor sharp!
            r, g, b = self.low_base[:, :, 0], self.low_base[:, :, 1], self.low_base[:, :, 2]
            not_tree = smoothstep(28.0, 72.0, self.low_luma)
            green_bias = smoothstep(-8.0, 24.0, (g * 1.1 + b * 0.4) - r * 1.1)
            high_sky = 1.0 - smoothstep(0.24, 0.44, self.gy)
            # Stronger where real aurora already breathes, plus soft sky reach
            self.aurora_mask = (band * not_tree * (0.35 * high_sky + 0.65 * (0.35 + 0.65 * green_bias))).astype(np.float32)
            self.aurora_mirror = self.water_enabled
            self.aurora_palette = [
                np.array([52.0, 242.0, 178.0], dtype=np.float32),
                np.array([68.0, 212.0, 238.0], dtype=np.float32),
                np.array([148.0, 92.0, 232.0], dtype=np.float32),
            ]

        self.aurora_noise = make_tileable_fbm(self.GH, self.GW * 2, seed=self.seed + 501, freq_range=(2.0, 14.0))
        self.aurora_y0, self.aurora_y1 = y0, y1

    def _render_aurora_low(self, u: float) -> np.ndarray:
        th = 2.0 * math.pi * u
        out = np.zeros((self.GH, self.GW, 3), dtype=np.float32)
        if not self.aurora_enabled:
            return out

        span = max(0.08, self.aurora_y1 - self.aurora_y0)
        # Scrolling noise strip for vertical curtain rays (exact integer wrap!)
        sw = self.aurora_noise.shape[1]
        shift1 = int(round(u * sw)) % sw
        ray_noise = np.roll(self.aurora_noise, shift1, axis=1)[:, :self.GW]

        # 3 undulating harmonic emerald/cyan/violet ribbons
        specs = [
            (0.46, 0.085, 2.0, 1, 0.0, 0.095, 0.42, 0),
            (0.35, 0.075, 3.0, 2, 1.8, 0.085, 0.34, 1),
            (0.24, 0.095, 1.5, 1, 3.4, 0.110, 0.28, 2),
        ]
        for base_v, wave_amp, kx, kt, ph, width, strength, p_idx in specs:
            center_y = self.aurora_y0 + span * (
                base_v
                + wave_amp * np.sin(self.gx * 2.0 * math.pi * kx * 0.5 + th * kt + ph)
                + wave_amp * 0.45 * np.cos(self.gx * 2.0 * math.pi * (kx * 0.8) - th * kt + ph * 0.7)
            )
            dy = self.gy - center_y
            # Curtains have a crisper luminous bottom edge and soft upward ray tail!
            below = np.exp(-((np.minimum(dy, 0.0)) ** 2) / (2.0 * (width * 1.45) ** 2))
            above = np.exp(-((np.maximum(dy, 0.0)) ** 2) / (2.0 * (width * 0.42) ** 2))
            curtain = below * above
            # Fine vertical aurora rays rippling gently
            rays = 0.55 + 0.45 * np.sin(self.gx * 28.0 + np.sin(self.gy * 5.0) * 1.4 + th * (kt + 1) + ph)
            breathe = 0.76 + 0.24 * math.sin(th * kt + ph)
            intensity = curtain * rays * (0.62 + 0.65 * ray_noise) * breathe * strength
            out += intensity[:, :, None] * self.aurora_palette[p_idx][None, None, :]

        out *= self.aurora_mask[:, :, None]
        # Subtle mirrored aurora shimmer on frozen lake
        if self.aurora_mirror:
            wy0 = float(self.water_cfg["y_min"])
            # Sample sky aurora flipped vertically around shoreline
            ry = np.clip((wy0 * 2.0 - self.gy), 0.0, 0.999)
            ri = np.clip((ry * (self.GH - 1)).astype(np.int32), 0, self.GH - 1)
            # Soft horizontal wave shimmer offset
            rx_shift = (np.sin(self.gy * 42.0 - th * 2.0) * 3.0).astype(np.int32)
            xi = np.clip(np.arange(self.GW)[None, :] + rx_shift, 0, self.GW - 1)
            refl = out[ri, xi] * 0.38
            out += refl * (self.water_mask_low[:, :, None] * (1.0 - 0.55 * smoothstep(0.82, 1.0, self.gy))[:, :, None])
        return out

    # ------------------------------------------------------------------
    # Volumetric drifting fog
    # ------------------------------------------------------------------
    def _init_fog(self) -> None:
        self.fog_opacity = float(self.fog_cfg.get("opacity", 0.0))
        if self.fog_opacity <= 0.001:
            self.fog_enabled = False
            return
        self.fog_enabled = True
        y0 = float(self.fog_cfg.get("y_min", 0.3))
        y1 = float(self.fog_cfg.get("y_max", 0.7))
        span = max(0.05, y1 - y0)
        t = np.clip((self.gy - y0) / span, 0.0, 1.0)
        # Smooth bell envelope strictly inside fog_band (guard float32 sin(pi) < 0)
        in_band = ((self.gy >= y0) & (self.gy <= y1)).astype(np.float32)
        env = (np.maximum(0.0, np.sin(math.pi * t)) ** 1.25) * in_band
        if self.window_mask_low is not None:
            env = env * self.window_mask_low
        self.fog_env = env.astype(np.float32)

        # Two tileable noise sheets at different scales for rich volumetric drift
        self.fog_tex1 = make_tileable_fbm(self.GH, self.GW * 2, seed=self.seed + 201, freq_range=(1.4, 7.5))
        self.fog_tex2 = make_tileable_fbm(self.GH, self.GW * 2, seed=self.seed + 202, freq_range=(3.2, 12.5))
        # Natural tint blending mood_tint and soft misty highlight
        self.fog_color = (0.70 * self.mood_tint + 0.30 * np.array([218.0, 228.0, 238.0], dtype=np.float32))
        if "pin_snow_street" in self.name:
            # Highway fog has eerie pale sage-slate mist tone
            self.fog_color = np.array([150.0, 170.0, 160.0], dtype=np.float32)
        elif "calm_mist_woods" in self.name:
            self.fog_color = np.array([205.0, 168.0, 188.0], dtype=np.float32)
        elif "pin_forest_p1" in self.name:
            self.fog_color = np.array([138.0, 198.0, 222.0], dtype=np.float32)

    def _render_fog_low(self, u: float) -> np.ndarray:
        if not self.fog_enabled:
            return np.zeros((self.GH, self.GW, 3), dtype=np.float32)
        sw = self.fog_tex1.shape[1]
        # Exact integer wrap -> zero seam at frame 431 -> 0!
        s1 = int(round(u * sw)) % sw
        s2 = int(round(u * sw * 2.0)) % sw
        f1 = np.roll(self.fog_tex1, s1, axis=1)[:, :self.GW]
        f2 = np.roll(self.fog_tex2, s2, axis=1)[:, :self.GW]
        density = (0.62 * f1 + 0.38 * f2) * self.fog_env
        # Gentle breathing wave
        breathe = 0.86 + 0.14 * math.sin(2.0 * math.pi * u + 0.9)
        alpha = density * (self.fog_opacity * 112.0 * breathe)
        return alpha[:, :, None] * (self.fog_color[None, None, :] / 255.0)

    # ------------------------------------------------------------------
    # Breathing lights + volumetric lamp cones + snow flare map
    # ------------------------------------------------------------------
    def _init_lights_and_cones(self) -> None:
        self.light_layers: List[Tuple[np.ndarray, float, int, int, float, float]] = []
        self.cone_layers: List[Tuple[np.ndarray, float, int, float]] = []
        self.boost_map = np.zeros((self.GH, self.GW, 3), dtype=np.float32)

        kind_gain = {
            "lantern": 0.44,
            "window": 0.36,
            "fairy": 0.46,
            "streetlamp": 0.34,
            "taillight": 0.44,
            "license_plate": 0.22,
            "reflection": 0.32,
            "moon": 0.11 if self.is_pure_moon else 0.18,
            "horizon_glow": 0.14,
            "mist_glow": 0.12,
            "neon": 0.34,
            "trail": 0.28,
            "star": 0.42,
        }

        for idx, lt in enumerate(self.scene.get("lights", [])):
            lx = float(lt["x"])
            ly = float(lt["y"])
            lr = max(0.005, float(lt["r"]))
            col = np.array(lt["color"], dtype=np.float32)
            kind = lt.get("kind", "window")
            flicker = float(lt.get("flicker", 0.12))
            gain = kind_gain.get(kind, 0.28)

            dx = (self.gx - lx) * self.aspect
            dy = self.gy - ly
            if kind == "reflection":
                # Elongated downward shimmering column on water
                dist2 = (dx / (lr * 0.95)) ** 2 + (dy / (lr * 3.0)) ** 2
            elif kind == "horizon_glow":
                dist2 = (dx / (lr * 1.45)) ** 2 + (dy / (lr * 0.8)) ** 2
            else:
                dist2 = (dx * dx + dy * dy) / (lr * lr)

            # Tight glowing core + wide soft atmospheric halo
            core = np.exp(-dist2 * 4.2)
            halo = np.exp(-dist2 * 0.68) * 0.42
            patch = ((core + halo) * gain)[:, :, None] * col[None, None, :]
            if kind == "moon" and self.is_pure_moon:
                # Very soft halo outside the moon surface, don't blow out lunar craters
                r_dist = np.sqrt(dx * dx + dy * dy)
                halo_ring = np.exp(-((r_dist - lr * 0.62) ** 2) / (2.0 * (lr * 0.28) ** 2))
                patch = (halo_ring * 0.085)[:, :, None] * col[None, None, :]

            k1 = 1 + int(self.rng.integers(0, 3))  # 1..3 cycles per 18s
            k2 = k1 + int(self.rng.integers(1, 3))
            p1 = float(self.rng.uniform(0.0, 2.0 * math.pi))
            p2 = float(self.rng.uniform(0.0, 2.0 * math.pi))
            self.light_layers.append((patch.astype(np.float32), flicker, k1, k2, p1, p2))

            # Add into snow flare boost map (stronger near cozy lamps & neon)
            if kind in ("lantern", "streetlamp", "taillight", "neon", "fairy", "window", "trail"):
                flare_r = lr * 2.15
                fd2 = (dx * dx + dy * dy) / (flare_r * flare_r)
                fpatch = np.exp(-fd2 * 1.45) * (0.95 if kind in ("streetlamp", "lantern", "neon") else 0.55)
                self.boost_map += fpatch[:, :, None] * (col[None, None, :] / 255.0)

        # Volumetric lamp cones (streetlamp beams in fog & village lantern pools)
        for idx, cone in enumerate(self.scene.get("lamp_cones", [])):
            cx = float(cone["x"])
            cy = float(cone["y"])
            dir_x = float(cone.get("dir_x", 0.0))
            spread = max(0.05, float(cone.get("spread", 0.22)))
            length = max(0.03, float(cone.get("length", 0.2)))
            col = np.array(cone["color"], dtype=np.float32)

            vx = (self.gx - cx) * self.aspect
            vy = self.gy - cy
            # Axis unit vector in aspect-corrected space
            ax, ay = dir_x * self.aspect * 0.72, 1.0
            alen = math.hypot(ax, ay)
            ax /= alen
            ay /= alen
            # Projection along cone axis & perpendicular offset
            proj = vx * ax + vy * ay
            perp = np.abs(vx * (-ay) + vy * ax)
            half_w = 0.008 + np.maximum(proj, 0.0) * spread * 1.55
            in_cone = (proj >= -0.005) & (proj <= length * 1.28)
            lateral = np.exp(-((perp / half_w) ** 2) * 1.65)
            axial = smoothstep(-0.004, 0.015, proj) * (1.0 - smoothstep(length * 0.25, length * 1.28, proj))
            axial *= np.exp(-np.maximum(proj, 0.0) / max(0.02, length * 0.92))
            cone_mask = np.where(in_cone, lateral * axial, 0.0).astype(np.float32)

            gain = 0.34 if "pin_snow_street" in self.name else 0.26
            patch = (cone_mask * gain)[:, :, None] * col[None, None, :]
            k1 = 1 + (idx % 2)
            p1 = float(self.rng.uniform(0.0, 2.0 * math.pi))
            self.cone_layers.append((patch.astype(np.float32), 0.14, k1, p1))

            # Snowflakes flare SUPER beautifully inside volumetric streetlamp cones!
            self.boost_map += (cone_mask * 1.85)[:, :, None] * (col[None, None, :] / 255.0)

        self.boost_mag = np.clip(np.max(self.boost_map, axis=2), 0.0, 1.5)
        self.boost_norm = self.boost_map / np.maximum(self.boost_mag[:, :, None], 1e-4)

    def _render_lights_low(self, u: float, fog_tex_mod: Optional[np.ndarray] = None) -> np.ndarray:
        th = 2.0 * math.pi * u
        out = np.zeros((self.GH, self.GW, 3), dtype=np.float32)
        for patch, flicker, k1, k2, p1, p2 in self.light_layers:
            mod = 1.0 + flicker * (0.62 * math.sin(th * k1 + p1) + 0.38 * math.sin(th * k2 + p2))
            out += patch * mod
        for patch, amp, k1, p1 in self.cone_layers:
            mod = 1.0 + amp * math.sin(th * k1 + p1)
            if fog_tex_mod is not None:
                # Subtle Tyndall fog wisps rolling across the light beams!
                out += patch * (mod * (0.72 + 0.56 * fog_tex_mod[:, :, None]))
            else:
                out += patch * mod
        return out

    # ------------------------------------------------------------------
    # Exact chimney smoke & hot cocoa steam
    # ------------------------------------------------------------------
    def _init_smoke(self) -> None:
        self.smoke_emitters: List[dict] = []
        sprites = [make_smoke_sprite(96, seed=self.seed + 300 + k) for k in range(4)]
        self.smoke_sprites = sprites
        for idx, sm in enumerate(self.scene.get("smoke", [])):
            kind = sm.get("kind", "chimney")
            scale = float(sm.get("scale", 1.0))
            sx = float(sm["x"])
            sy = float(sm["y"])
            is_mug = (kind == "mug")
            n_puffs = 20 if is_mug else 26
            cycles = 2
            puffs: List[SmokePuff] = []
            for i in range(n_puffs):
                puffs.append(
                    SmokePuff(
                        offset=i / float(n_puffs),
                        cycles=cycles,
                        drift_bias=float(self.rng.normal(0.0, 0.16)),
                        sway_amp=float(self.rng.uniform(0.004, 0.011)) * (0.75 if is_mug else 1.15) * scale,
                        sway_freq=float(self.rng.uniform(1.6, 2.8)),
                        sway_phase=float(self.rng.uniform(0.0, 2.0 * math.pi)),
                        size_mult=float(self.rng.uniform(0.82, 1.24)),
                        spin_idx=int(self.rng.integers(0, len(sprites))),
                    )
                )
            # Match subtle existing smoke drift direction: slightly up-left on cozy_town, calm curl on mug/cabins
            if "cozy_town" in self.name:
                wind_x = -0.022 * scale
                rise_h = 0.095 * scale
                base_col = np.array([196.0, 208.0, 224.0], dtype=np.float32)
                max_alpha = 0.20
            elif is_mug:
                wind_x = 0.012 * scale
                rise_h = 0.115 * scale
                base_col = np.array([232.0, 228.0, 222.0], dtype=np.float32)
                max_alpha = 0.26
            else:
                wind_x = 0.018 * scale
                rise_h = 0.072 * scale
                base_col = np.array([188.0, 206.0, 228.0], dtype=np.float32)
                max_alpha = 0.22
            self.smoke_emitters.append({
                "x": sx, "y": sy, "scale": scale, "is_mug": is_mug,
                "wind_x": wind_x, "rise_h": rise_h, "color": base_col,
                "max_alpha": max_alpha, "puffs": puffs,
            })

    def _apply_smoke(self, frame_u8: np.ndarray, u: float) -> None:
        if not self.smoke_emitters:
            return
        th = 2.0 * math.pi * u
        for em in self.smoke_emitters:
            ex = em["x"] * self.W
            ey = em["y"] * self.H
            sc = em["scale"]
            is_mug = em["is_mug"]
            rise_px = em["rise_h"] * self.H
            wind_px = em["wind_x"] * self.W
            col = em["color"]
            max_alpha = em["max_alpha"]

            for pf in em["puffs"]:
                age = (pf.offset + u * pf.cycles) % 1.0
                # Soft fade-in from chimney mouth & gentle dissipation at top (0 at age=0 & age=1 -> seamless!)
                env = (max(0.0, math.sin(math.pi * age)) ** 1.35) * (1.0 - 0.30 * age)
                alpha = max_alpha * env
                if alpha < 0.008:
                    continue
                if is_mug:
                    r_px = (6.0 + 34.0 * (age ** 0.85)) * sc * pf.size_mult
                else:
                    r_px = (8.0 + 52.0 * (age ** 0.88)) * sc * pf.size_mult

                sway = pf.sway_amp * self.W * math.sin(age * pf.sway_freq * math.pi + th + pf.sway_phase) * (0.25 + 0.75 * age)
                px = ex + wind_px * (age ** 1.25) + pf.drift_bias * 22.0 * age * sc + sway
                py = ey - rise_px * (age ** 0.92)

                half = max(2, int(round(r_px)))
                x0 = max(0, int(px) - half)
                y0 = max(0, int(py) - half)
                x1 = min(self.W, int(px) + half)
                y1 = min(self.H, int(py) + half)
                if x1 <= x0 or y1 <= y0:
                    continue

                # Sample precomputed organic billow sprite fast via nearest/bilinear index map
                spr = self.smoke_sprites[pf.spin_idx]
                sn = spr.shape[0]
                sy_idx = np.clip(((np.arange(y0, y1) - (py - half)) / max(1.0, 2.0 * half) * (sn - 1)).astype(np.int32), 0, sn - 1)
                sx_idx = np.clip(((np.arange(x0, x1) - (px - half)) / max(1.0, 2.0 * half) * (sn - 1)).astype(np.int32), 0, sn - 1)
                w = (spr[np.ix_(sy_idx, sx_idx)] * alpha)[:, :, None]
                roi = frame_u8[y0:y1, x0:x1].astype(np.float32)
                # Screen-soft blend keeps dark chimneys & night sky rich
                blended = roi * (1.0 - w) + col[None, None, :] * w
                frame_u8[y0:y1, x0:x1] = np.clip(blended, 0.0, 255.0).astype(np.uint8)

    # ------------------------------------------------------------------
    # Twinkling stars + subtle shooting star
    # ------------------------------------------------------------------
    def _init_stars(self) -> None:
        self.stars: List[Star] = []
        sky_h = int(round(float(self.scene.get("sky_y_max", 0.5)) * self.H))
        if sky_h < 30:
            return
        # Skip detecting stars on bright daytime/window interiors where specks aren't stars
        if self.is_indoor_window or "pin_forest_p1" in self.name or "pin_snow_street" in self.name:
            return

        sky_luma = self.base_f32_luma[:sky_h, :]
        # Local blurred sky mean (cheap via PIL box blur)
        sky_im = Image.fromarray(np.clip(sky_luma, 0, 255).astype(np.uint8), mode="L")
        local_bg = np.asarray(sky_im.filter(ImageFilter.BoxBlur(5)), dtype=np.float32)
        diff = sky_luma - local_bg
        # Strict isolated pinpoint detection
        cand = (diff > (38.0 if self.stars_boost else 46.0)) & (local_bg < (55.0 if self.stars_boost else 85.0))
        ys, xs = np.nonzero(cand)

        # Exclude moon disk on calm_moon_p1_port.png & pin_stars_p1_port.png
        moon_exclusions = []
        for lt in self.scene.get("lights", []):
            if lt.get("kind") == "moon":
                moon_exclusions.append((lt["x"] * self.W, lt["y"] * self.H, max(lt["r"] * self.W * 1.18, 80.0)))

        # Greedy NMS so each star gets one clean entry
        taken = set()
        order = np.argsort(-diff[ys, xs])
        max_real = 260 if self.stars_boost else 160
        for oi in order:
            y, x = int(ys[oi]), int(xs[oi])
            # Exclude moon disk
            skip = False
            for mx, my, mr in moon_exclusions:
                if (x - mx) ** 2 + (y - my) ** 2 < mr * mr:
                    skip = True
                    break
            if skip:
                continue
            cell = (y // 10, x // 10)
            if cell in taken:
                continue
            taken.add(cell)
            col = self.base_u8[y, x].astype(np.float32)
            # Keep color natural starlight white-blue
            col = np.clip(col * 1.05, 165.0, 255.0)
            self.stars.append(Star(
                y=y, x=x, r=2 if self.stars_boost else 2,
                color=col,
                amp=float(self.rng.uniform(0.32, 0.72)),
                freq1=int(self.rng.integers(1, 5)),
                freq2=int(self.rng.integers(2, 7)),
                phase1=float(self.rng.uniform(0.0, 2.0 * math.pi)),
                phase2=float(self.rng.uniform(0.0, 2.0 * math.pi)),
                extra=False,
            ))
            if len(self.stars) >= max_real:
                break

        # Add delicate extra twinkling pinpoint stars in empty dark sky for stars_boost scenes
        if self.stars_boost:
            target_extra = 48 if self.is_pure_moon else 42
            attempts = 0
            added = 0
            while added < target_extra and attempts < 800:
                attempts += 1
                rx = int(self.rng.integers(16, self.W - 16))
                ry = int(self.rng.integers(16, max(32, int(sky_h * 0.92))))
                if local_bg[ry, rx] > 24.0:
                    continue
                if any((rx - mx) ** 2 + (ry - my) ** 2 < (mr * 1.08) ** 2 for mx, my, mr in moon_exclusions):
                    continue
                tint = np.array([225.0, 232.0, 255.0], dtype=np.float32) if self.rng.random() < 0.5 else np.array([255.0, 244.0, 228.0], dtype=np.float32)
                self.stars.append(Star(
                    y=ry, x=rx, r=1 if self.rng.random() < 0.72 else 2,
                    color=tint,
                    amp=float(self.rng.uniform(0.45, 0.85)),
                    freq1=int(self.rng.integers(1, 4)),
                    freq2=int(self.rng.integers(2, 6)),
                    phase1=float(self.rng.uniform(0.0, 2.0 * math.pi)),
                    phase2=float(self.rng.uniform(0.0, 2.0 * math.pi)),
                    extra=True,
                ))
                added += 1

    def _init_shooting_star(self) -> None:
        self.shooting_star: Optional[dict] = None
        if self.name == "pin_stars_p1_port.png":
            self.shooting_star = {
                "u0": 0.42, "u1": 0.53,
                "x0": 0.22, "y0": 0.14, "x1": 0.72, "y1": 0.29,
                "tail_frac": 0.26, "color": np.array([248.0, 244.0, 255.0], dtype=np.float32), "strength": 0.82,
            }
        elif self.name == "aurora_lake_land.png":
            self.shooting_star = {
                "u0": 0.56, "u1": 0.65,
                "x0": 0.12, "y0": 0.10, "x1": 0.34, "y1": 0.22,
                "tail_frac": 0.28, "color": np.array([220.0, 250.0, 248.0], dtype=np.float32), "strength": 0.72,
            }
        elif self.name == "aurora_lake_port.png":
            self.shooting_star = {
                "u0": 0.58, "u1": 0.67,
                "x0": 0.16, "y0": 0.11, "x1": 0.62, "y1": 0.24,
                "tail_frac": 0.26, "color": np.array([220.0, 250.0, 248.0], dtype=np.float32), "strength": 0.72,
            }

    def _apply_stars(self, frame_u8: np.ndarray, u: float) -> None:
        if not self.stars:
            return
        th = 2.0 * math.pi * u
        for st in self.stars:
            tw = 0.5 * math.sin(th * st.freq1 + st.phase1) + 0.5 * math.sin(th * st.freq2 + st.phase2)
            r = st.r
            y0 = max(0, st.y - r)
            y1 = min(self.H, st.y + r + 1)
            x0 = max(0, st.x - r)
            x1 = min(self.W, st.x + r + 1)
            if st.extra:
                gain = max(0.0, 0.22 + 0.78 * (0.5 + 0.5 * tw)) * st.amp
                if gain < 0.05:
                    continue
                yy, xx = np.mgrid[y0:y1, x0:x1]
                d2 = (yy - st.y) ** 2 + (xx - st.x) ** 2
                fall = (np.exp(-d2 / (0.85 if r == 1 else 1.45)) * gain)[:, :, None]
                roi = frame_u8[y0:y1, x0:x1].astype(np.float32)
                frame_u8[y0:y1, x0:x1] = np.clip(roi + fall * st.color[None, None, :], 0.0, 255.0).astype(np.uint8)
            else:
                # Modulate real star brightness smoothly around baseline (subtle twinkle + occasional sparkle)
                mod = 1.0 + st.amp * (0.55 * tw + 0.25 * (tw * tw if tw > 0 else 0.0))
                roi = frame_u8[y0:y1, x0:x1].astype(np.float32)
                if mod >= 1.0:
                    yy, xx = np.mgrid[y0:y1, x0:x1]
                    d2 = (yy - st.y) ** 2 + (xx - st.x) ** 2
                    glow = (np.exp(-d2 / 1.8) * (mod - 1.0) * 0.55)[:, :, None]
                    roi = roi + glow * st.color[None, None, :]
                else:
                    roi = roi * (0.65 + 0.35 * mod)
                frame_u8[y0:y1, x0:x1] = np.clip(roi, 0.0, 255.0).astype(np.uint8)

    def _apply_shooting_star(self, frame_u8: np.ndarray, u: float) -> None:
        ss = self.shooting_star
        if not ss or u < ss["u0"] or u > ss["u1"]:
            return
        t = (u - ss["u0"]) / (ss["u1"] - ss["u0"])
        fade = max(0.0, math.sin(math.pi * t)) ** 1.2
        hx = (ss["x0"] + (ss["x1"] - ss["x0"]) * t) * self.W
        hy = (ss["y0"] + (ss["y1"] - ss["y0"]) * t) * self.H
        dx = (ss["x1"] - ss["x0"]) * self.W
        dy = (ss["y1"] - ss["y0"]) * self.H
        tx = hx - dx * ss["tail_frac"] * min(1.0, t * 2.5)
        ty = hy - dy * ss["tail_frac"] * min(1.0, t * 2.5)

        pad = 6
        x0 = max(0, int(math.floor(min(tx, hx))) - pad)
        y0 = max(0, int(math.floor(min(ty, hy))) - pad)
        x1 = min(self.W, int(math.ceil(max(tx, hx))) + pad + 1)
        y1 = min(self.H, int(math.ceil(max(ty, hy))) + pad + 1)
        if x1 <= x0 or y1 <= y0:
            return

        # Continuous anti-aliased tapered streak (zero dotted artifacts!)
        yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
        vx, vy = hx - tx, hy - ty
        seg_len2 = max(1e-4, vx * vx + vy * vy)
        k = np.clip(((xx - tx) * vx + (yy - ty) * vy) / seg_len2, 0.0, 1.0)
        proj_x = tx + k * vx
        proj_y = ty + k * vy
        dist2 = (xx - proj_x) ** 2 + (yy - proj_y) ** 2
        sigma = 0.65 + 1.05 * k
        trail = np.exp(-dist2 / (2.0 * sigma * sigma)) * (k ** 2.3)
        head = np.exp(-((xx - hx) ** 2 + (yy - hy) ** 2) / 5.5) * 0.95
        a = np.clip((trail + head) * ss["strength"] * fade, 0.0, 1.0)[:, :, None]

        col = ss["color"]
        roi = frame_u8[y0:y1, x0:x1].astype(np.float32)
        frame_u8[y0:y1, x0:x1] = np.clip(roi + a * col[None, None, :], 0.0, 255.0).astype(np.uint8)

    # ------------------------------------------------------------------
    # 3-layer volumetric snow (periodic wrap + lamp-cone flaring!)
    # ------------------------------------------------------------------
    def _init_snow(self) -> None:
        scfg = self.scene.get("snow", {})
        self.snow_density = float(scfg.get("density", 0.0))
        self.flakes: List[Flake] = []
        self.sprites: List[np.ndarray] = []
        if self.snow_density <= 0.001:
            return

        wind = float(scfg.get("wind", 0.2))
        bokeh_chance = float(scfg.get("bokeh_chance", 0.08))
        # Build discrete soft anti-aliased sprite sizes
        far_radii = [1.2, 1.8]
        mid_radii = [2.6, 3.6, 4.8]
        bokeh_radii = [8.5, 13.0, 18.0]
        self.sprites = (
            [make_flake_sprite(r, bokeh=False) for r in far_radii]
            + [make_flake_sprite(r, bokeh=False) for r in mid_radii]
            + [make_flake_sprite(r, bokeh=True) for r in bokeh_radii]
        )

        # Crisp calm snow counts scaled naturally to frame area
        if self.is_indoor_window:
            base_count = int(round(360 * self.snow_density))
            x_min, x_max, y_min, y_max = 0.16, 0.90, -0.02, 0.90
        else:
            base_count = int(round(400 * self.snow_density))
            x_min, x_max, y_min, y_max = 0.0, 1.0, 0.0, 1.0

        self.snow_bounds = (x_min, x_max, y_min, y_max)
        # Integer wind loops per 18s keep 100% seamless wrap
        vx_base = 1 if wind >= 0.15 else 0
        if wind < -0.15:
            vx_base = -1

        for _ in range(base_count):
            roll = float(self.rng.random())
            if roll < bokeh_chance:
                # Near out-of-focus cinematic bokeh flake
                spr_i = 5 + int(self.rng.integers(0, len(bokeh_radii)))
                vy_loops = 3 if self.orientation == "landscape" else 2
                vx_loops = vx_base * 2
                alpha = float(self.rng.uniform(0.11, 0.25))
                is_bokeh = True
                f_amp = float(self.rng.uniform(0.008, 0.020))
            elif roll < bokeh_chance + 0.34:
                # Crisp mid-depth flake
                spr_i = 2 + int(self.rng.integers(0, len(mid_radii)))
                vy_loops = 2 if self.orientation == "landscape" else 2
                vx_loops = vx_base
                alpha = float(self.rng.uniform(0.46, 0.78))
                is_bokeh = False
                f_amp = float(self.rng.uniform(0.006, 0.015))
            else:
                # Distant hazy snow speck
                spr_i = int(self.rng.integers(0, len(far_radii)))
                vy_loops = 1
                vx_loops = 0 if abs(wind) < 0.24 else vx_base
                alpha = float(self.rng.uniform(0.28, 0.52))
                is_bokeh = False
                f_amp = float(self.rng.uniform(0.003, 0.009))

            self.flakes.append(Flake(
                x0=float(self.rng.uniform(0.0, 1.0)),
                y0=float(self.rng.uniform(0.0, 1.0)),
                vx_loops=vx_loops,
                vy_loops=vy_loops,
                flutter_amp=f_amp,
                flutter_freq=int(self.rng.integers(1, 4)),
                flutter_phase=float(self.rng.uniform(0.0, 2.0 * math.pi)),
                base_alpha=alpha,
                sprite_idx=spr_i,
                is_bokeh=is_bokeh,
            ))

        # Harmonious base snow tint leaning slightly cool/moody white
        self.snow_tint = (0.76 * np.array([242.0, 246.0, 255.0], dtype=np.float32) + 0.24 * self.mood_tint)
        if "pin_snow_p2" in self.name:
            self.snow_tint = np.array([242.0, 232.0, 255.0], dtype=np.float32)
        elif "calm_mist_woods" in self.name:
            self.snow_tint = np.array([245.0, 224.0, 230.0], dtype=np.float32)

    def _apply_snow(self, frame_u8: np.ndarray, u: float) -> None:
        if not self.flakes:
            return
        th = 2.0 * math.pi * u
        W, H = self.W, self.H
        GW, GH = self.GW, self.GH
        bx0, bx1, by0, by1 = self.snow_bounds
        span_x = bx1 - bx0
        span_y = by1 - by0
        wmask = self.window_mask_full

        for fl in self.flakes:
            # Periodic wrap inside scene (or window pane!)
            fx_n = (fl.x0 + u * fl.vx_loops + fl.flutter_amp * math.sin(th * fl.flutter_freq + fl.flutter_phase)) % 1.0
            fy_n = (fl.y0 + u * fl.vy_loops) % 1.0
            fx = bx0 + fx_n * span_x
            fy = by0 + fy_n * span_y

            cx = int(round(fx * W))
            cy = int(round(fy * H))
            spr = self.sprites[fl.sprite_idx]
            sh, sw = spr.shape
            half = sh // 2
            x0 = cx - half
            y0 = cy - half
            x1 = x0 + sw
            y1 = y0 + sh
            # Clip cleanly to frame bounds
            cx0 = max(0, x0)
            cy0 = max(0, y0)
            cx1 = min(W, x1)
            cy1 = min(H, y1)
            if cx1 <= cx0 or cy1 <= cy0:
                continue

            # Sample light/cone flare map
            gx_i = min(GW - 1, max(0, int(fx * GW)))
            gy_i = min(GH - 1, max(0, int(fy * GH)))
            bmag = float(self.boost_mag[gy_i, gx_i])
            if bmag > 0.02:
                bcol = self.boost_norm[gy_i, gx_i] * 255.0
                mix = min(0.85, bmag * 0.72)
                col = self.snow_tint * (1.0 - mix) + bcol * mix
                alpha = min(0.95, fl.base_alpha * (1.0 + bmag * 1.15))
            else:
                col = self.snow_tint
                alpha = fl.base_alpha

            sub_spr = spr[(cy0 - y0):(cy1 - y0), (cx0 - x0):(cx1 - x0)] * alpha
            if wmask is not None:
                sub_spr = sub_spr * wmask[cy0:cy1, cx0:cx1]
                if float(np.max(sub_spr)) < 0.004:
                    continue

            a = sub_spr[:, :, None]
            roi = frame_u8[cy0:cy1, cx0:cx1].astype(np.float32)
            # Soft screen blend feels naturally luminous in darkness and never clips harsh white
            out = roi + (255.0 - roi) * (a * (col[None, None, :] / 255.0))
            frame_u8[cy0:cy1, cx0:cx1] = np.clip(out, 0.0, 255.0).astype(np.uint8)

    # ------------------------------------------------------------------
    # Render single seamless frame (u in [0, 1))
    # ------------------------------------------------------------------
    def render_frame(self, frame_idx: int) -> Image.Image:
        u = (frame_idx % LOOP_FRAMES) / float(LOOP_FRAMES)
        th = 2.0 * math.pi * u

        # Copy base uint8 canvas
        frame_u8 = self.base_u8.copy()

        # 1. Water / ice ripples
        self._apply_water_ripple(frame_u8, u)

        # 2. Twinkling stars + rare delicate shooting star
        self._apply_stars(frame_u8, u)
        self._apply_shooting_star(frame_u8, u)

        # 3. Exact rising chimney smoke / mug steam (scene-locked before camera breathe)
        self._apply_smoke(frame_u8, u)

        # 4. 3-layer volumetric snow (scene-locked to window polygon, mug & lamp cones!)
        self._apply_snow(frame_u8, u)

        # 5. Seamless camera breathing box (computed ONCE so base & low-res glow align 100%!)
        s = 1.0 + self.cam_zoom * (0.5 - 0.5 * math.cos(th))
        cw = self.W / s
        ch = self.H / s
        ox = (self.W - cw) * (0.5 + self.cam_pan_frac * math.sin(th))
        oy = (self.H - ch) * (0.5 + self.cam_pan_frac * math.cos(th))
        crop_box = (ox, oy, ox + cw, oy + ch)

        resample_mode = Image.Resampling.BICUBIC if self.stars_boost else Image.Resampling.BILINEAR
        base_pil = Image.fromarray(frame_u8, mode="RGB").resize((self.W, self.H), resample_mode, box=crop_box)

        # 6. Low-res volumetric screen overlay: aurora + fog + lights + lamp cones + water shimmer
        fog_tex_mod = None
        if self.fog_enabled:
            sw = self.fog_tex1.shape[1]
            s1 = int(round(u * sw)) % sw
            fog_tex_mod = np.roll(self.fog_tex1, s1, axis=1)[:, :self.GW]

        add_low = self._render_lights_low(u, fog_tex_mod=fog_tex_mod)
        if self.aurora_enabled:
            add_low += self._render_aurora_low(u)
        if self.fog_enabled:
            add_low += self._render_fog_low(u)
        if self.water_enabled and self.water_reflections:
            wmod = 0.78 + 0.22 * math.sin(th * 3.0 + 0.6)
            add_low += self.water_shimmer_low * wmod

        low_u8 = np.clip(add_low, 0.0, 255.0).astype(np.uint8)
        sx_l = self.GW / float(self.W)
        sy_l = self.GH / float(self.H)
        low_box = (ox * sx_l, oy * sy_l, (ox + cw) * sx_l, (oy + ch) * sy_l)
        overlay_pil = Image.fromarray(low_u8, mode="RGB").resize((self.W, self.H), Image.Resampling.BILINEAR, box=low_box)
        out_pil = ImageChops.screen(base_pil, overlay_pil)

        # 7. Subtle living analog film grain / anti-banding dither (zero lift on pure blacks)
        if self.grain_sheet is not None:
            gox, goy = self.grain_offsets[frame_idx % len(self.grain_offsets)]
            g = self.grain_sheet[goy:goy + self.H, gox:gox + self.W]
            out_arr = np.asarray(out_pil, dtype=np.int16).copy()
            # Keep deep space blacks truly black (#000000)
            mask_dark = (np.max(out_arr, axis=2) > 7)
            out_arr[mask_dark] = np.clip(out_arr[mask_dark] + g[mask_dark, None], 0, 255)
            out_pil = Image.fromarray(out_arr.astype(np.uint8), mode="RGB")

        return out_pil


# ---------------------------------------------------------------------------
# Worker & Assembly
# ---------------------------------------------------------------------------
def save_check_frame(img: Image.Image, out_path: Path, max_w: int = 1280) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    w, h = img.size
    if w > max_w:
        nh = int(round(h * max_w / w))
        thumb = img.resize((max_w, nh), Image.Resampling.LANCZOS)
    else:
        thumb = img
    thumb.save(out_path, format="JPEG", quality=92, optimize=True)


def render_chapter_worker(args: Tuple[dict, str, int, bool]) -> dict:
    scene, orientation, idx, check_only = args
    t0 = time.perf_counter()
    renderer = SceneRenderer(scene, orientation)
    check_frame_idx = int(round(0.47 * LOOP_FRAMES))  # ~8.5s — shooting star & mid-loop action visible!
    check_path = CHECK_DIR / f"{orientation}_{idx:02d}_{renderer.stem}.jpg"

    if check_only:
        im = renderer.render_frame(check_frame_idx)
        save_check_frame(im, check_path)
        dt = time.perf_counter() - t0
        return {
            "orientation": orientation, "idx": idx, "file": scene["file"],
            "check_path": str(check_path), "elapsed": dt, "master": None,
        }

    TEMP_DIR.mkdir(parents=True, exist_ok=True)
    master_path = TEMP_DIR / f"{orientation}_{idx:02d}_{renderer.stem}.mp4"
    cmd = [
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        "-f", "rawvideo", "-pix_fmt", "rgb24",
        "-s", f"{renderer.W}x{renderer.H}", "-r", str(FPS), "-i", "-",
        "-vf", "scale=out_color_matrix=bt709",
        "-c:v", "h264_nvenc", "-preset", "p5",
        "-rc", "vbr", "-cq", "16", "-b:v", "0",
        "-maxrate", "20M", "-bufsize", "40M",
        "-spatial-aq", "1", "-temporal-aq", "1",
        "-g", str(FPS), "-bf", "2", "-pix_fmt", "yuv420p",
        "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
        "-movflags", "+faststart",
        str(master_path),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    assert proc.stdin is not None
    try:
        for fi in range(LOOP_FRAMES):
            im = renderer.render_frame(fi)
            if fi == check_frame_idx:
                save_check_frame(im, check_path)
            proc.stdin.write(im.tobytes())
        proc.stdin.close()
        rc = proc.wait()
        if rc != 0:
            raise RuntimeError(f"ffmpeg failed (rc={rc}) for {master_path}")
    except Exception:
        proc.kill()
        proc.wait()
        raise

    dt = time.perf_counter() - t0
    sz_mb = master_path.stat().st_size / (1024 * 1024)
    return {
        "orientation": orientation, "idx": idx, "file": scene["file"],
        "check_path": str(check_path), "elapsed": dt,
        "master": str(master_path), "size_mb": sz_mb,
    }


def assemble_movie(orientation: str, master_paths: List[Path]) -> dict:
    """
    Assemble 6 seamless 18s master loops into ONE exact 1800.000s (30:00) MP4
    with smooth 6s crossfades between consecutive chapters AND seamless 5 -> 0 wrap!
    """
    cfg = ORIENTATION_CFG[orientation]
    out_path = cfg["output"]
    out_path.parent.mkdir(parents=True, exist_ok=True)
    if len(master_paths) != 6:
        raise ValueError(f"Expected 6 masters for {orientation}, got {len(master_paths)}")

    # Timeline math:
    #   Each looped input has 17 * 18s = 306s = 7344 frames.
    #   Input 0 trimmed [6..306] = 300s (7200 frames) -> c0_main
    #   Input 6 (separate read of master 0) trimmed [0..6] = 6s (144 frames) -> c0_head
    #   xfade offsets (duration=6s): 294, 594, 894, 1194, 1494, 1794
    #   Exact output = 1800.000s (43,200 frames). Loop 1800s -> 0s lands right at C_0[6.0s]!
    cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "warning"]
    for mp in master_paths:
        cmd += ["-stream_loop", str(CHAPTER_REPEATS - 1), "-i", str(mp)]
    # Separate input for wrap head (zero split deadlock!)
    cmd += ["-i", str(master_paths[0])]

    fc_parts = [
        "[0:v]trim=start_frame=144:end_frame=7344,setpts=PTS-STARTPTS,fps=24,format=yuv420p,settb=AVTB[c0]",
        "[1:v]trim=start_frame=0:end_frame=7344,setpts=PTS-STARTPTS,fps=24,format=yuv420p,settb=AVTB[c1]",
        "[2:v]trim=start_frame=0:end_frame=7344,setpts=PTS-STARTPTS,fps=24,format=yuv420p,settb=AVTB[c2]",
        "[3:v]trim=start_frame=0:end_frame=7344,setpts=PTS-STARTPTS,fps=24,format=yuv420p,settb=AVTB[c3]",
        "[4:v]trim=start_frame=0:end_frame=7344,setpts=PTS-STARTPTS,fps=24,format=yuv420p,settb=AVTB[c4]",
        "[5:v]trim=start_frame=0:end_frame=7344,setpts=PTS-STARTPTS,fps=24,format=yuv420p,settb=AVTB[c5]",
        "[6:v]trim=start_frame=0:end_frame=144,setpts=PTS-STARTPTS,fps=24,format=yuv420p,settb=AVTB[c0h]",
        "[c0][c1]xfade=transition=fade:duration=6:offset=294[v1]",
        "[v1][c2]xfade=transition=fade:duration=6:offset=594[v2]",
        "[v2][c3]xfade=transition=fade:duration=6:offset=894[v3]",
        "[v3][c4]xfade=transition=fade:duration=6:offset=1194[v4]",
        "[v4][c5]xfade=transition=fade:duration=6:offset=1494[v5]",
        "[v5][c0h]xfade=transition=fade:duration=6:offset=1794,format=yuv420p[vout]",
    ]
    cmd += [
        "-filter_complex", ";".join(fc_parts),
        "-map", "[vout]",
        "-c:v", "h264_nvenc", "-preset", "p5",
        "-rc", "vbr", "-cq", cfg["cq"], "-b:v", "0",
        "-maxrate", cfg["maxrate"], "-bufsize", cfg["bufsize"],
        "-spatial-aq", "1", "-temporal-aq", "1", "-aq-strength", "8",
        "-g", "48", "-bf", "2", "-pix_fmt", "yuv420p",
        "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
        "-movflags", "+faststart",
        str(out_path),
    ]
    print(f"\n[ASSEMBLE] {orientation} -> {out_path}", flush=True)
    t0 = time.perf_counter()
    res = subprocess.run(cmd)
    if res.returncode != 0:
        raise RuntimeError(f"Assembly ffmpeg failed (rc={res.returncode}) for {orientation}")
    dt = time.perf_counter() - t0
    sz_mb = out_path.stat().st_size / (1024 * 1024)
    print(f"[ASSEMBLE DONE] {orientation}: {sz_mb:.1f} MB in {dt:.1f}s", flush=True)
    return {"orientation": orientation, "path": str(out_path), "size_mb": sz_mb, "elapsed": dt}


def ffprobe_info(path: Path) -> dict:
    cmd = [
        "ffprobe", "-v", "error",
        "-select_streams", "v:0",
        "-show_entries", "stream=codec_name,width,height,r_frame_rate,pix_fmt,nb_frames,duration",
        "-show_entries", "format=duration,size,bit_rate",
        "-of", "json", str(path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, check=True)
    return json.loads(res.stdout)


def main() -> int:
    parser = argparse.ArgumentParser(description="Night Snow 30m Cinema Renderer")
    parser.add_argument("--check-only", action="store_true", help="Render only 1 mid-loop check frame per chapter")
    parser.add_argument("--assemble-only", action="store_true", help="Assemble existing master loops into 30m MP4s")
    parser.add_argument("--orientation", choices=["landscape", "portrait", "both"], default="both")
    parser.add_argument("--workers", type=int, default=4, help="Parallel chapter render workers (default: 4)")
    parser.add_argument("--cleanup-tmp", action="store_true", help="Remove temporary 18s master loops after assembly")
    args = parser.parse_args()

    cfg = json.loads(SCENE_MAPS_PATH.read_text(encoding="utf-8"))
    orientations = ["landscape", "portrait"] if args.orientation == "both" else [args.orientation]

    t_global = time.perf_counter()
    if not args.assemble_only:
        jobs = []
        for ori in orientations:
            for idx, scene in enumerate(cfg[ori]):
                jobs.append((scene, ori, idx, args.check_only))
        print(f"Starting {'CHECK-FRAME' if args.check_only else 'MASTER-LOOP'} render: {len(jobs)} chapters, workers={args.workers}", flush=True)
        results = []
        with concurrent.futures.ProcessPoolExecutor(max_workers=max(1, args.workers)) as ex:
            for r in ex.map(render_chapter_worker, jobs):
                results.append(r)
                extra = f" | master={r.get('size_mb', 0):.1f} MB" if r.get("master") else ""
                print(f"  [OK] {r['orientation']:9s} #{r['idx']} {r['file']:28s} {r['elapsed']:5.1f}s{extra}", flush=True)
        if args.check_only:
            print(f"\nCheck frames saved to {CHECK_DIR} ({time.perf_counter() - t_global:.1f}s total).")
            return 0

    # Assemble 30-minute seamless movies (parallel across orientations when both requested)
    assembled = []
    ori_masters = {}
    for ori in orientations:
        masters = []
        for idx, scene in enumerate(cfg[ori]):
            stem = Path(scene["file"]).stem
            mp = TEMP_DIR / f"{ori}_{idx:02d}_{stem}.mp4"
            if not mp.exists():
                raise FileNotFoundError(f"Missing master loop: {mp}")
            masters.append(mp)
        ori_masters[ori] = masters

    with concurrent.futures.ThreadPoolExecutor(max_workers=len(orientations)) as ex:
        futs = [ex.submit(assemble_movie, ori, ori_masters[ori]) for ori in orientations]
        for fut in futs:
            info = fut.result()
            probe = ffprobe_info(Path(info["path"]))
            info["probe"] = probe
            assembled.append(info)
            st = probe["streams"][0]
            fmt = probe["format"]
            print(
                f"  [VERIFY] {Path(info['path']).name}: codec={st.get('codec_name')} "
                f"{st.get('width')}x{st.get('height')} fps={st.get('r_frame_rate')} "
                f"pix={st.get('pix_fmt')} dur={float(fmt.get('duration', 0)):.2f}s "
                f"frames={st.get('nb_frames')} size={int(fmt.get('size', 0)) / (1024*1024):.1f} MB",
                flush=True,
            )

    if args.cleanup_tmp and TEMP_DIR.exists():
        import shutil
        shutil.rmtree(TEMP_DIR, ignore_errors=True)
        print(f"Cleaned temporary masters: {TEMP_DIR}", flush=True)

    print(f"\nALL DONE in {time.perf_counter() - t_global:.1f}s!", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
