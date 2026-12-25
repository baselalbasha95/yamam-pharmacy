# Copies the pharmacy's data to a USB stick: stops the server for a moment, makes a fresh copy, starts it again.
param([string]$To)
. (Join-Path $PSScriptRoot 'common.ps1')
if (-not $To) {
  $usb = @(Get-CimInstance Win32_LogicalDisk | Where-Object { $_.DriveType -eq 2 -and $_.Size })
  if (-not $usb.Count) { Write-Host '  No USB stick found. Plug one in and open this file again.' -ForegroundColor Red; Read-Host '  Press Enter to close'; exit 1 }
  $To = $usb[0].DeviceID + '\'
}
$running = Test-Server
if ($running) { Get-ServerProcess | Stop-Process -Force; Start-Sleep 2 }
$err = $null; $zip = $null; $dir = Join-Path $To 'pharmacy-backup'
try {
  $zip = Save-Copy
  if ($zip) {
    New-Item -ItemType Directory -Force $dir | Out-Null; $dst = Join-Path $dir (Split-Path -Leaf $zip); Copy-Item $zip $dst
    if ((Get-FileHash $zip).Hash -ne (Get-FileHash $dst).Hash) { throw 'The copy on the USB stick is damaged. Try another stick.' }
    [IO.File]::WriteAllText((Join-Path $Root 'backups\last-usb.txt'), (Get-Date -Format 'yyyy-MM-dd'))
  }
} catch { $err = $_.Exception.Message; $zip = $null }
if ($running) { Start-Process (Join-Path $Root '2-START.bat') -ArgumentList '-NoBrowser' -WindowStyle Minimized }
if (-not $zip) { Write-Host "  NOT COPIED. $err" -ForegroundColor Red; Read-Host '  Press Enter to close'; exit 1 }
Write-Host ''; Write-Host "  DONE. Saved: $dst" -ForegroundColor Green
if (-not $PSBoundParameters.ContainsKey('To')) { Read-Host '  Take the stick out and keep it at home. Press Enter to close' }
