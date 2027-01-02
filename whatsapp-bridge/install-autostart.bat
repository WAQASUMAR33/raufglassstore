@echo off
setlocal
pushd "%~dp0"

echo Unblocking copied files (if downloaded or copied via USB)...
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-ChildItem -Path '%~dp0' -Recurse -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue" >nul 2>nul

set "HAS_BUNDLED_NODE=0"
if exist "%~dp0runtime\node.exe" (
  set "HAS_BUNDLED_NODE=1"
  echo Found bundled Node.js runtime ^(no Node.js installation needed^).
)

if "%HAS_BUNDLED_NODE%"=="0" (
  where node >nul 2>nul
  if errorlevel 1 (
    echo [ERROR] Node.js is not installed on this PC and runtime\node.exe was not found.
    echo Either use RaufGlass-WhatsAppBridge-Portable.zip OR install Node.js LTS from https://nodejs.org
    pause
    exit /b 1
  )
)

if not exist "%~dp0node_modules\@whiskeysockets\baileys\package.json" (
  if "%HAS_BUNDLED_NODE%"=="1" (
    echo [ERROR] node_modules folder is missing. Please extract the full Portable zip including node_modules.
    pause
    exit /b 1
  )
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
echo Log file: C:\ProgramData\RaufGlassStore\bridge-host.log
popd
timeout /t 4 >nul
