@echo off
chcp 65001 >nul
title Bmax 2.0 v2.9.0 - WhatsApp QR Code (PC)
cd /d "%~dp0"
echo ==========================================================
echo   Bmax 2.0 v2.9.0 - WhatsApp Web (512x512 + Tempos)
echo   Autoria: Andrey
echo ==========================================================
echo.
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [!] Node.js nao foi encontrado no seu PC.
  echo Baixe e instale o Node.js LTS (20.9+ ou 22+) em: https://nodejs.org/pt/download
  pause
  exit /b 1
)
for /f "delims=" %%v in ('node -v') do echo [OK] Node.js %%v

set NEED_INSTALL=0
if not exist "node_modules" set NEED_INSTALL=1
if exist "node_modules" (
  node -e "const fs=require('fs');const p=JSON.parse(fs.readFileSync('package.json','utf8'));let m='';try{m=fs.readFileSync('node_modules/.bmax-deps','utf8')}catch{};const k=JSON.stringify(p.dependencies||{});process.exit(m===k?0:1)" >nul 2>nul
  if %errorlevel% neq 0 set NEED_INSTALL=1
)
if "%NEED_INSTALL%"=="1" (
  echo [1/3] Instalando/atualizando pacotes do bot (Baileys 7.2.2+, sharp 0.35.6+)...
  call npm install --no-audit --no-fund
  if %errorlevel% neq 0 (
    echo [!] Falha ao instalar pacotes com npm install. Verifique sua internet.
    pause
    exit /b 1
  )
  node -e "const fs=require('fs');const p=JSON.parse(fs.readFileSync('package.json','utf8'));fs.writeFileSync('node_modules/.bmax-deps',JSON.stringify(p.dependencies||{}))" >nul 2>nul
)

echo [2/3] Verificando ferramentas de midia...
where ffmpeg >nul 2>nul
if %errorlevel% neq 0 (
  echo [i] FFmpeg nao encontrado. Para figurinhas animadas/som: winget install --id Gyan.FFmpeg.Shared --exact
) else (
  echo [OK] FFmpeg encontrado.
)
where yt-dlp >nul 2>nul
if %errorlevel% neq 0 (
  echo [i] yt-dlp nao encontrado. Para !b funcionar: winget install yt-dlp.yt-dlp
) else (
  echo [OK] yt-dlp encontrado.
)

echo [3/3] Iniciando Bmax 2.0 (rotinas de boot + painel http://127.0.0.1:3001)...
start "" cmd /c "timeout /t 2 /nobreak >nul & start http://127.0.0.1:3001"
node --env-file-if-exists=.env main.mjs
echo.
pause
