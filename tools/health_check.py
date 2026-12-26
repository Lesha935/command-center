"""1-second read-only health check for Command Center (D:\\CommandCenter)."""
from __future__ import annotations

import json
import py_compile
import re
import sys
from pathlib import Path

ROOT = Path(r"D:\CommandCenter")
BLUR_RE = re.compile(r"backdrop-filter|filter\s*:\s*blur|\bblur\s*\(|GaussianBlur", re.I)


def main() -> int:
    errors: list[str] = []

    # 1. Python syntax check
    py_files = [ROOT / "main.py", ROOT / "launch.pyw", ROOT / "config.py", ROOT / "live_wallpaper.py"]
    py_files += sorted((ROOT / "backend").glob("*.py"))
    for pf in py_files:
        try:
            py_compile.compile(str(pf), doraise=True)
        except Exception as exc:
            errors.append(f"PY_COMPILE {pf.name}: {exc}")

    # 2. Zero-blur check on all web code
    web_files = []
    for sub in (ROOT / "web", ROOT / "web" / "modules", ROOT / "web" / "live"):
        if sub.is_dir():
            for ext in ("*.html", "*.css", "*.js"):
                web_files.extend(sorted(sub.glob(ext)))
    web_files.extend(sorted((ROOT / "web" / "live" / "pixel" / "scenes").glob("*.js")))
    blur_hits: list[str] = []
    for wf in web_files:
        txt = wf.read_text(encoding="utf-8", errors="ignore")
        # Strip JS/CSS block & single-line comments before scanning
        clean = re.sub(r"/\*.*?\*/", "", txt, flags=re.S)
        clean = re.sub(r"//[^\n]*", "", clean)
        if BLUR_RE.search(clean):
            blur_hits.append(str(wf.relative_to(ROOT)))
    if blur_hits:
        errors.append(f"BLUR_FOUND: {blur_hits}")

    # 3. Settings JSON validity
    settings_path = ROOT / "data" / "settings.json"
    if not settings_path.is_file():
        errors.append("MISSING settings.json")
    else:
        try:
            json.loads(settings_path.read_text(encoding="utf-8-sig"))
        except Exception as exc:
            errors.append(f"BAD settings.json: {exc}")

    # 4. Wallpapers & movies inventory
    orig_dir = ROOT / "wallpapers" / "originals"
    all_wp = [f for f in orig_dir.iterdir() if f.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp")]
    pixel_wp = [f for f in all_wp if f.name.startswith("pixel_")]
    hibit_wp = [f for f in all_wp if f.name.startswith("hibit_")]
    movies = [ROOT / "wallpapers" / "movies" / n for n in ("main_night_snow_30m.mp4", "vert_night_snow_30m.mp4")]
    missing_movies = [m.name for m in movies if not m.is_file()]
    if missing_movies:
        errors.append(f"MISSING_MOVIES: {missing_movies}")

    # 5. Live scenes manifest check
    manifest = json.loads((ROOT / "web" / "live" / "pixel" / "manifest.json").read_text(encoding="utf-8"))
    for sc in manifest:
        sid = sc["id"]
        if not (ROOT / "web" / "live" / "pixel" / "scenes" / f"{sid}.js").is_file():
            errors.append(f"MISSING_SCENE_JS: {sid}")
        for o in ("land", "port"):
            if not (ROOT / "web" / "live" / "pixel" / "assets" / sid / o / "meta.json").is_file():
                errors.append(f"MISSING_SCENE_META: {sid}/{o}")

    if not (ROOT / "web" / "live" / "hibit_scene.html").is_file():
        errors.append("MISSING hibit_scene.html")

    print(f"PY_FILES={len(py_files)} | WEB_FILES={len(web_files)} | BLUR_HITS={len(blur_hits)}")
    print(f"WALLPAPERS={len(all_wp)} (pixel={len(pixel_wp)}, hibit={len(hibit_wp)}) | SCENES={len(manifest)} | MOVIES={2 - len(missing_movies)}/2")
    if errors:
        for e in errors:
            print(f"[FAIL] {e}")
        return 1
    print("HEALTH_CHECK_OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
