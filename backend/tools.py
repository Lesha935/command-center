from __future__ import annotations

import json
import os
import tempfile
import threading
import time
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any

from backend.win_utils import copy_text_to_clipboard, get_clipboard_text
from config import CLIPBOARD_FILE, NOTES_FILE, load_settings, read_json

MAX_CLIPBOARD_LEN = 8000
MAX_CLIPBOARD_ITEMS = 80
_RAW_CLIPBOARD_SCAN_CAP = MAX_CLIPBOARD_LEN * 2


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


def _normalize_clipboard_text(text: str | None) -> str:
    if not isinstance(text, str):
        return ""
    # Pre-slice before splitting lines so multi-MB clipboard dumps stay O(MAX_CLIPBOARD_LEN)
    sample = text.lstrip()
    if len(sample) > _RAW_CLIPBOARD_SCAN_CAP:
        sample = sample[:_RAW_CLIPBOARD_SCAN_CAP]
    normalized = sample.replace("\r\n", "\n").replace("\r", "\n").strip()
    if not normalized:
        return ""
    lines = [line.rstrip() for line in normalized.split("\n")]
    collapsed: list[str] = []
    blank_run = 0
    for line in lines:
        if not line:
            blank_run += 1
            if blank_run <= 1:
                collapsed.append("")
        else:
            blank_run = 0
            collapsed.append(line)
    out = "\n".join(collapsed)
    if len(out) > MAX_CLIPBOARD_LEN:
        out = out[:MAX_CLIPBOARD_LEN].rstrip()
    return out


def _cap_clipboard_history(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if len(items) <= MAX_CLIPBOARD_ITEMS:
        return items
    pinned_count = sum(1 for item in items if item.get("pinned"))
    if pinned_count == 0:
        return items[:MAX_CLIPBOARD_ITEMS]
    kept: list[dict[str, Any]] = []
    unpinned_budget = max(0, MAX_CLIPBOARD_ITEMS - pinned_count)
    hard_cap = max(MAX_CLIPBOARD_ITEMS, pinned_count)
    for item in items:
        if item.get("pinned"):
            if len(kept) < hard_cap:
                kept.append(item)
        elif unpinned_budget > 0:
            kept.append(item)
            unpinned_budget -= 1
    return kept


def _clean_note_title(title: Any, text: str) -> str:
    raw_title = title if isinstance(title, str) else ("" if title is None else str(title))
    clean = raw_title.strip()
    if clean:
        return clean
    first_line = next((ln.strip() for ln in text.splitlines() if ln.strip()), "")
    if first_line:
        compact = " ".join(first_line.split())
        if len(compact) > 48:
            return compact[:47].rstrip() + "…"
        return compact
    return "Без названия"


def _sanitize_loaded_clip(raw_clip: Any) -> list[dict[str, Any]]:
    if not isinstance(raw_clip, list):
        return []
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    for entry in raw_clip:
        if not isinstance(entry, dict):
            continue
        norm = _normalize_clipboard_text(entry.get("text"))
        if not norm or norm in seen:
            continue
        seen.add(norm)
        item = dict(entry)
        item["id"] = str(item.get("id") or uuid.uuid4().hex[:8])
        item["text"] = norm
        item["time"] = str(item.get("time") or "")
        if "pinned" in entry:
            item["pinned"] = bool(entry.get("pinned"))
        out.append(item)
    return _cap_clipboard_history(out)


def _sanitize_loaded_notes(raw_notes: Any, fallback: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not isinstance(raw_notes, list):
        return [dict(n) for n in fallback]
    out: list[dict[str, Any]] = []
    for entry in raw_notes:
        if not isinstance(entry, dict):
            continue
        item = dict(entry)
        txt = item.get("text") if isinstance(item.get("text"), str) else ("" if item.get("text") is None else str(item.get("text")))
        item["id"] = str(item.get("id") or uuid.uuid4().hex[:8])
        item["title"] = _clean_note_title(item.get("title"), txt)
        item["text"] = txt
        item["updated"] = str(item.get("updated") or datetime.now().strftime("%d.%m %H:%M"))
        if "pinned" in entry:
            item["pinned"] = bool(entry.get("pinned"))
        out.append(item)
    return out


class ToolsService:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        default_notes = [
            {
                "id": "n1",
                "title": "Идеи к Новому году",
                "text": "Поставить живые новогодние обои на оба экрана и накидать цели на 2027.",
                "updated": datetime.now().strftime("%d.%m %H:%M"),
            }
        ]
        raw_notes = read_json(NOTES_FILE, default_notes)
        self._notes: list[dict[str, Any]] = _sanitize_loaded_notes(raw_notes, default_notes)
        raw_clip = read_json(CLIPBOARD_FILE, [])
        self._clipboard: list[dict[str, Any]] = _sanitize_loaded_clip(raw_clip)
        self._running = False
        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None
        self._last_seen = ""

    def start_clipboard_watcher(self) -> None:
        with self._lock:
            if self._running:
                return
            self._running = True
            self._stop_event.clear()
        try:
            initial = _normalize_clipboard_text(get_clipboard_text())
        except Exception:
            initial = ""
        with self._lock:
            if not self._running or self._stop_event.is_set():
                return
            self._last_seen = initial
            self._thread = threading.Thread(target=self._loop, daemon=True)
            self._thread.start()

    def stop_clipboard_watcher(self) -> None:
        with self._lock:
            self._running = False
            self._stop_event.set()
            thread = self._thread
            self._thread = None
        if thread is not None and thread is not threading.current_thread():
            try:
                thread.join(timeout=1.5)
            except Exception:
                pass

    def _loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                if load_settings().get("clipboard_capture", True):
                    norm = _normalize_clipboard_text(get_clipboard_text())
                    if norm:
                        with self._lock:
                            is_new = norm != self._last_seen
                            if is_new:
                                self._last_seen = norm
                        if is_new:
                            self._push_clipboard(norm)
            except Exception:
                pass
            self._stop_event.wait(1.2)

    def _push_clipboard(self, text: str) -> None:
        clean = _normalize_clipboard_text(text)
        if not clean:
            return
        now_ts = datetime.now().strftime("%d.%m %H:%M")
        with self._lock:
            if self._clipboard and _normalize_clipboard_text(self._clipboard[0].get("text")) == clean:
                return
            existing: dict[str, Any] | None = None
            rest: list[dict[str, Any]] = []
            for item in self._clipboard:
                if existing is None and _normalize_clipboard_text(item.get("text")) == clean:
                    existing = dict(item)
                elif _normalize_clipboard_text(item.get("text")) != clean:
                    rest.append(dict(item))
            if existing is not None:
                # Move existing duplicate to top while preserving id and pinned flag
                existing["text"] = clean
                existing["time"] = now_ts
                if "pinned" in existing:
                    existing["pinned"] = bool(existing["pinned"])
                entry = existing
            else:
                entry = {
                    "id": uuid.uuid4().hex[:8],
                    "text": clean,
                    "time": now_ts,
                }
            updated = _cap_clipboard_history([entry, *rest])
            _atomic_write_json(CLIPBOARD_FILE, updated)
            self._clipboard = updated

    # --- Clipboard ---
    def list_clipboard(self, search: str = "") -> list[dict[str, Any]]:
        q_cf = (search if isinstance(search, str) else "").strip().casefold()
        with self._lock:
            if not q_cf:
                return [dict(c) for c in self._clipboard]
            return [
                dict(c)
                for c in self._clipboard
                if q_cf in str(c.get("text") or "").casefold()
            ]

    def copy_clip_item(self, item_id: str) -> dict[str, Any]:
        if not isinstance(item_id, str) or not item_id.strip():
            return {"ok": False, "error": "Запись не найдена"}
        with self._lock:
            found = next((c for c in self._clipboard if c.get("id") == item_id), None)
            if not found:
                return {"ok": False, "error": "Запись не найдена"}
            text = str(found.get("text") or "")
            prev_seen = self._last_seen
            self._last_seen = _normalize_clipboard_text(text)
        res = copy_text_to_clipboard(text)
        if not res.get("ok"):
            with self._lock:
                self._last_seen = prev_seen
        return res

    def delete_clip_item(self, item_id: str) -> dict[str, Any]:
        if not isinstance(item_id, str) or not item_id.strip():
            return {"ok": True}
        with self._lock:
            updated = [dict(c) for c in self._clipboard if c.get("id") != item_id]
            if len(updated) != len(self._clipboard):
                _atomic_write_json(CLIPBOARD_FILE, updated)
                self._clipboard = updated
            return {"ok": True}

    def clear_clipboard_history(self) -> dict[str, Any]:
        with self._lock:
            if self._clipboard:
                _atomic_write_json(CLIPBOARD_FILE, [])
                self._clipboard = []
            return {"ok": True}

    # --- Quick notes ---
    def list_notes(self, search: str = "") -> list[dict[str, Any]]:
        q_cf = (search if isinstance(search, str) else "").strip().casefold()
        with self._lock:
            rows = [dict(n) for n in self._notes]
        if q_cf:
            rows = [
                n
                for n in rows
                if q_cf in str(n.get("title") or "").casefold()
                or q_cf in str(n.get("text") or "").casefold()
            ]
        # Keep pinned notes safely on top without disturbing relative order
        rows.sort(key=lambda n: not bool(n.get("pinned", False)))
        return rows

    def save_quick_note(self, note_id: str | None, title: str, text: str) -> dict[str, Any]:
        nid = note_id.strip() if isinstance(note_id, str) else ""
        clean_text = text if isinstance(text, str) else ("" if text is None else str(text))
        clean_title = _clean_note_title(title, clean_text)
        ts = datetime.now().strftime("%d.%m %H:%M")
        with self._lock:
            updated = [dict(n) for n in self._notes]
            saved: dict[str, Any] | None = None
            if nid:
                for n in updated:
                    if n.get("id") == nid:
                        n["title"] = clean_title
                        n["text"] = clean_text
                        n["updated"] = ts
                        if "pinned" in n:
                            n["pinned"] = bool(n["pinned"])
                        saved = n
                        break
            if saved is None:
                saved = {
                    "id": uuid.uuid4().hex[:8],
                    "title": clean_title,
                    "text": clean_text,
                    "updated": ts,
                }
                updated.insert(0, saved)
            _atomic_write_json(NOTES_FILE, updated)
            self._notes = updated
            return {"ok": True, "note": dict(saved), "notes": [dict(n) for n in self._notes]}

    def delete_quick_note(self, note_id: str) -> dict[str, Any]:
        if not isinstance(note_id, str) or not note_id.strip():
            with self._lock:
                return {"ok": False, "error": "Заметка не указана", "notes": [dict(n) for n in self._notes]}
        nid = note_id.strip()
        with self._lock:
            updated = [dict(n) for n in self._notes if n.get("id") != nid]
            if len(updated) != len(self._notes):
                _atomic_write_json(NOTES_FILE, updated)
                self._notes = updated
            return {"ok": True, "notes": [dict(n) for n in self._notes]}
