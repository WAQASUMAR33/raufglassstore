@echo off
title Build Windows Distributable (.exe) - Zain Traders POS (RapidTechPro)
cd /d "%~dp0"

echo ========================================================
echo    ZAIN TRADERS POS - POWERED BY RAPIDTECHPRO
echo    Building Standalone Single-File Windows App (.exe)
echo ========================================================
echo.

set "PATH=C:\Program Files\dotnet;%PATH%"
if exist "dist-windows-installer" rmdir /s /q "dist-windows-installer"
dotnet publish "windows-pos-app\ZainTradersPOS.csproj" -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:EnableCompressionInSingleFile=true -p:DebugType=none -p:DebugSymbols=false -o "dist-windows-installer"

echo.
if %ERRORLEVEL% EQU 0 (
    del /q "dist-windows-installer\*.xml" 2>nul
    del /q "dist-windows-installer\*.ico" 2>nul
    del /q "dist-windows-installer\*.png" 2>nul
    powershell -ExecutionPolicy Bypass -Command "Compress-Archive -Path 'dist-windows-installer\ZainTradersPOS.exe' -DestinationPath 'dist-windows-installer\ZainTradersPOS-Windows-x64.zip' -Force"
    echo ========================================================
    echo    SUCCESS! Distributable Windows App built!
    echo    Standalone EXE: dist-windows-installer\ZainTradersPOS.exe
    echo    Shareable ZIP : dist-windows-installer\ZainTradersPOS-Windows-x64.zip
    echo ========================================================
) else (
    echo [ERROR] Build failed. Please check the error messages above.
)
pause
