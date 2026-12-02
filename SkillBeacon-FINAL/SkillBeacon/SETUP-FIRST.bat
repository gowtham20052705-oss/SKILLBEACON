@echo off
setlocal
cd /d "%~dp0"
title SkillBeacon First-Time Setup

echo ======================================================
echo SkillBeacon - first-time setup (Windows)
echo ======================================================
where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js is not installed or is not on PATH.
  echo Install Node.js 22.12 or newer from https://nodejs.org/ then reopen VS Code.
  pause
  exit /b 1
)
for /f "usebackq delims=" %%V in (`node -p "process.versions.node"`) do set NODE_VERSION=%%V
echo Node.js version detected: %NODE_VERSION%
node -e "const p=process.versions.node.split('.').map(Number);process.exit((p[0]>22||(p[0]===22&&p[1]>=12)||(p[0]===20&&p[1]>=19))?0:1)"
if errorlevel 1 (
  echo ERROR: This project requires Node.js 22.12 or newer, or Node.js 20.19 or newer.
  echo Install the current Node.js LTS release from https://nodejs.org/ and restart this window.
  pause
  exit /b 1
)

echo.
echo [1/2] Installing backend packages...
cd /d "%~dp0skillbeacon-server"
call npm.cmd install
if errorlevel 1 goto install_failed
call npm.cmd run check
if errorlevel 1 goto install_failed

echo.
echo [2/2] Installing frontend packages...
cd /d "%~dp0skillbeacon-app"
call npm.cmd install
if errorlevel 1 goto install_failed
call npm.cmd run build
if errorlevel 1 goto install_failed

cd /d "%~dp0"
if not exist "skillbeacon-server\.env" (
  copy "skillbeacon-server\.env.example" "skillbeacon-server\.env" >nul
  echo.
  echo Created skillbeacon-server\.env from the example.
)
echo.
echo ======================================================
echo Dependencies installed and frontend build passed.
echo Next: configure Supabase in skillbeacon-server\.env,
echo then run supabase-setup.sql in your Supabase SQL Editor.
echo ======================================================
notepad "%~dp0skillbeacon-server\.env"
pause
exit /b 0

:install_failed
echo.
echo ERROR: Setup or build failed. Read the first red error above.
echo Check internet connectivity, then run SETUP-FIRST.bat again.
pause
exit /b 1
