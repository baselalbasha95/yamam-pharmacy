@echo off
chcp 65001 >nul
cd /d %~dp0
title Pharmacy sync server
if not exist pocketbase.exe (
  echo.
  echo  pocketbase.exe is missing.
  echo  Download the Windows version from https://pocketbase.io/docs/ and put pocketbase.exe in this folder.
  echo.
  pause
  exit /b
)
if not exist sync-key.txt (
  powershell -NoProfile -Command "[guid]::NewGuid().ToString('N').Substring(0,16)" > sync-key.txt
)
set /p SYNC_KEY=<sync-key.txt
echo.
echo  ==========================================================
echo   Sync key  (put it in the app: Settings - Sync):  %SYNC_KEY%
echo   Server address: http://THIS-PC-IP:8090
echo   Your IP addresses:
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do echo      http:%%a:8090
echo   Keep this window open while the pharmacy is working.
echo  ==========================================================
echo.
pocketbase.exe serve --http=0.0.0.0:8090
pause
