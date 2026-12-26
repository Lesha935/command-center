from __future__ import annotations

import random
import shutil
import threading
import time
from calendar import Calendar
from datetime import datetime
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont, ImageOps

import psutil

from backend.win_utils import get_monitors, set_wallpapers_dual
from config import NO_WINDOW, WALLPAPERS_DIR, WALLPAPERS_ORIG_DIR, WALLPAPERS_RENDERED_DIR, load_settings, save_settings

WALLPAPERS_THUMBS_DIR = WALLPAPERS_DIR / "thumbs"

MONTHS_RU = [
    "",
    "Январь",
    "Февраль",
    "Март",
    "Апрель",
    "Май",
    "Июнь",
    "Июль",
    "Август",
    "Сентябрь",
    "Октябрь",
    "Ноябрь",
    "Декабрь",
]
WEEKDAYS_RU = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]

WALLPAPER_META: dict[str, dict[str, str]] = {
    "hibit_foggy_highway": {"title": "Ночная трасса в тумане", "mood": "Hi-Bit 2× · Туман и огни", "period": "night", "cat": "Hi-Bit Ночь"},
    "hibit_snowy_village": {"title": "Тихая деревня в горах", "mood": "Hi-Bit 2× · Уют и снег", "period": "night", "cat": "Hi-Bit Ночь"},
    "hibit_night_overlook": {"title": "Смотровая над долиной", "mood": "Hi-Bit 2× · Тишина ночи", "period": "night", "cat": "Hi-Bit Ночь"},
    "hibit_forest_bridge": {"title": "Фонарь у лесного моста", "mood": "Hi-Bit 2× · Река и ели", "period": "night", "cat": "Hi-Bit Ночь"},
    "hibit_balcony_snow": {"title": "Ночной балкон и снегопад", "mood": "Hi-Bit 2× · Ночь и уют", "period": "night", "cat": "Hi-Bit Ночь"},
    "hibit_winter_tram": {"title": "Ночной трамвай в метели", "mood": "Hi-Bit 2× · Бульвар и снег", "period": "night", "cat": "Hi-Bit Ночь"},
    "hibit_frozen_pier": {"title": "Причал под сиянием", "mood": "Hi-Bit 2× · Озеро и сияние", "period": "night", "cat": "Hi-Bit Ночь"},
    "pixel_cabin_lake": {"title": "Тихая хижина у озера", "mood": "Пиксель-арт · Уют и снег", "period": "night", "cat": "Пиксель-арт"},
    "pixel_winter_train": {"title": "Ночной экспресс в лесу", "mood": "Пиксель-арт · Дорога и покой", "period": "night", "cat": "Пиксель-арт"},
    "pixel_nordic_lighthouse": {"title": "Северный маяк и сияние", "mood": "Пиксель-арт · Сияние и море", "period": "night", "cat": "Пиксель-арт"},
    "pixel_attic_window": {"title": "Уютное окно в снегопад", "mood": "Пиксель-арт · Тепло и тишина", "period": "night", "cat": "Пиксель-арт"},
    "pixel_campfire_ridge": {"title": "Костёр на звёздном хребте", "mood": "Пиксель-арт · Космос и уют", "period": "night", "cat": "Пиксель-арт"},
    "calm_cabin_snow": {"title": "Домик у зимнего озера", "mood": "Ночь · Уют и снег", "period": "night", "cat": "Зима и ночь"},
    "pin_snow_street": {"title": "Трасса в ночном тумане", "mood": "Ночь · Снег и тишина", "period": "night", "cat": "Зима и ночь"},
    "cozy_town": {"title": "Тихая деревня · Снегопад", "mood": "Ночь · Снежная деревня", "period": "night", "cat": "Зима и ночь"},
    "cozy_window": {"title": "Уютное окно в ночь", "mood": "Ночь · Тепло и снег", "period": "night", "cat": "Зима и ночь"},
    "aurora_lake": {"title": "Северное сияние над озером", "mood": "Вечер · Сияние зимы", "period": "evening", "cat": "Зима и ночь"},
    "calm_mist_woods": {"title": "Горные ели в сумерках", "mood": "Вечер · Покой", "period": "evening", "cat": "Природа и ночь"},
    "pin_mountain_stars": {"title": "Горы и звёзды 5K", "mood": "Ночь · Звёздный хребет", "period": "night", "cat": "Природа и ночь"},
    "calm_ocean_moon": {"title": "Затмение над долиной", "mood": "Ночь · Космос и туман", "period": "night", "cat": "Космос и ночь"},
    "calm_pines_dark": {"title": "Снежный склон и месяц", "mood": "Ночь · Покой", "period": "night", "cat": "Зима и ночь"},
    "neon_city": {"title": "Огни ночного города", "mood": "Ночь · Городской свет", "period": "night", "cat": "Город и ночь"},
    "pin_forest_p1": {"title": "Туманный лес · Ночь", "mood": "Ночь · 9:16", "period": "night", "cat": "Природа и ночь"},
    "pin_stars_p1": {"title": "Гора и месяц · Тишина", "mood": "Ночь · 9:16", "period": "night", "cat": "Космос и ночь"},
    "calm_moon_p1": {"title": "Луна в чёрном небе 8K", "mood": "Ночь · 8K #000000", "period": "night", "cat": "Космос и ночь"},
    "pin_snow_p2": {"title": "Зимняя дорога под сиянием", "mood": "Вечер · 9:16", "period": "evening", "cat": "Зима и ночь"},
}

EFFECT_FAMILIES: dict[str, frozenset[str]] = {
    "starfield_warp": frozenset({"calm_ocean_moon", "calm_moon_p1", "pin_stars_p1", "pin_mountain_stars"}),
    "aurora": frozenset({"aurora_lake", "pin_snow_p2", "calm_mist_woods", "hibit_frozen_pier"}),
    "pure_snow": frozenset({
        "pin_forest_p1", "calm_pines_dark",
        "hibit_foggy_highway", "hibit_snowy_village", "hibit_night_overlook",
        "hibit_forest_bridge", "hibit_balcony_snow", "hibit_winter_tram",
    }),
    "snow_neon": frozenset({"calm_cabin_snow", "pin_snow_street", "cozy_town", "cozy_window", "neon_city"}),
}


EFFECT_ANIM_LABELS: dict[str, str] = {
    "rain_glass": "Анимация: Дождь по стеклу",
    "starfield_warp": "Анимация: Звёздное небо",
    "oled_waves_live": "Анимация: OLED-волны",
    "aurora": "Анимация: Северное сияние",
    "firefly_embers": "Анимация: Искры",
    "pure_snow": "Анимация: Тихий снегопад",
    "snow_neon": "Анимация: Снег и неон",
}


_DIM_CACHE_LOCK = threading.Lock()
_DIM_CACHE: dict[tuple[str, int, int], tuple[int, int]] = {}
_DIM_CACHE_MAX = 512


def _base_key(stem: str) -> str:
    return stem.lower().removesuffix("_land").removesuffix("_port")


def _get_image_size(path: Path) -> tuple[int, int]:
    """Returns cached (width, height) keyed by (resolved_path, mtime_ns, size)."""
    try:
        resolved = str(path.resolve())
        st = path.stat()
        key = (resolved, st.st_mtime_ns, st.st_size)
    except OSError:
        return (0, 0)
    with _DIM_CACHE_LOCK:
        cached = _DIM_CACHE.get(key)
        if cached is not None:
            return cached
    try:
        with Image.open(path) as im:
            dims = (int(im.size[0]), int(im.size[1]))
    except Exception:
        return (0, 0)
    with _DIM_CACHE_LOCK:
        stale = [k for k in _DIM_CACHE if k[0] == resolved and k != key]
        for k in stale:
            _DIM_CACHE.pop(k, None)
        if len(_DIM_CACHE) >= _DIM_CACHE_MAX:
            _DIM_CACHE.pop(next(iter(_DIM_CACHE)), None)
        _DIM_CACHE[key] = dims
    return dims


def _invalidate_dim_cache(path: Path) -> None:
    try:
        resolved = str(path.resolve())
    except OSError:
        resolved = str(path)
    with _DIM_CACHE_LOCK:
        stale = [k for k in _DIM_CACHE if k[0] == resolved]
        for k in stale:
            _DIM_CACHE.pop(k, None)


def prune_rendered_cache(
    rendered_dir: Path | None = None,
    max_age_days: float = 7.0,
    max_files: int = 20,
    keep: set[Path] | None = None,
) -> int:
    """Safely removes stale unused cal_*.png files from wallpapers/rendered/."""
    target_dir = (rendered_dir or WALLPAPERS_RENDERED_DIR).resolve()
    if not target_dir.is_dir():
        return 0
    keep_resolved: set[Path] = set()
    for p in keep or ():
        try:
            keep_resolved.add(Path(p).resolve())
        except OSError:
            continue
    entries: list[tuple[Path, float]] = []
    try:
        for f in target_dir.iterdir():
            if not (f.name.startswith("cal_") and f.suffix.lower() == ".png"):
                continue
            try:
                resolved = f.resolve()
                if resolved.parent != target_dir or not resolved.is_file():
                    continue
                entries.append((resolved, resolved.stat().st_mtime))
            except OSError:
                continue
    except OSError:
        return 0
    entries.sort(key=lambda item: item[1], reverse=True)
    cutoff = time.time() - max(0.0, float(max_age_days)) * 86400.0
    limit = max(0, int(max_files))
    kept = sum(1 for f, _ in entries if f in keep_resolved)
    removed = 0
    for f, mtime in entries:
        if f in keep_resolved:
            continue
        if mtime < cutoff or kept >= limit:
            try:
                f.unlink()
                removed += 1
            except OSError:
                pass
        else:
            kept += 1
    return removed


def recommended_effect(filename: str) -> str:
    """Maps a wallpaper filename or stem to the best matching animated live preset."""
    if not filename:
        return "snow_neon"
    base_key = _base_key(Path(str(filename)).stem)
    for preset, keys in EFFECT_FAMILIES.items():
        if base_key in keys:
            return preset
    return "snow_neon"


def animation_info(filename: str) -> dict[str, Any]:
    """Returns fallback live-effect recommendation metadata for a wallpaper."""
    effect = recommended_effect(filename)
    return {
        "recommended_effect": effect,
        "animated_ready": True,
        "anim_label": EFFECT_ANIM_LABELS.get(effect, "Анимация: Снег и неон"),
    }


def _is_calendar_enabled(settings: dict[str, Any], is_portrait: bool = False) -> bool:
    key = "calendar_enabled_secondary" if is_portrait else "calendar_enabled_primary"
    val = settings.get(key)
    if val is None:
        val = settings.get("calendar_enabled", True)
    return bool(val)


def get_wallpaper_engine_status() -> dict[str, Any]:
    for p in psutil.process_iter(["pid", "name", "exe"]):
        try:
            name = (p.info.get("name") or "").lower()
            if name in ("wallpaper64.exe", "wallpaper32.exe"):
                return {"running": True, "pid": p.info["pid"], "name": p.info["name"], "exe": p.info.get("exe") or ""}
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            continue
    return {"running": False, "pid": None, "name": "", "exe": ""}


def _is_safe_filename(filename: Any) -> bool:
    if not isinstance(filename, str):
        return False
    name = filename.strip()
    if not name or "\x00" in name or name in (".", ".."):
        return False
    if "/" in name or "\\" in name or ":" in name:
        return False
    return Path(name).name == name


def control_wallpaper_engine(action: str) -> dict[str, Any]:
    import subprocess

    st = get_wallpaper_engine_status()
    if not st["running"]:
        return {"ok": True, "running": False}
    exe = st.get("exe") or ""
    if action == "stop":
        try:
            # Close Wallpaper Engine cleanly so Windows static/live wallpapers become immediately visible
            if exe and Path(exe).exists():
                subprocess.run([exe, "-control", "exit"], creationflags=NO_WINDOW, timeout=6)
            psutil.Process(st["pid"]).terminate()
        except Exception:
            pass
        return {"ok": True, "running": False}
    if action in ("pause", "play"):
        if exe and Path(exe).exists():
            try:
                subprocess.run([exe, "-control", action], creationflags=NO_WINDOW, timeout=6)
            except subprocess.TimeoutExpired:
                return {"ok": False, "error": "Wallpaper Engine не ответил вовремя"}
            except Exception:
                return {"ok": False, "error": "Не удалось управлять Wallpaper Engine"}
            return {"ok": True, "running": True, "paused": action == "pause"}
    return {"ok": False, "error": "Не удалось управлять Wallpaper Engine"}


def ensure_thumb(orig_path: Path) -> Path:
    WALLPAPERS_THUMBS_DIR.mkdir(parents=True, exist_ok=True)
    stem_l = orig_path.stem.lower()
    is_pixel = stem_l.startswith("pixel_")
    is_hibit = stem_l.startswith("hibit_")
    ext = ".png" if (is_pixel or is_hibit) else ".jpg"
    thumb_path = WALLPAPERS_THUMBS_DIR / f"{orig_path.stem}{ext}"
    if not thumb_path.exists() or thumb_path.stat().st_mtime < orig_path.stat().st_mtime:
        try:
            with Image.open(orig_path) as im:
                rgb = im.convert("RGB")
                if is_pixel or is_hibit:
                    w, h = rgb.size
                    tw, th = (640, 360) if (is_hibit and w >= h) else ((360, 640) if is_hibit else ((512, 288) if w >= h else (288, 512)))
                    rgb = rgb.resize((tw, th), Image.Resampling.NEAREST)
                    rgb.save(thumb_path, "PNG", optimize=True)
                else:
                    rgb.thumbnail((480, 480), Image.Resampling.LANCZOS)
                    rgb.save(thumb_path, "JPEG", quality=82, optimize=True)
        except Exception:
            return orig_path
    return thumb_path


def _load_font(size: int, weight: str = "regular") -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    fonts_dir = Path(r"C:\Windows\Fonts")
    candidates = {
        "bold": ["segoeuib.ttf", "arialbd.ttf", "calibrib.ttf"],
        "semibold": ["seguisb.ttf", "segoeuib.ttf", "arialbd.ttf"],
        "light": ["segoeuil.ttf", "segoeui.ttf", "arial.ttf"],
        "regular": ["segoeui.ttf", "arial.ttf"],
    }.get(weight, ["segoeui.ttf"])
    for fn in candidates:
        fp = fonts_dir / fn
        if fp.exists():
            try:
                return ImageFont.truetype(str(fp), size=size)
            except Exception:
                pass
    return ImageFont.load_default()


def fit_and_save_wallpaper(src_path: str | Path, dest_path: str | Path, target_size: tuple[int, int]) -> Path:
    dest = Path(dest_path)
    dest.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(src_path) as im:
        rgb = im.convert("RGB")
        fitted = ImageOps.fit(rgb, target_size, method=Image.Resampling.LANCZOS, centering=(0.5, 0.5))
        fitted.save(dest, "PNG", optimize=True)
    return dest


def render_calendar_overlay(
    src_path: Path,
    dest_path: Path,
    position: str = "custom",
    opacity: float = 0.78,
    scale: float = 1.0,
    highlight_ny: bool = True,
    style: str = "glass",
    is_portrait: bool = False,
    custom_x: float | None = None,
    custom_y: float | None = None,
    compact: bool = False,
) -> Path:
    """Renders either the full minimalist month calendar OR a compact (Month / Year / Day) badge anywhere on the wallpaper."""
    dest_path = Path(dest_path)
    with Image.open(src_path) as im:
        base = im.convert("RGBA")
    w, h = base.size
    now = datetime.now()
    year, month, today = now.year, now.month, now.day

    # Scale relative to monitor resolution (1440p short side for both 2560x1440 and 1440x2560)
    unit = max(0.25, min(w, h) / 1440.0)
    k = max(0.65, min(1.6, float(scale))) * unit

    month_label = MONTHS_RU[month].upper()
    f_month = _load_font(max(1, int((34 if compact else 36) * k)), "semibold")
    f_year = _load_font(max(1, int((24 if compact else 22) * k)), "light")
    f_big_day = _load_font(max(1, int(72 * k)), "semibold")
    f_dow = _load_font(max(1, int(17 * k)), "semibold")
    f_day = _load_font(max(1, int(21 * k)), "regular")
    f_day_bold = _load_font(max(1, int(21 * k)), "bold")

    tmp_draw = ImageDraw.Draw(base)

    if compact:
        pad_x = max(8, int(34 * k))
        pad_y = max(8, int(24 * k))
        day_str = str(today)
        bb_day = tmp_draw.textbbox((0, 0), day_str, font=f_big_day)
        day_w = bb_day[2] - bb_day[0]
        day_h = bb_day[3] - bb_day[1]

        bb_m = tmp_draw.textbbox((0, 0), month_label, font=f_month)
        mw = bb_m[2] - bb_m[0]
        mh = bb_m[3] - bb_m[1]
        year_str = str(year)
        bb_y = tmp_draw.textbbox((0, 0), year_str, font=f_year)
        yw = bb_y[2] - bb_y[0]
        yh = bb_y[3] - bb_y[1]

        gap_mid = max(6, int(28 * k))
        gap_stack = max(2, int(8 * k))
        sep_w = max(1, int(2 * k))
        right_w = max(mw, yw)
        card_w = pad_x * 2 + day_w + gap_mid + sep_w + gap_mid + right_w
        card_h = max(day_h, mh + gap_stack + yh) + pad_y * 2
    else:
        pad_x = max(8, int(34 * k))
        pad_y = max(8, int(28 * k))
        cell_w = max(16, int(60 * k))
        cell_h = max(14, int(46 * k))
        header_h = max(24, int(78 * k))
        dow_h = max(14, int(36 * k))
        cal = Calendar(firstweekday=0)
        weeks = cal.monthdayscalendar(year, month)
        rows = len(weeks)
        card_w = pad_x * 2 + cell_w * 7
        card_h = pad_y * 2 + header_h + dow_h + cell_h * rows

    card_w = min(card_w, w)
    card_h = min(card_h, h)

    margin_x = int(76 * k)
    margin_y = int(72 * k)

    if custom_x is not None and custom_y is not None:
        cx_norm = max(0.0, min(1.0, float(custom_x)))
        cy_norm = max(0.0, min(1.0, float(custom_y)))
        x0 = int(round(cx_norm * w - card_w / 2))
        y0 = int(round(cy_norm * h - card_h / 2))
    else:
        pos_map = {
            "top-left": (margin_x, margin_y),
            "top-center": ((w - card_w) // 2, margin_y),
            "top-right": (w - card_w - margin_x, margin_y),
            "bottom-left": (margin_x, h - card_h - margin_y - int(48 * k)),
            "bottom-right": (w - card_w - margin_x, h - card_h - margin_y - int(48 * k)),
            "center": ((w - card_w) // 2, (h - card_h) // 2),
        }
        x0, y0 = pos_map.get(position, pos_map["top-right"])

    edge_x = 16 if (w - card_w) >= 32 else max(0, (w - card_w) // 2)
    edge_y = 16 if (h - card_h) >= 32 else max(0, (h - card_h) // 2)
    x0 = max(edge_x, min(x0, w - card_w - edge_x))
    y0 = max(edge_y, min(y0, h - card_h - edge_y))
    x1 = x0 + card_w
    y1 = y0 + card_h

    overlay = Image.new("RGBA", base.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    alpha_val = max(0.0, min(1.0, float(opacity)))
    radius = min(int((26 if compact else 28) * k), max(1, min(card_w, card_h) // 2))
    rect = [x0, y0, max(x0, x1 - 1), max(y0, y1 - 1)]
    if style == "glass":
        # Razor-sharp pure dark OLED translucent card with crisp 1px border (no frosted blur)
        draw.rounded_rectangle(
            rect,
            radius=radius,
            fill=(0, 0, 0, int(round(205 * alpha_val))),
            outline=(120, 225, 255, int(round(120 * alpha_val))),
            width=1,
        )
    elif style == "minimal":
        draw.rounded_rectangle(
            rect,
            radius=radius,
            fill=(6, 9, 18, int(round(52 * alpha_val))),
        )

    if compact:
        # Ultra-clean pill: BIG DAY | MONTH / YEAR
        cy_mid = y0 + card_h // 2
        draw.text(
            (x0 + pad_x - bb_day[0], cy_mid - (bb_day[1] + bb_day[3]) // 2),
            day_str,
            font=f_big_day,
            fill=(77, 216, 255, 250),
        )

        sep_left = x0 + pad_x + day_w + gap_mid
        sep_x = sep_left + sep_w // 2
        draw.line(
            [sep_x, y0 + pad_y + int(6 * k), sep_x, y1 - pad_y - int(6 * k)],
            fill=(255, 255, 255, 58),
            width=sep_w,
        )

        rx = sep_left + sep_w + gap_mid
        stack_h = mh + gap_stack + yh
        ry = cy_mid - stack_h // 2
        draw.text((rx - bb_m[0], ry - bb_m[1]), month_label, font=f_month, fill=(246, 250, 255, 246))
        draw.text((rx - bb_y[0], ry + mh + gap_stack - bb_y[1]), year_str, font=f_year, fill=(190, 210, 236, 220))
    else:
        bb_m = draw.textbbox((0, 0), month_label, font=f_month)
        draw.text((x0 + pad_x - bb_m[0], y0 + pad_y - int(4 * k)), month_label, font=f_month, fill=(245, 249, 255, 242))

        right_label = f"{year}"
        if highlight_ny and month == 12:
            days_left = max(0, 31 - today)
            right_label = f"{year} · {days_left} дн. до НГ" if days_left > 0 else "С НОВЫМ ГОДОМ!"
        bbox = draw.textbbox((0, 0), right_label, font=f_year)
        draw.text((x1 - pad_x - bbox[2], y0 + pad_y + int(10 * k)), right_label, font=f_year, fill=(130, 232, 255, 220))

        div_y = y0 + pad_y + int(56 * k)
        draw.line([x0 + pad_x, div_y, x1 - pad_x, div_y], fill=(255, 255, 255, 42), width=max(1, int(1 * k)))

        dow_y = y0 + pad_y + header_h - int(6 * k)
        for col, dow in enumerate(WEEKDAYS_RU):
            cx = x0 + pad_x + col * cell_w + cell_w // 2
            color = (255, 196, 128, 225) if col >= 5 else (188, 206, 232, 185)
            bb = draw.textbbox((0, 0), dow, font=f_dow)
            draw.text((cx - (bb[0] + bb[2]) // 2, dow_y), dow, font=f_dow, fill=color)

        grid_y = y0 + pad_y + header_h + dow_h
        for r, week in enumerate(weeks):
            for c, d in enumerate(week):
                if d == 0:
                    continue
                cx = x0 + pad_x + c * cell_w + cell_w // 2
                cy = grid_y + r * cell_h + cell_h // 2
                is_today = d == today
                is_ny_eve = highlight_ny and ((month == 12 and d == 31) or (month == 1 and d == 1))

                if is_today:
                    rad = max(1, int(19 * k))
                    draw.ellipse([cx - rad - 3, cy - rad - 3, cx + rad + 3, cy + rad + 3], fill=(56, 210, 255, 65))
                    draw.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], fill=(42, 204, 255, 240))
                    txt_color = (8, 14, 26, 255)
                    fnt = f_day_bold
                elif is_ny_eve:
                    rad = max(1, int(18 * k))
                    draw.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], outline=(255, 204, 102, 220), width=1)
                    txt_color = (255, 214, 126, 248)
                    fnt = f_day_bold
                elif c >= 5:
                    txt_color = (255, 206, 152, 215)
                    fnt = f_day
                else:
                    txt_color = (232, 240, 252, 228)
                    fnt = f_day

                txt = str(d)
                bb = draw.textbbox((0, 0), txt, font=fnt)
                draw.text((cx - (bb[0] + bb[2]) // 2, cy - (bb[1] + bb[3]) // 2), txt, font=fnt, fill=txt_color)

    out = Image.alpha_composite(base, overlay).convert("RGB")
    dest_path.parent.mkdir(parents=True, exist_ok=True)
    out.save(dest_path, "PNG", optimize=True)
    return dest_path


def _try_parse_hhmm(val: Any) -> int | None:
    if not isinstance(val, str):
        return None
    parts = val.strip().split(":")
    if len(parts) != 2:
        return None
    hs, ms = parts[0].strip(), parts[1].strip()
    if not (hs and ms and hs.isascii() and ms.isascii() and hs.isdigit() and ms.isdigit()):
        return None
    h, m = int(hs), int(ms)
    if not (0 <= h <= 23 and 0 <= m <= 59):
        return None
    return h * 60 + m


def _parse_hhmm(val: Any, default: int = 0) -> int:
    parsed = _try_parse_hhmm(val)
    return default if parsed is None else parsed


def _format_hhmm(minutes: int) -> str:
    mins = max(0, min(1439, int(minutes)))
    return f"{mins // 60:02d}:{mins % 60:02d}"


def _normalize_rules(schedule_rules: list[dict[str, Any]] | None, legacy_schedule: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    rules: list[dict[str, Any]] = []
    if isinstance(schedule_rules, list) and schedule_rules:
        for i, r in enumerate(schedule_rules):
            if not isinstance(r, dict):
                continue
            mins = _parse_hhmm(r.get("time"), default=10 * 60)
            rules.append(
                {
                    "id": str(r.get("id") or f"r{i+1}"),
                    "time": _format_hhmm(mins),
                    "label": str(r.get("label") or f"Слот #{i+1}"),
                    "primary": str(r.get("primary") or ""),
                    "secondary": str(r.get("secondary") or ""),
                }
            )
    elif isinstance(legacy_schedule, dict):
        names = {"morning": "Утро", "day": "День", "evening": "Вечер", "night": "Ночь"}
        for k in ("morning", "day", "evening", "night"):
            sl = legacy_schedule.get(k)
            sl_dict = sl if isinstance(sl, dict) else {}
            mins = _parse_hhmm(sl_dict.get("start"), default=8 * 60)
            rules.append(
                {
                    "id": f"leg_{k}",
                    "time": _format_hhmm(mins),
                    "label": names.get(k, k),
                    "primary": str(sl_dict.get("primary") or ""),
                    "secondary": str(sl_dict.get("secondary") or ""),
                }
            )
    rules.sort(key=lambda x: _parse_hhmm(x["time"]))
    return rules


def get_active_and_next_rule(
    rules: list[dict[str, Any]],
    now_minutes: int | None = None,
) -> tuple[dict[str, Any] | None, dict[str, Any] | None]:
    valid_rules = [r for r in (rules or []) if isinstance(r, dict)]
    if not valid_rules:
        return None, None
    ordered = sorted(valid_rules, key=lambda x: _parse_hhmm(x.get("time"), default=0))
    now_m = (datetime.now().hour * 60 + datetime.now().minute) if now_minutes is None else (int(now_minutes) % 1440)
    active_idx = len(ordered) - 1  # wrap around midnight ("по кругу")!
    for i, r in enumerate(ordered):
        if now_m >= _parse_hhmm(r.get("time"), default=0):
            active_idx = i
    next_idx = (active_idx + 1) % len(ordered)
    return ordered[active_idx], ordered[next_idx]


def current_period(schedule: dict[str, Any]) -> str:
    if not isinstance(schedule, dict):
        return "night"
    now_m = datetime.now().hour * 60 + datetime.now().minute
    entries = []
    for key in ("morning", "day", "evening", "night"):
        slot = schedule.get(key)
        st = slot.get("start", "00:00") if isinstance(slot, dict) else "00:00"
        entries.append((_parse_hhmm(st, default=0), key))
    entries.sort()
    chosen = entries[-1][1]
    for mins, key in entries:
        if now_m >= mins:
            chosen = key
    return chosen


class WallpaperService:
    def __init__(self) -> None:
        self._running = False
        self._thread: threading.Thread | None = None
        self._last_rule_key: str | None = None
        self._last_date: str | None = None

    def start_scheduler(self) -> None:
        if self._running:
            return
        self._running = True
        self._thread = threading.Thread(target=self._loop, daemon=True)
        self._thread.start()

    def stop_scheduler(self) -> None:
        self._running = False

    def _loop(self) -> None:
        while self._running:
            try:
                s = load_settings()
                today = datetime.now().strftime("%Y-%m-%d")
                if s.get("auto_switch_enabled"):
                    rules = _normalize_rules(s.get("schedule_rules"), s.get("schedule"))
                    active, _ = get_active_and_next_rule(rules)
                    if active:
                        rule_key = f"{today}|{active['time']}|{active['primary']}|{active['secondary']}"
                        if rule_key != self._last_rule_key:
                            p_file = active.get("primary") or s.get("primary_wallpaper")
                            s_file = active.get("secondary") or s.get("secondary_wallpaper")
                            if p_file or s_file:
                                self.apply(p_file, s_file)
                                self._last_rule_key = rule_key
                                self._last_date = today
                elif _is_calendar_enabled(s, is_portrait=False) or _is_calendar_enabled(s, is_portrait=True):
                    if self._last_date and today != self._last_date:
                        self.apply(s.get("primary_wallpaper"), s.get("secondary_wallpaper"))
                    self._last_date = today
            except Exception:
                pass
            time.sleep(15)

    def list_wallpapers(self) -> dict[str, Any]:
        WALLPAPERS_ORIG_DIR.mkdir(parents=True, exist_ok=True)
        files = sorted(
            [f for f in WALLPAPERS_ORIG_DIR.iterdir() if f.is_file() and f.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp")],
            key=lambda x: x.name,
        )
        items = []
        for f in files:
            w, h = _get_image_size(f)
            orientation = "landscape" if w >= h else "portrait"
            stem = f.stem
            base_key = _base_key(stem)
            meta = WALLPAPER_META.get(base_key, {})
            thumb = ensure_thumb(f)
            anim = animation_info(f.name)
            try:
                size_mb = round(f.stat().st_size / (1024 * 1024), 2)
            except OSError:
                size_mb = 0.0
            items.append(
                {
                    "filename": f.name,
                    "thumb_name": thumb.name,
                    "title": meta.get("title", stem.replace("_", " ").title()),
                    "mood": meta.get("mood", "Свой фон"),
                    "cat": meta.get("cat", "Стиль"),
                    "period": meta.get("period", ""),
                    "width": w,
                    "height": h,
                    "orientation": orientation,
                    "size_mb": size_mb,
                    "recommended_effect": anim["recommended_effect"],
                    "animated_ready": anim["animated_ready"],
                    "anim_label": anim["anim_label"],
                }
            )
        s = load_settings()
        rules = _normalize_rules(s.get("schedule_rules"), s.get("schedule"))
        active_r, next_r = get_active_and_next_rule(rules)
        return {
            "items": items,
            "monitors": get_monitors(),
            "settings": s,
            "schedule_rules": rules,
            "active_rule": active_r,
            "next_rule": next_r,
            "we_status": get_wallpaper_engine_status(),
            "current_period": current_period(s.get("schedule", {})),
        }

    def import_wallpaper(self, src_path: str, orientation: str = "auto") -> dict[str, Any]:
        if not isinstance(src_path, (str, Path)) or not str(src_path).strip():
            return {"ok": False, "error": "Файл не найден"}
        src = Path(src_path)
        if not src.is_file():
            return {"ok": False, "error": "Файл не найден"}
        try:
            WALLPAPERS_ORIG_DIR.mkdir(parents=True, exist_ok=True)
            with Image.open(src) as im:
                w, h = im.size
            orient = orientation if orientation in ("auto", "landscape", "portrait") else "auto"
            if orient == "auto":
                orient = "landscape" if w >= h else "portrait"
            target_size = (2560, 1440) if orient == "landscape" else (1440, 2560)
            suffix = "land" if orient == "landscape" else "port"
            clean_stem = "".join(c for c in src.stem if c.isalnum() or c in ("-", "_"))[:32] or "custom"
            dest = WALLPAPERS_ORIG_DIR / f"custom_{clean_stem}_{suffix}.png"
            idx = 1
            while dest.exists():
                dest = WALLPAPERS_ORIG_DIR / f"custom_{clean_stem}_{idx}_{suffix}.png"
                idx += 1
            fit_and_save_wallpaper(src, dest, target_size)
            ensure_thumb(dest)
            return {"ok": True, "filename": dest.name, "orientation": orient}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def delete_wallpaper(self, filename: str) -> dict[str, Any]:
        if not isinstance(filename, str):
            return {"ok": False, "error": "Некорректное имя файла"}
        name = filename.strip()
        if not _is_safe_filename(name):
            return {"ok": False, "error": "Недопустимое имя файла"}
        orig_dir = WALLPAPERS_ORIG_DIR.resolve()
        p = (WALLPAPERS_ORIG_DIR / name).resolve()
        if p.parent != orig_dir or not p.is_file():
            return {"ok": False, "error": "Файл не найден"}
        try:
            p.unlink()
        except Exception as exc:
            return {"ok": False, "error": str(exc)}
        _invalidate_dim_cache(p)
        thumbs_dir = WALLPAPERS_THUMBS_DIR.resolve()
        if thumbs_dir.is_dir():
            for ext in (".png", ".jpg"):
                tp = (thumbs_dir / f"{p.stem}{ext}").resolve()
                if tp.parent == thumbs_dir and tp.is_file():
                    try:
                        tp.unlink()
                    except OSError:
                        pass
        return {"ok": True}

    def render_preview(self, filename: str, is_portrait: bool = False) -> Path | None:
        if not _is_safe_filename(filename):
            return None
        name = filename.strip()
        src = (WALLPAPERS_ORIG_DIR / name).resolve()
        if src.parent != WALLPAPERS_ORIG_DIR.resolve() or not src.is_file():
            return None
        s = load_settings()
        if not _is_calendar_enabled(s, is_portrait=is_portrait):
            return src
        pos = s.get("calendar_position_secondary", "custom") if is_portrait else s.get("calendar_position", "custom")
        cx = s.get("calendar_x_secondary", 0.50) if is_portrait else s.get("calendar_x", 0.84)
        cy = s.get("calendar_y_secondary", 0.16) if is_portrait else s.get("calendar_y", 0.22)
        compact = bool(s.get("calendar_compact", False))
        tag = "m" if compact else "f"
        out = WALLPAPERS_RENDERED_DIR / f"cal_{'p' if is_portrait else 'l'}_{tag}_{src.stem}.png"
        rendered = render_calendar_overlay(
            src_path=src,
            dest_path=out,
            position=pos,
            opacity=float(s.get("calendar_opacity", 0.78)),
            scale=float(s.get("calendar_scale", 1.0)),
            highlight_ny=bool(s.get("calendar_highlight_ny", True)),
            style=str(s.get("calendar_style", "glass")),
            is_portrait=is_portrait,
            custom_x=float(cx) if cx is not None else None,
            custom_y=float(cy) if cy is not None else None,
            compact=compact,
        )
        prune_rendered_cache(keep={rendered})
        return rendered

    def apply(self, primary_filename: str | None = None, secondary_filename: str | None = None) -> dict[str, Any]:
        s = load_settings()
        p_name = primary_filename if primary_filename is not None else s.get("primary_wallpaper", "")
        s_name = secondary_filename if secondary_filename is not None else s.get("secondary_wallpaper", "")

        p_apply: str | None = None
        s_apply: str | None = None

        if p_name and _is_safe_filename(p_name):
            p_name = p_name.strip()
            if _is_calendar_enabled(s, is_portrait=False):
                rendered = self.render_preview(p_name, is_portrait=False)
                if rendered:
                    p_apply = str(rendered)
            else:
                p_src = (WALLPAPERS_ORIG_DIR / p_name).resolve()
                if p_src.parent == WALLPAPERS_ORIG_DIR.resolve() and p_src.is_file():
                    p_apply = str(p_src)
        if s_name and _is_safe_filename(s_name):
            s_name = s_name.strip()
            if _is_calendar_enabled(s, is_portrait=True):
                rendered = self.render_preview(s_name, is_portrait=True)
                if rendered:
                    s_apply = str(rendered)
            else:
                s_src = (WALLPAPERS_ORIG_DIR / s_name).resolve()
                if s_src.parent == WALLPAPERS_ORIG_DIR.resolve() and s_src.is_file():
                    s_apply = str(s_src)

        if not p_apply and not s_apply:
            return {"ok": False, "error": "Выбери хотя бы одни обои"}

        res = set_wallpapers_dual(p_apply, s_apply)
        if res.get("ok"):
            save_settings({"primary_wallpaper": p_name, "secondary_wallpaper": s_name})
            self._last_date = datetime.now().strftime("%Y-%m-%d")
            rendered_dir = WALLPAPERS_RENDERED_DIR.resolve()
            keep: set[Path] = set()
            for ap in (p_apply, s_apply):
                if ap:
                    cand = Path(ap).resolve()
                    if cand.parent == rendered_dir:
                        keep.add(cand)
            prune_rendered_cache(keep=keep)
        return res

    def pick_random_pair(self, category: str | None = None) -> tuple[str, str]:
        """Returns a random (primary_filename, secondary_filename) different from current when possible."""
        WALLPAPERS_ORIG_DIR.mkdir(parents=True, exist_ok=True)
        files = sorted(
            [f for f in WALLPAPERS_ORIG_DIR.iterdir() if f.is_file() and f.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp")],
            key=lambda x: x.name,
        )
        cat_filter = str(category or "").strip().lower()
        if cat_filter in ("all", "все"):
            cat_filter = ""

        all_landscapes: list[str] = []
        all_portraits: list[str] = []
        cat_landscapes: list[str] = []
        cat_portraits: list[str] = []
        for f in files:
            w, h = _get_image_size(f)
            if w <= 0 or h <= 0:
                continue
            is_land = w >= h
            if is_land:
                all_landscapes.append(f.name)
            else:
                all_portraits.append(f.name)
            if cat_filter:
                meta = WALLPAPER_META.get(_base_key(f.stem), {})
                if meta.get("cat", "Стиль").strip().lower() == cat_filter:
                    if is_land:
                        cat_landscapes.append(f.name)
                    else:
                        cat_portraits.append(f.name)

        all_valid = all_landscapes + all_portraits
        if not all_valid:
            return ("", "")

        if cat_filter and (cat_landscapes or cat_portraits):
            landscapes = cat_landscapes
            portraits = cat_portraits
            pool_all = landscapes + portraits
        else:
            landscapes = all_landscapes
            portraits = all_portraits
            pool_all = all_valid

        s = load_settings()
        cur_primary = str(s.get("primary_wallpaper") or "")
        cur_secondary = str(s.get("secondary_wallpaper") or "")

        land_pool = landscapes or pool_all
        port_pool = portraits or pool_all

        land_choices = [name for name in land_pool if name != cur_primary] or land_pool
        p_pick = random.choice(land_choices)

        port_choices = [name for name in port_pool if name != cur_secondary] or port_pool
        if not portraits and len(port_choices) > 1 and p_pick in port_choices:
            port_choices = [name for name in port_choices if name != p_pick]
        s_pick = random.choice(port_choices)
        return (p_pick, s_pick)

    def apply_current_schedule(self) -> dict[str, Any]:
        s = load_settings()
        rules = _normalize_rules(s.get("schedule_rules"), s.get("schedule"))
        active, nxt = get_active_and_next_rule(rules)
        if not active:
            return {"ok": False, "error": "Добавь хотя бы одно время в расписание"}
        res = self.apply(active.get("primary") or None, active.get("secondary") or None)
        res["rule"] = active
        res["next_rule"] = nxt
        res["period"] = f"{active['time']} · {active['label']}"
        if res.get("ok"):
            self._last_rule_key = f"{datetime.now().strftime('%Y-%m-%d')}|{active['time']}|{active['primary']}|{active['secondary']}"
        return res
