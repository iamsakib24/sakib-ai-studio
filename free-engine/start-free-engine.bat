@echo off
chcp 65001 >nul
title Sakib AI Studio - Free Engine
cd /d %~dp0
echo.
echo  ===============================================
echo    Sakib AI Studio - Free Engine (Unlimited)
echo  ===============================================
echo.

where python >nul 2>nul || (echo [X] Python pawa jayni. python.org theke Python 3.11 install korun ^(Add to PATH tick diben^). & pause & exit /b)
python -c "import sys; sys.exit(0 if (3,10)<=sys.version_info[:2]<=(3,12) else 1)" || (echo [X] Python 3.10 / 3.11 / 3.12 lagbe. python.org theke 3.11 install korun. & pause & exit /b)
where git >nul 2>nul || (echo [X] Git pawa jayni. git-scm.com theke install korun. & pause & exit /b)

if not exist .venv (
  echo [1/4] Virtual environment banacchi...
  python -m venv .venv
)
call .venv\Scripts\activate

if not exist .venv\installed.ok (
  where nvidia-smi >nul 2>nul
  if errorlevel 1 (
    echo [2/4] GPU nei - CPU PyTorch install hocche. CPU te audio banate onek somoy lagbe.
    pip install torch torchaudio --index-url https://download.pytorch.org/whl/cpu || goto :fail
  ) else (
    echo [2/4] NVIDIA GPU pawa geche - CUDA PyTorch install hocche ^(~2.5 GB, ekbar-i^)...
    pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu124 || goto :fail
  )
  echo [3/4] IndicF5 o baki package install hocche...
  pip install "git+https://github.com/ai4bharat/IndicF5.git" "transformers<4.50" fastapi uvicorn python-multipart || goto :fail
  echo ok> .venv\installed.ok
)

python -c "from huggingface_hub import get_token; import sys; sys.exit(0 if get_token() else 1)" 2>nul
if errorlevel 1 (
  echo.
  echo [4/4] Hugging Face login lagbe ^(ekbar-i^):
  echo   1. https://huggingface.co/ai4bharat/IndicF5 e giye "Agree and access repository" chapun
  echo   2. https://huggingface.co/settings/tokens theke Read token banan
  echo   3. Nicher prompt e token paste korun ^(paste korle kichu dekhabe na, Enter chapun^)
  echo.
  python -c "from huggingface_hub import login; login()"
)

echo.
echo  Server chalu hocche... prothombar model download hobe ^(~1.5 GB^)
echo  Browser e kholun:  http://localhost:8000
echo  Bondho korte ei window bondho korun.
echo.
start "" http://localhost:8000
python server.py
pause
exit /b

:fail
echo.
echo [X] Install e somossa holo. Upore error ta dekhe screenshot pathan.
pause
