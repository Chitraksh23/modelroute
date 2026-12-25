@echo off
cd /d "%~dp0"
if not exist node_modules\@huggingface\transformers (
  call npm.cmd ci --ignore-scripts || goto fail
)
if not exist .venv\Scripts\python.exe (
  py -3.12 -m venv .venv || goto fail
)
.venv\Scripts\python.exe -m pip install -q -r requirements.txt || goto fail
.venv\Scripts\python.exe -m uvicorn gateway.app:app --host 127.0.0.1 --port 8765
exit /b
:fail
echo Install Python 3.12 with the Python launcher and Node.js 24, then retry.
pause
