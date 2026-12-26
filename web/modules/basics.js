// Launcher, Quick Actions, Quick Notes, Timer & Clipboard History (OLED Comfort Edition)
window.CC.modules = window.CC.modules || {};

(function () {
  function injectBasicsStyles() {
    if (document.getElementById("cc-basics-style")) return;
    const style = document.createElement("style");
    style.id = "cc-basics-style";
    style.textContent = `
      .bs-toolbar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
      .bs-search-wrap { position: relative; flex: 1 1 210px; min-width: 170px; }
      .bs-search-wrap .input { padding-left: 31px; padding-right: 30px; }
      .bs-search-ico {
        position: absolute; left: 10px; top: 50%; transform: translateY(-50%);
        font-size: 12.5px; color: var(--muted); pointer-events: none; line-height: 1;
      }
      .bs-search-clear {
        position: absolute; right: 6px; top: 50%; transform: translateY(-50%);
        width: 22px; height: 22px; border-radius: 6px; border: none;
        background: transparent; color: var(--muted); cursor: pointer;
        font-size: 12px; line-height: 1; display: none; place-items: center;
      }
      .bs-search-clear.visible { display: grid; }
      .bs-search-clear:hover { color: var(--text); background: var(--btn-bg-hover); }

      .bs-chips { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .bs-chip {
        display: inline-flex; align-items: center; gap: 5px;
        padding: 5.5px 10.5px; border-radius: 99px;
        border: 1px solid var(--border); background: var(--surface-sunken);
        color: var(--muted); font-size: 12px; font-weight: 500;
        cursor: pointer; font-family: inherit;
        transition: background 0.12s, border-color 0.12s, color 0.12s;
      }
      .bs-chip:hover { color: var(--text); border-color: var(--border-strong); background: var(--card-hover); }
      .bs-chip.active {
        background: var(--accent); border-color: transparent;
        color: var(--accent-ink); font-weight: 700;
      }
      .bs-chip-cnt { font-size: 10.5px; opacity: 0.74; font-variant-numeric: tabular-nums; }

      .bs-add-panel {
        border-color: var(--border-strong);
        background: var(--card);
        margin-bottom: 14px;
      }
      .bs-add-grid {
        display: grid;
        grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr) 168px;
        gap: 10px; align-items: end;
      }
      .bs-ico-btn {
        width: 30px; height: 30px; border-radius: 8px;
        border: 1px solid var(--border); background: var(--surface-raised);
        cursor: pointer; font-size: 14px;
        display: grid; place-items: center;
        transition: border-color 0.12s, background 0.12s;
      }
      .bs-ico-btn:hover { background: var(--btn-bg-hover); border-color: var(--border-strong); }
      .bs-ico-btn.active { border-color: var(--accent); background: var(--accent-soft); }

      /* Launcher tiles */
      .tile.is-launched {
        border-color: var(--ok-border);
        background: var(--ok-bg);
      }
      .tile.is-err {
        border-color: var(--danger-border);
        background: var(--danger-bg);
      }
      .tile.is-broken {
        border-style: dashed;
        border-color: var(--warn-border);
        background: var(--surface-sunken);
      }
      .tile.is-broken .tile-ico { opacity: 0.65; }
      .tile-sub {
        display: flex; align-items: center; justify-content: space-between;
        gap: 6px; min-height: 17px; min-width: 0;
      }
      .bs-tile-ok { color: var(--ok-text); font-weight: 700; font-size: 11px; }
      .bs-tile-err { color: var(--danger-text); font-weight: 700; font-size: 11px; }
      .bs-tile-warn {
        display: inline-flex; align-items: center; gap: 3px;
        color: var(--warn-text); background: var(--warn-bg);
        border: 1px solid var(--warn-border);
        border-radius: 5px; padding: 0 5px;
        font-size: 10px; font-weight: 600; line-height: 1.5;
        white-space: nowrap;
      }
      .bs-tile-kind {
        font-size: 10px; color: var(--muted); opacity: 0.85;
        border: 1px solid var(--border); border-radius: 5px;
        padding: 0 5px; line-height: 1.45; flex-shrink: 0;
      }
      .tile-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .tile-del.bs-armed {
        opacity: 1; width: auto; padding: 0 7px;
        border-color: var(--danger);
        background: var(--danger-bg);
        color: var(--danger-text);
        font-weight: 700; font-size: 10.5px;
      }

      /* Quick Actions safety groups */
      .bs-qa-group { display: flex; flex-direction: column; gap: 9px; }
      .bs-qa-group + .bs-qa-group {
        margin-top: 14px; padding-top: 14px;
        border-top: 1px solid var(--border);
      }
      .bs-qa-head {
        display: flex; align-items: center; justify-content: space-between;
        gap: 8px; flex-wrap: wrap;
        font-size: 11.5px; font-weight: 600; color: var(--muted);
        text-transform: uppercase; letter-spacing: 0.05em;
      }
      .bs-qa-head.is-caution { color: var(--warn-text); }
      .bs-qa-note {
        font-size: 11px; font-weight: 500; text-transform: none;
        letter-spacing: 0; color: var(--muted);
      }
      .bs-qa-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(195px, 1fr));
        gap: 8px;
      }
      .bs-qa-grid .btn {
        justify-content: flex-start; text-align: left;
        min-width: 0; overflow: hidden; text-overflow: ellipsis;
      }
      .btn.bs-risky {
        border-color: var(--border-input);
        background: var(--surface-sunken);
      }
      .btn.bs-risky:hover {
        border-color: var(--danger-border);
        background: var(--danger-bg);
      }
      .btn.bs-armed,
      .btn.bs-armed:hover {
        border-color: var(--danger);
        background: var(--danger-bg);
        color: var(--danger-text);
        font-weight: 700;
      }

      .bs-empty {
        grid-column: 1 / -1;
        padding: 20px 14px; border-radius: 12px;
        border: 1px dashed var(--border-strong); background: var(--surface-sunken);
        display: flex; align-items: center; justify-content: space-between;
        gap: 12px; flex-wrap: wrap; color: var(--muted); font-size: 12.5px;
      }

      /* Tools layout safety */
      .bs-col { min-width: 0; }

      /* Notes */
      .bs-notes-pills {
        display: flex; flex-wrap: wrap; gap: 6px;
        max-height: 118px; overflow-y: auto; padding-right: 2px;
      }
      .bs-notes-pills .btn { max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
      .bs-status-pill {
        display: inline-flex; align-items: center; gap: 6px;
        font-size: 11.5px; font-weight: 600; font-variant-numeric: tabular-nums;
      }
      .bs-status-pill.is-saved { color: var(--ok-text); }
      .bs-status-pill.is-dirty { color: var(--warn-text); }
      .bs-status-pill.is-saving { color: var(--muted); }
      .bs-status-pill.is-err { color: var(--danger-text); }
      .bs-status-pill.is-idle { color: var(--muted); font-weight: 500; }
      .bs-status-dot {
        width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0;
        background: currentColor;
      }
      .bs-saved-meta { font-size: 11.5px; color: var(--muted); font-variant-numeric: tabular-nums; }
      .bs-kbd {
        font-family: Consolas, monospace; font-size: 10.5px;
        padding: 1px 5px; border-radius: 5px;
        background: rgba(0, 0, 0, 0.24); border: 1px solid rgba(0, 0, 0, 0.3);
        opacity: 0.88;
      }

      /* Timer */
      .bs-timer-status {
        font-size: 11px; font-weight: 600; padding: 2px 8px;
        border-radius: 99px; background: var(--pill-bg);
        border: 1px solid var(--border); color: var(--muted);
      }
      .bs-timer-status.is-run {
        background: var(--accent-soft); border-color: var(--accent-border); color: var(--accent);
      }
      .bs-timer-status.is-paused {
        background: var(--warn-bg); border-color: var(--warn-border); color: var(--warn-text);
      }
      .bs-timer-status.is-done {
        background: var(--ok-bg); border-color: var(--ok-border); color: var(--ok-text);
      }
      .bs-timer-track {
        height: 5px; width: 100%; border-radius: 99px;
        background: var(--track); overflow: hidden; margin-top: 6px;
      }
      .bs-timer-fill {
        height: 100%; width: 0%; border-radius: 99px;
        background: var(--accent); transition: width 0.25s linear, background-color 0.2s;
      }
      .bs-timer-fill.is-paused { background: var(--warn); }
      .bs-timer-fill.is-done { background: var(--ok); }
      .bs-timer-label-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .bs-label-chip {
        padding: 3.5px 8.5px; border-radius: 99px;
        border: 1px solid var(--border); background: var(--surface-sunken);
        color: var(--muted); font-size: 11px; cursor: pointer; font-family: inherit;
        transition: border-color 0.12s, color 0.12s;
      }
      .bs-label-chip:hover { color: var(--text); border-color: var(--border-strong); }
      .bs-custom-min { display: flex; align-items: center; gap: 6px; justify-content: center; flex-wrap: wrap; }
      .bs-custom-min .input {
        width: 124px; padding: 6px 9px; font-size: 12px;
        font-variant-numeric: tabular-nums; text-align: center;
      }
      .bs-preset.active {
        background: var(--accent-soft); border-color: var(--accent);
        color: var(--text); font-weight: 700;
      }

      /* Clipboard */
      .bs-clip-list {
        display: flex; flex-direction: column; gap: 6px;
        max-height: 280px; overflow-y: auto; padding-right: 2px; min-width: 0;
      }
      .bs-clip-row {
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
        padding: 8px 10px; border-radius: 10px; min-width: 0;
        background: var(--surface-sunken); border: 1px solid var(--border);
        cursor: pointer; transition: background 0.12s, border-color 0.12s;
      }
      .bs-clip-row:hover { background: var(--card-hover); border-color: var(--border-strong); }
      .bs-clip-row.is-copied {
        border-color: var(--ok-border);
        background: var(--ok-bg);
      }
      .bs-clip-main { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 3px; overflow: hidden; }
      .bs-clip-text {
        font-size: 12.5px; color: var(--text);
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        min-width: 0;
      }
      .bs-clip-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .bs-clip-chip {
        font-size: 10.5px; color: var(--muted); font-variant-numeric: tabular-nums;
        padding: 1px 6px; border-radius: 5px;
        background: var(--pill-bg); border: 1px solid var(--border);
      }
      .bs-clip-chip.is-pin {
        color: var(--accent); border-color: var(--accent-border); background: var(--accent-soft);
      }
      .bs-clip-badge { font-size: 10.5px; font-weight: 700; color: var(--ok-text); }
      .bs-clip-actions { display: flex; align-items: center; gap: 5px; flex-shrink: 0; }
      .bs-empty-inline {
        padding: 12px 11px; border-radius: 10px;
        border: 1px dashed var(--border-strong); background: var(--surface-sunken);
        color: var(--muted); font-size: 12px;
        display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
      }

      @media (max-width: 960px) {
        .bs-add-grid { grid-template-columns: 1fr; }
        .bs-qa-grid { grid-template-columns: repeat(auto-fill, minmax(165px, 1fr)); }
      }
    `;
    document.head.appendChild(style);
  }

  function runCleanup(CC) {
    if (typeof CC._basicsCleanup === "function") {
      try { CC._basicsCleanup(); } catch {}
      CC._basicsCleanup = null;
    }
  }

  function isOverlayOpen() {
    const pal = document.getElementById("ccPalBackdrop");
    const cfm = document.getElementById("ccConfirmBackdrop");
    return Boolean((pal && !pal.hidden) || (cfm && !cfm.hidden));
  }

  function findByData(root, dataAttr, val) {
    if (!root) return null;
    const nodes = root.querySelectorAll(`[${dataAttr}]`);
    for (let i = 0; i < nodes.length; i++) {
      if (nodes[i].getAttribute(dataAttr) === String(val)) return nodes[i];
    }
    return null;
  }

  function textStats(str) {
    const s = String(str || "");
    const chars = s.length;
    const trimmed = s.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    return `${words} сл. · ${chars.toLocaleString("ru-RU")} симв.`;
  }

  function clipTitle(text) {
    const first = String(text || "").split(/\r?\n/).find((ln) => ln.trim()) || "";
    const clean = first.trim().replace(/\s+/g, " ");
    if (!clean) return "Из буфера";
    return clean.length > 38 ? `${clean.slice(0, 38)}…` : clean;
  }

  function clipPreview(text, maxLen = 220) {
    const raw = String(text || "");
    const sample = raw.length > maxLen * 3 ? raw.slice(0, maxLen * 3) : raw;
    const clean = sample.replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ").trim();
    if (!clean) return "(пустая строка)";
    if (clean.length > maxLen) return `${clean.slice(0, maxLen).trimEnd()}…`;
    if (raw.length > maxLen * 3) return `${clean}…`;
    return clean;
  }

  function clipLineCount(text) {
    const raw = String(text || "");
    if (!raw) return 0;
    const sample = raw.length > 12000 ? raw.slice(0, 12000) : raw;
    return sample.split(/\r?\n/).length;
  }

  function normalizeTarget(raw) {
    const t = String(raw || "").trim().replace(/^"+|"+$/g, "");
    if (!t) return "";
    if (/^(https?|steam):\/\//i.test(t)) return t;
    if (/^[a-zA-Z]:[\\/]/.test(t) || t.startsWith("\\\\")) return t;
    if (
      !/\s/.test(t) &&
      /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(t) &&
      !/\.(exe|bat|cmd|lnk|msi|msc)$/i.test(t)
    ) {
      return `https://${t}`;
    }
    return t;
  }

  function fmtTimer(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    if (h > 0) {
      return `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
    }
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  function ensureAudioCtx(CC) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!CC._basicsAudioCtx || CC._basicsAudioCtx.state === "closed") {
        CC._basicsAudioCtx = new Ctx();
      }
      if (CC._basicsAudioCtx.state === "suspended") {
        CC._basicsAudioCtx.resume().catch(() => {});
      }
      return CC._basicsAudioCtx;
    } catch {
      return null;
    }
  }

  function playGentleChime(CC) {
    const ctx = ensureAudioCtx(CC);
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
        const over = ctx.createOscillator();
        const g = ctx.createGain();
        const gOver = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + t);
        over.type = "triangle";
        over.frequency.setValueAtTime(freq * 2, now + t);
        g.gain.setValueAtTime(0.0001, now + t);
        g.gain.exponentialRampToValueAtTime(gain, now + t + 0.025);
        g.gain.exponentialRampToValueAtTime(0.0001, now + t + dur);
        gOver.gain.setValueAtTime(0.0001, now + t);
        gOver.gain.exponentialRampToValueAtTime(gain * 0.16, now + t + 0.02);
        gOver.gain.exponentialRampToValueAtTime(0.0001, now + t + dur * 0.55);
        osc.connect(g);
        over.connect(gOver);
        gOver.connect(g);
        g.connect(ctx.destination);
        osc.start(now + t);
        over.start(now + t);
        osc.stop(now + t + dur + 0.05);
        over.stop(now + t + dur + 0.05);
      });
    } catch {}
  }

  function catGroup(it) {
    const c = String(it && it.category || "").toLowerCase();
    if (c === "game" || c === "minecraft") return "games";
    if (c === "app" || c === "steam" || c === "epic" || c === "launcher") return "apps";
    return "custom";
  }

  function catLabel(it) {
    const c = String(it && it.category || "").toLowerCase();
    const map = {
      minecraft: "Minecraft",
      game: "Игра",
      steam: "Steam",
      epic: "Epic",
      launcher: "Лаунчер",
      app: "Программа",
      custom: it && it.kind === "url" ? "Сайт" : "Своё",
    };
    return map[c] || (it && it.category) || "Своё";
  }

  function kindBadge(it) {
    if (it.kind === "url") return "URL";
    if (it.kind === "folder") return "папка";
    const target = String(it.target || "");
    if (target && !/\.(exe|bat|cmd|lnk|msi)$/i.test(target) && /^[a-zA-Z]:[\\/]/.test(target)) return "папка";
    return ".exe";
  }

  function emitTimerChange() {
    try {
      window.dispatchEvent(new CustomEvent("cc:timer-change"));
    } catch {}
  }

  function stopGlobalTimerInterval(CC) {
    const t = CC.activeTimer;
    if (t.interval) {
      clearInterval(t.interval);
      t.interval = null;
    }
    t.endsAt = null;
  }

  function startGlobalTimerTicker(CC) {
    const t = CC.activeTimer;
    if (t.interval) {
      clearInterval(t.interval);
      t.interval = null;
    }
    t.endsAt = Date.now() + Math.max(0, t.remaining) * 1000;
    t.interval = setInterval(() => {
      if (!t.running) {
        t.endsAt = null;
        return;
      }
      if (!t.endsAt) {
        t.endsAt = Date.now() + Math.max(0, t.remaining) * 1000;
      }
      const nextRem = Math.max(0, Math.ceil((t.endsAt - Date.now()) / 1000));
      if (nextRem !== t.remaining) {
        t.remaining = nextRem;
      }
      if (t.remaining <= 0) {
        stopGlobalTimerInterval(CC);
        t.remaining = 0;
        t.running = false;
        t.done = true;
        if (t.sound !== false) playGentleChime(CC);
        CC.toast(`⏰ Таймер «${t.label || "Таймер"}» завершён!`, "ok");
        emitTimerChange();
      }
    }, 250);
  }

  const LN_FILTERS = [
    { key: "all", label: "Все" },
    { key: "games", label: "Игры" },
    { key: "apps", label: "Программы" },
    { key: "custom", label: "Свои" },
  ];

  const SAFE_ACTIONS = [
    { act: "snip", label: "✂️ Скриншот области" },
    { act: "open_downloads", label: "📥 Загрузки" },
    { act: "open_desktop", label: "🖥️ Рабочий стол" },
    { act: "open_mods", label: "🧊 Моды Minecraft" },
    { act: "open_oge", label: "📚 Папка ОГЭ" },
    { act: "open_sound", label: "🔊 Настройки звука" },
    { act: "open_taskmgr", label: "📊 Диспетчер задач" },
    { act: "clean_temp", label: "🧹 Почистить Temp" },
    { act: "shutdown_cancel", label: "✖️ Отменить выкл." },
  ];

  const RISKY_ACTIONS = [
    { act: "recycle_bin", label: "🗑️ Очистить корзину", confirmLabel: "⚠️ Точно очистить?" },
    { act: "restart_explorer", label: "🔄 Перезапуск Проводника", confirmLabel: "⚠️ Перезапустить?" },
    { act: "lock", label: "🔒 Заблокировать ПК", confirmLabel: "⚠️ Точно заблокировать?" },
    { act: "sleep", label: "🌙 Спящий режим", confirmLabel: "⚠️ Точно в сон?" },
    { act: "shutdown_30", label: "⏱️ Выкл. через 30 мин", confirmLabel: "⚠️ Выкл. через 30 мин?" },
    { act: "shutdown_60", label: "⏱️ Выкл. через 60 мин", confirmLabel: "⚠️ Выкл. через 60 мин?" },
  ];

  const ALL_ACTIONS = SAFE_ACTIONS.concat(RISKY_ACTIONS);
  const RISKY_MAP = Object.fromEntries(RISKY_ACTIONS.map((a) => [a.act, a]));
  const QUICK_ICONS = ["🌐", "📁", "🎮", "💬", "🎬", "📚", "🚀", "🎵"];

  window.CC.modules.launcher = async function (host) {
    injectBasicsStyles();
    const CC = window.CC;
    runCleanup(CC);
    const mountSeq = (CC._basicsMountSeq = (CC._basicsMountSeq || 0) + 1);

    let items = [];
    let loadErr = "";
    try {
      const raw = await CC.api("launcher_list");
      items = Array.isArray(raw) ? raw : [];
    } catch (err) {
      loadErr = err && err.message ? err.message : String(err);
    }
    if (CC.page !== "launcher" || CC._basicsMountSeq !== mountSeq) return;

    let query = "";
    let activeCat = "all";
    let showAdd = false;
    let addBusy = false;
    let rescanBusy = false;
    let draft = { name: "", target: "", category: "custom", icon: "🚀" };
    let iconTouched = false;
    let catTouched = false;

    const tileStates = new Map(); // id -> { kind: "ok"|"err", timer }
    const armedActs = new Map(); // act -> { timer, at }
    const armedDels = new Map(); // id -> { timer, at }
    const actBusy = new Set();

    function cleanupTimers() {
      tileStates.forEach((st) => clearTimeout(st.timer));
      tileStates.clear();
      armedActs.forEach((a) => clearTimeout(a.timer));
      armedActs.clear();
      armedDels.forEach((d) => clearTimeout(d.timer));
      armedDels.clear();
    }

    function matches(it) {
      if (activeCat !== "all" && catGroup(it) !== activeCat) return false;
      const q = query.trim().toLowerCase();
      if (!q) return true;
      return (
        String(it.name || "").toLowerCase().includes(q) ||
        String(it.category || "").toLowerCase().includes(q) ||
        catLabel(it).toLowerCase().includes(q) ||
        String(it.target || "").toLowerCase().includes(q)
      );
    }

    function catCounts() {
      const c = { all: items.length, games: 0, apps: 0, custom: 0 };
      items.forEach((it) => { c[catGroup(it)] = (c[catGroup(it)] || 0) + 1; });
      return c;
    }

    function disarmAct(act) {
      const entry = armedActs.get(act);
      if (entry) clearTimeout(entry.timer);
      armedActs.delete(act);
      const btn = findByData(host, "data-act", act);
      if (btn) {
        const meta = ALL_ACTIONS.find((a) => a.act === act);
        btn.classList.remove("bs-armed");
        if (meta) btn.textContent = meta.label;
      }
    }

    function disarmAllActs() {
      Array.from(armedActs.keys()).forEach((act) => disarmAct(act));
    }

    function disarmDel(id) {
      const entry = armedDels.get(id);
      if (entry) clearTimeout(entry.timer);
      armedDels.delete(id);
      const btn = findByData(host, "data-del", id);
      if (btn) {
        btn.classList.remove("bs-armed");
        btn.textContent = "✕";
        btn.title = "Убрать";
      }
    }

    function disarmAllDels() {
      Array.from(armedDels.keys()).forEach((id) => disarmDel(id));
    }

    function tileSubHtml(item, st) {
      if (st) {
        return st.kind === "ok"
          ? `<span class="bs-tile-ok">Запущено ✓</span>`
          : `<span class="bs-tile-err">Не удалось</span>`;
      }
      if (item.exists === false) {
        return `<span class="bs-tile-warn">⚠ Путь не найден</span><span class="bs-tile-kind">${CC.esc(kindBadge(item))}</span>`;
      }
      return `<span>${CC.esc(catLabel(item))}</span><span class="bs-tile-kind">${CC.esc(kindBadge(item))}</span>`;
    }

    function setTileFeedback(id, kind) {
      const prev = tileStates.get(id);
      if (prev) clearTimeout(prev.timer);
      const timer = setTimeout(() => {
        tileStates.delete(id);
        if (CC.page !== "launcher" || CC._basicsMountSeq !== mountSeq) return;
        const el = findByData(host, "data-run", id);
        if (el) {
          el.classList.remove("is-launched", "is-err");
          const item = items.find((x) => x.id === id);
          const sub = el.querySelector(".tile-sub");
          if (sub && item) sub.innerHTML = tileSubHtml(item, null);
        }
      }, kind === "ok" ? 3000 : 2800);
      tileStates.set(id, { kind, timer });

      const el = findByData(host, "data-run", id);
      if (el) {
        el.classList.toggle("is-launched", kind === "ok");
        el.classList.toggle("is-err", kind === "err");
        const sub = el.querySelector(".tile-sub");
        if (sub) sub.innerHTML = tileSubHtml(items.find((x) => x.id === id) || {}, { kind });
      }
    }

    function syncAddForm() {
      const panel = document.getElementById("lnAddPanel");
      const toggle = document.getElementById("lnAddToggle");
      if (panel) panel.style.display = showAdd ? "block" : "none";
      if (toggle) {
        toggle.textContent = showAdd ? "✕ Скрыть форму" : "+ Добавить";
      }
      if (showAdd) {
        const targetEl = document.getElementById("lnAddTarget");
        if (targetEl) targetEl.focus();
      }
    }

    const onKeyDown = (e) => {
      if (CC.page !== "launcher" || CC._basicsMountSeq !== mountSeq) {
        window.removeEventListener("keydown", onKeyDown);
        return;
      }
      if (isOverlayOpen()) return;
      if (e.key === "Escape") {
        if (armedActs.size > 0 || armedDels.size > 0) {
          disarmAllActs();
          disarmAllDels();
          return;
        }
        if (showAdd) {
          showAdd = false;
          syncAddForm();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    CC._basicsCleanup = () => {
      window.removeEventListener("keydown", onKeyDown);
      cleanupTimers();
    };

    function drawChips() {
      const wrap = document.getElementById("lnChips");
      if (!wrap) return;
      const counts = catCounts();
      wrap.innerHTML = LN_FILTERS.map((f) => `
        <button type="button" class="bs-chip ${activeCat === f.key ? "active" : ""}" data-cat="${f.key}">
          <span>${CC.esc(f.label)}</span>
          <span class="bs-chip-cnt">${counts[f.key] || 0}</span>
        </button>`).join("");
      wrap.querySelectorAll("[data-cat]").forEach((b) => {
        b.onclick = () => {
          activeCat = b.dataset.cat;
          disarmAllDels();
          drawChips();
          drawGrid();
        };
      });
    }

    function drawGrid() {
      const grid = document.getElementById("lnGrid");
      const cntEl = document.getElementById("lnCount");
      if (!grid) return;
      const filtered = items.filter(matches);
      const brokenCount = items.filter((it) => it.exists === false).length;
      if (cntEl) {
        const base = filtered.length === items.length
          ? `${items.length} шт.`
          : `${filtered.length} из ${items.length} шт.`;
        cntEl.textContent = brokenCount ? `${base} · битых: ${brokenCount}` : base;
      }
      if (!filtered.length) {
        const msg = loadErr
          ? `Не удалось загрузить список: ${CC.esc(loadErr)}`
          : (items.length
              ? "По этому запросу ничего не нашлось."
              : "Список пока пуст — добавь игру, программу, папку или сайт.");
        const actionBtn = items.length
          ? `<button type="button" class="btn btn-sm" id="lnResetFilter">Сбросить фильтр</button>`
          : `<button type="button" class="btn btn-primary btn-sm" id="lnEmptyAdd">+ Добавить ярлык</button>`;
        grid.innerHTML = `<div class="bs-empty"><span>${msg}</span>${actionBtn}</div>`;
        const rb = document.getElementById("lnResetFilter");
        if (rb) rb.onclick = () => {
          query = "";
          activeCat = "all";
          const si = document.getElementById("lnSearch");
          if (si) { si.value = ""; si.focus(); }
          document.getElementById("lnSearchClear")?.classList.remove("visible");
          drawChips();
          drawGrid();
        };
        const ab = document.getElementById("lnEmptyAdd");
        if (ab) ab.onclick = () => { showAdd = true; syncAddForm(); };
        return;
      }

      grid.innerHTML = filtered.map((it) => {
        const st = tileStates.get(it.id);
        const delArmed = armedDels.has(it.id);
        const broken = it.exists === false;
        const cls = [
          st ? (st.kind === "ok" ? "is-launched" : "is-err") : "",
          broken && !st ? "is-broken" : "",
        ].filter(Boolean).join(" ");
        const tip = broken
          ? `Путь не найден: ${it.target || it.name}`
          : (it.target || it.name || "");
        return `
          <div class="tile ${cls}" data-run="${CC.esc(it.id)}" title="${CC.esc(tip)}" role="button" tabindex="0">
            <button type="button" class="tile-del ${delArmed ? "bs-armed" : ""}" data-del="${CC.esc(it.id)}" title="${delArmed ? "Нажми ещё раз, чтобы убрать" : "Убрать"}" aria-label="Убрать ${CC.esc(it.name)}">${delArmed ? "Убрать?" : "✕"}</button>
            <div class="tile-ico">${CC.esc(it.icon || "🚀")}</div>
            <div class="tile-name">${CC.esc(it.name)}</div>
            <div class="tile-sub">${tileSubHtml(it, st)}</div>
          </div>`;
      }).join("");

      const runTile = async (id) => {
        const item = items.find((x) => x.id === id);
        if (armedDels.has(id)) {
          disarmDel(id);
          return;
        }
        try {
          const r = await CC.api("launcher_run", id);
          if (CC.page !== "launcher" || CC._basicsMountSeq !== mountSeq) return;
          if (r && r.ok) {
            setTileFeedback(id, "ok");
            CC.toast(`Запущено: ${item ? item.name : ""} ✓`, "ok");
          } else {
            setTileFeedback(id, "err");
            CC.toast((r && r.error) || "Ошибка запуска", "err");
          }
        } catch (err) {
          if (CC.page !== "launcher" || CC._basicsMountSeq !== mountSeq) return;
          setTileFeedback(id, "err");
          CC.toast(`Ошибка: ${err && err.message ? err.message : err}`, "err");
        }
      };

      grid.querySelectorAll("[data-run]").forEach((t) => {
        t.onclick = (e) => {
          if (e.target.closest("[data-del]")) return;
          runTile(t.dataset.run);
        };
        t.onkeydown = (e) => {
          if (e.target !== t) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            runTile(t.dataset.run);
          }
        };
      });

      grid.querySelectorAll("[data-del]").forEach((b) => {
        b.onclick = async (e) => {
          e.stopPropagation();
          const id = b.dataset.del;
          const armed = armedDels.get(id);
          if (!armed) {
            disarmAllDels();
            disarmAllActs();
            const timer = setTimeout(() => disarmDel(id), 4500);
            armedDels.set(id, { timer, at: Date.now() });
            b.classList.add("bs-armed");
            b.textContent = "Убрать?";
            b.title = "Нажми ещё раз, чтобы убрать";
            return;
          }
          if (Date.now() - armed.at < 220) return;
          disarmDel(id);
          b.disabled = true;
          try {
            const r = await CC.api("launcher_delete", id);
            if (CC.page !== "launcher" || CC._basicsMountSeq !== mountSeq) return;
            if (r && r.ok) {
              const prev = tileStates.get(id);
              if (prev) { clearTimeout(prev.timer); tileStates.delete(id); }
              items = Array.isArray(r.items) ? r.items : items.filter((x) => x.id !== id);
              CC.toast("Ярлык убран", "info");
              drawChips();
              drawGrid();
            } else {
              b.disabled = false;
              CC.toast((r && r.error) || "Не удалось убрать ярлык", "err");
            }
          } catch (err) {
            b.disabled = false;
            CC.toast(`Ошибка: ${err && err.message ? err.message : err}`, "err");
          }
        };
      });
    }

    function autoDetectTargetMeta(rawVal) {
      const val = normalizeTarget(rawVal);
      if (!val) return;
      if (/^steam:\/\//i.test(val)) {
        if (!iconTouched) draft.icon = "🎮";
        if (!catTouched) draft.category = "game";
      } else if (/^https?:\/\//i.test(val)) {
        if (!iconTouched) draft.icon = "🌐";
        if (!catTouched) draft.category = "custom";
      } else if (/\.(exe|bat|cmd|lnk|msi)$/i.test(val)) {
        if (!iconTouched) draft.icon = "🚀";
        if (!catTouched) draft.category = "app";
      } else if (/^[a-zA-Z]:[\\/]/.test(val) || val.startsWith("\\\\")) {
        if (!iconTouched) draft.icon = "📁";
        if (!catTouched) draft.category = "custom";
      }
      const icoEl = document.getElementById("lnAddIcon");
      const catEl = document.getElementById("lnAddCat");
      if (icoEl) icoEl.value = draft.icon;
      if (catEl) catEl.value = draft.category;
      host.querySelectorAll("[data-ico]").forEach((b) => {
        b.classList.toggle("active", b.dataset.ico === draft.icon);
      });
    }

    function render() {
      disarmAllActs();
      disarmAllDels();
      host.innerHTML = `
        <div class="page-head">
          <div>
            <div class="page-title">Игры и быстрые действия</div>
            <div class="page-sub">Ярлыки игр, программ, сайтов и безопасные команды Windows</div>
          </div>
          <div class="row">
            <button type="button" class="btn btn-sm" id="lnRescan">🔄 Пересканировать</button>
            <button type="button" class="btn btn-primary btn-sm" id="lnAddToggle">${showAdd ? "✕ Скрыть форму" : "+ Добавить"}</button>
          </div>
        </div>

        <div class="card bs-add-panel" id="lnAddPanel" style="display:${showAdd ? "block" : "none"}">
          <div class="card-title">
            <span>➕ Новый ярлык</span>
            <span class="card-muted">Вставь ссылку, путь к папке или выбери файл программы</span>
          </div>
          <div class="bs-add-grid">
            <div>
              <label class="field-label" for="lnAddTarget">Ссылка, папка или программа</label>
              <div class="row" style="gap:6px;flex-wrap:nowrap">
                <input class="input" id="lnAddTarget" value="${CC.esc(draft.target)}" placeholder="https://youtube.com, D:\\Папка или .exe" />
                <button type="button" class="btn btn-sm" id="lnPickExe" title="Выбрать .exe / .bat / .lnk" style="flex-shrink:0">📂 Выбрать</button>
              </div>
            </div>
            <div>
              <label class="field-label" for="lnAddName">Название</label>
              <input class="input" id="lnAddName" value="${CC.esc(draft.name)}" placeholder="Например: YouTube или OBS" />
            </div>
            <div>
              <label class="field-label" for="lnAddCat">Категория</label>
              <select class="select" id="lnAddCat">
                <option value="custom" ${draft.category === "custom" ? "selected" : ""}>Свои / Сайты</option>
                <option value="game" ${draft.category === "game" ? "selected" : ""}>Игры</option>
                <option value="app" ${draft.category === "app" ? "selected" : ""}>Программы</option>
              </select>
            </div>
          </div>
          <div class="row-between mt-12">
            <div class="row" style="gap:6px">
              <span class="card-muted">Иконка:</span>
              <input class="input" id="lnAddIcon" value="${CC.esc(draft.icon)}" style="width:52px;text-align:center;padding:5px 6px" maxlength="4" />
              ${QUICK_ICONS.map((ic) => `<button type="button" class="bs-ico-btn ${draft.icon === ic ? "active" : ""}" data-ico="${CC.esc(ic)}" title="Выбрать ${CC.esc(ic)}">${CC.esc(ic)}</button>`).join("")}
            </div>
            <div class="row" style="gap:7px">
              <button type="button" class="btn btn-sm" id="lnAddCancel">Отмена</button>
              <button type="button" class="btn btn-primary btn-sm" id="lnAddSave">Добавить</button>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-title">
            <span>🎮 Игры, программы и свои</span>
            <span class="card-muted" id="lnCount">${items.length} шт.</span>
          </div>
          <div class="bs-toolbar">
            <div class="bs-search-wrap">
              <span class="bs-search-ico">⌕</span>
              <input class="input" id="lnSearch" value="${CC.esc(query)}" placeholder="Поиск по названию, категории или пути…" />
              <button type="button" class="bs-search-clear ${query ? "visible" : ""}" id="lnSearchClear" title="Очистить поиск">✕</button>
            </div>
            <div class="bs-chips" id="lnChips"></div>
          </div>
          <div class="tile-grid" id="lnGrid"></div>
        </div>

        <div class="card mt-16">
          <div class="card-title">
            <span>⚡ Быстрые действия</span>
            <span class="card-muted">Случайно не закроешь и не выключишь ПК</span>
          </div>

          <div class="bs-qa-group">
            <div class="bs-qa-head">
              <span>В 1 клик · безопасно</span>
              <span class="bs-qa-note">Папки, скриншоты, очистка Temp и настройки</span>
            </div>
            <div class="bs-qa-grid">
              ${SAFE_ACTIONS.map((a) => `
                <button type="button" class="btn" data-act="${CC.esc(a.act)}">${CC.esc(a.label)}</button>`).join("")}
            </div>
          </div>

          <div class="bs-qa-group">
            <div class="bs-qa-head is-caution">
              <span>⚠️ С подтверждением · 2 нажатия</span>
              <span class="bs-qa-note">Питание, блокировка, корзина и перезапуск</span>
            </div>
            <div class="bs-qa-grid">
              ${RISKY_ACTIONS.map((a) => `
                <button type="button" class="btn bs-risky" data-act="${CC.esc(a.act)}" title="Нажми 2 раза для подтверждения">${CC.esc(a.label)}</button>`).join("")}
            </div>
          </div>
        </div>
      `;

      drawChips();
      drawGrid();

      const lnSearch = document.getElementById("lnSearch");
      const lnSearchClear = document.getElementById("lnSearchClear");
      lnSearch.oninput = (e) => {
        query = e.target.value;
        lnSearchClear.classList.toggle("visible", query.length > 0);
        drawGrid();
      };
      lnSearchClear.onclick = () => {
        query = "";
        lnSearch.value = "";
        lnSearchClear.classList.remove("visible");
        drawGrid();
        lnSearch.focus();
      };

      document.getElementById("lnAddToggle").onclick = () => {
        showAdd = !showAdd;
        syncAddForm();
      };
      document.getElementById("lnAddCancel").onclick = () => {
        showAdd = false;
        syncAddForm();
      };

      const targetEl = document.getElementById("lnAddTarget");
      const nameEl = document.getElementById("lnAddName");
      const catEl = document.getElementById("lnAddCat");
      const iconEl = document.getElementById("lnAddIcon");
      const saveBtn = document.getElementById("lnAddSave");

      targetEl.oninput = (e) => {
        draft.target = e.target.value;
        autoDetectTargetMeta(draft.target);
      };
      nameEl.oninput = (e) => { draft.name = e.target.value; };
      catEl.onchange = (e) => { draft.category = e.target.value; catTouched = true; };
      iconEl.oninput = (e) => {
        draft.icon = e.target.value || "🚀";
        iconTouched = true;
        host.querySelectorAll("[data-ico]").forEach((b) => b.classList.toggle("active", b.dataset.ico === draft.icon));
      };
      host.querySelectorAll("[data-ico]").forEach((b) => {
        b.onclick = () => {
          draft.icon = b.dataset.ico;
          iconTouched = true;
          iconEl.value = draft.icon;
          host.querySelectorAll("[data-ico]").forEach((x) => x.classList.toggle("active", x === b));
        };
      });

      document.getElementById("lnPickExe").onclick = async () => {
        try {
          const p = await CC.api("launcher_pick_exe");
          if (CC.page !== "launcher" || CC._basicsMountSeq !== mountSeq) return;
          if (!p || !p.ok) return;
          draft.target = p.path || "";
          targetEl.value = draft.target;
          if (!nameEl.value.trim() && p.name) {
            draft.name = p.name;
            nameEl.value = p.name;
          }
          autoDetectTargetMeta(draft.target);
          nameEl.focus();
        } catch (err) {
          CC.toast(`Не удалось открыть выбор файла: ${err && err.message ? err.message : err}`, "err");
        }
      };

      const submitAdd = async () => {
        if (addBusy) return;
        const target = normalizeTarget(targetEl.value);
        const name = nameEl.value.trim();
        if (!target) {
          CC.toast("Укажи ссылку, папку или путь к программе", "err");
          targetEl.focus();
          return;
        }
        if (!name) {
          CC.toast("Придумай короткое название для ярлыка", "err");
          nameEl.focus();
          return;
        }
        const icon = (iconEl.value || "🚀").trim() || "🚀";
        const category = catEl.value || "custom";
        addBusy = true;
        saveBtn.disabled = true;
        try {
          const r = await CC.api("launcher_add", name, target, category, icon);
          if (CC.page !== "launcher" || CC._basicsMountSeq !== mountSeq) return;
          if (!r || !r.ok) {
            CC.toast((r && r.error) || "Не удалось добавить ярлык", "err");
            return;
          }
          items = Array.isArray(r.items) ? r.items : items;
          const addedGroup = r.item ? catGroup(r.item) : "custom";
          if (activeCat !== "all" && activeCat !== addedGroup) {
            activeCat = addedGroup;
          }
          draft = { name: "", target: "", category: "custom", icon: "🚀" };
          iconTouched = false;
          catTouched = false;
          showAdd = false;
          CC.toast(`Добавлено: ${name} ✓`, "ok");
          render();
        } catch (err) {
          CC.toast(`Ошибка: ${err && err.message ? err.message : err}`, "err");
        } finally {
          addBusy = false;
          if (saveBtn.isConnected) saveBtn.disabled = false;
        }
      };

      saveBtn.onclick = submitAdd;
      [targetEl, nameEl].forEach((inp) => {
        inp.addEventListener("keydown", (e) => {
          if (e.key === "Enter") { e.preventDefault(); submitAdd(); }
        });
      });

      const rescanBtn = document.getElementById("lnRescan");
      rescanBtn.onclick = async () => {
        if (rescanBusy) return;
        rescanBusy = true;
        rescanBtn.disabled = true;
        rescanBtn.textContent = "⏳ Обновляю…";
        try {
          const res = await CC.api("launcher_rescan");
          if (CC.page !== "launcher" || CC._basicsMountSeq !== mountSeq) return;
          if (Array.isArray(res)) items = res;
          loadErr = "";
          const broken = items.filter((it) => it.exists === false).length;
          CC.toast(
            broken ? `Список обновлён · битых путей: ${broken}` : `Список обновлён (${items.length} шт.) ✓`,
            broken ? "info" : "ok"
          );
          drawChips();
          drawGrid();
        } catch (err) {
          CC.toast(`Ошибка обновления: ${err && err.message ? err.message : err}`, "err");
        } finally {
          rescanBusy = false;
          if (rescanBtn.isConnected) {
            rescanBtn.disabled = false;
            rescanBtn.textContent = "🔄 Пересканировать";
          }
        }
      };

      host.querySelectorAll("[data-act]").forEach((b) => {
        b.onclick = async () => {
          const act = b.dataset.act;
          if (actBusy.has(act)) return;

          const risky = RISKY_MAP[act];
          if (risky) {
            const armed = armedActs.get(act);
            if (!armed) {
              disarmAllActs();
              disarmAllDels();
              b.classList.add("bs-armed");
              b.textContent = risky.confirmLabel;
              const timer = setTimeout(() => disarmAct(act), 5000);
              armedActs.set(act, { timer, at: Date.now() });
              CC.toast("Нажми ещё раз в течение 5 сек для подтверждения", "info");
              return;
            }
            if (Date.now() - armed.at < 240) return;
            disarmAct(act);
          }

          actBusy.add(act);
          b.disabled = true;
          try {
            const r = await CC.api("quick_action", act);
            if (!r || !r.ok) {
              CC.toast((r && r.error) || "Не удалось выполнить команду", "err");
              return;
            }
            if (act === "clean_temp") CC.toast(`Удалено файлов: ${r.removed} (освобождено ${r.freed_mb} МБ)`, "ok");
            else if (act === "recycle_bin") CC.toast("Корзина очищена ✓", "ok");
            else if (act === "restart_explorer") CC.toast("Проводник перезапускается ✓", "ok");
            else if (act === "lock") CC.toast("ПК заблокирован", "ok");
            else if (act === "sleep") CC.toast("Перевожу ПК в спящий режим", "info");
            else if (act === "shutdown_30") CC.toast("ПК выключится через 30 минут", "ok");
            else if (act === "shutdown_60") CC.toast("ПК выключится через 60 минут", "ok");
            else if (act === "shutdown_cancel") CC.toast("Автовыключение отменено ✓", "ok");
            else CC.toast("Готово ✓", "ok");
          } catch (err) {
            CC.toast(`Ошибка: ${err && err.message ? err.message : err}`, "err");
          } finally {
            actBusy.delete(act);
            if (b.isConnected) b.disabled = false;
          }
        };
      });
    }

    render();
  };

  window.CC.modules.tools = async function (host) {
    injectBasicsStyles();
    const CC = window.CC;
    runCleanup(CC);
    const mountSeq = (CC._basicsMountSeq = (CC._basicsMountSeq || 0) + 1);

    if (!CC.activeTimer || typeof CC.activeTimer !== "object") {
      CC.activeTimer = { remaining: 0, total: 0, running: false, interval: null, label: "Фокус" };
    }
    const timerState = CC.activeTimer;
    if (typeof timerState.sound !== "boolean") timerState.sound = true;
    if (!timerState.total && !timerState.running) timerState.total = 1500;
    if (!timerState.remaining && !timerState.running && !timerState.done) {
      timerState.remaining = timerState.total;
    }

    let notes = [];
    let clips = [];
    let initNotesErr = "";
    let initClipsErr = "";
    try {
      const [rawNotes, rawClips] = await Promise.all([
        CC.api("notes_list").catch((e) => { initNotesErr = e && e.message ? e.message : String(e); return []; }),
        CC.api("clipboard_list", "").catch((e) => { initClipsErr = e && e.message ? e.message : String(e); return []; }),
      ]);
      notes = Array.isArray(rawNotes) ? rawNotes : [];
      clips = Array.isArray(rawClips) ? rawClips : [];
    } catch {}
    if (CC.page !== "tools" || CC._basicsMountSeq !== mountSeq) return;

    let selNote = notes[0] || null;
    const normLf = (v) => String(v || "").replace(/\r\n?/g, "\n");
    const normOneLine = (v) => String(v || "").replace(/[\r\n]+/g, " ");
    let savedTitle = selNote ? normOneLine(selNote.title) : "";
    let savedText = selNote ? normLf(selNote.text) : "";
    let noteQ = "";
    let clipQ = "";
    let noteEpoch = 0;
    let noteSaving = false;
    let noteSaveError = "";
    let noteAutoTimer = null;
    let noteDelArm = null; // { timer, at }
    let clipClearArm = null; // { timer, at }
    let clipDebounceTimer = null;
    let clipReqSeq = 0;
    let timerUiSync = null;
    let lastTimerLblSeen = String(timerState.label || "");
    const clipCopiedTimers = new Map();

    function clearNoteAuto() {
      if (noteAutoTimer) {
        clearTimeout(noteAutoTimer);
        noteAutoTimer = null;
      }
    }

    function disarmNoteDel() {
      if (noteDelArm) { clearTimeout(noteDelArm.timer); noteDelArm = null; }
      const b = document.getElementById("qnDel");
      if (b) { b.classList.remove("bs-armed"); b.textContent = "Удалить"; }
    }

    function disarmClipClear() {
      if (clipClearArm) { clearTimeout(clipClearArm.timer); clipClearArm = null; }
      const b = document.getElementById("clClear");
      if (b) { b.classList.remove("bs-armed"); b.textContent = "Очистить всё"; }
    }

    function isNoteDirty() {
      const tEl = document.getElementById("qnTitle");
      const xEl = document.getElementById("qnText");
      if (!tEl || !xEl) return false;
      return tEl.value !== savedTitle || xEl.value !== savedText;
    }

    function hasSavableContent() {
      const tEl = document.getElementById("qnTitle");
      const xEl = document.getElementById("qnText");
      if (!tEl || !xEl) return false;
      return Boolean(selNote || tEl.value.trim() || xEl.value.trim());
    }

    function syncNoteMeta() {
      const statusEl = document.getElementById("qnDirty");
      const statsEl = document.getElementById("qnStats");
      const textEl = document.getElementById("qnText");
      if (statsEl && textEl) statsEl.textContent = textStats(textEl.value);
      if (!statusEl) return;

      if (noteSaving) {
        statusEl.innerHTML = `<span class="bs-status-pill is-saving"><span class="bs-status-dot"></span>Сохранение…</span>`;
      } else if (noteSaveError) {
        statusEl.innerHTML = `<span class="bs-status-pill is-err" title="${CC.esc(noteSaveError)}"><span class="bs-status-dot"></span>Ошибка сохранения</span>`;
      } else if (isNoteDirty() && hasSavableContent()) {
        statusEl.innerHTML = `<span class="bs-status-pill is-dirty"><span class="bs-status-dot"></span>Не сохранено…</span>`;
      } else if (selNote && selNote.updated) {
        statusEl.innerHTML = `<span class="bs-status-pill is-saved">Сохранено ✓ · ${CC.esc(selNote.updated)}</span>`;
      } else if (selNote) {
        statusEl.innerHTML = `<span class="bs-status-pill is-saved">Сохранено ✓</span>`;
      } else {
        statusEl.innerHTML = `<span class="bs-status-pill is-idle">Новая заметка</span>`;
      }
    }

    function scheduleAutoSave() {
      clearNoteAuto();
      noteSaveError = "";
      syncNoteMeta();
      if (!isNoteDirty() || !hasSavableContent()) return;
      noteAutoTimer = setTimeout(() => {
        noteAutoTimer = null;
        if (CC.page !== "tools" || CC._basicsMountSeq !== mountSeq) return;
        saveNote({ manual: false });
      }, 900);
    }

    async function saveNote({ manual = false, flushOnly = false } = {}) {
      clearNoteAuto();
      const tEl = document.getElementById("qnTitle");
      const xEl = document.getElementById("qnText");
      if (!tEl || !xEl) return false;

      if (!hasSavableContent()) {
        if (manual) CC.toast("Напиши заголовок или текст заметки", "info");
        return false;
      }
      if (!manual && !isNoteDirty()) return true;

      const reqEpoch = noteEpoch;
      const reqId = selNote ? selNote.id : null;
      const reqTitle = tEl.value;
      const reqText = xEl.value;

      noteSaving = true;
      noteSaveError = "";
      const saveBtn = document.getElementById("qnSave");
      if (manual && saveBtn) saveBtn.disabled = true;
      if (!flushOnly) syncNoteMeta();

      try {
        const r = await CC.api("notes_save", reqId, reqTitle, reqText);
        if (r && r.ok) {
          if (Array.isArray(r.notes)) notes = r.notes;
          if (noteEpoch === reqEpoch && r.note) {
            selNote = r.note;
            savedTitle = reqTitle;
            savedText = reqText;
            const delBtn = document.getElementById("qnDel");
            if (delBtn && CC.page === "tools" && CC._basicsMountSeq === mountSeq) {
              delBtn.disabled = false;
            }
          }
          if (CC.page === "tools" && CC._basicsMountSeq === mountSeq && !flushOnly) {
            drawNotesList();
            syncNoteMeta();
            if (manual) CC.toast("Заметка сохранена ✓", "ok");
            if (noteEpoch === reqEpoch && isNoteDirty() && hasSavableContent()) {
              scheduleAutoSave();
            }
          }
          return true;
        }
        noteSaveError = (r && r.error) || "Не удалось сохранить";
        if (CC.page === "tools" && CC._basicsMountSeq === mountSeq && !flushOnly) {
          syncNoteMeta();
          if (manual) CC.toast(noteSaveError, "err");
        }
        return false;
      } catch (err) {
        noteSaveError = err && err.message ? err.message : String(err);
        if (CC.page === "tools" && CC._basicsMountSeq === mountSeq && !flushOnly) {
          syncNoteMeta();
          if (manual) CC.toast(`Ошибка: ${noteSaveError}`, "err");
        }
        return false;
      } finally {
        noteSaving = false;
        if (manual && saveBtn && saveBtn.isConnected) saveBtn.disabled = false;
        if (CC.page === "tools" && CC._basicsMountSeq === mountSeq && !flushOnly) {
          syncNoteMeta();
        }
      }
    }

    function renderTimerUi() {
      const t = CC.activeTimer;
      const total = Math.max(1, Number(t.total) || 1500);
      const rem = Math.max(0, Math.min(total * 4, Number(t.remaining) || 0));
      const elapsedPct = t.done
        ? 100
        : Math.max(0, Math.min(100, ((total - rem) / total) * 100));
      const isPaused = !t.running && !t.done && rem < total && rem > 0;

      const disp = document.getElementById("tmDisplay");
      if (disp) disp.textContent = fmtTimer(rem);

      const bar = document.getElementById("tmBar");
      if (bar) {
        bar.style.width = `${elapsedPct.toFixed(1)}%`;
        bar.classList.toggle("is-paused", isPaused);
        bar.classList.toggle("is-done", Boolean(t.done));
      }

      const btn = document.getElementById("tmToggle");
      if (btn) {
        btn.textContent = t.running ? "⏸ Пауза" : (isPaused ? "▶ Продолжить" : "▶ Старт");
      }

      const st = document.getElementById("tmStatus");
      if (st) {
        st.classList.toggle("is-run", Boolean(t.running));
        st.classList.toggle("is-paused", isPaused);
        st.classList.toggle("is-done", Boolean(t.done));
        st.textContent = t.done ? "Готово ✓" : (t.running ? "Идёт" : (isPaused ? "Пауза" : "Готов"));
      }

      const soundBtn = document.getElementById("tmSoundBtn");
      if (soundBtn) {
        soundBtn.textContent = t.sound !== false ? "🔔 Звук" : "🔕 Тихо";
        soundBtn.classList.toggle("btn-ok", t.sound !== false);
      }

      const lblEl = document.getElementById("tmLabel");
      const curLbl = String(t.label || "");
      if (lblEl && document.activeElement !== lblEl && curLbl !== lastTimerLblSeen) {
        lblEl.value = curLbl;
        lastTimerLblSeen = curLbl;
      }

      host.querySelectorAll("[data-preset]").forEach((pb) => {
        pb.classList.toggle("active", parseInt(pb.dataset.preset, 10) === total);
      });
    }

    function startTimer(seconds, fallbackLabel) {
      const sec = Math.max(1, Math.min(240 * 60, Math.round(seconds)));
      const t = CC.activeTimer;
      if (t.sound !== false) ensureAudioCtx(CC);

      const lblEl = document.getElementById("tmLabel");
      const rawLabel = lblEl ? lblEl.value.trim() : String(t.label || "");
      t.total = sec;
      t.remaining = sec;
      t.label = rawLabel || fallbackLabel || `${Math.round(sec / 60)} мин`;
      lastTimerLblSeen = t.label;
      t.done = false;
      t.running = true;

      startGlobalTimerTicker(CC);
      emitTimerChange();
      renderTimerUi();
    }

    function drawNotesList() {
      const wrap = document.getElementById("qnList");
      const cnt = document.getElementById("qnCount");
      if (!wrap) return;
      const q = noteQ.trim().toLowerCase();
      const filtered = q
        ? notes.filter((n) =>
            String(n.title || "").toLowerCase().includes(q) ||
            String(n.text || "").toLowerCase().includes(q)
          )
        : notes;
      if (cnt) cnt.textContent = q ? `${filtered.length} из ${notes.length}` : `${notes.length} шт.`;
      if (!filtered.length) {
        if (initNotesErr) {
          wrap.innerHTML = `<div class="bs-empty-inline"><span>Ошибка загрузки: ${CC.esc(initNotesErr)}</span></div>`;
        } else if (notes.length) {
          wrap.innerHTML = `<div class="bs-empty-inline"><span>По запросу ничего не найдено.</span><button type="button" class="btn btn-sm" id="qnResetQ">Сбросить</button></div>`;
          const rb = document.getElementById("qnResetQ");
          if (rb) rb.onclick = () => {
            noteQ = "";
            const si = document.getElementById("qnSearch");
            if (si) { si.value = ""; si.focus(); }
            document.getElementById("qnSearchClear")?.classList.remove("visible");
            drawNotesList();
          };
        } else {
          wrap.innerHTML = `<div class="card-muted">Пока нет заметок — напиши первую ниже, сохранится само.</div>`;
        }
        return;
      }
      wrap.innerHTML = filtered.map((n) => `
        <button type="button" class="btn btn-sm ${selNote && selNote.id === n.id ? "btn-primary" : ""}" data-qn="${CC.esc(n.id)}" title="${CC.esc(n.updated || "")}">${CC.esc(n.title || "Без названия")}</button>`).join("");
      wrap.querySelectorAll("[data-qn]").forEach((b) => {
        b.onclick = async () => {
          const targetId = b.dataset.qn;
          if (selNote && selNote.id === targetId) return;
          if (isNoteDirty() && hasSavableContent()) {
            await saveNote({ manual: false, flushOnly: true });
            if (CC.page !== "tools" || CC._basicsMountSeq !== mountSeq) return;
          } else {
            clearNoteAuto();
          }
          noteEpoch++;
          selNote = notes.find((n) => n.id === targetId) || null;
          savedTitle = selNote ? normOneLine(selNote.title) : "";
          savedText = selNote ? normLf(selNote.text) : "";
          noteSaveError = "";
          disarmNoteDel();
          const tEl = document.getElementById("qnTitle");
          const xEl = document.getElementById("qnText");
          const delBtn = document.getElementById("qnDel");
          if (tEl) tEl.value = savedTitle;
          if (xEl) xEl.value = savedText;
          if (delBtn) delBtn.disabled = !selNote;
          drawNotesList();
          syncNoteMeta();
        };
      });
    }

    function drawClips() {
      const wrap = document.getElementById("clList");
      const cnt = document.getElementById("clCount");
      const clr = document.getElementById("clClear");
      if (!wrap) return;
      const q = clipQ.trim();
      if (cnt) cnt.textContent = q ? `Найдено: ${clips.length}` : `${clips.length} шт.`;
      if (clr) clr.disabled = clips.length === 0;

      if (!clips.length) {
        if (initClipsErr) {
          wrap.innerHTML = `<div class="bs-empty-inline"><span>Ошибка буфера: ${CC.esc(initClipsErr)}</span></div>`;
        } else if (q) {
          wrap.innerHTML = `<div class="bs-empty-inline"><span>По запросу ничего не найдено.</span><button type="button" class="btn btn-sm" id="clResetQ">Сбросить</button></div>`;
          const rb = document.getElementById("clResetQ");
          if (rb) rb.onclick = () => {
            clipQ = "";
            const si = document.getElementById("clSearch");
            if (si) { si.value = ""; si.focus(); }
            document.getElementById("clSearchClear")?.classList.remove("visible");
            loadClips("");
          };
        } else {
          wrap.innerHTML = `<div class="card-muted">Скопируй любой текст — он появится здесь автоматически.</div>`;
        }
        return;
      }

      wrap.innerHTML = clips.map((c) => {
        const isCopied = clipCopiedTimers.has(c.id);
        const rawText = String(c.text || "");
        const chars = Number.isFinite(c.chars) ? c.chars : rawText.length;
        const lines = clipLineCount(rawText);
        const preview = clipPreview(rawText, 220);
        const tip = rawText.length > 400 ? `${rawText.slice(0, 400)}…` : rawText;
        return `
          <div class="bs-clip-row ${isCopied ? "is-copied" : ""}" data-crow="${CC.esc(c.id)}" title="${CC.esc(tip ? `Нажми, чтобы скопировать:\n${tip}` : "Нажми, чтобы скопировать")}" role="button" tabindex="0">
            <div class="bs-clip-main">
              <div class="bs-clip-text">${CC.esc(preview)}</div>
              <div class="bs-clip-meta">
                ${c.pinned ? `<span class="bs-clip-chip is-pin">Закреп.</span>` : ""}
                ${c.time ? `<span class="bs-clip-chip">${CC.esc(c.time)}</span>` : ""}
                <span class="bs-clip-chip">${chars.toLocaleString("ru-RU")} симв.${lines > 1 ? ` · ${lines} стр.` : ""}</span>
                ${isCopied ? `<span class="bs-clip-badge">Скопировано ✓</span>` : ""}
              </div>
            </div>
            <div class="bs-clip-actions">
              <button type="button" class="btn btn-sm" data-cnote="${CC.esc(c.id)}" title="Перенести в быстрые заметки">→ В заметку</button>
              <button type="button" class="btn btn-danger btn-sm" data-cdel="${CC.esc(c.id)}" style="padding:4px 8px" title="Удалить запись">✕</button>
            </div>
          </div>`;
      }).join("");

      const copyRow = async (id, row) => {
        try {
          const r = await CC.api("clipboard_copy", id);
          if (CC.page !== "tools" || CC._basicsMountSeq !== mountSeq) return;
          if (r && r.ok === false) {
            CC.toast(r.error || "Не удалось скопировать", "err");
            return;
          }
          const prev = clipCopiedTimers.get(id);
          if (prev) clearTimeout(prev);
          const tm = setTimeout(() => {
            clipCopiedTimers.delete(id);
            const cur = findByData(wrap, "data-crow", id);
            if (cur) {
              cur.classList.remove("is-copied");
              cur.querySelector(".bs-clip-badge")?.remove();
            }
          }, 1800);
          clipCopiedTimers.set(id, tm);
          row.classList.add("is-copied");
          const meta = row.querySelector(".bs-clip-meta");
          if (meta && !meta.querySelector(".bs-clip-badge")) {
            meta.insertAdjacentHTML("beforeend", `<span class="bs-clip-badge">Скопировано ✓</span>`);
          }
          CC.toast("Скопировано ✓", "ok");
        } catch (err) {
          CC.toast(`Ошибка копирования: ${err && err.message ? err.message : err}`, "err");
        }
      };

      wrap.querySelectorAll("[data-crow]").forEach((row) => {
        row.onclick = (e) => {
          if (e.target.closest("[data-cnote]") || e.target.closest("[data-cdel]")) return;
          copyRow(row.dataset.crow, row);
        };
        row.onkeydown = (e) => {
          if (e.target !== row) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            copyRow(row.dataset.crow, row);
          }
        };
      });

      wrap.querySelectorAll("[data-cnote]").forEach((b) => {
        b.onclick = async (e) => {
          e.stopPropagation();
          const item = clips.find((c) => c.id === b.dataset.cnote);
          if (!item) return;
          const keepDraft = isNoteDirty() && hasSavableContent();
          try {
            const r = await CC.api("notes_save", null, clipTitle(item.text), String(item.text || ""));
            if (CC.page !== "tools" || CC._basicsMountSeq !== mountSeq) return;
            if (!r || !r.ok) {
              CC.toast((r && r.error) || "Не удалось создать заметку", "err");
              return;
            }
            if (Array.isArray(r.notes)) notes = r.notes;
            if (!keepDraft && r.note) {
              noteEpoch++;
              selNote = r.note;
              savedTitle = normOneLine(selNote.title);
              savedText = normLf(selNote.text);
              noteSaveError = "";
              const tEl = document.getElementById("qnTitle");
              const xEl = document.getElementById("qnText");
              const delBtn = document.getElementById("qnDel");
              if (tEl) tEl.value = savedTitle;
              if (xEl) xEl.value = savedText;
              if (delBtn) delBtn.disabled = false;
              disarmNoteDel();
              syncNoteMeta();
              CC.toast("Добавлено в заметки ✓", "ok");
            } else {
              CC.toast("Сохранено новой заметкой ✓ (текущий черновик не тронут)", "ok");
            }
            drawNotesList();
          } catch (err) {
            CC.toast(`Ошибка: ${err && err.message ? err.message : err}`, "err");
          }
        };
      });

      wrap.querySelectorAll("[data-cdel]").forEach((b) => {
        b.onclick = async (e) => {
          e.stopPropagation();
          const id = b.dataset.cdel;
          b.disabled = true;
          try {
            const prev = clipCopiedTimers.get(id);
            if (prev) { clearTimeout(prev); clipCopiedTimers.delete(id); }
            await CC.api("clipboard_delete", id);
            if (CC.page !== "tools" || CC._basicsMountSeq !== mountSeq) return;
            await loadClips(clipQ);
          } catch (err) {
            b.disabled = false;
            CC.toast(`Ошибка удаления: ${err && err.message ? err.message : err}`, "err");
          }
        };
      });
    }

    async function loadClips(searchStr) {
      const seq = ++clipReqSeq;
      try {
        const res = await CC.api("clipboard_list", searchStr);
        if (CC.page !== "tools" || CC._basicsMountSeq !== mountSeq || seq !== clipReqSeq) return;
        clips = Array.isArray(res) ? res : [];
        initClipsErr = "";
        drawClips();
      } catch (err) {
        if (CC.page !== "tools" || CC._basicsMountSeq !== mountSeq || seq !== clipReqSeq) return;
        initClipsErr = err && err.message ? err.message : String(err);
        drawClips();
      }
    }

    const onKeyDown = (e) => {
      if (CC.page !== "tools" || CC._basicsMountSeq !== mountSeq) {
        window.removeEventListener("keydown", onKeyDown);
        return;
      }
      if (isOverlayOpen()) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.code === "KeyS" || e.key === "s" || e.key === "S")) {
        e.preventDefault();
        saveNote({ manual: true });
      } else if (e.key === "Escape") {
        disarmNoteDel();
        disarmClipClear();
      }
    };

    const onTimerEvent = () => {
      if (CC.page === "tools" && CC._basicsMountSeq === mountSeq) {
        renderTimerUi();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("cc:timer-change", onTimerEvent);
    timerUiSync = setInterval(() => {
      if (CC.page !== "tools" || CC._basicsMountSeq !== mountSeq) return;
      renderTimerUi();
    }, 500);

    CC._basicsCleanup = () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("cc:timer-change", onTimerEvent);
      if (timerUiSync) { clearInterval(timerUiSync); timerUiSync = null; }
      if (clipDebounceTimer) { clearTimeout(clipDebounceTimer); clipDebounceTimer = null; }
      if (isNoteDirty() && hasSavableContent()) {
        saveNote({ manual: false, flushOnly: true });
      } else {
        clearNoteAuto();
      }
      disarmNoteDel();
      disarmClipClear();
      clipCopiedTimers.forEach((tm) => clearTimeout(tm));
      clipCopiedTimers.clear();
    };

    function render() {
      disarmNoteDel();
      disarmClipClear();
      host.innerHTML = `
        <div class="page-head">
          <div>
            <div class="page-title">Заметки, таймер и буфер обмена</div>
            <div class="page-sub">Автосохранение заметок, таймер фокуса (идёт на всех вкладках) и история буфера</div>
          </div>
        </div>

        <div class="grid-2" style="align-items:start">
          <div class="card stack bs-col">
            <div class="card-title">
              <div class="row" style="gap:8px">
                <span>📝 Быстрые заметки</span>
                <span class="card-muted" id="qnCount">${notes.length} шт.</span>
              </div>
              <button type="button" class="btn btn-sm" id="qnNew">+ Новая</button>
            </div>

            <div class="bs-search-wrap" style="flex:none">
              <span class="bs-search-ico">⌕</span>
              <input class="input" id="qnSearch" value="${CC.esc(noteQ)}" placeholder="Поиск по заметкам…" />
              <button type="button" class="bs-search-clear ${noteQ ? "visible" : ""}" id="qnSearchClear" title="Очистить поиск">✕</button>
            </div>

            <div class="bs-notes-pills" id="qnList"></div>

            <input class="input" id="qnTitle" placeholder="Заголовок" value="${CC.esc(savedTitle)}" />
            <textarea class="textarea" id="qnText" placeholder="Пиши что угодно — сохранится само через секунду (или Ctrl+S)" style="min-height:230px">${CC.esc(savedText)}</textarea>

            <div class="row-between" style="font-size:11.5px;gap:8px;flex-wrap:wrap">
              <div id="qnDirty"></div>
              <div class="bs-saved-meta" id="qnStats">${textStats(savedText)}</div>
            </div>

            <div class="row-between" style="gap:8px;flex-wrap:wrap">
              <div class="row" style="gap:6px">
                <button type="button" class="btn btn-danger btn-sm" id="qnDel" ${selNote ? "" : "disabled"}>Удалить</button>
                <button type="button" class="btn btn-sm" id="qnCopy" title="Скопировать текст заметки">📋 Копировать</button>
                <button type="button" class="btn btn-sm" id="qnToInbox" title="Отправить во Входящие Второго мозга">→ Во Входящие</button>
              </div>
              <button type="button" class="btn btn-primary btn-sm" id="qnSave">Сохранить <span class="bs-kbd">Ctrl+S</span></button>
            </div>
          </div>

          <div class="stack bs-col">
            <div class="card stack">
              <div class="card-title">
                <div class="row" style="gap:8px">
                  <span>⏱️ Таймер фокуса</span>
                  <span class="bs-timer-status" id="tmStatus">Готов</span>
                </div>
                <button type="button" class="btn btn-sm" id="tmSoundBtn" title="Тихий звуковой сигнал в конце">${CC.activeTimer.sound !== false ? "🔔 Звук" : "🔕 Тихо"}</button>
              </div>

              <div class="bs-timer-label-row">
                <input class="input" id="tmLabel" value="${CC.esc(CC.activeTimer.label || "")}" placeholder="Метка: Фокус, Чай, Учёба, Перерыв…" style="flex:1 1 160px;padding:6px 10px;font-size:12.5px" />
                ${["Фокус", "Чай", "Учёба", "Перерыв"].map((lbl) => `<button type="button" class="bs-label-chip" data-tlabel="${CC.esc(lbl)}">${CC.esc(lbl)}</button>`).join("")}
              </div>

              <div>
                <div class="timer-display" id="tmDisplay">${fmtTimer(CC.activeTimer.remaining || CC.activeTimer.total || 1500)}</div>
                <div class="bs-timer-track"><div class="bs-timer-fill" id="tmBar"></div></div>
              </div>

              <div class="row" style="justify-content:center;gap:6px">
                ${[5, 15, 25, 45, 60].map((m) => `<button type="button" class="btn btn-sm bs-preset" data-preset="${m * 60}">${m} мин</button>`).join("")}
              </div>

              <div class="bs-custom-min">
                <input class="input" type="number" id="tmCustomMin" min="0.5" max="240" step="any" placeholder="Свои минуты" />
                <button type="button" class="btn btn-sm" id="tmCustomGo">Запустить</button>
              </div>

              <div class="row" style="justify-content:center">
                <button type="button" class="btn btn-primary" id="tmToggle">${CC.activeTimer.running ? "⏸ Пауза" : "▶ Старт"}</button>
                <button type="button" class="btn" id="tmReset">Сброс</button>
              </div>
            </div>

            <div class="card stack">
              <div class="card-title">
                <div class="row" style="gap:8px">
                  <span>📋 История буфера обмена</span>
                  <span class="card-muted" id="clCount">${clips.length} шт.</span>
                </div>
                <button type="button" class="btn btn-danger btn-sm" id="clClear">Очистить всё</button>
              </div>

              <div class="bs-search-wrap" style="flex:none">
                <span class="bs-search-ico">⌕</span>
                <input class="input" id="clSearch" value="${CC.esc(clipQ)}" placeholder="Поиск по скопированному…" />
                <button type="button" class="bs-search-clear ${clipQ ? "visible" : ""}" id="clSearchClear" title="Очистить поиск">✕</button>
              </div>

              <div class="bs-clip-list" id="clList"></div>
            </div>
          </div>
        </div>
      `;

      drawNotesList();
      syncNoteMeta();
      renderTimerUi();
      drawClips();

      // Notes events
      const qnSearch = document.getElementById("qnSearch");
      const qnSearchClear = document.getElementById("qnSearchClear");
      qnSearch.oninput = (e) => {
        noteQ = e.target.value;
        qnSearchClear.classList.toggle("visible", noteQ.length > 0);
        drawNotesList();
      };
      qnSearchClear.onclick = () => {
        noteQ = "";
        qnSearch.value = "";
        qnSearchClear.classList.remove("visible");
        drawNotesList();
        qnSearch.focus();
      };

      const qnTitle = document.getElementById("qnTitle");
      const qnText = document.getElementById("qnText");
      qnTitle.oninput = scheduleAutoSave;
      qnText.oninput = scheduleAutoSave;

      document.getElementById("qnNew").onclick = async () => {
        if (isNoteDirty() && hasSavableContent()) {
          await saveNote({ manual: false, flushOnly: true });
          if (CC.page !== "tools" || CC._basicsMountSeq !== mountSeq) return;
        } else {
          clearNoteAuto();
        }
        noteEpoch++;
        selNote = null;
        savedTitle = "";
        savedText = "";
        noteSaveError = "";
        qnTitle.value = "";
        qnText.value = "";
        document.getElementById("qnDel").disabled = true;
        disarmNoteDel();
        drawNotesList();
        syncNoteMeta();
        qnTitle.focus();
      };

      document.getElementById("qnSave").onclick = () => saveNote({ manual: true });

      document.getElementById("qnDel").onclick = async () => {
        if (!selNote) return;
        const b = document.getElementById("qnDel");
        if (!noteDelArm) {
          b.classList.add("bs-armed");
          b.textContent = "Точно удалить?";
          const timer = setTimeout(disarmNoteDel, 4500);
          noteDelArm = { timer, at: Date.now() };
          return;
        }
        if (Date.now() - noteDelArm.at < 220) return;
        disarmNoteDel();
        clearNoteAuto();
        const delId = selNote.id;
        b.disabled = true;
        try {
          const r = await CC.api("notes_delete", delId);
          if (CC.page !== "tools" || CC._basicsMountSeq !== mountSeq) return;
          noteEpoch++;
          notes = r && Array.isArray(r.notes) ? r.notes : notes.filter((n) => n.id !== delId);
          selNote = notes[0] || null;
          savedTitle = selNote ? normOneLine(selNote.title) : "";
          savedText = selNote ? normLf(selNote.text) : "";
          noteSaveError = "";
          qnTitle.value = savedTitle;
          qnText.value = savedText;
          b.disabled = !selNote;
          drawNotesList();
          syncNoteMeta();
          CC.toast("Заметка удалена", "info");
        } catch (err) {
          b.disabled = !selNote;
          CC.toast(`Ошибка удаления: ${err && err.message ? err.message : err}`, "err");
        }
      };

      document.getElementById("qnCopy").onclick = async () => {
        const txt = qnText.value || qnTitle.value;
        if (!txt.trim()) return CC.toast("Нечего копировать", "info");
        try {
          const r = await CC.api("copy_text", txt);
          if (r && r.ok === false) return CC.toast(r.error || "Ошибка копирования", "err");
          const btn = document.getElementById("qnCopy");
          if (btn) {
            btn.textContent = "Скопировано ✓";
            setTimeout(() => { if (CC.page === "tools" && btn.isConnected) btn.textContent = "📋 Копировать"; }, 1600);
          }
          CC.toast("Заметка скопирована ✓", "ok");
        } catch (err) {
          CC.toast(`Ошибка: ${err && err.message ? err.message : err}`, "err");
        }
      };

      document.getElementById("qnToInbox").onclick = async () => {
        const title = qnTitle.value.trim();
        const body = qnText.value.trim();
        if (!title && !body) return CC.toast("Сначала напиши текст заметки", "info");
        const payload = title && body ? `${title}\n\n${body}` : (body || title);
        try {
          const r = await CC.api("vault_add_inbox", payload);
          if (!r || !r.ok) return CC.toast((r && r.error) || "Не удалось отправить", "err");
          const btn = document.getElementById("qnToInbox");
          if (btn) {
            btn.textContent = "Отправлено ✓";
            setTimeout(() => { if (CC.page === "tools" && btn.isConnected) btn.textContent = "→ Во Входящие"; }, 1800);
          }
          CC.toast("Отправлено во Входящие Второго мозга ✓", "ok");
        } catch (err) {
          CC.toast(`Ошибка: ${err && err.message ? err.message : err}`, "err");
        }
      };

      // Timer events
      const tmLabel = document.getElementById("tmLabel");
      tmLabel.oninput = (e) => {
        CC.activeTimer.label = e.target.value;
        lastTimerLblSeen = e.target.value;
        emitTimerChange();
      };
      host.querySelectorAll("[data-tlabel]").forEach((b) => {
        b.onclick = () => {
          tmLabel.value = b.dataset.tlabel;
          CC.activeTimer.label = b.dataset.tlabel;
          lastTimerLblSeen = b.dataset.tlabel;
          emitTimerChange();
        };
      });

      document.getElementById("tmSoundBtn").onclick = () => {
        CC.activeTimer.sound = CC.activeTimer.sound === false;
        if (CC.activeTimer.sound) ensureAudioCtx(CC);
        renderTimerUi();
      };

      host.querySelectorAll("[data-preset]").forEach((b) => {
        b.onclick = () => {
          const sec = parseInt(b.dataset.preset, 10);
          startTimer(sec, `${Math.round(sec / 60)} мин`);
        };
      });

      const runCustomTimer = () => {
        const inp = document.getElementById("tmCustomMin");
        const raw = String(inp.value || "").replace(",", ".").trim();
        const mins = parseFloat(raw);
        if (!Number.isFinite(mins) || mins <= 0 || mins > 240) {
          CC.toast("Укажи минуты от 0.5 до 240", "err");
          inp.focus();
          return;
        }
        const labelFallback = Number.isInteger(mins) ? `${mins} мин` : `${raw} мин`;
        startTimer(mins * 60, labelFallback);
        inp.value = "";
      };
      document.getElementById("tmCustomGo").onclick = runCustomTimer;
      document.getElementById("tmCustomMin").addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); runCustomTimer(); }
      });

      document.getElementById("tmToggle").onclick = () => {
        const t = CC.activeTimer;
        if (t.sound !== false) ensureAudioCtx(CC);
        if (t.running) {
          if (t.endsAt) {
            t.remaining = Math.max(0, Math.ceil((t.endsAt - Date.now()) / 1000));
          }
          stopGlobalTimerInterval(CC);
          t.running = false;
          emitTimerChange();
          renderTimerUi();
        } else {
          const sec = t.remaining > 0 && !t.done ? t.remaining : (t.total || 1500);
          t.total = t.total > 0 && !t.done && t.remaining > 0 ? t.total : sec;
          t.remaining = sec;
          t.done = false;
          t.running = true;
          startGlobalTimerTicker(CC);
          emitTimerChange();
          renderTimerUi();
        }
      };

      document.getElementById("tmReset").onclick = () => {
        stopGlobalTimerInterval(CC);
        CC.activeTimer.running = false;
        CC.activeTimer.done = false;
        CC.activeTimer.remaining = CC.activeTimer.total || 1500;
        emitTimerChange();
        renderTimerUi();
      };

      // Clipboard events (debounced search + sequence guard)
      const clSearch = document.getElementById("clSearch");
      const clSearchClear = document.getElementById("clSearchClear");
      clSearch.oninput = (e) => {
        clipQ = e.target.value;
        clSearchClear.classList.toggle("visible", clipQ.length > 0);
        if (clipDebounceTimer) clearTimeout(clipDebounceTimer);
        clipDebounceTimer = setTimeout(() => {
          clipDebounceTimer = null;
          loadClips(clipQ);
        }, 180);
      };
      clSearchClear.onclick = () => {
        if (clipDebounceTimer) { clearTimeout(clipDebounceTimer); clipDebounceTimer = null; }
        clipQ = "";
        clSearch.value = "";
        clSearchClear.classList.remove("visible");
        loadClips("");
        clSearch.focus();
      };

      document.getElementById("clClear").onclick = async () => {
        const b = document.getElementById("clClear");
        if (!clips.length) return;
        if (!clipClearArm) {
          b.classList.add("bs-armed");
          b.textContent = "⚠️ Точно очистить?";
          const timer = setTimeout(disarmClipClear, 4500);
          clipClearArm = { timer, at: Date.now() };
          return;
        }
        if (Date.now() - clipClearArm.at < 240) return;
        disarmClipClear();
        b.disabled = true;
        try {
          await CC.api("clipboard_clear");
          if (CC.page !== "tools" || CC._basicsMountSeq !== mountSeq) return;
          clipCopiedTimers.forEach((tm) => clearTimeout(tm));
          clipCopiedTimers.clear();
          clips = [];
          drawClips();
          CC.toast("История буфера очищена", "ok");
        } catch (err) {
          b.disabled = clips.length === 0;
          CC.toast(`Ошибка очистки: ${err && err.message ? err.message : err}`, "err");
        }
      };
    }

    render();
  };
})();
