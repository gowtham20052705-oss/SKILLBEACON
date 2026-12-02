@echo off
setlocal
title SkillBeacon - remove the phone access firewall rule

net session >nul 2>&1
if errorlevel 1 (
  echo This must be run as Administrator.
  echo RIGHT-CLICK REMOVE-PHONE-ACCESS.bat and choose "Run as administrator".
  pause
  exit /b 1
)

netsh advfirewall firewall delete rule name="SkillBeacon Backend (TCP 5000)"
echo.
echo The SkillBeacon firewall rule was removed (if it existed).
pause
