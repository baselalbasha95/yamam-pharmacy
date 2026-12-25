# Once per PC (asks for administrator rights): lets the pharmacy's own network reach the server, keeps the PC awake,
# starts the server with Windows, and puts an icon on the desktop.
param([switch]$Quiet)
. (Join-Path $PSScriptRoot 'common.ps1')
$me = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Start-Process powershell -Verb RunAs -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""; exit 0
}
foreach ($r in @(@('Pharmacy server', 8090), @('Pharmacy AI', 11434))) {
  Remove-NetFirewallRule -DisplayName $r[0] -ErrorAction SilentlyContinue
  # LocalSubnet: only devices on the pharmacy's own Wi-Fi or cable, never the internet
  New-NetFirewallRule -DisplayName $r[0] -Direction Inbound -Action Allow -Protocol TCP -LocalPort $r[1] -RemoteAddress LocalSubnet | Out-Null
}
Write-Host '  [ok] other devices on the pharmacy network may connect' -ForegroundColor Green
powercfg /change standby-timeout-ac 0; powercfg /change hibernate-timeout-ac 0
Write-Host '  [ok] the PC no longer goes to sleep while plugged in' -ForegroundColor Green
$sh = New-Object -ComObject WScript.Shell
foreach ($place in @('CommonStartup', 'CommonDesktopDirectory')) {
  $l = $sh.CreateShortcut((Join-Path ([Environment]::GetFolderPath($place)) 'Pharmacy.lnk'))
  $l.TargetPath = Join-Path $Root '2-START.bat'; $l.WorkingDirectory = $Root
  $l.IconLocation = "$env:SystemRoot\System32\imageres.dll,109"; $l.Save()
}
Write-Host '  [ok] starts with Windows, and there is a "Pharmacy" icon on the desktop' -ForegroundColor Green
Write-Host ''; Write-Host '  DONE. Now open 2-START.bat' -ForegroundColor Green
if (-not $Quiet) { Read-Host '  Press Enter to close' }
