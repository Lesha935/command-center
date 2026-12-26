from __future__ import annotations

"""Standalone animated desktop wallpaper process for Windows 11.

Attaches a frameless WebView2 window behind desktop icons (WorkerW layer) on
one or both monitors, renders smooth New Year snow + neon aurora + subtle
minimalist clock & calendar, and automatically pauses when a fullscreen game
or video is active.
"""

import ctypes
import json
import os
import re
import sys
import threading
import time
from ctypes import wintypes
from pathlib import Path
from urllib.parse import quote, urlencode

if os.name == "nt":
    try:
        ctypes.windll.user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
    except Exception:
        pass

import webview

from backend.wallpapers import recommended_effect
from backend.win_utils import get_monitors, is_fullscreen_foreground
from config import APP_NAME, DATA_DIR, SETTINGS_FILE, WALLPAPERS_DIR, WALLPAPERS_ORIG_DIR, WEB_DIR, load_settings, setup_logging

_logger = setup_logging(DATA_DIR / "live_wallpaper.log")
user32 = ctypes.windll.user32 if os.name == "nt" else None
STOP_FLAG = DATA_DIR / "live_stop.flag"
PID_FILE = DATA_DIR / "live_wallpaper.pid"
IMAGE_EXTS = (".png", ".jpg", ".jpeg", ".webp")
MOVIES_DIR = WALLPAPERS_DIR / "movies"
MAIN_MOVIE_FILE = "main_night_snow_30m.mp4"
VERT_MOVIE_FILE = "vert_night_snow_30m.mp4"
_PIXEL_SCENE_ID_RE = re.compile(r"^[a-z0-9_]{1,64}$")
_VALID_MODES = ("movie", "pixel", "hibit", "canvas")


def _write_pid_file() -> None:
    try:
        PID_FILE.parent.mkdir(parents=True, exist_ok=True)
        tmp = PID_FILE.with_suffix(PID_FILE.suffix + ".tmp")
        tmp.write_text(str(os.getpid()), encoding="utf-8")
        tmp.replace(PID_FILE)
    except Exception:
        pass


def _remove_own_pid_file() -> None:
    try:
        if not PID_FILE.is_file():
            return
        if PID_FILE.read_text(encoding="utf-8").strip() == str(os.getpid()):
            PID_FILE.unlink(missing_ok=True)
    except Exception:
        pass


def _sanitize_pixel_scene(raw: object, default: str = "cabin_lake") -> str:
    sid = str(raw or "").strip().lower()
    return sid if _PIXEL_SCENE_ID_RE.fullmatch(sid) else default


def _sanitize_mode(raw: object, default: str = "canvas") -> str:
    mode = str(raw or default).strip().lower()
    return mode if mode in _VALID_MODES else default


class _POINT(ctypes.Structure):
    _fields_ = [("x", ctypes.c_long), ("y", ctypes.c_long)]


class _RECT(ctypes.Structure):
    _fields_ = [
        ("left", ctypes.c_long),
        ("top", ctypes.c_long),
        ("right", ctypes.c_long),
        ("bottom", ctypes.c_long),
    ]


class _MONITORINFOEXW(ctypes.Structure):
    _fields_ = [
        ("cbSize", wintypes.DWORD),
        ("rcMonitor", _RECT),
        ("rcWork", _RECT),
        ("dwFlags", wintypes.DWORD),
        ("szDevice", wintypes.WCHAR * 32),
    ]


if user32 is not None:
    user32.FindWindowW.argtypes = [wintypes.LPCWSTR, wintypes.LPCWSTR]
    user32.FindWindowW.restype = wintypes.HWND
    user32.FindWindowExW.argtypes = [wintypes.HWND, wintypes.HWND, wintypes.LPCWSTR, wintypes.LPCWSTR]
    user32.FindWindowExW.restype = wintypes.HWND
    user32.SendMessageTimeoutW.argtypes = [
        wintypes.HWND,
        wintypes.UINT,
        wintypes.WPARAM,
        wintypes.LPARAM,
        wintypes.UINT,
        wintypes.UINT,
        ctypes.POINTER(ctypes.c_size_t),
    ]
    user32.SendMessageTimeoutW.restype = ctypes.c_ssize_t
    user32.IsWindow.argtypes = [wintypes.HWND]
    user32.IsWindow.restype = wintypes.BOOL
    user32.GetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int]
    user32.GetWindowLongW.restype = wintypes.LONG
    user32.SetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int, wintypes.LONG]
    user32.SetWindowLongW.restype = wintypes.LONG
    user32.ScreenToClient.argtypes = [wintypes.HWND, ctypes.POINTER(_POINT)]
    user32.ScreenToClient.restype = wintypes.BOOL
    user32.GetWindowRect.argtypes = [wintypes.HWND, ctypes.POINTER(_RECT)]
    user32.GetWindowRect.restype = wintypes.BOOL
    user32.SetParent.argtypes = [wintypes.HWND, wintypes.HWND]
    user32.SetParent.restype = wintypes.HWND
    user32.SetWindowPos.argtypes = [
        wintypes.HWND,
        wintypes.HWND,
        ctypes.c_int,
        ctypes.c_int,
        ctypes.c_int,
        ctypes.c_int,
        wintypes.UINT,
    ]
    user32.SetWindowPos.restype = wintypes.BOOL
    user32.GetMonitorInfoW.argtypes = [wintypes.HMONITOR, ctypes.POINTER(_MONITORINFOEXW)]
    user32.GetMonitorInfoW.restype = wintypes.BOOL
    user32.GetForegroundWindow.argtypes = []
    user32.GetForegroundWindow.restype = wintypes.HWND
    user32.GetWindowTextLengthW.argtypes = [wintypes.HWND]
    user32.GetWindowTextLengthW.restype = ctypes.c_int
    user32.GetWindowTextW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
    user32.GetWindowTextW.restype = ctypes.c_int
    user32.GetClassNameW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
    user32.GetClassNameW.restype = ctypes.c_int
    user32.IsIconic.argtypes = [wintypes.HWND]
    user32.IsIconic.restype = wintypes.BOOL
    user32.IsWindowVisible.argtypes = [wintypes.HWND]
    user32.IsWindowVisible.restype = wintypes.BOOL
    user32.GetAncestor.argtypes = [wintypes.HWND, wintypes.UINT]
    user32.GetAncestor.restype = wintypes.HWND
    user32.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
    user32.ShowWindow.restype = wintypes.BOOL


def _get_foreground_title() -> str:
    if user32 is None:
        return ""
    try:
        hwnd = user32.GetForegroundWindow()
        if not hwnd:
            return ""
        length = user32.GetWindowTextLengthW(hwnd)
        if length <= 0:
            return ""
        buf = ctypes.create_unicode_buffer(length + 1)
        user32.GetWindowTextW(hwnd, buf, length + 1)
        return buf.value.strip()
    except Exception:
        return ""


def _is_other_fullscreen_foreground() -> bool:
    if _get_foreground_title() == APP_NAME:
        return False
    return is_fullscreen_foreground()


def _get_fullscreen_foreground_rect() -> tuple[int, int, int, int] | None:
    """Returns (left, top, right, bottom) if a non-desktop/non-app foreground window is fullscreen."""
    if user32 is None:
        return None
    try:
        hwnd = user32.GetForegroundWindow()
        if not hwnd or user32.IsIconic(hwnd):
            return None
        if _get_foreground_title() == APP_NAME:
            return None
        cls_buf = ctypes.create_unicode_buffer(128)
        user32.GetClassNameW(hwnd, cls_buf, 128)
        if cls_buf.value in ("Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd"):
            return None
        if not is_fullscreen_foreground():
            return None
        r = _RECT()
        if not user32.GetWindowRect(hwnd, ctypes.byref(r)):
            return None
        return (int(r.left), int(r.top), int(r.right), int(r.bottom))
    except Exception:
        return None


def _monitor_covered_by(fg_rect: tuple[int, int, int, int] | None, x: int, y: int, w: int, h: int) -> bool:
    if fg_rect is None:
        return False
    fl, ft, fr, fb = fg_rect
    return fl <= x and ft <= y and fr >= x + w and fb >= y + h


def _safe_float(value: object, default: float, lo: float, hi: float) -> float:
    try:
        num = float(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return default
    return max(lo, min(hi, num))


def _get_monitors_dpi_aware() -> list[dict]:
    """Returns physical-pixel monitor rects matching Per-Monitor V2 WorkerW coordinates."""
    if user32 is not None:
        mons: list[dict] = []

        @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HMONITOR, wintypes.HDC, ctypes.POINTER(_RECT), wintypes.LPARAM)
        def enum_mon_cb(hmon, _hdc, _lprc, _lparam):
            mi = _MONITORINFOEXW()
            mi.cbSize = ctypes.sizeof(mi)
            if user32.GetMonitorInfoW(hmon, ctypes.byref(mi)):
                r = mi.rcMonitor
                w = int(r.right - r.left)
                h = int(r.bottom - r.top)
                mons.append(
                    {
                        "index": len(mons),
                        "device": mi.szDevice,
                        "primary": bool(mi.dwFlags & 1),
                        "x": int(r.left),
                        "y": int(r.top),
                        "width": w,
                        "height": h,
                        "orientation": "landscape" if w >= h else "portrait",
                    }
                )
            return True

        try:
            user32.EnumDisplayMonitors(0, 0, enum_mon_cb, 0)
            if mons:
                mons.sort(key=lambda m: (not m["primary"], m["x"], m["y"]))
                for idx, m in enumerate(mons):
                    m["index"] = idx
                return mons
        except Exception:
            pass
    return get_monitors()


def _safe_int(value: object, default: int, lo: int, hi: int) -> int:
    try:
        num = int(float(value))  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return default
    return max(lo, min(hi, num))


def _get_settings_mtime_ns() -> int | None:
    try:
        return SETTINGS_FILE.stat().st_mtime_ns
    except OSError:
        return None


def _get_pause_fullscreen(settings: dict) -> bool:
    live_cfg = settings.get("live_wallpaper")
    if not isinstance(live_cfg, dict):
        return True
    raw = live_cfg.get("pause_fullscreen", True)
    return True if raw is None else bool(raw)


def _extract_live_params(settings: dict, is_port: bool) -> dict:
    live_cfg = settings.get("live_wallpaper")
    if not isinstance(live_cfg, dict):
        live_cfg = {}
    meteor_interval_sec = round(_safe_float(live_cfg.get("meteor_interval_sec", 9.5), 9.5, 3.0, 45.0), 4)
    snow_intensity = round(_safe_float(live_cfg.get("snow_intensity", 1.0), 1.0, 0.0, 1.5), 4)
    target_fps = _safe_int(live_cfg.get("target_fps", 24), 24, 15, 60)
    show_clock_raw = live_cfg.get("show_clock", True)
    show_clock = True if show_clock_raw is None else bool(show_clock_raw)
    live_show_cal_raw = live_cfg.get("show_calendar", True)
    live_show_cal = True if live_show_cal_raw is None else bool(live_show_cal_raw)
    cal_legacy_raw = settings.get("calendar_enabled", True)
    cal_legacy = True if cal_legacy_raw is None else bool(cal_legacy_raw)
    cal_key = "calendar_enabled_secondary" if is_port else "calendar_enabled_primary"
    raw_cal = settings.get(cal_key)
    mon_cal_enabled = cal_legacy if raw_cal is None else bool(raw_cal)
    show_cal = live_show_cal and mon_cal_enabled
    return {
        "meteor_interval_sec": meteor_interval_sec,
        "snow_intensity": snow_intensity,
        "target_fps": target_fps,
        "show_clock": show_clock,
        "show_cal": show_cal,
    }


def _build_live_config_payload(settings: dict, is_port: bool) -> str:
    return json.dumps(_extract_live_params(settings, is_port), sort_keys=True)


def _resolve_wallpaper_file(preferred: str | None, is_portrait: bool) -> str:
    """Returns an existing filename inside WALLPAPERS_ORIG_DIR, or '' if none are available."""
    try:
        root = WALLPAPERS_ORIG_DIR.resolve()
        if not root.is_dir():
            return ""
        fallback = "pin_stars_p1_port.png" if is_portrait else "calm_cabin_snow_land.png"
        for candidate in (preferred, fallback):
            if not candidate:
                continue
            name = Path(str(candidate)).name
            if not name:
                continue
            p = (root / name).resolve()
            if p.parent == root and p.is_file():
                return p.name
        orient_suffix = "_port" if is_portrait else "_land"
        files = sorted(f for f in root.iterdir() if f.is_file() and f.suffix.lower() in IMAGE_EXTS)
        for f in files:
            if f.stem.lower().endswith(orient_suffix):
                return f.name
        return files[0].name if files else ""
    except Exception:
        return ""


def _find_workerw() -> int | None:
    """Finds the desktop WorkerW layer behind SHELLDLL_DefView on Win10 & Win11 24H2/26200+."""
    if user32 is None:
        return None
    progman = user32.FindWindowW("Progman", None)
    if not progman:
        return None

    # Ask Progman to spawn the WorkerW behind desktop icons (compatible with Win10 & Win11)
    result = ctypes.c_size_t(0)
    user32.SendMessageTimeoutW(progman, 0x052C, 0x0000000D, 0x00000001, 0x0000, 1000, ctypes.byref(result))
    user32.SendMessageTimeoutW(progman, 0x052C, 0, 0, 0x0000, 1000, ctypes.byref(result))

    # Strategy 1 (Windows 11 24H2/26200+): WorkerW is a direct child of Progman below SHELLDLL_DefView
    def_view_child = user32.FindWindowExW(progman, 0, "SHELLDLL_DefView", None)
    if def_view_child:
        worker_child = user32.FindWindowExW(progman, def_view_child, "WorkerW", None)
        if worker_child and user32.IsWindow(worker_child):
            return int(worker_child)

    # Strategy 2 (Classic Win10 / earlier Win11): sibling WorkerW after top-level host holding SHELLDLL_DefView
    found_worker = ctypes.c_void_p(0)

    @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    def enum_cb(hwnd, _lparam):
        shell = user32.FindWindowExW(hwnd, 0, "SHELLDLL_DefView", None)
        if shell:
            nxt = user32.FindWindowExW(0, hwnd, "WorkerW", None)
            if nxt and user32.IsWindow(nxt):
                found_worker.value = nxt
                return False
        return True

    user32.EnumWindows(enum_cb, 0)
    return int(found_worker.value) if found_worker.value else None


def _map_to_workerw_coords(workerw: int, x: int, y: int) -> tuple[int, int]:
    """Maps virtual-screen physical coordinates into WorkerW client coordinates."""
    pt = _POINT(int(x), int(y))
    if user32 is not None and user32.ScreenToClient(workerw, ctypes.byref(pt)):
        return int(pt.x), int(pt.y)
    wr = _RECT()
    if user32 is not None and user32.GetWindowRect(workerw, ctypes.byref(wr)):
        return int(x - wr.left), int(y - wr.top)
    return int(x), int(y)


def _resolve_win_hwnd(win: object, title: str, timeout: float = 12.0) -> int:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            native = getattr(win, "native", None)
            if native is not None and hasattr(native, "Handle"):
                val = int(native.Handle.ToInt64())
                if val and user32 is not None and user32.IsWindow(val):
                    return val
        except Exception:
            pass
        if user32 is not None:
            found = int(user32.FindWindowW(None, title) or 0)
            if found and user32.IsWindow(found):
                return found
        time.sleep(0.1)
    return 0


def _attach_hwnd_to_desktop(hwnd: int, workerw: int | None, x: int, y: int, w: int, h: int, title: str) -> bool:
    if user32 is None or not hwnd or not user32.IsWindow(hwnd):
        _logger.warning("[%s] invalid hwnd=%s", title, hex(hwnd) if hwnd else 0)
        return False

    GWL_STYLE = -16
    GWL_EXSTYLE = -20
    GA_PARENT = 1
    WS_POPUP = 0x80000000
    WS_CHILD = 0x40000000
    WS_VISIBLE = 0x10000000
    WS_CLIPSIBLINGS = 0x04000000
    WS_CLIPCHILDREN = 0x02000000
    WS_OVERLAPPEDWINDOW = 0x00CF0000
    WS_EX_TOOLWINDOW = 0x00000080
    WS_EX_NOACTIVATE = 0x08000000
    WS_EX_TRANSPARENT = 0x00000020
    SWP_NOACTIVATE = 0x0010
    SWP_FRAMECHANGED = 0x0020
    SWP_SHOWWINDOW = 0x0040
    SW_SHOWNA = 8

    style = user32.GetWindowLongW(hwnd, GWL_STYLE)
    style &= ~(WS_OVERLAPPEDWINDOW | WS_POPUP | WS_CHILD)
    style |= WS_VISIBLE | WS_CLIPSIBLINGS | WS_CLIPCHILDREN | (WS_CHILD if workerw else WS_POPUP)
    user32.SetWindowLongW(hwnd, GWL_STYLE, style)

    ex_style = user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
    ex_style |= WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TRANSPARENT
    user32.SetWindowLongW(hwnd, GWL_EXSTYLE, ex_style)

    if workerw and user32.IsWindow(workerw):
        px, py = _map_to_workerw_coords(workerw, x, y)
        user32.SetParent(hwnd, workerw)
        user32.SetWindowPos(hwnd, 0, px, py, int(w), int(h), SWP_SHOWWINDOW | SWP_NOACTIVATE | SWP_FRAMECHANGED)
        user32.ShowWindow(hwnd, SW_SHOWNA)
        parent_now = int(user32.GetAncestor(hwnd, GA_PARENT) or 0)
        vis_now = bool(user32.IsWindowVisible(hwnd))
        ok = parent_now == int(workerw) and vis_now
        _logger.info(
            "[%s] attach hwnd=%s workerw=%s parent=%s vis=%s pos=(%d,%d,%dx%d) ok=%s",
            title, hex(hwnd), hex(workerw), hex(parent_now), vis_now, px, py, int(w), int(h), ok,
        )
        return ok
    HWND_BOTTOM = 1
    user32.SetWindowPos(hwnd, HWND_BOTTOM, int(x), int(y), int(w), int(h), SWP_SHOWWINDOW | SWP_NOACTIVATE | SWP_FRAMECHANGED)
    user32.ShowWindow(hwnd, SW_SHOWNA)
    _logger.warning("[%s] no WorkerW found; placed hwnd=%s at HWND_BOTTOM", title, hex(hwnd))
    return False


def _attach_to_desktop(title: str, x: int, y: int, w: int, h: int, win: object | None = None) -> tuple[int, int | None, bool]:
    if user32 is None:
        return 0, None, False
    hwnd = _resolve_win_hwnd(win, title, timeout=12.0)
    if not hwnd:
        _logger.error("[%s] window handle not found within timeout", title)
        return 0, None, False
    workerw = _find_workerw()
    ok = _attach_hwnd_to_desktop(hwnd, workerw, x, y, w, h, title)
    return hwnd, workerw, ok


def main() -> None:
    media_port = sys.argv[1].strip() if len(sys.argv) > 1 else "0"
    html_file = (WEB_DIR / "live" / "wallpaper.html").resolve()
    movie_html_exists = (WEB_DIR / "live" / "movie.html").is_file()
    pixel_html_exists = (WEB_DIR / "live" / "pixel_scene.html").is_file()
    hibit_html_exists = (WEB_DIR / "live" / "hibit_scene.html").is_file()
    if not html_file.is_file() and not movie_html_exists and not pixel_html_exists and not hibit_html_exists:
        print(f"[live_wallpaper] Missing template: {html_file}", file=sys.stderr)
        return

    initial_settings_mtime = _get_settings_mtime_ns()
    s = load_settings()
    live_cfg = s.get("live_wallpaper") or {}
    mode = _sanitize_mode(live_cfg.get("mode", "movie"), default="canvas")
    pixel_scene = _sanitize_pixel_scene(live_cfg.get("pixel_scene", "cabin_lake"), default="cabin_lake")
    start_sec = _safe_int(live_cfg.get("start_sec", 0), 0, 0, 1799)
    raw_effect = str(live_cfg.get("effect", "snow_neon") or "snow_neon").strip().lower()
    intensity = round(_safe_float(live_cfg.get("intensity", 0.8), 0.8, 0.2, 1.5), 4)
    pause_fs = _get_pause_fullscreen(s)
    target_mode = live_cfg.get("target_monitors", "both")

    cal_opacity = round(_safe_float(s.get("calendar_opacity", 0.78), 0.78, 0.0, 1.0), 4)
    cal_scale = round(_safe_float(s.get("calendar_scale", 1.0), 1.0, 0.65, 1.6), 4)
    cal_compact = "1" if s.get("calendar_compact", False) else "0"
    cal_style = str(s.get("calendar_style", "glass") or "glass").strip()

    monitors = _get_monitors_dpi_aware()
    if target_mode == "primary":
        monitors = [m for m in monitors if m.get("primary")] or monitors[:1]
    if not monitors:
        print("[live_wallpaper] No monitors detected", file=sys.stderr)
        return

    windows = []
    specs = []
    use_media = media_port.isdigit() and 0 < int(media_port) <= 65535

    movies_dir = MOVIES_DIR.resolve()
    pixel_scenes_dir = (WEB_DIR / "live" / "pixel" / "scenes").resolve()
    pixel_assets_dir = (WEB_DIR / "live" / "pixel" / "assets").resolve()
    pixel_js_path = (pixel_scenes_dir / f"{pixel_scene}.js").resolve()
    pixel_js_ok = pixel_js_path.parent == pixel_scenes_dir and pixel_js_path.is_file()

    for idx, m in enumerate(monitors):
        is_port = m["height"] > m["width"]
        preferred_wp = s.get("secondary_wallpaper" if is_port else "primary_wallpaper")
        wp = _resolve_wallpaper_file(preferred_wp, is_port)
        bg_url = f"http://127.0.0.1:{media_port}/wp/orig/{quote(wp, safe='')}" if (use_media and wp) else ""
        monitor_effect = recommended_effect(wp) if raw_effect == "auto" else raw_effect
        live_params = _extract_live_params(s, is_port)
        show_clock = "1" if live_params["show_clock"] else "0"
        show_cal = "1" if live_params["show_cal"] else "0"
        meteor_interval_sec = live_params["meteor_interval_sec"]
        snow_intensity = live_params["snow_intensity"]
        target_fps = live_params["target_fps"]
        initial_payload = json.dumps(live_params, sort_keys=True)
        cx = round(_safe_float(s.get("calendar_x_secondary" if is_port else "calendar_x"), 0.50 if is_port else 0.84, 0.0, 1.0), 4)
        cy = round(_safe_float(s.get("calendar_y_secondary" if is_port else "calendar_y"), 0.16 if is_port else 0.22, 0.0, 1.0), 4)

        movie_file = VERT_MOVIE_FILE if is_port else MAIN_MOVIE_FILE
        movie_path = (movies_dir / movie_file).resolve()
        has_movie = movie_path.parent == movies_dir and movie_path.is_file()
        orient_key = "port" if is_port else "land"
        pixel_meta_path = (pixel_assets_dir / pixel_scene / orient_key / "meta.json").resolve()
        pixel_meta_ok = pixel_meta_path.is_relative_to(pixel_assets_dir) and pixel_meta_path.is_file()

        if use_media and mode == "pixel" and pixel_html_exists and pixel_js_ok and pixel_meta_ok:
            base_url = f"http://127.0.0.1:{media_port}/live/pixel_scene.html"
            q = urlencode(
                {
                    "scene": pixel_scene,
                    "portrait": "1" if is_port else "0",
                    "t": 0,
                    "clock": show_clock,
                    "cal": show_cal,
                    "compact": cal_compact,
                    "style": cal_style,
                    "cx": cx,
                    "cy": cy,
                    "opacity": cal_opacity,
                    "scale": cal_scale,
                    "snow": snow_intensity,
                    "fps": target_fps,
                }
            )
            full_url = f"{base_url}?{q}"
        elif use_media and mode == "hibit" and hibit_html_exists:
            hibit_pref = live_cfg.get("hibit_secondary" if is_port else "hibit_primary") or preferred_wp
            hibit_wp = _resolve_wallpaper_file(hibit_pref, is_port)
            hibit_bg = f"http://127.0.0.1:{media_port}/wp/orig/{quote(hibit_wp, safe='')}" if hibit_wp else bg_url
            base_url = f"http://127.0.0.1:{media_port}/live/hibit_scene.html"
            q = urlencode(
                {
                    "bg": hibit_bg,
                    "portrait": "1" if is_port else "0",
                    "clock": show_clock,
                    "cal": show_cal,
                    "compact": cal_compact,
                    "style": cal_style,
                    "cx": cx,
                    "cy": cy,
                    "opacity": cal_opacity,
                    "scale": cal_scale,
                    "meteor": meteor_interval_sec,
                    "snow": snow_intensity,
                    "fps": target_fps,
                }
            )
            full_url = f"{base_url}?{q}"
        elif use_media and mode == "movie" and movie_html_exists and has_movie:
            base_url = f"http://127.0.0.1:{media_port}/live/movie.html"
            q = urlencode(
                {
                    "src": f"http://127.0.0.1:{media_port}/movie/{quote(movie_file, safe='')}",
                    "t": start_sec,
                    "clock": show_clock,
                    "cal": show_cal,
                    "portrait": "1" if is_port else "0",
                    "compact": cal_compact,
                    "style": cal_style,
                    "cx": cx,
                    "cy": cy,
                    "opacity": cal_opacity,
                    "scale": cal_scale,
                }
            )
            full_url = f"{base_url}?{q}"
        else:
            # Graceful fallback to wallpaper.html (HTTP avoids pywebview encoding '?' into '%3F')
            base_url = f"http://127.0.0.1:{media_port}/live/wallpaper.html" if use_media else html_file.as_uri()
            q = urlencode(
                {
                    "bg": bg_url,
                    "effect": monitor_effect,
                    "intensity": intensity,
                    "clock": show_clock,
                    "cal": show_cal,
                    "portrait": "1" if is_port else "0",
                    "opacity": cal_opacity,
                    "scale": cal_scale,
                    "compact": cal_compact,
                    "style": cal_style,
                    "cx": cx,
                    "cy": cy,
                    "snow": snow_intensity,
                    "fps": target_fps,
                }
            )
            full_url = f"{base_url}?{q}"

        title = f"CC_LiveWallpaper_{idx}"
        win = webview.create_window(
            title=title,
            url=full_url,
            x=m["x"],
            y=m["y"],
            width=m["width"],
            height=m["height"],
            frameless=True,
            background_color="#020308",
            on_top=False,
        )
        shown_ev = threading.Event()
        win.events.shown += lambda *_args, _ev=shown_ev: _ev.set()
        windows.append(win)
        specs.append((win, shown_ev, title, m["x"], m["y"], m["width"], m["height"], is_port, initial_payload))

    _logger.info("Starting live_wallpaper PID=%d mode=%s port=%s monitors=%d", os.getpid(), mode, media_port, len(specs))

    def watcher() -> None:
        attached: list[dict] = []
        for win, shown_ev, title, x, y, w, h, is_port, initial_payload in specs:
            shown_ev.wait(timeout=12.0)
            time.sleep(0.15)
            try:
                hwnd, workerw, ok = _attach_to_desktop(title, x, y, w, h, win=win)
                attached.append(
                    {
                        "win": win,
                        "title": title,
                        "hwnd": hwnd,
                        "workerw": workerw,
                        "x": x,
                        "y": y,
                        "w": w,
                        "h": h,
                        "ok": ok,
                        "paused": False,
                        "is_port": is_port,
                        "last_payload": initial_payload,
                        "desired_payload": initial_payload,
                        "apply_retries": 0,
                    }
                )
            except Exception as exc:
                _logger.exception("[%s] attach failed: %s", title, exc)
                attached.append(
                    {
                        "win": win,
                        "title": title,
                        "hwnd": 0,
                        "workerw": None,
                        "x": x,
                        "y": y,
                        "w": w,
                        "h": h,
                        "ok": False,
                        "paused": False,
                        "is_port": is_port,
                        "last_payload": initial_payload,
                        "desired_payload": initial_payload,
                        "apply_retries": 0,
                    }
                )

        GA_PARENT = 1
        health_tick = 0
        last_settings_mtime = initial_settings_mtime
        cur_pause_fs = pause_fs
        while True:
            try:
                if STOP_FLAG.exists():
                    _logger.info("Stop flag detected; closing %d live windows", len(windows))
                    for w in windows:
                        try:
                            w.destroy()
                        except Exception as exc:
                            _logger.debug("destroy err: %s", exc)
                    _remove_own_pid_file()
                    threading.Timer(2.5, lambda: os._exit(0)).start()
                    break
            except Exception:
                pass

            health_tick += 1
            if health_tick >= 5 and user32 is not None:
                health_tick = 0
                alive_count = 0
                current_ww = _find_workerw()
                for st in attached:
                    hwnd = st["hwnd"]
                    if not hwnd or not user32.IsWindow(hwnd):
                        new_hwnd = _resolve_win_hwnd(st["win"], st["title"], timeout=0.2)
                        if new_hwnd:
                            st["hwnd"] = new_hwnd
                            hwnd = new_hwnd
                        else:
                            continue
                    alive_count += 1
                    parent_now = int(user32.GetAncestor(hwnd, GA_PARENT) or 0)
                    vis_now = bool(user32.IsWindowVisible(hwnd))
                    if current_ww and (parent_now != int(current_ww) or not vis_now):
                        _logger.warning("[%s] detached (parent=%s, vis=%s); re-attaching to %s", st["title"], hex(parent_now), vis_now, hex(current_ww))
                        try:
                            st["ok"] = _attach_hwnd_to_desktop(hwnd, current_ww, st["x"], st["y"], st["w"], st["h"], st["title"])
                            st["workerw"] = current_ww
                        except Exception as exc:
                            _logger.warning("[%s] re-attach error: %s", st["title"], exc)
                if attached and alive_count == 0:
                    _logger.error("All live wallpaper HWNDs disappeared; exiting PID=%d to avoid zombie process", os.getpid())
                    _remove_own_pid_file()
                    os._exit(0)

            cur_mtime = _get_settings_mtime_ns()
            if cur_mtime is not None and cur_mtime != last_settings_mtime:
                try:
                    new_s = load_settings()
                    last_settings_mtime = cur_mtime
                    new_pause_fs = _get_pause_fullscreen(new_s)
                    if cur_pause_fs and not new_pause_fs:
                        for st in attached:
                            if st["paused"]:
                                st["paused"] = False
                                try:
                                    st["win"].evaluate_js("window.setPaused && window.setPaused(false)")
                                except Exception:
                                    pass
                    cur_pause_fs = new_pause_fs
                    for st in attached:
                        new_payload = _build_live_config_payload(new_s, st["is_port"])
                        if new_payload != st["desired_payload"]:
                            st["desired_payload"] = new_payload
                            st["apply_retries"] = 0
                except Exception as exc:
                    _logger.warning("live hot-reload error: %s", exc)

            for st in attached:
                if st["desired_payload"] != st["last_payload"] and st["apply_retries"] < 5:
                    payload = st["desired_payload"]
                    try:
                        st["win"].evaluate_js(f"window.applyLiveConfig && window.applyLiveConfig({payload})")
                        st["last_payload"] = payload
                        st["apply_retries"] = 0
                        _logger.info("[%s] applied live config: %s", st["title"], payload)
                    except Exception as exc:
                        st["apply_retries"] += 1
                        _logger.debug("[%s] applyLiveConfig retry %d/5 failed: %s", st["title"], st["apply_retries"], exc)

            if cur_pause_fs:
                try:
                    fg_rect = _get_fullscreen_foreground_rect()
                except Exception:
                    fg_rect = None
                for st in attached:
                    want_paused = _monitor_covered_by(fg_rect, st["x"], st["y"], st["w"], st["h"])
                    if want_paused != st["paused"]:
                        st["paused"] = want_paused
                        try:
                            st["win"].evaluate_js(f"window.setPaused && window.setPaused({str(want_paused).lower()})")
                        except Exception:
                            pass
            time.sleep(1.0)

    _write_pid_file()
    try:
        threading.Thread(target=watcher, daemon=True).start()
        webview.start(debug=False, gui="edgechromium")
    finally:
        _remove_own_pid_file()


if __name__ == "__main__":
    main()
