// Монитор ПК — плавные графики, пики, предупреждения о нагреве и безопасное управление процессами
window.CC.modules = window.CC.modules || {};

window.CC.modules.monitor = async function (host) {
  const CC = window.CC;
  const SORT_KEY = "cc_monitor_sort";
  const CONFIRM_MS = 4000;
  const MAX_NET_POINTS = 120;
  const DEFAULT_ALERT_TEMP = 80;

  const FILTERS = [
    { id: "all", label: "Все" },
    { id: "games", label: "Игры" },
    { id: "browsers", label: "Браузеры" },
    { id: "discord", label: "Discord" },
    { id: "java", label: "Java/MC" },
  ];

  const SORTS = [
    { id: "memory", label: "Память" },
    { id: "cpu", label: "CPU" },
    { id: "name", label: "Имя" },
  ];

  const FILTER_MATCHERS = {
    all: () => true,
    games: (name) => {
      const n = String(name || "").toLowerCase();
      return /(steam|epicgames|battle\.net|battlenet|riotclient|valorant|cs2\.exe|csgo|dota|gta|fivem|rdr2|cyberpunk|witcher|roblox|minecraft|javaw|java\.exe|tlauncher|prism|modrinth|lunar|badlion|overwolf|ubisoft|uplay|eadesktop|origin\.exe|gog|galaxyclient|xbox|gamebar|playnite|unity|unreal|eldenring|rustclient|terraria|fortnite|apex|genshin|starrail|zenless|pubg|warthunder|worldoftanks|osu!\.exe|beamng|eurotrucks|forza|tarkov|helldivers|valheim|dayz|palworld|stardew|factorio|satisfactory|subnautica|hollowknight|balatro|geometrydash|hoi4|eu4|ck3|stellaris|civilization|hogwarts|spiderman|godofwar|sekiro|darksouls|arma|squad|sklauncher|feather|curseforge)/.test(n);
    },
    browsers: (name) => {
      const n = String(name || "").toLowerCase();
      if (n.includes("webview2")) return false;
      return /(chrome|msedge\.exe|firefox|opera|brave|vivaldi|yandex|browser\.exe|librewolf|waterfox|arc\.exe|zen\.exe|tor\.exe|chromium)/.test(n);
    },
    discord: (name) => {
      const n = String(name || "").toLowerCase();
      return /(discord|vesktop|equibop|armcord)/.test(n);
    },
    java: (name) => {
      const n = String(name || "").toLowerCase();
      return /(java|javaw|minecraft|tlauncher|prismlauncher|modrinth|lunar|badlion|feather|curseforge|gdlauncher|multimc|polymc|xmcl|hmcl|atlauncher|sklauncher|legacy launcher)/.test(n);
    },
  };

  // Fallback monochrome SVG icons so the module stays crisp even if CC_ICONS is absent
  const FALLBACK_ICONS = {
    pause: '<rect x="6.5" y="4.5" width="3.8" height="15" rx="1"/><rect x="13.7" y="4.5" width="3.8" height="15" rx="1"/>',
    play: '<path d="m7 4.5 12 7.5-12 7.5V4.5Z"/>',
    shield: '<path d="M12 3 5 6v5.5c0 4.6 3 8.1 7 9.5 4-1.4 7-4.9 7-9.5V6l-7-3Z"/><path d="m9.2 12 2 2 3.8-4"/>',
    flame: '<path d="M12 3c2.5 3 5.5 6 5.5 10a5.5 5.5 0 0 1-11 0c0-2.5 1.3-4.6 2.8-6 .2 1.8 1 2.7 1.7 3 .5-2 .6-4.5 1-7Z"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4.5v4h-4"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    close: '<path d="M6 6l12 12"/><path d="M18 6 6 18"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    activity: '<path d="M3 12h4l2.5-7 5 14L17 12h4"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    bolt: '<path d="M13 2.5 5 13h6l-1 8.5L19 11h-6l0-8.5Z"/>',
    cpu: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/><rect x="10" y="10" width="4" height="4" rx="0.6"/><path d="M9.5 3.5v3"/><path d="M14.5 3.5v3"/><path d="M9.5 17.5v3"/><path d="M14.5 17.5v3"/><path d="M3.5 9.5h3"/><path d="M3.5 14.5h3"/><path d="M17.5 9.5h3"/><path d="M17.5 14.5h3"/>',
    thermometer: '<path d="M14 14.04V5a2 2 0 1 0-4 0v9.04a4 4 0 1 0 4 0Z"/><path d="M12 11v5.5"/><circle cx="12" cy="17.5" r="1.2" fill="currentColor" stroke="none"/>',
    warn: '<path d="M12 3.5 2.8 19.5h18.4L12 3.5Z"/><path d="M12 9.5v4.5"/><circle cx="12" cy="16.8" r="0.8" fill="currentColor" stroke="none"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11.2v4.8"/><circle cx="12" cy="8.1" r="0.85" fill="currentColor" stroke="none"/>',
    undo: '<path d="M4.5 9H14a5 5 0 0 1 0 10h-3"/><path d="M8.5 5 4.5 9l4 4"/>',
    disk: '<rect x="4" y="4.5" width="16" height="15" rx="2.5"/><path d="M4 14h16"/><circle cx="8" cy="16.8" r="0.9" fill="currentColor" stroke="none"/><path d="M11.5 16.8h4.5"/>',
  };

  function ico(name, extraCls = "") {
    if (window.CC_ICONS && typeof window.CC_ICONS.svg === "function") {
      const markup = window.CC_ICONS.svg(name, extraCls);
      if (markup) return markup;
    }
    const body = FALLBACK_ICONS[name];
    if (!body) return "";
    return `<svg class="cc-ico mon-ico${extraCls ? " " + extraCls : ""}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  }

  function loadSavedSort() {
    try {
      const saved = localStorage.getItem(SORT_KEY);
      return saved === "cpu" || saved === "memory" || saved === "name" ? saved : "memory";
    } catch {
      return "memory";
    }
  }

  function saveSort(val) {
    try {
      localStorage.setItem(SORT_KEY, val);
    } catch {}
  }

  function injectStyles() {
    const id = "monComfortStyles";
    let style = document.getElementById(id);
    if (!style) {
      style = document.createElement("style");
      style.id = id;
      document.head.appendChild(style);
    }
    style.textContent = `
      .mon-root { display: flex; flex-direction: column; gap: 0; min-width: 0; }
      .mon-ico { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; flex-shrink: 0; display: inline-block; vertical-align: middle; }
      .mon-num { font-variant-numeric: tabular-nums; }
      .mon-head-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

      .mon-live-pill { gap: 6px; border: 1px solid var(--border); font-variant-numeric: tabular-nums; }
      .mon-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--ok); flex-shrink: 0; }
      .mon-live-pill.is-paused { color: var(--warn-text, var(--warn)); border-color: var(--warn-border, rgba(251, 191, 36, 0.42)); background: var(--warn-bg, rgba(251, 191, 36, 0.12)); }
      .mon-live-pill.is-paused .mon-dot { background: var(--warn); }
      .mon-live-pill.is-err { color: var(--danger-text, var(--danger)); border-color: var(--danger-border, rgba(251, 113, 133, 0.45)); background: var(--danger-bg, rgba(251, 113, 133, 0.12)); }
      .mon-live-pill.is-err .mon-dot { background: var(--danger); }

      .mon-pause-btn { min-width: 108px; }
      .mon-pause-btn.is-paused {
        color: var(--warn-text, var(--warn));
        border-color: var(--warn-border, rgba(251, 191, 36, 0.5));
        background: var(--warn-bg, rgba(251, 191, 36, 0.12));
      }
      .mon-pause-btn.is-paused:hover:not(:disabled) {
        background: rgba(251, 191, 36, 0.22);
        border-color: var(--warn);
      }

      .mon-err-banner {
        display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
        margin-bottom: 14px; padding: 10px 14px; border-radius: 12px;
        background: var(--danger-bg, rgba(251, 113, 133, 0.12));
        border: 1px solid var(--danger-border, rgba(251, 113, 133, 0.45));
        color: var(--danger-text, #fda4af); font-size: 12.5px;
      }

      .mon-health-card {
        margin-bottom: 16px; padding: 14px 16px;
        display: flex; flex-direction: column; gap: 11px;
        background: var(--card); border: 1px solid var(--border);
      }
      .mon-health-top {
        display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
      }
      .mon-health-title-row {
        display: inline-flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0;
        font-size: 13.5px; font-weight: 700; color: var(--text);
      }
      .mon-health-score-wrap {
        display: inline-flex; align-items: center; gap: 10px; flex-shrink: 0;
      }
      .mon-health-score {
        font-size: 13.5px; font-weight: 700; color: var(--text); font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .mon-health-score-max { color: var(--muted); font-weight: 600; font-size: 12px; }
      .mon-health-bar { width: 104px; height: 6px; margin-top: 0; }
      .mon-health-metrics {
        display: grid; grid-template-columns: repeat(auto-fit, minmax(156px, 1fr)); gap: 8px;
      }
      .mon-hm-item {
        padding: 9px 11px; border-radius: 10px;
        background: var(--surface-sunken); border: 1px solid var(--border);
        min-width: 0; display: flex; flex-direction: column; gap: 3px;
      }
      .mon-hm-lbl {
        display: inline-flex; align-items: center; gap: 5px;
        font-size: 11px; color: var(--muted); white-space: nowrap;
      }
      .mon-hm-val {
        display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap;
        font-size: 13px; font-weight: 700; color: var(--text);
        font-variant-numeric: tabular-nums; line-height: 1.25;
      }
      .mon-hm-val.is-muted { color: var(--muted); font-weight: 600; }
      .mon-pstate-pill {
        padding: 1px 6px; border-radius: 6px;
        font-size: 10.5px; font-weight: 700; letter-spacing: 0.2px;
        background: var(--pill-bg); border: 1px solid var(--border-strong); color: var(--text-soft);
      }
      .mon-health-reasons {
        display: flex; flex-wrap: wrap; gap: 6px; padding-top: 2px;
      }
      .mon-health-reasons[hidden] { display: none; }
      .mon-reason-chip {
        display: inline-flex; align-items: center; gap: 5px;
        padding: 4px 9px; border-radius: 8px;
        font-size: 11.5px; line-height: 1.3;
        background: var(--surface-sunken); border: 1px solid var(--border); color: var(--text-soft);
      }
      .mon-reason-chip.is-warn {
        background: var(--warn-bg); border-color: var(--warn-border); color: var(--warn-text);
      }
      .mon-reason-chip.is-danger {
        background: var(--danger-bg); border-color: var(--danger-border); color: var(--danger-text);
      }

      .mon-kpi-card { display: flex; flex-direction: column; }
      .mon-kpi-card .stat-lbl { flex: 1; }
      .mon-stat-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 22px; }
      .mon-stat-val { margin-top: 6px; }
      .mon-stat-foot { margin-top: 7px; font-size: 11px; color: var(--muted); line-height: 1.3; min-height: 15px; font-variant-numeric: tabular-nums; }
      .mon-bar-ok > div { background: var(--ok); }
      .mon-bar-warn > div { background: var(--warn); }
      .mon-bar-danger > div { background: var(--danger); }

      .mon-chart-card { display: flex; flex-direction: column; gap: 8px; padding: 15px 17px; }
      .mon-chart-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
      .mon-chart-title { font-size: 13px; font-weight: 600; color: var(--text); line-height: 1.25; }
      .mon-chart-sub { font-size: 11.5px; color: var(--muted); font-variant-numeric: tabular-nums; }
      .mon-chart-stage {
        position: relative; width: 100%; height: 96px;
        border-radius: 10px; background: var(--surface-sunken);
        border: 1px solid var(--border); overflow: hidden;
      }
      .mon-chart-svg { width: 100%; height: 100%; display: block; }
      .mon-chart-grid { stroke: var(--divider); stroke-width: 1; vector-effect: non-scaling-stroke; }
      .mon-chart-thresh { stroke: rgba(251, 113, 133, 0.55); stroke-width: 1; stroke-dasharray: 4 4; vector-effect: non-scaling-stroke; }
      .mon-chart-line { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; }
      .mon-chart-empty {
        position: absolute; inset: 0;
        display: flex; align-items: center; justify-content: center; text-align: center;
        padding: 0 12px; color: var(--muted); font-size: 12px;
        background: var(--surface-sunken);
      }
      .mon-chart-empty[hidden] { display: none; }
      .mon-chart-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-size: 11px; color: var(--muted); font-variant-numeric: tabular-nums; }
      .mon-legend { display: inline-flex; align-items: center; gap: 10px; flex-wrap: wrap; }
      .mon-legend-item { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
      .mon-swatch { width: 8px; height: 8px; border-radius: 2px; flex-shrink: 0; }

      .mon-disks-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 10px; }
      .mon-disk-row {
        padding: 10px 12px; border-radius: 11px;
        background: var(--surface-sunken); border: 1px solid var(--border);
      }
      .mon-disk-top {
        display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
        font-size: 12px; font-variant-numeric: tabular-nums;
      }
      .mon-disk-name { font-weight: 700; color: var(--text); }
      .mon-disk-meta { color: var(--muted); }
      .mon-disk-bar { margin-top: 7px; height: 5px; }

      .mon-peaks-head {
        display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
        margin-bottom: 12px;
      }
      .mon-peaks-actions {
        display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
      }
      .mon-peaks-note {
        margin-bottom: 10px; font-size: 11.5px; color: var(--muted);
      }
      .mon-peaks-note[hidden] { display: none; }
      .mon-peaks-grid {
        display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px;
      }
      @media (max-width: 980px) {
        .mon-peaks-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      }
      @media (max-width: 620px) {
        .mon-peaks-grid { grid-template-columns: 1fr; }
      }
      .mon-peak-tile {
        padding: 12px 14px; border-radius: 12px;
        background: var(--surface-sunken); border: 1px solid var(--border);
        min-width: 0;
      }
      .mon-peak-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-height: 20px; }
      .mon-peak-val {
        font-size: 21px; font-weight: 700; letter-spacing: -0.35px; line-height: 1.22;
        margin-top: 5px; font-variant-numeric: tabular-nums; color: var(--text);
      }
      .mon-peak-val.is-empty { color: var(--muted); }
      .mon-peak-sub {
        display: inline-flex; align-items: center; gap: 5px;
        font-size: 11.5px; color: var(--muted); margin-top: 4px;
        font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%;
      }

      .mon-reset-group { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .mon-btn-confirm {
        background: #e11d48 !important; border-color: #fb7185 !important; color: #ffffff !important; font-weight: 700 !important;
      }
      .mon-btn-confirm:hover:not(:disabled) {
        background: #be123c !important; border-color: #fda4af !important;
      }

      .mon-events-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 14px; margin-bottom: 8px; font-size: 12px; font-weight: 600; color: var(--muted); }
      .mon-events { max-height: 152px; overflow-y: auto; display: flex; flex-direction: column; gap: 6px; }
      .mon-event-row {
        display: flex; align-items: center; justify-content: space-between; gap: 10px;
        padding: 8px 11px; border-radius: 9px; font-size: 12px;
        background: var(--danger-bg, rgba(251, 113, 133, 0.12));
        border: 1px solid var(--danger-border, rgba(251, 113, 133, 0.36));
        color: var(--danger-text, #fda4af);
      }
      .mon-event-time { color: var(--muted); font-size: 11px; white-space: nowrap; font-variant-numeric: tabular-nums; flex-shrink: 0; }
      .mon-empty-box {
        padding: 12px; border-radius: 10px; border: 1px dashed var(--border);
        color: var(--muted); font-size: 12px; text-align: center; background: var(--surface-sunken);
      }

      .mon-proc-toolbar {
        display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
        margin-bottom: 10px;
      }
      .mon-chips { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .mon-chip {
        padding: 5.5px 11px; border-radius: 99px;
        border: 1px solid var(--border); background: var(--surface-sunken);
        color: var(--muted); font-size: 11.5px; font-weight: 600;
        cursor: pointer; font-family: inherit;
        transition: background 0.14s, color 0.14s, border-color 0.14s;
      }
      .mon-chip:hover { color: var(--text); border-color: var(--border-strong); background: var(--card-hover); }
      .mon-chip.active { color: var(--text); background: var(--accent-soft); border-color: var(--border-strong); }

      .mon-sort-group {
        display: inline-flex; align-items: center; gap: 2px;
        padding: 3px; border-radius: 10px;
        background: var(--surface-sunken); border: 1px solid var(--border);
      }
      .mon-sort-btn {
        padding: 5px 10px; border-radius: 7px; border: 1px solid transparent;
        background: transparent; color: var(--muted);
        font-size: 11.5px; font-weight: 600; font-family: inherit;
        cursor: pointer; white-space: nowrap;
        transition: background 0.12s, color 0.12s, border-color 0.12s;
      }
      .mon-sort-btn:hover { color: var(--text); background: var(--card); }
      .mon-sort-btn.active { color: var(--text); background: var(--accent-soft); border-color: var(--accent-border); }

      .mon-search-wrap { position: relative; margin-bottom: 10px; }
      .mon-search-ico { position: absolute; left: 11px; top: 50%; transform: translateY(-50%); color: var(--muted); pointer-events: none; display: inline-flex; }
      .mon-search-input { padding-left: 33px; padding-right: 34px; }
      .mon-search-clear {
        position: absolute; right: 7px; top: 50%; transform: translateY(-50%);
        width: 24px; height: 24px; border-radius: 6px;
        border: 1px solid transparent; background: var(--track); color: var(--muted);
        font-size: 11px; line-height: 1; cursor: pointer;
        display: none; align-items: center; justify-content: center; font-family: inherit;
      }
      .mon-search-clear.visible { display: inline-flex; }
      .mon-search-clear:hover { color: var(--text); border-color: var(--border-strong); background: var(--btn-bg-hover); }

      .mon-pause-hint {
        display: inline-flex; align-items: center; gap: 6px;
        font-size: 11.5px; color: var(--warn-text, var(--warn));
      }
      .mon-pause-hint[hidden] { display: none; }

      .mon-proc-wrap {
        max-height: 360px; overflow-y: auto; overflow-x: auto;
        border-top: 1px solid var(--border);
        border-bottom: 1px solid var(--border);
        border-radius: 0 0 10px 10px;
      }
      .mon-proc-table { width: 100%; table-layout: fixed; min-width: 520px; }
      .mon-proc-table th { position: sticky; top: 0; z-index: 2; background: var(--card); }
      .mon-proc-table th:nth-child(1) { width: auto; }
      .mon-proc-table th:nth-child(2) { width: 108px; text-align: right; }
      .mon-proc-table th:nth-child(3) { width: 78px; text-align: right; }
      .mon-proc-table th:nth-child(4) { width: 196px; text-align: right; }
      .mon-proc-table td { vertical-align: middle; }
      .mon-proc-cell-num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
      .mon-proc-cell-act { text-align: right; white-space: nowrap; }
      .mon-proc-name {
        display: flex; align-items: baseline; gap: 7px;
        min-width: 0; overflow: hidden; white-space: nowrap;
      }
      .mon-proc-name b { overflow: hidden; text-overflow: ellipsis; font-weight: 600; color: var(--text); }
      .mon-proc-pid { color: var(--muted-dim, var(--muted)); font-size: 11px; flex-shrink: 0; font-variant-numeric: tabular-nums; }
      .mon-act-group { display: inline-flex; align-items: center; justify-content: flex-end; gap: 6px; }
      .mon-prot-badge {
        display: inline-flex; align-items: center; gap: 4px;
        padding: 2.5px 8px; border-radius: 99px;
        font-size: 10.5px; font-weight: 600;
        background: var(--pill-bg); border: 1px solid var(--border-strong); color: var(--text-soft);
        white-space: nowrap;
      }
      .mon-kill-btn { min-width: 82px; justify-content: center; }

      .mon-proc-empty-btn { margin-top: 8px; }
    `;
  }

  function getAlertSettings(snap) {
    const settings = (CC.state && CC.state.settings) || {};
    const rawThresh = (snap && (snap.alert_temp ?? (snap.latest && (snap.latest.gpu_alert_temp ?? snap.latest.gpu_temp_alert)))) ?? settings.gpu_temp_alert;
    const parsed = Number(rawThresh);
    const alertTemp = Number.isFinite(parsed) && parsed >= 50 && parsed <= 100 ? Math.round(parsed) : DEFAULT_ALERT_TEMP;
    const rawEnabled = (snap && snap.alerts_enabled != null) ? snap.alerts_enabled : settings.alerts_enabled;
    const alertsEnabled = rawEnabled === undefined ? true : Boolean(rawEnabled);
    return { alertTemp, alertsEnabled, warmTemp: Math.max(50, alertTemp - 12) };
  }

  function tempMeta(temp, alertTemp, gpuStatus) {
    if (temp == null || !Number.isFinite(Number(temp))) {
      return {
        level: "none",
        label: "Нет датчика",
        pillCls: "pill",
        color: "var(--muted)",
        barCls: "",
        stroke: "#64748b",
        pct: 0,
      };
    }
    const t = Number(temp);
    const warmAt = Math.max(50, alertTemp - 12);
    let level = "ok";
    if (gpuStatus === "hot" || t >= alertTemp) level = "hot";
    else if (gpuStatus === "warm" || t >= warmAt) level = "warm";

    if (level === "hot") {
      return { level, label: "Перегрев", pillCls: "pill pill-danger", color: "var(--danger)", barCls: "mon-bar-danger", stroke: "#fb7185", pct: Math.min(100, Math.max(8, t)) };
    }
    if (level === "warm") {
      return { level, label: "Тёплая", pillCls: "pill pill-warn", color: "var(--warn)", barCls: "mon-bar-warn", stroke: "#fbbf24", pct: Math.min(100, Math.max(6, t)) };
    }
    return { level, label: "Норма", pillCls: "pill pill-ok", color: "var(--ok)", barCls: "mon-bar-ok", stroke: "#34d399", pct: Math.min(100, Math.max(4, t)) };
  }

  function loadBarCls(pct) {
    const v = Number(pct) || 0;
    if (v >= 92) return "mon-bar-danger";
    if (v >= 78) return "mon-bar-warn";
    return "";
  }

  function diskMeta(pct) {
    const v = Number(pct) || 0;
    if (v >= 90) return { pillCls: "pill pill-danger", barCls: "mon-bar-danger" };
    if (v >= 75) return { pillCls: "pill pill-warn", barCls: "mon-bar-warn" };
    return { pillCls: "pill pill-ok", barCls: "mon-bar-ok" };
  }

  function fmtNum(val, digits = 1) {
    const n = Number(val);
    if (!Number.isFinite(n)) return "—";
    const fixed = n.toFixed(digits);
    const [intPart, decPart] = fixed.split(".");
    const grouped = intPart.length >= 4 ? intPart.replace(/\B(?=(\d{3})+(?!\d))/g, "\u2009") : intPart;
    return decPart !== undefined ? `${grouped}.${decPart}` : grouped;
  }

  function fmtMbps(val) {
    const n = Number(val);
    if (!Number.isFinite(n) || n < 0) return "0.0 Мбит/с";
    if (n < 1) return `${n.toFixed(2)} Мбит/с`;
    if (n >= 100) return `${fmtNum(n, 0)} Мбит/с`;
    return `${fmtNum(n, 1)} Мбит/с`;
  }

  function fmtUptime(hoursVal) {
    const h = Number(hoursVal);
    if (!Number.isFinite(h) || h < 0) return "—";
    const totalMin = Math.round(h * 60);
    if (totalMin < 60) return `${totalMin} мин`;
    const wholeH = Math.floor(totalMin / 60);
    const remM = totalMin % 60;
    if (wholeH >= 48) {
      const days = Math.floor(wholeH / 24);
      const remH = wholeH % 24;
      return remH > 0 ? `${days} дн ${remH} ч` : `${days} дн`;
    }
    return remM > 0 ? `${wholeH} ч ${remM} мин` : `${wholeH} ч`;
  }

  function fmtGbFromMb(mb) {
    const n = Number(mb);
    if (!Number.isFinite(n) || n <= 0) return "0.0";
    return (n / 1024).toFixed(1);
  }

  function fmtExactTimestamp(raw) {
    const s = String(raw || "").trim();
    if (!s) return "—";
    // Match "DD.MM HH:MM:SS" or "DD.MM.YYYY HH:MM:SS"
    const dmy = s.match(/^(\d{1,2})\.(\d{1,2})(?:\.\d{2,4})?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (dmy) {
      const dd = dmy[1].padStart(2, "0");
      const mm = dmy[2].padStart(2, "0");
      const hh = dmy[3].padStart(2, "0");
      const mi = dmy[4];
      const ss = dmy[5] || "00";
      return `${dd}.${mm} ${hh}:${mi}:${ss}`;
    }
    // Match ISO "YYYY-MM-DD[T ]HH:MM:SS..."
    const iso = s.match(/^\d{4}-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::(\d{2}))?/);
    if (iso) {
      return `${iso[2]}.${iso[1]} ${iso[3]}:${iso[4]}:${iso[5] || "00"}`;
    }
    return s;
  }

  function healthMeta(health) {
    if (!health || typeof health !== "object") {
      return { pillCls: "pill", barCls: "", color: "var(--muted)", label: "Нет данных", score: null, level: "none", reasons: [] };
    }
    const rawScore = Number(health.score);
    const score = Number.isFinite(rawScore) ? Math.max(0, Math.min(100, Math.round(rawScore))) : null;
    const rawLevel = String(health.level || health.status || "").toLowerCase();
    let level = "ok";
    if (rawLevel === "danger" || rawLevel === "critical" || rawLevel === "bad" || rawLevel === "hot" || rawLevel === "poor") {
      level = "danger";
    } else if (rawLevel === "low_ram" || rawLevel === "low_disk") {
      level = score !== null && score < 55 ? "danger" : "warn";
    } else if (rawLevel === "warn" || rawLevel === "warning" || rawLevel === "warm" || rawLevel === "busy" || rawLevel === "fair") {
      level = "warn";
    } else if (rawLevel === "ok" || rawLevel === "good" || rawLevel === "excellent" || rawLevel === "normal") {
      level = "ok";
    } else if (score !== null) {
      level = score >= 80 ? "ok" : (score >= 55 ? "warn" : "danger");
    }
    const label = String(health.label || (level === "danger" ? "Критично" : (level === "warn" ? "Внимание" : "Норма"))).trim();
    const reasons = Array.isArray(health.reasons)
      ? health.reasons
        .map((r) => (typeof r === "string" ? r.trim() : String((r && (r.text || r.label || r.reason)) || "").trim()))
        .filter(Boolean)
      : [];
    if (level === "danger") {
      return { pillCls: "pill pill-danger", barCls: "mon-bar-danger", color: "var(--danger)", label, score, level, reasons };
    }
    if (level === "warn") {
      return { pillCls: "pill pill-warn", barCls: "mon-bar-warn", color: "var(--warn)", label, score, level, reasons };
    }
    return { pillCls: "pill pill-ok", barCls: "mon-bar-ok", color: "var(--ok)", label, score, level, reasons };
  }

  function fmtSeriesStats(values, unit, digits = 1) {
    const nums = (values || []).map((v) => Number(v)).filter((v) => Number.isFinite(v));
    if (!nums.length) return "—";
    const min = Math.min(...nums);
    const max = Math.max(...nums);
    const cur = nums[nums.length - 1];
    const space = unit === "Мбит/с" ? " " : "";
    return `мин ${fmtNum(min, digits)} · макс ${fmtNum(max, digits)} · сейчас ${fmtNum(cur, digits)}${space}${unit}`;
  }

  function buildLinePoints(values, maxVal, W = 320, H = 96, pad = 7) {
    const step = W / Math.max(1, values.length - 1);
    const pts = [];
    for (let i = 0; i < values.length; i++) {
      const safeV = Number.isFinite(Number(values[i])) ? Number(values[i]) : 0;
      const x = i * step;
      const ratio = maxVal > 0 ? Math.min(1, Math.max(0, safeV / maxVal)) : 0;
      const y = H - pad - ratio * (H - pad * 2);
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return { line: pts.join(" "), area: `0,${H} ${pts.join(" ")} ${W},${H}` };
  }

  function updateSingleChart(refs, values, opts) {
    const { stroke, maxVal, emptyText, thresholdVal } = opts;
    const nums = (values || []).map((v) => Number(v)).filter((v) => Number.isFinite(v));
    if (emptyText) {
      refs.empty.textContent = emptyText;
      refs.empty.hidden = false;
      refs.line.setAttribute("points", "");
      refs.area.setAttribute("points", "");
      if (refs.thresh) refs.thresh.style.display = "none";
      return;
    }
    if (nums.length < 2) {
      refs.empty.textContent = "Собираем точки графика…";
      refs.empty.hidden = false;
      refs.line.setAttribute("points", "");
      refs.area.setAttribute("points", "");
    } else {
      refs.empty.hidden = true;
      const geom = buildLinePoints(nums, maxVal);
      refs.line.setAttribute("points", geom.line);
      refs.line.setAttribute("stroke", stroke);
      refs.area.setAttribute("points", geom.area);
      refs.area.setAttribute("fill", stroke);
    }
    if (refs.thresh) {
      if (thresholdVal != null && Number.isFinite(thresholdVal) && maxVal > 0) {
        const H = 96, pad = 7;
        const ratio = Math.min(1, Math.max(0, thresholdVal / maxVal));
        const y = H - pad - ratio * (H - pad * 2);
        refs.thresh.setAttribute("y1", y.toFixed(1));
        refs.thresh.setAttribute("y2", y.toFixed(1));
        refs.thresh.style.display = "";
      } else {
        refs.thresh.style.display = "none";
      }
    }
  }

  function updateDualChart(refs, downVals, upVals, maxVal) {
    const n = Math.min(downVals.length, upVals.length);
    if (n < 2) {
      refs.empty.textContent = "Собираем точки сети…";
      refs.empty.hidden = false;
      refs.lineA.setAttribute("points", "");
      refs.areaA.setAttribute("points", "");
      refs.lineB.setAttribute("points", "");
      return;
    }
    refs.empty.hidden = true;
    const gDown = buildLinePoints(downVals.slice(-n), maxVal);
    const gUp = buildLinePoints(upVals.slice(-n), maxVal);
    refs.lineA.setAttribute("points", gDown.line);
    refs.areaA.setAttribute("points", gDown.area);
    refs.lineB.setAttribute("points", gUp.line);
  }

  function chartCardHtml(idPrefix, title, footLeft, withThreshold = false, dual = false) {
    return `
      <div class="card mon-chart-card">
        <div class="mon-chart-head">
          <span class="mon-chart-title">${title}</span>
          <span class="mon-chart-sub" id="${idPrefix}Meta">—</span>
        </div>
        <div class="mon-chart-stage">
          <svg class="mon-chart-svg" viewBox="0 0 320 96" preserveAspectRatio="none" aria-hidden="true">
            <line class="mon-chart-grid" x1="0" y1="26" x2="320" y2="26"></line>
            <line class="mon-chart-grid" x1="0" y1="51" x2="320" y2="51"></line>
            <line class="mon-chart-grid" x1="0" y1="76" x2="320" y2="76"></line>
            ${withThreshold ? `<line class="mon-chart-thresh" id="${idPrefix}Thresh" x1="0" y1="20" x2="320" y2="20" style="display:none"></line>` : ""}
            <polygon id="${idPrefix}Area" points="" fill="${dual ? "#38bdf8" : "#34d399"}" fill-opacity="0.14"></polygon>
            <polyline class="mon-chart-line" id="${idPrefix}Line" points="" stroke="${dual ? "#38bdf8" : "#34d399"}"></polyline>
            ${dual ? `<polyline class="mon-chart-line" id="${idPrefix}LineB" points="" stroke="#c084fc"></polyline>` : ""}
          </svg>
          <div class="mon-chart-empty" id="${idPrefix}Empty">Собираем точки графика…</div>
        </div>
        <div class="mon-chart-foot">
          <span id="${idPrefix}FootL">${footLeft}</span>
          <span id="${idPrefix}FootR">—</span>
        </div>
      </div>
    `;
  }

  // Stop any previous monitor timer immediately before mounting fresh DOM
  if (CC.timers && CC.timers.monitor) {
    clearInterval(CC.timers.monitor);
    CC.timers.monitor = null;
  }

  injectStyles();

  // Persist short rolling network history across tab switches
  if (!Array.isArray(CC._monNetHistory)) CC._monNetHistory = [];
  const netHistory = CC._monNetHistory;

  let sortBy = loadSavedSort();
  let search = "";
  let activeFilter = "all";
  let peaksMode = "all"; // "all" | "session"
  let lastSnap = null;
  let paused = false;
  let hasStats = false;
  let statsBusy = false;
  let procsBusy = false;
  let procsReqId = 0;
  let searchDebounce = null;
  let pendingKill = null; // { pid, expiresAt, timer }
  let pendingReset = null; // { expiresAt, timer }
  let intervalId = null;
  let disposed = false;
  let lastNetTs = netHistory.length ? netHistory[netHistory.length - 1].ts : "";

  const root = document.createElement("div");
  root.className = "mon-root";
  root.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-title">Монитор ПК</div>
        <div class="page-sub">Температура, нагрузка, сеть, журнал пиков и управление процессами</div>
      </div>
      <div class="mon-head-actions">
        <span class="pill mon-live-pill" id="monLivePill"><span class="mon-dot"></span><span id="monLiveText">В эфире</span></span>
        <span class="pill mon-num" id="monUptime">Работает: —</span>
        <button type="button" class="btn btn-sm mon-pause-btn" id="monPauseBtn" aria-pressed="false" title="Поставить обновление на паузу, чтобы спокойно нажать на нужную строку">${ico("pause")} <span>Пауза</span></button>
      </div>
    </div>

    <div id="monStatsErr" class="mon-err-banner" style="display:none">
      <span id="monStatsErrTxt"></span>
      <button type="button" class="btn btn-sm" id="monRetryStatsBtn">${ico("refresh")} <span>Повторить</span></button>
    </div>

    <div class="card mon-health-card" id="monHealthCard">
      <div class="mon-health-top">
        <div class="mon-health-title-row">
          ${ico("activity")}
          <span>Состояние ПК</span>
          <span class="pill" id="monHealthPill">—</span>
        </div>
        <div class="mon-health-score-wrap">
          <div class="bar mon-health-bar" id="monHealthBarWrap"><div id="monHealthBar" style="width:0%"></div></div>
          <span class="mon-health-score"><span id="monHealthScore">—</span><span class="mon-health-score-max">/100</span></span>
        </div>
      </div>
      <div class="mon-health-metrics">
        <div class="mon-hm-item">
          <span class="mon-hm-lbl">${ico("clock")} <span>Аптайм</span></span>
          <span class="mon-hm-val" id="monHmUptime">—</span>
        </div>
        <div class="mon-hm-item">
          <span class="mon-hm-lbl">${ico("refresh")} <span>Кулер GPU</span></span>
          <span class="mon-hm-val" id="monHmFan">—</span>
        </div>
        <div class="mon-hm-item">
          <span class="mon-hm-lbl">${ico("bolt")} <span>Питание GPU</span></span>
          <span class="mon-hm-val" id="monHmPower">—</span>
        </div>
        <div class="mon-hm-item">
          <span class="mon-hm-lbl">${ico("cpu")} <span>Частоты GPU</span></span>
          <span class="mon-hm-val"><span id="monHmClocks">—</span><span class="mon-pstate-pill" id="monHmPstate" hidden></span></span>
        </div>
        <div class="mon-hm-item" id="monHmCpuTempItem">
          <span class="mon-hm-lbl">${ico("thermometer")} <span>Темп. CPU</span></span>
          <span class="mon-hm-val is-muted" id="monHmCpuTemp">нет датчика</span>
        </div>
      </div>
      <div class="mon-health-reasons" id="monHealthReasons" hidden></div>
    </div>

    <div class="grid-4" id="monCards">
      <div class="card mon-kpi-card">
        <div class="mon-stat-head"><span class="card-muted">GPU · температура</span><span class="pill" id="monGpuTempBadge">—</span></div>
        <div class="stat-val mon-num mon-stat-val" id="monGpuTempVal">—</div>
        <div class="stat-lbl" id="monGpuName">Поиск видеокарты…</div>
        <div class="bar" id="monGpuTempBarWrap"><div id="monGpuTempBar" style="width:0%"></div></div>
        <div class="mon-stat-foot" id="monGpuPowerFoot">—</div>
      </div>
      <div class="card mon-kpi-card">
        <div class="mon-stat-head"><span class="card-muted">GPU · нагрузка</span><span class="pill mon-num" id="monVramBadge">—</span></div>
        <div class="stat-val mon-num mon-stat-val" id="monGpuLoadVal">—</div>
        <div class="stat-lbl mon-num" id="monVramLbl">Видеопамять: —</div>
        <div class="bar" id="monGpuLoadBarWrap"><div id="monGpuLoadBar" style="width:0%"></div></div>
        <div class="mon-stat-foot" id="monGpuLoadFoot">Ожидание датчиков…</div>
      </div>
      <div class="card mon-kpi-card">
        <div class="mon-stat-head"><span class="card-muted" id="monCpuHead">CPU</span><span class="pill mon-num" id="monCpuFreqBadge">—</span></div>
        <div class="stat-val mon-num mon-stat-val" id="monCpuVal">—</div>
        <div class="stat-lbl" id="monCpuNote">Температура CPU отключена без прав админа</div>
        <div class="bar" id="monCpuBarWrap"><div id="monCpuBar" style="width:0%"></div></div>
        <div class="mon-stat-foot" id="monCpuFoot">—</div>
      </div>
      <div class="card mon-kpi-card">
        <div class="mon-stat-head"><span class="card-muted">ОЗУ</span><span class="pill mon-num" id="monRamGbBadge">—</span></div>
        <div class="stat-val mon-num mon-stat-val" id="monRamVal">—</div>
        <div class="stat-lbl mon-num" id="monRamLbl">Ожидание данных…</div>
        <div class="bar" id="monRamBarWrap"><div id="monRamBar" style="width:0%"></div></div>
        <div class="mon-stat-foot" id="monRamFoot">Свободно: —</div>
      </div>
    </div>

    <div class="grid-2 mt-16">
      ${chartCardHtml("monChTemp", "GPU · температура (°C)", `<span id="monChTempThreshTxt">Порог: 80°C</span>`, true, false)}
      ${chartCardHtml("monChGpu", "GPU · загрузка (%)", "Загрузка видеочипа", false, false)}
    </div>

    <div class="grid-3 mt-16">
      ${chartCardHtml("monChCpu", "CPU · нагрузка (%)", "Все ядра вместе", false, false)}
      ${chartCardHtml("monChRam", "ОЗУ · занято (%)", "Использование памяти", false, false)}
      ${chartCardHtml("monChNet", "Сеть (Мбит/с)", `<span class="mon-legend"><span class="mon-legend-item"><span class="mon-swatch" style="background:#38bdf8"></span>Приём</span><span class="mon-legend-item"><span class="mon-swatch" style="background:#c084fc"></span>Отдача</span></span>`, false, true)}
    </div>

    <div class="card mt-16">
      <div class="card-title">
        <span style="display:inline-flex;align-items:center;gap:7px">${ico("disk")} <span>Диски</span></span>
        <span class="card-muted mon-num" id="monDisksSummary">—</span>
      </div>
      <div class="mon-disks-grid" id="monDisks">
        <div class="mon-empty-box">Проверяем свободное место…</div>
      </div>
    </div>

    <div class="card mt-16">
      <div class="mon-peaks-head">
        <div style="display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:14.5px;font-weight:700">
          ${ico("flame")} <span>Пики и нагрев</span>
          <span class="pill" id="monAlertBadge">Порог GPU: 80°C</span>
        </div>
        <div class="mon-peaks-actions">
          <div class="mon-sort-group" id="monPeaksMode" role="group" aria-label="Период пиков">
            <button type="button" class="mon-sort-btn active" data-peaks-mode="all" aria-pressed="true">За всё время</button>
            <button type="button" class="mon-sort-btn" data-peaks-mode="session" aria-pressed="false">За сессию</button>
          </div>
          <div class="mon-reset-group">
            <button type="button" class="btn btn-sm" id="monResetPeaks" title="Сбросить накопленные пики и журнал перегревов">${ico("undo")} <span>Сбросить пики</span></button>
            <button type="button" class="btn btn-sm" id="monResetCancel" style="display:none">Отмена</button>
          </div>
        </div>
      </div>
      <div class="mon-peaks-note" id="monPeaksModeNote" hidden></div>
      <div class="mon-peaks-grid" id="monPeaksGrid">
        <div class="mon-peak-tile">
          <div class="mon-peak-top"><span class="card-muted">GPU · температура</span><span class="pill" id="monPeakTempBadge">—</span></div>
          <div class="mon-peak-val is-empty" id="monPeakTempVal">—</div>
          <div class="mon-peak-sub" id="monPeakTempAt">—</div>
        </div>
        <div class="mon-peak-tile">
          <div class="mon-peak-top"><span class="card-muted">GPU · загрузка</span></div>
          <div class="mon-peak-val is-empty" id="monPeakGpuVal">—</div>
          <div class="mon-peak-sub" id="monPeakGpuAt">—</div>
        </div>
        <div class="mon-peak-tile">
          <div class="mon-peak-top"><span class="card-muted">CPU · загрузка</span></div>
          <div class="mon-peak-val is-empty" id="monPeakCpuVal">—</div>
          <div class="mon-peak-sub" id="monPeakCpuAt">—</div>
        </div>
        <div class="mon-peak-tile">
          <div class="mon-peak-top"><span class="card-muted">ОЗУ</span></div>
          <div class="mon-peak-val is-empty" id="monPeakRamVal">—</div>
          <div class="mon-peak-sub" id="monPeakRamAt">—</div>
        </div>
        <div class="mon-peak-tile">
          <div class="mon-peak-top"><span class="card-muted">VRAM</span><span class="pill mon-num" id="monPeakVramGbBadge" hidden></span></div>
          <div class="mon-peak-val is-empty" id="monPeakVramVal">—</div>
          <div class="mon-peak-sub" id="monPeakVramAt">—</div>
        </div>
        <div class="mon-peak-tile">
          <div class="mon-peak-top"><span class="card-muted">Питание GPU</span></div>
          <div class="mon-peak-val is-empty" id="monPeakPowerVal">—</div>
          <div class="mon-peak-sub" id="monPeakPowerAt">—</div>
        </div>
      </div>
      <div class="mon-events-head">
        <span>События нагрева</span>
        <span class="mon-num" id="monEventsCount">0</span>
      </div>
      <div class="mon-events" id="monEvents">
        <div class="mon-empty-box">Перегревов не было — система работает спокойно</div>
      </div>
    </div>

    <div class="card mt-16">
      <div class="card-title">
        <span>Процессы · кто нагружает ПК</span>
        <div class="row">
          <span class="mon-pause-hint" id="monProcPauseHint" hidden>Строки заморожены — удобно нажимать</span>
          <span class="pill mon-num" id="monProcCount">—</span>
        </div>
      </div>
      <div class="mon-proc-toolbar">
        <div class="mon-chips" id="monProcChips" role="group" aria-label="Категории процессов">
          ${FILTERS.map((f) => `<button type="button" class="mon-chip ${f.id === activeFilter ? "active" : ""}" data-filter="${f.id}" aria-pressed="${f.id === activeFilter}">${CC.esc(f.label)}</button>`).join("")}
        </div>
        <div class="mon-sort-group" id="monProcSortGroup" role="group" aria-label="Сортировка процессов">
          ${SORTS.map((s) => `<button type="button" class="mon-sort-btn ${s.id === sortBy ? "active" : ""}" data-sort="${s.id}" aria-pressed="${s.id === sortBy}">${s.label}</button>`).join("")}
        </div>
      </div>
      <div class="mon-search-wrap">
        <span class="mon-search-ico">${ico("search")}</span>
        <input class="input mon-search-input" id="monProcSearch" placeholder="Найти процесс (например, chrome, discord, java)…" aria-label="Поиск процесса" autocomplete="off" spellcheck="false" />
        <button type="button" class="mon-search-clear" id="monProcClear" aria-label="Очистить поиск" title="Очистить поиск (Esc)">${ico("close")}</button>
      </div>
      <div class="mon-proc-wrap" id="monProcWrap">
        <table class="table mon-proc-table">
          <thead>
            <tr>
              <th>Процесс</th>
              <th>Память</th>
              <th>CPU</th>
              <th>Действие</th>
            </tr>
          </thead>
          <tbody id="monProcBody">
            <tr data-kind="msg"><td colspan="4" style="padding:18px 10px;text-align:center;color:var(--muted)">Загрузка процессов…</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;

  host.innerHTML = "";
  host.appendChild(root);

  const $ = (sel) => root.querySelector(sel);

  // Cache stable element refs once so refreshes never query or rebuild layout
  const el = {
    livePill: $("#monLivePill"),
    liveText: $("#monLiveText"),
    uptime: $("#monUptime"),
    pauseBtn: $("#monPauseBtn"),
    errBanner: $("#monStatsErr"),
    errTxt: $("#monStatsErrTxt"),
    retryStatsBtn: $("#monRetryStatsBtn"),

    healthPill: $("#monHealthPill"),
    healthBarWrap: $("#monHealthBarWrap"),
    healthBar: $("#monHealthBar"),
    healthScore: $("#monHealthScore"),
    hmUptime: $("#monHmUptime"),
    hmFan: $("#monHmFan"),
    hmPower: $("#monHmPower"),
    hmClocks: $("#monHmClocks"),
    hmPstate: $("#monHmPstate"),
    hmCpuTempItem: $("#monHmCpuTempItem"),
    hmCpuTemp: $("#monHmCpuTemp"),
    healthReasons: $("#monHealthReasons"),

    gpuTempBadge: $("#monGpuTempBadge"),
    gpuTempVal: $("#monGpuTempVal"),
    gpuName: $("#monGpuName"),
    gpuTempBarWrap: $("#monGpuTempBarWrap"),
    gpuTempBar: $("#monGpuTempBar"),
    gpuPowerFoot: $("#monGpuPowerFoot"),

    vramBadge: $("#monVramBadge"),
    gpuLoadVal: $("#monGpuLoadVal"),
    vramLbl: $("#monVramLbl"),
    gpuLoadBarWrap: $("#monGpuLoadBarWrap"),
    gpuLoadBar: $("#monGpuLoadBar"),
    gpuLoadFoot: $("#monGpuLoadFoot"),

    cpuHead: $("#monCpuHead"),
    cpuFreqBadge: $("#monCpuFreqBadge"),
    cpuVal: $("#monCpuVal"),
    cpuNote: $("#monCpuNote"),
    cpuBarWrap: $("#monCpuBarWrap"),
    cpuBar: $("#monCpuBar"),
    cpuFoot: $("#monCpuFoot"),

    ramGbBadge: $("#monRamGbBadge"),
    ramVal: $("#monRamVal"),
    ramLbl: $("#monRamLbl"),
    ramBarWrap: $("#monRamBarWrap"),
    ramBar: $("#monRamBar"),
    ramFoot: $("#monRamFoot"),

    chTemp: {
      meta: $("#monChTempMeta"), line: $("#monChTempLine"), area: $("#monChTempArea"),
      thresh: $("#monChTempThresh"), threshTxt: $("#monChTempThreshTxt"),
      empty: $("#monChTempEmpty"), footR: $("#monChTempFootR"),
    },
    chGpu: {
      meta: $("#monChGpuMeta"), line: $("#monChGpuLine"), area: $("#monChGpuArea"),
      empty: $("#monChGpuEmpty"), footR: $("#monChGpuFootR"),
    },
    chCpu: {
      meta: $("#monChCpuMeta"), line: $("#monChCpuLine"), area: $("#monChCpuArea"),
      empty: $("#monChCpuEmpty"), footR: $("#monChCpuFootR"),
    },
    chRam: {
      meta: $("#monChRamMeta"), line: $("#monChRamLine"), area: $("#monChRamArea"),
      empty: $("#monChRamEmpty"), footR: $("#monChRamFootR"),
    },
    chNet: {
      meta: $("#monChNetMeta"), lineA: $("#monChNetLine"), areaA: $("#monChNetArea"),
      lineB: $("#monChNetLineB"), empty: $("#monChNetEmpty"), footR: $("#monChNetFootR"),
    },

    disks: $("#monDisks"),
    disksSummary: $("#monDisksSummary"),

    alertBadge: $("#monAlertBadge"),
    peaksModeGroup: $("#monPeaksMode"),
    peaksModeNote: $("#monPeaksModeNote"),
    resetPeaksBtn: $("#monResetPeaks"),
    resetCancelBtn: $("#monResetCancel"),
    peakTempBadge: $("#monPeakTempBadge"),
    peakTempVal: $("#monPeakTempVal"),
    peakTempAt: $("#monPeakTempAt"),
    peakGpuVal: $("#monPeakGpuVal"),
    peakGpuAt: $("#monPeakGpuAt"),
    peakCpuVal: $("#monPeakCpuVal"),
    peakCpuAt: $("#monPeakCpuAt"),
    peakRamVal: $("#monPeakRamVal"),
    peakRamAt: $("#monPeakRamAt"),
    peakVramGbBadge: $("#monPeakVramGbBadge"),
    peakVramVal: $("#monPeakVramVal"),
    peakVramAt: $("#monPeakVramAt"),
    peakPowerVal: $("#monPeakPowerVal"),
    peakPowerAt: $("#monPeakPowerAt"),
    eventsCount: $("#monEventsCount"),
    events: $("#monEvents"),

    procPauseHint: $("#monProcPauseHint"),
    procCount: $("#monProcCount"),
    procChips: $("#monProcChips"),
    procSortGroup: $("#monProcSortGroup"),
    procSearch: $("#monProcSearch"),
    procClear: $("#monProcClear"),
    procWrap: $("#monProcWrap"),
    procBody: $("#monProcBody"),
  };

  function isAlive() {
    return !disposed && CC.page === "monitor" && root.isConnected && host.contains(root);
  }

  function cleanup() {
    if (disposed) return;
    disposed = true;
    if (intervalId !== null) {
      clearInterval(intervalId);
      if (CC.timers && CC.timers.monitor === intervalId) CC.timers.monitor = null;
      intervalId = null;
    }
    if (searchDebounce) {
      clearTimeout(searchDebounce);
      searchDebounce = null;
    }
    if (pendingKill && pendingKill.timer) {
      clearTimeout(pendingKill.timer);
      pendingKill = null;
    }
    if (pendingReset && pendingReset.timer) {
      clearTimeout(pendingReset.timer);
      pendingReset = null;
    }
    document.removeEventListener("keydown", onDocKeydown);
  }

  function clearPendingKill(restoreDom = true) {
    if (!pendingKill) return;
    if (pendingKill.timer) clearTimeout(pendingKill.timer);
    const oldPid = pendingKill.pid;
    pendingKill = null;
    if (restoreDom && isAlive()) {
      const btn = el.procBody.querySelector(`[data-kill="${oldPid}"]`);
      if (btn && !btn.disabled) {
        btn.classList.remove("mon-btn-confirm");
        btn.textContent = "Закрыть";
        btn.title = "Закрыть процесс (нужно нажать дважды)";
      }
    }
  }

  function armPendingKill(pid, btn) {
    clearPendingKill(true);
    const timer = setTimeout(() => {
      if (pendingKill && pendingKill.pid === pid) clearPendingKill(true);
    }, CONFIRM_MS);
    pendingKill = { pid, expiresAt: Date.now() + CONFIRM_MS, timer };
    btn.classList.add("mon-btn-confirm");
    btn.textContent = "Точно?";
    btn.title = "Нажми ещё раз, чтобы закрыть процесс (сбросится через 4 сек)";
  }

  function setResetBtnState(mode) {
    if (mode === "confirm") {
      el.resetPeaksBtn.disabled = false;
      el.resetPeaksBtn.classList.add("mon-btn-confirm");
      el.resetPeaksBtn.innerHTML = `${ico("warn")} <span>Точно сбросить?</span>`;
      el.resetPeaksBtn.title = "Нажми ещё раз, чтобы очистить пики (сбросится через 4 сек)";
      el.resetCancelBtn.style.display = "";
      return;
    }
    if (mode === "busy") {
      el.resetPeaksBtn.disabled = true;
      el.resetPeaksBtn.classList.remove("mon-btn-confirm");
      el.resetPeaksBtn.textContent = "Сбрасываю…";
      el.resetCancelBtn.style.display = "none";
      return;
    }
    el.resetPeaksBtn.disabled = false;
    el.resetPeaksBtn.classList.remove("mon-btn-confirm");
    el.resetPeaksBtn.innerHTML = `${ico("undo")} <span>Сбросить пики</span>`;
    el.resetPeaksBtn.title = "Сбросить накопленные пики и журнал перегревов";
    el.resetCancelBtn.style.display = "none";
  }

  function clearPendingReset(restoreDom = true) {
    if (!pendingReset) return;
    if (pendingReset.timer) clearTimeout(pendingReset.timer);
    pendingReset = null;
    if (restoreDom && isAlive()) setResetBtnState("idle");
  }

  function armPendingReset() {
    clearPendingReset(false);
    const timer = setTimeout(() => clearPendingReset(true), CONFIRM_MS);
    pendingReset = { expiresAt: Date.now() + CONFIRM_MS, timer };
    setResetBtnState("confirm");
  }

  function onDocKeydown(e) {
    if (!isAlive()) {
      cleanup();
      return;
    }
    if (e.key === "Escape") {
      if (pendingKill) clearPendingKill(true);
      if (pendingReset) clearPendingReset(true);
    }
  }
  document.addEventListener("keydown", onDocKeydown);

  function updateLiveStatus(errMsg = "") {
    el.livePill.classList.toggle("is-paused", paused && !errMsg);
    el.livePill.classList.toggle("is-err", Boolean(errMsg) && !paused);
    el.procPauseHint.hidden = !paused;

    if (paused) {
      el.liveText.textContent = "Пауза";
      el.pauseBtn.classList.add("is-paused");
      el.pauseBtn.setAttribute("aria-pressed", "true");
      el.pauseBtn.innerHTML = `${ico("play")} <span>Продолжить</span>`;
      el.pauseBtn.title = "Возобновить обновление графиков и процессов";
    } else if (errMsg) {
      el.liveText.textContent = "Нет связи";
      el.pauseBtn.classList.remove("is-paused");
      el.pauseBtn.setAttribute("aria-pressed", "false");
      el.pauseBtn.innerHTML = `${ico("pause")} <span>Пауза</span>`;
      el.pauseBtn.title = "Поставить обновление на паузу, чтобы спокойно нажать на нужную строку";
    } else {
      el.liveText.textContent = "В эфире";
      el.pauseBtn.classList.remove("is-paused");
      el.pauseBtn.setAttribute("aria-pressed", "false");
      el.pauseBtn.innerHTML = `${ico("pause")} <span>Пауза</span>`;
      el.pauseBtn.title = "Поставить обновление на паузу, чтобы спокойно нажать на нужную строку";
    }
  }

  function syncClearButton() {
    el.procClear.classList.toggle("visible", search.length > 0);
  }

  function syncSortButtons() {
    el.procSortGroup.querySelectorAll("[data-sort]").forEach((btn) => {
      const on = btn.dataset.sort === sortBy;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-pressed", String(on));
    });
  }

  function syncPeaksModeButtons() {
    el.peaksModeGroup.querySelectorAll("[data-peaks-mode]").forEach((btn) => {
      const on = btn.dataset.peaksMode === peaksMode;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-pressed", String(on));
    });
  }

  let lastReasonsKey = "";
  function updateHealthSummary(l, g, gpuAvailable, uptimeText) {
    const hm = healthMeta(l.health);
    el.healthPill.className = hm.pillCls;
    el.healthPill.textContent = hm.label;
    el.healthScore.textContent = hm.score !== null ? String(hm.score) : "—";
    el.healthScore.style.color = hm.score !== null ? hm.color : "var(--muted)";
    el.healthBarWrap.className = `bar mon-health-bar ${hm.barCls}`;
    el.healthBar.style.width = `${hm.score !== null ? hm.score : 0}%`;

    el.hmUptime.textContent = uptimeText;
    el.hmUptime.classList.toggle("is-muted", uptimeText === "—");

    const hasFan = gpuAvailable && g.fan != null && Number.isFinite(Number(g.fan));
    el.hmFan.textContent = hasFan ? `${Math.round(Number(g.fan))}%` : "—";
    el.hmFan.classList.toggle("is-muted", !hasFan);

    const hasPower = gpuAvailable && g.power_w != null && Number.isFinite(Number(g.power_w));
    el.hmPower.textContent = hasPower ? `${fmtNum(g.power_w, 1)} Вт` : "—";
    el.hmPower.classList.toggle("is-muted", !hasPower);

    const rawGpuClk = g.clock_gpu_mhz ?? l.clock_gpu_mhz;
    const rawMemClk = g.clock_mem_mhz ?? l.clock_mem_mhz;
    const gpuClk = rawGpuClk != null && Number.isFinite(Number(rawGpuClk)) && Number(rawGpuClk) > 0 ? Math.round(Number(rawGpuClk)) : null;
    const memClk = rawMemClk != null && Number.isFinite(Number(rawMemClk)) && Number(rawMemClk) > 0 ? Math.round(Number(rawMemClk)) : null;
    if (gpuAvailable && (gpuClk !== null || memClk !== null)) {
      el.hmClocks.textContent = gpuClk !== null && memClk !== null
        ? `${gpuClk} / ${memClk} МГц`
        : `${gpuClk !== null ? gpuClk : memClk} МГц`;
      el.hmClocks.classList.remove("is-muted");
    } else {
      el.hmClocks.textContent = "—";
      el.hmClocks.classList.add("is-muted");
    }

    const pstate = String(g.pstate ?? l.pstate ?? "").trim();
    if (gpuAvailable && pstate && pstate !== "N/A" && pstate !== "[N/A]") {
      el.hmPstate.textContent = pstate;
      el.hmPstate.hidden = false;
    } else {
      el.hmPstate.textContent = "";
      el.hmPstate.hidden = true;
    }

    const hasCpuTemp = l.cpu_temp != null && Number.isFinite(Number(l.cpu_temp));
    if (hasCpuTemp) {
      el.hmCpuTemp.textContent = `${Math.round(Number(l.cpu_temp))}°C`;
      el.hmCpuTemp.classList.remove("is-muted");
      el.hmCpuTempItem.title = "Температура процессора";
    } else {
      el.hmCpuTemp.textContent = "нет датчика";
      el.hmCpuTemp.classList.add("is-muted");
      el.hmCpuTempItem.title = l.cpu_temp_note || "Температура CPU недоступна без прав администратора";
    }

    const rKey = `${hm.level}|${hm.reasons.join("||")}`;
    if (rKey !== lastReasonsKey) {
      lastReasonsKey = rKey;
      if (!hm.reasons.length) {
        el.healthReasons.hidden = true;
        el.healthReasons.innerHTML = "";
      } else {
        const chipCls = hm.level === "danger" ? "mon-reason-chip is-danger" : (hm.level === "warn" ? "mon-reason-chip is-warn" : "mon-reason-chip");
        const iconName = hm.level === "ok" ? "info" : "warn";
        el.healthReasons.innerHTML = hm.reasons
          .map((reason) => `<span class="${chipCls}">${ico(iconName)} <span>${CC.esc(reason)}</span></span>`)
          .join("");
        el.healthReasons.hidden = false;
      }
    }
  }

  function renderPeaksSection(snap) {
    if (!snap) return;
    const allPeaks = snap.peaks || {};
    const hasSession = Boolean(snap.session_peaks && typeof snap.session_peaks === "object");
    const activePeaks = peaksMode === "session" && hasSession ? snap.session_peaks : allPeaks;
    const { alertTemp } = getAlertSettings(snap);

    if (peaksMode === "session" && !hasSession) {
      el.peaksModeNote.textContent = "Пики за сессию пока не передаются — показаны общие значения";
      el.peaksModeNote.hidden = false;
    } else {
      el.peaksModeNote.textContent = "";
      el.peaksModeNote.hidden = true;
    }

    // 1. GPU temp
    const peakTemp = Number(activePeaks.gpu_temp_max);
    const hasPeakTemp = Number.isFinite(peakTemp) && peakTemp > 0;
    const peakTMeta = hasPeakTemp ? tempMeta(peakTemp, alertTemp) : null;
    el.peakTempBadge.className = peakTMeta ? peakTMeta.pillCls : "pill";
    el.peakTempBadge.textContent = peakTMeta ? peakTMeta.label : "—";
    el.peakTempVal.textContent = hasPeakTemp ? `${Math.round(peakTemp)}°C` : "—";
    el.peakTempVal.classList.toggle("is-empty", !hasPeakTemp);
    el.peakTempVal.style.color = peakTMeta ? peakTMeta.color : "";
    el.peakTempAt.textContent = fmtExactTimestamp(activePeaks.gpu_temp_max_at);

    // 2. GPU load
    const peakGpu = Number(activePeaks.gpu_load_max);
    const hasPeakGpu = Number.isFinite(peakGpu) && (peakGpu > 0 || Boolean(activePeaks.gpu_load_max_at));
    el.peakGpuVal.textContent = hasPeakGpu ? `${Math.round(peakGpu)}%` : "—";
    el.peakGpuVal.classList.toggle("is-empty", !hasPeakGpu);
    el.peakGpuAt.textContent = fmtExactTimestamp(activePeaks.gpu_load_max_at);

    // 3. CPU load
    const peakCpu = Number(activePeaks.cpu_load_max);
    const hasPeakCpu = Number.isFinite(peakCpu) && (peakCpu > 0 || Boolean(activePeaks.cpu_load_max_at));
    el.peakCpuVal.textContent = hasPeakCpu ? `${fmtNum(peakCpu, 1)}%` : "—";
    el.peakCpuVal.classList.toggle("is-empty", !hasPeakCpu);
    el.peakCpuAt.textContent = fmtExactTimestamp(activePeaks.cpu_load_max_at);

    // 4. RAM
    const peakRam = Number(activePeaks.ram_pct_max);
    const hasPeakRam = Number.isFinite(peakRam) && (peakRam > 0 || Boolean(activePeaks.ram_pct_max_at));
    el.peakRamVal.textContent = hasPeakRam ? `${fmtNum(peakRam, 1)}%` : "—";
    el.peakRamVal.classList.toggle("is-empty", !hasPeakRam);
    el.peakRamAt.textContent = fmtExactTimestamp(activePeaks.ram_pct_max_at);

    // 5. VRAM (MB + GB hint badge)
    const peakVram = Number(activePeaks.vram_used_max_mb);
    const hasPeakVram = Number.isFinite(peakVram) && (peakVram > 0 || Boolean(activePeaks.vram_used_max_at));
    el.peakVramVal.textContent = hasPeakVram ? `${fmtNum(Math.round(peakVram), 0)} МБ` : "—";
    el.peakVramVal.classList.toggle("is-empty", !hasPeakVram);
    if (hasPeakVram && peakVram > 0) {
      el.peakVramGbBadge.textContent = `${fmtGbFromMb(peakVram)} ГБ`;
      el.peakVramGbBadge.hidden = false;
    } else {
      el.peakVramGbBadge.textContent = "";
      el.peakVramGbBadge.hidden = true;
    }
    el.peakVramAt.textContent = fmtExactTimestamp(activePeaks.vram_used_max_at);

    // 6. GPU power
    const peakPower = Number(activePeaks.power_w_max);
    const hasPeakPower = Number.isFinite(peakPower) && (peakPower > 0 || Boolean(activePeaks.power_w_max_at));
    el.peakPowerVal.textContent = hasPeakPower ? `${fmtNum(peakPower, 1)} Вт` : "—";
    el.peakPowerVal.classList.toggle("is-empty", !hasPeakPower);
    el.peakPowerAt.textContent = fmtExactTimestamp(activePeaks.power_w_max_at);

    const events = Array.isArray(activePeaks.events) ? activePeaks.events : allPeaks.events;
    updateEvents(events);
  }

  function renderStatsError(msg) {
    if (!msg) {
      el.errBanner.style.display = "none";
      return;
    }
    el.errTxt.textContent = `Не удалось обновить данные ПК: ${msg}${hasStats ? " (показаны последние значения)" : ""}`;
    el.errBanner.style.display = "flex";
  }

  // In-place disk patcher to avoid layout jitter (starts true so initial placeholder is cleared)
  let diskNodes = new Map();
  let lastDiskEmpty = true;
  function updateDisks(disks) {
    const list = Array.isArray(disks) ? disks : [];
    if (!list.length) {
      if (!lastDiskEmpty) {
        diskNodes.clear();
        el.disks.innerHTML = `<div class="mon-empty-box">Нет данных по дискам</div>`;
        lastDiskEmpty = true;
      }
      el.disksSummary.textContent = "—";
      return;
    }
    if (lastDiskEmpty) {
      el.disks.innerHTML = "";
      lastDiskEmpty = false;
    }
    const totalFree = list.reduce((sum, d) => sum + (Number(d.free_gb) || 0), 0);
    el.disksSummary.textContent = `Всего свободно ${fmtNum(totalFree, 1)} ГБ`;

    const seen = new Set();
    for (const d of list) {
      const key = String(d.drive || "");
      seen.add(key);
      const pct = Math.min(100, Math.max(0, Number(d.percent) || 0));
      const dm = diskMeta(pct);
      let entry = diskNodes.get(key);
      if (!entry) {
        const row = document.createElement("div");
        row.className = "mon-disk-row";
        row.innerHTML = `
          <div class="mon-disk-top">
            <span><span class="mon-disk-name"></span> <span class="mon-disk-meta"></span></span>
            <span class="pill mon-num"></span>
          </div>
          <div class="bar mon-disk-bar"><div></div></div>
        `;
        entry = {
          row,
          name: row.querySelector(".mon-disk-name"),
          meta: row.querySelector(".mon-disk-meta"),
          pill: row.querySelector(".pill"),
          barWrap: row.querySelector(".bar"),
          barFill: row.querySelector(".bar > div"),
        };
        diskNodes.set(key, entry);
        el.disks.appendChild(row);
      }
      const totalGb = Number(d.total_gb) || 0;
      const freeGb = Number(d.free_gb) || 0;
      const usedGb = Number.isFinite(Number(d.used_gb)) ? Number(d.used_gb) : Math.max(0, totalGb - freeGb);
      entry.name.textContent = `Диск ${key}`;
      entry.meta.textContent = `свободно ${fmtNum(freeGb, 1)} · занято ${fmtNum(usedGb, 1)} из ${fmtNum(totalGb, 1)} ГБ`;
      entry.pill.className = `${dm.pillCls} mon-num`;
      entry.pill.textContent = `${fmtNum(pct, 1)}% занято`;
      entry.barWrap.className = `bar mon-disk-bar ${dm.barCls}`;
      entry.barFill.style.width = `${pct}%`;
    }
    for (const [key, entry] of diskNodes.entries()) {
      if (!seen.has(key)) {
        entry.row.remove();
        diskNodes.delete(key);
      }
    }
  }

  let lastEventsKey = "";
  function updateEvents(events) {
    const list = Array.isArray(events) ? events : [];
    el.eventsCount.textContent = String(list.length);
    const key = list.map((e) => `${e.time}|${e.text}`).join("||");
    if (key === lastEventsKey) return;
    lastEventsKey = key;

    const prevScroll = el.events.scrollTop;
    if (!list.length) {
      el.events.innerHTML = `<div class="mon-empty-box">Перегревов не было — система работает спокойно</div>`;
      return;
    }
    el.events.innerHTML = list.map((e) => `
      <div class="mon-event-row">
        <span>${CC.esc(e.text)}</span>
        <span class="mon-event-time">${CC.esc(fmtExactTimestamp(e.time))}</span>
      </div>`).join("");
    el.events.scrollTop = prevScroll;
  }

  function appendNetSample(l, h) {
    // Prefer backend history network fields (be-monitor provides net_down / net_up in MB/s)
    const hasBackendNet = h.length > 0 && h.some((pt) => pt.net_down != null || pt.net_down_mb != null || pt.down_mb != null || pt.net_down_mbps != null);
    if (hasBackendNet) {
      return h.slice(-MAX_NET_POINTS).map((pt) => ({
        ts: String(pt.ts || ""),
        down: pt.net_down_mbps != null ? Number(pt.net_down_mbps) : Math.max(0, (Number(pt.net_down ?? pt.net_down_mb ?? pt.down_mb) || 0) * 8),
        up: pt.net_up_mbps != null ? Number(pt.net_up_mbps) : Math.max(0, (Number(pt.net_up ?? pt.net_up_mb ?? pt.up_mb) || 0) * 8),
      }));
    }

    const ts = String(l.ts || "");
    const downMbps = l.net_down_mbps != null ? Math.max(0, Number(l.net_down_mbps) || 0) : Math.max(0, (Number(l.net_down_mb) || 0) * 8);
    const upMbps = l.net_up_mbps != null ? Math.max(0, Number(l.net_up_mbps) || 0) : Math.max(0, (Number(l.net_up_mb) || 0) * 8);
    if (!ts || ts !== lastNetTs) {
      lastNetTs = ts;
      netHistory.push({ ts, down: downMbps, up: upMbps });
      if (netHistory.length > MAX_NET_POINTS) netHistory.splice(0, netHistory.length - MAX_NET_POINTS);
    } else if (netHistory.length) {
      netHistory[netHistory.length - 1] = { ts, down: downMbps, up: upMbps };
    }
    return netHistory;
  }

  async function refreshStats(force = false) {
    if (!isAlive()) return;
    if (paused && !force) return;
    if (statsBusy) return;
    statsBusy = true;
    try {
      const snap = await CC.api("monitor_snapshot");
      if (!isAlive()) return;
      if (!snap || !snap.latest) throw new Error("Пустой ответ от монитора");

      const l = snap.latest;
      const g = l.gpu || {};
      const h = Array.isArray(snap.history) ? snap.history : [];
      const { alertTemp, alertsEnabled } = getAlertSettings(snap);
      lastSnap = snap;

      const gpuAvailable = g.available !== false && (g.temp != null || Number(g.vram_total_mb) > 0 || Number(g.load) > 0 || (g.name && g.name !== "GPU"));
      const gpuTemp = gpuAvailable && g.temp != null && Number.isFinite(Number(g.temp)) ? Number(g.temp) : null;
      const tMeta = tempMeta(gpuTemp, alertTemp, g.status || l.gpu_status);
      const gpuNameClean = gpuAvailable ? String(g.name || "Видеокарта").replace(/^NVIDIA GeForce\s+/i, "") : "Датчик NVIDIA не найден";
      const gpuLoad = gpuAvailable ? Math.min(100, Math.max(0, Number(g.load) || 0)) : 0;
      const vramUsed = gpuAvailable ? Math.max(0, Number(g.vram_used_mb) || 0) : 0;
      const vramTotal = gpuAvailable ? Math.max(0, Number(g.vram_total_mb) || 0) : 0;
      const vramPct = vramTotal > 0 ? Math.round((vramUsed / vramTotal) * 100) : 0;
      const cpuLoad = Math.min(100, Math.max(0, Number(l.cpu_load) || 0));
      const ramPct = Math.min(100, Math.max(0, Number(l.ram_pct) || 0));
      const ramUsed = Number(l.ram_used_gb);
      const ramTotal = Number(l.ram_total_gb);
      const ramFree = Number.isFinite(Number(l.ram_free_gb))
        ? Math.max(0, Number(l.ram_free_gb))
        : (Number.isFinite(ramUsed) && Number.isFinite(ramTotal) ? Math.max(0, ramTotal - ramUsed) : NaN);
      const uptimeText = String(l.uptime_human || "").trim() || fmtUptime(l.uptime_h);

      hasStats = true;
      renderStatsError("");
      updateLiveStatus("");

      el.uptime.textContent = `Работает: ${uptimeText}`;
      updateHealthSummary(l, g, gpuAvailable, uptimeText);

      // KPI 1: GPU Temperature
      el.gpuTempBadge.className = tMeta.pillCls;
      el.gpuTempBadge.textContent = gpuAvailable ? tMeta.label : "Нет GPU";
      el.gpuTempVal.textContent = gpuTemp != null ? `${Math.round(gpuTemp)}°C` : "—";
      el.gpuTempVal.style.color = gpuTemp != null ? tMeta.color : "var(--muted)";
      el.gpuName.textContent = gpuNameClean;
      el.gpuTempBarWrap.className = `bar ${tMeta.barCls}`;
      el.gpuTempBar.style.width = `${gpuTemp != null ? tMeta.pct : 0}%`;
      if (gpuAvailable) {
        const powerTxt = Number.isFinite(Number(g.power_w)) ? `${fmtNum(g.power_w, 1)} Вт` : "— Вт";
        const fanTxt = Number.isFinite(Number(g.fan)) ? `кулер ${Math.round(Number(g.fan))}%` : "кулер —";
        const staleTxt = g.stale ? " · старые данные" : "";
        el.gpuPowerFoot.textContent = `${powerTxt} · ${fanTxt} · порог ${alertTemp}°C${staleTxt}`;
      } else {
        el.gpuPowerFoot.textContent = "Работаем без данных видеокарты";
      }

      // KPI 2: GPU Load & VRAM
      el.vramBadge.textContent = vramTotal > 0 ? `${vramPct}% памяти` : (gpuAvailable ? "—" : "Нет данных");
      el.gpuLoadVal.textContent = gpuAvailable ? `${Math.round(gpuLoad)}%` : "—";
      el.gpuLoadVal.style.color = gpuAvailable ? "var(--text)" : "var(--muted)";
      el.vramLbl.textContent = vramTotal > 0
        ? `Видеопамять: ${fmtGbFromMb(vramUsed)} / ${fmtGbFromMb(vramTotal)} ГБ`
        : "Видеопамять: недоступно";
      el.gpuLoadBarWrap.className = `bar ${gpuAvailable ? loadBarCls(gpuLoad) : ""}`;
      el.gpuLoadBar.style.width = `${gpuAvailable ? gpuLoad : 0}%`;
      el.gpuLoadFoot.textContent = vramTotal > 0
        ? `Свободно ${fmtGbFromMb(Math.max(0, vramTotal - vramUsed))} ГБ`
        : (gpuAvailable ? "Кулер и питание показаны слева" : "Остальные датчики работают");

      // KPI 3: CPU
      const cores = Number(l.cpu_cores) || 0;
      const threads = Number(l.cpu_threads) || 0;
      el.cpuHead.textContent = cores > 0 ? `CPU (${cores} ядер / ${threads} пот.)` : "CPU";
      el.cpuFreqBadge.textContent = l.cpu_freq_ghz ? `${fmtNum(l.cpu_freq_ghz, 2)} ГГц` : "—";
      el.cpuVal.textContent = `${fmtNum(cpuLoad, 1)}%`;
      el.cpuNote.textContent = l.cpu_temp != null && Number.isFinite(Number(l.cpu_temp))
        ? `Температура CPU: ${Math.round(Number(l.cpu_temp))}°C`
        : (l.cpu_temp_note || "Температура CPU: нет датчика");
      el.cpuBarWrap.className = `bar ${loadBarCls(cpuLoad)}`;
      el.cpuBar.style.width = `${cpuLoad}%`;
      el.cpuFoot.textContent = cpuLoad >= 85 ? "Высокая нагрузка на процессор" : (cpuLoad >= 55 ? "Активная работа" : "Спокойный режим");

      // KPI 4: RAM
      el.ramGbBadge.textContent = Number.isFinite(ramTotal) ? `${fmtNum(ramTotal, 0)} ГБ` : "—";
      el.ramVal.textContent = `${fmtNum(ramPct, 1)}%`;
      el.ramLbl.textContent = Number.isFinite(ramUsed) && Number.isFinite(ramTotal)
        ? `Занято: ${fmtNum(ramUsed, 1)} / ${fmtNum(ramTotal, 1)} ГБ`
        : "Данные памяти недоступны";
      el.ramBarWrap.className = `bar ${loadBarCls(ramPct)}`;
      el.ramBar.style.width = `${ramPct}%`;
      el.ramFoot.textContent = Number.isFinite(ramFree) ? `Свободно: ${fmtNum(ramFree, 1)} ГБ` : "—";

      // Charts data
      const temps = gpuAvailable
        ? h.map((x) => x.temp).filter((v) => v != null && Number.isFinite(Number(v)) && Number(v) > 0)
        : [];
      const gpuLoads = gpuAvailable
        ? h.map((x) => x.gpu).filter((v) => v != null && Number.isFinite(Number(v)))
        : [];
      const cpus = h.map((x) => x.cpu).filter((v) => v != null && Number.isFinite(Number(v)));
      const rams = h.map((x) => x.ram).filter((v) => v != null && Number.isFinite(Number(v)));
      const netSeries = appendNetSample(l, h);
      const netDown = netSeries.map((x) => x.down);
      const netUp = netSeries.map((x) => x.up);
      const netMax = Math.max(10, Math.ceil((Math.max(0, ...netDown, ...netUp) * 1.25) / 5) * 5);

      const tempMaxScale = Math.max(95, alertTemp + 10);
      el.chTemp.threshTxt.textContent = `Порог: ${alertTemp}°C${alertsEnabled ? "" : " (сигнал выкл.)"}`;
      el.chTemp.meta.textContent = gpuTemp != null ? `${Math.round(gpuTemp)}°C` : "—";
      el.chTemp.footR.textContent = gpuAvailable ? fmtSeriesStats(temps, "°C", 0) : "—";
      updateSingleChart(el.chTemp, temps, {
        stroke: tMeta.stroke,
        maxVal: tempMaxScale,
        thresholdVal: gpuAvailable ? alertTemp : null,
        emptyText: !gpuAvailable ? "Датчик NVIDIA не найден — график отключён" : (temps.length < 2 ? "Собираем точки температуры…" : ""),
      });

      el.chGpu.meta.textContent = gpuAvailable ? `${Math.round(gpuLoad)}%` : "—";
      el.chGpu.footR.textContent = gpuAvailable ? fmtSeriesStats(gpuLoads, "%", 0) : "—";
      updateSingleChart(el.chGpu, gpuLoads, {
        stroke: "#38bdf8",
        maxVal: 100,
        emptyText: !gpuAvailable ? "Видеокарта NVIDIA не обнаружена" : (gpuLoads.length < 2 ? "Собираем точки загрузки…" : ""),
      });

      el.chCpu.meta.textContent = `${fmtNum(cpuLoad, 1)}%`;
      el.chCpu.footR.textContent = fmtSeriesStats(cpus, "%", 1);
      updateSingleChart(el.chCpu, cpus, { stroke: "#a78bfa", maxVal: 100 });

      el.chRam.meta.textContent = `${fmtNum(ramPct, 1)}%`;
      el.chRam.footR.textContent = fmtSeriesStats(rams, "%", 1);
      updateSingleChart(el.chRam, rams, { stroke: "#2dd4bf", maxVal: 100 });

      const curDown = netDown.length ? netDown[netDown.length - 1] : 0;
      const curUp = netUp.length ? netUp[netUp.length - 1] : 0;
      const peakNet = Math.max(0, ...netDown, ...netUp);
      el.chNet.meta.textContent = `↓ ${fmtMbps(curDown)} · ↑ ${fmtMbps(curUp)}`;
      el.chNet.footR.textContent = `пик ${fmtMbps(peakNet)}`;
      updateDualChart(el.chNet, netDown, netUp, netMax);

      // Disks
      updateDisks(l.disks);

      // Peaks & Alert Indicator
      if (!gpuAvailable) {
        el.alertBadge.className = "pill";
        el.alertBadge.textContent = "Датчик GPU не найден";
      } else if (!alertsEnabled) {
        el.alertBadge.className = "pill";
        el.alertBadge.textContent = `Оповещения выкл. · порог ${alertTemp}°C`;
      } else if (tMeta.level === "hot") {
        el.alertBadge.className = "pill pill-danger";
        el.alertBadge.textContent = `Перегрев! Выше ${alertTemp}°C`;
      } else if (tMeta.level === "warm") {
        el.alertBadge.className = "pill pill-warn";
        el.alertBadge.textContent = `Тёплая · порог ${alertTemp}°C`;
      } else {
        el.alertBadge.className = "pill pill-ok";
        el.alertBadge.textContent = `В норме · порог ${alertTemp}°C`;
      }

      renderPeaksSection(snap);
    } catch (err) {
      if (!isAlive()) return;
      const msg = err && err.message ? err.message : String(err);
      renderStatsError(msg);
      updateLiveStatus(msg);
    } finally {
      statsBusy = false;
    }
  }

  function showProcMessage(message, actionLabel, onAction, isError = false) {
    el.procBody.innerHTML = "";
    const tr = document.createElement("tr");
    tr.dataset.kind = "msg";
    const td = document.createElement("td");
    td.colSpan = 4;
    td.style.padding = "20px 10px";
    td.style.textAlign = "center";

    const msgDiv = document.createElement("div");
    msgDiv.style.fontSize = "12.5px";
    msgDiv.style.color = isError ? "var(--danger)" : "var(--muted)";
    msgDiv.textContent = message;
    td.appendChild(msgDiv);

    if (actionLabel && typeof onAction === "function") {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-sm mon-proc-empty-btn";
      btn.textContent = actionLabel;
      btn.onclick = onAction;
      td.appendChild(btn);
    }
    tr.appendChild(td);
    el.procBody.appendChild(tr);
  }

  function resetFilters() {
    search = "";
    activeFilter = "all";
    el.procSearch.value = "";
    syncClearButton();
    el.procChips.querySelectorAll("[data-filter]").forEach((c) => {
      const on = c.dataset.filter === "all";
      c.classList.toggle("active", on);
      c.setAttribute("aria-pressed", String(on));
    });
    refreshProcs(true);
  }

  function bindKillButton(btn) {
    btn.onclick = async () => {
      if (btn.disabled) return;
      const pid = parseInt(btn.dataset.kill, 10);
      const name = btn.dataset.name || `#${pid}`;
      if (!pendingKill || pendingKill.pid !== pid || Date.now() >= pendingKill.expiresAt) {
        armPendingKill(pid, btn);
        return;
      }
      clearPendingKill(false);
      btn.disabled = true;
      btn.classList.remove("mon-btn-confirm");
      btn.textContent = "Закрываю…";
      try {
        const res = await CC.api("monitor_kill", pid);
        if (!isAlive()) return;
        if (res && res.ok) {
          CC.toast(`Процесс ${name} закрыт`, "ok");
        } else {
          CC.toast((res && res.error) || "Не удалось закрыть процесс", "err");
        }
        await refreshProcs(true);
      } catch (err) {
        CC.toast(`Ошибка: ${err && err.message ? err.message : err}`, "err");
        if (isAlive()) await refreshProcs(true);
      }
    };
  }

  function createProcRow(pid) {
    const tr = document.createElement("tr");
    tr.dataset.pid = String(pid);
    tr.innerHTML = `
      <td>
        <span class="mon-proc-name">
          <b></b>
          <span class="mon-proc-pid"></span>
        </span>
      </td>
      <td class="mon-proc-cell-num" data-cell="ram"></td>
      <td class="mon-proc-cell-num" data-cell="cpu"></td>
      <td class="mon-proc-cell-act">
        <div class="mon-act-group">
          <span class="mon-prot-badge" data-role="prot" style="display:none">${ico("shield")} <span>Защищён</span></span>
          <button type="button" class="btn btn-sm mon-kill-btn" data-kill="${pid}"></button>
        </div>
      </td>
    `;
    const btn = tr.querySelector("[data-kill]");
    bindKillButton(btn);
    return tr;
  }

  function patchProcRow(tr, r) {
    const pid = Number(r.pid);
    const nameStr = String(r.name || "");
    const nameWrap = tr.querySelector(".mon-proc-name");
    const nameB = nameWrap.querySelector("b");
    const pidSpan = nameWrap.querySelector(".mon-proc-pid");
    if (nameB.textContent !== nameStr) nameB.textContent = nameStr;
    const pidLabel = `#${pid}`;
    if (pidSpan.textContent !== pidLabel) pidSpan.textContent = pidLabel;
    nameWrap.title = `${nameStr} (${pidLabel})`;

    const ramText = `${fmtNum(r.ram_mb, 1)} МБ`;
    const ramCell = tr.querySelector('[data-cell="ram"]');
    if (ramCell.textContent !== ramText) ramCell.textContent = ramText;

    const cpuText = `${fmtNum(r.cpu_pct, 1)}%`;
    const cpuCell = tr.querySelector('[data-cell="cpu"]');
    if (cpuCell.textContent !== cpuText) cpuCell.textContent = cpuText;

    const protBadge = tr.querySelector('[data-role="prot"]');
    const btn = tr.querySelector("[data-kill]");
    const isProtected = Boolean(r.protected);
    const isConfirming = !isProtected && Boolean(pendingKill && pendingKill.pid === pid && Date.now() < pendingKill.expiresAt);

    btn.dataset.name = nameStr;
    if (isProtected) {
      const reason = String(r.protect_reason || "Важный системный процесс — защищён от случайного закрытия");
      protBadge.style.display = "inline-flex";
      protBadge.title = reason;
      btn.disabled = true;
      btn.setAttribute("aria-disabled", "true");
      btn.className = "btn btn-sm mon-kill-btn";
      btn.textContent = "Закрыть";
      btn.title = reason;
      if (pendingKill && pendingKill.pid === pid) clearPendingKill(false);
    } else {
      protBadge.style.display = "none";
      if (btn.textContent !== "Закрываю…") {
        btn.disabled = false;
        btn.setAttribute("aria-disabled", "false");
        btn.className = isConfirming ? "btn btn-danger btn-sm mon-kill-btn mon-btn-confirm" : "btn btn-danger btn-sm mon-kill-btn";
        btn.textContent = isConfirming ? "Точно?" : "Закрыть";
        btn.title = isConfirming
          ? "Нажми ещё раз, чтобы закрыть процесс (сбросится через 4 сек)"
          : "Закрыть процесс (нужно нажать дважды)";
      }
    }
  }

  // Reconcile tbody rows in-place by PID — zero scroll jump, zero focus loss
  function reconcileProcs(rows) {
    const prevScroll = el.procWrap.scrollTop;
    const active = document.activeElement;
    const focusedPid = active && el.procBody.contains(active) && active.dataset && active.dataset.kill
      ? active.dataset.kill
      : null;

    if (pendingKill && Date.now() >= pendingKill.expiresAt) {
      clearPendingKill(false);
    }

    // Remove placeholder message rows if any
    el.procBody.querySelectorAll('tr[data-kind="msg"]').forEach((n) => n.remove());

    const existing = new Map();
    el.procBody.querySelectorAll("tr[data-pid]").forEach((tr) => {
      existing.set(tr.dataset.pid, tr);
    });

    const keep = new Set();
    let cursor = el.procBody.firstElementChild;
    for (const r of rows) {
      const pidKey = String(Number(r.pid));
      keep.add(pidKey);
      let tr = existing.get(pidKey);
      if (!tr) {
        tr = createProcRow(Number(r.pid));
      }
      patchProcRow(tr, r);
      if (tr !== cursor) {
        el.procBody.insertBefore(tr, cursor);
      } else {
        cursor = cursor.nextElementSibling;
      }
    }

    for (const [pidKey, tr] of existing.entries()) {
      if (!keep.has(pidKey)) tr.remove();
    }

    el.procWrap.scrollTop = prevScroll;
    if (focusedPid) {
      const nextBtn = el.procBody.querySelector(`[data-kill="${focusedPid}"]`);
      if (nextBtn && !nextBtn.disabled && document.activeElement !== nextBtn) {
        nextBtn.focus({ preventScroll: true });
      }
    }
  }

  async function refreshProcs(force = false) {
    if (!isAlive()) return;
    if (paused && !force) return;
    if (procsBusy && !force) return;
    procsBusy = true;
    const reqId = ++procsReqId;
    const q = search.trim();
    const filterId = activeFilter;
    const fetchSort = sortBy;
    const fetchLimit = filterId !== "all" || q || sortBy === "name" ? 40 : 25;

    try {
      const rawRows = await CC.api("monitor_processes", fetchSort, fetchLimit, q);
      if (!isAlive() || reqId !== procsReqId) return;

      const list = Array.isArray(rawRows) ? rawRows : [];
      const matcher = FILTER_MATCHERS[filterId] || FILTER_MATCHERS.all;
      const rows = list.filter((r) => matcher(r.name));

      if (sortBy === "name") {
        rows.sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "ru", { sensitivity: "base" }));
      } else if (sortBy === "cpu") {
        rows.sort((a, b) => (Number(b.cpu_pct) || 0) - (Number(a.cpu_pct) || 0));
      } else {
        rows.sort((a, b) => (Number(b.ram_mb) || 0) - (Number(a.ram_mb) || 0));
      }

      el.procCount.textContent = `${rows.length} шт.`;

      if (!rows.length) {
        const filterObj = FILTERS.find((f) => f.id === filterId);
        const hasFilters = Boolean(q) || filterId !== "all";
        let emptyText = "Список процессов пуст";
        if (q && filterId !== "all") {
          emptyText = `По запросу «${q}» в разделе «${filterObj ? filterObj.label : filterId}» ничего не найдено`;
        } else if (q) {
          emptyText = `По запросу «${q}» процессов не найдено`;
        } else if (filterId !== "all") {
          emptyText = `В разделе «${filterObj ? filterObj.label : filterId}» сейчас нет активных процессов`;
        }
        showProcMessage(emptyText, hasFilters ? "Сбросить фильтры" : "", hasFilters ? resetFilters : null, false);
        return;
      }

      reconcileProcs(rows);
    } catch (err) {
      if (!isAlive() || reqId !== procsReqId) return;
      el.procCount.textContent = "ошибка";
      const msg = err && err.message ? err.message : String(err);
      showProcMessage(`Не удалось загрузить процессы: ${msg}`, "Повторить", () => refreshProcs(true), true);
    } finally {
      if (reqId === procsReqId) procsBusy = false;
    }
  }

  // Event wiring
  el.retryStatsBtn.onclick = () => refreshStats(true);

  el.pauseBtn.onclick = () => {
    paused = !paused;
    updateLiveStatus("");
    if (!paused) {
      refreshStats(true);
      refreshProcs(true);
    }
  };

  el.procSortGroup.querySelectorAll("[data-sort]").forEach((btn) => {
    btn.onclick = () => {
      const next = btn.dataset.sort;
      sortBy = next === "cpu" || next === "name" ? next : "memory";
      saveSort(sortBy);
      syncSortButtons();
      refreshProcs(true);
    };
  });

  el.procSearch.oninput = (e) => {
    search = e.target.value;
    syncClearButton();
    if (searchDebounce) clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      searchDebounce = null;
      refreshProcs(true);
    }, 140);
  };

  el.procSearch.onkeydown = (e) => {
    if (e.key === "Escape" && search.length > 0) {
      e.stopPropagation();
      search = "";
      el.procSearch.value = "";
      syncClearButton();
      if (searchDebounce) {
        clearTimeout(searchDebounce);
        searchDebounce = null;
      }
      refreshProcs(true);
    }
  };

  el.procClear.onclick = () => {
    search = "";
    el.procSearch.value = "";
    syncClearButton();
    el.procSearch.focus();
    if (searchDebounce) {
      clearTimeout(searchDebounce);
      searchDebounce = null;
    }
    refreshProcs(true);
  };

  el.procChips.querySelectorAll("[data-filter]").forEach((chip) => {
    chip.onclick = () => {
      activeFilter = chip.dataset.filter;
      el.procChips.querySelectorAll("[data-filter]").forEach((c) => {
        const on = c.dataset.filter === activeFilter;
        c.classList.toggle("active", on);
        c.setAttribute("aria-pressed", String(on));
      });
      refreshProcs(true);
    };
  });

  el.peaksModeGroup.querySelectorAll("[data-peaks-mode]").forEach((btn) => {
    btn.onclick = () => {
      peaksMode = btn.dataset.peaksMode === "session" ? "session" : "all";
      syncPeaksModeButtons();
      renderPeaksSection(lastSnap);
    };
  });

  el.resetCancelBtn.onclick = () => clearPendingReset(true);
  el.resetPeaksBtn.onclick = async () => {
    if (!pendingReset || Date.now() >= pendingReset.expiresAt) {
      armPendingReset();
      return;
    }
    clearPendingReset(false);
    setResetBtnState("busy");
    try {
      const res = await CC.api("monitor_reset_peaks");
      if (!isAlive()) return;
      if (res && res.ok === false) {
        CC.toast(res.error || "Не удалось сбросить пики", "err");
        return;
      }
      if (lastSnap && res && res.peaks && typeof res.peaks === "object") {
        lastSnap.peaks = res.peaks;
        if (res.session_peaks && typeof res.session_peaks === "object") {
          lastSnap.session_peaks = res.session_peaks;
        }
        renderPeaksSection(lastSnap);
      }
      CC.toast("Журнал пиков сброшен", "ok");
      await refreshStats(true);
    } catch (err) {
      CC.toast(`Не удалось сбросить пики: ${err && err.message ? err.message : err}`, "err");
    } finally {
      if (isAlive()) setResetBtnState("idle");
    }
  };

  // Initial load — guard against leaving tab mid-await before starting timer!
  await Promise.all([refreshStats(true), refreshProcs(true)]);
  if (!isAlive()) {
    cleanup();
    return;
  }

  let tick = 0;
  intervalId = setInterval(() => {
    if (!isAlive()) {
      cleanup();
      return;
    }
    if (paused) return;
    refreshStats(false);
    tick++;
    if (tick % 2 === 0) refreshProcs(false);
  }, 2000);
  CC.timers.monitor = intervalId;
};
