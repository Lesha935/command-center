from __future__ import annotations

import os
import sys
import traceback
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent
root_str = str(ROOT)
if root_str not in sys.path:
    sys.path.insert(0, root_str)
os.chdir(ROOT)

# Under pythonw.exe stdout/stderr are None; avoid NoneType.write crashes in third-party libraries.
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

_MAX_CRASH_LOG_BYTES = 512 * 1024


def _log_startup_error(tb_text: str) -> None:
    try:
        log_path = ROOT / "data" / "app.log"
        log_path.parent.mkdir(parents=True, exist_ok=True)
        if log_path.exists() and log_path.stat().st_size >= _MAX_CRASH_LOG_BYTES:
            rotated = log_path.with_suffix(".log.1")
            try:
                log_path.replace(rotated)
            except OSError:
                pass
        stamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        with open(log_path, "a", encoding="utf-8") as f:
            f.write(f"{stamp} [CRITICAL] [launch.pyw] Ошибка запуска:\n{tb_text}\n")
    except Exception:
        pass


if __name__ == "__main__":
    try:
        from main import main

        main()
    except Exception:
        _log_startup_error(traceback.format_exc())
        raise
