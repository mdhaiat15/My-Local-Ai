(() => {
  const scriptEl = document.currentScript;
  const apiBase =
    (scriptEl && scriptEl.dataset.apiBase) ||
    (scriptEl && scriptEl.src ? new URL(scriptEl.src, window.location.href).origin : window.location.origin);
  const chatUrl = (scriptEl && scriptEl.dataset.chatUrl) || `${apiBase}/v1/chat`;
  const apiKey = (scriptEl && scriptEl.dataset.apiKey) || (scriptEl && scriptEl.dataset.chatUrl ? "" : "demo-key-123");

  const config = {
    title: (scriptEl && scriptEl.dataset.title) || "My AI Assistant",
    subtitle: (scriptEl && scriptEl.dataset.subtitle) || "Smart Data & Knowledge Copilot",
    theme: "emerald",
    primary_color: "#064e3b",
    accent_color: (scriptEl && scriptEl.dataset.accent) || "#10b981",
    position: (scriptEl && scriptEl.dataset.position) || "right",
    welcome_message:
      (scriptEl && scriptEl.dataset.welcome) ||
      "Halo! Saya asisten AI Anda. Silakan tanyakan data, dokumen, atau SOP perusahaan.",
    placeholder: (scriptEl && scriptEl.dataset.placeholder) || "Tanyakan stok, data, atau SOP...",
    quick_prompts: (scriptEl && scriptEl.dataset.prompts)
      ? scriptEl.dataset.prompts.split("|").map((s) => s.trim()).filter(Boolean)
      : ["Tampilkan 3 PO terbaru", "Tampilkan 3 PR pending", "Cek sisa stok barang"],
  };

  const pageContext =
    (scriptEl && scriptEl.dataset.context) ||
    (document.title ? document.title.trim() : "") ||
    window.location.pathname;
  const footerNote =
    (scriptEl && scriptEl.dataset.footer) || "Smart Assistant • Powered by My AI";

  const THEME_PRESETS = {
    emerald: { primary: "#064e3b", accent: "#10b981" },
    indigo: { primary: "#312e81", accent: "#6366f1" },
    ocean: { primary: "#0c4a6e", accent: "#0ea5e9" },
    slate: { primary: "#0f172a", accent: "#64748b" },
  };

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function nowTimeStr() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  function formatReplyHtml(md) {
    let text = String(md || "").replace(/\r\n/g, "\n");
    const codeBlocks = [];
    text = text.replace(/```(\w*)\n([\s\S]*?)```/g, (_, __, code) => {
      const idx = codeBlocks.length;
      codeBlocks.push(`<pre class="myai-pre"><code>${escapeHtml(code.trimEnd())}</code></pre>`);
      return `\u0000CODE${idx}\u0000`;
    });

    const lines = text.split("\n");
    const out = [];
    let inUl = false, inOl = false, inTable = false;

    const closeLists = () => {
      if (inUl) { out.push("</ul>"); inUl = false; }
      if (inOl) { out.push("</ol>"); inOl = false; }
    };
    const closeTable = () => {
      if (inTable) { out.push("</tbody></table></div>"); inTable = false; }
    };
    const inlineFmt = (s) => {
      let r = escapeHtml(s);
      r = r.replace(/`([^`]+)`/g, (_, c) => `<code class="myai-code">${c}</code>`);
      r = r.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
      r = r.replace(/\*([^*]+)\*/g, "<em>$1</em>");
      return r;
    };

    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (trimmed.startsWith("\u0000CODE")) {
        closeLists(); closeTable();
        const idx = Number(trimmed.replace(/\u0000CODE(\d+)\u0000/, "$1"));
        out.push(codeBlocks[idx] || "");
        continue;
      }
      if (!trimmed) { closeLists(); closeTable(); continue; }
      if (/^\|.*\|$/.test(trimmed)) {
        closeLists();
        const cells = trimmed.slice(1, -1).split("|").map((c) => c.trim());
        if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue;
        if (!inTable) {
          out.push('<div class="myai-table-wrap"><table class="myai-table"><thead><tr>' +
            cells.map((c) => `<th>${inlineFmt(c)}</th>`).join("") + "</tr></thead><tbody>");
          inTable = true;
        } else {
          out.push("<tr>" + cells.map((c) => `<td>${inlineFmt(c)}</td>`).join("") + "</tr>");
        }
        continue;
      } else {
        closeTable();
      }

      const hMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
      if (hMatch) {
        closeLists();
        out.push(`<div class="myai-h">${inlineFmt(hMatch[2])}</div>`);
        continue;
      }
      const ulMatch = trimmed.match(/^[-*]\s+(.+)$/);
      if (ulMatch) {
        if (inOl) { out.push("</ol>"); inOl = false; }
        if (!inUl) { out.push('<ul class="myai-list">'); inUl = true; }
        out.push(`<li>${inlineFmt(ulMatch[1])}</li>`);
        continue;
      }
      const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
      if (olMatch) {
        if (inUl) { out.push("</ul>"); inUl = false; }
        if (!inOl) { out.push('<ol class="myai-list">'); inOl = true; }
        out.push(`<li>${inlineFmt(olMatch[1])}</li>`);
        continue;
      }
      closeLists();
      out.push(`<p>${inlineFmt(trimmed)}</p>`);
    }
    closeLists(); closeTable();
    return out.join("") || `<p>${escapeHtml(text)}</p>`;
  }

  const style = document.createElement("style");
  style.id = "myai-widget-styles";
  style.textContent = `
    #myai-widget-root {
      --myai-primary: #064e3b;
      --myai-accent: #10b981;
      --myai-dark: #0f172a;
      position: fixed;
      bottom: 22px;
      right: 22px;
      z-index: 99990;
      font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, Arial, sans-serif;
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }
    #myai-widget-root.myai-pos-left { right: auto; left: 22px; }
    #myai-widget-root * { box-sizing: border-box; }

    /* FAB */
    #myai-fab {
      position: relative;
      width: 60px;
      height: 60px;
      border-radius: 20px !important;
      background: linear-gradient(135deg, var(--myai-primary) 0%, var(--myai-dark) 100%);
      color: #ffffff;
      border: 1px solid rgba(52, 211, 153, 0.35);
      box-shadow: 0 12px 30px -4px rgba(6, 78, 59, 0.45), 0 4px 12px rgba(15, 23, 42, 0.3);
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 0 !important;
      transition: transform 0.28s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.28s ease;
      outline: none !important;
    }
    #myai-fab:hover {
      transform: translateY(-3px) scale(1.05);
      box-shadow: 0 16px 36px -4px rgba(16, 185, 129, 0.5), 0 6px 16px rgba(15, 23, 42, 0.4);
    }
    #myai-fab::after {
      content: "";
      position: absolute;
      inset: -3px;
      border-radius: 23px;
      border: 1.5px solid var(--myai-accent);
      opacity: 0.55;
      pointer-events: none;
      animation: myaiPulse 3s infinite ease-in-out;
    }
    .myai-fab-dot {
      position: absolute;
      top: 5px;
      right: 5px;
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: #10b981;
      border: 2px solid #0f172a;
      box-shadow: 0 0 8px #10b981;
    }
    @keyframes myaiPulse {
      0% { opacity: 0.7; transform: scale(0.98); }
      50% { opacity: 0; transform: scale(1.14); }
      100% { opacity: 0.7; transform: scale(0.98); }
    }

    /* Panel */
    #myai-panel {
      position: fixed;
      bottom: 94px;
      right: 22px;
      width: 440px;
      max-width: calc(100vw - 28px);
      height: 640px;
      max-height: calc(100vh - 118px);
      background: #ffffff;
      border-radius: 20px !important;
      border: 1px solid rgba(15, 23, 42, 0.08);
      box-shadow: 0 25px 60px -15px rgba(15, 23, 42, 0.35), 0 0 0 1px rgba(15, 23, 42, 0.06);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      transition: opacity 0.25s cubic-bezier(0.16, 1, 0.3, 1), transform 0.25s cubic-bezier(0.16, 1, 0.3, 1);
    }
    #myai-widget-root.myai-pos-left #myai-panel { right: auto; left: 22px; }
    #myai-panel.myai-hidden {
      opacity: 0;
      transform: translateY(18px) scale(0.92);
      pointer-events: none;
    }

    /* Header */
    .myai-header {
      background: linear-gradient(135deg, var(--myai-primary) 0%, var(--myai-dark) 100%);
      color: #f8fafc;
      padding: 16px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      border-bottom: 1px solid rgba(255,255,255,0.08);
      box-shadow: 0 4px 12px rgba(0,0,0,0.15);
      flex-shrink: 0;
    }
    .myai-header-left { display: flex; align-items: center; gap: 12px; min-width: 0; }
    .myai-logo {
      width: 38px; height: 38px; border-radius: 12px !important; flex-shrink: 0;
      background: rgba(255,255,255,0.08);
      border: 1px solid rgba(52, 211, 153, 0.35);
      display: flex; align-items: center; justify-content: center;
      color: #ffffff; box-shadow: 0 4px 12px rgba(0,0,0,0.2);
    }
    .myai-title-wrap { min-width: 0; }
    .myai-title-row { display: flex; align-items: center; gap: 8px; }
    .myai-title {
      font-size: 15px; font-weight: 700; color: #ffffff; letter-spacing: -0.01em;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .myai-online-pill {
      display: inline-flex; align-items: center; gap: 5px;
      font-size: 9px; font-weight: 700; letter-spacing: 0.04em;
      padding: 2px 7px; border-radius: 10px !important;
      background: rgba(16, 185, 129, 0.16);
      color: #34d399; border: 1px solid rgba(52, 211, 153, 0.3);
      flex-shrink: 0;
    }
    .myai-online-pill::before {
      content: ""; width: 6px; height: 6px; border-radius: 50%; background: #10b981;
      box-shadow: 0 0 6px #10b981;
    }
    .myai-subtitle {
      font-size: 11.5px; color: rgba(255,255,255,0.72);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .myai-header-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
    .myai-hbtn {
      width: 32px; height: 32px; border-radius: 9px !important; padding: 0 !important;
      background: rgba(255,255,255,0.09); border: 1px solid rgba(255,255,255,0.14);
      color: #ffffff; cursor: pointer; display: flex; align-items: center; justify-content: center;
      font-size: 14px; transition: background 0.15s;
    }
    .myai-hbtn:hover { background: rgba(255,255,255,0.22); }

    /* Context bar */
    .myai-ctx-bar {
      background: #f1f5f9; border-bottom: 1px solid #e2e8f0;
      padding: 6px 14px; font-size: 11px; color: #475569;
      display: flex; align-items: center; gap: 6px; flex-shrink: 0;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .myai-ctx-dot {
      width: 7px; height: 7px; border-radius: 50%; background: var(--myai-accent); flex-shrink: 0;
    }

    /* Quick Prompts */
    .myai-qp-wrap {
      background: #ffffff; border-bottom: 1px solid #e2e8f0;
      padding: 8px 12px 9px; flex-shrink: 0;
    }
    .myai-qp-head {
      display: flex; align-items: center; justify-content: space-between;
      font-size: 10px; font-weight: 700; letter-spacing: 0.05em; color: #64748b;
      margin-bottom: 6px;
    }
    .myai-qp-row { display: flex; align-items: center; gap: 5px; }
    .myai-qp-scroll {
      flex: 1; display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none;
      scroll-behavior: smooth;
    }
    .myai-qp-scroll::-webkit-scrollbar { display: none; }
    .myai-qp-chip {
      flex-shrink: 0; background: #ffffff; border: 1px solid #e2e8f0;
      color: #0f172a; border-radius: 10px !important; padding: 7px 12px !important;
      font-size: 12px !important; font-weight: 500; cursor: pointer;
      box-shadow: 0 1px 2px rgba(15,23,42,0.04);
      transition: all 0.15s; white-space: nowrap;
    }
    .myai-qp-chip:hover {
      border-color: var(--myai-accent); background: #ecfdf5; color: var(--myai-primary);
    }
    .myai-qp-arrow {
      width: 24px; height: 24px; border-radius: 50% !important; border: 1px solid #cbd5e1;
      background: #ffffff; color: #334155; cursor: pointer; font-size: 12px; padding: 0 !important;
      display: flex; align-items: center; justify-content: center; flex-shrink: 0;
    }
    .myai-qp-arrow:hover { background: #f1f5f9; }

    /* Messages */
    .myai-messages {
      flex: 1; overflow-y: auto; padding: 14px; background: #f8fafc;
      display: flex; flex-direction: column; gap: 12px;
    }
    .myai-msg { display: flex; gap: 8px; align-items: flex-end; max-width: 100%; }
    .myai-msg.user { justify-content: flex-end; }
    .myai-msg-avatar {
      width: 26px; height: 26px; border-radius: 8px; flex-shrink: 0;
      background: linear-gradient(135deg, var(--myai-primary) 0%, var(--myai-dark) 100%);
      color: #ffffff; font-size: 10px; font-weight: 700;
      display: flex; align-items: center; justify-content: center;
    }
    .myai-bubble-col { max-width: 84%; display: flex; flex-direction: column; gap: 3px; min-width: 0; }
    .myai-msg.user .myai-bubble-col { align-items: flex-end; }
    .myai-bubble {
      padding: 10px 13px; border-radius: 14px; font-size: 13px; line-height: 1.55;
      word-break: break-word; overflow-wrap: anywhere;
    }
    .myai-msg.user .myai-bubble {
      background: linear-gradient(135deg, var(--myai-primary) 0%, var(--myai-dark) 100%);
      color: #ffffff; border-bottom-right-radius: 4px; white-space: pre-wrap;
    }
    .myai-msg.bot .myai-bubble {
      background: #ffffff; color: #1e293b; border: 1px solid #e2e8f0;
      border-bottom-left-radius: 4px; box-shadow: 0 2px 6px rgba(15,23,42,0.04);
    }
    .myai-bubble p { margin: 0 0 7px; }
    .myai-bubble p:last-child { margin-bottom: 0; }
    .myai-h { font-weight: 700; font-size: 13.5px; color: #0f172a; margin: 8px 0 4px; }
    .myai-list { margin: 4px 0 8px 18px; padding: 0; }
    .myai-list li { margin-bottom: 3px; }
    .myai-code {
      background: #f1f5f9; color: #0f172a; padding: 1px 4px; border-radius: 4px;
      font-family: ui-monospace, Menlo, monospace; font-size: 11.5px;
    }
    .myai-pre {
      background: #0f172a; color: #e2e8f0; padding: 9px; border-radius: 8px;
      overflow-x: auto; font-size: 11.5px; margin: 6px 0;
    }
    .myai-table-wrap { overflow-x: auto; margin: 6px 0; }
    .myai-table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
    .myai-table th, .myai-table td {
      border: 1px solid #e2e8f0; padding: 4px 7px; text-align: left;
    }
    .myai-table th { background: #f1f5f9; font-weight: 600; }

    .myai-meta {
      display: flex; align-items: center; gap: 8px; font-size: 10px; color: #94a3b8; padding: 0 2px;
    }
    .myai-copy-btn {
      background: none; border: 1px solid #e2e8f0; border-radius: 5px;
      color: #64748b; font-size: 10px; padding: 1px 6px; cursor: pointer;
    }
    .myai-copy-btn:hover { background: #f1f5f9; color: #0f172a; }

    /* Composer */
    .myai-composer {
      padding: 10px 12px 6px; background: #ffffff; border-top: 1px solid #e2e8f0;
      display: flex; gap: 8px; align-items: flex-end; flex-shrink: 0;
    }
    .myai-input {
      flex: 1; border: 1px solid #cbd5e1 !important; border-radius: 12px !important;
      padding: 9px 12px !important; font-family: inherit !important; font-size: 13px !important; color: #0f172a !important;
      resize: none; max-height: 96px; min-height: 38px; outline: none !important; background: #f8fafc !important;
    }
    .myai-input:focus { border-color: var(--myai-accent) !important; background: #ffffff !important; }
    .myai-send {
      width: 38px; height: 38px; border-radius: 11px !important; border: none !important; padding: 0 !important;
      background: linear-gradient(135deg, var(--myai-primary) 0%, var(--myai-accent) 100%) !important;
      color: #ffffff !important; font-size: 15px; font-weight: 700; cursor: pointer; flex-shrink: 0;
      display: flex; align-items: center; justify-content: center;
    }
    .myai-send:disabled { opacity: 0.45; cursor: not-allowed; }
    .myai-footer-note {
      background: #ffffff; text-align: center; font-size: 10px; color: #94a3b8;
      padding: 0 12px 8px; flex-shrink: 0;
    }
  `;
  document.head.appendChild(style);

  const root = document.createElement("div");
  root.id = "myai-widget-root";
  root.innerHTML = `
    <div id="myai-panel" class="myai-hidden">
      <div class="myai-header">
        <div class="myai-header-left">
          <div class="myai-logo">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/>
            </svg>
          </div>
          <div class="myai-title-wrap">
            <div class="myai-title-row">
              <span class="myai-title" id="myai-title"></span>
              <span class="myai-online-pill">ONLINE</span>
            </div>
            <div class="myai-subtitle" id="myai-subtitle"></div>
          </div>
        </div>
        <div class="myai-header-actions">
          <button class="myai-hbtn" id="myai-clear" title="Bersihkan Riwayat">🗑</button>
          <button class="myai-hbtn" id="myai-close" title="Tutup">✕</button>
        </div>
      </div>
      <div class="myai-ctx-bar">
        <span class="myai-ctx-dot"></span>
        <span id="myai-ctx-text"></span>
      </div>
      <div class="myai-qp-wrap" id="myai-qp-wrap">
        <div class="myai-qp-head">
          <span>⚡ QUICK PROMPTS</span>
          <span>Bisa digeser • Slide →</span>
        </div>
        <div class="myai-qp-row">
          <button class="myai-qp-arrow" id="myai-qp-prev" type="button">‹</button>
          <div class="myai-qp-scroll" id="myai-qp-scroll"></div>
          <button class="myai-qp-arrow" id="myai-qp-next" type="button">›</button>
        </div>
      </div>
      <div class="myai-messages" id="myai-messages"></div>
      <div class="myai-composer">
        <textarea class="myai-input" id="myai-input" rows="1"></textarea>
        <button class="myai-send" id="myai-send" type="button">➤</button>
      </div>
      <div class="myai-footer-note" id="myai-footer"></div>
    </div>
    <button id="myai-fab" type="button" aria-label="Buka Chat AI">
      <span class="myai-fab-dot"></span>
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/>
      </svg>
    </button>
  `;
  document.body.appendChild(root);

  const panel = document.getElementById("myai-panel");
  const fab = document.getElementById("myai-fab");
  const closeBtn = document.getElementById("myai-close");
  const clearBtn = document.getElementById("myai-clear");
  const titleEl = document.getElementById("myai-title");
  const subtitleEl = document.getElementById("myai-subtitle");
  const ctxEl = document.getElementById("myai-ctx-text");
  const qpWrap = document.getElementById("myai-qp-wrap");
  const qpScroll = document.getElementById("myai-qp-scroll");
  const qpPrev = document.getElementById("myai-qp-prev");
  const qpNext = document.getElementById("myai-qp-next");
  const messagesEl = document.getElementById("myai-messages");
  const inputEl = document.getElementById("myai-input");
  const sendEl = document.getElementById("myai-send");
  const footerEl = document.getElementById("myai-footer");

  const storageKey = `myai_widget_chat_${apiKey || "default"}`;
  let history = [];
  let savedMessages = [];
  let isProcessing = false;

  function applyConfig(cfg) {
    Object.assign(config, cfg || {});
    const preset = THEME_PRESETS[config.theme];
    const primary = config.theme === "custom" ? config.primary_color : (preset ? preset.primary : config.primary_color);
    const accent = config.theme === "custom" ? config.accent_color : (preset ? preset.accent : config.accent_color);
    root.style.setProperty("--myai-primary", primary || "#064e3b");
    root.style.setProperty("--myai-accent", accent || "#10b981");
    root.classList.toggle("myai-pos-left", config.position === "left");

    titleEl.textContent = config.title;
    subtitleEl.textContent = config.subtitle;
    ctxEl.textContent = pageContext;
    inputEl.placeholder = config.placeholder;
    footerEl.textContent = footerNote;

    qpScroll.innerHTML = "";
    const prompts = Array.isArray(config.quick_prompts) ? config.quick_prompts : [];
    qpWrap.style.display = prompts.length > 0 ? "block" : "none";
    prompts.forEach((p) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "myai-qp-chip";
      chip.textContent = p;
      chip.onclick = () => sendMessage(p);
      qpScroll.appendChild(chip);
    });
  }

  function loadHistory() {
    try {
      const raw = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (raw && Array.isArray(raw.saved)) {
        savedMessages = raw.saved;
        history = raw.history || [];
      }
    } catch { savedMessages = []; history = []; }
  }

  function saveHistory() {
    localStorage.setItem(storageKey, JSON.stringify({
      saved: savedMessages.slice(-40),
      history: history.slice(-20),
    }));
  }

  function appendMessage(role, htmlOrText, timeStr, rawCopyText) {
    const row = document.createElement("div");
    row.className = `myai-msg ${role}`;
    if (role === "bot") {
      row.innerHTML = `
        <div class="myai-msg-avatar">AI</div>
        <div class="myai-bubble-col">
          <div class="myai-bubble">${htmlOrText}</div>
          <div class="myai-meta"><span>${escapeHtml(timeStr)}</span></div>
        </div>
      `;
      if (rawCopyText !== undefined) {
        const meta = row.querySelector(".myai-meta");
        const cbtn = document.createElement("button");
        cbtn.type = "button";
        cbtn.className = "myai-copy-btn";
        cbtn.textContent = "Salin";
        cbtn.onclick = async () => {
          await navigator.clipboard.writeText(rawCopyText);
          cbtn.textContent = "Tersalin";
          setTimeout(() => (cbtn.textContent = "Salin"), 1400);
        };
        meta.appendChild(cbtn);
      }
    } else {
      row.innerHTML = `
        <div class="myai-bubble-col">
          <div class="myai-bubble"></div>
          <div class="myai-meta"><span>${escapeHtml(timeStr)}</span></div>
        </div>
      `;
      row.querySelector(".myai-bubble").textContent = htmlOrText;
    }
    messagesEl.appendChild(row);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return row;
  }

  function renderChat() {
    messagesEl.innerHTML = "";
    if (savedMessages.length === 0) {
      appendMessage("bot", formatReplyHtml(config.welcome_message), nowTimeStr());
      return;
    }
    savedMessages.forEach((m) => {
      if (m.role === "user") appendMessage("user", m.text, m.time);
      else appendMessage("bot", formatReplyHtml(m.text), m.time, m.text);
    });
  }

  async function sendMessage(textOverride) {
    if (isProcessing) return;
    const text = (textOverride !== undefined ? textOverride : inputEl.value).trim();
    if (!text) return;
    if (textOverride === undefined) {
      inputEl.value = "";
      inputEl.style.height = "auto";
    }

    const tNow = nowTimeStr();
    appendMessage("user", text, tNow);
    history.push({ role: "user", content: text });
    savedMessages.push({ role: "user", text, time: tNow });
    saveHistory();

    const botRow = appendMessage("bot", '<p style="color:#64748b;font-size:12px;">⏳ Memproses...</p>', nowTimeStr());
    const bubble = botRow.querySelector(".myai-bubble");
    const meta = botRow.querySelector(".myai-meta");

    isProcessing = true;
    sendEl.disabled = true;

    try {
      const headers = { "Content-Type": "application/json" };
      if (apiKey) headers["X-API-Key"] = apiKey;

      const useStream = chatUrl.endsWith("/v1/chat");
      const targetUrl = useStream ? `${apiBase}/v1/chat/stream` : chatUrl;
      const res = await fetch(targetUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({ messages: history.slice(-10) }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || errData.message || `HTTP ${res.status}`);
      }

      let finalReply = "";
      if (useStream && res.body && res.headers.get("content-type")?.includes("text/event-stream")) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        let streamedText = "";
        let currentEvent = "message";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const lines = buf.split(/\r?\n/);
          buf = lines.pop() || "";
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line) { currentEvent = "message"; continue; }
            if (line.startsWith("event:")) currentEvent = line.slice(6).trim();
            else if (line.startsWith("data:")) {
              const payload = JSON.parse(line.slice(5).trim() || "{}");
              if (currentEvent === "status" && !streamedText) {
                bubble.innerHTML = `<p style="color:#64748b;font-size:12px;">⏳ ${escapeHtml(payload.text || "Memproses...")}</p>`;
              } else if (currentEvent === "delta" && payload.text) {
                streamedText += payload.text;
                bubble.innerHTML = formatReplyHtml(streamedText);
                messagesEl.scrollTop = messagesEl.scrollHeight;
              } else if (currentEvent === "error") {
                throw new Error(payload.detail || "Terjadi kesalahan streaming");
              } else if (currentEvent === "done") {
                finalReply = payload.reply || streamedText;
              }
            }
          }
        }
        if (!finalReply) finalReply = streamedText;
      } else {
        const data = await res.json();
        finalReply = data.reply || "";
      }

      bubble.innerHTML = formatReplyHtml(finalReply);
      const cbtn = document.createElement("button");
      cbtn.type = "button";
      cbtn.className = "myai-copy-btn";
      cbtn.textContent = "Salin";
      cbtn.onclick = async () => {
        await navigator.clipboard.writeText(finalReply);
        cbtn.textContent = "Tersalin";
        setTimeout(() => (cbtn.textContent = "Salin"), 1400);
      };
      meta.appendChild(cbtn);

      history.push({ role: "assistant", content: finalReply });
      savedMessages.push({ role: "bot", text: finalReply, time: nowTimeStr() });
      saveHistory();
    } catch (err) {
      bubble.innerHTML = `<p style="color:#dc2626;">Maaf, terjadi gangguan: ${escapeHtml(err.message)}</p>`;
    } finally {
      isProcessing = false;
      sendEl.disabled = false;
      messagesEl.scrollTop = messagesEl.scrollHeight;
      inputEl.focus();
    }
  }

  fab.onclick = () => {
    panel.classList.toggle("myai-hidden");
    if (!panel.classList.contains("myai-hidden")) inputEl.focus();
  };
  closeBtn.onclick = () => panel.classList.add("myai-hidden");
  clearBtn.onclick = () => {
    history = [];
    savedMessages = [];
    saveHistory();
    renderChat();
  };
  qpPrev.onclick = () => { qpScroll.scrollLeft -= 160; };
  qpNext.onclick = () => { qpScroll.scrollLeft += 160; };
  sendEl.onclick = () => sendMessage();
  inputEl.addEventListener("input", () => {
    inputEl.style.height = "auto";
    inputEl.style.height = Math.min(inputEl.scrollHeight, 96) + "px";
  });
  inputEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  applyConfig(config);
  loadHistory();
  renderChat();

  if (apiKey) {
    fetch(`${apiBase}/v1/widget/config`, { headers: { "X-API-Key": apiKey } })
      .then((r) => (r.ok ? r.json() : null))
      .then((remoteCfg) => {
        if (remoteCfg) {
          applyConfig(remoteCfg);
          if (savedMessages.length === 0) renderChat();
        }
      })
      .catch(() => {});
  }
})();
