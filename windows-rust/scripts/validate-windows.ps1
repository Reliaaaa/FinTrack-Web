param(
    [Parameter(Mandatory = $true)]
    [string] $Executable,
    [Parameter(Mandatory = $true)]
    [switch] $ConfirmDisposableRunner
)

if (-not $ConfirmDisposableRunner) {
    throw 'Run only under a disposable Windows runner/user. Pass -ConfirmDisposableRunner after verifying that environment.'
}

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$exe = (Resolve-Path $Executable).Path
$work = Join-Path ([IO.Path]::GetTempPath()) ("fintrack-win-validation-" + [guid]::NewGuid().ToString('N'))
$appData = Join-Path $work 'AppData'
$localAppData = Join-Path $work 'LocalAppData'
New-Item -ItemType Directory -Path $appData, $localAppData -Force | Out-Null
$oldAppData = $env:APPDATA
$oldLocalAppData = $env:LOCALAPPDATA
$oldUserProfile = $env:USERPROFILE
$oldHomeDrive = $env:HOMEDRIVE
$oldHomePath = $env:HOMEPATH
$env:APPDATA = $appData
$env:LOCALAPPDATA = $localAppData
$env:USERPROFILE = $work
$env:HOMEDRIVE = [IO.Path]::GetPathRoot($work).TrimEnd('\')
$env:HOMEPATH = $work.Substring($env:HOMEDRIVE.Length)
$process = $null
try {
    # With no account cookie in this disposable profile, startup should show sign-in and make no API request.
    $start = [Diagnostics.ProcessStartInfo]::new($exe)
    $start.WorkingDirectory = $work
    $start.UseShellExecute = $false
    $process = [Diagnostics.Process]::Start($start)
    $deadline = [DateTime]::UtcNow.AddSeconds(20)
    do {
        Start-Sleep -Milliseconds 250
        $process.Refresh()
        if ($process.HasExited) { throw "Executable exited before creating its window (code $($process.ExitCode))." }
        if ($process.MainWindowHandle -ne [IntPtr]::Zero) { break }
    } while ([DateTime]::UtcNow -lt $deadline)
    if ($process.MainWindowHandle -eq [IntPtr]::Zero) { throw 'Executable did not create a native window within 20 seconds.' }
    $process.CloseMainWindow() | Out-Null
    if (-not $process.WaitForExit(5000)) { $process.Kill(); $process.WaitForExit() }

    Push-Location $repo
    try {
        cargo test --release --locked auth::tests::dpapi_cookie_round_trip_is_origin_bound
        if ($LASTEXITCODE -ne 0) { throw 'DPAPI synthetic session test failed.' }
    }
    finally { Pop-Location }

    $sessionFiles = @(Get-ChildItem -LiteralPath $appData -Recurse -File -ErrorAction SilentlyContinue)
    if ($sessionFiles.Count -ne 0) { throw 'DPAPI/UI validation left files in its isolated profile.' }
    Write-Output 'Windows native window and DPAPI synthetic session validation passed.'
}
finally {
    if ($process -and -not $process.HasExited) { $process.Kill(); $process.WaitForExit() }
    $env:APPDATA = $oldAppData
    $env:LOCALAPPDATA = $oldLocalAppData
    $env:USERPROFILE = $oldUserProfile
    $env:HOMEDRIVE = $oldHomeDrive
    $env:HOMEPATH = $oldHomePath
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}
