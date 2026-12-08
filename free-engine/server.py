"""
Sakib AI Studio — Free Engine (unlimited)
=========================================
Open-source IndicF5 (AI4Bharat, MIT) diye Bangla voice clone + TTS.
Kono character limit nei — jotokhon server cholche, joto icche audio banan.

Run (PC):    python server.py            -> http://localhost:8000
Run (Colab): notebook ta use korun (free GPU + public link)

Env:
  ACCESS_KEY     (optional) set korle shudhu ei key dile kaj korbe
  HF_TOKEN       Hugging Face token (model download er jonno; ba `huggingface-cli login`)
  PORT           default 8000
  WHISPER_MODEL  default openai/whisper-large-v3-turbo
"""
from __future__ import annotations

import io
import json
import os
import re
import threading
import time
import uuid
import wave
from difflib import SequenceMatcher
from pathlib import Path

os.environ.setdefault("USE_TF", "0")             # TensorFlow load korar dorkar nei
os.environ.setdefault("TRANSFORMERS_NO_TF", "1")
if os.name == "nt":  # Windows e torch.compile (triton) thake na — bondho rakhi
    os.environ.setdefault("TORCHDYNAMO_DISABLE", "1")

import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response

HERE = Path(__file__).resolve().parent
SITE = HERE.parent                      # website files (index.html) ek dhap upore
DATA = Path(os.getenv("DATA_DIR", HERE / "data"))
VDIR = DATA / "voices"
VDIR.mkdir(parents=True, exist_ok=True)

SR = 24000
MAX_REF_SEC = 12.0     # auto transcript hole 12s e kati
MAX_REF_SEC_TEXT = 14.5  # user lekha dile (script) 15s er niche purota rakhi — IndicF5 15s er beshi hole nije kete fele
MIN_REF_SEC = 4.0
ACCESS_KEY = os.getenv("ACCESS_KEY", "").strip()
MODEL_REPO = os.getenv("INDICF5_MODEL", "ai4bharat/IndicF5")
WHISPER_REPO = os.getenv("WHISPER_MODEL", "openai/whisper-large-v3-turbo")


# =====================================================================
# audio helpers
# =====================================================================
def read_wav_bytes(raw: bytes) -> np.ndarray:
    with wave.open(io.BytesIO(raw), "rb") as w:
        sr, ch, sw, n = w.getframerate(), w.getnchannels(), w.getsampwidth(), w.getnframes()
        pcm = w.readframes(n)
    if sw != 2:
        raise ValueError("16-bit WAV lagbe")
    a = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768.0
    if ch > 1:
        a = a.reshape(-1, ch).mean(axis=1)
    if sr != SR:  # simple linear resample
        t_old = np.linspace(0, 1, a.size, endpoint=False)
        t_new = np.linspace(0, 1, int(a.size * SR / sr), endpoint=False)
        a = np.interp(t_new, t_old, a).astype(np.float32)
    return a


def write_wav(path: Path, a: np.ndarray):
    pcm = (np.clip(a, -1, 1) * 32767).astype("<i2").tobytes()
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm)


def frame_db(a: np.ndarray, hop: int) -> np.ndarray:
    n = a.size // hop
    if n == 0:
        return np.array([-100.0])
    f = a[: n * hop].reshape(n, hop)
    return 20 * np.log10(np.sqrt((f ** 2).mean(axis=1)) + 1e-9)


def clean_reference(a: np.ndarray) -> np.ndarray:
    """Recording er fan/AC/ghorer noise kete fela — noise thakle clone eo noise chole ashe."""
    if os.getenv("DENOISE_REF", "1") != "1":
        return a
    try:
        import noisereduce as nr
        b = nr.reduce_noise(y=a, sr=SR, stationary=True, prop_decrease=0.75, n_fft=1024)
        return np.asarray(b, dtype=np.float32)
    except Exception as e:  # noqa: BLE001
        print("[free-engine] denoise skipped:", e)
        return a


def pick_reference(a: np.ndarray, max_sec: float = MAX_REF_SEC) -> np.ndarray:
    """30s recording theke <=12s er ekta porishkar ongsho, jeta kothar majhkhane na kete nirobotay shesh hoy.
    Deterministic — same input e same output (voice abar register korleo transcript mile)."""
    hop = int(SR * 0.02)
    db = frame_db(a, hop)
    loud = np.where(db > -40)[0]
    if loud.size == 0:
        raise ValueError("Recording e kono awaj pawa jayni")
    start = max(0, loud[0] * hop - int(0.1 * SR))
    a = a[start:]
    db = frame_db(a, hop)
    if a.size <= max_sec * SR:
        out = a
    else:
        quiet = db < -38
        best = None
        lo, hi = int(5.0 * SR / hop), int(max_sec * SR / hop)
        run = 0
        for i in range(min(hi, quiet.size)):
            run = run + 1 if quiet[i] else 0
            if run >= 8 and i >= lo:          # >=160ms nirobota
                best = i - run // 2
        if best is None:
            run = 0
            for i in range(min(hi, quiet.size)):
                run = run + 1 if quiet[i] else 0
                if run >= 4 and i >= lo:      # >=80ms
                    best = i - run // 2
        cut = best * hop if best is not None else int(max_sec * SR)
        out = a[:cut]
    # shesher nirobota chhoto kora + fade
    db2 = frame_db(out, hop)
    loud2 = np.where(db2 > -40)[0]
    if loud2.size:
        out = out[: min(out.size, (loud2[-1] + 1) * hop + int(0.15 * SR))]
    n = min(out.size // 2, int(0.02 * SR))
    if n:
        out = out.copy(); out[-n:] *= np.linspace(1, 0, n, dtype=np.float32)
    peak = float(np.abs(out).max()) or 1.0
    return (out * min(4.0, 0.9 / peak)).astype(np.float32)


_KEEP = re.compile("[\u0980-\u09FFA-Za-z0-9]")  # bangla okkhor + shonkhya (dari / chinho bad)


def _norm(s: str) -> str:
    return "".join(_KEEP.findall(s or ""))


def similarity(target: str, heard: str) -> float:
    a, b = _norm(target), _norm(heard)
    if not a:
        return 1.0
    return SequenceMatcher(None, a, b).ratio()


# =====================================================================
# models (lazy load, background e preload)
# =====================================================================
class Models:
    def __init__(self):
        self.tts = None
        self.asr = None
        self.lock = threading.Lock()
        self.status = "loading"
        self.error = ""
        self.device = "cpu"

    def load_tts(self):
        if self.tts is not None:
            return self.tts
        with self.lock:
            if self.tts is None:
                import torch
                from transformers import AutoModel
                self.device = "cuda" if torch.cuda.is_available() else "cpu"
                tok = os.getenv("HF_TOKEN") or None
                m = AutoModel.from_pretrained(MODEL_REPO, trust_remote_code=True, token=tok)
                self.tts = m.to(self.device)
        return self.tts

    def load_asr(self):
        if self.asr is not None:
            return self.asr
        import torch
        from transformers import pipeline
        dev = 0 if torch.cuda.is_available() else -1
        dtype = torch.float16 if torch.cuda.is_available() else torch.float32
        self.asr = pipeline("automatic-speech-recognition", model=WHISPER_REPO, device=dev, torch_dtype=dtype)
        return self.asr

    def preload(self):
        try:
            self.load_tts()
            try:  # Whisper o age theke load — prothom clone e timeout hobe na
                self.load_asr()
            except Exception as e:  # noqa: BLE001
                print("[free-engine] whisper preload failed:", e)
            self.status = "ready"
        except Exception as e:  # noqa: BLE001
            self.status = "error"
            self.error = str(e)[:500]
            print("[free-engine] model load failed:", e)

    def transcribe(self, a: np.ndarray) -> str:
        asr = self.load_asr()
        out = asr({"raw": a, "sampling_rate": SR}, generate_kwargs={"language": "bengali", "task": "transcribe"})
        return re.sub(r"\s+", " ", out.get("text", "")).strip()

    def synth(self, text: str, ref_path: str, ref_text: str, speed: float = 1.0) -> np.ndarray:
        m = self.load_tts()
        with self.lock:
            try:
                m.config.speed = float(speed)
            except Exception:  # noqa: BLE001
                pass
            audio = m(text, ref_audio_path=ref_path, ref_text=ref_text)
        a = np.asarray(audio)
        if a.dtype == np.int16:
            a = a.astype(np.float32) / 32768.0
        a = a.astype(np.float32).reshape(-1)
        return a


MODELS = Models()

# =====================================================================
# voices store (json per voice)
# =====================================================================
def vpath(vid: str, ext: str) -> Path:
    if not re.fullmatch(r"[A-Za-z0-9_-]{4,64}", vid):
        raise HTTPException(400, "bad voice id")
    return VDIR / f"{vid}.{ext}"


def load_voice(vid: str) -> dict | None:
    p = vpath(vid, "json")
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None


def save_voice(v: dict):
    vpath(v["id"], "json").write_text(json.dumps(v, ensure_ascii=False), encoding="utf-8")


# 🎭 abeg er nomuna: IndicF5 reference recording er bhab-i nokol kore,
# tai dukkho/bhoy/rag er alada recording thakle golpe sei bhab ashe
MOODS = ("happy", "sad", "fear", "angry", "surprise", "whisper", "calm")


def mpath(vid: str, mood: str) -> Path:
    if mood not in MOODS:
        raise HTTPException(400, "bad mood")
    return vpath(f"{vid}__{mood}", "wav")


def prepare_reference(raw: bytes, ref_text: str) -> tuple[np.ndarray, str, bool]:
    """upload kora audio -> porishkar reference clip + tar lekha (na dile Whisper shune likhe)"""
    if len(raw) > 20 * 1024 * 1024:
        raise HTTPException(400, "File onek boro")
    text = (ref_text or "").strip()
    try:
        a = clean_reference(read_wav_bytes(raw))
        ref = pick_reference(a, MAX_REF_SEC_TEXT if text else MAX_REF_SEC)
        if text and ref.size < a.size * 0.97 and frame_db(a[ref.size:], int(SR * 0.02)).max() > -35:
            # recording onek lomba chilo, kete fellam -> lekha ar mile na, tai auto transcript
            text = ""
            ref = pick_reference(a, MAX_REF_SEC)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(400, f"Audio porte parlam na: {e}")
    if ref.size < MIN_REF_SEC * SR:
        raise HTTPException(400, "Kompokkhe 5 second porishkar kotha lagbe")
    auto = False
    if not text:
        try:
            text = MODELS.transcribe(ref)
            auto = True
        except Exception as e:  # noqa: BLE001
            raise HTTPException(500, f"Auto transcript hoyni ({e}). Recording e ja bolechen seta likhe din.")
    return ref, text, auto


# =====================================================================
# app
# =====================================================================
app = FastAPI(title="Sakib AI Studio — Free Engine")
_cors = dict(allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
try:  # notun Starlette: https site theke localhost call korar onumoti
    import inspect
    if "allow_private_network" in inspect.signature(CORSMiddleware.__init__).parameters:
        _cors["allow_private_network"] = True
except Exception:  # noqa: BLE001
    pass
app.add_middleware(CORSMiddleware, **_cors)


@app.middleware("http")
async def guard(request: Request, call_next):
    # Chrome: https site theke localhost e call korte ei header lage
    if request.method == "OPTIONS":
        resp = await call_next(request)
        resp.headers["Access-Control-Allow-Private-Network"] = "true"
        return resp
    if ACCESS_KEY and request.url.path.startswith("/api/") and request.url.path != "/api/health":
        if request.headers.get("x-access-key", "") != ACCESS_KEY:
            return JSONResponse({"detail": "Access key ভুল"}, status_code=401,
                                headers={"Access-Control-Allow-Origin": "*"})
    resp = await call_next(request)
    resp.headers["Access-Control-Allow-Private-Network"] = "true"
    return resp


@app.get("/api/health")
def health():
    return {
        "ok": True, "engine": "indicf5", "model": MODEL_REPO, "status": MODELS.status, "error": MODELS.error,
        "device": MODELS.device, "auth": bool(ACCESS_KEY), "unlimited": True,
    }


@app.post("/api/voices")
async def add_voice(
    file: UploadFile = File(...),
    name: str = Form("My Voice"),
    id: str = Form(""),
    ref_text: str = Form(""),
):
    raw = await file.read()
    vid = id.strip() or uuid.uuid4().hex[:16]
    vpath(vid, "json")  # id thik ache kina
    ref, text, auto = prepare_reference(raw, ref_text)
    write_wav(vpath(vid, "wav"), ref)
    old = load_voice(vid) or {}
    meta = {"id": vid, "name": name.strip() or "My Voice", "ref_text": text, "auto": auto,
            "clip_sec": round(ref.size / SR, 2), "created": int(time.time()),
            "moods": old.get("moods", {})}  # abar register korle abeg er nomuna thake
    save_voice(meta)
    return meta


@app.post("/api/voices/{vid}/moods/{mood}")
async def add_mood(vid: str, mood: str, file: UploadFile = File(...), ref_text: str = Form("")):
    v = load_voice(vid)
    if not v:
        raise HTTPException(404, "voice_not_found")
    p = mpath(vid, mood)
    ref, text, auto = prepare_reference(await file.read(), ref_text)
    write_wav(p, ref)
    v.setdefault("moods", {})[mood] = {"ref_text": text, "auto": auto, "clip_sec": round(ref.size / SR, 2)}
    save_voice(v)
    return v


@app.get("/api/voices/{vid}/moods/{mood}/reference")
def mood_ref(vid: str, mood: str):
    p = mpath(vid, mood)
    if not p.exists():
        raise HTTPException(404, "mood_not_found")
    return FileResponse(p, media_type="audio/wav")


@app.delete("/api/voices/{vid}/moods/{mood}")
def delete_mood(vid: str, mood: str):
    mpath(vid, mood).unlink(missing_ok=True)
    v = load_voice(vid)
    if v and mood in v.get("moods", {}):
        del v["moods"][mood]
        save_voice(v)
    return v or {"ok": True}


@app.get("/api/voices")
def list_voices():
    return [json.loads(p.read_text(encoding="utf-8")) for p in sorted(VDIR.glob("*.json"))]


@app.get("/api/voices/{vid}")
def get_voice(vid: str):
    v = load_voice(vid)
    if not v:
        raise HTTPException(404, "voice_not_found")
    return v


@app.patch("/api/voices/{vid}")
async def patch_voice(vid: str, request: Request):
    v = load_voice(vid)
    if not v:
        raise HTTPException(404, "voice_not_found")
    body = await request.json()
    if isinstance(body.get("ref_text"), str) and body["ref_text"].strip():
        v["ref_text"] = body["ref_text"].strip(); v["auto"] = False
    if isinstance(body.get("name"), str) and body["name"].strip():
        v["name"] = body["name"].strip()
    vpath(vid, "json").write_text(json.dumps(v, ensure_ascii=False), encoding="utf-8")
    return v


@app.get("/api/voices/{vid}/reference")
def voice_ref(vid: str):
    p = vpath(vid, "wav")
    if not p.exists():
        raise HTTPException(404, "voice_not_found")
    return FileResponse(p, media_type="audio/wav")


@app.delete("/api/voices/{vid}")
def delete_voice(vid: str):
    for ext in ("wav", "json"):
        vpath(vid, ext).unlink(missing_ok=True)
    for m in MOODS:
        mpath(vid, m).unlink(missing_ok=True)
    return {"ok": True}


@app.post("/api/tts")
async def tts(request: Request):
    body = await request.json()
    text = str(body.get("text", "")).strip()
    vid = str(body.get("voice_id", ""))
    if not text:
        raise HTTPException(400, "text khali")
    if len(text) > 600:
        raise HTTPException(400, "ekbare 600 okkhorer beshi na")
    v = load_voice(vid)
    if not v or not vpath(vid, "wav").exists():
        raise HTTPException(404, "voice_not_found")
    speed = min(1.3, max(0.7, float(body.get("speed", 1.0) or 1.0)))
    verify = bool(body.get("verify", True))
    tries = 3 if verify else 1
    # 🎭 ei line er abeg er nomuna thakle sei recording diye bolbo
    mood = str(body.get("mood", "") or "")
    ref_path, ref_text, ref_sec, used_mood = str(vpath(vid, "wav")), v["ref_text"], v.get("clip_sec") or 10.0, "default"
    mm = (v.get("moods") or {}).get(mood) if mood in MOODS else None
    if mm and mpath(vid, mood).exists():
        ref_path, ref_text, ref_sec, used_mood = str(mpath(vid, mood)), mm["ref_text"], mm.get("clip_sec") or 10.0, mood
    ok_score = 0.6 if used_mood == "whisper" else 0.8   # ফিসফিস Whisper kom bujhe
    ref_chars = max(1, len(_norm(ref_text)))
    expected = ref_sec * len(_norm(text)) / ref_chars / speed   # mote moto koto second hobar kotha
    best, best_score, used = None, -1.0, 0
    for k in range(tries):
        used = k + 1
        try:
            a = MODELS.synth(text, ref_path, ref_text, speed)
        except Exception as e:  # noqa: BLE001
            if best is not None:
                break
            raise HTTPException(500, f"TTS error: {str(e)[:300]}")
        if not verify:
            best = a
            break
        try:
            heard = MODELS.transcribe(a)
            score = similarity(text, heard)
        except Exception:  # noqa: BLE001 — Whisper na thakle check chara-i
            best, best_score = a, 1.0
            break
        dur = a.size / SR
        if expected > 1.5 and dur < expected * 0.55:   # onek chhoto -> shobdo bad porche
            score *= 0.7
        if score > best_score:
            best, best_score = a, score
        if score >= ok_score:
            break
    pcm = (np.clip(best, -1, 1) * 32767).astype("<i2").tobytes()
    return Response(pcm, media_type="application/octet-stream", headers={
        "X-Sample-Rate": str(SR), "X-Score": f"{max(best_score, 0):.2f}", "X-Tries": str(used), "X-Mood": used_mood,
        "Access-Control-Expose-Headers": "X-Score, X-Tries, X-Mood"})


# website ta-o ei server theke dekhano (PC te http://localhost:8000 khullei hobe)
@app.get("/")
def index():
    p = SITE / "index.html"
    return FileResponse(p) if p.exists() else JSONResponse({"ok": True, "msg": "Sakib AI Studio Free Engine"})


@app.get("/{name:path}")
def static_files(name: str):
    p = (SITE / name).resolve()
    if SITE.resolve() in p.parents and p.is_file() and "free-engine" not in p.parts:
        return FileResponse(p)
    raise HTTPException(404)


if __name__ == "__main__":
    import uvicorn
    if os.getenv("PRELOAD", "1") == "1":
        threading.Thread(target=MODELS.preload, daemon=True).start()
    port = int(os.getenv("PORT", "8000"))
    print(f"\n  Sakib AI Studio Free Engine -> http://localhost:{port}\n")
    uvicorn.run(app, host=os.getenv("HOST", "127.0.0.1"), port=port, log_level="warning")
