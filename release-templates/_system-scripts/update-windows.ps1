# Reazix Billing - Windows updater.
#
# Pulls the latest release ZIP from billing.reazix.com, extracts _system/ over
# the existing one, re-runs npm install. Data folder is preserved.
#
# Design decisions:
#   * Data folder never touched - user's invoices survive updates
#   * We fetch by tag_name from the release file on billing.reazix.com so users always get
#     the latest published release, not a random dev commit
#   * Pre-update, we snapshot data/ to a timestamped backup as a
#     safety net - even though we don't touch data, hardware faults
#     during rmdir could corrupt state
#   * v1.10.75 - -InstallTo <installed app folder>: run from a newly
#     extracted ZIP, this updates THAT install from the files in this ZIP,
#     with no download. It works offline and does not depend on the older
#     copy's own updater. The launcher uses it when it finds the app already
#     installed elsewhere, instead of installing a second copy.

param([string]$InstallTo = '')

$ErrorActionPreference = 'Stop'
# No progress bars: in Windows PowerShell 5.1 drawing them makes
# Invoke-WebRequest and Compress-Archive many times slower (an update was
# measured downloading at 5 KB/s on a line that gave 36 KB/s, and the data
# backup took 10 minutes). Each step still prints what it is doing.
$ProgressPreference = 'SilentlyContinue'
$Host.UI.RawUI.WindowTitle = 'Reazix Billing - Update'

# When the app runs this (Update button), nobody can press Enter: the script
# has no keyboard. Waiting for Enter there hung the update forever and the
# app kept showing "Updating..." with the work already done. Only wait when
# a person opened this script in a window.
function Wait-Close {
  if (-not [Console]::IsInputRedirected) { Read-Host '  Press Enter to close' | Out-Null }
}

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$SystemDir = $ScriptDir
$RootDir   = Split-Path -Parent $ScriptDir
$FromFolder = ''
if ($InstallTo) {
  $FromFolder = $RootDir
  $RootDir   = $InstallTo.TrimEnd('\')
  $SystemDir = Join-Path $RootDir '_system'
  if (($RootDir -eq $FromFolder.TrimEnd('\')) -or -not (Test-Path -LiteralPath (Join-Path $SystemDir 'server.js'))) {
    Write-Host "  ERROR: no installed copy of the app in $RootDir." -ForegroundColor Red
    Wait-Close
    exit 1
  }
}

Write-Host ''
Write-Host '  ============================================================'
Write-Host '   Reazix Billing Software - Update'
Write-Host '  ============================================================'
Write-Host ''

# --- Step 1: Belt-and-braces backup of data folder BEFORE anything ---
$dataDir = Join-Path $SystemDir 'data'
if (Test-Path $dataDir) {
  $backupsHome = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Reazix Billing Backups'
  if (-not (Test-Path $backupsHome)) { New-Item -ItemType Directory -Path $backupsHome | Out-Null }
  $stamp = Get-Date -Format 'yyyy-MM-dd_HH-mm-ss'
  $preUpdateBackup = Join-Path $backupsHome "pre-update-$stamp.zip"
  Write-Host "  Backing up your data to $preUpdateBackup ..."
  Compress-Archive -Path "$dataDir\*" -DestinationPath $preUpdateBackup -Force
}

$tmp = $null
if ($FromFolder) {
  Write-Host "  Updating $RootDir"
  Write-Host "  from the files in $FromFolder (no download needed)..."
  $sourceRoot = $FromFolder
  $newSystem  = Join-Path $FromFolder '_system'
} else {
# --- Step 2: Find latest release ---
# REAZIX_UPDATES_URL is for the release tests only (scripts/update-test.mjs):
# whatever it points at, the ZIP must still be signed by Reazix.
$UpdatesUrl = 'https://billing.reazix.com/updates/latest.json'
if ($env:REAZIX_UPDATES_URL) { $UpdatesUrl = $env:REAZIX_UPDATES_URL }
Write-Host '  Checking for the latest release...'
try {
  $api = Invoke-RestMethod -Uri $UpdatesUrl -Headers @{ 'User-Agent' = 'ReazixBilling-Updater' }
  $tag = $api.tag_name
  Write-Host "  Latest: $tag"
} catch {
  Write-Host "  ERROR: could not reach billing.reazix.com. Are you online?" -ForegroundColor Red
  Wait-Close
  exit 1
}

# 1.0.9 - the small update. Each release has a full package (about 24 MB) and
# a patch (about 2 MB: the app without the server packages and OCR files,
# which rarely change). The patch fits only a copy whose packages and OCR
# files are exactly the ones the new version has; release-manifest.json holds
# their fingerprints. Anything else takes the full package.
$installed = $null
$manifestFile = Join-Path $SystemDir 'release-manifest.json'
if (Test-Path -LiteralPath $manifestFile) {
  try { $installed = Get-Content -LiteralPath $manifestFile -Raw | ConvertFrom-Json } catch { $installed = $null }
}
function Test-PatchFits($m) {
  return [bool]($m -and $installed -and $m.nodeModules -and $m.tesseract -and
    ($m.nodeModules -eq $installed.nodeModules) -and ($m.tesseract -eq $installed.tesseract))
}
$choices = @()
if ($api.patch -and $api.patch.signature -and (Test-PatchFits $api.patch.requires)) {
  $choices += [pscustomobject]@{ Kind = 'patch'; Asset = $api.patch }
}
# Only a signed release ZIP is installed (no unsigned fallback).
$fullAsset = $api.assets | Where-Object { $_.name -like '*.zip' } | Select-Object -First 1
if ($fullAsset -and $fullAsset.signature) { $choices += [pscustomobject]@{ Kind = 'full'; Asset = $fullAsset } }
if ($choices.Count -eq 0) {
  Write-Host "  ERROR: release $tag has no signed ZIP yet. Try again later. Nothing was changed." -ForegroundColor Red
  Wait-Close
  exit 1
}

# The ZIP must be signed by Reazix. Checked with verify-update.cjs from THIS
# installed copy, so a ZIP swapped on a hacked website is never installed.
. (Join-Path $ScriptDir 'ensure-node.ps1')
$verifyNode = Get-NodeCandidates | Select-Object -First 1
$verifier = Join-Path $ScriptDir 'verify-update.cjs'
if (-not $verifyNode -or -not (Test-Path -LiteralPath $verifier)) {
  Write-Host '  ERROR: could not check the update signature (Node.js or verify-update.cjs missing). Nothing was changed.' -ForegroundColor Red
  Wait-Close
  exit 1
}
# v1.10.83 - the ZIP now carries about 12,000 package files. Expand-Archive
# takes minutes over that many; .NET's own unzip takes seconds.
Add-Type -AssemblyName System.IO.Compression.FileSystem

# --- Step 3: Download (or take the copy the app already downloaded) + extract ---
# The app downloads and checks an update in the background as soon as it sees
# one (server.js, .update-cache), so clicking Update usually starts here with
# nothing left to download.
$cacheDir = Join-Path $SystemDir '.update-cache'
$newSystem = $null
$isPatch = $false
foreach ($choice in $choices) {
  $asset = $choice.Asset
  $tmp = Join-Path $env:TEMP "fgstbill-update-$([Guid]::NewGuid().ToString('N').Substring(0,8))"
  New-Item -ItemType Directory -Path $tmp | Out-Null
  $zipPath = Join-Path $tmp 'update.zip'
  $cached = Join-Path $cacheDir "$tag-$($choice.Kind).zip"
  $fromCache = $false
  if ($asset.sha256 -and (Test-Path -LiteralPath $cached)) {
    $hash = (Get-FileHash -LiteralPath $cached -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($hash -eq ([string]$asset.sha256).ToLowerInvariant()) {
      Copy-Item -LiteralPath $cached -Destination $zipPath -Force
      $fromCache = $true
      Write-Host '  The update was already downloaded in the background.'
    }
  }
  if (-not $fromCache) {
    $size = ''
    if ($asset.size) { $size = ' ({0:N1} MB)' -f ([double]$asset.size / 1MB) }
    if ($choice.Kind -eq 'patch') { Write-Host "  Downloading the changed files$size..." }
    else { Write-Host "  Downloading the update$size..." }
    try {
      Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $zipPath -UseBasicParsing
    } catch {
      Write-Host "  The download failed: $($_.Exception.Message)" -ForegroundColor Yellow
      Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
      $tmp = $null
      continue
    }
  }
  & $verifyNode $verifier $zipPath $tag $asset.signature
  if ($LASTEXITCODE -ne 0) {
    Write-Host '  ERROR: the update was refused because it is not signed by Reazix. Nothing was changed.' -ForegroundColor Red
    Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
    Remove-Item -Recurse -Force $cacheDir -ErrorAction SilentlyContinue
    Wait-Close
    exit 1
  }

  Write-Host '  Extracting...'
  [IO.Compression.ZipFile]::ExtractToDirectory($zipPath, $tmp)

  # The extract may contain either the pretty release structure
  # (root has Reazix Billing - WINDOWS.hta + _system/) or the source zipball
  # (root has a single top-level folder).
  $extracted = Get-ChildItem -Path $tmp -Directory | Select-Object -First 1
  $candidateSystem = Join-Path $extracted.FullName '_system'
  if (Test-Path $candidateSystem) {
    $candidateRoot = $extracted.FullName
  } else {
    # Zipball layout - treat the extracted folder itself as the "new _system"
    $candidateRoot = $extracted.FullName
    $candidateSystem = $extracted.FullName
  }
  if ($choice.Kind -eq 'patch') {
    # Checked again with the manifest INSIDE the signed ZIP, which (unlike
    # latest.json) nobody can change.
    $m = $null
    try { $m = Get-Content -LiteralPath (Join-Path $candidateSystem 'release-manifest.json') -Raw | ConvertFrom-Json } catch { $m = $null }
    if (-not $m -or $m.kind -ne 'patch' -or -not (Test-PatchFits $m)) {
      Write-Host '  The small update does not fit this copy; getting the full update instead...' -ForegroundColor Yellow
      Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
      $tmp = $null
      continue
    }
    $isPatch = $true
  }
  $sourceRoot = $candidateRoot
  $newSystem = $candidateSystem
  break
}
if (-not $newSystem) {
  Write-Host '  ERROR: the update could not be downloaded. Check the internet connection and try again. Nothing was changed.' -ForegroundColor Red
  Wait-Close
  exit 1
}
}

# --- Step 4: Copy everything EXCEPT data/ over the current _system/ ---
Write-Host '  Applying update (your data folder is untouched)...'
# Never replaced: the books, saved PDFs, the trash, Node.js and installed
# packages. (A folder the user extracted and opened may hold its own empty
# copies of these; they must not land on top of the real ones.)
$keep = @('data', 'node_modules', 'node', 'Saved Invoices', 'Trash')
# v1.10.83 - a release that ships its packages replaces node_modules too, and
# then nothing needs npm. Older packages (or the source zipball) still do.
$shipped = Test-Path -LiteralPath (Join-Path $newSystem 'node_modules\express\package.json')
if ($shipped) { $keep = $keep | Where-Object { $_ -ne 'node_modules' } }
# 1.0.9 - the small update has no packages (node_modules stays, as kept
# above) and no OCR files: this copy's dist\tesseract goes into the new dist
# before dist is replaced.
if ($isPatch) {
  $oldOcr = Join-Path $SystemDir 'dist\tesseract'
  $newDist = Join-Path $newSystem 'dist'
  if ((Test-Path -LiteralPath $oldOcr) -and (Test-Path -LiteralPath $newDist) -and -not (Test-Path -LiteralPath (Join-Path $newDist 'tesseract'))) {
    Copy-Item -LiteralPath $oldOcr -Destination (Join-Path $newDist 'tesseract') -Recurse -Force
  }
}
Get-ChildItem -Path $newSystem -Force | Where-Object { $keep -notcontains $_.Name } | ForEach-Object {
  $dest = Join-Path $SystemDir $_.Name
  if (Test-Path $dest) { Remove-Item $dest -Recurse -Force -ErrorAction SilentlyContinue }
  Copy-Item -Path $_.FullName -Destination $dest -Recurse -Force
}
# If the new release ships new launcher/HTA files at root, refresh those too
Get-ChildItem -Path $sourceRoot -File | Where-Object { $_.Extension -match '\.(hta|command|sh)$' -or $_.Name -match '^Reazix Billing' } | ForEach-Object {
  Copy-Item -Path $_.FullName -Destination (Join-Path $RootDir $_.Name) -Force
}
# v1.10.83 - a clean update: files an older version had and this one does not
# are removed. Only for a full release package (never a source zipball, which
# has no built app), and never the books, saved PDFs, the bin or Node.js.
if ($shipped -or $isPatch) {
  $shippedNames = @(Get-ChildItem -Path $newSystem -Force | ForEach-Object { $_.Name })
  $protected = @('data', 'Saved Invoices', 'Trash', 'node', 'node-dir.txt')
  if ($isPatch) { $protected += 'node_modules' }
  Get-ChildItem -Path $SystemDir -Force | Where-Object {
    $shippedNames -notcontains $_.Name -and $protected -notcontains $_.Name -and -not $_.Name.StartsWith('.')
  } | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue }
  $rootNames = @(Get-ChildItem -Path $sourceRoot -File | ForEach-Object { $_.Name })
  Get-ChildItem -Path $RootDir -File | Where-Object {
    ($_.Name -like 'Reazix Billing - *' -or $_.Name -eq 'READ ME FIRST.txt') -and $rootNames -notcontains $_.Name
  } | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue }
}

# --- Step 5: Reinstall dependencies (safest - new package.json may add packages) ---
if (-not ($shipped -or $isPatch)) { Write-Host '  Re-installing dependencies...' }
Push-Location $SystemDir
# v1.10.69 - Node.js may live inside the app folder (see install-windows.ps1).
# v1.10.81 (#109) - and it must be new enough: an old Node.js on PATH (6.10)
# brought npm 3, which broke the install, and this still said "complete".
. (Join-Path $SystemDir 'ensure-node.ps1')
$npmOk = $false
if ($shipped -or $isPatch) {
  # Only Node.js itself may still be needed (fetched once if this PC has none).
  $npmOk = [bool](Use-GoodNode)
} elseif ((Use-GoodNode) -and (Test-InstallReady)) {
  if ($script:NodeWasFetched -or (Test-PackagesBroken)) { Reset-Packages }
  npm install --omit=dev --no-audit --no-fund --loglevel=error
  $npmOk = ($LASTEXITCODE -eq 0)
  if (-not $npmOk) { Show-InstallHelp }
}
Pop-Location
if (-not $npmOk) {
  if ($tmp) { Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue }
  Write-Host ''
  Write-Host '  The new version is in place, but it is not ready to run yet (see above).' -ForegroundColor Red
  Write-Host '  Your data is safe (a backup was made above). Fix the problem shown,'
  Write-Host '  then open the app from its icon: it finishes the install by itself.'
  Wait-Close
  exit 1
}

# --- Cleanup ---
if ($tmp) { Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue }
# The update downloaded in the background has been used.
Remove-Item -LiteralPath (Join-Path $SystemDir '.update-cache') -Recurse -Force -ErrorAction SilentlyContinue

Write-Host ''
Write-Host '  [OK] Update complete!' -ForegroundColor Green
Write-Host '  Restart the app (Stop Server -> Open App) to run the new version.'
Write-Host ''
Wait-Close
