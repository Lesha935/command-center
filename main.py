from __future__ import annotations

import ctypes
import os
import sys
import threading
import time
from ctypes import wintypes

# Crisp Per-Monitor v2 DPI awareness on Windows before creating any window
if os.name == "nt":
    try:
        _user32 = ctypes.windll.user32
        _user32.SetProcessDpiAwarenessContext.argtypes = [wintypes.HANDLE]
        _user32.SetProcessDpiAwarenessContext.restype = wintypes.BOOL
        if not _user32.SetProcessDpiAwarenessContext(wintypes.HANDLE(-4)):
            raise OSError("SetProcessDpiAwarenessContext returned false")
    except Exception:
        try:
            ctypes.windll.shcore.SetProcessDpiAwareness(2)
        except Exception:
            try:
                ctypes.windll.user32.SetProcessDPIAware()
            except Exception:
                pass

import pystray
import webview
from PIL import Image

from backend.api import CommandCenterAPI, LocalMediaServer
from config import APP_NAME, ASSETS_DIR, WEB_DIR, ensure_dirs, load_settings, setup_logging

# Under --noconsole / pythonw.exe stdout/stderr may be None.
if sys.stdout is None:
    try:
        sys.stdout = open(os.devnull, "w", encoding="utf-8")
    except OSError:
        pass
if sys.stderr is None:
    try:
        sys.stderr = open(os.devnull, "w", encoding="utf-8")
    except OSError:
        pass

_SINGLETON_MUTEX_NAME = "Local\\CommandCenter_Lyosha_Singleton"
_ERROR_ALREADY_EXISTS = 183
_SW_SHOW = 5
_SW_RESTORE = 9


def _install_crash_hooks(logger) -> None:
    def _sys_hook(exc_type, exc_value, exc_tb) -> None:
        if issubclass(exc_type, KeyboardInterrupt):
            return
        logger.critical("Неперехваченная ошибка приложения", exc_info=(exc_type, exc_value, exc_tb))

    def _thread_hook(args: threading.ExceptHookArgs) -> None:
        if args.exc_type is SystemExit:
            return
        tname = args.thread.name if args.thread else "unknown"
        logger.error(
            "Неперехваченная ошибка в потоке %s",
            tname,
            exc_info=(args.exc_type, args.exc_value, args.exc_traceback),
        )

    sys.excepthook = _sys_hook
    threading.excepthook = _thread_hook


def _acquire_single_instance_mutex() -> int | None:
    """Acquires the Windows singleton mutex. Returns handle, 0 if failed softly, or None if already running."""
    if os.name != "nt":
        return 1
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.CreateMutexW.argtypes = [wintypes.LPVOID, wintypes.BOOL, wintypes.LPCWSTR]
    kernel32.CreateMutexW.restype = wintypes.HANDLE
    kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
    kernel32.CloseHandle.restype = wintypes.BOOL

    handle = kernel32.CreateMutexW(None, False, _SINGLETON_MUTEX_NAME)
    err = ctypes.get_last_error()
    if not handle:
        return 0
    if err == _ERROR_ALREADY_EXISTS:
        kernel32.CloseHandle(handle)
        return None
    return int(handle)


def _release_single_instance_mutex(handle: int | None) -> None:
    if os.name != "nt" or not handle:
        return
    try:
        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
        kernel32.CloseHandle.restype = wintypes.BOOL
        kernel32.CloseHandle(wintypes.HANDLE(handle))
    except Exception:
        pass


def _focus_existing_window(title: str, retries: int = 10) -> bool:
    """Finds an existing window by title, restores it if minimized/hidden, and focuses it."""
    if os.name != "nt":
        return False
    user32 = ctypes.WinDLL("user32", use_last_error=True)
    user32.FindWindowW.argtypes = [wintypes.LPCWSTR, wintypes.LPCWSTR]
    user32.FindWindowW.restype = wintypes.HWND
    user32.IsIconic.argtypes = [wintypes.HWND]
    user32.IsIconic.restype = wintypes.BOOL
    user32.IsWindowVisible.argtypes = [wintypes.HWND]
    user32.IsWindowVisible.restype = wintypes.BOOL
    user32.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
    user32.ShowWindow.restype = wintypes.BOOL
    user32.BringWindowToTop.argtypes = [wintypes.HWND]
    user32.BringWindowToTop.restype = wintypes.BOOL
    user32.SetForegroundWindow.argtypes = [wintypes.HWND]
    user32.SetForegroundWindow.restype = wintypes.BOOL

    hwnd = 0
    attempts = max(1, int(retries))
    for i in range(attempts):
        hwnd = user32.FindWindowW(None, title)
        if hwnd:
            break
        if i + 1 < attempts:
            time.sleep(0.1)
    if not hwnd:
        return False

    try:
        if user32.IsIconic(hwnd):
            user32.ShowWindow(hwnd, _SW_RESTORE)
        elif not user32.IsWindowVisible(hwnd):
            user32.ShowWindow(hwnd, _SW_SHOW)
        else:
            user32.ShowWindow(hwnd, _SW_SHOW)
        user32.BringWindowToTop(hwnd)
        user32.SetForegroundWindow(hwnd)
        return True
    except Exception:
        return False


def _load_tray_icon() -> Image.Image:
    p = ASSETS_DIR / "app_icon.png"
    if p.exists():
        try:
            with Image.open(p) as im:
                return im.convert("RGBA").resize((64, 64), Image.Resampling.LANCZOS)
        except Exception:
            pass
    return Image.new("RGBA", (64, 64), (56, 210, 255, 255))


def main() -> None:
    # When bundled as a single .exe, live wallpaper runs as a child process via --live-wallpaper <port>.
    if "--live-wallpaper" in sys.argv[1:]:
        idx = sys.argv.index("--live-wallpaper")
        port_arg = sys.argv[idx + 1] if idx + 1 < len(sys.argv) else "0"
        sys.argv = [sys.argv[0], port_arg]
        import live_wallpaper

        live_wallpaper.main()
        return

    mutex_handle = _acquire_single_instance_mutex()
    if mutex_handle is None:
        _focus_existing_window(APP_NAME)
        return

    ensure_dirs()
    logger = setup_logging()
    _install_crash_hooks(logger)
    if mutex_handle == 0:
        logger.warning("Не удалось создать именованный мьютекс — продолжаем запуск")
    logger.info("Запуск «%s» (PID=%s)", APP_NAME, os.getpid())

    media_server: LocalMediaServer | None = None
    api: CommandCenterAPI | None = None
    tray_ref: dict[str, pystray.Icon | None] = {"icon": None}
    tray_thread_ref: dict[str, threading.Thread | None] = {"thread": None}
    tray_lock = threading.Lock()
    state_lock = threading.Lock()
    state = {"quitting": False, "shutdown_done": False}

    def stop_tray(join_timeout: float = 0.0) -> None:
        with tray_lock:
            icon = tray_ref.get("icon")
            tray_ref["icon"] = None
            t = tray_thread_ref.get("thread")
        if icon is not None:
            try:
                icon.stop()
            except Exception as exc:
                logger.warning("Ошибка остановки значка в трее: %s", exc)
        if join_timeout > 0 and t is not None and t.is_alive() and threading.current_thread() is not t:
            t.join(timeout=join_timeout)

    def shutdown(join_tray: bool = False) -> None:
        with state_lock:
            state["quitting"] = True
            already_done = state["shutdown_done"]
            state["shutdown_done"] = True
        if not already_done:
            if api is not None:
                try:
                    api.stop_services()
                except Exception:
                    logger.exception("Ошибка остановки сервисов")
            if media_server is not None and hasattr(media_server, "stop"):
                try:
                    media_server.stop()
                except Exception:
                    logger.exception("Ошибка остановки локального медиа-сервера")
        stop_tray(join_timeout=1.5 if join_tray else 0.0)

    try:
        index_path = (WEB_DIR / "index.html").resolve()
        if not index_path.is_file():
            logger.critical("Не найден файл интерфейса: %s", index_path)
            return

        media_server = LocalMediaServer()
        media_server.start()

        api = CommandCenterAPI(media_server)
        api.start_services()

        window = webview.create_window(
            title=APP_NAME,
            url=str(index_path),
            js_api=api,
            width=1360,
            height=860,
            min_size=(940, 620),
            background_color="#000000",
            resizable=True,
            text_select=True,
        )
        api.bind_window(window)

        def show_window(_icon=None, _item=None) -> None:
            try:
                window.show()
                window.restore()
                _focus_existing_window(APP_NAME, retries=1)
            except Exception as exc:
                logger.warning("Не удалось показать окно из трея: %s", exc)

        def toggle_live(_icon=None, _item=None) -> None:
            try:
                if api is None:
                    return
                running = api.is_live_wallpaper_running()
                api.set_live_wallpaper(not running)
            except Exception:
                logger.exception("Ошибка переключения живых обоев из трея")

        def quit_app(_icon=None, _item=None) -> None:
            logger.info("Запрос выхода из трея")
            shutdown(join_tray=False)
            try:
                window.destroy()
            except Exception:
                logger.exception("Ошибка закрытия окна при выходе")
                _release_single_instance_mutex(mutex_handle)
                os._exit(0)

        def on_closing() -> bool:
            with state_lock:
                if state["quitting"]:
                    return True
            if load_settings().get("minimize_to_tray", True):
                try:
                    window.hide()
                    return False
                except Exception as exc:
                    logger.warning("Не удалось свернуть окно в трей (%s) — закрываем", exc)
            logger.info("Закрытие окна — завершение работы")
            shutdown(join_tray=False)
            return True

        window.events.closing += on_closing

        def run_tray() -> None:
            try:
                menu = pystray.Menu(
                    pystray.MenuItem("Открыть Командный центр", show_window, default=True),
                    pystray.MenuItem("Живые обои (вкл/выкл)", toggle_live),
                    pystray.Menu.SEPARATOR,
                    pystray.MenuItem("Выход", quit_app),
                )
                icon = pystray.Icon("CommandCenter", _load_tray_icon(), APP_NAME, menu)
                with tray_lock:
                    if state["quitting"]:
                        return
                    tray_ref["icon"] = icon
                icon.run()
            except Exception:
                logger.exception("Ошибка в потоке значка трея")

        tray_thread = threading.Thread(target=run_tray, name="cc-tray", daemon=True)
        with tray_lock:
            tray_thread_ref["thread"] = tray_thread
        tray_thread.start()

        webview.start(debug=False, gui="edgechromium")
    except Exception:
        logger.exception("Критическая ошибка главного цикла")
        raise
    finally:
        shutdown(join_tray=True)
        _release_single_instance_mutex(mutex_handle)
        logger.info("«%s» завершён", APP_NAME)


if __name__ == "__main__":
    main()
