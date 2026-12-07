/* =====================================================================
   Bangla text normalizer — model jate kono shobdo bad na dey
   ২০২৬ -> দুই হাজার ছাব্বিশ, ৫০% -> পঞ্চাশ শতাংশ, ড. -> ডক্টর, ১ম -> প্রথম
   ===================================================================== */
(function (global) {
  "use strict";
  const ONES = ("শূন্য এক দুই তিন চার পাঁচ ছয় সাত আট নয় দশ এগারো বারো তেরো চোদ্দ পনেরো ষোলো সতেরো আঠারো উনিশ বিশ " +
    "একুশ বাইশ তেইশ চব্বিশ পঁচিশ ছাব্বিশ সাতাশ আঠাশ ঊনত্রিশ ত্রিশ একত্রিশ বত্রিশ তেত্রিশ চৌত্রিশ পঁয়ত্রিশ ছত্রিশ সাঁইত্রিশ আটত্রিশ ঊনচল্লিশ চল্লিশ " +
    "একচল্লিশ বিয়াল্লিশ তেতাল্লিশ চুয়াল্লিশ পঁয়তাল্লিশ ছেচল্লিশ সাতচল্লিশ আটচল্লিশ ঊনপঞ্চাশ পঞ্চাশ একান্ন বাহান্ন তিপ্পান্ন চুয়ান্ন পঞ্চান্ন ছাপ্পান্ন সাতান্ন আটান্ন ঊনষাট ষাট " +
    "একষট্টি বাষট্টি তেষট্টি চৌষট্টি পঁয়ষট্টি ছেষট্টি সাতষট্টি আটষট্টি ঊনসত্তর সত্তর একাত্তর বাহাত্তর তিয়াত্তর চুয়াত্তর পঁচাত্তর ছিয়াত্তর সাতাত্তর আটাত্তর ঊনআশি আশি " +
    "একাশি বিরাশি তিরাশি চুরাশি পঁচাশি ছিয়াশি সাতাশি আটাশি ঊননব্বই নব্বই একানব্বই বিরানব্বই তিরানব্বই চুরানব্বই পঁচানব্বই ছিয়ানব্বই সাতানব্বই আটানব্বই নিরানব্বই").split(" ");
  const DIGIT_WORD = ONES.slice(0, 10);
  const BN_DIG = "০১২৩৪৫৬৭৮৯";
  const toAscii = (s) => s.replace(/[০-৯]/g, (d) => BN_DIG.indexOf(d));

  function below1000(n) {
    const h = Math.floor(n / 100), r = n % 100, out = [];
    if (h) out.push(ONES[h] + "শো");
    if (r) out.push(ONES[r]);
    return out.join(" ");
  }
  // Bangla number system: কোটি (10^7), লাখ (10^5), হাজার (10^3)
  function intToWords(n) {
    if (n === 0) return ONES[0];
    const parts = [];
    const crore = Math.floor(n / 1e7); n %= 1e7;
    if (crore) parts.push((crore >= 100 ? intToWords(crore) : ONES[crore]) + " কোটি");
    const lakh = Math.floor(n / 1e5); n %= 1e5;
    if (lakh) parts.push(ONES[lakh] + " লাখ");
    const th = Math.floor(n / 1000); n %= 1000;
    if (th) parts.push(ONES[th] + " হাজার");
    if (n) parts.push(below1000(n));
    return parts.join(" ");
  }
  const digitsOneByOne = (s) => [...s].map((d) => DIGIT_WORD[+d]).join(" ");

  function numberToWords(raw) {
    let s = toAscii(raw).replace(/,/g, "");
    if (!/^\d+(\.\d+)?$/.test(s)) return raw;
    const [i, f] = s.split(".");
    // phone number / onek lomba shonkhya / 0 diye shuru -> ek ek kore
    if (i.length > 9 || (i.length > 1 && i[0] === "0")) return digitsOneByOne(i) + (f ? " দশমিক " + digitsOneByOne(f) : "");
    const iv = parseInt(i, 10);
    // ১৯৭১ -> উনিশশো একাত্তর (bangla te shal/boro shonkhya emon-i bola hoy)
    let w = i.length === 4 && iv >= 1100 && iv <= 1999 && !f
      ? (ONES[Math.floor(iv / 100)] + "শো" + (iv % 100 ? " " + ONES[iv % 100] : ""))
      : intToWords(iv);
    if (f) w += " দশমিক " + digitsOneByOne(f);
    return w;
  }

  const ORD = { "১ম": "প্রথম", "২য়": "দ্বিতীয়", "৩য়": "তৃতীয়", "৪র্থ": "চতুর্থ", "৫ম": "পঞ্চম", "৬ষ্ঠ": "ষষ্ঠ", "৭ম": "সপ্তম", "৮ম": "অষ্টম", "৯ম": "নবম", "১০ম": "দশম",
    "1st": "প্রথম", "2nd": "দ্বিতীয়", "3rd": "তৃতীয়", "4th": "চতুর্থ", "5th": "পঞ্চম" };
  // shudhu shobder shurute match (B) — "রেকর্ড." jate "ডক্টর" na hoy
  const B = "(^|[\\s(\"'])";
  const ab = (src, rep) => [new RegExp(B + src, "g"), "$1" + rep];
  const ABBR = [
    ab("ডা\\.\\s*", "ডাক্তার "), ab("ড\\.\\s*", "ডক্টর "), ab("মোছাঃ?\\.?\\s*", "মোছাম্মৎ "), ab("মো\\.\\s*", "মোহাম্মদ "),
    ab("মোঃ\\s*", "মোহাম্মদ "), ab("অধ্যা\\.\\s*", "অধ্যাপক "), ab("প্রফে\\.\\s*", "প্রফেসর "), ab("Dr\\.\\s*", "ডক্টর "),
    ab("Mr\\.\\s*", "মিস্টার "), ab("Mrs\\.\\s*", "মিসেস "), ab("বি\\.\\s?এস\\.?\\s?সি", "বিএসসি"), ab("এম\\.\\s?এস\\.?\\s?সি", "এমএসসি"),
    ab("খ্রি\\.\\s*", "খ্রিস্টাব্দ "), ab("পৃ\\.\\s*", "পৃষ্ঠা "), ab("নং(?=[\\s.:]|$)\\.?", "নম্বর"),
  ];
  const NUM = "[0-9০-৯][0-9০-৯,]*(?:[.৷][0-9০-৯]+)?";

  function normalizeBangla(text) {
    // manual pause [থামো 1.5] er bhetor kichu bodlabo na
    const keep = [];
    let t = (text || "").replace(/\[[^\]\n]*\]/g, (m) => { keep.push(m); return String.fromCharCode(0xE000 + keep.length - 1); });
    t = t.replace(/[​-‍﻿]/g, (c) => (c === "‌" || c === "‍" ? c : "")); // ZWNJ/ZWJ rakhi
    t = t.replace(/[“”«»]/g, '"').replace(/[‘’]/g, "'");
    for (const [re, rep] of ABBR) t = t.replace(re, rep);
    for (const k in ORD) t = t.split(k).join(ORD[k]);
    // time 10:30 -> দশটা ত্রিশ
    t = t.replace(new RegExp(`(${NUM}):([0-5][0-9]|[০-৫][০-৯])`, "g"), (_, h, m) => `${numberToWords(h)}টা ${numberToWords(m)} মিনিট`);
    // date 7/12/2026 -> alada alada shonkhya
    t = t.replace(new RegExp(`(${NUM})\\s*/\\s*(?=[0-9০-৯])`, "g"), "$1 ");
    t = t.replace(new RegExp(`(${NUM})\\s*%`, "g"), (_, n) => `${numberToWords(n)} শতাংশ`);
    t = t.replace(new RegExp(`[৳]\\s*(${NUM})`, "g"), (_, n) => `${numberToWords(n)} টাকা`);
    t = t.replace(new RegExp(`(${NUM})\\s*(?:৳|tk\\.?|Tk\\.?|TK)`, "g"), (_, n) => `${numberToWords(n)} টাকা`);
    t = t.replace(new RegExp(`\\$\\s*(${NUM})`, "g"), (_, n) => `${numberToWords(n)} ডলার`);
    t = t.replace(new RegExp(`(${NUM})\\s*(?:km|কিমি)\\b`, "g"), (_, n) => `${numberToWords(n)} কিলোমিটার`);
    t = t.replace(new RegExp(`(${NUM})\\s*(?:kg|কেজি)\\b`, "g"), (_, n) => `${numberToWords(n)} কেজি`);
    // range 10-20 -> দশ থেকে বিশ
    t = t.replace(new RegExp(`(${NUM})\\s*[-–]\\s*(${NUM})`, "g"), (_, a, b) => `${numberToWords(a)} থেকে ${numberToWords(b)}`);
    t = t.replace(new RegExp(NUM, "g"), (n) => {
      const clean = n.replace(/,$/, "");
      return numberToWords(clean) + (n.endsWith(",") ? "," : "");
    });
    t = t.replace(/\s*&\s*/g, " এবং ").replace(/\s\+\s/g, " যোগ ").replace(/\s=\s/g, " সমান ").replace(/@/g, " অ্যাট ");
    t = t.replace(/[#*_~`|<>{}\[\]^\\]/g, " ");   // markdown/চিহ্ন বাদ (manual pause [..] age-i handle hoy)
    t = t.replace(/[ \t]{2,}/g, " ");
    return t.replace(/[\uE000-\uEFFF]/g, (c) => keep[c.charCodeAt(0) - 0xE000] || "");
  }

  // ইংরেজি শব্দ (model porte pare na) -> user ke jananor jonno
  function findEnglish(text) {
    const words = (text || "").replace(/\[[^\]]*\]/g, " ").match(/[A-Za-z][A-Za-z'’-]{1,}/g) || [];
    return [...new Set(words.filter((w) => !/^(pause|break|p|sec|s)$/i.test(w)))];
  }

  global.normalizeBangla = normalizeBangla;
  global.bnNumberToWords = numberToWords;
  global.findEnglish = findEnglish;
})(typeof window !== "undefined" ? window : globalThis);

/* =====================================================================
   ✨ AUTO SAJAO — paste kora lekha golper moto natural kore sajano
   (ElevenLabs er "enhance" er moto, kintu rule-based, offline)
   ===================================================================== */
(function (global) {
  "use strict";
  const BN = /[ঀ-৿]/;
  const TERM = /[।?!…]["”’'»)]*$|\.\.\.["”’']*$/;
  const CONJ = ["এবং", "কিন্তু", "তবে", "তাই", "কারণ", "যদিও", "অথচ", "ফলে", "যখন", "তখন", "বরং", "নাহলে", "তারপর"];
  const TRANS = ["হঠাৎ", "তারপর", "অবশেষে", "এরপর", "কিছুক্ষণ পর", "পরদিন", "অনেক দিন পর", "অনেকক্ষণ পর", "সেদিন রাতে", "সেই রাতে", "শেষমেশ", "আচমকা"];

  const splitSentences = (p) => p.split(/(?<=[।?!…]["”’'»)]*)\s+|(?<=\.\.\.["”’']*)\s+/).map((s) => s.trim()).filter(Boolean);

  function breakLong(sent, stats) {
    if (sent.length < 90) return sent;
    let out = sent;
    for (const w of CONJ) {
      const re = new RegExp(`([^\\s,;:—।])\\s+(${w})\\s`, "g");
      out = out.replace(re, (m, prev, word, off) => {
        const before = out.slice(0, off + 1);
        const lastPunct = Math.max(before.lastIndexOf(","), before.lastIndexOf(";"), before.lastIndexOf("—"));
        const sinceP = before.length - (lastPunct + 1);
        const after = out.length - (off + m.length);
        if (sinceP < 25 || after < 18) return m;
        stats.split++;
        return `${prev}, ${word} `;
      });
    }
    return out;
  }

  function autoArrange(input) {
    const stats = { dari: 0, split: 0, para: 0, clean: 0, trans: 0 };
    let t = (input || "").replace(/\r\n?/g, "\n");
    // 1) poriskar
    t = t.replace(/https?:\/\/\S+|www\.\S+/g, () => { stats.clean++; return ""; });
    t = t.replace(/(^|\s)#[^\s#]+/g, () => { stats.clean++; return ""; });   // hashtag puro bad
    // emoji: bakkor majhe thakle seta-i bakko shesh -> dari
    const EMO = "[\\u{1F000}-\\u{1FAFF}\\u{2600}-\\u{27BF}]\\u{FE0F}?(?:\\u{1F3FB}|\\u{1F3FC}|\\u{1F3FD}|\\u{1F3FE}|\\u{1F3FF})?";
    t = t.replace(new RegExp(`([\\u0980-\\u09FF])\\s*(?:${EMO}|\\u{200D})+(?=\\s+[\\u0980-\\u09FF])`, "gu"), (m, c) => { stats.clean++; stats.dari++; return c + "।"; });
    t = t.replace(new RegExp(`(?:${EMO}|\\u{200D}(?=${EMO}))+`, "gu"), () => { stats.clean++; return ""; });
    t = t.replace(/!{2,}/g, "!").replace(/\?{2,}/g, "?").replace(/।{2,}/g, "।").replace(/\.{4,}/g, "...").replace(/…+/g, "…");
    t = t.replace(/[ \t ]+/g, " ");
    // 2) shonkhya / songkhepon -> shobdo (dari bosanor age, nahole "ড." bhenge jabe)
    if (typeof global.normalizeBangla === "function") t = global.normalizeBangla(t);
    // 3) bangla shobder por "." -> "।"
    t = t.replace(/([ঀ-৿])\.(?!\.)(?=\s|$|["”’'])/g, (m, c) => { stats.dari++; return c + "।"; });
    // 4) line by line: shesh e chinho na thakle dari; chhoto line = shironam
    let lines = t.split("\n").map((l) => l.trim());
    lines = lines.map((l, i) => {
      if (!l || !BN.test(l) || /^\[[^\]]*\]$/.test(l)) return l;
      if (!TERM.test(l) && !/[,;:—–-]$/.test(l)) { stats.dari++; l += "।"; }
      const isHeading = l.length <= 45 && (i === 0 || !lines[i - 1]) && lines[i + 1] && splitSentences(l).length === 1;
      return isHeading ? l + "\n" : l;
    });
    t = lines.join("\n").replace(/\n{3,}/g, "\n\n");
    // 5) chinher age space muchhe, pore space
    t = t.replace(/[ ]+([।,?!;:…])/g, "$1").replace(/([।?!,;])(?=[ঀ-৿A-Za-z])/g, "$1 ");
    // 6) paragraph onujayi: transition, lomba bakko, paragraph bhag
    const paras = t.split(/\n\s*\n/);
    const outParas = [];
    for (let para of paras) {
      const lineArr = para.split("\n");
      const fixedLines = lineArr.map((line) => {
        let sents = splitSentences(line).map((s) => {
          for (const w of TRANS) {
            if (s.startsWith(w + " ") && !/^[,।…]/.test(s.slice(w.length + 1))) {
              stats.trans++;
              s = w + ", " + s.slice(w.length + 1);
              break;
            }
          }
          return breakLong(s, stats);
        });
        // ek paragraph e 5 tar beshi bakko -> 3–4 ta kore bhag (transition er age bhag korte chesta)
        if (sents.length > 5) {
          const groups = []; let cur = [];
          sents.forEach((s, i) => {
            const startsTrans = TRANS.some((w) => s.startsWith(w));
            if (cur.length >= 4 || (cur.length >= 3 && startsTrans)) { groups.push(cur); cur = []; stats.para++; }
            cur.push(s);
          });
          if (cur.length) groups.push(cur);
          return groups.map((g) => g.join(" ")).join("\n\n");
        }
        return sents.join(" ");
      });
      outParas.push(fixedLines.join("\n"));
    }
    t = outParas.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
    return { text: t, stats };
  }

  global.autoArrange = autoArrange;
})(typeof window !== "undefined" ? window : globalThis);
