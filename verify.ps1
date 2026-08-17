# Verify the built installer: silent install, launch packaged app, check bundled
# node + dsh server come up, then uninstall.
param(
  [string]$SetupPath = 'C:\Users\tian-tian\Documents\dsh\desktop\dist\DSH-Desktop-Setup-0.1.0-x64.exe',
  [string]$TargetDir = 'C:\Users\tian-tian\Documents\dsh\.verify-install'
)
$ErrorActionPreference = 'Stop'

if (-not (Test-Path $SetupPath)) { throw "setup not found: $SetupPath" }
if (Test-Path $TargetDir) { Remove-Item $TargetDir -Recurse -Force }
New-Item -ItemType Directory -Force -Path $TargetDir | Out-Null

Write-Host '== 1) silent install =='
$p = Start-Process -FilePath $SetupPath -ArgumentList @('/S', "/D=$TargetDir") -Wait -PassThru
Write-Host "installer exit: $($p.ExitCode)"
$exe = Join-Path $TargetDir 'DSHDesktop.exe'
if (-not (Test-Path $exe)) { throw "DSHDesktop.exe not installed at $exe" }
Write-Host "installed: $((Get-Item $exe).Length) bytes"
Write-Host "resources: $((Get-ChildItem (Join-Path $TargetDir 'resources') -Directory | ForEach-Object Name) -join ', ')"

Write-Host '== 2) launch packaged app (sandbox-limited GUI, expect server spawn) =='
$env:DSH_USER_DATA = 'C:\Users\tian-tian\Documents\dsh\.verify-userdata'
$log = 'C:\Users\tian-tian\Documents\dsh\.verify-app.log'
$p2 = Start-Process -FilePath $exe -ArgumentList @('--no-sandbox','--disable-gpu') -RedirectStandardOutput $log -RedirectStandardError "$log.err" -PassThru -WindowStyle Hidden
Write-Host "app pid: $($p2.Id)"
Start-Sleep -Seconds 35
Write-Host "app alive: $(-not $p2.HasExited)"
Write-Host '--- app log ---'
Get-Content $log -ErrorAction SilentlyContinue | Select-Object -Last 15

Write-Host '== 3) find the dsh server child (bundled node) =='
$newProcs = Get-Process node -ErrorAction SilentlyContinue | Where-Object { $_.StartTime -gt (Get-Date).AddMinutes(-3) }
foreach ($np in $newProcs) {
  Write-Host "node pid=$($np.Id) started=$($np.StartTime) path=$($np.Path)"
}
$listeners = netstat -ano | Select-String 'LISTENING' | Select-String '127\.0\.0\.1:(3[0-9]{4}|4[0-9]{4}|5[0-9]{4}|6[0-9]{4})'
Write-Host '--- recent loopback listeners ---'
$listeners | Select-Object -First 8

Write-Host '== 4) probe likely server port from app log =='
if (Test-Path $log) {
  $content = Get-Content $log -Raw -ErrorAction SilentlyContinue
  if ($content -match '127\.0\.0\.1:(\d+)') {
    $port = $Matches[1]
    Write-Host "found port $port in log; probing..."
    node -e "fetch('http://127.0.0.1:$port',{signal:AbortSignal.timeout(8000)}).then(r=>console.log('HTTP',r.status)).catch(e=>console.log('DOWN',e.message))"
  } else {
    Write-Host 'no port found in app log (server spawn may have failed)'
  }
}

Write-Host '== 5) cleanup running processes =='
Get-Process -Name 'DSHDesktop','electron' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Get-Process node -ErrorAction SilentlyContinue | Where-Object { $_.StartTime -gt (Get-Date).AddMinutes(-3) } | Stop-Process -Force -ErrorAction SilentlyContinue

Write-Host '== 6) uninstall =='
$un = Join-Path $TargetDir 'Uninstall.exe'
if (Test-Path $un) {
  Start-Process -FilePath $un -ArgumentList '/S' -Wait
  Start-Sleep -Seconds 3
  Write-Host "app dir exists after uninstall: $(Test-Path $TargetDir)"
}
Write-Host 'done'
