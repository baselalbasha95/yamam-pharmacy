# Local AI on this PC (Ollama): sets it up for the pharmacy's devices and downloads Gemma 4, and Jais 3 (Arabic) for whoever wants it. Needs internet once.
param([string]$Model)
. (Join-Path $PSScriptRoot 'common.ps1')
$app = Join-Path $env:LOCALAPPDATA 'Programs\Ollama\ollama app.exe'
$cli = Join-Path $env:LOCALAPPDATA 'Programs\Ollama\ollama.exe'
if (-not (Test-Path $cli)) {
  $setup = Get-ChildItem $Root -Filter 'OllamaSetup*.exe' | Select-Object -First 1
  Write-Host ''; Write-Host '  First install Ollama, then open this file again.' -ForegroundColor Yellow
  if ($setup) { Start-Process $setup.FullName } else { Write-Host '  Opening the download page: https://ollama.com/download/windows'; Start-Process 'https://ollama.com/download/windows' }
  Read-Host '  Press Enter to close'; exit 1
}
# Open to the pharmacy's own network (the firewall rule of 1-SETUP keeps everybody else out); only pages from this network may ask it.
[Environment]::SetEnvironmentVariable('OLLAMA_HOST', '0.0.0.0', 'User')
[Environment]::SetEnvironmentVariable('OLLAMA_ORIGINS', 'http://192.168.*:8090,http://10.*:8090,http://172.*:8090', 'User')
[Environment]::SetEnvironmentVariable('OLLAMA_CONTEXT_LENGTH', '16384', 'User')   # the default (4096) cuts off the pharmacy's data
[Environment]::SetEnvironmentVariable('OLLAMA_KEEP_ALIVE', '12h', 'User')          # stays loaded, so an answer does not wait for loading
[Environment]::SetEnvironmentVariable('OLLAMA_MAX_LOADED_MODELS', '1', 'User')     # both models at once do not fit in 16 GB
[Environment]::SetEnvironmentVariable('OLLAMA_NO_CLOUD', '1', 'User')             # nothing leaves this PC
foreach ($v in 'OLLAMA_HOST', 'OLLAMA_ORIGINS', 'OLLAMA_CONTEXT_LENGTH', 'OLLAMA_KEEP_ALIVE', 'OLLAMA_MAX_LOADED_MODELS', 'OLLAMA_NO_CLOUD') { Set-Item "env:$v" ([Environment]::GetEnvironmentVariable($v, 'User')) }
Get-Process 'ollama app', 'ollama' -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep 2
if (Test-Path $app) { Start-Process $app } else { Start-Process $cli -ArgumentList 'serve' -WindowStyle Hidden }
$up = $false
for ($i = 0; $i -lt 40 -and -not $up; $i++) { try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 'http://127.0.0.1:11434/api/version' | Out-Null; $up = $true } catch { Start-Sleep 1 } }
if (-not $up) { Write-Host '  Ollama did not start. Restart the PC and open this file again.' -ForegroundColor Red; Read-Host '  Press Enter to close'; exit 1 }
$env:OLLAMA_HOST = '127.0.0.1'
$ram = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB)
$Models = @('gemma4:e4b'); if ($Model) { $Models = @($Model) }
$Source = @{ 'jais3:7b' = 'hf.co/IFM/Jais-3-7B-GGUF:Q4_K_M' }   # its official files are on Hugging Face
if (-not $Model) {
  Write-Host ''; Write-Host "  This PC has $ram GB of memory." -ForegroundColor Cyan
  if ($ram -lt 15) {
    Write-Host '  The AI needs 16 GB. On this PC it would be very slow or stop. The pharmacy works fully without it.' -ForegroundColor Yellow
    if ((Read-Host '  Type YES to download it anyway, or just press Enter to stop') -ne 'YES') { exit 0 }
  }
}
$store = $env:OLLAMA_MODELS; if (-not $store) { $store = Join-Path $HOME '.ollama\models' }
$sticks = @(Get-CimInstance Win32_LogicalDisk | Where-Object { $_.DriveType -eq 2 -and $_.Size })
$from = $sticks | ForEach-Object { Join-Path ($_.DeviceID + '\') 'pharmacy-ai' } | Where-Object { Test-Path (Join-Path $_ 'manifests') } | Select-Object -First 1
if ($from) {
  Write-Host '  Found the AI on the USB stick. Copying it to this PC, a few minutes...' -ForegroundColor Cyan
  if (-not (Copy-Models $from $store)) { Write-Host '  Copying stopped. Is there enough space on drive C? Open this file again.' -ForegroundColor Red; Read-Host '  Press Enter to close'; exit 1 }
}
else { Write-Host '  The AI is about 7 GB: downloading can take hours. If it stops, open this file again and it goes on from there.' }
function Get-Model([string]$m) {
  Write-Host "  $m" -ForegroundColor Cyan
  if ((& $cli list | Out-String) -match [regex]::Escape($m)) { Write-Host '  Already here.'; return }   # also works without internet when the .ollama folder was copied
  $from = $Source[$m]; if (-not $from) { $from = $m }
  & $cli pull $from; $ok = $LASTEXITCODE -eq 0
  if ($ok -and $from -ne $m) { & $cli cp $from $m; $ok = $LASTEXITCODE -eq 0; if ($ok) { & $cli rm $from | Out-Null } }   # a short name for the app; the files stay
  if (-not $ok) { Write-Host '  The download did not finish. Check the internet, update Ollama if it is old, and open this file again.' -ForegroundColor Red; Read-Host '  Press Enter to close'; exit 1 }
}
foreach ($m in $Models) { Get-Model $m }
if (-not $Model -and -not $from) {
  Write-Host ''; Write-Host '  Gemma is ready, and it is enough. Jais writes nicer Arabic but is slower without a graphics card (6 GB more).'
  if ((Read-Host '  Type YES to download Jais too, or just press Enter') -eq 'YES') { Get-Model 'jais3:7b' }
}
if (-not $from -and $sticks.Count) {
  Write-Host ''; Write-Host '  A USB stick is plugged in. With the AI on it, the pharmacy PC needs no internet.'
  if ((Read-Host '  Copy the AI to the USB stick? Type YES, or just press Enter to skip') -eq 'YES') {
    $to = $sticks | Where-Object { $_.FileSystem -ne 'FAT32' } | Select-Object -First 1
    if (-not $to) { Write-Host '  This stick is FAT32 and cannot hold files this big. Format it as exFAT (this erases it), then open this file again.' -ForegroundColor Yellow }
    elseif (Copy-Models $store (Join-Path ($to.DeviceID + '\') 'pharmacy-ai')) { Write-Host '  The AI is on the stick.' -ForegroundColor Green }
    else { Write-Host '  Not copied. Is there enough free space on the stick (14 GB)?' -ForegroundColor Red }
  }
}
Write-Host ''; Write-Host '  DONE. In the app: "The pharmacy PC" page, step "Local AI", choose gemma4:e4b.' -ForegroundColor Green
Read-Host '  Press Enter to close'
