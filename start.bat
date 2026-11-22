@echo off
title CineAI Studio
cd /d "%~dp0"

echo.
echo  === CineAI Studio ===
echo.

rem 1. An old copy still running (or one that crashed and left its lock) blocks the new start:
rem    the new frontend can't take port 3001 and the browser keeps reaching the stale one (404 on every page).
echo Stopping anything still running on ports 3000 (backend) and 3001 (frontend)...
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /r /c:":3000 .*LISTENING" /c:":3001 .*LISTENING"') do (
  taskkill /F /T /PID %%p >nul 2>&1
)
if exist "frontend\.next\dev\lock" del /f /q "frontend\.next\dev\lock" >nul 2>&1

rem 2. First run (or after a fresh download): install what's missing.
if not exist "node_modules\concurrently" (
  echo Installing the starter...
  call npm install
)
if not exist "frontend\node_modules\next" (
  echo Installing the frontend - this takes a few minutes the first time...
  call npm install --prefix frontend
)
if not exist "backend\node_modules\@nestjs\core" (
  echo Installing the backend - this takes a few minutes the first time...
  call npm install --prefix backend
)

rem 3. Open the app in the browser once it has had time to start.
start "" cmd /c "timeout /t 30 /nobreak >nul & start "" http://localhost:3001"

echo.
echo Starting the backend (http://localhost:3000) and the frontend (http://localhost:3001)...
echo The browser opens by itself in about 30 seconds. Keep this window open while you use the app;
echo close it (or press Ctrl+C) to stop both.
echo.
call npm run dev
pause
