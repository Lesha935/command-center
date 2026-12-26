from __future__ import annotations

import ctypes
import io
import json
import os
import subprocess
import tempfile
import time
from ctypes import wintypes
from pathlib import Path
from typing import Any
from xml.sax.saxutils import escape as xml_escape

from PIL import Image

from config import NO_WINDOW, get_logger

_logger = get_logger()
_ENUM_CURRENT_SETTINGS = -1
_MONITORINFOF_PRIMARY = 1
_MONITOR_DEFAULTTONEAREST = 2
_UTF8_PREFIX = "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)\n"


def run_powershell(script: str, timeout: int = 20) -> subprocess.CompletedProcess[str]:
    safe_timeout = max(1, int(timeout))
    full_script = f"{_UTF8_PREFIX}{script}"
    return subprocess.run(
        ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", full_script],
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=safe_timeout,
        creationflags=NO_WINDOW,
    )


def _get_monitors_win32() -> list[dict[str, Any]]:
    """Queries true physical monitor coordinates and resolutions via Win32 + DEVMODEW."""
    if os.name != "nt":
        return []

    class POINTL(ctypes.Structure):
        _fields_ = [("x", ctypes.c_long), ("y", ctypes.c_long)]

    class RECT(ctypes.Structure):
        _fields_ = [
            ("left", ctypes.c_long),
            ("top", ctypes.c_long),
            ("right", ctypes.c_long),
            ("bottom", ctypes.c_long),
        ]

    class MONITORINFOEXW(ctypes.Structure):
        _fields_ = [
            ("cbSize", wintypes.DWORD),
            ("rcMonitor", RECT),
            ("rcWork", RECT),
            ("dwFlags", wintypes.DWORD),
            ("szDevice", wintypes.WCHAR * 32),
        ]

    class DEVMODEW(ctypes.Structure):
        _fields_ = [
            ("dmDeviceName", wintypes.WCHAR * 32),
            ("dmSpecVersion", wintypes.WORD),
            ("dmDriverVersion", wintypes.WORD),
            ("dmSize", wintypes.WORD),
            ("dmDriverExtra", wintypes.WORD),
            ("dmFields", wintypes.DWORD),
            ("dmPosition", POINTL),
            ("dmDisplayOrientation", wintypes.DWORD),
            ("dmDisplayFixedOutput", wintypes.DWORD),
            ("dmColor", ctypes.c_short),
            ("dmDuplex", ctypes.c_short),
            ("dmYResolution", ctypes.c_short),
            ("dmTTOption", ctypes.c_short),
            ("dmCollate", ctypes.c_short),
            ("dmFormName", wintypes.WCHAR * 32),
            ("dmLogPixels", wintypes.WORD),
            ("dmBitsPerPel", wintypes.DWORD),
            ("dmPelsWidth", wintypes.DWORD),
            ("dmPelsHeight", wintypes.DWORD),
            ("dmDisplayFlags", wintypes.DWORD),
            ("dmDisplayFrequency", wintypes.DWORD),
            ("dmICMMethod", wintypes.DWORD),
            ("dmICMIntent", wintypes.DWORD),
            ("dmMediaType", wintypes.DWORD),
            ("dmDitherType", wintypes.DWORD),
            ("dmReserved1", wintypes.DWORD),
            ("dmReserved2", wintypes.DWORD),
            ("dmPanningWidth", wintypes.DWORD),
            ("dmPanningHeight", wintypes.DWORD),
        ]

    user32 = ctypes.WinDLL("user32", use_last_error=True)
    monitor_enum_proc = ctypes.WINFUNCTYPE(
        wintypes.BOOL, wintypes.HMONITOR, wintypes.HDC, ctypes.POINTER(RECT), wintypes.LPARAM
    )
    user32.EnumDisplayMonitors.argtypes = [wintypes.HDC, ctypes.POINTER(RECT), monitor_enum_proc, wintypes.LPARAM]
    user32.EnumDisplayMonitors.restype = wintypes.BOOL
    user32.GetMonitorInfoW.argtypes = [wintypes.HMONITOR, ctypes.POINTER(MONITORINFOEXW)]
    user32.GetMonitorInfoW.restype = wintypes.BOOL
    user32.EnumDisplaySettingsW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, ctypes.POINTER(DEVMODEW)]
    user32.EnumDisplaySettingsW.restype = wintypes.BOOL

    collected: list[dict[str, Any]] = []

    def _cb(hmon, _hdc, _lprect, _lparam):
        info = MONITORINFOEXW()
        info.cbSize = ctypes.sizeof(MONITORINFOEXW)
        if not user32.GetMonitorInfoW(hmon, ctypes.byref(info)):
            return True
        device = info.szDevice
        primary = bool(info.dwFlags & _MONITORINFOF_PRIMARY)

        # DEVMODEW gives physical pixels regardless of calling process DPI awareness.
        dm = DEVMODEW()
        dm.dmSize = ctypes.sizeof(DEVMODEW)
        if user32.EnumDisplaySettingsW(device, _ENUM_CURRENT_SETTINGS, ctypes.byref(dm)) and dm.dmPelsWidth > 0 and dm.dmPelsHeight > 0:
            x = int(dm.dmPosition.x)
            y = int(dm.dmPosition.y)
            w = int(dm.dmPelsWidth)
            h = int(dm.dmPelsHeight)
        else:
            x = int(info.rcMonitor.left)
            y = int(info.rcMonitor.top)
            w = int(info.rcMonitor.right - info.rcMonitor.left)
            h = int(info.rcMonitor.bottom - info.rcMonitor.top)

        if w > 0 and h > 0:
            collected.append({
                "index": len(collected),
                "device": device,
                "primary": primary,
                "x": x,
                "y": y,
                "width": w,
                "height": h,
                "orientation": "landscape" if w >= h else "portrait",
            })
        return True

    cb = monitor_enum_proc(_cb)
    user32.EnumDisplayMonitors(None, None, cb, 0)
    return collected


def get_monitors() -> list[dict[str, Any]]:
    try:
        win32_mons = _get_monitors_win32()
        if win32_mons:
            return win32_mons
    except Exception as exc:
        _logger.warning("Win32 EnumDisplayMonitors не сработал, пробуем PowerShell: %s", exc)

    ps = r"""
Add-Type -AssemblyName System.Windows.Forms
$i = 0
$out = foreach ($s in [System.Windows.Forms.Screen]::AllScreens) {
  $o = [ordered]@{
    index = $i
    device = $s.DeviceName
    primary = [bool]$s.Primary
    x = $s.Bounds.X
    y = $s.Bounds.Y
    width = $s.Bounds.Width
    height = $s.Bounds.Height
    orientation = if ($s.Bounds.Width -ge $s.Bounds.Height) { 'landscape' } else { 'portrait' }
  }
  $i++
  $o
}
$out | ConvertTo-Json -Compress
"""
    try:
        res = run_powershell(ps, timeout=10)
        raw = res.stdout.strip()
        if not raw:
            return []
        data = json.loads(raw)
        if isinstance(data, dict):
            data = [data]
        return data if isinstance(data, list) else []
    except Exception:
        return [
            {
                "index": 0,
                "device": "DISPLAY1",
                "primary": True,
                "x": 0,
                "y": 0,
                "width": 2560,
                "height": 1440,
                "orientation": "landscape",
            }
        ]


def _set_single_wallpaper_fallback(image_path: str) -> bool:
    if os.name != "nt" or not image_path:
        return False
    user32 = ctypes.windll.user32
    user32.SystemParametersInfoW.argtypes = [wintypes.UINT, wintypes.UINT, wintypes.LPCWSTR, wintypes.UINT]
    user32.SystemParametersInfoW.restype = wintypes.BOOL
    # SPI_SETDESKWALLPAPER = 20, SPIF_UPDATEINIFILE | SPIF_SENDCHANGE = 3
    return bool(user32.SystemParametersInfoW(20, 0, image_path, 3))


def set_wallpapers_dual(primary_path: str | None = None, secondary_path: str | None = None) -> dict[str, Any]:
    """Sets separate wallpapers per monitor using Windows IDesktopWallpaper COM."""
    p_path = ""
    s_path = ""
    if primary_path:
        cand = Path(primary_path).resolve()
        if not cand.is_file():
            return {"ok": False, "error": f"Файл обоев не найден: {cand.name}"}
        p_path = str(cand)
    if secondary_path:
        cand = Path(secondary_path).resolve()
        if not cand.is_file():
            return {"ok": False, "error": f"Файл обоев не найден: {cand.name}"}
        s_path = str(cand)

    if not p_path and not s_path:
        return {"ok": False, "error": "Не указан ни один файл обоев"}

    p_esc = p_path.replace("'", "''")
    s_esc = s_path.replace("'", "''")

    ps = rf"""
$ErrorActionPreference = 'Stop'
$code = @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

namespace CCWallpaper {{
    [StructLayout(LayoutKind.Sequential)]
    public struct RECT {{
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }}

    public enum DesktopWallpaperPosition {{
        Center = 0,
        Tile = 1,
        Stretch = 2,
        Fit = 3,
        Fill = 4,
        Span = 5
    }}

    [ComImport]
    [Guid("B92B56A9-8B55-4E14-9A89-0199BBB6F93B")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IDesktopWallpaper {{
        void SetWallpaper([MarshalAs(UnmanagedType.LPWStr)] string monitorID, [MarshalAs(UnmanagedType.LPWStr)] string wallpaper);
        [return: MarshalAs(UnmanagedType.LPWStr)]
        string GetWallpaper([MarshalAs(UnmanagedType.LPWStr)] string monitorID);
        [return: MarshalAs(UnmanagedType.LPWStr)]
        string GetMonitorDevicePathAt(uint monitorIndex);
        [return: MarshalAs(UnmanagedType.U4)]
        uint GetMonitorDevicePathCount();
        RECT GetMonitorRECT([MarshalAs(UnmanagedType.LPWStr)] string monitorID);
        void SetBackgroundColor(uint color);
        uint GetBackgroundColor();
        void SetPosition(DesktopWallpaperPosition position);
        DesktopWallpaperPosition GetPosition();
    }}

    [ComImport]
    [Guid("C2CF3110-460E-4FC1-B9D0-8A1C0C9CC4BD")]
    public class DesktopWallpaperClass {{}}

    public static class Setter {{
        public static string Apply(string landscapePath, string portraitPath) {{
            object comObj = null;
            try {{
                comObj = new DesktopWallpaperClass();
                var dw = (IDesktopWallpaper)comObj;
                dw.SetPosition(DesktopWallpaperPosition.Fill);
                uint count = dw.GetMonitorDevicePathCount();
                if (count == 0) {{
                    throw new InvalidOperationException("No active monitors reported by IDesktopWallpaper");
                }}
                var logs = new List<string>();
                var errors = new List<string>();
                for (uint i = 0; i < count; i++) {{
                    try {{
                        string id = dw.GetMonitorDevicePathAt(i);
                        RECT r = dw.GetMonitorRECT(id);
                        int w = r.Right - r.Left;
                        int h = r.Bottom - r.Top;
                        bool isLandscape = w >= h;
                        string target = isLandscape ? landscapePath : portraitPath;
                        if (!string.IsNullOrEmpty(target)) {{
                            dw.SetWallpaper(id, target);
                            logs.Add((isLandscape ? "landscape" : "portrait") + ":" + w + "x" + h + "->" + target);
                        }}
                    }} catch (Exception monEx) {{
                        errors.Add("monitor" + i + ":" + monEx.Message);
                    }}
                }}
                if (logs.Count == 0 && errors.Count > 0) {{
                    throw new InvalidOperationException(string.Join("; ", errors));
                }}
                if (errors.Count > 0) {{
                    logs.Add("warnings:" + string.Join("; ", errors));
                }}
                return string.Join("|", logs);
            }} finally {{
                if (comObj != null && Marshal.IsComObject(comObj)) {{
                    Marshal.ReleaseComObject(comObj);
                }}
            }}
        }}
    }}
}}
'@
Add-Type -TypeDefinition $code -Language CSharp
[CCWallpaper.Setter]::Apply('{p_esc}', '{s_esc}')
"""
    try:
        res = run_powershell(ps, timeout=25)
        if res.returncode == 0:
            return {"ok": True, "details": res.stdout.strip()}
        err = (res.stderr or res.stdout).strip()
        _logger.warning("COM IDesktopWallpaper не сработал: %s", err)
        fallback = p_path or s_path
        if _set_single_wallpaper_fallback(fallback):
            return {"ok": True, "details": f"fallback:{fallback}", "warning": err}
        return {"ok": False, "error": err or "Не удалось установить обои"}
    except subprocess.TimeoutExpired:
        _logger.warning("Таймаут при установке обоев через COM")
        fallback = p_path or s_path
        if _set_single_wallpaper_fallback(fallback):
            return {"ok": True, "details": f"fallback:{fallback}", "warning": "timeout"}
        return {"ok": False, "error": "Превышено время ожидания при смене обоев"}
    except Exception as exc:
        _logger.exception("Ошибка установки обоев")
        return {"ok": False, "error": str(exc)}


def show_toast(title: str, message: str) -> None:
    """Shows a lightweight Windows 11 toast notification without extra packages."""
    t_xml = xml_escape(str(title)).replace("'", "''")
    m_xml = xml_escape(str(message)).replace("'", "''")
    ps = rf"""
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
$xml = New-Object Windows.Data.Xml.Dom.XmlDocument
$xml.LoadXml('<toast><visual><binding template="ToastText02"><text id="1">{t_xml}</text><text id="2">{m_xml}</text></binding></visual></toast>')
$toast = [Windows.UI.Notifications.ToastNotification]::new($xml)
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Windows PowerShell').Show($toast)
"""
    try:
        run_powershell(ps, timeout=8)
    except Exception as exc:
        _logger.debug("Не удалось показать уведомление: %s", exc)


def _open_clipboard_with_retry(win32clipboard, retries: int = 3, delay: float = 0.04) -> None:
    last_exc: Exception | None = None
    for attempt in range(max(1, retries)):
        try:
            win32clipboard.OpenClipboard()
            return
        except Exception as exc:
            last_exc = exc
            if attempt + 1 < retries:
                time.sleep(delay)
    if last_exc is not None:
        raise last_exc


def copy_image_to_clipboard(image_path: str | Path) -> dict[str, Any]:
    """Copies an image file to the Windows clipboard as CF_DIB."""
    path = Path(image_path)
    if not path.is_file():
        return {"ok": False, "error": f"Файл картинки не найден: {path.name}"}
    try:
        import win32clipboard

        with Image.open(path) as raw:
            img = raw.convert("RGB")
        with io.BytesIO() as buf:
            img.save(buf, "BMP")
            data = buf.getvalue()[14:]  # strip BMP header for CF_DIB

        _open_clipboard_with_retry(win32clipboard)
        try:
            win32clipboard.EmptyClipboard()
            win32clipboard.SetClipboardData(win32clipboard.CF_DIB, data)
        finally:
            win32clipboard.CloseClipboard()
        return {"ok": True}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


def copy_text_to_clipboard(text: str) -> dict[str, Any]:
    try:
        import win32clipboard

        _open_clipboard_with_retry(win32clipboard)
        try:
            win32clipboard.EmptyClipboard()
            win32clipboard.SetClipboardData(win32clipboard.CF_UNICODETEXT, str(text))
        finally:
            win32clipboard.CloseClipboard()
        return {"ok": True}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


def get_clipboard_text() -> str | None:
    try:
        import win32clipboard

        _open_clipboard_with_retry(win32clipboard, retries=2, delay=0.03)
        try:
            if win32clipboard.IsClipboardFormatAvailable(win32clipboard.CF_UNICODETEXT):
                val = win32clipboard.GetClipboardData(win32clipboard.CF_UNICODETEXT)
                return str(val) if val is not None else None
            return None
        finally:
            win32clipboard.CloseClipboard()
    except Exception:
        return None


def empty_recycle_bin() -> dict[str, Any]:
    try:
        shell32 = ctypes.windll.shell32
        shell32.SHEmptyRecycleBinW.argtypes = [wintypes.HWND, wintypes.LPCWSTR, wintypes.DWORD]
        shell32.SHEmptyRecycleBinW.restype = ctypes.c_long
        # SHERB_NOCONFIRMATION | SHERB_NOPROGRESSUI | SHERB_NOSOUND
        res = int(shell32.SHEmptyRecycleBinW(None, None, 7))
        # 0 = S_OK, -2147418113 = E_UNEXPECTED (already empty)
        return {"ok": res in (0, -2147418113)}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


def clean_temp_files() -> dict[str, Any]:
    temp_dirs = [Path(tempfile.gettempdir())]
    removed = 0
    freed = 0
    for td in temp_dirs:
        if not td.exists():
            continue
        for item in list(td.iterdir()):
            try:
                if item.is_symlink():
                    continue
                if item.is_file():
                    sz = item.stat().st_size
                    item.unlink(missing_ok=True)
                    removed += 1
                    freed += sz
                elif item.is_dir():
                    for sub in list(item.rglob("*")):
                        if sub.is_symlink():
                            continue
                        if sub.is_file():
                            try:
                                sz = sub.stat().st_size
                                sub.unlink(missing_ok=True)
                                removed += 1
                                freed += sz
                            except Exception:
                                pass
                    try:
                        item.rmdir()
                    except Exception:
                        pass
            except Exception:
                pass
    return {"ok": True, "removed": removed, "freed_mb": round(freed / (1024 * 1024), 1)}


def restart_explorer() -> dict[str, Any]:
    try:
        subprocess.run(
            ["taskkill", "/F", "/IM", "explorer.exe"],
            stdin=subprocess.DEVNULL,
            capture_output=True,
            creationflags=NO_WINDOW,
            timeout=8,
        )
        subprocess.Popen(["explorer.exe"])
        return {"ok": True}
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": "Не удалось перезапустить Проводник вовремя"}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


def open_path(path: str | Path) -> dict[str, Any]:
    try:
        raw = str(path).strip()
        if not raw:
            return {"ok": False, "error": "Путь не указан"}
        is_uri = "://" in raw or raw.lower().startswith("ms-")
        if not is_uri:
            p = Path(raw)
            if not p.exists():
                return {"ok": False, "error": f"Путь не найден: {p}"}
            raw = str(p)
        os.startfile(raw)
        return {"ok": True}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


def reveal_in_explorer(path: str | Path) -> dict[str, Any]:
    try:
        raw = str(path).strip()
        if not raw:
            return {"ok": False, "error": "Путь не указан"}
        target = Path(raw).resolve()
        if not target.exists():
            return {"ok": False, "error": f"Файл или папка не найдены: {target.name}"}
        # Exact explorer.exe syntax keeps spaces and Cyrillic intact without shell=True.
        subprocess.Popen(f'explorer.exe /select,"{target}"')
        return {"ok": True}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


def is_fullscreen_foreground() -> bool:
    """Checks whether the foreground window covers its monitor (handles dual monitors & DPI)."""
    if os.name != "nt":
        return False
    try:
        class RECT(ctypes.Structure):
            _fields_ = [
                ("left", ctypes.c_long),
                ("top", ctypes.c_long),
                ("right", ctypes.c_long),
                ("bottom", ctypes.c_long),
            ]

        class MONITORINFO(ctypes.Structure):
            _fields_ = [
                ("cbSize", wintypes.DWORD),
                ("rcMonitor", RECT),
                ("rcWork", RECT),
                ("dwFlags", wintypes.DWORD),
            ]

        user32 = ctypes.windll.user32
        user32.GetForegroundWindow.argtypes = []
        user32.GetForegroundWindow.restype = wintypes.HWND
        user32.IsIconic.argtypes = [wintypes.HWND]
        user32.IsIconic.restype = wintypes.BOOL
        user32.GetClassNameW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
        user32.GetClassNameW.restype = ctypes.c_int
        user32.GetWindowRect.argtypes = [wintypes.HWND, ctypes.POINTER(RECT)]
        user32.GetWindowRect.restype = wintypes.BOOL
        user32.MonitorFromWindow.argtypes = [wintypes.HWND, wintypes.DWORD]
        user32.MonitorFromWindow.restype = wintypes.HMONITOR
        user32.GetMonitorInfoW.argtypes = [wintypes.HMONITOR, ctypes.POINTER(MONITORINFO)]
        user32.GetMonitorInfoW.restype = wintypes.BOOL

        hwnd = user32.GetForegroundWindow()
        if not hwnd or user32.IsIconic(hwnd):
            return False
        class_buf = ctypes.create_unicode_buffer(256)
        user32.GetClassNameW(hwnd, class_buf, 256)
        if class_buf.value in ("Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd"):
            return False

        rect = RECT()
        if not user32.GetWindowRect(hwnd, ctypes.byref(rect)):
            return False
        hmon = user32.MonitorFromWindow(hwnd, _MONITOR_DEFAULTTONEAREST)
        if not hmon:
            return False
        mi = MONITORINFO()
        mi.cbSize = ctypes.sizeof(MONITORINFO)
        if not user32.GetMonitorInfoW(hmon, ctypes.byref(mi)):
            return False
        mr = mi.rcMonitor
        return (
            rect.left <= mr.left
            and rect.top <= mr.top
            and rect.right >= mr.right
            and rect.bottom >= mr.bottom
        )
    except Exception:
        return False


def get_startup_shortcut_path() -> Path:
    appdata = os.environ.get("APPDATA") or str(Path.home() / "AppData" / "Roaming")
    return Path(appdata) / "Microsoft" / "Windows" / "Start Menu" / "Programs" / "Startup" / "Командный центр.lnk"


def is_autostart_enabled() -> bool:
    lnk = get_startup_shortcut_path()
    try:
        return lnk.is_file() and lnk.stat().st_size > 0
    except OSError:
        return False


def set_autostart_enabled(enabled: bool, root_dir: Path | None = None) -> dict[str, Any]:
    """Creates or removes the Startup folder shortcut for launching Command Center on sign-in."""
    lnk = get_startup_shortcut_path()
    try:
        if not enabled:
            lnk.unlink(missing_ok=True)
            return {"ok": True, "enabled": False, "path": str(lnk)}

        import shutil
        import sys

        if getattr(sys, "frozen", False):
            exe_path = Path(sys.executable).resolve()
            base = exe_path.parent
            pyw_path = str(exe_path)
            arg_str = ""
        else:
            base = Path(root_dir).resolve() if root_dir else Path(__file__).resolve().parent.parent
            launch_path = base / "launch.pyw"
            if not launch_path.is_file():
                return {"ok": False, "error": f"Не найден файл запуска: {launch_path}"}
            py_exe = Path(sys.executable)
            pyw_cand = py_exe.parent / "pythonw.exe"
            pyw_path = str(pyw_cand if pyw_cand.exists() else (shutil.which("pythonw") or py_exe))
            arg_str = f'"{launch_path}"'
        icon_path = base / "assets" / "app_icon.ico"

        lnk.parent.mkdir(parents=True, exist_ok=True)
        lnk_esc = str(lnk).replace("'", "''")
        tgt_esc = pyw_path.replace("'", "''")
        arg_esc = arg_str.replace("'", "''")
        cwd_esc = str(base).replace("'", "''")
        icon_line = ""
        if icon_path.is_file():
            ico_esc = f"{icon_path},0".replace("'", "''")
            icon_line = f"$sc.IconLocation = '{ico_esc}'; "

        ps = (
            "$ErrorActionPreference = 'Stop'; "
            "$ws = New-Object -ComObject WScript.Shell; "
            f"$sc = $ws.CreateShortcut('{lnk_esc}'); "
            f"$sc.TargetPath = '{tgt_esc}'; "
            f"$sc.Arguments = '{arg_esc}'; "
            f"$sc.WorkingDirectory = '{cwd_esc}'; "
            f"{icon_line}"
            "$sc.Description = 'Командный центр — автозапуск'; "
            "$sc.Save(); "
            f"if (-not (Test-Path -LiteralPath '{lnk_esc}')) {{ throw 'Ярлык не сохранился' }}; "
            f"$chk = $ws.CreateShortcut('{lnk_esc}'); "
            "if (-not $chk.TargetPath) { throw 'Пустой путь цели в ярлыке' }"
        )
        res = run_powershell(ps, timeout=12)
        if res.returncode != 0 or not is_autostart_enabled():
            return {"ok": False, "error": (res.stderr or res.stdout or "Не удалось создать ярлык автозапуска").strip()}
        return {"ok": True, "enabled": True, "path": str(lnk)}
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": "Превышено время ожидания при настройке автозапуска"}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


def power_action(action: str) -> dict[str, Any]:
    try:
        if action == "lock":
            ctypes.windll.user32.LockWorkStation()
        elif action == "sleep":
            res = run_powershell(
                "Add-Type -AssemblyName System.Windows.Forms; "
                "[System.Windows.Forms.Application]::SetSuspendState('Suspend', $false, $false)",
                timeout=10,
            )
            if res.returncode != 0:
                return {"ok": False, "error": (res.stderr or "Не удалось усыпить ПК").strip()}
        elif action == "shutdown_cancel":
            subprocess.run(
                ["shutdown", "/a"],
                stdin=subprocess.DEVNULL,
                capture_output=True,
                creationflags=NO_WINDOW,
                timeout=8,
            )
        elif action.startswith("shutdown_"):
            raw_mins = action.split("_", 1)[1]
            mins = max(1, min(10080, int(raw_mins)))
            res = subprocess.run(
                ["shutdown", "/s", "/t", str(mins * 60)],
                stdin=subprocess.DEVNULL,
                capture_output=True,
                creationflags=NO_WINDOW,
                timeout=8,
            )
            if res.returncode != 0:
                return {"ok": False, "error": "Не удалось запланировать выключение"}
        else:
            return {"ok": False, "error": "Неизвестное действие"}
        return {"ok": True}
    except ValueError:
        return {"ok": False, "error": "Некорректное время для выключения"}
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": "Команда питания не ответила вовремя"}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}
