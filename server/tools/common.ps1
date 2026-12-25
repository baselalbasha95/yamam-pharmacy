# Shared by the pharmacy PC scripts (start, copy to USB, local AI). Plain Windows PowerShell 5.1, nothing to install.
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Port = 8090

function Get-SyncKey {
  # The key that opens the pharmacy's data. Made once, on the first start; it never changes after that.
  $f = Join-Path $Root 'sync-key.txt'
  if (-not (Test-Path $f)) { [IO.File]::WriteAllText($f, [guid]::NewGuid().ToString('N')) }
  return ([IO.File]::ReadAllText($f)).Trim()
}

function Get-LanIPs {
  # The addresses other devices can use. The one with a router behind it comes first.
  $out = @()
  try { $out += @(Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway } | ForEach-Object { $_.IPv4Address.IPAddress }) } catch { }
  try { $out += @(Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.AddressState -eq 'Preferred' } | ForEach-Object { $_.IPAddress }) } catch { }
  return @($out | Where-Object { $_ -match '^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\.' } | Select-Object -Unique)
}

function Test-Server {
  try { return (Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 "http://127.0.0.1:$Port/api/health").StatusCode -eq 200 } catch { return $false }
}

function Get-ServerProcess {
  # Only the pocketbase.exe of this folder.
  $exe = Join-Path $Root 'pocketbase.exe'
  return @(Get-Process pocketbase -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe })
}

function Save-Copy {
  # A copy of the whole pharmacy as one zip. Only call it while the server is stopped. Keeps the last 30.
  $data = Join-Path $Root 'pb_data'
  if (-not (Test-Path (Join-Path $data 'data.db'))) { return $null }
  $dir = Join-Path $Root 'backups'
  New-Item -ItemType Directory -Force $dir | Out-Null
  $tmp = Join-Path $dir 'making'
  if (Test-Path $tmp) { Remove-Item -Recurse -Force $tmp }
  New-Item -ItemType Directory -Force (Join-Path $tmp 'pb_data') | Out-Null
  Get-ChildItem $data | Where-Object { $_.Name -ne 'backups' } | Copy-Item -Destination (Join-Path $tmp 'pb_data') -Recurse
  Copy-Item (Join-Path $Root 'sync-key.txt') $tmp
  $zip = Join-Path $dir ('pharmacy-' + (Get-Date -Format 'yyyy-MM-dd_HH-mm-ss') + '.zip')
  Compress-Archive -Path (Join-Path $tmp '*') -DestinationPath $zip
  Remove-Item -Recurse -Force $tmp
  Get-ChildItem $dir -Filter 'pharmacy-*.zip' | Sort-Object Name -Descending | Select-Object -Skip 30 | Remove-Item -Force
  return $zip
}
