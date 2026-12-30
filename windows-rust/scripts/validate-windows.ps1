param(
    [Parameter(Mandatory = $true)]
    [string] $Executable,
    [Parameter(Mandatory = $true)]
    [switch] $ConfirmDisposableRunner,
    [switch] $SkipDpapiTest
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

function Start-And-StopNativeWindow([int] $Attempt) {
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
        $started = [DateTime]::UtcNow
        $deadline = $started.AddSeconds(30)
        $stableSince = $null
        $observedHandle = [IntPtr]::Zero
        do {
            Start-Sleep -Milliseconds 250
            $process.Refresh()
            if ($process.HasExited) { throw "Executable exited before creating its window (code $($process.ExitCode))." }
            $handle = $process.MainWindowHandle
            $ready = $handle -ne [IntPtr]::Zero -and $process.MainWindowTitle -match 'FinTrack' -and $process.Responding
            if ($ready -and $handle -eq $observedHandle) {
                if ($null -eq $stableSince) { $stableSince = [DateTime]::UtcNow }
            }
            elseif ($ready) {
                $observedHandle = $handle
                $stableSince = [DateTime]::UtcNow
            }
            else {
                $observedHandle = [IntPtr]::Zero
                $stableSince = $null
            }
            if ($null -ne $stableSince -and ([DateTime]::UtcNow - $stableSince).TotalSeconds -ge 2) { break }
        } while ([DateTime]::UtcNow -lt $deadline)
        if ($null -eq $stableSince -or $process.MainWindowTitle -notmatch 'FinTrack' -or -not $process.Responding) {
            throw 'Executable did not create a stable, responding FinTrack native window within 30 seconds.'
        }
        $startupMs = [int]([DateTime]::UtcNow - $started).TotalMilliseconds
        Write-Output "Native window launch $Attempt succeeded in ${startupMs}ms; title='$($process.MainWindowTitle)' and responding."

        $closeDeadline = [DateTime]::UtcNow.AddSeconds(30)
        $closeAttempts = 0
        do {
            $process.Refresh()
            if ($process.HasExited) { break }
            $closeAttempts++
            $closeRequested = $process.CloseMainWindow()
            if (-not $closeRequested) { Write-Output "CloseMainWindow attempt $closeAttempts did not send WM_CLOSE." }
            if (-not $process.WaitForExit(1000) -and [DateTime]::UtcNow -ge $closeDeadline) {
                throw "Native window process $Attempt did not close gracefully after $closeAttempts WM_CLOSE attempts."
            }
        } while (-not $process.HasExited -and [DateTime]::UtcNow -lt $closeDeadline)
        if (-not $process.HasExited) { throw "Native window process $Attempt remained open after 30 seconds of WM_CLOSE retries." }
        if ($process.ExitCode -ne 0) {
            throw "Executable exited with code $($process.ExitCode)."
        }
        Write-Output "Native window process $Attempt closed gracefully after $closeAttempts WM_CLOSE attempt(s)."
    }
    finally {
        if (-not $process.HasExited) { $process.Kill(); $process.WaitForExit() }
        $process.Dispose()
    }
}

try {
    if (-not $SkipDpapiTest) {
        Push-Location $repo
        try {
            $testOutput = & cargo +stable test --release --locked --lib -- auth::tests::dpapi_cookie_survives_process_restart --exact 2>&1
            $testOutput | Write-Output
            if ($LASTEXITCODE -ne 0) { throw 'DPAPI cross-process test failed.' }
            if (($testOutput -join "`n") -notmatch '1 passed') { throw 'Expected exactly one DPAPI test to pass.' }
        }
        finally { Pop-Location }
    }

    # A second process launch catches stale profile and single-run startup failures.
    Start-And-StopNativeWindow 1
    Start-And-StopNativeWindow 2

    $sessionFiles = @(Get-ChildItem -LiteralPath $appData -Recurse -File -ErrorAction SilentlyContinue)
    if ($sessionFiles.Count -ne 0) { throw 'Validation left files in its isolated application profile.' }
    Write-Output 'Windows native window startup and restart validation passed.'
}
finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}
