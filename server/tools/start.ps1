# Starts the pharmacy server and opens the app on this PC.
param([switch]$NoBrowser)
. (Join-Path $PSScriptRoot 'common.ps1')
try { $Host.UI.RawUI.WindowTitle = 'Pharmacy server - keep this window open' } catch { }
$exe = Join-Path $Root 'pocketbase.exe'
if (-not (Test-Path $exe)) {
  Write-Host ''; Write-Host '  pocketbase.exe is missing from this folder.' -ForegroundColor Red
  Write-Host '  Unzip the whole pharmacy package again, or get it from https://pocketbase.io/docs/'; exit 1
}
$key = Get-SyncKey
# The app on this PC connects by itself with this link (it stays on this PC).
$json = '{"u":"http://localhost:' + $Port + '","k":"' + $key + '"}'
$join = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($json)).Replace('+', '-').Replace('/', '_').TrimEnd('=')
$url = "http://localhost:$Port/#join=$join"

if (Test-Server) {
  Write-Host '  The pharmacy server is already running.' -ForegroundColor Green
  if (-not $NoBrowser) { Start-Process $url }
  exit 0
}
try { $z = Save-Copy; if ($z) { Write-Host "  Copy of the data saved: $z" } } catch { Write-Host "  No copy was made: $($_.Exception.Message)" -ForegroundColor Yellow }

# The app shows these addresses to the other devices. The key is NOT in this file.
$ips = @(Get-LanIPs)
$list = ($ips | ForEach-Object { '"' + $_ + '"' }) -join ','
[IO.File]::WriteAllText((Join-Path $Root 'pb_public\pc.json'), '{"ips":[' + $list + ']}')

Write-Host ''
Write-Host '  ===========================================================' -ForegroundColor Green
Write-Host '   PHARMACY SERVER IS ON.  Keep this window open.' -ForegroundColor Green
Write-Host '   (you can make it small, but do not close it)'
Write-Host ''
Write-Host "   This PC:        http://localhost:$Port"
foreach ($ip in $ips) { Write-Host "   Other devices:  http://${ip}:$Port" }
if (-not $ips.Count) { Write-Host '   No network found: other devices cannot connect. Is the router on?' -ForegroundColor Yellow }
Write-Host '  ===========================================================' -ForegroundColor Green
Write-Host ''
if (-not $NoBrowser) {
  Start-Job -ArgumentList $url, $Port -ScriptBlock {
    param($url, $port)
    for ($i = 0; $i -lt 60; $i++) {
      try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 "http://127.0.0.1:$port/api/health" | Out-Null; Start-Process $url; break } catch { Start-Sleep -Milliseconds 500 }
    }
  } | Out-Null
}
$env:SYNC_KEY = $key
Set-Location $Root
& $exe serve "--http=0.0.0.0:$Port"
Write-Host '  The server stopped.' -ForegroundColor Yellow
