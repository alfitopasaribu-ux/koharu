@echo off
setlocal
cd /d "%~dp0"
title Koharu - Studio
where node >nul 2>nul
if errorlevel 1 goto :node
node -e "const [major,minor]=process.versions.node.split('.').map(Number);process.exit(major>24||(major===24&&minor>=17)?0:1)"
if errorlevel 1 goto :node
if not exist "node_modules\@neondatabase\serverless" call npm ci --ignore-scripts --no-audit --no-fund
if errorlevel 1 goto :err
call node scripts/setup.js --web
if errorlevel 1 goto :err
call npm start
if errorlevel 1 goto :err
exit /b 0
:node
echo Pasang Node.js versi 24.17.0 atau lebih baru dari https://nodejs.org/
pause
exit /b 1
:err
echo Periksa koneksi. Pastikan Node.js tersedia dan port 3100 kosong.
pause
exit /b 1
