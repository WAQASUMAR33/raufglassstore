@echo off
setlocal
pushd "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed on this PC.
  echo Please install Node.js LTS from https://nodejs.org and run this file again.
  pause
  exit /b 1
)

if not exist "%~dp0node_modules\@whiskeysockets\baileys\package.json" (
  echo Installing WhatsApp Bridge dependencies ^(first-time setup^)...
  call npm install --omit=dev
  if errorlevel 1 (
    echo [ERROR] npm install failed. Check your internet connection and try again.
    pause
    exit /b 1
  )
)

if not exist "%~dp0WhatsAppBridgeHost.exe" (
  echo Building WhatsAppBridgeHost.exe...
  call "%~dp0build-host.bat"
  if errorlevel 1 (
    echo [ERROR] Failed to build WhatsAppBridgeHost.exe.
    pause
    exit /b 1
  )
)

echo Registering permanent Windows background auto-start...
"%~dp0WhatsAppBridgeHost.exe" --install-autostart

echo Starting WhatsAppBridgeHost.exe in system tray...
start "" /D "%~dp0" "%~dp0WhatsAppBridgeHost.exe"

echo.
echo Done! WhatsApp Bridge is running on http://127.0.0.1:3778 and registered for Windows startup.
popd
timeout /t 4 >nul
