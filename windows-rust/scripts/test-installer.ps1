param(
  [Parameter(Mandatory = $true)] [string] $Installer,
  [string] $PreviousInstaller,
  [string] $ExpectedPayloadSha256 = '73bd31278b5c6c2ae3ee85210096cc7ed00b0f1d5a46e48624893960753d74d4'
)

$ErrorActionPreference = 'Stop'
$installerPath = (Resolve-Path $Installer).Path
$previousInstallerPath = if ($PreviousInstaller) { (Resolve-Path $PreviousInstaller).Path } else { $null }
$installDir = Join-Path $env:LOCALAPPDATA 'Programs/FinTrack Rust'
$dataDir = Join-Path $env:LOCALAPPDATA 'app.fintrack.codex.demo.v4'
$registryPath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\FinTrack Rust'
$startMenuShortcut = Join-Path $env:APPDATA 'Microsoft/Windows/Start Menu/Programs/FinTrack Rust/FinTrack Rust.lnk'
$desktopShortcut = Join-Path ([Environment]::GetFolderPath('Desktop')) 'FinTrack Rust.lnk'
$sentinel = Join-Path $installDir 'unrelated-sentinel.txt'
$demoDb = Join-Path $dataDir 'fintrack.sqlite3'
$accountDir = Join-Path $dataDir 'accounts'
$accountDb = Join-Path $accountDir '00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff.sqlite3'

function Invoke-SilentInstaller([string] $Path) {
  $process = Start-Process -FilePath $Path -ArgumentList '/S' -Wait -PassThru
  if ($process.ExitCode -ne 0) { throw "Installer exited with code $($process.ExitCode)." }
}

function Assert-InstalledState([string] $Version, [string] $PayloadSha256, [bool] $ExpectDesktopShortcut = $true) {
  if (-not (Test-Path -LiteralPath $installDir -PathType Container)) { throw "Install directory missing: $installDir" }
  $exe = Join-Path $installDir 'fintrack.exe'
  if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) { throw "Installed executable missing: $exe" }
  $payloadHash = (Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($payloadHash -ne $PayloadSha256.ToLowerInvariant()) { throw "Installed payload SHA256 mismatch: $payloadHash; expected $PayloadSha256" }
  if (-not (Test-Path -LiteralPath (Join-Path $installDir 'THIRD-PARTY-NOTICES.zip') -PathType Leaf)) { throw 'Installed third-party notices archive is missing.' }
  if (-not (Test-Path -LiteralPath $registryPath)) { throw 'Per-user uninstall registry entry is missing.' }
  $entry = Get-ItemProperty -LiteralPath $registryPath
  if ($entry.DisplayName -ne 'FinTrack Rust' -or $entry.DisplayVersion -ne $Version) { throw "Unexpected ARP entry: $($entry.DisplayName) $($entry.DisplayVersion)" }
  $uninstaller = Join-Path $installDir 'Uninstall.exe'
  if (-not (Test-Path -LiteralPath $uninstaller -PathType Leaf)) { throw "Uninstaller missing: $uninstaller" }
  $shortcuts = @($startMenuShortcut)
  if ($ExpectDesktopShortcut) { $shortcuts += $desktopShortcut }
  foreach ($shortcut in $shortcuts) {
    if (-not (Test-Path -LiteralPath $shortcut -PathType Leaf)) { throw "Expected shortcut missing: $shortcut" }
    $shell = New-Object -ComObject WScript.Shell
    $target = $shell.CreateShortcut($shortcut).TargetPath
    if ([IO.Path]::GetFullPath($target) -ne [IO.Path]::GetFullPath($exe)) { throw "Shortcut target mismatch for $shortcut`: $target" }
  }
}

function Invoke-Uninstall {
  $uninstaller = Join-Path $installDir 'Uninstall.exe'
  if (-not (Test-Path -LiteralPath $uninstaller -PathType Leaf)) { throw 'Cannot uninstall because Uninstall.exe is missing.' }
  $process = Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait -PassThru
  if ($process.ExitCode -ne 0) { throw "Uninstaller exited with code $($process.ExitCode)." }
  $deadline = (Get-Date).AddSeconds(20)
  while ((Test-Path -LiteralPath $registryPath) -or (Test-Path -LiteralPath $startMenuShortcut) -or
         (Test-Path -LiteralPath $desktopShortcut) -or (Test-Path -LiteralPath (Join-Path $installDir 'fintrack.exe')) -or
         (Test-Path -LiteralPath (Join-Path $installDir 'THIRD-PARTY-NOTICES.zip')) -or
         (Test-Path -LiteralPath (Join-Path $installDir 'Uninstall.exe'))) {
    if ((Get-Date) -ge $deadline) { throw 'Uninstall did not remove its registered app files and shortcuts.' }
    Start-Sleep -Milliseconds 250
  }
  if (-not (Test-Path -LiteralPath $sentinel -PathType Leaf)) { throw 'Uninstall removed the unrelated sentinel file.' }
}

function Remove-TestInstallRemainder {
  if (Test-Path -LiteralPath $sentinel) { Remove-Item -LiteralPath $sentinel -Force }
  if (Test-Path -LiteralPath $installDir -PathType Container) {
    $remaining = @(Get-ChildItem -LiteralPath $installDir -Force)
    if ($remaining.Count -eq 0) { Remove-Item -LiteralPath $installDir -Force }
  }
}

function Start-And-CloseApp {
  $app = Start-Process -FilePath (Join-Path $installDir 'fintrack.exe') -PassThru
  try {
    $deadline = (Get-Date).AddSeconds(30)
    while ($app.MainWindowHandle -eq 0 -and (Get-Date) -lt $deadline) {
      $app.Refresh()
      if ($app.HasExited) { throw 'FinTrack exited before displaying its window.' }
      Start-Sleep -Milliseconds 500
    }
    $app.Refresh()
    if ($app.MainWindowHandle -eq 0) { throw 'FinTrack did not display a window after launch.' }
    if (-not $app.CloseMainWindow()) { throw 'FinTrack did not accept a graceful close request.' }
    if (-not $app.WaitForExit(15000)) { throw 'FinTrack did not close gracefully within 15 seconds.' }
  }
  finally {
    if (-not $app.HasExited) { throw 'FinTrack remained running after graceful close; forced termination is not a passing result.' }
  }
}

function New-DatabaseFixture([string] $Path, [string] $Marker) {
  $code = 'import sqlite3,sys; c=sqlite3.connect(sys.argv[1]); c.execute("CREATE TABLE IF NOT EXISTS rc3_marker (value TEXT NOT NULL)"); c.execute("DELETE FROM rc3_marker"); c.execute("INSERT INTO rc3_marker(value) VALUES (?)", (sys.argv[2],)); c.commit(); c.close()'
  & python -c $code $Path $Marker
  if ($LASTEXITCODE -ne 0) { throw "Could not create SQLite fixture at $Path" }
}

function Get-DatabaseMarker([string] $Path) {
  $code = 'import sqlite3,sys; c=sqlite3.connect(sys.argv[1]); print(c.execute("SELECT value FROM rc3_marker").fetchone()[0]); c.close()'
  $result = & python -c $code $Path
  if ($LASTEXITCODE -ne 0) { throw "Could not read SQLite fixture at $Path" }
  return ($result -join '').Trim()
}

# This destructive installer lifecycle test may run only inside GitHub's disposable hosted runner.
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {
  throw 'Installer validation requires an ephemeral GitHub-hosted Windows runner.'
}
foreach ($path in @($installDir, $registryPath, $startMenuShortcut, $desktopShortcut, $dataDir)) {
  if (Test-Path -LiteralPath $path) { throw "Refusing to modify pre-existing installer or profile state: $path" }
}

if (-not $previousInstallerPath) {
  # Preserve the standalone RC2 validation workflow while it continues to exercise its pinned release.
  Invoke-SilentInstaller -Path $installerPath
  Assert-InstalledState '1.0.1-rc.2' $ExpectedPayloadSha256 $false
  Start-And-CloseApp
  Set-Content -LiteralPath $sentinel -Value 'must survive FinTrack uninstall' -Encoding ascii
  Invoke-Uninstall
  Remove-TestInstallRemainder
  Write-Host 'RC2 installer validation passed: silent install, payload SHA256, ARP, Start Menu shortcut, graceful launch/close, and safe uninstall.'
  return
}

# Fresh RC3 silent install smoke test.
Invoke-SilentInstaller -Path $installerPath
Assert-InstalledState '1.0.1-rc.3' $ExpectedPayloadSha256
Start-And-CloseApp
Set-Content -LiteralPath $sentinel -Value 'must survive FinTrack uninstall' -Encoding ascii
Invoke-Uninstall
Remove-TestInstallRemainder

# Install the existing RC2 release, seed real SQLite files, then perform an in-place RC3 upgrade.
Invoke-SilentInstaller -Path $previousInstallerPath
Assert-InstalledState '1.0.1-rc.2' '73bd31278b5c6c2ae3ee85210096cc7ed00b0f1d5a46e48624893960753d74d4' $false
# RC2's Desktop shortcut section is optional and unselected in /S mode. Model an RC2 install
# where the user selected it, so the following RC3 upgrade can verify ownership is preserved.
$shell = New-Object -ComObject WScript.Shell
$link = $shell.CreateShortcut($desktopShortcut)
$link.TargetPath = Join-Path $installDir 'fintrack.exe'
$link.Save()
New-ItemProperty -LiteralPath $registryPath -Name DesktopShortcut -PropertyType DWord -Value 1 -Force | Out-Null
New-Item -ItemType Directory -Path $accountDir -Force | Out-Null
New-DatabaseFixture $demoDb 'demo-data-retained-across-rc3'
New-DatabaseFixture $accountDb 'account-data-retained-across-rc3'
Set-Content -LiteralPath $sentinel -Value 'must survive upgrade and uninstall' -Encoding ascii
$demoHash = (Get-FileHash -LiteralPath $demoDb -Algorithm SHA256).Hash
$accountHash = (Get-FileHash -LiteralPath $accountDb -Algorithm SHA256).Hash
$desktopBefore = (Get-ItemProperty -LiteralPath $registryPath).DesktopShortcut
if ($desktopBefore -ne 1) { throw 'RC2 did not record ownership of the Desktop shortcut for upgrade testing.' }

Invoke-SilentInstaller -Path $installerPath
Assert-InstalledState '1.0.1-rc.3' $ExpectedPayloadSha256
if ((Get-ItemProperty -LiteralPath $registryPath).DesktopShortcut -ne 1) { throw 'RC3 reset DesktopShortcut ownership during upgrade.' }
if ((Get-FileHash -LiteralPath $demoDb -Algorithm SHA256).Hash -ne $demoHash -or (Get-DatabaseMarker $demoDb) -ne 'demo-data-retained-across-rc3') { throw 'Demo SQLite data changed or disappeared during upgrade.' }
if ((Get-FileHash -LiteralPath $accountDb -Algorithm SHA256).Hash -ne $accountHash -or (Get-DatabaseMarker $accountDb) -ne 'account-data-retained-across-rc3') { throw 'Account SQLite data changed or disappeared during upgrade.' }
Start-And-CloseApp
$demoHashBeforeReinstall = (Get-FileHash -LiteralPath $demoDb -Algorithm SHA256).Hash
$accountHashBeforeReinstall = (Get-FileHash -LiteralPath $accountDb -Algorithm SHA256).Hash
Invoke-SilentInstaller -Path $installerPath
Assert-InstalledState '1.0.1-rc.3' $ExpectedPayloadSha256
if ((Get-ItemProperty -LiteralPath $registryPath).DesktopShortcut -ne 1) { throw 'RC3 reset DesktopShortcut ownership during an RC3 reinstall.' }
if (-not (Test-Path -LiteralPath $sentinel) -or (Get-FileHash -LiteralPath $demoDb -Algorithm SHA256).Hash -ne $demoHashBeforeReinstall -or (Get-DatabaseMarker $demoDb) -ne 'demo-data-retained-across-rc3') { throw 'RC3 reinstall changed demo data or removed the unrelated sentinel.' }
if ((Get-FileHash -LiteralPath $accountDb -Algorithm SHA256).Hash -ne $accountHashBeforeReinstall -or (Get-DatabaseMarker $accountDb) -ne 'account-data-retained-across-rc3') { throw 'RC3 reinstall changed account data.' }
Start-And-CloseApp
$demoHashBeforeUninstall = (Get-FileHash -LiteralPath $demoDb -Algorithm SHA256).Hash
$accountHashBeforeUninstall = (Get-FileHash -LiteralPath $accountDb -Algorithm SHA256).Hash
Invoke-Uninstall
Remove-TestInstallRemainder
if (-not (Test-Path -LiteralPath $demoDb) -or (Get-FileHash -LiteralPath $demoDb -Algorithm SHA256).Hash -ne $demoHashBeforeUninstall -or (Get-DatabaseMarker $demoDb) -ne 'demo-data-retained-across-rc3') { throw 'Uninstall removed or changed demo SQLite data.' }
if (-not (Test-Path -LiteralPath $accountDb) -or (Get-FileHash -LiteralPath $accountDb -Algorithm SHA256).Hash -ne $accountHashBeforeUninstall -or (Get-DatabaseMarker $accountDb) -ne 'account-data-retained-across-rc3') { throw 'Uninstall removed or changed account SQLite data.' }

Write-Host 'Installer validation passed: RC3 silent fresh install, RC2-to-RC3 upgrade, RC3 reinstall, payload SHA256, ARP, shortcuts, SQLite/demo/account data preservation, graceful launch/close, and uninstall safety.'
