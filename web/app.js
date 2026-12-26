// Command Center — Main Router, State, Theme Switcher, Live Clock w/ Seconds, Home Dashboard & Settings
window.CC = Object.assign(window.CC || {}, {
  state: null,
  page: "home",
  timers: { monitor: null, clock: null },
  activeTimer: (window.CC && window.CC.activeTimer)
    ? window.CC.activeTimer
    : { remaining: 0, total: 0, running: false, interval: null, label: "Фокус", done: false },
  modules: (window.CC && window.CC.modules) ? window.CC.modules : {},
  _navSeq: 0,
  _booted: false,
  _globalErrInstalled: false,
  _lastGlobalErrAt: 0,
  _liveCfgTimer: null,
  _pendingLivePatch: {},
  _liveFallbackWarned: false,

  icon(name, extraCls = "") {
    try {
      return window.CC_ICONS && typeof window.CC_ICONS.svg === "function"
        ? window.CC_ICONS.svg(name, extraCls)
        : "";
    } catch {
      return "";
    }
  },

  errText(err) {
    if (!err) return "Неизвестная ошибка";
    if (typeof err === "string") return err;
    if (err.message) return String(err.message);
    return String(err);
  },

  async api(method, ...args) {
    if (!window.pywebview || !window.pywebview.api) {
      throw new Error("Связь с программой ещё не готова");
    }
    const fn = window.pywebview.api[method];
    if (typeof fn !== "function") {
      throw new Error(`Команда «${method}» сейчас недоступна`);
    }
    return await fn(...args);
  },

  esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  },

  toast(msg, kind = "info") {
    const wrap = document.getElementById("toastWrap");
    if (!wrap) return;
    const MAX_TOASTS = 4;
    while (wrap.children.length >= MAX_TOASTS) {
      wrap.firstElementChild.remove();
    }
    const safeKind = kind === "ok" || kind === "err" || kind === "warn" ? kind : "info";
    const el = document.createElement("div");
    el.className = `toast ${safeKind}`;
    el.setAttribute("role", safeKind === "err" ? "alert" : "status");
    el.textContent = String(msg ?? "");
    wrap.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transition = "opacity 0.2s ease";
      setTimeout(() => el.remove(), 220);
    }, safeKind === "err" ? 4200 : 3200);
  },

  applyTheme(theme) {
    const allowed = new Set(["oled", "crimson", "indigo", "arctic"]);
    const t = allowed.has(theme) ? theme : "oled";
    document.documentElement.setAttribute("data-theme", t);
    document.querySelectorAll(".theme-chip").forEach((c) => {
      const active = c.dataset.t === t;
      c.classList.toggle("active", active);
      c.setAttribute("aria-pressed", String(active));
    });
    document.querySelectorAll("[data-settings-theme]").forEach((btn) => {
      const active = btn.dataset.settingsTheme === t;
      btn.classList.toggle("btn-primary", active);
      btn.setAttribute("aria-pressed", String(active));
    });
  },

  clearTimers() {
    if (this.timers.monitor) {
      clearInterval(this.timers.monitor);
      this.timers.monitor = null;
    }
    if (this.timers.clock) {
      clearInterval(this.timers.clock);
      this.timers.clock = null;
    }
    if (this._liveCfgTimer) {
      clearTimeout(this._liveCfgTimer);
      this._liveCfgTimer = null;
    }
    this._pendingLivePatch = {};
  },

  _installGlobalErrorHandlers() {
    if (this._globalErrInstalled) return;
    this._globalErrInstalled = true;
    window.addEventListener("unhandledrejection", (event) => {
      const msg = this.errText(event && event.reason);
      if (!msg || /abort|cancel/i.test(msg)) return;
      const now = Date.now();
      if (now - this._lastGlobalErrAt < 2500) return;
      this._lastGlobalErrAt = now;
      this.toast(`Не вышло выполнить действие: ${msg}`, "err");
    });
    window.addEventListener("beforeunload", () => {
      this.clearTimers();
    });
  },

  async navigate(page) {
    this.clearTimers();
    this._navSeq = (this._navSeq || 0) + 1;
    const seq = this._navSeq;
    this.page = page;
    document.querySelectorAll(".nav-btn").forEach((b) => {
      const active = b.dataset.page === page;
      b.classList.toggle("active", active);
      if (active) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    });
    const host = document.getElementById("pageHost");
    if (!host) return;
    try {
      if (page === "home") await this.renderHome(host, seq);
      else if (page === "settings") await this.renderSettings(host, seq);
      else if (this.modules && typeof this.modules[page] === "function") {
        await this.modules[page](host);
      } else {
        throw new Error(`Раздел «${page}» не загрузился`);
      }
      if (this.page === page && this._navSeq === seq && (page === "home" || page === "wallpapers")) {
        window.CC_FESTIVE?.injectStaticSnow?.();
      }
    } catch (err) {
      if (this.page !== page || this._navSeq !== seq) return;
      const msg = this.errText(err);
      host.innerHTML = `<div class="card"><div class="card-title" style="color:var(--danger)">Не удалось открыть раздел «${this.esc(page)}»</div><div class="card-muted">${this.esc(msg)}</div></div>`;
      this.toast(`Ошибка: ${msg}`, "err");
    }
  },

  syncSnowState(enabled, withBrush = false) {
    const on = Boolean(enabled);
    const festive = window.CC_FESTIVE;
    if (withBrush && festive && typeof festive.brushSnow === "function") {
      festive.brushSnow(on);
      if (on && typeof festive.injectStaticSnow === "function") {
        festive.injectStaticSnow();
      }
      return;
    }
    if (festive && typeof festive.setSnowEnabled === "function") {
      festive.setSnowEnabled(on);
    } else {
      document.documentElement.dataset.snow = on ? "on" : "off";
    }
    if (on && festive && typeof festive.injectStaticSnow === "function") {
      festive.injectStaticSnow();
    }
  },

  _fmtMmSs(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  },

  _isTimerVisible() {
    const t = this.activeTimer;
    if (!t) return false;
    const total = Number(t.total) || 0;
    const rem = Number(t.remaining) || 0;
    return Boolean(t.running || t.done || (total > 0 && rem > 0 && rem < total));
  },

  _liveModeLabel(w) {
    if (!w.live_running) return "Статика";
    if (w.live_mode === "pixel") {
      return w.live_scene_title ? `Пиксель: ${w.live_scene_title}` : "Пиксель-сцена";
    }
    if (w.live_mode === "hibit") {
      return "Hi-Bit Ночь (2×)";
    }
    if (w.live_mode === "movie") {
      return w.live_chapter_title ? `Фильм 30м · ${w.live_chapter_title}` : "Фильм 30 мин";
    }
    if (w.live_mode === "canvas") return "Живые эффекты";
    return "Живые";
  },

  _resolveMovieChapter(movies, startSec) {
    const chapters = movies && Array.isArray(movies.chapters_land) ? movies.chapters_land : [];
    const sec = Math.max(0, Number(startSec) || 0);
    let chosen = chapters[0] || null;
    for (const ch of chapters) {
      if (Number(ch.sec || 0) <= sec) chosen = ch;
    }
    return chosen ? String(chosen.title || chosen.time || "") : this._fmtMmSs(sec);
  },

  async loadHomeWpSummary() {
    const curSettings = this.state && this.state.settings ? this.state.settings : null;
    const curLive = (curSettings && curSettings.live_wallpaper) || {};
    const fallbackSnow = curSettings
      ? curSettings.app_snow_enabled !== false
      : document.documentElement.dataset.snow !== "off";
    const fallbackLegacy = curSettings ? curSettings.calendar_enabled !== false : true;
    const fallbackCalP = curSettings && typeof curSettings.calendar_enabled_primary === "boolean"
      ? curSettings.calendar_enabled_primary : fallbackLegacy;
    const fallbackCalS = curSettings && typeof curSettings.calendar_enabled_secondary === "boolean"
      ? curSettings.calendar_enabled_secondary : fallbackLegacy;

    const [sumRes, moviesRes, scenesRes] = await Promise.all([
      this.api("wp_home_summary").catch(() => null),
      this.api("wp_movies_info").catch(() => null),
      this.api("wp_scenes_list").catch(() => []),
    ]);
    const movies = moviesRes && typeof moviesRes === "object" ? moviesRes : null;
    const scenes = Array.isArray(scenesRes) ? scenesRes : [];

    const enrichLive = (base) => {
      const mode = String((movies && movies.active_mode) || curLive.mode || "movie");
      const sceneId = String((movies && movies.active_pixel_scene) || curLive.pixel_scene || "");
      const startSec = Number(movies ? movies.active_start_sec : curLive.start_sec) || 0;
      const activeScene = scenes.find((sc) => sc && (sc.active || sc.id === sceneId)) || null;
      const sceneTitle = activeScene ? String(activeScene.title || activeScene.id) : sceneId;
      const chapterTitle = this._resolveMovieChapter(movies, startSec);
      const readyScenes = scenes.filter((sc) => sc && sc.ready).length;
      const totalScenes = scenes.length;
      return Object.assign({}, base, {
        live_mode: mode,
        live_pixel_scene: sceneId,
        live_scene_title: sceneTitle,
        live_start_sec: startSec,
        live_chapter_title: chapterTitle,
        ready_scenes: readyScenes,
        total_scenes: totalScenes,
        movie_ready: Boolean(movies && (movies.main_exists || movies.vert_exists)),
      });
    };

    if (sumRes && typeof sumRes === "object") {
      const sumLiveCfg = sumRes.live_config && typeof sumRes.live_config === "object"
        ? sumRes.live_config
        : (sumRes.live_wallpaper && typeof sumRes.live_wallpaper === "object" ? sumRes.live_wallpaper : null);
      if (sumLiveCfg && this.state && this.state.settings) {
        this.state.settings.live_wallpaper = Object.assign({}, this.state.settings.live_wallpaper, sumLiveCfg);
      }
      return enrichLive({
        ok: true,
        primary_wallpaper: sumRes.primary_wallpaper || "",
        secondary_wallpaper: sumRes.secondary_wallpaper || "",
        primary_title: sumRes.primary_title || "Не выбраны",
        secondary_title: sumRes.secondary_title || "Не выбраны",
        primary_thumb_url: sumRes.primary_thumb_url || "",
        secondary_thumb_url: sumRes.secondary_thumb_url || "",
        calendar_enabled_primary: typeof sumRes.calendar_enabled_primary === "boolean" ? sumRes.calendar_enabled_primary : fallbackCalP,
        calendar_enabled_secondary: typeof sumRes.calendar_enabled_secondary === "boolean" ? sumRes.calendar_enabled_secondary : fallbackCalS,
        calendar_compact: Boolean(sumRes.calendar_compact),
        live_running: Boolean(sumRes.live_running || (movies && movies.live_running)),
        we_running: Boolean(sumRes.we_running || (movies && movies.we_running)),
        total_land: Number(sumRes.total_land || 0),
        total_port: Number(sumRes.total_port || 0),
        snow_enabled: fallbackSnow,
      });
    }

    // Fallback if wp_home_summary is unavailable
    try {
      const [list, liveRun] = await Promise.all([
        this.api("wp_list").catch(() => null),
        this.api("is_live_wallpaper_running").catch(() => false),
      ]);
      const s = (list && list.settings) || curSettings || {};
      if (list && list.settings && this.state) this.state.settings = s;
      const items = list && Array.isArray(list.items) ? list.items : [];
      const byName = Object.fromEntries(items.map((it) => [it.filename, it]));
      const pName = s.primary_wallpaper || "";
      const sName = s.secondary_wallpaper || "";
      const pItem = byName[pName] || null;
      const sItem = byName[sName] || null;
      const legacy = s.calendar_enabled !== false;
      return enrichLive({
        ok: Boolean(list),
        primary_wallpaper: pName,
        secondary_wallpaper: sName,
        primary_title: pItem ? (pItem.title || pName) : (pName || "Не выбраны"),
        secondary_title: sItem ? (sItem.title || sName) : (sName || "Не выбраны"),
        primary_thumb_url: pItem ? (pItem.thumb_url || pItem.url || "") : "",
        secondary_thumb_url: sItem ? (sItem.thumb_url || sItem.url || "") : "",
        calendar_enabled_primary: typeof s.calendar_enabled_primary === "boolean" ? s.calendar_enabled_primary : legacy,
        calendar_enabled_secondary: typeof s.calendar_enabled_secondary === "boolean" ? s.calendar_enabled_secondary : legacy,
        calendar_compact: Boolean(s.calendar_compact),
        live_running: Boolean(liveRun || (movies && movies.live_running)),
        we_running: Boolean((list && list.we_status && list.we_status.running) || (movies && movies.we_running)),
        total_land: items.filter((i) => i.orientation === "landscape").length,
        total_port: items.filter((i) => i.orientation === "portrait").length,
        snow_enabled: s.app_snow_enabled !== false,
      });
    } catch {
      return enrichLive({
        ok: false,
        primary_wallpaper: "",
        secondary_wallpaper: "",
        primary_title: "Недоступно",
        secondary_title: "Недоступно",
        primary_thumb_url: "",
        secondary_thumb_url: "",
        calendar_enabled_primary: fallbackCalP,
        calendar_enabled_secondary: fallbackCalS,
        calendar_compact: false,
        live_running: Boolean(movies && movies.live_running),
        we_running: Boolean(movies && movies.we_running),
        total_land: 0,
        total_port: 0,
        snow_enabled: fallbackSnow,
      });
    }
  },

  clockParts() {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const ss = String(now.getSeconds()).padStart(2, "0");
    const dateStr = now.toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    return { hhmm: `${hh}:${mm}`, ss, dateStr };
  },

  nyCountdownText() {
    const now = new Date();
    if (now.getMonth() === 11) {
      const target = new Date(now.getFullYear() + 1, 0, 1, 0, 0, 0);
      const diff = Math.max(0, target - now);
      const d = Math.floor(diff / 86400000);
      const h = Math.floor((diff % 86400000) / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      return {
        big: `${d} дн. ${String(h).padStart(2, "0")} ч. ${String(m).padStart(2, "0")} м. ${String(s).padStart(2, "0")} с.`,
        small: `До Нового ${now.getFullYear() + 1} года`,
        icon: "pine",
      };
    }
    return { big: `С Новым ${now.getFullYear()}!`, small: "Пусть год будет имбой", icon: "sparkles" };
  },

  _vaultStats(vaultInfo) {
    const counts = (vaultInfo && vaultInfo.counts) || {};
    const cards = vaultInfo && vaultInfo.kanban && Array.isArray(vaultInfo.kanban.cards)
      ? vaultInfo.kanban.cards
      : [];
    const ideas = cards.filter((c) => c && c.column === "ideas").length;
    const active = cards.filter((c) => c && c.column === "doing").length;
    return {
      inbox: Number(counts.inbox || 0),
      notes: Number(counts.notes || 0),
      kanban: Number(counts.kanban || cards.length || 0),
      ideas,
      active,
    };
  },

  _gpuTempMeta(temp, alertTemp) {
    if (temp == null || Number.isNaN(Number(temp))) {
      return { text: "Нет данных", cls: "", warn: false };
    }
    const t = Number(temp);
    const thr = Number(alertTemp) || 80;
    if (t >= thr) return { text: "Горячо", cls: "pill-danger", warn: true };
    if (t >= Math.max(60, thr - 8)) return { text: "Тёплая", cls: "pill-warn", warn: false };
    return { text: "Норма", cls: "pill-ok", warn: false };
  },

  _liveConfigDefaults() {
    return {
      meteor_interval_sec: 9.5,
      snow_intensity: 1.0,
      target_fps: 24,
      show_clock: true,
      show_calendar: true,
      pause_fullscreen: true,
      preset: "chill",
    };
  },

  _getLiveConfig() {
    const def = this._liveConfigDefaults();
    const raw = (this.state && this.state.settings && this.state.settings.live_wallpaper) || {};
    const numOr = (v, fb, min, max) => {
      const n = Number(v);
      if (v == null || v === "" || !Number.isFinite(n)) return fb;
      return Math.max(min, Math.min(max, n));
    };
    const boolOr = (v, fb) => (typeof v === "boolean" ? v : fb);
    return {
      meteor_interval_sec: numOr(raw.meteor_interval_sec, def.meteor_interval_sec, 3, 40),
      snow_intensity: numOr(raw.snow_intensity, def.snow_intensity, 0, 1.5),
      target_fps: Math.round(numOr(raw.target_fps, def.target_fps, 15, 60)),
      show_clock: boolOr(raw.show_clock, def.show_clock),
      show_calendar: boolOr(raw.show_calendar, def.show_calendar),
      pause_fullscreen: boolOr(raw.pause_fullscreen, def.pause_fullscreen),
      preset: typeof raw.preset === "string" && raw.preset ? raw.preset : def.preset,
    };
  },

  _mergeLiveConfigState(patch) {
    if (!patch || typeof patch !== "object") return;
    if (!this.state) this.state = { settings: {} };
    if (!this.state.settings) this.state.settings = {};
    this.state.settings.live_wallpaper = Object.assign(
      {},
      this._liveConfigDefaults(),
      this.state.settings.live_wallpaper || {},
      patch
    );
  },

  _fmtMeteorBadge(sec) {
    const n = Number(sec);
    if (!Number.isFinite(n)) return "~9.5 с";
    return `~${n.toFixed(1).replace(/\.0$/, "")} с`;
  },

  _fmtSnowBadge(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return "100%";
    const pct = Math.round(n * 100);
    return pct <= 0 ? "0% · Выкл" : `${pct}%`;
  },

  _fmtFpsBadge(fps) {
    const n = Math.round(Number(fps) || 24);
    if (n <= 20) return `${n} FPS · Эко`;
    if (n <= 30) return `${n} FPS · Тихо`;
    if (n <= 45) return `${n} FPS · Плавно`;
    return `${n} FPS · Макс`;
  },

  _fmtUptimeHuman(latest) {
    const l = latest && typeof latest === "object" ? latest : {};
    if (typeof l.uptime_human === "string" && l.uptime_human.trim()) {
      return l.uptime_human.trim();
    }
    const hRaw = Number(l.uptime_h);
    if (!Number.isFinite(hRaw) || hRaw <= 0) return "—";
    const totalMin = Math.round(hRaw * 60);
    if (totalMin < 60) return `${totalMin} мин`;
    const days = Math.floor(totalMin / 1440);
    const hrs = Math.floor((totalMin % 1440) / 60);
    const mins = totalMin % 60;
    if (days > 0) return `${days} д ${hrs} ч`;
    return mins > 0 ? `${hrs} ч ${mins} м` : `${hrs} ч`;
  },

  _computeHealthView(latest, gpuAlert) {
    const l = latest && typeof latest === "object" ? latest : {};
    const rawH = l.health;
    const toneToPill = (tone, score) => {
      const t = String(tone || "").toLowerCase();
      if (/(danger|hot|crit|bad|err)/.test(t)) return "pill-danger";
      if (/(warn|warm|busy|load|mid|fair|elevated)/.test(t)) return "pill-warn";
      if (/(ok|good|great|excel|cool|calm)/.test(t)) return "pill-ok";
      if (score != null && Number.isFinite(Number(score))) {
        const sc = Number(score);
        if (sc >= 80) return "pill-ok";
        if (sc >= 55) return "pill-warn";
        return "pill-danger";
      }
      return "";
    };

    if (rawH && typeof rawH === "object") {
      const scoreRaw = rawH.score != null ? Number(rawH.score) : null;
      const score = scoreRaw != null && Number.isFinite(scoreRaw)
        ? Math.max(0, Math.min(100, Math.round(scoreRaw)))
        : null;
      const label = String(rawH.label || rawH.status || rawH.text || "Норма");
      const cls = toneToPill(rawH.level || rawH.tone || rawH.state || rawH.status_key, score);
      const note = rawH.reason || rawH.note || "";
      return { score, label, cls, note: String(note || "") };
    }

    if (typeof rawH === "string" && rawH.trim()) {
      const lbl = rawH.trim();
      const cls = /горяч|перегрев|крит/i.test(lbl)
        ? "pill-danger"
        : (/нагруз|тёпл|тепл|шум/i.test(lbl) ? "pill-warn" : "pill-ok");
      return { score: null, label: lbl, cls, note: "" };
    }

    // Honest derived fallback for older backend without latest.health
    const g = l.gpu || {};
    const gTemp = g.temp != null ? Number(g.temp) : null;
    const gLoad = Number(g.load) || 0;
    const cpuLoad = Number(l.cpu_load) || 0;
    const ramPct = Number(l.ram_pct) || 0;
    const thr = Number(gpuAlert) || 80;
    let score = 100;
    if (gTemp != null && Number.isFinite(gTemp)) {
      if (gTemp >= thr) score -= 35;
      else if (gTemp >= thr - 10) score -= 18;
      else if (gTemp >= 60) score -= 8;
    }
    if (cpuLoad >= 85) score -= 22;
    else if (cpuLoad >= 60) score -= 10;
    if (gLoad >= 90) score -= 15;
    else if (gLoad >= 65) score -= 6;
    if (ramPct >= 90) score -= 22;
    else if (ramPct >= 75) score -= 10;
    score = Math.max(0, Math.min(100, Math.round(score)));
    const label = (gTemp != null && gTemp >= thr)
      ? "Горячо"
      : (score < 60 ? "Высокая нагрузка" : (score < 82 ? "Рабочая нагрузка" : "Отлично"));
    const cls = toneToPill("", score);
    return { score, label, cls, note: "Оценка по текущей нагрузке и температуре GPU" };
  },

  _buildPeakTilesHtml(peaksRaw) {
    const p = peaksRaw && typeof peaksRaw === "object" ? peaksRaw : {};
    const fmtVal = (raw, unit, dec = 0) => {
      const n = Number(raw);
      if (raw == null || !Number.isFinite(n) || n <= 0) return "—";
      const s = dec > 0 ? n.toFixed(dec).replace(/\.0+$/, "") : String(Math.round(n));
      return `${s}${unit}`;
    };
    const fmtAt = (raw) => {
      const s = typeof raw === "string" ? raw.trim() : "";
      return s || "—";
    };
    const tiles = [
      { lbl: "Пик GPU", val: fmtVal(p.gpu_temp_max, "°C", 0), time: fmtAt(p.gpu_temp_max_at), ico: "thermometer" },
      { lbl: "Пик CPU", val: fmtVal(p.cpu_load_max, "%", 1), time: fmtAt(p.cpu_load_max_at), ico: "cpu" },
      { lbl: "Пик ОЗУ", val: fmtVal(p.ram_pct_max, "%", 1), time: fmtAt(p.ram_pct_max_at), ico: "memory" },
      { lbl: "Пик VRAM", val: fmtVal(p.vram_used_max_mb, " МБ", 0), time: fmtAt(p.vram_used_max_at), ico: "layers" },
      { lbl: "Пик GPU-загр.", val: fmtVal(p.gpu_load_max, "%", 0), time: fmtAt(p.gpu_load_max_at), ico: "flame" },
      { lbl: "Пик питания", val: fmtVal(p.power_w_max, " Вт", 1), time: fmtAt(p.power_w_max_at), ico: "bolt" },
    ];
    return tiles.map((t) => `
      <div class="home-peak-tile">
        <div class="home-peak-lbl">${this.icon(t.ico, "cc-ico-inline")}${this.esc(t.lbl)}</div>
        <div class="home-peak-val">${this.esc(t.val)}</div>
        <div class="home-peak-time">${this.esc(t.time)}</div>
      </div>
    `).join("");
  },

  _buildMetaStripHtml(latest) {
    const l = latest && typeof latest === "object" ? latest : {};
    const g = l.gpu && typeof l.gpu === "object" ? l.gpu : null;
    const gOk = Boolean(g && g.available !== false);
    const fanText = gOk && g.fan != null && Number.isFinite(Number(g.fan)) ? `${Math.round(Number(g.fan))}%` : "—";
    const pwrNum = gOk && g.power_w != null ? Number(g.power_w) : NaN;
    const pwrText = Number.isFinite(pwrNum) && pwrNum >= 0
      ? `${pwrNum.toFixed(1).replace(/\.0$/, "")} Вт`
      : "—";
    const coreClk = gOk
      ? Number(g.clock_mhz ?? g.core_clock_mhz ?? g.graphics_clock_mhz ?? g.clock_gpu_mhz ?? NaN)
      : NaN;
    const memClk = gOk
      ? Number(g.clock_mem_mhz ?? g.mem_clock_mhz ?? g.memory_clock_mhz ?? NaN)
      : NaN;
    const clkParts = [];
    if (Number.isFinite(coreClk) && coreClk > 0) clkParts.push(`${Math.round(coreClk)} МГц`);
    if (Number.isFinite(memClk) && memClk > 0) clkParts.push(`память ${Math.round(memClk)} МГц`);
    const cpuTempRaw = l.cpu_temp ?? l.cpu_temp_c ?? null;
    const cpuTempNum = cpuTempRaw != null && cpuTempRaw !== "" ? Number(cpuTempRaw) : NaN;
    const cpuTempText = Number.isFinite(cpuTempNum) && cpuTempNum > 0
      ? `${Math.round(cpuTempNum)}°C`
      : "—";
    const cpuTempTitle = this.esc(l.cpu_temp_note || "Температура CPU недоступна без прав администратора");

    const chips = [
      `<span class="home-meta-chip" title="Вентилятор GPU">${this.icon("activity", "cc-ico-inline")}Вент. GPU: <b>${this.esc(fanText)}</b></span>`,
      `<span class="home-meta-chip" title="Потребление GPU">${this.icon("bolt", "cc-ico-inline")}Питание: <b>${this.esc(pwrText)}</b></span>`,
    ];
    if (clkParts.length) {
      chips.push(`<span class="home-meta-chip" title="Частоты видеокарты">${this.icon("flame", "cc-ico-inline")}Частота: <b>${this.esc(clkParts.join(" · "))}</b></span>`);
    }
    chips.push(`<span class="home-meta-chip" title="${cpuTempTitle}">${this.icon("thermometer", "cc-ico-inline")}CPU темп.: <b>${this.esc(cpuTempText)}</b></span>`);
    return chips.join("");
  },

  _buildDiskListHtml(disks) {
    const arr = Array.isArray(disks) ? disks : [];
    if (!arr.length) {
      return `<div class="card-muted">Диски: нет данных</div>`;
    }
    return arr.map((d) => {
      const drive = String((d && d.drive) || "?");
      const freeGb = d && d.free_gb != null ? Number(d.free_gb) : null;
      const totalGb = d && d.total_gb != null ? Number(d.total_gb) : null;
      const pct = Math.max(0, Math.min(100, Number((d && d.percent) ?? 0) || 0));
      const freeStr = freeGb != null && Number.isFinite(freeGb) ? `${freeGb.toFixed(1).replace(/\.0$/, "")} ГБ своб.` : "—";
      const totalStr = totalGb != null && Number.isFinite(totalGb) ? ` из ${totalGb.toFixed(0)} ГБ` : "";
      const warn = pct >= 88;
      return `
        <div class="home-disk-row">
          <div class="row-between" style="gap:8px;font-size:11.5px">
            <span style="display:inline-flex;align-items:center;gap:5px;font-weight:600;color:var(--text)">${this.icon("disk", "cc-ico-inline")}${this.esc(drive)}</span>
            <span style="color:var(--muted);font-variant-numeric:tabular-nums">${this.esc(freeStr)}${this.esc(totalStr)} · ${Math.round(pct)}%</span>
          </div>
          <div class="bar ${warn ? "warn" : ""}" style="margin-top:4px"><div style="width:${pct.toFixed(1)}%"></div></div>
        </div>
      `;
    }).join("");
  },

  async _sendLiveConfigPatch(patch, silentOnFallback = false) {
    const cleanPatch = patch && typeof patch === "object" ? patch : {};
    if (!Object.keys(cleanPatch).length) return { ok: true };
    try {
      const r = await this.api("update_live_config", cleanPatch);
      if (r && typeof r === "object") {
        if (r.settings && this.state) {
          this.state.settings = r.settings;
        }
        const cfg = r.live_wallpaper || r.config || (r.settings && r.settings.live_wallpaper);
        if (cfg && typeof cfg === "object") this._mergeLiveConfigState(cfg);
        return r;
      }
      return { ok: true };
    } catch (err) {
      const msg = this.errText(err);
      if (/недоступна|not a function|unknown/i.test(msg)) {
        try {
          const fallbackRes = await this.api("update_settings", { live_wallpaper: cleanPatch });
          if (fallbackRes && fallbackRes.ok && fallbackRes.settings && this.state) {
            this.state.settings = fallbackRes.settings;
          }
          if (!silentOnFallback && !this._liveFallbackWarned) {
            this._liveFallbackWarned = true;
            this.toast("Настройки сохранены (мгновенное применение появится после перезапуска)", "warn");
          }
          return fallbackRes || { ok: false, error: msg };
        } catch (fbErr) {
          return { ok: false, error: this.errText(fbErr) };
        }
      }
      return { ok: false, error: msg };
    }
  },

  async renderHome(host, navSeq) {
    const [snap, vaultInfo, wpInit, notesList] = await Promise.all([
      this.api("monitor_snapshot").catch(() => null),
      this.api("vault_overview").catch(() => null),
      this.loadHomeWpSummary(),
      this.api("notes_list").catch(() => []),
    ]);
    if (this.page !== "home" || (navSeq && this._navSeq !== navSeq)) return;

    let wp = wpInit;
    const l = (snap && snap.latest) || {};
    const peaksInit = (snap && snap.peaks) || {};
    const gpu = l.gpu || null;
    const gpuAlert = Number((this.state && this.state.settings && this.state.settings.gpu_temp_alert) || 80);
    const gMeta = this._gpuTempMeta(gpu ? gpu.temp : null, gpuAlert);
    const gLoad = gpu ? Math.max(0, Math.min(100, Number(gpu.load) || 0)) : 0;
    const gVram = gpu ? Number(gpu.vram_used_mb) || 0 : 0;
    const cpuLoad = Math.max(0, Math.min(100, Number(l.cpu_load) || 0));
    const ramPct = Math.max(0, Math.min(100, Number(l.ram_pct) || 0));
    const vs = this._vaultStats(vaultInfo);
    const latestNote = Array.isArray(notesList) && notesList.length ? notesList[0] : null;
    const ny = this.nyCountdownText();
    const cp = this.clockParts();
    let liveCfg = this._getLiveConfig();
    const healthInit = this._computeHealthView(l, gpuAlert);
    const uptimeInit = this._fmtUptimeHuman(l);
    const presetLabel = (preset, running) => {
      if (!running && preset === "gaming") return { text: "Игровой · Пауза", cls: "pill-warn" };
      if (!running) return { text: "Пауза", cls: "" };
      if (preset === "chill") return { text: "Ночной чилл", cls: "pill-ok" };
      if (preset === "gaming") return { text: "Игровой", cls: "pill-warn" };
      return { text: "Активно", cls: "pill-ok" };
    };
    const presetPillInit = presetLabel(liveCfg.preset, wp.live_running);

    const dotHtml = (on) => `<span class="hc-dot" style="width:6px;height:6px;border-radius:99px;background:currentColor;opacity:${on ? "0.95" : "0.28"};flex-shrink:0"></span>`;
    const hintText = (w) => {
      if (w.we_running) {
        return `<span style="color:var(--warn)">${this.icon("warn", "cc-ico-inline cc-ico-warn")}Запущен Wallpaper Engine — он перекрывает обои Windows. Выключи его в «Обоях».</span>`;
      }
      const pairText = `2K: ${this.esc(w.primary_title || "Не выбраны")} · 9:16: ${this.esc(w.secondary_title || "Не выбраны")}`;
      if (w.live_running) {
        if (w.live_mode === "pixel") {
          return `Сейчас идёт пиксель-сцена «${this.esc(w.live_scene_title || "живые обои")}» · ${pairText}`;
        }
        if (w.live_mode === "hibit") {
          return `Сейчас идут живые Hi-Bit обои (2×) · ${pairText}`;
        }
        if (w.live_mode === "movie") {
          return `Сейчас идёт фильм 30 мин (${this.esc(w.live_chapter_title || "по кругу")}) · ${pairText}`;
        }
        return `Сейчас идут живые эффекты · ${pairText}`;
      }
      const total = w.total_land || w.total_port ? ` · в коллекции ${w.total_land}+${w.total_port}` : "";
      const liveReady = w.total_scenes ? ` · пиксель-сцен: ${w.ready_scenes}/${w.total_scenes}` : "";
      return `${pairText}${total}${liveReady}`;
    };

    const liveBtnInner = (running) => running
      ? `${dotHtml(true)}${this.icon("pause", "cc-ico-inline")}<span>Стоп</span>`
      : `${dotHtml(false)}${this.icon("sparkles", "cc-ico-inline")}<span>Живые</span>`;

    const vitalStyle = "display:block;cursor:pointer;text-align:left;width:100%;font-family:inherit;color:inherit";

    host.innerHTML = `
      <div class="hero">
        <div>
          <div class="hero-clock" id="homeClock">${cp.hhmm}<span class="sec">:${cp.ss}</span></div>
          <div class="hero-date" id="homeDate">${this.esc(cp.dateStr)}</div>
        </div>
        <div class="hero-scene" aria-hidden="true">${window.CC_FESTIVE ? window.CC_FESTIVE.heroSceneSvg() : ""}</div>
        <div class="ny-badge">
          <div class="ny-big" id="nyBig">${this.esc(ny.big)}</div>
          <div class="ny-small">${this.icon(ny.icon, "cc-ico-inline")}${this.esc(ny.small)}</div>
        </div>
      </div>

      <div class="grid-4 mt-16">
        <button type="button" class="card" data-go="monitor" style="${vitalStyle}" title="Открыть Монитор ПК">
          <div class="row-between" style="gap:6px;margin-bottom:4px">
            <span class="card-muted">GPU · ${this.esc((gpu && gpu.name ? gpu.name : "Видеокарта").replace("NVIDIA GeForce ", ""))}</span>
            <span class="pill ${gMeta.cls}" id="hGpuBadge" style="padding:1px 7px;font-size:10px">${this.esc(gMeta.text)}</span>
          </div>
          <div class="stat-val" id="hGpuTemp">${gpu && gpu.temp != null ? `${this.esc(gpu.temp)}°C` : "—"}</div>
          <div class="stat-lbl" id="hGpuMeta">Загрузка ${gLoad}% · ${gVram} МБ</div>
          <div class="bar ${gMeta.warn ? "warn" : ""}" id="hGpuBarWrap"><div id="hGpuBar" style="width:${gLoad}%"></div></div>
        </button>

        <button type="button" class="card" data-go="monitor" style="${vitalStyle}" title="Открыть Монитор ПК">
          <div class="card-muted" style="margin-bottom:4px">CPU · ${Number(l.cpu_cores || 0)} ядер / ${Number(l.cpu_threads || 0)} пот.</div>
          <div class="stat-val" id="hCpu">${cpuLoad}%</div>
          <div class="stat-lbl" id="hCpuMeta">${l.cpu_freq_ghz ? `${this.esc(l.cpu_freq_ghz)} ГГц` : "Нагрузка процессора"}</div>
          <div class="bar"><div id="hCpuBar" style="width:${cpuLoad}%"></div></div>
        </button>

        <button type="button" class="card" data-go="monitor" style="${vitalStyle}" title="Открыть Монитор ПК">
          <div class="card-muted" style="margin-bottom:4px">ОЗУ · Память</div>
          <div class="stat-val" id="hRam">${ramPct}%</div>
          <div class="stat-lbl" id="hRamMeta">${this.esc(l.ram_used_gb ?? 0)} / ${this.esc(l.ram_total_gb ?? 0)} ГБ</div>
          <div class="bar"><div id="hRamBar" style="width:${ramPct}%"></div></div>
        </button>

        <button type="button" class="card" data-go="vault" style="${vitalStyle}" title="Открыть Второй мозг">
          <div class="row-between" style="gap:6px;margin-bottom:4px">
            <span class="card-muted">Второй мозг</span>
            <span class="pill ${vs.inbox > 0 ? "pill-accent" : ""}" id="hVaultInboxPill" style="padding:1px 7px;font-size:10px">${vs.inbox} вх.</span>
          </div>
          <div class="stat-val" id="hVaultCount">${vs.kanban}</div>
          <div class="stat-lbl" id="hVaultMeta">Идей: ${vs.ideas} · В работе: ${vs.active}</div>
          <div class="bar"><div id="hVaultBar" style="width:${Math.min(100, vs.notes * 12 + vs.inbox * 8 + 16)}%"></div></div>
        </button>
      </div>

      <div class="card mt-16 home-wp-strip" id="homeWpCard">
        <div class="home-wp-previews">
          <button type="button" class="home-wp-mini" id="hcMiniLand" data-go="wallpapers" title="Основной (2K): ${this.esc(wp.primary_title)} — открыть «Обои»" style="padding:0;display:grid;place-items:center;font-family:inherit;color:var(--muted)">
            <img id="hcThumbLand" src="${this.esc(wp.primary_thumb_url)}" alt="${this.esc(wp.primary_title)}" style="display:${wp.primary_thumb_url ? "block" : "none"}" />
            <span id="hcThumbLandPh" style="opacity:0.55;display:${wp.primary_thumb_url ? "none" : "grid"}">${this.icon("desktop", "cc-ico-only")}</span>
            <span class="home-wp-mini-label" id="hcLabelLand">2K</span>
          </button>
          <button type="button" class="home-wp-mini is-portrait" id="hcMiniPort" data-go="wallpapers" title="Второй (9:16): ${this.esc(wp.secondary_title)} — открыть «Обои»" style="padding:0;display:grid;place-items:center;font-family:inherit;color:var(--muted)">
            <img id="hcThumbPort" src="${this.esc(wp.secondary_thumb_url)}" alt="${this.esc(wp.secondary_title)}" style="display:${wp.secondary_thumb_url ? "block" : "none"}" />
            <span id="hcThumbPortPh" style="opacity:0.55;display:${wp.secondary_thumb_url ? "none" : "grid"}">${this.icon("phone", "cc-ico-only")}</span>
            <span class="home-wp-mini-label">9:16</span>
          </button>
        </div>

        <div class="home-wp-meta">
          <div class="home-wp-title" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <span>${this.icon("image", "cc-ico-inline")}Активные обои</span>
            <span class="pill ${wp.live_running ? "pill-ok" : ""}" id="hcLivePill">${this.esc(this._liveModeLabel(wp))}</span>
            <span class="pill pill-warn" id="hcWePill" style="display:${wp.we_running ? "inline-flex" : "none"}">${this.icon("warn", "cc-ico-inline cc-ico-warn")}WE активен</span>
          </div>
          <div class="home-wp-sub" id="hcHint">${hintText(wp)}</div>
        </div>

        <div class="home-wp-actions" style="max-width:100%">
          <button type="button" class="btn btn-sm ${wp.live_running ? "btn-ok" : ""}" id="hcLiveBtn" aria-pressed="${wp.live_running}" title="${wp.live_running ? "Остановить живые обои" : "Включить живые обои"}">${liveBtnInner(wp.live_running)}</button>
          <button type="button" class="btn btn-sm" data-go="wallpapers">${this.icon("image", "cc-ico-inline")}<span>К обоям</span></button>
          <button type="button" class="btn btn-sm ${wp.calendar_enabled_primary ? "btn-primary" : ""}" id="hcCalLandBtn" aria-pressed="${wp.calendar_enabled_primary}" title="Календарь на основном экране (2K)">${dotHtml(wp.calendar_enabled_primary)}${this.icon("calendar", "cc-ico-inline")}<span>2K</span></button>
          <button type="button" class="btn btn-sm ${wp.calendar_enabled_secondary ? "btn-primary" : ""}" id="hcCalPortBtn" aria-pressed="${wp.calendar_enabled_secondary}" title="Календарь на втором экране (9:16)">${dotHtml(wp.calendar_enabled_secondary)}${this.icon("calendar", "cc-ico-inline")}<span>9:16</span></button>
          <button type="button" class="btn btn-sm" id="hcRandomBtn" title="Подобрать случайную пару обоев">${this.icon("dice", "cc-ico-inline")}<span>Пара</span></button>
          <button type="button" class="btn btn-sm ${wp.snow_enabled ? "btn-primary" : ""}" id="hcSnowBtn" aria-pressed="${wp.snow_enabled}" title="${wp.snow_enabled ? "Смести снег" : "Вернуть снег"}">${dotHtml(wp.snow_enabled)}${this.icon(wp.snow_enabled ? "snow" : "brush", "cc-ico-inline")}<span id="hcSnowLabel">${wp.snow_enabled ? "Снег" : "Снег выкл."}</span></button>
        </div>
      </div>

      <div class="card mt-16" id="homeTimerCard" style="display:${this._isTimerVisible() ? "block" : "none"}">
        <div class="row-between" style="gap:12px;flex-wrap:wrap">
          <div class="row" style="gap:10px;min-width:0">
            <span style="color:var(--accent)">${this.icon("timer", "cc-ico-only")}</span>
            <div style="min-width:0">
              <div class="row" style="gap:8px">
                <span style="font-weight:600" id="homeTimerLabel">${this.esc((this.activeTimer && this.activeTimer.label) || "Фокус")}</span>
                <span class="pill" id="homeTimerStatus">Идёт</span>
              </div>
              <div class="card-muted" id="homeTimerSub">Таймер в «Заметках и буфере»</div>
            </div>
          </div>
          <div class="row" style="gap:10px">
            <span id="homeTimerVal" style="font-size:24px;font-weight:600;font-variant-numeric:tabular-nums">${this._fmtMmSs(this.activeTimer ? this.activeTimer.remaining : 0)}</span>
            <button type="button" class="btn btn-sm" id="homeTimerToggle">${this.activeTimer && this.activeTimer.running ? "Пауза" : "Дальше"}</button>
            <button type="button" class="btn btn-sm btn-danger" id="homeTimerReset">Сброс</button>
            <button type="button" class="btn btn-sm" data-go="tools">Открыть</button>
          </div>
        </div>
        <div class="bar" style="margin-top:10px"><div id="homeTimerBar" style="width:0%"></div></div>
      </div>

      <div class="home-control-grid mt-16">
        <section class="card home-live-panel" id="homeLivePanel" aria-label="Управление живыми обоями">
          <div class="card-title">
            <span>${this.icon("sliders", "cc-ico-inline")}Управление живыми обоями</span>
            <span class="pill ${presetPillInit.cls}" id="hlPresetPill">${this.esc(presetPillInit.text)}</span>
          </div>

          <div class="home-slider-row">
            <div class="home-slider-head">
              <label for="hlMeteor">${this.icon("sparkles", "cc-ico-inline")}Падающие звёзды</label>
              <span class="home-slider-val" id="hlMeteorVal">${this.esc(this._fmtMeteorBadge(liveCfg.meteor_interval_sec))}</span>
            </div>
            <input type="range" id="hlMeteor" min="3" max="40" step="0.5" value="${liveCfg.meteor_interval_sec}" aria-label="Интервал падающих звёзд в секундах" />
          </div>

          <div class="home-slider-row">
            <div class="home-slider-head">
              <label for="hlSnow">${this.icon("snow", "cc-ico-inline")}Густота снега</label>
              <span class="home-slider-val" id="hlSnowVal">${this.esc(this._fmtSnowBadge(liveCfg.snow_intensity))}</span>
            </div>
            <input type="range" id="hlSnow" min="0" max="1.5" step="0.05" value="${liveCfg.snow_intensity}" aria-label="Густота снега на живых обоях" />
          </div>

          <div class="home-slider-row">
            <div class="home-slider-head">
              <label for="hlFps">${this.icon("activity", "cc-ico-inline")}Плавность (FPS)</label>
              <span class="home-slider-val" id="hlFpsVal">${this.esc(this._fmtFpsBadge(liveCfg.target_fps))}</span>
            </div>
            <input type="range" id="hlFps" min="15" max="60" step="1" value="${liveCfg.target_fps}" aria-label="Целевая частота кадров живых обоев" />
          </div>

          <div class="home-chip-row" role="group" aria-label="Быстрые переключатели обоев">
            <button type="button" class="home-toggle-chip ${liveCfg.show_clock ? "is-on" : ""}" id="hlShowClock" aria-pressed="${liveCfg.show_clock}">${this.icon("clock", "cc-ico-inline")}<span>Часы на обоях</span></button>
            <button type="button" class="home-toggle-chip ${liveCfg.show_calendar ? "is-on" : ""}" id="hlShowCal" aria-pressed="${liveCfg.show_calendar}">${this.icon("calendar", "cc-ico-inline")}<span>Календарь на обоях</span></button>
            <button type="button" class="home-toggle-chip ${liveCfg.pause_fullscreen ? "is-on" : ""}" id="hlPauseFs" aria-pressed="${liveCfg.pause_fullscreen}">${this.icon("gamepad", "cc-ico-inline")}<span>Пауза в играх</span></button>
            <button type="button" class="home-toggle-chip ${wp.snow_enabled ? "is-on" : ""}" id="hlAppSnow" aria-pressed="${wp.snow_enabled}">${this.icon(wp.snow_enabled ? "snow" : "brush", "cc-ico-inline")}<span>Снег в окне</span></button>
          </div>

          <div class="home-preset-row">
            <button type="button" class="btn btn-sm home-preset-btn ${liveCfg.preset === "gaming" ? "is-active" : ""}" id="hlPresetGaming" aria-pressed="${liveCfg.preset === "gaming"}" title="Поставить живые обои на паузу для игр">${this.icon("gamepad", "cc-ico-inline")}<span>Игровой</span></button>
            <button type="button" class="btn btn-sm home-preset-btn ${liveCfg.preset === "chill" && wp.live_running ? "is-active" : ""}" id="hlPresetChill" aria-pressed="${liveCfg.preset === "chill" && wp.live_running}" title="Вернуть спокойные живые обои на 24 FPS">${this.icon("moon", "cc-ico-inline")}<span>Ночной чилл</span></button>
          </div>

          <div class="card-muted" style="font-size:11px;margin-top:8px">${this.icon("info", "cc-ico-inline")}Ползунки применяются к живому рабочему столу сразу, без перезапуска.</div>
        </section>

        <section class="card home-health-card" id="homeHealthCard" aria-label="Состояние ПК и пики">
          <div class="home-health-head">
            <div style="min-width:0">
              <div class="card-title" style="margin-bottom:4px">
                <span>${this.icon("shield", "cc-ico-inline")}Состояние ПК и пики</span>
                <span class="pill ${healthInit.cls}" id="hhStatusPill" title="${this.esc(healthInit.note)}">${this.esc(healthInit.label)}</span>
              </div>
              <div class="card-muted" id="hhUptime">Аптайм: ${this.esc(uptimeInit)}</div>
            </div>
            <div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-end">
              <span class="home-health-score" id="hhScore" title="Оценка состояния ПК (0–100)">${healthInit.score != null ? `${healthInit.score}/100` : "—"}</span>
              <button type="button" class="btn btn-sm" id="hhResetPeaks" title="Сбросить накопленные пики">${this.icon("refresh", "cc-ico-inline")}<span>Сбросить пики</span></button>
              <button type="button" class="btn btn-sm" data-go="monitor">${this.icon("monitor", "cc-ico-inline")}<span>Монитор</span></button>
            </div>
          </div>

          <div class="home-peak-grid" id="hhPeakGrid">${this._buildPeakTilesHtml(peaksInit)}</div>

          <div class="home-meta-strip" id="hhMetaStrip">${this._buildMetaStripHtml(l)}</div>

          <div class="home-disk-list" id="hhDiskList">${this._buildDiskListHtml(l.disks)}</div>
        </section>
      </div>

      <div class="grid-2 mt-16">
        <div class="card">
          <div class="card-title">
            <span>${this.icon("bolt", "cc-ico-inline")}Быстрая мысль во Входящие</span>
            ${latestNote ? `<button type="button" class="btn btn-sm" data-go="tools" title="Открыть быстрые заметки" style="max-width:210px">${this.icon("note", "cc-ico-inline")}<span style="overflow:hidden;text-overflow:ellipsis">${this.esc(latestNote.title || "Заметка")}</span></button>` : ""}
          </div>
          <div class="stack">
            <textarea class="textarea" id="quickInboxTxt" style="min-height:88px" placeholder="Запиши идею, ссылку или задачу за пару секунд… (Ctrl+Enter — сохранить)"></textarea>
            <div class="row-between">
              <span class="card-muted">Сохранится в обычный <code>.md</code> во Входящих</span>
              <button type="button" class="btn btn-primary btn-sm" id="quickInboxSave">${this.icon("save", "cc-ico-inline")}<span>Сохранить</span></button>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-title"><span>${this.icon("rocket", "cc-ico-inline")}Быстрые переходы</span></div>
          <div class="grid-2">
            <button type="button" class="btn" data-go="wallpapers">${this.icon("image", "cc-ico-inline")}<span>Обои и живые</span></button>
            <button type="button" class="btn" data-go="media">${this.icon("scissors", "cc-ico-inline")}<span>Сжать под Discord</span></button>
            <button type="button" class="btn" data-go="vault">${this.icon("clipboard", "cc-ico-inline")}<span>Канбан и день</span></button>
            <button type="button" class="btn" data-go="monitor">${this.icon("flame", "cc-ico-inline")}<span>Пики и процессы</span></button>
            <button type="button" class="btn" data-go="launcher">${this.icon("gamepad", "cc-ico-inline")}<span>Запустить игру</span></button>
            <button type="button" class="btn" data-go="tools">${this.icon("timer", "cc-ico-inline")}<span>Таймер и буфер</span></button>
          </div>
        </div>
      </div>
    `;

    const isStillHome = () => this.page === "home" && (!navSeq || this._navSeq === navSeq);

    host.querySelectorAll("[data-go]").forEach((b) => {
      b.onclick = () => this.navigate(b.dataset.go);
    });
    window.CC_FESTIVE?.injectStaticSnow?.();

    const bindThumbFallback = (imgId, phId) => {
      const img = document.getElementById(imgId);
      const ph = document.getElementById(phId);
      if (!img || !ph) return;
      img.onerror = () => {
        img.style.display = "none";
        ph.style.display = "grid";
      };
    };
    bindThumbFallback("hcThumbLand", "hcThumbLandPh");
    bindThumbFallback("hcThumbPort", "hcThumbPortPh");

    const setToggleBtn = (id, active, activeClass) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.classList.toggle(activeClass, Boolean(active));
      btn.setAttribute("aria-pressed", String(Boolean(active)));
      const dot = btn.querySelector(".hc-dot");
      if (dot) dot.style.opacity = active ? "0.95" : "0.28";
    };

    const paintTimerCard = () => {
      if (!isStillHome()) return;
      const card = document.getElementById("homeTimerCard");
      if (!card) return;
      const visible = this._isTimerVisible();
      card.style.display = visible ? "block" : "none";
      if (!visible) return;
      const t = this.activeTimer;
      const total = Math.max(1, Number(t.total) || 1);
      const rem = Math.max(0, Number(t.remaining) || 0);
      const pct = t.done ? 100 : Math.max(0, Math.min(100, ((total - rem) / total) * 100));
      const lbl = document.getElementById("homeTimerLabel");
      const st = document.getElementById("homeTimerStatus");
      const val = document.getElementById("homeTimerVal");
      const bar = document.getElementById("homeTimerBar");
      const tog = document.getElementById("homeTimerToggle");
      if (lbl) lbl.textContent = t.label || "Фокус";
      if (st) {
        st.textContent = t.done ? "Готово" : (t.running ? "Идёт" : "Пауза");
        st.classList.toggle("pill-ok", Boolean(t.done));
        st.classList.toggle("pill-accent", Boolean(t.running));
      }
      if (val) val.textContent = this._fmtMmSs(rem);
      if (bar) bar.style.width = `${pct.toFixed(1)}%`;
      if (tog) {
        tog.style.display = t.done ? "none" : "inline-flex";
        tog.textContent = t.running ? "Пауза" : "Дальше";
      }
    };
    paintTimerCard();

    const homeTimerToggle = document.getElementById("homeTimerToggle");
    if (homeTimerToggle) homeTimerToggle.onclick = () => {
      const t = this.activeTimer;
      if (!t || t.done) return;
      if (t.running) {
        t.running = false;
      } else {
        t.running = true;
        if (!t.interval) {
          t.interval = setInterval(() => {
            if (!this.activeTimer.running) return;
            this.activeTimer.remaining = Math.max(0, (Number(this.activeTimer.remaining) || 0) - 1);
            if (this.activeTimer.remaining <= 0) {
              clearInterval(this.activeTimer.interval);
              this.activeTimer.interval = null;
              this.activeTimer.running = false;
              this.activeTimer.done = true;
              this.toast(`Таймер «${this.activeTimer.label || "Фокус"}» завершён!`, "ok");
            }
            paintTimerCard();
          }, 1000);
        }
      }
      paintTimerCard();
    };

    const homeTimerReset = document.getElementById("homeTimerReset");
    if (homeTimerReset) homeTimerReset.onclick = () => {
      const t = this.activeTimer;
      if (!t) return;
      if (t.interval) {
        clearInterval(t.interval);
        t.interval = null;
      }
      t.running = false;
      t.done = false;
      t.remaining = 0;
      paintTimerCard();
      this.toast("Таймер сброшен", "info");
    };

    const paintWpCard = (w) => {
      if (!isStillHome() || !document.getElementById("homeWpCard")) return;
      const mLand = document.getElementById("hcMiniLand");
      const mPort = document.getElementById("hcMiniPort");
      const iLand = document.getElementById("hcThumbLand");
      const pLand = document.getElementById("hcThumbLandPh");
      const iPort = document.getElementById("hcThumbPort");
      const pPort = document.getElementById("hcThumbPortPh");
      const livePill = document.getElementById("hcLivePill");
      const wePill = document.getElementById("hcWePill");
      const hintEl = document.getElementById("hcHint");
      const liveBtn = document.getElementById("hcLiveBtn");

      if (mLand) mLand.title = `Основной (2K): ${w.primary_title || "Не выбраны"} — открыть «Обои»`;
      if (mPort) mPort.title = `Второй (9:16): ${w.secondary_title || "Не выбраны"} — открыть «Обои»`;
      if (iLand && pLand) {
        if (w.primary_thumb_url) {
          iLand.src = w.primary_thumb_url;
          iLand.alt = w.primary_title || "";
          iLand.style.display = "block";
          pLand.style.display = "none";
        } else {
          iLand.style.display = "none";
          pLand.style.display = "grid";
        }
      }
      if (iPort && pPort) {
        if (w.secondary_thumb_url) {
          iPort.src = w.secondary_thumb_url;
          iPort.alt = w.secondary_title || "";
          iPort.style.display = "block";
          pPort.style.display = "none";
        } else {
          iPort.style.display = "none";
          pPort.style.display = "grid";
        }
      }
      if (livePill) {
        livePill.classList.toggle("pill-ok", Boolean(w.live_running));
        livePill.textContent = this._liveModeLabel(w);
      }
      if (wePill) wePill.style.display = w.we_running ? "inline-flex" : "none";
      if (hintEl) hintEl.innerHTML = hintText(w);
      if (liveBtn) {
        liveBtn.innerHTML = liveBtnInner(w.live_running);
        liveBtn.title = w.live_running ? "Остановить живые обои" : "Включить живые обои";
      }

      setToggleBtn("hcLiveBtn", w.live_running, "btn-ok");
      setToggleBtn("hcCalLandBtn", w.calendar_enabled_primary, "btn-primary");
      setToggleBtn("hcCalPortBtn", w.calendar_enabled_secondary, "btn-primary");
      setToggleBtn("hcSnowBtn", w.snow_enabled, "btn-primary");
      const snowBtn = document.getElementById("hcSnowBtn");
      if (snowBtn) {
        snowBtn.innerHTML = `${dotHtml(w.snow_enabled)}${this.icon(w.snow_enabled ? "snow" : "brush", "cc-ico-inline")}<span id="hcSnowLabel">${w.snow_enabled ? "Снег" : "Снег выкл."}</span>`;
        snowBtn.title = w.snow_enabled ? "Смести снег" : "Вернуть снег";
      }
      const appSnowChip = document.getElementById("hlAppSnow");
      if (appSnowChip) {
        appSnowChip.classList.toggle("is-on", Boolean(w.snow_enabled));
        appSnowChip.setAttribute("aria-pressed", String(Boolean(w.snow_enabled)));
        appSnowChip.innerHTML = `${this.icon(w.snow_enabled ? "snow" : "brush", "cc-ico-inline")}<span>Снег в окне</span>`;
      }
      paintLivePanel();
    };

    const paintLivePanel = (skipSliderId = "") => {
      if (!isStillHome() || !document.getElementById("homeLivePanel")) return;
      liveCfg = this._getLiveConfig();
      const mEl = document.getElementById("hlMeteor");
      const mVal = document.getElementById("hlMeteorVal");
      const sEl = document.getElementById("hlSnow");
      const sVal = document.getElementById("hlSnowVal");
      const fEl = document.getElementById("hlFps");
      const fVal = document.getElementById("hlFpsVal");
      if (mEl && skipSliderId !== "hlMeteor") mEl.value = String(liveCfg.meteor_interval_sec);
      if (mVal) mVal.textContent = this._fmtMeteorBadge(liveCfg.meteor_interval_sec);
      if (sEl && skipSliderId !== "hlSnow") sEl.value = String(liveCfg.snow_intensity);
      if (sVal) sVal.textContent = this._fmtSnowBadge(liveCfg.snow_intensity);
      if (fEl && skipSliderId !== "hlFps") fEl.value = String(liveCfg.target_fps);
      if (fVal) fVal.textContent = this._fmtFpsBadge(liveCfg.target_fps);

      const syncChip = (id, on) => {
        const btn = document.getElementById(id);
        if (!btn) return;
        btn.classList.toggle("is-on", Boolean(on));
        btn.setAttribute("aria-pressed", String(Boolean(on)));
      };
      syncChip("hlShowClock", liveCfg.show_clock);
      syncChip("hlShowCal", liveCfg.show_calendar);
      syncChip("hlPauseFs", liveCfg.pause_fullscreen);
      syncChip("hlAppSnow", wp.snow_enabled);

      const pInfo = presetLabel(liveCfg.preset, wp.live_running);
      const pPill = document.getElementById("hlPresetPill");
      if (pPill) {
        pPill.textContent = pInfo.text;
        pPill.className = `pill ${pInfo.cls}`;
      }
      const gBtn = document.getElementById("hlPresetGaming");
      const cBtn = document.getElementById("hlPresetChill");
      if (gBtn) {
        const onG = liveCfg.preset === "gaming";
        gBtn.classList.toggle("is-active", onG);
        gBtn.setAttribute("aria-pressed", String(onG));
      }
      if (cBtn) {
        const onC = liveCfg.preset === "chill" && Boolean(wp.live_running);
        cBtn.classList.toggle("is-active", onC);
        cBtn.setAttribute("aria-pressed", String(onC));
      }
    };

    const paintHealthCard = (snapshot) => {
      if (!isStillHome() || !document.getElementById("homeHealthCard") || !snapshot) return;
      const x = snapshot.latest || {};
      const alertT = Number((this.state && this.state.settings && this.state.settings.gpu_temp_alert) || 80);
      const hv = this._computeHealthView(x, alertT);
      const stPill = document.getElementById("hhStatusPill");
      const scEl = document.getElementById("hhScore");
      const upEl = document.getElementById("hhUptime");
      const pkGrid = document.getElementById("hhPeakGrid");
      const metaEl = document.getElementById("hhMetaStrip");
      const diskEl = document.getElementById("hhDiskList");
      if (stPill) {
        stPill.textContent = hv.label;
        stPill.className = `pill ${hv.cls}`;
        stPill.title = hv.note || "";
      }
      if (scEl) scEl.textContent = hv.score != null ? `${hv.score}/100` : "—";
      if (upEl) upEl.textContent = `Аптайм: ${this._fmtUptimeHuman(x)}`;
      if (pkGrid && snapshot.peaks) pkGrid.innerHTML = this._buildPeakTilesHtml(snapshot.peaks);
      if (metaEl) metaEl.innerHTML = this._buildMetaStripHtml(x);
      if (diskEl && Array.isArray(x.disks)) diskEl.innerHTML = this._buildDiskListHtml(x.disks);
    };

    const flushPendingLivePatch = async () => {
      if (this._liveCfgTimer) {
        clearTimeout(this._liveCfgTimer);
        this._liveCfgTimer = null;
      }
      const patch = this._pendingLivePatch;
      this._pendingLivePatch = {};
      if (!patch || !Object.keys(patch).length) return;
      const r = await this._sendLiveConfigPatch(patch, false);
      if (!r || r.ok === false) {
        this.toast((r && r.error) || "Не удалось обновить живые обои", "err");
      }
    };

    const queueLiveSlider = (sliderId, key, val, fmtFn, badgeId) => {
      const numVal = Number(val);
      if (!Number.isFinite(numVal)) return;
      this._mergeLiveConfigState({ [key]: numVal });
      const badge = document.getElementById(badgeId);
      if (badge) badge.textContent = fmtFn(numVal);
      this._pendingLivePatch[key] = numVal;
      if (this._liveCfgTimer) clearTimeout(this._liveCfgTimer);
      this._liveCfgTimer = setTimeout(() => {
        flushPendingLivePatch();
      }, 80);
    };

    const bindLiveSlider = (sliderId, key, fmtFn, badgeId, isInt = false) => {
      const el = document.getElementById(sliderId);
      if (!el) return;
      el.addEventListener("input", () => {
        const v = isInt ? Math.round(Number(el.value)) : Number(el.value);
        queueLiveSlider(sliderId, key, v, fmtFn, badgeId);
      });
      el.addEventListener("change", () => {
        const v = isInt ? Math.round(Number(el.value)) : Number(el.value);
        this._mergeLiveConfigState({ [key]: v });
        this._pendingLivePatch[key] = v;
        flushPendingLivePatch();
      });
    };
    bindLiveSlider("hlMeteor", "meteor_interval_sec", (v) => this._fmtMeteorBadge(v), "hlMeteorVal", false);
    bindLiveSlider("hlSnow", "snow_intensity", (v) => this._fmtSnowBadge(v), "hlSnowVal", false);
    bindLiveSlider("hlFps", "target_fps", (v) => this._fmtFpsBadge(v), "hlFpsVal", true);

    const bindLiveToggle = (btnId, key, label) => {
      const btn = document.getElementById(btnId);
      if (!btn) return;
      btn.onclick = async () => {
        const curCfg = this._getLiveConfig();
        const nextVal = !curCfg[key];
        btn.disabled = true;
        this._mergeLiveConfigState({ [key]: nextVal });
        paintLivePanel();
        try {
          const r = await this._sendLiveConfigPatch({ [key]: nextVal }, false);
          if (r && r.ok !== false) {
            this.toast(`${label}: ${nextVal ? "вкл" : "выкл"}`, "ok");
          } else {
            this._mergeLiveConfigState({ [key]: !nextVal });
            paintLivePanel();
            this.toast((r && r.error) || `Не удалось переключить «${label}»`, "err");
          }
        } catch (err) {
          this._mergeLiveConfigState({ [key]: !nextVal });
          paintLivePanel();
          this.toast(`Ошибка: ${this.errText(err)}`, "err");
        } finally {
          if (isStillHome() && btn.isConnected) btn.disabled = false;
        }
      };
    };
    bindLiveToggle("hlShowClock", "show_clock", "Часы на обоях");
    bindLiveToggle("hlShowCal", "show_calendar", "Календарь на обоях");
    bindLiveToggle("hlPauseFs", "pause_fullscreen", "Пауза в играх");

    const applyPreset = async (presetId) => {
      const gBtn = document.getElementById("hlPresetGaming");
      const cBtn = document.getElementById("hlPresetChill");
      if (gBtn) gBtn.disabled = true;
      if (cBtn) cBtn.disabled = true;
      if (this._liveCfgTimer) {
        clearTimeout(this._liveCfgTimer);
        this._liveCfgTimer = null;
      }
      this._pendingLivePatch = {};
      try {
        let r = null;
        try {
          r = await this.api("apply_live_preset", presetId);
        } catch (err) {
          const msg = this.errText(err);
          if (/недоступна|not a function|unknown/i.test(msg)) {
            if (presetId === "gaming") {
              r = await this.api("set_live_wallpaper", false);
              if (r && r.ok) this._mergeLiveConfigState({ preset: "gaming" });
            } else {
              const chillCfg = this._liveConfigDefaults();
              r = await this.api("set_live_wallpaper", true, chillCfg);
              if (r && r.ok) this._mergeLiveConfigState(chillCfg);
            }
          } else {
            throw err;
          }
        }

        if (r && r.ok) {
          if (r.settings && this.state) this.state.settings = r.settings;
          const nextCfg = r.live_wallpaper || r.config || (r.settings && r.settings.live_wallpaper);
          if (nextCfg && typeof nextCfg === "object") {
            this._mergeLiveConfigState(nextCfg);
          } else if (presetId === "chill") {
            this._mergeLiveConfigState(this._liveConfigDefaults());
          } else {
            this._mergeLiveConfigState({ preset: presetId });
          }
          wp = await this.loadHomeWpSummary();
          if (typeof r.running === "boolean") wp.live_running = r.running;
          else if (presetId === "gaming") wp.live_running = false;
          else if (presetId === "chill") wp.live_running = true;
          this._mergeLiveConfigState({ enabled: wp.live_running, preset: presetId });
          paintWpCard(wp);
          if (presetId === "gaming") {
            this.toast("Режим «Игровой» — живые обои на паузе", "ok");
          } else if (wp.we_running) {
            this.toast("Режим «Ночной чилл» запущен, но его перекрывает Wallpaper Engine", "warn");
          } else {
            this.toast("Режим «Ночной чилл» — живые обои на 24 FPS", "ok");
          }
        } else {
          this.toast((r && r.error) || "Не удалось применить пресет", "err");
        }
      } catch (err) {
        this.toast(`Ошибка: ${this.errText(err)}`, "err");
      } finally {
        if (isStillHome()) {
          if (gBtn && gBtn.isConnected) gBtn.disabled = false;
          if (cBtn && cBtn.isConnected) cBtn.disabled = false;
        }
      }
    };
    const hlPresetGaming = document.getElementById("hlPresetGaming");
    if (hlPresetGaming) hlPresetGaming.onclick = () => applyPreset("gaming");
    const hlPresetChill = document.getElementById("hlPresetChill");
    if (hlPresetChill) hlPresetChill.onclick = () => applyPreset("chill");

    const hhResetPeaks = document.getElementById("hhResetPeaks");
    if (hhResetPeaks) hhResetPeaks.onclick = async () => {
      hhResetPeaks.disabled = true;
      try {
        const r = await this.api("monitor_reset_peaks");
        if (r && r.ok) {
          const pkGrid = document.getElementById("hhPeakGrid");
          if (pkGrid && isStillHome()) pkGrid.innerHTML = this._buildPeakTilesHtml(r.peaks || {});
          this.toast("Пики сброшены", "ok");
        } else {
          this.toast((r && r.error) || "Не удалось сбросить пики", "err");
        }
      } catch (err) {
        this.toast(`Ошибка: ${this.errText(err)}`, "err");
      } finally {
        if (isStillHome() && hhResetPeaks.isConnected) hhResetPeaks.disabled = false;
      }
    };

    const hcLiveBtn = document.getElementById("hcLiveBtn");
    if (hcLiveBtn) hcLiveBtn.onclick = async () => {
      const nextLive = !wp.live_running;
      hcLiveBtn.disabled = true;
      try {
        const r = await this.api("set_live_wallpaper", nextLive);
        if (r && r.ok) {
          wp = await this.loadHomeWpSummary();
          wp.live_running = Boolean(r.running ?? nextLive);
          if (this.state && this.state.settings) {
            this.state.settings.live_wallpaper = Object.assign({}, this.state.settings.live_wallpaper, { enabled: wp.live_running });
          }
          paintWpCard(wp);
          if (wp.live_running && wp.we_running) {
            this.toast("Живые обои запущены, но их перекрывает Wallpaper Engine", "err");
          } else {
            this.toast(wp.live_running ? "Живые обои включены" : "Живые обои остановлены", wp.live_running ? "ok" : "info");
          }
        } else {
          this.toast((r && r.error) || "Не удалось переключить живые обои", "err");
        }
      } catch (err) {
        this.toast(`Ошибка: ${this.errText(err)}`, "err");
      } finally {
        if (isStillHome() && hcLiveBtn.isConnected) hcLiveBtn.disabled = false;
      }
    };

    const toggleCal = async (btnId, key, label) => {
      const btn = document.getElementById(btnId);
      if (!btn) return;
      const nextVal = !wp[key];
      btn.disabled = true;
      try {
        const r = await this.api("update_settings", { [key]: nextVal });
        if (!r || !r.ok) {
          this.toast((r && r.error) || `Не удалось обновить ${label}`, "err");
          return;
        }
        wp[key] = nextVal;
        if (this.state) this.state.settings = r.settings;
        paintWpCard(wp);

        const liveHint = wp.live_running ? " · перезапусти живые обои, чтобы обновить календарь на них" : "";
        if (wp.primary_wallpaper || wp.secondary_wallpaper) {
          const ap = await this.api("wp_apply");
          if (ap && ap.ok) {
            wp.we_running = Boolean(ap.we_running);
            paintWpCard(wp);
            if (ap.we_running) {
              this.toast(`${label}: ${nextVal ? "вкл" : "выкл"} (Wallpaper Engine перекрывает обои)${liveHint}`, "err");
            } else {
              this.toast(`${label}: ${nextVal ? "включён" : "выключен"}${liveHint}`, "ok");
            }
          } else {
            this.toast((ap && ap.error) || "Настройка сохранена, но обои не перерисовались", "err");
          }
        } else {
          this.toast(`${label}: ${nextVal ? "включён" : "выключен"}${liveHint}`, "ok");
        }
      } catch (err) {
        this.toast(`Ошибка: ${this.errText(err)}`, "err");
      } finally {
        if (isStillHome() && btn.isConnected) btn.disabled = false;
      }
    };

    const hcCalLandBtn = document.getElementById("hcCalLandBtn");
    if (hcCalLandBtn) hcCalLandBtn.onclick = () => toggleCal("hcCalLandBtn", "calendar_enabled_primary", "Календарь 2K");
    const hcCalPortBtn = document.getElementById("hcCalPortBtn");
    if (hcCalPortBtn) hcCalPortBtn.onclick = () => toggleCal("hcCalPortBtn", "calendar_enabled_secondary", "Календарь 9:16");

    const hcRandomBtn = document.getElementById("hcRandomBtn");
    if (hcRandomBtn) hcRandomBtn.onclick = async () => {
      const origHtml = hcRandomBtn.innerHTML;
      hcRandomBtn.disabled = true;
      hcRandomBtn.innerHTML = `${this.icon("hourglass", "cc-ico-inline")}<span>Подбор…</span>`;
      try {
        let pair = null;
        try {
          const rp = await this.api("wp_random_pair");
          if (rp && (rp.primary || rp.secondary)) pair = rp;
        } catch {}

        if (!pair) {
          const list = await this.api("wp_list");
          const items = (list && list.items) || [];
          const pickFrom = (arr, cur) => {
            if (!arr.length) return "";
            const pool = arr.length > 1 ? arr.filter((i) => i.filename !== cur) : arr;
            return pool[Math.floor(Math.random() * pool.length)].filename;
          };
          pair = {
            primary: pickFrom(items.filter((i) => i.orientation === "landscape"), wp.primary_wallpaper),
            secondary: pickFrom(items.filter((i) => i.orientation === "portrait"), wp.secondary_wallpaper),
          };
        }

        if (!pair.primary && !pair.secondary) {
          this.toast("В коллекции пока нет обоев", "err");
          return;
        }
        const ap = await this.api("wp_apply", pair.primary || null, pair.secondary || null);
        if (!ap || !ap.ok) {
          this.toast((ap && ap.error) || "Не удалось применить пару обоев", "err");
          return;
        }
        if (this.state && this.state.settings) {
          if (pair.primary) this.state.settings.primary_wallpaper = pair.primary;
          if (pair.secondary) this.state.settings.secondary_wallpaper = pair.secondary;
        }
        wp = await this.loadHomeWpSummary();
        paintWpCard(wp);
        if (ap.we_running || wp.we_running) {
          this.toast("Новая пара применена, но её перекрывает Wallpaper Engine", "err");
        } else {
          this.toast(`Новая пара: ${wp.primary_title} + ${wp.secondary_title}`, "ok");
        }
      } catch (err) {
        this.toast(`Ошибка: ${this.errText(err)}`, "err");
      } finally {
        if (isStillHome() && hcRandomBtn.isConnected) {
          hcRandomBtn.disabled = false;
          hcRandomBtn.innerHTML = origHtml;
        }
      }
    };

    const toggleAppSnow = async (triggerBtn) => {
      const nextSnow = !wp.snow_enabled;
      const stripBtn = document.getElementById("hcSnowBtn");
      const chipBtn = document.getElementById("hlAppSnow");
      if (stripBtn) stripBtn.disabled = true;
      if (chipBtn) chipBtn.disabled = true;
      try {
        const r = await this.api("update_settings", { app_snow_enabled: nextSnow });
        if (r && r.ok) {
          wp.snow_enabled = nextSnow;
          if (this.state) this.state.settings = r.settings;
          this.syncSnowState(nextSnow, true);
          paintWpCard(wp);
          this.toast(nextSnow ? "Снег включён" : "Снег сметён", "ok");
        } else {
          this.toast((r && r.error) || "Не удалось переключить снег", "err");
        }
      } catch (err) {
        this.toast(`Ошибка: ${this.errText(err)}`, "err");
      } finally {
        if (isStillHome()) {
          if (stripBtn && stripBtn.isConnected) stripBtn.disabled = false;
          if (chipBtn && chipBtn.isConnected) chipBtn.disabled = false;
        }
      }
    };
    const hcSnowBtn = document.getElementById("hcSnowBtn");
    if (hcSnowBtn) hcSnowBtn.onclick = () => toggleAppSnow(hcSnowBtn);
    const hlAppSnow = document.getElementById("hlAppSnow");
    if (hlAppSnow) hlAppSnow.onclick = () => toggleAppSnow(hlAppSnow);

    const quickSave = async () => {
      const ta = document.getElementById("quickInboxTxt");
      const btn = document.getElementById("quickInboxSave");
      if (!ta) return;
      const txt = ta.value.trim();
      if (!txt) return this.toast("Сначала напиши что-нибудь!", "err");
      if (btn) btn.disabled = true;
      try {
        const r = await this.api("vault_add_inbox", txt);
        if (r && r.ok) {
          ta.value = "";
          this.toast("Сохранено во Входящие", "ok");
          try {
            const ov = await this.api("vault_overview");
            if (ov && isStillHome()) {
              const s = this._vaultStats(ov);
              const vc = document.getElementById("hVaultCount");
              const vm = document.getElementById("hVaultMeta");
              const vb = document.getElementById("hVaultBar");
              const vi = document.getElementById("hVaultInboxPill");
              if (vc) vc.textContent = String(s.kanban);
              if (vm) vm.textContent = `Идей: ${s.ideas} · В работе: ${s.active}`;
              if (vb) vb.style.width = `${Math.min(100, s.notes * 12 + s.inbox * 8 + 16)}%`;
              if (vi) {
                vi.textContent = `${s.inbox} вх.`;
                vi.classList.toggle("pill-accent", s.inbox > 0);
              }
            }
          } catch {}
        } else {
          this.toast((r && r.error) || "Не удалось сохранить", "err");
        }
      } catch (err) {
        this.toast(`Ошибка: ${this.errText(err)}`, "err");
      } finally {
        if (isStillHome() && btn && btn.isConnected) btn.disabled = false;
      }
    };
    const quickSaveBtn = document.getElementById("quickInboxSave");
    if (quickSaveBtn) quickSaveBtn.onclick = quickSave;
    const quickTa = document.getElementById("quickInboxTxt");
    if (quickTa) quickTa.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        quickSave();
      }
    });

    // 1-second ticker for clock, countdown and running timer card
    this.timers.clock = setInterval(() => {
      if (!isStillHome()) return;
      const clk = document.getElementById("homeClock");
      const nyEl = document.getElementById("nyBig");
      const dtEl = document.getElementById("homeDate");
      if (clk) {
        const c = this.clockParts();
        clk.innerHTML = `${c.hhmm}<span class="sec">:${c.ss}</span>`;
        if (dtEl) dtEl.textContent = c.dateStr;
      }
      if (nyEl) {
        nyEl.textContent = this.nyCountdownText().big;
      }
      paintTimerCard();
    }, 1000);

    // 2-second hardware telemetry poll (guarded against stale async responses)
    this.timers.monitor = setInterval(async () => {
      if (!isStillHome()) return;
      try {
        const s = await this.api("monitor_snapshot");
        if (!isStillHome() || !s || !s.latest) return;
        const x = s.latest;
        const g = x.gpu || null;
        const gTemp = g && g.temp != null ? g.temp : null;
        const gm = this._gpuTempMeta(gTemp, Number((this.state && this.state.settings && this.state.settings.gpu_temp_alert) || 80));
        const gl = g ? Math.max(0, Math.min(100, Number(g.load) || 0)) : 0;
        const gv = g ? Number(g.vram_used_mb) || 0 : 0;
        const cl = Math.max(0, Math.min(100, Number(x.cpu_load) || 0));
        const rp = Math.max(0, Math.min(100, Number(x.ram_pct) || 0));

        const gt = document.getElementById("hGpuTemp");
        const gMetaEl = document.getElementById("hGpuMeta");
        const gBar = document.getElementById("hGpuBar");
        const gWrap = document.getElementById("hGpuBarWrap");
        const gBadge = document.getElementById("hGpuBadge");
        const cEl = document.getElementById("hCpu");
        const cMeta = document.getElementById("hCpuMeta");
        const cBar = document.getElementById("hCpuBar");
        const rEl = document.getElementById("hRam");
        const rMeta = document.getElementById("hRamMeta");
        const rBar = document.getElementById("hRamBar");

        if (gt) gt.textContent = gTemp != null ? `${gTemp}°C` : "—";
        if (gMetaEl) gMetaEl.textContent = `Загрузка ${gl}% · ${gv} МБ`;
        if (gBar) gBar.style.width = `${gl}%`;
        if (gWrap) gWrap.classList.toggle("warn", gm.warn);
        if (gBadge) {
          gBadge.textContent = gm.text;
          gBadge.className = `pill ${gm.cls}`;
        }
        if (cEl) cEl.textContent = `${cl}%`;
        if (cMeta) cMeta.textContent = x.cpu_freq_ghz ? `${x.cpu_freq_ghz} ГГц` : "Нагрузка процессора";
        if (cBar) cBar.style.width = `${cl}%`;
        if (rEl) rEl.textContent = `${rp}%`;
        if (rMeta) rMeta.textContent = `${x.ram_used_gb ?? 0} / ${x.ram_total_gb ?? 0} ГБ`;
        if (rBar) rBar.style.width = `${rp}%`;
        paintHealthCard(s);
      } catch {}
    }, 2000);
  },

  _formatDiagRows(diag, st, scenes, movies) {
    const d = diag && typeof diag === "object" && diag.ok !== false ? diag : null;
    const pyVer = (d && (d.python_version || d.python)) || "—";
    const appVer = (d && d.version) || (st && st.version) || "—";
    const monitors = (d && Array.isArray(d.monitors))
      ? d.monitors
      : ((st && Array.isArray(st.monitors)) ? st.monitors : []);
    const monCount = d && d.monitors_count != null ? Number(d.monitors_count) : monitors.length;
    const monText = d && d.monitors_summary
      ? `${monCount} (${d.monitors_summary})`
      : (monitors.length ? `${monCount} (${monitors.map((m) => `${m.width}×${m.height}`).join(" + ")})` : `${monCount}`);

    const hasNvenc = d && typeof d.has_nvenc === "boolean"
      ? d.has_nvenc
      : Boolean(st && st.has_nvenc);

    const scenesArr = Array.isArray(scenes) ? scenes : [];
    const readyScenes = d && d.pixel_scenes_ready != null
      ? Number(d.pixel_scenes_ready)
      : scenesArr.filter((x) => x && x.ready).length;
    const totalScenes = d && d.pixel_scenes_total != null
      ? Number(d.pixel_scenes_total)
      : scenesArr.length;

    let movieText = "Не готовы";
    let movieOk = false;
    if (d && (typeof d.movies_main_ready === "boolean" || typeof d.movies_vert_ready === "boolean")) {
      const mMain = Boolean(d.movies_main_ready);
      const mVert = Boolean(d.movies_vert_ready);
      movieOk = mMain || mVert;
      const sz = d.movies_size_mb != null && Number(d.movies_size_mb) > 0 ? ` · ${d.movies_size_mb} МБ` : "";
      movieText = mMain && mVert
        ? `2K + 9:16 готовы${sz}`
        : (mMain ? `Только 2K${sz}` : (mVert ? `Только 9:16${sz}` : "Не готовы"));
    } else if (movies && typeof movies === "object") {
      const mMain = Boolean(movies.main_exists);
      const mVert = Boolean(movies.vert_exists);
      movieOk = mMain || mVert;
      if (mMain && mVert) movieText = `2K (${movies.main_size_mb} МБ) + 9:16 (${movies.vert_size_mb} МБ)`;
      else if (mMain) movieText = `Только 2K (${movies.main_size_mb} МБ)`;
      else if (mVert) movieText = `Только 9:16 (${movies.vert_size_mb} МБ)`;
    } else if (d && typeof d.movies_ready === "boolean") {
      movieOk = d.movies_ready;
      movieText = movieOk ? "Готовы" : "Не готовы";
    }

    const liveOn = d && typeof d.live_running === "boolean"
      ? d.live_running
      : Boolean(movies && movies.live_running);
    const liveMode = String((d && d.live_mode) || (movies && movies.active_mode) || "movie");
    const liveScene = String((d && d.live_pixel_scene) || (movies && movies.active_pixel_scene) || "");
    const sceneMatch = liveScene ? scenesArr.find((sc) => sc && sc.id === liveScene) : null;
    const liveText = liveOn
      ? (liveMode === "pixel"
          ? `Пиксель: ${(sceneMatch && sceneMatch.title) || liveScene || "активна"}`
          : (liveMode === "hibit" ? "Hi-Bit Ночь (2×)" : (liveMode === "movie" ? "Фильм 30 мин" : "Эффекты")))
      : "Выключены";

    const autoOn = d && typeof d.autostart_enabled === "boolean"
      ? d.autostart_enabled
      : Boolean(st && st.autostart_enabled);

    const weRunning = Boolean((d && d.we_running) || (movies && movies.we_running));

    let logText = "—";
    if (d && d.log_size_kb != null) logText = `${d.log_size_kb} КБ`;
    else if (d && d.log_size_bytes != null) logText = `${(Number(d.log_size_bytes) / 1024).toFixed(1)} КБ`;

    return {
      hasDiag: Boolean(d),
      weRunning,
      rows: [
        { label: "Версия / Python", value: `${appVer} · ${pyVer}`, ok: null },
        { label: "Мониторы", value: monText, ok: monCount > 0 },
        { label: "Ускорение NVENC", value: hasNvenc ? "Доступно" : "Нет (будет x264)", ok: hasNvenc },
        { label: "Пиксель-сцены", value: totalScenes ? `${readyScenes} из ${totalScenes} готовы` : "Нет данных", ok: totalScenes > 0 && readyScenes === totalScenes },
        { label: "Фильмы 30 мин", value: movieText, ok: movieOk },
        { label: "Живые обои", value: liveText, ok: liveOn ? true : null },
        { label: "Автозапуск", value: autoOn ? "Включён" : "Выключен", ok: null },
        { label: "Файл журнала", value: logText, ok: null },
      ],
    };
  },

  async renderSettings(host, navSeq) {
    const [st, diag, scenes, movies] = await Promise.all([
      this.api("get_init_state"),
      this.api("get_diagnostics").catch(() => null),
      this.api("wp_scenes_list").catch(() => []),
      this.api("wp_movies_info").catch(() => null),
    ]);
    if (this.page !== "settings" || (navSeq && this._navSeq !== navSeq)) return;

    this.state = st;
    const s = st.settings || {};
    const curTheme = s.theme || "oled";
    const backupKeep = Math.max(1, Math.min(50, parseInt(s.backup_keep_count ?? 10, 10) || 10));
    const gpuAlert = Math.max(60, Math.min(95, parseInt(s.gpu_temp_alert ?? 80, 10) || 80));
    const diagInfo = this._formatDiagRows(diag, st, scenes, movies);
    const themes = [
      { id: "oled", label: "Чёрный" },
      { id: "crimson", label: "Алый" },
      { id: "indigo", label: "Индиго" },
      { id: "arctic", label: "Лёд" },
    ];

    const renderDiagHtml = (info) => `
      <div class="diag-grid">
        ${info.rows.map((r) => `
          <div class="diag-item">
            <div class="diag-label">${this.esc(r.label)}</div>
            <div class="diag-val" style="color:${r.ok === true ? "var(--ok-text)" : (r.ok === false ? "var(--warn-text)" : "var(--text)")}">${this.esc(r.value)}</div>
          </div>
        `).join("")}
      </div>
      ${info.weRunning ? `<div class="card-muted mt-12" style="color:var(--warn-text)">${this.icon("warn", "cc-ico-inline cc-ico-warn")}Сейчас запущен Wallpaper Engine — он может перекрывать обои Windows и живые сцены.</div>` : ""}
      ${info.hasDiag ? "" : `<div class="card-muted mt-12">Расширенная диагностика сейчас недоступна — показаны базовые сведения.</div>`}
    `;

    host.innerHTML = `
      <div class="page-head">
        <div>
          <div class="page-title">${this.icon("settings", "cc-ico-inline")}Настройки</div>
          <div class="page-sub">Версия ${this.esc(st.version)} · Поведение окна, тема, папки и состояние программы</div>
        </div>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-sm btn-primary" id="sCheckUpdatesBtn">${this.icon("shield", "cc-ico-inline")}<span>Проверить обновления</span></button>
          <button type="button" class="btn btn-sm" id="sDiagRefresh">${this.icon("refresh", "cc-ico-inline")}<span>Проверить систему</span></button>
        </div>
      </div>

      <div class="card" id="sDiagCard" style="margin-bottom:14px">
        <div class="card-title">
          <span>${this.icon("monitor", "cc-ico-inline")}Диагностика</span>
          <span class="pill ${diagInfo.hasDiag ? "pill-ok" : ""}" id="sDiagPill">${diagInfo.hasDiag ? "Всё проверено" : "Базовый режим"}</span>
        </div>
        <div id="sDiagBody">${renderDiagHtml(diagInfo)}</div>
      </div>

      <div class="grid-2">
        <div class="card stack">
          <div class="card-title"><span>${this.icon("settings", "cc-ico-inline")}Поведение и комфорт</span></div>

          <div>
            <div class="field-label">${this.icon("palette", "cc-ico-inline")}Тема оформления</div>
            <div class="row" role="group" aria-label="Выбор темы">
              ${themes.map((t) => `
                <button type="button" class="btn btn-sm ${curTheme === t.id ? "btn-primary" : ""}" data-settings-theme="${t.id}" aria-pressed="${curTheme === t.id}">${this.esc(t.label)}</button>
              `).join("")}
            </div>
          </div>

          <label class="toggle">
            <input type="checkbox" id="sAutostart" ${st.autostart_enabled ? "checked" : ""} />
            <span class="toggle-track"></span>
            <span>Запускать вместе с Windows</span>
          </label>
          <label class="toggle">
            <input type="checkbox" id="sTray" ${s.minimize_to_tray ? "checked" : ""} />
            <span class="toggle-track"></span>
            <span>Сворачивать в трей вместо закрытия</span>
          </label>
          <label class="toggle">
            <input type="checkbox" id="sClip" ${s.clipboard_capture ? "checked" : ""} />
            <span class="toggle-track"></span>
            <span>Сохранять историю буфера обмена</span>
          </label>
          <label class="toggle">
            <input type="checkbox" id="sAlerts" ${s.alerts_enabled ? "checked" : ""} />
            <span class="toggle-track"></span>
            <span>Уведомления о нагреве GPU</span>
          </label>
          <label class="toggle">
            <input type="checkbox" id="sSnow" ${s.app_snow_enabled !== false ? "checked" : ""} />
            <span class="toggle-track"></span>
            <span>Снег и сугробы в приложении</span>
          </label>

          <div class="grid-2" style="gap:10px">
            <div>
              <label class="field-label" for="sGpuAlert">Порог GPU (°C)</label>
              <input class="input" type="number" id="sGpuAlert" min="60" max="95" value="${gpuAlert}" />
            </div>
            <div>
              <label class="field-label" for="sBackupKeep">Сколько бэкапов хранить</label>
              <input class="input" type="number" id="sBackupKeep" min="1" max="50" value="${backupKeep}" />
            </div>
          </div>

          <div class="row" style="gap:10px">
            <button type="button" class="btn btn-primary btn-sm" id="sSaveBtn">${this.icon("save", "cc-ico-inline")}<span>Сохранить настройки</span></button>
            <span class="card-muted" id="sSaveStatus"></span>
          </div>
        </div>

        <div class="card stack">
          <div class="card-title"><span>${this.icon("folder", "cc-ico-inline")}Папки и данные</span></div>
          <div>
            <div class="field-label">База Второго мозга (.md)</div>
            <div class="row">
              <input class="input" readonly value="${this.esc(st.vault_dir)}" style="flex:1" />
              <button type="button" class="btn btn-sm" id="sOpenVault">Открыть</button>
              <button type="button" class="btn btn-sm" id="sPickVault">Сменить</button>
            </div>
          </div>
          <div>
            <div class="field-label">Папка готовых клипов и мемов</div>
            <div class="row">
              <input class="input" readonly value="${this.esc(st.exports_dir)}" style="flex:1" />
              <button type="button" class="btn btn-sm" id="sOpenExports">Открыть</button>
            </div>
          </div>
          <div class="row">
            <button type="button" class="btn btn-sm" id="sOpenWp">${this.icon("image", "cc-ico-inline")}<span>Обои</span></button>
            <button type="button" class="btn btn-sm" id="sOpenRoot">${this.icon("folderOpen", "cc-ico-inline")}<span>Папка программы</span></button>
          </div>
          <div class="card-muted" style="margin-top:4px">
            Все настройки и заметки лежат прямо в папке программы. Кнопки выше открывают нужный каталог в Проводнике в 1 клик.
          </div>
        </div>
      </div>
    `;

    const isStillSettings = () => this.page === "settings" && (!navSeq || this._navSeq === navSeq);

    host.querySelectorAll("[data-settings-theme]").forEach((btn) => {
      btn.onclick = async () => {
        const t = btn.dataset.settingsTheme;
        this.applyTheme(t);
        try {
          const r = await this.api("update_settings", { theme: t });
          if (r && r.ok) {
            if (this.state) this.state.settings = r.settings;
            this.toast(`Тема переключена: ${btn.textContent}`, "ok");
          } else {
            this.toast((r && r.error) || "Тема включена, но не сохранилась", "err");
          }
        } catch (err) {
          this.toast(`Тема включена локально: ${this.errText(err)}`, "err");
        }
      };
    });

    const diagRefreshBtn = document.getElementById("sDiagRefresh");
    const checkUpdSettingsBtn = document.getElementById("sCheckUpdatesBtn");
    if (checkUpdSettingsBtn) {
      checkUpdSettingsBtn.onclick = () => this.checkUpdatesInteractive(checkUpdSettingsBtn);
    }
    if (diagRefreshBtn) diagRefreshBtn.onclick = async () => {
      diagRefreshBtn.disabled = true;
      try {
        const [newSt, newDiag, newScenes, newMovies] = await Promise.all([
          this.api("get_init_state").catch(() => st),
          this.api("get_diagnostics").catch(() => null),
          this.api("wp_scenes_list").catch(() => []),
          this.api("wp_movies_info").catch(() => null),
        ]);
        if (!isStillSettings()) return;
        const nextInfo = this._formatDiagRows(newDiag, newSt, newScenes, newMovies);
        const body = document.getElementById("sDiagBody");
        const pill = document.getElementById("sDiagPill");
        if (body) body.innerHTML = renderDiagHtml(nextInfo);
        if (pill) {
          pill.textContent = nextInfo.hasDiag ? "Всё проверено" : "Базовый режим";
          pill.classList.toggle("pill-ok", nextInfo.hasDiag);
        }
        this.toast("Диагностика обновлена", "ok");
      } catch (err) {
        this.toast(`Не удалось обновить диагностику: ${this.errText(err)}`, "err");
      } finally {
        if (isStillSettings() && diagRefreshBtn.isConnected) diagRefreshBtn.disabled = false;
      }
    };

    const saveBtn = document.getElementById("sSaveBtn");
    const saveStatus = document.getElementById("sSaveStatus");
    if (saveBtn) saveBtn.onclick = async () => {
      const snowEl = document.getElementById("sSnow");
      const autoEl = document.getElementById("sAutostart");
      const trayEl = document.getElementById("sTray");
      const clipEl = document.getElementById("sClip");
      const alertsEl = document.getElementById("sAlerts");
      const gpuEl = document.getElementById("sGpuAlert");
      const bkEl = document.getElementById("sBackupKeep");

      const snowOn = snowEl ? snowEl.checked : true;
      const autoOn = autoEl ? autoEl.checked : false;
      const rawGpu = parseInt((gpuEl && gpuEl.value) || "80", 10);
      const rawBk = parseInt((bkEl && bkEl.value) || "10", 10);
      const nextGpu = Math.max(60, Math.min(95, Number.isFinite(rawGpu) ? rawGpu : 80));
      const nextBk = Math.max(1, Math.min(50, Number.isFinite(rawBk) ? rawBk : 10));
      if (gpuEl) gpuEl.value = String(nextGpu);
      if (bkEl) bkEl.value = String(nextBk);

      const prevSnow = !(this.state && this.state.settings && this.state.settings.app_snow_enabled === false);
      saveBtn.disabled = true;
      if (saveStatus) saveStatus.textContent = "Сохранение…";
      try {
        const [r, ar] = await Promise.all([
          this.api("update_settings", {
            minimize_to_tray: Boolean(trayEl && trayEl.checked),
            clipboard_capture: Boolean(clipEl && clipEl.checked),
            alerts_enabled: Boolean(alertsEl && alertsEl.checked),
            app_snow_enabled: snowOn,
            gpu_temp_alert: nextGpu,
            backup_keep_count: nextBk,
          }),
          this.api("set_autostart", autoOn),
        ]);
        if (!isStillSettings()) return;
        if (r && r.ok) {
          if (this.state) {
            this.state.settings = r.settings;
            this.state.autostart_enabled = ar && ar.ok ? ar.enabled : autoOn;
          }
          this.syncSnowState(snowOn, prevSnow !== snowOn);
          if (ar && !ar.ok) {
            if (saveStatus) saveStatus.textContent = "Частично сохранено";
            this.toast(ar.error || "Не удалось обновить автозапуск", "err");
          } else {
            const hhmm = new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
            if (saveStatus) saveStatus.textContent = `Сохранено в ${hhmm}`;
            this.toast("Настройки сохранены", "ok");
          }
        } else {
          if (saveStatus) saveStatus.textContent = "Ошибка сохранения";
          this.toast((r && r.error) || "Не удалось сохранить настройки", "err");
        }
      } catch (err) {
        if (saveStatus) saveStatus.textContent = "Ошибка сохранения";
        this.toast(`Ошибка: ${this.errText(err)}`, "err");
      } finally {
        if (isStillSettings() && saveBtn.isConnected) saveBtn.disabled = false;
      }
    };

    const bindOpenFolder = (id, kind, label) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.onclick = async () => {
        try {
          const r = await this.api("open_folder", kind);
          if (r && r.ok === false) this.toast(r.error || `Не удалось открыть: ${label}`, "err");
        } catch (err) {
          this.toast(`Не удалось открыть ${label}: ${this.errText(err)}`, "err");
        }
      };
    };
    bindOpenFolder("sOpenVault", "vault", "Второй мозг");
    bindOpenFolder("sOpenExports", "exports", "папку экспорта");
    bindOpenFolder("sOpenWp", "wallpapers", "папку обоев");
    bindOpenFolder("sOpenRoot", "root", "папку программы");

    const pickVaultBtn = document.getElementById("sPickVault");
    if (pickVaultBtn) pickVaultBtn.onclick = async () => {
      try {
        const r = await this.api("vault_choose_dir");
        if (r && r.ok) {
          this.toast("Папка Второго мозга изменена", "ok");
          if (isStillSettings()) await this.renderSettings(host, this._navSeq);
        } else if (r && !r.cancelled && r.error) {
          this.toast(r.error, "err");
        }
      } catch (err) {
        this.toast(`Ошибка: ${this.errText(err)}`, "err");
      }
    };
  },

  async boot() {
    if (this._booted) return;
    this._booted = true;
    this._installGlobalErrorHandlers();

    document.querySelectorAll(".nav-btn[data-page]").forEach((btn) => {
      btn.onclick = () => this.navigate(btn.dataset.page);
    });
    document.querySelectorAll(".sidebar .theme-chip").forEach((chip) => {
      chip.onclick = async () => {
        const t = chip.dataset.t;
        this.applyTheme(t);
        try {
          const r = await this.api("update_settings", { theme: t });
          if (r && r.ok && this.state) this.state.settings = r.settings;
        } catch (err) {
          this.toast(`Тема включена, но не сохранилась: ${this.errText(err)}`, "err");
        }
      };
    });

    const btnCheckUpd = document.getElementById("btnCheckUpdate");
    const btnApplyUpd = document.getElementById("btnApplyUpdate");
    const updStatus = document.getElementById("sidebarUpdStatus");
    const setUpdStatus = (text, cls = "") => {
      if (!updStatus) return;
      updStatus.textContent = text;
      updStatus.className = `sidebar-upd-status${cls ? " " + cls : ""}`;
    };
    this._setUpdStatus = setUpdStatus;
    this.closeUpdateModal = () => {
      const old = document.getElementById("updResultModal");
      if (old) old.remove();
      if (this._updEscHandler) {
        document.removeEventListener("keydown", this._updEscHandler);
        this._updEscHandler = null;
      }
    };
    this.showUpdateResultModal = (r) => {
      this.closeUpdateModal();
      const backdrop = document.createElement("div");
      backdrop.id = "updResultModal";
      backdrop.className = "upd-modal-backdrop";
      backdrop.setAttribute("role", "dialog");
      backdrop.setAttribute("aria-modal", "true");

      const ok = Boolean(r && r.ok);
      const hasUpd = Boolean(ok && r.has_update);
      const icoName = !ok ? "warn" : (hasUpd ? "refresh" : "check");
      const icoCls = !ok ? "is-err" : (hasUpd ? "is-new" : "is-ok");
      const title = !ok
        ? "Не удалось проверить обновления"
        : hasUpd
          ? "Есть свежие обновления!"
          : "Приложение обновлено до последней версии";
      const isRelease = Boolean(r && r.latest_version);
      const sub = !ok
        ? "Попробуй ещё раз чуть позже"
        : hasUpd
          ? (isRelease && r.asset_size_mb > 0
              ? `Доступна v${this.esc(r.latest_version)} (${this.esc(r.asset_size_mb)} МБ) · у тебя v${this.esc(r.version || "1.1.0")}`
              : r.remote_behind > 0
                ? `Новых коммитов в Git: ${r.remote_behind}`
                : `На диске есть незагруженные правки (${r.changed_count} файл.)`)
          : isRelease
            ? `Установлена последняя версия v${this.esc(r.version || "1.1.0")}`
            : `Версия v${this.esc(r.version || "1.1.0")} совпадает с файлами на диске`;

      const files = Array.isArray(r && r.changed_files) ? r.changed_files : [];
      const extraCount = Math.max(0, Number((r && r.changed_count) || 0) - files.length);
      const relNotes = isRelease && r.release_notes ? String(r.release_notes).trim() : "";
      const filesHtml = hasUpd && files.length
        ? `<div class="upd-file-list">${files.map((f) => `<div class="upd-file-item">${this.esc(f)}</div>`).join("")}${extraCount > 0 ? `<div class="upd-file-item" style="color:var(--muted)">…и ещё ${extraCount} файл.</div>` : ""}</div>`
        : (hasUpd && relNotes
            ? `<div class="upd-file-list"><div class="upd-file-item" style="font-family:inherit;white-space:pre-wrap">${this.esc(relNotes)}</div></div>`
            : "");

      const noteText = !ok
        ? ((r && r.error) || "Ошибка при обращении к проверке обновлений.")
        : hasUpd
          ? (isRelease
              ? "Нажми «Обновить сейчас» — приложение само скачает архив, сохранит твои настройки и заметки, заменит файлы и перезапустится."
              : "Нажми «Обновить сейчас», чтобы проверить синтаксис и перезапустить «Командный центр» со свежей версией.")
          : (r.remote_configured && r.remote_note)
            ? r.remote_note
            : "Git-репозиторий не подключён — проверка честно сравнила запущенное приложение со всеми файлами на диске.";

      const metaHtml = ok
        ? `<div class="upd-modal-meta">
            <div class="upd-meta-cell"><div class="upd-meta-lbl">У тебя</div><div class="upd-meta-val">v${this.esc(r.version || "1.1.0")}</div></div>
            <div class="upd-meta-cell"><div class="upd-meta-lbl">${isRelease ? "Последняя" : "Файлов"}</div><div class="upd-meta-val">${isRelease ? `v${this.esc(r.latest_version)}` : this.esc(r.checked_files ?? "—")}</div></div>
            <div class="upd-meta-cell"><div class="upd-meta-lbl">Проверено</div><div class="upd-meta-val">${this.esc(r.checked_at || "—")}</div></div>
          </div>`
        : "";

      backdrop.innerHTML = `
        <div class="upd-modal">
          <div class="upd-modal-head">
            <div class="upd-modal-title-wrap">
              <div class="upd-modal-ico ${icoCls}">${this.icon(icoName, "cc-ico-only")}</div>
              <div>
                <div class="upd-modal-title">${this.esc(title)}</div>
                <div class="upd-modal-sub">${this.esc(sub)}</div>
              </div>
            </div>
            <button type="button" class="upd-modal-close" id="updModalCloseBtn" aria-label="Закрыть">${this.icon("close", "cc-ico-inline")}</button>
          </div>
          ${metaHtml}
          ${filesHtml}
          <div class="upd-modal-note">${this.esc(noteText)}</div>
          <div class="upd-modal-actions">
            ${hasUpd ? `<button type="button" class="btn btn-sm" id="updModalLaterBtn">Позже</button><button type="button" class="btn btn-sm btn-primary" id="updModalApplyBtn">${this.icon("refresh", "cc-ico-inline")}<span>Обновить сейчас</span></button>` : `<button type="button" class="btn btn-sm btn-primary" id="updModalOkBtn">Понятно</button>`}
          </div>
        </div>
      `;
      document.body.appendChild(backdrop);

      const close = () => this.closeUpdateModal();
      backdrop.addEventListener("click", (e) => { if (e.target === backdrop) close(); });
      document.getElementById("updModalCloseBtn")?.addEventListener("click", close);
      document.getElementById("updModalOkBtn")?.addEventListener("click", close);
      document.getElementById("updModalLaterBtn")?.addEventListener("click", close);
      document.getElementById("updModalApplyBtn")?.addEventListener("click", async (e) => {
        const b = e.currentTarget;
        b.disabled = true;
        close();
        await this.applyUpdatesInteractive();
      });
      this._updEscHandler = (e) => { if (e.key === "Escape") close(); };
      document.addEventListener("keydown", this._updEscHandler);
    };

    this.checkUpdatesInteractive = async (triggerBtn = null) => {
      if (btnCheckUpd && btnCheckUpd.disabled) return;
      if (btnCheckUpd) btnCheckUpd.disabled = true;
      if (triggerBtn && triggerBtn !== btnCheckUpd) triggerBtn.disabled = true;
      setUpdStatus("Проверяю…");
      try {
        const r = await this.api("check_app_updates");
        if (r && r.ok) {
          if (r.has_update) {
            if (btnApplyUpd) btnApplyUpd.classList.add("has-update");
            const n = r.latest_version ? `v${r.latest_version}` : (r.remote_behind > 0 ? `${r.remote_behind} в Git` : `${r.changed_count} файл.`);
            setUpdStatus(`Есть обновление (${n})`, "is-new");
          } else {
            if (btnApplyUpd) btnApplyUpd.classList.remove("has-update");
            setUpdStatus(`Актуально · ${r.checked_at || ""}`);
          }
          this.showUpdateResultModal(r);
        } else {
          setUpdStatus("Не удалось проверить", "is-err");
          this.showUpdateResultModal(r || { ok: false, error: "Ошибка проверки обновлений" });
        }
      } catch (err) {
        setUpdStatus("Ошибка проверки", "is-err");
        this.showUpdateResultModal({ ok: false, error: this.errText(err) });
      } finally {
        if (btnCheckUpd) btnCheckUpd.disabled = false;
        if (triggerBtn && triggerBtn !== btnCheckUpd) triggerBtn.disabled = false;
      }
    };

    this.applyUpdatesInteractive = async () => {
      if (btnApplyUpd && btnApplyUpd.disabled) return;
      if (btnApplyUpd) btnApplyUpd.disabled = true;
      if (btnCheckUpd) btnCheckUpd.disabled = true;
      setUpdStatus("Проверяю и обновляю…");
      try {
        const r = await this.api("apply_app_update");
        if (r && r.ok) {
          setUpdStatus("Перезапуск…", "is-new");
          this.toast(r.message || "Перезапускаю со свежей версией…", "ok");
        } else {
          setUpdStatus("Ошибка обновления", "is-err");
          this.toast((r && r.error) || "Не удалось обновить", "err");
          if (btnApplyUpd) btnApplyUpd.disabled = false;
          if (btnCheckUpd) btnCheckUpd.disabled = false;
        }
      } catch (err) {
        setUpdStatus("Ошибка обновления", "is-err");
        this.toast(`Ошибка: ${this.errText(err)}`, "err");
        if (btnApplyUpd) btnApplyUpd.disabled = false;
        if (btnCheckUpd) btnCheckUpd.disabled = false;
      }
    };

    if (btnCheckUpd) btnCheckUpd.onclick = () => this.checkUpdatesInteractive(btnCheckUpd);
    if (btnApplyUpd) btnApplyUpd.onclick = () => this.applyUpdatesInteractive();

    try {
      this.state = await this.api("get_init_state");
      this.applyTheme((this.state && this.state.settings && this.state.settings.theme) || "oled");
      this.syncSnowState(!(this.state && this.state.settings && this.state.settings.app_snow_enabled === false), false);
      window.CC_FESTIVE?.initSnowCanvas?.();
      window.CC_FESTIVE?.injectStaticSnow?.();
      await this.navigate("home");
      // Gentle one-shot background check on startup (silent if already up to date)
      window.setTimeout(async () => {
        try {
          const r = await this.api("check_app_updates");
          if (r && r.ok && r.has_update) {
            if (btnApplyUpd) btnApplyUpd.classList.add("has-update");
            const tag = r.latest_version ? `v${r.latest_version}` : `${r.changed_count} файл.`;
            setUpdStatus(`Есть обновление (${tag})`, "is-new");
            this.toast(r.latest_version ? `Доступна новая версия v${r.latest_version} — нажми «Обновить»` : "Есть свежие правки — нажми «Обновить»", "ok");
          }
        } catch {}
      }, 4500);
    } catch (e) {
      window.CC_FESTIVE?.initSnowCanvas?.();
      window.CC_FESTIVE?.injectStaticSnow?.();
      const host = document.getElementById("pageHost");
      if (host) {
        host.innerHTML = `<div class="card"><div class="card-title" style="color:var(--danger)">Не удалось запустить Командный центр</div><div class="card-muted">${this.esc(this.errText(e))}</div></div>`;
      }
    }
  },
});

window.addEventListener("pywebviewready", () => {
  window.CC.boot();
});
