(() => {
  const scriptEl = document.currentScript;
  const apiBase =
    (scriptEl && scriptEl.dataset.apiBase) ||
    (scriptEl && scriptEl.src ? new URL(scriptEl.src, window.location.href).origin : window.location.origin);
  const chatUrl = (scriptEl && scriptEl.dataset.chatUrl) || `${apiBase}/v1/chat`;
  const configUrl = (scriptEl && scriptEl.dataset.configUrl) || `${apiBase}/v1/widget/config`;
  const feedbackUrl = (scriptEl && scriptEl.dataset.feedbackUrl) || `${apiBase}/v1/feedback`;
  const tokenUrl = (scriptEl && scriptEl.dataset.tokenUrl) || "";
  const apiKey = (scriptEl && scriptEl.dataset.apiKey) || (scriptEl && (scriptEl.dataset.chatUrl || tokenUrl) ? "" : "demo-key-123");
  const userToken = (scriptEl && scriptEl.dataset.userToken) || "";
  let sessionToken = "";
  let sessionTokenFetchedAt = 0;

  async function getAuthHeaders(forceRefresh = false) {
    const h = {};
    if (apiKey) h["X-API-Key"] = apiKey;
    if (tokenUrl) {
      const stale = !sessionToken || (Date.now() - sessionTokenFetchedAt > 240000);
      if (forceRefresh || stale) {
        const tr = await fetch(tokenUrl, { credentials: "same-origin", cache: "no-store" });
        if (tr.ok) {
          const td = await tr.json().catch(() => ({}));
          if (td && td.token) {
            sessionToken = td.token;
            sessionTokenFetchedAt = Date.now();
          }
        }
      }
      if (sessionToken) h["Authorization"] = `Bearer ${sessionToken}`;
    }
    return h;
  }
  const userContext = (!userToken && scriptEl && (scriptEl.dataset.userId || scriptEl.dataset.userName || scriptEl.dataset.userRole || scriptEl.dataset.userPermissions))
    ? {
        user_id: scriptEl.dataset.userId || "",
        user_name: scriptEl.dataset.userName || "",
        user_role: scriptEl.dataset.userRole || "",
        permissions: scriptEl.dataset.userPermissions || "",
      }
    : null;

  const config = {
    title: (scriptEl && scriptEl.dataset.title) || "My AI Assistant",
    subtitle: (scriptEl && scriptEl.dataset.subtitle) || "Smart Data & Knowledge Copilot",
    theme: "emerald",
    primary_color: "#064e3b",
    accent_color: (scriptEl && scriptEl.dataset.accent) || "#10b981",
    position: (scriptEl && scriptEl.dataset.position) || "right",
    welcome_message:
      (scriptEl && scriptEl.dataset.welcome) ||
      "Halo! Ada yang bisa saya bantu terkait data dan SOP operasional?",
    placeholder: (scriptEl && scriptEl.dataset.placeholder) || "Tanyakan stok, analitik pembelian, atau SOP...",
    quick_prompts: (scriptEl && scriptEl.dataset.prompts)
      ? scriptEl.dataset.prompts.split("|").map((s) => s.trim()).filter(Boolean)
      : ["Tampilkan 3 PO terbaru", "Tampilkan 3 PR pending", "Cek sisa stok barang", "Apa alur pengadaan?"],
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

  async function copyText(str) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(str);
      return;
    }
    const ta = document.createElement("textarea");
    ta.value = str;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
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
    let inUl = false, inOl = false, tableHeaders = null;

    const closeLists = () => {
      if (inUl) { out.push("</ul>"); inUl = false; }
      if (inOl) { out.push("</ol>"); inOl = false; }
    };
    const closeTable = () => {
      tableHeaders = null;
    };
    const inlineFmt = (s) => {
      let r = escapeHtml(s);
      r = r.replace(/`([^`]+)`/g, (_, c) => `<code class="myai-code">${c}</code>`);
      r = r.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
      r = r.replace(/\*([^*]+)\*/g, "<em>$1</em>");
      return r;
    };

    const formatBadgeValue = (val) => {
      const low = val.trim().toLowerCase();
      if (/^(approved|posted|closed|selesai|done|lunas|aktif|ready|ok)$/.test(low)) {
        return `<span class="myai-badge myai-badge-ok">${inlineFmt(val)}</span>`;
      }
      if (/^(new|edit|process|pending|menunggu|draft|proses|partial)$/.test(low)) {
        return `<span class="myai-badge myai-badge-warn">${inlineFmt(val)}</span>`;
      }
      if (/^(menipis|habis|kosong|rejected|disapproved|batal|canceled|cancelled|deleted|inactive|nonaktif)$/.test(low)) {
        return `<span class="myai-badge myai-badge-err">${inlineFmt(val)}</span>`;
      }
      return inlineFmt(val);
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
        if (!tableHeaders) {
          tableHeaders = cells;
        } else {
          const cardTitle = cells[0] || "-";
          const rowsHtml = [];
          for (let ci = 1; ci < cells.length; ci++) {
            const label = tableHeaders[ci] || `Kolom ${ci + 1}`;
            const val = cells[ci] || "-";
            const isLong = val.length > 32;
            rowsHtml.push(
              `<div class="${isLong ? "myai-data-kv-stack" : "myai-data-kv"}"><span class="myai-kv-k">${inlineFmt(label)}</span>` +
              `<span class="myai-kv-v">${formatBadgeValue(val)}</span></div>`
            );
          }
          out.push(
            `<div class="myai-data-card"><div class="myai-data-card-title">${inlineFmt(cardTitle)}</div>${rowsHtml.join("")}</div>`
          );
        }
        continue;
      } else {
        closeTable();
      }

      const renderCardRow = (itemText) => {
        const kvMatch = itemText.match(/^\*\*([^*:]+):?\*\*\s*:?\s+(.+)$/) || itemText.match(/^([^:]{2,36}):\s+(.+)$/);
        if (kvMatch) {
          const k = kvMatch[1].replace(/:$/, "").trim();
          const v = kvMatch[2].trim();
          const isLong = v.length > 32;
          return `<div class="${isLong ? "myai-data-kv-stack" : "myai-data-kv"}"><span class="myai-kv-k">${inlineFmt(k)}</span>` +
            `<span class="myai-kv-v">${formatBadgeValue(v)}</span></div>`;
        }
        return `<div class="myai-data-line">${inlineFmt(itemText)}</div>`;
      };
      const isBulletLine = (idx) => idx < lines.length && /^\s*[-*]\s+/.test(lines[idx]);
      const getSectionTitle = (line) => {
        const h3 = line.match(/^###\s+(.+)$/);
        if (h3) return h3[1];
        const bBullet = line.match(/^[-*]\s+\*\*([^*]+)\*\*\s*:?\s*$/);
        if (bBullet) return bBullet[1].replace(/:$/, "").trim();
        const bLine = line.match(/^\*\*([^*]+)\*\*\s*:?\s*$/);
        if (bLine) return bLine[1].replace(/:$/, "").trim();
        return null;
      };

      // Data / Comparison Card: ### Title, **Title:**, or - **Title:** followed by bullet lines
      const cardTitle = getSectionTitle(trimmed);
      if (cardTitle && isBulletLine(i + 1)) {
        closeLists();
        const rowsHtml = [];
        while (isBulletLine(i + 1)) {
          const nextTrimmed = lines[i + 1].trim();
          if (getSectionTitle(nextTrimmed)) break;
          i++;
          rowsHtml.push(renderCardRow(nextTrimmed.replace(/^[-*]\s+/, "")));
        }
        out.push(
          `<div class="myai-data-card"><div class="myai-data-card-title">${inlineFmt(cardTitle)}</div>${rowsHtml.join("")}</div>`
        );
        continue;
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
        if (!inUl) { out.push('<ul class="myai-list myai-ul">'); inUl = true; }
        out.push(`<li>${inlineFmt(ulMatch[1])}</li>`);
        continue;
      }
      const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
      if (olMatch) {
        if (inUl) { out.push("</ul>"); inUl = false; }
        if (!inOl) { out.push('<ol class="myai-list myai-ol">'); inOl = true; }
        out.push(`<li>${inlineFmt(olMatch[1])}</li>`);
        continue;
      }
      closeLists();
      out.push(`<p>${inlineFmt(trimmed)}</p>`);
    }
    closeLists(); closeTable();
    return out.join("") || `<p>${escapeHtml(text)}</p>`;
  }

  const SPARKLE_SVG = `
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 2L14.5 8.6L21 11L14.5 13.4L12 20L9.5 13.4L3 11L9.5 8.6L12 2Z" fill="#34d399"/>
      <circle cx="12" cy="11" r="2" fill="#ffffff"/>
    </svg>
  `;

  const USER_SVG = `
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
      <circle cx="12" cy="7" r="4"></circle>
    </svg>
  `;

  const oldStyle = document.getElementById("myai-widget-styles");
  if (oldStyle) oldStyle.remove();

  const style = document.createElement("style");
  style.id = "myai-widget-styles";
  style.textContent = `
    #myai-widget-root {
      --myai-primary: #064e3b;
      --myai-accent: #10b981;
      --myai-dark: #0f172a;
      position: fixed;
      bottom: 24px;
      right: 24px;
      z-index: 99990;
      font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }
    #myai-widget-root.myai-pos-left { right: auto; left: 24px; }
    #myai-widget-root * { box-sizing: border-box; }

    /* 1. FAB */
    #myai-fab {
      position: relative;
      width: 60px;
      height: 60px;
      border-radius: 20px !important;
      background: linear-gradient(135deg, var(--myai-primary) 0%, var(--myai-dark) 100%) !important;
      color: #ffffff !important;
      border: 1px solid rgba(52, 211, 153, 0.35) !important;
      box-shadow: 0 12px 30px -4px rgba(6, 78, 59, 0.45), 0 4px 12px rgba(15, 23, 42, 0.3) !important;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 0 !important;
      transition: all 0.28s cubic-bezier(0.16, 1, 0.3, 1);
      outline: none !important;
    }
    #myai-fab:hover {
      transform: translateY(-3px) scale(1.05);
      border-color: var(--myai-accent) !important;
      box-shadow: 0 16px 36px -4px rgba(16, 185, 129, 0.55), 0 6px 16px rgba(15, 23, 42, 0.4) !important;
    }
    #myai-fab:active { transform: translateY(0) scale(0.96); }
    .myai-fab-glow {
      position: absolute;
      inset: -3px;
      border-radius: 23px;
      border: 1.5px solid var(--myai-accent);
      opacity: 0.6;
      animation: myaiFabPulse 3s infinite ease-in-out;
      pointer-events: none;
    }
    @keyframes myaiFabPulse {
      0% { transform: scale(0.98); opacity: 0.7; }
      50% { transform: scale(1.15); opacity: 0; }
      100% { transform: scale(0.98); opacity: 0.7; }
    }
    .myai-fab-dot {
      position: absolute;
      top: 5px;
      right: 5px;
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: var(--myai-accent);
      border: 2px solid #0f172a;
      box-shadow: 0 0 8px var(--myai-accent);
    }

    /* 2. Chat Drawer Panel */
    #myai-panel {
      position: absolute;
      bottom: 80px;
      right: 0;
      width: 440px;
      max-width: calc(100vw - 48px);
      height: 640px;
      max-height: calc(100vh - 120px);
      background: #ffffff;
      border-radius: 20px !important;
      box-shadow: 0 25px 60px -15px rgba(15, 23, 42, 0.35), 0 0 0 1px rgba(15, 23, 42, 0.08);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      transform-origin: bottom right;
      transition: opacity 0.28s cubic-bezier(0.16, 1, 0.3, 1), transform 0.28s cubic-bezier(0.16, 1, 0.3, 1), visibility 0.28s;
    }
    #myai-widget-root.myai-pos-left #myai-panel {
      right: auto;
      left: 0;
      transform-origin: bottom left;
    }
    #myai-panel.myai-hidden {
      opacity: 0;
      transform: scale(0.88) translateY(24px);
      visibility: hidden;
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
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
      flex-shrink: 0;
    }
    .myai-header-left { display: flex; align-items: center; gap: 12px; min-width: 0; }
    .myai-avatar {
      width: 38px;
      height: 38px;
      border-radius: 12px !important;
      background: rgba(255, 255, 255, 0.08);
      border: 1px solid rgba(52, 211, 153, 0.35);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 6px;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
      flex-shrink: 0;
    }
    .myai-title-wrap { display: flex; flex-direction: column; min-width: 0; }
    .myai-title-row { display: flex; align-items: center; gap: 8px; }
    .myai-title {
      font-size: 15px;
      font-weight: 700;
      color: #ffffff;
      letter-spacing: -0.01em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .myai-status-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 9px;
      font-weight: 700;
      color: #34d399;
      background: rgba(16, 185, 129, 0.15);
      border: 1px solid rgba(52, 211, 153, 0.3);
      padding: 2px 7px;
      border-radius: 10px !important;
      letter-spacing: 0.04em;
      flex-shrink: 0;
    }
    .myai-status-pulse {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--myai-accent);
      box-shadow: 0 0 6px var(--myai-accent);
      animation: myaiStatusPulse 2s infinite;
    }
    @keyframes myaiStatusPulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.4; }
    }
    .myai-subtitle {
      font-size: 11px;
      color: #cbd5e1;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .myai-header-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
    .myai-hbtn {
      width: 30px;
      height: 30px;
      border-radius: 9px !important;
      padding: 0 !important;
      background: rgba(255, 255, 255, 0.08) !important;
      border: 1px solid rgba(255, 255, 255, 0.12) !important;
      color: #f1f5f9 !important;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: background 0.15s;
      outline: none !important;
    }
    .myai-hbtn:hover { background: rgba(255, 255, 255, 0.2) !important; }

    /* Context Banner */
    .myai-context-banner {
      background: #f8fafc;
      border-bottom: 1px solid #e2e8f0;
      padding: 7px 18px;
      font-size: 11px;
      color: #475569;
      display: flex;
      align-items: center;
      gap: 7px;
      flex-shrink: 0;
    }
    .myai-context-icon { color: var(--myai-accent); flex-shrink: 0; }
    #myai-context-text { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

    /* Quick Prompt Carousel Hub */
    .myai-templates-bar {
      background: #ffffff;
      border-bottom: 1px solid #e2e8f0;
      padding: 8px 14px 10px 14px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      user-select: none;
      flex-shrink: 0;
    }
    .myai-templates-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 2px;
    }
    .myai-templates-label {
      display: flex;
      align-items: center;
      gap: 5px;
      font-size: 10px;
      font-weight: 700;
      color: #0f172a;
      text-transform: uppercase;
      letter-spacing: 0.06em;
    }
    .myai-templates-icon { font-size: 11px; color: var(--myai-accent); }
    .myai-drag-hint {
      font-size: 9px;
      font-weight: 600;
      color: var(--myai-accent);
      background: rgba(16, 185, 129, 0.1);
      padding: 2px 7px;
      border-radius: 8px;
      letter-spacing: 0.02em;
      animation: myaiPulseHint 2s infinite ease-in-out;
    }
    @keyframes myaiPulseHint {
      0%, 100% { opacity: 0.85; transform: translateX(0); }
      50% { opacity: 1; transform: translateX(2px); }
    }
    .myai-carousel-wrap {
      position: relative;
      display: flex;
      align-items: center;
      width: 100%;
    }
    .myai-suggestions {
      display: flex;
      gap: 8px;
      overflow-x: auto;
      white-space: nowrap;
      padding: 4px 6px;
      cursor: grab;
      scroll-behavior: smooth;
      scrollbar-width: none;
      width: 100%;
    }
    .myai-suggestions::-webkit-scrollbar { display: none; }
    .myai-suggestions.is-dragging { cursor: grabbing !important; scroll-behavior: auto !important; }
    .myai-suggestions.is-dragging .myai-chip { pointer-events: none !important; }
    .myai-chip {
      font-size: 11.5px !important;
      font-weight: 500 !important;
      color: #334155 !important;
      background: #f8fafc !important;
      border: 1px solid #cbd5e1 !important;
      border-radius: 10px !important;
      padding: 6px 12px !important;
      cursor: pointer;
      flex-shrink: 0;
      transition: all 0.18s ease;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
      outline: none !important;
    }
    .myai-chip:hover {
      background: #ecfdf5 !important;
      border-color: var(--myai-accent) !important;
      color: var(--myai-primary) !important;
      transform: translateY(-1px);
    }
    .myai-scroll-btn {
      width: 24px;
      height: 24px;
      border-radius: 50% !important;
      border: 1px solid #cbd5e1 !important;
      background: #ffffff !important;
      color: #334155 !important;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      padding: 0 !important;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
      outline: none !important;
    }
    .myai-scroll-btn:hover { background: #f1f5f9 !important; }

    /* Message List */
    .myai-messages {
      flex: 1;
      overflow-y: auto;
      padding: 16px 18px;
      background: #f8fafc;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .myai-msg {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      max-width: 92%;
      position: relative;
      flex-wrap: wrap;
    }
    .myai-msg-bot { align-self: flex-start; }
    .myai-msg-user {
      align-self: flex-end;
      flex-direction: row-reverse;
      max-width: 86%;
    }
    .myai-msg-avatar {
      width: 28px;
      height: 28px;
      border-radius: 8px !important;
      background: #0f172a;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      margin-top: 2px;
      padding: 5px;
      box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
    }
    .myai-msg-user .myai-msg-avatar { background: var(--myai-primary); }
    .myai-msg-bubble {
      padding: 12px 16px;
      border-radius: 16px !important;
      font-size: 13px;
      line-height: 1.55;
      word-break: break-word;
      overflow-wrap: break-word;
      max-width: 100%;
    }
    .myai-msg-bot .myai-msg-bubble {
      background: #ffffff;
      color: #1e293b;
      border: 1px solid #e2e8f0;
      border-top-left-radius: 4px !important;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);
      flex: 1;
      min-width: 0;
    }
    .myai-msg-user .myai-msg-bubble {
      background: linear-gradient(135deg, var(--myai-primary) 0%, var(--myai-dark) 100%);
      color: #ffffff;
      border-top-right-radius: 4px !important;
      box-shadow: 0 3px 10px rgba(6, 78, 59, 0.25);
      white-space: pre-wrap;
    }
    .myai-msg-bubble p { margin: 0 0 8px 0; }
    .myai-msg-bubble p:last-child { margin-bottom: 0; }
    .myai-msg-bubble ul.myai-ul {
      list-style: none;
      margin: 6px 0 10px 0;
      padding-left: 0;
    }
    .myai-msg-bubble ul.myai-ul li {
      position: relative;
      padding-left: 16px;
      margin-bottom: 6px;
      line-height: 1.5;
    }
    .myai-msg-bubble ul.myai-ul li::before {
      content: "";
      position: absolute;
      left: 2px;
      top: 7px;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--myai-accent);
    }
    .myai-msg-bubble ol.myai-ol {
      list-style: none;
      counter-reset: myai-step;
      margin: 6px 0 10px 0;
      padding-left: 0;
    }
    .myai-msg-bubble ol.myai-ol li {
      counter-increment: myai-step;
      position: relative;
      padding-left: 26px;
      margin-bottom: 8px;
      line-height: 1.5;
    }
    .myai-msg-bubble ol.myai-ol li::before {
      content: counter(myai-step);
      position: absolute;
      left: 0;
      top: 1px;
      width: 18px;
      height: 18px;
      border-radius: 999px;
      background: #ecfdf5;
      color: var(--myai-primary);
      border: 1px solid #a7f3d0;
      font-size: 10.5px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .myai-h {
      font-weight: 700;
      font-size: 13.5px;
      color: #0f172a;
      margin: 10px 0 6px;
      padding-bottom: 4px;
      border-bottom: 1px solid #e2e8f0;
    }
    .myai-code {
      background: #f1f5f9; color: #0f172a; padding: 1px 5px; border-radius: 4px;
      font-family: ui-monospace, Menlo, monospace; font-size: 11.5px;
    }
    .myai-pre {
      background: #0f172a; color: #e2e8f0; padding: 10px; border-radius: 10px;
      overflow-x: auto; font-size: 11.5px; margin: 8px 0;
    }

    /* Tables */
    .myai-table-wrap {
      width: 100%;
      margin: 10px 0;
      overflow-x: auto;
      border-radius: 10px;
      border: 1px solid #e2e8f0;
      background: #ffffff;
      box-shadow: 0 2px 6px rgba(15, 23, 42, 0.04);
    }
    .myai-table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
    .myai-table th {
      background: #f8fafc;
      color: #475569;
      font-weight: 600;
      text-align: left;
      padding: 7px 9px;
      border-bottom: 1px solid #e2e8f0;
    }
    .myai-table td {
      padding: 7px 9px;
      border-bottom: 1px solid #f1f5f9;
      color: #1e293b;
    }
    .myai-table tr:nth-child(even) td { background: #fafafa; }
    .myai-table tr:hover td { background: #f0fdf4; }

    /* Executive Data Cards */
    .myai-data-card {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-left: 3.5px solid var(--myai-accent);
      border-radius: 10px;
      padding: 9px 12px;
      margin: 8px 0;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04);
    }
    .myai-data-card-title {
      font-size: 12.5px;
      font-weight: 700;
      color: #0f172a;
      margin-bottom: 5px;
    }
    .myai-data-kv {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      font-size: 11.8px;
      padding: 4px 0;
      border-bottom: 1px dashed #e2e8f0;
    }
    .myai-data-kv:last-child { border-bottom: none; padding-bottom: 0; }
    .myai-kv-k { color: #64748b; flex-shrink: 0; }
    .myai-kv-v { color: #0f172a; font-weight: 600; text-align: right; }
    .myai-data-kv-stack {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 6px 0;
      border-bottom: 1px dashed #e2e8f0;
    }
    .myai-data-kv-stack:last-child { border-bottom: none; padding-bottom: 0; }
    .myai-data-kv-stack .myai-kv-k {
      display: inline-block;
      align-self: flex-start;
      background: #ecfdf5;
      color: #065f46;
      border: 1px solid #a7f3d0;
      border-radius: 6px;
      padding: 1px 7px;
      font-size: 10.8px;
      font-weight: 700;
    }
    .myai-data-kv-stack .myai-kv-v {
      color: #1e293b;
      font-weight: 400;
      font-size: 12.2px;
      line-height: 1.5;
      text-align: left;
    }
    .myai-data-line { font-size: 12px; color: #334155; padding: 2px 0; }
    .myai-badge {
      display: inline-block;
      padding: 1px 7px;
      border-radius: 999px;
      font-size: 10.5px;
      font-weight: 700;
    }
    .myai-badge-ok { background: #dcfce7; color: #166534; }
    .myai-badge-warn { background: #fef3c7; color: #92400e; }
    .myai-badge-err { background: #fee2e2; color: #991b1b; }
    .myai-streaming-bar {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      margin-top: 8px;
      padding: 3px 9px;
      border-radius: 999px;
      background: #ecfdf5;
      border: 1px solid #a7f3d0;
      color: #065f46;
      font-size: 11px;
      font-weight: 600;
    }
    .myai-streaming-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #10b981;
      animation: myai-pulse 1s infinite ease-in-out;
    }
    @keyframes myai-pulse {
      0%, 100% { opacity: 0.35; transform: scale(0.85); }
      50% { opacity: 1; transform: scale(1.15); }
    }

    .myai-msg-meta {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 8px;
      padding-left: 38px;
      margin-top: -8px;
      font-size: 10px;
      color: #94a3b8;
    }
    .myai-msg-user .myai-msg-meta {
      justify-content: flex-end;
      padding-left: 0;
      padding-right: 38px;
    }
    .myai-copy-btn {
      background: #ffffff !important;
      border: 1px solid #e2e8f0 !important;
      border-radius: 6px !important;
      color: #64748b !important;
      font-size: 10px !important;
      padding: 1px 7px !important;
      cursor: pointer;
    }
    .myai-copy-btn:hover { background: #f1f5f9 !important; color: #0f172a !important; }

    /* Welcome Cards */
    .myai-welcome-cards {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 7px;
      margin-top: 8px;
    }
    .myai-welcome-card {
      background: #f8fafc !important;
      border: 1px solid #e2e8f0 !important;
      border-radius: 10px !important;
      padding: 8px 10px !important;
      text-align: left !important;
      cursor: pointer;
      display: flex;
      align-items: flex-start;
      gap: 7px;
      transition: all 0.15s;
      outline: none !important;
    }
    .myai-welcome-card:hover {
      background: #ecfdf5 !important;
      border-color: var(--myai-accent) !important;
      transform: translateY(-1px);
    }
    .myai-card-icon { font-size: 14px; line-height: 1.2; }
    .myai-card-title { font-size: 11.5px; font-weight: 600; color: #0f172a; display: block; line-height: 1.3; }

    /* Typing / Processing Animation */
    .myai-typing {
      padding: 10px 20px;
      background: #ffffff;
      border-top: 1px solid #f1f5f9;
      display: flex;
      align-items: center;
      gap: 10px;
      flex-shrink: 0;
    }
    .myai-typing-dots { display: flex; gap: 4px; }
    .myai-typing-dots span {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--myai-accent);
      animation: myaiTypingGlow 1.4s infinite ease-in-out both;
    }
    .myai-typing-dots span:nth-child(1) { animation-delay: -0.32s; }
    .myai-typing-dots span:nth-child(2) { animation-delay: -0.16s; }
    @keyframes myaiTypingGlow {
      0%, 80%, 100% { transform: scale(0.6); opacity: 0.3; }
      40% { transform: scale(1.15); opacity: 1; }
    }
    .myai-typing-text { font-size: 11.5px; color: #64748b; font-weight: 500; }

    /* Modern Input Box */
    .myai-footer {
      padding: 12px 18px 10px 18px;
      background: #ffffff;
      border-top: 1px solid #e2e8f0;
      flex-shrink: 0;
    }
    .myai-input-box {
      display: flex;
      align-items: flex-end;
      gap: 8px;
      background: #f8fafc;
      border: 1.5px solid #cbd5e1;
      border-radius: 14px !important;
      padding: 6px 8px 6px 12px;
      transition: border-color 0.15s, background 0.15s;
    }
    .myai-input-box:focus-within {
      border-color: var(--myai-accent);
      background: #ffffff;
    }
    .myai-input {
      flex: 1;
      border: none !important;
      background: transparent !important;
      padding: 4px 0 !important;
      font-family: inherit !important;
      font-size: 13px !important;
      color: #0f172a !important;
      resize: none;
      max-height: 100px;
      min-height: 24px;
      outline: none !important;
      box-shadow: none !important;
    }
    .myai-send {
      width: 34px;
      height: 34px;
      border-radius: 10px !important;
      border: none !important;
      padding: 0 !important;
      background: linear-gradient(135deg, var(--myai-primary) 0%, var(--myai-accent) 100%) !important;
      color: #ffffff !important;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      outline: none !important;
    }
    .myai-send:disabled { opacity: 0.45; cursor: not-allowed; }
    .myai-footnote {
      text-align: center;
      font-size: 10px;
      color: #94a3b8;
      margin-top: 6px;
    }
  `;
  document.head.appendChild(style);

  const oldRoot = document.getElementById("myai-widget-root");
  if (oldRoot) oldRoot.remove();

  const root = document.createElement("div");
  root.id = "myai-widget-root";
  root.innerHTML = `
    <div id="myai-panel" class="myai-hidden" role="dialog" aria-modal="true">
      <div class="myai-header">
        <div class="myai-header-left">
          <div class="myai-avatar">${SPARKLE_SVG}</div>
          <div class="myai-title-wrap">
            <div class="myai-title-row">
              <span class="myai-title" id="myai-title"></span>
              <span class="myai-status-pill"><span class="myai-status-pulse"></span>ONLINE</span>
            </div>
            <span class="myai-subtitle" id="myai-subtitle"></span>
          </div>
        </div>
        <div class="myai-header-actions">
          <button type="button" class="myai-hbtn" id="myai-clear" title="Bersihkan Percakapan">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path></svg>
          </button>
          <button type="button" class="myai-hbtn" id="myai-close" title="Tutup Drawer">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
        </div>
      </div>

      <div class="myai-context-banner">
        <svg class="myai-context-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>
        <span id="myai-context-text"></span>
      </div>

      <div class="myai-templates-bar" id="myai-qp-wrap">
        <div class="myai-templates-header">
          <div class="myai-templates-label">
            <span class="myai-templates-icon">⚡</span>
            <span>Quick Prompts</span>
          </div>
          <span class="myai-drag-hint">Bisa digeser &bull; Slide &rarr;</span>
        </div>
        <div class="myai-carousel-wrap">
          <button type="button" class="myai-scroll-btn" id="myai-qp-prev" aria-label="Geser ke Kiri">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"></polyline></svg>
          </button>
          <div class="myai-suggestions" id="myai-qp-scroll"></div>
          <button type="button" class="myai-scroll-btn" id="myai-qp-next" aria-label="Geser ke Kanan">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
          </button>
        </div>
      </div>

      <div class="myai-messages" id="myai-messages"></div>

      <div class="myai-typing" id="myai-typing" style="display: none;">
        <div class="myai-typing-dots"><span></span><span></span><span></span></div>
        <span class="myai-typing-text" id="myai-typing-text">Memproses data...</span>
      </div>

      <div class="myai-footer">
        <div class="myai-input-box">
          <textarea class="myai-input" id="myai-input" rows="1" maxlength="2000"></textarea>
          <button type="button" class="myai-send" id="myai-send" title="Kirim Pesan">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <line x1="22" y1="2" x2="11" y2="13"></line>
              <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
            </svg>
          </button>
        </div>
        <div class="myai-footnote" id="myai-footer"></div>
      </div>
    </div>

    <button id="myai-fab" type="button" aria-label="Buka Smart Assistant">
      <span class="myai-fab-glow"></span>
      <span class="myai-fab-open-icon">${SPARKLE_SVG}</span>
      <span class="myai-fab-close-icon" style="display:none;">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
      </span>
      <span class="myai-fab-dot"></span>
    </button>
  `;
  document.body.appendChild(root);

  const panel = document.getElementById("myai-panel");
  const fab = document.getElementById("myai-fab");
  const fabOpenIcon = fab.querySelector(".myai-fab-open-icon");
  const fabCloseIcon = fab.querySelector(".myai-fab-close-icon");
  const closeBtn = document.getElementById("myai-close");
  const clearBtn = document.getElementById("myai-clear");
  const titleEl = document.getElementById("myai-title");
  const subtitleEl = document.getElementById("myai-subtitle");
  const ctxEl = document.getElementById("myai-context-text");
  const qpWrap = document.getElementById("myai-qp-wrap");
  const qpScroll = document.getElementById("myai-qp-scroll");
  const qpPrev = document.getElementById("myai-qp-prev");
  const qpNext = document.getElementById("myai-qp-next");
  const messagesEl = document.getElementById("myai-messages");
  const typingEl = document.getElementById("myai-typing");
  const typingTextEl = document.getElementById("myai-typing-text");
  const inputEl = document.getElementById("myai-input");
  const sendEl = document.getElementById("myai-send");
  const footerEl = document.getElementById("myai-footer");

  const storageKey = `myai_widget_chat_${apiKey || "default"}`;
  let history = [];
  let savedMessages = [];
  let isProcessing = false;

  function setPanelOpen(open) {
    panel.classList.toggle("myai-hidden", !open);
    fabOpenIcon.style.display = open ? "none" : "flex";
    fabCloseIcon.style.display = open ? "flex" : "none";
    if (open) inputEl.focus();
  }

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
    qpWrap.style.display = prompts.length > 0 ? "flex" : "none";
    prompts.forEach((p) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "myai-chip";
      chip.textContent = p;
      chip.onclick = () => {
        if (hasDragged) return;
        sendMessage(p);
      };
      qpScroll.appendChild(chip);
    });
  }

  // Drag-to-scroll on Quick Prompts carousel (only engage after 6px drag so normal clicks work)
  let isDragging = false, hasDragged = false, startX = 0, scrollLeftStart = 0;
  qpScroll.addEventListener("mousedown", (e) => {
    isDragging = true;
    hasDragged = false;
    startX = e.pageX - qpScroll.offsetLeft;
    scrollLeftStart = qpScroll.scrollLeft;
  });
  window.addEventListener("mouseup", () => {
    isDragging = false;
    qpScroll.classList.remove("is-dragging");
    setTimeout(() => { hasDragged = false; }, 0);
  });
  qpScroll.addEventListener("mousemove", (e) => {
    if (!isDragging) return;
    const x = e.pageX - qpScroll.offsetLeft;
    if (Math.abs(x - startX) > 6) {
      hasDragged = true;
      qpScroll.classList.add("is-dragging");
      e.preventDefault();
      qpScroll.scrollLeft = scrollLeftStart - (x - startX) * 1.4;
    }
  });

  function todayDateStr() {
    const d = new Date();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${mm}-${dd}`;
  }

  function loadHistory() {
    try {
      const raw = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (raw && raw.date && raw.date !== todayDateStr()) {
        localStorage.removeItem(storageKey);
        savedMessages = [];
        history = [];
        return;
      }
      if (raw && Array.isArray(raw.saved)) {
        savedMessages = raw.saved;
        history = raw.history || [];
      }
    } catch { savedMessages = []; history = []; }
  }

  function saveHistory() {
    localStorage.setItem(storageKey, JSON.stringify({
      date: todayDateStr(),
      saved: savedMessages.slice(-40),
      history: history.slice(-20),
    }));
  }

  function attachBotActions(meta, rawText, questionText) {
    const cbtn = document.createElement("button");
    cbtn.type = "button";
    cbtn.className = "myai-copy-btn";
    cbtn.textContent = "Salin";
    cbtn.onclick = async () => {
      await copyText(rawText);
      cbtn.textContent = "Tersalin";
      setTimeout(() => (cbtn.textContent = "Salin"), 1400);
    };
    meta.appendChild(cbtn);

    if ((apiKey || tokenUrl || (scriptEl && scriptEl.dataset.feedbackUrl)) && questionText) {
      ["up", "down"].forEach((rating) => {
        const fb = document.createElement("button");
        fb.type = "button";
        fb.className = "myai-copy-btn";
        fb.textContent = rating === "up" ? "👍" : "👎";
        fb.title = rating === "up" ? "Jawaban membantu" : "Kurang tepat (laporkan ke Admin)";
        fb.onclick = async () => {
          fb.disabled = true;
          try {
            const authH = await getAuthHeaders();
            await fetch(feedbackUrl, {
              method: "POST",
              headers: { "Content-Type": "application/json", ...authH },
              body: JSON.stringify({ question: questionText, reply: rawText, rating }),
            });
            fb.textContent = rating === "up" ? "👍 Makasih" : "👎 Tercatat";
          } catch { fb.disabled = false; }
        };
        meta.appendChild(fb);
      });
    }
  }

  function appendMessage(role, htmlOrText, timeStr, rawCopyText, questionText) {
    const row = document.createElement("div");
    row.className = `myai-msg myai-msg-${role}`;
    const avatarSvg = role === "bot" ? SPARKLE_SVG : USER_SVG;
    row.innerHTML = `
      <div class="myai-msg-avatar">${avatarSvg}</div>
      <div class="myai-msg-bubble"></div>
      <div class="myai-msg-meta"><span>${escapeHtml(timeStr)}</span></div>
    `;
    const bubble = row.querySelector(".myai-msg-bubble");
    const meta = row.querySelector(".myai-msg-meta");
    if (role === "bot") {
      bubble.innerHTML = htmlOrText;
      if (rawCopyText !== undefined) {
        attachBotActions(meta, rawCopyText, questionText);
      }
    } else {
      bubble.textContent = htmlOrText;
    }
    messagesEl.appendChild(row);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return row;
  }

  function renderWelcome() {
    messagesEl.innerHTML = "";
    const prompts = (config.quick_prompts || []).slice(0, 4);
    const icons = ["📦", "📊", "📑", "⏳"];
    const cardsHtml = prompts.length
      ? `<div class="myai-welcome-cards">${prompts.map((p, idx) =>
          `<button type="button" class="myai-welcome-card" data-prompt="${escapeHtml(p)}">
            <span class="myai-card-icon">${icons[idx % icons.length]}</span>
            <span class="myai-card-title">${escapeHtml(p)}</span>
          </button>`
        ).join("")}</div>`
      : "";
    const row = appendMessage(
      "bot",
      `<p><strong>${escapeHtml(config.welcome_message)}</strong></p>${cardsHtml}`,
      "Sekarang"
    );
    row.querySelectorAll(".myai-welcome-card").forEach((btn) => {
      btn.onclick = () => sendMessage(btn.getAttribute("data-prompt"));
    });
  }

  function renderChat() {
    messagesEl.innerHTML = "";
    if (savedMessages.length === 0) {
      renderWelcome();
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

    typingTextEl.textContent = "Memproses data...";
    typingEl.style.display = "flex";
    isProcessing = true;
    sendEl.disabled = true;

    let botRow = null;
    let bubble = null;
    let meta = null;

    try {
      const authH = await getAuthHeaders();
      const headers = { "Content-Type": "application/json", ...authH };

      const useStream = chatUrl.endsWith("/v1/chat") || /stream/i.test(chatUrl) || Boolean(scriptEl && scriptEl.dataset.chatUrl);
      const targetUrl = chatUrl.endsWith("/v1/chat") ? `${apiBase}/v1/chat/stream` : chatUrl;
      const reqBody = JSON.stringify(
        userToken
          ? { messages: history.slice(-10), user_token: userToken }
          : userContext
            ? { messages: history.slice(-10), user_context: userContext }
            : { messages: history.slice(-10) }
      );
      let res = await fetch(targetUrl, { method: "POST", headers, body: reqBody });
      if (res.status === 401 && tokenUrl) {
        const refreshedH = await getAuthHeaders(true);
        res = await fetch(targetUrl, { method: "POST", headers: { "Content-Type": "application/json", ...refreshedH }, body: reqBody });
      }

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
              let payload = {};
              try { payload = JSON.parse(line.slice(5).trim() || "{}"); } catch { continue; }
              if (currentEvent === "status" && !streamedText) {
                typingTextEl.textContent = payload.text || "Memproses data...";
              } else if (currentEvent === "delta" && payload.text) {
                if (!botRow) {
                  typingEl.style.display = "none";
                  botRow = appendMessage("bot", "", nowTimeStr());
                  bubble = botRow.querySelector(".myai-msg-bubble");
                  meta = botRow.querySelector(".myai-msg-meta");
                }
                streamedText += payload.text;
                bubble.innerHTML = formatReplyHtml(streamedText) +
                  '<div class="myai-streaming-bar"><span class="myai-streaming-dot"></span><span>Menyusun jawaban...</span></div>';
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

      typingEl.style.display = "none";
      if (!botRow) {
        botRow = appendMessage("bot", formatReplyHtml(finalReply), nowTimeStr(), finalReply, text);
      } else {
        bubble.innerHTML = formatReplyHtml(finalReply);
        attachBotActions(meta, finalReply, text);
      }

      history.push({ role: "assistant", content: finalReply });
      savedMessages.push({ role: "bot", text: finalReply, time: nowTimeStr() });
      saveHistory();
    } catch (err) {
      typingEl.style.display = "none";
      appendMessage("bot", `<p style="color:#991b1b;">Maaf, terjadi gangguan: ${escapeHtml(err.message)}</p>`, nowTimeStr());
    } finally {
      typingEl.style.display = "none";
      isProcessing = false;
      sendEl.disabled = false;
      messagesEl.scrollTop = messagesEl.scrollHeight;
      inputEl.focus();
    }
  }

  fab.onclick = () => setPanelOpen(panel.classList.contains("myai-hidden"));
  closeBtn.onclick = () => setPanelOpen(false);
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
    inputEl.style.height = Math.min(inputEl.scrollHeight, 100) + "px";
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

  if (apiKey || tokenUrl) {
    getAuthHeaders()
      .then((authH) => fetch(configUrl, { headers: authH }))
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
