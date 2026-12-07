#!/usr/bin/env bash
# Sakib AI Studio — Free Engine (Linux/Mac)
set -e
cd "$(dirname "$0")"
[ -d .venv ] || python3 -m venv .venv
source .venv/bin/activate
if [ ! -f .venv/installed.ok ]; then
  if command -v nvidia-smi >/dev/null; then pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu124
  else pip install torch torchaudio; fi
  pip install "git+https://github.com/ai4bharat/IndicF5.git" "transformers<4.50" fastapi uvicorn python-multipart
  touch .venv/installed.ok
fi
python -c "from huggingface_hub import get_token; import sys; sys.exit(0 if get_token() else 1)" || python -c "from huggingface_hub import login; login()"
echo "Open http://localhost:8000"
python server.py
