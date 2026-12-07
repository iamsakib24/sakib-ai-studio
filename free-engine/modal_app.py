"""
Sakib AI Studio — Free Engine on Modal (sthayi link, Colab lage na)
=================================================================
Ekbar deploy korle ekta link paben jeta kokhono bodlay na:
    https://<apnar-workspace>--sakib-ai-studio-web.modal.run

Deploy (free-engine folder theke):
    modal deploy modal_app.py

Khoroch: Modal Starter plan e proti mashe $30 free credit (card lage).
T4 GPU ~ $0.59/ghonta -> mashe ~50 ghonta. Kaj na thakle 5 minute por
server nijei bondho hoy (tokhon kono khoroch nei), dorkar hole nijei jage.
"""
from pathlib import Path

import modal

HERE = Path(__file__).resolve().parent

# ---- ichhe moto bodlan, tarpor abar `modal deploy modal_app.py` ----
MODEL = "ai4bharat/IndicF5"   # ba "actorcritic/IndicF5_Bangladeshi" / "dheeyantra/dhee-indic-f5" (non-commercial)
GPU = "T4"                    # sosta. druto chaile "L4" (beshi khoroch)
IDLE_MINUTES = 5              # koto minute kaj na thakle server ghumabe

image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("git", "ffmpeg", "libsndfile1")
    .pip_install("torch==2.4.1", "torchaudio==2.4.1")
    .pip_install(
        "git+https://github.com/ai4bharat/IndicF5.git",
        "transformers<4.50", "accelerate", "numpy<2",
        "fastapi[standard]", "python-multipart", "noisereduce", "soundfile",
    )
    .env({
        "HF_HOME": "/data/hf",           # model ekbar download hoye volume e thakbe
        "DATA_DIR": "/data/sas",         # clone kora voice permanent save
        "INDICF5_MODEL": MODEL,
        "USE_TF": "0", "TRANSFORMERS_NO_TF": "1",
        "TORCHDYNAMO_DISABLE": "1",      # torch.compile bondho -> druto jage
        "PRELOAD": "0",
    })
    .add_local_file(HERE / "server.py", "/root/server.py")
)

vol = modal.Volume.from_name("sakib-ai-studio-data", create_if_missing=True)
secret = modal.Secret.from_name("sakib-ai-studio", required_keys=["HF_TOKEN", "ACCESS_KEY"])

app = modal.App("sakib-ai-studio", image=image)


@app.function(
    gpu=GPU,
    volumes={"/data": vol},
    secrets=[secret],
    scaledown_window=IDLE_MINUTES * 60,
    timeout=15 * 60,
    max_containers=1,        # ekta-i GPU — khoroch niyontrone, voice sob ek jaygay
)
@modal.concurrent(max_inputs=8)
@modal.asgi_app()
def web():
    import sys
    import threading

    sys.path.insert(0, "/root")
    import server

    # voice save/edit/delete er por volume e pakka kore rakhi
    @server.app.middleware("http")
    async def persist_voices(request, call_next):
        resp = await call_next(request)
        if request.url.path.startswith("/api/voices") and request.method in ("POST", "PATCH", "DELETE"):
            try:
                await vol.commit.aio()
            except Exception as e:  # noqa: BLE001
                print("[modal] volume commit failed:", e)
        return resp

    def warmup():
        server.MODELS.preload()          # model load (prothom bar download)
        try:
            vol.commit()                 # download kora model cache save
        except Exception as e:  # noqa: BLE001
            print("[modal] cache commit failed:", e)

    threading.Thread(target=warmup, daemon=True).start()
    return server.app
