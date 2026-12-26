from __future__ import annotations

import copy
import json
import ntpath
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time
import uuid
import zipfile
from datetime import datetime
from pathlib import Path
from typing import Any

from config import NO_WINDOW, get_vault_dir, load_settings

CATEGORIES = ["Учёба", "Проекты", "Игры", "Футбол", "Страйкбол", "Семья", "Разное"]
VALID_PRIORITIES = {"low", "normal", "high"}
_BLOCKED_DIRS = {"backups", ".git"}
_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_KANBAN_LOCK = threading.RLock()

DEFAULT_TEMPLATES = {
    "Идея проекта.md": "# {{title}}\n\nДата: {{date}}\nКатегория: Проекты\n\n## Суть\n- \n\n## Зачем это нужно\n- \n\n## Первые 3 шага\n- [ ] \n- [ ] \n- [ ] \n",
    "Конспект темы.md": "# {{title}}\n\nДата: {{date}}\nПредмет: \n\n## Главная мысль\n\n## Ключевые термины и формулы\n- \n\n## Вопросы / что перепроверить\n- [ ] \n",
    "Итоги недели.md": "# Итоги недели ({{date}})\n\n## Что получилось круто\n- \n\n## Что не успел и почему\n- \n\n## Главные цели на следующую неделю\n- [ ] \n- [ ] \n- [ ] \n",
    "Чек-лист выезда.md": "# {{title}}\n\nДата: {{date}}\n\n## Снаряжение\n- [ ] Привод / батарея / зарядка\n- [ ] Шары и магазины\n- [ ] Очки и защита\n- [ ] Вода и перекус\n",
    "План дня.md": "# {{date}}\n\n## 3 главных дела\n- [ ] \n- [ ] \n- [ ] \n\n## Мысли и заметки\n\n## Итог вечера\n",
}

DEFAULT_KANBAN = {
    "columns": [
        {"id": "ideas", "title": "Идеи", "color": "#a78bfa"},
        {"id": "doing", "title": "Делаю", "color": "#38d2ff"},
        {"id": "done", "title": "Готово", "color": "#34d399"},
    ],
    "cards": [
        {
            "id": "card_welcome",
            "column": "doing",
            "title": "Настроить Командный центр",
            "note": "Выбрать новогодние обои на оба монитора и проверить сжатие клипа под Discord",
            "tag": "Проекты",
            "priority": "high",
            "created": datetime.now().strftime("%Y-%m-%d"),
        },
        {
            "id": "card_ny",
            "column": "ideas",
            "title": "Подарок и итоги к Новому году 2027",
            "note": "Набросать цели на 2027 год в ежедневной заметке",
            "tag": "Семья",
            "priority": "normal",
            "created": datetime.now().strftime("%Y-%m-%d"),
        },
        {
            "id": "card_soundboard",
            "column": "ideas",
            "title": "Soundboard + личный сервер Discord-бота",
            "note": "Вернуться после Нового года, когда появится сервер",
            "tag": "Игры",
            "priority": "low",
            "created": datetime.now().strftime("%Y-%m-%d"),
        },
    ],
}


def _atomic_write_text(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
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
            fh.write(content)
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


def _atomic_write_json(path: Path, data: Any) -> None:
    _atomic_write_text(path, json.dumps(data, ensure_ascii=False, indent=2))


def _read_json_safe(path: Path, default: Any) -> Any:
    if path.exists():
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            return default
    return default


def _slug(title: str) -> str:
    allowed = "".join(c if (c.isalnum() or c in (" ", "-", "_")) else "" for c in str(title or "")).strip()
    return "_".join(allowed.split())[:48] or f"note_{uuid.uuid4().hex[:6]}"


def _is_safe_rel_string(rel_path: str) -> list[str] | None:
    if not isinstance(rel_path, str):
        return None
    raw = rel_path.strip()
    if not raw or "\x00" in raw:
        return None
    # Reject Windows drive letters, UNC paths, and POSIX absolute roots
    drive, _ = ntpath.splitdrive(raw)
    if drive or raw.startswith(("/", "\\")) or Path(raw).is_absolute():
        return None
    norm = raw.replace("\\", "/")
    parts = [p for p in norm.split("/") if p and p != "."]
    if not parts:
        return None
    for part in parts:
        if part == ".." or ":" in part or "\x00" in part:
            return None
    return parts


def _resolve_vault_path(
    vd: Path,
    rel_path: str,
    *,
    require_md: bool = True,
    allowed_root: Path | None = None,
) -> Path | None:
    parts = _is_safe_rel_string(rel_path)
    if parts is None:
        return None
    if any(p.casefold() in _BLOCKED_DIRS for p in parts):
        return None
    vd_res = vd.resolve()
    root_res = (allowed_root or vd_res).resolve()
    try:
        candidate = vd_res.joinpath(*parts).resolve()
    except OSError:
        return None
    if root_res not in candidate.parents:
        return None
    if vd_res not in candidate.parents:
        return None
    try:
        rel_parts = candidate.relative_to(vd_res).parts
    except ValueError:
        return None
    if any(p.casefold() in _BLOCKED_DIRS for p in rel_parts):
        return None
    if require_md and candidate.suffix.lower() != ".md":
        return None
    return candidate


def _extract_snippet(text: str, q_cf: str = "", radius: int = 75) -> str:
    compact = re.sub(r"\s+", " ", text).strip()
    if not compact:
        return ""
    if not q_cf:
        return compact[:160]
    idx = compact.casefold().find(q_cf)
    if idx < 0:
        return compact[:160]
    start = max(0, idx - radius)
    end = min(len(compact), idx + len(q_cf) + radius)
    snippet = compact[start:end].strip()
    if start > 0:
        snippet = "…" + snippet
    if end < len(compact):
        snippet = snippet + "…"
    return snippet


def _now_ts() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M")


class VaultService:
    def __init__(self) -> None:
        self._kanban_lock = _KANBAN_LOCK
        self._bootstrap()

    def _read_kanban(self, vd: Path) -> dict[str, Any]:
        with self._kanban_lock:
            raw = _read_json_safe(vd / "kanban.json", None)
            if not isinstance(raw, dict):
                return copy.deepcopy(DEFAULT_KANBAN)
            data = copy.deepcopy(raw)
            if not isinstance(data.get("columns"), list) or not data["columns"]:
                data["columns"] = copy.deepcopy(DEFAULT_KANBAN["columns"])
            if not isinstance(data.get("cards"), list):
                data["cards"] = []
            else:
                data["cards"] = [c for c in data["cards"] if isinstance(c, dict)]
            return data

    @staticmethod
    def _valid_column_ids(kanban: dict[str, Any]) -> set[str]:
        return {
            str(col.get("id"))
            for col in kanban.get("columns", [])
            if isinstance(col, dict) and col.get("id")
        }

    def _bootstrap(self) -> None:
        vd = get_vault_dir()
        tdir = vd / "templates"
        for name, body in DEFAULT_TEMPLATES.items():
            fp = tdir / name
            if not fp.exists():
                _atomic_write_text(fp, body)
        kpath = vd / "kanban.json"
        with self._kanban_lock:
            if not kpath.exists():
                _atomic_write_json(kpath, copy.deepcopy(DEFAULT_KANBAN))

        welcome = vd / "notes" / "Добро_пожаловать.md"
        if not welcome.exists():
            _atomic_write_text(
                welcome,
                "# Твой Второй мозг\n\n"
                "Все заметки лежат в **обычных `.md`-файлах** — откроются и через 20 лет в любом редакторе.\n\n"
                "- **Входящие** — кидай мысли за 2 секунды, потом раскладывай по категориям\n"
                "- **Ежедневная заметка** — автоматически создаётся на каждый день\n"
                "- **Канбан** — перетаскивай карточки между колонками\n"
                "- **Бэкап** — одним кликом сохраняется ZIP-архив (плюс можно включить Git)\n",
            )

    @staticmethod
    def _safe_mtime(f: Path) -> float:
        try:
            return f.stat().st_mtime
        except OSError:
            return 0.0

    def get_overview(self) -> dict[str, Any]:
        vd = get_vault_dir()
        inbox_files = sorted(
            (f for f in (vd / "inbox").glob("*.md") if f.is_file()),
            key=self._safe_mtime,
            reverse=True,
        )
        note_files = sorted(
            (f for f in (vd / "notes").rglob("*.md") if f.is_file()),
            key=self._safe_mtime,
            reverse=True,
        )
        daily_files = sorted((f for f in (vd / "daily").glob("*.md") if f.is_file()), reverse=True)
        templates = sorted(f for f in (vd / "templates").glob("*.md") if f.is_file())
        backups = sorted(
            (f for f in (vd / "backups").glob("*.zip") if f.is_file()),
            key=lambda f: (self._safe_mtime(f), f.name),
            reverse=True,
        )
        kanban = self._read_kanban(vd)

        backup_rows = []
        for b in backups[:15]:
            try:
                st = b.stat()
                backup_rows.append(
                    {
                        "name": b.name,
                        "path": str(b),
                        "size_kb": round(st.st_size / 1024, 1),
                        "mtime": datetime.fromtimestamp(st.st_mtime).strftime("%d.%m.%Y %H:%M"),
                    }
                )
            except OSError:
                continue

        return {
            "vault_dir": str(vd),
            "categories": CATEGORIES,
            "counts": {
                "inbox": len(inbox_files),
                "notes": len(note_files),
                "daily": len(daily_files),
                "kanban": len(kanban.get("cards", [])),
                "backups": len(backups),
            },
            "inbox": [self._file_meta(f, vd) for f in inbox_files],
            "notes": [self._file_meta(f, vd) for f in note_files],
            "daily_dates": [f.stem for f in daily_files],
            "templates": [t.name for t in templates],
            "backups": backup_rows,
            "kanban": kanban,
        }

    def _file_meta(self, f: Path, vd: Path, *, text: str | None = None, snippet: str | None = None) -> dict[str, Any]:
        if text is None:
            try:
                text = f.read_text(encoding="utf-8", errors="replace")
            except OSError:
                text = ""
        first_line = next((ln.strip().lstrip("# ").strip() for ln in text.splitlines() if ln.strip()), f.stem)
        rel = f.relative_to(vd).as_posix()
        cat = f.parent.name if f.parent.name not in ("inbox", "notes", "daily", "templates") else ""
        mtime_str = ""
        try:
            mtime_str = datetime.fromtimestamp(f.stat().st_mtime).strftime("%d.%m %H:%M")
        except OSError:
            pass
        return {
            "rel_path": rel,
            "title": (first_line or f.stem)[:64],
            "name": f.stem,
            "category": cat,
            "snippet": snippet if snippet is not None else _extract_snippet(text),
            "mtime": mtime_str,
        }

    def get_daily(self, date_str: str | None = None) -> dict[str, Any]:
        vd = get_vault_dir().resolve()
        if date_str is None or (isinstance(date_str, str) and not date_str.strip()):
            ds = datetime.now().strftime("%Y-%m-%d")
        else:
            ds = str(date_str).strip()
            if not _DATE_RE.match(ds):
                return {"ok": False, "error": "Некорректная дата"}
            try:
                datetime.strptime(ds, "%Y-%m-%d")
            except ValueError:
                return {"ok": False, "error": "Некорректная дата"}
        daily_dir = (vd / "daily").resolve()
        daily_dir.mkdir(parents=True, exist_ok=True)
        fp = (daily_dir / f"{ds}.md").resolve()
        if fp.parent != daily_dir or vd not in fp.parents:
            return {"ok": False, "error": "Недопустимый путь"}
        if not fp.exists():
            tpl = (vd / "templates" / "План дня.md").resolve()
            body = tpl.read_text(encoding="utf-8", errors="replace") if tpl.is_file() else "# {{date}}\n\n## Дела\n- [ ] \n\n## Мысли\n"
            body = body.replace("{{date}}", ds)
            _atomic_write_text(fp, body)
        return {
            "date": ds,
            "rel_path": fp.relative_to(vd).as_posix(),
            "content": fp.read_text(encoding="utf-8", errors="replace"),
        }

    def read_note(self, rel_path: str) -> dict[str, Any]:
        vd = get_vault_dir().resolve()
        fp = _resolve_vault_path(vd, rel_path, require_md=True)
        if fp is None or not fp.is_file():
            return {"ok": False, "error": "Заметка не найдена"}
        try:
            content = fp.read_text(encoding="utf-8", errors="replace")
        except OSError:
            return {"ok": False, "error": "Не удалось прочитать заметку"}
        return {"ok": True, "rel_path": fp.relative_to(vd).as_posix(), "content": content}

    def save_note(self, rel_path: str, content: str) -> dict[str, Any]:
        vd = get_vault_dir().resolve()
        fp = _resolve_vault_path(vd, rel_path, require_md=True)
        if fp is None:
            return {"ok": False, "error": "Недопустимый путь"}
        if fp.exists() and not fp.is_file():
            return {"ok": False, "error": "Недопустимый путь"}
        text = "" if content is None else (content if isinstance(content, str) else str(content))
        try:
            _atomic_write_text(fp, text)
        except OSError:
            return {"ok": False, "error": "Не удалось сохранить заметку"}
        return {"ok": True, "rel_path": fp.relative_to(vd).as_posix()}

    def delete_note(self, rel_path: str) -> dict[str, Any]:
        vd = get_vault_dir().resolve()
        fp = _resolve_vault_path(vd, rel_path, require_md=True)
        if fp is None or not fp.is_file():
            return {"ok": False, "error": "Заметка не найдена"}
        try:
            fp.unlink()
        except OSError:
            return {"ok": False, "error": "Не удалось удалить заметку"}
        return {"ok": True}

    def add_inbox(self, text: str) -> dict[str, Any]:
        clean = ("" if text is None else str(text)).strip()
        if not clean:
            return {"ok": False, "error": "Пустая заметка"}
        vd = get_vault_dir().resolve()
        inbox_dir = (vd / "inbox").resolve()
        inbox_dir.mkdir(parents=True, exist_ok=True)
        ts = datetime.now().strftime("%Y%m%d_%H%M%S")
        title = clean.splitlines()[0][:40]
        base = f"{ts}_{_slug(title)}"
        fp = inbox_dir / f"{base}.md"
        idx = 1
        while fp.exists():
            fp = inbox_dir / f"{base}_{idx}.md"
            idx += 1
        body = f"# {title}\n\n> Записано: {datetime.now().strftime('%d.%m.%Y %H:%M')}\n\n{clean}\n"
        _atomic_write_text(fp, body)
        return {"ok": True, "rel_path": fp.relative_to(vd).as_posix()}

    def move_inbox_to_category(self, rel_path: str, category: str) -> dict[str, Any]:
        vd = get_vault_dir().resolve()
        inbox_dir = (vd / "inbox").resolve()
        src = _resolve_vault_path(vd, rel_path, require_md=True, allowed_root=inbox_dir)
        if src is None or not src.is_file():
            return {"ok": False, "error": "Файл не найден"}
        safe_cat = category if category in CATEGORIES else "Разное"
        dest_dir = (vd / "notes" / safe_cat).resolve()
        if vd not in dest_dir.parents:
            return {"ok": False, "error": "Недопустимая категория"}
        dest_dir.mkdir(parents=True, exist_ok=True)
        dest = (dest_dir / src.name).resolve()
        idx = 1
        while dest.exists():
            dest = (dest_dir / f"{src.stem}_{idx}.md").resolve()
            idx += 1
        if dest.parent != dest_dir:
            return {"ok": False, "error": "Недопустимый путь"}
        try:
            shutil.move(str(src), str(dest))
        except OSError:
            return {"ok": False, "error": "Не удалось переместить заметку"}
        return {"ok": True, "rel_path": dest.relative_to(vd).as_posix()}

    def create_from_template(self, template_name: str, title: str, category: str = "Разное") -> dict[str, Any]:
        if not isinstance(template_name, str) or not template_name.strip():
            return {"ok": False, "error": "Недопустимое имя шаблона"}
        raw_tpl = template_name.strip()
        if any(sep in raw_tpl for sep in ("/", "\\", ":", "\x00")) or ".." in raw_tpl:
            return {"ok": False, "error": "Недопустимое имя шаблона"}
        vd = get_vault_dir().resolve()
        tdir = (vd / "templates").resolve()
        tpl = (tdir / raw_tpl).resolve()
        if tpl.parent != tdir or vd not in tpl.parents or tpl.suffix.lower() != ".md":
            return {"ok": False, "error": "Недопустимое имя шаблона"}
        safe_cat = category if category in CATEGORIES else "Разное"
        body = tpl.read_text(encoding="utf-8", errors="replace") if tpl.is_file() else "# {{title}}\n\nДата: {{date}}\n"
        t = ("" if title is None else str(title)).strip() or tpl.stem
        body = body.replace("{{title}}", t).replace("{{date}}", datetime.now().strftime("%d.%m.%Y"))
        dest_dir = (vd / "notes" / safe_cat).resolve()
        if vd not in dest_dir.parents:
            return {"ok": False, "error": "Недопустимая категория"}
        dest_dir.mkdir(parents=True, exist_ok=True)
        slug = _slug(t)
        fp = (dest_dir / f"{slug}.md").resolve()
        idx = 1
        while fp.exists():
            fp = (dest_dir / f"{slug}_{idx}.md").resolve()
            idx += 1
        if fp.parent != dest_dir:
            return {"ok": False, "error": "Недопустимый путь"}
        _atomic_write_text(fp, body)
        return {"ok": True, "rel_path": fp.relative_to(vd).as_posix(), "content": body}

    def search(self, query: str) -> list[dict[str, Any]]:
        if not isinstance(query, str):
            return []
        q_cf = query.strip().casefold()
        if not q_cf:
            return []
        vd = get_vault_dir().resolve()
        scored: list[tuple[int, int, float, dict[str, Any]]] = []
        for f in vd.rglob("*.md"):
            if not f.is_file():
                continue
            try:
                f_res = f.resolve()
                rel_parts = f_res.relative_to(vd).parts
            except (OSError, ValueError):
                continue
            if any(p.casefold() in _BLOCKED_DIRS for p in rel_parts):
                continue
            try:
                txt = f_res.read_text(encoding="utf-8", errors="replace")
            except OSError:
                continue

            first_line = next((ln.strip().lstrip("# ").strip() for ln in txt.splitlines() if ln.strip()), f_res.stem)
            title_cf = first_line.casefold()
            stem_cf = f_res.stem.casefold()
            rel_cf = "/".join(rel_parts).casefold()
            txt_cf = txt.casefold()

            in_title = q_cf in title_cf or q_cf in stem_cf
            in_rel = q_cf in rel_cf
            in_body = q_cf in txt_cf
            if not (in_title or in_rel or in_body):
                continue

            if title_cf == q_cf or stem_cf == q_cf:
                rank = 0
            elif title_cf.startswith(q_cf) or stem_cf.startswith(q_cf):
                rank = 1
            elif in_title:
                rank = 2
            elif in_rel:
                rank = 3
            else:
                rank = 4

            hits_count = txt_cf.count(q_cf) + title_cf.count(q_cf) * 3
            mtime = self._safe_mtime(f_res)
            snippet = _extract_snippet(txt, q_cf if in_body else "")
            meta = self._file_meta(f_res, vd, text=txt, snippet=snippet)
            scored.append((rank, -hits_count, -mtime, meta))

        scored.sort(key=lambda row: (row[0], row[1], row[2]))
        return [row[3] for row in scored[:30]]

    # --- B2 Kanban ---
    def save_kanban(self, kanban_data: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(kanban_data, dict):
            return {"ok": False, "error": "Некорректные данные канбана"}
        vd = get_vault_dir()
        with self._kanban_lock:
            payload = copy.deepcopy(kanban_data)
            if not isinstance(payload.get("columns"), list) or not payload["columns"]:
                payload["columns"] = copy.deepcopy(DEFAULT_KANBAN["columns"])
            if not isinstance(payload.get("cards"), list):
                payload["cards"] = []
            else:
                payload["cards"] = [c for c in payload["cards"] if isinstance(c, dict)]
            _atomic_write_json(vd / "kanban.json", payload)
            return {"ok": True, "kanban": payload}

    def add_kanban_card(self, title: str, column: str = "ideas", tag: str = "Проекты", priority: str = "normal", note: str = "") -> dict[str, Any]:
        vd = get_vault_dir()
        with self._kanban_lock:
            k = self._read_kanban(vd)
            valid_cols = self._valid_column_ids(k)
            target_col = column
            if valid_cols and target_col not in valid_cols:
                target_col = str(k["columns"][0]["id"])
            clean_priority = str(priority if priority is not None else "normal").strip().lower()
            if clean_priority not in VALID_PRIORITIES:
                clean_priority = "normal"
            now_date = datetime.now().strftime("%Y-%m-%d")
            card = {
                "id": f"card_{uuid.uuid4().hex[:8]}",
                "column": target_col,
                "title": str(title if title is not None else "").strip() or "Без названия",
                "note": str(note if note is not None else "").strip(),
                "tag": str(tag if tag is not None else "").strip() or "Разное",
                "priority": clean_priority,
                "created": now_date,
                "updated_at": _now_ts(),
            }
            k["cards"].insert(0, card)
            _atomic_write_json(vd / "kanban.json", k)
            return {"ok": True, "card": copy.deepcopy(card), "kanban": k}

    def edit_kanban_card(self, card_id: str, title: str, tag: str, priority: str, note: str = "") -> dict[str, Any]:
        vd = get_vault_dir()
        with self._kanban_lock:
            k = self._read_kanban(vd)
            if not isinstance(card_id, str) or not card_id.strip():
                return {"ok": False, "error": "Карточка не найдена", "kanban": k}
            target = next((c for c in k["cards"] if isinstance(c, dict) and c.get("id") == card_id), None)
            if target is None:
                return {"ok": False, "error": "Карточка не найдена", "kanban": k}

            if title is not None:
                clean_title = str(title).strip() or str(target.get("title") or "Без названия")
            else:
                clean_title = str(target.get("title") or "Без названия")

            if tag is not None:
                clean_tag = str(tag).strip() or str(target.get("tag") or "Разное")
            else:
                clean_tag = str(target.get("tag") or "Разное")

            if priority is not None:
                clean_priority = str(priority).strip().lower()
                if clean_priority not in VALID_PRIORITIES:
                    existing_prio = str(target.get("priority") or "normal").strip().lower()
                    clean_priority = existing_prio if existing_prio in VALID_PRIORITIES else "normal"
            else:
                existing_prio = str(target.get("priority") or "normal").strip().lower()
                clean_priority = existing_prio if existing_prio in VALID_PRIORITIES else "normal"

            if note is not None:
                clean_note = str(note).strip()
            else:
                clean_note = str(target.get("note") or "").strip()

            target["title"] = clean_title
            target["tag"] = clean_tag
            target["priority"] = clean_priority
            target["note"] = clean_note
            target["updated_at"] = _now_ts()
            _atomic_write_json(vd / "kanban.json", k)
            return {"ok": True, "card": copy.deepcopy(target), "kanban": k}

    def move_kanban_card(self, card_id: str, target_column: str) -> dict[str, Any]:
        vd = get_vault_dir()
        with self._kanban_lock:
            k = self._read_kanban(vd)
            valid_cols = self._valid_column_ids(k)
            if target_column not in valid_cols:
                return {"ok": False, "error": f"Колонка '{target_column}' не найдена", "kanban": k}
            target = next((c for c in k["cards"] if isinstance(c, dict) and c.get("id") == card_id), None)
            if target is None:
                return {"ok": False, "error": "Карточка не найдена", "kanban": k}
            target["column"] = target_column
            target["updated_at"] = _now_ts()
            _atomic_write_json(vd / "kanban.json", k)
            return {"ok": True, "kanban": k}

    def delete_kanban_card(self, card_id: str) -> dict[str, Any]:
        vd = get_vault_dir()
        with self._kanban_lock:
            k = self._read_kanban(vd)
            k["cards"] = [c for c in k["cards"] if not (isinstance(c, dict) and c.get("id") == card_id)]
            _atomic_write_json(vd / "kanban.json", k)
            return {"ok": True, "kanban": k}

    # --- B3 Backup ---
    def create_backup(self, git_commit: bool = False) -> dict[str, Any]:
        vd = get_vault_dir().resolve()
        bdir = (vd / "backups").resolve()
        bdir.mkdir(parents=True, exist_ok=True)
        ts = datetime.now().strftime("%Y%m%d_%H%M%S")
        zpath = bdir / f"vault_backup_{ts}.zip"
        idx = 1
        while zpath.exists():
            zpath = bdir / f"vault_backup_{ts}_{idx}.zip"
            idx += 1

        tmp_zip: Path | None = None
        try:
            with tempfile.NamedTemporaryFile(
                dir=str(bdir),
                prefix=f".{zpath.name}.",
                suffix=".tmp",
                delete=False,
            ) as fh:
                tmp_zip = Path(fh.name)
            with zipfile.ZipFile(tmp_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
                for item in vd.rglob("*"):
                    if not item.is_file():
                        continue
                    try:
                        item_res = item.resolve()
                        rel = item_res.relative_to(vd)
                    except (OSError, ValueError):
                        continue
                    if any(p.casefold() in _BLOCKED_DIRS for p in rel.parts) or item_res.suffix.lower() == ".tmp":
                        continue
                    if item_res == (vd / "kanban.json").resolve():
                        with self._kanban_lock:
                            if item_res.is_file():
                                zf.write(item_res, rel)
                    else:
                        zf.write(item_res, rel)
            os.replace(str(tmp_zip), str(zpath))
            tmp_zip = None
        finally:
            if tmp_zip is not None:
                try:
                    tmp_zip.unlink(missing_ok=True)
                except OSError:
                    pass

        # Prune old backups safely (always keep at least 1)
        try:
            keep = int(load_settings().get("backup_keep_count", 10))
        except (TypeError, ValueError):
            keep = 10
        keep = max(1, min(200, keep))
        existing = sorted(
            (f for f in bdir.glob("*.zip") if f.is_file()),
            key=lambda f: (self._safe_mtime(f), f.name),
            reverse=True,
        )
        for old in existing[keep:]:
            try:
                old.unlink(missing_ok=True)
            except OSError:
                pass

        git_msg = ""
        if git_commit:
            git_msg = self._try_git_commit(vd, ts)

        return {
            "ok": True,
            "path": str(zpath),
            "name": zpath.name,
            "size_kb": round(zpath.stat().st_size / 1024, 1),
            "git": git_msg,
        }

    @staticmethod
    def _try_git_commit(vd: Path, ts: str) -> str:
        if not (vd / ".git").exists():
            return "Git-репозиторий не найден — создан только ZIP-бэкап"
        if shutil.which("git") is None:
            return "Git не установлен — создан только ZIP-бэкап"
        try:
            gi = vd / ".gitignore"
            if not gi.exists():
                _atomic_write_text(gi, "backups/\n*.tmp\n")
            add_res = subprocess.run(
                ["git", "add", "-A"],
                cwd=str(vd),
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                creationflags=NO_WINDOW,
                timeout=10,
            )
            if add_res.returncode != 0:
                return "Git: не удалось добавить файлы — создан только ZIP-бэкап"
            r = subprocess.run(
                ["git", "commit", "-m", f"backup {ts}"],
                cwd=str(vd),
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                creationflags=NO_WINDOW,
                timeout=10,
            )
            if r.returncode == 0:
                return "Git-коммит создан"
            combined = f"{r.stdout or ''}\n{r.stderr or ''}".casefold()
            if "nothing to commit" in combined or "no changes added" in combined or "нечего коммитить" in combined:
                return "Изменений для Git нет"
            if "please tell me who you are" in combined or "author identity unknown" in combined:
                return "Git: не заданы имя и почта автора — создан только ZIP-бэкап"
            return "Git: не удалось создать коммит — создан только ZIP-бэкап"
        except subprocess.TimeoutExpired:
            return "Git не ответил вовремя — создан только ZIP-бэкап"
        except Exception:
            return "Git недоступен — создан только ZIP-бэкап"
