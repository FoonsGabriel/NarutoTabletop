@echo off
cd /d "%~dp0"
echo ============================================================
echo  Mapao de Konoha - LUGARES ESPECIAIS (desenhados sozinhos) e COSTURA das emendas
echo ============================================================
where ollama >nul 2>nul && ollama stop qwen3:8b >nul 2>nul
powershell -NoProfile -Command "try { Invoke-WebRequest http://127.0.0.1:8188/system_stats -UseBasicParsing -TimeoutSec 2 | Out-Null; exit 0 } catch { exit 1 }"
if errorlevel 1 (
  echo Abrindo o ComfyUI numa janela separada...
  start "ComfyUI" /D "..\ComfyUI\ComfyUI_windows_portable" cmd /c run_nvidia_gpu.bat
)
set PY=..\ComfyUI\ComfyUI_windows_portable\python_embeded\python.exe
if not exist "%PY%" (
  echo Nao achei o Python do ComfyUI em %PY%
  pause
  exit /b 1
)
"%PY%" KonohaDetalhe.py lugar
echo.
echo Tudo fica em imagens\Konoha\lugares
pause
