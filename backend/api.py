from __future__ import annotations

import errno
import json
import math
import mimetypes
import os
import platform
import re
import subprocess
import sys
import threading
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, quote, unquote, urlparse

try:
    import psutil
except Exception:
    psutil = None  # type: ignore[assignment]

import webview

from backend.launcher import LauncherService
from backend.media import MediaService
from backend.monitor import SystemMonitor
from backend.tools import ToolsService
from backend.vault import VaultService
from backend.wallpapers import WallpaperService, get_wallpaper_engine_status
from backend.win_utils import (
    copy_image_to_clipboard,
    copy_text_to_clipboard,
    get_monitors,
    is_autostart_enabled,
    open_path,
    reveal_in_explorer,
    set_autostart_enabled,
)
from config import (
    APP_NAME,
    APP_VERSION,
    DATA_DIR,
    DEFAULT_VAULT_DIR,
    EXPORTS_DIR,
    NO_WINDOW,
    ROOT_DIR,
    WALLPAPERS_DIR,
    WALLPAPERS_ORIG_DIR,
    WALLPAPERS_RENDERED_DIR,
    WEB_DIR,
    get_vault_dir,
    load_settings,
    save_settings,
)

MOVIES_DIR = WALLPAPERS_DIR / "movies"
MAIN_MOVIE_FILE = "main_night_snow_30m.mp4"
VERT_MOVIE_FILE = "vert_night_snow_30m.mp4"
LIVE_PID_FILE = DATA_DIR / "live_wallpaper.pid"
LIVE_STOP_FLAG = DATA_DIR / "live_stop.flag"
APP_LOG_FILE = DATA_DIR / "app.log"
_PIXEL_SCENE_ID_RE = re.compile(r"^[a-z0-9_]{1,64}$")
_MEDIA_TOKEN_RE = re.compile(r"^[0-9a-f]{32}$")
_RANGE_HDR_RE = re.compile(r"^bytes=(\d*)-(\d*)$")
_VALID_LIVE_PRESETS = ("chill", "gaming", "custom")


def _clamp_float(val: Any, lo: float, hi: float, ndigits: int) -> float | None:
    if isinstance(val, bool) or val is None:
        return None
    try:
        num = float(val)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(num):
        return None
    return round(max(lo, min(hi, num)), ndigits)


def _clamp_int(val: Any, lo: int, hi: int) -> int | None:
    if isinstance(val, bool) or val is None:
        return None
    try:
        num = float(val)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(num):
        return None
    return max(lo, min(hi, int(round(num))))


def _parse_bool(val: Any) -> bool | None:
    if isinstance(val, bool):
        return val
    if isinstance(val, (int, float)):
        if isinstance(val, float) and not math.isfinite(val):
            return None
        return bool(val)
    if isinstance(val, str):
        low = val.strip().lower()
        if low in ("true", "1", "yes", "on"):
            return True
        if low in ("false", "0", "no", "off"):
            return False
    return None


def _normalize_live_config(raw: Any) -> dict[str, Any]:
    cfg = raw if isinstance(raw, dict) else {}
    meteor = _clamp_float(cfg.get("meteor_interval_sec"), 3.0, 45.0, 1)
    snow = _clamp_float(cfg.get("snow_intensity"), 0.0, 1.5, 2)
    fps = _clamp_int(cfg.get("target_fps"), 15, 60)
    show_clock = _parse_bool(cfg.get("show_clock"))
    show_calendar = _parse_bool(cfg.get("show_calendar"))
    pause_fullscreen = _parse_bool(cfg.get("pause_fullscreen"))
    preset_raw = str(cfg.get("preset") or "").strip().lower()
    preset = preset_raw if preset_raw in _VALID_LIVE_PRESETS else "chill"
    return {
        "meteor_interval_sec": 9.5 if meteor is None else meteor,
        "snow_intensity": 1.0 if snow is None else snow,
        "target_fps": 24 if fps is None else fps,
        "show_clock": True if show_clock is None else show_clock,
        "show_calendar": True if show_calendar is None else show_calendar,
        "pause_fullscreen": True if pause_fullscreen is None else pause_fullscreen,
        "preset": preset,
    }

_MIME_TYPES: dict[str, str] = {
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".htm": "text/html; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".bmp": "image/bmp",
    ".ico": "image/x-icon",
    ".mp4": "video/mp4",
    ".m4v": "video/mp4",
    ".webm": "video/webm",
    ".mov": "video/quicktime",
    ".mkv": "video/x-matroska",
    ".avi": "video/x-msvideo",
    ".txt": "text/plain; charset=utf-8",
    ".md": "text/plain; charset=utf-8",
    ".log": "text/plain; charset=utf-8",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".ttf": "font/ttf",
}

_DISCONNECT_WINERRORS = {10053, 10054, 10058}
_DISCONNECT_ERRNOS = {errno.EPIPE, errno.ECONNRESET, errno.ECONNABORTED}


def _is_disconnect_error(exc: BaseException | None) -> bool:
    if exc is None:
        return False
    if isinstance(exc, (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, TimeoutError)):
        return True
    if isinstance(exc, OSError):
        if getattr(exc, "winerror", None) in _DISCONNECT_WINERRORS:
            return True
        if exc.errno in _DISCONNECT_ERRNOS:
            return True
    return False


def _guess_mime_type(fp: Path) -> str:
    ext = fp.suffix.lower()
    if ext in _MIME_TYPES:
        return _MIME_TYPES[ext]
    ctype, _ = mimetypes.guess_type(str(fp))
    return ctype or "application/octet-stream"


def _safe_direct_child(base_dir: Path, raw_name: str) -> Path | None:
    if not raw_name or "\x00" in raw_name:
        return None
    name = unquote(raw_name)
    if (
        not name
        or "\x00" in name
        or "/" in name
        or "\\" in name
        or ":" in name
        or name in (".", "..")
    ):
        return None
    try:
        base = base_dir.resolve()
        cand = (base / name).resolve()
        if cand.parent == base and cand.is_relative_to(base):
            return cand
    except Exception:
        return None
    return None


def _safe_nested_child(base_dir: Path, raw_rel: str) -> Path | None:
    if not raw_rel or "\x00" in raw_rel:
        return None
    rel = unquote(raw_rel)
    if not rel or "\x00" in rel or "\\" in rel or ":" in rel or rel.startswith("/"):
        return None
    parts = rel.split("/")
    if not parts or any(p in ("", ".", "..") for p in parts):
        return None
    try:
        base = base_dir.resolve()
        cand = (base / Path(*parts)).resolve()
        if cand != base and cand.is_relative_to(base):
            return cand
    except Exception:
        return None
    return None


def _is_valid_pixel_scene_id(scene_id: Any) -> bool:
    return bool(isinstance(scene_id, str) and _PIXEL_SCENE_ID_RE.fullmatch(scene_id))


def _read_pid_file(pid_file: Path) -> int | None:
    try:
        if not pid_file.is_file():
            return None
        raw = pid_file.read_text(encoding="utf-8").strip()
        if not raw:
            return None
        if raw.startswith("{"):
            data = json.loads(raw)
            val = data.get("pid") if isinstance(data, dict) else None
        else:
            val = int(raw)
        if isinstance(val, int) and val > 0:
            return val
    except Exception:
        return None
    return None


def _write_pid_file(pid_file: Path, pid: int) -> None:
    try:
        pid_file.parent.mkdir(parents=True, exist_ok=True)
        tmp = pid_file.with_suffix(pid_file.suffix + ".tmp")
        tmp.write_text(str(int(pid)), encoding="utf-8")
        tmp.replace(pid_file)
    except Exception:
        pass


def _remove_pid_file_if_matches(pid_file: Path, pid: int | None = None) -> None:
    try:
        if not pid_file.exists():
            return
        if pid is not None:
            cur = _read_pid_file(pid_file)
            if cur is not None and cur != pid:
                return
        pid_file.unlink(missing_ok=True)
    except Exception:
        pass


def _is_live_wallpaper_pid(pid: int) -> bool:
    """Verify PID belongs to a live wallpaper child (Python script or frozen exe) before signaling it."""
    if not isinstance(pid, int) or pid <= 0 or pid == os.getpid():
        return False
    if psutil is None:
        return False
    try:
        proc = psutil.Process(pid)
        if not proc.is_running() or proc.status() == psutil.STATUS_ZOMBIE:
            return False
        cmdline = proc.cmdline()
        if not cmdline:
            return False
        exe_name = ""
        try:
            exe_name = os.path.basename(proc.exe() or "").lower()
        except Exception:
            exe_name = os.path.basename(cmdline[0] or "").lower()
        if exe_name.startswith("python"):
            return any(os.path.basename(arg).lower() == "live_wallpaper.py" for arg in cmdline[1:])
        if "--live-wallpaper" in cmdline[1:] and (
            "commandcenter" in exe_name or exe_name == os.path.basename(sys.executable).lower()
        ):
            return True
        return False
    except Exception:
        return False


def _cache_control_for(route_kind: str, fp: Path) -> str:
    ext = fp.suffix.lower()
    if route_kind in ("media", "rendered", "export") or ext == ".json":
        return "no-store"
    if route_kind == "live" and ext == ".png":
        try:
            pixel_assets = (WEB_DIR / "live" / "pixel" / "assets").resolve()
            if fp.resolve().is_relative_to(pixel_assets):
                return "public, max-age=86400, immutable"
        except Exception:
            pass
    return "no-cache"


class _QuietThreadingHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True

    def handle_error(self, request: Any, client_address: Any) -> None:
        exc = sys.exc_info()[1]
        if _is_disconnect_error(exc):
            return
        super().handle_error(request, client_address)

MOVIE_CHAPTERS_LAND: list[dict[str, Any]] = [
    {"sec": 0,    "time": "00:00", "title": "Домик у озера",   "file": "calm_cabin_snow_land.png"},
    {"sec": 300,  "time": "05:00", "title": "Трасса в тумане", "file": "pin_snow_street_land.png"},
    {"sec": 600,  "time": "10:00", "title": "Тихая деревня",   "file": "cozy_town_land.png"},
    {"sec": 900,  "time": "15:00", "title": "Уютное окно",     "file": "cozy_window_land.png"},
    {"sec": 1200, "time": "20:00", "title": "Северное сияние", "file": "aurora_lake_land.png"},
    {"sec": 1500, "time": "25:00", "title": "Горные ели",      "file": "calm_mist_woods_land.png"},
]

MOVIE_CHAPTERS_PORT: list[dict[str, Any]] = [
    {"sec": 0,    "time": "00:00", "title": "Северное сияние",        "file": "aurora_lake_port.png"},
    {"sec": 300,  "time": "05:00", "title": "Туманный лес",           "file": "pin_forest_p1_port.png"},
    {"sec": 600,  "time": "10:00", "title": "Гора и месяц",           "file": "pin_stars_p1_port.png"},
    {"sec": 900,  "time": "15:00", "title": "Луна в чёрном небе",     "file": "calm_moon_p1_port.png"},
    {"sec": 1200, "time": "20:00", "title": "Зимняя дорога · Сияние", "file": "pin_snow_p2_port.png"},
    {"sec": 1500, "time": "25:00", "title": "Огни ночного города",    "file": "neon_city_port.png"},
]


class LocalMediaServer:
    """Lightweight localhost server supporting HTTP Range requests for smooth video scrubbing."""

    def __init__(self) -> None:
        self._tokens: dict[str, Path] = {}
        self._lock = threading.RLock()
        self.port = 0
        self._server: _QuietThreadingHTTPServer | None = None
        self._thread: threading.Thread | None = None

    def register_file(self, path: str | Path) -> str:
        p = Path(path).resolve()
        token = uuid.uuid4().hex
        with self._lock:
            # Keep registry bounded
            if len(self._tokens) > 200:
                oldest = list(self._tokens.keys())[:50]
                for k in oldest:
                    self._tokens.pop(k, None)
            self._tokens[token] = p
        return f"http://127.0.0.1:{self.port}/media?token={token}"

    def wallpaper_url(self, filename: str, rendered: bool = False) -> str:
        folder = "rendered" if rendered else "orig"
        return f"http://127.0.0.1:{self.port}/wp/{folder}/{quote(str(filename), safe='')}"

    def start(self) -> int:
        with self._lock:
            if self._server is not None and self.port > 0:
                return self.port

        owner = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, format: str, *args: Any) -> None:
                return

            def _resolve_request_target(self) -> tuple[Path | None, str]:
                if "\x00" in self.path:
                    return None, ""
                parsed = urlparse(self.path)
                req_path = parsed.path

                if req_path == "/media":
                    if "\x00" in parsed.query:
                        return None, "media"
                    tok = parse_qs(parsed.query).get("token", [""])[0]
                    if not _MEDIA_TOKEN_RE.fullmatch(tok):
                        return None, "media"
                    with owner._lock:
                        target = owner._tokens.get(tok)
                    return target, "media"
                if req_path.startswith("/wp/orig/"):
                    return _safe_direct_child(WALLPAPERS_ORIG_DIR, req_path[len("/wp/orig/"):]), "orig"
                if req_path.startswith("/wp/rendered/"):
                    return _safe_direct_child(WALLPAPERS_RENDERED_DIR, req_path[len("/wp/rendered/"):]), "rendered"
                if req_path.startswith("/wp/thumb/"):
                    return _safe_direct_child(WALLPAPERS_DIR / "thumbs", req_path[len("/wp/thumb/"):]), "thumb"
                if req_path.startswith("/export/"):
                    return _safe_direct_child(EXPORTS_DIR, req_path[len("/export/"):]), "export"
                if req_path.startswith("/live/"):
                    return _safe_nested_child(WEB_DIR / "live", req_path[len("/live/"):]), "live"
                if req_path.startswith("/movie/"):
                    return _safe_direct_child(MOVIES_DIR, req_path[len("/movie/"):]), "movie"
                return None, ""

            def _send_404(self, head_only: bool = False) -> None:
                try:
                    self.send_response(404)
                    self.send_header("Cache-Control", "no-store")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                except OSError as exc:
                    if not _is_disconnect_error(exc):
                        raise

            def _handle_request(self, head_only: bool) -> None:
                try:
                    target, route_kind = self._resolve_request_target()
                    if not target or not target.exists() or not target.is_file():
                        self._send_404(head_only=head_only)
                        return
                    self._serve_file_range(target, route_kind=route_kind, head_only=head_only)
                except OSError as exc:
                    if not _is_disconnect_error(exc):
                        raise

            def do_GET(self) -> None:
                self._handle_request(head_only=False)

            def do_HEAD(self) -> None:
                self._handle_request(head_only=True)

            def _serve_file_range(self, fp: Path, route_kind: str = "", head_only: bool = False) -> None:
                try:
                    st = fp.stat()
                except OSError:
                    self._send_404(head_only=head_only)
                    return

                file_size = st.st_size
                ctype = _guess_mime_type(fp)
                cache_control = _cache_control_for(route_kind, fp)
                etag = f'"{st.st_mtime_ns:x}-{file_size:x}"'
                last_mod = self.date_time_string(st.st_mtime)
                range_hdr = self.headers.get("Range")

                if not range_hdr and cache_control != "no-store":
                    inm = self.headers.get("If-None-Match", "")
                    if inm and etag in [t.strip() for t in inm.split(",")]:
                        self.send_response(304)
                        self.send_header("ETag", etag)
                        self.send_header("Cache-Control", cache_control)
                        self.send_header("Last-Modified", last_mod)
                        self.end_headers()
                        return

                start, end = 0, file_size - 1
                status = 200
                if range_hdr:
                    m = _RANGE_HDR_RE.fullmatch(range_hdr.strip())
                    if m:
                        g1, g2 = m.group(1), m.group(2)
                        if g1 or g2:
                            if file_size == 0:
                                self.send_response(416)
                                self.send_header("Accept-Ranges", "bytes")
                                self.send_header("Content-Range", "bytes */0")
                                self.send_header("Cache-Control", "no-store")
                                self.send_header("Content-Length", "0")
                                self.end_headers()
                                return
                            if g1:
                                start = int(g1)
                                end = min(int(g2), file_size - 1) if g2 else file_size - 1
                            else:
                                suffix = int(g2)
                                start = max(0, file_size - suffix)
                                end = file_size - 1
                            if start >= file_size or start > end:
                                self.send_response(416)
                                self.send_header("Accept-Ranges", "bytes")
                                self.send_header("Content-Range", f"bytes */{file_size}")
                                self.send_header("Cache-Control", "no-store")
                                self.send_header("Content-Length", "0")
                                self.end_headers()
                                return
                            status = 206

                length = max(0, end - start + 1)
                self.send_response(status)
                self.send_header("Content-Type", ctype)
                self.send_header("Accept-Ranges", "bytes")
                self.send_header("Cache-Control", cache_control)
                if cache_control != "no-store":
                    self.send_header("ETag", etag)
                    self.send_header("Last-Modified", last_mod)
                if status == 206:
                    self.send_header("Content-Range", f"bytes {start}-{end}/{file_size}")
                self.send_header("Content-Length", str(length))
                self.end_headers()

                if head_only or length == 0:
                    return

                try:
                    with open(fp, "rb") as f:
                        f.seek(start)
                        remaining = length
                        while remaining > 0:
                            chunk = f.read(min(262144, remaining))
                            if not chunk:
                                break
                            self.wfile.write(chunk)
                            remaining -= len(chunk)
                except OSError as exc:
                    if not _is_disconnect_error(exc):
                        raise

        server = _QuietThreadingHTTPServer(("127.0.0.1", 0), Handler)
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True, name="LocalMediaServer")
        with self._lock:
            self._server = server
            self._thread = thread
            self.port = port
        thread.start()
        return port

    def stop(self) -> None:
        with self._lock:
            server = self._server
            thread = self._thread
            self._server = None
            self._thread = None
            self.port = 0
        if server is None:
            return
        try:
            if thread is None or threading.current_thread() is not thread:
                server.shutdown()
        except Exception:
            pass
        try:
            server.server_close()
        except Exception:
            pass
        if thread is not None and threading.current_thread() is not thread:
            try:
                thread.join(timeout=1.5)
            except Exception:
                pass


class CommandCenterAPI:
    def __init__(self, media_server: LocalMediaServer) -> None:
        self._window: webview.Window | None = None
        self.media_server = media_server
        self.monitor = SystemMonitor()
        self.wallpapers = WallpaperService()
        self.media = MediaService()
        self.vault = VaultService()
        self.launcher = LauncherService()
        self.tools = ToolsService()
        self._live_proc: subprocess.Popen[Any] | None = None
        self._live_lock = threading.RLock()
        self._services_stopped = False
        self._pixel_manifest_cache: tuple[tuple[int, int], list[dict[str, Any]]] | None = None
        self._startup_snapshot: dict[str, tuple[int, int]] = self._capture_code_snapshot()

    def _capture_code_snapshot(self) -> dict[str, tuple[int, int]]:
        """Captures (mtime_ns, size) for core app code so update checks detect real on-disk edits."""
        snap: dict[str, tuple[int, int]] = {}
        root = ROOT_DIR.resolve()
        candidates: list[Path] = []
        for fn in ("main.py", "launch.pyw", "config.py", "live_wallpaper.py"):
            candidates.append(root / fn)
        backend_dir = root / "backend"
        if backend_dir.is_dir():
            candidates.extend(sorted(backend_dir.glob("*.py")))
        web_dir = root / "web"
        if web_dir.is_dir():
            for ext in ("*.html", "*.css", "*.js"):
                candidates.extend(sorted(web_dir.glob(ext)))
            mods_dir = web_dir / "modules"
            if mods_dir.is_dir():
                candidates.extend(sorted(mods_dir.glob("*.js")))
            live_dir = web_dir / "live"
            if live_dir.is_dir():
                candidates.extend(sorted(live_dir.glob("*.html")))
                px_dir = live_dir / "pixel"
                if px_dir.is_dir():
                    mfile = px_dir / "manifest.json"
                    if mfile.is_file():
                        candidates.append(mfile)
                    sc_dir = px_dir / "scenes"
                    if sc_dir.is_dir():
                        candidates.extend(sorted(sc_dir.glob("*.js")))
        for p in candidates:
            try:
                if p.is_file():
                    st = p.stat()
                    rel = str(p.relative_to(root)).replace("\\", "/")
                    snap[rel] = (int(st.st_mtime_ns), int(st.st_size))
            except OSError:
                continue
        return snap

    def _check_git_remote(self) -> tuple[bool, int, str]:
        """Returns (remote_configured, behind_count, note) without modifying the repo."""
        git_dir = ROOT_DIR / ".git"
        if not git_dir.exists():
            return False, 0, ""
        try:
            rem = subprocess.run(
                ["git", "-C", str(ROOT_DIR), "remote"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=6,
                creationflags=NO_WINDOW,
            )
            remotes = [x.strip() for x in (rem.stdout or "").splitlines() if x.strip()]
            if rem.returncode != 0 or not remotes:
                return False, 0, ""
            subprocess.run(
                ["git", "-C", str(ROOT_DIR), "fetch", "--quiet"],
                capture_output=True,
                timeout=12,
                creationflags=NO_WINDOW,
            )
            cnt = subprocess.run(
                ["git", "-C", str(ROOT_DIR), "rev-list", "--count", "HEAD..@{u}"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=6,
                creationflags=NO_WINDOW,
            )
            if cnt.returncode == 0 and (cnt.stdout or "").strip().isdigit():
                return True, int(cnt.stdout.strip()), ""
            return True, 0, "Не удалось сравнить ветку с удалённым репозиторием"
        except Exception:
            return False, 0, ""

    def bind_window(self, window: webview.Window) -> None:
        self._window = window

    def start_services(self) -> None:
        with self._live_lock:
            self._services_stopped = False
        self.monitor.start()
        self.wallpapers.start_scheduler()
        self.tools.start_clipboard_watcher()
        # Restore live wallpaper if user left it enabled; otherwise clean up any orphaned PID
        if load_settings().get("live_wallpaper", {}).get("enabled"):
            self.set_live_wallpaper(True)
        elif LIVE_PID_FILE.exists():
            self._stop_live_process(graceful_wait=1.0)

    def _get_live_pid(self) -> int | None:
        with self._live_lock:
            if self._live_proc is not None and self._live_proc.poll() is None:
                return int(self._live_proc.pid)
        pid = _read_pid_file(LIVE_PID_FILE)
        if pid is not None and _is_live_wallpaper_pid(pid):
            return pid
        return None

    def _stop_live_process(self, graceful_wait: float = 0.0) -> None:
        try:
            LIVE_STOP_FLAG.parent.mkdir(parents=True, exist_ok=True)
            LIVE_STOP_FLAG.write_text("stop", encoding="utf-8")
        except Exception:
            pass

        with self._live_lock:
            proc = self._live_proc
            self._live_proc = None
            file_pid = _read_pid_file(LIVE_PID_FILE)

        tracked_pid: int | None = None
        if proc is not None and proc.poll() is None:
            tracked_pid = int(proc.pid)
            if graceful_wait > 0:
                try:
                    proc.wait(timeout=graceful_wait)
                except Exception:
                    pass
            if proc.poll() is None:
                self._terminate_verified_live_pid(tracked_pid, proc=proc)

        if file_pid is not None and file_pid != tracked_pid and _is_live_wallpaper_pid(file_pid):
            if graceful_wait > 0 and psutil is not None:
                try:
                    p = psutil.Process(file_pid)
                    p.wait(timeout=graceful_wait)
                except Exception:
                    pass
            if _is_live_wallpaper_pid(file_pid):
                self._terminate_verified_live_pid(file_pid, proc=None)

        _remove_pid_file_if_matches(LIVE_PID_FILE, file_pid)
        if tracked_pid is not None:
            _remove_pid_file_if_matches(LIVE_PID_FILE, tracked_pid)

    def _terminate_verified_live_pid(self, pid: int, proc: subprocess.Popen[Any] | None = None) -> None:
        children: list[Any] = []
        if psutil is not None and _is_live_wallpaper_pid(pid):
            try:
                ps_proc = psutil.Process(pid)
                children = ps_proc.children(recursive=True)
            except Exception:
                ps_proc = None
        else:
            ps_proc = None

        if proc is not None:
            try:
                if proc.poll() is None:
                    proc.terminate()
                    proc.wait(timeout=3.0)
            except Exception:
                try:
                    if proc.poll() is None:
                        proc.kill()
                        proc.wait(timeout=1.0)
                except Exception:
                    pass
        elif ps_proc is not None and _is_live_wallpaper_pid(pid):
            try:
                ps_proc.terminate()
                ps_proc.wait(timeout=3.0)
            except Exception:
                try:
                    if _is_live_wallpaper_pid(pid):
                        ps_proc.kill()
                        ps_proc.wait(timeout=1.0)
                except Exception:
                    pass

        for ch in children:
            try:
                if ch.is_running():
                    ch.terminate()
            except Exception:
                pass

    def stop_services(self) -> None:
        with self._live_lock:
            already_stopped = self._services_stopped
            self._services_stopped = True
        if not already_stopped:
            self.monitor.stop()
            self.wallpapers.stop_scheduler()
            self.tools.stop_clipboard_watcher()
        self._stop_live_process(graceful_wait=3.0)
        self.media_server.stop()

    # --- App / Settings ---
    def get_init_state(self) -> dict[str, Any]:
        return {
            "app_name": APP_NAME,
            "version": APP_VERSION,
            "settings": load_settings(),
            "monitors": get_monitors(),
            "media_port": self.media_server.port,
            "has_nvenc": self.media.check_nvenc(),
            "vault_dir": str(get_vault_dir()),
            "exports_dir": str(EXPORTS_DIR),
            "autostart_enabled": is_autostart_enabled(),
        }

    def get_diagnostics(self) -> dict[str, Any]:
        """Read-only system health summary for Settings."""
        try:
            monitors_raw = get_monitors() or []
        except Exception:
            monitors_raw = []
        monitors = [
            {
                "index": int(m.get("index", i)),
                "width": int(m.get("width", 0)),
                "height": int(m.get("height", 0)),
                "primary": bool(m.get("primary", False)),
                "orientation": str(m.get("orientation", "")),
                "label": f"{int(m.get('width', 0))}×{int(m.get('height', 0))}",
            }
            for i, m in enumerate(monitors_raw)
        ]
        monitors_summary = " + ".join(m["label"] for m in monitors) if monitors else "—"

        try:
            has_nvenc = bool(self.media.check_nvenc())
        except Exception:
            has_nvenc = False

        try:
            autostart = bool(is_autostart_enabled())
        except Exception:
            autostart = False

        try:
            s = load_settings()
        except Exception:
            s = {}
        live_cfg = s.get("live_wallpaper") or {}
        raw_mode = str(live_cfg.get("mode") or "movie").strip().lower()
        live_mode = raw_mode if raw_mode in ("movie", "pixel", "hibit", "canvas") else "canvas"
        raw_scene = str(live_cfg.get("pixel_scene") or "").strip().lower()
        live_pixel_scene = raw_scene if _is_valid_pixel_scene_id(raw_scene) else ""
        live_pid = self._get_live_pid()
        live_running = live_pid is not None

        movies_info = self.wp_movies_info()
        scenes = self.wp_scenes_list()
        vault_dir_str = str(s.get("vault_dir") or DEFAULT_VAULT_DIR)

        log_size_bytes = 0
        try:
            if APP_LOG_FILE.is_file():
                log_size_bytes = int(APP_LOG_FILE.stat().st_size)
        except OSError:
            log_size_bytes = 0

        try:
            we_running = bool(get_wallpaper_engine_status().get("running", False))
        except Exception:
            we_running = False

        return {
            "ok": True,
            "app_name": APP_NAME,
            "version": APP_VERSION,
            "python_version": platform.python_version(),
            "monitors_count": len(monitors),
            "monitors": monitors,
            "monitors_summary": monitors_summary,
            "has_nvenc": has_nvenc,
            "live_running": live_running,
            "live_mode": live_mode,
            "live_pixel_scene": live_pixel_scene,
            "live_pid": live_pid,
            "movies_ready": bool(movies_info.get("main_exists") and movies_info.get("vert_exists")),
            "movies_main_ready": bool(movies_info.get("main_exists")),
            "movies_vert_ready": bool(movies_info.get("vert_exists")),
            "movies_size_mb": round(
                float(movies_info.get("main_size_mb", 0.0)) + float(movies_info.get("vert_size_mb", 0.0)),
                1,
            ),
            "pixel_scenes_total": len(scenes),
            "pixel_scenes_ready": sum(1 for sc in scenes if sc.get("ready")),
            "autostart_enabled": autostart,
            "vault_dir": vault_dir_str,
            "media_port": int(self.media_server.port),
            "log_file": str(APP_LOG_FILE),
            "log_size_bytes": log_size_bytes,
            "log_size_kb": round(log_size_bytes / 1024, 1),
            "we_running": we_running,
        }

    def check_app_updates(self) -> dict[str, Any]:
        """Honest update check: compares running code snapshot with files on disk (+ optional Git remote)."""
        from datetime import datetime

        now_str = datetime.now().strftime("%H:%M:%S")
        if getattr(sys, "frozen", False):
            from backend.updater import check_release_update

            return check_release_update(APP_VERSION)

        cur_snap = self._capture_code_snapshot()
        changed: list[str] = []
        all_keys = sorted(set(self._startup_snapshot.keys()) | set(cur_snap.keys()))
        for k in all_keys:
            if self._startup_snapshot.get(k) != cur_snap.get(k):
                changed.append(k)

        remote_ok, behind, remote_note = self._check_git_remote()
        has_update = bool(changed or behind > 0)

        if behind > 0 and changed:
            msg = f"Есть обновления в Git ({behind}) и локальные правки ({len(changed)} файл.)"
        elif behind > 0:
            msg = f"Доступны обновления в Git ({behind} коммит.) — нажми «Обновить»"
        elif changed:
            msg = f"На диске есть свежие правки ({len(changed)} файл.) — нажми «Обновить», чтобы подхватить"
        elif remote_ok:
            msg = remote_note or f"Всё актуально · v{APP_VERSION}"
        else:
            msg = f"Всё актуально · v{APP_VERSION} (проверено {len(cur_snap)} файл.)"

        return {
            "ok": True,
            "version": APP_VERSION,
            "up_to_date": not has_update,
            "has_update": has_update,
            "changed_count": len(changed),
            "changed_files": changed[:8],
            "remote_configured": remote_ok,
            "remote_behind": behind,
            "remote_note": remote_note,
            "checked_at": now_str,
            "checked_files": len(cur_snap),
            "message": msg,
        }

    def apply_app_update(self) -> dict[str, Any]:
        """In frozen .exe mode downloads & swaps the latest GitHub Release; in dev mode checks syntax & restarts."""
        import py_compile

        if getattr(sys, "frozen", False):
            from backend.updater import download_and_launch_updater

            upd_res = download_and_launch_updater(ROOT_DIR)
            if not upd_res.get("ok"):
                return upd_res

            def _graceful_exit_frozen() -> None:
                time.sleep(0.35)
                try:
                    self.stop_services()
                except Exception:
                    pass
                try:
                    if self._window is not None:
                        self._window.destroy()
                except Exception:
                    pass
                os._exit(0)

            threading.Thread(target=_graceful_exit_frozen, daemon=True).start()
            return upd_res

        pulled = False
        remote_ok, _behind, _note = self._check_git_remote()
        if remote_ok:
            try:
                st = subprocess.run(
                    ["git", "-C", str(ROOT_DIR), "status", "--porcelain"],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    timeout=8,
                    creationflags=NO_WINDOW,
                )
                if st.returncode == 0 and not (st.stdout or "").strip():
                    pl = subprocess.run(
                        ["git", "-C", str(ROOT_DIR), "pull", "--ff-only"],
                        capture_output=True,
                        text=True,
                        encoding="utf-8",
                        errors="replace",
                        timeout=30,
                        creationflags=NO_WINDOW,
                    )
                    if pl.returncode != 0:
                        return {"ok": False, "error": "Не удалось скачать обновление из Git"}
                    pulled = True
            except Exception as exc:
                return {"ok": False, "error": f"Ошибка Git-обновления: {exc}"}

        # Pre-flight syntax check so a broken edit never prevents relaunch
        py_files: list[Path] = [
            ROOT_DIR / "main.py",
            ROOT_DIR / "launch.pyw",
            ROOT_DIR / "config.py",
            ROOT_DIR / "live_wallpaper.py",
        ]
        backend_dir = ROOT_DIR / "backend"
        if backend_dir.is_dir():
            py_files.extend(sorted(backend_dir.glob("*.py")))
        for pf in py_files:
            if not pf.is_file():
                continue
            try:
                py_compile.compile(str(pf), doraise=True)
            except Exception as exc:
                return {"ok": False, "error": f"Ошибка в файле {pf.name} — перезапуск отменён: {exc}"}

        launch_script = ROOT_DIR / "launch.pyw"
        if not launch_script.is_file():
            return {"ok": False, "error": "Не найден файл launch.pyw"}

        python_exe = Path(sys.executable)
        pyw = python_exe.parent / "pythonw.exe"
        exe = str(pyw if pyw.exists() else python_exe)

        # Detached waiter restarts cleanly once mutex is released by graceful shutdown
        helper_code = (
            "import subprocess, sys, time; "
            "time.sleep(1.6); "
            f"subprocess.Popen([{exe!r}, {str(launch_script)!r}], cwd={str(ROOT_DIR)!r}, "
            f"creationflags={NO_WINDOW})"
        )
        try:
            subprocess.Popen(
                [exe, "-c", helper_code],
                cwd=str(ROOT_DIR),
                creationflags=NO_WINDOW,
                close_fds=True,
            )
        except Exception as exc:
            return {"ok": False, "error": f"Не удалось запустить перезапуск: {exc}"}

        def _graceful_exit() -> None:
            import time

            time.sleep(0.35)
            try:
                self.stop_services()
            except Exception:
                pass
            if self._window is not None:
                try:
                    self._window.destroy()
                except Exception:
                    pass

        threading.Thread(target=_graceful_exit, daemon=True).start()
        return {
            "ok": True,
            "restarting": True,
            "pulled": pulled,
            "message": "Обновление скачано — перезапускаю…" if pulled else "Файлы проверены — перезапускаю со свежей версией…",
        }

    def set_autostart(self, enabled: bool) -> dict[str, Any]:
        return set_autostart_enabled(bool(enabled), root_dir=ROOT_DIR)

    def update_settings(self, patch: dict[str, Any]) -> dict[str, Any]:
        patched = dict(patch) if isinstance(patch, dict) else {}
        has_primary = "calendar_enabled_primary" in patched
        has_secondary = "calendar_enabled_secondary" in patched
        if has_primary or has_secondary:
            cur = load_settings()
            legacy_raw = cur.get("calendar_enabled", True)
            legacy = True if legacy_raw is None else bool(legacy_raw)
            raw_p = patched["calendar_enabled_primary"] if has_primary else cur.get("calendar_enabled_primary")
            raw_s = patched["calendar_enabled_secondary"] if has_secondary else cur.get("calendar_enabled_secondary")
            primary = legacy if raw_p is None else bool(raw_p)
            secondary = legacy if raw_s is None else bool(raw_s)
            patched["calendar_enabled_primary"] = primary
            patched["calendar_enabled_secondary"] = secondary
            patched["calendar_enabled"] = bool(primary or secondary)
        elif "calendar_enabled" in patched and patched["calendar_enabled"] is not None:
            cal_val = bool(patched["calendar_enabled"])
            patched["calendar_enabled"] = cal_val
            patched["calendar_enabled_primary"] = cal_val
            patched["calendar_enabled_secondary"] = cal_val
        s = save_settings(patched)
        return {"ok": True, "settings": s}

    def open_folder(self, kind: str) -> dict[str, Any]:
        mapping = {
            "vault": get_vault_dir(),
            "exports": EXPORTS_DIR,
            "wallpapers": WALLPAPERS_ORIG_DIR,
            "root": ROOT_DIR,
        }
        target = mapping.get(kind)
        if target:
            return open_path(target)
        return open_path(kind)

    def reveal_file(self, path: str) -> dict[str, Any]:
        return reveal_in_explorer(path)

    # --- Monitor (Base + M2 + M3) ---
    def monitor_snapshot(self) -> dict[str, Any]:
        return self.monitor.get_snapshot()

    def monitor_reset_peaks(self) -> dict[str, Any]:
        fn = getattr(self.monitor, "reset_peaks", None)
        if callable(fn):
            return fn()
        return {"ok": False, "error": "Монитор не поддерживает сброс пиков"}

    def monitor_processes(self, sort_by: str = "memory", limit: int = 18, search: str = "") -> list[dict[str, Any]]:
        return self.monitor.get_top_processes(sort_by=sort_by, limit=limit, search=search)

    def monitor_kill(self, pid: int) -> dict[str, Any]:
        return self.monitor.kill_process(int(pid))

    # --- Wallpapers (Base + W1 + W3 + W4 + Standalone 30-Min Movies + Live Pixel Art) ---
    def _load_pixel_manifest(self, manifest_file: Path) -> list[dict[str, Any]]:
        try:
            st = manifest_file.stat()
            sig = (st.st_mtime_ns, st.st_size)
        except OSError:
            return []
        with self._live_lock:
            cached = self._pixel_manifest_cache
            if cached is not None and cached[0] == sig:
                return cached[1]
        try:
            raw = json.loads(manifest_file.read_text(encoding="utf-8"))
        except Exception:
            return []
        if not isinstance(raw, list):
            return []
        entries = [e for e in raw if isinstance(e, dict)]
        with self._live_lock:
            self._pixel_manifest_cache = (sig, entries)
        return entries

    def wp_scenes_list(self) -> list[dict[str, Any]]:
        pixel_dir = (WEB_DIR / "live" / "pixel").resolve()
        manifest_file = pixel_dir / "manifest.json"
        raw = self._load_pixel_manifest(manifest_file)
        if not raw:
            return []

        thumbs_dir = (WALLPAPERS_DIR / "thumbs").resolve()
        orig_dir = WALLPAPERS_ORIG_DIR.resolve()
        scenes_dir = (pixel_dir / "scenes").resolve()
        assets_dir = (pixel_dir / "assets").resolve()
        port = self.media_server.port
        try:
            s = load_settings()
        except Exception:
            s = {}
        live_cfg = s.get("live_wallpaper") or {}
        raw_mode = str(live_cfg.get("mode") or "movie").strip().lower()
        active_mode = raw_mode if raw_mode in ("movie", "pixel", "hibit", "canvas") else "canvas"
        active_scene = str(live_cfg.get("pixel_scene") or "").strip().lower()
        live_running = bool(self.is_live_wallpaper_running())

        def _thumb_for(filename: str) -> str:
            ocand = _safe_direct_child(orig_dir, filename)
            safe_name = ocand.name if ocand is not None else Path(str(filename or "")).name
            if not safe_name or "\x00" in safe_name or "/" in safe_name or "\\" in safe_name or ":" in safe_name:
                return ""
            stem = Path(safe_name).stem
            for ext in (".png", ".jpg"):
                tcand = _safe_direct_child(thumbs_dir, f"{stem}{ext}")
                if tcand is not None and tcand.is_file():
                    return f"http://127.0.0.1:{port}/wp/thumb/{quote(tcand.name, safe='')}"
            if ocand is not None and ocand.is_file():
                try:
                    from backend.wallpapers import ensure_thumb

                    t = ensure_thumb(ocand)
                    t_res = t.resolve()
                    if t_res.parent == thumbs_dir and t_res.is_file():
                        return f"http://127.0.0.1:{port}/wp/thumb/{quote(t_res.name, safe='')}"
                except Exception:
                    pass
                return f"http://127.0.0.1:{port}/wp/orig/{quote(ocand.name, safe='')}"
            return ""

        out: list[dict[str, Any]] = []
        for entry in raw:
            sid = str(entry.get("id") or "").strip().lower()
            if not _is_valid_pixel_scene_id(sid):
                continue
            land_file = str(entry.get("land_file") or f"pixel_{sid}_land.png")
            port_file = str(entry.get("port_file") or f"pixel_{sid}_port.png")
            js_cand = _safe_direct_child(scenes_dir, f"{sid}.js")
            js_ok = bool(js_cand is not None and js_cand.is_file())
            land_meta = (assets_dir / sid / "land" / "meta.json").resolve()
            port_meta = (assets_dir / sid / "port" / "meta.json").resolve()
            land_meta_ok = bool(land_meta.is_relative_to(assets_dir) and land_meta.is_file())
            port_meta_ok = bool(port_meta.is_relative_to(assets_dir) and port_meta.is_file())
            out.append(
                {
                    "id": sid,
                    "title": str(entry.get("title") or sid),
                    "subtitle": str(entry.get("subtitle") or ""),
                    "mood": str(entry.get("mood") or "Пиксель-арт"),
                    "cat": str(entry.get("cat") or "Пиксель-арт"),
                    "land_file": land_file,
                    "port_file": port_file,
                    "land_thumb_url": _thumb_for(land_file),
                    "port_thumb_url": _thumb_for(port_file),
                    "ready": bool(js_ok and land_meta_ok and port_meta_ok),
                    "js_exists": js_ok,
                    "land_meta_exists": land_meta_ok,
                    "port_meta_exists": port_meta_ok,
                    "land_preview_url": f"http://127.0.0.1:{port}/live/pixel_scene.html?scene={sid}&portrait=0&clock=0&cal=0&preview=1",
                    "port_preview_url": f"http://127.0.0.1:{port}/live/pixel_scene.html?scene={sid}&portrait=1&clock=0&cal=0&preview=1",
                    "active": bool(live_running and active_mode == "pixel" and active_scene == sid),
                }
            )
        return out

    def wp_movies_info(self) -> dict[str, Any]:
        movies_dir = MOVIES_DIR.resolve()
        thumbs_dir = (WALLPAPERS_DIR / "thumbs").resolve()
        orig_dir = WALLPAPERS_ORIG_DIR.resolve()
        main_path = _safe_direct_child(movies_dir, MAIN_MOVIE_FILE)
        vert_path = _safe_direct_child(movies_dir, VERT_MOVIE_FILE)
        main_exists = False
        vert_exists = False
        main_size_mb = 0.0
        vert_size_mb = 0.0
        try:
            if main_path is not None and main_path.is_file():
                main_exists = True
                main_size_mb = round(main_path.stat().st_size / (1024 * 1024), 1)
        except OSError:
            main_exists = False
            main_size_mb = 0.0
        try:
            if vert_path is not None and vert_path.is_file():
                vert_exists = True
                vert_size_mb = round(vert_path.stat().st_size / (1024 * 1024), 1)
        except OSError:
            vert_exists = False
            vert_size_mb = 0.0
        port = self.media_server.port

        def _enrich_chapters(chapters: list[dict[str, Any]]) -> list[dict[str, Any]]:
            out: list[dict[str, Any]] = []
            for ch in chapters:
                fname = str(ch.get("file") or "")
                stem = Path(fname).stem
                turl = ""
                tcand = _safe_direct_child(thumbs_dir, f"{stem}.jpg")
                if tcand is not None and tcand.is_file():
                    turl = f"http://127.0.0.1:{port}/wp/thumb/{quote(tcand.name, safe='')}"
                else:
                    ocand = _safe_direct_child(orig_dir, fname)
                    if ocand is not None and ocand.is_file():
                        turl = f"http://127.0.0.1:{port}/wp/orig/{quote(ocand.name, safe='')}"
                out.append({**ch, "thumb_url": turl})
            return out

        try:
            s = load_settings()
        except Exception:
            s = {}
        live_cfg = s.get("live_wallpaper") or {}
        try:
            active_start_sec = max(0, min(1799, int(live_cfg.get("start_sec", 0) or 0)))
        except (TypeError, ValueError):
            active_start_sec = 0
        raw_mode = str(live_cfg.get("mode") or "movie").strip().lower()
        active_mode = raw_mode if raw_mode in ("movie", "pixel", "hibit", "canvas") else "canvas"
        raw_scene = str(live_cfg.get("pixel_scene") or "").strip().lower()
        active_pixel_scene = raw_scene if _is_valid_pixel_scene_id(raw_scene) else ""
        try:
            we_running = bool(get_wallpaper_engine_status().get("running", False))
        except Exception:
            we_running = False

        return {
            "main_file": MAIN_MOVIE_FILE,
            "main_exists": main_exists,
            "main_size_mb": main_size_mb,
            "main_url": f"http://127.0.0.1:{port}/movie/{quote(MAIN_MOVIE_FILE, safe='')}",
            "vert_file": VERT_MOVIE_FILE,
            "vert_exists": vert_exists,
            "vert_size_mb": vert_size_mb,
            "vert_url": f"http://127.0.0.1:{port}/movie/{quote(VERT_MOVIE_FILE, safe='')}",
            "chapters_land": _enrich_chapters(MOVIE_CHAPTERS_LAND),
            "chapters_port": _enrich_chapters(MOVIE_CHAPTERS_PORT),
            "live_running": bool(self.is_live_wallpaper_running()),
            "active_mode": active_mode,
            "active_pixel_scene": active_pixel_scene,
            "active_start_sec": active_start_sec,
            "we_running": we_running,
        }

    def wp_list(self) -> dict[str, Any]:
        data = self.wallpapers.list_wallpapers()
        thumbs_dir = (WALLPAPERS_DIR / "thumbs").resolve()
        for item in data["items"]:
            item["url"] = self.media_server.wallpaper_url(item["filename"], rendered=False)
            tname = str(item.get("thumb_name") or "")
            if (
                tname
                and "\x00" not in tname
                and "/" not in tname
                and "\\" not in tname
                and ":" not in tname
                and tname not in (".", "..")
            ):
                tcand = (thumbs_dir / tname).resolve()
            else:
                tcand = None
            if tcand and tcand.parent == thumbs_dir and tcand.is_file():
                item["thumb_url"] = f"http://127.0.0.1:{self.media_server.port}/wp/thumb/{quote(tcand.name, safe='')}"
            else:
                item["thumb_url"] = item["url"]
        return data

    def wp_home_summary(self) -> dict[str, Any]:
        from backend.wallpapers import WALLPAPER_META, ensure_thumb, get_wallpaper_engine_status

        s = load_settings()
        root = WALLPAPERS_ORIG_DIR.resolve()
        exts = (".png", ".jpg", ".jpeg", ".webp")

        total_land = 0
        total_port = 0
        if root.is_dir():
            for f in root.iterdir():
                if not f.is_file() or f.suffix.lower() not in exts:
                    continue
                stem_l = f.stem.lower()
                if stem_l.endswith("_port"):
                    total_port += 1
                elif stem_l.endswith("_land"):
                    total_land += 1
                else:
                    try:
                        from PIL import Image

                        with Image.open(f) as im:
                            w, h = im.size
                        if w >= h:
                            total_land += 1
                        else:
                            total_port += 1
                    except Exception:
                        pass

        def _active_meta(name: str) -> tuple[str, str]:
            if not name:
                return "", ""
            fp = (root / name).resolve()
            exists = fp.parent == root and fp.is_file()
            stem = Path(name).stem
            base_key = stem.replace("_land", "").replace("_port", "")
            meta = WALLPAPER_META.get(base_key, {})
            title = str(meta.get("title") or stem.replace("_", " ").title())
            if not exists:
                return title, ""
            thumb = ensure_thumb(fp)
            thumbs_dir = (WALLPAPERS_DIR / "thumbs").resolve()
            if thumb.resolve().parent == thumbs_dir and thumb.is_file():
                thumb_url = f"http://127.0.0.1:{self.media_server.port}/wp/thumb/{thumb.name}"
            else:
                thumb_url = self.media_server.wallpaper_url(fp.name, rendered=False)
            return title, thumb_url

        p_name = str(s.get("primary_wallpaper") or "")
        s_name = str(s.get("secondary_wallpaper") or "")
        p_title, p_thumb_url = _active_meta(p_name)
        s_title, s_thumb_url = _active_meta(s_name)

        cal_legacy_raw = s.get("calendar_enabled", True)
        cal_legacy = True if cal_legacy_raw is None else bool(cal_legacy_raw)
        raw_p = s.get("calendar_enabled_primary")
        raw_s = s.get("calendar_enabled_secondary")
        return {
            "primary_wallpaper": p_name,
            "secondary_wallpaper": s_name,
            "primary_title": p_title,
            "secondary_title": s_title,
            "primary_thumb_url": p_thumb_url,
            "secondary_thumb_url": s_thumb_url,
            "calendar_enabled_primary": cal_legacy if raw_p is None else bool(raw_p),
            "calendar_enabled_secondary": cal_legacy if raw_s is None else bool(raw_s),
            "calendar_compact": bool(s.get("calendar_compact", False)),
            "live_running": bool(self.is_live_wallpaper_running()),
            "live_config": _normalize_live_config(s.get("live_wallpaper")),
            "we_running": bool(get_wallpaper_engine_status().get("running", False)),
            "total_land": total_land,
            "total_port": total_port,
        }

    def wp_random_pair(self) -> dict[str, Any]:
        import random

        picker = getattr(self.wallpapers, "pick_random_pair", None)
        if callable(picker):
            picked = picker()
            if isinstance(picked, dict):
                primary = str(picked.get("primary") or "")
                secondary = str(picked.get("secondary") or "")
                res = dict(picked)
                res.update(
                    {
                        "ok": bool(picked.get("ok", bool(primary or secondary))),
                        "primary": primary,
                        "secondary": secondary,
                    }
                )
                return res
            if isinstance(picked, (tuple, list)) and len(picked) >= 2:
                primary = str(picked[0] or "")
                secondary = str(picked[1] or "")
                return {"ok": bool(primary or secondary), "primary": primary, "secondary": secondary}

        items = self.wallpapers.list_wallpapers().get("items", [])
        land = [it["filename"] for it in items if it.get("orientation") == "landscape"]
        port = [it["filename"] for it in items if it.get("orientation") == "portrait"]
        primary = random.choice(land) if land else ""
        secondary = random.choice(port) if port else ""
        if not primary and not secondary and items:
            primary = random.choice([it["filename"] for it in items])
        return {"ok": bool(primary or secondary), "primary": primary, "secondary": secondary}

    def wp_we_status(self) -> dict[str, Any]:
        from backend.wallpapers import get_wallpaper_engine_status
        return get_wallpaper_engine_status()

    def wp_we_control(self, action: str) -> dict[str, Any]:
        from backend.wallpapers import control_wallpaper_engine
        return control_wallpaper_engine(action)

    def wp_preview_rendered(self, filename: str, is_portrait: bool = False) -> dict[str, Any]:
        raw_name = str(filename or "")
        if (
            not raw_name
            or "\x00" in raw_name
            or "/" in raw_name
            or "\\" in raw_name
            or ":" in raw_name
            or raw_name in (".", "..")
        ):
            return {"ok": False, "error": "Файл не найден"}
        try:
            orig_root = WALLPAPERS_ORIG_DIR.resolve()
            src = (orig_root / raw_name).resolve()
        except Exception:
            return {"ok": False, "error": "Файл не найден"}
        if src.parent != orig_root or not src.is_file():
            return {"ok": False, "error": "Файл не найден"}
        is_port = bool(is_portrait)
        s = load_settings()
        cal_legacy_raw = s.get("calendar_enabled", True)
        cal_legacy = True if cal_legacy_raw is None else bool(cal_legacy_raw)
        cal_key = "calendar_enabled_secondary" if is_port else "calendar_enabled_primary"
        raw_cal = s.get(cal_key)
        cal_enabled = cal_legacy if raw_cal is None else bool(raw_cal)
        out = self.wallpapers.render_preview(raw_name, is_portrait=is_port) if cal_enabled else src
        if not out:
            return {"ok": False, "error": "Файл не найден"}
        url = self.media_server.register_file(out)
        return {"ok": True, "url": url, "path": str(out), "calendar_enabled": cal_enabled}

    def wp_apply(self, primary: str | None = None, secondary: str | None = None) -> dict[str, Any]:
        from backend.wallpapers import get_wallpaper_engine_status
        res = self.wallpapers.apply(primary, secondary)
        res["we_running"] = get_wallpaper_engine_status().get("running", False)
        return res

    def wp_apply_schedule(self) -> dict[str, Any]:
        return self.wallpapers.apply_current_schedule()

    def wp_save_schedule(self, enabled: bool, rules: list[dict[str, Any]]) -> dict[str, Any]:
        from backend.wallpapers import _normalize_rules, get_active_and_next_rule

        clean = _normalize_rules(rules)
        s = save_settings({"auto_switch_enabled": bool(enabled), "schedule_rules": clean})
        self.wallpapers._last_rule_key = None
        active, nxt = get_active_and_next_rule(clean)
        return {"ok": True, "settings": s, "schedule_rules": clean, "active_rule": active, "next_rule": nxt}

    def wp_import_dialog(self, orientation: str = "auto") -> dict[str, Any]:
        if not self._window:
            return {"ok": False, "error": "Окно не готово"}
        res = self._window.create_file_dialog(
            webview.OPEN_DIALOG,
            allow_multiple=False,
            file_types=("Картинки (*.png;*.jpg;*.jpeg;*.webp)", "Все файлы (*.*)"),
        )
        if not res:
            return {"ok": False, "cancelled": True}
        return self.wallpapers.import_wallpaper(res[0], orientation=orientation)

    def wp_delete(self, filename: str) -> dict[str, Any]:
        return self.wallpapers.delete_wallpaper(filename)

    def is_live_wallpaper_running(self) -> bool:
        return self._get_live_pid() is not None

    def set_live_wallpaper(self, enable: bool, options: dict[str, Any] | None = None) -> dict[str, Any]:
        patch_live: dict[str, Any] = {}
        if isinstance(options, dict):
            patch_live.update(options)
            if "mode" in patch_live:
                m = str(patch_live["mode"] or "canvas").strip().lower()
                patch_live["mode"] = m if m in ("movie", "pixel", "hibit", "canvas") else "canvas"
            if "pixel_scene" in patch_live:
                raw_sid = str(patch_live["pixel_scene"] or "").strip().lower()
                if not _is_valid_pixel_scene_id(raw_sid):
                    return {"ok": False, "error": "Недопустимый идентификатор пиксель-сцены"}
                patch_live["pixel_scene"] = raw_sid
        patch_live["enabled"] = bool(enable)
        save_settings({"live_wallpaper": patch_live})

        if not enable:
            self._stop_live_process(graceful_wait=0.5)
            return {"ok": True, "running": False}

        with self._live_lock:
            if self._services_stopped:
                return {"ok": False, "running": False}

            # Stop any tracked or orphaned live_wallpaper.py instance before starting fresh
            self._stop_live_process(graceful_wait=0.5)
            LIVE_STOP_FLAG.unlink(missing_ok=True)

            if getattr(sys, "frozen", False):
                cmd = [sys.executable, "--live-wallpaper", str(self.media_server.port)]
            else:
                script = ROOT_DIR / "live_wallpaper.py"
                python_exe = Path(sys.executable)
                # Prefer pythonw if available to avoid console flashes
                pyw = python_exe.parent / "pythonw.exe"
                exe = str(pyw if pyw.exists() else python_exe)
                cmd = [exe, str(script), str(self.media_server.port)]
            try:
                proc = subprocess.Popen(
                    cmd,
                    cwd=str(ROOT_DIR),
                    creationflags=NO_WINDOW,
                )
                self._live_proc = proc
                _write_pid_file(LIVE_PID_FILE, proc.pid)
                return {"ok": True, "running": True, "pid": proc.pid}
            except Exception as exc:
                self._live_proc = None
                return {"ok": False, "error": str(exc)}

    def update_live_config(self, options: dict[str, Any] | None = None) -> dict[str, Any]:
        """Updates live_wallpaper parameters in settings.json without restarting live_wallpaper.py."""
        patch: dict[str, Any] = {}
        if isinstance(options, dict):
            float_rules: dict[str, tuple[float, float, int]] = {
                "meteor_interval_sec": (3.0, 45.0, 1),
                "snow_intensity": (0.0, 1.5, 2),
                "intensity": (0.2, 1.5, 2),
            }
            for key, (lo, hi, ndigits) in float_rules.items():
                if key in options:
                    val = _clamp_float(options.get(key), lo, hi, ndigits)
                    if val is not None:
                        patch[key] = val

            if "target_fps" in options:
                fps = _clamp_int(options.get("target_fps"), 15, 60)
                if fps is not None:
                    patch["target_fps"] = fps

            for key in ("show_clock", "show_calendar", "pause_fullscreen"):
                if key in options:
                    bval = _parse_bool(options.get(key))
                    if bval is not None:
                        patch[key] = bval

            if "preset" in options:
                raw_preset = str(options.get("preset") or "").strip().lower()
                if raw_preset in _VALID_LIVE_PRESETS:
                    patch["preset"] = raw_preset

        if patch:
            saved = save_settings({"live_wallpaper": patch})
            live_cfg = saved.get("live_wallpaper", {}) if isinstance(saved, dict) else {}
        else:
            live_cfg = load_settings().get("live_wallpaper", {})

        return {
            "ok": True,
            "live_wallpaper": live_cfg,
            "running": bool(self.is_live_wallpaper_running()),
        }

    def apply_live_preset(self, preset: str) -> dict[str, Any]:
        """Applies 'gaming' (pause live wallpaper) or 'chill' (resume at 24 fps) preserving wallpaper choices."""
        norm = str(preset or "").strip().lower()
        if norm == "gaming":
            res = self.set_live_wallpaper(False, {"preset": "gaming"})
        elif norm == "chill":
            res = self.set_live_wallpaper(
                True,
                {
                    "preset": "chill",
                    "target_fps": 24,
                    "meteor_interval_sec": 9.5,
                    "snow_intensity": 1.0,
                    "pause_fullscreen": True,
                },
            )
        else:
            return {"ok": False, "error": f"Неизвестный пресет: {norm or '—'}"}

        out: dict[str, Any] = {
            "ok": bool(res.get("ok", False)),
            "preset": norm,
            "running": bool(res.get("running", self.is_live_wallpaper_running())),
            "live_wallpaper": load_settings().get("live_wallpaper", {}),
        }
        if "pid" in res:
            out["pid"] = res["pid"]
        if "error" in res:
            out["error"] = res["error"]
        return out

    def live_preview_url(self) -> str:
        s = load_settings()
        wp = str(s.get("primary_wallpaper") or "calm_cabin_snow_land.png")
        return f"http://127.0.0.1:{self.media_server.port}/wp/orig/{quote(wp, safe='')}"

    def set_live_movie(self, start_sec: int = 0) -> dict[str, Any]:
        try:
            sec = max(0, min(1799, int(start_sec)))
        except (TypeError, ValueError):
            sec = 0
        movies_dir = MOVIES_DIR.resolve()
        has_main = (movies_dir / MAIN_MOVIE_FILE).is_file()
        has_vert = (movies_dir / VERT_MOVIE_FILE).is_file()
        if not has_main and not has_vert:
            return {"ok": False, "error": "Файлы 30-минутных фильмов ещё не готовы в wallpapers/movies/"}
        res = self.set_live_wallpaper(
            True,
            {
                "mode": "movie",
                "start_sec": sec,
                "target_monitors": "both",
            },
        )
        res["start_sec"] = sec
        try:
            res["we_running"] = bool(get_wallpaper_engine_status().get("running", False))
        except Exception:
            res["we_running"] = False
        return res

    def set_live_pixel_scene(self, scene_id: str) -> dict[str, Any]:
        sid = str(scene_id or "").strip().lower()
        if not _is_valid_pixel_scene_id(sid):
            return {"ok": False, "error": "Недопустимый идентификатор пиксель-сцены"}
        pixel_dir = (WEB_DIR / "live" / "pixel").resolve()
        scenes_dir = (pixel_dir / "scenes").resolve()
        assets_dir = (pixel_dir / "assets").resolve()
        js_path = _safe_direct_child(scenes_dir, f"{sid}.js")
        land_meta = (assets_dir / sid / "land" / "meta.json").resolve()
        if (
            js_path is None
            or not js_path.is_file()
            or not land_meta.is_relative_to(assets_dir)
            or not land_meta.is_file()
        ):
            return {"ok": False, "error": f"Пиксель-сцена «{sid}» ещё не готова"}
        res = self.set_live_wallpaper(
            True,
            {
                "mode": "pixel",
                "pixel_scene": sid,
                "target_monitors": "both",
            },
        )
        res["scene_id"] = sid
        try:
            res["we_running"] = bool(get_wallpaper_engine_status().get("running", False))
        except Exception:
            res["we_running"] = False
        return res

    def set_live_hibit(self, primary_filename: str = "", secondary_filename: str = "") -> dict[str, Any]:
        p_name = str(primary_filename or "").strip()
        s_name = str(secondary_filename or "").strip()
        if not (WEB_DIR / "live" / "hibit_scene.html").is_file():
            return {"ok": False, "error": "Плеер hi-bit не найден"}
        root = WALLPAPERS_ORIG_DIR.resolve()
        if p_name:
            cand = _safe_direct_child(root, p_name)
            if cand is None or not cand.is_file():
                p_name = ""
        if s_name:
            cand = _safe_direct_child(root, s_name)
            if cand is None or not cand.is_file():
                s_name = ""
        cur = load_settings()
        if not p_name:
            p_name = str(cur.get("primary_wallpaper") or "hibit_foggy_highway_land.png")
        if not s_name:
            s_name = str(cur.get("secondary_wallpaper") or "hibit_foggy_highway_port.png")
        res = self.set_live_wallpaper(
            True,
            {
                "mode": "hibit",
                "hibit_primary": p_name,
                "hibit_secondary": s_name,
                "target_monitors": "both",
            },
        )
        res["primary"] = p_name
        res["secondary"] = s_name
        try:
            res["we_running"] = bool(get_wallpaper_engine_status().get("running", False))
        except Exception:
            res["we_running"] = False
        return res

    def set_live_scene(self, scene_id: str = "") -> dict[str, Any]:
        if scene_id:
            return self.set_live_pixel_scene(scene_id)
        return self.set_live_movie(0)

    # --- Media Editor (V1 + V2 + V3) ---
    def media_pick_file(self, mode: str = "any") -> dict[str, Any]:
        if not self._window:
            return {"ok": False, "error": "Окно не готово"}
        if mode == "video":
            ft = ("Видео (*.mp4;*.mkv;*.mov;*.avi;*.webm;*.m4v)", "Все файлы (*.*)")
        elif mode == "image":
            ft = ("Картинки (*.png;*.jpg;*.jpeg;*.webp;*.bmp)", "Все файлы (*.*)")
        else:
            ft = ("Видео и картинки (*.mp4;*.mkv;*.mov;*.avi;*.webm;*.png;*.jpg;*.jpeg;*.webp)", "Все файлы (*.*)")
        res = self._window.create_file_dialog(webview.OPEN_DIALOG, allow_multiple=False, file_types=ft)
        if not res:
            return {"ok": False, "cancelled": True}
        return self.media_probe(res[0])

    def media_probe(self, file_path: str) -> dict[str, Any]:
        info = self.media.probe(file_path)
        if info.get("ok"):
            info["preview_url"] = self.media_server.register_file(file_path)
        return info

    def media_trim(self, file_path: str, start_sec: float, end_sec: float) -> dict[str, Any]:
        res = self.media.trim_lossless(file_path, start_sec, end_sec)
        if res.get("ok"):
            res["preview_url"] = self.media_server.register_file(res["output_path"])
        return res

    def media_compress(self, file_path: str, target_mb: float = 10.0, max_height: int = 720, use_nvenc: bool = True) -> dict[str, Any]:
        res = self.media.compress_discord(file_path, target_mb, max_height, use_nvenc)
        if res.get("ok"):
            res["preview_url"] = self.media_server.register_file(res["output_path"])
        return res

    def media_image_meme(self, file_path: str, top_text: str, bottom_text: str, font_scale: float = 1.0, text_color: str = "#ffffff", copy_to_clip: bool = False) -> dict[str, Any]:
        res = self.media.create_image_meme(file_path, top_text, bottom_text, font_scale, text_color, copy_to_clip)
        if res.get("ok"):
            res["preview_url"] = self.media_server.register_file(res["output_path"])
        return res

    def media_video_meme(
        self,
        file_path: str,
        output_format: str = "gif",
        start_sec: float = 0.0,
        end_sec: float = 0.0,
        speed: float = 1.0,
        top_text: str = "",
        bottom_text: str = "",
        gif_width: int = 480,
        gif_fps: int = 15,
    ) -> dict[str, Any]:
        res = self.media.create_video_meme_or_gif(file_path, output_format, start_sec, end_sec, speed, top_text, bottom_text, gif_width, gif_fps)
        if res.get("ok"):
            res["preview_url"] = self.media_server.register_file(res["output_path"])
        return res

    def media_exports(self) -> list[dict[str, Any]]:
        rows = self.media.list_exports()
        for r in rows:
            r["url"] = self.media_server.register_file(r["path"])
        return rows

    def media_copy_image(self, path: str) -> dict[str, Any]:
        return copy_image_to_clipboard(path)

    def media_delete_export(self, path: str) -> dict[str, Any]:
        fn = getattr(self.media, "delete_export", None)
        if callable(fn):
            return fn(path)
        if not path:
            return {"ok": False, "error": "Файл не указан"}
        try:
            exports_root = EXPORTS_DIR.resolve()
            target = Path(path).resolve()
            if target.parent != exports_root or not target.is_file():
                return {"ok": False, "error": "Файл не найден в папке exports"}
            target.unlink()
            return {"ok": True, "path": str(target)}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    # --- Vault / Second Brain (B2 + B3) ---
    def vault_overview(self) -> dict[str, Any]:
        return self.vault.get_overview()

    def vault_get_daily(self, date_str: str | None = None) -> dict[str, Any]:
        return self.vault.get_daily(date_str)

    def vault_read_note(self, rel_path: str) -> dict[str, Any]:
        return self.vault.read_note(rel_path)

    def vault_save_note(self, rel_path: str, content: str) -> dict[str, Any]:
        return self.vault.save_note(rel_path, content)

    def vault_delete_note(self, rel_path: str) -> dict[str, Any]:
        return self.vault.delete_note(rel_path)

    def vault_add_inbox(self, text: str) -> dict[str, Any]:
        return self.vault.add_inbox(text)

    def vault_move_inbox(self, rel_path: str, category: str) -> dict[str, Any]:
        return self.vault.move_inbox_to_category(rel_path, category)

    def vault_create_from_template(self, template_name: str, title: str, category: str = "Разное") -> dict[str, Any]:
        return self.vault.create_from_template(template_name, title, category)

    def vault_search(self, query: str) -> list[dict[str, Any]]:
        return self.vault.search(query)

    def vault_add_card(self, title: str, column: str = "ideas", tag: str = "Проекты", priority: str = "normal", note: str = "") -> dict[str, Any]:
        return self.vault.add_kanban_card(title, column, tag, priority, note)

    def vault_move_card(self, card_id: str, target_column: str) -> dict[str, Any]:
        return self.vault.move_kanban_card(card_id, target_column)

    def vault_delete_card(self, card_id: str) -> dict[str, Any]:
        return self.vault.delete_kanban_card(card_id)

    def vault_edit_card(self, card_id: str, title: str, tag: str, priority: str, note: str = "") -> dict[str, Any]:
        fn = getattr(self.vault, "edit_kanban_card", None)
        if callable(fn):
            return fn(card_id, title, tag, priority, note)
        return {"ok": False, "error": "Метод edit_kanban_card ещё не подключён"}

    def vault_backup(self, git_commit: bool = False) -> dict[str, Any]:
        return self.vault.create_backup(git_commit=git_commit)

    def vault_choose_dir(self) -> dict[str, Any]:
        if not self._window:
            return {"ok": False, "error": "Окно не готово"}
        res = self._window.create_file_dialog(webview.FOLDER_DIALOG)
        if not res:
            return {"ok": False, "cancelled": True}
        new_dir = res[0]
        save_settings({"vault_dir": new_dir})
        self.vault._bootstrap()
        return {"ok": True, "vault_dir": new_dir}

    # --- Base Launcher & Quick Actions ---
    def launcher_list(self) -> list[dict[str, Any]]:
        return self.launcher.list_items()

    def launcher_rescan(self) -> list[dict[str, Any]]:
        return self.launcher.rescan()

    def launcher_add(self, name: str, target: str, category: str = "custom", icon: str = "🚀") -> dict[str, Any]:
        return self.launcher.add_item(name, target, category, icon)

    def launcher_pick_exe(self) -> dict[str, Any]:
        if not self._window:
            return {"ok": False}
        res = self._window.create_file_dialog(
            webview.OPEN_DIALOG,
            allow_multiple=False,
            file_types=("Программы (*.exe;*.bat;*.lnk)", "Все файлы (*.*)"),
        )
        if not res:
            return {"ok": False, "cancelled": True}
        return {"ok": True, "path": res[0], "name": Path(res[0]).stem}

    def launcher_delete(self, item_id: str) -> dict[str, Any]:
        return self.launcher.delete_item(item_id)

    def launcher_run(self, item_id: str) -> dict[str, Any]:
        return self.launcher.launch(item_id)

    def quick_action(self, action: str) -> dict[str, Any]:
        return self.launcher.quick_action(action)

    # --- Base Notes & Clipboard ---
    def notes_list(self) -> list[dict[str, Any]]:
        return self.tools.list_notes()

    def notes_save(self, note_id: str | None, title: str, text: str) -> dict[str, Any]:
        return self.tools.save_quick_note(note_id, title, text)

    def notes_delete(self, note_id: str) -> dict[str, Any]:
        return self.tools.delete_quick_note(note_id)

    def clipboard_list(self, search: str = "") -> list[dict[str, Any]]:
        return self.tools.list_clipboard(search)

    def clipboard_copy(self, item_id: str) -> dict[str, Any]:
        return self.tools.copy_clip_item(item_id)

    def clipboard_delete(self, item_id: str) -> dict[str, Any]:
        return self.tools.delete_clip_item(item_id)

    def clipboard_clear(self) -> dict[str, Any]:
        return self.tools.clear_clipboard_history()

    def copy_text(self, text: str) -> dict[str, Any]:
        return copy_text_to_clipboard(text)
