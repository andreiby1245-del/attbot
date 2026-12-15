#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "[!] Node.js 20.9+ não encontrado. Instale em: https://nodejs.org/pt/download"
  exit 1
fi
echo "[OK] Node.js $(node -v)"

NEED_INSTALL=0
if [ ! -d "node_modules" ]; then
  NEED_INSTALL=1
elif ! node -e "const fs=require('fs');const p=JSON.parse(fs.readFileSync('package.json','utf8'));let m='';try{m=fs.readFileSync('node_modules/.bmax-deps','utf8')}catch{};process.exit(m===JSON.stringify(p.dependencies||{})?0:1)" >/dev/null 2>&1; then
  NEED_INSTALL=1
fi

if [ "$NEED_INSTALL" = "1" ]; then
  echo "[1/3] Instalando/atualizando bibliotecas (baileys 7.2.2+, sharp 0.35.6+, qrcode)..."
  npm install --no-audit --no-fund
  node -e "const fs=require('fs');const p=JSON.parse(fs.readFileSync('package.json','utf8'));fs.writeFileSync('node_modules/.bmax-deps',JSON.stringify(p.dependencies||{}))" >/dev/null 2>&1 || true
fi

echo "[2/3] Verificando ferramentas de mídia..."
if command -v ffmpeg >/dev/null 2>&1; then echo "[OK] FFmpeg encontrado."; else echo "[i] FFmpeg não encontrado (recomendado para !fs e !a)."; fi
if command -v yt-dlp >/dev/null 2>&1; then echo "[OK] yt-dlp encontrado."; else echo "[i] yt-dlp não encontrado. Para !b: pip install -U yt-dlp ou brew install yt-dlp"; fi

echo "[3/3] Iniciando Bmax 2.0 v2.9.0 em http://127.0.0.1:3001 ..."
if command -v xdg-open >/dev/null 2>&1; then (sleep 2 && xdg-open http://127.0.0.1:3001 >/dev/null 2>&1 || true) &
elif command -v open >/dev/null 2>&1; then (sleep 2 && open http://127.0.0.1:3001 >/dev/null 2>&1 || true) &
elif command -v cmd.exe >/dev/null 2>&1; then (sleep 2 && cmd.exe /c start http://127.0.0.1:3001 >/dev/null 2>&1 || true) &
fi
node --env-file-if-exists=.env main.mjs
