@echo off
setlocal
title SkillBeacon - allow the phone app to reach this laptop

net session >nul 2>&1
if errorlevel 1 (
  echo ======================================================
  echo This must be run as Administrator.
  echo.
  echo Close this window, then RIGHT-CLICK ALLOW-PHONE-ACCESS.bat
  echo and choose "Run as administrator".
  echo ======================================================
  pause
  exit /b 1
)

echo Adding a Windows Firewall rule so a phone on the same Wi-Fi can reach port 5000...
netsh advfirewall firewall delete rule name="SkillBeacon Backend (TCP 5000)" >nul 2>&1
netsh advfirewall firewall add rule name="SkillBeacon Backend (TCP 5000)" dir=in action=allow protocol=TCP localport=5000 profile=any
if errorlevel 1 (
  echo.
  echo ERROR: Windows refused to add the rule. Take a photo of this window and send it.
  pause
  exit /b 1
)

echo.
echo ======================================================
echo DONE. The rule is called: SkillBeacon Backend (TCP 5000)
echo.
echo Your laptop's Wi-Fi addresses are listed below.
echo Use the one that belongs to your Wi-Fi adapter, for example
echo http://192.168.1.6:5000  in the phone app.
echo ======================================================
ipconfig | findstr /i "IPv4 Wireless"
echo.
echo Next: on the PHONE, open Chrome and visit  http://YOUR-ADDRESS:5000/api/health
echo You should see text containing  "success":true
echo.
echo After the review you can undo this by running REMOVE-PHONE-ACCESS.bat as administrator.
pause
