(function () {
  const scriptEl = document.currentScript;
  const apiBase = (scriptEl && scriptEl.dataset.apiBase) || new URL(scriptEl.src).origin;
  const chatUrl = (scriptEl && scriptEl.dataset.chatUrl) || `${apiBase}/v1/chat`;
  const apiKey = (scriptEl && scriptEl.dataset.apiKey) || (scriptEl && scriptEl.dataset.chatUrl ? "" : "demo-key-123");
  const title = (scriptEl && scriptEl.dataset.title) || "My AI Assistant";
  const subtitle = (scriptEl && scriptEl.dataset.subtitle) || "Smart Data & Knowledge Copilot";
  const accent = (scriptEl && scriptEl.dataset.accent) || "#4f46e5";
  const pageContext =
    (scriptEl && scriptEl.dataset.context) ||
    (document.title ? document.title.trim() : "") ||
    window.location.pathname;
  const footerNote =
    (scriptEl && scriptEl.dataset.footer) || `${title} • Smart Data & Knowledge Copilot`;

  const defaultPrompts = [
    "Tampilkan 3 nama supplier",
    "Tampilkan 3 PO terbaru",
    "Cek sisa stok barang",
    "Apa saja yang bisa kamu bantu?",
  ];

  const defaultCapabilities = [
    { icon: "📦", title: "Cek Data & Stok", desc: "Cari item, stok gudang, atau katalog", prompt: "Cek sisa stok barang" },
    { icon: "💰", title: "Cek Harga & PO", desc: "Harga beli terakhir & status transaksi", prompt: "Tampilkan 3 PO terbaru" },
    { icon: "🏢", title: "Info Supplier / Mitra", desc: "Daftar vendor & data master", prompt: "Tampilkan 3 nama supplier" },
    { icon: "💡", title: "Tanya Panduan", desc: "Ringkasan SOP & tanya-jawab umum", prompt: "Apa saja yang bisa kamu bantu?" },
  ];

  function parseJsonDataset(raw, fallback) {
    if (!raw) return fallback;
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) && parsed.length ? parsed : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function parsePromptsDataset(raw, fallback) {
    if (!raw) return fallback;
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length) return parsed;
    } catch (_) {
      if (raw.includes("|")) {
        const items = raw.split("|").map((s) => s.trim()).filter(Boolean);
        if (items.length) return items;
      }
    }
    return fallback;
  }

  const quickPrompts = parsePromptsDataset(scriptEl && scriptEl.dataset.prompts, defaultPrompts);
  const capabilities = parseJsonDataset(scriptEl && scriptEl.dataset.capabilities, defaultCapabilities);
  const storageKey = `myai_chat_${apiKey}`;
  const history = [];
  let savedMessages = [];
  let isProcessing = false;

  function todayDateKey() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function loadDailyChat() {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.date !== todayDateKey() || !Array.isArray(parsed.messages)) {
        localStorage.removeItem(storageKey);
        return;
      }
      savedMessages = parsed.messages;
      for (const m of savedMessages) {
        history.push({ role: m.role === "user" ? "user" : "assistant", content: m.text });
      }
    } catch (_) {
      localStorage.removeItem(storageKey);
    }
  }

  function saveDailyChat() {
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({ date: todayDateKey(), messages: savedMessages.slice(-40) })
      );
    } catch (_) {}
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatInline(text) {
    return text
      .replace(/`([^`]+)`/g, '<code class="myai-code">$1</code>')
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^\w*])\*([^*\n]+?)\*(?!\*)/g, "$1<em>$2</em>");
  }

  function renderStatusBadge(label, value) {
    if (!/status/i.test(label)) {
      if (/kode|code|nomor|no\./i.test(label)) {
        return `<span class="myai-code-val">${formatInline(value)}</span>`;
      }
      return formatInline(value);
    }
    const v = value.toLowerCase();
    let cls = "myai-badge-neutral";
    if (v.includes("approved") || v.includes("aktif") || v.includes("selesai") || v.includes("aman") || v.includes("tersedia")) {
      cls = "myai-badge-green";
    } else if (v.includes("pending") || v.includes("proses") || v.includes("menipis") || v.includes("low")) {
      cls = "myai-badge-amber";
    } else if (v.includes("cancel") || v.includes("reject") || v.includes("batal") || v.includes("habis") || v.includes("kosong")) {
      cls = "myai-badge-red";
    }
    return `<span class="myai-badge ${cls}">${formatInline(value)}</span>`;
  }

  function extractHeaderBadges(rows) {
    const badges = [];
    for (const r of rows) {
      const k = r.key.toLowerCase();
      const vClean = r.rawVal.replace(/\*\*/g, "").trim();
      if (!vClean) continue;
      if (/lokasi|gudang|warehouse/i.test(k) && badges.length < 2) {
        const shortLoc = vClean.replace(/\s*\([^)]*\)/g, "").trim();
        badges.push(`<span class="myai-hbadge myai-hbadge-loc">${escapeHtml(shortLoc)}</span>`);
      } else if (/^(?:sisa\s*)?(?:stok|stock|qty|jumlah)/i.test(k) && badges.length < 2) {
        const isZero = /^0(?:[.,]0+)?\b/.test(vClean);
        badges.push(`<span class="myai-hbadge ${isZero ? "myai-hbadge-warn" : "myai-hbadge-ok"}">${escapeHtml(vClean)}</span>`);
      } else if (/status/i.test(k) && badges.length < 2) {
        const vl = vClean.toLowerCase();
        const cls = vl.includes("approved") || vl.includes("selesai")
          ? "myai-hbadge-ok"
          : vl.includes("cancel") || vl.includes("habis")
          ? "myai-hbadge-red"
          : "myai-hbadge-warn";
        badges.push(`<span class="myai-hbadge ${cls}">${escapeHtml(vClean)}</span>`);
      }
    }
    return badges.join("");
  }

  function formatReplyHtml(text) {
    const escaped = escapeHtml(text);
    const lines = escaped.split(/\r?\n/);
    let html = "";
    let listTag = null;
    let inCard = false;
    let currentCardHeading = "";
    let currentCardHeadingHtml = "";
    let currentCardRows = [];
    let currentCardExtra = "";
    let cardCount = 0;
    let inStep = false;

    const closeList = () => {
      if (listTag) {
        if (inCard) currentCardExtra += `</${listTag}>`;
        else html += `</${listTag}>`;
        listTag = null;
      }
    };
    const closeStep = () => {
      closeList();
      if (inStep) {
        html += "</div>";
        inStep = false;
      }
    };
    const closeCard = () => {
      closeStep();
      if (inCard) {
        cardCount += 1;
        const collapsedClass = cardCount > 3 ? " myai-card-collapsed" : "";
        const badgesHtml = extractHeaderBadges(currentCardRows);
        const rowsHtml = currentCardRows
          .map((r) => {
            const valHtml = renderStatusBadge(r.key, r.rawVal);
            const isMoney = /^rp\s*[\d.,]+/i.test(r.rawVal);
            return `<div class="myai-kv"><span class="myai-kv-k">${escapeHtml(r.key)}</span><span class="myai-kv-v${isMoney ? " myai-money" : ""}">${valHtml}</span></div>`;
          })
          .join("");
        html += `<div class="myai-res-card${collapsedClass}"><button type="button" class="myai-res-card-head"><span class="myai-res-head-left"><span class="myai-res-chevron">▾</span><span class="myai-res-title">${currentCardHeadingHtml}</span></span><span class="myai-res-head-right">${badgesHtml}</span></button><div class="myai-res-card-body">${rowsHtml}${currentCardExtra}</div></div>`;
        inCard = false;
        currentCardHeading = "";
        currentCardHeadingHtml = "";
        currentCardRows = [];
        currentCardExtra = "";
      }
    };

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        closeList();
        continue;
      }
      if (/^#{2,3}\s+/.test(line)) {
        closeCard();
        const rawHeading = line.replace(/^#{2,3}\s+/, "");
        currentCardHeading = rawHeading.replace(/\*\*/g, "").trim().toLowerCase();
        currentCardHeadingHtml = formatInline(rawHeading);
        inCard = true;
        continue;
      }
      if (inCard && /^[-*]\s+[^:]+:\s*.*$/.test(line)) {
        const kvMatch = line.match(/^[-*]\s+([^:]+):\s*(.*)$/);
        if (kvMatch) {
          const cleanKey = kvMatch[1].replace(/\*\*/g, "").trim();
          const rawVal = kvMatch[2].trim();
          if (
            !rawVal ||
            /^(?:tidak ada|data tidak ada|n\/a|-)$/i.test(rawVal) ||
            rawVal.replace(/\*\*/g, "").trim().toLowerCase() === currentCardHeading
          ) {
            continue;
          }
          currentCardRows.push({ key: cleanKey, rawVal });
          continue;
        }
      }
      const ordMatch = line.match(/^(?:\*\*)?(\d+)\.\s+(.*)$/);
      if (ordMatch && !inCard) {
        closeStep();
        const stepNum = ordMatch[1];
        const rawStep = ordMatch[2].replace(/\*\*$/, "").replace(/:$/, "").trim();
        const colonIdx = rawStep.indexOf(":");
        if (colonIdx > 0 && colonIdx <= 60 && rawStep.length - colonIdx > 12) {
          const headPart = formatInline(rawStep.slice(0, colonIdx).replace(/\*\*/g, "").trim());
          const descPart = formatInline(rawStep.slice(colonIdx + 1).trim());
          html += `<div class="myai-step-card"><div class="myai-step-head"><span class="myai-step-num">${stepNum}</span><span class="myai-step-title">${headPart}</span></div><p class="myai-step-desc">${descPart}</p>`;
        } else {
          html += `<div class="myai-step-card"><div class="myai-step-head"><span class="myai-step-num">${stepNum}</span><span class="myai-step-title">${formatInline(rawStep)}</span></div>`;
        }
        inStep = true;
        continue;
      }
      const isOrdered = Boolean(ordMatch);
      const isBullet = /^[-*]\s+/.test(line);
      if (isOrdered || isBullet) {
        const wantedTag = isOrdered ? "ol" : "ul";
        if (listTag !== wantedTag) {
          closeList();
          const listCls = inStep ? "myai-step-list" : (isOrdered ? "myai-olist" : "myai-list");
          const openTag = `<${wantedTag} class="${listCls}">`;
          if (inCard) currentCardExtra += openTag;
          else html += openTag;
          listTag = wantedTag;
        }
        const itemText = formatInline(line.replace(/^(?:[-*]|\d+\.)\s+/, ""));
        if (inCard) currentCardExtra += `<li>${itemText}</li>`;
        else html += `<li>${itemText}</li>`;
      } else {
        closeCard();
        html += `<p>${formatInline(line)}</p>`;
      }
    }
    closeCard();
    return html || `<p>${escaped}</p>`;
  }

  const style = document.createElement("style");
  style.textContent = `
    #myai-root {
      --myai-accent: ${accent};
      --myai-dark: #0f172a;
      --myai-dark-2: #1e293b;
      position: fixed; right: 24px; bottom: 24px; z-index: 99990;
      font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      line-height: 1.5; -webkit-font-smoothing: antialiased;
    }
    #myai-fab {
      position: relative; width: 60px; height: 60px; border-radius: 20px; border: 1px solid rgba(255,255,255,0.18);
      background: linear-gradient(135deg, var(--myai-dark-2) 0%, var(--myai-dark) 100%);
      color: #fff; cursor: pointer; display: flex; align-items: center; justify-content: center;
      box-shadow: 0 12px 30px -4px rgba(15, 23, 42, 0.45);
      transition: transform 0.25s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.25s;
    }
    #myai-fab:hover { transform: translateY(-3px) scale(1.04); box-shadow: 0 16px 36px -4px rgba(15, 23, 42, 0.55); }
    .myai-fab-dot {
      position: absolute; top: 6px; right: 6px; width: 10px; height: 10px; border-radius: 50%;
      background: #22c55e; border: 2px solid var(--myai-dark); box-shadow: 0 0 8px #22c55e;
    }
    #myai-panel {
      position: absolute; right: 0; bottom: 76px; width: 430px; max-width: calc(100vw - 32px);
      height: 620px; max-height: calc(100vh - 110px); background: #fff; border-radius: 20px;
      box-shadow: 0 25px 60px -15px rgba(15, 23, 42, 0.35), 0 0 0 1px rgba(15, 23, 42, 0.08);
      display: flex; flex-direction: column; overflow: hidden; transform-origin: bottom right;
      transition: opacity 0.25s, transform 0.25s, visibility 0.25s;
    }
    #myai-panel.myai-hidden { opacity: 0; transform: scale(0.9) translateY(20px); visibility: hidden; pointer-events: none; }
    .myai-header {
      background: linear-gradient(135deg, var(--myai-dark-2) 0%, var(--myai-dark) 100%);
      color: #f8fafc; padding: 14px 18px; display: flex; align-items: center; justify-content: space-between;
    }
    .myai-header-left { display: flex; align-items: center; gap: 11px; }
    .myai-avatar {
      width: 38px; height: 38px; border-radius: 12px; background: rgba(255,255,255,0.1);
      display: flex; align-items: center; justify-content: center; border: 1px solid rgba(255,255,255,0.12);
    }
    .myai-title-row { display: flex; align-items: center; gap: 8px; }
    .myai-title { font-weight: 600; font-size: 14.5px; color: #fff; }
    .myai-pill {
      font-size: 10px; font-weight: 700; letter-spacing: 0.4px; color: #86efac;
      background: rgba(34, 197, 94, 0.16); padding: 2px 7px; border-radius: 999px;
      display: inline-flex; align-items: center; gap: 5px;
    }
    .myai-pill-dot { width: 6px; height: 6px; border-radius: 50%; background: #22c55e; }
    .myai-subtitle { font-size: 11.5px; color: #94a3b8; display: block; }
    .myai-actions { display: flex; gap: 6px; }
    .myai-icon-btn {
      width: 30px; height: 30px; border-radius: 8px; border: none; background: rgba(255,255,255,0.08);
      color: #cbd5e1; cursor: pointer; display: flex; align-items: center; justify-content: center;
    }
    .myai-icon-btn:hover { background: rgba(255,255,255,0.16); color: #fff; }
    .myai-context-bar {
      padding: 6px 14px; background: #f8fafc; border-bottom: 1px solid #e2e8f0;
      font-size: 11.5px; color: #475569; display: flex; align-items: center; gap: 6px;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .myai-context-dot {
      width: 6px; height: 6px; border-radius: 50%; background: var(--myai-accent); flex-shrink: 0;
    }
    .myai-prompts-bar {
      padding: 9px 14px; background: #f8fafc; border-bottom: 1px solid #e2e8f0;
    }
    .myai-prompts-head {
      display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; gap: 8px;
    }
    .myai-prompts-label {
      font-size: 10.5px; font-weight: 700; letter-spacing: 0.4px; color: #475569;
      text-transform: uppercase; display: flex; align-items: center; gap: 4px;
    }
    .myai-prompts-hint {
      font-size: 10.5px; font-weight: 600; color: #16a34a; background: #dcfce7;
      padding: 1px 7px; border-radius: 999px; white-space: nowrap;
    }
    .myai-chips-wrap {
      position: relative; display: flex; align-items: center; gap: 4px;
    }
    .myai-chips {
      flex: 1; display: flex; gap: 6px; overflow-x: auto; padding-bottom: 2px;
      scrollbar-width: none; scroll-behavior: smooth;
    }
    .myai-chips::-webkit-scrollbar { display: none; }
    .myai-chips-next {
      flex-shrink: 0; width: 24px; height: 24px; border-radius: 6px; border: 1px solid #cbd5e1;
      background: #1e293b; color: #fff; font-size: 14px; line-height: 1; cursor: pointer;
      display: flex; align-items: center; justify-content: center;
    }
    .myai-chips-next:hover { background: var(--myai-accent); border-color: var(--myai-accent); }
    .myai-chip {
      flex: 0 0 auto; font-size: 11.5px; padding: 5px 11px; border-radius: 999px;
      border: 1px solid #cbd5e1; background: #fff; color: #334155; cursor: pointer;
      transition: all 0.15s; white-space: nowrap;
    }
    .myai-chip:hover { border-color: var(--myai-accent); color: var(--myai-accent); background: #eef2ff; }
    .myai-messages {
      flex: 1; padding: 16px; overflow-y: auto; background: #f8fafc;
      display: flex; flex-direction: column; gap: 14px;
    }
    .myai-msg { display: flex; flex-direction: column; max-width: 90%; gap: 4px; }
    .myai-msg-user { align-self: flex-end; align-items: flex-end; }
    .myai-msg-bot { align-self: flex-start; align-items: flex-start; }
    .myai-bot-row { display: flex; align-items: flex-start; gap: 8px; width: 100%; }
    .myai-bot-ava {
      width: 26px; height: 26px; border-radius: 8px; flex-shrink: 0; margin-top: 2px;
      background: linear-gradient(135deg, #4f46e5, #6366f1); color: #fff;
      display: flex; align-items: center; justify-content: center;
      box-shadow: 0 2px 6px rgba(79, 70, 229, 0.25);
    }
    .myai-bubble {
      padding: 12px 15px; border-radius: 16px; font-size: 13.5px; line-height: 1.6;
      letter-spacing: -0.01em; word-break: break-word; font-variant-numeric: tabular-nums;
    }
    .myai-bubble p { margin: 0 0 8px 0; }
    .myai-bubble p:last-child { margin-bottom: 0; }
    .myai-bubble ul.myai-list { margin: 6px 0; padding-left: 18px; list-style: disc; }
    .myai-bubble ol.myai-olist { margin: 6px 0; padding-left: 20px; }
    .myai-bubble li { margin-bottom: 5px; color: #334155; }
    .myai-bubble ol.myai-olist li::marker { color: var(--myai-accent); font-weight: 700; }
    .myai-bubble ul.myai-list li::marker { color: var(--myai-accent); }
    .myai-code {
      background: #f1f5f9; color: #3730a3; padding: 1px 5px; border-radius: 5px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px;
    }
    .myai-msg-user .myai-bubble {
      background: linear-gradient(135deg, var(--myai-dark-2), var(--myai-dark));
      color: #fff; border-bottom-right-radius: 4px;
      box-shadow: 0 4px 12px rgba(15, 23, 42, 0.14);
    }
    .myai-msg-bot .myai-bubble {
      background: #ffffff; color: #1e293b; border: 1px solid #e2e8f0;
      border-bottom-left-radius: 4px;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.05);
    }
    .myai-meta {
      display: flex; align-items: center; gap: 8px; padding: 0 4px;
      font-size: 10.5px; color: #94a3b8;
    }
    .myai-msg-bot .myai-meta { padding-left: 34px; }
    .myai-copy-btn {
      border: none; background: none; color: #64748b; cursor: pointer;
      font-size: 10.5px; padding: 1px 5px; border-radius: 4px;
    }
    .myai-copy-btn:hover { background: #e2e8f0; color: #0f172a; }
    .myai-res-card {
      margin-top: 8px; border: 1px solid #e2e8f0; border-left: 3px solid var(--myai-accent);
      border-radius: 12px; background: #ffffff; overflow: hidden;
      box-shadow: 0 1px 4px rgba(15, 23, 42, 0.04);
    }
    .myai-res-card:first-child { margin-top: 2px; }
    .myai-res-card-head {
      width: 100%; border: none; padding: 9px 12px; background: #f8fafc; color: #0f172a;
      font-weight: 700; font-size: 12.5px; border-bottom: 1px solid #e2e8f0;
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      letter-spacing: 0.01em; cursor: pointer; text-align: left; font-family: inherit;
    }
    .myai-res-card-head:hover { background: #f1f5f9; }
    .myai-res-head-left { display: flex; align-items: center; gap: 6px; min-width: 0; }
    .myai-res-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .myai-res-head-right { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
    .myai-hbadge {
      font-size: 10.5px; font-weight: 600; padding: 2px 7px; border-radius: 6px; white-space: nowrap;
    }
    .myai-hbadge-loc { background: #fef3c7; color: #92400e; }
    .myai-hbadge-ok { background: #dcfce7; color: #166534; }
    .myai-hbadge-warn { background: #fef3c7; color: #b45309; }
    .myai-hbadge-red { background: #fee2e2; color: #991b1b; }
    .myai-code-val { color: #0284c7; font-weight: 700; }
    .myai-step-card {
      margin-top: 8px; padding: 9px 11px; border-radius: 10px;
      border: 1px solid #e2e8f0; background: #f8fafc;
    }
    .myai-step-card:first-child { margin-top: 2px; }
    .myai-step-head {
      display: flex; align-items: flex-start; gap: 8px; font-weight: 700; font-size: 12.5px; color: #0f172a;
    }
    .myai-step-desc {
      margin: 4px 0 0 28px; font-size: 12.5px; color: #334155; line-height: 1.5; font-weight: 400;
    }
    .myai-step-num {
      width: 20px; height: 20px; border-radius: 999px; background: var(--myai-accent); color: #fff;
      font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
    }
    .myai-step-title { line-height: 1.35; }
    .myai-step-list {
      margin: 6px 0 0 28px; padding: 0; font-size: 12.5px; color: #334155; line-height: 1.5;
    }
    .myai-step-list li { margin: 3px 0; }
    .myai-res-chevron { font-size: 12px; color: #64748b; transition: transform 0.18s ease; flex-shrink: 0; }
    .myai-res-card.myai-card-collapsed .myai-res-card-head { border-bottom-color: transparent; }
    .myai-res-card.myai-card-collapsed .myai-res-chevron { transform: rotate(-90deg); }
    .myai-res-card.myai-card-collapsed .myai-res-card-body { display: none; }
    .myai-res-card-body:empty { display: none; }
    .myai-res-card:has(.myai-res-card-body:empty) .myai-res-card-head { border-bottom-color: transparent; cursor: default; }
    .myai-res-card:has(.myai-res-card-body:empty) .myai-res-chevron { display: none; }
    .myai-res-dot {
      width: 7px; height: 7px; border-radius: 50%; background: var(--myai-accent); flex-shrink: 0;
    }
    .myai-res-card-body { padding: 6px 12px; display: flex; flex-direction: column; }
    .myai-kv {
      display: flex; justify-content: space-between; align-items: center; gap: 12px;
      font-size: 12.5px; line-height: 1.45; padding: 5px 0; border-bottom: 1px dashed #f1f5f9;
    }
    .myai-kv:last-child { border-bottom: none; }
    .myai-kv-k { color: #64748b; font-weight: 500; flex-shrink: 0; font-size: 12px; }
    .myai-kv-v { color: #0f172a; font-weight: 600; text-align: right; word-break: break-word; }
    .myai-money { color: #3730a3; font-weight: 700; }
    .myai-badge {
      display: inline-block; padding: 2px 8px; border-radius: 999px;
      font-size: 11px; font-weight: 600;
    }
    .myai-badge-green { background: #dcfce7; color: #166534; }
    .myai-badge-amber { background: #fef3c7; color: #92400e; }
    .myai-badge-red { background: #fee2e2; color: #991b1b; }
    .myai-badge-neutral { background: #f1f5f9; color: #334155; }
    .myai-msg-user .myai-bubble {
      background: var(--myai-dark); color: #fff; border-bottom-right-radius: 4px;
    }
    .myai-msg-bot .myai-bubble {
      background: #fff; color: #0f172a; border: 1px solid #e2e8f0; border-bottom-left-radius: 4px;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
    }
    .myai-cap-grid {
      display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 10px;
    }
    .myai-cap-card {
      text-align: left; padding: 9px 10px; border-radius: 10px; border: 1px solid #e2e8f0;
      background: #f8fafc; cursor: pointer; display: flex; align-items: flex-start; gap: 8px;
      transition: all 0.15s;
    }
    .myai-cap-card:hover { border-color: var(--myai-accent); background: #eef2ff; }
    .myai-cap-icon { font-size: 16px; line-height: 1.2; }
    .myai-cap-title { display: block; font-size: 12px; font-weight: 600; color: #0f172a; }
    .myai-cap-desc { display: block; font-size: 11px; color: #64748b; line-height: 1.3; }
    .myai-typing { display: inline-flex; gap: 4px; align-items: center; padding: 4px 2px; }
    .myai-typing span {
      width: 6px; height: 6px; border-radius: 50%; background: #94a3b8;
      animation: myaiBounce 1.2s infinite ease-in-out;
    }
    .myai-typing span:nth-child(2) { animation-delay: 0.15s; }
    .myai-typing span:nth-child(3) { animation-delay: 0.3s; }
    @keyframes myaiBounce { 0%, 80%, 100% { transform: scale(0.7); opacity: 0.4; } 40% { transform: scale(1); opacity: 1; } }
    .myai-form {
      display: flex; gap: 8px; padding: 12px 14px; border-top: 1px solid #e2e8f0; background: #fff;
    }
    .myai-input {
      flex: 1; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 10px;
      font-size: 13px; outline: none; color: #0f172a;
    }
    .myai-input:focus { border-color: var(--myai-accent); box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.12); }
    .myai-send {
      padding: 0 16px; border: none; border-radius: 10px; background: var(--myai-accent);
      color: #fff; font-weight: 600; font-size: 13px; cursor: pointer;
    }
    .myai-send:disabled { opacity: 0.55; cursor: not-allowed; }
    .myai-footer-note {
      text-align: center; font-size: 10.5px; color: #94a3b8; background: #fff;
      padding: 0 14px 8px; letter-spacing: 0.1px;
    }
  `;
  document.head.appendChild(style);

  const root = document.createElement("div");
  root.id = "myai-root";

  const capHtml = capabilities
    .map(
      (c) => `
      <button type="button" class="myai-cap-card" data-prompt="${escapeHtml(c.prompt)}">
        <span class="myai-cap-icon">${escapeHtml(c.icon || "✨")}</span>
        <span>
          <span class="myai-cap-title">${escapeHtml(c.title)}</span>
          <span class="myai-cap-desc">${escapeHtml(c.desc)}</span>
        </span>
      </button>`
    )
    .join("");

  const chipsHtml = quickPrompts
    .map((p) => `<button type="button" class="myai-chip" data-prompt="${escapeHtml(p)}">${escapeHtml(p)}</button>`)
    .join("");

  root.innerHTML = `
    <div id="myai-panel" class="myai-hidden" role="dialog" aria-label="${escapeHtml(title)}">
      <div class="myai-header">
        <div class="myai-header-left">
          <div class="myai-avatar">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <path d="M12 2L14.5 8.6L21 11L14.5 13.4L12 20L9.5 13.4L3 11L9.5 8.6L12 2Z" fill="#818cf8"/>
              <circle cx="12" cy="11" r="2" fill="#ffffff"/>
            </svg>
          </div>
          <div>
            <div class="myai-title-row">
              <span class="myai-title">${escapeHtml(title)}</span>
              <span class="myai-pill"><span class="myai-pill-dot"></span>ONLINE</span>
            </div>
            <span class="myai-subtitle">${escapeHtml(subtitle)}</span>
          </div>
        </div>
        <div class="myai-actions">
          <button type="button" class="myai-icon-btn" id="myai-clear" title="Bersihkan Chat">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
          </button>
          <button type="button" class="myai-icon-btn" id="myai-close" title="Tutup">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>
          </button>
        </div>
      </div>

      <div class="myai-context-bar" title="${escapeHtml(pageContext)}">
        <span class="myai-context-dot"></span>
        <span>${escapeHtml(pageContext)}</span>
      </div>

      <div class="myai-prompts-bar">
        <div class="myai-prompts-head">
          <div class="myai-prompts-label"><span>⚡</span><span>Quick Prompts</span></div>
          <span class="myai-prompts-hint">Bisa digeser • Slide →</span>
        </div>
        <div class="myai-chips-wrap">
          <div class="myai-chips" id="myai-chips">${chipsHtml}</div>
          <button type="button" class="myai-chips-next" id="myai-chips-next" title="Geser ke kanan" aria-label="Geser ke kanan">›</button>
        </div>
      </div>

      <div class="myai-messages" id="myai-messages"></div>

      <form class="myai-form" id="myai-form">
        <input class="myai-input" id="myai-input" type="text" placeholder="Tanyakan data, stok, harga, atau SOP..." autocomplete="off" />
        <button class="myai-send" id="myai-send" type="submit">Kirim</button>
      </form>
      <div class="myai-footer-note">${escapeHtml(footerNote)}</div>
    </div>

    <button id="myai-fab" type="button" aria-label="Buka ${escapeHtml(title)}" title="${escapeHtml(title)}">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path d="M12 2L14.5 8.6L21 11L14.5 13.4L12 20L9.5 13.4L3 11L9.5 8.6L12 2Z" fill="#818cf8"/>
        <circle cx="12" cy="11" r="2" fill="#ffffff"/>
      </svg>
      <span class="myai-fab-dot"></span>
    </button>
  `;

  document.body.appendChild(root);

  const panel = root.querySelector("#myai-panel");
  const fab = root.querySelector("#myai-fab");
  const closeBtn = root.querySelector("#myai-close");
  const clearBtn = root.querySelector("#myai-clear");
  const messagesEl = root.querySelector("#myai-messages");
  const formEl = root.querySelector("#myai-form");
  const inputEl = root.querySelector("#myai-input");
  const sendEl = root.querySelector("#myai-send");

  function renderWelcome() {
    messagesEl.innerHTML = `
      <div class="myai-msg myai-msg-bot">
        <div class="myai-bubble">
          <p><strong>Halo! Ada yang bisa saya bantu hari ini?</strong></p>
          <p style="font-size:12px;color:#475569;">Pilih salah satu topik di bawah atau ketik pertanyaan langsung:</p>
          <div class="myai-cap-grid">${capHtml}</div>
        </div>
      </div>
    `;
  }

  function nowTimeStr() {
    const d = new Date();
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  function appendMessage(role, htmlOrText, isHtml, customTime) {
    const wrap = document.createElement("div");
    wrap.className = "myai-msg " + (role === "user" ? "myai-msg-user" : "myai-msg-bot");
    const bubble = document.createElement("div");
    bubble.className = "myai-bubble";
    if (isHtml) bubble.innerHTML = htmlOrText;
    else bubble.textContent = htmlOrText;

    if (role === "bot") {
      const row = document.createElement("div");
      row.className = "myai-bot-row";
      const ava = document.createElement("div");
      ava.className = "myai-bot-ava";
      ava.innerHTML =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M12 2L14.5 8.6L21 11L14.5 13.4L12 20L9.5 13.4L3 11L9.5 8.6L12 2Z" fill="#ffffff"/></svg>';
      row.appendChild(ava);
      row.appendChild(bubble);
      wrap.appendChild(row);
    } else {
      wrap.appendChild(bubble);
    }

    const meta = document.createElement("div");
    meta.className = "myai-meta";
    meta.innerHTML = `<span>${customTime || nowTimeStr()}</span>`;
    wrap.appendChild(meta);

    messagesEl.appendChild(wrap);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return { bubble, meta };
  }

  function attachCopyButton(meta, rawText) {
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "myai-copy-btn";
    copyBtn.textContent = "Salin";
    copyBtn.addEventListener("click", () => {
      navigator.clipboard.writeText(rawText).then(() => {
        copyBtn.textContent = "✓ Tersalin";
        setTimeout(() => (copyBtn.textContent = "Salin"), 1500);
      });
    });
    meta.appendChild(copyBtn);
  }

  loadDailyChat();
  renderWelcome();
  for (const m of savedMessages) {
    if (m.role === "user") {
      appendMessage("user", m.text, false, m.time);
    } else {
      const { meta } = appendMessage("bot", formatReplyHtml(m.text), true, m.time);
      attachCopyButton(meta, m.text);
    }
  }

  async function sendMessage(text) {
    const trimmed = text.trim();
    if (!trimmed || isProcessing) return;

    isProcessing = true;
    sendEl.disabled = true;
    inputEl.value = "";
    const userTime = nowTimeStr();
    appendMessage("user", trimmed, false, userTime);
    history.push({ role: "user", content: trimmed });
    savedMessages.push({ role: "user", text: trimmed, time: userTime });
    saveDailyChat();

    const { bubble: typingBubble, meta } = appendMessage(
      "bot",
      '<div class="myai-typing"><span></span><span></span><span></span></div>',
      true
    );

    try {
      const reqHeaders = { "Content-Type": "application/json" };
      if (apiKey) reqHeaders["X-API-Key"] = apiKey;
      const useStream = !(scriptEl && scriptEl.dataset.chatUrl);
      const targetUrl = useStream ? `${apiBase}/v1/chat/stream` : chatUrl;

      const res = await fetch(targetUrl, {
        method: "POST",
        headers: reqHeaders,
        body: JSON.stringify({ messages: history.slice(-10) }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || errData.message || "Gagal memanggil server AI");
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
            if (!line) {
              currentEvent = "message";
              continue;
            }
            if (line.startsWith("event:")) {
              currentEvent = line.slice(6).trim();
            } else if (line.startsWith("data:")) {
              const payload = JSON.parse(line.slice(5).trim() || "{}");
              if (currentEvent === "status" && !streamedText) {
                typingBubble.innerHTML = `<p style="font-size:12px;color:#64748b;">⏳ ${escapeHtml(payload.text || "Memproses...")}</p>`;
              } else if (currentEvent === "delta" && payload.text) {
                streamedText += payload.text;
                typingBubble.innerHTML = formatReplyHtml(streamedText);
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
        finalReply = data.reply;
      }

      typingBubble.innerHTML = formatReplyHtml(finalReply);
      attachCopyButton(meta, finalReply);
      history.push({ role: "assistant", content: finalReply });
      savedMessages.push({ role: "bot", text: finalReply, time: nowTimeStr() });
      saveDailyChat();
    } catch (err) {
      typingBubble.innerHTML = `<p style="color:#b91c1c;">Maaf, terjadi gangguan: ${escapeHtml(err.message)}</p>`;
    } finally {
      isProcessing = false;
      sendEl.disabled = false;
      messagesEl.scrollTop = messagesEl.scrollHeight;
      inputEl.focus();
    }
  }

  fab.addEventListener("click", () => {
    panel.classList.toggle("myai-hidden");
    if (!panel.classList.contains("myai-hidden")) inputEl.focus();
  });

  closeBtn.addEventListener("click", () => panel.classList.add("myai-hidden"));

  clearBtn.addEventListener("click", () => {
    history.length = 0;
    savedMessages = [];
    localStorage.removeItem(storageKey);
    renderWelcome();
  });

  root.addEventListener("click", (e) => {
    const cardHead = e.target.closest(".myai-res-card-head");
    if (cardHead) {
      const card = cardHead.closest(".myai-res-card");
      const body = card && card.querySelector(".myai-res-card-body");
      if (card && body && body.children.length > 0) {
        card.classList.toggle("myai-card-collapsed");
      }
      return;
    }
    const btn = e.target.closest("[data-prompt]");
    if (btn) sendMessage(btn.getAttribute("data-prompt") || "");
  });

  const chipsEl = root.querySelector("#myai-chips");
  const chipsNextBtn = root.querySelector("#myai-chips-next");
  if (chipsEl && chipsNextBtn) {
    chipsNextBtn.addEventListener("click", () => {
      chipsEl.scrollBy({ left: 180, behavior: "smooth" });
    });
  }

  formEl.addEventListener("submit", (e) => {
    e.preventDefault();
    sendMessage(inputEl.value);
  });
})();
