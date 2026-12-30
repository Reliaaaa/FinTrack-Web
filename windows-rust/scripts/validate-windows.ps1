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

$homeDrive = [IO.Path]::GetPathRoot($work).TrimEnd('\')
$homePath = $work.Substring($homeDrive.Length)

function Start-And-StopNativeWindow {
    $start = [Diagnostics.ProcessStartInfo]::new($exe)
    $start.WorkingDirectory = $work
    $start.UseShellExecute = $false
    $start.Environment['APPDATA'] = $appData
    $start.Environment['LOCALAPPDATA'] = $localAppData
    $start.Environment['USERPROFILE'] = $work
    $start.Environment['HOMEDRIVE'] = $homeDrive
    $start.Environment['HOMEPATH'] = $homePath
    $process = [Diagnostics.Process]::Start($start)
    try {
        $deadline = [DateTime]::UtcNow.AddSeconds(30)
        do {
            Start-Sleep -Milliseconds 250
            $process.Refresh()
            if ($process.HasExited) { throw "Executable exited before creating its window (code $($process.ExitCode))." }
            if ($process.MainWindowHandle -ne [IntPtr]::Zero) { break }
        } while ([DateTime]::UtcNow -lt $deadline)
        if ($process.MainWindowHandle -eq [IntPtr]::Zero) { throw 'Executable did not create a native window within 30 seconds.' }
        $process.CloseMainWindow() | Out-Null
        if (-not $process.WaitForExit(10000)) { throw 'Native window did not close after the close request.' }
        if ($process.ExitCode -ne 0) { throw "Executable exited with code $($process.ExitCode)." }
    }
    finally {
        if (-not $process.HasExited) { $process.Kill(); $process.WaitForExit() }
        $process.Dispose()
    }
}

try {
    # A second process launch catches stale profile and single-run startup failures.
    Start-And-StopNativeWindow
    Start-And-StopNativeWindow

    Push-Location $repo
    try {
        $testOutput = & cargo +stable test --release --locked --lib -- auth::tests::dpapi_cookie_survives_process_restart --exact 2>&1
        $testOutput | Write-Output
        if ($LASTEXITCODE -ne 0) { throw 'DPAPI synthetic session test failed.' }
        if (($testOutput -join "`n") -notmatch '1 passed') { throw 'Expected exactly one DPAPI test to pass.' }
    }
    finally { Pop-Location }

    $sessionFiles = @(Get-ChildItem -LiteralPath $appData -Recurse -File -ErrorAction SilentlyContinue)
    if ($sessionFiles.Count -ne 0) { throw 'Validation left files in its isolated application profile.' }
    Write-Output 'Windows native window restart and DPAPI synthetic session validation passed.'
}
finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}
