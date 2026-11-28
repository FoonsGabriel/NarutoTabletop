@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================================
echo  LIMPEZA: move o que nao usamos mais para a pasta _PARA_APAGAR
echo  (nada e apagado; depois de conferir, apague a _PARA_APAGAR)
echo ============================================================
echo Feche o ComfyUI e o KONOHA/LUGARES antes de continuar.
pause
set D=..\_PARA_APAGAR
mkdir "%D%" 2>nul
mkdir "%D%\Konoha" 2>nul
mkdir "%D%\Vilas" 2>nul
mkdir "%D%\ComfyUI-entradas" 2>nul
mkdir "%D%\ComfyUI-saidas" 2>nul

echo.
echo [1/4] Konoha: versoes antigas, testes e previas do nivel 16
for %%P in (antigos-v2 teste-qualidade) do if exist "Konoha\%%P" move "Konoha\%%P" "%D%\Konoha\" >nul
for %%F in (Konoha-nivel16-grade.jpg Konoha-nivel16-previa.jpg Konoha-geral-previa.jpg) do if exist "Konoha\%%F" move "Konoha\%%F" "%D%\Konoha\" >nul

echo [2/4] Vilas: tentativas que nao deram certo
if exist "Vilas\konoha" move "Vilas\konoha" "%D%\Vilas\konoha-colagem" >nul
if exist "Vilas\Konoha_quarteiroes" move "Vilas\Konoha_quarteiroes" "%D%\Vilas\" >nul
if exist "Vilas\Previa_Konoha_quarteiroes.jpg" move "Vilas\Previa_Konoha_quarteiroes.jpg" "%D%\Vilas\" >nul
if exist "Vilas\grade\originais" move "Vilas\grade\originais" "%D%\Vilas\grade-originais" >nul

echo [3/4] Programas que nao usamos mais (o codigo continua no Git)
for %%F in (ESTADIO.bat VILA.bat Vila.py) do if exist "%%F" move "%%F" "%D%\" >nul
if exist "__pycache__" rmdir /s /q "__pycache__"

echo [4/4] ComfyUI: imagens de entrada e saida das geracoes (uns 2 GB ou mais)
set C=..\ComfyUI\ComfyUI_windows_portable\ComfyUI
if exist "%C%\input" move "%C%\input\*.png" "%D%\ComfyUI-entradas\" >nul 2>nul
if exist "%C%\output\SessaoZero" move "%C%\output\SessaoZero" "%D%\ComfyUI-saidas\" >nul

echo.
echo Pronto. Tudo foi para a pasta _PARA_APAGAR (na pasta do projeto).
echo Confira se o VTT e os mapas continuam funcionando; depois apague a _PARA_APAGAR inteira.
pause
