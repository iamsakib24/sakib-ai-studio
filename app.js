/* =====================================================================
   Sakib AI Studio — Bangla voice clone + TTS (100% static, GitHub Pages)
   Engine: Google Gemini TTS (AI Studio API key). Key thake shudhu browser-er localStorage-e.
   ===================================================================== */
"use strict";
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const BN = "০১২৩৪৫৬৭৮৯";
const bn = (x) => String(x).replace(/\d/g, (d) => BN[d]);
const fmt = (s) => { s = Math.max(0, s || 0); return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const MAX_TEXT = 50000;        // ek bare koto okkhor
const maxText = () => MAX_TEXT;
const SR = 24000;
const LS = {
  get: (k, d) => { try { const v = localStorage.getItem("sas_" + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem("sas_" + k, JSON.stringify(v)); } catch {} },
  del: (k) => { try { localStorage.removeItem("sas_" + k); } catch {} },
};

/* =====================================================================
   1) TEXT PROCESSOR — auto pause er brain
   ===================================================================== */
const AUTO_PAUSES = { comma: 0.22, dash: 0.30, ellipsis: 0.60, sentence: 0.55, question: 0.65, exclaim: 0.60, paragraph: 1.00 };
const PACE = { slow: 1.35, normal: 1.0, fast: 0.72 };
const MAX_CHUNK = 260;
const MANUAL_RE = /\[\s*(?:থামো|থামুন|বিরতি|pause|p|break)\s*([0-9০-৯]+(?:[.৷][0-9০-৯]+)?)?\s*(?:s|sec|সে)?\s*\]/gi;
// bakko shesh: chinho (+ thik pore closing quote thakle seta-o ei bakker)
const SENT_RE = /(?:।|॥|\?|!|(?<!\.)\.(?!\.)(?=\s|$|["”’'])|\.{3,}|…)+["”’'»)]*/g;
const SOFT_RE = /(,|;|:|—|–)/g;
const SPEAKABLE = /[ঀ-৿A-Za-z0-9]/;

const bnNum = (s, d) => {
  if (!s) return d;
  const n = parseFloat(s.replace(/[০-৯]/g, (c) => BN.indexOf(c)).replace("৷", "."));
  return isNaN(n) ? d : Math.max(0, Math.min(10, n));
};
function classify(p) {
  p = p.trimEnd().replace(/["”’'»)]+$/, "");
  if (p.endsWith("...") || p.endsWith("…")) return "ellipsis";
  if (p.endsWith("?")) return "question";
  if (p.endsWith("!")) return "exclaim";
  if (/[।॥.]$/.test(p)) return "sentence";
  if (/[,;:]$/.test(p)) return "comma";
  if (/[—–]$/.test(p)) return "dash";
  return "sentence";
}
function splitKeep(text, re) {
  const out = []; let last = 0; re.lastIndex = 0; let m;
  while ((m = re.exec(text))) {
    const piece = text.slice(last, m.index + m[0].length).trim();
    if (piece) out.push(piece);
    last = m.index + m[0].length;
  }
  const tail = text.slice(last).trim(); if (tail) out.push(tail);
  return out;
}
const TAG_RE = /\[([^\[\]\n]{1,24})\]/g;
const PAUSE_ONE = new RegExp("^" + MANUAL_RE.source + "$", "i");
function buildChunks(text, { mode = "auto", pace = "normal", splitCommas = false, custom = {}, maxChunk = MAX_CHUNK, expressive = false, pauseScale = 1, mood = false, moodStrength = 1 } = {}) {
  const P = { ...AUTO_PAUSES };
  if (mode === "custom") for (const k in custom) if (k in P) P[k] = Math.max(0, Math.min(10, +custom[k] || 0));
  const f = mode === "auto" ? PACE[pace] || 1 : 1;
  text = (text || "").replace(/\r\n?/g, "\n").replace(/[ \t ]+/g, " ");
  if (typeof normalizeBangla === "function") text = normalizeBangla(text);
  const chunks = [];
  const addPause = (s, why) => { if (!chunks.length) return; const c = chunks[chunks.length - 1]; c.pause += s; c.reason += "+" + why; };
  const paras = text.split(/\n/);
  paras.forEach((para, pi) => {
    para = para.trim(); if (!para) return;
    // [থামো 1] = biroti, [দুঃখ] / [ভয়] … = ei paragraph e porer line gulor abeg
    const segs = []; let pos = 0; TAG_RE.lastIndex = 0; let m, forced = null;
    while ((m = TAG_RE.exec(para))) {
      const pm = m[0].match(PAUSE_ONE), md = typeof moodFromTag === "function" ? moodFromTag(m[1]) : null;
      if (!pm && !md) continue;
      segs.push([para.slice(pos, m.index), null, undefined]);
      segs.push(["", pm ? bnNum(pm[1], 1) : null, md || undefined]);
      pos = m.index + m[0].length;
    }
    segs.push([para.slice(pos), null, undefined]);
    for (const [segText, manual, tagMood] of segs) {
      if (tagMood) { forced = tagMood; continue; }
      if (manual !== null) { addPause(manual, "manual"); continue; }
      // bornona ar songlap alada: `সে বলল, "…"` -> `সে বলল,` + `"…"` (songlap e abeg, bornona shanto)
      const sents = splitKeep(segText, SENT_RE).flatMap((s) => ((expressive || mood) ? s.split(/(?<=[,:;—])\s*(?=["“‘«])/) : [s]).map((x) => x.trim()).filter(Boolean));
      for (const sent of sents) {
        if (!SPEAKABLE.test(sent)) { if (chunks.length) chunks[chunks.length - 1].text += sent; continue; }
        const kind = classify(sent);
        let pieces = [sent];
        if (splitCommas || sent.length > maxChunk) {
          const merged = [];
          for (const pc of splitKeep(sent, SOFT_RE)) {
            if (merged.length && (merged[merged.length - 1].length < 12 || !SPEAKABLE.test(pc))) merged[merged.length - 1] += " " + pc;
            else merged.push(pc);
          }
          pieces = merged;
        }
        pieces.forEach((pc, i) => {
          const last = i === pieces.length - 1, k = last ? kind : classify(pc);
          let base = P[k];
          if (mode === "auto" && last && k !== "comma") base += Math.min(0.25, sent.length / 600);
          chunks.push({ text: pc, pause: +(base * f).toFixed(3), reason: k, para: pi, forced });
        });
      }
    }
    const hasMore = paras.slice(pi + 1).some((x) => x.trim());
    if (hasMore && chunks.length) addPause(P.paragraph * f - chunks[chunks.length - 1].pause * 0.5, "paragraph");
  });
  if (chunks.length) chunks[chunks.length - 1].pause = 0;
  chunks.forEach((c, i) => {
    c.i = i;
    if (pauseScale !== 1 && !c.reason.includes("manual")) c.pause *= pauseScale;
    // manush ek mape thame na: ±12% halka bhinnota (deterministic, preview ar audio ek-i thake)
    if (mode === "auto" && c.pause > 0 && !c.reason.includes("manual")) {
      let h = 0; for (const ch of c.text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
      c.pause *= 0.88 + ((h % 1000) / 1000) * 0.24;
    }
    c.pause = Math.max(0, +c.pause.toFixed(3));
  });
  // 🎭 golper moto bhab: bakkor dhoron onujayi gati (speed) bodlano
  if (expressive && chunks.length) {
    chunks.forEach((c, i) => {
      const kind = c.reason.split("+")[0], prev = chunks[i - 1];
      let f = 1;
      const dialogue = /^["“‘'«]/.test(c.text.trim()) || /["“”]/.test(c.text);
      if (dialogue) { f *= 1.05; c.dlg = true; if (prev) prev.pause = +(prev.pause + 0.12).toFixed(3); }
      if (kind === "question") f *= 0.96;
      if (kind === "exclaim") f *= 1.04;
      if (kind === "ellipsis") f *= 0.9;                     // rohossho / dhire
      if (!prev || prev.reason.includes("paragraph")) f *= 0.97; // paragraph er shuru shanto
      if (i === chunks.length - 1 && chunks.length > 2) f *= 0.92; // golper shesh dhire
      c.rate = +f.toFixed(3);
    });
  }
  // 🎭 abeg: line er mood bujhe gati, biroti, jor bodlano
  if (typeof detectMoods === "function" && chunks.length) {
    if (mood) detectMoods(chunks, { strength: moodStrength });
    else chunks.forEach((c) => { c.mood = c.forced || "neutral"; c.intensity = c.forced && c.forced !== "neutral" ? 1 : 0; c.moodSrc = "tag"; });
    chunks.forEach((c, i) => {
      c.baseRate = c.rate || 1; c.moodRate = 1; c.gainDb = 0;
      const P = MOODS[c.mood], k = c.intensity || 0;
      if (!P || !k) return;
      c.moodRate = +(1 + (P.rate - 1) * k).toFixed(3);
      c.gainDb = +(P.gain * k).toFixed(2);
      c.rate = +(c.baseRate * c.moodRate).toFixed(3);
      const prev = chunks[i - 1];
      // notun abeg shuru hole ektu thama (age theke ek-i abeg hole na)
      if (prev && P.pre && prev.mood !== c.mood && !prev.reason.includes("manual")) prev.pause = +(prev.pause + P.pre * k).toFixed(3);
      if (c.pause > 0 && !c.reason.includes("manual")) c.pause = +(c.pause * (1 + (P.pauseMul - 1) * k)).toFixed(3);
    });
  }
  return chunks;
}

/* =====================================================================
   2) AUDIO UTILS — silence trim, stitch, WAV / MP3
   ===================================================================== */
function trimSilence(a, sr = SR, thDb = -42, keepMs = 35) {
  const win = Math.max(1, Math.floor(sr * 0.01)), n = Math.floor(a.length / win);
  let first = -1, last = -1;
  for (let i = 0; i < n; i++) {
    let s = 0; for (let j = i * win; j < (i + 1) * win; j++) s += a[j] * a[j];
    const db = 20 * Math.log10(Math.sqrt(s / win) + 1e-12);
    if (db > thDb) { if (first < 0) first = i; last = i; }
  }
  if (first < 0) return new Float32Array(0);
  const keep = Math.floor(sr * keepMs / 1000);
  return a.slice(Math.max(0, first * win - keep), Math.min(a.length, (last + 1) * win + keep));
}
function fadeEdges(a, sr = SR, ms = 12) {
  const n = Math.min(Math.floor(a.length / 2), Math.floor(sr * ms / 1000));
  for (let i = 0; i < n; i++) { const g = i / n; a[i] *= g; a[a.length - 1 - i] *= g; }
  return a;
}
function stitch(pieces, sr = SR, tone = true) {
  const parts = [], marks = []; let t = 0;
  for (const { audio, pause } of pieces) {
    const a = fadeEdges(trimSilence(audio, sr), sr);
    marks.push([t / sr, (t + a.length) / sr]); parts.push(a); t += a.length;
    if (pause > 0 && !tone) { const z = new Float32Array(Math.round(sr * pause)); parts.push(z); t += z.length; }
    else if (pause > 0) {
      // ekdom digital nirobota na diye khub halka ghorer awaj — shunte natural lage
      const z = new Float32Array(Math.round(sr * pause)); let prev = 0;
      for (let i = 0; i < z.length; i++) { prev = prev * 0.96 + (Math.random() * 2 - 1) * 0.04; z[i] = prev * 0.0035; }
      parts.push(z); t += z.length;
    }
  }
  const out = new Float32Array(t); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  let peak = 0; for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
  if (peak > 0.95 || (peak > 0 && peak < 0.5)) { const g = 0.95 / peak; for (let i = 0; i < out.length; i++) out[i] *= g; }
  return { audio: out, marks };
}
/* 🎭 abeg onujayi jor: rag/obak ektu jore, dukkho/fishfish ashte (mastering er pore, jate compressor shoman na kore dey) */
function applyMoodGain(audio, marks, gains, sr = SR) {
  if (!gains.some((g) => Math.abs(g || 0) > 0.1)) return audio;
  const ramp = Math.floor(sr * 0.04);
  marks.forEach(([s, e], i) => {
    const g = Math.pow(10, (gains[i] || 0) / 20); if (Math.abs(g - 1) < 0.01) return;
    const a = Math.round(s * sr), b = Math.min(audio.length, Math.round(e * sr));
    for (let j = a; j < b; j++) { const edge = Math.min(1, (j - a) / ramp, (b - j) / ramp); audio[j] *= 1 + (g - 1) * edge; }
  });
  const L = 0.89; // soft limiter, jate jore bola fete na jay
  for (let i = 0; i < audio.length; i++) {
    const x = audio[i], a = Math.abs(x);
    if (a > L) audio[i] = Math.sign(x) * (L + (1 - L) * Math.tanh((a - L) / (1 - L)));
  }
  return audio;
}
/* 🎚️ STUDIO MASTERING — ElevenLabs er moto polish: EQ + compressor + ekoi volume + limiter */
const MASTER = {
  story: { hp: 80, mud: -2,   pres: 2.5, air: 2,   thr: -22, ratio: 3, target: -19 },
  warm:  { hp: 70, mud: -1,   pres: 1.5, air: 1,   thr: -24, ratio: 2.5, target: -20, low: 1.5 },
  news:  { hp: 90, mud: -2.5, pres: 3.5, air: 2,   thr: -20, ratio: 4, target: -18 },
  light: { hp: 60, mud: 0,    pres: 0.5, air: 0.5, thr: -18, ratio: 2, target: -19 },
};
async function masterAudio(audio, preset = "story", sr = SR) {
  const p = MASTER[preset] || MASTER.story;
  if (!audio.length || typeof OfflineAudioContext === "undefined") return audio;
  const ctx = new OfflineAudioContext(1, audio.length, sr);
  const buf = ctx.createBuffer(1, audio.length, sr); buf.copyToChannel(audio, 0);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const f = (type, freq, gain = 0, Q = 0.8) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = freq; n.gain.value = gain; n.Q.value = Q; return n; };
  const chain = [
    f("highpass", p.hp, 0, 0.7),          // gum-gum awaj bad
    f("peaking", 300, p.mud, 1.0),        // "ghola" bhab kom
    f("lowshelf", 150, p.low || 0),       // ushnota (audiobook)
    f("peaking", 3200, p.pres, 0.9),      // sposhto uccharon
    f("highshelf", 9000, p.air),          // ujjolota
  ];
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = p.thr; comp.knee.value = 8; comp.ratio.value = p.ratio; comp.attack.value = 0.006; comp.release.value = 0.16;
  let node = src; for (const n of chain) { node.connect(n); node = n; } node.connect(comp); comp.connect(ctx.destination);
  src.start();
  const out = (await ctx.startRendering()).getChannelData(0).slice();
  // ekoi volume: kotha bola ongsher RMS -> target dBFS
  const win = Math.floor(sr * 0.05); let sum = 0, cnt = 0;
  for (let i = 0; i + win <= out.length; i += win) {
    let e = 0; for (let j = i; j < i + win; j++) e += out[j] * out[j];
    const rms = Math.sqrt(e / win); if (rms > 0.01) { sum += e / win; cnt++; }
  }
  if (cnt) {
    const g = Math.min(8, Math.pow(10, p.target / 20) / Math.sqrt(sum / cnt));
    // soft limiter -1 dBFS
    const L = 0.89;
    for (let i = 0; i < out.length; i++) {
      let x = out[i] * g; const a = Math.abs(x);
      if (a > L) x = Math.sign(x) * (L + (1 - L) * Math.tanh((a - L) / (1 - L)));
      out[i] = x;
    }
  }
  return out;
}
function addRoomTone(audio, marks, sr = SR, level = 0.0022) {
  // pause gulo te halka ghorer awaj (mastering er pore, jate noise bere na jay)
  let prev = 0, k = 0;
  for (let m = 0; m <= marks.length; m++) {
    const from = m === 0 ? 0 : Math.round(marks[m - 1][1] * sr), to = m < marks.length ? Math.round(marks[m][0] * sr) : 0;
    if (m === 0 || to <= from) continue;
    for (let i = from; i < to && i < audio.length; i++) {
      prev = prev * 0.96 + (Math.random() * 2 - 1) * 0.04; k++;
      const edge = Math.min(1, (i - from) / (sr * 0.02), (to - i) / (sr * 0.02));
      audio[i] += prev * level * edge;
    }
  }
  return audio;
}

function floatToInt16(a) {
  const o = new Int16Array(a.length);
  for (let i = 0; i < a.length; i++) o[i] = Math.max(-1, Math.min(1, a[i])) * 32767;
  return o;
}
function encodeWav(a, sr = SR) {
  const pcm = floatToInt16(a), buf = new ArrayBuffer(44 + pcm.length * 2), v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + pcm.length * 2, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true);
  v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, pcm.length * 2, true);
  new Int16Array(buf, 44).set(pcm);
  return new Blob([buf], { type: "audio/wav" });
}
async function decodeToMono(arrayBuf, sr = SR, maxSec = Infinity) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const src = await ctx.decodeAudioData(arrayBuf); ctx.close();
  const dur = Math.min(src.duration, maxSec);
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(dur * sr)), sr);
  const node = off.createBufferSource(); node.buffer = src; node.connect(off.destination); node.start(0, 0, dur);
  const out = await off.startRendering();
  return { data: out.getChannelData(0), duration: dur, original: src.duration };
}
let lamePromise = null;
function loadLame() {
  if (window.lamejs) return Promise.resolve(window.lamejs);
  return (lamePromise ||= new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "vendor/lame.min.js";
    s.onload = () => (window.lamejs ? res(window.lamejs) : rej(new Error("lamejs"))); s.onerror = rej;
    document.head.appendChild(s);
  }));
}
async function wavToMp3(wavBlob) {
  const lame = await loadLame();
  const buf = await wavBlob.arrayBuffer(), dv = new DataView(buf), sr = dv.getUint32(24, true);
  const pcm = new Int16Array(buf, 44), enc = new lame.Mp3Encoder(1, sr, 128), out = [];
  for (let i = 0; i < pcm.length; i += 1152) { const b = enc.encodeBuffer(pcm.subarray(i, i + 1152)); if (b.length) out.push(new Uint8Array(b)); }
  const e = enc.flush(); if (e.length) out.push(new Uint8Array(e));
  return new Blob(out, { type: "audio/mpeg" });
}

/* =====================================================================
   3) GOOGLE GEMINI TTS — Google AI Studio API key diye
   - nijer kontho clone (Voice replication: nomuna + sommotir bakko)
   - Google er toiri kontho (Kore, Puck, Zephyr …)
   - abeg/dhoron lekha diye (speech_metadata.style) + <long pause> tag
   API key thake shudhu ei browser er localStorage e.
   ===================================================================== */
const GM = {
  base: "https://generativelanguage.googleapis.com/v1beta",
  key: () => (window.ACC ? ACC.key("gemini") : ""),   // চালু Gemini অ্যাকাউন্টের key
  model: () => LS.get("gemini_model", "gemini-3.8-flash-tts"),
  cloneModel: "gemini-3.8-flash-tts",
  flags: { oldVoiceCfg: false, noMeta: false },
  async req(path, opts = {}) {
    const key = GM.key();
    if (!key) throw Object.assign(new Error("আগে সেটিংসে Google AI Studio API key দিন"), { status: 401 });
    let r;
    try {
      r = await fetch(GM.base + path, {
        ...opts,
        headers: { "x-goog-api-key": key, ...(opts.body ? { "Content-Type": "application/json" } : {}), ...(opts.headers || {}) },
      });
    } catch { throw Object.assign(new Error("ইন্টারনেট সংযোগ পরীক্ষা করুন"), { status: 0 }); }
    if (!r.ok) {
      let j = {}; try { j = await r.json(); } catch {}
      const er = j.error || {}, msg = String(er.message || r.statusText || "");
      let text;
      if (r.status === 400 && /api key/i.test(msg)) text = "API key ভুল — AI Studio থেকে আবার কপি করে দিন";
      else if (r.status === 401) text = "API key কাজ করছে না";
      else if (r.status === 403) text = `অনুমতি নেই — ${msg.slice(0, 180)}`;
      else if (r.status === 429) text = "Google-এর লিমিট শেষ (প্রতি মিনিট বা দিনের) — একটু পরে আবার চেষ্টা করুন";
      else if (r.status === 404 && /model/i.test(msg)) text = `এই মডেল আপনার key-তে নেই: ${GM.model()}`;
      else text = `Google (${r.status}): ${msg.slice(0, 220)}`;
      const rd = (er.details || []).find((d) => d.retryDelay)?.retryDelay;
      throw Object.assign(new Error(text), { status: r.status, raw: msg.toLowerCase(), retryAfter: rd ? parseFloat(rd) : 0 });
    }
    return r.status === 204 ? {} : r.json();
  },
  check: () => GM.req(`/models/${GM.model()}`),
  async listVoices(q = {}) {
    const p = new URLSearchParams({ page_size: "200", ...q });
    const j = await GM.req(`/voices?${p}`);
    return j.voices || [];
  },
  // nijer kontho: nomuna (10–30 se) + ek-i konthe sommotir bakko
  async createVoice(name, srcWav, consentWav) {
    const body = {
      store: true,
      voice: {
        model: GM.cloneModel, type: "replicated", display_name: name,
        replicated: {
          source_audio: { mime_type: "audio/wav", data: await blobToB64(srcWav) },
          consent_audio: { mime_type: "audio/wav", data: await blobToB64(consentWav) },
        },
      },
    };
    const j = await GM.req("/voices", { method: "POST", body: JSON.stringify(body) });
    const v = j.voice || j;
    const id = v.id || (v.name || "").replace(/^voices\//, "");
    if (!id) throw new Error("Google ভয়েস ID দেয়নি — আবার চেষ্টা করুন");
    return id;
  },
  deleteVoice: (id) => GM.req(`/voices/${String(id).replace(/^voices\//, "")}`, { method: "DELETE" }).catch(() => {}),
  async tts(voiceId, text, style) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const part = { text };
      if (style && !GM.flags.noMeta) part.speech_metadata = { style };
      if (style && GM.flags.noMeta) part.text = `Read the following text aloud. Style: ${style}\n\n${text}`;
      const isCustom = /^voice(key)?_/.test(voiceId);
      const speechConfig = GM.flags.oldVoiceCfg && !isCustom
        ? { voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceId } } }
        : { voiceConfig: { voice: voiceId } };
      try {
        const j = await GM.req(`/models/${GM.model()}:generateContent`, {
          method: "POST",
          body: JSON.stringify({ contents: [{ role: "user", parts: [part] }], generationConfig: { responseModalities: ["AUDIO"], speechConfig } }),
        });
        const p = (j.candidates?.[0]?.content?.parts || []).find((x) => (x.inlineData || x.inline_data)?.data);
        if (!p) {
          const why = j.candidates?.[0]?.finishReason || j.promptFeedback?.blockReason || "খালি উত্তর";
          throw Object.assign(new Error(`Google অডিও দেয়নি (${why})`), { status: 500 });
        }
        return await audioFromInline(p.inlineData || p.inline_data);
      } catch (e) {
        if (e.status !== 400) throw e;
        // purono model/API hole field er nam alada — nije thik kore abar chesta
        const m = e.raw || "";
        if (/speech_?metadata/.test(m) && !GM.flags.noMeta) { GM.flags.noMeta = true; continue; }
        if (/voice_?config|"voice"|voice name|prebuilt/.test(m) && !GM.flags.oldVoiceCfg && !isCustom) { GM.flags.oldVoiceCfg = true; continue; }
        throw e;
      }
    }
    throw new Error("TTS ব্যর্থ হয়েছে");
  },
};
async function blobToB64(blob) {
  const u8 = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
function resampleLinear(f, from, to) {
  if (from === to) return f;
  const n = Math.round((f.length * to) / from), out = new Float32Array(n), r = from / to;
  for (let i = 0; i < n; i++) { const x = i * r, a = Math.floor(x), t = x - a; out[i] = (f[a] || 0) * (1 - t) + (f[a + 1] || 0) * t; }
  return out;
}
// Gemini er audio: WAV (RIFF) ba kacha PCM (audio/L16;rate=24000) -> Float32 @ 24 kHz
async function audioFromInline({ data, mimeType = "", mime_type = "" }) {
  const mime = (mimeType || mime_type).toLowerCase();
  const bin = atob(data), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  if (/mpeg|mp3|ogg|opus|flac/.test(mime)) return (await decodeToMono(u8.buffer, SR)).data;
  let rate = +(mime.match(/rate=(\d+)/)?.[1] || SR), bytes = u8, ch = 1;
  if (u8[0] === 0x52 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x46) {
    const dv = new DataView(u8.buffer); let p = 12, bits = 16;
    while (p + 8 <= u8.length) {
      const id = String.fromCharCode(u8[p], u8[p + 1], u8[p + 2], u8[p + 3]), sz = dv.getUint32(p + 4, true);
      if (id === "fmt ") { ch = dv.getUint16(p + 10, true); rate = dv.getUint32(p + 12, true); bits = dv.getUint16(p + 22, true); }
      if (id === "data") { bytes = u8.subarray(p + 8, Math.min(u8.length, p + 8 + sz)); break; }
      p += 8 + sz + (sz & 1);
    }
    if (bits !== 16) return (await decodeToMono(u8.buffer, SR)).data;
  }
  const n = Math.floor(bytes.length / 2 / ch), dv = new DataView(bytes.buffer, bytes.byteOffset, n * 2 * ch), f = new Float32Array(n);
  for (let i = 0; i < n; i++) f[i] = dv.getInt16(i * 2 * ch, true) / 32768;
  return resampleLinear(f, rate, SR);
}

/* ---------- Google er toiri kontho (prebuilt) ---------- */
const G_VOICES = [
  ["Kore", "নারী", "দৃঢ়"], ["Puck", "পুরুষ", "প্রাণবন্ত"], ["Zephyr", "নারী", "উজ্জ্বল"], ["Charon", "পুরুষ", "তথ্যবহুল"],
  ["Fenrir", "পুরুষ", "উত্তেজিত"], ["Leda", "নারী", "তরুণ"], ["Orus", "পুরুষ", "দৃঢ়"], ["Aoede", "নারী", "হালকা মেজাজ"],
  ["Callirrhoe", "নারী", "সহজ-সরল"], ["Autonoe", "নারী", "উজ্জ্বল"], ["Enceladus", "পুরুষ", "নিঃশ্বাসভরা"], ["Iapetus", "পুরুষ", "স্পষ্ট"],
  ["Umbriel", "পুরুষ", "সহজ-সরল"], ["Algieba", "পুরুষ", "মসৃণ"], ["Despina", "নারী", "মসৃণ"], ["Erinome", "নারী", "স্পষ্ট"],
  ["Algenib", "পুরুষ", "ভারী গলা"], ["Rasalgethi", "পুরুষ", "তথ্যবহুল"], ["Laomedeia", "নারী", "প্রাণবন্ত"], ["Achernar", "নারী", "কোমল"],
  ["Alnilam", "পুরুষ", "দৃঢ়"], ["Schedar", "পুরুষ", "সমান"], ["Gacrux", "নারী", "পরিণত"], ["Pulcherrima", "নারী", "সপ্রতিভ"],
  ["Achird", "পুরুষ", "বন্ধুসুলভ"], ["Zubenelgenubi", "পুরুষ", "সাধারণ"], ["Vindemiatrix", "নারী", "নরম"], ["Sadachbia", "পুরুষ", "চঞ্চল"],
  ["Sadaltager", "পুরুষ", "জ্ঞানী"], ["Sulafat", "নারী", "উষ্ণ"],
];
const PREVIEW_TEXT = "আসসালামু আলাইকুম। আজ আমি আপনাদের একটা সুন্দর গল্প শোনাবো।";

/* ---------- lekha -> Gemini er jonno dhoron (style) ---------- */
const STYLE_BASE = {
  story: "a warm, engaging storyteller narrating a Bangla story — vivid and natural, acting out the dialogue with feeling",
  audiobook: "a calm, clear audiobook narrator with steady, unhurried pacing",
  news: "a professional Bangla news presenter — crisp, neutral and clear",
  talk: "a friendly, natural conversational tone",
  drama: "a highly dramatic, theatrical performance with strong emotion and tension",
};
const MOOD_STYLE = {
  happy: "joyful and smiling, bright energy",
  sad: "sad and heavy-hearted, softer and slower, a slight tremble in the voice",
  fear: "scared and tense, hushed and suspenseful",
  angry: "angry and forceful, sharp and intense",
  surprise: "surprised and astonished",
  whisper: "whispering very softly and quietly",
  calm: "gentle, tender and soothing",
};
const ACCENT = {
  bd: "Speak in Bangla with a natural standard Bangladeshi (Dhaka) accent.",
  in: "Speak in Bangla with a natural Kolkata (West Bengal) accent.",
};
function styleFor(g) {
  const s = [ACCENT[state.accent] || ACCENT.bd, `Delivery: ${STYLE_BASE[activeStyle()] || STYLE_BASE.story}.`];
  if (g.mood !== "neutral" && g.intensity > 0 && MOOD_STYLE[g.mood]) {
    s.push(`Emotion for this line: ${g.intensity >= 0.75 ? "strongly " : g.intensity < 0.55 ? "slightly " : ""}${MOOD_STYLE[g.mood]}.`);
  }
  if (g.dlg) s.push("This is a character speaking — act it out naturally.");
  const sp = state.settings.speed * (g.rate || 1);
  if (sp < 0.9) s.push("Pace: slow."); else if (sp < 0.97) s.push("Pace: slightly slow.");
  else if (sp > 1.1) s.push("Pace: fast."); else if (sp > 1.03) s.push("Pace: slightly fast.");
  const extra = (state.customStyle || "").trim();
  if (extra) s.push(`Extra direction: ${extra}`);
  return s.join(" ");
}
// pashapashi ek-i paragraph + ek-i abeg er line gulo ek request e: kom request (Google er limit), aro swabhabik sur
const GROUP_CHARS = 420;
const isDlg = (t) => /["“”«»]/.test(t);
function groupChunks(chunks) {
  const groups = []; let g = null;
  chunks.forEach((c, i) => {
    const mood = c.intensity ? c.mood || "neutral" : "neutral", prev = chunks[i - 1], dlg = isDlg(c.text);
    const join = g && g.para === c.para && g.mood === mood && g.dlg === dlg && !(prev.reason || "").includes("manual")
      && g.text.length + c.text.length < GROUP_CHARS;
    if (join) {
      g.text += (prev.pause >= 0.9 && !GM.flags.noMeta ? " <long pause> " : " ") + c.text;
      g.plain += " " + c.text; g.idx.push(i); g.pause = c.pause;
    } else {
      g = { para: c.para, mood, intensity: c.intensity || 0, dlg, text: c.text, plain: c.text, idx: [i], pause: c.pause,
        rate: c.rate || 1, gainDb: c.gainDb || 0, reason: c.reason, moodSrc: c.moodSrc };
      groups.push(g);
    }
  });
  groups.forEach((x) => (x.reason = chunks[x.idx[x.idx.length - 1]].reason));
  return groups;
}

/* =====================================================================
   4) STORAGE — IndexedDB (audio history + voice samples)
   ===================================================================== */
const DB = {
  db: null,
  open() {
    return (this._p ||= new Promise((res, rej) => {
      const r = indexedDB.open("sakib-ai-studio", 2);
      r.onupgradeneeded = () => {
        const d = r.result;
        for (const [n, o] of [["history", { keyPath: "id" }], ["samples", undefined], ["chats", { keyPath: "id" }]]) if (!d.objectStoreNames.contains(n)) d.createObjectStore(n, o);
      };
      r.onsuccess = () => { this.db = r.result; res(this.db); }; r.onerror = () => rej(r.error);
    }));
  },
  async tx(store, mode, fn) {
    const d = await this.open();
    return new Promise((res, rej) => { const t = d.transaction(store, mode), s = t.objectStore(store), q = fn(s); t.oncomplete = () => res(q?.result); t.onerror = () => rej(t.error); });
  },
  put: (store, val, key) => DB.tx(store, "readwrite", (s) => s.put(val, key)),
  get: (store, key) => DB.tx(store, "readonly", (s) => s.get(key)),
  del: (store, key) => DB.tx(store, "readwrite", (s) => s.delete(key)),
  all: (store) => DB.tx(store, "readonly", (s) => s.getAll()),
};

/* =====================================================================
   5) UI
   ===================================================================== */
const state = {
  voices: LS.get("voices_g", []), selected: LS.get("voice_g", null),
  mode: "auto", pace: "normal", custom: {}, settings: { speed: 1 },
  sample: null, consentClip: null, output: null, busy: false,
};
function toast(msg, err = false) {
  const t = $("#toast"); t.textContent = msg; t.className = "toast show" + (err ? " err" : "");
  clearTimeout(t._h); t._h = setTimeout(() => (t.className = "toast"), 4200);
}
function openModal(id) { $(id).hidden = false; }
function closeModal(el) {
  el.closest(".modal").hidden = true;
  if (el.closest("#cloneModal")) stopRec(true);
}
$$("[data-close]").forEach((b) => b.addEventListener("click", () => closeModal(b)));
$$(".modal").forEach((m) => m.addEventListener("click", (e) => { if (e.target === m) closeModal(m.firstElementChild); }));
addEventListener("keydown", (e) => { if (e.key === "Escape") $$(".modal:not([hidden])").forEach((m) => closeModal(m.firstElementChild)); });

/* ---------- status / accounts ---------- */
const modelName = (m = GM.model()) => (/lite/.test(m) ? "⚡ Flash-Lite" : "💎 Flash");
async function refreshStatus() {
  const box = $("#engineStatus"); if (!box) return;
  const a = ACC.active("gemini");
  box.innerHTML = a
    ? `<span class="pill ok clickable" data-settings title="অ্যাকাউন্ট বদলাতে চাপুন">✨ ${esc(a.name)} · ${modelName()}</span>`
    : `<span class="pill warn clickable" data-settings>Gemini অ্যাকাউন্ট যোগ করুন</span>`;
  $("#voiceNoKey").hidden = !!a;
}
$("#engineStatus").addEventListener("click", (e) => { if (e.target.closest("[data-settings]")) openSettings(); });
function openSettings() { ACC.open("gemini"); }
ACC.onChange((kind) => {
  if (kind !== "gemini") return;
  Object.keys(GM.flags).forEach((k) => (GM.flags[k] = false));
  if (ACC.active("gemini") && !state.voices.length) addGoogleVoice("Kore", true);
  refreshStatus();
});

/* ---------- voices ---------- */
function saveVoices() { LS.set("voices_g", state.voices); LS.set("voice_g", state.selected); }
const gInfo = (id) => G_VOICES.find((x) => x[0] === id);
function renderVoices() {
  if (!state.voices.find((v) => v.id === state.selected)) state.selected = state.voices[0]?.id || null;
  $("#voiceEmpty").hidden = state.voices.length > 0;
  $("#voiceList").innerHTML = state.voices.map((v) => {
    const gi = v.kind === "google" ? gInfo(v.id) : null;
    const sub = v.kind === "clone" ? `🧬 নিজের কণ্ঠ (ক্লোন)${v.duration ? ` · ${bn(v.duration)} সে নমুনা` : ""}` : `Google কণ্ঠ${gi ? ` · ${gi[1]} · ${gi[2]}` : ""}`;
    return `
    <li class="voice ${v.id === state.selected ? "sel" : ""}" data-id="${esc(v.id)}">
      <div class="avatar ${v.kind === "google" ? "g" : ""}">${esc((v.name.trim()[0] || "S").toUpperCase())}</div>
      <div class="voice-meta">
        <div class="voice-name">${esc(v.name)}</div>
        <div class="voice-sub">${sub}</div>
      </div>
      <button class="icon-btn" data-act="play" title="${v.kind === "clone" ? "নমুনা শুনুন" : "কণ্ঠটা শুনুন"}">▶</button>
      <button class="icon-btn danger" data-act="del" title="মুছুন">🗑</button>
    </li>`;
  }).join("");
  const v = state.voices.find((x) => x.id === state.selected);
  $("#selectedVoice").innerHTML = v ? `ভয়েস: <b>${esc(v.name)}</b> <small>· ${v.kind === "clone" ? "🧬 ক্লোন" : "Google"}</small>` : "কোনো ভয়েস সিলেক্ট করা হয়নি";
  saveVoices();
}
const samplePlayer = new Audio();
async function previewGoogle(id, btn) {
  const key = `g:${id}:${GM.model()}`;
  let blob = await DB.get("samples", key).catch(() => null);
  if (!blob) {
    const old = btn?.textContent; if (btn) btn.textContent = "…";
    try { blob = encodeWav(await GM.tts(id, PREVIEW_TEXT, ACCENT.bd + " Warm, friendly tone.")); await DB.put("samples", blob, key).catch(() => {}); }
    catch (e) { toast(e.message, true); if (e.status === 401) openSettings(); return; }
    finally { if (btn) btn.textContent = old; }
  }
  samplePlayer.src = URL.createObjectURL(blob); samplePlayer.play();
}
$("#voiceList").addEventListener("click", async (e) => {
  const li = e.target.closest(".voice"); if (!li) return;
  const id = li.dataset.id, act = e.target.closest("[data-act]")?.dataset.act, voice = state.voices.find((v) => v.id === id);
  if (act === "play") {
    if (voice.kind === "google") return previewGoogle(id, e.target.closest("[data-act]"));
    const blob = await DB.get("samples", id).catch(() => null);
    if (blob) { samplePlayer.src = URL.createObjectURL(blob); samplePlayer.play(); } else toast("এই ডিভাইসে নমুনা নেই", true);
    return;
  }
  if (act === "del") {
    if (voice.kind === "clone") {
      const remote = confirm("Google অ্যাকাউন্ট থেকেও এই ক্লোন কণ্ঠ মুছে ফেলবেন?\n\nOK = সব জায়গা থেকে মুছুন\nCancel = শুধু এই তালিকা থেকে সরান");
      if (remote) await GM.deleteVoice(id);
      DB.del("samples", id).catch(() => {});
    }
    state.voices = state.voices.filter((v) => v.id !== id);
    renderVoices(); toast("ভয়েস সরানো হয়েছে"); return;
  }
  state.selected = id; renderVoices();
});
function addGoogleVoice(id, quiet = false) {
  const gi = gInfo(id);
  if (!state.voices.find((v) => v.id === id)) state.voices.push({ id, name: gi ? `${id} (${gi[1]})` : id, kind: "google", created: Date.now() });
  state.selected = id; renderVoices();
  if (!quiet) toast(`${id} কণ্ঠ যোগ হয়েছে`);
}
// Google voice picker
function openGVoices() {
  if (!GM.key()) { toast("আগে সেটিংসে Google API key দিন", true); return openSettings(); }
  const f = $("#gFilter").dataset.v || "all";
  $("#gList").innerHTML = G_VOICES.filter((x) => f === "all" || x[1] === f).map(([id, g, d]) => `
    <li data-id="${id}">
      <div class="avatar g">${id[0]}</div>
      <div class="voice-meta"><div class="voice-name">${id}</div><div class="voice-sub">${g} · ${d}</div></div>
      <button class="icon-btn" data-act="play" title="শুনুন">▶</button>
      <button class="btn btn-ghost btn-sm" data-act="add">${state.voices.find((v) => v.id === id) ? "✓ আছে" : "যোগ করুন"}</button>
    </li>`).join("");
  openModal("#gModal");
}
$("#openGVoices").addEventListener("click", openGVoices);
$("#emptyGoogle").addEventListener("click", openGVoices);
$("#gFilter").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  $("#gFilter").dataset.v = b.dataset.v; $$("#gFilter button").forEach((x) => x.classList.toggle("on", x === b)); openGVoices();
});
$("#gList").addEventListener("click", (e) => {
  const li = e.target.closest("li"), act = e.target.closest("[data-act]")?.dataset.act; if (!li || !act) return;
  if (act === "play") return previewGoogle(li.dataset.id, e.target.closest("[data-act]"));
  addGoogleVoice(li.dataset.id); openGVoices();
});
// onno device e banano clone kontho Google theke ana
$("#syncVoices").addEventListener("click", async () => {
  try {
    const list = await GM.listVoices({ type: "replicated" });
    let added = 0;
    for (const v of list) {
      const id = v.id || (v.name || "").replace(/^voices\//, "");
      if (id && !state.voices.find((x) => x.id === id)) { state.voices.push({ id, name: v.display_name || v.displayName || "ক্লোন কণ্ঠ", kind: "clone", created: Date.now() }); added++; }
    }
    renderVoices(); toast(added ? `${bn(added)}টি ক্লোন কণ্ঠ যোগ হয়েছে` : "নতুন কোনো ক্লোন কণ্ঠ পাওয়া যায়নি");
  } catch (e) { toast(e.message, true); if (e.status === 401) openSettings(); }
});


/* ---------- history ---------- */
const urls = new Map();
const blobUrl = (key, blob) => { if (!urls.has(key)) urls.set(key, URL.createObjectURL(blob)); return urls.get(key); };
async function loadHistory() {
  const items = (await DB.all("history").catch(() => [])).sort((a, b) => b.created - a.created);
  $("#historyList").innerHTML = items.length ? items.slice(0, 15).map((x) => `
    <li data-id="${x.id}">
      <div style="min-width:0"><div class="h-title">${esc(x.title)}</div>
      <div class="h-sub">${esc(x.voice)} · ${fmt(x.duration)}</div></div>
      <button class="icon-btn danger" data-del="${x.id}" title="মুছুন">✕</button>
    </li>`).join("") : `<li class="muted small" style="cursor:default">এখনো কিছু তৈরি হয়নি</li>`;
  $("#historyList").onclick = async (e) => {
    const del = e.target.closest("[data-del]");
    if (del) { e.stopPropagation(); await DB.del("history", del.dataset.del); return loadHistory(); }
    const li = e.target.closest("li[data-id]"); if (!li) return;
    const item = items.find((x) => x.id === li.dataset.id); if (item) showOutput(item, false);
  };
  // purono gulo muche fela (30 tar beshi rakhbo na)
  for (const old of items.slice(30)) DB.del("history", old.id);
}

/* ---------- editor ---------- */
const ta = $("#textInput");
function updateCount() {
  const n = ta.value.length;
  $("#charCount").textContent = `${bn(n.toLocaleString("en"))} / ${bn(maxText().toLocaleString("en"))}`;
  $("#charCount").style.color = n > maxText() ? "var(--red)" : "";
}
$$("[data-insert]").forEach((b) => b.addEventListener("click", () => {
  const ins = b.dataset.insert, pad = ins.startsWith("[") ? ` ${ins} ` : ins;
  ta.setRangeText(pad, ta.selectionStart, ta.selectionEnd, "end"); ta.focus(); onText();
}));
let tmr;
function onText() { updateCount(); clearTimeout(tmr); tmr = setTimeout(analyze, 200); LS.set("text", ta.value); }
ta.addEventListener("input", onText);
const MOOD_LEVEL = { low: 0.6, mid: 1, high: 1.4 };
const opts = () => ({ mode: state.mode, pace: state.pace, splitCommas: $("#splitCommas").checked, custom: state.custom,
  expressive: state.mode === "auto" && $("#expressive").checked, pauseScale: state.mode === "auto" ? state.pauseScale || 1 : 1,
  mood: $("#moodToggle").checked, moodStrength: (state.moodStrength ?? 1) * (MOOD_LEVEL[state.moodLevel] || 1) });
function badge(p) {
  if (!p) return "";
  return `<span class="pz ${p >= 1 ? "lg" : p < 0.35 ? "sm" : ""}" title="বিরতি">${bn(p.toFixed(p < 1 ? 2 : 1))} সে</span>`;
}
function moodBadge(c) {
  const M = typeof MOODS !== "undefined" && MOODS[c.mood];
  if (!M || !c.intensity || c.mood === "neutral") return "";
  return `<i class="mz" title="${esc(M.name)} · মাত্রা ${bn(Math.round(c.intensity * 100))}%${c.moodSrc === "tag" ? " (আপনার ট্যাগ)" : ""}">${M.emoji}</i>`;
}
function chunksHTML(chunks) {
  return chunks.map((c, i) => {
    const tip = [c.rate && c.rate !== 1 ? `গতি ×${c.rate}` : "", c.gainDb ? `জোর ${c.gainDb > 0 ? "+" : ""}${c.gainDb} dB` : ""].filter(Boolean).join(" · ");
    const mc = c.mood && c.mood !== "neutral" && c.intensity ? ` m-${c.mood}` : "";
    return `<span class="seg-text${c.dlg ? " dlg" : ""}${c.rate && c.rate < 0.95 ? " slow" : ""}${mc}" data-i="${i}" ${tip ? `title="${tip}"` : ""}>${moodBadge(c)}${esc(c.text)}</span>${badge(c.pause)}${(c.reason || "").includes("paragraph") ? `<span class="pz-break"></span>` : ""}`;
  }).join("");
}
function analyze() {
  if (state.style === "auto" && typeof refreshStyleLabel === "function") refreshStyleLabel();
  if (!ta.value.trim()) { $("#pauseMap").innerHTML = `<span class="muted">লেখা দিলে এখানে দেখাবে কোথায় কতক্ষণ থামবে।</span>`; $("#mapStats").textContent = ""; return; }
  const ch = buildChunks(ta.value.slice(0, maxText()), opts());
  const total = ch.reduce((s, c) => s + c.pause, 0);
  const eng = typeof findEnglish === "function" ? findEnglish(ta.value) : [];
  $("#pauseMap").innerHTML = chunksHTML(ch) + (eng.length
    ? `<div class="warn-note" style="flex-basis:100%">⚠️ ইংরেজি অক্ষরের শব্দ ঠিকমতো পড়তে পারে না, বাদ পড়তে পারে — বাংলায় লিখুন: <b>${esc(eng.slice(0, 8).join(", "))}</b>${eng.length > 8 ? " …" : ""}<br><small>যেমন: Computer → কম্পিউটার, Facebook → ফেসবুক</small></div>` : "");
  const mc = {};
  for (const c of ch) if (c.mood && c.mood !== "neutral" && c.intensity) mc[c.mood] = (mc[c.mood] || 0) + 1;
  const ms = Object.entries(mc).sort((a, b) => b[1] - a[1]).map(([m, n]) => `${MOODS[m].emoji}${bn(n)}`).join(" ");
  $("#mapStats").textContent = `· ${bn(ch.length)} অংশ · মোট বিরতি ${bn(total.toFixed(1))} সে${ms ? ` · আবেগ ${ms}` : ""}`;
}


/* ---------- 🎙️ style presets (lekha dekhe bolar dhoron) ---------- */
const PRESETS = {
  story:     { name: "📖 গল্প",     pace: "normal", expressive: true,  pauseScale: 1.0,  speed: 1.0,  stability: 0.45, similarity: 0.85, style: 0.25, master: "story", mood: 1 },
  audiobook: { name: "🎧 অডিওবুক",  pace: "normal", expressive: true,  pauseScale: 1.15, speed: 0.95, stability: 0.6,  similarity: 0.85, style: 0.1,  master: "warm",  mood: 0.8 },
  news:      { name: "📰 খবর",      pace: "normal", expressive: false, pauseScale: 0.85, speed: 1.03, stability: 0.7,  similarity: 0.8,  style: 0,    master: "news",  mood: 0.25 },
  talk:      { name: "💬 স্বাভাবিক", pace: "normal", expressive: true,  pauseScale: 0.9,  speed: 1.0,  stability: 0.4,  similarity: 0.85, style: 0.15, master: "story", mood: 0.7 },
  drama:     { name: "🎭 নাটকীয়",   pace: "normal", expressive: true,  pauseScale: 1.2,  speed: 0.97, stability: 0.3,  similarity: 0.85, style: 0.45, master: "story", mood: 1.3 },
};
function detectStyle(text) {
  const t = text || "";
  const sents = (t.match(/[^।?!…]+[।?!…]+/g) || []).length || 1;
  const dlg = (t.match(/["“”«»]/g) || []).length / 2;
  const exc = (t.match(/!/g) || []).length;
  const news = (t.match(/জানিয়েছেন|বলেছেন|প্রতিবেদন|অনুযায়ী|সরকার|মন্ত্রী|শতাংশ|কোটি|সংবাদ|আজ সকালে|গতকাল/g) || []).length;
  if (news >= 3 && dlg < 2) return "news";
  if (exc / sents > 0.25 && dlg >= 2) return "drama";
  if (dlg / sents >= 0.12 || /একদিন|হঠাৎ|তারপর|গল্প|রাজা|গ্রামে/.test(t)) return t.length > 2500 && dlg / sents < 0.2 ? "audiobook" : "story";
  if (t.length > 1800) return "audiobook";
  return "talk";
}
state.style = LS.get("style", "auto");
const activeStyle = () => (state.style === "auto" ? detectStyle(ta.value) : state.style);
function setSlider(sel, v, digits = 2) {
  const row = $(sel); if (!row) return;
  $("input", row).value = v; $("output", row).textContent = (+v).toFixed(digits);
}
function applyPreset(key) {
  const p = PRESETS[key]; if (!p) return;
  state.pace = p.pace; $$("#paceSeg button").forEach((b) => b.classList.toggle("on", b.dataset.v === p.pace));
  $("#expressive").checked = p.expressive;
  state.pauseScale = p.pauseScale;
  state.settings.speed = p.speed; setSlider(".slider-row.v[data-s=speed]", p.speed);
  state.master = p.master; state.moodStrength = p.mood ?? 1;
}
function refreshStyleLabel(force = false) {
  const k = activeStyle();
  $("#styleDetected").textContent = state.style === "auto" && ta.value.trim() ? `· এই লেখার জন্য বাছাই: ${PRESETS[k].name}` : "";
  if (force || state.appliedStyle !== k) { applyPreset(k); state.appliedStyle = k; }  // shudhu style bodlale — user er slider bodol thake
}
$$("#styleChips button").forEach((b) => b.classList.toggle("on", b.dataset.v === state.style));
$("#styleChips").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  state.style = b.dataset.v; LS.set("style", state.style);
  $$("#styleChips button").forEach((x) => x.classList.toggle("on", x === b));
  if (state.mode !== "auto") $("#modeSeg button[data-v=auto]").click();
  refreshStyleLabel(true); analyze();
  toast(state.style === "auto" ? `🎯 অটো — ${PRESETS[activeStyle()].name} স্টাইল বাছাই হয়েছে` : `${PRESETS[state.style].name} স্টাইল`);
});
$("#moodToggle").checked = LS.get("moodOn", true);
$("#moodToggle").addEventListener("change", () => { LS.set("moodOn", $("#moodToggle").checked); $("#moodLevel").classList.toggle("dim", !$("#moodToggle").checked); analyze(); });
state.moodLevel = LS.get("moodLevel", "mid");
$$("#moodLevel button").forEach((b) => b.classList.toggle("on", b.dataset.v === state.moodLevel));
$("#moodLevel").classList.toggle("dim", !$("#moodToggle").checked);
$("#moodLevel").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  state.moodLevel = b.dataset.v; LS.set("moodLevel", state.moodLevel);
  $$("#moodLevel button").forEach((x) => x.classList.toggle("on", x === b)); analyze();
});
$("#studioToggle").checked = LS.get("studio", true);
$("#studioToggle").addEventListener("change", () => LS.set("studio", $("#studioToggle").checked));

/* ---------- controls ---------- */
function seg(id, key) {
  $(id).addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    $$(`${id} button`).forEach((x) => x.classList.toggle("on", x === b));
    state[key] = b.dataset.v;
    if (key === "mode") { $("#autoBox").hidden = state.mode !== "auto"; $("#customBox").hidden = state.mode !== "custom"; }
    analyze();
  });
}
seg("#modeSeg", "mode"); seg("#paceSeg", "pace");
$("#splitCommas").addEventListener("change", analyze);
$("#expressive").checked = LS.get("expressive", true);
$("#autoPaste").checked = LS.get("autoPaste", false);
$("#expressive").addEventListener("change", () => { LS.set("expressive", $("#expressive").checked); analyze(); });
$("#autoPaste").addEventListener("change", () => LS.set("autoPaste", $("#autoPaste").checked));

/* ---------- ✨ auto sajao ---------- */
let beforeAuto = null;
function runAuto(silent = false) {
  const src = ta.value;
  if (!src.trim()) { if (!silent) toast("আগে লেখা দিন বা পেস্ট করুন", true); return; }
  const { text, stats } = autoArrange(src);
  if (text === src.trim()) { if (!silent) toast("লেখা আগে থেকেই সুন্দর সাজানো আছে ✨"); return; }
  beforeAuto = src; ta.value = text; $("#undoBtn").hidden = false; onText();
  if (state.mode !== "auto") $("#modeSeg button[data-v=auto]").click();
  const parts = [];
  if (stats.dari) parts.push(`${bn(stats.dari)}টি দাঁড়ি`);
  if (stats.split) parts.push(`${bn(stats.split)}টি লম্বা বাক্য ভাগ`);
  if (stats.trans) parts.push(`${bn(stats.trans)}টি নাটকীয় বিরতি`);
  if (stats.para) parts.push(`${bn(stats.para)}টি নতুন প্যারা`);
  if (stats.clean) parts.push(`${bn(stats.clean)}টি অপ্রয়োজনীয় চিহ্ন বাদ`);
  toast("✨ সাজানো হয়েছে" + (parts.length ? " — " + parts.join(", ") : ""));
}
$("#autoBtn").addEventListener("click", () => runAuto());
$("#undoBtn").addEventListener("click", () => {
  if (beforeAuto === null) return;
  ta.value = beforeAuto; beforeAuto = null; $("#undoBtn").hidden = true; onText(); toast("আগের লেখা ফিরিয়ে আনা হয়েছে");
});
ta.addEventListener("paste", () => setTimeout(() => {
  if (ta.value.trim().length < 40) return;
  if ($("#autoPaste").checked) runAuto(true);
  else { const b = $("#autoBtn"); b.classList.remove("pulse"); void b.offsetWidth; b.classList.add("pulse"); toast("✨ অটো সাজাও চাপলে লেখাটা গল্পের মতো সাজিয়ে দেবে"); }
}, 30));
$$("#customBox .slider-row").forEach((row) => {
  const inp = $("input", row), out = $("output", row), k = row.dataset.k;
  state.custom[k] = +inp.value;
  inp.addEventListener("input", () => { out.textContent = `${inp.value}s`; state.custom[k] = +inp.value; analyze(); });
});
/* ---------- কণ্ঠের সেটিং: মডেল, উচ্চারণ, বাড়তি নির্দেশ ---------- */
const QUALITY_HINT = {
  "gemini-3.8-flash-lite-tts": "⚡ দ্রুত ও সস্তা — লম্বা গল্প, অনেক অডিও বানাতে ভালো।",
  "gemini-3.8-flash-tts": "💎 সেরা মান — আবেগ আর উচ্চারণ সবচেয়ে স্বাভাবিক।",
};
function syncQuality() {
  $$("#qualitySeg button").forEach((b) => b.classList.toggle("on", b.dataset.v === GM.model()));
  $("#qualityHint").textContent = QUALITY_HINT[GM.model()] || "";
}
$("#qualitySeg").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  LS.set("gemini_model", b.dataset.v); Object.keys(GM.flags).forEach((k) => (GM.flags[k] = false)); syncQuality(); refreshStatus();
});
state.accent = LS.get("accent", "bd");
$$("#accentSeg button").forEach((b) => b.classList.toggle("on", b.dataset.v === state.accent));
$("#accentSeg").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  state.accent = b.dataset.v; LS.set("accent", state.accent); $$("#accentSeg button").forEach((x) => x.classList.toggle("on", x === b));
});
state.customStyle = LS.get("customStyle", "");
$("#customStyle").value = state.customStyle;
$("#customStyle").addEventListener("input", () => { state.customStyle = $("#customStyle").value; LS.set("customStyle", state.customStyle); });
$$(".slider-row.v").forEach((row) => {
  const inp = $("input", row), out = $("output", row), k = row.dataset.s;
  inp.addEventListener("input", () => { out.textContent = (+inp.value).toFixed(2); state.settings[k] = +inp.value; });
});

/* ---------- generate ---------- */
const CONCURRENCY = 3;   // ek sathe koyta request Google e
async function pool(items, n, fn) {
  let k = 0, stop = false;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (!stop && k < items.length) {
      const it = items[k++];
      try { await fn(it); } catch (e) { stop = true; throw e; }
    }
  }));
}
async function withRetry(fn, what, label) {
  for (let attempt = 1; ; attempt++) {
    try { return await fn(); }
    catch (e) {
      const limit = e.status === 429 ? 6 : 3;   // Google er minute-limit: opekkha kore abar
      if (attempt >= limit || [400, 401, 403, 404].includes(e.status)) { e.message = `${what}: ${e.message}`; throw e; }
      const wait = e.status === 429 ? Math.max(e.retryAfter || 0, 15 * attempt) : 3 * attempt;
      for (let s = Math.ceil(wait); s > 0; s--) {
        label.textContent = e.status === 429 ? `Google লিমিট — ${bn(s)} সে পর আবার চেষ্টা…` : `আবার চেষ্টা (${what})…`;
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
  }
}
$("#generateBtn").addEventListener("click", async () => {
  if (state.busy) return;
  if (!GM.key()) { toast("আগে সেটিংসে Google AI Studio API key দিন", true); return openSettings(); }
  const voice = state.voices.find((v) => v.id === state.selected);
  if (!voice) { toast("আগে একটি ভয়েস বাছুন বা ক্লোন করুন", true); return openGVoices(); }
  const text = ta.value.trim();
  if (!text) return toast("বাংলা লেখা দিন", true);
  if (text.length > MAX_TEXT) return toast(`সর্বোচ্চ ${bn(MAX_TEXT.toLocaleString("en"))} অক্ষর`, true);
  const chunks = buildChunks(text, { ...opts(), maxChunk: MAX_CHUNK });
  if (!chunks.length) return toast("পড়ার মতো কোনো লেখা নেই", true);
  const groups = groupChunks(chunks);

  const btn = $("#generateBtn"), label = $(".btn-text", btn);
  state.busy = true; btn.classList.add("loading"); $("#genProgress").hidden = false; $("#genFill").style.width = "0%";
  const t0 = performance.now();
  try {
    const audios = new Array(groups.length);
    let done = 0;
    label.textContent = `তৈরি হচ্ছে ০/${bn(groups.length)}`;
    await pool(groups.map((g, i) => ({ g, i })), CONCURRENCY, async ({ g, i }) => {
      audios[i] = await withRetry(() => GM.tts(voice.id, g.text, styleFor(g)), `অংশ ${bn(i + 1)}`, label);
      done++;
      const el = (performance.now() - t0) / 1000, eta = Math.round((el / done) * (groups.length - done));
      label.textContent = `তৈরি হচ্ছে ${bn(done)}/${bn(groups.length)}${eta > 20 ? ` · ~${bn(Math.ceil(eta / 60))} মিনিট বাকি` : ""}`;
      $("#genFill").style.width = `${(done / groups.length) * 100}%`;
    });
    // Gemini nije-i abeg dey, tai amader jor-bodol halka (30%)
    const pieces = groups.map((g, i) => ({ audio: audios[i], pause: i === groups.length - 1 ? 0 : g.pause, gainDb: g.gainDb * 0.3 }));
    label.textContent = "জোড়া লাগানো হচ্ছে…";
    const studio = $("#studioToggle").checked;
    let { audio, marks } = stitch(pieces, SR, !studio);
    if (studio) {
      label.textContent = "🎚️ স্টুডিও সাউন্ড…";
      try { audio = addRoomTone(await masterAudio(audio, "light"), marks); } catch (e) { console.warn("master failed", e); }
    }
    audio = applyMoodGain(audio, marks, pieces.map((p) => p.gainDb));
    const item = {
      id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      title: $("#titleInput").value.trim() || text.replace(/\s+/g, " ").slice(0, 48),
      voice: voice.name, duration: audio.length / SR, created: Date.now(),
      segments: groups.map((g, i) => ({ text: g.plain, start: marks[i][0], end: marks[i][1], pause: pieces[i].pause, reason: g.reason, mood: g.mood, intensity: g.intensity, moodSrc: g.moodSrc })),
      wav: encodeWav(audio),
    };
    await DB.put("history", item).catch(() => {});
    showOutput(item, true); loadHistory();
    toast(`তৈরি হয়েছে — ${fmt(item.duration)} মিনিটের অডিও (${bn(((performance.now() - t0) / 1000).toFixed(1))} সে লেগেছে)`);
  } catch (e) { toast(e.message, true); if (e.status === 401 || /api key/i.test(e.message)) openSettings(); }
  finally {
    state.busy = false; btn.classList.remove("loading"); label.textContent = "অডিও তৈরি করুন";
    setTimeout(() => ($("#genProgress").hidden = true), 600);
  }
});

/* ---------- output player ---------- */
const audioEl = $("#audio"), canvas = $("#waveCanvas");
let peaks = [];
const safeName = (s) => (s.replace(/[^ঀ-৿A-Za-z0-9 _-]/g, "").trim().slice(0, 40) || "audio").replace(/\s+/g, "-");
async function showOutput(item, autoplay) {
  state.output = item;
  $("#outputPanel").hidden = false; $("#outTitle").textContent = item.title;
  const url = blobUrl(item.id, item.wav);
  audioEl.src = url;
  $("#dlWav").href = url; $("#dlWav").download = `SakibAI-${safeName(item.title)}.wav`;
  $("#transcript").innerHTML = chunksHTML(item.segments);
  $("#outputPanel").scrollIntoView({ behavior: "smooth", block: "nearest" });
  peaks = [];
  try {
    const { data } = await decodeToMono(await item.wav.arrayBuffer(), 8000);
    const N = 220, step = Math.max(1, Math.floor(data.length / N));
    for (let i = 0; i < N; i++) { let m = 0; for (let j = i * step; j < (i + 1) * step && j < data.length; j++) m = Math.max(m, Math.abs(data[j])); peaks.push(m); }
    const mx = Math.max(...peaks, 0.01); peaks = peaks.map((p) => p / mx);
  } catch {}
  drawWave();
  if (autoplay) audioEl.play().catch(() => {});
}
$("#dlMp3").addEventListener("click", async () => {
  const it = state.output; if (!it) return;
  const b = $("#dlMp3"), old = b.textContent; b.textContent = "…";
  try {
    const mp3 = await wavToMp3(it.wav), a = document.createElement("a");
    a.href = URL.createObjectURL(mp3); a.download = `SakibAI-${safeName(it.title)}.mp3`; a.click();
  } catch { toast("MP3 তৈরি করা যায়নি — WAV ডাউনলোড করুন", true); }
  finally { b.textContent = old; }
});
function drawWave() {
  const dpr = devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w) return;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const c = canvas.getContext("2d"); c.scale(dpr, dpr); c.clearRect(0, 0, w, h);
  const prog = audioEl.duration ? audioEl.currentTime / audioEl.duration : 0, bw = w / (peaks.length || 1);
  peaks.forEach((p, i) => {
    const bh = Math.max(2, p * (h - 6));
    c.fillStyle = i / peaks.length < prog ? "#0e4d3a" : "#d9d2c2";
    c.beginPath(); (c.roundRect ? c.roundRect(i * bw + 1, (h - bh) / 2, Math.max(1.5, bw - 2), bh, 2) : c.rect(i * bw + 1, (h - bh) / 2, Math.max(1.5, bw - 2), bh)); c.fill();
  });
}
function tick() {
  $("#timeLabel").textContent = `${fmt(audioEl.currentTime)} / ${fmt(audioEl.duration)}`;
  drawWave();
  const t = audioEl.currentTime, segs = state.output?.segments || [];
  $$("#transcript .seg-text").forEach((el) => {
    const s = segs[+el.dataset.i]; if (!s) return;
    const end = s.end + s.pause * 0.3;
    el.classList.toggle("active", t >= s.start && t < end); el.classList.toggle("done", t >= end);
  });
  if (!audioEl.paused) requestAnimationFrame(tick);
}
$("#playBtn").addEventListener("click", () => (audioEl.paused ? audioEl.play() : audioEl.pause()));
audioEl.addEventListener("play", () => { $("#playBtn").classList.add("playing"); tick(); });
audioEl.addEventListener("pause", () => $("#playBtn").classList.remove("playing"));
audioEl.addEventListener("ended", () => { $("#playBtn").classList.remove("playing"); tick(); });
audioEl.addEventListener("loadedmetadata", tick);
$(".wave-wrap").addEventListener("click", (e) => {
  if (!audioEl.duration) return; const r = e.currentTarget.getBoundingClientRect();
  audioEl.currentTime = ((e.clientX - r.left) / r.width) * audioEl.duration; tick();
});
$("#transcript").addEventListener("click", (e) => {
  const el = e.target.closest(".seg-text"); if (!el || !state.output) return;
  audioEl.currentTime = state.output.segments[+el.dataset.i].start; audioEl.play();
});
addEventListener("resize", drawWave);


/* ---------- 🧬 clone modal: ধাপ ১ নমুনা, ধাপ ২ সম্মতি ---------- */
const CONSENT = {
  bn: "আমি এই ভয়েসের মালিক এবং আমি একটি সিন্থেটিক ভয়েস মডেল তৈরি করতে এই ভয়েস ব্যবহার করে Google-এর সাথে সম্মতি দিচ্ছি।",
  en: "I am the owner of this voice and I consent to Google using this voice to create a synthetic voice model.",
};
const STEP = {
  ref: { max: 30, min: 10, label: "ধাপ ১ — এটা স্বাভাবিকভাবে পড়ুন (২০–৩০ সেকেন্ড)" },
  consent: { max: 15, min: 3, label: "ধাপ ২ — একই মাইকে, একই জায়গায় সম্মতির বাক্যটা পড়ুন" },
};
let cloneStep = "ref", consentLang = "bn";
function showStep(step) {
  cloneStep = step;
  $$("#stepper li").forEach((li) => li.classList.toggle("on", li.dataset.step === step));
  $$("#stepper li").forEach((li) => li.classList.toggle("done", li.dataset.step === "ref" ? !!state.sample : !!state.consentClip));
  $("#scriptLabel").textContent = STEP[step].label;
  $("#readScript").textContent = step === "ref" ? $("#readScript").dataset.full : CONSENT[consentLang];
  $("#consentLangRow").hidden = step !== "consent";
  $("#srcSeg").hidden = false;
  REC_MAX = STEP[step].max;
  $("#ringFg").style.strokeDashoffset = 339.3; $("#recTime").textContent = `0:00 / ${fmt(REC_MAX)}`;
  $("#recHint").textContent = "লাল বাটনে চাপ দিয়ে শুরু করুন";
  const cur = step === "ref" ? state.sample : state.consentClip;
  $("#samplePreview").hidden = !cur;
  if (cur) { $("#sampleAudio").src = URL.createObjectURL(cur.blob); $("#sampleDur").textContent = `${bn(cur.duration.toFixed(1))} সে`; }
  $("#nextStep").hidden = !(step === "ref" && state.sample);
  validate();
}
function openClone() {
  if (!GM.key()) { toast("আগে সেটিংসে Google AI Studio API key দিন", true); return openSettings(); }
  state.sample = null; state.consentClip = null; $("#consent").checked = false;
  $("#srcSeg button[data-v=record]").click();
  showStep("ref"); openModal("#cloneModal");
}
$("#openClone").addEventListener("click", openClone);
$("#emptyClone").addEventListener("click", openClone);
$("#stepper").addEventListener("click", (e) => {
  const li = e.target.closest("li"); if (!li || rec) return;
  if (li.dataset.step === "consent" && !state.sample) return toast("আগে ধাপ ১-এর নমুনা দিন", true);
  showStep(li.dataset.step);
});
$("#nextStep").addEventListener("click", () => showStep("consent"));
$("#consentLangRow").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  consentLang = b.dataset.v; $$("#consentLangRow button").forEach((x) => x.classList.toggle("on", x === b));
  $("#readScript").textContent = CONSENT[consentLang];
});
$("#srcSeg").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  $$("#srcSeg button").forEach((x) => x.classList.toggle("on", x === b));
  $("#recordBox").hidden = b.dataset.v !== "record"; $("#uploadBox").hidden = b.dataset.v !== "upload";
});
["#consent", "#voiceName"].forEach((s) => $(s).addEventListener("input", validate));
function validate() { $("#saveVoiceBtn").disabled = !(state.sample && state.consentClip && $("#consent").checked); }

async function setSample(blob) {
  const step = cloneStep;
  try {
    const r = await decodeToMono(await blob.arrayBuffer(), SR, STEP[step].max + 2);
    let peak = 0; for (const v of r.data) peak = Math.max(peak, Math.abs(v));
    const g = peak > 0 ? Math.min(4, 0.9 / peak) : 1; for (let i = 0; i < r.data.length; i++) r.data[i] *= g;
    if (r.duration < STEP[step].min) {
      toast(step === "ref" ? "কমপক্ষে ১০ সেকেন্ড লাগবে — পুরো লেখাটা পড়ুন" : "পুরো সম্মতির বাক্যটা পড়ুন", true);
      return;
    }
    const clip = { blob: encodeWav(r.data), duration: +r.duration.toFixed(1) };
    if (step === "ref") state.sample = clip; else state.consentClip = clip;
    if (step === "ref" && r.duration < 18) toast("চলবে, তবে ২০–৩০ সেকেন্ড দিলে কণ্ঠ আরও ভালো মিলবে");
    if (r.original > STEP[step].max + 2) toast(`প্রথম ${bn(STEP[step].max)} সেকেন্ড নেওয়া হয়েছে`);
    showStep(step);
    if (step === "ref") setTimeout(() => toast("✓ নমুনা নেওয়া হয়েছে — এবার ধাপ ২: সম্মতির বাক্য"), 300);
  } catch { toast("এই অডিও ফাইল পড়া গেল না", true); }
}
const drop = $("#drop");
$("#fileInput").addEventListener("change", (e) => { if (e.target.files[0]) setSample(e.target.files[0]); e.target.value = ""; });
["dragover", "dragenter"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, () => drop.classList.remove("over")));
drop.addEventListener("drop", (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) setSample(f); });

let rec = null, recStream = null, recChunks = [], recStart = 0, recRaf = 0, analyser = null, recCtx = null;
let REC_MAX = 30;
$("#recBtn").addEventListener("click", () => (rec ? stopRec() : startRec()));
async function startRec() {
  if (!navigator.mediaDevices?.getUserMedia) return toast("এই ব্রাউজারে রেকর্ড করা যাচ্ছে না (HTTPS লাগবে)", true);
  try { recStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } }); }
  catch { return toast("মাইক্রোফোনের অনুমতি দিন", true); }
  recChunks = []; rec = new MediaRecorder(recStream); const r = rec;
  r.ondataavailable = (e) => e.data.size && recChunks.push(e.data);
  r.onstop = () => { if (!r._cancel) setSample(new Blob(recChunks, { type: r.mimeType })); };
  r.start(250); recStart = performance.now();
  recCtx = new (window.AudioContext || window.webkitAudioContext)(); analyser = recCtx.createAnalyser(); analyser.fftSize = 1024;
  recCtx.createMediaStreamSource(recStream).connect(analyser);
  $("#recBtn").classList.add("recording"); $("#recHint").textContent = "পড়তে থাকুন… আবার চাপলে থামবে";
  recRaf = requestAnimationFrame(recLoop);
}
function recLoop() {
  const t = (performance.now() - recStart) / 1000;
  $("#recTime").textContent = `${fmt(t)} / ${fmt(REC_MAX)}`;
  $("#ringFg").style.strokeDashoffset = 339.3 * (1 - Math.min(1, t / REC_MAX));
  const cv = $("#liveWave"), c = cv.getContext("2d"), d = new Uint8Array(analyser.fftSize);
  analyser.getByteTimeDomainData(d);
  c.clearRect(0, 0, cv.width, cv.height); c.strokeStyle = "#d9482b"; c.lineWidth = 2; c.beginPath();
  for (let i = 0; i < d.length; i++) { const x = (i / d.length) * cv.width, y = (d[i] / 255) * cv.height; i ? c.lineTo(x, y) : c.moveTo(x, y); }
  c.stroke();
  if (t >= REC_MAX) return stopRec();
  recRaf = requestAnimationFrame(recLoop);
}
function stopRec(cancel = false) {
  cancelAnimationFrame(recRaf);
  if (!rec) return;
  rec._cancel = cancel; if (rec.state !== "inactive") rec.stop(); rec = null;
  recStream?.getTracks().forEach((t) => t.stop()); recCtx?.close(); recCtx = null;
  $("#recBtn").classList.remove("recording");
  $("#recHint").textContent = cancel ? "লাল বাটনে চাপ দিয়ে শুরু করুন" : "রেকর্ডিং শেষ — নিচে শুনে দেখুন, ভালো না হলে আবার রেকর্ড করুন";
}
$("#saveVoiceBtn").addEventListener("click", async () => {
  const btn = $("#saveVoiceBtn"), label = $(".btn-text", btn);
  btn.classList.add("loading"); label.textContent = "Google-এ ক্লোন হচ্ছে…";
  const name = $("#voiceName").value.trim() || "আমার কণ্ঠ";
  try {
    const id = await GM.createVoice(name, state.sample.blob, state.consentClip.blob);
    await DB.put("samples", state.sample.blob, id).catch(() => {});
    state.voices.unshift({ id, name, kind: "clone", duration: state.sample.duration, created: Date.now() });
    state.selected = id; renderVoices();
    $("#cloneModal").hidden = true; toast(`"${name}" কণ্ঠ ক্লোন হয়েছে 🎉`);
  } catch (e) {
    const m = e.raw || "";
    if (/consent/.test(m)) toast(`সম্মতির রেকর্ডিং মেলেনি — ধাপ ২ আবার রেকর্ড করুন (বাক্যটা হুবহু, একই মাইকে)। চাইলে English বাক্যটা পড়ুন।`, true);
    else toast(e.message, true);
    if (e.status === 401) openSettings();
  } finally { btn.classList.remove("loading"); label.textContent = "কণ্ঠ ক্লোন করুন"; }
});

/* ---------- init ---------- */
$("#year").textContent = bn(new Date().getFullYear());
ta.value = LS.get("text", "");
syncQuality(); renderVoices(); updateCount(); refreshStyleLabel(true); analyze(); loadHistory(); refreshStatus();
$("#voiceNoKeyBtn").addEventListener("click", () => ACC.open("gemini"));
