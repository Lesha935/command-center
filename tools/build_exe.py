from __future__ import annotations

"""Builds a standalone portable Windows package (CommandCenter.exe + clean ZIP for sharing).

Output:
  - D:\\CommandCenter\\releases\\CommandCenter\\CommandCenter.exe (ready to run)
  - D:\\CommandCenter\\releases\\CommandCenter_v{VERSION}_Portable.zip (clean copy, no personal data, no 1.5 GB movies)
"""

import json
import py_compile
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from config import APP_VERSION, DEFAULT_SETTINGS  # noqa: E402

BUILD_ROOT = ROOT / "build_exe"
DIST_DIR = BUILD_ROOT / "dist"
WORK_DIR = BUILD_ROOT / "work"
SPEC_DIR = BUILD_ROOT
RELEASES_DIR = ROOT / "releases"
APP_OUT = RELEASES_DIR / "CommandCenter"
ZIP_OUT = RELEASES_DIR / f"CommandCenter_v{APP_VERSION}_Portable.zip"


def preflight_compile() -> None:
    files = [
        ROOT / "main.py",
        ROOT / "config.py",
        ROOT / "live_wallpaper.py",
        *sorted((ROOT / "backend").glob("*.py")),
    ]
    for f in files:
        if f.is_file():
            py_compile.compile(str(f), doraise=True)
    print(f"[build] py_compile OK ({len(files)} files)")


def run_pyinstaller() -> Path:
    if DIST_DIR.exists():
        shutil.rmtree(DIST_DIR)
    if WORK_DIR.exists():
        shutil.rmtree(WORK_DIR)
    BUILD_ROOT.mkdir(parents=True, exist_ok=True)

    icon_path = ROOT / "assets" / "app_icon.ico"
    cmd = [
        sys.executable,
        "-m",
        "PyInstaller",
        "--onedir",
        "--noconsole",
        "--clean",
        "--noconfirm",
        "--name",
        "CommandCenter",
        "--distpath",
        str(DIST_DIR),
        "--workpath",
        str(WORK_DIR),
        "--specpath",
        str(SPEC_DIR),
        "--paths",
        str(ROOT),
        "--collect-all",
        "webview",
        "--collect-all",
        "pystray",
        "--collect-all",
        "pythonnet",
        "--collect-all",
        "clr_loader",
        "--hidden-import",
        "live_wallpaper",
        "--hidden-import",
        "backend.updater",
        "--hidden-import",
        "win32clipboard",
        "--hidden-import",
        "win32con",
        "--hidden-import",
        "win32api",
        "--hidden-import",
        "win32gui",
        "--hidden-import",
        "psutil",
        "--hidden-import",
        "PIL.Image",
        "--exclude-module",
        "tkinter",
        "--exclude-module",
        "numpy",
        "--exclude-module",
        "scipy",
        "--exclude-module",
        "matplotlib",
        "--exclude-module",
        "pandas",
        "--exclude-module",
        "pytest",
    ]
    if icon_path.is_file():
        cmd += ["--icon", str(icon_path)]
    cmd.append(str(ROOT / "main.py"))

    print("[build] Running PyInstaller...")
    res = subprocess.run(cmd, cwd=str(ROOT))
    if res.returncode != 0:
        raise RuntimeError(f"PyInstaller failed with exit code {res.returncode}")

    built_dir = DIST_DIR / "CommandCenter"
    exe_path = built_dir / "CommandCenter.exe"
    if not exe_path.is_file():
        raise RuntimeError(f"Expected exe not found: {exe_path}")
    return built_dir


def assemble_portable(built_dir: Path) -> None:
    RELEASES_DIR.mkdir(parents=True, exist_ok=True)
    if APP_OUT.exists():
        shutil.rmtree(APP_OUT)
    shutil.copytree(built_dir, APP_OUT)

    # Copy clean app assets beside CommandCenter.exe (zero personal data, zero 1.5 GB MP4 movies)
    for rel in ("web", "assets", "wallpapers/originals", "wallpapers/thumbs"):
        src = ROOT / rel
        dst = APP_OUT / rel
        if src.is_dir():
            if dst.exists():
                shutil.rmtree(dst)
            shutil.copytree(src, dst)

    # Remove personal name from shared copy's subtitle (leave Lёsha's source untouched)
    idx_html = APP_OUT / "web" / "index.html"
    if idx_html.is_file():
        text = idx_html.read_text(encoding="utf-8")
        cleaned = text.replace("Лёша · 2027 Edition", "2027 Edition")
        idx_html.write_text(cleaned, encoding="utf-8")

    # Create clean empty writable folders
    for rel in (
        "data",
        "exports",
        "wallpapers/movies",
        "wallpapers/rendered",
        "vault/daily",
        "vault/inbox",
        "vault/notes",
        "vault/templates",
        "vault/backups",
    ):
        (APP_OUT / rel).mkdir(parents=True, exist_ok=True)

    # Write universal clean default settings (starts straight into Hi-Bit snowy village + night overlook)
    clean_settings = json.loads(json.dumps(DEFAULT_SETTINGS))
    clean_settings["vault_dir"] = ""
    clean_settings["primary_wallpaper"] = "hibit_snowy_village_land.png"
    clean_settings["secondary_wallpaper"] = "hibit_night_overlook_port.png"
    clean_settings["calendar_enabled_primary"] = True
    clean_settings["calendar_enabled_secondary"] = False
    clean_settings["calendar_compact"] = True
    clean_settings["calendar_style"] = "minimal"
    clean_settings["calendar_x"] = 0.5023
    clean_settings["calendar_y"] = 0.1102
    clean_settings["live_wallpaper"] = {
        "enabled": True,
        "mode": "hibit",
        "pixel_scene": "cabin_lake",
        "start_sec": 0,
        "effect": "snow_neon",
        "intensity": 0.8,
        "show_clock": True,
        "show_calendar": True,
        "pause_fullscreen": True,
        "target_monitors": "both",
        "hibit_primary": "hibit_snowy_village_land.png",
        "hibit_secondary": "hibit_night_overlook_port.png",
        "meteor_interval_sec": 9.5,
        "snow_intensity": 1.0,
        "target_fps": 24,
        "preset": "chill",
    }
    (APP_OUT / "data" / "settings.json").write_text(
        json.dumps(clean_settings, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    # Write friendly Russian readme
    readme = (
        f"КОМАНДНЫЙ ЦЕНТР — v{APP_VERSION} (портативная сборка для Windows 10/11)\n"
        "====================================================================\n\n"
        "КАК ЗАПУСТИТЬ:\n"
        "1. Распакуй папку CommandCenter целиком в любое удобное место\n"
        "   (например, D:\\CommandCenter или на рабочий стол).\n"
        "2. Запусти CommandCenter.exe — Python устанавливать НЕ нужно!\n"
        "3. Если Windows покажет синее окно «Защита ПК / Неизвестный издатель»:\n"
        "   нажми «Подробнее» -> «Выполнить в любом случае».\n\n"
        "ЧТО ВНУТРИ:\n"
        "- Чистый OLED-интерфейс, Монитор ПК с пиками и точным временем,\n"
        "  Второй мозг (заметки/канбан), буфер обмена, таймер, лаунчер.\n"
        "- 39 обоев, 13 живых Hi-Bit сцен (со звёздами, луной и снегом),\n"
        "  5 живых пиксель-сцен и 8 фоновых эффектов (тихие 24 FPS).\n"
        "- Ползунки частоты звёзд, густоты снега и FPS прямо на Главной.\n"
        "- Режимы «Игровой» (пауза живых обоев) и «Ночной чилл».\n\n"
        "ЧТО НЕ ВКЛЮЧЕНО ДЛЯ ЛЁГКОГО ВЕСА:\n"
        "- Два 30-минутных MP4-фильма (~1.5 ГБ) не добавлены в архив.\n"
        "  При желании их можно положить в папку wallpapers\\movies\\.\n"
        "- Для раздела «Клипы и мемы» (обрезка/сжатие видео) нужен ffmpeg в PATH.\n\n"
        "Личные заметки, настройки и пики температур хранятся локально\n"
        "в папках data\\ и vault\\ рядом с CommandCenter.exe.\n"
    )
    (APP_OUT / "README_ЗАПУСК.txt").write_text(readme, encoding="utf-8")


def create_zip() -> None:
    if ZIP_OUT.exists():
        ZIP_OUT.unlink()
    print(f"[build] Packing {ZIP_OUT.name}...")
    with zipfile.ZipFile(ZIP_OUT, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        for file_path in sorted(APP_OUT.rglob("*")):
            if file_path.is_file():
                arcname = Path("CommandCenter") / file_path.relative_to(APP_OUT)
                zf.write(file_path, arcname=str(arcname))


def main() -> None:
    preflight_compile()
    built = run_pyinstaller()
    assemble_portable(built)
    create_zip()
    # Keep disk tidy: remove intermediate work/dist folders after copying to releases/
    shutil.rmtree(BUILD_ROOT, ignore_errors=True)
    app_mb = sum(p.stat().st_size for p in APP_OUT.rglob("*") if p.is_file()) / (1024 * 1024)
    zip_mb = ZIP_OUT.stat().st_size / (1024 * 1024)
    print(f"[build] DONE!")
    print(f"[build] EXE: {APP_OUT / 'CommandCenter.exe'}")
    print(f"[build] Folder size: {app_mb:.1f} MB")
    print(f"[build] ZIP: {ZIP_OUT} ({zip_mb:.1f} MB)")


if __name__ == "__main__":
    main()
