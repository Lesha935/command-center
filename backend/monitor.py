from __future__ import annotations

import math
import os
import shutil
import subprocess
import threading
import time
from collections import deque
from datetime import datetime
from pathlib import Path
from typing import Any

import psutil

from backend.win_utils import show_toast
from config import NO_WINDOW, PEAKS_FILE, load_settings, read_json

PROTECTED_PROCESS_REASONS: dict[str, str] = {
    # Kernel and memory management
    "idle": "Критичный процесс ядра Windows",
    "system": "Критичный процесс ядра Windows",
    "system idle process": "Критичный процесс ядра Windows",
    "registry": "Реестр Windows",
    "memory compression": "Сжатие памяти Windows",
    "secure system": "Защищённое ядро Windows",
    "ntoskrnl.exe": "Критичный процесс ядра Windows",
    # Session, logon, graphics subsystem and core services
    "smss.exe": "Критичный системный процесс Windows",
    "csrss.exe": "Критичный системный процесс Windows",
    "wininit.exe": "Критичный системный процесс Windows",
    "services.exe": "Диспетчер служб Windows",
    "lsass.exe": "Служба безопасности Windows",
    "lsaiso.exe": "Служба безопасности Windows",
    "winlogon.exe": "Подсистема входа Windows",
    "lsm.exe": "Менеджер сеансов Windows",
    "fontdrvhost.exe": "Драйвер шрифтов Windows",
    "dwm.exe": "Оконный менеджер рабочего стола",
    "svchost.exe": "Системная служба Windows",
    "wudfhost.exe": "Служба драйверов Windows",
    "dashost.exe": "Служба устройств Windows",
    "conhost.exe": "Системная консоль Windows",
    "spoolsv.exe": "Служба печати Windows",
    "wlanext.exe": "Сетевая служба Wi-Fi",
    "audiodg.exe": "Звуковая служба Windows",
    # Desktop shell
    "explorer.exe": "Рабочий стол и панель задач Windows",
    "sihost.exe": "Оболочка Windows",
    "shellexperiencehost.exe": "Оболочка Windows",
    "startmenuexperiencehost.exe": "Меню «Пуск» Windows",
    "searchhost.exe": "Поиск Windows",
    "shellhost.exe": "Оболочка Windows",
    "textinputhost.exe": "Панель ввода текста Windows",
    "taskhostw.exe": "Системные задачи Windows",
    "ctfmon.exe": "Раскладка клавиатуры Windows",
    "runtimebroker.exe": "Системный процесс оболочки Windows",
    "lockapp.exe": "Экран блокировки Windows",
    # Graphics drivers
    "nvdisplay.container.exe": "Драйвер видеокарты NVIDIA",
    "amdfendrsr.exe": "Драйвер видеокарты AMD",
    "igfxem.exe": "Драйвер видеокарты Intel",
    # Built-in Windows protection
    "msmpeng.exe": "Защита Windows (антивирус)",
    "nissrv.exe": "Сетевая защита Windows",
    "securityhealthservice.exe": "Служба безопасности Windows",
    "securityhealthsystray.exe": "Безопасность Windows",
    "smartscreen.exe": "Фильтр SmartScreen Windows",
}

PROTECTED_PROCESSES: set[str] = set(PROTECTED_PROCESS_REASONS.keys())

_GPU_CACHE_TTL_SEC = 15.0
_GPU_RETRY_BACKOFF_SEC = 10.0
_GPU_MISSING_BACKOFF_SEC = 60.0
_GPU_TIMEOUT_SEC = 4.0
_CPU_COLD_START_INTERVAL_SEC = 0.15
_NET_MIN_DT_SEC = 0.25
_NET_MAX_DT_SEC = 120.0
_ALERT_COOLDOWN_SEC = 90.0
_PEAKS_WRITE_INTERVAL_SEC = 10.0
_SAMPLE_INTERVAL_SEC = 1.5
_HISTORY_MAXLEN = 120
_SHORT_HISTORY_LEN = 60
_MAX_PEAK_EVENTS = 40
_MAX_PROCESS_LIMIT = 40
_TOP_PROCS_CACHE_TTL_SEC = 10.0
_TOP_PROCS_LIMIT = 3
_TOP_PROCS_EXCLUDE = {
    "system idle process",
    "idle",
    "system",
    "registry",
    "memory compression",
    "secure system",
}
_HEALTH_LABELS: dict[str, str] = {
    "ok": "Отлично",
    "busy": "Рабочая нагрузка",
    "warm": "Тёплая",
    "hot": "Горячо",
    "low_ram": "Мало ОЗУ",
    "low_disk": "Мало места",
}
_PYTHON_NAMES = {"python.exe", "pythonw.exe", "python", "pythonw"}
_LIVE_PID_FILE = PEAKS_FILE.parent / "live_wallpaper.pid"


def _default_peaks() -> dict[str, Any]:
    return {
        "gpu_temp_max": 0,
        "gpu_temp_max_at": "",
        "gpu_load_max": 0,
        "gpu_load_max_at": "",
        "cpu_load_max": 0,
        "cpu_load_max_at": "",
        "ram_pct_max": 0,
        "ram_pct_max_at": "",
        "vram_used_max_mb": 0,
        "vram_used_max_at": "",
        "power_w_max": 0.0,
        "power_w_max_at": "",
        "events": [],
    }


def _unavailable_gpu(stale: bool = False) -> dict[str, Any]:
    return {
        "available": False,
        "name": "GPU",
        "temp": None,
        "load": 0,
        "vram_used_mb": 0,
        "vram_total_mb": 0,
        "vram_pct": 0.0,
        "fan": 0,
        "power_w": 0.0,
        "clock_gpu_mhz": 0,
        "clock_mem_mhz": 0,
        "pstate": "",
        "status": "unknown",
        "stale": stale,
    }


def _parse_int(raw: str, default: int | None = 0) -> int | None:
    s = raw.strip()
    if s in ("", "[N/A]", "N/A", "Not Supported"):
        return default
    try:
        val = float(s)
        if not math.isfinite(val):
            return default
        return int(round(val))
    except (ValueError, OverflowError):
        return default


def _parse_float(raw: str, default: float = 0.0) -> float:
    s = raw.strip()
    if s in ("", "[N/A]", "N/A", "Not Supported"):
        return default
    try:
        val = float(s)
        if not math.isfinite(val):
            return default
        return val
    except (ValueError, OverflowError):
        return default


def _parse_str(raw: str, default: str = "") -> str:
    s = raw.strip()
    if s in ("", "[N/A]", "N/A", "Not Supported"):
        return default
    return s


def _safe_float(val: Any, default: float = 0.0) -> float:
    if isinstance(val, bool) or val is None:
        return default
    try:
        num = float(val)
        return num if math.isfinite(num) else default
    except (TypeError, ValueError, OverflowError):
        return default


def _safe_int(val: Any, default: int = 0) -> int:
    if isinstance(val, bool) or val is None:
        return default
    try:
        num = float(val)
        return int(round(num)) if math.isfinite(num) else default
    except (TypeError, ValueError, OverflowError):
        return default


def _gpu_temp_status(temp: int | None, alert_temp: int = 80) -> str:
    if temp is None:
        return "unknown"
    if temp >= alert_temp:
        return "hot"
    if temp >= max(55, alert_temp - 15):
        return "warm"
    return "ok"


def _format_uptime(uptime_sec: int) -> str:
    total_min = max(0, uptime_sec // 60)
    days, rem_min = divmod(total_min, 1440)
    hours, mins = divmod(rem_min, 60)
    if days > 0:
        return f"{days} дн {hours} ч" if hours > 0 else f"{days} дн"
    if hours > 0:
        return f"{hours} ч {mins} мин" if mins > 0 else f"{hours} ч"
    if mins == 0:
        return "< 1 мин"
    return f"{mins} мин"


def _compute_health(
    gpu_temp: int | None,
    alert_temp: int,
    cpu_load: float,
    ram_pct: float,
    disks: list[dict[str, Any]],
) -> dict[str, Any]:
    score = 100
    best_rank = 0
    best_status = "ok"
    reasons: list[str] = []

    def _consider(status: str, rank: int) -> None:
        nonlocal best_rank, best_status
        if rank > best_rank:
            best_rank = rank
            best_status = status

    warm_temp = max(55, alert_temp - 15)
    if gpu_temp is not None:
        if gpu_temp >= alert_temp:
            score -= min(45, 25 + (gpu_temp - alert_temp) * 3)
            reasons.append(f"GPU горячий: {gpu_temp}°C (порог {alert_temp}°C)")
            _consider("hot", 5)
        elif gpu_temp >= warm_temp:
            score -= min(20, 8 + (gpu_temp - warm_temp))
            reasons.append(f"GPU тёплый: {gpu_temp}°C")
            _consider("warm", 2)

    if ram_pct >= 90.0:
        score -= 25
        reasons.append(f"ОЗУ почти заполнено: {ram_pct:.0f}%")
        _consider("low_ram", 4)
    elif ram_pct >= 85.0:
        score -= 15
        reasons.append(f"Мало свободной ОЗУ: занято {ram_pct:.0f}%")
        _consider("low_ram", 3)
    elif ram_pct >= 75.0:
        score -= 5
        reasons.append(f"Высокий расход ОЗУ: {ram_pct:.0f}%")

    tight_disks: list[tuple[float, str, float]] = []
    for d in disks:
        total_gb = _safe_float(d.get("total_gb"), 0.0)
        free_gb = max(0.0, _safe_float(d.get("free_gb"), 0.0))
        if total_gb > 0:
            free_pct = max(0.0, min(100.0, (free_gb / total_gb) * 100.0))
        else:
            free_pct = max(0.0, min(100.0, 100.0 - _safe_float(d.get("percent"), 0.0)))
        if free_pct < 10.0:
            tight_disks.append((free_pct, str(d.get("drive") or "?"), free_gb))
    if tight_disks:
        tight_disks.sort(key=lambda item: item[0])
        worst_free_pct = tight_disks[0][0]
        score -= (25 if worst_free_pct < 5.0 else 15) + max(0, len(tight_disks) - 1) * 5
        for free_pct, drive, free_gb in tight_disks:
            reasons.append(f"Мало места на {drive}: осталось {free_pct:.0f}% ({free_gb:.1f} ГБ)")
        _consider("low_disk", 4 if worst_free_pct < 5.0 else 3)

    if cpu_load >= 85.0:
        score -= 18
        reasons.append(f"Высокая загрузка CPU: {cpu_load:.0f}%")
        _consider("busy", 1)
    elif cpu_load >= 70.0:
        score -= 10
        reasons.append(f"Повышенная загрузка CPU: {cpu_load:.0f}%")
        _consider("busy", 1)

    return {
        "status": best_status,
        "label": _HEALTH_LABELS[best_status],
        "score": max(0, min(100, int(round(score)))),
        "reasons": reasons,
    }


def _copy_peaks_dict(peaks: dict[str, Any]) -> dict[str, Any]:
    copied = dict(peaks)
    copied["events"] = [dict(e) for e in peaks.get("events", []) if isinstance(e, dict)]
    return copied


def _apply_peak_sample(target: dict[str, Any], snap: dict[str, Any], now_str: str) -> bool:
    changed = False
    gpu = snap["gpu"]

    gpu_temp = gpu.get("temp")
    if gpu_temp is not None and gpu_temp > _safe_int(target.get("gpu_temp_max"), 0):
        target["gpu_temp_max"] = gpu_temp
        target["gpu_temp_max_at"] = now_str
        changed = True

    gpu_load = _safe_int(gpu.get("load"), 0)
    if gpu_load > _safe_int(target.get("gpu_load_max"), 0):
        target["gpu_load_max"] = gpu_load
        target["gpu_load_max_at"] = now_str
        changed = True

    cpu_load = _safe_float(snap.get("cpu_load"), 0.0)
    if cpu_load > _safe_float(target.get("cpu_load_max"), 0.0):
        target["cpu_load_max"] = cpu_load
        target["cpu_load_max_at"] = now_str
        changed = True

    ram_pct = _safe_float(snap.get("ram_pct"), 0.0)
    if ram_pct > _safe_float(target.get("ram_pct_max"), 0.0):
        target["ram_pct_max"] = ram_pct
        target["ram_pct_max_at"] = now_str
        changed = True

    vram_used = _safe_int(gpu.get("vram_used_mb"), 0)
    if vram_used > _safe_int(target.get("vram_used_max_mb"), 0):
        target["vram_used_max_mb"] = vram_used
        target["vram_used_max_at"] = now_str
        changed = True

    power_w = max(0.0, round(_safe_float(gpu.get("power_w"), 0.0), 1))
    if power_w > _safe_float(target.get("power_w_max"), 0.0):
        target["power_w_max"] = power_w
        target["power_w_max_at"] = now_str
        changed = True

    return changed


def _normalize_peaks(loaded: Any) -> dict[str, Any]:
    peaks = _default_peaks()
    if not isinstance(loaded, dict):
        return peaks
    peaks["gpu_temp_max"] = max(0, _safe_int(loaded.get("gpu_temp_max"), 0))
    peaks["gpu_temp_max_at"] = str(loaded.get("gpu_temp_max_at") or "")
    peaks["gpu_load_max"] = max(0, min(100, _safe_int(loaded.get("gpu_load_max"), 0)))
    peaks["gpu_load_max_at"] = str(loaded.get("gpu_load_max_at") or "")
    peaks["cpu_load_max"] = max(0.0, min(100.0, round(_safe_float(loaded.get("cpu_load_max"), 0.0), 1)))
    peaks["cpu_load_max_at"] = str(loaded.get("cpu_load_max_at") or "")
    peaks["ram_pct_max"] = max(0.0, min(100.0, round(_safe_float(loaded.get("ram_pct_max"), 0.0), 1)))
    peaks["ram_pct_max_at"] = str(loaded.get("ram_pct_max_at") or "")
    peaks["vram_used_max_mb"] = max(0, _safe_int(loaded.get("vram_used_max_mb"), 0))
    peaks["vram_used_max_at"] = str(loaded.get("vram_used_max_at") or "")
    peaks["power_w_max"] = max(0.0, round(_safe_float(loaded.get("power_w_max"), 0.0), 1))
    peaks["power_w_max_at"] = str(loaded.get("power_w_max_at") or "")
    raw_events = loaded.get("events")
    clean_events: list[dict[str, str]] = []
    if isinstance(raw_events, list):
        for ev in raw_events[:_MAX_PEAK_EVENTS]:
            if isinstance(ev, dict) and ev.get("text"):
                clean_events.append(
                    {
                        "time": str(ev.get("time") or ""),
                        "level": str(ev.get("level") or "warn"),
                        "text": str(ev.get("text")),
                    }
                )
    peaks["events"] = clean_events
    return peaks


def _write_json_atomic(path: Path, data: Any) -> None:
    import json

    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f"{path.name}.{os.getpid()}.{threading.get_ident()}.tmp")
    payload = json.dumps(data, ensure_ascii=False, indent=2)
    try:
        with open(tmp, "w", encoding="utf-8") as fh:
            fh.write(payload)
            fh.flush()
            try:
                os.fsync(fh.fileno())
            except OSError:
                pass
        try:
            os.replace(tmp, path)
        except PermissionError:
            time.sleep(0.05)
            os.replace(tmp, path)
    finally:
        if tmp.exists():
            try:
                tmp.unlink()
            except OSError:
                pass


def _find_nvidia_smi() -> str | None:
    found = shutil.which("nvidia-smi")
    if found:
        return found
    if os.name == "nt":
        sys_root = os.environ.get("SystemRoot") or r"C:\Windows"
        cand = Path(sys_root) / "System32" / "nvidia-smi.exe"
        if cand.is_file():
            return str(cand)
    return None


def _read_live_wallpaper_pid() -> int | None:
    try:
        if not _LIVE_PID_FILE.is_file():
            return None
        raw = _LIVE_PID_FILE.read_text(encoding="utf-8").strip()
        if not raw:
            return None
        pid = int(raw.splitlines()[0].strip())
        return pid if pid > 4 else None
    except (OSError, ValueError):
        return None


def _capture_parent_identity(own_pid: int) -> tuple[int | None, float | None]:
    try:
        ppid = psutil.Process(own_pid).ppid()
        if not ppid or ppid in (0, 4, own_pid):
            return None, None
        ctime = psutil.Process(ppid).create_time()
        return ppid, ctime
    except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess, OSError):
        return None, None


def _is_script_cmdline(cmdline: list[str] | None, script_name: str, require_marker: str = "") -> bool:
    if not cmdline or len(cmdline) < 2:
        return False
    exe_name = Path(cmdline[0]).name.lower()
    if exe_name not in _PYTHON_NAMES:
        return False
    target = script_name.lower()
    marker = require_marker.lower()
    for arg in cmdline[1:]:
        norm = str(arg).replace("/", "\\").lower()
        if Path(norm).name == target:
            if not marker or marker in norm:
                return True
    return False


def _is_live_wallpaper_cmdline(cmdline: list[str] | None) -> bool:
    if _is_script_cmdline(cmdline, "live_wallpaper.py"):
        return True
    if cmdline and len(cmdline) >= 2 and "--live-wallpaper" in cmdline[1:]:
        return "commandcenter" in Path(cmdline[0]).name.lower()
    return False


def _is_command_center_cmdline(cmdline: list[str] | None) -> bool:
    if (
        _is_script_cmdline(cmdline, "main.py", "commandcenter")
        or _is_script_cmdline(cmdline, "launch.pyw", "commandcenter")
    ):
        return True
    if cmdline and "commandcenter" in Path(cmdline[0]).name.lower():
        return True
    return False


def _list_fixed_drives() -> list[str]:
    drives: set[str] = set()
    try:
        for part in psutil.disk_partitions(all=False):
            opts = (part.opts or "").lower()
            mount = part.mountpoint or ""
            if not mount or "cdrom" in opts:
                continue
            if os.name == "nt" and "fixed" not in opts:
                continue
            drives.add(mount.upper())
    except Exception:
        pass
    for letter in ("C:\\", "D:\\"):
        if os.path.exists(letter):
            drives.add(letter)
    return sorted(drives)


class SystemMonitor:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._sample_lock = threading.Lock()
        self._peaks_io_lock = threading.Lock()
        self._running = False
        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None
        self._history: deque[dict[str, Any]] = deque(maxlen=_HISTORY_MAXLEN)

        try:
            self._last_net = psutil.net_io_counters()
        except Exception:
            self._last_net = None
        self._last_net_t = time.monotonic()
        self._net_primed = False

        self._last_alert_t = 0.0
        self._has_alerted = False
        self._last_error = ""

        self._own_pid = os.getpid()
        self._parent_pid, self._parent_ctime = _capture_parent_identity(self._own_pid)

        self._nvidia_smi_path = _find_nvidia_smi()
        self._gpu_cache: dict[str, Any] | None = None
        self._gpu_cache_at = 0.0
        self._gpu_next_probe_at = 0.0

        self._peaks = _normalize_peaks(read_json(PEAKS_FILE, None))
        self._session_peaks = _default_peaks()
        self._peaks_version = 0
        self._peaks_dirty = False
        self._last_peaks_write_t = 0.0

        self._top_procs_cache: list[dict[str, Any]] = []
        self._top_procs_cache_at = 0.0

        self._latest: dict[str, Any] = {}
        try:
            psutil.cpu_percent(interval=None)
        except Exception:
            pass

    def start(self) -> None:
        with self._lock:
            if self._running:
                return
            self._running = True
            self._stop_event.clear()
            self._thread = threading.Thread(target=self._loop, name="cc-monitor", daemon=True)
            self._thread.start()

    def stop(self) -> None:
        thread: threading.Thread | None = None
        with self._lock:
            self._running = False
            self._stop_event.set()
            thread = self._thread
            self._thread = None
        if thread is not None and thread is not threading.current_thread():
            thread.join(timeout=1.5)
        self._flush_peaks_if_dirty()

    def _load_alert_settings(self) -> tuple[int, bool]:
        try:
            settings = load_settings()
            if not isinstance(settings, dict):
                return 80, True
            raw_temp = settings.get("gpu_temp_alert", 80)
            alert_temp = _safe_int(raw_temp, 80)
            alert_temp = max(40, min(105, alert_temp))
            alerts_on = bool(settings.get("alerts_enabled", True))
            return alert_temp, alerts_on
        except Exception:
            return 80, True

    def _fallback_gpu(self) -> dict[str, Any]:
        with self._lock:
            if self._gpu_cache is not None and (time.monotonic() - self._gpu_cache_at) <= _GPU_CACHE_TTL_SEC:
                cached = dict(self._gpu_cache)
                cached["stale"] = True
                return cached
        return _unavailable_gpu(stale=False)

    def _query_gpu(self) -> dict[str, Any]:
        now_m = time.monotonic()
        with self._lock:
            if now_m < self._gpu_next_probe_at:
                return self._fallback_gpu()
            smi_path = self._nvidia_smi_path

        if not smi_path:
            smi_path = _find_nvidia_smi()
            with self._lock:
                self._nvidia_smi_path = smi_path
                if not smi_path:
                    self._gpu_next_probe_at = now_m + _GPU_MISSING_BACKOFF_SEC
            if not smi_path:
                return self._fallback_gpu()

        try:
            res = subprocess.run(
                [
                    smi_path,
                    "--query-gpu=name,temperature.gpu,utilization.gpu,memory.used,memory.total,fan.speed,power.draw,clocks.gr,clocks.mem,pstate",
                    "--format=csv,noheader,nounits",
                ],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=_GPU_TIMEOUT_SEC,
                creationflags=NO_WINDOW,
            )
            if res.returncode != 0:
                with self._lock:
                    self._gpu_next_probe_at = time.monotonic() + _GPU_RETRY_BACKOFF_SEC
                return self._fallback_gpu()
            lines = (res.stdout or "").strip().splitlines()
            if not lines:
                with self._lock:
                    self._gpu_next_probe_at = time.monotonic() + _GPU_RETRY_BACKOFF_SEC
                return self._fallback_gpu()
            parts = [p.strip() for p in lines[0].split(",")]
            if len(parts) < 5:
                with self._lock:
                    self._gpu_next_probe_at = time.monotonic() + _GPU_RETRY_BACKOFF_SEC
                return self._fallback_gpu()

            raw_temp = _parse_int(parts[1], None)
            temp = raw_temp if (raw_temp is not None and -20 <= raw_temp <= 150) else None
            load = max(0, min(100, _parse_int(parts[2], 0) or 0))
            vram_used = max(0, _parse_int(parts[3], 0) or 0)
            vram_total = max(0, _parse_int(parts[4], 0) or 0)
            vram_pct = round((vram_used / vram_total) * 100.0, 1) if vram_total > 0 else 0.0
            fan = max(0, min(100, (_parse_int(parts[5], 0) or 0))) if len(parts) > 5 else 0
            power_w = max(0.0, round(_parse_float(parts[6], 0.0), 1)) if len(parts) > 6 else 0.0
            clock_gpu_mhz = max(0, _parse_int(parts[7], 0) or 0) if len(parts) > 7 else 0
            clock_mem_mhz = max(0, _parse_int(parts[8], 0) or 0) if len(parts) > 8 else 0
            pstate = _parse_str(parts[9]) if len(parts) > 9 else ""

            gpu = {
                "available": True,
                "name": parts[0] or "GPU",
                "temp": temp,
                "load": load,
                "vram_used_mb": vram_used,
                "vram_total_mb": vram_total,
                "vram_pct": vram_pct,
                "fan": fan,
                "power_w": power_w,
                "clock_gpu_mhz": clock_gpu_mhz,
                "clock_mem_mhz": clock_mem_mhz,
                "pstate": pstate,
                "status": "unknown",
                "stale": False,
            }
            with self._lock:
                self._gpu_cache = dict(gpu)
                self._gpu_cache_at = time.monotonic()
                self._gpu_next_probe_at = 0.0
            return gpu
        except FileNotFoundError:
            with self._lock:
                self._nvidia_smi_path = None
                self._gpu_next_probe_at = time.monotonic() + _GPU_MISSING_BACKOFF_SEC
            return self._fallback_gpu()
        except (subprocess.SubprocessError, OSError, ValueError):
            with self._lock:
                self._gpu_next_probe_at = time.monotonic() + _GPU_RETRY_BACKOFF_SEC
            return self._fallback_gpu()

    @staticmethod
    def _history_point(snap: dict[str, Any]) -> dict[str, Any]:
        return {
            "ts": snap["ts"],
            "cpu": snap["cpu_load"],
            "gpu": snap["gpu"]["load"],
            "temp": snap["gpu"]["temp"] or 0,
            "ram": snap["ram_pct"],
            "net_down": snap["net_down_mb"],
            "net_up": snap["net_up_mb"],
        }

    def _copy_peaks_unlocked(self) -> dict[str, Any]:
        return _copy_peaks_dict(self._peaks)

    def _copy_session_peaks_unlocked(self) -> dict[str, Any]:
        return _copy_peaks_dict(self._session_peaks)

    def _copy_latest_unlocked(self) -> dict[str, Any]:
        latest = dict(self._latest)
        if isinstance(latest.get("gpu"), dict):
            latest["gpu"] = dict(latest["gpu"])
        if isinstance(latest.get("disks"), list):
            latest["disks"] = [dict(d) for d in latest["disks"] if isinstance(d, dict)]
        if isinstance(latest.get("health"), dict):
            health = dict(latest["health"])
            if isinstance(health.get("reasons"), list):
                health["reasons"] = list(health["reasons"])
            latest["health"] = health
        if isinstance(latest.get("top_procs"), list):
            latest["top_procs"] = [dict(p) for p in latest["top_procs"] if isinstance(p, dict)]
        return latest

    def _get_cached_top_procs(self, now_m: float) -> list[dict[str, Any]]:
        with self._lock:
            if self._top_procs_cache_at > 0.0 and (now_m - self._top_procs_cache_at) < _TOP_PROCS_CACHE_TTL_SEC:
                return [dict(p) for p in self._top_procs_cache]

        ncpu = max(1, psutil.cpu_count(logical=True) or 1)
        items: list[dict[str, Any]] = []
        try:
            for p in psutil.process_iter(["pid", "name", "memory_info", "cpu_percent"]):
                try:
                    info = p.info
                    pid = info.get("pid")
                    name = info.get("name") or ""
                    if pid is None or pid in (0, 4) or not name:
                        continue
                    if name.strip().lower() in _TOP_PROCS_EXCLUDE:
                        continue
                    mem_info = info.get("memory_info")
                    ram_mb = round(max(0.0, (mem_info.rss if mem_info else 0) / (1024 * 1024)), 1)
                    cpu_raw = _safe_float(info.get("cpu_percent"), 0.0)
                    cpu_pct = round(max(0.0, min(100.0, cpu_raw / ncpu)), 1)
                    items.append(
                        {
                            "pid": int(pid),
                            "name": name,
                            "cpu_pct": cpu_pct,
                            "ram_mb": ram_mb,
                        }
                    )
                except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess, OSError):
                    continue
        except Exception:
            with self._lock:
                return [dict(p) for p in self._top_procs_cache]

        items.sort(key=lambda r: (-r["cpu_pct"], -r["ram_mb"], r["name"].lower()))
        top = items[:_TOP_PROCS_LIMIT]
        with self._lock:
            self._top_procs_cache = [dict(p) for p in top]
            self._top_procs_cache_at = now_m
        return top

    def _sample(self, initial: bool = False) -> dict[str, Any]:
        with self._sample_lock:
            alert_temp, alerts_on = self._load_alert_settings()

            try:
                if initial:
                    cpu = _safe_float(psutil.cpu_percent(interval=_CPU_COLD_START_INTERVAL_SEC), 0.0)
                else:
                    cpu = _safe_float(psutil.cpu_percent(interval=None), 0.0)
                cpu = max(0.0, min(100.0, cpu))
            except Exception:
                cpu = 0.0

            cpu_freq_ghz: float | None = None
            try:
                cpu_freq = psutil.cpu_freq()
                if cpu_freq and _safe_float(cpu_freq.current, 0.0) > 0:
                    cpu_freq_ghz = round(float(cpu_freq.current) / 1000.0, 2)
            except Exception:
                cpu_freq_ghz = None

            try:
                cpu_cores = int(psutil.cpu_count(logical=False) or 0)
            except Exception:
                cpu_cores = 0
            try:
                cpu_threads = int(psutil.cpu_count(logical=True) or 0)
            except Exception:
                cpu_threads = 0

            try:
                mem = psutil.virtual_memory()
                ram_used_gb = round(max(0.0, mem.used / (1024**3)), 1)
                ram_total_gb = round(max(0.0, mem.total / (1024**3)), 1)
                ram_free_gb = round(max(0.0, (mem.total - mem.used) / (1024**3)), 1)
                ram_pct = max(0.0, min(100.0, round(_safe_float(mem.percent, 0.0), 1)))
            except Exception:
                ram_used_gb = 0.0
                ram_total_gb = 0.0
                ram_free_gb = 0.0
                ram_pct = 0.0

            gpu = self._query_gpu()
            gpu_status = _gpu_temp_status(gpu.get("temp"), alert_temp)
            gpu["status"] = gpu_status

            now_m = time.monotonic()
            down_mb = 0.0
            up_mb = 0.0
            try:
                net = psutil.net_io_counters()
            except Exception:
                net = None
            if net is not None:
                with self._lock:
                    prev_net = self._last_net
                    prev_t = self._last_net_t
                    was_primed = self._net_primed
                    self._last_net = net
                    self._last_net_t = now_m
                    self._net_primed = True
                dt = now_m - prev_t
                if not initial and was_primed and prev_net is not None and _NET_MIN_DT_SEC <= dt <= _NET_MAX_DT_SEC:
                    delta_recv = net.bytes_recv - prev_net.bytes_recv
                    delta_sent = net.bytes_sent - prev_net.bytes_sent
                    if delta_recv >= 0:
                        down_mb = delta_recv / dt / (1024 * 1024)
                    if delta_sent >= 0:
                        up_mb = delta_sent / dt / (1024 * 1024)

            disks: list[dict[str, Any]] = []
            for mount in _list_fixed_drives():
                try:
                    u = psutil.disk_usage(mount)
                    drive_label = mount[:2] if len(mount) >= 2 and mount[1] == ":" else mount
                    disks.append(
                        {
                            "drive": drive_label,
                            "total_gb": round(u.total / (1024**3), 1),
                            "used_gb": round(u.used / (1024**3), 1),
                            "free_gb": round(u.free / (1024**3), 1),
                            "percent": max(0.0, min(100.0, round(_safe_float(u.percent, 0.0), 1))),
                        }
                    )
                except Exception:
                    continue

            try:
                uptime_sec = max(0, int(time.time() - psutil.boot_time()))
            except Exception:
                uptime_sec = 0
            uptime_h = round(uptime_sec / 3600.0, 1)
            uptime_human = _format_uptime(uptime_sec)

            cpu_load_r = round(cpu, 1)
            health = _compute_health(gpu.get("temp"), alert_temp, cpu_load_r, ram_pct, disks)
            top_procs = self._get_cached_top_procs(now_m)

            down_mb_r = round(down_mb, 2)
            up_mb_r = round(up_mb, 2)
            ts = datetime.now().strftime("%H:%M:%S")
            snap = {
                "ts": ts,
                "cpu_load": cpu_load_r,
                "cpu_freq_ghz": cpu_freq_ghz,
                "cpu_cores": cpu_cores,
                "cpu_threads": cpu_threads,
                "cpu_temp": None,
                "cpu_temp_note": "Темп. CPU отключена (без прав админа)",
                "ram_used_gb": ram_used_gb,
                "ram_total_gb": ram_total_gb,
                "ram_free_gb": ram_free_gb,
                "ram_pct": ram_pct,
                "gpu": gpu,
                "gpu_status": gpu_status,
                "gpu_alert_temp": alert_temp,
                "net_down_mb": down_mb_r,
                "net_up_mb": up_mb_r,
                "net_down_mbps": round(down_mb * 8.0, 2),
                "net_up_mbps": round(up_mb * 8.0, 2),
                "disks": disks,
                "uptime_sec": uptime_sec,
                "uptime_h": uptime_h,
                "uptime_human": uptime_human,
                "health": health,
                "top_procs": top_procs,
            }

            self._update_peaks(snap, alert_temp=alert_temp, alerts_on=alerts_on)
            return snap

    def _persist_peaks(self, expected_version: int, payload: dict[str, Any]) -> None:
        with self._peaks_io_lock:
            with self._lock:
                if expected_version != self._peaks_version:
                    return
            try:
                _write_json_atomic(PEAKS_FILE, payload)
                with self._lock:
                    if expected_version == self._peaks_version:
                        self._peaks_dirty = False
                        self._last_peaks_write_t = time.monotonic()
            except OSError:
                with self._lock:
                    if expected_version == self._peaks_version:
                        self._peaks_dirty = True

    def _flush_peaks_if_dirty(self) -> None:
        with self._lock:
            if not self._peaks_dirty:
                return
            ver = self._peaks_version
            payload = self._copy_peaks_unlocked()
        self._persist_peaks(ver, payload)

    def _update_peaks(self, snap: dict[str, Any], alert_temp: int, alerts_on: bool) -> None:
        now_str = datetime.now().strftime("%d.%m %H:%M:%S")
        now_m = time.monotonic()
        toast_text: str | None = None
        write_ver: int | None = None
        write_payload: dict[str, Any] | None = None

        with self._lock:
            changed = _apply_peak_sample(self._peaks, snap, now_str)
            _apply_peak_sample(self._session_peaks, snap, now_str)
            event_added = False

            gpu_temp = snap["gpu"].get("temp")
            if gpu_temp is not None and gpu_temp >= alert_temp:
                if (not self._has_alerted) or (now_m - self._last_alert_t >= _ALERT_COOLDOWN_SEC):
                    self._has_alerted = True
                    self._last_alert_t = now_m
                    ev = {
                        "time": now_str,
                        "level": "warn",
                        "text": f"Горячо! GPU достиг {gpu_temp}°C (порог {alert_temp}°C)",
                    }
                    events = [dict(e) for e in self._peaks.get("events", []) if isinstance(e, dict)]
                    events.insert(0, ev)
                    self._peaks["events"] = events[:_MAX_PEAK_EVENTS]
                    session_events = [dict(e) for e in self._session_peaks.get("events", []) if isinstance(e, dict)]
                    session_events.insert(0, dict(ev))
                    self._session_peaks["events"] = session_events[:_MAX_PEAK_EVENTS]
                    changed = True
                    event_added = True
                    if alerts_on:
                        toast_text = ev["text"]

            if changed:
                self._peaks_version += 1
                self._peaks_dirty = True

            should_write = event_added or (
                self._peaks_dirty
                and (self._last_peaks_write_t == 0.0 or (now_m - self._last_peaks_write_t) >= _PEAKS_WRITE_INTERVAL_SEC)
            )
            if should_write:
                write_ver = self._peaks_version
                write_payload = self._copy_peaks_unlocked()

        if write_ver is not None and write_payload is not None:
            self._persist_peaks(write_ver, write_payload)

        if toast_text:
            try:
                show_toast("Командный центр · Нагрев GPU", toast_text)
            except Exception:
                pass

    def _loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                with self._lock:
                    is_initial = not self._latest
                snap = self._sample(initial=is_initial)
                with self._lock:
                    self._latest = snap
                    self._history.append(self._history_point(snap))
                    self._last_error = ""
            except Exception as exc:
                with self._lock:
                    self._last_error = str(exc)
            self._stop_event.wait(_SAMPLE_INTERVAL_SEC)

    def get_snapshot(self) -> dict[str, Any]:
        with self._lock:
            need_sample = not self._latest
        if need_sample:
            snap = self._sample(initial=True)
            with self._lock:
                if not self._latest:
                    self._latest = snap
                    self._history.append(self._history_point(snap))
        with self._lock:
            latest = self._copy_latest_unlocked()
            history = [dict(pt) for pt in self._history]
            short_hist = history[-_SHORT_HISTORY_LEN:]
            return {
                "latest": latest,
                "history": history,
                "peaks": self._copy_peaks_unlocked(),
                "session_peaks": self._copy_session_peaks_unlocked(),
                "gpu_status": latest.get("gpu_status", "unknown"),
                "ram_used_gb": latest.get("ram_used_gb", 0.0),
                "ram_total_gb": latest.get("ram_total_gb", 0.0),
                "cpu_history": [pt.get("cpu", 0.0) for pt in short_hist],
                "gpu_history": [pt.get("gpu", 0) for pt in short_hist],
                "ram_history": [pt.get("ram", 0.0) for pt in short_hist],
                "temp_history": [pt.get("temp", 0) for pt in short_hist],
            }

    def reset_peaks(self) -> dict[str, Any]:
        fresh = _default_peaks()
        fresh_session = _default_peaks()
        with self._peaks_io_lock:
            try:
                _write_json_atomic(PEAKS_FILE, fresh)
            except OSError:
                return {"ok": False, "error": "Не удалось сохранить сброс пиков на диск"}
            with self._lock:
                self._peaks = fresh
                self._session_peaks = fresh_session
                self._peaks_version += 1
                self._peaks_dirty = False
                self._last_peaks_write_t = time.monotonic()
                return {
                    "ok": True,
                    "peaks": self._copy_peaks_unlocked(),
                    "session_peaks": self._copy_session_peaks_unlocked(),
                }

    def _is_own_webview_descendant(self, pid: int, ppid_map: dict[int, int], name_map: dict[int, str]) -> bool:
        cur = pid
        seen: set[int] = set()
        for _ in range(8):
            if cur in seen:
                return False
            seen.add(cur)
            parent = ppid_map.get(cur)
            if not parent:
                return False
            if parent == self._own_pid:
                return True
            if name_map.get(parent) != "msedgewebview2.exe":
                return False
            cur = parent
        return False

    def _is_own_parent(self, pid: int, create_time: float | None = None) -> bool:
        if self._parent_pid is None or pid != self._parent_pid:
            return False
        if self._parent_ctime is None:
            return False
        if create_time is None:
            try:
                create_time = psutil.Process(pid).create_time()
            except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess, OSError):
                return False
        return abs(create_time - self._parent_ctime) < 1.0

    def _protection_reason(
        self,
        pid: int,
        name: str,
        *,
        ppid_map: dict[int, int] | None = None,
        name_map: dict[int, str] | None = None,
        live_pid: int | None = None,
        create_time: float | None = None,
        proc: psutil.Process | None = None,
    ) -> str:
        low = (name or "").strip().lower()
        if pid in (0, 4):
            return "Критичный процесс ядра Windows"
        if pid == self._own_pid:
            return "Процесс Командного центра"
        if self._is_own_parent(pid, create_time=create_time):
            return "Родительский процесс Командного центра"
        if low in PROTECTED_PROCESS_REASONS:
            return PROTECTED_PROCESS_REASONS[low]

        if low == "msedgewebview2.exe":
            if ppid_map is not None and name_map is not None:
                if self._is_own_webview_descendant(pid, ppid_map, name_map):
                    return "Компонент окна Командного центра"
            elif proc is not None:
                try:
                    cur = proc
                    seen: set[int] = set()
                    for _ in range(8):
                        if cur.pid in seen:
                            break
                        seen.add(cur.pid)
                        parent_pid = cur.ppid()
                        if not parent_pid:
                            break
                        if parent_pid == self._own_pid:
                            return "Компонент окна Командного центра"
                        parent_proc = psutil.Process(parent_pid)
                        if parent_proc.name().strip().lower() != "msedgewebview2.exe":
                            break
                        cur = parent_proc
                except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess, OSError):
                    pass

        is_py = low in _PYTHON_NAMES
        if live_pid is not None and pid == live_pid:
            if is_py:
                return "Живые обои Командного центра"
        if is_py:
            should_check_cmd = (live_pid is not None and pid == live_pid) or proc is not None
            if ppid_map is not None and ppid_map.get(pid) == self._own_pid:
                should_check_cmd = True
            if should_check_cmd:
                try:
                    target_proc = proc if proc is not None else psutil.Process(pid)
                    cmdline = target_proc.cmdline()
                    if _is_live_wallpaper_cmdline(cmdline):
                        return "Живые обои Командного центра"
                    if _is_command_center_cmdline(cmdline):
                        return "Процесс Командного центра"
                except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess, OSError):
                    pass
        return ""

    def get_top_processes(self, sort_by: str = "memory", limit: int = 15, search: str = "") -> list[dict[str, Any]]:
        q = (search or "").strip().lower()
        mode = str(sort_by or "memory").strip().lower()
        if mode not in ("memory", "cpu", "name"):
            mode = "memory"
        safe_limit = max(5, min(_safe_int(limit, 15), _MAX_PROCESS_LIMIT))
        ncpu = max(1, psutil.cpu_count(logical=True) or 1)
        live_pid = _read_live_wallpaper_pid()

        snapshot: list[dict[str, Any]] = []
        ppid_map: dict[int, int] = {}
        name_map: dict[int, str] = {}

        for p in psutil.process_iter(["pid", "ppid", "name", "memory_info", "cpu_percent", "create_time"]):
            try:
                info = p.info
                pid = info.get("pid")
                name = info.get("name") or ""
                if pid is None or not name:
                    continue
                low = name.strip().lower()
                ppid = info.get("ppid") or 0
                ppid_map[pid] = ppid
                name_map[pid] = low
                if q and q not in low:
                    continue
                mem_info = info.get("memory_info")
                mem_mb = round(max(0.0, (mem_info.rss if mem_info else 0) / (1024 * 1024)), 1)
                cpu_raw = _safe_float(info.get("cpu_percent"), 0.0)
                cpu_pct = round(max(0.0, min(100.0, cpu_raw / ncpu)), 1)
                snapshot.append(
                    {
                        "pid": pid,
                        "name": name,
                        "ram_mb": mem_mb,
                        "cpu_pct": cpu_pct,
                        "_create_time": info.get("create_time"),
                        "_proc": p if low in _PYTHON_NAMES else None,
                    }
                )
            except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess, OSError):
                continue

        rows: list[dict[str, Any]] = []
        for item in snapshot:
            pid = item["pid"]
            name = item["name"]
            reason = self._protection_reason(
                pid,
                name,
                ppid_map=ppid_map,
                name_map=name_map,
                live_pid=live_pid,
                create_time=item["_create_time"],
                proc=item["_proc"],
            )
            rows.append(
                {
                    "pid": pid,
                    "name": name,
                    "ram_mb": item["ram_mb"],
                    "cpu_pct": item["cpu_pct"],
                    "protected": bool(reason),
                    "protect_reason": reason,
                }
            )

        if mode == "cpu":
            rows.sort(key=lambda r: (-r["cpu_pct"], -r["ram_mb"], r["name"].lower()))
        elif mode == "name":
            rows.sort(key=lambda r: (r["name"].lower(), -r["ram_mb"], r["pid"]))
        else:
            rows.sort(key=lambda r: (-r["ram_mb"], -r["cpu_pct"], r["name"].lower()))
        return rows[:safe_limit]

    def kill_process(self, pid: int) -> dict[str, Any]:
        if isinstance(pid, bool):
            return {"ok": False, "error": "Некорректный идентификатор процесса"}
        try:
            pid_int = int(pid)
        except (TypeError, ValueError):
            return {"ok": False, "error": "Некорректный идентификатор процесса"}

        if pid_int <= 0 or pid_int == 4 or pid_int == self._own_pid:
            reason = "Процесс Командного центра" if pid_int == self._own_pid else "Критичный процесс ядра Windows"
            return {"ok": False, "error": f"Этот процесс закрывать нельзя ({reason})"}

        try:
            proc = psutil.Process(pid_int)
            name = proc.name()
            create_time: float | None = None
            try:
                create_time = proc.create_time()
            except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess, OSError):
                pass
            live_pid = _read_live_wallpaper_pid()
            reason = self._protection_reason(
                pid_int,
                name,
                live_pid=live_pid,
                create_time=create_time,
                proc=proc,
            )
            if reason:
                return {"ok": False, "error": f"Процесс {name} защищён: {reason}"}
            proc.terminate()
            try:
                proc.wait(timeout=2)
            except psutil.TimeoutExpired:
                proc.kill()
                proc.wait(timeout=1)
            return {"ok": True, "name": name}
        except (psutil.NoSuchProcess, psutil.ZombieProcess):
            return {"ok": False, "error": "Процесс уже закрыт"}
        except psutil.AccessDenied:
            return {"ok": False, "error": "Не хватает прав для закрытия (системный процесс)"}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}
