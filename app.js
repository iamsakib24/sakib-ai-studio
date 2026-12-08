/* =====================================================================
   Sakib AI Studio — Bangla voice clone + TTS (100% static, GitHub Pages)
   API key thake shudhu browser-er localStorage-e. Kono server lage na.
   ===================================================================== */
"use strict";
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const BN = "০১২৩৪৫৬৭৮৯";
const bn = (x) => String(x).replace(/\d/g, (d) => BN[d]);
const fmt = (s) => { s = Math.max(0, s || 0); return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const MAX_TEXT_EL = 5000;      // ElevenLabs — credit bachate
const MAX_TEXT_FREE = 50000;   // Free engine — unlimited, shudhu ek bare koto
const curVoiceEngine = () => (state.voices.find((v) => v.id === state.selected)?.engine) || engine();
const maxText = () => (curVoiceEngine() === "free" ? MAX_TEXT_FREE : MAX_TEXT_EL);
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
   3) ELEVENLABS CLIENT (browser theke sorasori)
   ===================================================================== */
const EL = {
  base: "https://api.elevenlabs.io/v1",
  key: () => LS.get("api_key", ""),
  model: () => LS.get("model", "eleven_v4"),
  isV3: () => /v3/.test(EL.model()),   // v3 e [sad] [whispers] er moto audio tag kaj kore
  flags: { noCtx: false, noLang: false, noSpeed: false, mp3Only: false },
  async req(path, opts = {}) {
    const key = EL.key(); if (!key) throw new Error("আগে সেটিংসে ElevenLabs API key দিন");
    let r;
    try { r = await fetch(EL.base + path, { ...opts, headers: { "xi-api-key": key, ...(opts.headers || {}) } }); }
    catch { throw new Error("ইন্টারনেট সংযোগ পরীক্ষা করুন"); }
    if (!r.ok) {
      let msg = ""; try { const j = await r.json(); msg = j.detail?.message || j.detail?.status || JSON.stringify(j.detail || j); } catch {}
      const e = new Error(r.status === 401 ? "API key ভুল বা মেয়াদোত্তীর্ণ" : `ElevenLabs (${r.status}): ${msg.slice(0, 200)}`);
      e.status = r.status; e.raw = msg.toLowerCase(); throw e;
    }
    return r;
  },
  async subscription() { return (await EL.req("/user/subscription")).json(); },
  async listVoices() { return (await (await EL.req("/voices")).json()).voices || []; },
  async clone(name, wavBlob, denoise) {
    const fd = new FormData();
    fd.append("name", name); fd.append("description", "Sakib AI Studio clone");
    fd.append("remove_background_noise", denoise ? "true" : "false");
    fd.append("files", wavBlob, "sample.wav");
    return (await (await EL.req("/voices/add", { method: "POST", body: fd })).json()).voice_id;
  },
  async remove(id) { try { await EL.req(`/voices/${id}`, { method: "DELETE" }); } catch {} },
  async tts(voiceId, text, prev, next, s) {
    const body = {
      text, model_id: EL.model(),
      voice_settings: { stability: s.stability, similarity_boost: s.similarity, style: s.style, use_speaker_boost: true, speed: s.speed },
    };
    for (let attempt = 0; attempt < 5; attempt++) {
      const b = structuredClone(body);
      if (!EL.flags.noLang) b.language_code = "bn";
      if (!EL.flags.noCtx) { if (prev) b.previous_text = prev.slice(-300); if (next) b.next_text = next.slice(0, 300); }
      if (EL.flags.noSpeed) delete b.voice_settings.speed;
      // eleven_v3 stability shudhu 0 / 0.5 / 1 ney
      if (EL.isV3()) b.voice_settings.stability = [0, 0.5, 1].reduce((a, x) => (Math.abs(x - b.voice_settings.stability) < Math.abs(a - b.voice_settings.stability) ? x : a));
      const fmtQ = EL.flags.mp3Only ? "mp3_44100_128" : "pcm_24000";
      try {
        const r = await EL.req(`/text-to-speech/${voiceId}?output_format=${fmtQ}`, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b),
        });
        const buf = await r.arrayBuffer();
        if (fmtQ.startsWith("pcm")) {
          const i16 = new Int16Array(buf, 0, Math.floor(buf.byteLength / 2)), f = new Float32Array(i16.length);
          for (let i = 0; i < i16.length; i++) f[i] = i16[i] / 32768;
          return f;
        }
        return (await decodeToMono(buf)).data;
      } catch (e) {
        if (![400, 403, 422].includes(e.status)) throw e;
        const m = e.raw || "";
        if ((m.includes("previous_text") || m.includes("next_text")) && !EL.flags.noCtx) { EL.flags.noCtx = true; continue; }
        if (m.includes("language") && !EL.flags.noLang) { EL.flags.noLang = true; continue; }
        if (m.includes("speed") && !EL.flags.noSpeed) { EL.flags.noSpeed = true; continue; }
        if ((m.includes("output_format") || m.includes("pcm") || m.includes("tier")) && !EL.flags.mp3Only) { EL.flags.mp3Only = true; continue; }
        throw e;
      }
    }
    throw new Error("TTS ব্যর্থ হয়েছে");
  },
};

/* =====================================================================
   3b) FREE ENGINE CLIENT (Sakib Free Engine — IndicF5, unlimited)
   ===================================================================== */
const FREE = {
  url: () => (LS.get("server_url", "") || "").replace(/\/+$/, ""),
  key: () => LS.get("access_key", ""),
  async req(path, opts = {}) {
    const base = FREE.url(); if (!base) throw new Error("সেটিংসে ফ্রি ইঞ্জিনের সার্ভার লিংক দিন");
    const headers = { ...(opts.headers || {}) }; if (FREE.key()) headers["x-access-key"] = FREE.key();
    let r;
    // server uttor na dile sharakkhon ghurbe na
    // health: Modal ghumiye thakle jagte 1–2 minute lage
    const ms = opts.timeout ?? (path === "/api/tts" || path === "/api/tts_batch" ? 150000 : path === "/api/health" ? 140000 : path === "/api/voices" && opts.method === "POST" ? 0 : 20000);
    const ctl = new AbortController(); const tm = ms ? setTimeout(() => ctl.abort(), ms) : null;
    try { r = await fetch(base + path, { ...opts, headers, signal: ctl.signal }); }
    catch (err) {
      const e = new Error(err?.name === "AbortError"
        ? "সার্ভার সাড়া দিচ্ছে না — Colab-এ ৩ নম্বর সেল শেষ হয়েছে কিনা আর সবুজ বক্স এসেছে কিনা দেখুন"
        : "ফ্রি ইঞ্জিন সার্ভারে সংযোগ হচ্ছে না — Colab চালু আছে তো? লিংক বদলে গেলে নতুন লিংক দিন");
      e.status = 0; throw e;
    } finally { if (tm) clearTimeout(tm); }
    if (r.status === 530 || r.status === 1033) { const e = new Error("এই Colab লিংকটা আর চালু নেই — Colab আবার চালিয়ে নতুন লিংক দিন"); e.status = 0; throw e; }
    if (!r.ok) {
      let msg = ""; try { msg = (await r.json()).detail || ""; } catch {}
      const e = new Error(r.status === 401 ? "Access key ভুল" : `ফ্রি ইঞ্জিন (${r.status}): ${String(msg).slice(0, 200)}`);
      e.status = r.status; e.raw = String(msg); throw e;
    }
    return r;
  },
  async health() { return (await FREE.req("/api/health")).json(); },
  // server ready na howa porjonto opekkha (Colab/Modal model load)
  async waitReady(onTick) {
    const t0 = Date.now();
    while (Date.now() - t0 < 8 * 60 * 1000) {
      const h = await FREE.health();
      if (h.status === "ready") return h;
      if (h.status === "error") throw new Error("মডেল লোড হয়নি: " + (h.error || "").slice(0, 150));
      onTick && onTick(Math.round((Date.now() - t0) / 1000));
      await new Promise((r) => setTimeout(r, 5000));
    }
    throw new Error("সার্ভার চালু হতে অনেক সময় নিচ্ছে — একটু পরে আবার চেষ্টা করুন");
  },
  async listVoices() { return (await FREE.req("/api/voices")).json(); },
  async clone(name, wavBlob, id = "", refText = "") {
    const fd = new FormData();
    fd.append("file", wavBlob, "sample.wav"); fd.append("name", name);
    if (id) fd.append("id", id); if (refText) fd.append("ref_text", refText);
    return (await FREE.req("/api/voices", { method: "POST", body: fd })).json();
  },
  async patch(id, data) {
    return (await FREE.req(`/api/voices/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) })).json();
  },
  async remove(id) { try { await FREE.req(`/api/voices/${id}`, { method: "DELETE" }); } catch {} },
  async tts(voice, text, speed = 1, verify = true, mood = "", quality = "") {
    const call = async () => {
      const r = await FREE.req("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ voice_id: voice.id, text, speed, verify, mood, quality }) });
      const buf = await r.arrayBuffer(), i16 = new Int16Array(buf, 0, Math.floor(buf.byteLength / 2)), f = new Float32Array(i16.length);
      for (let i = 0; i < i16.length; i++) f[i] = i16[i] / 32768;
      return f;
    };
    try { return await call(); }
    catch (e) {
      // Colab notun session hole voice harie jay -> browser e rakha sample theke abar register kori
      if (e.status !== 404 || !e.raw.includes("voice_not_found")) throw e;
      await FREE.ensureVoice(voice);
      return await call();
    }
  },
  // ⚡ onek line ek request e: server GPU te ek sathe banay, ferot dey joda PCM + proti line er dorghyo
  async ttsBatch(voice, items, quality) {
    const body = JSON.stringify({ voice_id: voice.id, quality, items: items.map((p) => ({ text: p.text, speed: p.sp, mood: p.mood })) });
    const call = async () => {
      const r = await FREE.req("/api/tts_batch", { method: "POST", headers: { "Content-Type": "application/json" }, body });
      const lens = (r.headers.get("X-Lengths") || "").split(",").map(Number);
      const buf = await r.arrayBuffer(), i16 = new Int16Array(buf, 0, Math.floor(buf.byteLength / 2));
      if (lens.length !== items.length || lens.reduce((a, b) => a + b, 0) !== i16.length) throw Object.assign(new Error("সার্ভারের উত্তর অসম্পূর্ণ"), { status: 500 });
      let o = 0;
      return lens.map((n) => { const f = new Float32Array(n); for (let j = 0; j < n; j++) f[j] = i16[o + j] / 32768; o += n; return f; });
    };
    try { return await call(); }
    catch (e) {
      if (e.status !== 404 || !String(e.raw).includes("voice_not_found")) throw e;
      await FREE.ensureVoice(voice);   // Colab notun session -> voice abar tule
      return await call();
    }
  },
  // 🎭 abeg er nomuna
  async addMood(id, mood, wavBlob, refText = "") {
    const fd = new FormData();
    fd.append("file", wavBlob, `${mood}.wav`); if (refText) fd.append("ref_text", refText);
    return (await FREE.req(`/api/voices/${id}/moods/${mood}`, { method: "POST", body: fd, timeout: 0 })).json();
  },
  async delMood(id, mood) { try { await FREE.req(`/api/voices/${id}/moods/${mood}`, { method: "DELETE" }); } catch {} },
  // server e voice + tar abeg er nomuna gulo ache kina; na thakle browser e rakha recording theke tuli
  async ensureVoice(voice) {
    let meta = null;
    try { meta = await (await FREE.req(`/api/voices/${voice.id}`)).json(); }
    catch (e) { if (e.status !== 404) throw e; }
    if (!meta) {
      const blob = await DB.get("samples", voice.id).catch(() => null);
      if (!blob) throw new Error("সার্ভারে এই ভয়েস নেই, আর ব্রাউজারেও নমুনা নেই — ভয়েসটি আবার ক্লোন করুন");
      meta = await FREE.clone(voice.name, blob, voice.id, voice.refText || "");
    }
    for (const m of [...(voice.moods || [])]) {
      if (meta.moods?.[m]) continue;
      const b = await DB.get("samples", `${voice.id}:${m}`).catch(() => null);
      if (b) meta = await FREE.addMood(voice.id, m, b, voice.moodText?.[m] || "");
      else voice.moods = voice.moods.filter((x) => x !== m);
    }
    saveVoices();
    return meta;
  },
};
const engine = () => LS.get("engine", "free");
const engineReady = (eng = engine()) => (eng === "free" ? !!FREE.url() : !!EL.key());

/* =====================================================================
   4) STORAGE — IndexedDB (audio history + voice samples)
   ===================================================================== */
const DB = {
  db: null,
  open() {
    return (this._p ||= new Promise((res, rej) => {
      const r = indexedDB.open("sakib-ai-studio", 1);
      r.onupgradeneeded = () => { const d = r.result; d.createObjectStore("history", { keyPath: "id" }); d.createObjectStore("samples"); };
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
  voices: LS.get("voices", []).map((v) => ({ engine: "elevenlabs", ...v })), selected: LS.get("voice", null),
  mode: "auto", pace: "normal", custom: {}, settings: { stability: 0.5, similarity: 0.85, style: 0, speed: 1 },
  sample: null, output: null, busy: false,
};
function toast(msg, err = false) {
  const t = $("#toast"); t.textContent = msg; t.className = "toast show" + (err ? " err" : "");
  clearTimeout(t._h); t._h = setTimeout(() => (t.className = "toast"), 4200);
}
function openModal(id) { $(id).hidden = false; }
function closeModal(el) {
  el.closest(".modal").hidden = true;
  if (el.closest("#cloneModal")) stopRec(true);
  if (el.closest("#moodModal")) stopMoodRec(true);
}
$$("[data-close]").forEach((b) => b.addEventListener("click", () => closeModal(b)));
$$(".modal").forEach((m) => m.addEventListener("click", (e) => { if (e.target === m) closeModal(m.firstElementChild); }));
addEventListener("keydown", (e) => { if (e.key === "Escape") $$(".modal:not([hidden])").forEach((m) => closeModal(m.firstElementChild)); });

/* ---------- status / settings ---------- */
let healthTimer = null;
async function refreshStatus() {
  const box = $("#engineStatus"); clearTimeout(healthTimer);
  $("#settingsNote").hidden = engine() !== "free"; $("#verifyRow").hidden = engine() !== "free";
  if (engine() === "free") {
    if (!FREE.url()) { box.innerHTML = `<span class="pill warn clickable" data-settings>ফ্রি ইঞ্জিন সংযোগ করুন</span>`; return; }
    try {
      const h = await FREE.health();
      if (h.status === "ready") box.innerHTML = `<span class="pill ok">♾️ ফ্রি ইঞ্জিন · আনলিমিটেড</span><span class="pill">${h.device === "cuda" ? "GPU" : "CPU"}</span>`;
      else if (h.status === "error") box.innerHTML = `<span class="pill warn clickable" data-settings title="${esc(h.error)}">মডেল লোড হয়নি</span>`;
      else { box.innerHTML = `<span class="pill warn">মডেল লোড হচ্ছে…</span>`; healthTimer = setTimeout(refreshStatus, 8000); }
    } catch (e) { box.innerHTML = `<span class="pill warn clickable" data-settings>${e.status === 401 ? "Access key ভুল" : "সার্ভার অফলাইন"}</span>`; }
    return;
  }
  if (!EL.key()) { box.innerHTML = `<span class="pill warn clickable" data-settings>API key দিন</span>`; return; }
  box.innerHTML = `<span class="pill ok">ElevenLabs · ${esc(EL.model())}</span>`;
  try {
    const s = await EL.subscription();
    const left = Math.max(0, (s.character_limit || 0) - (s.character_count || 0));
    box.innerHTML = `<span class="pill ok">ElevenLabs · ${esc(EL.model())}</span><span class="pill">বাকি ${bn(left.toLocaleString("en"))} অক্ষর</span>`;
  } catch (e) { if (e.status === 401) box.innerHTML = `<span class="pill warn clickable" data-settings>API key ভুল</span>`; }
}
$("#engineStatus").addEventListener("click", (e) => { if (e.target.closest("[data-settings]")) openSettings(); });
function showEngineTab(eng) {
  $$("#engineSeg button").forEach((b) => b.classList.toggle("on", b.dataset.v === eng));
  $("#freeSettings").hidden = eng !== "free"; $("#elSettings").hidden = eng !== "elevenlabs";
}
function openSettings() {
  $("#apiKeyInput").value = EL.key(); $("#modelSelect").value = EL.model();
  $("#serverInput").value = FREE.url(); $("#accessInput").value = FREE.key();
  $("#keyStatus").className = "key-status"; $("#freeStatus").className = "key-status";
  showEngineTab(engine()); openModal("#settingsModal");
}
$("#engineSeg").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  LS.set("engine", b.dataset.v); showEngineTab(b.dataset.v); refreshStatus(); renderVoices();
});
$("#openSettings").addEventListener("click", openSettings);
$("#toggleKey").addEventListener("click", () => {
  const i = $("#apiKeyInput"); i.type = i.type === "password" ? "text" : "password";
  $("#toggleKey").textContent = i.type === "password" ? "দেখাও" : "লুকাও";
});
async function connectFree(url, key, quiet = false) {
  url = (url || "").trim().replace(/\/+$/, "");
  if (url && !/^https?:\/\//.test(url)) url = "https://" + url;
  LS.set("server_url", url); LS.set("access_key", (key || "").trim()); LS.set("engine", "free");
  const st = $("#freeStatus");
  if (!url) { st.className = "key-status err"; st.textContent = "সার্ভার লিংক খালি"; return false; }
  try {
    const h = await FREE.health();
    if (h.auth && !FREE.key()) throw Object.assign(new Error("এই সার্ভারে Access key লাগবে"), { status: 401 });
    if (h.auth) await FREE.listVoices(); // key thik ache kina
    st.className = "key-status ok";
    st.textContent = h.status === "ready" ? `✓ সংযুক্ত — ${h.device === "cuda" ? "GPU" : "CPU"}, কোনো লিমিট নেই` : "✓ সংযুক্ত — মডেল লোড হচ্ছে, ১–৩ মিনিট অপেক্ষা করুন";
    if (!quiet) toast("ফ্রি ইঞ্জিন সংযুক্ত ♾️");
    syncFreeVoices().then((n) => n && toast(`অন্য ডিভাইসের ${bn(n)}টি ভয়েস যোগ হয়েছে`)).catch(() => {});
    return true;
  } catch (e) { st.className = "key-status err"; st.textContent = "✕ " + e.message; if (quiet) toast(e.message, true); return false; }
  finally { refreshStatus(); renderVoices(); }
}
$("#saveFree").addEventListener("click", async () => {
  const btn = $("#saveFree"); btn.classList.add("loading");
  const ok = await connectFree($("#serverInput").value, $("#accessInput").value);
  btn.classList.remove("loading");
  if (ok) setTimeout(() => ($("#settingsModal").hidden = true), 1200);
});
$("#saveKey").addEventListener("click", async () => {
  const key = $("#apiKeyInput").value.trim(), btn = $("#saveKey"), st = $("#keyStatus");
  if (!key) { st.className = "key-status err"; st.textContent = "API key খালি"; return; }
  LS.set("api_key", key); LS.set("model", $("#modelSelect").value); LS.set("engine", "elevenlabs");
  Object.keys(EL.flags).forEach((k) => (EL.flags[k] = false));
  btn.classList.add("loading");
  try {
    const s = await EL.subscription();
    const left = Math.max(0, (s.character_limit || 0) - (s.character_count || 0));
    st.className = "key-status ok"; st.textContent = `✓ সংযুক্ত — প্ল্যান: ${s.tier || "—"}, এই মাসে বাকি ${bn(left.toLocaleString("en"))} অক্ষর`;
    setTimeout(() => ($("#settingsModal").hidden = true), 1200);
  } catch (e) {
    st.className = "key-status err";
    st.textContent = e.status === 401 ? "✕ Key কাজ করছে না — আবার কপি করে দেখুন" : `সেভ হয়েছে, কিন্তু যাচাই করা যায়নি: ${e.message}`;
  } finally { btn.classList.remove("loading"); refreshStatus(); renderVoices(); }
});
$("#clearKey").addEventListener("click", () => {
  LS.del("api_key"); $("#apiKeyInput").value = ""; $("#keyStatus").className = "key-status"; refreshStatus(); toast("API key মুছে ফেলা হয়েছে");
});

/* ---------- voices ---------- */
function saveVoices() { LS.set("voices", state.voices); LS.set("voice", state.selected); }
function renderVoices() {
  if (!state.voices.find((v) => v.id === state.selected)) state.selected = state.voices[0]?.id || null;
  $("#voiceEmpty").hidden = state.voices.length > 0;
  $("#voiceList").innerHTML = state.voices.map((v) => `
    <li class="voice ${v.id === state.selected ? "sel" : ""}" data-id="${esc(v.id)}">
      <div class="avatar">${esc((v.name.trim()[0] || "S").toUpperCase())}</div>
      <div class="voice-meta">
        <div class="voice-name">${esc(v.name)}</div>
        <div class="voice-sub">${(v.engine || "elevenlabs") === "free" ? "♾️ ফ্রি" : "ElevenLabs"} · ${v.duration ? `${bn(v.duration)} সে নমুনা` : "অ্যাকাউন্ট থেকে"}${v.moods?.length ? ` · 🎭 ${bn(v.moods.length)}টি আবেগ` : ""}</div>
      </div>
      ${v.engine === "free" ? `<button class="icon-btn mood-btn${v.moods?.length ? " has" : ""}" data-act="mood" title="আবেগের নমুনা (দুঃখ, ভয়, রাগ…) রেকর্ড করুন">🎭</button>` : ""}
      ${v.engine === "free" ? `<button class="icon-btn" data-act="edit" title="রেকর্ডিংয়ের লেখা ঠিক করুন">✎</button>` : ""}
      ${v.duration ? `<button class="icon-btn" data-act="play" title="নমুনা শুনুন">▶</button>` : ""}
      <button class="icon-btn danger" data-act="del" title="মুছুন">🗑</button>
    </li>`).join("");
  const v = state.voices.find((x) => x.id === state.selected);
  $("#selectedVoice").innerHTML = v ? `ভয়েস: <b>${esc(v.name)}</b>${v.moods?.length ? ` <small>· 🎭 ${v.moods.map((m) => MOODS[m]?.emoji || "").join("")}</small>` : ""}` : "কোনো ভয়েস সিলেক্ট করা হয়নি";
  saveVoices(); refreshMoodNote();
}
function refreshMoodNote() {
  const v = state.voices.find((x) => x.id === state.selected), note = $("#moodNote");
  if (!note) return;
  const show = $("#moodToggle").checked && v?.engine === "free" && !(v.moods?.length);
  note.hidden = !show;
}
const samplePlayer = new Audio();
$("#voiceList").addEventListener("click", async (e) => {
  const li = e.target.closest(".voice"); if (!li) return;
  const id = li.dataset.id, act = e.target.closest("[data-act]")?.dataset.act;
  if (act === "play") {
    const blob = await DB.get("samples", id).catch(() => null);
    if (blob) { samplePlayer.src = URL.createObjectURL(blob); samplePlayer.play(); } else toast("নমুনা পাওয়া যায়নি", true);
    return;
  }
  const voice = state.voices.find((v) => v.id === id);
  if (act === "mood") return openMoodModal(voice);
  if (act === "edit") {
    const t = prompt("রেকর্ডিংয়ের প্রথম অংশে (≈১২ সে) আপনি হুবহু যা বলেছেন সেটা লিখুন।\nএটা যত সঠিক হবে, ক্লোন তত ভালো হবে:", voice.refText || "");
    if (t === null || !t.trim()) return;
    voice.refText = t.trim(); saveVoices();
    try { await FREE.patch(id, { ref_text: voice.refText }); toast("লেখা আপডেট হয়েছে"); }
    catch (e) { toast(e.status === 404 ? "সেভ হয়েছে — পরের বার সার্ভারে যাবে" : e.message, e.status !== 404); }
    return;
  }
  if (act === "del") {
    const isFree = voice?.engine === "free";
    const remote = confirm(`${isFree ? "ফ্রি ইঞ্জিন সার্ভার" : "ElevenLabs অ্যাকাউন্ট"} থেকেও এই ভয়েস মুছে ফেলবেন?\n\nOK = সব জায়গা থেকে মুছুন\nCancel = শুধু এই তালিকা থেকে সরান`);
    if (remote) await (isFree ? FREE.remove(id) : EL.remove(id));
    state.voices = state.voices.filter((v) => v.id !== id); DB.del("samples", id).catch(() => {});
    for (const m of voice?.moods || []) DB.del("samples", `${id}:${m}`).catch(() => {});
    renderVoices(); toast("ভয়েস সরানো হয়েছে"); return;
  }
  state.selected = id; renderVoices(); updateCount();
});
// Onno device (phone/laptop) e banano voice server theke ana + recording o browser e rakha
async function syncFreeVoices() {
  let added = 0;
  for (const v of await FREE.listVoices()) {
    const have = await DB.get("samples", v.id).catch(() => null);
    if (!have) {
      try { const r = await FREE.req(`/api/voices/${v.id}/reference`); await DB.put("samples", await r.blob(), v.id); } catch {}
    }
    let ex = state.voices.find((x) => x.id === v.id);
    if (!ex) { ex = { id: v.id, name: v.name, engine: "free", refText: v.ref_text, duration: v.clip_sec, created: Date.now() }; state.voices.push(ex); added++; }
    else if (!ex.refText) ex.refText = v.ref_text;
    // abeg er nomuna: server e jegulo ache segulo-o ana
    const sm = v.moods || {};
    for (const m of Object.keys(sm)) {
      if (!(await DB.get("samples", `${v.id}:${m}`).catch(() => null))) {
        try { const r = await FREE.req(`/api/voices/${v.id}/moods/${m}/reference`); await DB.put("samples", await r.blob(), `${v.id}:${m}`); } catch {}
      }
      ex.moodText = { ...(ex.moodText || {}), [m]: sm[m].ref_text };
    }
    ex.moods = [...new Set([...(ex.moods || []), ...Object.keys(sm)])];
  }
  renderVoices();
  return added;
}
$("#syncVoices").addEventListener("click", async () => {
  try {
    let added = 0;
    if (engine() === "free") {
      added = await syncFreeVoices();
    } else {
      const mine = (await EL.listVoices()).filter((v) => ["cloned", "professional", "generated"].includes(v.category));
      for (const v of mine) if (!state.voices.find((x) => x.id === v.voice_id)) { state.voices.push({ id: v.voice_id, name: v.name, engine: "elevenlabs", created: Date.now() }); added++; }
    }
    renderVoices(); toast(added ? `${bn(added)}টি ভয়েস যোগ হয়েছে` : "নতুন কোনো ভয়েস পাওয়া যায়নি");
  } catch (e) { toast(e.message, true); if (!engineReady()) openSettings(); }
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

/* ---------- 🎙️ style presets (ElevenLabs er moto auto setting) ---------- */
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
  for (const k of ["stability", "similarity", "style", "speed"]) { state.settings[k] = p[k]; setSlider(`.slider-row.v[data-s=${k}]`, p[k]); }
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
$("#moodToggle").addEventListener("change", () => { LS.set("moodOn", $("#moodToggle").checked); $("#moodLevel").classList.toggle("dim", !$("#moodToggle").checked); refreshMoodNote(); analyze(); });
state.moodLevel = LS.get("moodLevel", "mid");
$$("#moodLevel button").forEach((b) => b.classList.toggle("on", b.dataset.v === state.moodLevel));
$("#moodLevel").classList.toggle("dim", !$("#moodToggle").checked);
$("#moodLevel").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  state.moodLevel = b.dataset.v; LS.set("moodLevel", state.moodLevel);
  $$("#moodLevel button").forEach((x) => x.classList.toggle("on", x === b)); analyze();
});
$("#moodNoteBtn").addEventListener("click", () => { const v = state.voices.find((x) => x.id === state.selected); if (v) openMoodModal(v); });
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
const QUALITY_HINT = {
  fast: "⚡ সবচেয়ে দ্রুত — ১৬ ধাপে বানায়, Whisper দিয়ে শোনে না (শুধু দৈর্ঘ্য দেখে)। খুব কমই কোনো শব্দ বাদ পড়তে পারে।",
  balance: "⚖️ দ্রুত + নির্ভুল — ২৪ ধাপ, Whisper দিয়ে শুনে দেখে; শব্দ বাদ পড়লে একবার আবার বানায়।",
  best: "💎 সেরা মান — ৩২ ধাপ, কড়া যাচাই, ৩ বার পর্যন্ত চেষ্টা। সবচেয়ে ধীর।",
};
state.quality = LS.get("quality", "balance");
function showQuality() {
  $$("#qualitySeg button").forEach((b) => b.classList.toggle("on", b.dataset.v === state.quality));
  $("#qualityHint").textContent = QUALITY_HINT[state.quality] || "";
}
$("#qualitySeg").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  state.quality = b.dataset.v; LS.set("quality", state.quality); showQuality();
});
showQuality();
$$(".slider-row.v").forEach((row) => {
  const inp = $("input", row), out = $("output", row), k = row.dataset.s;
  inp.addEventListener("input", () => { out.textContent = (+inp.value).toFixed(2); state.settings[k] = +inp.value; });
});

/* ---------- generate ---------- */
/* ⚡ druto banano: ek request e onek line (batch), ek sathe 2 ta request (network er opekkha lukano) */
const EL_CONCURRENCY = 2;     // ElevenLabs free plan e 2 ta eksathe chole
const FREE_BATCH = 8, FREE_BATCH_CHARS = 900, FREE_CONCURRENCY = 2;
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
      if (attempt >= 3 || [400, 401, 404, 405].includes(e.status)) { e.message = `${what}: ${e.message}`; throw e; }
      label.textContent = `আবার চেষ্টা (${what})…`;
      await new Promise((r) => setTimeout(r, 3000 * attempt));
    }
  }
}
async function synthFree(voice, plan, audios, onDone, label) {
  const q = state.quality || "balance";
  const batches = []; let cur = [], chars = 0;
  for (const p of plan) {
    if (cur.length && (cur.length >= FREE_BATCH || chars + p.text.length > FREE_BATCH_CHARS)) { batches.push(cur); cur = []; chars = 0; }
    cur.push(p); chars += p.text.length;
  }
  if (cur.length) batches.push(cur);
  await pool(batches, FREE_CONCURRENCY, async (b) => {
    const what = b.length > 1 ? `অংশ ${bn(b[0].i + 1)}–${bn(b[b.length - 1].i + 1)}` : `অংশ ${bn(b[0].i + 1)}`;
    if (FREE.batchOk !== false) {
      try {
        const res = await withRetry(() => FREE.ttsBatch(voice, b, q), what, label);
        res.forEach((a, k) => (audios[b[k].i] = a)); onDone(b.length); return;
      } catch (e) {
        // purono server (batch nei) -> ek ek kore
        if (!((e.status === 404 && !String(e.raw).includes("voice_not_found")) || e.status === 405)) throw e;
        FREE.batchOk = false;
      }
    }
    for (const p of b) {
      audios[p.i] = await withRetry(() => FREE.tts(voice, p.text, p.sp, q !== "fast", p.mood, q), `অংশ ${bn(p.i + 1)}`, label);
      onDone(1);
    }
  });
}

$("#generateBtn").addEventListener("click", async () => {
  if (state.busy) return;
  const voice = state.voices.find((v) => v.id === state.selected);
  if (!voice) { toast("আগে একটি ভয়েস ক্লোন/সিলেক্ট করুন", true); return openClone(); }
  const veng = voice.engine || "elevenlabs";
  if (!engineReady(veng)) { toast(veng === "free" ? "সেটিংসে ফ্রি ইঞ্জিনের সার্ভার লিংক দিন" : "সেটিংসে ElevenLabs API key দিন", true); LS.set("engine", veng); return openSettings(); }
  const text = ta.value.trim();
  if (!text) return toast("বাংলা লেখা দিন", true);
  const lim = veng === "free" ? MAX_TEXT_FREE : MAX_TEXT_EL;
  if (text.length > lim) return toast(`সর্বোচ্চ ${bn(lim.toLocaleString("en"))} অক্ষর${veng === "free" ? "" : " — বড় লেখার জন্য ফ্রি ইঞ্জিন ব্যবহার করুন"}`, true);
  const chunks = buildChunks(text, { ...opts(), maxChunk: veng === "free" ? 110 : MAX_CHUNK });
  if (!chunks.length) return toast("পড়ার মতো কোনো লেখা নেই", true);

  const btn = $("#generateBtn"), label = $(".btn-text", btn);
  state.busy = true; btn.classList.add("loading"); $("#genProgress").hidden = false; $("#genFill").style.width = "0%";
  let t0 = performance.now();
  try {
    if (veng === "free") {
      label.textContent = "সার্ভারের সাথে যুক্ত হচ্ছে…";
      await FREE.waitReady((sec) => (label.textContent = `সার্ভার জাগছে… ${bn(sec)} সে (প্রথমবার ১–৩ মিনিট)`));
      if (voice.moods?.length) { label.textContent = "🎭 আবেগের নমুনা মিলিয়ে নিচ্ছি…"; await FREE.ensureVoice(voice); }
      t0 = performance.now();
    }
    // প্রতিটা অংশের পরিকল্পনা: গতি, আবেগ, ElevenLabs সেটিং
    const clamp01 = (x) => Math.max(0, Math.min(1, x));
    const plan = chunks.map((c, i) => {
      const M = MOODS[c.mood] || MOODS.neutral, k = c.mood === "neutral" ? 0 : c.intensity || 0;
      // ei abeg er asol recording thakle sei-i bhab dey — tokhon gati/jor kom bodlai
      const clip = veng === "free" && k > 0 && (voice.moods || []).includes(c.mood);
      const rate = (c.baseRate || 1) * (clip ? 1 + ((c.moodRate || 1) - 1) * 0.4 : c.moodRate || 1);
      const sp = +Math.min(veng === "free" ? 1.3 : 1.2, Math.max(0.7, state.settings.speed * rate)).toFixed(3);
      return {
        i, text: c.text, sp, mood: clip ? c.mood : "", pause: c.pause, gainDb: (c.gainDb || 0) * (clip ? 0.4 : 1),
        elText: EL.isV3() && M.tag && k >= 0.5 ? `${M.tag} ${c.text}` : c.text,
        elS: { ...state.settings, speed: sp, stability: clamp01(state.settings.stability + M.stab * k), style: clamp01(state.settings.style + M.style * k) },
        prev: chunks.slice(Math.max(0, i - 2), i).map((x) => x.text).join(" "),
        next: chunks.slice(i + 1, i + 3).map((x) => x.text).join(" "),
      };
    });
    const audios = new Array(chunks.length);
    let done = 0;
    const onDone = (n) => {
      done += n;
      const el = (performance.now() - t0) / 1000, eta = done ? Math.round((el / done) * (chunks.length - done)) : 0;
      label.textContent = `তৈরি হচ্ছে ${bn(done)}/${bn(chunks.length)}${eta > 20 ? ` · ~${bn(Math.ceil(eta / 60))} মিনিট বাকি` : ""}`;
      $("#genFill").style.width = `${(done / chunks.length) * 100}%`;
    };
    label.textContent = `তৈরি হচ্ছে ০/${bn(chunks.length)}`;
    if (veng === "free") await synthFree(voice, plan, audios, onDone, label);
    else await pool(plan, EL_CONCURRENCY, async (p) => {
      audios[p.i] = await withRetry(() => EL.tts(voice.id, p.elText, p.prev, p.next, p.elS), `অংশ ${bn(p.i + 1)}`, label);
      onDone(1);
    });
    const pieces = plan.map((p) => ({ audio: audios[p.i], pause: p.pause, gainDb: p.gainDb }));
    label.textContent = "জোড়া লাগানো হচ্ছে…";
    const studio = $("#studioToggle").checked;
    let { audio, marks } = stitch(pieces, SR, !studio);
    if (studio) {
      label.textContent = "🎚️ স্টুডিও সাউন্ড…";
      const preset = veng === "free" ? (PRESETS[activeStyle()]?.master || "story") : "light"; // ElevenLabs already polish kora
      try { audio = addRoomTone(await masterAudio(audio, preset), marks); } catch (e) { console.warn("master failed", e); }
    }
    audio = applyMoodGain(audio, marks, pieces.map((p) => p.gainDb));
    const item = {
      id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      title: $("#titleInput").value.trim() || text.replace(/\s+/g, " ").slice(0, 48),
      voice: voice.name, duration: audio.length / SR, created: Date.now(),
      segments: chunks.map((c, i) => ({ text: c.text, start: marks[i][0], end: marks[i][1], pause: c.pause, reason: c.reason, mood: c.mood, intensity: c.intensity, moodSrc: c.moodSrc })),
      wav: encodeWav(audio),
    };
    await DB.put("history", item).catch(() => {});
    showOutput(item, true); loadHistory(); refreshStatus();
    toast(`তৈরি হয়েছে — ${fmt(item.duration)} মিনিটের অডিও (${bn(((performance.now() - t0) / 1000).toFixed(1))} সে লেগেছে)`);
  } catch (e) { toast(e.message, true); }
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

/* ---------- clone modal ---------- */
function openClone() {
  if (!engineReady()) { toast(engine() === "free" ? "আগে সেটিংসে ফ্রি ইঞ্জিন সংযোগ করুন" : "আগে সেটিংসে ElevenLabs API key দিন", true); return openSettings(); }
  $("#cloneEngine").textContent = engine() === "free" ? "♾️ ফ্রি ইঞ্জিনে ক্লোন হবে" : "ElevenLabs-এ ক্লোন হবে";
  $("#denoiseRow").hidden = engine() === "free";
  const free = engine() === "free", sc = $("#readScript");
  sc.textContent = free ? sc.dataset.short : sc.dataset.full;
  $("#scriptLabel").textContent = free ? "এটা হুবহু পড়ুন, স্বাভাবিক ভাবে (৮–১২ সেকেন্ড) — একটা শব্দও বাদ দেবেন না" : "এটা পড়ে শোনান (২০–৩০ সেকেন্ড)";
  REC_MAX = free ? 15 : 30;
  $("#recTime").textContent = `0:00 / ${fmt(REC_MAX)}`;
  $("#refTextInput").value = ""; $("#refTextWrap").hidden = true;
  state.sample = null; $("#samplePreview").hidden = true; $("#consent").checked = false;
  $("#ringFg").style.strokeDashoffset = 339.3; $("#recTime").textContent = `0:00 / ${fmt(REC_MAX)}`;
  $("#recHint").textContent = "লাল বাটনে চাপ দিয়ে শুরু করুন"; validate(); openModal("#cloneModal");
}
$("#openClone").addEventListener("click", openClone);
$("#emptyClone").addEventListener("click", openClone);
$("#srcSeg").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  $$("#srcSeg button").forEach((x) => x.classList.toggle("on", x === b));
  $("#recordBox").hidden = b.dataset.v !== "record"; $("#uploadBox").hidden = b.dataset.v !== "upload";
});
["#consent", "#voiceName"].forEach((s) => $(s).addEventListener("input", validate));
function validate() { $("#saveVoiceBtn").disabled = !(state.sample && $("#consent").checked); }

async function setSample(blob, fromScript = false) {
  try {
    const r = await decodeToMono(await blob.arrayBuffer(), SR, 40);
    let peak = 0; for (const v of r.data) peak = Math.max(peak, Math.abs(v));
    const g = peak > 0 ? Math.min(4, 0.9 / peak) : 1; for (let i = 0; i < r.data.length; i++) r.data[i] *= g;
    state.sample = { blob: encodeWav(r.data), duration: +r.duration.toFixed(1), fromScript };
    // free engine: script porle sei lekha-i reference; upload hole user chaile lekha dite pare
    $("#refTextWrap").hidden = engine() !== "free" || fromScript;
    $("#sampleAudio").src = URL.createObjectURL(state.sample.blob); $("#samplePreview").hidden = false;
    const b = $("#sampleDur"); b.textContent = `${bn(r.duration.toFixed(1))} সে`; b.className = "badge" + (r.duration < 10 ? " warn" : "");
    const free = engine() === "free";
    if (r.duration < 5) { state.sample = null; toast("কমপক্ষে ৫ সেকেন্ড লাগবে", true); }
    else if (r.duration < (free ? 7 : 10)) toast(free ? "একটু ছোট — পুরো লেখাটা পড়ুন (১০–১৫ সে)" : "১০ সেকেন্ডের কম — ভালো ক্লোনের জন্য ২০–৩০ সে দিন", true);
    else if (r.original > 40) toast("প্রথম ৪০ সেকেন্ড নেওয়া হয়েছে");
    validate();
  } catch { toast("এই অডিও ফাইল পড়া গেল না", true); }
}
const drop = $("#drop");
$("#fileInput").addEventListener("change", (e) => e.target.files[0] && setSample(e.target.files[0]));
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
  r.onstop = () => { if (!r._cancel) setSample(new Blob(recChunks, { type: r.mimeType }), true); };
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
  btn.classList.add("loading"); label.textContent = "ক্লোন হচ্ছে…";
  const name = $("#voiceName").value.trim() || "আমার কণ্ঠ";
  try {
    let voice;
    if (engine() === "free") {
      label.textContent = "সার্ভারের সাথে যুক্ত হচ্ছে…";
      await FREE.waitReady((sec) => (label.textContent = `সার্ভার জাগছে… ${bn(sec)} সে`));
      label.textContent = "ক্লোন হচ্ছে…";
      const id = `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
      const refText = state.sample.fromScript ? $("#readScript").textContent.trim() : $("#refTextInput").value.trim();
      let meta;
      try { meta = await FREE.clone(name, state.sample.blob, id, refText); }
      catch (e) {
        // Cloudflare tunnel 100 second e request kete dey, kintu server pichone kaj chaliye jay
        if (e.status !== 0 && e.status !== 524 && e.status !== 502) throw e;
        label.textContent = "সার্ভার কাজ করছে… অপেক্ষা করুন";
        for (let t = 0; t < 40 && !meta; t++) {
          await new Promise((r) => setTimeout(r, 5000));
          try { meta = await (await FREE.req(`/api/voices/${id}`)).json(); } catch {}
        }
        if (!meta) throw new Error("সার্ভার সাড়া দিচ্ছে না — Colab চালু আছে কিনা দেখুন, তারপর আবার চেষ্টা করুন");
      }
      voice = { id: meta.id, name, engine: "free", refText: meta.ref_text, duration: state.sample.duration, created: Date.now() };
      if (meta.auto) setTimeout(() => toast(`শোনা গেছে: “${meta.ref_text.slice(0, 60)}…” — ভুল হলে ✎ চেপে ঠিক করুন`), 2500);
    } else {
      const id = await EL.clone(name, state.sample.blob, $("#denoise").checked);
      voice = { id, name, engine: "elevenlabs", duration: state.sample.duration, created: Date.now() };
    }
    await DB.put("samples", state.sample.blob, voice.id).catch(() => {});
    const id = voice.id;
    state.voices.unshift(voice);
    state.selected = id; renderVoices();
    $("#cloneModal").hidden = true; toast(`"${name}" ভয়েস তৈরি হয়েছে 🎉`);
  } catch (e) { toast(e.message, true); }
  finally { btn.classList.remove("loading"); label.textContent = "ভয়েস ক্লোন করুন"; }
});

/* ---------- 🎭 mood samples (free engine) ---------- */
const MOOD_SCRIPTS = {
  happy:    { text: "ওয়াও, আমি সত্যিই পেরেছি! আজ আমার জীবনের সবচেয়ে আনন্দের দিন। চলো, সবাই মিলে উদযাপন করি!", how: "মুখে হাসি রেখে, উচ্ছ্বাস নিয়ে পড়ুন" },
  sad:      { text: "আমি আর পারছি না… সবকিছু কেমন যেন শেষ হয়ে গেল। মা চলে যাওয়ার পর ঘরটা একদম ফাঁকা লাগে।", how: "ধীরে, ভারী গলায়, কষ্ট নিয়ে পড়ুন" },
  fear:     { text: "শুনতে পাচ্ছ? অন্ধকারে কেউ যেন হাঁটছে… দরজাটা আস্তে আস্তে খুলে যাচ্ছে। আমার খুব ভয় করছে।", how: "কাঁপা, চাপা গলায়, রহস্য নিয়ে পড়ুন" },
  angry:    { text: "অনেক হয়েছে! তুমি আমাকে বারবার মিথ্যা বলেছ। এখনই আমার সামনে থেকে বেরিয়ে যাও!", how: "জোর দিয়ে, রাগ নিয়ে পড়ুন (চিৎকার না করে)" },
  surprise: { text: "কী বলছ তুমি? সত্যি? আমি তো বিশ্বাসই করতে পারছি না! এটা কীভাবে সম্ভব হলো?", how: "চোখ কপালে তুলে, অবাক হয়ে পড়ুন" },
  whisper:  { text: "চুপ, আস্তে কথা বলো। কেউ যেন শুনতে না পায়। আমি তোমাকে একটা গোপন কথা বলবো।", how: "মাইকের কাছে মুখ এনে ফিসফিস করে পড়ুন" },
  calm:     { text: "চোখ বন্ধ করো, ধীরে ধীরে শ্বাস নাও। সব ঠিক হয়ে যাবে, আমি তোমার পাশেই আছি।", how: "নরম, শান্ত, মমতা নিয়ে পড়ুন" },
};
const MREC_MAX = 15;
let moodVoice = null, mrec = null;
function openMoodModal(voice) {
  if (!voice || voice.engine !== "free") return toast("আবেগের নমুনা শুধু ফ্রি ইঞ্জিনের ভয়েসে লাগে — ElevenLabs নিজেই আবেগ আনে", true);
  moodVoice = voice; $("#moodVoiceName").textContent = voice.name;
  renderMoodList(); openModal("#moodModal");
}
function renderMoodList(busy = {}) {
  const v = moodVoice, have = new Set(v.moods || []);
  $("#moodCount").textContent = `${bn(have.size)}/${bn(Object.keys(MOOD_SCRIPTS).length)} রেকর্ড করা`;
  $("#moodList").innerHTML = Object.entries(MOOD_SCRIPTS).map(([m, s]) => `
    <li class="mood-row m-${m}${have.has(m) ? " done" : ""}" data-m="${m}">
      <div class="mood-ico">${MOODS[m].emoji}</div>
      <div class="mood-body">
        <div class="mood-title">${esc(MOODS[m].name)} ${have.has(m) ? `<span class="badge">✓ আছে</span>` : ""}<small class="muted"> · ${esc(s.how)}</small></div>
        <div class="mood-script">${esc(s.text)}</div>
        ${busy[m] ? `<div class="mood-status">${esc(busy[m])}</div>` : ""}
      </div>
      <div class="mood-actions">
        <button class="btn btn-ghost btn-sm rec-mini" data-act="rec">⏺ রেকর্ড</button>
        <button class="icon-btn" data-act="file" title="ফাইল আপলোড">📁</button>
        ${have.has(m) ? `<button class="icon-btn" data-act="play" title="শুনুন">▶</button><button class="icon-btn danger" data-act="del" title="মুছুন">🗑</button>` : ""}
      </div>
    </li>`).join("");
}
function stopMoodRec(cancel = false) {
  if (!mrec) return;
  const r = mrec; mrec = null; r.cancel = cancel; clearInterval(r.timer);
  if (r.rec.state !== "inactive") r.rec.stop();
  r.stream.getTracks().forEach((t) => t.stop());
}
async function startMoodRec(m, btn) {
  if (!navigator.mediaDevices?.getUserMedia) return toast("এই ব্রাউজারে রেকর্ড করা যাচ্ছে না (HTTPS লাগবে)", true);
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } }); }
  catch { return toast("মাইক্রোফোনের অনুমতি দিন", true); }
  const rec = new MediaRecorder(stream), parts = [], t0 = performance.now();
  mrec = { rec, stream, mood: m, cancel: false };
  const me = mrec;
  rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
  rec.onstop = () => { renderMoodList(); if (!me.cancel) saveMoodSample(m, new Blob(parts, { type: rec.mimeType }), true); };
  rec.start(250);
  btn.classList.add("on");
  me.timer = setInterval(() => {
    const t = (performance.now() - t0) / 1000;
    btn.textContent = `⏹ ${fmt(t)} / ${fmt(MREC_MAX)}`;
    if (t >= MREC_MAX) stopMoodRec();
  }, 200);
}
async function saveMoodSample(m, blob, fromScript) {
  const v = moodVoice; if (!v) return;
  const status = (msg) => renderMoodList({ [m]: msg });
  try {
    const r = await decodeToMono(await blob.arrayBuffer(), SR, 20);
    if (r.duration < 5) return toast("কমপক্ষে ৫ সেকেন্ড লাগবে — পুরো লেখাটা পড়ুন", true);
    let peak = 0; for (const x of r.data) peak = Math.max(peak, Math.abs(x));
    const g = peak > 0 ? Math.min(4, 0.9 / peak) : 1; for (let i = 0; i < r.data.length; i++) r.data[i] *= g;
    const wav = encodeWav(r.data);
    let refText = fromScript ? MOOD_SCRIPTS[m].text : "";
    if (!fromScript && confirm(`ফাইলে কি নিচের লেখাটা হুবহু পড়া আছে?\n\n“${MOOD_SCRIPTS[m].text}”\n\nOK = হ্যাঁ, এটাই পড়েছি\nCancel = না, অন্য কিছু (সার্ভার নিজে শুনে লিখে নেবে)`)) refText = MOOD_SCRIPTS[m].text;
    status("সার্ভারের সাথে যুক্ত হচ্ছে…");
    await FREE.waitReady((sec) => status(`সার্ভার জাগছে… ${bn(sec)} সে`));
    status("আবেগের নমুনা সেভ হচ্ছে…");
    let meta;
    try { meta = await FREE.addMood(v.id, m, wav, refText); }
    catch (e) {
      if (e.status !== 404) throw e;
      await FREE.ensureVoice(v); meta = await FREE.addMood(v.id, m, wav, refText);
    }
    await DB.put("samples", wav, `${v.id}:${m}`).catch(() => {});
    v.moods = [...new Set([...(v.moods || []), m])];
    v.moodText = { ...(v.moodText || {}), [m]: meta.moods?.[m]?.ref_text || refText };
    saveVoices(); renderVoices(); renderMoodList();
    toast(`${MOODS[m].emoji} ${MOODS[m].name} আবেগ যোগ হয়েছে — গল্পে এই মুড এলে এই কণ্ঠে বলবে`);
  } catch (e) { renderMoodList(); toast(e.message || "সেভ করা যায়নি", true); }
}
$("#moodList").addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-act]"); if (!btn) return;
  const m = btn.closest(".mood-row").dataset.m, act = btn.dataset.act, v = moodVoice;
  if (act === "rec") {
    if (mrec) { const same = mrec.mood === m; stopMoodRec(); if (same) return; }
    if (!engineReady("free")) { toast("আগে সেটিংসে ফ্রি ইঞ্জিন সংযোগ করুন", true); return openSettings(); }
    return startMoodRec(m, btn);
  }
  if (act === "file") { $("#moodFile").dataset.m = m; $("#moodFile").value = ""; return $("#moodFile").click(); }
  if (act === "play") {
    const b = await DB.get("samples", `${v.id}:${m}`).catch(() => null);
    if (b) { samplePlayer.src = URL.createObjectURL(b); samplePlayer.play(); } else toast("নমুনা পাওয়া যায়নি", true);
    return;
  }
  if (act === "del") {
    if (!confirm(`${MOODS[m].name} আবেগের নমুনা মুছে ফেলবেন?`)) return;
    await FREE.delMood(v.id, m); DB.del("samples", `${v.id}:${m}`).catch(() => {});
    v.moods = (v.moods || []).filter((x) => x !== m); if (v.moodText) delete v.moodText[m];
    saveVoices(); renderVoices(); renderMoodList(); toast("মুছে ফেলা হয়েছে");
  }
});
$("#moodFile").addEventListener("change", (e) => { const f = e.target.files[0]; if (f) saveMoodSample(e.target.dataset.m, f, false); });

/* ---------- init ---------- */
$("#year").textContent = bn(new Date().getFullYear());
ta.value = LS.get("text", "");
renderVoices(); updateCount(); refreshStyleLabel(true); analyze(); loadHistory(); refreshStatus();
(async () => {
  // Colab notebook er link: https://.../#server=https://xxx.trycloudflare.com&key=abcd
  const hp = new URLSearchParams(location.hash.slice(1));
  if (hp.get("server")) {
    history.replaceState(null, "", location.pathname + location.search);
    await connectFree(hp.get("server"), hp.get("key") || "", true);
    toast("ফ্রি ইঞ্জিন সংযুক্ত ♾️ — এখন আনলিমিটেড ভয়েস বানান");
  } else if (!engineReady()) setTimeout(openSettings, 400);
  else if (engine() === "free") syncFreeVoices().catch(() => {});
})();
