@echo off
setlocal
cd /d "%~dp0"
title SkillBeacon

if not exist "%~dp0skillbeacon-server\.env" (
  echo Missing skillbeacon-server\.env
  echo Run SETUP-FIRST.bat and fill in the Supabase settings first.
  pause
  exit /b 1
)

findstr /b /c:"SUPABASE_URL=https://" "%~dp0skillbeacon-server\.env" >nul
if errorlevel 1 (
  echo Missing SUPABASE_URL in skillbeacon-server\.env
  notepad "%~dp0skillbeacon-server\.env"
  pause
  exit /b 1
)
findstr /c:"YOUR_PROJECT_REF" "%~dp0skillbeacon-server\.env" >nul
if not errorlevel 1 (
  echo Replace YOUR_PROJECT_REF in SUPABASE_URL before starting.
  notepad "%~dp0skillbeacon-server\.env"
  pause
  exit /b 1
)
findstr /b /c:"SUPABASE_SECRET_KEY=" "%~dp0skillbeacon-server\.env" >nul
if errorlevel 1 (
  findstr /b /c:"SUPABASE_SERVICE_ROLE_KEY=" "%~dp0skillbeacon-server\.env" >nul
  if errorlevel 1 (
    echo Missing SUPABASE_SECRET_KEY in skillbeacon-server\.env
    notepad "%~dp0skillbeacon-server\.env"
    pause
    exit /b 1
  )
)
findstr /c:"PASTE_YOUR_SUPABASE_SECRET_KEY_HERE" "%~dp0skillbeacon-server\.env" >nul
if not errorlevel 1 (
  echo Replace the Supabase key placeholder before starting.
  notepad "%~dp0skillbeacon-server\.env"
  pause
  exit /b 1
)
findstr /c:"PASTE_YOUR_64_CHARACTER_RANDOM_SECRET_HERE" "%~dp0skillbeacon-server\.env" >nul
if not errorlevel 1 (
  echo Replace the JWT_SECRET placeholder before starting.
  notepad "%~dp0skillbeacon-server\.env"
  pause
  exit /b 1
)

if not exist "%~dp0skillbeacon-server\node_modules" (
  echo Backend dependencies are not installed. Run SETUP-FIRST.bat first.
  pause
  exit /b 1
)
if not exist "%~dp0skillbeacon-app\node_modules" (
  echo Frontend dependencies are not installed. Run SETUP-FIRST.bat first.
  pause
  exit /b 1
)

start "SkillBeacon Backend" /D "%~dp0skillbeacon-server" cmd /k "npm.cmd run dev"
timeout /t 3 /nobreak >nul
start "SkillBeacon Frontend" /D "%~dp0skillbeacon-app" cmd /k "npm.cmd run dev"
timeout /t 3 /nobreak >nul
start "" "http://localhost:3000"
echo SkillBeacon is starting. Keep both console windows open.
echo Backend health check: http://localhost:5000/api/health
