/* Command Center — Daily Comfort Power UX, Ctrl+K Palette, Shortcuts, Timer Mini-Pill & Modals
 * Exports window.CC_COMFORT = { init, openPalette, closePalette, openHelp, closeHelp, confirm, syncTimerPill, startTimerPreset }
 * Pure DOM + monochrome SVG icons + full keyboard navigation + Russian/English keyboard layout safe.
 */
(() => {
  "use strict";

  const PAGE_SHORTCUTS = [
    { page: "home", digit: "1", icon: "home", label: "Главная", desc: "Часы, сводка ПК, активные обои и быстрая мысль", keywords: "home main dashboard главная дашборд старт часы" },
    { page: "wallpapers", digit: "2", icon: "image", label: "Обои", desc: "5 живых пиксель-сцен, 30-мин фильм, 2K + 9:16 и расписание", keywords: "wallpapers live pixel movie обои живые календарь 2k 9:16 фильм сцены расписание" },
    { page: "monitor", digit: "3", icon: "monitor", label: "Монитор ПК", desc: "CPU, GPU, ОЗУ, графики, пики и процессы", keywords: "monitor cpu gpu ram processes монитор пк процессы нагрузка температура пики" },
    { page: "media", digit: "4", icon: "clapper", label: "Клипы и мемы", desc: "Обрезка, сжатие под Discord, GIF и мемы", keywords: "media clips memes discord gif video клипы мемы видео сжать обрезать" },
    { page: "vault", digit: "5", icon: "brain", label: "Второй мозг", desc: "Канбан, ежедневник, входящие и заметки .md", keywords: "vault second brain kanban notes daily inbox второй мозг канбан заметки ежедневник" },
    { page: "launcher", digit: "6", icon: "gamepad", label: "Игры и действия", desc: "Лаунчер игр, программ и быстрые команды Windows", keywords: "launcher games actions игры лаунчер программы команды быстрые" },
    { page: "tools", digit: "7", icon: "note", label: "Заметки и буфер", desc: "Быстрые заметки, таймер фокуса и история буфера", keywords: "tools notes timer clipboard заметки таймер фокус буфер обмена" },
    { page: "settings", digit: "8", icon: "settings", label: "Настройки", desc: "Автозапуск, трей, снег, порог GPU, папки и диагностика", keywords: "settings config preferences diagnostics настройки автозапуск трей снег диагностика папки" },
  ];

  const THEMES = [
    { id: "oled", label: "Чёрный OLED", desc: "Чистый чёрный #000000 без засветки", keywords: "theme oled black amoled тема черный чёрный олед" },
    { id: "crimson", label: "Алый", desc: "Обсидиан + неоновый алый акцент", keywords: "theme crimson red neon тема алый красный неон" },
    { id: "indigo", label: "Индиго", desc: "Полночный фиолет + бирюза", keywords: "theme indigo violet purple тема индиго фиолет" },
    { id: "arctic", label: "Лёд", desc: "Арктический синий + зимний снег", keywords: "theme arctic ice blue snow тема лед лёд зима" },
  ];

  const TIMER_PRESETS = [
    { sec: 5 * 60, label: "5 мин перерыв", short: "Перерыв", desc: "Короткая пауза, размяться и отвести взгляд", keywords: "timer break 5 мин перерыв пауза таймер" },
    { sec: 15 * 60, label: "15 мин разминка", short: "Разминка", desc: "Быстрый спринт без лишних отвлечений", keywords: "timer sprint 15 мин разминка спринт таймер" },
    { sec: 25 * 60, label: "25 мин фокус", short: "Фокус", desc: "Классический фокус-блок для дел и фокуса", keywords: "timer focus pomodoro 25 мин фокус помодоро таймер" },
    { sec: 45 * 60, label: "45 мин глубокая работа", short: "Глубокая работа", desc: "Плотный подход на большую задачу", keywords: "timer deep 45 мин глубокая работа сессия таймер" },
    { sec: 60 * 60, label: "60 мин сессия", short: "Сессия 60 мин", desc: "Часовая сессия с мягким сигналом в конце", keywords: "timer hour 60 мин час сессия таймер" },
  ];

  // Crisp local monochrome SVG fallbacks for icons not yet guaranteed in icons.js
  const FALLBACK_SVG = {
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    play: '<path d="M8 5.5v13l11-6.5L8 5.5Z"/>',
    pause: '<rect x="6.5" y="4.5" width="3.8" height="15" rx="1"/><rect x="13.7" y="4.5" width="3.8" height="15" rx="1"/>',
    stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>',
    close: '<path d="M6 6l12 12"/><path d="M18 6 6 18"/>',
    keyboard: '<rect x="2.5" y="5.5" width="19" height="13" rx="2.5"/><path d="M6.5 9.5h.01"/><path d="M10 9.5h.01"/><path d="M13.5 9.5h.01"/><path d="M17 9.5h.01"/><path d="M7.5 14h9"/>',
    timer: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9.5v4l2.5 1.5"/><path d="M9.5 2.5h5"/><path d="M12 2.5v3"/>',
    ban: '<circle cx="12" cy="12" r="8.5"/><path d="m6.2 6.2 11.6 11.6"/>',
    sparkles: '<path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3Z"/>',
    film: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M7.5 4.5v15"/><path d="M16.5 4.5v15"/><path d="M3 10h18"/>',
    note: '<path d="M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5l-5-5Z"/><path d="M14 3.5v5h5"/><path d="M8.5 12.5h7"/><path d="M8.5 16h4.5"/>',
    rocket: '<path d="M14.5 3.5c3.2 0 6 .8 6 6 0 4-3.8 7.5-7.5 9.2l-3.7-3.7C11 11.3 14.5 7.5 14.5 3.5Z"/><circle cx="15" cy="9" r="1.3"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4.2l2 2H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/>',
  };

  const state = {
    initialized: false,
    navWrapped: false,
    palOpen: false,
    palActiveIdx: 0,
    palFiltered: [],
    palItems: [],
    palVaultItems: [],
    palVaultQuery: "",
    palVaultLoading: false,
    palVaultTimer: null,
    palVaultSeq: 0,
    palDataSeq: 0,
    palLastFocus: null,
    palLiveKnown: null,
    palLiveMode: "",
    palLiveScene: "",
    palLiveStartSec: 0,
    palScenes: [],
    palMovies: null,
    palLauncher: [],
    palIgnoreMouseUntil: 0,
    helpOpen: false,
    helpLastFocus: null,
    cfmResolve: null,
    cfmLastFocus: null,
    pageAnimTimer: null,
    rangeRaf: 0,
    rangeObserver: null,
    timerPoll: null,
    timerSig: "",
    audioCtx: null,
    els: {},
  };

  function cc() {
    return window.CC || null;
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function iconSvg(name, extraCls = "") {
    try {
      const api = window.CC_ICONS;
      if (api && typeof api.svg === "function") {
        const out = api.svg(name, extraCls);
        if (out) return out;
      }
    } catch {}
    const body = FALLBACK_SVG[name] || FALLBACK_SVG.rocket;
    return `<svg class="cc-ico${extraCls ? " " + extraCls : ""}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  }

  function toast(msg, kind = "info") {
    const app = cc();
    if (app && typeof app.toast === "function") app.toast(msg, kind);
  }

  function isEditableTarget(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
    if (el.isContentEditable) return true;
    return Boolean(
      el.closest &&
        el.closest("input, textarea, select, [contenteditable='true'], [contenteditable='']")
    );
  }

  function getActiveTheme() {
    return document.documentElement.getAttribute("data-theme") || "oled";
  }

  function isSnowOn() {
    const app = cc();
    if (app && app.state && app.state.settings && typeof app.state.settings.app_snow_enabled === "boolean") {
      return app.state.settings.app_snow_enabled;
    }
    return document.documentElement.dataset.snow !== "off";
  }

  function getCachedLiveState() {
    if (typeof state.palLiveKnown === "boolean") return state.palLiveKnown;
    const app = cc();
    if (app && app.state && app.state.settings && app.state.settings.live_wallpaper) {
      return Boolean(app.state.settings.live_wallpaper.enabled);
    }
    return false;
  }

  function getCachedLiveMeta() {
    const app = cc();
    const cfg = (app && app.state && app.state.settings && app.state.settings.live_wallpaper) || {};
    return {
      running: getCachedLiveState(),
      mode: state.palLiveMode || String(cfg.mode || "movie"),
      pixelScene: state.palLiveScene || String(cfg.pixel_scene || ""),
      startSec: Number.isFinite(state.palLiveStartSec) ? state.palLiveStartSec : Number(cfg.start_sec || 0),
    };
  }

  function fmtTimer(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  // ── Page enter transition & range slider fill ─────────────────────────────
  function paintRangeFill(el) {
    if (!el || el.tagName !== "INPUT" || el.type !== "range") return;
    const min = Number(el.min !== "" ? el.min : 0);
    const max = Number(el.max !== "" ? el.max : 100);
    const val = Number(el.value !== "" ? el.value : min);
    const pct = max > min ? Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100)) : 0;
    el.style.setProperty("--cc-range-pct", `${pct.toFixed(1)}%`);
  }

  function paintAllRanges(root = document) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('input[type="range"]').forEach(paintRangeFill);
  }

  function scheduleRangePaint() {
    if (state.rangeRaf) return;
    state.rangeRaf = requestAnimationFrame(() => {
      state.rangeRaf = 0;
      paintAllRanges(document.getElementById("pageHost") || document);
    });
  }

  function triggerPageEnter() {
    const host = document.getElementById("pageHost");
    if (!host) return;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    host.classList.remove("cc-page-enter");
    void host.offsetWidth;
    host.classList.add("cc-page-enter");
    if (state.pageAnimTimer) clearTimeout(state.pageAnimTimer);
    state.pageAnimTimer = setTimeout(() => {
      host.classList.remove("cc-page-enter");
      state.pageAnimTimer = null;
    }, 200);
  }

  function wrapNavigateOnce() {
    const app = cc();
    if (!app || typeof app.navigate !== "function" || state.navWrapped) return;
    if (app.navigate._ccComfortWrapped) {
      state.navWrapped = true;
      return;
    }
    const orig = app.navigate.bind(app);
    const wrapped = async function (page, ...rest) {
      const res = await orig(page, ...rest);
      if (app.page === page) {
        triggerPageEnter();
        scheduleRangePaint();
        syncTimerPill(true);
      }
      return res;
    };
    wrapped._ccComfortWrapped = true;
    app.navigate = wrapped;
    state.navWrapped = true;
  }

  // ── Home / Settings / Tools live UI sync helpers ──────────────────────────
  function syncHomeLiveUi(running) {
    const pill = document.getElementById("hcLivePill");
    if (pill) {
      pill.classList.toggle("pill-ok", Boolean(running));
      pill.textContent = running ? "● Живые" : "Статика";
    }
    const btn = document.getElementById("hcLiveBtn");
    if (btn) {
      btn.classList.toggle("btn-ok", Boolean(running));
      btn.setAttribute("aria-pressed", String(Boolean(running)));
      const dot = btn.querySelector(".hc-dot");
      if (dot) dot.style.opacity = running ? "0.95" : "0.28";
    }
  }

  function syncSnowUi(on) {
    const btn = document.getElementById("hcSnowBtn");
    if (btn) {
      btn.classList.toggle("btn-primary", on);
      btn.setAttribute("aria-pressed", String(on));
      btn.title = on ? "Смести снег" : "Вернуть снег";
      const dot = btn.querySelector(".hc-dot");
      if (dot) dot.style.opacity = on ? "0.95" : "0.28";
    }
    const lbl = document.getElementById("hcSnowLabel");
    if (lbl) lbl.innerHTML = `${iconSvg(on ? "snow" : "brush", "cc-ico-inline")}Снег`;
    const sSnow = document.getElementById("sSnow");
    if (sSnow) sSnow.checked = on;
  }

  function refreshCurrentPageSafely(targets = ["home", "wallpapers"]) {
    const app = cc();
    if (!app || !targets.includes(app.page)) return;
    if (app.page === "home") {
      const ta = document.getElementById("quickInboxTxt");
      if (ta && (ta.value.trim() || document.activeElement === ta)) return;
    }
    app.navigate(app.page);
  }

  function syncToolsTimerUi() {
    const app = cc();
    if (!app || !app.activeTimer) return;
    const t = app.activeTimer;
    const total = Math.max(1, Number(t.total) || 1500);
    const rem = Math.max(0, Number(t.remaining) || 0);
    const pct = Math.max(0, Math.min(100, (rem / total) * 100));

    const disp = document.getElementById("tmDisplay");
    if (disp) disp.textContent = fmtTimer(rem);

    const bar = document.getElementById("tmBar");
    if (bar) {
      bar.style.width = `${t.done ? 100 : pct}%`;
      bar.classList.toggle("is-paused", !t.running && !t.done && rem < total && rem > 0);
      bar.classList.toggle("is-done", Boolean(t.done));
    }

    const btn = document.getElementById("tmToggle");
    if (btn) btn.innerHTML = t.running ? `${iconSvg("pause", "cc-ico-inline")}Пауза` : `${iconSvg("play", "cc-ico-inline")}Старт`;

    const st = document.getElementById("tmStatus");
    if (st) {
      st.classList.toggle("is-run", Boolean(t.running));
      st.classList.toggle("is-done", Boolean(t.done));
      st.textContent = t.done ? "Готово" : (t.running ? "Идёт" : (rem < total && rem > 0 ? "Пауза" : "Готов"));
    }

    const lblEl = document.getElementById("tmLabel");
    if (lblEl && document.activeElement !== lblEl && t.label) {
      lblEl.value = t.label;
    }

    document.querySelectorAll("[data-preset]").forEach((pb) => {
      pb.classList.toggle("active", parseInt(pb.dataset.preset, 10) === t.total);
    });
  }

  // ── Shared Timer Controls & Persistent Mini-Pill ──────────────────────────
  function ensureAudioCtx() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!state.audioCtx || state.audioCtx.state === "closed") {
        state.audioCtx = new Ctx();
      }
      if (state.audioCtx.state === "suspended") {
        state.audioCtx.resume().catch(() => {});
      }
      return state.audioCtx;
    } catch {
      return null;
    }
  }

  function playGentleChime() {
    const ctx = ensureAudioCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const notes = [
        { freq: 523.25, t: 0.0, dur: 1.05, gain: 0.09 },
        { freq: 659.25, t: 0.14, dur: 1.15, gain: 0.08 },
        { freq: 783.99, t: 0.28, dur: 1.35, gain: 0.08 },
      ];
      notes.forEach(({ freq, t, dur, gain }) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + t);
        g.gain.setValueAtTime(0.0001, now + t);
        g.gain.exponentialRampToValueAtTime(gain, now + t + 0.025);
        g.gain.exponentialRampToValueAtTime(0.0001, now + t + dur);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now + t);
        osc.stop(now + t + dur + 0.05);
      });
    } catch {}
  }

  function startTimerPreset(seconds, label = "Фокус") {
    const app = cc();
    if (!app) return;
    if (!app.activeTimer) {
      app.activeTimer = { remaining: 0, total: 0, running: false, interval: null, label: "Фокус", done: false, sound: true };
    }
    const t = app.activeTimer;
    const sec = Math.max(1, Math.min(240 * 60, Math.round(Number(seconds) || 1500)));
    if (typeof t.sound !== "boolean") t.sound = true;
    if (t.sound) ensureAudioCtx();
    if (t.interval) clearInterval(t.interval);

    t.total = sec;
    t.remaining = sec;
    t.label = String(label || "Фокус").trim() || "Фокус";
    t.done = false;
    t.running = true;

    t.interval = setInterval(() => {
      if (!t.running) return;
      t.remaining = Math.max(0, t.remaining - 1);
      if (t.remaining <= 0) {
        clearInterval(t.interval);
        t.interval = null;
        t.running = false;
        t.done = true;
        if (t.sound !== false) playGentleChime();
        toast(`Таймер «${t.label || "Фокус"}» завершён`, "ok");
      }
      syncToolsTimerUi();
      syncTimerPill(true);
    }, 1000);

    syncToolsTimerUi();
    syncTimerPill(true);
    toast(`Таймер запущен: ${fmtTimer(sec)} — ${t.label}`, "ok");
  }

  function toggleTimerPause() {
    const app = cc();
    if (!app || !app.activeTimer) return;
    const t = app.activeTimer;
    if (t.done) {
      startTimerPreset(t.total || 1500, t.label || "Фокус");
      return;
    }
    if (!t.interval) {
      const rem = t.remaining > 0 ? t.remaining : (t.total || 1500);
      const total = Math.max(rem, t.total || rem);
      if (t.sound !== false) ensureAudioCtx();
      t.total = total;
      t.remaining = rem;
      t.done = false;
      t.running = true;
      t.interval = setInterval(() => {
        if (!t.running) return;
        t.remaining = Math.max(0, t.remaining - 1);
        if (t.remaining <= 0) {
          clearInterval(t.interval);
          t.interval = null;
          t.running = false;
          t.done = true;
          if (t.sound !== false) playGentleChime();
          toast(`Таймер «${t.label || "Фокус"}» завершён`, "ok");
        }
        syncToolsTimerUi();
        syncTimerPill(true);
      }, 1000);
    } else {
      t.running = !t.running;
    }
    syncToolsTimerUi();
    syncTimerPill(true);
  }

  function stopTimer() {
    const app = cc();
    if (!app || !app.activeTimer) return;
    const t = app.activeTimer;
    if (t.interval) clearInterval(t.interval);
    t.interval = null;
    t.running = false;
    t.done = false;
    t.remaining = t.total || 1500;
    syncToolsTimerUi();
    syncTimerPill(true);
  }

  function ensureTimerPillDom() {
    if (state.els.timerPill) return;
    const pill = document.createElement("div");
    pill.id = "ccTimerPill";
    pill.className = "cc-timer-pill";
    pill.hidden = true;
    pill.setAttribute("role", "status");
    pill.setAttribute("aria-live", "off");
    pill.innerHTML = `
      <button type="button" class="cc-timer-jump" id="ccTimerJump" title="Открыть таймер в разделе «Заметки и буфер»">
        <span class="cc-timer-dot" aria-hidden="true"></span>
        <span class="cc-timer-clock" id="ccTimerClock">25:00</span>
        <span class="cc-timer-lbl" id="ccTimerLbl">Фокус</span>
      </button>
      <div class="cc-timer-acts">
        <button type="button" class="cc-timer-btn" id="ccTimerPause" title="Пауза / Продолжить" aria-label="Пауза">${iconSvg("pause")}</button>
        <button type="button" class="cc-timer-btn is-stop" id="ccTimerStop" title="Остановить таймер" aria-label="Остановить">${iconSvg("stop")}</button>
      </div>
      <div class="cc-timer-bar" aria-hidden="true"><div class="cc-timer-bar-fill" id="ccTimerFill"></div></div>
    `;
    document.body.appendChild(pill);

    state.els.timerPill = pill;
    state.els.timerClock = pill.querySelector("#ccTimerClock");
    state.els.timerLbl = pill.querySelector("#ccTimerLbl");
    state.els.timerPause = pill.querySelector("#ccTimerPause");
    state.els.timerStop = pill.querySelector("#ccTimerStop");
    state.els.timerFill = pill.querySelector("#ccTimerFill");

    pill.querySelector("#ccTimerJump").addEventListener("click", () => {
      const app = cc();
      if (app && typeof app.navigate === "function") app.navigate("tools");
    });
    state.els.timerPause.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleTimerPause();
    });
    state.els.timerStop.addEventListener("click", (e) => {
      e.stopPropagation();
      stopTimer();
    });
  }

  function syncTimerPill(force = false) {
    if (document.hidden && !force) return;
    const app = cc();
    const t = app && app.activeTimer ? app.activeTimer : null;
    if (!t) {
      if (state.els.timerPill && !state.els.timerPill.hidden) state.els.timerPill.hidden = true;
      return;
    }

    const total = Math.max(0, Number(t.total) || 0);
    const rem = Math.max(0, Number(t.remaining) || 0);
    const running = Boolean(t.running);
    const done = Boolean(t.done);
    const pausedMid = !running && !done && total > 0 && rem > 0 && rem < total;
    const show = running || pausedMid || done;
    const label = String(t.label || "Фокус").trim() || "Фокус";
    const sig = `${show ? 1 : 0}|${running ? 1 : 0}|${done ? 1 : 0}|${Math.round(rem)}|${Math.round(total)}|${label}`;

    if (!force && sig === state.timerSig) return;
    state.timerSig = sig;

    if (!show) {
      if (state.els.timerPill) state.els.timerPill.hidden = true;
      return;
    }

    ensureTimerPillDom();
    const pill = state.els.timerPill;
    pill.hidden = false;
    pill.classList.toggle("is-paused", pausedMid);
    pill.classList.toggle("is-done", done);
    state.els.timerClock.textContent = done ? "Готово" : fmtTimer(rem);
    state.els.timerLbl.textContent = label;
    state.els.timerPause.innerHTML = iconSvg(running ? "pause" : "play");
    state.els.timerPause.title = running ? "Пауза" : (done ? "Запустить заново" : "Продолжить");
    state.els.timerPause.setAttribute("aria-label", state.els.timerPause.title);
    const pct = done ? 100 : (total > 0 ? Math.max(0, Math.min(100, (rem / total) * 100)) : 0);
    state.els.timerFill.style.width = `${pct.toFixed(1)}%`;
  }

  // ── Command implementations ───────────────────────────────────────────────
  async function runThemeSwitch(themeId, label) {
    const app = cc();
    if (!app) return;
    app.applyTheme(themeId);
    try {
      const r = await app.api("update_settings", { theme: themeId });
      if (r && r.ok && app.state) app.state.settings = r.settings;
      toast(`Тема: ${label}`, "ok");
    } catch (err) {
      toast(`Тема изменена локально (${err && err.message ? err.message : err})`, "info");
    }
  }

  async function runRandomPair() {
    const app = cc();
    if (!app) return;
    try {
      let pair = null;
      try {
        const rp = await app.api("wp_random_pair");
        if (rp && (rp.primary || rp.secondary)) pair = rp;
      } catch {}

      if (!pair) {
        const list = await app.api("wp_list");
        const items = (list && list.items) || [];
        const s = (list && list.settings) || (app.state && app.state.settings) || {};
        const pickFrom = (arr, cur) => {
          if (!arr.length) return "";
          const pool = arr.length > 1 ? arr.filter((i) => i.filename !== cur) : arr;
          return pool[Math.floor(Math.random() * pool.length)].filename;
        };
        pair = {
          primary: pickFrom(items.filter((i) => i.orientation === "landscape"), s.primary_wallpaper || ""),
          secondary: pickFrom(items.filter((i) => i.orientation === "portrait"), s.secondary_wallpaper || ""),
        };
      }

      if (!pair.primary && !pair.secondary) {
        toast("В коллекции пока нет обоев", "err");
        return;
      }
      const ap = await app.api("wp_apply", pair.primary || null, pair.secondary || null);
      if (!ap || !ap.ok) {
        toast((ap && ap.error) || "Не удалось применить пару обоев", "err");
        return;
      }
      if (app.state && app.state.settings) {
        if (pair.primary) app.state.settings.primary_wallpaper = pair.primary;
        if (pair.secondary) app.state.settings.secondary_wallpaper = pair.secondary;
      }
      if (ap.we_running) {
        toast("Новая пара применена, но её перекрывает Wallpaper Engine", "err");
      } else {
        toast("Случайная пара обоев применена", "ok");
      }
      refreshCurrentPageSafely(["home", "wallpapers"]);
    } catch (err) {
      toast(`Ошибка: ${err && err.message ? err.message : err}`, "err");
    }
  }

  async function runStopLive() {
    const app = cc();
    if (!app) return;
    try {
      const r = await app.api("set_live_wallpaper", false);
      if (r && r.ok !== false) {
        state.palLiveKnown = false;
        if (app.state && app.state.settings) {
          app.state.settings.live_wallpaper = Object.assign({}, app.state.settings.live_wallpaper, { enabled: false });
        }
        syncHomeLiveUi(false);
        toast("Живые обои остановлены", "info");
        refreshCurrentPageSafely(["wallpapers"]);
      } else {
        toast((r && r.error) || "Не удалось остановить живые обои", "err");
      }
    } catch (err) {
      toast(`Ошибка: ${err && err.message ? err.message : err}`, "err");
    }
  }

  async function runStartLive() {
    const app = cc();
    if (!app) return;
    try {
      const r = await app.api("set_live_wallpaper", true);
      if (r && r.ok) {
        const finalRun = Boolean(r.running ?? true);
        state.palLiveKnown = finalRun;
        if (app.state && app.state.settings) {
          app.state.settings.live_wallpaper = Object.assign({}, app.state.settings.live_wallpaper, { enabled: finalRun });
        }
        syncHomeLiveUi(finalRun);
        toast(finalRun ? "Живые обои включены" : "Не удалось запустить живые обои", finalRun ? "ok" : "err");
        refreshCurrentPageSafely(["wallpapers"]);
      } else {
        toast((r && r.error) || "Не удалось включить живые обои", "err");
      }
    } catch (err) {
      toast(`Ошибка: ${err && err.message ? err.message : err}`, "err");
    }
  }

  async function runLivePreset(preset) {
    const app = cc();
    if (!app || typeof app.api !== "function") {
      toast("API недоступно", "err");
      return;
    }
    try {
      const r = await app.api("apply_live_preset", preset);
      if (!r || r.ok === false) {
        toast((r && r.error) || "Не удалось применить режим", "err");
        return;
      }
      const isChill = preset === "chill";
      const running = typeof r.running === "boolean" ? r.running : isChill;
      state.palLiveKnown = running;
      if (app.state && app.state.settings) {
        const patch = { enabled: running };
        if (r.fps != null) patch.fps = r.fps;
        if (r.mode) patch.mode = r.mode;
        app.state.settings.live_wallpaper = Object.assign({}, app.state.settings.live_wallpaper, patch);
      }
      syncHomeLiveUi(running);
      if (isChill) {
        toast(
          r.we_running
            ? "Режим «Ночной чилл» включён, но обои перекрывает Wallpaper Engine"
            : "Режим «Ночной чилл»: живые обои (24 FPS)",
          r.we_running ? "err" : "ok"
        );
      } else {
        toast("Режим «Игровой»: живые обои на паузе", "ok");
      }
      refreshCurrentPageSafely(["home"]);
    } catch (err) {
      toast(`Не удалось применить режим: ${err && err.message ? err.message : err}`, "err");
    }
  }

  async function runResetMonitorPeaks() {
    const app = cc();
    if (!app || typeof app.api !== "function") {
      toast("API недоступно", "err");
      return;
    }
    try {
      const r = await app.api("monitor_reset_peaks");
      if (!r || r.ok === false) {
        toast((r && r.error) || "Не удалось сбросить пики ПК", "err");
        return;
      }
      toast("Пики монитора ПК сброшены", "ok");
      refreshCurrentPageSafely(["home", "monitor"]);
    } catch (err) {
      toast(`Не удалось сбросить пики ПК: ${err && err.message ? err.message : err}`, "err");
    }
  }

  async function runSetPixelScene(scene) {
    const app = cc();
    if (!app || !scene || !scene.id) return;
    if (scene.ready === false) {
      toast(`Сцена «${scene.title || scene.id}» ещё не готова`, "err");
      return;
    }
    try {
      const r = await app.api("set_live_pixel_scene", scene.id);
      if (r && r.ok) {
        state.palLiveKnown = Boolean(r.running ?? true);
        state.palLiveMode = "pixel";
        state.palLiveScene = scene.id;
        if (app.state && app.state.settings) {
          app.state.settings.live_wallpaper = Object.assign({}, app.state.settings.live_wallpaper, {
            enabled: state.palLiveKnown,
            mode: "pixel",
            pixel_scene: scene.id,
          });
        }
        syncHomeLiveUi(state.palLiveKnown);
        if (r.we_running) {
          toast(`Сцена «${scene.title || scene.id}» запущена, но её перекрывает Wallpaper Engine`, "err");
        } else {
          toast(`Запущена сцена: ${scene.title || scene.id}`, "ok");
        }
        refreshCurrentPageSafely(["wallpapers"]);
      } else {
        toast((r && r.error) || "Не удалось запустить пиксель-сцену", "err");
      }
    } catch (err) {
      toast(`Ошибка: ${err && err.message ? err.message : err}`, "err");
    }
  }

  async function runJumpMovieChapter(sec, title) {
    const app = cc();
    if (!app) return;
    const safeSec = Math.max(0, Math.min(1799, Number(sec) || 0));
    try {
      const r = await app.api("set_live_movie", safeSec);
      if (r && r.ok) {
        state.palLiveKnown = Boolean(r.running ?? true);
        state.palLiveMode = "movie";
        state.palLiveStartSec = safeSec;
        if (app.state && app.state.settings) {
          app.state.settings.live_wallpaper = Object.assign({}, app.state.settings.live_wallpaper, {
            enabled: state.palLiveKnown,
            mode: "movie",
            start_sec: safeSec,
          });
        }
        syncHomeLiveUi(state.palLiveKnown);
        if (r.we_running) {
          toast(`Фильм открыт на «${title}», но его перекрывает Wallpaper Engine`, "err");
        } else {
          toast(`Фильм 30 мин: ${title}`, "ok");
        }
        refreshCurrentPageSafely(["wallpapers"]);
      } else {
        toast((r && r.error) || "Не удалось запустить 30-минутный фильм", "err");
      }
    } catch (err) {
      toast(`Ошибка: ${err && err.message ? err.message : err}`, "err");
    }
  }

  async function runToggleSnow() {
    const app = cc();
    if (!app) return;
    const next = !isSnowOn();
    try {
      const r = await app.api("update_settings", { app_snow_enabled: next });
      if (r && r.ok) {
        if (app.state) app.state.settings = r.settings;
        if (typeof app.syncSnowState === "function") app.syncSnowState(next, true);
        else document.documentElement.dataset.snow = next ? "on" : "off";
        syncSnowUi(next);
        toast(next ? "Снег включён" : "Снег сметён", "ok");
      } else {
        toast((r && r.error) || "Не удалось переключить снег", "err");
      }
    } catch (err) {
      toast(`Ошибка: ${err && err.message ? err.message : err}`, "err");
    }
  }

  async function runQuickAction(action, okText) {
    const app = cc();
    if (!app) return;
    try {
      const r = await app.api("quick_action", action);
      if (!r || !r.ok) {
        toast((r && r.error) || "Не удалось выполнить действие", "err");
        return;
      }
      if (action === "clean_temp") {
        toast(`Удалено файлов: ${r.removed} (освобождено ${r.freed_mb} МБ)`, "ok");
      } else {
        toast(okText || "Готово", "ok");
      }
    } catch (err) {
      toast(`Ошибка: ${err && err.message ? err.message : err}`, "err");
    }
  }

  async function runVaultBackup() {
    const app = cc();
    if (!app) return;
    try {
      const r = await app.api("vault_backup", false);
      if (r && r.ok) {
        toast(`Бэкап создан: ${r.name} (${r.size_kb} КБ)`, "ok");
      } else {
        toast((r && r.error) || "Не удалось создать бэкап", "err");
      }
    } catch (err) {
      toast(`Ошибка: ${err && err.message ? err.message : err}`, "err");
    }
  }

  async function runOpenFolder(kind, label) {
    const app = cc();
    if (!app) return;
    try {
      const r = await app.api("open_folder", kind);
      if (r && r.ok === false) {
        toast(r.error || `Не удалось открыть: ${label}`, "err");
      } else {
        toast(`Открываю: ${label}`, "info");
      }
    } catch (err) {
      toast(`Ошибка: ${err && err.message ? err.message : err}`, "err");
    }
  }

  async function runLaunchItem(item) {
    const app = cc();
    if (!app || !item || !item.id) return;
    if (item.exists === false) {
      toast(`Файл или папка не найдены: ${item.name || item.target}`, "err");
      return;
    }
    try {
      const r = await app.api("launcher_run", item.id);
      if (r && r.ok) {
        toast(`Запущено: ${item.name}`, "ok");
      } else {
        toast((r && r.error) || "Не удалось запустить", "err");
      }
    } catch (err) {
      toast(`Ошибка: ${err && err.message ? err.message : err}`, "err");
    }
  }

  async function runOpenVaultNote(note) {
    const app = cc();
    if (!app || !note || !note.rel_path) return;
    const rel = String(note.rel_path);
    app._pendingVaultNote = rel;
    await app.navigate("vault");

    // Fallback opening if vault module didn't consume _pendingVaultNote natively
    if (app._pendingVaultNote !== rel || app.page !== "vault") return;
    app._pendingVaultNote = null;

    if (rel.startsWith("daily/")) {
      document.querySelector('.tab-btn[data-tab="daily"]')?.click();
      return;
    }
    if (rel.startsWith("inbox/")) {
      document.querySelector('.tab-btn[data-tab="inbox"]')?.click();
      return;
    }
    const notesTab = document.querySelector('.tab-btn[data-tab="notes"]');
    if (notesTab) notesTab.click();
    setTimeout(() => {
      if (app.page !== "vault") return;
      const btns = Array.from(document.querySelectorAll("[data-open]"));
      const hit = btns.find((b) => b.dataset.open === rel);
      if (hit) {
        hit.click();
      } else {
        const srch = document.getElementById("nSearch");
        if (srch && note.title) {
          srch.value = note.title;
          srch.dispatchEvent(new Event("input", { bubbles: true }));
        }
      }
    }, 80);
  }

  function buildCommands() {
    const activeTheme = getActiveTheme();
    const live = getCachedLiveMeta();
    const snowOn = isSnowOn();
    const app = cc();
    const activePage = app ? app.page : "home";
    const t = app && app.activeTimer ? app.activeTimer : null;
    const timerActive = Boolean(t && (t.running || (!t.done && t.total > 0 && t.remaining > 0 && t.remaining < t.total)));

    const items = [];

    // 1. Разделы (incl. Settings)
    for (const p of PAGE_SHORTCUTS) {
      items.push({
        id: `nav:${p.page}`,
        group: "Разделы",
        icon: p.icon,
        label: p.label,
        desc: p.desc,
        keywords: p.keywords,
        kbd: `Alt+${p.digit}`,
        badge: activePage === p.page ? "Открыт" : "",
        badgeKind: "on",
        run: () => {
          const a = cc();
          if (a && typeof a.navigate === "function") a.navigate(p.page);
        },
      });
    }

    // 2. Обои и живые сцены
    if (live.running) {
      items.push({
        id: "wp:stop-live",
        group: "Обои и живые сцены",
        icon: "ban",
        label: "Остановить живые обои",
        desc: "Вернуть статичные 2K + 9:16 и освободить GPU",
        keywords: "stop live wallpaper off остановить выключить живые обои статика gpu",
        badge: "Идут",
        badgeKind: "on",
        run: runStopLive,
      });
    } else {
      items.push({
        id: "wp:start-live",
        group: "Обои и живые сцены",
        icon: "sparkles",
        label: "Включить живые обои",
        desc: "Запустить последнюю выбранную живую сцену или фильм",
        keywords: "start live wallpaper on включить запустить живые обои",
        run: runStartLive,
      });
      items.push({
        id: "wp:stop-live-hidden",
        group: "Обои и живые сцены",
        icon: "ban",
        label: "Стоп живые обои",
        desc: "Гарантированно выключить живой фон",
        keywords: "stop live wallpaper off остановить выключить стоп живые обои",
        hiddenWhenEmpty: true,
        run: runStopLive,
      });
    }

    // 2a. Пресеты живых обоев
    items.push(
      {
        id: "preset:gaming",
        group: "Обои и живые сцены",
        icon: "gamepad",
        label: "Режим: Игровой",
        desc: "Поставить живые обои на паузу для игр и макс. FPS",
        keywords: "preset mode gaming game pause fps режим игровой игра пауза обои",
        run: () => runLivePreset("gaming"),
      },
      {
        id: "preset:chill",
        group: "Обои и живые сцены",
        icon: "moon",
        label: "Режим: Ночной чилл",
        desc: "Спокойные живые обои на 24 FPS для отдыха и фокуса",
        keywords: "preset mode night chill cozy calm 24 fps режим ночной чилл уют спокойные обои",
        run: () => runLivePreset("chill"),
      }
    );

    // 2b. Hi-Bit Ночь (2× микро-пиксель живые обои)
    const hibitPairs = [
      { key: "foggy_highway", title: "Ночная трасса в тумане", desc: "Фонари, туман и красные огни машины" },
      { key: "snowy_village", title: "Тихая деревня в горах", desc: "Тёплые окна, дым и заснеженная дорога" },
      { key: "night_overlook", title: "Смотровая над долиной", desc: "Скамейка, фонарь и огни городка внизу" },
      { key: "forest_bridge", title: "Фонарь у лесного моста", desc: "Мост над чёрным ручьём и ели" },
      { key: "balcony_snow", title: "Ночной балкон и снегопад", desc: "Фонарь, кружка и спящий двор" },
      { key: "winter_tram", title: "Ночной трамвай в метели", desc: "Европейский трамвай и зимний бульвар" },
    ];
    for (const h of hibitPairs) {
      items.push({
        id: `hibit:${h.key}`,
        group: "Hi-Bit Ночь (2× живые)",
        icon: "sparkles",
        label: `Hi-Bit: ${h.title}`,
        desc: h.desc,
        keywords: `hibit хайбит микро пиксель живые ночь ${h.title.toLowerCase()} ${h.key}`,
        badge: "2×",
        run: async () => {
          const a = cc();
          if (!a || !a.api) return;
          try {
            const r = await a.api("set_live_hibit", `hibit_${h.key}_land.png`, `hibit_${h.key}_port.png`);
            if (r && r.ok) {
              state.palLiveKnown = true;
              state.palLiveMode = "hibit";
              toast(`Живые Hi-Bit запущены: ${h.title}`, "ok");
              refreshCurrentPageSafely();
            } else {
              toast((r && r.error) || "Не удалось запустить Hi-Bit", "err");
            }
          } catch (err) {
            toast(`Ошибка: ${err && err.message ? err.message : err}`, "err");
          }
        },
      });
    }

    // 2c. Обновление и система
    items.push({
      id: "mon:reset-peaks",
      group: "Система",
      icon: "undo",
      label: "Сбросить пики ПК",
      desc: "Обнулить максимумы нагрузки CPU, GPU и памяти",
      keywords: "monitor reset peaks max cpu gpu ram сбросить пики пк монитор обнулить максимум",
      run: runResetMonitorPeaks,
    });
    items.push({
      id: "app:check-update",
      group: "Система",
      icon: "shield",
      label: "Проверить обновления",
      desc: "Сверить файлы Командного центра на диске и Git",
      keywords: "update check проверить обновление версия актуально",
      run: () => {
        const b = document.getElementById("btnCheckUpdate");
        if (b) b.click();
      },
    });
    items.push({
      id: "app:apply-update",
      group: "Система",
      icon: "refresh",
      label: "Обновить и перезапустить",
      desc: "Проверить синтаксис и мягко перезапустить со свежей версией",
      keywords: "update restart обновить перезапустить перегрузить",
      run: () => {
        const b = document.getElementById("btnApplyUpdate");
        if (b) b.click();
      },
    });

    for (const sc of state.palScenes) {
      if (!sc || !sc.id) continue;
      const isAct = Boolean(live.running && live.mode === "pixel" && live.pixelScene === sc.id);
      const ready = sc.ready !== false;
      items.push({
        id: `pixel:${sc.id}`,
        group: "Обои и живые сцены",
        icon: "sparkles",
        thumbUrl: sc.land_thumb_url || "",
        thumbPixel: true,
        label: `Сцена: ${sc.title || sc.id}`,
        desc: sc.subtitle || `${sc.mood || "Пиксель-арт"} · мгновенный запуск на оба экрана`,
        keywords: `pixel scene live обои сцена пиксель арт живая ${sc.id} ${sc.title || ""} ${sc.mood || ""} ${sc.cat || ""}`,
        badge: isAct ? "Идёт" : (ready ? "Live" : "Не готова"),
        badgeKind: isAct ? "on" : (ready ? "" : "warn"),
        dim: !ready,
        run: () => runSetPixelScene(sc),
      });
    }

    items.push(
      {
        id: "wp:random",
        group: "Обои и живые сцены",
        icon: "dice",
        label: "Случайная пара обоев",
        desc: "Подобрать и сразу применить 2K + 9:16",
        keywords: "random pair wallpaper случайная пара обои сменить",
        run: runRandomPair,
      },
      {
        id: "wp:snow",
        group: "Обои и живые сцены",
        icon: snowOn ? "brush" : "snow",
        label: snowOn ? "Снег в приложении: выключить" : "Снег в приложении: включить",
        desc: "Смести или вернуть падающий снег и сугробы",
        keywords: "snow drift toggle снег сугробы смести включить выключить зима",
        badge: snowOn ? "Вкл" : "Выкл",
        badgeKind: snowOn ? "on" : "",
        run: runToggleSnow,
      }
    );

    // 3. 30-минутный фильм — главы
    const movies = state.palMovies;
    if (movies && Array.isArray(movies.chapters_land) && movies.chapters_land.length) {
      const movieReady = Boolean(movies.main_exists || movies.vert_exists);
      const portList = Array.isArray(movies.chapters_port) ? movies.chapters_port : [];
      movies.chapters_land.forEach((ch, idx) => {
        const portCh = portList.find((p) => Number(p.sec) === Number(ch.sec)) || portList[idx];
        const portHint = portCh && portCh.title && portCh.title !== ch.title ? ` · 9:16: ${portCh.title}` : "";
        const isAct = Boolean(live.running && live.mode === "movie" && Math.abs(live.startSec - Number(ch.sec || 0)) < 5);
        items.push({
          id: `movie:${ch.sec}`,
          group: "Фильм 30 мин — главы",
          icon: "film",
          thumbUrl: ch.thumb_url || "",
          thumbPixel: false,
          label: `${ch.time || fmtTimer(ch.sec)} — ${ch.title || "Глава"}`,
          desc: `Прыгнуть к главе 30-мин фильма${portHint}`,
          keywords: `movie film snow chapter глава фильм 30 мин ночной снег ${ch.time || ""} ${ch.title || ""} ${portCh && portCh.title ? portCh.title : ""}`,
          badge: isAct ? "Идёт" : (movieReady ? (ch.time || "") : "Нет файла"),
          badgeKind: isAct ? "on" : (movieReady ? "" : "warn"),
          dim: !movieReady,
          run: () => runJumpMovieChapter(ch.sec, ch.title || ch.time || "глава"),
        });
      });
    }

    // 4. Таймер фокуса
    if (timerActive) {
      items.push(
        {
          id: "timer:toggle",
          group: "Таймер фокуса",
          icon: t.running ? "pause" : "play",
          label: t.running ? "Поставить таймер на паузу" : "Продолжить таймер",
          desc: `${t.label || "Фокус"} · осталось ${fmtTimer(t.remaining)}`,
          keywords: "timer pause resume таймер пауза продолжить фокус",
          badge: fmtTimer(t.remaining),
          badgeKind: t.running ? "on" : "warn",
          run: toggleTimerPause,
        },
        {
          id: "timer:stop",
          group: "Таймер фокуса",
          icon: "stop",
          label: "Остановить таймер",
          desc: "Сбросить текущий отсчёт и скрыть мини-индикатор",
          keywords: "timer stop reset таймер стоп остановить сброс",
          run: stopTimer,
        }
      );
    }
    for (const tp of TIMER_PRESETS) {
      items.push({
        id: `timer:${tp.sec}`,
        group: "Таймер фокуса",
        icon: "timer",
        label: `Таймер: ${tp.label}`,
        desc: tp.desc,
        keywords: tp.keywords,
        run: () => startTimerPreset(tp.sec, tp.short),
      });
    }

    // 5. Темы
    for (const th of THEMES) {
      items.push({
        id: `theme:${th.id}`,
        group: "Темы",
        swatch: th.id,
        label: `Тема: ${th.label}`,
        desc: th.desc,
        keywords: th.keywords,
        badge: activeTheme === th.id ? "Активна" : "",
        badgeKind: "on",
        run: () => runThemeSwitch(th.id, th.label),
      });
    }

    // 6. Игры и программы (launcher_list)
    for (const it of state.palLauncher) {
      if (!it || !it.id) continue;
      const missing = it.exists === false;
      const kindIcon = it.kind === "url" ? "globe" : (it.category === "game" || it.category === "minecraft" ? "gamepad" : "rocket");
      items.push({
        id: `launch:${it.id}`,
        group: "Игры и программы",
        icon: kindIcon,
        label: it.name || "Ярлык",
        desc: it.target ? String(it.target) : (it.category || "Запуск"),
        keywords: `launch game app run игра программа запуск лаунчер ${it.name || ""} ${it.category || ""} ${it.target || ""}`,
        badge: missing ? "Нет пути" : (it.kind === "url" ? "URL" : ""),
        badgeKind: missing ? "warn" : "",
        dim: missing,
        run: () => runLaunchItem(it),
      });
    }

    // 7. Папки и быстрые действия
    items.push(
      {
        id: "act:snip",
        group: "Папки и действия",
        icon: "scissors",
        label: "Скриншот области",
        desc: "Запустить ножницы Windows",
        keywords: "screenshot snip скриншот снимок экрана ножницы",
        run: () => runQuickAction("snip", "Ножницы открыты"),
      },
      {
        id: "act:temp",
        group: "Папки и действия",
        icon: "brush",
        label: "Очистить Temp",
        desc: "Удалить временные файлы Windows",
        keywords: "clean temp cache trash очистить темп кэш временные",
        run: () => runQuickAction("clean_temp"),
      },
      {
        id: "act:recycle",
        group: "Папки и действия",
        icon: "trash",
        label: "Очистить корзину",
        desc: "Безвозвратно удалить файлы из корзины (с подтверждением)",
        keywords: "recycle bin empty trash очистить корзину удалить",
        run: async () => {
          const ok = await showConfirm(
            "Очистить корзину Windows?",
            "Все файлы внутри корзины будут удалены безвозвратно.",
            { okText: "Очистить", cancelText: "Отмена", danger: true }
          );
          if (ok) await runQuickAction("recycle_bin", "Корзина очищена");
        },
      },
      {
        id: "act:backup",
        group: "Папки и действия",
        icon: "save",
        label: "Бэкап Второго мозга",
        desc: "Сохранить ZIP-архив базы заметок и канбана",
        keywords: "backup zip vault бэкап архив второй мозг сохранить",
        run: runVaultBackup,
      },
      {
        id: "dir:wallpapers",
        group: "Папки и действия",
        icon: "folderOpen",
        label: "Открыть папку обоев",
        desc: "Проводник → wallpapers/orig",
        keywords: "open folder wallpapers открыть папку обои проводник",
        run: () => runOpenFolder("wallpapers", "папка обоев"),
      },
      {
        id: "dir:exports",
        group: "Папки и действия",
        icon: "folderOpen",
        label: "Открыть папку экспорта",
        desc: "Проводник → готовые клипы и мемы",
        keywords: "open folder exports clips memes открыть папку экспорта клипы мемы",
        run: () => runOpenFolder("exports", "папка экспорта"),
      },
      {
        id: "dir:vault",
        group: "Папки и действия",
        icon: "folderOpen",
        label: "Открыть папку базы",
        desc: "Проводник → Второй мозг (.md)",
        keywords: "open folder vault database brain открыть папку базы второй мозг",
        run: () => runOpenFolder("vault", "папка Второго мозга"),
      },
      {
        id: "dir:root",
        group: "Папки и действия",
        icon: "folder",
        label: "Открыть папку программы",
        desc: "Проводник → D:\\CommandCenter",
        keywords: "open folder root program открыть папку программы корень",
        run: () => runOpenFolder("root", "папка программы"),
      },
      {
        id: "help:keys",
        group: "Папки и действия",
        icon: "keyboard",
        label: "Горячие клавиши",
        desc: "Показать памятку по сочетаниям клавиш",
        keywords: "shortcuts hotkeys help keyboard клавиши подсказка справка шорткаты",
        kbd: "?",
        run: () => openHelp(),
      }
    );

    return items;
  }

  // ── Fuzzy search + safe XSS-free highlight ────────────────────────────────
  function fuzzyScore(text, query) {
    if (!query) return { score: 0, positions: [] };
    const t = String(text || "").toLowerCase();
    const q = String(query || "").toLowerCase();

    const exact = t.indexOf(q);
    if (exact !== -1) {
      const positions = [];
      for (let i = 0; i < q.length; i++) positions.push(exact + i);
      const wordStartBonus = exact === 0 || /[\s:·\-/\\]/.test(t[exact - 1]) ? 38 : 0;
      const startBonus = exact === 0 ? 22 : Math.max(0, 14 - exact);
      return { score: 120 + wordStartBonus + startBonus, positions };
    }

    let qi = 0;
    let score = 0;
    let prev = -2;
    const positions = [];
    for (let ti = 0; ti < t.length && qi < q.length; ti++) {
      if (t[ti] === q[qi]) {
        positions.push(ti);
        if (ti === prev + 1) score += 16;
        else if (ti === 0 || /[\s:·\-/\\]/.test(t[ti - 1])) score += 14;
        else score += 5;
        prev = ti;
        qi++;
      }
    }
    if (qi !== q.length) return null;
    return { score: score - Math.min(20, (prev - positions[0]) * 0.4), positions };
  }

  function filterItems(items, rawQuery) {
    const query = rawQuery.trim();
    if (!query) {
      return items
        .filter((it) => !it.hiddenWhenEmpty)
        .map((item) => ({ item, score: 0, positions: [] }));
    }
    const tokens = query.split(/\s+/).filter(Boolean);
    const out = [];

    for (const item of items) {
      let total = 0;
      let ok = true;
      let labelPos = [];

      for (const tok of tokens) {
        const lm = fuzzyScore(item.label, tok);
        const km = fuzzyScore(item.keywords || "", tok);
        const dm = fuzzyScore(item.desc || "", tok);
        const gm = fuzzyScore(item.group || "", tok);

        const best = Math.max(
          lm ? lm.score + 60 : -1,
          gm ? gm.score + 10 : -1,
          dm ? dm.score + 4 : -1,
          km ? km.score : -1
        );
        if (best < 0) {
          ok = false;
          break;
        }
        total += best;
        if (lm) labelPos = labelPos.concat(lm.positions);
      }

      if (ok) {
        out.push({
          item,
          score: total,
          positions: Array.from(new Set(labelPos)).sort((a, b) => a - b),
        });
      }
    }

    out.sort((a, b) => b.score - a.score);
    return out;
  }

  function highlightLabel(label, positions) {
    const src = String(label ?? "");
    if (!positions || !positions.length) return esc(src);
    const set = new Set(positions);
    let html = "";
    let inMark = false;
    for (let i = 0; i < src.length; i++) {
      const ch = esc(src[i]);
      if (set.has(i)) {
        if (!inMark) {
          html += `<mark class="cc-pal-mark">`;
          inMark = true;
        }
        html += ch;
      } else {
        if (inMark) {
          html += `</mark>`;
          inMark = false;
        }
        html += ch;
      }
    }
    if (inMark) html += `</mark>`;
    return html;
  }

  // ── Debounced async vault search ──────────────────────────────────────────
  function clearVaultSearch() {
    if (state.palVaultTimer) {
      clearTimeout(state.palVaultTimer);
      state.palVaultTimer = null;
    }
    state.palVaultSeq++;
    state.palVaultQuery = "";
    state.palVaultItems = [];
    state.palVaultLoading = false;
  }

  function scheduleVaultSearch(rawQuery) {
    const q = rawQuery.trim();
    if (state.palVaultTimer) {
      clearTimeout(state.palVaultTimer);
      state.palVaultTimer = null;
    }
    if (q.length < 2) {
      state.palVaultSeq++;
      state.palVaultQuery = "";
      state.palVaultItems = [];
      state.palVaultLoading = false;
      return;
    }
    if (q === state.palVaultQuery && !state.palVaultLoading) return;

    const seq = ++state.palVaultSeq;
    state.palVaultLoading = true;
    state.palVaultTimer = setTimeout(() => {
      state.palVaultTimer = null;
      const app = cc();
      if (!state.palOpen || seq !== state.palVaultSeq || !app || !window.pywebview || !window.pywebview.api) {
        if (seq === state.palVaultSeq) {
          state.palVaultLoading = false;
          renderPaletteList(true);
        }
        return;
      }
      app.api("vault_search", q)
        .then((rows) => {
          if (!state.palOpen || seq !== state.palVaultSeq) return;
          state.palVaultLoading = false;
          state.palVaultQuery = q;
          const list = Array.isArray(rows) ? rows.slice(0, 8) : [];
          state.palVaultItems = list.map((n) => {
            const title = String(n.title || n.name || n.rel_path || "Заметка");
            const pos = [];
            const idx = title.toLowerCase().indexOf(q.toLowerCase());
            if (idx !== -1) {
              for (let i = 0; i < q.length; i++) pos.push(idx + i);
            }
            return {
              item: {
                id: `vault:${n.rel_path}`,
                group: "Заметки (Второй мозг)",
                icon: "note",
                label: title,
                desc: n.snippet ? String(n.snippet).trim() : String(n.rel_path || ""),
                badge: n.category || (n.mtime ? String(n.mtime) : ""),
                badgeKind: "",
                run: () => runOpenVaultNote(n),
              },
              score: 0,
              positions: pos,
            };
          });
          renderPaletteList(true);
        })
        .catch(() => {
          if (!state.palOpen || seq !== state.palVaultSeq) return;
          state.palVaultLoading = false;
          state.palVaultQuery = q;
          state.palVaultItems = [];
          renderPaletteList(true);
        });
    }, 180);
  }

  // ── Sidebar Ctrl+K + Help Hint Bar ────────────────────────────────────────
  function injectSidebarHint() {
    if (document.getElementById("ccCmdBar")) return;
    const foot = document.querySelector(".sidebar-foot");
    if (!foot) return;

    const bar = document.createElement("div");
    bar.id = "ccCmdBar";
    bar.className = "cc-cmd-bar";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "ccCmdHintBtn";
    btn.className = "cc-cmd-hint";
    btn.title = "Открыть палитру команд (Ctrl+K) · Переходы Alt+1–8";
    btn.setAttribute("aria-label", "Открыть палитру команд (Ctrl+K)");
    btn.innerHTML = `<span class="cc-cmd-hint-ico" aria-hidden="true">${iconSvg("search")}</span><span class="cc-cmd-hint-text">Команды…</span><kbd class="cc-kbd">Ctrl+K</kbd>`;
    btn.addEventListener("click", () => openPalette());

    const helpBtn = document.createElement("button");
    helpBtn.type = "button";
    helpBtn.id = "ccHelpHintBtn";
    helpBtn.className = "cc-help-btn";
    helpBtn.title = "Горячие клавиши (?)";
    helpBtn.setAttribute("aria-label", "Горячие клавиши");
    helpBtn.textContent = "?";
    helpBtn.addEventListener("click", () => openHelp());

    bar.appendChild(btn);
    bar.appendChild(helpBtn);
    foot.insertBefore(bar, foot.firstChild);
  }

  // ── Palette DOM & behavior ────────────────────────────────────────────────
  function ensurePaletteDom() {
    if (state.els.palBackdrop) return;

    const backdrop = document.createElement("div");
    backdrop.className = "cc-pal-backdrop";
    backdrop.id = "ccPalBackdrop";
    backdrop.hidden = true;
    backdrop.innerHTML = `
      <div class="cc-pal-dialog" role="dialog" aria-modal="true" aria-label="Палитра команд">
        <div class="cc-pal-head">
          <span class="cc-pal-search-ico" aria-hidden="true">${iconSvg("search")}</span>
          <input
            type="text"
            class="cc-pal-input"
            id="ccPalInput"
            autocomplete="off"
            spellcheck="false"
            placeholder="Раздел, сцена, глава фильма, игра, таймер или заметка…"
            aria-label="Поиск команды"
            aria-autocomplete="list"
            aria-controls="ccPalList"
          />
          <button type="button" class="cc-pal-clear" id="ccPalClear" hidden title="Очистить" aria-label="Очистить поиск">${iconSvg("close")}</button>
          <button type="button" class="cc-pal-close" id="ccPalClose" aria-label="Закрыть">Esc</button>
        </div>
        <div class="cc-pal-list" id="ccPalList" role="listbox" aria-label="Доступные команды"></div>
        <div class="cc-pal-foot">
          <div class="cc-pal-hints">
            <span class="cc-pal-hint"><kbd class="cc-kbd">↑↓</kbd>Выбор</span>
            <span class="cc-pal-hint"><kbd class="cc-kbd">Enter</kbd>Запуск</span>
            <span class="cc-pal-hint"><kbd class="cc-kbd">Alt+1–8</kbd>Разделы</span>
            <span class="cc-pal-hint"><kbd class="cc-kbd">?</kbd>Справка</span>
          </div>
          <span class="cc-pal-count" id="ccPalCount"></span>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const dialog = backdrop.querySelector(".cc-pal-dialog");
    const input = backdrop.querySelector("#ccPalInput");
    const clearBtn = backdrop.querySelector("#ccPalClear");
    const closeBtn = backdrop.querySelector("#ccPalClose");
    const list = backdrop.querySelector("#ccPalList");
    const count = backdrop.querySelector("#ccPalCount");

    state.els.palBackdrop = backdrop;
    state.els.palDialog = dialog;
    state.els.palInput = input;
    state.els.palClear = clearBtn;
    state.els.palClose = closeBtn;
    state.els.palList = list;
    state.els.palCount = count;

    backdrop.addEventListener("mousedown", (e) => {
      if (e.target === backdrop) closePalette();
    });
    clearBtn.addEventListener("click", () => {
      input.value = "";
      clearBtn.hidden = true;
      state.palActiveIdx = 0;
      clearVaultSearch();
      renderPaletteList(false);
      input.focus();
    });
    closeBtn.addEventListener("click", () => closePalette());
    input.addEventListener("input", () => {
      const val = input.value || "";
      clearBtn.hidden = !val;
      state.palActiveIdx = 0;
      scheduleVaultSearch(val);
      renderPaletteList(false);
    });
    input.addEventListener("keydown", onPaletteKeydown);
    dialog.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closePalette();
      } else if (e.key === "Tab") {
        const focusables = [input, clearBtn, closeBtn, dialog.querySelector("#ccPalResetBtn")].filter(
          (el) => el && !el.hidden && !el.disabled && el.isConnected
        );
        if (!focusables.length) return;
        const idx = focusables.indexOf(document.activeElement);
        e.preventDefault();
        const nextIdx = e.shiftKey
          ? (idx <= 0 ? focusables.length - 1 : idx - 1)
          : (idx + 1) % focusables.length;
        focusables[nextIdx].focus();
      }
    });

    list.addEventListener("mousemove", (e) => {
      if (Date.now() < state.palIgnoreMouseUntil) return;
      const row = e.target.closest(".cc-pal-item");
      if (!row) return;
      const idx = Number(row.dataset.idx);
      if (Number.isFinite(idx) && idx !== state.palActiveIdx) {
        setActiveIndex(idx, false);
      }
    });
    list.addEventListener("click", (e) => {
      const rst = e.target.closest("#ccPalResetBtn");
      if (rst) {
        input.value = "";
        clearBtn.hidden = true;
        state.palActiveIdx = 0;
        clearVaultSearch();
        renderPaletteList(false);
        input.focus();
        return;
      }
      const row = e.target.closest(".cc-pal-item");
      if (!row) return;
      const idx = Number(row.dataset.idx);
      if (Number.isFinite(idx)) executePaletteIndex(idx);
    });
  }

  function renderPaletteList(keepScroll = false) {
    const list = state.els.palList;
    const count = state.els.palCount;
    const input = state.els.palInput;
    if (!list || !input) return;

    const prevScroll = keepScroll ? list.scrollTop : 0;
    const query = input.value || "";
    const trimmed = query.trim();
    const localFiltered = filterItems(state.palItems, query);
    const vaultRows = trimmed.length >= 2 && state.palVaultQuery === trimmed ? state.palVaultItems : [];
    const combined = vaultRows.length ? localFiltered.concat(vaultRows) : localFiltered;
    state.palFiltered = combined;

    if (state.palActiveIdx >= combined.length) state.palActiveIdx = Math.max(0, combined.length - 1);
    if (state.palActiveIdx < 0) state.palActiveIdx = 0;

    if (count) {
      if (state.palVaultLoading && trimmed.length >= 2) {
        count.textContent = `${combined.length} · ищу заметки…`;
      } else if (!combined.length) {
        count.textContent = "0 совпадений";
      } else {
        count.textContent = `${combined.length} шт.`;
      }
    }

    if (!combined.length) {
      input.removeAttribute("aria-activedescendant");
      if (state.palVaultLoading && trimmed.length >= 2) {
        list.innerHTML = `
          <div class="cc-pal-empty">
            <div class="cc-pal-empty-ico" aria-hidden="true">${iconSvg("search")}</div>
            <div class="cc-pal-empty-title">Ищу в командах и заметках…</div>
            <div class="cc-pal-empty-sub">Запрос «${esc(trimmed)}»</div>
          </div>`;
      } else {
        list.innerHTML = `
          <div class="cc-pal-empty">
            <div class="cc-pal-empty-ico" aria-hidden="true">${iconSvg("search")}</div>
            <div class="cc-pal-empty-title">Ничего не нашлось по запросу «${esc(trimmed)}»</div>
            <div class="cc-pal-empty-sub">Попробуй «обои», «сцена», «фильм», «таймер», «тема» или название заметки</div>
            <button type="button" class="btn btn-sm" id="ccPalResetBtn">Сбросить поиск</button>
          </div>`;
      }
      return;
    }

    const parts = [];
    let lastGroup = "";

    const renderRow = (entry, idx, grouped) => {
      const it = entry.item;
      const isAct = idx === state.palActiveIdx;

      let icoHtml;
      if (it.swatch) {
        icoHtml = `<span class="cc-pal-ico" aria-hidden="true"><span class="cc-pal-swatch" data-swatch="${esc(it.swatch)}"></span></span>`;
      } else if (it.thumbUrl) {
        icoHtml = `<span class="cc-pal-ico is-thumb" aria-hidden="true"><img class="cc-pal-thumb${it.thumbPixel ? " is-pixel" : ""}" src="${esc(it.thumbUrl)}" alt="" loading="lazy" /></span>`;
      } else {
        icoHtml = `<span class="cc-pal-ico" aria-hidden="true">${iconSvg(it.icon || "rocket")}</span>`;
      }

      const statusCls = it.badgeKind === "on" ? "is-on" : (it.badgeKind === "warn" ? "is-warn" : "");
      const badgeHtml = it.badge
        ? `<span class="cc-pal-status ${statusCls}">${esc(it.badge)}</span>`
        : "";
      const kbdHtml = it.kbd ? `<kbd class="cc-kbd">${esc(it.kbd)}</kbd>` : "";
      const descText = grouped ? (it.desc || "") : `${it.group}${it.desc ? " · " + it.desc : ""}`;

      return `
        <button
          type="button"
          class="cc-pal-item${isAct ? " is-active" : ""}${it.dim ? " is-dim" : ""}"
          id="ccPalOpt${idx}"
          role="option"
          aria-selected="${isAct ? "true" : "false"}"
          data-idx="${idx}"
          tabindex="-1"
        >
          ${icoHtml}
          <span class="cc-pal-main">
            <span class="cc-pal-title">${highlightLabel(it.label, entry.positions)}</span>
            ${descText ? `<span class="cc-pal-desc">${esc(descText)}</span>` : ""}
          </span>
          <span class="cc-pal-right">${badgeHtml}${kbdHtml}</span>
        </button>
      `;
    };

    if (!trimmed) {
      localFiltered.forEach((entry, idx) => {
        const g = entry.item.group;
        if (g !== lastGroup) {
          lastGroup = g;
          parts.push(`<div class="cc-pal-group"><span>${esc(g)}</span></div>`);
        }
        parts.push(renderRow(entry, idx, true));
      });
    } else {
      if (localFiltered.length) {
        parts.push(`<div class="cc-pal-group"><span>Команды</span><span class="cc-pal-group-note">${localFiltered.length}</span></div>`);
        localFiltered.forEach((entry, idx) => parts.push(renderRow(entry, idx, false)));
      }
      if (vaultRows.length) {
        parts.push(`<div class="cc-pal-group"><span>Заметки (Второй мозг)</span><span class="cc-pal-group-note">${vaultRows.length}</span></div>`);
        vaultRows.forEach((entry, vIdx) => parts.push(renderRow(entry, localFiltered.length + vIdx, true)));
      }
    }

    list.innerHTML = parts.join("");

    // Graceful thumbnail fallback to monochrome SVG icon
    list.querySelectorAll("img.cc-pal-thumb").forEach((img) => {
      img.addEventListener("error", () => {
        const wrap = img.parentElement;
        if (!wrap) return;
        const isPixel = img.classList.contains("is-pixel");
        wrap.classList.remove("is-thumb");
        wrap.innerHTML = iconSvg(isPixel ? "sparkles" : "film");
      }, { once: true });
    });

    input.setAttribute("aria-activedescendant", `ccPalOpt${state.palActiveIdx}`);
    if (keepScroll) list.scrollTop = prevScroll;
  }

  function setActiveIndex(idx, scroll = true) {
    const list = state.els.palList;
    const input = state.els.palInput;
    if (!list || !state.palFiltered.length) return;
    const total = state.palFiltered.length;
    const next = ((idx % total) + total) % total;
    state.palActiveIdx = next;

    list.querySelectorAll(".cc-pal-item.is-active").forEach((el) => {
      el.classList.remove("is-active");
      el.setAttribute("aria-selected", "false");
    });
    const target = list.querySelector(`.cc-pal-item[data-idx="${next}"]`);
    if (target) {
      target.classList.add("is-active");
      target.setAttribute("aria-selected", "true");
      if (input) input.setAttribute("aria-activedescendant", target.id);
      if (scroll && typeof target.scrollIntoView === "function") {
        target.scrollIntoView({ block: "nearest" });
      }
    }
  }

  function onPaletteKeydown(e) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      state.palIgnoreMouseUntil = Date.now() + 140;
      setActiveIndex(state.palActiveIdx + 1, true);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      state.palIgnoreMouseUntil = Date.now() + 140;
      setActiveIndex(state.palActiveIdx - 1, true);
    } else if (e.key === "Home") {
      e.preventDefault();
      state.palIgnoreMouseUntil = Date.now() + 140;
      setActiveIndex(0, true);
    } else if (e.key === "End") {
      e.preventDefault();
      state.palIgnoreMouseUntil = Date.now() + 140;
      setActiveIndex(state.palFiltered.length - 1, true);
    } else if (e.key === "Enter") {
      e.preventDefault();
      executePaletteIndex(state.palActiveIdx);
    }
  }

  function executePaletteIndex(idx) {
    const entry = state.palFiltered[idx];
    if (!entry || !entry.item || typeof entry.item.run !== "function") return;
    const runner = entry.item.run;
    closePalette(false);
    Promise.resolve()
      .then(() => runner())
      .catch((err) => toast(`Ошибка: ${err && err.message ? err.message : err}`, "err"));
  }

  function refreshPaletteDataAsync() {
    const app = cc();
    if (!app || !window.pywebview || !window.pywebview.api) return;
    const seq = ++state.palDataSeq;

    Promise.all([
      app.api("is_live_wallpaper_running").catch(() => null),
      app.api("wp_scenes_list").catch(() => null),
      app.api("wp_movies_info").catch(() => null),
      app.api("launcher_list").catch(() => null),
    ]).then(([liveRun, scenes, movies, launcher]) => {
      if (!state.palOpen || seq !== state.palDataSeq) return;
      if (liveRun !== null) state.palLiveKnown = Boolean(liveRun);
      if (Array.isArray(scenes)) state.palScenes = scenes;
      else if (scenes && Array.isArray(scenes.scenes)) state.palScenes = scenes.scenes;
      if (movies && typeof movies === "object") {
        state.palMovies = movies;
        if (liveRun === null && typeof movies.live_running === "boolean") state.palLiveKnown = movies.live_running;
        if (movies.active_mode) state.palLiveMode = String(movies.active_mode);
        if (Object.prototype.hasOwnProperty.call(movies, "active_pixel_scene")) {
          state.palLiveScene = String(movies.active_pixel_scene || "");
        }
        if (Number.isFinite(Number(movies.active_start_sec))) state.palLiveStartSec = Number(movies.active_start_sec);
      }
      if (Array.isArray(launcher)) state.palLauncher = launcher;
      state.palItems = buildCommands();
      renderPaletteList(true);
    });
  }

  function openPalette() {
    if (state.cfmResolve) return;
    if (state.helpOpen) closeHelp(false);
    ensurePaletteDom();
    state.palLastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    state.palOpen = true;
    state.palActiveIdx = 0;
    clearVaultSearch();
    state.palItems = buildCommands();
    state.els.palInput.value = "";
    state.els.palClear.hidden = true;
    state.els.palBackdrop.hidden = false;
    renderPaletteList(false);
    state.els.palList.scrollTop = 0;
    requestAnimationFrame(() => {
      if (state.palOpen && state.els.palInput) state.els.palInput.focus();
    });
    refreshPaletteDataAsync();
  }

  function closePalette(restoreFocus = true) {
    clearVaultSearch();
    state.palDataSeq++;
    if (!state.palOpen && (!state.els.palBackdrop || state.els.palBackdrop.hidden)) return;
    state.palOpen = false;
    if (state.els.palBackdrop) state.els.palBackdrop.hidden = true;
    const prev = state.palLastFocus;
    state.palLastFocus = null;
    if (restoreFocus && prev && prev.isConnected && typeof prev.focus === "function") {
      try { prev.focus(); } catch {}
    }
  }

  // ── Keyboard Shortcuts Help Modal (`?`) ───────────────────────────────────
  function ensureHelpDom() {
    if (state.els.helpBackdrop) return;

    const backdrop = document.createElement("div");
    backdrop.className = "cc-help-backdrop";
    backdrop.id = "ccHelpBackdrop";
    backdrop.hidden = true;
    backdrop.innerHTML = `
      <div class="cc-help-dialog" role="dialog" aria-modal="true" aria-label="Горячие клавиши">
        <div class="cc-help-head">
          <div class="cc-help-title">${iconSvg("keyboard")}<span>Горячие клавиши</span></div>
          <button type="button" class="cc-pal-close" id="ccHelpClose" aria-label="Закрыть">Esc</button>
        </div>
        <div class="cc-help-body">
          <div>
            <div class="cc-help-sec-title">Общие сочетания</div>
            <div class="cc-help-rows">
              <div class="cc-help-row"><span class="cc-help-row-desc">Палитра команд</span><kbd class="cc-kbd">Ctrl+K</kbd></div>
              <div class="cc-help-row"><span class="cc-help-row-desc">Эта подсказка</span><kbd class="cc-kbd">?</kbd></div>
              <div class="cc-help-row"><span class="cc-help-row-desc">Закрыть окно</span><kbd class="cc-kbd">Esc</kbd></div>
              <div class="cc-help-row"><span class="cc-help-row-desc">Выбор в палитре</span><kbd class="cc-kbd">↑ ↓ Enter</kbd></div>
              <div class="cc-help-row"><span class="cc-help-row-desc">Сохранить заметку</span><kbd class="cc-kbd">Ctrl+S</kbd></div>
              <div class="cc-help-row"><span class="cc-help-row-desc">Быстрый ввод</span><kbd class="cc-kbd">Ctrl+Enter</kbd></div>
            </div>
          </div>
          <div>
            <div class="cc-help-sec-title">Мгновенный переход по разделам</div>
            <div class="cc-help-tabs">
              ${PAGE_SHORTCUTS.map((p) => `
                <button type="button" class="cc-help-tab" data-help-page="${esc(p.page)}">
                  <span class="cc-help-tab-l">${iconSvg(p.icon)}<span>${esc(p.label)}</span></span>
                  <kbd class="cc-kbd">Alt+${esc(p.digit)}</kbd>
                </button>`).join("")}
            </div>
          </div>
        </div>
        <div class="cc-help-tip">Сочетания с буквами и Alt+1–8 работают в русской и английской раскладках и не мешают, когда ты печатаешь в поле ввода.</div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const dialog = backdrop.querySelector(".cc-help-dialog");
    const closeBtn = backdrop.querySelector("#ccHelpClose");

    state.els.helpBackdrop = backdrop;
    state.els.helpDialog = dialog;
    state.els.helpClose = closeBtn;

    backdrop.addEventListener("mousedown", (e) => {
      if (e.target === backdrop) closeHelp();
    });
    closeBtn.addEventListener("click", () => closeHelp());
    dialog.querySelectorAll("[data-help-page]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const page = btn.dataset.helpPage;
        closeHelp(false);
        const app = cc();
        if (app && typeof app.navigate === "function" && page) app.navigate(page);
      });
    });
    dialog.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeHelp();
      } else if (e.key === "Tab") {
        const focusables = Array.from(dialog.querySelectorAll("button")).filter((b) => !b.disabled);
        if (!focusables.length) return;
        const idx = focusables.indexOf(document.activeElement);
        e.preventDefault();
        const nextIdx = e.shiftKey
          ? (idx <= 0 ? focusables.length - 1 : idx - 1)
          : (idx + 1) % focusables.length;
        focusables[nextIdx].focus();
      }
    });
  }

  function openHelp() {
    if (state.cfmResolve) return;
    if (state.palOpen) closePalette(false);
    ensureHelpDom();
    state.helpLastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    state.helpOpen = true;
    state.els.helpBackdrop.hidden = false;
    requestAnimationFrame(() => {
      if (state.helpOpen && state.els.helpClose) state.els.helpClose.focus();
    });
  }

  function closeHelp(restoreFocus = true) {
    if (!state.helpOpen && (!state.els.helpBackdrop || state.els.helpBackdrop.hidden)) return;
    state.helpOpen = false;
    if (state.els.helpBackdrop) state.els.helpBackdrop.hidden = true;
    const prev = state.helpLastFocus;
    state.helpLastFocus = null;
    if (restoreFocus && prev && prev.isConnected && typeof prev.focus === "function") {
      try { prev.focus(); } catch {}
    }
  }

  // ── Custom Confirm Modal (Promise<boolean>) ───────────────────────────────
  function ensureConfirmDom() {
    if (state.els.cfmBackdrop) return;

    const backdrop = document.createElement("div");
    backdrop.className = "cc-cfm-backdrop";
    backdrop.id = "ccConfirmBackdrop";
    backdrop.hidden = true;
    backdrop.innerHTML = `
      <div class="cc-cfm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="ccCfmTitle" aria-describedby="ccCfmDesc">
        <div class="cc-cfm-title" id="ccCfmTitle"></div>
        <div class="cc-cfm-desc" id="ccCfmDesc"></div>
        <div class="cc-cfm-actions">
          <button type="button" class="btn btn-sm" id="ccCfmCancel">Отмена</button>
          <button type="button" class="btn btn-sm cc-cfm-btn-primary" id="ccCfmOk">Подтвердить</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const dialog = backdrop.querySelector(".cc-cfm-dialog");
    const title = backdrop.querySelector("#ccCfmTitle");
    const desc = backdrop.querySelector("#ccCfmDesc");
    const cancelBtn = backdrop.querySelector("#ccCfmCancel");
    const okBtn = backdrop.querySelector("#ccCfmOk");

    state.els.cfmBackdrop = backdrop;
    state.els.cfmDialog = dialog;
    state.els.cfmTitle = title;
    state.els.cfmDesc = desc;
    state.els.cfmCancel = cancelBtn;
    state.els.cfmOk = okBtn;

    backdrop.addEventListener("mousedown", (e) => {
      if (e.target === backdrop) finishConfirm(false);
    });
    cancelBtn.addEventListener("click", () => finishConfirm(false));
    okBtn.addEventListener("click", () => finishConfirm(true));
    dialog.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        finishConfirm(false);
      } else if (e.key === "Enter" && document.activeElement !== cancelBtn) {
        e.preventDefault();
        e.stopPropagation();
        finishConfirm(true);
      } else if (e.key === "Tab") {
        const focusables = [cancelBtn, okBtn];
        const idx = focusables.indexOf(document.activeElement);
        e.preventDefault();
        const nextIdx = e.shiftKey
          ? (idx <= 0 ? focusables.length - 1 : idx - 1)
          : (idx + 1) % focusables.length;
        focusables[nextIdx].focus();
      }
    });
  }

  function finishConfirm(result) {
    const resolve = state.cfmResolve;
    state.cfmResolve = null;
    if (state.els.cfmBackdrop) state.els.cfmBackdrop.hidden = true;
    const prev = state.cfmLastFocus;
    state.cfmLastFocus = null;
    if (prev && prev.isConnected && typeof prev.focus === "function") {
      try { prev.focus(); } catch {}
    }
    if (resolve) resolve(Boolean(result));
  }

  function showConfirm(title, text = "", opts = {}) {
    ensureConfirmDom();
    if (state.cfmResolve) {
      const old = state.cfmResolve;
      state.cfmResolve = null;
      old(false);
    }
    state.cfmLastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const okText = opts && opts.okText ? String(opts.okText) : "Подтвердить";
    const cancelText = opts && opts.cancelText ? String(opts.cancelText) : "Отмена";
    const danger = Boolean(opts && opts.danger);

    state.els.cfmTitle.textContent = String(title ?? "Подтверди действие");
    state.els.cfmDesc.textContent = String(text ?? "");
    state.els.cfmDesc.hidden = !text;
    state.els.cfmCancel.textContent = cancelText;
    state.els.cfmOk.textContent = okText;
    state.els.cfmOk.classList.toggle("cc-cfm-btn-danger", danger);
    state.els.cfmOk.classList.toggle("cc-cfm-btn-primary", !danger);
    state.els.cfmBackdrop.hidden = false;

    requestAnimationFrame(() => {
      if (state.cfmResolve) {
        (danger ? state.els.cfmCancel : state.els.cfmOk).focus();
      }
    });

    return new Promise((resolve) => {
      state.cfmResolve = resolve;
    });
  }

  // ── Global keyboard, input & visibility listeners ─────────────────────────
  function onGlobalKeydown(e) {
    // Ctrl+K / Cmd+K (works in both EN and RU keyboard layouts)
    const keyLow = typeof e.key === "string" ? e.key.toLowerCase() : "";
    const isK = e.code === "KeyK" || keyLow === "k" || keyLow === "л";
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && isK) {
      e.preventDefault();
      if (state.cfmResolve) return;
      if (state.palOpen) closePalette();
      else openPalette();
      return;
    }

    // Escape closes active overlay
    if (e.key === "Escape") {
      if (state.cfmResolve) {
        e.preventDefault();
        finishConfirm(false);
      } else if (state.helpOpen) {
        e.preventDefault();
        closeHelp();
      } else if (state.palOpen) {
        e.preventDefault();
        closePalette();
      }
      return;
    }

    // `?` toggles keyboard shortcuts help modal (EN Shift+/ or RU ?)
    const isQuestion = e.key === "?" || (e.shiftKey && e.code === "Slash");
    if (isQuestion && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (state.cfmResolve || state.palOpen) return;
      if (isEditableTarget(e.target) || isEditableTarget(document.activeElement)) return;
      e.preventDefault();
      if (state.helpOpen) closeHelp();
      else openHelp();
      return;
    }

    // Alt+1..Alt+8 instant tab switching (ignored while typing or modal open)
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      if (state.palOpen || state.helpOpen || state.cfmResolve) return;
      if (isEditableTarget(e.target) || isEditableTarget(document.activeElement)) return;
      const digit = e.code && e.code.startsWith("Digit") ? e.code.slice(5) : e.key;
      const hit = PAGE_SHORTCUTS.find((p) => p.digit === digit);
      if (hit) {
        e.preventDefault();
        const app = cc();
        if (app && typeof app.navigate === "function") {
          app.navigate(hit.page);
        }
      }
    }
  }

  function onGlobalInput(e) {
    if (e.target && e.target.tagName === "INPUT" && e.target.type === "range") {
      paintRangeFill(e.target);
    }
  }

  function onVisibilityChange() {
    if (!document.hidden) syncTimerPill(true);
  }

  function init() {
    wrapNavigateOnce();
    injectSidebarHint();
    paintAllRanges(document);

    if (state.initialized) {
      syncTimerPill(true);
      return window.CC_COMFORT;
    }
    state.initialized = true;

    ensurePaletteDom();
    ensureHelpDom();
    ensureConfirmDom();
    ensureTimerPillDom();
    document.addEventListener("keydown", onGlobalKeydown);
    document.addEventListener("input", onGlobalInput);
    document.addEventListener("visibilitychange", onVisibilityChange);

    if (!state.timerPoll) {
      state.timerPoll = setInterval(() => syncTimerPill(false), 500);
    }
    syncTimerPill(true);

    const host = document.getElementById("pageHost");
    if (host && typeof MutationObserver === "function" && !state.rangeObserver) {
      state.rangeObserver = new MutationObserver((muts) => {
        for (const m of muts) {
          if (m.type === "childList" && m.addedNodes.length > 0) {
            scheduleRangePaint();
            return;
          }
        }
      });
      state.rangeObserver.observe(host, { childList: true, subtree: true });
    }
    return window.CC_COMFORT;
  }

  window.CC_COMFORT = {
    init,
    openPalette,
    closePalette,
    openHelp,
    closeHelp,
    confirm: showConfirm,
    syncTimerPill,
    startTimerPreset,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => init(), { once: true });
  } else {
    init();
  }
})();
