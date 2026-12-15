# New shop setup for Windows (PowerShell). Creates the shop's own GitHub repo and Cloudflare Worker, asks for secrets with hidden input.
# Secrets are typed here on your own computer. They never go into chat or into GitHub.
# Run:  powershell -ExecutionPolicy Bypass -File .\setup.ps1
# Normal:   setup.ps1          copies the app from the private source repo (needs a GitHub account the owner invited)
# From zip: setup.ps1 -Here    uses the files in the unpacked app folder (no source repo; GitHub only if you want a backup)
param([switch]$Here)
$ErrorActionPreference = 'Continue'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch { }  # older Windows PowerShell needs this to reach Square
$HereDir = Split-Path -Parent $PSScriptRoot
$Source = if ($env:RECEIPT_SOURCE) { $env:RECEIPT_SOURCE } else { 'ammarajward-netizen/tap-receipt' }
$Branch = if ($env:RECEIPT_BRANCH) { $env:RECEIPT_BRANCH } else { 'stable' }
function Say($t) { Write-Host ""; Write-Host $t -ForegroundColor Cyan }
function Die($t) { Write-Host ""; Write-Host "Stopped: $t" -ForegroundColor Red; exit 1 }
function Need($n) { return [bool](Get-Command $n -ErrorAction SilentlyContinue) }
function Ask($q, $d) { $s = if ($d) { "$q [$d]" } else { $q }; $r = Read-Host $s; if ([string]::IsNullOrWhiteSpace($r)) { return $d } else { return $r.Trim() } }
function WriteText($path, $text) { [IO.File]::WriteAllText($path, $text, (New-Object Text.UTF8Encoding($false))) }
function Secret($name, $value) {
  $f = Join-Path $env:TEMP ("sec-" + [guid]::NewGuid().ToString() + ".json")
  WriteText $f ((@{ $name = $value } | ConvertTo-Json -Compress))
  npx --yes wrangler secret bulk $f | Out-Null
  $code = $LASTEXITCODE
  Remove-Item $f -Force -ErrorAction SilentlyContinue
  if ($code -ne 0) { Die "Could not save the secret $name." }
}

function OpenPage($u) { try { Start-Process $u } catch { } }
# Asks Square who owns a token. Returns @{ Status = 'ok'|'refused'|'unreachable'; Name; Country }
function SquareCheck($tok) {
  try {
    $r = Invoke-RestMethod -Uri 'https://connect.squareup.com/v2/merchants/me' -Headers @{ Authorization = "Bearer $tok"; 'Square-Version' = '2024-10-17' } -TimeoutSec 20
    $m = $r.merchant
    $nm = if ($m.business_name) { $m.business_name } else { 'your Square account' }
    return @{ Status = 'ok'; Name = $nm; Country = $m.country }
  } catch {
    $c = 0; try { $c = [int]$_.Exception.Response.StatusCode } catch { }
    if ($c -eq 401 -or $c -eq 403) { return @{ Status = 'refused' } }
    return @{ Status = 'unreachable' }
  }
}
function CfAccount() { (npx --yes wrangler whoami 2>&1 | Out-String) -split "`n" | Where-Object { $_.Trim() -and $_ -notmatch 'Getting User|update available' } | Select-Object -First 14 | ForEach-Object { Write-Host $_.TrimEnd() } }
function WorkerExists($n) { $o = (npx --yes wrangler deployments list --name $n 2>&1 | Out-String); return ($o -match 'Created:') }
function PreloadWrangler() {
  Write-Host ""
  Write-Host "Downloading Cloudflare's tool (wrangler). The first time this takes a few minutes and shows nothing - please wait..."
  $null = (npx --yes wrangler --version 2>&1 | Out-String)
  Write-Host "Done. Cloudflare's tool is ready."
}
function EnsureTools($list) {
  $installed = $false
  foreach ($t in $list) {
    if (-not (Need $t[0])) {
      if (-not (Need 'winget')) { Die "'winget' is missing. Install 'App Installer' from the Microsoft Store, then run this again." }
      Write-Host "Installing $($t[0]) ..."
      winget install --id $t[1] -e --accept-package-agreements --accept-source-agreements
      $installed = $true
    }
  }
  if ($installed) {
    # Freshly installed programs are not on this window's PATH yet. Reload it, so setup can carry on without a restart.
    try { $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User') } catch { }
    $still = @(); foreach ($t in $list) { if (-not (Need $t[0])) { $still += $t[0] } }
    if ($still.Count -gt 0) { Die "Tools were installed. Close this window, open PowerShell again, and run the same command again." }
  }
}
function GhLogin() {
  EnsureTools @(, @('gh', 'GitHub.cli'))
  gh auth status *> $null
  if ($LASTEXITCODE -ne 0) { Say "Sign in to GitHub (a browser window opens)"; gh auth login; if ($LASTEXITCODE -ne 0) { Die "GitHub sign-in did not finish." } }
}

Say "Before we start"
if ($Here) {
  if (-not ((Test-Path "$HereDir\src\index.js") -and (Test-Path "$HereDir\tools\config.template.json"))) { Die "Run this from the unpacked app folder: tools\setup.ps1 -Here" }
  Write-Host "You need one free account: Cloudflare https://dash.cloudflare.com/sign-up  (free plan is enough)."
  Write-Host "GitHub is optional (only if you want a private backup copy of your shop)."
  $have = Ask "Do you have a Cloudflare account? (y/n)" "y"
} else {
  Write-Host "You need two free accounts:"
  Write-Host "  1. GitHub     https://github.com/signup  (the owner of the app must invite this account first)"
  Write-Host "  2. Cloudflare https://dash.cloudflare.com/sign-up  (free plan is enough)"
  $have = Ask "Do you have both? (y/n)" "y"
}
if ($have -ne 'y') { Write-Host "Make the account first, then run this again. Nothing was changed."; exit 0 }

Say "Step 1 of 6: tools"
if ($Here) { EnsureTools @(@('git', 'Git.Git'), @('node', 'OpenJS.NodeJS.LTS')); $Backup = $false }
else { EnsureTools @(@('git', 'Git.Git'), @('gh', 'GitHub.cli'), @('node', 'OpenJS.NodeJS.LTS')); GhLogin; $Backup = $true }
PreloadWrangler

Say "Step 2 of 6: sign in to Cloudflare (a browser window opens; press Allow)"
$who2 = (npx --yes wrangler whoami 2>&1 | Out-String)
if ($who2 -notmatch 'associated with the email|logged in') {
  npx --yes wrangler login
  if ($LASTEXITCODE -ne 0) { OpenPage 'https://dash.cloudflare.com/login'; Die "Cloudflare sign-in did not finish. Sign in on the page that opened, then run this again." }
}
Say "Your shop will be put in this Cloudflare account:"
CfAccount
$okAcc = Ask "Is that the right account? (y/n)" "y"
if ($okAcc -ne 'y') {
  npx --yes wrangler logout *> $null
  npx --yes wrangler login
  if ($LASTEXITCODE -ne 0) { Die "Cloudflare sign-in did not finish." }
  Say "Your shop will be put in this Cloudflare account:"
  CfAccount
  $okAcc = Ask "Is that the right account? (y/n)" "y"
  if ($okAcc -ne 'y') { Die "Nothing was changed. Sign in to the right Cloudflare account and run this again." }
}

Say "Step 3 of 6: your shop (Square first, so the shop name can come from Square)"
Write-Host "Square needs a 'Production access token' from your own Square Developer app."
Write-Host "Opening the Square Developer Dashboard for you: your app > Credentials > Production (not Sandbox)."
OpenPage 'https://developer.squareup.com/console/en/apps'
Write-Host "Press Enter to skip and add it later."
$sq = ""; $sqName = ""; $tries = 0
while ($tries -lt 3) {
  $tries++
  $sec = Read-Host "Square Production access token (hidden)" -AsSecureString
  $cand = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
  if (-not $cand) { break }
  $chk = SquareCheck $cand
  if ($chk.Status -eq 'ok') { $sq = $cand; $sqName = $chk.Name; $cn = if ($chk.Country) { " ($($chk.Country))" } else { "" }; Write-Host "Square accepted the token: $($chk.Name)$cn"; break }
  elseif ($chk.Status -eq 'refused') { Write-Host "Square did not accept that token. Check that it is the Production token (not Sandbox) from your own app, then paste it again, or press Enter to skip." }
  else { Write-Host "Could not reach Square to check it (internet?). The token will be saved anyway; check it on the admin page."; $sq = $cand; break }
}
$Shop = ""
if ($sqName -and $sqName -ne 'your Square account') { $Shop = $sqName; Write-Host "Shop name on receipts (taken from Square): $Shop   (you can change it later on the admin page)" }
if (-not $Shop) { $Shop = Ask "Shop name (shown on receipts)" ""; if (-not $Shop) { Die "A shop name is needed." } }
$slug = ($Shop.ToLower() -replace '[^a-z0-9]+', '-').Trim('-')
if ($slug.Length -gt 30) { $slug = $slug.Substring(0, 30).Trim('-') }
if (-not $slug) { $slug = 'shop' }
if ($Here) {
  $bk = Ask "Keep a private backup copy of your shop on GitHub? (y/n)" "n"
  if ($bk -eq 'y') { $Backup = $true; GhLogin }
}
$ghUser = ""; if ($Backup) { $ghUser = (gh api user --jq .login 2>$null) }
function GhRepoExists($nm) { gh repo view "$ghUser/$nm" *> $null; return ($LASTEXITCODE -eq 0) }
function NameTaken($nm) {
  if (Test-Path (Join-Path $HOME $nm)) { return $true }
  if ($Backup -and (GhRepoExists $nm)) { return $true }
  return [bool](WorkerExists $nm)
}
$WName = "receipt"   # plain and shop-neutral; only if it is taken do we add the shop name, then a number
if (NameTaken $WName) {
  $base = "$slug-receipt"; $WName = $base; $n = 1
  while (NameTaken $WName) {
    $n++; $WName = "$base-$n"
    if ($n -ge 20) { Die "Could not find a free short name." }
  }
}
$Dir = Join-Path $HOME $WName
Write-Host "Short name for the web address: $WName"

Say "Step 4 of 6: copying the app"
$Tmp = Join-Path $env:TEMP ("receipt-" + [guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $Tmp | Out-Null
if ($Here) {
  New-Item -ItemType Directory -Path $Dir | Out-Null
  $skip = @('.git', 'wt', 'tests', 'node_modules', '.wrangler', 'wrangler.jsonc', 'config.json', '.dev.vars', '.upstream')
  Get-ChildItem $HereDir -Force | Where-Object { ($skip -notcontains $_.Name) -and (@('.command', '.bat') -notcontains $_.Extension) } | ForEach-Object { Copy-Item $_.FullName $Dir -Recurse -Force }
} else {
  gh repo clone $Source "$Tmp\src" -- --branch $Branch --depth 1 *> $null
  if ($LASTEXITCODE -ne 0) { Die "Could not copy $Source. Ask the owner to invite your GitHub account." }
  Remove-Item "$Tmp\src\.git" -Recurse -Force
  Remove-Item "$Tmp\src\tests" -Recurse -Force -ErrorAction SilentlyContinue
  Get-ChildItem "$Tmp\src" -File | Where-Object { @('.command', '.bat') -contains $_.Extension } | Remove-Item -Force
  Copy-Item "$Tmp\src" $Dir -Recurse
}
Set-Location $Dir
$mk = @'
const fs = require("fs");
const c = JSON.parse(fs.readFileSync("tools/config.template.json", "utf8"));
c.brand.name = process.env.SHOP_NAME;
fs.writeFileSync("config.json", JSON.stringify(c, null, 2) + "\n");
'@
WriteText "$Tmp\mkconfig.js" $mk
$env:SHOP_NAME = $Shop
node "$Tmp\mkconfig.js"
if ($LASTEXITCODE -ne 0 -or -not (Test-Path "config.json")) { Die "Could not write config.json." }
$wr = @"
{
  "name": "$WName",
  "main": "src/index.js",
  "workers_dev": true,
  "rules": [{ "type": "Text", "globs": ["**/*.html"], "fallthrough": true }],
  "compatibility_date": "2025-01-01",
  "durable_objects": { "bindings": [{ "name": "STORE", "class_name": "Store" }] },
  "migrations": [{ "tag": "v1", "new_sqlite_classes": ["Store"] }],
  "vars": {
    "RECEIPT_MAX_AGE_SECONDS": "180",
    "TAGS": {}
  }
}
"@
WriteText "$Dir\wrangler.jsonc" $wr
if ($Here) { WriteText "$Dir\.upstream" "MODE=zip`n" } else { WriteText "$Dir\.upstream" "SOURCE=$Source`nBRANCH=$Branch`n" }
git init -q -b main
if (-not (git config user.email)) {
  if ($Backup) { $who = (gh api user --jq .login); git config user.name $who; git config user.email "$who@users.noreply.github.com" }
  else { git config user.name "Shop owner"; git config user.email "shop@example.invalid" }
}
git add -A
git commit -q -m "New shop: $Shop"

if ($Backup) {
  gh repo create $WName --private --source=. --push | Out-Null
  if ($LASTEXITCODE -ne 0) { Die "Could not create the GitHub repo." }
}

Say "Step 5 of 6: putting your shop online"
$log = "$Tmp\deploy.log"
$m = $null
for ($try = 1; $try -le 3; $try++) {
  npx --yes wrangler deploy 2>&1 | Tee-Object -FilePath $log
  $txt = Get-Content $log -Raw
  $m = [regex]::Match($txt, 'https://[a-zA-Z0-9.-]+workers\.dev')
  if ($m.Success) { break }
  # A brand-new Cloudflare account has no "workers.dev" address yet. Wrangler can only ask for one when its output
  # is not piped, so run it once on its own and let it ask you (type y, then any name you like).
  if ($txt -match 'workers\.dev subdomain') {
    Say "One-time Cloudflare step: choose a free address name for your shops"
    Write-Host "Cloudflare will now ask: Would you like to register a workers.dev subdomain? Type y and press Enter,"
    Write-Host "then type any name you like (for example your business name) and press Enter."
    npx --yes wrangler deploy
  } else { break }
}
if (-not $m.Success) { Die "The deploy did not finish. Run: cd $Dir ; npx wrangler deploy" }
$Url = $m.Value

Say "Step 6 of 6: secrets (typed here, never sent to chat)"
$b = New-Object byte[] 12
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
$Admin = (($b | ForEach-Object { $_.ToString('x2') }) -join '')
Secret 'ADMIN_TOKEN' $Admin
if ($sq) { Secret 'SQUARE_ACCESS_TOKEN' $sq }

Say "Done. Your shop is live."
Write-Host "Admin page:  $Url/admin"
Write-Host "Password:    $Admin     (save it in a password manager now; it is not stored anywhere else)"
Write-Host "NFC link:    $Url/r/any"
Write-Host "Webhook address (the admin page creates it for you): $Url/webhook"
Say "Checklist"
Write-Host "  [x] Shop is online"
Write-Host "  [x] Admin password made"
if ($sq) { Write-Host "  [x] Square token saved" } else { Write-Host "  [ ] Square token: not added yet (add it, then press 'Create the webhook for me' on the admin page)" }
Write-Host "  [ ] Admin page > Next step card > press 'Create the webhook for me'"
Write-Host "  [ ] Admin page > import your shop name, currency and branches from Square"
Write-Host "  [ ] Test: make a small sale, then tap the NFC tag"
OpenPage "$Url/admin"
try { Set-Clipboard -Value $Admin; Write-Host "(The admin password is copied: paste it on the admin page, then clear your clipboard.)" } catch { }
Write-Host "Your files are in $Dir."
if ($Here) {
  Write-Host "UPDATES ARE MANUAL for this shop: it was set up from a zip, so it does not follow new versions by itself."
  Write-Host "When you get a newer zip: unpack it, then run:  powershell -ExecutionPolicy Bypass -File $Dir\tools\update.ps1 -From <the unpacked folder>"
} else {
  Write-Host "To update the app later: powershell -ExecutionPolicy Bypass -File $Dir\tools\update.ps1"
}
