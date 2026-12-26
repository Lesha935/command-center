from __future__ import annotations

"""One-command publisher: rebuilds portable CommandCenter.exe ZIP, pushes Git, and creates a GitHub Release."""

import argparse
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from config import APP_REPO, APP_VERSION  # noqa: E402


def run(cmd: list[str]) -> None:
    print("[publish]", " ".join(cmd))
    res = subprocess.run(cmd, cwd=str(ROOT))
    if res.returncode != 0:
        raise RuntimeError(f"Command failed ({res.returncode}): {' '.join(cmd)}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Build and publish a Command Center GitHub Release.")
    parser.add_argument("--notes", default="", help="Release notes in Russian.")
    parser.add_argument("--skip-git", action="store_true", help="Skip git add/commit/push.")
    args = parser.parse_args()

    tag = f"v{APP_VERSION}"
    zip_path = ROOT / "releases" / f"CommandCenter_{tag}_Portable.zip"
    notes = args.notes.strip() or f"Релиз {tag}: улучшения и исправления Командного центра."

    # 1. Build fresh portable .exe + clean ZIP
    run([sys.executable, str(ROOT / "tools" / "build_exe.py")])
    if not zip_path.is_file():
        raise FileNotFoundError(f"ZIP not found after build: {zip_path}")

    # 2. Optional git commit & push
    if not args.skip_git:
        run(["git", "add", "-A"])
        st = subprocess.run(["git", "status", "--porcelain"], cwd=str(ROOT), capture_output=True, text=True)
        if (st.stdout or "").strip():
            run(["git", "commit", "-m", f"Release {tag}: {notes[:80]}"])
        run(["git", "push", "origin", "HEAD"])

    # 3. Create (or update if tag already exists) GitHub Release with ZIP asset
    exists = subprocess.run(["gh", "release", "view", tag, "--repo", APP_REPO], capture_output=True)
    if exists.returncode == 0:
        run(["gh", "release", "upload", tag, str(zip_path), "--repo", APP_REPO, "--clobber"])
        run(["gh", "release", "edit", tag, "--repo", APP_REPO, "--notes", notes])
    else:
        run([
            "gh", "release", "create", tag, str(zip_path),
            "--repo", APP_REPO,
            "--title", f"Командный центр {tag}",
            "--notes", notes,
            "--latest",
        ])

    print(f"[publish] DONE! https://github.com/{APP_REPO}/releases/tag/{tag}")


if __name__ == "__main__":
    main()
