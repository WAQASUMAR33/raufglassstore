@echo off
title Build Windows App (.exe) - Zain Traders POS (RapidTechPro)
cd /d "%~dp0"

echo ========================================================
echo    ZAIN TRADERS POS - POWERED BY RAPIDTECHPRO
echo    Building Native Windows Desktop App (.exe)
echo ========================================================
echo.

set "PATH=C:\Program Files\dotnet;%PATH%"
dotnet publish "windows-pos-app\ZainTradersPOS.csproj" -c Release -o "dist-windows-app"

echo.
if %ERRORLEVEL% EQU 0 (
    powershell -ExecutionPolicy Bypass -File "scripts\create-desktop-shortcut.ps1"
    echo ========================================================
    echo    SUCCESS! Windows App has been built!
    echo    EXE: dist-windows-app\ZainTradersPOS.exe
    echo    Desktop Shortcut: Zain Traders POS
    echo ========================================================
) else (
    echo [ERROR] Build failed. Please check the error messages above.
)
pause
