from __future__ import annotations

import copy
import json
import logging
import os
import shutil
import sys
import threading
import time
from datetime import datetime
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Any

APP_NAME = "Командный центр"
APP_VERSION = "1.1.0"
APP_REPO = "Lesha935/command-center"

IS_FROZEN = bool(getattr(sys, "frozen", False))
ROOT_DIR = Path(sys.executable).resolve().parent if IS_FROZEN else Path(__file__).resolve().parent
BACKEND_DIR = ROOT_DIR / "backend"
WEB_DIR = ROOT_DIR / "web"
DATA_DIR = ROOT_DIR / "data"
ASSETS_DIR = ROOT_DIR / "assets"
WALLPAPERS_DIR = ROOT_DIR / "wallpapers"
WALLPAPERS_ORIG_DIR = WALLPAPERS_DIR / "originals"
WALLPAPERS_RENDERED_DIR = WALLPAPERS_DIR / "rendered"
EXPORTS_DIR = ROOT_DIR / "exports"
DEFAULT_VAULT_DIR = ROOT_DIR / "vault"

SETTINGS_FILE = DATA_DIR / "settings.json"
APP_LOG_FILE = DATA_DIR / "app.log"
PEAKS_FILE = DATA_DIR / "peaks.json"
CLIPBOARD_FILE = DATA_DIR / "clipboard.json"
NOTES_FILE = DATA_DIR / "notes.json"
GAMES_FILE = DATA_DIR / "games.json"
TIMERS_FILE = DATA_DIR / "timers.json"

NO_WINDOW = 0x08000000 if os.name == "nt" else 0

_LOG_MAX_BYTES = 512 * 1024  # 512 KB per file
_LOG_BACKUP_COUNT = 2        # max ~1.5 MB total
_CORRUPT_KEEP_COUNT = 5

_settings_lock = threading.RLock()
_log_lock = threading.Lock()
_log_configured = False
_logger = logging.getLogger("command_center")

DEFAULT_SETTINGS: dict[str, Any] = {
    "theme": "oled",
    "vault_dir": str(DEFAULT_VAULT_DIR),
    "primary_wallpaper": "calm_cabin_snow_land.png",
    "secondary_wallpaper": "aurora_lake_port.png",
    "calendar_enabled": True,
    "calendar_enabled_primary": True,
    "calendar_enabled_secondary": True,
    "calendar_compact": False,
    "calendar_position": "custom",
    "calendar_position_secondary": "custom",
    "calendar_x": 0.84,
    "calendar_y": 0.22,
    "calendar_x_secondary": 0.50,
    "calendar_y_secondary": 0.16,
    "calendar_opacity": 0.78,
    "calendar_scale": 1.0,
    "calendar_highlight_ny": True,
    "calendar_style": "glass",
    "auto_switch_enabled": False,
    "schedule_rules": [
        {"id": "r1", "time": "10:00", "label": "Утро у озера", "primary": "calm_cabin_snow_land.png", "secondary": "pin_stars_p1_port.png"},
        {"id": "r2", "time": "14:00", "label": "Горные ели", "primary": "calm_mist_woods_land.png", "secondary": "pin_forest_p1_port.png"},
        {"id": "r3", "time": "18:00", "label": "Северное сияние", "primary": "aurora_lake_land.png", "secondary": "aurora_lake_port.png"},
        {"id": "r4", "time": "21:00", "label": "Трасса в тумане", "primary": "pin_snow_street_land.png", "secondary": "pin_snow_p2_port.png"},
        {"id": "r5", "time": "23:00", "label": "Тихая деревня", "primary": "cozy_town_land.png", "secondary": "calm_moon_p1_port.png"},
    ],
    "schedule": {
        "morning": {"start": "06:00", "primary": "calm_cabin_snow_land.png", "secondary": "pin_stars_p1_port.png"},
        "day": {"start": "11:00", "primary": "calm_mist_woods_land.png", "secondary": "pin_forest_p1_port.png"},
        "evening": {"start": "17:00", "primary": "aurora_lake_land.png", "secondary": "aurora_lake_port.png"},
        "night": {"start": "21:30", "primary": "cozy_town_land.png", "secondary": "calm_moon_p1_port.png"},
    },
    "live_wallpaper": {
        "enabled": False,
        "mode": "movie",
        "pixel_scene": "cabin_lake",
        "start_sec": 0,
        "effect": "snow_neon",
        "intensity": 0.8,
        "show_clock": True,
        "show_calendar": True,
        "pause_fullscreen": True,
        "target_monitors": "both",
        "meteor_interval_sec": 9.5,
        "snow_intensity": 1.0,
        "target_fps": 24,
        "preset": "chill",
    },
    "gpu_temp_alert": 80,
    "alerts_enabled": True,
    "app_snow_enabled": True,
    "clipboard_capture": True,
    "minimize_to_tray": True,
    "backup_keep_count": 10,
}


def get_logger() -> logging.Logger:
    return _logger


def setup_logging(log_file: Path | None = None) -> logging.Logger:
    """Configures bounded rotating file logging once per process."""
    global _log_configured
    with _log_lock:
        if _log_configured and log_file is None:
            return _logger
        target = Path(log_file) if log_file is not None else APP_LOG_FILE
        try:
            target.parent.mkdir(parents=True, exist_ok=True)
            for existing in list(_logger.handlers):
                if isinstance(existing, RotatingFileHandler) and Path(existing.baseFilename) == target.resolve():
                    _log_configured = True
                    return _logger
            handler = RotatingFileHandler(
                target,
                maxBytes=_LOG_MAX_BYTES,
                backupCount=_LOG_BACKUP_COUNT,
                encoding="utf-8",
                delay=True,
            )
            handler.setFormatter(
                logging.Formatter("%(asctime)s [%(levelname)s] [%(threadName)s] %(message)s", "%Y-%m-%d %H:%M:%S")
            )
            _logger.setLevel(logging.INFO)
            _logger.propagate = False
            _logger.addHandler(handler)
            _log_configured = True
        except Exception:
            pass
    return _logger


def ensure_dirs() -> None:
    for d in (
        DATA_DIR,
        ASSETS_DIR,
        WALLPAPERS_ORIG_DIR,
        WALLPAPERS_RENDERED_DIR,
        EXPORTS_DIR,
        DEFAULT_VAULT_DIR / "daily",
        DEFAULT_VAULT_DIR / "inbox",
        DEFAULT_VAULT_DIR / "notes",
        DEFAULT_VAULT_DIR / "templates",
        DEFAULT_VAULT_DIR / "backups",
    ):
        d.mkdir(parents=True, exist_ok=True)


def _deep_merge(base: dict[str, Any], override: dict[str, Any]) -> dict[str, Any]:
    out = copy.deepcopy(base)
    for k, v in override.items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = _deep_merge(out[k], v)
        else:
            out[k] = copy.deepcopy(v)
    return out


def _read_text_with_retry(path: Path) -> str:
    try:
        return path.read_text(encoding="utf-8-sig")
    except PermissionError:
        time.sleep(0.05)
        return path.read_text(encoding="utf-8-sig")


def _atomic_write_text(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.parent / f".{path.name}.{os.getpid()}.{threading.get_ident()}.tmp"
    try:
        with open(tmp, "w", encoding="utf-8", newline="\n") as f:
            f.write(text)
            f.flush()
            try:
                os.fsync(f.fileno())
            except OSError:
                pass
        try:
            os.replace(tmp, path)
        except PermissionError:
            # Windows AV/indexer can briefly lock the target during replacement.
            time.sleep(0.06)
            os.replace(tmp, path)
    except Exception:
        try:
            tmp.unlink(missing_ok=True)
        except OSError:
            pass
        raise


def _backup_corrupt_file(path: Path) -> Path | None:
    """Preserves a corrupted JSON file with timestamp and prunes old backups."""
    try:
        ts = datetime.now().strftime("%Y%m%d_%H%M%S")
        backup = path.parent / f"{path.stem}.corrupt.{ts}{path.suffix or '.json'}"
        idx = 1
        while backup.exists():
            backup = path.parent / f"{path.stem}.corrupt.{ts}_{idx}{path.suffix or '.json'}"
            idx += 1
        try:
            shutil.copy2(path, backup)
        except OSError:
            os.replace(path, backup)
        # Keep only the most recent corrupt backups so disk stays tidy.
        pattern = f"{path.stem}.corrupt.*{path.suffix or '.json'}"
        backups = sorted(
            path.parent.glob(pattern),
            key=lambda p: p.stat().st_mtime_ns if p.exists() else 0,
            reverse=True,
        )
        for stale in backups[_CORRUPT_KEEP_COUNT:]:
            try:
                stale.unlink(missing_ok=True)
            except OSError:
                pass
        return backup
    except Exception as exc:
        _logger.warning("Не удалось сохранить копию повреждённого %s: %s", path.name, exc)
        return None


def _sync_calendar_flags(merged: dict[str, Any], raw: dict[str, Any]) -> None:
    legacy_cal = raw.get("calendar_enabled", True)
    if "calendar_enabled_primary" not in raw or raw["calendar_enabled_primary"] is None:
        merged["calendar_enabled_primary"] = bool(legacy_cal)
    else:
        merged["calendar_enabled_primary"] = bool(merged["calendar_enabled_primary"])
    if "calendar_enabled_secondary" not in raw or raw["calendar_enabled_secondary"] is None:
        merged["calendar_enabled_secondary"] = bool(legacy_cal)
    else:
        merged["calendar_enabled_secondary"] = bool(merged["calendar_enabled_secondary"])
    merged["calendar_enabled"] = bool(merged["calendar_enabled_primary"]) or bool(merged["calendar_enabled_secondary"])


def load_settings() -> dict[str, Any]:
    ensure_dirs()
    with _settings_lock:
        if SETTINGS_FILE.exists():
            try:
                content = _read_text_with_retry(SETTINGS_FILE)
            except OSError as exc:
                _logger.warning("Временная ошибка чтения %s: %s", SETTINGS_FILE.name, exc)
                return copy.deepcopy(DEFAULT_SETTINGS)

            try:
                raw = json.loads(content)
                if not isinstance(raw, dict):
                    raise ValueError("settings root is not a JSON object")
                merged = _deep_merge(DEFAULT_SETTINGS, raw)
                _sync_calendar_flags(merged, raw)
                return merged
            except (json.JSONDecodeError, UnicodeDecodeError, ValueError) as exc:
                backup = _backup_corrupt_file(SETTINGS_FILE)
                _logger.error(
                    "Повреждён файл настроек %s (%s). Копия сохранена в: %s",
                    SETTINGS_FILE.name,
                    exc,
                    backup.name if backup else "не удалось",
                )

        data = copy.deepcopy(DEFAULT_SETTINGS)
        try:
            _atomic_write_text(SETTINGS_FILE, json.dumps(data, ensure_ascii=False, indent=2))
        except OSError as exc:
            _logger.error("Не удалось записать настройки %s: %s", SETTINGS_FILE.name, exc)
        return data


def save_settings(patch: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(patch, dict):
        return load_settings()
    with _settings_lock:
        current = load_settings()
        merged = _deep_merge(current, patch)
        has_legacy = "calendar_enabled" in patch
        has_primary = "calendar_enabled_primary" in patch and patch["calendar_enabled_primary"] is not None
        has_secondary = "calendar_enabled_secondary" in patch and patch["calendar_enabled_secondary"] is not None
        if has_legacy and not has_primary and not has_secondary:
            val = bool(patch["calendar_enabled"])
            merged["calendar_enabled_primary"] = val
            merged["calendar_enabled_secondary"] = val
            merged["calendar_enabled"] = val
        elif has_legacy or has_primary or has_secondary:
            merged["calendar_enabled_primary"] = bool(merged.get("calendar_enabled_primary", True))
            merged["calendar_enabled_secondary"] = bool(merged.get("calendar_enabled_secondary", True))
            merged["calendar_enabled"] = merged["calendar_enabled_primary"] or merged["calendar_enabled_secondary"]
        _atomic_write_text(SETTINGS_FILE, json.dumps(merged, ensure_ascii=False, indent=2))
        return merged


def get_vault_dir() -> Path:
    s = load_settings()
    raw_dir = s.get("vault_dir") or DEFAULT_VAULT_DIR
    try:
        p = Path(raw_dir)
        for sub in ("daily", "inbox", "notes", "templates", "backups"):
            (p / sub).mkdir(parents=True, exist_ok=True)
        return p
    except Exception as exc:
        _logger.warning("Не удалось открыть папку заметок %s (%s), возврат к стандартной", raw_dir, exc)
        for sub in ("daily", "inbox", "notes", "templates", "backups"):
            (DEFAULT_VAULT_DIR / sub).mkdir(parents=True, exist_ok=True)
        return DEFAULT_VAULT_DIR


def read_json(path: Path, default: Any) -> Any:
    if path.exists():
        try:
            return json.loads(_read_text_with_retry(path))
        except Exception:
            return default
    return default


def write_json(path: Path, data: Any) -> None:
    _atomic_write_text(path, json.dumps(data, ensure_ascii=False, indent=2))
