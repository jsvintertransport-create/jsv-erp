# JSV ERP - Express Sync installer for the Express host PC (JSV-ACC)
# Usage (as Administrator):  install_on_server.bat            -> install / update
#                            uninstall_on_server.bat          -> remove scheduled tasks
param(
  [switch]$Uninstall,
  [string]$DataDir = ''
)

$ErrorActionPreference = 'Stop'
$Target     = 'C:\jsv-express-bridge'
$TaskPrefix = 'JSV Express Sync'
$TaskNames  = @("$TaskPrefix - Startup", "$TaskPrefix - Every 30 min", "$TaskPrefix - End of day")

function Say($msg, $color = 'Gray') { Write-Host $msg -ForegroundColor $color }
function Step($n, $msg) { Write-Host ''; Write-Host "[$n] $msg" -ForegroundColor Cyan }
function Fail($msg) { Write-Host ''; Write-Host "[ERROR] $msg" -ForegroundColor Red; exit 1 }

if ($Uninstall) {
  Step 1 'Removing JSV Express Sync scheduled tasks'
  foreach ($t in $TaskNames) {
    Unregister-ScheduledTask -TaskName $t -Confirm:$false -ErrorAction SilentlyContinue
    Say "  removed: $t"
  }
  Say 'Done. Files in C:\jsv-express-bridge were kept.' 'Green'
  exit 0
}

# ---------------------------------------------------------------- 1. Node.js
Step 1 'Checking Node.js (64-bit, installed for all users)'
$node = $null
$cmd = Get-Command node -ErrorAction SilentlyContinue
if ($cmd) { $node = $cmd.Source }
if (-not $node -and (Test-Path "$env:ProgramFiles\nodejs\node.exe")) { $node = "$env:ProgramFiles\nodejs\node.exe" }
if (-not $node) {
  Start-Process 'https://nodejs.org/en/download'
  Fail 'Node.js not found. Install "Node.js LTS - Windows Installer (.msi) 64-bit", then run install_on_server.bat again.'
}
if ($node -notlike "$env:ProgramFiles*") {
  Fail "Node.js found at $node (per-user install). Scheduled tasks run as SYSTEM and need Node.js in C:\Program Files\nodejs. Please install the official .msi installer."
}
$nodeVer = (& $node --version)
Say "  OK: $node ($nodeVer)" 'Green'

# ---------------------------------------------------------------- 2. Copy files
Step 2 "Copying sync scripts to $Target"
$Source = $PSScriptRoot
New-Item -ItemType Directory -Force -Path $Target | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $Target 'logs') | Out-Null
if ((Resolve-Path $Source).Path.TrimEnd('\') -ne $Target) {
  $hadEnv = Test-Path (Join-Path $Target '.env.sync')
  Get-ChildItem -Path $Source -File | Where-Object { $_.Extension -in '.js', '.bat', '.ps1', '.example' -or $_.Name -eq '.env.sync' } | ForEach-Object {
    if ($_.Name -eq '.env.sync' -and $hadEnv) { return }   # keep existing server settings on re-install
    Copy-Item $_.FullName -Destination $Target -Force
  }
}
$EnvFile = Join-Path $Target '.env.sync'
if (-not (Test-Path $EnvFile)) {
  Copy-Item (Join-Path $Target '.env.sync.example') $EnvFile -Force
  Fail "Created $EnvFile from template. Fill JSV_CLOUD_URL and SYNC_API_KEY, then run again."
}
Say '  OK' 'Green'

# ---------------------------------------------------------------- 3. Settings
Step 3 'Reading .env.sync and resolving local Express data folder'
$lines = Get-Content $EnvFile
$envMap = @{}
foreach ($l in $lines) {
  if ($l -match '^\s*#' -or $l -notmatch '=') { continue }
  $k, $v = $l -split '=', 2
  $envMap[$k.Trim()] = $v.Trim()
}
if (-not $envMap['JSV_CLOUD_URL'] -or $envMap['JSV_CLOUD_URL'] -match 'xxxx') { Fail 'JSV_CLOUD_URL in .env.sync is not set.' }
if (-not $envMap['SYNC_API_KEY'] -or $envMap['SYNC_API_KEY'] -match 'replace-with') { Fail 'SYNC_API_KEY in .env.sync is not set.' }

$resolved = $DataDir
$current = [string]$envMap['EXPRESS_DATA_DIR']
if (-not $resolved -and $current -match '^\\\\[^\\]+\\([^\\]+)\\?(.*)$') {
  # \\JSV-ACC\ExpressI\JSVINTER  ->  <local path of share ExpressI>\JSVINTER
  $shareName = $Matches[1]; $subPath = $Matches[2]
  $share = Get-SmbShare -Name $shareName -ErrorAction SilentlyContinue
  if ($share) {
    $resolved = if ($subPath) { Join-Path $share.Path $subPath } else { $share.Path }
    Say "  share '$shareName' -> $($share.Path)"
  } else {
    Say "  share '$shareName' not found on this PC." 'Yellow'
  }
} elseif (-not $resolved -and $current -and $current -notmatch '^\\\\') {
  $resolved = $current
}
function Test-ExpressDir($p) { $p -and (Test-Path $p) -and @(Get-ChildItem -Path $p -Filter '*.DBF' -File -ErrorAction SilentlyContinue).Count -gt 0 }
while (-not (Test-ExpressDir $resolved)) {
  Say "  Express .DBF files not found at: '$resolved'" 'Yellow'
  $resolved = Read-Host '  Enter local Express data folder (folder that contains ARMAS.DBF, e.g. D:\ExpressI\JSVINTER)'
}
if ($resolved -match '[^\x20-\x7E]') {
  Fail "Data folder path contains non-English characters: $resolved . Please use a path with English letters only."
}
$dbfCount = @(Get-ChildItem -Path $resolved -Filter '*.DBF' -File).Count
Say "  OK: EXPRESS_DATA_DIR=$resolved ($dbfCount DBF files)" 'Green'

$out = New-Object System.Collections.Generic.List[string]
$written = $false
foreach ($l in $lines) {
  if ($l -match '^\s*EXPRESS_DATA_DIR\s*=') { $out.Add("EXPRESS_DATA_DIR=$resolved"); $written = $true }
  else { $out.Add($l) }
}
if (-not $written) { $out.Add("EXPRESS_DATA_DIR=$resolved") }
Set-Content -Path $EnvFile -Value $out -Encoding ASCII

# ---------------------------------------------------------------- 4. Test run
$Runner = Join-Path $Target 'run_all_sync.bat'
Step 4 'Dry-run test (reads DBF only, sends nothing)'
& cmd.exe /c "`"$Runner`" --dry-run" | Out-Host
if ($LASTEXITCODE -ne 0) { Fail 'Dry-run failed. See log above.' }
Say '  Dry-run OK' 'Green'

Step 5 'First live sync to Cloud Run'
& cmd.exe /c "`"$Runner`"" | Out-Host
if ($LASTEXITCODE -ne 0) { Fail 'Live sync failed. Check internet / JSV_CLOUD_URL / SYNC_API_KEY.' }
Say '  Live sync OK' 'Green'

# ---------------------------------------------------------------- 5. Scheduled tasks
Step 6 'Creating scheduled tasks (run as SYSTEM, hidden, low priority)'
$action    = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c `"$Runner`"" -WorkingDirectory $Target
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$settings  = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
               -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 20) -Priority 7

$tStartup = New-ScheduledTaskTrigger -AtStartup
$tStartup.Delay = 'PT3M'

$tEvery = New-ScheduledTaskTrigger -Daily -At '08:00'
$tEvery.Repetition = (New-ScheduledTaskTrigger -Once -At '08:00' -RepetitionInterval (New-TimeSpan -Minutes 30) -RepetitionDuration (New-TimeSpan -Hours 10)).Repetition

$tEod = New-ScheduledTaskTrigger -Daily -At '17:30'

$defs = @(
  @{ Name = $TaskNames[0]; Trigger = $tStartup; Desc = 'Catch-up sync 3 minutes after PC starts' },
  @{ Name = $TaskNames[1]; Trigger = $tEvery;   Desc = 'Sync every 30 minutes 08:00-18:00' },
  @{ Name = $TaskNames[2]; Trigger = $tEod;     Desc = 'End-of-day final sync 17:30' }
)
foreach ($d in $defs) {
  Register-ScheduledTask -TaskName $d.Name -Action $action -Principal $principal -Settings $settings `
    -Trigger $d.Trigger -Description "JSV ERP Express read-only sync. $($d.Desc)" -Force | Out-Null
  Say "  created: $($d.Name)" 'Green'
}

Write-Host ''
Write-Host '============================================================' -ForegroundColor Green
Write-Host ' INSTALL COMPLETE' -ForegroundColor Green
Write-Host "  Scripts : $Target" -ForegroundColor Green
Write-Host "  Data    : $resolved" -ForegroundColor Green
Write-Host "  Log     : $Target\logs\sync.log" -ForegroundColor Green
Write-Host '  Schedule: startup +3 min / every 30 min 08:00-18:00 / 17:30' -ForegroundColor Green
Write-Host '============================================================' -ForegroundColor Green
