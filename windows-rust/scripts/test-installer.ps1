param(
  [Parameter(Mandatory = $true)]
  [string] $Installer
)

$ErrorActionPreference = 'Stop'
$expectedPayloadSha256 = '73bd31278b5c6c2ae3ee85210096cc7ed00b0f1d5a46e48624893960753d74d4'
$installerPath = (Resolve-Path $Installer).Path
$installDir = Join-Path $env:LOCALAPPDATA 'Programs/FinTrack Rust'
$registryPath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\FinTrack Rust'
$startMenuShortcut = Join-Path $env:APPDATA 'Microsoft/Windows/Start Menu/Programs/FinTrack Rust/FinTrack Rust.lnk'
$desktopShortcut = Join-Path ([Environment]::GetFolderPath('Desktop')) 'FinTrack Rust.lnk'
$sentinel = Join-Path $installDir 'unrelated-sentinel.txt'

function Invoke-SilentInstaller {
  param([string] $Path)
  $process = Start-Process -FilePath $Path -ArgumentList '/S' -Wait -PassThru
  if ($process.ExitCode -ne 0) {
    throw "Installer exited with code $($process.ExitCode)."
  }
}

function Assert-InstalledState {
  if (-not (Test-Path -LiteralPath $installDir -PathType Container)) {
    throw "Install directory missing: $installDir"
  }
  $exe = Join-Path $installDir 'fintrack.exe'
  if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) {
    throw "Installed executable missing: $exe"
  }
  $payloadHash = (Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($payloadHash -ne $expectedPayloadSha256) {
    throw "Installed payload SHA256 mismatch: $payloadHash"
  }
  if (-not (Test-Path -LiteralPath (Join-Path $installDir 'THIRD-PARTY-NOTICES.zip') -PathType Leaf)) {
    throw 'Installed third-party notices archive is missing.'
  }
  if (-not (Test-Path -LiteralPath $registryPath)) {
    throw 'Per-user uninstall registry entry is missing.'
  }
  $entry = Get-ItemProperty -LiteralPath $registryPath
  if ($entry.DisplayName -ne 'FinTrack Rust') {
    throw "Unexpected uninstall display name: $($entry.DisplayName)"
  }
  $uninstaller = Join-Path $installDir 'Uninstall.exe'
  if (-not (Test-Path -LiteralPath $uninstaller -PathType Leaf)) {
    throw "Uninstaller missing: $uninstaller"
  }
  $shortcuts = @($startMenuShortcut)
  if (Test-Path -LiteralPath $desktopShortcut -PathType Leaf) {
    $shortcuts += $desktopShortcut
  }
  foreach ($shortcut in $shortcuts) {
    if (-not (Test-Path -LiteralPath $shortcut -PathType Leaf)) {
      throw "Expected shortcut missing: $shortcut"
    }
    $shell = New-Object -ComObject WScript.Shell
    $target = $shell.CreateShortcut($shortcut).TargetPath
    if ([IO.Path]::GetFullPath($target) -ne [IO.Path]::GetFullPath($exe)) {
      throw "Shortcut target mismatch for $shortcut`: $target"
    }
  }
}

function Invoke-Uninstall {
  $uninstaller = Join-Path $installDir 'Uninstall.exe'
  if (-not (Test-Path -LiteralPath $uninstaller -PathType Leaf)) {
    throw 'Cannot uninstall because Uninstall.exe is missing.'
  }
  $process = Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait -PassThru
  if ($process.ExitCode -ne 0) {
    throw "Uninstaller exited with code $($process.ExitCode)."
  }
  $deadline = (Get-Date).AddSeconds(20)
  while ((Test-Path -LiteralPath $registryPath) -or
         (Test-Path -LiteralPath $startMenuShortcut) -or
         (Test-Path -LiteralPath $desktopShortcut) -or
         (Test-Path -LiteralPath (Join-Path $installDir 'fintrack.exe')) -or
         (Test-Path -LiteralPath (Join-Path $installDir 'THIRD-PARTY-NOTICES.zip')) -or
         (Test-Path -LiteralPath (Join-Path $installDir 'Uninstall.exe'))) {
    if ((Get-Date) -ge $deadline) {
      throw 'Uninstall did not remove its install directory, registry entry, and shortcuts.'
    }
    Start-Sleep -Milliseconds 250
  }
  if (-not (Test-Path -LiteralPath $sentinel -PathType Leaf)) {
    throw 'Uninstall removed the unrelated sentinel file.'
  }
}

function Remove-TestSentinelAndLeftoverDirectory {
  if (Test-Path -LiteralPath $sentinel -PathType Leaf) {
    Remove-Item -LiteralPath $sentinel -Force
  }
  if (Test-Path -LiteralPath $installDir -PathType Container) {
    Remove-Item -LiteralPath $installDir -Force
  }
}

Invoke-SilentInstaller -Path $installerPath
Assert-InstalledState
Set-Content -LiteralPath $sentinel -Value 'must survive FinTrack uninstall' -Encoding ascii

$appPath = Join-Path $installDir 'fintrack.exe'
$app = Start-Process -FilePath $appPath -PassThru
try {
  $deadline = (Get-Date).AddSeconds(30)
  while ($app.MainWindowHandle -eq 0 -and (Get-Date) -lt $deadline) {
    $app.Refresh()
    if ($app.HasExited) {
      throw 'FinTrack exited before displaying its window.'
    }
    Start-Sleep -Milliseconds 500
  }
  $app.Refresh()
  if ($app.MainWindowHandle -eq 0) {
    throw 'FinTrack did not display a window after launch.'
  }
  if (-not $app.CloseMainWindow()) {
    throw 'FinTrack did not accept a graceful close request.'
  }
  if (-not $app.WaitForExit(15000)) {
    throw 'FinTrack did not close gracefully within 15 seconds.'
  }
} finally {
  if (-not $app.HasExited) {
    Stop-Process -Id $app.Id -Force
  }
}

Invoke-Uninstall
Remove-TestSentinelAndLeftoverDirectory
Invoke-SilentInstaller -Path $installerPath
Assert-InstalledState
Set-Content -LiteralPath $sentinel -Value 'must survive FinTrack uninstall' -Encoding ascii
Invoke-Uninstall
Remove-TestSentinelAndLeftoverDirectory

Write-Host 'Installer validation passed: payload hash, per-user registration, shortcuts, launch/close, reinstall, and clean uninstall.'
