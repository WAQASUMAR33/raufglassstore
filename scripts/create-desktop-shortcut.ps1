$desktopPath = [System.Environment]::GetFolderPath([System.Environment+SpecialFolder]::Desktop)
$shortcutPath = Join-Path $desktopPath "Zain Traders POS.lnk"
$appPath = "d:\Rauf Glass Store\dist-windows-app\ZainTradersPOS.exe"
$iconPath = "d:\Rauf Glass Store\dist-windows-app\favicon.ico"

    if (-not (Test-Path $appPath)) {
        Write-Host "App binary not found at $appPath"
        exit 1
    }

    $WshShell = New-Object -ComObject WScript.Shell
    $Shortcut = $WshShell.CreateShortcut($shortcutPath)
    $Shortcut.TargetPath = $appPath
    $Shortcut.WorkingDirectory = "d:\Rauf Glass Store\dist-windows-app"
    $Shortcut.IconLocation = "$iconPath, 0"
    $Shortcut.Description = "Zain Traders - Rauf Glass Store POS Desktop App"
    $Shortcut.Save()

    Write-Host "Desktop shortcut created successfully pointing to: $appPath"
