@echo off
cd /d "%~dp0"
echo ============================================================
echo  Mapao de Konoha - Fase 1: mapa geral (4x4) a partir da planta
echo ============================================================
echo Planta: imagens\Konoha\Planta.jpg
echo A IA do chat e o gerador nao cabem juntos na placa de video:
echo vou tirar o modelo do chat da memoria (ollama stop qwen3:8b).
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

:menu
echo.
echo  1 - Gerar o mapa geral (so os pedacos que faltam) e montar
echo  2 - Refazer UM pedaco (outra tentativa) e montar
echo  3 - So montar de novo
echo  4 - GERAR: mapa detalhado 16x16 e 32x32 (1 km) - umas 6 horas, continua de onde parou
echo  5 - Refazer UM pedaco do mapa detalhado (olhe o numero na Konoha-nivelN-grade.jpg)
echo  6 - TESTE DE QUALIDADE: 2 pedacos de 4 jeitos, voce escolhe o melhor (uns 15-25 min)
echo  7 - ESCOLHER a versao de um lugar importante (estadio, rostos Hokage, clas...)
echo  8 - Sair
set "OPCAO="
set /p OPCAO=Escolha: 
if "%OPCAO%"=="1" (
  "%PY%" Konoha.py geral
  goto menu
)
if "%OPCAO%"=="4" (
  "%PY%" KonohaDetalhe.py noite
  goto menu
)
if "%OPCAO%"=="5" goto refazerdetalhe
if "%OPCAO%"=="7" (
  "%PY%" KonohaDetalhe.py escolher
  goto menu
)
if "%OPCAO%"=="6" (
  "%PY%" KonohaDetalhe.py teste
  goto menu
)
if "%OPCAO%"=="2" goto refazer
if "%OPCAO%"=="3" (
  "%PY%" Konoha.py montar
  goto menu
)
goto fim

:refazer
echo Pedaco = coluna,linha contando do 0 (ex.: 0,0 e o canto de cima a esquerda; 3,3 o de baixo a direita)
set "PEDACO="
set /p PEDACO=Pedaco: 
if "%PEDACO%"=="" goto menu
"%PY%" Konoha.py geral --refazer %PEDACO%
goto menu

:refazerdetalhe
echo Nivel = 16 ou 32. Pedaco = coluna,linha como aparece na Konoha-nivelN-grade.jpg (ex.: 12,7)
echo Da para varios de uma vez, separados por espaco (ex.: 7,9 8,9 8,10) ou um bloco (ex.: 13-17,18-22)
set "NIVEL="
set /p NIVEL=Nivel: 
if "%NIVEL%"=="" goto menu
set "PEDACO="
set /p PEDACO=Pedaco: 
if "%PEDACO%"=="" goto menu
"%PY%" KonohaDetalhe.py refazer %NIVEL% %PEDACO%
goto menu

:fim
echo.
echo Resultado: imagens\Konoha\Konoha-geral.png (e a previa Konoha-geral-previa.jpg)
echo Detalhe: imagens\Konoha\nivel16v3, nivel32v3, previas Konoha-nivelN-previa.jpg / -grade.jpg, site em site32
echo Teste de qualidade: imagens\Konoha\teste-qualidade (Comparar_*.jpg)
echo O que aconteceu fica anotado em imagens\Konoha\registro.txt
echo Para voltar a usar a IA do chat: feche o ComfyUI e abra o INICIAR.bat.
pause
