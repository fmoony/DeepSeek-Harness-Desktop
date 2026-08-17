# Assemble the desktop app directory (.app-dist) without electron-builder:
#   Electron dist -> DSHDesktop.exe (rcedit injects icon/version)
#   + resources/app (Electron main process)
#   + resources/dsh (dsh server runtime)
#   + resources/node (bundled Node runtime)
#   + resources/dsh-desktop.ico (window icon)
param(
  [string]$RootDir = ''
)
$ErrorActionPreference = 'Stop'
$root = if ($RootDir) { $RootDir } elseif ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
$appDist = Join-Path $root '.app-dist'
$tools = Join-Path $root '.tools'

function Remove-IfExists($p) { if (Test-Path $p) { Remove-Item $p -Recurse -Force } }

# 1) Electron dist
$electronDist = Join-Path $root 'node_modules\electron\dist'
if (-not (Test-Path $electronDist)) { throw "electron dist not found: $electronDist" }
Remove-IfExists $appDist
New-Item -ItemType Directory -Force -Path $appDist | Out-Null
robocopy $electronDist $appDist /E /NFL /NDL /NJH /NJS | Out-Null
if ($LASTEXITCODE -gt 7) { throw "robocopy electron dist failed: $LASTEXITCODE" }
Remove-IfExists (Join-Path $appDist 'resources\default_app.asar')
$exe = Join-Path $appDist 'electron.exe'
if (Test-Path $exe) { Rename-Item $exe 'DSHDesktop.exe' }

# 2) Main process (resources/app, plain dir instead of asar)
$appRes = Join-Path $appDist 'resources\app'
New-Item -ItemType Directory -Force -Path $appRes | Out-Null
Copy-Item (Join-Path $root 'main.js') $appRes -Force
# 视觉增强层(苹果设计视觉层 + 外观插件 + preload 桥),随重建一起打包
foreach ($extra in @('apple.css', 'enhance.js', 'preload.js')) {
  $extraPath = Join-Path $root $extra
  if (Test-Path $extraPath) { Copy-Item $extraPath $appRes -Force }
}
$pkg = @{
  name = 'dsh-desktop'
  version = '0.1.0'
  main = 'main.js'
} | ConvertTo-Json
Set-Content -Path (Join-Path $appRes 'package.json') -Value $pkg -Encoding UTF8

# 3) dsh server runtime (resources/dsh)
# 先对 vendored 运行时应用桌面版补丁(幂等;runtime 被 npm install 刷新后,构建时仍会重新打上)
& (Join-Path $root 'patch-runtime.ps1') -RootDir $root
$runtime = Join-Path $root 'runtime'
if (-not (Test-Path (Join-Path $runtime 'node_modules'))) { throw "runtime node_modules missing" }
$dshRes = Join-Path $appDist 'resources\dsh'
New-Item -ItemType Directory -Force -Path $dshRes | Out-Null
robocopy (Join-Path $runtime 'node_modules') (Join-Path $dshRes 'node_modules') /E /NFL /NDL /NJH /NJS /XD '.cache' /XF '.package-lock.json' | Out-Null
if ($LASTEXITCODE -gt 7) { throw "robocopy runtime failed: $LASTEXITCODE" }

# 4) Node runtime (resources/node)
$nodeRes = Join-Path $appDist 'resources\node'
New-Item -ItemType Directory -Force -Path $nodeRes | Out-Null
Copy-Item (Join-Path $root 'node-runtime\node.exe') $nodeRes -Force
Copy-Item (Join-Path $root 'node-runtime\LICENSE') $nodeRes -Force -ErrorAction SilentlyContinue

# 5) Window icon
Copy-Item (Join-Path $root 'build\icon.ico') (Join-Path $appDist 'resources\dsh-desktop.ico') -Force

# 6) rcedit: inject exe icon and version info
$rcedit = Join-Path $tools 'winCodeSign\rcedit-x64.exe'
if (Test-Path $rcedit) {
  & $rcedit (Join-Path $appDist 'DSHDesktop.exe') --set-icon (Join-Path $root 'build\icon.ico') --set-version-string 'CompanyName' 'DeepSeek' --set-version-string 'ProductName' 'DeepSeek Harness Desktop' --set-version-string 'FileDescription' 'DeepSeek Harness Desktop' --set-version-string 'LegalCopyright' 'Copyright (c) 2026 DeepSeek Harness' --set-file-version '0.1.0' --set-product-version '0.1.0' | Out-Null
  Write-Host 'rcedit done'
}

# Summary
$total = (Get-ChildItem $appDist -Recurse -File | Measure-Object -Property Length -Sum)
Write-Host "app-dist: $([math]::Round($total.Sum/1MB,1)) MB, $($total.Count) files"
