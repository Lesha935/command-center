from __future__ import annotations

import json
import os
import subprocess
import tempfile
import threading
import time
import uuid
from pathlib import Path
from typing import Any, Callable

from backend.win_utils import clean_temp_files, empty_recycle_bin, open_path, power_action, restart_explorer
from config import GAMES_FILE, NO_WINDOW, read_json

ALLOWED_QUICK_ACTIONS = frozenset(
    {
        "recycle_bin",
        "clean_temp",
        "restart_explorer",
        "open_downloads",
        "open_desktop",
        "open_mods",
        "open_oge",
        "open_taskmgr",
        "open_sound",
        "snip",
        "lock",
        "sleep",
        "shutdown_cancel",
        "shutdown_15",
        "shutdown_30",
        "shutdown_60",
    }
)
_URL_PREFIXES = ("http://", "https://", "steam://", "ms-")
_FORBIDDEN_SUBSTR = "discord-voice-bot"


def _atomic_write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(data, ensure_ascii=False, indent=2)
    tmp_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=str(path.parent),
            prefix=f".{path.name}.",
            suffix=".tmp",
            delete=False,
        ) as fh:
            tmp_path = Path(fh.name)
            fh.write(payload)
            fh.flush()
            try:
                os.fsync(fh.fileno())
            except OSError:
                pass
        last_err: OSError | None = None
        for attempt in range(3):
            try:
                os.replace(str(tmp_path), str(path))
                tmp_path = None
                return
            except PermissionError as exc:
                last_err = exc
                if attempt < 2:
                    time.sleep(0.05 * (attempt + 1))
        if last_err is not None:
            raise last_err
    finally:
        if tmp_path is not None:
            try:
                tmp_path.unlink(missing_ok=True)
            except OSError:
                pass


def _is_forbidden_path(target: str) -> bool:
    norm = str(target or "").replace("/", "\\").strip().casefold()
    if not norm:
        return False
    if f"d:\\{_FORBIDDEN_SUBSTR}" in norm or f"\\{_FORBIDDEN_SUBSTR}\\" in norm or norm.endswith(f"\\{_FORBIDDEN_SUBSTR}"):
        return True
    return False


def _is_url_target(target: str, kind: str = "") -> bool:
    t = str(target or "").strip().casefold()
    return t.startswith(_URL_PREFIXES) or (kind == "url" and "://" in t)


def _check_item_exists(item: dict[str, Any]) -> bool:
    target = str(item.get("target") or "").strip()
    kind = str(item.get("kind") or "")
    if not target or _is_forbidden_path(target):
        return False
    if _is_url_target(target, kind):
        return target.casefold().startswith(_URL_PREFIXES)
    try:
        return Path(target).exists()
    except OSError:
        return False


def _enrich_item(item: dict[str, Any]) -> dict[str, Any]:
    out = dict(item)
    out["exists"] = _check_item_exists(out)
    return out


def _strip_ephemeral(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    cleaned: list[dict[str, Any]] = []
    for item in items:
        row = {k: v for k, v in item.items() if k != "exists"}
        cleaned.append(row)
    return cleaned


def _run_with_timeout(fn: Callable[[], dict[str, Any]], timeout: float = 15.0, label: str = "команда") -> dict[str, Any]:
    result: dict[str, Any] = {}
    error: list[BaseException] = []

    def _worker() -> None:
        try:
            res = fn()
            if isinstance(res, dict):
                result.update(res)
            else:
                result["ok"] = bool(res)
        except BaseException as exc:
            error.append(exc)

    th = threading.Thread(target=_worker, daemon=True)
    th.start()
    th.join(timeout=timeout)
    if th.is_alive():
        return {"ok": False, "error": f"Действие «{label}» не ответило вовремя — попробуй ещё раз"}
    if error:
        return {"ok": False, "error": f"Не удалось выполнить «{label}»: {error[0]}"}
    return result


def _scan_default_games() -> list[dict[str, Any]]:
    games: list[dict[str, Any]] = []
    candidates: list[tuple[str, str, str, str, str]] = [
        ("Minecraft (TLauncher)", "minecraft", r"D:\munecraft", "folder", "🎮"),
        ("Minecraft папка", "minecraft", r"D:\Minecraft", "folder", "🧊"),
        ("Steam", "steam", r"C:\Program Files (x86)\Steam\steam.exe", "exe", "🎯"),
        ("Steam Library", "steam", r"D:\SteamLibrary", "folder", "🕹️"),
        ("Epic Games", "epic", r"C:\Program Files\Epic Games", "folder", "⚡"),
        ("Bigfoot", "game", r"D:\Bigfoot", "folder", "👣"),
        ("REANIMAL", "game", r"D:\REANIMAL", "folder", "🌙"),
    ]
    local_app_data = os.environ.get("LOCALAPPDATA", "").strip()
    if local_app_data:
        candidates.append(
            ("Discord", "app", str(Path(local_app_data) / "Discord" / "Update.exe"), "discord", "💬")
        )

    for name, cat, path_s, kind, icon in candidates:
        if _is_forbidden_path(path_s):
            continue
        p = Path(path_s)
        try:
            if not p.exists():
                continue
        except OSError:
            continue
        launch = str(p)
        if kind == "folder" and name in ("Bigfoot", "REANIMAL"):
            try:
                exes = [f for f in p.glob("*.exe") if "unins" not in f.name.lower()]
                if exes:
                    launch = str(exes[0])
                    kind = "exe"
            except OSError:
                pass
        games.append(
            {
                "id": uuid.uuid4().hex[:8],
                "name": name,
                "category": cat,
                "target": launch,
                "kind": kind,
                "icon": icon,
                "builtin": True,
            }
        )
    return games


class LauncherService:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        raw = read_json(GAMES_FILE, None)
        if isinstance(raw, list) and raw:
            self._items: list[dict[str, Any]] = [
                {k: v for k, v in x.items() if k != "exists"}
                for x in raw
                if isinstance(x, dict) and not _is_forbidden_path(str(x.get("target") or ""))
            ]
        else:
            self._items = _scan_default_games()
            _atomic_write_json(GAMES_FILE, _strip_ephemeral(self._items))

    def list_items(self) -> list[dict[str, Any]]:
        with self._lock:
            return [_enrich_item(x) for x in self._items]

    def rescan(self) -> list[dict[str, Any]]:
        with self._lock:
            custom = [dict(x) for x in self._items if not x.get("builtin")]
            existing_ids = {
                str(x.get("target") or "").casefold(): str(x.get("id") or "")
                for x in self._items
                if x.get("builtin") and x.get("id")
            }
            scanned = _scan_default_games()
            for item in scanned:
                prev_id = existing_ids.get(str(item.get("target") or "").casefold())
                if prev_id:
                    item["id"] = prev_id
            self._items = scanned + custom
            _atomic_write_json(GAMES_FILE, _strip_ephemeral(self._items))
            return [_enrich_item(x) for x in self._items]

    def add_item(self, name: str, target: str, category: str = "custom", icon: str = "🚀") -> dict[str, Any]:
        clean_name = ("" if name is None else str(name)).strip()
        clean_target = ("" if target is None else str(target)).strip().strip('"')
        if not clean_name or not clean_target:
            return {"ok": False, "error": "Укажи название и путь или ссылку"}
        if _is_forbidden_path(clean_target):
            return {"ok": False, "error": "Эта папка защищена и не может быть добавлена"}
        kind = "url" if clean_target.casefold().startswith(("http://", "https://", "steam://")) else "exe"
        item = {
            "id": uuid.uuid4().hex[:8],
            "name": clean_name,
            "category": (str(category).strip() if category else "custom") or "custom",
            "target": clean_target,
            "kind": kind,
            "icon": (str(icon).strip() if icon else "🚀") or "🚀",
            "builtin": False,
        }
        with self._lock:
            self._items.append(item)
            _atomic_write_json(GAMES_FILE, _strip_ephemeral(self._items))
            return {"ok": True, "item": _enrich_item(item), "items": [_enrich_item(x) for x in self._items]}

    def delete_item(self, item_id: str) -> dict[str, Any]:
        with self._lock:
            self._items = [x for x in self._items if x.get("id") != item_id]
            _atomic_write_json(GAMES_FILE, _strip_ephemeral(self._items))
            return {"ok": True, "items": [_enrich_item(x) for x in self._items]}

    def launch(self, item_id: str) -> dict[str, Any]:
        with self._lock:
            item = next((dict(x) for x in self._items if x.get("id") == item_id), None)
        if not item:
            return {"ok": False, "error": "Элемент не найден"}
        target = str(item.get("target") or "").strip()
        kind = str(item.get("kind") or "exe")
        if not target:
            return {"ok": False, "error": "Путь для запуска пуст"}
        if _is_forbidden_path(target):
            return {"ok": False, "error": "Доступ к этой папке запрещён"}
        try:
            if kind == "discord":
                p = Path(target)
                if not p.is_file():
                    return {"ok": False, "error": f"Файл не найден: {target}"}
                subprocess.Popen([str(p), "--processStart", "Discord.exe"], cwd=str(p.parent), creationflags=NO_WINDOW)
                return {"ok": True}
            if kind == "url":
                if not target.casefold().startswith(("http://", "https://", "steam://")):
                    return {"ok": False, "error": "Неподдерживаемая ссылка"}
                os.startfile(target)
                return {"ok": True}
            p = Path(target)
            if not p.exists():
                return {"ok": False, "error": f"Путь не найден: {target}"}
            if p.is_file():
                subprocess.Popen([str(p)], cwd=str(p.parent))
            else:
                os.startfile(str(p))
            return {"ok": True}
        except PermissionError:
            return {"ok": False, "error": "Нет прав для запуска этого файла"}
        except OSError:
            return {"ok": False, "error": f"Не удалось запустить: {target}"}
        except Exception:
            return {"ok": False, "error": "Не удалось запустить элемент"}

    @staticmethod
    def _open_existing_folder(path: Path, label: str) -> dict[str, Any]:
        if _is_forbidden_path(str(path)):
            return {"ok": False, "error": "Доступ к этой папке запрещён"}
        try:
            if not path.exists():
                return {"ok": False, "error": f"Папка «{label}» не найдена"}
        except OSError:
            return {"ok": False, "error": f"Не удалось проверить папку «{label}»"}
        res = open_path(path)
        if not res.get("ok"):
            return {"ok": False, "error": f"Не удалось открыть папку «{label}»"}
        return {"ok": True}

    def quick_action(self, action: str) -> dict[str, Any]:
        act = action.strip() if isinstance(action, str) else ""
        if act not in ALLOWED_QUICK_ACTIONS:
            return {"ok": False, "error": "Неизвестное или недопустимое действие"}

        if act == "recycle_bin":
            res = _run_with_timeout(empty_recycle_bin, timeout=15.0, label="Очистка корзины")
            return res if res.get("ok") else {"ok": False, "error": res.get("error") or "Не удалось очистить корзину"}
        if act == "clean_temp":
            res = _run_with_timeout(clean_temp_files, timeout=20.0, label="Очистка временных файлов")
            return res if res.get("ok") else {"ok": False, "error": res.get("error") or "Не удалось очистить временные файлы"}
        if act == "restart_explorer":
            res = _run_with_timeout(restart_explorer, timeout=15.0, label="Перезапуск Проводника")
            return res if res.get("ok") else {"ok": False, "error": res.get("error") or "Не удалось перезапустить Проводник"}
        if act == "open_downloads":
            return _run_with_timeout(
                lambda: self._open_existing_folder(Path.home() / "Downloads", "Загрузки"),
                timeout=8.0,
                label="Загрузки",
            )
        if act == "open_desktop":
            od_desktop = Path.home() / "OneDrive" / "Desktop"
            desktop = od_desktop if od_desktop.exists() else (Path.home() / "Desktop")
            return _run_with_timeout(
                lambda: self._open_existing_folder(desktop, "Рабочий стол"),
                timeout=8.0,
                label="Рабочий стол",
            )
        if act == "open_mods":
            return _run_with_timeout(
                lambda: self._open_existing_folder(Path(r"D:\munecraft\mods"), "Моды Minecraft"),
                timeout=8.0,
                label="Моды Minecraft",
            )
        if act == "open_oge":
            return _run_with_timeout(
                lambda: self._open_existing_folder(Path(r"C:\Users\User\OneDrive\Desktop\ОГЭ-материалы"), "ОГЭ-материалы"),
                timeout=8.0,
                label="ОГЭ-материалы",
            )
        if act == "open_taskmgr":
            def _open_tm() -> dict[str, Any]:
                subprocess.Popen(["taskmgr.exe"], creationflags=NO_WINDOW)
                return {"ok": True}
            return _run_with_timeout(_open_tm, timeout=8.0, label="Диспетчер задач")
        if act == "open_sound":
            def _open_snd() -> dict[str, Any]:
                subprocess.Popen(["control.exe", "mmsys.cpl"], creationflags=NO_WINDOW)
                return {"ok": True}
            return _run_with_timeout(_open_snd, timeout=8.0, label="Настройки звука")
        if act == "snip":
            def _open_snip() -> dict[str, Any]:
                os.startfile("ms-screenclip:")
                return {"ok": True}
            return _run_with_timeout(_open_snip, timeout=8.0, label="Скриншот области")
        res = _run_with_timeout(lambda: power_action(act), timeout=12.0, label="Питание")
        return res if res.get("ok") else {"ok": False, "error": res.get("error") or "Не удалось выполнить команду питания"}
