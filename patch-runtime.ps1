# Apply desktop patches to the vendored dsh runtime packages.
# Idempotent: safe to run repeatedly. assemble.ps1 calls this before copying
# runtime/ into .app-dist, so a fresh `npm install` inside runtime/ (which would
# restore the pristine package files) is re-patched automatically at build time.
#
# Patch 1 — settings onboarding gate:
#   The first-run DeepSeek credential onboarding dialog is portaled to <body> and
#   rendered while the settings panel is open, covering the panel (and holding
#   #root inert). Render the onboarding step only while the settings panel is
#   closed: the panel opens fully visible, and the prompt returns once settings
#   are closed while no provider is configured yet.
param(
  [string]$RootDir = ''
)
$ErrorActionPreference = 'Stop'
$root = if ($RootDir) { $RootDir } elseif ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }

$target = Join-Path $root 'runtime\node_modules\@deepseek-ai\dsh-client-ui-settings-general\lib\client.js'
if (-not (Test-Path $target)) { throw "runtime settings client not found: $target" }

$old = 'onboardingStep !== void 0 && renderSlot("settings.onboarding", {'
$new = '!open && onboardingStep !== void 0 && renderSlot("settings.onboarding", {'

$content = [System.IO.File]::ReadAllText($target)
if ($content.Contains($new)) {
    Write-Host 'patch-runtime: settings onboarding gate already applied'
    return
}
if (-not $content.Contains($old)) { throw "patch anchor not found in $target" }

$content = $content.Replace($old, $new)
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($target, $content, $utf8NoBom)
Write-Host 'patch-runtime: applied settings onboarding gate'
