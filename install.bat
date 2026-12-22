@echo off
rem First time on a computer: Node.js, all packages, settings file, database, your TMDB key.
rem Safe to run again: it only adds what is missing. The work is done in scripts\app.js.
title CineAI Studio - install
cd /d "%~dp0"
if not exist "scripts\app.js" goto unzip

where node >nul 2>&1
if errorlevel 1 set "PATH=%PATH%;%ProgramFiles%\nodejs"
where node >nul 2>&1
if not errorlevel 1 goto runtime

echo.
echo   The app needs Node.js (free, from nodejs.org), and it is not on this computer.
choice /c YN /m "  Install it now"
if errorlevel 2 goto manual
where winget >nul 2>&1
if errorlevel 1 goto manual
winget install -e --id OpenJS.NodeJS.LTS
where node >nul 2>&1
if errorlevel 1 goto manual

:runtime
rem Needed by the face finder and the background remover; most computers have it already.
if exist "%SystemRoot%\System32\vcruntime140_1.dll" goto setup
where winget >nul 2>&1
if errorlevel 1 goto setup
echo.
echo   The Library's face finder needs "Microsoft Visual C++ Runtime" (free, from Microsoft).
choice /c YN /m "  Install it now"
if errorlevel 2 goto setup
winget install -e --id Microsoft.VCRedist.2015+.x64

:setup
node "scripts\app.js" install
pause
exit /b

:manual
echo.
echo   Install Node.js yourself: open https://nodejs.org, download the LTS version and run it.
echo   Then double-click install.bat again.
echo.
pause
exit /b 1

:unzip
echo.
echo   Some files are missing. If you downloaded a ZIP: right-click it, choose "Extract All",
echo   then open the extracted folder and start from there.
echo.
pause
exit /b 1
