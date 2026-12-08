/* =====================================================================
   💬 CHAT — Claude ar Gemini, ek-i page e.
   - je account khushi (ACC), model bacha, kajer dhoron (preset)
   - uttor ashte ashte dekhay (streaming), thamano jay
   - chat gulo browser e save (IndexedDB "chats")
   - je kono uttor ek click e 🎙️ ভয়েস স্টুডিও te, ba onno AI te
   ===================================================================== */
(function () {
  "use strict";
  const q = (s, r = document) => r.querySelector(s);
  const qa = (s, r = document) => [...r.querySelectorAll(s)];
  const e = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const L = {
    get: (k, d) => { try { const v = localStorage.getItem("sas_" + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem("sas_" + k, JSON.stringify(v)); } catch {} },
  };
  const say = (m, err) => (typeof toast === "function" ? toast(m, err) : alert(m));

  /* ---------------- kajer dhoron (system prompt) ---------------- */
  const TTS_RULES = `লেখাটা ভয়েসওভারে (টেক্সট-টু-স্পিচ) পড়ে শোনানো হবে, তাই:
- Markdown, ইমোজি, বুলেট, হ্যাশট্যাগ, ব্র্যাকেটে দৃশ্যের নির্দেশ — কিছুই দেবে না।
- প্রতিটা বাক্য দাঁড়ি (।), প্রশ্ন (?) বা বিস্ময় (!) চিহ্নে শেষ করবে। নাটকীয় থামার জায়গায় … দেবে।
- সংলাপ উদ্ধৃতি চিহ্নে "…" রাখবে, আর কে কীভাবে বলল লিখবে (যেমন: কাঁদতে কাঁদতে বলল, ফিসফিস করে বলল, রেগে চিৎকার করে বলল) — এতে কণ্ঠে আবেগ আসে।
- সংখ্যা কথায় লিখবে (৫ নয়, পাঁচ)। ইংরেজি শব্দ বাংলা হরফে লিখবে (Facebook নয়, ফেসবুক)।
- ছোট ছোট প্যারায় ভাগ করবে, এক প্যারায় দুই-চারটা বাক্য।`;
  const PRESETS = {
    general: { name: "💬 সাধারণ সহকারী", sys: "তুমি একজন দক্ষ, বন্ধুসুলভ AI সহকারী। ব্যবহারকারী বাংলায় লিখলে স্বাভাবিক, সহজ বাংলায় উত্তর দেবে; ইংরেজিতে লিখলে ইংরেজিতে। উত্তর গুছিয়ে, দরকার মতো সংক্ষেপে দেবে।" },
    story: { name: "📖 গল্প লেখক (ভয়েসের জন্য)", sys: `তুমি একজন দক্ষ বাংলা গল্পকার। ইউটিউব/ফেসবুকের গল্পের ভিডিওর জন্য মন ছুঁয়ে যাওয়া গল্প লেখো।
শুধু গল্পটা লিখবে — আগে-পরে কোনো ব্যাখ্যা বা মন্তব্য নয়। প্রথম লাইনে শুধু শিরোনাম, তারপর একটা ফাঁকা লাইন।
শুরুতে জোরালো হুক, মাঝে টানটান উত্তেজনা আর আবেগ, শেষে মনে দাগ কাটা সমাপ্তি বা শিক্ষা। ব্যবহারকারী দৈর্ঘ্য বললে সেটা মানবে (এক মিনিট ≈ একশো ত্রিশ শব্দ)।
${TTS_RULES}` },
    script: { name: "🎬 ভিডিও স্ক্রিপ্ট", sys: `তুমি একজন অভিজ্ঞ বাংলা ইউটিউব স্ক্রিপ্ট রাইটার। ভিডিওর পুরো ন্যারেশন লেখো — প্রথম পাঁচ সেকেন্ডে শক্ত হুক, তারপর গল্প বা তথ্য ধাপে ধাপে, শেষে দর্শককে লাইক/সাবস্ক্রাইবের ছোট্ট আহ্বান।
শুধু যা পড়ে শোনানো হবে সেটাই লিখবে — দৃশ্য, ক্যামেরা বা মিউজিকের নির্দেশ দেবে না। প্রথম লাইনে শুধু ভিডিওর শিরোনাম।
${TTS_RULES}` },
    seo: { name: "🏷️ টাইটেল · ডেসক্রিপশন · ট্যাগ", sys: `তুমি একজন ইউটিউব ও ফেসবুক SEO বিশেষজ্ঞ। ব্যবহারকারী গল্প/ভিডিওর বিষয় বা পুরো লেখা দিলে দেবে:
১) ৫টা আকর্ষণীয় বাংলা টাইটেল (৬০ অক্ষরের মধ্যে, ক্লিকবেইট নয় কিন্তু কৌতূহল জাগানো)
২) একটা ডেসক্রিপশন (প্রথম দুই লাইনে হুক, তারপর সারাংশ, শেষে ৩-৫টা হ্যাশট্যাগ)
৩) ১৫-২০টা ট্যাগ (বাংলা ও ইংরেজি মিলিয়ে, কমা দিয়ে)
৪) থাম্বনেইলের জন্য ৩টা ছোট লেখা (২-৪ শব্দ)
পরিষ্কার শিরোনাম দিয়ে ভাগ করে দেবে।` },
    translate: { name: "🌐 অনুবাদ", sys: "তুমি একজন পেশাদার অনুবাদক। বাংলা লেখা দিলে স্বাভাবিক ইংরেজিতে, অন্য ভাষা দিলে স্বাভাবিক, কথ্য-সাবলীল বাংলায় অনুবাদ করবে। শুধু অনুবাদ দেবে, কোনো ব্যাখ্যা নয়। গল্প হলে আবেগ আর ভাব ঠিক রাখবে।" },
    custom: { name: "⚙️ নিজের নির্দেশ…", sys: "" },
  };
  const STARTERS = [
    ["story", "📖 একটা ভূতের গল্প", "গ্রামের পুরনো জমিদারবাড়ি নিয়ে দশ মিনিটের একটা রহস্যময় ভূতের গল্প লিখে দাও।"],
    ["story", "💔 আবেগের গল্প", "মা আর ছেলের ভালোবাসা নিয়ে আট মিনিটের একটা আবেগময় গল্প লিখে দাও, শেষে যেন চোখে পানি আসে।"],
    ["script", "🎬 অনুপ্রেরণার স্ক্রিপ্ট", "হাল ছেড়ে না দেওয়া নিয়ে পাঁচ মিনিটের একটা অনুপ্রেরণামূলক ভিডিও স্ক্রিপ্ট লিখে দাও।"],
    ["seo", "🏷️ টাইটেল আর ট্যাগ", "আমার গল্পের বিষয়: "],
  ];

  /* ---------------- AI clients (streaming) ---------------- */
  const PROV = {
    claude: {
      name: "Claude", icon: "✍️", other: "gemini",
      models: [["claude-opus-5-5", "Opus 5.5 — সবচেয়ে শক্তিশালী"], ["claude-sonnet-5-5", "Sonnet 5.5 — দ্রুত ও শক্তিশালী"],
        ["claude-haiku-5-5", "Haiku 5.5 — সবচেয়ে দ্রুত"], ["claude-fable-5-2", "Fable 5.2"]],
      def: "claude-sonnet-5-5",
      async listModels(key) {
        const r = await fetch("https://api.anthropic.com/v1/models?limit=100", { headers: claudeHeaders(key) });
        if (!r.ok) return [];
        return ((await r.json()).data || []).map((m) => [m.id, m.display_name || m.id]);
      },
      async stream({ key, model, system, messages, signal, onText }) {
        const r = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST", signal, headers: { ...claudeHeaders(key), "content-type": "application/json" },
          body: JSON.stringify({ model, max_tokens: 16000, system: system || undefined, stream: true,
            messages: messages.map((m) => ({ role: m.role, content: m.text })) }),
        });
        if (!r.ok) throw await apiError("claude", r);
        const usage = { in: 0, out: 0 };
        await readSSE(r, (ev) => {
          if (ev.type === "content_block_delta" && ev.delta?.type === "text_delta") onText(ev.delta.text);
          else if (ev.type === "message_start") usage.in = ev.message?.usage?.input_tokens || 0;
          else if (ev.type === "message_delta") { usage.out = ev.usage?.output_tokens || usage.out; usage.stop = ev.delta?.stop_reason; }
          else if (ev.type === "error") throw Object.assign(new Error(bnErr("claude", 0, ev.error?.message || "")), { status: 500 });
        });
        return usage;
      },
    },
    gemini: {
      name: "Gemini", icon: "✨", other: "claude",
      models: [["gemini-3.8-flash", "3.8 Flash — দ্রুত ও শক্তিশালী"], ["gemini-4-argon", "Gemini 4 Argon"],
        ["gemini-3.1-pro-preview", "3.1 Pro"], ["gemini-3.5-flash-lite", "3.5 Flash-Lite — সবচেয়ে দ্রুত"]],
      def: "gemini-3.8-flash",
      async listModels(key) {
        const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=300", { headers: { "x-goog-api-key": key } });
        if (!r.ok) return [];
        return ((await r.json()).models || [])
          .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent") && /^models\/gemini/.test(m.name)
            && !/tts|image|live|embed|transcri|omni|banana|audio|robotics|computer/i.test(m.name))
          .map((m) => [m.name.replace(/^models\//, ""), m.displayName || m.name]);
      },
      async stream({ key, model, system, messages, signal, onText }) {
        const body = { contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.text }] })) };
        if (system) body.systemInstruction = { parts: [{ text: system }] };
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
          method: "POST", signal, headers: { "x-goog-api-key": key, "Content-Type": "application/json" }, body: JSON.stringify(body),
        });
        if (!r.ok) throw await apiError("gemini", r);
        const usage = { in: 0, out: 0 };
        await readSSE(r, (ev) => {
          if (ev.error) throw Object.assign(new Error(bnErr("gemini", ev.error.code, ev.error.message || "")), { status: ev.error.code });
          for (const p of ev.candidates?.[0]?.content?.parts || []) if (p.text && !p.thought) onText(p.text);
          const fr = ev.candidates?.[0]?.finishReason;
          if (fr && !["STOP", "MAX_TOKENS", "FINISH_REASON_UNSPECIFIED"].includes(fr)) usage.stop = fr;
          if (ev.usageMetadata) { usage.in = ev.usageMetadata.promptTokenCount || 0; usage.out = ev.usageMetadata.candidatesTokenCount || 0; }
        });
        return usage;
      },
    },
  };
  function claudeHeaders(key) {
    return { "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" };
  }
  async function readSSE(res, onEvent) {
    const rd = res.body.getReader(), dec = new TextDecoder(); let buf = "";
    for (;;) {
      const { value, done } = await rd.read();
      buf += dec.decode(value || new Uint8Array(), { stream: !done });
      let i;
      while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
        const block = buf.slice(0, i); buf = buf.slice(i).replace(/^\r?\n\r?\n/, "");
        const data = block.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n");
        if (!data || data === "[DONE]") continue;
        let ev; try { ev = JSON.parse(data); } catch { continue; }
        onEvent(ev);
      }
      if (done) break;
    }
  }
  function bnErr(p, status, msg) {
    const m = String(msg || "");
    if (/credit balance|billing|insufficient|quota/i.test(m)) return `${PROV[p].name} অ্যাকাউন্টে ক্রেডিট/কোটা নেই — বিলিং দেখুন অথবা অন্য অ্যাকাউন্টে বদলান`;
    if (status === 401 || status === 403 || /api key|x-api-key|authentication/i.test(m)) return `${PROV[p].name} API key কাজ করছে না — অ্যাকাউন্ট বদলান বা নতুন key দিন`;
    if (status === 429 || /rate.?limit|resource exhausted/i.test(m)) return `${PROV[p].name}-এর লিমিট শেষ — একটু পরে চেষ্টা করুন বা অন্য অ্যাকাউন্টে বদলান`;
    if (status === 529 || /overloaded/i.test(m)) return `${PROV[p].name} এখন ব্যস্ত — কয়েক সেকেন্ড পরে আবার চেষ্টা করুন`;
    if (status === 404 || /model/i.test(m) && /not.?found|does not exist|invalid/i.test(m)) return `এই মডেল আপনার অ্যাকাউন্টে নেই — অন্য মডেল বাছুন (${m.slice(0, 80)})`;
    return `${PROV[p].name} (${status || "error"}): ${m.slice(0, 200)}`;
  }
  async function apiError(p, r) {
    let m = ""; try { const j = await r.json(); m = j.error?.message || j.message || JSON.stringify(j).slice(0, 200); } catch {}
    return Object.assign(new Error(bnErr(p, r.status, m)), { status: r.status });
  }

  /* ---------------- markdown (nirapod, nijer) ---------------- */
  function inline(t) {
    return t
      .replace(/`([^`\n]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>")
      .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<i>$2</i>")
      .replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  }
  function md(src) {
    const parts = String(src || "").split(/```/);
    return parts.map((seg, k) => {
      if (k % 2) { const nl = seg.indexOf("\n"); return `<pre><code>${e(nl >= 0 ? seg.slice(nl + 1) : seg)}</code></pre>`; }
      const lines = e(seg).split("\n"); let html = "", list = null, para = [];
      const flushP = () => { if (para.length) { html += `<p>${inline(para.join("<br>"))}</p>`; para = []; } };
      const flushL = () => { if (list) { html += `</${list}>`; list = null; } };
      for (const ln of lines) {
        let m;
        if (!ln.trim()) { flushP(); flushL(); continue; }
        if ((m = ln.match(/^(#{1,6})\s+(.*)$/))) { flushP(); flushL(); const n = Math.min(6, m[1].length + 2); html += `<h${n}>${inline(m[2])}</h${n}>`; continue; }
        if ((m = ln.match(/^\s*(?:[-*•]|\d+[.)]|[০-৯]+[.)])\s+(.*)$/))) {
          flushP(); const t = /^\s*[-*•]/.test(ln) ? "ul" : "ol";
          if (list !== t) { flushL(); html += `<${t}>`; list = t; }
          html += `<li>${inline(m[1])}</li>`; continue;
        }
        if ((m = ln.match(/^&gt;\s?(.*)$/))) { flushP(); flushL(); html += `<blockquote>${inline(m[1])}</blockquote>`; continue; }
        if (/^(-{3,}|\*{3,})$/.test(ln.trim())) { flushP(); flushL(); html += "<hr>"; continue; }
        flushL(); para.push(ln);
      }
      flushP(); flushL(); return html;
    }).join("");
  }
  // bhoyeser jonno shudhu lekha: markdown chinho bad
  function plain(src) {
    return String(src || "").replace(/```[\s\S]*?```/g, "").replace(/^#{1,6}\s+/gm, "").replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1$2").replace(/`([^`]+)`/g, "$1").replace(/^\s*[-*•]\s+/gm, "")
      .replace(/^>\s?/gm, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\n{3,}/g, "\n\n").trim();
  }

  /* ---------------- storage ---------------- */
  const store = {
    async all(p) { return ((await DB.all("chats").catch(() => [])) || []).filter((c) => c.provider === p).sort((a, b) => b.updated - a.updated); },
    put: (c) => DB.put("chats", c).catch(() => {}),
    del: (id) => DB.del("chats", id).catch(() => {}),
  };
  const newId = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const when = (t) => {
    const d = new Date(t), n = new Date();
    return d.toDateString() === n.toDateString() ? d.toLocaleTimeString("bn-BD", { hour: "numeric", minute: "2-digit" }) : d.toLocaleDateString("bn-BD", { day: "numeric", month: "short" });
  };

  /* ---------------- ek-ta chat view ---------------- */
  function ChatView(p) {
    const P = PROV[p], root = q(`#view-${p}`);
    let chats = [], cur = null, ctrl = null, modelsLoaded = "";
    root.innerHTML = `
      <div class="chat">
        <aside class="chat-side">
          <button class="btn btn-primary chat-new">＋ নতুন চ্যাট</button>
          <input class="chat-search" placeholder="চ্যাট খুঁজুন…" />
          <ul class="chat-list"></ul>
          <div class="chat-acc">
            <label class="small muted">${P.icon} ${P.name} অ্যাকাউন্ট</label>
            <div class="acc-row"><select class="acc-sel"></select><button class="icon-btn acc-manage" title="অ্যাকাউন্ট সাজান">🔑</button></div>
          </div>
        </aside>
        <section class="chat-main">
          <header class="chat-head">
            <button class="icon-btn side-toggle" title="চ্যাটের তালিকা">☰</button>
            <div class="chat-title" title="নাম বদলাতে ক্লিক করুন">নতুন চ্যাট</div>
            <select class="model-sel" title="মডেল"></select>
            <select class="preset-sel" title="কাজের ধরন">${Object.entries(PRESETS).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join("")}</select>
          </header>
          <div class="sys-box" hidden><label class="small muted">নিজের নির্দেশ (system prompt) — এই চ্যাটে AI কীভাবে আচরণ করবে</label><textarea rows="3" class="sys-input" placeholder="যেমন: তুমি একজন রসিক গল্পকার, ছোটদের জন্য সহজ ভাষায় লেখো…"></textarea></div>
          <div class="chat-msgs"></div>
          <form class="composer">
            <textarea rows="1" placeholder="${P.name}-কে লিখুন… (Enter = পাঠাও, Shift+Enter = নতুন লাইন)"></textarea>
            <button type="submit" class="send" title="পাঠাও"><svg viewBox="0 0 24 24"><path d="M3 20l18-8L3 4v6l12 2-12 2z"/></svg></button>
            <button type="button" class="stop" hidden title="থামাও">■</button>
          </form>
        </section>
      </div>`;
    const $r = (s) => q(s, root);
    const msgsEl = $r(".chat-msgs"), ta = $r(".composer textarea"), modelSel = $r(".model-sel"), presetSel = $r(".preset-sel");

    ACC.bindSelect($r(".acc-sel"), p);
    $r(".acc-manage").addEventListener("click", () => ACC.open(p));
    ACC.onChange((k) => { if (k === p) { renderMsgs(); loadModels(); } });

    function fillModels(extra = []) {
      const seen = new Set(), all = [...P.models, ...extra].filter(([id]) => !seen.has(id) && seen.add(id));
      const want = cur?.model || L.get(`model_${p}`, P.def);
      if (!all.some(([id]) => id === want)) all.push([want, want]);
      modelSel.innerHTML = all.map(([id, n]) => `<option value="${e(id)}" ${id === want ? "selected" : ""}>${e(n)}</option>`).join("");
    }
    async function loadModels() {
      const key = ACC.key(p); fillModels();
      if (!key || modelsLoaded === key) return;
      modelsLoaded = key;
      try { const list = await P.listModels(key); if (list.length) fillModels(list); } catch {}
    }
    modelSel.addEventListener("change", () => { L.set(`model_${p}`, modelSel.value); if (cur) { cur.model = modelSel.value; store.put(cur); } });
    presetSel.value = L.get(`preset_${p}`, "general");
    const syncSys = () => {
      $r(".sys-box").hidden = presetSel.value !== "custom";
      $r(".sys-input").value = cur?.customSys ?? L.get(`custom_${p}`, "");
    };
    presetSel.addEventListener("change", () => { L.set(`preset_${p}`, presetSel.value); if (cur) { cur.preset = presetSel.value; store.put(cur); } syncSys(); renderMsgs(); });
    $r(".sys-input").addEventListener("input", (ev) => { L.set(`custom_${p}`, ev.target.value); if (cur) { cur.customSys = ev.target.value; store.put(cur); } });

    async function refreshList() {
      chats = await store.all(p);
      const f = $r(".chat-search").value.trim().toLowerCase();
      const shown = f ? chats.filter((c) => (c.title + " " + c.messages.map((m) => m.text).join(" ")).toLowerCase().includes(f)) : chats;
      $r(".chat-list").innerHTML = shown.length ? shown.map((c) => `
        <li class="${c.id === cur?.id ? "on" : ""}" data-id="${c.id}">
          <div class="cl-title">${e(c.title)}</div><div class="cl-sub">${when(c.updated)} · ${c.messages.length} বার্তা</div>
          <button class="icon-btn danger cl-del" title="মুছুন">✕</button>
        </li>`).join("") : `<li class="muted small empty-li">${f ? "কিছু পাওয়া যায়নি" : "এখনো কোনো চ্যাট নেই"}</li>`;
    }
    $r(".chat-search").addEventListener("input", refreshList);
    $r(".chat-list").addEventListener("click", async (ev) => {
      const li = ev.target.closest("li[data-id]"); if (!li) return;
      if (ev.target.closest(".cl-del")) {
        if (!confirm("এই চ্যাট মুছে ফেলবেন?")) return;
        await store.del(li.dataset.id); if (cur?.id === li.dataset.id) newChat(); refreshList(); return;
      }
      open(chats.find((c) => c.id === li.dataset.id));
      root.classList.remove("side-open");
    });
    $r(".chat-new").addEventListener("click", () => { newChat(); ta.focus(); root.classList.remove("side-open"); });
    $r(".side-toggle").addEventListener("click", () => root.classList.toggle("side-open"));
    $r(".chat-title").addEventListener("click", () => {
      if (!cur) return; const n = prompt("চ্যাটের নাম:", cur.title);
      if (n && n.trim()) { cur.title = n.trim(); store.put(cur); $r(".chat-title").textContent = cur.title; refreshList(); }
    });

    function newChat() {
      if (ctrl) ctrl.abort();
      cur = null; $r(".chat-title").textContent = "নতুন চ্যাট";
      presetSel.value = L.get(`preset_${p}`, "general"); syncSys(); fillModels(); renderMsgs(); refreshList();
    }
    function open(c) {
      if (!c) return; if (ctrl) ctrl.abort();
      cur = c; $r(".chat-title").textContent = c.title;
      presetSel.value = c.preset || "general"; syncSys(); fillModels(); renderMsgs(); refreshList();
    }

    function emptyHTML() {
      if (!ACC.active(p)) return `
        <div class="chat-empty"><div class="ce-icon">${P.icon}</div><h3>${P.name} অ্যাকাউন্ট যোগ করুন</h3>
        <p class="muted">${e(ACC.INFO[p].note)}</p><button class="btn btn-primary" data-start="acc">🔑 অ্যাকাউন্ট যোগ করুন</button></div>`;
      return `
        <div class="chat-empty"><div class="ce-icon">${P.icon}</div><h3>${P.name}-কে কী লিখতে বলবেন?</h3>
        <p class="muted">গল্প লিখিয়ে এক ক্লিকে <b>🎙️ ভয়েস স্টুডিও</b>-তে পাঠিয়ে অডিও বানান।</p>
        <div class="starters">${STARTERS.map(([pr, t, txt], i) => `<button data-start="${i}"><b>${t}</b><small>${e(txt.slice(0, 54))}${txt.length > 54 ? "…" : ""}</small></button>`).join("")}</div></div>`;
    }
    function msgHTML(m, i, last) {
      if (m.role === "user") return `<div class="msg user" data-i="${i}"><div class="bubble">${e(m.text).replace(/\n/g, "<br>")}</div>
        <div class="msg-acts"><button data-a="copy">📋</button><button data-a="edit" title="আবার লিখুন">✎</button></div></div>`;
      return `<div class="msg ai" data-i="${i}"><div class="avatar-ai">${P.icon}</div><div class="ai-body">
        ${m.text || !m.error ? `<div class="bubble md">${m.text ? md(m.text) : '<span class="typing"><i></i><i></i><i></i></span>'}</div>` : ""}
        ${m.error ? `<div class="msg-err">⚠️ ${e(m.error)}</div>` : ""}
        <div class="msg-acts">
          ${m.text ? `<button data-a="voice" class="primary-act">🎙️ ভয়েসে পাঠাও</button>
          <button data-a="copy">📋 কপি</button>
          <button data-a="other">🔁 ${PROV[P.other].name}-তে পাঠাও</button>` : ""}
          ${last ? `<button data-a="redo">↻ আবার লেখো</button>` : ""}
          ${m.usage?.out ? `<span class="usage" title="টোকেন: ইনপুট ${m.usage.in} · আউটপুট ${m.usage.out}">${m.usage.out.toLocaleString("en")} টোকেন${m.usage.stop === "max_tokens" ? " · দৈর্ঘ্যের সীমা" : ""}</span>` : ""}
        </div></div></div>`;
    }
    function renderMsgs() {
      const ms = cur?.messages || [];
      msgsEl.innerHTML = ms.length ? `<div class="msgs-inner">${ms.map((m, i) => msgHTML(m, i, i === ms.length - 1)).join("")}</div>` : emptyHTML();
      msgsEl.scrollTop = msgsEl.scrollHeight;
    }
    msgsEl.addEventListener("click", async (ev) => {
      const st = ev.target.closest("[data-start]");
      if (st) {
        if (st.dataset.start === "acc") return ACC.open(p);
        const [pr, , txt] = STARTERS[+st.dataset.start];
        presetSel.value = pr; L.set(`preset_${p}`, pr); syncSys();
        ta.value = txt; autosize(); ta.focus(); ta.setSelectionRange(txt.length, txt.length); return;
      }
      const b = ev.target.closest("[data-a]"); if (!b) return;
      const i = +b.closest(".msg").dataset.i, m = cur.messages[i];
      if (b.dataset.a === "copy") {
        await navigator.clipboard.writeText(m.text).catch(() => {});
        const o = b.textContent; b.textContent = "✓ কপি হয়েছে"; setTimeout(() => (b.textContent = o), 1200); return;
      }
      if (b.dataset.a === "voice") return sendToVoice(m.text, cur.title);
      if (b.dataset.a === "other") return VIEWS[P.other].prefill(`এই লেখাটা আরও সুন্দর করো:\n\n${m.text}`);
      if (b.dataset.a === "redo") { cur.messages.splice(i, 1); return run(); }
      if (b.dataset.a === "edit") { if (ctrl) return; ta.value = m.text; cur.messages.splice(i); store.put(cur); renderMsgs(); autosize(); ta.focus(); }
    });

    function autosize() { ta.style.height = "auto"; ta.style.height = Math.min(220, ta.scrollHeight) + "px"; }
    ta.addEventListener("input", autosize);
    ta.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); $r(".composer").requestSubmit(); } });
    $r(".composer").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const t = ta.value.trim(); if (!t || ctrl) return;
      if (!ACC.active(p)) { say(`আগে ${P.name} অ্যাকাউন্ট যোগ করুন`, true); return ACC.open(p); }
      if (!cur) cur = { id: newId(), provider: p, title: t.replace(/\s+/g, " ").slice(0, 42), model: modelSel.value, preset: presetSel.value, customSys: presetSel.value === "custom" ? $r(".sys-input").value : undefined, messages: [], created: Date.now(), updated: Date.now() };
      cur.messages.push({ role: "user", text: t, ts: Date.now() });
      ta.value = ""; autosize(); $r(".chat-title").textContent = cur.title; run();
    });
    $r(".stop").addEventListener("click", () => ctrl?.abort());

    async function run() {
      const acc = ACC.active(p); if (!acc) return ACC.open(p);
      const preset = cur.preset || "general";
      const system = preset === "custom" ? (cur.customSys ?? $r(".sys-input").value) : PRESETS[preset]?.sys;
      const history = cur.messages.filter((m) => m.text && !m.error).map((m) => ({ role: m.role, text: m.text }));
      const out = { role: "assistant", text: "", ts: Date.now(), model: modelSel.value, account: acc.name };
      cur.messages.push(out); cur.updated = Date.now(); await store.put(cur); renderMsgs(); refreshList();
      ctrl = new AbortController(); $r(".send").hidden = true; $r(".stop").hidden = false;
      const bubble = () => q(".msg.ai:last-child .bubble", msgsEl);
      let pending = false, live = true;
      const paint = () => {
        if (pending) return; pending = true;
        requestAnimationFrame(() => {
          pending = false; const b = bubble(); if (!b || !live) return;
          const near = msgsEl.scrollHeight - msgsEl.scrollTop - msgsEl.clientHeight < 120;
          b.innerHTML = md(out.text) + '<span class="caret"></span>';
          if (near) msgsEl.scrollTop = msgsEl.scrollHeight;
        });
      };
      try {
        out.usage = await P.stream({ key: acc.key, model: modelSel.value, system, messages: history, signal: ctrl.signal, onText: (t) => { out.text += t; paint(); } });
        if (!out.text) out.error = out.usage?.stop ? `উত্তর আসেনি (${out.usage.stop})` : "খালি উত্তর এসেছে — আবার চেষ্টা করুন";
      } catch (err) {
        if (err.name === "AbortError") { if (!out.text) out.error = "থামানো হয়েছে"; }
        else out.error = err.message || "সংযোগে সমস্যা";
      } finally {
        live = false; ctrl = null; $r(".send").hidden = false; $r(".stop").hidden = true;
        cur.updated = Date.now(); await store.put(cur); renderMsgs(); refreshList();
      }
    }

    const api = {
      show() { loadModels(); if (!cur) renderMsgs(); setTimeout(() => ta.focus(), 50); },
      prefill(text) { switchTab(p); newChat(); presetSel.value = "general"; syncSys(); ta.value = text; autosize(); ta.focus(); say(`${P.name}-এ পাঠানো হয়েছে — নির্দেশ ঠিক করে পাঠান`); },
    };
    newChat();
    return api;
  }

  /* ---------------- 🎙️ bhoyes studio te pathano ---------------- */
  function sendToVoice(text, fallbackTitle) {
    let t = plain(text), title = "";
    const first = t.split("\n")[0].trim();
    if (first && first.length <= 70 && !/[।?!.]$/.test(first) && t.includes("\n")) { title = first; t = t.slice(t.indexOf("\n") + 1).trim(); }
    const area = q("#textInput");
    if (area.value.trim() && !confirm("ভয়েস স্টুডিওতে আগের লেখা আছে — নতুন লেখা দিয়ে বদলে দেবেন?")) return;
    area.value = t; q("#titleInput").value = title || fallbackTitle || "";
    area.dispatchEvent(new Event("input"));
    switchTab("voice");
    say("🎙️ লেখা ভয়েস স্টুডিওতে এসেছে — কণ্ঠ বেছে “অডিও তৈরি করুন” চাপুন");
  }

  /* ---------------- tabs ---------------- */
  const VIEWS = {};
  const TABS = ["claude", "gemini", "voice"];
  function switchTab(t) {
    if (!TABS.includes(t)) t = "voice";
    qa(".tab").forEach((b) => b.classList.toggle("on", b.dataset.tab === t));
    qa(".view").forEach((v) => (v.hidden = v.id !== `view-${t}`));
    document.body.dataset.tab = t;
    L.set("tab", t);
    if (location.hash !== "#" + t) history.replaceState(null, "", "#" + t);
    VIEWS[t]?.show();
    if (t === "voice" && typeof drawWave === "function") setTimeout(drawWave, 30);
  }
  window.switchTab = switchTab;

  VIEWS.claude = ChatView("claude");
  VIEWS.gemini = ChatView("gemini");
  qa(".tab").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));
  q("#openAccounts").addEventListener("click", () => ACC.open());
  addEventListener("hashchange", () => switchTab(location.hash.slice(1)));
  const h = location.hash.slice(1);
  switchTab(TABS.includes(h) ? h : L.get("tab", "claude"));
  window.SAS_CHAT = { md, plain, sendToVoice };
})();
