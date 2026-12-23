@echo off
cd /d "%~dp0"
curl -s -o nul -m 2 http://localhost:5178/
if not errorlevel 1 (
  start "" http://localhost:5178/
  exit /b
)
if not exist node_modules call npm install
call npx vite --open --port 5178 --strictPort
pause
