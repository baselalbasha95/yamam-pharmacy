# Local AI on this PC (Ollama): sets it up for the pharmacy's devices and downloads one model. Needs internet once.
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
[Environment]::SetEnvironmentVariable('OLLAMA_NO_CLOUD', '1', 'User')             # nothing leaves this PC
foreach ($v in 'OLLAMA_HOST', 'OLLAMA_ORIGINS', 'OLLAMA_CONTEXT_LENGTH', 'OLLAMA_KEEP_ALIVE', 'OLLAMA_NO_CLOUD') { Set-Item "env:$v" ([Environment]::GetEnvironmentVariable($v, 'User')) }
Get-Process 'ollama app', 'ollama' -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep 2
if (Test-Path $app) { Start-Process $app } else { Start-Process $cli -ArgumentList 'serve' -WindowStyle Hidden }
$up = $false
for ($i = 0; $i -lt 40 -and -not $up; $i++) { try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 'http://127.0.0.1:11434/api/version' | Out-Null; $up = $true } catch { Start-Sleep 1 } }
if (-not $up) { Write-Host '  Ollama did not start. Restart the PC and open this file again.' -ForegroundColor Red; Read-Host '  Press Enter to close'; exit 1 }
$env:OLLAMA_HOST = '127.0.0.1'
$ram = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB)
if (-not $Model) {
  Write-Host ''; Write-Host "  This PC has $ram GB of memory." -ForegroundColor Cyan
  if ($ram -lt 7) { Write-Host '  That is too little for AI: it would be extremely slow. The pharmacy works without it.' -ForegroundColor Yellow }
  $best = if ($ram -ge 15) { '2' } else { '1' }
  Write-Host '   1 = small model  (PC with 8 GB)'; Write-Host '   2 = bigger, better model (PC with 16 GB or more)'
  $a = Read-Host "  Type 1 or 2, then Enter (for this PC: $best)"
  if ($a -ne '1' -and $a -ne '2') { $a = $best }
  $Model = if ($a -eq '2') { 'gemma4:e4b' } else { 'qwen3.5:4b' }
}
Write-Host "  Downloading $Model. Several GB: it can take hours. If it stops, open this file again and it goes on from there."
& $cli pull $Model
if ($LASTEXITCODE -ne 0) { Write-Host '  The download did not finish. Check the internet and open this file again.' -ForegroundColor Red; Read-Host '  Press Enter to close'; exit 1 }
Write-Host ''; Write-Host '  DONE. In the app: "The pharmacy PC" page, step "Local AI", choose the model.' -ForegroundColor Green
Read-Host '  Press Enter to close'
