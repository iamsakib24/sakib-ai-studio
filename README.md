# Sakib AI Studio 🎙️

**নিজের কণ্ঠ ক্লোন করে বাংলা লেখাকে স্বাভাবিক বিরতিসহ অডিওতে রূপান্তর করুন।**

Bangla text-to-speech with voice cloning — 30 সেকেন্ডের ভয়েস দিন, তারপর যা লিখবেন আপনার কণ্ঠে শুনবেন।

## ✨ Features
- 🎤 **Voice clone** — ব্রাউজারেই ৩০ সেকেন্ড রেকর্ড (পড়ার স্ক্রিপ্ট দেওয়া আছে) বা ফাইল আপলোড
- ⏸️ **Auto pause** — দাঁড়ি, কমা, প্রশ্ন, বিস্ময়, … আর নতুন প্যারা দেখে নিজেই বোঝে কোথায় কতক্ষণ থামতে হবে
- 🎚️ **Custom pause** — প্রতিটা চিহ্নের বিরতি স্লাইডার দিয়ে সেট করুন
- ✍️ **Manual pause** — লেখার মাঝে `[থামো 1.5]` লিখলে ঠিক ১.৫ সেকেন্ড থামবে
- 🗺️ **বিরতির ম্যাপ** — অডিও বানানোর আগেই দেখুন কোথায় কত বিরতি
- ▶️ **Player** — waveform, যে লাইন বলছে সেটা হাইলাইট, MP3/WAV ডাউনলোড, history

## ♾️ দুইটা ইঞ্জিন
| | ♾️ ফ্রি ইঞ্জিন (ডিফল্ট) | ElevenLabs |
|---|---|---|
| লিমিট | **কোনো লিমিট নেই** | মাসিক অক্ষর লিমিট |
| খরচ | ফ্রি | ক্লোন করতে paid plan |
| কোথায় চলে | Google Colab (ফ্রি GPU) বা নিজের PC | ElevenLabs ক্লাউড |
| মডেল | [IndicF5](https://huggingface.co/ai4bharat/IndicF5) (AI4Bharat, MIT) | eleven_v4 |

### ⭐ ফ্রি ইঞ্জিন — Modal (স্থায়ী লিংক, সবচেয়ে সহজ রোজকার ব্যবহার)
একবার deploy করলে লিংক কখনো বদলায় না, ভয়েস সার্ভারে স্থায়ী থাকে, Colab চালাতে হয় না।
মাসে $30 ফ্রি ক্রেডিট (কার্ড লাগে) ≈ T4 GPU-তে ~৫০ ঘণ্টা। ধাপে ধাপে: **[free-engine/MODAL-SETUP.md](free-engine/MODAL-SETUP.md)**

### ফ্রি ইঞ্জিন চালানো — Google Colab (কার্ড ছাড়া)
1. [huggingface.co](https://huggingface.co/join)-এ ফ্রি অ্যাকাউন্ট → [ai4bharat/IndicF5](https://huggingface.co/ai4bharat/IndicF5) পেজে **Agree** → [Read token](https://huggingface.co/settings/tokens) বানান
2. [colab.research.google.com](https://colab.research.google.com) → **File → Upload notebook** → `free-engine/Sakib_AI_Studio_Free_Engine.ipynb`
3. **Runtime → Change runtime type → T4 GPU**
4. বাঁদিকে 🔑 Secrets-এ `HF_TOKEN` যোগ করুন
5. `SITE_URL`-এ আপনার সাইটের লিংক দিন → **Runtime → Run all**
6. শেষে সবুজ বাটন **“Sakib AI Studio খুলুন”** চাপুন — সাইট নিজে থেকেই ফ্রি ইঞ্জিনে যুক্ত হবে

Colab ফ্রি সেশন কয়েক ঘণ্টা পর বন্ধ হয় — তখন আবার Run all দিন। আপনার ক্লোন করা ভয়েস ব্রাউজারে সেভ থাকে, নতুন সার্ভারে নিজে থেকেই আবার যুক্ত হয়।

### ফ্রি ইঞ্জিন চালানো — নিজের PC (NVIDIA GPU থাকলে)
- Python **3.10–3.12** আর Git লাগবে
- `free-engine/start-free-engine.bat` ডাবল-ক্লিক → প্রথমবার সব ইনস্টল + Hugging Face login চাইবে
- ব্রাউজারে `http://localhost:8000` খুলবে — সাইট সরাসরি এখান থেকেই চলে
- GPU ছাড়া CPU-তেও চলে, কিন্তু অনেক ধীর

### 🎙️ বলার স্টাইল (ElevenLabs-এর মতো অটো সেটিং)
- **🎯 অটো** — লেখা দেখে নিজেই বাছে: 📖 গল্প, 🎧 অডিওবুক, 📰 খবর, 💬 স্বাভাবিক, 🎭 নাটকীয়
- প্রতিটা স্টাইল একসাথে সেট করে: গতি, বিরতির দৈর্ঘ্য, গল্পের ভাব, ElevenLabs-এর stability/style, আর সাউন্ড
- **🎚️ স্টুডিও সাউন্ড** — EQ (স্পষ্ট উচ্চারণ), কম্প্রেসর, পুরো অডিওতে একই ভলিউম (পডকাস্ট স্ট্যান্ডার্ড), পিক লিমিটার
- ফ্রি ইঞ্জিন ক্লোনের আগে রেকর্ডিং থেকে **নয়েজ কেটে নেয়**
- Colab-এ **মডেল** বাছাই করা যায়: `ai4bharat/IndicF5`, `actorcritic/IndicF5_Bangladeshi`, `dheeyantra/dhee-indic-f5` (শেষটা শুধু non-commercial)

### ✨ অটো সাজাও (গল্প একদম ন্যাচারাল)
লেখা পেস্ট করে **✨ অটো সাজাও** চাপুন:
- দাঁড়ি না থাকলে বসায়, `.` → `।`, `!!!` → `!`, ইমোজি / লিংক / #হ্যাশট্যাগ বাদ
- লম্বা বাক্যে “এবং, কিন্তু, কারণ…” এর আগে হালকা থামা
- “হঠাৎ, তারপর, অবশেষে” এর পর নাটকীয় বিরতি, বড় লেখা প্যারায় ভাগ, শিরোনাম আলাদা
- **গল্পের মতো ভাব:** সংলাপ একটু প্রাণবন্ত, প্রশ্ন একটু ধীরে, “…” রহস্যে ধীরে, গল্পের শেষ লাইন ধীরে
- পছন্দ না হলে **↶ আগেরটা** চাপুন। চাইলে “পেস্ট করলেই অটো সাজাও” চালু রাখুন

### শব্দ বাদ না পড়া + স্বাভাবিক কণ্ঠ
- **সংখ্যা → শব্দ:** `২০২৬` → দুই হাজার ছাব্বিশ, `১৯৭১` → উনিশশো একাত্তর, `৫০%` → পঞ্চাশ শতাংশ, `৳৫০০` → পাঁচশো টাকা, `১০:৩০` → দশটা ত্রিশ মিনিট, `ড.` → ডক্টর, `১ম` → প্রথম
- **নিজে যাচাই:** প্রতিটা অংশ বানানোর পর Whisper দিয়ে শুনে দেখে; শব্দ বাদ পড়লে আবার বানায় (৩ বার পর্যন্ত), সেরাটা রাখে
- **ইংরেজি শব্দ** থাকলে সাবধান করে — বাংলায় লিখলে ভালো পড়ে (Facebook → ফেসবুক)
- **স্বাভাবিক বিরতি:** প্রতিটা থামা একটু আলাদা, আর বিরতিতে হালকা ঘরের আওয়াজ — রোবটের মতো শোনায় না

### ফ্রি ইঞ্জিনে ভালো ক্লোনের টিপস
- **রেকর্ড করলে** দেওয়া ছোট লেখাটা **হুবহু** পড়ুন (১০–১৫ সে) — তাহলে রেফারেন্সের লেখা একদম সঠিক থাকে, ক্লোন সবচেয়ে ভালো হয়
- **ফাইল আপলোড করলে** নিচের বক্সে রেকর্ডিংয়ে যা বলেছেন সেটা লিখে দিন
- সার্ভার ৩০ সেকেন্ডের রেকর্ডিং থেকে সবচেয়ে ভালো ≤১২ সেকেন্ড বেছে নেয়, আর Whisper দিয়ে বাংলা লেখা বের করে
- ক্লোনের পর যে লেখা দেখায় সেটা ভুল হলে ভয়েসের পাশে **✎** চেপে ঠিক করুন — লেখা যত সঠিক, কণ্ঠ তত ভালো
- শান্ত ঘরে, পরিষ্কার উচ্চারণে রেকর্ড করুন

## 🧠 কীভাবে কাজ করে
পুরো সাইট **static** — কোনো সার্ভার লাগে না, তাই GitHub Pages-এ চলে।
1. লেখাকে বাক্য/অংশে ভাগ করে প্রতিটার পরের বিরতি হিসাব করে
2. প্রতিটা অংশ বেছে নেওয়া ইঞ্জিন (ফ্রি ইঞ্জিন বা ElevenLabs) দিয়ে আপনার ক্লোন কণ্ঠে বানায়
3. ইঞ্জিনের নিজের নীরবতা কেটে, ঠিক হিসাব করা বিরতি বসিয়ে জোড়া লাগায়

## 🔐 API key নিরাপত্তা
API key **কোডে বা GitHub-এ নেই**। প্রত্যেক ব্যবহারকারী সাইটের ⚙ সেটিংসে নিজের key দেয়, সেটা শুধু তার ব্রাউজারের localStorage-এ থাকে এবং সরাসরি `api.elevenlabs.io`-তে যায়।
> ⚠️ কখনো নিজের API key কোনো ফাইলে লিখে GitHub-এ push করবেন না।

## 🚀 GitHub Pages-এ Deploy
1. GitHub-এ নতুন repository খুলুন, যেমন `sakib-ai-studio` (Public)
2. এই ফোল্ডারের **সব ফাইল** repo-র root-এ আপলোড করুন (`index.html` একদম বাইরে থাকতে হবে)
   ```bash
   git init
   git add .
   git commit -m "Sakib AI Studio"
   git branch -M main
   git remote add origin https://github.com/<your-username>/sakib-ai-studio.git
   git push -u origin main
   ```
3. Repo → **Settings → Pages** → Source: **Deploy from a branch** → Branch: `main` / `/ (root)` → **Save**
4. ১–২ মিনিট পর সাইট চালু: `https://<your-username>.github.io/sakib-ai-studio/`

মাইক্রোফোন রেকর্ড শুধু HTTPS-এ কাজ করে — GitHub Pages নিজেই HTTPS দেয়।

## 💻 লোকালি চালাতে
```bash
python -m http.server 8000
```
তারপর http://localhost:8000 খুলুন। (সরাসরি `index.html` ডাবল-ক্লিক করে খুললে মাইক কাজ নাও করতে পারে।)

## 📁 Files
```
index.html        UI
style.css         ডিজাইন
app.js            pause engine, ElevenLabs/ফ্রি ইঞ্জিন client, audio stitching, history (IndexedDB)
normalize.js      বাংলা সংখ্যা/চিহ্ন/সংক্ষেপ → শব্দ
vendor/lame.min.js  MP3 encoder (lamejs, LGPL)
free-engine/
  server.py                          ফ্রি ইঞ্জিন সার্ভার (IndicF5 + Whisper, FastAPI)
  modal_app.py + MODAL-SETUP.md      Modal-এ স্থায়ী লিংকে deploy
  Sakib_AI_Studio_Free_Engine.ipynb  Google Colab notebook
  start-free-engine.bat / .sh        নিজের PC-তে চালানোর স্ক্রিপ্ট
.nojekyll         GitHub Pages-কে বলে ফাইল যেমন আছে তেমন দেখাতে
```

## 🔑 ElevenLabs
- [elevenlabs.io](https://elevenlabs.io) → Profile → API Keys
- Instant voice clone করতে সাধারণত paid plan লাগে
- বাংলা সাপোর্ট করে এমন মডেল: `eleven_v4` (ডিফল্ট), `eleven_v4_turbo`, `eleven_v3`

## ⚖️ দায়িত্বশীল ব্যবহার
শুধু নিজের কণ্ঠ, বা যার অনুমতি আছে তার কণ্ঠ ক্লোন করুন। সাইটে consent checkbox ছাড়া ক্লোন হয় না।

---
Made with ❤️ by **MD Sakib Al Hasan** · CSE, NUBTK
