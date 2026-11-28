@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================================
echo  Teste do FLUX Kontext no estadio de Konoha
echo  (1a vez: baixa ~12 GB de modelos)
echo ============================================================
set PY=..\ComfyUI\ComfyUI_windows_portable\python_embeded\python.exe
if not exist "%PY%" (
  echo Nao achei o Python do ComfyUI em %PY%
  pause
  exit /b 1
)
where ollama >nul 2>nul && ollama stop qwen3:8b >nul 2>nul
"%PY%" Kontext.py --preparar
if errorlevel 1 (
  pause
  exit /b 1
)
powershell -NoProfile -Command "try { Invoke-WebRequest http://127.0.0.1:8188/system_stats -UseBasicParsing -TimeoutSec 2 | Out-Null; exit 0 } catch { exit 1 }"
if errorlevel 1 (
  echo Abrindo o ComfyUI numa janela separada...
  start "ComfyUI" /D "..\ComfyUI\ComfyUI_windows_portable" cmd /c run_nvidia_gpu.bat
)
"%PY%" Kontext.py
echo.
echo Resultados em imagens\Konoha\lugares\arena\kontext
pause
