/* =====================================================================
   🎭 AUTO MOOD — prottek line pore abeg bujha (rule-based, offline)
   আনন্দ · দুঃখ · ভয়/রহস্য · রাগ · অবাক · ফিসফিস · শান্ত/মমতা
   - shobdo (lexicon), bolar cue ("কাঁদতে কাঁদতে বলল"), chinho (! ?! …)
   - ager line er bhab kichukkhon thake (momentum)
   - hate tag: [দুঃখ] [ভয়] [আনন্দ] ... -> oi paragraph e porer line gulo
   ===================================================================== */
(function (global) {
  "use strict";

  // rate/pre/pauseMul/gain: puro intensity te koto bodlabe
  // stab/style: ElevenLabs voice_settings e jog; tag: eleven_v3 audio tag
  const MOODS = {
    neutral:  { name: "স্বাভাবিক",   emoji: "😐", rate: 1,    pre: 0,    pauseMul: 1,    gain: 0,  stab: 0,     style: 0 },
    happy:    { name: "আনন্দ",      emoji: "😄", rate: 1.07, pre: 0,    pauseMul: 0.9,  gain: 1.5, stab: -0.15, style: 0.2,  tag: "[happy]" },
    sad:      { name: "দুঃখ",       emoji: "😢", rate: 0.86, pre: 0.15, pauseMul: 1.35, gain: -2.5, stab: -0.1, style: 0.25, tag: "[sad]" },
    fear:     { name: "ভয়/রহস্য",   emoji: "😨", rate: 0.9,  pre: 0.2,  pauseMul: 1.3,  gain: -2, stab: -0.15, style: 0.25, tag: "[nervous]" },
    angry:    { name: "রাগ",        emoji: "😠", rate: 1.08, pre: 0.05, pauseMul: 0.85, gain: 3,  stab: -0.25, style: 0.35, tag: "[angry]" },
    surprise: { name: "অবাক",       emoji: "😲", rate: 1.05, pre: 0.25, pauseMul: 1,    gain: 2,  stab: -0.2,  style: 0.25, tag: "[surprised]" },
    whisper:  { name: "ফিসফিস",     emoji: "🤫", rate: 0.92, pre: 0.1,  pauseMul: 1.15, gain: -7, stab: 0,     style: 0.1,  tag: "[whispers]" },
    calm:     { name: "শান্ত/মমতা",  emoji: "😌", rate: 0.93, pre: 0,    pauseMul: 1.15, gain: -1, stab: 0.1,   style: 0,    tag: "[calm]" },
  };
  const ORDER = ["angry", "fear", "sad", "surprise", "whisper", "happy", "calm"]; // shoman score hole ager ta

  // hate deya tag -> mood
  const TAGS = {
    neutral: ["স্বাভাবিক", "সাধারণ", "neutral", "normal"],
    happy: ["আনন্দ", "খুশি", "হাসি", "happy", "joy"],
    sad: ["দুঃখ", "কষ্ট", "কান্না", "sad"],
    fear: ["ভয়", "রহস্য", "আতঙ্ক", "fear", "scared", "horror"],
    angry: ["রাগ", "ক্রোধ", "angry"],
    surprise: ["অবাক", "বিস্ময়", "surprise", "surprised"],
    whisper: ["ফিসফিস", "চুপিচুপি", "whisper"],
    calm: ["শান্ত", "মমতা", "আদর", "calm", "soft"],
  };
  const TAG_MAP = {};
  for (const m in TAGS) for (const w of TAGS[m]) TAG_MAP[w.toLowerCase()] = m;
  function moodFromTag(inner) {
    const k = String(inner || "").trim().toLowerCase();
    return TAG_MAP[k] || null;
  }

  // bangla shobder shuru (ager okkhor bangla na) — "অভয়" e "ভয়" dhorbe na
  const B = "(?<![\\u0980-\\u09FF])";
  const rx = (list) => new RegExp(B + "(?:" + list.join("|") + ")", "g");

  const LEX = {
    happy: rx(["আনন্দ", "খুশি", "খুশী", "হাসি", "হাসল", "হাসলো", "হাসছ", "হাসতে", "হেসে", "উল্লাস", "উচ্ছ্বাস", "মজা", "দারুণ", "চমৎকার",
      "অসাধারণ", "বাহ", "হুররে", "জিতে", "জিতেছ", "জয়", "উৎসব", "সুখ", "আলহামদুলিল্লাহ", "অভিনন্দন", "নাচতে", "নাচছ", "খিলখিল",
      "হইচই", "সফল", "পেরেছি", "ঈদ", "বিয়ের", "উদযাপন"]),
    sad: rx(["দুঃখ", "কষ্ট", "কান্না", "কাঁদ", "কেঁদে", "চোখের জল", "চোখে জল", "অশ্রু", "মারা গে", "মারা যা", "মৃত্যু", "মৃত", "একা",
      "একাকী", "নিঃসঙ্গ", "হারিয়ে", "হারালাম", "বিদায়", "শোক", "ব্যথা", "বেদনা", "অসহায়", "হতাশ", "ভেঙে পড়", "ফুঁপিয়ে", "দীর্ঘশ্বাস",
      "আফসোস", "বিষণ্ণ", "মন খারাপ", "এতিম", "কবর", "জানাজা", "অভিমান", "আহা রে", "হায় রে", "ফাঁকা লাগে", "আর কোনোদিন"]),
    fear: rx(["ভয়", "ভীত", "আতঙ্ক", "শিউরে", "কাঁপ", "অন্ধকার", "আঁধার", "ভূত", "রক্ত", "ছায়া", "নিস্তব্ধ", "ছমছম", "রহস্য", "অদ্ভুত",
      "খসখস", "পায়ের শব্দ", "কে ওখানে", "বাঁচাও", "পালাও", "বিপদ", "লাশ", "কবরস্থান", "মধ্যরাত", "গভীর রাত", "মাঝরাত", "শ্মশান",
      "আত্মা", "অশরীরী", "হিমশীতল", "থরথর", "দম বন্ধ", "ধড়ফড়", "ধুকপুক", "আর্তনাদ", "গোঙানি", "ক্যাঁচ"]),
    angry: rx(["রাগ", "রেগে", "ক্রোধ", "ক্ষিপ্ত", "ক্ষেপে", "গর্জে", "ধমক", "খবরদার", "চুপ কর", "বেরিয়ে যা", "বের হ", "অসভ্য", "বেয়াদব",
      "সাহস কত", "কত বড় সাহস", "ঘৃণা", "প্রতিশোধ", "দাঁতে দাঁত", "ফুঁসে", "হুংকার", "মেরে ফেল", "শেষ করে দেব", "অনেক হয়েছে",
      "বিশ্বাসঘাতক", "প্রতারক", "মিথ্যুক", "লজ্জা করে না"]),
    surprise: rx(["অবাক", "বিস্মিত", "বিস্ময়", "আশ্চর্য", "হতবাক", "চমকে", "চমক", "কী বলছ", "কি বলছ", "বিশ্বাস হচ্ছে না",
      "বিশ্বাসই হচ্ছে না", "বিশ্বাসই করতে পারছি না", "এ কী", "একি", "ওমা", "তাই নাকি", "অবিশ্বাস্য", "চোখ কপালে", "কীভাবে সম্ভব", "আরে"]),
    whisper: rx(["ফিসফিস", "কানে কানে", "চুপিচুপি", "চুপি চুপি", "নিচু গলায়", "নিচু স্বরে", "গোপন", "শশশ", "শ্শ", "শুনতে না পায়",
      "আস্তে কথা", "আস্তে বল"]),
    calm: rx(["ভালোবাস", "মমতা", "আদর", "স্নেহ", "শান্ত", "ধীরে ধীরে", "মৃদু", "কোমল", "ঘুমিয়ে", "ঘুমাও", "স্বপ্ন", "প্রার্থনা", "দোয়া",
      "চাঁদের আলো", "নীরবে", "নরম", "আলতো", "জড়িয়ে ধর", "হাত বুলিয়ে", "সোনা আমার", "লক্ষ্মী", "চিন্তা কোরো না", "সব ঠিক হয়ে যাবে",
      "পাশেই আছি", "পাশে আছি"]),
  };
  // "কীভাবে বলল" er cue — pasher songlap e jor diye lage
  const CUE = {
    sad: rx(["কাঁদতে কাঁদতে", "কেঁদে", "ফুঁপিয়ে", "ভাঙা গলায়", "ধরা গলায়", "কান্নাভেজা"]),
    happy: rx(["হাসতে হাসতে", "হেসে", "খুশিতে", "আনন্দে", "উচ্ছ্বসিত হয়ে"]),
    angry: rx(["চিৎকার করে", "রেগে", "গর্জে", "ধমক দিয়ে", "ধমকে", "রাগে", "ক্ষিপ্ত হয়ে", "দাঁত কিড়মিড়"]),
    whisper: rx(["ফিসফিস করে", "কানে কানে", "চুপিচুপি", "নিচু গলায়", "নিচু স্বরে"]),
    fear: rx(["ভয়ে", "কাঁপা গলায়", "কাঁপতে কাঁপতে", "আতঙ্কে", "ভয় পেয়ে"]),
    surprise: rx(["অবাক হয়ে", "চমকে", "বিস্মিত হয়ে", "অবাক কণ্ঠে"]),
    calm: rx(["আদর করে", "নরম গলায়", "শান্ত গলায়", "মৃদু স্বরে", "মমতা নিয়ে", "স্নেহভরে"]),
  };
  const KEYS = Object.keys(LEX);
  const zero = () => Object.fromEntries(KEYS.map((k) => [k, 0]));
  const count = (re, s) => { re.lastIndex = 0; return (s.match(re) || []).length; };
  const isDialogue = (t) => /^["“‘'«]/.test(t.trim()) || /["“”«»]/.test(t);

  function scoreChunk(text) {
    const s = zero(), cue = zero();
    for (const k of KEYS) s[k] += Math.min(3, count(LEX[k], text));
    for (const k of KEYS) { const n = count(CUE[k], text); if (n) { cue[k] = n; s[k] += 0.5 * n; } }
    if (/চিৎকার/.test(text)) { s.angry += 0.4; s.fear += 0.4; }
    const t = text.trim();
    if (/(\?!|!\?)/.test(t)) s.surprise += 1.2;
    else if (/!/.test(t)) {
      const top = ["angry", "happy", "surprise", "fear"].reduce((a, b) => (s[b] > s[a] ? b : a), "angry");
      if (s[top] > 0) s[top] += 0.6;
      else if (isDialogue(t)) { s.surprise += 0.4; s.happy += 0.35; }
    }
    if (/(…|\.\.\.)/.test(t)) { if (s.sad > 0) s.sad += 0.3; if (s.fear > 0) s.fear += 0.3; }
    return { s, cue };
  }

  /* chunks: buildChunks er output ({text, para, forced}) -> c.mood, c.intensity, c.moodSrc bosay */
  function detectMoods(chunks, { strength = 1 } = {}) {
    const raw = chunks.map((c) => scoreChunk(c.text));
    // cue -> pasher songlap (ager ba porer line, ek-i paragraph)
    chunks.forEach((c, i) => {
      if (!isDialogue(c.text)) return;
      for (const j of [i - 1, i + 1]) {
        const o = chunks[j];
        if (!o || o.para !== c.para || isDialogue(o.text)) continue;
        for (const k of KEYS) if (raw[j].cue[k]) raw[i].s[k] += 2.5 * raw[j].cue[k];
      }
    });
    const perPara = {};
    for (const c of chunks) perPara[c.para] = (perPara[c.para] || 0) + 1;
    let carry = zero(), lastPara = -1;
    chunks.forEach((c, i) => {
      // shironam (ekla chhoto line, shesh e chinho nei) -> shanto
      if (!c.forced && perPara[c.para] === 1 && c.text.length <= 45 && !/[।?!…."”']$/.test(c.text.trim())) {
        c.mood = "neutral"; c.intensity = 0; c.moodSrc = "auto"; lastPara = c.para; return;
      }
      // ek-i paragraph e bhab beshi thake, notun paragraph e onek kome jay
      const keep = c.para === lastPara ? 1 : 0.3;
      if (i > 0) for (const k of KEYS) carry[k] = (carry[k] * 0.5 + raw[i - 1].s[k]) * keep;
      lastPara = c.para;
      if (c.forced) {
        c.mood = c.forced; c.intensity = c.forced === "neutral" ? 0 : Math.min(1, strength); c.moodSrc = "tag";
        return;
      }
      const fin = {};
      for (const k of KEYS) fin[k] = raw[i].s[k] + 0.35 * carry[k];
      let best = null;
      for (const k of ORDER) if (best === null || fin[k] > fin[best]) best = k;
      if (fin[best] >= 0.9) {
        c.mood = best;
        c.intensity = +Math.min(1, Math.max(0.45, 0.45 + (fin[best] - 0.9) * 0.25) * strength).toFixed(2);
        c.moodSrc = raw[i].s[best] >= 0.9 ? "auto" : "flow";
        // "সে কাঁদতে কাঁদতে বলল," — bornonakari halka bhab dey, asol abeg porer songlap e
        const nx = chunks[i + 1];
        if (!isDialogue(c.text) && nx && nx.para === c.para && isDialogue(nx.text)) c.intensity = +(c.intensity * 0.5).toFixed(2);
      } else { c.mood = "neutral"; c.intensity = 0; c.moodSrc = "auto"; }
    });
    return chunks;
  }

  global.MOODS = MOODS;
  global.moodFromTag = moodFromTag;
  global.detectMoods = detectMoods;
})(typeof window !== "undefined" ? window : globalThis);
