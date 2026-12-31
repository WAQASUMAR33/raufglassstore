@echo off
setlocal
if not exist "%~dp0WhatsAppBridgeHost.exe" (
  call "%~dp0build-host.bat"
)
echo Registering permanent Windows background auto-start...
"%~dp0WhatsAppBridgeHost.exe" --install-autostart
echo Starting WhatsAppBridgeHost.exe in system tray...
start "" "%~dp0WhatsAppBridgeHost.exe"
echo Done! WhatsApp Bridge is running and registered for Windows startup.
