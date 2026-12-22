@echo off
rem One click: gets what is missing, starts the backend and the frontend, opens the app.
rem The work is done in scripts\app.js.
title CineAI Studio
cd /d "%~dp0"
if not exist "scripts\app.js" goto unzip

where node >nul 2>&1
if errorlevel 1 set "PATH=%PATH%;%ProgramFiles%\nodejs"
where node >nul 2>&1
if errorlevel 1 goto install

node "scripts\app.js" start
if errorlevel 1 pause
exit /b

:install
echo.
echo   This computer is not set up yet. Starting the installer...
call "%~dp0install.bat"
exit /b

:unzip
echo.
echo   Some files are missing. If you downloaded a ZIP: right-click it, choose "Extract All",
echo   then open the extracted folder and start from there.
echo.
pause
exit /b 1
