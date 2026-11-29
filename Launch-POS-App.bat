@echo off
title Zain Traders POS - Windows Desktop App
cd /d "%~dp0"

echo ========================================================
echo    ZAIN TRADERS - MANDI BAHAUDDIN
echo    Rauf Glass Store POS - Desktop Launcher
echo ========================================================
echo.
echo Launching Zain Traders POS Desktop App...

if exist "%~dp0dist-windows-app\ZainTradersPOS.exe" (
    start "" "%~dp0dist-windows-app\ZainTradersPOS.exe"
) else (
    echo [ERROR] Application binary not found.
    echo Rebuilding application...
    cd windows-pos-app
    dotnet build -c Release
    cd ..
    start "" "%~dp0dist-windows-app\ZainTradersPOS.exe"
)
