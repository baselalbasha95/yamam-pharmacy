# Runs on GitHub's Windows (workflow pc.yml): the pharmacy PC package, unpacked in C:\yamam-pc, used like a person would.
$ErrorActionPreference = 'Stop'
$d = 'C:\yamam-pc'; $script:bad = 0
function Check($name, $ok) { if ($ok) { Write-Host "ok    $name" } else { Write-Host "FAIL  $name"; $script:bad++ } }
function Up { for ($i = 0; $i -lt 60; $i++) { try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 'http://127.0.0.1:8090/api/health' | Out-Null; return $true } catch { Start-Sleep 1 } }; return $false }
function Post($key, $row) { try { (Invoke-WebRequest -UseBasicParsing -Method Post -ContentType 'application/json' -Headers @{ 'X-Sync-Key' = $key } -Body $row 'http://127.0.0.1:8090/api/collections/records/records').StatusCode } catch { [int]$_.Exception.Response.StatusCode } }

& "$d\1-SETUP.bat" -Quiet
$fw = Get-NetFirewallRule -DisplayName 'Pharmacy server'
Check 'firewall: port 8090 for the local network only' (($fw | Get-NetFirewallPortFilter).LocalPort -eq '8090' -and ($fw | Get-NetFirewallAddressFilter).RemoteAddress -eq 'LocalSubnet')
$lnk = Join-Path ([Environment]::GetFolderPath('CommonStartup')) 'Pharmacy.lnk'
Check 'starts with Windows' ((Test-Path $lnk) -and (New-Object -ComObject WScript.Shell).CreateShortcut($lnk).TargetPath -eq "$d\2-START.bat")

Start-Process "$d\2-START.bat" -ArgumentList '-NoBrowser'
Check 'the server starts' (Up)
$key = (Get-Content "$d\sync-key.txt").Trim()
Check 'a key was made' ($key.Length -eq 32)
Check 'the app opens' ((Invoke-WebRequest -UseBasicParsing 'http://127.0.0.1:8090/').Content -match '<div id="root">')
$pc = Invoke-RestMethod 'http://127.0.0.1:8090/pc.json'
Check "addresses for the other devices: $($pc.ips -join ', ')" ($pc.ips.Count -ge 1)
Check 'reached by its network address' ((Invoke-WebRequest -UseBasicParsing "http://$($pc.ips[0]):8090/").StatusCode -eq 200)
Check 'what the page checks: set up, memory' ($pc.setup -eq $true -and $pc.ram -ge 1)
Check 'the key is not in pc.json' (-not ((Get-Content "$d\pb_public\pc.json" -Raw).Contains($key)))
Check 'the right key writes' ((Post $key '{"table":"t","key":"1","data":{"a":1},"updatedAt":1}') -eq 200)
Check 'a wrong key does not' ((Post 'wrong' '{"table":"t","key":"2","data":{},"updatedAt":1}') -ge 400)
& "$d\2-START.bat" -NoBrowser
Check 'a second start leaves the first alone' ($LASTEXITCODE -eq 0 -and @(Get-Process pocketbase).Count -eq 1)

$usb = 'C:\stick'; New-Item -ItemType Directory -Force $usb | Out-Null
& "$d\4-COPY-TO-USB.bat" -To $usb
$zip = Get-ChildItem "$usb\pharmacy-backup" -Filter *.zip | Select-Object -First 1
Check 'copy on the USB stick' ($null -ne $zip)
Check 'the server is on again after the copy' (Up)
Start-Sleep 2; Check 'the page can see that the copy was made' ((Invoke-RestMethod 'http://127.0.0.1:8090/pc.json').usb -match '^20\d\d-\d\d-\d\d$')
. "$d\tools\common.ps1"
New-Item -ItemType Directory -Force 'C:\ai\manifests\x', 'C:\ai\blobs' | Out-Null; Set-Content 'C:\ai\manifests\x\m' 'm'; Set-Content 'C:\ai\blobs\b' 'b'; Set-Content 'C:\ai\blobs\c-partial' 'c'
$ok = Copy-Models 'C:\ai' 'C:\stick\pharmacy-ai'; $ok = $ok -and (Copy-Models 'C:\ai' 'C:\stick\pharmacy-ai')
Check 'the AI goes to the stick, twice is fine' ($ok -and (Test-Path 'C:\stick\pharmacy-ai\manifests\x\m') -and (Test-Path 'C:\stick\pharmacy-ai\blobs\b') -and -not (Test-Path 'C:\stick\pharmacy-ai\blobs\c-partial'))
foreach ($f in 'ai', 'usb', 'start', 'setup') { $e = $null; [void][Management.Automation.Language.Parser]::ParseFile("$d\tools\$f.ps1", [ref]$null, [ref]$e); Check "$f.ps1 can be read by this Windows" (-not $e.Count) }
Get-Process pocketbase | Stop-Process -Force; Start-Sleep 2

# the PC died: a new folder, and only the newest copy
Rename-Item $d 'yamam-old'; Expand-Archive "$env:RUNNER_TEMP\yamam-pc.zip" C:\
Expand-Archive $zip.FullName 'C:\from-stick'; Copy-Item 'C:\from-stick\*' $d -Recurse -Force
Start-Process "$d\2-START.bat" -ArgumentList '-NoBrowser'
Check 'a new PC starts from the copy' (Up)
$r = Invoke-RestMethod -Headers @{ 'X-Sync-Key' = $key } 'http://127.0.0.1:8090/api/collections/records/records'
Check 'and has the data, with the same key' ($r.totalItems -eq 1 -and $r.items[0].data.a -eq 1)
Check 'a copy was made on start' (@(Get-ChildItem "$d\backups" -Filter *.zip).Count -ge 1)
Get-Process pocketbase | Stop-Process -Force
if ($script:bad) { exit 1 }
Write-Host 'ALL OK'
