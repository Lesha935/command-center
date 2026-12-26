from __future__ import annotations

import json
import math
import subprocess
import threading
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any

from PIL import Image, ImageColor, ImageDraw, ImageFont, ImageOps

from backend.win_utils import copy_image_to_clipboard
from config import EXPORTS_DIR, NO_WINDOW

IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".bmp"}
VIDEO_EXTS = {".mp4", ".mkv", ".mov", ".avi", ".webm", ".m4v", ".wmv"}
MAX_MEME_DIM = 2048
MAX_MEME_TEXT_LEN = 1000
MAX_VIDEO_TEXT_LINES = 12
WINDOWS_MEME_FONTS = ("impact.ttf", "arialbd.ttf", "segoeuib.ttf")

_MAX_ERR_TAIL_LEN = 180


def _font_path_impact() -> str:
    fonts_dir = Path(r"C:\Windows\Fonts")
    for fn in WINDOWS_MEME_FONTS:
        p = fonts_dir / fn
        if p.exists():
            return str(p)
    return ""


def _esc_ffmpeg_path(p: str) -> str:
    """Escape a filesystem path for single-quoted ffmpeg filtergraph options."""
    return (
        p.replace("\\", "/")
        .replace(":", r"\:")
        .replace("'", r"\'")
        .replace(";", r"\;")
        .replace(",", r"\,")
        .replace("[", r"\[")
        .replace("]", r"\]")
    )


def _esc_drawtext(text: str) -> str:
    """Escape text for ffmpeg drawtext single-quoted option with expansion=none."""
    return (
        text.replace("\r\n", "\n")
        .replace("\r", "\n")
        .replace("\\", r"\\")
        .replace(":", r"\:")
        .replace("'", "\u2019")
        .replace("%", r"\%")
        .replace(";", r"\;")
        .replace(",", r"\,")
        .replace("[", r"\[")
        .replace("]", r"\]")
    )


def _clean_path_arg(file_path: str) -> Path | None:
    raw = str(file_path if file_path is not None else "").strip()
    if not raw or "\x00" in raw:
        return None
    try:
        return Path(raw).resolve()
    except (OSError, ValueError):
        return None


def _out_name(src: Path, tag: str, ext: str) -> Path:
    EXPORTS_DIR.mkdir(parents=True, exist_ok=True)
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    clean = "".join(c for c in src.stem if c.isalnum() or c in ("-", "_"))[:24].strip("._- ") or "clip"
    safe_tag = "".join(c for c in tag if c.isalnum() or c in ("-", "_")).strip("._- ") or "out"
    safe_ext = "".join(c for c in ext.lstrip(".") if c.isalnum()).lower() or "mp4"
    candidate = EXPORTS_DIR / f"{clean}_{safe_tag}_{ts}.{safe_ext}"
    idx = 1
    while candidate.exists():
        candidate = EXPORTS_DIR / f"{clean}_{safe_tag}_{ts}_{idx}.{safe_ext}"
        idx += 1
    return candidate


def _temp_out_path(out: Path) -> Path:
    """Create a hidden temp sibling path preserving the final extension for ffmpeg muxer detection."""
    return out.with_name(f".{out.stem}.{uuid.uuid4().hex[:8]}.tmp{out.suffix}")


def _commit_temp_output(tmp_out: Path, out: Path) -> Path:
    """Atomically move a finished temp output to a unique final path inside EXPORTS_DIR."""
    final_out = out
    if final_out.exists():
        idx = 1
        while True:
            cand = out.with_name(f"{out.stem}_{idx}{out.suffix}")
            if not cand.exists():
                final_out = cand
                break
            idx += 1
    tmp_out.replace(final_out)
    return final_out


def _cleanup_file(path: Path | None) -> None:
    if path is None:
        return
    try:
        path.unlink(missing_ok=True)
    except OSError:
        pass


def _safe_float(value: Any, default: float = 0.0) -> float:
    try:
        num = float(value)
        return num if math.isfinite(num) else default
    except (TypeError, ValueError):
        return default


def _format_bytes(num_bytes: int) -> str:
    size = max(0, int(num_bytes))
    if size < 1024:
        return f"{size} Б"
    if size < 1024 * 1024:
        return f"{size / 1024:.0f} КБ"
    if size < 1024 * 1024 * 1024:
        return f"{size / (1024 * 1024):.2f} МБ"
    return f"{size / (1024 * 1024 * 1024):.2f} ГБ"


def _build_atempo_chain(speed: float) -> str:
    s = max(0.25, min(4.0, _safe_float(speed, 1.0)))
    filters = []
    while s > 2.0:
        filters.append("atempo=2.0")
        s /= 2.0
    while s < 0.5:
        filters.append("atempo=0.5")
        s *= 2.0
    filters.append(f"atempo={s:.3f}")
    return ",".join(filters)


def _friendly_ffmpeg_error(stderr: str, action: str) -> str:
    text = (stderr or "").strip()
    low = text.lower()
    if not text:
        return f"{action}. Проверь исходный файл."

    rules = (
        (("no such file", "does not exist"), "файл не найден или к нему нет доступа"),
        (("permission denied",), "нет прав на чтение или запись файла"),
        (("no space left", "disk full"), "недостаточно места на диске"),
        (("invalid data found", "moov atom not found", "could not find codec parameters"), "файл повреждён или формат не поддерживается"),
        (("width not divisible", "height not divisible", "divisible by 2"), "размер кадра должен быть чётным"),
        (("cannot open", "fontconfig", "could not load font"), "не удалось загрузить шрифт для подписи"),
        (("unknown encoder", "encoder not found", "codec not currently supported"), "нужный кодек не поддерживается в ffmpeg"),
        (("error while filtering", "no such filter", "failed to configure"), "не удалось обработать видео с выбранными параметрами"),
    )
    for needles, message in rules:
        if any(n in low for n in needles):
            return f"{action}: {message}"

    lines = [
        ln.strip()
        for ln in text.splitlines()
        if ln.strip()
        and not ln.lstrip().startswith(("frame=", "size=", "video:", "lib", "configuration:", "built with", "ffmpeg version"))
    ]
    tail = " · ".join(lines[-2:]) if lines else text
    tail = " ".join(tail.split())
    if len(tail) > _MAX_ERR_TAIL_LEN:
        tail = tail[-_MAX_ERR_TAIL_LEN:].lstrip()
    return f"{action}: {tail}" if tail else action


def _load_meme_font(font_path: str, size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    if font_path:
        try:
            return ImageFont.truetype(font_path, max(8, int(size)))
        except OSError:
            pass
    return ImageFont.load_default()


def _measure_text_width(
    draw: ImageDraw.ImageDraw,
    text: str,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    stroke_width: int = 0,
) -> int:
    if not text:
        return 0
    bb = draw.textbbox((0, 0), text, font=font, stroke_width=stroke_width)
    return max(0, int(bb[2] - bb[0]))


def _split_long_word(
    word: str,
    draw: ImageDraw.ImageDraw,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    max_width: int,
    stroke_width: int = 0,
) -> list[str]:
    if not word:
        return []
    if _measure_text_width(draw, word, font, stroke_width) <= max_width:
        return [word]
    chunks: list[str] = []
    cur = ""
    for ch in word:
        cand = cur + ch
        if not cur or _measure_text_width(draw, cand, font, stroke_width) <= max_width:
            cur = cand
        else:
            chunks.append(cur)
            cur = ch
    if cur:
        chunks.append(cur)
    return chunks


def _wrap_text_lines(
    text: str,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    max_width: int,
    stroke_width: int = 0,
    measure_draw: ImageDraw.ImageDraw | None = None,
) -> list[str]:
    """Wrap Russian/Unicode text onto lines fitting within max_width, breaking overlong words."""
    normalized = (text or "").replace("\r\n", "\n").replace("\r", "\n")
    if not normalized.strip():
        return []
    limit = max(16, int(max_width))
    draw = measure_draw
    if draw is None:
        scratch = Image.new("RGB", (8, 8))
        draw = ImageDraw.Draw(scratch)

    lines: list[str] = []
    for para in normalized.split("\n"):
        words = para.split()
        if not words:
            continue
        cur = ""
        for wd in words:
            cand = f"{cur} {wd}".strip()
            if _measure_text_width(draw, cand, font, stroke_width) <= limit:
                cur = cand
                continue
            if cur:
                lines.append(cur)
                cur = ""
            if _measure_text_width(draw, wd, font, stroke_width) <= limit:
                cur = wd
            else:
                parts = _split_long_word(wd, draw, font, limit, stroke_width)
                lines.extend(parts[:-1])
                cur = parts[-1] if parts else ""
        if cur:
            lines.append(cur)
    return lines


def _fit_meme_text(
    text: str,
    font_path: str,
    max_width: int,
    max_height: int,
    start_size: int,
    min_size: int = 12,
    stroke_ratio: float = 0.08,
    line_spacing: float = 1.18,
    max_lines: int | None = None,
    measure_draw: ImageDraw.ImageDraw | None = None,
) -> tuple[list[str], int, int]:
    """Wrap text and step down font size until it fits inside (max_width, max_height)."""
    clean = (text or "").strip().upper()
    if not clean:
        return [], max(min_size, start_size), 1
    if len(clean) > MAX_MEME_TEXT_LEN:
        clean = clean[:MAX_MEME_TEXT_LEN].rstrip()

    draw = measure_draw
    if draw is None:
        scratch = Image.new("RGB", (8, 8))
        draw = ImageDraw.Draw(scratch)

    eff_start = max(8, int(start_size))
    eff_min = max(8, min(eff_start, int(min_size)))
    limit_w = max(24, int(max_width))
    limit_h = max(16, int(max_height))

    size = eff_start
    best: tuple[list[str], int, int] = ([], size, 1)
    while size >= eff_min:
        font = _load_meme_font(font_path, size)
        stroke = max(1, min(14, int(round(size * stroke_ratio))))
        wrap_w = max(16, limit_w - stroke * 2)
        lines = _wrap_text_lines(clean, font, wrap_w, stroke_width=stroke, measure_draw=draw)
        max_lw = max((_measure_text_width(draw, ln, font, stroke) for ln in lines), default=0)
        line_h = max(size + 2, int(round(size * line_spacing)))
        total_h = len(lines) * line_h + stroke * 2
        best = (lines, size, stroke)

        lines_ok = max_lines is None or len(lines) <= max_lines
        if lines_ok and max_lw <= limit_w and total_h <= limit_h:
            return best
        if not font_path:
            break
        step = 2 if size > 28 else 1
        next_size = size - step
        if next_size < eff_min and size > eff_min:
            size = eff_min
        else:
            size = next_size

    lines, final_size, final_stroke = best
    if max_lines is not None and len(lines) > max_lines:
        lines = lines[:max_lines]
        if lines[-1]:
            lines[-1] = lines[-1].rstrip()
    return lines, final_size, final_stroke


def _stream_rotation_deg(v_stream: dict[str, Any]) -> int:
    tags = v_stream.get("tags") or {}
    if isinstance(tags, dict) and "rotate" in tags:
        return int(round(_safe_float(tags.get("rotate"), 0.0)))
    for sd in v_stream.get("side_data_list") or []:
        if isinstance(sd, dict) and "rotation" in sd:
            return int(round(_safe_float(sd.get("rotation"), 0.0)))
    return 0


class MediaService:
    def __init__(self) -> None:
        self._has_nvenc: bool | None = None
        self._nvenc_lock = threading.Lock()

    def check_nvenc(self) -> bool:
        if self._has_nvenc is not None:
            return self._has_nvenc
        with self._nvenc_lock:
            if self._has_nvenc is not None:
                return self._has_nvenc
            try:
                res = subprocess.run(
                    ["ffmpeg", "-hide_banner", "-encoders"],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    timeout=8,
                    creationflags=NO_WINDOW,
                )
                self._has_nvenc = res.returncode == 0 and "h264_nvenc" in (res.stdout or "")
            except Exception:
                self._has_nvenc = False
            return self._has_nvenc

    def probe(self, file_path: str) -> dict[str, Any]:
        p = _clean_path_arg(file_path)
        if p is None or not p.exists() or not p.is_file():
            return {"ok": False, "error": "Файл не найден"}
        try:
            size_mb = round(p.stat().st_size / (1024 * 1024), 2)
        except OSError:
            return {"ok": False, "error": "Не удалось прочитать свойства файла"}

        ext = p.suffix.lower()
        if ext in IMAGE_EXTS:
            try:
                with Image.open(p) as im:
                    w, h = im.size
                    try:
                        exif = im.getexif()
                        if exif and exif.get(274) in (5, 6, 7, 8):
                            w, h = h, w
                    except Exception:
                        pass
                return {
                    "ok": True,
                    "path": str(p),
                    "name": p.name,
                    "kind": "image",
                    "width": int(w),
                    "height": int(h),
                    "duration": 0,
                    "size_mb": size_mb,
                    "has_audio": False,
                }
            except Exception:
                return {"ok": False, "error": "Не удалось прочитать картинку — возможно, файл повреждён"}

        try:
            res = subprocess.run(
                ["ffprobe", "-v", "quiet", "-print_format", "json", "-show_format", "-show_streams", str(p)],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=15,
                creationflags=NO_WINDOW,
            )
        except subprocess.TimeoutExpired:
            return {"ok": False, "error": "Проверка файла заняла слишком много времени"}
        except FileNotFoundError:
            return {"ok": False, "error": "Не найден ffprobe — проверь установку ffmpeg"}
        except Exception:
            return {"ok": False, "error": "Не удалось запустить проверку файла"}

        if res.returncode != 0 or not (res.stdout or "").strip():
            return {"ok": False, "error": "Не удалось прочитать медиафайл — возможно, он повреждён"}

        try:
            info = json.loads(res.stdout)
        except json.JSONDecodeError:
            return {"ok": False, "error": "Не удалось разобрать параметры файла"}

        streams = info.get("streams") or []
        fmt = info.get("format") or {}
        v_stream = next((s for s in streams if isinstance(s, dict) and s.get("codec_type") == "video"), {})
        has_audio = any(isinstance(s, dict) and s.get("codec_type") == "audio" for s in streams)
        if not v_stream and not has_audio:
            return {"ok": False, "error": "В файле не найдено видео или звука"}

        w = max(0, int(_safe_float(v_stream.get("width"), 0)))
        h = max(0, int(_safe_float(v_stream.get("height"), 0)))
        if abs(_stream_rotation_deg(v_stream)) % 180 == 90:
            w, h = h, w
        dur = max(0.0, _safe_float(fmt.get("duration") or v_stream.get("duration"), 0.0))
        return {
            "ok": True,
            "path": str(p),
            "name": p.name,
            "kind": "video",
            "width": w,
            "height": h,
            "duration": round(dur, 2),
            "size_mb": size_mb,
            "codec": str(v_stream.get("codec_name") or ""),
            "has_audio": has_audio,
        }

    def trim_lossless(self, file_path: str, start_sec: float, end_sec: float) -> dict[str, Any]:
        """V1: Fast lossless cut using ffmpeg -c copy."""
        src = _clean_path_arg(file_path)
        if src is None or not src.exists() or not src.is_file():
            return {"ok": False, "error": "Файл не найден"}

        raw_s = _safe_float(start_sec, math.nan)
        raw_e = _safe_float(end_sec, math.nan)
        if not math.isfinite(raw_s) or not math.isfinite(raw_e):
            return {"ok": False, "error": "Укажи корректное время начала и конца"}

        s = max(0.0, raw_s)
        e = raw_e
        if e <= s:
            return {"ok": False, "error": "Время конца должно быть больше начала"}

        info = self.probe(str(src))
        if not info.get("ok"):
            return {"ok": False, "error": info.get("error") or "Не удалось прочитать файл"}
        if info.get("kind") != "video":
            return {"ok": False, "error": "Выбери видеофайл"}

        dur = max(0.0, _safe_float(info.get("duration"), 0.0))
        if dur > 0:
            if s >= dur:
                return {"ok": False, "error": f"Начало выходит за длину видео ({dur:.1f} с)"}
            e = min(e, dur)
            if e <= s:
                return {"ok": False, "error": "Время конца должно быть больше начала"}

        out = _out_name(src, "trim", src.suffix or ".mp4")
        tmp_out = _temp_out_path(out)
        cmd = [
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-ss",
            f"{s:.3f}",
            "-to",
            f"{e:.3f}",
            "-i",
            str(src),
            "-c",
            "copy",
            "-avoid_negative_ts",
            "make_zero",
            str(tmp_out),
        ]
        committed = False
        try:
            res = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=180,
                creationflags=NO_WINDOW,
            )
            if res.returncode != 0 or not tmp_out.exists() or tmp_out.stat().st_size == 0:
                return {"ok": False, "error": _friendly_ffmpeg_error(res.stderr, "Ошибка обрезки")}
            final_out = _commit_temp_output(tmp_out, out)
            committed = True
            return {
                "ok": True,
                "output_path": str(final_out),
                "name": final_out.name,
                "size_mb": round(final_out.stat().st_size / (1024 * 1024), 2),
            }
        except subprocess.TimeoutExpired:
            return {"ok": False, "error": "Обрезка заняла слишком много времени и была остановлена"}
        except FileNotFoundError:
            return {"ok": False, "error": "Не найден ffmpeg — проверь, что он установлен"}
        except OSError as exc:
            return {"ok": False, "error": f"Не удалось сохранить файл: {exc.strerror or exc}"}
        finally:
            if not committed:
                _cleanup_file(tmp_out)

    def _compute_discord_bitrates(self, target_mb: float, duration_sec: float, has_audio: bool) -> dict[str, int] | None:
        """Compute safe video/audio bitrates with 12% headroom so output stays under target_mb."""
        total_kbps = (target_mb * 8192.0 * 0.88) / max(1.0, duration_sec)
        min_audio = 32 if has_audio else 0
        min_video = 32
        if total_kbps < (min_video + min_audio):
            return None

        if not has_audio:
            audio_kbps = 0
        elif total_kbps >= 320:
            audio_kbps = 96
        elif total_kbps >= 180:
            audio_kbps = 64
        elif total_kbps >= 110:
            audio_kbps = 48
        else:
            audio_kbps = 32

        video_kbps = int(total_kbps - audio_kbps)
        if video_kbps < min_video:
            video_kbps = min_video
        video_kbps = min(video_kbps, 25000)
        return {"video_kbps": video_kbps, "audio_kbps": audio_kbps}

    def _run_discord_encode(
        self,
        src: Path,
        tmp_out: Path,
        codec: str,
        video_kbps: int,
        audio_kbps: int,
        has_audio: bool,
        vf: list[str],
        tight: bool = False,
    ) -> subprocess.CompletedProcess[str]:
        maxrate = video_kbps if tight else max(video_kbps, int(video_kbps * 1.05))
        bufsize = video_kbps if tight else max(video_kbps, int(video_kbps * 1.5))

        cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src)]
        if vf:
            cmd += ["-vf", ",".join(vf)]
        if codec == "h264_nvenc":
            cmd += [
                "-c:v", "h264_nvenc",
                "-preset", "p5",
                "-rc", "vbr",
                "-b:v", f"{video_kbps}k",
                "-maxrate", f"{maxrate}k",
                "-bufsize", f"{bufsize}k",
                "-pix_fmt", "yuv420p",
            ]
        else:
            cmd += [
                "-c:v", "libx264",
                "-preset", "medium",
                "-b:v", f"{video_kbps}k",
                "-maxrate", f"{maxrate}k",
                "-bufsize", f"{bufsize}k",
                "-pix_fmt", "yuv420p",
            ]
        if has_audio and audio_kbps > 0:
            cmd += ["-c:a", "aac", "-b:a", f"{audio_kbps}k"]
        else:
            cmd += ["-an"]
        cmd += ["-movflags", "+faststart", str(tmp_out)]

        return subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=300,
            creationflags=NO_WINDOW,
        )

    def compress_discord(
        self,
        file_path: str,
        target_mb: float = 10.0,
        max_height: int = 720,
        use_nvenc: bool = True,
    ) -> dict[str, Any]:
        """V2: Compress video accurately under a target MB size (e.g. 10 / 25 / 50 MB for Discord)."""
        src = _clean_path_arg(file_path)
        if src is None or not src.exists() or not src.is_file():
            return {"ok": False, "error": "Файл не найден"}
        info = self.probe(str(src))
        if not info.get("ok") or info.get("kind") != "video":
            return {"ok": False, "error": "Выбери видеофайл"}

        dur = max(1.0, _safe_float(info.get("duration"), 1.0))
        target = max(1.0, min(500.0, _safe_float(target_mb, 10.0)))
        max_h = max(0, int(_safe_float(max_height, 0)))
        has_audio = bool(info.get("has_audio"))

        rates = self._compute_discord_bitrates(target, dur, has_audio)
        if rates is None:
            return {
                "ok": False,
                "error": f"Видео слишком длинное для лимита {target:g} МБ — выбери больший размер или обрежь клип",
            }
        video_kbps = rates["video_kbps"]
        audio_kbps = rates["audio_kbps"]

        vf: list[str] = []
        w = int(info.get("width") or 0)
        h = int(info.get("height") or 0)
        if max_h and h > max_h:
            even_max_h = max(2, max_h - (max_h % 2))
            vf.append(f"scale=-2:{even_max_h}")
        elif (w % 2 != 0) or (h % 2 != 0):
            vf.append("scale=trunc(iw/2)*2:trunc(ih/2)*2")

        out = _out_name(src, f"discord_{int(round(target))}mb", "mp4")
        codecs = ["h264_nvenc", "libx264"] if (use_nvenc and self.check_nvenc()) else ["libx264"]
        safe_limit_bytes = int(target * 1024 * 1024 * 0.95)

        tmp_out: Path | None = None
        committed = False
        used_codec = codecs[0]
        last_err = "Ошибка сжатия"

        try:
            encoded_ok = False
            for codec in codecs:
                _cleanup_file(tmp_out)
                tmp_out = _temp_out_path(out)
                used_codec = codec
                res = self._run_discord_encode(src, tmp_out, codec, video_kbps, audio_kbps, has_audio, vf, tight=False)
                if res.returncode == 0 and tmp_out.exists() and tmp_out.stat().st_size > 0:
                    encoded_ok = True
                    break
                last_err = _friendly_ffmpeg_error(res.stderr, "Ошибка сжатия")

            if not encoded_ok or tmp_out is None:
                return {"ok": False, "error": last_err}

            out_bytes = tmp_out.stat().st_size
            # One-shot tighter libx264 retry if single-pass VBR ever crept close to or over target
            if out_bytes > safe_limit_bytes and video_kbps > 36:
                ratio = (target * 1024 * 1024 * 0.86) / max(1, out_bytes)
                tight_kbps = max(32, int(video_kbps * min(0.85, ratio)))
                retry_tmp = _temp_out_path(out)
                try:
                    retry_res = self._run_discord_encode(
                        src, retry_tmp, "libx264", tight_kbps, audio_kbps, has_audio, vf, tight=True
                    )
                    if retry_res.returncode == 0 and retry_tmp.exists() and 0 < retry_tmp.stat().st_size < out_bytes:
                        _cleanup_file(tmp_out)
                        tmp_out = retry_tmp
                        retry_tmp = None
                        out_bytes = tmp_out.stat().st_size
                        used_codec = "libx264"
                finally:
                    _cleanup_file(retry_tmp)

            if out_bytes > int(target * 1024 * 1024):
                return {
                    "ok": False,
                    "error": f"Не удалось уложить видео в {target:g} МБ — попробуй меньшее разрешение или обрежь клип",
                }

            final_out = _commit_temp_output(tmp_out, out)
            committed = True
            out_mb = round(final_out.stat().st_size / (1024 * 1024), 2)
            return {
                "ok": True,
                "output_path": str(final_out),
                "name": final_out.name,
                "size_mb": out_mb,
                "orig_mb": info["size_mb"],
                "codec": used_codec,
                "target_mb": target,
            }
        except subprocess.TimeoutExpired:
            return {"ok": False, "error": "Сжатие заняло слишком много времени и было остановлено"}
        except FileNotFoundError:
            return {"ok": False, "error": "Не найден ffmpeg — проверь, что он установлен"}
        except OSError as exc:
            return {"ok": False, "error": f"Не удалось сохранить файл: {exc.strerror or exc}"}
        finally:
            if not committed:
                _cleanup_file(tmp_out)

    def create_image_meme(
        self,
        file_path: str,
        top_text: str = "",
        bottom_text: str = "",
        font_scale: float = 1.0,
        text_color: str = "#ffffff",
        copy_to_clip: bool = False,
    ) -> dict[str, Any]:
        src = _clean_path_arg(file_path)
        if src is None or not src.exists() or not src.is_file():
            return {"ok": False, "error": "Файл не найден"}

        out = _out_name(src, "meme", "png")
        tmp_out = _temp_out_path(out)
        committed = False
        try:
            with Image.open(src) as opened:
                im = ImageOps.exif_transpose(opened).convert("RGB")
            if max(im.size) > MAX_MEME_DIM:
                im.thumbnail((MAX_MEME_DIM, MAX_MEME_DIM), Image.Resampling.LANCZOS)
            w, h = im.size
            if w < 1 or h < 1:
                return {"ok": False, "error": "Некорректный размер изображения"}

            fill_color = str(text_color or "").strip() or "#ffffff"
            try:
                ImageColor.getrgb(fill_color)
            except ValueError:
                fill_color = "#ffffff"

            draw = ImageDraw.Draw(im)
            fp = _font_path_impact()
            scale = max(0.5, min(2.0, _safe_float(font_scale, 1.0)))
            max_font = max(14, min(180, int(min(w, h) * 0.22)))
            min_font = min(14, max_font)
            start_size = max(min_font, min(max_font, int(min(w, h) * 0.095 * scale)))
            max_text_w = max(24, int(w * 0.92))
            max_block_h = max(24, int(h * 0.43))

            def draw_block(text: str, is_bottom: bool) -> None:
                lines, fsize, stroke = _fit_meme_text(
                    text,
                    fp,
                    max_width=max_text_w,
                    max_height=max_block_h,
                    start_size=start_size,
                    min_size=min_font,
                    stroke_ratio=0.08,
                    line_spacing=1.18,
                    measure_draw=draw,
                )
                if not lines:
                    return
                font = _load_meme_font(fp, fsize)
                line_h = max(fsize + 2, int(round(fsize * 1.18)))
                total_h = line_h * len(lines)
                pad = max(stroke + 2, int(h * 0.04))
                y = max(pad, h - total_h - pad) if is_bottom else pad
                for ln in lines:
                    bb = draw.textbbox((0, 0), ln, font=font, stroke_width=stroke)
                    tw = max(0, bb[2] - bb[0])
                    x_visual = max(0, min(max(0, w - tw), (w - tw) // 2))
                    x = x_visual - bb[0]
                    draw.text(
                        (x, y),
                        ln,
                        font=font,
                        fill=fill_color,
                        stroke_width=stroke,
                        stroke_fill="#000000",
                    )
                    y += line_h

            draw_block(top_text, False)
            draw_block(bottom_text, True)

            im.save(tmp_out, "PNG")
            if not tmp_out.exists() or tmp_out.stat().st_size == 0:
                return {"ok": False, "error": "Не удалось сохранить картинку"}
            final_out = _commit_temp_output(tmp_out, out)
            committed = True
            copied = copy_image_to_clipboard(final_out).get("ok", False) if copy_to_clip else False
            return {
                "ok": True,
                "output_path": str(final_out),
                "name": final_out.name,
                "size_mb": round(final_out.stat().st_size / (1024 * 1024), 2),
                "copied": copied,
            }
        except OSError:
            return {"ok": False, "error": "Не удалось открыть или сохранить картинку"}
        except Exception:
            return {"ok": False, "error": "Не удалось создать мем из картинки"}
        finally:
            if not committed:
                _cleanup_file(tmp_out)

    def _build_drawtext_filters(
        self,
        text: str,
        is_bottom: bool,
        font_path: str,
        out_w: int,
        out_h: int,
    ) -> list[str]:
        if not font_path or not (text or "").strip():
            return []
        max_text_w = max(40, int(out_w * 0.90))
        max_block_h = max(24, int(out_h * 0.40))
        start_size = max(14, min(120, int(out_h * 0.095)))
        min_size = min(12, start_size)

        lines, fsize, border = _fit_meme_text(
            text,
            font_path,
            max_width=max_text_w,
            max_height=max_block_h,
            start_size=start_size,
            min_size=min_size,
            stroke_ratio=0.08,
            line_spacing=1.18,
            max_lines=MAX_VIDEO_TEXT_LINES,
        )
        if not lines:
            return []

        f_esc = _esc_ffmpeg_path(font_path)
        line_h = max(fsize + 2, int(round(fsize * 1.18)))
        total_h = line_h * len(lines)
        pad = max(border + 4, int(out_h * 0.04))
        start_y = max(pad, out_h - pad - total_h) if is_bottom else pad

        filters: list[str] = []
        for idx, ln in enumerate(lines):
            y_pos = min(max(0, out_h - fsize - border), start_y + idx * line_h)
            t = _esc_drawtext(ln)
            filters.append(
                f"drawtext=fontfile='{f_esc}':text='{t}':expansion=none:fontcolor=white"
                f":fontsize={fsize}:borderw={border}:bordercolor=black:x=(w-text_w)/2:y={y_pos}"
            )
        return filters

    def create_video_meme_or_gif(
        self,
        file_path: str,
        output_format: str = "gif",
        start_sec: float = 0.0,
        end_sec: float = 0.0,
        speed: float = 1.0,
        top_text: str = "",
        bottom_text: str = "",
        gif_width: int = 480,
        gif_fps: int = 15,
    ) -> dict[str, Any]:
        """V3: Turn a video into a crisp captioned GIF or sped-up/slow-mo MP4 meme."""
        src = _clean_path_arg(file_path)
        if src is None or not src.exists() or not src.is_file():
            return {"ok": False, "error": "Файл не найден"}
        info = self.probe(str(src))
        if not info.get("ok") or info.get("kind") != "video":
            return {"ok": False, "error": "Выбери видеофайл"}

        s = max(0.0, _safe_float(start_sec, 0.0))
        dur = max(0.0, _safe_float(info.get("duration"), 0.0))
        raw_end = _safe_float(end_sec, 0.0)
        if dur > 0 and s >= dur:
            return {"ok": False, "error": f"Начало выходит за длину видео ({dur:.1f} с)"}
        e = raw_end if raw_end > s else dur
        if dur > 0:
            e = min(e, dur)
        if e <= s:
            return {"ok": False, "error": "Неверный диапазон времени"}

        spd = max(0.25, min(4.0, _safe_float(speed, 1.0)))
        fmt = "gif" if str(output_format or "gif").strip().lower() == "gif" else "mp4"

        src_w = max(2, int(info.get("width") or 1280))
        src_h = max(2, int(info.get("height") or 720))

        vf_parts: list[str] = []
        if abs(spd - 1.0) > 0.01:
            vf_parts.append(f"setpts=PTS/{spd:.3f}")

        if fmt == "gif":
            w_clamped = max(240, min(960, int(_safe_float(gif_width, 480))))
            fps_clamped = max(6, min(24, int(_safe_float(gif_fps, 15))))
            out_w = w_clamped
            out_h = max(2, int(round(src_h * (w_clamped / src_w))) // 2 * 2)
            vf_parts.append(f"fps={fps_clamped}")
            vf_parts.append(f"scale={w_clamped}:-2:flags=lanczos")
        else:
            out_w = src_w - (src_w % 2)
            out_h = src_h - (src_h % 2)
            if (src_w % 2 != 0) or (src_h % 2 != 0):
                vf_parts.append("scale=trunc(iw/2)*2:trunc(ih/2)*2")

        fp = _font_path_impact()
        if fp:
            vf_parts.extend(self._build_drawtext_filters(top_text, False, fp, out_w, out_h))
            vf_parts.extend(self._build_drawtext_filters(bottom_text, True, fp, out_w, out_h))

        out = _out_name(src, "meme", fmt)
        tmp_out = _temp_out_path(out)
        base_in = [
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-ss",
            f"{s:.3f}",
            "-to",
            f"{e:.3f}",
            "-i",
            str(src),
        ]

        committed = False
        try:
            if fmt == "gif":
                chain = ",".join(vf_parts)
                prefix = f"{chain}," if chain else ""
                filt = (
                    f"{prefix}split[a][b];"
                    "[a]palettegen=max_colors=128:stats_mode=diff[p];"
                    "[b][p]paletteuse=dither=bayer:bayer_scale=3"
                )
                cmd = base_in + ["-vf", filt, "-loop", "0", str(tmp_out)]
            else:
                cmd = list(base_in)
                if vf_parts:
                    cmd += ["-vf", ",".join(vf_parts)]
                cmd += ["-c:v", "libx264", "-preset", "fast", "-crf", "22", "-pix_fmt", "yuv420p"]
                if info.get("has_audio"):
                    cmd += ["-filter:a", _build_atempo_chain(spd), "-c:a", "aac", "-b:a", "128k"]
                else:
                    cmd += ["-an"]
                cmd += ["-movflags", "+faststart", str(tmp_out)]

            res = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=240,
                creationflags=NO_WINDOW,
            )
            if res.returncode != 0 or not tmp_out.exists() or tmp_out.stat().st_size == 0:
                return {"ok": False, "error": _friendly_ffmpeg_error(res.stderr, "Ошибка рендера")}
            final_out = _commit_temp_output(tmp_out, out)
            committed = True
            return {
                "ok": True,
                "output_path": str(final_out),
                "name": final_out.name,
                "size_mb": round(final_out.stat().st_size / (1024 * 1024), 2),
                "format": fmt,
            }
        except subprocess.TimeoutExpired:
            return {"ok": False, "error": "Создание мема заняло слишком много времени и было остановлено"}
        except FileNotFoundError:
            return {"ok": False, "error": "Не найден ffmpeg — проверь, что он установлен"}
        except OSError as exc:
            return {"ok": False, "error": f"Не удалось сохранить файл: {exc.strerror or exc}"}
        finally:
            if not committed:
                _cleanup_file(tmp_out)

    def delete_export(self, file_path: str) -> dict[str, Any]:
        """Strictly delete a file only if its resolved path resides inside EXPORTS_DIR."""
        raw_str = str(file_path if file_path is not None else "").strip()
        if not raw_str or "\x00" in raw_str:
            return {"ok": False, "error": "Не указан путь к файлу"}
        try:
            exports_root = EXPORTS_DIR.resolve()
            raw = Path(raw_str)
            target = raw.resolve() if raw.is_absolute() else (exports_root / raw).resolve()
        except (OSError, ValueError):
            return {"ok": False, "error": "Некорректный путь к файлу"}
        if target == exports_root or exports_root not in target.parents:
            return {"ok": False, "error": "Удаление разрешено только внутри папки exports"}
        if not target.exists():
            return {"ok": False, "error": "Файл не найден"}
        if not target.is_file():
            return {"ok": False, "error": "Можно удалять только файлы"}
        try:
            target.unlink()
            return {"ok": True, "deleted": str(target), "name": target.name}
        except PermissionError:
            return {"ok": False, "error": "Файл сейчас открыт в другой программе — закрой его и попробуй снова"}
        except OSError as exc:
            return {"ok": False, "error": f"Не удалось удалить файл: {exc.strerror or exc}"}

    def list_exports(self) -> list[dict[str, Any]]:
        EXPORTS_DIR.mkdir(parents=True, exist_ok=True)
        items: list[tuple[Path, Any]] = []
        try:
            entries = list(EXPORTS_DIR.iterdir())
        except OSError:
            return []

        for f in entries:
            name = f.name
            if name.startswith(".") or ".tmp." in name:
                continue
            try:
                if not f.is_file():
                    continue
                st = f.stat()
                items.append((f, st))
            except OSError:
                continue

        items.sort(key=lambda pair: pair[1].st_mtime, reverse=True)
        result: list[dict[str, Any]] = []
        for f, st in items[:30]:
            result.append(
                {
                    "name": f.name,
                    "path": str(f),
                    "ext": f.suffix.lower().lstrip("."),
                    "size_mb": round(st.st_size / (1024 * 1024), 2),
                    "size_bytes": st.st_size,
                    "size_human": _format_bytes(st.st_size),
                    "mtime": datetime.fromtimestamp(st.st_mtime).strftime("%d.%m %H:%M"),
                    "mtime_ts": st.st_mtime,
                    "mtime_iso": datetime.fromtimestamp(st.st_mtime).isoformat(timespec="seconds"),
                }
            )
        return result
