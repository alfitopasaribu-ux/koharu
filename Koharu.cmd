@echo off
setlocal
cd /d "%~dp0"
title Koharu - Discord
where node >nul 2>nul
if errorlevel 1 goto :node
node -e "const [major,minor]=process.versions.node.split('.').map(Number);process.exit(major>24||(major===24&&minor>=17)?0:1)"
if errorlevel 1 goto :node
if not exist "node_modules\@neondatabase\serverless" call npm ci --ignore-scripts --no-audit --no-fund
if errorlevel 1 goto :err
if not exist "bot\node_modules\@echogarden\espeak-ng-emscripten" call npm ci --prefix bot --ignore-scripts --no-audit --no-fund
if errorlevel 1 goto :err
node --env-file-if-exists=.env -e "process.exit(process.env.DISCORD_TOKEN && process.env.DISCORD_GUILD_ID && process.env.DISCORD_OWNER_ID ? 0 : 1)"
if errorlevel 1 call npm run setup
if errorlevel 1 goto :err
echo Suara otomatis Indonesia dan Jepang. Buka VOICEVOX untuk suara Jepang yang lebih ekspresif.
call npm run bot
if errorlevel 1 goto :err
exit /b 0
:node
echo Pasang Node.js versi 24.17.0 atau lebih baru dari https://nodejs.org/
pause
exit /b 1
:err
echo Periksa koneksi. Jalankan npm run setup untuk mengganti token dan npm run check untuk diagnosis.
pause
exit /b 1
