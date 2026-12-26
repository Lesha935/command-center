// Wallpapers Module — 5 Live Pixel Scenes + 30-Min Night Snow Movie + Calm Dual-Monitor Gallery + Calendars + Schedule
window.CC.modules = window.CC.modules || {};

window.CC.modules.wallpapers = async function (host) {
  const CC = window.CC;

  // Clean up any leftover listeners/observers from a previous mount of this module
  if (typeof window.__ccWpCleanup === "function") {
    try { window.__ccWpCleanup(); } catch (_err) {}
  }

  let data = null;
  let liveRunning = false;
  let movies = null;
  let pixelScenes = [];

  try {
    [data, liveRunning, movies, pixelScenes] = await Promise.all([
      CC.api("wp_list"),
      CC.api("is_live_wallpaper_running").catch(() => false),
      CC.api("wp_movies_info").catch(() => null),
      CC.api("wp_scenes_list").catch(() => []),
    ]);
  } catch (err) {
    throw err;
  }

  data = data && typeof data === "object" ? data : { items: [], monitors: [], settings: {}, schedule_rules: [] };
  if (!Array.isArray(data.items)) data.items = [];
  if (!Array.isArray(data.monitors)) data.monitors = [];
  if (!data.settings || typeof data.settings !== "object") data.settings = {};
  if (!Array.isArray(pixelScenes)) pixelScenes = [];
  liveRunning = Boolean(liveRunning);

  let tab = "pick";
  let catFilter = "Все";
  let orientFilter = "all"; // "all" | "landscape" | "portrait"
  let searchQuery = "";
  let selLand = "";
  let selPort = "";

  // Race-condition guards
  let renderSeq = 0;
  let previewSeq = 0;
  let moviesReqSeq = 0;
  let busyLive = false;
  let busyApply = false;

  // Track mounted media/iframe elements for guaranteed 0% GPU unmount
  let mountedVideoEl = null;
  let mountedPixelFrameEl = null;
  let mountedLiveFrameEl = null;
  let hostObserver = null;
  let isDisposed = false;
  let armedDeleteKey = "";
  let armedDeleteTimer = null;

  // Standalone 30-min movie UI state (lazy preview keeps GPU at 0% when closed)
  let moviePreviewOpen = false;
  let moviePreviewMode = "land"; // "land" | "port"
  let selectedChapterSec = Math.max(0, Math.floor(Number(movies?.active_start_sec) || 0));

  // Live pixel-art scenes UI state (lazy iframe keeps GPU at 0% when closed)
  let pixelPreviewId = "";
  let pixelPreviewMode = "land"; // "land" | "port"
  let pixelThumbOrient = "land"; // "land" (512×288) | "port" (288×512)

  // Schedule tab persistent status feedback
  let schedDirty = false;
  let schedStatusText = "";
  let schedStatusKind = ""; // "" | "ok" | "warn"

  const CATS = ["Все", "Hi-Bit Ночь", "Пиксель-арт", "Зима и ночь", "Природа и ночь", "Космос и ночь", "Город и ночь"];

  const DEFAULT_CHAPTERS_LAND = [
    { sec: 0,    time: "00:00", title: "Домик у озера",   file: "calm_cabin_snow_land.png" },
    { sec: 300,  time: "05:00", title: "Трасса в тумане", file: "pin_snow_street_land.png" },
    { sec: 600,  time: "10:00", title: "Тихая деревня",   file: "cozy_town_land.png" },
    { sec: 900,  time: "15:00", title: "Уютное окно",     file: "cozy_window_land.png" },
    { sec: 1200, time: "20:00", title: "Северное сияние", file: "aurora_lake_land.png" },
    { sec: 1500, time: "25:00", title: "Горные ели",      file: "calm_mist_woods_land.png" },
  ];

  const EFFECTS = [
    { id: "auto", label: "Авто-подбор под выбранные обои" },
    { id: "snow_neon", label: "Снег, гирлянда и неон" },
    { id: "aurora", label: "Северное сияние и снег" },
    { id: "pure_snow", label: "Чистый тихий снегопад" },
    { id: "starfield_warp", label: "Звёздное небо и метеоры" },
    { id: "rain_glass", label: "Дождь по стеклу" },
    { id: "firefly_embers", label: "Искры и светлячки" },
    { id: "oled_waves_live", label: "Живые OLED-волны" },
  ];
  const EFFECT_MAP = Object.fromEntries(EFFECTS.map((e) => [e.id, e.label]));

  const SNAP_PRESETS_LAND = [
    { id: "tl", label: "↖", title: "Левый верх", x: 0.16, y: 0.22 },
    { id: "tr", label: "↗", title: "Правый верх", x: 0.84, y: 0.22 },
    { id: "bl", label: "↙", title: "Левый низ", x: 0.16, y: 0.78 },
    { id: "br", label: "↘", title: "Правый низ", x: 0.84, y: 0.78 },
    { id: "c",  label: "Центр", title: "По центру", x: 0.50, y: 0.50 },
  ];
  const SNAP_PRESETS_PORT = [
    { id: "tl", label: "↖", title: "Левый верх", x: 0.28, y: 0.16 },
    { id: "tr", label: "↗", title: "Правый верх", x: 0.72, y: 0.16 },
    { id: "bl", label: "↙", title: "Левый низ", x: 0.28, y: 0.82 },
    { id: "br", label: "↘", title: "Правый низ", x: 0.72, y: 0.82 },
    { id: "c",  label: "Центр", title: "По центру", x: 0.50, y: 0.50 },
  ];

  // Safe vector icon helper (never throws or breaks if CC_ICONS is absent or returns empty)
  function ico(name, extraCls = "cc-ico-inline") {
    try {
      if (window.CC_ICONS && typeof window.CC_ICONS.svg === "function") {
        return window.CC_ICONS.svg(name, extraCls) || "";
      }
    } catch (_err) {}
    return "";
  }

  function isStillMounted() {
    return !isDisposed && Boolean(host && host.isConnected && CC.page === "wallpapers");
  }

  function clearArmedDelete() {
    armedDeleteKey = "";
    if (armedDeleteTimer) {
      clearTimeout(armedDeleteTimer);
      armedDeleteTimer = null;
    }
  }

  function unmountVideoEl(el) {
    if (!el) return;
    try {
      el.pause();
      el.removeAttribute("src");
      el.load();
    } catch (_err) {}
  }

  function unmountFrameEl(el) {
    if (!el) return;
    try {
      el.src = "about:blank";
    } catch (_err) {}
  }

  function unmountMoviePreview() {
    const vid = mountedVideoEl || document.getElementById("moviePreviewVid");
    unmountVideoEl(vid);
    mountedVideoEl = null;
  }

  function unmountPixelPreview() {
    const fr = mountedPixelFrameEl || document.getElementById("pixelPreviewFrame");
    unmountFrameEl(fr);
    mountedPixelFrameEl = null;
  }

  function unmountLiveFrame() {
    const fr = mountedLiveFrameEl || document.getElementById("lvFrame");
    unmountFrameEl(fr);
    mountedLiveFrameEl = null;
  }

  function unmountAllPreviews() {
    unmountMoviePreview();
    unmountPixelPreview();
    unmountLiveFrame();
  }

  function disconnectHostObserver() {
    if (hostObserver) {
      try { hostObserver.disconnect(); } catch (_err) {}
      hostObserver = null;
    }
  }

  function attachHostObserver() {
    disconnectHostObserver();
    if (!host || typeof MutationObserver !== "function") return;
    hostObserver = new MutationObserver(() => {
      if (CC.page !== "wallpapers" || !host.isConnected) {
        disposeModule();
        return;
      }
      if (mountedVideoEl && !host.contains(mountedVideoEl)) {
        unmountVideoEl(mountedVideoEl);
        mountedVideoEl = null;
      }
      if (mountedPixelFrameEl && !host.contains(mountedPixelFrameEl)) {
        unmountFrameEl(mountedPixelFrameEl);
        mountedPixelFrameEl = null;
      }
      if (mountedLiveFrameEl && !host.contains(mountedLiveFrameEl)) {
        unmountFrameEl(mountedLiveFrameEl);
        mountedLiveFrameEl = null;
      }
    });
    hostObserver.observe(host, { childList: true });
  }

  function disposeModule() {
    if (isDisposed) return;
    isDisposed = true;
    renderSeq += 1;
    previewSeq += 1;
    disconnectHostObserver();
    clearArmedDelete();
    unmountAllPreviews();
    window.removeEventListener("pagehide", disposeModule);
    if (window.__ccWpCleanup === disposeModule) {
      window.__ccWpCleanup = null;
    }
  }

  window.addEventListener("pagehide", disposeModule);
  window.__ccWpCleanup = disposeModule;

  async function askConfirm(title, text, opts = {}) {
    if (window.CC_COMFORT && typeof window.CC_COMFORT.confirm === "function") {
      return Boolean(await window.CC_COMFORT.confirm(title, text, opts));
    }
    return null; // caller falls back to inline 2-click confirmation
  }

  function fmtNowTime() {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const ss = String(now.getSeconds()).padStart(2, "0");
    return `${hh}:${mm}:${ss}`;
  }

  function parseHHMM(val) {
    const parts = String(val || "").trim().split(":");
    if (parts.length !== 2) return 0;
    const h = Math.max(0, Math.min(23, parseInt(parts[0], 10) || 0));
    const m = Math.max(0, Math.min(59, parseInt(parts[1], 10) || 0));
    return h * 60 + m;
  }

  function landItems() { return (data.items || []).filter((i) => i.orientation === "landscape"); }
  function portItems() { return (data.items || []).filter((i) => i.orientation === "portrait"); }
  function findItem(filename) { return (data.items || []).find((i) => i.filename === filename) || null; }

  function getCalPrimary(s) {
    if (typeof s?.calendar_enabled_primary === "boolean") return s.calendar_enabled_primary;
    return s?.calendar_enabled !== false;
  }

  function getCalSecondary(s) {
    if (typeof s?.calendar_enabled_secondary === "boolean") return s.calendar_enabled_secondary;
    return s?.calendar_enabled !== false;
  }

  function getActiveMode() {
    if (!liveRunning) return "";
    const fromMovies = String(movies?.active_mode || "").toLowerCase();
    const fromSettings = String(data?.settings?.live_wallpaper?.mode || "").toLowerCase();
    const raw = fromMovies || fromSettings || "movie";
    if (raw === "pixel" || raw === "movie" || raw === "canvas") return raw;
    return "movie";
  }

  function isMovieRunning() {
    return getActiveMode() === "movie";
  }

  function isPixelRunning() {
    return getActiveMode() === "pixel";
  }

  function isCanvasRunning() {
    return getActiveMode() === "canvas";
  }

  function activePixelId() {
    if (!isPixelRunning()) return "";
    const id = String(movies?.active_pixel_scene || data?.settings?.live_wallpaper?.pixel_scene || "");
    if (id) return id;
    const activeItem = (pixelScenes || []).find((s) => s.active);
    return activeItem ? String(activeItem.id || "") : "";
  }

  function hasAnyMovie() {
    return Boolean(movies && (movies.main_exists || movies.vert_exists));
  }

  function fmtSizeMb(mb) {
    const n = Number(mb) || 0;
    if (n <= 0) return "нет файла";
    return n >= 1024 ? `${(n / 1024).toFixed(2)} ГБ` : `${n.toFixed(1)} МБ`;
  }

  function fmtSec(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const mm = String(Math.floor(s / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    return `${mm}:${ss}`;
  }

  function getChaptersLand() {
    if (movies && Array.isArray(movies.chapters_land) && movies.chapters_land.length) {
      return movies.chapters_land;
    }
    return DEFAULT_CHAPTERS_LAND.map((ch) => ({
      ...ch,
      thumb_url: findItem(ch.file)?.thumb_url || findItem(ch.file)?.url || "",
    }));
  }

  function chapterTitleForSec(sec) {
    const ch = getChaptersLand().find((c) => Number(c.sec) === Number(sec));
    return ch ? `${ch.time} · ${ch.title}` : fmtSec(sec);
  }

  function syncLocalLiveState(mode, extra = {}) {
    liveRunning = Boolean(mode);
    const nextLive = {
      ...(data.settings?.live_wallpaper || {}),
      enabled: Boolean(mode),
    };
    if (mode) {
      nextLive.mode = mode;
      nextLive.target_monitors = extra.target_monitors || nextLive.target_monitors || "both";
    }
    if (typeof extra.pixel_scene === "string") nextLive.pixel_scene = extra.pixel_scene;
    if (typeof extra.start_sec === "number") nextLive.start_sec = extra.start_sec;
    data.settings = { ...(data.settings || {}), live_wallpaper: nextLive };

    if (!movies || typeof movies !== "object") movies = {};
    movies.live_running = Boolean(mode);
    if (mode) movies.active_mode = mode;
    if (typeof extra.pixel_scene === "string") movies.active_pixel_scene = extra.pixel_scene;
    if (typeof extra.start_sec === "number") movies.active_start_sec = extra.start_sec;

    const activePx = mode === "pixel" ? (extra.pixel_scene || movies.active_pixel_scene || "") : "";
    pixelScenes = (pixelScenes || []).map((sc) => ({ ...sc, active: Boolean(activePx && sc.id === activePx) }));
  }

  function syncSelections() {
    const s = data.settings || {};
    const lands = landItems();
    const ports = portItems();
    if (!selLand || !lands.some((i) => i.filename === selLand)) {
      selLand = (s.primary_wallpaper && lands.some((i) => i.filename === s.primary_wallpaper))
        ? s.primary_wallpaper
        : (lands[0]?.filename || "");
    }
    if (!selPort || !ports.some((i) => i.filename === selPort)) {
      selPort = (s.secondary_wallpaper && ports.some((i) => i.filename === s.secondary_wallpaper))
        ? s.secondary_wallpaper
        : (ports[0]?.filename || "");
    }
  }

  function normalizeEffect(effectId) {
    if (effectId && EFFECT_MAP[effectId]) return effectId;
    if (effectId === "festive_bokeh") return "firefly_embers";
    return "auto";
  }

  function resolveRecommendedEffect(item) {
    const raw = item && item.recommended_effect;
    if (raw === "festive_bokeh") return "firefly_embers";
    if (raw && raw !== "auto" && EFFECT_MAP[raw]) return raw;
    return "snow_neon";
  }

  function effectLabel(effectId) {
    return EFFECT_MAP[effectId] || EFFECT_MAP.snow_neon;
  }

  function filtered(list) {
    const q = searchQuery.trim().toLowerCase();
    return list.filter((i) => {
      if (catFilter !== "Все" && (i.cat || "") !== catFilter) return false;
      if (!q) return true;
      const hay = `${i.title || ""} ${i.mood || ""} ${i.cat || ""} ${i.filename || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }

  function activeModeBarHtml() {
    const mode = getActiveMode();
    if (!mode) return "";
    let pillLabel = "";
    let detail = "";
    if (mode === "pixel") {
      const pid = activePixelId();
      const sc = (pixelScenes || []).find((x) => x.id === pid);
      pillLabel = "Идёт пиксель-сцена";
      detail = sc ? sc.title : pid;
    } else if (mode === "hibit") {
      pillLabel = "Идут живые Hi-Bit";
      const hName = String(data?.settings?.live_wallpaper?.hibit_primary || "");
      detail = findItem(hName)?.title || "Ночь 2×";
    } else if (mode === "movie") {
      pillLabel = "Идёт 30-мин фильм";
      detail = chapterTitleForSec(movies?.active_start_sec ?? selectedChapterSec);
    } else if (mode === "canvas") {
      const curEff = normalizeEffect(data?.settings?.live_wallpaper?.effect);
      const bgItem = findItem(data?.settings?.primary_wallpaper || selLand);
      const resolved = curEff === "auto" ? resolveRecommendedEffect(bgItem) : curEff;
      pillLabel = "Идут эффекты";
      detail = effectLabel(resolved);
    }
    return `
      <div id="wpActiveModeBar" class="row-between" style="margin-bottom:14px;padding:9px 14px;border-radius:12px;background:#000000;border:1px solid rgba(52,211,153,0.45);gap:10px">
        <div class="row" style="gap:8px;min-width:0;flex:1">
          <span class="pill pill-ok" style="flex-shrink:0">${ico("dotOk", "cc-ico-inline cc-ico-dot-ok")}${CC.esc(pillLabel)}</span>
          ${detail ? `<span style="font-size:12.5px;font-weight:600;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${CC.esc(detail)}</span>` : ""}
        </div>
        <button type="button" class="btn btn-danger btn-sm" id="wpGlobalStopBtn">■ Остановить живые обои</button>
      </div>`;
  }

  function weBannerHtml() {
    if (!data.we_status || !data.we_status.running) return "";
    const weName = data.we_status.name || "Wallpaper Engine";
    return `
      <div class="card" style="margin-bottom:14px;background:#191408;border-color:rgba(251,191,36,0.55)">
        <div class="row-between">
          <div>
            <div style="font-weight:700;color:#fde047">${ico("warn", "cc-ico-inline cc-ico-warn")}Сейчас запущен ${CC.esc(weName)}</div>
            <div class="card-muted" style="margin-top:3px">Он рисует своё окно поверх обоев Windows, поэтому наши фильмы и обои прячутся за ним. Выключи его в 1 клик — и всё сразу появится.</div>
          </div>
          <div class="row">
            <button type="button" class="btn btn-sm" id="wePauseBtn">${ico("pause")}Пауза</button>
            <button type="button" class="btn btn-primary btn-sm" id="weStopBtn">${ico("close")}Выключить ${CC.esc(weName)}</button>
          </div>
        </div>
      </div>`;
  }

  function bindWeBanner() {
    const pb = document.getElementById("wePauseBtn");
    if (pb) pb.onclick = async () => {
      try {
        await CC.api("wp_we_control", "pause");
        CC.toast("Wallpaper Engine поставлен на паузу");
      } catch (err) {
        CC.toast((err && err.message) || "Не удалось поставить на паузу", "err");
      }
    };
    const sb = document.getElementById("weStopBtn");
    if (sb) sb.onclick = async () => {
      sb.disabled = true;
      try {
        await CC.api("wp_we_control", "stop");
        data.we_status = { running: false, name: "" };
        if (movies) movies.we_running = false;
        CC.toast("Wallpaper Engine выключен — теперь обои Командного центра видны", "ok");
        render();
      } catch (err) {
        sb.disabled = false;
        CC.toast((err && err.message) || "Не удалось выключить Wallpaper Engine", "err");
      }
    };
  }

  function buildLivePreviewSrc(bgUrl, opts, primaryItem) {
    const s = data.settings || {};
    const chosenEffect = normalizeEffect(opts.effect);
    const resolvedEffect = chosenEffect === "auto" ? resolveRecommendedEffect(primaryItem) : chosenEffect;
    const primaryCalOn = getCalPrimary(s);
    const showCal = (opts.show_calendar !== false) && primaryCalOn;
    const qp = new URLSearchParams({
      bg: bgUrl || "",
      effect: resolvedEffect,
      intensity: String(opts.intensity ?? 0.8),
      clock: opts.show_clock !== false ? "1" : "0",
      cal: showCal ? "1" : "0",
      compact: s.calendar_compact ? "1" : "0",
      scale: String(s.calendar_scale ?? 1.0),
      opacity: String(s.calendar_opacity ?? 0.78),
      style: String(s.calendar_style || "glass"),
      cx: String(typeof s.calendar_x === "number" ? s.calendar_x : 0.84),
      cy: String(typeof s.calendar_y === "number" ? s.calendar_y : 0.22),
      preview: "1",
    });
    return { src: `live/wallpaper.html?${qp.toString()}`, resolvedEffect, showCal };
  }

  async function refreshMoviesState() {
    const mySeq = ++moviesReqSeq;
    const [m, lr, sc] = await Promise.all([
      CC.api("wp_movies_info").catch(() => null),
      CC.api("is_live_wallpaper_running").catch(() => null),
      CC.api("wp_scenes_list").catch(() => null),
    ]);
    if (mySeq !== moviesReqSeq || !isStillMounted()) return;
    if (m && typeof m === "object") movies = m;
    if (typeof lr === "boolean") liveRunning = lr;
    else if (m && typeof m.live_running === "boolean") liveRunning = m.live_running;
    if (Array.isArray(sc)) pixelScenes = sc;
  }

  async function launchPixelScene(sceneId) {
    if (busyLive) return;
    busyLive = true;
    const sc = (pixelScenes || []).find((x) => x.id === sceneId);
    try {
      const r = await CC.api("set_live_pixel_scene", sceneId);
      if (!isStillMounted()) return;
      if (r && r.ok) {
        syncLocalLiveState("pixel", { pixel_scene: sceneId, target_monitors: "both" });
        await refreshMoviesState();
        if (!isStillMounted()) return;
        if (r.we_running || (movies && movies.we_running)) {
          const weName = (data.we_status && data.we_status.name) || "Wallpaper Engine";
          data.we_status = { ...(data.we_status || {}), running: true, name: weName };
          CC.toast(`Пиксель-сцена «${sc?.title || sceneId}» запущена, но её перекрывает ${weName}`, "err");
        } else {
          CC.toast(`Пиксель-сцена запущена: ${sc?.title || sceneId}`, "ok");
        }
        render();
      } else {
        CC.toast((r && r.error) || "Не удалось запустить пиксель-сцену", "err");
      }
    } catch (err) {
      if (isStillMounted()) CC.toast((err && err.message) || "Не удалось запустить пиксель-сцену", "err");
    } finally {
      busyLive = false;
    }
  }

  function pixelHeroHtml() {
    const list = Array.isArray(pixelScenes) ? pixelScenes : [];
    if (!list.length) return "";
    const curId = activePixelId();
    const curScene = list.find((s) => s.id === curId) || null;
    const previewSc = list.find((s) => s.id === pixelPreviewId) || null;
    const readyCount = list.filter((s) => s.ready).length;
    const isPortThumb = pixelThumbOrient === "port";
    const sizeLabel = isPortThumb ? "288×512 · 5×" : "512×288 · 5×";

    return `
      <div class="card" id="pixelHeroCard" style="margin-bottom:16px;padding:18px;background:#000000;border-color:${curId ? "rgba(52,211,153,0.55)" : "rgba(125,211,252,0.30)"}">
        <div class="row-between" style="gap:12px;align-items:flex-start">
          <div style="min-width:0;flex:1">
            <div class="row" style="gap:8px;align-items:center">
              <div style="font-size:17px;font-weight:800;letter-spacing:-0.25px">${ico("sparkles", "cc-ico-inline cc-ico-live")}Пиксель-арт · 5 живых сцен</div>
              <span class="pill ${curId ? "pill-ok" : "pill-accent"}">${curId ? `Идёт пиксель-сцена${curScene ? ` · ${CC.esc(curScene.title)}` : ""}` : `Готово ${readyCount}/${list.length}`}</span>
            </div>
            <div class="card-muted" style="margin-top:4px;font-size:12.5px;line-height:1.45">
              Чистый OLED-чёрный и резкость 5× без размытия · дым, отражения, поезд, маяк, огонь и снег
            </div>
          </div>
          <div class="row" style="gap:6px;flex-shrink:0">
            <div class="tabs" style="padding:2px">
              <button type="button" class="tab-btn ${!isPortThumb ? "active" : ""}" id="pxThumbLand" style="padding:4px 8px;font-size:11px" title="Показать резкие превью 512×288">512×288</button>
              <button type="button" class="tab-btn ${isPortThumb ? "active" : ""}" id="pxThumbPort" style="padding:4px 8px;font-size:11px" title="Показать резкие превью 288×512">288×512</button>
            </div>
            ${curId ? `<button type="button" class="btn btn-danger btn-sm" id="pixelStopBtn">■ Остановить</button>` : ""}
          </div>
        </div>

        ${previewSc ? `
          <div id="pixelPreviewWrap" style="margin-top:12px;padding:10px;border-radius:12px;background:#000000;border:1px solid var(--border-strong)">
            <div class="row-between" style="margin-bottom:8px;gap:8px">
              <span style="font-size:12px;font-weight:700;color:#bae6fd">${ico("eye")}Живое превью · ${CC.esc(previewSc.title)}</span>
              <div class="row" style="gap:6px">
                <button type="button" class="btn btn-sm ${pixelPreviewMode !== "port" ? "btn-primary" : ""}" id="pxPrevLand">2K (16:9)</button>
                <button type="button" class="btn btn-sm ${pixelPreviewMode === "port" ? "btn-primary" : ""}" id="pxPrevPort">9:16</button>
                <button type="button" class="btn btn-sm ${previewSc.id === curId ? "btn-ok" : "btn-primary"}" id="pxPrevRun" ${previewSc.ready ? "" : "disabled"}>${previewSc.id === curId ? "Активно" : "▶ Запустить"}</button>
                <button type="button" class="btn btn-sm" id="pxPrevClose">${ico("close")}Скрыть</button>
              </div>
            </div>
            <iframe id="pixelPreviewFrame" src="${CC.esc(pixelPreviewMode === "port" ? previewSc.port_preview_url : previewSc.land_preview_url)}" style="width:100%;max-width:${pixelPreviewMode === "port" ? "300px" : "100%"};aspect-ratio:${pixelPreviewMode === "port" ? "9/16" : "16/9"};margin:0 auto;border:none;border-radius:8px;background:#000;display:block"></iframe>
          </div>
        ` : ""}

        <div class="pixel-hero-grid mt-12" id="pixelScenesGrid">
          ${list.map((sc) => {
            const isActive = sc.id === curId;
            const isPrev = sc.id === pixelPreviewId;
            const thumbUrl = isPortThumb
              ? (sc.port_thumb_url || sc.land_thumb_url || "")
              : (sc.land_thumb_url || sc.port_thumb_url || "");
            const hasLandStatic = Boolean(sc.land_file && findItem(sc.land_file));
            const hasPortStatic = Boolean(sc.port_file && findItem(sc.port_file));
            const hasStaticPair = hasLandStatic || hasPortStatic;
            const thumbStyle = isPortThumb
              ? "aspect-ratio:auto;height:210px;display:flex;align-items:center;justify-content:center;background:#000000"
              : "aspect-ratio:16/9;background:#000000";
            const imgStyle = isPortThumb
              ? "height:100%;width:auto;max-width:100%;object-fit:contain;display:block"
              : "width:100%;height:100%;object-fit:cover;display:block";
            return `
              <div class="pixel-card ${isActive ? "active" : ""}" data-px-card="${CC.esc(sc.id)}">
                <div class="pixel-card-thumb" data-px-prev="${CC.esc(sc.id)}" role="button" tabindex="0" title="Открыть живое превью «${CC.esc(sc.title)}»" style="${thumbStyle}">
                  ${thumbUrl ? `<img class="wp-pixel-thumb" src="${CC.esc(thumbUrl)}" loading="lazy" alt="${CC.esc(sc.title)}" style="${imgStyle}" />` : ""}
                  ${isActive ? `<span style="position:absolute;top:6px;right:6px;font-size:9.5px;font-weight:700;padding:2px 6px;border-radius:99px;background:#04180e;border:1px solid rgba(52,211,153,0.72);color:#86efac">Live</span>` : ""}
                  <span style="position:absolute;bottom:5px;left:6px;font-size:9.5px;font-weight:700;padding:1px 6px;border-radius:5px;background:#000000;border:1px solid rgba(255,255,255,0.2);color:#e2f3ff;font-variant-numeric:tabular-nums">${sizeLabel}</span>
                </div>
                <div class="pixel-card-body">
                  <div class="pixel-card-title">${CC.esc(sc.title)}</div>
                  <div class="pixel-card-sub">${CC.esc(sc.subtitle || sc.mood || "")}</div>
                  <div class="pixel-card-actions">
                    <button type="button" class="btn btn-sm ${isPrev ? "btn-primary" : ""}" data-px-prev="${CC.esc(sc.id)}" ${sc.ready ? "" : "disabled"} style="flex:0 0 auto" title="Открыть живое превью">${ico("eye", "cc-ico-only")}</button>
                    <button type="button" class="btn btn-sm ${isActive ? "btn-ok" : "btn-primary"}" data-px-run="${CC.esc(sc.id)}" ${sc.ready ? "" : "disabled"} style="flex:1">${isActive ? "Активно" : "Запустить"}</button>
                  </div>
                  ${hasStaticPair ? `<button type="button" class="btn btn-sm" data-px-static="${CC.esc(sc.id)}" style="width:100%;font-size:11px;padding:4px 8px;color:var(--text-soft)" title="Подставить статичные 2K + 9:16 этой сцены в галерею ниже">${ico("image")}В пару галереи</button>` : ""}
                </div>
              </div>`;
          }).join("")}
        </div>
      </div>`;
  }

  function bindPixelHero(handlers = {}) {
    mountedPixelFrameEl = document.getElementById("pixelPreviewFrame") || null;

    const stopBtn = document.getElementById("pixelStopBtn");
    if (stopBtn) stopBtn.onclick = () => stopLiveAll();

    const tl = document.getElementById("pxThumbLand");
    if (tl) tl.onclick = () => {
      if (pixelThumbOrient === "land") return;
      pixelThumbOrient = "land";
      render();
    };
    const tp = document.getElementById("pxThumbPort");
    if (tp) tp.onclick = () => {
      if (pixelThumbOrient === "port") return;
      pixelThumbOrient = "port";
      render();
    };

    const prevClose = document.getElementById("pxPrevClose");
    if (prevClose) prevClose.onclick = () => {
      unmountPixelPreview();
      pixelPreviewId = "";
      render();
    };
    const prevL = document.getElementById("pxPrevLand");
    if (prevL) prevL.onclick = () => {
      if (pixelPreviewMode === "land") return;
      unmountPixelPreview();
      pixelPreviewMode = "land";
      render();
    };
    const prevP = document.getElementById("pxPrevPort");
    if (prevP) prevP.onclick = () => {
      if (pixelPreviewMode === "port") return;
      unmountPixelPreview();
      pixelPreviewMode = "port";
      render();
    };
    const prevRun = document.getElementById("pxPrevRun");
    if (prevRun && pixelPreviewId) {
      prevRun.onclick = () => launchPixelScene(pixelPreviewId);
    }

    const grid = document.getElementById("pixelScenesGrid");
    if (!grid) return;
    grid.querySelectorAll("[data-px-prev]").forEach((el) => {
      const toggle = () => {
        const sid = el.dataset.pxPrev;
        unmountPixelPreview();
        pixelPreviewId = (pixelPreviewId === sid) ? "" : sid;
        render();
      };
      el.onclick = toggle;
      if (el.getAttribute("role") === "button") {
        el.onkeydown = (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            toggle();
          }
        };
      }
    });
    grid.querySelectorAll("[data-px-run]").forEach((btn) => {
      btn.onclick = () => launchPixelScene(btn.dataset.pxRun);
    });
    grid.querySelectorAll("[data-px-static]").forEach((btn) => {
      btn.onclick = () => {
        const sc = (pixelScenes || []).find((x) => x.id === btn.dataset.pxStatic);
        if (!sc) return;
        let picked = false;
        if (sc.land_file && findItem(sc.land_file)) { selLand = sc.land_file; picked = true; }
        if (sc.port_file && findItem(sc.port_file)) { selPort = sc.port_file; picked = true; }
        if (!picked) {
          CC.toast("Статичные файлы этой сцены пока не найдены в галерее", "err");
          return;
        }
        if (typeof handlers.onSelectStaticPair === "function") {
          handlers.onSelectStaticPair(sc);
        }
      };
    });
  }

  async function launchMovieAt(startSec) {
    if (busyLive) return;
    busyLive = true;
    const sec = Math.max(0, Math.floor(Number(startSec) || 0));
    selectedChapterSec = sec;
    try {
      const r = await CC.api("set_live_movie", sec);
      if (!isStillMounted()) return;
      if (r && r.ok) {
        syncLocalLiveState("movie", { start_sec: sec, target_monitors: "both" });
        await refreshMoviesState();
        if (!isStillMounted()) return;
        if (r.we_running || (movies && movies.we_running)) {
          const weName = (data.we_status && data.we_status.name) || "Wallpaper Engine";
          data.we_status = { ...(data.we_status || {}), running: true, name: weName };
          CC.toast(`Фильм запущен с ${chapterTitleForSec(sec)}, но его перекрывает ${weName} — выключи его сверху`, "err");
        } else {
          CC.toast(`Фильм запущен на оба монитора: ${chapterTitleForSec(sec)}`, "ok");
        }
        render();
      } else {
        CC.toast((r && r.error) || "Не удалось запустить 30-минутный фильм", "err");
      }
    } catch (err) {
      if (isStillMounted()) CC.toast((err && err.message) || "Не удалось запустить 30-минутный фильм", "err");
    } finally {
      busyLive = false;
    }
  }

  async function stopLiveAll() {
    if (busyLive) return;
    busyLive = true;
    try {
      await CC.api("set_live_wallpaper", false);
      if (!isStillMounted()) return;
      syncLocalLiveState("");
      await refreshMoviesState();
      if (!isStillMounted()) return;
      CC.toast("Живые обои остановлены");
      render();
    } catch (err) {
      if (isStillMounted()) CC.toast((err && err.message) || "Не удалось остановить живые обои", "err");
    } finally {
      busyLive = false;
    }
  }

  function movieHeroHtml() {
    const playingMovie = isMovieRunning();
    const readyAny = hasAnyMovie();
    const mainExists = Boolean(movies && movies.main_exists);
    const vertExists = Boolean(movies && movies.vert_exists);
    const chapters = getChaptersLand();

    const statusPillHtml = playingMovie
      ? `<span class="pill pill-ok">${ico("dotOk", "cc-ico-inline cc-ico-dot-ok")}Идёт 30-мин фильм</span>`
      : readyAny
      ? `<span class="pill pill-accent">Готово к запуску</span>`
      : `<span class="pill pill-warn">Файлы ещё собираются</span>`;

    const sizeMeta = movies
      ? `2K (16:9): ${mainExists ? fmtSizeMb(movies.main_size_mb) : "нет файла"} · 9:16: ${vertExists ? fmtSizeMb(movies.vert_size_mb) : "нет файла"}`
      : "Проверка файлов в wallpapers/movies/…";

    const previewUrl = (moviePreviewMode === "port" && vertExists)
      ? movies.vert_url
      : (mainExists ? movies.main_url : (vertExists ? movies.vert_url : ""));

    const launchLabel = playingMovie
      ? `↻ Перезапустить (${fmtSec(selectedChapterSec)})`
      : (selectedChapterSec > 0 ? `▶ Запустить с ${fmtSec(selectedChapterSec)}` : "▶ Запустить 30-мин фильм");

    return `
      <div class="card" id="movieHeroCard" style="margin-bottom:16px;padding:18px;background:#000000;border-color:${playingMovie ? "rgba(52,211,153,0.55)" : "rgba(56,189,248,0.34)"}">
        <div class="row-between" style="gap:12px;align-items:flex-start">
          <div style="min-width:0;flex:1">
            <div class="row" style="gap:8px;align-items:center">
              <div style="font-size:17px;font-weight:800;letter-spacing:-0.25px">${ico("snow", "cc-ico-inline")}Ночная зима · 30-минутный фильм</div>
              ${statusPillHtml}
            </div>
            <div class="card-muted" style="margin-top:5px;font-size:12.5px;line-height:1.45;font-variant-numeric:tabular-nums">
              Локальные MP4-фильмы без Wallpaper Engine · 6 плавных глав по 5 минут · ${CC.esc(sizeMeta)}
            </div>
          </div>
          <div class="row" style="gap:8px;flex-shrink:0">
            <button type="button" class="btn btn-sm" id="moviePreviewToggle" ${readyAny ? "" : "disabled"}>
              ${moviePreviewOpen ? `${ico("close")}Скрыть превью` : `${ico("eye")}Смотреть превью`}
            </button>
            <button type="button" class="btn ${playingMovie ? "btn-ok" : "btn-primary"} btn-sm" id="movieLaunchBtn" ${readyAny ? "" : "disabled"} style="font-weight:700">
              ${launchLabel}
            </button>
            ${playingMovie ? `<button type="button" class="btn btn-danger btn-sm" id="movieStopBtn">■ Остановить</button>` : ""}
          </div>
        </div>

        ${moviePreviewOpen && previewUrl ? `
          <div id="moviePreviewWrap" style="margin-top:14px;padding:10px;border-radius:12px;background:#050507;border:1px solid var(--border-strong)">
            <div class="row-between" style="margin-bottom:8px;gap:8px">
              <span style="font-size:12px;font-weight:700;color:#bae6fd">${ico("film")}Предпросмотр фильма · ${CC.esc(chapterTitleForSec(selectedChapterSec))}</span>
              <div class="row" style="gap:6px">
                ${mainExists ? `<button type="button" class="btn btn-sm ${moviePreviewMode !== "port" ? "btn-primary" : ""}" id="moviePrevLand">2K (16:9)</button>` : ""}
                ${vertExists ? `<button type="button" class="btn btn-sm ${moviePreviewMode === "port" ? "btn-primary" : ""}" id="moviePrevPort">9:16</button>` : ""}
              </div>
            </div>
            <video id="moviePreviewVid" src="${CC.esc(previewUrl)}" controls autoplay loop muted playsinline preload="metadata" style="width:100%;max-height:${moviePreviewMode === "port" ? "420px" : "380px"};object-fit:contain;border-radius:9px;background:#000;display:block"></video>
          </div>
        ` : `
          <div style="margin-top:12px;font-size:11.5px;color:var(--muted)">
            Превью выгружено — <b style="color:var(--text)">0% нагрузки на GPU</b>. Выбери главу ниже, открой превью или запускай фильм сразу на оба монитора.
          </div>
        `}

        <div style="margin-top:14px;display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:8px" id="movieChaptersGrid">
          ${chapters.map((ch) => {
            const isActive = Number(selectedChapterSec) === Number(ch.sec);
            const isDesktopActive = playingMovie && Number(movies?.active_start_sec) === Number(ch.sec);
            return `
              <button type="button" data-ch-sec="${ch.sec}" style="text-align:left;padding:0;border-radius:11px;overflow:hidden;background:${isActive ? "#0b1422" : "#050507"};border:1px solid ${isDesktopActive ? "rgba(52,211,153,0.72)" : (isActive ? "rgba(56,189,248,0.72)" : "var(--border)")};color:var(--text);cursor:pointer;display:flex;flex-direction:column;transition:border-color 0.14s,background 0.14s">
                <div style="position:relative;aspect-ratio:16/9;width:100%;background:#000;overflow:hidden">
                  ${ch.thumb_url ? `<img src="${CC.esc(ch.thumb_url)}" loading="lazy" alt="${CC.esc(ch.title)}" style="width:100%;height:100%;object-fit:cover;display:block" />` : ""}
                  <span style="position:absolute;bottom:5px;left:6px;font-size:10px;font-weight:700;padding:2px 6px;border-radius:6px;background:#000000;border:1px solid rgba(255,255,255,0.2);color:#e2f3ff;font-variant-numeric:tabular-nums">${CC.esc(ch.time)}</span>
                  ${isDesktopActive ? `<span style="position:absolute;top:5px;right:6px;font-size:9.5px;font-weight:700;padding:2px 6px;border-radius:99px;background:#04180e;border:1px solid rgba(52,211,153,0.7);color:#86efac">Сейчас</span>` : ""}
                </div>
                <div style="padding:7px 9px;font-size:12px;font-weight:700;line-height:1.25;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums">${CC.esc(ch.time)} ${CC.esc(ch.title)}</div>
              </button>`;
          }).join("")}
        </div>
      </div>`;
  }

  function bindMovieHero() {
    mountedVideoEl = document.getElementById("moviePreviewVid") || null;

    const toggleBtn = document.getElementById("moviePreviewToggle");
    if (toggleBtn) toggleBtn.onclick = () => {
      if (moviePreviewOpen) {
        unmountMoviePreview();
        moviePreviewOpen = false;
      } else {
        moviePreviewOpen = true;
        if (movies && !movies.main_exists && movies.vert_exists) moviePreviewMode = "port";
      }
      render();
    };

    const launchBtn = document.getElementById("movieLaunchBtn");
    if (launchBtn) launchBtn.onclick = () => launchMovieAt(selectedChapterSec);

    const stopBtn = document.getElementById("movieStopBtn");
    if (stopBtn) stopBtn.onclick = () => stopLiveAll();

    const prevLandBtn = document.getElementById("moviePrevLand");
    if (prevLandBtn) prevLandBtn.onclick = () => {
      if (moviePreviewMode === "land") return;
      unmountMoviePreview();
      moviePreviewMode = "land";
      render();
    };
    const prevPortBtn = document.getElementById("moviePrevPort");
    if (prevPortBtn) prevPortBtn.onclick = () => {
      if (moviePreviewMode === "port") return;
      unmountMoviePreview();
      moviePreviewMode = "port";
      render();
    };

    const vid = mountedVideoEl;
    if (vid && selectedChapterSec > 0) {
      const seekInitial = () => {
        try {
          if (Number.isFinite(vid.duration) && vid.duration > selectedChapterSec) {
            vid.currentTime = selectedChapterSec;
          }
        } catch (_err) {}
      };
      if (vid.readyState >= 1) seekInitial();
      else vid.addEventListener("loadedmetadata", seekInitial, { once: true });
    }

    const chGrid = document.getElementById("movieChaptersGrid");
    if (chGrid) {
      chGrid.querySelectorAll("[data-ch-sec]").forEach((btn) => {
        btn.onclick = async () => {
          const sec = Number(btn.dataset.chSec) || 0;
          selectedChapterSec = sec;

          const pVid = mountedVideoEl || document.getElementById("moviePreviewVid");
          if (pVid) {
            const doSeek = () => {
              try {
                if (!Number.isFinite(pVid.duration) || sec < pVid.duration) {
                  pVid.currentTime = sec;
                }
                pVid.play().catch(() => {});
              } catch (_err) {}
            };
            if (pVid.readyState >= 1) doSeek();
            else pVid.addEventListener("loadedmetadata", doSeek, { once: true });
          }

          if (isMovieRunning()) {
            await launchMovieAt(sec);
            return;
          }
          chGrid.querySelectorAll("[data-ch-sec]").forEach((el) => {
            const on = Number(el.dataset.chSec) === sec;
            el.style.borderColor = on ? "rgba(56,189,248,0.72)" : "var(--border)";
            el.style.background = on ? "#0b1422" : "#050507";
          });
          const lb = document.getElementById("movieLaunchBtn");
          if (lb) {
            lb.textContent = sec > 0 ? `▶ Запустить с ${fmtSec(sec)}` : "▶ Запустить 30-мин фильм";
          }
          CC.toast(`Выбрана глава ${chapterTitleForSec(sec)}${pVid ? "" : " — жми «Запустить»"}`, "ok");
        };
      });
    }
  }

  function cardHtml(it, selectedFile, appliedFile, isPort) {
    const isSel = it.filename === selectedFile;
    const isApplied = Boolean(appliedFile && it.filename === appliedFile);
    const isCustom = String(it.filename || "").startsWith("custom_");
    const fnLower = String(it.filename || "").toLowerCase();
    const isPixel = fnLower.startsWith("pixel_");
    const isHibit = fnLower.startsWith("hibit_");
    const maxDim = Math.max(Number(it?.width) || 0, Number(it?.height) || 0);
    const resBadge = isHibit ? "2×" : (isPixel ? "5×" : (maxDim >= 7680 ? "8K" : (maxDim >= 5120 ? "5K" : (maxDim >= 3840 ? "4K" : ""))));
    const delArmed = isCustom && armedDeleteKey === it.filename;

    return `
      <div class="wp-card ${isSel ? "selected" : ""}${isApplied ? " applied" : ""}" data-fn="${CC.esc(it.filename)}">
        <div class="wp-thumb-wrap">
          <img class="wp-thumb${isPort ? " portrait" : ""}${(isPixel || isHibit) ? " wp-pixel-thumb" : ""}" src="${CC.esc(it.thumb_url || it.url)}" loading="lazy" alt="${CC.esc(it.title)}" />
          ${isApplied ? `<span class="wp-live-tag" title="Сейчас применены на экране" style="position:absolute;top:7px;left:7px;z-index:3;pointer-events:none;font-size:9.5px;font-weight:700;line-height:1.2;padding:2px 6px;border-radius:99px;background:#04180e;border:1px solid rgba(52,211,153,0.65);color:#86efac">✓ Экран</span>` : ""}
          ${resBadge ? `<span class="wp-anim-badge is-4k" style="pointer-events:none">${resBadge}</span>` : ""}
          <div class="wp-hover-hud">
            <div class="wp-hover-top">
              <span class="wp-anim-status is-static">${CC.esc(isCustom ? "Свои" : (it.cat || (isPort ? "9:16" : "2K")))}</span>
            </div>
            <div class="wp-hover-bottom">
              <div class="wp-hover-actions">
                <button type="button" class="wp-mini-btn is-live" data-wp-action="apply" data-fn="${CC.esc(it.filename)}" data-port="${isPort ? "1" : "0"}">${isPort ? "На 9:16" : "Поставить на 2K"}</button>
                ${isHibit ? `<button type="button" class="wp-mini-btn" data-wp-action="hibit-live" data-fn="${CC.esc(it.filename)}" data-port="${isPort ? "1" : "0"}" title="Запустить в живом OLED-режиме" style="flex:0 0 auto;padding:3px 7px">${ico("play", "cc-ico-only")} Живой</button>` : ""}
                ${isCustom ? `<button type="button" class="wp-mini-btn" data-wp-action="delete" data-fn="${CC.esc(it.filename)}" title="Удалить свои обои" style="flex:0 0 auto;padding:3px 7px;border-color:${delArmed ? "rgba(251,113,133,0.85)" : "rgba(251,113,133,0.45)"};background:${delArmed ? "rgba(127,29,29,0.96)" : "rgba(28,10,14,0.94)"};color:#fda4af">${delArmed ? "Точно?" : ico("trash", "cc-ico-only")}</button>` : ""}
              </div>
            </div>
          </div>
        </div>
        <div class="wp-info">
          <div style="min-width:0;flex:1">
            <div class="wp-name" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${CC.esc(it.title)}</div>
            <div class="wp-meta">${CC.esc(it.cat || (isCustom ? "Свои" : ""))} · ${it.width}×${it.height}</div>
          </div>
        </div>
      </div>`;
  }

  function snapBarHtml(isSecondary, curX, curY, calOn) {
    const presets = isSecondary ? SNAP_PRESETS_PORT : SNAP_PRESETS_LAND;
    const tag = isSecondary ? "port" : "land";
    return `
      <div class="row" data-snap-bar="${tag}" style="gap:4px;margin-top:8px;flex-wrap:wrap">
        <span style="font-size:11px;color:var(--muted);margin-right:2px">Углы:</span>
        ${presets.map((p) => {
          const active = Math.abs(curX - p.x) < 0.03 && Math.abs(curY - p.y) < 0.03;
          return `<button type="button" class="btn btn-sm ${active ? "btn-primary" : ""}" data-snap="${tag}" data-snap-x="${p.x}" data-snap-y="${p.y}" data-snap-title="${CC.esc(p.title)}" title="${CC.esc(calOn ? `Поставить календарь: ${p.title}` : "Сначала включи календарь")}" ${calOn ? "" : "disabled"} style="padding:4px 8px;min-width:30px;font-size:11.5px">${CC.esc(p.label)}</button>`;
        }).join("")}
      </div>`;
  }

  function finishRender() {
    attachHostObserver();
    if (window.CC_FESTIVE && typeof window.CC_FESTIVE.injectStaticSnow === "function") {
      window.CC_FESTIVE.injectStaticSnow();
    }
  }

  async function render() {
    if (!isStillMounted()) return;
    const myRenderSeq = ++renderSeq;

    disconnectHostObserver();
    unmountAllPreviews();
    clearArmedDelete();

    syncSelections();
    const s = data.settings || {};
    const live = s.live_wallpaper || {};
    const calPrimary = getCalPrimary(s);
    const calSecondary = getCalSecondary(s);
    const mode = getActiveMode();
    const pickTabActive = mode === "pixel" || mode === "movie" || mode === "hibit";
    const liveTabActive = mode === "canvas";

    host.innerHTML = `
      <div class="page-head">
        <div>
          <div class="page-title">Обои и живые сцены</div>
          <div class="page-sub">${landItems().length} горизонтальных (2K) · ${portItems().length} вертикальных (9:16) · 5 пиксель-сцен · 30-мин фильм · Календарь на каждый экран</div>
        </div>
        <div class="tabs">
          <button type="button" class="tab-btn ${tab === "pick" ? "active" : ""}" data-tab="pick">Фильм и обои${pickTabActive ? ` ${ico("dotOk", "cc-ico-trail cc-ico-dot-ok")}` : ""}</button>
          <button type="button" class="tab-btn ${tab === "live" ? "active" : ""}" data-tab="live">Эффекты${liveTabActive ? ` ${ico("dotOk", "cc-ico-trail cc-ico-dot-ok")}` : ""}</button>
          <button type="button" class="tab-btn ${tab === "sched" ? "active" : ""}" data-tab="sched">Расписание</button>
        </div>
      </div>

      ${weBannerHtml()}
      ${activeModeBarHtml()}
      <div id="wpBody"></div>
    `;

    bindWeBanner();
    const gStop = document.getElementById("wpGlobalStopBtn");
    if (gStop) gStop.onclick = () => stopLiveAll();

    host.querySelectorAll(".tab-btn[data-tab]").forEach((b) => {
      b.onclick = () => {
        if (b.dataset.tab === tab) return;
        unmountAllPreviews();
        if (tab === "pick" && b.dataset.tab !== "pick") {
          pixelPreviewId = "";
        }
        tab = b.dataset.tab;
        render();
      };
    });

    const body = document.getElementById("wpBody");
    if (!body) return;

    if (tab === "pick") {
      const monitors = Array.isArray(data.monitors) ? data.monitors : [];
      const m1 = monitors.find((m) => m.width >= m.height) || monitors[0] || { width: 2560, height: 1440 };
      const m2 = monitors.find((m) => m.height > m.width);
      const isCompact = Boolean(s.calendar_compact);
      const cx1 = typeof s.calendar_x === "number" ? s.calendar_x : 0.84;
      const cy1 = typeof s.calendar_y === "number" ? s.calendar_y : 0.22;
      const cx2 = typeof s.calendar_x_secondary === "number" ? s.calendar_x_secondary : 0.50;
      const cy2 = typeof s.calendar_y_secondary === "number" ? s.calendar_y_secondary : 0.16;

      body.innerHTML = `
        ${pixelHeroHtml()}
        ${movieHeroHtml()}

        <div class="grid-2" id="wpMonitorsRow">
          <div class="card" style="display:flex;flex-direction:column">
            <div class="card-title">
              <span id="titleLand">${ico("desktop")}Основной (${m1.width}×${m1.height}) · ${calPrimary ? "тащи календарь" : "календарь скрыт"}</span>
              <button type="button" class="btn btn-sm" id="wpAddLand">${ico("plus")}Своя 2K</button>
            </div>
            <div class="wp-preview-box" style="padding:8px;flex:1;display:flex;align-items:center;justify-content:center">
              <div id="wrapLand" style="position:relative;display:inline-block;line-height:0;max-width:100%;user-select:none">
                <img id="prevLand" alt="Основной экран" style="max-width:100%;max-height:310px;display:block;border-radius:8px" draggable="false" />
                <div id="dragLand" title="Перетащи календарь в любое место" style="position:absolute;left:${cx1 * 100}%;top:${cy1 * 100}%;transform:translate(-50%,-50%);cursor:grab;border:1.5px dashed rgba(56,189,248,0.88);background:rgba(5,5,8,0.88);border-radius:9px;padding:${isCompact ? "5px 9px" : "8px 12px"};color:#eef9ff;font-size:10.5px;font-weight:700;line-height:1.1;white-space:nowrap;opacity:0.94;display:${calPrimary ? "flex" : "none"};align-items:center;gap:4px">✥ ${isCompact ? "Мини" : "Календарь"}</div>
              </div>
            </div>
            ${snapBarHtml(false, cx1, cy1, calPrimary)}
            <button type="button" class="btn ${calPrimary ? "btn-danger" : "btn-ok"}" id="quickCalOff1" style="width:100%;margin-top:10px;font-size:13px;font-weight:700;padding:9px 14px">
              ${calPrimary ? `${ico("ban")}Убрать календарь` : `${ico("calendar")}Вернуть календарь`}
            </button>
          </div>
          <div class="card" style="display:flex;flex-direction:column">
            <div class="card-title">
              <span id="titlePort">${ico("phone")}Второй ${m2 ? `(${m2.width}×${m2.height})` : "(9:16)"} · ${calSecondary ? "тащи календарь" : "календарь скрыт"}</span>
              <button type="button" class="btn btn-sm" id="wpAddPort">${ico("plus")}Своя 9:16</button>
            </div>
            <div class="wp-preview-box" style="padding:8px;flex:1;display:flex;align-items:center;justify-content:center">
              <div id="wrapPort" style="position:relative;display:inline-block;line-height:0;max-width:100%;user-select:none">
                <img id="prevPort" alt="Второй экран" style="max-width:100%;max-height:310px;display:block;border-radius:8px" draggable="false" />
                <div id="dragPort" title="Перетащи календарь в любое место" style="position:absolute;left:${cx2 * 100}%;top:${cy2 * 100}%;transform:translate(-50%,-50%);cursor:grab;border:1.5px dashed rgba(56,189,248,0.88);background:rgba(5,5,8,0.88);border-radius:9px;padding:${isCompact ? "5px 9px" : "8px 12px"};color:#eef9ff;font-size:10.5px;font-weight:700;line-height:1.1;white-space:nowrap;opacity:0.94;display:${calSecondary ? "flex" : "none"};align-items:center;gap:4px">✥ ${isCompact ? "Мини" : "Календарь"}</div>
              </div>
            </div>
            ${snapBarHtml(true, cx2, cy2, calSecondary)}
            <button type="button" class="btn ${calSecondary ? "btn-danger" : "btn-ok"}" id="quickCalOff2" style="width:100%;margin-top:10px;font-size:13px;font-weight:700;padding:9px 14px">
              ${calSecondary ? `${ico("ban")}Убрать календарь` : `${ico("calendar")}Вернуть календарь`}
            </button>
          </div>
        </div>

        <div class="card mt-16">
          <div class="row-between" style="gap:12px">
            <div class="row" style="gap:12px">
              <label class="toggle">
                <input type="checkbox" id="calOnPrimary" ${calPrimary ? "checked" : ""} />
                <span class="toggle-track"></span>
                <span><b>${ico("calendar")}Календарь 2K (основной)</b></span>
              </label>
              <label class="toggle">
                <input type="checkbox" id="calOnSecondary" ${calSecondary ? "checked" : ""} />
                <span class="toggle-track"></span>
                <span><b>${ico("calendar")}Календарь 9:16 (второй)</b></span>
              </label>
            </div>
            <div class="row" style="gap:8px">
              <button type="button" class="btn ${isCompact ? "btn-primary" : ""} btn-sm" id="calCompactBtn">
                ${isCompact ? "⤢ Развернуть (весь месяц)" : "⤡ Сжать (мини)"}
              </button>
              <label class="toggle">
                <input type="checkbox" id="calNy" ${s.calendar_highlight_ny ? "checked" : ""} />
                <span class="toggle-track"></span>
                <span>Подсветка НГ</span>
              </label>
            </div>
          </div>

          <div class="grid-3 mt-12">
            <div>
              <label class="field-label">Стиль</label>
              <select class="select" id="calStyle">
                <option value="glass" ${s.calendar_style === "glass" ? "selected" : ""}>Тёмная OLED-карточка</option>
                <option value="minimal" ${s.calendar_style === "minimal" ? "selected" : ""}>Ультра-минимализм</option>
              </select>
            </div>
            <div>
              <label class="field-label">Размер: <span id="calScaleVal">${Math.round((s.calendar_scale ?? 1.0) * 100)}%</span></label>
              <input type="range" id="calScale" min="0.65" max="1.5" step="0.05" value="${s.calendar_scale ?? 1.0}" style="width:100%;margin-top:8px" />
            </div>
            <div>
              <label class="field-label">Прозрачность: <span id="calOpVal">${Math.round((s.calendar_opacity ?? 0.78) * 100)}%</span></label>
              <input type="range" id="calOp" min="0.2" max="1" step="0.05" value="${s.calendar_opacity ?? 0.78}" style="width:100%;margin-top:8px" />
            </div>
          </div>
          <div class="row-between mt-12">
            <span class="card-muted">Календарь работает и на статичных обоях, и поверх живых сцен и фильма${liveRunning ? " — перезапусти живой режим, чтобы обновить на экране" : ""}.</span>
            <div class="row" style="gap:6px">
              <button type="button" class="btn btn-sm" id="calResetLand">↺ Сбросить 2K</button>
              <button type="button" class="btn btn-sm" id="calResetPort">↺ Сбросить 9:16</button>
            </div>
          </div>
        </div>

        <div id="wpStickyBar" class="row-between mt-16" style="position:sticky;top:0;z-index:20;padding:10px 12px;border-radius:13px;background:var(--panel);border:1px solid var(--border-strong);gap:10px">
          <div class="row" style="gap:8px;min-width:0;flex:1">
            <span class="card-muted" id="wpSelSummary" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></span>
          </div>
          <div class="row" style="gap:7px;flex-shrink:0">
            <button type="button" class="btn btn-sm" id="wpRandomPair" title="Подобрать случайную пару 2K + 9:16">${ico("dice")}Случайная пара</button>
            <button type="button" class="btn btn-primary btn-sm" id="wpApplyBoth">${ico("sparkles")}Применить статичные на оба</button>
          </div>
        </div>

        <div class="stack mt-16" style="gap:9px">
          <div class="row-between" style="gap:10px;align-items:center">
            <div class="row" style="gap:6px;flex:1;min-width:260px" id="wpCats">
              ${CATS.map((c) => `<button type="button" class="btn btn-sm ${catFilter === c ? "btn-primary" : ""}" data-cat="${CC.esc(c)}">${CC.esc(c)}</button>`).join("")}
            </div>
            <div style="position:relative;width:240px;max-width:100%;flex-shrink:0">
              <input class="input" id="wpSearch" type="text" value="${CC.esc(searchQuery)}" placeholder="Поиск обоев…" style="padding:7px 30px 7px 12px;font-size:12.5px" />
              <button id="wpSearchClear" type="button" title="Очистить поиск" style="position:absolute;right:6px;top:50%;transform:translateY(-50%);border:none;background:transparent;color:var(--muted);cursor:pointer;font-size:12px;padding:2px 5px;display:${searchQuery ? "block" : "none"}">✕</button>
            </div>
          </div>

          <div class="row" style="gap:6px" id="wpOrientFilters">
            <button type="button" class="btn btn-sm ${orientFilter === "all" ? "btn-primary" : ""}" data-orient="all">Все экраны</button>
            <button type="button" class="btn btn-sm ${orientFilter === "landscape" ? "btn-primary" : ""}" data-orient="landscape">Только 2K</button>
            <button type="button" class="btn btn-sm ${orientFilter === "portrait" ? "btn-primary" : ""}" data-orient="portrait">Только 9:16</button>
          </div>
        </div>

        <div class="mt-16" id="secLand" style="display:${orientFilter === "portrait" ? "none" : "block"}">
          <div class="card-title">
            <span>${ico("desktop")}Спокойная галерея · Основной монитор (16:9 · 2560×1440)</span>
            <span class="card-muted" id="countLand" style="font-variant-numeric:tabular-nums"></span>
          </div>
          <div class="wp-grid" id="gridLand"></div>
        </div>

        <div class="mt-20" id="secPort" style="display:${orientFilter === "landscape" ? "none" : "block"}">
          <div class="card-title">
            <span>${ico("phone")}Спокойная галерея · Вертикальный монитор (9:16 · 1440×2560)</span>
            <span class="card-muted" id="countPort" style="font-variant-numeric:tabular-nums"></span>
          </div>
          <div class="wp-grid wp-grid-portrait" id="gridPort"></div>
        </div>
      `;

      function updateSelectionSummary() {
        const el = document.getElementById("wpSelSummary");
        if (!el) return;
        const lItem = findItem(selLand);
        const pItem = findItem(selPort);
        el.innerHTML = `Статичные · 2K: <b style="color:var(--text)">${CC.esc(lItem?.title || "—")}</b> · 9:16: <b style="color:var(--text)">${CC.esc(pItem?.title || "—")}</b>`;
      }

      async function refreshPreviews() {
        const mySeq = ++previewSeq;
        const pl = document.getElementById("prevLand");
        const pp = document.getElementById("prevPort");
        const curPrimaryCal = getCalPrimary(data.settings);
        const curSecondaryCal = getCalSecondary(data.settings);
        const tasks = [];

        if (selLand && pl) {
          const origL = findItem(selLand)?.url || "";
          if (!curPrimaryCal) {
            if (origL && pl.isConnected) pl.src = origL;
          } else {
            tasks.push(
              CC.api("wp_preview_rendered", selLand, false)
                .then((r) => {
                  if (mySeq !== previewSeq || !isStillMounted() || !pl.isConnected) return;
                  if (r && r.ok && r.url) {
                    pl.src = r.url + (r.url.includes("?") ? "&" : "?") + "t=" + Date.now();
                  } else if (origL) {
                    pl.src = origL;
                  }
                })
                .catch(() => {
                  if (mySeq === previewSeq && isStillMounted() && pl.isConnected && origL) pl.src = origL;
                })
            );
          }
        }
        if (selPort && pp) {
          const origP = findItem(selPort)?.url || "";
          if (!curSecondaryCal) {
            if (origP && pp.isConnected) pp.src = origP;
          } else {
            tasks.push(
              CC.api("wp_preview_rendered", selPort, true)
                .then((r) => {
                  if (mySeq !== previewSeq || !isStillMounted() || !pp.isConnected) return;
                  if (r && r.ok && r.url) {
                    pp.src = r.url + (r.url.includes("?") ? "&" : "?") + "t=" + Date.now();
                  } else if (origP) {
                    pp.src = origP;
                  }
                })
                .catch(() => {
                  if (mySeq === previewSeq && isStillMounted() && pp.isConnected && origP) pp.src = origP;
                })
            );
          }
        }
        await Promise.all(tasks);
      }

      function syncSnapBars() {
        const curS = data.settings || {};
        const pOn = getCalPrimary(curS);
        const sOn = getCalSecondary(curS);
        const curX1 = typeof curS.calendar_x === "number" ? curS.calendar_x : 0.84;
        const curY1 = typeof curS.calendar_y === "number" ? curS.calendar_y : 0.22;
        const curX2 = typeof curS.calendar_x_secondary === "number" ? curS.calendar_x_secondary : 0.50;
        const curY2 = typeof curS.calendar_y_secondary === "number" ? curS.calendar_y_secondary : 0.16;

        body.querySelectorAll("[data-snap]").forEach((btn) => {
          const isPort = btn.dataset.snap === "port";
          const on = isPort ? sOn : pOn;
          const bx = parseFloat(btn.dataset.snapX);
          const by = parseFloat(btn.dataset.snapY);
          const cx = isPort ? curX2 : curX1;
          const cy = isPort ? curY2 : curY1;
          const active = Math.abs(cx - bx) < 0.03 && Math.abs(cy - by) < 0.03;
          btn.disabled = !on;
          btn.classList.toggle("btn-primary", active);
          btn.title = on ? `Поставить календарь: ${btn.dataset.snapTitle}` : "Сначала включи календарь";
        });
      }

      function syncMonitorHeaderAndHandles() {
        const curS = data.settings || {};
        const pOn = getCalPrimary(curS);
        const sOn = getCalSecondary(curS);
        const compactNow = Boolean(curS.calendar_compact);
        const curX1 = typeof curS.calendar_x === "number" ? curS.calendar_x : 0.84;
        const curY1 = typeof curS.calendar_y === "number" ? curS.calendar_y : 0.22;
        const curX2 = typeof curS.calendar_x_secondary === "number" ? curS.calendar_x_secondary : 0.50;
        const curY2 = typeof curS.calendar_y_secondary === "number" ? curS.calendar_y_secondary : 0.16;

        const dragL = document.getElementById("dragLand");
        const dragP = document.getElementById("dragPort");
        if (dragL) {
          dragL.style.display = pOn ? "flex" : "none";
          dragL.style.left = `${curX1 * 100}%`;
          dragL.style.top = `${curY1 * 100}%`;
          dragL.style.padding = compactNow ? "5px 9px" : "8px 12px";
          dragL.textContent = `✥ ${compactNow ? "Мини" : "Календарь"}`;
        }
        if (dragP) {
          dragP.style.display = sOn ? "flex" : "none";
          dragP.style.left = `${curX2 * 100}%`;
          dragP.style.top = `${curY2 * 100}%`;
          dragP.style.padding = compactNow ? "5px 9px" : "8px 12px";
          dragP.textContent = `✥ ${compactNow ? "Мини" : "Календарь"}`;
        }
        const tL = document.getElementById("titleLand");
        const tP = document.getElementById("titlePort");
        if (tL) tL.innerHTML = `${ico("desktop")}Основной (${m1.width}×${m1.height}) · ${pOn ? "тащи календарь" : "календарь скрыт"}`;
        if (tP) tP.innerHTML = `${ico("phone")}Второй ${m2 ? `(${m2.width}×${m2.height})` : "(9:16)"} · ${sOn ? "тащи календарь" : "календарь скрыт"}`;
        const qb1 = document.getElementById("quickCalOff1");
        const qb2 = document.getElementById("quickCalOff2");
        if (qb1) {
          qb1.className = `btn ${pOn ? "btn-danger" : "btn-ok"}`;
          qb1.innerHTML = pOn ? `${ico("ban")}Убрать календарь` : `${ico("calendar")}Вернуть календарь`;
        }
        if (qb2) {
          qb2.className = `btn ${sOn ? "btn-danger" : "btn-ok"}`;
          qb2.innerHTML = sOn ? `${ico("ban")}Убрать календарь` : `${ico("calendar")}Вернуть календарь`;
        }
        const cb = document.getElementById("calCompactBtn");
        if (cb) {
          cb.className = `btn ${compactNow ? "btn-primary" : ""} btn-sm`;
          cb.textContent = compactNow ? "⤢ Развернуть (весь месяц)" : "⤡ Сжать (мини)";
        }
        syncSnapBars();
      }

      function markSelectedCards() {
        const gL = document.getElementById("gridLand");
        const gP = document.getElementById("gridPort");
        if (gL) gL.querySelectorAll(".wp-card").forEach((c) => c.classList.toggle("selected", c.dataset.fn === selLand));
        if (gP) gP.querySelectorAll(".wp-card").forEach((c) => c.classList.toggle("selected", c.dataset.fn === selPort));
        updateSelectionSummary();
      }

      async function handleDeleteCustom(fn) {
        const it = findItem(fn);
        if (!it || !String(fn).startsWith("custom_")) return;
        const confirmed = await askConfirm(
          "Удалить свои обои?",
          `Файл «${it.title}» будет удалён из галереи.`,
          { okText: "Удалить", cancelText: "Отмена", danger: true }
        );
        if (confirmed === false) return;
        if (confirmed === null) {
          if (armedDeleteKey !== fn) {
            clearArmedDelete();
            armedDeleteKey = fn;
            armedDeleteTimer = setTimeout(() => {
              armedDeleteKey = "";
              armedDeleteTimer = null;
              if (isStillMounted() && tab === "pick") renderGalleries();
            }, 4000);
            renderGalleries();
            CC.toast("Нажми ещё раз, чтобы удалить обои");
            return;
          }
          clearArmedDelete();
        }
        try {
          const r = await CC.api("wp_delete", fn);
          if (!isStillMounted()) return;
          if (r && r.ok) {
            data.items = (data.items || []).filter((x) => x.filename !== fn);
            if (data.settings.primary_wallpaper === fn) data.settings.primary_wallpaper = "";
            if (data.settings.secondary_wallpaper === fn) data.settings.secondary_wallpaper = "";
            if (selLand === fn) selLand = "";
            if (selPort === fn) selPort = "";
            syncSelections();
            renderGalleries();
            updateSelectionSummary();
            await refreshPreviews();
            CC.toast(`Удалено: ${it.title}`, "ok");
          } else {
            CC.toast((r && r.error) || "Не удалось удалить файл", "err");
          }
        } catch (err) {
          if (isStillMounted()) CC.toast((err && err.message) || "Не удалось удалить файл", "err");
        }
      }

      function bindGalleryEvents(gridEl, isPort) {
        if (!gridEl) return;
        gridEl.querySelectorAll(".wp-card").forEach((card) => {
          card.onclick = async () => {
            if (isPort) selPort = card.dataset.fn;
            else selLand = card.dataset.fn;
            markSelectedCards();
            await refreshPreviews();
          };
        });
        gridEl.querySelectorAll("[data-wp-action='apply']").forEach((btn) => {
          btn.onclick = async (e) => {
            e.stopPropagation();
            if (busyApply) return;
            const fn = btn.dataset.fn;
            const port = btn.dataset.port === "1";
            const it = findItem(fn);
            if (!it) return;
            busyApply = true;
            if (port) selPort = fn;
            else selLand = fn;
            markSelectedCards();
            await refreshPreviews();
            CC.toast(`Ставим на ${port ? "9:16" : "2K"}: ${it.title}…`);
            try {
              const r = await CC.api("wp_apply", port ? null : fn, port ? fn : null);
              if (!isStillMounted()) return;
              if (r && r.ok) {
                const hadWe = Boolean(data.we_status && data.we_status.running);
                if (port) data.settings.secondary_wallpaper = fn;
                else data.settings.primary_wallpaper = fn;
                if (r.we_running) {
                  const existingName = (data.we_status && data.we_status.name) || "Wallpaper Engine";
                  data.we_status = { ...(data.we_status || {}), running: true, name: existingName };
                  CC.toast(`Применено на ${port ? "9:16" : "2K"}, но перекрывает ${existingName} — выключи его сверху`, "err");
                  if (!hadWe) { render(); return; }
                } else {
                  data.we_status = { running: false, name: "" };
                  CC.toast(`Поставлено на ${port ? "9:16" : "2K"}: ${it.title}`, "ok");
                  if (hadWe) { render(); return; }
                }
                renderGalleries();
              } else {
                CC.toast((r && r.error) || "Ошибка применения", "err");
              }
            } catch (err) {
              if (isStillMounted()) CC.toast((err && err.message) || "Ошибка применения", "err");
            } finally {
              busyApply = false;
            }
          };
        });
        gridEl.querySelectorAll("[data-wp-action='hibit-live']").forEach((btn) => {
          btn.onclick = async (e) => {
            e.stopPropagation();
            if (busyLive) return;
            const fn = btn.dataset.fn;
            const port = btn.dataset.port === "1";
            const it = findItem(fn);
            if (!it) return;
            const base = fn.replace(/_(land|port)\.png$/i, "");
            const twinLand = findItem(`${base}_land.png`)?.filename || selLand || "hibit_foggy_highway_land.png";
            const twinPort = findItem(`${base}_port.png`)?.filename || selPort || "hibit_foggy_highway_port.png";
            busyLive = true;
            try {
              const r = await CC.api("set_live_hibit", port ? twinLand : fn, port ? fn : twinPort);
              if (!isStillMounted()) return;
              if (r && r.ok) {
                syncLocalLiveState(true, "hibit");
                CC.toast(`Живые Hi-Bit обои запущены: ${it.title}`, "ok");
                render();
              } else {
                CC.toast((r && r.error) || "Не удалось запустить Hi-Bit", "err");
              }
            } catch (err) {
              if (isStillMounted()) CC.toast((err && err.message) || "Ошибка запуска Hi-Bit", "err");
            } finally {
              busyLive = false;
            }
          };
        });
        gridEl.querySelectorAll("[data-wp-action='delete']").forEach((btn) => {
          btn.onclick = (e) => {
            e.stopPropagation();
            handleDeleteCustom(btn.dataset.fn);
          };
        });
      }

      function renderGalleries() {
        const lands = landItems();
        const ports = portItems();
        const fLands = filtered(lands);
        const fPorts = filtered(ports);
        const secL = document.getElementById("secLand");
        const secP = document.getElementById("secPort");
        if (secL) secL.style.display = orientFilter === "portrait" ? "none" : "block";
        if (secP) secP.style.display = orientFilter === "landscape" ? "none" : "block";

        const cl = document.getElementById("countLand");
        const cp = document.getElementById("countPort");
        if (cl) cl.textContent = `${fLands.length} из ${lands.length}`;
        if (cp) cp.textContent = `${fPorts.length} из ${ports.length}`;

        const gL = document.getElementById("gridLand");
        const gP = document.getElementById("gridPort");
        const emptyHtml = searchQuery.trim()
          ? `<div class="card-muted" style="grid-column:1/-1;padding:12px 2px">Ничего не найдено по запросу «${CC.esc(searchQuery.trim())}»</div>`
          : `<div class="card-muted" style="grid-column:1/-1;padding:12px 2px">В этой категории нет обоев</div>`;

        if (gL) {
          gL.innerHTML = fLands.length
            ? fLands.map((it) => cardHtml(it, selLand, data.settings.primary_wallpaper, false)).join("")
            : emptyHtml;
          bindGalleryEvents(gL, false);
        }
        if (gP) {
          gP.innerHTML = fPorts.length
            ? fPorts.map((it) => cardHtml(it, selPort, data.settings.secondary_wallpaper, true)).join("")
            : emptyHtml;
          bindGalleryEvents(gP, true);
        }
      }

      bindPixelHero({
        onSelectStaticPair: async (sc) => {
          markSelectedCards();
          await refreshPreviews();
          CC.toast(`Выбрана статичная пара «${sc.title}» — жми «Применить»`, "ok");
          const rowEl = document.getElementById("wpMonitorsRow");
          if (rowEl) rowEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
        },
      });
      bindMovieHero();

      body.querySelectorAll("[data-snap]").forEach((btn) => {
        btn.onclick = async () => {
          const isPort = btn.dataset.snap === "port";
          const x = parseFloat(btn.dataset.snapX);
          const y = parseFloat(btn.dataset.snapY);
          const title = btn.dataset.snapTitle || "";
          if (!Number.isFinite(x) || !Number.isFinite(y)) return;
          const patch = isPort
            ? { calendar_position_secondary: "custom", calendar_x_secondary: x, calendar_y_secondary: y }
            : { calendar_position: "custom", calendar_x: x, calendar_y: y };
          try {
            const r = await CC.api("update_settings", patch);
            if (!isStillMounted()) return;
            if (r && r.ok) data.settings = r.settings;
            else Object.assign(data.settings, patch);
            syncMonitorHeaderAndHandles();
            await refreshPreviews();
            CC.toast(`Позиция ${isPort ? "9:16" : "2K"}: ${title}`, "ok");
          } catch (err) {
            if (isStillMounted()) CC.toast((err && err.message) || "Не удалось сохранить позицию", "err");
          }
        };
      });

      body.querySelectorAll("[data-cat]").forEach((b) => {
        b.onclick = () => {
          catFilter = b.dataset.cat;
          body.querySelectorAll("[data-cat]").forEach((x) => {
            x.classList.toggle("btn-primary", x.dataset.cat === catFilter);
          });
          renderGalleries();
        };
      });

      body.querySelectorAll("[data-orient]").forEach((b) => {
        b.onclick = () => {
          orientFilter = b.dataset.orient;
          body.querySelectorAll("[data-orient]").forEach((x) => {
            x.classList.toggle("btn-primary", x.dataset.orient === orientFilter);
          });
          renderGalleries();
        };
      });

      const searchEl = document.getElementById("wpSearch");
      const clearEl = document.getElementById("wpSearchClear");
      searchEl.oninput = () => {
        searchQuery = searchEl.value;
        clearEl.style.display = searchQuery ? "block" : "none";
        renderGalleries();
      };
      clearEl.onclick = () => {
        searchQuery = "";
        searchEl.value = "";
        clearEl.style.display = "none";
        renderGalleries();
        searchEl.focus();
      };

      const calScaleEl = document.getElementById("calScale");
      const calOpEl = document.getElementById("calOp");
      calScaleEl.oninput = () => {
        document.getElementById("calScaleVal").textContent = `${Math.round(parseFloat(calScaleEl.value) * 100)}%`;
      };
      calOpEl.oninput = () => {
        document.getElementById("calOpVal").textContent = `${Math.round(parseFloat(calOpEl.value) * 100)}%`;
      };

      async function saveCalSettings(changedCalToggle) {
        const pOn = document.getElementById("calOnPrimary").checked;
        const sOn = document.getElementById("calOnSecondary").checked;
        const patch = {
          calendar_enabled_primary: pOn,
          calendar_enabled_secondary: sOn,
          calendar_enabled: pOn || sOn,
          calendar_highlight_ny: document.getElementById("calNy").checked,
          calendar_style: document.getElementById("calStyle").value,
          calendar_scale: parseFloat(calScaleEl.value),
          calendar_opacity: parseFloat(calOpEl.value),
        };
        document.getElementById("calOpVal").textContent = `${Math.round(patch.calendar_opacity * 100)}%`;
        document.getElementById("calScaleVal").textContent = `${Math.round(patch.calendar_scale * 100)}%`;
        try {
          const r = await CC.api("update_settings", patch);
          if (!isStillMounted()) return;
          if (r && r.ok) data.settings = r.settings;
          syncMonitorHeaderAndHandles();
          await refreshPreviews();
          if (changedCalToggle && liveRunning) {
            CC.toast("Настройка календаря сохранена · перезапусти живой режим, чтобы обновить на рабочем столе");
          }
        } catch (err) {
          if (isStillMounted()) CC.toast((err && err.message) || "Не удалось сохранить настройки календаря", "err");
        }
      }

      document.getElementById("calOnPrimary").onchange = () => saveCalSettings(true);
      document.getElementById("calOnSecondary").onchange = () => saveCalSettings(true);
      document.getElementById("quickCalOff1").onclick = () => {
        const el = document.getElementById("calOnPrimary");
        el.checked = !el.checked;
        saveCalSettings(true);
      };
      document.getElementById("quickCalOff2").onclick = () => {
        const el = document.getElementById("calOnSecondary");
        el.checked = !el.checked;
        saveCalSettings(true);
      };
      ["calNy", "calStyle", "calScale", "calOp"].forEach((id) => {
        document.getElementById(id).onchange = () => saveCalSettings(false);
      });

      document.getElementById("calCompactBtn").onclick = async () => {
        const nextCompact = !data.settings.calendar_compact;
        try {
          const r = await CC.api("update_settings", { calendar_compact: nextCompact });
          if (!isStillMounted()) return;
          if (r && r.ok) data.settings = r.settings;
          else data.settings.calendar_compact = nextCompact;
          syncMonitorHeaderAndHandles();
          await refreshPreviews();
          CC.toast(nextCompact ? "Сжато: только месяц, год и день" : "Развёрнуто: весь месяц", "ok");
        } catch (err) {
          if (isStillMounted()) CC.toast((err && err.message) || "Не удалось переключить вид календаря", "err");
        }
      };

      document.getElementById("calResetLand").onclick = async () => {
        try {
          const r = await CC.api("update_settings", { calendar_x: 0.84, calendar_y: 0.22 });
          if (!isStillMounted()) return;
          if (r && r.ok) data.settings = r.settings;
          else { data.settings.calendar_x = 0.84; data.settings.calendar_y = 0.22; }
          syncMonitorHeaderAndHandles();
          await refreshPreviews();
          CC.toast("Позиция календаря 2K сброшена");
        } catch (err) {
          if (isStillMounted()) CC.toast((err && err.message) || "Не удалось сбросить позицию", "err");
        }
      };

      document.getElementById("calResetPort").onclick = async () => {
        try {
          const r = await CC.api("update_settings", { calendar_x_secondary: 0.50, calendar_y_secondary: 0.16 });
          if (!isStillMounted()) return;
          if (r && r.ok) data.settings = r.settings;
          else { data.settings.calendar_x_secondary = 0.50; data.settings.calendar_y_secondary = 0.16; }
          syncMonitorHeaderAndHandles();
          await refreshPreviews();
          CC.toast("Позиция календаря 9:16 сброшена");
        } catch (err) {
          if (isStillMounted()) CC.toast((err && err.message) || "Не удалось сбросить позицию", "err");
        }
      };

      function bindDrag(wrapId, handleId, isSecondary) {
        const wrap = document.getElementById(wrapId);
        const handle = document.getElementById(handleId);
        if (!wrap || !handle) return;
        let dragging = false;
        let lastDragEndAt = 0;

        const isCalActive = () => isSecondary ? getCalSecondary(data.settings) : getCalPrimary(data.settings);

        const updateFromEvent = (e) => {
          const rect = wrap.getBoundingClientRect();
          if (!rect.width || !rect.height) return null;
          const x = Math.max(0.06, Math.min(0.94, (e.clientX - rect.left) / rect.width));
          const y = Math.max(0.06, Math.min(0.94, (e.clientY - rect.top) / rect.height));
          handle.style.left = `${x * 100}%`;
          handle.style.top = `${y * 100}%`;
          return { x: Number(x.toFixed(4)), y: Number(y.toFixed(4)) };
        };

        const savePos = async (pos, showToast) => {
          const patch = isSecondary
            ? { calendar_position_secondary: "custom", calendar_x_secondary: pos.x, calendar_y_secondary: pos.y }
            : { calendar_position: "custom", calendar_x: pos.x, calendar_y: pos.y };
          try {
            const r = await CC.api("update_settings", patch);
            if (!isStillMounted()) return;
            if (r && r.ok) data.settings = r.settings;
            else Object.assign(data.settings, patch);
            syncSnapBars();
            await refreshPreviews();
            if (showToast) CC.toast("Позиция сохранена", "ok");
          } catch (err) {
            if (isStillMounted()) CC.toast((err && err.message) || "Не удалось сохранить позицию", "err");
          }
        };

        handle.onpointerdown = (e) => {
          if (!isCalActive() || e.button !== 0) return;
          e.preventDefault();
          dragging = true;
          handle.style.cursor = "grabbing";
          handle.style.opacity = "1";
          try { handle.setPointerCapture(e.pointerId); } catch (_err) {}
        };
        handle.onpointermove = (e) => {
          if (!dragging) return;
          updateFromEvent(e);
        };
        handle.onpointercancel = () => {
          dragging = false;
          handle.style.cursor = "grab";
          handle.style.opacity = "0.94";
        };
        handle.onpointerup = async (e) => {
          if (!dragging) return;
          dragging = false;
          lastDragEndAt = Date.now();
          handle.style.cursor = "grab";
          handle.style.opacity = "0.94";
          const pos = updateFromEvent(e);
          if (!pos) return;
          await savePos(pos, true);
        };

        wrap.onclick = async (e) => {
          if (!isCalActive()) return;
          if (e.target === handle || handle.contains(e.target)) return;
          if (Date.now() - lastDragEndAt < 250) return;
          const pos = updateFromEvent(e);
          if (!pos) return;
          await savePos(pos, false);
        };
      }
      bindDrag("wrapLand", "dragLand", false);
      bindDrag("wrapPort", "dragPort", true);

      updateSelectionSummary();
      renderGalleries();

      document.getElementById("wpRandomPair").onclick = async () => {
        let r = null;
        try {
          r = await CC.api("wp_random_pair");
        } catch (_err) {
          r = null;
        }
        if (!isStillMounted()) return;
        if (r && r.ok && (r.primary || r.secondary)) {
          if (r.primary) selLand = r.primary;
          if (r.secondary) selPort = r.secondary;
        } else {
          const lands = landItems();
          const ports = portItems();
          if (lands.length) selLand = lands[Math.floor(Math.random() * lands.length)].filename;
          if (ports.length) selPort = ports[Math.floor(Math.random() * ports.length)].filename;
        }
        markSelectedCards();
        await refreshPreviews();
        const lTitle = findItem(selLand)?.title || "—";
        const pTitle = findItem(selPort)?.title || "—";
        CC.toast(`Новая пара: ${lTitle} + ${pTitle}`, "ok");
      };

      const applyBothBtn = document.getElementById("wpApplyBoth");
      applyBothBtn.onclick = async () => {
        if (busyApply) return;
        busyApply = true;
        const origHtml = applyBothBtn.innerHTML;
        applyBothBtn.disabled = true;
        applyBothBtn.textContent = "Применяю…";
        try {
          const hadWe = Boolean(data.we_status && data.we_status.running);
          const r = await CC.api("wp_apply", selLand, selPort);
          if (!isStillMounted()) return;
          if (r && r.ok) {
            data.settings.primary_wallpaper = selLand;
            data.settings.secondary_wallpaper = selPort;
            if (r.we_running) {
              const existingName = (data.we_status && data.we_status.name) || "Wallpaper Engine";
              data.we_status = { ...(data.we_status || {}), running: true, name: existingName };
              CC.toast(`Обои применены, но их перекрывает ${existingName} — нажми жёлтую кнопку сверху`, "err");
              if (!hadWe) { render(); return; }
            } else {
              data.we_status = { running: false, name: "" };
              CC.toast("Статичные обои применены на оба экрана", "ok");
              if (hadWe) { render(); return; }
            }
            renderGalleries();
          } else {
            CC.toast((r && r.error) || "Ошибка применения", "err");
          }
        } catch (err) {
          if (isStillMounted()) CC.toast((err && err.message) || "Ошибка применения", "err");
        } finally {
          busyApply = false;
          if (applyBothBtn.isConnected) {
            applyBothBtn.disabled = false;
            applyBothBtn.innerHTML = origHtml;
          }
        }
      };

      document.getElementById("wpAddLand").onclick = async () => {
        try {
          const r = await CC.api("wp_import_dialog", "landscape");
          if (!isStillMounted()) return;
          if (r && r.ok) {
            const refreshed = await CC.api("wp_list");
            if (!isStillMounted()) return;
            if (refreshed && typeof refreshed === "object") data = refreshed;
            selLand = r.filename || selLand;
            render();
            CC.toast("2K обои добавлены", "ok");
          } else if (r && !r.cancelled && r.error) {
            CC.toast(r.error, "err");
          }
        } catch (err) {
          if (isStillMounted()) CC.toast((err && err.message) || "Не удалось добавить 2K обои", "err");
        }
      };
      document.getElementById("wpAddPort").onclick = async () => {
        try {
          const r = await CC.api("wp_import_dialog", "portrait");
          if (!isStillMounted()) return;
          if (r && r.ok) {
            const refreshed = await CC.api("wp_list");
            if (!isStillMounted()) return;
            if (refreshed && typeof refreshed === "object") data = refreshed;
            selPort = r.filename || selPort;
            render();
            CC.toast("Вертикальные обои добавлены", "ok");
          } else if (r && !r.cancelled && r.error) {
            CC.toast(r.error, "err");
          }
        } catch (err) {
          if (isStillMounted()) CC.toast((err && err.message) || "Не удалось добавить 9:16 обои", "err");
        }
      };

      await refreshPreviews();
    } else if (tab === "live") {
      const lands = landItems();
      const curBgFile = (data.settings.primary_wallpaper && lands.some((i) => i.filename === data.settings.primary_wallpaper))
        ? data.settings.primary_wallpaper
        : (selLand || lands[0]?.filename || "");
      const fallbackBgUrl = await CC.api("live_preview_url").catch(() => "");
      if (myRenderSeq !== renderSeq || !isStillMounted()) return;
      const getBgUrl = (filename) => findItem(filename)?.url || fallbackBgUrl;

      const curEffect = normalizeEffect(live.effect);
      const canvasActive = isCanvasRunning();
      const initOpts = {
        mode: "canvas",
        effect: curEffect,
        target_monitors: live.target_monitors || "both",
        intensity: live.intensity ?? 0.8,
        show_clock: live.show_clock !== false,
        show_calendar: calPrimary || calSecondary,
        pause_fullscreen: live.pause_fullscreen !== false,
      };
      const initPrev = buildLivePreviewSrc(getBgUrl(curBgFile), { ...initOpts, show_calendar: calPrimary }, findItem(curBgFile));

      const altRunningHint = isPixelRunning()
        ? "Сейчас идёт пиксель-сцена — запуск эффектов переключит оба экрана сюда."
        : (isMovieRunning()
          ? "Сейчас идёт 30-мин фильм — запуск эффектов переключит оба экрана сюда."
          : "Запасной режим: статичная картинка + лёгкий живой эффект поверх (снег, сияние, звёзды).");

      body.innerHTML = `
        <div class="card" style="margin-bottom:14px;background:#000000;border-color:rgba(56,189,248,0.28)">
          <div class="row-between" style="gap:10px">
            <div>
              <div style="font-weight:700">${ico("snow")}Основной режим — 30-минутный фильм «Ночная зима»</div>
              <div class="card-muted" style="margin-top:2px">${CC.esc(altRunningHint)}</div>
            </div>
            <button type="button" class="btn btn-primary btn-sm" id="lvSwitchMovie" ${hasAnyMovie() ? "" : "disabled"}>▶ Запустить 30-мин фильм</button>
          </div>
        </div>

        <div class="grid-2" style="align-items:start">
          <div class="card stack">
            <div class="card-title">
              <span>${ico("sparkles")}Фото + живой эффект</span>
              <span class="pill ${canvasActive ? "pill-ok" : ""}">${canvasActive ? `${ico("dotOk", "cc-ico-inline cc-ico-dot-ok")}Идут эффекты` : "Запасной"}</span>
            </div>
            <p class="card-muted">Ставится позади иконок рабочего стола Windows 11. При запуске полноэкранной игры анимация автоматически ставится на паузу.</p>

            <div>
              <label class="field-label">Фоновые обои (основной 2K)</label>
              <div class="row" style="flex-wrap:nowrap;gap:8px">
                <select class="select" id="lvBgSelect" style="flex:1;min-width:0">
                  ${lands.map((i) => `<option value="${CC.esc(i.filename)}" ${i.filename === curBgFile ? "selected" : ""}>${CC.esc(i.title)} · ${CC.esc(i.cat || "")}</option>`).join("")}
                </select>
                <button type="button" class="btn btn-sm" id="lvBgApplyBtn" title="Сохранить этот фон как основной">Выбрать</button>
              </div>
            </div>

            <div>
              <label class="field-label">Анимационный эффект</label>
              <select class="select" id="lvEffect">
                ${EFFECTS.map((e) => `<option value="${CC.esc(e.id)}" ${curEffect === e.id ? "selected" : ""}>${CC.esc(e.label)}</option>`).join("")}
              </select>
              <div class="card-muted" id="lvAutoHint" style="margin-top:5px;font-size:11.5px;display:${curEffect === "auto" ? "block" : "none"}">
                Под выбранные обои: <b>${CC.esc(effectLabel(initPrev.resolvedEffect))}</b>
              </div>
            </div>

            <div>
              <label class="field-label">Мониторы</label>
              <select class="select" id="lvMons">
                <option value="both" ${initOpts.target_monitors === "both" ? "selected" : ""}>Оба монитора (2K + вертикальный)</option>
                <option value="primary" ${initOpts.target_monitors === "primary" ? "selected" : ""}>Только основной (2560×1440)</option>
              </select>
            </div>
            <div>
              <label class="field-label">Интенсивность эффекта: <span id="lvIntVal">${Math.round(initOpts.intensity * 100)}%</span></label>
              <input type="range" id="lvInt" min="0.3" max="1.4" step="0.1" value="${initOpts.intensity}" style="width:100%" />
            </div>

            <label class="toggle"><input type="checkbox" id="lvClock" ${initOpts.show_clock ? "checked" : ""} /><span class="toggle-track"></span><span>Показывать часы и отсчёт до 2027</span></label>
            <label class="toggle"><input type="checkbox" id="lvCalPrimary" ${calPrimary ? "checked" : ""} /><span class="toggle-track"></span><span>${ico("calendar")}Календарь на 2K (основной)</span></label>
            <label class="toggle"><input type="checkbox" id="lvCalSecondary" ${calSecondary ? "checked" : ""} /><span class="toggle-track"></span><span>${ico("calendar")}Календарь на 9:16 (второй)</span></label>
            <label class="toggle"><input type="checkbox" id="lvPause" ${initOpts.pause_fullscreen ? "checked" : ""} /><span class="toggle-track"></span><span>Авто-пауза в играх и полноэкранных видео</span></label>

            <div class="row mt-12">
              <button type="button" class="btn btn-primary" id="lvStartBtn">${canvasActive ? `${ico("refresh")}Перезапустить эффекты` : `${ico("sparkles")}Запустить с эффектом`}</button>
              <button type="button" class="btn btn-danger" id="lvStopBtn" ${liveRunning ? "" : "disabled"}>■ Остановить</button>
            </div>
          </div>

          <div class="card">
            <div class="card-title">
              <span>${ico("eye")}Предпросмотр эффекта (2K)</span>
              <span class="pill pill-accent" id="lvPreviewPill">${CC.esc(effectLabel(initPrev.resolvedEffect))}</span>
            </div>
            <iframe id="lvFrame" src="${CC.esc(initPrev.src)}" style="width:100%;aspect-ratio:16/9;border:none;border-radius:14px;background:#000000;display:block"></iframe>
            <div class="card-muted mt-12" id="lvCalStatus">Календарь: 2K ${calPrimary ? "вкл" : "выкл"} · 9:16 ${calSecondary ? "вкл" : "выкл"}. Позиция, стиль, размер и прозрачность берутся из вкладки «Фильм и обои».</div>
          </div>
        </div>
      `;

      mountedLiveFrameEl = document.getElementById("lvFrame") || null;

      const swMovie = document.getElementById("lvSwitchMovie");
      if (swMovie) swMovie.onclick = () => launchMovieAt(selectedChapterSec);

      const getOpts = () => {
        const pOn = document.getElementById("lvCalPrimary").checked;
        const sOn = document.getElementById("lvCalSecondary").checked;
        return {
          mode: "canvas",
          effect: document.getElementById("lvEffect").value,
          target_monitors: document.getElementById("lvMons").value,
          intensity: parseFloat(document.getElementById("lvInt").value),
          show_clock: document.getElementById("lvClock").checked,
          show_calendar: pOn || sOn,
          pause_fullscreen: document.getElementById("lvPause").checked,
        };
      };

      const lvIntEl = document.getElementById("lvInt");
      lvIntEl.oninput = () => {
        document.getElementById("lvIntVal").textContent = `${Math.round(parseFloat(lvIntEl.value) * 100)}%`;
      };

      const refreshFrame = () => {
        const frame = document.getElementById("lvFrame");
        if (!frame) return;
        const o = getOpts();
        const pOn = document.getElementById("lvCalPrimary").checked;
        const sOn = document.getElementById("lvCalSecondary").checked;
        const bgFile = document.getElementById("lvBgSelect").value;
        const item = findItem(bgFile);
        const built = buildLivePreviewSrc(getBgUrl(bgFile), { ...o, show_calendar: pOn }, item);
        document.getElementById("lvIntVal").textContent = `${Math.round(o.intensity * 100)}%`;
        frame.src = built.src;
        mountedLiveFrameEl = frame;
        document.getElementById("lvPreviewPill").textContent = effectLabel(built.resolvedEffect);
        const hint = document.getElementById("lvAutoHint");
        if (hint) {
          hint.style.display = o.effect === "auto" ? "block" : "none";
          hint.innerHTML = `Под выбранные обои: <b>${CC.esc(effectLabel(built.resolvedEffect))}</b>`;
        }
        const statusEl = document.getElementById("lvCalStatus");
        if (statusEl) {
          statusEl.textContent = `Календарь: 2K ${pOn ? "вкл" : "выкл"} · 9:16 ${sOn ? "вкл" : "выкл"}. Позиция, стиль, размер и прозрачность берутся из вкладки «Фильм и обои».`;
        }
      };

      ["lvBgSelect", "lvEffect", "lvInt", "lvClock"].forEach((id) => {
        document.getElementById(id).onchange = refreshFrame;
      });

      const onLiveCalToggle = async () => {
        const pOn = document.getElementById("lvCalPrimary").checked;
        const sOn = document.getElementById("lvCalSecondary").checked;
        try {
          const r = await CC.api("update_settings", {
            calendar_enabled_primary: pOn,
            calendar_enabled_secondary: sOn,
            calendar_enabled: pOn || sOn,
          });
          if (!isStillMounted()) return;
          if (r && r.ok) data.settings = r.settings;
          refreshFrame();
          if (liveRunning) {
            CC.toast("Сохранено · перезапусти живые обои, чтобы обновить календарь на экране");
          }
        } catch (err) {
          if (isStillMounted()) CC.toast((err && err.message) || "Не удалось сохранить", "err");
        }
      };
      document.getElementById("lvCalPrimary").onchange = onLiveCalToggle;
      document.getElementById("lvCalSecondary").onchange = onLiveCalToggle;

      document.getElementById("lvBgApplyBtn").onclick = async () => {
        const bgFile = document.getElementById("lvBgSelect").value;
        if (!bgFile) return;
        selLand = bgFile;
        try {
          const up = await CC.api("update_settings", { primary_wallpaper: bgFile });
          if (!isStillMounted()) return;
          if (up && up.ok) data.settings = up.settings;
          refreshFrame();
          if (isCanvasRunning()) {
            const r = await CC.api("set_live_wallpaper", true, getOpts());
            if (!isStillMounted()) return;
            if (r && r.ok) CC.toast("Фон живых эффектов обновлён", "ok");
            else CC.toast((r && r.error) || "Не удалось обновить", "err");
          } else {
            CC.toast("Фон выбран для режима эффектов", "ok");
          }
        } catch (err) {
          if (isStillMounted()) CC.toast((err && err.message) || "Не удалось обновить фон", "err");
        }
      };

      document.getElementById("lvStartBtn").onclick = async () => {
        if (busyLive) return;
        busyLive = true;
        const startBtn = document.getElementById("lvStartBtn");
        startBtn.disabled = true;
        const bgFile = document.getElementById("lvBgSelect").value;
        const pOn = document.getElementById("lvCalPrimary").checked;
        const sOn = document.getElementById("lvCalSecondary").checked;
        const patch = {
          calendar_enabled_primary: pOn,
          calendar_enabled_secondary: sOn,
          calendar_enabled: pOn || sOn,
        };
        if (bgFile && bgFile !== data.settings.primary_wallpaper) {
          selLand = bgFile;
          patch.primary_wallpaper = bgFile;
        }
        try {
          const up = await CC.api("update_settings", patch);
          if (!isStillMounted()) return;
          if (up && up.ok) data.settings = up.settings;

          const opts = getOpts();
          const r = await CC.api("set_live_wallpaper", true, opts);
          if (!isStillMounted()) return;
          if (r && r.ok) {
            syncLocalLiveState("canvas", { target_monitors: opts.target_monitors });
            const refreshed = await CC.api("wp_list").catch(() => null);
            if (refreshed && typeof refreshed === "object") data = refreshed;
            await refreshMoviesState();
            if (!isStillMounted()) return;
            if (data.we_status && data.we_status.running) {
              const weName = data.we_status.name || "Wallpaper Engine";
              CC.toast(`Эффекты запущены, но их перекрывает ${weName} — выключи его сверху`, "err");
            } else {
              CC.toast("Эффекты запущены позади иконок", "ok");
            }
            render();
          } else {
            startBtn.disabled = false;
            CC.toast((r && r.error) || "Не удалось запустить", "err");
          }
        } catch (err) {
          if (isStillMounted()) {
            startBtn.disabled = false;
            CC.toast((err && err.message) || "Не удалось запустить", "err");
          }
        } finally {
          busyLive = false;
        }
      };

      document.getElementById("lvStopBtn").onclick = () => stopLiveAll();
    } else if (tab === "sched") {
      let rules = (data.schedule_rules || []).map((r) => ({ ...r }));
      let autoSwitchEnabled = Boolean(s.auto_switch_enabled);
      let busySched = false;
      const urlByFile = {};
      (data.items || []).forEach((i) => { urlByFile[i.filename] = i.thumb_url || i.url; });

      const lOpts = (cur) => landItems().map((i) => `<option value="${CC.esc(i.filename)}" ${cur === i.filename ? "selected" : ""}>${CC.esc(i.title)}</option>`).join("");
      const pOpts = (cur) => portItems().map((i) => `<option value="${CC.esc(i.filename)}" ${cur === i.filename ? "selected" : ""}>${CC.esc(i.title)}</option>`).join("");

      function nextHourFrom(hhmm) {
        const mins = parseHHMM(hhmm || "09:00");
        const nextMins = (mins + 60) % 1440;
        const nh = Math.floor(nextMins / 60);
        const nm = nextMins % 60;
        return `${String(nh).padStart(2, "0")}:${String(nm).padStart(2, "0")}`;
      }

      function sortRulesInPlace() {
        rules.sort((a, b) => parseHHMM(a.time) - parseHHMM(b.time));
      }

      function statusPillHtml() {
        if (schedDirty) {
          return `<span class="pill pill-warn" id="schStatusPill">Есть несохранённые изменения</span>`;
        }
        if (schedStatusText) {
          const cls = schedStatusKind === "ok" ? "pill-ok" : "pill-accent";
          return `<span class="pill ${cls}" id="schStatusPill">${CC.esc(schedStatusText)}</span>`;
        }
        return `<span class="pill" id="schStatusPill" style="display:none"></span>`;
      }

      function markDirty() {
        schedDirty = true;
        const pill = document.getElementById("schStatusPill");
        if (pill) {
          pill.style.display = "inline-flex";
          pill.className = "pill pill-warn";
          pill.textContent = "Есть несохранённые изменения";
        }
      }

      function drawSched() {
        sortRulesInPlace();
        const ar = data.active_rule;
        const nr = data.next_rule;
        body.innerHTML = `
          <div class="card">
            <div class="row-between" style="gap:10px">
              <label class="toggle">
                <input type="checkbox" id="schOn" ${autoSwitchEnabled ? "checked" : ""} />
                <span class="toggle-track"></span>
                <span><b>Авто-смена обоев по времени (каждый день по кругу)</b></span>
              </label>
              <div class="row" style="gap:7px">
                ${statusPillHtml()}
                <button type="button" class="btn btn-sm" id="schApplyNow" ${rules.length ? "" : "disabled"} title="${rules.length ? "Сохранить и сразу применить текущее правило" : "Сначала добавь хотя бы одно время"}">${ico("bolt")}Применить сейчас</button>
                <button type="button" class="btn btn-primary btn-sm" id="schSave">${ico("save")}Сохранить</button>
              </div>
            </div>

            <div class="row mt-12">
              <span class="pill pill-ok">Сейчас: ${ar ? `${CC.esc(ar.time)} · ${CC.esc(ar.label)}` : "не задано"}</span>
              <span class="pill pill-accent">Следующая смена: ${nr ? `${CC.esc(nr.time)} · ${CC.esc(nr.label)}` : "—"}</span>
              <span class="card-muted">Например: 10:00 → обои #1, 11:00 → обои #2, и так по кругу.</span>
            </div>

            <div class="stack mt-16" id="schRows" style="overflow-x:auto">
              ${rules.length ? rules.map((r, idx) => {
                const lUrl = urlByFile[r.primary] || "";
                const pUrl = urlByFile[r.secondary] || "";
                const lPix = String(r.primary || "").toLowerCase().startsWith("pixel_");
                const pPix = String(r.secondary || "").toLowerCase().startsWith("pixel_");
                return `
                  <div class="card" style="padding:12px;background:#050507;min-width:720px;display:grid;grid-template-columns:36px 104px 144px minmax(180px,1fr) minmax(180px,1fr) 34px;gap:10px;align-items:center">
                    <div style="font-weight:700;color:var(--muted);text-align:center;font-variant-numeric:tabular-nums">#${idx + 1}</div>
                    <div>
                      <label class="field-label">Время</label>
                      <input class="input" type="time" data-idx="${idx}" data-f="time" value="${CC.esc(r.time)}" />
                    </div>
                    <div>
                      <label class="field-label">Подпись</label>
                      <input class="input" type="text" data-idx="${idx}" data-f="label" value="${CC.esc(r.label || "")}" placeholder="Подъём" />
                    </div>
                    <div>
                      <label class="field-label">Основной монитор (2K)</label>
                      <div class="row" style="flex-wrap:nowrap;gap:8px">
                        ${lUrl ? `<img class="${lPix ? "wp-pixel-thumb" : ""}" src="${CC.esc(lUrl)}" alt="" style="width:52px;height:30px;object-fit:cover;border-radius:6px;border:1px solid var(--border);flex-shrink:0;background:#000" />` : `<div style="width:52px;height:30px;border-radius:6px;border:1px solid var(--border);flex-shrink:0;background:#000"></div>`}
                        <select class="select" data-idx="${idx}" data-f="primary" style="flex:1;min-width:0">${lOpts(r.primary)}</select>
                      </div>
                    </div>
                    <div>
                      <label class="field-label">Второй монитор (9:16)</label>
                      <div class="row" style="flex-wrap:nowrap;gap:8px">
                        ${pUrl ? `<img class="${pPix ? "wp-pixel-thumb" : ""}" src="${CC.esc(pUrl)}" alt="" style="width:24px;height:34px;object-fit:cover;border-radius:5px;border:1px solid var(--border);flex-shrink:0;background:#000" />` : `<div style="width:24px;height:34px;border-radius:5px;border:1px solid var(--border);flex-shrink:0;background:#000"></div>`}
                        <select class="select" data-idx="${idx}" data-f="secondary" style="flex:1;min-width:0">${pOpts(r.secondary)}</select>
                      </div>
                    </div>
                    <button type="button" class="btn btn-danger btn-sm" style="padding:6px 0;margin-top:16px" data-rdel="${idx}" title="Удалить правило">${ico("close", "cc-ico-only")}</button>
                  </div>`;
              }).join("") : `<div class="card-muted" style="padding:10px 2px">Пока нет ни одного правила — добавь первое время кнопкой ниже.</div>`}
            </div>

            <div class="row mt-16">
              <button type="button" class="btn btn-primary btn-sm" id="schAddBtn">${ico("plus")}Добавить время (+1 час)</button>
              <button type="button" class="btn btn-sm" id="schDemoHourly">Быстро: с 10:00 каждый час (5 шт.)</button>
            </div>
          </div>
        `;

        document.getElementById("schOn").onchange = (e) => {
          autoSwitchEnabled = e.target.checked;
          markDirty();
        };

        body.querySelectorAll("[data-idx]").forEach((el) => {
          const i = parseInt(el.dataset.idx, 10);
          const f = el.dataset.f;
          if (f === "label") {
            el.oninput = () => {
              rules[i][f] = el.value;
              markDirty();
            };
          } else {
            el.onchange = () => {
              if (f === "time") {
                const v = String(el.value || "").trim();
                rules[i][f] = /^\d{2}:\d{2}$/.test(v) ? v : (rules[i][f] || "10:00");
              } else {
                rules[i][f] = el.value;
              }
              markDirty();
              drawSched();
            };
          }
        });

        body.querySelectorAll("[data-rdel]").forEach((b) => {
          b.onclick = () => {
            const idx = parseInt(b.dataset.rdel, 10);
            const removed = rules[idx];
            rules.splice(idx, 1);
            markDirty();
            drawSched();
            CC.toast(`Правило ${removed?.time || ""} удалено — нажми «Сохранить»`);
          };
        });

        document.getElementById("schAddBtn").onclick = () => {
          const last = rules[rules.length - 1];
          const t = last ? nextHourFrom(last.time) : "10:00";
          const lands = landItems();
          const ports = portItems();
          const nextL = lands[rules.length % Math.max(1, lands.length)]?.filename || "";
          const nextP = ports[rules.length % Math.max(1, ports.length)]?.filename || "";
          rules.push({
            id: "r_" + Date.now() + "_" + rules.length,
            time: t,
            label: `Обои #${rules.length + 1}`,
            primary: nextL,
            secondary: nextP,
          });
          markDirty();
          drawSched();
        };

        document.getElementById("schDemoHourly").onclick = () => {
          const lands = landItems();
          const ports = portItems();
          rules = [0, 1, 2, 3, 4].map((k) => ({
            id: "hr_" + k,
            time: `${String(10 + k).padStart(2, "0")}:00`,
            label: `Обои #${k + 1}`,
            primary: lands[k % Math.max(1, lands.length)]?.filename || "",
            secondary: ports[k % Math.max(1, ports.length)]?.filename || "",
          }));
          markDirty();
          drawSched();
          CC.toast("Заполнено: 10:00 → 14:00 каждый час. Жми «Сохранить»");
        };

        document.getElementById("schSave").onclick = async () => {
          if (busySched) return;
          busySched = true;
          const saveBtn = document.getElementById("schSave");
          saveBtn.disabled = true;
          saveBtn.textContent = "Сохраняю…";
          sortRulesInPlace();
          autoSwitchEnabled = document.getElementById("schOn").checked;
          try {
            const r = await CC.api("wp_save_schedule", autoSwitchEnabled, rules);
            if (!isStillMounted()) return;
            if (r && r.ok) {
              data.settings = r.settings;
              data.schedule_rules = r.schedule_rules;
              rules = (r.schedule_rules || []).map((x) => ({ ...x }));
              data.active_rule = r.active_rule;
              data.next_rule = r.next_rule;
              s.auto_switch_enabled = autoSwitchEnabled;
              schedDirty = false;
              schedStatusKind = "ok";
              schedStatusText = `Сохранено в ${fmtNowTime()} · ${rules.length} шт.`;
              CC.toast(`Расписание сохранено (${rules.length} шт.)`, "ok");
              drawSched();
            } else {
              saveBtn.disabled = false;
              saveBtn.innerHTML = `${ico("save")}Сохранить`;
              CC.toast((r && r.error) || "Ошибка сохранения", "err");
            }
          } catch (err) {
            if (isStillMounted()) {
              saveBtn.disabled = false;
              saveBtn.innerHTML = `${ico("save")}Сохранить`;
              CC.toast((err && err.message) || "Ошибка сохранения", "err");
            }
          } finally {
            busySched = false;
          }
        };

        document.getElementById("schApplyNow").onclick = async () => {
          if (busySched) return;
          if (!rules.length) {
            CC.toast("Сначала добавь хотя бы одно время в расписание", "err");
            return;
          }
          busySched = true;
          const applyBtn = document.getElementById("schApplyNow");
          applyBtn.disabled = true;
          applyBtn.textContent = "Применяю…";
          sortRulesInPlace();
          autoSwitchEnabled = document.getElementById("schOn").checked;
          try {
            const saved = await CC.api("wp_save_schedule", autoSwitchEnabled, rules);
            if (!isStillMounted()) return;
            if (saved && saved.ok) {
              data.settings = saved.settings;
              data.schedule_rules = saved.schedule_rules;
              rules = (saved.schedule_rules || []).map((x) => ({ ...x }));
              s.auto_switch_enabled = autoSwitchEnabled;
              schedDirty = false;
            }
            const r = await CC.api("wp_apply_schedule");
            if (!isStillMounted()) return;
            if (r && r.ok) {
              data.active_rule = r.rule;
              data.next_rule = r.next_rule;
              if (r.rule?.primary) data.settings.primary_wallpaper = r.rule.primary;
              if (r.rule?.secondary) data.settings.secondary_wallpaper = r.rule.secondary;
              schedStatusKind = "ok";
              schedStatusText = `Применено в ${fmtNowTime()} · ${r.period || ""}`;
              if (r.we_running || (data.we_status && data.we_status.running)) {
                const weName = (data.we_status && data.we_status.name) || "Wallpaper Engine";
                CC.toast(`Применено (${r.period}), но перекрывает ${weName} — выключи его сверху`, "err");
              } else {
                CC.toast(`Расписание сохранено и применено: ${r.period}`, "ok");
              }
              drawSched();
            } else {
              applyBtn.disabled = false;
              applyBtn.innerHTML = `${ico("bolt")}Применить сейчас`;
              CC.toast((r && r.error) || "Не удалось применить расписание", "err");
            }
          } catch (err) {
            if (isStillMounted()) {
              applyBtn.disabled = false;
              applyBtn.innerHTML = `${ico("bolt")}Применить сейчас`;
              CC.toast((err && err.message) || "Не удалось применить расписание", "err");
            }
          } finally {
            busySched = false;
          }
        };
      }

      drawSched();
    }

    finishRender();
  }

  await render();
};
