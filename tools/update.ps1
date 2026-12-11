# Update this shop to the latest approved version (Windows). Never touches wrangler.jsonc, config.json or your secrets.
# Run:  powershell -ExecutionPolicy Bypass -File .\tools\update.ps1
param([string]$From, [switch]$Force)
$ErrorActionPreference = 'Continue'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch { }
function Die($t) { Write-Host ""; Write-Host "Stopped: $t" -ForegroundColor Red; exit 1 }
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root
if (-not (Test-Path ".upstream")) { Die "This folder has no .upstream file, so it was not made by setup." }
$cfg = @{}
Get-Content ".upstream" | ForEach-Object { if ($_ -match '^(\w+)=(.*)$') { $cfg[$Matches[1]] = $Matches[2].Trim() } }
$Source = $cfg['SOURCE']; $Branch = $cfg['BRANCH']
$Tmp = Join-Path $env:TEMP ("receipt-upd-" + [guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $Tmp | Out-Null
if ($From) {
  if (-not (Test-Path "$From\src\version.js")) { Die "$From is not an unpacked app folder (no src\version.js)." }
  $NewDir = (Resolve-Path $From).Path
  # A partial zip (only changed files) would wipe files the app needs: refuse unless every file we have is also in the new folder.
  foreach ($f in (Get-ChildItem "$Root\src" -File | ForEach-Object { "src\" + $_.Name }) + @('tools\update.ps1', 'tools\setup.ps1')) { if (-not (Test-Path "$NewDir\$f")) { Die "The new folder has no $f. It looks like a partial (update-only) zip. Use the FULL project zip." } }
  if ($NewDir.TrimEnd('\') -eq $Root.TrimEnd('\')) { Die "That is this same shop folder. Unpack the NEW zip into a different folder and point -From at that." }
} elseif ($cfg['MODE'] -eq 'zip') {
  Write-Host "This shop was set up from a zip, so updates are MANUAL."
  Write-Host "Unpack the newer zip, then run:  powershell -ExecutionPolicy Bypass -File tools\update.ps1 -From <the unpacked folder>"
  exit 0
} else {
  if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { Die "gh is not installed (winget install GitHub.cli)." }
  gh repo clone $Source "$Tmp\new" -- --branch $Branch --depth 1 *> $null
  if ($LASTEXITCODE -ne 0) { Die "Could not reach $Source." }
  $NewDir = "$Tmp\new"
}
function Ver($dir) { $m = [regex]::Match((Get-Content "$dir\src\version.js" -Raw), '\d+\.\d+\.\d+'); return $m.Value }
$Old = Ver $Root; $New = Ver $NewDir
Write-Host "This shop: $Old   Latest approved: $New"
if ($Old -eq $New -and -not $Force) { Write-Host "Already up to date."; exit 0 }
Write-Host ""; Write-Host "What is new:"
$show = $false; $n = 0
foreach ($line in (Get-Content "$NewDir\CHANGELOG.md")) {
  if ($line.StartsWith("## $Old ")) { break }
  if ($line.StartsWith("## ")) { $show = $true }
  if ($show -and $n -lt 20) { Write-Host $line; $n++ }
}
$a = Read-Host "Update now? (y/n) [y]"
if ($a -and $a -ne 'y') { Write-Host "Cancelled."; exit 0 }
Remove-Item "$Root\src" -Recurse -Force
Copy-Item "$NewDir\src" "$Root\src" -Recurse
foreach ($f in @('package.json', 'README.md', 'CHANGELOG.md', 'THIRD-PARTY.md', 'LICENSE-square-fonts.txt')) { if (Test-Path "$NewDir\$f") { Copy-Item "$NewDir\$f" "$Root\$f" -Force } }
Copy-Item "$NewDir\tools" "$Tmp\tools-new" -Recurse
Remove-Item "$Root\tools" -Recurse -Force
Copy-Item "$Tmp\tools-new" "$Root\tools" -Recurse
git add -A
git commit -q -m "Update to $New"
git push -q 2>$null
if ($LASTEXITCODE -ne 0) { Write-Host "(Could not push to GitHub; the deploy below still works.)" }
npx --yes wrangler deploy
Write-Host ""; Write-Host "Updated to $New. Check: open your address followed by /version"
