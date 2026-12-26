// Карманный редактор клипов и мемов — Обрезка, Сжатие под Discord, Мемы и GIF, Готовые файлы
window.CC.modules = window.CC.modules || {};

window.CC.modules.media = async function (host) {
  const CC = window.CC;

  // Clean up any previous mount left behind before attaching fresh listeners/observers
  if (typeof window.__ccMediaCleanup === "function") {
    try {
      window.__ccMediaCleanup();
    } catch {}
  }

  const VIDEO_EXTS = new Set(["mp4", "mkv", "mov", "avi", "webm", "m4v", "wmv"]);
  const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "bmp"]);
  const COLOR_SWATCHES = [
    { hex: "#ffffff", label: "Белый" },
    { hex: "#fde047", label: "Жёлтый" },
    { hex: "#38bdf8", label: "Голубой" },
    { hex: "#fb7185", label: "Коралловый" },
  ];

  function ensureStyles() {
    if (document.getElementById("ccMediaComfortStyle")) return;
    const st = document.createElement("style");
    st.id = "ccMediaComfortStyle";
    st.textContent = `
      .med-root {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 14px;
      }
      .med-head-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
        min-width: 0;
      }
      .med-tab-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
        min-width: 0;
      }
      .med-stage-title {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        min-width: 0;
        flex: 1 1 180px;
      }
      .med-meta-chips {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
        margin-top: 10px;
        min-width: 0;
      }
      .med-shortcut-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
        margin-top: 10px;
        padding: 8px 11px;
        border-radius: 10px;
        background: var(--surface-sunken);
        border: 1px solid var(--border);
        font-size: 11.5px;
        color: var(--muted);
      }
      .med-shortcut-list {
        display: flex;
        align-items: center;
        gap: 9px;
        flex-wrap: wrap;
        min-width: 0;
      }
      .med-kbd {
        display: inline-block;
        padding: 1px 6px;
        border-radius: 5px;
        background: var(--pill-bg);
        border: 1px solid var(--border-strong);
        color: var(--text);
        font-family: Consolas, monospace;
        font-size: 11px;
        line-height: 1.4;
      }
      .med-key-status {
        font-variant-numeric: tabular-nums;
        color: var(--accent);
        font-weight: 600;
        min-height: 16px;
      }
      .med-time-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
      }
      .med-time-box {
        min-width: 0;
        padding: 10px;
        border-radius: 11px;
        background: var(--surface-sunken);
        border: 1px solid var(--border);
        display: flex;
        flex-direction: column;
        gap: 7px;
      }
      .med-nudge-row {
        display: flex;
        align-items: center;
        gap: 5px;
        min-width: 0;
      }
      .med-nudge-row .input {
        flex: 1 1 70px;
        min-width: 0;
        padding: 7px 9px;
        font-variant-numeric: tabular-nums;
      }
      .med-nudge-btn {
        padding: 7px 8px;
        flex-shrink: 0;
        font-variant-numeric: tabular-nums;
      }
      .med-range-track {
        position: relative;
        height: 8px;
        border-radius: 99px;
        background: var(--track);
        border: 1px solid var(--border);
        overflow: hidden;
      }
      .med-range-fill {
        position: absolute;
        top: 0;
        bottom: 0;
        background: var(--accent);
        border-radius: 99px;
        transition: left 0.08s ease, width 0.08s ease;
      }
      .med-range-fill.invalid { background: var(--danger); }
      .med-range-fill.warn { background: var(--warn); }
      .med-info-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
        min-width: 0;
      }
      .med-inline-msg {
        font-size: 12px;
        line-height: 1.4;
        color: var(--muted);
        min-width: 0;
      }
      .med-inline-msg.ok { color: var(--ok-text); }
      .med-inline-msg.warn { color: var(--warn-text); }
      .med-inline-msg.err { color: var(--danger-text); }
      .med-preset-btn.active,
      .med-filter-btn.active {
        background: var(--accent-soft);
        border-color: var(--accent-border);
        color: var(--text);
        font-weight: 700;
      }
      .med-bitrate-box {
        padding: 11px 12px;
        border-radius: 11px;
        background: var(--surface-sunken);
        border: 1px solid var(--border);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
      }
      .med-bitrate-val {
        font-size: 17px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        color: var(--text);
      }
      .med-meme-wrap {
        position: relative;
        display: inline-block;
        max-width: 100%;
        line-height: 0;
        border-radius: 10px;
        overflow: hidden;
        background: #000000;
      }
      .med-meme-wrap img,
      .med-meme-wrap video {
        display: block;
        max-width: 100%;
        max-height: 360px;
        width: auto;
        height: auto;
        border-radius: 10px;
      }
      .med-meme-text {
        position: absolute;
        left: 4%;
        right: 4%;
        text-align: center;
        font-family: Impact, "Arial Black", "Segoe UI", sans-serif;
        font-weight: 900;
        text-transform: uppercase;
        line-height: 1.08;
        letter-spacing: 0.4px;
        color: #ffffff;
        paint-order: stroke fill;
        -webkit-text-stroke: 4px #000000;
        white-space: pre-wrap;
        word-break: break-word;
        overflow-wrap: anywhere;
        pointer-events: none;
        user-select: none;
        text-shadow: 0 2px 0 #000000;
      }
      .med-meme-text.top { top: 4%; }
      .med-meme-text.bot { bottom: 4%; }
      .med-meme-text.bot.on-video { bottom: 52px; }
      .med-color-row {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
      }
      .med-swatch {
        width: 24px;
        height: 24px;
        border-radius: 7px;
        border: 1.5px solid var(--border-strong);
        cursor: pointer;
        padding: 0;
        flex-shrink: 0;
        background: transparent;
      }
      .med-swatch.active {
        border-color: var(--text);
        box-shadow: 0 0 0 2px var(--card), 0 0 0 3px var(--accent);
      }
      .med-busy-bar {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 10px 12px;
        border-radius: 10px;
        background: var(--surface-sunken);
        border: 1px solid var(--accent-border);
        font-size: 12.5px;
        color: var(--text);
      }
      .med-busy-dot {
        width: 9px;
        height: 9px;
        border-radius: 50%;
        background: var(--accent);
        flex-shrink: 0;
        animation: medPulse 1s ease-in-out infinite;
      }
      @keyframes medPulse {
        0%, 100% { opacity: 1; transform: scale(1); }
        50% { opacity: 0.35; transform: scale(0.75); }
      }
      .med-result-card {
        border-color: var(--ok-border);
      }
      .med-result-layout {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 14px;
        flex-wrap: wrap;
        min-width: 0;
      }
      .med-result-main {
        display: flex;
        align-items: flex-start;
        gap: 12px;
        min-width: 0;
        flex: 1 1 280px;
      }
      .med-result-thumb {
        width: 92px;
        height: 68px;
        border-radius: 9px;
        border: 1px solid var(--border);
        background: #000000;
        object-fit: cover;
        flex-shrink: 0;
        display: block;
      }
      .med-result-video-wrap {
        margin-top: 12px;
        border-radius: 11px;
        border: 1px solid var(--border);
        background: #000000;
        padding: 8px;
        display: grid;
        place-items: center;
      }
      .med-result-video-wrap video {
        max-width: 100%;
        max-height: 260px;
        border-radius: 8px;
        display: block;
      }
      .med-exp-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
        margin-bottom: 10px;
      }
      .med-exp-filters {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
        margin-bottom: 10px;
      }
      .med-table-wrap {
        width: 100%;
        overflow-x: auto;
        overflow-y: auto;
        max-height: 290px;
      }
      .med-table-name-cell {
        display: flex;
        align-items: center;
        gap: 7px;
        min-width: 0;
        max-width: 310px;
      }
      .med-table-name {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        min-width: 0;
      }
      .med-exp-actions {
        display: inline-flex;
        align-items: center;
        justify-content: flex-end;
        gap: 6px;
        flex-wrap: wrap;
      }
      .med-ico-inline {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }
      .med-ico-inline .cc-ico {
        width: 14px;
        height: 14px;
      }
      .med-stage-empty {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 10px;
        padding: 16px;
      }
      .med-stage-empty .cc-ico {
        width: 40px;
        height: 40px;
        color: var(--muted);
      }
      .med-video-err {
        padding: 14px;
        color: var(--danger-text);
        font-size: 12.5px;
      }
      .med-meme-grid3 {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 10px;
      }
      .med-btn-ico .cc-ico {
        width: 14px;
        height: 14px;
        margin: 0;
      }
      @media (max-width: 1180px) {
        .med-time-grid { grid-template-columns: minmax(0, 1fr); }
        .med-meme-grid3 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .med-table-name-cell { max-width: 220px; }
      }
      @media (max-width: 820px) {
        .med-meme-grid3 { grid-template-columns: minmax(0, 1fr); }
        .med-table-name-cell { max-width: 170px; }
      }
      @media (prefers-reduced-motion: reduce) {
        .med-busy-dot { animation: none; opacity: 1; }
      }
    `;
    document.head.appendChild(st);
  }

  ensureStyles();

  // Stable mount node inside host so internal re-renders never trigger unmount cleanup
  host.innerHTML = `<div class="med-root" id="medRoot"></div>`;
  const root = document.getElementById("medRoot");

  const hasNvenc = Boolean(CC.state && CC.state.has_nvenc);
  let disposed = false;
  let hostObserver = null;
  let memeResizeObs = null;
  let armedDeleteTimer = null;
  let armedDeleteKey = null;
  let statusFlashTimer = null;

  let current = null;
  let tab = "trim";
  let lastResult = null;
  let lastResultPreviewOpen = false;
  let lastVideoTime = 0;
  let exportFilter = "all";

  let trimStart = 0;
  let trimEnd = 10;

  let dcMb = 10;
  let dcH = 720;
  let dcNvenc = hasNvenc;

  let memeTop = "";
  let memeBot = "";
  let memeScale = 1.0;
  let memeColor = "#ffffff";
  let memeCopy = true;
  let memeFmt = "gif";
  let memeSpd = 1;
  let memeW = 480;
  let memeStart = 0;
  let memeEnd = 8;

  let busyAction = null;
  let busyLabel = "";
  let exportsList = [];

  function alive() {
    return !disposed && CC.page === "media" && Boolean(root && root.isConnected);
  }

  function ico(name, extraCls = "") {
    if (window.CC_ICONS && typeof window.CC_ICONS.svg === "function") {
      try {
        const markup = window.CC_ICONS.svg(name, extraCls);
        if (markup) return `<span class="med-ico-inline med-btn-ico">${markup}</span>`;
      } catch {}
    }
    return "";
  }

  function safeErr(err, fallback = "Что-то пошло не так") {
    const msg = err && err.message ? err.message : String(err || "");
    return msg.trim() || fallback;
  }

  function fmtSec(s) {
    const totalTenths = Math.round(Math.max(0, Number(s) || 0) * 10);
    const m = Math.floor(totalTenths / 600);
    const sec = ((totalTenths % 600) / 10).toFixed(1).padStart(4, "0");
    return `${String(m).padStart(2, "0")}:${sec}`;
  }

  function fmtSizeMb(mb) {
    const val = Number(mb);
    if (!Number.isFinite(val) || val < 0) return "—";
    if (val === 0) return "< 0.01 МБ";
    if (val < 1) return `${Math.max(1, Math.round(val * 1024))} КБ`;
    return `${val.toFixed(val >= 100 ? 1 : 2)} МБ`;
  }

  function round1(n) {
    return Math.round(Math.max(0, Number(n) || 0) * 10) / 10;
  }

  function getExt(nameOrPath) {
    const s = String(nameOrPath || "").toLowerCase();
    const dot = s.lastIndexOf(".");
    if (dot < 0) return "";
    return s.slice(dot + 1).replace(/[^a-z0-9]/g, "");
  }

  function fileKind(item) {
    const ext = String((item && item.ext) || getExt(item && item.name) || "").toLowerCase().replace(/^\./, "");
    if (ext === "gif") return "gif";
    if (IMAGE_EXTS.has(ext)) return "image";
    if (VIDEO_EXTS.has(ext)) return "video";
    return "other";
  }

  function kindLabel(kind) {
    if (kind === "gif") return "GIF";
    if (kind === "image") return "Картинка";
    if (kind === "video") return "Видео";
    return "Файл";
  }

  function kindIcon(kind) {
    if (kind === "gif") return "sparkles";
    if (kind === "image") return "image";
    return "film";
  }

  function canCopyImageExt(nameOrExt) {
    const ext = String(nameOrExt || "").includes(".") ? getExt(nameOrExt) : String(nameOrExt || "").toLowerCase().replace(/^\./, "");
    return IMAGE_EXTS.has(ext);
  }

  function isEditableTarget(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
    if (el.isContentEditable) return true;
    return Boolean(el.closest && el.closest("input, textarea, select, [contenteditable='true']"));
  }

  function isMediaBusy() {
    return busyAction === "trim" || busyAction === "compress" || busyAction === "meme_img" || busyAction === "meme_vid";
  }

  function disconnectObservers() {
    if (memeResizeObs) {
      memeResizeObs.disconnect();
      memeResizeObs = null;
    }
  }

  function clearArmedDelete() {
    if (armedDeleteTimer) {
      clearTimeout(armedDeleteTimer);
      armedDeleteTimer = null;
    }
    armedDeleteKey = null;
  }

  function clearFlashTimer() {
    if (statusFlashTimer) {
      clearTimeout(statusFlashTimer);
      statusFlashTimer = null;
    }
  }

  function releaseMediaElements(scopeEl) {
    if (!scopeEl || typeof scopeEl.querySelectorAll !== "function") return;
    scopeEl.querySelectorAll("video").forEach((v) => {
      try {
        v.pause();
        v.onerror = null;
        v.onloadedmetadata = null;
        v.ontimeupdate = null;
        v.removeAttribute("src");
        v.load();
      } catch {}
    });
    scopeEl.querySelectorAll("img[data-cc-media-src='1']").forEach((im) => {
      try {
        im.onload = null;
        im.onerror = null;
        im.removeAttribute("src");
      } catch {}
    });
  }

  function cleanup() {
    if (disposed) return;
    disposed = true;
    disconnectObservers();
    clearArmedDelete();
    clearFlashTimer();
    if (hostObserver) {
      hostObserver.disconnect();
      hostObserver = null;
    }
    if (window.__ccMediaKeyHandler) {
      window.removeEventListener("keydown", window.__ccMediaKeyHandler);
      window.__ccMediaKeyHandler = null;
    }
    releaseMediaElements(root);
    if (window.__ccMediaCleanup === cleanup) {
      window.__ccMediaCleanup = null;
    }
  }

  window.__ccMediaCleanup = cleanup;

  hostObserver = new MutationObserver(() => {
    if (!disposed && (CC.page !== "media" || !root.isConnected)) {
      cleanup();
    }
  });
  hostObserver.observe(host, { childList: true });

  async function callApi(method, ...args) {
    try {
      return await CC.api(method, ...args);
    } catch (err) {
      throw new Error(safeErr(err, "Не удалось связаться с программой"));
    }
  }

  async function refreshExports(showErrorToast = false) {
    try {
      const rows = await callApi("media_exports");
      if (!disposed) exportsList = Array.isArray(rows) ? rows : [];
      return exportsList;
    } catch (err) {
      if (showErrorToast) CC.toast(`Не удалось обновить список: ${safeErr(err)}`, "err");
      if (!disposed) exportsList = [];
      return [];
    }
  }

  async function openExportsFolder() {
    try {
      const r = await callApi("open_folder", "exports");
      if (r && r.ok === false) CC.toast(r.error || "Не удалось открыть папку exports", "err");
    } catch (err) {
      CC.toast(`Ошибка открытия папки: ${safeErr(err)}`, "err");
    }
  }

  async function revealExportFile(path) {
    if (!path) return;
    try {
      const r = await callApi("reveal_file", path);
      if (r && r.ok === false) CC.toast(r.error || "Не удалось показать файл", "err");
    } catch (err) {
      CC.toast(`Ошибка: ${safeErr(err)}`, "err");
    }
  }

  async function copyExportImage(path, btnEl) {
    if (!path || busyAction) return;
    const orig = btnEl ? btnEl.innerHTML : "";
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = "Копирую…";
    }
    try {
      const r = await callApi("media_copy_image", path);
      if (r && r.ok) {
        CC.toast("Скопировано! Жми Ctrl+V в Discord", "ok");
      } else {
        CC.toast((r && r.error) || "Не удалось скопировать картинку", "err");
      }
    } catch (err) {
      CC.toast(`Ошибка копирования: ${safeErr(err)}`, "err");
    } finally {
      if (alive() && btnEl && btnEl.isConnected) {
        btnEl.disabled = false;
        btnEl.innerHTML = orig;
      }
    }
  }

  function flashStatus(msg) {
    const el = root.querySelector("#medKeyStatus");
    if (!el) return;
    el.textContent = msg;
    clearFlashTimer();
    statusFlashTimer = setTimeout(() => {
      if (!alive()) return;
      const curEl = root.querySelector("#medKeyStatus");
      if (curEl) curEl.textContent = "";
    }, 1800);
  }

  function getActiveVideo() {
    return root ? root.querySelector("#medVideo") : null;
  }

  function syncVideoTime() {
    const vid = getActiveVideo();
    if (vid && Number.isFinite(vid.currentTime)) {
      lastVideoTime = vid.currentTime;
    }
  }

  function clampVideoTime(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return 0;
    const dur = current && current.kind === "video" ? Math.max(0, Number(current.duration) || 0) : 0;
    const clamped = dur > 0 ? Math.min(dur, Math.max(0, n)) : Math.max(0, n);
    return round1(clamped);
  }

  function getRangeValidation(startVal, endVal, speedVal = 1) {
    const hasVid = Boolean(current && current.kind === "video");
    const dur = hasVid ? Math.max(0, Number(current.duration) || 0) : 0;
    const s = Number(startVal);
    const e = Number(endVal);

    if (!Number.isFinite(s) || !Number.isFinite(e)) {
      return {
        valid: false,
        severity: "err",
        badgeClass: "pill-danger",
        badgeText: "На выходе: —",
        message: "Укажи корректные числа для начала и конца",
        duration: 0,
        pctStart: 0,
        pctWidth: 0,
      };
    }
    if (s < 0) {
      return {
        valid: false,
        severity: "err",
        badgeClass: "pill-danger",
        badgeText: "На выходе: —",
        message: "Начало не может быть меньше 0 сек",
        duration: 0,
        pctStart: 0,
        pctWidth: 0,
      };
    }
    if (e <= s) {
      return {
        valid: false,
        severity: "err",
        badgeClass: "pill-danger",
        badgeText: "На выходе: —",
        message: "Конец должен быть больше начала",
        duration: 0,
        pctStart: dur > 0 ? Math.min(100, (s / dur) * 100) : 0,
        pctWidth: 0,
      };
    }
    if (hasVid && dur > 0 && s >= dur) {
      return {
        valid: false,
        severity: "err",
        badgeClass: "pill-danger",
        badgeText: "На выходе: —",
        message: `Начало выходит за длину видео (${fmtSec(dur)})`,
        duration: 0,
        pctStart: 100,
        pctWidth: 0,
      };
    }

    const clampedEnd = dur > 0 ? Math.min(e, dur) : e;
    const clipDur = Math.max(0, clampedEnd - s);
    const spd = Number.isFinite(Number(speedVal)) && Number(speedVal) > 0 ? Number(speedVal) : 1;
    const outDur = clipDur / spd;
    const speedNote = Math.abs(spd - 1) > 0.01 ? ` (${fmtSec(outDur)} при ${spd}×)` : "";
    const exceeds = hasVid && dur > 0 && e > dur + 0.05;
    const pctStart = dur > 0 ? Math.max(0, Math.min(100, (s / dur) * 100)) : 0;
    const pctEnd = dur > 0 ? Math.max(pctStart, Math.min(100, (clampedEnd / dur) * 100)) : 100;

    return {
      valid: true,
      severity: exceeds ? "warn" : "ok",
      badgeClass: exceeds ? "pill-warn" : "pill-accent",
      badgeText: `На выходе: ${fmtSec(exceeds ? clipDur : e - s)}${speedNote}`,
      message: exceeds
        ? `Конец больше длины видео (${fmtSec(dur)}) — отрежем по последнему кадру`
        : "Диапазон готов к обработке",
      duration: clipDur,
      outDuration: outDur,
      pctStart,
      pctWidth: Math.max(1, pctEnd - pctStart),
    };
  }

  function updateTrimUI() {
    const badge = root.querySelector("#trDurBadge");
    const msg = root.querySelector("#trMsg");
    const fill = root.querySelector("#trRangeFill");
    const btn = root.querySelector("#trGo");
    const hasVid = Boolean(current && current.kind === "video");
    const v = getRangeValidation(trimStart, trimEnd);
    const busy = isMediaBusy();

    if (badge) {
      badge.className = `pill ${hasVid ? v.badgeClass : ""}`;
      badge.textContent = v.badgeText;
    }
    if (msg) {
      msg.className = `med-inline-msg ${!hasVid ? "" : v.severity}`;
      msg.textContent = hasVid ? v.message : "Выбери видеофайл сверху, чтобы обрезать его без потерь";
    }
    if (fill) {
      fill.classList.toggle("invalid", hasVid && !v.valid);
      fill.classList.toggle("warn", hasVid && v.valid && v.severity === "warn");
      fill.style.left = `${v.pctStart}%`;
      fill.style.width = `${hasVid ? v.pctWidth : 0}%`;
    }
    if (btn) {
      btn.disabled = busy || !hasVid || !v.valid;
      if (busyAction === "trim") {
        btn.innerHTML = `${ico("scissors")}<span>${CC.esc(busyLabel || "Обрезаем клип…")}</span>`;
      } else {
        btn.innerHTML = `${ico("scissors")}<span>Обрезать без потерь</span>`;
      }
    }
  }

  function updateMemeVideoUI() {
    const badge = root.querySelector("#mmDurBadge");
    const msg = root.querySelector("#mmVidMsg");
    const fill = root.querySelector("#mmRangeFill");
    const btn = root.querySelector("#mmGoVid");
    const wWrap = root.querySelector("#mmWWrap");
    const wSel = root.querySelector("#mmW");
    const hasVid = Boolean(current && current.kind === "video");
    const v = getRangeValidation(memeStart, memeEnd, memeSpd);
    const busy = isMediaBusy();

    if (wWrap) wWrap.style.opacity = memeFmt === "gif" ? "1" : "0.45";
    if (wSel) wSel.disabled = busy || memeFmt !== "gif";
    if (badge) {
      badge.className = `pill ${hasVid ? v.badgeClass : ""}`;
      badge.textContent = v.badgeText;
    }
    if (fill) {
      fill.classList.toggle("invalid", hasVid && !v.valid);
      fill.classList.toggle("warn", hasVid && v.valid && v.severity === "warn");
      fill.style.left = `${v.pctStart}%`;
      fill.style.width = `${hasVid ? v.pctWidth : 0}%`;
    }
    if (msg) {
      if (!hasVid) {
        msg.className = "med-inline-msg";
        msg.textContent = "";
      } else if (!v.valid) {
        msg.className = "med-inline-msg err";
        msg.textContent = v.message;
      } else if (memeFmt === "gif" && v.outDuration > 12) {
        msg.className = "med-inline-msg warn";
        msg.textContent = "Для лёгкой GIF лучше держать кусок до 10–12 секунд";
      } else if (v.severity === "warn") {
        msg.className = "med-inline-msg warn";
        msg.textContent = v.message;
      } else {
        msg.className = "med-inline-msg ok";
        msg.textContent = memeFmt === "gif" ? "Диапазон готов для GIF" : "Диапазон готов для MP4";
      }
    }
    if (btn) {
      btn.disabled = busy || !hasVid || !v.valid;
      if (busyAction === "meme_vid") {
        btn.innerHTML = `${ico("film")}<span>${CC.esc(busyLabel || "Рендерим…")}</span>`;
      } else {
        btn.innerHTML = `${ico("film")}<span>${memeFmt === "gif" ? "Сделать GIF" : "Сделать MP4"}</span>`;
      }
    }
  }

  function calcDiscordEstimate(targetMb, maxHeight) {
    if (!current || current.kind !== "video") return null;
    const dur = Math.max(1.0, Number(current.duration) || 1.0);
    const target = Math.max(1.0, Number(targetMb) || 10.0);
    const totalKbps = (target * 8192.0 * 0.90) / dur;
    let audioKbps = current.has_audio ? 96 : 0;
    if (totalKbps < 260 && audioKbps) audioKbps = 64;
    const videoKbps = Math.max(120, Math.floor(totalKbps - audioKbps));
    const mbps = videoKbps / 1000;
    const mbpsStr = mbps >= 10 ? mbps.toFixed(1) : mbps.toFixed(2);
    const srcH = Number(current.height) || 720;
    const effH = Number(maxHeight) > 0 ? Math.min(Number(maxHeight), srcH) : srcH;
    const minGood = effH >= 1080 ? 2500 : effH >= 720 ? 1200 : 600;
    const minOk = effH >= 1080 ? 1200 : effH >= 720 ? 600 : 300;
    let pillClass = "pill-ok";
    let label = "Чёткое качество";
    if (videoKbps < minOk) {
      pillClass = "pill-danger";
      label = "Тесно — лучше 480p или больше МБ";
    } else if (videoKbps < minGood) {
      pillClass = "pill-warn";
      label = "Среднее качество";
    }
    return { videoKbps, audioKbps, mbpsStr, pillClass, label, target, effH, srcH };
  }

  function updateDiscordUI() {
    const valEl = root.querySelector("#dcBitrateVal");
    const metaEl = root.querySelector("#dcBitrateMeta");
    const pillEl = root.querySelector("#dcQualityPill");
    const noteEl = root.querySelector("#dcNote");
    const btn = root.querySelector("#dcGo");
    const hasVid = Boolean(current && current.kind === "video");
    const busy = isMediaBusy();

    const presetVals = [10, 25, 50];
    const isPreset = presetVals.some((p) => Math.abs(p - Number(dcMb)) < 0.01);
    root.querySelectorAll("[data-sz]").forEach((b) => {
      const sz = b.dataset.sz;
      b.classList.toggle("active", sz === "custom" ? !isPreset : Math.abs(Number(sz) - Number(dcMb)) < 0.01);
    });

    const invalidMb = !Number.isFinite(Number(dcMb)) || Number(dcMb) < 1 || Number(dcMb) > 500;
    if (btn) {
      btn.disabled = busy || !hasVid || invalidMb;
      if (busyAction === "compress") {
        btn.innerHTML = `${ico("bolt")}<span>${CC.esc(busyLabel || "Сжимаем под Discord…")}</span>`;
      } else {
        btn.innerHTML = `${ico("bolt")}<span>Сжать под Discord</span>`;
      }
    }

    if (!hasVid) {
      if (valEl) valEl.textContent = "—";
      if (metaEl) metaEl.textContent = "Выбери видео, чтобы рассчитать битрейт";
      if (pillEl) {
        pillEl.className = "pill";
        pillEl.textContent = "Ожидает видео";
      }
      if (noteEl) {
        noteEl.className = "med-inline-msg";
        noteEl.textContent = "";
      }
      return;
    }

    if (invalidMb) {
      if (valEl) valEl.textContent = "—";
      if (metaEl) metaEl.textContent = "Укажи размер от 1 до 500 МБ";
      if (pillEl) {
        pillEl.className = "pill pill-danger";
        pillEl.textContent = "Неверный размер";
      }
      if (noteEl) {
        noteEl.className = "med-inline-msg err";
        noteEl.textContent = "Введите число от 1 до 500";
      }
      return;
    }

    const est = calcDiscordEstimate(dcMb, dcH);
    if (valEl) valEl.textContent = `~${est.mbpsStr} Мбит/с`;
    if (metaEl) {
      metaEl.textContent = est.audioKbps
        ? `Видео ~${est.videoKbps} кбит/с · звук ${est.audioKbps} кбит/с · запас 10%`
        : `Видео ~${est.videoKbps} кбит/с · без звука · запас 10%`;
    }
    if (pillEl) {
      pillEl.className = `pill ${est.pillClass}`;
      pillEl.textContent = est.label;
    }
    if (noteEl) {
      const notes = [];
      let sev = "";
      if (Number(current.size_mb) > 0 && Number(current.size_mb) <= est.target) {
        sev = "ok";
        notes.push(`Файл уже ${fmtSizeMb(current.size_mb)} — влезает в ${est.target} МБ без сжатия`);
      } else {
        notes.push(`Цель: ужать с ${fmtSizeMb(current.size_mb)} до < ${est.target} МБ`);
      }
      if (Number(dcH) > 0 && est.srcH > 0 && Number(dcH) > est.srcH) {
        notes.push(`оригинал ${est.srcH}p — увеличивать не будем`);
      }
      noteEl.className = `med-inline-msg ${sev}`;
      noteEl.textContent = notes.join(" · ");
    }
  }

  function updateMemeOverlay() {
    const ovTop = root.querySelector("#medOvTop");
    const ovBot = root.querySelector("#medOvBot");
    const mediaEl = root.querySelector("#medPreviewImg") || root.querySelector("#medVideo");
    if (!ovTop || !ovBot || !mediaEl) return;

    const isVid = mediaEl.tagName === "VIDEO";
    const rect = mediaEl.getBoundingClientRect();
    const w = rect.width || mediaEl.clientWidth || 320;
    const h = rect.height || mediaEl.clientHeight || 240;
    const effScale = isVid ? 1.0 : memeScale;
    const fontSize = Math.max(13, Math.round(Math.min(w, h) * 0.092 * effScale));
    const strokePx = Math.max(2, Math.round(fontSize * 0.14));

    const topTxt = memeTop.trim();
    const botTxt = memeBot.trim();
    ovTop.textContent = topTxt;
    ovBot.textContent = botTxt;
    ovTop.style.display = topTxt ? "block" : "none";
    ovBot.style.display = botTxt ? "block" : "none";

    [ovTop, ovBot].forEach((el) => {
      el.style.fontSize = `${fontSize}px`;
      el.style.color = isVid ? "#ffffff" : memeColor;
      el.style.webkitTextStroke = `${strokePx}px #000000`;
    });
  }

  function syncBusyControls() {
    const busy = isMediaBusy();
    const pick = root.querySelector("#medPick");
    if (pick) pick.disabled = busy || busyAction === "pick";
    root.querySelectorAll(".tab-btn").forEach((b) => {
      b.disabled = busy;
    });
    const imgBtn = root.querySelector("#mmGoImg");
    if (imgBtn) {
      imgBtn.disabled = busy || !(current && current.kind === "image");
      imgBtn.innerHTML = busyAction === "meme_img"
        ? `${ico("flame")}<span>${CC.esc(busyLabel || "Собираем мем…")}</span>`
        : `${ico("flame")}<span>Сделать мем (PNG)</span>`;
    }
    const bar = root.querySelector("#medBusyBar");
    if (bar) {
      bar.style.display = busy ? "flex" : "none";
      const lbl = bar.querySelector("#medBusyLabel");
      if (lbl) lbl.textContent = busyLabel || "Обрабатываем файл…";
    }
    updateTrimUI();
    updateDiscordUI();
    updateMemeVideoUI();
  }

  function beginBusy(action, label) {
    busyAction = action;
    busyLabel = label;
    syncBusyControls();
  }

  function endBusy() {
    busyAction = null;
    busyLabel = "";
    if (alive()) syncBusyControls();
  }

  function applyStartTime(targetMode, val) {
    const t = clampVideoTime(val);
    if (targetMode === "meme") {
      memeStart = t;
      const el = root.querySelector("#mmS");
      if (el) el.value = String(t);
      updateMemeVideoUI();
      flashStatus(`От: ${fmtSec(t)}`);
    } else {
      trimStart = t;
      const el = root.querySelector("#trStart");
      if (el) el.value = String(t);
      updateTrimUI();
      flashStatus(`Старт: ${fmtSec(t)}`);
    }
  }

  function applyEndTime(targetMode, val) {
    const t = clampVideoTime(val);
    if (targetMode === "meme") {
      memeEnd = t;
      const el = root.querySelector("#mmE");
      if (el) el.value = String(t);
      updateMemeVideoUI();
      flashStatus(`До: ${fmtSec(t)}`);
    } else {
      trimEnd = t;
      const el = root.querySelector("#trEnd");
      if (el) el.value = String(t);
      updateTrimUI();
      flashStatus(`Конец: ${fmtSec(t)}`);
    }
  }

  function setStartFromPlayer(targetMode) {
    const vid = getActiveVideo();
    if (!vid) return;
    applyStartTime(targetMode, vid.currentTime);
  }

  function setEndFromPlayer(targetMode) {
    const vid = getActiveVideo();
    if (!vid) return;
    applyEndTime(targetMode, vid.currentTime);
  }

  function seekPlayerTo(sec) {
    const vid = getActiveVideo();
    if (!vid || !Number.isFinite(Number(sec))) return;
    const t = clampVideoTime(sec);
    try {
      vid.currentTime = t;
      lastVideoTime = t;
      flashStatus(`Кадр: ${fmtSec(t)}`);
    } catch {}
  }

  function bindKeyboardShortcuts() {
    if (window.__ccMediaKeyHandler) {
      window.removeEventListener("keydown", window.__ccMediaKeyHandler);
      window.__ccMediaKeyHandler = null;
    }

    const handler = (e) => {
      if (!alive()) {
        window.removeEventListener("keydown", handler);
        if (window.__ccMediaKeyHandler === handler) window.__ccMediaKeyHandler = null;
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if (isEditableTarget(e.target)) return;

      const vid = getActiveVideo();
      if (!vid || !current || current.kind !== "video") return;

      const code = e.code;
      const key = e.key;

      if (code === "Space" || key === " ") {
        const t = e.target;
        if (t && t.closest && t.closest("button, a")) return;
        e.preventDefault();
        if (vid.paused) {
          vid.play().catch(() => {});
          flashStatus("Играет");
        } else {
          vid.pause();
          flashStatus("Пауза");
        }
        return;
      }

      if (code === "BracketLeft" || key === "[") {
        e.preventDefault();
        setStartFromPlayer(tab === "meme" ? "meme" : "trim");
        return;
      }

      if (code === "BracketRight" || key === "]") {
        e.preventDefault();
        setEndFromPlayer(tab === "meme" ? "meme" : "trim");
        return;
      }

      if (code === "ArrowLeft" || key === "ArrowLeft" || code === "ArrowRight" || key === "ArrowRight") {
        e.preventDefault();
        const step = e.shiftKey ? 5 : 1;
        const delta = (code === "ArrowRight" || key === "ArrowRight") ? step : -step;
        const next = clampVideoTime(vid.currentTime + delta);
        try {
          vid.currentTime = next;
          lastVideoTime = next;
          flashStatus(`${delta > 0 ? "+" : "−"}${step}с → ${fmtSec(next)}`);
        } catch {}
      }
    };

    window.__ccMediaKeyHandler = handler;
    window.addEventListener("keydown", handler);
  }

  function renderMetaChips(isVid, isImg) {
    const chips = [];
    if (current) {
      if (current.width > 0 && current.height > 0) {
        chips.push(`<span class="pill pill-accent">${CC.esc(current.width)}×${CC.esc(current.height)}</span>`);
      }
      if (isVid) {
        chips.push(`<span class="pill">${ico("timer")}<span>${fmtSec(current.duration)}</span></span>`);
      }
      chips.push(`<span class="pill">${CC.esc(fmtSizeMb(current.size_mb))}</span>`);
      if (isVid && current.codec) {
        chips.push(`<span class="pill">${CC.esc(String(current.codec).toUpperCase())}</span>`);
      }
      if (isVid) {
        chips.push(`<span class="pill">${current.has_audio ? "Со звуком" : "Без звука"}</span>`);
      }
      if (isImg) {
        chips.push(`<span class="pill">Картинка</span>`);
      }
    }
    chips.push(
      hasNvenc
        ? `<span class="pill pill-ok" title="Доступно аппаратное ускорение видеокартой">${ico("bolt")}<span>NVENC готов</span></span>`
        : `<span class="pill" title="Используется обычное сжатие процессором">CPU режим</span>`
    );
    return chips.join("");
  }

  function renderResultCard() {
    if (!lastResult) return "";
    const kind = fileKind({ name: lastResult.name, ext: lastResult.format || getExt(lastResult.name) });
    const canCopy = canCopyImageExt(lastResult.name);
    const hasImgThumb = (kind === "image" || kind === "gif") && Boolean(lastResult.preview_url);
    const isVidOut = kind === "video" && Boolean(lastResult.preview_url);
    const delKey = `res:${lastResult.output_path}`;
    const isArmed = armedDeleteKey === delKey;
    const savedPct = lastResult.orig_mb && Number(lastResult.orig_mb) > 0 && Number(lastResult.size_mb) < Number(lastResult.orig_mb)
      ? Math.round((1 - Number(lastResult.size_mb) / Number(lastResult.orig_mb)) * 100)
      : 0;

    return `
      <div class="card med-result-card">
        <div class="med-result-layout">
          <div class="med-result-main">
            ${hasImgThumb ? `<img class="med-result-thumb" data-cc-media-src="1" src="${CC.esc(lastResult.preview_url)}" alt="${CC.esc(lastResult.name)}" />` : ""}
            <div style="min-width:0;flex:1">
              <div style="font-weight:700;color:var(--ok-text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${CC.esc(lastResult.name)}">
                ✓ Готово: ${CC.esc(lastResult.name)}
              </div>
              <div class="med-meta-chips" style="margin-top:6px">
                <span class="pill pill-ok">${CC.esc(fmtSizeMb(lastResult.size_mb))}</span>
                ${lastResult.orig_mb ? `<span class="pill">было ${CC.esc(fmtSizeMb(lastResult.orig_mb))}${savedPct > 0 ? ` (−${savedPct}%)` : ""}</span>` : ""}
                ${lastResult.codec ? `<span class="pill">${CC.esc(lastResult.codec === "h264_nvenc" ? "NVENC" : lastResult.codec)}</span>` : ""}
                ${lastResult.copied ? `<span class="pill pill-accent">Уже в буфере (Ctrl+V)</span>` : ""}
              </div>
            </div>
          </div>
          <div class="med-exp-actions">
            ${isVidOut ? `<button type="button" class="btn btn-sm" id="resTogglePreview">${ico("eye")}<span>${lastResultPreviewOpen ? "Скрыть" : "Превью"}</span></button>` : ""}
            ${canCopy ? `<button type="button" class="btn btn-sm btn-primary" id="resCopy">${ico("clipboard")}<span>Скопировать картинку</span></button>` : ""}
            <button type="button" class="btn btn-sm" id="resReveal">${ico("folder")}<span>Показать в папке</span></button>
            <button type="button" class="btn btn-sm" id="resOpenExports">${ico("folderOpen")}<span>Открыть папку exports</span></button>
            <button type="button" class="btn btn-sm ${isArmed ? "btn-danger" : ""}" id="resDelete" data-del-key="${CC.esc(delKey)}">${ico("trash")}<span>${isArmed ? "Точно?" : "Удалить"}</span></button>
            <button type="button" class="btn btn-sm" id="resDismiss" title="Скрыть карточку">${ico("close")}</button>
          </div>
        </div>
        ${isVidOut && lastResultPreviewOpen ? `
          <div class="med-result-video-wrap">
            <video id="medResultVideo" src="${CC.esc(lastResult.preview_url)}" controls preload="metadata"></video>
          </div>
        ` : ""}
      </div>
    `;
  }

  function renderExportsCard() {
    const counts = { all: exportsList.length, video: 0, gif: 0, image: 0 };
    exportsList.forEach((e) => {
      const k = fileKind(e);
      if (k === "video") counts.video += 1;
      else if (k === "gif") counts.gif += 1;
      else if (k === "image") counts.image += 1;
    });

    const filtered = exportFilter === "all"
      ? exportsList
      : exportsList.filter((e) => fileKind(e) === exportFilter);

    return `
      <div class="card">
        <div class="med-exp-head">
          <div class="row" style="gap:8px">
            <span style="font-weight:600;font-size:14px">Готовые файлы</span>
            <span class="pill">${counts.all} шт.</span>
          </div>
          <div class="row" style="gap:6px">
            <button type="button" class="btn btn-sm" id="expRefresh" ${busyAction === "exports" ? "disabled" : ""}>${ico("refresh")}<span>Обновить</span></button>
            <button type="button" class="btn btn-sm" id="expOpenFolder">${ico("folderOpen")}<span>Открыть папку exports</span></button>
          </div>
        </div>

        <div class="med-exp-filters">
          <button type="button" class="btn btn-sm med-filter-btn ${exportFilter === "all" ? "active" : ""}" data-ef="all">Все · ${counts.all}</button>
          <button type="button" class="btn btn-sm med-filter-btn ${exportFilter === "video" ? "active" : ""}" data-ef="video">Видео · ${counts.video}</button>
          <button type="button" class="btn btn-sm med-filter-btn ${exportFilter === "gif" ? "active" : ""}" data-ef="gif">GIF · ${counts.gif}</button>
          <button type="button" class="btn btn-sm med-filter-btn ${exportFilter === "image" ? "active" : ""}" data-ef="image">Картинки · ${counts.image}</button>
        </div>

        <div class="med-table-wrap">
          ${filtered.length ? `
            <table class="table">
              <thead>
                <tr>
                  <th>Файл</th>
                  <th>Тип</th>
                  <th>Размер</th>
                  <th>Когда</th>
                  <th style="text-align:right">Действия</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.map((e) => {
                  const k = fileKind(e);
                  const canCopy = k === "image" && canCopyImageExt(e.ext || e.name);
                  const delKey = `exp:${e.path}`;
                  const isArmed = armedDeleteKey === delKey;
                  return `
                    <tr>
                      <td>
                        <div class="med-table-name-cell" title="${CC.esc(e.name)}">
                          ${ico(kindIcon(k))}
                          <span class="med-table-name">${CC.esc(e.name)}</span>
                        </div>
                      </td>
                      <td><span class="pill">${kindLabel(k)}</span></td>
                      <td>${CC.esc(fmtSizeMb(e.size_mb))}</td>
                      <td class="card-muted">${CC.esc(e.mtime || "—")}</td>
                      <td style="text-align:right">
                        <div class="med-exp-actions">
                          ${canCopy ? `<button type="button" class="btn btn-sm" data-copy="${CC.esc(e.path)}">${ico("clipboard")}<span>Копировать</span></button>` : ""}
                          <button type="button" class="btn btn-sm" data-rev="${CC.esc(e.path)}">${ico("folder")}<span>Показать в папке</span></button>
                          <button type="button" class="btn btn-sm ${isArmed ? "btn-danger" : ""}" data-del="${CC.esc(e.path)}" data-del-key="${CC.esc(delKey)}">${ico("trash")}<span>${isArmed ? "Точно?" : "Удалить"}</span></button>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join("")}
              </tbody>
            </table>
          ` : `
            <div class="card-muted" style="padding:14px 4px">
              ${counts.all === 0
                ? "Пока пусто — обрежь первый клип, сожми видео или сделай мем!"
                : "В этой категории пока нет файлов — переключи фильтр на «Все»."}
            </div>
          `}
        </div>
      </div>
    `;
  }

  function handleArmedDelete(delPath, delKey, btnEl) {
    if (!delPath || busyAction) return;
    if (armedDeleteKey !== delKey) {
      clearArmedDelete();
      armedDeleteKey = delKey;
      root.querySelectorAll("[data-del-key]").forEach((other) => {
        const armed = other.dataset.delKey === delKey;
        other.classList.toggle("btn-danger", armed);
        other.innerHTML = `${ico("trash")}<span>${armed ? "Точно?" : "Удалить"}</span>`;
      });
      armedDeleteTimer = setTimeout(() => {
        clearArmedDelete();
        if (!alive()) return;
        root.querySelectorAll("[data-del-key]").forEach((other) => {
          other.classList.remove("btn-danger");
          other.innerHTML = `${ico("trash")}<span>Удалить</span>`;
        });
      }, 3500);
      return;
    }

    clearArmedDelete();
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = "Удаляю…";
    }
    busyAction = "delete";
    callApi("media_delete_export", delPath)
      .then(async (r) => {
        if (r && r.ok) {
          if (lastResult && lastResult.output_path === delPath) {
            lastResult = null;
            lastResultPreviewOpen = false;
          }
          await refreshExports();
          CC.toast("Файл удалён", "ok");
          if (alive()) render();
        } else {
          CC.toast((r && r.error) || "Не удалось удалить файл", "err");
          if (alive() && btnEl && btnEl.isConnected) {
            btnEl.disabled = false;
            btnEl.classList.remove("btn-danger");
            btnEl.innerHTML = `${ico("trash")}<span>Удалить</span>`;
          }
        }
      })
      .catch((err) => {
        CC.toast(`Ошибка удаления: ${safeErr(err)}`, "err");
        if (alive() && btnEl && btnEl.isConnected) {
          btnEl.disabled = false;
          btnEl.classList.remove("btn-danger");
          btnEl.innerHTML = `${ico("trash")}<span>Удалить</span>`;
        }
      })
      .finally(() => {
        if (busyAction === "delete") busyAction = null;
      });
  }

  function render() {
    if (!alive()) return;
    syncVideoTime();
    disconnectObservers();
    releaseMediaElements(root);

    const isVid = Boolean(current && current.kind === "video");
    const isImg = Boolean(current && current.kind === "image");
    const busy = isMediaBusy();

    root.innerHTML = `
      <div class="page-head" style="margin-bottom:2px">
        <div>
          <div class="page-title">Клипы и мемы</div>
          <div class="page-sub">Быстрая обрезка без потерь, сжатие под Discord, мемы и гифки — всё локально на твоём ПК</div>
        </div>
        <div class="med-head-actions">
          <button type="button" class="btn btn-primary" id="medPick" ${busy || busyAction === "pick" ? "disabled" : ""}>${ico("folderOpen")}<span>Выбрать видео или картинку</span></button>
          <button type="button" class="btn btn-sm" id="medOpenExp">${ico("folder")}<span>Открыть папку exports</span></button>
        </div>
      </div>

      <div class="med-tab-bar">
        <div class="tabs">
          <button type="button" class="tab-btn ${tab === "trim" ? "active" : ""}" data-tab="trim" ${busy ? "disabled" : ""}>${ico("scissors")}<span>Обрезка</span></button>
          <button type="button" class="tab-btn ${tab === "discord" ? "active" : ""}" data-tab="discord" ${busy ? "disabled" : ""}>${ico("chat")}<span>Сжать под Discord</span></button>
          <button type="button" class="tab-btn ${tab === "meme" ? "active" : ""}" data-tab="meme" ${busy ? "disabled" : ""}>${ico("smile")}<span>Мемы и GIF</span></button>
        </div>
        <span class="pill ${hasNvenc ? "pill-ok" : ""}">${hasNvenc ? `${ico("bolt")}<span>NVENC ускорение доступно</span>` : "Обычное сжатие (CPU)"}</span>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-title">
            <span class="med-stage-title" title="${current ? CC.esc(current.name) : "Предпросмотр файла"}">${current ? CC.esc(current.name) : "Предпросмотр файла"}</span>
            ${current && isVid ? `<span class="pill pill-accent">${fmtSec(current.duration)}</span>` : ""}
          </div>

          <div class="media-stage" id="medStage">
            ${!current
              ? `<div class="med-stage-empty">${ico("film")}<div class="card-muted">Нажми «Выбрать видео или картинку» сверху, чтобы начать</div></div>`
              : isVid && tab === "meme"
              ? `<div class="med-meme-wrap" id="medMemeWrap">
                  <video id="medVideo" src="${CC.esc(current.preview_url)}" controls preload="metadata"></video>
                  <div class="med-meme-text top" id="medOvTop"></div>
                  <div class="med-meme-text bot on-video" id="medOvBot"></div>
                </div>`
              : isVid
              ? `<video id="medVideo" src="${CC.esc(current.preview_url)}" controls preload="metadata"></video>`
              : tab === "meme"
              ? `<div class="med-meme-wrap" id="medMemeWrap">
                  <img id="medPreviewImg" data-cc-media-src="1" src="${CC.esc(current.preview_url)}" alt="preview" />
                  <div class="med-meme-text top" id="medOvTop"></div>
                  <div class="med-meme-text bot" id="medOvBot"></div>
                </div>`
              : `<img id="medPreviewImg" data-cc-media-src="1" src="${CC.esc(current.preview_url)}" alt="preview" />`}
          </div>

          <div class="med-meta-chips">${renderMetaChips(isVid, isImg)}</div>

          ${isVid ? `
            <div class="med-shortcut-bar">
              <div class="med-shortcut-list">
                <span><span class="med-kbd">Space</span> пауза</span>
                <span><span class="med-kbd">[</span> старт</span>
                <span><span class="med-kbd">]</span> конец</span>
                <span><span class="med-kbd">←</span>/<span class="med-kbd">→</span> ±1с</span>
                <span><span class="med-kbd">Shift</span> ±5с</span>
              </div>
              <span class="med-key-status" id="medKeyStatus"></span>
            </div>
          ` : isImg && tab === "meme" ? `
            <div class="med-shortcut-bar">
              <span>Живое превью мема — текст, размер и цвет обновляются сразу</span>
              <span class="pill pill-accent">PNG</span>
            </div>
          ` : ""}
        </div>

        <div class="card stack" id="medPanel"></div>
      </div>

      ${renderResultCard()}
      ${renderExportsCard()}
    `;

    // Tab switches
    root.querySelectorAll(".tab-btn").forEach((b) => {
      b.onclick = () => {
        if (isMediaBusy() || tab === b.dataset.tab) return;
        tab = b.dataset.tab;
        render();
      };
    });

    // File picker
    const pickBtn = root.querySelector("#medPick");
    if (pickBtn) {
      pickBtn.onclick = async () => {
        if (busyAction) return;
        busyAction = "pick";
        pickBtn.disabled = true;
        try {
          const r = await callApi("media_pick_file", tab === "meme" ? "any" : "video");
          if (!alive()) return;
          if (r && r.ok) {
            current = r;
            lastResult = null;
            lastResultPreviewOpen = false;
            lastVideoTime = 0;
            if (current.kind === "video") {
              trimStart = 0;
              trimEnd = round1(current.duration || 0);
              memeStart = 0;
              memeEnd = round1(Math.min(Number(current.duration) || 8, 8));
            } else {
              trimStart = 0;
              trimEnd = 0;
              if (tab !== "meme") tab = "meme";
            }
            busyAction = null;
            render();
            return;
          }
          if (r && r.error) CC.toast(r.error, "err");
        } catch (err) {
          CC.toast(`Ошибка выбора файла: ${safeErr(err)}`, "err");
        } finally {
          if (busyAction === "pick") busyAction = null;
          if (alive() && pickBtn.isConnected) pickBtn.disabled = isMediaBusy();
        }
      };
    }

    const openTop = root.querySelector("#medOpenExp");
    if (openTop) openTop.onclick = openExportsFolder;

    // Video restore & error safety
    const vid = getActiveVideo();
    if (vid) {
      if (lastVideoTime > 0) {
        const targetTime = lastVideoTime;
        vid.onloadedmetadata = () => {
          if (!alive()) return;
          const maxT = Number.isFinite(vid.duration) && vid.duration > 0 ? Math.max(0, vid.duration - 0.05) : targetTime;
          try {
            vid.currentTime = Math.min(targetTime, maxT);
          } catch {}
          if (tab === "meme") updateMemeOverlay();
        };
      } else if (tab === "meme") {
        vid.onloadedmetadata = () => {
          if (alive()) updateMemeOverlay();
        };
      }
      vid.ontimeupdate = () => {
        if (Number.isFinite(vid.currentTime)) lastVideoTime = vid.currentTime;
      };
      vid.onerror = () => {
        if (!alive()) return;
        const st = root.querySelector("#medStage");
        if (st && !st.querySelector(".med-video-err")) {
          const msg = document.createElement("div");
          msg.className = "med-video-err";
          msg.textContent = "Не удалось проиграть предпросмотр этого файла — но обрезать и сжать его всё равно можно.";
          st.appendChild(msg);
        }
      };
    }

    // Result card actions
    const resToggle = root.querySelector("#resTogglePreview");
    if (resToggle) {
      resToggle.onclick = () => {
        lastResultPreviewOpen = !lastResultPreviewOpen;
        render();
      };
    }
    const resCopy = root.querySelector("#resCopy");
    if (resCopy && lastResult) resCopy.onclick = () => copyExportImage(lastResult.output_path, resCopy);
    const resRev = root.querySelector("#resReveal");
    if (resRev && lastResult) resRev.onclick = () => revealExportFile(lastResult.output_path);
    const resOpen = root.querySelector("#resOpenExports");
    if (resOpen) resOpen.onclick = openExportsFolder;
    const resDel = root.querySelector("#resDelete");
    if (resDel && lastResult) {
      resDel.onclick = () => handleArmedDelete(lastResult.output_path, resDel.dataset.delKey, resDel);
    }
    const resDismiss = root.querySelector("#resDismiss");
    if (resDismiss) {
      resDismiss.onclick = () => {
        lastResult = null;
        lastResultPreviewOpen = false;
        render();
      };
    }

    // Exports card actions
    const expRefresh = root.querySelector("#expRefresh");
    if (expRefresh) {
      expRefresh.onclick = async () => {
        if (busyAction) return;
        busyAction = "exports";
        expRefresh.disabled = true;
        await refreshExports(true);
        if (busyAction === "exports") busyAction = null;
        if (alive()) render();
      };
    }
    const expOpen = root.querySelector("#expOpenFolder");
    if (expOpen) expOpen.onclick = openExportsFolder;

    root.querySelectorAll("[data-ef]").forEach((b) => {
      b.onclick = () => {
        exportFilter = b.dataset.ef || "all";
        clearArmedDelete();
        render();
      };
    });
    root.querySelectorAll("[data-rev]").forEach((b) => {
      b.onclick = () => revealExportFile(b.dataset.rev);
    });
    root.querySelectorAll("[data-copy]").forEach((b) => {
      b.onclick = () => copyExportImage(b.dataset.copy, b);
    });
    root.querySelectorAll("[data-del]").forEach((b) => {
      b.onclick = () => handleArmedDelete(b.dataset.del, b.dataset.delKey, b);
    });

    // Sub-tool panel
    const panel = root.querySelector("#medPanel");
    if (!panel) return;

    const busyBannerHtml = `
      <div class="med-busy-bar" id="medBusyBar" style="display:${busy ? "flex" : "none"}">
        <span class="med-busy-dot" aria-hidden="true"></span>
        <span id="medBusyLabel">${CC.esc(busyLabel || "Обрабатываем файл…")}</span>
      </div>
    `;

    if (tab === "trim") {
      panel.innerHTML = `
        <div class="card-title">
          <span>${ico("scissors")} Обрезка без потери качества</span>
          <span class="pill" id="trDurBadge">На выходе: —</span>
        </div>
        <p class="card-muted">Вырезает нужный фрагмент напрямую без перекодирования — за пару секунд и в исходном качестве.</p>

        <div class="med-time-grid">
          <div class="med-time-box">
            <label class="field-label" style="margin:0" for="trStart">Старт (сек)</label>
            <div class="med-nudge-row">
              <button type="button" class="btn btn-sm med-nudge-btn" id="trSM" title="Сдвинуть старт на 1 секунду назад" ${isVid ? "" : "disabled"}>−1с</button>
              <input class="input" type="number" step="0.1" min="0" id="trStart" value="${CC.esc(trimStart)}" />
              <button type="button" class="btn btn-sm med-nudge-btn" id="trSP" title="Сдвинуть старт на 1 секунду вперёд" ${isVid ? "" : "disabled"}>+1с</button>
            </div>
            <button type="button" class="btn btn-sm" id="trGrabS" title="Горячая клавиша [" ${isVid ? "" : "disabled"}>Старт = текущее время</button>
          </div>

          <div class="med-time-box">
            <label class="field-label" style="margin:0" for="trEnd">Конец (сек)</label>
            <div class="med-nudge-row">
              <button type="button" class="btn btn-sm med-nudge-btn" id="trEM" title="Сдвинуть конец на 1 секунду назад" ${isVid ? "" : "disabled"}>−1с</button>
              <input class="input" type="number" step="0.1" min="0" id="trEnd" value="${CC.esc(trimEnd)}" />
              <button type="button" class="btn btn-sm med-nudge-btn" id="trEP" title="Сдвинуть конец на 1 секунду вперёд" ${isVid ? "" : "disabled"}>+1с</button>
            </div>
            <button type="button" class="btn btn-sm" id="trGrabE" title="Горячая клавиша ]" ${isVid ? "" : "disabled"}>Конец = текущее время</button>
          </div>
        </div>

        <div class="med-range-track" aria-hidden="true">
          <div class="med-range-fill" id="trRangeFill" style="left:0%;width:0%"></div>
        </div>

        <div class="med-info-row">
          <span class="med-inline-msg" id="trMsg"></span>
          ${isVid ? `
            <div class="row" style="gap:6px">
              <button type="button" class="btn btn-sm" id="trSeekStart">К старту</button>
              <button type="button" class="btn btn-sm" id="trReset">Весь клип</button>
            </div>
          ` : ""}
        </div>

        ${busyBannerHtml}
        <button type="button" class="btn btn-primary" id="trGo">${ico("scissors")}<span>Обрезать без потерь</span></button>
      `;

      const inS = panel.querySelector("#trStart");
      const inE = panel.querySelector("#trEnd");
      inS.oninput = () => {
        trimStart = inS.value === "" ? NaN : parseFloat(inS.value);
        updateTrimUI();
      };
      inE.oninput = () => {
        trimEnd = inE.value === "" ? NaN : parseFloat(inE.value);
        updateTrimUI();
      };
      panel.querySelector("#trSM").onclick = () => applyStartTime("trim", (Number.isFinite(trimStart) ? trimStart : 0) - 1);
      panel.querySelector("#trSP").onclick = () => applyStartTime("trim", (Number.isFinite(trimStart) ? trimStart : 0) + 1);
      panel.querySelector("#trEM").onclick = () => applyEndTime("trim", (Number.isFinite(trimEnd) ? trimEnd : 0) - 1);
      panel.querySelector("#trEP").onclick = () => applyEndTime("trim", (Number.isFinite(trimEnd) ? trimEnd : 0) + 1);
      panel.querySelector("#trGrabS").onclick = () => setStartFromPlayer("trim");
      panel.querySelector("#trGrabE").onclick = () => setEndFromPlayer("trim");

      const seekS = panel.querySelector("#trSeekStart");
      if (seekS) seekS.onclick = () => seekPlayerTo(trimStart);
      const rst = panel.querySelector("#trReset");
      if (rst) {
        rst.onclick = () => {
          trimStart = 0;
          trimEnd = round1(current.duration || 0);
          inS.value = String(trimStart);
          inE.value = String(trimEnd);
          updateTrimUI();
          flashStatus("Весь клип");
        };
      }

      panel.querySelector("#trGo").onclick = async () => {
        if (isMediaBusy()) return;
        const v = getRangeValidation(trimStart, trimEnd);
        if (!isVid || !v.valid) {
          CC.toast(v.message, "err");
          updateTrimUI();
          return;
        }
        beginBusy("trim", "Обрезаем клип без потерь…");
        try {
          const r = await callApi("media_trim", current.path, Number(trimStart), Number(trimEnd));
          if (r && r.ok) {
            lastResult = r;
            lastResultPreviewOpen = false;
            await refreshExports();
            CC.toast(`Готово! ${fmtSizeMb(r.size_mb)} ✓`, "ok");
            endBusy();
            if (alive()) render();
            return;
          }
          CC.toast((r && r.error) || "Не удалось обрезать клип", "err");
        } catch (err) {
          CC.toast(`Ошибка обрезки: ${safeErr(err)}`, "err");
        }
        endBusy();
      };

      updateTrimUI();
    } else if (tab === "discord") {
      panel.innerHTML = `
        <div class="card-title">
          <span>${ico("chat")} Сжать под лимит Discord</span>
          <span class="pill ${hasNvenc ? "pill-ok" : ""}">${hasNvenc ? "NVENC" : "CPU"}</span>
        </div>
        <p class="card-muted">Сам считает битрейт под длительность ролика с запасом 10%, чтобы файл точно прошёл по лимиту.</p>

        <div class="row" style="gap:6px">
          <button type="button" class="btn btn-sm med-preset-btn" data-sz="10">10 МБ</button>
          <button type="button" class="btn btn-sm med-preset-btn" data-sz="25">25 МБ</button>
          <button type="button" class="btn btn-sm med-preset-btn" data-sz="50">50 МБ</button>
          <button type="button" class="btn btn-sm med-preset-btn" data-sz="custom">Свой</button>
        </div>

        <div class="grid-2">
          <div>
            <label class="field-label" for="dcMb">Целевой размер (МБ)</label>
            <input class="input" type="number" id="dcMb" min="1" max="500" step="1" value="${CC.esc(dcMb)}" />
          </div>
          <div>
            <label class="field-label" for="dcH">Разрешение</label>
            <select class="select" id="dcH">
              <option value="720" ${dcH === 720 ? "selected" : ""}>720p (оптимально)</option>
              <option value="1080" ${dcH === 1080 ? "selected" : ""}>1080p (чётче)</option>
              <option value="480" ${dcH === 480 ? "selected" : ""}>480p (самый лёгкий)</option>
              <option value="0" ${dcH === 0 ? "selected" : ""}>Не уменьшать</option>
            </select>
          </div>
        </div>

        <div class="med-bitrate-box">
          <div style="min-width:0">
            <div class="field-label" style="margin-bottom:2px">Ожидаемый видеобитрейт</div>
            <div class="med-bitrate-val" id="dcBitrateVal">—</div>
            <div class="card-muted" id="dcBitrateMeta"></div>
          </div>
          <span class="pill" id="dcQualityPill"></span>
        </div>

        <div class="med-inline-msg" id="dcNote"></div>

        <label class="toggle">
          <input type="checkbox" id="dcNvenc" ${dcNvenc && hasNvenc ? "checked" : ""} ${hasNvenc ? "" : "disabled"} />
          <span class="toggle-track"></span>
          <span>${hasNvenc ? "Ускорение видеокартой (NVENC)" : "NVENC недоступен — используется процессор"}</span>
        </label>

        ${busyBannerHtml}
        <button type="button" class="btn btn-primary" id="dcGo">${ico("bolt")}<span>Сжать под Discord</span></button>
      `;

      const inMb = panel.querySelector("#dcMb");
      const inH = panel.querySelector("#dcH");
      const inNv = panel.querySelector("#dcNvenc");

      panel.querySelectorAll("[data-sz]").forEach((b) => {
        b.onclick = () => {
          if (b.dataset.sz === "custom") {
            inMb.focus();
            inMb.select();
            return;
          }
          dcMb = Number(b.dataset.sz);
          inMb.value = String(dcMb);
          updateDiscordUI();
        };
      });
      inMb.oninput = () => {
        dcMb = inMb.value === "" ? NaN : parseFloat(inMb.value);
        updateDiscordUI();
      };
      inH.onchange = () => {
        dcH = parseInt(inH.value || "720", 10);
        updateDiscordUI();
      };
      inNv.onchange = () => {
        dcNvenc = Boolean(inNv.checked && hasNvenc);
      };

      panel.querySelector("#dcGo").onclick = async () => {
        if (isMediaBusy()) return;
        if (!isVid || !Number.isFinite(Number(dcMb)) || Number(dcMb) < 1 || Number(dcMb) > 500) {
          CC.toast("Укажи целевой размер от 1 до 500 МБ", "err");
          return;
        }
        beginBusy("compress", dcNvenc && hasNvenc ? "Сжимаем под Discord на видеокарте…" : "Сжимаем под Discord…");
        try {
          const r = await callApi("media_compress", current.path, Number(dcMb), dcH, Boolean(dcNvenc && hasNvenc));
          if (r && r.ok) {
            lastResult = r;
            lastResultPreviewOpen = false;
            await refreshExports();
            CC.toast(`Сжато: ${fmtSizeMb(r.orig_mb)} → ${fmtSizeMb(r.size_mb)} ✓`, "ok");
            endBusy();
            if (alive()) render();
            return;
          }
          CC.toast((r && r.error) || "Не удалось сжать видео", "err");
        } catch (err) {
          CC.toast(`Ошибка сжатия: ${safeErr(err)}`, "err");
        }
        endBusy();
      };

      updateDiscordUI();
    } else if (tab === "meme") {
      panel.innerHTML = `
        <div class="card-title">
          <span>${ico("smile")} Мемы и GIF</span>
          ${isVid ? `<span class="pill" id="mmDurBadge">На выходе: —</span>` : ""}
        </div>

        <div>
          <label class="field-label" for="mmTop">Верхняя подпись</label>
          <input class="input" id="mmTop" value="${CC.esc(memeTop)}" placeholder="КОГДА СКАЗАЛ «ПОЙДЁМ НА 1 КАТКУ»" />
        </div>
        <div>
          <label class="field-label" for="mmBot">Нижняя подпись</label>
          <input class="input" id="mmBot" value="${CC.esc(memeBot)}" placeholder="И НА ЧАСАХ УЖЕ 03:40" />
        </div>

        ${isImg ? `
          <div class="grid-2">
            <div>
              <label class="field-label" for="mmScale">Размер текста · <span id="mmScaleVal">${memeScale.toFixed(1)}×</span></label>
              <input type="range" id="mmScale" min="0.6" max="1.6" step="0.1" value="${memeScale}" style="margin-top:6px" />
            </div>
            <div>
              <label class="field-label" for="mmColor">Цвет текста</label>
              <div class="med-color-row">
                <input class="input" type="color" id="mmColor" value="${CC.esc(memeColor)}" style="height:36px;width:54px;padding:3px;flex-shrink:0" />
                ${COLOR_SWATCHES.map((sw) => `
                  <button type="button" class="med-swatch ${memeColor.toLowerCase() === sw.hex ? "active" : ""}" data-swatch="${sw.hex}" title="${sw.label}" style="background:${sw.hex}"></button>
                `).join("")}
              </div>
            </div>
          </div>
          <label class="toggle">
            <input type="checkbox" id="mmCopy" ${memeCopy ? "checked" : ""} />
            <span class="toggle-track"></span>
            <span>Сразу скопировать картинку в буфер обмена</span>
          </label>
          ${busyBannerHtml}
          <button type="button" class="btn btn-primary" id="mmGoImg">${ico("flame")}<span>Сделать мем (PNG)</span></button>
        ` : isVid ? `
          <div class="med-meme-grid3">
            <div>
              <label class="field-label" for="mmFmt">Формат</label>
              <select class="select" id="mmFmt">
                <option value="gif" ${memeFmt === "gif" ? "selected" : ""}>GIF (для Discord)</option>
                <option value="mp4" ${memeFmt === "mp4" ? "selected" : ""}>MP4 (со звуком)</option>
              </select>
            </div>
            <div>
              <label class="field-label" for="mmSpd">Скорость</label>
              <select class="select" id="mmSpd">
                <option value="0.5" ${memeSpd === 0.5 ? "selected" : ""}>0.5× медленнее</option>
                <option value="1" ${memeSpd === 1 ? "selected" : ""}>1× обычно</option>
                <option value="1.5" ${memeSpd === 1.5 ? "selected" : ""}>1.5× быстрее</option>
                <option value="2" ${memeSpd === 2 ? "selected" : ""}>2× угар</option>
                <option value="3" ${memeSpd === 3 ? "selected" : ""}>3× турбо</option>
              </select>
            </div>
            <div id="mmWWrap">
              <label class="field-label" for="mmW">Ширина GIF</label>
              <select class="select" id="mmW">
                <option value="360" ${memeW === 360 ? "selected" : ""}>360px</option>
                <option value="480" ${memeW === 480 ? "selected" : ""}>480px</option>
                <option value="640" ${memeW === 640 ? "selected" : ""}>640px</option>
              </select>
            </div>
          </div>

          <div class="med-time-grid">
            <div class="med-time-box">
              <label class="field-label" style="margin:0" for="mmS">От (сек)</label>
              <div class="med-nudge-row">
                <button type="button" class="btn btn-sm med-nudge-btn" id="mmSM">−1с</button>
                <input class="input" type="number" step="0.1" min="0" id="mmS" value="${CC.esc(memeStart)}" />
                <button type="button" class="btn btn-sm med-nudge-btn" id="mmSP">+1с</button>
              </div>
              <button type="button" class="btn btn-sm" id="mmGrabS">Старт = текущее время</button>
            </div>
            <div class="med-time-box">
              <label class="field-label" style="margin:0" for="mmE">До (сек)</label>
              <div class="med-nudge-row">
                <button type="button" class="btn btn-sm med-nudge-btn" id="mmEM">−1с</button>
                <input class="input" type="number" step="0.1" min="0" id="mmE" value="${CC.esc(memeEnd)}" />
                <button type="button" class="btn btn-sm med-nudge-btn" id="mmEP">+1с</button>
              </div>
              <button type="button" class="btn btn-sm" id="mmGrabE">Конец = текущее время</button>
            </div>
          </div>

          <div class="med-range-track" aria-hidden="true">
            <div class="med-range-fill" id="mmRangeFill" style="left:0%;width:0%"></div>
          </div>

          <div class="med-info-row">
            <span class="med-inline-msg" id="mmVidMsg"></span>
            <button type="button" class="btn btn-sm" id="mmSeekStart">К старту</button>
          </div>
          <div class="card-muted">Подпись на готовом файле будет ровно у нижнего и верхнего краёв кадра.</div>

          ${busyBannerHtml}
          <button type="button" class="btn btn-primary" id="mmGoVid">${ico("film")}<span>${memeFmt === "gif" ? "Сделать GIF" : "Сделать MP4"}</span></button>
        ` : `<div class="card-muted">Выбери картинку или видео сверху — покажу нужные настройки!</div>`}
      `;

      const inTop = panel.querySelector("#mmTop");
      const inBot = panel.querySelector("#mmBot");
      inTop.oninput = () => {
        memeTop = inTop.value;
        updateMemeOverlay();
      };
      inBot.oninput = () => {
        memeBot = inBot.value;
        updateMemeOverlay();
      };

      const wrap = root.querySelector("#medMemeWrap");
      if (wrap && typeof ResizeObserver === "function") {
        memeResizeObs = new ResizeObserver(() => {
          if (alive()) updateMemeOverlay();
        });
        memeResizeObs.observe(wrap);
      }

      if (isImg) {
        const inScale = panel.querySelector("#mmScale");
        const scaleVal = panel.querySelector("#mmScaleVal");
        const inColor = panel.querySelector("#mmColor");
        const inCopy = panel.querySelector("#mmCopy");
        const img = root.querySelector("#medPreviewImg");

        inScale.oninput = () => {
          memeScale = parseFloat(inScale.value || "1");
          if (scaleVal) scaleVal.textContent = `${memeScale.toFixed(1)}×`;
          updateMemeOverlay();
        };
        const setMemeColor = (hex) => {
          memeColor = hex || "#ffffff";
          inColor.value = memeColor;
          panel.querySelectorAll("[data-swatch]").forEach((sw) => {
            sw.classList.toggle("active", sw.dataset.swatch.toLowerCase() === memeColor.toLowerCase());
          });
          updateMemeOverlay();
        };
        inColor.oninput = () => setMemeColor(inColor.value);
        panel.querySelectorAll("[data-swatch]").forEach((sw) => {
          sw.onclick = () => setMemeColor(sw.dataset.swatch);
        });
        inCopy.onchange = () => {
          memeCopy = inCopy.checked;
        };

        if (img) {
          img.onload = () => {
            if (alive()) updateMemeOverlay();
          };
          if (img.complete) updateMemeOverlay();
        }

        const bi = panel.querySelector("#mmGoImg");
        bi.onclick = async () => {
          if (isMediaBusy()) return;
          beginBusy("meme_img", "Собираем мем (PNG)…");
          try {
            const r = await callApi("media_image_meme", current.path, memeTop, memeBot, memeScale, memeColor, memeCopy);
            if (r && r.ok) {
              lastResult = r;
              lastResultPreviewOpen = false;
              await refreshExports();
              CC.toast(r.copied ? "Мем готов и уже в буфере (Ctrl+V)!" : "Мем готов ✓", "ok");
              endBusy();
              if (alive()) render();
              return;
            }
            CC.toast((r && r.error) || "Не удалось сделать мем", "err");
          } catch (err) {
            CC.toast(`Ошибка создания мема: ${safeErr(err)}`, "err");
          }
          endBusy();
        };
      }

      if (isVid) {
        const inFmt = panel.querySelector("#mmFmt");
        const inSpd = panel.querySelector("#mmSpd");
        const inW = panel.querySelector("#mmW");
        const inS = panel.querySelector("#mmS");
        const inE = panel.querySelector("#mmE");

        inFmt.onchange = () => {
          memeFmt = inFmt.value === "mp4" ? "mp4" : "gif";
          updateMemeVideoUI();
        };
        inSpd.onchange = () => {
          memeSpd = parseFloat(inSpd.value || "1");
          updateMemeVideoUI();
        };
        inW.onchange = () => {
          memeW = parseInt(inW.value || "480", 10);
        };
        inS.oninput = () => {
          memeStart = inS.value === "" ? NaN : parseFloat(inS.value);
          updateMemeVideoUI();
        };
        inE.oninput = () => {
          memeEnd = inE.value === "" ? NaN : parseFloat(inE.value);
          updateMemeVideoUI();
        };

        panel.querySelector("#mmSM").onclick = () => applyStartTime("meme", (Number.isFinite(memeStart) ? memeStart : 0) - 1);
        panel.querySelector("#mmSP").onclick = () => applyStartTime("meme", (Number.isFinite(memeStart) ? memeStart : 0) + 1);
        panel.querySelector("#mmEM").onclick = () => applyEndTime("meme", (Number.isFinite(memeEnd) ? memeEnd : 0) - 1);
        panel.querySelector("#mmEP").onclick = () => applyEndTime("meme", (Number.isFinite(memeEnd) ? memeEnd : 0) + 1);
        panel.querySelector("#mmGrabS").onclick = () => setStartFromPlayer("meme");
        panel.querySelector("#mmGrabE").onclick = () => setEndFromPlayer("meme");
        panel.querySelector("#mmSeekStart").onclick = () => seekPlayerTo(memeStart);

        updateMemeOverlay();
        updateMemeVideoUI();

        const bv = panel.querySelector("#mmGoVid");
        bv.onclick = async () => {
          if (isMediaBusy()) return;
          const v = getRangeValidation(memeStart, memeEnd, memeSpd);
          if (!v.valid) {
            CC.toast(v.message, "err");
            updateMemeVideoUI();
            return;
          }
          beginBusy("meme_vid", memeFmt === "gif" ? "Собираем GIF…" : "Собираем MP4…");
          try {
            const r = await callApi(
              "media_video_meme",
              current.path,
              memeFmt,
              Number(memeStart),
              Number(memeEnd),
              memeSpd,
              memeTop,
              memeBot,
              memeW,
              15
            );
            if (r && r.ok) {
              lastResult = r;
              lastResultPreviewOpen = false;
              await refreshExports();
              CC.toast(`Готово! ${r.name} (${fmtSizeMb(r.size_mb)}) ✓`, "ok");
              endBusy();
              if (alive()) render();
              return;
            }
            CC.toast((r && r.error) || "Не удалось собрать файл", "err");
          } catch (err) {
            CC.toast(`Ошибка рендера: ${safeErr(err)}`, "err");
          }
          endBusy();
        };
      }
    }

    syncBusyControls();
  }

  await refreshExports(false);
  if (!alive()) {
    cleanup();
    return;
  }
  bindKeyboardShortcuts();
  render();
};
