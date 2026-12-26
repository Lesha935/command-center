// Second Brain Module — Kanban, Daily, Inbox, Notes, Search & Backups
// Pure OLED sharp UI, XSS-safe Markdown, debounced auto-save, undo delete, 1-click triage, Ctrl+S / Escape comfort.
window.CC.modules = window.CC.modules || {};

window.CC.modules.vault = async function (host) {
  const CC = window.CC;

  // Cleanup any previous vault listeners/timers before mounting fresh
  if (typeof window.__ccVaultCleanup === "function") {
    try { window.__ccVaultCleanup(); } catch {}
    window.__ccVaultCleanup = null;
  }

  function ensureStyles() {
    let style = document.getElementById("cc-vault-comfort-css");
    if (!style) {
      style = document.createElement("style");
      style.id = "cc-vault-comfort-css";
      document.head.appendChild(style);
    }
    style.textContent = `
      .v-toolbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
        margin-bottom: 10px;
      }
      .v-toolbar-group {
        display: flex;
        align-items: center;
        gap: 7px;
        flex-wrap: wrap;
      }
      .v-status-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 3px 10px;
        border-radius: 99px;
        font-size: 11px;
        font-weight: 600;
        line-height: 1.3;
        background: var(--pill-bg, #18181f);
        border: 1px solid var(--border);
        color: var(--muted);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .v-status-pill.is-dirty {
        background: var(--warn-bg, rgba(251, 191, 36, 0.12));
        border-color: var(--warn-border, rgba(251, 191, 36, 0.42));
        color: var(--warn-text, #fcd34d);
      }
      .v-status-pill.is-saving {
        background: var(--accent-soft);
        border-color: var(--accent-border, var(--border-strong));
        color: var(--accent);
      }
      .v-status-pill.is-saved {
        background: var(--ok-bg, rgba(52, 211, 153, 0.12));
        border-color: var(--ok-border, rgba(52, 211, 153, 0.36));
        color: var(--ok-text, #6ee7b7);
      }
      .v-status-pill.is-error {
        background: var(--danger-bg, rgba(251, 113, 133, 0.12));
        border-color: var(--danger-border, rgba(251, 113, 133, 0.42));
        color: var(--danger-text, #fda4af);
        cursor: pointer;
      }
      .v-stats-row {
        display: flex;
        align-items: center;
        gap: 7px;
        flex-wrap: wrap;
        margin-bottom: 10px;
        font-variant-numeric: tabular-nums;
      }
      .v-kbd {
        font-family: Consolas, monospace;
        font-size: 10.5px;
        padding: 1px 5px;
        border-radius: 5px;
        background: var(--surface-raised, #101014);
        border: 1px solid var(--border);
        color: var(--muted);
      }
      .v-filter-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
        margin-bottom: 12px;
      }
      .v-chip-row {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }
      .v-chip {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 5px 10px;
        border-radius: 99px;
        border: 1px solid var(--border);
        background: var(--surface-sunken, #050507);
        color: var(--muted);
        font-size: 11.5px;
        font-weight: 600;
        cursor: pointer;
        font-family: inherit;
        font-variant-numeric: tabular-nums;
        transition: background 0.12s, border-color 0.12s, color 0.12s;
      }
      .v-chip:hover {
        color: var(--text);
        border-color: var(--border-strong);
        background: var(--surface-hover, #141419);
      }
      .v-chip.active {
        background: var(--accent-soft);
        border-color: var(--border-strong);
        color: var(--text);
      }
      .v-chip.is-prio.active {
        background: var(--danger-bg, rgba(251, 113, 133, 0.14));
        border-color: var(--danger-border, rgba(251, 113, 133, 0.52));
        color: var(--danger-text, #fda4af);
      }
      .v-chip-cnt {
        font-size: 10px;
        color: var(--muted);
        opacity: 0.9;
      }
      .v-chip.active .v-chip-cnt { color: inherit; }
      .v-search-wrap {
        position: relative;
        display: flex;
        align-items: center;
        min-width: 210px;
      }
      .v-search-wrap .input {
        padding-right: 30px;
      }
      .v-search-clear {
        position: absolute;
        right: 6px;
        width: 20px;
        height: 20px;
        border-radius: 6px;
        border: 1px solid transparent;
        background: transparent;
        color: var(--muted);
        font-size: 13px;
        line-height: 1;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 0;
        font-family: inherit;
      }
      .v-search-clear:hover {
        color: var(--text);
        background: var(--btn-bg-hover, #202028);
        border-color: var(--border);
      }
      .v-search-clear[hidden] { display: none; }
      .v-undo-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
        padding: 9px 12px;
        margin-bottom: 12px;
        border-radius: 11px;
        border: 1px solid var(--warn-border, rgba(251, 191, 36, 0.45));
        background: var(--warn-bg, rgba(251, 191, 36, 0.12));
        color: var(--text);
        font-size: 12.5px;
      }
      .v-undo-bar[hidden] { display: none; }
      .v-add-grid {
        display: grid;
        grid-template-columns: minmax(200px, 1.8fr) minmax(120px, 1fr) minmax(120px, 1fr) minmax(115px, 0.9fr) auto;
        gap: 10px;
        align-items: end;
      }
      .k-card.is-dragging {
        opacity: 0.45;
        border-color: var(--accent);
      }
      .k-card.is-editing {
        cursor: default;
        border-color: var(--border-strong);
        background: var(--card-elevated, #141419);
      }
      .k-card-actions {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        flex-shrink: 0;
      }
      .k-icon-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 24px;
        height: 24px;
        padding: 0 6px;
        border-radius: 7px;
        border: 1px solid var(--border);
        background: var(--surface-sunken, #050507);
        color: var(--muted);
        font-size: 12px;
        font-weight: 700;
        line-height: 1;
        cursor: pointer;
        font-family: inherit;
        transition: background 0.12s, border-color 0.12s, color 0.12s;
      }
      .k-icon-btn:hover:not(:disabled) {
        color: var(--text);
        background: var(--btn-bg-hover, #202028);
        border-color: var(--border-strong);
      }
      .k-icon-btn:disabled {
        opacity: 0.45;
        cursor: default;
      }
      .k-icon-btn.is-del:hover:not(:disabled) {
        color: var(--danger-text, #fda4af);
        border-color: var(--danger-border, rgba(251, 113, 133, 0.52));
        background: var(--danger-bg, rgba(251, 113, 133, 0.12));
      }
      .k-icon-btn.is-confirm,
      .btn.is-confirm {
        color: var(--warn-text, #fef08a);
        border-color: var(--warn-border, rgba(251, 191, 36, 0.72));
        background: var(--warn-bg, rgba(251, 191, 36, 0.18));
      }
      .k-empty {
        padding: 20px 12px;
        border-radius: 10px;
        border: 1px dashed var(--border);
        background: var(--surface-sunken, #050507);
        color: var(--muted);
        font-size: 12px;
        text-align: center;
      }
      .v-empty {
        padding: 26px 16px;
        border-radius: 12px;
        border: 1px dashed var(--border);
        background: var(--surface-sunken, #050507);
        color: var(--muted);
        text-align: center;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
        font-size: 13px;
      }
      .v-empty-ico {
        color: var(--muted);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 22px;
        line-height: 1;
      }
      .v-empty-ico svg { width: 26px; height: 26px; }
      .v-empty-title { color: var(--text); font-weight: 600; font-size: 13.5px; }
      .k-edit-box {
        display: flex;
        flex-direction: column;
        gap: 7px;
      }
      .v-date-nav {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        flex-wrap: wrap;
      }
      .v-view-seg {
        display: inline-flex;
        align-items: center;
        gap: 2px;
        padding: 2px;
        border-radius: 9px;
        border: 1px solid var(--border);
        background: var(--surface-sunken, #050507);
      }
      .v-view-btn {
        border: 1px solid transparent;
        background: transparent;
        color: var(--muted);
        padding: 4px 9px;
        border-radius: 6px;
        font-size: 11.5px;
        font-weight: 600;
        cursor: pointer;
        font-family: inherit;
        transition: background 0.12s, color 0.12s, border-color 0.12s;
      }
      .v-view-btn:hover { color: var(--text); background: var(--card); }
      .v-view-btn.active {
        background: var(--accent-soft);
        border-color: var(--accent-border, var(--border-strong));
        color: var(--text);
      }
      .v-editor-pane {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        gap: 12px;
        align-items: stretch;
      }
      .v-editor-pane.mode-edit { grid-template-columns: minmax(0, 1fr); }
      .v-editor-pane.mode-edit .v-preview-col { display: none; }
      .v-editor-pane.mode-preview { grid-template-columns: minmax(0, 1fr); }
      .v-editor-pane.mode-preview .v-edit-col { display: none; }
      .v-editor {
        font-family: Consolas, "Cascadia Mono", monospace;
        font-size: 13px;
        line-height: 1.58;
        background: var(--surface-sunken, #050507);
        width: 100%;
        resize: vertical;
      }
      .v-notes-split {
        display: grid;
        grid-template-columns: 320px minmax(0, 1fr);
        gap: 14px;
        align-items: start;
      }
      .v-note-row {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 3px;
        width: 100%;
        padding: 9px 11px;
        border-radius: 10px;
        border: 1px solid var(--border);
        background: var(--surface-sunken, #050507);
        color: var(--text);
        text-align: left;
        cursor: pointer;
        font-family: inherit;
        transition: background 0.12s, border-color 0.12s;
      }
      .v-note-row:hover {
        background: var(--card-hover, #121216);
        border-color: var(--border-strong);
      }
      .v-note-row.active {
        background: var(--accent-soft);
        border-color: var(--border-strong);
      }
      .v-note-row-title {
        font-size: 12.5px;
        font-weight: 600;
        width: 100%;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .v-note-row-meta {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
        font-size: 11px;
        color: var(--muted);
      }
      .v-note-row-snippet {
        font-size: 11.5px;
        color: var(--muted);
        line-height: 1.38;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        word-break: break-word;
      }
      mark.v-hl {
        background: var(--warn-bg, rgba(251, 191, 36, 0.24));
        color: var(--warn-text, #fde68a);
        border-radius: 3px;
        padding: 0 2px;
      }
      .v-triage-card {
        padding: 12px;
        border-radius: 12px;
        border: 1px solid var(--border);
        background: var(--surface-sunken, #050507);
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .v-triage-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 10px;
      }
      .v-triage-cats {
        display: flex;
        align-items: center;
        gap: 5px;
        flex-wrap: wrap;
      }
      .v-triage-btn {
        padding: 4px 9px;
        border-radius: 8px;
        border: 1px solid var(--border);
        background: var(--surface-raised, #101014);
        color: var(--text-soft, #d4d4dc);
        font-size: 11.5px;
        font-weight: 600;
        cursor: pointer;
        font-family: inherit;
        transition: background 0.12s, border-color 0.12s, color 0.12s;
      }
      .v-triage-btn:hover:not(:disabled) {
        background: var(--ok-bg, rgba(52, 211, 153, 0.14));
        border-color: var(--ok-border, rgba(52, 211, 153, 0.48));
        color: var(--ok-text, #6ee7b7);
      }
      .v-triage-btn:disabled { opacity: 0.5; cursor: default; }
      .v-tpl-preview {
        margin-top: 9px;
        padding: 8px 11px;
        border-radius: 9px;
        border: 1px solid var(--border);
        background: var(--surface-sunken, #050507);
        font-size: 12px;
        color: var(--muted);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }
      .v-tpl-preview b { color: var(--text); }
      .v-backup-meta {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }
      .md-preview h1 { font-size: 19px; margin: 4px 0 10px; color: var(--accent); line-height: 1.3; }
      .md-preview h2 { font-size: 15.5px; margin: 12px 0 6px; color: var(--text); line-height: 1.35; }
      .md-preview h3 { font-size: 13.5px; margin: 10px 0 4px; color: var(--text); font-weight: 700; line-height: 1.35; }
      .md-preview h4 { font-size: 12.5px; margin: 8px 0 3px; color: var(--muted); font-weight: 700; }
      .md-preview .v-md-p { margin: 2px 0; }
      .md-preview .v-md-spacer { height: 7px; }
      .md-preview .v-md-hr {
        border: none;
        border-top: 1px solid var(--border-strong);
        margin: 12px 0;
      }
      .md-preview .v-md-quote {
        margin: 6px 0;
        padding: 6px 11px;
        border-left: 3px solid var(--accent);
        background: var(--surface-raised, #101014);
        border-radius: 0 8px 8px 0;
        color: var(--text-soft, #d4d4dc);
      }
      .md-preview .v-md-code-block {
        margin: 7px 0;
        padding: 9px 11px;
        border-radius: 9px;
        border: 1px solid var(--border);
        background: var(--panel, #040405);
        font-family: Consolas, monospace;
        font-size: 12px;
        line-height: 1.5;
        overflow-x: auto;
        white-space: pre;
        color: var(--text);
      }
      .md-preview code.v-md-inline-code {
        background: var(--track, #1a1a22);
        border: 1px solid var(--border);
        padding: 1px 5px;
        border-radius: 5px;
        font-family: Consolas, monospace;
        font-size: 12px;
        color: var(--accent-2);
        cursor: pointer;
        transition: border-color 0.12s, background 0.12s;
      }
      .md-preview code.v-md-inline-code:hover {
        border-color: var(--border-strong);
        background: var(--btn-bg-hover, #202028);
      }
      .md-preview .v-md-list {
        display: flex;
        align-items: flex-start;
        gap: 7px;
        padding: 1px 2px;
      }
      .md-preview .v-md-bullet {
        color: var(--accent);
        flex-shrink: 0;
        font-weight: 700;
        min-width: 12px;
      }
      .md-preview .v-md-check {
        display: flex;
        align-items: flex-start;
        gap: 8px;
        padding: 3px 6px;
        margin: 1px -6px;
        border-radius: 7px;
        cursor: pointer;
        user-select: none;
        transition: background 0.12s;
      }
      .md-preview .v-md-check:hover { background: var(--surface-hover, #141419); }
      .md-preview .v-md-check-box {
        width: 15px;
        height: 15px;
        border-radius: 4px;
        border: 1.5px solid var(--border-strong);
        background: var(--surface-sunken, #050507);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 10px;
        font-weight: 800;
        line-height: 1;
        margin-top: 3px;
        flex-shrink: 0;
        color: var(--accent-ink, #050507);
      }
      .md-preview .v-md-check.is-done .v-md-check-box {
        background: var(--ok);
        border-color: var(--ok);
      }
      .md-preview .v-md-check.is-done .v-md-check-text {
        color: var(--muted);
        text-decoration: line-through;
      }
      .md-preview em { font-style: italic; color: var(--text-soft, #e4e4ec); }
      .md-preview b { font-weight: 700; color: var(--text); }
      .md-preview s { color: var(--muted); }
      @media (max-width: 1320px) {
        .v-notes-split { grid-template-columns: 260px minmax(0, 1fr); }
      }
      @media (max-width: 1280px) {
        .v-notes-split .v-editor-pane { grid-template-columns: minmax(0, 1fr); }
      }
      @media (max-width: 1120px) {
        .v-add-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      }
      @media (max-width: 960px) {
        .v-notes-split { grid-template-columns: minmax(0, 1fr); }
        .v-editor-pane { grid-template-columns: minmax(0, 1fr); }
      }
      @media (max-width: 720px) {
        .v-add-grid { grid-template-columns: minmax(0, 1fr); }
      }
    `;
  }

  function ico(name, extraCls = "cc-ico-inline") {
    try {
      if (window.CC_ICONS && typeof window.CC_ICONS.svg === "function") {
        return window.CC_ICONS.svg(name, extraCls);
      }
    } catch {}
    return "";
  }

  function safeColor(val) {
    const s = String(val || "").trim();
    return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : "#a78bfa";
  }

  function normalizeOverview(raw) {
    const r = raw && typeof raw === "object" ? raw : {};
    const kb = r.kanban && typeof r.kanban === "object" ? r.kanban : {};
    const cols = Array.isArray(kb.columns) && kb.columns.length ? kb.columns : [
      { id: "ideas", title: "Идеи", color: "#a78bfa" },
      { id: "doing", title: "Делаю", color: "#38d2ff" },
      { id: "done", title: "Готово", color: "#34d399" },
    ];
    const cards = Array.isArray(kb.cards) ? kb.cards : [];
    const inbox = Array.isArray(r.inbox) ? r.inbox : [];
    const notes = Array.isArray(r.notes) ? r.notes : [];
    const templates = Array.isArray(r.templates) ? r.templates : [];
    const backups = Array.isArray(r.backups) ? r.backups : [];
    const categories = Array.isArray(r.categories) && r.categories.length
      ? r.categories
      : ["Учёба", "Проекты", "Игры", "Футбол", "Страйкбол", "Семья", "Разное"];
    const counts = r.counts && typeof r.counts === "object" ? r.counts : {};
    return {
      vault_dir: String(r.vault_dir || ""),
      categories,
      inbox,
      notes,
      daily_dates: Array.isArray(r.daily_dates) ? r.daily_dates : [],
      templates,
      backups,
      kanban: { columns: cols, cards },
      counts: {
        inbox: Number.isFinite(counts.inbox) ? counts.inbox : inbox.length,
        notes: Number.isFinite(counts.notes) ? counts.notes : notes.length,
        daily: Number.isFinite(counts.daily) ? counts.daily : 0,
        kanban: Number.isFinite(counts.kanban) ? counts.kanban : cards.length,
        backups: Number.isFinite(counts.backups) ? counts.backups : backups.length,
      },
    };
  }

  function todayIso() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function shiftDate(iso, deltaDays) {
    const parts = String(iso || todayIso()).split("-").map(Number);
    const d = parts.length === 3 && parts.every(Number.isFinite)
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date();
    d.setDate(d.getDate() + deltaDays);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function formatDisplayDate(iso) {
    const parts = String(iso || "").split("-").map(Number);
    if (parts.length !== 3 || !parts.every(Number.isFinite)) return String(iso || "");
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    return d.toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "long" });
  }

  function plural(n, one, few, many) {
    const abs = Math.abs(Number(n) || 0) % 100;
    const mod10 = abs % 10;
    if (abs > 10 && abs < 20) return many;
    if (mod10 > 1 && mod10 < 5) return few;
    if (mod10 === 1) return one;
    return many;
  }

  function folderBadgeForRel(relPath, fallbackCat) {
    const p = String(relPath || "");
    if (p.startsWith("inbox/")) return "Входящие";
    if (p.startsWith("daily/")) return "Ежедневник";
    if (p.startsWith("templates/")) return "Шаблон";
    return fallbackCat || "Заметка";
  }

  function canEditCard() {
    return Boolean(
      window.pywebview &&
      window.pywebview.api &&
      typeof window.pywebview.api.vault_edit_card === "function"
    );
  }

  function isSaveShortcut(e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return false;
    const k = String(e.key || "").toLowerCase();
    return e.code === "KeyS" || k === "s" || k === "ы";
  }

  function isCtrlEnter(e) {
    return (e.ctrlKey || e.metaKey) && (e.key === "Enter" || e.code === "Enter");
  }

  function highlightMatch(text, query) {
    const src = String(text || "");
    const q = String(query || "").trim();
    if (!q) return CC.esc(src);
    const lowerSrc = src.toLowerCase();
    const lowerQ = q.toLowerCase();
    if (lowerSrc.length !== src.length || !lowerQ) return CC.esc(src);
    const out = [];
    let pos = 0;
    let hits = 0;
    while (pos < src.length && hits < 8) {
      const idx = lowerSrc.indexOf(lowerQ, pos);
      if (idx === -1) break;
      if (idx > pos) out.push(CC.esc(src.slice(pos, idx)));
      out.push(`<mark class="v-hl">${CC.esc(src.slice(idx, idx + q.length))}</mark>`);
      pos = idx + q.length;
      hits++;
    }
    if (pos < src.length) out.push(CC.esc(src.slice(pos)));
    return out.join("");
  }

  // Strictly receives already-CC.esc()-escaped text!
  function renderInlineMd(escapedText) {
    const codeTokens = [];
    const safeSrc = String(escapedText || "").replace(/\u0000/g, "");
    let s = safeSrc.replace(/`([^`\n]+)`/g, (_, code) => {
      const idx = codeTokens.length;
      codeTokens.push(code);
      return `\u0000CODE${idx}\u0000`;
    });
    s = s.replace(/\*\*\*([^*\n]+?)\*\*\*/g, "<b><em>$1</em></b>");
    s = s.replace(/\*\*([^*\n]+?)\*\*/g, "<b>$1</b>");
    s = s.replace(/__([^_\n]+?)__/g, "<b>$1</b>");
    s = s.replace(/~~([^~\n]+?)~~/g, "<s>$1</s>");
    s = s.replace(/\*([^\s*](?:[^*\n]*?[^\s*])?)\*/g, "<em>$1</em>");
    s = s.replace(/(^|[\s(>.,;:!?])_([^\s_](?:[^_\n]*?[^\s_])?)_(?=$|[\s)<.,;:!?])/g, "$1<em>$2</em>");
    s = s.replace(/\u0000CODE(\d+)\u0000/g, (_, idx) => {
      const code = codeTokens[Number(idx)] ?? "";
      return `<code class="v-md-inline-code" data-copy-code="1" title="Нажми, чтобы скопировать">${code}</code>`;
    });
    return s;
  }

  function renderMd(md) {
    const lines = String(md || "").replace(/\r\n/g, "\n").split("\n");
    const out = [];
    let inFence = false;
    let fenceLines = [];

    const flushFence = () => {
      out.push(`<pre class="v-md-code-block">${CC.esc(fenceLines.join("\n"))}</pre>`);
      fenceLines = [];
    };

    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i];
      const trimmed = raw.trim();

      if (/^```/.test(trimmed)) {
        if (inFence) {
          flushFence();
          inFence = false;
        } else {
          inFence = true;
          fenceLines = [];
        }
        continue;
      }

      if (inFence) {
        fenceLines.push(raw);
        continue;
      }

      if (!trimmed) {
        out.push(`<div class="v-md-spacer"></div>`);
        continue;
      }

      if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) {
        out.push(`<hr class="v-md-hr" />`);
        continue;
      }

      const hMatch = raw.match(/^(#{1,4})\s+(.+)$/);
      if (hMatch) {
        const lvl = hMatch[1].length;
        out.push(`<h${lvl}>${renderInlineMd(CC.esc(hMatch[2]))}</h${lvl}>`);
        continue;
      }

      const quoteMatch = raw.match(/^\s*>\s?(.*)$/);
      if (quoteMatch) {
        out.push(`<blockquote class="v-md-quote">${renderInlineMd(CC.esc(quoteMatch[1]))}</blockquote>`);
        continue;
      }

      const chkMatch = raw.match(/^(\s*)[-*]\s+\[([ xX])\]\s?(.*)$/);
      if (chkMatch) {
        const done = chkMatch[2].toLowerCase() === "x";
        const body = renderInlineMd(CC.esc(chkMatch[3]));
        const indent = Math.min(36, chkMatch[1].length * 8);
        out.push(
          `<div class="v-md-check ${done ? "is-done" : ""}" role="checkbox" aria-checked="${done}" tabindex="0" data-md-line="${i}" style="${indent ? `margin-left:${indent - 6}px` : ""}" title="Нажми, чтобы переключить">` +
            `<span class="v-md-check-box">${done ? "✓" : ""}</span>` +
            `<span class="v-md-check-text">${body || "&nbsp;"}</span>` +
          `</div>`
        );
        continue;
      }

      const ulMatch = raw.match(/^(\s*)[-*]\s+(.*)$/);
      if (ulMatch) {
        const indent = Math.min(36, ulMatch[1].length * 8);
        out.push(
          `<div class="v-md-list" style="${indent ? `padding-left:${indent + 2}px` : ""}">` +
            `<span class="v-md-bullet">•</span>` +
            `<span>${renderInlineMd(CC.esc(ulMatch[2]))}</span>` +
          `</div>`
        );
        continue;
      }

      const olMatch = raw.match(/^(\s*)(\d+)\.\s+(.*)$/);
      if (olMatch) {
        const indent = Math.min(36, olMatch[1].length * 8);
        out.push(
          `<div class="v-md-list" style="${indent ? `padding-left:${indent + 2}px` : ""}">` +
            `<span class="v-md-bullet">${CC.esc(olMatch[2])}.</span>` +
            `<span>${renderInlineMd(CC.esc(olMatch[3]))}</span>` +
          `</div>`
        );
        continue;
      }

      out.push(`<div class="v-md-p">${renderInlineMd(CC.esc(raw))}</div>`);
    }

    if (inFence) flushFence();
    if (!out.length) {
      return `<div class="card-muted" style="padding:8px 0">Пока пусто — начни писать, и здесь появится предпросмотр.</div>`;
    }
    return out.join("");
  }

  function toggleCheckboxLine(text, lineIndex) {
    const src = String(text || "");
    const eol = src.includes("\r\n") ? "\r\n" : "\n";
    const lines = src.split(/\r?\n/);
    if (lineIndex < 0 || lineIndex >= lines.length) return src;
    const line = lines[lineIndex];
    const m = line.match(/^(\s*[-*]\s+)\[([ xX])\](.*)$/);
    if (!m) return src;
    const nextMark = m[2].toLowerCase() === "x" ? " " : "x";
    lines[lineIndex] = `${m[1]}[${nextMark}]${m[3]}`;
    return lines.join(eol);
  }

  function countMdStats(md) {
    const text = String(md || "");
    const chars = text.length;
    const lines = text.split(/\r?\n/);
    let inFence = false;
    let tasksTotal = 0;
    let tasksDone = 0;
    let words = 0;

    for (const raw of lines) {
      const trimmed = raw.trim();
      if (/^```/.test(trimmed)) {
        inFence = !inFence;
        continue;
      }
      if (inFence || !trimmed || /^(?:---+|\*\*\*+|___+)$/.test(trimmed)) continue;

      const chk = raw.match(/^\s*[-*]\s+\[([ xX])\]\s?(.*)$/);
      if (chk) {
        tasksTotal++;
        if (chk[1].toLowerCase() === "x") tasksDone++;
        const rest = chk[2].trim();
        if (rest) words += rest.split(/\s+/).filter((w) => /[A-Za-zА-Яа-яЁё0-9]/.test(w)).length;
        continue;
      }

      const cleaned = trimmed
        .replace(/^#{1,6}\s+/, "")
        .replace(/^>\s*/, "")
        .replace(/^[-*]\s+/, "")
        .replace(/^\d+\.\s+/, "")
        .replace(/[`*_~]/g, " ");
      if (cleaned) {
        words += cleaned.split(/\s+/).filter((w) => /[A-Za-zА-Яа-яЁё0-9]/.test(w)).length;
      }
    }
    return { tasksTotal, tasksDone, words, chars };
  }

  function formatTaskCounter(stats) {
    if (stats.tasksTotal === 0) return "0 задач";
    return `${stats.tasksDone}/${stats.tasksTotal} ${plural(stats.tasksTotal, "задача выполнена", "задачи выполнено", "задач выполнено")}`;
  }

  function formatWordCounter(stats) {
    return `${stats.words} ${plural(stats.words, "слово", "слова", "слов")}`;
  }

  function formatCharCounter(stats) {
    return `${stats.chars} ${plural(stats.chars, "символ", "символа", "символов")}`;
  }

  function bindPreviewInteractions(previewEl, textareaEl, onCheckboxToggled) {
    if (!previewEl) return;
    previewEl.onclick = async (e) => {
      const codeEl = e.target.closest("[data-copy-code]");
      if (codeEl && previewEl.contains(codeEl)) {
        e.stopPropagation();
        const txt = codeEl.textContent || "";
        if (!txt) return;
        try {
          await CC.api("copy_text", txt);
          CC.toast(`Скопировано: ${txt.length > 36 ? txt.slice(0, 36) + "…" : txt}`, "ok");
        } catch {
          try {
            await navigator.clipboard.writeText(txt);
            CC.toast("Скопировано ✓", "ok");
          } catch {}
        }
        return;
      }

      const chkEl = e.target.closest("[data-md-line]");
      if (chkEl && previewEl.contains(chkEl) && textareaEl) {
        const idx = Number(chkEl.dataset.mdLine);
        const nextVal = toggleCheckboxLine(textareaEl.value, idx);
        if (nextVal !== textareaEl.value) {
          const prevScroll = previewEl.scrollTop;
          textareaEl.value = nextVal;
          onCheckboxToggled();
          previewEl.scrollTop = prevScroll;
        }
      }
    };
    previewEl.onkeydown = (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const chkEl = e.target.closest("[data-md-line]");
      if (!chkEl || !textareaEl) return;
      e.preventDefault();
      chkEl.click();
    };
  }

  function setStatusPill(pillEl, state, errorText) {
    if (!pillEl) return;
    pillEl.className = "v-status-pill";
    if (state === "dirty") {
      pillEl.classList.add("is-dirty");
      pillEl.textContent = "• Не сохранено";
      pillEl.title = "Автосохранение запустится через мгновение (Ctrl+S — сразу)";
    } else if (state === "saving") {
      pillEl.classList.add("is-saving");
      pillEl.textContent = "Сохранение…";
      pillEl.title = "Сохраняем файл на диск";
    } else if (state === "error") {
      pillEl.classList.add("is-error");
      pillEl.textContent = "Ошибка сохранения · Повторить";
      pillEl.title = errorText || "Нажми, чтобы попробовать сохранить снова";
    } else {
      pillEl.classList.add("is-saved");
      pillEl.textContent = "Сохранено ✓";
      pillEl.title = "Все изменения записаны в файл";
    }
  }

  function loadViewMode() {
    try {
      const v = localStorage.getItem("cc_vault_view_mode");
      if (v === "split" || v === "edit" || v === "preview") return v;
    } catch {}
    return "split";
  }

  function saveViewMode(mode) {
    try { localStorage.setItem("cc_vault_view_mode", mode); } catch {}
  }

  ensureStyles();

  let tab = "kanban";
  let overview = null;
  let dailyDate = todayIso();
  let activeNote = null;
  let viewMode = loadViewMode();
  let renderSeq = 0;
  let searchSeq = 0;
  let destroyed = false;

  // Kanban comfort state
  let kanbanCat = "all";
  let kanbanPrio = "all";
  let kanbanSearch = "";
  let editingCardId = null;
  let undoCard = null;
  let undoTimer = null;

  // Notes search state
  let notesSearch = "";
  let notesFiltered = null;
  let searchDebounceTimer = null;

  // 2-click delete confirmation state
  let confirmKey = null;
  let confirmTimer = null;

  // Active auto-saving editor controller (handles both Daily and Notes cleanly)
  let editorCtrl = null;
  let dragCleanupFn = null;

  function clearConfirm() {
    confirmKey = null;
    if (confirmTimer) {
      clearTimeout(confirmTimer);
      confirmTimer = null;
    }
  }

  function armConfirm(key, onReset) {
    clearConfirm();
    confirmKey = key;
    confirmTimer = setTimeout(() => {
      if (confirmKey === key) {
        confirmKey = null;
        if (typeof onReset === "function") onReset();
      }
    }, 3500);
  }

  function clearUndoTimer() {
    if (undoTimer) {
      clearTimeout(undoTimer);
      undoTimer = null;
    }
  }

  function setUndoCard(card) {
    clearUndoTimer();
    undoCard = card ? {
      title: String(card.title || "Без названия"),
      column: String(card.column || "ideas"),
      tag: String(card.tag || "Разное"),
      priority: String(card.priority || "normal"),
      note: String(card.note || ""),
    } : null;
    if (undoCard) {
      undoTimer = setTimeout(() => {
        undoCard = null;
        const bar = document.getElementById("kUndoBar");
        if (bar) bar.hidden = true;
      }, 7500);
    }
  }

  function resetAllConfirmButtons() {
    host.querySelectorAll(".k-icon-btn.is-confirm, .btn.is-confirm").forEach((b) => {
      b.classList.remove("is-confirm");
      if (b.dataset.origText) b.textContent = b.dataset.origText;
      if (b.dataset.origTitle) b.title = b.dataset.origTitle;
    });
  }

  // Creates a reliable debounced auto-save controller bound to one file rel_path
  function createAutoSaveEditor(opts) {
    const {
      relPath,
      textarea,
      preview,
      statusPill,
      taskPill,
      wordPill,
      charPill,
      saveBtn,
      saveLabel,
      onSaved,
    } = opts;

    let savedContent = textarea.value;
    let debounceTimer = null;
    let inFlight = null;
    let disposed = false;
    let lastError = "";

    const updateStatsAndPreview = () => {
      if (!textarea || !preview) return;
      const val = textarea.value;
      const prevScroll = preview.scrollTop;
      preview.innerHTML = renderMd(val);
      preview.scrollTop = prevScroll;

      const stats = countMdStats(val);
      if (taskPill) {
        taskPill.textContent = formatTaskCounter(stats);
        taskPill.className = "pill";
        if (stats.tasksTotal > 0 && stats.tasksDone === stats.tasksTotal) taskPill.classList.add("pill-ok");
        else if (stats.tasksDone > 0) taskPill.classList.add("pill-accent");
      }
      if (wordPill) wordPill.textContent = formatWordCounter(stats);
      if (charPill) charPill.textContent = formatCharCounter(stats);
    };

    const syncButtons = (isDirty, isSaving) => {
      if (saveBtn) {
        saveBtn.disabled = Boolean(isSaving);
        saveBtn.classList.toggle("btn-primary", isDirty);
        saveBtn.textContent = isSaving ? "Сохранение…" : (isDirty ? `${saveLabel} *` : saveLabel);
      }
    };

    const clearTimer = () => {
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
    };

    const commit = async (manual = false) => {
      clearTimer();
      const targetVal = textarea.value;
      if (targetVal === savedContent) {
        if (!disposed) {
          setStatusPill(statusPill, "saved");
          syncButtons(false, false);
        }
        if (manual) CC.toast("Уже сохранено ✓", "info");
        return true;
      }
      if (inFlight) {
        await inFlight;
        if (textarea.value === savedContent) return true;
      }

      if (!disposed) {
        setStatusPill(statusPill, "saving");
        syncButtons(true, true);
      }

      const run = (async () => {
        try {
          const r = await CC.api("vault_save_note", relPath, targetVal);
          if (r && r.ok === false) {
            lastError = r.error || "Не удалось сохранить файл";
            if (!disposed) {
              setStatusPill(statusPill, "error", lastError);
              syncButtons(true, false);
            }
            CC.toast(lastError, "err");
            return false;
          }
          savedContent = targetVal;
          lastError = "";
          if (typeof onSaved === "function") {
            try { onSaved(relPath, targetVal); } catch {}
          }
          const stillDirty = textarea.value !== savedContent;
          if (!disposed) {
            setStatusPill(statusPill, stillDirty ? "dirty" : "saved");
            syncButtons(stillDirty, false);
          }
          if (manual) CC.toast("Сохранено ✓", "ok");
          if (stillDirty && !disposed) {
            schedule(700);
          }
          return true;
        } catch (err) {
          lastError = err && err.message ? err.message : String(err);
          if (!disposed) {
            setStatusPill(statusPill, "error", lastError);
            syncButtons(true, false);
          }
          CC.toast(`Ошибка сохранения: ${lastError}`, "err");
          return false;
        } finally {
          inFlight = null;
        }
      })();

      inFlight = run;
      return await run;
    };

    const schedule = (delayMs = 850) => {
      clearTimer();
      debounceTimer = setTimeout(() => {
        commit(false);
      }, delayMs);
    };

    const onInput = (delayMs = 850) => {
      updateStatsAndPreview();
      const isDirty = textarea.value !== savedContent;
      if (isDirty) {
        setStatusPill(statusPill, "dirty");
        syncButtons(true, Boolean(inFlight));
        schedule(delayMs);
      } else {
        clearTimer();
        setStatusPill(statusPill, inFlight ? "saving" : "saved");
        syncButtons(false, Boolean(inFlight));
      }
    };

    // Initial paint
    updateStatsAndPreview();
    setStatusPill(statusPill, "saved");
    syncButtons(false, false);

    textarea.oninput = () => onInput(850);
    textarea.onkeydown = (e) => {
      if (isSaveShortcut(e)) {
        e.preventDefault();
        e.stopPropagation();
        commit(true);
      }
    };
    bindPreviewInteractions(preview, textarea, () => onInput(280));
    if (saveBtn) saveBtn.onclick = () => commit(true);
    if (statusPill) {
      statusPill.onclick = () => {
        if (textarea.value !== savedContent || lastError) commit(true);
      };
    }

    return {
      relPath,
      saveNow: (manual = false) => commit(manual),
      flush: async () => {
        clearTimer();
        if (inFlight) await inFlight;
        if (textarea.value !== savedContent) return await commit(false);
        return true;
      },
      flushFireAndForget: () => {
        clearTimer();
        if (textarea.value !== savedContent) {
          commit(false);
        }
      },
      dispose: () => {
        disposed = true;
        clearTimer();
      },
    };
  }

  async function flushActiveEditor() {
    if (!editorCtrl) return true;
    const ctrl = editorCtrl;
    return await ctrl.flush();
  }

  function detachEditor() {
    if (editorCtrl) {
      editorCtrl.dispose();
      editorCtrl = null;
    }
  }

  function syncTabCounts() {
    if (!overview) return;
    const kTab = host.querySelector('.tab-btn[data-tab="kanban"]');
    const iTab = host.querySelector('.tab-btn[data-tab="inbox"]');
    const nTab = host.querySelector('.tab-btn[data-tab="notes"]');
    const bTab = host.querySelector('.tab-btn[data-tab="backup"]');
    if (kTab) kTab.textContent = `Канбан (${overview.counts.kanban})`;
    if (iTab) iTab.textContent = `Входящие (${overview.counts.inbox})`;
    if (nTab) nTab.textContent = `Заметки и шаблоны (${overview.counts.notes})`;
    if (bTab) bTab.textContent = `Бэкапы (${overview.counts.backups})`;
  }

  function bindViewModeToggle(container, paneEl, initialMode) {
    const apply = (mode) => {
      viewMode = mode;
      saveViewMode(mode);
      paneEl.classList.remove("mode-edit", "mode-preview");
      if (mode === "edit") paneEl.classList.add("mode-edit");
      else if (mode === "preview") paneEl.classList.add("mode-preview");
      container.querySelectorAll("[data-vmode]").forEach((b) => {
        b.classList.toggle("active", b.dataset.vmode === mode);
        b.setAttribute("aria-pressed", String(b.dataset.vmode === mode));
      });
    };
    apply(initialMode);
    container.querySelectorAll("[data-vmode]").forEach((b) => {
      b.onclick = () => apply(b.dataset.vmode);
    });
  }

  function renderViewToggleHtml() {
    return `
      <div class="v-view-seg" role="group" aria-label="Режим просмотра">
        <button type="button" class="v-view-btn" data-vmode="edit" title="Только текст">Текст</button>
        <button type="button" class="v-view-btn" data-vmode="split" title="Текст и предпросмотр рядом">Рядом</button>
        <button type="button" class="v-view-btn" data-vmode="preview" title="Только предпросмотр">Просмотр</button>
      </div>
    `;
  }

  const onKeyDown = (e) => {
    if (destroyed || CC.page !== "vault" || !host.isConnected) {
      cleanup();
      return;
    }
    if (e.defaultPrevented) return;
    // Never steal keys from Ctrl+K command palette or confirm overlay
    if (document.querySelector(".cc-pal-overlay.open, .cc-cfm-overlay.open")) return;

    if (isSaveShortcut(e) && editorCtrl) {
      e.preventDefault();
      editorCtrl.saveNow(true);
      return;
    }
    if (e.key === "Escape") {
      let handled = false;
      if (editingCardId) {
        editingCardId = null;
        if (typeof window.__ccVaultCancelEdit === "function") {
          window.__ccVaultCancelEdit();
        }
        handled = true;
      }
      if (confirmKey) {
        clearConfirm();
        resetAllConfirmButtons();
        handled = true;
      }
      if (handled) e.preventDefault();
    }
  };

  // Save dirty note seamlessly if user clicks away to another sidebar tab / quick link
  const onCaptureNavClick = (e) => {
    if (destroyed || !host.isConnected) return;
    const navTrigger = e.target && e.target.closest ? e.target.closest(".nav-btn[data-page], [data-go]") : null;
    if (!navTrigger) return;
    const targetPage = navTrigger.dataset.page || navTrigger.dataset.go || "";
    if (targetPage && targetPage !== "vault" && editorCtrl) {
      editorCtrl.flushFireAndForget();
    }
  };

  const onBeforeUnload = () => {
    if (editorCtrl) editorCtrl.flushFireAndForget();
  };

  const onVisibilityChange = () => {
    if (document.hidden && editorCtrl) editorCtrl.flushFireAndForget();
  };

  function cleanup() {
    if (destroyed) return;
    if (editorCtrl) editorCtrl.flushFireAndForget();
    destroyed = true;
    detachEditor();
    clearConfirm();
    clearUndoTimer();
    if (searchDebounceTimer) {
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = null;
    }
    if (typeof dragCleanupFn === "function") {
      try { dragCleanupFn(); } catch {}
      dragCleanupFn = null;
    }
    window.__ccVaultCancelEdit = null;
    document.removeEventListener("keydown", onKeyDown);
    document.removeEventListener("click", onCaptureNavClick, true);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    window.removeEventListener("beforeunload", onBeforeUnload);
    window.__ccVaultCleanup = null;
  }

  window.__ccVaultCleanup = cleanup;
  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("click", onCaptureNavClick, true);
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("beforeunload", onBeforeUnload);

  async function refreshOverview() {
    const raw = await CC.api("vault_overview");
    overview = normalizeOverview(raw);
    return overview;
  }

  async function renderLoadError(msg) {
    host.innerHTML = `
      <div class="page-head">
        <div>
          <div class="page-title">Второй мозг</div>
          <div class="page-sub">Канбан, ежедневник, входящие, заметки и резервные копии</div>
        </div>
      </div>
      <div class="card">
        <div class="v-empty">
          <div class="v-empty-ico">${ico("warn", "cc-ico-warn")}</div>
          <div class="v-empty-title">Не удалось открыть базу заметок</div>
          <div>${CC.esc(msg || "Попробуй обновить раздел")}</div>
          <button type="button" class="btn btn-primary btn-sm" id="vRetryLoad">Повторить</button>
        </div>
      </div>
    `;
    const btn = document.getElementById("vRetryLoad");
    if (btn) {
      btn.onclick = async () => {
        try {
          await refreshOverview();
          await render();
        } catch (err) {
          renderLoadError(err && err.message ? err.message : String(err));
        }
      };
    }
  }

  async function switchTab(nextTab) {
    if (tab === nextTab) return;
    await flushActiveEditor();
    detachEditor();
    tab = nextTab;
    editingCardId = null;
    await render();
  }

  async function render() {
    if (destroyed || !host.isConnected) return;
    const mySeq = ++renderSeq;
    window.__ccVaultCancelEdit = null;
    if (typeof dragCleanupFn === "function") {
      try { dragCleanupFn(); } catch {}
      dragCleanupFn = null;
    }
    detachEditor();
    clearConfirm();

    if (!overview) {
      try {
        await refreshOverview();
      } catch (err) {
        if (mySeq === renderSeq && !destroyed) {
          await renderLoadError(err && err.message ? err.message : String(err));
        }
        return;
      }
    }
    if (mySeq !== renderSeq || destroyed) return;

    host.innerHTML = `
      <div class="page-head">
        <div>
          <div class="page-title">Второй мозг</div>
          <div class="page-sub">Канбан, ежедневник, входящие и резервные копии в обычных <code>.md</code>-файлах</div>
        </div>
        <div class="row">
          <button type="button" class="btn btn-sm" id="vOpenDir">${ico("folder")} Открыть папку базы</button>
          <button type="button" class="btn btn-ok btn-sm" id="vBackupBtn">${ico("save")} Бэкап ZIP</button>
        </div>
      </div>

      <div class="tabs" style="margin-bottom:14px">
        <button type="button" class="tab-btn ${tab === "kanban" ? "active" : ""}" data-tab="kanban">Канбан (${overview.counts.kanban})</button>
        <button type="button" class="tab-btn ${tab === "daily" ? "active" : ""}" data-tab="daily">Сегодня</button>
        <button type="button" class="tab-btn ${tab === "inbox" ? "active" : ""}" data-tab="inbox">Входящие (${overview.counts.inbox})</button>
        <button type="button" class="tab-btn ${tab === "notes" ? "active" : ""}" data-tab="notes">Заметки и шаблоны (${overview.counts.notes})</button>
        <button type="button" class="tab-btn ${tab === "backup" ? "active" : ""}" data-tab="backup">Бэкапы (${overview.counts.backups})</button>
      </div>

      <div id="vBody"></div>
    `;

    host.querySelectorAll(".tab-btn").forEach((b) => {
      b.onclick = () => switchTab(b.dataset.tab);
    });
    document.getElementById("vOpenDir").onclick = async () => {
      try {
        const r = await CC.api("open_folder", "vault");
        if (r && r.ok === false) CC.toast(r.error || "Не удалось открыть папку базы", "err");
      } catch (err) {
        CC.toast(`Ошибка: ${err.message || err}`, "err");
      }
    };
    const topBackupBtn = document.getElementById("vBackupBtn");
    topBackupBtn.onclick = async () => {
      if (topBackupBtn.disabled) return;
      topBackupBtn.disabled = true;
      const origHtml = topBackupBtn.innerHTML;
      topBackupBtn.textContent = "Создаю…";
      try {
        const r = await CC.api("vault_backup", false);
        if (r && r.ok) {
          CC.toast(`Бэкап создан: ${r.name} (${r.size_kb} КБ) ✓`, "ok");
          await refreshOverview();
          syncTabCounts();
          if (tab === "backup") await render();
        } else {
          CC.toast((r && r.error) || "Не удалось создать бэкап", "err");
        }
      } catch (err) {
        CC.toast(`Ошибка: ${err.message || err}`, "err");
      } finally {
        topBackupBtn.disabled = false;
        topBackupBtn.innerHTML = origHtml;
      }
    };

    const body = document.getElementById("vBody");

    if (tab === "kanban") {
      const prioColors = { high: "pill-danger", normal: "pill-accent", low: "" };
      const prioNames = { high: "Важно", normal: "Обычно", low: "Не срочно" };
      const editEnabled = canEditCard();
      const cols = overview.kanban.columns;

      body.innerHTML = `
        <div class="card" style="margin-bottom:12px">
          <div class="v-add-grid">
            <div>
              <label class="field-label">Новая карточка <span class="v-kbd">Enter</span></label>
              <input class="input" id="kTitle" placeholder="Что нужно сделать?" />
            </div>
            <div>
              <label class="field-label">Колонка</label>
              <select class="select" id="kCol">${cols.map((col) => `<option value="${CC.esc(col.id)}">${CC.esc(col.title)}</option>`).join("")}</select>
            </div>
            <div>
              <label class="field-label">Категория</label>
              <select class="select" id="kTag">${overview.categories.map((c) => `<option>${CC.esc(c)}</option>`).join("")}</select>
            </div>
            <div>
              <label class="field-label">Приоритет</label>
              <select class="select" id="kPrio">
                <option value="high">Важно</option>
                <option value="normal" selected>Обычно</option>
                <option value="low">Не срочно</option>
              </select>
            </div>
            <button type="button" class="btn btn-primary" id="kAddBtn">+ Добавить</button>
          </div>
        </div>

        <div class="v-undo-bar" id="kUndoBar" ${undoCard ? "" : "hidden"}>
          <span id="kUndoText">${undoCard ? `Карточка «${CC.esc(undoCard.title)}» удалена` : ""}</span>
          <div class="row" style="gap:6px">
            <button type="button" class="btn btn-sm btn-ok" id="kUndoBtn">Вернуть</button>
            <button type="button" class="k-icon-btn" id="kUndoClose" title="Скрыть">×</button>
          </div>
        </div>

        <div class="v-filter-bar">
          <div class="v-chip-row" id="kFilterChips"></div>
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <span class="card-muted" id="kFilterStat"></span>
            <div class="v-search-wrap">
              <input class="input" id="kSearch" value="${CC.esc(kanbanSearch)}" placeholder="Поиск по карточкам…" style="padding-top:7px;padding-bottom:7px;font-size:12.5px" />
              <button type="button" class="v-search-clear" id="kSearchClear" title="Очистить поиск" ${kanbanSearch ? "" : "hidden"}>×</button>
            </div>
          </div>
        </div>

        <div class="kanban" id="kBoard"></div>
        <div class="card-muted mt-12">Перетаскивай карточки мышкой или двигай кнопками <code>←</code> / <code>→</code>. Удаление — в 2 клика (<code>✕</code> → <code>?</code>) с возможностью вернуть.${editEnabled ? " Редактирование — кнопка правки." : ""}</div>
      `;

      const kTitleEl = document.getElementById("kTitle");
      const kColEl = document.getElementById("kCol");
      const kTagEl = document.getElementById("kTag");
      const kPrioEl = document.getElementById("kPrio");
      const kSearchEl = document.getElementById("kSearch");
      const kSearchClear = document.getElementById("kSearchClear");
      const kFilterChips = document.getElementById("kFilterChips");
      const kBoard = document.getElementById("kBoard");
      const kFilterStat = document.getElementById("kFilterStat");
      const kUndoBar = document.getElementById("kUndoBar");
      const kUndoText = document.getElementById("kUndoText");
      const kUndoBtn = document.getElementById("kUndoBtn");
      const kUndoClose = document.getElementById("kUndoClose");

      const applyKanbanResult = async (res) => {
        if (res && res.kanban && typeof res.kanban === "object") {
          overview.kanban = {
            columns: Array.isArray(res.kanban.columns) && res.kanban.columns.length ? res.kanban.columns : overview.kanban.columns,
            cards: Array.isArray(res.kanban.cards) ? res.kanban.cards : [],
          };
          overview.counts.kanban = overview.kanban.cards.length;
        } else {
          await refreshOverview();
        }
        syncTabCounts();
      };

      const renderUndoBar = () => {
        if (!kUndoBar) return;
        kUndoBar.hidden = !undoCard;
        if (undoCard && kUndoText) {
          kUndoText.textContent = `Карточка «${undoCard.title}» удалена`;
        }
      };

      let restoringUndo = false;
      kUndoBtn.onclick = async () => {
        if (!undoCard || restoringUndo) return;
        restoringUndo = true;
        kUndoBtn.disabled = true;
        const snap = undoCard;
        try {
          const res = await CC.api("vault_add_card", snap.title, snap.column, snap.tag, snap.priority, snap.note);
          if (res && res.ok === false) {
            CC.toast(res.error || "Не удалось вернуть карточку", "err");
            return;
          }
          setUndoCard(null);
          renderUndoBar();
          await applyKanbanResult(res);
          drawKanbanBoard();
          CC.toast("Карточка возвращена ✓", "ok");
        } catch (err) {
          CC.toast(`Ошибка: ${err.message || err}`, "err");
        } finally {
          restoringUndo = false;
          kUndoBtn.disabled = false;
        }
      };
      kUndoClose.onclick = () => {
        setUndoCard(null);
        renderUndoBar();
      };

      let addingCard = false;
      const doAddCard = async () => {
        if (addingCard) return;
        const t = kTitleEl.value.trim();
        if (!t) {
          CC.toast("Напиши название карточки", "err");
          kTitleEl.focus();
          return;
        }
        addingCard = true;
        const btn = document.getElementById("kAddBtn");
        if (btn) btn.disabled = true;
        try {
          const res = await CC.api("vault_add_card", t, kColEl.value, kTagEl.value, kPrioEl.value, "");
          if (res && res.ok === false) {
            CC.toast(res.error || "Не удалось добавить карточку", "err");
            return;
          }
          await applyKanbanResult(res);
          kTitleEl.value = "";
          drawKanbanBoard();
          CC.toast("Карточка добавлена ✓", "ok");
          kTitleEl.focus();
        } catch (err) {
          CC.toast(`Ошибка: ${err.message || err}`, "err");
        } finally {
          addingCard = false;
          if (btn) btn.disabled = false;
        }
      };

      document.getElementById("kAddBtn").onclick = doAddCard;
      kTitleEl.onkeydown = (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          doAddCard();
        }
      };

      const filterCards = (cards) => {
        const q = kanbanSearch.trim().toLowerCase();
        return cards.filter((c) => {
          if (kanbanPrio !== "all" && c.priority !== kanbanPrio) return false;
          if (kanbanCat !== "all" && (c.tag || "Разное") !== kanbanCat) return false;
          if (q) {
            const hay = `${c.title || ""} ${c.note || ""} ${c.tag || ""}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });
      };

      const drawFilterChips = () => {
        const allCards = overview.kanban.cards || [];
        const highCount = allCards.filter((c) => c.priority === "high").length;
        const catCounts = {};
        for (const c of allCards) {
          const tag = c.tag || "Разное";
          catCounts[tag] = (catCounts[tag] || 0) + 1;
        }
        kFilterChips.innerHTML = `
          <button type="button" class="v-chip ${kanbanCat === "all" && kanbanPrio === "all" ? "active" : ""}" data-kfilter="all">Все <span class="v-chip-cnt">${allCards.length}</span></button>
          <button type="button" class="v-chip is-prio ${kanbanPrio === "high" ? "active" : ""}" data-kprio="high">${ico("flame")} Важно <span class="v-chip-cnt">${highCount}</span></button>
          ${overview.categories.map((c) => {
            const cnt = catCounts[c] || 0;
            return `<button type="button" class="v-chip ${kanbanCat === c ? "active" : ""}" data-kcat="${CC.esc(c)}">${CC.esc(c)}${cnt ? ` <span class="v-chip-cnt">${cnt}</span>` : ""}</button>`;
          }).join("")}
        `;
        kFilterChips.querySelector('[data-kfilter="all"]').onclick = () => {
          kanbanCat = "all";
          kanbanPrio = "all";
          drawKanbanBoard();
        };
        kFilterChips.querySelector('[data-kprio="high"]').onclick = () => {
          kanbanPrio = kanbanPrio === "high" ? "all" : "high";
          drawKanbanBoard();
        };
        kFilterChips.querySelectorAll("[data-kcat]").forEach((btn) => {
          btn.onclick = () => {
            const cat = btn.dataset.kcat;
            kanbanCat = kanbanCat === cat ? "all" : cat;
            drawKanbanBoard();
          };
        });
      };

      // Drag state shared safely within this kanban mount
      let dragId = null;
      let dragFromCol = null;
      const clearDragUi = () => {
        dragId = null;
        dragFromCol = null;
        kBoard.querySelectorAll(".is-dragging").forEach((el) => el.classList.remove("is-dragging"));
        kBoard.querySelectorAll(".kanban-col.drag-over").forEach((el) => el.classList.remove("drag-over"));
      };
      const onWinDragEnd = () => clearDragUi();
      window.addEventListener("dragend", onWinDragEnd);
      dragCleanupFn = () => {
        window.removeEventListener("dragend", onWinDragEnd);
        clearDragUi();
      };

      function drawKanbanBoard() {
        const curKb = overview.kanban || { columns: [], cards: [] };
        const allCards = curKb.cards || [];
        const visibleCards = filterCards(allCards);
        const hasFilter = kanbanCat !== "all" || kanbanPrio !== "all" || Boolean(kanbanSearch.trim());

        drawFilterChips();

        if (kFilterStat) {
          kFilterStat.textContent = hasFilter
            ? `Показано ${visibleCards.length} из ${allCards.length}`
            : `${allCards.length} ${plural(allCards.length, "карточка", "карточки", "карточек")}`;
        }

        kBoard.innerHTML = curKb.columns.map((col, colIdx) => {
          const totalInCol = allCards.filter((c) => c.column === col.id).length;
          const cards = visibleCards.filter((c) => c.column === col.id);
          const prevCol = colIdx > 0 ? curKb.columns[colIdx - 1] : null;
          const nextCol = colIdx < curKb.columns.length - 1 ? curKb.columns[colIdx + 1] : null;
          const counterLabel = hasFilter && cards.length !== totalInCol ? `${cards.length}/${totalInCol}` : `${cards.length}`;

          return `
            <div class="kanban-col" data-col="${CC.esc(col.id)}">
              <div class="kanban-head">
                <span><span class="k-dot" style="background:${safeColor(col.color)}"></span>${CC.esc(col.title)}</span>
                <span class="pill">${counterLabel}</span>
              </div>
              ${cards.length ? cards.map((c) => {
                if (editEnabled && editingCardId === c.id) {
                  const tagOpts = overview.categories.includes(c.tag || "Разное")
                    ? overview.categories
                    : [c.tag || "Разное", ...overview.categories];
                  return `
                    <div class="k-card is-editing" data-card="${CC.esc(c.id)}">
                      <div class="k-edit-box">
                        <input class="input" id="keTitle" value="${CC.esc(c.title || "")}" placeholder="Название карточки" style="padding:7px 9px;font-size:12.5px" />
                        <textarea class="textarea" id="keNote" placeholder="Заметка (необязательно)" style="min-height:66px;padding:7px 9px;font-size:12px">${CC.esc(c.note || "")}</textarea>
                        <div class="row" style="gap:6px">
                          <select class="select" id="keTag" style="flex:1;padding:6px 8px;font-size:12px">
                            ${tagOpts.map((cat) => `<option ${cat === (c.tag || "Разное") ? "selected" : ""}>${CC.esc(cat)}</option>`).join("")}
                          </select>
                          <select class="select" id="kePrio" style="flex:1;padding:6px 8px;font-size:12px">
                            <option value="high" ${c.priority === "high" ? "selected" : ""}>Важно</option>
                            <option value="normal" ${!c.priority || c.priority === "normal" ? "selected" : ""}>Обычно</option>
                            <option value="low" ${c.priority === "low" ? "selected" : ""}>Не срочно</option>
                          </select>
                        </div>
                        <div class="row-between">
                          <button type="button" class="btn btn-sm" id="keCancel" title="Отмена (Esc)">Отмена</button>
                          <button type="button" class="btn btn-primary btn-sm" id="keSave">Сохранить</button>
                        </div>
                      </div>
                    </div>`;
                }
                const delArmed = confirmKey === `kdel:${c.id}`;
                return `
                  <div class="k-card" draggable="true" data-card="${CC.esc(c.id)}" data-col="${CC.esc(col.id)}">
                    <div class="k-card-title">${CC.esc(c.title)}</div>
                    ${c.note ? `<div class="k-card-note">${CC.esc(c.note)}</div>` : ""}
                    <div class="k-card-foot">
                      <div class="row" style="gap:5px;min-width:0;flex-wrap:wrap">
                        <span class="pill">${CC.esc(c.tag || "Разное")}</span>
                        <span class="pill ${prioColors[c.priority] || ""}">${prioNames[c.priority] || "Обычно"}</span>
                      </div>
                      <div class="k-card-actions">
                        ${prevCol ? `<button type="button" class="k-icon-btn" data-kmove="${CC.esc(c.id)}" data-kto="${CC.esc(prevCol.id)}" aria-label="В «${CC.esc(prevCol.title)}»" title="Переместить в «${CC.esc(prevCol.title)}»">←</button>` : ""}
                        ${nextCol ? `<button type="button" class="k-icon-btn" data-kmove="${CC.esc(c.id)}" data-kto="${CC.esc(nextCol.id)}" aria-label="В «${CC.esc(nextCol.title)}»" title="Переместить в «${CC.esc(nextCol.title)}»">→</button>` : ""}
                        ${editEnabled ? `<button type="button" class="k-icon-btn" data-kedit="${CC.esc(c.id)}" aria-label="Редактировать" title="Редактировать">${ico("edit", "cc-ico-only") || "✎"}</button>` : ""}
                        <button type="button" class="k-icon-btn is-del ${delArmed ? "is-confirm" : ""}" data-kdel="${CC.esc(c.id)}" data-orig-text="✕" data-orig-title="Удалить карточку" aria-label="Удалить карточку" title="${delArmed ? "Нажми ещё раз для удаления" : "Удалить карточку"}">${delArmed ? "?" : "✕"}</button>
                      </div>
                    </div>
                  </div>`;
              }).join("") : `<div class="k-empty">${hasFilter ? "По фильтру ничего не нашлось" : "Пусто — перетащи карточку сюда"}</div>`}
            </div>`;
        }).join("");

        window.__ccVaultCancelEdit = () => {
          editingCardId = null;
          drawKanbanBoard();
        };

        // Accessible quick move buttons (← / →)
        kBoard.querySelectorAll("[data-kmove]").forEach((btn) => {
          btn.onclick = async (e) => {
            e.stopPropagation();
            btn.disabled = true;
            try {
              const res = await CC.api("vault_move_card", btn.dataset.kmove, btn.dataset.kto);
              if (res && res.ok === false) {
                CC.toast(res.error || "Не удалось переместить карточку", "err");
                btn.disabled = false;
                return;
              }
              await applyKanbanResult(res);
              drawKanbanBoard();
            } catch (err) {
              btn.disabled = false;
              CC.toast(`Ошибка: ${err.message || err}`, "err");
            }
          };
        });

        // 2-click safe delete + instant Undo bar
        kBoard.querySelectorAll("[data-kdel]").forEach((btn) => {
          btn.onclick = async (e) => {
            e.stopPropagation();
            const id = btn.dataset.kdel;
            const key = `kdel:${id}`;
            if (confirmKey !== key) {
              resetAllConfirmButtons();
              btn.classList.add("is-confirm");
              btn.textContent = "?";
              btn.title = "Нажми ещё раз для удаления";
              armConfirm(key, () => {
                btn.classList.remove("is-confirm");
                btn.textContent = "✕";
                btn.title = "Удалить карточку";
              });
              return;
            }
            clearConfirm();
            const deletedCard = (overview.kanban.cards || []).find((c) => c.id === id) || null;
            btn.disabled = true;
            try {
              const res = await CC.api("vault_delete_card", id);
              if (res && res.ok === false) {
                CC.toast(res.error || "Не удалось удалить карточку", "err");
                btn.disabled = false;
                return;
              }
              await applyKanbanResult(res);
              setUndoCard(deletedCard);
              renderUndoBar();
              drawKanbanBoard();
              CC.toast("Карточка удалена — можно вернуть", "info");
            } catch (err) {
              btn.disabled = false;
              CC.toast(`Ошибка: ${err.message || err}`, "err");
            }
          };
        });

        // Inline card editor
        if (editEnabled) {
          kBoard.querySelectorAll("[data-kedit]").forEach((btn) => {
            btn.onclick = (e) => {
              e.stopPropagation();
              clearConfirm();
              editingCardId = btn.dataset.kedit;
              drawKanbanBoard();
              const keT = document.getElementById("keTitle");
              if (keT) { keT.focus(); keT.select(); }
            };
          });
          const keCancel = document.getElementById("keCancel");
          const keSave = document.getElementById("keSave");
          const keTitle = document.getElementById("keTitle");
          const keNote = document.getElementById("keNote");
          if (keCancel) {
            keCancel.onclick = () => {
              editingCardId = null;
              drawKanbanBoard();
            };
          }
          if (keSave && keTitle) {
            let savingEdit = false;
            const doEditSave = async () => {
              if (savingEdit) return;
              if (!canEditCard()) {
                CC.toast("Редактирование карточек пока недоступно", "err");
                editingCardId = null;
                drawKanbanBoard();
                return;
              }
              const nextTitle = keTitle.value.trim();
              if (!nextTitle) {
                CC.toast("Название не может быть пустым", "err");
                keTitle.focus();
                return;
              }
              savingEdit = true;
              keSave.disabled = true;
              try {
                const res = await CC.api(
                  "vault_edit_card",
                  editingCardId,
                  nextTitle,
                  document.getElementById("keTag").value,
                  document.getElementById("kePrio").value,
                  keNote ? keNote.value.trim() : ""
                );
                if (res && res.ok === false) {
                  CC.toast(res.error || "Не удалось обновить карточку", "err");
                  keSave.disabled = false;
                  savingEdit = false;
                  return;
                }
                editingCardId = null;
                await applyKanbanResult(res);
                drawKanbanBoard();
                CC.toast("Карточка обновлена ✓", "ok");
              } catch (err) {
                keSave.disabled = false;
                savingEdit = false;
                CC.toast(`Ошибка: ${err.message || err}`, "err");
              }
            };
            keSave.onclick = doEditSave;
            keTitle.onkeydown = (e) => {
              if (e.key === "Enter") { e.preventDefault(); doEditSave(); }
            };
            if (keNote) {
              keNote.onkeydown = (e) => {
                if (isCtrlEnter(e)) { e.preventDefault(); doEditSave(); }
              };
            }
          }
        }

        // Smooth Drag-and-Drop (ignores same-column drops, cleans up on cancel/unmount)
        kBoard.querySelectorAll('.k-card[draggable="true"]').forEach((card) => {
          card.ondragstart = (e) => {
            dragId = card.dataset.card;
            dragFromCol = card.dataset.col;
            if (e.dataTransfer) {
              e.dataTransfer.effectAllowed = "move";
              try { e.dataTransfer.setData("text/plain", dragId); } catch {}
            }
            card.classList.add("is-dragging");
          };
          card.ondragend = () => clearDragUi();
        });
        kBoard.querySelectorAll(".kanban-col").forEach((col) => {
          col.ondragenter = (e) => {
            if (!dragId || col.dataset.col === dragFromCol) return;
            e.preventDefault();
            col.classList.add("drag-over");
          };
          col.ondragover = (e) => {
            if (!dragId || col.dataset.col === dragFromCol) return;
            e.preventDefault();
            if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
            col.classList.add("drag-over");
          };
          col.ondragleave = (e) => {
            if (!col.contains(e.relatedTarget)) col.classList.remove("drag-over");
          };
          col.ondrop = async (e) => {
            e.preventDefault();
            const targetCol = col.dataset.col;
            const movedId = dragId || (e.dataTransfer ? e.dataTransfer.getData("text/plain") : "");
            const fromCol = dragFromCol;
            clearDragUi();
            if (!movedId || !targetCol || targetCol === fromCol) return;
            try {
              const res = await CC.api("vault_move_card", movedId, targetCol);
              if (res && res.ok === false) {
                CC.toast(res.error || "Не удалось переместить карточку", "err");
                return;
              }
              await applyKanbanResult(res);
              drawKanbanBoard();
            } catch (err) {
              CC.toast(`Ошибка: ${err.message || err}`, "err");
            }
          };
        });
      }

      kSearchEl.oninput = (e) => {
        kanbanSearch = e.target.value;
        kSearchClear.hidden = !kanbanSearch;
        drawKanbanBoard();
      };
      kSearchClear.onclick = () => {
        kanbanSearch = "";
        kSearchEl.value = "";
        kSearchClear.hidden = true;
        drawKanbanBoard();
        kSearchEl.focus();
      };

      drawKanbanBoard();
    } else if (tab === "daily") {
      let d;
      try {
        d = await CC.api("vault_get_daily", dailyDate);
      } catch (err) {
        if (mySeq !== renderSeq || tab !== "daily" || destroyed) return;
        body.innerHTML = `
          <div class="card">
            <div class="v-empty">
              <div class="v-empty-ico">${ico("warn", "cc-ico-warn")}</div>
              <div class="v-empty-title">Не удалось загрузить ежедневник</div>
              <div>${CC.esc(err && err.message ? err.message : String(err))}</div>
            </div>
          </div>`;
        return;
      }
      if (mySeq !== renderSeq || tab !== "daily" || destroyed) return;

      const isToday = d.date === todayIso();

      body.innerHTML = `
        <div class="card">
          <div class="v-toolbar">
            <div class="v-date-nav">
              <button type="button" class="btn btn-sm" id="dailyPrevDay" title="Предыдущий день">← Вчера</button>
              <input class="input" type="date" id="dailyPick" value="${CC.esc(d.date)}" style="width:154px;padding:6px 9px;font-size:12.5px" />
              <button type="button" class="btn btn-sm ${isToday ? "btn-ok" : ""}" id="dailyToday" ${isToday ? "disabled" : ""}>Сегодня</button>
              <button type="button" class="btn btn-sm" id="dailyNext" title="Следующий день">Завтра →</button>
              <span class="pill pill-accent">${CC.esc(formatDisplayDate(d.date))}</span>
            </div>
            <div class="v-toolbar-group">
              ${renderViewToggleHtml()}
              <span class="v-status-pill is-saved" id="dailyStatus">Сохранено ✓</span>
              <button type="button" class="btn btn-sm" id="dailySave" title="Сохранить сразу (Ctrl+S)">Сохранить</button>
            </div>
          </div>

          <div class="v-stats-row">
            <span class="pill" id="dailyTasks">0 задач</span>
            <span class="pill" id="dailyWords">0 слов</span>
            <span class="pill" id="dailyChars">0 символов</span>
            <span class="card-muted">Автосохранение включено · <span class="v-kbd">Ctrl+S</span> — сразу · кликай чекбоксы в просмотре</span>
          </div>

          <div class="v-editor-pane" id="dailyPane">
            <div class="v-edit-col">
              <textarea class="textarea v-editor" id="dailyEdit" style="min-height:380px" placeholder="Запиши планы на день, заметки и итоги…">${CC.esc(d.content || "")}</textarea>
            </div>
            <div class="v-preview-col">
              <div class="md-preview" id="dailyPrev" style="min-height:380px"></div>
            </div>
          </div>
        </div>
      `;

      const dailyPane = document.getElementById("dailyPane");
      const dailyEdit = document.getElementById("dailyEdit");
      const dailyPrev = document.getElementById("dailyPrev");
      bindViewModeToggle(body, dailyPane, viewMode);

      editorCtrl = createAutoSaveEditor({
        relPath: d.rel_path,
        textarea: dailyEdit,
        preview: dailyPrev,
        statusPill: document.getElementById("dailyStatus"),
        taskPill: document.getElementById("dailyTasks"),
        wordPill: document.getElementById("dailyWords"),
        charPill: document.getElementById("dailyChars"),
        saveBtn: document.getElementById("dailySave"),
        saveLabel: "Сохранить",
      });

      const goDaily = async (nextDate) => {
        if (!nextDate || nextDate === dailyDate) return;
        await flushActiveEditor();
        dailyDate = nextDate;
        await render();
      };

      document.getElementById("dailyPick").onchange = (e) => goDaily(e.target.value);
      document.getElementById("dailyPrevDay").onclick = () => goDaily(shiftDate(dailyDate, -1));
      document.getElementById("dailyToday").onclick = () => goDaily(todayIso());
      document.getElementById("dailyNext").onclick = () => goDaily(shiftDate(dailyDate, 1));
    } else if (tab === "inbox") {
      body.innerHTML = `
        <div class="card stack">
          <div class="card-title">
            <span>${ico("inbox")} Быстрая мысль во Входящие</span>
            <span class="card-muted"><span class="v-kbd">Enter</span> — сохранить · <span class="v-kbd">Shift+Enter</span> — новая строка</span>
          </div>
          <textarea class="textarea" id="inTxt" style="min-height:80px" placeholder="Мысль, ссылка, идея для проекта, покупка…"></textarea>
          <div class="row-between">
            <span class="card-muted">Создаётся обычный <code>.md</code> в папке <code>inbox/</code></span>
            <button type="button" class="btn btn-primary btn-sm" id="inAddBtn">Закинуть во Входящие</button>
          </div>
        </div>

        <div class="card mt-16">
          <div class="card-title"><span>Неразобранные мысли</span><span class="card-muted">${overview.inbox.length} шт.</span></div>
          <div class="stack">
            ${overview.inbox.length ? overview.inbox.map((it) => `
              <div class="v-triage-card">
                <div class="v-triage-head">
                  <div style="min-width:0;flex:1">
                    <b>${CC.esc(it.title)}</b>
                    <div class="card-muted" style="margin-top:3px;word-break:break-word">${CC.esc(it.snippet)}</div>
                  </div>
                  <div class="row" style="gap:6px;flex-shrink:0">
                    <span class="card-muted">${CC.esc(it.mtime || "")}</span>
                    <button type="button" class="btn btn-sm" data-inopen="${CC.esc(it.rel_path)}" title="Открыть и дописать">Открыть</button>
                    <button type="button" class="k-icon-btn is-del" style="height:28px;min-width:28px" data-del="${CC.esc(it.rel_path)}" data-orig-text="✕" data-orig-title="Удалить заметку" title="Удалить заметку">✕</button>
                  </div>
                </div>
                <div class="v-triage-cats">
                  <span class="card-muted" style="font-size:11px;margin-right:2px">В один клик:</span>
                  ${overview.categories.map((c) => `<button type="button" class="v-triage-btn" data-triage="${CC.esc(it.rel_path)}" data-tcat="${CC.esc(c)}">${CC.esc(c)}</button>`).join("")}
                </div>
              </div>`).join("") : `
              <div class="v-empty">
                <div class="v-empty-ico">${ico("sparkles", "cc-ico-live")}</div>
                <div class="v-empty-title">Входящие пусты</div>
                <div>Красота! Напиши мысль сверху и нажми Enter — сохранится мгновенно.</div>
              </div>`}
          </div>
        </div>
      `;

      const inTxt = document.getElementById("inTxt");
      const inAddBtn = document.getElementById("inAddBtn");
      let addingInbox = false;
      const doAddInbox = async () => {
        if (addingInbox) return;
        const val = inTxt.value.trim();
        if (!val) {
          CC.toast("Сначала напиши мысль", "err");
          inTxt.focus();
          return;
        }
        addingInbox = true;
        inAddBtn.disabled = true;
        try {
          const r = await CC.api("vault_add_inbox", val);
          if (r && r.ok === false) {
            CC.toast(r.error || "Ошибка сохранения", "err");
            return;
          }
          await refreshOverview();
          CC.toast("Во Входящих ✓", "ok");
          await render();
          const freshTa = document.getElementById("inTxt");
          if (freshTa) freshTa.focus();
        } catch (err) {
          CC.toast(`Ошибка: ${err.message || err}`, "err");
        } finally {
          addingInbox = false;
          if (inAddBtn) inAddBtn.disabled = false;
        }
      };

      inAddBtn.onclick = doAddInbox;
      inTxt.onkeydown = (e) => {
        if (isCtrlEnter(e) || (e.key === "Enter" && !e.shiftKey && !e.altKey && !e.isComposing)) {
          e.preventDefault();
          doAddInbox();
        }
      };

      // 1-click triage straight into category
      body.querySelectorAll("[data-triage]").forEach((b) => {
        b.onclick = async () => {
          const rel = b.dataset.triage;
          const cat = b.dataset.tcat;
          b.disabled = true;
          try {
            const r = await CC.api("vault_move_inbox", rel, cat);
            if (r && r.ok === false) {
              CC.toast(r.error || "Не удалось переложить", "err");
              b.disabled = false;
              return;
            }
            await refreshOverview();
            CC.toast(`Переложено в «${cat}» ✓`, "ok");
            await render();
          } catch (err) {
            b.disabled = false;
            CC.toast(`Ошибка: ${err.message || err}`, "err");
          }
        };
      });

      // Open inbox note directly in Notes editor
      body.querySelectorAll("[data-inopen]").forEach((b) => {
        b.onclick = async () => {
          try {
            const r = await CC.api("vault_read_note", b.dataset.inopen);
            if (r && r.ok) {
              activeNote = r;
              tab = "notes";
              await render();
            } else {
              CC.toast((r && r.error) || "Заметка не найдена", "err");
            }
          } catch (err) {
            CC.toast(`Ошибка: ${err.message || err}`, "err");
          }
        };
      });

      body.querySelectorAll("[data-del]").forEach((b) => {
        b.onclick = async () => {
          const rel = b.dataset.del;
          const key = `idel:${rel}`;
          if (confirmKey !== key) {
            resetAllConfirmButtons();
            b.classList.add("is-confirm");
            b.textContent = "?";
            b.title = "Нажми ещё раз для удаления";
            armConfirm(key, () => {
              b.classList.remove("is-confirm");
              b.textContent = "✕";
              b.title = "Удалить заметку";
            });
            return;
          }
          clearConfirm();
          b.disabled = true;
          try {
            const r = await CC.api("vault_delete_note", rel);
            if (r && r.ok === false) {
              CC.toast(r.error || "Не удалось удалить", "err");
              b.disabled = false;
              return;
            }
            if (activeNote && activeNote.rel_path === rel) activeNote = null;
            await refreshOverview();
            CC.toast("Заметка удалена", "info");
            await render();
          } catch (err) {
            b.disabled = false;
            CC.toast(`Ошибка: ${err.message || err}`, "err");
          }
        };
      });
    } else if (tab === "notes") {
      const hasTemplates = overview.templates.length > 0;
      const tplOpts = hasTemplates
        ? overview.templates.map((t) => `<option value="${CC.esc(t)}">${CC.esc(t.replace(/\.md$/i, ""))}</option>`).join("")
        : `<option value="">Обычная заметка</option>`;

      body.innerHTML = `
        <div class="card" style="margin-bottom:14px">
          <div class="grid-4" style="align-items:end">
            <div><label class="field-label">Шаблон</label><select class="select" id="tplSel">${tplOpts}</select></div>
            <div><label class="field-label">Название <span class="v-kbd">Enter</span></label><input class="input" id="tplTitle" placeholder="Например: Рабочий конспект" /></div>
            <div><label class="field-label">Категория</label><select class="select" id="tplCat">${overview.categories.map((c) => `<option>${CC.esc(c)}</option>`).join("")}</select></div>
            <button type="button" class="btn btn-primary" id="tplCreate">+ Создать из шаблона</button>
          </div>
          <div class="v-tpl-preview" id="tplPreview"></div>
        </div>

        <div class="v-notes-split">
          <div class="card stack">
            <div class="v-search-wrap" style="min-width:0;width:100%">
              <input class="input" id="nSearch" value="${CC.esc(notesSearch)}" placeholder="Поиск по всем заметкам…" />
              <button type="button" class="v-search-clear" id="nSearchClear" title="Очистить поиск" ${notesSearch ? "" : "hidden"}>×</button>
            </div>
            <div class="card-muted" id="nListStat" style="font-size:11.5px"></div>
            <div class="stack" id="nList" style="max-height:430px;overflow-y:auto;gap:6px"></div>
          </div>

          <div class="card stack">
            ${activeNote ? `
              <div class="v-toolbar" style="margin-bottom:0">
                <span class="pill pill-accent" style="max-width:100%;overflow:hidden;text-overflow:ellipsis">${CC.esc(activeNote.rel_path)}</span>
                <div class="v-toolbar-group">
                  ${renderViewToggleHtml()}
                  <span class="v-status-pill is-saved" id="nStatus">Сохранено ✓</span>
                  <button type="button" class="btn btn-danger btn-sm" id="nDelBtn" data-orig-text="Удалить" data-orig-title="Удалить заметку">Удалить</button>
                  <button type="button" class="btn btn-sm" id="nSaveBtn" title="Сохранить сразу (Ctrl+S)">Сохранить</button>
                </div>
              </div>
              <div class="v-stats-row" style="margin-bottom:0">
                <span class="pill" id="nTasks">0 задач</span>
                <span class="pill" id="nWords">0 слов</span>
                <span class="pill" id="nChars">0 символов</span>
                <span class="card-muted">Автосохранение · <span class="v-kbd">Ctrl+S</span></span>
              </div>
              <div class="v-editor-pane" id="nPane">
                <div class="v-edit-col">
                  <textarea class="textarea v-editor" id="nEdit" style="min-height:360px" placeholder="Начни писать заметку…">${CC.esc(activeNote.content || "")}</textarea>
                </div>
                <div class="v-preview-col">
                  <div class="md-preview" id="nPrev" style="min-height:360px"></div>
                </div>
              </div>
            ` : `
              <div class="v-empty" style="min-height:380px;justify-content:center">
                <div class="v-empty-ico">${ico("books")}</div>
                <div class="v-empty-title">Выбери заметку или создай новую</div>
                <div>Нажми на любой файл слева или введи название сверху, чтобы создать заметку из шаблона.</div>
                <div class="row" style="gap:8px;margin-top:4px;flex-wrap:wrap;justify-content:center">
                  <button type="button" class="btn btn-primary btn-sm" id="nEmptyNew">Создать заметку</button>
                  <button type="button" class="btn btn-sm" id="nEmptyDaily">Открыть «Сегодня»</button>
                </div>
              </div>`}
          </div>
        </div>
      `;

      const tplSel = document.getElementById("tplSel");
      const tplTitle = document.getElementById("tplTitle");
      const tplCat = document.getElementById("tplCat");
      const tplPreview = document.getElementById("tplPreview");

      const updateTplPreview = () => {
        if (!tplPreview) return;
        const tplName = (tplSel.value || "Обычная заметка").replace(/\.md$/i, "");
        const title = tplTitle.value.trim() || tplName;
        const cat = tplCat.value || "Разное";
        tplPreview.innerHTML = `<span>Будет создана заметка <b>«${CC.esc(title)}»</b> в папке <b>${CC.esc(cat)}</b></span><span class="pill">Шаблон: ${CC.esc(tplName)}</span>`;
      };
      updateTplPreview();
      tplSel.onchange = updateTplPreview;
      tplTitle.oninput = updateTplPreview;
      tplCat.onchange = updateTplPreview;

      const nEmptyNew = document.getElementById("nEmptyNew");
      if (nEmptyNew) nEmptyNew.onclick = () => tplTitle.focus();
      const nEmptyDaily = document.getElementById("nEmptyDaily");
      if (nEmptyDaily) nEmptyDaily.onclick = () => switchTab("daily");

      const nSearch = document.getElementById("nSearch");
      const nSearchClear = document.getElementById("nSearchClear");
      const nListStat = document.getElementById("nListStat");

      const fillList = (items) => {
        const list = document.getElementById("nList");
        if (!list) return;
        const q = notesSearch.trim();
        if (nListStat) {
          nListStat.textContent = q
            ? `Найдено: ${items.length}`
            : `Всего заметок: ${items.length}`;
        }
        if (items.length) {
          list.innerHTML = items.map((n) => {
            const badge = folderBadgeForRel(n.rel_path, n.category);
            return `
              <button type="button" class="v-note-row ${activeNote?.rel_path === n.rel_path ? "active" : ""}" data-open="${CC.esc(n.rel_path)}">
                <div class="v-note-row-title">${q ? highlightMatch(n.title, q) : CC.esc(n.title)}</div>
                <div class="v-note-row-meta">
                  <span>${CC.esc(badge)}</span>
                  <span>·</span>
                  <span>${CC.esc(n.mtime || "")}</span>
                </div>
                ${q && n.snippet ? `<div class="v-note-row-snippet">${highlightMatch(n.snippet, q)}</div>` : ""}
              </button>`;
          }).join("");

          list.querySelectorAll("[data-open]").forEach((b) => {
            b.onclick = async () => {
              const targetRel = b.dataset.open;
              if (activeNote && activeNote.rel_path === targetRel) return;
              await flushActiveEditor();
              try {
                const r = await CC.api("vault_read_note", targetRel);
                if (r && r.ok) {
                  activeNote = r;
                  await render();
                } else {
                  CC.toast((r && r.error) || "Заметка не найдена", "err");
                }
              } catch (err) {
                CC.toast(`Ошибка: ${err.message || err}`, "err");
              }
            };
          });
        } else if (q) {
          list.innerHTML = `
            <div class="v-empty" style="padding:18px 12px">
              <div class="v-empty-ico">${ico("search")}</div>
              <div class="v-empty-title">Ничего не найдено</div>
              <div>По запросу «${CC.esc(q)}» совпадений нет</div>
              <button type="button" class="btn btn-sm" id="nEmptyReset">Сбросить поиск</button>
            </div>`;
          const rst = document.getElementById("nEmptyReset");
          if (rst) rst.onclick = () => nSearchClear.click();
        } else {
          list.innerHTML = `
            <div class="v-empty" style="padding:18px 12px">
              <div class="v-empty-ico">${ico("note")}</div>
              <div class="v-empty-title">Заметок пока нет</div>
              <div>Создай первую из шаблона сверху</div>
            </div>`;
        }
      };

      const runSearchNow = async () => {
        const q = notesSearch.trim();
        nSearchClear.hidden = !notesSearch;
        const mySearchSeq = ++searchSeq;
        if (!q) {
          notesFiltered = null;
          fillList(overview.notes);
          return;
        }
        if (nListStat) nListStat.textContent = "Ищу…";
        try {
          const hits = await CC.api("vault_search", q);
          if (mySearchSeq !== searchSeq || tab !== "notes" || destroyed) return;
          notesFiltered = Array.isArray(hits) ? hits : [];
          fillList(notesFiltered);
        } catch (err) {
          if (mySearchSeq !== searchSeq) return;
          CC.toast(`Ошибка поиска: ${err.message || err}`, "err");
        }
      };

      fillList(notesSearch.trim() && notesFiltered ? notesFiltered : overview.notes);

      nSearch.oninput = (e) => {
        notesSearch = e.target.value;
        nSearchClear.hidden = !notesSearch;
        if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
        if (!notesSearch.trim()) {
          searchDebounceTimer = null;
          notesFiltered = null;
          fillList(overview.notes);
          return;
        }
        searchDebounceTimer = setTimeout(() => {
          searchDebounceTimer = null;
          runSearchNow();
        }, 220);
      };
      nSearchClear.onclick = () => {
        if (searchDebounceTimer) {
          clearTimeout(searchDebounceTimer);
          searchDebounceTimer = null;
        }
        searchSeq++;
        notesSearch = "";
        notesFiltered = null;
        nSearch.value = "";
        nSearchClear.hidden = true;
        fillList(overview.notes);
        nSearch.focus();
      };

      let creatingTpl = false;
      const doCreateTpl = async () => {
        if (creatingTpl) return;
        creatingTpl = true;
        const btn = document.getElementById("tplCreate");
        btn.disabled = true;
        try {
          await flushActiveEditor();
          const r = await CC.api(
            "vault_create_from_template",
            tplSel.value || "Заметка.md",
            tplTitle.value.trim(),
            tplCat.value
          );
          if (r && r.ok) {
            await refreshOverview();
            notesSearch = "";
            notesFiltered = null;
            activeNote = r;
            CC.toast("Заметка создана ✓", "ok");
            await render();
            const ed = document.getElementById("nEdit");
            if (ed) ed.focus();
          } else {
            CC.toast((r && r.error) || "Не удалось создать заметку", "err");
            btn.disabled = false;
          }
        } catch (err) {
          btn.disabled = false;
          CC.toast(`Ошибка: ${err.message || err}`, "err");
        } finally {
          creatingTpl = false;
        }
      };
      document.getElementById("tplCreate").onclick = doCreateTpl;
      tplTitle.onkeydown = (e) => {
        if (e.key === "Enter") { e.preventDefault(); doCreateTpl(); }
      };

      const nPane = document.getElementById("nPane");
      const ne = document.getElementById("nEdit");
      const np = document.getElementById("nPrev");
      const nd = document.getElementById("nDelBtn");

      if (nPane && ne && np && activeNote) {
        bindViewModeToggle(body, nPane, viewMode);
        const boundRel = activeNote.rel_path;
        editorCtrl = createAutoSaveEditor({
          relPath: boundRel,
          textarea: ne,
          preview: np,
          statusPill: document.getElementById("nStatus"),
          taskPill: document.getElementById("nTasks"),
          wordPill: document.getElementById("nWords"),
          charPill: document.getElementById("nChars"),
          saveBtn: document.getElementById("nSaveBtn"),
          saveLabel: "Сохранить",
          onSaved: async (savedRel, savedVal) => {
            if (activeNote && activeNote.rel_path === savedRel) {
              activeNote.content = savedVal;
            }
            if (destroyed) return;
            try {
              await refreshOverview();
              syncTabCounts();
              if (tab === "notes") {
                if (notesSearch.trim()) {
                  await runSearchNow();
                } else {
                  fillList(overview.notes);
                }
              }
            } catch {}
          },
        });
      }

      if (nd && activeNote) {
        nd.onclick = async () => {
          const targetRel = activeNote.rel_path;
          const key = `ndel:${targetRel}`;
          if (confirmKey !== key) {
            resetAllConfirmButtons();
            nd.classList.add("is-confirm");
            nd.textContent = "Точно?";
            nd.title = "Нажми ещё раз для удаления";
            armConfirm(key, () => {
              nd.classList.remove("is-confirm");
              nd.textContent = "Удалить";
              nd.title = "Удалить заметку";
            });
            return;
          }
          clearConfirm();
          nd.disabled = true;
          detachEditor();
          try {
            const r = await CC.api("vault_delete_note", targetRel);
            if (r && r.ok === false) {
              CC.toast(r.error || "Не удалось удалить заметку", "err");
              nd.disabled = false;
              return;
            }
            activeNote = null;
            await refreshOverview();
            if (notesSearch.trim()) {
              const hits = await CC.api("vault_search", notesSearch.trim());
              notesFiltered = Array.isArray(hits) ? hits : [];
            } else {
              notesFiltered = null;
            }
            CC.toast("Заметка удалена", "info");
            await render();
          } catch (err) {
            nd.disabled = false;
            CC.toast(`Ошибка: ${err.message || err}`, "err");
          }
        };
      }
    } else if (tab === "backup") {
      const keepCount = Number(CC.state && CC.state.settings && CC.state.settings.backup_keep_count) || 10;
      body.innerHTML = `
        <div class="card stack">
          <div class="card-title">
            <span>${ico("save")} Резервные копии базы</span>
            <button type="button" class="btn btn-sm" id="bkOpenVault">${ico("folderOpen")} Открыть папку базы</button>
          </div>
          <p class="card-muted">Все твои заметки, ежедневник, канбан и шаблоны сохраняются в обычный ZIP-архив (хранятся последние ${CC.esc(keepCount)} копий). По желанию можно дополнительно сделать снимок в локальный Git.</p>
          <div class="v-backup-meta">
            <button type="button" class="btn btn-primary" id="bkZip">${ico("save")} Создать ZIP-копию</button>
            <button type="button" class="btn btn-ok" id="bkGit">${ico("refresh")} ZIP + Git-снимок</button>
          </div>
          <div class="mt-12">
            ${overview.backups.length ? `<table class="table"><thead><tr><th>Архив</th><th>Размер</th><th>Дата</th><th></th></tr></thead><tbody>
              ${overview.backups.map((b) => `<tr><td>${CC.esc(b.name)}</td><td>${CC.esc(b.size_kb)} КБ</td><td class="card-muted">${CC.esc(b.mtime)}</td><td style="text-align:right"><button type="button" class="btn btn-sm" data-rev="${CC.esc(b.path)}">Показать</button></td></tr>`).join("")}
            </tbody></table>` : `
            <div class="v-empty">
              <div class="v-empty-ico">${ico("save")}</div>
              <div class="v-empty-title">Копий пока нет</div>
              <div>Нажми кнопку выше, чтобы сохранить первый архив базы.</div>
            </div>`}
          </div>
        </div>
      `;

      document.getElementById("bkOpenVault").onclick = () => CC.api("open_folder", "vault");

      const bkZip = document.getElementById("bkZip");
      const bkGit = document.getElementById("bkGit");
      let backingUp = false;
      const doBk = async (git) => {
        if (backingUp) return;
        backingUp = true;
        bkZip.disabled = true;
        bkGit.disabled = true;
        const activeBtn = git ? bkGit : bkZip;
        const origHtml = activeBtn.innerHTML;
        activeBtn.textContent = git ? "Сохраняю ZIP и Git…" : "Создаю ZIP…";
        try {
          const r = await CC.api("vault_backup", git);
          if (r && r.ok) {
            const gitPart = r.git ? ` · ${r.git}` : "";
            CC.toast(`Копия готова: ${r.name} (${r.size_kb} КБ)${gitPart}`, "ok");
            await refreshOverview();
            await render();
          } else {
            CC.toast((r && r.error) || "Не удалось создать копию", "err");
          }
        } catch (err) {
          CC.toast(`Ошибка: ${err.message || err}`, "err");
        } finally {
          backingUp = false;
          if (bkZip) bkZip.disabled = false;
          if (bkGit) bkGit.disabled = false;
          if (activeBtn && activeBtn.isConnected) activeBtn.innerHTML = origHtml;
        }
      };
      bkZip.onclick = () => doBk(false);
      bkGit.onclick = () => doBk(true);
      body.querySelectorAll("[data-rev]").forEach((b) => {
        b.onclick = async () => {
          try {
            const r = await CC.api("reveal_file", b.dataset.rev);
            if (r && r.ok === false) CC.toast(r.error || "Файл не найден", "err");
          } catch (err) {
            CC.toast(`Ошибка: ${err.message || err}`, "err");
          }
        };
      });
    }
  }

  await render();
};
