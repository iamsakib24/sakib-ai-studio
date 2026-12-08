/* =====================================================================
   🔑 ACCOUNTS — Claude ar Gemini er onek gulo API key, nam diye rakha,
   je-tay khushi ek click e bodlano. Shob kichu thake shudhu ei browser e.
   ===================================================================== */
(function () {
  "use strict";
  const q = (s, r = document) => r.querySelector(s);
  const e = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const KEY = "sas_accounts";
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
  let data = load() || { claude: [], gemini: [], active: {} };
  // purono site er Gemini key thakle sheta prothom account
  try {
    const old = JSON.parse(localStorage.getItem("sas_gemini_key") || "null");
    if (old && !data.gemini.some((a) => a.key === old)) {
      data.gemini.push({ id: "g" + Date.now().toString(36), name: "আমার Gemini", key: old, added: Date.now() });
      data.active.gemini ||= data.gemini[0].id;
    }
    localStorage.removeItem("sas_gemini_key");
  } catch {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch {} };
  save();
  const listeners = [];
  const changed = (kind) => { save(); listeners.forEach((f) => { try { f(kind); } catch (err) { console.warn(err); } }); };

  const INFO = {
    claude: { title: "Claude", icon: "✍️", ph: "sk-ant-…", link: "https://console.anthropic.com/settings/keys", linkText: "console.anthropic.com → API Keys",
      note: "Claude-এর API key লাগবে (claude.ai-এর Pro লগইন দিয়ে কোনো সাইটে যুক্ত করা যায় না)। API-র বিল আলাদা হয়।" },
    gemini: { title: "Google Gemini", icon: "✨", ph: "AIza…", link: "https://aistudio.google.com/apikey", linkText: "aistudio.google.com/apikey",
      note: "এই key দিয়েই Gemini চ্যাট আর 🎙️ ভয়েস স্টুডিও (Gemini TTS) চলে।" },
  };

  async function test(kind, key) {
    let r;
    try {
      r = kind === "claude"
        ? await fetch("https://api.anthropic.com/v1/models?limit=1", { headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" } })
        : await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", { headers: { "x-goog-api-key": key } });
    } catch { return { ok: false, msg: "ইন্টারনেট সংযোগ পরীক্ষা করুন" }; }
    if (r.ok) return { ok: true, msg: "✓ key কাজ করছে" };
    let m = ""; try { const j = await r.json(); m = j.error?.message || ""; } catch {}
    if (r.status === 401 || r.status === 403 || (r.status === 400 && /api key/i.test(m))) return { ok: false, msg: "✕ key ভুল বা বাতিল" };
    return { ok: false, msg: `✕ ${r.status}: ${m.slice(0, 120)}` };
  }

  const ACC = {
    INFO,
    list: (kind) => data[kind] || [],
    active: (kind) => (data[kind] || []).find((a) => a.id === data.active[kind]) || (data[kind] || [])[0] || null,
    key: (kind) => ACC.active(kind)?.key || "",
    setActive(kind, id) { data.active[kind] = id; changed(kind); },
    add(kind, name, key) {
      const a = { id: kind[0] + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: name || `${INFO[kind].title} ${data[kind].length + 1}`, key, added: Date.now() };
      data[kind].push(a); data.active[kind] = a.id; changed(kind); return a;
    },
    remove(kind, id) {
      data[kind] = data[kind].filter((a) => a.id !== id);
      if (data.active[kind] === id) data.active[kind] = data[kind][0]?.id || null;
      changed(kind);
    },
    rename(kind, id, name) { const a = data[kind].find((x) => x.id === id); if (a) { a.name = name; changed(kind); } },
    onChange: (f) => listeners.push(f),
    test,
    // dropdown: chat er pashe / voice e account bodlate
    fillSelect(sel, kind) {
      const list = ACC.list(kind), act = ACC.active(kind);
      sel.innerHTML = list.map((a) => `<option value="${e(a.id)}" ${a.id === act?.id ? "selected" : ""}>${e(a.name)}</option>`).join("")
        + `<option value="__add">＋ নতুন অ্যাকাউন্ট…</option>`;
    },
    bindSelect(sel, kind) {
      ACC.fillSelect(sel, kind);
      sel.addEventListener("change", () => {
        if (sel.value === "__add") { ACC.fillSelect(sel, kind); return ACC.open(kind); }
        ACC.setActive(kind, sel.value);
        if (typeof toast === "function") toast(`${INFO[kind].title}: ${ACC.active(kind).name} চালু`);
      });
      ACC.onChange((k) => k === kind && ACC.fillSelect(sel, kind));
    },
    open(focus) {
      render();
      q("#accModal").hidden = false;
      const f = focus && q(`#acc-${focus} .acc-name`);
      if (f) setTimeout(() => (ACC.list(focus).length ? null : f.focus()), 50);
    },
  };

  const mask = (k) => (k.length > 12 ? `${k.slice(0, 6)}…${k.slice(-4)}` : "••••");
  function section(kind) {
    const I = INFO[kind], list = ACC.list(kind), act = ACC.active(kind);
    return `
      <section class="acc-sec" id="acc-${kind}">
        <h3>${I.icon} ${I.title} অ্যাকাউন্ট <small class="muted">${list.length ? `${list.length}টি` : "এখনো নেই"}</small></h3>
        <p class="hint small">${I.note}</p>
        <ul class="acc-list">
          ${list.map((a) => `
            <li class="${a.id === act?.id ? "on" : ""}" data-id="${e(a.id)}">
              <button class="acc-pick" data-act="pick" title="এটা চালু করুন"><span class="dot"></span></button>
              <div class="acc-meta"><b>${e(a.name)}</b><small class="mono">${e(mask(a.key))}</small></div>
              <span class="acc-st"></span>
              <button class="icon-btn" data-act="test" title="key যাচাই">✓?</button>
              <button class="icon-btn" data-act="rename" title="নাম বদলান">✎</button>
              <button class="icon-btn danger" data-act="del" title="মুছুন">🗑</button>
            </li>`).join("")}
        </ul>
        <div class="acc-add">
          <input class="acc-name" placeholder="নাম (যেমন: অফিস, ব্যক্তিগত)" autocomplete="off" />
          <input class="acc-key" type="password" placeholder="${I.ph}" autocomplete="off" />
          <button class="btn btn-primary btn-sm" data-act="add" data-kind="${kind}">যোগ করুন</button>
        </div>
        <div class="acc-msg"></div>
        <a class="small" href="${I.link}" target="_blank" rel="noopener">🔑 key পাবেন: ${I.linkText}</a>
      </section>`;
  }
  function render() { q("#accBody").innerHTML = section("claude") + section("gemini"); }

  document.addEventListener("DOMContentLoaded", () => {
    const modal = q("#accModal"); if (!modal) return;
    modal.addEventListener("click", async (ev) => {
      const b = ev.target.closest("[data-act]"); if (!b) return;
      const sec = b.closest(".acc-sec"), kind = sec.id.slice(4), li = b.closest("li"), id = li?.dataset.id, act = b.dataset.act;
      const msg = q(".acc-msg", sec);
      if (act === "add") {
        const name = q(".acc-name", sec).value.trim(), key = q(".acc-key", sec).value.trim();
        if (!key) { msg.className = "acc-msg err"; msg.textContent = "API key দিন"; return; }
        b.disabled = true; msg.className = "acc-msg"; msg.textContent = "যাচাই হচ্ছে…";
        const t = await test(kind, key); b.disabled = false;
        if (!t.ok && !confirm(`${t.msg}\n\nতবুও যোগ করবেন?`)) { msg.className = "acc-msg err"; msg.textContent = t.msg; return; }
        const a = ACC.add(kind, name, key); render();
        const m2 = q(`#acc-${kind} .acc-msg`); m2.className = "acc-msg " + (t.ok ? "ok" : "err"); m2.textContent = `${a.name} যোগ হয়েছে ও চালু — ${t.msg}`;
        return;
      }
      if (act === "pick") { ACC.setActive(kind, id); render(); return; }
      if (act === "test") { const st = q(".acc-st", li); st.textContent = "…"; const t = await test(kind, ACC.list(kind).find((a) => a.id === id).key); st.textContent = t.ok ? "✓" : "✕"; st.className = "acc-st " + (t.ok ? "ok" : "err"); st.title = t.msg; return; }
      if (act === "rename") { const a = ACC.list(kind).find((x) => x.id === id); const n = prompt("নতুন নাম:", a.name); if (n && n.trim()) { ACC.rename(kind, id, n.trim()); render(); } return; }
      if (act === "del") { if (confirm("এই অ্যাকাউন্ট (API key) মুছে ফেলবেন?")) { ACC.remove(kind, id); render(); } }
    });
    modal.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && ev.target.matches(".acc-key, .acc-name")) q("[data-act=add]", ev.target.closest(".acc-sec")).click();
    });
  });
  window.ACC = ACC;
})();
