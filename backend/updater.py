from __future__ import annotations

"""GitHub Releases auto-updater for portable CommandCenter.exe builds.

- Zero third-party dependencies (uses urllib + zipfile + detached PowerShell swap).
- Never overwrites user data folders: data/, vault/, exports/, wallpapers/movies/, wallpapers/rendered/.
- Enforces HTTPS + GitHub host allowlist + zip-slip traversal protection.
"""

import json
import os
import re
import shutil
import subprocess
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from datetime import datetime
from pathlib import Path
from typing import Any

from config import APP_REPO, APP_VERSION, NO_WINDOW, ROOT_DIR

_SEMVER_RE = re.compile(r"v?(\d+)\.(\d+)\.(\d+)")
_ALLOWED_HOSTS = {
    "github.com",
    "api.github.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
    "codeload.github.com",
}
_PRESERVED_TOP_DIRS = {"data", "vault", "exports"}
_PRESERVED_REL_PREFIXES = ("wallpapers/movies", "wallpapers/rendered")


def parse_semver(raw: str) -> tuple[int, int, int] | None:
    m = _SEMVER_RE.search(str(raw or "").strip())
    if not m:
        return None
    return (int(m.group(1)), int(m.group(2)), int(m.group(3)))


def _is_allowed_url(url: str) -> bool:
    try:
        parsed = urllib.parse.urlparse(str(url or "").strip())
        if parsed.scheme.lower() != "https":
            return False
        host = (parsed.hostname or "").lower()
        return host in _ALLOWED_HOSTS or host.endswith(".githubusercontent.com")
    except Exception:
        return False


def _pick_zip_asset(release: dict[str, Any]) -> dict[str, Any] | None:
    assets = release.get("assets")
    if not isinstance(assets, list):
        return None
    preferred: dict[str, Any] | None = None
    fallback: dict[str, Any] | None = None
    for a in assets:
        if not isinstance(a, dict):
            continue
        name = str(a.get("name") or "")
        url = str(a.get("browser_download_url") or "")
        if not name.lower().endswith(".zip") or not _is_allowed_url(url):
            continue
        if "commandcenter" in name.lower() and "portable" in name.lower():
            preferred = a
            break
        if fallback is None:
            fallback = a
    return preferred or fallback


def check_release_update(current_version: str = APP_VERSION, repo: str = APP_REPO, timeout: float = 8.0) -> dict[str, Any]:
    now_str = datetime.now().strftime("%H:%M:%S")
    api_url = f"https://api.github.com/repos/{repo}/releases/latest"
    if not _is_allowed_url(api_url):
        return {"ok": False, "error": "Недопустимый адрес репозитория", "checked_at": now_str}

    req = urllib.request.Request(
        api_url,
        headers={
            "Accept": "application/vnd.github+json",
            "User-Agent": f"CommandCenter/{current_version}",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8", errors="replace"))
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return {
                "ok": True,
                "version": current_version,
                "latest_version": current_version,
                "up_to_date": True,
                "has_update": False,
                "changed_count": 0,
                "changed_files": [],
                "remote_configured": True,
                "remote_behind": 0,
                "remote_note": "Релизы на GitHub ещё не опубликованы",
                "release_url": f"https://github.com/{repo}/releases",
                "checked_at": now_str,
                "checked_files": 0,
                "message": f"Установлена v{current_version} · релизов на GitHub пока нет",
            }
        if exc.code == 403:
            return {"ok": False, "error": "GitHub временно ограничил запросы — попробуй через пару минут", "checked_at": now_str}
        return {"ok": False, "error": f"GitHub вернул ошибку {exc.code}", "checked_at": now_str}
    except Exception as exc:
        return {"ok": False, "error": f"Нет связи с GitHub: {exc}", "checked_at": now_str}

    tag = str(data.get("tag_name") or "").strip()
    cur_t = parse_semver(current_version) or (0, 0, 0)
    lat_t = parse_semver(tag)
    if lat_t is None:
        return {"ok": False, "error": f"Не удалось прочитать версию релиза ({tag or 'пусто'})", "checked_at": now_str}

    latest_ver = f"{lat_t[0]}.{lat_t[1]}.{lat_t[2]}"
    has_update = lat_t > cur_t
    asset = _pick_zip_asset(data)
    asset_size_mb = round(int((asset or {}).get("size") or 0) / (1024 * 1024), 1) if asset else 0.0
    notes = str(data.get("body") or "").strip()
    if len(notes) > 600:
        notes = notes[:597].rstrip() + "…"
    release_url = str(data.get("html_url") or f"https://github.com/{repo}/releases/latest")

    if has_update:
        if asset:
            msg = f"Доступна новая версия v{latest_ver} ({asset_size_mb} МБ) — нажми «Обновить»"
        else:
            msg = f"Доступна версия v{latest_ver}, но архив ещё не прикреплён к релизу"
    else:
        msg = f"У тебя последняя версия · v{current_version}"

    return {
        "ok": True,
        "version": current_version,
        "latest_version": latest_ver,
        "up_to_date": not has_update,
        "has_update": bool(has_update),
        "changed_count": 1 if has_update else 0,
        "changed_files": [],
        "remote_configured": True,
        "remote_behind": 1 if has_update else 0,
        "remote_note": f"GitHub Releases · актуальная v{latest_ver}",
        "release_url": release_url,
        "release_notes": notes,
        "asset_name": str((asset or {}).get("name") or ""),
        "asset_url": str((asset or {}).get("browser_download_url") or ""),
        "asset_size_mb": asset_size_mb,
        "checked_at": now_str,
        "checked_files": 0,
        "message": msg,
    }


def _safe_extract_zip(zip_path: Path, stage_dir: Path) -> Path:
    """Safely extracts release ZIP while blocking zip-slip and stripping personal/user dirs."""
    if stage_dir.exists():
        shutil.rmtree(stage_dir, ignore_errors=True)
    stage_dir.mkdir(parents=True, exist_ok=True)
    stage_resolved = stage_dir.resolve()

    with zipfile.ZipFile(zip_path, "r") as zf:
        for info in zf.infolist():
            if info.is_dir():
                continue
            raw_name = info.filename.replace("\\", "/").lstrip("/")
            if not raw_name or raw_name.startswith("../") or "/../" in raw_name or ":" in raw_name:
                continue
            parts = [p for p in raw_name.split("/") if p and p != "."]
            if not parts:
                continue
            # Strip outer "CommandCenter/" folder if present
            rel_parts = parts[1:] if len(parts) > 1 and parts[0].lower() == "commandcenter" else parts
            if not rel_parts:
                continue
            top = rel_parts[0].lower()
            rel_posix = "/".join(rel_parts).lower()
            if top in _PRESERVED_TOP_DIRS:
                continue
            if any(rel_posix == p or rel_posix.startswith(p + "/") for p in _PRESERVED_REL_PREFIXES):
                continue

            dest = (stage_dir.joinpath(*rel_parts)).resolve()
            if not dest.is_relative_to(stage_resolved):
                continue
            dest.parent.mkdir(parents=True, exist_ok=True)
            with zf.open(info, "r") as src, open(dest, "wb") as dst:
                shutil.copyfileobj(src, dst)

    if not (stage_dir / "CommandCenter.exe").is_file():
        raise RuntimeError("В скачанном архиве не найден CommandCenter.exe")
    return stage_dir


def download_and_launch_updater(app_dir: Path | None = None, repo: str = APP_REPO) -> dict[str, Any]:
    """Downloads the latest GitHub Release ZIP, stages it safely, and spawns a detached swap script."""
    target_dir = (app_dir or ROOT_DIR).resolve()
    info = check_release_update(APP_VERSION, repo=repo, timeout=12.0)
    if not info.get("ok"):
        return {"ok": False, "error": info.get("error") or "Не удалось проверить обновления"}
    if not info.get("has_update"):
        return {"ok": False, "up_to_date": True, "error": f"У тебя уже установлена последняя версия v{APP_VERSION}"}
    asset_url = str(info.get("asset_url") or "")
    if not asset_url or not _is_allowed_url(asset_url):
        return {"ok": False, "error": "В последнем релизе нет доступного ZIP-архива"}

    data_dir = target_dir / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    zip_tmp = data_dir / "_update_pkg.zip.tmp"
    zip_path = data_dir / "_update_pkg.zip"
    stage_dir = data_dir / "_update_stage"
    ps_script = data_dir / "_apply_update.ps1"

    try:
        req = urllib.request.Request(
            asset_url,
            headers={"User-Agent": f"CommandCenter/{APP_VERSION}"},
        )
        with urllib.request.urlopen(req, timeout=120) as resp, open(zip_tmp, "wb") as out:
            shutil.copyfileobj(resp, out, length=1024 * 256)
        os.replace(zip_tmp, zip_path)
    except Exception as exc:
        zip_tmp.unlink(missing_ok=True)
        return {"ok": False, "error": f"Не удалось скачать обновление: {exc}"}

    try:
        _safe_extract_zip(zip_path, stage_dir)
    except Exception as exc:
        zip_path.unlink(missing_ok=True)
        shutil.rmtree(stage_dir, ignore_errors=True)
        return {"ok": False, "error": f"Ошибка распаковки обновления: {exc}"}

    pid = os.getpid()
    exe_path = target_dir / "CommandCenter.exe"
    esc = lambda p: str(p).replace("'", "''")
    ps_body = "\n".join(
        [
            "$ErrorActionPreference = 'SilentlyContinue'",
            f"$targetPid = {pid}",
            "$deadline = (Get-Date).AddSeconds(18)",
            "while ((Get-Date) -lt $deadline) {",
            "  if (-not (Get-Process -Id $targetPid -ErrorAction SilentlyContinue)) { break }",
            "  Start-Sleep -Milliseconds 200",
            "}",
            "Start-Sleep -Milliseconds 400",
            f"$stage = '{esc(stage_dir)}'",
            f"$dest = '{esc(target_dir)}'",
            f"$zip = '{esc(zip_path)}'",
            f"$exe = '{esc(exe_path)}'",
            f"$self = '{esc(ps_script)}'",
            "# Copy updated files while leaving data/, vault/, exports/, wallpapers/movies/ untouched",
            "Get-ChildItem -LiteralPath $stage -Force | ForEach-Object {",
            "  $name = $_.Name.ToLowerInvariant()",
            "  if ($name -in @('data','vault','exports')) { return }",
            "  Copy-Item -LiteralPath $_.FullName -Destination $dest -Recurse -Force",
            "}",
            "Remove-Item -LiteralPath $stage -Recurse -Force",
            "Remove-Item -LiteralPath $zip -Force",
            "if (Test-Path -LiteralPath $exe) {",
            "  Start-Process -FilePath $exe -WorkingDirectory $dest",
            "}",
            "Remove-Item -LiteralPath $self -Force",
        ]
    )
    ps_script.write_text(ps_body, encoding="utf-8-sig")

    try:
        subprocess.Popen(
            ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", str(ps_script)],
            cwd=str(target_dir),
            creationflags=NO_WINDOW,
            close_fds=True,
        )
    except Exception as exc:
        return {"ok": False, "error": f"Не удалось запустить установщик обновления: {exc}"}

    return {
        "ok": True,
        "restarting": True,
        "latest_version": info["latest_version"],
        "message": f"Обновление v{info['latest_version']} скачано — перезапускаю…",
    }
