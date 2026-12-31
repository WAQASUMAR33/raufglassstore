@echo off
setlocal
set CSC=C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe
if not exist "%CSC%" set CSC=C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe
if not exist "%CSC%" (
  echo ERROR: .NET Framework csc.exe not found.
  exit /b 1
)
echo Building WhatsAppBridgeHost.exe...
"%CSC%" /nologo /target:winexe /optimize+ /out:"%~dp0WhatsAppBridgeHost.exe" /r:System.Windows.Forms.dll /r:System.Drawing.dll "%~dp0WhatsAppBridgeHost.cs"
if errorlevel 1 (
  echo Build failed!
  exit /b 1
)
echo Built "%~dp0WhatsAppBridgeHost.exe" successfully.
