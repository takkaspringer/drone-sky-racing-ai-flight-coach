@echo off
chcp 65001 > nul
cd /d "%~dp0"
where node > nul 2> nul
if errorlevel 1 (
  echo [エラー] Node.js が見つかりません。
  pause
  exit /b 1
)
start "" cmd /c "timeout /t 2 > nul & start http://localhost:5180/"
node serve-local.mjs 5180
pause
